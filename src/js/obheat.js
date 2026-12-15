/* 주문 흐름 ② 호가 히트맵: 바이낸스 · 바이비트 · OKX 호가를 몇 초마다 합쳐서, 가격 칸마다 쌓여 있던 주문 크기(달러)를 시간 줄로 칠해요.
   진할수록(파랑 → 하늘 → 노랑 → 흰색) 두꺼운 주문이에요. 캔들 뒤에 그려요.
   켜 둔 동안 지금가 ±3% 안을 5초마다 모으고, 이 기기에 6시간치를 보관해요 (새로고침해도 이어져요).
   큰 주문이 가격이 닿기 전에 사라지면 ✕로 남기는 건 "호가 벽"이 해요 (같은 호가를 같이 써요). */
(() => {
const KEEP = 6 * 36e5, GAP = 45e3;
const nice = x => { const e = 10 ** Math.floor(Math.log10(x)), f = x / e; return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * e };
/* 크기(달러) ↔ 1바이트: 1천 달러 = 1, 두 배마다 +8 (최대 약 2.7조 달러) */
const enc = u => u < 1000 ? 0 : Math.min(255, 1 + Math.round(Math.log2(u / 1000) * 8)), dec = q => q ? 1000 * 2 ** ((q - 1) / 8) : 0;
const S = new Map();
/* 색: 옅은 파랑 → 하늘 → 노랑 → 흰색 (투명도도 같이 올라가요) */
const RAMP = [[0, [20, 40, 120, 0]], [.25, [30, 90, 200, 85]], [.5, [40, 190, 230, 160]], [.75, [250, 215, 60, 205]], [1, [255, 255, 255, 235]]];
const LUT = (() => { const L = new Uint8ClampedArray(256 * 4); for(let i = 0; i < 256; i++){ const x = i / 255; let k = 0; while(k < RAMP.length - 2 && x > RAMP[k + 1][0]) k++;
  const [x0, c0] = RAMP[k], [x1, c1] = RAMP[k + 1], f = Math.max(0, Math.min(1, (x - x0) / (x1 - x0))); for(let j = 0; j < 4; j++) L[i * 4 + j] = Math.round(c0[j] + (c1[j] - c0[j]) * f) } return L })();

const H = LC.obheat = {
  S, enc, dec,
  /* 히트맵을 켜 둔 칸이 지금 차트 종목을 보고 있으면 호가를 5초마다 받아요 (호가 벽이 꺼져 있어도) */
  want(v){ return !!(v && v.inds && v.inds.some(i => i.key === 'OBH' && !i.hidden)) },
  st(key){ let st = S.get(key); if(!st){ st = { key, step: 0, cols: [], ver: 0, loaded: false, dirty: false }; S.set(key, st); this.load(st) } return st },
  async load(st){ try{ const s = await LC.idb.get('obh:' + st.key); if(s && s.v === 1 && s.step > 0 && Array.isArray(s.cols)){ const lim = Date.now() - KEEP;
      const old = s.cols.filter(c => c.t >= lim).map(c => ({ t: c.t, lo: c.lo, q: c.q instanceof Uint8Array ? c.q : new Uint8Array(c.q) }));
      if(!st.step || st.step === s.step){ st.step = s.step; st.cols = old.concat(st.cols).sort((a, b) => a.t - b.t); st.ver++ } } }catch(e){} st.loaded = true },
  /* 호가 벽이 받은 세 거래소 호가 → 한 줄(시각 하나) */
  feed(key, books){
    const B = books.find(x => x.ex === 'Binance') || books[0]; if(!B || !B.b || !B.a || !B.b.length || !B.a.length) return;
    const mid = (+B.b[0][0] + +B.a[0][0]) / 2; if(!(mid > 0)) return; const st = this.st(key);
    if(!st.step) st.step = nice(mid * 2e-4); const lim = mid * 0.03, m = new Map();
    books.forEach(bk => ['b', 'a'].forEach(s => (bk[s] || []).forEach(r => { const p = +r[0], q = +r[1] * (bk.k || 1); if(!(p > 0 && q > 0) || Math.abs(p - mid) > lim) return;
      const b = Math.round(p / st.step); m.set(b, (m.get(b) || 0) + p * q) })));
    if(!m.size) return; let lo = Infinity, hi = -Infinity; m.forEach((u, b) => { if(b < lo) lo = b; if(b > hi) hi = b });
    const q = new Uint8Array(hi - lo + 1); m.forEach((u, b) => { q[b - lo] = enc(u) });
    st.cols.push({ t: Date.now(), lo, q }); const lt = Date.now() - KEEP; while(st.cols.length && st.cols[0].t < lt) st.cols.shift();
    st.ver++; st.dirty = true; st.mid = mid },
  async save(st){ if(!st.dirty || !st.step) return; st.dirty = false; try{ await LC.idb.set('obh:' + st.key, { v: 1, step: st.step, cols: st.cols }) }catch(e){} },
  /* 그림 한 장: 가로 = 시간(칸 하나 = dt초), 세로 = 가격 칸. 새 줄이 오면 다시 만들어요 */
  image(st){ if(st.img && st.img.ver === st.ver) return st.img; const C = st.cols; if(!C.length) return null;
    const dt = 5000, t0 = C[0].t, t1 = C[C.length - 1].t + dt, W = Math.max(1, Math.min(6000, Math.ceil((t1 - t0) / dt)));
    let lo = Infinity, hi = -Infinity; C.forEach(c => { if(c.lo < lo) lo = c.lo; if(c.lo + c.q.length - 1 > hi) hi = c.lo + c.q.length - 1 }); const Hh = Math.max(1, Math.min(4000, hi - lo + 1));
    /* 진하기 기준: 0이 아닌 칸 가운데 위쪽 0.5% 값을 가장 밝게, 그보다 64배 넘게 작은 건 안 칠해요 (평범한 호가는 옅게, 벽만 밝게) */
    const hist = new Uint32Array(256); let nz = 0; C.forEach(c => c.q.forEach(x => { if(x){ hist[x]++; nz++ } })); let ref = 255, acc = 0; for(let x = 255; x > 0; x--){ acc += hist[x]; if(acc >= nz * .005){ ref = x; break } }
    const fl = Math.max(1, ref - 8 * 6), G = new Uint8Array(256); for(let x = 0; x < 256; x++) G[x] = x < fl ? 0 : Math.round(Math.min(1, (x - fl) / Math.max(1, ref - fl)) ** 1.5 * 255);
    const cv = st.img && st.img.cv && st.img.cv.width === W && st.img.cv.height === Hh ? st.img.cv : Object.assign(document.createElement('canvas'), { width: W, height: Hh });
    const ctx = cv.getContext('2d'), id = ctx.createImageData(W, Hh), D = id.data;
    for(let i = 0; i < C.length; i++){ const c = C[i], x0 = Math.floor((c.t - t0) / dt), nx = i + 1 < C.length ? C[i + 1].t : c.t + dt, x1 = Math.min(W, Math.max(x0 + 1, Math.floor((Math.min(nx, c.t + GAP) - t0) / dt)));
      for(let k = 0; k < c.q.length; k++){ const g = G[c.q[k]]; if(!g) continue; const y = Hh - 1 - (c.lo + k - lo); if(y < 0 || y >= Hh) continue; const lv = g * 4;
        for(let x = x0; x < x1; x++){ const o = (y * W + x) * 4; D[o] = LUT[lv]; D[o + 1] = LUT[lv + 1]; D[o + 2] = LUT[lv + 2]; D[o + 3] = LUT[lv + 3] } } }
    ctx.putImageData(id, 0, 0); return st.img = { cv, ver: st.ver, t0, dt, W, lo, hi: lo + Hh - 1, Hh } }
};
setInterval(() => S.forEach(st => H.save(st)), 60000);
/* 히트맵을 켠 칸의 종목마다 5초마다(탭이 가려져 있으면 30초마다) 호가를 받아요. 호가 벽과 같은 받기를 같이 써서 두 번 받지 않아요 */
const busy = new Set(); let lastHid = 0;
setInterval(() => { const app = LC.app; if(!app || !app.views || !LC.walls) return; if(document.hidden){ if(Date.now() - lastHid < 30000) return; lastHid = Date.now() }
  const keys = new Map(); app.views.forEach(v => { if(!v.dead && v.market !== 'hl' && H.want(v) && (!LC.assets || LC.assets.group(v.sym, v.market) === 'coin')) keys.set(v.sym + '|' + v.market, v) });
  keys.forEach((v, key) => { if(busy.has(key)) return; busy.add(key); LC.walls.books(v.sym, v.market).then(bk => { if(bk && bk.length) H.feed(key, bk); if(v.chart) v.chart.applyOptions({}) }).catch(() => {}).finally(() => busy.delete(key)) }) }, 5000);
addEventListener('pagehide', () => S.forEach(st => H.save(st)));
document.addEventListener('visibilitychange', () => { if(document.hidden) S.forEach(st => H.save(st)) });

class HeatPrim {
  constructor(v, ind){ this.v = v; this.ind = ind; const self = this; this.pv = { zOrder(){ return 'bottom' }, renderer(){ return { draw(t){ try{ self.draw(t) }catch(e){} } } } } }
  attached(p){ this.req = p.requestUpdate } detached(){ this.req = null }
  updateAllViews(){} paneViews(){ return [this.pv] }
  draw(target){
    const v = this.v, ind = this.ind; if(ind.hidden || ind.tfOff || v.replay || v.market === 'hl') return; const st = S.get(v.sym + '|' + v.market); if(!st || !st.cols.length) return;
    const I = H.image(st); if(!I) return; const ts = v.chart.timeScale(), se = v.series, c = v.shown, n = c.length; if(n < 2) return;
    /* 시각 → x: 봉 시각 사이는 봉 간격으로 이어 셈해요 (지금 봉 오른쪽도) */
    const tfs = (LC.TFMS[v.tf] || 6e4) / 1000, lastX = ts.timeToCoordinate(c[n - 1].time), bs = ts.options().barSpacing; if(lastX == null) return;
    const xOf = ms => lastX + (ms / 1000 - c[n - 1].time) / tfs * bs;
    const xa = xOf(I.t0), xb = xOf(I.t0 + I.W * I.dt), ya = se.priceToCoordinate((I.hi + .5) * st.step), yb = se.priceToCoordinate((I.lo - .5) * st.step); if(ya == null || yb == null) return;
    const op = Math.max(.15, Math.min(1, (+(ind.params.op) || 80) / 100));
    target.useBitmapCoordinateSpace(({ context: ctx, horizontalPixelRatio: hr, verticalPixelRatio: vr }) => {
      ctx.save(); ctx.globalAlpha = op; ctx.imageSmoothingEnabled = I.W * 3 < (xb - xa); ctx.drawImage(I.cv, 0, 0, I.W, I.Hh, xa * hr, ya * vr, (xb - xa) * hr, (yb - ya) * vr); ctx.restore() }) }
}

const DEFS = LC.IND.DEFS;
DEFS.OBH = { label: '호가 히트맵 (쌓인 주문 크기를 시간 줄로)', overlay: true, params: { op: 80 }, labels: { op: '진하기 (%)' }, colors: ['rgba(0,0,0,0)'], series: [{ key: 'x', type: 'line', name: '' }],
  title: () => '호가 히트맵', calc: () => ({ x: [] }), prim: (v, ind) => new HeatPrim(v, ind),
  chips: (ind, v) => { if(v.market === 'hl') return [{ k: 'x', label: '바이낸스 종목만', tip: '' }]; const st = S.get(v.sym + '|' + v.market), n = st ? st.cols.length : 0, span = n ? (st.cols[n - 1].t - st.cols[0].t) / 6e4 : 0;
    return [{ k: 'x', label: n ? (span >= 60 ? `${Math.floor(span / 60)}시간 ${Math.round(span % 60)}분치` : `${Math.round(span)}분치`) : '호가 모으는 중…', tip: '켜 둔 동안 5초마다 바이낸스 · 바이비트 · OKX 호가(지금가 ±3%)를 합쳐 쌓아요. 이 기기에 6시간치를 보관해요.' }] } };
DEFS.OBH.cat = '주문 흐름'; DEFS.OBH.desc = '바이낸스 · 바이비트 · OKX 호가를 합쳐, 가격마다 쌓인 주문 크기를 시간 줄로 칠한 히트맵 (켜 둔 뒤부터 쌓여요)'; LC.IND.META.OBH = ['주문 흐름', DEFS.OBH.desc];
Object.assign(LC.IND.GUIDE || {}, { OBH: { tf: '1분~15분봉이 잘 보여요. 켜 둔 뒤부터 5초마다 쌓여요 (이 기기에 6시간 보관).',
  col: [['#2a5ac8', '옅은 파랑 = 주문이 조금'], ['#28bee6', '하늘 = 꽤 많이'], ['#fad73c', '노랑 = 두꺼운 벽'], ['#ffffff', '흰색 = 가장 두꺼운 곳 (쌓인 칸 중 위쪽 0.5%)']],
  sig: '가격 위의 밝은 줄은 팔려고 쌓인 주문(저항), 아래는 사려고 쌓인 주문(지지)일 수 있어요. 밝은 줄이 가격이 닿기 전에 끊기면 주문을 뺀 거예요(속임수 벽일 수 있음). 호가는 언제든 빠질 수 있어서 체결과 같이 보세요.',
  by: '호가 벽과 같은 호가(바이낸스 1,000칸 · 바이비트 · OKX)를 써요. 가격 칸은 지금가의 0.02%예요.' } });
if(LC.indPick){ const TG = LC.indPick.TAGS; ['호가', '히트맵', '히트', '오더북', '주문 흐름', '벽'].forEach(t => { TG[t] = [...new Set([...(TG[t] || []), 'OBH'])] }) }
})();
