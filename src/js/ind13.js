/* 내 지표: 통합 타점 v4.3 (UNI3). 업로드된 파인 스크립트 "통합 타점 v4.3"을 규칙 그대로 옮긴 것.
   탑다운: ① 큰 프레임 방향(30일 방향 + 큰 프레임 EMA101 + 일봉 장세) → ② 큰 프레임 자리(와이코프 박스 안) → ③ 차트 봉 방아쇠
   (구조 전환 CHoCH · ICT 스윕 뒤 CHoCH · 와이코프 SOS/SOW) → ④ 손절(구조 끝 바깥 ATR×0.25) · 익절 1.5R/3R/5R 1/3씩 = 타점 TD.
   패턴 타점 7종(T 일봉 추세돌파 · L/S 박스 스윕 실패 · EW 엘리엇 ①②③④⑦ · BW 파동 스윙 A · MG 투매 반등 · EF 되돌림 실패)과
   분석 표시(ICT 큰 프레임 구조·구역, 스윙 구조 CHoCH · 눌림 상자 · 101 EMA, 와이코프 박스)를 한 지표에 담았어요.
   큰 프레임 · 일봉 · 4시간봉 값은 원본처럼 "직전에 마감된 봉" 값만 써서 지난 표시가 바뀌지 않아요.
   원본의 미결제약정 · VWAP · ADX · 밴드 폭 · 세션 참고 줄과 52개 꼬리표 검증 표는 뺐고, 검증 표는 타점별 성적(판정 · 자리 등급별)으로 대신해요.
   2026-12-21판: 간단 보기(기본 켜짐)는 분석 표시를 숨기고 타점 라벨 · 손절·익절 선 · 짧은 상황판만 남겨요. 강한 타점(T · EW · MG-A · BW)은 진한 큰 라벨,
   보통 타점(TD · L · S · EF · MG-B)은 흐린 작은 라벨. TD · L · S · EF도 기본으로 켜져요.
   2026-12-22판(v4.1): 스윕 롱은 2R에서 1/3 정리 뒤 추적 손절, 반대 방향 타점이 열려 있으면 TD · BW는 쉼, 위험은 강한 타점 0.5% · 보통 타점 0.1%,
   갭으로 손절을 넘으면 시가에 정리, 체결된 봉에서 손절까지 닿은 EW②④⑦은 바로 −1R, 투매반등의 4시간 RSI는 앞서 마감된 봉, 분할 익절 · 손절 이동 · 대기 주문 알림.
   2026-12-23판(v4.2): 엘리엇에 보유 기한(기본 4시간봉 240개 = 40일). 기한이 지나도록 손절에도 마지막 익절에도 닿지 않으면 그 봉 종가에 정리해요 (0이면 v4.1처럼 기한 없음).
   기한이 없던 때는 익절가가 너무 먼 숏이 1년 넘게 남아, 같은 코인의 새 엘리엇④와 롱 쪽 탑다운 · 파동을 막았어요.
   2026-12-24판(v4.3): 엘리엇③ 숏(BTC가 하락장에서 30일 신저가로 마감한 다음 날만), 엘리엇①② 롱 A급은 나눠 팔지 않고 손절을 그대로 둔 채 익절3까지(최대 200봉),
   BTC 하락장에서는 새 탑다운 쉼, 추세돌파 A급(손절 폭 8% 미만)은 위험 2배, 늦게 봤을 때 지금 들어가도 되는지, 아침 점검 알림, 거래소 최소 주문 경고, 실전 기록.
   엘리엇 대기 주문은 봉이 마감될 때 "다음 봉의 조건"(장세 · 알트 · BTC 신저가 · 최근 7일)으로 판단해요 (원본 스캐너와 같아요). 그래서 주문 알림은 다음 봉이 열리자마자 나와요.
   준비 구간: 지그재그 · 박스 · ATR은 앞 봉에 기대서, 차트 첫 봉보다 앞선 1,000봉을 따로 받아 같이 계산하고 차트 구간만 보여 줘요.
   그래서 과거 봉을 더 불러와도 이미 보이던 타점이 바뀌지 않아요. 앞 봉을 받는 동안은 왼쪽 앞부분 표시를 숨겨요.
   EW는 첫 봉보다 앞에서 잡은 포지션이 남아 있을 수 있어서, 더 옛날 봉부터(기한 240봉이면 1,500봉 앞, 기한이 없으면 4,500봉 앞) EW만 따로 돌려 이미 들고 있던 포지션까지 이어받아요 (ewSeed). */
(() => {
const { DEFS, sma, ema, rsiCalc } = LC.IND;
const hist = (...a) => LC.IND.ewHist ? LC.IND.ewHist(...a) : null;
const WARM = 1000, HIDE = 500, DEEP = 4500;   /* 앞에 붙이는 봉 수 · 앞 봉이 없을 때 숨기는 봉 수 · 오래 들고 있는 EW 포지션을 찾으려고 더 거슬러 올라가는 봉 수 (보유 기한이 없을 때) */
const deepOf = p => { const m = Math.max(0, Math.round(+p.ewMaxB || 0)); return m > 0 ? Math.min(DEEP, Math.max(1500, 5 * m)) : DEEP };   /* 기한이 있으면 그 다섯 배만 거슬러 가도 충분해요 (짧은 포지션이 다섯 번 넘게 꼬리를 물어야 달라져요) */
const GY = '#787b86', LG = '#26a69a', SG = '#ef5350', CL = '#089981', CS = '#f23645', AQ = '#00bcd4', FU = '#e040fb', OR = '#ff9800', YL = '#f2c94c', LI = '#76ff03', SV = '#b2b5be', WH = '#e9ecf2', BL = '#42a5f5', PU = '#9c27b0';
const SH = { kind:'shapes', key:'_sh', color: CL, color2: CS, name:'롱 색 / 숏 색' };
const SEC = { '1m':60, '3m':180, '5m':300, '15m':900, '30m':1800, '1h':3600, '2h':7200, '4h':14400, '6h':21600, '8h':28800, '12h':43200, '1d':86400, '3d':259200, '1w':604800 };
const fin = x => x != null && isFinite(x);
const nf = (x, d) => { if(!fin(x)) return '-'; const s = String(+(+x).toFixed(d)); return s === '-0' ? '0' : s };
const fR = x => (x >= 0 ? '+' : '') + nf(x, 2) + 'R';
const sg = x => x >= 0 ? '+' : '';
const pctOf = (a, b) => sg(a - b) + nf((a / b - 1) * 100, 2) + '%';
const kd = t => new Date((t + 32400) * 1000).toISOString().slice(2, 10).replace(/-/g, '/');   /* 한국 날짜 25/10/12 */
const dirT = d => d === 1 ? '상승' : d === -1 ? '하락' : '중립';
const arw = d => d > 0 ? '▲' : '▼';
const gTxt = s => s >= 1 ? '좋음 ◎' : s === 0 ? '보통' : '주의 ⚠';
/* 타점 이름 (라벨 · 알림 · 상황판이 같이 써요). 스캐너와 계산 안쪽은 짧은 영문 이름(TD · L · EW① …)을 그대로 써요 */
const nmK = k => ({ T:'추세돌파', L:'스윕 롱', S:'스윕 숏', TD:'탑다운', BW:'파동', EF:'되돌림', 'MG-A':'투매반등', 'MG-B':'투매반등 B' })[k] || (k.startsWith('EW') ? '엘리엇' + k.slice(2) : k);
const dN = d => d > 0 ? ' 롱' : ' 숏', isWeak = k => k === 'TD' || k === 'EF' || k === 'MG-B' || k === 'L' || k === 'S';
const gMk = s => s >= 1 ? ' ◎' : s <= -1 ? ' ⚠' : '';
/* 엘리엇 규칙 번호 · 이름 · 대기 주문이 살아 있는 봉 수 · 주문 종류 (①③ = 넘어서면 들어가는 역지정가, 나머지는 되돌림을 기다리는 지정가) */
const EW5 = [1, 2, 3, 4, 7], ewNm = k => 'EW' + '①②③④__⑦'[k - 1], ewStop = k => k === 1 || k === 3, ewLife = k => ewStop(k) ? 150 : 100, ewKind = k => ewStop(k) ? '역지정가' : '지정가';
const FWD = Date.UTC(2026, 11, 22, 15) / 1000;   /* 실전 기록 시작: 한국 시간 2026-12-23 0시. 규칙이 정해진 뒤의 신호라 과거 성적보다 믿을 만해요 */
/* 늦게 봤을 때 지금 들어가도 되는지: 0 해당 없음 · 1 들어가도 됨 · 2 늦음. h = 신호 봉에서 지난 시간, x = 지금 가격, tp = 1차 익절이 지났는지.
   원본이 76개 코인으로 확인한 기준: 탑다운 · 스윕 · 파동은 12시간, 엘리엇①②③은 24시간까지 이익이 대부분 남고, 손절 쪽으로 0.5R 넘게 온 자리는 평균 0 근처였어요 */
const lateV = (k, d, e, rk, tp, h, x) => { const ew = k === 'EW①' || k === 'EW②' || k === 'EW③', m = (x - e) * d / rk; if(h <= 0 || !(ew || k === 'TD' || k === 'BW' || k === 'L' || k === 'S')) return 0; return tp || m < -0.5 || (k === 'S' && m > 1) || h > (ew ? 24 : 12) ? 2 : 1 };
/* 수량이 거래소 최소 주문보다 작으면 주문이 거절돼서, 계좌가 얼마부터 되는지 알려요 (자동 = 바이낸스 USDT 선물 기준 BTC 50 · ETH 20 · 나머지 5 USDT, 현물은 5) */
const qWarn = (p, sym, mk, q, x) => { const m = +p.minUsd > 0 ? +p.minUsd : mk === 'spot' ? 5 : /^BTCUS/.test(sym) ? 50 : /^ETHUS/.test(sym) ? 20 : 5, need = m / x; return !(q > 0) || q >= need ? '' : ` ⚠ 최소 주문(약 ${nf(need, 6)}개)보다 작음: 계좌 ${Math.ceil(+p.equity * need / q)} USDT부터 가능` };
const trR = B => B.map((b, i) => i === 0 ? b.high - b.low : Math.max(b.high - b.low, Math.abs(b.high - B[i - 1].close), Math.abs(b.low - B[i - 1].close)));
const rmaA = (a, p) => { const o = new Array(a.length).fill(null); let r = null, s = 0; for(let i = 0; i < a.length; i++){ if(r == null){ s += a[i]; if(i === p - 1){ r = s / p; o[i] = r } } else { r = (r * (p - 1) + a[i]) / p; o[i] = r } } return o };
const hiA = (a, i, n) => { if(i < n - 1) return null; let x = -Infinity; for(let k = i - n + 1; k <= i; k++) if(a[k] > x) x = a[k]; return x };
const loA = (a, i, n) => { if(i < n - 1) return null; let x = Infinity; for(let k = i - n + 1; k <= i; k++) if(a[k] < x) x = a[k]; return x };
const pivH = (B, i, L) => { const m = i - L; if(m - L < 0) return null; const x = B[m].high; for(let k = m - L; k <= i; k++){ if(k === m) continue; if(k < m ? B[k].high > x : B[k].high >= x) return null } return x };
const pivL = (B, i, L) => { const m = i - L; if(m - L < 0) return null; const x = B[m].low; for(let k = m - L; k <= i; k++){ if(k === m) continue; if(k < m ? B[k].low < x : B[k].low <= x) return null } return x };
/* ta.barssince(cond) < n */
const recent = (arr, n) => { const o = new Array(arr.length).fill(false), ago = new Array(arr.length).fill(null); let last = null; for(let i = 0; i < arr.length; i++){ if(arr[i]) last = i; ago[i] = last == null ? null : i - last; o[i] = last != null && i - last < n } return { o, ago } };
/* 정렬된 봉 B에서 시각 t를 담은 봉 번호. 차트 봉마다 "직전에 마감된 봉" = 그 앞 봉 (봉이 아직 안 왔으면 마지막 봉) */
const lastLE = (B, t) => { let a = 0, b = B.length - 1, r = -1; while(a <= b){ const m = (a + b) >> 1; if(B[m].time <= t){ r = m; a = m + 1 } else b = m - 1 } return r };
const prevK = (B, dur, c) => c.map(b => { const j = lastLE(B, b.time); return j < 0 ? -1 : B[j].time + dur > b.time ? j - 1 : j });
const weekOf = D => { const W = []; let cur = null; for(const b of D){ const wk = Math.floor((b.time / 86400 + 3) / 7), t0 = (wk * 7 - 3) * 86400;
  if(!cur || cur.time !== t0){ cur = { time: t0, open: b.open, high: b.high, low: b.low, close: b.close, volume: +b.volume || 0 }; W.push(cur) } else { cur.high = Math.max(cur.high, b.high); cur.low = Math.min(cur.low, b.low); cur.close = b.close; cur.volume += +b.volume || 0 } } return W };
const dowUTC = t => new Date(t * 1000).getUTCDay();

/* ── 와이코프 v5.1: 박스 → Spring/UTAD → SOS/SOW ── */
function wy(B){ const N = B.length, tr = trR(B), a100 = rmaA(tr, 100), va = sma(B.map(b => +b.volume || 0), 20);
  const R = { spr: new Array(N).fill(false), utad: new Array(N).fill(false), sos: new Array(N).fill(false), sow: new Array(N).fill(false), inb: new Array(N).fill(false), T: new Array(N).fill(null), Bt: new Array(N).fill(null), lX: new Array(N).fill(null), sX: new Array(N).fill(null) };
  let lk = false, bxT = null, bxB = null, bxL = null, stL = 0, stS = 0, lV = null, lA = null, lB = null, lR = null, lLeg = null, lX = null, sV = null, sA = null, sB = null, sR = null, sLeg = null, sX = null;
  for(let i = 0; i < N; i++){ const b = B[i], vol = +b.volume || 0;
    let H40 = null, L40 = null; if(i >= 40){ H40 = -Infinity; L40 = Infinity; for(let k = i - 40; k < i; k++){ if(B[k].high > H40) H40 = B[k].high; if(B[k].low < L40) L40 = B[k].low } }
    let spr = false, utad = false, sos = false, sow = false;
    if(!lk && H40 != null && a100[i] != null){ const ww = H40 - L40;
      if(ww <= 6 * a100[i] && ww >= 1.5 * a100[i] && b.close < H40 && b.close > L40){ let tc = 0, bc = 0; const edge = ww * 0.2;
        for(let k = 1; k <= 40; k++){ if(B[i - k].high >= H40 - edge) tc++; if(B[i - k].low <= L40 + edge) bc++ }
        if(tc >= 3 && bc >= 3){ lk = true; bxT = H40; bxB = L40; bxL = i; stL = 0; stS = 0 } } }
    const w = bxT - bxB;
    if(lk && (b.close > bxT + 0.272 * w || b.close < bxB - 0.272 * w || (i - bxL > 200 && stL === 0 && stS === 0))){ lk = false; stL = 0; stS = 0 }
    const inb = lk;
    if(lk){ let fin2 = false;
      if(stL === 0 && b.low < bxB){ stL = 1; lB = i; lV = vol; lA = i > 0 ? va[i - 1] : null; lX = b.low } else if(stL === 1){ lV = Math.max(lV, vol); lX = Math.min(lX, b.low) }
      if(stL === 1){ if(b.close < bxB - 0.272 * w) stL = 0; else if(b.close > bxB){ if(lA == null || lV >= 1.5 * lA){ stL = 2; spr = true; lR = i; lLeg = vol } else stL = 0 } else if(i - lB >= 3) stL = 0 }
      else if(stL === 2){ lLeg = Math.max(lLeg, vol); lX = Math.min(lX, b.low);
        if(b.close < bxB - 0.272 * w) stL = 0; else if(b.close >= bxB + 0.5 * w){ if(lA == null || lLeg >= lA){ sos = true; fin2 = true } stL = 0 } else if(i - lR > 24) stL = 0 }
      if(stS === 0 && b.high > bxT){ stS = 1; sB = i; sV = vol; sA = i > 0 ? va[i - 1] : null; sX = b.high } else if(stS === 1){ sV = Math.max(sV, vol); sX = Math.max(sX, b.high) }
      if(stS === 1){ if(b.close > bxT + 0.272 * w) stS = 0; else if(b.close < bxT){ if(sA == null || sV >= 1.5 * sA){ stS = 2; utad = true; sR = i; sLeg = vol } else stS = 0 } else if(i - sB >= 3) stS = 0 }
      else if(stS === 2){ sLeg = Math.max(sLeg, vol); sX = Math.max(sX, b.high);
        if(b.close > bxT + 0.272 * w) stS = 0; else if(b.close <= bxT - 0.5 * w){ if(sA == null || sLeg >= sA){ sow = true; fin2 = true } stS = 0 } else if(i - sR > 24) stS = 0 }
      if(fin2){ lk = false; stL = 0; stS = 0 } }
    R.spr[i] = spr; R.utad[i] = utad; R.sos[i] = sos; R.sow[i] = sow; R.inb[i] = inb; R.T[i] = inb ? bxT : null; R.Bt[i] = inb ? bxB : null; R.lX[i] = lX; R.sX[i] = sX }
  return R }

/* ── 스윙 구조: 피벗 고점을 종가로 넘으면 상승 구조, 저점을 깨면 하락 구조. 방향이 바뀌면 CHoCH, 같으면 BOS ── */
function bstruct(B, L){ const N = B.length, R = { sd: new Array(N), chU: new Array(N).fill(false), chD: new Array(N).fill(false), bsU: new Array(N).fill(false), bsD: new Array(N).fill(false), loRun: new Array(N), hiRun: new Array(N) };
  let hiV = null, loV = null, hiBrk = false, loBrk = false, sd = 0, loRun = null, hiRun = null;
  for(let i = 0; i < N; i++){ const b = B[i], ph = pivH(B, i, L), pl = pivL(B, i, L);
    if(ph != null){ hiV = ph; hiBrk = false; let m = Infinity; for(let k = Math.max(0, i - L); k <= i; k++) m = Math.min(m, B[k].low); loRun = i >= L ? m : null } else if(loRun != null) loRun = Math.min(loRun, b.low);
    if(pl != null){ loV = pl; loBrk = false; let m = -Infinity; for(let k = Math.max(0, i - L); k <= i; k++) m = Math.max(m, B[k].high); hiRun = i >= L ? m : null } else if(hiRun != null) hiRun = Math.max(hiRun, b.high);
    if(hiV != null && !hiBrk && b.close > hiV){ hiBrk = true; if(sd === -1) R.chU[i] = true; else R.bsU[i] = true; sd = 1 }
    if(loV != null && !loBrk && b.close < loV){ loBrk = true; if(sd === 1) R.chD[i] = true; else R.bsD[i] = true; sd = -1 }
    R.sd[i] = sd; R.loRun[i] = loRun; R.hiRun[i] = hiRun }
  return R }

/* ── 눌림 상자: 진행 중인 파동의 피보 0.382~0.618, 0.707 밖에서 마감하면 이번 그림은 무효 ── */
function bzone(B, L){ const N = B.length, R = { dir: new Array(N).fill(0), inL: new Array(N).fill(false), inS: new Array(N).fill(false), top: new Array(N).fill(null), bot: new Array(N).fill(null), inv: new Array(N).fill(null) };
  let sh = null, sl = null, shB = null, slB = null, pLo = null, pLoB = null, pHi = null, pHiB = null, dead = false, psh = null, psl = null;
  for(let i = 0; i < N; i++){ const b = B[i], ph = pivH(B, i, L), pl = pivL(B, i, L);
    if(ph != null){ const pb = i - L, up = shB != null && slB != null && shB > slB, dn = shB != null && slB != null && slB > shB;
      if(sh == null || !(up || dn)){ sh = ph; shB = pb } else if(up){ if(ph > sh){ if(pLo != null){ sl = pLo; slB = pLoB; pLo = null } sh = ph; shB = pb } }
      else { if(ph > sh){ sh = ph; shB = pb; pHi = null } else { pHi = ph; pHiB = pb } } }
    if(pl != null){ const pb = i - L, up = shB != null && slB != null && shB > slB, dn = shB != null && slB != null && slB > shB;
      if(sl == null || !(up || dn)){ sl = pl; slB = pb } else if(dn){ if(pl < sl){ if(pHi != null){ sh = pHi; shB = pHiB; pHi = null } sl = pl; slB = pb } }
      else { if(pl < sl){ sl = pl; slB = pb; pLo = null } else { pLo = pl; pLoB = pb } } }
    const rtUp = shB != null && slB != null && shB > slB, rtDn = shB != null && slB != null && slB > shB;
    if(rtUp){ if(b.high > sh){ if(pLo != null){ sl = pLo; slB = pLoB; pLo = null } sh = b.high; shB = i } else if(b.low < sl){ sl = b.low; slB = i; pLo = null } }
    else if(rtDn){ if(b.low < sl){ if(pHi != null){ sh = pHi; shB = pHiB; pHi = null } sl = b.low; slB = i } else if(b.high > sh){ sh = b.high; shB = i; pHi = null } }
    const rdy = shB != null && slB != null, zd = rdy ? (shB > slB ? 1 : slB > shB ? -1 : 0) : 0, rg = rdy && sh > sl ? sh - sl : null;
    const za = rg == null ? null : zd === 1 ? sh - rg * 0.382 : zd === -1 ? sl + rg * 0.382 : null, zb = rg == null ? null : zd === 1 ? sh - rg * 0.618 : zd === -1 ? sl + rg * 0.618 : null, zx = rg == null ? null : zd === 1 ? sh - rg * 0.707 : zd === -1 ? sl + rg * 0.707 : null;
    if((psh != null && sh !== psh) || (psl != null && sl !== psl)) dead = false;
    if(zx != null && ((zd === 1 && b.close < zx) || (zd === -1 && b.close > zx))) dead = true;
    const valid = zd !== 0 && rg != null && za != null && !dead, zu = valid ? Math.max(za, zb) : null, zl = valid ? Math.min(za, zb) : null;
    R.dir[i] = valid ? zd : 0; R.inL[i] = valid && zd === 1 && b.low <= zu && b.close >= zl; R.inS[i] = valid && zd === -1 && b.high >= zl && b.close <= zu; R.top[i] = zu; R.bot[i] = zl; R.inv[i] = valid ? zx : null;
    psh = sh; psl = sl }
  return R }

/* ── 큰 프레임 한 번에: ICT 구조 · 레인지 · 구역 + EMA101 + 와이코프 박스 (값은 그 봉 기준, 읽을 때 직전 마감 봉) ── */
function htfPack(B){ const I = LC.IND.ict3, S = I.fStruct(B, 3), Z = I.poiZ(B, 10, true, 3), E = ema(B.map(b => b.close), 101), W = wy(B), N = B.length;
  const xHi = new Array(N), xLo = new Array(N);
  for(let i = 0; i < N; i++){ const ok = S.RH[i] != null && S.RL[i] != null && S.RH[i] > S.RL[i]; xHi[i] = ok ? S.RH[i] : null; xLo[i] = ok ? S.RL[i] : null;
    if(!ok && i >= 29){ let h = -Infinity, l = Infinity; for(let k = i - 29; k <= i; k++){ h = Math.max(h, B[k].high); l = Math.min(l, B[k].low) } xHi[i] = h; xLo[i] = l } }
  return { d: S.D, hi: xHi, lo: xLo, z: Z, e: E, wIn: W.inb, wT: W.T, wB: W.Bt } }
const at = (A, k) => k >= 0 && k < A.length ? A[k] : null;

/* ATR 지그재그 (확정된 피벗만). 부를 때마다 상태를 따로 가져요 */
const zzNew = () => ({ z: 0, ep: null, eb: null });
const zzStep = (s, b, i, th) => { let nw = false, pp = null, pb = null, ph = false;
  if(s.ep == null){ s.ep = b.high; s.eb = i }
  else if(s.z >= 0){ if(b.high >= s.ep){ s.ep = b.high; s.eb = i } else if(th != null && s.ep - b.low > th){ nw = true; pp = s.ep; pb = s.eb; ph = true; s.z = -1; s.ep = b.low; s.eb = i } }
  else { if(b.low <= s.ep){ s.ep = b.low; s.eb = i } else if(th != null && b.high - s.ep > th){ nw = true; pp = s.ep; pb = s.eb; ph = false; s.z = 1; s.ep = b.high; s.eb = i } }
  return [nw, pp, pb, ph] };

/* EF: 직전 파동이 실패할 확률 (원본 계수 그대로) */
const C_LO = [0.23777, 0.0, 3.29787, 0.30616, 41.31528, 45.86479, -0.10035, 0.39456], C_HI = [0.98984, 1.0, 16.97482, 6.66165, 85.45831, 76.95699, 0.88426, 4.49558],
  C_MU = [0.65279, 0.60978, 7.46173, 1.47682, 65.24248, 60.65306, 0.36132, 1.2181], C_SD = [0.19446, 0.48788, 2.84813, 1.15305, 8.73599, 6.2007, 0.15952, 0.68993],
  B_I = [0.1332, 0.1273, 0.0915, -0.08, 0.0058, -0.1145, 0.3128, -0.0496, -0.1115], B_A = [0.2442, -0.5662, 0.0172, -0.1689, -0.0519, -0.04, 0.1887, 0.0759, 0.027], B_F = [-0.3773, 0.439, -0.1087, 0.2489, 0.0461, 0.1545, -0.5015, -0.0263, 0.0846];
const pFail = x => { let sI = B_I[0], sA = B_A[0], sF = B_F[0]; for(let k = 0; k < 8; k++){ const v = x[k], z = fin(v) ? (Math.min(C_HI[k], Math.max(C_LO[k], v)) - C_MU[k]) / C_SD[k] : 0; sI += B_I[k + 1] * z; sA += B_A[k + 1] * z; sF += B_F[k + 1] * z }
  return 100 * Math.exp(sF) / (Math.exp(sI) + Math.exp(sA) + Math.exp(sF)) };

/* 같은 자료에서 잰 타점별 자리 등급 · 큰 프레임 판정 성과 (원본 주석 그대로) */
const H = { T:'주의 +0.99R(222건) · 보통 +1.31R(230건) · 좋음 +4.11R(21건)', L:'주의 +0.35R(204건) · 보통 +0.30R(439건) · 좋음 +0.77R(50건)', S:'주의 +0.06R(1,224건) · 보통 +0.14R(2,387건) · 좋음 +0.20R(292건)',
  E1:'주의 +1.51R(25건) · 보통 +2.15R(24건) · 좋음은 1건뿐', E2:'주의 +0.28R(17건) · 보통 +3.44R(31건) · 좋음 −0.12R(6건) → 표본이 적고 순서가 안 맞음 (등급 무관)', E4:'주의 +0.35R(57건) · 보통 +0.61R(70건) · 좋음 +1.26R(23건)',
  E7:'주의 −0.46R(11건) · 보통 +1.28R(25건) · 좋음 +2.47R(10건)', BW:'주의 +0.15R(288건) · 보통 +0.30R(497건) · 좋음 +0.66R(111건)', MG:'거의 전부 보통 (261건 중 251건) → 이 타점은 등급으로 가릴 수 없음',
  EF:'주의 +0.22R(357건) · 보통 +0.19R(430건) · 좋음 +0.18R(107건) → 이 타점은 등급과 성과가 무관', TD:'주의 +0.16R(1,990건) · 보통 +0.08R(3,915건) · 좋음 +0.28R(233건) → TD는 자리 등급과 성과가 무관 (1시간봉)' };
const V = { T:'판정을 걸고 돌리면 314건 +1.43R · 판정 없이 480건 +1.27R (✓ = 판정 맞음, 30일 상승 + 일봉 EMA101 위 + 평일 진입)', L:'판정 맞음 +0.28R(203건) · 그 밖 +0.38R(490건) → L은 판정과 무관',
  S:'판정이 숏일 때만 받으면 +0.23R(1,735건, 2020 · 2023년은 0 근처) · 판정 없이 받으면 +0.11R(4,067건)', E1:"바닥 반전형이라 판정과 거의 겹치지 않음 (50건 중 4건). '안 맞음'이 정상", E2:"바닥 반전형이라 판정과 겹치지 않음 (54건 중 0건). '안 맞음'이 정상",
  E4:'판정 맞음 +0.67R(47건) · 그 밖 +0.58R(103건)', E7:'판정 맞음 +0.72R(13건) · 그 밖 +1.29R(33건) → 표본이 적음', BW:'판정 맞음 +0.33R(310건) · 그 밖 +0.28R(586건)', MG:"투매 반전형이라 판정과 겹치지 않음 (261건 중 0건). '안 맞음'이 정상", EF:'판정 맞음 +0.47R(115건) · 그 밖 +0.16R(779건)' };
const HV = k => H[k] + '\n이 타점의 큰 프레임 판정별 평균 (같은 자료): ' + V[k];
const SNM = ['추세돌파', '스윕 롱', '스윕 숏', '엘리엇 롱', '엘리엇 숏', '파동', '투매반등', '되돌림', '탑다운'];
const ALTS = ['ETH', 'BNB', 'XRP', 'ADA', 'DOGE', 'SOL', 'LTC', 'LINK', 'TRX', 'BCH', 'AVAX', 'DOT'], BASK = ['BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'DOGE', 'ADA', 'LINK'];

/* BW(파동 스윙) 규칙만 따로 도는 가벼운 계산. "한 방향으로 두 번 잃으면 반대 방향 거래가 끝날 때까지 그 방향은 쉼" 때문에 몇 달 전 결과가 지금 타점을 좌우해요.
   P = 미리 구한 값(피벗 · ATR · 30일 방향 · 주말 · 반대 방향 포지션: 1 = 롱, 2 = 숏이 열려 있음), h = 처음 상태 [잃은 방향, 연속 횟수]. from(초)부터의 진입 목록을 돌려줘요 */
const bwPrep = (B, r30, wk, opp) => { const N = B.length, ph = new Array(N), pl = new Array(N); for(let i = 0; i < N; i++){ ph[i] = pivH(B, i, 4); pl[i] = pivL(B, i, 4) } return { B, atr: rmaA(trR(B), 14), ph, pl, r30, wk, opp } };
function bwRun(P, filt, fee, h, from){
  const { B, atr, ph, pl, r30, wk, opp } = P, N = B.length, p = [], t = [], out = []; let q = null, today = 0, dir = h[0], strk = h[1];
  const add = (x, pr, md) => { const m = p.length; let e = 0; if(m === 0){ p.push(pr); t.push(x); e = 2 } else if(t[m - 1] === x){ if((x === 1 && pr > p[m - 1]) || (x === -1 && pr < p[m - 1])){ p[m - 1] = pr; e = 1 } } else if(fin(md) && Math.abs(pr - p[m - 1]) >= md){ p.push(pr); t.push(x); e = 2 } if(p.length > 10){ p.shift(); t.shift() } return e };
  for(let i = 0; i < N; i++){ const b = B[i], a = atr[i];
    if(i > 0 && Math.floor(b.time / 86400) !== Math.floor(B[i - 1].time / 86400)) today = 0;
    if(q && i > q.i){ let r = null; if((q.s - (q.d > 0 ? b.low : b.high)) * q.d >= 0) r = ((q.d > 0 ? Math.min(q.s, b.open) : Math.max(q.s, b.open)) - q.e) * q.d / q.rk;
      else { q.tr = q.d > 0 ? Math.max(q.tr, b.close) : Math.min(q.tr, b.close); if((q.tr - q.e) * q.d >= q.rk){ let ns = q.tr - q.d * 3 * a; if((q.e - ns) * q.d > 0) ns = q.e; if((ns - q.s) * q.d > 0) q.s = ns } if(i - q.i >= 30) r = (b.close - q.e) * q.d / q.rk }
      if(r != null){ if(r - fee / 100 * q.e / q.rk < -0.05){ today++; strk = dir === q.d ? strk + 1 : 1; dir = q.d } else if(q.d !== dir) strk = 0; q = null } }
    let ev = 0; if(ph[i] != null) ev = add(1, ph[i], a); if(pl[i] != null) ev = Math.max(ev, add(-1, pl[i], a));
    if(ev > 0 && !q && p.length >= 4 && i < N - 1){ const m = p.length, C = p[m - 1], Bb = p[m - 2], A = p[m - 3], S = p[m - 4], lt = t[m - 1], la = Math.abs(S - A), lc = Math.abs(Bb - C);
      if(la > 0 && (lt === -1 ? (Bb < S && C < A) : (Bb > S && C > A)) && lc / la >= 0.618 && lc / la <= 2.618 && Math.abs(Bb - A) / la >= 0.236 && Math.abs(Bb - A) / la <= 0.886){
        const d = -lt, rg = Math.abs(S - C), sl = C - d * 0.2 * a, rk = Math.abs(b.close - sl);
        if((b.close - sl) * d > 0 && (C + d * 0.382 * rg - b.close) * d > 0 && rk > 0 && (C + d * 0.5 * rg - b.close) * d / rk >= 1 && today < 3 && !(dir === d && strk >= 2) && !(opp && opp[i] & (d > 0 ? 2 : 1)) && (!filt || (Math.sign(r30[i] || 0) === d && !wk[i]))){
          q = { i, d, e: b.close, s: b.close - d * 1.5 * rk, rk: 1.5 * rk, tr: b.close }; if(b.time >= from) out.push(b.time * d) } } } }
  return out.join() }
const BWH = [[0, 0], [1, 1], [1, 2], [-1, 1], [-1, 2]];   /* 처음 상태로 가능한 다섯 가지 */

/* EW 타점은 보유 기한(기본 240봉)까지 들고 가고, 그동안 같은 규칙의 새 진입을 막아요. 기한을 0으로 끄면 1년 넘게 들고 가기도 해요 (예: 2025년 10월 급락 뒤에 잡은 ④ 숏).
   그래서 첫 봉보다 deepOf(p)봉 앞에서부터 EW만 따로 돌려, j번째 봉에서 이미 들고 있던 포지션을 구해요.
   돌려주는 값: [①, ②, ③, ④, ⑦] 포지션(없으면 null, mask = 그 옛날 봉들에서 롱 · 숏이 열려 있었는지, L = 옛날 봉 수) · 'wait' 받는 중 · null 더 옛날 봉이 없거나 못 받음 (받은 봉만으로 구한 포지션을 그대로 써요) */
const EWK = new Map();
function ewSeed(c, p, v, mk, sym, cSec, j, day0){
  const t0 = c[0].time, f = t0 - deepOf(p) * cSec, key = [mk, sym, v.tf, t0, j, JSON.stringify(p)].join('|'), hit = EWK.get(key), span = LC.IND.span; if(hit) return hit;
  let wait = false, lost = false; const ask = (m, s, tf, lim, from, need) => { const r = span(m, s, tf, v, lim, from, need); if(r == null) wait = true; else if(r.length && span.miss(m, s, tf, from, v)){ if(span.fail(m, s, tf, v)) lost = true; else wait = true } return r };
  const O = ask(mk, sym, v.tf, 1500, f); ask(mk, sym, '1d', v.lite ? 499 : 1000, f - 250 * 86400, day0); ask('futures', 'BTCUSDT', '1d', 1000, f - 250 * 86400, day0); ALTS.forEach(a => ask('futures', a + 'USDT', '1d', 500, f - 40 * 86400, day0));
  if(wait) return 'wait'; if(lost || !O.length) return null;
  const old = O.filter(b => b.time < t0), L = old.length; if(!L) return null;   /* 상장 첫 봉부터 다 있으면 이어받을 것이 없어요 */
  const S = core(old.concat(c.slice(0, j + 1)), { ...p, simple:1, showTbl:0, showStat:0, useTD:0, useBW:0, useMG:0, useEF:0 }, v, 0, 0, 'deep');
  if(!S._ew) return null; const out = EW5.map((_, k) => S._ew[k] ? { ...S._ew[k], bar: S._ew[k].bar - L } : null); out.mask = S._mask || null; out.L = L;
  EWK.set(key, out); while(EWK.size > 40) EWK.delete(EWK.keys().next().value); return out }

/* 옛날 봉(O)에서 추세돌파 · 스윕 롱/숏 · 엘리엇이 어느 방향으로 열려 있었는지. 파동(BW)은 반대 방향이 열려 있으면 쉬어서, 처음 상태를 옛날 봉에서 구할 때 필요해요 */
const MSK = new Map();
function oldMask(O, p, v, sym){ const key = [v.market, sym, v.tf, O[0].time, O[O.length - 1].time, LC.IND.histVer ? LC.IND.histVer(sym) : 0, JSON.stringify(p)].join('|'), hit = MSK.get(key); if(hit) return hit;
  const r = core(O, { ...p, simple:1, showTbl:0, showStat:0, useTD:0, useBW:0, useMG:0, useEF:0 }, v, 0, 0, 'mask'), m = r._mask || null; if(m) m.miss = r._miss; if(m && !r._miss){ MSK.set(key, m); while(MSK.size > 40) MSK.delete(MSK.keys().next().value) } return m }

/* c = 준비 구간 w봉 + 차트 봉. hide = 차트 앞쪽에서 숨길 봉 수, pre = 앞 봉 상태('ok' · 'wait' · 'bad', 차트가 아니면 '', EW 포지션만 구할 때 'deep', 열린 방향만 구할 때 'mask').
   sd = 옛날에 잡은 EW 포지션까지 따질지 (차트는 늘, 스캐너는 최근에 EW 자리가 있을 때만) */
function core(c, p, v, w = 0, hide = 0, pre = '', sd = !!pre && pre !== 'mask'){
  const n = c.length, R = Math.round, cSec = (v && SEC[v.tf]) || (n > 1 ? c[1].time - c[0].time : 3600);
  const px = x => !fin(x) ? '-' : LC.fmtN ? LC.fmtN(x, v && v.prec != null ? v.prec : LC.autoPrec(x)) : String(x);
  if(n < 60) return { x: [], _sh:{ panel:[['통합 타점', '봉이 모자라요', GY]] } };
  const mk = v && (v.market === 'spot' || v.market === 'futures') ? v.market : 'futures', sym = (v && v.sym) || 'BTCUSDT', base = sym.replace(/(USDT|USDC|USD|BUSD)$/, '');
  /* ── 입력 ── */
  const b1 = k => +p[k] !== 0, onlyVal = b1('onlyVal'), simple = b1('simple'), vis = k => b1(k) && !simple;
  const useTD = b1('useTD'), tdBear = b1('tdBear'), needBox = b1('needBox'), wkSkip = b1('wkSkip'), useCh = b1('useCh'), useIct = b1('useIct'), useSos = b1('useSos'), r1 = +p.r1, r2 = +p.r2, r3 = +p.r3, maxRisk = +p.maxRisk, sGate = b1('sGate');
  const equity = +p.equity, riskT = +p.riskT, riskTA = Math.max(1, +p.riskTA || 1), riskB = +p.riskB, riskN = +p.riskN, skipOpp = b1('skipOpp'), alMove = b1('alMove'), alStrong = b1('alStrong'), mornOn = b1('mornOn'), mornH = R(+p.mornH || 0), only1 = pre === 'deep' || pre === 'mask', fee = +p.fee, btcLen = Math.max(10, R(+p.btcLen)), maLen = Math.max(10, R(+p.maLen)), wkLen = Math.max(5, R(+p.wkLen));
  const useT = b1('useT'), entN = Math.max(2, R(+p.entN)), exN = Math.max(2, R(+p.exN)), atrK = +p.atrK, maxW = +p.maxW, useReg = b1('useReg'), relMax = +p.relMax, tp1R = +p.tp1R, tp1P = +p.tp1P, be1 = b1('be1'), tp2R = +p.tp2R;
  const useL = b1('useL'), useS = b1('useS'), boxLen = Math.max(6, R(+p.boxLen)), minH = +p.minH, maxHL = +p.maxHL, maxHS = +p.maxHS, devR = +p.devR, reclaimN = Math.max(1, R(+p.reclaimN)), failN = Math.max(1, R(+p.failN)), stopAtr = +p.stopAtr, rrL = +p.rrL, lTrail = b1('lTrail'), lTrlK = +p.lTrlK, rrS = +p.rrS, holdMult = Math.max(0, R(+p.holdMult)), useMaL = b1('useMaL'), skipWkL = b1('skipWkL'), skipWkS = b1('skipWkS'), bearS = b1('bearS');
  const useEW = b1('useEW'), ewAOnly = b1('ewAOnly'), useEWs = b1('useEWs'), useEW3 = b1('useEW3'), ewFull = b1('ewFull'), ewMult = +p.ewMult, ewMaxB = Math.max(0, R(+p.ewMaxB || 0)), useBW = b1('useBW'), bwFilt = b1('bwFilt'), useMG = b1('useMG'), mgAOnly = b1('mgAOnly'), useEF = b1('useEF');
  const showTbl = b1('showTbl'), showStat = b1('showStat'), showZone = b1('showZone'), showLoc = b1('showLoc'), showRef = vis('showRef'), showVd = vis('showVd'), showHBox = vis('showHBox'), showBrk = vis('showBrk');
  const showPd = vis('showPd'), showSw = vis('showSw'), showPoi = vis('showPoi'), showMid = b1('showMid'), showIct = vis('showIct'), bsShow = simple ? 0 : R(+p.bsShow), showBz = vis('showBz'), showE101 = vis('showE101'), showWy = vis('showWy');
  const tOk = cSec <= 86400, isIntr = cSec < 86400, lTfOk = !onlyVal || cSec === 14400, sTfOk = !onlyVal || cSec === 3600, txTfOk = !onlyVal || cSec === 3600 || cSec === 14400,
    ewTfOk = !onlyVal || cSec === 14400, bwTfOk = !onlyVal || cSec === 14400, mgTfOk = !onlyVal || cSec === 900, efTfOk = (!onlyVal || cSec === 3600) && base !== 'BTC';
  const ctxSel = R(+p.ctx), ctxTf = ctxSel === 1 ? '4h' : ctxSel === 2 ? '1d' : ctxSel === 3 ? '1w' : cSec < 14400 ? '4h' : cSec < 86400 ? '1d' : '1w', ctxTxt = { '4h':'4시간봉', '1d':'일봉', '1w':'주봉' }[ctxTf];
  /* ── 자료: 일봉(이 코인 · BTC) · 4시간봉 · 큰 프레임 ── */
  /* from까지 필요한 옛 봉이 아직 없으면 miss (그동안 왼쪽 앞부분은 숨겨요). 날이 바뀌면 새 일봉을 바로 다시 받아요 (전일 종가를 쓰니까) */
  const t0 = c[0].time, tL = c[n - 1].time, day0 = Math.floor(tL / 86400) * 86400; let miss = false;
  const span = (m, s, tf, lim, from, need) => { if(!LC.IND.span) return null; const r = LC.IND.span(m, s, tf, v, lim, from, need); if(r == null || (r.length && LC.IND.span.miss(m, s, tf, from, v))) miss = true; return r };
  const ewAny = useEW || useEWs || useEW3, ewOn = ewAny && ewTfOk, mgOn = useMG && mgTfOk, efOn = useEF && efTfOk;
  const D = span(mk, sym, '1d', v && v.lite ? 499 : 1000, t0 - 250 * 86400, day0),   /* lite: 스캐너가 코인을 많이 훑을 때 (일봉 499개면 넉넉해요) */
    BD = span('futures', 'BTCUSDT', '1d', 1000, t0 - 250 * 86400, day0);
  const h4R = cSec === 14400 ? [] : span(mk, sym, '4h', 1000, cSec < 14400 ? t0 - 600 * 14400 : Infinity) || [];
  /* 타점마다 필요한 추가 자료는 그 분봉에서만 받아요 */
  const AL0 = ewOn || (showTbl && !simple) ? ALTS.map(a => span('futures', a + 'USDT', '1d', 500, t0 - 40 * 86400, day0)) : [];
  const B15 = mgOn ? span('futures', 'BTCUSDT', '15m', 1500, t0 - 96 * 900, tL) : null, B4 = mgOn ? span('futures', 'BTCUSDT', '4h', 500, t0 - 100 * 14400) : null, B1 = efOn ? span('futures', 'BTCUSDT', '1h', 1500, t0 - 720 * 3600, tL) : null;
  if(!D || !BD) return { x: [], _sh:{ panel:[['통합 타점', '일봉 자료 받는 중…', GY]] }, _st:{ wait: true } };
  if(pre && !only1 && miss && !hide){ hide = Math.min(HIDE, (n - w) >> 1); pre = 'wait' }
  if(D.length < 40 || BD.length < 40){ const why = v && v.market === 'hl' ? '하이퍼리퀴드 종목은 일봉 자료가 없어서 쓸 수 없어요' : D.length > 0 && D.length < 40 && BD.length >= 40 ? '일봉이 40개가 안 돼서 아직 쓸 수 없어요' : '일봉 자료를 못 받았어요. 잠시 뒤 다시 받아요';
    return { x: [], _sh:{ panel:[['통합 타점', why, GY]] }, _st:{ bad: why } } }
  const I = LC.IND.ict3, H4 = cSec === 14400 ? c : cSec < 14400 ? (() => { const g = I.htfBars(c, '4h', cSec, null, 0).bars; if(!h4R.length || !g.length) return h4R.length ? h4R : g; const a = t0 % 14400 === 0 ? g[0].time : g[1] ? g[1].time : Infinity; return h4R.filter(b => b.time < a).concat(g.filter(b => b.time >= a)) })() : h4R;
  const W = weekOf(D), X = ctxTf === '4h' ? H4 : ctxTf === '1d' ? D : W, xDur = SEC[ctxTf];
  /* 일봉 값 (k = 전일) */
  const dTr = trR(D), dC = D.map(b => b.close), dH = D.map(b => b.high), dL = D.map(b => b.low), dAtrA = sma(dTr, 20), dMaA = sma(dC, maLen), dK = prevK(D, 86400, c);
  const dHH = D.map((_, i) => hiA(dH, i, entN)), dLL = D.map((_, i) => loA(dL, i, exN)), dR30A = dC.map((x, i) => i >= 30 ? x / dC[i - 30] - 1 : null);
  const bC = BD.map(b => b.close), bMaA = sma(bC, btcLen), bM50A = sma(bC, 50), bM200A = sma(bC, 200), bK = prevK(BD, 86400, c), bR30A = bC.map((x, i) => i >= 30 ? x / bC[i - 30] - 1 : null), bLoA = bC.map((_, i) => loA(bC, i, 30));
  const wMaA = sma(W.map(b => b.close), wkLen), wK = prevK(W, 604800, c);
  const HX = htfPack(X), xK = prevK(X, xDur, c), HD = ctxTf === '1d' ? HX : htfPack(D);
  /* 4시간봉: EMA200 (L 필터) · T 자리 */
  const k4 = prevK(H4, 14400, c), h4E200 = ema(H4.map(b => b.close), 200), h4W = wy(H4), h4S = bstruct(H4, 5), h4Z = bzone(H4, 20), h4E101 = ema(H4.map(b => b.close), 101);
  const h4Spr = recent(h4W.spr, 24).o, h4Ch = recent(h4S.chU, 24).o, h4Sos = recent(h4W.sos, 12).o;
  /* ── 차트 봉 ── */
  const O = c.map(b => b.open), Hh = c.map(b => b.high), Ll = c.map(b => b.low), Cc = c.map(b => b.close), Vv = c.map(b => +b.volume || 0), T = c.map(b => b.time), tr = trR(c);
  const atrV = rmaA(tr, 14), atrS = sma(tr, 14), e101 = ema(Cc, 101), cE200 = ema(Cc, 200);
  const bsLen = cSec <= 900 ? 7 : cSec < 86400 ? 5 : 3, bzLen = cSec <= 900 ? 30 : cSec < 86400 ? 20 : 10, BS = bstruct(c, bsLen), BZ = bzone(c, bzLen), WY = wy(c);
  const chUr = recent(BS.chU, 24), chDr = recent(BS.chD, 24), sprR = recent(WY.spr, 24), utR = recent(WY.utad, 24), sosR = recent(WY.sos, 12).o, sowR = recent(WY.sow, 12).o;
  /* 새 날의 일봉까지 받아야 어제 종가가 확정값이에요 (날이 바뀐 직후 몇 초는 옛 종가로 계산될 수 있어서, 그동안은 봉이 열리자마자 알리는 일을 미뤄요). 상장이 끝난 듯한 알트는 기다리지 않아요 */
  const lastT = B => B[B.length - 1].time, fresh = lastT(D) >= day0 && lastT(BD) >= day0 && (!ewOn || AL0.every(B => !B || !B.length || lastT(B) >= day0 || lastT(B) < day0 - 3 * 86400));
  /* 봉마다 읽는 값 */
  const g = (A, K, i) => at(A, K[i]);
  const dCl = i => g(dC, dK, i), dR30 = i => g(dR30A, dK, i), bCl = i => g(bC, bK, i), bMa = i => g(bMaA, bK, i);
  const btcUp = i => fin(bCl(i)) && fin(bMa(i)) && bCl(i) > bMa(i), coinUp = i => fin(dCl(i)) && fin(g(dMaA, dK, i)) && dCl(i) > g(dMaA, dK, i);
  const btcLow = i => { const x = bCl(i), lo = g(bLoA, bK, i); return fin(x) && fin(lo) && x <= lo * 1.0001 }, b7 = Math.max(1, Math.min(1900, R(604800 / cSec))), chg7 = i => i >= b7 ? O[i] / O[i - b7] - 1 : null;   /* BTC 전일 종가가 30일 중 가장 낮은지 · 이 봉 시가까지 이 코인의 최근 7일 (EW③) */
  const bias = i => coinUp(i) && btcUp(i) ? 1 : (!coinUp(i) && !btcUp(i)) ? -1 : 0, biasTxt = b => b === 1 ? '상승장' : b === -1 ? '하락장' : '혼조';
  const wkUp = i => fin(g(W.map(b => b.close), wK, i)) && g(wMaA, wK, i) != null && g(W.map(b => b.close), wK, i) > g(wMaA, wK, i);
  const wClA = W.map(b => b.close), wkUpA = c.map((_, i) => { const a = g(wClA, wK, i), m = g(wMaA, wK, i); return a != null && m != null && a > m });
  const hE = c.map((_, i) => g(HX.e, xK, i)), hIn = c.map((_, i) => !!g(HX.wIn, xK, i)), hT = c.map((_, i) => g(HX.wT, xK, i)), hB = c.map((_, i) => g(HX.wB, xK, i)), hDir = c.map((_, i) => g(HX.d, xK, i) || 0);
  const hHi = c.map((_, i) => g(HX.hi, xK, i)), hLo = c.map((_, i) => g(HX.lo, xK, i)), hZ = c.map((_, i) => g(HX.z, xK, i) || {});
  const biasA = c.map((_, i) => bias(i)), r30A = c.map((_, i) => dR30(i));
  const vdL = c.map((_, i) => fin(r30A[i]) && r30A[i] > 0 && hE[i] != null && Cc[i] > hE[i] && biasA[i] !== -1), vdS = c.map((_, i) => fin(r30A[i]) && r30A[i] < 0 && hE[i] != null && Cc[i] < hE[i] && biasA[i] !== 1);
  const vdDir = i => vdL[i] ? 1 : vdS[i] ? -1 : 0;
  const isWk = c.map(b => { const d = dowUTC(b.time + cSec); return d === 6 || d === 0 }), isWkO = c.map(b => { const d = dowUTC(b.time); return d === 6 || d === 0 });
  const vdOk = (d, j, i) => j >= 0 && (d > 0 ? vdL[j] : vdS[j]) && hIn[j] && !isWk[i];
  /* ICT 자리: 큰 프레임 구역 안 · 최근 12봉 안에 반대편 구역 근처 */
  const inBP = c.map((b, i) => { const z = hZ[i]; return z.bT != null && b.low <= z.bT && b.close >= z.bB }), inSP = c.map((b, i) => { const z = hZ[i]; return z.sB != null && b.high >= z.sB && b.close <= z.sT });
  const nearBP = c.map((b, i) => { const z = hZ[i]; return z.nbT != null && loA(Ll, i, 12) != null && loA(Ll, i, 12) <= z.nbT && b.close >= z.nbB }), nearSP = c.map((b, i) => { const z = hZ[i]; return z.nsB != null && hiA(Hh, i, 12) != null && hiA(Hh, i, 12) >= z.nsB && b.close <= z.nsT });
  const hMid = i => hHi[i] != null && hLo[i] != null ? (hHi[i] + hLo[i]) / 2 : null, disc = i => hMid(i) != null && Cc[i] < hMid(i), prem = i => hMid(i) != null && Cc[i] > hMid(i);
  /* ICT 스윕 뒤 CHoCH (피벗 3, 스윕 뒤 24봉 안) */
  const icUp = new Array(n).fill(false), icDn = new Array(n).fill(false), icURef = new Array(n).fill(null), icDRef = new Array(n).fill(null);
  { let lH = null, lL = null, uBar = null, uLow = null, uLvl = null, dBar = null, dHigh = null, dLvl = null;
    for(let i = 0; i < n; i++){ const b = c[i], ph = pivH(c, i, 3), pl = pivL(c, i, 3);
      if(uBar != null){ if(b.low < uLow || i - uBar > 24) uBar = null; else if(b.close > uLvl){ icUp[i] = true; icURef[i] = uLow; uBar = null } }
      if(dBar != null){ if(b.high > dHigh || i - dBar > 24) dBar = null; else if(b.close < dLvl){ icDn[i] = true; icDRef[i] = dHigh; dBar = null } }
      if(lL != null && b.low < lL && b.close > lL && lH != null && lH > b.close){ uBar = i; uLow = b.low; uLvl = lH }
      if(lH != null && b.high > lH && b.close < lH && lL != null && lL < b.close){ dBar = i; dHigh = b.high; dLvl = lL }
      if(ph != null) lH = ph; if(pl != null) lL = pl } }
  const icURec = recent(icUp, 12).o, icDRec = recent(icDn, 12).o;
  /* 자리 점수: 되돌림형 = 같은 편 구역 안(+1) − 반대편 구역 근처(1), 돌파형 = 거기에 Spring/UTAD 최근 24봉(+1) */
  const locLP = i => (inBP[i] ? 1 : 0) - (nearSP[i] ? 1 : 0), locSP = i => (inSP[i] ? 1 : 0) - (nearBP[i] ? 1 : 0), locLB = i => locLP(i) + (sprR.o[i] ? 1 : 0), locSB = i => locSP(i) + (utR.o[i] ? 1 : 0);
  const locOf = (d, brk, j) => j < 0 ? 0 : d > 0 ? (brk ? locLB(j) : locLP(j)) : (brk ? locSB(j) : locSP(j));
  const vdTxt = (d, j, i) => { const ok = d > 0 ? vdL[j] : vdS[j], b = biasA[j];
    return `\n\n— 큰 프레임 판정 (${ctxTxt}, ${d > 0 ? '롱' : '숏'} 기준) —\n${vdOk(d, j, i) ? '맞음 ○' : '안 맞음 ✕'} = 방향 ${ok ? '○' : '✕'} (30일 ${fin(r30A[j]) && r30A[j] > 0 ? '상승' : '하락'} · EMA101 ${hE[j] != null && Cc[j] > hE[j] ? '위' : '아래'} · 장세 ${biasTxt(b)}) · 박스 ${hIn[j] ? '안 ○' : '밖 ✕'} · ${isWk[i] ? '주말 ✕' : '평일 ○'}` };
  const locTxt = (d, brk, j, i, hs) => { const sc = locOf(d, brk, j), opp = d > 0 ? nearSP[j] : nearBP[j], same = d > 0 ? inBP[j] : inSP[j], w = d > 0 ? sprR.o[j] : utR.o[j], ch = d > 0 ? chUr.o[j] : chDr.o[j];
    let t = vdTxt(d, j, i) + '\n\n— 자리 (ICT · 구조 · 와이코프, 참고) —\n자리 등급: ' + gTxt(sc);
    if(opp) t += `\n· ${ctxTxt} ${d > 0 ? '저항' : '지지'} 구역 근처 −1 (ICT 원본 규칙: 이런 자리의 ${d > 0 ? '롱' : '숏'}은 금지)`;
    if(same) t += `\n· ${ctxTxt} ${d > 0 ? '지지' : '저항'} 구역 안 +1`;
    if(w) t += `\n· 와이코프 ${d > 0 ? 'Spring' : 'UTAD'} 최근 24봉 안` + (brk ? ' +1' : ' (되돌림형 타점은 점수에 넣지 않음)');
    t += `\n· ICT ${ctxTxt} 구조 ${dirT(hDir[j])} · ${disc(j) ? '디스카운트' : prem(j) ? '프리미엄' : '중간'} / 스윙 구조 ${dirT(BS.sd[j])}${ch ? ' (최근 CHoCH)' : ''} / 와이코프 박스 ${WY.inb[j] ? '안' : '밖'}`;
    return t + '\n이 타점의 자리별 평균 (같은 자료): ' + hs };
  const ctxT = i => { const b = biasA[i]; return `\n\n— 지금 흐름 (참고) —\n장세: ${biasTxt(b)} (BTC ${btcLen}일선 ${btcUp(i) ? '위' : '아래'}, 이 코인 ${maLen}일선 ${coinUp(i) ? '위' : '아래'}, 주봉 ${wkLen}주선 ${wkUpA[i] ? '위' : '아래'})` };
  /* ── 결과 모으기 ── */
  const sig = new Array(n).fill(0), ents = [];   /* 스캐너 · 숨긴 지표의 작은 삼각형이 쓰는 진입 자리와 최근 진입 몇 개 */
  const enter = (i, d, nm, e, s, t) => { sig[i] = d; ents.push({ i, d, nm, e, s, t }); if(ents.length > 12) ents.shift() };
  const texts = [], boxes = [], lines = [], dots = [], trades = [], evs = [], riskUsdB = equity * riskB / 100, riskUsdN = equity * riskN / 100, riskUsdT = equity * riskT / 100, qW = (q, x) => qWarn(p, sym, mk, q, x);
  const A = () => new Array(n).fill(null);
  const xE = A(), xS = A(), xT = A(), tEa = A(), tSa = A(), tT1a = A(), tT2a = A(), lEa = A(), lSa = A(), lTa = A(), sEa = A(), sSa = A(), sTa = A(), vEa = A(), vSa = A(), vTa = A(), efA = A(), ewLn = Object.fromEntries(EW5.map(k => [k, A()]));   /* ewLn = 엘리엇 대기 주문 가격 (점선) */
  /* 강한 타점 = 진한 큰 라벨, 보통 타점(TD · L · S · EF · MG-B) = 흐린 작은 라벨 */
  const lbl = (i, d, short, tip, bgc, weak) => texts.push({ time: T[i], price: d > 0 ? Ll[i] : Hh[i], up: d < 0, text: short, col: '#ffffff', bgc: bgc || (d > 0 ? LG : SG), bga: weak ? .45 : .95, sz: weak ? 9 : 12, tip });
  const holdL = lTrail ? 360 : boxLen * holdMult;
  /* 알림: 강한 타점은 ★를 붙이고, "강한 타점만"이면 보통 타점은 보내지 않아요 */
  /* x = 스캐너가 자기 문장을 쓸 때 보는 값 (a: in 진입 · tp 일부 익절 · mv 손절 이동 · end 종료 · ord 대기 주문 · off 대기 끝 · morn 아침 점검). x.now면 봉이 열리자마자 정해진 일이라 마감을 기다리지 않고 알려요 */
  const ev = (i, up, msg, weak, x) => { if(!(alStrong && weak)) evs.push({ i, up, msg, x }) };
  const small = (i, d, text, tip) => texts.push({ time: T[i], price: d > 0 ? Hh[i] : Ll[i], up: d > 0, text, col: '#000000', bgc: AQ, bga: .6, sz: 9, tip });
  /* 포지션: 3단계 분할 익절 · 끝 라벨 · 성적 */
  const open = (d, i, e, s, t1, t2, t3, f1, f2, maxB, si, nm, k, brk) => { const j = i - k; return { t: T[i], d, e, s, rk: Math.max(Math.abs(e - s), 1e-12), t1, t2, t3, f1, f2, st: 0, real: 0, rem: 1, bar: i, maxBars: maxB, si, nm, trail: e, al: s, loc: locOf(d, brk, j), vd: vdOk(d, j, i) } };
  const closeR = (q, pr) => q.real + q.rem * (pr - q.e) * q.d / q.rk, NEXT = q => fin(q.t1) && q.st < 1 ? q.t1 : fin(q.t2) && q.st < 2 ? q.t2 : q.t3;   /* NEXT = 다음 익절가 */
  const mgr3 = (q, i) => { let r = null; const st0 = q.st, adv = q.d > 0 ? Ll[i] : Hh[i], fav = q.d > 0 ? Hh[i] : Ll[i];
    if((adv - q.s) * q.d <= 0) r = closeR(q, q.d > 0 ? Math.min(q.s, O[i]) : Math.max(q.s, O[i]));
    else { if(q.st === 0 && (fav - q.t1) * q.d >= 0){ q.real += q.f1 * (q.t1 - q.e) * q.d / q.rk; q.rem -= q.f1; q.st = 1; q.s = q.e }
      if(q.st === 1 && fin(q.t2) && (fav - q.t2) * q.d >= 0){ q.real += q.f2 * (q.t2 - q.e) * q.d / q.rk; q.rem -= q.f2; q.st = 2; q.s = q.t1 }
      if(q.st === 2 && fin(q.t3) && (fav - q.t3) * q.d >= 0) r = closeR(q, q.t3); else if(q.maxBars > 0 && i - q.bar >= q.maxBars && i < n - 1){ q.tmo = true; r = closeR(q, Cc[i]) } }
    if(r == null && q.st > st0) part(q, st0, i);
    return r };
  /* 일부 익절: 작은 라벨과 알림 (남은 물량 손절이 어디로 갔는지) */
  const part = (q, st0, i) => { const sold = (st0 < 1 ? q.f1 : 0) + (q.st > 1 ? q.f2 : 0), nmD = nmK(q.nm) + dN(q.d), pc = nf(sold * 100, 0) + '%', dst = px(q.s) + (q.st > 1 ? ' (1차 익절가)' : ' (진입가)');
    small(i, q.d, '익절 ' + pc, `${nmD} ${q.st > 1 ? '2차' : '1차'} 익절가 ${px(q.st > 1 ? q.t2 : q.t1)} 에 닿음\n${pc} 정리하고 남은 물량 손절을 ${dst} 로`); q.al = q.s;
    if(alMove) ev(i, q.d > 0, `${nmD} 일부 익절 | ${sym} ${st0 < 1 && q.st > 1 ? px(q.t1) + ' · ' + px(q.t2) : px(q.st > 1 ? q.t2 : q.t1)} 에서 ${pc} 정리 · 남은 물량 손절을 ${dst} 로`, isWeak(q.nm), { a: 'tp', k: q.nm, d: q.d, at: st0 < 1 && q.st > 1 ? [q.t1, q.t2] : [q.st > 1 ? q.t2 : q.t1], pc, s: q.s, st: q.st }) };
  const end = (q, r0, i) => { const Rr = r0 - fee / 100 * q.e / q.rk, weak = isWeak(q.nm), nmD = nmK(q.nm) + dN(q.d), xp = q.e + (r0 - q.real) / q.rem * q.rk * q.d; trades.push({ si: q.si, R: Rr, vd: q.vd, loc: q.loc, t: T[i], t0: q.t, d: q.d, nm: q.nm, e: q.e, rk: q.rk });
    texts.push({ time: T[i], price: q.d > 0 ? Hh[i] : Ll[i], up: q.d > 0, text: nmK(q.nm) + ' ' + fR(Rr), col: '#ffffff', bgc: Rr >= 0 ? '#00897b' : '#e53935', bga: .9,
      tip: `${nmD} 종료${q.tmo ? ` (보유 기한 ${q.maxBars}봉)` : ''}\n진입 ${px(q.e)} · 정리 ${px(xp)} · 보유 ${i - q.bar}봉\n최종 ${fR(Rr)} = ${sg(Rr)}${nf((weak ? riskUsdN : riskUsdB) * Rr, 2)} USDT (수수료 포함)` });
    ev(i, Rr >= 0, `${nmD} 종료 | ${sym} ${px(xp)} 에서 정리${q.tmo ? ` (보유 기한 ${q.maxBars}봉이 지남 · 남은 물량을 지금 시장가로 정리하세요)` : ''} · ${fR(Rr)}`, weak, { a: 'end', k: q.nm, d: q.d, e: q.e, xp, R: Rr, tmo: q.tmo ? q.maxBars : 0, same: i === q.bar }); return Rr };
  const lblIn = (q, i, title, why, val, k, brk, hs) => { const weak = isWeak(q.nm), ru = weak ? riskUsdN : riskUsdB, qty = ru / q.rk;
    let t = title + '\n' + why + `\n\n진입: ${px(q.e)}\n손절: ${px(q.s)} (${pctOf(q.s, q.e)})`;
    if(fin(q.t1)) t += `\n익절1: ${px(q.t1)} (${pctOf(q.t1, q.e)}, ${nf(Math.abs(q.t1 - q.e) / q.rk, 1)}R)`; if(fin(q.t2)) t += `\n익절2: ${px(q.t2)} (${pctOf(q.t2, q.e)})`; if(fin(q.t3)) t += q.hold ? `\n익절: ${px(q.t3)} (${pctOf(q.t3, q.e)}, ${nf(Math.abs(q.t3 - q.e) / q.rk, 1)}R) 에서 전부. 그때까지 손절은 그대로` : `\n익절3: ${px(q.t3)} (${pctOf(q.t3, q.e)})`;
    if(/^EW/.test(q.nm) && q.maxBars > 0) t += `\n최대 보유: ${q.maxBars}봉 (약 ${nf(q.maxBars * cSec / 86400, 0)}일). 지나면 그 봉 종가에 정리`;
    t += `\n\n수량: 약 ${nf(qty, 4)} 개 (${nf(qty * q.e, 0)} USDT 어치), 손절 시 −${nf(ru, 2)} USDT${qW(qty, q.e)}\n백테스트(수수료 후): ${val}` + locTxt(q.d, brk, i - k, i, hs) + ctxT(i);
    lbl(i, q.d, nmK(q.nm) + dN(q.d) + (showLoc ? gMk(q.loc) : ''), t, null, weak);
    enter(i, q.d, q.nm, q.e, q.s, q.t1 ?? q.t3);
    ev(i, q.d > 0, `${weak ? '' : '★ '}${nmK(q.nm)}${dN(q.d)} 진입 | ${sym} ${px(q.e)} · 손절 ${px(q.s)}${q.hold ? ' · 익절(전부) ' + px(q.t3) : fin(q.t1) ? ' · 익절1 ' + px(q.t1) : ''} · 수량 약 ${nf(qty, 4)}${qW(qty, q.e)} · 자리 ${gTxt(q.loc)}`, weak, { a: 'in', k: q.nm, d: q.d, e: q.e, s: q.s, rk: q.rk, t1: q.t1, t2: q.t2, t3: q.t3, hold: q.hold ? 1 : 0, np: q.np ? 1 : 0 }) };
  /* 늦게 봤을 때 (1시간봉 · 4시간봉만). j = 어느 봉의 종가로 볼지. 수량은 그 가격에서 손절까지의 거리로 다시 계산해요 */
  const lateOf = (k, d, e, rk, tp, bar, j) => cSec === 3600 || cSec === 14400 ? lateV(k, d, e, rk, tp, (j - bar) * cSec / 3600, Cc[j]) : 0, lateP = (q, j) => lateOf(q.nm, q.d, q.e, q.rk, q.st > 0 && fin(q.t1), q.bar, j);
  const lateT = (v2, s, ru, j) => { const q = ru / Math.max(Math.abs(Cc[j] - s), 1e-12); return v2 === 1 ? ` · 지금 들어가도 됨 (수량 약 ${nf(q, 4)}${qW(q, Cc[j])})` : v2 === 2 ? ' · 새로 들어가기엔 늦음' : '' };
  /* 아침 점검: 정한 시각(한국 시간) 뒤에 처음 열린 봉에서 한 번, 밤사이 신호 중 아직 들어가도 되는 것과 12시간 안에 새로 건 주문을 모아요 */
  const morn = mornOn && isIntr && !only1 && n > 1 && (((T[n - 1] + 32400) % 86400) / 60 - mornH * 60 + 1440) % 1440 < cSec / 60, mE = [], mW = [], mO = [];
  const mRow = (q, j) => q && lateP(q, j) === 1 && !(alStrong && isWeak(q.nm)) ? `${nmK(q.nm)}${dN(q.d)}: 손절 ${px(q.s)}${fin(NEXT(q)) ? ` · ${q.hold ? '익절(전부)' : '다음 익절'} ${px(NEXT(q))}` : q.nm === 'BW' ? ' · 손절이 따라감' : ''}${lateT(1, q.s, isWeak(q.nm) ? riskUsdN : riskUsdB, j)} · 신호가 ${px(q.e)} (${nf((j - q.bar) * cSec / 3600, 0)}시간 전)` : '';
  const ordT = o => `${nmK(o.k)}${dN(o.d)} 대기: ${o.stop ? '역지정가' : '지정가'} ${px(o.e)} · 손절 ${px(o.s)} · ${o.hold ? `익절(전부) ${px(o.t3)}` : `익절1 ${px(o.t1)}`}`;

  /* ── 장세 · 알트 상태 · BTC 급락 구간 ── */
  const regime = i => { const k = bK[i], c0 = at(bC, k), m50 = at(bM50A, k), m200 = at(bM200A, k); return m200 == null || c0 == null ? 0 : c0 > m50 ? (c0 > m200 ? 2 : 1) : (c0 > m200 ? 3 : 4) };
  const regTxt = r => ['자료 없음', '회복장', '상승장', '조정장', '하락장'][r];
  let altRelA = A();
  if(AL0.length){ const AL = AL0.map(rows => !rows || rows.length < 40 ? null : { rows, k: prevK(rows, 86400, c) }).filter(Boolean);
    altRelA = c.map((_, i) => { let s = 0, cnt = 0; for(const a of AL){ const k = a.k[i]; if(k >= 30){ s += a.rows[k].close / a.rows[k - 30].close; cnt++ } } const rb = at(bR30A, bK[i]);
      return cnt >= 3 && fin(rb) && rb + 1 > 0 ? s / cnt / (rb + 1) - 1 : null }) }
  const altLag = i => fin(altRelA[i]) && altRelA[i] < -0.04;
  let mgB24 = A(), mgBR4 = A(), mgCR4 = A();
  if(mgOn){
    if(B15){ const k = c.map(b => lastLE(B15, b.time)); mgB24 = c.map((b, i) => { const j = k[i]; return j >= 96 && B15[j].time === b.time ? (B15[j].close / B15[j - 96].close - 1) * 100 : null }) }
    if(B4){ const rs = rsiCalc(B4.map(b => b.close), 14), kk = prevK(B4, 14400, c); mgBR4 = kk.map(j => at(rs, j)) }
    if(H4.length){ const rs = rsiCalc(H4.map(b => b.close), 14), kk = prevK(H4, 14400, c); mgCR4 = kk.map(j => at(rs, j)) } }
  let efB30 = A();
  if(efOn){ if(B1){ const k = c.map(b => lastLE(B1, b.time)); efB30 = c.map((b, i) => { const j = k[i]; return j >= 720 && B1[j].time === b.time ? (B1[j].close / B1[j - 720].close - 1) * 100 : null }) } }
  const rsiC = rsiCalc(Cc, 14), cumV = []; { let s = 0; for(let i = 0; i < n; i++){ s += Vv[i]; cumV.push(s) } }
  const vm = (a, b) => (cumV[b] - cumV[a]) / Math.max(1, b - a);
  const ewLoN = c.map((_, i) => loA(Ll, i, 301)), ewHiN = c.map((_, i) => hiA(Hh, i, 301));
  const e12 = ema(Cc, 12), e26 = ema(Cc, 26), macd = Cc.map((_, i) => e12[i] != null && e26[i] != null ? e12[i] - e26[i] : null), msig = ema(macd, 9), mhist = macd.map((x, i) => x != null && msig[i] != null ? x - msig[i] : null);
  const sV500 = sma(Vv, 500), sV50 = sma(Vv, 50), efAvgV = Vv.map((_, i) => sV500[i] != null ? sV500[i] : sV50[i]), efAtrp = sma(c.map(b => (b.high - b.low) / b.close), 720).map(x => x == null ? null : x * 100);
  const ret7 = Cc.map((x, i) => i >= 672 ? (x / Cc[i - 672] - 1) * 100 : null);
  /* ── 상태 ── */
  let tIn = false, tE = null, tSp = null, tRk = null, tRem = 1, tReal = 0, tTk = 0, tW = null, heldToday = false, heldPrev = false, brkPrevDay = false, tLoc = 0, tVd = false;
  let lPh = 0, lTop = null, lBot = null, lExt = null, lLo = null, lABar = null, lRBar = null, lIn = false, lE = null, lSp = null, lTg = null, lSc = null, lBar = null, lLoc = 0, lVd = false, lRk = null, lSt = 0, lReal = 0, lRem = 1, lExtC = null, lAl = null, lNew = false, sNew = false, tNew = false;
  let sPh = 0, sTop = null, sBot = null, sExt = null, sHi = null, sABar = null, sRBar = null, sIn = false, sE = null, sSp = null, sTg = null, sBar = null, sLoc = 0, sVd = false;
  let txPos = null, txD = 0; const tUp = () => fin(tW) && tW < 8 && riskTA !== 1, tU = () => riskUsdT * (tUp() ? riskTA : 1);   /* 추세돌파 A급(손절 폭 8% 미만)은 위험을 늘려요 */
  const ewZ = zzNew(), efZ = zzNew(), mjZ = zzNew(); let pA = null, pB = null, pC = null, iA = null, iB = null, iC = null, ewLowCtx = false; const ewPv = [], ewO = {}, ewP = {}, ewA = {}; EW5.forEach(k => { ewO[k] = ewP[k] = ewA[k] = null });   /* 엘리엇 번호마다 대기 주문 · 포지션 · 지금까지 알린 주문 가격 */
  const bwP = [], bwT = []; let bwPos = null, bwLossToday = 0, bwLossDir = 0, bwLossStrk = 0, bwHold = false;
  /* EW: 첫 봉보다 훨씬 전에 잡아 아직 들고 있는 포지션을 ewJ번째 봉에서 이어받아요 (상장 첫 봉부터 다 있으면 필요 없어요) */
  const ewJ = Math.min(HIDE, pre ? w + hide : n >> 1); let ewHold = false, ewSd = null, ewC = -1;
  if(pre === 'wait') ewHold = true;
  else if(ewOn && sd && pre !== 'deep' && v && v.sym && LC.IND.span && !(pre === 'ok' && w < WARM)){ const s = ewSeed(c, p, v, mk, sym, cSec, ewJ, day0); if(s === 'wait'){ ewHold = true; miss = true } else ewSd = s }
  /* T: 몇 주씩 들고 가기도 해서, 첫 봉 앞의 일봉으로 먼저 돌려 이미 보유 중인지부터 맞춰요 (15분봉처럼 짧은 봉에서도 같은 T가 나와요) */
  let tT = null;
  if(useT && tOk){ const d0 = Math.floor(T[0] / 86400) * 86400, end0 = T[0] === d0 ? d0 : d0 + 86400;
    for(let d = 2; d < D.length && D[d].time < end0; d++){ const j = d - 1, b = D[d], q = lastLE(BD, b.time) - 1, x = dC[j], hi = dHH[j - 1], lo = dLL[j - 1], a = dAtrA[j], bk = fin(hi) && x > hi;
      heldPrev = heldToday; heldToday = tIn; brkPrevDay = bk; let out = false;
      if(tIn && fin(lo) && x < lo){ tIn = false; out = true; heldToday = false }
      else if(!tIn && bk && !heldPrev && fin(a)){ const wd = 2 * a / x * 100, r3 = dR30A[j], b3 = at(bR30A, q), rel = fin(r3) && fin(b3) ? (r3 - b3) * 100 : null;
        if((!useReg || (fin(at(bC, q)) && fin(at(bMaA, q)) && at(bC, q) > at(bMaA, q))) && (maxW <= 0 || wd < maxW) && (relMax <= 0 || !fin(rel) || rel < relMax)){
          tIn = true; tE = b.open; tRk = atrK * a; tSp = tE - tRk; tRem = 1; tReal = 0; tTk = 0; tW = wd; tT = b.time; tLoc = 0; heldToday = true; const g3 = dR30A[j - 1], e1 = at(HD.e, j - 1), wd0 = dowUTC(b.time); tVd = fin(g3) && g3 > 0 && fin(e1) && x > e1 && ((fin(dMaA[j - 1]) && dC[j - 1] > dMaA[j - 1]) || (fin(at(bMaA, q - 1)) && at(bC, q - 1) > at(bMaA, q - 1))) && wd0 !== 6 && wd0 !== 0 } }
      if(tIn && !out){ if(b.low <= tSp) tIn = false;
        else { if(tTk === 0 && b.high >= tE + tp1R * tRk){ const p1 = Math.max(tE + tp1R * tRk, b.open), f1 = Math.min(tp1P / 100, tRem); tReal += f1 * (p1 - tE) / tRk; tRem -= f1; tTk = 1; if(be1) tSp = Math.max(tSp, tE) } if(tTk === 1 && b.high >= tE + tp2R * tRk) tTk = 2; if(tRem <= 0.0001) tIn = false } } } }
  let mgGStart = null, mgGLast = null, mgPos = null, mgPend = false, mgAtr = null, mgGradeA = false;
  let efMDir = 0; const efQ = []; let efPos = null, efLd = 0, efL = null, efP0 = null, efP1 = null, efExp = null, efPF = null;
  let txK = 0, txGo = false, last = {}; const OPN = new Array(n).fill(0);   /* 봉마다 추세돌파 · 스윕 · 엘리엇이 열려 있는 방향 (1 롱, 2 숏) */
  const put = (q, i) => { vEa[i] = q.e; vSa[i] = q.s; vTa[i] = NEXT(q) };   /* 진입 · 손절 · 다음 익절선 */
  const ewPass = (k, q, i) => { const rr = Math.abs(q.t1 - q.e) / Math.max(Math.abs(q.e - q.s), 1e-12), rg = regime(i), lag = altLag(i);
    const ok = k === 1 ? (useEW && rg === 1 && (q.vok || lag) && (!ewAOnly || lag)) : k === 2 ? (useEW && (rg === 1 || rg === 2) && (q.vok || lag) && (!ewAOnly || lag)) : k === 3 ? (useEW3 && rg === 4 && btcLow(i) && fin(chg7(i)) && chg7(i) > -0.10) : (rg === 3 && useEWs); return ok && rr >= 0.9 };
  const ewValA = (ewFull ? '4시간봉 2020~2026 A급, 익절3까지 보유: 76개 코인 ① 80건 +2.35R · ② 139건 +3.49R / 큰 코인 13개 ① 28건 +2.42R · ② 18건 +1.92R\n1/3씩 팔 때: ' : '') + '4시간봉 2020~2026 A급: ① 34개 코인 50건 +1.93R · 안 쓴 57개 38건 +1.69R / ② 34개 54건 +2.08R · 안 쓴 57개 73건 +1.42R', ewValS = '4시간봉 2020~2026 조정장: ④ 34개 코인 161건 +0.84R · 안 쓴 57개 181건 +0.46R / ⑦ 34개 46건 +1.04R · 안 쓴 57개 88건 +0.56R (승률 27~39%, 손실이 몰려 나옴)';
  const ewVal3 = '4시간봉 2020~2026 하락장 + BTC 30일 신저가: 76개 코인 158건 +0.98R(승률 75%) · 큰 코인 13개 24건 +0.96R. 7년 동안 25주에만 몰려 나왔고 이익 대부분이 급락한 몇 주에서 나옴';
  const ewTxt = (k, i) => { const rg = regTxt(regime(i)), g2 = altLag(i) ? 'A급' : 'B급', c7 = chg7(i);
    return k === 1 ? ['엘리엇 ① 1파 고점 돌파 롱 · ' + g2, `얕은 2파(50% 미만) 뒤 1파 고점 돌파. 장세 ${rg}, 알트가 BTC보다 ${nf((altRelA[i] || 0) * 100, 1)}%`, ewValA, HV('E1')]
      : k === 2 ? ['엘리엇 ② 큰 하락 뒤 첫 임펄스 0.382 눌림 롱 · ' + g2, '300봉 최저점에서 나온 첫 상승의 0.382 되돌림 지정가. 장세 ' + rg, ewValA, HV('E2')]
      : k === 3 ? ['엘리엇 ③ 하락장 1파 저점 이탈 숏', `BTC가 하락장에서 30일 신저가로 마감한 다음 날, 하락 1파의 저점을 깸. 이 코인 최근 7일 ${sg(c7)}${nf(c7 * 100, 1)}%`, ewVal3, '등급별로 재지 않았어요 (참고만)']
      : k === 4 ? ['엘리엇 ④ 큰 하락 레그의 0.618 반등 숏', 'ATR 8배 이상 하락 레그의 0.618 되돌림 지정가. 장세 ' + rg, ewValS, HV('E4')]
      : ['엘리엇 ⑦ 상승 ABC 조정의 C = A 숏', '하락 임펄스 뒤 반등 조정이 A파 길이만큼 올라온 자리. 장세 ' + rg, ewValS, HV('E7')] };
  /* 대기 주문이 생기거나 바뀌거나(x = 가격) 없어진(x = null) 것을 알려요 */
  const ordEv = (i, k, o, x) => { if(!alMove || ewHold || !i) return; const y = ewA[k], d = k <= 2 ? 1 : -1, hold = ewFull && k <= 2 && altLag(i), hd = nmK(ewNm(k)) + dN(d), X = { k: ewNm(k), d, now: 1 }, q = x == null ? 0 : riskUsdB / Math.max(Math.abs(x - o.s), 1e-12);
    if(x == null) return ev(i, d < 0, `${hd} 대기 끝 | ${sym} ${px(y)} 주문은 취소됨. 거래소에 남아 있으면 지우세요`, false, { a: 'off', ...X, e: y });
    ev(i, d > 0, `${hd} 대기 주문 | ${sym} ${ewKind(k)} ${px(x)} · 손절 ${px(o.s)} · ${hold ? `익절(전부) ${px(o.t3)}` : `익절1 ${px(o.t1)}`} · 수량 약 ${nf(q, 4)}${qW(q, x)}${y != null ? ` · 이전 ${px(y)} 주문은 지우기` : ''} · ${ewLife(k)}봉이 지나거나 ${px(o.x)} 에 먼저 닿으면 취소${k === 3 ? '. BTC 조건은 매일 오전 9시에 바뀌니 취소 알림이 오면 바로 지우세요' : ''}`, false, { a: 'ord', ...X, kind: ewKind(k), e: x, s: o.s, t1: hold ? null : o.t1, t3: o.t3, hold: hold ? 1 : 0, x: o.x, life: ewLife(k), prev: y }) };
  const bwVal = '4시간봉 2020~2026: 34개 코인 818건 평균 +0.32R · 안 쓴 57개 코인 1,063건 +0.28R. 승률 38%, 양쪽 모두 해마다 플러스', mgVal = '15분봉 2020~2026 A급: 34개 코인 126건 평균 +0.91R · 안 쓴 57개 코인 210건 +1.22R. 7년 동안 28일에만 나옴 (B급은 +0.25R)', efVal = '알트 1시간봉 2020~2026: 33개 코인 900건 평균 +0.21R 승률 52% · 안 쓴 57개 코인 1,426건 +0.12R';
  const txVal = (k, d) => { const hS = xDur;
    const a = '1시간봉(큰 프레임 4시간봉) 2020~2026: 34개 코인 5,953건 평균 +0.12R 승률 44% · 안 쓴 57개 코인 7,201건 +0.09R.\n이 방아쇠(34개 코인): ' + (k === 1 ? (d > 0 ? 'CHoCH 롱 +0.14R(1,322건)' : 'CHoCH 숏 +0.14R(2,185건)') : k === 2 ? (d > 0 ? '스윕 뒤 CHoCH 롱 +0.04R(793건, 2024년 이후 −0.04R)' : '스윕 뒤 CHoCH 숏 +0.06R(1,078건)') : (d > 0 ? 'SOS 롱 +0.08R(286건)' : 'SOW 숏 +0.15R(474건)'));
    const b = '4시간봉(큰 프레임 일봉) 2020~2026: 34개 코인 1,623건 평균 +0.18R 승률 47% · 안 쓴 57개 코인 2,240건 +0.07R.\n이 방아쇠(34개 코인): ' + (k === 1 ? (d > 0 ? 'CHoCH 롱 +0.20R(320건)' : 'CHoCH 숏 +0.16R(611건)') : k === 2 ? (d > 0 ? '스윕 뒤 CHoCH 롱 +0.24R(247건)' : '스윕 뒤 CHoCH 숏 +0.09R(313건)') : (d > 0 ? 'SOS 롱 +0.30R(59건)' : 'SOW 숏 +0.00R(105건)'));
    const cc = '15분봉·5분봉은 같은 조건에서 수수료 후 0 이하였습니다 (15분봉 큰 프레임 1시간봉 +0.00R · 4시간봉 −0.01R, 5분봉 −0.12~−0.14R). 1시간봉 · 4시간봉 차트를 쓰세요';
    const e = '34개 코인 1시간봉(큰 프레임 일봉) 2020~2026: 5,617건 평균 +0.06R, 2020 · 2025년 마이너스. 큰 프레임을 4시간봉으로 두면 +0.11R (6,138건)', gg = '34개 코인 4시간봉(큰 프레임 주봉) 2020~2026: 997건 평균 +0.08R, 2022 · 2024년 마이너스. 큰 프레임을 일봉으로 두면 +0.16R (1,655건)';
    return cSec === 3600 ? (hS === 86400 ? e : a) : cSec === 14400 ? (hS === 604800 ? gg : b) : cc };
  const txMaxB = cSec >= 14400 ? 180 : cSec >= 3600 ? 240 : 384, txTfTxt = cSec === 3600 ? '1시간봉' : cSec === 14400 ? '4시간봉' : cSec === 900 ? '15분봉' : v && v.tf;
  const gradeTxt = w => w < 8 ? 'A급 ★ (선물 전체 검증: 평균 +1.3R, 승률 45%)' : w < 12 ? 'B급 (34개 큰 코인 +0.8R, 그 밖 코인 +0.2R)' : 'C급 넓음 (2022년 이후 평균 −0.3R)';
  for(let i = 0; i < n; i++){
    const b = c[i], conf = i < n - 1, newD = i > 0 ? Math.floor(T[i] / 86400) !== Math.floor(T[i - 1] / 86400) : T[0] % 86400 === 0, atv = atrV[i], ats = atrS[i];
    /* ═ T: 일봉 추세돌파 롱 (전일 마감 기준, 새 날 첫 봉 시가 진입) ═ */
    const k = dK[i], dClV = at(dC, k), dHiPrev = at(dHH, k - 1), dLoPrev = at(dLL, k - 1), dAtr = at(dAtrA, k), r30 = at(dR30A, k), bR30 = at(bR30A, bK[i]);
    const brk = fin(dClV) && fin(dHiPrev) && dClV > dHiPrev, exitFlag = fin(dClV) && fin(dLoPrev) && dClV < dLoPrev;
    const relNow = fin(r30) && fin(bR30) ? (r30 - bR30) * 100 : null, wNow = fin(dAtr) && fin(dClV) ? 2 * dAtr / dClV * 100 : null;
    const gateReg = !useReg || btcUp(i), gateW = maxW <= 0 || (fin(wNow) && wNow < maxW), gateRel = relMax <= 0 || !fin(relNow) || relNow < relMax;
    tNew = lNew = sNew = false; let tEntered = false, tSkip = '', tTpEv = 0, tExKind = 0, tExPx = null, tResR = null, brkFresh = false;
    if(newD){ heldPrev = heldToday; heldToday = tIn; brkFresh = brk && !brkPrevDay; brkPrevDay = brk }
    if(useT && tOk){
      if(tIn && newD && exitFlag){ tExPx = b.open; tExKind = 2; heldToday = false }
      else if(!tIn && newD && brk && !heldPrev && fin(dAtr)){
        if(!gateReg){ if(brkFresh) tSkip = 'reg' } else if(!gateW){ if(brkFresh) tSkip = 'wide' } else if(!gateRel){ if(brkFresh) tSkip = 'hot' }
        else { tIn = true; tE = b.open; tRk = atrK * dAtr; tSp = tE - tRk; tRem = 1; tReal = 0; tTk = 0; tT = T[i]; tW = wNow; tEntered = tNew = true; heldToday = true;
          const k4i = k4[i], tz = at(HD.z, k) || {}, h12 = k4i >= 11 ? hiA(H4.map(x => x.high), k4i, 12) : null, c4 = at(H4, k4i);
          const tOpp = tz.nsB != null && fin(h12) && h12 >= tz.nsB && c4 && c4.close <= tz.nsT, tSame = tz.bT != null && c4 && c4.low <= tz.bT && c4.close >= tz.bB;
          tLoc = (tSame ? 1 : 0) - (tOpp ? 1 : 0) + (at(h4Spr, k4i) ? 1 : 0);
          const dE1 = i > 0 ? at(HD.e, dK[i - 1]) : null; tVd = i > 0 && fin(r30A[i - 1]) && r30A[i - 1] > 0 && fin(dE1) && Cc[i - 1] > dE1 && biasA[i - 1] !== -1 && !isWkO[i];
          last.tInfo = { tOpp, tSame, spr: !!at(h4Spr, k4i), ch: !!at(h4Ch, k4i), box: !!at(h4W.inb, k4i), sd: at(h4S.sd, k4i) || 0, tdDir: at(HD.d, k) || 0 } } }
      if(tIn && tExKind === 0){
        if(b.low <= tSp){ tExPx = Math.min(tSp, b.open); tExKind = 1 }
        else { if(tTk === 0 && b.high >= tE + tp1R * tRk){ const p1 = Math.max(tE + tp1R * tRk, b.open), f1 = Math.min(tp1P / 100, tRem); tReal += f1 * (p1 - tE) / tRk; tRem -= f1; tTk = 1; tTpEv = 1; if(be1) tSp = Math.max(tSp, tE) }
          if(tTk === 1 && b.high >= tE + tp2R * tRk){ tTk = 2; tTpEv = 2 }
          if(tRem <= 0.0001){ tExPx = b.close; tExKind = 3 } } }
      if(tExKind !== 0){ tReal += tRem * (tExPx - tE) / tRk; tResR = tReal - fee / 100 * tE / tRk; trades.push({ si: 0, R: tResR, vd: tVd, loc: tLoc, t: T[i], t0: tT, d: 1, nm: 'T', e: tE, rk: tRk }); tIn = false } }
    if(tEntered){ const ti = last.tInfo, q = tU() / tRk, tp1Px = tE + tp1R * tRk, tp2Px = tE + tp2R * tRk;
      let t = `추세돌파 롱 (T, 일봉)\n어제 종가 ${px(dClV)} 이(가) 최근 ${entN}일 고점 ${px(dHiPrev)} 위로 마감\n\n진입: 오늘 시가 ${px(tE)}\n손절: ${px(tSp)} (${pctOf(tSp, tE)}, 일봉 ATR의 ${nf(atrK, 1)}배)\n손절 폭 등급: ${nf(tW, 1)}% = ${gradeTxt(tW)}`;
      t += `\n1차 익절: ${px(tp1Px)} (${pctOf(tp1Px, tE)}, ${nf(tp1R, 1)}R) 에서 ${nf(tp1P, 0)}% 팔고${be1 ? ' 손절을 진입가로' : ' 손절은 그대로'}\n2차 참고선: ${px(tp2Px)} (${nf(tp2R, 1)}R)\n청산: 일봉 종가가 ${exN}일 저점 아래로 마감하면 남은 물량 정리`;
      t += `\n\n수량: 약 ${nf(q, 4)} 개 (${nf(q * tE, 0)} USDT 어치), 손절 시 −${nf(tU(), 2)} USDT${tUp() ? ` (A급이라 위험 ${nf(riskTA, 1)}배)` : ''}${qW(q, tE)}\n백테스트(수수료 후): 34개 코인 480건 평균 +1.27R · 안 쓴 57개 코인 400건 +0.56R (승률 32~36%)`;
      if(fin(relNow)) t += `\n30일 수익률이 BTC보다 ${sg(relNow)}${nf(relNow, 1)}%p` + (relNow >= 10 ? ' (과열: 원본 검증에서 이런 신호는 평균 0 이하)' : '');
      t += `\n\n— 자리 (ICT · 와이코프 · 구조, 참고) —\n자리 등급: ${gTxt(tLoc)}` + (ti.tOpp ? '\n· 일봉 저항 구역 근처 −1 (ICT 원본 규칙: 이런 자리의 롱은 금지)' : '') + (ti.tSame ? '\n· 일봉 지지 구역 안 +1' : '') + (ti.spr ? '\n· 4시간봉 와이코프 Spring 최근 24봉 안 +1' : '');
      t += `\n· ICT 일봉 구조 ${dirT(ti.tdDir)} / 4시간봉 스윙 구조 ${dirT(ti.sd)}` + (ti.ch ? ' (최근 CHoCH: T는 이럴 때 +1.72R, 아닐 때 +0.91R)' : ' (최근 CHoCH 없음: T는 이럴 때 +0.91R, 있을 때 +1.72R)') + ` / 와이코프 박스 ${ti.box ? '안' : '밖'}`;
      t += `\n이 타점의 자리별 평균 (같은 자료, 과열 제외): ${H.T}\n\n— 큰 프레임 판정 (일봉, 롱 기준) —\n${tVd ? '맞음 ○' : '안 맞음 ✕'}\n이 타점의 큰 프레임 판정별 평균 (같은 자료): ${V.T}` + ctxT(i);
      texts.push({ time: T[i], price: Ll[i], up: false, text: (tW < 8 ? '추세돌파 롱 ★' : '추세돌파 롱') + (tVd ? ' ✓' : '') + (showLoc ? gMk(tLoc) : ''), col: '#000000', bgc: LI, bga: .95, sz: 12, tip: t });
      enter(i, 1, 'T', tE, tE - tRk, tp1Px); ev(i, true, `★ 추세돌파 롱 진입 | ${sym} ${px(tE)} · 손절 ${px(tE - tRk)} · 익절1 ${px(tp1Px)} · 수량 약 ${nf(q, 4)}${tUp() ? ` (A급이라 위험 ${nf(riskTA, 1)}배)` : ''}${qW(q, tE)} · 자리 ${gTxt(tLoc)}`, false, { a: 'in', k: 'T', d: 1, e: tE, s: tE - tRk, rk: tRk, t1: tp1Px, w: tW, now: 1 }) }
    if(useT && tOk && tSkip && !simple) texts.push({ time: T[i], price: Hh[i], up: true, text: tSkip === 'reg' ? '쉼' : tSkip === 'wide' ? '넓음' : '과열', col: '#ffffff', bgc: GY, bga: .7,
      tip: tSkip === 'reg' ? `돌파는 나왔지만 BTC가 ${btcLen}일 평균 아래 → 건너뜀` : tSkip === 'wide' ? `돌파는 나왔지만 손절 폭이 ${nf(wNow, 1)}% 로 넓어서 건너뜀 (기준 ${nf(maxW, 1)}%)` : `돌파는 나왔지만 30일 수익률이 BTC보다 ${nf(relNow, 1)}%p 앞서 과열 → 건너뜀` });
    if(tTpEv === 1 && tExKind === 0 && alMove) ev(i, true, `추세돌파 롱 일부 익절 | ${sym} ${px(tE + tp1R * tRk)} 에서 ${nf(tp1P, 0)}% 정리${be1 ? ` · 남은 물량 손절을 ${px(tSp)} 로` : ''}`, false, { a: 'tp', k: 'T', d: 1, at: [tE + tp1R * tRk], pc: nf(tp1P, 0) + '%', s: tSp, st: 1 });
    if(tTpEv > 0 && tExKind === 0) texts.push({ time: T[i], price: Hh[i], up: true, text: tTpEv === 1 ? `익절 ${nf(tp1P, 0)}%` : '2차', col: '#000000', bgc: AQ, bga: .9,
      tip: tTpEv === 1 ? `추세돌파 1차 익절 ${nf(tp1P, 0)}%\n가격이 ${px(tE + tp1R * tRk)} 에 닿음 (${nf(tp1R, 1)}R)` + (be1 ? `\n손절을 진입가 ${px(tE)} 로 올림` : '') : `추세돌파 2차 참고선 도달 (${nf(tp2R, 1)}R)\n남은 물량은 청산선 아래 마감 때 정리` });
    if(tExKind !== 0){ const head = tExKind === 1 ? (tResR >= 0 ? '추세돌파 본절·이익 보전 정리' : '추세돌파 손절') : tExKind === 3 ? '추세돌파 익절로 전량 정리' : '추세돌파 추세 끝 청산';
      texts.push({ time: T[i], price: Hh[i], up: true, text: '추세돌파 ' + fR(tResR), col: '#ffffff', bgc: tResR >= 0 ? '#00897b' : '#e53935', bga: .9,
        tip: `${head}\n진입 ${px(tE)} → 정리 ${px(tExPx)} (${pctOf(tExPx, tE)})\n보유 ${Math.max(1, Math.round((T[i] - (tT == null ? T[i] : tT)) / cSec) + 1)}봉${tTk > 0 ? ' · 중간 익절 포함' : ''}\n최종 ${fR(tResR)} = ${sg(tResR)}${nf(tU() * tResR, 2)} USDT (수수료 포함)` });
      ev(i, tResR >= 0, `추세돌파 롱 종료 | ${sym} ${px(tExPx)} 에서 정리 · ${fR(tResR)}`, false, { a: 'end', k: 'T', d: 1, e: tE, xp: tExPx, R: tResR, w: tW, low: tExKind === 2, now: tExKind === 2 ? 1 : 0 }) }
    if(tIn){ tEa[i] = tE; tSa[i] = tSp; if(tTk < 1) tT1a[i] = tE + tp1R * tRk; if(tTk < 2) tT2a[i] = tE + tp2R * tRk }
    /* ═ 박스 (L·S 공통) ═ */
    const top = i >= boxLen ? hiA(Hh, i - 1, boxLen) : null, bot = i >= boxLen ? loA(Ll, i - 1, boxLen) : null, bh = fin(top) ? top - bot : null, hp = fin(bh) ? bh / bot * 100 : null;
    const boxOkL = fin(hp) && hp >= minH && hp <= maxHL, boxOkS = fin(hp) && hp >= minH && hp <= maxHS;
    const ma4h = cSec > 14400 ? (i > 0 ? cE200[i - 1] : null) : at(h4E200, k4[i]), bullOk = !useMaL || (fin(ma4h) && b.close > ma4h);
    /* ═ L: 박스 스윕 실패 롱 ═ */
    let lSig = false;
    if(lIn){ let r = null, kd = 0;
      if(b.low <= lSp){ r = lReal + lRem * (Math.min(lSp, b.open) - lE) / lRk; kd = lSp >= lE ? 4 : 1 }
      else if(!lTrail && b.high >= lTg){ r = (lTg - lE) / lRk; kd = 2 }
      else {
        /* 2R에서 1/3 정리하고 손절을 진입가로. 종가가 2R을 넘은 뒤에는 최고 종가 − ATR × 배수로 손절이 따라 올라가요 */
        if(lTrail){ if(lSt === 0 && b.high >= lE + 2 * lRk){ lReal += 2 / 3; lRem -= 1 / 3; lSt = 1; lSp = Math.max(lSp, lE); lAl = lSp;
            small(i, 1, '익절 33%', `스윕 롱 2R ${px(lTg)} 에 닿음\n1/3 정리하고 남은 물량 손절을 ${px(lE)} (진입가) 로 옮겨요. 그 뒤로는 손절이 가격을 따라 올라가요`);
            if(alMove) ev(i, true, `스윕 롱 일부 익절 | ${sym} ${px(lTg)} 에서 33% 정리 · 남은 물량 손절을 ${px(lE)} (진입가) 로`, true) }
          lExtC = Math.max(lExtC, b.close); if(lExtC - lE >= 2 * lRk) lSp = Math.max(lSp, lExtC - lTrlK * atv, lE);
          if(lSp - lAl >= 0.25 * lRk && conf){ lAl = lSp; if(alMove) ev(i, true, `스윕 롱 손절 이동 | ${sym} 손절을 ${px(lSp)} 로`, true) } }
        if(conf) lSc = lSp;   /* 마감된 봉까지로 정해진 손절 (진행 중인 봉에서 움직인 값은 마감까지 바뀔 수 있어요) */
        if(holdL > 0 && i - lBar >= holdL && conf){ r = lReal + lRem * (b.close - lE) / lRk; kd = 3 } }
      if(kd){ const xp = lE + (r - lReal) / lRem * lRk; r -= fee / 100 * lE / lRk; trades.push({ si: 1, R: r, vd: lVd, loc: lLoc, t: T[i], t0: T[lBar], d: 1, nm: 'L', e: lE, rk: lRk }); lIn = false;
        texts.push({ time: T[i], price: Hh[i], up: true, text: '스윕 롱 ' + fR(r), col: '#ffffff', bgc: r >= 0 ? '#00897b' : '#e53935', bga: .9, tip: `${kd === 1 ? '스윕 롱 손절' : kd === 2 ? '스윕 롱 목표 도달' : kd === 4 ? (lSt > 0 ? '스윕 롱 1/3 익절 뒤 남은 물량 정리' : '스윕 롱 본절 정리') : '스윕 롱 시간 청산'}\n진입 ${px(lE)} · 정리 ${px(xp)}\n최종 ${fR(r)} = ${sg(r)}${nf(riskUsdN * r, 2)} USDT (수수료 포함)` }); ev(i, r >= 0, `스윕 롱 종료 | ${sym} ${px(xp)} 에서 정리 · ${fR(r)}`, true) } }
    if(useL && lTfOk && !lIn){
      if(lPh === 1){ lExt = Math.max(lExt, b.high); lLo = Math.min(lLo, b.low); if(lExt > lTop + devR * (lTop - lBot) || i - lABar >= reclaimN) lPh = 0; else if(b.close < lTop){ lPh = 2; lRBar = i } }
      else if(lPh === 2){ lLo = Math.min(lLo, b.low); if(b.close > lExt){ lSig = true; lPh = 0 } else if(i - lRBar > failN || b.close < lBot) lPh = 0 }
      if(lPh === 0 && !lSig && boxOkL && b.high > top && b.high <= top + devR * bh){ lPh = 1; lTop = top; lBot = bot; lExt = b.high; lLo = b.low; lABar = i; if(b.close < top){ lPh = 2; lRBar = i } } }
    if(lSig && bullOk && conf){
      if(skipWkL && isWk[i]){ if(!simple) texts.push({ time: T[i], price: Ll[i], up: false, text: '스윕 롱 쉼', col: '#ffffff', bgc: GY, bga: .7, tip: 'L 신호가 나왔지만 주말(UTC)에 마감한 봉이라 건너뜀' }) }
      else { const stp = lLo - stopAtr * atv, rkN = b.close - stp;
        if(rkN > 0){ lIn = true; lE = b.close; lSp = lSc = stp; lTg = b.close + (lTrail ? 2 : rrL) * rkN; lBar = i; lRk = rkN; lSt = 0; lReal = 0; lRem = 1; lExtC = b.close; lAl = stp; lNew = true; lLoc = locOf(1, true, i); lVd = vdOk(1, i, i); const q = riskUsdN / rkN;
          let t = `스윕 롱 (L, 박스 스윕 실패)\n박스 ${px(lBot)} ~ ${px(lTop)} 의 상단을 스윕 → 박스 안 복귀 → 스윕 고점 ${px(lExt)} 위로 마감\n\n진입: 종가 ${px(lE)}\n손절: ${px(lSp)} (${pctOf(lSp, lE)}, 스윕 이후 최저가 − ATR × ${stopAtr})` + (lTrail ? `\n익절1: ${px(lTg)} (${pctOf(lTg, lE)}, 2R) 에서 1/3 정리하고 손절을 진입가로\n나머지: 종가가 2R을 넘으면 최고 종가 − ATR×${nf(lTrlK, 1)} 로 따라가는 손절에 맡김` : `\n목표: ${px(lTg)} (${pctOf(lTg, lE)}, ${nf(rrL, 1)}R)`) + (holdL > 0 ? `\n최대 보유: ${holdL}봉` : '');
          t += `\n\n수량: 약 ${nf(q, 4)} 개 (${nf(q * lE, 0)} USDT 어치, 계좌의 ${nf(q * lE / equity, 1)}배), 손절 시 −${nf(riskUsdN, 2)} USDT${qW(q, lE)}\n백테스트(수수료 후, 4시간봉 2020~2026): ` + (lTrail ? '34개 코인 658건 평균 +1.00R · 안 쓴 57개 코인 505건 +0.26R (승률 38~47%, 크게 간 몇 건이 평균을 끌어올림)' : '34개 코인 731건 평균 +0.33R · 안 쓴 57개 코인 524건 +0.14R') + locTxt(1, true, i, i, HV('L')) + ctxT(i);
          if(!simple) boxes.push({ t1: T[Math.max(0, lABar - boxLen)], t2: T[i], hi: lTop, lo: lBot, col: CL, a: .1, border: true }); if(!simple) lines.push({ t1: T[lABar], t2: T[i], p: lExt, col: OR, dot: true });
          lbl(i, 1, '스윕 롱' + (showLoc ? gMk(lLoc) : ''), t, CL, true); enter(i, 1, 'L', lE, lSp, lTg); ev(i, true, `스윕 롱 진입 | ${sym} ${px(lE)} · 손절 ${px(lSp)} · 익절1 ${px(lTg)} · 수량 약 ${nf(q, 4)}${qW(q, lE)} · 자리 ${gTxt(lLoc)}`, true) } } }
    if(lIn){ lEa[i] = lE; lSa[i] = lSp; if(lSt < 1) lTa[i] = lTg }
    /* ═ S: 박스 스윕 실패 숏 ═ */
    let sSig = false;
    if(sIn){ const rk = sSp - sE; let r = null, kd = 0;
      if(b.high >= sSp){ r = (sE - Math.max(sSp, b.open)) / rk; kd = 1 } else if(b.low <= sTg){ r = (sE - Math.min(sTg, b.open)) / rk; kd = 2 } else if(holdMult > 0 && i - sBar >= boxLen * holdMult && conf){ r = (sE - b.close) / rk; kd = 3 }
      if(kd){ const xp = sE - r * rk; r -= fee / 100 * sE / rk; trades.push({ si: 2, R: r, vd: sVd, loc: sLoc, t: T[i], t0: T[sBar], d: -1, nm: 'S', e: sE, rk }); sIn = false;
        texts.push({ time: T[i], price: Ll[i], up: false, text: '스윕 숏 ' + fR(r), col: '#ffffff', bgc: r >= 0 ? '#00897b' : '#e53935', bga: .9, tip: `${kd === 1 ? '스윕 숏 손절' : kd === 2 ? '스윕 숏 목표 도달' : '스윕 숏 시간 청산'}\n진입 ${px(sE)} · 정리 ${px(xp)}\n최종 ${fR(r)} = ${sg(r)}${nf(riskUsdN * r, 2)} USDT (수수료 포함)` }); ev(i, r >= 0, `스윕 숏 종료 | ${sym} ${px(xp)} 에서 정리 · ${fR(r)}`, true) } }
    if(useS && sTfOk){
      if(sPh === 1){ sExt = Math.min(sExt, b.low); sHi = Math.max(sHi, b.high); if(sExt < sBot - devR * (sTop - sBot) || i - sABar >= reclaimN) sPh = 0; else if(b.close > sBot){ sPh = 2; sRBar = i } }
      else if(sPh === 2){ sHi = Math.max(sHi, b.high); if(b.close < sExt){ sSig = true; sPh = 0 } else if(i - sRBar > failN || b.close > sTop) sPh = 0 }
      if(sPh === 0 && !sSig && !sIn && boxOkS && b.low < bot && b.low >= bot - devR * bh){ sPh = 1; sTop = top; sBot = bot; sExt = b.low; sHi = b.high; sABar = i; if(b.close > bot){ sPh = 2; sRBar = i } } }
    const bearOkS = !bearS || !btcUp(i), vdOkSb = !sGate || (vdS[i] && hIn[i]);
    if(sSig && !sIn && bearOkS && conf){
      if(skipWkS && isWk[i]){ if(!simple) texts.push({ time: T[i], price: Hh[i], up: true, text: '스윕 숏 쉼', col: '#ffffff', bgc: GY, bga: .7, tip: 'S 신호가 나왔지만 주말(UTC)에 마감한 봉이라 건너뜀\n원본 검증: 주말 진입은 1시간봉 −0.48R, 15분봉 −0.10R' }) }
      else if(!vdOkSb){ if(!simple) texts.push({ time: T[i], price: Hh[i], up: true, text: '스윕 숏 쉼', col: '#ffffff', bgc: GY, bga: .7, tip: `S 신호가 나왔지만 큰 프레임(${ctxTxt}) 판정이 숏이 아니라서 건너뜀\n같은 자료: 판정이 숏일 때만 받으면 +0.23R(1,735건), 판정 없이 받으면 +0.11R(4,067건). 설정에서 끌 수 있어요.` }) }
      else { const stp = sHi + stopAtr * atv, rkM = stp - b.close;
        if(rkM > 0){ sIn = true; sE = b.close; sSp = stp; sTg = b.close - rrS * rkM; sBar = i; sNew = true; sLoc = locOf(-1, true, i); sVd = vdOk(-1, i, i); const q = riskUsdN / rkM;
          let t = `스윕 숏 (S, 박스 스윕 실패)\n박스 ${px(sBot)} ~ ${px(sTop)} 의 하단을 스윕 → 박스 안 복귀 → 스윕 저점 ${px(sExt)} 아래로 마감\n\n진입: 종가 ${px(sE)}\n손절: ${px(sSp)} (${pctOf(sSp, sE)}, 스윕 이후 최고가 + ATR × ${stopAtr})\n목표: ${px(sTg)} (${pctOf(sTg, sE)}, ${nf(rrS, 1)}R). 본절 이동·분할 익절 없음` + (holdMult > 0 ? `\n최대 보유: ${boxLen * holdMult}봉` : '');
          t += `\n\n수량: 약 ${nf(q, 4)} 개 (${nf(q * sE, 0)} USDT 어치, 계좌의 ${nf(q * sE / equity, 1)}배), 손절 시 −${nf(riskUsdN, 2)} USDT${qW(q, sE)}\n백테스트(수수료 후, 1시간봉 2020~2026): 큰 프레임 판정이 숏일 때만 받으면 34개 코인 1,737건 평균 +0.23R · 안 쓴 57개 코인 2,020건 +0.17R. 판정 없이 받으면 +0.11R · +0.09R` + (btcUp(i) ? '\n주의: 지금은 BTC가 100일선 위. 원본 검증 구간과 장세가 다름' : '') + locTxt(-1, true, i, i, HV('S')) + ctxT(i);
          if(!simple) boxes.push({ t1: T[Math.max(0, sABar - boxLen)], t2: T[i], hi: sTop, lo: sBot, col: CS, a: .1, border: true }); if(!simple) lines.push({ t1: T[sABar], t2: T[i], p: sExt, col: OR, dot: true });
          lbl(i, -1, '스윕 숏' + (showLoc ? gMk(sLoc) : ''), t, CS, true); enter(i, -1, 'S', sE, sSp, sTg); ev(i, false, `스윕 숏 진입 | ${sym} ${px(sE)} · 손절 ${px(sSp)} · 익절 ${px(sTg)} · 수량 약 ${nf(q, 4)}${qW(q, sE)} · 자리 ${gTxt(sLoc)}`, true) } } }
    if(sIn){ sEa[i] = sE; sSa[i] = sSp; sTa[i] = sTg }
    /* ═ EW: 엘리엇 ①②③④⑦ (4시간봉) ═ */
    if(morn && i === n - 1){ [1, 2, 3].forEach(k => mE.push(mRow(ewP[k], i - 1)));   /* 이 봉이 열리기 전까지의 상태로 */
      const lt = (k, d, e, s, rk, tp, bar) => lateOf(k, d, e, rk, tp, bar, i - 1) === 1 ? lateT(1, s, riskUsdN, i - 1) + ` · 신호가 ${px(e)} (${nf((i - 1 - bar) * cSec / 3600, 0)}시간 전)` : '', a = lIn && lt('L', 1, lE, lSp, lRk, lSt > 0, lBar), z2 = sIn && lt('S', -1, sE, sSp, sSp - sE, false, sBar);
      if(a) mW.push(`스윕 롱: 손절 ${px(lSp)} · 다음 익절 ${px(lTg)}${a}`); if(z2) mW.push(`스윕 숏: 손절 ${px(sSp)} · 익절 ${px(sTg)}${z2}`) }
    /* 봉이 열릴 때: 앞 봉까지 준비된 주문을 이 봉의 조건으로 봐요 (장세 · 알트 · BTC 신저가는 새 날에, ③의 최근 7일은 봉마다 바뀌어요). 앞에 알린 것과 다르면 알려요 */
    if(ewOn) EW5.forEach(k => { const o = ewO[k], x = o && !ewP[k] && ewPass(k, o, i) ? o.e : null, y = ewA[k]; if(x !== y) ordEv(i, k, o, x); ewA[k] = x;
      if(morn && i === n - 1 && x != null && x === y && !ewHold){ const p0 = ewLn[k][i - 1 - Math.max(1, R(43200 / cSec))]; if(p0 !== x) mO.push(ordT({ k: ewNm(k), d: k <= 2 ? 1 : -1, stop: ewStop(k), e: x, s: o.s, t1: o.t1, t3: o.t3, hold: ewFull && k <= 2 && altLag(i) })) } });
    const [ewNew, ewPp, ewPb, ewPh] = zzStep(ewZ, b, i, fin(ats) ? ats * ewMult : null);
    EW5.forEach(k => { const q = ewP[k]; if(!q || i <= q.bar) return; const r = mgr3(q, i); if(r != null){ end(q, r, i); ewP[k] = null } });
    /* 체결 · 취소. 롱 A급은 익절1 · 2 없이 손절을 그대로 두고 익절3까지 (최대 200봉). 지정가로 들어간 봉에서 손절까지 닿으면 바로 −1R */
    if(ewOn) EW5.forEach(k => { const o = ewO[k], up = k <= 2, stop = ewStop(k); if(!o) return;
      if((k === 1 ? b.low <= o.x : k === 2 ? b.high > o.x : k === 3 ? b.high >= o.x : b.low < o.x) || i - o.bar > ewLife(k)){ ewO[k] = null; return }
      if(!(k === 1 ? b.high > o.e : k === 2 ? b.low <= o.e : k === 3 ? b.low < o.e : b.high >= o.e)) return;
      ewO[k] = null; if(!ewPass(k, o, i)) return; ewC = i; if(ewP[k] || ewHold) return;
      const hold = up && ewFull && altLag(i), [title, why, val, hs] = ewTxt(k, i), q = ewP[k] = open(up ? 1 : -1, i, k === 2 || k === 3 ? Math.min(o.e, b.open) : Math.max(o.e, b.open), o.s, hold ? null : o.t1, hold ? null : o.t2, o.t3, 1 / 3, 1 / 3, hold || k === 3 ? 200 : ewMaxB, up ? 3 : 4, ewNm(k), 1, stop);
      if(hold){ q.st = 2; q.hold = true } q.np = ewA[k] == null; ewA[k] = null;   /* np = 걸어 두라는 알림 없이 바로 체결 */
      lblIn(q, i, title, why, val, 1, stop, hs); if(!stop && (up ? b.low <= q.s : b.high >= q.s)){ end(q, -1, i); ewP[k] = null } });
    if(ewNew){ pA = pB; pB = pC; pC = ewPp; iA = iB; iB = iC; iC = ewPb; ewPv.push(pC); if(ewPv.length > 6) ewPv.shift();
      if(ewOn && conf){ const vBase = iB == null || iB < 2 || i - Math.max(0, iB - 101) > 1900 ? null : vm(Math.max(0, iB - 101), iB - 1), vBC = vBase == null || vBase <= 0 ? null : vm(iB, iC) / vBase;
        const vAB = iA == null || i - iA > 1900 ? null : vm(iA, iB), v21 = vAB == null || vAB <= 0 ? null : vm(iB, iC) / vAB;
        if(!ewPh){ ewLowCtx = fin(ewLoN[iC]) && pC <= ewLoN[iC] && (1 - pC / ewHiN[iC]) >= 0.30;
          if(pA != null && pC > pA && pB > pA){ const leg = pB - pA; if((pB - pC) / leg < 0.5 && b.close < pB) ewO[1] = { e: pB, x: pC, s: pC - 0.1 * ats, t1: pC + 1.618 * leg, t2: pC + 2 * leg, t3: pC + 2.618 * leg, bar: i, vok: v21 == null || v21 >= 0.75 } }
          if(pB != null && pB > pC && fin(ats) && (pB - pC) >= 8 * ats){ const lg = pB - pC, eS = pC + 0.618 * lg;
            ewO[4] = b.close < eS ? { e: eS, x: pC, s: pC + 0.786 * lg + 0.1 * ats, t1: pC * Math.pow(pC / pB, 0.618), t2: pC * Math.pow(pC / pB, 1), t3: pC * Math.pow(pC / pB, 1.618), bar: i, vok: true } : null }
          if(ewPv.length >= 4){ const o7 = ewPv[ewPv.length - 4], imp = o7 - pA, ca = pB - pA;
            if(imp > 0 && ca > 0 && pC > pA && pC < pB){ const rB = (pB - pC) / ca; if(rB >= 0.382 && rB <= 0.886 && ca / imp <= 0.618){ const e7 = pC + ca;
              if(e7 > pB && e7 < o7 && b.close < e7) ewO[7] = { e: e7, x: pC, s: e7 + 1.5 * ats, t1: pC, t2: pA, t3: Math.max(pA - 0.618 * ca, 1e-9), bar: i, vok: true } } } } }
        else { if(ewLowCtx && pB != null && pC > pB){ const lgU = pC - pB, eU = pC - 0.382 * lgU;
            ewO[2] = b.close > eU ? { e: eU, x: pC, s: Math.max(eU - 1.5 * ats, pB - 0.1 * ats), t1: pC + 0.618 * lgU, t2: pC + lgU, t3: pC + 1.618 * lgU, bar: i, vok: vBC == null || vBC >= 1 } : null }
          /* ③ pA 고점 → pB 저점(1파) → pC 반등 고점: 1파 저점을 깨면 숏. 장세와 BTC 신저가는 체결되는 봉에서 봐요 */
          if(pA != null && pC < pA && pB < pA && b.close > pB){ const lgD = pA - pB, tg = m => Math.max(pC - m * lgD, pC * 0.02); ewO[3] = { e: pB, x: pC, s: pC + 0.1 * ats, t1: tg(1.618), t2: tg(2), t3: tg(2.618), bar: i, vok: true } } } } }
    if(ewOn){ EW5.forEach(k => { const o = ewO[k]; if(o && !ewP[k] && ewPass(k, o, i)) ewLn[k][i] = o.e });
      if(!conf && !only1) last.ord = EW5.filter(k => ewLn[k][i] != null && !ewHold).map(k => { const o = ewO[k], hold = ewFull && k <= 2 && altLag(i); return { k: ewNm(k), d: k <= 2 ? 1 : -1, stop: ewStop(k), e: o.e, s: o.s, t1: hold ? null : o.t1, t2: hold ? null : o.t2, t3: o.t3, hold, x: o.x, t: T[o.bar], left: ewLife(k) - (i - o.bar) } }) }
    if(i === ewJ && ewSd) EW5.forEach((k, j) => { ewP[k] = ewSd[j] && { ...ewSd[j] } });   /* 옛날에 잡아 아직 들고 있는 포지션을 이어받기 */
    OPN[i] = ewSd && ewSd.mask && i <= ewJ ? ewSd.mask[ewSd.L + i] || 0 : (tIn || lIn || ewP[1] || ewP[2] ? 1 : 0) | (sIn || ewP[3] || ewP[4] || ewP[7] ? 2 : 0);
    { const q = [2, 1, 3, 7, 4].map(k => ewP[k]).find(x => x && x.bar >= w); if(q) put(q, i); if(i === n - 1) last.vE = q || null }   /* 차트에 안 보이는 옛날 자리에서 잡은 EW는 선에서 빼고 상황판에만 적어요 */
    if(i === n - 1) last = Object.assign(last, { tIn, tE, tSp, tTk, tRk, tW, tRem, tReal, tNew, lIn, lE, lSp, lSc, lTg, lRk, lBar, lSt, lRem, lReal, lNew, lPh, lExt, sIn, sE, sSp, sTg, sBar, sNew, sPh, sExt, ewP: EW5.map(k => ewP[k]).filter(Boolean), ewPend: EW5.some(k => ewLn[k][i] != null),
      bullOk, bearOkS, vdOkSb, ma4h, wNow, relNow, r30, gateReg, dHiNow: at(dHH, k), regime: regime(i) });
  }
  if(pre === 'deep' || pre === 'mask') return { _ew: EW5.map(k => ewP[k]), _mask: OPN, _miss: miss };
  /* BW: 처음 상태가 무엇이든 보이는 구간의 진입이 같으면 그대로, 다르면 같을 때까지 더 옛날 봉으로 처음 상태를 구해요 (받는 동안은 BW 진입을 잠깐 미뤄요).
     반대 방향 타점이 열려 있으면 BW가 쉬기 때문에(skipOpp), 옛날 봉에서도 어느 방향이 열려 있었는지(oldMask)를 같이 따져요 */
  if(pre === 'wait' || (ewHold && skipOpp)) bwHold = true;
  else if(useBW && bwTfOk && v && v.sym && LC.IND.span){ const from = T[pre ? w : Math.max(0, n - 40)], all = P => BWH.map(h => bwRun(P, bwFilt, fee, h, from)), one = a => a.every(x => x === a[0]);
    const A0 = all(bwPrep(c, c.map((_, i) => dR30(i)), isWk, skipOpp ? OPN : null)); let s = one(A0) ? BWH[0] : null;
    for(let k = 1; !s && k <= 8; k *= 2){ const f = t0 - 1500 * k * cSec, O = span(mk, sym, v.tf, 1500, f), D2 = span(mk, sym, '1d', 1000, f - 250 * 86400, day0), wait = m => LC.IND.span.miss(mk, sym, m, m === '1d' ? f - 250 * 86400 : f, v);
      const lost = m => LC.IND.span.fail(mk, sym, m, v), gone = O && !O.length;
      if(!O || !D2 || (wait(v.tf) && !lost(v.tf)) || (wait('1d') && !lost('1d'))){ bwHold = !gone && !!pre; if(!gone) miss = true; break }
      const old = O.filter(b => b.time < t0 && b.time >= f), S = old.concat(c), d2 = D2.map(b => b.close), K = prevK(D2, 86400, S), r = K.map(j => j >= 30 ? d2[j] / d2[j - 30] - 1 : null), wk = S.map(b => { const d = dowUTC(b.time + cSec); return d === 6 || d === 0 });
      const mo = skipOpp && old.length ? oldMask(old, p, v, sym) : null; if(mo && mo.miss){ bwHold = !!pre; miss = true; break }
      const A = all(bwPrep(S, r, wk, skipOpp ? (mo || old.map(() => 0)).concat(OPN) : null)); if(one(A) || !O.length || O[0].time > f || k === 8 || lost(v.tf)) s = BWH[Math.max(0, A0.indexOf(A[0]))] }
    if(s){ bwLossDir = s[0]; bwLossStrk = s[1] } }
  /* 두 번째 바퀴: 앞의 타점이 어느 쪽으로 열려 있는지 보고 들어가는 타점 (파동 · 투매반등 · 되돌림 · 탑다운) */
  for(let i = 0; i < n; i++){ const b = c[i], conf = i < n - 1, atv = atrV[i], ats = atrS[i], r30 = at(dR30A, dK[i]);
    if(morn && i === n - 1){ const L = [...mE, mRow(bwPos, i - 1), mRow(txPos, i - 1), ...(alStrong ? [] : mW), ...mO].filter(Boolean); if(L.length) ev(i, null, `아침 점검 | ${sym} 지금 ${px(Cc[i - 1])}\n${L.join('\n')}`, false, { a: 'morn', now: 1 }) }
    /* ═ BW: 파동 스윙 A (4시간봉) ═ */
    if(i > 0 && new Date(T[i] * 1000).getUTCDate() !== new Date(T[i - 1] * 1000).getUTCDate()) bwLossToday = 0;
    if(bwPos && i > bwPos.bar){ let r = null; const adv = bwPos.d > 0 ? b.low : b.high;
      if((bwPos.s - adv) * bwPos.d >= 0) r = closeR(bwPos, bwPos.d > 0 ? Math.min(bwPos.s, b.open) : Math.max(bwPos.s, b.open));
      else { bwPos.trail = bwPos.d > 0 ? Math.max(bwPos.trail, b.close) : Math.min(bwPos.trail, b.close);
        if((bwPos.trail - bwPos.e) * bwPos.d >= bwPos.rk){ let ns = bwPos.trail - bwPos.d * 3 * atv; if((bwPos.e - ns) * bwPos.d > 0) ns = bwPos.e; if((ns - bwPos.s) * bwPos.d > 0) bwPos.s = ns;
          if((bwPos.s - bwPos.al) * bwPos.d >= 0.25 * bwPos.rk && conf){ const nmD = '파동' + dN(bwPos.d); if(bwPos.st === 0) small(i, bwPos.d, '손절 이동', `${nmD} +1R을 넘어서 손절을 ${px(bwPos.s)} 로 옮김\n이제부터 종가가 유리하게 갈수록 손절이 따라가요 (빨간 선)`);
            if(alMove) ev(i, bwPos.d > 0, `${nmD} 손절 이동 | ${sym} 손절을 ${px(bwPos.al)} 에서 ${px(bwPos.s)} 로`, false, { a: 'mv', k: 'BW', d: bwPos.d, from: bwPos.al, s: bwPos.s }); bwPos.st = 1; bwPos.al = bwPos.s } }
        if(conf) bwPos.sc = bwPos.s;   /* 손절은 종가를 따라가서, 진행 중인 봉에서 움직인 값은 마감까지 바뀔 수 있어요. 스캐너 표에는 마감된 값(sc)을 보여 줘요 */
        if(i - bwPos.bar >= 30 && conf){ bwPos.tmo = true; r = closeR(bwPos, b.close) } }
      if(r != null){ const Rr = end(bwPos, r, i); if(Rr < -0.05){ bwLossToday++; bwLossStrk = bwLossDir === bwPos.d ? bwLossStrk + 1 : 1; bwLossDir = bwPos.d } else if(bwPos.d !== bwLossDir) bwLossStrk = 0; bwPos = null } }
    if(useBW && bwTfOk){ let evb = 0; const ph = pivH(c, i, 4), pl = pivL(c, i, 4);
      const add = (t, pr, md) => { let e2 = 0; const m = bwP.length; if(m === 0){ bwP.push(pr); bwT.push(t); e2 = 2 } else if(bwT[m - 1] === t){ if((t === 1 && pr > bwP[m - 1]) || (t === -1 && pr < bwP[m - 1])){ bwP[m - 1] = pr; e2 = 1 } } else if(fin(md) && Math.abs(pr - bwP[m - 1]) >= md){ bwP.push(pr); bwT.push(t); e2 = 2 } if(bwP.length > 10){ bwP.shift(); bwT.shift() } return e2 };
      if(ph != null) evb = Math.max(evb, add(1, ph, atv)); if(pl != null) evb = Math.max(evb, add(-1, pl, atv));
      if(evb > 0 && !bwPos && bwP.length >= 4){ const m = bwP.length, qC = bwP[m - 1], qB = bwP[m - 2], qA = bwP[m - 3], qS = bwP[m - 4], lt = bwT[m - 1], lenA = Math.abs(qS - qA), lenC = Math.abs(qB - qC);
        if(lenA > 0){ const bRet = Math.abs(qB - qA) / lenA, rat = lenC / lenA, abcOk = lt === -1 ? (qB < qS && qC < qA) : (qB > qS && qC > qA);
          if(abcOk && rat >= 0.618 && rat <= 2.618 && bRet >= 0.236 && bRet <= 0.886){ const d = -lt, rng = Math.abs(qS - qC), sl0 = qC - d * 0.2 * atv, rk0 = Math.abs(b.close - sl0), bT1 = qC + d * 0.382 * rng, bT2 = qC + d * 0.5 * rng;
            const opp = skipOpp && OPN[i] & (d > 0 ? 2 : 1), ok = !opp && (b.close - sl0) * d > 0 && (bT1 - b.close) * d > 0 && rk0 > 0 && (bT2 - b.close) * d / rk0 >= 1 && bwLossToday < 3 && !(bwLossDir === d && bwLossStrk >= 2) && !bwHold, fok = !bwFilt || (Math.sign(r30 || 0) === d && !isWk[i]);
            if(ok && fok && conf){ bwPos = open(d, i, b.close, b.close - d * 1.5 * rk0, null, null, null, 0, 0, 30, 5, 'BW', 0, false);
              lblIn(bwPos, i, `파동 스윙 A ${d > 0 ? '롱' : '숏'} (ABC 조정 끝)`, `A파와 길이가 비슷한 C파가 끝난 자리. 손절 = 구조 손절의 1.5배, +1R 뒤 3ATR 추적 손절, 최대 30봉. 이 코인 30일 방향 ${(r30 || 0) >= 0 ? '상승' : '하락'}`, bwVal, 0, false, HV('BW')) } } } } }
    /* ═ MG: 투매 반등 (15분봉) ═ */
    const bR24 = mgB24[i], bRs4 = mgBR4[i], cRs4 = mgCR4[i], mgGate = (fin(bR24) && bR24 <= -7) || (fin(bRs4) && bRs4 <= 25);
    if(mgGate){ if(mgGLast == null || T[i] - mgGLast > 86400) mgGStart = T[i]; mgGLast = T[i] }
    const mgAge = mgGate ? (T[i] - mgGStart) / 3600 : null;
    const mgSig = mgGate && fin(cRs4) && cRs4 <= 30 && fin(ret7[i]) && ret7[i] <= -30 && b.close > b.open && i > 0 && b.close > Hh[i - 1] && fin(rsiC[i - 1]) && rsiC[i - 1] <= 30, mgA = mgSig && fin(atv) && b.close - b.open >= atv && (mgAge || 0) >= 2;
    if(mgPend && !mgPos){ mgPos = open(1, i, b.open, b.open - 2 * mgAtr, b.open + 4 * mgAtr, null, null, 0, 0, 96, 6, mgGradeA ? 'MG-A' : 'MG-B', 1, false);
      lblIn(mgPos, i, `투매 반등 ${mgGradeA ? 'A급' : 'B급'} 롱`, 'BTC 급락 구간(24시간 −7% 이하 또는 4시간 RSI 25 이하)에 이 코인 4시간 RSI 30 이하·7일 −30% 이하에서 양봉 반전', mgVal, 1, false, HV('MG')); mgPend = false }
    if(mgPos && i >= mgPos.bar){ let r = null; if(b.low <= mgPos.s) r = closeR(mgPos, Math.min(mgPos.s, b.open)); else if(b.high >= mgPos.t1) r = closeR(mgPos, mgPos.t1); else if(i - mgPos.bar >= 96 && conf){ mgPos.tmo = true; r = closeR(mgPos, b.close) } if(r != null){ end(mgPos, r, i); mgPos = null } }
    if(mgOn && mgSig && (mgA || !mgAOnly) && !mgPos && conf){ mgPend = true; mgAtr = atv; mgGradeA = mgA }
    /* ═ EF: 되돌림 실패 (1시간봉, 알트) ═ */
    const [efNew, efPp, efPb, efPh] = zzStep(efZ, b, i, fin(ats) ? ats * 4 : null), [mjNew, , , mjPh] = zzStep(mjZ, b, i, fin(ats) ? ats * 10 : null);
    if(mjNew) efMDir = mjPh ? -1 : 1;
    if(efNew){ efQ.push({ p: efPp, b: efPb, h: efPh }); if(efQ.length > 4) efQ.shift() }
    if(efPos){ const r = mgr3(efPos, i); if(r != null){ end(efPos, r, i); efPos = null } }
    else if(efLd !== 0){
      if((efLd > 0 && b.low <= efL) || (efLd < 0 && b.high >= efL)){ efPos = open(efLd, i, efL, efP1, efP0, efP0 + 0.618 * Math.abs(efP1 - efP0) * efLd, efP0 + Math.abs(efP1 - efP0) * efLd, 0.5, 0.25, 300, 7, 'EF', 1, false);
        lblIn(efPos, i, `되돌림 실패 ${efLd > 0 ? '롱' : '숏'} (실패 확률 ${nf(efPF, 0)}%)`, '직전 파동이 실패할 확률을 2022년 자료로 학습한 식으로 계산해 50% 이상일 때 반대 방향 지정가. 익절 50%/25%/나머지', efVal, 1, false, HV('EF')); efLd = 0;
        if((efPos.d > 0 && b.low <= efPos.s) || (efPos.d < 0 && b.high >= efPos.s)){ end(efPos, -1, i); efPos = null } }
      else if(i >= efExp || (efLd > 0 && b.high >= efP0) || (efLd < 0 && b.low <= efP0)){ if(alMove) ev(i, efLd < 0, `되돌림${dN(efLd)} 대기 취소 | ${sym} 지정가 ${px(efL)} 주문을 지우세요`, true); efLd = 0 } }
    else if(efOn && efNew && efQ.length >= 4 && conf){ const qm = efQ[0].p, q0 = efQ[1].p, q1 = efQ[2].p, q2 = efQ[3].p, b0 = efQ[1].b, bb1 = efQ[2].b, s = efQ[3].h ? -1 : 1, leg1 = (q1 - q0) * s;
      if(leg1 > 0 && i - b0 < 1500 && fin(atrS[bb1])){ const r2 = (q1 - q2) * s / leg1, atr1 = atrS[bb1], prevL = (q0 - qm) * -s; let m1 = null, vs = 0;
        for(let j = b0; j <= bb1; j++){ const h0 = mhist[j]; if(h0 != null) m1 = m1 == null ? h0 * s : Math.max(m1, h0 * s); vs += Vv[j] }
        m1 = m1 == null ? null : m1 / atr1; const v1 = fin(efAvgV[bb1]) && efAvgV[bb1] > 0 ? vs / (bb1 - b0 + 1) / efAvgV[bb1] : null, rsB1 = rsiC[bb1];
        const x = [r2, s === efMDir ? 1 : 0, leg1 / atr1, prevL > 0 ? leg1 / prevL : null, fin(rsB1) ? (s > 0 ? rsB1 : 100 - rsB1) : null, fin(rsiC[i]) ? (s > 0 ? rsiC[i] : 100 - rsiC[i]) : null, m1, v1];
        const pF = pFail(x), d = s > 0 ? -1 : 1, fOk = pF >= 50 && (efB30[i] || 0) * d > -10 && fin(efAtrp[i]) && efAtrp[i] > 1.11 && r2 <= 0.9 && (b.close - q1) * d > 0 && (q0 - b.close) * d > 0, Lp = b.close - 0.5 * ats * d;
        if(r2 < 1 && fOk && (q1 - Lp) * d < 0){ efLd = d; efL = Lp; efP0 = q0; efP1 = q1; efExp = i + 24; efPF = pF;
          if(alMove) ev(i, d > 0, `되돌림${dN(d)} 대기 주문 | ${sym} 지정가 ${px(Lp)} · 손절 ${px(q1)} · 익절1 ${px(q0)} · 수량 약 ${nf(riskUsdN / Math.max(Math.abs(Lp - q1), 1e-12), 4)} · 24봉 안에 체결되지 않거나 ${px(q0)} 에 먼저 닿으면 취소`, true) } } }
    if(efOn && efLd !== 0) efA[i] = efL;
    /* ═ TD: 탑다운 (큰 프레임 방향 · 자리 → 차트 봉 방아쇠) ═ */
    const vd = vdDir(i); txK = 0; let txRef = null;
    if(vd === 1){ if(useSos && WY.sos[i]){ txK = 3; txRef = WY.lX[i] } else if(useCh && BS.chU[i]){ txK = 1; txRef = BS.loRun[i] } else if(useIct && icUp[i]){ txK = 2; txRef = icURef[i] } }
    else if(vd === -1){ if(useSos && WY.sow[i]){ txK = 3; txRef = WY.sX[i] } else if(useCh && BS.chD[i]){ txK = 1; txRef = BS.hiRun[i] } else if(useIct && icDn[i]){ txK = 2; txRef = icDRef[i] } }
    const txLocOk = hIn[i] || !needBox, txDayOk = !isWk[i] || !wkSkip, txBear = tdBear && regime(i) === 4; txGo = vd !== 0 && txLocOk && txDayOk && !txBear;
    const lOpA = OPN[i] & 1 || (bwPos && bwPos.d > 0) || (efPos && efPos.d > 0), sOpA = OPN[i] & 2 || (bwPos && bwPos.d < 0) || (efPos && efPos.d < 0), txOpp = skipOpp && !!(vd === 1 ? sOpA : vd === -1 ? lOpA : false);   /* 반대 방향이 열려 있으면 쉬어요 */
    if(txPos && i > txPos.bar){ const r = mgr3(txPos, i); if(r != null){ end(txPos, r, i); txPos = null } }
    if(useTD && txTfOk && !txPos && txK > 0 && txGo && !txOpp && !(ewHold && skipOpp) && fin(txRef) && fin(atv) && conf){ const d = vd, raw = txRef - d * 0.25 * atv, dist = Math.max((b.close - raw) * d, 0.5 * atv);
      if(maxRisk <= 0 || dist / b.close * 100 <= maxRisk){
        txPos = open(d, i, b.close, b.close - d * dist, b.close + d * r1 * dist, b.close + d * r2 * dist, b.close + d * r3 * dist, 1 / 3, 1 / 3, txMaxB, 8, 'TD', 0, false); txD = d;
        const trg = txK === 1 ? '구조 CHoCH' : txK === 2 ? 'ICT 스윕 뒤 CHoCH' : d > 0 ? '와이코프 SOS' : '와이코프 SOW';
        const how = txK === 1 ? (d > 0 ? '하락 구조에서 직전 피벗 고점을 종가로 넘김 (구조 전환)' : '상승 구조에서 직전 피벗 저점을 종가로 깸 (구조 전환)') : txK === 2 ? (d > 0 ? '피벗 저점을 쓸고 올라온 뒤 24봉 안에 반대편 피벗 고점을 종가로 넘김' : '피벗 고점을 쓸고 내려온 뒤 24봉 안에 반대편 피벗 저점을 종가로 깸') : (d > 0 ? '박스 아래로 나갔다 복귀(Spring)한 뒤 박스 중간까지 종가로 올라옴' : '박스 위로 나갔다 복귀(UTAD)한 뒤 박스 중간까지 종가로 내려옴');
        const stp = txK === 1 ? (d > 0 ? '돌파 전 저점' : '이탈 전 고점') : txK === 2 ? (d > 0 ? '스윕 저점' : '스윕 고점') : (d > 0 ? 'Spring 저점' : 'UTAD 고점');
        let why = `① 큰 프레임(${ctxTxt}) 방향 ${d > 0 ? '롱' : '숏'}: 30일 ${d > 0 ? '상승 ' : '하락 '}${nf((r30 || 0) * 100, 1)}% · EMA101 ${d > 0 ? '위' : '아래'} · 장세 ${biasTxt(biasA[i])}`;
        why += `\n② 큰 프레임 자리: ` + (hIn[i] ? `박스 ${px(hB[i])}~${px(hT[i])} 안` : '박스 밖 (설정에서 박스 조건을 끔: 1시간봉은 이 경우 성과가 낮았음)');
        why += `\n③ 하위 프레임(${txTfTxt}) 방아쇠 ${trg}: ${how}\n④ 손절 = ${stp} 바깥 ATR×0.25 · 익절 ${nf(r1, 1)}R/${nf(r2, 1)}R/${nf(r3, 1)}R 에서 1/3씩 (1차 뒤 본절, 2차 뒤 1차 익절가) · 최대 ${txMaxB}봉`;
        lblIn(txPos, i, `탑다운 ${d > 0 ? '롱' : '숏'} (TD, 방아쇠: ${trg})`, why, txVal(txK, d), 0, false, H.TD) } }
    if(txPos){ xE[i] = txPos.e; xS[i] = txPos.s; xT[i] = txPos.st < 1 ? txPos.t1 : txPos.st < 2 ? txPos.t2 : txPos.t3 }
    if(vEa[i] == null){ const q = mgPos || bwPos || efPos; if(q) put(q, i) }
    if(i === n - 1) last = Object.assign(last, { txPos, txD, bwPos, mgPos, mgGate, bR24, efPos, efLd, efL, efPF, txGo, txLocOk, txOpp, txBear });
  }
  /* 스캐너: 최근에 EW 자리가 나왔거나, 반대 방향 옛날 EW 포지션이 막을 수 있는 BW · TD 자리가 나왔으면 옛날 포지션까지 따져서 다시 */
  if(!sd && v && v.sym && LC.IND.span && ewOn && (ewC >= n - 40 || (skipOpp && ents.some(x => x.i >= n - 15 && (x.nm === 'BW' || x.nm === 'TD'))))) return core(c, p, v, w, hide, pre, true);
  /* ── 그리기 ── */
  const paths = [], ribs = [], K0 = arr => Int8Array.from(arr.map(x => x ? 0 : -1));
  const zone = (E, S2, Tg) => { if(!showZone) return; ribs.push({ a: E, b: S2, k: K0(E.map((x, i) => x != null && S2[i] != null)), cols:[['#ef5350', .12]] }); ribs.push({ a: E, b: Tg, k: K0(E.map((x, i) => x != null && Tg[i] != null)), cols:[['#26a69a', .1]] }) };
  const ln = (vv, col, w, kind, a, dash) => paths.push({ v: vv, col, w, kind: kind || 'line', a: a ?? .85, dash });
  /* 큰 프레임 판정 배경 · 큰 프레임 박스 · EMA101 */
  if(showVd && useTD && txTfOk){ let s = null, d0 = 0; const go = i => { const d = vdDir(i); return d !== 0 && (hIn[i] || !needBox) && (!isWk[i] || !wkSkip) && !(tdBear && regime(i) === 4) ? d : 0 };
    for(let i = 0; i <= n; i++){ const d = i < n ? go(i) : 0; if(s != null && d !== d0){ boxes.push({ t1: T[s], t2: T[i - 1], full: true, col: d0 > 0 ? LG : SG, a: .07 }); s = null } if(d !== 0 && s == null){ s = i; d0 = d } } }
  if(showHBox){ const hTa = hT.map((x, i) => hIn[i] ? x : null), hBa = hB.map((x, i) => hIn[i] ? x : null); ln(hTa, OR, 2, 'step', .75); ln(hBa, OR, 2, 'step', .75); ribs.push({ a: hTa, b: hBa, k: K0(hTa.map(x => x != null)), cols:[[OR, .07]] }); ln(hE, WH, 2, 'step', .55) }
  if(useTD && txTfOk){ ln(xE, WH, 1, 'step', .9); ln(xS, '#ff1744', 2, 'step'); ln(xT, AQ, 2, 'step'); zone(xE, xS, xT) }
  if(useT && tOk){ if(showBrk){ ln(c.map((_, i) => at(dHH, dK[i])), LI, 2, 'step', .8); ln(c.map((_, i) => at(dLL, dK[i])), OR, 2, 'step', .8) } ln(tEa, WH, 1, 'step', .9); ln(tSa, '#ff1744', 2, 'step'); ln(tT1a, AQ, 2, 'step'); ln(tT2a, AQ, 1, 'step', .45); zone(tEa, tSa, tT1a) }
  if(useL && lTfOk){ if(useMaL) ln(c.map((_, i) => cSec > 14400 ? (i > 0 ? cE200[i - 1] : null) : at(h4E200, k4[i])), PU, 2, 'line', .7); ln(lEa, WH, 1, 'step', .9); ln(lSa, '#ff1744', 2, 'step'); ln(lTa, AQ, 2, 'step'); zone(lEa, lSa, lTa) }
  if(useS && sTfOk){ ln(sEa, WH, 1, 'step', .9); ln(sSa, '#ff1744', 2, 'step'); ln(sTa, AQ, 2, 'step'); zone(sEa, sSa, sTa) }
  ln(vEa, WH, 1, 'step', .9); ln(vSa, '#ff1744', 2, 'step'); ln(vTa, AQ, 2, 'step'); zone(vEa, vSa, vTa);
  if(ewOn) EW5.forEach(k => ln(ewLn[k], k <= 2 ? LI : SG, 1, 'step', .7, true));
  if(efOn) ln(efA, OR, 1, 'step', .7, true);
  /* 전일 고·저와 스윕 (분봉·시간봉) */
  if(isIntr){ const newDa = i => i > 0 && Math.floor(T[i] / 86400) !== Math.floor(T[i - 1] / 86400), pdh = c.map((_, i) => at(dH, dK[i])), pdl = c.map((_, i) => at(dL, dK[i]));
    if(showPd){ ln(pdh.map((x, i) => newDa(i) ? null : x), GY, 1, 'line', .6); ln(pdl.map((x, i) => newDa(i) ? null : x), GY, 1, 'line', .6) }
    if(showSw) for(let i = 0; i < n; i++){ if(fin(pdl[i]) && Ll[i] < pdl[i] && Cc[i] > pdl[i]) dots.push({ time: T[i], p: Ll[i], col: 'rgba(38,166,154,.7)' }); if(fin(pdh[i]) && Hh[i] > pdh[i] && Cc[i] < pdh[i]) dots.push({ time: T[i], p: Hh[i], col: 'rgba(239,83,80,.7)' }) } }
  /* ICT 큰 프레임 구역 · 레인지 중간 · 스윕 뒤 CHoCH */
  if(showPoi){ const zb = k => hZ.map(z => z[k] != null ? z[k] : null), a1 = zb('nbT'), a2 = zb('nbB'), a3 = zb('nsT'), a4 = zb('nsB');
    ln(a1, LG, 1, 'step', .4); ln(a2, LG, 1, 'step', .4); ribs.push({ a: a1, b: a2, k: K0(a1.map((x, i) => x != null && a2[i] != null)), cols:[[LG, .12]] });
    ln(a3, SG, 1, 'step', .4); ln(a4, SG, 1, 'step', .4); ribs.push({ a: a3, b: a4, k: K0(a3.map((x, i) => x != null && a4[i] != null)), cols:[[SG, .12]] }) }
  if(showMid) ln(c.map((_, i) => hMid(i)), GY, 1, 'step', .7);
  if(showIct) for(let i = 0; i < n; i++){ if(icUp[i]) texts.push({ time: T[i], price: Ll[i], up: false, off: 12, text: 'ICT', col: LG, a: .85 }); if(icDn[i]) texts.push({ time: T[i], price: Hh[i], up: true, off: 12, text: 'ICT', col: SG, a: .85 }) }
  /* 스윙 구조 · 눌림 상자 · 101 EMA */
  if(showE101) ln(e101, YL, 1, 'line', .65);
  if(showBz){ ln(BZ.top, '#4dd0e1', 1, 'step', .5); ln(BZ.bot, '#4dd0e1', 1, 'step', .5); ribs.push({ a: BZ.top, b: BZ.bot, k: Int8Array.from(BZ.dir.map(d => d === 1 ? 0 : d === -1 ? 1 : -1)), cols:[[AQ, .1], [FU, .1]] }); ln(BZ.inv, FU, 1, 'dot', .7) }
  if(bsShow > 0) for(let i = 0; i < n; i++){ if(BS.chU[i]) texts.push({ time: T[i], price: Ll[i], up: false, off: 24, text: 'CHoCH', col: AQ }); if(BS.chD[i]) texts.push({ time: T[i], price: Hh[i], up: true, off: 24, text: 'CHoCH', col: FU });
    if(bsShow === 2){ if(BS.bsU[i]) texts.push({ time: T[i], price: Ll[i], up: false, off: 24, text: 'BOS', col: AQ, a: .6 }); if(BS.bsD[i]) texts.push({ time: T[i], price: Hh[i], up: true, off: 24, text: 'BOS', col: FU, a: .6 }) } }
  /* 와이코프 박스 · Spring/UTAD/SOS/SOW */
  if(showWy){ ln(WY.T, SV, 1, 'step', .6); ln(WY.Bt, SV, 1, 'step', .6); ribs.push({ a: WY.T, b: WY.Bt, k: K0(WY.T.map(x => x != null)), cols:[[SV, .07]] });
    for(let i = 0; i < n; i++){ if(WY.spr[i]) texts.push({ time: T[i], price: Ll[i], up: false, off: 36, text: 'Spring', col: LI }); if(WY.utad[i]) texts.push({ time: T[i], price: Hh[i], up: true, off: 36, text: 'UTAD', col: OR });
      if(WY.sos[i]) texts.push({ time: T[i], price: Ll[i], up: false, off: 36, text: 'SOS', col: LI, a: .7 }); if(WY.sow[i]) texts.push({ time: T[i], price: Hh[i], up: true, off: 36, text: 'SOW', col: OR, a: .7 }) } }
  /* ── 상황판 ── */
  const i = n - 1, L = last, panel = [], vdN = vdDir(i), bN = biasA[i], z = hZ[i];
  let todo = '', tc = GY; const more = [];
  /* 열려 있는 포지션을 한 줄에 하나씩 모두. 없으면 무엇을 기다리는지 */
  const doP = q => { const nx = NEXT(q), nw = q.bar === i; more.push([nw ? q.d : 0, `${nmK(q.nm)}${dN(q.d)} ${nw ? `진입: ${px(q.e)} · 손절` : '보유 중: 손절'} ${px(q.s)}` + (fin(nx) ? ` · ${q.hold ? '익절(전부)' : '다음 익절'} ${px(nx)}` : q.nm === 'BW' ? ' · 손절이 따라감' : '') + lateT(lateP(q, i), q.s, isWeak(q.nm) ? riskUsdN : riskUsdB, i)]) };
  if(L.tIn) more.push([L.tNew ? 1 : 0, `추세돌파 롱 ${L.tNew ? `진입: 이 봉 시가 ${px(L.tE)} · 손절` : '보유 중: 손절'} ${px(L.tSp)}` + (L.tTk < 1 ? ` · 1차 익절 ${px(L.tE + tp1R * L.tRk)}` : ` · 나머지는 일봉 ${exN}일 저점 이탈 때 정리`)]);
  L.ewP.filter(q => q.bar >= w).forEach(doP); if(L.mgPos) doP(L.mgPos); if(L.bwPos) doP(L.bwPos);
  if(L.lIn) more.push([L.lNew ? 1 : 0, `스윕 롱 ${L.lNew ? `진입: 이 봉 종가 ${px(L.lE)} · 손절` : '보유 중: 손절'} ${px(L.lSp)}` + (L.lSt < 1 ? ` · 다음 익절 ${px(L.lTg)}` : ' · 나머지는 손절이 따라감') + lateT(lateOf('L', 1, L.lE, L.lRk, L.lSt > 0, L.lBar, i), L.lSp, riskUsdN, i)]);
  if(L.sIn) more.push([L.sNew ? -1 : 0, `스윕 숏 ${L.sNew ? `진입: 이 봉 종가 ${px(L.sE)} · 손절` : '보유 중: 손절'} ${px(L.sSp)} · 익절 ${px(L.sTg)}` + lateT(lateOf('S', -1, L.sE, L.sSp - L.sE, false, L.sBar, i), L.sSp, riskUsdN, i)]);
  if(L.txPos) doP(L.txPos); if(L.efPos) doP(L.efPos);
  if(more.length) more.forEach(([d, t], q) => panel.push([q ? '' : '지금 할 일', t, d > 0 ? LG : d < 0 ? SG : BL]));
  else { if(cSec !== 3600 && cSec !== 14400){ todo = cSec === 900 ? '15분봉은 추세돌파와 급락장 반등만 나와요. 1시간봉이나 4시간봉을 권해요' : '이 봉에서는 타점이 거의 안 나와요. 1시간봉이나 4시간봉으로 바꿔 보세요'; tc = OR }
    else if(useTD && L.txGo && !L.txOpp){ todo = vdN === 1 ? '기다리기: 탑다운은 롱 신호만 받는 중' : '기다리기: 탑다운은 숏 신호만 받는 중'; tc = vdN === 1 ? LG : SG }
    else todo = '기다리기' + (useTD ? `: 탑다운은 쉼 (${L.txBear ? 'BTC 하락장' : vdN === 0 ? '큰 프레임 방향이 안 섬' : !L.txLocOk ? '큰 프레임 박스 밖' : L.txGo ? '반대 방향 포지션이 열려 있음' : '주말'})` : '');
    panel.push(['지금 할 일', todo, tc]) }
  const ords = (L.ord || []).map(ordT); ords.forEach(t => panel.push(['', t, BL]));   /* 거래소에 걸어 둘 엘리엇 주문도 맨 위에 */
  /* 간단 보기는 이름과 설명을 짧게 써서 카드가 차트를 덜 가려요 */
  panel.push([simple ? `① 방향 (${ctxTxt})` : `① 큰 프레임 방향 (${ctxTxt})`, hE[i] == null || !fin(r30A[i]) ? '자료 없음' : `${vdN === 1 ? '롱만 받음' : vdN === -1 ? '숏만 받음' : '없음 (쉬기)'} · 30일 ${arw(r30A[i])} · EMA101 ${Cc[i] > hE[i] ? '위' : '아래'} · ${simple ? '' : '장세 '}${biasTxt(bN)}`, vdN === 1 ? LG : vdN === -1 ? SG : GY]);
  const bxPos = hIn[i] && fin(hT[i]) && hT[i] > hB[i] ? (Cc[i] - hB[i]) / (hT[i] - hB[i]) * 100 : null;
  panel.push([simple ? '② 자리' : '② 큰 프레임 자리', (hIn[i] ? `박스 ${px(hB[i])}~${px(hT[i])} 안` + (fin(bxPos) ? ` (아래에서 ${nf(bxPos, 0)}%${simple ? '' : ' 지점'})` : '') : '박스 밖: 이미 움직인 자리' + (needBox ? ' (TD 쉼)' : '')) + (vdN === 1 && nearSP[i] ? ' · 저항 구역 근처 ⚠' : vdN === -1 && nearBP[i] ? ' · 지지 구역 근처 ⚠' : ''), hIn[i] ? LG : GY]);
  panel.push([simple ? '③ 방아쇠 (TD)' : '③ 하위 프레임 방아쇠 (TD)', !useTD ? '꺼짐 (설정에서 켜세요)' : !txTfOk ? '1시간봉 · 4시간봉에서 표시' : L.txPos ? `TD ${L.txD > 0 ? '롱' : '숏'} 보유 중 · 손절 ${px(L.txPos.s)} · 다음 익절 ${px(xT[i])}` : L.txGo && L.txOpp ? '쉬기: 반대 방향 포지션이 열려 있음' : L.txGo ? (simple ? (vdN === 1 ? '롱 대기: CHoCH · 스윕 · SOS' : '숏 대기: CHoCH · 스윕 · SOW') : vdN === 1 ? '롱 방아쇠 대기: CHoCH · 스윕 뒤 CHoCH · SOS' : '숏 방아쇠 대기: CHoCH · 스윕 뒤 CHoCH · SOW') : '쉬기: ' + (L.txBear ? (simple ? 'BTC 하락장' : 'BTC 하락장 (이 장세의 탑다운은 평균 0R)') : vdN === 0 ? '방향이 안 섬' : !L.txLocOk ? '큰 프레임 박스 밖' : '주말'), L.txPos ? AQ : useTD && txTfOk && L.txGo && !L.txOpp ? YL : GY]);
  if(!simple) panel.push(['장세', `${biasTxt(bN)} (BTC ${btcLen}일선 ${btcUp(i) ? '위' : '아래'} · 이 코인 ${maLen}일선 ${coinUp(i) ? '위' : '아래'})`, bN === 1 ? LG : bN === -1 ? SG : WH]);
  if(!simple) panel.push(['30일 방향', !fin(L.r30) ? '자료 없음' : `${L.r30 > 0 ? '상승 ' : '하락 '}${sg(L.r30)}${nf(L.r30 * 100, 1)}%` + (fin(L.relNow) ? ` · BTC보다 ${sg(L.relNow)}${nf(L.relNow, 1)}%p` + (L.relNow >= 10 ? ' (과열)' : '') : ''), (L.r30 || 0) > 0 ? LG : SG]);
  if(!simple) panel.push([`주봉 ${wkLen}주선 · 4시간 EMA200`, `${wkUpA[i] ? '위' : '아래'} · ` + (fin(L.ma4h) ? (Cc[i] > L.ma4h ? '위' : '아래') : '자료 없음'), wkUpA[i] ? LG : SG]);
  if(!simple) panel.push(['손절 폭 (T 등급)', !fin(L.wNow) ? '자료 없음' : `${nf(L.wNow, 1)}% = ` + (L.wNow < 8 ? 'A급 ★' : L.wNow < 12 ? 'B급' : 'C급 넓음'), !fin(L.wNow) ? GY : L.wNow < 8 ? LG : L.wNow < 12 ? WH : GY]);
  if(showRef){ const pdPos = fin(hHi[i]) && fin(hLo[i]) && hHi[i] > hLo[i] ? (Cc[i] - hLo[i]) / (hHi[i] - hLo[i]) * 100 : null;
    panel.push([`ICT ${ctxTxt} 구조 · 위치`, hHi[i] == null ? '자료 없음' : dirT(hDir[i]) + (fin(pdPos) ? ` · 레인지의 ${nf(pdPos, 0)}% 지점 (${disc(i) ? '디스카운트: 싸게 사는 쪽' : prem(i) ? '프리미엄: 비싸게 파는 쪽' : '중간'})` : ''), hDir[i] === 1 ? LG : hDir[i] === -1 ? SG : WH]);
    panel.push([`ICT ${ctxTxt} 구역`, (z.nbT == null ? '지지 없음' : `지지 ${px(z.nbB)}~${px(z.nbT)}` + (inBP[i] ? ' (안)' : nearBP[i] ? ' (최근 닿음)' : '')) + ' · ' + (z.nsB == null ? '저항 없음' : `저항 ${px(z.nsB)}~${px(z.nsT)}` + (inSP[i] ? ' (안)' : nearSP[i] ? ' (최근 닿음)' : '')), WH]);
    const sd = BS.sd[i], bd = BZ.dir[i];
    panel.push(['스윙 구조 · 눌림 상자', dirT(sd) + (sd === 1 && chUr.o[i] ? ` (CHoCH ${chUr.ago[i]}봉 전)` : sd === -1 && chDr.o[i] ? ` (CHoCH ${chDr.ago[i]}봉 전)` : '') + ' · 상자 ' + (bd === 1 ? `롱 눌림 ${px(BZ.bot[i])}~${px(BZ.top[i])}${BZ.inL[i] ? ' 안' : ' 밖'}` : bd === -1 ? `숏 되돌림 ${px(BZ.bot[i])}~${px(BZ.top[i])}${BZ.inS[i] ? ' 안' : ' 밖'}` : '없음') + ` · 101 EMA ${fin(e101[i]) && Cc[i] > e101[i] ? '위' : '아래'}`, sd === 1 ? LG : sd === -1 ? SG : WH]);
    panel.push(['와이코프', (WY.inb[i] ? `박스 ${px(WY.Bt[i])}~${px(WY.T[i])} 안` : '박스 없음') + (sprR.o[i] ? ` · Spring ${sprR.ago[i]}봉 전` : '') + (utR.o[i] ? ` · UTAD ${utR.ago[i]}봉 전` : '') + (sosR[i] ? ' · SOS 확인' : '') + (sowR[i] ? ' · SOW 확인' : ''), sprR.o[i] ? LI : utR.o[i] ? OR : WH]);
    panel.push(['지금 자리', `롱 ${gTxt(locLP(i))}` + (locLB(i) !== locLP(i) ? ` (돌파형은 ${gTxt(locLB(i))})` : '') + ` · 숏 ${gTxt(locSP(i))}` + (locSB(i) !== locSP(i) ? ` (돌파형은 ${gTxt(locSB(i))})` : ''), locLP(i) > locSP(i) ? LG : locSP(i) > locLP(i) ? SG : WH]) }
  /* 타점마다 한 줄. 간단 보기에서는 지금 볼 게 있는 타점(보유 · 대기 주문 · 스윕 중, 그리고 T의 돌파 가격)만 줄로 두고, 나머지는 맨 아래 한 줄로 모아요 */
  const SP = [], row = (k, nm, on, tfOk, tfN, act, rest, txt, col) => SP.push({ k, nm, st: !on ? 'off' : !tfOk ? 'tf' : act ? 'act' : rest ? 'rest' : 'wait', tfN, txt, col });
  row('추세돌파', '강한 · 추세돌파 (T)', useT, tOk, '일봉', L.tIn || L.gateReg, true, !useT ? '꺼짐' : !tOk ? '일봉 이하 차트에서 표시' : L.tIn ? `보유 중 · 손절 ${px(L.tSp)}` + (L.tTk < 1 ? ` · 1차 익절 ${px(L.tE + tp1R * L.tRk)}` : ' · 1차 익절 끝') : !L.gateReg ? 'BTC 하락장: 쉬기' : `대기 · 일봉 종가가 ${px(L.dHiNow)} 위로 마감하면 다음 날 시가 진입`, L.tIn ? AQ : WH);
  row('스윕 롱', '보통 · 스윕 롱 (L)', useL, lTfOk, '4시간', L.lIn || (L.bullOk && L.lPh > 0), !L.bullOk, !useL ? '꺼짐' : !lTfOk ? '4시간봉에서 표시' : L.lIn ? `보유 중 · 손절 ${px(L.lSp)}` + (L.lSt < 1 ? ` · 다음 익절 ${px(L.lTg)}` : ' · 1/3 익절 끝') : !L.bullOk ? '4시간 EMA200 아래: 쉬기' : L.lPh === 1 ? '박스 상단 스윕 중' : L.lPh === 2 ? `복귀 확인 · ${px(L.lExt)} 위로 마감하면 진입` : '대기', L.lIn ? AQ : WH);
  const sRest = (skipWkS && isWk[i]) || !L.bearOkS || !L.vdOkSb;
  row('스윕 숏', '보통 · 스윕 숏 (S)', useS, sTfOk, '1시간', L.sIn || (!sRest && L.sPh > 0), sRest, !useS ? '꺼짐' : !sTfOk ? '1시간봉에서 표시' : L.sIn ? `보유 중 · 손절 ${px(L.sSp)} · 목표 ${px(L.sTg)}` : (skipWkS && isWk[i]) ? '주말: 쉬기' : !L.bearOkS ? 'BTC 상승장: 쉬기' : !L.vdOkSb ? '큰 프레임 숏 아님: 쉬기' : L.sPh === 1 ? '박스 하단 스윕 중' : L.sPh === 2 ? `복귀 확인 · ${px(L.sExt)} 아래로 마감하면 진입` : '대기', L.sIn ? AQ : WH);
  const rgN = L.regime, ar = altRelA[i], ew3On = rgN === 4 && useEW3 && btcLow(i);
  row('엘리엇', `강한 · 엘리엇 (EW, ${regTxt(rgN)})`, ewAny, ewTfOk, '4시간', L.ewP.length || L.ewPend || ew3On, !(rgN === 3 ? useEWs : (rgN === 1 || rgN === 2) && useEW && (!ewAOnly || altLag(i))), (!ewAny ? '꺼짐' : !ewTfOk ? '4시간봉에서 표시' : L.ewP.length ? L.ewP.map(q => `${nmK(q.nm)}${dN(q.d)} 보유 중 (${kd(q.t)} 진입${q.maxBars > 0 ? ` · 기한 ${kd(q.t + q.maxBars * cSec)}` : ''}) · 손절 ${px(q.s)}`).join(' / ') : L.ewPend ? '대기 주문 있음 (점선)' : rgN === 1 || rgN === 2 ? (altLag(i) ? '롱 A급 구간: 대기' : '알트가 안 뒤처짐: 롱 쉼') : rgN === 3 ? '조정장: ④⑦ 숏 대기' : rgN === 4 && useEW3 ? (ew3On ? 'BTC 30일 신저가: 오늘은 ③ 숏 유효' : '하락장: BTC가 30일 신저가로 마감한 다음 날만 ③ 숏') : '하락장: 쉼') + (fin(ar) ? ` · 알트 vs BTC ${sg(ar)}${nf(ar * 100, 1)}%` : ''), altLag(i) && (rgN === 1 || rgN === 2) ? LG : ew3On ? SG : WH);
  row('파동', '강한 · 파동 (BW)', useBW, bwTfOk, '4시간', L.bwPos, bwFilt && isWk[i], !useBW ? '꺼짐' : !bwTfOk ? '4시간봉에서 표시' : L.bwPos ? `보유 중 · 손절 ${px(L.bwPos.s)}` : bwFilt ? ((L.r30 || 0) >= 0 ? '롱 쪽만 대기' : '숏 쪽만 대기') + (isWk[i] ? ' · 주말 쉼' : '') : '양방향 대기', L.bwPos ? AQ : WH);
  row('투매반등', '강한 · 투매반등 (MG)', useMG, mgTfOk, '15분', L.mgPos || L.mgGate, true, !useMG ? '꺼짐' : !mgTfOk ? '15분봉에서 표시' : L.mgPos ? '보유 중' : L.mgGate ? 'BTC 급락 구간: 반등 신호 대기' : `평소: 신호 없음 (BTC 24시간 ${fin(L.bR24) ? nf(L.bR24, 1) + '%' : '-'})`, L.mgGate ? OR : WH);
  row('되돌림', '보통 · 되돌림 (EF)', useEF, efTfOk, base === 'BTC' ? '' : '1시간', L.efPos || L.efLd !== 0, false, !useEF ? '꺼짐' : !efTfOk ? '알트 1시간봉에서 표시' : L.efPos ? `보유 중 · 손절 ${px(L.efPos.s)}` : L.efLd !== 0 ? `지정가 대기 ${px(L.efL)} (실패 확률 ${nf(L.efPF, 0)}%)` : '다음 파동 대기', L.efLd !== 0 ? OR : WH);
  /* 이 차트의 타점별 성적 (원본 검증 표 대신: 판정 맞음/아님, 자리 등급별)과 실전 기록 */
  const T0 = T[Math.min(n - 1, w + hide)], C0 = T[w], done = w || hide ? trades.filter(x => x.t >= T0) : trades;   /* 차트 구간에서 끝난 거래 */
  const real = done.filter(x => x.t0 >= FWD), rs = f => { const a = real.filter(x => f === [0, 3, 4, 5, 6].includes(x.si)); return `${a.length}건 ${fR(a.reduce((q, x) => q + x.R, 0))}` }, rUsd = real.reduce((q, x) => q + x.R * ([0, 3, 4, 5, 6].includes(x.si) ? riskUsdB : riskUsdN), 0);
  const realRow = () => panel.push(['실전 기록 (12-23부터)', real.length ? `강한 ${rs(true)} · 보통 ${rs(false)}${real.length < 30 ? ' (30건 전에는 판단 보류)' : ''}` : '아직 끝난 신호 없음', !real.length ? GY : rUsd > 0 ? LG : SG]);
  if(!simple){ SP.forEach(x => panel.push([x.nm, x.txt, x.col])); realRow() }
  else { SP.filter(x => x.st === 'act').forEach(x => panel.push([x.nm, x.txt, x.col])); if(real.length) realRow();
    const of = s => SP.filter(x => x.st === s).map(x => x.k), tfG = {}; SP.filter(x => x.st === 'tf' && x.tfN).forEach(x => (tfG[x.tfN] = tfG[x.tfN] || []).push(x.k));
    const parts = [of('wait').length && '대기 ' + of('wait').join(' · '), of('rest').length && '쉼 ' + of('rest').join(' · '), ...Object.keys(tfG).map(t => `${t}봉에서 ${tfG[t].join(' · ')}`)].filter(Boolean);
    if(parts.length) panel.push(['다른 타점', parts.join(' / '), GY]) }
  if(showTbl && !simple){ let s = 0, cnt = 0; for(const bb of BASK){ const rows = hist('futures', bb + 'USDT', '1d', v, 500); if(!rows || rows.length < 101) continue; const k = prevK(rows, 86400, [c[i]])[0]; if(k < 100) continue; cnt++;
      const cl = rows.map(r => r.close), m = (nn, j) => { let a = 0; for(let q = j - nn + 1; q <= j; q++) a += cl[q]; return a / nn }, x = cl[k];
      const up = (x > m(20, k) ? 1 : 0) + (x > m(50, k) ? 1 : 0) + (x > m(100, k) ? 1 : 0) + (x > cl[k - 14] ? 1 : 0) + (x > cl[k - 30] ? 1 : 0) + (x > cl[k - 60] ? 1 : 0);
      const rr = []; for(let q = k - 29; q <= k; q++) rr.push(cl[q] / cl[q - 1] - 1); const mu = rr.reduce((a, b2) => a + b2, 0) / 30, sd2 = Math.sqrt(rr.reduce((a, b2) => a + (b2 - mu) ** 2, 0) / 30) * Math.sqrt(365);
      s += sd2 > 0 ? up / 6 * Math.min(1, 0.5 / sd2) : 0 }
    const ex = cnt ? s / 8 * 100 : null;
    panel.push(['추세 바스켓 (장기)', ex == null ? '자료 받는 중' : `8개 코인 권장 노출 ${nf(ex, 0)}%` + (ex >= 50 ? ' · 추세장' : ex <= 15 ? ' · 현금 위주' : ''), ex == null ? GY : ex >= 50 ? LG : ex <= 15 ? SG : WH]) }
  if(showStat){ for(let si = 0; si < 9; si++){ const tt = done.filter(x => x.si === si); if(!tt.length) continue; const av = a => a.length ? fR(a.reduce((q, x) => q + x.R, 0) / a.length) + `(${a.length})` : '-';
      const all = tt.reduce((q, x) => q + x.R, 0) / tt.length, w = tt.filter(x => x.R > 0).length / tt.length * 100;
      panel.push([`성적 · ${SNM[si]}`, `${tt.length}건 평균 ${fR(all)} 승률 ${nf(w, 0)}% · 판정 맞음 ${av(tt.filter(x => x.vd))} 아님 ${av(tt.filter(x => !x.vd))} · 자리 좋음 ${av(tt.filter(x => x.loc >= 1))} 보통 ${av(tt.filter(x => x.loc === 0))} 주의 ${av(tt.filter(x => x.loc <= -1))}`, all >= 0 ? LG : SG]) }
    if(!done.length) panel.push(['성적', '이 차트 구간에서 끝난 거래가 아직 없어요', GY]) }
  if(!showTbl) panel.length = Math.min(3 + Math.max(1, more.length) + ords.length, panel.length);
  if(hide) panel.push(['과거 봉', pre === 'bad' ? '앞 봉을 못 받아서 왼쪽 앞부분 타점은 숨겼어요 (1분 뒤 다시 받아요)' : '받는 중이라 왼쪽 앞부분 타점은 곧 보여요', GY]);
  else if(ewHold || bwHold) panel.push(['과거 봉', '더 옛날 봉을 받는 중이라 엘리엇 · 파동 타점은 곧 보여요', GY]);
  /* 알림: 방금 마감한 봉의 진입 · 종료 */
  /* 대기 주문과 아침 점검은 봉이 열릴 때의 상태라, 그때만 보내고 그 봉이 마감될 때 뒤늦게 보내지 않아요 */
  const evN = evs.filter(e => e.i === n - 2 && !(e.x && /^(ord|off|morn)$/.test(e.x.a))), evO = fresh ? evs.filter(e => e.i === n - 1 && e.x && e.x.now) : [], nW = done.filter(x => x.R > 0).length;
  /* 지금 들고 있는 포지션 (스캐너의 "들고 있는 것"). end = 보유 기한이 끝나는 시각 */
  /* tps = 남은 익절가 · hold = 익절3에서 전부 · late(지금) late1(방금 마감한 봉) = 늦게 봤을 때 들어가도 되는지 (lateV)
     f · ns · rem · got · cl = "내가 든 것"이 쓰는 값: 다음 목표에서 파는 몫, 그 뒤 손절, 남은 물량, 이미 챙긴 R, 일봉 종가가 이 선 아래로 마감하면 정리 (모양 설명은 js/ind10.js의 openOf) */
  const POS = []; if(L.tIn) POS.push({ k: 'T', d: 1, w: L.tW, e: L.tE, s: L.tSp, rk: L.tRk, tp: L.tTk < 1 ? L.tE + tp1R * L.tRk : null, st: L.tTk, t: tT, end: null, f: Math.min(tp1P / 100, L.tRem), ns: L.tTk < 1 && be1 ? Math.max(L.tSp, L.tE) : null, rem: L.tRem, got: L.tReal, cl: at(dLL, dK[n - 1]) });
  [...L.ewP, L.bwPos, L.mgPos, L.efPos, L.txPos].filter(Boolean).forEach(q => { const nx = NEXT(q), mg = q === L.mgPos, st = q.nm === 'BW' ? 0 : q.st; POS.push({ k: q.nm, d: q.d, e: q.e, s: q.sc ?? q.s, rk: q.rk, tp: fin(nx) ? nx : null, tps: q.hold ? [q.t3] : [q.t1, q.t2, q.t3].slice(q.st).filter(fin), hold: q.hold ? 1 : 0, late: lateP(q, n - 1), late1: lateP(q, n - 2), st: q.hold ? 0 : q.st, t: q.t, end: q.maxBars > 0 ? q.t + q.maxBars * cSec : null, f: mg || !fin(nx) ? 1 : st < 1 ? q.f1 : st < 2 ? q.f2 : q.rem, ns: mg || !fin(nx) ? null : st < 1 ? q.e : st < 2 ? q.t1 : null, rem: q.rem, got: q.real }) });
  if(L.lIn) POS.push({ k: 'L', d: 1, e: L.lE, s: L.lSp, rk: L.lRk, tp: L.lSt < 1 ? L.lTg : null, st: L.lSt, t: T[L.lBar], end: holdL > 0 ? T[L.lBar] + holdL * cSec : null, f: lTrail ? 1 / 3 : 1, ns: lTrail && L.lSt < 1 ? L.lE : null, rem: L.lRem, got: L.lReal, sc: L.lSc });
  if(L.sIn) POS.push({ k: 'S', d: -1, e: L.sE, s: L.sSp, rk: L.sSp - L.sE, tp: L.sTg, st: 0, t: T[L.sBar], end: holdMult > 0 ? T[L.sBar] + boxLen * holdMult * cSec : null, f: 1, ns: null, rem: 1, got: 0 });
  /* 준비 구간과 숨길 앞부분을 잘라 내고 차트 구간만 내보내요 (앞에서 시작해 차트로 이어지는 상자 · 선은 차트 첫 봉부터) */
  const cut = a => w || hide ? a.filter(x => x.t2 >= T0).map(x => x.t1 < C0 ? { ...x, t1: C0 } : x) : a, late = a => w || hide ? a.filter(x => x.time >= T0) : a;
  const arr = (a, no) => { if(!w && !hide) return a; const o = a.slice(w); for(let q = 0; q < hide && q < o.length; q++) o[q] = no; return o };
  return { x: [], _sh: { panel, boxes: cut(boxes), lines: cut(lines), texts: late(texts), dots: late(dots), pl: { t: w ? T.slice(w) : T, paths: paths.map(q => ({ ...q, v: arr(q.v, null) })), ribs: ribs.map(q => ({ ...q, a: arr(q.a, null), b: arr(q.b, null), k: arr(q.k, -1) })) } }, _trades: done, _sig: arr(sig, 0),
    _hist: () => done.map(x => ({ t0: x.t0, t: x.t, d: x.d, e: x.e, rk: x.rk, g: x.R + fee / 100 * x.e / x.rk, nm: nmK(x.nm) })),
    _open: () => POS.map(q => ({ t0: q.t, d: q.d, e: q.e, rk: q.rk, sl: q.sc ?? q.s, tp: q.tp, f: q.f, ns: q.ns, st: q.st, rem: q.rem, got: q.got, end: q.end ? q.end + cSec : null, cl: q.cl, k: q.k, nm: nmK(q.k) })),
    _ev: +p.useAl !== 0 && evN.length ? { t: T[n - 2], up: evN[evN.length - 1].up, msg: '통합 타점 · ' + evN.map(e => e.msg).join(' / '), head: '통합 타점 · ', ev: evN.map(e => ({ up: e.up, msg: e.msg })) } : null,
    _evo: +p.useAl !== 0 && evO.length ? { t: T[n - 1], head: '통합 타점 · ', ev: evO.map(e => ({ up: e.up, msg: e.msg })) } : null,
    _st: { vd: vdN, txGo: L.txGo, ctx: ctxTf, pos: POS, ord: L.ord || [], evs: evs.filter(e => e.i >= n - 2 && e.x).map(e => ({ ...e.x, t: T[e.i], open: e.i === n - 1 })), rg: L.regime, low: btcLow(i), alt: altRelA[i], btcUp: btcUp(i), fresh, ents: ents.filter(x => x.i >= w + hide).map(x => ({ ...x, i: x.i - w })), wait: miss, nT: done.length, nW, sumR: done.reduce((a, x) => a + x.R, 0), warm: w, hide } };
}
const KEEP = new WeakMap();
/* 차트에 켠 지표(다시 계산을 부를 수 있는 화면)만 앞 봉을 받아요. 스캐너와 시험은 받은 봉만으로 계산하고, 최근에 EW 자리가 나온 코인만 옛 봉을 더 받아요 */
function uni(c, p, st, v){
  const live = !!(v && v.updateInds && v.candles && SEC[v.tf] && (v.market === 'spot' || v.market === 'futures') && LC.IND.before && c.length > 1);
  if(!live) return core(c, p, v);
  const B = LC.IND.before(v.market, v.sym, v.tf, c[0].time, v, WARM), w = B.rows.length, now = Date.now(), L = KEEP.get(v) || [];
  /* 타점은 마감된 봉에서만 나와서, 같은 봉이 움직이는 동안은 1~3초에 한 번만 다시 계산해요 (봉 · 설정 · 받은 자료가 바뀌면 바로) */
  const key = [v.market, v.sym, v.tf, c.length, c[0].time, c[c.length - 1].time, LC.IND.histVer(v.sym), JSON.stringify(p)].join('|'), m = L.find(x => x.key === key);
  if(m && now - m.t < Math.min(3000, Math.max(900, m.ms * 25))) return m.r;
  const a = performance.now(), r = core(w ? B.rows.concat(c) : c, p, v, w, B.none ? 0 : Math.max(0, Math.min(HIDE - w, c.length >> 1)), B.wait ? 'wait' : B.bad ? 'bad' : 'ok');
  KEEP.set(v, [{ key, t: now, ms: performance.now() - a, r }, ...L.filter(x => x.key !== key && now - x.t < 3000)].slice(0, 3)); return r;
}
LC.IND.UNI3_ = { nmK, isWeak, lateV, qWarn, core, bwRun, wy, bstruct, bzone, htfPack, pFail, zzStep, zzNew };   /* 시험용 */

const P = { simple:1, useTD:1, ctx:0, needBox:1, wkSkip:1, useCh:1, useIct:1, useSos:1, r1:1.5, r2:3, r3:5, maxRisk:0, skipOpp:1, tdBear:1, sGate:1, showVd:1, showHBox:1,
  equity:1000, riskT:0.25, riskTA:2, riskB:0.5, riskN:0.1, minUsd:0, fee:0.11, btcLen:100, maLen:50, wkLen:20,
  useT:1, entN:20, exN:10, atrK:2, maxW:12, useReg:1, relMax:10, tp1R:5, tp1P:33, be1:1, tp2R:10, showBrk:1,
  useL:1, useS:1, onlyVal:1, boxLen:48, minH:1, maxHL:15, maxHS:8, devR:0.5, reclaimN:3, failN:12, stopAtr:0.25, lTrail:1, lTrlK:8, rrL:2, rrS:3, holdMult:3, useMaL:1, skipWkL:1, skipWkS:1, bearS:0,
  useEW:1, ewAOnly:1, ewFull:1, useEW3:1, useEWs:1, ewMult:3, ewMaxB:240, useBW:1, bwFilt:1, useMG:1, mgAOnly:1, useEF:1,
  showPd:1, showSw:1, showTbl:1, showStat:0, showZone:1, showLoc:1,
  showPoi:1, showMid:0, showIct:1, bsShow:1, showBz:1, showE101:1, showWy:1, showRef:1, useAl:1, alMove:1, alStrong:0, mornOn:1, mornH:8 };
const LB = { simple:'간단 보기: 타점 라벨 · 손절·익절 선 · 짧은 상황판만', useTD:'TD 탑다운 타점 사용 (보통 타점: 흐린 작은 라벨)', ctx:'큰 프레임 봉', needBox:'큰 프레임이 와이코프 박스 안일 때만 받기', wkSkip:'주말(UTC 토·일)에 마감한 방아쇠는 건너뛰기', useCh:'방아쇠: 구조 전환 CHoCH', useIct:'방아쇠: ICT 스윕 뒤 CHoCH', useSos:'방아쇠: 와이코프 SOS · SOW',
  r1:'익절1 (R 배수, 1/3 정리 뒤 손절을 진입가로)', r2:'익절2 (R 배수, 1/3 정리 뒤 손절을 익절1 가격으로)', r3:'익절3 (R 배수, 나머지 전부)', maxRisk:'손절 폭이 이 값(%)을 넘는 진입은 건너뛰기 (0 = 끄기)', sGate:'S 박스 숏: 큰 프레임 판정이 숏일 때만 받기', tdBear:'TD: BTC 하락장(50일선 · 200일선 모두 아래)에서는 쉬기',
  showVd:'큰 프레임 판정을 배경색으로 (초록 = 롱 방아쇠만, 빨강 = 숏 방아쇠만)', showHBox:'큰 프레임 박스와 큰 프레임 EMA101 보기',
  equity:'내 계좌 크기 (USDT)', riskT:'T 추세돌파: 한 번에 잃어도 되는 금액 (계좌의 %)', riskTA:'T A급(손절 폭 8% 미만)은 위험을 몇 배로 (1 = 끄기)', minUsd:'거래소 최소 주문 금액 (USDT, 0 = 자동: BTC 50 · ETH 20 · 나머지 5)', riskB:'강한 타점 EW·BW·MG: 한 번에 잃어도 되는 금액 (계좌의 %)', riskN:'보통 타점 TD·L·S·EF: 한 번에 잃어도 되는 금액 (계좌의 %)', skipOpp:'반대 방향 포지션이 열려 있으면 TD · BW 새 진입 건너뛰기', fee:'왕복 수수료 + 슬리피지 (%)', btcLen:'BTC 일봉 평균선', maLen:'이 코인 일봉 평균선', wkLen:'주봉 평균선 (참고)',
  useT:'T 타점 사용', entN:'돌파 기준 (일봉 개수)', exN:'청산 기준 (일봉 개수)', atrK:'손절 거리 (일봉 ATR 배수)', maxW:'손절 폭이 이 값(%) 이상이면 건너뛰기 (8 = A급만, 0 = 모든 신호)', useReg:'BTC 하락장에는 새 진입 쉬기',
  relMax:'과열 필터: 30일 수익률이 BTC보다 이 값(%p) 이상 앞서면 건너뛰기 (0 = 끄기)', tp1R:'1차 익절 위치 (손절 폭의 몇 배)', tp1P:'1차 익절 때 파는 비율 (%)', be1:'1차 익절 후 손절을 본절(진입가)로 이동', tp2R:'2차 목표 참고선 (손절 폭의 몇 배)', showBrk:'돌파선·청산선 보기',
  useL:'L 타점 사용 (롱, 보통 타점)', useS:'S 타점 사용 (숏, 보통 타점)', onlyVal:'검증된 봉에서만 표시 (TD = 1시간봉·4시간봉, L·EW·BW = 4시간봉, S·EF = 1시간봉, MG = 15분봉)', boxLen:'박스 길이 (봉)', minH:'박스 최소 높이 %', maxHL:'L 박스 최대 높이 %', maxHS:'S 박스 최대 높이 %',
  devR:'최대 스윕 깊이 (박스 높이 배수)', reclaimN:'박스 복귀 허용 봉 수', failN:'복귀 실패 확인 봉 수', stopAtr:'손절 여유 (ATR 배수)', lTrail:'L 익절: 2R에서 1/3 정리 뒤 나머지는 추적 손절 (끄면 아래 목표에서 전부 익절)', lTrlK:'L 추적 손절 거리 (ATR 배수)', rrL:'L 목표 (R 배수, 추적 손절을 껐을 때)', rrS:'S 목표 (R 배수)', holdMult:'S 최대 보유 = 박스 길이 × N (0 = 무제한, L은 추적 손절을 껐을 때만)',
  useMaL:'L: 종가가 4시간 EMA200 위일 때만', skipWkL:'L: 주말(UTC 토·일) 진입 건너뛰기', skipWkS:'S: 주말(UTC 토·일) 진입 건너뛰기', bearS:'S: BTC가 100일선 아래일 때만 (재 보니 효과 없음)',
  useEW:'EW 엘리엇 ①② 롱 사용', ewAOnly:'EW 롱은 A급만 (알트가 BTC보다 4% 넘게 뒤처진 구간)', ewFull:'EW 롱 A급: 손절을 그대로 두고 익절3까지 보유 (최대 200봉, 끄면 1/3씩)', useEW3:'EW 엘리엇 ③ 숏 사용 (하락장, BTC가 30일 신저가로 마감한 다음 날만)', useEWs:'EW 엘리엇 ④⑦ 숏 사용 (조정장)', ewMult:'EW 지그재그 ATR 배수', ewMaxB:'EW 최대 보유 봉 수 (4시간봉 240개 = 40일, 0 = 기한 없음)', useBW:'BW 파동 스윙 A 사용', bwFilt:'BW: 30일 방향과 같은 쪽만 + 주말 건너뛰기',
  useMG:'MG 투매 반등 사용', mgAOnly:'MG A급만 (몸통 ≥ ATR, 급락 구간 2시간 이상 지남)', useEF:'EF 되돌림 실패 사용 (알트, 보통 타점)',
  showPd:'전일 고·저 선 보기 (분봉·시간봉)', showSw:'전일 고·저 스윕 점 보기', showTbl:'상황판 전부 보기 (끄면 맨 위 네 줄만)', showStat:'이 차트의 타점별 성적 보기 (판정 · 자리 등급별)', showZone:'손절·익절 구역 색칠', showLoc:'타점 라벨에 자리 등급 표시 (◎ 좋음, ⚠ 주의)',
  showPoi:'ICT 큰 프레임 지지·저항 구역 (FVG+OB) 보기', showMid:'ICT 상위 레인지 중간선 보기 (위 = 프리미엄, 아래 = 디스카운트)', showIct:'ICT 스윕 뒤 CHoCH 표시', bsShow:'스윙 구조 표시', showBz:'눌림 상자 보기 (피보 0.382~0.618과 0.707 무효선)', showE101:'101 EMA 보기',
  showWy:'와이코프 박스와 Spring · UTAD · SOS · SOW 표시', showRef:'상황판에 분석 줄(ICT · 구조 · 와이코프 · 자리) 보기', useAl:'진입 · 종료 알림 (⋯ 메뉴에서 알림을 켜 두세요)', alMove:'분할 익절 · 손절 이동 · 대기 주문도 알림 보내기', alStrong:'강한 타점(추세돌파 · 엘리엇 · 투매반등 A · 파동) 알림만 받기', mornOn:'아침 점검 알림: 밤사이 신호 중 아직 들어가도 되는 것과 새 대기 주문을 한 번에', mornH:'아침 점검 시각 (한국 시간, 시)' };
const BOOL = ['simple', 'useTD', 'needBox', 'wkSkip', 'useCh', 'useIct', 'useSos', 'sGate', 'showVd', 'showHBox', 'useT', 'useReg', 'be1', 'showBrk', 'useL', 'useS', 'onlyVal', 'useMaL', 'skipWkL', 'skipWkS', 'bearS', 'useEW', 'ewAOnly', 'useEWs', 'useBW', 'bwFilt', 'useMG', 'mgAOnly', 'useEF',
  'showPd', 'showSw', 'showTbl', 'showStat', 'showZone', 'showLoc', 'showPoi', 'showMid', 'showIct', 'showBz', 'showE101', 'showWy', 'showRef', 'useAl', 'skipOpp', 'lTrail', 'alMove', 'alStrong', 'tdBear', 'ewFull', 'useEW3', 'mornOn'];
DEFS.UNI3 = { label:'통합 타점 v4.3 (탑다운)', overlay:true, params: P, labels: LB, colors:['rgba(0,0,0,0)'], series:[{ key:'x', type:'line', name:'' }], fill: SH, title:() => '통합 타점 v4.3', calc: uni,
  alert: r => r && r._ev ? r._ev : null, minAll: 0,
  ui:{ bool: BOOL, sel:{ ctx:[[0, '자동 (4시간봉 미만 → 4시간봉, 일봉 미만 → 일봉, 그 이상 → 주봉)'], [1, '4시간봉'], [2, '일봉'], [3, '주봉']], bsShow:[[0, '끄기'], [1, 'CHoCH만'], [2, 'BOS + CHoCH']] }, groups:[
    ['★ 간단 보기', ['simple'], '켜면 ICT 구역, 스윙 구조 · 눌림 상자, 와이코프 박스, 전일 고·저, 큰 프레임 박스 · 배경색, T 돌파선, 건너뛴 신호 표시와 상황판 참고 줄을 숨겨요. 타점과 손절 · 익절 계산은 그대로예요. 끄면 아래 설정대로 전부 보여요.'],
    ['⓪ 탑다운 타점 TD (큰 프레임 분석 → 하위 프레임 진입)', ['useTD', 'ctx', 'needBox', 'wkSkip', 'useCh', 'useIct', 'useSos', 'r1', 'r2', 'r3', 'maxRisk', 'skipOpp', 'tdBear', 'sGate', 'showVd', 'showHBox'], '큰 프레임 판정(방향 + 박스 + 평일)이 선 방향으로, 차트 봉에서 구조가 바뀌는 봉의 종가에 진입해요. 반대 방향 타점이 열려 있으면 새로 들어가지 않아요 (그때 들어간 4시간봉 TD는 평균 −0.30R). 34개 코인 2020~2026, 수수료 후: 1시간봉 5,953건 +0.12R, 4시간봉 1,623건 +0.18R. 규칙을 만들 때 안 쓴 57개 코인에서는 +0.09R · +0.07R이었어요. 큰 프레임 조건 없이 방아쇠만 쓰면 −0.00R이었어요. 15분봉 차트는 수수료 후 0 이하였어요. BTC 하락장(50일선과 200일선 모두 아래)의 TD는 1시간봉 76개 코인 3,933건 −0.01R로 남는 것이 없어서 새로 들어가지 않아요 (이미 들어간 것은 끝까지 관리해요).'],
    ['① 돈 관리 · ② 장기 흐름', ['equity', 'riskT', 'riskTA', 'riskB', 'riskN', 'minUsd', 'fee', 'btcLen', 'maLen', 'wkLen'], '라벨의 수량 · 손실 금액과 성적의 수수료에 써요. 보통 타점은 거래당 기대값이 강한 타점의 1/4 안팎인데 횟수가 6배라, 원본은 강한 타점의 1/5만 걸라고 해요. 추세돌파는 손절 폭이 8% 미만인 A급(76개 코인 118건 +3.00R, B급 597건 +0.35R)에 위험을 두 배로 걸어요. 수량이 거래소 최소 주문보다 작으면 라벨과 알림에 ⚠와 함께 계좌가 얼마부터 되는지 적어요. BTC는 바이낸스 무기한 일봉을 따로 받아요.'],
    ['③ 타점 T: 일봉 추세돌파 롱', ['useT', 'entN', 'exN', 'atrK', 'maxW', 'useReg', 'relMax', 'tp1R', 'tp1P', 'be1', 'tp2R', 'showBrk'], '어제 일봉 종가가 20일 고점 위로 마감하면 오늘 첫 봉 시가에 진입. 34개 코인 480건 +1.27R, 안 쓴 57개 코인 400건 +0.56R. 라벨의 ✓ = 큰 프레임 판정이 맞음(30일 상승 + 일봉 EMA101 위 + 평일 진입).'],
    ['④ 타점 L·S: 박스 스윕 실패', ['useL', 'useS', 'onlyVal', 'boxLen', 'minH', 'maxHL', 'maxHS', 'devR', 'reclaimN', 'failN', 'stopAtr', 'lTrail', 'lTrlK', 'rrL', 'rrS', 'holdMult', 'useMaL', 'skipWkL', 'skipWkS', 'bearS'], 'L은 2R에서 1/3을 정리하고 나머지는 손절이 최고 종가 − ATR × 8로 따라가요(최대 360봉). 4시간봉 34개 코인 658건 +1.00R, 안 쓴 57개 코인 505건 +0.26R. S는 큰 프레임 판정이 숏일 때만 받으면 1시간봉 1,737건 +0.23R, 안 쓴 코인 +0.17R. "검증된 봉에서만"을 끄면 모든 봉에서 나와요.'],
    ['⑤ 패턴 타점 EW · BW · MG · EF', ['useEW', 'ewAOnly', 'ewFull', 'useEWs', 'useEW3', 'ewMult', 'ewMaxB', 'useBW', 'bwFilt', 'useMG', 'mgAOnly', 'useEF'], '34개 코인 / 안 쓴 57개 코인 (2020~2026, 수수료 후): EW ① +1.93R / +1.69R · ② +2.08R / +1.42R · ④ +0.84R / +0.46R · ⑦ +1.04R / +0.56R · BW +0.32R / +0.28R · MG A급 +0.91R / +1.22R · EF +0.21R / +0.12R. 숫자는 원본에 적힌 값이에요. EW는 손절에도 마지막 익절에도 닿지 않은 채 최대 보유 봉 수가 지나면 그 봉 종가에 정리해요. 180~360봉은 성적이 비슷했고 120봉 아래로 줄이면 나빠졌어요. 롱 A급은 1/3씩 팔지 않고 손절을 그대로 둔 채 익절3까지 들고 가요 (76개 코인 219건 +2.08R에서 +3.07R, 최대 낙폭은 같음. 이익이 났다가 손절로 끝나는 거래는 늘어요). ③은 BTC가 하락장이고 전일 종가가 30일 중 가장 낮은 날에만 나오는 숏이에요 (76개 코인 158건 +0.98R, 승률 75%. 7년 동안 25주에만 몰려 나왔어요).'],
    ['⑥ 화면 · 상황판', ['showTbl', 'showStat', 'showZone', 'showLoc', 'showPd', 'showSw', 'useAl', 'alMove', 'alStrong', 'mornOn', 'mornH'], '상황판은 지금 들고 있는 포지션을 한 줄에 하나씩 먼저 보여 줘요. 맨 위부터 탑다운 읽는 순서(지금 할 일 → 방향 → 자리 → 방아쇠)예요. 성적은 이 사이트에서 불러온 봉으로 직접 계산한 값이에요. 실전 기록은 규칙이 정해진 2026년 12월 23일 뒤에 들어간 신호만 세요. "지금 들어가도 됨"은 신호가 난 지 12시간(엘리엇①②③은 24시간) 안이고 1차 익절 전이며 손절 쪽으로 0.5R 넘게 오지 않았을 때예요 (1시간봉 · 4시간봉).'],
    ['⑦ 분석 표시: ICT · 구조 · 와이코프', ['showPoi', 'showMid', 'showIct', 'bsShow', 'showBz', 'showE101', 'showWy', 'showRef'], '자리 등급 = 같은 편 큰 프레임 구역 안(+1) − 반대편 구역 근처(1) + 돌파형 타점이면 Spring/UTAD 최근 24봉(+1). 필터가 아니라 표시예요.']] } };
/* 12-20판으로 저장된 설정: 새 기본값(간단 보기 · TD · L · S · EF 켜짐)으로 한 번 맞춰요 */
DEFS.UNI3.fixParams = (P, saved) => { if(!('simple' in saved)){ P.simple = 1; P.useTD = 1; P.useL = 1; P.useS = 1; P.useEF = 1 }
  if(!('riskN' in saved)){ P.riskB = 0.5; P.riskN = 0.1 } };   /* v4.1: 타점 세기에 따라 위험을 나눠요 (강한 0.5% · 보통 0.1%) */
DEFS.UNI3.cat = '내 지표'; DEFS.UNI3.desc = '탑다운 통합 타점: 큰 프레임 방향(30일 · EMA101 · 장세)과 자리(와이코프 박스) → 차트 봉 방아쇠(CHoCH · 스윕 뒤 CHoCH · SOS/SOW)로 TD 타점, 여기에 추세돌파(T) · 스윕 롱/숏(L · S) · 엘리엇(EW) · 파동(BW) · 투매반등(MG) · 되돌림(EF)과 ICT 구역 · 구조 · 와이코프 분석, 상황판 한 장';
LC.IND.META.UNI3 = [DEFS.UNI3.cat, DEFS.UNI3.desc];
Object.assign(LC.IND.GUIDE, {
  UNI3:{ tf:'타점마다 검증된 봉이 달라요: TD = 1시간봉 · 4시간봉, T = 일봉 이하 아무 차트, L · EW · BW = 4시간봉, S · EF = 1시간봉, MG = 15분봉. 1시간봉 차트면 큰 프레임은 4시간봉, 4시간봉 차트면 일봉이에요.',
    col:[[LG, '초록 배경 = 큰 프레임 롱 (롱 방아쇠만 받음)'], [SG, '빨강 배경 = 큰 프레임 숏 (숏 방아쇠만 받음)'], [OR, '주황 띠 = 큰 프레임 와이코프 박스 (자리)'], [WH, '흰 계단선 = 큰 프레임 EMA101'], [AQ, '하늘색 = 다음 익절선 · 상승 CHoCH · 롱 눌림 상자'], ['#ff1744', '빨간 선 = 손절선 (익절하면 따라 올라가요)'], [LI, '연두 = T 돌파선 · Spring · EW 롱 대기선'], [SG, '빨간 점선 = EW 숏 대기선']],
    sig:'읽는 순서: ① 큰 프레임 방향(30일 방향 + 큰 프레임 EMA101 + 일봉 장세가 같은 쪽) → ② 큰 프레임 자리(와이코프 박스 안) → ③ 차트 봉 방아쇠(구조 CHoCH · ICT 스윕 뒤 CHoCH · 와이코프 SOS/SOW 봉 종가 진입) → ④ 손절 = 구조 끝 바깥 ATR×0.25 (최소 ATR×0.5), 익절 1.5R · 3R · 5R에서 1/3씩, 1차 뒤 본절. 원본 백테스트(바이낸스 USDT 선물 34개 코인, 2020-01~2026-11, 왕복 0.11% 차감): 탑다운 1시간봉 +0.12R(5,953건) · 4시간봉 +0.18R(1,623건), 추세돌파 +1.27R(480건) · 엘리엇 +1.26R(311건) · 파동 +0.32R(818건) · 스윕 롱 +1.00R(658건). 규칙을 만들 때 안 쓴 57개 코인에서는 탑다운 +0.09R · +0.07R, 추세돌파 +0.56R · 엘리엇 +0.79R · 파동 +0.28R · 스윕 롱 +0.26R로 더 낮았어요. 엘리엇은 4시간봉 240개(40일)가 지나도록 손절에도 마지막 익절에도 닿지 않으면 그 봉 종가에 정리해요. 롱 A급(①②)은 나눠 팔지 않고 손절을 그대로 둔 채 익절3까지 최대 200봉 들고 가고, ③은 BTC가 하락장에서 30일 신저가로 마감한 다음 날에만 나오는 숏이에요. BTC 하락장에서는 탑다운이 새로 들어가지 않아요. 반대 방향 타점이 열려 있으면 탑다운과 파동은 새로 들어가지 않아요. 한 번에 거는 위험은 강한 타점 0.5%, 추세돌파 0.25%(손절 폭 8% 미만인 A급은 두 배), 보통 타점 0.1%가 기본이에요. 강한 타점은 진한 큰 라벨, 보통 타점(TD · L · S · EF · MG-B)은 흐린 작은 라벨로 그려요. 간단 보기(기본 켜짐)는 분석 표시를 숨기고 타점 · 손절 · 익절과 짧은 상황판만 남겨요. 평균이 작고 같은 자료에서 고른 규칙이라 실제 성과는 더 낮을 수 있다고 적혀 있어요. 라벨에 마우스를 올리면 진입 · 손절 · 익절 · 수량 · 자리 · 판정 설명이 떠요. 과거 수치이며 투자 조언이 아니에요.',
    by:'업로드한 파인 스크립트 "통합 타점 v4.3"을 옮긴 것. 원본의 미결제약정 · VWAP · ADX · 밴드 폭 · 세션 참고 줄과 52개 꼬리표 검증 표는 빼고, 검증 표는 이 차트에서 끝난 거래의 타점별 성적(판정 맞음/아님 · 자리 등급별)으로 대신했어요. 진입은 마감된 봉에서만 잡아요 (T의 시가 진입은 그대로). 차트 첫 봉 앞의 봉 1,000개를 미리 받아 같이 계산해서, 과거 봉을 더 불러와도 이미 보이던 타점은 바뀌지 않아요. EW는 같은 규칙의 포지션이 남아 있으면 새 자리에 들어가지 않고, 언제 잡았고 기한이 언제인지 상태 카드에 적혀요. 추세돌파의 진입과 추세 끝 청산, 엘리엇 대기 주문, 아침 점검은 새 봉이 열리자마자 알려요 (나머지 알림은 봉이 마감될 때).' } });
if(LC.indPick){ LC.indPick.PRESETS.push({ name:'내 지표 · 통합 타점', desc:'1시간봉이나 4시간봉에 켜세요. 큰 프레임 방향 · 자리 → 하위 봉 방아쇠, 타점 8종과 상황판.', builtin:true, inds:[{ key:'UNI3' }] });
  const TG = LC.indPick.TAGS; ['내 지표', '타점', '탑다운', 'ICT', '와이코프', '엘리엇', '추세', '통합'].forEach(k => { TG[k] = [...(TG[k] || []), 'UNI3'] }) }
})();
