/* 비교용: 업로드된 파인 스크립트 "통합 알짜 타점 v1 (15분봉 차트용)"의 계산을 사이트 코드(js/ind15.js)를 보지 않고 위에서부터 한 줄씩 옮겨 적은 것이에요.
   사이트의 계산이 원본과 같은지 견주는 시험에만 써요. 봉의 time은 초, 파인의 na는 NaN으로 적어요 (NaN과 견주면 늘 거짓이라 원본과 같아요) */
(root => {
  const na = x => x == null || Number.isNaN(x), nz = (x, y = 0) => na(x) ? y : x;
  /* f_rsi4(): 봉마다 한 번씩 불러요 (var 값은 안에 남아요) */
  const f_rsi4 = () => { let pc = NaN, au = NaN, ad = NaN, su = 0, sd = 0, n = 0, r = NaN, doneBlk = NaN, time1 = NaN, close1 = NaN;
    return (time, close) => { const blk = Math.floor(time / 14400000), push = [];
      if(!na(time1)){ const pblk = Math.floor(time1 / 14400000); if(blk !== pblk && (na(doneBlk) || doneBlk !== pblk)) push.push(close1) }
      if((time + 900000) % 14400000 === 0){ push.push(close); doneBlk = blk }
      for(let i = 0; i < push.length; i++){ const cl = push[i];
        if(!na(pc)){ const ch = cl - pc, up = Math.max(ch, 0), dn = Math.max(-ch, 0); n += 1;
          if(n <= 14){ su += up; sd += dn; if(n === 14){ au = su / 14; ad = sd / 14 } } else { au = (au * 13 + up) / 14; ad = (ad * 13 + dn) / 14 }
          if(n >= 14) r = ad === 0 ? 100 : 100 - 100 / (1 + au / ad) }
        pc = cl }
      time1 = time; close1 = close; return r } };
  /* mbtc(): BTC 15분봉에서 → 시각마다 [ret24, r4, age] */
  const mbtc = B => { const out = new Map(), R = f_rsi4(); let gStart = NaN, gLast = NaN;
    for(let i = 0; i < B.length; i++){ const time = B[i].time * 1000, r4 = R(time, B[i].close), ret24 = i >= 96 ? (B[i].close / B[i - 96].close - 1) * 100 : NaN, g = (!na(ret24) && ret24 <= -7) || (!na(r4) && r4 <= 25);
      if(g){ if(na(gLast) || time - gLast > 86400000) gStart = time; gLast = time }
      out.set(B[i].time, [ret24, r4, g ? (time - gStart) / 3600000 : NaN]) } return out };
  /* request.security_lower_tf(…, "5", (close / close[1] - 1) * 100) */
  const lower = F => { const out = new Map(); for(let j = 0; j < F.length; j++){ const t = Math.floor(F[j].time / 900) * 900; if(!out.has(t)) out.set(t, []); out.get(t).push(j ? (F[j].close / F[j - 1].close - 1) * 100 : NaN) } return out };
  /* C = 이 코인 15분봉, B = BTC 15분봉, B5 · C5 = 두 쪽의 5분봉. 마지막 봉까지 모두 마감된 것으로 (live면 마지막 봉은 진행 중).
     x = { gSel 1 A급만 · 2 A·B · 3 A·B·C · 4 전부, useF, fX, xSel 1 짧게 · 2 크게 · 3 나눠서, feeP } */
  const scan = (C, B, B5, C5, x, live) => {
    const M = mbtc(B), LB = lower(B5), LC5 = lower(C5), out = { trades: [], log: [], sig: [], st: [], pos: null }, R4 = f_rsi4(); let au = NaN, ad = NaN, su = 0, sd = 0, atr = NaN, trs = 0, rsiPrev = NaN, rsi = NaN;
    let pKind = 0, pAtr = NaN, pF5 = NaN, inPos = false, kd = 0, mode = 0, pe = NaN, ps = NaN, prk = NaN, pt1 = NaN, pt2 = NaN, pbar = NaN, pmax = 0, pst = 0, preal = 0, prem = 1;
    const put = (i, xp, r0, why) => { const R = r0 - x.feeP / 100 * pe / prk; out.trades.push({ k: kd, i: pbar, j: i, e: pe, rk: prk, xp, R, why, half: pst }); out.log.push(['end', i, kd, why]); inPos = false };
    for(let i = 0; i < C.length; i++){ const { open, high, low, close, volume } = C[i], time = C[i].time * 1000, ok = !live || i < C.length - 1;
      /* ta.atr(14), ta.rsi(close, 14) */
      const tr = i ? Math.max(high - low, Math.abs(high - C[i - 1].close), Math.abs(low - C[i - 1].close)) : high - low; if(i < 14){ trs += tr; if(i === 13) atr = trs / 14 } else atr = (atr * 13 + tr) / 14;
      rsiPrev = rsi; if(i){ const u = Math.max(close - C[i - 1].close, 0), d = Math.max(C[i - 1].close - close, 0); if(i <= 14){ su += u; sd += d; if(i === 14){ au = su / 14; ad = sd / 14 } } else { au = (au * 13 + u) / 14; ad = (ad * 13 + d) / 14 } if(i >= 14) rsi = ad === 0 ? 100 : au === 0 ? 0 : 100 - 100 / (1 + au / ad) }
      const cR4 = R4(time, close), ret7 = i >= 672 ? (close / C[i - 672].close - 1) * 100 : NaN, ret1 = i >= 96 ? (close / C[i - 96].close - 1) * 100 : NaN, warm = i >= 700, bb = M.get(C[i].time), bOk = !!bb, [bRet24, bR4, bAge] = bb || [NaN, NaN, NaN];
      const gate7 = bOk && ((!na(bRet24) && bRet24 <= -7) || (!na(bR4) && bR4 <= 25)), gate5 = bOk && ((!na(bRet24) && bRet24 <= -5) || (!na(bR4) && bR4 <= 30)), gateD = bOk && !na(bRet24) && bRet24 <= -5 && !na(bR4) && bR4 <= 30;
      const turn = close > open && i > 0 && close > C[i - 1].high, deep = !na(cR4) && cR4 <= 30, canAB = gate7 && deep && !na(ret7) && ret7 <= -30, canC = gate5 && deep && !na(ret7) && ret7 <= -20, canD = gateD && !na(ret1) && ret1 <= -10;
      const sigAB = canAB && turn && rsiPrev <= 30, sigA = sigAB && close - open >= atr && nz(bAge) >= 2, sigC = !sigAB && canC && turn && rsiPrev <= 30, sigD = !sigAB && !sigC && canD && turn && rsiPrev <= 35, sigG = sigA ? 1 : sigAB ? 2 : sigC ? 3 : sigD ? 4 : 0;
      const takeG = sigG === 1 || (sigG === 2 && x.gSel !== 1) || (sigG === 3 && (x.gSel === 3 || x.gSel === 4)) || (sigG === 4 && x.gSel === 4);
      let f5 = NaN; const bA5 = LB.get(C[i].time) || [], cA5 = LC5.get(C[i].time) || []; let ltfOk = bA5.length === 3 && cA5.length === 3; if(ltfOk) for(let k = 0; k <= 2; k++) if(na(bA5[k]) || na(cA5[k])) ltfOk = false;
      if(ltfOk) for(let k = 0; k <= 2; k++){ const bk = bA5[k], ck = cA5[k]; if(bk > 0 && ck < .5 * bk && (na(f5) || bk > f5)) f5 = bk }
      const alive = warm && !na(atr) && volume > 0 && i > 0 && C[i - 1].volume > 0 && atr / close >= .0005, takeF = x.useF && alive && ltfOk && !na(f5) && f5 >= x.fX;
      /* 1) 앞 봉 신호 → 이번 봉 시가 진입 (◆를 들고 있었으면 같은 시가에 먼저 정리) */
      if(pKind !== 0){ if(inPos) put(i, open, preal + prem * (open - pe) / prk, 'sw');
        inPos = true; kd = pKind; pKind = 0; mode = kd === 1 || x.xSel === 2 ? 2 : x.xSel === 1 ? 1 : 3; pe = open; prk = (kd <= 4 ? 2 : 4) * pAtr; pmax = kd <= 4 ? 96 : 192; ps = pe - prk; pt1 = pe + prk; pt2 = pe + 2 * prk; pbar = i; pst = 0; preal = 0; prem = 1; out.log.push(['in', i, kd, pF5]) }
      /* 2) 보유 중: 손절 먼저 → 익절 → 기한 */
      if(inPos && i >= pbar){ let r0 = NaN, xp = NaN, why = '';
        if(low <= ps){ xp = Math.min(ps, open); r0 = preal + prem * (xp - pe) / prk; why = pst === 1 ? 'be' : 'sl' }
        else { const h1 = high >= pt1, h2 = high >= pt2;
          if(mode === 1 && h1){ xp = pt1; r0 = 1; why = 'tp' } else if(mode === 2 && h2){ xp = pt2; r0 = 2; why = 'tp' }
          else if(mode === 3){ if(pst === 0 && h1){ preal += .5; prem = .5; pst = 1; ps = pe; out.log.push(['tp', i, kd, NaN]) } if(pst === 1 && h2){ xp = pt2; r0 = preal + prem * 2; why = 'tp' } }
          if(na(r0) && i - pbar >= pmax && ok){ xp = close; r0 = preal + prem * (close - pe) / prk; why = 'tm' } }
        if(!na(r0)) put(i, xp, r0, why) }
      /* 3) 새 신호 (봉이 마감된 뒤에만) */
      if(warm && pKind === 0 && ok && !na(atr)){ const ct = inPos ? (kd <= 4 ? 3 : 2) : 0; if(takeG && ct < 3){ pKind = sigG; pAtr = atr; pF5 = NaN } else if(takeF && ct < 2){ pKind = 5; pAtr = atr; pF5 = f5 } }
      out.sig.push(takeG ? sigG : takeF ? 5 : 0); out.st.push({ can: canAB ? 2 : canC ? 3 : canD ? 4 : 0, r1: ret1, r7: ret7, r4: cR4, r15: rsi }) }   /* st = 이 코인이 채운 급락 조건(2 A · B급, 3 C급, 4 D급)과 그 값 */
    out.pos = inPos ? { k: kd, i: pbar, e: pe, s: ps, rk: prk, half: pst } : null; out.next = pKind; return out };
  root.alzref = { scan, mbtc, lower, f_rsi4 };
})(typeof window !== 'undefined' ? window : module.exports);
