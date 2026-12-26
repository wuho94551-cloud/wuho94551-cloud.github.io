/* 내 지표: 직접 만든 파인 스크립트 두 개를 규칙 그대로 옮긴 것.
   ① 엘리어트 페이드 v2.2 (1시간봉 전용, A 셋업)  ② 추세 돌파 v5 = 매매 관리 (일봉 전용, 원본 최신판에서 12시간봉을 뺐어요)
   색은 원본과 같아요: 주황 = 진입, 초록 = 익절, 빨강 = 손절. 금액은 페이드는 "위험 설정"(계좌 · 한 번에 잃을 %), 돌파는 돌파 탭의 계좌와 위험 단계(js/tbscan.js)를 써요. */
(() => {
const { DEFS, PARAM_LABEL, sma, ema, rsiCalc } = LC.IND, store = LC.store;
const OR = '#ff9800', GR = '#00e676', RD = '#ff5252', AQ = '#26c6da', WH = '#e9ecf2', GY = '#8d95a5';
const trueRange = c => c.map((b, i) => i === 0 ? b.high - b.low : Math.max(b.high - b.low, Math.abs(b.high - c[i - 1].close), Math.abs(b.low - c[i - 1].close)));
const R1 = () => { const r = store.get('riskCfg', {}); return r.acct && r.pct ? r.acct * r.pct / 100 : null };
const money = x => (x >= 0 ? '+' : '−') + '$' + (Math.abs(x) >= 100 ? Math.abs(x).toFixed(0) : Math.abs(x).toFixed(2));
const rTxt = x => (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(2) + 'R';
const amt = (r, R) => R ? money(r * R) : rTxt(r);
const px = (x, v) => LC.fmtN ? LC.fmtN(x, v && v.prec != null ? v.prec : LC.autoPrec(x)) : String(x);
/* BTC 봉 (선물): 페이드는 1시간봉 30일 수익률, 돌파는 일봉 100일 평균 · 1년 전 가격 · 최근 고점에 써요. 10분마다 새로 받아요.
   need(초)에 시작한 봉이 아직 없으면 20초 뒤부터 다시 받아요. from(초)까지 옛 봉도 이어 받아요. 그래야 과거 봉을 많이 불러온 차트의 앞쪽 날짜에도 하락장 규칙이 걸려요 (받는 동안은 있는 만큼으로 계산하고, 다 받으면 다시 계산) */
const BM = new WeakMap();
const btc = (tf, v, from, need) => { const S = LC.IND.span, R = S ? S('futures', 'BTCUSDT', tf, v, 1500, from == null ? Infinity : from, need || 0) : null; if(!R || !R.length) return null;
  let o = BM.get(R); if(!o){ const rows = R.map(b => [b.time, b.close, b.high]); BM.set(R, o = { rows, m: new Map(rows) }) } return o };
/* ATR 지그재그: 확정된 스윙만 기록해요 (미래를 보지 않아요) */
const zigzag = (c, atr, m) => { const ps = []; let d = 0, e = null, eb = 0;
  return { ps, step(i){ const b = c[i], th = atr[i] == null ? NaN : atr[i] * m; let np = false; if(e == null){ e = b.high; eb = i }
      if(d >= 0){ if(b.high >= e){ e = b.high; eb = i } else if(e - b.low > th){ ps.push({ p: e, b: eb, hi: true, cb: i }); np = true; d = -1; e = b.low; eb = i } }
      else { if(b.low <= e){ e = b.low; eb = i } else if(b.high - e > th){ ps.push({ p: e, b: eb, hi: false, cb: i }); np = true; d = 1; e = b.high; eb = i } }
      return np } } };
const zsc = (x, lo, hi, mu, sd) => x == null || !isFinite(x) ? 0 : (Math.max(lo, Math.min(hi, x)) - mu) / sd;
/* P(P0 이탈) 모델 계수 두 묶음: 0 = "2022까지 학습" (원본 기본값), 1 = "전 기간 학습" */
const COEF = [
  { z:[[0.23777, 0.98984, 0.65279, 0.19446], [0, 1, 0.60978, 0.48788], [3.29787, 16.97482, 7.46173, 2.84813], [0.30616, 6.66165, 1.47682, 1.15305], [41.31528, 85.45831, 65.24248, 8.73599], [45.86479, 76.95699, 60.65306, 6.2007], [-0.10035, 0.88426, 0.36132, 0.15952], [0.39456, 4.49558, 1.2181, 0.68993]],
    I:[0.1332, 0.1273, 0.0915, -0.08, 0.0058, -0.1145, 0.3128, -0.0496, -0.1115], A:[0.2442, -0.5662, 0.0172, -0.1689, -0.0519, -0.04, 0.1887, 0.0759, 0.027], F:[-0.3773, 0.439, -0.1087, 0.2489, 0.0461, 0.1545, -0.5015, -0.0263, 0.0846] },
  { z:[[0.2274, 0.98981, 0.65419, 0.19866], [0, 1, 0.60769, 0.4883], [3.28668, 17.20681, 7.38727, 2.84098], [0.30612, 6.69216, 1.46919, 1.14187], [41.60127, 85.8543, 65.22528, 8.84081], [44.88075, 77.05647, 60.51228, 6.43897], [-0.0938, 0.86512, 0.35901, 0.16404], [0.35768, 4.60231, 1.20988, 0.69604]],
    I:[0.096, 0.111, 0.0674, -0.1176, -0.0174, -0.0756, 0.3315, 0.0044, -0.1089], A:[0.2857, -0.5328, -0.0062, -0.0869, -0.0349, -0.0776, 0.1884, 0.0161, 0.0059], F:[-0.3817, 0.4218, -0.0612, 0.2045, 0.0523, 0.1533, -0.5199, -0.0205, 0.103] } ];
const pFail = (set, f) => { const K = COEF[set ? 1 : 0], z = f.map((x, i) => zsc(x, ...K.z[i])), lin = k => Math.exp(k[0] + z.reduce((s, x, i) => s + k[i + 1] * x, 0)), eI = lin(K.I), eA = lin(K.A), eF = lin(K.F); return 100 * eF / (eI + eA + eF) };
/* 한 분봉(1시간 또는 4시간)에서 "P2 확정 신호"를 봉마다 계산하는 틀. m = 지그재그 ATR 배수 */
const sigEngine = (c, m, set) => { const cl = c.map(b => b.close), atr = sma(trueRange(c), 14), vol = c.map(b => b.volume), av500 = sma(vol, 500), av50 = sma(vol, 50), rsi = rsiCalc(cl, 14);
  const e12 = ema(cl, 12), e26 = ema(cl, 26), mac = cl.map((_, i) => e12[i] == null || e26[i] == null ? null : e12[i] - e26[i]), sg = ema(mac, 9), mh = mac.map((x, i) => x == null || sg[i] == null ? null : x - sg[i]);
  const zA = zigzag(c, atr, m), zM = zigzag(c, atr, m * 2.5);
  return { atr, zA, step(i){ const nA = zA.step(i); zM.step(i); const ps = zA.ps; if(!(nA && ps.length >= 4)) return null;
      const qm = ps[ps.length - 4], q0 = ps[ps.length - 3], q1 = ps[ps.length - 2], q2 = ps[ps.length - 1], s = q2.hi ? -1 : 1, leg1 = (q1.p - q0.p) * s; if(!(leg1 > 0)) return null;
      const r2 = (q1.p - q2.p) * s / leg1; if(!(r2 < 1)) return null; const atr1 = atr[q1.b], prevL = (q0.p - qm.p) * -s; let m1 = -1e10, vs = 0, vn = 0, na = false; for(let k = q0.b; k <= q1.b; k++){ if(mh[k] == null) na = true; else m1 = Math.max(m1, mh[k] * s); vs += vol[k]; vn++ }
      const avg = av500[q1.b] ?? av50[q1.b], v1 = vn && avg ? vs / vn / avg : null, mp = zM.ps, mDir = mp.length ? (mp[mp.length - 1].hi ? -1 : 1) : 0, dv = r => r == null ? null : s > 0 ? r : 100 - r;
      const pf = pFail(set, [r2, s === mDir ? 1 : 0, atr1 ? leg1 / atr1 : null, prevL > 0 ? leg1 / prevL : null, dv(rsi[q1.b]), dv(rsi[i]), atr1 && !na ? m1 / atr1 : null, v1]);
      return { i, pf, P0: q0.p, P1: q1.p, P2: q2.p, D: -s, atr: atr[i], C: c[i].close, r2, b0: q0.b, b1: q1.b, b2: q2.b } } } };
/* 4시간봉: 차트의 1시간봉을 네 개씩 묶어 만들고, 그보다 앞쪽은 따로 받아 둔 4시간봉으로 채워요 (스윙이 자리 잡을 만큼 과거가 필요해서) */
const H4 = {};
const h4hist = v => { const ep = v && v.sym && LC.EP[v.market]; if(!ep || !ep.rest) return null; if(v._win) return LC.IND.ewHist(v.market, v.sym, '4h', v, 1000);   /* 옛 구간만 띄운 차트 */ const k = v.market + '|' + v.sym, d = H4[k]; if(d) return d.rows || null; H4[k] = {};
  LC.getJSON(`${ep.rest}/klines?symbol=${v.sym}&interval=4h&limit=1500`).then(r => { H4[k] = { rows: r.map(x => ({ time: Math.floor(x[0] / 1000), open: +x[1], high: +x[2], low: +x[3], close: +x[4], volume: +x[5] })) }; if(!v.dead && v.updateInds) v.updateInds(true) }).catch(() => { H4[k] = { rows: [] } }); return null };
const build4h = (c, hist) => { const a = []; let g = null; for(const b of c){ const T = Math.floor(b.time / 14400) * 14400; if(!g || g.time !== T){ if(!g && b.time !== T) continue; g = { time: T, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume }; a.push(g) } else { g.high = Math.max(g.high, b.high); g.low = Math.min(g.low, b.low); g.close = b.close; g.volume += b.volume } }
  return hist && a.length ? [...hist.filter(x => x.time < a[0].time), ...a] : a };
const better = (a, b, d) => a == null ? b : b == null ? a : d > 0 ? Math.max(a, b) : Math.min(a, b);
const SH = { kind:'shapes', key:'_sh', color:GR, color2:RD };

/* ───────── ① 엘리어트 페이드 v2.2 ───────── */
function fade(c, p, st, v){
  const n = c.length, sig = new Array(n).fill(0); if(n < 3) return { x: [], _sh:{}, _sig: sig };
  if(c[1].time - c[0].time !== 3600) return { x: [], _sh:{ panel:[['엘리어트 페이드', '1시간봉 전용이에요', RD], ['할 일', '차트를 1시간(1H)으로 바꿔 주세요', WH]] }, _sig: sig };
  const th = +p.th, limK = +p.lim, wait = Math.round(+p.wait), f1 = +p.tp1 / 100, f2 = +p.tp2 / 100, f3 = Math.max(0, 1 - f1 - f2), useF = +p.filt !== 0, useA = +p.useA !== 0, useB = +p.useB !== 0, trail = +p.lastOpt !== 0, useHtf = +p.tpSrc !== 0, set = +p.coef !== 0 ? 1 : 0, trailK = +p.trailK;
  const E = sigEngine(c, 4, set), atr = E.atr, atrp = sma(c.map(b => (b.high - b.low) / b.close), 720).map(x => x == null ? null : x * 100);
  const B = btc('1h', v, c[0].time, c[n - 1].time), bR = i => { if(!B) return 0; const a = B.m.get(c[i].time), b = i >= 720 ? B.m.get(c[i - 720].time) : null; return a && b ? (a / b - 1) * 100 : 0 };
  /* 4시간봉 쪽 (B 신호와 4H 스윙 목표): 봉마다 "그 봉이 마감한 뒤의 상태"를 적어 두고, 1시간봉에서는 마감한 4시간봉 것만 써요 */
  const need4 = useB || useHtf, h4 = need4 ? build4h(c, h4hist(v)) : [], sig4 = [], piv4 = []; let E4 = null;
  if(need4 && h4.length){ E4 = sigEngine(h4, 3, set); let cur = null; for(let j = 0; j < h4.length; j++){ const s = E4.step(j); if(s) cur = s; sig4.push(cur); piv4.push(E4.zA.ps.length) } }
  let jp = 0, last4 = -1, prevB; const hPiv = () => last4 < 0 ? [] : E4.zA.ps.slice(Math.max(0, piv4[last4] - 8), piv4[last4]).map(x => x.p);
  const tpLv = (p0, p1, d, a) => { const lg = Math.abs(p1 - p0); let x2 = null, x3 = null; if(useHtf){ const cs = hPiv().filter(x => (x - p0) * d > 0.5 * a).map(x => x * d).sort((x, y) => x - y); if(cs.length) x2 = cs[0] * d; if(cs.length > 1) x3 = cs[1] * d }
    const t2 = x2 != null ? x2 : p0 + (+p.ext2) * lg * d, t3 = useHtf ? (x3 != null ? x3 : t2 + Math.max(+p.ext3 - +p.ext2, 0.1) * lg * d) : p0 + (+p.ext3) * lg * d; return [t2, t3] };
  const zL = zigzag(c, atr, 3); let lastSH = null, lastSL = null, bw = null;   /* 1시간봉 작은 스윙 (B 스프링 판정용) */
  let pend = null, pos = null; const trades = [], ev = {}, marks = [], texts = [];
  /* 수수료: 진입 금액 기준 왕복 %를 R로 바꿔 거래마다 빼요 (원본 전략의 수수료 0.05% × 2와 같은 크기) */
  const feeP = Math.max(0, +p.fee || 0);
  const closeTr = (i, why) => { const fr = feeP / 100 * pos.ent / pos.risk, net = pos.real - fr; trades.push({ ...pos, i1: i, why, fee: fr, net }); texts.push({ time: c[i].time, price: pos.dir > 0 ? c[i].high : c[i].low, text: rTxt(net), col: net >= 0 ? GR : RD, up: pos.dir > 0 }); pos = null };
  const part = (x, f) => { pos.real += f * (x - pos.ent) * pos.dir / pos.risk; pos.rem -= f };
  for(let i = 0; i < n; i++){ const b = c[i];
    /* 1) 걸어 둔 주문과 보유 포지션을 이 봉에서 처리 (같은 봉에 손절과 익절이 모두 닿으면 손절 먼저로 봐요) */
    if(pos && i >= pos.bar){ const d = pos.dir, adv = d > 0 ? b.low : b.high, fav = d > 0 ? b.high : b.low;
      if((adv - pos.cur) * d <= 0){ const x = d > 0 ? Math.min(b.open, pos.cur) : Math.max(b.open, pos.cur); part(x, pos.rem); closeTr(i, pos.stage === 0 ? '손절' : pos.stage === 1 ? '본절' : trail ? '추적 손절' : 'TP1 손절') }
      else { if(pos.stage === 0 && (fav - pos.t1) * d >= 0){ part(pos.t1, f1); pos.stage = 1; ev[i] = { up: d > 0, msg: `TP1 익절 · 손절을 ${px(pos.ent, v)} (본절)로 옮기세요` } }
        if(pos.stage === 1 && (fav - pos.t2) * d >= 0){ part(pos.t2, f2); pos.stage = 2; ev[i] = { up: d > 0, msg: `TP2 익절 · 손절을 ${px(pos.t1, v)} (TP1)로 옮기세요${trail ? ' · 이후 ATR 추적' : ''}` } }
        if(pos.stage === 2 && !trail && (fav - pos.t3) * d >= 0){ part(pos.t3, pos.rem); closeTr(i, 'TP3') } } }
    else if(pend){ const d = pend.dir, adv = d > 0 ? b.low : b.high, fav = d > 0 ? b.high : b.low, ent = d > 0 ? Math.min(b.open, pend.lim) : Math.max(b.open, pend.lim);
      if((adv - pend.lim) * d <= 0 && (ent - pend.P1) * d <= 0) pend = null;   /* 갭으로 손절 너머에서 열리면 체결로 보지 않아요 */
      else if((adv - pend.lim) * d <= 0){ pos = { ...pend, kind: 'A', ent, risk: Math.abs(pend.lim - pend.P1), cur: pend.P1, stage: 0, rem: 1, real: 0, bar: i, best: null }; pend = null; sig[i] = d;
        marks.push({ time: b.time, price: d > 0 ? b.low : b.high, d, text: d > 0 ? '롱' : '숏' });
        if((adv - pos.cur) * d <= 0){ part(pos.cur, pos.rem); closeTr(i, '손절') } }
      else if(i >= pend.exp || (fav - pend.P0) * d >= 0) pend = null }
    const flat = !pos;   /* 원본의 flat: 이 봉 계산을 시작할 때 포지션이 없는지 */
    /* 2) 스윙·4시간봉 상태 갱신 */
    const pSH = lastSH, pSL = lastSL; if(zL.step(i)){ const lp = zL.ps[zL.ps.length - 1]; if(lp.hi) lastSH = lp.p; else lastSL = lp.p }
    let newB = null; if(E4){ const T = Math.floor(b.time / 14400) * 14400; while(jp < h4.length && h4[jp].time < T) jp++; last4 = jp - 1; const s4 = last4 >= 0 ? sig4[last4] : null; if(prevB !== undefined && s4 && s4 !== prevB) newB = s4; prevB = s4 }
    /* 3) A: 새 P2 확정 → 조건이 맞으면 지정가 */
    const g = E.step(i);
    if(g && useA && g.pf >= th && flat && !pend && atr[i] != null && (!useF || (bR(i) * g.D > -(+p.btc) && atrp[i] != null && atrp[i] > +p.vol && g.r2 <= +p.r2))){ const D = g.D, C = g.C, P0 = g.P0, P1 = g.P1, lim = C - limK * atr[i] * D;
      if((C - P1) * D > 0 && (P0 - C) * D > 0 && (P1 - lim) * D < 0){ const [t2, t3] = tpLv(P0, P1, D, atr[i]);
        ev[i] = { up: D > 0, msg: `${D > 0 ? '롱' : '숏'} 지정가 ${px(lim, v)} · 손절 ${px(P1, v)} · TP1 ${px(P0, v)} · ${wait}시간 안에 체결 안 되면 취소` };
        /* 신호 봉이 이미 P0에 닿았으면 원본처럼 바로 취소 */
        if(!(((D > 0 ? b.high : b.low) - P0) * D >= 0) && wait > 0) pend = { dir: D, lim, exp: i + wait, P0, P1, P2: g.P2, b0: g.b0, b1: g.b1, b2: g.b2, t1: P0, t2, t3, sigBar: i, pf: g.pf, trailW: trailK * atr[i], max: Math.round(+p.maxA) } } }
    /* 4) B: 4시간봉 P2 확정 뒤, 1시간봉에서 스윕 → 스프링이 나오면 종가 진입 */
    if(useB && newB && newB.pf >= +p.thB) bw = { end: i + Math.round(+p.sprWin), d: newB.D, Q0: newB.P0, Q1: newB.P1, Q2: newB.P2, A4: newB.atr, inn: false, swOn: false, swUsed: false, swJ: null, swX: null };
    if(bw){ const d = bw.d, adv = d > 0 ? b.low : b.high, fav = d > 0 ? b.high : b.low; let stop = false;
      if(i >= bw.end || (adv - bw.Q1) * d <= 0) stop = true;
      if(!stop && !bw.inn){ if((fav - bw.Q0) * d > 0) stop = true; else if((adv - bw.Q2) * d <= 0) bw.inn = true }
      if(!stop && bw.inn){ const ref = d < 0 ? pSH : pSL;
        if(!bw.swUsed && ref != null && (ref - bw.Q2) * d <= 0 && (ref - bw.Q1) * d > 0 && (adv - ref) * d < 0 && (b.close - ref) * d > 0){ bw.swUsed = true; bw.swOn = true; bw.swJ = i; bw.swX = adv }
        else if(bw.swOn){ if((adv - bw.swX) * d < 0) bw.swX = adv; const hiRef = d > 0 ? pSH : pSL;
          if(i > bw.swJ && hiRef != null && (b.close - hiRef) * d > 0){ const stp = bw.swX - 0.1 * atr[i] * d, ok = (b.close - stp) * d > 0 && (bw.Q0 - b.close) * d > 0 && i > 0 && atrp[i - 1] != null && atrp[i - 1] <= +p.volMaxB;
            if(ok && flat && !pend){ const [t2, t3] = tpLv(bw.Q0, bw.Q1, d, bw.A4);
              pos = { kind: 'B', dir: d, ent: b.close, risk: Math.abs(b.close - stp), P0: bw.Q0, P1: stp, cur: stp, t1: bw.Q0, t2, t3, stage: 0, rem: 1, real: 0, bar: i + 1, sigBar: i, best: null, trailW: trailK * bw.A4, max: Math.round(+p.maxB) }; sig[i] = d;
              marks.push({ time: b.time, price: d > 0 ? b.low : b.high, d, text: d > 0 ? 'B 롱' : 'B 숏' }); ev[i] = { up: d > 0, msg: `B 스프링 ${d > 0 ? '롱' : '숏'} 종가 진입 ${px(b.close, v)} · 손절 ${px(stp, v)} · TP1 ${px(bw.Q0, v)}` } }
            stop = true }
          else if(i - bw.swJ > Math.round(+p.sprWait)) stop = true } }
      if(stop) bw = null }
    /* 5) 봉 마감: 손절 옮기기, ATR 추적, 시간 청산 */
    if(pos && i >= pos.bar){ const d = pos.dir; if(pos.stage >= 1) pos.cur = better(pos.cur, pos.ent, d); if(pos.stage >= 2) pos.cur = better(pos.cur, pos.t1, d);
      if(pos.stage >= 2 && trail){ pos.best = better(pos.best, d > 0 ? b.high : b.low, d); pos.cur = better(pos.cur, pos.best - pos.trailW * d, d) }
      if(i - pos.bar >= pos.max){ part(b.close, pos.rem); closeTr(i, '시간 청산') } } }
  /* 6) 화면: 지금 대기·보유 중인 것만 박스와 가격표로, 지난 거래는 화살표와 결과(R)로 */
  const act = pos || pend, R = R1(), boxes = [], lines = [], segs = [], last = n - 1, volOk = atrp[last] != null && atrp[last] > +p.vol, br = bR(last), panel = [];
  const done = trades.length, win = trades.filter(t => t.net > 0).length, sum = trades.reduce((a, t) => a + t.net, 0);
  if(act){ const d = act.dir, eP = pos ? pos.ent : pend.lim, sP = pos ? pos.cur : pend.P1, risk = pos ? pos.risk : Math.abs(eP - act.P1), stage = pos ? pos.stage : 0, remF = stage === 0 ? 1 : stage === 1 ? 1 - f1 : f3, per = x => (x - eP) * d / risk, t0 = c[pos ? Math.min(pos.bar, last) : pend.sigBar].time, far = trail && stage >= 2 ? act.t2 : act.t3;
    boxes.push({ t1: t0, t2: null, hi: Math.max(eP, far), lo: Math.min(eP, far), col: GR, a: .12 }, { t1: t0, t2: null, hi: Math.max(eP, sP), lo: Math.min(eP, sP), col: (sP - eP) * d > 0 ? '#26a69a' : RD, a: .16 });
    /* 본절로 올린 뒤에는 진입가와 손절이 같은 줄이라 글자를 하나만 써요 */
    lines.push({ t1: t0, t2: null, p: eP, col: OR, w: 2.2, label: sP === eP ? '' : `${d > 0 ? '▲ 롱' : '▼ 숏'} ${pos ? '진입' : '대기'} ${px(eP, v)}` }, { t1: t0, t2: null, p: sP, col: RD, w: 2.2, label: `${stage === 0 ? '손절' : (sP - eP) * d > 0 ? (trail && stage >= 2 ? '추적 손절' : '손절 (이익 확정)') : '손절 = 진입가 (본절)'} ${px(sP, v)}  ${amt(per(sP) * remF, R)}` });
    if(stage < 1) lines.push({ t1: t0, t2: null, p: act.t1, col: GR, w: 2.2, label: `TP1 ${Math.round(f1 * 100)}% 익절 ${px(act.t1, v)}  ${amt(per(act.t1) * f1, R)}` });
    if(stage < 2) lines.push({ t1: t0, t2: null, p: act.t2, col: GR, w: 1.6, label: `TP2 ${Math.round(f2 * 100)}% 익절 ${px(act.t2, v)}  ${amt(per(act.t2) * f2, R)}` });
    if(!(trail && stage >= 2)) lines.push({ t1: t0, t2: null, p: act.t3, col: GR, w: 1.6, a: trail ? .45 : .85, label: trail ? `TP3 (참고) ${px(act.t3, v)}` : `TP3 나머지 ${Math.round(f3 * 100)}% ${px(act.t3, v)}  ${amt(per(act.t3) * f3, R)}` });
    if(act.b0 != null){ segs.push({ t1: c[act.b0].time, p1: act.P0, t2: c[act.b1].time, p2: act.P1, col: GY, w: 2 }, { t1: c[act.b1].time, p1: act.P1, t2: c[act.b2].time, p2: act.P2, col: GY, w: 2 });
      [['P0', act.b0, act.P0, d > 0], ['P1', act.b1, act.P1, d < 0], ['P2', act.b2, act.P2, d > 0]].forEach(([t, bi, pr, up]) => texts.push({ time: c[bi].time, price: pr, text: t, col: WH, up, bg: 'rgba(90,98,115,.9)' })) }
    const dirT = (act.kind === 'B' ? 'B ' : '') + (d > 0 ? '롱' : '숏'), todo = pos ? (stage === 0 ? `${dirT} 보유 중 · 손절·TP 주문 유지` : stage === 1 ? `TP1 익절 완료 · 손절을 ${px(sP, v)} (본절)로` : `TP2 익절 완료 · 손절을 ${px(sP, v)}${trail ? '로 따라가며 보유' : ' (TP1)로'}`) : `${dirT} 지정가 ${px(eP, v)}에 주문 걸기`;
    panel.push(['지금 할 일', todo, pos ? '#ffd54f' : OR], ['진입가', px(eP, v), OR], ['손절', `${px(sP, v)}  (${amt(per(sP) * remF, R)})`, RD], [`TP1 ${Math.round(f1 * 100)}%`, stage >= 1 ? '완료' : `${px(act.t1, v)}  (${amt(per(act.t1) * f1, R)})`, GR], [`TP2 ${Math.round(f2 * 100)}%`, stage >= 2 ? '완료' : `${px(act.t2, v)}  (${amt(per(act.t2) * f2, R)})`, GR],
      [trail ? `나머지 ${Math.round(f3 * 100)}%` : `TP3 ${Math.round(f3 * 100)}%`, trail ? `TP2 뒤 ATR×${trailK} 추적` : `${px(act.t3, v)}  (${amt(per(act.t3) * f3, R)})`, GR]);
    if(R) panel.push(['주문 수량', `${(R / risk).toPrecision(4)} 개  (위험 $${R.toFixed(2)})`, WH]) }
  else panel.push(['지금 할 일', useF && !volOk ? '진입 금지 · 코인이 너무 조용해요' : '할 일 없음 · 신호 대기', GY]);
  const why = !volOk ? ` (변동성 ${atrp[last] == null ? '봉 부족' : atrp[last].toFixed(2) + '%'})` : ` (BTC 30일 ${br.toFixed(1)}%)`, lOk = !useF || (br > -(+p.btc) && volOk), sOk = !useF || (br < +p.btc && volOk);
  if(useA) panel.push(['롱 신호', lOk ? '받음' : '안 받음' + why, lOk ? GR : RD], ['숏 신호', sOk ? '받음' : '안 받음' + why, sOk ? GR : RD]);
  if(useB) panel.push(['B 스프링', bw ? `${bw.d > 0 ? '롱' : '숏'} 감시 중 · ${!bw.inn ? 'P2 자리로 되돌아오길 기다림' : !bw.swOn ? '스윕 기다림' : '스프링(반대편 돌파 마감) 기다림'}` : '4시간봉 신호 기다림', bw ? '#ffd54f' : GY]);
  if(useHtf || trail) panel.push(['기준', `TP2·3 = ${useHtf ? '4H 스윙' : '파동 확장'} · 나머지 = ${trail ? 'ATR 추적' : 'TP3 익절'}`, AQ]);
  panel.push([`불러온 ${n.toLocaleString('en-US')}봉 기준`, done ? `${done}거래 · 이긴 거래 ${win} · 합계 ${rTxt(sum)}${feeP ? ' (수수료 뺌)' : ''}` : n < 760 ? '봉이 모자라요. 위의 "과거 더 보기"를 눌러 주세요' : '끝난 거래 없음', GY]);
  if(!R) panel.push(['금액으로 보기', 'Ctrl+K → 위험 설정에 계좌를 넣어요', GY]);
  if(+p.mini) panel.length = 1;
  const e = ev[n - 2], cl = c[last].close;
  /* 스캐너가 읽는 요약: 지금 대기·보유 중인 것과, 롱·숏을 받을 수 있는 상황인지 */
  const _st = { act: act ? { hold: !!pos, kind: act.kind || 'A', dir: act.dir, eP: pos ? pos.ent : pend.lim, sP: pos ? pos.cur : pend.P1, t1: act.t1, t2: act.t2, t3: act.t3, stage: pos ? pos.stage : 0, id: c[pos ? pos.sigBar ?? pos.bar : pend.sigBar].time,
      left: pend ? pend.exp - last : null, bars: pos ? last - pos.bar : 0, pnl: pos ? pos.real + pos.rem * (cl - pos.ent) * pos.dir / pos.risk : null, risk: pos ? pos.risk : Math.abs(pend.lim - pend.P1) } : null, lOk, sOk, volOk, bL: br > -(+p.btc), bS: br < +p.btc, br, atrp: atrp[last], close: cl, done, win, sum, watchB: !!bw };
  return { x: [], _sh:{ boxes, lines, segs, marks: marks.slice(-60), texts: texts.slice(-70), panel }, _sig: sig, _ev: e ? { t: c[n - 2].time, ...e } : null, _trades: trades, _st,
    /* id = 스캐너가 이 거래를 부르는 시각(지정가를 건 신호 봉). t0은 체결된 봉 */
    _hist: () => trades.map(x => ({ t0: c[x.bar].time, id: c[x.sigBar ?? x.bar].time, t: c[x.i1].time, d: x.dir, e: x.ent, rk: x.risk, g: x.real, tp: x.t1, nm: x.kind === 'B' ? 'B' : '' })),
    _open: () => { if(!pos) return []; const step = c[1].time - c[0].time, t0 = pos.bar < n ? c[pos.bar].time : c[n - 1].time + step, s = pos.stage, tp = [pos.t1, pos.t2, trail ? null : pos.t3][s] ?? null;
      return [{ t0, id: c[pos.sigBar ?? pos.bar].time, d: pos.dir, e: pos.ent, rk: pos.risk, sl: pos.cur, tp, f: s === 0 ? f1 : s === 1 ? f2 : pos.rem, ns: s === 0 ? pos.ent : s === 1 ? pos.t1 : null, st: s, rem: pos.rem, got: pos.real, end: t0 + (pos.max + 1) * step, nm: pos.kind === 'B' ? 'B' : '' }] } };
}

/* ───────── ② 추세 돌파 v5 · 매매 관리 (상승장 롱 + 큰 하락장 숏) ─────────
   상승장(BTC가 100일 평균 위): A급 ★(손절 폭 8% 미만)은 비트코인이 최근 20봉 고점 위로 마감한 날이 신호예요 (그 코인이 고점을 넘었는지는 안 봐요). B급(8~12%)은 그 코인이 자기 20봉 고점 위로 마감한 날. 둘 다 다음 봉 시가에 롱.
   큰 하락장(BTC가 100일 평균 아래이면서 365일 전보다도 낮음): 종가가 20봉 저점 아래로 마감하면 다음 봉 시가 숏 (시험 단계). 손절 폭이 20% 이상이면 건너뛰어요.
   손절 2×ATR, 1차 익절 롱 5R · 숏 3R. 종가가 반대쪽 10봉 저점(A급 롱만 15봉) · 고점을 넘으면 청산하고, 숏은 큰 하락장이 끝나도 정리해요. 롱과 숏은 서로 따로 세요.
   2026-12-26판: A급을 비트코인 돌파일에 담기, 넓은 숏 건너뛰기, 자리가 없어 못 담은 신호는 잊고 다음 신호 때 다시 보기, 눌림 계획은 기본으로 끔.
   2026-12-25판: 담는 크기는 돌파 탭의 계좌와 위험 단계로 정해요 (담은 날의 크기를 끝날 때까지). 손익에서 빼는 수수료는 산 금액과 판 금액마다 절반씩.
   어느 코인이 자리(최대 5개, 그중 B급 2개)를 얻는지는 돌파 탭(js/tbscan.js)이 정해요. 그 탭을 한 번 열어 두었으면 차트도 매매 시작일부터는 자리를 얻은 거래만 따라가요 */
/* 수수료까지 뺀 손익 (R). d 방향, left 남은 물량(끝난 거래는 0), got 이미 챙긴 R, now 지금 가격, fee 왕복 수수료 % */
const netR = LC.IND.netR = (d, e, rk, left, got, now, fee) => got + left * d * (now - e) / rk - fee / 200 * ((2 - left) * e + d * got * rk) / rk;
/* i번째 봉에 담은(null이면 지금 담는) B급 하나에 거는 위험 { pct 계좌의 %, usd 금액 }. 돌파 탭이 아직 없으면 원본의 첫 단계 */
const unitAt = t0 => LC.tbScan ? LC.tbScan.unit(t0) : { pct: .25, usd: null };
const SHC = '#e040fb', DAY = 86400, nm1 = x => String(Math.round(x * 100) / 100), ST_NOTE = '검증 평균 +0.2~0.3R. 큰 하락장이 몇 번뿐이라 아직 시험 단계예요';
const gradeOf = w => w < 8 ? 'A급 ★ (검증 평균 약 +2.3R)' : w < 12 ? 'B급 (검증 평균 +0.1~0.4R)' : 'C급 넓음 (2022년 이후 평균 마이너스, 건너뛰기 권장)';

/* 날마다 정해지는 것: 돌파선 · 청산선 · 손절 폭 · 장세, 그리고 그 봉의 마감이 신호인지 (long · short. 이미 들고 있는지는 보지 않아요). 들어간 뒤는 아래 tbRide가 맡고, 돌파 탭도 이 둘을 써요.
   H · LN 최근 n봉 고점 · 저점(돌파선), L · LA B급 · A급 롱의 청산선, HX 숏의 청산선, w 손절 폭(ATR 2배 ÷ 종가, %), rel 30일 수익률이 BTC보다 얼마나 앞섰는지(%p), mk BTC { ma 평균선과의 거리 %, old 1년 전과의 거리 % }, btc { c 종가, h 최근 고점 } */
function tbDays(c, p, v){
  const n = c.length, X = Math.round(+p.x), P = { N: Math.round(+p.n), X, XA: Math.max(2, Math.round(+p.xA || X)), K: +p.atrK, maN: Math.round(+p.maN), momN: Math.max(30, Math.round(+p.momN || 365)), reg: +p.reg !== 0, useS: +p.useShort !== 0, aBtc: +p.aBtc !== 0,
    maxW: p.maxW == null ? 12 : +p.maxW, maxWs: p.maxWs == null ? 20 : +p.maxWs, relMax: Math.max(0, +p.relMax || 0), tp1R: +p.tp1r, tp1S: +p.tp1Rs || 0, tp1P: +p.tp1p / 100, tp2R: +p.tp2r, tp2P: (+p.tp2p || 0) / 100, be: +p.be !== 0, mv2: +p.mv2 > 0, mulA: +p.mulA > 0 ? +p.mulA : 1, mulS: +p.mulS > 0 ? +p.mulS : 1, fee: Math.max(0, +p.fee || 0) };
  const a = sma(trueRange(c), 20), roll = (k, f, up) => c.map((_, i) => { if(i < k) return null; let m = up ? -Infinity : Infinity; for(let j = i - k; j < i; j++) m = up ? Math.max(m, c[j][f]) : Math.min(m, c[j][f]); return m });
  /* 비트코인 일봉으로 정하는 것: 평균선 위아래와 1년 전 가격, 30일 수익률, 최근 n봉 고점 (원본 request.security "D"와 같게, 같은 날 일봉끼리) */
  const B = btc('1d', v, c[0].time - (Math.max(P.maN, P.momN) + 3) * DAY, c[n - 1].time), MK = {}, R30 = {}, BH = {};
  if(B){ const R = B.rows; let s = 0; R.forEach(([t, x], i) => { const d = Math.floor(t / DAY); s += x; if(i >= P.maN) s -= R[i - P.maN][1]; if(i >= P.maN - 1) MK[d] = { ma: (x * P.maN / s - 1) * 100, up: x > s / P.maN, old: i >= P.momN ? (x / R[i - P.momN][1] - 1) * 100 : null }; if(i >= 30) R30[d] = x / R[i - 30][1] - 1;
      if(i >= P.N){ let h = -Infinity; for(let j = i - P.N; j < i; j++) h = Math.max(h, R[j][2]); BH[d] = { c: x, h } } }) }
  /* 봉의 날짜 번호. 새 날이 막 시작돼서 비트코인의 오늘 봉이 아직 없으면 장세는 어제 것으로 봐요 (그 몇십 초 동안 장세를 모른다고 하지 않게). 돌파했는지는 그날 봉이 있어야 알아요 */
  const day = i => Math.floor(c[i].time / DAY), dk = i => { const d = day(i); return i === n - 1 && !(d in MK) ? d - 1 : d }, mk = i => i < 0 ? null : MK[dk(i)] || null, btcAt = i => BH[day(i)] || null;
  const w = i => a[i] != null ? 2 * a[i] / c[i].close * 100 : NaN, rel = i => { if(i < 30) return null; const r = R30[dk(i)]; return r == null ? null : (c[i].close / c[i - 30].close - 1 - r) * 100 };
  /* 롱을 봐도 되는 장세인지 (비트코인 자료가 없으면 봐요), 큰 하락장인지 (자료가 모자라면 null: 숏을 시작하지도, 억지로 정리하지도 않아요) */
  const okL = i => { const m = P.reg ? mk(i) : null; return m ? m.up : true }, bear = i => { const m = mk(i); return !m ? null : m.up ? false : m.old == null ? null : m.old < 0 };
  const okW = i => { const r = P.relMax > 0 ? rel(i) : null; return (P.maxW <= 0 || w(i) < P.maxW) && (r == null || r < P.relMax) }, okWs = i => P.maxWs <= 0 || w(i) < P.maxWs, isA = i => P.aBtc && w(i) < 8;
  const W = { c, n, P, a, H: roll(P.N, 'high', true), LN: roll(P.N, 'low', false), L: roll(P.X, 'low', false), LA: roll(P.XA, 'low', false), HX: roll(P.X, 'high', true), w, rel, mk, bear, okL, okW, okWs, isA, btc: btcAt };
  W.up = i => W.H[i] != null && c[i].close > W.H[i]; W.dn = i => W.LN[i] != null && c[i].close < W.LN[i];
  W.long = i => { if(a[i] == null || !okL(i) || !okW(i)) return false; if(!isA(i)) return W.up(i); const b = btcAt(i); return !!b && b.c > b.h };
  W.short = i => P.useS && bear(i) === true && a[i] != null && W.dn(i) && okWs(i);
  W.mode = i => { const m = mk(i); return !m ? null : m.up ? 1 : bear(i) ? -1 : 0 };
  return W }

/* i0번째 봉 시가에 들어간 거래 하나를 끝날 때까지 (아직 들고 있으면 마지막 봉까지, i1 = null). 신호는 그 앞 봉이고, 들어간 뒤는 그 코인의 봉과 장세만으로 정해져요.
   kind 끝난 이유: 1 손절선 · 2 청산선 · 3 익절로 전량 · 4 큰 하락장 끝(숏). x 끝난 가격, sp 지금 손절선, tk 닿은 익절 수, stp 일부 익절한 봉마다 [봉, 챙긴 R, 남은 물량] */
function tbRide(W, dir, i0){
  const { c, n, a, P } = W, s = i0 - 1, up = dir > 0; if(!(s >= 0) || i0 >= n || a[s] == null) return null;
  const e = c[i0].open, rk = P.K * a[s], w = W.w(s), q = { dir, i0, i1: null, e, rk, w, x: null, sp: e - dir * rk, rem: 1, real: 0, tk: 0, kind: 0, net: null, stp: [] };
  const t1 = up ? e + P.tp1R * rk : P.tp1S > 0 ? e - P.tp1S * rk : null, t2 = up ? e + P.tp2R * rk : null, good = up ? Math.max : Math.min, bad = up ? Math.min : Math.max, hit = (b, t) => t != null && (up ? b.high >= t : b.low <= t);
  const take = (i, t, part, k) => { const g = good(t, c[i].open), f = Math.min(part, q.rem); q.real += f * dir * (g - e) / rk; q.rem -= f; q.tk = k; q.stp.push([i, q.real, q.rem]) };
  for(let i = i0; i < n; i++){ const b = c[i];
    if(up ? b.low <= q.sp : b.high >= q.sp){ q.kind = 1; q.x = bad(q.sp, b.open) }
    else { if(q.tk === 0 && hit(b, t1)){ take(i, t1, P.tp1P, 1); if(P.be) q.sp = good(q.sp, e) }
      if(q.tk === 1 && hit(b, t2)){ take(i, t2, P.tp2P, 2); if(P.mv2) q.sp = good(q.sp, t1) }
      const xl = (up ? w < 8 ? W.LA : W.L : W.HX)[i]; q.kind = q.rem <= .0001 ? 3 : xl != null && (up ? b.close < xl : b.close > xl) ? 2 : !up && W.bear(i) === false ? 4 : 0; if(q.kind) q.x = b.close }
    if(q.kind){ q.i1 = i; q.real += q.rem * dir * (q.x - e) / rk; q.net = netR(dir, e, rk, 0, q.real, 0, P.fee); break } }
  return q }

/* 신호를 따라가며 한 방향의 거래를 늘어놓아요: S 신호가 난 봉, T 거래, Z 잊은 거래 [거래, 잊은 봉].
   K = 돌파 탭이 정한 내 자리 { from 매매 시작일, has(방향, 들어간 날), own ★로 표시한 거래 { d, t 들어간 날 } }, 없으면 모든 신호를 따라가요.
   시작일 하루 전부터는 자리를 얻은 것만 따라가요: 그때까지 들고 있던 것도, 자리를 못 얻은 신호도 잊고 다음 신호를 다시 봐요 (원본과 같게). ★로 표시한 거래는 언제 들어갔든 끝까지 따라가고, 그것과 겹치는 다른 거래는 세지 않아요 */
function tbWalk(W, dir, K){
  const { c, n } = W, sg = dir > 0 ? W.long : W.short, S = [], T = [], Z = [], k0 = K ? c.findIndex(b => b.time + DAY >= K.from) : -1, cut = k0 < 0 ? n : k0, own = K && K.own && K.own.d === dir ? c.findIndex(b => b.time === K.own.t) : -1;
  for(let i = 0; i < n; ){ const j = i + 1, me = j === own; if(!me && !sg(i)){ i = j; continue }
    S.push(i); const q = me || j < cut || (j < n && K.has(dir, c[j].time)) ? tbRide(W, dir, j) : null, end = q && q.i1 != null ? q.i1 : n;
    if(!q || (j < own && end >= own - 1)) i = j; else if(!me && j < cut && cut < n && end >= cut){ Z.push([q, cut]); i = cut } else { T.push(q); i = end + 1 } }
  return { S, T, Z } }
LC.IND.TB = { days: tbDays, ride: tbRide, walk: tbWalk };

/* st.one = { d 방향, t 들어간 날 }이면 그 거래 하나만 따라가요 ("내가 든 것"으로 표시한 거래. 규칙이 바뀌어 지금은 신호가 아닌 날에 들어갔어도 끝까지 봐요) */
function trend(c, p, st, v){
  const n = c.length, sig = new Array(n).fill(0); if(n < 3) return { h: [], l: [], _sh:{}, _sig: sig }; const int = c[1].time - c[0].time;
  /* 일봉 전용 (손절 폭 등급을 일봉으로만 검증해서 원본이 12시간봉을 뺐어요) */
  if(int !== DAY) return trendDay(c, p, v, int) || { h: [], l: [], _sh:{ panel:[['추세 돌파', '일봉 전용이에요 (손절 폭 등급을 일봉으로만 검증)', RD], ['할 일', '차트를 일봉(1D)으로 바꿔 주세요', WH]] }, _sig: sig, _day: null };
  const W = tbDays(c, p, v), { P, a, H, LN, L, LA, HX } = W, { N, maN, momN, useS, maxW, relMax, mulA, mulS } = P, last = n - 1, one = st && st.one, desk = v && v.sym && v.market === 'futures' && LC.tbScan && LC.tbScan.follow ? LC.tbScan : null, K = desk && !one ? desk.follow(v.sym) : null;
  const only = d => { const q = one.d === d ? tbRide(W, d, c.findIndex(b => b.time === one.t)) : null; return { S: [], T: q ? [q] : [], Z: [] } };
  /* 봉마다의 상태: s 0 없음 · 1 오늘 신호 · 2 보유, at 그 봉에 들고 있던(끝난 봉까지) 거래, no 그 봉부터 잊은 거래 */
  const lay = R => { const s = new Array(n).fill(0), at = new Array(n).fill(null), no = new Array(n).fill(null); R.S.forEach(i => s[i] = 1); R.T.forEach(q => { const z = q.i1 == null ? n : q.i1; for(let i = q.i0; i < z; i++){ s[i] = 2; at[i] = q } if(z < n) at[z] = q }); R.Z.forEach(([q, k]) => { for(let i = q.i0; i < k; i++){ s[i] = 2; at[i] = q } no[k] = q }); return { s, at, no } };
  const Lo = lay(one ? only(1) : tbWalk(W, 1, K)), Sh = lay(one ? only(-1) : tbWalk(W, -1, K));
  /* 신호였지만 내 자리에 담지 않은 것 (매매 시작일부터) */
  const lost = (X, i) => i < last && !(X.at[i + 1] && X.at[i + 1].i0 === i + 1), LOST = '내 자리에 담지 않은 신호예요 (자리가 찼거나 뺀 코인). 잊고 다음 신호를 기다려요';
  const EX = new Array(n).fill(null), sMode = new Array(n).fill(false), trades = [], marks = [], texts = [], segs = [], ev = {}, pbBoxes = [], pbLines = [], say = (i, up, msg) => { ev[i] = ev[i] ? { up: ev[i].up, msg: ev[i].msg + ' / ' + msg } : { up, msg } };
  const showPb = +p.pb !== 0, pbK = +p.pbK || 1, pbDays = Math.max(1, Math.round(+p.pbDays || 7)), pbTpR = +p.pbTpR || 3, YL = '#ffd54f', showWide = +p.showWide !== 0, pct0 = x => Math.round(x * 100), feeT = P.fee ? ' (수수료 뺌)' : ''; let pbE = null, pbS = null, pbT = null, pbBar = -1, pbFilled = false, pbDone = false, wideAt = -9;
  const relT = i => { const r = W.rel(i); return r == null ? '' : `최근 30일 수익률이 BTC보다 ${r >= 0 ? '+' : '−'}${Math.abs(r).toFixed(1)}%p${r >= 10 ? ' (과열: 검증에서 이런 신호는 평균 0 이하)' : ''}` };
  for(let i = 0; i < n; i++){ const b = c[i], q = Lo.at[i], z = Sh.at[i], w = W.w(i), txt = (price, text, col, up, tip) => texts.push({ time: b.time, price, text, col, up, ...(tip ? { tip } : {}) }), bear = useS && W.bear(i) === true;
    [Lo.no[i], Sh.no[i]].forEach(x => { if(x) txt(x.dir > 0 ? b.high : b.low, '시작일부터 새로 셈', GY, x.dir > 0, '매매 시작일 전에 들어간 거래라 여기서 그만 따라가요 (돌파 탭의 자리와 같게)') });
    if(q){ if(q.i0 === i){ sig[i - 1] = 1; marks.push({ time: b.time, price: b.low, d: 1, text: '롱 진입' }) }
      q.stp.forEach(([k], j) => { if(k !== i) return; if(j === 0){ ev[i] = { up: true, msg: `1차 익절 ${pct0(P.tp1P)}%${P.be ? ' · 손절을 본절로' : ''}` }; return txt(b.high, '1차 익절', AQ, true) }
        say(i, true, `2차 목표 도달${P.tp2P > 0 ? ` · ${pct0(P.tp2P)}% 익절` : ''}${P.mv2 ? ' · 손절을 1차 익절가로' : ''}`); txt(b.high, P.tp2P > 0 ? '2차 익절' : '2차 목표', AQ, true) });
      if(q.i1 === i){ const k = q.kind, g = q.net >= 0; trades.push(q); ev[i] = { up: false, msg: `${k === 1 ? (g ? '본절·이익 보전 정리' : '손절') : k === 3 ? '익절로 전량 정리' : '추세 끝 청산'} · 보유 ${i - q.i0 + 1}봉${q.tk ? ` · 중간 익절 ${q.tk}회` : ''} · 최종 ${rTxt(q.net)}${feeT}` };
        txt(b.high, `${k === 1 ? (g ? '정리' : '손절') : k === 3 ? '익절' : '청산'} ${rTxt(q.net)}`, g ? GR : RD, true); segs.push({ t1: c[q.i0].time, p1: q.e, t2: b.time, p2: q.e, col: WH, w: 1, a: .6 }) } }
    else if(Lo.s[i] === 1){ const rk = P.K * a[i], rl = relT(i), wide = w >= 12, no = lost(Lo, i);
      txt(b.high, w < 8 ? '롱 신호 ★' : wide ? '롱 신호 (폭 넓음)' : '롱 신호', wide || no ? GY : GR, true, `${no ? LOST + '\n' : ''}${W.isA(i) ? `비트코인이 최근 ${N}봉 고점 위로 마감한 날, 손절 폭이 좁은 코인${W.up(i) ? ' (이 코인도 자기 고점을 넘음)' : ''}` : `종가가 최근 ${N}봉 고점 위로 마감`}\n손절 폭 ${w.toFixed(1)}% = ${gradeOf(w)}${w < 8 && mulA !== 1 ? `\nA급이라 기본 위험의 ${nm1(mulA)}배` : ''}${rl ? '\n' + rl : ''}`);
      ev[i] = { up: true, msg: no ? `롱 신호${w < 8 ? ' ★' : ''} · 내 자리가 없어 담지 않아요` : `롱 신호${w < 8 ? ' ★' : ''} · 다음 봉 시가에 매수 · 예상 손절 ${px(b.close - rk, v)} (−${w.toFixed(1)}%) · 손절 폭 ${gradeOf(w)}` };
      if(showPb && W.up(i)){ pbE = H[i]; pbS = pbE - pbK * a[i]; pbT = pbE + pbTpR * (pbE - pbS); pbBar = i; pbFilled = false; pbDone = false; const t1 = b.time + int, t2 = b.time + int * pbDays;
        pbBoxes.push({ t1, t2, hi: pbE, lo: pbS, col: RD, a: .16 }, { t1, t2, hi: pbT, lo: pbE, col: GR, a: .1 }); pbLines.push({ t1, t2, p: pbE, col: YL, w: 1.6, dash: 1, label: `눌림 계획 ${px(pbE, v)}` }) } }
    if(z){ if(z.i0 === i){ if(!sig[i - 1]) sig[i - 1] = -1; marks.push({ time: b.time, price: b.high, d: -1, text: '숏 진입' }) }
      if(z.stp.some(([k]) => k === i)){ say(i, false, `숏 1차 익절 ${pct0(P.tp1P)}%${P.be ? ' · 손절을 본절로' : ''}`); txt(b.low, '숏 1차 익절', AQ, false) }
      if(z.i1 === i){ const k = z.kind, g = z.net >= 0, nmK = k === 1 ? (g || z.tk ? '본절·이익 보전 정리' : '손절') : k === 3 ? '익절로 전량 정리' : k === 4 ? '장세가 바뀌어 정리' : '추세 끝 청산'; trades.push(z);
        say(i, true, `숏 ${nmK} · 보유 ${i - z.i0 + 1}봉${z.tk ? ' · 중간 익절 1회' : ''} · 최종 ${rTxt(z.net)}${feeT}`);
        txt(b.low, `${k === 1 && !g && !z.tk ? '숏 손절' : '숏 정리'} ${rTxt(z.net)}`, g ? GR : RD, false, k === 4 ? '큰 하락장이 끝나서 그날 종가에 정리 (롱 자리 비우기)' : `숏 ${nmK}`); segs.push({ t1: c[z.i0].time, p1: z.e, t2: b.time, p2: z.e, col: SHC, w: 1, a: .6 }) } }
    else if(Sh.s[i] === 1){ const rk = P.K * a[i], no = lost(Sh, i); txt(b.low, '숏 신호', no ? GY : SHC, false, `${no ? LOST + '\n' : ''}손절 폭 ${w.toFixed(1)}%\n시험 단계 · 위험은 기본의 ${nm1(mulS)}배\n${ST_NOTE}. 2022~2023년과 2026년의 큰 하락장에서 벌었고 2025년에는 손실이었어요`);
      say(i, false, no ? '숏 신호 (시험 단계) · 내 자리가 없어 담지 않아요' : `숏 신호 (시험 단계) · 다음 봉 시가에 숏 · 예상 손절 ${px(b.close + rk, v)} (+${(rk / b.close * 100).toFixed(1)}%) · 위험은 기본의 ${nm1(mulS)}배`) }
    /* 돌파는 나왔지만 손절 폭이 넓어서 건너뛴 날 (이어진 날은 첫날만) */
    const flat = X => X.s[i] === 0 && (!i || X.s[i - 1] === 0), wL = maxW > 0 && w >= maxW && W.okL(i) && W.up(i) && flat(Lo), wS = P.maxWs > 0 && w >= P.maxWs && bear && W.dn(i) && flat(Sh);
    if(wL || wS){ if(showWide && wideAt !== i - 1) txt(b.high, '넓음', GY, true, `${wL ? `${N}일 고점 돌파가` : `${N}일 저점 이탈이`} 나왔지만 손절 폭이 ${w.toFixed(1)}% 로 넓어서 건너뜀 (기준 ${wL ? maxW : P.maxWs}%)\n검증에서 폭이 넓은 신호는 평균이 마이너스였음\n폭이 좁아진 상태에서 다시 나오면 신호가 됨`); wideAt = i }
    sMode[i] = Sh.s[i] !== 0 || !!z || (Lo.s[i] === 0 && !q && bear); EX[i] = (q ? q.w : w) < 8 ? LA[i] : L[i];
    /* 눌림 진입 계획 추적 (선택): 돌파선까지 다시 내려오면 체결, 그 뒤 손절·목표 중 먼저 닿는 쪽 */
    if(showPb && pbBar >= 0 && i > pbBar){ if(!pbFilled && i <= pbBar + pbDays && b.low <= pbE){ pbFilled = true; txt(b.low, '눌림 체결', YL, false) }
      if(pbFilled && !pbDone){ if(b.low <= pbS){ pbDone = true; txt(b.low, '눌림 손절 −1R', RD, false) } else if(b.high >= pbT){ pbDone = true; txt(b.high, `눌림 목표 +${pbTpR}R`, AQ, true) } } } }
  const b = c[last], q = Lo.s[last] === 2 ? Lo.at[last] : null, z = Sh.s[last] === 2 ? Sh.at[last] : null, sgL = Lo.s[last] === 1, sgS = Sh.s[last] === 1, wN = W.w(last), rkN = a[last] == null ? null : P.K * a[last], lines = [], boxes = [], panel = [], M0 = W.mk(last), mode = W.mode(last), mk = W.okL(last), bc = W.btc(last);
  const U = unitAt(), of = (x, m) => { const u = (x ? unitAt(c[x.i0].time) : U).usd; return u ? u * m : null }, RL = of(q, (q ? q.w : wN) < 8 ? mulA : 1), RS = of(z, mulS), t1P = pct0(P.tp1P), pp = x => (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(1) + '%';
  /* 숏 화면인 봉에서는 롱 선을, 롱 화면인 봉에서는 숏 선을 숨겨요. 값을 비우면 차트가 앞뒤를 사선으로 이어 버려서, 투명한 점으로 이어 둬요 (off = 이름 줄에도 안 보여요) */
  const pick = (arr, s) => { const o = []; for(let i = 0; i < n; i++) if(arr[i] != null) o.push(sMode[i] === s ? { time: c[i].time, value: arr[i] } : { time: c[i].time, value: arr[i], color: 'rgba(0,0,0,0)', off: 1 }); return o };
  /* 자리: 돌파 탭이 34개 코인을 확인해 두었으면, 이 신호나 보유가 내 자리(최대 5개, 그중 B급 2개, 시작일부터)인지. 모르면 null이라 규칙만 말해요 */
  const seat = desk && !one ? desk.seatOf(v.sym, z || sgS ? -1 : 1, b.time, z ? c[z.i0].time : q && !sgS ? c[q.i0].time : null) : null, off = !!seat && !seat.ok, LATE = '손절과 1차 익절 주문을 같이 걸어요. 늦었어도 밤 12시 전이면 괜찮아요';
  const box = (x, now) => { const t0 = c[x.i0].time; boxes.push({ t1: t0, t2: null, hi: Math.max(x.e, b.close), lo: Math.min(x.e, b.close), col: now >= 0 ? GR : RD, a: .1 }); return t0 };
  if(q){ const now = netR(1, q.e, q.rk, q.rem, q.real, b.close, P.fee), t0 = box(q, now), g1 = q.e + P.tp1R * q.rk, g2 = q.e + P.tp2R * q.rk;
    lines.push({ t1: t0, t2: null, p: q.e, col: WH, w: 1.2, label: `롱 진입 ${px(q.e, v)}` }, { t1: t0, t2: null, p: q.sp, col: RD, w: 2, label: `손절선 ${px(q.sp, v)}` });
    if(q.tk < 1) lines.push({ t1: t0, t2: null, p: g1, col: AQ, w: 2, label: `1차 익절 ${px(g1, v)} (${t1P}% 팔기)` }); if(q.tk < 2 && P.tp2P > 0) lines.push({ t1: t0, t2: null, p: g2, col: AQ, w: 1.2, a: .6, label: `2차 익절 ${px(g2, v)} (${pct0(P.tp2P)}% 팔기)` });
    if(off) panel.push(['롱 구간 (내 자리 아님)', seat.why, GY]); else panel.push([q.i0 === last ? '오늘 롱 진입' : '롱 보유 중', q.i0 === last && q.tk === 0 ? `오늘 시가에 매수. ${LATE}` : q.tk === 0 ? `하늘색 선에 닿으면 ${t1P}% 익절 · 빨간 선에 닿으면 손절` : '남은 물량은 빨간 선에 닿거나 주황 선 아래로 마감하면 정리', '#64b5f6'], ['지금 손익', amt(now, RL), now >= 0 ? GR : RD], ['손절가', px(q.sp, v), RD]) }
  if(z){ const now = netR(-1, z.e, z.rk, z.rem, z.real, b.close, P.fee), t0 = box(z, now), g1 = z.e - P.tp1S * z.rk;
    lines.push({ t1: t0, t2: null, p: z.e, col: WH, w: 1.2, label: `숏 진입 ${px(z.e, v)}` }, { t1: t0, t2: null, p: z.sp, col: RD, w: 2, label: `손절선 ${px(z.sp, v)}` });
    if(z.tk < 1 && P.tp1S > 0) lines.push({ t1: t0, t2: null, p: g1, col: AQ, w: 2, label: `1차 익절 ${px(g1, v)} (${t1P}% 정리)` });
    if(off) panel.push(['숏 구간 (내 자리 아님)', seat.why, GY]); else panel.push([z.i0 === last ? '오늘 숏 진입' : '숏 보유 중', z.i0 === last && z.tk === 0 ? `오늘 시가에 숏. ${LATE}` : z.tk === 0 && P.tp1S > 0 ? `하늘색 선에 닿으면 ${t1P}% 익절 · 빨간 선에 닿으면 손절` : '남은 물량은 빨간 선에 닿거나 주황 선 위로 마감하면 정리', '#64b5f6'], ['지금 손익', amt(now, RS), now >= 0 ? GR : RD], ['손절가', px(z.sp, v), RD]) }
  else if(sgS) panel.push(off ? ['숏 신호 (건너뛰기)', seat.why, GY] : ['숏 신호 (시험)', '이대로 마감하면 오전 9시에 숏', SHC], ['예상 손절가', `${px(b.close + rkN, v)} 근처 (+${(rkN / b.close * 100).toFixed(1)}%)`, RD], ['검증', ST_NOTE, GY], ...(RS ? [['숏 수량', `${(RS / rkN).toPrecision(4)} 개 (약 $${(RS / rkN * b.close).toFixed(0)}어치)`, WH]] : []));
  if(q); else if(sgL){ const rl = relT(last), g = gradeOf(wN); panel.push(off ? ['롱 신호 (건너뛰기)', seat.why, GY] : [wN < 8 ? '롱 신호 ★' : '롱 신호', '이대로 마감하면 오전 9시에 매수', GR], ...(W.isA(last) ? [['신호 이유', `비트코인이 최근 ${N}봉 고점 위예요. 손절 폭이 좁은 코인이라 A급${W.up(last) ? ' (이 코인도 자기 고점 위)' : ''}`, WH]] : []), ['예상 손절가', `${px(b.close - rkN, v)} 근처 (−${(rkN / b.close * 100).toFixed(1)}%)`, RD], ['손절 폭 등급', g, g.startsWith('C급') ? GY : WH], ...(rl ? [['BTC 대비', rl.replace('최근 30일 수익률이 BTC보다 ', '30일 수익률 '), rl.includes('과열') ? OR : WH]] : []), ...(showPb && pbBar === last ? [['눌림 계획', `${px(pbE, v)} 지정가 · 손절 ${px(pbS, v)} · 목표 ${px(pbT, v)}`, YL]] : []), ...(RL ? [['살 수량', `${(RL / rkN).toPrecision(4)} 개 (약 $${(RL / rkN * b.close).toFixed(0)}어치)`, WH]] : [])) }
  else if(z || sgS);
  else if(useS && mode === -1) panel.push(['큰 하락장: 숏만', `${!W.okWs(last) ? `손절 폭이 ${wN.toFixed(1)}%로 넓어서 지금은 숏 신호가 나와도 건너뛰어요.` : '종가가 분홍 선 아래로 마감하면 숏 신호.'} ${mk ? '' : '롱은 쉬기'}`.trim(), SHC]);
  else if(!mk) panel.push(['하락장: 쉬기', useS ? `새 진입 없음. BTC가 ${maN}일 평균 위로 오면 롱, ${momN === 365 ? '1년' : momN + '일'} 전 가격 아래로 가면 숏을 봐요` : `BTC가 ${maN}일 평균 위로 올 때까지 새 진입 없음`, RD]);
  else { const rN = W.rel(last), wT = isFinite(wN) ? `지금 손절 폭 ${wN.toFixed(1)}%` : ''; panel.push(['기다림 (롱)', W.isA(last) ? `비트코인이 ${bc ? `${px(bc.h)} 위로 마감하면 A급 ★ 신호 (지금 가격에서 ${pp((bc.h / bc.c - 1) * 100)})` : `최근 ${N}봉 고점 위로 마감하면 A급 ★ 신호`}. ${wT}` : `종가가 초록 선 위로 마감하면 신호. ${wT ? wT + (maxW > 0 && wN >= maxW ? ' (넓음: 지금 돌파해도 건너뜀)' : wN < 8 ? ' (A급 ★)' : wN < 12 ? ' (B급)' : ' (C급 넓음)') : '손절 폭은 봉이 더 쌓여야 알아요'}`, GY]);
    if(relMax > 0 && rN != null) panel.push(['과열 필터', `30일 수익률이 BTC보다 ${rN >= 0 ? '+' : '−'}${Math.abs(rN).toFixed(1)}%p${rN >= relMax ? ` (기준 ${relMax}%p 이상: 지금 신호가 나와도 건너뜀)` : ` (기준 ${relMax}%p)`}`, rN >= relMax ? OR : GY]) }
  const us = x => '−$' + x.toFixed(2);
  panel.push(['시장', mode == null ? 'BTC 일봉을 받는 중이거나 이 날짜의 자료가 없어요' : `${mode === 1 ? '상승장' : mode ? '큰 하락장' : '약한 하락장'}: BTC가 ${maN}일 평균보다 ${pp(M0.ma)}${M0.old == null ? '' : `, ${momN}일 전보다 ${pp(M0.old)}`}`, mode == null ? GY : mode === 1 ? GR : mode ? SHC : RD],
    ['한 번 손절', [['A급', mulA], ['B급', 1], ...(useS ? [['숏', mulS]] : [])].map(([k, m]) => `${k} ${U.usd ? us(U.usd * m) : `계좌의 ${+(U.pct * m).toFixed(3)}%`}`).join(' · ') + (U.usd ? '' : ' (돌파 탭의 설정에 계좌를 적으면 금액으로)'), WH]);
  const done = trades.length, win = trades.filter(t => t.net > 0).length, sum = trades.reduce((s, t) => s + t.net, 0), sT = trades.filter(t => t.dir < 0); panel.push([`불러온 ${n.toLocaleString('en-US')}봉 기준`, done ? `${done}거래 · 이긴 거래 ${win} · 합계 ${rTxt(sum)}${sT.length ? ` (숏 ${sT.length}거래 ${rTxt(sT.reduce((s, t) => s + t.net, 0))})` : ''}${P.fee ? ' · 수수료 뺌' : ''}` : '끝난 거래 없음', GY]);
  if(+p.mini) panel.length = 1;
  const x = ev[n - 2], nmA = t => t.dir > 0 && t.w < 8 ? 'A급' : ''; return { h: pick(H, false), l: pick(EX, false), sh: pick(LN, true), sx: pick(HX, true), _pb: { n: pbBoxes.length / 2, e: pbE, s: pbS, t: pbT, bar: pbBar, filled: pbFilled, done: pbDone }, _sh:{ boxes: pbBoxes.slice(-24).concat(boxes), lines: pbLines.slice(-12).concat(lines), segs, marks: marks.slice(-60), texts: texts.slice(-80), panel }, _sig: sig, _ev: x ? { t: c[n - 2].time, ...x } : null, _trades: trades, _tb: W,
    _hist: () => trades.map(x => ({ t0: c[x.i0].time, t: c[x.i1].time, d: x.dir, e: x.e, rk: x.rk, g: x.real, nm: nmA(x) })),
    /* cl = 다음 일봉이 이 값을 넘어 마감하면 정리 (롱은 최근 저점: A급 15봉 · B급 10봉, 숏은 10봉 고점) */
    _open: () => { const back = k => c.slice(Math.max(0, n - k)), nx = P.tp2P > 0 || P.mv2, row = (x, o) => ({ t0: c[x.i0].time, d: x.dir, e: x.e, rk: x.rk, sl: x.sp, st: x.tk, rem: x.rem, got: x.real, end: null, nm: nmA(x), ...o }), o = [];
      if(q){ const g1 = q.e + P.tp1R * q.rk; o.push(row(q, { tp: q.tk < 1 ? g1 : q.tk < 2 && nx ? q.e + P.tp2R * q.rk : null, f: Math.min(q.tk < 1 ? P.tp1P : P.tp2P, q.rem), ns: q.tk < 1 ? (P.be ? Math.max(q.sp, q.e) : null) : P.mv2 ? g1 : null, cl: Math.min(...back(q.w < 8 ? P.XA : P.X).map(b => b.low)) })) }
      if(z) o.push(row(z, { tp: z.tk < 1 && P.tp1S > 0 ? z.e - P.tp1S * z.rk : null, f: Math.min(P.tp1P, z.rem), ns: z.tk < 1 && P.be ? Math.min(z.sp, z.e) : null, cl: Math.max(...back(P.X).map(b => b.high)) }));
      return o },
    /* 돌파 탭이 읽는 요약: 마지막 봉의 상태. isA 비트코인이 돌파하면 A급이 되는 코인인지, btc 비트코인의 종가와 최근 고점 */
    _st: (() => { const of = (x, sg) => ({ S: x ? 2 : sg ? 1 : 0, e: x ? x.e : null, sp: x ? x.sp : null, rk: x ? x.rk : sg ? rkN : null, rem: x ? x.rem : 1, real: x ? x.real : 0, tk: x ? x.tk : 0, w: x ? x.w : sg ? wN : null, bars: x ? last - x.i0 : 0, stp: x ? x.stp : [] });
      return { ...of(q, sgL), seat, close: b.close, hi: H[last], lo: EX[last], mk, wNow: wN, okW: W.okW(last), okWs: W.okWs(last), isA: W.isA(last), btc: bc, mode, modeC: W.mode(last - 1), ma: M0 && M0.ma, old: M0 && M0.old, lo20: LN[last], hx: HX[last], sh: of(z, sgS) } })() };
}

/* 일봉보다 작은 분봉: 이 코인의 일봉을 따로 받아 같은 규칙을 돌리고, 지금 상태 한 줄과 진입 · 손절 · 익절 · 돌파선만 얹어요.
   신호 표시와 성적, 알림은 일봉 차트에서만 나와요. 일봉을 못 쓰는 시장(하이퍼리퀴드 등)이면 null이라 예전 안내가 떠요 */
function trendDay(c, p, v, int){
  const H = LC.IND.ewHist, mk = v && v.market, last = c[c.length - 1], d1 = Math.floor(last.time / 86400) * 86400; if(!H || int > 86400 || !v || !v.sym || (mk !== 'futures' && mk !== 'spot')) return null;
  const out = (panel, lines = [], day = null) => ({ h: [], l: [], sh: [], sx: [], _sh:{ panel, lines }, _sig: new Array(c.length).fill(0), _day: day }), R = H(mk, v.sym, '1d', v, 1000, d1);
  if(!R) return out([['일봉 기준', '일봉을 받는 중이에요…', GY]]); if(!R.length) return out([['일봉 기준', '일봉을 못 받았어요. 잠시 뒤 다시 받아요', GY]]);
  const D = R.filter(b => b.time <= d1); if(D.length < 30) return out([['일봉 기준', '상장한 지 얼마 안 돼서 일봉이 모자라요', GY]]);
  /* 진행 중인 일봉은 차트 봉으로 다시 묶어요 (따로 받은 일봉은 10분까지 늦고, 되감기에서는 그날의 끝을 미리 알게 돼요) */
  let k = c.length - 1; while(k > 0 && c[k - 1].time >= d1) k--; const z = D[D.length - 1], full = c[k].time === d1, t = { time: d1, open: c[k].open, high: -Infinity, low: Infinity, close: last.close, volume: 0 };
  for(let i = k; i < c.length; i++){ t.high = Math.max(t.high, c[i].high); t.low = Math.min(t.low, c[i].low) }
  if(z.time === d1) D[D.length - 1] = full ? t : { ...z, high: Math.max(z.high, t.high), low: Math.min(z.low, t.low), close: last.close }; else if(z.time === d1 - 86400) D.push(t);
  const X = trend(D, p, {}, v), s = X._st, h = s.sh, useS = +p.useShort !== 0, fee = Math.max(0, +p.fee || 0), mL = s.w != null && s.w < 8 && +p.mulA > 0 ? +p.mulA : 1, mS = +p.mulS > 0 ? +p.mulS : 1, won = (q, d, m) => { const g = netR(d, q.e, q.rk, q.rem, q.real, s.close, fee), u = unitAt(d1 - q.bars * 86400).usd; return { g, t: amt(g, u && u * m) } }, P = x => px(x, v), pct1 = (a, b) => `${((a / b - 1) * 100 >= 0 ? '+' : '−') + Math.abs((a / b - 1) * 100).toFixed(1)}%`,
    at = x => { let i = c.length - 1; while(i > 0 && c[i - 1].time >= x) i--; return c[i].time }, lines = (X._sh.lines || []).filter(l => l.t2 == null).map(l => ({ ...l, t1: at(l.t1) })), day = (val, col, label) => { if(val != null) lines.push({ t1: at(d1), t2: null, p: val, col, w: 1.4, dash: 1, label: `${label} ${P(val)}` }) };
  /* 비트코인 일봉이 아직이면 장세를 몰라서 롱인지 숏인지 말할 수 없어요 */
  if((+p.reg !== 0 || useS) && s.mode == null) return out([['일봉 기준', '비트코인 일봉을 기다리는 중이에요…', GY]]);
  const days = b => b ? `${b}일째` : '오늘 시가 진입', off = !!s.seat && !s.seat.ok; let row;
  if(off && (h.S === 2 || s.S === 2)){ day(h.S === 2 ? s.hx : s.lo, OR, '일봉 청산선'); row = [`일봉: ${h.S === 2 ? '숏' : '롱'} 구간 (내 자리 아님)`, s.seat.why, GY] }
  else if(off && (h.S === 1 || s.S === 1)){ day(h.S === 1 ? s.lo20 : s.hi, h.S === 1 ? SHC : GR, h.S === 1 ? '일봉 숏 돌파선' : '일봉 돌파선'); row = [`일봉: ${h.S === 1 ? '숏' : '롱'} 신호 (건너뛰기)`, s.seat.why, GY] }
  else if(h.S === 2){ const { g, t } = won(h, -1, mS); day(s.hx, OR, '일봉 청산선'); row = ['일봉: 숏 보유', `${days(h.bars)} · ${t} · 손절 ${P(h.sp)}`, g >= 0 ? GR : RD] }
  else if(s.S === 2){ const { g, t } = won(s, 1, mL); day(s.lo, OR, '일봉 청산선'); row = ['일봉: 롱 보유', `${days(s.bars)} · ${t} · 손절 ${P(s.sp)}`, g >= 0 ? GR : RD] }
  else if(h.S === 1){ day(s.lo20, SHC, '일봉 숏 돌파선'); row = ['일봉: 숏 신호', `이대로 마감하면 다음 날 시가에 숏 (시험) · 예상 손절 ${P(s.close + h.rk)}`, SHC] }
  else if(s.S === 1){ day(s.hi, GR, s.isA ? '일봉 20일 고점' : '일봉 돌파선'); row = [`일봉: 롱 신호${s.wNow < 8 ? ' ★' : ''}`, `이대로 마감하면 다음 날 시가에 매수 · 예상 손절 ${P(s.close - s.rk)}`, GR] }
  else if(useS && s.mode === -1){ day(s.lo20, SHC, '일봉 숏 돌파선'); row = ['일봉: 기다림 (숏)', s.lo20 == null ? '봉이 모자라요' : !s.okWs ? `손절 폭이 ${s.wNow.toFixed(1)}%로 넓어서 지금은 숏 신호가 나와도 건너뛰어요` : `종가가 ${P(s.lo20)} 아래로 마감하면 숏 신호 (${pct1(s.lo20, s.close)})`, GY] }
  /* A급 ★은 그 코인이 아니라 비트코인이 최근 고점을 넘은 날이 신호예요 */
  else if(s.mk && s.isA && s.btc) row = ['일봉: 기다림 (롱 ★)', `비트코인이 ${px(s.btc.h)} 위로 마감하면 A급 신호 (${pct1(s.btc.h, s.btc.c)}) · 손절 폭 ${s.wNow.toFixed(1)}%`, GY];
  else if(s.mk){ day(s.hi, GR, '일봉 돌파선'); row = ['일봉: 기다림 (롱)', s.hi == null ? '봉이 모자라요' : !s.okW ? `손절 폭이 ${s.wNow.toFixed(1)}%로 넓어서 지금은 돌파해도 건너뛰어요` : `종가가 ${P(s.hi)} 위로 마감하면 롱 신호 (${pct1(s.hi, s.close)})`, GY] }
  else row = ['일봉: 쉬기', '비트코인이 평균선 아래라 새 진입이 없어요', RD];
  const mkt = X._sh.panel.find(r => r[0] === '시장'); return out(mkt && !+p.mini ? [row, mkt] : [row], lines, s) }

/* from(초)에서 need(초)까지 비트코인 봉이 다 올 때까지 기다려요 (스캐너 · 시험용) */
LC.IND.btcReady = async (tf, from, need) => { for(let k = 0; k < 6; k++){ const S = LC.IND.span, B = btc(tf, null, from, need); if(B && !(need && LC.IND.histBusy() && B.rows[B.rows.length - 1][0] < need) && (from == null || !S.miss('futures', 'BTCUSDT', tf, from) || S.fail('futures', 'BTCUSDT', tf))) return; await LC.IND.histPending() } };
/* 지표 이름 옆 작은 버튼: 분봉이 안 맞으면 바꾸기, 과거 봉 더 불러오기, 상태판 접기 */
const myChips = (tf, tfName, also = []) => (ind, v) => { if(v.tf !== tf && !also.includes(v.tf)) return [{ k:'tf:' + tf, label: tfName + '으로 바꾸기', tip:'이 지표는 ' + tfName + (also.length ? '·12시간봉' : '') + ' 전용이에요', hot: true }];
  return [{ k:'more', label:'과거 더 보기', tip:'과거 봉을 수천 개 더 불러와 지난 거래를 더 많이 봐요' }, { k:'mini', label: +ind.params.mini ? '상태판 펴기' : '상태판 접기', tip:'상태판을 "지금 할 일" 한 줄만 남기거나 다시 펴요' }] };
const myChip = async (k, ind, v) => { if(k.startsWith('tf:')){ v.setTf(k.slice(3)); v.app.syncHeader && v.app.syncHeader(); return }
  if(k === 'mini'){ ind.params.mini = +ind.params.mini ? 0 : 1; v.computeInd(ind, true); v.renderLegendInds(); v.app.save(); return }
  if(k === 'more'){ if(v._moreBusy) return; v._moreBusy = true; LC.toast && LC.toast('과거 봉을 더 불러오는 중이에요…', '', 2500); try{ for(let i = 0; i < 2 && !v.noMore; i++) await v.loadMore() }catch(e){} v._moreBusy = false; v.chart.timeScale().scrollToRealTime(); LC.toast && LC.toast(`지금 ${v.candles.length.toLocaleString('en-US')}봉으로 다시 계산했어요`, '', 3000) } };
const evAlert = r => r && r._ev ? { t: r._ev.t, up: r._ev.up, msg: r._ev.msg } : null;
DEFS.EFADE = { label:'엘리어트 페이드 v2.2 (1시간봉)', overlay:true, params:{ useA:1, th:50, lim:0.5, wait:24, maxA:300, filt:1, btc:10, vol:1.11, r2:0.9, tp1:50, tp2:25, lastOpt:0, tpSrc:0, ext2:0.618, ext3:1, trailK:2, coef:0, fee:0.1, useB:0, thB:50, volMaxB:1.54, sprWin:120, sprWait:48, maxB:480, mini:0 }, colors:['rgba(0,0,0,0)'], series:[{ key:'x', type:'line', name:'' }], fill:SH, title:() => '엘리어트 페이드', calc: fade, alert: evAlert, minAll: 0,
  ui:{ bool:['useA', 'filt', 'useB'], sel:{ lastOpt:[[0, 'TP3에서 전량 익절'], [1, 'TP2 뒤 ATR 추적 손절']], tpSrc:[[0, '파동 확장'], [1, '4H 스윙 (HTF)']], coef:[[0, '2022까지 학습 (검증용)'], [1, '전 기간 학습']] },
    groups:[['A. 1시간봉 P0 페이드', ['useA', 'th', 'lim', 'wait', 'maxA']], ['A 상황 필터', ['filt', 'btc', 'vol', 'r2'], '끄면 아래 세 값은 쓰지 않아요'], ['청산 (TP 단계)', ['tp1', 'tp2', 'lastOpt', 'tpSrc', 'ext2', 'ext3', 'trailK']], ['B. 4시간봉 → 1시간봉 스프링', ['useB', 'thB', 'volMaxB', 'sprWin', 'sprWait', 'maxB'], '표본이 적어서 원본도 기본은 꺼 둔 셋업이에요'], ['모델 · 수수료', ['coef', 'fee']]], hide:['mini'] }, chips: myChips('1h', '1시간봉'), chip: myChip };
DEFS.TBREAK = { label:'① 매매 관리 · 추세 돌파 v5 (일봉)', overlay:true, params:{ mulA:2, useShort:1, mulS:0.5, momN:365, tp1Rs:3, n:20, x:10, xA:15, atrK:2, maxW:12, relMax:0, showWide:1, reg:1, maN:100, tp1r:5, tp1p:33, be:1, tp2r:10, tp2p:0, mv2:0, pb:0, pbK:1, pbDays:7, pbTpR:3, fee:0.12, aBtc:1, maxWs:20, mini:0, ver:6 }, colors:[GR, OR, SHC, OR], series:[{ key:'h', type:'line', name:'20봉 고점 (B급 롱 돌파선)' }, { key:'l', type:'line', name:'롱 청산선' }, { key:'sh', type:'line', name:'숏 돌파선' }, { key:'sx', type:'line', name:'숏 청산선' }], width:2, fill:SH, title:p => `추세 돌파 ${p.n}/${p.x}`, calc: trend, alert: evAlert, minAll: 0,
  ui:{ bool:['reg', 'be', 'mv2', 'pb', 'showWide', 'useShort', 'aBtc'], groups:[['규칙', ['n', 'aBtc', 'x', 'xA', 'atrK', 'maxW', 'relMax', 'showWide', 'reg', 'maN'], '손절 폭(ATR 2배 ÷ 가격) 8% 미만 = A급 ★, 8~12% = B급, 12% 이상 = C급. A급은 비트코인이 최근 고점 위로 마감한 날에, B급은 그 코인이 자기 고점 위로 마감한 날에 담아요. A급 롱만 청산 기준이 15봉이에요 (10봉이면 큰 추세를 너무 일찍 놓쳐요). 12%로 두면 C급은 건너뛰고 계속 기다려요 (8 = A급만, 0 = 모두). 과열 필터는 기본 꺼짐이고 원본에서 검증한 값은 10이에요'], ['익절', ['tp1r', 'tp1p', 'be', 'tp2r', 'tp2p', 'mv2']], ['위험 크기', ['mulA'], '기본 위험은 오른쪽 "돌파" 탭의 설정에서 정해요 (원본은 계좌의 0.25%로 시작하고, 성적에 따라 0.5% · 1%로). B급은 그대로, A급은 이 배수만큼 잡아요. 금액과 수량, 돌파 탭의 계좌에 쓰고 지표의 성적(R)은 바뀌지 않아요'], ['큰 하락장 숏 (시험 단계)', ['useShort', 'mulS', 'momN', 'tp1Rs', 'maxWs'], `BTC가 평균선 아래이고 이 날짜 전보다도 낮을 때만 숏 신호를 봐요. ${ST_NOTE}`], ['눌림 진입 (선택)', ['pb', 'pbK', 'pbDays', 'pbTpR'], '돌파선까지 다시 내려오면 사는 지정가 계획을 그려요. 원본 검증에서 시가에 바로 사는 것보다 나은 점이 없어서 기본은 꺼 뒀어요. 상태판 손익에는 들어가지 않아요'], ['수수료', ['fee']]], hide:['mini', 'ver'] }, chip: myChip,
  /* 작은 분봉에서 일봉 상태를 보여 주고 있으면 급한 안내(주황)가 아니라 보통 단추로 */
  chips: (ind, v) => { const a = myChips('1d', '일봉')(ind, v); return a[0] && a[0].hot && ind.data && ind.data._day ? [{ k:'tf:1d', label:'일봉 차트로 보기', tip:'신호 표시와 지난 거래, 성적은 일봉에서 보여요' }] : a } };
const M = { EFADE:['내 지표', '1시간봉 파동 세 점(P0·P1·P2)에서 P0 쪽으로 되돌아가는 자리를 지정가로 잡고, TP1·TP2·TP3로 나눠 익절'], TBREAK:['내 지표', '손절 폭이 좁은 A급 ★은 비트코인이 최근 20봉 고점 위로 마감한 날, B급은 그 코인이 넘은 날 신호. 다음 봉 시가에 매수하고 손절은 2×ATR, 1차 익절 5R, 종가가 10봉 저점(A급은 15봉 저점) 아래로 마감하면 청산. BTC가 1년 전보다도 낮은 큰 하락장에서는 20봉 저점 이탈 숏 (시험 단계)'] };
Object.entries(M).forEach(([k, m]) => { DEFS[k].cat = m[0]; DEFS[k].desc = m[1]; LC.IND.META[k] = m });
Object.assign(PARAM_LABEL, { fee:'왕복 수수료 + 슬리피지 % (지난 거래 결과에서 빼요)', useA:'A 셋업 쓰기', th:'A 진입 기준 P(P0 이탈) ≥ %', lim:'지정가 거리 (ATR 배수)', wait:'지정가 대기 봉 수', maxA:'A 최대 보유 봉 수', filt:'상황 필터 쓰기',
  lastOpt:'나머지 물량', tpSrc:'TP2·TP3 위치', trailK:'추적 손절 ATR 배수', coef:'모델 계수',
  useB:'B 스프링 쓰기', thB:'B 진입 기준 P(P0 이탈) ≥ %', volMaxB:'B 변동성 필터: 30일 평균 봉폭 ≤ %', sprWin:'B 4H P2 확정 뒤 감시 봉 수', sprWait:'B 스윕 뒤 스프링 대기 봉 수', maxB:'B 최대 보유 봉 수', btc:'BTC 30일 역방향 한도 %', vol:'최소 30일 평균 봉폭 %', r2:'최대 되돌림 (1파 대비)', tp1:'TP1에서 익절할 %', tp2:'TP2에서 익절할 %', ext2:'TP2 = P0 너머 1파의 몇 배', ext3:'TP3 = P0 너머 1파의 몇 배',
  maxW:'롱: 손절 폭이 이 값(%) 이상이면 건너뛰기 (8 = A급만, 0 = 모든 신호)', maxWs:'숏: 손절 폭이 이 값(%) 이상이면 건너뛰기 (0 = 모든 신호)', aBtc:'A급 ★은 비트코인이 돌파한 날에 담기 (끄면 그 코인이 돌파한 날)', relMax:'과열 필터: 30일 수익률이 BTC보다 이 값(%p) 이상 앞선 코인은 건너뛰기 (0 = 끄기, 검증한 값은 10)', showWide:'건너뛴 넓은 돌파를 작게 표시 (넓음)', pb:'눌림 진입 계획 보기', pbK:'눌림 진입 손절 거리 (ATR 배수)', pbDays:'눌림을 기다리는 봉 수', pbTpR:'눌림 진입 목표 (손절 폭의 몇 배)',
  mulA:'A급 ★은 기본 위험의 몇 배로', useShort:'큰 하락장에서 숏 신호 보기', mulS:'숏은 기본 위험의 몇 배로', momN:'큰 하락장 판단: BTC가 며칠 전보다 낮은지 (일)', tp1Rs:'숏 1차 익절 (손절 폭의 몇 배)',
  n:'돌파 기준 봉 수', x:'청산 기준 봉 수', xA:'A급 ★ 롱의 청산 기준 봉 수 (큰 추세를 더 오래 타기)', atrK:'손절 거리 (ATR 배수)', reg:'BTC 하락장에는 새 진입 쉬기', maN:'하락장 판단: BTC 평균선 (일)', tp2p:'2차 목표 때 파는 % (0이면 참고선만)', mv2:'2차 목표 뒤 손절을 1차 익절가로', tp1r:'1차 익절 (손절 폭의 몇 배)', tp1p:'1차 익절 때 파는 %', be:'1차 익절 뒤 손절을 본절(진입가)로', tp2r:'2차 목표 (손절 폭의 몇 배)' });
Object.assign(LC.IND.GUIDE, {
  EFADE:{ tf:'1시간봉 전용이에요. 다른 분봉에서는 안내만 뜨고 계산하지 않아요. 알트코인용이고, 30일 평균을 쓰기 때문에 봉이 760개쯤은 불러와져 있어야 해요.',
    col:[[OR, '주황 = 진입가 (지정가 대기 또는 체결)'], [GR, '초록 = 익절 구간. TP1(P0) → TP2 → TP3 순서로 나눠 익절'], [RD, '빨강 = 손절. TP1 뒤에는 본절로, TP2 뒤에는 TP1로 올라가요'], [GY, '회색 선과 P0·P1·P2 = 지금 보는 파동 세 점'], [WH, '화살표와 +0.8R 같은 글자 = 지난 거래의 진입과 결과']],
    sig:'왼쪽 위 상태판의 "지금 할 일"만 따라가면 돼요. 새 신호가 뜨면 지정가를 걸고, 24봉 안에 체결이 안 되거나 체결 전에 P0에 닿으면 취소해요. 손절은 P1, TP1은 P0예요. 같은 봉에 손절과 익절이 모두 닿으면 손절로 계산해요.',
    by:'직접 만든 Elliott Fade v2.2. ⚙ 설정에서 B 스프링(기본 꺼짐), TP2·TP3를 4H 스윙으로, 나머지 물량 ATR 추적, 모델 계수(2022까지 / 전 기간), 수수료를 고를 수 있어요. 지난 거래 결과는 왕복 수수료 0.1%를 뺀 값이에요' },
  TBREAK:{ tf:'일봉(1D)으로 계산해요. 손절 폭 등급을 일봉으로만 검증해서 원본 최신판에서 12시간봉을 뺐어요. 더 작은 분봉에서는 일봉 기준의 지금 상태와 진입 · 손절 · 돌파선만 보여 주고, 신호 표시와 성적은 일봉에서 나와요.',
    col:[[GR, '초록 선 = 최근 20봉 고점. B급 코인은 종가가 이 위로 마감하면 롱 신호. A급 ★ 코인은 이 선이 아니라 비트코인이 자기 고점을 넘은 날이 롱 신호'], [SHC, '분홍 선 = 숏 돌파선. 큰 하락장에만 보이고, 종가가 이 아래로 마감하면 숏 신호'], [OR, '주황 선 = 청산선. 롱은 종가가 이 아래로, 숏은 이 위로 마감하면 정리'], [RD, '빨간 선 = 손절선. 닿으면 남은 물량 전부 정리'], [WH, '흰 선 = 내 진입 가격'], [AQ, '하늘색 선 = 익절선. 닿으면 일부 팔고 손절을 올려요'], [GR, '옅은 초록·빨강 상자 = 보유 중이고 수익·손실'], ['#ffd54f', '노란 점선 = 눌림 진입 계획 (지정가, 설정에서 켜면). 아래 빨간 상자는 손절까지, 위 초록 상자는 목표까지']],
    sig:'상승장(BTC가 100일 평균선 위)에는 롱만, 큰 하락장(100일 평균 아래이면서 1년 전 가격보다도 낮음)에는 숏만 보고, 그 사이에는 쉬어요. 손절 폭이 가격의 8% 미만인 좁은 코인은 "롱 신호 ★"(A급)이에요. A급은 비트코인이 최근 20일 고점 위로 마감한 날이 신호라서 여러 코인이 하루에 함께 나올 수 있고, 그 코인이 자기 고점을 넘었는지는 보지 않아요. 8~12%인 B급은 그 코인의 종가가 초록 선 위로 마감한 날이 신호예요. 둘 다 다음 봉 시가에 매수하고 A급은 B급의 2배 크기로 잡아요. 12% 이상은 건너뛰고 폭이 좁아지기를 기다려요. 1차 익절은 손절 폭의 5배이고, A급은 종가가 15봉 저점 아래로 마감할 때까지, B급은 10봉 저점까지 들고 가요. 숏은 시험 단계예요: 종가가 20봉 저점 아래로 마감하면 다음 봉 시가에 숏, 손절은 2×ATR, 1차 익절 3배, 종가가 10봉 고점 위로 마감하거나 큰 하락장이 끝나면 정리해요. 손절 폭이 20% 이상이면 건너뛰고 위험은 절반만 잡아요. 자리가 없어서 못 담은 신호는 잊고, 다음에 신호가 다시 나오면 그때 봐요. 원본 검증(선물 935개 코인, 상장폐지 포함, 수수료와 펀딩비 포함, 2026-12-20까지): 매매 하나당 평균 A급 +2.3R, B급 +0.1~0.4R, 숏 +0.2~0.3R(2022~2023년과 2026년의 큰 하락장에서 벌었고 2025년에는 손실). 번 돈의 대부분은 A급의 큰 추세 몇 건에서 나왔고, 이긴 거래는 10건 중 4건(A급은 2건 중 1건), 11번 연속으로 진 때도 있었어요. 과열 필터를 10으로 켜면 30일 수익률이 BTC보다 10%p 넘게 앞선 코인의 롱도 건너뛰어요. 눌림 진입 계획(선택)은 돌파선까지 다시 내려오면 사는 지정가와 그 손절·목표를 그려요. 검증에서 시가에 바로 사는 것보다 나은 점은 없었어요.',
    by:'직접 만든 ① 매매 관리 (추세 돌파 v5, 2026-12-26판). 하루 한 번, 일봉이 마감되는 오전 9시에 오른쪽 "돌파" 창의 "오늘 할 일"만 보면 돼요. 늦게 봤어도 그날 밤 12시 전이면 괜찮아요 (검증에서 A급 평균은 +2.7R에서 +2.0~2.6R로 조금 줄고 B급과 숏은 그대로). 34개 코인 가운데 자리 5개(그중 B급 2개)를 어떤 코인이 얻는지, 한 번에 얼마를 거는지(위험 단계)도 거기서 정해요. 그 창을 한 번 열어 두면 이 차트도 매매 시작일부터는 내 자리에 담은 거래만 따라가요' } });
if(LC.bt) ['EFADE', 'TBREAK'].forEach(k => { const d = DEFS[k]; LC.bt.STRATS['i_' + k] = { name:'내 지표: ' + d.label, ind:k, desc:'신호(체결) 자리만 가져와요. 청산은 백테스트 창의 손절·목표 값으로 계산돼서 원래 규칙의 분할 익절과는 달라요. 원래 규칙대로의 결과는 차트 상태판의 "불러온 봉 기준"을 보세요.', params: [], sig:(c) => d.calc(c, d.params, {})._sig } });
if(LC.indPick){ LC.indPick.PRESETS.push({ name:'내 지표 · 엘리어트 페이드', desc:'1시간봉에서 켜세요. 상태판의 "지금 할 일"을 따라가요.', builtin:true, inds:[{ key:'VOL' }, { key:'EFADE' }] }, { name:'내 지표 · 추세 돌파', desc:'일봉에서 켜세요.', builtin:true, inds:[{ key:'VOL' }, { key:'TBREAK' }] });
  Object.assign(LC.indPick.TAGS, { '내 지표':['EFADE', 'TBREAK'], '페이드':['EFADE'], '엘리어트':['EW', 'EFADE'], '돌파':['TBREAK', 'ORB', 'DC', 'SQZ', 'RVOL'], '추세 돌파':['TBREAK'], '터틀':['TBREAK'] }) }
})();
