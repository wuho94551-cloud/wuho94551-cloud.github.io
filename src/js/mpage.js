/* 휴대폰 세로 화면: 거래소 앱 차트 화면처럼 위에서 아래로 읽는 배치 (주문 기능은 없어요)
   맨 위 가격 칸(종목 · 큰 현재가 · 24시간 등락 · 표시 가격 | 24시간 고가·저가·거래대금 · 펀딩비)
   → 시간 단위 줄 → 차트(화면의 약 60%) → 지표 빠르게 켜기 → 기간별 등락 → 호가 / 깊이 / 체결.
   페이지를 아래로 밀어서 보고, 아래 탭(목록·차트·지표·알림·메뉴)은 늘 맨 아래에 있어요.
   가로로 눕힌 휴대폰이나 넓은 화면은 예전 배치 그대로예요.
   실시간 연결(표시 가격·호가·체결)은 보일 때만 열고, 안 보인 지 20초가 지나면 닫아요 */
(() => {
const { esc, store } = LC;
const kit = () => LC.bookKit;
const SVG = p => `<svg viewBox="0 0 24 24">${p}</svg>`;
const STAR = '<path d="M12 3.6l2.55 5.2 5.75.83-4.15 4.05.98 5.7L12 16.7l-5.13 2.68.98-5.7L3.7 9.63l5.75-.83z"/>';
const BELL = '<path d="M6 16v-5a6 6 0 0112 0v5l2 2H4z"/><path d="M10 20.5a2 2 0 004 0"/>';
const GEAR = '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.34 1.87l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.7 1.7 0 00-1.87-.34 1.7 1.7 0 00-1 1.55V21a2 2 0 11-4 0v-.09a1.7 1.7 0 00-1.1-1.55 1.7 1.7 0 00-1.87.34l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.7 1.7 0 00.34-1.87 1.7 1.7 0 00-1.55-1H3a2 2 0 110-4h.09a1.7 1.7 0 001.55-1.1 1.7 1.7 0 00-.34-1.87l-.06-.06a2 2 0 112.83-2.83l.06.06a1.7 1.7 0 001.87.34H9a1.7 1.7 0 001-1.55V3a2 2 0 114 0v.09a1.7 1.7 0 001 1.55 1.7 1.7 0 001.87-.34l.06-.06a2 2 0 112.83 2.83l-.06.06a1.7 1.7 0 00-.34 1.87V9a1.7 1.7 0 001.55 1H21a2 2 0 110 4h-.09a1.7 1.7 0 00-1.55 1z"/>';
/* 지표 빠르게 켜기: [이름, 지표 키들]. 앞쪽은 차트 위에 겹치는 것, null 뒤는 아래 칸 지표 */
const QI = [['MA', ['MAS', 'MA']], ['EMA', ['RIBBON']], ['BOLL', ['BB']], ['SAR', ['PSAR']], ['SUPER', ['ST']], ['VWAP', ['VWAP']], ['일목', ['ICHI']], null, ['VOL', ['VOL']], ['RSI', ['RSI']], ['MACD', ['MACD']], ['StochRSI', ['STOCHRSI']]];
/* 기간별 등락: UTC 0시(한국 오전 9시)에 시작하는 일봉 시가 기준 */
const RET = [['오늘', 0], ['7일', 7], ['30일', 30], ['90일', 90], ['180일', 180], ['1년', 365]];
const hms = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return [s / 3600, s / 60 % 60, s % 60].map(x => String(Math.floor(x)).padStart(2, '0')).join(':') };
const pct = v => v == null || !isFinite(v) ? '-' : (v > 0 ? '+' : '') + v.toFixed(2) + '%';
const cls = v => v == null || !isFinite(v) ? '' : v >= 0 ? 'up' : 'down';
const setH = (el, h) => { if(el && el.innerHTML !== h) el.innerHTML = h };
const setT = (el, t) => { if(el && el.textContent !== t) el.textContent = t };
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

const MP = {
  on: false, tab: store.get('mTab', 'book'), gi: 0, ob: null, tr: null, mk: null, obIn: false,
  init(app){ if(this.app) return; this.app = app; const root = document.querySelector('.app'), main = document.querySelector('.main'); if(!root || !main) return;
    const top = this.top = document.createElement('div'); top.id = 'mtop';
    top.innerHTML = `<div class="mt-row"><button class="mt-sym" id="mtSym" title="눌러서 종목 찾기 · 위아래로 밀면 내 목록의 다음/앞 종목"><b></b><span class="mt-tag"></span><i class="mt-caret">▾</i><small class="mt-name"></small></button>
        <span class="mt-act"><button data-a="fav" aria-label="관심 항목에 넣기">${SVG(STAR)}</button><button data-a="al" aria-label="알림">${SVG(BELL)}</button></span></div>
      <div class="mt-px"><div class="mt-l"><b class="mt-last num">-</b><div class="mt-sub num"></div><div class="mt-mark num"></div></div>
        <dl class="mt-r num"><dt>24시간 고가</dt><dd data-k="h">-</dd><dt>24시간 저가</dt><dd data-k="l">-</dd><dt>24시간 거래대금</dt><dd data-k="q">-</dd><dt data-k="fl">펀딩비</dt><dd data-k="f">-</dd><dt data-k="nl">다음 펀딩</dt><dd data-k="n">-</dd></dl></div>`;
    root.insertBefore(top, main);
    const below = this.below = document.createElement('div'); below.id = 'mbelow';
    below.innerHTML = `<div class="mq" role="toolbar" aria-label="지표 빠르게 켜기">${QI.map((q, i) => q ? `<button data-q="${i}">${esc(q[0])}</button>` : '<i></i>').join('')}<button class="mq-set" data-q="set" aria-label="지표 더 고르기">${SVG(GEAR)}</button></div>
      <div class="mr" title="UTC 0시(한국 오전 9시)에 시작하는 일봉 시가와 지금 가격을 비교해요">${RET.map(([n], i) => `<div><span>${n}</span><b data-r="${i}">-</b></div>`).join('')}</div>
      <div class="mo"><div class="mo-tabs"><button data-t="book">호가</button><button data-t="depth">깊이</button><button data-t="trades">체결</button><span class="mo-src dim"></span></div>
        <div class="mo-ratio num"><span class="up">-</span><i><b></b><s></s></i><span class="down">-</span></div>
        <div class="mo-ctl"><span class="seg" data-c="ex"><button data-v="Binance">Binance</button><button data-v="Bybit">Bybit</button></span><label class="mo-g">묶음 <select aria-label="호가 묶음"></select></label></div>
        <div class="mo-body" data-b="book"><div class="mo-h"><span><i>수량</i><i>매수 가격</i></span><span><i>매도 가격</i><i>수량</i></span></div><div class="mo-rows"></div></div>
        <div class="mo-body" data-b="depth"><canvas class="mo-cv"></canvas></div>
        <div class="mo-body" data-b="trades"><div class="mo-th"><span>시간</span><span>가격</span><span>수량</span></div><div class="mo-tl"></div></div></div>`;
    main.after(below);
    app.bindSymSwipe && app.bindSymSwipe(top.querySelector('#mtSym'));
    top.querySelector('.mt-act').onclick = e => { const b = e.target.closest('[data-a]'), v = app.v; if(!b || !v) return;
      if(b.dataset.a === 'fav'){ app.favToggle(v.sym, v.market); this.drawTop(true) } else if(LC.srv && LC.srv.alerts) LC.srv.alerts() };
    below.querySelector('.mq').onclick = e => { const b = e.target.closest('[data-q]'); if(!b) return; if(b.dataset.q === 'set') return app.indModal(); this.qToggle(+b.dataset.q) };
    below.querySelector('.mo-tabs').onclick = e => { const b = e.target.closest('[data-t]'); if(!b) return; this.tab = b.dataset.t; store.set('mTab', this.tab); this.layoutOb(); this.sync(); this.drawOb() };
    below.querySelector('[data-c=ex]').onclick = e => { const b = e.target.closest('[data-v]'), B = kit().book; if(!b) return; B.ex = b.dataset.v; store.set('bookEx', B.ex); this.sync(); this.layoutOb() };
    below.querySelector('.mo-g select').onchange = e => { this.gi = Math.max(0, e.target.selectedIndex); this.drawOb() };
    /* 호가 줄을 누르면 그 가격이 들어간 가격 알림 창 */
    below.querySelector('.mo-rows').onclick = e => { const r = e.target.closest('[data-p]'); if(r && LC.srv && LC.srv.alerts) LC.srv.alerts(+r.dataset.p) };
    if('IntersectionObserver' in window) new IntersectionObserver(es => { this.obIn = es.some(x => x.isIntersecting); this.sync() }, { root: root, rootMargin: '150px 0px' }).observe(below.querySelector('.mo'));
    else this.obIn = true;
    addEventListener('resize', () => this.apply());
    document.addEventListener('visibilitychange', () => this.tick());
    setInterval(() => this.tick(), 400);
    LC.mpage = this; this.layoutOb() },
  /* 휴대폰이고 세로일 때만 이 배치 */
  apply(){ const A = this.app; if(!A || !this.top) return; const on = !!A.isPhone && innerWidth <= 760 && innerHeight >= innerWidth;
    /* 차트는 크기가 바뀌면 저절로 맞춰져요(autoSize) */
    if(on !== this.on){ this.on = on; document.querySelector('.app').classList.toggle('m-page', on); if(!on) this.closeAll(); else this.drawTop(true) }
    this.tick() },
  vis(){ const A = this.app; return this.on && !!A && !A.mPn && !document.hidden },
  tick(){ if(!this.on) return; this.sync(); if(!this.vis()) return; const v = this.app.v; if(!v) return;
    this.n = (this.n || 0) + 1; this.drawTop(); this.drawQuick(); if(this.n % 3 === 1) this.drawRet(); if(this.obIn) this.drawOb() },
  /* 연결 맞추기: 표시 가격(선물) · 호가 · 체결 */
  sync(){ const A = this.app, v = A && A.v, vis = this.vis() && !!v, now = Date.now();
    const keep = (name, want, open) => { const c = this[name];
      if(want){ if(!c || c.key !== want){ c && c.close(); this[name] = open(want) } this[name].off = 0 }
      else if(c){ c.off = c.off || now; if(now - c.off > 20000){ c.close(); this[name] = null } } };
    keep('mk', vis && v.market === 'futures' ? 'mk|' + v.sym : '', key => this.openMark(key, v.sym));
    const ex = v && v.market === 'hl' ? 'HL' : kit().book.ex;
    keep('ob', vis && this.obIn && this.tab !== 'trades' ? `${ex}|${v.market}|${v.sym}` : '', key => this.openOb(key, v));
    keep('tr', vis && this.obIn && this.tab === 'trades' ? `tr|${v.market}|${v.sym}` : '', key => this.openTr(key, v)) },
  closeAll(){ ['mk', 'ob', 'tr'].forEach(k => { if(this[k]){ this[k].close(); this[k] = null } }) },
  openMark(key, sym){ const o = { key, close(){ this.ws && this.ws.close() } };
    o.ws = LC.openWS(`${LC.EP.futures.ws}/${sym.toLowerCase()}@markPrice@1s`, d => { if(d.e === 'markPriceUpdate' && d.s === sym){ o.mark = +d.p; o.rate = +d.r; o.next = +d.T } }); return o },
  openOb(key, v){ const o = { key, sym: v.sym, market: v.market, ex: key.split('|')[0], bids: new Map(), asks: new Map(), close(){ this.ws && this.ws.close() } }; o.ws = kit().openBook(o);
    this.setupGroups(v); return o },
  openTr(key, v){ const o = { key, list: [], close(){ this.ws && this.ws.close() } }, s = v.sym, push = x => { o.list.unshift(x); if(o.list.length > 40) o.list.length = 40 };
    if(v.market === 'hl'){ o.ws = LC.openWS('wss://api.hyperliquid.xyz/ws', d => { if(d.channel === 'trades' && Array.isArray(d.data)) d.data.forEach(x => { if(x.coin === s) push({ p: +x.px, q: +x.sz, t: +x.time, buy: x.side === 'B' }) }) }, null,
        w => w.send(JSON.stringify({ method:'subscribe', subscription:{ type:'trades', coin:s } }))); o.ws.keepAlive({ method:'ping' }, 45000); o.src = 'Hyperliquid 체결' }
    else { o.ws = LC.openWS(`${LC.EP[v.market].ws}/${s.toLowerCase()}@aggTrade`, d => { if(d.e === 'aggTrade' && d.s === s) push({ p: +d.p, q: +d.q, t: +d.T, buy: !d.m }) }); o.src = 'Binance 체결' }
    return o },
  setupGroups(v){ if(this.gp === v.prec && this.gs === v.sym) return; this.gp = v.prec; this.gs = v.sym; this.gi = 0; const t = 1 / 10 ** Math.max(0, v.prec != null ? v.prec : 2);
    this.below.querySelector('.mo-g select').innerHTML = kit().MULT.map(m => { const x = +(t * m).toFixed(10); return `<option value="${x}">${x}</option>` }).join('') },
  /* 맨 위 가격 칸 */
  drawTop(force){ const A = this.app, v = A && A.v, el = this.top; if(!v || !el || (!force && !this.vis())) return;
    const t = (A.tickers[v.market] || {})[v.sym] || {}, pr = Math.max(0, v.prec != null ? v.prec : 2), P = t.P != null ? +t.P : null;
    const last = v.last && v.loadedSym === v.sym ? v.last.close : +t.c || 0, [nm] = LC.assets && LC.assets.info ? LC.assets.info(v.sym, v.market) : [''];
    setT(el.querySelector('.mt-sym b'), kit().nmOf(v.sym, v.market)); setT(el.querySelector('.mt-tag'), v.market === 'futures' ? '무기한' : v.market === 'spot' ? '현물' : LC.hlm ? LC.hlm.label(v.sym) : 'HL');
    setT(el.querySelector('.mt-name'), nm && nm !== kit().nmOf(v.sym, v.market) ? nm : v.sym);
    const lb = el.querySelector('.mt-last'); setT(lb, last ? LC.fmtN(last, pr) : '-'); lb.className = 'mt-last num ' + cls(P);
    setH(el.querySelector('.mt-sub'), P == null ? '' : `<span class="${cls(P)}">${pct(P)}</span> <span class="dim">24시간</span>`);
    const m = this.mk, f = A.fund && A.fund.sym === v.sym ? A.fund : null, mark = v.market === 'futures' ? (m && m.mark) || (f && f.mark) : 0;
    setH(el.querySelector('.mt-mark'), mark ? `표시 가격 <b>${LC.fmtN(mark, pr)}</b>` : '');
    const dd = k => el.querySelector(`[data-k="${k}"]`);
    setT(dd('h'), t.h ? LC.fmtN(+t.h, pr) : '-'); setT(dd('l'), t.l ? LC.fmtN(+t.l, pr) : '-'); setT(dd('q'), t.q ? LC.fmtBig(+t.q) : '-');
    const rate = m && m.rate != null && !isNaN(m.rate) ? m.rate : f ? f.rate : null, next = (m && m.next) || (f && f.next) || 0;
    dd('fl').hidden = dd('f').hidden = dd('nl').hidden = dd('n').hidden = v.market !== 'futures';
    setH(dd('f'), rate == null ? '-' : `<span class="${cls(rate)}">${(rate * 100).toFixed(4)}%</span>`); setT(dd('n'), next > Date.now() ? hms(next - Date.now()) : '-');
    const fav = el.querySelector('[data-a=fav]'), on = A.favOf ? A.favOf(v.market).includes(v.sym) : false;
    if(fav.classList.contains('on') !== on){ fav.classList.toggle('on', on); fav.setAttribute('aria-label', on ? '관심 항목에서 빼기' : '관심 항목에 넣기') } },
  /* 지표 빠르게 켜기: 켜져 있으면 끄고, 꺼져 있으면 켜요 */
  drawQuick(){ const v = this.app.v; if(!v) return; const sig = v.inds.map(i => i.key).join(','); if(sig === this.qs) return; this.qs = sig;
    this.below.querySelectorAll('.mq [data-q]').forEach(b => { const q = QI[+b.dataset.q]; if(q) b.classList.toggle('on', v.inds.some(i => q[1].includes(i.key))) }) },
  qToggle(i){ const v = this.app.v, q = QI[i]; if(!v || !q) return; const have = v.inds.filter(x => q[1].includes(x.key));
    if(have.length) have.forEach(x => v.removeInd(x)); else v.addInd(q[1][0]);
    LC.toast && LC.toast(`${q[0]} ${have.length ? '껐어요' : '켰어요'}`, '', 1200); this.qs = null; this.drawQuick() },
  /* 기간별 등락: 일봉을 한 번 받아 10분 보관 */
  async loadRet(v){ const key = v.market + '|' + v.sym; if(this.rcBusy === key) return; this.rcBusy = key;
    try{ let k;
      if(v.market === 'hl'){ const r = LC.hlm ? await LC.hlm.klines(v.sym, '1d') : []; k = r.map(x => [x.time * 1000, x.open, x.close]) }
      else { const r = await LC.getJSON(`${LC.EP[v.market].rest}/klines?symbol=${v.sym}&interval=1d&limit=370`); k = Array.isArray(r) ? r.map(x => [+x[0], +x[1], +x[4]]) : [] }
      this.rc = { key, at: Date.now(), k } }
    catch(_){ this.rc = { key, at: Date.now(), k: [] } } finally { this.rcBusy = null } this.drawRet() },
  drawRet(){ const A = this.app, v = A.v; if(!v) return; const key = v.market + '|' + v.sym, rc = this.rc;
    if(!rc || rc.key !== key || Date.now() - rc.at > 6e5) this.loadRet(v);
    const k = rc && rc.key === key ? rc.k : [], t = (A.tickers[v.market] || {})[v.sym] || {}, last = v.last && v.loadedSym === v.sym ? v.last.close : +t.c || 0;
    RET.forEach(([, d], i) => { const b = this.below.querySelector(`[data-r="${i}"]`), c = k.length > d ? k[k.length - 1 - d] : null, r = c && last && c[1] ? (last / c[1] - 1) * 100 : null;
      setT(b, pct(r)); b.className = cls(r) }) },
  layoutOb(){ const b = this.below; if(!b) return; const hl = this.app && this.app.v && this.app.v.market === 'hl';
    b.querySelectorAll('.mo-tabs [data-t]').forEach(x => x.classList.toggle('on', x.dataset.t === this.tab));
    b.querySelectorAll('.mo-body').forEach(x => { x.hidden = x.dataset.b !== this.tab });
    b.querySelector('[data-c=ex]').hidden = hl || this.tab === 'trades'; b.querySelector('.mo-g').hidden = this.tab !== 'book';
    b.querySelectorAll('[data-c=ex] button').forEach(x => x.classList.toggle('on', x.dataset.v === kit().book.ex)) },
  /* 호가 / 깊이 / 체결 */
  drawOb(){ const v = this.app.v, b = this.below; if(!v || !b) return; this.layoutOb(); const pr = Math.max(0, v.prec != null ? v.prec : 2), K = kit();
    const src = b.querySelector('.mo-src'), ratio = b.querySelector('.mo-ratio');
    if(this.tab === 'trades'){ const o = this.tr; setT(src, o ? o.src : '');
      const L = o ? o.list.slice(0, 30) : [], tl = b.querySelector('.mo-tl');
      setH(tl, L.length ? L.map(x => { const d = new Date(x.t); return `<div class="mo-t"><span class="dim">${LC.pad(d.getHours())}:${LC.pad(d.getMinutes())}:${LC.pad(d.getSeconds())}</span><span class="${x.buy ? 'up' : 'down'}">${LC.fmtN(x.p, pr)}</span><span>${K.qtyTxt(x.q)}</span></div>` }).join('') : '<div class="mo-empty dim">체결 기다리는 중</div>');
      const bq = L.reduce((s, x) => s + (x.buy ? x.p * x.q : 0), 0), aq = L.reduce((s, x) => s + (x.buy ? 0 : x.p * x.q), 0); this.drawRatio(ratio, bq, aq, '최근 체결'); return }
    const o = this.ob; setT(src, o ? (o.ex === 'HL' ? 'Hyperliquid' : o.ex) + ' 호가' : '');
    if(!o){ this.drawRatio(ratio, 0, 0); return } this.setupGroups(v);
    const n = 20, g = this.tab === 'book' ? +((1 / 10 ** pr) * K.MULT[this.gi || 0]).toFixed(10) : 0, bids = K.aggOf(o.bids, 'bid', g, n), asks = K.aggOf(o.asks, 'ask', g, n);
    const sb = bids.reduce((s, [p, q]) => s + p * q, 0), sa = asks.reduce((s, [p, q]) => s + p * q, 0); this.drawRatio(ratio, sb, sa, '호가 20단계');
    if(this.tab === 'depth') return this.drawDepth(this.deepOf(v, o), pr);
    const rows = b.querySelector('.mo-rows');
    if(!bids.length || !asks.length){ setH(rows, '<div class="mo-empty dim">호가 기다리는 중</div>'); return }
    const maxQ = Math.max(...bids.map(x => x[1]), ...asks.map(x => x[1]), 1e-12), w = q => Math.min(100, q / maxQ * 100).toFixed(1) + '%';
    /* 줄은 한 번 만들고 글자·막대만 바꿔요. 매번 새로 만들면 누르는 사이에 줄이 바뀌어 눌림이 빠질 수 있어요 */
    if(rows.children.length !== n || !rows.firstElementChild.classList.contains('mo-r'))
      rows.innerHTML = Array.from({ length: n }, () => '<div class="mo-r"><div class="mo-b"><i></i><span></span><span class="up"></span></div><div class="mo-a"><i></i><span class="down"></span><span></span></div></div>').join('');
    const put = (c, L, side) => { if(!L){ if(c.dataset.p){ delete c.dataset.p; c.style.visibility = 'hidden' } return } const px = String(L[0]); if(c.dataset.p !== px) c.dataset.p = px; c.style.visibility = '';
      const bar = c.children[0], ww = w(L[1]); if(bar.style.width !== ww) bar.style.width = ww; const q = K.qtyTxt(L[1]), pt = LC.fmtN(L[0], pr);
      if(side === 'b'){ setT(c.children[1], q); setT(c.children[2], pt) } else { setT(c.children[1], pt); setT(c.children[2], q) } };
    for(let i = 0; i < n; i++){ const r = rows.children[i]; put(r.children[0], bids[i], 'b'); put(r.children[1], asks[i], 'a') } },
  /* 깊이: 바이낸스 실시간 호가는 20단계뿐이라, 깊이 탭이 보이는 동안 8초마다 더 깊은 호가(선물 1000 · 현물 500단계)를 한 번 받아 실시간 20단계 바깥에 이어 붙여요 */
  deepOf(v, o){ if(o.ex !== 'Binance' || v.market === 'hl' || !o.bids.size || !o.asks.size) return o; const key = v.market + '|' + v.sym, d = this.dp;
    if(!this.dpBusy && (!d || d.key !== key || Date.now() - d.at > 8000)){ this.dpBusy = true;
      LC.getJSON(`${LC.EP[v.market].rest}/depth?symbol=${v.sym}&limit=${v.market === 'futures' ? 1000 : 500}`)
        .then(r => { if(r && Array.isArray(r.bids) && Array.isArray(r.asks)) this.dp = { key, at: Date.now(), bids: r.bids.map(x => [+x[0], +x[1]]), asks: r.asks.map(x => [+x[0], +x[1]]) } })
        .catch(() => {}).finally(() => { this.dpBusy = false }) }
    if(!d || d.key !== key || Date.now() - d.at > 30000) return o;
    const lb = Math.min(...o.bids.keys()), ha = Math.max(...o.asks.keys());
    return { ex: o.ex, bids: new Map([...d.bids.filter(([p]) => p < lb), ...o.bids]), asks: new Map([...d.asks.filter(([p]) => p > ha), ...o.asks]) } },
  drawRatio(el, b, a, what){ const t = b + a, r = t ? b / t * 100 : 50, sp = el.children, bar = el.querySelector('i');
    setT(sp[0], t ? r.toFixed(2) + '%' : '-'); setT(sp[2], t ? (100 - r).toFixed(2) + '%' : '-'); bar.children[0].style.flexBasis = r.toFixed(2) + '%';
    if(what && el.title !== `매수·매도 비율 (${what})`) el.title = `매수·매도 비율 (${what})` },
  /* 깊이: 가운데 값에서 양쪽으로 누적 수량 계단 (매수 왼쪽 · 매도 오른쪽) */
  drawDepth(o, pr){ const cv = this.below.querySelector('.mo-cv'), W = cv.clientWidth, H = cv.clientHeight; if(!W || !H) return;
    const dpr = devicePixelRatio || 1; if(cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)){ cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr) }
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
    const B = [...o.bids].filter(x => x[1] > 0).sort((a, b) => b[0] - a[0]), A = [...o.asks].filter(x => x[1] > 0).sort((a, b) => a[0] - b[0]);
    const font = `11px ${LC.FONT || 'sans-serif'}`; c.font = font; c.fillStyle = css('--dim') || '#8b8f98';
    if(!B.length || !A.length){ c.textAlign = 'center'; c.fillText('호가 기다리는 중', W / 2, H / 2); return }
    /* 가운데 값에서 ±2%까지만 그려요. 멀리 있는 큰 벽 때문에 가까운 쪽이 납작해지지 않게, 누적도 그 안에서만 세요 */
    const mid = (B[0][0] + A[0][0]) / 2, half = Math.max(Math.min(Math.max(mid - B[B.length - 1][0], A[A.length - 1][0] - mid) || mid * 0.001, mid * 0.02), (A[0][0] - B[0][0]) * 0.6), padB = 18, padT = 16;
    let cb = 0, ca = 0; const cB = [], cA = []; for(const [p, q] of B){ if(p < mid - half) break; cB.push([p, cb += q]) } for(const [p, q] of A){ if(p > mid + half) break; cA.push([p, ca += q]) }
    const maxC = Math.max(cb, ca) || 1; this.dRange = [mid - half, mid + half, cB.length, cA.length];
    const X = p => (p - (mid - half)) / (2 * half) * W, Y = q => H - padB - q / maxC * (H - padB - padT);
    const area = (pts, col) => { c.beginPath(); c.moveTo(X(pts[0][0]), H - padB); let py = H - padB; pts.forEach(([p, q]) => { const x = X(p); c.lineTo(x, py); py = Y(q); c.lineTo(x, py) });
      c.lineTo(pts === cB ? 0 : W, py); c.lineTo(pts === cB ? 0 : W, H - padB); c.closePath(); c.globalAlpha = .18; c.fillStyle = col; c.fill(); c.globalAlpha = 1;
      c.beginPath(); c.moveTo(X(pts[0][0]), H - padB); py = H - padB; pts.forEach(([p, q]) => { const x = X(p); c.lineTo(x, py); py = Y(q); c.lineTo(x, py) }); c.lineTo(pts === cB ? 0 : W, py); c.strokeStyle = col; c.lineWidth = 1.5; c.stroke() };
    area(cB, css('--up') || '#5b9cf6'); area(cA, css('--down') || '#f0616d');
    c.fillStyle = css('--dim') || '#8b8f98'; c.textBaseline = 'alphabetic';
    c.textAlign = 'left'; c.fillText(LC.fmtN(mid - half, pr), 4, H - 4); c.textAlign = 'right'; c.fillText(LC.fmtN(mid + half, pr), W - 4, H - 4);
    c.textAlign = 'center'; c.fillStyle = css('--ink') || '#e6e8ec'; c.fillText(LC.fmtN(mid, pr), W / 2, H - 4);
    c.textAlign = 'left'; c.fillStyle = css('--dim') || '#8b8f98'; c.fillText('누적 ' + kit().qtyTxt(maxC), 4, 12) }
};
LC.mpage = MP;
})();
