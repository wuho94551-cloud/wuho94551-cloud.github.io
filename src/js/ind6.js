/* 내 지표 4차: 파동 후보 v2.5 (BWJ). 직접 만든 파인 스크립트를 규칙 그대로 옮긴 것.
   봉마다 원본 순서대로: 피벗(하위·상위·세부 차수) → 보유 후보 관리 → 새 피벗에서 셋업 E·A·B·C·D 찾기 → 대기 신호(4파 끝 / D 지점 이탈) → 진입 → 0-2 추세선 · 4파 끝선.
   원본에 적힌 대로 자동 매매 신호가 아니라 "후보 자리" 표시예요. 가상 성과 통계는 이 사이트에서 불러온 봉으로 계산한 값이고 수수료는 빼지 않았어요. */
(() => {
const { DEFS, ema, rsiCalc } = LC.IND;
const X3 = LC.IND.ict3;
const GY = '#787b86', HC = '#5c6bc0', OR = '#ff9800', YL = '#ffeb3b', AQ = '#00bcd4', FU = '#e040fb', RD = '#f23645', MA = '#880e4f', PU = '#9c27b0', SV = '#b2b5be', WH = '#e9ecf2';
const SH = { kind:'shapes', key:'_sh', color:'#26a69a', color2:'#ef5350', name:'롱 색 / 숏 색' };
const SEC = { '1m':60, '3m':180, '5m':300, '15m':900, '30m':1800, '1h':3600, '2h':7200, '4h':14400, '6h':21600, '8h':28800, '12h':43200, '1d':86400, '3d':259200, '1w':604800 };
const fin = x => x != null && isFinite(x);
const px = (x, v) => !fin(x) ? '-' : LC.fmtN ? LC.fmtN(x, v && v.prec != null ? v.prec : LC.autoPrec(x)) : String(x);
const nf = (x, d) => { if(!fin(x)) return '-'; const s = String(+(+x).toFixed(d)); return s === '-0' ? '0' : s };
const nz = x => x == null ? NaN : x;
const atrOf = (B, p) => { const o = new Array(B.length).fill(null); let r = null, s = 0;
  for(let i = 0; i < B.length; i++){ const b = B[i], tr = i === 0 ? b.high - b.low : Math.max(b.high - b.low, Math.abs(b.high - B[i - 1].close), Math.abs(b.low - B[i - 1].close));
    if(r == null){ s += tr; if(i === p - 1){ r = s / p; o[i] = r } } else { r = (r * (p - 1) + tr) / p; o[i] = r } } return o };
/* ta.pivothigh/low(L, L): 왼쪽은 같은 값까지 허용, 오른쪽은 더 낮아야(높아야) 해요 (사이트의 다른 지표와 같은 규칙) */
const pivH = (B, i, L) => { const m = i - L; if(m - L < 0) return null; const x = B[m].high; for(let k = m - L; k <= i; k++){ if(k === m) continue; if(k < m ? B[k].high > x : B[k].high >= x) return null } return x };
const pivL = (B, i, L) => { const m = i - L; if(m - L < 0) return null; const x = B[m].low; for(let k = m - L; k <= i; k++){ if(k === m) continue; if(k < m ? B[k].low < x : B[k].low <= x) return null } return x };
const near = (x, a, b, c, d, tol) => fin(x) && (Math.abs(x - a) <= tol || Math.abs(x - b) <= tol || (c != null && Math.abs(x - c) <= tol) || (d != null && Math.abs(x - d) <= tol));
const fImp = (q0, q1, q2, q3, q4, q5, d) => { const w1 = (q1 - q0) * d, w3 = (q3 - q2) * d, w5 = (q5 - q4) * d;
  return w1 > 0 && w3 > 0 && w5 > 0 && (q2 - q0) * d > 0 && (q3 - q1) * d > 0 && (q5 - q3) * d > 0 && (q4 - q1) * d > 0 && !(w3 < w1 && w3 < w5) };
const fWhy = (dv, rt, tm, fb) => (dv ? '다이버✓ ' : '다이버✗ ') + (rt ? '비율✓ ' : '비율✗ ') + (tm ? '시간✓ ' : '시간✗ ') + (fb ? '피보✓' : '피보✗');
const fSc = (dv, rt, tm, fb) => (dv ? 1 : 0) + (rt ? 1 : 0) + (tm ? 1 : 0) + (fb ? 1 : 0);

function bwj(c, p, st, v){
  const n = c.length, R = Math.round, sig = new Array(n).fill(0);
  if(n < 40) return { x: [], _sh:{ panel:[['상태', '봉이 모자라요', GY]] }, _sig: sig };
  /* v3.3 스윙판 추가 기능: 타임프레임 자동 프리셋 (p.autoTf가 있을 때만) */
  const cSec0 = (v && SEC[v.tf]) || (c[1].time - c[0].time), autoTf = +p.autoTf === 1;
  const pvLen = autoTf ? (cSec0 <= 3600 ? 5 : cSec0 <= 14400 ? 4 : 3) : Math.max(2, R(+p.pvLen)), minDevAtr = +p.minDev, atrLen = Math.max(1, R(+p.atrLen)), showZZ = +p.showZZ !== 0, showHi = +p.showHi !== 0, hiLen = Math.max(5, R(+p.hiLen)), hiDevAtr = +p.hiDev;
  const useE = +p.useE !== 0, eSLq0 = +p.eSLq0 !== 0, useABC = +p.useABC !== 0, abcSub = +p.abcSub !== 0, abcMin = +p.abcMin, abcMax = +p.abcMax, useImp = +p.useImp !== 0, useTri = +p.useTri !== 0, useED = +p.useED !== 0, useDiv = +p.useDiv !== 0, rsiLen = Math.max(2, R(+p.rsiLen)), pendExp = Math.max(1, R(+p.pendExp));
  const abcT = [+p.abcT1, +p.abcT2, +p.abcT3], impT = [+p.impT1, +p.impT2, +p.impT3], triT = [+p.triT1, +p.triT2, +p.triT3], edT = [+p.edT1, +p.edT2, +p.edT3], tp1Pct = +p.tp1Pct, tp2Pct = +p.tp2Pct;
  const minSlPct = autoTf ? (cSec0 <= 300 ? 0.6 : cSec0 <= 3600 ? 0.9 : 0) : +p.minSlPct || 0, coolPv = Math.max(0, R(+p.coolPv || 0)), earlyPct = +p.earlyPct || 0, earlyAt = +p.earlyAt || 0.6;
  const slBuf = +p.slBuf, beOnTp1 = +p.beOnTp1 !== 0, trailTp2 = +p.trailTp2 !== 0, minRR = +p.minRR, useTime = +p.useTime !== 0, maxLoss = Math.max(1, R(+p.maxLoss)), blockSame = +p.blockSame !== 0, dayTgtR = +p.dayTgtR, riskPct = +p.riskPct, maxLev = +p.maxLev;
  const TFK = { 60:'1h', 240:'4h', 1440:'1d', 10080:'1w' }, htf = autoTf ? (cSec0 <= 300 ? '1h' : cSec0 <= 3600 ? '4h' : cSec0 <= 14400 ? '1d' : '1w') : TFK[R(+p.htfTf)] || '4h', htfLen = Math.max(2, R(+p.htfLen)), hideAgst = +p.hideAgst !== 0, minScore = R(+p.minScore), showStats = +p.showStats !== 0;
  const show02 = +p.show02 !== 0, showW4 = +p.showW4 !== 0, showPOC = +p.showPOC !== 0, vpLen = Math.min(500, Math.max(30, R(+p.vpLen))), vpBins = Math.min(60, Math.max(10, R(+p.vpBins))), showTable = +p.showTable !== 0, tblFull = +p.tblFull !== 0, showWave = +p.showWave !== 0;
  const swing = p.exitM != null && +p.exitM === 0, swK = +p.swK || 1.5, swTrS = p.swTrS == null ? 1 : +p.swTrS, swM = +p.swM || 3, swMax = Math.max(6, R(+p.swMax || 30)), feePct = +p.feePct || 0;
  const useHRsi = +p.useHRsi === 1, rsiOB = p.rsiOB == null ? 60 : +p.rsiOB, rsiOS = p.rsiOS == null ? 40 : +p.rsiOS, trapHide = +p.trapHide === 1, pocWarn = +p.pocWarn === 1, showAbc = +p.showAbc === 1, keepPos = Math.max(0, R(+p.keepPos || 0));
  const rsiTf = autoTf ? (cSec0 <= 900 ? '1h' : cSec0 <= 3600 ? '4h' : cSec0 <= 14400 ? '1d' : '1w') : TFK[R(+p.rsiTf)] || '1h';
  /* v4.0 검증된 필터 (파동 스윙만, p.momLen이 있을 때): N일 추세 방향 · 진입 요일 · 변동성 과열 · A 후보 다이버전스 */
  const v4 = p.momLen != null, useMom = v4 && +p.useMom !== 0, momLen = Math.max(5, Math.min(200, R(+p.momLen) || 30)), dowM = v4 ? Math.min(2, Math.max(0, R(+p.dowM) || 0)) : 0, useVolF = v4 && +p.useVolF === 1, useNoDiv = v4 && +p.useNoDiv === 1, showSkip = v4 && +p.showSkip !== 0;
  const DW = ['모든 요일', '토·일 제외', '금·토·일 제외'][dowM], momTxt = m => m == null ? '데이터 부족' : (m > 0 ? '+' : '') + nf(m * 100, 1) + '%';
  const tick = v && v.prec != null ? Math.pow(10, -v.prec) : 1e-8, DBG = Array.isArray(p._dbg) ? p._dbg : null;
  const atr = atrOf(c, atrLen), rsi = rsiCalc(c.map(b => b.close), rsiLen);
  /* 상위 봉 추세: 마감된 상위 봉의 종가가 EMA 위 + EMA 상승 = 1, 반대 = -1 */
  const cSec = (v && SEC[v.tf]) || c[1].time - c[0].time, HT = X3 ? X3.htfBars(c, htf, cSec, v, 1000) : { bars: [], wait: false }, HB = HT.bars, hE = ema(HB.map(b => b.close), htfLen), hI = X3 ? X3.prevIdx(HB, SEC[htf], c) : new Int32Array(n).fill(-1);
  /* 상위 봉 RSI (마감된 봉) · 거래량 급증 */
  let hRsiA = null; if(useHRsi && X3){ const RT = rsiTf === htf ? HT : X3.htfBars(c, rsiTf, cSec, v, 1000), RB = RT.bars, rr = rsiCalc(RB.map(b => b.close), rsiLen), rI = X3.prevIdx(RB, SEC[rsiTf], c); hRsiA = new Array(n); for(let i = 0; i < n; i++){ const j = rI[i]; hRsiA[i] = j >= 0 && rr[j] != null ? rr[j] : null } }
  /* N일 추세 = 어제 일봉 종가 ÷ N일 전 종가 - 1 (마감된 일봉만), 변동성 = ATR% ÷ 최근 90일 평균 ATR%, 요일 = 신호 봉이 마감한 시각(UTC) */
  let momA = null, volRelA = null;
  if(v4){ const DT = htf === '1d' ? HT : X3 ? X3.htfBars(c, '1d', cSec, v, 1000) : { bars: [] }, DB = DT.bars, dI = X3 ? X3.prevIdx(DB, 86400, c) : new Int32Array(n).fill(-1);
    momA = new Array(n).fill(null); for(let i = 0; i < n; i++){ const j = dI[i]; if(j >= momLen && DB[j - momLen].close > 0) momA[i] = DB[j].close / DB[j - momLen].close - 1 }
    const vLen = Math.max(20, Math.min(540, Math.floor(90 * 86400 / cSec))), ap = c.map((b, i) => atr[i] != null && b.close > 0 ? atr[i] / b.close : null); volRelA = new Array(n).fill(null); let s0 = 0, k0 = 0;
    for(let i = 0; i < n; i++){ if(ap[i] != null){ s0 += ap[i]; k0++ } if(i >= vLen && ap[i - vLen] != null){ s0 -= ap[i - vLen]; k0-- } if(k0 === vLen && ap[i] != null && s0 > 0) volRelA[i] = ap[i] / (s0 / vLen) } }
  /* 스탠스 (v4.1~): 30일 추세 방향이 바뀐 뒤 지난 날수로 단계를 나누고, 늘 들고 가는 기본 포지션 크기를 예전 스탠스 보드(v1.2)와 같은 규칙으로 셈해요. 타점 · 손절 · 필터에는 쓰지 않아요 */
  const SB = LC.IND.STB_, stOn = v4 && p.stCoins != null && !!SB; let ST = null;
  if(stOn){ const DT = htf === '1d' ? HT : X3 ? X3.htfBars(c, '1d', cSec, v, 1000) : { bars: [] }, C = DT.bars.map(b => b.close), dI = X3 ? X3.prevIdx(DT.bars, 86400, c) : new Int32Array(n).fill(-1), { s, age } = SB.series(C, momLen), wait = Math.max(0, Math.min(3, R(+p.stWait) || 0)), adj = +p.stAdj !== 0, nC = Math.max(1, R(+p.stCoins) || 12), tv = Math.max(1, +p.stVol || 20), W = [.5, 1.5, 1, .5];
    ST = { wait, nC, W, phW: +p.stPhaseW !== 0, C, at: i => { const j = dI[i] + 1; if(j < 1 || !s[j]) return null; const ag = age[j] == null ? 999 : age[j], ph = SB.phOf(ag), hold = ag < wait, vv = adj && !hold ? SB.evVol(C, j, ag, wait) : SB.volAt(C, j), ref = C[j - momLen];
      return { j, s: s[j], ag, ph, hold, ref, nm: SB.PH_NM[ph], flip: s[j - 1] !== 0 && s[j - 1] !== s[j], act: SB.actOf(ag, wait, adj), size: vv > 0 ? Math.min(tv / 100 / vv, 3) * (+p.stPhaseW !== 0 ? W[ph] : 1) / nC * 100 : null } } } }
  const PHR = ['+0.17R', '+0.56R', '+0.16R', '+0.06R'], usePhRisk = stOn && +p.usePhRisk === 1;
  const dowAt = i => new Date((c[i].time + cSec) * 1000).getUTCDay(), wkEndAt = i => { const d = dowAt(i); return d === 0 || d === 6 }, dowOkAt = i => { const d = dowAt(i); return dowM === 0 || (!(d === 0 || d === 6) && (dowM === 1 || d !== 5)) };
  const vol = c.map(b => +b.volume || 0), vSma = new Array(n).fill(null); { let s0 = 0; for(let i = 0; i < n; i++){ s0 += vol[i]; if(i >= 20) s0 -= vol[i - 20]; if(i >= 19) vSma[i] = s0 / 20 } }
  const volSurgeAt = i => { if(!vol[i]) return true; let mx = 0; for(let k = Math.max(0, i - 2 * pvLen); k <= i; k++) mx = Math.max(mx, vol[k]); return vSma[i] != null && mx >= 1.5 * vSma[i] };
  const hRsiRng = i => { let lo = Infinity, hi = -Infinity; for(let k = Math.max(0, i - 3 * pvLen); k <= i; k++){ const x = hRsiA[k]; if(x != null){ lo = Math.min(lo, x); hi = Math.max(hi, x) } } return [lo, hi] };
  const pocAt = i => { const vLen = Math.min(vpLen, i + 1); let vHi = -Infinity, vLo = Infinity; for(let k = i - vLen + 1; k <= i; k++){ vHi = Math.max(vHi, c[k].high); vLo = Math.min(vLo, c[k].low) }
    const st0 = (vHi - vLo) / vpBins; if(!(st0 > 0)) return null; const vs = new Array(vpBins).fill(0); for(let k = i - vLen + 1; k <= i; k++){ const h3 = (c[k].high + c[k].low + c[k].close) / 3; vs[Math.min(vpBins - 1, Math.max(0, Math.floor((h3 - vLo) / st0)))] += vol[k] }
    const tp = vs.indexOf(Math.max(...vs)); return [vLo + tp * st0, vLo + (tp + 1) * st0] };
  const htfDirAt = i => { const j = hI[i]; if(j < 1) return 0; const hC = HB[j].close, e1 = hE[j], e2 = hE[j - 1]; if(e1 == null || e2 == null) return 0; return hC > e1 && e1 > e2 ? 1 : hC < e1 && e1 < e2 ? -1 : 0 };
  /* 피벗 (고점/저점이 번갈아 나오는 지그재그) */
  const pvP = [], pvB = [], pvT = [], pvR = [], zzL = [], hpP = [], hpB = [], hpT = [], hzL = [], spP = [], spB = [], spT = [];
  let zzLast = null, hzLast = null, hiStruct = '형성 중', hLbls = [];
  const fAdd = (t, pr, b, r, minDev) => { let res = 0; const m = pvP.length;
    if(m === 0){ pvP.push(pr); pvB.push(b); pvT.push(t); pvR.push(r); res = 2 }
    else { const lastT = pvT[m - 1], lastP = pvP[m - 1];
      if(lastT === t){ if((t === 1 && pr > lastP) || (t === -1 && pr < lastP)){ pvP[m - 1] = pr; pvB[m - 1] = b; pvR[m - 1] = r; res = 1 } }
      else if(Math.abs(pr - lastP) >= minDev){ pvP.push(pr); pvB.push(b); pvT.push(t); pvR.push(r); res = 2 } }
    if(pvP.length > 60){ pvP.shift(); pvB.shift(); pvT.shift(); pvR.shift() } return res };
  const fZz = (res, prev) => { let out = prev; const m = pvP.length;
    if(showZZ && m >= 2){ if(res === 2){ out = { b1: pvB[m - 2], p1: pvP[m - 2], b2: pvB[m - 1], p2: pvP[m - 1] }; zzL.push(out) } else if(res === 1 && prev){ prev.b2 = pvB[m - 1]; prev.p2 = pvP[m - 1] } } return out };
  const fp = k => pvP[pvP.length - 1 - k], ft = k => pvT[pvT.length - 1 - k], fr = k => pvR[pvR.length - 1 - k], fb = k => pvB[pvB.length - 1 - k];
  const fHadd = (t, pr, b, minDev) => { let res = 0; const m = hpP.length;
    if(m === 0){ hpP.push(pr); hpB.push(b); hpT.push(t); res = 2 }
    else if(hpT[m - 1] === t){ if((t === 1 && pr > hpP[m - 1]) || (t === -1 && pr < hpP[m - 1])){ hpP[m - 1] = pr; hpB[m - 1] = b; res = 1 } }
    else if(Math.abs(pr - hpP[m - 1]) >= minDev){ hpP.push(pr); hpB.push(b); hpT.push(t); res = 2 }
    if(hpP.length > 40){ hpP.shift(); hpB.shift(); hpT.shift() } return res };
  const fSadd = (t, pr, b, aa) => { const m = spP.length;
    if(m === 0 || (spT[m - 1] !== t && Math.abs(pr - spP[m - 1]) >= 0.3 * aa)){ spP.push(pr); spB.push(b); spT.push(t) } else if(spT[m - 1] === t && (t === 1 && pr > spP[m - 1]) || (t === -1 && pr < spP[m - 1])){ spP[m - 1] = pr; spB[m - 1] = b }
    if(spP.length > 200){ spP.shift(); spB.shift(); spT.shift() } };
  /* B(bB, pB) → C(bC, pC) 구간이 세부 차수(좌우 2봉) 5파인지. d: C 진행 방향 */
  const fSub5 = (bB, bC, pB, pC, d, a) => { const w = []; let bad = false, j = spP.length - 1;
    while(j >= 0 && w.length < 5 && !bad){ const bj = spB[j]; if(bj <= bB) break; if(bj <= bC){ w.unshift(spP[j]); if(spT[j] !== (w.length % 2 === 1 ? d : -d)) bad = true } j-- }
    if(w.length !== 5 || bad) return false; const [e1, e2, e3, e4, e5] = w, m1 = (e1 - pB) * d, m3 = (e3 - e2) * d, m5 = (e5 - e4) * d;
    return Math.abs(e5 - pC) <= 0.25 * a && m1 > 0 && m3 > 0 && m5 > 0 && (e3 - e1) * d > 0 && (e5 - e3) * d > 0 && (e4 - e1) * d > 0 && !(m3 < m1 && m3 < m5) && (e2 - pB) * d > 0 };
  const fStructTxt = () => { const m = pvP.length; if(m < 4) return '데이터 부족'; let hN = null, hP = null, lN = null, lP = null;
    for(let k = 0; k <= 3; k++){ const idx = m - 1 - k, q = pvP[idx]; if(pvT[idx] === 1){ if(hN == null) hN = q; else if(hP == null) hP = q } else { if(lN == null) lN = q; else if(lP == null) lP = q } }
    const up = hN > hP && lN > lP, dn = hN < hP && lN < lP; return up ? '상승 (고점↑ 저점↑)' : dn ? '하락 (고점↓ 저점↓)' : hN < hP && lN > lP ? '수렴 (삼각형 가능)' : '확산/혼조' };
  const lines = [], segs = [], texts = [], marks = [], waveT = [], ev = {};
  const waveLbl = (names, col) => { const nm = names.split(','), cnt = nm.length, m = pvP.length; if(!showWave || m < cnt) return;
    for(let k = 0; k < cnt; k++){ const idx = m - cnt + k; waveT.push({ time: c[pvB[idx]].time, price: pvP[idx], up: pvT[idx] === 1, text: nm[k], col }) } };
  /* 상태 */
  const past = [];   /* 끝난 거래 (지난 성적용, js/sighist.js) */
  let tRisk = riskPct, tDir = 0, tKind = '', tEntry = null, tSL = null, tSL0 = null, tTP1 = null, tTP2 = null, tTP3 = null, tHit1 = false, tHit2 = false, tRemain = 1, tRealR = 0, tBar = null, tDL = null, tDLFull = false, tLev = null, tExt = null, tSlPct = null, posId = 0, sumNet = 0, abcType = '-', abcLbl = null, lE = null, lS = null, l1 = null, l2 = null, l3 = null;
  let pDir = 0, pKind = '', pTrig = null, pSL = null, pT1 = null, pT2 = null, pT3 = null, pBar = null, pDLBars = null, pDLFull = false, lP = null, pScore = 0, pWhy = '';
  let nSkip = 0, nTrades = 0, nWin = 0, nBE = 0, nLoss = 0, nTimeOut = 0, sumR = 0, lossToday = 0, dayR = 0, lossDir = 0, lossStrk = 0, pvCount = 0, lossPvAt = -1000, tEarly = false;
  let tl02 = null, tlSlope = null, tlB0 = null, tlP0 = null, tlDir = 0, tlBroken = true, w4Line = null, w4Px = null, w4Dir = 0, w4Ovl = false, w4Lbl = null, w4Bar = null, htfDir = 0;
  for(let i = 0; i < n; i++){ const b = c[i], t = b.time, a = atr[i];
    htfDir = htfDirAt(i);
    /* 피벗 갱신 */
    const ph = pivH(c, i, pvLen), pl = pivL(c, i, pvLen); let evt = 0;
    if(ph != null){ const r1 = fAdd(1, ph, i - pvLen, rsi[i - pvLen], minDevAtr * nz(a)); zzLast = fZz(r1, zzLast); evt = Math.max(evt, r1) }
    if(pl != null){ const r2 = fAdd(-1, pl, i - pvLen, rsi[i - pvLen], minDevAtr * nz(a)); zzLast = fZz(r2, zzLast); evt = Math.max(evt, r2) }
    if(evt === 2) pvCount++;
    const np = pvP.length;
    /* 상위 차수 */
    const hph = pivH(c, i, hiLen), hpl = pivL(c, i, hiLen); let hEvt = 0;
    if(hph != null) hEvt = Math.max(hEvt, fHadd(1, hph, i - hiLen, hiDevAtr * nz(a)));
    if(hpl != null) hEvt = Math.max(hEvt, fHadd(-1, hpl, i - hiLen, hiDevAtr * nz(a)));
    const hn = hpP.length;
    if(showHi && hEvt > 0 && hn >= 2){ if(hEvt === 2 || !hzLast){ hzLast = { b1: hpB[hn - 2], p1: hpP[hn - 2], b2: hpB[hn - 1], p2: hpP[hn - 1] }; hzL.push(hzLast) } else { hzLast.b2 = hpB[hn - 1]; hzLast.p2 = hpP[hn - 1] } }
    /* 세부 차수 (C파 내부 5파 확인용) */
    const psh = pivH(c, i, 2), psl = pivL(c, i, 2); if(psh != null) fSadd(1, psh, i - 2, nz(a)); if(psl != null) fSadd(-1, psl, i - 2, nz(a));
    if(showHi && hEvt > 0){ hLbls = []; hiStruct = '형성 중'; const hp = k => hpP[hn - 1 - k], lt = hpT[hn - 1], L = (k, tx) => { const idx = hn - 1 - k; hLbls.push({ time: c[hpB[idx]].time, price: hpP[idx], up: hpT[idx] === 1, text: tx, col: HC, big: true }) };
      if(hn >= 6 && fImp(hp(5), hp(4), hp(3), hp(2), hp(1), hp(0), lt)){ hiStruct = (lt === 1 ? '상승' : '하락') + ' 5파 완성 → 조정 대기'; L(4, '①'); L(3, '②'); L(2, '③'); L(1, '④'); L(0, '⑤') }
      else if(hn >= 4 && (hp(0) - hp(2)) * lt > 0 && (hp(1) - hp(3)) * lt > 0 && Math.abs(hp(0) - hp(1)) > Math.abs(hp(2) - hp(3))){ hiStruct = (lt === 1 ? '상승' : '하락') + ' ①②③ 진행 → ④⑤ 남음'; L(2, '①'); L(1, '②'); L(0, '③') }
      else if(hn >= 4 && (hp(0) - hp(2)) * lt > 0 && (hp(1) - hp(3)) * lt > 0){ hiStruct = (lt === 1 ? '상승' : '하락') + ' Ⓐ Ⓑ Ⓒ 조정 가능'; L(2, 'Ⓐ'); L(1, 'Ⓑ'); L(0, 'Ⓒ') } }
    if(i > 0 && Math.floor(t / 86400) !== Math.floor(c[i - 1].time / 86400)){ lossToday = 0; dayR = 0; lossStrk = 0 }
    let opened = 0, tradeClosed = false, tlBreak = false, w4Break = false, closedR = null, closedKind = '';
    /* 1) 보유 후보 관리 */
    if(tDir !== 0 && i > tBar){ const risk = Math.abs(tEntry - tSL0), fav = tDir === 1 ? b.high : b.low, adv = tDir === 1 ? b.low : b.high, u = tDir === 1 ? 'u' : 'd'; let closed = false;
      if(swing){ if((tSL - adv) * tDir >= 0){ tRealR = (tSL - tEntry) * tDir / risk; tRemain = 0; closed = true; const whyS = tRealR > 0.05 ? `추적 청산 +${nf(tRealR, 1)}R` : tRealR < -0.05 ? `손절 ${nf(tRealR, 1)}R` : '본절';
          texts.push({ time: t, price: tSL, mid: true, text: tRealR > 0.05 ? '■' : tRealR < -0.05 ? '✕' : 'BE', col: tRealR > 0.05 ? u : GY, tip: whyS }) }
        else { tExt = tDir === 1 ? Math.max(tExt, b.close) : Math.min(tExt, b.close);
          if((tExt - tEntry) * tDir >= swTrS * risk){ let ns = tExt - tDir * swM * nz(a); if((tEntry - ns) * tDir > 0) ns = tEntry; if((ns - tSL) * tDir > 0){ tSL = ns; lS.t2 = t; lS = { t1: t, t2: t, p: tSL, col: GY, a: 1, w: 2, pos: posId }; lines.push(lS) } }
          if(i - tBar >= swMax){ tRealR = (b.close - tEntry) * tDir / risk; tRemain = 0; closed = true; nTimeOut++; texts.push({ time: t, price: b.close, mid: true, text: '⏱', col: OR, tip: `최대 보유 기간 도달: ${nf(tRealR, 1)}R` }) } } }
      else if((tSL - adv) * tDir >= 0){ tRealR += tRemain * (tSL - tEntry) * tDir / risk; tRemain = 0; closed = true; const why = tHit1 ? '잔량 청산' : Math.abs(tSL - tEntry) <= tick ? '본절' : '손절';
        texts.push({ time: t, price: tSL, mid: true, text: why === '손절' ? '✕' : why === '본절' ? 'BE' : '■', col: GY, tip: why }) }
      else { const pe = tEntry + (tTP1 - tEntry) * earlyAt;
        if(earlyPct > 0 && !tEarly && !tHit1 && (fav - pe) * tDir >= 0 && (fav - tTP1) * tDir < 0){ tEarly = true; const qe = Math.min(earlyPct / 100, tRemain); tRealR += qe * (pe - tEntry) * tDir / risk; tRemain -= qe; texts.push({ time: t, price: pe, mid: true, text: 'e', col: u, tip: `조기 반익절 ${R(earlyPct)}%, 손절 본절로` });
          if(tSL !== tEntry){ tSL = tEntry; lS.t2 = t; lS = { t1: t, t2: t, p: tSL, col: GY, a: 1, w: 1, dash: true }; lines.push(lS) } }
        if(!tHit1 && (fav - tTP1) * tDir >= 0){ tHit1 = true; const q = Math.min(tp1Pct / 100, tRemain); tRealR += q * (tTP1 - tEntry) * tDir / risk; tRemain -= q; texts.push({ time: t, price: tTP1, mid: true, text: '½', col: u, tip: 'TP1 반익절, 손절 본절로' });
          const tp2Same = trailTp2 && (fav - tTP2) * tDir >= 0;
          if(beOnTp1 && !tp2Same && tSL !== tEntry){ tSL = tEntry; lS.t2 = t; lS = { t1: t, t2: t, p: tSL, col: GY, a: 1, w: 1, dash: true }; lines.push(lS) } }
        if(tRemain <= 0.0001){ closed = true; texts.push({ time: t, price: tTP1, mid: true, text: '■', col: u, tip: '물량 전부 익절 완료' }) }
        if(!closed && tHit1 && !tHit2 && (fav - tTP2) * tDir >= 0){ tHit2 = true; const q2 = Math.min(tp2Pct / 100, tRemain); tRealR += q2 * (tTP2 - tEntry) * tDir / risk; tRemain -= q2; texts.push({ time: t, price: tTP2, mid: true, text: '2', col: u, tip: 'TP2' });
          if(trailTp2){ tSL = tTP1; lS.t2 = t; lS = { t1: t, t2: t, p: tSL, col: GY, a: 1, w: 1, dash: true }; lines.push(lS) } }
        if(!closed && tRemain <= 0.0001){ closed = true; texts.push({ time: t, price: tTP2, mid: true, text: '■', col: u, tip: '물량 전부 익절 완료' }) }
        if(!closed && tHit2 && (fav - tTP3) * tDir >= 0){ tRealR += tRemain * (tTP3 - tEntry) * tDir / risk; tRemain = 0; closed = true; texts.push({ time: t, price: tTP3, mid: true, text: '3', col: u, tip: 'TP3 전량 청산' }) }
        /* 시간 청산: 시나리오대로 안 움직이면 정리 */
        if(!closed && useTime && tDL != null && i >= tDL && (!tHit1 || tDLFull)){ tRealR += tRemain * (b.close - tEntry) * tDir / risk; tRemain = 0; closed = true; nTimeOut++; texts.push({ time: t, price: b.close, mid: true, text: '⏱', col: OR, tip: '시간 청산: 기한 안에 TP1 미도달' }) } }
      [lE, lS, l1, l2, l3].forEach(l => { l.t2 = t });
      if(closed){ nTrades++; sumR += tRealR; sumNet += tRealR - (tSlPct > 0 ? 2 * feePct / tSlPct : 0); dayR += tRealR; past.push({ t0: c[tBar].time, t, d: tDir, e: tEntry, rk: risk, g: tRealR, nm: tKind });
        if(tRealR > 0.05){ nWin++; lossStrk = 0 } else if(tRealR < -0.05){ nLoss++; lossToday++; lossPvAt = pvCount; lossStrk = lossDir === tDir ? lossStrk + 1 : 1; lossDir = tDir } else nBE++;
        if(tDir !== lossDir) lossStrk = 0;
        closedR = tRealR; closedKind = tKind; tDir = 0; tradeClosed = true } }
    /* 2) 파동 패턴 (새 피벗이 확정된 봉에서만) */
    let sigDir = 0, sigKind = '', sigEntry = null, sigSL = null, sigT1 = null, sigT2 = null, sigT3 = null, sigWave = '', sigDL = null, sigFull = false, sigScore = 0, sigWhy = '', sigWarn = '', sigDiv = false;
    if(evt > 0 && tDir === 0){
      /* 셋업 E: 새 추세 임펄스 → 첫 되돌림 (off = 되돌림 피벗 수: 1 단일, 3 ABC) */
      if(useE) for(const off of [1, 3]){ if(sigDir === 0 && np >= 8 + off){ const d = ft(off), xP = fp(0), q0 = fp(off + 5), q5 = fp(off), imp = fImp(q0, fp(off + 4), fp(off + 3), fp(off + 2), fp(off + 1), q5, d);
        const abcOk = off === 1 || ((fp(2) - q5) * d < 0 && (fp(1) - q5) * d < 0 && (xP - fp(2)) * d < 0), len = Math.abs(q5 - q0), ret = len > 0 ? (q5 - xP) * d / len : NaN;
        const newT = (fp(off + 7) - q0) * d > 0 && len > Math.abs(fp(off + 6) - q0);
        if(ft(0) === -d && imp && abcOk && ret >= 0.236 && ret <= 0.786 && (xP - q0) * d > 0 && newT && (b.close - xP) * d > 0){
          sigDir = d; sigKind = off === 1 ? '임펄스 후 첫 되돌림' : '임펄스 후 ABC 되돌림'; sigEntry = b.close; sigSL = (eSLq0 ? q0 : xP) - d * slBuf * nz(a);
          sigT1 = q5; sigT2 = xP + d * len; sigT3 = xP + d * 1.618 * len; sigWave = off === 1 ? '0,1,2,3,4,5,되돌림' : '0,1,2,3,4,5,a,b,c'; sigDL = Math.max(fb(off) - fb(off + 5), 3); sigFull = false;
          const sR = near(ret, 0.382, 0.5, 0.618, null, 0.05), sT = fb(0) - fb(off) <= fb(off) - fb(off + 5), dv = d === 1 ? fr(0) > fr(2) : fr(0) < fr(2);
          sigScore = fSc(dv, sR, sT, true); sigWhy = fWhy(dv, sR, sT, true) } } }
      /* 셋업 A: ABC 조정 완료 */
      if(useABC && np >= 4 && sigDir === 0){ const lt = ft(0), pC = fp(0), pB = fp(1), pA = fp(2), pS = fp(3), lenA = Math.abs(pS - pA), lenC = Math.abs(pB - pC), bRet = lenA > 0 ? Math.abs(pB - pA) / lenA : NaN, rat = lenA > 0 ? lenC / lenA : NaN;
        const shape = lt === -1 ? (pB < pS && pC < pA) : (pB > pS && pC > pA), okR = rat >= abcMin && rat <= abcMax && bRet >= 0.236 && bRet <= 0.886, div = lt === -1 ? fr(0) > fr(2) : fr(0) < fr(2), sub5 = fSub5(fb(1), fb(0), pB, pC, lt, nz(a));
        const s0B = (pB - pS) / Math.max(fb(1) - fb(3), 1), sAC = (pC - pA) / Math.max(fb(0) - fb(2), 1), trap = s0B * sAC > 0 && Math.abs(s0B - sAC) <= 0.2 * Math.max(Math.abs(s0B), Math.abs(sAC));
        if(shape && okR && (!useDiv || div) && (!abcSub || sub5) && !(trapHide && trap)){ const d = -lt, rng = Math.abs(pS - pC); sigWarn = trap ? '\n⚠ 0-A-B-C 4접점 평행채널: 전환보다 다이애고널·이중 지그재그 연장 가능' : '';
          sigDir = d; sigKind = sub5 ? 'ABC 완료 · C내부 5파✓' : 'ABC 완료 · C내부 5파✗'; sigEntry = b.close; sigSL = pC - d * slBuf * nz(a);
          sigT1 = pC + d * abcT[0] * rng; sigT2 = pC + d * abcT[1] * rng; sigT3 = pC + d * abcT[2] * rng; sigWave = '0,A,B,C'; sigDL = Math.max(fb(0) - fb(1), 3); sigFull = false; sigDiv = div;
          const tA = fb(2) - fb(3), tC = fb(0) - fb(1), pri = np >= 5 ? Math.abs(pS - fp(4)) : NaN, sR = near(rat, 0.618, 1.0, 1.618, 2.618, 0.1), sT = tA > 0 && tC / tA >= 0.618 && tC / tA <= 1.618, sF = fin(pri) && pri > 0 && near(rng / pri, 0.382, 0.5, 0.618, 0.786, 0.05);
          sigScore = fSc(div, sR, sT, sF); sigWhy = fWhy(div, sR, sT, sF) } }
      /* 셋업 B: 5파 임펄스 완료 / 셋업 D: 엔딩 다이애고널 → 4파 끝 이탈 대기 */
      if((useImp || useED) && np >= 6){ const d = ft(0), q0 = fp(5), q1 = fp(4), q2 = fp(3), q3 = fp(2), q4 = fp(1), q5 = fp(0), w1 = (q1 - q0) * d, w3 = (q3 - q2) * d, w5 = (q5 - q4) * d;
        const base = w1 > 0 && w3 > 0 && w5 > 0 && (q2 - q0) * d > 0 && (q3 - q1) * d > 0 && (q5 - q3) * d > 0 && (q4 - q2) * d > 0, noOv = (q4 - q1) * d > 0, imp = base && noOv && !(w3 < w1 && w3 < w5);
        const contr = w3 < w1 && w5 < w3, expd = w3 > w1 && w5 > w3, ed = base && !noOv && (contr || expd), div = d === 1 ? fr(0) < fr(2) : fr(0) > fr(2), rng = Math.abs(q5 - q0), T = fb(0) - fb(5), t1b = fb(4) - fb(5), t5b = fb(0) - fb(1);
        const pri = np >= 7 ? Math.abs(q0 - fp(6)) : NaN, sR = near(w5 / w1, 0.618, 1.0, null, null, 0.12) || w3 / w1 >= 1.55, sT = t1b > 0 && t5b / t1b >= 0.5 && t5b / t1b <= 2, sF = fin(pri) && pri > 0 && near(rng / pri, 0.618, 1.0, 1.618, null, 0.08);
        if(pDir === 0 && useImp && imp && (!useDiv || div)){ pDir = -d; pKind = '5파 완료'; pTrig = q4; pSL = q5 + d * slBuf * nz(a); pT1 = q5 - d * impT[0] * rng; pT2 = q5 - d * impT[1] * rng; pT3 = q5 - d * impT[2] * rng; pBar = i; pDLBars = Math.max(T, 3); pDLFull = false;
          pScore = fSc(div, sR, sT, sF); pWhy = fWhy(div, sR, sT, sF); lP = { t1: c[i - pvLen].time, t2: t, p: pTrig, col: -d === 1 ? 'u' : 'd', a: 1, w: 1, dot: true }; waveLbl('0,1,2,3,4,5', d === 1 ? 'd' : 'u') }
        else if(pDir === 0 && useED && ed && (!useDiv || div)){ pDir = -d; pKind = contr ? '엔딩 다이애고널(수렴)' : '엔딩 다이애고널(확산)'; pTrig = q4; pSL = q5 + d * slBuf * nz(a); pT1 = q5 - d * edT[0] * rng; pT2 = q5 - d * edT[1] * rng; pT3 = q5 - d * edT[2] * rng; pBar = i;
          pDLBars = Math.max(R(T * 0.5) - (i - fb(0)), 2); pDLFull = true;   /* 형성 기간의 50% 안에 시작점까지 되돌려야 함 (기한은 5파 끝 기준) */
          pScore = fSc(div, sR, sT, sF); pWhy = fWhy(div, sR, sT, sF); lP = { t1: c[i - pvLen].time, t2: t, p: pTrig, col: -d === 1 ? 'u' : 'd', a: 1, w: 1, dot: true }; waveLbl('0,1,2,3,4,5', PU) } }
      /* 셋업 C: 삼각수렴 ABCDE → D 돌파 대기 */
      if(useTri && np >= 7){ const m = ft(0), e = fp(0), dd = fp(1), cc = fp(2), bb = fp(3), aa = fp(4), s0 = fp(5), pre = fp(6);
        const contr = (aa - cc) * m > 0 && (cc - e) * m > 0 && (bb - s0) * m > 0 && (dd - bb) * m > 0, trend = (pre - aa) * m > 0 && Math.abs(pre - s0) > Math.abs(aa - s0);
        if(contr && trend && pDir === 0){ const d = -m, wA = Math.abs(aa - s0), wB = Math.abs(bb - aa), wC = Math.abs(cc - bb), wD = Math.abs(dd - cc), wE = Math.abs(e - dd), longest = Math.max(wA, wB, wC, wD, wE), running = wB > wA;   /* 불규칙(러닝) 삼각형: B가 A보다 김 → 분출 1.618 */
          const sR = near(wC / wA, 0.618, 0.786, null, null, 0.1) || near(wE / wC, 0.618, 0.786, null, null, 0.1), sF = wD / wC <= 0.886;
          pDir = d; pKind = running ? '불규칙 삼각수렴 돌파' : '삼각수렴 돌파'; pTrig = dd; pSL = e - d * slBuf * nz(a); pT1 = dd + d * triT[0] * longest; pT2 = dd + d * triT[1] * longest; pT3 = dd + d * (running ? Math.max(triT[2], 1.618) : triT[2]) * longest; pBar = i;
          pDLBars = Math.max(R((fb(0) - fb(5)) * 0.5), 3); pDLFull = false; pScore = fSc(false, sR, true, sF); pWhy = fWhy(false, sR, true, sF);
          lP = { t1: c[i - pvLen].time, t2: t, p: pTrig, col: d === 1 ? 'u' : 'd', a: 1, w: 1, dot: true }; waveLbl('시작,a,b,c,d,e', OR) } } }
    /* 3) 대기 신호 (4파 끝 / D 지점 이탈 확인) */
    if(pDir !== 0){ const advP = pDir === 1 ? b.low : b.high;
      if(tDir !== 0 || (pSL - advP) * pDir >= 0 || i - pBar > pendExp) pDir = 0;
      else { if(lP) lP.t2 = t;
        if(sigDir === 0 && (b.close - pTrig) * pDir > 0){ sigDir = pDir; sigKind = pKind; sigEntry = b.close; sigSL = pSL; sigT1 = pT1; sigT2 = pT2; sigT3 = pT3; sigDL = pDLFull ? Math.max(pDLBars - (i - pBar), 1) : pDLBars; sigFull = pDLFull; sigScore = pScore; sigWhy = pWhy; pDir = 0 } } }
    /* 4) 진입 */
    let sigRs = false, sigTot = sigScore;
    if(sigDir !== 0 && tDir === 0){ const risk = Math.abs(sigEntry - sigSL), slOk = (sigEntry - sigSL) * sigDir > 0, tpOk = (sigT1 - sigEntry) * sigDir > 0, rr = risk > 0 ? (sigT2 - sigEntry) * sigDir / risk : 0;
      const dayOk = lossToday < maxLoss && (dayTgtR <= 0 || dayR < dayTgtR), sameOk = !blockSame || !(lossDir === sigDir && lossStrk >= 2), htfOk = !hideAgst || htfDir !== -sigDir, widthOk = minSlPct <= 0 || (sigEntry > 0 && risk / sigEntry * 100 >= minSlPct), coolOk = coolPv <= 0 || pvCount - lossPvAt >= coolPv;
      const baseOk = slOk && tpOk && rr >= minRR && dayOk && sameOk && htfOk && widthOk && coolOk && (() => { const trendSet = /임펄스|삼각/.test(sigKind); let rs = false; if(useHRsi && hRsiA && hRsiA[i] != null){ const [lo, hi] = hRsiRng(i); rs = trendSet ? (sigDir === 1 ? hRsiA[i] >= 50 : hRsiA[i] <= 50) : (sigDir === 1 ? lo <= rsiOS : hi >= rsiOB) } sigRs = rs; sigTot = sigScore + (useHRsi && rs ? 1 : 0); return sigTot >= minScore })();
      /* v4.0 검증된 필터: 걸리면 진입하지 않고 회색 ×로 남겨요 (마우스를 올리면 걸린 이유) */
      const mDir = momA && momA[i] != null ? Math.sign(momA[i]) : 0, momOk = !useMom || mDir === sigDir, ndOk = !(useNoDiv && sigKind.includes('ABC 완료') && sigDiv), dOk = dowOkAt(i), vOk = !useVolF || !volRelA || volRelA[i] == null || volRelA[i] < 1.2, vfOk = momOk && dOk && vOk && ndOk;
      if(baseOk && !vfOk){ nSkip++; if(showSkip){ const why = (momOk ? '' : `\n· ${momLen}일 추세와 반대 방향 (${momTxt(momA && momA[i])})`) + (dOk ? '' : `\n· 진입 요일 아님 (${DW})`) + (vOk ? '' : `\n· 변동성 과열 (평소의 ${nf(volRelA[i], 2)}배)`) + (ndOk ? '' : '\n· RSI 다이버전스 있음');
        texts.push({ time: t, price: sigDir === 1 ? b.low : b.high, up: sigDir !== 1, text: '×', col: GY, a: .8, tip: `${sigDir === 1 ? '걸러진 롱 후보 · ' : '걸러진 숏 후보 · '}${sigKind}${why}\n검증된 필터에 걸려 진입하지 않았어요.` }) } }
      if(baseOk && vfOk){ const u = sigDir === 1 ? 'u' : 'd', slUse = swing ? sigEntry - sigDir * swK * risk : sigSL, slPct = Math.abs(sigEntry - slUse) / sigEntry * 100; sigSL = slUse; posId++; tSlPct = slPct; tExt = sigEntry;
        tDir = sigDir; tKind = sigKind; tEntry = sigEntry; tSL = sigSL; tSL0 = sigSL; tTP1 = sigT1; tTP2 = sigT2; tTP3 = sigT3; tHit1 = false; tHit2 = false; tEarly = false; tRemain = 1; tRealR = 0; tBar = i; tDL = i + sigDL; tDLFull = sigFull; tRisk = usePhRisk ? riskPct * ((ST.at(i) || {}).ph === 1 ? 1.5 : .75) : riskPct; tLev = slPct > 0 ? Math.min(tRisk / slPct, maxLev) : null;
        lE = { t1: t, t2: t, p: tEntry, col: u, a: 1, w: 2, pos: posId }; lS = { t1: t, t2: t, p: tSL, col: GY, a: 1, w: 2, pos: posId }; l1 = { t1: t, t2: t, p: tTP1, col: u, a: .6, w: 1, dash: true, pos: posId }; l2 = { t1: t, t2: t, p: tTP2, col: u, a: .6, w: 1, dash: true, pos: posId }; l3 = { t1: t, t2: t, p: tTP3, col: u, a: .6, w: 1, dash: true, pos: posId }; lines.push(lE, lS, l1, l2, l3);
        const htxt = htfDir === sigDir ? '상위추세 같은 방향 ✓' : htfDir === -sigDir ? '상위추세 반대 ✗' : '상위추세 중립 –';
        let wtxt = sigWarn; const trendSet = /임펄스|삼각/.test(sigKind);
        if(swing || pocWarn){ if(!trendSet && !volSurgeAt(i)) wtxt += '\n⚠ 거래량 동반 반등·반락 없음: 대충 5파 보인다고 바닥·천장 단정 금지 (확인 매매)';
          const pz = pocWarn ? pocAt(i) : null; if(pz){ const mid = (pz[0] + pz[1]) / 2; if((mid - tEntry) * sigDir > 0 && (tTP1 - mid) * sigDir > 0) wtxt += `\n⚠ TP1 전 매물대(POC) 저항 ${px(pz[0], v)}~${px(pz[1], v)}`; if(tSL >= pz[0] && tSL <= pz[1]) wtxt += '\n⚠ 손절이 매물대 안: 스탑헌팅 주의' } }
        const rtxt = useHRsi ? `\n${rsiTf.toUpperCase()} RSI ${nf(hRsiA && hRsiA[i], 0)}${sigRs ? ' 동조✓' : ' 동조✗'}` : '';
        const sizeTxt = v4 ? `\n권장 크기: 계좌의 ${nf(tLev * 100, 0)}% (손절 시 계좌 -${nf(Math.min(tRisk, maxLev * slPct), 2)}%)` : ` · 권장 ${nf(tLev, 1)}배`, vtxt = v4 ? `\n${momLen}일 추세 ${momTxt(momA && momA[i])}${mDir === sigDir ? ' 같은 방향 ✓' : ' 반대 ✗'}${wkEndAt(i) ? ' · 주말 봉' : ''}${(() => { const q = ST && ST.at(i); return q ? `\n스탠스 ${q.s === 1 ? '롱' : '숏'} ${q.ag >= 999 ? '?' : q.ag}일째 · ${q.nm} 단계 (이 단계 A 타점 과거 평균 ${PHR[q.ph]})${usePhRisk ? ` · 위험 ${nf(tRisk, 2)}%` : ''}` : '' })()}` : '';
        const txt = `${sigDir === 1 ? '롱 후보 · ' : '숏 후보 · '}${sigKind}\n손익비 ${nf(rr, 2)} · 손절폭 ${nf(slPct, 2)}%${sizeTxt}${swing ? `\n스윙: 손절 구조×${nf(swK, 2)}, +${nf(swTrS, 2)}R부터 ${nf(swM, 1)} ATR 추적, TP는 참고선` : ''}${vtxt}\n${htxt}\n근거 ${sigTot}${useHRsi ? '/5' : '/4'} · ${sigWhy}${rtxt}${wtxt}\n확인: 내부 파동 · 시나리오 하나 · 상위 차수`;
        const tag = sigKind.includes('임펄스') ? 'E' : sigKind.includes('ABC') ? 'A' : sigKind.includes('삼각') ? 'C' : sigKind.includes('다이애고널') ? 'D' : 'B';
        marks.push({ time: t, price: sigDir === 1 ? b.low : b.high, d: sigDir, text: tag, tip: txt });
        if(sigWave) waveLbl(sigWave, u);
        opened = sigDir; sig[i] = sigDir;
        ev[i] = { up: sigDir === 1, msg: `${sigDir === 1 ? '롱 후보 ' : '숏 후보 '}${v && v.sym ? v.sym : ''} [${sigKind}] 진입 ${px(tEntry, v)} / 손절 ${px(tSL, v)} / TP1 ${px(tTP1, v)} / TP2 ${px(tTP2, v)} / TP3 ${px(tTP3, v)} / ${v4 ? `권장 크기 계좌의 ${nf(tLev * 100, 0)}%` : `권장 ${nf(tLev, 1)}배`} / 근거 ${sigTot}${useHRsi ? '/5' : '/4'}${v4 ? ` / ${momLen}일 추세 ${momTxt(momA && momA[i])}` : ''} / 상위추세 ${htfDir === sigDir ? '같음' : htfDir === 0 ? '중립' : '반대'}` } } }
    if(tradeClosed && !ev[i]) ev[i] = { up: closedR > 0, msg: `파동 후보: 후보 시나리오 종료 (${closedKind}) ${closedR > 0 ? '+' : ''}${nf(closedR, 2)}R` };
    /* 4-2) 0-2 추세선: 마지막 피벗과 같은 쪽 직전 피벗을 이어요 (저점이 높아지면 상승선, 고점이 낮아지면 하락선) */
    if(show02 && evt > 0 && np >= 4){ const lt2 = ft(0), a0 = fp(2), a2 = fp(0), a1 = fp(1), ap = fp(3), b0 = fb(2), b2 = fb(0), up2 = lt2 === -1 && a2 > a0 && a1 > ap, dn2 = lt2 === 1 && a2 < a0 && a1 < ap, nd2 = up2 ? 1 : dn2 ? -1 : 0, keepOld = !tlBroken && tlDir !== 0 && nd2 === -tlDir;
      if(nd2 !== 0 && b2 > b0 && !keepOld){ tlSlope = (a2 - a0) / (b2 - b0); tlB0 = b0; tlP0 = a0; tlDir = up2 ? 1 : -1; tlBroken = false; tl02 = { b1: b0, p1: a0, b2, p2: a2, col: up2 ? AQ : FU, ext: true } } }
    if(show02 && !tlBroken && tlDir !== 0){ const cur02 = tlP0 + tlSlope * (i - tlB0);
      if((b.close - cur02) * tlDir < 0){ tlBroken = true; tlBreak = true; tl02.ext = false; tl02.b2 = i; tl02.p2 = cur02; texts.push({ time: t, price: tlDir === 1 ? b.low : b.high, up: tlDir !== 1, text: '⌁', col: OR, tip: '0-2 추세선 이탈: 본절·재분석' }) } }
    /* 4파 끝선: 0-1-2-3-4 구조 (마지막 피벗이 4파 끝) */
    if(showW4 && evt > 0 && np >= 5){ const d4 = -ft(0), z0 = fp(4), z1 = fp(3), z2 = fp(2), z3 = fp(1), z4 = fp(0), st4 = (z1 - z0) * d4 > 0 && (z2 - z0) * d4 > 0 && (z3 - z1) * d4 > 0 && (z4 - z2) * d4 > 0;
      if(st4){ w4Px = z4; w4Dir = d4; w4Bar = i; w4Ovl = (z4 - z1) * d4 <= 0; w4Line = { t1: c[fb(0)].time, t2: t, p: z4, col: w4Ovl ? OR : RD, a: .7, w: 1, dot: true };
        w4Lbl = { time: c[fb(0)].time, price: z4, up: d4 !== 1, text: w4Ovl ? '4!' : '4', col: w4Ovl ? OR : RD, tip: w4Ovl ? '4파가 1파 영역 침범: 임펄스 아님 (조정·다이애고널)' : '4파 끝선' } } }
    if(showW4 && w4Dir !== 0){ w4Line.t2 = t;
      if(i > w4Bar && (b.close - w4Px) * w4Dir < 0){ w4Break = true; texts.push({ time: t, price: w4Dir === 1 ? b.low : b.high, up: w4Dir !== 1, text: w4Ovl ? '⇄?' : '⇄', col: w4Ovl ? OR : MA, tip: w4Ovl ? '4!(1파 영역 침범) 끝 이탈: 임펄스가 아니라 다이애고널·조정일 수 있음. 전환 확정 아님, 재카운팅' : '4파 끝 이탈: 5파 종료·전환 신호' }); w4Dir = 0 } }
    if(showAbc && evt === 2 && np >= 5){ const cP = fp(0), bP = fp(1), aP = fp(2), sP = fp(3), qP = fp(4), dd = -ft(0), lA = Math.abs(sP - aP);
      if(lA > 0){ const bR = (bP - aP) * dd / lA, cR = (bP - cP) * dd / lA, cX = (aP - cP) * dd / lA; let ty = '', tg = '', rl = '';
        if(bR >= 0.236 && cR >= 0.382){
          if(bR < 0.618){ if(cX > 0){ ty = '지그재그'; tg = 'zz'; rl = 'C 완성(내부 5파) 확인 후 공통 구간(0.382)까지. 0-A-B-C가 평행채널이면 이중 지그재그로 연장 주의.' } }
          else if(bR >= 0.9 && bR <= 1.05 && Math.abs(cX) <= 0.1){ ty = '레귤러 플랫'; tg = 'Fr'; rl = 'A와 C가 비슷한 크기. C파는 임펄스 또는 다이애고널이어야 함.' }
          else if(bR < 1){ ty = cX > 0 ? 'B-페일 플랫' : 'C-페일 플랫'; tg = cX > 0 ? 'Fb' : 'Fc'; rl = cX > 0 ? '중립 패턴: 3파 연장 단서 없음 → 목표 1:1(보수적).' : 'C가 짧게 마감 = 반대 방향 힘이 강함. 큰 움직임 대비 일부 보유(페일드 플랫).' }
          else if(bR <= 1.382){ ty = cX > 0 ? '확장 플랫' : '러닝 플랫'; tg = cX > 0 ? 'Fx' : 'Fn'; rl = cX > 0 ? '2파가 확장 플랫이면 3파 = 1파 × 1.382 (원본 백테스트: 1.382 도달률은 무작위와 비슷).' : '러닝 플랫 다음 파동은 연장 (원본 백테스트: 1.0~1.618 도달률이 두 기간 모두 무작위보다 1~6%p 높음).' } }
        if(ty){ const w1 = Math.abs(sP - qP); abcType = `${ty} (B ${nf(bR, 2)})`;
          abcLbl = { time: c[fb(0)].time, price: cP, up: dd !== 1, text: tg, col: '#26a69a', tip: `최근 조정: ${ty}\nB/A ${nf(bR, 2)} · C/A ${nf(cR, 2)}\n${rl}\n다음 파동 목표 (조정 전 파동 × 1.0 / 1.382 / 1.618): ${px(cP + dd * w1, v)} / ${px(cP + dd * 1.382 * w1, v)} / ${px(cP + dd * 1.618 * w1, v)}\n원본 피보 검증(4시간봉 6개 코인): 투영 1.618, 되돌림 0.382, 상위 차수 0.382·0.5만 무작위보다 2~4%p 더 반전. 여러 피보가 겹치는 자리는 오히려 더 잘 뚫림.` } } } }
    if(DBG) DBG.push([i, evt, tDir, opened, tradeClosed ? 1 : 0, closedR == null ? null : +closedR.toFixed(6), pDir, sigDir, tlBreak ? 1 : 0, w4Break ? 1 : 0, np ? +fp(0).toFixed(6) : null, hn, hiStruct]);
  }
  /* ── 화면 ── */
  const stSh = { boxes: [], lines: [] };
  if(ST && (+p.showStBg || +p.showStRef || +p.showStFlip)){ let bx = null, prev = -1;
    for(let i = 0; i < n; i++){ const q = ST.at(i); if(!q){ bx = null; continue } if(q.j === prev) continue; prev = q.j; const t = c[i].time, u = q.s === 1 ? 'u' : 'd', a = q.ph === 1 ? .15 : q.ph === 2 ? .10 : .06;
      if(stSh.lines.length) { const l = stSh.lines[stSh.lines.length - 1]; if(l.t2 == null) l.t2 = t }
      if(+p.showStBg){ if(bx && bx.col === u && bx.a === a) bx.t2 = null; else { if(bx) bx.t2 = t; bx = { t1: t, t2: null, full: true, col: u, a }; stSh.boxes.push(bx) } }
      if(+p.showStRef && q.ref != null){ const cl = ST.C[q.j] != null && i < n - 1 ? ST.C[q.j] : c[n - 1].close; stSh.lines.push({ t1: t, t2: null, p: q.ref, col: cl < q.ref ? 'd' : 'u', a: .65, w: 1 }) }
      if(+p.showStFlip && q.flip){ const D = q.s === 1 ? '롱' : '숏'; texts.push({ time: t, price: q.s === 1 ? c[i].low : c[i].high, up: q.s !== 1, text: D + ' 스탠스', col: 'w', bgc: u, bga: .75, tip: `스탠스 전환: ${momLen}일 추세가 ${D}으로 바뀌었어요 (어제 일봉 종가가 ${momLen}일 전보다 ${q.s === 1 ? '높음' : '낮음'}).\n기본 포지션: 반대 포지션은 지금 정리하고, ${ST.wait ? ST.wait + '일 뒤에도 그대로면 ' : ''}${D} 계좌의 ${nf(q.size, 1)}%로 들어가요 (초기 단계).\n진행 중인 파동 타점은 원래 손절 · 추적을 그대로 둬요. 전환 즉시 정리는 과거에 이득이 없었대요.\n전환 후 0~4일은 다시 뒤집히기 쉽고, 5~14일이 가장 좋았어요.` }) } }
    stSh.lines = stSh.lines.slice(-400) }
  const last = c[n - 1], T0 = c[Math.max(0, n - 3000)].time, tOf = k => c[Math.max(0, Math.min(n - 1, k))].time;
  const zzSeg = (L, col, a, w, dot) => L.filter(z => c[z.b2] && c[z.b2].time >= T0).slice(-400).map(z => ({ t1: tOf(z.b1), t2: tOf(z.b2), p1: z.p1, p2: z.p2, col, a, w, dot }));
  if(showZZ) segs.push(...zzSeg(zzL, GY, .55, 1, true));
  if(showHi) segs.push(...zzSeg(hzL, HC, .9, 3, false));
  if(tl02) segs.push({ t1: tOf(tl02.b1), t2: tOf(tl02.b2), p1: tl02.p1, p2: tl02.p2, col: tl02.col, a: .7, w: 1, dash: true, ext: tl02.ext });
  const outLines = (keepPos > 0 ? lines.filter(l => l.pos == null || l.pos > posId - keepPos) : lines).slice(-300); if(lP && pDir !== 0) outLines.push(lP); if(w4Line) outLines.push(w4Line);
  /* 진행 중인 후보: 선에 가격 꼬리표 */
  if(tDir !== 0){ [[lE, '진입 '], [lS, swing ? (tSL !== tSL0 ? '손절 (추적) ' : '손절 ') : tHit1 ? '손절 (이동) ' : '손절 '], [l1, 'TP1 '], [l2, 'TP2 '], [l3, 'TP3 ']].forEach(([l, k]) => { l.t2 = null; l.label = k + px(l.p, v) }) }
  const boxes = stSh.boxes; outLines.push(...stSh.lines); let pocTop = null, pocBot = null;
  if(showPOC){ const vLen = Math.min(vpLen, n); let vHi = -Infinity, vLo = Infinity; for(let k = n - vLen; k < n; k++){ vHi = Math.max(vHi, c[k].high); vLo = Math.min(vLo, c[k].low) }
    const vStep = (vHi - vLo) / vpBins; if(vStep > 0){ const vols = new Array(vpBins).fill(0); for(let k = n - vLen; k < n; k++){ const hl3 = (c[k].high + c[k].low + c[k].close) / 3; const bi = Math.min(vpBins - 1, Math.max(0, Math.floor((hl3 - vLo) / vStep))); vols[bi] += +c[k].volume || 0 }
      const top = vols.indexOf(Math.max(...vols)); pocBot = vLo + top * vStep; pocTop = pocBot + vStep; boxes.push({ t1: c[n - vLen].time, t2: null, hi: pocTop, lo: pocBot, col: YL, a: .12, border: true, label: '매물대 (POC)' }) } }
  const outTexts = texts.slice(-250).concat(waveT.slice(-160), hLbls); if(w4Lbl) outTexts.push(w4Lbl); if(abcLbl) outTexts.push(abcLbl);
  /* 상태표 */
  const panel = [];
  if(showTable){ const dayStop = lossToday >= maxLoss || (dayTgtR > 0 && dayR >= dayTgtR), HN = { '1h':'1H', '4h':'4H', '1d':'D', '1w':'W' }[htf];
    panel.push(['상태', tDir === 1 ? '롱 후보 진행' : tDir === -1 ? '숏 후보 진행' : pDir !== 0 ? (pDir === 1 ? '롱 후보 대기' : '숏 후보 대기') : '관망', tDir === 1 || pDir === 1 ? 'u' : tDir === -1 || pDir === -1 ? 'd' : WH]);
    panel.push(['셋업', tDir !== 0 ? tKind : pDir !== 0 ? `${pKind} (트리거 ${px(pTrig, v)})` : '-', WH]);
    panel.push(['진입 / 손절', tDir !== 0 ? `${px(tEntry, v)} / ${px(tSL, v)}${swing ? (tSL !== tSL0 ? ' (추적)' : '') : tHit1 ? ' (이동)' : ''}` : pDir !== 0 ? `- / ${px(pSL, v)}` : '-', WH]);
    panel.push([swing ? '참고 목표 1 / 2 / 3' : 'TP1 / 2 / 3', tDir !== 0 ? `${px(tTP1, v)} / ${px(tTP2, v)} / ${px(tTP3, v)}` : '-', WH]);
    panel.push(['상위 차수 (굵은 선)', showHi ? hiStruct : '-', HC]);
    panel.push(['하위 차수 (점선)', fStructTxt(), YL]);
    panel.push([`상위 추세 (${HN})`, HT.wait ? '상위 봉을 받는 중…' : htfDir === 1 ? '상승' : htfDir === -1 ? '하락' : '중립', htfDir === 1 ? 'u' : htfDir === -1 ? 'd' : WH]);
    if(v4){ const mL = momA ? momA[n - 1] : null, mD = mL == null ? 0 : Math.sign(mL), dL = dowOkAt(n - 1), vrL = volRelA ? volRelA[n - 1] : null, vL = !useVolF || vrL == null || vrL < 1.2;
      const q = ST && ST.at(n - 1), qd = q && (q.s === 1 ? '롱' : '숏'), qc = q && (q.s === 1 ? 'u' : 'd');
      if(q){ const now = c[n - 1].close, up = now >= q.ref; panel.push([`스탠스 (${momLen}일 추세)`, `${qd} · ${q.ag >= 999 ? '?' : q.ag}일째 ${q.nm} · ${momTxt(mL)}${useMom ? ` → ${qd} 타점만` : ' · 필터 꺼짐'}`, qc]);
        panel.push([`기본 포지션 (코인 ${ST.nC}개 기준)`, q.size == null ? '-' : q.hold ? `대기 (전환 후 ${q.ag}일째)${q.act === '정리' ? ' · 오늘 반대 포지션 정리' : ''}` : `${qd} 계좌의 ${nf(q.size, 1)}%${ST.phW ? ` (${q.nm} ×${nf(ST.W[q.ph], 1)})` : ''} · ${q.act === '진입' || q.act === '조정' ? '오늘 ' + q.act : q.act}`, qc]);
        if(q.ref != null) panel.push(['내일 스탠스 (오늘 일봉 마감 기준)', `${up ? '롱' : '숏'} · 기준 ${px(q.ref, v)} (${now >= q.ref ? '+' : ''}${nf((now / q.ref - 1) * 100, 1)}%)`, up ? 'u' : 'd']) }
      else panel.push([`${momLen}일 추세 (진입 방향)`, momTxt(mL) + (!useMom ? ' · 필터 꺼짐' : mD === 1 ? ' → 롱 후보만' : mD === -1 ? ' → 숏 후보만' : ''), mD === 1 ? 'u' : mD === -1 ? 'd' : WH]);
      panel.push(['지금 봉 타점 진입', dL && vL ? '가능' : !dL ? `건너뜀 (${DW})` : `건너뜀 (변동성 과열 ${nf(vrL, 2)}배)`, dL && vL ? WH : OR]) }
    if(tblFull){ panel.push(['남은 물량', tDir !== 0 ? nf(tRemain * 100, 0) + '%' : '-', WH], v4 ? ['권장 크기', tDir !== 0 ? `계좌의 ${nf(tLev * 100, 0)}% (손절 시 -${nf(Math.min(tRisk, maxLev * tSlPct), 2)}%)` : '-', WH] : ['권장 배율', tDir !== 0 ? `${nf(tLev, 1)}배 (손절 시 -${nf(riskPct, 1)}%)` : '-', WH], ['시간 기한', tDir !== 0 && useTime && tDL != null ? `${Math.max(tDL - (n - 1), 0)}봉 남음` : '-', WH],
      ['오늘', `손절 ${lossToday}/${maxLoss} · ${nf(dayR, 2)}R${dayStop ? ' · 매매 중단' : ''}`, dayStop ? 'd' : WH], ['확인할 것', '내부 파동 셀 수 있나 · 시나리오 하나인가 · 상위 차수 위치', YL],
      ['0-2 추세선', !show02 ? '-' : tlDir === 0 ? '없음' : tlBroken ? '이탈 (본절·재분석)' : (tlDir === 1 ? '상승선 유효' : '하락선 유효'), tlBroken && tlDir !== 0 ? OR : WH],
      ['4파 끝선', !showW4 ? '-' : w4Dir === 0 ? '없음 또는 이탈' : px(w4Px, v) + (w4Ovl ? ' (1·4파 겹침)' : ''), w4Ovl && w4Dir !== 0 ? OR : WH], ['매물대 (POC)', showPOC && pocTop != null ? `${px(pocBot, v)} ~ ${px(pocTop, v)}` : '-', YL]) }
    if(showStats) panel.push(['가상 거래 (시간청산)', `${nTrades} (${nTimeOut})${v4 ? ` · 필터에 걸린 후보 ${nSkip}` : ''}`, GY], ['수익 / 본절 / 손실', `${nWin} / ${nBE} / ${nLoss}`, GY], ...(feePct > 0 ? [['누적 R 수수료 전 / 후', `${nf(sumR, 2)} / ${nf(sumNet, 2)}R`, sumNet >= 0 ? 'u' : 'd'], ['평균 R 수수료 후', nTrades > 0 ? nf(sumNet / nTrades, 2) + 'R' : '-', GY]] : [['누적 R (수수료 전)', nf(sumR, 2) + 'R', sumR >= 0 ? 'u' : 'd'], ['평균 R', nTrades > 0 ? nf(sumR / nTrades, 2) + 'R' : '-', GY]]));
    if(showAbc) panel.push(['최근 조정', abcType, '#26a69a']);
    if(+p.mini) panel.splice(2) }
  /* 스탠스가 바뀐 첫 봉이 마감되면 (타점 알림이 없을 때) 한 번 알려요 */
  if(ST && n > 3 && !ev[n - 2] && +p.showStFlip){ const a = ST.at(n - 2), b0 = ST.at(n - 3); if(a && b0 && a.flip && a.j !== b0.j) ev[n - 2] = { up: a.s === 1, msg: `${v && v.sym ? v.sym + ' ' : ''}스탠스 전환: ${momLen}일 추세가 ${a.s === 1 ? '롱' : '숏'}으로 바뀌었어요. 반대 기본 포지션은 정리${ST.wait ? `, 새 방향은 ${ST.wait}일 확인 뒤` : ''}` } }
  const xe = ev[n - 2];
  return { x: [], _sh:{ boxes, lines: outLines, segs, marks: marks.slice(-200), texts: outTexts, panel }, _sig: sig, _ev: xe ? { t: c[n - 2].time, ...xe } : null, _hist: () => past,
    _open: () => { if(!tDir) return []; const rk = Math.abs(tEntry - tSL0), t0 = c[tBar].time, o = { t0, d: tDir, e: tEntry, rk, sl: tSL, tp: null, f: tRemain, ns: null, st: tHit2 ? 2 : tHit1 ? 1 : 0, rem: tRemain, got: tRealR, end: null, nm: tKind }; if(swing) return [{ ...o, end: t0 + (swMax + 1) * cSec }];
      const pe = !tHit1 && !tEarly && earlyPct > 0, lv = pe ? [tEntry + (tTP1 - tEntry) * earlyAt, earlyPct, tEntry] : !tHit1 ? [tTP1, tp1Pct, beOnTp1 ? tEntry : null] : !tHit2 ? [tTP2, tp2Pct, trailTp2 ? tTP1 : null] : [tTP3, 100, null];
      return [{ ...o, tp: lv[0], f: Math.min(lv[1] / 100, tRemain), ns: lv[2], end: useTime && tDL != null && (!tHit1 || tDLFull) ? t0 + (tDL - tBar + 1) * cSec : null }] },
    _st: { tDir, tKind, tEntry, tSL, tTP1, tTP2, tTP3, pDir, pKind, pTrig, hiStruct, low: fStructTxt(), htfDir, mom: momA ? momA[n - 1] : null, stance: ST ? ST.at(n - 1) : null, nSkip, nTrades, nWin, nBE, nLoss, nTimeOut, sumR, nPiv: pvP.length, nHi: hpP.length, tlDir, tlBroken, w4Dir, poc: [pocBot, pocTop] } };
}

const evAlert = r => r && r._ev ? { t: r._ev.t, up: r._ev.up, msg: r._ev.msg } : null;
const chips = (ind) => [{ k:'more', label:'과거 더 보기', tip:'과거 봉을 더 불러와 가상 성과를 더 길게 봐요' }, { k:'mini', label: +ind.params.mini ? '표 펴기' : '표 접기', tip:'상태표를 "상태 · 셋업" 두 줄만 남기거나 다시 펴요' }];
const chip = async (k, ind, v) => { if(k === 'mini'){ ind.params.mini = +ind.params.mini ? 0 : 1; v.computeInd(ind, true); v.renderLegendInds(); v.app.save(); return }
  if(k === 'more'){ if(v._moreBusy) return; v._moreBusy = true; LC.toast && LC.toast('과거 봉을 더 불러오는 중이에요…', '', 2500); try{ for(let i = 0; i < 2 && !v.noMore; i++) await v.loadMore() }catch(e){} v._moreBusy = false; v.chart.timeScale().scrollToRealTime(); LC.toast && LC.toast(`지금 ${v.candles.length.toLocaleString('en-US')}봉으로 다시 계산했어요`, '', 3000) } };
const P = { pvLen:5, minDev:1.0, atrLen:14, showZZ:1, showHi:1, hiLen:15, hiDev:3.0,
  useE:1, eSLq0:0, useABC:1, abcSub:0, abcMin:0.618, abcMax:2.618, useImp:1, useTri:1, useED:1, useDiv:0, rsiLen:14, pendExp:30,
  abcT1:0.382, abcT2:0.5, abcT3:0.618, impT1:0.5, impT2:0.618, impT3:0.786, triT1:0.5, triT2:1.0, triT3:1.618, edT1:0.382, edT2:0.618, edT3:1.0, tp1Pct:50, tp2Pct:25,
  slBuf:0.2, beOnTp1:1, trailTp2:1, minRR:1.0, useTime:1, maxLoss:3, blockSame:1, dayTgtR:0, riskPct:5, maxLev:10, minSlPct:0.6, coolPv:2, earlyPct:0, earlyAt:0.6,
  htfTf:240, htfLen:50, hideAgst:1, minScore:1, showStats:0, show02:1, showW4:1, showPOC:1, vpLen:200, vpBins:24, showTable:1, tblFull:0, showWave:1, mini:0 };
const LB = { pvLen:'피벗 좌우 봉 수 (클수록 큰 파동, 그만큼 늦게 확정)', minDev:'최소 스윙 크기 (ATR 배수)', atrLen:'ATR 길이', showZZ:'하위 차수 지그재그 (얇은 점선)', showHi:'상위 차수 지그재그 (굵은 선)', hiLen:'상위 차수 피벗 좌우 봉 수', hiDev:'상위 차수 최소 스윙 (ATR 배수)',
  useE:'E: 새 추세 임펄스 확인 → 첫 되돌림에서 추세 방향', eSLq0:'E 손절을 임펄스 시작점으로 (기본: 되돌림 끝)', useABC:'A: ABC 조정 완료 → 공통 구간 되돌림', abcSub:'A: C파 내부 5파 확인된 것만', abcMin:'C/A 길이 비율 최소', abcMax:'C/A 길이 비율 최대', useImp:'B: 5파 임펄스 완료 → 4파 끝 이탈 시 역방향', useTri:'C: 삼각수렴 ABCDE → D 돌파 시 추세 방향', useED:'D: 엔딩 다이애고널 → 4파 끝 이탈 시 역방향', useDiv:'A·B·D 셋업에 RSI 다이버전스 필수', rsiLen:'RSI 길이', pendExp:'B·C·D 대기 신호 유효 봉 수',
  abcT1:'A: TP1 (ABC 전체 되돌림)', abcT2:'A: TP2', abcT3:'A: TP3', impT1:'B: TP1 (임펄스 0→5 되돌림)', impT2:'B: TP2', impT3:'B: TP3', triT1:'C: TP1 (가장 긴 파동 배수, D 기준)', triT2:'C: TP2', triT3:'C: TP3', edT1:'D: TP1 (다이애고널 0→5 되돌림, 1 = 시작점)', edT2:'D: TP2', edT3:'D: TP3', tp1Pct:'TP1 청산 비중 %', tp2Pct:'TP2 청산 비중 %',
  slBuf:'손절 버퍼 (ATR 배수)', beOnTp1:'TP1 도달 시 손절가 → 진입가(본절)', trailTp2:'TP2 도달 시 손절가 → TP1', minRR:'최소 손익비 (TP2 기준)', useTime:'시간 청산 (기한 안에 TP1 미도달 시)', maxLoss:'하루 최대 손절 횟수', blockSame:'같은 방향 2연속 손절 시 그 방향 차단', dayTgtR:'하루 목표 R (0 = 끔)', riskPct:'포지션당 계좌 위험 %', maxLev:'권장 배율 상한', minSlPct:'최소 손절폭 % (0 = 끔, 좁으면 노이즈에 털려요)', coolPv:'손절 후 쉬는 피벗 수 (0 = 끔)', earlyPct:'조기 반익절 비중 % (0 = 끔, 검증 전 실험)', earlyAt:'조기 반익절 위치 (TP1까지 거리 비율)',
  htfTf:'상위 추세 봉', htfLen:'상위 추세 EMA 길이', hideAgst:'상위 추세 반대 방향 후보 숨김', minScore:'근거 점수 최소 (0~4, 미만 숨김)', showStats:'가상 성과 통계 표시 (참고용, 수수료 미포함)',
  show02:'0-2 추세선과 이탈 경고', showW4:'4파 끝선과 이탈 경고', showPOC:'매물대(POC) 박스', vpLen:'매물대 계산 봉 수', vpBins:'가격 구간 수', showTable:'상태표 표시', tblFull:'상태표 전체 항목 (끄면 핵심만)', showWave:'신호 시 파동 번호 표시' };
DEFS.BWJ = { label:'파동 후보 v2.5', overlay:true, params: P, labels: LB, colors:['rgba(0,0,0,0)'], series:[{ key:'x', type:'line', name:'' }], fill: SH, title:() => '파동 후보', calc: bwj, alert: evAlert, minAll: 0,
  ui:{ bool:['showZZ', 'showHi', 'useE', 'eSLq0', 'useABC', 'abcSub', 'useImp', 'useTri', 'useED', 'useDiv', 'beOnTp1', 'trailTp2', 'useTime', 'blockSame', 'hideAgst', 'showStats', 'show02', 'showW4', 'showPOC', 'showTable', 'tblFull', 'showWave'],
    sel:{ htfTf:[[60, '1시간'], [240, '4시간'], [1440, '일봉']] },
    groups:[['① 파동 추출 (지그재그)', ['pvLen', 'minDev', 'atrLen', 'showZZ', 'showHi', 'hiLen', 'hiDev'], '하위 차수 파동이 상위 파동 하나를 1-2-3-4-5 또는 a-b-c로 세분하는 구조로 보세요'],
      ['② 셋업', ['useE', 'eSLq0', 'useABC', 'abcSub', 'abcMin', 'abcMax', 'useImp', 'useTri', 'useED', 'useDiv', 'rsiLen', 'pendExp'], 'E는 "한 파동 보내주고 파동 마감 확인 후 진입". A의 C파 내부 5파 확인은 원본 백테스트에서 거래 수가 크게 줄고 거래당 성적은 소폭 나아졌다고 적혀 있어요'],
      ['③ 익절 (피보나치)', ['abcT1', 'abcT2', 'abcT3', 'impT1', 'impT2', 'impT3', 'triT1', 'triT2', 'triT3', 'edT1', 'edT2', 'edT3', 'tp1Pct', 'tp2Pct']],
      ['④ 손절 · 리스크', ['slBuf', 'beOnTp1', 'trailTp2', 'minRR', 'useTime', 'maxLoss', 'blockSame', 'dayTgtR', 'riskPct', 'maxLev', 'minSlPct', 'coolPv', 'earlyPct', 'earlyAt'], '권장 배율 = 계좌 위험% ÷ 손절폭%. 시간 청산 기한: A = C파 형성 봉 수, B = 임펄스 형성 봉 수, C = 삼각형 형성의 절반, D = 다이애고널 형성의 50% 안에 시작점까지'],
      ['⑥ 확인 보조', ['htfTf', 'htfLen', 'hideAgst', 'minScore', 'showStats'], '15분·1시간 차트는 4시간, 4시간 차트는 일봉 권장. 근거 점수가 높다고 성적이 좋아지지는 않았다고 원본에 적혀 있어요'],
      ['⑦ 추세선 · 매물대', ['show02', 'showW4', 'showPOC', 'vpLen', 'vpBins']], ['⑤ 표시', ['showTable', 'tblFull', 'showWave'], '진입 표시(▲▼ 안의 E·A·B·C·D)와 ½ · 2 · 3 · ✕ · ⏱ · ⌁ · ⇄ · 4에 마우스를 올리면 설명이 보여요']], hide:['mini'] }, chips, chip };
/* 파동 스윙 v4.2: 같은 계산에 스윙 청산·자동 프리셋·상위 봉 RSI 동조·경고·조정 유형 분류를 켠 판 (4시간봉 기준).
   v4.0: 검증된 필터(30일 추세 방향 · 주말 제외, 선택: 변동성 과열 · A 다이버전스), E·B·C·D 기본 꺼짐(A만), 계좌 위험 5% → 1%
   v4.2: 스탠스(30일 추세 방향)의 배경 · 기준선 · 전환 표시와 기본 포지션 크기. 타점 규칙은 v4.0과 같아요 */
const P2 = { ...P, autoTf:1, exitM:0, swK:1.5, swTrS:1, swM:3, swMax:30, minSlPct:0.9, coolPv:0, hideAgst:0, minScore:0, feePct:0.025, useHRsi:1, rsiTf:60, rsiOB:60, rsiOS:40, trapHide:0, pocWarn:1, showAbc:1, keepPos:10,
  useE:0, useImp:0, useTri:0, useED:0, riskPct:1, useMom:1, momLen:30, dowM:1, useVolF:0, useNoDiv:0, showSkip:1, showStBg:1, showStRef:1, showStFlip:1, stVol:20, stCoins:12, stPhaseW:1, stWait:1, stAdj:1, usePhRisk:0 };
const LB2 = { ...LB, autoTf:'차트 봉에 맞춰 자동 설정 (피벗 봉 수·최소 손절폭·상위 추세 봉·RSI 상위 봉)', exitM:'청산 방식', swK:'스윙: 손절 폭 (구조 손절의 배수)', swTrS:'스윙: 추적 시작 (R, 이만큼 수익이면 본절 후 추적)', swM:'스윙: 추적 폭 (ATR 배수, 가장 유리한 종가에서)', swMax:'스윙: 최대 보유 봉 수 (4시간봉 30봉 = 5일)',
  minSlPct:'최소 손절폭 % (0 = 끔, 자동 프리셋이 켜져 있으면 무시)', feePct:'체결당 수수료+슬리피지 % (진입 1회 + 청산 1회)', useHRsi:'상위 봉 RSI 동조를 근거 점수에 포함 (/5)', rsiTf:'RSI 상위 봉 (자동이 꺼져 있을 때)', rsiOB:'과매수 기준', rsiOS:'과매도 기준',
  trapHide:'0-A-B-C 4접점 평행채널이면 A 후보 숨김 (끄면 경고만)', pocWarn:'진입 시 매물대 경고 (TP1 앞 저항, 손절이 매물대 안)', showAbc:'최근 조정 유형 (지그재그·플랫 분류)', keepPos:'포지션 선 최근 N개만 남김 (0 = 전부)', minScore:'근거 점수 최소 (0~5, 미만 숨김)', showStats:'가상 성과 통계 표시 (참고용, 수수료 후 포함)',
  useMom:'30일 추세 방향 후보만 진입 (어제 일봉 종가가 N일 전보다 높으면 롱만, 낮으면 숏만)', momLen:'추세 기간 (일, 30 그대로 두세요)', dowM:'진입 요일 (신호 봉이 마감한 시각, UTC)', useVolF:'변동성 과열이면 건너뜀 (ATR%가 최근 90일 평균의 1.2배 이상, 선택)', useNoDiv:'A 후보: RSI 다이버전스가 있으면 건너뜀 (선택)', showSkip:'걸러진 후보를 회색 ×로 표시',
  showStBg:'스탠스 배경색 (단계별 진하기)', showStRef:'스탠스 기준선 (N일 전 일봉 종가)', showStFlip:'스탠스 전환 표시 · 알림', stVol:'기본 포지션: 코인당 목표 변동성 (연 %)', stCoins:'함께 운용하는 코인 수', stPhaseW:'단계별 크기 조절 (초기 0.5 · 주력 1.5 · 성숙 1 · 노화 0.5배)', stWait:'전환 후 확인 대기 (일, 0~3)', stAdj:'크기는 바뀐 날에만 조정 (권장)', usePhRisk:'파동 타점 위험도 단계별 조절 (주력 1.5배 · 그 외 0.75배, 선택)',
  riskPct:'포지션당 계좌 위험 % (권장 크기 = 이 값 ÷ 손절폭%)' };
DEFS.BWS = { label:'파동 스윙 v4.2', overlay:true, params: P2, labels: LB2, colors:['rgba(0,0,0,0)'], series:[{ key:'x', type:'line', name:'' }], fill: SH, title:() => '파동 스윙', calc: bwj, alert: evAlert, minAll: 0,
  ui:{ bool:['autoTf', 'showStBg', 'showStRef', 'showStFlip', 'stPhaseW', 'stAdj', 'usePhRisk', 'useMom', 'useVolF', 'useNoDiv', 'showSkip', 'showZZ', 'showHi', 'useE', 'eSLq0', 'useABC', 'abcSub', 'useImp', 'useTri', 'useED', 'useDiv', 'beOnTp1', 'trailTp2', 'useTime', 'blockSame', 'hideAgst', 'showStats', 'useHRsi', 'trapHide', 'pocWarn', 'show02', 'showW4', 'showPOC', 'showAbc', 'showTable', 'tblFull', 'showWave'],
    sel:{ htfTf:[[60, '1시간'], [240, '4시간'], [1440, '일봉'], [10080, '주봉']], rsiTf:[[60, '1시간'], [240, '4시간'], [1440, '일봉'], [10080, '주봉']], exitM:[[0, '스윙 추적'], [1, '분할 익절']], dowM:[[0, '모든 요일'], [1, '토·일 제외'], [2, '금·토·일 제외']] },
    groups:[['⓪ 타임프레임 프리셋', ['autoTf'], '5분 이하: 피벗 5봉 · 최소 손절 0.6% · 추세 1H · RSI 1H / 15분: 5봉 · 0.9% · 4H · 1H / 1시간: 5봉 · 0.9% · 4H · 4H / 4시간: 4봉 · 끔 · 1D · 1D / 그 위: 3봉 · 끔 · 1W · 1W'],
      ['★ 검증된 필터 (v4.0 · 4시간봉 기준)', ['useMom', 'momLen', 'dowM', 'useVolF', 'useNoDiv', 'showSkip'], '원본 검증(바이낸스 무기한 46개 코인 4시간봉, 2020-01~2026-12, 수수료·슬리피지·실제 펀딩비 차감 후 거래당 R): v3.1을 그대로 따르면 평균 +0.04R(한 번도 안 쓴 새 코인 24개는 -0.01R)로 사실상 0이었어요. 30일 추세 방향 + 토·일 제외를 붙인 기본값(A 후보)은 1,358건 · 승률 38% · 평균 이익 +2.0R / 평균 손실 -0.8R, 2020~23.03 +0.22 | 23.04~24 +0.15 | 25~26 +0.39R이었어요. 추세 기간은 7~180일이 모두 플러스였고 14~45일이 비슷하게 좋아서 30일 그대로 두래요(숫자를 바꿔 가며 최적값을 찾는 건 과최적화). 금·토·일 제외는 결과를 본 뒤 찾은 조건이라 덜 믿을 만하고, 변동성 과열 · 다이버전스 필터는 새 코인에서 약해서 기본 꺼짐이에요. 한국 시간으로 토·일 제외 = 토요일 09:00 ~ 월요일 09:00 전에 마감한 봉을 건너뛰어요.'],
      ['◆ 스탠스 (흐름에 따른 포지션)', ['showStBg', 'showStRef', 'showStFlip', 'stVol', 'stCoins', 'stPhaseW', 'stWait', 'stAdj', 'usePhRisk'], '파동 타점과 별개로 30일 추세 방향(스탠스)으로 늘 들고 가는 기본 포지션이에요. 예전 스탠스 보드(v1.2)와 같은 규칙이고, 통합 보드와 같은 차트에 함께 켜면 배경이 겹치니 한쪽만 켜세요. 단계별 A 타점 과거 평균: 초기 +0.17R · 주력 +0.56R · 성숙 +0.16R · 노화 +0.06R. 위험도 단계별 조절은 위험 1% 기준 46개 코인 연 51% / 낙폭 47% → 연 65% / 낙폭 44%였지만 결과를 본 뒤 찾은 규칙이라 기본은 꺼짐이에요.'],
      ['① 파동 추출 (지그재그)', ['pvLen', 'minDev', 'atrLen', 'showZZ', 'showHi', 'hiLen', 'hiDev']],
      ['② 셋업', ['useE', 'eSLq0', 'useABC', 'abcSub', 'abcMin', 'abcMax', 'useImp', 'useTri', 'useED', 'useDiv', 'rsiLen', 'pendExp'], 'v4.0에서 E·B·C·D는 기본 꺼짐(A만): E는 필터를 걸어도 +0.07R로 "파동 조건 없이 추세 방향으로 평일 모든 봉에 진입"(+0.09R)과 차이가 없었고, B는 76건 -0.17R, C는 182건 +0.01R, D는 28건 -0.17R이었어요. E를 끄면 임펄스 뒤 ABC 되돌림 자리도 조건이 맞으면 A 후보로 나와요'],
      ['③ 익절 (분할 익절일 때)', ['abcT1', 'abcT2', 'abcT3', 'impT1', 'impT2', 'impT3', 'triT1', 'triT2', 'triT3', 'edT1', 'edT2', 'edT3', 'tp1Pct', 'tp2Pct']],
      ['④ 손절·리스크', ['exitM', 'swK', 'swTrS', 'swM', 'swMax', 'slBuf', 'beOnTp1', 'trailTp2', 'minRR', 'minSlPct', 'coolPv', 'earlyPct', 'earlyAt', 'useTime', 'maxLoss', 'blockSame', 'dayTgtR', 'riskPct', 'maxLev'], '계좌 위험 기본값은 v4.0에서 5% → 1%: 승률이 38%라 연속 손절이 길게 나와요(22개 코인 기준 최대 16번). 같은 신호를 5%로 22개 코인에 돌리면 최대 낙폭 72%(새 코인 24개는 94%), 1%면 21%(34%)였대요. 코인을 많이 볼수록 같은 방향 포지션이 한꺼번에 열려서 낮춰야 해요. 원본 백테스트(6개 코인 4시간봉, 수수료 후, 2023~24 | 2025~26): 최대 보유 18봉 +0.10 | +0.11R, 30봉 +0.13 | +0.22R, 60봉 +0.14 | +0.32R, 120봉 +0.13 | +0.39R'],
      ['⑥ 확인 보조', ['htfTf', 'htfLen', 'hideAgst', 'minScore', 'showStats', 'feePct', 'useHRsi', 'rsiTf', 'rsiOB', 'rsiOS', 'trapHide', 'pocWarn'], '역추세 셋업(A·B·D)은 상위 봉 RSI가 최근 과매도(롱)·과매수(숏)에 닿았는지, 추세 셋업(E·C)은 50 위·아래인지 봐요'],
      ['⑦ 추세선 · 매물대 · 조정 유형', ['show02', 'showW4', 'showPOC', 'showAbc', 'vpLen', 'vpBins']], ['⑤ 표시', ['keepPos', 'showTable', 'tblFull', 'showWave'], '진입 표시(▲▼ 안의 E·A·B·C·D), ■ · ✕ · ⏱ · ⌁ · ⇄ · zz·Fr·Fb·Fc·Fx·Fn에 마우스를 올리면 설명이 보여요']], hide:['mini'] }, chips, chip };
DEFS.BWS.cat = '내 지표'; DEFS.BWS.desc = '파동 후보와 같은 셋업을 4시간봉 스윙용으로: 기본은 A(ABC 완료)만, 30일 추세 방향 + 주말 제외 필터(걸린 후보는 회색 ×), 넓은 손절(구조 × 1.5)과 +1R 이후 3 ATR 추적 손절, 최대 30봉 보유. 상위 봉 RSI 동조 점수, 거래량·매물대·평행채널 경고, 최근 조정 유형(지그재그·플랫) 분류, 30일 추세 스탠스 배경과 기본 포지션 크기까지';
/* v3.3에서 저장된 설정: v4.0 기본값(E·B·C·D 꺼짐, 계좌 위험 1%)으로 옮겨요. 계좌 위험을 5%가 아닌 값으로 직접 바꿨으면 그대로 둬요 */
DEFS.BWS.fixParams = (P, saved) => { if(!('useMom' in saved)){ P.useE = 0; P.useImp = 0; P.useTri = 0; P.useED = 0; if(saved.riskPct == null || +saved.riskPct === 5) P.riskPct = 1 } };
LC.IND.META.BWS = [DEFS.BWS.cat, DEFS.BWS.desc];
DEFS.BWJ.cat = '내 지표'; DEFS.BWJ.desc = '지그재그로 파동을 세어 ABC 완료(A), 5파 완료(B), 삼각수렴(C), 엔딩 다이애고널(D), 새 추세 첫 되돌림(E) 후보 자리를 TP1·2·3, 손절, 근거 체크리스트와 함께 표시. 자동 매매 신호가 아니라 후보 알림용';
LC.IND.META.BWJ = [DEFS.BWJ.cat, DEFS.BWJ.desc];
Object.assign(LC.IND.GUIDE, {
  BWJ:{ tf:'15분·1시간·4시간봉. 상위 추세 봉은 15분·1시간 차트면 4시간, 4시간 차트면 일봉으로 바꿔 쓰세요. 피벗이 확정되려면 좌우 5봉이 필요해서 신호는 그만큼 늦게 떠요.',
    col:[['#26a69a', '초록 = 롱 후보와 목표선'], ['#ef5350', '빨강 = 숏 후보와 목표선'], [HC, '굵은 남색 선 = 상위 차수 지그재그와 ①~⑤ · Ⓐ~Ⓒ'], [GY, '얇은 회색 점선 = 하위 차수 지그재그, 회색 실선 = 손절선'], [AQ, '하늘색·분홍 점선 = 0-2 추세선 (이탈하면 ⌁)'], [RD, '빨간 점선 4 = 4파 끝선 (4! = 1파 영역 침범, 이탈하면 ⇄)'], [YL, '노란 상자 = 매물대(POC)']],
    sig:'▲▼ 안의 글자가 셋업이에요. E = 새 추세 임펄스 뒤 첫 되돌림, A = ABC 조정 완료, B = 5파 완료 뒤 4파 끝 이탈, C = 삼각수렴 D 돌파, D = 엔딩 다이애고널 4파 끝 이탈. 마우스를 올리면 손익비, 손절폭, 권장 배율, 근거 체크리스트가 보여요. TP1에서 반익절(½)하고 손절을 본절로, TP2에서 손절을 TP1로 올려요. 원본에 "v2 신호를 그대로 따르면 2023-04~2026-12 BTCUSDT 백테스트에서 손실"이라고 적혀 있어서, 진입은 내부 파동을 직접 세어 정하라는 지표예요.',
    by:'직접 만든 파동 후보 v2.5 (영상 복기를 규칙으로 옮긴 것). v2.5: 최소 손절폭 0.6%, 손절 후 2피벗 쉬기, 상위 추세 반대 후보 숨김과 근거 1점 이상이 기본, 조기 반익절 옵션(기본 끔), 잔량 0% 미종료와 같은 봉 TP1·TP2 손절선 중복 수정. 진입 설명을 차트에 크게 쓰는 옵션은 빼고 마우스 오버 설명으로만 보여요. 피벗에서 같은 값이 나란히 있을 때의 처리는 원본과 다를 수 있어요' } });
Object.assign(LC.IND.GUIDE, { BWS:{ tf:'4시간봉 권장 (v4.0 필터도 4시간봉 기준으로 검증). 자동 프리셋이 켜져 있으면 차트 봉에 맞춰 피벗 봉 수, 최소 손절폭, 상위 추세 봉, RSI 봉을 바꿔요. 30일 추세는 일봉을 받아 계산해요.',
    col: LC.IND.GUIDE.BWJ.col.concat([['#26a69a', 'zz · Fr · Fb · Fc · Fx · Fn = 최근 조정 유형 (지그재그 · 레귤러 · B-페일 · C-페일 · 확장 · 러닝 플랫)'], [GY, '굵은 회색 계단선 = 추적 손절'], [GY, '회색 × = 검증된 필터(30일 추세 반대 · 주말 봉 등)에 걸려 진입하지 않은 후보, 마우스를 올리면 이유'], ['#26a69a', '초록 · 빨강 배경 = 30일 추세 스탠스 (주력 단계 5~14일이 가장 진함), 계단선 = 내일 스탠스를 정하는 기준가']]),
    sig:'v4.0 기본값은 A(ABC 완료) 후보만, 그것도 30일 추세와 같은 방향(어제 일봉 종가가 30일 전보다 높으면 롱만, 낮으면 숏만)이고 평일(UTC 토·일 제외)에 마감한 봉일 때만 진입해요. 큰 추세 방향의 조정 끝에서 들어가는 구조예요. 청산 기본값이 "스윙 추적"이라 손절을 구조 손절의 1.5배로 넓히고, 고정 익절 없이 +1R 이후 본절, 그다음 가장 유리한 종가에서 3 ATR 떨어진 곳으로 손절을 끌어올려요. TP1·2·3은 참고선이에요. 원본 메모: 수익의 131%가 상위 5% 거래에서 나와서, 큰 추세 몇 번을 놓치면 남는 게 없으니 고르지 말고 전부 받아야 하는 구조래요. v4.2에서 더해진 스탠스는 파동 타점과 별개로 30일 추세 방향에 맞춰 늘 들고 가는 기본 포지션이고, 상태표의 "기본 포지션"이 계좌 대비 크기와 오늘 할 일(진입 · 조정 · 그대로)을 알려 줘요. 원본 검증: 12개 코인 연 21.7% · 최대 낙폭 14.9%, 46개 코인 연 17.3% · 11.2% (2020~2026, 비용 차감). A 타점을 그 위에 더하면 샤프가 1.0(스탠스만) · 1.2(타점만)에서 1.5로 올랐대요.',
    by:'직접 만든 파동 스윙 v4.2 (영상 복기를 규칙으로 옮긴 것, v4.0에서 46개 코인 검증으로 필터 추가). 펀딩비 · 상대강도 순위 · 일봉 과열 · C/A 비율 · 체결 강도 · BTC 국면은 시험했지만 새 코인에서 확인되지 않아 넣지 않았대요. 원본의 W-X-Y 계산기(설정창에 시간·가격 직접 입력, 기본 꺼짐)는 빠졌어요. 피벗에서 같은 값이 나란히 있을 때의 처리는 원본과 다를 수 있어요' } });
if(LC.indPick){ LC.indPick.PRESETS.push({ name:'내 지표 · 파동 후보', desc:'1시간봉에서 켜세요. 파동 후보 자리와 근거 체크리스트.', builtin:true, inds:[{ key:'VOL' }, { key:'BWJ' }] });
  const TG = LC.indPick.TAGS; TG['내 지표'] = [...(TG['내 지표'] || []), 'BWJ']; TG['엘리엇'] = [...(TG['엘리엇'] || []), 'BWJ']; TG['엘리어트'] = [...(TG['엘리어트'] || []), 'BWJ']; TG['파동'] = [...(TG['파동'] || []), 'BWJ']; TG['삼각수렴'] = ['BWJ']; TG['타점'] = [...(TG['타점'] || []), 'BWJ'];
  LC.indPick.PRESETS.push({ name:'내 지표 · 파동 스윙', desc:'4시간봉에서 켜세요. A 후보 + 30일 추세 방향 + 주말 제외, 추적 손절 스윙.', builtin:true, inds:[{ key:'VOL' }, { key:'BWS' }] });
  ['내 지표', '엘리엇', '엘리어트', '파동', '스윙', '타점'].forEach(k => { TG[k] = [...(TG[k] || []), 'BWS'] }) }
})();
