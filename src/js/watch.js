/* 시장 알림: 사이트가 열려 있는 동안 급등락 · 큰 청산 · 김프 변화를 지켜보다가 알려요 (서버·텔레그램 없이도 돼요).
   설정은 알림 설정 창의 "시장 알림"에서 해요. */
(() => {
const { store } = LC;
const DEF = { move:true, movePct:5, moveScope:'all', liq:false, liqUsd:1e6, kimp:false, kimpPp:1.5 };
const W = LC.watch = {
  cfg(){ return Object.assign({}, DEF, store.get('watchCfg', {})) },
  set(k, v){ const c = this.cfg(); c[k] = v; store.set('watchCfg', c); this.apply() },
  hist: {}, cool: {}, liqWS: null, kpT: null, kp: [],
  usd: x => '$' + (x >= 1e6 ? (x / 1e6).toFixed(x >= 1e7 ? 0 : 1) + 'M' : (x / 1e3).toFixed(0) + 'K'),
  /* 급등락: 10초마다 가격을 적어 두고, 3분 전과 견줘요. 거래대금이 작은 종목(하루 $20M 아래)은 빼요. 같은 종목은 15분에 한 번만 */
  tickMove(){ const c = this.cfg(); if(!c.move || document.hidden) return; const T = (LC.app && LC.app.tickers.futures) || {}, now = Date.now();
    const favs = c.moveScope === 'fav' ? new Set(store.get('favs_futures', ['BTCUSDT','ETHUSDT','SOLUSDT','XRPUSDT','DOGEUSDT','BNBUSDT'])) : null;
    Object.keys(T).forEach(s => { const t = T[s]; if(!t || !t.c || (t.q || 0) < 2e7 || (favs && !favs.has(s))) return; const h = this.hist[s] = this.hist[s] || [];
      h.push([now, t.c]); while(h.length && now - h[0][0] > 185000) h.shift(); if(h.length < 6 || now - h[0][0] < 60000) return;
      const pct = (t.c / h[0][1] - 1) * 100; if(Math.abs(pct) < c.movePct || (this.cool[s] || 0) > now) return; this.cool[s] = now + 15 * 6e4; this.hist[s] = [];
      const up = pct > 0, mins = Math.max(1, Math.round((now - h[0][0]) / 6e4));
      LC.bigAlert({ tag:'급등락', title:`${LC.assets.base(s)} ${up ? '+' : ''}${pct.toFixed(1)}%`, sub:`${mins}분 만에 · 지금 ${LC.fmtPx(t.c)}`, dir: up ? 'up' : 'down', dirText: up ? '▲ 급등' : '▼ 급락', tone: up ? 'up' : 'down', sym:s }) }) },
  onLiq(m){ const o = m && m.o, c = this.cfg(); if(!o || !c.liq) return; const p = +o.ap || +o.p, usd = p * +(o.z || o.q); if(!(usd >= c.liqUsd)) return; const long = o.S === 'SELL';
    LC.bigAlert({ tag:'청산', title:`${LC.assets.base(o.s)} ${long ? '롱' : '숏'} 청산 ${this.usd(usd)}`, sub:`가격 ${LC.fmtPx(p)} · 바이낸스 선물`, dir: long ? 'down' : 'up', dirText: long ? '▼ 롱이 털렸어요' : '▲ 숏이 털렸어요', tone: long ? 'down' : 'up', sym: o.s }) },
  /* 김프: 5분마다 업비트 BTC 원화 가격 ÷ (바이낸스 BTC × 환율). 최근 1시간 평균에서 정한 폭 이상 벗어나면 알려요 */
  async tickKimp(){ const c = this.cfg(); if(!c.kimp || document.hidden || navigator.onLine === false) return;
    try{ if(!this.fx || Date.now() - this.fxAt > 6e5){ const f = await LC.getJSON('https://open.er-api.com/v6/latest/USD'); this.fx = f.rates.KRW; this.fxAt = Date.now() }
      const [u, b] = await Promise.all([LC.getJSON('https://api.upbit.com/v1/ticker?markets=KRW-BTC'), LC.getJSON(`${LC.EP.spot.rest}/ticker/price?symbol=BTCUSDT`)]);
      const kp = (u[0].trade_price / (+b.price * this.fx) - 1) * 100; if(!isFinite(kp)) return; const base = this.kp.length >= 3 ? this.kp.reduce((s, x) => s + x, 0) / this.kp.length : null;
      this.kp.push(kp); if(this.kp.length > 12) this.kp.shift(); this.kpNow = kp;
      if(base != null && Math.abs(kp - base) >= c.kimpPp && (this.cool._kp || 0) < Date.now()){ this.cool._kp = Date.now() + 30 * 6e4; const up = kp > base;
        LC.bigAlert({ tag:'김프', title:`BTC 김프 ${kp >= 0 ? '+' : ''}${kp.toFixed(2)}%`, sub:`최근 평균 ${base.toFixed(2)}%에서 ${up ? '+' : ''}${(kp - base).toFixed(2)}%p`, dir: up ? 'up' : 'down', dirText: up ? '▲ 김프 확대' : '▼ 김프 축소', tone:'alert' }) } }catch(e){} },
  apply(){ const c = this.cfg();
    if(c.liq && !this.liqWS) this.liqWS = LC.openWS(`${LC.EP.futures.ws}/!forceOrder@arr`, m => this.onLiq(m)); else if(!c.liq && this.liqWS){ try{ this.liqWS.close() }catch(e){} this.liqWS = null }
    clearInterval(this.kpT); this.kpT = null; if(c.kimp){ this.tickKimp(); this.kpT = setInterval(() => this.tickKimp(), 5 * 6e4) } else this.kp = [] },
  start(){ setInterval(() => this.tickMove(), 10000); this.apply() }
};
window.addEventListener('DOMContentLoaded', () => setTimeout(() => W.start(), 4000));
})();
