/* 통합 보드 v2.0 원본(파인 스크립트)을 사이트 코드(js/ind12.js)와 따로 옮겨 적은 계산. 시험에서 둘을 견줘요. 이름은 원본의 변수 이름 그대로예요.
   B = [[시각(초), 시, 고, 저, 종], …] 4시간봉, 마지막은 진행 중인 봉. q = 설정 { momLen, waitDays, tgtVol, phaseW, adjOnly, useEs, useWv, riskIn, useDow, trkOn, trkD0(초), nC } */
const DAY = 86400, na = x => x == null || Number.isNaN(x);
const f_ph = ag => ag < 5 ? 0 : ag < 15 ? 1 : ag < 45 ? 2 : 3, f_phW = (p, q) => q.phaseW ? [0.5, 1.5, 1.0, 0.5][p] : 1.0;
/* ta.atr(14): 앞 14개의 평균에서 시작하는 RMA */
const atrOf = B => { const tr = B.map((b, i) => i ? Math.max(b[2] - b[3], Math.abs(b[2] - B[i - 1][4]), Math.abs(b[3] - B[i - 1][4])) : b[2] - b[3]), out = []; tr.forEach((x, i) => out.push(i < 13 ? NaN : i === 13 ? tr.slice(0, 14).reduce((a, y) => a + y, 0) / 14 : x / 14 + out[i - 1] * 13 / 14)); return out };
/* ta.pivothigh · pivotlow(4, 4): 아홉 봉에서 가장 높고(낮고) 그 값이 마지막으로 나온 곳이 가운데 */
const pivOf = (B, col, best) => B.map((_, i) => { if(i < 8) return NaN; const w = B.slice(i - 8, i + 1).map(b => b[col]), m = best(...w); return w.lastIndexOf(m) === 4 ? m : NaN });

exports.unit = (B, q) => {
  const A = atrOf(B), PH = pivOf(B, 2, Math.max), PL = pivOf(B, 3, Math.min), dc = [], dT = [], pv = [], pt = [], kW = [], kR = [], kC = [];
  let dH = NaN, dL = NaN, s = 0, ag = 999, mom = NaN, vol = NaN, vE = NaN, w = 0, wO = 0, pE = NaN, dE = 0, es = NaN, out = false, bW = 0, sr = NaN;
  let dir = 0, ent = NaN, sl0 = NaN, sl = NaN, ext = NaN, rsk = NaN, tE = 0, nB = 0, mB = 999, xDir = 0, xR = NaN, xT = 0, xWhy = 0, xS = NaN, rl = 0, cnt = false;
  const f_push = (t, p, dev) => { let res = 0; const n = pv.length;
    if(n === 0){ pv.push(p); pt.push(t); res = 2 }
    else if(pt[n - 1] === t){ if((t === 1 && p > pv[n - 1]) || (t === -1 && p < pv[n - 1])){ pv[n - 1] = p; res = 1 } }
    else if(Math.abs(p - pv[n - 1]) >= dev){ pv.push(p); pt.push(t); res = 2 }
    if(pv.length > 60){ pv.shift(); pt.shift() } return res };
  /* 새 봉 i가 열릴 때 바로 앞 봉([1])을 처리 */
  for(let i = 1; i < B.length; i++){
    const time = B[i][0], [t1, o1, h1, l1, c1] = B[i - 1], a = A[i - 1], ph = PH[i - 1], pl = PL[i - 1], e1 = t1 + 14400;
    if(i === 1 || Math.floor(t1 / DAY) !== Math.floor(B[i - 2][0] / DAY)){ dH = h1; dL = l1 } else { dH = Math.max(dH, h1); dL = Math.min(dL, l1) }
    if(w !== 0 && !na(es)){ if((w > 0 && l1 <= es) || (w < 0 && h1 >= es)){ const xp = w > 0 ? Math.min(o1, es) : Math.max(o1, es); wO = w * xp / pE; w = 0; pE = xp; dE = time; es = NaN; out = true; bW = 1; sr = xp / dc[dc.length - 1] - 1 } }
    if(dir !== 0){ nB += 1; mB += 1; const adv = dir === 1 ? l1 : h1; let px = NaN;
      if((sl - adv) * dir >= 0){ px = (sl - o1) * dir > 0 ? o1 : sl; xWhy = 1 }
      else { ext = dir === 1 ? Math.max(ext, c1) : Math.min(ext, c1);
        if((ext - ent) * dir >= rsk){ let ns = ext - dir * 3 * a; if((ent - ns) * dir > 0) ns = ent; if((ns - sl) * dir > 0){ sl = ns; mB = 0 } }
        if(nB >= 30){ px = c1; xWhy = 2 } }
      if(!na(px)){ xDir = dir; xR = (px - ent) * dir / rsk; xT = e1; xS = rsk / ent; if(cnt) rl += xR - 0.00045 * px / rsk; dir = 0; cnt = false } }
    let ev = 0; if(!na(ph) && !na(a)) ev = Math.max(ev, f_push(1, ph, a)); if(!na(pl) && !na(a)) ev = Math.max(ev, f_push(-1, pl, a));
    const n = pv.length;
    if(q.useWv && ev > 0 && dir === 0 && n >= 5){
      const lt = pt[n - 1], pC = pv[n - 1], pB = pv[n - 2], pA = pv[n - 3], pS = pv[n - 4], lenA = Math.abs(pS - pA), bRet = lenA > 0 ? Math.abs(pB - pA) / lenA : NaN, rat = lenA > 0 ? Math.abs(pB - pC) / lenA : NaN, shp = lt === -1 ? pB < pS && pC < pA : pB > pS && pC > pA;
      if(shp && rat >= 0.618 && rat <= 2.618 && bRet >= 0.236 && bRet <= 0.886){
        const d = -lt, rng = Math.abs(pS - pC), r0 = (c1 - (pC - d * 0.2 * a)) * d, g1 = (pC + d * 0.382 * rng - c1) * d, g2 = (pC + d * 0.5 * rng - c1) * d, dw = (Math.floor(e1 / DAY) + 4) % 7, dOk = !q.useDow || (dw !== 6 && dw !== 0);
        if(r0 > 0 && g1 > 0 && g2 / r0 >= 1 && dOk && s === d){ dir = d; ent = c1; rsk = 1.5 * r0; sl0 = c1 - d * rsk; sl = sl0; ext = c1; tE = e1; nB = 0; mB = 999; cnt = q.trkOn && e1 >= q.trkD0; if(cnt) rl -= 0.00045 * ent / rsk } } }
    if(Math.floor(time / DAY) !== Math.floor(t1 / DAY)){
      const pc = dc.length ? dc[dc.length - 1] : NaN; dT.push(na(pc) ? dH - dL : Math.max(dH, pc) - Math.min(dL, pc)); if(dT.length > 14) dT.shift(); dc.push(c1); if(dc.length > 240) dc.shift();
      const nd = dc.length; mom = nd > q.momLen ? c1 / dc[nd - 1 - q.momLen] - 1 : NaN; const ns = na(mom) ? 0 : mom > 0 ? 1 : mom < 0 ? -1 : 0;
      if(ns !== s){ s = ns; ag = 0; out = false } else if(ag < 999) ag += 1;
      vol = NaN; if(nd > 30){ const r = []; for(let k = nd - 30; k < nd; k++) r.push(dc[k] / dc[k - 1] - 1); const m = r.reduce((x, y) => x + y, 0) / 30; vol = Math.sqrt(r.reduce((x, y) => x + (y - m) * (y - m), 0) / 29 * 365) }
      if(!q.adjOnly || na(vE) || ag === q.waitDays || ag === 5 || ag === 15 || ag === 45) vE = vol;
      const on = s !== 0 && ag >= q.waitDays && !na(vE) && vE > 0 && !out, nw = on ? s * Math.min(q.tgtVol / 100 / vE, 3) * f_phW(f_ph(ag), q) * 100 : 0, chg = nw !== w;
      if(chg){ wO = w === 0 ? 0 : w * c1 / pE; w = nw; pE = c1; dE = time; bW = 0; es = q.useEs && w !== 0 && dT.length === 14 ? c1 - s * 8 * (dT.reduce((x, y) => x + y, 0) / 14) : NaN; if(es <= 0) es = NaN }
      if(q.trkOn && time >= q.trkD0){ const ix = Math.round((time - q.trkD0) / DAY), st = kW.length === 0, cm = st ? 0 : rl + (dir !== 0 && cnt ? (c1 - ent) * dir / rsk : 0);
        while(kW.length < ix){ kW.push(NaN); kR.push(0); kC.push(cm) } if(ix > 0) kR[ix - 1] = na(pc) ? 0 : na(sr) ? c1 / pc - 1 : sr; kW.push(chg || st || !na(sr) ? w : NaN); kR.push(0); kC.push(cm) }
      sr = NaN } }
  const N = B.length, px = N ? B[N - 1][4] : NaN;
  return { s, ag, mom, ref: dc.length >= q.momLen ? dc[dc.length - q.momLen] : NaN, vol, w, wO, pE, dE, es, out, bW, sr, px, tB: N ? B[N - 1][0] : 0, dir, ent, sl0, sl, mB, tE, nB, xDir, xR, xT, xWhy, xS, cum: rl + (dir !== 0 && cnt ? (px - ent) * dir / rsk : 0), c0: dc.length ? dc[dc.length - 1] : NaN, kW, kR, kC } };

/* 크기: 타점에 들어갈 때 · 끝난 타점이 정리되던 때 · 지금 거래소에 보여야 할 합계 (계좌의 %, 숏은 -) */
const f_wz = (u, q) => u.dir === 0 ? 0 : u.dir * q.riskIn / (Math.abs(u.ent - u.sl0) / u.ent), f_xz = (u, q) => u.xDir * q.riskIn / u.xS * (1 + u.xDir * u.xR * u.xS);
exports.net = (u, q) => (u.w === 0 ? 0 : u.w / q.nC * u.px / u.pE) + (u.dir === 0 ? 0 : f_wz(u, q) * u.px / u.ent);
/* 할 일: from(초) 뒤에 생긴 일. { k 종류, L: [[시각, 같은 시각일 때의 순서, 크기나 가격들…]] } */
exports.todo = (u, q, from, mv) => { const L = [], t0 = from - 60; let k = 0;
  if(u.dE >= t0){ const w1 = u.w / q.nC, w0 = u.wO / q.nC; if(u.bW === 1){ L.push([u.dE, 0, w0]); k = 1 } else if(w1 === 0){ L.push([u.dE, 0, w0]); k = 5 } else if(w0 === 0 || w0 * w1 < 0){ L.push([u.dE, 0, w1]); k = w1 > 0 ? 3 : 4 } else { L.push([u.dE, 0, Math.abs(w1) - Math.abs(w0)]); k = 2 } }
  if(u.xDir !== 0 && u.xT >= t0){ if(u.xWhy === 2){ L.push([u.xT, 1, f_xz(u, q)]); k = 5 } else { L.push([u.xT, 1, u.xR]); k = Math.max(k, 1) } }
  if(u.dir !== 0 && u.tE >= t0){ L.push([u.tE, 2, f_wz(u, q)]); k = k === 5 ? 5 : u.dir === 1 ? 3 : 4 }
  else if(mv && u.dir !== 0 && u.mB < 999){ const tM = u.tB - u.mB * 14400; if(tM >= t0){ L.push([tM, 2, u.sl]); k = Math.max(k, 2) } }
  return { k, L: L.sort((a, b) => a[0] * 10 + a[1] - b[0] * 10 - b[1]) } };
/* 성적: us 코인마다의 unit */
exports.record = (us, q) => { let nD = 99999, f0 = 99999; for(const u of us){ nD = Math.min(nD, u.kW.length); const j = u.kW.findIndex(x => !na(x)); if(j >= 0) f0 = Math.min(f0, j) } if(!(nD > 0 && nD < 99999)) return null;
  let eq = 1, pk = 1, dd = 0; const ww = us.map(() => 0), rr = us.map(() => 0);
  for(let d = 0; d < nD; d++){ let dr = 0; us.forEach((u, i) => { const nw = u.kW[d]; if(!na(nw)){ dr -= Math.abs(nw / q.nC / 100 - ww[i]) * 0.00045; ww[i] = nw / q.nC / 100 } const dn = u.kW.length > d + 1, r = dn ? u.kR[d] : na(u.sr) ? u.px / u.c0 - 1 : u.sr; rr[i] = r; dr += ww[i] * r + q.riskIn / 100 * ((dn ? u.kC[d + 1] : u.cum) - u.kC[d]) });
    for(let i = 0; i < us.length; i++) ww[i] = ww[i] * (1 + rr[i]) / (1 + dr); eq *= 1 + dr; pk = Math.max(pk, eq); dd = Math.max(dd, 1 - eq / pk) }
  return { r: eq - 1, cur: eq / pk - 1, dd, days: Math.max(nD - f0, 1), t0: q.trkD0 + (f0 < 99999 ? f0 : 0) * DAY } };
