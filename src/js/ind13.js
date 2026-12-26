/* 내 지표: 통합 타점 v5.2 (UNI3). 업로드된 파인 스크립트 "통합 타점 v5.2 (힘이 확인된 신호만)"을 규칙 그대로 옮긴 것.
   4시간봉에서 찾는 신호: 추세돌파 롱(T) · 엘리엇 ①② 롱과 ③ 숏(EW) · 파동 롱과 숏(BW), 그리고 기본으로 꺼 둔 엘리엇 ④⑦ 숏. 1시간봉에서 찾는 신호: 투매 반등 롱(MG).
   어느 차트(1분봉 ~ 4시간봉)에서 봐도 신호가 같아요: 늘 4시간봉(투매 반등은 1시간봉)으로 계산하고, 그 봉이 마감되는 차트 봉에 그려요. 투매 반등은 1시간봉 이하 차트에서만 나와요.
   v4.3에 있던 탑다운(TD) · 스윕 롱/숏(L · S) · 되돌림(EF) · 추세돌파 B급은 원본이 뺐고(같은 장세에서 아무 때나 들어간 것보다 낫지 않아서), 파동의 "두 번 잃으면 쉬기"도 없어졌어요.
   v5.2에서 신호가 나오는 자리는 그대로고, 거는 금액이 달라졌어요: 투매 반등은 급락의 깊이(큰 코인 10개의 7일 등락 가운데값)로 0.75%나 0.25%, 파동은 0.5%에서 0.4%로. 그리고 신호가 아닌 "되돌림 구간"을 참고로 그려요.

   계산은 다섯 조각이고, 스캐너(js/uscan.js) · 성적표(tools/rules.js) · 시험이 같은 것을 써요. 서버(worker/wuho-api.js)에는 파동 규칙만 따로 옮겨 적었어요 (시험이 같은지 봐요).
     scan4   4시간봉마다: 추세돌파 재료(일봉 값) · 엘리엇 대기 주문 · 파동 자리
     dayInfo 날마다: BTC 일봉으로 정하는 장세와 알트 상태. 모두 전날 마감 기준이라 지난 표시가 바뀌지 않아요
     run4    그 둘로 진입 · 익절 · 손절 이동 · 종료 · 대기 주문을 4시간봉마다 차례로
     crashOf · depthOf · flush  1시간봉으로 투매 반등
     zones   4시간봉마다 되돌림 구간 (참고 표시. 신호와 성적에는 안 들어가요)
   원본과 다른 점: ① 추세돌파는 원본이 그날 마지막 봉의 마감에 미리 알리고 새 날의 첫 봉이 끝나면 진입으로 적어요. 같은 값이라 여기서는 새 날이 열리자마자 그 시가로 적어요
     ② 진행 중인 봉에서 이미 정해진 일(주문 체결, 손절 · 익절에 닿음)은 바로 보여 주고, 알림은 봉이 마감되면 보내요
     ③ 수량이 거래소 최소 주문보다 작으면 알려 줘요 */
(() => {
const { DEFS, sma, rsiCalc } = LC.IND;
const H4 = 14400, H1 = 3600, DAY = 86400, WARM = 1000, WARM1 = 600, HIDE = 500, TICK = 1e-9;   /* WARM · WARM1 = 차트 첫 봉 앞에 더 받는 4시간봉 · 1시간봉 수, HIDE = 자리를 잡을 때까지 표시를 숨기는 4시간봉 수, TICK = 0으로 나누지 않게 하는 가장 작은 거리 */
const GY = '#787b86', CL = '#089981', CS = '#f23645', LG = '#26a69a', SG = '#ef5350', AQ = '#00bcd4', YL = '#f2c94c', OR = '#ff9800', BL = '#42a5f5', WH = '#e9ecf2';
const SH = { kind:'shapes', key:'_sh', color: CL, color2: CS, name:'롱 색 / 숏 색' };
const SEC = { '1m':60, '3m':180, '5m':300, '15m':900, '30m':1800, '1h':3600, '2h':7200, '4h':14400, '6h':21600, '8h':28800, '12h':43200, '1d':86400, '3d':259200, '1w':604800 };
const fin = x => x != null && isFinite(x), dayOf = t => Math.floor(t / DAY), nan = a => a.map(x => x == null ? NaN : x);   /* 계산 안에서는 원본의 na를 NaN으로 (무엇과 견줘도 거짓이라 원본과 같아요) */
const nf = (x, d) => { if(!fin(x)) return '-'; const s = String(+(+x).toFixed(d)); return s === '-0' ? '0' : s };
const sgn = (x, d) => { const s = nf(Math.abs(x), d); return s === '-' || s === '0' ? s : (x > 0 ? '+' : '−') + s }, fR = x => sgn(x, 2) + 'R', pct = x => sgn(x, 1) + '%', toP = (goal, now) => pct((goal / now - 1) * 100);
const clock = t => new Date((t + 32400) * 1000).toISOString().slice(11, 16), md = t => { const d = new Date((t + 32400) * 1000); return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일` };   /* 한국 시간 */
/* 타점 이름 (라벨 · 알림 · 상황판 · 스캐너가 같이 써요). 뒤의 다섯은 v4.3에만 있던 타점: 예전 신호 기록을 읽을 때만 써요 */
const nmK = k => ({ T:'추세돌파', BW:'파동', MG:'투매 반등', L:'스윕 롱', S:'스윕 숏', TD:'탑다운', EF:'되돌림', 'MG-A':'투매반등', 'MG-B':'투매반등 B' })[k] || (k.startsWith('EW') ? '엘리엇' + k.slice(2) : k);
const dN = d => d > 0 ? ' 롱' : ' 숏', isEw = k => /^EW/.test(k), tfOf = k => k === 'MG' ? '1h' : '4h', secOf = k => SEC[tfOf(k)];   /* 투매 반등만 1시간봉 신호예요 */
/* 엘리엇 규칙 번호 · 이름 · 대기 주문이 살아 있는 봉 수 · 주문 종류 (①③ = 넘어서면 들어가는 역지정가, 나머지는 되돌림을 기다리는 지정가) · 보유 기한 */
const EK = [1, 2, 3, 4, 7], ewNm = k => 'EW' + '①②③④__⑦'[k - 1], ewStop = k => k === 1 || k === 3, ewLife = k => ewStop(k) ? 150 : 100, ewKind = k => ewStop(k) ? '역지정가' : '지정가', ewMax = k => k <= 3 ? 200 : 240;
const FWD = Date.UTC(2026, 11, 24, 15) / 1000;   /* 실전 기록 시작: 한국 시간 2026-12-25 0시. 규칙이 정해진 뒤에 나온 신호만 따로 세요 */
/* 한 번에 잃을 금액 (USDT): 계좌 × 위험 배수 × 타점마다의 몫 (엘리엇 ①② 0.75%, 추세돌파 · 엘리엇 ③ 0.5%, 파동 0.4%, 엘리엇 ④⑦ 0.25%). 투매 반등은 신호마다 달라서 ru로 받아요 (깊은 급락 0.75%, 얕은 급락 0.25%) */
const share = k => k === 'EW①' || k === 'EW②' ? .75 : k === 'BW' ? .4 : k === 'EW④' || k === 'EW⑦' || k === 'MG' ? .25 : .5, usdOf = (p, k, ru) => +p.equity * +p.riskX / 100 * (ru || share(k)), DEEP = -.15, ruOf = dep => dep <= DEEP ? .75 : .25;
/* 수량이 거래소 최소 주문보다 작으면 주문이 거절돼서, 계좌가 얼마부터 되는지 알려요 (자동 = 바이낸스 USDT 선물 기준 BTC 50 · ETH 20 · 나머지 5 USDT, 현물은 5) */
const qWarn = (p, sym, mk, q, x) => { const m = +p.minUsd > 0 ? +p.minUsd : mk === 'spot' ? 5 : /^BTCUS/.test(sym) ? 50 : /^ETHUS/.test(sym) ? 20 : 5, need = m / x; return !(q > 0) || q >= need ? '' : ` ⚠ 최소 주문(약 ${nf(need, 6)}개)보다 작음: 계좌 ${Math.ceil(+p.equity * need / q)} USDT부터 가능` };

/* ── 계산에 쓰는 작은 도구 ── */
const trR = B => B.map((b, i) => i === 0 ? b.high - b.low : Math.max(b.high - b.low, Math.abs(b.high - B[i - 1].close), Math.abs(b.low - B[i - 1].close)));
const rmaA = (a, p) => { const o = new Array(a.length).fill(null); let r = null, s = 0; for(let i = 0; i < a.length; i++){ if(r == null){ s += a[i]; if(i === p - 1){ r = s / p; o[i] = r } } else { r = (r * (p - 1) + a[i]) / p; o[i] = r } } return o };
/* 최근 n개 가운데 가장 큰 값(s = 1) · 가장 작은 값(s = -1). n개가 안 되면 NaN */
const winA = (a, n, s) => { const o = new Array(a.length).fill(NaN), q = []; for(let i = 0, h = 0; i < a.length; i++){ while(q.length > h && (a[q[q.length - 1]] - a[i]) * s <= 0) q.pop(); q.push(i); if(q[h] <= i - n) h++; if(i >= n - 1) o[i] = a[q[h]] } return o };
/* 좌우 L봉의 고점 · 저점. 왼쪽에는 같은 값이 있어도 되고 오른쪽에는 안 돼요 (원본의 ta.pivothigh/pivotlow와 같게) */
const pivH = (B, i, L) => { const m = i - L; if(m - L < 0) return NaN; const x = B[m].high; for(let k = m - L; k <= i; k++) if(k < m ? B[k].high > x : k > m && B[k].high >= x) return NaN; return x };
const pivL = (B, i, L) => { const m = i - L; if(m - L < 0) return NaN; const x = B[m].low; for(let k = m - L; k <= i; k++) if(k < m ? B[k].low < x : k > m && B[k].low <= x) return NaN; return x };
/* 시각 t를 넘지 않는 마지막 봉 번호 (없으면 -1) */
const lastLE = (B, t) => { let a = 0, b = B.length - 1, r = -1; while(a <= b){ const m = (a + b) >> 1; if(B[m].time <= t){ r = m; a = m + 1 } else b = m - 1 } return r };

/* ── 4시간봉마다 ── end = 마감된 마지막 봉. 그 뒤의 진행 중인 봉은 새 날인지와, 걸려 있던 주문에 닿았는지만 봐요.
   결과(봉마다): nd 새 날(UTC)의 첫 봉 · ld 그날의 마지막 봉 · wk 봉이 끝나는 때가 주말 · atr · D 일봉 재료(어제까지: cl 종가, hiP · loP 그제까지 20일 고가 · 10일 저가, hiN · loN 어제까지, atr 20일 평균 변동폭, r30 30일 수익률)
     f 이 봉에서 가격이 닿은 엘리엇 주문 · q 이 봉이 끝난 뒤에도 남은 주문 (번호 → { e 진입, x 취소 가격, s 손절, t1 ~ t3 익절 }) · c7 · c7N 이 봉 시가 · 종가까지 7일 등락 · bw 파동 방향(없으면 0) · bk 파동 구조 손절까지 거리 */
function scan4(B, end, tick = TICK){
  const N = B.length, tr = trR(B), aS = nan(sma(tr, 14)), aV = nan(rmaA(tr, 14)), lo301 = winA(B.map(b => b.low), 301, -1), hi301 = winA(B.map(b => b.high), 301, 1), out = new Array(N);
  const dH = [], dL = [], dC = [], dT = [], max = (a, i, j) => { let m = a[i]; while(++i < j) m = Math.max(m, a[i]); return m }, min = (a, i, j) => { let m = a[i]; while(++i < j) m = Math.min(m, a[i]); return m }, sum = (a, i, j) => { let m = 0; for(; i < j; i++) m += a[i]; return m };
  let cH = NaN, cL = NaN, cC = NaN, D = { cl: NaN, hiP: NaN, loP: NaN, hiN: NaN, loN: NaN, atr: NaN, r30: NaN };
  let z = 0, ep = NaN, eLo = NaN, eHi = NaN, pA = NaN, pB = NaN, pC = NaN, lowCtx = false; const pv = [], O = {}; EK.forEach(k => { O[k] = null });
  const wP = [], wT = [], wAdd = (t, p, md) => { const n = wP.length; let ev = 0; if(!n){ wP.push(p); wT.push(t); ev = 2 } else if(wT[n - 1] === t){ if(t === 1 ? p > wP[n - 1] : p < wP[n - 1]){ wP[n - 1] = p; ev = 1 } } else if(Math.abs(p - wP[n - 1]) >= md){ wP.push(p); wT.push(t); ev = 2 } if(wP.length > 10){ wP.shift(); wT.shift() } return ev };
  for(let i = 0; i < N; i++){ const b = B[i], te = b.time + H4, nd = i > 0 && dayOf(b.time) !== dayOf(B[i - 1].time), dw = new Date(te * 1000).getUTCDay(), at = aS[i], av = aV[i];
    /* 일봉 재료를 4시간봉에서 직접 모아요 */
    if(nd){ const n0 = dC.length, pc = dC[n0 - 1]; dT.push(n0 ? Math.max(cH, pc) - Math.min(cL, pc) : cH - cL); dH.push(cH); dL.push(cL); dC.push(cC); if(dC.length > 40){ dH.shift(); dL.shift(); dC.shift(); dT.shift() }
      const n = dC.length; D = { cl: cC, loN: n >= 10 ? min(dL, n - 10, n) : NaN, loP: n >= 11 ? min(dL, n - 11, n - 1) : NaN, hiN: n >= 20 ? max(dH, n - 20, n) : NaN, hiP: n >= 21 ? max(dH, n - 21, n - 1) : NaN, atr: n >= 20 ? sum(dT, n - 20, n) / 20 : NaN, r30: n >= 31 ? dC[n - 1] / dC[n - 31] - 1 : NaN };
      cH = b.high; cL = b.low } else { cH = i ? Math.max(cH, b.high) : b.high; cL = i ? Math.min(cL, b.low) : b.low } cC = b.close;
    /* 걸려 있던 주문: 취소 가격에 먼저 닿았거나 오래됐으면 없애고, 아니면 닿았는지 */
    const f = {}; EK.forEach(k => { const o = O[k]; if(!o) return; const old = i - o.bar > ewLife(k), dead = old || (k === 1 ? b.low <= o.x : k === 2 ? b.high > o.x : k === 3 ? b.high >= o.x : b.low < o.x), hit = k === 1 ? b.high > o.e : k === 2 ? b.low <= o.e : k === 3 ? b.low < o.e : b.high >= o.e; if(dead) O[k] = null; else if(hit){ f[k] = o; O[k] = null } });
    let bw = 0, bk = NaN;
    if(i <= end){
      /* 지그재그: ATR의 3배를 되돌리면 꼭짓점 확정 */
      const th = at * 3; let nw = 0, pp = NaN, pLo = NaN, pHi = NaN, upd = false;
      if(ep !== ep){ ep = b.high; upd = true }
      else if(z >= 0){ if(b.high >= ep){ ep = b.high; upd = true } else if(ep - b.low > th){ nw = 1; pp = ep; pLo = eLo; pHi = eHi; z = -1; ep = b.low; upd = true } }
      else if(b.low <= ep){ ep = b.low; upd = true } else if(b.high - ep > th){ nw = -1; pp = ep; pLo = eLo; pHi = eHi; z = 1; ep = b.high; upd = true }
      if(upd){ eLo = lo301[i]; eHi = hi301[i] }
      if(nw){ pA = pB; pB = pC; pC = pp; pv.push(pC); if(pv.length > 6) pv.shift(); const cl = b.close, put = (k, e, x, s, t1, t2, t3) => { O[k] = { e, x, s, t1, t2, t3, bar: i } };
        if(nw < 0){ lowCtx = pC <= pLo && 1 - pC / pHi >= .3;
          if(pC > pA && pB > pA){ const g = pB - pA; if((pB - pC) / g < .5 && cl < pB) put(1, pB, pC, pC - .1 * at, pC + 1.618 * g, pC + 2 * g, pC + 2.618 * g) }   /* ① 1파 고점 돌파 */
          if(pB > pC && pB - pC >= 8 * at){ const g = pB - pC, e = pC + .618 * g; if(cl < e) put(4, e, pC, pC + .786 * g + .1 * at, pC * Math.pow(pC / pB, .618), pC * Math.pow(pC / pB, 1), pC * Math.pow(pC / pB, 1.618)); else O[4] = null }   /* ④ 큰 하락의 0.618 되돌림 */
          if(pv.length >= 4){ const o7 = pv[pv.length - 4], imp = o7 - pA, ca = pB - pA; if(imp > 0 && ca > 0 && pC > pA && pC < pB){ const rB = (pB - pC) / ca, e = pC + ca; if(rB >= .382 && rB <= .886 && ca / imp <= .618 && e > pB && e < o7 && cl < e) put(7, e, pC, e + 1.5 * at, pC, pA, Math.max(pA - .618 * ca, tick)) } } }   /* ⑦ ABC 되돌림의 끝 */
        else { if(lowCtx && pC > pB){ const g = pC - pB, e = pC - .382 * g; if(cl > e) put(2, e, pC, Math.max(e - 1.5 * at, pB - .1 * at), pC + .618 * g, pC + g, pC + 1.618 * g); else O[2] = null }   /* ② 큰 하락 뒤 첫 상승의 0.382 눌림 */
          if(pC < pA && pB < pA && cl > pB){ const g = pA - pB; put(3, pB, pC, pC + .1 * at, Math.max(pC - 1.618 * g, pC * .02), Math.max(pC - 2 * g, pC * .02), Math.max(pC - 2.618 * g, pC * .02)) } } }   /* ③ 하락 1파 저점 이탈 */
      /* 파동: 고점 · 저점(좌우 4봉)으로 ABC 조정의 끝 */
      const ph = pivH(B, i, 4), pl = pivL(B, i, 4); let ev = 0; if(ph === ph) ev = Math.max(ev, wAdd(1, ph, av)); if(pl === pl) ev = Math.max(ev, wAdd(-1, pl, av));
      if(ev > 0 && wP.length >= 4){ const n = wP.length, qC = wP[n - 1], qB = wP[n - 2], qA = wP[n - 3], qS = wP[n - 4], lt = wT[n - 1], lenA = Math.abs(qS - qA), lenC = Math.abs(qB - qC);
        if(lenA > 0){ const ret = Math.abs(qB - qA) / lenA, rat = lenC / lenA, abc = lt === -1 ? qB < qS && qC < qA : qB > qS && qC > qA;
          if(abc && rat >= .618 && rat <= 2.618 && ret >= .236 && ret <= .886){ const d = -lt, rng = Math.abs(qS - qC), sl0 = qC - d * .2 * av, rk0 = Math.abs(b.close - sl0); if((b.close - sl0) * d > 0 && (qC + d * .382 * rng - b.close) * d > 0 && rk0 > 0 && (qC + d * .5 * rng - b.close) * d / rk0 >= 1){ bw = d; bk = rk0 } } } } }
    out[i] = { nd, ld: dayOf(te) !== dayOf(b.time), wk: dw === 0 || dw === 6, atr: av, D, f, q: { ...O }, c7: i >= 42 ? b.open / B[i - 42].open - 1 : NaN, c7N: i >= 41 ? b.close / B[i - 41].open - 1 : NaN, bw, bk } }
  return out }

/* ── 날마다 ── BTC 일봉(BD)과 알트 12종의 일봉(AL)으로. 돌려주는 함수에 날 번호(1970년부터)를 넣으면 그날 하루 동안 쓰는 값이 나와요: 모두 전날 마감 기준.
   원본이 하루의 마지막 봉에서 쓰는 "오늘 종가 기준" 값은 다음 날의 값과 같아서, 그때는 다음 날 번호를 넣어요.
   cl 종가 · ma 100일선 · m50 · m200 · lo30 30일 중 가장 낮은 종가 · up 100일선 위 · low 30일 신저가로 마감 · rg 장세(0 모름 · 1 회복장 · 2 상승장 · 3 조정장 · 4 하락장) · r30 30일 수익률 · alt 알트가 BTC보다 얼마나 앞섰는지(30일) · lag 4% 넘게 뒤처짐 */
const dayInfo = (BD, AL) => { const C = BD.map(b => b.close), m50 = nan(sma(C, 50)), m100 = nan(sma(C, 100)), m200 = nan(sma(C, 200)), lo = winA(C, 30, -1), memo = new Map(), ret = (R, k) => k >= 30 ? R[k].close / R[k - 30].close : NaN;
  return d => { let x = memo.get(d); if(x) return x; const t = d * DAY - 1, k = lastLE(BD, t), at = a => k < 0 ? NaN : a[k], cl = at(C), rb = ret(BD, k); let s = 0, n = 0; (AL || []).forEach(R => { const q = R && R.length ? ret(R, lastLE(R, t)) : NaN; if(q === q){ s += q; n++ } });
    const alt = n >= 3 && rb > 0 ? s / n / rb - 1 : NaN, a50 = at(m50), a200 = at(m200), l30 = at(lo); x = { cl, ma: at(m100), m50: a50, m200: a200, lo30: l30, r30: rb - 1, alt, lag: alt < -.04, up: cl > at(m100), low: cl <= l30 * 1.0001, rg: a200 !== a200 ? 0 : cl > a50 ? cl > a200 ? 2 : 1 : cl > a200 ? 3 : 4 }; memo.set(d, x); return x } };

/* ── 진입에서 종료까지 ── 포지션 하나 q = { k 타점, d 방향, e 진입, s 지금 손절, rk 1R 폭, t1 ~ t3 익절, hold 1이면 t3에서 전부, st 지난 익절 수, real 챙긴 R, rem 남은 물량, bar 진입한 봉, mb 보유 기한(봉), t 신호 봉, at 들어간 때(초), log 손절이 바뀐 기록 [[봉, 값]], tpl 일부 익절 기록 [[봉, 닿은 익절 수, 판 비율]], out 종료 { i, R, xp … } }
   소식 하나 = { i 봉, t 봉 시각, a: in 진입 · tp 일부 익절 · mv 손절 이동 · end 종료 · ord 대기 주문 · off 대기 끝, k, d, open 진행 중인 봉에서 생긴 일, now 봉이 열리자마자 정해진 일(새 날 시가 진입 · 정리, 봉이 마감되며 바뀐 주문), … } */
const closeR = (q, x) => q.real + q.rem * (x - q.e) * q.d / q.rk;
const book = (B, sec, end, o) => { const all = [], evs = [], trades = [], tOf = i => i < B.length ? B[i].time : B[B.length - 1].time + sec, ev = (i, a, q, x) => { const e = { i, t: tOf(i), a, k: q.k, d: q.d, ...(q.ru ? { ru: q.ru } : {}), ...(i > end && i < B.length ? { open: true } : {}), ...x }; evs.push(e); return e };
  return { all, evs, trades, ev,
    open(i, k, d, e, s, x){ const q = { k, d, e, s, rk: Math.max(Math.abs(e - s), o.tick), t1: NaN, t2: NaN, t3: NaN, hold: 0, st: 0, real: 0, rem: 1, bar: i, mb: 0, trail: e, al: s, t: B[i].time, at: B[i].time + (k === 'T' ? 0 : sec), log: [[i, s]], tpl: [], ...x }; all.push(q); return q },
    /* 종료: r0 = 수수료를 빼기 전의 R */
    close(i, q, r0, x = {}){ const R = r0 - o.fee / 100 * q.e / q.rk, xp = q.e + (r0 - q.real) / q.rem * q.rk * q.d, tE = tOf(i); q.out = { i, R, xp, ...x }; trades.push({ nm: q.k, d: q.d, e: q.e, rk: q.rk, R, t0: q.t, t: tE, at: q.at, end: x.now ? tE : tE + sec }); ev(i, 'end', q, { e: q.e, xp, R, tmo: 0, ...x }) } } };
/* 4시간봉 신호. info = dayInfo, o = { use* 받을 신호, fee, tick }. 마감되지 않은 봉에서는 종가로 정하는 일(파동 진입 · 손절 이동 · 기한 종료)을 미뤄요.
   돌려주는 값: pos 들고 있는 것 · ord 지금 걸어 둘 주문 · 그 밖에는 book과 같아요 */
function run4(B, S, end, info, o){
  const K = book(B, H4, end, o), P = {}, px = {}, wait = []; let hT = false, hP = false;
  const pass = (k, w, I, c7) => (k === 1 ? o.useE && I.rg === 1 && I.lag : k === 2 ? o.useE && (I.rg === 1 || I.rg === 2) && I.lag : k === 3 ? o.useE3 && I.rg === 4 && I.low && c7 > -.1 : o.useE47 && I.rg === 3) && Math.abs(w.t1 - w.e) / Math.max(Math.abs(w.e - w.s), o.tick) >= .9;
  const end1 = (i, k, r0, x) => { K.close(i, P[k], r0, x); P[k] = null }, come = (i, q, x) => K.ev(i, 'in', q, { e: q.e, s: q.s, rk: q.rk, t1: q.t1, t2: q.t2, t3: q.t3, hold: q.hold, ...x });
  const part = (i, q, at, share, s) => { const pc = nf(share * 100, 0) + '%'; q.s = q.al = s; q.log.push([i, s]); q.tpl.push([i, at.length, pc]); K.ev(i, 'tp', q, { at, pc, s, st: q.st }) };
  for(let i = 0; i < B.length; i++){ const b = B[i], s = S[i], D = s.D, live = i > end, I = info(dayOf(b.time));
    /* 추세돌파 */
    if(s.nd){ hP = hT; hT = !!P.T }
    if(o.useT){ let q = P.T, out = false;
      if(q && s.nd && D.cl < D.loP){ end1(i, 'T', closeR(q, b.open), { low: 1, now: 1 }); hT = false; out = true }
      else if(!q && s.nd && D.cl > D.hiP && !hP && D.atr === D.atr && I.up){ const w = 2 * D.atr / D.cl * 100, rk = 2 * D.atr; if(w < 8 && !((D.r30 - I.r30) * 100 >= 10)){ P.T = K.open(i, 'T', 1, b.open, b.open - rk, { rk, t1: b.open + 5 * rk, w }); hT = true; come(i, P.T, { w, now: 1 }) } }
      q = P.T; if(q && !out){ if(b.low <= q.s) end1(i, 'T', closeR(q, Math.min(q.s, b.open)), { w: q.w });
        else if(!q.st && b.high >= q.t1){ const x = Math.max(q.t1, b.open); q.real += .33 * (x - q.e) / q.rk; q.rem -= .33; q.st = 1; part(i, q, [x], .33, Math.max(q.s, q.e)) } } }
    /* 엘리엇: 들고 있는 것 → 이 봉에서 체결된 주문 */
    EK.forEach(k => { const q = P[k]; if(!q || i <= q.bar) return; const st0 = q.st, adv = q.d > 0 ? b.low : b.high, fav = q.d > 0 ? b.high : b.low, far = t => (fav - t) * q.d >= 0; let r = NaN, x = {};
      if((adv - q.s) * q.d <= 0) r = closeR(q, q.d > 0 ? Math.min(q.s, b.open) : Math.max(q.s, b.open));
      else { let sl = q.s; if(q.st === 0 && far(q.t1)){ q.real += 1 / 3 * (q.t1 - q.e) * q.d / q.rk; q.rem -= 1 / 3; q.st = 1; sl = q.e } if(q.st === 1 && far(q.t2)){ q.real += 1 / 3 * (q.t2 - q.e) * q.d / q.rk; q.rem -= 1 / 3; q.st = 2; sl = q.t1 }
        if(q.st === 2 && far(q.t3)) r = closeR(q, q.t3); else if(!live && i - q.bar >= q.mb){ r = closeR(q, b.close); x = { tmo: q.mb } }
        if(r !== r && q.st > st0) part(i, q, [q.t1, q.t2].slice(st0, q.st), (q.st - st0) / 3, sl) }   /* 익절과 끝이 한 봉이면 끝난 것만 적어요 */
      if(r === r) end1(i, k, r, x) });
    const got = {}; EK.forEach(k => { const w = s.f[k]; if(!w || P[k] || !pass(k, w, I, s.c7)) return; const d = k <= 2 ? 1 : -1, e = k === 2 || k === 3 ? Math.min(w.e, b.open) : Math.max(w.e, b.open), hold = k <= 2 ? 1 : 0;
      const q = P[k] = K.open(i, ewNm(k), d, e, w.s, { mb: ewMax(k), hold, st: hold ? 2 : 0, t3: w.t3, ...(hold ? {} : { t1: w.t1, t2: w.t2 }) }); got[k] = true; come(i, q, { np: px[k] == null ? 1 : 0 });
      if((k === 2 && b.low <= q.s) || (k > 3 && b.high >= q.s)) end1(i, k, -1, { same: true }) });
    /* 파동 */
    { const q = P.BW; if(q && i > q.bar){ let r = NaN, x = {}; if((q.s - (q.d > 0 ? b.low : b.high)) * q.d >= 0) r = closeR(q, q.d > 0 ? Math.min(q.s, b.open) : Math.max(q.s, b.open));
        else if(!live){ q.trail = q.d > 0 ? Math.max(q.trail, b.close) : Math.min(q.trail, b.close);
          if((q.trail - q.e) * q.d >= q.rk){ let ns = q.trail - q.d * 3 * s.atr; if((q.e - ns) * q.d > 0) ns = q.e; if((ns - q.s) * q.d > 0){ q.s = ns; q.log.push([i, ns]); if((ns - q.al) * q.d >= .25 * q.rk){ K.ev(i, 'mv', q, { from: q.al, s: ns }); q.st = 1; q.al = ns } } }
          if(i - q.bar >= 30){ r = closeR(q, b.close); x = { tmo: 30 } } }
        if(r === r) end1(i, 'BW', r, x) } }
    if(live) continue;
    const N = s.ld ? info(dayOf(b.time) + 1) : I;   /* 하루의 마지막 봉이면 오늘 종가까지 넣은 새 날의 조건 */
    if(o.useBW && s.bw && !P.BW && N.rg !== 1 && !s.wk && Math.sign(D.r30 || 0) === s.bw && !(s.bw > 0 ? P[3] || P[4] || P[7] : P.T || P[1] || P[2])){ P.BW = K.open(i, 'BW', s.bw, b.close, b.close - s.bw * 1.5 * s.bk, { mb: 30 }); come(i, P.BW) }
    /* 걸어 둘 엘리엇 주문: 생기거나 가격이 바뀌거나 없어지면 소식으로. 봉이 마감되면서 정해져서 다음 봉이 열리는 때에 적어요 */
    EK.forEach(k => { const w = s.q[k], on = w && !P[k] && pass(k, w, N, s.c7N), y = px[k], d = k <= 2 ? 1 : -1, hold = k <= 2 ? 1 : 0, q = { k: ewNm(k), d };
      if(on && w.e !== y) K.ev(i + 1, 'ord', q, { now: 1, kind: ewKind(k), e: w.e, s: w.s, t1: hold ? NaN : w.t1, t3: w.t3, hold, x: w.x, life: ewLife(k), prev: y ?? null }); else if(!on && y != null && !got[k]) K.ev(i + 1, 'off', q, { now: 1, e: y });
      px[k] = on ? w.e : null; if(i === end && on) wait.push({ ...q, n: k, stop: ewStop(k), e: w.e, s: w.s, t1: w.t1, t2: w.t2, t3: w.t3, hold, x: w.x, t: b.time, left: Math.max(0, ewLife(k) - (i - w.bar)) }) }) }
  const L = S[end + 1]; return { ...K, pos: Object.values(P).filter(Boolean), ord: wait.filter(w => !P[w.n] && !(L && !L.q[w.n])) } }

/* ── 1시간봉: 투매 반등 ── */
/* 1시간봉 안에서 센, 마감된 4시간봉들의 RSI(14). 봉마다 그때까지 마지막으로 마감된 4시간봉의 값 */
const rsi4 = H => { let pc = NaN, au = 0, ad = 0, n = 0; return H.map(b => { if((b.time + H1) % H4 === 0){ if(pc === pc){ const u = Math.max(b.close - pc, 0), d = Math.max(pc - b.close, 0); n++; au = n <= 14 ? (au * (n - 1) + u) / n : (au * 13 + u) / 14; ad = n <= 14 ? (ad * (n - 1) + d) / n : (ad * 13 + d) / 14 } pc = b.close } return n < 14 ? NaN : 100 - 100 / (1 + au / Math.max(ad, 1e-12)) }) };
/* BTC 급락 구간 (24시간 -7% 이하 또는 4시간 RSI 25 이하): 봉 시각 → { age 시작된 뒤 몇 시간째 (아니면 -1), r24, q }. 마지막 봉은 아직 진행 중이라 빼요 */
const crashOf = BH => { const q = rsi4(BH), M = new Map(); let s0 = null, last = null; for(let i = 0; i < BH.length - 1; i++){ const t = BH[i].time, r24 = i >= 24 ? BH[i].close / BH[i - 24].close - 1 : NaN, on = r24 <= -.07 || q[i] <= 25; if(on){ if(last == null || t - last > DAY) s0 = t; last = t } M.set(t, { age: on ? (t - s0) / H1 : -1, r24, q: q[i] }) } return M };
/* 급락의 깊이: 큰 코인 10개(비트코인은 선물, 아래 아홉은 현물)의 7일 등락 가운데값. R = 코인마다 1시간봉, 돌려주는 함수에 봉 시각을 넣으면 그 봉까지 마감된 값으로 셈해요 (그 봉에서 168봉 앞의 종가와 견줘요). 다섯 코인이 안 되면 NaN이고, 그때는 원본처럼 얕은 급락으로 쳐요 */
const BIG9 = ['ETH', 'BNB', 'XRP', 'ADA', 'DOGE', 'SOL', 'LTC', 'LINK', 'AVAX'].map(x => x + 'USDT');
const depthOf = R => { const memo = new Map(); return t => { if(!memo.has(t)){ const L = R.map(B => { const i = lastLE(B, t); return i >= 168 ? B[i].close / B[i - 168].close - 1 : NaN }).filter(x => x === x).sort((a, b) => a - b), n = L.length, m = n >> 1; memo.set(t, n < 5 ? NaN : n % 2 ? L[m] : (L[m - 1] + L[m]) / 2) } return memo.get(t) } };
/* H = 이 코인의 1시간봉, end = 마감된 마지막 봉, X = crashOf(BTC 1시간봉), o.dep = depthOf(…) (없으면 얕은 급락으로 쳐요). 신호가 난 봉의 다음 봉 시가에 들어가요 */
function flush(H, end, X, o){
  const K = book(H, H1, end, o), C = H.map(b => b.close), atr = nan(rmaA(trR(H), 14)), rsi = nan(rsiCalc(C, 14)), q4 = rsi4(H); let q = null, from = 0;
  const r7 = i => i >= 168 ? C[i] / C[i - 168] - 1 : NaN;
  for(let i = 0; i < H.length; i++){ const b = H[i], live = i > end;
    if(q){ if(i === from + 1){ q.e = b.open; q.s = b.open - q.rk; q.t3 = b.open + 2 * q.rk; q.log = [[i, q.s]]; Object.assign(q.ev, { e: q.e, s: q.s, t3: q.t3 }) }
      let r = NaN, x = {}; if(b.low <= q.s) r = closeR(q, Math.min(q.s, b.open)); else if(b.high >= q.t3) r = 2; else if(!live && i - from >= 24){ r = closeR(q, b.close); x = { tmo: 24 } }
      if(r === r){ K.close(i, q, r, x); q = null } }
    else if(!live && i > 0){ const Z = X.get(b.time); if(Z && Z.age >= 2 && q4[i] <= 30 && r7(i) <= -.2 && rsi[i - 1] <= 30 && b.close > b.open && b.close > H[i - 1].high){ const rk = 2 * atr[i]; q = K.open(i, 'MG', 1, b.close, b.close - rk, { rk, st: 2, hold: 1, t3: b.close + 2 * rk, mb: 24, ru: ruOf(o.dep ? o.dep(b.time) : NaN) }); q.ev = K.ev(i, 'in', q, { e: q.e, s: q.s, rk, t1: NaN, t2: NaN, t3: q.t3, hold: 1 }); from = i } } }
  return { ...K, pos: q ? [q] : [], r7: r7(end) } }

/* ── 되돌림 구간 (참고) ── 신호가 아니에요. 4시간봉의 꼭짓점(좌우 3봉)이 1.5 ATR 안에 셋 넘게 모인 구간을, 10일 동안 그 위로 마감한 적이 없다가 종가로 뚫으면 지켜봐요. 3 ATR 넘게 떴다가 처음 되돌아오면 그 자리의 참고 손절 · 목표를 정하고, 거기 닿거나 60봉이 지나면 끝나요.
   구간 하나 = { p 윗변, b 아랫변, a 뚫기 직전의 ATR, top 뚫은 뒤 최고가, t0 가장 오래된 꼭짓점의 시각, t 뚫은 봉, age 뚫은 뒤(되돌아온 뒤에는 그때부터) 지난 봉, back 되돌아왔는지, e 되돌아온 값, s 참고 손절, tg 참고 목표, bt 되돌아온 봉, te 끝난 봉, R 결과 }
   돌려주는 값: live 지금 지켜보는 것 (뚫은 차례대로) · done 되돌아온 뒤 끝난 것 · hits 되돌아온 것 */
function zones(B, end){ const at = nan(rmaA(trR(B), 14)), C = B.map(b => b.close), m24 = winA(C, 24, 1), m59 = winA(C, 59, 1), P = [], live = [], done = [], hits = [], rz = (z, x) => z.e === z.s ? 0 : (x - z.e) / (z.e - z.s);
  const peak = (k, s, m) => { const x = B[m][k]; for(let j = 1; j <= 3; j++) if((B[m - j][k] - x) * s > 0 || (B[m + j][k] - x) * s >= 0) return false; return true };   /* 왼쪽은 같은 값이어도 되고, 오른쪽은 안 돼요 */
  for(let i = 1; i <= end; i++){ const b = B[i], a = at[i - 1], top24 = m24[i - 1]; if(i >= 7){ if(peak('high', 1, i - 4)) P.push([B[i - 4].high, i - 4]); if(peak('low', -1, i - 4)) P.push([B[i - 4].low, i - 4]) } while(P.length && P[0][1] < i - 180) P.shift();
    for(let j = live.length - 1; j >= 0; j--){ const z = live[j]; let r = NaN, off = false; z.age++;
      if(!z.back){ const far = z.top >= z.p + 3 * z.a; if(far && b.low <= z.p){ z.back = true; z.age = 0; z.e = Math.min(z.p, b.open); z.s = z.b - .5 * z.a; z.tg = z.top; z.bt = b.time; hits.push(z); if(b.low <= z.s) r = rz(z, Math.min(z.s, b.open)) } else off = (!far && b.close < z.b) || z.age >= 60; z.top = Math.max(z.top, b.high) }
      else if(b.low <= z.s) r = rz(z, Math.min(z.s, b.open)); else if(b.high >= z.tg) r = rz(z, Math.max(z.tg, b.open)); else if(z.age >= 60) r = rz(z, b.close);
      if(r === r){ z.R = r; z.te = b.time; done.push(z) } if(off || r === r) live.splice(j, 1) }
    /* 이 봉이 뚫은 구간: 최근 24봉의 종가보다 위에 있는 꼭짓점마다 그 아래 1.5 ATR 안의 꼭짓점을 세서, 가장 많은 것 (같으면 더 높은 것) */
    if(i > 60 && a === a && b.close > top24 && P.length > 2){ let N = 0, z = null; for(const [p] of P) if(p > top24 && p < b.close){ const L = P.filter(([y]) => y <= p && y >= p - 1.5 * a); if(L.length >= 3 && (L.length > N || (L.length === N && p > z.p))){ N = L.length; z = { p, b: Math.min(...L.map(x => x[0])), a, top: b.high, t0: B[Math.min(...L.map(x => x[1]))].time, t: b.time, n: N, age: 0, back: false } } } if(z && !(m59[i - 1] > z.p)) live.push(z) } }
  return { live, done, hits } }

/* ── 알림 글 ── 지표와 스캐너가 같이 써요. e = 소식 하나, F = { nm 앞에 붙일 코인 이름, px 가격 글, p 설정, move 대기 주문도 알리는지, qty(k, 손절까지 거리, 가격, ru) 수량 글 } */
const say = (e, F) => { const h = (F.nm || '') + nmK(e.k) + dN(e.d), d = e.d, px = F.px, sp = x => `${px(x)} (${pct(-Math.abs(x / e.e - 1) * 100)})`;
  if(e.a === 'in') return e.k === 'T' ? `★ ${h} 진입 | 지금 시장가 (새 날 시가 ${px(e.e)}) · 손절 ${sp(e.s)} · ${F.qty(e.k, e.rk, e.e)} · 1차 익절(5R) ${px(e.t1)}에서 33% 정리 뒤 손절을 진입가로`
    : e.k === 'BW' ? `★ ${h} 진입 | 지금 시장가 (종가 ${px(e.e)}) · 손절 ${sp(e.s)} · ${F.qty(e.k, e.rk, e.e)} · 종가가 ${px(e.e + d * e.rk)} ${d > 0 ? '위로' : '아래로'} 가면 손절이 따라감 · 최대 30봉`
    : e.k === 'MG' ? `★ ${h} 진입 | 지금 시장가 (${px(e.e)}) · 손절 ${sp(e.s)} · 익절(전부) ${px(e.t3)} · ${F.qty(e.k, e.rk, e.e, e.ru)}${e.ru > .5 ? ' (깊은 급락)' : ' (얕은 급락이라 적게)'} · 24시간 뒤에는 정리`
    : `★ ${h} 체결 | ${px(e.e)} · 손절 ${sp(e.s)} · ${e.hold ? `익절(전부) ${px(e.t3)} (그때까지 손절은 그대로)` : `익절 ${px(e.t1)} / ${px(e.t2)} / ${px(e.t3)} (1/3씩)`} · ${F.qty(e.k, e.rk, e.e)}${e.np && F.move ? ' · 대기 주문 알림 없이 이 봉에서야 조건이 맞은 체결이에요. 주문을 걸어 두지 못했다면 건너뛰세요' : ''}`;
  if(e.a === 'ord') return `${h} 대기 주문 | ${e.kind} ${px(e.e)} · 손절 ${sp(e.s)} · ${e.hold ? `익절(전부) ${px(e.t3)}` : `익절1 ${px(e.t1)}`} · ${F.qty(e.k, Math.abs(e.e - e.s), e.e)}${e.prev != null ? ` · 이전 ${px(e.prev)} 주문은 지우기` : ''} · ${e.life}봉이 지나거나 ${px(e.x)}에 먼저 닿으면 취소${e.k === 'EW③' ? '. BTC 조건은 매일 오전 9시에 바뀌니 취소 알림이 오면 바로 지우세요' : ''}`;
  if(e.a === 'off') return `${h} 대기 끝 | ${px(e.e)} 주문은 취소됨. 거래소에 남아 있으면 지우세요`;
  if(e.a === 'tp') return `${h} 일부 익절 | ${e.at.map(px).join(', ')}에서 ${e.pc} 정리 · 남은 물량 손절을 ${px(e.s)}${e.st > 1 ? ' (1차 익절가)' : ' (진입가)'}로`;
  if(e.a === 'mv') return `${h} 손절 이동 | 손절을 ${px(e.from)}에서 ${px(e.s)}로`;
  const u = usdOf(F.p, e.k, e.ru) * e.R; return `${h} 종료 | ${px(e.xp)}에서 정리${e.low ? ' (일봉 종가가 10일 저점 아래로 마감 · 지금 시장가(새 날 시가)로 전부 정리하세요)' : e.tmo ? e.k === 'MG' ? ' (24시간이 지남 · 지금 시장가로 정리하세요)' : ` (${isEw(e.k) ? '보유 기한 ' : ''}${e.tmo}봉이 지남 · 남은 물량을 지금 시장가로 정리하세요)` : e.same ? ' (체결된 봉에서 손절까지 닿음)' : ''} · ${fR(e.R)} (${u >= 0 ? '+' : '−'}${nf(Math.abs(u), 2)} USDT)` };
/* 늦게 봤을 때 지금 들어가도 되는지: 0 해당 없음(추세돌파 · 투매 반등) · 1 들어가도 됨 · 2 늦음 (1차 익절이 지났거나, 손절 쪽으로 반 넘게 왔거나, 신호 뒤 엘리엇 24시간 · 파동 12시간이 지남). x = 지금 가격, now = 지금(초) */
const lateV = (q, x, now) => q.k === 'T' || q.k === 'MG' ? 0 : (q.st > 0 && fin(q.t1)) || (x - q.e) * q.d / q.rk < -.5 || Math.round((now - q.t) / H1) - 4 > (isEw(q.k) ? 24 : 12) ? 2 : 1;
/* 수량 글: 손절에 닿으면 정해 둔 금액만 잃는 수량. w = 손절까지 거리, x = 들어가는 가격, ru = 투매 반등의 몫 */
const qtyT = (p, sym, mk, k, w, x, ru) => { const u = usdOf(p, k, ru), q = u / Math.max(w, TICK); return `수량 약 ${nf(q, q >= 100 ? 0 : q >= 1 ? 2 : 5)} (손절 때 −${nf(u, 2)} USDT)${qWarn(p, sym, mk, q, x)}` };

/* ── 차트에 그리기 ── */
/* 차트 봉을 len초짜리 봉으로 묶어요. pre = 거래소에서 받은 그 길이의 옛 봉: 차트가 봉 중간에서 시작하면 그 봉만 둘을 합쳐요 (pre가 없으면 앞이 잘린 첫 봉은 버려요) */
const group = (c, sec, len, pre) => { if(sec === len) return pre.length ? pre.concat(c) : c; const out = pre.slice(); let b = null;
  for(const x of c){ const t = x.time - x.time % len; if(b && b.time === t){ if(x.high > b.high) b.high = x.high; if(x.low < b.low) b.low = x.low; b.close = x.close; continue }
    const a = out.length && out[out.length - 1].time === t ? out.pop() : null; if(!a && !b && x.time !== t) continue;
    b = { time: t, open: a ? a.open : x.open, high: a ? Math.max(a.high, x.high) : x.high, low: a ? Math.min(a.low, x.low) : x.low, close: x.close }; out.push(b) } return out };
/* 신호마다 원본에 적힌 성적: 1시간봉 자료 2020-07 ~ 2026-11, 왕복 0.11%를 뺀 거래당 이익. 앞은 지표를 만들 때 안 쓴 76개 코인, 뒤는 큰 코인 13개 */
const HIST = { T:'132건 +2.7R · 승률 64% / 84건 +1.8R · 40%', EW12:'219건 +3.1R · 승률 57% / 46건 +2.2R · 59%', 'EW③':'158건 +1.0R · 승률 75% / 24건 +1.0R · 62%', EW47:'408건 +0.5R (76개 코인만). 같은 조정장에서 아무 때나 숏을 쳐도 +0.4R이라 힘이 확인되지 않았어요', BW1:'716건 +0.5R · 승률 41% / 166건 +0.4R · 40%', 'BW-1':'929건 +0.3R · 승률 37% / 160건 +0.6R · 44%', MG:'1,167건 +0.5R · 승률 68% / 156건 +0.5R · 63%\n깊은 급락에서는 +0.6R, 얕은 급락에서는 0.0 ~ +0.2R' };
const histT = (k, d) => `원본 백테스트 (2020-07 ~ 2026-11, 수수료 뒤, 안 쓴 76개 코인 / 큰 코인 13개)\n${HIST[k] || HIST[k + d] || HIST[/[①②]/.test(k) ? 'EW12' : 'EW47']}`;
const WHY = { T:'일봉 종가가 20일 고점을 넘어서 새 날 시가에 진입', 'EW①':'4시간봉 1파의 고점 돌파 (역지정가)', 'EW②':'큰 하락 뒤 첫 상승의 0.382 눌림 (지정가)', 'EW③':'하락 1파의 저점 이탈 (역지정가)', 'EW④':'큰 하락의 0.618 되돌림 (지정가)', 'EW⑦':'ABC 되돌림의 끝 (지정가)', BW:'4시간봉 ABC 조정이 끝난 봉의 종가에 진입', MG:'BTC 급락 중 직전 1시간봉 고가 위에서 양봉 마감, 다음 봉 시가에 진입' };
const REG = ['자료 없음', '회복장 (BTC가 50일선 위, 200일선 아래)', '상승장 (BTC가 50일선 · 200일선 위)', '조정장 (BTC가 50일선 아래, 200일선 위)', '하락장 (BTC가 50일선 · 200일선 아래)'];

/* c = 차트 봉 (마지막은 진행 중인 봉). pre = 차트에 켰을 때만: { h4, h1 차트 앞의 4시간봉 · 1시간봉, st 상태('ok' · 'wait' 받는 중 · 'bad' 못 받음) } */
function core(c, p, v, pre = {}){
  const n = c.length, cSec = (v && SEC[v.tf]) || (n > 1 ? c[1].time - c[0].time : H1), only = (t, st) => ({ x: [], _sh:{ panel:[['통합 타점', t, GY]] }, _st: st });
  if(cSec > H4 || H4 % cSec) return only('1분봉부터 4시간봉까지의 차트에서 계산해요. 차트의 봉을 바꿔 주세요', { bad:'봉' });
  const on = k => +p[k] !== 0, mk = v && v.market === 'spot' ? 'spot' : 'futures', sym = (v && v.sym) || 'BTCUSDT', px = x => !fin(x) ? '-' : LC.fmtN ? LC.fmtN(x, v && v.prec != null ? v.prec : LC.autoPrec(x)) : String(x);
  const o = { useT: on('useT'), useE: on('useE'), useE3: on('useE3'), useE47: on('useE47'), useBW: on('useBW'), fee: +p.fee, tick: TICK }, is1 = cSec <= H1 && H1 % cSec === 0, on1 = on('useMG') && is1, onZ = on('showZn'), on4 = o.useT || o.useE || o.useE3 || o.useE47 || o.useBW || onZ;
  const B = n ? group(c, cSec, H4, pre.h4 || []) : [], H = on1 && n ? group(c, cSec, H1, pre.h1 || []) : []; if((on4 && B.length < 60) || (on1 && !on4 && H.length < 60) || n < 2) return only('봉이 모자라요', { bad:'봉' });
  /* 자료: BTC 일봉 · 알트 12종 일봉(현물) · BTC 1시간봉. from까지 필요한 옛 봉이 아직 없으면 miss (그동안 알림의 기준을 잡지 않아요). 날이나 시간이 바뀌면 새 봉이 생긴 자료로 바로 다시 받아요 */
  const T = c.map(b => b.time), t0 = T[0], tL = T[n - 1], day = dayOf(tL), day0 = day * DAY; let miss = pre.st === 'wait';
  const span = (m, s, tf, lim, from, need) => { const f = LC.IND.span; if(!f) return []; const r = f(m, s, tf, v, lim, from, need); if(r == null || (r.length && f.miss(m, s, tf, from, v) && !f.fail(m, s, tf, v))) miss = true; return r };
  const BD = on4 ? span('futures', 'BTCUSDT', '1d', 1000, B[0].time - 235 * DAY, day0) : [], A0 = on4 && o.useE ? LC.IND.ewAlt.rows(v, day0) : [], AL = A0 && A0.length ? LC.IND.ewAlt.ALTS.map(s => span('spot', s, '1d', 1000, B[0].time - 35 * DAY, day0) || []) : A0, BH = H.length ? span('futures', 'BTCUSDT', '1h', 1500, H[0].time - 200 * H1, tL - tL % H1) : [];
  if(!BD || !A0 || !BH) return only('BTC와 알트의 일봉을 받는 중…', { wait: true }); if(on4 && BD.length < 40) return only('BTC 일봉을 못 받았어요. 잠시 뒤 다시 받아요', { bad:'BTC' });
  const last = R => R[R.length - 1].time, fresh = !on4 || (last(BD) >= day0 && AL.every(R => !R.length || last(R) >= day0 || last(R) < day0 - 3 * DAY));   /* 새 날의 일봉까지 왔는지. 상장이 끝난 듯한 알트는 기다리지 않아요 */
  const end4 = lastLE(B, tL - H4), end1 = lastLE(H, tL - H1), info = dayInfo(BD, AL), S = on4 ? scan4(B, end4, TICK) : [], F = on4 ? run4(B, S, end4, info, o) : { all: [], evs: [], trades: [], pos: [], ord: [] }, X = on1 ? crashOf(BH) : null, Z = X && end1 >= 0 ? X.get(H[end1].time) : null, crash = !!Z && Z.age >= 0;
  /* 급락의 깊이에 쓰는 아홉 코인의 1시간봉은 투매 반등이 나온 적이 있거나 지금 급락 중일 때만 받아요 (신호는 앞에서부터 세서, 처음 물어본 때가 가장 오래된 신호예요). 지금 급락 중이면 막 마감된 봉까지 온 뒤에 알려요 (2분까지만 기다려요). p.dep = 0이면 안 받아요 (거는 금액을 안 쓰는 성적표) */
  const hour = tL - tL % H1, late = R => R.length && last(R) < hour && last(R) >= hour - 3 * H1; let DP = null; const dep = t => { if(+p.dep === 0) return NaN; if(!DP){ const R = BIG9.map(s => span('spot', s, '1h', 1000, t - 170 * H1, crash ? hour : 0) || []); if(crash && R.some(late) && Date.now() / 1000 - hour < 120) miss = true; DP = depthOf([BH, ...R]) } return DP(t) };
  const M = on1 ? flush(H, end1, X, { ...o, dep }) : { all: [], evs: [], trades: [], pos: [] }, deep = crash ? dep(H[end1].time) : NaN, ZN = onZ ? zones(B, end4) : null;
  /* 앞 봉을 아직 못 받았으면 계산이 자리를 잡을 때까지의 앞부분은 숨겨요 */
  const bad = pre.st && pre.st !== 'ok', vis = e => !bad || e.t >= (e.k === 'MG' ? H[0].time + 400 * H1 : B[0].time + HIDE * H4), evs = [...F.evs, ...M.evs].filter(vis), all = [...F.all, ...M.all].filter(vis), pos = [...F.pos, ...M.pos].filter(vis), ord = bad && B.length < HIDE + 100 ? [] : F.ord;
  const done = [...F.trades, ...M.trades].filter(x => vis({ t: x.t0, k: x.nm })).sort((a, b) => a.end - b.end);

  /* ── 선과 라벨 ── 4시간봉(투매 반등은 1시간봉)이 마감되는 차트 봉에, 새 날 시가의 일은 그날의 첫 차트 봉에 */
  const lines = [], texts = [], sig = new Array(n).fill(0), tAt = (k, i) => (k === 'MG' ? H : B)[i].time, ix = (t, k, now) => { const s = now ? t : t + secOf(k) - cSec; return s > tL ? n - 1 : s < t0 ? -1 : lastLE(c, s) };
  const nmD = q => nmK(q.k) + dN(q.d), tag = (i, d, text, bgc, sz, tip, col = '#ffffff') => texts.push({ time: T[i], price: d > 0 ? c[i].low : c[i].high, up: d < 0, text, col, bgc, bga: .95, sz, tip }), tps = q => q.hold ? [q.t3] : [q.t1, q.t2, q.t3].filter(fin);
  all.forEach(q => { const w = q.out, a = ix(q.t, q.k, q.k === 'T'), z = w ? ix(tAt(q.k, w.i), q.k, w.now) : n - 1; if(z < 0) return; const x1 = T[Math.max(a, 0)], at = i => T[Math.max(ix(tAt(q.k, i), q.k), 0)], xe = z <= a ? T[z] + cSec : T[z], seg = (t1, t2, y, col, dash) => { if(t2 > t1) lines.push({ t1, t2, p: y, col, w: 1, dash, a: w ? .55 : .9 }) };
    if(!w || on('showOld')){ seg(x1, xe, q.e, GY); q.log.forEach(([i, s], j) => seg(j ? at(i) : x1, j + 1 < q.log.length ? at(q.log[j + 1][0]) : xe, s, CS)); tps(q).forEach((y, j) => { let k = 0; const hit = q.tpl.find(x => (k += x[1]) > j); seg(x1, hit && !q.hold ? Math.max(at(hit[0]), x1 + cSec) : xe, y, CL, true) }) }
    const u = usdOf(p, q.k, q.ru), qty = qtyT(p, sym, mk, q.k, q.rk, q.e, q.ru);
    if(a >= 0) tag(a, q.d, nmD(q), q.d > 0 ? LG : SG, 12, `${nmD(q)}\n${WHY[q.k]}\n\n진입 ${px(q.e)}\n손절 ${px(q.log[0][1])} (${pct(-Math.abs(q.log[0][1] / q.e - 1) * 100)})${tps(q).map((y, j) => `\n익절${q.hold ? '(전부)' : j + 1} ${px(y)} (${nf(Math.abs(y - q.e) / q.rk, 1)}R)`).join('')}\n${qty}${q.k === 'BW' ? '\n종가가 1R 넘게 가면 손절이 따라가고, 30봉(5일) 뒤에는 정리' : q.k === 'T' ? '\n5R에서 33% 정리 뒤 손절을 진입가로, 일봉 종가가 10일 저점 아래면 전부 정리' : q.k === 'MG' ? `\n${q.ru > .5 ? '깊은 급락이라 0.75%를 걸어요' : '얕은 급락이라 0.25%만 걸어요'} · 24시간 뒤에는 정리` : q.hold ? '\n손절은 그대로 두고 최대 200봉 보유' : '\n1/3씩 정리하며 손절을 진입가, 1차 익절가로'}\n\n${histT(q.k, q.d)}`);
    q.tpl.forEach(([i, , pc]) => { const j = ix(tAt(q.k, i), q.k); if(j >= 0) tag(j, -q.d, '익절 ' + pc, AQ, 9, `${nmD(q)}\n${pc} 정리하고 남은 물량의 손절을 옮김`, '#000000') });
    if(w) tag(z, -q.d, fR(w.R), w.R >= 0 ? '#00897b' : '#e53935', 11, `${nmD(q)} 종료${w.low ? ' (일봉 종가가 10일 저점 아래)' : w.tmo ? q.k === 'MG' ? ' (24시간이 지남)' : ` (${w.tmo}봉이 지남)` : w.same ? ' (체결된 봉에서 손절)' : ''}\n진입 ${px(q.e)} · 정리 ${px(w.xp)}\n${fR(w.R)} = ${w.R >= 0 ? '+' : '−'}${nf(Math.abs(u * w.R), 2)} USDT (수수료 포함)`) });
  evs.forEach(e => { e.ci = ix(e.t, e.k, e.now); if(e.a === 'in' && e.ci >= 0) sig[e.ci] = e.d });
  /* 되돌아온 뒤 끝난 되돌림 구간은 회색으로 (가장 최근 열둘) */
  const boxes = [], zR = z => `${px(z.b)} ~ ${px(z.p)}`, zL = ZN ? ZN.live.filter(vis).slice(-Math.max(1, Math.round(+p.znMax) || 2)).reverse() : []; if(ZN && on('showOld')) ZN.done.filter(vis).slice(-12).forEach(z => { const t2 = z.te + H4; if(t2 <= t0) return; boxes.push({ t1: Math.max(z.t0, t0), t2, hi: z.p, lo: z.b, col: GY, a: .08, border: true, ba: .4 });
    texts.push({ time: T[ix(t2, '', true)], price: z.p, up: true, text: `되돌림 ${fR(z.R)}`, col: GY, sz: 9, tip: `참고용 되돌림 구간 ${zR(z)}의 결과예요. 신호 기록에는 넣지 않아요.\n되돌아온 자리 ${px(z.e)} · 참고 손절 ${px(z.s)} · 참고 목표 ${px(z.tg)}` }) });

  /* ── 상황판 ── */
  const cl = c[n - 1].close, now = Math.min(Date.now() / 1000, tL + cSec), ref = tL - tL % H4, D = on4 ? S[S.length - 1].D : {}, I = info(day), N = info(day + 1), panel = [], row = (a, L) => L.forEach(([t, col], i) => panel.push([i ? '' : a, t, col]));   /* I = 오늘 쓰는 조건(어제 마감), N = 오늘 지금까지로 본 내일 조건 */
  const qtyN = (q, x) => qtyT(p, sym, mk, q.k, Math.abs(x - q.s), x, q.ru), goal = q => q.k === 'T' ? q.st ? '1차 익절 끝' : `5R 익절(33%) ${px(q.t1)}` : q.k === 'BW' ? '1R 넘게 가면 손절이 따라감' : q.hold ? `익절(전부) ${px(q.t3)}` : `익절 ${[q.t1, q.t2, q.t3].slice(q.st).map(px).join(' / ')}`;
  const act = [...pos.filter(q => q.k === 'T' ? q.t === ref : (q.k === 'BW' && q.bar === end4) || (q.k === 'MG' && q.bar === end1)).map(q => [`★ ${nmD(q)} · 지금 시장가 · ${qtyN(q, cl)} · 손절 ${px(q.s)} · ${goal(q)}`, YL]),
    ...evs.filter(e => e.a === 'end' && (e.low ? e.t === ref : e.tmo && e.i === (e.k === 'MG' ? end1 : end4))).map(e => [`${nmD(e)} · 지금 시장가로 전부 정리 (${e.low ? '일봉 종가가 10일 저점 아래' : e.k === 'MG' ? '24시간이 지남' : e.tmo + '봉이 지남'})`, YL]),
    ...ord.map(w => [`${nmD(w)} 대기 주문 · ${w.stop ? '역지정가' : '지정가'} ${px(w.e)} · ${qtyT(p, sym, mk, w.k, Math.abs(w.e - w.s), w.e)} · 손절 ${px(w.s)} · ${goal({ ...w, st: 0 })}`, YL])];
  row('지금 할 일', act.length ? act : [[`새로 들어가거나 걸어 둘 주문 없음 (다음 확인 ${clock(ref + H4)})`, GY]]);
  row('열린 신호', pos.length ? pos.map(q => { const l = lateV(q, cl, now); return [`${nmD(q)} ${px(q.e)} · 지금 ${fR((cl - q.e) * q.d / q.rk)}${l === 1 ? ` · 아직 들어가도 됨, ${qtyN(q, cl)}` : l === 2 ? ' · 새로 들어가기엔 늦음' : ''} · 손절 ${px(q.s)} · ${goal(q)}`, AQ] }) : [['없음', GY]]);
  if(on4) panel.push(['장세', REG[I.rg], I.rg === 1 || I.rg === 2 ? LG : I.rg ? SG : GY]);
  const has = f => pos.some(f), wd = new Date(now * 1000).getUTCDay(), w8 = 2 * D.atr / cl * 100, rel = (D.r30 - I.r30) * 100, bd = D.r30 > 0 ? 1 : -1, n0 = x => LC.fmtN ? LC.fmtN(x, 0) : nf(x, 0);
  const wT = !o.useT ? '꺼 둠' : has(q => q.k === 'T') ? '들고 있음' : !I.up ? `쉼 · BTC가 100일선 ${n0(N.ma)} 위로 마감해야 함 (지금보다 ${toP(N.ma, N.cl)})` : w8 >= 8 ? `쉼 · 손절 폭이 ${nf(w8, 1)}%로 넓음 (8% 미만만)` : rel >= 10 ? `쉼 · 30일 동안 BTC보다 ${nf(rel, 0)}%p 더 올라 늦은 자리` : `기다림 · 일봉이 20일 고점 ${px(D.hiN)} 위로 마감 (지금보다 ${toP(D.hiN, cl)})`;
  const wE = !o.useE ? '꺼 둠' : has(q => q.k === 'EW①' || q.k === 'EW②') ? '들고 있음' : ord.some(w => w.n <= 2) ? '주문 있음' : I.rg !== 1 && I.rg !== 2 ? `쉼 · BTC가 50일선 ${n0(N.m50)} 위로 마감해야 함 (지금보다 ${toP(N.m50, N.cl)})` : !I.lag ? `쉼 · 알트가 BTC보다 4% 넘게 뒤처진 때만 (지금 ${fin(I.alt) ? pct(I.alt * 100) : '자료 없음'})` : '기다림 · 4시간봉 상승 1파가 끝나면 주문이 뜸';
  const w3 = !o.useE3 ? '꺼 둠' : has(q => q.k === 'EW③') ? '들고 있음' : ord.some(w => w.n === 3) ? '주문 있음' : I.rg !== 4 ? '쉼 · BTC 하락장에서만' : !I.low ? `기다림 · BTC 일봉이 30일 저점 ${n0(N.lo30)} 아래로 마감하는 날 (지금보다 ${toP(N.lo30, N.cl)})` : S[end4] && S[end4].c7N <= -.1 ? `쉼 · 이 코인은 7일 동안 이미 ${nf(-S[end4].c7N * 100, 1)}% 빠짐` : '기다림 · 4시간봉 하락 1파의 저점이 정해지면 주문이 뜸';
  const wB = !o.useBW ? '꺼 둠' : has(q => q.k === 'BW') ? '들고 있음' : I.rg === 1 ? '쉼 · BTC 회복장' : wd === 0 || wd === 6 ? '쉼 · 주말 (월요일 오전 9시부터)' : has(q => q.k !== 'MG' && q.d === -bd) ? '쉼 · 반대 방향 신호를 들고 있음' : `기다림 · ${bd > 0 ? '롱' : '숏'} 자리 (4시간봉 ABC 조정의 끝)`;
  const wM = !on('useMG') ? '꺼 둠' : !is1 ? '1시간봉 이하 차트에서만 나옴' : M.pos.length ? '들고 있음' : !Z ? 'BTC 1시간봉을 받는 중…' : Z.age < 0 ? `기다림 · BTC 급락 (하루 −7%부터, 지금 ${pct(Z.r24 * 100)})` : M.r7 > -.2 ? `쉼 · BTC 급락 중, 이 코인은 7일 ${pct(M.r7 * 100)} (−20%부터)` : `기다림 · BTC 급락 중, 1시간봉이 직전 고가 위에서 양봉 마감 (${miss && !fin(deep) ? '급락의 깊이를 받는 중' : `${deep <= DEEP ? '깊은' : '얕은'} 급락, 계좌의 ${nf(ruOf(deep) * +p.riskX, 3)}%${fin(deep) ? ` · 큰 코인 7일 ${pct(deep * 100)}` : ''}`})`;
  /* 되돌림 구간: 새로 뚫은 것부터. BTC가 50일선 위일 때만 청록색 */
  const zOk = I.rg === 1 || I.rg === 2, zT = !onZ ? ['꺼 둠'] : zL.length ? [...zL.map(z => z.back ? `${zR(z)} · 되돌아온 자리 ${px(z.e)} (지금 ${fR((cl - z.e) / (z.e - z.s))}) · 참고 손절 ${px(z.s)} · 참고 목표 ${px(z.tg)}` : z.top >= z.p + 3 * z.a ? `${zR(z)} · 되돌아오기 기다림 (지금보다 ${toP(z.p, cl)})` : `${zR(z)} · 막 뚫음, ${px(z.p + 3 * z.a)}까지는 더 떠야 함`), ...(I.rg > 2 ? ['BTC가 50일선 아래라 쉬는 장세 (이때는 평균 손실)'] : [])] : ['없음'];
  if(on('showTbl')){ [['추세돌파 롱', wT], ['엘리엇 ①② 롱', wE], ['엘리엇 ③ 숏', w3], ['파동', wB], ['투매 반등 롱', wM]].forEach(([a, t]) => panel.push([a, t, /^기다림/.test(t) ? WH : /^(주문|들고)/.test(t) ? YL : GY]));
    const st = L => { const s = L.reduce((a, x) => a + x.R, 0); return L.length ? [`${L.length}건 · 승률 ${nf(L.filter(x => x.R > 0).length * 100 / L.length, 0)}% · ${fR(s)}`, s >= 0 ? LG : SG] : ['끝난 신호 없음', GY] }; row('되돌림 구간 (참고)', zT.map(t => [t, onZ && zL.length && zOk ? LG : GY])); panel.push([`기록 (차트 ${nf((tL - t0) / DAY, 0)}일)`, ...st(done.filter(x => x.at >= t0))], ['실전 (12월 25일부터)', ...st(done.filter(x => x.at >= FWD))]) }
  if(bad) panel.push(['과거 봉', pre.st === 'bad' ? '앞 봉을 못 받아서 왼쪽 앞부분 신호는 숨겼어요 (1분 뒤 다시 받아요)' : '받는 중이라 왼쪽 앞부분 신호는 곧 보여요', GY]);

  /* 아직 닿지 않은 주문 가격과 추세돌파가 기다리는 가격은 점선으로 */
  const dots = (y, label, col) => lines.push({ t1: T[Math.max(n - 21, 0)], t2: tL + 8 * cSec, p: y, col, w: 2, dot: true, label, end: true }); if(/^기다림/.test(wT)) dots(D.hiN, `추세돌파 기다림: 일봉 마감 ${px(D.hiN)} 위`, GY); ord.forEach(w => dots(w.e, `${nmD(w)} ${w.stop ? '역지정가' : '지정가'} ${px(w.e)}`, w.d > 0 ? CL : CS));
  zL.forEach(z => { boxes.push({ t1: Math.max(z.t0, t0), t2: tL + 8 * cSec, hi: z.p, lo: z.b, col: zOk ? LG : GY, a: .15, border: true, ba: .6, label: `되돌림 구간 (참고) ${zR(z)}` }); if(z.back){ dots(z.s, `참고 손절 ${px(z.s)}`, CS); dots(z.tg, `참고 목표 ${px(z.tg)}`, CL) } });

  /* ── 알림과 다른 화면이 쓰는 값 ── 방금 마감된 차트 봉의 일(_ev)과 봉이 열리자마자 정해진 일(_evo). 어제 일봉이 확정되기 전이면 잠깐(2분까지) 미뤄요 */
  const F0 = { p, px, move: on('alMove'), qty: (k, w, x, ru) => qtyT(p, sym, mk, k, w, x, ru) }, up = e => e.a === 'end' ? e.R >= 0 : e.a === 'off' ? null : e.d > 0, note = L => L.map(e => ({ id: `${e.a}|${e.k}|${e.t}`, up: up(e), msg: say(e, F0) })), hold = !fresh && now - tL < 120, want = e => on('alMove') || e.a === 'in' || e.a === 'end';
  const eZ = ZN && on('alZn') ? ZN.hits.filter(z => ix(z.bt, '') === n - 2 && [1, 2].includes(info(dayOf(z.bt)).rg)).map(z => ({ id: `zn|${z.p}|${z.t}`, up: null, msg: `참고: 되돌림 구간에 들어옴 | ${zR(z)} · 참고 손절 ${px(z.s)} · 참고 목표 ${px(z.tg)} (신호가 아니에요)` })) : [];
  const eN = on('useAl') && !hold && !miss ? [...note(evs.filter(e => e.ci === n - 2 && (!e.open || e.now) && want(e))), ...eZ] : [], eO = on('useAl') && fresh && !miss ? note(evs.filter(e => e.ci === n - 1 && e.now && want(e))) : [], head = '통합 타점 · ';
  /* 공통 모양: tp 다음 익절가 · tps 남은 익절가 · f 거기서 파는 몫 · ns 그 뒤의 손절 · rem 남은 물량 · got 챙긴 R · end 보유 기한이 끝나는 때 · cl 일봉 종가가 이 아래로 마감하면 정리 · late 지금, late1 방금 마감된 봉에서 들어가도 되는지 (lateV) */
  const POS = pos.map(q => { const g = tps(q).slice(q.hold ? 0 : q.st), tp = g.length ? g[0] : null, third = !q.hold && q.k !== 'T', s1 = tL, x1 = n > 1 ? c[n - 2].close : cl; return { k: q.k, d: q.d, e: q.e, s: q.s, rk: q.rk, ...(q.ru ? { ru: q.ru } : {}), tp, tps: g, hold: q.hold, st: q.hold ? 0 : q.st, t: q.t, at: q.at, w: q.w, late: lateV(q, cl, now), late1: lateV(q, x1, s1), f: tp == null ? 1 : q.k === 'T' ? .33 : third ? q.st > 1 ? q.rem : 1 / 3 : 1, ns: tp == null || q.hold || (third && q.st > 1) ? null : q.k === 'T' || !q.st ? Math[q.d > 0 ? 'max' : 'min'](q.s, q.e) : q.t1, rem: q.rem, got: q.real, end: q.mb ? q.t + (q.mb + 1) * secOf(q.k) : null, cl: q.k === 'T' ? D.loN : null } });
  return { x: [], _sh:{ panel, boxes, lines, texts }, _sig: sig, _trades: done, _hist: () => done.map(x => ({ t0: x.t0, t: x.t, te: x.end, tf: tfOf(x.nm), d: x.d, e: x.e, rk: x.rk, g: x.R + o.fee / 100 * x.e / x.rk, nm: nmK(x.nm), k: x.nm })), _open: () => POS.map(q => ({ t0: q.t, tf: tfOf(q.k), d: q.d, e: q.e, rk: q.rk, sl: q.s, tp: q.tp, f: q.f, ns: q.ns, st: q.st, rem: q.rem, got: q.got, end: q.end, cl: q.cl, k: q.k, nm: nmK(q.k) })),
    _ev: eN.length ? { t: T[n - 2], up: eN[eN.length - 1].up, msg: head + eN.map(e => e.msg).join(' / '), head, ev: eN } : null, _evo: eO.length ? { t: tL, head, ev: eO } : null,
    _st: { pos: POS, ord, evs: evs.filter(e => e.ci >= n - 2), rg: I.rg, low: I.low, alt: I.alt, btcUp: I.up, fresh, wait: miss, crash: Z ? Z.age : -1, deep } } }

/* 신호는 마감된 봉에서 나와서, 같은 봉이 움직이는 동안은 1~3초에 한 번만 다시 계산해요 (key = 봉 · 설정 · 받은 자료. 바뀌면 바로) */
const KEEP = new WeakMap(), keep = (v, key, f) => { const L = KEEP.get(v) || [], now = Date.now(), m = L.find(x => x.key === key); if(m && now - m.t < Math.min(3000, Math.max(900, m.ms * 25))) return m.r;
  const a = performance.now(), r = f(); KEEP.set(v, [{ key, t: now, ms: performance.now() - a, r }, ...L.filter(x => x.key !== key && now - x.t < 3000)].slice(0, 4)); return r };
LC.IND.keep = keep;   /* js/ind15.js · js/ind16.js도 써요 */
/* 차트에 켠 지표(다시 계산을 부를 수 있는 화면)만 앞 봉을 받아요. 스캐너와 시험은 받은 봉만으로 계산해요 */
function uni(c, p, st, v){
  const cSec = v && SEC[v.tf], live = !!(v && v.updateInds && v.candles && cSec <= H4 && H4 % cSec === 0 && (v.market === 'spot' || v.market === 'futures') && LC.IND.before && c.length > 1); if(!live) return core(c, p, v);
  const get = (tf, len, k) => LC.IND.before(v.market, v.sym, tf, Math.ceil(c[0].time / len) * len, v, k), A = get('4h', H4, WARM), A1 = cSec <= H1 && H1 % cSec === 0 && +p.useMG !== 0 ? get('1h', H1, WARM1) : null, is = k => !!(A[k] || (A1 && A1[k]));
  return keep(v, ['UNI3', v.market, v.sym, v.tf, c.length, c[0].time, c[c.length - 1].time, LC.IND.histVer(v.sym), JSON.stringify(p)].join('|'), () => core(c, p, v, { h4: A.rows, h1: A1 ? A1.rows : [], st: is('wait') ? 'wait' : is('bad') ? 'bad' : 'ok' })) }
LC.IND.UNI3_ = { nmK, nmD: e => nmK(e.k) + dN(e.d), isEw, tfOf, secOf, usdOf, share, DEEP, qWarn, qtyT, lateV, say, core, scan4, run4, dayInfo, rsi4, crashOf, depthOf, flush, zones, group };   /* 스캐너 · 신호 기록 · 시험이 같이 써요 */

const P = { equity:1000, riskX:1, fee:0.11, minUsd:0, useT:1, useE:1, useE3:1, useBW:1, useMG:1, useE47:0, showTbl:1, showOld:1, showZn:1, znMax:2, useAl:1, alMove:1, alZn:0 };
const LB = { equity:'내 계좌 크기 (USDT)', riskX:'전체 위험 (배)', fee:'왕복 수수료 + 슬리피지 (%)', minUsd:'거래소 최소 주문 금액 (USDT, 0 = 자동: BTC 50 · ETH 20 · 나머지 5)', useT:'추세돌파 롱', useE:'엘리엇 ①② 롱', useE3:'엘리엇 ③ 숏', useBW:'파동 롱 · 숏', useMG:'투매 반등 롱 (1시간봉 이하 차트)', useE47:'엘리엇 ④⑦ 숏 (원본이 꺼 둔 신호)',
  showTbl:'상황판 전부 보기 (끄면 지금 할 일 · 열린 신호 · 장세만)', showOld:'끝난 신호의 선도 남기기', showZn:'되돌림 구간 보기 (참고용, 신호 아님)', znMax:'한꺼번에 보일 구간 수', useAl:'진입 · 종료 알림 (⋯ 메뉴에서 알림을 켜 두세요)', alMove:'대기 주문 · 일부 익절 · 손절 이동도 알림에 넣기', alZn:'되돌림 구간에 들어올 때도 알림 (참고용)' };
DEFS.UNI3 = { label:'통합 타점 v5.2', overlay:true, params: P, labels: LB, colors:['rgba(0,0,0,0)'], series:[{ key:'x', type:'line', name:'' }], fill: SH, title:() => '통합 타점 v5.2', calc: uni, alert: r => r && r._ev ? r._ev : null, minAll: 0,
  ui:{ bool:['useT', 'useE', 'useE3', 'useBW', 'useMG', 'useE47', 'showTbl', 'showOld', 'showZn', 'useAl', 'alMove', 'alZn'], sel:{ znMax:[1, 2, 3, 4, 5].map(x => [x, x + '개']), riskX:[[.25, '0.25배'], [.5, '0.5배'], [.75, '0.75배'], [1, '1배'], [1.5, '1.5배']] }, groups:[
    ['① 돈 관리', ['equity', 'riskX', 'fee', 'minUsd'], '1배일 때 한 번에 잃는 금액: 엘리엇 ①② 계좌의 0.75%, 추세돌파 · 엘리엇 ③ 0.5%, 파동 0.4%, 투매 반등은 깊은 급락(큰 코인 10개의 7일 등락 가운데값이 −15% 이하) 0.75% · 얕은 급락 0.25%, 엘리엇 ④⑦ 0.25%. 코인 20개의 신호를 모두 받은 원본 백테스트에서 최대 낙폭은 0.5배 8%, 1배 15%, 1.5배 20%였어요. 급락 때는 투매 반등이 여러 코인에서 한꺼번에 나와요. 함께 걸린 위험을 합쳐 계좌의 12%를 넘기지 마세요 (원본은 넘는 신호를 거르는 것으로 시험했어요). 수량이 거래소 최소 주문보다 작으면 라벨과 알림에 ⚠와 함께 계좌가 얼마부터 되는지 적어요.'],
    ['② 받을 신호', ['useT', 'useE', 'useE3', 'useBW', 'useMG', 'useE47'], '추세돌파: BTC가 100일선 위이고, 손절 폭(일봉 ATR × 2)이 8% 미만이고, 30일 수익률이 BTC보다 10%p 넘게 앞서지 않은 코인의 일봉이 20일 고점 위로 마감하면 새 날 시가에 롱. 엘리엇 ①②: BTC 회복장(①②) · 상승장(②)이고 알트가 BTC보다 4% 넘게 뒤처졌을 때만. ③: BTC 하락장에서 30일 신저가로 마감한 다음 날만. 파동: 30일 방향과 같은 쪽만, 주말과 BTC 회복장에는 쉼. 고점 · 저점을 확인하는 봉 수를 바꿔 돌려 보면 실제 힘은 거래당 +0.3R쯤이라 위험을 0.4%로 낮췄어요. 투매 반등: BTC가 하루 7% 넘게 빠지거나 4시간 RSI가 25 이하인 급락이 2시간 넘게 이어질 때. ④⑦은 같은 조정장에서 아무 때나 숏을 친 것과 차이가 없어서 꺼 두었어요.'],
    ['③ 화면 · 알림', ['showTbl', 'showOld', 'showZn', 'znMax', 'useAl', 'alMove', 'alZn'], '상황판의 다섯 신호 줄은 왜 쉬는지, 무엇을 기다리는지예요. 점선은 걸어 둘 주문 가격과 추세돌파가 기다리는 20일 고점이에요. 되돌림 구간은 세 번 넘게 걸렸고 10일 동안 그 위로 마감하지 못한 구간을 4시간봉이 뚫은 뒤, 3 ATR 넘게 떴다가 처음 되돌아오는 자리예요. 원본 시험(209개 코인, BTC가 50일선 위일 때 4,502건)에서 이긴 비율 35%, 거래당 +0.2R이었지만 2025년 뒤로는 본전이었고, BTC가 50일선 아래일 때는 거래당 −0.1R이었어요. 다섯 신호와 함께 받으면 계좌 성적이 오히려 낮아져서 신호로 치지 않아요. 실전 기록은 규칙이 정해진 2026년 12월 25일 뒤에 들어간 신호만 세요.']] } };
/* v4.3까지의 설정: 타점과 위험을 나누는 법이 달라져서, 계좌 크기 · 수수료 · 최소 주문 · 알림만 두고 새 기본값으로 한 번 맞춰요 */
DEFS.UNI3.fixParams = (Q, saved) => { if('riskX' in saved) return; Object.keys(Q).forEach(k => { if(!(k in P)) delete Q[k]; else if(!['equity', 'fee', 'minUsd', 'useAl', 'alMove'].includes(k)) Q[k] = P[k] }) };
DEFS.UNI3.cat = '내 지표'; DEFS.UNI3.desc = '같은 장세에서 아무 때나 들어간 것보다 나은 신호만 남긴 판: 추세돌파 롱 · 엘리엇 ①② 롱과 ③ 숏 · 파동 · 투매 반등 롱. 어느 차트(1분봉 ~ 4시간봉)에서 봐도 신호가 같고, 상황판 한 장에 지금 할 일과 왜 쉬는지를 적어요';
LC.IND.META.UNI3 = [DEFS.UNI3.cat, DEFS.UNI3.desc];
Object.assign(LC.IND.GUIDE, {
  UNI3:{ tf:'1분봉부터 4시간봉까지 어느 차트에서 봐도 신호는 같은 4시간봉(투매 반등은 1시간봉) 기준이에요. 1시간봉이나 15분봉을 권해요. 투매 반등은 1시간봉 이하 차트에서만 나와요.',
    col:[[GY, '회색 선 = 진입가, 회색 점선 = 추세돌파가 기다리는 20일 고점'], [CS, '빨간 선 = 손절 (옮겨지면 그 자리부터 새 선), 빨간 점선 = 숏 대기 주문'], [CL, '초록 파선 = 익절, 초록 점선 = 롱 대기 주문'], [AQ, '하늘색 라벨 = 일부 익절'], [LG, '청록 상자 = 되돌림 구간 (참고용, 신호 아님). BTC가 50일선 아래면 회색이고, 끝난 것도 회색으로 남아요']],
    sig:'진입 라벨(초록 = 롱, 빨강 = 숏)에 마우스를 올리면 진입 · 손절 · 익절 · 수량과 원본 성적이 떠요. 원본 백테스트(1시간봉 자료 2020년 7월 ~ 2026년 11월, 왕복 0.11% 뺌, 지표를 만들 때 안 쓴 76개 코인 / 큰 코인 13개): 추세돌파 롱 132건 +2.7R / 84건 +1.8R, 엘리엇 ①② 롱 219건 +3.1R / 46건 +2.2R, 엘리엇 ③ 숏 158건 +1.0R / 24건 +1.0R, 파동 롱 716건 +0.5R / 166건 +0.4R, 파동 숏 929건 +0.3R / 160건 +0.6R, 투매 반등 롱 1,167건 +0.5R / 156건 +0.5R (깊은 급락에서는 +0.6R, 얕은 급락에서는 0.0 ~ +0.2R이라 거는 금액이 달라요). 최근 1년(2025년 12월 ~ 2026년 11월)의 큰 코인 13개에서는 v4.3이 609건에 거래당 +0.27R(승률 40%), v5.1이 101건에 +0.75R(승률 50%)였어요. v5.2는 신호가 같고 거는 금액만 달라서, 최대 낙폭을 똑같이 15%로 맞춘 한 해 수익이 안 쓴 코인 20개 63%에서 76%로, 큰 코인 13개 78%에서 88%로, 처음 보는 코인 20개 34%에서 39%로 올랐어요 (같은 과거 자료를 보며 고른 값이라 실제로 나아지는 폭은 이보다 작을 수 있어요). 파동은 고점 · 저점을 확인하는 봉 수를 조금만 바꿔도 이익이 줄어서, 실제 힘은 표의 절반쯤으로 보라고 적혀 있어요. 코인들이 BTC를 따라 같이 움직여 신호가 한꺼번에 나오니 건수보다 서로 다른 기회는 훨씬 적어요. 코인 하나에서는 한 해 7건 안팎이라 신호가 없는 날이 더 많은 것이 정상이에요. 과거 수치이며 투자 조언이 아니에요.',
    by:'업로드한 파인 스크립트 "통합 타점 v5.2"를 옮긴 것. v4.3에 있던 탑다운 · 스윕 롱/숏 · 되돌림 · 추세돌파 B급 신호와 ICT · 구조 · 와이코프 표시, 아침 점검은 원본이 뺐어요 (아침 점검은 스캐너의 "통합" 탭에 남아 있어요). 원본은 추세돌파를 하루의 마지막 봉이 끝날 때 미리 알리는데, 같은 값이라 여기서는 새 날(오전 9시)이 열리자마자 알려요. 진행 중인 4시간봉에서 체결 · 손절 · 익절에 닿은 것은 바로 보여 주고 알림은 봉이 마감되면 보내요. 차트 첫 봉 앞의 4시간봉 1,000개를 미리 받아 같이 계산해서, 과거 봉을 더 불러와도 이미 보이던 신호는 바뀌지 않아요.' } });
if(LC.indPick){ LC.indPick.PRESETS.push({ name:'내 지표 · 통합 타점', desc:'1시간봉이나 15분봉에 켜세요. 추세돌파 · 엘리엇 · 파동 · 투매 반등 신호와 상황판.', builtin:true, inds:[{ key:'UNI3' }] });
  const TG = LC.indPick.TAGS; ['내 지표', '타점', '엘리엇', '추세', '통합'].forEach(k => { TG[k] = [...(TG[k] || []), 'UNI3'] }) }
})();
