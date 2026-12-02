/* 내 지표: 직접 만든 파인 스크립트 두 개를 규칙 그대로 옮긴 것.
   ① 엘리어트 페이드 v2.2 (1시간봉 전용, A 셋업)  ② 추세 돌파 v4 (일봉 · 12시간봉 전용)
   색은 원본과 같아요: 주황 = 진입, 초록 = 익절, 빨강 = 손절. 금액은 "위험 설정"(계좌 · 한 번에 잃을 %)을 써요. */
(() => {
const { DEFS, PARAM_LABEL, sma, ema, rsiCalc } = LC.IND, store = LC.store;
const OR = '#ff9800', GR = '#00e676', RD = '#ff5252', AQ = '#26c6da', WH = '#e9ecf2', GY = '#8d95a5';
const trueRange = c => c.map((b, i) => i === 0 ? b.high - b.low : Math.max(b.high - b.low, Math.abs(b.high - c[i - 1].close), Math.abs(b.low - c[i - 1].close)));
const R1 = () => { const r = store.get('riskCfg', {}); return r.acct && r.pct ? r.acct * r.pct / 100 : null };
const money = x => (x >= 0 ? '+' : '−') + '$' + (Math.abs(x) >= 100 ? Math.abs(x).toFixed(0) : Math.abs(x).toFixed(2));
const rTxt = x => (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(2) + 'R';
const amt = (r, R) => R ? money(r * R) : rTxt(r);
const px = (x, v) => LC.fmtN ? LC.fmtN(x, v && v.prec != null ? v.prec : LC.autoPrec(x)) : String(x);
/* BTC 봉 (선물)을 따로 받아 둬요: 페이드는 1시간봉 30일 수익률, 돌파는 일봉 100일 평균에 써요. 10분마다 새로 */
const BTC = {};
const btc = (tf, v) => { const d = BTC[tf]; if(!d || (Date.now() - d.t > 6e5 && !d.busy)){ BTC[tf] = { t: Date.now(), m: d ? d.m : null, rows: d ? d.rows : null, busy: true };
    LC.getJSON(`${LC.EP.futures.rest}/klines?symbol=BTCUSDT&interval=${tf}&limit=1500`).then(r => { const rows = r.map(k => [Math.floor(k[0] / 1000), +k[4]]); BTC[tf] = { t: Date.now(), rows, m: new Map(rows) }; if(v && !v.dead && v.updateInds) v.updateInds(true) }).catch(() => { BTC[tf].busy = false }) }
  return BTC[tf] && BTC[tf].rows ? BTC[tf] : null };
/* ATR 지그재그: 확정된 스윙만 기록해요 (미래를 보지 않아요) */
const zigzag = (c, atr, m) => { const ps = []; let d = 0, e = null, eb = 0;
  return { ps, step(i){ const b = c[i], th = atr[i] == null ? NaN : atr[i] * m; let np = false; if(e == null){ e = b.high; eb = i }
      if(d >= 0){ if(b.high >= e){ e = b.high; eb = i } else if(e - b.low > th){ ps.push({ p: e, b: eb, hi: true, cb: i }); np = true; d = -1; e = b.low; eb = i } }
      else { if(b.low <= e){ e = b.low; eb = i } else if(b.high - e > th){ ps.push({ p: e, b: eb, hi: false, cb: i }); np = true; d = 1; e = b.high; eb = i } }
      return np } } };
const zsc = (x, lo, hi, mu, sd) => x == null || !isFinite(x) ? 0 : (Math.max(lo, Math.min(hi, x)) - mu) / sd;
/* P(P0 이탈) 모델. 계수는 "2022까지 학습" 묶음 (원본 기본값) */
const pFail = (r2, wm, size1, l1p, rp1, rp2, m1, v1) => { const z = [zsc(r2, 0.23777, 0.98984, 0.65279, 0.19446), zsc(wm, 0, 1, 0.60978, 0.48788), zsc(size1, 3.29787, 16.97482, 7.46173, 2.84813), zsc(l1p, 0.30616, 6.66165, 1.47682, 1.15305), zsc(rp1, 41.31528, 85.45831, 65.24248, 8.73599), zsc(rp2, 45.86479, 76.95699, 60.65306, 6.2007), zsc(m1, -0.10035, 0.88426, 0.36132, 0.15952), zsc(v1, 0.39456, 4.49558, 1.2181, 0.68993)];
  const lin = (k0, k) => Math.exp(k0 + k.reduce((s, x, i) => s + x * z[i], 0));
  const eI = lin(0.1332, [0.1273, 0.0915, -0.08, 0.0058, -0.1145, 0.3128, -0.0496, -0.1115]), eA = lin(0.2442, [-0.5662, 0.0172, -0.1689, -0.0519, -0.04, 0.1887, 0.0759, 0.027]), eF = lin(-0.3773, [0.439, -0.1087, 0.2489, 0.0461, 0.1545, -0.5015, -0.0263, 0.0846]);
  return 100 * eF / (eI + eA + eF) };
const SH = { kind:'shapes', key:'_sh', color:GR, color2:RD };

/* ───────── ① 엘리어트 페이드 v2.2 ───────── */
function fade(c, p, st, v){
  const n = c.length, sig = new Array(n).fill(0); if(n < 3) return { x: [], _sh:{}, _sig: sig };
  if(c[1].time - c[0].time !== 3600) return { x: [], _sh:{ panel:[['엘리어트 페이드', '1시간봉 전용이에요', RD], ['할 일', '차트를 1시간(1H)으로 바꿔 주세요', WH]] }, _sig: sig };
  const cl = c.map(b => b.close), tr = trueRange(c), atr = sma(tr, 14), vol = c.map(b => b.volume), av500 = sma(vol, 500), av50 = sma(vol, 50), rsi = rsiCalc(cl, 14);
  const e12 = ema(cl, 12), e26 = ema(cl, 26), mac = cl.map((_, i) => e12[i] == null || e26[i] == null ? null : e12[i] - e26[i]), sg = ema(mac, 9), mh = mac.map((x, i) => x == null || sg[i] == null ? null : x - sg[i]);
  const atrp = sma(c.map(b => (b.high - b.low) / b.close), 720).map(x => x == null ? null : x * 100);
  const B = btc('1h', v), bR = i => { if(!B) return 0; const a = B.m.get(c[i].time), b = i >= 720 ? B.m.get(c[i - 720].time) : null; return a && b ? (a / b - 1) * 100 : 0 };
  const th = +p.th, limK = +p.lim, wait = Math.round(+p.wait), f1 = +p.tp1 / 100, f2 = +p.tp2 / 100, f3 = Math.max(0, 1 - f1 - f2), useF = +p.filt !== 0;
  const zA = zigzag(c, atr, 4), zM = zigzag(c, atr, 10); let pend = null, pos = null; const trades = [], ev = {}, marks = [], texts = [];
  const closeTr = (i, why) => { trades.push({ ...pos, i1: i, why }); texts.push({ time: c[i].time, price: pos.dir > 0 ? c[i].high : c[i].low, text: rTxt(pos.real), col: pos.real >= 0 ? GR : RD, up: pos.dir > 0 }); pos = null };
  for(let i = 0; i < n; i++){ const b = c[i], nA = zA.step(i); zM.step(i);
    /* 1) 걸어 둔 주문과 보유 포지션을 이 봉에서 처리 (같은 봉에 손절과 익절이 모두 닿으면 손절 먼저로 봐요) */
    if(pos){ const d = pos.dir, adv = d > 0 ? b.low : b.high, fav = d > 0 ? b.high : b.low, part = (px, f) => { pos.real += f * (px - pos.ent) * d / pos.risk; pos.rem -= f };
      if((adv - pos.cur) * d <= 0){ const x = d > 0 ? Math.min(b.open, pos.cur) : Math.max(b.open, pos.cur); part(x, pos.rem); closeTr(i, pos.stage === 0 ? '손절' : pos.stage === 1 ? '본절' : 'TP1 손절') }
      else { if(pos.stage === 0 && (fav - pos.t1) * d >= 0){ part(pos.t1, f1); pos.stage = 1; ev[i] = { up: d > 0, msg: `TP1 익절 · 손절을 ${px(pos.ent, v)} (본절)로 옮기세요` } }
        if(pos.stage === 1 && (fav - pos.t2) * d >= 0){ part(pos.t2, f2); pos.stage = 2; ev[i] = { up: d > 0, msg: `TP2 익절 · 손절을 ${px(pos.t1, v)} (TP1)로 옮기세요` } }
        if(pos.stage === 2 && (fav - pos.t3) * d >= 0){ part(pos.t3, pos.rem); closeTr(i, 'TP3') }
        if(pos){ if(pos.stage >= 1) pos.cur = d > 0 ? Math.max(pos.cur, pos.ent) : Math.min(pos.cur, pos.ent); if(pos.stage >= 2) pos.cur = d > 0 ? Math.max(pos.cur, pos.t1) : Math.min(pos.cur, pos.t1);
          if(i - pos.bar >= Math.round(+p.max)){ part(b.close, pos.rem); closeTr(i, '시간 청산') } } } }
    else if(pend){ const d = pend.dir, adv = d > 0 ? b.low : b.high, fav = d > 0 ? b.high : b.low;
      if((adv - pend.lim) * d <= 0 && ((d > 0 ? Math.min(b.open, pend.lim) : Math.max(b.open, pend.lim)) - pend.P1) * d <= 0) pend = null;
      else if((adv - pend.lim) * d <= 0){ const ent = d > 0 ? Math.min(b.open, pend.lim) : Math.max(b.open, pend.lim); pos = { ...pend, ent, risk: Math.abs(ent - pend.P1), cur: pend.P1, stage: 0, rem: 1, real: 0, bar: i }; pend = null; sig[i] = d;
        marks.push({ time: b.time, price: d > 0 ? b.low : b.high, d, text: d > 0 ? '롱' : '숏' });
        if((adv - pos.cur) * d <= 0){ pos.real = -1; pos.rem = 0; closeTr(i, '손절') } }
      else if(i >= pend.exp || (fav - pend.P0) * d >= 0) pend = null }
    /* 2) 새 P2 확정 → 조건이 맞으면 지정가 */
    const ps = zA.ps; if(!(nA && ps.length >= 4)) continue; const qm = ps[ps.length - 4], q0 = ps[ps.length - 3], q1 = ps[ps.length - 2], q2 = ps[ps.length - 1], s = q2.hi ? -1 : 1, leg1 = (q1.p - q0.p) * s; if(!(leg1 > 0)) continue;
    const r2 = (q1.p - q2.p) * s / leg1; if(!(r2 < 1)) continue; const atr1 = atr[q1.b], prevL = (q0.p - qm.p) * -s; let m1 = -1e10, vs = 0, vn = 0; for(let k = q0.b; k <= q1.b; k++){ if(mh[k] != null) m1 = Math.max(m1, mh[k] * s); vs += vol[k]; vn++ }
    const avg = av500[q1.b] ?? av50[q1.b], v1 = vn && avg ? vs / vn / avg : null, mp = zM.ps, mDir = mp.length ? (mp[mp.length - 1].hi ? -1 : 1) : 0, dv = r => r == null ? null : s > 0 ? r : 100 - r;
    const pf = pFail(r2, s === mDir ? 1 : 0, atr1 ? leg1 / atr1 : null, prevL > 0 ? leg1 / prevL : null, dv(rsi[q1.b]), dv(rsi[i]), atr1 && m1 > -1e9 ? m1 / atr1 : null, v1), D = -s;
    if(pos || pend || !(pf >= th) || atr[i] == null) continue;
    if(useF && !(bR(i) * D > -(+p.btc) && atrp[i] != null && atrp[i] > +p.vol && r2 <= +p.r2)) continue;
    const C = b.close, P0 = q0.p, P1 = q1.p; if(!((C - P1) * D > 0 && (P0 - C) * D > 0)) continue; const lim = C - limK * atr[i] * D; if(!((P1 - lim) * D < 0)) continue;
    const lg = Math.abs(P1 - P0); if(((D > 0 ? b.high : b.low) - P0) * D >= 0) continue;
    pend = { dir: D, lim, exp: i + wait, P0, P1, P2: q2.p, b0: q0.b, b1: q1.b, b2: q2.b, t1: P0, t2: P0 + (+p.ext2) * lg * D, t3: P0 + (+p.ext3) * lg * D, sigBar: i, pf };
    ev[i] = { up: D > 0, msg: `${D > 0 ? '롱' : '숏'} 지정가 ${px(lim, v)} · 손절 ${px(P1, v)} · TP1 ${px(P0, v)} · 24시간 안에 체결 안 되면 취소` } }
  /* 3) 화면: 지금 대기·보유 중인 것만 박스와 가격표로, 지난 거래는 화살표와 결과(R)로 */
  const act = pos || pend, R = R1(), boxes = [], lines = [], segs = [], last = n - 1, volOk = atrp[last] != null && atrp[last] > +p.vol, br = bR(last), panel = [];
  const done = trades.length, win = trades.filter(t => t.real > 0).length, sum = trades.reduce((a, t) => a + t.real, 0);
  if(act){ const d = act.dir, eP = pos ? pos.ent : pend.lim, sP = pos ? pos.cur : pend.P1, risk = Math.abs(eP - act.P1), stage = pos ? pos.stage : 0, remF = stage === 0 ? 1 : stage === 1 ? 1 - f1 : f3, per = x => (x - eP) * d / risk, t0 = c[pos ? pos.bar : pend.sigBar].time;
    boxes.push({ t1: t0, t2: null, hi: Math.max(eP, act.t3), lo: Math.min(eP, act.t3), col: GR, a: .12 }, { t1: t0, t2: null, hi: Math.max(eP, sP), lo: Math.min(eP, sP), col: (sP - eP) * d > 0 ? '#26a69a' : RD, a: .16 });
    /* 본절로 올린 뒤에는 진입가와 손절이 같은 줄이라 글자를 하나만 써요 */
    lines.push({ t1: t0, t2: null, p: eP, col: OR, w: 2.2, label: sP === eP ? '' : `${d > 0 ? '▲ 롱' : '▼ 숏'} ${pos ? '진입' : '대기'} ${px(eP, v)}` }, { t1: t0, t2: null, p: sP, col: RD, w: 2.2, label: `${stage === 0 ? '손절' : (sP - eP) * d > 0 ? '손절 (이익 확정)' : '손절 = 진입가 (본절)'} ${px(sP, v)}  ${amt(per(sP) * remF, R)}` });
    if(stage < 1) lines.push({ t1: t0, t2: null, p: act.t1, col: GR, w: 2.2, label: `TP1 ${Math.round(f1 * 100)}% 익절 ${px(act.t1, v)}  ${amt(per(act.t1) * f1, R)}` });
    if(stage < 2) lines.push({ t1: t0, t2: null, p: act.t2, col: GR, w: 1.6, label: `TP2 ${Math.round(f2 * 100)}% 익절 ${px(act.t2, v)}  ${amt(per(act.t2) * f2, R)}` });
    lines.push({ t1: t0, t2: null, p: act.t3, col: GR, w: 1.6, label: `TP3 나머지 ${Math.round(f3 * 100)}% ${px(act.t3, v)}  ${amt(per(act.t3) * f3, R)}` });
    segs.push({ t1: c[act.b0].time, p1: act.P0, t2: c[act.b1].time, p2: act.P1, col: GY, w: 2 }, { t1: c[act.b1].time, p1: act.P1, t2: c[act.b2].time, p2: act.P2, col: GY, w: 2 });
    [['P0', act.b0, act.P0, d > 0], ['P1', act.b1, act.P1, d < 0], ['P2', act.b2, act.P2, d > 0]].forEach(([t, bi, pr, up]) => texts.push({ time: c[bi].time, price: pr, text: t, col: WH, up, bg: 'rgba(90,98,115,.9)' }));
    const dirT = d > 0 ? '롱' : '숏', todo = pos ? (stage === 0 ? `${dirT} 보유 중 · 손절·TP 주문 유지` : stage === 1 ? `TP1 익절 완료 · 손절을 ${px(sP, v)} (본절)로` : `TP2 익절 완료 · 손절을 ${px(sP, v)} (TP1)로`) : `${dirT} 지정가 ${px(eP, v)}에 주문 걸기`;
    panel.push(['지금 할 일', todo, pos ? '#ffd54f' : OR], ['진입가', px(eP, v), OR], ['손절', `${px(sP, v)}  (${amt(per(sP) * remF, R)})`, RD], [`TP1 ${Math.round(f1 * 100)}%`, stage >= 1 ? '완료' : `${px(act.t1, v)}  (${amt(per(act.t1) * f1, R)})`, GR], [`TP2 ${Math.round(f2 * 100)}%`, stage >= 2 ? '완료' : `${px(act.t2, v)}  (${amt(per(act.t2) * f2, R)})`, GR], [`TP3 ${Math.round(f3 * 100)}%`, `${px(act.t3, v)}  (${amt(per(act.t3) * f3, R)})`, GR]);
    if(R) panel.push(['주문 수량', `${(R / risk).toPrecision(4)} 개  (위험 $${R.toFixed(2)})`, WH]) }
  else panel.push(['지금 할 일', useF && !volOk ? '진입 금지 · 코인이 너무 조용해요' : '할 일 없음 · 신호 대기', GY]);
  const why = !volOk ? ` (변동성 ${atrp[last] == null ? '봉 부족' : atrp[last].toFixed(2) + '%'})` : ` (BTC 30일 ${br.toFixed(1)}%)`, lOk = !useF || (br > -(+p.btc) && volOk), sOk = !useF || (br < +p.btc && volOk);
  panel.push(['롱 신호', lOk ? '받음' : '안 받음' + why, lOk ? GR : RD], ['숏 신호', sOk ? '받음' : '안 받음' + why, sOk ? GR : RD], ['불러온 봉 기준', done ? `${done}거래 · 이긴 거래 ${win} · 합계 ${rTxt(sum)}` : n < 760 ? '봉이 모자라요. 차트를 왼쪽으로 넘겨 주세요' : '끝난 거래 없음', GY]);
  if(!R) panel.push(['금액으로 보기', 'Ctrl+K → 위험 설정에 계좌를 넣어요', GY]);
  const e = ev[n - 2]; return { x: [], _sh:{ boxes, lines, segs, marks: marks.slice(-60), texts: texts.slice(-70), panel }, _sig: sig, _ev: e ? { t: c[n - 2].time, ...e } : null, _trades: trades };
}

/* ───────── ② 추세 돌파 v4 (롱 전용) ───────── */
function trend(c, p, st, v){
  const n = c.length, sig = new Array(n).fill(0); if(n < 3) return { h: [], l: [], _sh:{}, _sig: sig }; const int = c[1].time - c[0].time;
  if(int !== 86400 && int !== 43200) return { h: [], l: [], _sh:{ panel:[['추세 돌파', '일봉 · 12시간봉 전용이에요', RD], ['할 일', '차트를 1D 또는 12H로 바꿔 주세요', WH]] }, _sig: sig };
  const N = Math.round(+p.n), X = Math.round(+p.x), K = +p.k, a = sma(trueRange(c), 20), tp1R = +p.tp1r, tp1P = +p.tp1p / 100, tp2R = +p.tp2r, useReg = +p.reg !== 0, maN = Math.round(+p.ma);
  /* BTC가 100일 평균선 아래면 새 진입은 쉬어요 (일봉 기준) */
  const B = useReg ? btc('1d', v) : null, up = {}; if(B){ const cs = B.rows.map(r => r[1]); let s = 0; B.rows.forEach((r, i) => { s += cs[i]; if(i >= maN) s -= cs[i - maN]; if(i >= maN - 1) up[Math.floor(r[0] / 86400)] = cs[i] > s / maN }) }
  const mOk = i => { if(!useReg) return true; const x = up[Math.floor(c[i].time / 86400) - (int === 43200 && c[i].time % 86400 === 0 && i < n - 1 ? 1 : 0)]; return x == null ? true : x };
  const H = new Array(n).fill(null), L = new Array(n).fill(null); let S = 0, e = null, sp = null, rk = null, rem = 1, real = 0, tk = 0, skip = false, eBar = 0; const trades = [], marks = [], texts = [], segs = [], ev = {};
  for(let i = 0; i < n; i++){ const b = c[i]; if(i >= N){ let m = -Infinity; for(let k = i - N; k < i; k++) m = Math.max(m, c[k].high); H[i] = m } if(i >= X){ let m = Infinity; for(let k = i - X; k < i; k++) m = Math.min(m, c[k].low); L[i] = m }
    if(S === 1){ e = b.open; sp = e - rk; S = 2; rem = 1; real = 0; tk = 0; eBar = i; if(!skip){ sig[i - 1] = 1; marks.push({ time: b.time, price: b.low, d: 1, text: '매수' }) } }
    if(S === 2){ let ex = null, kind = 0;
      if(b.low <= sp){ ex = Math.min(sp, b.open); kind = 1 }
      else { if(tk === 0 && b.high >= e + tp1R * rk){ const p1 = Math.max(e + tp1R * rk, b.open), f = Math.min(tp1P, rem); real += f * (p1 - e) / rk; rem -= f; tk = 1; if(+p.be !== 0) sp = Math.max(sp, e); if(!skip){ ev[i] = { up: true, msg: `1차 익절 ${Math.round(tp1P * 100)}%${+p.be !== 0 ? ' · 손절을 본절로' : ''}` }; texts.push({ time: b.time, price: b.high, text: '1차 익절', col: AQ, up: true }) } }
        if(tk === 1 && b.high >= e + tp2R * rk){ tk = 2; if(!skip) texts.push({ time: b.time, price: b.high, text: '2차 목표', col: AQ, up: true }) }
        if(rem <= 0.0001){ ex = b.close; kind = 3 } else if(L[i] != null && b.close < L[i]){ ex = b.close; kind = 2 } }
      if(kind){ real += rem * (ex - e) / rk; S = 0; if(!skip){ trades.push({ i0: eBar, i1: i, e, real, kind }); ev[i] = { up: false, msg: `${kind === 1 ? (real >= 0 ? '손절선 정리' : '손절') : '청산'} · 최종 ${rTxt(real)}` };
          texts.push({ time: b.time, price: b.high, text: `${kind === 1 ? (real >= 0 ? '정리' : '손절') : '청산'} ${rTxt(real)}`, col: real >= 0 ? GR : RD, up: true });
          segs.push({ t1: c[eBar].time, p1: e, t2: b.time, p2: e, col: WH, w: 1, a: .6 }) } } }
    else if(S === 0 && H[i] != null && b.close > H[i] && a[i] != null){ S = 1; rk = K * a[i]; skip = !mOk(i); if(skip) texts.push({ time: b.time, price: b.high, text: '하락장이라 쉼', col: GY, up: true }); else ev[i] = { up: true, msg: `매수 신호 · 다음 봉 시가에 매수 · 예상 손절 ${px(b.close - rk, v)}` } } }
  const last = n - 1, R = R1(), lines = [], boxes = [], panel = [], hold = S === 2 && !skip, mk = mOk(last), b = c[last], pick = arr => { const o = []; for(let i = 0; i < n; i++) if(arr[i] != null) o.push({ time: c[i].time, value: arr[i] }); return o };
  if(hold){ const t0 = c[eBar].time, pnl = real + rem * (b.close - e) / rk; boxes.push({ t1: t0, t2: null, hi: Math.max(e, b.close), lo: Math.min(e, b.close), col: b.close >= e ? GR : RD, a: .1 });
    lines.push({ t1: t0, t2: null, p: e, col: WH, w: 1.2, label: `진입 ${px(e, v)}` }, { t1: t0, t2: null, p: sp, col: RD, w: 2, label: `손절선 ${px(sp, v)}` });
    if(tk < 1) lines.push({ t1: t0, t2: null, p: e + tp1R * rk, col: AQ, w: 2, label: `1차 익절 ${px(e + tp1R * rk, v)} (${Math.round(tp1P * 100)}% 팔기)` }); if(tk < 2) lines.push({ t1: t0, t2: null, p: e + tp2R * rk, col: AQ, w: 1.2, a: .6, label: `2차 목표 ${px(e + tp2R * rk, v)}` });
    panel.push(['보유 중', tk === 0 ? `하늘색 선에 닿으면 ${Math.round(tp1P * 100)}% 익절 · 빨간 선에 닿으면 손절` : '남은 물량은 빨간 선에 닿거나 주황 선 아래로 마감하면 정리', '#64b5f6'], ['지금 손익', amt(pnl, R), pnl >= 0 ? GR : RD], ['손절가', px(sp, v), RD]) }
  else if(S === 1 && !skip) panel.push(['매수 신호', '다음 봉이 시작할 때 매수', GR], ['예상 손절가', px(b.close - rk, v) + ' 근처', RD], ...(R ? [['살 수량', `${(R / rk).toPrecision(4)} 개 (약 $${(R / rk * b.close).toFixed(0)}어치)`, WH]] : []));
  else if(S !== 0 && skip) panel.push(['쉬는 중', '신호가 났을 때 하락장이어서 이번 거래는 건너뛰어요', GY]);
  else if(!mk) panel.push(['하락장: 쉬기', 'BTC가 평균선 위로 올 때까지 새 진입 없음', RD]);
  else panel.push(['기다림', '종가가 돌파선(초록) 위로 마감하면 신호', GY]);
  panel.push(['시장', mk ? `상승장 (BTC가 ${maN}일 평균 위)` : `하락장 (BTC가 ${maN}일 평균 아래)`, mk ? GR : RD], ['한 번 손절', R ? `−$${R.toFixed(2)} (이게 1R)` : '1R · Ctrl+K → 위험 설정에 계좌를 넣으면 금액으로', WH]);
  const done = trades.length, win = trades.filter(t => t.real > 0).length, sum = trades.reduce((s, t) => s + t.real, 0); panel.push(['불러온 봉 기준', done ? `${done}거래 · 이긴 거래 ${win} · 합계 ${rTxt(sum)}` : '끝난 거래 없음', GY]);
  const x = ev[n - 2]; return { h: pick(H), l: pick(L), _sh:{ boxes, lines, segs, marks: marks.slice(-60), texts: texts.slice(-80), panel }, _sig: sig, _ev: x ? { t: c[n - 2].time, ...x } : null, _trades: trades };
}

const evAlert = r => r && r._ev ? { t: r._ev.t, up: r._ev.up, msg: r._ev.msg } : null;
DEFS.EFADE = { label:'엘리어트 페이드 v2.2 (1시간봉)', overlay:true, params:{ th:50, lim:0.5, wait:24, max:300, filt:1, btc:10, vol:1.11, r2:0.9, tp1:50, tp2:25, ext2:0.618, ext3:1 }, colors:['rgba(0,0,0,0)'], series:[{ key:'x', type:'line', name:'' }], fill:SH, title:() => '엘리어트 페이드', calc: fade, alert: evAlert };
DEFS.TBREAK = { label:'추세 돌파 v4 (일봉 · 12시간봉)', overlay:true, params:{ n:20, x:10, k:2, reg:1, ma:100, tp1r:3, tp1p:33, be:1, tp2r:6 }, colors:[GR, OR], series:[{ key:'h', type:'line', name:'돌파선' }, { key:'l', type:'line', name:'청산선' }], width:2, fill:SH, title:p => `추세 돌파 ${p.n}/${p.x}`, calc: trend, alert: evAlert };
const M = { EFADE:['내 지표', '1시간봉 파동 세 점(P0·P1·P2)에서 P0 쪽으로 되돌아가는 자리를 지정가로 잡고, TP1·TP2·TP3로 나눠 익절'], TBREAK:['내 지표', '종가가 최근 20봉 고점 위로 마감하면 다음 봉 시가 매수. 손절은 2×ATR, 종가가 10봉 저점 아래로 마감하면 청산'] };
Object.entries(M).forEach(([k, m]) => { DEFS[k].cat = m[0]; DEFS[k].desc = m[1]; LC.IND.META[k] = m });
Object.assign(PARAM_LABEL, { th:'진입 기준 P(P0 이탈) ≥ %', lim:'지정가 거리 (ATR 배수)', wait:'지정가 대기 봉 수', max:'최대 보유 봉 수', filt:'상황 필터 (1=켬, 0=끔)', btc:'BTC 30일 역방향 한도 %', vol:'최소 30일 평균 봉폭 %', r2:'최대 되돌림 (1파 대비)', tp1:'TP1에서 익절할 %', tp2:'TP2에서 익절할 %', ext2:'TP2 = P0 너머 1파의 몇 배', ext3:'TP3 = P0 너머 1파의 몇 배',
  n:'돌파 기준 봉 수', x:'청산 기준 봉 수', k:'손절 거리 (ATR 배수)', reg:'BTC 하락장엔 쉬기 (1=켬)', tp1r:'1차 익절 (손절 폭의 몇 배)', tp1p:'1차 익절 때 파는 %', be:'1차 익절 뒤 본절로 (1=켬)', tp2r:'2차 목표 (손절 폭의 몇 배)' });
Object.assign(LC.IND.GUIDE, {
  EFADE:{ tf:'1시간봉 전용이에요. 다른 분봉에서는 안내만 뜨고 계산하지 않아요. 알트코인용이고, 30일 평균을 쓰기 때문에 봉이 760개쯤은 불러와져 있어야 해요.',
    col:[[OR, '주황 = 진입가 (지정가 대기 또는 체결)'], [GR, '초록 = 익절 구간. TP1(P0) → TP2 → TP3 순서로 나눠 익절'], [RD, '빨강 = 손절. TP1 뒤에는 본절로, TP2 뒤에는 TP1로 올라가요'], [GY, '회색 선과 P0·P1·P2 = 지금 보는 파동 세 점'], [WH, '화살표와 +0.8R 같은 글자 = 지난 거래의 진입과 결과']],
    sig:'왼쪽 위 상태판의 "지금 할 일"만 따라가면 돼요. 새 신호가 뜨면 지정가를 걸고, 24봉 안에 체결이 안 되거나 체결 전에 P0에 닿으면 취소해요. 손절은 P1, TP1은 P0예요. 같은 봉에 손절과 익절이 모두 닿으면 손절로 계산해요.',
    by:'직접 만든 Elliott Fade v2.2의 A 셋업 (모델 계수는 "2022까지 학습"). B 스프링 셋업과 4H 스윙 목표, ATR 추적 청산은 아직 안 옮겼어요' },
  TBREAK:{ tf:'일봉(1D)과 12시간봉(12H) 전용이에요. 다른 분봉에서는 안내만 떠요.',
    col:[[GR, '초록 선 = 돌파선. 종가가 이 위로 마감하면 매수 신호'], [OR, '주황 선 = 청산선. 종가가 이 아래로 마감하면 정리'], [RD, '빨간 선 = 손절선. 닿으면 남은 물량 전부 정리'], [WH, '흰 선 = 내 진입 가격'], [AQ, '하늘색 선 = 익절선. 닿으면 일부 팔고 손절을 올려요'], [GR, '옅은 초록·빨강 상자 = 보유 중이고 수익·손실']],
    sig:'신호가 난 봉이 마감하면 다음 봉 시가에 매수해요. BTC가 100일 평균선 아래면 새 진입은 쉬어요. 상태판에 지금 할 일과 한 번 손절 금액(1R)이 나와요.',
    by:'직접 만든 추세 돌파 v4. 34개 코인을 한눈에 보는 표와 동시 보유 5개 제한은 아직 안 옮겼어요' } });
if(LC.bt) ['EFADE', 'TBREAK'].forEach(k => { const d = DEFS[k]; LC.bt.STRATS['i_' + k] = { name:'내 지표: ' + d.label, ind:k, desc:'신호(체결) 자리만 가져와요. 청산은 백테스트 창의 손절·목표 값으로 계산돼서 원래 규칙의 분할 익절과는 달라요. 원래 규칙대로의 결과는 차트 상태판의 "불러온 봉 기준"을 보세요.', params: [], sig:(c) => d.calc(c, d.params, {})._sig } });
if(LC.indPick){ LC.indPick.PRESETS.push({ name:'내 지표 · 엘리어트 페이드', desc:'1시간봉에서 켜세요. 상태판의 "지금 할 일"을 따라가요.', builtin:true, inds:[{ key:'VOL' }, { key:'EFADE' }] }, { name:'내 지표 · 추세 돌파', desc:'일봉이나 12시간봉에서 켜세요.', builtin:true, inds:[{ key:'VOL' }, { key:'TBREAK' }] });
  Object.assign(LC.indPick.TAGS, { '내 지표':['EFADE', 'TBREAK'], '페이드':['EFADE'], '엘리어트':['EW', 'EFADE'], '돌파':['TBREAK', 'ORB', 'DC', 'SQZ', 'RVOL'], '추세 돌파':['TBREAK'], '터틀':['TBREAK'] }) }
})();
