/* 하이퍼리퀴드: 고래 포지션, 고래 움직임, 청산 감지, 청산 지도 */
(() => {
const { esc, store } = LC;
const API = 'https://api.hyperliquid.xyz/info';
const N_WHALES = 120, POLL_MS = 45000;
const post = body => LC.fetchT(API, { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify(body) }, 10000).then(r => { if(!r.ok) throw new Error(r.status); return r.json() });
const toCoin = sym => { const b = sym.replace(/USDT$/, ''); return /^1000/.test(b) ? 'k' + b.slice(4) : b };
const toSym = coin => (/^k[A-Z]/.test(coin) ? '1000' + coin.slice(1) : coin) + 'USDT';
const short = a => a.slice(0, 6) + '…' + a.slice(-4);
const sleep = ms => new Promise(r => setTimeout(r, ms));
/* 순위표는 통째로 40MB예요. 최근 한 달 거래가 많은 순서로 적혀 있어서 앞 1MB(계정 1,100여 개)만 받아요. 통째로 받아 고를 때와 고래 포지션 금액이 비슷하게 잡혀요.
   부분 받기(Range)를 못 하는 브라우저에서는 그냥 받다가 1MB에서 끊어요 */
const LB = 'https://stats-data.hyperliquid.xyz/Mainnet/leaderboard', LB_MAX = 1e6, LB_KEEP = 24*36e5;
const lbGet = async headers => { const c = new AbortController(), t = setTimeout(() => c.abort(), 30000);
  try{ const r = await fetch(LB, { headers, signal:c.signal }); if(!r.ok) throw new Error(r.status);
    const rd = r.body.getReader(), dec = new TextDecoder(); let s = '', n = 0;
    while(n < LB_MAX){ const { done, value } = await rd.read(); if(done) break; n += value.length; s += dec.decode(value, { stream:true }) }
    return s.slice(0, LB_MAX) }
  finally{ clearTimeout(t); c.abort() } };
/* 중간에서 끊긴 글이면 마지막으로 온전한 계정까지만 읽어요 */
const lbRows = s => { try{ return JSON.parse(s).leaderboardRows }catch(e){}
  const k = s.lastIndexOf('"ethAddress"'), o = s.lastIndexOf('{', k), c = s.lastIndexOf(',', o); return JSON.parse(s.slice(0, c) + ']}').leaderboardRows };

const HL = LC.hl = {
  whales: [], pos: {}, marks: {}, moves: [], liqs: [], ready: false, lastPoll: 0,
  async start(){
    if(this.started) return; this.started = true;
    try{ await this.loadWhales() }catch(e){ this.err = '하이퍼리퀴드 순위표를 못 불러왔어요'; LC.bus.emit('hl', 'err'); return }
    /* 고래 창이나 고래 위젯을 보고 있을 때만 시세는 15초, 포지션은 45초마다. 닫혔거나 탭을 안 볼 땐 6분에 한 번 (청산 지도·알림용, 시세는 그때 같이) */
    setInterval(() => { if(this.watching()) this.loadMarks() }, 15000);
    this.poll(); setInterval(() => { if(this.watching() || Date.now() - (this.lastPoll || 0) > 360000) this.poll() }, POLL_MS);
    /* 탭을 다시 보면 밀린 조회를 바로 해요 */
    document.addEventListener('visibilitychange', () => { if(!document.hidden && Date.now() - this.lastPoll > (this.watching() ? POLL_MS : 360000)) this.poll() });
  },
  /* 오른쪽 고래 창이나 고래 위젯(청산 차트 · 포지션 맵 · 고래 쏠림)을 지금 보고 있나 */
  watching(){ const P = LC.panels && LC.panels.find(p => p.id === 'whale'); return !document.hidden && (!!(P && P.el && !P.el.hidden) || !!document.querySelector('.modal .wg-st')) },
  /* 순위표 앞부분에서 계좌가 100만 달러를 넘는 큰 계정 120개를 골라요 (하루에 한 번. 못 받으면 지난번 목록을 그대로 써요) */
  async loadWhales(){
    const c = store.get('hlWhales', null), has = c && Array.isArray(c.list) && c.list.length;
    if(has && Date.now() - c.t < LB_KEEP){ this.whales = c.list; return }
    try{
      let s; try{ s = await lbGet({ Range:`bytes=0-${LB_MAX - 1}` }) }catch(e){ s = await lbGet({}) }
      const perf = (r, w) => { const x = r.windowPerformances.find(p => p[0] === w); return x ? x[1] : {pnl:0, vlm:0} };
      const list = lbRows(s).filter(r => +r.accountValue > 1e6 && +perf(r, 'month').vlm > 0)
        .sort((a, b) => b.accountValue - a.accountValue).slice(0, N_WHALES)
        .map(r => ({ a:r.ethAddress, av:+r.accountValue, mp:+perf(r, 'month').pnl, name:r.displayName || '' }));
      if(!list.length) throw new Error('순위표가 비었어요');
      this.whales = list; store.set('hlWhales', { t:Date.now(), list });
    }catch(e){ if(!has) throw e; this.whales = c.list }
  },
  async loadMarks(){
    try{ const [meta, ctx] = await post({type:'metaAndAssetCtxs'}); meta.universe.forEach((u, i) => { this.marks[u.name] = +ctx[i].markPx }) }catch(e){}
  },
  async poll(){
    if(this.polling) return; this.polling = true;
    await this.loadMarks();
    const list = [...this.whales]; let i = 0;
    /* 고래 창을 보고 있으면 4줄로 빨리, 아니면 2줄로 천천히 (뒤에서 도는 조회가 시세 연결을 방해하지 않게) */
    const open = this.watching(), gap = open ? 120 : 400;
    const worker = async () => { while(i < list.length){ const w = list[i++]; try{ await this.check(w) }catch(e){} await sleep(gap) } };
    await Promise.all(open ? [worker(), worker(), worker(), worker()] : [worker(), worker()]);
    this.polling = false; this.ready = true; this.lastPoll = Date.now(); LC.bus.emit('hl', 'poll');
  },
  async check(w){
    const st = await post({ type:'clearinghouseState', user:w.a });
    const now = Date.now(), prev = this.pos[w.a];
    const cur = (st.assetPositions || []).map(x => { const p = x.position;
      return { coin:p.coin, szi:+p.szi, entry:+p.entryPx, val:+p.positionValue, upnl:+p.unrealizedPnl, liq: p.liquidationPx ? +p.liquidationPx : null, lev: p.leverage ? +p.leverage.value : null } });
    this.pos[w.a] = { t:now, list:cur, av:+(st.marginSummary || {}).accountValue || w.av };
    if(!prev) return;
    /* 이전과 비교해서 고래 움직임과 청산을 찾아요 */
    for(const p of prev.list){
      const n = cur.find(x => x.coin === p.coin && Math.sign(x.szi) === Math.sign(p.szi));
      const was = Math.abs(p.szi), now2 = n ? Math.abs(n.szi) : 0, mark = this.marks[p.coin] || p.entry;
      if(now2 < was * 0.7){
        const long = p.szi > 0, nearLiq = p.liq && (long ? mark <= p.liq * 1.02 : mark >= p.liq * 0.98);
        let liqFill = null;
        if(nearLiq){ try{ const f = await post({ type:'userFillsByTime', user:w.a, startTime:prev.t - 5000, endTime:now + 1000 }); liqFill = f.find(x => x.coin === p.coin && x.liquidation) }catch(e){} }
        const usd = (was - now2) * (liqFill ? +liqFill.px : mark);
        if(liqFill) this.addLiq({ coin:p.coin, a:w.a, long, usd, px:+liqFill.px, T:+liqFill.time });
        else if(usd >= 2e5) this.addMove({ kind: now2 ? '줄임' : '종료', coin:p.coin, a:w.a, long, usd, px:mark, T:now });
      }
    }
    for(const n of cur){
      const p = prev.list.find(x => x.coin === n.coin && Math.sign(x.szi) === Math.sign(n.szi));
      const add = (Math.abs(n.szi) - (p ? Math.abs(p.szi) : 0)) * (this.marks[n.coin] || n.entry);
      if(add >= 2e5) this.addMove({ kind: p ? '늘림' : '진입', coin:n.coin, a:w.a, long:n.szi > 0, usd:add, px:this.marks[n.coin] || n.entry, T:now });
    }
  },
  addMove(m){ this.moves.unshift(m); this.moves = this.moves.slice(0, 200); LC.bus.emit('hl', 'move');
    if(m.usd >= 1e6 && !LC.alertHush()) LC.toast(`고래 ${m.long ? '롱' : '숏'} ${m.kind} · ${m.coin} $${LC.fmtBig(m.usd)}`, m.long ? 'up' : 'down', 6000) },
  addLiq(l){
    this.liqs.unshift(l); this.liqs = this.liqs.slice(0, 200); LC.bus.emit('hl', 'liq');
    const F = LC.panels.find(p => p.id === 'flow'); if(F && F.onLiq) F.onLiq({ ex:'Hyperliquid', s:toSym(l.coin), long:l.long, p:l.px, usd:l.usd, T:l.T });
    if(!LC.alertHush()) LC.toast(`하이퍼리퀴드 고래 ${l.long ? '롱' : '숏'} 청산 · ${l.coin} $${LC.fmtBig(l.usd)}`, 'alert', 8000); LC.ping(l.long ? 300 : 900, 0.2, 0.15);
  },
  /* 한 코인의 고래 포지션 전체 */
  positions(coin){
    const out = [];
    Object.entries(this.pos).forEach(([a, s]) => s.list.forEach(p => { if(!coin || p.coin === coin) out.push({ ...p, a }) }));
    return out.sort((x, y) => y.val - x.val);
  }
};

/* 차트 위 청산 지도: 고래 포지션의 청산가를 가격대별로 모아 오른쪽에 막대로 */
const MAP = {
  draw(ctx, dr, A){
    const P = LC.panels.find(p => p.id === 'whale'); if(!P || !P.cfg.map) return;
    const v = dr.v; if(v.market !== 'futures') return;
    const list = HL.positions(toCoin(v.sym)).filter(p => p.liq); if(!list.length) return;
    const top = v.series.coordinateToPrice(0), bot = v.series.coordinateToPrice(A.h); if(top == null || bot == null) return;
    const bins = 60, step = (top - bot) / bins, buck = new Array(bins).fill(null).map(() => ({l:0, s:0}));
    list.forEach(p => { const i = Math.floor((top - p.liq) / step); if(i >= 0 && i < bins) buck[i][p.szi > 0 ? 'l' : 's'] += p.val });
    const max = Math.max(...buck.map(b => b.l + b.s)); if(!max) return;
    const long = /^(4h|6h|12h|1d|3d|1w)$/.test(v.tf), h = A.h / bins, W = long ? Math.min(70, A.w * 0.1) : Math.min(160, A.w * 0.25);
    const lblMin = long ? [...buck].map(b => b.l + b.s).sort((a, b) => b - a)[1] || max : max * 0.35;   /* 긴 봉에선 큰 것 두 개만 금액 표시 */
    buck.forEach((b, i) => { if(!b.l && !b.s) return; const y = i * h;
      const wl = b.l / max * W, ws = b.s / max * W;
      ctx.fillStyle = 'rgba(240,97,109,.55)'; ctx.fillRect(A.w - wl, y + 1, wl, h - 2);
      ctx.fillStyle = 'rgba(91,156,246,.55)'; ctx.fillRect(A.w - wl - ws, y + 1, ws, h - 2);
      if(b.l + b.s >= lblMin && b.l + b.s > 0){ ctx.font = '11px  "Noto Sans KR", sans-serif'; ctx.fillStyle = document.documentElement.dataset.theme === 'light' ? '#3a3f4a' : '#e8eef6'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
        ctx.fillText('$' + LC.fmtBig(b.l + b.s), A.w - wl - ws - 4, y + h/2); ctx.textAlign = 'left' } });
    if(P.cfg.entries) list.slice(0, 12).forEach(p => { const y = dr.pToY(p.entry); if(y == null) return;
      ctx.strokeStyle = p.szi > 0 ? 'rgba(91,156,246,.8)' : 'rgba(240,97,109,.8)'; ctx.setLineDash([2,3]); ctx.beginPath(); ctx.moveTo(A.w - 220, y); ctx.lineTo(A.w, y); ctx.stroke(); ctx.setLineDash([]);
      ctx.font = '10px  "Noto Sans KR", sans-serif'; ctx.fillStyle = ctx.strokeStyle; ctx.fillText(`${p.szi > 0 ? '롱' : '숏'} $${LC.fmtBig(p.val)}`, A.w - 218, y - 3) });
  }
};
LC.overlays = LC.overlays || []; LC.overlays.push(MAP);

/* 오른쪽 창: 고래 */
const W = {
  id:'whale', label:'고래', icon:'<path d="M3 13c2-4 7-6 11-5 3 .7 5 3 7 2-1 3-3 5-6 5H9l-3 3v-3c-2-.5-3-1-3-2z"/><circle cx="15" cy="11" r=".8"/>',
  tab:'coin', cfg: Object.assign({ map:true, entries:false }, store.get('whaleCfg', {})),
  mount(el, app){
    this.el = el; this.app = app;
    el.innerHTML = `<div class="sub-tabs"><button data-t="coin" class="on">이 종목</button><button data-t="all">전체</button><button data-t="moves">움직임</button><button data-t="liqs">청산</button></div>
      <div class="flow-ctl"><label class="chk"><input type="checkbox" data-c="map" ${this.cfg.map?'checked':''}>차트에 청산 지도</label>
        <label class="chk"><input type="checkbox" data-c="entries" ${this.cfg.entries?'checked':''}>고래 진입가</label><span class="dim wh-st"></span></div>
      <div class="wh-sum"></div><div class="feed wh-feed"></div>`;
    el.querySelector('.sub-tabs').onclick = e => { const b = e.target.closest('button'); if(!b) return; this.tab = b.dataset.t;
      el.querySelectorAll('.sub-tabs button').forEach(x => x.classList.toggle('on', x === b)); this.render() };
    el.querySelector('.flow-ctl').onchange = e => { const k = e.target.dataset.c; if(k){ this.cfg[k] = e.target.checked; store.set('whaleCfg', this.cfg); if(e.target.checked) HL.start() } };
    el.querySelector('.wh-feed').onclick = e => { const r = e.target.closest('[data-s]'); if(r && !e.target.closest('a')) app.openSymbol(r.dataset.s, 'futures') };
    LC.bus.on('hl', () => { if(!this.el.hidden) this.render() });
    /* 고래 조회(계정 120개)는 처음 열 때 바로 하지 않아요. 고래 창이나 위젯을 열면 그때 시작하고,
       차트 청산 지도가 켜져 있으면 차트가 다 뜬 뒤 40초쯤 지나서 천천히 시작해요 */
    setTimeout(() => { if(this.cfg.map || !this.el.hidden) HL.start() }, 40000);
    setInterval(() => { if(!this.el.hidden) this.status() }, 1000);
  },
  onSymbol(){ if(!this.el.hidden) this.render() },
  onShow(on){ if(on){ HL.start(); this.render() } },
  status(){ const s = this.el.querySelector('.wh-st');
    s.textContent = HL.err ? HL.err : !HL.ready ? `고래 ${HL.whales.length}명 불러오는 중…` : `고래 ${HL.whales.length}명 · ${Math.round((Date.now() - HL.lastPoll)/1000)}초 전` },
  row(p){ const long = p.szi > 0, mark = HL.marks[p.coin], dist = p.liq && mark ? (p.liq/mark - 1)*100 : null;
    return `<div class="frow wh" data-s="${esc(toSym(p.coin))}"><span><b class="${long?'up':'down'}">${long?'롱':'숏'}</b> ${this.tab === 'all' ? `<b>${esc(p.coin)}</b> ` : ''}<a class="dim" href="https://hypurrscan.io/address/${esc(p.a)}" target="_blank" rel="noopener">${short(p.a)}</a></span>
      <span class="num">$${LC.fmtBig(p.val)}${p.lev ? ` <small class="dim">${p.lev}x</small>` : ''}</span><span class="num ${p.upnl >= 0 ? 'up' : 'down'}">${p.upnl >= 0 ? '+' : ''}${LC.fmtBig(p.upnl)}</span>
      <small class="num dim wh-2">진입 ${LC.fmtPx(p.entry)} · 청산 ${p.liq ? LC.fmtPx(p.liq) + (dist != null ? ` (${LC.fmtPct(dist)})` : '') : '없음'}</small></div>` },
  render(){
    this.status();
    const sum = this.el.querySelector('.wh-sum'), feed = this.el.querySelector('.wh-feed'), v = this.app.v;
    if(!HL.ready){ sum.innerHTML = ''; feed.innerHTML = '<div class="empty">하이퍼리퀴드 큰 계정들의 포지션을 모으는 중이에요. 처음엔 1분쯤 걸려요.</div>'; return }
    if(this.tab === 'coin' || this.tab === 'all'){
      const coin = v ? toCoin(v.sym) : 'BTC', list = HL.positions(this.tab === 'coin' ? coin : null).slice(0, 80);
      const L = list.filter(p => p.szi > 0), S = list.filter(p => p.szi < 0), sv = a => a.reduce((s, p) => s + p.val, 0);
      const avg = a => { const q = a.reduce((s, p) => s + Math.abs(p.szi), 0); return q ? a.reduce((s, p) => s + p.entry*Math.abs(p.szi), 0) / q : null };
      const lv = sv(L), svv = sv(S), r = lv + svv ? lv / (lv + svv) * 100 : 50;
      sum.innerHTML = this.tab === 'coin' ? `<div class="wh-head"><b>${esc(coin)}</b> 고래 ${list.length}명 <span class="dim">(하이퍼리퀴드에서 거래가 많은 큰 계좌 ${HL.whales.length}개 중)</span></div>
        <div class="imb"><div class="imb-bar"><i style="width:${r.toFixed(1)}%"></i></div><div class="imb-t num"><span class="up">롱 $${LC.fmtBig(lv)} · 평단 ${avg(L) ? LC.fmtPx(avg(L)) : '-'}</span><span class="down">숏 $${LC.fmtBig(svv)} · 평단 ${avg(S) ? LC.fmtPx(avg(S)) : '-'}</span></div></div>` : '<div class="wh-head">모든 코인에서 가장 큰 고래 포지션</div>';
      feed.innerHTML = list.length ? list.map(p => this.row(p)).join('') : '<div class="empty">이 코인에 포지션을 가진 고래가 없어요</div>';
    } else if(this.tab === 'moves'){
      sum.innerHTML = '<div class="wh-head">고래가 $20만 이상 들어가거나 줄이거나 끝낸 기록 <span class="dim">(45초마다 확인)</span></div>';
      feed.innerHTML = HL.moves.length ? HL.moves.map(m => `<div class="frow wh" data-s="${esc(toSym(m.coin))}"><span><b class="${m.long?'up':'down'}">${m.long?'롱':'숏'} ${m.kind}</b> <b>${esc(m.coin)}</b> <a class="dim" href="https://hypurrscan.io/address/${esc(m.a)}" target="_blank" rel="noopener">${short(m.a)}</a></span>
        <span class="num">$${LC.fmtBig(m.usd)}</span><span class="num dim">${LC.fmtClock(m.T)}</span></div>`).join('') : '<div class="empty">아직 기록이 없어요. 켜 두면 쌓여요.</div>';
    } else {
      sum.innerHTML = '<div class="wh-head">고래 계정의 실제 청산 <span class="dim">(포지션이 청산가 근처에서 사라지면 체결 기록으로 확인해요)</span></div>';
      feed.innerHTML = HL.liqs.length ? HL.liqs.map(l => `<div class="frow wh" data-s="${esc(toSym(l.coin))}"><span><b class="${l.long?'down':'up'}">${l.long?'롱 청산':'숏 청산'}</b> <b>${esc(l.coin)}</b> <a class="dim" href="https://hypurrscan.io/address/${esc(l.a)}" target="_blank" rel="noopener">${short(l.a)}</a></span>
        <span class="num">$${LC.fmtBig(l.usd)}</span><span class="num dim">${LC.fmtClock(l.T)}</span></div>`).join('') : '<div class="empty">아직 고래 청산이 없어요. 생기면 소리와 함께 여기와 체결·청산 탭에 떠요.</div>';
    }
  }
};
LC.panels.push(W);
})();
