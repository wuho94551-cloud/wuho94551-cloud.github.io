/* 자리 지도 (ZMAP): 되돌아올 만한 자리를 한 번에 그려요.
   구간    최근 N봉의 가장 낮은 저점과 가장 높은 고점. 저점이 먼저면 상승 구간, 고점이 먼저면 하락 구간이에요
   매물대  구간이 시작된 봉부터 지금까지의 거래량을 가격 줄에 쌓은 것. POC(가장 많이 거래된 가격)와 가치 영역 위 · 아래
   VWAP    하루 · 주 · 달 · 분기 · 해가 바뀔 때마다 새로 시작하는 거래량 가중 평균가. 시작을 못 본 기간은 값이 틀려서 안 그려요
   되돌림  구간의 0.618~0.66
   월 시가 그 달이 끝난 뒤로 가격이 다시 닿지 않은 달의 시가 (지금 가격의 위 · 아래로 가장 가까운 하나씩)와 이번 달 시가
   겹침    위의 것 가운데 서로 다른 종류가 둘 이상 가까이 모인 곳 */
(() => {
const { DEFS } = LC.IND, GOLD = '#f2c94c', VAC = '#ba68c8', MOC = '#9575cd', GY = '#8d95a5', UP = '#26a69a', DN = '#ef5350', DAY = 86400, FA = .618, FB = .66;
const fin = x => x != null && isFinite(x), px = (x, v) => LC.fmtN(x, v && v.prec != null ? v.prec : LC.autoPrec(x)), pct = (a, b) => { const x = (a / b - 1) * 100; return (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(Math.abs(x) < 10 ? 1 : 0) + '%' };

/* 기간이 시작된 시각(초). 하루는 UTC 0시(한국 오전 9시), 한 주는 월요일 */
const PER = { 하루: '오늘', 주: '이번 주', 달: '이번 달', 분기: '이번 분기', 해: '올해' };
const startOf = (k, t) => { if(k === '하루') return Math.floor(t / DAY) * DAY; if(k === '주') return Math.floor((t / DAY + 3) / 7) * 7 * DAY - 3 * DAY;
  const d = new Date(t * 1000), y = d.getUTCFullYear(), m = d.getUTCMonth(); return Date.UTC(y, k === '달' ? m : k === '분기' ? m - m % 3 : 0, 1) / 1000 };
const autoPer = sec => sec <= 900 ? '하루' : sec <= 3600 ? '주' : sec <= 14400 ? '달' : sec < DAY ? '분기' : '해';

/* 구간: { s 시작 봉, e 끝 봉, up, lo, hi } */
function legOf(c, bars){ const n = c.length, i0 = Math.max(0, n - bars); let h = i0, l = i0; for(let i = i0; i < n; i++){ if(c[i].high > c[h].high) h = i; if(c[i].low < c[l].low) l = i }
  return h === l || !(c[h].high > c[l].low) ? null : { s: Math.min(h, l), e: Math.max(h, l), up: l < h, lo: c[l].low, hi: c[h].high } }

/* 기간 VWAP: 봉마다의 값. full = 불러온 첫 봉이 그 종목의 첫 봉이면 true (그 앞이 없으니 첫 기간도 맞아요) */
function vwap(c, k, full){ const out = new Array(c.length).fill(null); let cur = null, pv = 0, vv = 0, ok = false;
  c.forEach((b, i) => { const s = startOf(k, b.time); if(s !== cur){ ok = i > 0 || full || b.time === s; cur = s; pv = vv = 0 } const tp = (b.high + b.low + b.close) / 3; pv += tp * (b.volume || 0); vv += b.volume || 0; if(ok) out[i] = vv > 0 ? pv / vv : tp });
  return { v: out, from: cur, ok } }

/* 월봉: 종목마다 한 시간에 한 번만 받아요 */
const MC = new Map();
function months(v){ if(!v || !v.sym || !v.market) return null; const key = v.sym + '|' + v.market, now = Date.now(), m = MC.get(key);
  if(!m || (!m.busy && now - m.at > (m.rows ? 36e5 : 6e4))){ const o = { at: now, busy: true, rows: m ? m.rows : null }; MC.set(key, o);
    (v.market === 'hl' ? LC.hlm.klines(v.sym, '1M', undefined, 60) : LC.getJSON(`${v.rest}/klines?symbol=${v.sym}&interval=1M&limit=60`).then(r => r.map(k => ({ time: Math.floor(k[0] / 1000), open: +k[1], high: +k[2], low: +k[3] }))))
      .then(r => { o.rows = r; if(!v.dead && v.sym + '|' + v.market === key) v.updateInds(true) }).catch(() => {}).finally(() => { o.busy = false }) }
  return MC.get(key).rows }
/* R 월봉, c 화면의 봉, t 지금 시각(초. 리플레이에서는 마지막 봉의 시각. 주봉은 달이 바뀐 뒤에도 마지막 봉이 지난달에 시작했을 수 있어서 봉의 시각으로 달을 정하지 않아요). 이번 달의 고가 · 저가는 월봉과 화면의 봉을 합쳐 보고, 리플레이에서는 앞날이 새지 않게 화면의 봉만 봐요 (달의 처음부터 없으면 그리지 않아요) */
function monthOpens(R, c, replay, t = c[c.length - 1].time){ if(!R || !R.length || !c.length) return null; const P = R.filter(r => r.time <= t), m = P.pop(); if(!m) return null; if(replay && c[0].time > m.time) return null; let hi = replay ? -Infinity : m.high, lo = replay ? Infinity : m.low;
  for(let i = c.length - 1; i >= 0 && c[i].time >= m.time; i--){ hi = Math.max(hi, c[i].high); lo = Math.min(lo, c[i].low) }
  const x = c[c.length - 1].close; hi = Math.max(hi, x); lo = Math.min(lo, x); let above = null, below = null;
  for(let i = P.length - 1; i >= 0; i--){ const o = P[i].open; if(o > hi && (!above || o < above.p)) above = { p: o, t: P[i].time }; if(o < lo && (!below || o > below.p)) below = { p: o, t: P[i].time }; hi = Math.max(hi, P[i].high); lo = Math.min(lo, P[i].low) }
  return { now: { p: m.open, t: m.time }, above: above && above.p > x ? above : null, below: below && below.p < x ? below : null } }

/* 겹침: 낮은 것부터 이어 가며 틈이 tol 안이면 한 묶음. 종류(k)가 둘 이상인 묶음만 */
function cluster(L, tol){ const G = []; L.slice().sort((a, b) => a.lo - b.lo).forEach(x => { const g = G[G.length - 1]; if(g && x.lo - g.hi <= tol){ g.hi = Math.max(g.hi, x.hi); g.L.push(x) } else G.push({ lo: x.lo, hi: x.hi, L: [x] }) });
  return G.filter(g => new Set(g.L.map(x => x.k)).size > 1) }
const atrOf = c => { const n = c.length, a = Math.max(1, n - 14); let s = 0; for(let i = a; i < n; i++) s += Math.max(c[i].high, c[i - 1].close) - Math.min(c[i].low, c[i - 1].close); return n > a ? s / (n - a) : 0 };

/* 매물대 모양: 구간이 시작된 봉에서 오른쪽으로. 캔들 뒤에 깔아요 */
class ProfPrim {
  constructor(v, ind){ this.v = v; this.ind = ind; const self = this; this.pv = { zOrder(){ return 'bottom' }, renderer(){ return { draw(t){ try{ self.draw(t) }catch(e){} } } } } }
  attached(p){ this.req = p.requestUpdate } detached(){ this.req = null }
  updateAllViews(){} paneViews(){ return [this.pv] }
  draw(target){ const { v, ind } = this, P = ind.data._vp; if(!P || ind.hidden || ind.tfOff) return; const ts = v.chart.timeScale(), x0 = ts.timeToCoordinate(P.t0), x1 = ts.timeToCoordinate(P.t1), o = ind.style.opts || {}; if(x0 == null || x1 == null) return;
    target.useBitmapCoordinateSpace(({ context: ctx, horizontalPixelRatio: hr, verticalPixelRatio: vr, bitmapSize }) => { const W = Math.max(60, x1 - x0) * Math.max(5, Math.min(80, +o.wid || 34)) / 100 * hr, X = x0 * hr, mx = Math.max(...P.tot); if(X > bitmapSize.width || X + W < 0 || !(mx > 0)) return;
      const Y = p => { const y = v.series.priceToCoordinate(p); return y == null ? null : Math.round(y * vr) }, hex = LC.color.parseColor(o.vpc || '#9c27b0').hex, a = Math.max(.05, Math.min(1, (+o.op || 55) / 100));
      for(let r = 0; r < P.R; r++){ const yt = Y(P.lo + (r + 1) * P.h), yb = Y(P.lo + r * P.h); if(yt == null || yb == null) continue; ctx.fillStyle = LC.color.mkColor(hex, r >= P.a && r <= P.z ? a : a * .5); ctx.fillRect(X, yt, Math.max(hr, P.tot[r] / mx * W), Math.max(1, yb - yt)) } }) }
}

LC.zmap = { startOf, autoPer, legOf, vwap, monthOpens, cluster, MC };
const on = x => +x !== 0;
DEFS.ZMAP = { label: '자리 지도 (매물대 · 기간 VWAP · 0.618~0.66)', overlay: true, params: { bars: 200, per: '자동', rows: 100, va: 70, useVp: 1, useVw: 1, useFib: 1, useMo: 1, useCf: 1, tol: .5 },
  selects: { per: ['자동', ...Object.keys(PER)] }, colors: ['#ec407a'], width: 2, series: [{ key: 'v', type: 'line', name: '기간 VWAP' }],
  labels: { bars: '구간을 찾을 봉 수', per: 'VWAP을 새로 시작하는 때', rows: '매물대 가격 줄 수', va: '가치 영역 (%)', useVp: '매물대 · POC · 가치 영역', useVw: '기간 VWAP', useFib: '0.618~0.66 되돌림', useMo: '월 시가', useCf: '겹치는 자리 표시', tol: '겹침으로 볼 간격 (ATR의 배수)' },
  ui: { bool: ['useVp', 'useVw', 'useFib', 'useMo', 'useCf'], groups: [['구간과 매물대', ['bars', 'useVp', 'rows', 'va'], '최근 N봉의 가장 낮은 저점과 가장 높은 고점을 잇는 구간을 찾고, 그 구간이 시작된 봉부터 거래량을 쌓아요'], ['기간 VWAP', ['useVw', 'per'], '자동: 15분봉까지는 하루, 1시간봉까지는 주, 4시간봉까지는 달, 12시간봉까지는 분기, 일봉부터는 해마다'], ['되돌림 · 월 시가', ['useFib', 'useMo']], ['겹침', ['useCf', 'tol'], '서로 다른 종류가 둘 이상 이 간격 안에 모이면 노란 상자로 묶어요']] },
  opts: [{ k: 'vpc', t: 'color', label: '매물대 색', v: '#9c27b0' }, { k: 'op', t: 'num', label: '매물대 진하기 (%)', v: 55 }, { k: 'wid', t: 'num', label: '매물대 길이 (구간 폭의 %)', v: 34 }],
  fill: { kind: 'shapes', key: '_sh', color: UP, color2: DN, hideUi: true }, title: p => `자리 지도 ${p.bars}`, prim: (v, ind) => new ProfPrim(v, ind),
  calc: (c, p, st, v) => { const n = c.length, none = { v: [], _sh: null, _vp: null, _zm: null }; if(n < 20) return none;
    const bars = Math.max(20, Math.min(1500, Math.round(+p.bars) || 200)), L = legOf(c, bars); if(!L) return none;
    const x = c[n - 1].close, sec = v && LC.TFMS[v.tf] ? LC.TFMS[v.tf] / 1000 : c[n - 1].time - c[n - 2].time, now = v && v.replay ? c[n - 1].time : Math.max(c[n - 1].time, Math.min(Date.now() / 1000, c[n - 1].time + sec - 1)), lines = [], boxes = [], panel = [], lv = [], t0 = c[L.s].time, te = c[L.e].time, f = y => px(y, v), add = (k, nm, lo, hi = lo) => lv.push({ k, nm, lo, hi });
    const pl = (st && st.plots && st.plots[0]) || { color: '#ec407a', width: 2, visible: true };
    panel.push([L.up ? '상승 구간' : '하락 구간', `${f(L.up ? L.lo : L.hi)}에서 ${f(L.up ? L.hi : L.lo)}까지`, L.up ? UP : DN]);
    /* 기간 VWAP. 기간이 바뀌는 봉 앞에서 선을 끊으려고 선은 그림 층에 그리고, 지표의 선은 범례 값으로만 써요 */
    let V = null, pl2 = null; const per = PER[p.per] ? p.per : autoPer(sec), d0 = new Date(startOf(per, c[n - 1].time) * 1000), m0 = d0.getUTCMonth();
    /* 새해 첫 주처럼 기간은 바뀌었는데 새 봉이 아직 안 열렸으면 "올해"가 아니라 "26년" */
    const nmP = startOf(per, now) === d0 / 1000 ? PER[per] : per === '해' ? `${String(d0.getUTCFullYear()).slice(2)}년` : per === '분기' ? `${m0 / 3 + 1}분기` : per === '달' ? `${m0 + 1}월` : '지난', nmV = `${nmP} VWAP`;
    if(on(p.useVw)){ V = vwap(c, per, !!(v && v.noMore)); const cut = V.v.map((y, i) => i && startOf(per, c[i].time) !== startOf(per, c[i - 1].time) ? 1 : 0), A = V.v.slice(), B = V.v.slice(); let odd = 0; cut.forEach((q, i) => { odd ^= q; (odd ? A : B)[i] = null });
      if(pl.visible !== false) pl2 = { t: c.map(b => b.time), paths: [A, B].map(y => ({ v: y, col: pl.color, a: 1, w: +pl.width || 2, dash: !!+pl.dash })) };
      const y = V.v[n - 1]; if(fin(y)){ add('vw', nmV, y); panel.push([nmV, `${f(y)} · 지금 ${x >= y ? '위' : '아래'} ${pct(x, y)}`, x >= y ? UP : DN]) } else panel.push([nmV, `${PER[per]}의 첫 봉까지 과거 봉을 불러오면 나와요`, GY]) }
    let P = null; if(on(p.useVp)){ P = LC.vpCalc(c.slice(L.s), p.rows, p.va || 70);
      if(P){ lines.push({ t1: t0, t2: null, p: P.pp, col: 'w', w: 2, a: .9, label: `POC ${f(P.pp)}` }, { t1: t0, t2: null, p: P.vaHi, col: VAC, w: 1.4, a: .9, label: `가치 영역 위 ${f(P.vaHi)}` }, { t1: t0, t2: null, p: P.vaLo, col: VAC, w: 1.4, a: .9, label: `가치 영역 아래 ${f(P.vaLo)}` });
        add('vp', 'POC', P.pp); add('vp', '가치 영역 위', P.vaHi); add('vp', '가치 영역 아래', P.vaLo); panel.push(['매물대 POC', `${f(P.pp)} · 가치 영역 ${f(P.vaLo)}~${f(P.vaHi)}`]) } }
    let Z = null; if(on(p.useFib)){ const R = L.hi - L.lo, a = L.up ? L.hi - R * FA : L.lo + R * FA, b = L.up ? L.hi - R * FB : L.lo + R * FB, d = L.up ? 1 : -1; let st = 0; for(let i = L.e + 1; i < n; i++){ const far = d > 0 ? c[i].low : c[i].high; if((far - b) * d < 0) st = 2; else if((far - a) * d <= 0) st = Math.max(st, 1) }
      Z = { a, b, st }; boxes.push({ t1: te, t2: null, lo: Math.min(a, b), hi: Math.max(a, b), col: 'w', a: .1 }); lines.push({ t1: te, t2: null, p: a, col: 'w', w: 1, a: .7, label: `0.618 (${f(a)})` }, { t1: te, t2: null, p: b, col: 'w', w: 1, a: .7, label: `0.66 (${f(b)})` });
      add('fib', '0.618~0.66', Math.min(a, b), Math.max(a, b)); panel.push([L.up ? '눌림 0.618~0.66' : '반등 0.618~0.66', `${f(Math.min(a, b))}~${f(Math.max(a, b))} · ${['아직 안 닿음', '닿음', '닿고 지나감'][st]}`]) }
    let M = null; if(on(p.useMo)){ M = monthOpens(months(v), c, !!(v && v.replay), now); if(M){ const nmM = t => { const d = new Date(t * 1000); return `${String(d.getUTCFullYear()).slice(2)}년 ${d.getUTCMonth() + 1}월 시가` }, at = t => Math.max(t, c[0].time), bar = t => { let lo = 0, hi = n - 1; while(lo < hi){ const m = (lo + hi) >> 1; if(c[m].time < t) lo = m + 1; else hi = m } return c[lo].time };
        [[M.now, '이번 달 시가'], [M.above], [M.below]].forEach(([q, nm]) => { if(!q) return; const s = nm || nmM(q.t); lines.push({ t1: bar(at(q.t)), t2: null, p: q.p, col: MOC, w: 1.2, a: .9, dash: !nm, label: `${s} ${f(q.p)}` }); add('mo', s, q.p) });
        panel.push(['안 닿은 월 시가', [M.above && `위 ${f(M.above.p)}`, M.below && `아래 ${f(M.below.p)}`].filter(Boolean).join(' · ') || '없음']) } }
    let C = []; if(on(p.useCf)){ const A = atrOf(c); C = cluster(lv, A * Math.max(0, fin(+p.tol) ? +p.tol : .5)); const pad = A * .08, near = [C.filter(g => g.lo > x)[0], C.filter(g => g.hi < x).pop(), ...C.filter(g => g.lo <= x && g.hi >= x)].filter(Boolean);
      near.forEach(g => boxes.push({ t1: te, t2: null, lo: g.lo - pad, hi: g.hi + pad, col: GOLD, a: .16, border: true, ba: .55, label: `겹침 ${new Set(g.L.map(y => y.k)).size}` }));
      const say = g => `${f(g.lo)}~${f(g.hi)}`; panel.push(['겹치는 자리', near.map(g => g.lo > x ? `위 ${say(g)} (${pct(g.lo, x)})` : g.hi < x ? `아래 ${say(g)} (${pct(g.hi, x)})` : `지금 이 안 ${say(g)}`).map((t, i) => `${t}: ${near[i].L.map(y => y.nm).join(' + ')}`).join(' · ') || '없음', near.length ? GOLD : GY]) }
    return { v: V ? c.map((b, i) => fin(V.v[i]) ? { time: b.time, value: V.v[i], color: 'rgba(0,0,0,0)' } : { time: b.time }) : [], _sh: { lines, boxes, pl: pl2, panel }, _vp: P, _zm: { L, per, V, P, Z, M, C, lv } } } };
DEFS.ZMAP.cat = '거래량'; DEFS.ZMAP.desc = '큰 구간의 매물대, 해 · 달 · 주마다 새로 시작하는 VWAP, 0.618~0.66 되돌림, 다시 안 닿은 월 시가를 한 번에 그리고, 여럿이 겹치는 자리를 노란 상자로 묶어요'; LC.IND.META.ZMAP = ['거래량', DEFS.ZMAP.desc];
Object.assign(LC.IND.GUIDE || {}, { ZMAP: { tf: '전 분봉. 일봉과 주봉에서 큰 자리를 보고, 4시간봉이나 1시간봉에서 들어갈 자리를 찾을 때 맞아요.',
  col: [[VAC, '보라 막대 = 구간이 시작된 봉부터 쌓은 가격대별 거래량. 진한 부분과 보라 선 안쪽이 가치 영역'], ['#ffffff', '굵은 흰 선 = POC (가장 많이 거래된 가격), 옅은 흰 띠 = 0.618~0.66 되돌림'], ['#ec407a', '분홍 선 = 기간 VWAP. 기간이 바뀌면 끊기고 새로 시작해요'], [MOC, '연보라 선 = 이번 달 시가, 점선은 그 뒤로 다시 안 닿은 지난 달의 시가'], [GOLD, '노란 상자 = 서로 다른 종류가 둘 이상 모인 자리 (숫자는 모인 종류 수)']],
  sig: '매수 · 매도 신호가 아니라 반응이 나올 만한 자리를 미리 표시하는 지도예요. VWAP 위면 그 기간에 산 사람들이 평균으로 이익이라 눌림이 받쳐지기 쉽고, 아래면 반대로 봐요. 여럿이 겹친 자리는 한 번 더 눈여겨보고, 들어갈지는 거기서 나오는 캔들을 보고 정하세요. 승률을 시험한 규칙은 아니에요.',
  by: '구간은 최근 N봉(기본 200)의 최저점과 최고점이라, 새 고점 · 저점이 나오면 매물대와 되돌림도 다시 그려져요. 월 시가는 거래소 월봉(UTC 기준, 한국 시각 1일 오전 9시)으로 봐요.' } });
if(LC.indPick){ const { TAGS, PRESETS } = LC.indPick; ['매물', '매물대', 'POC', '가치 영역', 'VWAP', '평균', '지지', '저항', '되돌림', '피보나치', '월봉', '자리'].forEach(t => { TAGS[t] = [...new Set([...(TAGS[t] || []), 'ZMAP'])] });
  PRESETS.push({ name: '자리 지도', desc: '차트를 깔끔하게 두고 되돌아올 만한 자리만 봐요. 매물대, 기간 VWAP, 0.618~0.66, 월 시가와 겹치는 자리. 일봉이나 주봉에서 켜 보세요.', builtin: true, inds: [{ key: 'ZMAP' }] }) }
})();
