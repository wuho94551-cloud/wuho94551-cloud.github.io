/* 통합 타점 v5.2 원본(파인 스크립트)을 위에서부터 한 줄씩 그대로 옮겨 적은 계산. 사이트의 계산(js/ind13.js)이 원본과 같은지 견주는 시험에만 써요.
   사이트 코드를 가져다 쓰지 않고, 빠르기보다 원본과 나란히 읽히는 쪽으로 적었어요. 봉은 모두 마감된 봉이에요: { time(초), open, high, low, close } */
'use strict';
(() => {
const na = x => x === null || x === undefined || Number.isNaN(x), NA = NaN;
const H4 = 14400, H1 = 3600, DAY = 86400, day = t => Math.floor(t / DAY), dow = t => new Date(t * 1000).getUTCDay();
const smaAt = (a, i, n) => { if(i < n - 1) return NA; let s = 0; for(let k = i - n + 1; k <= i; k++) s += a[k]; return s / n };
const minAt = (a, i, n) => { if(i < n - 1) return NA; let m = a[i]; for(let k = i - n + 1; k < i; k++) if(a[k] < m) m = a[k]; return m };
const maxAt = (a, i, n) => { if(i < n - 1) return NA; let m = a[i]; for(let k = i - n + 1; k < i; k++) if(a[k] > m) m = a[k]; return m };
const trOf = B => B.map((b, i) => i ? Math.max(b.high - b.low, Math.abs(b.high - B[i - 1].close), Math.abs(b.low - B[i - 1].close)) : b.high - b.low);
const rma = (a, n) => { const o = []; let r = NA; a.forEach((x, i) => { if(i === n - 1){ let s = 0; for(let k = 0; k < n; k++) s += a[k]; r = s / n } else if(i >= n) r = (r * (n - 1) + x) / n; o.push(r) }); return o };
const rsi = (c, n) => { const u = [], d = []; for(let i = 1; i < c.length; i++){ u.push(Math.max(c[i] - c[i - 1], 0)); d.push(Math.max(c[i - 1] - c[i], 0)) } const U = rma(u, n), D = rma(d, n); return c.map((_, i) => i < n ? NA : D[i - 1] === 0 ? 100 : U[i - 1] === 0 ? 0 : 100 - 100 / (1 + U[i - 1] / D[i - 1])) };
/* ta.pivothigh(high, 4, 4): 왼쪽 네 봉보다 낮지 않고 오른쪽 네 봉보다 높은 봉 (같은 값은 왼쪽만 허용) */
const pivot = (a, i, s) => { const m = i - 4; if(m < 4) return NA; for(let k = 1; k <= 4; k++){ if((a[m - k] - a[m]) * s > 0) return NA; if((a[m + k] - a[m]) * s >= 0) return NA } return a[m] };

/* f_btc() · f_lagOf(): d일에 쓰는 값. N이 붙은 값(오늘 종가 기준)은 다음 날의 값과 같아요 */
const daily = (BD, ALTS) => d => { const upto = R => { let k = R.length - 1; while(k >= 0 && R[k].time >= d * DAY) k--; return k }, k = upto(BD), C = BD.map(b => b.close), cl = k < 0 ? NA : C[k], m50 = smaAt(C, k, 50), m100 = smaAt(C, k, 100), m200 = smaAt(C, k, 200), lo30 = minAt(C, k, 30), r30 = k >= 30 ? C[k] / C[k - 30] - 1 : NA;
  let s = 0, n = 0; ALTS.forEach(R => { const j = upto(R); if(j >= 30){ s += R[j].close / R[j - 30].close; n++ } }); const alt = n >= 3 && !na(r30) && r30 > -1 ? s / n / (r30 + 1) - 1 : NA;
  return { btcUp: cl > m100, btcLow: !na(lo30) && cl <= lo30 * 1.0001, regime: na(m200) ? 0 : cl > m50 ? (cl > m200 ? 2 : 1) : (cl > m200 ? 3 : 4), altRel: alt, altLag: !na(alt) && alt < -0.04, bR30: r30 } };

/* scan(): 4시간봉마다 추세돌파 재료 · 엘리엇 주문 · 파동 */
function scan(B, mt){
  const tr = trOf(B), atr14 = rma(tr, 14), lows = B.map(b => b.low), highs = B.map(b => b.high), out = [];
  let dH = [], dL = [], dC = [], dT = [], cH = NA, cLo = NA, cC = NA, dCl = NA, dHiP = NA, dLoP = NA, dAtr = NA, dR30 = NA, dHiN = NA, dLoN = NA;
  let z = 0, ep = NA, eLo = NA, eHi = NA, pA = NA, pB = NA, pC = NA, pv = [], lowCtx = false, o1 = null, o2 = null, o3 = null, o4 = null, o7 = null; const bwP = [], bwT = [];
  const lo = (a, i0, i1) => Math.min(...a.slice(i0, i1 + 1)), hi = (a, i0, i1) => Math.max(...a.slice(i0, i1 + 1)), sum = (a, i0, i1) => a.slice(i0, i1 + 1).reduce((x, y) => x + y, 0), Ord = (e, x, s, t1, t2, t3, bar) => ({ e, x, s, t1, t2, t3, bar });
  const bwAdd = (t, p, md) => { let ev = 0; const n = bwP.length; if(n === 0){ bwP.push(p); bwT.push(t); ev = 2 } else if(bwT[n - 1] === t){ if((t === 1 && p > bwP[n - 1]) || (t === -1 && p < bwP[n - 1])){ bwP[n - 1] = p; ev = 1 } } else if(Math.abs(p - bwP[n - 1]) >= md){ bwP.push(p); bwT.push(t); ev = 2 } if(bwP.length > 10){ bwP.shift(); bwT.shift() } return ev };
  for(let i = 0; i < B.length; i++){ const { time, open, high, low, close } = B[i], atrS = smaAt(tr, i, 14), atrV = atr14[i], loN = minAt(lows, i, 301), hiN = maxAt(highs, i, 301), nd = i > 0 && day(time) !== day(B[i - 1].time), ld = day(time + H4) !== day(time), wk = [0, 6].includes(dow(time + H4));
    if(nd && !na(cH)){ let tr0 = cH - cLo; if(dC.length > 0){ const pc0 = dC[dC.length - 1]; tr0 = Math.max(cH, pc0) - Math.min(cLo, pc0) } dH.push(cH); dL.push(cLo); dC.push(cC); dT.push(tr0); if(dC.length > 40){ dH.shift(); dL.shift(); dC.shift(); dT.shift() }
      const n = dC.length; dCl = cC; if(n >= 10) dLoN = lo(dL, n - 10, n - 1); if(n >= 11) dLoP = lo(dL, n - 11, n - 2); if(n >= 20){ dHiN = hi(dH, n - 20, n - 1); dAtr = sum(dT, n - 20, n - 1) / 20 } if(n >= 21) dHiP = hi(dH, n - 21, n - 2); if(n >= 31) dR30 = dC[n - 1] / dC[n - 31] - 1; cH = high; cLo = low }
    else if(na(cH)){ cH = high; cLo = low } else { cH = Math.max(cH, high); cLo = Math.min(cLo, low) }
    cC = close;
    const th = atrS * 3; let nw = false, ph = false, pp = NA, pLo = NA, pHi = NA, upd = false;
    if(na(ep)){ ep = high; upd = true }
    else if(z >= 0){ if(high >= ep){ ep = high; upd = true } else if(ep - low > th){ nw = true; ph = true; pp = ep; pLo = eLo; pHi = eHi; z = -1; ep = low; upd = true } }
    else { if(low <= ep){ ep = low; upd = true } else if(high - ep > th){ nw = true; ph = false; pp = ep; pLo = eLo; pHi = eHi; z = 1; ep = high; upd = true } }
    if(upd){ eLo = loN; eHi = hiN }
    let f1 = null, f2 = null, f3 = null, f4 = null, f7 = null;
    if(o1){ if(low <= o1.x || i - o1.bar > 150) o1 = null; else if(high > o1.e){ f1 = o1; o1 = null } }
    if(o2){ if(high > o2.x || i - o2.bar > 100) o2 = null; else if(low <= o2.e){ f2 = o2; o2 = null } }
    if(o3){ if(high >= o3.x || i - o3.bar > 150) o3 = null; else if(low < o3.e){ f3 = o3; o3 = null } }
    if(o4){ if(low < o4.x || i - o4.bar > 100) o4 = null; else if(high >= o4.e){ f4 = o4; o4 = null } }
    if(o7){ if(low < o7.x || i - o7.bar > 100) o7 = null; else if(high >= o7.e){ f7 = o7; o7 = null } }
    if(nw){ pA = pB; pB = pC; pC = pp; pv.push(pC); if(pv.length > 6) pv.shift();
      if(!ph){ lowCtx = pC <= pLo && (1 - pC / pHi) >= 0.30;
        if(!na(pA) && pC > pA && pB > pA){ const leg = pB - pA; if((pB - pC) / leg < 0.5 && close < pB) o1 = Ord(pB, pC, pC - 0.1 * atrS, pC + 1.618 * leg, pC + 2.0 * leg, pC + 2.618 * leg, i) }
        if(!na(pB) && pB > pC && (pB - pC) >= 8 * atrS){ const legS = pB - pC, eS = pC + 0.618 * legS; if(close < eS) o4 = Ord(eS, pC, pC + 0.786 * legS + 0.1 * atrS, pC * Math.pow(pC / pB, 0.618), pC * Math.pow(pC / pB, 1.0), pC * Math.pow(pC / pB, 1.618), i); else o4 = null }
        if(pv.length >= 4){ const o7p = pv[pv.length - 4], imp = o7p - pA, ca = pB - pA; if(imp > 0 && ca > 0 && pC > pA && pC < pB){ const rB = (pB - pC) / ca; if(rB >= 0.382 && rB <= 0.886 && ca / imp <= 0.618){ const e7 = pC + ca; if(e7 > pB && e7 < o7p && close < e7) o7 = Ord(e7, pC, e7 + 1.5 * atrS, pC, pA, Math.max(pA - 0.618 * ca, mt), i) } } } }
      else { if(lowCtx && !na(pB) && pC > pB){ const legU = pC - pB, eU = pC - 0.382 * legU; if(close > eU) o2 = Ord(eU, pC, Math.max(eU - 1.5 * atrS, pB - 0.1 * atrS), pC + 0.618 * legU, pC + 1.0 * legU, pC + 1.618 * legU, i); else o2 = null }
        if(!na(pA) && pC < pA && pB < pA && close > pB){ const legD = pA - pB; o3 = Ord(pB, pC, pC + 0.1 * atrS, Math.max(pC - 1.618 * legD, pC * 0.02), Math.max(pC - 2.0 * legD, pC * 0.02), Math.max(pC - 2.618 * legD, pC * 0.02), i) } } }
    const bwPh = pivot(highs, i, 1), bwPl = pivot(lows, i, -1); let ev = 0, bwD = 0, bwRk = NA; if(!na(bwPh)) ev = Math.max(ev, bwAdd(1, bwPh, atrV)); if(!na(bwPl)) ev = Math.max(ev, bwAdd(-1, bwPl, atrV));
    if(ev > 0 && bwP.length >= 4){ const k = bwP.length, qC = bwP[k - 1], qB = bwP[k - 2], qA = bwP[k - 3], qS = bwP[k - 4], lt = bwT[k - 1], lenA = Math.abs(qS - qA), lenC = Math.abs(qB - qC);
      if(lenA > 0){ const bRet = Math.abs(qB - qA) / lenA, rat = lenC / lenA, abcOk = lt === -1 ? (qB < qS && qC < qA) : (qB > qS && qC > qA);
        if(abcOk && rat >= 0.618 && rat <= 2.618 && bRet >= 0.236 && bRet <= 0.886){ const d = -lt, rng = Math.abs(qS - qC), sl0 = qC - d * 0.2 * atrV, rk0 = Math.abs(close - sl0), bT1 = qC + d * 0.382 * rng, bT2 = qC + d * 0.5 * rng; if((close - sl0) * d > 0 && (bT1 - close) * d > 0 && rk0 > 0 && (bT2 - close) * d / rk0 >= 1){ bwD = d; bwRk = rk0 } } } }
    out.push({ t: time, bi: i, o: open, h: high, l: low, c: close, atr: atrV, nd, ld, wk, dCl, dHiP, dLoP, dAtr, dR30, dHiN, dLoN, f: { 1: f1, 2: f2, 3: f3, 4: f4, 7: f7 }, q: { 1: o1, 2: o2, 3: o3, 4: o4, 7: o7 }, chg7: i >= 42 ? open / B[i - 42].open - 1 : NA, chg7N: i >= 41 ? close / B[i - 41].open - 1 : NA, bwD, bwRk }) }
  return out }

/* f_run(): 4시간봉이 하나 끝날 때마다. use = { useT, useE, useE3, useE47, useBW }. 돌려주는 값: 끝난 거래(entry 번호는 봉 시각) · 아직 든 것 · 걸어 둘 주문 · 생긴 일 */
function run4(B, BD, ALTS, use, feeP = 0.11, mt = 1e-9){
  const D = daily(BD, ALTS), memo = {}, at = d => memo[d] || (memo[d] = D(d)), k = { tr: null, bw: null, 1: null, 2: null, 3: null, 4: null, 7: null, heldToday: false, heldPrev: false, px: { 1: NA, 2: NA, 3: NA, 4: NA, 7: NA } }, done = [], log = [], NM = { 1: 'EW①', 2: 'EW②', 3: 'EW③', 4: 'EW④', 7: 'EW⑦' }, S = scan(B, mt);
  const closeR = (p, px) => p.real + p.rem * (px - p.e) * p.d / p.rk, open = (d, e, s, t1, t2, t3, b, nm, mb, hold) => ({ d, e, s, s0: s, rk: Math.max(Math.abs(e - s), mt), t1: hold ? NA : t1, t2: hold ? NA : t2, t3, st: hold ? 2 : 0, real: 0, rem: 1, bar: b.bi, mb, nm, trail: e, al: s, t0: b.t });
  const fin = (p, r0, b, why) => { done.push({ nm: p.nm, d: p.d, e: p.e, rk: p.rk, R: r0 - feeP / 100 * p.e / p.rk, t0: p.t0, t: b.t, why }); log.push({ t: b.t, a: 'end', nm: p.nm }) };
  const mgr3 = (p, b) => { let r = NA; const st0 = p.st, adv = p.d > 0 ? b.l : b.h, fav = p.d > 0 ? b.h : b.l; if((adv - p.s) * p.d <= 0) r = closeR(p, p.d > 0 ? Math.min(p.s, b.o) : Math.max(p.s, b.o));
    else { if(p.st === 0 && (fav - p.t1) * p.d >= 0){ p.real += 1 / 3 * (p.t1 - p.e) * p.d / p.rk; p.rem -= 1 / 3; p.st = 1; p.s = p.e } if(p.st === 1 && (fav - p.t2) * p.d >= 0){ p.real += 1 / 3 * (p.t2 - p.e) * p.d / p.rk; p.rem -= 1 / 3; p.st = 2; p.s = p.t1 } if(p.st === 2 && (fav - p.t3) * p.d >= 0) r = closeR(p, p.t3) }
    if(na(r) && p.st > st0){ p.al = p.s; p.tp = { t: b.t, a: 'tp', nm: p.nm, s: p.s } } return r };
  const pass = (kind, w, rg, lag, low30, c7) => { const ok = kind === 1 ? use.useE && rg === 1 && lag : kind === 2 ? use.useE && (rg === 1 || rg === 2) && lag : kind === 3 ? use.useE3 && rg === 4 && low30 && c7 > -0.10 : use.useE47 && rg === 3; return !!ok && Math.abs(w.t1 - w.e) / Math.max(Math.abs(w.e - w.s), mt) >= 0.9 };
  for(const b of S){ const T = at(day(b.t)), X = b.ld ? at(day(b.t) + 1) : T, bwOff = X.regime === 1;
    const brk = b.dCl > b.dHiP, exitFlag = b.dCl < b.dLoP, wNow = 2 * b.dAtr / b.dCl * 100, relNow = (b.dR30 - T.bR30) * 100;
    if(b.nd){ k.heldPrev = k.heldToday; k.heldToday = !!k.tr }
    if(use.useT){ let out = false;
      if(k.tr && b.nd && exitFlag){ fin(k.tr, closeR(k.tr, b.o), b, 'low'); k.tr = null; k.heldToday = false; out = true }
      else if(!k.tr && b.nd && brk && !k.heldPrev && !na(b.dAtr)){ if(T.btcUp && wNow < 8 && (na(relNow) || relNow < 10)){ const rk = 2 * b.dAtr; k.tr = open(1, b.o, b.o - rk, b.o + 5 * rk, NA, NA, b, 'T', 0, false); k.heldToday = true; log.push({ t: b.t, a: 'in', nm: 'T' }) } }
      if(k.tr && !out){ const p = k.tr; if(b.l <= p.s){ fin(p, closeR(p, Math.min(p.s, b.o)), b, ''); k.tr = null } else if(p.st === 0 && b.h >= p.t1){ const p1 = Math.max(p.t1, b.o); p.real += 0.33 * (p1 - p.e) / p.rk; p.rem -= 0.33; p.st = 1; p.s = Math.max(p.s, p.e); log.push({ t: b.t, a: 'tp', nm: 'T' }) } } }
    for(const i of [1, 2, 3, 4, 7]){ const p = k[i]; if(!p || b.bi <= p.bar) continue; p.tp = null; let r = mgr3(p, b), why = ''; if(na(r) && p.mb > 0 && b.bi - p.bar >= p.mb){ r = closeR(p, b.c); why = 'time' } if(!na(r)){ fin(p, r, b, why); k[i] = null } else if(p.tp) log.push(p.tp) }
    const fl = {}; for(const i of [1, 2, 3, 4, 7]){ const f = b.f[i]; if(!f || k[i] || !pass(i, f, T.regime, T.altLag, T.btcLow, b.chg7)) continue; const d = i <= 2 ? 1 : -1, e = i === 2 || i === 3 ? Math.min(f.e, b.o) : Math.max(f.e, b.o); k[i] = open(d, e, f.s, f.t1, f.t2, f.t3, b, NM[i], i <= 3 ? 200 : 240, i <= 2); fl[i] = true; log.push({ t: b.t, a: 'in', nm: NM[i] });
      if((i === 2 && b.l <= k[i].s) || (i >= 4 && b.h >= k[i].s)){ fin(k[i], -1, b, 'same'); k[i] = null } }
    const lOpen = k.tr || k[1] || k[2], sOpen = k[3] || k[4] || k[7];
    if(k.bw && b.bi > k.bw.bar){ const w = k.bw; let r = NA, why = ''; const adv = w.d > 0 ? b.l : b.h; if((w.s - adv) * w.d >= 0) r = closeR(w, w.d > 0 ? Math.min(w.s, b.o) : Math.max(w.s, b.o));
      else { w.trail = w.d > 0 ? Math.max(w.trail, b.c) : Math.min(w.trail, b.c); if((w.trail - w.e) * w.d >= w.rk){ let ns = w.trail - w.d * 3 * b.atr; if((w.e - ns) * w.d > 0) ns = w.e; if((ns - w.s) * w.d > 0){ w.s = ns; if((ns - w.al) * w.d >= 0.25 * w.rk){ log.push({ t: b.t, a: 'mv', nm: 'BW', s: ns }); w.st = 1; w.al = w.s } } } if(b.bi - w.bar >= 30){ r = closeR(w, b.c); why = 'time' } }
      if(!na(r)){ fin(w, r, b, why); k.bw = null } }
    if(use.useBW && !bwOff && b.bwD !== 0 && !k.bw){ const d = b.bwD; if(Math.sign(na(b.dR30) ? 0 : b.dR30) === d && !b.wk && !(d > 0 ? sOpen : lOpen)){ k.bw = open(d, b.c, b.c - d * 1.5 * b.bwRk, NA, NA, NA, b, 'BW', 30, false); log.push({ t: b.t, a: 'in', nm: 'BW' }) } }
    for(const i of [1, 2, 3, 4, 7]){ const w = b.q[i], n = w && !k[i] && pass(i, w, X.regime, X.altLag, X.btcLow, b.chg7N) ? w.e : NA, v = k.px[i]; if(!na(n) && (na(v) || n !== v)) log.push({ t: b.t, a: 'ord', nm: NM[i], e: n, s: w.s }); if(na(n) && !na(v) && !fl[i]) log.push({ t: b.t, a: 'off', nm: NM[i], e: v }); k.px[i] = n } }
  return { S, done, log, pos: [k.tr, k[1], k[2], k[3], k[4], k[7], k.bw].filter(Boolean), ord: [1, 2, 3, 4, 7].filter(i => !na(k.px[i])).map(i => ({ nm: NM[i], e: k.px[i] })) } }

/* f_rsi4() · f_hour() · f_crash() · f_bounce(): 1시간봉이 하나 끝날 때마다 */
const rsi4 = H => { let pc = NA, au = 0, ad = 0, n = 0; return H.map(b => { if(new Date((b.time + H1) * 1000).getUTCHours() % 4 === 0){ if(!na(pc)){ const u = Math.max(b.close - pc, 0), d = Math.max(pc - b.close, 0); n++; au = n <= 14 ? (au * (n - 1) + u) / n : (au * 13 + u) / 14; ad = n <= 14 ? (ad * (n - 1) + d) / n : (ad * 13 + d) / 14 } pc = b.close } return n < 14 ? NA : 100 - 100 / (1 + au / Math.max(ad, 1e-12)) }) };
function run1(H, BTC, feeP = 0.11){
  const cr = {}, bq = rsi4(BTC); let s0 = NA, last = NA; BTC.forEach((b, i) => { const r24 = i >= 24 ? b.close / BTC[i - 24].close - 1 : NA, on = r24 <= -0.07 || bq[i] <= 25; if(on){ if(na(last) || b.time - last > DAY) s0 = b.time; last = b.time } cr[b.time] = on ? (b.time - s0) / H1 : -1 });
  const a = rma(trOf(H), 14), c = H.map(b => b.close), r = rsi(c, 14), q4 = rsi4(H), done = []; let p = null;
  H.forEach((q, i) => { if(p){ if(p.bar === 0){ p.e = q.open; p.s = q.open - p.rk; p.t3 = q.open + 2 * p.rk } p.bar++; let R = NA, why = ''; if(q.low <= p.s) R = (Math.min(p.s, q.open) - p.e) / p.rk; else if(q.high >= p.t3) R = 2; else if(p.bar >= 24){ R = (q.close - p.e) / p.rk; why = 'time' } if(!na(R)){ done.push({ nm: 'MG', d: 1, e: p.e, rk: p.rk, R: R - feeP / 100 * p.e / p.rk, t0: p.t0, t: q.time, why }); p = null } }
    else if(i >= 168 && cr[q.time] >= 2 && q4[i] <= 30 && c[i] / c[i - 168] - 1 <= -0.20 && r[i - 1] <= 30 && q.close > q.open && q.close > H[i - 1].high){ const rk = 2 * a[i]; p = { e: q.close, s: q.close - rk, t3: q.close + 2 * rk, rk, bar: 0, t0: q.time } } });
  return { done, pos: p ? [p] : [] } }
/* f_depth(): 큰 코인 10개의 7일 등락 가운데값. rows = 코인마다 1시간봉, t = 막 끝난 봉의 시각. 봉이 비어 있으면 그 앞의 마지막 값을 이어 써요 (request.security처럼) */
const depth = (rows, t) => { const v = []; for(const R of rows){ let k = -1; R.forEach((b, i) => { if(b.time <= t) k = i }); if(k - 168 >= 0) v.push(R[k].close / R[k - 168].close - 1) } if(v.length < 5) return NA; v.sort((a, b) => a - b); const h = v.length / 2; return v.length % 2 ? v[Math.floor(h)] : (v[h - 1] + v[h]) / 2 };
/* f_ru() · f_ruP(): 한 번에 거는 위험 (계좌의 %) */
const riskOf = (nm, crDep) => nm === 'MG' ? (!na(crDep) && crDep <= -0.15 ? 0.75 : 0.25) : nm === 'EW①' || nm === 'EW②' ? 0.75 : nm === 'BW' ? 0.4 : nm === 'EW④' || nm === 'EW⑦' ? 0.25 : 0.5;

/* f_zn(): 4시간봉 하나에서 뚫린 구간 찾기 */
function zoneAt(B){
  const a14 = rma(trOf(B), 14), C = B.map(b => b.close), out = []; let zp = [], zi = [], zt = [];
  for(let i = 0; i < B.length; i++){ const H = k => i - k < 0 ? NA : B[i - k].high, L = k => i - k < 0 ? NA : B[i - k].low, a1 = i ? a14[i - 1] : NA, m24 = i ? maxAt(C, i - 1, 24) : NA, m59 = i ? maxAt(C, i - 1, 59) : NA;
    if(H(4) >= H(5) && H(4) >= H(6) && H(4) >= H(7) && H(4) > H(3) && H(4) > H(2) && H(4) > H(1)){ zp.push(H(4)); zi.push(i - 4); zt.push(B[i - 4].time) }
    if(L(4) <= L(5) && L(4) <= L(6) && L(4) <= L(7) && L(4) < L(3) && L(4) < L(2) && L(4) < L(1)){ zp.push(L(4)); zi.push(i - 4); zt.push(B[i - 4].time) }
    while(zi.length > 0 && zi[0] < i - 180){ zp.shift(); zi.shift(); zt.shift() }
    const b = B[i], z = { t: b.time, o: b.open, h: b.high, l: b.low, c: b.close, p: NA, b: NA, a: NA, t0: 0, n: 0 }, m = zp.length;
    if(i > 60 && !na(a1) && b.close > m24 && m > 2){ let best = 0;
      for(let k = 0; k <= m - 1; k++){ const p = zp[k]; if(!(p > m24 && p < b.close)) continue; let cnt = 0, lo = p, t0 = zt[k]; for(let j = 0; j <= m - 1; j++){ const y = zp[j]; if(y <= p && y >= p - 1.5 * a1){ cnt += 1; lo = Math.min(lo, y); t0 = Math.min(t0, zt[j]) } } if(cnt >= 3 && (cnt > best || (cnt === best && p > z.p))){ best = cnt; z.p = p; z.b = lo; z.a = a1; z.t0 = t0; z.n = cnt } }
      if(best > 0 && m59 > z.p) z.p = NA }
    out.push(z) }
  return out }
/* f_zStep(): 지켜보는 구간을 4시간봉마다 한 걸음씩. 돌려주는 값: 지금 지켜보는 것 · 끝난 것 [구간, 끝난 때, R] · 되돌아온 것 [구간, 봉] */
function runZ(B){
  const zs = [], end = [], back = [];
  for(const q of zoneAt(B)){ for(let i = zs.length - 1; i >= 0; i--){ const z = zs[i]; let gone = false, r = NA; z.age += 1;
      if(!z.back){ const far = z.top >= z.p + 3 * z.a; if(far && q.l <= z.p){ z.back = true; z.age = 0; z.e = Math.min(z.p, q.o); z.s = z.b - 0.5 * z.a; z.tg = z.top; back.push([z, q.t]); if(q.l <= z.s) r = (Math.min(z.s, q.o) - z.e) / (z.e - z.s) } else if((!far && q.c < z.b) || z.age >= 60) gone = true; z.top = Math.max(z.top, q.h) }
      else if(q.l <= z.s) r = (Math.min(z.s, q.o) - z.e) / (z.e - z.s); else if(q.h >= z.tg) r = (Math.max(z.tg, q.o) - z.e) / (z.e - z.s); else if(z.age >= 60) r = (q.c - z.e) / (z.e - z.s);
      if(!na(r)){ end.push([z, q.t + H4, r]); gone = true } if(gone) zs.splice(i, 1) }
    if(!na(q.p)) zs.push({ p: q.p, b: q.b, a: q.a, top: q.h, t0: q.t0, n: q.n, t: q.t, age: 0, back: false }) }
  return { zs, end, back } }
const ref = { run4, run1, daily, scan, depth, riskOf, runZ }; if(typeof module !== 'undefined') module.exports = ref; else window.uni5ref = ref;
})();
