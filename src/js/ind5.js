/* 내 지표 3차: ③ ICT 스윕·CHoCH 타점 v4.3 (ICT3). 직접 만든 파인 스크립트를 규칙 그대로 옮긴 것.
   봉마다 원본과 같은 순서로 계산해요: 보유 → 지정가 대기 → CHoCH 뒤 FVG/OB → 스윕 뒤 CHoCH → 진입 계획 → 새 스윕 → 취소 → 종료.
   상위 프레임(방향 · 횡보 · POI · 일봉) 값은 원본의 lookahead + [1]처럼 "직전에 마감된 상위 봉" 값만 써요.
   상위 봉은 거래소에서 따로 받고(10분마다 새로), 차트에 있는 구간은 차트 봉을 묶어서 늘 최신으로 맞춰요.
   표의 "지난 신호 성과"는 이 사이트에서 불러온 봉으로 직접 계산한 값이에요 (원본도 같은 방식). */
(() => {
const { DEFS, PARAM_LABEL } = LC.IND;
const hist = (...a) => LC.IND.ewHist ? LC.IND.ewHist(...a) : null;
const GY = '#787b86', OR = '#ff9800', BL = '#2962ff', PU = '#9c27b0', FU = '#e040fb', WH = '#e9ecf2', MU = '#5d606b';
const SH = { kind:'shapes', key:'_sh', color:'#089981', color2:'#f23645', name:'롱 색 / 숏 색' };
const SEC = { '1m':60, '3m':180, '5m':300, '15m':900, '30m':1800, '1h':3600, '2h':7200, '4h':14400, '6h':21600, '8h':28800, '12h':43200, '1d':86400, '3d':259200, '1w':604800 };
const TFN = { '15m':'15분', '1h':'1H', '4h':'4H' };
const fin = x => x != null && isFinite(x);
const px = (x, v) => !fin(x) ? '-' : LC.fmtN ? LC.fmtN(x, v && v.prec != null ? v.prec : LC.autoPrec(x)) : String(x);
/* 파인의 str.tostring(x, "#.##")처럼 끝의 0은 빼요 */
const nf = (x, d) => { if(!fin(x)) return '-'; const s = String(+(+x).toFixed(d)); return s === '-0' ? '0' : s };
const pc = x => nf(x * 100, 2) + '%';
const dirT = d => d === 1 ? '상승' : d === -1 ? '하락' : '중립';
const nz = x => x == null ? NaN : x;

/* ta.atr: 첫 14봉 평균으로 시작하는 RMA */
const atrOf = (B, p = 14) => { const o = new Array(B.length).fill(null); let r = null, s = 0;
  for(let i = 0; i < B.length; i++){ const b = B[i], tr = i === 0 ? b.high - b.low : Math.max(b.high - b.low, Math.abs(b.high - B[i - 1].close), Math.abs(b.low - B[i - 1].close));
    if(r == null){ s += tr; if(i === p - 1){ r = s / p; o[i] = r } } else { r = (r * (p - 1) + tr) / p; o[i] = r } } return o };
/* ta.pivothigh/low(L, L): 봉 i에서 확인되는 i-L 봉. 왼쪽은 같은 값까지 허용, 오른쪽은 더 낮아야(높아야) 해요 */
const pivH = (B, i, L) => { const m = i - L; if(m - L < 0) return null; const x = B[m].high; for(let k = m - L; k <= i; k++){ if(k === m) continue; if(k < m ? B[k].high > x : B[k].high >= x) return null } return x };
const pivL = (B, i, L) => { const m = i - L; if(m - L < 0) return null; const x = B[m].low; for(let k = m - L; k <= i; k++){ if(k === m) continue; if(k < m ? B[k].low < x : B[k].low <= x) return null } return x };
/* ta.highest/lowest(n): 지금 봉 포함 n봉. 봉이 모자라면 null */
const hiN = (B, i, n) => { if(i < n - 1) return null; let x = -Infinity; for(let k = i - n + 1; k <= i; k++) if(B[k].high > x) x = B[k].high; return x };
const loN = (B, i, n) => { if(i < n - 1) return null; let x = Infinity; for(let k = i - n + 1; k <= i; k++) if(B[k].low < x) x = B[k].low; return x };

/* 상위 봉: 거래소에서 받은 봉 + 차트 봉을 묶은 최신 구간. 차트 분봉으로 나눠떨어지지 않으면 받은 봉만 써요 */
const htfBars = (c, tf, cSec, v, lim) => { const s = SEC[tf], can = s >= cSec && s % cSec === 0, net = !!(v && v.market !== 'hl' && v.sym && lim);
  const rows = net ? hist(v.market, v.sym, tf, v, lim) : null, wait = net && rows == null, agg = [];
  if(can){ let cur = null; for(const b of c){ const k = Math.floor(b.time / s) * s; if(!cur || cur.time !== k){ cur = { time:k, open:b.open, high:b.high, low:b.low, close:b.close, volume:+b.volume || 0 }; agg.push(cur) } else { if(b.high > cur.high) cur.high = b.high; if(b.low < cur.low) cur.low = b.low; cur.close = b.close; cur.volume += +b.volume || 0 } } }
  if(!rows || !rows.length) return { bars: agg, wait };
  if(!agg.length) return { bars: rows, wait };
  const t0 = c[0].time % s === 0 ? agg[0].time : (agg[1] ? agg[1].time : Infinity);
  return { bars: rows.filter(r => r.time < t0).concat(agg.filter(a => a.time >= t0)), wait } };
/* 차트 봉마다 "직전에 마감된 상위 봉" 번호 (lookahead + [1]) */
const prevIdx = (B, s, c) => { const o = new Int32Array(c.length); let j = 0;
  for(let i = 0; i < c.length; i++){ const t = c[i].time; while(j + 1 < B.length && B[j + 1].time <= t) j++; o[i] = !B.length || B[j].time > t ? -1 : B[j].time === Math.floor(t / s) * s ? j - 1 : j } return o };
/* 차트 봉이 마감될 때 이미 마감된 상위(또는 같은) 봉 번호 (lookahead 없음) */
const closedIdx = (B, s, c, cSec) => { const o = new Int32Array(c.length); let j = 0;
  for(let i = 0; i < c.length; i++){ const te = c[i].time + cSec; while(j < B.length && B[j].time + s <= te) j++; o[i] = j - 1 } return o };

/* f_struct: 외부 고·저점으로만 추세를 봐요 (내부 고·저점은 유동성) */
function fStruct(B, L){ const N = B.length, D = new Array(N), RH = new Array(N), RL = new Array(N);
  let d = 0, hL = null, lL = null, loH = null, hiL = null, extL = null, extH = null, legHi = null, legLo = null;
  for(let i = 0; i < N; i++){ const b = B[i], ph = pivH(B, i, L), pl = pivL(B, i, L), lowL = loN(B, i, L), highL = hiN(B, i, L);
    if(ph != null){ hL = ph; loH = lowL } else if(loH != null) loH = Math.min(loH, b.low);
    if(pl != null){ lL = pl; hiL = highL } else if(hiL != null) hiL = Math.max(hiL, b.high);
    legHi = legHi == null ? b.high : Math.max(legHi, b.high); legLo = legLo == null ? b.low : Math.min(legLo, b.low);
    if(d === 1 && extL != null && b.close < extL){ d = -1; extH = legHi; legLo = b.low; lL = null }
    else if(d === -1 && extH != null && b.close > extH){ d = 1; extL = legLo; legHi = b.high; hL = null }
    else { if(d >= 0 && hL != null && b.close > hL){ if(d === 0) legHi = b.high; d = 1; extL = loH; hL = null }
      if(d <= 0 && lL != null && b.close < lL){ if(d === 0) legLo = b.low; d = -1; extH = hiL; lL = null } }
    D[i] = d; RH[i] = d === 1 ? legHi : d === -1 ? extH : null; RL[i] = d === 1 ? extL : d === -1 ? legLo : null }
  return { D, RH, RL } }
/* f_htf: 방향, 레인지(외부 고·저점 사이, 없으면 최근 n봉), 최근 24봉 동안 방향이 뒤집힌 횟수. 봉마다의 값 (쓸 때는 직전 봉 것) */
function fHtf(B, L, n){ const S = fStruct(B, L), N = B.length, o = new Array(N), ch = new Array(N); let run = 0;
  for(let i = 0; i < N; i++){ ch[i] = i > 0 && S.D[i] !== S.D[i - 1] ? 1 : 0; run += ch[i]; if(i >= 24) run -= ch[i - 24];
    const okR = S.RH[i] != null && S.RL[i] != null && S.RH[i] > S.RL[i];
    o[i] = { d: S.D[i], hi: okR ? S.RH[i] : hiN(B, i, n), lo: okR ? S.RL[i] : loN(B, i, n), fl: i >= 23 ? run : null } }
  return o }
/* f_poiZ: 상위 FVG + 그 FVG를 만든 첫 봉(OB)까지를 한 구역으로 최대 10개. 몸통 마감으로 끝이 뚫리면 지우고, 처음 닿으면 OB 부분만 빼요.
   안 쓴 구역이 stack개 이상이면 가장 깊은 것, 아니면 지금가에 가장 가까운 것 */
function poiZ(B, maxZ, obOnce, stack){ const N = B.length, o = new Array(N), bz = [], sz = [];
  for(let i = 0; i < N; i++){ const b = B[i];
    for(let k = bz.length - 1; k >= 0; k--){ const z = bz[k]; if(b.close < z.b) bz.splice(k, 1); else if(b.low <= z.t){ if(z.u === 0 && obOnce) z.b = z.f; z.u++ } }
    for(let k = sz.length - 1; k >= 0; k--){ const z = sz[k]; if(b.close > z.t) sz.splice(k, 1); else if(b.high >= z.b){ if(z.u === 0 && obOnce) z.t = z.f; z.u++ } }
    if(i >= 2){ const b1 = B[i - 1], b2 = B[i - 2];
      if(b.low > b2.high && b1.close > b1.open){ bz.push({ t: b.low, f: b2.high, b: b2.low, u: 0, id: b.time }); if(bz.length > maxZ) bz.shift() }
      if(b.high < b2.low && b1.close < b1.open){ sz.push({ t: b2.high, f: b2.low, b: b.high, u: 0, id: b.time }); if(sz.length > maxZ) sz.shift() } }
    let nbT = null, nbB = null, dbT = null, dbB = null, nbU = 0, nsT = null, nsB = null, dsT = null, dsB = null, nsU = 0, nbI = null, dbI = null, nsI = null, dsI = null;
    for(const z of bz) if(z.b < b.close){ if(nbT == null || z.t > nbT){ nbT = z.t; nbB = z.b; nbI = z.id } if(z.u === 0){ nbU++; if(dbT == null || z.t < dbT){ dbT = z.t; dbB = z.b; dbI = z.id } } }
    for(const z of sz) if(z.t > b.close){ if(nsB == null || z.b < nsB){ nsB = z.b; nsT = z.t; nsI = z.id } if(z.u === 0){ nsU++; if(dsB == null || z.b > dsB){ dsB = z.b; dsT = z.t; dsI = z.id } } }
    const bS = nbU >= stack, sS = nsU >= stack;
    /* 앞 4개 = 진입 판단용 대표 구역(겹치면 가장 깊은 것), n* = 가장 가까운 구역 (역방향 차단·목표 제한용), *I = 구역 고유 ID(생성 시각, 재진입 횟수 추적) */
    o[i] = { bT: bS ? dbT : nbT, bB: bS ? dbB : nbB, sT: sS ? dsT : nsT, sB: sS ? dsB : nsB, nbT, nbB, nsT, nsB, bI: bS ? dbI : nbI, sI: sS ? dsI : nsI } }
  return o }

/* CHoCH 다리 안에서 가장 최근 FVG / OB (지금 봉부터 거꾸로) */
const fvgUp = (c, i, nn, mz) => { if(mz == null) return null; for(let k = 0; k <= nn; k++){ const j = i - k; if(j - 2 < 0) continue; if(c[j].low > c[j - 2].high && c[j].low - c[j - 2].high >= mz) return { t: c[j].low, b: c[j - 2].high, o: c[j - 2].low } } return null };
const fvgDn = (c, i, nn, mz) => { if(mz == null) return null; for(let k = 0; k <= nn; k++){ const j = i - k; if(j - 2 < 0) continue; if(c[j].high < c[j - 2].low && c[j - 2].low - c[j].high >= mz) return { t: c[j - 2].low, b: c[j].high, o: c[j - 2].high } } return null };
const obUp = (c, i, nn) => { for(let k = 0; k <= nn + 3; k++){ const j = i - k; if(j < 0) break; if(c[j].close < c[j].open) return { t: c[j].high, b: c[j].low } } return null };
const obDn = (c, i, nn) => { for(let k = 0; k <= nn + 3; k++){ const j = i - k; if(j < 0) break; if(c[j].close > c[j].open) return { t: c[j].high, b: c[j].low } } return null };
/* 1차 목표: 진입 전 고점/저점 → 너무 가까우면 레인지 50% → 그것도 가까우면 2차 목표 하나로 */
const fTp1 = (d, e, lx, mid, opp, minD) => { const g = x => x == null ? NaN : d === 1 ? x - e : e - x, gL = g(lx), gM = g(mid), gO = g(opp); return gL >= minD && gL < gO ? lx : gM >= minD && gM < gO ? mid : opp };
const kstH = t => (((t + 32400) % 86400) + 86400) % 86400 / 3600;
const inSes = (h, s, e) => { s = +s; e = +e; return s === e ? false : s < e ? h >= s && h < e : h >= s || h < e };

function ict(c, p, st, v){
  const n = c.length, sig = new Array(n).fill(0), R = Math.round;
  const cSec = (v && SEC[v.tf]) || (n > 1 ? c[1].time - c[0].time : 300), tfOk = cSec <= 900;
  if(!tfOk) return { x: [], _sh:{ panel:[['안내', '1분~15분봉 차트에서 사용하세요 (5분봉 권장)', 'd']] }, _sig: sig, _st:{ tfOk: false } };
  if(n < 30) return { x: [], _sh:{ panel:[['안내', '봉이 모자라요', GY]] }, _sig: sig, _st:{ tfOk: true } };
  /* ── 입력 ── */
  const auto = +p.tfAuto !== 0, biasTf = auto ? (cSec <= 60 ? '1h' : '4h') : (+p.biasTf === 60 ? '1h' : '4h'), chopTf = auto ? (cSec <= 60 ? '15m' : '1h') : '1h',
    poiTf = auto ? (cSec <= 60 ? '15m' : cSec <= 300 ? '1h' : '4h') : (+p.poiTf === 15 ? '15m' : +p.poiTf === 240 ? '4h' : '1h'), fTxt = TFN[biasTf], cTxt = TFN[chopTf];
  const dirBoth = +p.dirM !== 0, hSw = Math.max(1, R(+p.hSw)), rngN = Math.max(5, R(+p.rngN)), usePD = +p.usePD !== 0, pdHigh = +p.pdSel === 1, chopN = Math.max(1, R(+p.chopN)), useBtc = +p.useBtc !== 0;
  const recl = Math.max(1, R(+p.recl)), chWave = +p.chM === 0, waveN = Math.max(2, R(+p.waveN)), sL = Math.max(1, R(+p.swL)), mssN = Math.max(3, R(+p.mssN)), pdTol = +p.pdTol, fvgMin = +p.fvgMin, entMid = +p.entM === 1, fillN = Math.max(1, R(+p.fillN)), usePdPool = +p.pdPool !== 0;
  const oppBlk = +p.oppBlk !== 0, oppN = Math.max(1, R(+p.oppN)), capTp = +p.capTp !== 0, stackN = Math.max(2, R(+p.stackN)), showPoi = +p.showPoi !== 0, modeSel = R(+p.modeSel), poiOne = +p.poiOne !== 0, maxRe = Math.max(1, R(+p.maxRe)),
    slowBe = +p.slowBe !== 0, slowN = Math.max(2, R(+p.slowN)), slowR = +p.slowR, useInv = +p.useInv !== 0, useTl = +p.useTl !== 0, useIdm = +p.useIdm !== 0, tgtN = Math.max(10, R(+p.tgtN));
  const ctFix = +p.ctTgt === 1, ctR = +p.ctR || 2, minRRct = p.minRRct == null ? 1.5 : +p.minRRct, maxFeeR = +p.maxFeeR || 0, minKeep = +p.minKeep || 0;
  const slBuf = +p.slBuf, minMult = +p.minMult, minTp = +p.minTp, minRR = +p.minRR, tp1Pct = +p.tp1Pct, beMove = +p.beMove !== 0, feePct = +p.fee;
  const maxDay = Math.max(1, R(+p.maxDay)), timeEx = +p.timeEx !== 0, maxLoss = Math.max(1, R(+p.maxLoss)), pumpBlk = +p.pumpBlk !== 0;
  const showBg = +p.bg !== 0, showPools = +p.pools !== 0, showTbl = +p.tbl !== 0, showSkip = +p.skip !== 0, full = +p.tblM === 1, showZn = +p.zn !== 0, showStr = +p.str !== 0, showSwDot = +p.swDot !== 0;
  const MODE = ['둘 다 (킬존 스윕 + POI 안 스윕)', 'POI 집중 (POI 안 스윕만, 종일)', '세션 (킬존 스윕만)'][modeSel] || '';
  /* ── 상위 프레임 ── */
  let wait = false; const G = (tf, lim) => { const r = htfBars(c, tf, cSec, v, lim); if(r.wait) wait = true; return r.bars };
  const Bb = G(biasTf, 1000), Bc = chopTf === biasTf ? Bb : G(chopTf, 1000), Bp = poiTf === biasTf ? Bb : poiTf === chopTf ? Bc : G(poiTf, 1000), Bd = G('1d', 1000),
    B5 = 300 % cSec === 0 ? htfBars(c, '5m', cSec, null, 0).bars : G('5m', 300), Bh = biasTf === '1h' ? Bb : chopTf === '1h' ? Bc : poiTf === '1h' ? Bp : G('1h', 1000);
  const Hb = fHtf(Bb, hSw, rngN), Hc = Bc === Bb ? Hb : fHtf(Bc, hSw, rngN), PZ = poiZ(Bp, 10, poiOne, stackN), DA = atrOf(Bd, 14);
  const R5 = B5.map((b, k) => { if(k < 11) return null; let s = 0; for(let q = k - 11; q <= k; q++) s += (B5[q].high - B5[q].low) / B5[q].close; return s / 12 });
  const cv = [0]; Bh.forEach((b, k) => cv.push(cv[k] + (+b.volume || 0)));
  const HX = Bh.map((b, k) => { const s24 = k >= 23 ? cv[k + 1] - cv[k - 23] : null, s192 = k >= 191 ? cv[k + 1] - cv[k - 191] : null;
    return { chg: k >= 24 ? b.close / Bh[k - 24].close - 1 : null, vx: s24 != null && s192 != null && s192 - s24 > 0 ? s24 * 7 / (s192 - s24) : null } });
  const isBtc = !!(v && v.sym && /^BTC/.test(v.sym));
  let Ht = null, it = null; if(useBtc && !isBtc && v && v.market !== 'hl'){ const rows = hist('futures', 'BTCUSDT', biasTf, v, 1000); if(rows == null) wait = true; else if(rows.length){ Ht = fHtf(rows, hSw, rngN); it = prevIdx(rows, SEC[biasTf], c) } }
  const ib = prevIdx(Bb, SEC[biasTf], c), ic = prevIdx(Bc, SEC[chopTf], c), ip = prevIdx(Bp, SEC[poiTf], c), id = prevIdx(Bd, 86400, c), i5 = closedIdx(B5, 300, c, cSec), ih = closedIdx(Bh, 3600, c, cSec);
  const atr = atrOf(c, 14);
  /* ── 스윕 감지 (꼬리로 넘고 종가는 다시 안쪽). 레벨마다 상태를 따로 가져요 ── */
  const mkSw = lo => { let ext = null, b0 = null, used = false; return (i, b, lvl, act, nd) => { let hit = false, hx = null;
    if(nd){ ext = null; b0 = null; used = false }
    if(lvl != null && !used){ const over = lo ? b.low < lvl : b.high > lvl;
      if(!act){ if(over) used = true }
      else { if(over){ if(ext == null) b0 = i; ext = ext == null ? (lo ? b.low : b.high) : lo ? Math.min(ext, b.low) : Math.max(ext, b.high) }
        if(ext != null){ if(lo ? b.close > lvl : b.close < lvl){ hit = true; hx = ext; used = true; ext = null; b0 = null } else if(i - b0 >= recl - 1){ used = true; ext = null; b0 = null } } } }
    return [hit, hx] } };
  const swAL = mkSw(true), swAH = mkSw(false), swLL = mkSw(true), swLH = mkSw(false), swPL = mkSw(true), swPH = mkSw(false);
  /* ── 상태 ── */
  let asiaH = null, asiaL = null, lonH = null, lonL = null, asiaDone = false, lonDone = false;
  let upRun = 0, upRunHi = null, waveHi = null, dnRun = 0, dnRunLo = null, waveLo = null, lastPH = null, lastPL = null;
  let pl1 = null, pl2 = null, pl1B = null, pl2B = null, ph1 = null, ph2 = null, ph1B = null, ph2B = null, tlLoUsed = false, tlHiUsed = false, idLoUsed = false, idHiUsed = false;
  const past = [];   /* 끝난 거래 (지난 성적용, js/sighist.js) */
  let stt = 0, dir = 0, ct = false, sName = '', sPool = 0, sEnt = 0, sPoi = false, sKz = false, sZone = null, sCtx = 0, lastZone = null, zoneCnt = 0, zOb = null, hBar = null, mfe = 0,
    sExt = null, tMid = NaN, tOpp = NaN, chLvl = null, chLim = null, legX = null, sBar = null, mBar = null, fBar = null, zTop = null, zBot = null, zKind = '',
    ent = null, sl = null, curSL = null, risk = null, tp1 = null, tp2 = null, mult = null, widened = false, tp1Hit = false, real = 0;
  const rejN = [], rejC = [], rej = k => { const x = rejN.indexOf(k); if(x < 0){ rejN.push(k); rejC.push(1) } else rejC[x]++ };
  let nSw = 0, nSet = 0, nFil = 0, nDay = 0, nDays = 0, dayLoss = 0, dayStop = false, nT = 0, nW = 0, sumR = 0, sumWin = 0, sumLoss = 0;
  let sumStop = 0, sumMult = 0, nMult = 0; const t0 = c[0].time;
  const cN = new Array(20).fill(0), cW = new Array(20).fill(0), cR = new Array(20).fill(0), eN = [0, 0, 0, 0], eR = [0, 0, 0, 0];
  const boxes = [], lines = [], texts = [], marks = [], dots = [], ev = {}, bgs = [], segs = {}, poolLines = [];
  let pl = null, planTxt = '', bgCur = null;
  /* 유동성 선: 값이 이어지는 동안 한 줄 (파인의 plot.style_linebr) */
  const seg = (k, val, t, col, a) => { const s = segs[k]; if(val == null || !fin(val)){ segs[k] = null; return } if(s && s.p === val){ s.t2 = t; return } segs[k] = { t1: t, t2: t, p: val, col, a, w: 1, key: k }; poolLines.push(segs[k]) };
  let h4Dir = null, h1Dir = null, btcDir = null, biasDir = 0, chop = false, h4Mid = null, pdh = null, pdl = null, dAtr = null, avgR5 = null, chg24 = null, volX24 = null, pump = false, poiBT = null, poiBB = null, poiST = null, poiSB = null, npBT = null, npBB = null, npST = null, npSB = null, poiBI = null, poiSI = null;
  const DBG = Array.isArray(p._dbg) ? p._dbg : null;   /* 교차 확인용 기록 (테스트에서만) */
  let inAsia = false, inLonW = false, inNyW = false, inSb = false, inLunch = false, inNyPm = false;
  for(let i = 0; i < n; i++){ const b = c[i], t = b.time, h = kstH(t), nd = i > 0 && Math.floor(t / 86400) !== Math.floor(c[i - 1].time / 86400);
    /* 상위 프레임 값 (직전 마감 봉) */
    const hb = ib[i] >= 0 ? Hb[ib[i]] : null, hc = ic[i] >= 0 ? Hc[ic[i]] : null; h4Dir = hb ? hb.d : null; h1Dir = hc ? hc.d : null;
    const h4Hi = hb ? hb.hi : null, h4Lo = hb ? hb.lo : null, h1Hi = hc ? hc.hi : null, h1Lo = hc ? hc.lo : null, h1Fl = hc ? hc.fl : null;
    const dd = id[i]; pdh = dd >= 0 ? Bd[dd].high : null; pdl = dd >= 0 ? Bd[dd].low : null; dAtr = dd >= 0 ? DA[dd] : null; const pdm = fin(pdh) && fin(pdl) ? (pdh + pdl) / 2 : null;
    avgR5 = i5[i] >= 0 ? R5[i5[i]] : null; const hx = ih[i] >= 0 ? HX[ih[i]] : null; chg24 = hx ? hx.chg : null; volX24 = hx ? hx.vx : null;
    h4Mid = pdHigh ? (fin(h4Hi) && fin(h4Lo) ? (h4Hi + h4Lo) / 2 : null) : (fin(h1Hi) && fin(h1Lo) ? (h1Hi + h1Lo) / 2 : null);
    const pz = ip[i] >= 0 ? PZ[ip[i]] : null; poiBT = pz ? pz.bT : null; poiBB = pz ? pz.bB : null; poiST = pz ? pz.sT : null; poiSB = pz ? pz.sB : null; npBT = pz ? pz.nbT : null; npBB = pz ? pz.nbB : null; npST = pz ? pz.nsT : null; npSB = pz ? pz.nsB : null; poiBI = pz ? pz.bI : null; poiSI = pz ? pz.sI : null;
    pump = fin(chg24) && fin(volX24) && chg24 >= 0.05 && volX24 >= 3; chop = fin(h1Fl) && h1Fl >= chopN;
    btcDir = Ht && it[i] >= 0 ? Ht[it[i]].d : null; const btcOkL = isBtc || !useBtc || btcDir === 1, btcOkS = isBtc || !useBtc || btcDir === -1;
    biasDir = chop ? 0 : h4Dir === 1 && btcOkL ? 1 : h4Dir === -1 && btcOkS ? -1 : 0;
    /* 세션과 유동성 풀 (한국 시간). 하루 기준은 거래소 일봉 (UTC 0시 = 한국 9시) */
    inAsia = inSes(h, p.aS, p.aE); inLonW = inSes(h, p.lwS, p.lwE); const inLonR = inSes(h, p.lrS, p.lrE); inNyW = inSes(h, p.nwS, p.nwE); inSb = inSes(h, p.sbS, p.sbE); const inFlat = inSes(h, p.fS, p.fE); inLunch = inSes(h, 19, 21); inNyPm = inSes(h, 3.5, 6);
    if(nd){ asiaH = asiaL = lonH = lonL = null; asiaDone = lonDone = false }
    if(inAsia){ asiaH = asiaH == null ? b.high : Math.max(asiaH, b.high); asiaL = asiaL == null ? b.low : Math.min(asiaL, b.low) } else if(asiaH != null) asiaDone = true;
    if(inLonR){ lonH = lonH == null ? b.high : Math.max(lonH, b.high); lonL = lonL == null ? b.low : Math.min(lonL, b.low) } else if(lonH != null) lonDone = true;
    const asiaMid = asiaH != null ? (asiaH + asiaL) / 2 : null, lonMid = lonH != null ? (lonH + lonL) / 2 : null;
    /* CHoCH 기준선: 반대 색 캔들 waveN개 이상이 한 파동, 그 파동의 고점/저점 */
    if(b.close > b.open){ upRun++; upRunHi = upRun === 1 ? b.high : Math.max(upRunHi, b.high) } else { if(upRun >= waveN) waveHi = Math.max(upRunHi, b.high); upRun = 0 }
    if(b.close < b.open){ dnRun++; dnRunLo = dnRun === 1 ? b.low : Math.min(dnRunLo, b.low) } else { if(dnRun >= waveN) waveLo = Math.min(dnRunLo, b.low); dnRun = 0 }
    const pvH = pivH(c, i, sL), pvL = pivL(c, i, sL); if(pvH != null) lastPH = pvH; if(pvL != null) lastPL = pvL;
    /* 세션 풀 스윕 */
    const actLon = inLonW && asiaDone, actNy = inNyW && lonDone;
    const [bAsia, xAsiaL] = swAL(i, b, asiaDone ? asiaL : null, actLon, nd), [sAsia, xAsiaH] = swAH(i, b, asiaDone ? asiaH : null, actLon, nd),
      [bLon, xLonL] = swLL(i, b, lonDone ? lonL : null, actNy, nd), [sLon, xLonH] = swLH(i, b, lonDone ? lonH : null, actNy, nd),
      [bPd, xPdl] = swPL(i, b, pdl, actNy && usePdPool, nd), [sPd, xPdh] = swPH(i, b, pdh, actNy && usePdPool, nd);
    let swDir = 0, swExt = null, swLvl = null, swMid = null, swOpp = null, swName = '', swPool = 0;
    if(bPd){ swDir = 1; swExt = xPdl; swLvl = pdl; swMid = pdm; swOpp = pdh; swName = '전일 저점(PDL)'; swPool = 2 }
    else if(bLon){ swDir = 1; swExt = xLonL; swLvl = lonL; swMid = lonMid; swOpp = lonH; swName = '런던 저점'; swPool = 1 }
    else if(bAsia){ swDir = 1; swExt = xAsiaL; swLvl = asiaL; swMid = asiaMid; swOpp = asiaH; swName = '아시아 저점'; swPool = 0 }
    const anyBear = sPd || sLon || sAsia;
    if(anyBear && swDir === 1) swDir = 0;
    else if(sPd){ swDir = -1; swExt = xPdh; swLvl = pdh; swMid = pdm; swOpp = pdl; swName = '전일 고점(PDH)'; swPool = 2 }
    else if(sLon){ swDir = -1; swExt = xLonH; swLvl = lonH; swMid = lonMid; swOpp = lonL; swName = '런던 고점'; swPool = 1 }
    else if(sAsia){ swDir = -1; swExt = xAsiaH; swLvl = asiaH; swMid = asiaMid; swOpp = asiaL; swName = '아시아 고점'; swPool = 0 }
    /* 추가 스윕: 추세선 유동성, 내부 고·저 (세션 풀 스윕이 없는 봉에서만) */
    if(pvL != null){ pl2 = pl1; pl2B = pl1B; pl1 = pvL; pl1B = i - sL; tlLoUsed = false; idLoUsed = false }
    if(pvH != null){ ph2 = ph1; ph2B = ph1B; ph1 = pvH; ph1B = i - sL; tlHiUsed = false; idHiUsed = false }
    const tlLo = pl2 != null && pl1 > pl2 && pl1B !== pl2B ? pl1 + (pl1 - pl2) / (pl1B - pl2B) * (i - pl1B) : null;
    const tlHi = ph2 != null && ph1 < ph2 && ph1B !== ph2B ? ph1 + (ph1 - ph2) / (ph1B - ph2B) * (i - ph1B) : null;
    const kzNow = inLonW || inNyW, inBPoi = poiBT != null && b.low <= poiBT && b.close >= poiBB, inSPoi = poiSB != null && b.high >= poiSB && b.close <= poiST;
    const lwN = loN(c, i, oppN), hgN = hiN(c, i, oppN), nearBPoi = npBT != null && lwN != null && lwN <= npBT && b.close >= npBB, nearSPoi = npSB != null && hgN != null && hgN >= npSB && b.close <= npST;
    const actLo = modeSel === 2 ? kzNow : modeSel === 1 ? inBPoi : kzNow || inBPoi, actHi = modeSel === 2 ? kzNow : modeSel === 1 ? inSPoi : kzNow || inSPoi;
    const tlLoSw = useTl && actLo && !tlLoUsed && tlLo != null && b.low < tlLo && b.close > tlLo, tlHiSw = useTl && actHi && !tlHiUsed && tlHi != null && b.high > tlHi && b.close < tlHi;
    const idLoSw = useIdm && actLo && !idLoUsed && pl1 != null && b.low < pl1 && b.close > pl1, idHiSw = useIdm && actHi && !idHiUsed && ph1 != null && b.high > ph1 && b.close < ph1;
    const rngHi = hiN(c, i, tgtN), rngLo = loN(c, i, tgtN), sessAny = bPd || bLon || bAsia || anyBear, xBull = tlLoSw || idLoSw, xBear = tlHiSw || idHiSw;
    if(!sessAny && xBull && !xBear){ swDir = 1; swExt = b.low; swLvl = tlLoSw ? tlLo : pl1; swOpp = rngHi; swMid = rngHi != null ? (b.low + rngHi) / 2 : null; swName = tlLoSw ? '추세선 유동성' : '내부 저점(IDM)'; swPool = tlLoSw ? 3 : 4 }
    if(!sessAny && xBear && !xBull){ swDir = -1; swExt = b.high; swLvl = tlHiSw ? tlHi : ph1; swOpp = rngLo; swMid = rngLo != null ? (b.high + rngLo) / 2 : null; swName = tlHiSw ? '추세선 유동성' : '내부 고점(IDM)'; swPool = tlHiSw ? 3 : 4 }
    if(tlLoSw) tlLoUsed = true; if(tlHiSw) tlHiUsed = true; if(idLoSw) idLoUsed = true; if(idHiSw) idHiUsed = true;
    if(nd){ nDay = 0; nDays++; dayLoss = 0; dayStop = false }
    const legN = stt === 1 || stt === 2 ? Math.min(Math.max(i - sBar, 0), 60) : 0, mz = atr[i] != null ? fvgMin * atr[i] : null;
    let res = null, endWhy = '', endKind = 0, cancelWhy = '', planNow = false, mktNow = false, evSetup = false, evFill = false;
    const feeR = !fin(risk) || risk === 0 ? 0 : feePct / 100 * ent / risk, single = tp1 === tp2 || tp1Pct >= 100 || tp1Pct <= 0, w1 = single ? 1 : tp1Pct / 100;
    /* ── 4: 보유 중 ── */
    if(stt === 4){ mfe = Math.max(mfe, dir === 1 ? b.high - ent : ent - b.low);
      const hitSL = dir === 1 ? b.low <= curSL : b.high >= curSL, hitT1 = !tp1Hit && (dir === 1 ? b.high >= tp1 : b.low <= tp1), hitT2 = dir === 1 ? b.high >= tp2 : b.low <= tp2, r1 = Math.abs(tp1 - ent) / risk, r2 = Math.abs(tp2 - ent) / risk;
      if(hitSL){ const slR = (dir === 1 ? curSL - ent : ent - curSL) / risk; res = real + (1 - (tp1Hit ? w1 : 0)) * slR - feeR; endWhy = tp1Hit ? (slR >= 0 ? '1차 익절 후 본절 청산' : '1차 익절 후 손절') : '손절'; endKind = tp1Hit ? 1 : 0 }   /* 같은 봉에서 손절과 익절이 겹치면 손절 (보수적) */
      else { if(hitT1){ tp1Hit = true; if(single){ res = r1 - feeR; endWhy = '목표 도달'; endKind = 2 } else { real = w1 * r1; if(beMove){ curSL = ent; if(pl) pl.lS.p = ent } } }
        if(res == null && tp1Hit && hitT2){ res = real + (1 - w1) * r2 - feeR; endWhy = '2차 목표 도달'; endKind = 2 }
        if(res == null && inFlat && timeEx){ const cr = (dir === 1 ? b.close - ent : ent - b.close) / risk; res = real + (1 - (tp1Hit ? w1 : 0)) * cr - feeR; endWhy = '시간 청산'; endKind = 3 } } }
    /* 느린 진행 → 본절 (수익 중일 때만) */
    if(stt === 4 && res == null && slowBe && !tp1Hit && curSL !== ent && i - hBar >= slowN && mfe < slowR * risk && (dir === 1 ? b.close > ent : b.close < ent)){ curSL = ent; if(pl) pl.lS.p = ent; planTxt += '\n느린 진행 → 손절을 본절로 이동' }
    /* ── 3: 지정가 대기 ── */
    if(stt === 3){ const filled = dir === 1 ? b.low <= ent : b.high >= ent, missed = dir === 1 ? b.high >= tp2 : b.low <= tp2;
      if(filled){ stt = 4; evFill = true; tp1Hit = false; real = 0; curSL = sl; hBar = i; mfe = 0; if(dir === 1 ? b.low <= sl : b.high >= sl){ res = -1 - feeR; endWhy = '손절 (진입한 봉에서)' } }
      else if(missed) cancelWhy = '리테스트 없이 목표 도달 (놓침)';
      else if(i - fBar >= fillN) cancelWhy = '리테스트 시간 초과';
      else if(inFlat && timeEx) cancelWhy = '진입 시간 종료';
      else { legX = dir === 1 ? Math.max(legX, b.high) : Math.min(legX, b.low); tp1 = fTp1(dir, ent, legX, tMid, tp2, minTp / 100 * ent); if(pl) pl.l1.p = tp1 } }   /* 진입 전 고점/저점이 갱신되면 1차 목표도 따라가요 */
    /* ── 2: CHoCH 다음 봉에서 FVG 확인, 없으면 OB ── */
    if(stt === 2){ legX = dir === 1 ? Math.max(legX, b.high) : Math.min(legX, b.low);
      const F = dir === 1 ? fvgUp(c, i, legN, mz) : fvgDn(c, i, legN, mz), O = F ? null : dir === 1 ? obUp(c, i, legN) : obDn(c, i, legN);
      if(F){ zTop = F.t; zBot = F.b; zKind = 'FVG'; zOb = F.o; planNow = true } else if(O){ zTop = O.t; zBot = O.b; zKind = 'OB'; zOb = null; planNow = true } else cancelWhy = 'CHoCH 다리에 FVG/OB 없음' }
    /* ── 1: 스윕 후 CHoCH 대기 ── */
    if(stt === 1){ legX = dir === 1 ? Math.max(legX, b.high) : Math.min(legX, b.low);
      const backOut = dir === 1 ? b.close < sExt : b.close > sExt;   /* 스윕 끝(이전까지 가장 깊은 꼬리)을 몸통으로 넘어야 이탈 */
      if(dir === 1 && b.low < sExt) sExt = b.low; if(dir === -1 && b.high > sExt) sExt = b.high;
      const choch = dir === 1 ? b.close > chLvl : b.close < chLvl, inHalf = dir === 1 ? b.close <= chLim : b.close >= chLim;
      if(backOut) cancelWhy = '스윕 끝 밖에서 몸통 마감 (이탈)';
      else if(choch && !inHalf) cancelWhy = 'CHoCH가 50% 바깥 (손익비 나쁨)';
      else if(choch){ mBar = i; const F = dir === 1 ? fvgUp(c, i, legN, mz) : fvgDn(c, i, legN, mz); if(F){ zTop = F.t; zBot = F.b; zKind = 'FVG'; zOb = F.o; planNow = true } else stt = 2 }
      else { const IV = useInv && inHalf ? (dir === 1 ? fvgDn(c, i, 30, mz) : fvgUp(c, i, 30, mz)) : null;
        if(IV && (dir === 1 ? b.close > IV.t && c[i - 1].close <= IV.t && IV.b > sExt : b.close < IV.b && c[i - 1].close >= IV.b && IV.t < sExt)){ mBar = i; zTop = IV.t; zBot = IV.b; zKind = '역FVG'; zOb = null; mktNow = true; planNow = true }   /* 되돌림 중의 반대 FVG를 몸통으로 뚫고 마감 → 그 마감에 바로 진입 */
        else if(i - sBar >= mssN) cancelWhy = 'CHoCH 없음 (시간 초과)' } }
    /* ── 진입 계획 ── */
    if(planNow){ ent = mktNow ? b.close : entMid ? (zTop + zBot) / 2 : dir === 1 ? zTop : zBot;
      const entOk = mktNow || (dir === 1 ? ent < b.close : ent > b.close);
      /* FVG로 진입하면 FVG가 OB까지 다 채워질 수 있으므로 손절은 OB와 스윕 끝 중 더 바깥 */
      const slBase = mktNow ? sExt : dir === 1 ? Math.min(sExt, zOb != null ? zOb : zBot) : Math.max(sExt, zOb != null ? zOb : zTop), av = nz(atr[i]);
      const slRaw = dir === 1 ? slBase - slBuf * av : slBase + slBuf * av, minD = avgR5 == null ? 0 : minMult * avgR5 * ent, d0 = Math.abs(ent - slRaw);
      widened = d0 < minD; risk = Math.max(d0, minD); sl = dir === 1 ? ent - risk : ent + risk; mult = !fin(avgR5) || avgR5 === 0 ? null : risk / (avgR5 * ent);
      tp2 = ct ? (ctFix ? (dir === 1 ? ent + ctR * risk : ent - ctR * risk) : tMid) : tOpp;
      if(capTp && dir === -1 && npBT != null && npBT < ent && npBT > tp2) tp2 = npBT;
      if(capTp && dir === 1 && npSB != null && npSB > ent && npSB < tp2) tp2 = npSB;
      const g2 = dir === 1 ? tp2 - ent : ent - tp2; tp1 = fTp1(dir, ent, legX, tMid, tp2, minTp / 100 * ent);
      if(!entOk) cancelWhy = '가격이 이미 진입 자리 아래/위로 지나감';
      else if(!fin(g2) || !fin(risk) || risk <= 0) cancelWhy = '자료 부족 (상위 프레임·ATR 준비 중)';
      else if(maxFeeR > 0 && feePct / 100 * ent / risk * 100 > maxFeeR) cancelWhy = `손절이 너무 좁아 수수료 과다 (${pc(risk / ent)})`;
      else if(minKeep > 0 && mult != null && mult < minKeep) cancelWhy = `손절이 흔들림 폭보다 좁음 (${nf(mult, 1)}배)`;
      else if(g2 < minTp / 100 * ent) cancelWhy = `익절 폭 부족 (${nf(minTp, 4)}% 미만)`;
      else if(g2 / risk < (ct ? minRRct : minRR)) cancelWhy = `${ct ? '역추세 손익비 부족' : '손익비 부족'} (${nf(g2 / risk, 1)}R)`;
      else { stt = mktNow ? 4 : 3; sEnt = mktNow ? 1 : 0; fBar = i; evSetup = true;
        if(mktNow){ evFill = true; tp1Hit = false; real = 0; curSL = sl; hBar = i; mfe = 0 }
        const rr1 = Math.abs(tp1 - ent) / risk, rr2 = g2 / risk, fR = feePct / 100 * ent / risk, L = dir === 1 ? '롱' : '숏';
        planTxt = `${L} 셋업 · ${sName} 스윕 → CHoCH → ${zKind}`;
        if(ct) planTxt += '\n역추세라 목표는 레인지 50%까지만';
        planTxt += `\n진입 ${px(ent, v)}${mktNow ? ' (시장가, 역FVG 몸통 관통)' : ` (지정가, ${zKind})`}`;
        planTxt += `\n손절 ${px(sl, v)} (${pc(risk / ent)}, 5분봉 평균 폭의 ${nf(mult, 1)}배)`;
        if(widened) planTxt += '\n  구조상 손절이 너무 좁아 최소 폭으로 넓혔습니다';
        if(tp1 !== tp2) planTxt += `\n1차 ${px(tp1, v)} (${nf(rr1, 1)}R) → 일부 익절 + 본절`;
        planTxt += `\n${tp1 !== tp2 ? '2차 ' : '목표 '}${px(tp2, v)} (${nf(rr2, 1)}R, ${pc(g2 / ent)})`;
        planTxt += `\n본전에 필요한 승률 ${nf((1 + fR) / (rr2 + 1) * 100, 0)}% (수수료 포함)`;
        planTxt += `\n${fTxt} ${dirT(h4Dir)} · ${cTxt} ${dirT(h1Dir)}${isBtc || !useBtc ? '' : ' · BTC ' + dirT(btcDir)}`;
        /* 차트를 가리지 않는 표시: 진입 봉부터 얇은 선, 옅은 구역 */
        const u = dir === 1 ? 'u' : 'd', t2 = c[Math.min(i + 1, n - 1)].time;
        pl = { zone: { t1: c[Math.max(0, i - 2)].time, t2, hi: Math.max(zTop, zBot), lo: Math.min(zTop, zBot), col: u, a: .06 },
          lE: { t1: t, t2, p: ent, col: u, a: .8, w: 1 }, lS: { t1: t, t2, p: sl, col: dir === 1 ? 'd' : 'u', a: .7, w: 1, dash: true },
          l1: { t1: t, t2, p: tp1, col: u, a: .6, w: 1, dot: true }, l2: { t1: t, t2, p: tp2, col: u, a: .7, w: 1, dash: true },
          bTP: showZn ? { t1: t, t2, hi: Math.max(tp2, ent), lo: Math.min(tp2, ent), col: 'u', a: .06 } : null, bSL: showZn ? { t1: t, t2, hi: Math.max(ent, sl), lo: Math.min(ent, sl), col: 'd', a: .06 } : null,
          info: { time: t, price: dir === 1 ? b.high : b.low, up: dir === 1, text: 'ⓘ', col: u, tip: planTxt, off: 2 } };
        boxes.push(pl.zone); if(pl.bTP) boxes.push(pl.bTP, pl.bSL); lines.push(pl.lE, pl.lS, pl.l1, pl.l2); texts.push(pl.info); nSet++;
        if(showStr){ texts.push({ time: c[sBar].time, price: dir === 1 ? c[sBar].low : c[sBar].high, up: dir !== 1, text: 's', col: GY, tip: sName + ' 스윕 (꼬리로 넘고 안쪽 마감)', off: 12 }); lines.push({ t1: c[sBar].time, t2: c[mBar].time, p: chLvl, col: u, a: .4, w: 1, dot: true }) } } }
    /* ── 새 스윕 → 셋업 시작 (세션 풀 스윕이 나오면 아직 진입 전인 추세선·내부 스윕 셋업은 양보) ── */
    if((stt === 1 || stt === 2) && swDir !== 0 && swPool <= 2 && sPool >= 3 && !cancelWhy && !planNow) stt = 0;
    const startOk = stt === 0 && swDir !== 0 && !cancelWhy && res == null && !dayStop && !(inFlat && timeEx);
    if(startOk && nDay >= maxDay) rej(`하루 최대 진입 ${maxDay}회 도달`);
    if(startOk && nDay < maxDay){ nSw++;
      const inPoi = swDir === 1 ? poiBT != null && swExt <= poiBT && b.close >= poiBB : poiSB != null && swExt >= poiSB && b.close <= poiST, okPoi = modeSel !== 1 || inPoi, zid = swDir === 1 ? poiBI : poiSI;
      const okOpp = !oppBlk || (swDir === 1 ? !nearSPoi : !nearBPoi), okRe = !inPoi || lastZone == null || zid !== lastZone || zoneCnt < maxRe;
      const okDir = dirBoth || swDir === biasDir, okPump = !(pumpBlk && pump && swDir === 1), okZone = !usePD || swDir !== biasDir || h4Mid == null || (swDir === 1 ? swExt < h4Mid : swExt > h4Mid);
      /* 50% 기준: 스윕 끝~반대편 유동성과 직전 다리(최근 tgtN봉의 고점 → 스윕 끝) 중 더 넓은 쪽 */
      const limS = swOpp == null ? NaN : swExt + pdTol / 100 * (swOpp - swExt), limL = swDir === 1 ? (rngHi == null ? null : swExt + pdTol / 100 * (rngHi - swExt)) : (rngLo == null ? null : swExt - pdTol / 100 * (swExt - rngLo));
      const lim = limL == null ? limS : swDir === 1 ? Math.max(limS, limL) : Math.min(limS, limL), cWv = swDir === 1 ? waveHi : waveLo, cP = swDir === 1 ? lastPH : lastPL;
      const wOk = chWave && cWv != null && (swDir === 1 ? cWv > b.close && cWv <= lim : cWv < b.close && cWv >= lim), pOk = cP != null && (swDir === 1 ? cP > b.close && cP <= lim : cP < b.close && cP >= lim);
      if(okDir && okPump && okZone && okPoi && okOpp && okRe && (wOk || pOk)){ stt = 1; dir = swDir; ct = swDir !== biasDir; sPoi = inPoi; sKz = kzNow; sZone = inPoi ? zid : null; sName = swName; sPool = swPool;
        sExt = swExt; tMid = nz(swMid); tOpp = nz(swOpp); chLvl = wOk ? cWv : cP; chLim = lim; legX = swDir === 1 ? b.high : b.low; sBar = i;
        const pdOkS = h4Mid == null || (swDir === 1 ? swExt < h4Mid : swExt > h4Mid); sCtx = biasDir === 0 ? 3 : swDir === biasDir ? 0 : pdOkS ? 1 : 2 }
      else { /* CHoCH 기준선 탈락의 세부 이유 */
        const cWvOk = chWave && cWv != null, cPvOk = cP != null, cBrk = (cWvOk && (swDir === 1 ? b.close >= cWv : b.close <= cWv)) || (cPvOk && (swDir === 1 ? b.close >= cP : b.close <= cP)), cInL = fin(lim) && (swDir === 1 ? b.close <= lim : b.close >= lim);
        const chWhy = cBrk ? (cInL ? 'CHoCH선을 복귀 봉이 이미 돌파 (50% 안)' : 'CHoCH선을 복귀 봉이 이미 돌파 (50% 밖)') : cWvOk || cPvOk ? 'CHoCH선이 50% 바깥 (너무 멂)' : 'CHoCH선 없음';
        const why = !okDir ? '상위 방향과 반대' : !okPump ? '급등 코인 롱 금지' : !okZone ? (swDir === 1 ? '디스카운트가 아님' : '프리미엄이 아님') : !okPoi ? '상위 POI 밖' : !okOpp ? (swDir === 1 ? '상위 저항 구역에서 롱' : '상위 지지 구역에서 숏') : !okRe ? `같은 POI 진입 ${maxRe}회 초과` : chWhy;
        rej(why); if(showSkip) texts.push({ time: t, price: swExt, up: swDir !== 1, text: '×', col: GY, tip: `${swName} 스윕, 건너뜀: ${why}` }) } }
    /* ── 취소 ── */
    if(cancelWhy){ rej(cancelWhy.split(' (')[0]);
      if(stt === 3 && pl){ [pl.zone, pl.bTP, pl.bSL, pl.lE, pl.lS, pl.l1, pl.l2].forEach(o => { if(o) o.del = true }); pl.info.text = '×'; pl.info.col = GY; pl.info.tip = planTxt + '\n\n취소: ' + cancelWhy }
      else if(showSkip) texts.push({ time: t, price: dir === 1 ? b.low : b.high, up: dir !== 1, text: '×', col: GY, tip: `${sName} 스윕 셋업 취소: ${cancelWhy}` });
      stt = 0 }
    /* ── 종료 ── */
    if(res != null){ nT++; sumR += res; past.push({ t0: c[hBar].time, t, d: dir, e: ent, rk: risk, g: res + feeR, tp: tp2, nm: '' }); if(res > 0){ nW++; sumWin += res; dayLoss = 0 } else { sumLoss += -res; dayLoss++ }
      if(dayLoss >= maxLoss) dayStop = true;
      sumStop += risk / ent; if(mult != null){ sumMult += mult; nMult++ }
      [sPool, dir === 1 ? 5 : 6, 7 + sEnt, sPoi ? 9 : 10, sKz ? 11 : 12, 13 + sCtx, ...(mult == null ? [] : [mult < 1 ? 17 : mult < 2 ? 18 : 19])].forEach(k => { cN[k]++; cR[k] += res; if(res > 0) cW[k]++ });
      eN[endKind]++; eR[endKind] += res;
      const rTxt = (res > 0 ? '+' : '') + nf(res, 2) + 'R', tip = planTxt + '\n\n결과: ' + endWhy + ' ' + rTxt + ' (수수료 후)';
      texts.push({ time: t, price: dir === 1 ? b.high : b.low, up: dir === 1, text: rTxt, col: res > 0 ? 'u' : 'd', tip, off: evFill ? 14 : 0 });
      if(pl) pl.info.tip = tip + (dayStop ? '\n연속 손절 한도 도달: 오늘 신호 중단' : '');
      stt = 0 }
    if(evFill && sZone != null){ if(sZone === lastZone) zoneCnt++; else { lastZone = sZone; zoneCnt = 1 } }   /* 같은 POI 진입 횟수 (재진입 제한용) */
    if((stt === 3 || stt === 4) && pl){ pl.lE.t2 = pl.lS.t2 = pl.l1.t2 = pl.l2.t2 = t;
      if(pl.bTP){ pl.bTP.t2 = pl.bSL.t2 = t; if(stt === 4 && curSL === ent){ pl.bSL.hi = pl.bSL.lo = ent } }
      if(stt === 3) pl.zone.t2 = t }
    if(evFill){ nFil++; nDay++; if(pl){ pl.info.time = t; pl.info.price = dir === 1 ? b.high : b.low } }
    /* 타점 표시 (캔들 위·아래) */
    if(evFill){ marks.push({ time: t, price: dir === 1 ? b.low : b.high, d: dir }); sig[i] = dir }
    if(evSetup && !evFill) texts.push({ time: t, price: dir === 1 ? b.low : b.high, up: dir !== 1, text: '◆', col: dir === 1 ? 'u' : 'd' });
    if(showSwDot && swDir !== 0) dots.push({ time: t, price: swDir === 1 ? b.low : b.high, up: swDir !== 1, text: '•', col: MU, off: evFill || evSetup ? 14 : 0 });
    if(evSetup || evFill || res != null){ const sym = v && v.sym ? v.sym : '', L = dir === 1 ? '롱' : '숏', m = [];
      if(evSetup) m.push(`${L} 셋업 (${sym}): 진입 ${px(ent, v)} / 손절 ${px(sl, v)} / 목표 ${px(tp2, v)}`);
      if(evFill) m.push(`${L} 진입 체결 (${sym}): ${px(ent, v)}`);
      if(res != null) m.push(`매매 종료 (${sym}): ${endWhy} ${nf(res, 2)}R`);
      ev[i] = { up: dir === 1, msg: m.join(' · ') } }
    if(DBG) DBG.push([i, swDir, stt, evSetup ? 1 : 0, evFill ? 1 : 0, res == null ? null : +res.toFixed(6), cancelWhy, biasDir, poiBT, poiSB, nSw, nSet]);
    /* 킬존 배경 */
    const bk = !showBg ? null : inSb ? 'sb' : inNyW ? 'ny' : inLonW ? 'lon' : inAsia ? 'asia' : null;
    if(bgCur && bgCur.k !== bk){ bgCur.t2 = t; bgCur = null }
    if(bk && !bgCur){ bgCur = { k: bk, t1: t, t2: t, full: true, col: { sb: FU, ny: PU, lon: BL, asia: OR }[bk], a: bk === 'sb' ? .12 : .07 }; bgs.push(bgCur) } else if(bgCur) bgCur.t2 = t;
    /* 유동성 선 */
    if(showPools){ seg('aH', asiaDone ? asiaH : null, t, OR, .9); seg('aL', asiaDone ? asiaL : null, t, OR, .9); seg('lH', lonDone ? lonH : null, t, BL, .9); seg('lL', lonDone ? lonL : null, t, BL, .9);
      seg('pH', nd ? null : pdh, t, GY, .9); seg('pL', nd ? null : pdl, t, GY, .9); seg('pM', nd ? null : pdm, t, GY, .4) }
  }
  /* ── 화면 마무리 ── */
  const last = c[n - 1], lt = last.time, keep = o => !o.del;
  /* 진행 중인 매매: 선을 오른쪽 끝까지 늘리고 가격 꼬리표 */
  if((stt === 3 || stt === 4) && pl){ [pl.lE, pl.lS, pl.l1, pl.l2].forEach(l => { l.t2 = null });
    pl.lE.label = (stt === 3 ? '대기 ' : '') + '진입 ' + px(ent, v); pl.lS.p = curSL != null && stt === 4 ? curSL : sl; pl.lS.label = (stt === 4 && curSL === ent ? '본절 ' : '손절 ') + px(pl.lS.p, v);
    if(!tp1Hit && tp1 !== tp2) pl.l1.label = '1차 ' + px(tp1, v); pl.l2.label = '목표 ' + px(tp2, v) }
  const outBoxes = bgs.slice(-80).concat(boxes.filter(keep).slice(-150));
  if(showPoi){ const t1 = c[Math.max(0, n - 41)].time;
    if(poiBT != null && poiBB != null) outBoxes.push({ t1, t2: null, hi: poiBT, lo: poiBB, col: 'u', a: .05, border: true, label: '상위 매수 POI' });
    if(poiST != null && poiSB != null) outBoxes.push({ t1, t2: null, hi: poiST, lo: poiSB, col: 'd', a: .05, border: true, label: '상위 매도 POI' }) }
  const PN = { aH:'아시아 고', aL:'아시아 저', lH:'런던 고', lL:'런던 저', pH:'PDH', pL:'PDL' };
  poolLines.forEach(s => { if(segs[s.key] === s && s.t2 === lt){ s.t2 = null; if(PN[s.key]) s.label = PN[s.key] } });
  const outLines = poolLines.filter(s => s.t2 == null || s.t2 >= c[Math.max(0, n - 1500)].time).slice(-120).concat(lines.filter(keep).slice(-200));
  /* ── 방향성 표 ── */
  const panel = [], b = last, fg = WH;
  if(showTbl){
    const biasTxt = chop ? `횡보 (${cTxt} 방향이 자주 뒤집힘) → 쉬기` : biasDir === 1 ? '롱 우위' : biasDir === -1 ? '숏 우위' : h4Dir != null && h4Dir !== 0 ? 'BTC와 방향 불일치 → 관망 (역추세는 50%까지)' : '중립 → 관망';
    panel.push(['종합 방향', wait ? '상위 프레임 봉을 받는 중…' : biasTxt, wait ? GY : biasDir === 1 ? 'u' : biasDir === -1 ? 'd' : fg]);
    panel.push(['구조', `${fTxt} ${dirT(h4Dir)} · ${cTxt} ${dirT(h1Dir)}${isBtc || !useBtc ? '' : ' · BTC ' + dirT(btcDir)} · POI ${TFN[poiTf]}`, fg]);
    const disc = fin(h4Mid) && b.close < h4Mid, pzTxt = pdHigh ? fTxt : cTxt;
    let zTxt = disc ? `디스카운트 (${pzTxt} 50% 아래)` : `프리미엄 (${pzTxt} 50% 위)`; zTxt += biasDir === 1 ? (disc ? ' → 롱 자리' : ' → 눌림 대기') : biasDir === -1 ? (disc ? ' → 반등 대기' : ' → 숏 자리') : '';
    panel.push(['위치', fin(h4Mid) ? zTxt : '-', fg]);
    const pdX = fin(dAtr) && dAtr > 0 ? (pdh - pdl) / dAtr : null, pdTxt = pdX >= 1.3 ? '넓음 → 내부 50%·FVG 타겟 우선' : pdX != null && pdX <= 0.7 ? '좁음 → 한쪽 스윕 후 확장 가능성' : '보통';
    panel.push(['전일 레인지', pdX == null ? '일봉 자료를 받는 중…' : `${nf(pdX, 1)}배 (일봉 ATR 대비) · ${pdTxt}`, fg]);
    let aTxt = '아직 형성 전'; if(asiaH != null){ const aX = fin(dAtr) && dAtr > 0 ? (asiaH - asiaL) / dAtr : NaN; aTxt = (asiaDone ? '' : '형성 중 · ') + (aX <= 0.35 ? '박스권 → 한쪽 끝 스윕 후 반대 끝 타겟' : '추세 → 끝단 오버슈팅 반전 또는 50% 눌림 후 지속') }
    panel.push(['아시아', aTxt, fg]);
    let lTxt = '아직 형성 전'; if(lonH != null && asiaH != null){ const upB = lonH > asiaH, dnB = lonL < asiaL;
      lTxt = upB && dnB ? '아시아 양쪽 모두 건드림 → 뉴욕은 런던 고·저 스윕 감시' : upB ? '아시아 고점 위로 → 뉴욕에서 런던 고점 스윕 반전 또는 눌림 후 지속' : dnB ? '아시아 저점 아래로 → 뉴욕에서 런던 저점 스윕 반전 또는 눌림 후 지속' : '아시아 박스 안 → 뉴욕 오픈 대기' }
    panel.push(['런던', lTxt, fg]);
    panel.push(['지금', inAsia ? '아시아: 레인지 축적, 고·저 기록' : inLonW ? '런던: 아시아 고·저 스윕 → CHoCH 감시' : inLunch ? '런던 런치: 되돌림 구간, 신규 진입 쉬기' : inSb ? '실버 불릿: 스윕 뒤 FVG 타점' : inNyW ? '뉴욕 AM: 런던 고·저, PDH/PDL 스윕 감시' : inNyPm ? '뉴욕 PM: 익절 구간, 다음 날 고·저 체크' : '킬존 밖: 대기', fg]);
    const L = dir === 1 ? '롱' : '숏', sTxt = dayStop ? `연속 손절 ${maxLoss}회 → 오늘 매매 중단` : stt === 1 ? `${sName} 스윕 확인, CHoCH 대기` : stt === 2 ? 'CHoCH 확인, 진입 자리 계산 중' : stt === 3 ? `${L} 지정가 대기 ${px(ent, v)}` : stt === 4 ? `${L} 보유 중 · 손절 ${px(curSL, v)}` : '셋업 없음';
    panel.push(['셋업', sTxt, dayStop ? 'd' : stt >= 3 ? (dir === 1 ? 'u' : 'd') : fg]);
    panel.push(['손절 방식', minMult === 0 ? '구조 손절 (스윕 끝·OB 너머)' + (avgR5 == null ? '' : ' · 참고: 5분봉 평균 폭 ' + pc(avgR5)) : `최소 ${pc(minMult * nz(avgR5))} (5분봉 평균 폭의 ${nf(minMult, 2)}배)`, fg]);
    panel.push(['급등 상태', pump ? `예 (24h ${pc(chg24)}, 거래량 ${nf(volX24, 1)}배) → 추격 롱 금지` : '아니오', pump ? 'd' : fg]);
    panel.push(['지난 신호 성과', nT === 0 ? '신호 없음' : `${nT}건 · 승률 ${nf(nW * 100 / nT, 0)}% · 평균 ${nf(sumR / nT, 2)}R`, nT > 0 && sumR > 0 ? 'u' : nT > 0 ? 'd' : fg]);
    let beTxt = '-'; if(nW > 0 && nT > nW){ const aW = sumWin / nW, aL = sumLoss / (nT - nW); beTxt = `${nf(aL / (aW + aL) * 100, 0)}% (평균 익절 ${nf(aW, 1)}R, 평균 손절 ${nf(aL, 1)}R)` }
    panel.push(['본전 승률', beTxt, fg]);
    panel.push(['신호 흐름', `스윕 ${nSw} → 셋업 ${nSet} → 진입 ${nFil} · 하루 평균 ${nf(nFil / Math.max(nDays, 1), 1)}회`, fg]);
    const cc = rejC.slice(), cn = rejN.slice();
    for(let k = 0; k < 3; k++){ let tx = '-'; if(cc.length){ const mx = Math.max(...cc), ix = cc.indexOf(mx); tx = `${cn[ix]} · ${mx}회`; cc.splice(ix, 1); cn.splice(ix, 1) } panel.push([k === 0 ? '걸러진 이유' : '', tx, GY]) }
    if(full){ const cat = i => cN[i] === 0 ? '없음' : `${cN[i]}건 · 승률 ${nf(cW[i] * 100 / cN[i], 0)}% · 평균 ${nf(cR[i] / cN[i], 2)}R · 합계 ${nf(cR[i], 1)}R`, ccol = i => cN[i] === 0 ? fg : cR[i] > 0 ? 'u' : 'd', ex = i => eN[i] === 0 ? '없음' : `${eN[i]}건 · 합계 ${nf(eR[i], 1)}R`;
      ['아시아 스윕', '런던 스윕', 'PDH/PDL 스윕', '추세선 스윕', '내부(IDM) 스윕', '롱', '숏', '지정가 (FVG/OB)', '역FVG 즉시 진입', '상위 POI 안', '상위 POI 밖', '킬존 안', '킬존 밖', '순추세', '역추세 · 위치 맞음', '역추세 · 위치 반대', '횡보·중립', '손절 1배 미만', '손절 1~2배', '손절 2배 이상'].forEach((nm, i) => { if(nm) panel.push(['└ ' + nm, cat(i), ccol(i)]) });
      panel.push(['평균 손절 폭', nT === 0 ? '-' : pc(sumStop / nT) + (nMult === 0 ? '' : ` · 5분봉 폭의 ${nf(sumMult / nMult, 1)}배`), fg]);
      ['손절', '1차 후 본절', '목표 도달', '시간'].forEach((nm, i) => panel.push(['청산: ' + nm, ex(i), fg]));
      panel.push(['모드', MODE + (slowBe ? ' · 느린 진행 본절 켬' : ''), fg]) }
    { const d8 = x => { const D = new Date((x + 32400) * 1000); return `${String(D.getUTCFullYear()).slice(2)}-${String(D.getUTCMonth() + 1).padStart(2, '0')}-${String(D.getUTCDate()).padStart(2, '0')}` };
      panel.push(['차트', `${v && v.sym ? v.sym + ' · ' : ''}${v && v.tf ? v.tf + ' · ' : ''}${d8(t0)} ~ ${d8(c[n - 1].time)} (${Math.round((c[n - 1].time - t0) / 86400)}일)`, GY]) }
    panel.push(['주의', '수수료 반영, 차트에 불러온 기간만 집계. 검증 전 신호입니다', GY]);
    if(+p.mini) panel.splice(1, 6), panel.splice(2);
  }
  const x = ev[n - 2];
  return { x: [], _sh:{ boxes: outBoxes, lines: outLines, marks: marks.slice(-200), texts: texts.filter(keep).slice(-300).concat(dots.slice(-300)), panel }, _sig: sig,
    _ev: x ? { t: c[n - 2].time, ...x } : null, _hist: () => past,
    _open: () => { if(stt !== 4) return []; const one = tp1 === tp2 || tp1Pct >= 100 || tp1Pct <= 0, w1 = one ? 1 : tp1Pct / 100; return [{ t0: c[hBar].time, d: dir, e: ent, rk: risk, sl: curSL, tp: tp1Hit ? tp2 : tp1, f: tp1Hit ? 1 - w1 : w1, ns: !one && !tp1Hit && beMove ? ent : null, st: tp1Hit ? 1 : 0, rem: tp1Hit ? 1 - w1 : 1, got: tp1Hit ? real : 0, end: null, nm: '' }] },
    _st: { tfOk: true, wait, biasTf, chopTf, poiTf, h4Dir, h1Dir, biasDir, chop, h4Mid, pdh, pdl, poi: { bT: poiBT, bB: poiBB, sT: poiST, sB: poiSB }, asia: [asiaH, asiaL, asiaDone], lon: [lonH, lonL, lonDone],
      stt, dir, ent, sl: curSL != null && stt === 4 ? curSL : sl, tp1, tp2, nSw, nSet, nFil, nT, nW, sumR, rej: rejN.map((k, i) => [k, rejC[i]]), cats: cN.slice(), plan: planTxt } };
}

const evAlert = r => r && r._ev ? { t: r._ev.t, up: r._ev.up, msg: r._ev.msg } : null;
const chips = (ind, v) => { const s = v ? SEC[v.tf] : null; if(v && (!s || s > 900)) return [{ k:'tf:5m', label:'5분봉으로 바꾸기', tip:'이 지표는 1분~15분봉 전용이에요 (5분봉 권장)', hot: true }];
  return [{ k:'more', label:'과거 더 보기', tip:'과거 봉을 더 불러와 지난 신호 성과를 더 길게 봐요' }, { k:'mini', label: +ind.params.mini ? '표 펴기' : '표 접기', tip:'방향성 표를 "종합 방향 · 셋업" 두 줄만 남기거나 다시 펴요' }] };
const chip = async (k, ind, v) => { if(k.startsWith('tf:')){ v.setTf(k.slice(3)); v.app.syncHeader && v.app.syncHeader(); return }
  if(k === 'mini'){ ind.params.mini = +ind.params.mini ? 0 : 1; v.computeInd(ind, true); v.renderLegendInds(); v.app.save(); return }
  if(k === 'more'){ if(v._moreBusy) return; v._moreBusy = true; LC.toast && LC.toast('과거 봉을 더 불러오는 중이에요…', '', 2500); try{ for(let i = 0; i < 2 && !v.noMore; i++) await v.loadMore() }catch(e){} v._moreBusy = false; v.chart.timeScale().scrollToRealTime(); LC.toast && LC.toast(`지금 ${v.candles.length.toLocaleString('en-US')}봉으로 다시 계산했어요`, '', 3000) } };

const P = { aS:10, aE:14, lwS:14, lwE:19, lrS:14, lrE:21, nwS:21, nwE:1, sbS:0, sbE:1, fS:6, fE:9, bg:1,
  dirM:0, hSw:3, rngN:30, usePD:1, pdSel:0, chopN:3, useBtc:0,
  recl:3, chM:0, waveN:3, swL:3, mssN:24, pdTol:50, fvgMin:0.1, entM:0, fillN:24, pdPool:1,
  tfAuto:1, poiTf:60, biasTf:240, oppBlk:1, oppN:12, capTp:1, stackN:3, showPoi:1, modeSel:1, poiOne:1, maxRe:2, slowBe:0, slowN:6, slowR:0.5, useInv:0, useTl:1, useIdm:1, tgtN:48,
  slBuf:0.1, minMult:0, minTp:0.5, minRR:1.5, ctTgt:0, ctR:2, minRRct:1.5, maxFeeR:0, minKeep:0, tp1Pct:40, beMove:1, fee:0.10,
  maxDay:2, timeEx:0, maxLoss:2, pumpBlk:1,
  pools:1, tbl:1, skip:0, tblM:0, zn:1, str:0, swDot:1, mini:0 };
const LB = { aS:'아시아 레인지 시작 (시)', aE:'아시아 레인지 끝 (시)', lwS:'런던 진입 구간 시작 (오픈 + 킬존)', lwE:'런던 진입 구간 끝', lrS:'런던 고·저 계산 시작', lrE:'런던 고·저 계산 끝', nwS:'뉴욕 진입 구간 시작 (AM 킬존 + 실버 불릿)', nwE:'뉴욕 진입 구간 끝', sbS:'실버 불릿 시작', sbE:'실버 불릿 끝', fS:'포지션 정리 구간 시작', fE:'포지션 정리 구간 끝', bg:'킬존 배경색 보기',
  dirM:'신호 방향', hSw:'상위 스윙 기준 (좌우 봉 수)', rngN:'상위 레인지 (봉 수) · 프리미엄/디스카운트 기준', usePD:'롱은 디스카운트, 숏은 프리미엄에서만', pdSel:'프리미엄/디스카운트 기준', chopN:'중간 프레임 방향이 하루에 이만큼 뒤집히면 횡보로 보고 쉼', useBtc:'알트는 BTC 상위 방향도 같아야 함',
  recl:'스윕 후 복귀(종가)를 기다리는 봉 수 (1 = 같은 봉 꼬리 마감만)', chM:'CHoCH 기준선', waveN:'한 파동 = 반대 색 캔들 몇 개', swL:'피벗 기준 (좌우 봉 수)', mssN:'스윕 후 CHoCH를 기다리는 봉 수', pdTol:'CHoCH 허용 위치 (스윕 끝에서 반대편까지의 %)', fvgMin:'최소 FVG 크기 (ATR 배수)', entM:'진입 가격', fillN:'리테스트를 기다리는 봉 수', pdPool:'뉴욕 구간에 PDH/PDL 스윕도 사용',
  tfAuto:'방향·POI 타임프레임을 차트 봉에 맞춰 자동 선택', poiTf:'수동일 때 POI 타임프레임', biasTf:'수동일 때 방향 타임프레임', oppBlk:'상위 지지 구역에서 숏, 저항 구역에서 롱 금지', oppN:'구역을 최근 몇 봉 안에 건드렸으면 적용', capTp:'목표가 반대편 상위 구역을 넘으면 구역 앞까지로', stackN:'겹친 구역 규칙: 안 쓴 구역이 이 개수 이상이면 가장 깊은 것만', showPoi:'상위 POI 박스 보기',
  modeSel:'매매 모드', poiOne:'OB는 1회성 (닿으면 OB 부분 제거, FVG는 계속 사용)', maxRe:'같은 POI에서 최대 진입 횟수', slowBe:'느리게 가면 본절 (변위 없이 작은 캔들로 진행 시)', slowN:'본절 판단: 진입 후 봉 수', slowR:'본절 판단: 그동안 최대 수익이 이 R 미만이면', useInv:'역FVG 몸통 관통 시 즉시(시장가) 진입', useTl:'추세선 유동성 스윕 사용', useIdm:'내부 고·저(IDM) 스윕 사용', tgtN:'추세선·내부 스윕의 목표: 최근 몇 봉의 고·저점',
  slBuf:'손절 여유 (ATR 배수, 꼬리 끝 바깥)', minMult:'최소 손절 폭 (5분봉 평균 폭의 배수, 0 = 구조 손절 그대로)', minTp:'최소 익절 폭 (%) · 수수료의 5배', minRR:'최소 손익비 (2차 목표 기준)', ctTgt:'역추세 목표', ctR:'역추세 고정 목표 (R)', minRRct:'역추세 최소 손익비 (목표가 레인지 50%라 따로)', maxFeeR:'수수료가 손절 폭의 몇 %를 넘으면 버림 (0 = 끔)', minKeep:'손절이 5분봉 평균 폭의 몇 배보다 좁으면 버림 (0 = 끔, 넓히지 않음)', tp1Pct:'1차 익절 때 정리 비율 (%)', beMove:'1차 익절 후 손절을 본절로', fee:'왕복 수수료 (%)',
  maxDay:'하루 최대 진입 횟수', timeEx:'정리 구간(06~09시)에 남은 물량 청산', maxLoss:'하루 연속 손절 한도 (도달 시 그날 신호 중단)', pumpBlk:'급등 코인(24h +5%, 거래량 3배)은 롱 신호 끄기',
  pools:'유동성 선 보기 (아시아·런던·PDH/PDL)', tbl:'왼쪽 위 방향성 표 보기', skip:'조건 미달로 버린 셋업도 표시', tblM:'표 크기', zn:'목표·손절 구역을 옅은 박스로 보기', str:'스윕·CHoCH 위치 표시', swDot:'감지된 스윕을 회색 점으로 보기 (신호가 왜 안 나오는지 확인용)' };
DEFS.ICT3 = { label:'③ ICT 스윕·CHoCH 타점 v4.9', overlay:true, params: P, labels: LB, colors:['rgba(0,0,0,0)'], series:[{ key:'x', type:'line', name:'' }], fill: SH, title:() => 'ICT 타점', calc: ict, alert: evAlert, minAll: 0,
  ui:{ bool:['bg', 'usePD', 'useBtc', 'pdPool', 'tfAuto', 'oppBlk', 'capTp', 'showPoi', 'poiOne', 'slowBe', 'useInv', 'useTl', 'useIdm', 'beMove', 'timeEx', 'pumpBlk', 'pools', 'tbl', 'skip', 'zn', 'str', 'swDot'],
    sel:{ dirM:[[0, '상위 방향만'], [1, '양방향 (역추세는 50%까지만)']], pdSel:[[0, '중간 프레임 레인지 (5분봉이면 1H)'], [1, '방향 프레임 레인지 (5분봉이면 4H)']], chM:[[0, '파동식 (반대 캔들 3개 파동)'], [1, '피벗 (좌우 N봉)']], entM:[[0, 'FVG/OB 끝 (첫 터치)'], [1, 'FVG/OB 중간']],
      poiTf:[[15, '15분'], [60, '1시간'], [240, '4시간']], biasTf:[[60, '1시간'], [240, '4시간']], modeSel:[[0, '둘 다 (킬존 스윕 + POI 안 스윕)'], [1, 'POI 집중 (POI 안 스윕만, 종일)'], [2, '세션 (킬존 스윕만)']], tblM:[[0, '요약'], [1, '상세 (분류별 성과)']], ctTgt:[[0, '레인지 50%'], [1, '고정 R']] },
    groups:[['① 세션 (한국 시간, 정시 단위)', ['aS', 'aE', 'lwS', 'lwE', 'lrS', 'lrE', 'nwS', 'nwE', 'sbS', 'sbE', 'fS', 'fE', 'bg'], '끝 시각이 시작보다 작으면 자정을 넘는 구간이에요 (뉴욕 21~1시). 하루 기준은 거래소 일봉(한국 오전 9시)이에요'],
      ['② 방향성 (상위 프레임)', ['dirM', 'hSw', 'rngN', 'usePD', 'pdSel', 'chopN', 'useBtc'], '1H→30m→5m 조합은 1H 레인지, 4H→15m→1m 조합은 4H 레인지 기준이에요'],
      ['③ 진입 (스윕 → CHoCH → FVG/OB)', ['recl', 'chM', 'waveN', 'swL', 'mssN', 'pdTol', 'fvgMin', 'entM', 'fillN', 'pdPool']],
      ['③-2 추가 기능 (켜고 끄며 표에서 성과 비교)', ['tfAuto', 'poiTf', 'biasTf', 'oppBlk', 'oppN', 'capTp', 'stackN', 'showPoi', 'modeSel', 'poiOne', 'maxRe', 'slowBe', 'slowN', 'slowR', 'useInv', 'useTl', 'useIdm', 'tgtN'], '자동: 1분봉 → 방향 1H · POI 15분 / 3~5분봉 → 방향 4H · POI 1H / 15분봉 → 방향 4H · POI 4H'],
      ['④ 손절 · 익절', ['slBuf', 'minMult', 'minKeep', 'maxFeeR', 'minTp', 'minRR', 'ctTgt', 'ctR', 'minRRct', 'tp1Pct', 'beMove', 'fee'], '원본 집계(10종목·86건): 손절이 5분봉 평균 폭의 1~2배인 신호는 평균 −0.66R, 2배 이상은 −0.15R'], ['⑤ 리스크 규칙', ['maxDay', 'timeEx', 'maxLoss', 'pumpBlk']],
      ['⑥ 화면', ['pools', 'tbl', 'tblM', 'skip', 'zn', 'str', 'swDot'], 'ⓘ, 결과 R, × 표시에 마우스를 올리면 진입 계획과 결과가 보여요']], hide:['mini'] }, chips, chip };
DEFS.ICT3.cat = '내 지표'; DEFS.ICT3.desc = '킬존에서 아시아·런던 고저, 전일 고저(PDH/PDL)를 꼬리로 스윕한 뒤 50% 안쪽 몸통 마감 CHoCH가 나오면 FVG(없으면 OB)에 지정가. 손절·익절 선과 지난 신호 성과 표까지 (1~15분봉)';
LC.IND.META.ICT3 = [DEFS.ICT3.cat, DEFS.ICT3.desc];
Object.assign(LC.IND.GUIDE, {
  ICT3:{ tf:'5분·15분봉 권장, 1분~15분봉에서만 동작해요. 방향(4H·1H)과 POI 프레임은 차트 봉에 맞춰 자동으로 골라요. 세션 시간은 한국 시간이에요.',
    col:[['#089981', '초록 = 롱 진입·목표 구역, 숏의 손절선'], ['#f23645', '빨강 = 숏 진입·손절 구역, 롱의 손절선'], [OR, '주황 선 = 아시아 고·저 / 주황 배경 = 아시아 시간'], [BL, '파랑 선 = 런던 고·저 / 파랑 배경 = 런던 진입 구간'], [PU, '보라 배경 = 뉴욕 AM, 분홍 = 실버 불릿'], [GY, '회색 선 = 전일 고·저(PDH/PDL)와 50%, 회색 점 = 감지된 스윕']],
    sig:'① 상위 방향 확인 → ② 킬존에서 유동성(아시아/런던 고·저, PDH/PDL)을 꼬리로 스윕 → ③ 50% 안쪽에서 몸통 마감 CHoCH → ④ CHoCH 다리의 FVG(없으면 OB)에 지정가. ◆ = 지정가 대기, ▲▼ = 체결, ⓘ에 마우스를 올리면 진입·손절·1차·2차 목표와 필요한 승률이 보여요. 1차 목표에서 40% 익절하고 손절을 본절로 옮겨요. 원본에도 "아직 검증 전 신호"라고 적혀 있어요. 왼쪽 위 표의 "지난 신호 성과"로 직접 확인하세요.',
    by:'직접 만든 ③ ICT 스윕·CHoCH 타점 v4.9 (근거: 복기 노트, 채널 분석). v4.9 기본값: POI 집중 모드(상위 POI 안 스윕만), 상위 방향만, 역FVG 즉시 진입 끔. 원본에 v4.8까지는 86건 중 72건이 역FVG 진입이었다고 적혀 있어요. 역추세 목표(레인지 50%·고정 R)와 역추세 손익비, 좁은 손절을 버리는 옵션 2개(기본 끔), 상세 표의 추세별·손절 폭별 성과가 추가됐어요. 상위 프레임 봉은 거래소에서 따로 받아요. 세션 시간은 정시 단위로만 바꿀 수 있고, 피벗에서 같은 값이 나란히 있을 때의 처리는 원본과 다를 수 있어요' } });
if(LC.indPick){ LC.indPick.PRESETS.push({ name:'내 지표 · ICT 스윕 타점', desc:'5분봉에서 켜세요. 킬존 스윕 → CHoCH → FVG 지정가.', builtin:true, inds:[{ key:'VOL' }, { key:'ICT3' }] });
  const TG = LC.indPick.TAGS; TG['내 지표'] = [...(TG['내 지표'] || []), 'ICT3']; TG['ICT'] = [...(TG['ICT'] || []), 'ICT3']; TG['스윕'] = [...(TG['스윕'] || []), 'ICT3']; TG['타점'] = [...(TG['타점'] || []), 'ICT3']; TG['킬존'] = [...(TG['킬존'] || []), 'ICT3']; TG['CHoCH'] = [...(TG['CHoCH'] || []), 'ICT3'] }
LC.IND.ict3 = { fStruct, fHtf, poiZ, htfBars, prevIdx, fTp1 };
})();
