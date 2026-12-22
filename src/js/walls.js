/* 호가 벽: 바이낸스·바이비트·OKX 호가를 10초마다 합쳐서, 지금가 근처에 유난히 두꺼운 가격대(벽)를 찾아요.
   두 번 넘게 연달아 보이면 벽으로 치고, 차트에 빗금 띠와 크기·버틴 시간·거리를 그려요.
   가격이 닿지 않았는데 사라지면 "빠짐"(✕), 가격이 지나가며 사라지면 "체결"로 남겨요. */
(() => {
const { store, esc } = LC;
const POLL = 10000, KEEP = 40;
const cfg = () => Object.assign({ on:true, alNear:true, alNew:false, alPull:true, nearPct:0.25, newPct:1, min:0 }, store.get('wallCfg', {}));
const fmtU = v => '$' + (v >= 1e9 ? (v / 1e9).toFixed(2) + 'B' : v >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : (v / 1e3).toFixed(0) + 'K');
const ago = ms => { const m = Math.floor(ms / 6e4); return m < 1 ? '방금' : m < 60 ? m + '분째' : Math.floor(m / 60) + '시간 ' + (m % 60) + '분째' };
const nice = x => { const e = 10 ** Math.floor(Math.log10(x)), f = x / e; return (f < 1.5 ? 1 : f < 3.5 ? 2.5 : f < 7.5 ? 5 : 10) * e };
const okxCt = {};

const W = LC.walls = {
  key: '', active: [], hist: {}, mid: 0, step: 0, src: [], err: '',
  cfg,
  /* 지금 보고 있는 차트 종목의 호가를 세 거래소에서 받아 합쳐요 */
  /* 4초 안에 같은 종목을 또 부르면(호가 히트맵과 같이 쓸 때) 방금 받은 걸 그대로 줘요 */
  books(sym, m){ const k = sym + '|' + m, c = this._bk; if(c && c.k === k && Date.now() - c.t < 4000) return c.p;
    const p = this.books0(sym, m); this._bk = { k, t: Date.now(), p }; p.catch(() => { if(this._bk && this._bk.p === p) this._bk = null }); return p },
  async books0(sym, m){
    const fut = m === 'futures', base = sym.replace(/USDT$/, ''), out = [], jobs = [];
    jobs.push(LC.getJSON(`${LC.EP[m].rest}/depth?symbol=${sym}&limit=${fut ? 1000 : 1000}`).then(d => out.push({ ex:'Binance', b:d.bids, a:d.asks, k:1 })).catch(() => {}));
    jobs.push(LC.getJSON(`https://api.bybit.com/v5/market/orderbook?category=${fut ? 'linear' : 'spot'}&symbol=${sym}&limit=${fut ? 500 : 200}`)
      .then(d => d.result && d.result.b && out.push({ ex:'Bybit', b:d.result.b, a:d.result.a, k:1 })).catch(() => {}));
    if(!/^\d/.test(base)){ const id = fut ? `${base}-USDT-SWAP` : `${base}-USDT`;
      jobs.push((async () => { let k = 1;
        if(fut){ if(okxCt[id] == null){ const r = await LC.getJSON(`https://www.okx.com/api/v5/public/instruments?instType=SWAP&instId=${id}`); const cv = r.data && r.data[0] ? +r.data[0].ctVal * (+r.data[0].ctMult || 1) : 0; if(cv > 0) okxCt[id] = cv } k = okxCt[id] }
        if(!k) return; const d = await LC.getJSON(`https://www.okx.com/api/v5/market/books?instId=${id}&sz=400`); const x = d.data && d.data[0]; if(x) out.push({ ex:'OKX', b:x.bids, a:x.asks, k }) })().catch(() => {})) }
    await Promise.all(jobs); return out;
  },
  /* 호가를 가격 칸으로 묶고, 둘레보다 훨씬 두꺼운 칸을 벽 후보로 */
  find(books){
    const B = books.find(x => x.ex === 'Binance') || books[0]; if(!B || !B.b.length || !B.a.length) return null;
    const mid = (+B.b[0][0] + +B.a[0][0]) / 2, step = nice(mid * 0.0005), lim = mid * 0.03;
    const agg = { b:new Map(), a:new Map() };
    books.forEach(bk => ['b', 'a'].forEach(s => bk[s].forEach(r => { const p = +r[0], q = +r[1] * bk.k; if(!(p > 0 && q > 0) || Math.abs(p - mid) > lim) return;
      const c = Math.round(p / step) * step; agg[s].set(c, (agg[s].get(c) || 0) + p * q) })));
    const all = [...agg.b.values(), ...agg.a.values()].sort((x, y) => x - y), med = all.length ? all[Math.floor(all.length / 2)] : 0;
    const c = cfg(), thr = Math.max(c.min || 0, med * 6, 2e5), out = [];
    ['b', 'a'].forEach(s => [...agg[s].entries()].filter(([p, u]) => u >= thr && (s === 'b' ? p < mid : p > mid)).sort((x, y) => y[1] - x[1]).slice(0, 3)
      .forEach(([p, usd]) => out.push({ side: s === 'b' ? 'bid' : 'ask', p, usd })));
    return { mid, step, list: out, src: books.map(x => x.ex) };
  },
  async poll(){
    const app = LC.app, v = app && app.v; if(!v || !cfg().on || document.hidden && Date.now() - (this.at || 0) < 60000) return;
    if(v.market === 'hl' || (LC.assets && LC.assets.group(v.sym, v.market) !== 'coin')){ this.key = ''; this.active = []; return }
    const key = v.sym + '|' + v.market; if(this.busy) return; this.busy = true;
    try{ const r = this.find(await this.books(v.sym, v.market)); if(!r || (LC.app.v && LC.app.v.sym + '|' + LC.app.v.market) !== key) return;
      if(key !== this.key){ this.key = key; this.active = [] }
      this.at = Date.now(); this.mid = r.mid; this.step = r.step; this.src = r.src; this.track(r, v); LC.drawPoke && LC.drawPoke();
    }catch(e){} finally{ this.busy = false } },
  /* 앞선 결과와 이어 붙여서 버틴 시간을 재고, 사라진 벽은 빠짐/체결로 남겨요 */
  track(r, v){
    const now = Date.now(), seen = new Set(), C = cfg(), H = this.hist[this.key] = this.hist[this.key] || [];
    r.list.forEach(w => { const a = this.active.find(x => x.side === w.side && Math.abs(x.p - w.p) <= r.step * 1.01 && !seen.has(x));
      if(a){ seen.add(a); Object.assign(a, { p:w.p, usd:w.usd, seen:now, miss:0, n:a.n + 1, peak:Math.max(a.peak, w.usd) }) }
      else { const n = { id: Math.random().toString(36).slice(2, 8), side:w.side, p:w.p, usd:w.usd, peak:w.usd, t0:now, seen:now, n:1, miss:0 }; this.active.push(n); seen.add(n) } });
    this.active.forEach(a => { if(seen.has(a)) return; a.miss++ });
    const dist = a => (a.p / r.mid - 1) * 100;
    this.active.forEach(a => { if(a.n === 2 && !a.ok){ a.ok = true; if(C.alNew && Math.abs(dist(a)) <= C.newPct) this.alert(a, 'new', r) }
      if(a.ok && !a.nearDone && C.alNear && Math.abs(dist(a)) <= C.nearPct){ a.nearDone = true; this.alert(a, 'near', r) } });
    const gone = this.active.filter(a => a.miss >= 2); this.active = this.active.filter(a => a.miss < 2);
    gone.forEach(a => { if(!a.ok) return; const since = (v.candles || []).filter(b => b.time * 1000 >= a.t0 - 6e4);
      const hit = a.side === 'ask' ? since.some(b => b.high >= a.p - r.step / 2) : since.some(b => b.low <= a.p + r.step / 2);
      const h = { ...a, t1: a.seen, end: hit ? 'filled' : 'pulled' }; H.push(h); if(H.length > KEEP) H.shift();
      if(!hit && C.alPull && Math.abs(dist(a)) <= Math.max(C.nearPct * 3, 0.6)) this.alert(h, 'pull', r) });
  },
  alert(a, kind, r){
    const ask = a.side === 'ask', name = ask ? '매도벽' : '매수벽', d = (a.p / r.mid - 1) * 100;
    const title = kind === 'near' ? `${name} ${fmtU(a.usd)} 가까이` : kind === 'new' ? `${name} ${fmtU(a.usd)} 생김` : `${name} ${fmtU(a.peak)} 빠짐`;
    const sub = `${r.src.join('·')} 합산 · ${kind === 'pull' ? '가격이 닿기 전에 사라졌어요' : kind === 'new' ? '방금 생겼어요' : ago(Date.now() - a.t0) + ' 그대로'} · 지금가에서 ${d > 0 ? '+' : ''}${d.toFixed(2)}%`;
    LC.bigAlert({ tag:'호가 벽', title, sub, dir: ask ? 'down' : 'up', dirText: ask ? '▼ 하락 쪽' : '▲ 상승 쪽', tone: kind === 'pull' ? 'pull' : ask ? 'down' : 'up', sym: r.sym || (LC.app && LC.app.v && LC.app.v.sym), m: LC.app && LC.app.v && LC.app.v.market });
  },
  /* 차트 그리기 */
  drawOn(ctx, d, A){
    const v = d.v; if(!cfg().on || !v || v.replay || this.key !== v.sym + '|' + v.market) return;
    const H = this.hist[this.key] || [], now = Date.now(), col = s => s === 'ask' ? '240,97,109' : '38,198,218';
    const X = ms => { const x = d.tToX(Math.floor(ms / 1000)); return x == null ? null : x };
    ctx.save(); ctx.font = '600 11px "Noto Sans KR",system-ui,sans-serif'; ctx.textBaseline = 'middle';
    /* 지난 벽: 체결은 옅은 빗금, 빠짐은 ✕ 줄 */
    H.forEach(h => { const y = d.pToY(h.p); let x0 = X(h.t0), x1 = X(h.t1); if(y == null || x0 == null || x1 == null) return; x0 = Math.max(0, x0); x1 = Math.min(A.w, Math.max(x1, x0 + 10)); if(x1 <= 0 || x0 >= A.w) return;
      if(h.end === 'pulled'){ ctx.strokeStyle = `rgba(${col(h.side)},.85)`; ctx.lineWidth = 1.2; for(let x = x0 + 4; x < x1; x += 9){ ctx.beginPath(); ctx.moveTo(x - 3, y - 3); ctx.lineTo(x + 3, y + 3); ctx.moveTo(x + 3, y - 3); ctx.lineTo(x - 3, y + 3); ctx.stroke() } }
      else this.hatch(ctx, x0, x1, y, col(h.side), .35) });
    /* 지금 벽: 빗금 띠 + 오른쪽 라벨 */
    this.active.filter(a => a.ok).forEach(a => { const y = d.pToY(a.p); if(y == null || y < -10 || y > A.h + 10) return; let x0 = X(a.t0); x0 = x0 == null ? 0 : Math.max(0, x0);
      this.hatch(ctx, x0, A.w, y, col(a.side), .9);
      ctx.strokeStyle = `rgba(${col(a.side)},.55)`; ctx.lineWidth = 1; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(x0, y); ctx.stroke(); ctx.setLineDash([]);
      const t = `${a.side === 'ask' ? '매도벽' : '매수벽'} ${fmtU(a.usd)} · ${ago(now - a.t0)} · ${a.p > this.mid ? '+' : ''}${((a.p / this.mid - 1) * 100).toFixed(2)}%`, w = ctx.measureText(t).width + 12, lx = A.w - w - 6, ly = y + (a.side === 'ask' ? -14 : 14);
      ctx.fillStyle = 'rgba(11,12,15,.82)'; ctx.strokeStyle = `rgba(${col(a.side)},.9)`; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(lx, ly - 9, w, 18, 4) : ctx.rect(lx, ly - 9, w, 18); ctx.fill(); ctx.stroke();
      ctx.fillStyle = `rgb(${col(a.side)})`; ctx.fillText(t, lx + 6, ly + .5) });
    ctx.restore();
  },
  hatch(ctx, x0, x1, y, rgb, alpha){ const h = 7; ctx.save(); ctx.beginPath(); ctx.rect(x0, y - h / 2, x1 - x0, h); ctx.clip();
    ctx.fillStyle = `rgba(${rgb},${alpha * .12})`; ctx.fillRect(x0, y - h / 2, x1 - x0, h);
    ctx.strokeStyle = `rgba(${rgb},${alpha})`; ctx.lineWidth = 1.4; ctx.beginPath(); for(let x = x0 - h; x < x1 + h; x += 6){ ctx.moveTo(x, y + h / 2); ctx.lineTo(x + h, y - h / 2) } ctx.stroke(); ctx.restore() },
  modal(){ const c = cfg();
    LC.modal('호가 벽', `<p class="muted" style="margin:0 0 10px">바이낸스·바이비트·OKX 호가를 10초마다 합쳐서, 지금가 ±3% 안에서 주변보다 6배 넘게 두꺼운 가격대를 벽으로 표시해요. 20초 넘게 버틴 것만 벽으로 쳐요.</p>
      <div class="wl-set">
        <label class="chk"><input type="checkbox" id="wlOn" ${c.on ? 'checked' : ''}> 차트에 호가 벽 표시</label>
        <label class="chk"><input type="checkbox" id="wlNear" ${c.alNear ? 'checked' : ''}> 가격이 벽에 가까워지면 알림 (<input class="inp num wl-n" type="number" step="0.05" min="0.05" id="wlNearP" value="${c.nearPct}">% 안)</label>
        <label class="chk"><input type="checkbox" id="wlPull" ${c.alPull ? 'checked' : ''}> 가까운 벽이 닿기 전에 빠지면 알림</label>
        <label class="chk"><input type="checkbox" id="wlNew" ${c.alNew ? 'checked' : ''}> 새 벽이 생기면 알림 (<input class="inp num wl-n" type="number" step="0.1" min="0.1" id="wlNewP" value="${c.newPct}">% 안)</label>
        <label>최소 크기 (USD, 0이면 자동)<input class="inp num" type="number" min="0" step="100000" id="wlMin" value="${c.min || 0}"></label>
      </div>
      <div class="row-end"><button class="btn" id="wlTest">알림 미리 보기</button><span style="flex:1"></span><button class="btn pri" id="wlOk">저장</button></div>`, (mb, close) => {
      const q = s => mb.querySelector(s);
      q('#wlTest').onclick = () => LC.bigAlert({ tag:'호가 벽', title:'매도벽 $12.20M 가까이', sub:'Binance·Bybit·OKX 합산 · 14분째 그대로 · 지금가에서 +0.19%', dir:'down', dirText:'▼ 하락 쪽', tone:'down' });
      q('#wlOk').onclick = () => { store.set('wallCfg', { on:q('#wlOn').checked, alNear:q('#wlNear').checked, alPull:q('#wlPull').checked, alNew:q('#wlNew').checked,
        nearPct: Math.max(0.05, +q('#wlNearP').value || 0.25), newPct: Math.max(0.1, +q('#wlNewP').value || 1), min: Math.max(0, +q('#wlMin').value || 0) }); close(); this.poll() } }, 'mid') },
};
LC.overlays = LC.overlays || []; LC.overlays.push({ draw: (ctx, d, A) => W.drawOn(ctx, d, A) });
const start = () => { if(!LC.app || !LC.app.v){ setTimeout(start, 1000); return } W.poll(); setInterval(() => W.poll(), POLL) };
setTimeout(start, 2500);
})();
