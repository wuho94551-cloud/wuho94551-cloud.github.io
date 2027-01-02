/* 내 지표: 통합 타점 v6.1 (UNI6). 업로드된 파인 스크립트 "통합 타점 v6.1 (상위 20개 · 장기 · 단기 · 초단기)"을 규칙 그대로 옮긴 것. v5.2(js/ind13.js)와는 규칙이 아예 달라서 따로 켜는 지표예요.
     장기 · 추세돌파 롱   어제 일봉이 그 앞 20일 최고가 위에서 마감했고 BTC가 100일 평균 위면, 새 날 첫 봉 시가에 롱. 일봉이 10일 최저가 아래로 마감하면 정리
     단기 · 4시간 롱/숏, 1시간 숏   48봉 박스를 이탈 → 3봉 안에 박스 안으로 되돌아옴 → 12봉쯤 안에 거래량을 싣고 다시 이탈 끝 너머로 마감하면 그 방향으로, 다음 봉 시가에
         20일 최저가(롱은 최고가)가 손절 거리의 1.5배 안이면 강한 신호, 아니면 약한 신호(흐린 라벨만)
     초단기 · 진입 확인 ●   15분봉 이하 차트에서, 강한 단기 신호 뒤 거래량 없이 되돌아온 봉
   계산은 세 조각이에요 (시험이 원본을 따로 옮겨 적은 tests/uni6ref.js와 견줘요):
     box    4시간봉 · 1시간봉마다: 이탈 · 되찾음 · 다시 이탈
     daysOf 날마다: 20일 최고가 · 최저가 등 어제까지 마감된 일봉 값
     sim    봉마다 차례로: 진입 · 절반 익절 · 손절 · 종료 · ●
   손절과 익절은 원본처럼 지금 차트의 봉으로 확인해요. 그래서 한 봉에서 손절과 익절에 모두 닿으면(손절을 먼저 쳐요) 차트의 봉에 따라 결과가 다를 수 있어요.
   원본과 다른 점: ① 차트 첫 봉 앞은 4시간봉 1,000개와 1시간봉 1,000개를 미리 받아 이어서 계산해요. 그래서 15분봉처럼 짧은 차트에서도 왼쪽 끝부터 신호와 들고 있던 포지션이 보여요
     ② 수량이 거래소 최소 주문보다 작으면 알려 줘요 */
(() => {
const { DEFS } = LC.IND, ONE = LC.IND.ONE_, { SH, nf, pct, fR } = ONE, { GY, WH, GR, RD, AQ, OR, HOT } = ONE.C;
const H1 = 3600, H4 = 14400, DAY = 86400, NA = NaN, PRE = 1000, LIME = '#9ccc65', SEC = { '1m':60, '3m':180, '5m':300, '15m':900, '30m':1800, '1h':3600, '2h':7200, '4h':14400, '6h':21600, '8h':28800, '12h':43200, '1d':86400 };   /* PRE = 차트 첫 봉 앞에 더 받는 봉 수 */
/* 원본이 정해 둔 값 */
const K1 = 3, K2 = 12, DEP = .5, HMIN = 1, HMAX = { 4: 15, 1: 8 }, BUF = .25, AMIN = .05, ELO = .25, EHI = .5, EBAR = 6, EVOL = .7;
const LIST = 'BTC,ETH,SOL,ZEC,XRP,HYPE,DOGE,BNB,PEPE,NEAR,SUI,ADA,WLD,ENA,TAO,LINK,UNI,AVAX,PUMP,TRUMP';
const fin = x => x != null && isFinite(x), dayOf = t => Math.floor(t / DAY), wkOf = t => { const d = new Date(t * 1000).getUTCDay(); return d === 0 || d === 6 };
const kst = t => { const d = new Date((t + 32400) * 1000); return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${d.toISOString().slice(11, 16)}` };   /* 한국 시간 */
/* 이 봉까지 최근 n개 가운데 가장 큰 값(s = 1) · 가장 작은 값(s = −1). n개가 안 되면 NaN */
const win = (a, n, s) => { const o = new Array(a.length).fill(NA), q = []; for(let i = 0, h = 0; i < a.length; i++){ while(q.length > h && (a[q[q.length - 1]] - a[i]) * s <= 0) q.pop(); q.push(i); if(q[h] <= i - n) h++; if(i >= n - 1) o[i] = a[q[h]] } return o };
const avg = (a, n) => a.map((_, i) => { if(i < n - 1) return NA; let s = 0; for(let k = i - n + 1; k <= i; k++) s += a[k]; return s / n });
const lastLE = (B, t) => { let a = 0, b = B.length - 1, r = -1; while(a <= b){ const m = (a + b) >> 1; if(B[m].time <= t){ r = m; a = m + 1 } else b = m - 1 } return r };
/* 봉들을 len초짜리로 묶어요. 앞이 잘린 첫 묶음은 버려요 */
const group = (A, len) => { const out = []; let q = null; for(const b of A){ const t = b.time - b.time % len; if(!q || q.time !== t){ if(!q && b.time !== t && !b.first) continue; q = { time: t, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume || 0 }; out.push(q) } else { if(b.high > q.high) q.high = b.high; if(b.low < q.low) q.low = b.low; q.close = b.close; q.volume += b.volume || 0 } } return out };

/* ── 박스 이탈 → 되찾음 → 다시 이탈 ── F = 4시간봉이나 1시간봉. 위쪽(롱, s = 1)과 아래쪽(숏, s = −1)은 부호만 바꾼 같은 계산이라, 가격에 s를 곱해서 한 번에 적어요.
   봉마다의 결과: sg 신호(1 롱 · −1 숏 · 0 없음) · sr 손절 기준이 되는 반대쪽 끝 · lv 다시 이탈한 가격 · eg 박스 끝 · zt 처음 이탈한 봉의 시각 · a ATR(14) · rv 거래량 배수 · c 종가
     U, D 위 · 아래의 지금 상태 [0 없음 · 1 이탈함 · 2 되찾음, 이탈 끝의 가격, 이탈한 봉의 시각] · hh, ll 이 봉까지의 박스 */
const box = (F, n, hMax) => { const hh = win(F.map(b => b.high), n, 1), ll = win(F.map(b => b.low), n, -1), at = ONE.atr(F, 14), vs = avg(F.map(b => b.volume), 20), M = [1, -1].map(s => ({ s, p: 0, t: NA, b: NA, x: NA, y: NA, i: 0, r: 0, z: null }));
  return F.map((b, i) => { const top = i ? hh[i - 1] : NA, bot = i ? ll[i - 1] : NA, vp = i ? vs[i - 1] : NA, o = { sg: 0, sr: NA, lv: NA, eg: NA, zt: null, a: at[i], rv: vp > 0 ? b.volume / vp : 0, c: b.close, hh: hh[i], ll: ll[i] };
    if(fin(top) && fin(bot) && fin(at[i])){ const bh = top - bot, hp = bh / bot * 100, ok = hp >= HMIN && hp <= hMax;
      for(const m of M){ const s = m.s, hi = s > 0 ? b.high : -b.low, lo = s > 0 ? b.low : -b.high, cl = s * b.close, T = s > 0 ? top : -bot, B = s > 0 ? bot : -top; let hit = false;   /* hi = 이탈하는 쪽 끝, lo = 반대쪽 끝 */
        if(m.p === 1){ m.x = Math.max(m.x, hi); m.y = Math.min(m.y, lo); if(m.x > m.t + DEP * (m.t - m.b) || i - m.i >= K1) m.p = 0; else if(cl < m.t){ m.p = 2; m.r = i } }
        else if(m.p === 2){ m.y = Math.min(m.y, lo); if(cl > m.x){ Object.assign(o, { sg: s, sr: s * m.y, lv: s * m.x, eg: s * m.t, zt: m.z }); m.p = 0; hit = true } else if(i - m.r > K2 || cl < m.b) m.p = 0 }
        if(m.p === 0 && !hit && ok && hi > T && hi <= T + DEP * bh){ m.p = 1; m.t = T; m.b = B; m.x = hi; m.y = lo; m.i = i; m.z = b.time; if(cl < T){ m.p = 2; m.r = i } } } }
    o.U = [M[0].p, M[0].x, M[0].z]; o.D = [M[1].p, -M[1].x, M[1].z]; return o }) };

/* ── 날마다 ── 일봉 k번째 날에 쓰는 값. 모두 어제까지 마감된 값이라 지난 표시가 바뀌지 않아요.
   cl 어제 종가 · hiP 그제까지의 최고가(돌파 기준) · hiN 어제까지 · loP, loN 정리 기준의 최저가도 같게 · atr 20일 평균 변동폭 · r30 30일 수익률 · rlo, rhi 강한 신호를 가르는 20일 최저가 · 최고가 */
const daysOf = (D, o) => { const h = D.map(b => b.high), l = D.map(b => b.low), hh = win(h, o.entN, 1), ll = win(l, o.exN, -1), rl = win(l, o.refN, -1), rh = win(h, o.refN, 1), a = avg(D.map((b, i) => i ? Math.max(b.high - b.low, Math.abs(b.high - D[i - 1].close), Math.abs(b.low - D[i - 1].close)) : b.high - b.low), 20), g = (x, i) => i >= 0 ? x[i] : NA;
  return D.map((_, k) => ({ cl: k ? D[k - 1].close : NA, hiP: g(hh, k - 2), hiN: g(hh, k - 1), loP: g(ll, k - 2), loN: g(ll, k - 1), atr: g(a, k - 1), r30: k >= 31 ? D[k - 1].close / D[k - 31].close - 1 : NA, rlo: g(rl, k - 1), rhi: g(rh, k - 1) })) };
/* BTC 일봉 → 그날 쓰는 { cl 어제 종가, ma 100일 평균, up 그 위인지 } */
const btcOf = BD => { const m = avg(BD.map(b => b.close), 100), memo = new Map(); return d => { let x = memo.get(d); if(!x){ const k = lastLE(BD, d * DAY - 1), ma = k < 0 ? NA : m[k], cl = k < 0 ? NA : BD[k].close; x = { cl, ma, up: ma > 0 && cl > ma }; memo.set(d, x) } return x } };

/* ── 봉마다 차례로 ── A = 봉 (앞부분은 미리 받은 4시간봉 · 1시간봉, 뒤는 차트의 봉), sec(i) = 그 봉의 길이, btc = btcOf(…), o = 설정. 마지막 봉은 진행 중이라 봉이 마감돼야 정해지는 일(기한 · ●)은 미뤄요.
   포지션 q = { k 0 추세돌파 · 1 4시간 · 2 1시간, d, wk 약한 신호, e, s0 처음 손절, s 지금 손절, rk, t1 절반 익절, t2 나머지 익절, real 챙긴 R, rem 남은 몫, took 절반 익절했는지, i 들어간 봉, at 그 봉, end 기한(초), e2 ●를 받는 마지막 때, bs 신호 봉의 길이, x 신호의 까닭, out { i, xp, R, ev } }
     ev 끝난 까닭: 1 손절 · 2 본전 · 3 익절 · 4 기한 · 5 추세 끝
   소식 = { a: in 진입 · tp 절반 익절 · end 종료 · rdy 준비 · mk ●, i, q, now 봉이 열리자마자 정해진 일 } */
function sim(A, sec, btc, o){
  const n = A.length, DB = group(A, DAY), D = daysOf(DB, o), dIx = new Map(DB.map((b, i) => [dayOf(b.time), i])), T = { 4: { len: H4, k: 1 }, 1: { len: H1, k: 2 } }, P = { T: null, 4: null, 1: null, W: null }, done = [], evs = [], marks = [], S = new Array(n), slots = ['T', '4', '1', 'W'];
  for(const w of [4, 1]){ const x = T[w], i0 = A.findIndex((_, i) => sec(i) <= x.len && x.len % sec(i) === 0); x.i0 = i0 < 0 ? n : i0; x.F = i0 < 0 ? [] : group(A.slice(i0), x.len); x.R = box(x.F, o.boxN, HMAX[w]); x.j = -1; x.ar = 0 }
  const vol = A.map(b => b.volume || 0), held = d => slots.slice(0, 3).some(k => P[k] && P[k].d === d); let day = null, Y = { r30: NA }, r30 = NA, was = false;
  const open = (i, slot, q) => { const e = A[i].open, rk = (e - q.s) * q.d, x = { ...q, e, s0: q.s, rk, t1: q.r1 ? e + q.d * q.r1 * rk : NA, t2: q.r2 ? e + q.d * q.r2 * rk : NA, real: 0, rem: 1, took: false, i, at: null, mk: -1, t: A[i].time }; P[slot] = x; evs.push({ a:'in', i, q: x, now: true }) };
  const end = (i, slot, ev, xp) => { const q = P[slot]; q.out = { i, xp, ev, R: q.real + q.rem * (xp - q.e) * q.d / q.rk - o.fee / 100 * q.e / q.rk }; done.push(q); evs.push({ a:'end', i, q, now: ev === 5 }); P[slot] = null };
  for(let i = 0; i < n; i++){ const b = A[i], live = i === n - 1, dd = dayOf(b.time), nd = day != null && dd !== day, r0 = r30; if(dd !== day){ day = dd; Y = D[dIx.get(dd)] || { r30: NA } } const B = btc(dd), up = !o.useBtc || B.up; r30 = Y.r30;
    /* ① 장기: 새 날의 첫 봉 시가에. 포지션을 들고 있던 날의 돌파는 신호로 치지 않아요 */
    if(nd){ const w = was; if(P.T && Y.cl < Y.loP) end(i, 'T', 5, b.open);
      else if(!P.T && !w && o.useT && Y.cl > Y.hiP && Y.atr > 0 && up) open(i, 'T', { k: 0, d: 1, wk: false, s: b.open - o.atrK * Y.atr, r1: o.tMode === 1 ? 1 : 0, r2: 0, end: null, e2: null, bs: DAY, x: { hi: Y.hiP, cl: Y.cl } }); was = !!P.T }
    /* ② 단기: 새 4시간봉 · 1시간봉이 열리면, 막 마감된 봉에서 난 신호를 이 시가에 */
    const fresh = {}; for(const w of [4, 1]){ const x = T[w]; if(i < x.i0) continue; const t = b.time - b.time % x.len; let nw = false; while(x.j + 1 < x.F.length && x.F[x.j + 1].time <= t){ x.j++; nw = x.j > 1 } fresh[w] = nw; const g = x.j > 0 ? x.R[x.j - 1] : null; x.g = g;
      if(!nw || !g.sg || !(g.a / g.c * 100 >= AMIN) || (o.useDir && !(r0 * g.sg > 0)) || (o.useWk && wkOf(b.time)) || !(g.rv >= o.volX) || !(w === 4 ? (g.sg > 0 ? o.onL4 : o.useS4) : g.sg < 0 && o.useS1)) continue;
      const d = g.sg, s = g.sr - d * BUF * g.a, rk = (b.open - s) * d; if(!(rk > 0) || (o.skipOp && held(-d))) continue;
      const ref = d < 0 ? Y.rlo : Y.rhi, near = (ref - b.open) * d < o.refR * rk, slot = near ? String(w) : 'W'; if(P[slot] || (!near && !o.useWeak)) continue;
      open(i, slot, { k: x.k, d, wk: !near, s, r1: o.kMode === 1 ? 1 : 0, r2: o.tp2R, end: b.time + o.maxB * x.len, e2: near ? b.time + EBAR * x.len : null, bs: x.len, x: { ...g, ref, r30: r0 } }) }
    /* 손절(먼저) → 절반 익절 → 나머지 익절 → 기한 */
    for(const c of slots){ const q = P[c]; if(!q) continue; const L = q.d > 0, adv = L ? b.low : b.high, fav = L ? b.high : b.low, far = (a, b) => L ? Math.max(a, b) : Math.min(a, b), near = (a, b) => L ? Math.min(a, b) : Math.max(a, b);
      if((adv - q.s) * q.d <= 0){ end(i, c, q.took ? 2 : 1, near(q.s, b.open)); continue }
      if(!q.took && (fav - q.t1) * q.d >= 0){ const h = far(q.t1, b.open); q.real += .5 * (h - q.e) * q.d / q.rk; q.rem = .5; q.took = true; q.at = i; q.s = far(q.s, q.e); evs.push({ a:'tp', i, q, xp: h }) }
      if((q.took || !fin(q.t1)) && (fav - q.t2) * q.d >= 0) end(i, c, 3, far(q.t2, b.open)); else if(q.end && !live && b.time + sec(i) >= q.end) end(i, c, 4, b.close) }
    /* ③ ●: 강한 단기 신호 뒤, 거래량 없이 되돌아온 봉. 신호 봉 하나에 한 번만 */
    if(o.useE && !live && sec(i) <= 900 && i >= 20 && sec(i - 20) === sec(i)){ let v = 0; for(let j = i - 20; j < i; j++) v += vol[j]; v /= 20; if(v > 0 && vol[i] < EVOL * v) for(const c of ['4', '1']){ const q = P[c]; if(!q || lateOf(q, b.close, b.time + sec(i)) !== 1 || !((b.close - b.open) * q.d < 0)) continue; const m = Math.floor((b.time - q.t) / q.bs); if(m > q.mk){ q.mk = m; marks.push({ i, d: q.d, q }); evs.push({ a:'mk', i, q }) } } }
    /* 준비: 되찾은 뒤 다시 이탈을 기다리는 중 (1 롱 · −1 숏), 이탈해서 되돌아오는지 보는 중 (2 위 · −2 아래) */
    for(const w of [4, 1]){ const x = T[w], g = i >= x.i0 ? x.g : null, dir = d => !o.useDir || Y.r30 * d > 0, l = w === 4 && o.onL4 && dir(1), s = (w === 4 ? o.useS4 : o.useS1) && dir(-1), a = !g || P[w] ? 0 : l && g.U[0] === 2 ? 1 : s && g.D[0] === 2 ? -1 : l && g.U[0] === 1 ? 2 : s && g.D[0] === 1 ? -2 : 0; if(fresh[w] && Math.abs(a) === 1 && a !== x.ar) evs.push({ a:'rdy', i, now: true, w, d: a, p: a > 0 ? g.U[1] : g.D[1] }); x.ar = a }
    S[i] = { hi: o.useT && !P.T && up ? Y.hiN : i >= T[4].i0 && o.onL4 && Y.r30 > 0 ? Y.rhi : NA, lo: i >= T[4].i0 && Y.r30 < 0 && (o.useS4 || (o.useS1 && i >= T[1].i0)) ? Y.rlo : NA, ex: o.useT && P.T ? Y.loN : NA } }
  return { done, evs, marks, P, S, Y, B: day == null ? { up: false } : btc(day), T } }
/* 신호를 늦게 봤을 때 (x = 지금 가격, t = 지금): 0 해당 없음 · 1 들어가도 됨 · 2 되돌림이 깊음 · 3 너무 멀리 감 · 4 오래됨 · 5 이미 절반 익절 */
function lateOf(q, x, t){ if(!q || !q.e2) return 0; const r = (x - q.e) * q.d / q.rk; return q.took ? 5 : t > q.e2 ? 4 : r < -ELO ? 2 : r > EHI ? 3 : 1 }

/* ── 글 ── */
const nmOf = q => q.k === 0 ? '추세돌파 롱' : `${q.k === 1 ? '4시간' : '1시간'} ${q.d > 0 ? '롱' : '숏'}${q.wk ? ' (약)' : ''}`, tfN = k => k === 1 ? '4시간봉' : '1시간봉', keyOf = q => q.wk ? 'W' : q.k === 0 ? 'T' : q.k === 1 ? (q.d > 0 ? 'L4' : 'S4') : 'S1';
/* 원본에 적힌 성적 (왕복 0.11%를 뺀 값): [자주 이기게, 크게 먹기]마다 지금 상위 20개 2020 ~ 24년 / 2025 ~ 26년, 해마다 그때의 상위 20개 */
const HIST = { T:[['335번 56% +0.82R', '148번 64% +0.52R', '55% +0.35R', '66% +0.27R'], ['281번 41% +2.35R', '135번 39% +0.78R', '36% +0.99R', '37% +0.14R']], L4:[['93번 67% +0.39R', '60번 65% +0.43R', '72% +0.52R', '59% +0.30R'], ['89번 45% +0.58R', '60번 47% +0.66R', '48% +0.67R', '42% +0.47R']],
  S4:[['97번 68% +0.42R', '76번 57% +0.34R', '62% +0.28R', '56% +0.29R'], ['96번 46% +0.52R', '74번 45% +0.58R', '43% +0.44R', '42% +0.50R']], S1:[['226번 63% +0.38R', '180번 65% +0.36R', '59% +0.27R', '65% +0.37R'], ['224번 44% +0.59R', '178번 47% +0.54R', '40% +0.43R', '45% +0.55R']], W:[['301번 54% +0.03R', '226번 56% +0.14R', '55% +0.06R', '54% +0.09R'], ['297번 36% +0.23R', '221번 36% +0.23R', '36% +0.25R', '35% +0.18R']] };
const histT = (k, m) => { const x = HIST[k][m - 1]; return `원본 백테스트 (이긴 비율과 평균, 수수료 뒤)\n지금 상위 20개 코인: 2020 ~ 24년 ${x[0]}, 2025 ~ 26년 ${x[1]}\n해마다 그때의 상위 20개: ${x[2]}, ${x[3]}` };
const OUT = ['', '손절', '남은 절반은 본전', '익절', '기한이 지남', '추세 끝'];

/* 차트의 코인이 목록에 있는지 ("1000PEPE"는 "PEPE"라고 적어도 돼요) */
const baseOf = s => { const b = String(s || '').toUpperCase().replace(/^(KRW|USDT|BTC)-/, '').replace(/[-_/]?(PERP|SWAP)$/, ''), c = b.replace(/[-_/]?(USDT|USDC|BUSD|USD|KRW)$/, '') || b; return c.replace(/^1000(000)?(?=.)/, '') };
const inList = (sym, list) => { const L = String(list || '').toUpperCase().split(/[\s,·;/]+/).filter(Boolean); return (L.length ? L : LIST.split(',')).some(x => baseOf(x) === baseOf(sym)) };
/* 설정 → 계산에 쓸 값 */
const optOf = (p, sym) => { const on = k => +p[k] !== 0, num = (k, lo) => { const x = +p[k]; return fin(x) && p[k] !== '' ? Math.max(lo, x) : P[k] }, int = (k, lo) => Math.round(num(k, lo)), top = +p.cg === 1 || (+p.cg !== 2 && inList(sym, p.list));
  return { top, useT: on('useT'), onL4: on('useL4') && (top || on('outL4')), useS4: on('useS4'), useS1: on('useS1'), useWeak: on('useWeak'), useE: on('useE'), tMode: +p.tMode === 2 ? 2 : 1, kMode: +p.kMode === 2 ? 2 : 1, entN: int('entN', 5), exN: int('exN', 3), atrK: num('atrK', .5), useBtc: on('useBtc'), refR: num('refR', 0), refN: int('refN', 5), boxN: int('boxN', 20), volX: num('volX', 0), useDir: on('useDir'), useWk: on('useWk'), skipOp: on('skipOp'), tp2R: num('tp2R', 1.5), maxB: int('maxB', 10), fee: num('fee', 0) } };

/* c = 차트 봉 (마지막은 진행 중인 봉), pre = { rows 차트 앞의 봉들 [[봉 길이, 봉들], …], st 상태('ok' · 'wait' · 'bad') } */
function core(c, p, v, pre = { rows: [], st: 'ok' }){
  const n = c.length, cs = (v && SEC[v.tf]) || (n > 1 ? c[1].time - c[0].time : H1), only = (t, st) => ({ x: [], _sh:{ panel:[['통합 타점 v6.1', t, GY]] }, _st: st });
  if(cs > DAY) return only('일봉보다 큰 차트에서는 나오지 않아요. 15분봉에서 보는 것이 가장 좋아요', { bad:'봉' }); if(n < 2) return only('봉이 모자라요', { bad:'봉' });
  const on = k => +p[k] !== 0, mk = v && v.market === 'spot' ? 'spot' : 'futures', sym = (v && v.sym) || '', px = ONE.pxOf(v), o = optOf(p, sym), ok4 = cs <= H4 && H4 % cs === 0, ok1 = cs <= H1 && H1 % cs === 0;
  /* 앞 봉과 잇기: 긴 봉부터 차례로, 다음 봉이 시작하는 곳까지만. 차트가 긴 봉 중간에서 시작하면 그 봉까지는 미리 받은 봉으로 계산해요 */
  const A = [], cut = []; let skip = 0; { const R = pre.rows.filter(x => x[1].length); R.forEach(([s, L], j) => { const nx = R[j + 1], to = nx ? nx[1].find(b => b.time % s === 0) : null, lim = nx ? (to ? to.time : Infinity) : Infinity, last = A.length ? A[A.length - 1].time + cut[cut.length - 1][0] : -Infinity; cut.push([s, A.length]); L.forEach(b => { if(b.time < lim && b.time >= last) A.push(b) }) });
    const t = A.length ? A[A.length - 1].time + cut[cut.length - 1][0] : -Infinity; while(skip < n - 1 && c[skip].time < t) skip++ }
  const off = A.length - skip; cut.push([cs, A.length]); for(let i = skip; i < n; i++) A.push(c[i]); if(pre.rows.length && pre.rows[0][1].length < PRE && pre.st === 'ok') A[0] = { ...A[0], first: true };   /* 상장 첫 봉까지 다 있으면, 하루나 4시간 중간에 시작한 첫 묶음도 온전한 봉이에요 */
  const sec = i => { let s = cs; for(let j = cut.length - 1; j >= 0; j--) if(i >= cut[j][1]){ s = cut[j][0]; break } return s }, N = A.length, last = N - 1, tL = c[n - 1].time, t0 = c[0].time, day0 = dayOf(tL) * DAY;
  /* BTC 일봉 (100일 평균이 첫 봉에서도 나오게 그만큼 앞부터) */
  let miss = pre.st === 'wait', BD = []; const f = LC.IND.span; if(o.useBtc && f){ const from = A[0].time - 105 * DAY; BD = f('futures', 'BTCUSDT', '1d', v, 1000, from, day0); if(BD == null || (BD.length && f.miss('futures', 'BTCUSDT', '1d', from, v) && !f.fail('futures', 'BTCUSDT', '1d', v))) miss = true; if(BD == null){ if(v && !v.updateInds) return only('BTC 일봉을 받는 중…', { wait: true }); BD = [] } }
  const noBtc = o.useBtc && !BD.length, fresh = !o.useBtc || (BD.length > 0 && BD[BD.length - 1].time >= day0), X = sim(A, sec, btcOf(BD), o), { P: Q, Y, B } = X, cl = c[n - 1].close, tEnd = tL + cs, now = Math.min(Date.now() / 1000, tEnd);
  const usd = q => +p.equity * +p.riskP / 100 * (o.top ? 1 : +p.outMul) * (q.wk ? +p.wkMul : 1), qty = q => ONE.amount(usd(q), q, p, sym, mk), ix = i => i - off, T = i => A[i].time, share = (a, b) => `${px(a)} (${pct((a / b.e - 1) * 100, 2)})`;

  /* ── 상자 · 선 · 라벨 ── */
  const boxes = [], lines = [], texts = [], sig = new Array(n).fill(0), at = i => Math.max(T(i), t0), tag = (i, below, text, bgc, bga, sz, tip, col = '#ffffff', a = 1) => { if(ix(i) >= 0) texts.push({ time: T(i), price: below ? A[i].low : A[i].high, up: !below, text, col, a, ...(bgc ? { bgc, bga } : {}), sz, tip }) };
  const why = q => { const x = q.x; if(q.k === 0) return `어제 일봉이 지난 ${o.entN}일 최고가 ${px(x.hi)} 위에서 마감했어요 (종가 ${px(x.cl)}).${o.useBtc ? '\nBTC도 100일 평균 위예요.' : ''}`; const L = q.d > 0, r = (x.ref - q.e) * q.d / q.rk, nmR = `${o.refN}일 ${L ? '최고가' : '최저가'} ${px(x.ref)}`;
    return `지난 ${o.boxN}봉 박스의 ${L ? '위' : '아래'} ${px(x.eg)}를 이탈했다가 (${kst(x.zt)}) 박스 안으로 되돌아온 뒤,\n${tfN(q.k)}이 이탈 ${L ? '고점' : '저점'} ${px(x.lv)} ${L ? '위' : '아래'}에서 거래량 ${nf(x.rv, 1)}배로 다시 마감했어요.\n큰 흐름: 지난 30일 ${pct(x.r30 * 100)}\n${!fin(x.ref) ? `약한 신호: ${o.refN}일 자료가 모자라요` : r < 0 ? `강한 신호: 이미 ${nmR} ${L ? '위' : '아래'}예요` : q.wk ? `약한 신호: ${nmR}가 아직 멀어요 (손절 거리의 ${nf(r, 1)}배)` : `강한 신호: ${nmR}가 바로 앞이에요 (손절 거리의 ${nf(r, 1)}배)`}` };
  const goal = q => q.k === 0 ? `${fin(q.t1) ? `\n절반 익절 ${share(q.t1, q)}, +1R. 남은 절반의 손절을 진입가로` : ''}\n나머지: 일봉이 지난 ${o.exN}일 최저가 아래로 마감하면 다음 날 정리` : `${fin(q.t1) ? `\n절반 익절 ${share(q.t1, q)}, +1R. 남은 절반의 손절을 진입가로\n나머지 익절` : '\n익절 (전부)'} ${share(q.t2, q)}, +${nf(o.tp2R, 1)}R\n기한 ${kst(q.end)} (그때까지 안 끝나면 종가에 정리)`;
  for(const q of [...X.done, ...Object.values(Q).filter(Boolean)]){ const z = q.out ? q.out.i : last; if(ix(z) < 0) continue; const L = q.d > 0, M = qty(q), nm = nmOf(q), past = histT(keyOf(q), q.k === 0 ? o.tMode : o.kMode), wa = q.wk ? .4 : 1, tx = q.wk ? '#d1d4dc' : '#ffffff';
    if(ix(q.i) >= 0 && !q.wk) sig[ix(q.i)] = q.d;
    tag(q.i, L, nm, L ? GR : RD, .95 * wa, q.wk ? 9 : 12, `${nm} 진입\n${why(q)}\n\n진입 ${px(q.e)}\n손절 ${share(q.s0, q)}${goal(q)}\n\n${M.t} (${nf(M.z * q.e, 0)} USDT어치), 손절 때 −${nf(M.u, 2)} USDT${M.w}${o.top ? '' : '\n상위 20개 목록 밖이라 위험을 줄였어요'}\n\n${past}`, tx);
    if(on('showLv') && !q.wk){ const x1 = at(q.i), x2 = i => i > q.i ? T(i) : T(q.i) + sec(q.i), rE = x2(q.at == null ? z : q.at), g = fin(q.t2) ? q.t2 : q.t1, gE = q.k === 0 && q.at != null ? rE : x2(z), box = (t2, a, b, col, al) => { if(t2 > x1) boxes.push({ t1: x1, t2, hi: Math.max(a, b), lo: Math.min(a, b), col, a: al }) }, seg = (t2, y, col, dash) => { if(t2 > x1) lines.push({ t1: x1, t2, p: y, col, w: 1, dash, a: .8 }) };
      box(rE, q.e, q.s0, RD, .16); if(fin(g)) box(gE, q.e, g, GR, .12); seg(x2(z), q.e, '#b2b5be'); if(fin(q.t1) && fin(q.t2)) seg(rE, q.t1, AQ, true) }
    if(on('showSt') && !q.wk && q.k && T(q.i) > t0) boxes.push({ t1: Math.max(q.x.zt, t0), t2: T(q.i), hi: Math.max(q.x.sr, q.x.lv), lo: Math.min(q.x.sr, q.x.lv), col: OR, a: .12, border: true, ba: .65 });
    if(q.at != null && !q.wk) tag(q.at, !L, '절반 익절', AQ, .75, 9, `${nm} +1R (${px(q.t1)})에 닿음\n절반을 정리하고 남은 절반의 손절을 진입가 ${px(q.e)}로 옮겨요`, '#000000');
    if(q.out){ const w = q.out; tag(w.i, !L, fR(w.R), w.R > 0 ? '#00897b' : '#b0413e', .95 * wa, 9, `${nm} 종료 (${w.ev === 3 && q.took ? '나머지 익절' : OUT[w.ev]}${w.ev > 3 ? '. 남은 물량을 시장가로 정리' : ''})\n진입 ${px(q.e)} (${kst(q.t)}) · 정리 ${px(w.xp)}\n${fR(w.R)} = ${w.R >= 0 ? '+' : '−'}${nf(Math.abs(M.u * w.R), 2)} USDT (수수료 포함)`, tx) } }
  X.marks.forEach(m => tag(m.i, m.d > 0, '●', null, 0, 10, `${nmOf(m.q)} 진입 확인\n진입가 근처까지 거래량 없이 되돌아온 봉이에요. 신호를 늦게 봤다면 여기서 들어가도 돼요.\n손절 ${px(m.q.s0)}`, m.d > 0 ? GR : RD));
  /* 20일 최고가 · 최저가와 추세돌파 정리선 */
  const pl = { t: c.map(b => b.time), paths: [] }; if(on('showLT')) for(const [k, col, w] of [['hi', LIME, 1], ['lo', RD, 1], ['ex', OR, 2]]){ const a = c.map((_, i) => i >= skip ? X.S[i + off][k] : NA); if(a.some(fin)) pl.paths.push({ v: a, col, w, kind:'step', a: k === 'ex' ? .8 : .65 }) }
  /* 준비 선: 다음 타점이 나올 가격 */
  const ar = w => X.T[w].ar || 0, arP = w => { const a = ar(w), g = X.T[w].g; return a > 0 ? g.U : g.D }, rdT = (w, d, y) => `${px(y)} ${d > 0 ? '위' : '아래'}에서 ${w === 4 ? '4시간봉' : '1시간봉'} 마감 + 거래량이면 ${d > 0 ? '롱' : '숏'}`;
  if(on('showAr')) for(const w of [4, 1]) if(Math.abs(ar(w)) === 1){ const [, y, z] = arP(w); lines.push({ t1: Math.max(z, t0), t2: tL + 8 * cs, p: y, col: OR, w: w === 4 ? 2 : 1, dash: true, label: rdT(w, ar(w), y), end: true }) }

  /* ── 상황판 ── 첫 줄만 봐도 지금 할 일을 알 수 있게 */
  const L3 = [Q.T, Q[4], Q[1]].filter(Boolean), inN = L3.filter(q => q.i === last), out = X.evs.filter(e => e.a === 'end' && !e.q.wk && ((e.i === last && e.now) || (e.i === last - 1 && e.q.out.ev === 4))), rdy = [4, 1].some(w => Math.abs(ar(w)) === 1), ph = [], row = (a, t, col) => ph.push([a, t, col]), gr = q => (cl - q.e) * q.d / q.rk;
  row('지금', out.length ? `${out.map(e => nmOf(e.q)).join(' · ')}: 남은 물량을 지금 시장가로 정리 (${OUT[out[0].q.out.ev]})` : inN.length ? `새 타점: ${inN.map(q => `${nmOf(q)} · 지금 시장가 · 손절 ${px(q.s)} · ${qty(q).t}${qty(q).w}`).join(' / ')}` : L3.length ? `보유 중: ${L3.map(nmOf).join(' · ')}` : rdy ? '준비 중 (주황 선을 보세요)' : Q.W ? `약한 신호만 있음: ${nmOf(Q.W)}` : '할 일 없음. 기다리기', out.length || inN.length ? HOT : L3.length ? WH : rdy ? OR : GY);
  const wkd = wkOf(now), long = Y.r30 > 0; row('큰 흐름', !fin(Y.r30) ? '30일 자료가 모자라요' : `30일 ${pct(Y.r30 * 100)}, 단기는 ${!o.useDir ? '롱 · 숏' : long ? '롱만' : '숏만'} · BTC는 100일 평균 ${noBtc ? '자료 없음' : o.useBtc ? (B.up ? '위' : '아래') : '안 봄'} · ${o.top ? '상위 20개' : `목록 밖이라 위험 ${nf(+p.outMul, 2)}배`}`, !fin(Y.r30) ? GY : long ? GR : RD);
  const hold = q => `${q.d > 0 ? '롱' : '숏'} 보유 ${fR(gr(q))} · 진입 ${px(q.e)} · 손절 ${px(q.s)}${q.took ? ' (본전)' : ''}${!q.took && fin(q.t1) ? ` · 절반 익절 ${px(q.t1)}` : ''}${fin(q.t2) ? ` · ${fin(q.t1) ? '나머지' : '익절'} ${px(q.t2)}` : ''}`;
  const wait = w => { const four = w === 4, l = four && o.onL4, s = four ? o.useS4 : o.useS1, g = X.T[w].g, tf = four ? '4시간봉' : '1시간봉'; if(!l && !s) return '꺼 둠'; if(!g || !fin(g.hh) || !fin(Y.r30)) return '자료가 모자라요'; const dir = d => !o.useDir || Y.r30 * d > 0, L = l && dir(1), D = s && dir(-1), a = ar(w), hp = (g.hh - g.ll) / g.ll * 100, r = `${px(g.ll)} ~ ${px(g.hh)}`;
    return !L && !D ? '쉬는 중: 큰 흐름이 반대' : o.useWk && wkd ? '주말이라 쉬는 중' : Math.abs(a) === 1 ? `준비! ${rdT(w, a, arP(w)[1])}` : a ? `박스 ${a > 0 ? '위' : '아래'}로 이탈: 되돌아오는지 보는 중` : hp > HMAX[w] ? `쉬는 중: 박스가 너무 넓음 (${r})` : hp < HMIN ? `쉬는 중: 박스가 너무 좁음 (${r})` : `${[L && '롱', D && '숏'].filter(Boolean).join(' · ')} 기다림 (박스 ${r})` };
  row('장기 · 추세돌파', Q.T ? `${hold(Q.T)} · 정리선 ${px(Y.loN)}` : !o.useT ? '꺼 둠' : noBtc ? (miss ? 'BTC 일봉을 받는 중…' : 'BTC 일봉을 못 받았어요. 잠시 뒤 다시 받아요') : o.useBtc && !B.up ? '쉬는 중: BTC가 100일 평균 아래' : fin(Y.hiN) ? `일봉이 ${px(Y.hiN)} 위에서 마감하면 롱` : '자료가 모자라요', Q.T ? GR : WH);
  row('단기 · 4시간', !ok4 ? '4시간봉 이하 차트에서 나와요' : Q[4] ? hold(Q[4]) : wait(4), Q[4] ? (Q[4].d > 0 ? GR : RD) : Math.abs(ar(4)) === 1 ? OR : WH); row('단기 · 1시간', !ok1 ? '1시간봉 이하 차트에서 나와요' : Q[1] ? hold(Q[1]) : wait(1), Q[1] ? RD : Math.abs(ar(1)) === 1 ? OR : WH);
  const q1 = Q[1] || Q[4], la = lateOf(q1, cl, now), lg = q1 && fR(gr(q1)); row('초단기 · 진입', la === 1 ? `지금 들어가도 되는 자리 (진입가에서 ${lg})` : la === 2 ? `되돌림이 깊음 (${lg}): 새로 들어가지 않기` : la === 3 ? `이미 멀리 감 (${lg}): 따라가지 않기` : la === 4 ? '신호가 오래됨: 새로 들어가지 않기' : la === 5 ? '이미 절반 익절: 새로 들어가지 않기' : Q.W ? `약한 신호에는 안 나옴 (${fR(gr(Q.W))} · 손절 ${px(Q.W.s)})` : cs > 900 ? '●는 15분봉 이하 차트에서 나와요' : '강한 신호가 나오면 들어가도 되는 자리인지 알려 줘요', la === 1 ? LIME : GY);
  const D1 = X.done.filter(q => ix(q.i) >= 0), rec = (nm, L) => L.length ? `${nm} ${L.length}번 중 ${L.filter(q => q.out.R > 0).length}승 ${fR(L.reduce((s, q) => s + q.out.R, 0) / L.length)}` : '', R = ['T', 'L4', 'S4', 'S1', 'W'].map((k, j) => rec(['추세돌파', '4시간 롱', '4시간 숏', '1시간 숏', '약한 신호'][j], D1.filter(q => keyOf(q) === k))).filter(Boolean); row(`기록 (차트 ${nf((tL - t0) / DAY, 0)}일, 평균)`, R.length ? R.join(' · ') : '끝난 타점 없음', R.length ? WH : GY);
  if(pre.st !== 'ok') row('과거 봉', pre.st === 'bad' ? '앞 봉을 못 받아서 왼쪽 앞부분의 타점이 빠졌을 수 있어요 (1분 뒤 다시 받아요)' : '받는 중이라 왼쪽 앞부분 타점은 곧 보여요', GY);
  const panel = on('showTb') ? ph : ph.slice(0, 1);

  /* ── 알림 ── 진입 · 추세 끝 · 준비는 봉이 열리자마자(_evo), 손절 · 익절 · 기한 · ●는 그 봉이 마감되면(_ev). 새 날의 BTC 일봉이 오기 전이면 잠깐(2분까지) 미뤄요 */
  const say = e => { const q = e.q; if(e.a === 'rdy') return `준비 | ${rdT(e.w, e.d, e.p)}`; const nm = nmOf(q); if(e.a === 'mk') return `${nm} 진입 확인 ● | ${px(A[e.i].close)} · 거래량 없는 되돌림`;
    if(e.a === 'in'){ const M = qty(q); return `★ ${nm} 진입 | ${px(q.e)} · 손절 ${px(q.s0)}${fin(q.t1) ? ` · 절반 익절 ${px(q.t1)}` : ''}${fin(q.t2) ? ` · ${fin(q.t1) ? '나머지' : '익절'} ${px(q.t2)}` : ''} · ${M.t}${M.w}` }
    return e.a === 'tp' ? `${nm} 절반 익절 | ${px(e.xp)} · 남은 절반의 손절을 진입가 ${px(q.e)}로` : `${nm} 종료 | ${px(q.out.xp)} · ${q.out.ev === 3 && q.took ? '나머지 익절' : OUT[q.out.ev]}${q.out.ev > 3 ? '. 남은 물량을 지금 시장가로 정리하세요' : ''} · ${fR(q.out.R)}` };
  const want = e => e.a === 'rdy' ? on('alRdy') : e.a === 'mk' ? on('alE') : on('useAl') && (!e.q.wk || on('alWk')), note = L => L.filter(want).map(e => ({ id: `${e.a}|${e.q ? keyOf(e.q) + '|' + e.q.t : e.w + '|' + e.d}|${T(e.i)}`, up: e.a === 'end' ? e.q.out.R > 0 : e.a === 'rdy' ? null : e.q.d > 0, msg: say(e) })), stop = miss || (!fresh && Date.now() / 1000 - tL < 120);
  const eN = stop ? [] : note(X.evs.filter(e => e.i === last - 1)), eO = stop ? [] : note(X.evs.filter(e => e.i === last && e.now)), head = '통합 타점 6.1 · ', tfK = q => q.k === 0 ? '1d' : q.k === 1 ? '4h' : '1h';
  return { x: [], _sh:{ panel, boxes, lines, texts, pl }, _sig: sig, _trades: D1.map(q => ({ nm: keyOf(q), d: q.d, e: q.e, rk: q.rk, R: q.out.R, t0: q.t, at: q.t, t: T(q.out.i), ev: q.out.ev, half: q.took })),
    _hist: () => D1.filter(q => !q.wk).map(q => ({ t0: q.t, t: T(q.out.i), tf: tfK(q), d: q.d, e: q.e, rk: q.rk, g: q.out.R + o.fee / 100 * q.e / q.rk, nm: nmOf(q), k: keyOf(q) })),
    _open: () => L3.map(q => ({ t0: q.t, tf: tfK(q), d: q.d, e: q.e, rk: q.rk, sl: q.s, tp: !q.took && fin(q.t1) ? q.t1 : fin(q.t2) ? q.t2 : null, f: !q.took && fin(q.t1) ? .5 : 1, ns: !q.took && fin(q.t1) ? q.e : null, st: q.took ? 1 : 0, rem: q.rem, got: q.real, end: q.end, cl: q.k === 0 ? Y.loN : null, k: keyOf(q), nm: nmOf(q) })),
    _ev: eN.length ? { t: T(last - 1), up: eN[eN.length - 1].up, msg: head + eN.map(e => e.msg).join(' / '), head, ev: eN } : null, _evo: eO.length ? { t: tL, head, ev: eO } : null, _st:{ wait: miss, pos: Object.values(Q).filter(Boolean), late: la, ar: [ar(4), ar(1)], top: o.top, X } } }

/* 차트에 켠 지표(다시 계산을 부를 수 있는 화면)만 앞 봉을 받아요: 1시간봉 이하 차트는 4시간봉과 1시간봉, 4시간봉까지는 4시간봉, 그보다 긴 차트는 같은 봉 */
function uni6(c, p, st, v){
  const cs = v && SEC[v.tf], live = !!(v && v.updateInds && v.candles && cs && (v.market === 'spot' || v.market === 'futures') && LC.IND.before && c.length > 1); if(!live) return core(c, p, v);
  const up = (t, s) => Math.ceil(t / s) * s, t0 = c[0].time, R = [], back = (tf, t) => { const r = ONE.back(v, tf, t, PRE); R.push(r); return r.rows };
  const L1 = cs <= H1 && H1 % cs === 0 ? back('1h', up(t0, H1)) : null, L4 = cs <= H4 && H4 % cs === 0 ? back('4h', up(t0, H4)) : null, rows = L4 ? [[H4, L4], ...(L1 ? [[H1, L1]] : [])] : [[cs, back(v.tf, t0)]];
  const s = R.some(r => r.st === 'wait') ? 'wait' : R.some(r => r.st === 'bad') ? 'bad' : 'ok';
  return LC.IND.keep(v, ['UNI6', v.market, v.sym, v.tf, c.length, t0, c[c.length - 1].time, LC.IND.histVer(v.sym), JSON.stringify(p)].join('|'), () => core(c, p, v, { rows, st: s })) }

const P = { equity:1000, riskP:.5, wkMul:.5, fee:.11, minUsd:0, useT:1, useL4:1, useS4:1, useS1:1, useWeak:1, useE:1, tMode:1, entN:20, exN:10, atrK:2, useBtc:1, kMode:1, refR:1.5, refN:20, boxN:48, volX:1.5, useDir:1, useWk:1, skipOp:1, tp2R:3, maxB:144, cg:0, list: LIST, outMul:.5, outL4:0, showTb:1, showLv:1, showSt:1, showAr:1, showLT:1, useAl:1, alWk:0, alRdy:0, alE:0 };
LC.IND.UNI6_ = { PRE, LIST, box, daysOf, btcOf, sim, group, optOf, inList, lateOf, nmOf, keyOf, core };   /* 시험이 써요 */
const LB = { equity:'내 계좌 크기 (USDT)', riskP:'타점 하나에 거는 위험 (계좌의 %)', wkMul:'약한 신호의 위험 배수', fee:'왕복 수수료 + 슬리피지 (%)', minUsd:'거래소 최소 주문 금액 (USDT, 0 = 자동: BTC 50 · ETH 20 · 나머지 5)', useT:'장기 · 추세돌파 롱 (일봉)', useL4:'단기 · 4시간 롱', useS4:'단기 · 4시간 숏', useS1:'단기 · 1시간 숏', useWeak:'약한 단기 신호도 흐리게 보이기', useE:'초단기 · 진입 확인 ● (15분봉 이하 차트, 강한 신호만)',
  tMode:'익절 방식', entN:'돌파 기준: 지난 며칠의 최고가', exN:'정리 기준: 지난 며칠의 최저가', atrK:'손절 폭 (일봉 ATR의 몇 배)', useBtc:'BTC가 100일 평균 위일 때만', kMode:'익절 방식', refR:'강한 신호: 20일 최저가 · 최고가가 손절 거리의 몇 배 안', refN:'강한 신호: 며칠의 최저가 · 최고가를 볼지', boxN:'박스 길이 (봉 수)', volX:'신호 봉의 거래량 (앞 20봉 평균의 몇 배, 0 = 안 봄)', useDir:'지난 30일 방향으로만', useWk:'평일에만 (UTC 기준)', skipOp:'반대 포지션이 열려 있으면 건너뛰기', tp2R:'마지막 익절 자리 (R)', maxB:'보유 기한 (신호 봉 수)',
  cg:'이 차트의 코인', list:'상위 20개 코인 (쉼표로 구분)', outMul:'목록 밖 코인의 위험 배수', outL4:'목록 밖 코인에서도 4시간 롱 받기', showTb:'상황판 전부 보기 (끄면 "지금" 한 줄만)', showLv:'손절 · 익절 구역', showSt:'되찾은 구간 (주황 상자)', showAr:'준비 선 (다음 타점이 나올 가격)', showLT:'20일 최고가 · 최저가와 추세돌파 정리선', useAl:'진입 · 절반 익절 · 종료 알림 (⋯ 메뉴에서 알림을 켜 두세요)', alWk:'약한 신호도 알림', alRdy:'준비 상태가 되면 알림', alE:'진입 확인 ●도 알림' };
DEFS.UNI6 = { label:'통합 타점 v6.1 (상위 20개 코인)', overlay:true, params: P, labels: LB, colors:['rgba(0,0,0,0)'], series:[{ key:'x', type:'line', name:'' }], fill: SH, title:() => '통합 타점 v6.1', calc: uni6, alert: r => r && r._ev ? r._ev : null, minAll: 0,
  ui:{ bool:['useT', 'useL4', 'useS4', 'useS1', 'useWeak', 'useE', 'useBtc', 'useDir', 'useWk', 'skipOp', 'outL4', 'showTb', 'showLv', 'showSt', 'showAr', 'showLT', 'useAl', 'alWk', 'alRdy', 'alE'], text:['list'], sel:{ tMode:[[1, '자주 이기게: +1R에 절반, 나머지는 추세 끝까지'], [2, '크게 먹기: 중간 익절 없이 추세 끝까지']], kMode:[[1, '자주 이기게: +1R에 절반, 나머지는 마지막 익절 자리에서'], [2, '크게 먹기: 마지막 익절 자리에서 전부']], cg:[[0, '자동 (목록에 있는지 보고 정함)'], [1, '항상 목록 안으로'], [2, '항상 목록 밖으로']] }, groups:[
    ['★ 받을 타점', ['useT', 'useL4', 'useS4', 'useS1', 'useWeak', 'useE'], '약한 신호는 20일 최저가(롱은 최고가)가 아직 먼 단기 신호예요. 2020 ~ 24년 301번 중 54%를 이겨 평균 +0.03R, 2025 ~ 26년 226번 중 56%에 +0.14R이라 흐린 라벨만 붙고 구역 · ● · 알림은 없어요.'],
    ['① 돈 관리', ['equity', 'riskP', 'wkMul', 'fee', 'minUsd'], '손절 한 번에 잃을 돈을 계좌의 몇 %로 할지예요. 강한 신호와 추세돌파를 20개 코인에서 모두 받으면 0.5%일 때 한꺼번에 걸린 위험이 많을 때 12 ~ 13%, 가장 큰 낙폭이 7 ~ 10%였어요. 연속 손실은 11 ~ 15번까지 나왔어요.'],
    ['② 장기 · 추세돌파', ['tMode', 'entN', 'exN', 'atrK', 'useBtc'], '"자주 이기게"는 2020 ~ 24년 56%에 평균 +0.82R, 2025 ~ 26년 64%에 +0.52R이었어요. "크게 먹기"는 41%에 +2.35R, 39%에 +0.78R이에요 (지금 상위 20개). 이득의 대부분은 드물게 나오는 큰 상승에서 나왔어요.'],
    ['③ 단기 · 이탈, 되찾음, 다시 이탈', ['kMode', 'refR', 'refN', 'boxN', 'volX', 'useDir', 'useWk', 'skipOp', 'tp2R', 'maxB'], '강한 신호 모두: "자주 이기게"는 2020 ~ 24년 416번 중 65%에 평균 +0.39R, 2025 ~ 26년 316번 중 63%에 +0.37R. "크게 먹기"는 45%에 +0.57R, 46%에 +0.57R이에요. 30일 방향 조건이 가장 중요했고, 박스를 24봉으로 줄이면 눈에 띄게 나빠졌어요. R은 진입가에서 손절가까지의 거리예요.'],
    ['④ 상위 20개 목록', ['cg', 'list', 'outMul', 'outL4'], '2026년 바이낸스 선물 거래대금 순서예요 (주식 · 원자재 제외). 한 해에 한두 번 그때의 순위로 고쳐 쓰세요. 목록 밖 코인에서는 위험을 절반으로 잡고 4시간 롱을 꺼요 (목록 밖이던 해의 4시간 롱은 2021 ~ 24년 −0.14R, 2025 ~ 26년 +0.04R).'],
    ['⑤ 화면 · 알림', ['showTb', 'showLv', 'showSt', 'showAr', 'showLT', 'useAl', 'alWk', 'alRdy', 'alE'], '초록 계단선은 20일 최고가, 빨강 계단선은 20일 최저가, 주황 계단선은 추세돌파를 들고 있을 때의 정리선(10일 최저가)이에요.']] } };
DEFS.UNI6.cat = '내 지표'; DEFS.UNI6.desc = '거래대금 상위 20개 코인용. 일봉 추세돌파 롱, 4시간 롱 · 숏과 1시간 숏(박스 이탈, 되찾음, 다시 이탈), 15분봉 이하의 진입 확인 ●까지 한 번에. 강한 신호와 약한 신호를 나눠 보여 줘요';
LC.IND.META.UNI6 = [DEFS.UNI6.cat, DEFS.UNI6.desc];
Object.assign(LC.IND.GUIDE, {
  UNI6:{ tf:'15분봉에서 보는 것이 가장 좋아요. 1시간봉에서는 ●가, 4시간봉에서는 ●와 1시간 숏이 빠지고, 일봉에서는 추세돌파만 나와요. 일봉보다 큰 차트에서는 나오지 않아요.',
    col:[[GR, '초록 라벨 = 롱 진입, 초록 상자 = 익절까지'], [RD, '빨간 라벨 = 숏 진입, 빨간 상자 = 손절까지 (절반 익절 전까지만)'], ['#787b86', '작고 흐린 "(약)" 라벨 = 약한 신호'], [AQ, '하늘색 점선 = +1R 절반 익절'], [OR, '주황 상자 = 이탈했다가 되찾은 구간, 주황 점선 = 준비 선 (이 너머에서 거래량을 싣고 마감하면 타점)'], [LIME, '초록 계단선 = 20일 최고가, 빨강 계단선 = 20일 최저가, 주황 계단선 = 추세돌파 정리선'], [GR, '● = 거래량 없이 되돌아온 봉. 신호를 늦게 봤을 때 들어가도 되는 자리']],
    sig:'라벨이 뜨면 그 봉의 시가에 들어가고 손절과 절반 익절 주문을 걸어요. +1R에 닿으면 절반을 정리하고 손절을 진입가로 옮겨요. 나머지는 단기면 +3R(또는 4시간 24일 · 1시간 6일의 기한), 추세돌파면 일봉이 10일 최저가 아래로 마감할 때까지예요. 원본 백테스트 (지금 상위 20개 코인, 왕복 0.11% 뺌): 추세돌파 2020 ~ 24년 335번 중 56%에 평균 +0.82R, 2025 ~ 26년 148번 중 64%에 +0.52R. 강한 단기 신호 416번 중 65%에 +0.39R, 316번 중 63%에 +0.37R. 지금 거래대금이 큰 코인을 골라 과거를 잰 값이라 좋게 나온 쪽이고, 해마다 그때의 상위 20개로 재면 추세돌파 +0.35R · +0.27R, 단기 +0.31R · +0.34R이에요. 최근 2년 추세돌파 이득은 ZEC 한 번이 절반을 넘어요. 열 번에 네 번쯤은 지고, 같은 날 여러 코인에서 함께 나와요. 실전 기록은 아직 없어요. 과거 수치이며 투자 조언이 아니에요.',
    by:'업로드한 파인 스크립트 "통합 타점 v6.1"을 옮긴 것. v5.2와는 규칙이 완전히 달라요. 둘을 같이 켜면 같은 코인에 겹쳐 들어갈 수 있으니 하나를 골라 쓰세요. 손절과 익절은 지금 보는 차트의 봉으로 확인해요. 4시간봉처럼 큰 봉 하나에서 손절과 익절에 모두 닿으면 손절로 쳐서, 같은 타점도 차트에 따라 결과가 다를 수 있어요.' } });
if(LC.indPick){ LC.indPick.PRESETS.push({ name:'내 지표 · 통합 타점 v6.1', desc:'거래대금 상위 20개 코인의 15분봉에서 켜세요. 일봉 추세돌파, 4시간 · 1시간 재이탈 타점과 진입 확인 ●.', builtin:true, inds:[{ key:'VOL' }, { key:'UNI6' }] });
  const TG = LC.indPick.TAGS; ['내 지표', '타점', '추세', '통합', '돌파', '박스'].forEach(k => { TG[k] = [...(TG[k] || []), 'UNI6'] }) }
})();
