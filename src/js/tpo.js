/* 마켓 프로파일 (TPO): 하루(또는 한 주)를 30분(주는 4시간) 칸으로 나눠, 칸마다 가격이 지나간 자리에 글자(A, B, C…)를 왼쪽부터 쌓아요.
   가장 오래 머문 가격(POC) · 시간의 70%가 머문 가치 영역 · 첫 1시간 범위(IB) · 아직 다시 안 간 지난 POC를 같이 그려요 */
(() => {
const H = 36e5, D = 24 * H;
/* 하루는 UTC 0시(한국 오전 9시), 주는 월요일 UTC 0시에 시작해요 (1970-01-01은 목요일이라 4일 밀어요) */
const SES = { '하루': { len: D, p: 30 * 6e4, ptf: '30m', ib: 2, off: 0, maxTf: 4 * H, nm: '하루' }, '주': { len: 7 * D, p: 4 * H, ptf: '4h', ib: 0, off: 4 * D, maxTf: D, nm: '주' } };
const LET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const nice = x => { const e = 10 ** Math.floor(Math.log10(x)), f = x / e; return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * e };
const lb = (c, t) => { let a = 0, b = c.length; while(a < b){ const m = (a + b) >> 1; if(c[m].time < t) a = m + 1; else b = m } return a };
/* 칸 색: 이른 칸 파랑 → 가운데 청록 → 늦은 칸 노랑 */
const ST = [[79, 140, 255], [46, 196, 182], [240, 185, 11]];
const colOf = (k, N) => { const t = N > 1 ? Math.min(1, k / (N - 1)) : 0, i = t < .5 ? 0 : 1, f = t < .5 ? t * 2 : t * 2 - 1, a = ST[i], b = ST[i + 1]; return a.map((x, j) => Math.round(x + (b[j] - x) * f)) };
const sesOf = ind => SES[ind.params.ses] || SES['하루'];
const okTf = (v, S) => { const tf = LC.TFMS[v.tf] || 0; return tf > 0 && tf <= S.maxTf };

/* 칸 봉: 받아 둔 30분(4시간)봉 + 지금 차트 봉으로 지금 칸까지. 차트 봉이 칸을 나눌 수 있으면 받아 둔 마지막 칸부터는 차트 봉으로 바로 셈해요.
   받아 둔 쪽은 받을 때 한 번만 바꿔 두고, 그림마다 차트 봉 꼬리만 새로 묶어요 */
function periods(v, S, ind){
  const tf = LC.TFMS[v.tf] || 6e4, c = v.candles || [], split = tf <= S.p && S.p % tf === 0;
  const h = v.market !== 'hl' && LC.IND.ewHist ? LC.IND.ewHist(v.market, v.sym, S.ptf, v, 1000, split ? 0 : Math.floor(Date.now() / S.p) * S.p / 1000) : null;
  const hk = (h && h.length ? h.length + ':' + h[h.length - 1].time + ':' + h[h.length - 1].close : '0') + '|' + v.sym + v.market + S.ptf;
  let base = ind._tpoH; if(!base || base.hk !== hk) base = ind._tpoH = { hk, P: h ? h.map(r => ({ t: r.time * 1000, hi: r.high, lo: r.low, o: r.open, c: r.close })) : [] };
  if(!(split && c.length)) return { P: base.P, hk };
  const B = base.P, from = B.length ? B[B.length - 1].t : -Infinity, start = Math.max(from, Math.ceil(c[0].time * 1000 / S.p) * S.p), tail = []; let cur = null;
  for(let i = lb(c, start / 1000); i < c.length; i++){ const b = c[i], pt = Math.floor(b.time * 1000 / S.p) * S.p;
    if(!cur || cur.t !== pt){ cur = { t: pt, hi: b.high, lo: b.low, o: b.open, c: b.close }; tail.push(cur) } else { if(b.high > cur.hi) cur.hi = b.high; if(b.low < cur.lo) cur.lo = b.low; cur.c = b.close } }
  let j = B.length; while(j > 0 && B[j - 1].t >= start) j--;
  return { P: (j === B.length ? B : B.slice(0, j)).concat(tail), hk } }
/* 한 세션의 프로파일: 가격 칸(step)마다 지나간 칸 번호들 */
function prof(ses, S, step, vaPct){
  const ps = ses.ps; let lo = Infinity, hi = -Infinity; for(const p of ps){ if(p.lo < lo) lo = p.lo; if(p.hi > hi) hi = p.hi }
  const r0 = Math.floor(lo / step + 1e-9), n = Math.floor(hi / step + 1e-9) - r0 + 1; if(!(n > 0) || n > 3000) return null;
  const cnt = new Uint16Array(n), lets = Array.from({ length: n }, () => []);
  for(const p of ps){ const k = Math.round((p.t - ses.t0) / S.p), a = Math.floor(p.lo / step + 1e-9) - r0, b = Math.floor(p.hi / step + 1e-9) - r0; for(let r = Math.max(0, a); r <= b && r < n; r++){ cnt[r]++; lets[r].push(k) } }
  const mid = (n - 1) / 2; let poc = 0, tot = 0; for(let r = 0; r < n; r++){ tot += cnt[r]; if(cnt[r] > cnt[poc] || (cnt[r] === cnt[poc] && Math.abs(r - mid) < Math.abs(poc - mid))) poc = r }
  let a = poc, b = poc, acc = cnt[poc]; const need = tot * vaPct / 100;
  while(acc < need && (a > 0 || b < n - 1)){ const up = b < n - 1 ? cnt[b + 1] : -1, dn = a > 0 ? cnt[a - 1] : -1; if(up >= dn){ b++; acc += cnt[b] } else { a--; acc += cnt[a] } }
  let ib = null; if(S.ib && ps[0].t === ses.t0){ const f = ps.filter(p => p.t < ses.t0 + S.ib * S.p); ib = { hi: Math.max(...f.map(p => p.hi)), lo: Math.min(...f.map(p => p.lo)) } }
  return { t0: ses.t0, r0, n, cnt, lets, poc, va: [a, b], ib, open: ps[0].o, close: ps[ps.length - 1].c, hi, lo, max: cnt[poc], part: ps[0].t !== ses.t0, end: ses.t0 + S.len,
    pocPx: (r0 + poc + .5) * step, vah: (r0 + b + 1) * step, val: (r0 + a) * step } }
/* 세션별로 나누고, 가격 칸 크기(step)를 정하고, 프로파일 · 안 간 POC까지 */
function build(v, ind, k){
  const S = sesOf(ind), { P, hk } = periods(v, S, ind); if(!P.length) return null;
  const lp = P[P.length - 1], key = [v.tf, ind.params.ses, ind.params.rows, ind.params.va, hk, P.length, lp.t, lp.hi, lp.lo, lp.c, k].join('|');
  const MC = ind._tpoM || (ind._tpoM = {}), mc = MC[k || 1]; if(mc && mc.key === key) return mc.m;
  const sess = []; let cur = null;
  for(const p of P){ const s0 = Math.floor((p.t - S.off) / S.len) * S.len + S.off; if(!cur || cur.t0 !== s0){ cur = { t0: s0, ps: [] }; sess.push(cur) } cur.ps.push(p) }
  /* 칸 크기: 다 끝난 세션들의 고저 폭 가운데 값 ÷ 칸 수 (가격 최소 단위보다는 크게) */
  const rg = sess.filter(s => s.ps[0].t === s.t0 && s.t0 + S.len <= Date.now()).map(s => Math.max(...s.ps.map(p => p.hi)) - Math.min(...s.ps.map(p => p.lo))).sort((a, b) => a - b);
  const last = sess[sess.length - 1], ref = rg.length ? rg[rg.length >> 1] : Math.max(...last.ps.map(p => p.hi)) - Math.min(...last.ps.map(p => p.lo)) || last.ps[0].c * .01;
  const tick = v.prec != null ? 10 ** -v.prec : 0, step0 = Math.max(tick, nice(ref / Math.max(8, Math.min(200, +ind.params.rows || 40)))), step = step0 * (k || 1);
  /* 다 끝난 세션은 바뀌지 않아서 한 번 셈한 걸 다시 써요 (지금 세션만 새로) */
  const va = Math.max(50, Math.min(95, +ind.params.va || 70)), C = ind._tpoC && ind._tpoC.hk === hk ? ind._tpoC : (ind._tpoC = { hk, m: new Map() }); if(C.m.size > 400) C.m.clear();
  const pr = sess.map(s => { const z = s.ps[s.ps.length - 1], ck = [s.t0, step, va, s.ps.length, s.ps[0].t, z.t, z.hi, z.lo, z.c].join('|'); let f = C.m.get(ck); if(f === undefined){ f = prof(s, S, step, va); C.m.set(ck, f) } return f }).filter(Boolean);
  /* 다시 안 간 POC: 세션이 끝난 뒤 어느 칸도 그 가격을 지나지 않은 것 (최근 것부터 6개까지) */
  const naked = []; let mn = Infinity, mx = -Infinity, j = P.length - 1;
  for(let i = pr.length - 1; i >= 0; i--){ const f = pr[i]; while(j >= 0 && P[j].t >= f.end){ if(P[j].lo < mn) mn = P[j].lo; if(P[j].hi > mx) mx = P[j].hi; j-- }
    if(f.end <= Date.now() && !f.part && (f.pocPx < mn || f.pocPx > mx) && naked.length < 6) naked.push({ t: f.end, px: f.pocPx }) }
  const m = { S, pr, step, step0, naked }; MC[k || 1] = { key, m }; if((k || 1) === 1) ind._tpo = m; return m }

class TpoPrim {
  constructor(v, ind){ this.v = v; this.ind = ind; const self = this; this.pv = { zOrder(){ return 'bottom' }, renderer(){ return { draw(t){ try{ self.draw(t) }catch(e){} } } } } }
  attached(p){ this.req = p.requestUpdate } detached(){ this.req = null }
  updateAllViews(){} paneViews(){ return [this.pv] }
  draw(target){
    const v = this.v, ind = this.ind, S = sesOf(ind); if(ind.hidden || ind.tfOff || v.replay || !okTf(v, S)) return;
    const ts = v.chart.timeScale(), se = v.series, c = v.shown, n = c.length; if(n < 2) return;
    const tf = LC.TFMS[v.tf] || 6e4, lastX = ts.timeToCoordinate(c[n - 1].time), bs = ts.options().barSpacing; if(lastX == null) return;
    const xOf = ms => lastX + (ms / 1000 - c[n - 1].time) / (tf / 1000) * bs, sw = S.len / tf * bs;
    let M = build(v, ind, 1); if(!M || !M.pr.length) return;
    /* 줄 높이가 3px보다 낮으면 칸을 합쳐서 다시 셈해요 */
    const pY = c[n - 1].close, y1 = se.priceToCoordinate(pY), y2 = se.priceToCoordinate(pY + M.step0); if(y1 == null || y2 == null) return;
    const rh0 = Math.abs(y1 - y2), k = rh0 >= 3 ? 1 : Math.ceil(3 / Math.max(.05, rh0)); if(k > 1){ M = build(v, ind, k); if(!M) return }
    target.useBitmapCoordinateSpace(({ context: ctx, horizontalPixelRatio: hr, verticalPixelRatio: vr, bitmapSize }) => {
      const Wpx = bitmapSize.width / hr, op = Math.max(.15, Math.min(1, (+(ind.params.op) || 85) / 100)), vis = M.pr.filter(f => xOf(f.t0) < Wpx && xOf(f.end) > 0); if(!vis.length) return;
      const mx = Math.max(...vis.map(f => f.max)), bw = Math.min(14, sw * .92 / Math.max(1, mx)), rh = Math.abs(se.priceToCoordinate(pY) - se.priceToCoordinate(pY + M.step)) || 1;
      const mode = bw >= 7 && rh >= 9 ? 'txt' : bw >= 2.5 && rh >= 3 ? 'blk' : 'hist', N = Math.round(S.len / S.p); this.last = { mode, bw, rh, k, n: vis.length };
      ctx.save(); ctx.globalAlpha = op;
      for(const f of vis){ const x0 = xOf(f.t0), x1 = Math.min(xOf(f.end), x0 + sw);
        if(mode === 'txt'){ ctx.font = `${Math.round(Math.min(rh * .86, bw * 1.3, 12) * vr)}px ${LC.FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle' }
        for(let r = 0; r < f.n; r++){ const cn = f.cnt[r]; if(!cn) continue; const pr = (f.r0 + r) * M.step, yt = se.priceToCoordinate(pr + M.step), yb = se.priceToCoordinate(pr); if(yt == null || yb == null) continue;
          const inVa = r >= f.va[0] && r <= f.va[1], al = inVa ? 1 : .45, y = Math.min(yt, yb), hgt = Math.abs(yb - yt);
          if(mode === 'hist'){ ctx.fillStyle = r === f.poc ? 'rgba(255,213,79,.75)' : `rgba(79,140,255,${inVa ? .5 : .22})`; ctx.fillRect(Math.round(x0 * hr), Math.round(y * vr), Math.max(1, Math.round(cn * bw * hr)), Math.max(1, Math.round(hgt * vr) - (hgt > 3 ? 1 : 0))); continue }
          f.lets[r].forEach((kk, j) => { const [R, G, B] = colOf(kk, N), xx = x0 + j * bw;
            if(mode === 'blk'){ ctx.fillStyle = `rgba(${R},${G},${B},${.8 * al})`; ctx.fillRect(Math.round(xx * hr), Math.round(y * vr), Math.max(1, Math.round((bw - 1) * hr)), Math.max(1, Math.round((hgt - 1) * vr))) }
            else { ctx.fillStyle = r === f.poc ? '#ffd54f' : `rgba(${R},${G},${B},${al})`; ctx.fillText(LET[kk] || '·', (xx + bw / 2) * hr, (y + hgt / 2) * vr) } }) }
        /* POC 줄 · 가치 영역 위아래 줄 */
        const line = (px, col, dash, w) => { const y = se.priceToCoordinate(px); if(y == null) return; ctx.strokeStyle = col; ctx.lineWidth = Math.max(1, w * hr); ctx.setLineDash(dash.map(d => d * hr)); ctx.beginPath(); ctx.moveTo(x0 * hr, Math.round(y * vr) + .5); ctx.lineTo(x1 * hr, Math.round(y * vr) + .5); ctx.stroke() };
        line(f.pocPx, 'rgba(255,213,79,.9)', [], 1); line(f.vah, 'rgba(200,210,230,.45)', [4, 3], 1); line(f.val, 'rgba(200,210,230,.45)', [4, 3], 1);
        /* 첫 1시간(IB): 프로파일 왼쪽 세로 막대 · 시가: 그 왼쪽 짧은 줄 */
        if(f.ib){ const ya = se.priceToCoordinate(f.ib.hi), yb = se.priceToCoordinate(f.ib.lo); if(ya != null && yb != null){ ctx.fillStyle = 'rgba(38,198,218,.85)'; ctx.fillRect(Math.round((x0 - 4) * hr), Math.round(ya * vr), Math.max(1, Math.round(2 * hr)), Math.max(1, Math.round((yb - ya) * vr))) } }
        const yo = se.priceToCoordinate(f.open); if(yo != null){ ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.fillRect(Math.round((x0 - 9) * hr), Math.round(yo * vr), Math.round(4 * hr), Math.max(1, Math.round(1.5 * vr))) } }
      ctx.setLineDash([]);
      /* 다시 안 간 지난 POC: 세션이 끝난 자리부터 오른쪽 끝까지 점선 */
      for(const q of M.naked){ const xa = Math.max(0, xOf(q.t)), y = se.priceToCoordinate(q.px); if(y == null || xa > Wpx) continue;
        ctx.strokeStyle = 'rgba(255,213,79,.55)'; ctx.lineWidth = Math.max(1, hr); ctx.setLineDash([2 * hr, 3 * hr]); ctx.beginPath(); ctx.moveTo(xa * hr, Math.round(y * vr) + .5); ctx.lineTo(bitmapSize.width, Math.round(y * vr) + .5); ctx.stroke() }
      ctx.restore() }) }
}
const fmt = (x, v) => LC.fmtN ? LC.fmtN(x, v && v.prec != null ? v.prec : LC.autoPrec(x)) : String(x);
const DEFS = LC.IND.DEFS;
DEFS.TPO = { label: '마켓 프로파일 (TPO · 가격대별 머문 시간)', overlay: true, params: { ses: '하루', rows: 40, va: 70, op: 85 }, labels: { ses: '세션', rows: '세션 하나의 가격 칸 수 (대략)', va: '가치 영역 (%)', op: '진하기 (%)' },
  selects: { ses: ['하루', '주'] }, colors: ['rgba(0,0,0,0)'], series: [{ key: 'x', type: 'line', name: '' }],
  title: p => `TPO ${p.ses}`, calc: () => ({ x: [] }), prim: (v, ind) => new TpoPrim(v, ind),
  chips: (ind, v) => { const S = sesOf(ind); if(!okTf(v, S)) return [{ k: 'tf', label: `${S.nm} 프로파일은 ${S.maxTf === D ? '일봉' : '4시간봉'} 이하에서 보여요`, tip: '' }];
    const M = build(v, ind, 1), f = M && M.pr[M.pr.length - 1]; if(!f) return [{ k: 'x', label: '봉 받는 중…', tip: '' }];
    const L = [{ k: 'poc', label: `POC ${fmt(f.pocPx, v)} · 가치 ${fmt(f.val, v)}~${fmt(f.vah, v)}`, tip: `지금 ${S.nm}: 가장 오래 머문 가격(POC)과 시간의 ${ind.params.va || 70}%가 머문 가치 영역이에요. 칸 하나는 ${fmt(M.step0, v)}예요.` }];
    if(f.ib) L.push({ k: 'ib', label: `IB ${fmt(f.ib.lo, v)}~${fmt(f.ib.hi, v)}`, tip: '첫 1시간(한국 오전 9~10시) 범위예요. 벗어나는 쪽으로 하루가 이어지는지 보는 기준으로 많이 써요.' });
    if(M.naked.length) L.push({ k: 'n', label: `안 간 POC ${M.naked.length}`, tip: '지난 세션 POC 가운데 그 뒤로 가격이 아직 한 번도 안 지나간 것(노란 점선)이에요. 자석처럼 끌어당긴다고 많이 봐요.' });
    return L } };
DEFS.TPO.cat = '거래량'; DEFS.TPO.desc = '하루 · 한 주를 30분 · 4시간 칸으로 나눠 가격대별로 머문 시간을 글자로 쌓아요. POC · 가치 영역 · IB · 안 간 POC'; LC.IND.META.TPO = ['거래량', DEFS.TPO.desc];
Object.assign(LC.IND.GUIDE || {}, { TPO: { tf: '하루 프로파일은 5분~1시간봉, 주 프로파일은 1시간~4시간봉에서 잘 보여요. 봉을 키우면 글자, 줄이면 칸 · 막대로 바뀌어요.',
  col: [['#4f8cff', '파랑 = 세션 앞쪽 칸 (A, B, C…)'], ['#f0b90b', '노랑 글자 = 늦은 칸'], ['#ffd54f', '노란 줄 = POC (가장 오래 머문 가격) · 점선은 아직 안 간 지난 POC'], ['#26c6da', '왼쪽 청록 막대 = 첫 1시간 범위 (IB)']],
  sig: '가격이 가치 영역 안이면 위아래 끝에서 되돌기 쉽고, 가치 영역 밖에서 자리를 잡으면 그쪽으로 이어지기 쉬워요. 전날 가치 영역 밖에서 열었다가 안으로 들어와 30분봉 두 개를 머물면 반대쪽 끝까지 가기 쉽다는 "80% 규칙"이 많이 쓰여요. 안 간 지난 POC는 가격이 다시 찾아가는 자리로 많이 봐요.',
  by: '바이낸스 30분봉(주 프로파일은 4시간봉)과 지금 차트 봉으로 셈해요. 하루는 한국 시각 오전 9시(UTC 0시), 주는 월요일 오전 9시에 시작해요.' } });
if(LC.indPick){ const TG = LC.indPick.TAGS; ['마켓 프로파일', '프로파일', 'TPO', '매물', '가치 영역', 'POC'].forEach(t => { TG[t] = [...new Set([...(TG[t] || []), 'TPO'])] }) }
})();
