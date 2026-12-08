/* 내 지표: 과매도 반등 올인원 v2 (OSB2). 업로드된 파인 스크립트(검증 반영판)를 규칙 그대로 옮긴 것.
   이평선 클러스터 · 볼린저 밴드 신호 · RSI 보라존 · 상위 프레임 과매도 배경 · 확정 시점 다이버전스 · 스토퍼 · 이중 과매도(롱 전용)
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
const SN = ['BB회귀 롱', 'BB회귀 숏', 'BB돌파 롱', 'BB이탈 숏', '스토퍼 롱', '저항 숏', '상승 다이버 롱', '하락 다이버 숏', '보라존 진입 롱 (전체)', '이중 과매도 진입 롱', '이중 과매도 확인 캔들 롱', '이중 과매도 RSI 회복 롱'];
const SD = [1, -1, 1, -1, 1, -1, 1, -1, 1, 1, 1, 1];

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
  const T = c.map(b => b.time), O = c.map(b => b.open), H = c.map(b => b.high), L = c.map(b => b.low), C = c.map(b => b.close), V = c.map(b => +b.volume || 0);
  const cSec = (v && SEC[v.tf]) || (n > 1 ? T[1] - T[0] : 900), last = n - 1, isConf = i => !confOnly || i < last;
  const atr = atrOf(c, 14), rsi = rsiCalc(C, rsiLen);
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
  else if(X3){ const HT = X3.htfBars(c, osTf, cSec, v, 1000); wait = HT.wait; const HB = HT.bars, hr = rsiCalc(HB.map(b => b.close), rsiLen), hI = X3.prevIdx(HB, SEC[osTf], c);
    for(let i = 0; i < n; i++){ const j = hI[i]; osR[i] = j >= 0 ? hr[j] : null; osRP[i] = j >= 1 ? hr[j - 1] : null; osTick[i] = i > 0 && hI[i] !== hI[i - 1] } }
  /* 원래 조건(표시와 무관) — 성적표용 */
  const RAW = Array.from({ length: 12 }, () => new Uint8Array(n));
  const marks = [], texts = [], segs = [], lines = [], boxes = [], bgs = [], ev = {};
  let bgP = null, bgH = null, tightRun = 0, tightPrev = 0;
  let lastPhP = null, lastPhR = null, lastPhB = null, bearCnt = 0, lastPlP = null, lastPlR = null, lastPlB = null, bullCnt = 0;
  let lastLE20 = null, needConf = false, riskSig = null;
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
    [rawRevL, rawRevS, rawTrL, rawTrS, rawStL, rawStS, bullDiv, bearDiv, zoneIn, dZone, dConf, dExit].forEach((x, k) => { if(x) RAW[k][i] = 1 });
    /* 표시 */
    if(cf){ const sDAny = showDual && (dConf || dStop || dExit);
      if(showBBRev && rawRevL) marks.push({ time: t, price: l, d: 1, text: 'BB회귀', tip: 'BB 평균회귀 롱: 하단 밖 음봉 다음 안쪽으로 복귀한 양봉' });
      if(showBBRev && rawRevS) marks.push({ time: t, price: h, d: -1, text: 'BB회귀', tip: 'BB 평균회귀 숏: 상단 밖 양봉 다음 안쪽으로 복귀한 음봉' });
      if(showBBTr && rawTrL) marks.push({ time: t, price: l, d: 1, text: '돌파', tip: `밴드 응축 ${bbTightN}봉 이상 뒤 몸통으로 상단 돌파 (원본 검증에서 무작위보다 나았던 적 없음)` });
      if(showBBTr && rawTrS) marks.push({ time: t, price: h, d: -1, text: '이탈', tip: `밴드 응축 ${bbTightN}봉 이상 뒤 몸통으로 하단 이탈 (원본 검증에서 무작위보다 나았던 적 없음)` });
      if(showStop && rawStL) marks.push({ time: t, price: l, d: 1, text: '스토퍼', tip: '스토퍼 롱: 거래량 급증 + 상승 장악형·망치형, RSI 45 미만' });
      if(showStop && rawStS) marks.push({ time: t, price: h, d: -1, text: '저항', tip: '저항 숏: 거래량 급증 + 하락 장악형·유성형, RSI 55 초과' });
      const sDZone = showDual && dZone;
      if(zoneIn && !deepIn && !sDZone) texts.push({ time: t, price: l, up: false, text: '보라존', col: PU, tip: `RSI ${nf(r, 1)}: 보라존(${rsiOS} 이하) 진입. 상위 프레임 과매도 배경이 없으면 원본 검증에서 평균 0 근처` });
      if(deepIn && !sDZone) texts.push({ time: t, price: l, up: false, text: '심층 과매도', col: '#6A1B9A', tip: `RSI ${nf(r, 1)}: 심층 과매도(${rsiDeep} 이하) 진입` });
      if(sDZone) marks.push({ time: t, price: l, d: 1, text: '이중 과매도', tip: `${TFN[osTf]} 마감 RSI ${nf(oR, 1)} (${rsiWarn} 이하)인 상태에서 차트 RSI가 보라존 진입` });
      if(showDual && dConf) marks.push({ time: t, price: l, d: 1, text: '반등 확인', tip: '이중 과매도 뒤 첫 확인 캔들: 양봉이면서 종가가 직전 봉 고가 위. 원본 검증(15분봉 523회): 3시간 뒤 평균 +0.88%, 65%가 플러스' });
      else if(showDual && dStop) marks.push({ time: t, price: l, d: 1, text: '이중 스토퍼', tip: '이중 과매도 중 스토퍼 롱' });
      else if(showDual && dExit) marks.push({ time: t, price: l, d: 1, text: 'RSI 회복', tip: `이중 과매도 중 RSI가 ${rsiWarn} 위로 복귀` });
      const longSig = (showBBRev && rawRevL) || (showBBTr && rawTrL) || (showStop && rawStL) || (showDiv && bullDiv) || sDAny, shortSig = (showBBRev && rawRevS) || (showBBTr && rawTrS) || (showStop && rawStS) || (showDiv && bearDiv);
      if(longSig !== shortSig){ const onlyDiv = longSig ? (showDiv && bullDiv && !((showBBRev && rawRevL) || (showBBTr && rawTrL) || (showStop && rawStL) || sDAny)) : (showDiv && bearDiv && !((showBBRev && rawRevS) || (showBBTr && rawTrS) || (showStop && rawStS)));
        riskSig = { i, isL: longSig, onlyDiv, dual: longSig && sDAny }; sig[i] = longSig ? 1 : -1;
        ev[i] = { up: longSig, msg: `과매도 반등 v2 ${v && v.sym ? v.sym : ''} ${sDAny ? '이중 과매도 반등 신호' : longSig ? '롱 신호' : '숏 신호'} 종가 ${px(cl, v)}` } } }
  }
  /* 손절 박스: 가장 최근 신호 하나 */
  const tAt = k => k <= last ? T[k] : T[last] + (k - last) * cSec;
  let riskTxt = '', riskLv = null;
  if(showRisk && riskSig){ const i = riskSig.i, ent = C[i], a = atr[i] || 0, isL = riskSig.isL, nb = riskSig.onlyDiv ? dR + 1 : structN;
    let lo = Infinity, hi = -Infinity; for(let k = Math.max(0, i - nb + 1); k <= i; k++){ lo = Math.min(lo, L[k]); hi = Math.max(hi, H[k]) }
    const stop = stopStruct ? (isL ? lo - a * 0.1 : hi + a * 0.1) : (isL ? ent - a * atrMult : ent + a * atrMult), rk = Math.abs(ent - stop);
    if(rk > 0){ const t1 = isL ? ent + rk : ent - rk, t2 = isL ? ent + 2 * rk : ent - 2 * rk, sp = rk / ent * 100, need = (sp + feePct) / (2 * sp) * 100; riskLv = { ent, stp: stop, tgt: t1 };
      riskTxt = `${riskSig.dual ? '이중 과매도 반등 · ' : ''}${isL ? '롱' : '숏'} 기준 · 손절 ${px(stop, v)} (-${nf(sp, 2)}%)\n1R ${px(t1, v)} · 2R ${px(t2, v)}\n1R 익절 기준 필요 승률 ${nf(need, 1)}% (수수료 포함)\n제한 시간 ${riskBars}봉 (박스 오른쪽 끝)` +
        (riskAmt > 0 ? `\n물량 약 ${nf(riskAmt / ((sp + feePct) / 100), 0)} USDT (손실 한도 ${nf(riskAmt, 2)})` : '') + (sp < feePct * 3 ? '\n주의: 손절 폭이 수수료의 3배 미만' : '');
      boxes.push({ t1: T[i], t2: tAt(i + riskBars), hi: Math.max(ent, stop), lo: Math.min(ent, stop), col: RD, a: .15, border: true, label: '손절' });
      boxes.push({ t1: T[i], t2: tAt(i + riskBars), hi: Math.max(ent, t1), lo: Math.min(ent, t1), col: '#00E676', a: .12, border: true, label: '1R' });
      lines.push({ t1: T[i], t2: tAt(i + riskBars), p: t2, col: '#00E676', a: .7, w: 1, dash: true, label: '2R ' + px(t2, v) });
      texts.push({ time: T[i], price: stop, up: !isL, text: 'ⓘ', col: WH, tip: riskTxt }) } }
  /* 라운드 피규어 · 자동 피보 (마지막 봉 기준 참고선) */
  if(showRound && C[last] > 0){ const stp = roundStep > 0 ? roundStep : Math.pow(10, Math.floor(Math.log10(C[last]))) / 2, nr = Math.round(C[last] / stp) * stp;
    [[nr, .55, 'RF ' + px(nr, v)], [nr + stp, .35, null], [nr - stp, .35, null]].forEach(([q, al, lb]) => lines.push({ t1: T[Math.max(0, last - 60)], t2: tAt(last + 10), p: q, col: '#9E9E9E', a: al, w: 1, dot: true, label: lb })) }
  if(showFib && n > fibLen){ let hiI = last, loI = last; for(let k = last - fibLen + 1; k <= last; k++){ if(H[k] >= H[hiI]) hiI = H[k] > H[hiI] || k > hiI ? k : hiI; if(L[k] <= L[loI]) loI = L[k] < L[loI] || k > loI ? k : loI }
    const swH = H[hiI], swL = L[loI], up = loI < hiI, fp = r0 => up ? swH - (swH - swL) * r0 : swL + (swH - swL) * r0;
    [[0.236, '0.236 (1차익절)', '#78909C', 1], [0.309, '0.309 (선제익절)', YL, 1], [0.382, '0.382 (주요반등)', '#4CAF50', 1], [0.5, '0.500', '#9E9E9E', 1], [0.618, '0.618 (기본되돌림)', OR, 2], [0.786, '0.786 (사이클최종)', '#E91E63', 2]].forEach(([r0, nm, col, w]) => {
      if(r0 === 0.309 && !showMid) return; const q = fp(r0); lines.push({ t1: T[Math.max(0, last - fibLen)], t2: tAt(last + 12), p: q, col, a: .8, w, dash: r0 === 0.309, label: `${nm} : ${px(q, v)}` }) }) }
  /* 성적표: 신호 다음 봉 시가 진입, N봉 뒤 종가 청산 */
  const stN = new Array(12).fill(0), stSum = new Array(12).fill(0), stSq = new Array(12).fill(0), stWin = new Array(12).fill(0); let baseN = 0, baseSum = 0;
  for(let i = evalN + 1; i < n; i++){ if(!isConf(i)) continue; const e = O[i - evalN + 1]; if(!(e > 0)) continue; const fwd = (C[i] / e - 1) * 100; baseN++; baseSum += fwd; const j = i - evalN;
    for(let k = 0; k < 12; k++) if(RAW[k][j]){ const rt = fwd * SD[k] - feePct; stN[k]++; stSum[k] += rt; stSq[k] += rt * rt; if(rt > 0) stWin[k]++ } }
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
    if(showSurge){ const H1 = X3 ? X3.htfBars(c, '1h', cSec, v, 400).bars : []; let sg = '데이터 부족', sgc = WH;
      if(H1 && H1.length > 200){ const m = H1.length - 1, chg = (H1[m].close / H1[m - 24].close - 1) * 100; let v24 = 0, v8 = 0; for(let k = 0; k < 192; k++){ const x = +H1[m - k].volume || 0; v8 += x; if(k < 24) v24 += x } const base = (v8 - v24) / 7, mul = base > 0 ? v24 / base : null, sur = Math.abs(chg) >= 5 && mul != null && mul >= 3;
        sg = `24시간 ${pct(chg, 1)}${mul == null ? '' : ` · 거래량 ${nf(mul, 1)}배`}${sur ? ' · 급등 상태' : ''}`; sgc = sur ? YL : WH }
      panel.push(['급등 상태', sg, sgc]);
      const ap = C[last] > 0 && atr[last] != null ? atr[last] / C[last] * 100 : null; panel.push(['변동폭 대 수수료', ap == null ? '데이터 부족' : `봉당 변동폭(ATR) ${nf(ap, 2)}%${feePct > 0 ? ` · 수수료의 ${nf(ap / feePct, 1)}배` : ''}`, WH]) }
    if(riskTxt) panel.push(['최근 신호 손절', riskTxt.split('\n')[0], GY]) }
  if(showStat && !+p.mini){ const bm = baseN > 0 ? baseSum / baseN : 0;
    panel.push([`신호 성적표 (${evalN}봉 뒤 청산, 수수료 ${nf(feePct, 2)}% 차감)`, `비교 봉 ${baseN}개 · 횟수 · 평균 · 승률 · 무작위 대비 · 판정`, GY]);
    for(let k = 0; k < 12; k++){ const cnt = stN[k]; if(cnt === 0){ panel.push(['└ ' + SN[k], '0회', GY]); continue }
      const avg = stSum[k] / cnt, win = stWin[k] / cnt * 100, exc = avg - (bm * SD[k] - feePct), vr = Math.max(stSq[k] / cnt - avg * avg, 0), se = cnt > 1 ? Math.sqrt(vr / (cnt - 1)) : 0, tv = se > 0 ? exc / se : 0;
      const vd = cnt < 30 ? '표본 부족' : tv >= 2 && avg > 0 ? '우위 가능성' : tv >= 2 ? '수수료에 막힘' : tv <= -2 ? '역효과' : '차이 없음';
      panel.push(['└ ' + SN[k], `${cnt}회 · ${pct(avg, 2)} · ${nf(win, 0)}% · ${pct(exc, 2)} · ${vd}`, cnt < 30 ? GY : tv >= 2 && avg > 0 ? 'u' : tv <= -2 ? 'd' : tv >= 2 ? YL : WH]) }
    panel.push(['주의', '30회 미만은 판단 보류. 한 차트의 결과는 우연일 수 있으니 여러 종목에서 같은 결과가 나오는지 확인하세요', GY]) }
  /* 선 · 띠 */
  const paths = [], ribs = [];
  if(showMA){ paths.push({ v: s50, col: '#2962FF', a: .8, w: 1 }, { v: s100, col: '#FF6D00', a: .8, w: 2 }, { v: s200, col: '#E91E63', a: .85, w: 2 }); ribs.push({ a: s50, b: s200, k: clu.map(x => x ? 0 : -1), cols: [[YL, .18]] }) }
  if(showBB){ paths.push({ v: bbM, col: OR, a: .6, kind: 'dot', r: 1 }, { v: bbU, col: CY, a: .55, w: 1 }, { v: bbD, col: CY, a: .55, w: 1 }); ribs.push({ a: bbU, b: bbD, k: bbU.map(x => x == null ? -1 : 0), cols: [[CY, .06]] }) }
  const xe = ev[last - 1];
  return { x: [], _sh:{ boxes: bgs.slice(-150).concat(boxes), lines, segs: segs.slice(-150), marks: marks.slice(-300), texts: texts.slice(-300), panel, pl: { t: T, ribs, paths } }, _sig: sig, _ev: xe ? { t: T[last - 1], ...xe } : null,
    _st: { osRsi: osR[last], ctx: !useChart && osR[last] != null && osR[last] <= rsiWarn, cluster: clu[last], bearCnt, bullCnt, stN, stSum, stWin, baseN, risk: riskSig ? { i: riskSig.i, isL: riskSig.isL, lv: riskLv } : null } };
}

const evAlert = r => r && r._ev ? { t: r._ev.t, up: r._ev.up, msg: r._ev.msg } : null;
const chips = (ind) => [{ k:'more', label:'과거 더 보기', tip:'과거 봉을 더 불러와 성적표를 더 길게 봐요' }, { k:'mini', label: +ind.params.mini ? '성적표 펴기' : '성적표 접기', tip:'신호 성적표를 숨기거나 다시 보여요' }];
const chip = async (k, ind, v) => { if(k === 'mini'){ ind.params.mini = +ind.params.mini ? 0 : 1; v.computeInd(ind, true); v.renderLegendInds(); v.app.save(); return }
  if(k === 'more'){ if(v._moreBusy) return; v._moreBusy = true; LC.toast && LC.toast('과거 봉을 더 불러오는 중이에요…', '', 2500); try{ for(let i = 0; i < 2 && !v.noMore; i++) await v.loadMore() }catch(e){} v._moreBusy = false; v.chart.timeScale().scrollToRealTime(); LC.toast && LC.toast(`지금 ${v.candles.length.toLocaleString('en-US')}봉으로 다시 계산했어요`, '', 3000) } };
const P = { confOnly:1, fee:0.10, dash:1, surge:1,
  ma:1, clPct:2.5, bb:1, bbLen:20, bbMult:2, bbRev:1, bbTr:0, bbTight:3,
  rsiLen:14, rsiWarn:25, rsiOS:20, rsiDeep:15, htfOS:1, osTf:240, dual:1, div:1, divL:5, divR:5, divMax:80, divAtPv:0,
  fib:1, fibLen:120, fibMid:1, stopper:1, volMult:1.8, round:1, roundStep:0,
  risk:1, stopM:0, structN:1, atrMult:2, riskBars:24, riskAmt:10,
  stat:1, evalN:12, mini:0 };
const LB = { confOnly:'봉 마감 후에만 신호 표시 (깜빡임 방지)', fee:'왕복 수수료 (%)', dash:'대시보드 (주봉·일봉·4시간 캔들 연속, RSI, 과매도 감시)', surge:'급등 상태 · 변동폭 대 수수료 표시',
  ma:'50 / 100 / 200 SMA와 밀집 구간', clPct:'이평선 밀집(매물대) 허용 폭 (%)', bb:'볼린저 밴드 표시', bbLen:'볼린저 밴드 기간', bbMult:'볼린저 밴드 승수 (표준편차)', bbRev:'볼린저 평균회귀 신호', bbTr:'볼린저 밴드돌파 신호 (원본 검증에서 무작위보다 나았던 적 없음)', bbTight:'돌파 전 밴드 응축 최소 봉 수',
  rsiLen:'RSI 기간', rsiWarn:'주의 단계 · 과매도 배경 기준', rsiOS:'보라존 (극단 과매도) 기준', rsiDeep:'심층 과매도 기준', htfOS:'상위 프레임 과매도 배경 (마감된 봉 기준)', osTf:'과매도 감시 프레임', dual:'이중 과매도 신호 (롱 전용)',
  div:'RSI 다이버전스(피로도 누적)', divL:'다이버전스 피벗 좌측 봉', divR:'다이버전스 피벗 우측 봉', divMax:'피벗 사이 최대 간격 (봉)', divAtPv:'다이버전스 표시를 피벗 자리에 (끄면 확정된 봉에)',
  fib:'자동 피보나치 되돌림 (참고선)', fibLen:'스윙 고점/저점 탐색 봉 수', fibMid:'0.309 선제 익절 선', stopper:'거래량 급증 반전 캔들(스토퍼)', volMult:'거래량 급증 배수 (20평균 대비)', round:'라운드 피규어 (자릿수 저항·지지)', roundStep:'라운드 피규어 간격 (0 = 가격대에 맞춰 자동)',
  risk:'손절 박스 (가장 최근 신호의 손절·1R·2R·제한 시간)', stopM:'손절 기준', structN:'구조 손절에 쓸 최근 봉 수', atrMult:'ATR 손절 배수', riskBars:'제한 시간 (봉 수)', riskAmt:'1회 손실 한도 (USDT, 0이면 물량 표시 안 함)',
  stat:'신호 성적표 (이 차트에서의 실제 성적)', evalN:'청산 시점 (진입 후 N봉 뒤)' };
DEFS.OSB2 = { label:'과매도 반등 올인원 v2', overlay:true, params: P, labels: LB, colors:['rgba(0,0,0,0)'], series:[{ key:'x', type:'line', name:'' }], fill: SH, title:() => '과매도 반등', calc: osb, alert: evAlert, minAll: 0,
  ui:{ bool:['confOnly', 'dash', 'surge', 'ma', 'bb', 'bbRev', 'bbTr', 'htfOS', 'dual', 'div', 'divAtPv', 'fib', 'fibMid', 'stopper', 'round', 'risk', 'stat'],
    sel:{ osTf:[[60, '1시간'], [240, '4시간'], [1440, '일봉']], stopM:[[0, 'ATR'], [1, '구조']] },
    groups:[['0. 신호 확정 · 수수료 · 대시보드', ['confOnly', 'fee', 'dash', 'surge']],
      ['1. 이평선 클러스터 · 볼린저 밴드', ['ma', 'clPct', 'bb', 'bbLen', 'bbMult', 'bbRev', 'bbTr', 'bbTight']],
      ['2. RSI 과매도 단계 · 다이버전스', ['rsiLen', 'rsiWarn', 'rsiOS', 'rsiDeep', 'htfOS', 'osTf', 'dual', 'div', 'divL', 'divR', 'divMax', 'divAtPv'], '원본 검증: 효과가 보인 건 4시간봉 마감 RSI 25 이하일 때의 과매도 반등뿐이었고, 숏 쪽 거울 신호는 효과가 없었다고 적혀 있어요'],
      ['3. 피보 · 스토퍼 · 라운드 피규어', ['fib', 'fibLen', 'fibMid', 'stopper', 'volMult', 'round', 'roundStep']],
      ['4. 손절 박스', ['risk', 'stopM', 'structN', 'atrMult', 'riskBars', 'riskAmt'], '원본 메모: 이중 과매도 신호는 15분봉에서 ATR 2배 손절 · 같은 폭 익절 · 24봉 제한이 가장 안정적이었어요'],
      ['5. 신호 성적표', ['stat', 'evalN'], '신호 다음 봉 시가에 진입해 N봉 뒤 종가에 청산했다고 가정. 표시를 꺼 둔 신호도 함께 계산해요']], hide:['mini'] }, chips, chip };
DEFS.OSB2.cat = '내 지표'; DEFS.OSB2.desc = '4시간봉이 과매도(마감 RSI 25 이하)일 때만 뜨는 이중 과매도 반등(롱 전용)을 중심으로, 이평선 밀집 · 볼린저 신호 · 확정 시점 다이버전스 · 스토퍼 · 손절 박스 · 대시보드 · 신호 성적표(무작위 대비)까지 (5분·15분봉)';
LC.IND.META.OSB2 = [DEFS.OSB2.cat, DEFS.OSB2.desc];
Object.assign(LC.IND.GUIDE, {
  OSB2:{ tf:'15분봉 권장 (5분봉도 같은 방향이지만 최근 6개월은 약해졌다고 원본에 적혀 있어요). 과매도 감시 프레임은 기본 4시간이고, 차트 봉이 그보다 크면 이중 과매도 신호는 꺼져요.',
    col:[['#2962FF', '파랑 = 50 SMA'], ['#FF6D00', '주황 = 100 SMA'], ['#E91E63', '분홍 = 200 SMA, 노란 띠 = 세 이평선이 밀집한 매물대'], [CY, '하늘색 = 볼린저 밴드'], [PU, '보라 배경 = 차트 RSI 보라존'], [IN, '남색 배경 = 상위 프레임 과매도 배경'], [RD, '빨간 칸 = 손절 구간, 초록 칸 = 1R, 점선 = 2R, 박스 끝 = 제한 시간']],
    sig:'핵심은 "이중 과매도": 4시간봉 마감 RSI가 25 이하인 상태에서 차트 RSI가 보라존(20 이하)에 들어가면 표시하고, 그 뒤 첫 반등 확인 캔들(양봉 + 직전 고가 위 마감) · 스토퍼 · RSI 회복을 롱 신호로 보여 줘요. 원본 검증(바이낸스 56종목, 2년): 15분봉 확인 캔들 523회, 3시간 뒤 평균 +0.88% (65% 플러스), ATR 2배 손절·같은 폭 익절로 평균 +0.87% (승률 61%). 같은 신호를 그 상태 밖에서 쓰면 0 근처. 다만 한 달에 5~6일 정도만 나오고 급락하는 날에 몰리며 최악의 5%는 -3% 안팎이라고 적혀 있어요. 나머지 신호(BB·스토퍼·다이버전스)는 원본 검증에서 무작위 진입과 1%p 이내로 같았어요.',
    by:'업로드한 파인 스크립트 "올인원 v2 (검증 반영판)"을 옮긴 것. 대시보드의 월봉 행과 나스닥 상대강도는 이 사이트에서 자료를 받을 수 없어 빠졌어요. 대시보드 값은 진행 중인 봉을 포함한 현재 값이에요' } });
if(LC.indPick){ LC.indPick.PRESETS.push({ name:'내 지표 · 과매도 반등', desc:'15분봉에서 켜세요. 4시간 과매도일 때만 뜨는 이중 과매도 반등.', builtin:true, inds:[{ key:'VOL' }, { key:'OSB2' }] });
  const TG = LC.indPick.TAGS; ['내 지표', '과매도', 'RSI', '다이버전스', '볼린저', '반등', '타점'].forEach(k => { TG[k] = [...(TG[k] || []), 'OSB2'] }) }
})();
