/* 내 지표: ④ 와이코프 Spring/UTAD 타점 v5.1 (WYK5). 직접 만든 파인 스크립트를 규칙 그대로 옮긴 것.
   봉마다 원본 순서대로: 박스 잠금 → 박스 이탈·만료 → 롱 Spring (이탈 → 복귀 → SOS → 진입 주문) → 숏 UTAD → 체결 → 포지션 관리.
   v5.1 (2026-12-11 백테스트 반영): ① 지정가가 체결되기 전에 가격이 손절선을 먼저 지나가면 주문 취소 ② 기본 진입 = SOS/SOW 봉 종가(손절·익절 판정은 다음 봉부터)
   ③ 체결 시간 제한 기본값 끔.
   성과 표는 이 사이트에서 불러온 봉으로 계산한 값이에요 (수수료 반영, 같은 봉에서는 손절 먼저). */
(() => {
const { DEFS } = LC.IND;
const GY = '#787b86', OR = '#ff9800', WH = '#e9ecf2', CL = '#089981', CS = '#f23645';
const SH = { kind:'shapes', key:'_sh', color: CL, color2: CS, name:'롱 색 / 숏 색' };
const fin = x => x != null && isFinite(x);
const px = (x, v) => !fin(x) ? '-' : LC.fmtN ? LC.fmtN(x, v && v.prec != null ? v.prec : LC.autoPrec(x)) : String(x);
const nf = (x, d) => { if(!fin(x)) return '-'; const s = String(+(+x).toFixed(d)); return s === '-0' ? '0' : s };
const atrOf = (B, p) => { const o = new Array(B.length).fill(null); let r = null, s = 0;
  for(let i = 0; i < B.length; i++){ const b = B[i], tr = i === 0 ? b.high - b.low : Math.max(b.high - b.low, Math.abs(b.high - B[i - 1].close), Math.abs(b.low - B[i - 1].close));
    if(r == null){ s += tr; if(i === p - 1){ r = s / p; o[i] = r } } else { r = (r * (p - 1) + tr) / p; o[i] = r } } return o };
const smaOf = (a, p) => { const o = new Array(a.length).fill(null); let s = 0; for(let i = 0; i < a.length; i++){ s += a[i]; if(i >= p) s -= a[i - p]; if(i >= p - 1) o[i] = s / p } return o };
/* 한국 시간 분 (0~1439), 세션 "HHMM-HHMM" 안인지 */
const kstMin = t => ((((t + 32400) % 86400) + 86400) % 86400) / 60;
const inSes = (t, s, e) => { const m = kstMin(t); return s === e ? false : s < e ? m >= s && m < e : m >= s || m < e };
const kstDay = t => Math.floor((t + 32400) / 86400);
const SES = { ent:[1200, 120], asia:[600, 840], lon:[840, 1200], ny:[1200, 120] };

const CN = ['전체', '롱 (Spring)', '숏 (UTAD)', '이탈 깊이 1.13 미만', '이탈 깊이 1.13~1.272', '스윕 거래량 2배 미만', '스윕 거래량 2~3배', '스윕 거래량 3배 이상', '박스 폭 1% 미만', '박스 폭 1~3%', '박스 폭 3% 이상', '체결: 아시아', '체결: 런던', '체결: 뉴욕', '체결: 그 외', '진입: FVG 지정가', '진입: 다리 50% 지정가', '진입: SOS/SOW 종가'];
const JN = ['스윕 후 박스 이탈 (1.272 밖 마감)', '박스 안으로 복귀 없음', '스윕 거래량 부족', 'SOS/SOW 없음 (시간 초과)', 'SOS/SOW 다리 거래량 부족', '손익비 미달', '미체결 (시간 초과·허용 구간 밖)', '체결 전 1차 목표 도달 (놓침)', '다른 신호 진행 중', '하루 진입 한도', '체결 전 손절선 도달 (주문 취소)'];
const NC = CN.length, NJ = JN.length;

function wyk(c, p, st, v){
  const n = c.length, R = Math.round, sig = new Array(n).fill(0);
  if(n < 40) return { x: [], _sh:{ panel:[['상태', '봉이 모자라요', GY]] }, _sig: sig };
  const rngN = Math.max(10, R(+p.rngN)), rngK = +p.rngK, rngMin = +p.rngMin, edgeP = +p.edgeP, edgeN = Math.max(1, R(+p.edgeN)), maxAge = Math.max(20, R(+p.maxAge));
  const minDep = +p.minDep, maxDep = +p.maxDep, reclaimN = Math.max(1, R(+p.reclaimN)), volMult = +p.volMult;
  const sosPct = +p.sosPct, sosN = Math.max(3, R(+p.sosN)), legVol = +p.legVol, fvgMin = +p.fvgMin, entK = R(+p.entK) || 0, mkt = entK === 0, entMid = entK === 2, fillN = Math.max(1, R(+p.fillN));
  const useSes = +p.useSes !== 0, slBuf = +p.slBuf, tp2M = +p.tp2M, minRR = +p.minRR, tp1Pct = +p.tp1Pct, beMove = +p.beMove !== 0, feePct = +p.fee, maxDay = Math.max(1, R(+p.maxDay));
  const showBox = +p.showBox !== 0, showSw = +p.showSw !== 0, showTbl = +p.showTbl !== 0;
  const atrR = atrOf(c, 100), atrS = atrOf(c, 14), vol = c.map(b => +b.volume || 0), volAvg = smaOf(vol, 20);
  const cN = new Array(NC).fill(0), cW = new Array(NC).fill(0), cR = new Array(NC).fill(0), jN = new Array(NJ).fill(0);
  const add = (k, r) => { cN[k]++; if(r > 0) cW[k]++; cR[k] += r }, rej = j => { jN[j]++ };
  let nBox = 0, nSweep = 0, nSetup = 0;
  let locked = false, bTop = NaN, bBot = NaN, bStart = 0, bLock = 0, bx = null, lnU1 = null, lnU2 = null, lnD1 = null, lnD2 = null;
  let stL = 0, stS = 0, lX = NaN, lBar = 0, lVol = 0, lAvg = null, lRec = 0, lFvT = null, lFvB = null, lLegV = 0, lHi = NaN;
  let sX = NaN, sBar = 0, sVol = 0, sAvg = null, sRec = 0, sFvT = null, sFvB = null, sLegV = 0, sLo = NaN;
  let oDir = 0, oEnt = NaN, oSl = NaN, oTp1 = NaN, oTp2 = NaN, oBar = 0, oMkt = false, oDepC = 0, oVolC = 0, oWidC = 0, oEntC = 0, oLine = null;
  const past = [];   /* 끝난 거래 (지난 성적용, js/sighist.js) */
  let pDir = 0, pEnt = NaN, pSl = NaN, pCurSl = NaN, pTp1 = NaN, pTp2 = NaN, pTp1Done = false, pBar = 0, pStart = 0, pDepC = 0, pVolC = 0, pWidC = 0, pEntC = 0, pSesC = 0, plE = null, plS = null, plT1 = null, plT2 = null, pTip = '';
  let dayCnt = 0;
  const boxes = [], lines = [], texts = [], marks = [], ev = {};
  const t0 = c[0].time;
  for(let i = 0; i < n; i++){ const b = c[i], t = b.time, aS = atrS[i], aR = atrR[i], hasVol = volAvg[i] != null && volAvg[i] > 0;
    if(i > 0 && kstDay(t) !== kstDay(c[i - 1].time)) dayCnt = 0;
    let w = bTop - bBot;
    /* 박스 잠금 */
    if(!locked && i >= rngN && aR != null && pDir === 0 && oDir === 0){ let hh = -Infinity, ll = Infinity; for(let k = i - rngN; k < i; k++){ hh = Math.max(hh, c[k].high); ll = Math.min(ll, c[k].low) }
      const ww = hh - ll;
      if(ww <= rngK * aR && ww >= rngMin * aR && b.close < hh && b.close > ll){ let tc = 0, bc = 0; const zone = ww * edgeP / 100;
        for(let k = i - rngN; k < i; k++){ if(c[k].high >= hh - zone) tc++; if(c[k].low <= ll + zone) bc++ }
        if(tc >= edgeN && bc >= edgeN){ locked = true; bTop = hh; bBot = ll; bStart = i - rngN; bLock = i; nBox++; stL = 0; stS = 0;
          if(showBox){ const wd = bTop - bBot, t1 = c[bStart].time;
            bx = { t1, t2: t, hi: bTop, lo: bBot, col: GY, a: .08, border: true }; boxes.push(bx);
            lnU1 = { t1, t2: t, p: bTop + 0.13 * wd, col: CS, a: .4, w: 1, dot: true }; lnU2 = { t1, t2: t, p: bTop + 0.272 * wd, col: CS, a: .6, w: 1, dash: true };
            lnD1 = { t1, t2: t, p: bBot - 0.13 * wd, col: CL, a: .4, w: 1, dot: true }; lnD2 = { t1, t2: t, p: bBot - 0.272 * wd, col: CL, a: .6, w: 1, dash: true }; lines.push(lnU1, lnU2, lnD1, lnD2) } else bx = null } } }
    w = bTop - bBot;
    if(locked && showBox && bx){ bx.t2 = t; lnU1.t2 = t; lnU2.t2 = t; lnD1.t2 = t; lnD2.t2 = t }
    /* 박스 이탈·만료 (지정가·포지션이 없을 때만 버림) */
    const boxBroken = locked && (b.close > bTop + maxDep * w || b.close < bBot - maxDep * w), boxOld = locked && i - bLock > maxAge && stL === 0 && stS === 0;
    if((boxBroken || boxOld) && oDir === 0 && pDir === 0){ if(boxBroken && (stL > 0 || stS > 0)) rej(0); locked = false; stL = 0; stS = 0 }
    /* 롱: Spring */
    if(locked && pDir === 0){
      if(stL === 0 && b.low < bBot - minDep * w){ stL = 1; lX = b.low; lBar = i; lVol = vol[i]; lAvg = volAvg[i - 1]; lHi = b.high; nSweep++ }
      else if(stL === 1){ lX = Math.min(lX, b.low); lHi = Math.max(lHi, b.high); lVol = Math.max(lVol, vol[i]) }
      if(stL === 1){
        if(b.close < bBot - maxDep * w){ rej(0); stL = 0 }
        else if(b.close > bBot){ const volOk = volMult === 0 || !hasVol || lAvg == null || lVol >= volMult * lAvg;
          if(!volOk){ rej(2); stL = 0 } else { stL = 2; lRec = i; lFvT = null; lFvB = null; lLegV = vol[i]; if(showSw) marks.push({ time: t, price: b.low, d: 1, text: 'Spring', tip: `Spring: 박스 아래 끝 ${px(bBot, v)}를 털고 복귀 (이탈 깊이 ${nf((bBot - lX) / w + 1, 3)} 확장)` }) } }
        else if(i - lBar >= reclaimN){ rej(1); stL = 0 } }
      else if(stL === 2){ if(b.low < lX) lX = b.low; lLegV = Math.max(lLegV, vol[i]); lHi = Math.max(lHi, b.high);
        if(i >= 2 && b.low > c[i - 2].high && i - 2 >= lBar && aS != null && b.low - c[i - 2].high >= fvgMin * aS){ lFvT = b.low; lFvB = c[i - 2].high }
        if(b.close < bBot - maxDep * w){ rej(0); stL = 0 }
        else if(b.close >= bBot + sosPct / 100 * w){ const legOk = legVol === 0 || !hasVol || lAvg == null || lLegV >= legVol * lAvg;
          if(!legOk){ rej(4); stL = 0 }
          else { const useF = !mkt && lFvT != null, ent = mkt ? b.close : useF ? (entMid ? (lFvT + lFvB) / 2 : lFvT) : lX + 0.5 * (lHi - lX), sl = lX - slBuf * (aS || 0), tp1 = bTop > ent + 0.25 * w ? bTop : ent + 0.5 * w, tp2 = Math.max(tp1, bTop + tp2M * w), rsk = ent - sl, rr = rsk > 0 ? (tp2 - ent) / rsk : 0;
            if(rsk <= 0 || rr < minRR){ rej(5); stL = 0 }
            else if(oDir !== 0 || pDir !== 0){ rej(8); stL = 0 }
            else { nSetup++; oDir = 1; oEnt = ent; oSl = sl; oTp1 = tp1; oTp2 = tp2; oBar = i; oMkt = mkt; const dep = (bBot - lX) / w, vm = lAvg == null || lAvg === 0 ? 0 : lVol / lAvg, wp = w / b.close;
              oDepC = dep < 0.13 ? 3 : 4; oVolC = vm < 2 ? 5 : vm < 3 ? 6 : 7; oWidC = wp < 0.01 ? 8 : wp < 0.03 ? 9 : 10; oEntC = mkt ? 17 : useF ? 15 : 16; stL = 3;
              oLine = mkt ? null : { t1: t, t2: t, p: oEnt, col: OR, a: 1, w: 1, label: '지정가 대기 ' + px(oEnt, v) }; if(oLine) lines.push(oLine) } } }
        else if(i - lRec > sosN){ rej(3); stL = 0 } } }
    /* 숏: UTAD */
    if(locked && pDir === 0){
      if(stS === 0 && b.high > bTop + minDep * w){ stS = 1; sX = b.high; sBar = i; sVol = vol[i]; sAvg = volAvg[i - 1]; sLo = b.low; nSweep++ }
      else if(stS === 1){ sX = Math.max(sX, b.high); sLo = Math.min(sLo, b.low); sVol = Math.max(sVol, vol[i]) }
      if(stS === 1){
        if(b.close > bTop + maxDep * w){ rej(0); stS = 0 }
        else if(b.close < bTop){ const volOk = volMult === 0 || !hasVol || sAvg == null || sVol >= volMult * sAvg;
          if(!volOk){ rej(2); stS = 0 } else { stS = 2; sRec = i; sFvT = null; sFvB = null; sLegV = vol[i]; if(showSw) marks.push({ time: t, price: b.high, d: -1, text: 'UTAD', tip: `UTAD: 박스 위 끝 ${px(bTop, v)}를 털고 복귀 (이탈 깊이 ${nf((sX - bTop) / w + 1, 3)} 확장)` }) } }
        else if(i - sBar >= reclaimN){ rej(1); stS = 0 } }
      else if(stS === 2){ if(b.high > sX) sX = b.high; sLegV = Math.max(sLegV, vol[i]); sLo = Math.min(sLo, b.low);
        if(i >= 2 && b.high < c[i - 2].low && i - 2 >= sBar && aS != null && c[i - 2].low - b.high >= fvgMin * aS){ sFvT = c[i - 2].low; sFvB = b.high }
        if(b.close > bTop + maxDep * w){ rej(0); stS = 0 }
        else if(b.close <= bTop - sosPct / 100 * w){ const legOk = legVol === 0 || !hasVol || sAvg == null || sLegV >= legVol * sAvg;
          if(!legOk){ rej(4); stS = 0 }
          else { const useF = !mkt && sFvB != null, ent = mkt ? b.close : useF ? (entMid ? (sFvT + sFvB) / 2 : sFvB) : sX - 0.5 * (sX - sLo), sl = sX + slBuf * (aS || 0), tp1 = bBot < ent - 0.25 * w ? bBot : ent - 0.5 * w, tp2 = Math.min(tp1, bBot - tp2M * w), rsk = sl - ent, rr = rsk > 0 ? (ent - tp2) / rsk : 0;
            if(rsk <= 0 || rr < minRR){ rej(5); stS = 0 }
            else if(oDir !== 0 || pDir !== 0){ rej(8); stS = 0 }
            else { nSetup++; oDir = -1; oEnt = ent; oSl = sl; oTp1 = tp1; oTp2 = tp2; oBar = i; oMkt = mkt; const dep = (sX - bTop) / w, vm = sAvg == null || sAvg === 0 ? 0 : sVol / sAvg, wp = w / b.close;
              oDepC = dep < 0.13 ? 3 : 4; oVolC = vm < 2 ? 5 : vm < 3 ? 6 : 7; oWidC = wp < 0.01 ? 8 : wp < 0.03 ? 9 : 10; oEntC = mkt ? 17 : useF ? 15 : 16; stS = 3;
              oLine = mkt ? null : { t1: t, t2: t, p: oEnt, col: OR, a: 1, w: 1, label: '지정가 대기 ' + px(oEnt, v) }; if(oLine) lines.push(oLine) } } }
        else if(i - sRec > sosN){ rej(3); stS = 0 } } }
    /* 체결: SOS/SOW 봉 종가는 그 봉에서 바로(손절·익절 판정은 다음 봉부터), 되돌림 지정가는 다음 봉부터 닿으면.
       지정가가 닿기 전에 손절선을 먼저 지나가면 셋업 무효로 주문 취소 (v5.1) */
    const sesOk = !useSes || inSes(t, ...SES.ent); let filledNow = false, doFill = false;
    const drop = j => { rej(j); oDir = 0; stL = 0; stS = 0; if(oLine) oLine.label = null };
    if(oDir !== 0 && oLine) oLine.t2 = t;
    if(oDir !== 0 && oMkt && i === oBar){ if(!sesOk) drop(6); else if(dayCnt >= maxDay) drop(9); else doFill = true }
    else if(oDir !== 0 && !oMkt && i > oBar){ const touched = oDir === 1 ? b.low <= oEnt : b.high >= oEnt, ran = oDir === 1 ? b.high >= oTp1 : b.low <= oTp1, stopped = oDir === 1 ? b.low <= oSl : b.high >= oSl;
      if(stopped && !(touched && sesOk)) drop(10);
      else if(touched && sesOk && dayCnt >= maxDay) drop(9);
      else if(touched && sesOk) doFill = true;
      else if(ran) drop(7);
      else if(i - oBar > fillN) drop(6) }
    if(doFill){ pDir = oDir; pEnt = oEnt; pSl = oSl; pCurSl = oSl; pTp1 = oTp1; pTp2 = oTp2; pTp1Done = false; pBar = i; pStart = oMkt ? i + 1 : i; pDepC = oDepC; pVolC = oVolC; pWidC = oWidC; pEntC = oEntC;
      pSesC = inSes(t, ...SES.ny) ? 13 : inSes(t, ...SES.lon) ? 12 : inSes(t, ...SES.asia) ? 11 : 14; dayCnt++; filledNow = true; oDir = 0; stL = 0; stS = 0; if(oLine) oLine.label = null;
      const how = oMkt ? 'SOS/SOW 봉 종가' : '되돌림 지정가';
      pTip = `${pDir === 1 ? '롱 (Spring → SOS, ' : '숏 (UTAD → SOW, '}${how})\n진입 ${px(pEnt, v)}\n손절 ${px(pSl, v)}\n1차 ${px(pTp1, v)} (박스 반대편 끝, ${nf(tp1Pct, 0)}% 정리)\n2차 ${px(pTp2, v)} (박스 폭 측정)\n손익비(2차) ${nf(Math.abs(pTp2 - pEnt) / Math.abs(pEnt - pSl), 1)}\n${CN[pEntC]} / ${CN[pDepC]} / ${CN[pVolC]}`;
      marks.push({ time: t, price: pDir === 1 ? b.low : b.high, d: pDir, text: pDir === 1 ? '롱' : '숏', tip: pTip });
      plE = { t1: t, t2: t, p: pEnt, col: GY, a: .8, w: 1 }; plS = { t1: t, t2: t, p: pSl, col: CS, a: .7, w: 1 }; plT1 = { t1: t, t2: t, p: pTp1, col: CL, a: .5, w: 1, dash: true }; plT2 = { t1: t, t2: t, p: pTp2, col: CL, a: .7, w: 1 }; lines.push(plE, plS, plT1, plT2);
      sig[i] = pDir; ev[i] = { up: pDir === 1, msg: `와이코프 ${pDir === 1 ? '롱 (Spring)' : '숏 (UTAD)'} ${v && v.sym ? v.sym : ''} ${oMkt ? '진입(SOS/SOW 봉 종가)' : '체결'} ${px(pEnt, v)} / 손절 ${px(pSl, v)} / 1차 ${px(pTp1, v)} / 2차 ${px(pTp2, v)}` } }
    /* 포지션 관리 (같은 봉에서는 손절 먼저) */
    if(pDir !== 0 && i >= pStart){ const rsk = Math.abs(pEnt - pSl), f1 = tp1Pct / 100, r1 = Math.abs(pTp1 - pEnt) / rsk; let done = false, res = 0;
      const slHit = pDir === 1 ? b.low <= pCurSl : b.high >= pCurSl;
      if(slHit){ const rx = (pDir === 1 ? pCurSl - pEnt : pEnt - pCurSl) / rsk; res = pTp1Done ? f1 * r1 + (1 - f1) * rx : rx; done = true }
      else if(!filledNow){
        if(!pTp1Done && (pDir === 1 ? b.high >= pTp1 : b.low <= pTp1)){ pTp1Done = true; if(beMove) pCurSl = pEnt }
        if(pDir === 1 ? b.high >= pTp2 : b.low <= pTp2){ const r2 = Math.abs(pTp2 - pEnt) / rsk; res = pTp1Done ? f1 * r1 + (1 - f1) * r2 : r2; done = true } }
      if(plE){ plE.t2 = t; plS.t2 = t; plT1.t2 = t; plT2.t2 = t }
      if(done){ const rNet = res - feePct / 100 * pEnt / rsk; past.push({ t0: c[pBar].time, t, d: pDir, e: pEnt, rk: rsk, g: res, tp: pTp2, nm: pDir === 1 ? 'Spring' : 'UTAD' });
        [0, pDir === 1 ? 1 : 2, pDepC, pVolC, pWidC, pSesC, pEntC].forEach(k => add(k, rNet));
        texts.push({ time: t, price: pDir === 1 ? b.high : b.low, up: pDir === 1, text: (rNet > 0 ? '+' : '') + nf(rNet, 2) + 'R', col: rNet > 0 ? 'u' : 'd', tip: pTip + `\n\n결과 ${(rNet > 0 ? '+' : '') + nf(rNet, 2)}R (수수료 후)` });
        if(!ev[i]) ev[i] = { up: rNet > 0, msg: `와이코프: 포지션 종료 ${(rNet > 0 ? '+' : '') + nf(rNet, 2)}R` };
        pDir = 0; plE = null; locked = false; stL = 0; stS = 0 } }
  }
  /* 진행 중: 선에 가격 꼬리표 */
  if(pDir !== 0 && plE){ [[plE, '진입 '], [plS, pTp1Done && beMove ? '손절 (본절) ' : '손절 '], [plT1, '1차 '], [plT2, '2차 ']].forEach(([l, k]) => { l.t2 = null; l.label = k + px(l.p, v) }); if(pTp1Done && beMove) plS.p = pCurSl }
  if(oDir !== 0 && oLine) oLine.t2 = null;
  if(locked && bx){ bx.t2 = null; [lnU1, lnU2, lnD1, lnD2].forEach(l => { l.t2 = null }) }
  const panel = [];
  if(showTbl){ const last = c[n - 1];
    panel.push(['상태', pDir === 1 ? '롱 진행 중' : pDir === -1 ? '숏 진행 중' : oDir !== 0 ? `${oDir === 1 ? '롱' : '숏'} 지정가 대기 ${px(oEnt, v)}` : stL === 2 ? 'Spring 뒤 SOS 대기' : stS === 2 ? 'UTAD 뒤 SOW 대기' : locked ? '박스 안 (스윕 대기)' : '박스 찾는 중', pDir === 1 || oDir === 1 ? 'u' : pDir === -1 || oDir === -1 ? 'd' : WH]);
    panel.push(['박스', locked ? `${px(bBot, v)} ~ ${px(bTop, v)} (폭 ${nf((bTop - bBot) / last.close * 100, 2)}%)` : '-', WH]);
    if(+p.mini){ panel.push(['전체', cN[0] === 0 ? '신호 없음' : `${cN[0]}건 · 승률 ${nf(cW[0] * 100 / cN[0], 0)}% · 평균 ${nf(cR[0] / cN[0], 2)}R`, cN[0] === 0 ? GY : cR[0] > 0 ? 'u' : 'd']) }
    else { for(let k = 0; k < NC; k++){ if(k === 0 || cN[k] > 0) panel.push([k === 0 ? '전체' : '└ ' + CN[k], cN[k] === 0 ? '신호 없음' : `${cN[k]}건 · 승률 ${nf(cW[k] * 100 / cN[k], 0)}% · 평균 ${cR[k] / cN[k] > 0 ? '+' : ''}${nf(cR[k] / cN[k], 2)}R`, cN[k] === 0 ? GY : cR[k] > 0 ? 'u' : 'd']) }
      panel.push(['박스 / 스윕 / 셋업', `${nBox} / ${nSweep} / ${nSetup}`, WH]);
      const js = jN.map((k, j) => [k, j]).filter(x => x[0] > 0).sort((a, b) => b[0] - a[0]);
      js.forEach(([k, j], q) => panel.push([q === 0 ? '걸러진 이유' : '', `${JN[j]} · ${k}회`, GY]));
      const D = new Date((t0 + 32400) * 1000);
      panel.push(['주의', `${String(D.getUTCFullYear()).slice(2)}-${String(D.getUTCMonth() + 1).padStart(2, '0')}-${String(D.getUTCDate()).padStart(2, '0')}부터 불러온 봉만 집계 · 수수료 왕복 ${nf(feePct, 2)}% · 돈 버는 타점으로 확인된 신호가 아니에요 (4년 백테스트 건당 −0.05R)`, GY]) } }
  const xe = ev[n - 2];
  return { x: [], _sh:{ boxes: boxes.slice(-60), lines: lines.slice(-300), marks: marks.slice(-200), texts: texts.slice(-200), panel }, _sig: sig, _ev: xe ? { t: c[n - 2].time, ...xe } : null, _hist: () => past,
    _open: () => { if(!pDir) return []; const rk = Math.abs(pEnt - pSl), f1 = tp1Pct / 100, one = pTp1 === pTp2; return [{ t0: c[pBar].time, d: pDir, e: pEnt, rk, sl: pCurSl, tp: pTp1Done ? pTp2 : pTp1, f: pTp1Done ? 1 - f1 : one ? 1 : f1, ns: !pTp1Done && !one && beMove ? pEnt : null, st: pTp1Done ? 1 : 0, rem: pTp1Done ? 1 - f1 : 1, got: pTp1Done ? f1 * Math.abs(pTp1 - pEnt) / rk : 0, end: null, nm: pDir === 1 ? 'Spring' : 'UTAD' }] },
    _st: { locked, bTop, bBot, stL, stS, oDir, oEnt, pDir, pEnt, pSl, pTp1, pTp2, nBox, nSweep, nSetup, cN, cW, cR, jN } };
}

const evAlert = r => r && r._ev ? { t: r._ev.t, up: r._ev.up, msg: r._ev.msg } : null;
const chips = (ind) => [{ k:'more', label:'과거 더 보기', tip:'과거 봉을 더 불러와 성과 표를 더 길게 봐요' }, { k:'mini', label: +ind.params.mini ? '표 펴기' : '표 접기', tip:'성과 표를 세 줄만 남기거나 다시 펴요' }];
const chip = async (k, ind, v) => { if(k === 'mini'){ ind.params.mini = +ind.params.mini ? 0 : 1; v.computeInd(ind, true); v.renderLegendInds(); v.app.save(); return }
  if(k === 'more'){ if(v._moreBusy) return; v._moreBusy = true; LC.toast && LC.toast('과거 봉을 더 불러오는 중이에요…', '', 2500); try{ for(let i = 0; i < 2 && !v.noMore; i++) await v.loadMore() }catch(e){} v._moreBusy = false; v.chart.timeScale().scrollToRealTime(); LC.toast && LC.toast(`지금 ${v.candles.length.toLocaleString('en-US')}봉으로 다시 계산했어요`, '', 3000) } };
const P = { rngN:40, rngK:6, rngMin:1.5, edgeP:20, edgeN:3, maxAge:200,
  minDep:0, maxDep:0.272, reclaimN:3, volMult:1.5,
  sosPct:50, sosN:24, legVol:1, fvgMin:0.1, entK:0, fillN:32,
  useSes:0, slBuf:0.1, tp2M:1, minRR:2, tp1Pct:40, beMove:1, fee:0.10, maxDay:2,
  showBox:1, showSw:1, showTbl:1, mini:0 };
const LB = { rngN:'박스를 찾는 봉 수', rngK:'박스 최대 폭 (ATR(100) 배수, 클수록 박스가 자주 잡혀요)', rngMin:'박스 최소 폭 (ATR 배수)', edgeP:'끝 닿음 판정 범위 (박스 폭의 %)', edgeN:'위·아래 끝을 각각 최소 몇 봉이 닿아야 박스', maxAge:'박스 유지 최대 봉 수 (지나면 새로 찾음)',
  minDep:'최소 이탈 깊이 (박스 폭 대비, 0.13 = 1.13 확장)', maxDep:'무효 깊이: 몸통이 이 확장 밖에서 마감하면 박스 이탈 (0.272 = 1.272)', reclaimN:'이탈 후 박스 안 종가 복귀를 기다리는 봉 수', volMult:'스윕 구간 최대 거래량 ≥ 20봉 평균의 몇 배 (0 = 끔)',
  sosPct:'SOS/SOW 기준: 박스 안쪽 몇 %까지 종가로 진행', sosN:'복귀 후 SOS/SOW를 기다리는 봉 수', legVol:'SOS/SOW 다리 최대 거래량 ≥ 평균의 몇 배 (0 = 끔)', fvgMin:'최소 FVG 크기 (ATR 배수)', entK:'진입 방식 (지정가는 FVG가 없으면 다리 50%)', fillN:'지정가를 기다리는 봉 수 (되돌림 지정가일 때)',
  useSes:'뉴욕 킬존~오전(한국 20~02시)에만 체결 (지정가 대기는 계속)', slBuf:'손절 여유 (ATR 배수, 스윕 끝 바깥)', tp2M:'2차 목표: 박스 반대편 끝 + 박스 폭의 몇 배 (0 = 반대편 끝)', minRR:'최소 손익비 (2차 목표 기준)', tp1Pct:'1차(박스 반대편 끝)에서 정리 비율 (%)', beMove:'1차 익절 후 손절을 본절로', fee:'왕복 수수료 (%)', maxDay:'하루 최대 진입 횟수',
  showBox:'박스와 1.13 / 1.272 선 보기', showSw:'Spring / UTAD 표시', showTbl:'성과 표 보기' };
DEFS.WYK5 = { label:'④ 와이코프 Spring/UTAD 타점 v5.1', overlay:true, params: P, labels: LB, colors:['rgba(0,0,0,0)'], series:[{ key:'x', type:'line', name:'' }], fill: SH, title:() => '와이코프 타점', calc: wyk, alert: evAlert, minAll: 0,
  ui:{ bool:['useSes', 'beMove', 'showBox', 'showSw', 'showTbl'], sel:{ entK:[[0, 'SOS/SOW 봉 종가 (시장가)'], [1, '되돌림 지정가: FVG 끝'], [2, '되돌림 지정가: FVG 중간']] },
    groups:[['① 레인지(박스)', ['rngN', 'rngK', 'rngMin', 'edgeP', 'edgeN', 'maxAge'], '최근 N봉의 고·저 폭이 ATR(100)의 배수 안이고, 위·아래 끝을 각각 몇 봉 이상 건드렸을 때 박스로 잠가요'],
      ['② 스윕 (Spring / UTAD)', ['minDep', 'maxDep', 'reclaimN', 'volMult'], '원본 메모: Spring/UTAD는 대부분 1.13~1.272 확장에서 멈췄다고 해요'],
      ['③ SOS/SOW와 진입', ['sosPct', 'sosN', 'legVol', 'fvgMin', 'entK', 'fillN'], 'SOS/SOW 봉 종가: 조건이 확정된 봉의 종가에 바로 진입해요 (4년 백테스트 건당 −0.05R). 되돌림 지정가: 다리의 FVG(없으면 다리 50%)에 지정가를 걸어요 (건당 −0.15R, 잘 가는 신호일수록 체결이 안 됐어요). 지정가가 닿기 전에 손절선을 먼저 지나가면 주문을 취소해요'],
      ['④ 시간', ['useSes'], '백테스트에서 시간대를 가려도 성과가 좋아지지 않아 기본은 꺼져 있어요. 원본 메모(2024년 8월 매매 기록)는 뉴욕 오전이 좋았지만 4년 백테스트에서는 차이가 없었어요. 서머타임이면 1시간 앞당겨져요'],
      ['⑤ 손절·익절', ['slBuf', 'tp2M', 'minRR', 'tp1Pct', 'beMove', 'fee', 'maxDay']],
      ['⑥ 화면', ['showBox', 'showSw', 'showTbl'], '롱·숏 표시, 결과 R, Spring·UTAD에 마우스를 올리면 설명이 보여요']], hide:['mini'] }, chips, chip };
DEFS.WYK5.cat = '내 지표'; DEFS.WYK5.desc = '박스(레인지)를 잡고, 끝을 1.13~1.272 확장까지 꼬리로 턴 뒤 복귀(Spring·UTAD), 박스 안쪽으로 힘 있게 가는 다리(SOS·SOW) 봉 종가에 진입 (설정에서 되돌림 FVG 지정가로). 1차 = 박스 반대편 끝, 2차 = 박스 폭 측정. 성과 표 포함 (15분봉)';
/* v5.0에서 저장된 설정: 진입 방식 키가 바뀌었고(entM → entK), v5.1 기본값(봉 종가 진입 · 시간 제한 끔)으로 옮겨요. FVG 중간을 직접 골랐던 경우만 그대로 둬요 */
DEFS.WYK5.fixParams = (P, saved) => { if(!('entK' in saved)){ P.entK = +saved.entM === 1 ? 2 : 0; P.useSes = 0 } delete P.entM };
LC.IND.META.WYK5 = [DEFS.WYK5.cat, DEFS.WYK5.desc];
Object.assign(LC.IND.GUIDE, {
  WYK5:{ tf:'15분봉 권장 (5분봉도 동작). 시간은 한국 시간이에요. 원본 메모(v5.1): 바이낸스 무기한 13종목 15분봉 2023-01~2026-12 백테스트에서 v5.0 기본값은 1,856건 · 승률 36% · 건당 −0.20R(모든 종목·모든 해에서 손실), v5.1 기본값은 2,761건 · 승률 58% · 건당 −0.05R(수수료 전 +0.01R)이었어요. 돈 버는 타점으로 확인된 게 아니라 후보 표시와 복기용이에요.',
    col:[[GY, '회색 상자 = 박스(레인지)'], [CS, '빨간 점선·파선 = 위 1.13 / 1.272 확장'], [CL, '초록 점선·파선 = 아래 1.13 / 1.272 확장'], [OR, '주황 선 = 대기 중인 지정가']],
    sig:'① 박스를 먼저 정의 → ② 박스 끝을 꼬리로 털고 안으로 복귀 (Spring / UTAD) → ③ 스윕 구간 거래량 급증 → ④ 박스 안쪽으로 힘 있게 가는 다리 (SOS / SOW) → ⑤ 진입: SOS/SOW 봉 종가 (기본) 또는 그 다리의 되돌림 FVG(없으면 다리 50%) 지정가 → ⑥ 손절은 스윕 끝 너머 → ⑦ 1차 = 박스 반대편 끝(일부 익절 + 본절), 2차 = 박스 폭 측정 → ⑧ 체결 시간 제한은 선택 (기본 끔). 지정가는 닿기 전에 손절선을 먼저 지나가면 취소돼요. 상태판의 분류별 성과로 직접 확인하세요.',
    by:'직접 만든 ④ 와이코프 Spring/UTAD 타점 v5.1 (근거: 매매 사진 검토와 복기 노트, 4년 백테스트로 기본값 조정). 세션 시간은 한국 시간 고정이고, 같은 봉에서 손절과 목표가 함께 닿으면 손절로 계산해요. 봉 종가 진입은 다음 봉부터 손절·익절을 봐요' } });
if(LC.indPick){ LC.indPick.PRESETS.push({ name:'내 지표 · 와이코프 타점', desc:'15분봉에서 켜세요. 박스 → Spring/UTAD → SOS/SOW 봉 종가 진입.', builtin:true, inds:[{ key:'VOL' }, { key:'WYK5' }] });
  const TG = LC.indPick.TAGS; TG['내 지표'] = [...(TG['내 지표'] || []), 'WYK5']; TG['와이코프'] = [...(TG['와이코프'] || []), 'WYK5']; TG['스프링'] = ['WYK5']; TG['Spring'] = ['WYK5']; TG['UTAD'] = ['WYK5']; TG['타점'] = [...(TG['타점'] || []), 'WYK5'] }
})();
