/* 내 지표 5차: 올인원 트레이딩 지표 v4 (근사판, AIO4). 올려 준 파인 스크립트를 규칙 그대로 옮긴 것.
   원본에도 "계산식·임계값은 공개되지 않아 정한 근사값"이라고 적혀 있어요. 이 사이트에서 받을 수 없는 자료(CME 선물 갭, USDT 도미넌스, 알트 시총)는 빠졌고,
   시장 국면은 BTC 일봉 추세만으로 판단해요 (원본은 세 가지 중 둘 이상이 같은 쪽일 때).
   봉마다 원본 순서대로: 공용 값 → 리본·101 EMA → 상위 봉 필터 → 시장 구조 → 반전 신호 → 4시간봉 패턴 → 스윕 피벗·다이버전스·추세선·매물대
   → 눌림 구간 → 돌파 점수 → 스윕·흡수 → 주요 가격 → 상위 이평선 → 10점 통합 진입. 상위 봉 값은 원본처럼 "직전에 마감된 상위 봉" 값만 써요. */
(() => {
const { DEFS, ema, rsiCalc } = LC.IND;
const hist = (...a) => LC.IND.ewHist ? LC.IND.ewHist(...a) : null;
const MI = '#00e5b0', PK = '#ff4d8d', YW = '#ffd166', SK = '#38bdf8', OG = '#fb923c', GT = '#8892a0', GY = '#787b86', SV = '#b2b5be', BK = '#000000';
const SH = { kind:'shapes', key:'_sh', color: MI, color2: PK, name:'롱 색 / 숏 색' };
const SEC = { '1m':60, '3m':180, '5m':300, '15m':900, '30m':1800, '1h':3600, '2h':7200, '4h':14400, '6h':21600, '8h':28800, '12h':43200, '1d':86400, '3d':259200, '1w':604800, '1M':2592000 };
const TFK = { 60:'1h', 240:'4h', 1440:'1d', 10080:'1w' };
const fin = x => x != null && isFinite(x);
const N0 = x => x == null ? NaN : x;
const px = (x, v) => !fin(x) ? '-' : LC.fmtN ? LC.fmtN(x, v && v.prec != null ? v.prec : LC.autoPrec(x)) : String(x);
const nf = (x, d) => { if(!fin(x)) return '-'; const s = String(+(+x).toFixed(d)); return s === '-0' ? '0' : s };

/* ta.atr(14): 첫 14봉 평균으로 시작하는 RMA */
const atrOf = (B, p) => { const o = new Array(B.length).fill(NaN); let r = null, s = 0;
  for(let i = 0; i < B.length; i++){ const b = B[i], tr = i === 0 ? b.high - b.low : Math.max(b.high - b.low, Math.abs(b.high - B[i - 1].close), Math.abs(b.low - B[i - 1].close));
    if(r == null){ s += tr; if(i === p - 1){ r = s / p; o[i] = r } } else { r = (r * (p - 1) + tr) / p; o[i] = r } } return o };
/* ta.pivothigh/low(L, L): 왼쪽은 같은 값까지 허용, 오른쪽은 더 낮아야(높아야) 해요 (사이트의 다른 지표와 같은 규칙) */
const pivH = (B, i, L) => { const m = i - L; if(m - L < 0) return null; const x = B[m].high; for(let k = m - L; k <= i; k++){ if(k === m) continue; if(k < m ? B[k].high > x : B[k].high >= x) return null } return x };
const pivL = (B, i, L) => { const m = i - L; if(m - L < 0) return null; const x = B[m].low; for(let k = m - L; k <= i; k++){ if(k === m) continue; if(k < m ? B[k].low < x : B[k].low <= x) return null } return x };
/* ta.highest/lowest(n): 지금 봉 포함 n봉, 모자라면 NaN */
const hiN = (B, i, n) => { if(i < n - 1) return NaN; let x = -Infinity; for(let k = i - n + 1; k <= i; k++) if(B[k].high > x) x = B[k].high; return x };
const loN = (B, i, n) => { if(i < n - 1) return NaN; let x = Infinity; for(let k = i - n + 1; k <= i; k++) if(B[k].low < x) x = B[k].low; return x };
/* ta.sma / ta.stdev (모집단): 창 안에 빈 값이 있으면 NaN */
const smaW = (a, p) => a.map((_, i) => { if(i < p - 1) return NaN; let s = 0; for(let k = i - p + 1; k <= i; k++){ if(!fin(a[k])) return NaN; s += a[k] } return s / p });
const stdW = (a, p, m) => a.map((_, i) => { if(!fin(m[i])) return NaN; let s = 0; for(let k = i - p + 1; k <= i; k++) s += (a[k] - m[i]) * (a[k] - m[i]); return Math.sqrt(s / p) });

/* 상위 봉 묶음 기준: 주봉은 월요일 0시(UTC), 월봉은 매월 1일 */
const WK0 = 345600;
const bucket = (t, tf) => tf === '1w' ? Math.floor((t - WK0) / 604800) * 604800 + WK0 : tf === '1M' ? (d => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / 1000)(new Date(t * 1000)) : Math.floor(t / SEC[tf]) * SEC[tf];
const canAgg = (tf, cSec) => tf === '1w' || tf === '1M' ? cSec <= 86400 && 86400 % cSec === 0 : SEC[tf] >= cSec && SEC[tf] % cSec === 0;
/* 상위 봉: 거래소에서 받은 봉 + 차트 봉을 묶은 최신 구간 (차트에 있는 구간은 늘 최신) */
const htfB = (c, tf, cSec, v, lim) => { const can = canAgg(tf, cSec), net = !!(v && v.market && v.market !== 'hl' && v.sym && lim);
  const rows = net ? hist(v.market, v.sym, tf, v, lim) : null, wait = net && rows == null, agg = [];
  if(can){ let cur = null; for(const b of c){ const k = bucket(b.time, tf); if(!cur || cur.time !== k){ cur = { time:k, open:b.open, high:b.high, low:b.low, close:b.close, volume:+b.volume || 0 }; agg.push(cur) } else { if(b.high > cur.high) cur.high = b.high; if(b.low < cur.low) cur.low = b.low; cur.close = b.close; cur.volume += +b.volume || 0 } } }
  if(!rows || !rows.length) return { B: agg, wait };
  if(!agg.length) return { B: rows, wait };
  const t0 = bucket(c[0].time, tf) === c[0].time ? agg[0].time : (agg[1] ? agg[1].time : Infinity);
  return { B: rows.filter(r => r.time < t0).concat(agg.filter(a => a.time >= t0)), wait } };
/* 차트 봉마다: cur = 그 봉이 속한 상위 봉, prv = 직전에 마감된 상위 봉 (원본의 lookahead + [1]) */
const mapIdx = (B, c, tf) => { const n = c.length, cur = new Int32Array(n).fill(-1), prv = new Int32Array(n).fill(-1); let j = 0;
  for(let i = 0; i < n; i++){ const t = c[i].time; while(j + 1 < B.length && B[j + 1].time <= t) j++;
    if(!B.length || B[j].time > t) continue; if(B[j].time === bucket(t, tf)){ cur[i] = j; prv[i] = j - 1 } else prv[i] = j } return { cur, prv } };
/* 여러 시간봉 추세 (원본 f_tr): 21·55 EMA로 ▲▲ ▲ – ▼ ▼▼ */
const fTr = (B, j) => { if(j < 0 || !B.length) return 0; const cl = B.map(b => b.close), a = N0(ema(cl, 21)[j]), b2 = N0(ema(cl, 55)[j]), x = cl[j];
  return x > a && a > b2 ? 2 : x > b2 ? 1 : x < a && a < b2 ? -2 : x < b2 ? -1 : 0 };
const ARW = v => v === 2 ? '▲▲' : v === 1 ? '▲' : v === -1 ? '▼' : v === -2 ? '▼▼' : '–';

function aio(c, p, st, v){
  const n = c.length, R = Math.round, I = k => R(+p[k]), F = k => +p[k], B1 = k => +p[k] !== 0;
  if(n < 30) return { x: [], e101: [], e200: [], _sh:{ panel:[['상태', '봉이 모자라요', GY]] } };
  const conf1 = B1('confirm'), allowShort = I('dirM') === 1, useHtf = B1('useHtf'), htfTf = TFK[I('htfTf')] || '4h';
  const showStruct = B1('showStruct'), showBos = B1('showBos'), structLen = Math.max(2, I('structLen'));
  const showEntry = B1('showEntry'), entryMin = I('entryMin'), entryCool = Math.max(0, I('entryCool')), slBuf = Math.max(0, F('slBuf')), tp1R = F('tp1R'), rrT = F('rrT');
  const showRib = B1('showRib'), showE101 = B1('showE101'), showE200 = B1('showE200'), showEBrk = B1('showEBrk'), flatLen = Math.max(1, I('flatLen')), flatThr = F('flatThr');
  const showSig = B1('showSig'), sig1m = B1('sig1m'), showDip = B1('showDip'), show4h = B1('show4h'), showDiv = B1('showDiv'), showClimax = B1('showClimax'), rsiLen = Math.max(2, I('rsiLen')), sigVol = F('sigVol');
  const showZone = B1('showZone'), showZHit = B1('showZHit'), bearOpt = I('bearOpt'), zPiv = Math.max(2, I('zPiv'));
  const showHw = B1('showHw'), vpLen = Math.min(400, Math.max(10, I('vpLen'))), vpBins = Math.min(60, Math.max(2, I('vpBins'))), hwThr = F('hwThr'), hwMin = Math.max(1, I('hwMin'));
  const showBrk = B1('showBrk'), showRt = B1('showRt'), showBrkLvl = B1('showBrkLvl'), brkLen = Math.max(2, I('brkLen')), brkMin = I('brkMin'), brkN = Math.max(1, I('brkN')), brkOk = F('brkOk');
  const showSwp = B1('showSwp'), showLiq = B1('showLiq'), showTl = B1('showTl'), showAbs = B1('showAbs'), swpLen = Math.max(2, I('swpLen')), swpRe = Math.max(1, I('swpRe')), absVol = F('absVol'), absBody = F('absBody');
  const showPd = B1('showPd'), showPw = B1('showPw'), showPm = B1('showPm'), showMon = B1('showMon'), showOpen = B1('showOpen');
  const showGhost = B1('showGhost'), g1Tf = TFK[I('g1Tf')] || '4h', g2Tf = TFK[I('g2Tf')] || '1d';
  const showDash = B1('showDash'), sprThr = I('sprThr'), showBurst = B1('showBurst'), alM = I('alM');
  const tick = v && v.prec != null ? Math.pow(10, -v.prec) : 1e-8, DBG = Array.isArray(p._dbg) ? p._dbg : null;
  const cSec = (v && SEC[v.tf]) || (c[1].time - c[0].time), is1m = cSec === 60, net = !!(v && v.market && v.sym), netK = net && v.market !== 'hl', waits = new Set();
  const T = c.map(b => b.time), O = c.map(b => b.open), H = c.map(b => b.high), L = c.map(b => b.low), C = c.map(b => b.close), V = c.map(b => +b.volume || 0);

  /* ── 2. 공용 계산 ── */
  const ATR = atrOf(c, 14), RSI = rsiCalc(C, rsiLen).map(N0), VS = smaW(V, 20), VR = V.map((x, i) => VS[i] > 0 ? x / VS[i] : 1);
  const BM = smaW(C, 20), SD = stdW(C, 20, BM), BU = BM.map((m, i) => m + 2 * SD[i]), BLo = BM.map((m, i) => m - 2 * SD[i]), BW = BM.map((m, i) => m > 0 ? (BU[i] - BLo[i]) / m * 100 : 0);
  const RG = c.map(b => b.high - b.low), LWk = c.map(b => Math.min(b.open, b.close) - b.low), UWk = c.map(b => b.high - Math.max(b.open, b.close)), BD = c.map(b => Math.abs(b.close - b.open)), BR = RG.map((r, i) => r > 0 ? BD[i] / r : 1);
  /* 힘 (Wave, 간이): MACD 폭 · 과열/침체 띠 · 띠 안에서 꺾임 */
  const M12 = ema(C, 12), M26 = ema(C, 26), WV = C.map((x, i) => M12[i] != null && M26[i] != null ? (M12[i] - M26[i]) / x * 1000 : NaN), WSD = stdW(WV, 100, smaW(WV, 100));
  const HOT = WV.map((w, i) => w > WSD[i] * 1.5), COLD = WV.map((w, i) => w < -WSD[i] * 1.5);
  const TU = WV.map((w, i) => i >= 2 && COLD[i - 1] && w > WV[i - 1] && WV[i - 1] <= WV[i - 2]), TD = WV.map((w, i) => i >= 2 && HOT[i - 1] && w < WV[i - 1] && WV[i - 1] >= WV[i - 2]);
  /* 압축 (Spring, 간이): 볼린저 폭이 최근 100봉 중 얼마나 좁은지 */
  const SPR = BW.map((w, i) => { let mn = NaN, mx = NaN; if(i >= 99){ mn = Infinity; mx = -Infinity; for(let k = i - 99; k <= i; k++){ if(BW[k] < mn) mn = BW[k]; if(BW[k] > mx) mx = BW[k] } }
    const raw = mx > mn ? (1 - (w - mn) / (mx - mn)) * 100 : 50; return R(Math.max(0, Math.min(100, raw))) });
  const TIGHT = SPR.map((_, i) => { if(i < 5) return false; let m = -Infinity; for(let k = i - 5; k <= i - 1; k++) if(SPR[k] > m) m = SPR[k]; return m >= sprThr });
  const BUP = C.map((x, i) => TIGHT[i] && RG[i] > ATR[i] * 1.5 && BR[i] >= .6 && x > O[i]), BDN = C.map((x, i) => TIGHT[i] && RG[i] > ATR[i] * 1.5 && BR[i] >= .6 && x < O[i]);
  /* ── 3. 6층 리본 · 101/200 EMA ── */
  const [E1, E2, E3, E4, E5, E6] = [8, 13, 21, 34, 55, 89].map(k => ema(C, k).map(N0)), E101 = ema(C, 101).map(N0), E200 = ema(C, 200).map(N0);
  const BELOW = C.map((_, i) => { if(i < 9) return NaN; let s = 0; for(let k = i - 9; k <= i; k++) if(C[k] < E101[k]) s++; return s });
  const CHI = c.map((_, i) => hiN(c, i, brkLen)), CLO = c.map((_, i) => loN(c, i, brkLen));
  /* ── B. 상위 봉 필터 (원본: 상위 봉 종가와 50·200 EMA, 직전에 마감된 봉) ── */
  const htfOk = SEC[htfTf] > cSec, HBIAS = new Int8Array(n), HACT = new Uint8Array(n);
  if(useHtf && htfOk){ const r = htfB(c, htfTf, cSec, v, 1000); if(r.wait) waits.add(htfTf); const B = r.B, cl = B.map(b => b.close), e50 = ema(cl, 50), e200 = ema(cl, 200), prv = mapIdx(B, c, htfTf).prv;
    for(let i = 0; i < n; i++){ const j = prv[i]; if(j < 0) continue; const hc = cl[j], a = N0(e50[j]), b2 = N0(e200[j]); if(!fin(b2)) continue; HACT[i] = 1; HBIAS[i] = hc > b2 && a > b2 ? 1 : hc < b2 && a < b2 ? -1 : 0 } }
  /* 시장 국면 (간이): BTC 현물 일봉의 종가와 50·200 EMA (직전에 마감된 일봉) */
  const RGM = new Int8Array(n); let rgB = null, rgWait = false;
  if(v && v.market === 'spot' && v.sym === 'BTCUSDT'){ const r = htfB(c, '1d', cSec, v, 1000); rgB = r.B; rgWait = r.wait }
  else if(net){ const rows = hist('spot', 'BTCUSDT', '1d', v, 1000); rgWait = rows == null; rgB = rows || [] }
  else if(p._rgSelf && cSec <= 86400) rgB = htfB(c, '1d', cSec, null, 0).B;
  if(rgB && rgB.length){ const cl = rgB.map(b => b.close), e50 = ema(cl, 50), e200 = ema(cl, 200), prv = mapIdx(rgB, c, '1d').prv;
    for(let i = 0; i < n; i++){ const j = prv[i]; if(j < 0) continue; const x = cl[j], a = N0(e50[j]), b2 = N0(e200[j]); RGM[i] = x > b2 && a > b2 ? 1 : x < b2 && a < b2 ? -1 : 0 } }
  if(rgWait) waits.add('BTC');
  /* ── 5. 4시간봉 (직전에 마감된 4시간봉과 그 앞 봉) ── */
  const tfOk4h = cSec <= 14400; let h4B = [], h4P = null, h4Cur = -1;
  if(tfOk4h){ const r = htfB(c, '4h', cSec, v, 1000); if(r.wait) waits.add('4h'); h4B = r.B; const m = mapIdx(h4B, c, '4h'); h4P = m.prv; h4Cur = m.cur[n - 1] }
  /* ── 10. 주요 가격: 전일·전주·전월 고저가와 시가 ── */
  const lvB = (tf, ok) => { if(!ok) return null; const r = htfB(c, tf, cSec, v, 1000); if(r.wait) waits.add(tf); return r.B.length ? { B: r.B, ...mapIdx(r.B, c, tf) } : null };
  const LD = lvB('1d', cSec <= 86400), LWb = lvB('1w', true), LMb = lvB('1M', true);
  const lvArr = (X, k, cur) => c.map((_, i) => { if(!X) return NaN; const j = cur ? X.cur[i] : X.prv[i]; return j >= 0 ? X.B[j][k] : NaN });
  const PDH = lvArr(LD, 'high'), PDL = lvArr(LD, 'low'), DOP = lvArr(LD, 'open', 1), PWH = lvArr(LWb, 'high'), PWL = lvArr(LWb, 'low'), WOP = lvArr(LWb, 'open', 1), PMH = lvArr(LMb, 'high'), PML = lvArr(LMb, 'low'), MOP = lvArr(LMb, 'open', 1);
  const monOk = cSec < 604800, ISMON = T.map(t => monOk && (Math.floor(t / 86400) + 4) % 7 === 1), MONH = new Array(n).fill(NaN), MONL = new Array(n).fill(NaN);
  /* ── 11. 상위 시간봉 101/200 EMA (직전에 마감된 봉) ── */
  const ghost = tf => { if(!(SEC[tf] > cSec)) return null; const r = htfB(c, tf, cSec, v, 1000); if(r.wait) waits.add(tf); if(!r.B.length) return null; const cl = r.B.map(b => b.close), a = ema(cl, 101), b2 = ema(cl, 200), prv = mapIdx(r.B, c, tf).prv;
    return { a: c.map((_, i) => prv[i] >= 0 ? N0(a[prv[i]]) : NaN), b: c.map((_, i) => prv[i] >= 0 ? N0(b2[prv[i]]) : NaN) } };
  const G1 = ghost(g1Tf), G2 = ghost(g2Tf), gOk1 = !!G1, gOk2 = !!G2;

  /* ── 봉마다 (원본 순서) ── */
  const texts = [], lns = [], boxes = [];
  const lbl = (i, price, text, o) => { if(!fin(price) || i < 0 || i >= n) return null; const t = { time: T[i], price, text, ...o }; texts.push(t); return t };
  const tAt = k => k >= n ? null : T[Math.max(0, k)];
  let stHi = null, stLo = null, stHiPrev = null, stLoPrev = null, stHiBar = null, stLoBar = null, stHiBroken = false, stLoBroken = false, stTrend = 0;
  let recPh = NaN, recPl = NaN, recPhBar = null, recPlBar = null, lowSweepCnt = 0, plBreakBar = null, phBreakBar = null, phSwept = false, plSwept = false;
  let prevPlPx = NaN, prevPlRsi = NaN, prevPhPx = NaN, prevPhRsi = NaN, lastBullDiv = null, lastBearDiv = null, lastTU = null, lastTD = null;
  let tlL1 = NaN, tlL2 = NaN, tlL1Bar = null, tlL2Bar = null, tlH1 = NaN, tlH2 = NaN, tlH1Bar = null, tlH2Bar = null, tlSupBroken = false, tlResBroken = false;
  let lsh = NaN, lsl = NaN, shBar = null, slBar = null, zDead = false, zTouched = false;
  const bsN = [0, 0, 0], bsOk = [0, 0, 0], bsFail = [0, 0, 0], band = s => s >= 8 ? 2 : s >= 5 ? 1 : 0;
  let bUpLvl = NaN, bUpTgt = NaN, bUpBar = null, bUpSc = 0, bUpRes = false, bUpLbl = null, bDnLvl = NaN, bDnTgt = NaN, bDnBar = null, bDnSc = 0, bDnRes = false, bDnLbl = null;
  let abBullBox = null, abBullLo = NaN, abBearBox = null, abBearHi = NaN, monHi = NaN, monLo = NaN, lastLRaw = null, lastSRaw = null;
  let vpArr = null, pocPx = NaN, hvnTop = NaN, hvnBot = NaN, vpReady = false, vpLo = NaN, vpStep = NaN;
  const FK = new Int8Array(n), SKk = new Int8Array(n), ev = [];
  let S = {};   /* 마지막 봉의 값 (대시보드용) */
  for(let i = 0; i < n; i++){
    const isConf = i < n - 1, confd = !conf1 || isConf, a = ATR[i], o = O[i], h = H[i], l = L[i], cl = C[i], vr = VR[i], lw = LWk[i], uw = UWk[i], body = BD[i], rng = RG[i];
    const e101 = E101[i], e200 = E200[i], e4 = E4[i], e6 = E6[i];
    /* 2. 압축 터짐 */
    if(showBurst && isConf){ if(BUP[i] && !(i > 0 && BUP[i - 1])) lbl(i, l - a * .6, '△ 터짐', { mid: true, col: OG, sz: 12, tip: '압축 구간을 큰 양봉으로 벗어남 (방향은 이 표시로 확인)' });
      if(BDN[i] && !(i > 0 && BDN[i - 1])) lbl(i, h + a * .6, '▽ 터짐', { mid: true, col: OG, sz: 12, tip: '압축 구간을 큰 음봉으로 벗어남 (방향은 이 표시로 확인)' }) }
    /* 3. 리본 색: 0 오름(롱 색) · 1 내림(흰색) · 2 애매(회색) */
    FK[i] = E1[i] > E2[i] && E2[i] > E3[i] ? 0 : E1[i] < E2[i] && E2[i] < E3[i] ? 1 : 2; SKk[i] = e4 > E5[i] && E5[i] > e6 ? 0 : e4 < E5[i] && E5[i] < e6 ? 1 : 2;
    /* 101 EMA 타점: 기울기는 ATR로 나눠 봐요 */
    const eOld = i >= flatLen ? E101[i - flatLen] : NaN, move = a > 0 ? Math.abs(e101 - eOld) / a : NaN, flat = move < flatThr, rNa = !(fin(e101) && fin(eOld)), rising = e101 > eOld, notRising = !rNa && !rising;
    const brk101 = cl > e101 && C[i - 1] <= E101[i - 1] && BELOW[i - 1] >= 5 && flat && cl > o;
    const sup101 = cl > e101 && C[i - 1] > E101[i - 1] && BELOW[i - 1] <= 2 && l <= e101 + a * .1 && (rising || flat) && (cl > o || lw > body);
    const rej101 = cl < e101 && C[i - 1] < E101[i - 1] && BELOW[i - 1] >= 8 && h >= e101 - a * .1 && (notRising || flat) && (cl < o || uw > body);
    if(showEBrk && confd){ if(brk101) lbl(i, l - a * .25, '▲ 101돌파', { col: BK, bgc: YW, tip: '101 EMA 기울기 완만화 후 상방 돌파' });
      if(sup101) lbl(i, l - a * .25, '▲ 101지지', { col: BK, bgc: YW, bga: .7, tip: '101 EMA 위에서 꼬리 터치 후 지지' });
      if(rej101 && allowShort) lbl(i, h + a * .25, '▼ 101저항', { up: true, col: BK, bgc: 'd', bga: .7, tip: '101 EMA 아래에서 꼬리 터치 후 저항' }) }
    const climax = (cl - E3[i]) > a * 3 && vr >= 2 && RSI[i] > 75, climaxPrev = i > 0 && (C[i - 1] - E3[i - 1]) > ATR[i - 1] * 3 && VR[i - 1] >= 2 && RSI[i - 1] > 75;
    if(showClimax && confd && climax && !climaxPrev) lbl(i, h + a, '🔥 클라이맥스', { mid: true, col: OG, sz: 12, tip: '포물선 움직임 + 거래량 폭발 = 클라이맥스 가능성. 보유 중이면 전량 익절 고려' });
    /* B. 상위 봉 · 국면 */
    const htfBias = HBIAS[i], htfActive = HACT[i] === 1, regime = RGM[i], bear = bearOpt === 1 || (bearOpt === 0 && regime === -1);
    /* A. 시장 구조 */
    const sph = pivH(c, i, structLen), spl = pivL(c, i, structLen);
    if(sph != null){ stHiPrev = stHi; stHi = sph; stHiBar = i - structLen; stHiBroken = false; if(showStruct) lbl(stHiBar, sph, stHiPrev == null ? 'H' : sph > stHiPrev ? 'HH' : 'LH', { up: true, col: 'd', a: .75 }) }
    if(spl != null){ stLoPrev = stLo; stLo = spl; stLoBar = i - structLen; stLoBroken = false; if(showStruct) lbl(stLoBar, spl, stLoPrev == null ? 'L' : spl > stLoPrev ? 'HL' : 'LL', { col: 'u', a: .75 }) }
    let bosUp = false, bosDn = false, chUp = false, chDn = false;
    if(isConf){
      if(stHi != null && !stHiBroken && cl > stHi){ stHiBroken = true; if(stTrend === -1) chUp = true; else bosUp = true; stTrend = 1;
        if(showBos){ lns.push({ k: 'l', t1: T[stHiBar], t2: T[i], p: stHi, col: 'u', a: .7, w: 1, dot: !chUp }); lbl(R((stHiBar + i) / 2), stHi, chUp ? 'CHoCH' : 'BOS', { up: true, col: 'u', tip: chUp ? '하락 구조에서 직전 고점 종가 돌파 = 상승 전환 첫 신호' : '상승 구조 지속 (직전 고점 종가 돌파)' }) } }
      if(stLo != null && !stLoBroken && cl < stLo){ stLoBroken = true; if(stTrend === 1) chDn = true; else bosDn = true; stTrend = -1;
        if(showBos){ lns.push({ k: 'l', t1: T[stLoBar], t2: T[i], p: stLo, col: 'd', a: .7, w: 1, dot: !chDn }); lbl(R((stLoBar + i) / 2), stLo, chDn ? 'CHoCH' : 'BOS', { col: 'd', tip: chDn ? '상승 구조에서 직전 저점 종가 이탈 = 하락 전환 첫 신호' : '하락 구조 지속 (직전 저점 종가 이탈)' }) } } }
    /* 4. 반전 신호 */
    const sigOk = !sig1m || is1m, rs = RSI[i];
    const vBot = sigOk && (rs < 33 || l <= BLo[i]) && (cl > o || lw > body * 1.2) && cl > l + rng * .35, strongB = vBot && vr >= sigVol, normalB = vBot && !strongB && vr >= 1.2;
    const topRev = sigOk && (rs > 68 || h >= BU[i]) && (cl < o || uw > body * 1.2) && cl < h - rng * .35, strongT = topRev && vr >= sigVol, normalT = topRev && !strongT && vr >= 1.2;
    const whaleL = vr >= sigVol * 1.3 && cl >= o && lw >= uw, whaleS = vr >= sigVol * 1.3 && cl < o && uw >= lw;
    const riskN = (stTrend === -1 ? 1 : 0) + (htfBias === -1 ? 1 : 0) + (cl < e200 ? 1 : 0), riskT = riskN >= 2 ? '높음' : riskN === 1 ? '보통' : '낮음';
    if(showSig && confd){
      if(strongB) lbl(i, l - a * .3, '⚡', { mid: true, col: SK, sz: 14, tip: `강한 바닥 반전 (거래량 동반)\n바닥 다시 깨질 위험: ${riskT}\n틀렸다고 볼 자리를 먼저 정하세요` });
      else if(normalB) lbl(i, l - a * .3, '⚡', { mid: true, col: YW, sz: 12, tip: `바닥 반전 (크게 밀린 뒤 V자 반등 시작)\n바닥 다시 깨질 위험: ${riskT}\n틀렸다고 볼 자리를 먼저 정하세요` });
      if(strongT || normalT) lbl(i, h + a * .3, '▼', { mid: true, col: 'd', sz: strongT ? 14 : 12, tip: strongT ? '강한 고점 반전 (거래량 동반)' : '고점 반전 (많이 오른 뒤 꺾이기 시작)' });
      if(whaleL) lbl(i, l - a * .75, '★', { mid: true, col: OG, sz: 12, tip: '큰손 (롱 쪽): 거래량으로만 추정해요. 원본도 현물 큰 체결·선물 포지션 자료 대신 거래량을 써요' });
      if(whaleS) lbl(i, h + a * .75, '★', { mid: true, col: 'd', sz: 12, tip: '큰손 (숏 쪽): 거래량으로만 추정해요' }) }
    /* 5. 4시간봉 패턴 */
    let h4o = NaN, h4h = NaN, h4l = NaN, h4c = NaN, h4o1 = NaN, h4c1 = NaN;
    if(h4P && h4P[i] >= 0){ const j = h4P[i], q = h4B[j]; h4o = q.open; h4h = q.high; h4l = q.low; h4c = q.close; if(j >= 1){ h4o1 = h4B[j - 1].open; h4c1 = h4B[j - 1].close } }
    const h4r = h4h - h4l, h4b = Math.abs(h4c - h4o), h4lw = Math.min(h4o, h4c) - h4l, h4tol = h4r * .05;
    const h4Ham = tfOk4h && h4r > 0 && h4lw >= h4b * 2 && (h4c - h4l) / h4r >= .65;
    const h4Bear = tfOk4h && h4c1 > h4o1 && h4c < h4o && h4o >= h4c1 - h4tol && h4c < h4o1, h4Bull = tfOk4h && h4c1 < h4o1 && h4c > h4o && h4o <= h4c1 + h4tol && h4c > h4o1;
    const h4New = i > 0 && tfOk4h && bucket(T[i], '4h') !== bucket(T[i - 1], '4h');
    if(show4h && tfOk4h && h4New){ if(h4Ham) lbl(i - 1, h4l - a * .5, '🔨 4H망치', { mid: true, col: 'u', tip: '직전 4시간봉 아래꼬리 망치형 마감' });
      if(h4Bull) lbl(i - 1, h4l - a * .5, '🟢 4H장악', { mid: true, col: 'u', tip: '직전 4시간봉 상승 장악형 마감' });
      if(h4Bear) lbl(i - 1, h4h + a * .5, '⚠️ 4H장악', { mid: true, col: 'd', tip: '직전 4시간봉 하락 장악형 마감 (조정/하락 주의)' }) }
    /* 6. 스윕용 피벗 · RSI 다이버전스 · 추세선 */
    const wph = pivH(c, i, swpLen), wpl = pivL(c, i, swpLen); let bullDiv = false, bearDiv = false;
    if(wph != null){ recPh = wph; recPhBar = i - swpLen; phBreakBar = null; phSwept = false; const rHi = RSI[i - swpLen];
      bearDiv = fin(prevPhPx) && wph > prevPhPx && rHi < prevPhRsi && rHi > 55; prevPhPx = wph; prevPhRsi = rHi; tlH2 = tlH1; tlH2Bar = tlH1Bar; tlH1 = wph; tlH1Bar = i - swpLen; tlResBroken = false }
    if(wpl != null){ recPl = wpl; recPlBar = i - swpLen; lowSweepCnt = 0; plBreakBar = null; plSwept = false; const rLo = RSI[i - swpLen];
      bullDiv = fin(prevPlPx) && wpl < prevPlPx && rLo > prevPlRsi && rLo < 45; prevPlPx = wpl; prevPlRsi = rLo; tlL2 = tlL1; tlL2Bar = tlL1Bar; tlL1 = wpl; tlL1Bar = i - swpLen; tlSupBroken = false }
    if(showDiv){ if(bullDiv) lbl(i - swpLen, wpl, 'D+', { col: SK, tip: 'RSI 상승 다이버전스 (가격 저점↓ · RSI 저점↑)' }); if(bearDiv) lbl(i - swpLen, wph, 'D-', { up: true, col: OG, tip: 'RSI 하락 다이버전스 (가격 고점↑ · RSI 고점↓)' }) }
    if(bullDiv) lastBullDiv = i; if(bearDiv) lastBearDiv = i; if(TU[i]) lastTU = i; if(TD[i]) lastTD = i;
    const bullDivRecent = lastBullDiv != null && i - lastBullDiv <= swpLen * 2, bearDivRecent = lastBearDiv != null && i - lastBearDiv <= swpLen * 2;
    const tuRecent = lastTU != null && i - lastTU <= 3, tdRecent = lastTD != null && i - lastTD <= 3;
    const tlSup = fin(tlL2) ? tlL1 + (tlL1 - tlL2) / (tlL1Bar - tlL2Bar) * (i - tlL1Bar) : NaN, tlRes = fin(tlH2) ? tlH1 + (tlH1 - tlH2) / (tlH1Bar - tlH2Bar) * (i - tlH1Bar) : NaN;
    let tlBrkUp = false, tlBrkDn = false;
    if(isConf){ if(fin(tlSup) && !tlSupBroken && cl < tlSup){ tlSupBroken = true; tlBrkDn = true } if(fin(tlRes) && !tlResBroken && cl > tlRes){ tlResBroken = true; tlBrkUp = true } }
    if(showTl){ if(tlBrkUp) lbl(i, h + a * .35, '▲ 추세선 돌파', { mid: true, col: 'u', tip: '저항선(고점끼리 이은 선) 위로 종가 마감' }); if(tlBrkDn) lbl(i, l - a * .35, '▼ 추세선 이탈', { mid: true, col: 'd', tip: '지지선(저점끼리 이은 선) 아래로 종가 마감' }) }
    /* 매물대: 최근 vpLen봉의 거래량을 가격 칸에 쌓아요 (원본처럼 최근 1500봉만) */
    pocPx = NaN; hvnTop = NaN; hvnBot = NaN; vpReady = false;
    const vHi = hiN(c, i, vpLen), vLo = loN(c, i, vpLen), vStep = (vHi - vLo) / vpBins;
    if(i >= vpLen && i >= n - 1 - 1500 && vStep > 0){ const vp = new Array(vpBins).fill(0);
      for(let k = 0; k < vpLen; k++){ const q = c[i - k], idx = Math.min(vpBins - 1, Math.max(0, Math.floor(((q.high + q.low + q.close) / 3 - vLo) / vStep))); vp[idx] += V[i - k] }
      let mx = -Infinity; for(const x of vp) if(x > mx) mx = x;
      if(mx > 0){ vpReady = true; const pi = vp.indexOf(mx); pocPx = vLo + vStep * (pi + .5); let lo = pi, hi = pi;
        while(lo > 0 && vp[lo - 1] >= mx * .6) lo--; while(hi < vpBins - 1 && vp[hi + 1] >= mx * .6) hi++;
        hvnBot = vLo + vStep * lo; hvnTop = vLo + vStep * (hi + 1) }
      if(i === n - 1){ vpArr = vp; vpLo = vLo; vpStep = vStep } }
    /* 7. 눌림 구간 (피보나치) */
    const lshPrev = lsh, lslPrev = lsl, zph = pivH(c, i, zPiv), zpl = pivL(c, i, zPiv);
    if(zph != null){ lsh = zph; shBar = i - zPiv } if(zpl != null){ lsl = zpl; slBar = i - zPiv }
    const ready = shBar != null && slBar != null, legUp = ready && shBar > slBar, legDn = ready && slBar > shBar;
    if(legUp && h > lsh){ lsh = h; shBar = i } if(legDn && l < lsl){ lsl = l; slBar = i }
    const zDir = legUp ? 1 : legDn ? -1 : 0, sRange = ready && lsh > lsl ? lsh - lsl : NaN, fib = f => zDir === 1 ? lsh - sRange * f : zDir === -1 ? lsl + sRange * f : NaN;
    const fTop = bear ? .5 : .382, fMid = bear ? .618 : .5, fBot = bear ? .786 : .618, fSl = bear ? .886 : .707;
    const zA = fib(fTop), zB = fib(fBot), zU = Math.max(zA, zB), zLo = Math.min(zA, zB), zT = fib(fMid), zSl = fib(fSl);
    if((lsh - lshPrev) !== 0 && fin(lsh - lshPrev) || (lsl - lslPrev) !== 0 && fin(lsl - lslPrev)){ zDead = false; zTouched = false }
    if(isConf && fin(zSl)){ if((zDir === 1 && cl < zSl) || (zDir === -1 && cl > zSl)) zDead = true }
    const zValid = zDir !== 0 && fin(sRange) && !zDead && (zDir === 1 || allowShort);
    const f382 = fib(.382), f500 = fib(.5), dip = zValid && zDir === 1 && e4 > e6 && l <= f500 && l > zSl && cl >= f382 && lw > body;
    if(showDip && dip && confd) lbl(i, l - a * .4, '⚡ 0.5푹찍', { col: BK, bgc: SK, tip: '상승 파동 0.5 피보나치 아래꼬리 푹찍 매수 타점' });
    const zHas = x => fin(x) && fin(zU) && fin(zLo) && x <= zU * 1.005 && x >= zLo * .995;
    const inEma = zHas(e101) || zHas(e200), inVp = fin(hvnTop) && fin(zU) && hvnBot <= zU && hvnTop >= zLo, inTl = zDir === 1 ? (!tlSupBroken && zHas(tlSup)) : (!tlResBroken && zHas(tlRes)), inBb = zDir === 1 ? zHas(BLo[i]) : zHas(BU[i]);
    const zScore = zValid ? (inEma ? 3 : 0) + (inVp ? 3 : 0) + (inTl ? 2 : 0) + (inBb ? 2 : 0) : 0;
    const inLong = zValid && zDir === 1 && l <= zU && cl >= zLo, inShort = zValid && zDir === -1 && h >= zLo && cl <= zU;
    const zEnter = isConf && !zTouched && (inLong || inShort);
    if(zEnter){ zTouched = true; if(showZHit) lbl(i, zDir === 1 ? l - a * .9 : h + a * .9, 'Z' + zScore, { mid: true, col: YW, tip: `눌림 구간 상자에 처음 들어온 봉 · 점수 ${zScore}/10\n구간도 깨질 수 있어요. 손절 기준: ${px(zSl, v)}` }) }
    /* 8. 돌파 점수 + ✓✕ 결과 + 성적표 + 리테스트 */
    const prevHi = i >= 1 ? CHI[i - 1] : NaN, prevLo = i >= 1 ? CLO[i - 1] : NaN, prevHi1 = i >= 2 ? CHI[i - 2] : NaN, prevLo1 = i >= 2 ? CLO[i - 2] : NaN;
    const brkUp = cl > prevHi && C[i - 1] <= prevHi1, brkDn = cl < prevLo && C[i - 1] >= prevLo1;
    const sVol = vr >= 2 ? 3 : vr >= 1.3 ? 2 : vr >= 1 ? 1 : 0, sBody = rng > 0 ? (BR[i] >= .7 ? 3 : BR[i] >= .45 ? 2 : 1) : 0;
    const sClose = brkUp ? ((cl - l) / Math.max(rng, tick) >= .75 ? 2 : 1) : ((h - cl) / Math.max(rng, tick) >= .75 ? 2 : 1), sMom = (brkUp && WV[i] > 0) || (brkDn && !(WV[i] > 0)) ? 2 : 0;
    const brkScore = Math.min(10, sVol + sBody + sClose + sMom);
    let retestL = false, retestS = false, fakeUp = false, fakeDn = false;
    if(isConf){
      if(fin(bUpLvl) && i > bUpBar){
        if(cl < bUpLvl){ if(!bUpRes){ fakeUp = bUpSc >= brkMin; bsFail[band(bUpSc)]++; if(bUpLbl){ bUpLbl.text += ' ✕'; bUpLbl.bgc = GY; bUpLbl.bga = .6 } } bUpLvl = NaN }
        else { if(!bUpRes && h >= bUpTgt){ bUpRes = true; bsOk[band(bUpSc)]++; if(bUpLbl) bUpLbl.text += ' ✓' }
          if(i - bUpBar >= 2 && l <= bUpLvl + a * .15 && cl > o){ retestL = bUpSc >= brkMin; bUpLvl = NaN } else if(i - bUpBar > brkN) bUpLvl = NaN } }
      if(fin(bDnLvl) && i > bDnBar){
        if(cl > bDnLvl){ if(!bDnRes){ fakeDn = bDnSc >= brkMin; bsFail[band(bDnSc)]++; if(bDnLbl){ bDnLbl.text += ' ✕'; bDnLbl.bgc = GY; bDnLbl.bga = .6 } } bDnLvl = NaN }
        else { if(!bDnRes && l <= bDnTgt){ bDnRes = true; bsOk[band(bDnSc)]++; if(bDnLbl) bDnLbl.text += ' ✓' }
          if(i - bDnBar >= 2 && h >= bDnLvl - a * .15 && cl < o){ retestS = bDnSc >= brkMin; bDnLvl = NaN } else if(i - bDnBar > brkN) bDnLvl = NaN } }
      const why = `거래량 ${sVol}/3 · 봉 크기 ${sBody}/3 · 마감 힘 ${sClose}/2 · 모멘텀 ${sMom}/2`;
      if(brkUp){ bUpLvl = prevHi; bUpTgt = prevHi + a * brkOk; bUpBar = i; bUpSc = brkScore; bUpRes = false; bUpLbl = null; bsN[band(brkScore)]++;
        if(showBrk && brkScore >= brkMin) bUpLbl = lbl(i, h + a * .2, `▲ 돌파 ${brkScore}/10`, { up: true, col: BK, bgc: brkScore >= 8 ? 'u' : YW, tip: why }) }
      if(brkDn){ bDnLvl = prevLo; bDnTgt = prevLo - a * brkOk; bDnBar = i; bDnSc = brkScore; bDnRes = false; bDnLbl = null; bsN[band(brkScore)]++;
        if(showBrk && brkScore >= brkMin) bDnLbl = lbl(i, l - a * .2, `▼ 이탈 ${brkScore}/10`, { col: BK, bgc: brkScore >= 8 ? 'd' : YW, tip: why }) } }
    if(showRt){ if(retestL) lbl(i, l - a * .2, '↺ 리테스트', { col: BK, bgc: 'u', tip: '돌파 레벨 되돌림 지지 확인' }); if(retestS && allowShort) lbl(i, h + a * .2, '↺ 리테스트', { up: true, col: BK, bgc: 'd', tip: '이탈 레벨 되돌림 저항 확인' }) }
    /* 9. 스윕 (손절 털고 되돌아온 봉) · 흡수 */
    const cp = i >= 1 ? C[i - 1] : NaN;
    const swLW = fin(recPl) && l < recPl && cl > recPl && cp >= recPl, swLR = fin(recPl) && plBreakBar != null && cl > recPl && i - plBreakBar <= swpRe;
    const swHW = fin(recPh) && h > recPh && cl < recPh && cp <= recPh, swHR = fin(recPh) && phBreakBar != null && cl < recPh && i - phBreakBar <= swpRe;
    const swLow = swLW || swLR, swHigh = swHW || swHR;
    if(isConf){
      if(swLR) plBreakBar = null; else if(plBreakBar == null && fin(recPl) && cl < recPl && cp >= recPl) plBreakBar = i; else if(plBreakBar != null && i - plBreakBar >= swpRe) plBreakBar = null;
      if(swHR) phBreakBar = null; else if(phBreakBar == null && fin(recPh) && cl > recPh && cp <= recPh) phBreakBar = i; else if(phBreakBar != null && i - phBreakBar >= swpRe) phBreakBar = null;
      if(swLow){ lowSweepCnt++; plSwept = true } if(swHigh) phSwept = true;
      if(fin(recPl) && cl < recPl) plSwept = true; if(fin(recPh) && cl > recPh) phSwept = true }
    const upSwL = swLow && e4 > e6, wSwL = swLow && lowSweepCnt >= 2, swLowZ = swLow && inLong, swHighZ = swHigh && inShort;
    if(showSwp && confd){
      if(swHigh) lbl(i, h + a * .15, swHighZ ? '● 스윕(구간)' : swHR ? '● 스윕(재이탈)' : '● 스윕', { mid: true, col: 'd', tip: '위쪽 스윕 · 고점 위 손절을 털고 내려옴' });
      if(swLow) lbl(i, l - a * .15, swLowZ ? '● 스윕(구간)' : wSwL ? '● W스윕' : upSwL ? '● 스윕(추세롱)' : swLR ? '● 스윕(재탈환)' : '● 스윕', { mid: true, col: 'u', tip: '아래쪽 스윕 · 저점 아래 손절을 털고 올라옴' + (swLowZ ? '\n눌림 구간 상자 안의 스윕 = 가장 의미가 큼' : '') }) }
    const isAbs = vr >= absVol && BR[i] <= absBody, absBull = isAbs && lw > uw, absBear = isAbs && uw > lw;
    if(isConf){
      if(fin(abBullLo)){ abBullBox.r = i + 1; if(cl < abBullLo){ abBullBox.col = GY; abBullBox.a = .07; abBullBox.ba = .3; abBullLo = NaN } }
      if(fin(abBearHi)){ abBearBox.r = i + 1; if(cl > abBearHi){ abBearBox.col = GY; abBearBox.a = .07; abBearBox.ba = .3; abBearHi = NaN } }
      if(showAbs && absBull){ lbl(i, l - a * .45, '◆', { mid: true, col: SK, tip: '매수 흡수: 거래량 폭발 + 작은 몸통 + 긴 아래꼬리. 저점 근처면 바닥을 받침' }); abBullBox = { t1: T[i], r: i + 1, hi: h, lo: l, col: SK, a: .1, border: true, ba: .4 }; boxes.push(abBullBox); abBullLo = l }
      if(showAbs && absBear){ lbl(i, h + a * .45, '◆', { mid: true, col: OG, tip: '매도 흡수: 거래량 폭발 + 작은 몸통 + 긴 윗꼬리. 고점 근처면 천장을 누름' }); abBearBox = { t1: T[i], r: i + 1, hi: h, lo: l, col: OG, a: .1, border: true, ba: .4 }; boxes.push(abBearBox); abBearHi = h } }
    /* 10. 주요 가격 · 월요일 범위 */
    const isMon = ISMON[i]; if(isMon && !(i > 0 && ISMON[i - 1])){ monHi = h; monLo = l } else if(isMon){ monHi = Math.max(fin(monHi) ? monHi : h, h); monLo = Math.min(fin(monLo) ? monLo : l, l) }
    MONH[i] = monHi; MONL[i] = monLo;
    const swpL = lv => fin(lv) && l < lv && cl > lv, swpH = lv => fin(lv) && h > lv && cl < lv;
    const lvlSwL = swpL(PDL[i]) || swpL(PWL[i]) || swpL(PML[i]) || (!isMon && swpL(monLo)), lvlSwH = swpH(PDH[i]) || swpH(PWH[i]) || swpH(PMH[i]) || (!isMon && swpH(monHi));
    /* 11. 상위 이평선 근처 지지·저항 */
    const gSup = (g, ok) => ok && fin(g) && l <= g + a * .2 && cl > g, gRes = (g, ok) => ok && fin(g) && h >= g - a * .2 && cl < g;
    const nearGS = (G1 && (gSup(G1.a[i], gOk1) || gSup(G1.b[i], gOk1))) || (G2 && (gSup(G2.a[i], gOk2) || gSup(G2.b[i], gOk2))) || false;
    const nearGR = (G1 && (gRes(G1.a[i], gOk1) || gRes(G1.b[i], gOk1))) || (G2 && (gRes(G2.a[i], gOk2) || gRes(G2.b[i], gOk2))) || false;
    /* C. 통합 진입 엔진 (10점) = 추세 3 + 위치 3 + 트리거 3 + 확인 1 */
    const nearES = (l <= e101 + a * .2 && cl > e101) || (l <= e200 + a * .2 && cl > e200), nearER = (h >= e101 - a * .2 && cl < e101) || (h >= e200 - a * .2 && cl < e200);
    const lHtf = htfActive ? htfBias === 1 : cl > e101, sHtf = htfActive ? htfBias === -1 : cl < e101;
    const lTrend = (stTrend === 1 ? 1 : 0) + (e4 > e6 && cl > e200 ? 1 : 0) + (lHtf ? 1 : 0);
    const lLoc = (inLong ? 1 : 0) + (inLong && zScore >= 5 ? 1 : 0) + (lvlSwL || nearES || nearGS ? 1 : 0);
    const lTrig = Math.min(3, (swLow ? 2 : 0) + (wSwL || swLowZ ? 1 : 0) + (strongB || normalB ? 1 : 0) + (dip ? 1 : 0) + (absBull ? 1 : 0) + (retestL || fakeDn ? 1 : 0) + (brk101 || sup101 ? 1 : 0) + (chUp || tlBrkUp ? 1 : 0));
    const lConf = (vr >= 1.3 && cl > o) || bullDivRecent || tuRecent || h4Ham || h4Bull ? 1 : 0, lScore = lTrend + lLoc + lTrig + lConf;
    const sTrend = (stTrend === -1 ? 1 : 0) + (e4 < e6 && cl < e200 ? 1 : 0) + (sHtf ? 1 : 0);
    const sLoc = (inShort ? 1 : 0) + (inShort && zScore >= 5 ? 1 : 0) + (lvlSwH || nearER || nearGR ? 1 : 0);
    const sTrig = Math.min(3, (swHigh ? 2 : 0) + (swHighZ ? 1 : 0) + (strongT || normalT ? 1 : 0) + (absBear ? 1 : 0) + (retestS || fakeUp ? 1 : 0) + (rej101 ? 1 : 0) + (chDn || tlBrkDn ? 1 : 0));
    const sConf = (vr >= 1.3 && cl < o) || bearDivRecent || tdRecent || h4Bear ? 1 : 0, sScore = sTrend + sLoc + sTrig + sConf;
    const longRaw = lTrig > 0 && lScore >= entryMin && htfBias !== -1 && isConf, shortRaw = allowShort && sTrig > 0 && sScore >= entryMin && htfBias !== 1 && isConf;
    const longSig = longRaw && (lastLRaw == null ? 1e5 : i - 1 - lastLRaw) >= entryCool, shortSig = shortRaw && (lastSRaw == null ? 1e5 : i - 1 - lastSRaw) >= entryCool;
    if(longRaw) lastLRaw = i; if(shortRaw) lastSRaw = i;
    const slL = loN(c, i, swpRe + 1) - a * slBuf, slS = hiN(c, i, swpRe + 1) + a * slBuf;
    const mgmt = '\n· 진입 뒤 바로 안 가면 손절선까지 기다리지 말고 정리\n· 1차 청산 뒤 손절을 본절로 올려 리스크 제거\n· 물타기·불타기 금지';
    if(showEntry && longSig){ const risk = Math.max(cl - slL, tick), t1 = cl + risk * tp1R, t2 = cl + risk * rrT;
      lbl(i, l - a * 1.3, `LONG ${lScore}/10`, { col: BK, bgc: 'u', sz: 12, tip: `추세 ${lTrend}/3 · 위치 ${lLoc}/3 · 트리거 ${lTrig}/3 · 확인 ${lConf}/1\n진입 ${px(cl, v)} / SL ${px(slL, v)}\n1차(${nf(tp1R, 2)}R) ${px(t1, v)} / 최종(${nf(rrT, 2)}R) ${px(t2, v)}${mgmt}` });
      lns.push({ k: 'l', t1: T[i], t2: tAt(i + 15), p: slL, col: 'd', a: 1, w: 1, dash: true }, { k: 'l', t1: T[i], t2: tAt(i + 15), p: t1, col: 'u', a: .6, w: 1, dot: true }, { k: 'l', t1: T[i], t2: tAt(i + 15), p: t2, col: 'u', a: 1, w: 1 }) }
    if(showEntry && shortSig){ const risk = Math.max(slS - cl, tick), t1 = cl - risk * tp1R, t2 = cl - risk * rrT;
      lbl(i, h + a * 1.3, `SHORT ${sScore}/10`, { up: true, col: BK, bgc: 'd', sz: 12, tip: `추세 ${sTrend}/3 · 위치 ${sLoc}/3 · 트리거 ${sTrig}/3 · 확인 ${sConf}/1\n진입 ${px(cl, v)} / SL ${px(slS, v)}\n1차(${nf(tp1R, 2)}R) ${px(t1, v)} / 최종(${nf(rrT, 2)}R) ${px(t2, v)}${mgmt}` });
      lns.push({ k: 'l', t1: T[i], t2: tAt(i + 15), p: slS, col: 'd', a: 1, w: 1, dash: true }, { k: 'l', t1: T[i], t2: tAt(i + 15), p: t1, col: 'u', a: .6, w: 1, dot: true }, { k: 'l', t1: T[i], t2: tAt(i + 15), p: t2, col: 'u', a: 1, w: 1 }) }
    /* 알림 (마감된 마지막 봉): 원본 알림 조건 */
    if(i === n - 2){ const E = (on, lvl, up, msg) => { if(on && alM >= lvl) ev.push({ up, msg }) };
      E(longSig, 0, true, `★ 통합 롱 진입 ${lScore}/10 · SL ${px(slL, v)}`); E(shortSig, 0, false, `★ 통합 숏 진입 ${sScore}/10 · SL ${px(slS, v)}`);
      E(zEnter, 1, zDir === 1, `눌림 구간 상자에 처음 들어왔어요 (${zScore}/10)`); E(swLowZ, 1, true, '눌림 구간 안에서 저점 손절을 털고 올라왔어요'); E(chUp, 1, true, 'CHoCH 상승 전환 (직전 스윙 고점 종가 돌파)'); E(chDn, 1, false, 'CHoCH 하락 전환 (직전 스윙 저점 종가 이탈)'); E(climax, 1, false, '클라이맥스 경고: 보유 중이면 익절을 고려하세요');
      E(strongB, 2, true, '강한 바닥 반전 (하늘색 번개)'); E(normalB, 2, true, '바닥 반전 (노란 번개)'); E(strongT || normalT, 2, false, '고점 반전 (분홍 삼각형)'); E(brk101, 2, true, '101 EMA 완만화 돌파'); E(sup101, 2, true, '101 EMA 지지');
      E(dip, 2, true, '상승장 0.5 피보나치 푹찍'); E(brkUp && brkScore >= 8, 2, true, `8점 이상 상방 돌파 (${brkScore}/10)`); E(fakeUp, 2, false, '가짜 돌파 (✕)'); E(retestL, 2, true, '돌파 레벨 리테스트 지지');
      E(tlBrkUp, 2, true, '저항선 위로 종가 마감'); E(tlBrkDn, 2, false, '지지선 아래로 종가 마감'); E(swLow, 2, true, '아래쪽 스윕'); E(swHigh, 2, false, '위쪽 스윕'); E(absBull, 2, true, '매수 흡수'); E(BUP[i] || BDN[i], 2, BUP[i], '압축 터짐') }
    if(i === n - 1) S = { zDir, zValid, zDead, zScore, inLong, inShort, inEma, inVp, inTl, inBb, zU, zLo, zT, zSl, bear, regime, htfBias, lScore, sScore, slL, slS, flat, h4Ham, h4Bull, h4Bear, tlSup, tlRes };
    if(DBG){ const r6 = x => fin(x) ? +x.toPrecision(10) : null, b = x => x ? 1 : 0;
      DBG.push([i, stTrend, b(bosUp) + 2 * b(bosDn) + 4 * b(chUp) + 8 * b(chDn), b(strongB) + 2 * b(normalB) + 4 * b(strongT) + 8 * b(normalT) + 16 * b(whaleL) + 32 * b(whaleS),
        b(h4Ham) + 2 * b(h4Bull) + 4 * b(h4Bear) + 8 * b(h4New), b(bullDiv) + 2 * b(bearDiv) + 4 * b(bullDivRecent) + 8 * b(bearDivRecent), b(tlBrkUp) + 2 * b(tlBrkDn) + 4 * b(tlSupBroken) + 8 * b(tlResBroken),
        zDir, b(zValid), zScore, b(inLong) + 2 * b(inShort) + 4 * b(zEnter) + 8 * b(dip) + 16 * b(zDead) + 32 * b(zTouched), b(brkUp) + 2 * b(brkDn) + 4 * b(fakeUp) + 8 * b(fakeDn) + 16 * b(retestL) + 32 * b(retestS), brkScore,
        bsN.concat(bsOk, bsFail).join(','), b(swLW) + 2 * b(swLR) + 4 * b(swHW) + 8 * b(swHR) + 16 * b(wSwL) + 32 * b(upSwL) + 64 * b(swLowZ) + 128 * b(swHighZ), lowSweepCnt, b(absBull) + 2 * b(absBear),
        b(lvlSwL) + 2 * b(lvlSwH) + 4 * b(isMon), lTrend * 1000 + lLoc * 100 + lTrig * 10 + lConf, sTrend * 1000 + sLoc * 100 + sTrig * 10 + sConf, b(longSig) + 2 * b(shortSig) + 4 * b(longRaw) + 8 * b(shortRaw),
        htfBias, regime, b(bear), b(brk101) + 2 * b(sup101) + 4 * b(rej101) + 8 * b(flat) + 16 * b(rising), b(climax) + 2 * b(BUP[i]) + 4 * b(BDN[i]) + 8 * b(TU[i]) + 16 * b(TD[i]) + 32 * b(HOT[i]) + 64 * b(COLD[i]), SPR[i],
        r6(pocPx), r6(hvnTop), r6(hvnBot), r6(zU), r6(zLo), r6(slL), r6(slS), r6(monHi), r6(monLo), r6(PDH[i]), r6(PDL[i]), r6(PWH[i]), r6(PML[i]), r6(tlSup), r6(tlRes),
        b(nearES) + 2 * b(nearER) + 4 * b(nearGS) + 8 * b(nearGR), G1 ? r6(G1.a[i]) : null, G2 ? r6(G2.b[i]) : null]) }
  }

  /* ── 마지막 봉에 그리는 것 ── */
  const li = n - 1, lc = C[li];
  if(showTl && fin(S.tlSup)) lns.push({ k: 's', t1: T[tlL2Bar], p1: tlL2, t2: T[li], p2: S.tlSup, col: 'u', a: tlSupBroken ? .3 : .8, w: 1, dot: tlSupBroken, ext: !tlSupBroken });
  if(showTl && fin(S.tlRes)) lns.push({ k: 's', t1: T[tlH2Bar], p1: tlH2, t2: T[li], p2: S.tlRes, col: 'd', a: tlResBroken ? .3 : .8, w: 1, dot: tlResBroken, ext: !tlResBroken });
  let hwIn = null;
  if(showHw && vpReady && vpArr){ const avg = vpArr.reduce((s, x) => s + x, 0) / vpBins; let run = null, nb = 0;
    for(let b = 0; b <= vpBins; b++){ const empty = b < vpBins && vpArr[b] < avg * hwThr; if(empty && run == null) run = b;
      if(!empty && run != null){ if(b - run >= hwMin && nb < 4){ const bb = vpLo + vpStep * run, bt = vpLo + vpStep * b, inside = lc <= bt && lc >= bb; if(inside) hwIn = [bt, bb];
          boxes.push({ t1: T[Math.max(0, li - vpLen)], t2: null, hi: bt, lo: bb, col: SK, a: inside ? .22 : .1, border: true, ba: .25, label: inside ? `빈 가격대 ${px(bt, v)} ~ ${px(bb, v)}` : '' }); nb++ } run = null } }
    lns.push({ k: 'l', t1: T[Math.max(0, li - vpLen)], t2: null, p: pocPx, col: YW, a: .7, w: 1, dot: true }) }
  const zCol = S.zDir === 1 ? YW : OG, why = (S.inEma ? '이평선 ' : '') + (S.inVp ? '매물대 ' : '') + (S.inTl ? '추세선 ' : '') + (S.inBb ? '볼밴' : '');
  if(showZone && S.zValid){ const zLeft = Math.max(S.zDir === 1 ? shBar : slBar, li - 300), za = S.zScore >= 8 ? .28 : S.zScore >= 5 ? .18 : .1;
    lns.push({ k: 's', t1: T[Math.max(slBar, li - 4000)], p1: lsl, t2: T[Math.max(shBar, li - 4000)], p2: lsh, col: 'w', a: .6, w: 1 });
    boxes.push({ t1: T[zLeft], t2: null, hi: S.zU, lo: S.zLo, col: zCol, a: za, border: true, ba: .9 });
    lns.push({ k: 'l', t1: T[zLeft], t2: null, p: S.zT, col: zCol, a: 1, w: 2, label: `눌림 구간 ${S.zDir === 1 ? '(롱 눌림)' : '(숏 되돌림)'}${S.bear ? ' · BEAR' : ''}: ${S.zScore}/10점 [${why.trim() || '피보나치 단독'}]` },
      { k: 'l', t1: T[zLeft], t2: null, p: S.zSl, col: 'd', a: 1, w: 1, dash: true, label: `SL ${px(S.zSl, v)}` }) }
  if(showBrkLvl){ lns.push({ k: 'l', t1: T[Math.max(0, li - brkLen)], t2: null, p: CHI[li], col: 'u', a: .45, w: 1, dot: true }, { k: 'l', t1: T[Math.max(0, li - brkLen)], t2: null, p: CLO[li], col: 'd', a: .45, w: 1, dot: true }) }
  if(showLiq && fin(recPh) && !phSwept) lns.push({ k: 'l', t1: T[recPhBar], t2: null, p: recPh, col: 'd', a: .35, w: 1, dash: true });
  if(showLiq && fin(recPl) && !plSwept) lns.push({ k: 'l', t1: T[recPlBar], t2: null, p: recPl, col: 'u', a: .35, w: 1, dash: true });
  /* 원본의 개수 한도 (라벨 500 · 선 200 · 상자 100): 오래된 것부터 지워져요 */
  const LL = lns.slice(-200), outLines = LL.filter(q => q.k === 'l' && fin(q.p)), outSegs = LL.filter(q => q.k === 's');
  const outBoxes = boxes.slice(-100).map(b => b.r != null ? { ...b, t2: tAt(b.r) } : b);
  /* 봉마다 값이 있는 선: 리본 · 주요 가격 · 상위 이평선 */
  const ribs = [], paths = [], RC1 = [['u', .18], ['w', .16], [GT, .15]], RC2 = [['u', .12], ['w', .1], [GT, .1]];
  if(showRib){ ribs.push({ a: E1, b: E3, k: FK, cols: RC1 }); if(!is1m) ribs.push({ a: E4, b: E6, k: SKk, cols: RC2 }) }
  if(showPd) paths.push({ v: PDH, col: 'd', a: .5, kind: 'dot' }, { v: PDL, col: 'u', a: .5, kind: 'dot' });
  if(showPw) paths.push({ v: PWH, col: 'd', a: .75, w: 1 }, { v: PWL, col: 'u', a: .75, w: 1 });
  if(showPm) paths.push({ v: PMH, col: 'd', a: .9, w: 2 }, { v: PML, col: 'u', a: .9, w: 2 });
  if(showMon && monOk) paths.push({ v: MONH, col: YW, a: .45, kind: 'cross' }, { v: MONL, col: YW, a: .45, kind: 'cross' });
  if(showOpen) paths.push({ v: DOP, col: GY, a: .6, kind: 'dot' }, { v: WOP, col: GY, a: .75, kind: 'dot' }, { v: MOP, col: GY, a: .9, kind: 'dot' });
  if(showGhost && G1) paths.push({ v: G1.a, col: YW, a: .45, w: 1, kind: 'step' }, { v: G1.b, col: 'w', a: .35, w: 1, kind: 'step' });
  if(showGhost && G2) paths.push({ v: G2.a, col: YW, a: .65, kind: 'dot' }, { v: G2.b, col: 'w', a: .55, kind: 'dot' });

  /* ── 12. 종합 대시보드 (마지막 봉) ── */
  const panel = []; let mtf = null, thesis = null;
  if(showDash){
    const wt = k => waits.has(k), mtfR = ['5m', '15m', '1h', '4h', '1d', '1w'].map(tf => { const s = SEC[tf];
      if(s === cSec) return fTr(c, li);
      if(s > cSec && canAgg(tf, cSec)){ const r = htfB(c, tf, cSec, v, tf === '5m' ? 300 : 1000); if(r.wait) waits.add('mtf'); const m = mapIdx(r.B, c, tf); return fTr(r.B, m.cur[li]) }
      if(!netK) return 0; const rows = hist(v.market, v.sym, tf, v, tf === '5m' ? 300 : 1000); if(rows == null){ waits.add('mtf'); return 0 }
      let j = rows.length - 1; while(j >= 0 && rows[j].time >= T[li] + cSec) j--; return fTr(rows, j) });
    const mSum = mtfR.reduce((s, x) => s + x, 0), aligned = mtfR.every(x => x > 0) || mtfR.every(x => x < 0); mtf = { v: mtfR, sum: mSum, aligned };
    const wUp = WV[li] > 0, wVol = VR[li] >= 1.1, rgS = RGM[li];
    thesis = R(Math.max(0, Math.min(10, 5 + 2.5 * (mSum / 12) + 1.5 * (rgS / 3) + (wUp ? 1 : -1) * (wVol ? 1 : .5))) * 10) / 10;
    const rgTxt = wt('BTC') ? 'BTC 일봉 받는 중…' : (S.regime === 1 ? '위험 선호' : S.regime === -1 ? '위험 회피' : '중립') + ' (BTC 일봉만)' + (S.bear ? ' · BEAR 켜짐' : '');
    panel.push(['시장 국면 (간이)', rgTxt, S.regime === 1 ? 'u' : S.regime === -1 ? 'd' : SV]);
    panel.push(['여러 시간봉 추세', waits.has('mtf') ? '시간봉 받는 중…' : `5m${ARW(mtfR[0])} 15m${ARW(mtfR[1])} 1h${ARW(mtfR[2])} 4h${ARW(mtfR[3])} D${ARW(mtfR[4])} W${ARW(mtfR[5])} = ${mSum}${aligned ? ' 정렬' : ''}`, mSum > 2 ? 'u' : mSum < -2 ? 'd' : SV]);
    panel.push(['시장 구조', stTrend === 1 ? '상승 구조 (HH·HL)' : stTrend === -1 ? '하락 구조 (LH·LL)' : '미정', stTrend === 1 ? 'u' : stTrend === -1 ? 'd' : SV]);
    panel.push(['101 EMA', (lc > E101[li] ? '위 (지지 기대)' : '아래 (저항 주의)') + (S.flat ? ' · 각도완만' : ''), lc > E101[li] ? 'u' : 'd']);
    const h4c0 = h4Cur >= 0 ? h4B[h4Cur] : null, h4Up = h4c0 && h4c0.close > h4c0.open;
    panel.push(['4시간봉 상태', !tfOk4h ? '해당 없음' : wt('4h') ? '4시간봉 받는 중…' : S.h4Ham ? '직전봉 망치형' : S.h4Bull ? '직전봉 상승장악' : S.h4Bear ? '직전봉 하락장악' : (h4Up ? '현재 4H 양봉 진행' : '현재 4H 음봉 진행'),
      !tfOk4h ? SV : S.h4Bear ? 'd' : (S.h4Ham || S.h4Bull || h4Up) ? 'u' : 'd']);
    panel.push(['힘 (파도, 간이)', (wUp ? '오르는 힘' : '내리는 힘') + (wVol ? ' · 돈도 같은 쪽' : ' · 돈 안 따라옴') + (HOT[li] ? ' · 과열' : COLD[li] ? ' · 침체' : '') + (lastTU != null && li - lastTU <= 3 ? ' · 꺾임↑' : lastTD != null && li - lastTD <= 3 ? ' · 꺾임↓' : ''), wUp ? 'u' : 'd']);
    panel.push(['압축 (간이)', `${SPR[li]}/100 ` + (SPR[li] >= sprThr ? '[임박 · 방향은 터짐 표시로]' : '[보통]'), SPR[li] >= sprThr ? OG : SV]);
    panel.push(['눌림 구간', S.zDir === 0 ? '파동 대기' : S.zDead ? '무효 (손절선 이탈)' : !S.zValid ? '숏 되돌림 (롱만 모드: 숨김)' : (S.zDir === 1 ? '롱 눌림 ' : '숏 되돌림 ') + S.zScore + '/10' + (S.inLong || S.inShort ? ' · 구간 진입' : ''), !S.zValid ? SV : zCol]);
    const bs = k => bsN[k] > 0 ? `${bsOk[k]}✓ ${bsFail[k]}✕ /${bsN[k]}` : '–';
    panel.push(['돌파 성적', `8+: ${bs(2)} | 5~7: ${bs(1)} | ~4: ${bs(0)}`, SV]);
    panel.push(['방향 점수 (간이)', `${nf(thesis, 1)} / 10 ` + (thesis >= 6.5 ? '(상승 쪽)' : thesis <= 3.5 ? '(하락 쪽)' : '(중립 부근)'), thesis >= 6.5 ? 'u' : thesis <= 3.5 ? 'd' : SV]);
    panel.push(['진입 점수', allowShort ? `롱 ${S.lScore} / 숏 ${S.sScore}  (기준 ${entryMin})` : `롱 ${S.lScore}  (기준 ${entryMin} · 롱만)`, S.lScore >= entryMin ? 'u' : allowShort && S.sScore >= entryMin ? 'd' : SV]);
    const gLong = !allowShort || S.lScore >= S.sScore, gSl = gLong ? S.slL : S.slS, gRisk = Math.max(Math.abs(lc - gSl), tick), g1 = gLong ? lc + gRisk * tp1R : lc - gRisk * tp1R, g2 = gLong ? lc + gRisk * rrT : lc - gRisk * rrT;
    panel.push(['손익비 가이드', `${gLong ? '롱' : '숏'} SL:${px(gSl, v)} | 1청:${px(g1, v)} | 최종:${px(g2, v)}`, SK]);
    if(hwIn) panel.push(['빈 가격대 안', `${px(hwIn[0], v)} ~ ${px(hwIn[1], v)} (반대편 끝이 다음 목표가 되기 쉬움)`, SK]);
    if(+p.mini) panel.splice(0, panel.length, panel[10], panel[11]) }
  if(Array.isArray(p._dbgT)) texts.forEach(t => p._dbgT.push([t.time, t.text, +t.price.toPrecision(10)]));
  const toS = A => { const o = []; for(let i = 0; i < n; i++) if(fin(A[i])) o.push({ time: T[i], value: A[i] }); return o };
  const xe = ev.length ? { t: T[n - 2], up: ev[0].up, msg: ev.map(e => e.msg).join(' / ') } : null;
  return { x: [], e101: showE101 ? toS(E101) : [], e200: showE200 ? toS(E200) : [],
    _sh:{ boxes: outBoxes, lines: outLines, segs: outSegs, texts: texts.slice(-500), panel, pl: { t: T, ribs, paths } }, _ev: xe,
    _st: { ...S, stTrend, mtf, thesis, spring: SPR[li], bs: [bsN, bsOk, bsFail], waits: [...waits], nTexts: texts.length, recPh, recPl, phSwept, plSwept } };
}

const evAlert = r => r && r._ev ? { t: r._ev.t, up: r._ev.up, msg: r._ev.msg } : null;
const chips = ind => [{ k:'dir', label: +ind.params.dirM ? '롱만으로' : '양방향으로', tip:'통합 진입 방향을 바꿔요 (원본 기본값은 롱만)' }, { k:'mini', label: +ind.params.mini ? '표 펴기' : '표 접기', tip:'대시보드를 "진입 점수 · 손익비" 두 줄만 남기거나 다시 펴요' }];
const chip = (k, ind, v) => { if(k === 'dir') ind.params.dirM = +ind.params.dirM ? 0 : 1; else if(k === 'mini') ind.params.mini = +ind.params.mini ? 0 : 1; else return;
  v.computeInd(ind, true); v.renderLegendInds(); v.app.save() };
const P = { confirm:1, dirM:0, useHtf:1, htfTf:240, alM:0,
  showStruct:0, showBos:1, structLen:5,
  showEntry:1, entryMin:6, entryCool:5, slBuf:0.2, tp1R:1.5, rrT:3.0,
  showRib:1, showE101:1, showE200:1, showEBrk:1, flatLen:5, flatThr:0.35,
  showSig:1, sig1m:1, showDip:1, show4h:1, showDiv:1, showClimax:1, rsiLen:14, sigVol:2.0,
  showZone:1, showZHit:1, bearOpt:0, zPiv:20,
  showHw:1, vpLen:150, vpBins:24, hwThr:0.25, hwMin:2,
  showBrk:1, showRt:1, showBrkLvl:1, brkLen:20, brkMin:5, brkN:30, brkOk:1.0,
  showSwp:1, showLiq:1, showTl:1, showAbs:1, swpLen:10, swpRe:3, absVol:2.2, absBody:0.35,
  showPd:1, showPw:1, showPm:1, showMon:1, showOpen:0,
  showGhost:1, g1Tf:240, g2Tf:1440,
  showDash:1, sprThr:75, showBurst:1, mini:0 };
const LB = { confirm:'봉 마감 확정 신호만 표시 (리페인팅 방지)', dirM:'통합 진입 방향', useHtf:'상위 타임프레임 추세 필터 사용', htfTf:'상위 타임프레임', alM:'알림 받을 신호 (🔔 켰을 때)',
  showStruct:'스윙 라벨 (HH/HL/LH/LL) 표시', showBos:'BOS / CHoCH 선 표시', structLen:'구조 피벗 길이',
  showEntry:'통합 진입 신호 + 손절/익절선 표시', entryMin:'진입 최소 점수 (0~10)', entryCool:'신호 재발생 대기 봉 수', slBuf:'손절 여유 (ATR 배수, 직전 저점보다 조금 더 아래)', tp1R:'1차 청산 위치 (R 배수)', rrT:'최종 목표 손익비 (R:R)',
  showRib:'6층 추세 리본 표시', showE101:'101 EMA 표시 (핵심 이평선)', showE200:'200 EMA 표시', showEBrk:'101 EMA 돌파 / 지지 / 저항 타점 표시', flatLen:'101 EMA 기울기 측정 봉 수', flatThr:'완만 판정 기준 (ATR 배수)',
  showSig:'반전 신호 (바닥⚡ / 고점▼ / 큰손★)', sig1m:'번개·삼각형은 1분봉에서만 (원본 기준)', showDip:"상승장 0.5 피보나치 '푹찍' 타점", show4h:'4시간봉 망치형 / 장악형 경고', showDiv:'RSI 다이버전스 표시', showClimax:'포물선·클라이맥스 경고 (전량 익절 고려)', rsiLen:'RSI 기간', sigVol:'강한 신호/큰손 거래량 배수',
  showZone:'눌림 구간 상자·노란 선·손절선·흰 선 표시', showZHit:'상자에 처음 들어온 봉 표시 (지난 자리)', bearOpt:'BEAR MARKET 모드', zPiv:'파동 피벗 길이',
  showHw:'빈 가격대 하늘색 띠 + 매물 최대 가격(노란 점선)', vpLen:'매물대 계산 기간 (봉)', vpBins:'매물대 칸 수', hwThr:'빈 칸 기준 (평균 매물 대비 비율)', hwMin:'빈 가격대 최소 두께 (칸)',
  showBrk:'종가 돌파 점수 라벨 + ✓✕ 결과', showRt:'돌파 후 리테스트 표시', showBrkLvl:'아직 안 뚫린 가까운 고점·저점 점선', brkLen:'고점·저점 찾기 기간', brkMin:'표시 최소 점수 (0~10)', brkN:'레벨 유효 기간 (봉)', brkOk:'✓ 판정: 레벨에서 더 간 거리 (ATR 배수)',
  showSwp:'스윕 (손절 털고 되돌아온 봉)', showLiq:'아직 안 털린 유동성 자리 점선', showTl:'추세선 (지지선·저항선 + 종가 돌파·이탈)', showAbs:'흡수 (거래량 큰 작은 몸통 봉)', swpLen:'스윕 고점·저점 찾기 (피벗 길이)', swpRe:'재탈환 인정 봉 수 (종가 이탈 후 복귀)', absVol:'흡수 거래량 기준 (배수)', absBody:'흡수 몸통 한도 (몸통/전체길이)',
  showPd:'전일 고가/저가', showPw:'전주 고가/저가', showPm:'전월 고가/저가', showMon:'월요일 범위', showOpen:'오늘·이번 주·이번 달 시가 (회색 점)',
  showGhost:'상위 시간봉 101/200 EMA 표시', g1Tf:'상위 시간봉 1 (계단선)', g2Tf:'상위 시간봉 2 (점)',
  showDash:'왼쪽 위 종합 대시보드 표시', sprThr:'압축 임박 기준', showBurst:'압축 터짐 표시 (압축을 큰 봉으로 벗어난 순간)' };
const GT4 = [[60, '1시간'], [240, '4시간'], [1440, '일봉'], [10080, '주봉']];
DEFS.AIO4 = { label:'올인원 트레이딩 지표 v4 (근사판)', overlay:true, params: P, labels: LB, colors:['rgba(0,0,0,0)', YW, SV],
  series:[{ key:'x', type:'line', name:'' }, { key:'e101', type:'line', name:'101 EMA', w:2 }, { key:'e200', type:'line', name:'200 EMA', w:2 }], fill: SH, title:() => '올인원 v4', calc: aio, alert: evAlert, minAll: 0,
  ui:{ bool:['confirm', 'useHtf', 'showStruct', 'showBos', 'showEntry', 'showRib', 'showE101', 'showE200', 'showEBrk', 'showSig', 'sig1m', 'showDip', 'show4h', 'showDiv', 'showClimax', 'showZone', 'showZHit', 'showHw', 'showBrk', 'showRt', 'showBrkLvl', 'showSwp', 'showLiq', 'showTl', 'showAbs', 'showPd', 'showPw', 'showPm', 'showMon', 'showOpen', 'showGhost', 'showDash', 'showBurst'],
    sel:{ dirM:[[0, '롱만 (원본 기본값)'], [1, '양방향']], htfTf:[[60, '1시간'], [240, '4시간'], [1440, '일봉']], bearOpt:[[0, '자동 (시장 국면 위험 회피 시)'], [1, '켜기'], [2, '끄기']], g1Tf: GT4, g2Tf: GT4,
      alM:[[0, '통합 진입 신호만'], [1, '진입 + 구간 진입·구간 안 스윕·CHoCH·클라이맥스'], [2, '원본 알림 조건 전부 (CME 갭·시간봉 정렬 제외)']] },
    groups:[['0. 공통 / 방향', ['confirm', 'dirM', 'useHtf', 'htfTf', 'alM'], '원본 기본값은 "롱만"이에요 (조정에 매수, 숏은 기본적으로 안 침)'],
      ['A. 시장 구조 (HH/HL/LH/LL · BOS · CHoCH)', ['showStruct', 'showBos', 'structLen']],
      ['C. 통합 진입 엔진 (10점 만점)', ['showEntry', 'entryMin', 'entryCool', 'slBuf', 'tp1R', 'rrT'], '추세 3 + 위치 3 + 트리거 3 + 확인 1. 상위 봉이 반대 방향이면 신호를 내지 않아요'],
      ['1. 추세 리본 & 101 EMA', ['showRib', 'showE101', 'showE200', 'showEBrk', 'flatLen', 'flatThr'], '리본 색: 오름 = 롱 색, 내림 = 흰색, 애매 = 회색. 1분봉에서는 가장 느린 층을 숨겨요'],
      ['2. 반전 신호 & 실전 패턴', ['showSig', 'sig1m', 'showDip', 'show4h', 'showDiv', 'showClimax', 'rsiLen', 'sigVol'], '번개가 꼭 오른다는 뜻은 아니에요. 큰손 별은 거래량으로만 추정해요'],
      ['3. 눌림 구간 (피보나치 눌림, 10점 만점)', ['showZone', 'showZHit', 'bearOpt', 'zPiv'], '근거 4가지: 이평선 3점 · 매물대 3점 · 추세선 2점 · 볼린저 밴드 2점. BEAR 모드면 0.5~0.786 구간, 손절 0.886'],
      ['3-2. 매물대 & 빈 가격대', ['showHw', 'vpLen', 'vpBins', 'hwThr', 'hwMin'], '빈 가격대 안에 둔 손절은 잘 안 지켜지고, 안에 들어오면 반대편 끝이 다음 목표가 되기 쉽다고 원본에 적혀 있어요'],
      ['4. 돌파 점수 (10점 만점)', ['showBrk', 'showRt', 'showBrkLvl', 'brkLen', 'brkMin', 'brkN', 'brkOk'], '되돌아오기 전에 더 가면 ✓, 먼저 레벨 안쪽으로 돌아오면 ✕(회색)'],
      ['5. 스윕 · 추세선 · 흡수', ['showSwp', 'showLiq', 'showTl', 'showAbs', 'swpLen', 'swpRe', 'absVol', 'absBody'], '흡수 상자는 종가로 깨지기 전까지 지지·저항, 깨지면 회색이 돼요'],
      ['6. 주요 가격', ['showPd', 'showPw', 'showPm', 'showMon', 'showOpen'], '원본의 CME 갭은 CME 선물 가격을 받을 수 없어서 빠졌어요. 주봉은 월요일 0시(UTC), 하루는 한국 오전 9시 기준이에요'],
      ['7. 상위 시간봉 이평선', ['showGhost', 'g1Tf', 'g2Tf'], '차트보다 큰 시간봉만 그려요 (직전에 마감된 봉 기준)'],
      ['8. 대시보드 / 압축', ['showDash', 'sprThr', 'showBurst']]], hide:['mini'] }, chips, chip };
DEFS.AIO4.cat = '내 지표'; DEFS.AIO4.desc = '6층 리본·101/200 EMA, 시장 구조(BOS·CHoCH), 피보나치 눌림 구간 점수, 돌파 점수와 ✓✕ 결과, 스윕·흡수·추세선, 전일·전주·전월 고저, 상위 시간봉 이평선, 10점 통합 진입 신호와 종합 대시보드를 한 번에. 원본에 적힌 대로 계산식은 근사값이에요';
LC.IND.META.AIO4 = [DEFS.AIO4.cat, DEFS.AIO4.desc];
Object.assign(LC.IND.GUIDE, {
  AIO4:{ tf:'15분·1시간·4시간봉. 원본 기본값이면 번개·삼각형은 1분봉에서만 떠요. 눌림 구간은 15분~1시간 = 작은 파동, 4시간 = 중간 파동, 일봉 이상 = 큰 조정으로 보라고 원본에 적혀 있어요.',
    col:[[MI, '민트 = 롱 쪽 (리본 오름, 지지, 아래쪽 스윕, LONG 신호)'], [PK, '분홍 = 숏 쪽 (손절선, 위쪽 스윕, 고점 반전)'], [YW, '노랑 = 101 EMA, 눌림 구간 상자와 목표선, Z 점수'], [SK, '하늘색 = 빈 가격대 띠, 강한 바닥 번개, 매수 흡수'], [OG, '주황 = 터짐, 클라이맥스, 큰손 별, 매도 흡수'], [GY, '회색 = 깨진 흡수 상자, 실패한 돌파(✕), 시가 점']],
    sig:'LONG n/10 = 추세(구조·리본·상위 봉) 3 + 위치(눌림 구간·구간 점수·주요 가격 스윕이나 이평선 근처) 3 + 트리거(스윕·반전·흡수·리테스트·101 EMA·CHoCH 등) 3 + 확인(거래량·다이버전스·힘 꺾임·4시간봉 패턴) 1이 기준 점수(기본 6) 이상일 때 떠요. 마우스를 올리면 점수 내역, 진입·손절·1차·최종 목표가 보여요. 원본의 관리 원칙: 바로 안 가면 손절선까지 기다리지 말고 정리, 1차 청산 뒤 손절을 본절로, 물타기·불타기 금지.',
    by:'올려 준 올인원 트레이딩 지표 v4 파인 스크립트를 옮긴 것. 원본에도 "계산식·임계값은 공개되지 않아 정한 근사값"이라고 적혀 있어요. 이 사이트에서 받을 수 없는 CME 선물 갭, USDT 도미넌스, 알트 시총(TOTAL3)은 빠졌고, 시장 국면은 BTC 일봉 추세만으로 판단해요(원본은 셋 중 둘 이상). 피벗에서 같은 값이 나란히 있을 때의 처리는 원본과 다를 수 있어요' } });
if(LC.indPick){ LC.indPick.PRESETS.push({ name:'내 지표 · 올인원 v4', desc:'1시간봉에서 켜세요. 리본·눌림 구간·돌파 점수·10점 진입 신호.', builtin:true, inds:[{ key:'VOL' }, { key:'AIO4' }] });
  const TG = LC.indPick.TAGS; ['내 지표', '올인원', '타점', '스윕', '피보나치', 'EMA', '매물대', '돌파', 'CHoCH'].forEach(k => { TG[k] = [...(TG[k] || []), 'AIO4'] }) }
})();
