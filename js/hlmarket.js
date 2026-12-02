/* 하이퍼리퀴드 주식·원자재 시장(HIP-3: xyz, flx, km 등) 시세와 봉. 차트에서 market 'hl', 종목 이름은 'xyz:NVDA' 꼴 */
(() => {
const API = 'https://api.hyperliquid.xyz/info', WS = 'wss://api.hyperliquid.xyz/ws';
const post = b => LC.fetchT(API, { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(b) }).then(r => { if(!r.ok) throw new Error(r.status); return r.json() });
const SKIP_DEX = new Set(['hyna']);   /* 코인만 있는 거래소 */
const H = LC.hlm = {
  dexes: {}, ready: false, at: 0,
  async load(){
    if(this.busy) return; this.busy = true;
    try{
      if(!this.dexList){ const d = await post({ type:'perpDexs' }); this.dexList = d.filter(Boolean).filter(x => !SKIP_DEX.has(x.name)); this.dexList.forEach(x => this.dexes[x.name] = x.fullName || x.name) }
      const T = LC.app.tickers.hl = LC.app.tickers.hl || {}, I = LC.app.info.hl = LC.app.info.hl || {};
      const coinSet = new Set(Object.values(LC.app.info.futures || {}).filter(x => x.ut === 'COIN').map(x => x.base));
      await Promise.all(this.dexList.map(async dx => { try{ const [m, c] = await post({ type:'metaAndAssetCtxs', dex:dx.name });
        m.universe.forEach((u, i) => { const x = c[i]; if(!x || u.isDelisted) return; const name = u.name.split(':')[1] || u.name;
          if(coinSet.has(name) || coinSet.has(name.replace(/^k/, ''))) return;
          const px = +(x.midPx || x.markPx), prev = +x.prevDayPx; if(!px) return;
          T[u.name] = { c:px, P: prev ? (px/prev - 1)*100 : 0, q:+x.dayNtlVlm || 0, h:null, l:null };
          if(!I[u.name]) I[u.name] = { prec: Math.max(0, Math.min(6 - u.szDecimals, LC.autoPrec(px) + 1)), base:name, dex:dx.name } }) }catch(e){} }));
      this.ready = true; this.at = Date.now(); LC.bus && LC.bus.emit('hlTick');
    }catch(e){} finally{ this.busy = false }
  },
  start(){ if(this.timer) return; this.load(); this.timer = setInterval(() => { if(!document.hidden) this.load() }, 15000); document.addEventListener('visibilitychange', () => { if(!document.hidden && Date.now() - (this.at || 0) > 15000) this.load() }) },
  label(sym){ const d = sym.split(':')[0]; return 'HL·' + (d.length <= 4 ? d.toUpperCase() : d) },
  async klines(sym, tf, endMs){ const ms = LC.TFMS[tf] || 6e4, end = endMs || Date.now();
    const r = await post({ type:'candleSnapshot', req:{ coin:sym, interval:tf, startTime:end - 1000*ms, endTime:end } });
    return r.map(k => ({ time:Math.floor(k.t/1000), open:+k.o, high:+k.h, low:+k.l, close:+k.c, volume:+k.v, tbv:0 })) },
  stream(sym, tf, onBar, onState){
    const ws = LC.openWS(WS, m => { if(m.channel !== 'candle' || !m.data || m.data.s !== sym || m.data.i !== tf) return; const k = m.data;
      onBar({ time:Math.floor(k.t/1000), open:+k.o, high:+k.h, low:+k.l, close:+k.c, volume:+k.v, tbv:0 }) }, onState,
      w => w.send(JSON.stringify({ method:'subscribe', subscription:{ type:'candle', coin:sym, interval:tf } })));
    ws.keepAlive({ method:'ping' }, 45000); return ws }
};
})();
