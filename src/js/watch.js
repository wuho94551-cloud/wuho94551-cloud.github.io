/* 시장 알림: 사이트가 열려 있는 동안 급등락 · 거래 몰림 · 가격 벌어짐 · 큰 청산 · 김프 변화를 지켜보다가 알려요. 브라우저의 다른 탭을 보고 있어도 돼요 (서버·텔레그램 없이도 돼요).
   설정은 알림 설정 창의 "시장 알림"에서 해요. */
(() => {
const { store } = LC;
const DEF = { move:true, movePct:5, moveScope:'all', moveRep:4, liq:false, liqUsd:1e6, kimp:false, kimpPp:1.5, vol:true, volPct:10, gap:true, gapPct:2 };
const VMIN = 5e6, VTELL = 2e7;   /* 거래 몰림 · 가격 벌어짐을 적는 최소 하루 거래대금, 거래 몰림을 알리는 최소 */
const W = LC.watch = {
  cfg(){ return Object.assign({}, DEF, store.get('watchCfg', {})) },
  set(k, v){ const c = this.cfg(); c[k] = v; store.set('watchCfg', c); this.apply() },
  hist: {}, vh: {}, seen: {}, spQ: [], cool: {}, last: {}, mvQ: [], mvR: [], liqWS: null, kpT: null, kp: [],
  usd: x => '$' + (x >= 1e6 ? (x / 1e6).toFixed(x >= 1e7 ? 0 : 1) + 'M' : (x / 1e3).toFixed(0) + 'K'),
  /* 10초에 한 번 재요. 다른 탭을 보는 동안에는 브라우저가 타이머를 1분에 한 번까지 늦추지만 실시간 시세는 제때 들어와서, 시세가 들어올 때(tickers)도 불러요.
     선물 시세가 끊겨 있으면 안 재요 (멈춘 값과 견주면 끊긴 동안 움직인 것까지 3분 안의 일로 잘못 알려요) */
  pulse(){ const now = Date.now(); const c = this.cfg(); if(now - (this.mvAt || 0) < 9500) return; this.mvAt = now; if(c.gap) this.tickGap();
    if(!this.spotOnly()){ if(now - (this.fAt || 0) < 20000){ this.tickMove(); this.tickVol() } } else if(c.move || c.vol) this.pull().then(ok => { if(ok){ this.tickMove(); if(c.vol) this.tickVol() } }) },
  /* 현물 차트를 보는 동안에는 목록이 현물 시세만 받아서 선물 가격이 멈춰 있어요. 그때는 선물 가격만 30초쯤마다 가볍게 받아요 (요청 무게 2. 거래대금까지는 한 시간에 한 번, 거래 몰림을 켜 뒀으면 1분에 한 번 · 무게 40) */
  spotOnly(){ const P = (LC.panels || []).find(p => p.id === 'list'); return !!P && P.market === 'spot' },
  async pull(){ const A = LC.app, T = A && A.tickers.futures, now = Date.now(); if(!T || navigator.onLine === false || now - (this.plAt || 0) < 21000) return false; this.plAt = now;
    try{ const R = LC.EP.futures.rest, inf = A.info.futures; if(now - (this.qAt || 0) > (this.cfg().vol ? 55e3 : 36e5)){ (await LC.getJSON(`${R}/ticker/24hr`)).forEach(r => { if(/USDT$/.test(r.symbol) && +r.quoteVolume > 0 && (!inf || inf[r.symbol])) T[r.symbol] = { c:+r.lastPrice, P:+r.priceChangePercent, q:+r.quoteVolume, h:+r.highPrice, l:+r.lowPrice }, this.seen[r.symbol] = now }); this.qAt = now }
      else (await LC.getJSON(`${R}/ticker/price`)).forEach(r => { const t = T[r.symbol]; if(t && +r.price > 0) t.c = +r.price }); return true }catch(e){ return false } },
  /* 급등락: 10초마다 가격을 적어 두고, 3분 전과 견줘요. 거래대금이 작은 종목(하루 $20M 아래)은 빼요. 같은 종목은 15분에 한 번만 재고,
     한 번 알린 뒤 4시간(moveRep) 동안은 그때보다 1.5배 넘게 움직였을 때만 다시 알려요. 하루 종일 출렁이는 종목 하나가 알림을 다 차지하지 않게요.
     시장이 통째로 출렁여서 1분 안에 셋 넘게 움직이면 하나씩 울리지 않고, 1분씩 모아서 한 번에 알려요 */
  tickMove(){ const c = this.cfg(); if(!c.move) return; const T = (LC.app && LC.app.tickers.futures) || {}, now = Date.now(), Q = this.mvQ;
    const favs = c.moveScope === 'fav' ? new Set(store.get('favs_futures', ['BTCUSDT','ETHUSDT','SOLUSDT','XRPUSDT','DOGEUSDT','BNBUSDT'])) : null;
    Object.keys(T).forEach(s => { const t = T[s]; if(!t || !t.c || (t.q || 0) < 2e7 || (favs && !favs.has(s))) return; const h = this.hist[s] = this.hist[s] || [];
      h.push([now, t.c]); while(h.length && now - h[0][0] > 185000) h.shift(); if(h.length < 2 || now - h[0][0] < 60000) return;
      const pct = (t.c / h[0][1] - 1) * 100; if(Math.abs(pct) < c.movePct || (this.cool[s] || 0) > now) return; this.cool[s] = now + 15 * 6e4; this.hist[s] = [];
      const o = this.last[s], near = o && now - o.t < c.moveRep * 36e5; if(near && Math.abs(pct) < Math.abs(o.pct) * 1.5){ o.n++; return } this.last[s] = { t: now, pct, n: 0 };
      Q.push({ s, pct, p: t.c, n: near ? o.n : 0, mins: Math.max(1, Math.round((now - h[0][0]) / 6e4)) }) });
    const R = this.mvR = this.mvR.filter(t => now - t < 6e4); if(!Q.length || now < (this.mvHold || 0)) return;
    const L = Q.splice(0).sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct)); L.forEach(() => R.push(now)); if(R.length >= 3) this.mvHold = now + 6e4;
    const nm = x => `${LC.assets.base(x.s)} ${x.pct > 0 ? '+' : ''}${x.pct.toFixed(1)}%`, look = up => ({ dir: up ? 'up' : 'down', dirText: up ? '▲ 급등' : '▼ 급락', tone: up ? 'up' : 'down' });
    if(L.length === 1){ const x = L[0]; return LC.bigAlert({ tag:'급등락', title: nm(x), sub:`${x.mins}분 만에 · 지금 ${LC.fmtPx(x.p)}${x.n ? ` · 앞서 알린 뒤 ${x.n}번 더 출렁임` : ''}`, ...look(x.pct > 0), sym:x.s }) }
    const up = L.filter(x => x.pct > 0).length, dn = L.length - up;
    LC.bigAlert({ tag:'급등락', title:`한꺼번에 ${[dn ? `급락 ${dn}개` : '', up ? `급등 ${up}개` : ''].filter(Boolean).join(' · ')}`, sub:`3분 안에 ${c.movePct}% 넘게 움직인 종목`, ...look(up > dn), list: L.map(x => `${nm(x)} · ${LC.fmtPx(x.p)}`), go: () => LC.app.showPanel('move'), ms: 12000 }) },
  /* 거래 몰림: 24시간 거래대금이 5분 사이 얼마나 불었는지 봐요. 시세에 이미 들어 있는 값이라 요청이 더 들지 않아요. 방금 새로 받은 종목만 재요 (컴퓨터가 자다 깨면 멈춰 있던 값이 한꺼번에 바뀌어요).
     2026년 11월의 지난 봉으로 세어 보니 하루 거래대금 $20M이 넘는 종목에서 10% 이상이 하루 대여섯 번 나왔어요 (209개 코인). 더 작은 종목은 기록에만 남겨요 */
  tickVol(){ const c = this.cfg(), T = (LC.app && LC.app.tickers.futures) || {}, now = Date.now(), L = [];
    Object.keys(T).forEach(s => { const t = T[s]; if(!t || !(t.q >= VMIN) || !t.c || now - (this.seen[s] || 0) > 15000) return; const h = this.vh[s] = this.vh[s] || [];
      while(h.length && now - h[0][0] > 305000) h.shift(); h.push([now, t.q, t.c]); const a = h[0], pct = (t.q / a[1] - 1) * 100;
      if(pct < c.volPct || (this.cool['v:' + s] || 0) > now) return; this.cool['v:' + s] = now + 4 * 36e5; this.vh[s] = [];
      L.push({ k:'vol', s, v:pct, usd:t.q - a[1], d:(t.c / a[2] - 1) * 100, mins:Math.max(1, Math.round((now - a[0]) / 6e4)), p:t.c, t:now }) });
    this.note(L); if(c.vol) this.tell(L.filter(x => T[x.s].q >= VTELL)); else this.tell([]) },
  /* 가격 벌어짐: 선물 체결가와 청산 기준 가격(마크 가격)의 차이. 30초에 한 번, 두 가격을 같이 받아서 견줘요 (요청 무게 12). 같은 종목은 한 시간에 한 번, 1.5배 넘게 더 벌어지면 바로 */
  async tickGap(){ const now = Date.now(), A = LC.app, T = A && A.tickers.futures; if(!T || navigator.onLine === false || now - (this.gpAt || 0) < 29000) return; this.gpAt = now;
    try{ const R = LC.EP.futures.rest, [pi, px] = await Promise.all([LC.getJSON(`${R}/premiumIndex`), LC.getJSON(`${R}/ticker/price`)]), c = this.cfg(), inf = A.info.futures, P = {}, L = []; px.forEach(x => P[x.symbol] = +x.price);
      pi.forEach(x => { const s = x.symbol, t = T[s], p = P[s], m = +x.markPrice; if(!/USDT$/.test(s) || !t || !(t.q >= VMIN) || !(p > 0 && m > 0) || (inf && !inf[s])) return; const v = (p / m - 1) * 100, o = this.last['g:' + s];
        if(Math.abs(v) < c.gapPct || (o && now - o.t < 36e5 && Math.abs(v) < Math.abs(o.v) * 1.5)) return; this.last['g:' + s] = { t:now, v }; L.push({ k:'gap', s, v, m, p, t:now }) });
      if(!c.gap) return; this.note(L); this.tell(L) }catch(e){} },
  /* 레이더 "몰림 · 벌어짐" 탭에 보이는 기록: 하루치, 100개까지. 두 창이 같이 적은 것은 하나로 */
  log(){ const now = Date.now(); return store.get('watchLog', []).filter(x => x && now - x.t < 864e5) },
  note(L){ if(!L.length) return; const O = this.log(), N = L.filter(x => !O.some(o => o.k === x.k && o.s === x.s && x.t - o.t < 6e4)); if(!N.length) return; store.set('watchLog', [...N, ...O].slice(0, 100)); LC.bus.emit('watchLog') },
  say: x => x.k === 'vol' ? `${LC.assets.base(x.s)} ${x.mins}분에 하루치의 ${x.v.toFixed(0)}%` : `${LC.assets.base(x.s)} ${x.v > 0 ? '+' : ''}${x.v.toFixed(1)}%`,
  /* 셋 넘게 한꺼번에 나오면 하나로 묶고, 1분 동안은 모아서 알려요 */
  tell(L){ const now = Date.now(), Q = this.spQ; Q.push(...L); if(!Q.length || now < (this.spHold || 0)) return; const A = Q.splice(0);
    ['vol', 'gap'].forEach(k => { const X = A.filter(x => x.k === k).sort((a, b) => Math.abs(b.v) - Math.abs(a.v)), tag = k === 'vol' ? '거래 몰림' : '가격 벌어짐'; if(!X.length) return;
      if(X.length >= 3){ this.spHold = now + 6e4; return LC.bigAlert({ tag, title:`한꺼번에 ${X.length}개`, sub: k === 'vol' ? '몇 분 사이 하루치 거래가 몰린 종목' : '체결가가 청산 기준 가격과 벌어진 종목', tone:'alert', list: X.slice(0, 8).map(x => this.say(x)), go: () => LC.radar.open('log'), ms: 12000 }) }
      X.forEach(x => { const up = (k === 'vol' ? x.d : x.v) >= 0;
        if(k === 'vol') LC.bigAlert({ tag, title:`${LC.assets.base(x.s)} ${this.usd(x.usd)}`, sub:`${x.mins}분 만에 하루치의 ${x.v.toFixed(0)}% · 그사이 가격 ${x.d >= 0 ? '+' : ''}${x.d.toFixed(1)}%`, dir: up ? 'up' : 'down', dirText: up ? '▲ 오르면서 몰림' : '▼ 내리면서 몰림', tone:'alert', sym:x.s });
        else LC.bigAlert({ tag, title:`${LC.assets.base(x.s)} ${x.v > 0 ? '+' : ''}${x.v.toFixed(1)}%`, sub:`체결가 ${LC.fmtPx(x.p)} · 청산 기준 ${LC.fmtPx(x.m)}`, dir: up ? 'up' : 'down', dirText: up ? '▲ 체결가가 더 높음' : '▼ 체결가가 더 낮음', tone:'alert', sym:x.s }) }) }) },
  onLiq(m){ const o = m && m.o, c = this.cfg(); if(!o || !c.liq) return; const p = +o.ap || +o.p, usd = p * +(o.z || o.q); if(!(usd >= c.liqUsd)) return; const long = o.S === 'SELL';
    LC.bigAlert({ tag:'청산', title:`${LC.assets.base(o.s)} ${long ? '롱' : '숏'} 청산 ${this.usd(usd)}`, sub:`가격 ${LC.fmtPx(p)} · 바이낸스 선물`, dir: long ? 'down' : 'up', dirText: long ? '▼ 롱이 털렸어요' : '▲ 숏이 털렸어요', tone: long ? 'down' : 'up', sym: o.s }) },
  /* 김프: 5분마다 업비트 BTC 원화 가격 ÷ (바이낸스 BTC × 환율). 최근 1시간 평균에서 정한 폭 이상 벗어나면 알려요 (컴퓨터가 자다 깬 뒤처럼 한 시간 넘은 값은 빼요) */
  async tickKimp(){ const c = this.cfg(); if(!c.kimp || navigator.onLine === false) return;
    try{ if(!this.fx || Date.now() - this.fxAt > 6e5){ const f = await LC.getJSON('https://open.er-api.com/v6/latest/USD'); this.fx = f.rates.KRW; this.fxAt = Date.now() }
      const [u, b] = await Promise.all([LC.getJSON('https://api.upbit.com/v1/ticker?markets=KRW-BTC'), LC.getJSON(`${LC.EP.spot.rest}/ticker/price?symbol=BTCUSDT`)]);
      const kp = (u[0].trade_price / (+b.price * this.fx) - 1) * 100; if(!isFinite(kp)) return; const now = Date.now(), K = this.kp = this.kp.filter(x => now - x[0] < 65 * 6e4), base = K.length >= 3 ? K.reduce((s, x) => s + x[1], 0) / K.length : null;
      K.push([now, kp]); if(K.length > 12) K.shift(); this.kpNow = kp;
      if(base != null && Math.abs(kp - base) >= c.kimpPp && (this.cool._kp || 0) < now){ this.cool._kp = now + 30 * 6e4; const up = kp > base;
        LC.bigAlert({ tag:'김프', title:`BTC 김프 ${kp >= 0 ? '+' : ''}${kp.toFixed(2)}%`, sub:`최근 평균 ${base.toFixed(2)}%에서 ${up ? '+' : ''}${(kp - base).toFixed(2)}%p`, dir: up ? 'up' : 'down', dirText: up ? '▲ 김프 확대' : '▼ 김프 축소', tone:'alert' }) } }catch(e){} },
  apply(){ const c = this.cfg(); if(c.vol !== this.volWas){ this.volWas = c.vol; this.vh = {} }
    if(c.liq && !this.liqWS) this.liqWS = LC.openWS(`${LC.EP.futures.ws}/!forceOrder@arr`, m => this.onLiq(m)); else if(!c.liq && this.liqWS){ try{ this.liqWS.close() }catch(e){} this.liqWS = null }
    clearInterval(this.kpT); this.kpT = null; if(c.kimp){ this.tickKimp(); this.kpT = setInterval(() => this.tickKimp(), 5 * 6e4) } else this.kp = [] },
  start(){ if(LC.bus) LC.bus.on('tickers', d => { if(d && d.market === 'futures'){ const now = this.fAt = Date.now(); (d.arr || []).forEach(r => { this.seen[r.s] = now }) } this.pulse() }); setInterval(() => this.pulse(), 10000); this.apply() }
};
window.addEventListener('DOMContentLoaded', () => setTimeout(() => W.start(), 4000));
})();
