/* 내 지표: 과매도 반등 올인원 v3 (OSB2). 업로드된 파인 스크립트(투매 반등판)를 규칙 그대로 옮긴 것.
   시장 투매 게이트(비트코인 24시간 수익률 · 4시간 마감 RSI) · 투매 반등 A/B(롱 전용) ·
   이평선 클러스터 · 볼린저 밴드 신호 · RSI 보라존 · 상위 프레임 과매도 배경 · 확정 시점 다이버전스 · 스토퍼 · 이중 과매도(롱 전용, 기본은 시장 투매 때만)
   · 라운드 피규어 · 자동 피보 · 손절 박스 · 대시보드 · 신호 성적표(다음 봉 시가 진입, N봉 뒤 종가 청산, 수수료 차감, 무작위 대비).
   빠진 것: 월봉 행과 나스닥 상대강도(이 사이트에서 받을 수 없는 자료). 신호는 매매 권유가 아니에요. */
(() => {
const { DEFS, rsiCalc } = LC.IND;
const X3 = LC.IND.ict3;
const GY = '#787b86', WH = '#e9ecf2', YL = '#FFD54F', PU = '#9C27B0', PK = '#E040FB', IN = '#311B92', GR = '#00C853', RD = '#FF5252', CY = '#00BCD4', OR = '#FF9800';
const SH = { kind:'shapes', key:'_sh', color:'#00E676', color2:'#FF5252', name:'롱 색 / 숏 색' };
const SEC = { '1m':60, '3m':180, '5m':300, '15m':900, '30m':1800, '1h':3600, '2h':7200, '4h':14400, '6h':21600, '8h':28800, '12h':43200, '1d':86400, '3d':259200, '1w':604800 };
const TFN = { '1h':'1시간', '4h':'4시간', '1d':'1일' };
const fin = x => x != null && isFinite(x);
const px = (x, v) => !fin(x) ? '-' : LC.fmtN ? LC.fmtN(x, v && v.prec != null ? v.prec : LC.autoPrec(x)) : String(x);
const nf = (x, d) => { if(!fin(x)) return '-'; const s = String(+(+x).toFixed(d)); return s === '-0' ? '0' : s };
const pct = (x, d) => !fin(x) ? '-' : (x >= 0 ? '+' : '') + nf(x, d) + '%';
const sma = (a, p) => { const o = new Array(a.length).fill(null); let s = 0, k = 0; for(let i = 0; i < a.length; i++){ const x = a[i]; if(x == null){ s = 0; k = 0; continue } s += x; k++; if(k > p){ s -= a[i - p]; k = p } if(k === p) o[i] = s / p } return o };
const atrOf = (B, p) => { const o = new Array(B.length).fill(null); let r = null, s = 0;
  for(let i = 0; i < B.length; i++){ const b = B[i], tr = i === 0 ? b.high - b.low : Math.max(b.high - b.low, Math.abs(b.high - B[i - 1].close), Math.abs(b.low - B[i - 1].close));
    if(r == null){ s += tr; if(i === p - 1){ r = s / p; o[i] = r } } else { r = (r * (p - 1) + tr) / p; o[i] = r } } return o };
/* ta.pivothigh/low(L, R) */
const pivH = (c, i, L, R) => { const m = i - R; if(m - L < 0) return null; const x = c[m].high; for(let k = m - L; k <= i; k++){ if(k === m) continue; if(k < m ? c[k].high > x : c[k].high >= x) return null } return x };
const pivL = (c, i, L, R) => { const m = i - R; if(m - L < 0) return null; const x = c[m].low; for(let k = m - L; k <= i; k++){ if(k === m) continue; if(k < m ? c[k].low < x : c[k].low <= x) return null } return x };
const SN = ['BB회귀 롱', 'BB회귀 숏', 'BB돌파 롱', 'BB이탈 숏', '스토퍼 롱', '저항 숏', '상승 다이버 롱', '하락 다이버 숏', '보라존 진입 롱 (전체)', '이중 과매도 진입 롱', '이중 과매도 확인 캔들 롱', '이중 과매도 RSI 회복 롱', '투매 반등 A 롱', '투매 반등 B 롱 (참고)'];
const SD = [1, -1, 1, -1, 1, -1, 1, -1, 1, 1, 1, 1, 1, 1], NS = SN.length;
/* 차트 봉이 마감될 때 이미 마감된 상위 봉 번호 (원본: 4시간봉이 마감되는 봉에서는 방금 마감된 봉, 아니면 직전에 마감된 봉) */
const closedIdx = (B, s, T, cSec) => { const o = new Int32Array(T.length); let j = 0; for(let i = 0; i < T.length; i++){ const te = T[i] + cSec; while(j < B.length && B[j].time + s <= te) j++; o[i] = j - 1 } return o };
const SIL = '#B2B5BE', FA = '#FF6D00', FB = 'rgba(141,110,99,.8)';

function osb(c, p, st, v){
  const n = c.length, R = Math.round, sig = new Array(n).fill(0);
  if(n < 60) return { x: [], _sh:{ panel:[['상태', '봉이 모자라요', GY]] }, _sig: sig };
  const confOnly = +p.confOnly !== 0, feePct = +p.fee, showDash = +p.dash !== 0, showSurge = +p.surge !== 0;
  const showMA = +p.ma !== 0, clPct = +p.clPct, showBB = +p.bb !== 0, bbLen = Math.max(5, R(+p.bbLen)), bbMult = +p.bbMult, showBBRev = +p.bbRev !== 0, showBBTr = +p.bbTr !== 0, bbTightN = Math.max(1, R(+p.bbTight));
  const rsiLen = Math.max(2, R(+p.rsiLen)), rsiWarn = +p.rsiWarn, rsiOS = +p.rsiOS, rsiDeep = +p.rsiDeep, showHtfOS = +p.htfOS !== 0, osTf = { 60:'1h', 240:'4h', 1440:'1d' }[R(+p.osTf)] || '4h', showDual = +p.dual !== 0;
  const showDiv = +p.div !== 0, dL = Math.max(2, R(+p.divL)), dR = Math.max(2, R(+p.divR)), divMax = Math.max(10, R(+p.divMax)), divAtPv = +p.divAtPv !== 0;
  const showFib = +p.fib !== 0, fibLen = Math.max(20, R(+p.fibLen)), showMid = +p.fibMid !== 0, showStop = +p.stopper !== 0, volMult = +p.volMult, showRound = +p.round !== 0, roundStep = +p.roundStep;
  const showRisk = +p.risk !== 0, stopStruct = +p.stopM === 1, structN = Math.max(1, R(+p.structN)), atrMult = +p.atrMult, riskBars = Math.max(1, R(+p.riskBars)), riskAmt = +p.riskAmt;
  const showStat = +p.stat !== 0, evalN = Math.max(1, R(+p.evalN));
  const showFlush = +p.flush !== 0, gateRet = +p.gateRet, gateRsi = +p.gateRsi, gateMinH = +p.gateMinH, coinRsiMax = +p.coinRsi, coinRet7 = +p.coinRet7, bodyAtr = +p.bodyAtr, showFlushB = +p.flushB !== 0, showGateBg = +p.gateBg !== 0,
    fStopAtr = +p.fStop, fTgtAtr = +p.fTgt, fMaxH = +p.fMaxH, dualGateOnly = +p.dualGate !== 0;
  const T = c.map(b => b.time), O = c.map(b => b.open), H = c.map(b => b.high), L = c.map(b => b.low), C = c.map(b => b.close), V = c.map(b => +b.volume || 0);
  const cSec = (v && SEC[v.tf]) || (n > 1 ? T[1] - T[0] : 900), last = n - 1, isConf = i => !confOnly || i < last;
  const atr = atrOf(c, 14), rsi = rsiCalc(C, rsiLen), rsiF = rsiLen === 14 ? rsi : rsiCalc(C, 14);
  /* 시장 투매 게이트 (v3): 비트코인 24시간 수익률(차트 분봉) 또는 비트코인 4시간 마감 RSI. 코인 조건: 4시간 마감 RSI · 7일(4시간봉 42개) 수익률 */
  const S4 = 14400, flushTfOk = cSec < S4, n24 = Math.max(1, R(86400 / cSec)), fBars = Math.max(1, R(fMaxH * 3600 / cSec)), H_ = LC.IND.ewHist, net = !!(v && v.sym && H_);
  const selfBtc = !!(v && v.market === 'futures' && v.sym === 'BTCUSDT'), BTF = net && !selfBtc && !v.btc && SEC[v.tf] === cSec ? H_('futures', 'BTCUSDT', v.tf, v, 1500, T[last]) : null, BT = selfBtc ? c : (v && v.btc) || BTF;   /* v.btc = 지난 성적을 셀 때 같이 넘겨주는 비트코인 봉 (석 달치) */
  const B4 = net ? H_('futures', 'BTCUSDT', '4h', v, 1000, Math.floor(T[last] / S4) * S4) : null, b4R = B4 ? rsiCalc(B4.map(b => b.close), 14) : null, b4I = B4 ? closedIdx(B4, S4, T, cSec) : null;
  const lastClosed = (I, B) => { if(!I || !B || !B.length) return; let j = I[last]; while(j >= 0 && B[j].time + S4 > T[last]) j--; I[last] = j };   /* 진행 중인 마지막 봉: 이미 마감된 4시간봉만 (원본의 실시간 봉과 같게) */
  lastClosed(b4I, B4);
  const bIdx = new Map(); if(BT) BT.forEach((b, k) => bIdx.set(b.time, k));
  const C4 = X3 && flushTfOk ? X3.htfBars(c, '4h', cSec, v, v && v.lite ? 499 : 1000) : null, CB = C4 ? C4.bars : [], c4R = CB.length ? rsiCalc(CB.map(b => b.close), 14) : null, c4I = CB.length ? closedIdx(CB, S4, T, cSec) : null; lastClosed(c4I, CB);
  const gWait = (net && (!B4 || (!BT && SEC[v.tf] === cSec))) || !!(C4 && C4.wait);
  const G = { raw: new Uint8Array(n), old: new Uint8Array(n), ageH: new Array(n).fill(null), ret: new Array(n).fill(null), r4: new Array(n).fill(null) }, CO = { r4: new Array(n).fill(null), ret7: new Array(n).fill(null), ok: new Uint8Array(n) };
  { let lastOn = null, start = null;
    for(let i = 0; i < n; i++){ const bj = bIdx.get(T[i]), ret = bj != null && bj - n24 >= 0 && BT[bj - n24].close > 0 ? (BT[bj].close / BT[bj - n24].close - 1) * 100 : null, j4 = b4I ? b4I[i] : -1, r4 = j4 >= 0 ? b4R[j4] : null;
      const on = (ret != null && ret <= gateRet) || (r4 != null && r4 <= gateRsi); G.ret[i] = ret; G.r4[i] = r4;
      if(on){ if(lastOn == null || T[i] - lastOn > 86400) start = T[i]; lastOn = T[i]; G.raw[i] = 1; G.ageH[i] = (T[i] - start) / 3600; if(G.ageH[i] >= gateMinH) G.old[i] = 1 }
      const jc = c4I ? c4I[i] : -1, cr = jc >= 0 ? c4R[jc] : null, ref = jc - 42 >= 0 ? CB[jc - 42].close : null, r7 = ref > 0 ? (C[i] / ref - 1) * 100 : null; CO.r4[i] = cr; CO.ret7[i] = r7;
      if(flushTfOk && cr != null && cr <= coinRsiMax && r7 != null && r7 <= coinRet7) CO.ok[i] = 1 } }
  /* 이평선 클러스터 */
  const s50 = sma(C, 50), s100 = sma(C, 100), s200 = sma(C, 200), maSp = new Array(n).fill(999), clu = new Array(n).fill(false);
  for(let i = 0; i < n; i++){ if(s200[i] == null) continue; const mx = Math.max(s50[i], s100[i], s200[i]), mn = Math.min(s50[i], s100[i], s200[i]); maSp[i] = mn > 0 ? (mx - mn) / mn * 100 : 999; clu[i] = maSp[i] <= clPct }
  /* 볼린저 밴드 */
  const bbM = sma(C, bbLen), bbU = new Array(n).fill(null), bbD = new Array(n).fill(null), bw = new Array(n).fill(null);
  for(let i = bbLen - 1; i < n; i++){ const m = bbM[i]; if(m == null) continue; let s = 0; for(let k = i - bbLen + 1; k <= i; k++) s += (C[k] - m) ** 2; const sd = Math.sqrt(s / bbLen); bbU[i] = m + bbMult * sd; bbD[i] = m - bbMult * sd; bw[i] = m ? (bbU[i] - bbD[i]) / m : null }
  const bwS = sma(bw, 50), volS = sma(V, 20);
  /* 상위 프레임 RSI (마감된 봉) */
  const useChart = cSec >= SEC[osTf]; let osR = new Array(n).fill(null), osRP = new Array(n).fill(null), osTick = new Array(n).fill(false), wait = false;
  if(useChart){ for(let i = 0; i < n; i++){ osR[i] = rsi[i]; osRP[i] = i > 0 ? rsi[i - 1] : null; osTick[i] = true } }
  else if(X3){ const HT = X3.htfBars(c, osTf, cSec, v, v && v.lite ? 499 : 1000); wait = HT.wait; const HB = HT.bars, hr = rsiCalc(HB.map(b => b.close), rsiLen), hI = X3.prevIdx(HB, SEC[osTf], c);
    for(let i = 0; i < n; i++){ const j = hI[i]; osR[i] = j >= 0 ? hr[j] : null; osRP[i] = j >= 1 ? hr[j - 1] : null; osTick[i] = i > 0 && hI[i] !== hI[i - 1] } }
  /* 원래 조건(표시와 무관) — 성적표용 */
  const RAW = Array.from({ length: NS }, () => new Uint8Array(n));
  const marks = [], texts = [], segs = [], lines = [], boxes = [], bgs = [], ev = {};
  let bgP = null, bgH = null, tightRun = 0, tightPrev = 0;
  let lastPhP = null, lastPhR = null, lastPhB = null, bearCnt = 0, lastPlP = null, lastPlR = null, lastPlB = null, bullCnt = 0;
  let lastLE20 = null, needConf = false, riskSig = null, flSig = null, bgG = null;
  for(let i = 0; i < n; i++){ const t = T[i], cf = isConf(i), o = O[i], h = H[i], l = L[i], cl = C[i], a = atr[i], r = rsi[i];
    /* BB */
    let rawRevL = false, rawRevS = false, rawTrL = false, rawTrS = false;
    if(i > 0 && bbU[i] != null && bbU[i - 1] != null){
      rawRevS = H[i - 1] > bbU[i - 1] && C[i - 1] > O[i - 1] && cl < o && cl < bbU[i];
      rawRevL = L[i - 1] < bbD[i - 1] && C[i - 1] < O[i - 1] && cl > o && cl > bbD[i];
      const okT = tightPrev >= bbTightN && a != null;
      rawTrL = okT && cl > bbU[i] && o <= bbU[i] && cl > o && cl - o > a * 0.8; rawTrS = okT && cl < bbD[i] && o >= bbD[i] && cl < o && o - cl > a * 0.8 }
    const tight = bw[i] != null && bwS[i] != null && bw[i] < bwS[i]; tightPrev = tightRun; tightRun = tight ? tightRun + 1 : 0;
    /* RSI 보라존 */
    const pz = r != null && r <= rsiOS, pzP = i > 0 && rsi[i - 1] != null && rsi[i - 1] <= rsiOS, dz = r != null && r <= rsiDeep, dzP = i > 0 && rsi[i - 1] != null && rsi[i - 1] <= rsiDeep;
    const zoneIn = pz && !pzP, deepIn = dz && !dzP;
    if(pz){ if(bgP && bgP.dz === dz && bgP.i === i - 1){ bgP.t2 = t; bgP.i = i } else { bgP = { t1: t, t2: t, full: true, col: PU, a: dz ? .22 : .14, dz, i }; bgs.push(bgP) } }
    /* 시장 투매 구간 배경 (초입 2시간은 옅게) */
    if(showGateBg && G.raw[i]){ const al = G.old[i] ? .12 : .07; if(bgG && bgG.i === i - 1 && bgG.a === al){ bgG.t2 = t; bgG.i = i } else { bgG = { t1: t, t2: t, full: true, col: '#B71C1C', a: al, i }; bgs.push(bgG) } }
    /* 상위 프레임 과매도 배경 */
    const oR = osR[i], oRP = osRP[i], ctxOk = !useChart && oR != null && oR <= rsiWarn;
    const os25 = osTick[i] && oR != null && oRP != null && oR <= rsiWarn && oRP > rsiWarn, os20 = osTick[i] && oR != null && oRP != null && oR <= rsiOS && oRP > rsiOS, os15 = osTick[i] && oR != null && oRP != null && oR <= rsiDeep && oRP > rsiDeep;
    if(showHtfOS && !useChart){ if(ctxOk){ const al = oR <= rsiOS ? .18 : .12; if(bgH && bgH.i === i - 1 && bgH.a === al){ bgH.t2 = t; bgH.i = i } else { bgH = { t1: t, t2: t, full: true, col: IN, a: al, i }; bgs.push(bgH) } }
      if(cf && (os25 || os20 || os15)) texts.push({ time: t, price: h, up: true, text: `${TFN[osTf]} RSI ${nf(oR, 1)}`, col: os15 ? '#7E57C2' : os20 ? '#9575CD' : '#B39DDB', tip: `${TFN[osTf]} 마감봉 RSI ${nf(oR, 1)}: ${os15 ? '심층 과매도' : os20 ? '보라존' : '과매도 배경 시작'}` }) }
    /* 다이버전스 (확정 시점) */
    let bearDiv = false, bullDiv = false;
    const ph = pivH(c, i, dL, dR), pl = pivL(c, i, dL, dR);
    if(ph != null){ const cb = i - dR, pr = rsi[cb];
      if(lastPhP != null && cb - lastPhB <= divMax){ if(ph > lastPhP && pr < lastPhR){ bearDiv = true; bearCnt++;
          if(showDiv && cf){ segs.push({ t1: T[lastPhB], t2: T[cb], p1: lastPhP, p2: ph, col: '#FF1744', a: .65, w: 1, dot: true }); const tx = bearCnt >= 2 ? `피로도 누적(${bearCnt}중 하락다이버)` : '하락 다이버';
            texts.push({ time: divAtPv ? T[cb] : t, price: divAtPv ? ph : h, up: true, text: bearCnt >= 2 ? `하락다이버 ${bearCnt}중` : '하락다이버', col: '#FF1744', tip: divAtPv ? tx : `${tx}\n확정 (고점은 ${dR}봉 전)` }) } }
        else bearCnt = 0 } else bearCnt = 0;
      lastPhP = ph; lastPhR = pr; lastPhB = cb }
    if(pl != null){ const cb = i - dR, pr = rsi[cb];
      if(lastPlP != null && cb - lastPlB <= divMax){ if(pl < lastPlP && pr > lastPlR){ bullDiv = true; bullCnt++;
          if(showDiv && cf){ segs.push({ t1: T[lastPlB], t2: T[cb], p1: lastPlP, p2: pl, col: GR, a: .65, w: 1, dot: true }); const tx = bullCnt >= 2 ? `매집 다이버(${bullCnt}중 상승다이버)` : '상승 다이버';
            texts.push({ time: divAtPv ? T[cb] : t, price: divAtPv ? pl : l, up: false, text: bullCnt >= 2 ? `상승다이버 ${bullCnt}중` : '상승다이버', col: GR, tip: divAtPv ? tx : `${tx}\n확정 (저점은 ${dR}봉 전)` }) } }
        else bullCnt = 0 } else bullCnt = 0;
      lastPlP = pl; lastPlR = pr; lastPlB = cb }
    /* 스토퍼 */
    const spike = volS[i] != null && V[i] > volS[i] * volMult, body = Math.abs(cl - o), uw = h - Math.max(o, cl), lw = Math.min(o, cl) - l;
    const bullEng = i > 0 && cl > o && C[i - 1] < O[i - 1] && cl >= O[i - 1] && o <= C[i - 1], bearEng = i > 0 && cl < o && C[i - 1] > O[i - 1] && cl <= O[i - 1] && o >= C[i - 1];
    const ham = lw > body * 2 && uw < body * 0.6 && cl >= o, star = uw > body * 2 && lw < body * 0.6 && cl <= o;
    const rawStL = spike && (bullEng || ham) && r != null && r < 45, rawStS = spike && (bearEng || star) && r != null && r > 55;
    /* 이중 과매도 (롱 전용) */
    if(zoneIn) needConf = true;
    const exitUp = r != null && i > 0 && rsi[i - 1] != null && r > rsiWarn && rsi[i - 1] <= rsiWarn && lastLE20 != null && i - lastLE20 <= 20;
    if(pz) lastLE20 = i;
    const nearZone = lastLE20 != null && i - lastLE20 <= 12, confUp = needConf && nearZone && !zoneIn && cl > o && i > 0 && cl > H[i - 1];
    if(confUp) needConf = false;
    const dZone = zoneIn && ctxOk, dConf = confUp && ctxOk, dStop = rawStL && nearZone && ctxOk, dExit = exitUp && ctxOk;
    /* 투매 반등 (v3, 롱 전용): 시장 투매 + 코인 조건 + 반등 캔들(양봉, 직전 고가 위 마감, 직전 봉 RSI 30 이하). A = 몸통 ATR 이상 + 투매가 정한 시간 이상 */
    const gate = !!G.raw[i], trig = i > 0 && cl > o && cl > H[i - 1] && rsiF[i - 1] != null && rsiF[i - 1] <= 30, strong = a != null && cl - o >= a * bodyAtr;
    const fRaw = gate && !!CO.ok[i] && trig, fA = fRaw && strong && !!G.old[i], fB = fRaw && !fA, ready = gate && !!CO.ok[i], readyP = i > 0 && !!G.raw[i - 1] && !!CO.ok[i - 1];
    [rawRevL, rawRevS, rawTrL, rawTrS, rawStL, rawStS, bullDiv, bearDiv, zoneIn, dZone, dConf, dExit, fA, fB].forEach((x, k) => { if(x) RAW[k][i] = 1 });
    /* 표시 */
    if(cf){ const dualOn = !dualGateOnly || gate, sDAny = showDual && dualOn && (dConf || dStop || dExit), sFA = fA && showFlush, sFB = fB && showFlush && showFlushB, flushSig = sFA || sFB;
      const fTip = () => `시장 투매 ${nf(G.ageH[i], 1)}시간째 (비트코인 24시간 ${pct(G.ret[i], 1)}${G.r4[i] != null ? ` · 4H RSI ${nf(G.r4[i], 1)}` : ''})\n이 코인: 4H RSI ${nf(CO.r4[i], 1)} · 7일 ${pct(CO.ret7[i], 0)}\n반등 캔들 몸통 ATR의 ${nf(a > 0 ? (cl - o) / a : null, 2)}배\n손절 ATR ${nf(fStopAtr, 1)}배 · 익절 ATR ${nf(fTgtAtr, 1)}배 · 최대 ${nf(fMaxH, 1)}시간`;
      if(sFA) texts.push({ time: t, price: l, up: false, off: 10, text: '투매 반등 A', col: WH, bg: FA, tip: `투매 반등 A (롱): 시장 투매 + 깊이 빠진 코인 + 강한 반등 캔들\n${fTip()}\n원본 검증(거래대금 상위 120종목, 15분봉): 2021~2025년 11월 573회 평균 +0.98R 승률 73%, 그 뒤 1년 53회 평균 +1.11R(다만 하루에 몰리고 11일 중 8일은 손실). 거래대금이 큰 코인에서만 쓰세요` });
      if(sFB) texts.push({ time: t, price: l, up: false, off: 10, text: 'B', col: WH, bg: FB, tip: `투매 반등 B (참고): ${!G.old[i] ? `투매 초입(${nf(gateMinH, 1)}시간 전)` : ''}${!G.old[i] && !strong ? ' · ' : ''}${!strong ? `약한 반등 캔들(몸통 ATR ${nf(bodyAtr, 1)}배 미만)` : ''}\n${fTip()}\nB는 원본에서 규칙을 만든 뒤 확인한 구간과 2020년에서 손실이었어요` });
      if(showBBRev && rawRevL) marks.push({ time: t, price: l, d: 1, text: 'BB회귀', tip: 'BB 평균회귀 롱: 하단 밖 음봉 다음 안쪽으로 복귀한 양봉' });
      if(showBBRev && rawRevS) marks.push({ time: t, price: h, d: -1, text: 'BB회귀', tip: 'BB 평균회귀 숏: 상단 밖 양봉 다음 안쪽으로 복귀한 음봉' });
      if(showBBTr && rawTrL) marks.push({ time: t, price: l, d: 1, text: '돌파', tip: `밴드 응축 ${bbTightN}봉 이상 뒤 몸통으로 상단 돌파 (원본 검증에서 무작위보다 나았던 적 없음)` });
      if(showBBTr && rawTrS) marks.push({ time: t, price: h, d: -1, text: '이탈', tip: `밴드 응축 ${bbTightN}봉 이상 뒤 몸통으로 하단 이탈 (원본 검증에서 무작위보다 나았던 적 없음)` });
      if(showStop && rawStL) marks.push({ time: t, price: l, d: 1, text: '스토퍼', tip: '스토퍼 롱: 거래량 급증 + 상승 장악형·망치형, RSI 45 미만' });
      if(showStop && rawStS) marks.push({ time: t, price: h, d: -1, text: '저항', tip: '저항 숏: 거래량 급증 + 하락 장악형·유성형, RSI 55 초과' });
      const sDZone = showDual && dualOn && dZone;
      if(zoneIn && !deepIn && !sDZone) texts.push({ time: t, price: l, up: false, text: '보라존', col: PU, tip: `RSI ${nf(r, 1)}: 보라존(${rsiOS} 이하) 진입. 상위 프레임 과매도 배경이 없으면 원본 검증에서 평균 0 근처` });
      if(deepIn && !sDZone) texts.push({ time: t, price: l, up: false, text: '심층 과매도', col: '#6A1B9A', tip: `RSI ${nf(r, 1)}: 심층 과매도(${rsiDeep} 이하) 진입` });
      if(sDZone) marks.push({ time: t, price: l, d: 1, text: '이중 과매도', tip: `${TFN[osTf]} 마감 RSI ${nf(oR, 1)} (${rsiWarn} 이하)인 상태에서 차트 RSI가 보라존 진입` });
      if(showDual && dualOn && !flushSig){ if(dConf) marks.push({ time: t, price: l, d: 1, text: '반등 확인', tip: '이중 과매도 뒤 첫 확인 캔들: 양봉이면서 종가가 직전 봉 고가 위. 원본 7년 검증: 시장 투매 때만 효과가 있었고, 평온한 때는 해마다 손실' });
        else if(dStop) marks.push({ time: t, price: l, d: 1, text: '이중 스토퍼', tip: '이중 과매도 중 스토퍼 롱' });
        else if(dExit) marks.push({ time: t, price: l, d: 1, text: 'RSI 회복', tip: `이중 과매도 중 RSI가 ${rsiWarn} 위로 복귀` }) }
      if(showDual && !dualOn && (dConf || dStop || dExit)) texts.push({ time: t, price: l, up: false, text: '●', sz: 8, col: '#9E9E9E', tip: '이중 과매도 신호 (시장 평온 · 참고만): 시장 투매가 아닐 때의 이중 과매도 신호는 원본 7년 검증에서 해마다 손실(2021~2025년 평균 -0.27%)이라 신호로 치지 않아요' });
      const longSig = (showBBRev && rawRevL) || (showBBTr && rawTrL) || (showStop && rawStL) || (showDiv && bullDiv) || sDAny || flushSig, shortSig = (showBBRev && rawRevS) || (showBBTr && rawTrS) || (showStop && rawStS) || (showDiv && bearDiv);
      /* 투매 반등 신호는 같은 봉에 다른 신호가 겹쳐도 항상 박스를 그리고, 전용 손절·익절·시간을 써요 */
      if(flushSig || longSig !== shortSig){ const isL = flushSig || longSig, onlyDiv = isL ? (showDiv && bullDiv && !((showBBRev && rawRevL) || (showBBTr && rawTrL) || (showStop && rawStL) || sDAny || flushSig)) : (showDiv && bearDiv && !((showBBRev && rawRevS) || (showBBTr && rawTrS) || (showStop && rawStS)));
        riskSig = { i, isL, onlyDiv, dual: isL && sDAny, isF: flushSig, fA: sFA }; if(flushSig) flSig = { i, A: sFA }; sig[i] = isL ? 1 : -1;
        ev[i] = { up: isL, msg: `과매도 반등 v3 ${v && v.sym ? v.sym : ''} ${sFA ? '투매 반등 A (시장 투매 + 깊은 낙폭 + 강한 반등 캔들)' : sFB ? '투매 반등 B (약한 캔들이거나 투매 초입)' : sDAny ? '이중 과매도 반등 신호' : isL ? '롱 신호' : '숏 신호'} 종가 ${px(cl, v)}` } }
      /* 시장 투매 게이트가 켜짐 · 이 코인이 투매 반등 조건을 채움 (알림) */
      const gOnNow = gate && !(i > 0 && G.raw[i - 1]), rdNow = ready && !readyP && showFlush;
      if(gOnNow || rdNow){ const m = [gOnNow ? `시장 투매 게이트 켜짐 (비트코인 24시간 ${pct(G.ret[i], 1)}${G.r4[i] != null ? ` · 4H RSI ${nf(G.r4[i], 1)}` : ''})` : '', rdNow ? `${v && v.sym ? v.sym + ' ' : ''}투매 반등 대기: 시장 투매 중이고 이 코인이 조건을 충족 (4H RSI ${nf(CO.r4[i], 1)} · 7일 ${pct(CO.ret7[i], 0)})` : ''].filter(Boolean).join(' / ');
        ev[i] = ev[i] ? { up: ev[i].up, msg: ev[i].msg + ' / ' + m } : { up: true, msg: `과매도 반등 v3 ${m}` } } }
  }
  /* 손절 박스: 가장 최근 신호 하나 */
  const tAt = k => k <= last ? T[k] : T[last] + (k - last) * cSec;
  let riskTxt = '', riskLv = null;
  if(showRisk && riskSig){ const i = riskSig.i, ent = C[i], a = atr[i] || 0, isL = riskSig.isL, isF = riskSig.isF, nb = riskSig.onlyDiv ? dR + 1 : structN;
    let lo = Infinity, hi = -Infinity; for(let k = Math.max(0, i - nb + 1); k <= i; k++){ lo = Math.min(lo, L[k]); hi = Math.max(hi, H[k]) }
    const stop = isF ? ent - a * fStopAtr : stopStruct ? (isL ? lo - a * 0.1 : hi + a * 0.1) : (isL ? ent - a * atrMult : ent + a * atrMult), rk = Math.abs(ent - stop);
    if(rk > 0){ const tgtK = isF && fStopAtr > 0 ? fTgtAtr / fStopAtr : 1, rbN = Math.min(isF ? fBars : riskBars, 490), t1 = isL ? ent + rk : ent - rk, t2 = isL ? ent + 2 * rk : ent - 2 * rk, tT = isF ? ent + rk * tgtK : t1, tX = isF ? t1 : t2,
        sp = rk / ent * 100, need = (sp + feePct) / ((1 + tgtK) * sp) * 100; riskLv = { ent, stp: stop, tgt: tT };
      riskTxt = (isF ? `투매 반등 ${riskSig.fA ? 'A' : 'B (참고)'} · 롱 · 손절 ${px(stop, v)} (-${nf(sp, 2)}%)\n익절 ${px(tT, v)} (+${nf(sp * tgtK, 2)}%, 손절 폭의 ${nf(tgtK, 1)}배) · 점선은 1R\n필요 승률 ${nf(need, 1)}% (수수료 포함)\n최대 보유 ${nf(fMaxH, 1)}시간 (박스 오른쪽 끝)`
        : `${riskSig.dual ? '이중 과매도 반등 · ' : ''}${isL ? '롱' : '숏'} 기준 · 손절 ${px(stop, v)} (-${nf(sp, 2)}%)\n1R ${px(t1, v)} · 2R ${px(t2, v)}\n1R 익절 기준 필요 승률 ${nf(need, 1)}% (수수료 포함)\n제한 시간 ${riskBars}봉 (박스 오른쪽 끝)`) +
        (riskAmt > 0 ? `\n물량 약 ${nf(riskAmt / ((sp + feePct) / 100), 0)} USDT (손실 한도 ${nf(riskAmt, 2)})` : '') + (sp < feePct * 3 ? '\n주의: 손절 폭이 수수료의 3배 미만' : '');
      boxes.push({ t1: T[i], t2: tAt(i + rbN), hi: Math.max(ent, stop), lo: Math.min(ent, stop), col: RD, a: .15, border: true, label: '손절' });
      boxes.push({ t1: T[i], t2: tAt(i + rbN), hi: Math.max(ent, tT), lo: Math.min(ent, tT), col: '#00E676', a: .12, border: true, label: isF ? `익절 (ATR ${nf(fTgtAtr, 1)}배)` : '1R' });
      lines.push({ t1: T[i], t2: tAt(i + rbN), p: tX, col: '#00E676', a: .7, w: 1, dash: true, label: (isF ? '1R ' : '2R ') + px(tX, v) });
      texts.push({ time: T[i], price: stop, up: !isL, text: 'ⓘ', col: WH, tip: riskTxt }) } }
  /* 라운드 피규어 · 자동 피보 (마지막 봉 기준 참고선) */
  if(showRound && C[last] > 0){ const stp = roundStep > 0 ? roundStep : Math.pow(10, Math.floor(Math.log10(C[last]))) / 2, nr = Math.round(C[last] / stp) * stp;
    [[nr, .55, 'RF ' + px(nr, v)], [nr + stp, .35, null], [nr - stp, .35, null]].forEach(([q, al, lb]) => lines.push({ t1: T[Math.max(0, last - 60)], t2: tAt(last + 10), p: q, col: '#9E9E9E', a: al, w: 1, dot: true, label: lb })) }
  if(showFib && n > fibLen){ let hiI = last, loI = last; for(let k = last - fibLen + 1; k <= last; k++){ if(H[k] >= H[hiI]) hiI = H[k] > H[hiI] || k > hiI ? k : hiI; if(L[k] <= L[loI]) loI = L[k] < L[loI] || k > loI ? k : loI }
    const swH = H[hiI], swL = L[loI], up = loI < hiI, fp = r0 => up ? swH - (swH - swL) * r0 : swL + (swH - swL) * r0;
    [[0.236, '0.236 (1차익절)', '#78909C', 1], [0.309, '0.309 (선제익절)', YL, 1], [0.382, '0.382 (주요반등)', '#4CAF50', 1], [0.5, '0.500', '#9E9E9E', 1], [0.618, '0.618 (기본되돌림)', OR, 2], [0.786, '0.786 (사이클최종)', '#E91E63', 2]].forEach(([r0, nm, col, w]) => {
      if(r0 === 0.309 && !showMid) return; const q = fp(r0); lines.push({ t1: T[Math.max(0, last - fibLen)], t2: tAt(last + 12), p: q, col, a: .8, w, dash: r0 === 0.309, label: `${nm} : ${px(q, v)}` }) }) }
  /* 성적표: 신호 다음 봉 시가 진입, N봉 뒤 종가 청산 */
  const stN = new Array(NS).fill(0), stSum = new Array(NS).fill(0), stSq = new Array(NS).fill(0), stWin = new Array(NS).fill(0); let baseN = 0, baseSum = 0;
  for(let i = evalN + 1; i < n; i++){ if(!isConf(i)) continue; const e = O[i - evalN + 1]; if(!(e > 0)) continue; const fwd = (C[i] / e - 1) * 100; baseN++; baseSum += fwd; const j = i - evalN;
    for(let k = 0; k < NS; k++) if(RAW[k][j]){ const rt = fwd * SD[k] - feePct; stN[k]++; stSum[k] += rt; stSq[k] += rt * rt; if(rt > 0) stWin[k]++ } }
  /* 대시보드 */
  const panel = [];
  const mtf = (tf, lim) => { if(!X3) return null; const r0 = X3.htfBars(c, tf, cSec, v, lim); if(r0.wait) wait = true; const B = r0.bars; if(!B || B.length < 2) return null;
    let s0 = 0; for(const b of B){ const d = b.close >= b.open ? 1 : -1; s0 = d === 1 ? (s0 > 0 ? s0 + 1 : 1) : (s0 < 0 ? s0 - 1 : -1) } const rr = rsiCalc(B.map(b => b.close), 14); const lb = B[B.length - 1]; return { d: lb.close >= lb.open ? 1 : -1, s: s0, r: rr[rr.length - 1] } };
  const dTx = m => m ? `${m.d > 0 ? '양봉' : '음봉'} (${Math.abs(m.s)}연속) · RSI ${nf(m.r, 1)}` : '받는 중…';
  if(showDash){
    const W = mtf('1w', 300), D = mtf('1d', 500), H4 = mtf('4h', 500);
    if(W) panel.push(['주봉', dTx(W) + ' · ' + (W.s <= -9 ? '9연음봉(역대급바닥)' : W.s <= -5 ? '5연음봉(반등임박)' : W.d > 0 ? '상승우위' : '하락우위'), W.s <= -9 ? PK : W.s <= -5 ? YL : W.d > 0 ? 'u' : 'd']);
    if(D) panel.push(['일봉', dTx(D) + ' · ' + (D.r <= 20 ? '보라존(극단과매도)' : D.r <= 30 ? '과매도' : D.r >= 70 ? '과매수' : clu[last] ? '이평밀집' : '중립'), D.r <= 20 ? PK : clu[last] ? YL : D.d > 0 ? 'u' : 'd']);
    if(H4) panel.push(['4시간', dTx(H4) + ' · ' + (H4.r <= 20 ? '보라존' : H4.r <= 30 ? '과매도' : H4.r >= 70 ? '과매수' : '대응구간'), H4.r <= 20 ? PK : H4.d > 0 ? 'u' : 'd']);
    panel.push(['이평 클러스터', s200[last] == null ? '200봉 이상 필요' : clu[last] ? `밀집됨 (${nf(maSp[last], 2)}%)` : `이격 (${nf(maSp[last], 1)}%)`, clu[last] ? YL : WH]);
    panel.push(['다이버 피로도', bearCnt > 0 ? `하락 ${bearCnt}중` : bullCnt > 0 ? `상승 ${bullCnt}중` : '없음', bearCnt >= 2 ? 'd' : bullCnt >= 2 ? 'u' : WH]);
    const oS = useChart ? (confOnly ? rsi[last - 1] : rsi[last]) : osR[last];
    panel.push([`과매도 배경 (${TFN[osTf]} 마감봉)`, wait && oS == null ? '받는 중…' : oS == null ? '데이터 없음' : `RSI ${nf(oS, 1)} · ` + (oS <= rsiDeep ? `심층 과매도 (${rsiDeep} 이하)` : oS <= rsiOS ? `보라존 (${rsiOS} 이하)` : oS <= rsiWarn ? `과매도 배경 켜짐 (${rsiWarn} 이하)` : '배경 꺼짐') + (useChart ? ' · 차트 봉이 감시 봉보다 커서 이중 과매도 꺼짐' : ''), oS == null ? GY : oS <= rsiOS ? PK : oS <= rsiWarn ? YL : WH]);
    { const gOn = !!G.raw[last], gOld = !!G.old[last], ret = G.ret[last], r4 = G.r4[last];
      const g1 = (ret == null ? '24시간 -' : `24시간 ${pct(ret, 1)}`) + (r4 == null ? '' : ` · 4H RSI ${nf(r4, 1)}`), g2 = gOn ? `켜짐 · ${nf(G.ageH[last], 1)}시간째${gOld ? '' : ' (초입 주의)'}` : '꺼짐 (투매 반등 신호 없음)';
      panel.push(['시장 투매 (비트코인)', ret == null && r4 == null && net ? (gWait ? '받는 중…' : '비트코인 봉을 받지 못했어요 (판단 못 함)') : `${g1} · ${g2}`, gOn ? (gOld ? FA : YL) : SIL]);
      const cr = CO.r4[last], c7 = CO.ret7[last], cOk = !!CO.ok[last], c1 = (cr == null ? '4H RSI -' : `4H RSI ${nf(cr, 1)}`) + (c7 == null ? '' : ` · 7일 ${pct(c7, 0)}`);
      const c2 = !flushTfOk ? '4시간보다 작은 분봉에서만 (검증은 15분봉)' : cr == null || c7 == null ? (C4 && C4.wait ? '받는 중…' : '데이터 부족') : cOk ? (gOn ? '충족 · 강한 반등 캔들 대기' : '충족 · 시장 투매는 아님') : cr > coinRsiMax ? `미충족 (4H RSI ${nf(coinRsiMax, 0)} 초과)` : `미충족 (7일 낙폭 ${nf(coinRet7, 0)}% 미달)`;
      panel.push(['투매 반등 조건 (이 코인)', `${c1} · ${c2}`, cOk && gOn ? FA : cOk ? YL : SIL]) }
    if(showSurge){ const H1 = X3 ? X3.htfBars(c, '1h', cSec, v, 400).bars : []; let sg = '데이터 부족', sgc = WH;
      if(H1 && H1.length > 200){ const m = H1.length - 1, chg = (H1[m].close / H1[m - 24].close - 1) * 100; let v24 = 0, v8 = 0; for(let k = 0; k < 192; k++){ const x = +H1[m - k].volume || 0; v8 += x; if(k < 24) v24 += x } const base = (v8 - v24) / 7, mul = base > 0 ? v24 / base : null, sur = Math.abs(chg) >= 5 && mul != null && mul >= 3;
        sg = `24시간 ${pct(chg, 1)}${mul == null ? '' : ` · 거래량 ${nf(mul, 1)}배`}${sur ? ' · 급등 상태' : ''}`; sgc = sur ? YL : WH }
      panel.push(['급등 상태', sg, sgc]);
      const ap = C[last] > 0 && atr[last] != null ? atr[last] / C[last] * 100 : null; panel.push(['변동폭 대 수수료', ap == null ? '데이터 부족' : `봉당 변동폭(ATR) ${nf(ap, 2)}%${feePct > 0 ? ` · 수수료의 ${nf(ap / feePct, 1)}배` : ''}`, WH]) }
    if(riskTxt) panel.push(['최근 신호 손절', riskTxt.split('\n')[0], GY]) }
  if(showStat && !+p.mini){ const bm = baseN > 0 ? baseSum / baseN : 0;
    panel.push([`신호 성적표 (${evalN}봉 뒤 청산, 수수료 ${nf(feePct, 2)}% 차감)`, `비교 봉 ${baseN}개 · 횟수 · 평균 · 승률 · 무작위 대비 · 판정`, GY]);
    for(let k = 0; k < NS; k++){ const cnt = stN[k]; if(cnt === 0){ panel.push(['└ ' + SN[k], '0회', GY]); continue }
      const avg = stSum[k] / cnt, win = stWin[k] / cnt * 100, exc = avg - (bm * SD[k] - feePct), vr = Math.max(stSq[k] / cnt - avg * avg, 0), se = cnt > 1 ? Math.sqrt(vr / (cnt - 1)) : 0, tv = se > 0 ? exc / se : 0;
      const vd = cnt < 30 ? '표본 부족' : tv >= 2 && avg > 0 ? '우위 가능성' : tv >= 2 ? '수수료에 막힘' : tv <= -2 ? '역효과' : '차이 없음';
      panel.push(['└ ' + SN[k], `${cnt}회 · ${pct(avg, 2)} · ${nf(win, 0)}% · ${pct(exc, 2)} · ${vd}`, cnt < 30 ? GY : tv >= 2 && avg > 0 ? 'u' : tv <= -2 ? 'd' : tv >= 2 ? YL : WH]) }
    panel.push(['주의', '30회 미만은 판단 보류. 한 차트의 결과는 우연일 수 있으니 여러 종목에서 같은 결과가 나오는지 확인하세요. 투매 반등은 한 차트에서 몇 번 나오지 않으니 설명(?)의 원본 검증 수치를 참고하세요', GY]) }
  /* 선 · 띠 */
  const paths = [], ribs = [];
  if(showMA){ paths.push({ v: s50, col: '#2962FF', a: .8, w: 1 }, { v: s100, col: '#FF6D00', a: .8, w: 2 }, { v: s200, col: '#E91E63', a: .85, w: 2 }); ribs.push({ a: s50, b: s200, k: clu.map(x => x ? 0 : -1), cols: [[YL, .18]] }) }
  if(showBB){ paths.push({ v: bbM, col: OR, a: .6, kind: 'dot', r: 1 }, { v: bbU, col: CY, a: .55, w: 1 }, { v: bbD, col: CY, a: .55, w: 1 }); ribs.push({ a: bbU, b: bbD, k: bbU.map(x => x == null ? -1 : 0), cols: [[CY, .06]] }) }
  const xe = ev[last - 1], fk = flSig ? fStopAtr * (atr[flSig.i] || 0) : 0; let gAgo = null; for(let i = last; i >= 0 && gAgo == null; i--) if(G.raw[i]) gAgo = last - i;
  return { x: [], _sh:{ boxes: bgs.slice(-150).concat(boxes), lines, segs: segs.slice(-150), marks: marks.slice(-300), texts: texts.slice(-300), panel, pl: { t: T, ribs, paths } }, _sig: sig, _ev: xe ? { t: T[last - 1], ...xe } : null,
    /* 투매 반등(A · B)을 신호 봉 종가에 사서 손절 · 익절 · 최대 보유 시간으로 정리했다고 친 결과 (같은 봉에 둘 다 닿으면 손절) */
    _hist: () => { const o = []; for(let i = 1; i < last - 1; i++){ const A = RAW[12][i]; if(!(A || RAW[13][i]) || !(atr[i] > 0)) continue; const e = C[i], rk = fStopAtr * atr[i], s = e - rk, tp = e + fTgtAtr * atr[i];
        for(let j = i + 1; j < last; j++){ const g = L[j] <= s ? (Math.min(O[j], s) - e) / rk : H[j] >= tp ? (tp - e) / rk : j - i >= fBars ? (C[j] - e) / rk : null; if(g != null){ o.push({ t0: T[i], t: T[j], d: 1, e, rk, g, tp, nm: A ? 'A' : 'B' }); break } } } return o },
    _open: () => { const o = []; for(let i = Math.max(1, last - fBars - 1); i < last; i++){ const A = RAW[12][i]; if(!(A || RAW[13][i]) || !(atr[i] > 0)) continue; const e = C[i], rk = fStopAtr * atr[i], tp = e + fTgtAtr * atr[i]; let on = true;
        for(let j = i + 1; j < last && on; j++) on = !(L[j] <= e - rk || H[j] >= tp || j - i >= fBars); if(on) o.push({ t0: T[i], d: 1, e, rk, sl: e - rk, tp, f: 1, ns: null, st: 0, rem: 1, got: 0, end: T[i] + (fBars + 1) * cSec, nm: A ? 'A' : 'B' }) } return o },
    _st: { osRsi: osR[last], ctx: !useChart && osR[last] != null && osR[last] <= rsiWarn, cluster: clu[last], bearCnt, bullCnt, stN, stSum, stWin, baseN, risk: riskSig ? { i: riskSig.i, isL: riskSig.isL, isF: !!riskSig.isF, fA: !!riskSig.fA, lv: riskLv } : null,
      fl: flSig ? { i: flSig.i, A: flSig.A, e: C[flSig.i], s: C[flSig.i] - fk, t: C[flSig.i] + fTgtAtr * (atr[flSig.i] || 0) } : null,   /* 마지막 투매 반등 신호와 그 손절 · 익절 */
      gate: { ago: gAgo, on: !!G.raw[last], old: !!G.old[last], ageH: G.ageH[last], ret: G.ret[last], r4: G.r4[last] }, coin: { r4: CO.r4[last], ret7: CO.ret7[last], ok: !!CO.ok[last] }, nGate: G.raw.reduce((x, y) => x + y, 0) } };
}

const evAlert = r => r && r._ev ? { t: r._ev.t, up: r._ev.up, msg: r._ev.msg } : null;
const chips = (ind) => [{ k:'more', label:'과거 더 보기', tip:'과거 봉을 더 불러와 성적표를 더 길게 봐요' }, { k:'mini', label: +ind.params.mini ? '성적표 펴기' : '성적표 접기', tip:'신호 성적표를 숨기거나 다시 보여요' }];
const chip = async (k, ind, v) => { if(k === 'mini'){ ind.params.mini = +ind.params.mini ? 0 : 1; v.computeInd(ind, true); v.renderLegendInds(); v.app.save(); return }
  if(k === 'more'){ if(v._moreBusy) return; v._moreBusy = true; LC.toast && LC.toast('과거 봉을 더 불러오는 중이에요…', '', 2500); try{ for(let i = 0; i < 2 && !v.noMore; i++) await v.loadMore() }catch(e){} v._moreBusy = false; v.chart.timeScale().scrollToRealTime(); LC.toast && LC.toast(`지금 ${v.candles.length.toLocaleString('en-US')}봉으로 다시 계산했어요`, '', 3000) } };
const P = { confOnly:1, fee:0.10, dash:1, surge:1,
  flush:1, gateRet:-7, gateRsi:25, gateMinH:2, coinRsi:30, coinRet7:-30, bodyAtr:1, flushB:1, gateBg:1, fStop:2, fTgt:4, fMaxH:24, dualGate:1,
  ma:1, clPct:2.5, bb:1, bbLen:20, bbMult:2, bbRev:1, bbTr:0, bbTight:3,
  rsiLen:14, rsiWarn:25, rsiOS:20, rsiDeep:15, htfOS:1, osTf:240, dual:1, div:1, divL:5, divR:5, divMax:80, divAtPv:0,
  fib:1, fibLen:120, fibMid:1, stopper:1, volMult:1.8, round:1, roundStep:0,
  risk:1, stopM:0, structN:1, atrMult:2, riskBars:24, riskAmt:10,
  stat:1, evalN:12, mini:0 };
const LB = { confOnly:'봉 마감 후에만 신호 표시 (깜빡임 방지)', fee:'왕복 수수료 (%)', dash:'대시보드 (주봉·일봉·4시간 캔들 연속, RSI, 과매도 감시)', surge:'급등 상태 · 변동폭 대 수수료 표시',
  flush:'투매 반등 신호 표시 (롱 전용)', gateRet:'시장 투매: 비트코인 24시간 수익률 (% 이하)', gateRsi:'시장 투매: 비트코인 4시간 RSI (이하)', gateMinH:'A 등급에 필요한 투매 지속 시간 (시간)',
  coinRsi:'코인 조건: 4시간 RSI (이하)', coinRet7:'코인 조건: 7일 수익률 (% 이하)', bodyAtr:'A 등급 반등 캔들: 몸통 (ATR의 몇 배 이상)', flushB:'B 등급(참고) 표시', gateBg:'시장 투매 구간 배경 표시',
  fStop:'투매 반등 손절 (ATR 배수)', fTgt:'투매 반등 익절 (ATR 배수)', fMaxH:'투매 반등 최대 보유 (시간)', dualGate:'이중 과매도 신호는 시장 투매 때만 표시',
  ma:'50 / 100 / 200 SMA와 밀집 구간', clPct:'이평선 밀집(매물대) 허용 폭 (%)', bb:'볼린저 밴드 표시', bbLen:'볼린저 밴드 기간', bbMult:'볼린저 밴드 승수 (표준편차)', bbRev:'볼린저 평균회귀 신호', bbTr:'볼린저 밴드돌파 신호 (원본 검증에서 무작위보다 나았던 적 없음)', bbTight:'돌파 전 밴드 응축 최소 봉 수',
  rsiLen:'RSI 기간', rsiWarn:'주의 단계 · 과매도 배경 기준', rsiOS:'보라존 (극단 과매도) 기준', rsiDeep:'심층 과매도 기준', htfOS:'상위 프레임 과매도 배경 (마감된 봉 기준)', osTf:'과매도 감시 프레임', dual:'이중 과매도 신호 (롱 전용)',
  div:'RSI 다이버전스(피로도 누적)', divL:'다이버전스 피벗 좌측 봉', divR:'다이버전스 피벗 우측 봉', divMax:'피벗 사이 최대 간격 (봉)', divAtPv:'다이버전스 표시를 피벗 자리에 (끄면 확정된 봉에)',
  fib:'자동 피보나치 되돌림 (참고선)', fibLen:'스윙 고점/저점 탐색 봉 수', fibMid:'0.309 선제 익절 선', stopper:'거래량 급증 반전 캔들(스토퍼)', volMult:'거래량 급증 배수 (20평균 대비)', round:'라운드 피규어 (자릿수 저항·지지)', roundStep:'라운드 피규어 간격 (0 = 가격대에 맞춰 자동)',
  risk:'손절 박스 (가장 최근 신호의 손절·1R·2R·제한 시간)', stopM:'손절 기준', structN:'구조 손절에 쓸 최근 봉 수', atrMult:'ATR 손절 배수', riskBars:'제한 시간 (봉 수)', riskAmt:'1회 손실 한도 (USDT, 0이면 물량 표시 안 함)',
  stat:'신호 성적표 (이 차트에서의 실제 성적)', evalN:'청산 시점 (진입 후 N봉 뒤)' };
DEFS.OSB2 = { label:'과매도 반등 올인원 v3 (투매 반등)', overlay:true, params: P, labels: LB, colors:['rgba(0,0,0,0)'], series:[{ key:'x', type:'line', name:'' }], fill: SH, title:() => '과매도 반등', calc: osb, alert: evAlert, minAll: 0,
  ui:{ bool:['confOnly', 'dash', 'surge', 'flush', 'flushB', 'gateBg', 'dualGate', 'ma', 'bb', 'bbRev', 'bbTr', 'htfOS', 'dual', 'div', 'divAtPv', 'fib', 'fibMid', 'stopper', 'round', 'risk', 'stat'],
    sel:{ osTf:[[60, '1시간'], [240, '4시간'], [1440, '일봉']], stopM:[[0, 'ATR'], [1, '구조']] },
    groups:[['0. 신호 확정 · 수수료 · 대시보드', ['confOnly', 'fee', 'dash', 'surge']],
      ['0-1. 시장 투매 게이트 · 투매 반등 신호 (v3, 롱 전용)', ['flush', 'gateRet', 'gateRsi', 'gateMinH', 'coinRsi', 'coinRet7', 'bodyAtr', 'flushB', 'gateBg', 'fStop', 'fTgt', 'fMaxH', 'dualGate'], '시장 투매는 바이낸스 선물 비트코인으로 판단해요 (24시간 수익률 또는 4시간 마감 RSI). 원본 검증은 -7%와 25, 코인 4시간 RSI 30 · 7일 -30%, 손절 ATR 2배 · 익절 ATR 4배 · 최대 24시간으로 했어요. 익절을 손절과 같은 폭으로 좁히고 6시간 안에 정리하는 방식은 성적이 크게 나빴다고 적혀 있어요. 투매가 시작된 직후 2시간의 신호와 몸통이 약한 캔들은 B(참고)로 낮춰요. 이중 과매도 신호는 투매가 아닐 때 해마다 손실이라 기본은 투매 때만 신호로 치고, 그 밖에는 회색 점으로만 남겨요'],
      ['1. 이평선 클러스터 · 볼린저 밴드', ['ma', 'clPct', 'bb', 'bbLen', 'bbMult', 'bbRev', 'bbTr', 'bbTight']],
      ['2. RSI 과매도 단계 · 다이버전스', ['rsiLen', 'rsiWarn', 'rsiOS', 'rsiDeep', 'htfOS', 'osTf', 'dual', 'div', 'divL', 'divR', 'divMax', 'divAtPv'], '원본 v3 검증(900여 종목, 7년): 이중 과매도 신호는 2021~2025년 평균이 0 근처(6,440회 +0.02%)였고, 시장 투매가 아닐 때는 해마다 손실이었어요. 숏 쪽 거울 신호는 효과가 없었어요'],
      ['3. 피보 · 스토퍼 · 라운드 피규어', ['fib', 'fibLen', 'fibMid', 'stopper', 'volMult', 'round', 'roundStep']],
      ['4. 손절 박스', ['risk', 'stopM', 'structN', 'atrMult', 'riskBars', 'riskAmt'], '투매 반등 신호는 0-1 묶음의 전용 손절 · 익절 · 최대 보유 시간을 쓰고, 다른 신호는 여기 설정을 써요. 같은 봉에 다른 신호가 겹쳐도 투매 반등 박스를 그려요'],
      ['5. 신호 성적표', ['stat', 'evalN'], '신호 다음 봉 시가에 진입해 N봉 뒤 종가에 청산했다고 가정. 표시를 꺼 둔 신호도 함께 계산하고, 이중 과매도 줄은 시장 투매 여부와 관계없이 전체를 세요']], hide:['mini'] }, chips, chip };
DEFS.OSB2.cat = '내 지표'; DEFS.OSB2.desc = '시장 전체가 투매 중일 때(비트코인 24시간 -7% 이하 또는 4시간 RSI 25 이하) 깊이 빠진 코인의 강한 반등 캔들을 잡는 투매 반등 A/B(롱 전용)를 중심으로, 이중 과매도 · 이평선 밀집 · 볼린저 · 다이버전스 · 스토퍼 · 손절 박스 · 대시보드 · 신호 성적표까지 (15분봉)';
LC.IND.META.OSB2 = [DEFS.OSB2.cat, DEFS.OSB2.desc];
Object.assign(LC.IND.GUIDE, {
  OSB2:{ tf:'15분봉 권장 (원본 검증이 15분봉). 투매 반등은 4시간보다 작은 분봉에서만 나와요. 과매도 감시 프레임은 기본 4시간이고, 차트 봉이 그보다 크면 이중 과매도 신호는 꺼져요. 거래대금이 큰 코인에서만 쓰세요 (원본에서 순위 밖 작은 코인까지 넣으면 최근 1년 성적이 크게 나빴어요).',
    col:[[FA, '주황 "투매 반등 A" = 핵심 신호, 갈색 "B" = 참고 (투매 초입이거나 몸통이 약한 캔들)'], ['#B71C1C', '붉은 배경 = 시장 투매 구간 (비트코인 기준, 첫 2시간은 옅게)'], ['#9E9E9E', '회색 점 = 시장이 평온할 때의 이중 과매도 신호 (참고만)'],
      ['#2962FF', '파랑 = 50 SMA'], ['#FF6D00', '주황 선 = 100 SMA'], ['#E91E63', '분홍 = 200 SMA, 노란 띠 = 세 이평선이 밀집한 매물대'], [CY, '하늘색 = 볼린저 밴드'], [PU, '보라 배경 = 차트 RSI 보라존'], [IN, '남색 배경 = 상위 프레임 과매도 배경'],
      [RD, '빨간 칸 = 손절 구간, 초록 칸 = 1R (투매 반등은 익절 ATR 4배), 점선 = 2R (투매 반등은 1R), 박스 끝 = 제한 시간']],
    sig:'핵심은 "투매 반등": 시장 투매(비트코인 24시간 수익률 -7% 이하 또는 4시간 마감 RSI 25 이하) 중에, 4시간 마감 RSI 30 이하이고 7일 동안 -30% 넘게 빠진 코인에서 반등 캔들(양봉 + 직전 고가 위 마감 + 직전 봉 RSI 30 이하)이 나오면 표시해요. 몸통이 ATR 이상이고 투매가 2시간 넘게 이어졌으면 A, 아니면 B(참고). 원본 검증(바이낸스 무기한 900여 종목, 15분봉, 2020-01~2026-11, 성적은 거래대금 상위 120종목 · 손절 ATR 2배 · 익절 ATR 4배 · 최대 24시간 기준, R은 손절 폭 대비 손익): A는 규칙을 만든 2021~2025년 11월에 573회(37일) 1회 평균 +0.98R 승률 73%, 그 뒤 1년 53회(11일) 평균 +1.11R이지만 하루에 몰렸고 11일 중 8일은 손실, 2020년 33회 +0.28R. 이중 과매도 신호는 같은 7년 검증에서 평균 0 근처였고(v2에 적었던 +0.87%는 최근 2년, 살아남은 56종목에 치우친 수치), 시장이 평온할 때는 해마다 손실이라 기본은 투매 때만 신호로 쳐요. 나머지 신호(BB · 스토퍼 · 다이버전스)는 무작위 진입과 비슷했어요.',
    by:'업로드한 파인 스크립트 "올인원 v3 (투매 반등판)"을 옮긴 것. 시장 투매는 바이낸스 선물 BTCUSDT로 판단해요. 주의: 드문 자리예요 (A 신호가 나온 날은 7년 동안 51일, 시장이 크게 빠진 날에 몰림). 투매 초입에는 반등이 연달아 실패했고(여러 코인이 같은 날 손절), 신호가 여러 코인에서 한꺼번에 나오니 동시 보유 개수를 미리 정하세요 (원본 가상 계좌는 3개로 7년 약 +63R, 2026년은 -0.4R). 확인한 구간의 표본이 작아 앞으로도 통한다고 단정할 수 없어요. 여러 코인의 신호는 내 지표 스캐너의 과매도 탭에서 한눈에 볼 수 있어요. 대시보드의 월봉 행과 나스닥 상대강도는 이 사이트에서 자료를 받을 수 없어 빠졌어요'} });
if(LC.indPick){ LC.indPick.PRESETS.push({ name:'내 지표 · 과매도 반등', desc:'15분봉에서 켜세요. 시장 투매 때 깊이 빠진 코인의 강한 반등(투매 반등 A).', builtin:true, inds:[{ key:'VOL' }, { key:'OSB2' }] });
  const TG = LC.indPick.TAGS; ['내 지표', '과매도', '투매', 'RSI', '다이버전스', '볼린저', '반등', '타점'].forEach(k => { TG[k] = [...(TG[k] || []), 'OSB2'] }) }
})();
