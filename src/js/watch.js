/* 시장 알림: 사이트가 열려 있는 동안 급등락 · 큰 청산 · 김프 변화를 지켜보다가 알려요. 브라우저의 다른 탭을 보고 있어도 돼요 (서버·텔레그램 없이도 돼요).
   설정은 알림 설정 창의 "시장 알림"에서 해요. */
(() => {
const { store } = LC;
const DEF = { move:true, movePct:5, moveScope:'all', moveRep:4, liq:false, liqUsd:1e6, kimp:false, kimpPp:1.5 };
const W = LC.watch = {
  cfg(){ return Object.assign({}, DEF, store.get('watchCfg', {})) },
  set(k, v){ const c = this.cfg(); c[k] = v; store.set('watchCfg', c); this.apply() },
  hist: {}, cool: {}, last: {}, mvQ: [], mvR: [], liqWS: null, kpT: null, kp: [],
  usd: x => '$' + (x >= 1e6 ? (x / 1e6).toFixed(x >= 1e7 ? 0 : 1) + 'M' : (x / 1e3).toFixed(0) + 'K'),
  /* 10초에 한 번 재요. 다른 탭을 보는 동안에는 브라우저가 타이머를 1분에 한 번까지 늦추지만 실시간 시세는 제때 들어와서, 시세가 들어올 때(tickers)도 불러요.
     선물 시세가 끊겨 있으면 안 재요 (멈춘 값과 견주면 끊긴 동안 움직인 것까지 3분 안의 일로 잘못 알려요) */
  pulse(){ const now = Date.now(); if(now - (this.mvAt || 0) < 9500 || !this.cfg().move) return; this.mvAt = now; if(this.spotOnly()) this.pull().then(ok => { if(ok) this.tickMove() }); else if(now - (this.fAt || 0) < 20000) this.tickMove() },
  /* 현물 차트를 보는 동안에는 목록이 현물 시세만 받아서 선물 가격이 멈춰 있어요. 그때는 선물 가격만 30초쯤마다 가볍게 받아요 (요청 무게 2. 거래대금까지는 한 시간에 한 번) */
  spotOnly(){ const P = (LC.panels || []).find(p => p.id === 'list'); return !!P && P.market === 'spot' },
  async pull(){ const A = LC.app, T = A && A.tickers.futures, now = Date.now(); if(!T || navigator.onLine === false || now - (this.plAt || 0) < 21000) return false; this.plAt = now;
    try{ const R = LC.EP.futures.rest, inf = A.info.futures; if(now - (this.qAt || 0) > 36e5){ (await LC.getJSON(`${R}/ticker/24hr`)).forEach(r => { if(/USDT$/.test(r.symbol) && +r.quoteVolume > 0 && (!inf || inf[r.symbol])) T[r.symbol] = { c:+r.lastPrice, P:+r.priceChangePercent, q:+r.quoteVolume, h:+r.highPrice, l:+r.lowPrice } }); this.qAt = now }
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
  apply(){ const c = this.cfg();
    if(c.liq && !this.liqWS) this.liqWS = LC.openWS(`${LC.EP.futures.ws}/!forceOrder@arr`, m => this.onLiq(m)); else if(!c.liq && this.liqWS){ try{ this.liqWS.close() }catch(e){} this.liqWS = null }
    clearInterval(this.kpT); this.kpT = null; if(c.kimp){ this.tickKimp(); this.kpT = setInterval(() => this.tickKimp(), 5 * 6e4) } else this.kp = [] },
  start(){ if(LC.bus) LC.bus.on('tickers', d => { if(d && d.market === 'futures') this.fAt = Date.now(); this.pulse() }); setInterval(() => this.pulse(), 10000); this.apply() }
};
window.addEventListener('DOMContentLoaded', () => setTimeout(() => W.start(), 4000));
})();
