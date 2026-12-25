/* 내 지표: 통합 알짜 타점 v1 (ALZ). 업로드된 파인 스크립트 "통합 알짜 타점 v1 (15분봉 차트용)"을 규칙 그대로 옮긴 것. 15분봉 차트에서만 계산하고, 두 타점 모두 롱이에요.
     ★ 급락 반등 A~D급   BTC가 급락한 구간에서 깊이 빠진 코인의 15분봉이 양봉으로 돌아서며 앞 봉 고가 위로 마감
     ◆ BTC 급등 따라 사기   15분봉 안의 5분봉 하나에서 BTC가 1.2% 넘게 급등했는데, 이 코인은 같은 5분 동안 그 절반도 못 오름
   신호 봉이 마감되면 다음 봉 시가에 들어가고 한 번에 하나만 들어요. ◆를 들고 있는데 ★가 나오면 그 시가에 갈아타요.
   계산은 세 조각이에요 (시험이 원본을 따로 옮겨 적은 tests/alzref.js와 견줘요):
     btcOf    BTC 15분봉마다: 24시간 수익률 · 4시간 RSI · 강한 급락 구간이 이어진 시간
     signals  이 코인의 봉마다: 어느 타점이 나왔는지
     run      그 신호로 진입 · 절반 익절 · 종료를 차례로
   원본과 다른 점: ① 차트 첫 봉 앞의 15분봉 1,500개를 미리 받아 같이 계산해서, 준비 구간 때문에 차트 왼쪽이 비지 않아요
     ② ◆에 필요한 이 코인의 5분봉은 BTC가 급등한 15분봉에서만 받아요 (다른 봉은 볼 필요가 없어요)
     ③ 상황판의 시장 · 이 코인 줄은 마감된 봉 기준이에요 (타점도 마감된 봉에서만 나와요) ④ 수량이 거래소 최소 주문보다 작으면 알려 줘요 */
(() => {
const { DEFS, rsiCalc } = LC.IND, { qWarn } = LC.IND.UNI3_;
const BAR = 900, H4 = 14400, DAY = 86400, WARM = 700, PRE = 1500;   /* WARM = 계산을 준비하는 봉 수 (이 앞에서는 타점을 내지 않아요), PRE = 차트 첫 봉 앞에 더 받는 봉 수 */
const GY = '#787b86', WH = '#e9ecf2', GR = '#26a69a', BL = '#2962ff', LB2 = '#5b8cff', RD = '#ef5350', AQ = '#00bcd4', OR = '#ff9800';
const SH = { kind:'shapes', key:'_sh', color:'#089981', color2:'#f23645', name:'롱 색 / 숏 색' };
const fin = x => x != null && isFinite(x), nf = (x, d) => { if(!fin(x)) return '-'; const s = String(+(+x).toFixed(d)); return s === '-0' ? '0' : s };
const sgn = (x, d) => { const t = nf(Math.abs(x), d); return (t === '0' ? '' : x > 0 ? '+' : '−') + t }, pct = (x, d = 1) => fin(x) ? sgn(x, d) + '%' : '-', fR = x => sgn(x, 2) + 'R';
/* 타점 번호: 1~4 = ★ 급락 반등 A~D급, 5 = ◆ BTC 급등 따라 사기. 손절 폭(ATR 배수)과 가장 오래 들고 있는 봉 수도 둘이 달라요 */
const NM = ['', '급락 반등 A급', '급락 반등 B급', '급락 반등 C급', '급락 반등 D급', 'BTC 급등 따라 사기'], mark = k => k < 5 ? '★' : '◆', nameOf = k => `${mark(k)} ${NM[k]} 롱`, tagOf = k => k < 5 ? `★ 급락 반등 ${' ABCD'[k]}` : '◆ 따라 사기';
const stopK = k => k < 5 ? 2 : 4, maxBars = k => k < 5 ? 96 : 192, hoursOf = k => maxBars(k) / 4;

/* 4시간봉 RSI(14)를 15분봉 종가로: 4시간의 마지막 15분봉이 마감될 때 그 종가를 넣어요. 그 봉이 없으면 다음 4시간의 첫 봉에서 넣어요 */
const rsi4 = c => { let pc = null, up = 0, dn = 0, n = 0, r = NaN, done = null;
  const put = x => { if(pc != null){ const u = Math.max(x - pc, 0), d = Math.max(pc - x, 0); n++;
      if(n > 14){ up = (up * 13 + u) / 14; dn = (dn * 13 + d) / 14 } else { up += u; dn += d; if(n === 14){ up /= 14; dn /= 14 } }
      if(n >= 14) r = dn === 0 ? 100 : 100 - 100 / (1 + up / dn) } pc = x };
  return c.map((b, i) => { const k = Math.floor(b.time / H4), p = i ? Math.floor(c[i - 1].time / H4) : k; if(p !== k && done !== p) put(c[i - 1].close); if((b.time + BAR) % H4 === 0){ put(b.close); done = k } return r }) };
const atr14 = c => { let r = 0; return c.map((b, i) => { const q = i ? c[i - 1].close : b.low, tr = i ? Math.max(b.high - b.low, Math.abs(b.high - q), Math.abs(b.low - q)) : b.high - b.low; if(i < 14){ r += tr; if(i < 13) return NaN; return r /= 14 } return r = (r * 13 + tr) / 14 }) };
/* BTC 15분봉 시각 → { ret 24시간 수익률(%), r4 4시간 RSI, age 강한 급락 구간이 시작된 뒤 지난 시간. 하루 넘게 끊기면 새 구간으로 세요 } */
const btcOf = B => { const M = new Map(), R = rsi4(B); let st = 0, lt = null; B.forEach((b, i) => { const ret = i < 96 ? NaN : (b.close / B[i - 96].close - 1) * 100, on = ret <= -7 || R[i] <= 25; if(on){ if(lt == null || b.time - lt > DAY) st = b.time; lt = b.time } M.set(b.time, { ret, r4: R[i], age: on ? (b.time - st) / 3600 : NaN }) }); return M };
/* 5분봉 → 15분봉 시각마다 그 안의 5분봉 수익률(%)들. 셋이 다 있는 15분봉만 판정에 써요 */
const by15 = F => { const M = new Map(); for(let j = 1; j < F.length; j++){ const t = F[j].time - F[j].time % BAR, r = (F[j].close / F[j - 1].close - 1) * 100, a = M.get(t); a ? a.push(r) : M.set(t, [r]) } return M };
const full = a => !!a && a.length === 3 && a.every(isFinite);
/* ◆ 조건을 채운 5분봉들 가운데 가장 큰 BTC 5분봉 수익률 (없으면 NaN). a = BTC, b = 이 코인 */
const lagged = (a, b) => { let f = NaN; if(full(a) && full(b)) a.forEach((x, j) => { if(x > 0 && b[j] < .5 * x && !(f >= x)) f = x }); return f };

/* 봉마다의 타점. at(i) = 그 봉의 BTC 값(btcOf), lag(i) = 그 봉의 ◆ 값(lagged), o = { grade 받을 등급(1 = A만 … 4 = 전부), useF, fx 기준 % }
   k 타점 번호(0 = 없음) · f5 ◆ 값 · a ATR · z 봉마다의 상태 { g 급락 구간(2 강함, 1), can 이 코인이 채운 등급 조건(2 A · B, 3 C, 4 D), r1 24시간 · r7 7일 수익률, r4 4시간 RSI, r15 } */
const signals = (c, at, lag, o) => { const n = c.length, a = atr14(c), R = rsiCalc(c.map(b => b.close), 14).map(x => x == null ? NaN : x), R4 = rsi4(c), k = new Uint8Array(n), f5 = new Array(n).fill(NaN), z = new Array(n), ret = (i, m) => i < m ? NaN : (c[i].close / c[i - m].close - 1) * 100;
  for(let i = 0; i < n; i++){ const b = c[i], m = at(i) || { ret: NaN, r4: NaN, age: NaN }, r1 = ret(i, 96), r7 = ret(i, 672), deep = R4[i] <= 30;
    const g7 = m.ret <= -7 || m.r4 <= 25, g5 = m.ret <= -5 || m.r4 <= 30, ab = g7 && deep && r7 <= -30, cc = g5 && deep && r7 <= -20, dd = m.ret <= -5 && m.r4 <= 30 && r1 <= -10; z[i] = { g: g7 ? 2 : g5 ? 1 : 0, can: ab ? 2 : cc ? 3 : dd ? 4 : 0, r1, r7, r4: R4[i], r15: R[i] };
    if(i < WARM || !isFinite(a[i])) continue; const p = c[i - 1], turn = b.close > b.open && b.close > p.high, r = R[i - 1];
    const g = !turn ? 0 : ab && r <= 30 ? (b.close - b.open >= a[i] && m.age >= 2 ? 1 : 2) : cc && r <= 30 ? 3 : dd && r <= 35 ? 4 : 0; if(g && g <= o.grade){ k[i] = g; continue }
    if(o.useF && b.volume > 0 && p.volume > 0 && a[i] / b.close >= .0005){ const f = lag(i); if(f >= o.fx){ k[i] = 5; f5[i] = f } } }
  return { k, f5, a, z } };

/* 봉마다 차례로: ① 앞 봉이 신호였으면 이 봉 시가에 진입 (◆를 들고 있었으면 같은 시가에 먼저 정리) ② 손절, 익절, 기한 순서로 확인 ③ 마감된 봉이면 새 신호를 봐요 (비어 있거나, ◆를 들고 있는데 ★일 때만).
   마지막 봉은 진행 중이라 ①과 손절 · 익절에 닿은 것만 봐요. o = { exit 3 나눠서 · 2 크게 · 1 짧게, fee 왕복 수수료 % }
   거래 { k, mode, i 들어간 봉, e, s 지금 손절, s0 처음 손절, rk, t1, t2, st 절반 익절했는지, at 그 봉, got 챙긴 R, rem 남은 몫, f5, out { i, xp, R, why } }. 소식 { a: in 진입 · tp 절반 익절 · end 종료, i, q } */
const run = (c, S, o) => { const done = [], evs = [], last = c.length - 1; let q = null, w = 0;
  const end = (i, xp, r, why) => { q.out = { i, xp, R: r - o.fee / 100 * q.e / q.rk, why }; done.push(q); evs.push({ a:'end', i, q }); q = null }, left = x => q.got + q.rem * (x - q.e) / q.rk;
  for(let i = 1; i <= last; i++){ const b = c[i], live = i === last;
    if(w){ if(q) end(i, b.open, left(b.open), 'sw'); const rk = stopK(w) * S.a[i - 1], e = b.open; q = { k: w, mode: w === 1 ? 2 : o.exit, i, e, s: e - rk, s0: e - rk, rk, t1: e + rk, t2: e + 2 * rk, st: 0, at: null, got: 0, rem: 1, f5: S.f5[i - 1] }; evs.push({ a:'in', i, q }); w = 0 }
    if(q){ if(b.low <= q.s){ const x = Math.min(q.s, b.open); end(i, x, left(x), q.st ? 'be' : 'sl') }
      else if(q.mode < 3){ const x = q.mode === 1 ? q.t1 : q.t2; if(b.high >= x) end(i, x, q.mode, 'tp') }
      else { if(!q.st && b.high >= q.t1){ q.st = 1; q.at = i; q.got = q.rem = .5; q.s = q.e; evs.push({ a:'tp', i, q }) } if(q.st && b.high >= q.t2) end(i, q.t2, q.got + q.rem * 2, 'tp') }
      if(q && !live && i - q.i >= maxBars(q.k)) end(i, b.close, left(b.close), 'tm') }
    const k = S.k[i]; if(k && !live && (!q || (q.k === 5 && k < 5))) w = k }
  return { done, evs, pos: q } };

/* ── 자료 ── */
/* 차트 첫 봉 앞의 15분봉 PRE개 (현물은 한 번에 1,000개까지라 두 번에). st = ok · wait 받는 중 · bad 못 받음 */
const back = (v, t0) => { let rows = []; while(rows.length < PRE){ const A = LC.IND.before(v.market, v.sym, '15m', rows.length ? rows[0].time : t0, v, Math.min(v.market === 'futures' ? 1500 : 1000, PRE - rows.length)); if(A.wait || A.bad) return { rows, st: A.wait ? 'wait' : 'bad' }; rows = A.rows.concat(rows); if(A.none || !A.rows.length) break } return { rows, st: 'ok' } };
/* BTC가 급등한 15분봉들(L = 시각)에서 이 코인의 5분봉 수익률. 가까운 것끼리 묶어 작게 받고, 마감된 봉이라 한 번만 받아요. n = 받을 때마다 커지는 번호 */
const FIVE = new Map(), NO5 = { M: new Map(), wait: false, bad: true, n: 0 };
const coin5 = (v, L) => { const ep = LC.EP[v.market]; if(!ep || !ep.rest) return NO5; const key = v.market + '|' + v.sym, d = FIVE.get(key) || { M: new Map(), wait: false, bad: false, again: 0, n: 0, vs: new Set() }; FIVE.delete(key); FIVE.set(key, d); while(FIVE.size > 20) FIVE.delete(FIVE.keys().next().value);
  const miss = L.filter(t => !d.M.has(t)); if(!miss.length){ d.bad = false; return d } d.vs.add(v); if(d.wait || Date.now() < d.again) return d;
  const G = []; miss.forEach(t => { const g = G[G.length - 1]; g && t - g[0] < 7 * 3600 ? g.push(t) : G.push([t]) }); d.wait = true; d.bad = false;
  Promise.all(G.map(g => { const to = g[g.length - 1] + BAR; return LC.getJSON(`${ep.rest}/klines?symbol=${v.sym}&interval=5m&limit=${(to - g[0]) / 300 + 1}&endTime=${to * 1000 - 1}`).then(r => { const T = by15(r.map(x => ({ time: x[0] / 1000, close: +x[4] }))); g.forEach(t => d.M.set(t, T.get(t) || null)) }) }))
    .catch(e => { d.bad = true; d.again = LC.IND.againAt(e, ep) }).then(() => { const W = d.vs; d.vs = new Set(); d.wait = false; d.n++; LC.IND.redo(W) }); return d };

/* ── 글 ── */
const WHY = ['', 'BTC의 강한 급락 구간(24시간 −7% 이하 또는 4시간 RSI 25 이하)이 2시간 넘게 이어진 뒤, 이 코인이 4시간 RSI 30 이하 · 7일 −30% 이하에서 몸통이 ATR 이상인 양봉으로 돌아섬', 'BTC의 강한 급락 구간(24시간 −7% 이하 또는 4시간 RSI 25 이하)에, 이 코인이 4시간 RSI 30 이하 · 7일 −30% 이하에서 양봉으로 돌아섬',
  'BTC 급락 구간(24시간 −5% 이하 또는 4시간 RSI 30 이하)에, 이 코인이 4시간 RSI 30 이하 · 7일 −20% 이하에서 양봉으로 돌아섬', 'BTC 급락 구간(24시간 −5% 이하이면서 4시간 RSI 30 이하)에, 이 코인이 24시간 −10% 넘게 빠진 뒤 양봉으로 돌아섬'];
/* 원본에 적힌 타점마다의 성적 (2020~2026년, 왕복 0.11%를 뺀 값. 지표를 만들 때 쓴 34개 코인 / 안 쓴 57개 코인) */
const HIST = ['', '+2R에 한 번에: 117건 승률 72% 평균 +0.97R / 199건 80% +1.21R', '나눠서 51% +0.10R / 53% +0.15R · 크게 43% +0.22R / 48% +0.33R · 짧게 51% +0.01R / 53% +0.04R', '나눠서 60% +0.22R / 58% +0.17R · 크게 50% +0.37R / 47% +0.28R · 짧게 60% +0.16R / 58% +0.13R', '나눠서 59% +0.16R / 60% +0.17R · 크게 47% +0.22R / 49% +0.27R · 짧게 59% +0.14R / 60% +0.15R. 주요 코인에서 2022년과 2026년은 손해',
  '나눠서 61% +0.20R / 60% +0.20R · 크게 50% +0.27R / 49% +0.30R · 짧게 61% +0.17R / 61% +0.18R. 만들 때 안 쓴 2026년 12월 1~20일은 49건 37% −0.37R'], HIST10 = '기준 1.0%로: 나눠서 57% +0.13R / 57% +0.13R · 크게 46% +0.19R / 45% +0.20R · 짧게 57% +0.10R / 58% +0.12R. 이 가운데 BTC가 +1.0~1.2%인 타점은 본전 근처';
const OUT = { sl:'손절', be:'남은 절반을 진입가에서 정리', tp:'익절', sw:'더 강한 타점으로 갈아탐' }, outT = q => q.out.why === 'tm' ? `${hoursOf(q.k)}시간이 지남` : OUT[q.out.why];

function core(c, p, v){
  const n = c.length, on = k => +p[k] !== 0, only = (t, wait) => ({ x: [], _sh:{ panel:[['알짜 타점', t, GY]] }, _st:{ wait: !!wait } }), px = x => !fin(x) ? '-' : LC.fmtN ? LC.fmtN(x, v && v.prec != null ? v.prec : LC.autoPrec(x)) : String(x);
  const mk = v && v.market === 'spot' ? 'spot' : 'futures', sym = (v && v.sym) || '', self = mk === 'futures' && sym === 'BTCUSDT', net = !!(v && v.sym && LC.IND.span), o = { grade: +p.grade, useF: on('useF'), fx: +p.fx, exit: +p.exit, fee: +p.fee };
  const A = v && v.updateInds && v.candles && (v.market === 'spot' || v.market === 'futures') ? back(v, c[0].time) : { rows: [], st: 'ok' }, all = A.rows.length ? A.rows.concat(c) : c, off = all.length - n, last = all.length - 1, T = all.map(b => b.time), tL = T[last], w0 = Math.min(WARM, last); let miss = A.st === 'wait';
  /* BTC 15분봉과 5분봉. 봉이 바뀌면 방금 마감된 값까지 새로 받고, 마감되기 전에 받아 둔 봉은 판정에 쓰지 않아요 */
  const btc = (tf, from) => { const S = LC.IND.span, r = net ? S('futures', 'BTCUSDT', tf, v, 1500, from, tL) : []; if(!r || (r.length && S.miss('futures', 'BTCUSDT', tf, from, v) && !S.fail('futures', 'BTCUSDT', tf, v))) miss = true; return r }, endOf = r => r.length ? r[r.length - 1].time : 0;
  const B = self ? all : btc('15m', T[0]); if(!B) return only('BTC 15분봉을 받는 중…', true); if(!B.length) return only('BTC 15분봉을 못 받았어요. 잠시 뒤 다시 받아요', true);
  const M = btcOf(B), endB = endOf(B), at = i => self || T[i] < endB ? M.get(T[i]) : null;
  const F = o.useF && !self ? btc('5m', T[w0]) || [] : [], M5 = by15(F), end5 = endOf(F), a5 = i => { const a = T[i] + BAR <= end5 ? M5.get(T[i]) : null; return full(a) ? a : null }, hot = a => !!a && Math.max(...a) >= o.fx;
  const need = []; for(let i = w0; F.length && i < last; i++) if(hot(a5(i))) need.push(T[i]); const C5 = need.length ? coin5(v, need) : null; if(C5 && C5.wait) miss = true;
  const S = signals(all, at, i => { const a = a5(i); return hot(a) ? lagged(a, C5.M.get(T[i])) : NaN }, o), X = run(all, S, o), q = X.pos;

  /* ── 선과 라벨 ── */
  const lines = [], texts = [], boxes = [], sig = new Array(n).fill(0), t0 = c[0].time, risk = k => +p.equity * (k === 1 ? +p.riskA : +p.riskN) / 100, qty = (k, rk, e) => { const u = risk(k), z = u / rk; return { u, z, t: `수량 약 ${nf(z, z >= 100 ? 0 : z >= 1 ? 2 : 5)}개`, w: qWarn(p, sym, mk, z, e) } };
  const tag = (i, below, text, bgc, bga, sz, tip, col = '#ffffff') => { if(i >= off) texts.push({ time: T[i], price: below ? all[i].low : all[i].high, up: !below, text, col, bgc, bga, sz, tip }) }, seg = (a, b, y, col, w) => { const t1 = Math.max(T[a], t0), t2 = b > a ? T[b] : T[a] + BAR; if(t2 > t1) lines.push({ t1, t2, p: y, col, w }) };
  const goal = x => x.mode === 3 ? `${x.st ? '' : `익절1 ${px(x.t1)} (${pct((x.t1 / x.e - 1) * 100, 2)}, +1R) 절반 정리하고 남은 절반의 손절을 진입가로\n`}익절2 ${px(x.t2)} (${pct((x.t2 / x.e - 1) * 100, 2)}, +2R) 나머지 정리` : `익절 ${px(x.mode === 1 ? x.t1 : x.t2)} (${pct(((x.mode === 1 ? x.t1 : x.t2) / x.e - 1) * 100, 2)}, +${x.mode}R) 한 번에 전부`;
  for(const x of q ? [...X.done, q] : X.done){ const z = x.out ? x.out.i : last; if(z < off) continue; const Q = qty(x.k, x.rk, x.e), m = x.at == null ? z : x.at;
    seg(x.i, z, x.e, GY, 1); seg(x.i, m, x.s0, RD, 2); seg(x.i, m, x.mode === 2 ? x.t2 : x.t1, AQ, 2); if(x.at != null && z > m){ seg(m, z, x.e, RD, 2); seg(m, z, x.t2, AQ, 2) }
    if(x.i - 1 >= off) sig[x.i - 1 - off] = 1;
    tag(x.i, true, tagOf(x.k), x.k < 5 ? GR : BL, x.k === 1 ? 1 : .85, x.k === 1 ? 13 : 11, `${nameOf(x.k)}\n${x.k < 5 ? WHY[x.k] : `15분봉 안의 5분봉 하나에서 BTC가 ${pct(x.f5, 2)} 급등했는데 이 코인은 같은 5분 동안 그 절반도 못 오름. 뒤늦게 따라 오르는 것을 노려요`}\n\n진입 ${px(x.e)}\n손절 ${px(x.s0)} (${pct((x.s0 / x.e - 1) * 100, 2)})\n${goal({ ...x, st: 0 })}\n기한 ${hoursOf(x.k)}시간(${maxBars(x.k)}봉). 그 안에 안 끝나면 그때 종가에 정리\n${Q.t} (${nf(Q.z * x.e, 0)} USDT어치), 손절 때 −${nf(Q.u, 2)} USDT${Q.w}\n\n원본 백테스트 (2020~2026년, 수수료 뒤, 만들 때 쓴 34개 / 안 쓴 57개 코인)\n${x.k === 5 && o.fx < 1.1 ? HIST10 : HIST[x.k]}\n같은 시각 다른 코인의 타점과 함께 틀릴 수 있으니 수량을 늘리지 마세요`);
    if(x.at != null) tag(x.at, false, '익절 50%', AQ, .8, 9, `${nameOf(x.k)} 1차 익절가 ${px(x.t1)}에 닿음\n절반을 정리하고 남은 절반의 손절을 진입가 ${px(x.e)}로 옮겨요. 나머지는 ${px(x.t2)}에서 정리`, '#000000');
    if(x.out) tag(z, false, `${mark(x.k)} ${fR(x.out.R)}`, x.out.R >= 0 ? '#00897b' : '#e53935', x.out.why === 'sw' ? .75 : .95, 10, `${nameOf(x.k)} 종료 (${outT(x)})\n진입 ${px(x.e)} · 정리 ${px(x.out.xp)} · 보유 ${z - x.i}봉\n${fR(x.out.R)} = ${x.out.R >= 0 ? '+' : '−'}${nf(Math.abs(Q.u * x.out.R), 2)} USDT (수수료 포함)`) }
  /* 급락 구간 배경: 진한 주황 = 강한 급락, 옅은 주황 = 급락. ★는 이때만 나와요 */
  if(on('bg')) for(let i = off; i <= last; ){ const g = S.z[i].g; let j = i + 1; while(j <= last && S.z[j].g === g) j++; if(g) boxes.push({ t1: T[i], t2: j <= last ? T[j] : tL + BAR, full: true, col: OR, a: g === 2 ? .15 : .07 }); i = j }

  /* ── 상황판 ── */
  const panel = [], z = S.z[last - 1], m = at(last - 1), ready = last > WARM, col = k => k < 5 ? GR : LB2, cut = X.evs.find(e => e.a === 'end' && e.i === last - 1 && e.q.out.why === 'tm'), g = m ? z.g : 0, nowQ = q && q.i === last, Q = q && qty(q.k, q.rk, q.e);
  panel.push(['지금 할 일', nowQ ? `${X.evs.some(e => e.a === 'end' && e.i === last && e.q.out.why === 'sw') ? '들고 있는 ◆를 정리하고 갈아타기: ' : '지금 시장가로 진입: '}${nameOf(q.k)} · ${Q.t}${Q.w} · 손절 ${px(q.s)}` : cut ? `${nameOf(cut.q.k)} · 지금 시장가로 남은 물량 정리 (${outT(cut.q)}), 걸어 둔 주문은 취소` : q ? `보유 중: ${nameOf(q.k)} (손절 · 익절 주문 확인)` : !ready ? '15분봉이 700개(약 7일)보다 적어 준비 중' : !m ? 'BTC 자료를 기다리는 중' : g ? '급락 구간: ★ 양봉 반전을 기다림' : '타점 대기 (라벨이 뜨면 바로 시장가로 진입)', nowQ || cut ? '#f2c94c' : q ? col(q.k) : g ? OR : WH]);
  const b5 = F.length ? a5(last - 1) : null; panel.push(['시장 (BTC)', !m ? '받는 중…' : `24시간 ${pct(m.ret)} · 4시간 RSI ${nf(m.r4, 0)}${b5 ? ` · 방금 마감된 봉의 5분봉 최대 ${pct(Math.max(...b5), 2)} (◆ 기준 +${nf(o.fx, 1)}%)` : ''}${g ? ` → ${g === 2 ? '강한 급락' : '급락'} 구간` : ''}`, g ? OR : hot(b5) ? LB2 : GY]);
  panel.push(['이 코인', `24시간 ${pct(z.r1)} · 7일 ${pct(z.r7)} · 4시간 RSI ${nf(z.r4, 0)} · 15분 RSI ${nf(z.r15, 0)}${m && z.can ? ` → ★ ${['', '', 'A · B급', 'C급', 'D급'][z.can]} 조건 충족` : ''}`, m && z.can ? OR : GY]);
  if(q){ const lb = maxBars(q.k) - (last - q.i); panel.push(['포지션', `진입 ${px(q.e)} · 손절 ${px(q.s)}${q.st ? ' (진입가로 옮김)' : ''} · 익절 ${q.mode === 3 ? (q.st ? px(q.t2) : `${px(q.t1)} (절반), ${px(q.t2)}`) : px(q.mode === 1 ? q.t1 : q.t2)} · 지금 ${fR(q.got + q.rem * (c[n - 1].close - q.e) / q.rk)} · 기한까지 ${lb >= 4 ? nf(lb / 4, 0) + '시간' : Math.max(lb, 0) * 15 + '분'}`, col(q.k)]) }
  if(on('showTbl')){ panel.push(['과거 성적', `주요 코인 7년: ★ 승률 59% 평균 +0.22R · ◆ ${o.fx < 1.1 ? '57% +0.14R' : '61% +0.22R'} (수수료 뒤). 요즘은 코인 하나에 한 해 ★ 9번 · ◆ ${o.fx < 1.1 ? 5 : 3}번쯤`, GY]);
    const D = X.done.filter(x => x.i >= off), rec = (nm, L) => `${nm} ${L.length}번${L.length ? ` (이김 ${L.filter(x => x.out.R > 0).length}) ${fR(L.reduce((s, x) => s + x.out.R, 0))}` : ''}`, r0 = Math.max(off, w0), days = i => nf((tL - T[i]) / DAY, 0); let i5 = r0; while(F.length && i5 < last && !full(M5.get(T[i5]))) i5++;
    panel.push([`이 차트 기록`, `최근 ${days(r0)}일: ${D.length ? rec('★', D.filter(x => x.k < 5)) + ' · ' + rec('◆', D.filter(x => x.k === 5)) : '끝난 타점 없음'}${!o.useF || self ? '' : !F.length || i5 >= last ? ' (5분봉 자료가 없어 ◆는 판정하지 못했어요)' : T[i5] - T[r0] > DAY ? ` (◆는 5분봉 자료가 있는 최근 ${days(i5)}일만)` : ''}`, !D.length ? GY : D.reduce((s, x) => s + x.out.R, 0) >= 0 ? GR : RD]) }
  if(A.st !== 'ok') panel.push(['과거 봉', A.st === 'bad' ? '앞 봉을 못 받아서 왼쪽 앞부분에는 타점이 없어요 (1분 뒤 다시 받아요)' : '받는 중이라 왼쪽 앞부분 타점은 곧 보여요', GY]); if(C5 && C5.bad) panel.push(['5분봉', '이 코인의 5분봉을 못 받아서 ◆가 빠졌을 수 있어요 (잠시 뒤 다시 받아요)', GY]);

  /* ── 알림 ── 진입과 손절 · 익절에 닿은 것은 바로(_evo), 기한이 끝난 것은 그 봉이 마감되면(_ev). 바로 알린 것은 마감 때 다시 보내지 않아요 */
  const say = ({ a, q: x }) => { const h = nameOf(x.k); if(a === 'in'){ const W = qty(x.k, x.rk, x.e); return `${h} 진입 · ${px(x.e)} · 손절 ${px(x.s0)} · ${x.mode === 3 ? `익절1 ${px(x.t1)} (절반) · 익절2 ${px(x.t2)}` : `익절 ${px(x.mode === 1 ? x.t1 : x.t2)}`} · ${W.t}${W.w} · ${hoursOf(x.k)}시간 안에 안 끝나면 정리` }
    return a === 'tp' ? `${h} 절반 익절 · ${px(x.t1)}에서 절반 정리 · 남은 절반의 손절을 ${px(x.e)} (진입가)로 · 나머지 익절 ${px(x.t2)}` : `${h} 종료 · ${px(x.out.xp)}에서 정리 (${outT(x)}${x.out.why === 'tm' ? '. 남은 물량을 시장가로 정리하고 걸어 둔 주문을 취소하세요' : ''}) · ${fR(x.out.R)}` };
  const note = i => on('useAl') && !miss ? X.evs.filter(e => e.i === i && (e.a !== 'tp' || on('alMove'))).map(e => ({ id: `${e.a}|${T[e.q.i]}`, up: e.a !== 'end' || e.q.out.R >= 0, msg: say(e) })) : [], eN = note(last - 1), eO = note(last), head = '알짜 타점 · ';
  return { x: [], _sh:{ panel, lines, texts, boxes }, _sig: sig, _trades: X.done.filter(x => x.i > off).map(x => ({ nm: x.k, d: 1, e: x.e, rk: x.rk, R: x.out.R, t0: T[x.i - 1], at: T[x.i], t: T[x.out.i], why: x.out.why, half: x.st })),
    _ev: eN.length ? { t: T[last - 1], up: eN[eN.length - 1].up, msg: head + eN.map(e => e.msg).join(' / '), head, ev: eN } : null, _evo: eO.length ? { t: tL, head, ev: eO } : null, _st:{ wait: miss, k: S.k[last - 1], g, pos: q } } }

function alz(c, p, st, v){
  const n = c.length, only = t => ({ x: [], _sh:{ panel:[['알짜 타점', t, GY]] }, _st: {} }); if(v && v.tf ? v.tf !== '15m' : n > 1 && c[1].time - c[0].time !== BAR) return only('15분봉 차트에서만 계산해요. 차트를 15분봉으로 바꿔 주세요'); if(n < 30) return only('봉이 모자라요');
  if(!v || !v.updateInds) return core(c, p, v);
  const d = FIVE.get(v.market + '|' + v.sym); return LC.IND.keep(v, ['ALZ', v.market, v.sym, n, c[0].time, c[n - 1].time, LC.IND.histVer(v.sym), d ? d.n : 0, JSON.stringify(p)].join('|'), () => core(c, p, v)) }
LC.IND.ALZ_ = { WARM, btcOf, by15, lagged, signals, run };   /* 시험이 써요 */

const P = { equity:1000, riskA:.5, riskN:.1, fee:.11, minUsd:0, grade:4, useF:1, fx:1.2, exit:3, showTbl:1, bg:1, useAl:1, alMove:1 };
const LB = { equity:'내 계좌 크기 (USDT)', riskA:'★ 급락 반등 A급: 한 번에 잃어도 되는 금액 (계좌의 %)', riskN:'그 밖의 타점: 한 번에 잃어도 되는 금액 (계좌의 %)', fee:'왕복 수수료 (%, 결과 R에 반영)', minUsd:'거래소 최소 주문 금액 (USDT, 0 = 자동: BTC 50 · ETH 20 · 나머지 5)', grade:'★ 급락 반등: 받을 등급', useF:'◆ BTC 급등 따라 사기 받기', fx:'◆ 기준: BTC 5분봉 상승률', exit:'익절 방식 (★ A급은 늘 +2R에 한 번에)',
  showTbl:'상황판 전부 보기 (끄면 지금 할 일 · 시장 · 이 코인 · 포지션만)', bg:'급락 구간을 주황색 배경으로 표시', useAl:'진입 · 종료 알림 (⋯ 메뉴에서 알림을 켜 두세요)', alMove:'절반 익절 · 손절 이동도 알림에 넣기' };
DEFS.ALZ = { label:'통합 알짜 타점 v1 (15분봉)', overlay:true, params: P, labels: LB, colors:['rgba(0,0,0,0)'], series:[{ key:'x', type:'line', name:'' }], fill: SH, title:() => '알짜 타점 v1', calc: alz, alert: r => r && r._ev ? r._ev : null, minAll: 0,
  ui:{ bool:['useF', 'showTbl', 'bg', 'useAl', 'alMove'], sel:{ grade:[[4, 'A · B · C · D급'], [3, 'A · B · C급'], [2, 'A · B급'], [1, 'A급만']], fx:[[1.2, '+1.2%'], [1, '+1.0%']], exit:[[3, '나눠서: +1R에 절반, 나머지 +2R'], [2, '크게: +2R에 한 번에'], [1, '짧게: +1R에 한 번에']] }, groups:[
    ['① 돈 관리', ['equity', 'riskA', 'riskN', 'fee', 'minUsd'], 'A급은 드물고(주요 코인 하나에 3년에 두 번쯤) 승률이 70~80%라 0.5%, 나머지는 여러 코인에서 같은 시각에 한꺼번에 나오고 함께 틀려서 0.1%가 기본이에요. 원본이 주요 코인 19개를 전부 받았을 때 가장 나쁜 날은 36건에 −34R, 가장 긴 연속 손실은 25번이었어요. 7년 백테스트에서 그 밖의 타점을 0.1%로 하면 최대 낙폭 7%, 0.25%면 17%, 0.5%면 32%였어요.'],
    ['② 타점', ['grade', 'useF', 'fx', 'exit'], '★ A급: BTC 24시간 −7% 이하 또는 4시간 RSI 25 이하 · 코인 4시간 RSI 30 이하 · 7일 −30% 이하 · 앞 봉 15분 RSI 30 이하 · 몸통이 ATR 이상 · 급락 구간 2시간 이상. B급: A급에서 몸통과 2시간 조건을 뺀 것. C급: BTC 24시간 −5% 이하 또는 4시간 RSI 30 이하 · 코인 4시간 RSI 30 이하 · 7일 −20% 이하. D급: BTC 24시간 −5% 이하이면서 4시간 RSI 30 이하 · 코인 24시간 −10% 이하 · 앞 봉 15분 RSI 35 이하. 손절은 ★ ATR의 2배 · ◆ 4배, 기한은 24시간 · 48시간이에요. ◆ 기준을 1.0%로 낮추면 늘어나는 타점은 본전 근처였어요. 익절은 승률 60%의 "나눠서"가 기본이고, 평균은 "크게"가 가장 크지만 두 번에 한 번은 져요.'],
    ['③ 화면 · 알림', ['showTbl', 'bg', 'useAl', 'alMove'], '배경이 주황색이면 BTC 급락 구간이고(진하면 강한 급락) ★는 이때만 나와요.']] } };
DEFS.ALZ.cat = '내 지표'; DEFS.ALZ.desc = '15분봉 전용 롱 타점 둘: ★ BTC가 급락한 구간에서 깊이 빠진 코인이 양봉으로 돌아설 때 (A~D급), ◆ BTC가 5분에 1.2% 넘게 급등했는데 이 코인은 아직 못 따라갔을 때. 드물게 나오고, 라벨에 손절 · 익절 · 수량이 적혀요';
LC.IND.META.ALZ = [DEFS.ALZ.cat, DEFS.ALZ.desc];
Object.assign(LC.IND.GUIDE, {
  ALZ:{ tf:'15분봉 차트에서만 계산해요. 다른 봉에서는 안내 글만 나와요.',
    col:[[GR, '초록 라벨 = ★ 급락 반등 A~D급 진입'], [BL, '파란 라벨 = ◆ BTC 급등 따라 사기 진입'], [GY, '회색 선 = 진입가'], [RD, '빨간 선 = 손절 (절반 익절 뒤에는 진입가)'], [AQ, '하늘색 선 = 다음 익절, 하늘색 라벨 = 절반 익절'], [OR, '주황 배경 = BTC 급락 구간 (진하면 강한 급락)']],
    sig:'라벨이 뜨면 그 봉의 시가에 들어가고 손절 · 익절 주문을 걸어요. "익절 50%"가 뜨면 절반을 정리하고 손절을 진입가로 옮겨요. ◆를 들고 있는데 ★가 나오면 ◆를 정리하고 ★로 갈아타요 (둘 다 롱이라 물량과 주문만 새 라벨에 맞추면 돼요). 원본 백테스트 (바이낸스 91개 코인, 2020년 1월 ~ 2026년 11월, 왕복 0.11% 뺌, "나눠서"): ★ 5,152건 승률 60%에 거래당 +0.22~0.24R, ◆ 5,866건 60~61%에 +0.20R. 만들 때 쓰지 않은 2026년 12월 1~20일(34개 코인)은 ★ 82건 57% +0.11R, ◆ 49건 37% −0.37R로 ◆가 손해였어요. 주요 코인 하나에 7년 평균 한 해 24번이지만 요즘(2025~2026년)은 ★ 9번 · ◆ 3번쯤이라 며칠씩 조용한 것이 정상이에요. 손절까지의 거리는 보통 4% 안팎으로 넓으니 라벨에 적힌 수량대로만 들어가세요. 라벨을 늦게 봤으면: 아직 손절이나 첫 익절가에 닿지 않았을 때 ★는 2시간 늦어도 거래당 +0.14~0.18R이 남았고, ◆는 1시간 늦으면 +0.12~0.14R, 2시간이면 +0.08~0.10R이었어요. 과거 수치이며 투자 조언이 아니에요.',
    by:'업로드한 파인 스크립트 "통합 알짜 타점 v1"을 옮긴 것. 통합 타점 v5.1과 같이 켤 때는 통합 타점 설정에서 "투매 반등"을 꺼 주세요 (비슷한 자리를 두 번 알려 줘요). 원본은 차트의 첫 700봉에서 타점을 내지 않는데, 여기서는 차트 첫 봉 앞의 15분봉 1,500개를 미리 받아 계산해서 보이는 곳 전부에 타점이 나와요. ◆는 BTC와 이 코인의 5분봉이 셋 다 있을 때만 판정하고, BTC 5분봉은 최근 52일쯤까지만 거슬러 올라가요. 진입과 손절 · 익절에 닿은 것은 바로, 기한이 끝난 것은 봉이 마감되면 알려요.' } });
if(LC.indPick){ LC.indPick.PRESETS.push({ name:'내 지표 · 알짜 타점', desc:'15분봉에서 켜세요. 급락 반등과 BTC 급등 따라 사기, 드물지만 수수료를 빼고도 남은 타점.', builtin:true, inds:[{ key:'VOL' }, { key:'ALZ' }] });
  const TG = LC.indPick.TAGS; ['내 지표', '타점', '투매', '반등', '통합'].forEach(k => { TG[k] = [...(TG[k] || []), 'ALZ'] }) }
})();
