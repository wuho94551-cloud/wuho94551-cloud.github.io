/* 주문 흐름 ① 체결 테이프 · 풋프린트 · 체결 크기별 CVD
   체결 테이프: 한 종목의 시장가 체결(바이낸스 aggTrade)을 1분씩 모아요.
     - 가격 칸마다 시장가 매도 · 매수 체결량 → 풋프린트
     - 체결 한 건의 크기(달러)별 델타: 1만 달러 미만(소액) · 1만~10만 · 10만 이상(고래) → 크기별 CVD
   처음 켤 때 최근 체결을 거꾸로 몇 장(1장 = 1,000건) 받아 채우고, 그 뒤로는 실시간으로 쌓아요.
   체결 번호가 건너뛰면(연결이 잠깐 끊김) 빠진 만큼 다시 받아 메우고, 너무 많이 빠졌으면 거기서부터 새로 세요.
   이 기기에 12시간치를 보관해서 새로고침해도 이어져요. 2분 넘게 아무도 안 쓰면 연결을 닫아요.
   봉 하나를 처음부터 끝까지 다 본 것만 "다 봄"이에요. 모으기 전부터 있던 봉은 일부만 있거나 비어 있어요. */
(() => {
const MIN = 6e4, KEEP = 720 * MIN, SZ = [1e4, 1e5], PAGES = { futures: 6, spot: 10 }, GAPMAX = 4;
const UPC = '#5b9cf6', DNC = '#f0616d';
/* 기기에 남기는 체결 기록은 최근에 연 8종목까지만: 오래 안 본 종목 것은 지워요 (종목마다 12시간치라 쌓이면 커져요) */
const TKEEP = 8;
const touch = async k => { try{ let ix = await LC.idb.get('tapeIdx');
    if(!Array.isArray(ix)){ const all = await LC.idb.keys().catch(() => null); ix = (all || []).filter(x => typeof x === 'string' && x.startsWith('tape:')).map(x => x.slice(5)) }
    const nx = ix.filter(x => x !== k); nx.push(k); const drop = nx.splice(0, Math.max(0, nx.length - TKEEP));
    for(const d of drop) await LC.idb.del('tape:' + d).catch(() => {}); await LC.idb.set('tapeIdx', nx) }catch(e){} };
const nice = x => { const e = 10 ** Math.floor(Math.log10(x)), f = x / e; return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * e };
const minOf = ms => Math.floor(ms / MIN) * MIN;
const S = new Map();
const r6 = x => +(+x).toPrecision(6);

const T = LC.tape = {
  S, SZ, MIN,
  /* 쓰는 곳(지표 계산 · 그리기)이 부를 때마다 연결을 이어 둬요 */
  get(m, sym, prec){
    if(!m || m === 'hl' || !LC.EP[m] || !LC.EP[m].rest || !sym) return null;
    const k = m + '|' + sym; let st = S.get(k);
    if(!st){ st = { k, m, sym, tick: prec != null && isFinite(prec) ? 10 ** -prec : 0, step: 0, mins: new Map(), cover: Infinity, lastId: 0, lastT: 0, ver: 0, fixVer: 0,
        buf: [], phase: 'load', err: '', used: Date.now(), pages: 0, dirty: false, filling: 0, t0: Date.now() };
      S.set(k, st); this.start(st) }
    st.used = Date.now(); return st },
  setStep(st, p){ if(st.step || !(p > 0)) return; st.step = Math.max(nice(p * 2e-5), st.tick || 0) },
  async start(st){
    st.hub = LC.tradeHub(st.m, st.sym, x => { if(!x || x.a == null || S.get(st.k) !== st) return; const t = { a: +x.a, p: +x.p, q: +x.q, T: +x.T, m: !!x.m };
      if(st.phase !== 'live'){ if(st.buf.length < 2e5) st.buf.push(t) } else this.live(st, t) });
    let saved = null; try{ saved = await LC.idb.get('tape:' + st.k) }catch(e){}
    touch(st.k);
    if(saved && saved.v === 1 && saved.step > 0 && Date.now() - saved.lastT < KEEP){ st.step = saved.step; this.restore(st, saved) }
    await this.backfill(st);
    if(S.get(st.k) !== st) return;
    st.phase = 'live'; const b = st.buf; st.buf = []; b.sort((x, y) => x.a - y.a).forEach(t => this.live(st, t)); st.ver++; this.refresh(st, true) },
  /* 이 테이프를 쓰는 차트 칸: 다 받았거나 메웠으면 지표를 처음부터 다시 셈하고, 범례의 상태 글자를 고쳐요 */
  refresh(st, full){ const app = LC.app; (app && app.views || []).forEach(v => { if(v.dead || v.sym !== st.sym || v.market !== st.m || !v.inds.some(i => i.def.tape)) return; if(full) v.updateInds(true); else v.renderLegendInds() }) },
  restore(st, s){ const lim = Date.now() - KEEP;
    for(const r of s.mins || []){ const [mt, f, d0, d1, d2, v0, v1, v2, rows] = r; if(mt < lim) continue; const M = { r: new Map(), d: [d0, d1, d2], v: [v0, v1, v2], f: f ? 1 : 0 };
      for(let i = 0; i + 2 < rows.length; i += 3) M.r.set(rows[i], [rows[i + 1], rows[i + 2]]); st.mins.set(mt, M) }
    st.sLastId = s.lastId || 0; st.sLastT = s.lastT || 0; st.sCover = s.cover },
  /* 최근 체결을 거꾸로 받아 채워요. 저장해 둔 마지막 체결까지 닿으면 그때부터 끊김 없이 본 걸로 쳐요 */
  async backfill(st){
    const ep = LC.EP[st.m].rest, max = PAGES[st.m] || 6; let all = [], reached = false;
    try{ let rows = await LC.getJSON(`${ep}/aggTrades?symbol=${st.sym}&limit=1000`);
      for(let i = 0; Array.isArray(rows) && rows.length; i++){ all = rows.concat(all); st.pages = i + 1; const first = +rows[0].a;
        if(st.sLastId && first <= st.sLastId + 1){ reached = true; break }
        if(i + 1 >= max || first <= 0 || Date.now() - rows[0].T > KEEP) break;
        rows = await LC.getJSON(`${ep}/aggTrades?symbol=${st.sym}&fromId=${Math.max(0, first - 1000)}&limit=1000`); if(Array.isArray(rows)) rows = rows.filter(x => +x.a < first) }
    }catch(e){ st.err = '체결 기록을 못 받았어요 (실시간 체결만 모아요)' }
    const from = st.sLastId || 0;
    if(all.length){ this.setStep(st, +all[all.length - 1].p);
      for(const x of all) if(+x.a > from) this.put(st, +x.p, +x.q, +x.T, !!x.m);
      st.lastId = Math.max(from, +all[all.length - 1].a); st.lastT = Math.max(st.sLastT || 0, +all[all.length - 1].T);
      st.cover = reached && st.sCover != null && isFinite(st.sCover) ? st.sCover : +all[0].T }
    else { st.lastId = from; st.lastT = st.sLastT || 0; st.cover = Date.now() }
    st.ver++ },
  put(st, p, q, t, mk){ if(!st.step) this.setStep(st, p); if(!st.step || !(q > 0)) return; const mt = minOf(t); let M = st.mins.get(mt);
    if(!M){ M = { r: new Map(), d: [0, 0, 0], v: [0, 0, 0], f: 0 }; st.mins.set(mt, M); if(st.mins.size > 760) this.prune(st) }
    const b = Math.round(p / st.step); let r = M.r.get(b); if(!r){ r = [0, 0]; M.r.set(b, r) } r[mk ? 0 : 1] += q;
    const u = p * q, c = u < SZ[0] ? 0 : u < SZ[1] ? 1 : 2; M.d[c] += mk ? -q : q; M.v[c] += q; st.ver++; st.dirty = true },
  live(st, t){ if(t.a <= st.lastId) return;
    if(st.lastId && t.a > st.lastId + 1) this.gap(st, st.lastId + 1, t.a - 1, st.lastT, t.T);
    st.lastId = t.a; st.lastT = Math.max(st.lastT, t.T); if(!isFinite(st.cover)) st.cover = t.T; this.put(st, t.p, t.q, t.T, t.m) },
  /* 빠진 체결 번호 from~to를 다시 받아 메워요 (최대 4장). 못 메우면 그 뒤부터 새로 세요 */
  async gap(st, from, to, t0, t1){
    if(to - from + 1 > 1000 * GAPMAX){ this.breakAt(st, t0, t1); return }
    st.filling++; let id = from;
    try{ for(let i = 0; i < GAPMAX && id <= to; i++){ const rows = await LC.getJSON(`${LC.EP[st.m].rest}/aggTrades?symbol=${st.sym}&fromId=${id}&limit=1000`); if(!Array.isArray(rows) || !rows.length) break;
        for(const x of rows){ if(+x.a > to) { id = to + 1; break } this.put(st, +x.p, +x.q, +x.T, !!x.m); id = +x.a + 1 } } }catch(e){}
    st.filling--; if(id <= to) this.breakAt(st, t0, t1); st.fixVer++; st.ver++; this.refresh(st, true) },
  /* 끊긴 곳: 그 앞까지 다 본 분은 "다 봄"으로 굳히고, 끊긴 뒤 첫 체결부터 다시 세요 */
  breakAt(st, t0, t1){ st.mins.forEach((M, mt) => { if(!M.f && mt >= st.cover && mt + MIN <= t0) M.f = 1 }); st.cover = Math.max(st.cover === Infinity ? 0 : st.cover, t1); st.fixVer++ },
  prune(st){ const lim = Date.now() - KEEP; for(const mt of [...st.mins.keys()]) if(mt < lim) st.mins.delete(mt) },
  full(st, mt){ const M = st.mins.get(mt); return !!(M && M.f) || mt >= st.cover },
  /* [t0, t1) 구간을 합쳐요: 가격 칸(k칸씩 묶음) → [매도, 매수], 크기별 델타 · 거래량, 처음부터 끝까지 다 봤는지 */
  range(st, t0, t1, k){ const rows = k ? new Map() : null, d = [0, 0, 0], v = [0, 0, 0]; let full = true, any = false;
    for(let mt = minOf(t0); mt < t1; mt += MIN){ if(mt > st.lastT && st.phase === 'live') break; const M = st.mins.get(mt);
      if(!(M && M.f) && mt < st.cover) full = false; if(!M) continue; any = true;
      for(let c = 0; c < 3; c++){ d[c] += M.d[c]; v[c] += M.v[c] }
      if(rows) M.r.forEach((r, b) => { const kb = Math.floor(b / k), o = rows.get(kb); if(o){ o[0] += r[0]; o[1] += r[1] } else rows.set(kb, [r[0], r[1]]) }) }
    return { rows, d, v, full, any } },
  /* 범례에 띄울 상태 한 줄 */
  status(st){ if(!st) return { label: '바이낸스 종목만', tip: '' }; if(st.phase !== 'live') return { label: '체결 받는 중…', tip: '최근 체결을 받아 채우는 중이에요' };
    const span = isFinite(st.cover) ? Math.max(0, st.lastT - st.cover) : 0, h = Math.floor(span / 36e5), m = Math.floor(span % 36e5 / 6e4);
    return { label: (h ? `${h}시간 ${m}분째` : `${m}분째`) + ' 모음', tip: `${new Date(isFinite(st.cover) ? st.cover : Date.now()).toLocaleTimeString('ko-KR', { hour12: false })}부터 끊김 없이 모은 체결이에요. 이 기기에 12시간치를 보관해요.${st.err ? ' ' + st.err : ''}` } },
  async save(st){ if(!st.dirty || !st.step || !isFinite(st.cover)) return; st.dirty = false; st.savedAt = Date.now(); const lim = Date.now() - KEEP, mins = [];
    st.mins.forEach((M, mt) => { if(mt < lim) return; const rows = []; M.r.forEach((r, b) => rows.push(b, r6(r[0]), r6(r[1])));
      mins.push([mt, (M.f || mt >= st.cover) && mt + MIN <= st.lastT ? 1 : 0, ...M.d.map(r6), ...M.v.map(r6), rows]) });
    try{ await LC.idb.set('tape:' + st.k, { v: 1, step: st.step, cover: st.cover, lastId: st.lastId, lastT: st.lastT, mins }) }catch(e){} },
  close(st){ this.save(st); try{ st.hub && st.hub.close() }catch(e){} if(S.get(st.k) === st) S.delete(st.k) }
};
setInterval(() => { const now = Date.now(); S.forEach(st => { if(st.phase !== 'live') return; if(st.dirty && now - (st.savedAt || st.t0) > 60000) T.save(st); if(now - st.used > 120000) T.close(st) }) }, 15000);
/* 범례의 "N분째 모음"은 1분마다 고쳐요 */
setInterval(() => { if(!document.hidden) S.forEach(st => { if(st.phase === 'live') T.refresh(st, false) }) }, 60000);
addEventListener('pagehide', () => S.forEach(st => T.save(st)));
document.addEventListener('visibilitychange', () => { if(document.hidden) S.forEach(st => T.save(st)) });

/* 숫자 줄여 쓰기: 1234 → 1.2K */
const fq = x => { const a = Math.abs(x); return a >= 1e9 ? (x / 1e9).toFixed(1) + 'B' : a >= 1e6 ? (x / 1e6).toFixed(1) + 'M' : a >= 1e4 ? (x / 1e3).toFixed(0) + 'K' : a >= 1e3 ? (x / 1e3).toFixed(1) + 'K' : a >= 100 ? x.toFixed(0) : a >= 10 ? x.toFixed(1) : a >= 1 ? x.toFixed(2) : a > 0 ? x.toPrecision(2) : '0' };
const KS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 1e4, 2e4, 5e4, 1e5];
const okTf = tf => (LC.TFMS[tf] || 0) >= 6e4 && LC.TFMS[tf] <= 4 * 36e5;

/* ── 풋프린트: 봉 안을 가격 칸으로 나눠, 칸마다 왼쪽 = 시장가 매도, 오른쪽 = 시장가 매수 체결량 ── */
class FpPrim {
  constructor(v, ind){ this.v = v; this.ind = ind; this.C = new Map(); const self = this;
    this.pv = { zOrder(){ return 'top' }, renderer(){ return { draw(t){ try{ self.draw(t) }catch(e){} } } } } }
  attached(p){ this.req = p.requestUpdate } detached(){ this.req = null }
  updateAllViews(){} paneViews(){ return [this.pv] }
  /* 봉 하나 합계 (지난 봉은 다시 안 셈, 지금 봉만 매번) */
  agg(st, t0, tf, k, live){ const key = t0 + '|' + tf + '|' + k + '|' + st.fixVer + '|' + st.k, c = this.C.get(key); if(c && !live && c.lt >= t0 + tf) return c;
    const r = T.range(st, t0, t0 + tf, k); r.lt = st.lastT; const rows = [...r.rows.entries()].sort((a, b) => a[0] - b[0]); let mx = 0, poc = null, ps = -1;
    for(const [b, x] of rows){ const s = x[0] + x[1]; if(s > mx){ mx = s } if(s > ps){ ps = s; poc = b } }
    const o = { rows, mx, poc, d: r.d[0] + r.d[1] + r.d[2], full: r.full, any: r.any, lt: r.lt }; this.C.set(key, o); if(this.C.size > 600) this.C.delete(this.C.keys().next().value); return o }
  draw(target){
    const v = this.v, ind = this.ind; if(ind.hidden || ind.tfOff || v.replay || !okTf(v.tf)) return;
    const st = T.get(v.market, v.sym, v.prec); if(!st || !st.step || st.phase !== 'live') return;
    const ts = v.chart.timeScale(), bs = ts.options().barSpacing; if(bs < 14) return;
    const c = v.shown, n = c.length; if(!n) return; const tf = LC.TFMS[v.tf], se = v.series, p = ind.params, imb = Math.max(1.5, +p.imb || 3), usd = p.unit === 'USDT';
    const ya = se.priceToCoordinate(c[n - 1].close), yb = se.priceToCoordinate(c[n - 1].close + st.step * 100); if(ya == null || yb == null) return;
    const ppx = Math.abs(ya - yb) / 100;   /* 한 칸(가장 잘게)의 높이 px */
    const text = bs >= 64; let k = KS.find(x => ppx * x >= (text ? 13 : 4)) || KS[KS.length - 1]; const step = st.step * k;
    let light = false; try{ light = LC.chartStyle.lumOf(LC.chartStyle.get().bg1) > .55 }catch(e){}
    target.useBitmapCoordinateSpace(({ context: ctx, horizontalPixelRatio: hr, verticalPixelRatio: vr, bitmapSize }) => {
      const Wm = bitmapSize.width / hr, w = Math.min(bs * .9, 150), fs = Math.max(9, Math.min(11, w / 7.5));
      ctx.save(); ctx.textBaseline = 'middle';
      for(let i = n - 1; i >= 0; i--){ const b = c[i], x = ts.timeToCoordinate(b.time); if(x == null) continue; if(x < -w) break; if(x > Wm + w) continue;
        const t0 = b.time * 1000, live = i === n - 1, A = this.agg(st, t0, tf, k, live); if(!A.any || !A.mx) continue;
        const x0 = x - w / 2, X = q => Math.round(q * hr), Y = q => Math.round(q * vr);
        const yOf = bk => [se.priceToCoordinate((bk * k + k - .5) * st.step), se.priceToCoordinate((bk * k - .5) * st.step)];
        if(text){
          /* 칸 바탕: 캔들이 비치지 않게 먼저 차트 바탕색으로 덮고, 왼쪽 끝에 가는 캔들을 따로 그려요 */
          const yh = se.priceToCoordinate(b.high), yl = se.priceToCoordinate(b.low); if(yh == null || yl == null) continue;
          const top = Math.min(yh, yOf(A.rows[A.rows.length - 1][0])[0] ?? yh), bot = Math.max(yl, yOf(A.rows[0][0])[1] ?? yl);
          ctx.fillStyle = light ? 'rgba(255,255,255,.96)' : 'rgba(11,12,15,.94)'; ctx.fillRect(X(x0 - 5), Y(top - 1), X(w + 6), Y(bot - top + 2));
          const up = b.close >= b.open, cc = up ? UPC : DNC, yo = se.priceToCoordinate(b.open), ycl = se.priceToCoordinate(b.close);
          ctx.fillStyle = cc; ctx.fillRect(X(x0 - 3), Y(yh), Math.max(1, X(1)), Y(yl - yh)); if(yo != null && ycl != null) ctx.fillRect(X(x0 - 4.5), Y(Math.min(yo, ycl)), X(4), Math.max(Y(1), Y(Math.abs(ycl - yo))));
          ctx.font = `${Math.round(fs * hr)}px ${LC.FONT || 'system-ui'}`;
          const R = A.rows; for(let j = 0; j < R.length; j++){ const [bk, [s, bu]] = R[j], [y1, y2] = yOf(bk); if(y1 == null || y2 == null) continue; const h = y2 - y1, del = bu - s, a = Math.min(.55, .08 + .5 * Math.abs(del) / A.mx);
            ctx.fillStyle = LC.color.mkColor(del >= 0 ? UPC : DNC, a); ctx.fillRect(X(x0), Y(y1 + .5), X(w), Math.max(1, Y(h - 1)));
            if(bk === A.poc){ ctx.strokeStyle = '#ffd400'; ctx.lineWidth = Math.max(1, hr); ctx.strokeRect(X(x0) + .5, Y(y1 + .5) + .5, X(w) - 1, Math.max(1, Y(h - 1)) - 1) }
            if(h >= 10){ const pr = (bk * k + (k - 1) / 2) * st.step, sv = usd ? s * pr : s, bv = usd ? bu * pr : bu;
              const below = j > 0 ? R[j - 1][1][0] : 0, above = j + 1 < R.length ? R[j + 1][1][1] : 0, bI = bu > 0 && bu >= imb * Math.max(below, 1e-12) && j > 0, sI = s > 0 && s >= imb * Math.max(above, 1e-12) && j + 1 < R.length;
              ctx.textAlign = 'left'; ctx.fillStyle = sI ? (light ? '#c62828' : '#ff6b78') : (light ? '#5a5f69' : '#c3c7cf'); ctx.font = `${sI ? '700 ' : ''}${Math.round(fs * hr)}px ${LC.FONT || 'system-ui'}`; ctx.fillText(fq(sv), X(x0 + 3), Y(y1 + h / 2));
              ctx.textAlign = 'right'; ctx.fillStyle = bI ? (light ? '#1565c0' : '#7fb3ff') : (light ? '#5a5f69' : '#c3c7cf'); ctx.font = `${bI ? '700 ' : ''}${Math.round(fs * hr)}px ${LC.FONT || 'system-ui'}`; ctx.fillText(fq(bv), X(x0 + w - 3), Y(y1 + h / 2)) } }
          /* 봉 아래: 델타 (일부만 봤으면 "일부") */
          ctx.textAlign = 'center'; ctx.font = `600 ${Math.round(fs * hr)}px ${LC.FONT || 'system-ui'}`; ctx.fillStyle = !A.full ? '#8d95a5' : A.d >= 0 ? UPC : DNC;
          ctx.fillText(`${A.full ? '' : '일부 '}Δ ${A.d >= 0 ? '+' : ''}${fq(usd ? A.d * b.close : A.d)}`, X(x), Y(bot + fs * .9 + 3))
        } else {
          /* 막대: 가운데에서 왼쪽 = 매도, 오른쪽 = 매수 (가장 많은 칸 기준 길이) */
          const half = w / 2; for(const [bk, [s, bu]] of A.rows){ const [y1, y2] = yOf(bk); if(y1 == null || y2 == null) continue; const h = Math.max(1, y2 - y1 - (y2 - y1 > 3 ? 1 : 0));
            const ls = half * s / A.mx, lb = half * bu / A.mx; ctx.fillStyle = LC.color.mkColor(DNC, bk === A.poc ? .85 : .55); ctx.fillRect(X(x - ls), Y(y1), X(ls), Math.max(1, Y(h)));
            ctx.fillStyle = LC.color.mkColor(UPC, bk === A.poc ? .9 : .6); ctx.fillRect(X(x), Y(y1), X(lb), Math.max(1, Y(h))) }
          if(!A.full){ const yl = se.priceToCoordinate(b.low); if(yl != null){ ctx.fillStyle = '#8d95a5'; ctx.fillRect(X(x - 2), Y(yl + 4), X(4), Y(2)) } }
        } }
      ctx.restore() }) }
}

const DEFS = LC.IND.DEFS;
const chips = () => (ind, v) => { const st = T.get(v.market, v.sym, v.prec); if(!okTf(v.tf)) return [{ k: 'tf', label: (LC.TFMS[v.tf] || 0) < 6e4 ? '1분봉 이상에서 보여요' : '4시간봉 이하에서 보여요', tip: '체결을 1분씩 모아서, 1분봉보다 작은 봉과 4시간봉보다 큰 봉은 채우지 않아요. 누르면 5분봉으로 바꿔요' }];
  const s = T.status(st); return [{ k: 'st', label: s.label, tip: s.tip }] };
DEFS.FP = { label: '풋프린트 (봉 안 가격별 매수·매도 체결)', overlay: true, params: { unit: '코인', imb: 3 }, labels: { unit: '숫자 단위', imb: '불균형 배수 (대각선 매수 ÷ 매도)' }, selects: { unit: ['코인', 'USDT'] },
  colors: ['rgba(0,0,0,0)'], series: [{ key: 'x', type: 'line', name: '' }], title: () => '풋프린트',
  calc: (c, p, s, v) => { if(v && v.sym) T.get(v.market, v.sym, v.prec); return { x: [] } },
  prim: (v, ind) => new FpPrim(v, ind), wide: true, tape: true, chips: chips(), chip: (k, ind, v) => { if(k === 'tf'){ v.setTf('5m'); LC.app && LC.app.syncHeader && LC.app.syncHeader() } } };

/* ── 체결 크기별 CVD: 한 건의 크기(달러)로 나눠 소액 · 중간 · 고래 누적 델타 ── */
DEFS.CVDS = { label: '체결 크기별 CVD (소액 · 중간 · 고래)', overlay: false, params: {}, colors: ['#8d95a5', '#5b9cf6', '#ff9f1c'], levels: [0],
  series: [{ key: 's', type: 'line', name: '소액 (1만$ 미만)' }, { key: 'm', type: 'line', name: '중간 (1만~10만$)' }, { key: 'l', type: 'line', name: '고래 (10만$ 이상)' }],
  title: () => 'CVD 크기별', tape: true,
  calc: (c, p, sty, v) => { const out = { s: [], m: [], l: [] }; if(!v || !okTf(v.tf)) return out; const st = T.get(v.market, v.sym, v.prec); if(!st || st.phase !== 'live' || !isFinite(st.cover)) return out;
    const tf = LC.TFMS[v.tf], cum = [0, 0, 0]; let on = false;
    for(const b of c){ const t0 = b.time * 1000; if(t0 + tf <= st.cover && !st.mins.has(minOf(t0)) ) continue; const r = T.range(st, t0, t0 + tf, 0);
      if(!on){ if(!r.full) continue; on = true }   /* 다 본 첫 봉부터 0에서 시작 */
      if(!r.any && !r.full){ out.s.push({ time: b.time }); out.m.push({ time: b.time }); out.l.push({ time: b.time }); continue }   /* 못 본 구간은 비워 둬요 */
      for(let k = 0; k < 3; k++) cum[k] += r.d[k];
      out.s.push({ time: b.time, value: cum[0] }); out.m.push({ time: b.time, value: cum[1] }); out.l.push({ time: b.time, value: cum[2] }) }
    return out },
  chips: chips() };

[['FP', '풋프린트: 봉 안의 가격 칸마다 시장가 매도(왼쪽) · 매수(오른쪽) 체결량. 이 기기에서 모은 체결로 그려요'], ['CVDS', '체결 한 건의 크기로 나눈 누적 매수−매도: 소액 · 중간 · 고래']].forEach(([k, d]) => { DEFS[k].cat = '주문 흐름'; DEFS[k].desc = d; LC.IND.META[k] = ['주문 흐름', d] });
Object.assign(LC.IND.GUIDE || {}, {
  FP: { tf: '1분~15분봉이 잘 보여요 (4시간봉까지). 차트를 확대하면(봉 간격이 넓으면) 숫자가, 덜 확대하면 막대가 보여요.',
    col: [[DNC, '왼쪽 · 빨강 = 시장가 매도 체결 (매수 호가를 때림)'], [UPC, '오른쪽 · 파랑 = 시장가 매수 체결 (매도 호가를 때림)'], ['#ffd400', '노란 테 = 그 봉에서 가장 많이 거래된 가격 (POC)']],
    sig: '굵은 숫자는 불균형이에요: 한 칸 위의 매수가 한 칸 아래 매도보다 3배 넘게 많으면(대각선 비교) 매수 쪽이 굵게, 반대면 매도 쪽이 굵게 보여요. 봉 아래 Δ는 그 봉의 매수 − 매도. "일부"는 모으기 전부터 있던 봉이라 체결 일부만 있다는 뜻이에요.',
    by: '체결은 바이낸스 aggTrade(같은 주문의 같은 가격 체결을 묶은 것). 처음 켜면 최근 체결 6,000건(현물 1만 건)을 받아 채우고, 그 뒤는 실시간으로 쌓아 이 기기에 12시간 보관해요.' },
  CVDS: { tf: '1분~1시간봉. 이 기기에서 체결을 모은 뒤부터 그려요 (켜 두면 12시간까지 쌓여요).',
    col: [['#8d95a5', '회색 = 소액 (한 건 1만 달러 미만)'], ['#5b9cf6', '파랑 = 중간 (1만~10만 달러)'], ['#ff9f1c', '주황 = 고래 (10만 달러 이상)']],
    sig: '가격이 오르는데 고래 선만 내려가면 큰 손은 팔고 있다는 뜻일 수 있어요. 소액은 사는데 고래가 팔면(또는 반대) 눈여겨보세요. 체결 한 건 = 한 주문이 한 가격에서 체결된 묶음이라, 큰 주문이 여러 가격을 쓸고 가면 여러 건으로 나뉘어 잡혀요.',
    by: '바이낸스 aggTrade로 직접 셈해요. 다 본 첫 봉부터 0에서 시작해요.' } });
if(LC.indPick){ const TG = LC.indPick.TAGS; [['풋프린트', 'FP'], ['footprint', 'FP'], ['체결', 'FP'], ['주문 흐름', 'FP'], ['고래', 'CVDS'], ['크기별', 'CVDS'], ['CVD', 'CVDS'], ['주문 흐름', 'CVDS'], ['체결', 'CVDS']].forEach(([t, k]) => { TG[t] = [...new Set([...(TG[t] || []), k])] }) }
})();
