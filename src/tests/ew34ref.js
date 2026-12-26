/* 엘리엇 타점 표시기 v3.4 원본(파인 스크립트)을 사이트 코드(js/ind4.js)와 따로 옮겨 적은 계산. 시험에서 둘을 견줘요. 이름은 원본의 변수 이름 그대로예요.
   B = [[시각(초), 시, 고, 저, 종, 거래량], …] 차트의 봉, 마지막은 진행 중인 봉. btc · alts = 일봉 [[날짜 번호(1970년부터 센 날), 종가], …] (alts는 12종의 목록, 없는 종목은 빈 목록).
   q = 원본의 입력값 (아래 INPUT이 기본값) + { tick 최소 호가, selfBtc BTC의 봉인지 } */
const DAY = 86400, EQ = 1 + 1e-9 /* 문턱과 딱 같은 값은 넘지 않은 것으로 */, na = x => x == null || Number.isNaN(x), max = Math.max, min = Math.min, abs = Math.abs;
const INPUT = { mult:3, useW3:true, shallowMax:0.5, w3Expire:150, usePB:true, pbRatio:0.382, pbStopMode:0, lbk:300, dropMin:0.3, pbExpire:100, useS3:true, s3Low:30, s3Drop:10, useS4:true, s4MinAtr:8, s4Ratio:0.618, s4StopMode:0, useS5:false, useS6:true, s6RR:2, useS7:true,
  filterLen:50, filterLong:200, useAlt:true, altLagTh:4, altDays:30, longGradeA:true, onlyAligned:true, minRR:0.9, holdA:true, maxHold:200, lateMax:0.5, lateBars:18, multA:2, multU:1, multB:0.5, multS:1, tick:0.0001, selfBtc:false };
exports.INPUT = INPUT;

/* request.security(…, "D", …, lookahead_on): 그 날의 일봉에서 본 값들. 원본은 모두 전일(close[1]) 것이에요 */
const daily = (btc, alts, q) => {
  const ix = L => new Map(L.map((r, k) => [r[0], k])), at = ix(btc), aAt = alts.map(ix), memo = new Map();
  const avg = (k, len) => { if(k - len < 0) return NaN; let s = 0; for(let j = k - len; j < k; j++) s += btc[j][1]; return s / len };   /* ta.sma(close, len)[1] */
  const low = (k, len) => { if(k - len < 0) return NaN; let m = Infinity; for(let j = k - len; j < k; j++) m = min(m, btc[j][1]); return m };
  const ret = (L, k) => k == null || k - q.altDays - 1 < 0 ? NaN : L[k - 1][1] / L[k - q.altDays - 1][1];
  return d => { if(memo.has(d)) return memo.get(d); const k = at.get(d), o = { regime: 4, lowGap: NaN, altRel: NaN };
    if(k != null && k > 0){ const c1 = btc[k - 1][1], up = c1 > avg(k, q.filterLen), lg = c1 > avg(k, q.filterLong); o.regime = up ? (lg ? 2 : 1) : lg ? 3 : 4; o.lowGap = c1 / low(k, q.s3Low) - 1;
      const rs = alts.map((L, j) => ret(L, aAt[j].get(d))).filter(r => !na(r)), rBtc = ret(btc, k); if(q.useAlt && rs.length >= 3 && !na(rBtc) && rBtc > 0) o.altRel = rs.reduce((a, r) => a + r, 0) / rs.length / rBtc - 1 }
    memo.set(d, o); return o } };

exports.run = (B, btc, alts, opt) => {
  const q = { ...INPUT, ...opt }, n = B.length, sec = B[1][0] - B[0][0], D = daily(btc, alts, q), rnd = Math.round(604800 / sec), bars7 = min(2000, max(1, rnd)), s6Need = max(q.minRR, q.s6RR);
  const cumV = []; let tr = [], sum = 0;
  /* 결과: sigs 타점(표시된 것만), evs 봉마다 알릴 일, days 봉마다 [장세, 알트 뒤처짐(없으면 null), A급 구간, 신호가 나올 수 있는 날] */
  const sigs = [], evs = [], days = [], posA = [];
  let zdir = 0, ep = NaN, ei = 0, pA = NaN, pB = NaN, pC = NaN, iA = NaN, iB = NaN, iC = NaN, cIsHigh = false, lowCtx = false; const pv = [], pvI = [];
  const off = () => ({ on: false }), S = { w3: off(), pb: off(), s3: off(), s4: off(), s7: off() }, KEY = [['w3', 1], ['pb', 2], ['s3', 3], ['s4', 4], ['s7', 7]];
  let was = null, late = null;   /* was = 직전 봉의 값들([1]) */
  const rrOf = (e, s, t) => abs(t - e) / max(abs(e - s), q.tick), riskOf = p => max(abs(p.e - p.s0), q.tick);
  const netR = (g, sp, bars) => { const a = g - 0.0015 / sp; return a - 0.0003 * bars * sec / DAY / sp - (a < -0.5 ? 0.001 : a <= 0.05 ? 0.0005 : 0) / sp };

  for(let i = 0; i < n; i++){
    const [time, open, high, low, close, volume] = B[i], done = i < n - 1;
    /* ta.sma(ta.tr(true), 14) · ta.cum(volume) */
    tr.push(i ? max(high - low, abs(high - B[i - 1][4]), abs(low - B[i - 1][4])) : high - low); if(tr.length > 14) tr.shift(); const atrv = tr.length < 14 ? NaN : tr.reduce((a, x) => a + x, 0) / 14; sum += volume || 0; cumV.push(sum);
    const volMean = (a, b) => (cumV[b] - cumV[a]) / max(1, b - a);
    const loN = j => { if(j < q.lbk) return NaN; let m = Infinity; for(let k = j - q.lbk; k <= j; k++) m = min(m, B[k][3]); return m }, hiN = j => { if(j < q.lbk) return NaN; let m = -Infinity; for(let k = j - q.lbk; k <= j; k++) m = max(m, B[k][2]); return m };
    /* 장세 · 알트 상태 */
    const { regime, lowGap, altRel } = D(Math.floor(time / DAY)), btcLow = !na(lowGap) && lowGap <= 0.0001, s3Zone = regime === 4 && btcLow, chg7 = i >= bars7 ? open / B[i - bars7][1] - 1 : NaN, s3Cond = s3Zone && !na(chg7) && chg7 > -q.s3Drop / 100;
    const gradeOn = !na(altRel), altLag = gradeOn && altRel < -q.altLagTh / 100, longGr = !gradeOn ? 0 : altLag ? 1 : 2, aOnly = q.longGradeA && gradeOn, w3Reg = regime === 1 || (regime === 2 && altLag), aZone = altLag && (regime === 1 || regime === 2);
    const s6Zone = regime === 2 && gradeOn && !altLag && !q.selfBtc, s6Cond = s6Zone && !na(chg7) && chg7 > -q.s3Drop / 100;
    const longDay = regime <= 2 && (!aOnly || altLag), shortDay = regime === 2 ? q.useS6 && s6Zone : regime === 3 ? q.useS4 || q.useS7 : regime === 4 && q.useS3 && s3Zone;
    days.push([regime, gradeOn ? altLag : null, aZone, longDay || shortDay]);
    if(q.useS3 && s3Zone && was && !was.s3Zone) evs.push(`${i} s3`); if(was && gradeOn && was.gradeOn && altLag !== was.altLag) evs.push(`${i} alt ${altLag}`); if(was && aZone !== was.aZone) evs.push(`${i} zone ${aZone}`);

    /* ATR 지그재그 */
    let newPivot = false;
    if(na(ep)){ ep = high; ei = i }
    else { const th = atrv * q.mult * EQ, turn = up => { pA = pB; pB = pC; pC = ep; iA = iB; iB = iC; iC = ei; cIsHigh = up; newPivot = true; zdir = up ? -1 : 1; ep = up ? low : high; ei = i };
      if(zdir >= 0){ if(high >= ep){ ep = high; ei = i } else if(ep - low > th && done) turn(true) }
      else if(low <= ep){ ep = low; ei = i } else if(high - ep > th && done) turn(false) }

    /* 대기 중인 주문의 체결 · 취소 */
    const sig = {}, isNew = {}, { w3, pb, s3, s4, s7 } = S;
    if(w3.on){ if(low <= w3.cancel || i - w3.bar > q.w3Expire) w3.on = false; else if(high > w3.entry){ sig.w3 = true; w3.on = false } }
    if(pb.on){ if(high > pb.cancel || i - pb.bar > q.pbExpire) pb.on = false; else if(low <= pb.entry){ sig.pb = true; pb.on = false } }
    if(s3.on){ if(high >= s3.cancel || i - s3.bar > q.w3Expire) s3.on = false; else if(low < s3.entry){ sig.s3 = true; s3.on = false } }
    if(s4.on){ if(low < s4.cancel || i - s4.bar > q.pbExpire) s4.on = false; else if(high >= s4.entry){ sig.s4 = true; s4.on = false } }
    if(s7.on){ if(low < s7.cancel || i - s7.bar > q.pbExpire) s7.on = false; else if(high >= s7.entry){ sig.s7 = true; s7.on = false } }

    /* 새 피벗이 확정되면 주문 준비 */
    let s5 = null, s6 = null; const arm = (k, o) => { Object.assign(S[k], { on: true, volOK: true, bar: i }, o); isNew[k] = true };
    if(newPivot){
      pv.push(pC); pvI.push(iC); if(pv.length > 6){ pv.shift(); pvI.shift() }
      const vBase = na(iB) ? NaN : volMean(max(0, iB - 101), iB - 1), vLegBC = na(iB) || !(vBase > 0) ? NaN : volMean(iB, iC) / vBase, vAB = na(iA) ? NaN : volMean(iA, iB), v21 = na(vAB) || vAB <= 0 ? NaN : volMean(iB, iC) / vAB;
      if(cIsHigh && q.useS5 && pv.length === 6){ const [q0, q1, q2, q3, q4, q5] = pv, v1 = q1 - q0, v3 = q3 - q2, v5 = q5 - q4, rising = q2 > q0 && q4 > q2 && q3 > q1 && q5 > q3;
        if(rising && !(v3 < v1 && v3 < v5) && close > q4 * 1.003) s5 = { entry: close, stop: q5 + 0.1 * atrv, t1: q4, t2: q2, t3: q0 } }
      if(!cIsHigh){
        lowCtx = pC <= loN(iC) && 1 - pC / hiN(iC) >= q.dropMin;
        if(q.useW3 && !na(pA) && pC > pA && pB > pA){ const leg = pB - pA, r2 = (pB - pC) / leg; if(r2 < q.shallowMax && close < pB) arm('w3', { entry: pB, cancel: pC, stop: pC - 0.1 * atrv, t1: pC + 1.618 * leg, t2: pC + 2 * leg, t3: pC + 2.618 * leg, volOK: na(v21) || v21 >= 0.75 }) }
        if(q.useS4 && !na(pB) && pB > pC && (pB - pC) * EQ >= q.s4MinAtr * atrv){ const legS = pB - pC, eS = pC + q.s4Ratio * legS;
          if(close < eS) arm('s4', { entry: eS, cancel: pC, stop: (q.s4StopMode === 0 && q.s4Ratio < 0.75 ? pC + 0.786 * legS : pB) + 0.1 * atrv, t1: pC * (pC / pB) ** 0.618, t2: pC * (pC / pB), t3: pC * (pC / pB) ** 1.618 }); else s4.on = false }
        if(q.useS7 && pv.length >= 4){ const o7 = pv[pv.length - 4], x7 = pA, a7 = pB, b7 = pC, imp7 = o7 - x7, ca7 = a7 - x7;
          if(imp7 > 0 && ca7 > 0 && b7 > x7 && b7 < a7){ const rB7 = (a7 - b7) / ca7, e7 = b7 + ca7;
            if(rB7 >= 0.382 && rB7 <= 0.886 && ca7 / imp7 <= 0.618 && e7 < o7 && e7 > a7 && close < e7) arm('s7', { entry: e7, cancel: b7, stop: e7 + 1.5 * atrv, t1: b7, t2: x7, t3: max(x7 - 0.618 * ca7, q.tick) }) } } }
      else {
        const lower = !na(pA) && pC < pA && pB < pA, leg = pA - pB, floor = f => max(pC - f * leg, pC * 0.02);
        if(q.useS6 && lower && (pC - pB) / leg < 0.5 && close > pB) s6 = { entry: close, stop: pC + 0.1 * atrv, t1: floor(1), t2: floor(1.618), t3: floor(2) };
        if(q.useS3 && lower && close > pB) arm('s3', { entry: pB, cancel: pC, stop: pC + 0.1 * atrv, t1: floor(1.618), t2: floor(2), t3: floor(2.618) });
        if(q.usePB && lowCtx && !na(pB) && pC > pB){ const legU = pC - pB, eU = pC - q.pbRatio * legU;
          if(close > eU) arm('pb', { entry: eU, cancel: pC, stop: q.pbStopMode === 0 ? max(eU - 1.5 * atrv, pB - 0.1 * atrv) : q.pbStopMode === 1 && q.pbRatio < 0.75 ? pC - 0.786 * legU - 0.1 * atrv : pB - 0.1 * atrv, t1: pC + 0.618 * legU, t2: pC + legU, t3: pC + 1.618 * legU, volOK: na(vLegBC) || vLegBC >= 1 });
          else pb.on = false } } }

    /* 엄선을 통과하는 대기 주문 (Pass), 봉이 열릴 때 걸려 있던 주문이 이 봉의 장세에서 통과하는지 (P0), 봉마다 알릴 일 */
    const reg = { w3: w3Reg, pb: regime === 1 || regime === 2, s3: s3Cond, s4: regime === 3, s7: regime === 3 }, ok = (k, o) => !!o && o.on && reg[k] && (k !== 'w3' && k !== 'pb' || ((o.volOK || altLag) && (!aOnly || altLag))) && rrOf(o.entry, o.stop, o.t1) >= q.minRR;
    const w3Bull = regime === 2 && longGr === 1, wtPB = longGr === 1 ? q.multA : longGr === 2 ? q.multB : 1, wt = { w3: w3Bull ? q.multU : wtPB, pb: wtPB }, Pass = {}, P0 = {};
    for(const [k, no] of KEY){ Pass[k] = ok(k, S[k]); P0[k] = ok(k, was && was.S[k]); const p1 = !!was && was.Pass[k];
      if(P0[k] && !p1) evs.push(`${i} in ${no}`); if(p1 && !P0[k]) evs.push(`${i} out ${no}`); if(P0[k] && p1 && wt[k] !== was.wt[k]) evs.push(`${i} size ${no}`);
      if(P0[k] && !sig[k] && (!S[k].on || isNew[k])) evs.push(`${i} gone ${no}`); if(Pass[k] && isNew[k]) evs.push(`${i} arm ${no}`) }

    /* 살아 있는 타점의 진행. 같은 봉에서 손절과 익절에 모두 닿으면 손절 */
    const closePos = (p, px, why) => { p.out = { i, px, why, R: netR(p.got + (p.keep ? 1 : 1 - p.stage / 3) * (px - p.e) * p.dir / riskOf(p), riskOf(p) / p.e, i - p.bar) } };
    const stepPos = (p, k, tp, ns) => { p.stage = k; if(!p.keep){ p.got += (tp - p.e) * p.dir / riskOf(p) / 3; p.s = ns } };
    for(let m = posA.length - 1; m >= 0; m--){ const p = posA[m], fav = p.dir > 0 ? high : low; let endPx = NaN, why = '';
      if(((p.dir > 0 ? low : high) - p.s) * p.dir <= 0){ endPx = p.s; why = p.stage === 0 || p.keep ? 'stop' : p.stage === 1 ? 'be' : 'tp1' }
      else { if(p.stage === 0 && (fav - p.t1) * p.dir >= 0) stepPos(p, 1, p.t1, p.e); if(p.stage === 1 && (fav - p.t2) * p.dir >= 0) stepPos(p, 2, p.t2, p.t1);
        if(p.stage === 2 && (fav - p.t3) * p.dir >= 0){ endPx = p.t3; why = 'tp3' } else if(i - p.bar >= q.maxHold){ endPx = close; why = 'time' } }
      if(!na(endPx)){ closePos(p, endPx, why); posA.splice(m, 1) } }
    if(late && late.on && (late.dir > 0 ? low <= late.stop || high >= late.t1 : high >= late.stop || low <= late.t1)) late.on = false;

    /* 새 타점 (원본의 순서: ① ② ③ ④ ⑦ ⑥ ⑤) */
    let last = null;
    const draw = (no, o, isLong, volOK, regOK, grade, m) => { const rr1 = abs(o.t1 - o.entry) / max(abs(o.entry - o.stop), q.tick), aligned = regOK && volOK && rr1 >= (no === 6 ? s6Need : q.minRR) && !(aOnly && grade === 2); if(!aligned && q.onlyAligned) return;
      const g = aligned ? grade : 0, p = { i, no, dir: isLong ? 1 : -1, aligned, g, e: o.entry, s0: o.stop, s: o.stop, t1: o.t1, t2: o.t2, t3: o.t3, bar: i, keep: g === 1 && q.holdA, stage: 0, got: 0, out: null };
      sigs.push(p); if(((isLong ? low : high) - o.stop) * p.dir <= 0) closePos(p, o.stop, 'stop0'); else posA.push(p);
      last = { bar: i, no, dir: p.dir, entry: o.entry, stop: o.stop, t1: o.t1, ok: aligned, m: aligned ? m : 1, on: isLong ? low > o.stop : high < o.stop } };
    if(sig.w3) draw(1, w3, true, w3.volOK || altLag, w3Reg, longGr, wt.w3); if(sig.pb) draw(2, pb, true, pb.volOK || altLag, regime === 1 || regime === 2, longGr, wt.pb);
    if(sig.s3) draw(3, s3, false, true, s3Cond, 0, q.multS); if(sig.s4) draw(4, s4, false, true, regime === 3, 0, q.multS); if(sig.s7) draw(7, s7, false, true, regime === 3, 0, q.multS);
    if(s6) draw(6, s6, false, true, s6Cond, 0, q.multS); if(s5) draw(5, s5, false, true, regime === 3, 0, q.multS);
    if(last) late = last;

    was = { S: Object.fromEntries(KEY.map(([k]) => [k, { ...S[k] }])), Pass, s3Zone, gradeOn, altLag, aZone, wt };
    if(done) continue;

    /* 마지막 봉: 걸려 있는 주문, 늦은 진입, ⑥이 곧 나올 수 있는지 */
    const s6Px = ep - q.mult * atrv, s6Lim = max(pC, (max(ep - (pB - pC), ep * 0.02) + s6Need * (ep + 0.1 * atrv)) / (1 + s6Need)), s6Wait = q.useS6 && s6Cond && zdir === 1 && !cIsHigh && pB > pC && ep < pB && (ep - pC) / (pB - pC) < 0.5 && s6Px > s6Lim;
    const pend = KEY.filter(([k]) => S[k].on && (Pass[k] || !q.onlyAligned)).map(([k, no]) => ({ no, pass: Pass[k], ...S[k], g: k === 'w3' || k === 'pb' ? (Pass[k] ? longGr : 0) : 0 }));
    let lv = null; if(late){ const ago = i - late.bar, lim = late.entry + late.dir * q.lateMax * abs(late.entry - late.stop), fit = !q.onlyAligned || (late.no <= 2 ? regime <= 2 : late.no === 3 ? regime === 4 : late.no === 6 ? regime === 2 : regime === 3), near = (close - lim) * late.dir <= 0, gap = abs(close - late.stop) / close * 100;
      lv = { ...late, ago, lim, gap, go: late.on && late.ok && fit && near && ago <= q.lateBars && (close - late.stop) * late.dir > 0 && gap >= 0.3, size: late.m * 100 * min(1 / gap, 1.5 / (abs(late.entry - late.stop) / late.entry * 100)) } }
    return { sigs, evs, days, pend, late: lv, s6Wait: s6Wait ? { px: s6Px, lim: s6Lim, touch: low <= s6Px } : null } } };
