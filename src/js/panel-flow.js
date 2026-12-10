/* 오른쪽 창: 체결·청산, 호가, 급등락 알림 + 차트 위 큰 체결 버블 */
(() => {
const { esc, store } = LC;
const AMTS = [[0,'전체'],[1e3,'$1K+'],[1e4,'$10K+'],[5e4,'$50K+'],[1e5,'$100K+'],[5e5,'$500K+']];

/* 차트 위 버블: 큰 시장가 체결을 가격·시간 위치에 원으로 */
class Bubbles {
  constructor(){ this.items = [] }
  add(b){ this.items.push(b); if(this.items.length > 400) this.items.shift() }
  draw(ctx, dr, A){
    const P = LC.panels.find(p => p.id === 'flow'); if(!P || !P.cfg.bubbles) return;
    const base = Math.max(P.cfg.bubbleMin, 1);
    for(const b of this.items){
      const x = dr.tToX(b.t), y = dr.pToY(b.p); if(x == null || y == null || x < -20 || x > A.w + 20) continue;
      const r = Math.min(28, 3 + Math.sqrt(b.usd / base) * 4);
      ctx.beginPath(); ctx.arc(x, y, r, 0, 7);
      ctx.fillStyle = b.liq ? 'rgba(240,185,11,.35)' : b.buy ? 'rgba(91,156,246,.28)' : 'rgba(240,97,109,.28)'; ctx.fill();
      ctx.lineWidth = 1; ctx.strokeStyle = b.liq ? '#f0b90b' : b.buy ? '#5b9cf6' : '#f0616d'; ctx.stroke();
      if(r > 12){ ctx.font = '10px  "Noto Sans KR", sans-serif'; ctx.fillStyle = '#e8eef6'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(LC.fmtBig(b.usd), x, y); ctx.textAlign = 'left' }
    }
  }
}

/* 체결·청산 */
const FLOW = {
  id:'flow', label:'체결·청산', tab:'trades',
  cfg: Object.assign({ tradeMin:1e4, liqMin:0, liqAll:true, sound:false, bubbles:false, bubbleMin:5e4 }, store.get('flowCfg', {}), store.get('bubOff1', false) ? {} : (store.set('bubOff1', true), { bubbles:false })),
  trades:[], liqs:[], liqMin:{},
  mount(el, app){
    this.el = el; this.app = app;
    const opt = (sel) => AMTS.map(([v,n]) => `<option value="${v}" ${+sel===v?'selected':''}>${n}</option>`).join('');
    el.innerHTML = `<div class="sub-tabs"><button data-t="trades" class="on">큰 체결</button><button data-t="liqs">청산</button></div>
      <div class="flow-ctl">
        <label>체결 <select data-c="tradeMin">${opt(this.cfg.tradeMin)}</select></label>
        <label>청산 <select data-c="liqMin">${opt(this.cfg.liqMin)}</select></label>
        <label class="chk"><input type="checkbox" data-c="liqAll" ${this.cfg.liqAll?'checked':''}>청산 모든 종목</label>
        <label class="chk"><input type="checkbox" data-c="bubbles" ${this.cfg.bubbles?'checked':''}>차트 버블</label>
        <label>버블 <select data-c="bubbleMin">${opt(this.cfg.bubbleMin)}</select></label>
        <label class="chk"><input type="checkbox" data-c="sound" ${this.cfg.sound?'checked':''}>소리</label>
      </div>
      <div class="liq-chart"><canvas></canvas><div class="liq-sum num"></div></div>
      <div class="feed-head"><span>가격</span><span>금액</span><span>시각</span></div>
      <div class="feed"></div>`;
    this.feed = el.querySelector('.feed'); this.cv = el.querySelector('.liq-chart canvas');
    el.querySelector('.sub-tabs').onclick = e => { const b = e.target.closest('button'); if(!b) return; this.tab = b.dataset.t;
      el.querySelectorAll('.sub-tabs button').forEach(x => x.classList.toggle('on', x === b)); this.renderFeed() };
    el.querySelector('.flow-ctl').onchange = e => { const k = e.target.dataset.c; if(!k) return;
      this.cfg[k] = e.target.type === 'checkbox' ? e.target.checked : +e.target.value; store.set('flowCfg', this.cfg); this.renderFeed() };
    this.feed.onclick = e => { const r = e.target.closest('[data-s]'); if(r && r.dataset.s !== (app.v && app.v.sym)) app.openSymbol(r.dataset.s, 'futures') };
    this.startLiq();
    setInterval(() => { if(document.hidden) return; this.drawLiqChart(); if(this.dirty && !this.el.hidden){ this.dirty = false; this.renderFeed() } }, 500);
  },
  onSymbol(v){
    if(this.sym === v.sym && this.market === v.market) return;
    this.sym = v.sym; this.market = v.market; this.trades = []; this.ws && this.ws.close(); this.bybit && this.bybit.close();
    this.app.views.forEach(x => { x.bubbles = x.bubbles || new Bubbles() });
    const s = v.sym.toLowerCase(), sym = v.sym, mkt = v.market;
    const onTrade = (T, p, q, buy) => { if(sym !== this.sym) return; const usd = p*q;
      if(usd >= this.cfg.bubbleMin) this.app.views.forEach(x => { if(x.sym === sym && x.market === mkt) x.bubbles.add({t:Math.floor(T/1000), p, usd, buy}) });
      if(usd < this.cfg.tradeMin) return;
      this.trades.unshift({T, p, usd, buy, s:sym}); if(this.trades.length > 300) this.trades.pop();
      if(this.cfg.sound && usd >= Math.max(this.cfg.tradeMin, 5e4)) LC.beep(buy ? 660 : 440, 0.05, 0.08);
      this.dirty = true };
    /* 하이퍼리퀴드 종목: 하이퍼리퀴드 실시간 체결 */
    if(mkt === 'hl'){ this.ws = LC.openWS('wss://api.hyperliquid.xyz/ws', m => { if(m.channel !== 'trades' || !Array.isArray(m.data)) return;
        m.data.forEach(t => { if(t.coin === sym) onTrade(+t.time, +t.px, +t.sz, t.side === 'B') }) }, null,
      ws => ws.send(JSON.stringify({ method:'subscribe', subscription:{ type:'trades', coin:sym } }))); this.ws.keepAlive({ method:'ping' }, 45000); return }
    this.ws = LC.tradeHub(mkt, s, m => {
      if(sym !== this.sym) return; const p = +m.p, q = +m.q, usd = p*q, buy = !m.m;
      if(usd >= this.cfg.bubbleMin) this.app.views.forEach(x => { if(x.sym === sym && x.market === mkt) x.bubbles.add({t:Math.floor(m.T/1000), p, usd, buy}) });
      if(usd < this.cfg.tradeMin) return;
      this.trades.unshift({T:m.T, p, usd, buy, s:sym}); if(this.trades.length > 300) this.trades.pop();
      if(this.cfg.sound && usd >= Math.max(this.cfg.tradeMin, 5e4)) LC.beep(buy ? 660 : 440, 0.05, 0.08);
      this.dirty = true;
    });
    if(mkt === 'futures'){
      this.bybit = LC.openWS('wss://stream.bybit.com/v5/public/linear', m => {
        if(!m.topic || !m.data) return; (Array.isArray(m.data) ? m.data : [m.data]).forEach(d => this.onLiq({ ex:'Bybit', s:d.s, long: d.S === 'Buy', p:+d.p, usd:+d.p * +d.v, T:+d.T }));
      }, null, ws => ws.send(JSON.stringify({op:'subscribe', args:[`allLiquidation.${sym}`]})));
      this.bybit.keepAlive({op:'ping'}, 20000);
    }
  },
  startLiq(){
    this.liqWS = LC.openWS(`${LC.EP.futures.ws}/!forceOrder@arr`, m => { const o = m.o; if(!o) return;
      this.onLiq({ ex:'Binance', s:o.s, long: o.S === 'SELL', p:+o.ap || +o.p, usd:(+o.ap || +o.p) * +(o.z || o.q), T:+o.T }) });
  },
  onLiq(l){
    if(!l.usd) return;
    this.liqs.unshift(l); if(this.liqs.length > 500) this.liqs.pop();
    const min = Math.floor(l.T / 6e4); const k = this.liqMin[min] = this.liqMin[min] || {long:0, short:0, sym:{}};
    k[l.long ? 'long' : 'short'] += l.usd;
    if(this.app.v && l.s === this.app.v.sym){
      this.app.views.forEach(x => { if(x.sym === l.s && x.market === 'futures' && x.bubbles) x.bubbles.add({t:Math.floor(l.T/1000), p:l.p, usd:l.usd, liq:true}) });
      if(this.cfg.sound && l.usd >= Math.max(this.cfg.liqMin, 1e4)) LC.beep(l.long ? 300 : 900, 0.12, 0.1);
    }
    this.dirty = true;
  },
  renderFeed(){
    if(this.el.hidden) return;
    const c = this.cfg, cur = this.app.v ? this.app.v.sym : '';
    let rows;
    if(this.tab === 'trades'){
      rows = this.trades.filter(t => t.usd >= c.tradeMin).slice(0, 120).map(t =>
        `<div class="frow ${t.usd >= 1e5 ? 'big' : ''}"><span class="num ${t.buy?'up':'down'}">${t.buy?'▲':'▼'} ${LC.fmtPx(t.p)}</span><span class="num">$${LC.fmtBig(t.usd)}</span><span class="num dim">${LC.fmtClock(t.T)}</span></div>`);
      if(this.market === 'spot' && !rows.length) rows = ['<div class="empty">현물 큰 체결을 기다리는 중이에요</div>'];
    } else {
      rows = this.liqs.filter(l => l.usd >= c.liqMin && (c.liqAll || l.s === cur)).slice(0, 150).map(l =>
        `<div class="frow liq ${l.usd >= 1e5 ? 'big' : ''}" data-s="${esc(l.s)}"><span><b class="${l.long?'down':'up'}">${l.long?'롱 청산':'숏 청산'}</b> ${esc(l.s.replace(/USDT$/,''))} <small class="dim">${l.ex}</small></span><span class="num">$${LC.fmtBig(l.usd)}</span><span class="num dim">${LC.fmtClock(l.T)}</span></div>`);
    }
    this.feed.innerHTML = rows.length ? rows.join('') : '<div class="empty">조건에 맞는 내역을 기다리는 중이에요</div>';
  },
  drawLiqChart(){
    if(this.el.hidden) return;
    const cv = this.cv, box = cv.parentElement, W = Math.max(40, box.clientWidth - 20), H = 70, dpr = window.devicePixelRatio || 1;
    if(cv.width !== W*dpr){ cv.width = W*dpr; cv.height = H*dpr; cv.style.width = W+'px'; cv.style.height = H+'px' }
    const ctx = cv.getContext('2d'); ctx.setTransform(dpr,0,0,dpr,0,0); ctx.clearRect(0,0,W,H);
    const now = Math.floor(Date.now()/6e4), mins = []; let max = 1, tl = 0, ts = 0;
    for(let i = 29; i >= 0; i--){ const k = this.liqMin[now - i] || {long:0, short:0}; mins.push(k); max = Math.max(max, k.long, k.short); tl += k.long; ts += k.short }
    const bw = W / 30, mid = H / 2;
    mins.forEach((k, i) => { const hl = k.long / max * (mid - 4), hs = k.short / max * (mid - 4);
      ctx.fillStyle = '#f0616d'; ctx.fillRect(i*bw + 1, mid, bw - 2, hl); ctx.fillStyle = '#5b9cf6'; ctx.fillRect(i*bw + 1, mid - hs, bw - 2, hs) });
    ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(0, mid, W, 1);
    this.el.querySelector('.liq-sum').innerHTML = tl + ts ? `30분 청산 · <span class="down">롱 $${LC.fmtBig(tl)}</span> · <span class="up">숏 $${LC.fmtBig(ts)}</span>` : '<span class="dim">최근 30분 동안 청산이 없어요</span>';
    Object.keys(this.liqMin).forEach(k => { if(k < now - 60) delete this.liqMin[k] });
  },
  onShow(on){ if(on){ this.renderFeed(); this.drawLiqChart() } }
};

/* 호가창
   보기 3가지: 이 칸만(지금 보는 차트 칸) · 칸마다(2칸·4칸에서 칸마다 그 종목 호가를 같이) · 거래소 둘(바이낸스·바이비트를 나란히).
   "칸마다"인데 칸이 하나이거나 모든 칸이 같은 종목이면 "이 칸만"과 같아요. 하이퍼리퀴드 종목은 출처가 하나라 "거래소 둘"이어도 하나만 보여요. */
const MULT = [1, 2, 5, 10, 50, 100, 500];
/* 묶음 단위로 모아요. 나눗셈 오차(57999.7/0.1 = 579996.99…)로 한 칸 아래로 떨어지지 않게 아주 작은 여유를 둬요 */
const aggOf = (map, side, g, n) => { const out = new Map();
  map.forEach((q, p) => { const k = +(g ? (side === 'bid' ? Math.floor(p / g + 1e-7) * g : Math.ceil(p / g - 1e-7) * g) : p).toFixed(10); out.set(k, (out.get(k) || 0) + q) });
  return [...out.entries()].sort((a, b) => side === 'bid' ? b[0] - a[0] : a[0] - b[0]).slice(0, n) };
/* 묶기 전 실제 최우선 호가: 스프레드·가운데 값은 이걸로 (묶으면 벌어져 보여서) */
const bestOf = (map, side) => { let x = side === 'bid' ? -Infinity : Infinity; map.forEach((q, p) => { if(side === 'bid' ? p > x : p < x) x = p }); return x };
const cumOf = arr => { let c = 0; return arr.map(([p, q]) => { c += p * q; return [p, q, c] }) };
const qtyTxt = q => q >= 1000 ? LC.fmtBig(q) : q.toFixed(q < 10 ? 3 : 1);
const nmOf = (sym, m) => m === 'hl' ? (sym.split(':')[1] || sym) : LC.assets && LC.assets.base ? LC.assets.base(sym) : sym.replace(/USDT$/, '');
/* 호가 연결 하나. 받은 호가는 o.bids·o.asks(가격 → 수량)에 넣어요. 연결마다 따로 담아서, 끊긴 연결이 다른 종목 호가를 덮지 않아요 */
function openBook(o){ const s = o.sym, m = o.market;
  if(m === 'hl'){ const ws = LC.openWS('wss://api.hyperliquid.xyz/ws', d => { if(d.channel !== 'l2Book' || !d.data || d.data.coin !== s) return; const [b, a] = d.data.levels;
      o.bids = new Map(b.map(x => [+x.px, +x.sz])); o.asks = new Map(a.map(x => [+x.px, +x.sz])) }, null,
    w => w.send(JSON.stringify({ method:'subscribe', subscription:{ type:'l2Book', coin:s } }))); ws.keepAlive({ method:'ping' }, 45000); return ws }
  if(o.ex === 'Binance') return LC.openWS(`${LC.EP[m].wsPub}/${s.toLowerCase()}@depth20@100ms`, d => {
    const b = d.b || d.bids, a = d.a || d.asks; if(!b) return;
    o.bids = new Map(b.map(x => [+x[0], +x[1]])); o.asks = new Map(a.map(x => [+x[0], +x[1]])) });
  const url = m === 'futures' ? 'wss://stream.bybit.com/v5/public/linear' : 'wss://stream.bybit.com/v5/public/spot';
  const ws = LC.openWS(url, d => {
    if(!d.topic || !d.data) return;
    if(d.type === 'snapshot'){ o.bids = new Map(); o.asks = new Map() }
    d.data.b.forEach(([p, q]) => +q ? o.bids.set(+p, +q) : o.bids.delete(+p));
    d.data.a.forEach(([p, q]) => +q ? o.asks.set(+p, +q) : o.asks.delete(+p));
  }, null, w => w.send(JSON.stringify({op:'subscribe', args:[`orderbook.50.${s}`]})));
  ws.keepAlive({op:'ping'}, 20000); return ws }
const BOOK = {
  id:'book', label:'호가', ex: store.get('bookEx', 'Binance'), mode: store.get('bookMode', 'cells'), group:0, gi:0, one:null, multi:new Map(), specs:[],
  mount(el, app){
    this.el = el; this.app = app;
    el.innerHTML = `<div class="book-ctl"><div class="seg" data-c="ex"><button data-v="Binance">Binance</button><button data-v="Bybit">Bybit</button></div><span class="book-src dim" hidden>Hyperliquid 호가</span>
      <select data-c="mode" title="호가를 몇 개 볼지: 칸마다 = 2칸·4칸으로 볼 때 칸마다 그 종목 호가 · 거래소 둘 = 바이낸스·바이비트 나란히"><option value="one">이 칸만</option><option value="cells">칸마다</option><option value="ex">거래소 둘</option></select>
      <label>묶음 <select data-c="group"></select></label></div>
      <div class="book-head"><span>가격</span><span>수량</span><span>누적(USDT)</span></div>
      <div class="book"><div class="asks"></div><div class="mid num"></div><div class="bids"></div></div>
      <div class="imb"><div class="imb-bar"><i></i></div><div class="imb-t num"></div></div>
      <div class="mbooks" hidden></div>`;
    el.querySelector('[data-c=mode]').value = this.mode;
    el.querySelector('[data-c=ex]').onclick = e => { const b = e.target.closest('button'); if(!b) return; this.ex = b.dataset.v; store.set('bookEx', this.ex); this.refresh(true) };
    el.querySelector('[data-c=mode]').onchange = e => { this.mode = e.target.value; store.set('bookMode', this.mode); this.refresh(true); this.draw() };
    el.querySelector('[data-c=group]').onchange = e => { this.group = +e.target.value; this.gi = Math.max(0, e.target.selectedIndex); this.draw() };
    /* 칸마다 보기: 호가를 누르면 그 차트 칸으로 옮겨요 */
    el.querySelector('.mbooks').onclick = e => { const h = e.target.closest('.obk'); if(!h || this.eff() !== 'cells') return; const s = this.specs[+h.dataset.i]; if(s && s.view && s.view !== app.active && app.views.includes(s.view)) app.setActive(s.view) };
    /* 칸 배치·칸 종목이 바뀌면 바로 다시 맞추고, 0.25초마다 그려요 */
    setInterval(() => { if(document.hidden || !this.vis()) return; if(this.sig() !== this.lastSig) this.refresh(false); this.draw() }, 250);
    /* 호가는 초당 10번씩 들어와서, 패널이 보일 때만 연결하고 안 보인 지 20초가 지나면 끊어요 */
    setInterval(() => { const on = this.vis() && !document.hidden; if(on){ this.offAt = 0; this.refresh(false) } else if(this.ws || this.multi.size){ this.offAt = this.offAt || Date.now(); if(Date.now() - this.offAt > 20000){ this.ws && this.ws.close(); this.ws = null; this.one = null; this.closeMulti(); this.offAt = 0 } } }, 2000);
    SBK.init(app);
  },
  vis(){ const pn = this.el && (this.el.closest('.pn') || this.el); return !!pn && !pn.hidden && !(this.app && this.app.asideHidden) },
  sig(){ const A = this.app; return this.mode + '|' + this.ex + '|' + (A.views || []).map(v => v.market + ':' + v.sym + (v === A.active ? '*' : '')).join(',') },
  /* 지금 실제로 쓰는 보기 */
  eff(){ const A = this.app, v = A && A.v;
    if(this.mode === 'cells') return new Set((A.views || []).map(x => x.market + ':' + x.sym)).size > 1 ? 'cells' : 'one';
    if(this.mode === 'ex') return v && v.market !== 'hl' ? 'ex' : 'one';
    return 'one' },
  onShow(on){ if(on) this.refresh(false) },
  onSymbol(v){ if(this.sym === v.sym && this.market === v.market){ if(this.prec !== v.prec) this.setupGroups(v); if(this.vis()) this.refresh(false); return } this.sym = v.sym; this.market = v.market; this.setupGroups(v);
    if(this.vis()) this.refresh(true); else { this.ws && this.ws.close(); this.ws = null; this.one = null; this.closeMulti() } },
  setupGroups(v){
    this.prec = v.prec; const tick = 1 / 10 ** v.prec; const g = MULT.map(m => +(tick*m).toFixed(10));
    this.group = g[0]; this.gi = 0;
    this.el.querySelector('[data-c=group]').innerHTML = g.map((x, i) => `<option value="${x}">${this.eff() === 'one' ? x : '×' + MULT[i]}</option>`).join('');
  },
  /* 보기에 맞게 연결해요. 하나면 지금 칸 하나만, 여럿이면 칸(또는 거래소)마다. re = 하나 보기도 새로 연결 */
  refresh(re){ const v = this.app && this.app.v; if(v && v.sym && (v.sym !== this.sym || v.market !== this.market)) return this.onSymbol(v);
    if(!this.sym) return; this.lastSig = this.sig(); this.layoutDom();
    if(this.eff() === 'one'){ this.closeMulti(); if(re || !this.ws) this.connect() }
    else { if(this.ws){ this.ws.close(); this.ws = null; this.one = null } this.syncMulti() } },
  layoutDom(){ const eff = this.eff(), multi = eff !== 'one', el = this.el, m = this.market;
    el.querySelector('[data-c=ex]').hidden = m === 'hl' || eff === 'ex'; el.querySelector('.book-src').hidden = m !== 'hl' || multi;
    el.querySelectorAll('[data-c=ex] button').forEach(b => b.classList.toggle('on', b.dataset.v === this.ex));
    ['.book-head', '.book', '.imb'].forEach(s => { el.querySelector(s).hidden = multi }); el.querySelector('.mbooks').hidden = !multi;
    /* 여럿일 때는 종목마다 호가 단위가 달라서, 묶음을 "호가 단위의 몇 배"로 보여 줘요 */
    [...el.querySelector('[data-c=group]').options].forEach((op, i) => { const t = multi ? '×' + MULT[i] : op.value; if(op.textContent !== t) op.textContent = t }) },
  connect(){
    this.ws && this.ws.close();
    const o = this.one = { sym: this.sym, market: this.market, ex: this.ex, bids: new Map(), asks: new Map() };
    this.ws = openBook(o); this.layoutDom();
  },
  /* 여러 개: 칸마다(같은 종목 칸은 하나로 묶어요) 또는 지금 종목의 거래소 둘 */
  wantSpecs(){ const A = this.app, eff = this.eff(), v = A.v;
    if(eff === 'cells'){ const by = new Map();
      A.views.forEach((x, i) => { if(!x.sym) return; const ex = x.market === 'hl' ? 'HL' : this.ex, key = `${ex}|${x.market}|${x.sym}`, s = by.get(key);
        if(s){ s.cells.push(i + 1); if(x === A.active) s.view = x } else by.set(key, { key, sym: x.sym, market: x.market, ex, view: x, cells: [i + 1] }) });
      return [...by.values()].map(s => Object.assign(s, { tag: `칸 ${s.cells.join('·')}${s.view === A.active ? ' · 보는 칸' : ''}${s.market === 'hl' ? ' · HL' : ''}` })) }
    if(eff === 'ex' && v) return ['Binance', 'Bybit'].map(ex => ({ key: `${ex}|${v.market}|${v.sym}`, sym: v.sym, market: v.market, ex, view: v, tag: ex }));
    return [] },
  syncMulti(){ const L = this.specs = this.wantSpecs(), want = new Set(L.map(s => s.key));
    this.multi.forEach((o, k) => { if(!want.has(k)){ o.ws && o.ws.close(); this.multi.delete(k) } });
    L.forEach(s => { if(!this.multi.has(s.key)){ const o = { sym: s.sym, market: s.market, ex: s.ex, bids: new Map(), asks: new Map() }; o.ws = openBook(o); this.multi.set(s.key, o) } }) },
  closeMulti(){ this.multi.forEach(o => { o.ws && o.ws.close() }); this.multi.clear() },
  draw(){ if(!this.el || this.el.hidden || !this.sym) return; this.eff() === 'one' ? this.render() : this.renderMulti() },
  render(){
    if(this.el.hidden || !this.sym) return; const o = this.one || { bids: new Map(), asks: new Map() };
    /* 칸 높이에 맞춰 호가 줄 수를 정해요. 한 줄 높이는 실제로 그려진 줄에서 재요 (기기마다 달라서) */
    const ah = this.el.querySelector('.asks').clientHeight; if(ah) this.depth = Math.max(4, Math.min(40, Math.floor(ah / (this.rowH || 19))));
    const n = this.depth || 14, bids = aggOf(o.bids, 'bid', this.group || 0, n), asks = aggOf(o.asks, 'ask', this.group || 0, n);
    if(!bids.length || !asks.length){ const sk = '<div class="skel-row"></div>'.repeat(n); this.el.querySelector('.asks').innerHTML = sk; this.el.querySelector('.bids').innerHTML = sk; this.el.querySelector('.mid').innerHTML = '<span class="dim">호가 기다리는 중</span>'; return }
    const v = this.app.v, pr = v ? Math.max(0, v.prec) : 2;
    const B = cumOf(bids), A = cumOf(asks); const max = Math.max(B[B.length-1][2], A[A.length-1][2]);
    const row = ([p, q, c], side) => `<div class="brow ${side}"><i style="width:${(c/max*100).toFixed(1)}%"></i><span class="num">${LC.fmtN(p, pr)}</span><span class="num">${qtyTxt(q)}</span><span class="num">${LC.fmtBig(c)}</span></div>`;
    this.el.querySelector('.asks').innerHTML = A.slice().reverse().map(r => row(r, 'ask')).join('');
    this.el.querySelector('.bids').innerHTML = B.map(r => row(r, 'bid')).join('');
    const r0 = this.el.querySelector('.bids .brow'); if(r0 && r0.offsetHeight) this.rowH = r0.offsetHeight;
    const bb = bestOf(o.bids, 'bid'), ba = bestOf(o.asks, 'ask'), spread = ba - bb;
    /* 가운데 값은 차트 현재가. 차트 연결이 늦거나 다른 거래소라 호가와 0.3% 넘게 벌어지면 호가 가운데 값으로 */
    const md = (bb + ba) / 2, last = v && v.last && v.sym === this.sym && Math.abs(v.last.close / md - 1) < 0.003 ? v.last.close : md;
    this.el.querySelector('.mid').innerHTML = `<b class="${last >= (this.prevLast||last) ? 'up' : 'down'}">${LC.fmtN(last, pr)}</b> <small class="dim">스프레드 ${LC.fmtN(spread, pr)} (${(spread/ba*1e4).toFixed(2)}bp)</small>`;
    this.prevLast = last;
    const bs = B[B.length-1][2], as = A[A.length-1][2], r = bs / (bs + as) * 100;
    this.el.querySelector('.imb i').style.width = r.toFixed(1) + '%';
    this.el.querySelector('.imb-t').innerHTML = `<span class="up">매수 ${r.toFixed(1)}%</span><span class="down">매도 ${(100-r).toFixed(1)}%</span>`;
  },
  /* 여러 개: 칸(또는 거래소)마다 작은 호가. 줄 수는 칸 높이에 맞추고, 좁으면 누적 칸을 빼요 */
  renderMulti(){
    const host = this.el.querySelector('.mbooks'), L = this.specs, A = this.app, cells = this.eff() === 'cells';
    if(!L.length){ if(host.dataset.sig !== '-'){ host.dataset.sig = '-'; host.className = 'mbooks'; host.innerHTML = '<div class="empty">호가 기다리는 중</div>' } return }
    const cols = host.clientWidth >= 300 && (!cells || A.layout === '2h' || L.length >= 3);
    const sig = L.map(s => s.key + '/' + s.tag).join(',') + (cols ? '|c' : '');
    if(host.dataset.sig !== sig){ host.dataset.sig = sig; host.className = 'mbooks' + (cols ? ' cols' : '');
      host.innerHTML = L.map((s, i) => `<div class="obk${cells && s.view === A.active ? ' on' : ''}" data-i="${i}"${cells ? ' title="눌러서 이 칸의 차트 보기"' : ''}><div class="obk-h"><b>${esc(nmOf(s.sym, s.market))}</b><span class="dim">${esc(s.tag)}</span><span class="obk-sp num dim"></span></div><div class="obk-a"></div><div class="obk-m num"></div><div class="obk-b"></div><div class="obk-i"><i></i></div></div>`).join('') }
    L.forEach((s, i) => { const sec = host.children[i], o = this.multi.get(s.key); if(!sec || !o) return;
      const narrow = sec.clientWidth < 230, a = sec.querySelector('.obk-a'), b = sec.querySelector('.obk-b'), m = sec.querySelector('.obk-m'); sec.classList.toggle('narrow', narrow);
      const n = Math.max(2, Math.min(20, Math.floor(a.clientHeight / (this.rowM || 17)))), pv = s.view && s.view.sym === s.sym ? s.view.prec : null, pr = Math.max(0, pv != null ? pv : 2), g = +((1 / 10 ** pr) * MULT[this.gi || 0]).toFixed(10);
      const bids = aggOf(o.bids, 'bid', g, n), asks = aggOf(o.asks, 'ask', g, n);
      if(!bids.length || !asks.length){ const sk = '<div class="skel-row"></div>'.repeat(n); if(a.dataset.sk !== String(n)){ a.dataset.sk = String(n); a.innerHTML = sk; b.innerHTML = sk; m.innerHTML = '<span class="dim">호가 기다리는 중</span>' } return }
      a.dataset.sk = '';
      const B = cumOf(bids), As = cumOf(asks), max = Math.max(B[B.length - 1][2], As[As.length - 1][2]);
      const row = ([p, q, c], side) => `<div class="brow ${side}"><i style="width:${(c / max * 100).toFixed(1)}%"></i><span class="num">${LC.fmtN(p, pr)}</span><span class="num">${qtyTxt(q)}</span>${narrow ? '' : `<span class="num">${LC.fmtBig(c)}</span>`}</div>`;
      a.innerHTML = As.slice().reverse().map(r => row(r, 'ask')).join(''); b.innerHTML = B.map(r => row(r, 'bid')).join('');
      const r0 = b.firstElementChild; if(r0 && r0.offsetHeight) this.rowM = r0.offsetHeight;
      const bb = bestOf(o.bids, 'bid'), ba = bestOf(o.asks, 'ask'), mid = (bb + ba) / 2, bs = B[B.length - 1][2], as = As[As.length - 1][2], r = bs / (bs + as) * 100;
      m.innerHTML = `<b class="${mid >= (o.prevMid || mid) ? 'up' : 'down'}">${LC.fmtN(mid, pr)}</b> <small class="dim">매수 ${r.toFixed(0)}%</small>`; o.prevMid = mid;
      const bp = (ba - bb) / ba * 1e4; sec.querySelector('.obk-sp').textContent = `${bp.toFixed(bp < 1 ? 2 : 1)}bp`; sec.querySelector('.obk-i i').style.width = r.toFixed(1) + '%' });
  }
};

/* 휴대폰: 차트 오른쪽에 붙는 작은 호가창 (거래소 앱 거래 화면처럼, 주문 칸은 빼고)
   위: 펀딩비 / 다음 펀딩까지 남은 시간 · 가격·수량 줄 · 가운데: 큰 현재가와 표시 가격 · 아래: 매수·매도 비율, 보기(같이·매수만·매도만), 묶음.
   아래 줄의 호가 단추로 켜고 꺼요. 목록·메뉴 같은 창이 차트를 덮으면 그리기를 쉬고, 20초 넘게 안 보이면 연결을 끊어요 */
const hms = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return [s / 3600, s / 60 % 60, s % 60].map(x => String(Math.floor(x)).padStart(2, '0')).join(':') };
const VIEW_IC = { both:'<rect x="3" y="3" width="8" height="8" rx="1.5" fill="var(--down)"/><rect x="3" y="13" width="8" height="8" rx="1.5" fill="var(--up)"/><path d="M14 5h7M14 9h7M14 15h7M14 19h7" stroke="currentColor" stroke-width="2"/>',
  bid:'<rect x="3" y="3" width="8" height="18" rx="1.5" fill="var(--up)"/><path d="M14 5h7M14 9h7M14 15h7M14 19h7" stroke="currentColor" stroke-width="2"/>',
  ask:'<rect x="3" y="3" width="8" height="18" rx="1.5" fill="var(--down)"/><path d="M14 5h7M14 9h7M14 15h7M14 19h7" stroke="currentColor" stroke-width="2"/>' };
const VIEW_NM = { both:'매수·매도 같이', bid:'매수만', ask:'매도만' };
const SBK = {
  on: store.get('mBook', true), view: store.get('mBookView', 'both'), gi: 0, o: null,
  init(app){ const main = document.querySelector('.main'); if(this.el || !main) return; this.app = app;
    const el = this.el = document.createElement('div'); el.id = 'sbk'; el.className = 'sbk'; el.hidden = true;
    el.innerHTML = `<div class="sbk-fd" title="펀딩비 / 다음 펀딩까지 남은 시간"><span>펀딩비 / 남은 시간</span><b class="num">-</b></div>
      <div class="sbk-hd"><span>가격<small>(USDT)</small></span><span>수량<small class="sbk-u"></small></span></div>
      <div class="sbk-a"></div><div class="sbk-m"><b class="num"></b><small class="num" title="표시 가격(청산 기준 가격)"></small></div><div class="sbk-b"></div>
      <div class="sbk-r"><span class="up num"></span><i><b></b></i><span class="down num"></span></div>
      <div class="sbk-c"><button class="sbk-v"></button><select class="sbk-g" aria-label="호가 묶음"></select></div>`;
    main.appendChild(el);
    el.querySelector('.sbk-v').onclick = () => { this.view = ({ both:'bid', bid:'ask', ask:'both' })[this.view] || 'both'; store.set('mBookView', this.view); this.draw() };
    el.querySelector('.sbk-g').onchange = e => { this.gi = Math.max(0, e.target.selectedIndex); this.draw() };
    /* 호가 줄을 누르면 그 가격으로 가격 알림 창을 열어요 (거래소 앱에서 누르면 주문 가격이 들어가는 것처럼) */
    el.addEventListener('click', e => { const r = e.target.closest('.sbr[data-p]'); if(r && LC.srv && LC.srv.alerts) LC.srv.alerts(+r.dataset.p) });
    setInterval(() => { if(this.vis()) this.draw() }, 250);
    setInterval(() => this.tick(), 2000);
    LC.sbk = this; this.apply() },
  vis(){ const A = this.app; return !!(this.el && !this.el.hidden && A && !A.mPn && !document.hidden) },
  toggle(on){ this.on = on == null ? !this.on : !!on; store.set('mBook', this.on); this.apply();
    LC.toast && LC.toast(this.on ? '차트 옆 호가를 켰어요' : '차트 옆 호가를 껐어요. 아래 줄 호가 단추로 다시 켜요', '', 1800) },
  /* 휴대폰이고 켜져 있을 때만 보여요. 바뀌면 차트 폭을 다시 맞춰요 */
  apply(){ const A = this.app; if(!this.el || !A) return; const show = !!A.isPhone && this.on, b = document.querySelector('#mbar [data-m=book]');
    if(b){ b.classList.toggle('on', show); b.setAttribute('aria-pressed', show) }
    if(this.el.hidden !== show) return this.tick();
    this.el.hidden = !show; document.querySelector('.app').classList.toggle('m-bk', show);
    requestAnimationFrame(() => { A.views.forEach(v => v.resize && v.resize()); dispatchEvent(new Event('resize')) });
    this.tick(); if(show) this.draw() },
  key(){ const v = this.app && this.app.v; return v && v.sym ? `${v.market === 'hl' ? 'HL' : BOOK.ex}|${v.market}|${v.sym}` : '' },
  tick(){ const want = this.vis() ? this.key() : '';
    if(want){ this.offAt = 0; if(!this.o || this.o.key !== want) this.open(want) }
    else if(this.o){ this.offAt = this.offAt || Date.now(); if(Date.now() - this.offAt > 20000) this.close() } },
  open(key){ this.close(); const v = this.app.v, o = this.o = { key, sym: v.sym, market: v.market, ex: key.split('|')[0], bids: new Map(), asks: new Map() };
    o.ws = openBook(o);
    /* 선물이면 표시 가격·펀딩비·다음 펀딩 시각을 1초마다 받아요 */
    if(v.market === 'futures') o.mws = LC.openWS(`${LC.EP.futures.ws}/${v.sym.toLowerCase()}@markPrice@1s`, d => { if(d.e === 'markPriceUpdate' && d.s === o.sym){ o.mark = +d.p; o.rate = +d.r; o.next = +d.T } });
    this.el.querySelector('.sbk-u').textContent = `(${nmOf(v.sym, v.market)})`; this.prevLast = null; this.setupGroups(v) },
  close(){ const o = this.o; if(!o) return; o.ws && o.ws.close(); o.mws && o.mws.close(); this.o = null; this.offAt = 0 },
  setupGroups(v){ this.prec = v.prec; this.gi = 0; const t = 1 / 10 ** Math.max(0, v.prec != null ? v.prec : 2);
    this.el.querySelector('.sbk-g').innerHTML = MULT.map(m => { const x = +(t * m).toFixed(10); return `<option value="${x}">${x}</option>` }).join('') },
  draw(){ const o = this.o, A = this.app, v = A && A.v, el = this.el; if(!v) return;
    if(!o || o.key !== this.key()) return this.tick();
    if(v.prec !== this.prec) this.setupGroups(v);
    const pr = Math.max(0, v.prec != null ? v.prec : 2), g = +((1 / 10 ** pr) * MULT[this.gi || 0]).toFixed(10), V = this.view;
    const a = el.querySelector('.sbk-a'), b = el.querySelector('.sbk-b'), m = el.querySelector('.sbk-m'), vb = el.querySelector('.sbk-v');
    a.hidden = V === 'bid'; b.hidden = V === 'ask';
    if(vb.dataset.v !== V){ vb.dataset.v = V; vb.innerHTML = `<svg viewBox="0 0 24 24">${VIEW_IC[V]}</svg>`; vb.title = `보기: ${VIEW_NM[V]} (누르면 바꿔요)`; vb.setAttribute('aria-label', vb.title) }
    /* 펀딩: 선물만. 실시간 값이 없으면 차트가 받아 둔 값 */
    const fd = el.querySelector('.sbk-fd'), f = A.fund && A.fund.sym === v.sym ? A.fund : null, rate = o.rate != null && !isNaN(o.rate) ? o.rate : f ? f.rate : null, next = o.next || (f ? f.next : 0);
    fd.hidden = v.market !== 'futures';
    if(!fd.hidden){ const t = rate == null ? '-' : `<span class="${rate >= 0 ? 'up' : 'down'}">${(rate * 100).toFixed(4)}%</span> / ${next > Date.now() ? hms(next - Date.now()) : '-'}`; const fb = fd.querySelector('b'); if(fb.innerHTML !== t) fb.innerHTML = t }
    /* 줄 수: 칸 높이 ÷ 한 줄 높이 (한쪽만 보면 그쪽이 두 배) */
    const box = V === 'bid' ? b : a, n = Math.max(3, Math.min(40, Math.floor(box.clientHeight / (this.rowH || 20))));
    const bids = aggOf(o.bids, 'bid', g, n), asks = aggOf(o.asks, 'ask', g, n);
    if(!bids.length || !asks.length){ const sk = '<div class="sbr sk"><i></i></div>'.repeat(n); if(a.dataset.sk !== String(n)){ a.dataset.sk = String(n); a.innerHTML = sk; b.innerHTML = sk; m.querySelector('b').textContent = '호가 기다리는 중'; m.querySelector('b').className = 'dim'; m.querySelector('small').textContent = '' } return }
    a.dataset.sk = '';
    const show = (V === 'bid' ? [] : asks).concat(V === 'ask' ? [] : bids), maxQ = Math.max(...show.map(x => x[1]), 1e-12);
    const row = ([p, q], side) => `<div class="sbr ${side}" data-p="${p}"><i style="width:${Math.min(100, q / maxQ * 100).toFixed(1)}%"></i><span class="num">${LC.fmtN(p, pr)}</span><span class="num">${qtyTxt(q)}</span></div>`;
    if(V !== 'bid') a.innerHTML = asks.slice().reverse().map(r => row(r, 'ask')).join('');
    if(V !== 'ask') b.innerHTML = bids.map(r => row(r, 'bid')).join('');
    const r0 = el.querySelector('.sbr:not(.sk)'); if(r0 && r0.offsetHeight) this.rowH = r0.offsetHeight;
    /* 가운데: 큰 글씨는 현재가(차트와 0.3% 넘게 벌어지면 호가 가운데 값), 오르면 파랑·내리면 빨강. 작은 글씨는 표시 가격 */
    const bb = bestOf(o.bids, 'bid'), ba = bestOf(o.asks, 'ask'), md = (bb + ba) / 2;
    const last = v.last && v.loadedSym === v.sym && Math.abs(v.last.close / md - 1) < 0.003 ? v.last.close : md;
    if(this.prevLast != null && last !== this.prevLast) this.dir = last > this.prevLast ? 'up' : 'down'; this.prevLast = last;
    const mb = m.querySelector('b'); mb.textContent = LC.fmtN(last, pr); mb.className = 'num ' + (this.dir || 'up');
    const mark = o.mark || (f && f.mark) || 0; m.querySelector('small').textContent = mark ? LC.fmtN(mark, pr) : '';
    const sb = bids.reduce((s, [p, q]) => s + p * q, 0), sa = asks.reduce((s, [p, q]) => s + p * q, 0), r = sb / (sb + sa) * 100, rr = el.querySelector('.sbk-r');
    rr.children[0].textContent = `B ${r.toFixed(0)}%`; rr.children[2].textContent = `${(100 - r).toFixed(0)}% S`; rr.querySelector('i b').style.width = r.toFixed(1) + '%' }
};

/* 급등락 알림: 전체 종목 시세 흐름에서 1분·5분 사이 크게 움직인 종목 */
const MOVE = {
  id:'move', label:'급등락', events:[], hist:{}, last:{},
  cfg: Object.assign({ th1:1.5, th5:3, sound:true, toast:true }, store.get('moveCfg', {})),
  mount(el, app){
    this.el = el; this.app = app;
    el.innerHTML = `<div class="flow-ctl"><label>1분 <input type="number" step="0.1" min="0.2" data-c="th1" value="${this.cfg.th1}">%</label>
      <label>5분 <input type="number" step="0.1" min="0.5" data-c="th5" value="${this.cfg.th5}">%</label>
      <label class="chk"><input type="checkbox" data-c="sound" ${this.cfg.sound?'checked':''}>소리</label>
      <label class="chk"><input type="checkbox" data-c="toast" ${this.cfg.toast?'checked':''}>팝업</label><span class="qmark" title="지금 보고 있는 시장(선물/현물)의 모든 USDT 종목을 지켜보다가 1분·5분 사이 기준보다 크게 움직이면 알려 줘요. 같은 종목은 5분에 한 번만 알려요.">?</span></div>
      <div class="feed"></div>`;
    this.feed = el.querySelector('.feed');
    el.querySelector('.flow-ctl').onchange = e => { const k = e.target.dataset.c; if(!k) return;
      this.cfg[k] = e.target.type === 'checkbox' ? e.target.checked : Math.max(0.1, +e.target.value || this.cfg[k]); store.set('moveCfg', this.cfg) };
    this.feed.onclick = e => { const r = e.target.closest('[data-s]'); if(r) app.openSymbol(r.dataset.s, r.dataset.m) };
    LC.bus.on('tickers', d => this.onTickers(d));
    this.render();
  },
  onTickers({market, arr}){
    const now = Date.now(), sec = Math.floor(now / 5000);
    if(this.market !== market){ this.market = market; this.hist = {} }
    arr.forEach(r => {
      const s = r.s; if(!s.endsWith('USDT')) return; const c = +r.c; const h = this.hist[s] = this.hist[s] || [];
      if(!h.length || h[h.length-1][0] !== sec) h.push([sec, c]); else h[h.length-1][1] = c;
      while(h.length && h[0][0] < sec - 62) h.shift();
      if(+r.q < 5e5) return;
      const ref = (back) => { for(const x of h) if(x[0] >= sec - back) return x[1]; return null };
      const p1 = ref(12), p5 = ref(60);
      const c1 = p1 ? (c - p1) / p1 * 100 : 0, c5 = p5 ? (c - p5) / p5 * 100 : 0;
      let hit = null;
      if(Math.abs(c1) >= this.cfg.th1) hit = {w:'1분', ch:c1}; else if(Math.abs(c5) >= this.cfg.th5 && h[0][0] <= sec - 55) hit = {w:'5분', ch:c5};
      if(hit && (!this.last[s] || now - this.last[s] > 3e5)){
        this.last[s] = now; const ev = { s, m:market, ...hit, p:c, T:now };
        this.events.unshift(ev); if(this.events.length > 200) this.events.pop();
        if(this.cfg.sound) LC.beep(hit.ch > 0 ? 1046 : 330, 0.15, 0.12);
        if(this.cfg.toast) LC.toast(`${s.replace(/USDT$/,'')} ${hit.w} ${LC.fmtPct(hit.ch)} · ${LC.fmtPx(c)}`, hit.ch > 0 ? 'up' : 'down', 6000);
        this.render();
      }
    });
  },
  render(){
    this.feed.innerHTML = this.events.length ? this.events.map(e => `<div class="frow mv" data-s="${esc(e.s)}" data-m="${e.m}"><span><b>${esc(e.s.replace(/USDT$/,''))}</b> <small class="dim">${e.w}</small></span>
      <span class="num ${e.ch > 0 ? 'up' : 'down'}">${e.ch > 0 ? '급등' : '급락'} ${LC.fmtPct(e.ch)}</span><span class="num dim">${LC.fmtClock(e.T)}</span></div>`).join('')
      : '<div class="empty">아직 기준을 넘은 종목이 없어요. 켜 두면 여기 쌓여요.</div>';
  }
};

LC.panels.push(FLOW, BOOK, MOVE);
LC.Bubbles = Bubbles;
})();
