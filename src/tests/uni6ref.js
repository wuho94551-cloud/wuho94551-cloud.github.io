/* 통합 타점 v6.1 원본(파인 스크립트)을 위에서부터 한 줄씩 그대로 옮겨 적은 계산. 사이트의 계산(js/ind17.js)이 원본과 같은지 견주는 시험에만 써요.
   사이트 코드를 가져다 쓰지 않고, 빠르기보다 원본과 나란히 읽히는 쪽으로 적었어요. C = 차트 봉 { time(초), open, high, low, close, volume }, 마지막 봉은 진행 중인 봉(barstate.isconfirmed = false)이에요 */
'use strict';
(() => {
const na = x => x === null || x === undefined || Number.isNaN(x), nz = x => na(x) ? 0 : x, NA = NaN, DAY = 86400;
const hi = (a, i, n) => i < n - 1 ? NA : Math.max(...a.slice(i - n + 1, i + 1)), lo = (a, i, n) => i < n - 1 ? NA : Math.min(...a.slice(i - n + 1, i + 1)), sma = (a, i, n) => i < n - 1 ? NA : a.slice(i - n + 1, i + 1).reduce((x, y) => x + y, 0) / n;
const trOf = B => B.map((b, i) => i ? Math.max(b.high - b.low, Math.abs(b.high - B[i - 1].close), Math.abs(b.low - B[i - 1].close)) : b.high - b.low);
const rma = (a, n) => { let r = NA; return a.map((x, i) => { if(i === n - 1) r = sma(a, i, n); else if(i >= n) r = (r * (n - 1) + x) / n; return r }) };
/* request.security가 보는 큰 봉: 차트 봉을 시각으로 묶은 것 */
const tfOf = (C, len) => { const M = new Map(); C.forEach(b => { const t = Math.floor(b.time / len) * len, q = M.get(t); if(q){ q.high = Math.max(q.high, b.high); q.low = Math.min(q.low, b.low); q.close = b.close; q.volume += b.volume } else M.set(t, { time: t, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume }) }); return [...M.values()] };

/* f_box(): 돌려주는 줄은 이 봉에서의 값. 부르는 쪽이 [1]을 붙여요 */
function fBox(B, n, hMax){
  const H = B.map(b => b.high), L = B.map(b => b.low), V = B.map(b => b.volume), A = rma(trOf(B), 14), out = [];
  let pU = 0, tU = NA, bU = NA, xU = NA, yU = NA, iU = 0, rU = 0, zU = NA, pD = 0, tD = NA, bD = NA, xD = NA, yD = NA, iD = 0, rD = 0, zD = NA;
  for(let i = 0; i < B.length; i++){ const { high, low, close, volume, time } = B[i], hh = hi(H, i, n), ll = lo(L, i, n), top = i ? hi(H, i - 1, n) : NA, bot = i ? lo(L, i - 1, n) : NA, a = A[i], vp = i ? sma(V, i - 1, 20) : NA, rv = nz(vp) > 0 ? volume / vp : 0; let sg = 0, sr = NA, lv = NA, eg = NA, zt = NA;
    if(!na(top) && !na(bot) && !na(a)){ const bh = top - bot, hp = bh / bot * 100, ok = hp >= 1.0 && hp <= hMax; let fU = false, fD = false;
      if(pU === 1){ xU = Math.max(xU, high); yU = Math.min(yU, low); if(xU > tU + 0.5 * (tU - bU) || i - iU >= 3) pU = 0; else if(close < tU){ pU = 2; rU = i } }
      else if(pU === 2){ yU = Math.min(yU, low); if(close > xU){ sg = 1; sr = yU; lv = xU; eg = tU; zt = zU; pU = 0; fU = true } else if(i - rU > 12 || close < bU) pU = 0 }
      if(pU === 0 && !fU && ok && high > top && high <= top + 0.5 * bh){ pU = 1; tU = top; bU = bot; xU = high; yU = low; iU = i; zU = time; if(close < top){ pU = 2; rU = i } }
      if(pD === 1){ xD = Math.min(xD, low); yD = Math.max(yD, high); if(xD < bD - 0.5 * (tD - bD) || i - iD >= 3) pD = 0; else if(close > bD){ pD = 2; rD = i } }
      else if(pD === 2){ yD = Math.max(yD, high); if(close < xD){ sg = -1; sr = yD; lv = xD; eg = bD; zt = zD; pD = 0; fD = true } else if(i - rD > 12 || close > tD) pD = 0 }
      if(pD === 0 && !fD && ok && low < bot && low >= bot - 0.5 * bh){ pD = 1; tD = top; bD = bot; xD = low; yD = high; iD = i; zD = time; if(close > bot){ pD = 2; rD = i } } }
    out.push({ time, sg, sr, lv, eg, zt, a, rv, close, pU, xU, pD, xD }) }
  return out }

/* BD = BTC 일봉, sec = 차트 봉의 길이, u = 입력값 (이름은 원본 그대로) */
function run(C, BD, sec, u){
  const okT = sec <= 86400, ok4 = sec <= 14400 && 14400 % sec === 0, ok1 = sec <= 3600 && 3600 % sec === 0, D = tfOf(C, DAY), dH = D.map(b => b.high), dL = D.map(b => b.low), dT = trOf(D), dIx = new Map(D.map((b, i) => [b.time, i])), bC = BD.map(b => b.close), B4 = ok4 ? tfOf(C, 14400) : [], B1 = ok1 ? tfOf(C, 3600) : [], X4 = fBox(B4, u.boxN, 15), X1 = fBox(B1, u.boxN, 8), i4 = new Map(B4.map((b, i) => [b.time, i])), i1 = new Map(B1.map((b, i) => [b.time, i])), V = C.map(b => b.volume);
  const onL4 = u.useL4 && (u.inTop || u.outL4), dm = new Map(), dayV = d => { if(dm.has(d)) return dm.get(d); const k = dIx.get(d); let j = -1; BD.forEach((b, i) => { if(b.time < d) j = i }); const bMa = j < 0 ? NA : sma(bC, j, 100), g = (f, a, i, n) => i < 0 ? NA : f(a, i, n), x = { dCl: k ? D[k - 1].close : NA, dHiP: g(hi, dH, k - 2, u.entN), dHiN: g(hi, dH, k - 1, u.entN), dLoP: g(lo, dL, k - 2, u.exN), dLoN: g(lo, dL, k - 1, u.exN), dAtr: g(sma, dT, k - 1, 20), dR30: k >= 31 ? D[k - 1].close / D[k - 31].close - 1 : NA, dRLo: g(lo, dL, k - 1, u.refN), dRHi: g(hi, dH, k - 1, u.refN), btcUp: nz(bMa) > 0 && bC[j] > bMa }; dm.set(d, x); return x };
  let pT = null, p4 = null, p1 = null, pW = null, tHeld = false, ar4p = NA, ar1p = NA, r30prev = NA, m4p = NA, m1p = NA, last = null; const done = [], log = [], marks = [], lines = [];
  const open = (k, d, w, e, s, r1, r2, tEnd, tE2, b, i) => { const rk = (e - s) * d, p = { k, d, e, s0: s, s, rk, t1: r1 > 0 ? e + d * r1 * rk : NA, t2: r2 > 0 ? e + d * r2 * rk : NA, real: 0, rem: 1, took: false, b0: i, tm0: b.time, tEnd, tE2, wk: w, bms: k === 1 ? 14400 : 3600, mk: -1 }; log.push(['in', k, d, w, b.time]); return p };
  const fin = (p, ev, xp, b) => { const R = p.real + p.rem * (xp - p.e) * p.d / p.rk - u.feeP / 100 * p.e / p.rk; done.push({ k: p.k, d: p.d, wk: p.wk, t0: p.tm0, t: b.time, e: p.e, s0: p.s0, rk: p.rk, half: p.took, ev, xp, R }); log.push(['end', p.k, p.d, p.wk, b.time]) };
  const fRun = (p, b, conf) => { let ev = 0, xp = NA; const adv = p.d > 0 ? b.low : b.high, fav = p.d > 0 ? b.high : b.low;
    if((adv - p.s) * p.d <= 0){ xp = p.d > 0 ? Math.min(p.s, b.open) : Math.max(p.s, b.open); ev = p.took ? 2 : 1 }
    else { if(!p.took && !na(p.t1) && (fav - p.t1) * p.d >= 0){ const h1 = p.d > 0 ? Math.max(p.t1, b.open) : Math.min(p.t1, b.open); p.real += 0.5 * (h1 - p.e) * p.d / p.rk; p.rem -= 0.5; p.took = true; p.s = p.d > 0 ? Math.max(p.s, p.e) : Math.min(p.s, p.e); log.push(['tp', p.k, p.d, p.wk, b.time]) }
      if((p.took || na(p.t1)) && !na(p.t2) && (fav - p.t2) * p.d >= 0){ xp = p.d > 0 ? Math.max(p.t2, b.open) : Math.min(p.t2, b.open); ev = 3 } else if(!na(p.tEnd) && conf && b.time + sec >= p.tEnd){ xp = b.close; ev = 4 } }
    return [ev, xp] };
  const late = (p, b) => { if(!p || na(p.tE2)) return 0; const x = (b.close - p.e) * p.d / p.rk; return p.took ? 5 : b.time + sec > p.tE2 ? 4 : x < -0.25 ? 2 : x > 0.5 ? 3 : 1 }, dOf = p => p ? p.d : 0;
  for(let i = 0; i < C.length; i++){ const b = C[i], conf = i < C.length - 1, day = Math.floor(b.time / DAY) * DAY, newD = i > 0 && day !== Math.floor(C[i - 1].time / DAY) * DAY, dw = new Date(b.time * 1000).getUTCDay(), isWk = dw === 6 || dw === 0, V1 = dayV(day), { dCl, dHiP, dHiN, dLoP, dLoN, dAtr, dR30, dRLo, dRHi, btcUp } = V1, r30P = r30prev;
    const at = (X, M, len) => { const j = M.get(Math.floor(b.time / len) * len); return j >= 1 ? X[j - 1] : null }, g4 = ok4 ? at(X4, i4, 14400) : null, g1 = ok1 ? at(X1, i1, 3600) : null, m4 = g4 ? g4.time : NA, m1 = g1 ? g1.time : NA, new4 = ok4 && nz(m4 - m4p) !== 0, new1 = ok1 && nz(m1 - m1p) !== 0; m4p = m4; m1p = m1;
    const dirOk = (r, d) => !u.useDir || nz(r) * d > 0, pass = g => g.sg !== 0 && g.a / g.close * 100 >= 0.05 && dirOk(r30P, g.sg) && !(u.useWk && isWk) && g.rv >= u.volX, go4 = new4 && pass(g4) && (g4.sg > 0 ? onL4 : u.useS4), go1 = new1 && pass(g1) && g1.sg < 0 && u.useS1;
    if(newD && okT){ const was = tHeld; if(pT && dCl < dLoP){ fin(pT, 5, b.open, b); pT = null } else if(!pT && !was && u.useT && dCl > dHiP && nz(dAtr) > 0 && (!u.useBtc || btcUp)) pT = open(0, 1, false, b.open, b.open - u.atrK * dAtr, u.tWin ? 1 : 0, 0, NA, NA, b, i); tHeld = !!pT }
    const kT1 = u.kWin ? 1 : 0, grade = (d, e, rk) => { const x = (d < 0 ? dRLo : dRHi) - e; return x * d < u.refR * rk };
    if(go4){ const g = g4.sg, st = g4.sr - g * 0.25 * g4.a, rk = (b.open - st) * g, op = dOf(pT) === -g || dOf(p4) === -g || dOf(p1) === -g; if(rk > 0 && !(u.skipOp && op)){ const nr = grade(g, b.open, rk); if(nr && !p4) p4 = open(1, g, false, b.open, st, kT1, u.tp2R, b.time + u.maxB * 14400, b.time + 6 * 14400, b, i); if(!nr && !pW && u.useWeak) pW = open(1, g, true, b.open, st, kT1, u.tp2R, b.time + u.maxB * 14400, NA, b, i) } }
    if(go1){ const g = g1.sg, st = g1.sr - g * 0.25 * g1.a, rk = (b.open - st) * g, op = dOf(pT) === -g || dOf(p4) === -g || dOf(p1) === -g; if(rk > 0 && !(u.skipOp && op)){ const nr = grade(g, b.open, rk); if(nr && !p1) p1 = open(2, g, false, b.open, st, kT1, u.tp2R, b.time + u.maxB * 3600, b.time + 6 * 3600, b, i); if(!nr && !pW && u.useWeak) pW = open(2, g, true, b.open, st, kT1, u.tp2R, b.time + u.maxB * 3600, NA, b, i) } }
    if(pT){ const [ev, xp] = fRun(pT, b, conf); if(ev > 0){ fin(pT, ev, xp, b); pT = null } } if(p4){ const [ev, xp] = fRun(p4, b, conf); if(ev > 0){ fin(p4, ev, xp, b); p4 = null } } if(p1){ const [ev, xp] = fRun(p1, b, conf); if(ev > 0){ fin(p1, ev, xp, b); p1 = null } } if(pW){ const [ev, xp] = fRun(pW, b, conf); if(ev > 0){ fin(pW, ev, xp, b); pW = null } }
    const vaPrv = i ? sma(V, i - 1, 20) : NA, lowV = nz(vaPrv) > 0 && b.volume < 0.7 * vaPrv, mark = (p, v) => { if(u.useE && sec <= 900 && lowV && v === 1 && conf && (b.close - b.open) * p.d < 0){ const slot = Math.trunc((b.time - p.tm0) / p.bms); if(slot > p.mk){ p.mk = slot; marks.push([b.time, p.k, p.d]) } } }; mark(p4, late(p4, b)); mark(p1, late(p1, b));
    const arm = (ok, pU, pD, onL, onS) => { const dL = onL && dirOk(dR30, 1), dS = onS && dirOk(dR30, -1); return !ok ? 0 : dL && pU === 2 ? 1 : dS && pD === 2 ? -1 : dL && pU === 1 ? 2 : dS && pD === 1 ? -2 : 0 }, ar4 = arm(ok4 && !p4, g4 ? g4.pU : 0, g4 ? g4.pD : 0, onL4, u.useS4), ar1 = arm(ok1 && !p1, 0, g1 ? g1.pD : 0, false, u.useS1);
    if(new4 && Math.abs(ar4) === 1 && ar4 !== ar4p) log.push(['rdy', 1, ar4, false, b.time]); if(new1 && ar1 === -1 && ar1 !== ar1p) log.push(['rdy', 2, ar1, false, b.time]); ar4p = ar4; ar1p = ar1; r30prev = dR30;
    const upL = onL4 && ok4 && nz(dR30) > 0, dnL = ok4 && nz(dR30) < 0 && (u.useS4 || (u.useS1 && ok1)); lines.push([okT ? (u.useT && !pT && (!u.useBtc || btcUp) ? dHiN : upL ? dRHi : NA) : NA, dnL ? dRLo : NA, u.useT && okT && pT ? dLoN : NA]);
    last = { ar4, ar1, lt4: late(p4, b), lt1: late(p1, b) } }
  return { done, log, marks, lines, pos: [pT, p4, p1, pW].filter(Boolean), last } }
module.exports = { run, tfOf };
})();
