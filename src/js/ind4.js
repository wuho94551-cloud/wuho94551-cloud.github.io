/* 내 지표 2차: 직접 만든 파인 스크립트 두 개를 규칙 그대로 옮긴 것.
   ③ 엘리엇 타점 표시기 v3.4 (EWS)  ④ ② 시장 상황판 (MKTB: 장세 · 세션 · 스윕 · 레인지)
   봉마다 원본과 같은 순서로 계산해요. 미결제약정(OI) 설명 줄은 과거 기록을 받을 수 없어서 뺐어요.
   라벨에 적힌 "과거 평균 R · 도달률" 숫자는 원본 스크립트에 적힌 값을 그대로 옮긴 것이고, 이 사이트에서 다시 계산한 값이 아니에요. */
(() => {
const { DEFS, PARAM_LABEL, sma } = LC.IND;
const CL = '#089981', CLB = '#5aa89a', CS = '#f23645', CF = '#2962ff', GY = '#8d95a5', OR = '#ff9800', WH = '#e9ecf2', GR = '#00e676', RD = '#ff5252', YL = '#ffd54f';
const SH = { kind:'shapes', key:'_sh', color:CL, color2:CS };
const px = (x, v) => LC.fmtN ? LC.fmtN(x, v && v.prec != null ? v.prec : LC.autoPrec(x)) : String(x);
const trueRange = c => c.map((b, i) => i === 0 ? b.high - b.low : Math.max(b.high - b.low, Math.abs(b.high - c[i - 1].close), Math.abs(b.low - c[i - 1].close)));
/* 다른 종목·다른 분봉 봉을 따로 받아 둬요 (10분마다 새로). 받는 중이면 null.
   need: 이 시각에 시작한 봉까지 있어야 하면(봉이 막 마감된 값이 필요할 때) 20초 뒤부터 다시 받아요.
   스캐너는 짧게(499봉) 받고 차트는 길게(1,000봉) 받아서, 한 번 길게 받은 종목은 계속 길게 받고, 짧게 받아 둔 종목을 길게 달라고 하면 바로 다시 받아요 */
/* 못 받았을 때 다시 받아 볼 시각(ms): 없는 종목(400 등)은 10분 뒤, 요청 한도 때문이면 쉬는 시간이 끝나자마자, 잠깐 끊긴 것이면 15초 뒤 */
const againAt = (e, ep) => /^\d{3}$/.test((e && e.message) || '') ? Date.now() + 6e5 : (e && e.cool && LC.netCool && LC.netCool(new URL(ep.rest).host)) || Date.now() + 15e3;
/* 이 자료를 기다리던 차트들을 다시 계산해요 (한 차트의 오류가 받은 자료를 버리게 하지 않아요) */
const redo = W => { if(W) W.forEach(w => { try{ if(!w.dead && w.updateInds) w.updateInds(true) }catch(e){ console.error(e) } }) };
const HIST = {}, HV = { n: 0, s: {} }, bump = sym => { HV.n++; HV.s[sym] = (HV.s[sym] || 0) + 1 };   /* 받은 자료가 바뀔 때마다 하나씩 커지는 번호: 전체 · 코인마다 (계산을 잠깐 다시 쓰는 지표가 봐요) */
/* 지난 신호 복기(js/review.js)처럼 옛 구간만 띄운 차트(v._win)는 다른 시간봉도 그 구간이 끝나는 때까지의 봉으로 받아요. 그때 차트를 켠 것과 같은 자료가 되게요.
   끝을 100봉 단위로 맞춰서 가까운 신호끼리는 한 번 받은 것을 같이 쓰고, 오래된 것부터 지워요 */
const endOf = (v, tf) => { const w = v && v._win, s = (BSEC[tf] || 0) * 100; return !w ? 0 : s ? Math.ceil(w.to / s) * s : w.to }, keyOf = (market, sym, tf, v) => { const e = endOf(v, tf); return market + '|' + sym + '|' + tf + (e ? '@' + e : '') }, WINK = [];
const winKeep = k => { WINK.push(k); for(let i = 0; WINK.length > 60 && i < WINK.length; ){ const o = WINK[i]; if((HIST[o] && HIST[o].busy) || (OLDB[o] && OLDB[o].busy)){ i++; continue } WINK.splice(i, 1); delete HIST[o]; delete OLDB[o] } };
const hist = (market, sym, tf, v, lim = 1000, need = 0) => { const ep = LC.EP[market]; if(!ep || !ep.rest || !sym) return null; const k = keyOf(market, sym, tf, v), end = endOf(v, tf), d = HIST[k], age = d ? Date.now() - d.t : 0, L = Math.max(lim, (d && d.lim) || 0), past = d && end && d.t > end * 1000 + 6e4;   /* past = 이미 다 마감된 구간이라 다시 받을 게 없어요 */
  if(!d || (!d.busy && (d.again ? Date.now() > d.again : (age > 6e5 && !past) || (d.lim < lim && d.rows && d.rows.length >= d.lim) || (need && !past && age > 2e4 && d.rows && d.rows.length && d.rows[d.rows.length - 1].time < need)))){ if(!d && end) winKeep(k); HIST[k] = { t: Date.now(), rows: d ? d.rows : null, busy: true, lim: L, vs: new Set() };
    /* 최신 봉까지면 봉 창고에서 (새로 생긴 봉만 받아요), 옛 구간이면 그 구간을 통째로. tools/rules.js처럼 창고가 없는 곳에서는 늘 통째로 받아요 */
    HIST[k].pr = (LC.bars && !end ? LC.bars(market, sym, tf, L) : LC.getJSON(`${ep.rest}/klines?symbol=${sym}&interval=${tf}&limit=${L}${end ? '&endTime=' + (end * 1000 - 1) : ''}`).then(r => r.map(toBar))).then(rows => { const W = HIST[k] && HIST[k].vs; HIST[k] = { t: Date.now(), lim: L, rows }; bump(sym); redo(W) }).catch(e => { const W = HIST[k] && HIST[k].vs; HIST[k] = { t: Date.now(), again: againAt(e, ep), lim: L, rows: d ? d.rows : [] }; bump(sym); redo(W) }) }
  if(v && HIST[k].vs) HIST[k].vs.add(v);   /* 받는 동안 물어본 차트는 모두 다 받은 뒤 다시 계산해요 (먼저 물어본 것이 스캐너라 차트가 옛 값으로 남던 일이 없게) */
  return HIST[k] && HIST[k].rows ? HIST[k].rows : null };
const BSEC = { '1m':60, '3m':180, '5m':300, '15m':900, '30m':1800, '1h':3600, '2h':7200, '4h':14400, '6h':21600, '8h':28800, '12h':43200, '1d':86400, '3d':259200, '1w':604800 };
const toBar = x => ({ time: Math.floor(x[0] / 1000), open: +x[1], high: +x[2], low: +x[3], close: +x[4], volume: +x[5] });
/* hist보다 더 옛날 봉까지 이어 두기: from(초)에서 지금까지 빈틈없이. 최신 쪽은 hist 그대로, 그보다 옛 봉은 한 번만 받아 계속 붙여 둬요.
   첫 묶음도 아직이면 null. 옛 봉을 받는 동안은 있는 만큼만 돌려주고 span.miss가 true예요 (다 받으면 차트가 다시 계산해요) */
const OLDB = {}, OLDMAX = 15000;
const span = (market, sym, tf, v, lim, from, need = 0) => { const R = hist(market, sym, tf, v, lim, need), k = keyOf(market, sym, tf, v), s = BSEC[tf]; if(!R || !R.length || !s) return R;
  let A = OLDB[k];
  if(!A || A.src !== R){ const old = A && A.rows[A.rows.length - 1].time >= R[0].time - s ? A.rows.filter(b => b.time < R[0].time) : [];
    A = OLDB[k] = old.length ? { ...A, src: R, rows: old.concat(R) } : { src: R, rows: R, none: false, busy: null, bad: 0 } }
  const t0 = A.rows[0].time;
  if(t0 > from && !A.none && !A.busy && Date.now() - A.bad > 6e4 && A.rows.length < OLDMAX){ const n = market === 'futures' ? 1500 : 1000, cnt = Math.min(4, Math.ceil((t0 - from) / s / n));
    A.busy = Promise.all(Array.from({ length: cnt }, (_, i) => LC.getJSON(`${LC.EP[market].rest}/klines?symbol=${sym}&interval=${tf}&limit=${n}&endTime=${(t0 - i * n * s) * 1000 - 1}`))).then(P => { const B = OLDB[k], by = new Map(); B.busy = null;
      P.forEach(r => r.forEach(x => { if(x[0] < B.rows[0].time * 1000) by.set(x[0], x) })); if(P[P.length - 1].length < n) B.none = true;
      if(by.size) B.rows = [...by.values()].sort((a, b) => a[0] - b[0]).map(toBar).concat(B.rows); bump(sym); const W = B.vs; B.vs = null; redo(W) }).catch(e => { const B = OLDB[k], W = B.vs; B.busy = B.vs = null; B.bad = againAt(e, LC.EP[market]) - 6e4; bump(sym); redo(W) }) }
  if(A.busy && v) (A.vs = A.vs || new Set()).add(v);
  return A.rows };
/* from까지 있어야 할 옛 봉이 아직 없는지 (받는 중이거나 못 받음). 상장이 늦어 원래 없는 봉과, 이어 두는 양(OLDMAX)이 다 차서 더 받지 않는 봉은 빼요 */
/* 옛 봉 받기가 방금 실패해서 다시 받을 때를 기다리는 중인지: 기다려도 안 오니까 있는 자료로 보여 줄 때 봐요 */
span.fail = (market, sym, tf, v) => { const A = OLDB[keyOf(market, sym, tf, v)]; return !!(A && !A.busy && A.bad && Date.now() - A.bad < 6e4) };
span.miss = (market, sym, tf, from, v) => { const A = OLDB[keyOf(market, sym, tf, v)]; return !A || (A.rows[0].time > from && !A.none && A.rows.length < OLDMAX) };
/* 차트 첫 봉(t0, 초) 바로 앞의 봉 n개: 지난 표시가 앞 봉에 기대는 지표의 준비 구간. 마감된 봉이라 첫 봉마다 한 번만 받아요.
   { rows, wait: 받는 중, bad: 못 받음 (잠시 뒤 다시), none: 상장 첫 봉까지 다 있음 } */
const PREB = new Map(), NOPRE = { rows: [], none: true };
const before = (market, sym, tf, t0, v, n = 1000) => { const ep = LC.EP[market], s = BSEC[tf]; if(!ep || !ep.rest || !sym || !s || !t0) return NOPRE; const k = [market, sym, tf, t0].join('|'), d = PREB.get(k);
  if(d && (d.wait || !d.bad || Date.now() - d.bad < 6e4)) return d;
  const o = { rows: [], wait: true }; PREB.delete(k); PREB.set(k, o); while(PREB.size > 24) PREB.delete(PREB.keys().next().value);
  o.pr = LC.getJSON(`${ep.rest}/klines?symbol=${sym}&interval=${tf}&limit=${n}&endTime=${t0 * 1000 - 1}`).then(r => { o.wait = false; o.rows = r.map(toBar).filter(b => b.time < t0); o.none = r.length < n }, e => { o.wait = false; o.bad = againAt(e, ep) - 6e4 }).then(() => { bump(sym); if(v && !v.dead && v.updateInds) v.updateInds(true) });
  return o };
/* 일봉 종가가 N일 평균 위인지: { 날짜 번호: true/false } */
const aboveMa = (rows, n) => { const o = {}; if(!rows) return o; let s = 0; rows.forEach((r, i) => { s += r.close; if(i >= n) s -= rows[i - n].close; if(i >= n - 1) o[Math.floor(r.time / 86400)] = r.close > s / n }); return o };
const dayOf = t => Math.floor(t / 86400);
/* 전일 확정 값 (원본의 close[1] + lookahead): 그 봉이 속한 날의 하루 전 값. 없으면 false (원본도 na면 false) */
const prevDay = (map, t) => map[dayOf(t) - 1] === true;
/* 알트 상태 (v3.0): 메이저 알트 12종의 N일 수익률(전일 종가 ÷ N일 전 종가) 평균을 BTC의 같은 수익률로 나눈 값 − 1. 음수면 알트가 BTC보다 뒤처진 것 */
const ALTS = ['ETH', 'BNB', 'XRP', 'ADA', 'DOGE', 'SOL', 'LTC', 'LINK', 'TRX', 'BCH', 'AVAX', 'DOT'].map(s => s + 'USDT'), AW = { pr: null, vs: new Set() };
/* 알트 12종 현물 일봉. 처음 받는 중이면 null이고, 다 받은 뒤 한 번만 다시 계산해요 (못 받은 종목은 빈 배열 = 원본에서 없는 종목).
   need: 이 날의 일봉까지 있어야 하면 그 시각(초). 날이 바뀌면 어제 종가가 확정된 값으로 바로 다시 받아요 */
const altRows = (v, need = 0) => { const R = ALTS.map(s => hist('spot', s, '1d', null, 1000, need)); if(!R.some(r => r == null)) return R;
  if(v) AW.vs.add(v);
  if(!AW.pr) AW.pr = Promise.all(ALTS.map(s => HIST['spot|' + s + '|1d']).filter(d => d && d.pr).map(d => d.pr.catch(() => {}))).then(() => { AW.pr = null; const vs = [...AW.vs]; AW.vs.clear(); vs.forEach(w => { if(!w.dead && w.updateInds) w.updateInds(true) }) });
  return null };
/* 일봉의 날짜별 N일 수익률 { 날짜 번호: 그날 종가 ÷ N봉 전 종가 } */
const retMap = (rows, N) => { const o = {}; if(!rows) return o; for(let k = N; k < rows.length; k++){ const a = rows[k - N].close; if(a > 0) o[dayOf(rows[k].time)] = rows[k].close / a } return o };
/* 봉 시각 → 알트 상태 { rel, lag } (전일 확정: 원본 close[1] / close[N + 1] + lookahead). 알트가 3종 미만이거나 BTC 자료가 없으면 null (원본 na: 등급 없이 v2.2 규칙) */
const altFn = (B, A, N, th) => { if(!B || !A) return null; const rb = retMap(B, N), ra = A.map(r => retMap(r, N)), memo = {};
  return t => { const d = dayOf(t) - 1; if(d in memo) return memo[d]; const b = rb[d]; let s = 0, k = 0; ra.forEach(m => { const x = m[d]; if(x != null){ s += x; k++ } });
    const rel = k >= 3 && b > 0 ? s / k / b - 1 : null; return memo[d] = rel == null ? null : { rel, lag: rel < -th / 100 } } };
/* BTC 전일 종가가 최근 N일 최저 종가보다 얼마나 위인지 (0 = 신저가). 봉 시각으로 물어봐요 */
const lowFn = (rows, N) => { const o = {}; for(let i = N - 1; i < rows.length; i++){ let m = Infinity; for(let k = i - N + 1; k <= i; k++) m = Math.min(m, rows[k].close); o[dayOf(rows[i].time)] = rows[i].close / m - 1 } return t => { const x = o[dayOf(t) - 1]; return x == null ? null : x } };
/* 장세 r에서 무엇을 보는지 짧게 (v3.4). 회복장과 상승장은 지금 알트 상태까지 넣어 봐요: 뒤처지면 롱 ①②, 상승장에서 뒤처지지 않으면 숏 ⑥ (B급도 보면 롱 ②도 같이). o는 flipOf와 같아요 */
const sideOf = (r, o) => { const lag = !!o.A && o.A.lag, only = !!o.A && !!o.aOnly, want = '쉼, 알트가 뒤처져야 롱';
  return `${['', '회복장', '상승장', '조정장', '하락장'][r]}(${r === 1 ? (lag || !only ? '롱 ①②' : want) : r === 2 ? (lag ? '롱 ①②' : o.A && o.s6 ? `${o.self ? '알트 숏 ⑥' : '숏 ⑥'}${only ? '' : ', 롱 ②'}` : only ? want : '롱 ②') : r === 3 ? '숏 ④⑦' : '쉼'})` };
/* 바뀌는 가격 (v3.3): 오늘 BTC 일봉이 얼마 위(아래)로 마감하면 내일 무엇이 켜지는지. 평균에 오늘 종가가 들어가는 것까지 셈에 넣어서 내일의 판정과 똑같아요 (종가 > N일 평균 ⇔ 종가 > 그 앞 N − 1일의 평균).
   rows = BTC 일봉, t = 지금(초), rg = 오늘의 장세, o = { fLen, fLong, s3Low, s3 ③을 보는지, aOnly 롱은 A급만, A 지금 알트 상태 { lag } 또는 null, s6 ⑥을 보는지, self BTC 차트인지 }. { up: [가격, 켜지는 것] 또는 null, dn, px 지금 값 }, 일봉이 모자라면 null */
const flipOf = (rows, t, rg, o) => { const d = dayOf(t), C = (rows || []).filter(b => dayOf(b.time) < d).map(b => b.close), n = C.length; if(n < o.fLong) return null;
  const avg = k => { let s = 0; for(let i = n - k; i < n; i++) s += C[i]; return s / k }, s = avg(o.fLen - 1), l = avg(o.fLong - 1), hi = Math.max(s, l), lo = Math.min(s, l), mid = sideOf(s < l ? 1 : 3, o);
  return { px: rows[rows.length - 1].close, up: rg === 2 ? null : rg === 4 ? [lo, mid] : [hi, sideOf(2, o)], dn: rg === 2 ? [hi, mid] : rg !== 4 ? [lo, sideOf(4, o)] : o.s3 ? [Math.min(lo, ...C.slice(n - (o.s3Low - 1))), '다음 날 숏 ③'] : null } };
/* 글로: 한 줄에 하나씩, 괄호 안은 지금 값에서 얼마나 떨어져 있는지 */
const flipTxt = f => { if(!f) return ''; const p = x => x >= 1000 ? Math.round(x).toLocaleString('en-US') : String(+x.toFixed(2)), one = (q, w) => `${p(q[0])}${f.px > 0 ? ` (${q[0] >= f.px ? '+' : '−'}${Math.abs((q[0] / f.px - 1) * 100).toFixed(1)}%)` : ''} ${w}로 마감하면 ${q[1]}`; return 'BTC 일봉이 ' + [f.up && one(f.up, '위'), f.dn && one(f.dn, '아래')].filter(Boolean).join('\n') };
/* 오늘의 장세와 할 일 한 줄 (엘리엇 스캐너와 서버 알림이 같이 써요). A = 알트 상태 { rel, lag } 또는 null, low = BTC가 어제 신저가로 마감해 ③이 유효한 날, aOnly = 롱은 A급만, s6 = ⑥을 보는지 */
const ewToday = (rg, A, low, aOnly, s6) => rg === 4 ? `하락장: ${low ? 'BTC 신저가, 오늘 숏 ③ 유효' : '쉬는 날'}` : rg === 3 ? '조정장: 숏 ④⑦' : rg === 2 && s6 && A && !A.lag ? `상승장: 숏 ⑥${aOnly ? '' : ', 롱 ② B급'}` :
  `${rg === 1 ? '회복장' : '상승장'}: ${A && !A.lag && aOnly ? '쉬는 날 (알트가 뒤처지지 않아 롱 A급이 아님)' : `롱 ${rg === 1 || (A && A.lag) ? '①②' : '②'}${A ? (A.lag ? ' A급' : ' B급') : ''}`}`;
/* 월요일 주간 상태: 신호가 없는 주에도 지금 장세와 무엇이 바뀌면 신호가 켜지는지. f = flipOf의 결과, days · lag = 알트를 비교한 기간(일)과 기준(%) */
const ewWeek = (today, f, A, days, lag) => [`주간 상태 · ${today}`, f ? flipTxt(f) : '바뀌는 가격: 자료 부족', ...(A ? [`메이저 알트가 BTC보다 ${fmtP(A.rel * 100)} (${days}일)${A.lag ? ' · 뒤처짐' : `. -${lag}%보다 더 뒤처져야 롱 A급`}`] : []), '신호가 없는 주도 정상이에요. 2019년 11월부터 2026년 12월까지 상위 80종목 전체에서 신호가 나온 날은 나흘에 하루꼴이었어요'].join('\n');
/* 일봉이 day0(오늘 0시 UTC, 초) 것까지 왔는지: 왔으면 어제 종가가 확정된 값이에요. 이틀 넘게 멈춘 종목은 거래가 끝난 것이라 기다리지 않아요 */
const gotDay = (r, day0) => { const t = r && r.length ? r[r.length - 1].time : null; return !!r && (t == null || t >= day0 || t < day0 - 172800) };
const fmtP = x => x == null ? '자료 없음' : (x >= 0 ? '+' : '') + x.toFixed(1) + '%';

/* ───────── ③ 엘리엇 타점 표시기 v3.4 ───────── */
/* 과거 통계 (원본 v3.1과 v3.4에 적힌 값 그대로. 바이낸스 USDT 무기한 선물 674종목 4시간봉, 2019-10 ~ 2026-12, 수수료 · 펀딩비 · 손절 미끄러짐 차감)
   21개 = 장세별 평균 R 4개 + 장세별 익절1/2/3 도달률 12개 + 엄선 통과분 평균 R 1개 + 엄선 통과분 도달률 3개 + 엄선 통과 건수 1개 */
const SQ = {
  1:[0.56, 0.05, -0.22, -0.36, 0.39, 0.30, 0.21, 0.27, 0.22, 0.15, 0.20, 0.13, 0.08, 0.16, 0.12, 0.07, 0.67, 0.42, 0.33, 0.24, 356],
  2:[0.93, 0.91, -0.28, -0.11, 0.26, 0.24, 0.19, 0.27, 0.24, 0.18, 0.12, 0.08, 0.04, 0.14, 0.09, 0.04, 1.16, 0.30, 0.27, 0.20, 549],
  3:[-0.11, 0.16, 0.21, 0.07, 0.33, 0.23, 0.15, 0.36, 0.25, 0.14, 0.39, 0.29, 0.18, 0.30, 0.20, 0.10, 0.90, 0.49, 0.35, 0.15, 940],
  4:[-0.40, 0.04, 0.60, -0.10, 0.08, 0.05, 0.03, 0.13, 0.09, 0.05, 0.17, 0.13, 0.07, 0.09, 0.06, 0.03, 0.60, 0.17, 0.13, 0.07, 1418],
  5:[-0.01, -0.01, 0.22, 0.01, 0.54, 0.39, 0.33, 0.52, 0.33, 0.25, 0.70, 0.55, 0.46, 0.60, 0.41, 0.31, 0.44, 0.57, 0.48, 0.42, 145],
  6:[-0.17, 0.38, 0.16, -0.07, 0.19, 0.06, 0.03, 0.29, 0.12, 0.06, 0.25, 0.12, 0.07, 0.17, 0.05, 0.03, 0.66, 0.31, 0.13, 0.06, 1696],
  7:[-0.30, 0.02, 0.55, 0.07, 0.19, 0.15, 0.09, 0.22, 0.19, 0.12, 0.32, 0.25, 0.20, 0.25, 0.18, 0.10, 0.55, 0.32, 0.25, 0.20, 592] };
const REACH = { 1:'어디까지 갔나 (엄선 356건, 2파 저점에서 1파 길이의 배수): 1.0배 59% → 1.272배 53% → 1.618배 42% → 2.0배 33% → 2.618배 24% → 3.618배 13%',
  2:'어디까지 갔나 (엄선 549건): 임펄스 고점 회복 43% → 0.236 확장 36% → 0.618 확장 30% → 1.0 확장 27% → 1.618 확장 20% → 2.618 확장 10%',
  3:'어디까지 갔나 (엄선 940건, 반등 고점에서 하락 1파 길이의 배수): 1.0배 74% → 1.272배 62% → 1.618배 49% → 2.0배 35% → 2.618배 15%\n승률이 72%로 높은 대신 멀리 가는 거래는 드묾. 2023년까지 +0.93R / 2024년 이후 +0.90R. 이익의 92%가 큰 급락 다섯 번에서 나왔고 나머지는 평균 +0.26R',
  4:'어디까지 갔나 (엄선 1418건, 비율 기준 확장): 레그 저점 재도달 24% → 0.236 확장 21% → 0.618 확장 17% → 1.0 확장 13% → 1.618 확장 7% → 2.618 확장 3%\n저점을 다시 찍은 거래의 절반 남짓이 1.0 확장까지 갔음. 승률 30%',
  6:'어디까지 갔나 (엄선 1696건, 낮은 고점에서 하락 1파 길이의 배수): 1.0배 31% → 1.272배 21% → 1.618배 13% → 2.0배 6% → 2.618배 2%\n승률 40%. 2023년까지 +0.31R / 2024년 이후 +0.77R, 거래대금 상위 80종목은 +0.86R. 넷 가운데 하나는 기간이 다 돼 정리됨',
  7:'어디까지 갔나 (엄선 592건): B 저점 32% → X 저점 25% → X − 0.618 × A파 20%\n손절되거나 멀리 가거나 둘 중 하나인 구조(②④와 같음). 2023년까지 +0.05R / 2024년 이후 +0.66R',
  5:'어디까지 갔나 (엄선 145건): 4파 저점 57% → 2파 저점 48% → 5파 시작점 42%' };
/* 통계 꺼내기: 엄선 통과면 엄선 통과분, 아니면 그 장세 전체 */
const sqOf = (code, aligned, rg) => { const q = SQ[code], kr = 4 + (rg - 1) * 3;
  return aligned ? { h: q[16], p: [q[17], q[18], q[19]], n: q[20] } : { h: q[rg - 1], p: [q[kr], q[kr + 1], q[kr + 2]], n: null } };
/* 롱 등급 통계 (v3.1 원본 값 그대로). 11개 = A급 [1/3씩 익절 평균 R, 익절1/2/3 도달률, 건수] + B급 [같은 5개] + A급을 익절3까지 보유했을 때 평균 R */
const GQ = { 1:[1.67, 0.62, 0.50, 0.36, 238, 0.02, 0.28, 0.20, 0.13, 226, 2.07],
  2:[1.76, 0.38, 0.35, 0.28, 452, 0.23, 0.17, 0.14, 0.09, 252, 2.68] };
/* 상승장의 ①(v3.4): 알트가 뒤처질 때만 나와서 A급뿐이고, 회복장의 ①보다 작은 자리라 통계 · 위험 배수 · 설명이 따로 있어요 (bull) */
const GQU = [0.30, 0.34, 0.28, 0.19, 593, 0, 0, 0, 0, 0, 0.43];
const bullOf = (code, rg, gr) => code === 1 && rg === 2 && gr === 1;
/* 이중 바닥의 넥라인 돌파에 샀을 때의 평균 R: 장세마다 [알트 뒤처짐, 뒤처지지 않음] (상위 80종목 566건) */
const DBQ = [null, [0.93, 0.04], [0.27, 0.13], [-0.25, -0.38], [-0.17, -0.40]];
/* 통계: 등급이 있는 롱은 등급 통계(A급을 익절3까지 보유하면 그 평균), 그 밖의 엄선 통과는 엄선 통과분, 탈락은 그 장세 전체 */
const statOf = (code, aligned, rg, g, keep, bull) => { if(!(g > 0 && GQ[code])) return sqOf(code, aligned, rg); const q = bull ? GQU : GQ[code], b = (g - 1) * 5; return { h: keep ? q[10] : q[b], p: [q[b + 1], q[b + 2], q[b + 3]], n: q[b + 4] } };
const REACH_G = { 1:['어디까지 갔나 (A급 238건, 2파 저점에서 1파 길이의 배수): 1.0배 82% → 1.272배 76% → 1.618배 62% → 2.0배 50% → 2.618배 36% → 3.618배 18%', '어디까지 갔나 (B급 226건, 2파 저점에서 1파 길이의 배수): 1.0배 45% → 1.272배 37% → 1.618배 28% → 2.0배 20% → 2.618배 13% → 3.618배 8%'],
  2:['어디까지 갔나 (A급 452건): 임펄스 고점 회복 48% → 0.236 확장 41% → 0.618 확장 38% → 1.0 확장 35% → 1.618 확장 28% → 2.618 확장 14%\n고점을 회복한 거래 넷 가운데 셋은 1.0 확장까지 갔음', '어디까지 갔나 (B급 252건): 임펄스 고점 회복 32% → 0.236 확장 25% → 0.618 확장 17% → 1.0 확장 14% → 1.618 확장 9% → 2.618 확장 8%'] };
/* 도달표: 롱은 그 봉의 등급 것 (원본도 신호 봉의 알트 상태로 골라요) */
const REACH_U = '어디까지 갔나 (상승장 A급 593건, 2파 저점에서 1파 길이의 배수): 1.0배 47% → 1.272배 40% → 1.618배 34% → 2.0배 28% → 2.618배 19% → 3.618배 12%';
const reachOf = (code, gr, bull) => bull ? REACH_U : gr > 0 && REACH_G[code] ? REACH_G[code][gr - 1] : REACH[code];
const NOTE_G = { 1:['익절3까지 보유하면 2023년까지 +3.0R / 2024년 이후 +1.3R, 1/3씩 나눠 익절하면 평균 +1.7R. 승률은 두 방식 모두 70% 안팎. 거래가 23주에 몰려 있음: 시장 전체가 같이 오른 구간에서 한꺼번에 나오는 타점', '2023년까지 +0.3R / 2024년 이후 -0.2R로 남는 것이 거의 없었음. 승률 31%'],
  2:['익절3까지 보유하면 2023년까지 +1.9R / 2024년 이후 +3.0R, 1/3씩 나눠 익절하면 평균 +1.8R. 승률은 37~39%로 낮고 이긴 거래가 크게 가는 구조', '2023년까지 33건은 크게 이겼지만(+2.2R), 2024년 이후 219건은 평균 -0.06R. 승률 20%'] };
const NOTE_U = '상승장의 ①은 회복장의 ①(+2.1R)보다 작은 자리라 위험은 1배가 기준. 익절3까지 보유하면 2023년까지 +0.5R / 2024년 이후 +0.4R, 승률 31%';
const noteOf = (code, g, bull) => bull ? NOTE_U : NOTE_G[code][g - 1];
const GTAG = ['', ' A급', ' B급'];
const REG = ['', '회복장', '상승장', '조정장', '하락장'], MARK = ['', '①', '②', '③', '④', '⑤', '⑥', '⑦'], TAG = ['', '돌파', '눌림', '이탈', '반등', '5파 끝', '낮은 고점', 'ABC 끝'],
  NAME = ['', '얕은 2파 뒤 1파 고점 돌파', '큰 하락 뒤 첫 임펄스 눌림', '하락장 1파 저점 이탈', '큰 하락 뒤 0.618 반등', '상승 5파 종료', '상승장 낮은 고점', '상승 ABC 조정 종료 (C = A)'];
/* 타점마다 맞는 장세. ①은 회복장, 그리고 알트가 뒤처진(lag) 상승장까지. ⑥은 상승장이고, 나머지 조건(알트가 뒤처지지 않음 · 7일 등락 · BTC 제외)은 s6c에서 봐요 */
const regOkOf = (code, rg, lag) => code === 1 ? rg === 1 || (rg === 2 && !!lag) : code === 2 ? rg === 1 || rg === 2 : code === 3 ? rg === 4 : code === 6 ? rg === 2 : rg === 3;
/* 늦은 진입에서 장세가 그대로인지 (원본처럼 롱은 회복장과 상승장을 묶어서 봐요) */
const lateReg = (code, rg) => code <= 2 ? rg <= 2 : code === 3 ? rg === 4 : code === 6 ? rg === 2 : rg === 3;
/* 대기 주문을 걸어 두는 타점. ⑥과 ⑤는 봉이 끝날 때 나오는 신호라 여기에 없어요 */
const ORD = [1, 2, 3, 4, 7], atEnd = s => s.code === 5 || s.code === 6;

/* 봉마다 원본 순서대로: 지그재그 → 대기 주문 체결·취소 → 새 피벗이면 주문 준비 → 진행 상태 추적 → 새 타점 표시.
   fu(t), lu(t): 그 봉에서 기준 종목 일봉이 단기선·장기선 위인지 (전일 확정). au(t): 그 봉의 알트 상태 { rel, lag } (없거나 null이면 등급 없이 v2.2 규칙).
   bl(t): 그 봉에서 BTC 전일 종가가 최근 N일 최저 종가보다 얼마나 위인지 (0이면 신저가, 없으면 ③은 나오지 않아요). self: BTC의 봉인지 (강한 장에서 힘이 없는 알트를 파는 ⑥은 BTC에 나오지 않아요).
   결과는 차트와 스캐너가 같이 써요 */
function ewCore(c, p, fu, lu, tick, au, bl, self){
  const n = c.length, mult = +p.mult, useW3 = +p.w3 !== 0, shallowMax = +p.shallow, w3Expire = Math.round(+p.w3exp), usePB = +p.pb !== 0, pbRatio = +p.pbR, pbStopMode = +p.pbStop | 0, lbk = Math.round(+p.lbk), dropMin = +p.drop / 100, pbExpire = Math.round(+p.pbexp),
    useS3 = +p.s3 !== 0, s3Drop = +p.s3Drop || 10, holdA = +p.exitA === 0, maxHold = Math.max(20, Math.round(+p.maxHold) || 200), useS4 = +p.s4 !== 0, s4MinAtr = +p.s4atr, s4Ratio = +p.s4R, s4StopMode = +p.s4Stop | 0, useS5 = +p.s5 === 1, useS6 = +p.s6 !== 0, useS7 = +p.s7 !== 0, strict = +p.strict !== 0, minRR = +p.minRR, aOnlyP = +p.longGrade === 1, num = (x, d) => x == null || x === '' || !isFinite(+x) ? d : +x, mA = num(p.multA, 2), mB = num(p.multB, .5), mU = num(p.multU, 1), needOf = k => k === 6 ? Math.max(minRR, num(p.s6RR, 2)) : minRR;
  const w3F = [1.618, 2.0, 2.618], pbF = [0.618, 1.0, 1.618], s6F = [1.0, 1.618, 2.0], EQ = 1 + 1e-9, intv = n > 1 ? c[1].time - c[0].time : 14400, bars7 = Math.min(2000, Math.max(1, Math.round(604800 / intv)));
  const atrA = sma(trueRange(c), 14), cum = new Array(n); { let s = 0; for(let i = 0; i < n; i++){ s += c[i].volume || 0; cum[i] = s } }
  /* 봉 a+1 ~ b 의 평균 거래량 (원본 volMean) */
  const volMean = (a, b) => (cum[b] - (a >= 0 ? cum[a] : 0)) / Math.max(1, b - a);
  /* 최근 lbk+1봉 최저·최고 (피벗 봉 기준으로 꺼내 씀) */
  const LO = new Array(n).fill(null), HI = new Array(n).fill(null); for(let i = lbk; i < n; i++){ let lo = Infinity, hi = -Infinity; for(let k = i - lbk; k <= i; k++){ if(c[k].low < lo) lo = c[k].low; if(c[k].high > hi) hi = c[k].high } LO[i] = lo; HI[i] = hi }
  let zdir = 0, ep = null, ei = 0, pA = null, pB = null, pC = null, iA = null, iB = null, iC = null, cIsHigh = false, lowCtx = false; const pv = [], pvI = [];
  const O = { 1:{ on:false }, 2:{ on:false }, 3:{ on:false }, 4:{ on:false }, 7:{ on:false } };   /* 대기 주문 ①②③④⑦ */
  const LV = [];                                                                                  /* 아직 살아 있는 타점들. 한 종목에서 겹쳐도 하나씩 따로 따라가요 */
  const sigs = [], track = [], regAt = new Array(n), PS = [], evs = [], FL = {}, zoneAt = new Array(n).fill(false), canAt = new Array(n).fill(false), dayAt = new Array(n).fill(0), grAt = new Array(n).fill(0);
  const rrOf = o => Math.abs(o.t1 - o.entry) / Math.max(Math.abs(o.entry - o.stop), tick);
  /* 그 봉의 알트 상태 · 알트 뒤처짐(A급 구간) · A급만 · 롱 등급(1 A급, 2 B급, 0 없음) */
  let AS = null, lag = false, aOnly = false, gr = 0;
  /* ③ 하락장 이탈 숏: BTC가 전일 종가로 신저가를 쓴 날 + 이 종목의 최근 7일 하락이 한도 안 (체결되는 봉에서 확인).
     ⑥ 상승장 낮은 고점 숏: 상승장이고 알트가 뒤처지지 않은 날 + 7일 하락이 한도 안 + BTC가 아님 */
  let gap = null, s3Z = false, chg7 = null, s3c = false, s6c = false;
  /* 걸어 둔 롱(①②)의 위험 배수. 상승장의 ①은 따로 (날이 바뀌며 달라지면 포지션 크기를 다시 알려요) */
  let wt = [0, 1, 1];
  /* 타점이 끝났을 때: y 끝난 가격. net = 원본의 과거 통계와 같은 비용을 뺀 R (왕복 수수료 0.15%, 펀딩비 하루 0.03%, 손절 미끄러짐 0.1%, 본절 부근에서는 0.05%) */
  const finish = (T, i, y, res, text) => { const s = T.sig, sp = s.risk / s.entry, g = T.got + (T.keep ? 1 : 1 - T.stage / 3) * (y - s.entry) * T.dir / s.risk, a = g - .0015 / sp;
    Object.assign(s, { res, endI: i, endPx: y, stage: T.stage, live: false, net: a - .0003 * (i - T.i0) * intv / 86400 / sp - (a < -.5 ? .001 : a <= .05 ? .0005 : 0) / sp }); track.push({ i, y, up: (T.dir > 0) === ((y - s.entry) * T.dir > 0), text, end: true, sig: s }) };
  /* 익절1(k = 1)이나 익절2(k = 2)를 지났을 때: 1/3씩 익절하는 자리는 1/3을 확정하고 손절을 ns로 옮겨요 */
  const step = (T, i, k, y, ns) => { const s = T.sig; T.stage = k; if(!T.keep){ T.got += (y - s.entry) * T.dir / s.risk / 3; T.stop = ns } track.push({ i, y, up: T.dir > 0, text: `익절${k} ${T.keep ? '지점 통과 · 계속 보유' : k === 1 ? '도달 · 손절을 진입가로' : '도달 · 손절을 익절1로'}`, sig: s }) };
  /* 롱(①②): 알트가 뒤처진 구간(A급)에서는 거래량 조건을 보지 않고, "A급만"이면 B급은 통과시키지 않아요. 숏은 그대로 */
  const passV = (k, o, rg) => regOkOf(k, rg, lag) && (k <= 2 ? (o.volOK || lag) && (!aOnly || lag) : o.volOK) && (k !== 3 || s3c) && rrOf(o) >= minRR, passOf = (k, o, rg) => o.on && passV(k, o, rg);
  let prevPass = {};
  for(let i = 0; i < n; i++){ const b = c[i], atrv = atrA[i], f = fu(b.time), l = lu(b.time), regime = f ? (l ? 2 : 1) : (l ? 3 : 4); regAt[i] = regime;
    { const z0 = s3Z; gap = bl ? bl(b.time) : null; s3Z = regime === 4 && gap != null && gap <= 0.0001; chg7 = i >= bars7 ? b.open / c[i - bars7].open - 1 : null; s3c = s3Z && chg7 != null && chg7 > -s3Drop / 100; if(useS3 && s3Z && !z0 && i) evs.push({ i, kind: 's3' }) }
    /* 알트 상태 (전일 확정). 바뀌면 알림: 알트 상태 변경, 롱 A급 구간(장세 일치 + 알트 뒤처짐) 시작·끝 */
    const pAS = AS, pZone = i > 0 && zoneAt[i - 1]; AS = au ? au(b.time) : null; lag = !!AS && AS.lag; aOnly = !!AS && aOnlyP; gr = !AS ? 0 : lag ? 1 : 2; grAt[i] = gr;
    const s6Z = regime === 2 && !!AS && !lag && !self; s6c = s6Z && chg7 != null && chg7 > -s3Drop / 100;
    /* 신호가 나올 수 있는 날인지: 숏 −1, 롱 1, 쉬는 날 0 (B급 롱 ②와 숏 ⑥이 모두 되는 날은 원본처럼 숏으로) */
    dayAt[i] = (regime === 2 ? useS6 && s6Z : regime === 3 ? useS4 || useS7 : regime === 4 && useS3 && s3Z) ? -1 : regime <= 2 && (!aOnly || lag) ? 1 : 0; canAt[i] = dayAt[i] !== 0;
    const wt0 = wt, wg = gr === 1 ? mA : gr === 2 ? mB : 1; wt = [0, bullOf(1, regime, gr) ? mU : wg, wg];
    const zone = zoneAt[i] = lag && (regime === 1 || regime === 2), altChg = !!AS && !!pAS && lag !== pAS.lag;
    if(altChg) evs.push({ i, kind: 'alt', lag, rel: AS.rel }); if(i > 0 && zone !== pZone) evs.push({ i, kind: 'zone', on: zone });
    const O0 = {}; for(const k of ORD) O0[k] = O[k].on ? O[k] : null;   /* 이 봉이 열릴 때 걸려 있던 주문 */
    /* ATR 지그재그. 피벗은 봉이 끝났을 때만 확정해요 (맨 끝 봉은 아직 진행 중이라, 봉 중간의 작은 ATR 때문에 확정된 것처럼 보였다가 사라질 수 있어요) */
    let newPivot = false;
    if(ep == null){ ep = b.high; ei = i }
    else { const th = atrv == null ? NaN : atrv * mult * EQ;   /* EQ = 문턱과 딱 같은 값이 더하기 오차 때문에 넘은 것처럼 보이지 않게 (차트 · 스캐너 · 서버는 앞에 받은 봉 수가 달라서 오차도 조금씩 달라요) */
      if(zdir >= 0){ if(b.high >= ep){ ep = b.high; ei = i } else if(ep - b.low > th && i < n - 1){ pA = pB; pB = pC; pC = ep; iA = iB; iB = iC; iC = ei; cIsHigh = true; newPivot = true; zdir = -1; ep = b.low; ei = i } }
      else { if(b.low <= ep){ ep = b.low; ei = i } else if(b.high - ep > th && i < n - 1){ pA = pB; pB = pC; pC = ep; iA = iB; iB = iC; iC = ei; cIsHigh = false; newPivot = true; zdir = 1; ep = b.high; ei = i } } }
    /* 대기 주문 체결·취소 (새 피벗 처리보다 먼저). ②④⑦ 지정가는 한 봉에서 취소와 체결이 겹치면 취소 */
    const fired = [], isNew = {};
    { const o = O[1]; if(o.on){ if(b.low <= o.cancel || i - o.bar > w3Expire) o.on = false; else if(b.high > o.entry){ fired.push(1); o.on = false } } }
    { const o = O[2]; if(o.on){ if(b.high > o.cancel || i - o.bar > pbExpire) o.on = false; else if(b.low <= o.entry){ fired.push(2); o.on = false } } }
    { const o = O[3]; if(o.on){ if(b.high >= o.cancel || i - o.bar > w3Expire) o.on = false; else if(b.low < o.entry){ fired.push(3); o.on = false } } }
    { const o = O[4]; if(o.on){ if(b.low < o.cancel || i - o.bar > pbExpire) o.on = false; else if(b.high >= o.entry){ fired.push(4); o.on = false } } }
    { const o = O[7]; if(o.on){ if(b.low < o.cancel || i - o.bar > pbExpire) o.on = false; else if(b.high >= o.entry){ fired.push(7); o.on = false } } }
    let s5 = null, s6 = null;
    if(newPivot){ pv.push(pC); pvI.push(iC); if(pv.length > 6){ pv.shift(); pvI.shift() }
      const vBase = iB == null ? null : volMean(Math.max(0, iB - 101), iB - 1), vLegBC = iB == null || !(vBase > 0) ? null : volMean(iB, iC) / vBase,
        vBaseA = iA == null ? null : volMean(Math.max(0, iA - 101), iA - 1), vLegAB = iA == null || !(vBaseA > 0) ? null : volMean(iA, iB) / vBaseA,
        vAB = iA == null ? null : volMean(iA, iB), v21 = vAB == null || !(vAB > 0) ? null : volMean(iB, iC) / vAB, fx = x => x == null ? '자료 없음' : x.toFixed(2) + '배';
      if(cIsHigh && useS5 && pv.length === 6){ const [q0, q1, q2, q3, q4, q5] = pv, v1 = q1 - q0, v3 = q3 - q2, v5 = q5 - q4;
        if(q2 > q0 && q4 > q2 && q3 > q1 && q5 > q3 && !(v3 < v1 && v3 < v5) && b.close > q4 * 1.003)
          s5 = { entry: b.close, stop: q5 + 0.1 * atrv, t1: q4, t2: q2, t3: q0, leg: v5, volOK: true, pts: pv.map((y, m) => ({ i: pvI[m], y })), nm: ['0', '1', '2', '3', '4', '5'], info: `5파 거래량: 평소의 ${fx(vLegBC)}\n5파/1파 길이 ${(v5 / v1).toFixed(2)}, 3파/1파 ${(v3 / v1).toFixed(2)}\n참고: 5파 거래량 크기는 과거 성과와 뚜렷한 관계가 없었음` } }
      if(!cIsHigh){
        /* 저점 피벗 봉 기준으로 직전 lbk봉 안의 최저가인지, 그 구간 고점 대비 충분히 내렸는지 */
        lowCtx = LO[iC] != null && pC <= LO[iC] && (1 - pC / HI[iC]) >= dropMin;
        if(useW3 && pA != null && pC > pA && pB > pA){ const leg = pB - pA, r2 = (pB - pC) / leg;
          if(r2 < shallowMax && b.close < pB){ const c1 = v21 == null ? '' : v21 >= 1.0 ? '\n→ 눌림 거래량이 1파 이상: 과거 성과 좋음(+0.2R 이상)' : v21 < 0.5 ? '\n→ 눌림 거래량이 1파의 절반 미만: 과거 성과 나쁨(-0.07R)' : '', c2 = vLegAB == null ? '' : vLegAB >= 2.5 ? '\n→ 1파 거래량 과열(2.5배 이상): 재돌파 확률 38%로 낮음' : vLegAB < 0.7 ? '\n→ 1파 거래량 약함: 과거 성과 0 근처' : '';
            O[1] = { on:true, entry: pB, cancel: pC, stop: pC - 0.1 * atrv, t1: pC + w3F[0] * leg, t2: pC + w3F[1] * leg, t3: pC + w3F[2] * leg, bar: i, leg, volOK: v21 == null || v21 >= 0.75, pts: [{ i: iA, y: pA }, { i: iB, y: pB }, { i: iC, y: pC }], nm: ['0', '1', '2'],
              info: `2파 되돌림 ${(r2 * 100).toFixed(0)}%\n1파 거래량: 평소의 ${fx(vLegAB)}\n2파 거래량: 1파의 ${fx(v21)}${c1}${c2}` }; isNew[1] = 1 } }
        if(useS4 && pB != null && pB > pC && (pB - pC) * EQ >= s4MinAtr * atrv){ const legS = pB - pC, eS = pC + s4Ratio * legS;
          /* 숏 목표는 비율(로그) 기준: 레그 저점 × (저점/고점)^배수. 산술 확장은 큰 하락 뒤 0 아래로 내려감 */
          if(b.close < eS){ O[4] = { on:true, entry: eS, cancel: pC, stop: (s4StopMode === 0 && s4Ratio < 0.75 ? pC + 0.786 * legS : pB) + 0.1 * atrv, t1: pC * Math.pow(pC / pB, pbF[0]), t2: pC * Math.pow(pC / pB, pbF[1]), t3: pC * Math.pow(pC / pB, pbF[2]), bar: i, leg: legS, volOK: true, pts: [{ i: iB, y: pB }, { i: iC, y: pC }], nm: ['고점', '하락'],
            info: `하락 레그 크기: ATR의 ${(legS / atrv).toFixed(1)}배, ${(legS / pB * 100).toFixed(1)}%\n하락 레그 거래량: 평소의 ${fx(vLegBC)}\n참고: 거래량 크기에 따른 성과 차이는 작았음` }; isNew[4] = 1 }
          else O[4].on = false }
        /* ⑦ 피벗 O(고점) → X(저점) → A(고점) → B(저점, 방금 확정): 하락 임펄스 뒤 상승 ABC 조정의 C = A 지점에 숏 */
        if(useS7 && pv.length >= 4){ const o7 = pv[pv.length - 4], x7 = pA, a7 = pB, b7 = pC, imp7 = o7 - x7, ca7 = a7 - x7;
          if(imp7 > 0 && ca7 > 0 && b7 > x7 && b7 < a7){ const rB7 = (a7 - b7) / ca7;
            if(rB7 >= 0.382 && rB7 <= 0.886 && ca7 / imp7 <= 0.618){ const e7 = b7 + ca7;
              if(e7 < o7 && e7 > a7 && b.close < e7){ O[7] = { on:true, entry: e7, cancel: b7, stop: e7 + 1.5 * atrv, t1: b7, t2: x7, t3: Math.max(x7 - 0.618 * ca7, tick), bar: i, leg: ca7, volOK: true,
                pts: [{ i: iA, y: x7 }, { i: iB, y: a7 }, { i: iC, y: b7 }], nm: ['X', 'A', 'B'], info: `A파: 하락 임펄스의 ${(ca7 / imp7 * 100).toFixed(0)}%\nB 되돌림: A파의 ${(rB7 * 100).toFixed(0)}%\nA파 거래량: 평소의 ${fx(vLegAB)}\nB파 거래량: A파의 ${fx(v21)}\n참고: 거래량에 따른 성과 차이는 따로 검증하지 않았음` }; isNew[7] = 1 } } } } }
      else {
        /* ⑥ 하락 1파(P0 고점 → P1 저점) 뒤 반등이 1파의 절반을 못 가고 꺾여 낮은 고점 P2가 확정된 이 봉의 종가에 숏. 장세 조건(s6c)은 아래에서 봐요 */
        if(useS6 && pA != null && pC < pA && pB < pA){ const leg6 = pA - pB, r6 = (pC - pB) / leg6, fl6 = x => Math.max(x, pC * 0.02);
          if(r6 < 0.5 && b.close > pB) s6 = { entry: b.close, stop: pC + 0.1 * atrv, t1: fl6(pC - s6F[0] * leg6), t2: fl6(pC - s6F[1] * leg6), t3: fl6(pC - s6F[2] * leg6), leg: leg6, volOK: true, pts: [{ i: iA, y: pA }, { i: iB, y: pB }, { i: iC, y: pC }], nm: ['0', '1', '2'],
            info: `반등 되돌림 ${(r6 * 100).toFixed(0)}%\n하락 1파 거래량: 평소의 ${fx(vLegAB)}\n반등 거래량: 1파의 ${fx(v21)}\n참고: 익절1 손익비가 클수록 나았음(2~3 +0.6R, 3 이상 +1.0R, 상위 80종목)` } }
        if(useS3 && pA != null && pC < pA && pB < pA){ const legD = pA - pB, rD = (pC - pB) / legD;
          if(b.close > pB){ const fl3 = x => Math.max(x, pC * 0.02);   /* 목표가 0 아래로 내려가지 않게 반등 고점의 2%가 바닥 */
            O[3] = { on:true, entry: pB, cancel: pC, stop: pC + 0.1 * atrv, t1: fl3(pC - w3F[0] * legD), t2: fl3(pC - w3F[1] * legD), t3: fl3(pC - w3F[2] * legD), bar: i, leg: legD, volOK: true, pts: [{ i: iA, y: pA }, { i: iB, y: pB }, { i: iC, y: pC }], nm: ['0', '1', '2'],
              info: `반등 되돌림 ${(rD * 100).toFixed(0)}%\n하락 1파 거래량: 평소의 ${fx(vLegAB)}\n반등 거래량: 1파의 ${fx(v21)}\n참고: 되돌림 깊이나 거래량에 따른 성과 차이는 작았음` }; isNew[3] = 1 } }
        if(usePB && lowCtx && pB != null && pC > pB){ const legU = pC - pB, eU = pC - pbRatio * legU;
          if(b.close > eU){ const e1 = vLegBC == null ? '' : vLegBC >= 1.0 && vLegBC < 2.5 ? '\n→ 임펄스 거래량 1~2.5배: 과거 성과 좋음(+0.25R)' : vLegBC >= 2.5 ? '\n→ 임펄스 거래량 과열: 과거 성과 낮음(+0.09R)' : '';
            O[2] = { on:true, entry: eU, cancel: pC, stop: pbStopMode === 0 ? Math.max(eU - 1.5 * atrv, pB - 0.1 * atrv) : pbStopMode === 1 && pbRatio < 0.75 ? pC - 0.786 * legU - 0.1 * atrv : pB - 0.1 * atrv, t1: pC + pbF[0] * legU, t2: pC + pbF[1] * legU, t3: pC + pbF[2] * legU, bar: i, leg: legU,
              volOK: vLegBC == null || vLegBC >= 1.0, pts: [{ i: iB, y: pB }, { i: iC, y: pC }], nm: ['저점', '임펄스'], info: `임펄스 크기: ATR의 ${(legU / atrv).toFixed(1)}배, +${(legU / pB * 100).toFixed(1)}%\n임펄스 거래량: 평소의 ${fx(vLegBC)}${e1}` }; isNew[2] = 1 }
          else O[2].on = false } } }
    /* 대기 주문 알림 (엄선 통과 기준). 봉이 열릴 때 정해지는 일: 날이 바뀌며 조건에 들어온 주문(in)과 벗어난 주문(out), 조건은 그대로인데 위험 배수가 달라진 롱(size).
       봉이 끝날 때 정해지는 일: 걸어 둔 주문이 체결 없이 취소되거나 새 주문으로 바뀜(gone), 새 주문이 생김(arm) */
    const pass = {}; ORD.forEach(k => { pass[k] = passOf(k, O[k], regime); const o0 = O0[k], p0 = !!o0 && passV(k, o0, regime), fd = fired.includes(k), g = k <= 2 ? gr : 0;
      if(p0 && !prevPass[k]) evs.push({ i, k, kind: 'in', o: { ...o0 }, gr: g, hit: fd, stay: pass[k] && !isNew[k] });
      if(prevPass[k] && !p0) evs.push({ i, k, kind: 'out' });
      if(prevPass[k] && p0 && k <= 2 && wt[k] !== wt0[k]) evs.push({ i, k, kind: 'size', o: { ...o0 }, gr: g, hit: fd, stay: pass[k] && !isNew[k] });
      if(p0 && !fd && (!O[k].on || isNew[k])) evs.push({ i, k, kind: 'gone', why: isNew[k] ? '새 파동이 확정돼 주문이 바뀜' : '취소 가격 도달 또는 대기 기간 만료' });
      if(pass[k] && isNew[k]) evs.push({ i, k, kind: 'arm', o: { ...O[k] }, gr: g }) });
    PS[i] = pass; prevPass = pass;
    /* 살아 있는 타점의 진행 (1/3씩 익절, 익절1 뒤 본절, 익절2 뒤 익절1로 손절 이동. 롱 A급은 손절을 그대로 두고 익절3까지 보유. maxHold봉이 지나면 정리). 같은 봉에서 손절과 익절에 모두 닿으면 손절로 봐요 */
    for(let m = LV.length - 1; m >= 0; m--){ const T = LV[m], s = T.sig, hit = y => ((T.dir > 0 ? b.high : b.low) - y) * T.dir >= 0; let E = null;
      if(((T.dir > 0 ? b.low : b.high) - T.stop) * T.dir <= 0) E = [T.stop, ...(T.stage === 0 || T.keep ? ['stop', '손절'] : T.stage === 1 ? ['be', '본절 종료'] : ['tp1', '익절1 가격에서 종료'])];
      else { if(T.stage === 0 && hit(s.t1)) step(T, i, 1, s.t1, s.entry); if(T.stage === 1 && hit(s.t2)) step(T, i, 2, s.t2, s.t1);
        if(T.stage === 2 && hit(s.t3)) E = [s.t3, 'tp3', '익절3 도달']; else if(i - T.i0 >= maxHold) E = [b.close, 'time', `${Math.round(maxHold * intv / 86400)}일 지나 정리`] }
      s.stage = T.stage; s.cur = T.stop; if(E){ finish(T, i, ...E); LV.splice(m, 1) } }
    /* 새 타점 (원본 순서: ① ② ③ ④ ⑦ ⑥ ⑤) */
    const emit = (code, o) => { const isLong = code <= 2, fl = x => isLong ? x : Math.max(x, tick), t1 = code === 5 ? o.t1 : fl(o.t1), t2 = code === 5 ? o.t2 : fl(o.t2), t3 = code === 5 ? o.t3 : fl(o.t3);
      /* 롱은 알트 뒤처짐이면 거래량 조건을 보지 않고, "A급만"이면 B급은 엄선에서 빠져요. 등급은 엄선 통과한 롱에만 */
      const risk = Math.max(Math.abs(o.entry - o.stop), tick), rr1 = Math.abs(t1 - o.entry) / risk, regOK = regOkOf(code, regime, lag) && (code !== 3 || s3c) && (code !== 6 || s6c), volOK = isLong ? o.volOK || lag : o.volOK, gradeOK = !(isLong && aOnly && gr === 2),
        aligned = regOK && volOK && rr1 >= needOf(code) && gradeOK, g = aligned && isLong ? gr : 0, six = code === 6;
      if(prevPassAt(i - 1, code) && !aligned) evs.push({ i, k: code, kind: 'miss' });
      if(!(aligned || !strict)) return;
      const s = { i, code, isLong, entry: o.entry, stop: o.stop, t1, t2, t3, risk, rr1, rr2: Math.abs(t2 - o.entry) / risk, rr3: Math.abs(t3 - o.entry) / risk, aligned, regOK, volOK, vol0: o.volOK, gradeOK, need: needOf(code), grade: g, gr: isLong ? gr : 0, bull: bullOf(code, regime, gr), btc: six && !!self, alt: (isLong || six) && AS ? AS.rel : null, lag: (isLong || six) && lag, regime, keep: g === 1 && holdA, gap: code === 3 ? gap : null, chg7: code === 3 || six ? chg7 : null, leg: o.leg, pts: o.pts, nm: o.nm, info: o.info, stage: 0, cur: o.stop, live: true, res: null }, T = { sig: s, dir: isLong ? 1 : -1, stop: o.stop, stage: 0, keep: s.keep, got: 0, i0: i };
      sigs.push(s); if(((isLong ? b.low : b.high) - o.stop) * T.dir <= 0) finish(T, i, o.stop, 'stop0', '진입 봉에서 손절'); else LV.push(T) };
    const prevPassAt = (j, k) => j >= 0 && PS[j] && PS[j][k];
    for(const code of ORD) if(fired.includes(code)){ FL[code] = i; emit(code, O[code]) }   /* FL = 타점마다 마지막으로 체결된 봉 (조건에 안 맞은 체결도) */
    /* 손익비가 모자란 ⑥은 앞서 나온 좋은 ⑥을 밀어내지 않아요 (늦은 진입은 마지막으로 나온 자리만 봐요) */
    if(s6){ if(!strict || rrOf(s6) >= needOf(6)) FL[6] = i; emit(6, s6) }
    if(s5){ FL[5] = i; emit(5, s5) }
  }
  const lastPass = n ? PS[n - 1] : {};
  return { sigs, track, O, pv, pvI, cIsHigh, ep, regime: n ? regAt[n - 1] : 4, regAt, atr: n ? atrA[n - 1] : null, pass: lastPass, evs, fl: FL, gap, s3Z, s3c, s6c, need6: needOf(6), chg7, zoneAt, canAt, dayAt, grAt, alt: AS, gr, lag, aOnly, self: !!self };
}

/* 늦은 진입 (v3.2): 이미 체결된 타점 s에 지금 가격(마지막 봉)으로 따라 들어가도 되는지.
   체결 뒤 bars봉 안 + 체결된 봉에서 손절에, 그 뒤로 손절이나 익절1에 닿지 않음 + 유리한 쪽으로 손절폭의 max배 넘게 달아나지 않음 + 장세(rg)가 그대로(any가 1이면 안 봄, 2면 엄선 조건도 안 봄) + 손절까지 0.3% 이상.
   손절과 익절은 원래 가격 그대로 쓰고 포지션만 지금 가격의 손절폭으로 다시 계산해요. size × 위험(계좌의 %) × 100 = 포지션(계좌의 %), 처음 계획의 1.5배까지만 */
function ewLate(c, s, rg, max, bars, any){
  const n = c.length, d = s.isLong ? 1 : -1, x = c[n - 1].close, ago = n - 1 - s.i, lim = s.entry + d * max * Math.abs(s.entry - s.stop), gap = Math.abs(x - s.stop) / x * 100, gap0 = Math.max(Math.abs(s.entry - s.stop) / s.entry * 100, 0.01);
  let alive = d > 0 ? c[s.i].low > s.stop : c[s.i].high < s.stop;
  for(let i = s.i + 1; alive && i < n; i++) if(d > 0 ? c[i].low <= s.stop || c[i].high >= s.t1 : c[i].high >= s.stop || c[i].low <= s.t1) alive = false;
  const why = !s.aligned && any !== 2 ? 'weak' : !alive ? 'hit' : !(any || lateReg(s.code, rg)) ? 'reg' : ago > bars ? 'old' : (x - lim) * d > 0 ? 'far' : !((x - s.stop) * d > 0 && gap >= 0.3) ? 'near' : '';
  return { ok: !why, why, alive, ago, lim, gap, gap0, x, size: Math.min(1 / Math.max(gap, 0.01), 1.5 / gap0) };
}
/* 스캐너가 한 코인에서 볼 것 (원본 스캐너의 one · recent). R = ewCore의 결과
   pend 걸어 둘 주문 { nw 하루 안에 새로 생겼거나 조건에 들어옴, into 이 봉이 열리며 들어옴, gc 롱의 위험 배수가 바뀌어 크기가 달라짐 } · late 타점마다 마지막 체결 { ok 지금 들어가도 됨, why 아니면 그 까닭 } ·
   out 지금 걸려 있지 않은데 하루 안에 빼야 했던 주문 { now 이 봉이 열리며 벗어남 }. rk = 위험(계좌의 %, 기본 위험 × 등급 배수), w = 손절폭(%), size = 포지션(계좌의 %) */
function ewPlan(c, R, p){
  const last = c.length - 1, T0 = c[last].time, strict = +p.strict !== 0, num = (x, d) => x == null || x === '' || !isFinite(+x) ? d : +x, max = Math.max(0, num(p.lateMax, .5)), bars = Math.max(1, Math.round(num(p.lateBars, 18))), at = e => c[e.i].time;
  /* gNo = 롱의 위험 배수를 정하는 등급 (상승장의 ①은 A급이어도 배수가 따로라 3) */
  const gNo = (k, i) => bullOf(k, R.regAt[i], R.grAt[i]) ? 3 : R.grAt[i];
  const plan = (k, o, g, keep, bull) => { const w = Math.max(Math.abs(o.entry - o.stop) / o.entry * 100, .01), rk = num(p.riskPct, .5) * (k > 2 ? num(p.multS, 1) : g === 1 ? (bull ? num(p.multU, 1) : num(p.multA, 2)) : g === 2 ? num(p.multB, .5) : 1); return { code: k, g, bull: !!bull, entry: o.entry, stop: o.stop, t1: o.t1, t3: o.t3, w, rk, size: rk / w * 100, keep } };
  const pend = ORD.filter(k => R.O[k].on && (!strict || R.pass[k])).map(k => { const o = R.O[k], g = k <= 2 && R.pass[k] ? R.gr : 0, E = R.evs.filter(e => e.k === k && e.kind === 'in' && e.stay && e.i >= o.bar), i1 = E.length ? E[E.length - 1].i : -1, t = c[o.bar].time;
    return { ...plan(k, o, g, g === 1 && +p.exitA === 0, bullOf(k, R.regime, g)), t, into: i1 === last, nw: i1 === last || t >= T0 - 86400 || (i1 >= 0 && c[i1].time > T0 - 86400), gc: k <= 2 && last > 0 && gNo(k, last) !== gNo(k, last - 1) } });
  const late = [...ORD, 5, 6].map(k => { const s = R.sigs.filter(q => q.code === k).pop(); if(!s || s.btc) return null; const z = ewLate(c, s, R.regime, max, bars, strict ? 0 : 2), why = R.fl[k] !== s.i ? 'hit' : z.why, q = plan(k, s, s.isLong ? s.gr : 0, s.keep, s.bull);
    return { ...q, i: s.i, t: c[s.i].time, age: z.ago, lim: z.lim, x: z.x, gap: z.gap, now: q.rk * 100 * z.size, ok: !why, why, aligned: s.aligned } }).filter(Boolean);
  /* 어제 오전 9시에 봉이 열리며 벗어난 것은 어제 정리에 이미 나왔으니 빼요 */
  const out = ORD.filter(k => !pend.some(q => q.code === k) && R.fl[k] !== last).map(k => { const E = R.evs.filter(e => e.k === k && (e.kind === 'gone' ? at(e) >= T0 - 86400 : (e.kind === 'out' || e.kind === 'miss') && at(e) > T0 - 86400)); return E.length ? { code: k, now: E.some(e => e.kind === 'out' && e.i === last) } : null }).filter(Boolean);
  return { pend, late, out, plan };
}

/* 이 차트에서 원본 전략(엘리엇 타점 전략 v3.4) 규칙 그대로 굴린 결과. 차트와 검증 스크립트가 같이 써요.
   한 번에 한 포지션(포지션이 있는 동안 체결된 타점은 건너뜀), 익절1/2/3에서 1/3씩, 익절1에 닿은 봉이 끝나면 손절을 진입가로, 익절2 뒤에는 익절1로, 최대 200봉, 수수료 편도 0.075%.
   롱 A급은 holdA면 손절을 옮기지 않고 전량을 익절3까지 들고 가요.
   봉 안의 가격 순서는 트레이딩뷰 전략 테스터처럼: 시가가 고가에 더 가까우면 시가 → 고가 → 저가 → 종가, 아니면 시가 → 저가 → 고가 → 종가.
   R은 계획 진입가와 손절가의 거리를 1R로 보고, 계좌는 거래당 위험(기본 % × 등급 배수)으로 복리 계산해요 */
const EW_FEE = 0.00075, EW_W = [0.334, 0.333, 0.333];
function ewTrades(c, S, o){
  const n = c.length, rk = (+o.riskPct || 0.5) / 100, maxHold = Math.max(10, Math.round(+o.maxHold) || 200), mOf = s => s.isLong ? (s.gr === 1 ? (s.bull ? (o.mU == null ? 1 : o.mU) : o.mA) : s.gr === 2 ? o.mB : 1) : s.btc ? 0 : o.mS, out = [], at = new Map();
  S.forEach(s => { if(s.i >= n) return; const L = at.get(s.i) || []; L.push(s); at.set(s.i, L) });
  const path = b => b.high - b.open <= b.open - b.low ? [b.open, b.high, b.low, b.close] : [b.open, b.low, b.high, b.close];
  /* 진입 주문이 봉 안 어디서 체결되는지: 경로 위 위치(0 = 시가)와 가격. ① 스탑 매수 ③ 스탑 매도 ②④⑦ 지정가 ⑤⑥ 종가 */
  const fillOf = (s, P) => { const E = s.entry; if(atEnd(s)) return { pos: 3, px: P[3] };
    const up = s.code === 1 || (!s.isLong && s.code !== 3); if(up ? P[0] >= E : P[0] <= E) return { pos: 0, px: P[0] };
    for(let k = 0; k < 3; k++){ const a = P[k], b = P[k + 1]; if(up ? b >= E && a < E : b <= E && a > E) return { pos: k + (E - a) / (b - a), px: E } } return null };
  let T = null, eq = 1, peak = 1, mdd = 0, skip = 0;
  /* 경로 한 구간(a → b)에서 남은 물량 처리: 손절은 남은 것을 모두, 익절은 닿은 것부터 1/3씩 */
  const walk = (a, b) => { const d = T.d; if(a === b) return;
    if((b - a) * d < 0){ if((b - T.stop) * d <= 0){ T.left.forEach(k => T.ex.push([k, T.stop])); T.left = []; T.why = ['stop', 'be', 'tp1'][T.lvl] } }
    else T.left = T.left.filter(k => { const t = T.t[k]; if((b - t) * d >= 0){ T.ex.push([k, t]); T.stage = Math.max(T.stage, k + 1); return false } return true }) };
  const open0 = (x) => { const d = T.d; if((x - T.stop) * d <= 0){ T.left.forEach(k => T.ex.push([k, x])); T.left = []; T.why = ['stop', 'be', 'tp1'][T.lvl]; return }
    T.left = T.left.filter(k => { if((x - T.t[k]) * d >= 0){ T.ex.push([k, x]); T.stage = Math.max(T.stage, k + 1); return false } return true }) };
  const close = (i) => { const s = T.s, risk = Math.max(s.risk, 1e-12); let r = 0, g = 0; T.ex.forEach(([k, x]) => { r += EW_W[k] * ((x - T.px) * T.d - EW_FEE * (T.px + x)) / risk; g += EW_W[k] * (x - T.px) * T.d / risk });
    const tr = { i0: T.i0, i1: i, code: s.code, rk: risk, g, isLong: s.isLong, gr: s.isLong ? s.gr : 0, m: T.m, R: r, why: T.left.length ? 'open' : T.stage === 3 ? 'tp3' : T.why || 'time', px: T.px, stage: T.stage };
    s.tr = tr; out.push(tr); if(tr.why !== 'open'){ eq *= 1 + r * rk * T.m; peak = Math.max(peak, eq); mdd = Math.max(mdd, 1 - eq / peak) } T = null };
  for(let i = 0; i < n; i++){ const b = c[i], P = path(b); let from = 0, fx = null;
    if(!T){ /* 이 봉에 체결된 타점 (포지션이 없을 때만): 경로에서 먼저 닿는 것 하나 */
      let best = null; (at.get(i) || []).forEach(s => { const m = mOf(s); if(!(m > 0) || atEnd(s)) return; const f = fillOf(s, P); if(f && (!best || f.pos < best.f.pos)) best = { s, f, m } });
      if(best){ const s = best.s; T = { s, i0: i, d: s.isLong ? 1 : -1, px: best.f.px, stop: s.stop, lvl: 0, keep: !!o.holdA && s.isLong && s.gr === 1, t: [s.t1, s.t2, s.t3], left: [0, 1, 2], ex: [], stage: 0, m: best.m, why: null }; if(T.keep) T.t = [s.t3, s.t3, s.t3];
        (at.get(i) || []).forEach(x => { if(x !== s && !atEnd(x)){ x.skip = true; skip++ } }); from = Math.floor(best.f.pos); fx = best.f.px } }
    else (at.get(i) || []).forEach(x => { if(!atEnd(x)){ x.skip = true; skip++ } });
    if(T){ if(fx == null) open0(P[0]); let a = fx != null ? fx : P[0];
      for(let k = from; k < 3 && T.left.length; k++){ walk(a, P[k + 1]); a = P[k + 1] }
      if(!T.left.length) close(i);
      else { if(i > T.i0 && !T.keep){ const fav = T.d > 0 ? b.high : b.low;
          if((fav - T.t[1]) * T.d >= 0){ T.stop = T.d > 0 ? Math.max(T.stop, T.t[0]) : Math.min(T.stop, T.t[0]); T.lvl = 2 }
          else if((fav - T.t[0]) * T.d >= 0 && T.lvl < 1){ T.stop = T.d > 0 ? Math.max(T.stop, T.px) : Math.min(T.stop, T.px); T.lvl = 1 } }
        if(i - T.i0 >= maxHold){ T.left.forEach(k => T.ex.push([k, b.close])); T.left = []; T.why = 'time'; close(i) } } }
    /* ⑤⑥은 봉 마감에 시장가: 그때 포지션이 없으면 들어가요 (엄선을 껐을 때 둘이 겹치면 원본처럼 ⑤가 먼저) */
    (at.get(i) || []).filter(x => atEnd(x) && !x.tr && !x.skip && mOf(x) > 0).sort((x, y) => x.code - y.code).forEach(x => { if(T){ x.skip = true; skip++ } else T = { s: x, i0: i, d: -1, px: b.close, stop: x.stop, lvl: 0, t: [x.t1, x.t2, x.t3], left: [0, 1, 2], ex: [], stage: 0, m: mOf(x), why: null } }) }
  let openT = null; if(T){ const s = T.s, risk = Math.max(s.risk, 1e-12), x = c[n - 1].close; let r = 0; T.ex.forEach(([k, y]) => { r += EW_W[k] * ((y - T.px) * T.d - EW_FEE * (T.px + y)) / risk }); T.left.forEach(k => { r += EW_W[k] * ((x - T.px) * T.d - EW_FEE * (T.px + x)) / risk });
    openT = { i0: T.i0, code: s.code, isLong: s.isLong, gr: s.isLong ? s.gr : 0, R: r, stage: T.stage, stop: T.stop, px: T.px, rk: risk, t: T.t, keep: !!T.keep, rem: T.left.reduce((a, k) => a + EW_W[k], 0), got: T.ex.reduce((a, [k, y]) => a + EW_W[k] * (y - T.px) * T.d / risk, 0) }; s.tr = { ...openT, why: 'open' } }
  const done = out.filter(t => t.why !== 'open'), agg = L => { const k = L.length; return { n: k, win: k ? L.filter(t => t.R > 0).length / k * 100 : null, avgR: k ? L.reduce((a, t) => a + t.R, 0) / k : null, sumR: L.reduce((a, t) => a + t.R, 0) } };
  return { ...agg(done), ret: (eq - 1) * 100, mdd: mdd * 100, open: openT, skip, trades: done, A: agg(done.filter(t => t.isLong && t.gr === 1)), B: agg(done.filter(t => t.isLong && t.gr !== 1)), S: agg(done.filter(t => !t.isLong)),
    code: Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map(k => [k, agg(done.filter(t => t.code === k))])), from: c[0].time, to: c[n - 1].time };
}
/* 최근 신호를 하나씩 따로 굴린 결과: 끝난 것은 { t0, t, … g }, 아직 들고 있는 것은 open:1 (모양은 다른 지표의 _open()과 같아요). 스캐너가 근거를 셀 때도 써요 (js/evid.js) */
const ownName = x => MARK[x.code] + (x.isLong && x.gr ? (x.gr === 1 ? ' A급' : ' B급') : ''), ownHist = c => x => ({ t0: c[x.i0].time, t: c[x.i1].time, d: x.isLong ? 1 : -1, e: x.px, rk: x.rk, g: x.g, nm: ownName(x) });
const ewOwn = (c, S, p, int) => { const maxHold = Math.max(20, Math.round(+p.maxHold) || 200), o = { riskPct: +p.riskPct || .5, mA: 1, mB: 1, mS: 1, holdA: +p.exitA === 0, maxHold }; return S.filter(s => s.i >= c.length - 1 - maxHold - 120).flatMap(s => { const q = ewTrades(c, [{ ...s, tr: undefined, skip: false }], o), x = q.open; if(!x) return q.trades.map(ownHist(c));
  const k = x.stage, z = x.keep || k > 1; return [{ open: 1, t0: c[x.i0].time, d: x.isLong ? 1 : -1, e: x.px, rk: x.rk, sl: x.stop, tp: x.t[x.keep ? 2 : k], f: z ? x.rem : EW_W[k], ns: z ? null : k ? x.t[0] : x.px, st: k, rem: x.rem, got: x.got, end: c[x.i0].time + (maxHold + 1) * int, nw: 1, nm: ownName(x) }] }) };

/* 최근 w봉의 최고(up) · 최저. 봉이 모자라면 null */
const winEdge = (a, w, up) => { const o = new Array(a.length).fill(null), q = []; let h = 0; for(let i = 0; i < a.length; i++){ while(q.length > h && (up ? a[q[q.length - 1]] <= a[i] : a[q[q.length - 1]] >= a[i])) q.pop(); q.push(i); if(q[h] <= i - w) h++; if(i >= w - 1) o[i] = a[q[h]] } return o };
/* 이중 바닥 찾기 (v3.4). 참고 그림이고 타점에는 쓰지 않아요. 1시간봉 ~ 일봉에서만.
   첫 바닥 L: 60일 가운데 가장 낮고 90일 고점보다 25% 넘게 내린 저점 · 넥라인 N: 그 뒤의 최고가 (첫 바닥보다 10% 넘게 높고 나온 지 5일이 지남) · 두 번째 바닥 S: 넥라인 뒤의 최저가 (첫 바닥보다 높고 반등의 절반 넘게 되돌림).
   첫 바닥을 깨거나 120일이 지나면 지우고, 넥라인 위로 마감한 뒤에는 3일 동안 남겨 둬요. 두 번째 바닥에서 넥라인까지 절반 넘게 올라온 뒤부터 보여요. 보일 것이 없으면 null */
function dblBottom(c, int){
  if(int < 3600 || int > 86400) return null;
  const n = c.length, D = Math.min(24, Math.max(1, Math.round(86400 / int))), lo = c.map(b => b.low), floor = winEdge(lo, 60 * D, false), roof = winEdge(c.map(b => b.high), 90 * D, true), near = winEdge(lo, 3 * D + 1, false);
  let L = null, Li = 0, N = null, Ni = 0, S = null, Si = 0, stop = null, broke = null;
  const formed = i => L != null && N != null && i - Ni >= 5 * D && N / L >= 1.1 && (S - L) / (N - L) <= 0.5;
  for(let i = 1; i < n; i++){ const b = c[i], ready = formed(i);
    if(L != null && (b.low < L || i - Li > 120 * D || (broke != null && i - broke > 3 * D))) L = null;
    if(L == null){ if(floor[i - 1] != null && b.low < floor[i - 1] && roof[i] != null && 1 - b.low / roof[i] >= 0.25){ L = b.low; Li = i; N = null; broke = null } }
    else if(broke == null){ if(ready && b.close > N){ broke = i; stop = near[i] } else if(N == null || b.high > N){ N = b.high; Ni = i; S = b.low; Si = i } else if(b.low < S){ S = b.low; Si = i } } }
  if(L == null || (broke == null && !(formed(n - 1) && c[n - 1].close >= (S + N) / 2))) return null;
  return { L, Li, N, Ni, S, Si, broke: broke != null, stop: broke == null ? near[n - 1] : stop, target: S + 1.618 * (N - L) };
}
/* 장세 r에서 할 일 (상태판의 전략 줄과 알림, 원본 v3.4). o = { A 알트 상태 { lag } 또는 null, aOnly 롱은 A급만, s6 ⑥을 보는지, self BTC 차트인지, s3 ③을 보는지, s3Z 오늘 ③이 유효한지, s3Low } */
const planOf = (r, o) => { const lag = !!o.A && o.A.lag, only = !!o.A && !!o.aOnly;
  if(r === 2 && o.A && !lag && o.s6) return (o.self ? 'BTC는 쉰다. 알트 차트에서 숏만 본다 (⑥ 낮은 고점)' : '숏만 본다 (⑥ 낮은 고점)') + (only ? '' : '. 롱 ②는 B급');
  if(r <= 2) return only && !lag ? '쉰다. 알트가 뒤처지지 않아 롱 A급이 아님' : `롱만 본다 (${r === 1 || lag ? '① 돌파, ' : ''}② 눌림)${o.A ? `. 지금 나오는 롱은 ${lag ? 'A급' : 'B급'}` : ''}`;
  if(r === 3) return '숏만 본다 (④ 반등, ⑦ ABC 끝)';
  return o.s3 && o.s3Z ? `숏만 본다 (③ 이탈). BTC가 ${o.s3Low}일 신저가라 오늘 유효` : `쉰다. 신호가 없는 것이 정상${o.s3 ? ' (BTC가 신저가로 마감한 다음 날만 숏 ③)' : ''}` };

function ewSetups(c, p, st, v){
  const n = c.length, sig = new Array(n).fill(0); if(n < 30) return { x: [], _sh:{}, _sig: sig };
  const int = c[1].time - c[0].time, simple = +p.view === 1, showStruct = +p.struct !== 0 && !simple, showForming = +p.forming !== 0 && !simple, showMap = +p.map !== 0 && !simple, showTrack = +p.track !== 0, showLevels = +p.levels !== 0, gapB = Math.max(2, Math.round(+p.gap) || 8);   /* gapB = 보유 중인 타점의 선이 지금 봉에서 오른쪽으로 몇 봉까지 가는지 */
  /* 장세: BTC 현물 일봉의 50일·200일 평균 (전일 확정). 날이 바뀌면 새 일봉까지 바로 다시 받아요 */
  const day0 = dayOf(c[n - 1].time) * 86400, B = v && v.market !== 'hl' ? hist('spot', 'BTCUSDT', '1d', v, 1000, day0) : null, mF = aboveMa(B, Math.round(+p.fLen)), mL = aboveMa(B, Math.round(+p.fLong));
  /* 알트 상태: 알트 12종 현물 일봉 (BTC 일봉은 장세와 같이 씀) */
  const altOn = +p.useAlt !== 0 && !!v && v.market !== 'hl', AR = altOn ? altRows(v, day0) : null, au = altOn && B && AR ? altFn(B, AR, Math.round(+p.altDays), +p.altLag) : null;
  const tick = Math.pow(10, -(v && v.prec != null ? v.prec : LC.autoPrec(c[n - 1].close)));
  /* ③에 쓰는 BTC 신저가 거리 (전일 확정) */
  const s3Low = Math.max(10, Math.round(+p.s3Low) || 30), bl = B && B.length ? lowFn(B, s3Low) : null, holdA = +p.exitA === 0, maxHold = Math.max(20, Math.round(+p.maxHold) || 200), holdDays = Math.round(maxHold * int / 86400) + '일';
  const selfBtc = !!v && v.sym === 'BTCUSDT', useS6 = +p.s6 !== 0, R = ewCore(c, p, t => prevDay(mF, t), t => prevDay(mL, t), tick, au, bl, selfBtc), regime = R.regime, last = n - 1, T = i => c[Math.max(0, Math.min(last, i))].time, Tf = i => i <= last ? c[Math.max(0, i)].time : c[last].time + (i - last) * int;
  const boxes = [], lines = [], segs = [], marks = [], texts = [], panel = [], ev = {};
  /* 봉마다 알릴 일. open = 봉이 열릴 때 이미 정해지는 일 (장세 · 알트 상태 · 날이 바뀌며 조건에 들어오거나 벗어난 주문). 이런 것은 봉이 열리고 1분 뒤에 알려요 */
  const addEv = (i, up, id, msg, open) => (ev[i] = ev[i] || []).push({ up, id, msg, open: !!open });
  const num = (x, d) => x == null || x === '' || !isFinite(+x) ? d : +x, S = R.sigs, LV = S.filter(s => s.live), riskPct = +p.riskPct || 0.5, mA = num(p.multA, 2), mB = num(p.multB, 0.5), mU = num(p.multU, 1), mS = num(p.multS, 1), f2 = x => String(+x.toFixed(2));
  /* 등급별 위험 배수 (원본 riskMult: 조건 미달 자리는 1배로 안내) */
  /* 이 차트에서 원본 전략 규칙 그대로 (한 번에 한 포지션, 1/3씩 익절, 본절 이동, 최대 200봉, 수수료 포함) */
  const PF = ewTrades(c, S, { riskPct, mA, mB, mU, mS, holdA, maxHold }), fR = x => (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(2) + 'R';
  const WHY = { stop: '손절', be: '익절1 뒤 본절에서 종료', tp1: '익절2 뒤 익절1에서 종료', tp3: '익절3까지 모두 도달', time: `${maxHold}봉이 지나 종가에 종료`, open: '진행 중' };
  const riskMult = (isLong, ok, g, bull) => !ok ? 1 : isLong ? (g === 1 ? (bull ? mU : mA) : g === 2 ? mB : 1) : mS;
  const sizeTxt = (e, st0, m) => { const sp = Math.max(Math.abs(e - st0), tick) / e * 100, rk = riskPct * m; return `손절폭 ${sp.toFixed(1)}% · 이 자리의 위험 ${f2(rk)}%(기본 ${f2(riskPct)}% × ${f2(m)}배)면 포지션 크기는 계좌의 ${(rk / sp * 100).toFixed(1)}%` };
  const exTag = (k, keep) => k > 3 && k !== 6 ? '' : (keep ? ' · 익절3까지 보유' : '') + ' · 최대 ' + holdDays;
  const planSz = (e, st0, m) => { const sp = Math.max(Math.abs(e - st0), tick) / e * 100; return `위험 ${f2(riskPct * m)}%면 포지션은 계좌의 ${(riskPct * m / sp * 100).toFixed(1)}%` };
  /* 늦은 진입: 한도 가격(진입가에서 유리한 쪽으로 손절폭의 lateMax배)과 허용 기간 */
  const lateMax = Math.max(0, num(p.lateMax, 0.5)), lateBars = Math.max(1, Math.round(num(p.lateBars, 18))), lateDays = +(lateBars * int / 86400).toFixed(1) + '일', limTxt = (isLong, e, s0) => px(Math.max(e + (isLong ? 1 : -1) * lateMax * Math.abs(e - s0), tick), v) + (isLong ? ' 이하면' : ' 이상이면');
  const pc = x => (x * 100).toFixed(0) + '%', pg = x => fmtP(x == null ? null : x * 100), s3Drop = +p.s3Drop || 10;
  const s3Txt = s => `BTC 전일 종가: ${s.gap != null && s.gap <= 0.0001 ? s3Low + '일 신저가' : '신저가 아님' + (s.gap == null ? '' : ` (최저 종가보다 ${pg(s.gap)})`)}\n이 종목의 최근 7일 등락: ${pg(s.chg7)}${s.chg7 != null && s.chg7 <= -s3Drop / 100 ? ' (이미 급락한 뒤라 제외)' : ''}${s.risk / s.entry > .25 ? '\n→ 손절폭이 25%를 넘는 자리: 과거 평균 +0.4R, 익절1 도달 24%로 낮은 편(96건)' : ''}`;
  /* 결과(R)를 소수 한 자리로 */
  const r1 = x => { const y = Math.round(x * 10) / 10; return (y > 0 ? '+' : y < 0 ? '−' : '') + Math.abs(y).toFixed(1) + 'R' };
  /* 피벗에 붙는 글자(파동 번호, 하모닉 기호, 최근 고점 · 저점): 같은 피벗이면 한 글자로 합쳐요 (예: 2·0) */
  const PV = new Map(), pivot = (i, y, t, up, col) => { const o = PV.get(i); if(!o){ const x = { time: T(i), price: y, text: t, col, up }; PV.set(i, x); texts.push(x) } else if(!o.text.split(/ ?· ?/).includes(t)) o.text += (t.length > 1 ? ' · ' : '·') + t };
  S.forEach((s, k) => { sig[s.i] = s.isLong ? 1 : -1; const g = s.grade, col = !s.aligned ? GY : s.isLong ? (g === 2 ? CLB : CL) : CS, b = c[s.i], q = statOf(s.code, s.aligned, s.regime, g, s.keep, s.bull), m = riskMult(s.isLong, s.aligned, g, s.bull), six = s.code === 6;
    const verdict = q.h >= 0.2 ? '과거 성과 좋은 조합' : q.h >= 0.05 ? '과거 성과 약한 플러스' : q.h > -0.05 ? '과거 성과 0 근처' : '과거 성과 마이너스';
    const histTxt = (g > 0 ? `${g === 1 ? 'A급' : 'B급'} 자리의 과거 평균(${q.n}건): ` : s.aligned ? `엄선 조건을 통과한 자리의 과거 평균(${q.n}건): ` : '이 장세에서 이 타점의 과거 평균(거래량 조건 무관): ') + `${q.h >= 0 ? '+' : ''}${q.h.toFixed(2)}R` + (g > 0 ? '. ' + noteOf(s.code, g, s.bull) : `, ${verdict}`);
    const altTxt = s.isLong && s.alt != null ? `\n알트 상태: 메이저 알트가 BTC보다 ${fmtP(s.alt * 100)}${s.lag ? ' (뒤처짐 → A급 구간)' : ' (뒤처짐 아님 → B급 구간)'}${s.gradeOK ? '' : '\nB급 자리 (설정이 A급만 표시)'}` : '';
    /* ⑥에 붙는 조건: 알트 상태 · 7일 등락 · BTC 제외 */
    const s6Txt = six ? `알트 상태: 메이저 알트가 BTC보다 ${pg(s.alt)}${s.alt == null ? '' : s.lag ? ' (뒤처짐, 이때는 롱 쪽이라 제외)' : ' (뒤처지지 않음, 숏 쪽)'}\n이 종목의 최근 7일 등락: ${pg(s.chg7)}${s.chg7 != null && s.chg7 <= -s3Drop / 100 ? ' (이미 급락한 뒤라 제외)' : ''}${s.btc ? '\nBTC는 이 타점에서 뺌' : ''}\n` : '';
    const tip = `${MARK[s.code]} ${NAME[s.code]} (${s.isLong ? '롱' : '숏'}${GTAG[g]})\n진입 ${px(s.entry, v)} / 손절 ${px(s.stop, v)}\n목표 ${px(s.t1, v)} / ${px(s.t2, v)} / ${px(s.t3, v)}\n손익비 ${s.rr1.toFixed(1)} / ${s.rr2.toFixed(1)} / ${s.rr3.toFixed(1)}${s.rr1 < 1 ? '\n→ 익절1 손익비 1 미만: 손절을 더 짧게 잡을 수 있는 자리인지 확인' : ''}\n청산 기준: ${s.keep ? '손절을 옮기지 않고 익절3까지 보유' : '1/3씩 나눠 익절. 익절1 뒤 손절을 진입가로, 익절2 뒤 익절1로'}. ${maxHold}봉(${holdDays})이 지나면 정리\n${sizeTxt(s.entry, s.stop, m)}${s.aligned ? `\n늦은 진입: 주문을 못 걸었어도 ${lateDays} 안에, 손절과 익절1에 닿기 전이고 ${limTxt(s.isLong, s.entry, s.stop)} 들어가도 돼요. 손절과 익절은 그대로 두고 포지션 크기만 지금 가격으로 다시 계산` : ''}\n\n장세: ${REG[s.regime]}${s.regOK ? ' (이 타점의 조건에 맞음)' : ' (이 타점의 조건에 안 맞음)'}${altTxt}${s.volOK ? '' : '\n거래량 조건 미달'}${s.rr1 >= s.need ? '' : `\n최소 손익비(${s.need.toFixed(1)}) 미달`}\n${histTxt}\n과거 도달률: 익절1 ${pc(q.p[0])} / 익절2 ${pc(q.p[1])} / 익절3 ${pc(q.p[2])} (손절 전 기준)\n${reachOf(s.code, s.gr, s.bull)}${s.tr ? `\n\n이 차트에서 원본 전략 규칙으로: ${fR(s.tr.R)} (${WHY[s.tr.why]})` : s.skip ? '\n\n이 차트에서 원본 전략은 건너뜀 (이미 포지션이 있었음)' : ''}\n\n${s.code === 3 ? s3Txt(s) + '\n' : ''}${s6Txt}${s.info || ''}`;
    s.hist = q.h;
    texts.push({ time: b.time, price: s.isLong ? b.low : b.high, text: `${s.isLong ? '롱' : '숏'} ${MARK[s.code]} ${TAG[s.code]}${g === 1 ? ' A' : g === 2 ? ' B' : ''}`, col: WH, bg: col, up: !s.isLong, tip });
    addEv(s.i, s.isLong, 'fill' + s.code, `${MARK[s.code]} ${NAME[s.code]} (${s.isLong ? '롱' : '숏'}${GTAG[g]}) ${atEnd(s) ? '신호' : '체결'}${s.aligned ? ' · 엄선 통과' : ''} · ${atEnd(s) ? '이 봉 마감가' : '진입'} ${px(s.entry, v)} · 손절 ${px(s.stop, v)} · 익절 ${px(s.t1, v)} / ${px(s.t2, v)} / ${px(s.t3, v)} (손익비 ${s.rr1.toFixed(1)})${s.aligned ? ' · ' + planSz(s.entry, s.stop, m) : ''}${exTag(s.code, s.keep)}${s.aligned && six ? ` · 늦었어도 ${lateDays} 안에 ${limTxt(false, s.entry, s.stop)} 들어가도 됨` : s.aligned && s.code !== 5 ? ((s.isLong ? b.low > s.stop : b.high < s.stop) ? ` · 주문을 못 걸었으면 ${limTxt(s.isLong, s.entry, s.stop)} 지금 들어가도 됨` : ' · 이 봉에서 손절가까지 닿음') : ''}`);
    if(k < S.length - 60) return;   /* 그림은 최근 60개까지 */
    /* 상자: 살아 있는 타점은 지금 봉 오른쪽까지, 끝난 타점은 끝난 봉까지만. 가장 새 타점만 진하게, 끝났거나 겹친 것은 옅게 */
    if(showLevels){ const x2 = s.live ? Tf(last + gapB) : Tf(Math.max(s.endI, s.i + 1)), [aS, a1, a3] = s.aligned && s === LV[LV.length - 1] ? [.2, .22, .1] : [.09, .09, .04];
      boxes.push({ t1: b.time, t2: x2, hi: Math.max(s.entry, s.stop), lo: Math.min(s.entry, s.stop), col: CS, a: aS }, { t1: b.time, t2: x2, hi: Math.max(s.entry, s.t1), lo: Math.min(s.entry, s.t1), col: CL, a: a1 }, { t1: b.time, t2: x2, hi: Math.max(s.t1, s.t3), lo: Math.min(s.t1, s.t3), col: CL, a: a3 });
      /* 선과 가격 글자는 살아 있는 동안만. 1/3을 익절했으면 손절 글자가 옮긴 자리(진입가 · 익절1)로 가고, 그 자리에 있던 글자는 비워요 */
      if(s.live){ const at = s.keep ? 0 : s.stage, hd = LV.length > 1 ? MARK[s.code] + ' ' : '', L = (pr, cl, w, dash, label) => lines.push({ t1: b.time, t2: x2, p: pr, col: cl, w, dash, a: .9, end: 1, label: label && hd + label }), done = '  (1/3 익절함)';
        L(s.cur, CS, 2, 0, at ? `지금 손절 ${px(s.cur, v)}  (${at === 1 ? '진입가로' : '익절1로'} 옮김)` : `손절 ${px(s.stop, v)}  −${(s.risk / s.entry * 100).toFixed(1)}%`); L(s.entry, GY, 1, 0, at === 1 ? '' : `진입 ${px(s.entry, v)}`);
        L(s.t1, CL, 2, 0, at === 2 ? '' : `익절1 ${px(s.t1, v)}${at ? done : `  손익비 ${s.rr1.toFixed(1)}  도달 ${pc(q.p[0])}`}`); L(s.t2, CL, 1, 1, `익절2 ${px(s.t2, v)}${at === 2 ? done : `  손익비 ${s.rr2.toFixed(1)}  도달 ${pc(q.p[1])}`}`); L(s.t3, CL, 1, 1, `익절3 ${px(s.t3, v)}  손익비 ${s.rr3.toFixed(1)}  도달 ${pc(q.p[2])}${s.keep ? '  ◀ 여기까지 보유' : ''}`) } }
    if(showStruct && s.pts){ const cc = s.isLong ? CL : CS; s.pts.forEach((q2, m) => { if(m) segs.push({ t1: T(s.pts[m - 1].i), p1: s.pts[m - 1].y, t2: T(q2.i), p2: q2.y, col: cc, w: 2 }); pivot(q2.i, q2.y, s.nm ? s.nm[m] : String(m), m ? q2.y > s.pts[m - 1].y : q2.y > s.pts[1].y, cc) });
      const lp = s.pts[s.pts.length - 1]; segs.push({ t1: T(lp.i), p1: lp.y, t2: b.time, p2: b.close, col: cc, w: 1, a: .5 }) } });
  /* 진행 글자(익절 · 손절 이동)는 살아 있는 타점만, 끝난 타점에는 결과(R)만 */
  if(showTrack) R.track.slice(-80).forEach(t => { const s = t.sig; if(!t.end && !s.live) return; const d = (t.i - s.i) * int / 86400;
    texts.push({ time: c[t.i].time, price: t.y, text: t.end ? `${t.text} ${r1(s.net)}` : t.text, col: WH, bg: !t.end || s.net > .2 ? CL : s.net < -.2 ? CS : GY, up: t.up,
      ...(t.end ? { tip: `${MARK[s.code]} ${TAG[s.code]} ${s.isLong ? '롱' : '숏'}${GTAG[s.grade]}\n진입 ${px(s.entry, v)} / 처음 손절 ${px(s.stop, v)} / 끝난 가격 ${px(t.y, v)}\n보유 ${+d.toFixed(1)}일\n결과 ${r1(s.net)}: 수수료, 펀딩비, 미끄러짐을 뺀 값이에요. 1R은 처음 손절폭만큼의 손익` } : {}) }) });
  /* 대기 주문 알림 (엄선 통과 기준) */
  const PH = { 1:'① 돌파 롱', 2:'② 눌림 롱', 3:'③ 이탈 숏', 4:'④ 반등 숏', 7:'⑦ ABC 끝 숏' }, HOW = k => k === 1 ? '이 가격을 넘으면' : k === 3 ? '이 가격을 깨면' : '지정가';
  R.evs.forEach(e => { if(e.kind === 'alt' || e.kind === 'zone' || e.kind === 's3') return; const o = e.o, g = e.gr || 0, hd = PH[e.k] + (o ? GTAG[g] : '');
    const plan = o ? ` ${px(o.entry, v)} · 손절 ${px(o.stop, v)} (${(Math.abs(o.entry - o.stop) / o.entry * 100).toFixed(1)}%) · 익절 ${px(o.t1, v)} / ${px(o.t2, v)} / ${px(o.t3, v)} · ${planSz(o.entry, o.stop, riskMult(e.k <= 2, true, g, bullOf(e.k, R.regAt[e.i], g)))}${exTag(e.k, g === 1 && holdA)}` : '';
    /* 조건에 들어온 그 봉에서 이미 취소된 주문은 알리지 않고, 바로 체결된 주문은 봉이 끝난 뒤에는 체결 알림만 남겨요 */
    if(e.kind === 'size') return e.stay || (e.hit && e.i === n - 1) ? addEv(e.i, true, 'size' + e.k, `${hd} 대기 주문의 포지션 크기가 바뀜 · ${HOW(e.k)}${e.k === 1 ? ' 진입' : ''}${plan}`, true) : undefined;
    if(e.kind === 'in'){ if(!e.stay && !(e.hit && e.i === n - 1)) return; const b = c[e.i], hit0 = e.k <= 2 ? b.low <= o.stop : b.high >= o.stop;
      return addEv(e.i, e.k <= 2, 'in' + e.k, e.hit ? `${hd} 조건에 들어오자마자 체결 · 진입${plan}${hit0 ? ' · 이 봉에서 손절가까지 닿음' : ` · 주문을 못 걸었으면 ${limTxt(e.k <= 2, o.entry, o.stop)} 지금 들어가도 됨`}` : `${hd} 대기 주문이 조건에 들어옴 · ${HOW(e.k)}${e.k === 1 || e.k === 3 ? ' 진입' : ''}${plan}`, true) }
    if(e.kind === 'out') return addEv(e.i, e.k <= 2, 'out' + e.k, `${hd} 대기 주문 취소 (장세 등 조건에서 벗어남). 걸어 둔 주문이 있으면 빼세요`, true);
    addEv(e.i, e.k <= 2, e.kind + e.k, e.kind === 'gone' ? `${hd} 대기 주문 취소 (${e.why}). 걸어 둔 주문이 있으면 빼세요` : e.kind === 'miss' ? `${hd}: 조건에서 벗어난 봉에 진입 가격을 지났어요. 걸어 둔 주문이 체결됐는지 확인하세요` : `${hd} 대기 주문 발생 · 진입${plan}`) });
  /* 그 봉에서 무엇을 보는지: 장세와 알트 상태가 바뀐 것을 한 줄로 모아서, 이제 롱과 숏 가운데 무엇을 볼지까지 알려요. 알트 상태는 회복장과 상승장에서만 방향과 등급을 바꾸니 그때만 */
  const stAt = i => ({ A: R.grAt[i] ? { lag: R.grAt[i] === 1 } : null, aOnly: +p.longGrade === 1, s6: useS6, self: selfBtc, s3: +p.s3 !== 0, s3Z: R.regAt[i] === 4 && R.canAt[i], s3Low }), altEv = new Map(R.evs.filter(e => e.kind === 'alt').map(e => [e.i, e]));
  for(let i = 1; i < n; i++){ const r0 = R.regAt[i - 1], r = R.regAt[i], a = r <= 2 ? altEv.get(i) : null; if(r === r0 && !a) continue;
    addEv(i, R.dayAt[i] ? R.dayAt[i] > 0 : r <= 2, r !== r0 ? 'reg' : 'alt', `${r !== r0 ? `장세 변경: ${REG[r0]}에서 ${REG[r]}으로. ` : ''}${a ? `알트 상태 변경: ${a.lag ? '메이저 알트가 BTC보다 뒤처지기 시작' : '알트 뒤처짐이 끝남'}(${fmtP(a.rel * 100)}). ` : ''}이제 ${planOf(r, stAt(i))}`, true) }
  /* ③ 구간 · 롱 A급 구간 시작과 끝 */
  R.evs.forEach(e => { if(e.kind === 's3') addEv(e.i, false, 's3', `하락장 이탈 숏(③) 구간: BTC가 전일 종가로 ${s3Low}일 신저가. 오늘은 1파 저점을 깨는 숏이 유효해요 (최근 7일 하락이 ${f2(s3Drop)}% 안쪽인 종목만)`, true);
    else if(e.kind === 'zone') addEv(e.i, e.on, 'zone', e.on ? '롱 A급 구간 시작: 장세와 알트 상태가 모두 맞음. 지금부터 나오는 ①② 롱은 A급. 이런 구간에서는 여러 종목에서 타점이 한꺼번에 나왔음' : '롱 A급 구간 끝', true) });
  /* 띠. 맨 아래 = 신호가 나올 수 있는 날 (초록 롱, 빨강 숏, 회색 쉬는 날. ⑥은 BTC에 나오지 않아서 BTC 차트에서는 상승장이라도 회색일 수 있어요), 맨 위 초록 = 롱 A급 구간 (B급까지 볼 때만. A급만 보면 아래 띠의 초록과 같아요). 장세를 아직 모르는 옛 봉은 비워요 */
  if(+p.band !== 0 && B && B.length >= +p.fLong){ const t0 = B[Math.round(+p.fLong) - 1].time + 86400, KC = [null, [GY, .45], [CL, .9], [CS, .9]], kOf = i => c[i].time < t0 ? 0 : !R.dayAt[i] ? 1 : R.dayAt[i] > 0 ? 2 : 3;
    const strip = (f, at) => { for(let a = 0, i = 1; i <= n; i++) if(i === n || f(i) !== f(a)){ const q = KC[f(a)]; if(q) boxes.push({ t1: c[a].time, t2: Tf(i), strip: at, col: q[0], a: q[1] }); a = i } };
    strip(kOf, 'bottom'); if(!R.aOnly) strip(i => R.zoneAt[i] ? 2 : 0, 'top') }
  /* 대기 주문선과 미리보기 (엄선 모드에서는 지금 장세와 조건에 맞는 것만) */
  const strictV = +p.strict !== 0, showPend = +p.pend !== 0;
  const PN = { 1:['① 돌파 대기', '넘으면 롱', CL], 2:['② 눌림 대기', '내려오면 롱', CL], 3:['③ 이탈 대기', '깨면 숏', CS], 4:['④ 반등 대기', '올라오면 숏', CS], 7:['⑦ ABC 끝 대기', '올라오면 숏', CS] };
  const shown = ORD.filter(k => R.O[k].on && (R.pass[k] || !strictV)), held = showLevels && LV.length > 0; let slot = held ? 1 : 0;   /* 보유 중인 타점의 가격 글자가 있으면 미리보기는 그 옆 칸에서 시작 */
  /* 미리보기 한 칸: 진입(머리글 hd) · 손절 · 익절1~3. o = { entry, stop, t1, t2, t3 }, q = 도달률 통계, cc = 진입 글자색 */
  const preview = (hd, o, q, cc, keep) => { const [y1, y2, y3] = [o.t1, o.t2, o.t3].map(y => Math.max(y, tick)), risk = Math.max(Math.abs(o.entry - o.stop), tick), xL = Tf(last + 3 + slot * 28), xR = Tf(last + 26 + slot * 28), rr = y => (Math.abs(y - o.entry) / risk).toFixed(1); slot++;
    boxes.push({ t1: xL, t2: xR, hi: Math.max(o.entry, o.stop), lo: Math.min(o.entry, o.stop), col: CS, a: .1, border: true, ba: .5, dash: 1 }, { t1: xL, t2: xR, hi: Math.max(o.entry, y1), lo: Math.min(o.entry, y1), col: CL, a: .1, border: true, ba: .5, dash: 1 });
    lines.push({ t1: xL, t2: xR, p: o.entry, col: cc, w: 1.4, end: 1, label: hd }, { t1: xL, t2: xR, p: o.stop, col: CS, w: 1, end: 1, label: `손절 ${px(o.stop, v)}  −${(risk / o.entry * 100).toFixed(1)}%` },
      { t1: xL, t2: xR, p: y1, col: CL, w: 1, end: 1, label: `익절1 ${px(y1, v)}  손익비 ${rr(y1)}  도달 ${pc(q.p[0])}` }, { t1: xL, t2: xR, p: y2, col: CL, w: 1, dash: 1, end: 1, label: `익절2 ${px(y2, v)}  손익비 ${rr(y2)}  도달 ${pc(q.p[1])}` }, { t1: xL, t2: xR, p: y3, col: CL, w: 1, dash: 1, end: 1, label: `익절3 ${px(y3, v)}  손익비 ${rr(y3)}  도달 ${pc(q.p[2])}${keep ? '  ◀ 여기까지 보유' : ''}` }) };
  /* 롱 대기 주문은 지금 봉의 등급(A급/B급)으로 도달률과 색을 골라요 */
  shown.forEach(k => { const o = R.O[k], ok = R.pass[k], isL = k <= 2, g = ok && isL ? R.gr : 0, keep = g === 1 && holdA, hd = `${PN[k][0]}${GTAG[g]} · ${PN[k][1]} ${px(o.entry, v)}${ok ? '' : ' (조건 미달)'}`;
    /* 미리보기가 없거나 화면 밖(두 번째 칸부터)이면 대기 가격선 끝에 무엇인지 적어요 */
    lines.push({ t1: c[o.bar].time, t2: Tf(last + (showPend && !slot ? 0 : 2)), p: o.entry, col: PN[k][2], w: 1.4, a: .7, ...(showPend && !slot ? {} : { end: 1, label: hd }) });
    if(showPend) preview(hd, o, statOf(k, true, regime, g, keep, bullOf(k, regime, g)), ok ? (isL && g === 2 ? CLB : PN[k][2]) : GY, keep) });
  /* ⑥ 후보: 하락 1파 뒤의 반등이 아직 1파의 절반을 넘지 않은 동안, 반등 고점에서 ATR 배수만큼 내려온 봉(px)이 끝나면 낮은 고점이 확정돼요. 그 봉은 1파 저점보다 높고 익절1 손익비가 하한 이상 남는 가격(lim) 위에서 끝나야 해요.
     ATR이 봉마다 바뀌어서 둘 다 어림값이에요. touch = 지금 봉이 이미 그 가격까지 내려와 있음 */
  const s6w = (() => { const m = R.pv.length; if(!useS6 || !R.s6c || R.cIsHigh || m < 2 || R.atr == null) return null; const pB = R.pv[m - 2], pC = R.pv[m - 1], leg = pB - pC, ep = R.ep, stop = ep + 0.1 * R.atr, at = ep - +p.mult * R.atr, lim = Math.max(pC, (Math.max(ep - leg, ep * 0.02) + R.need6 * stop) / (1 + R.need6));
    if(!(leg > 0 && ep < pB && (ep - pC) / leg < 0.5 && at > lim)) return null; const touch = c[last].low <= at; return { px: at, lim, touch, entry: touch ? Math.max(c[last].close, lim) : at, stop, t1: ep - leg, t2: ep - 1.618 * leg, t3: ep - 2 * leg } })();
  if(s6w && showPend) preview(`⑥ 후보 · 봉이 끝나야 확정 · 약 ${px(s6w.entry, v)}`, s6w, statOf(6, true, regime, 0, false), CS, false);
  /* 현재 파동 지도, 완성되어 가는 그림 (마지막 봉 기준). quiet: 보유 중이거나 대기 중인 타점이 있으면 되돌림 레벨과 파란 참고 그림은 그리지 않아요 (상태표에는 남아요). 파란 그림은 한 번에 하나만: 이중 바닥, 5파, 하모닉 순서로 먼저 있는 것 (free).
     과거에 닿은 비율: 원본이 선물 674종목 4시간봉에서 그림이 처음 나온 때부터 다음 피벗이 확정돼 그림이 바뀌기 전까지 센 것 (하모닉 39,848건, 5파 상승 7,677건 · 하락 14,132건) */
  let stHarm = '', stWave = '', stDbl = ''; const nP = R.pv.length, xr = Tf(last + 10), b = c[last], atrv = R.atr || 0, quiet = !(showPend && (shown.length || s6w)) && !held, dbl = showForming ? dblBottom(c, int) : null; let free = quiet; const pvT = new Array(nP).fill(''), tagP = (k, t) => { pvT[k] = t + (pvT[k] ? ' · ' + pvT[k] : '') };
  if(showMap && nP >= 2){ for(let m = 1; m < nP; m++) segs.push({ t1: T(R.pvI[m - 1]), p1: R.pv[m - 1], t2: T(R.pvI[m]), p2: R.pv[m], col: GY, w: 1, a: .7 });
    const mA = R.pv[nP - 2], mB = R.pv[nP - 1], mI = R.pvI[nP - 1], mLeg = mB - mA; segs.push({ t1: T(mI), p1: mB, t2: b.time, p2: b.close, col: GY, w: 1, a: .45 });
    tagP(nP - 1, `${R.cIsHigh ? '최근 고점' : '최근 저점'} ${px(mB, v)}`);
    /* 가격이 마지막 레그의 출발점을 지나쳤으면 되돌림 레벨은 뜻이 없어서 그리지 않아요 */
    if(quiet && !dbl && (b.close - mA) * mLeg > 0) [0.382, 0.5, 0.618, 0.786].forEach(fr => { const lv = mB - fr * mLeg; lines.push({ t1: T(mI), t2: xr, p: lv, col: GY, w: 1, dash: 1, a: .5, end: 1, label: `${fr} 되돌림 ${px(lv, v)}` }) }) }
  let harm = null, wave5 = null;
  /* 이중 바닥: 넥라인과, 돌파했을 때의 목표(두 번째 바닥 + 첫 반등의 1.618배) · 손절(최근 3일 저점). 과거 평균은 지금 장세와 알트 상태의 것 */
  if(dbl){ const { L, Li, N, Ni, S: S2, Si, broke, stop, target } = dbl, avg = B ? DBQ[regime][R.lag ? 0 : 1] : null, rec = avg == null ? '' : r1(avg);
    stDbl = `넥라인 ${px(N, v)}${broke ? ' 돌파함,' : ' 위로 마감하면'} 목표 ${px(target, v)}, 손절 ${px(stop, v)} (타점 아님)${rec ? `\n돌파에 샀을 때 지금 같은 장세의 과거 평균 ${rec}` : ''}`;
    if(free){ free = false; segs.push({ t1: T(Li), p1: L, t2: T(Ni), p2: N, col: CF, w: 1, a: .7 }, { t1: T(Ni), p1: N, t2: T(Si), p2: S2, col: CF, w: 1, a: .7 }, { t1: T(Si), p1: S2, t2: b.time, p2: b.close, col: CF, w: 1, a: .5 });
      [[Li, L, '바닥 1'], [Si, S2, '바닥 2']].forEach(([i, y, t]) => { const k = R.pvI.lastIndexOf(i); if(k >= 0) tagP(k, t); else pivot(i, y, t, false, CF) });
      lines.push({ t1: T(Ni), t2: xr, p: N, col: CF, w: 2, end: 1, label: `이중 바닥 넥라인 ${px(N, v)}${broke ? ' 돌파함' : ''}\n참고용, 타점 아님${rec ? ` · 돌파에 사면 과거 평균 ${rec}` : ''}` },
        { t1: b.time, t2: xr, p: target, col: CF, w: 1, dash: 1, a: .8, end: 1, label: `돌파하면 목표 ${px(target, v)}` }, { t1: b.time, t2: xr, p: stop, col: CF, w: 1, dot: 1, a: .8, end: 1, label: `돌파하면 손절 ${px(stop, v)}` }) } }
  if(nP >= 5){ const e0 = R.pv[nP - 5], e1 = R.pv[nP - 4], e2 = R.pv[nP - 3], e3 = R.pv[nP - 2], e4 = R.pv[nP - 1], up = !R.cIsHigh, sg = up ? 1 : -1, w1 = (e1 - e0) * sg, w3 = (e3 - e2) * sg;
    if(w1 > 0 && w3 > 0 && (e2 - e0) * sg > 0 && (e3 - e1) * sg > 0 && (e4 - e2) * sg > 0 && w3 > 0.618 * w1){ const z1 = e4 + sg * 0.618 * w1, z2 = e4 + sg * w1, diag = (e4 - e1) * sg < 0, live = (z2 - b.close) * sg > 0;
      const past = (R.ep - z1) * sg >= 0, rate = past ? `0.618배는 지났고, 여기서 1.0배까지 ${up ? 66 : 65}%` : up ? '0.618배 58%, 1.0배 35%' : '0.618배 57%, 1.0배 36%', dir = up ? '상승' : '하락'; if(live) wave5 = { up, z1, z2, diag, past };
      if(live && showForming) stWave = `${dir} 5파 예상 ${px(z1, v)} ~ ${px(z2, v)} (타점 아님)\n과거에 닿은 비율: ${rate}`;
      if(live && showForming && free){ free = false; for(let m = 0; m < 5; m++){ const xm = T(R.pvI[nP - 5 + m]), ym = R.pv[nP - 5 + m]; tagP(nP - 5 + m, `(${m})`); if(m) segs.push({ t1: T(R.pvI[nP - 6 + m]), p1: R.pv[nP - 6 + m], t2: xm, p2: ym, col: CF, w: 1, a: .7 }) }
        segs.push({ t1: T(R.pvI[nP - 1]), p1: e4, t2: xr, p2: z1, col: CF, w: 1, a: .7 });
        boxes.push({ t1: b.time, t2: xr, hi: Math.max(z1, z2), lo: Math.min(z1, z2), col: CF, a: .08, border: true }); lines.push({ t1: b.time, t2: xr, p: z2, col: CF, w: 1, dot: 1, a: .5, end: 1, label: `${dir} 5파 예상 구간 ${px(z1, v)} ~ ${px(z2, v)}${diag ? ' · 4파가 1파와 겹침' : ''}\n참고용, 타점 아님 · 과거에 닿은 비율: ${rate}` }) } } }
  if(nP >= 4){ const hX = R.pv[nP - 4], hA = R.pv[nP - 3], hB = R.pv[nP - 2], hC = R.pv[nP - 1], bull = R.cIsHigh, sg = bull ? 1 : -1, xa = (hA - hX) * sg, ab = (hA - hB) * sg, bc = (hC - hB) * sg, xc = (hC - hX) * sg; let nm = null, hD = null, ratio = null;
    if(xa > 0 && ab > 0 && bc > 0 && ab < xa){ const rb = ab / xa, rc = bc / ab;
      if(rc >= 0.3 && rc <= 0.95){ if(rb >= 0.55 && rb <= 0.70){ nm = '가틀리'; ratio = 0.786 } else if(rb >= 0.33 && rb < 0.55){ nm = '뱃'; ratio = 0.886 } else if(rb > 0.70 && rb <= 0.90){ nm = '버터플라이'; ratio = 1.272 } if(ratio != null) hD = hA - sg * ratio * xa }
      else if(rb >= 0.33 && rb <= 0.65 && xc / xa >= 1.13 && xc / xa <= 1.45){ nm = '사이퍼'; ratio = 0.786; hD = hC - sg * 0.786 * xc } }
    /* 아직 D에 닿지 않았고 지금 가격이 D 쪽으로 가는 중일 때만 */
    if(hD != null && (b.close - hD) * sg > 0 && (R.ep - hD) * sg > 0){ const rate = { '가틀리': 37, '뱃': 15, '버터플라이': 22, '사이퍼': 23 }[nm]; harm = { nm, hD, bull, ratio, hX, rate };
      if(showForming) stHarm = `${nm} D 예상 ${px(hD, v)} (타점 아님)\n과거에 닿은 비율 ${rate}%`;
      if(showForming && free){ free = false; const I = k => T(R.pvI[nP - 4 + k]), Y = [hX, hA, hB, hC]; for(let k = 1; k < 4; k++) segs.push({ t1: I(k - 1), p1: Y[k - 1], t2: I(k), p2: Y[k], col: CF, w: 1 }); segs.push({ t1: I(0), p1: hX, t2: I(2), p2: hB, col: CF, w: 1, a: .4 }, { t1: I(3), p1: hC, t2: xr, p2: hD, col: CF, w: 1, a: .7 });
        ['X', 'A', 'B', 'C'].forEach((t, k) => tagP(nP - 4 + k, t));
        boxes.push({ t1: b.time, t2: xr, hi: hD + 0.3 * atrv, lo: hD - 0.3 * atrv, col: CF, a: .08, border: true }); lines.push({ t1: b.time, t2: xr, p: hD - sg * 0.3 * atrv, col: CF, w: 1, dot: 1, a: .5, end: 1, label: `${nm} 완성 예상 D ${px(hD, v)}\n참고용, 타점 아님 · 과거에 닿은 비율 ${rate}%` }) } } }
  pvT.forEach((t, m) => { if(t) pivot(R.pvI[m], R.pv[m], t, ((nP - 1 - m) % 2 === 0) === R.cIsHigh, /^최근/.test(t) ? GY : CF) });
  /* 상태판 */
  const can = R.canAt[last], day = R.dayAt[last], regCol = day > 0 ? CL : day < 0 ? CS : GY, tfNote = int === 14400 ? '' : int === 3600 ? '  ※ 1시간봉: ①⑤만 검증 통과, ②③④⑥⑦은 4시간봉에서' : '  ※ 수치는 4시간봉 기준';
  const plan = planOf(regime, stAt(last)) + tfNote;
  const flip = flipOf(B, c[last].time, regime, { fLen: Math.round(+p.fLen), fLong: Math.round(+p.fLong), s3Low, s3: +p.s3 !== 0, aOnly: R.aOnly, A: R.alt, s6: useS6, self: selfBtc });
  const pend = [...shown.map(k => `${MARK[k]} ${TAG[k]} ${k <= 2 ? '롱' : '숏'} ${px(R.O[k].entry, v)}${R.pass[k] ? (k <= 2 ? GTAG[R.gr] : '') : ' (조건 미달)'}`), ...(s6w ? [`⑥ 낮은 고점 숏${s6w.touch ? ': 지금 봉이' : ` 후보: 약 ${px(s6w.px, v)}까지 내려온 봉이`} ${px(s6w.lim, v)} 위에서 끝나면 신호`] : [])].join('  ');
  panel.push(['장세', B ? REG[regime] + (day > 0 ? ' (롱 보는 날)' : day < 0 ? ' (숏 보는 날)' : ' (쉬는 날)') : '장세 자료를 받는 중…', regCol]);
  if(!simple) panel.push(['근거', regime === 1 ? 'BTC가 200일선 아래, 50일선 위' : regime === 2 ? 'BTC가 200일선과 50일선 위' : regime === 3 ? 'BTC가 200일선 위, 50일선 아래' : 'BTC가 200일선과 50일선 아래', GY]);
  if(+p.useAlt !== 0) panel.push(['알트', R.alt ? `메이저 알트가 BTC보다 ${fmtP(R.alt.rel * 100)} (${Math.round(+p.altDays)}일)${regime > 2 ? ' · 회복장과 상승장에서만 씀' : R.lag ? ' · 뒤처짐, 롱 쪽(A급)' : regime === 2 && useS6 ? ' · 뒤처지지 않음, 숏 쪽(⑥)' : ` · -${f2(+p.altLag)}%보다 더 뒤처져야 롱 A급`}` : altOn && (!B || !AR) ? '알트 자료를 받는 중…' : '자료 없음 (롱 등급 없이 표시하고 ⑥은 쉼)', regime <= 2 && R.alt ? regCol : GY]);
  panel.push(['전략', plan, regCol]);
  if(B) panel.push(['바뀌는 가격', flip ? flipTxt(flip) : '자료 부족', GY]);
  panel.push(['대기', pend || '대기 중인 타점 없음', pend ? WH : GY]);
  const ls = S[S.length - 1], late = ls ? ewLate(c, ls, regime, lateMax, lateBars, !strictV) : null, LWHY = { weak:'엄선 조건 미달이라 권하지 않음', hit:'손절이나 익절1에 이미 닿음', reg:'장세가 바뀌어 들어가지 않음', old:'체결된 지 오래됨', far:'늦음, 가격이 이미 많이 움직임', near:'늦음, 손절에 너무 가까움' };
  /* 늦은 진입: 놓친 타점에 지금 들어가도 되는지 (체결 뒤 lateBars봉 안에서만 봐요) */
  const lateTxt = !ls || late.ago > lateBars ? '' : late.ok ? `${limTxt(ls.isLong, ls.entry, ls.stop)} 지금 들어가도 됨. 지금 가격 기준 손절폭 ${late.gap.toFixed(1)}%, 포지션은 계좌의 ${(riskPct * riskMult(ls.isLong, ls.aligned, ls.grade, ls.bull) * 100 * late.size).toFixed(1)}%` : LWHY[late.why] + (late.why === 'far' ? ` (한도 ${px(late.lim, v)})` : '');
  if(ls && late.ok && showTrack) lines.push({ t1: c[ls.i].time, t2: Tf(last + 3), p: Math.max(late.lim, tick), col: ls.isLong ? CL : CS, w: 1, dash: 1, end: 1, label: `${limTxt(ls.isLong, ls.entry, ls.stop)} 지금 들어가도 됨` });
  if(ls){ const age = last - ls.i, h = ls.hist, state = ls.res ? `${{ stop: '손절', stop0: '진입 봉에서 손절', be: '본절 종료', tp1: '익절1 가격에서 종료', tp3: '익절3 도달', time: holdDays + ' 지나 정리' }[ls.res]} ${r1(ls.net)}` : ls.keep ? (ls.stage ? `익절${ls.stage} 지점 통과, 익절3까지 보유` : '진행 중 (익절3까지 보유)') : ls.stage === 1 ? '익절1 도달, 손절은 진입가' : ls.stage === 2 ? '익절2 도달, 손절은 익절1' : '진행 중';
    panel.push(['최근 타점', lateTxt ? `${MARK[ls.code]} ${TAG[ls.code]} ${ls.isLong ? '롱' : '숏'}${GTAG[ls.grade]} ${px(ls.entry, v)} (${age ? age + '봉 전' : '이번 봉'}) · ${lateTxt}${late.ok ? '' : ` · ${state}`}` : `${MARK[ls.code]} ${TAG[ls.code]} ${ls.isLong ? '롱' : '숏'}${GTAG[ls.grade]} · ${age}봉 전 · ${state}${ls.aligned ? '' : ' · 엄선 탈락'}`, ls.aligned && (late.ok || !lateTxt) ? (ls.isLong ? (ls.grade === 2 ? CLB : CL) : CS) : GY]);
    if(!simple) panel.push(['원본의 과거 평균', `${ls.grade ? (ls.bull ? '상승장 A급' : ls.grade === 1 ? 'A급' : 'B급') : ls.aligned ? '엄선 통과분' : REG[ls.regime] + ' 전체'} ${h >= 0 ? '+' : '−'}${Math.abs(h).toFixed(2)}R`, GY]) }
  if(!simple){ const days = Math.round((c[last].time - c[0].time) / 86400), g3 = (nm, a) => a.n ? `${nm} ${a.n}건 ${fR(a.avgR)}` : '', op = PF.open ? ` · 진행 중 ${fR(PF.open.R)}` : '';
    panel.push(['이 차트 성과', PF.n ? `${days}일 · ${PF.n}건 · 승률 ${PF.win.toFixed(0)}% · 평균 ${fR(PF.avgR)} · 계좌 ${PF.ret >= 0 ? '+' : '−'}${Math.abs(PF.ret).toFixed(1)}% (최대 낙폭 ${PF.mdd.toFixed(1)}%)${op}` : `${days}일 안에 끝난 거래 없음${op} · 과거 더 보기로 늘려 보세요`, PF.n ? (PF.sumR >= 0 ? CL : CS) : GY]);
    if(PF.n) panel.push(['등급별', [g3('A급 롱', PF.A), g3('B급 롱', PF.B), g3('숏', PF.S)].filter(Boolean).join(' · ') + (PF.n < 20 ? ' · 건수가 적어 참고만' : ''), GY]) }
  /* 완성되어 가는 그림은 있을 때만 */
  if(stDbl) panel.push(['이중 바닥 (참고)', stDbl, CF]); if(stWave) panel.push(['5파 (참고)', stWave, CF]); if(stHarm) panel.push(['하모닉 (참고)', stHarm, CF]);
  if(+p.mini) panel.length = 1;
  /* 마감한 봉의 알림(_ev)과, 봉이 열리고 1분 뒤에 보내는 알림(_evo). 새 날의 일봉까지 받아야 장세가 확정값이라 그때까지는 미뤄요 */
  const pack = L => L && L.length ? { up: L[0].up, msg: L.map(e => e.msg).join(' / '), ev: L.map(e => ({ up: e.up, id: e.id, msg: e.msg })) } : null, x = pack(ev[n - 2]), xo = pack((ev[last] || []).filter(e => e.open));
  const wait = !!v && v.market !== 'hl' && (!B || (altOn && !AR)), fresh = [B, ...(AR || [])].every(r => gotDay(r, day0));
  const histOf = ownHist(c);
  return { x: [], _sh:{ boxes, lines, segs, marks, texts: texts.slice(-160), panel }, _sig: sig, _ev: x ? { t: c[n - 2].time, ...x } : null, _evo: xo && fresh && !wait && Date.now() / 1000 >= c[last].time + 60 ? { t: c[last].time, ...xo } : null, _sigs: S, _perf: PF,
    _hist: () => PF.trades.map(histOf),
    /* 최근 신호를 하나씩 따로 굴린 결과 ("내가 든 것"용): 위 성적은 한 번에 한 포지션이라, 앞의 포지션 때문에 건너뛴 신호는 거기에 없어요. open이면 아직 들고 있는 것 (모양은 다른 지표의 _open()과 같아요) */
    _own: () => ewOwn(c, S, p, int),
    _st: { wait, late: ls ? { ...late, code: ls.code } : null, regime, can, day, flip, six: s6w, dbl, grade: R.gr, alt: R.alt ? R.alt.rel : null, lag: R.lag, gap: R.gap, s3Z: R.s3Z, pend: ORD.filter(k => R.O[k].on).map(k => ({ code: k, entry: R.O[k].entry, volOK: R.O[k].volOK, pass: !!R.pass[k], grade: k <= 2 && R.pass[k] ? R.gr : 0 })), last: ls ? { code: ls.code, age: last - ls.i, entry: ls.entry, stop: ls.stop, t1: ls.t1, aligned: ls.aligned, grade: ls.grade, t: c[ls.i].time, res: ls.res, stage: ls.stage, net: ls.net } : null, held: LV.length, harm, wave5, n } };
}

/* ───────── ④ 시장 상황판 (장세 · 세션 · 스윕 · 레인지) ───────── */
const rmaAtr = (c, p) => { const tr = trueRange(c), o = new Array(c.length).fill(null); let r = null, s = 0; for(let i = 0; i < c.length; i++){ if(r == null){ s += tr[i]; if(i === p - 1){ r = s / p; o[i] = r } } else { r = (r * (p - 1) + tr[i]) / p; o[i] = r } } return o };
const nyOff = (() => { const C = {}; let F = null; return t => { const d = dayOf(t); if(C[d] == null){ F = F || new Intl.DateTimeFormat('en-US', { timeZone:'America/New_York', hour:'numeric', hourCycle:'h23' }); C[d] = +F.format(new Date((d * 86400 + 43200) * 1000)) - 12 } return C[d] } })();
/* 일봉 추세돌파에 쓰는 일별 값: 그날까지의 20일 고점, 10일 저점, ATR(20), 돌파 여부 */
const dailyPack = (rows, entN, exN) => { const m = {}; if(!rows) return m; const tr = rows.map((b, i) => i === 0 ? null : Math.max(b.high - b.low, Math.abs(b.high - rows[i - 1].close), Math.abs(b.low - rows[i - 1].close))), hh = [], ll = [], a = [], brk = [];
  rows.forEach((b, i) => { hh[i] = null; ll[i] = null; a[i] = null; if(i >= entN - 1){ let x = -Infinity; for(let k = i - entN + 1; k <= i; k++) x = Math.max(x, rows[k].high); hh[i] = x } if(i >= exN - 1){ let x = Infinity; for(let k = i - exN + 1; k <= i; k++) x = Math.min(x, rows[k].low); ll[i] = x }
    if(i >= 20){ let s = 0; for(let k = i - 19; k <= i; k++) s += tr[k]; a[i] = s / 20 } brk[i] = i > 0 && hh[i - 1] != null && b.close > hh[i - 1];
    m[dayOf(b.time)] = { i, close: b.close, hh: hh[i], ll: ll[i], atr: a[i], brk: brk[i], lvl: i > 0 ? hh[i - 1] : null } }); return m };

/* ───────── 지금 장세에서 켜 둘 내 지표 (시장 상황판 · 브리핑이 같이 써요) ─────────
   지표마다 원본이 검증한 장세와 지금을 맞춰 봐요. 장세 = BTC 현물 일봉의 50일 · 200일 평균(엘리엇 타점과 같게, 전일 확정),
   추세 돌파 = BTC 100일 평균 위, VWT 타점 = BTC 4시간봉 VWT가 상승(마감된 봉), 시장 투매 = BTC 24시간 −7% 이하 또는 4시간 마감 RSI 25 이하(과매도 반등 v3와 같은 기준),
   박스 스윕 롱 = 이 코인 4시간 종가가 EMA200 위(마감된 봉), 박스 스윕 숏 = BTC가 50일 평균 아래(원본이 검증한 하락 쪽 장세).
   자료를 받는 중이면 on: null (받고 나면 차트가 다시 계산해요) */
const rsiW = (a, n) => { const o = new Array(a.length).fill(null); let g = 0, l = 0; for(let i = 1; i < a.length; i++){ const d = a[i] - a[i - 1], up = d > 0 ? d : 0, dn = d < 0 ? -d : 0;
  if(i <= n){ g += up; l += dn; if(i === n){ g /= n; l /= n; o[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l) } } else { g = (g * (n - 1) + up) / n; l = (l * (n - 1) + dn) / n; o[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l) } } return o };
const emaW = (a, n) => { const o = new Array(a.length).fill(null); if(a.length < n) return o; let e = 0; for(let i = 0; i < n; i++) e += a[i]; e /= n; o[n - 1] = e; const k = 2 / (n + 1); for(let i = n; i < a.length; i++){ e = a[i] * k + e * (1 - k); o[i] = e } return o };
/* 계산만 (자료는 밖에서): B = BTC 현물 일봉, B4 = BTC 선물 4시간봉, AR = 알트 12종 현물 일봉, C = 이 코인 4시간봉, ret = BTC 24시간 %, now = 초.
   자료가 null이면 받는 중, 빈 배열이면 못 받은 것 */
function pickCore(o){
  const { B, B4, AR, C, ret, now, cs, coin } = o, RG = ['', '회복장', '상승장', '조정장', '하락장'];
  const up = n => B && B.length > n ? prevDay(aboveMa(B, n), now) : null, f50 = up(50), l200 = up(200), m100 = up(100), bear = m100 === false && B.length > 366 ? (() => { const y = B.filter(b => Math.floor(b.time / 86400) < Math.floor(now / 86400)); return y.length > 365 && y[y.length - 1].close < y[y.length - 366].close })() : false, rg = f50 == null || l200 == null ? null : f50 ? (l200 ? 2 : 1) : (l200 ? 3 : 4);
  const gap30 = B && B.length ? lowFn(B, 30)(now) : null, low = gap30 != null && gap30 <= 0.0001;
  const au = B && B.length && AR ? altFn(B, AR, 30, 4) : null, alt = au ? au(now) : null;
  let r4 = null; if(B4 && B4.length > 30){ const r = rsiW(B4.filter(b => b.time + 14400 <= now).map(b => b.close), 14); r4 = r[r.length - 1] }
  const flush = ret == null && r4 == null ? null : (ret != null && ret <= -7) || (r4 != null && r4 <= 25);
  let e200 = null, short = false; if(cs && C){ const cc = C.filter(b => b.time + 14400 <= now); if(cc.length > 200){ const e = emaW(cc.map(b => b.close), 200); e200 = cc[cc.length - 1].close > e[e.length - 1] } else short = cc.length > 0 }
  const fp = x => (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(1) + '%', mk = `BTC 24시간 ${ret != null ? fp(ret) : '-'} · 4시간 RSI ${r4 != null ? r4.toFixed(0) : '-'}`, L = [];
  const wt = rows => rows == null ? '자료를 받는 중…' : '자료를 못 받았어요', wait = wt(B);
  /* s = 상태판에 붙는 짧은 꼬리표, why = 브리핑에 쓰는 이유, all = 장세와 상관없이 켜 두는 지표 (브리핑에만 나와요) */
  /* 통합 타점은 안에 다섯 가지 신호가 있어 늘 켜 두고, 지금 장세 조건이 맞는 것을 적어요 (엘리엇 롱은 알트가 뒤처진 날만, ③ 숏은 하락장에서 BTC가 30일 신저가로 마감한 다음 날만, 파동은 회복장에 쉼) */
  const fit = [m100 && '추세돌파', rg != null && rg <= 2 && alt && alt.lag && (rg === 1 ? '엘리엇 ①② 롱' : '엘리엇 ② 롱'), rg === 4 && low && '엘리엇 ③ 숏', rg !== 1 && '파동', flush && '투매 반등'].filter(Boolean);
  if(cs) L.push({ k: 'UNI3', nm: '통합 타점 v5.2', tf: '1시간 · 4시간', all: true, on: rg == null || m100 == null ? null : true, s: '', why: rg == null || m100 == null ? wait : `${fit.length ? '장세 조건이 맞는 신호: ' + fit.join(' · ') : '지금은 다섯 신호가 모두 쉬는 장세'}.${rg !== 1 ? ' 파동은 코인마다 30일 방향을 따르고 주말에는 쉬어요' : ''}` });
  /* 엘리엇 타점: 신호가 나올 수 있는 날만 켜요. 회복장 · 상승장은 알트가 BTC보다 뒤처졌으면 롱 ①②(A급), 아니면 회복장은 쉬고 상승장은 숏 ⑥ (알트를 파는 자리라 BTC 차트에는 나오지 않아요) */
  const ewL = rg != null && rg <= 2, ewS = rg === 2 && !!alt && !alt.lag, ewOff = ewL && !ewS && !!alt && !alt.lag, ewB = coin === 'BTC';
  L.push({ k: 'EWS', nm: '엘리엇 타점', tf: '4시간', on: rg == null ? null : ewL ? !ewOff : rg === 3 || low, s: rg === 3 ? '④⑦ 숏' : rg === 4 ? (low ? '③ 숏' : '') : !ewL || ewOff ? '' : ewS ? `⑥ 숏${ewB ? ' · 알트 차트에서' : ''}` : (rg === 1 || alt ? '①② 롱' : '② 롱') + (alt ? ' · A급' : ''),
    why: rg == null ? wait : rg === 4 ? (low ? '하락장: BTC가 전일 종가로 30일 신저가라 오늘은 ③ 이탈 숏' : '하락장이라 쉬어요 (BTC가 30일 최저 종가를 새로 쓴 다음 날만 ③ 이탈 숏)') : rg === 3 ? '조정장: ④ 반등 숏 · ⑦ ABC 끝 숏' : ewS ? `상승장인데 알트가 BTC보다 뒤처지지 않아서(${fp(alt.rel * 100)}) 힘이 없는 알트를 파는 ⑥ 낮은 고점 숏${ewB ? '. BTC 차트에는 나오지 않아요' : ''}` : ewOff ? `${RG[rg]}이지만 쉬어요. 알트가 BTC보다 4% 넘게 뒤처져야 A급 롱이 나와요 (지금 ${fp(alt.rel * 100)})` : `${RG[rg]}: ${rg === 1 || alt ? '① 돌파 롱 · ② 눌림 롱' : '② 눌림 롱'}${alt ? ' · 알트가 뒤처진 A급 구간' : ''}` });
  L.push({ k: 'TBREAK', nm: '추세 돌파', tf: '일봉', on: m100 || bear || m100, s: bear ? '숏 (시험)' : '', why: m100 == null ? wait : m100 ? 'BTC가 100일 평균 위' : bear ? '큰 하락장: BTC가 100일 평균과 1년 전 가격보다 낮아서 숏만 봐요 (시험 단계)' : 'BTC가 100일 평균 아래라 새 돌파는 쉬어요' });
  if(cs) L.push({ k: 'BSFL', nm: '박스 스윕 실패 롱', tf: '4시간', on: e200, s: '', why: e200 == null ? (short ? '4시간봉이 아직 200개가 안 돼요' : wt(C)) : `${coin} 4시간 종가가 EMA200 ${e200 ? '위' : '아래'}${e200 ? '' : ' (MA 필터가 롱을 막아요)'}` });
  L.push({ k: 'BSFS', nm: '박스 스윕 실패 숏', tf: '15분 · 1시간', on: rg == null ? null : rg >= 3, s: '', why: rg == null ? wait : rg >= 3 ? 'BTC가 50일 평균 아래 (원본 검증이 하락장 위주)' : 'BTC가 50일 평균 위 (원본 검증이 하락장 위주라 쉬어요)' });
  L.push({ k: 'OSB2', nm: '과매도 반등', tf: '15분', on: flush, s: flush ? '투매 중' : '', why: flush == null ? wt(B4) : flush ? `시장 투매 중 (${mk})` : `시장 투매 때만 써요 (지금 ${mk})` });
  /* VWT 타점: 약한 코인 숏은 BTC의 4시간봉 VWT가 상승일 때만 나와요 (지표의 기본 설정으로. BTC 차트에는 없는 타점) */
  if(cs && coin !== 'BTC'){ const { len, mult } = LC.IND.DEFS.VWS.params, F = (B4 || []).filter(b => b.time + 14400 <= now), dir = F.length ? LC.IND.VWS_.vwt(F, len, mult).d[F.length - 1] : 0; L.push({ k: 'VWS', nm: '통합 VWT 타점', tf: '1시간', on: dir ? dir > 0 : null, s: '', why: !dir ? wt(B4) : dir > 0 ? 'BTC 4시간봉 VWT가 상승이라 약한 코인 숏을 받아요' : 'BTC 4시간봉 VWT가 하락이라 약한 코인 숏은 쉬어요' }) }
  /* 알짜 타점: ★ 급락 반등은 BTC 급락 구간(24시간 −5% 이하 또는 4시간 RSI 30 이하)에만, ◆ BTC 급등 따라 사기는 장세와 상관없이 나와요 */
  const dip = flush == null ? null : (ret != null && ret <= -5) || (r4 != null && r4 <= 30);
  if(cs) L.push({ k: 'ALZ', nm: '통합 알짜 타점', tf: '15분', all: true, on: dip == null ? null : true, s: '', why: dip == null ? wt(B4) : dip ? `BTC 급락 구간이라 ★ 급락 반등을 기다릴 때 (${mk})` : `◆ BTC 급등 따라 사기만 기다려요. ★ 급락 반등은 BTC가 급락했을 때만 나와요 (지금 ${mk})` });
  L.push({ k: 'STB', nm: '추세 통합 보드', tf: '아무 봉', all: true, on: true, s: '', why: '12코인의 30일 추세 방향과 할 일을 모은 표라 장세와 상관없이 볼 수 있어요' });
  return { rg, reg: rg ? RG[rg] : null, m100, alt, ret, r4, flush, e200, coin, list: L };
}
/* 지금 차트 기준으로 자료를 모아 계산 (받는 중이면 받은 뒤 v가 다시 계산해요) */
const PKM = { a: null, r: null };   /* 같은 자료 · 같은 분이면 다시 계산하지 않아요 (상태판은 자주 다시 그려요) */
function regimePick(v, ret24){
  const tk = LC.app && LC.app.tickers && LC.app.tickers.futures && LC.app.tickers.futures.BTCUSDT, ret = ret24 != null && isFinite(ret24) ? +ret24 : tk && isFinite(tk.P) ? +(+tk.P).toFixed(1) : null;
  const cs = v && v.sym && v.market !== 'hl' ? v.sym : null, coin = cs ? (LC.assets && LC.assets.coinBase ? LC.assets.coinBase(cs) : cs.replace(/USDT$/, '')) : '', now = Math.floor(Date.now() / 1000);
  const B = hist('spot', 'BTCUSDT', '1d', v), B4 = hist('futures', 'BTCUSDT', '4h', v, 1000), AR = altRows(v), C = cs ? hist(v.market, cs, '4h', v, 1000) : null, a = [B, B4, C, ret, cs, Math.floor(now / 60), ...(AR || [null])];
  if(PKM.a && PKM.a.length === a.length && PKM.a.every((x, i) => x === a[i])) return PKM.r;
  PKM.a = a; return PKM.r = pickCore({ B, B4, AR, C, ret, now, cs, coin });
}

function board(c, p, st, v){
  const n = c.length, sig = new Array(n).fill(0); if(n < 30) return { h: [], l: [], _sh:{}, _sig: sig };
  const int = c[1].time - c[0].time, intr = int < 86400, drawSes = +p.ses !== 0 && int <= 3600, useSweep = +p.sweep !== 0, swingL = Math.max(2, Math.round(+p.swing)), dropN = Math.round(+p.dropN), dropAtr = +p.dropAtr, volX = +p.volX, arMax = Math.round(+p.arMax), wMin = +p.wMin, wMax = +p.wMax, lifeN = Math.round(+p.life), showRng = +p.rng !== 0,
    entN = Math.round(+p.n), exN = Math.round(+p.x), atrK = +p.atrK, tpR = +p.tpR, showLines = +p.lines !== 0, showSig = +p.showSig !== 0, maxW = p.maxW == null ? 12 : +p.maxW, btcLen = Math.round(+p.btcLen), maLen = Math.round(+p.maLen);
  const ok = v && v.market !== 'hl' && v.sym, D = ok ? hist(v.market, v.sym, '1d', v) : null, Bd = ok ? hist('futures', 'BTCUSDT', '1d', v) : null, mCoin = aboveMa(D, maLen), mBtc = aboveMa(Bd, btcLen), DP = dailyPack(D, entN, exN);
  const atr = rmaAtr(c, 14), vAvg = sma(c.map(b => b.volume), 20), boxes = [], marks = [], texts = [], panel = [], ev = {}, H = [], L = [];
  const SES = [['아시아', 20, 24, p.colA || '#ff9800'], ['런던', 2, 5, p.colL || '#2196f3'], ['뉴욕', 7, 10, p.colN || '#9c27b0']].map(([nm, s, e, col]) => ({ nm, s, e, col, in: false, cH: null, cL: null, lH: null, lL: null, box: null }));
  let dayH = null, dayL = null, pdh = null, pdl = null, prevNyDay = null, prevUtcDay = null, swH = null, swL = null;
  let rSt = 0, rDir = 0, cBar = 0, cExt = null, arExt = null, cAtr = null, rLo = null, rHi = null, rBox = null; const sesBoxes = [];
  let coinUp = false, btcUp = false, bias = 0, sesTxt = '킬존 밖', lastSweep = null;
  const biasTxt = b => b === 1 ? '상승장 (추세돌파 진입 가능)' : b === -1 ? '하락장 (쉬기)' : '혼조 (크기 줄이기)';
  for(let i = 0; i < n; i++){ const b = c[i], relVol = vAvg[i] > 0 ? b.volume / vAvg[i] : 1;
    coinUp = prevDay(mCoin, b.time); btcUp = prevDay(mBtc, b.time); bias = coinUp && btcUp ? 1 : (!coinUp && !btcUp) ? -1 : 0;
    /* 세션 (뉴욕 시간). 봉의 시작 시각이 구간 안이면 그 세션 */
    const ny = b.time + nyOff(b.time) * 3600, hr = ((ny % 86400) + 86400) % 86400 / 3600, nyDay = dayOf(ny);
    SES.forEach(z => { const inS = intr && hr >= z.s && hr < z.e, started = inS && !z.in, ended = !inS && z.in;
      if(started){ z.cH = b.high; z.cL = b.low; if(drawSes){ z.box = { t1: b.time, t2: b.time, hi: b.high, lo: b.low, col: z.col, a: .07, border: true, label: z.nm }; sesBoxes.push(z.box) } }
      else if(inS){ z.cH = Math.max(z.cH, b.high); z.cL = Math.min(z.cL, b.low); if(drawSes && z.box){ z.box.t2 = b.time; z.box.hi = z.cH; z.box.lo = z.cL } }
      if(ended){ z.lH = z.cH; z.lL = z.cL } z.in = inS });
    const [A, Ln, N] = SES; sesTxt = A.in ? '아시아' : Ln.in ? '런던 킬존' : N.in ? '뉴욕 AM 킬존' : '킬존 밖';
    /* 전일 고·저점 (뉴욕 자정 기준) */
    if(prevNyDay != null && nyDay !== prevNyDay){ pdh = dayH; pdl = dayL; dayH = b.high; dayL = b.low } else { dayH = dayH == null ? b.high : Math.max(dayH, b.high); dayL = dayL == null ? b.low : Math.min(dayL, b.low) } prevNyDay = nyDay;
    /* 스윙 고·저점: 좌우 swingL봉보다 높은(낮은) 봉이 swingL봉 뒤에 확정 */
    if(i >= 2 * swingL){ const m = i - swingL; let isH = true, isL = true; for(let k = m - swingL; k <= i && (isH || isL); k++){ if(k === m) continue; if(k < m ? c[k].high > c[m].high : c[k].high >= c[m].high) isH = false; if(k < m ? c[k].low < c[m].low : c[k].low <= c[m].low) isL = false } if(isH) swH = c[m].high; if(isL) swL = c[m].low }
    /* 레인지: 큰 거래량과 함께 급락·급등이 멈춘 자리(SC·BC)와 그 뒤 첫 반등·반락(AR) 사이 */
    const atrPrev = i > 0 ? atr[i - 1] : null; let hhPrev = null, llPrev = null; if(i >= dropN){ hhPrev = -Infinity; llPrev = Infinity; for(let k = i - dropN; k < i; k++){ hhPrev = Math.max(hhPrev, c[k].high); llPrev = Math.min(llPrev, c[k].low) } }
    const clim = atrPrev != null && hhPrev != null && vAvg[i] != null && b.volume >= volX * vAvg[i], sellC = clim && (hhPrev - b.low) >= dropAtr * atrPrev && b.low <= llPrev, buyC = clim && (b.high - llPrev) >= dropAtr * atrPrev && b.high >= hhPrev;
    if(rSt === 0){ if(sellC){ rSt = 1; rDir = 1; cBar = i; cExt = b.low; arExt = b.high; cAtr = atrPrev } else if(buyC){ rSt = 1; rDir = -1; cBar = i; cExt = b.high; arExt = b.low; cAtr = atrPrev } }
    else if(rSt === 1){ const age = i - cBar;
      if(rDir === 1){ if(b.low < cExt){ if(age <= 3){ cExt = b.low; arExt = b.high } else rSt = 0 } else arExt = Math.max(arExt, b.high) }
      else { if(b.high > cExt){ if(age <= 3){ cExt = b.high; arExt = b.low } else rSt = 0 } else arExt = Math.min(arExt, b.low) }
      if(rSt === 1 && age >= arMax + 1){ const w0 = Math.abs(arExt - cExt);
        if(w0 >= wMin * cAtr && w0 <= wMax * cAtr){ rSt = 2; rLo = Math.min(cExt, arExt); rHi = Math.max(cExt, arExt);
          if(showRng){ rBox = { t1: c[cBar].time, t2: b.time, hi: rHi, lo: rLo, col: GY, a: .07, border: true, label: '레인지' }; boxes.push(rBox); const arT = c[Math.max(0, i - arMax)].time;
            if(rDir === 1) texts.push({ time: c[cBar].time, price: rLo, text: 'SC', col: WH, bg: '#00897b', up: false }, { time: arT, price: rHi, text: 'AR', col: WH, bg: '#6b7280', up: true });
            else texts.push({ time: c[cBar].time, price: rHi, text: 'BC', col: WH, bg: '#e53935', up: true }, { time: arT, price: rLo, text: 'AR', col: WH, bg: '#6b7280', up: false }) } }
        else rSt = 0 } }
    const rOn = rSt === 2, rW = rOn ? rHi - rLo : 0; if(rOn && rBox) rBox.t2 = b.time;
    const rngNow = rOn ? { lo: rLo, hi: rHi, pos: b.close < rLo ? '하단 아래' : b.close > rHi ? '상단 위' : '안' } : null;
    if(rOn && (b.close < rLo - 0.414 * rW || b.close > rHi + 0.414 * rW || i - cBar > lifeN)){ rSt = 0; rBox = null }
    /* 스윕: 저점(고점)을 찍고 종가는 다시 안쪽 (배경 정보, 타점 아님) */
    if(useSweep){ const dn = [], up = [], sl = (lv, t) => { if(lv != null && b.low < lv && b.close > lv) dn.push(`${t} ${px(lv, v)}`) }, sh = (lv, t) => { if(lv != null && b.high > lv && b.close < lv) up.push(`${t} ${px(lv, v)}`) };
      sl(swL, '직전 스윙 저점'); sl(pdl, '전일 저점'); if(!A.in) sl(A.lL, '아시아 저점'); if(!Ln.in) sl(Ln.lL, '런던 저점'); sh(swH, '직전 스윙 고점'); sh(pdh, '전일 고점'); if(!A.in) sh(A.lH, '아시아 고점'); if(!Ln.in) sh(Ln.lH, '런던 고점');
      const tail = `거래량 평균의 ${relVol.toFixed(1)}배 · 세션 ${sesTxt}${rngNow ? ` · 레인지 ${px(rngNow.lo, v)} ~ ${px(rngNow.hi, v)} (${rngNow.pos})` : ''} · 장세 ${biasTxt(bias)}`;
      if(dn.length){ marks.push({ time: b.time, price: b.low, d: 1, text: 's' }); lastSweep = { i, up: true, txt: `매도측 유동성 스윕: ${dn.join(', ')} 아래를 찍고 종가는 위 · ${tail}` }; ev[i] = { up: true, msg: lastSweep.txt + ' · 타점이 아니라 참고 정보' } }
      if(up.length){ marks.push({ time: b.time, price: b.high, d: -1, text: 's' }); lastSweep = { i, up: false, txt: `매수측 유동성 스윕: ${up.join(', ')} 위를 찍고 종가는 아래 · ${tail}` }; ev[i] = { up: false, msg: lastSweep.txt + ' · 타점이 아니라 참고 정보' } } }
    /* 일봉 추세돌파: 전일까지 확정된 일봉 값만 써요. 돌파 종가 다음 날 첫 봉에 표시 = 실제 진입 시점 */
    const ud = dayOf(b.time), d1 = DP[ud - 1], d2 = DP[ud - 2], newD = prevUtcDay != null && ud !== prevUtcDay; prevUtcDay = ud;
    if(showLines && showSig && d1){ if(d1.hh != null) H.push({ time: b.time, value: d1.hh }); if(d1.ll != null) L.push({ time: b.time, value: d1.ll }) }
    if(showSig && newD && d1 && d1.brk && !(d2 && d2.brk) && d1.atr != null){ const e0 = b.open, slp = e0 - atrK * d1.atr, tp = e0 + tpR * (e0 - slp), dW = 2 * d1.atr / d1.close * 100, wide = maxW > 0 && dW >= maxW, good = btcUp && !wide; sig[i] = good ? 1 : 0;
      const grade = dW < 8 ? 'A급 ★ (선물 전체 검증: 평균 +1.3R, 승률 45%)' : dW < 12 ? 'B급 (34개 큰 코인 +0.8R, 그 밖 코인 +0.2R)' : 'C급 넓음 (2022년 이후 평균 −0.3R, 건너뛰기 권장)';
      texts.push({ time: b.time, price: b.low, text: !btcUp ? '돌파 (쉬기)' : wide ? '돌파 (폭 넓음)' : dW < 8 ? '추세돌파 ▲ ★' : '추세돌파 ▲', col: good ? '#0b0e14' : WH, bg: good ? GR : GY, up: false, tip: `손절 폭 등급: ${dW.toFixed(1)}% = ${grade}` });
      ev[i] = { up: true, msg: `일봉 추세돌파 ${!btcUp ? '(BTC 하락장이라 쉬는 신호)' : wide ? '(손절 폭이 넓어 건너뛰는 신호)' : '(진입 가능)'} · 손절 폭 ${dW.toFixed(1)}% ${grade.split(' (')[0]} · 어제 종가 ${px(d1.close, v)}가 최근 ${entN}일 고점 ${px(d1.lvl, v)} 위로 마감 · 진입 ${px(e0, v)} · 손절 ${px(slp, v)} · 1차 익절 ${px(tp, v)} (${tpR}R)` } } }
  const b = c[n - 1], [A, Ln, N] = SES; sesBoxes.slice(-45).forEach(x => boxes.push(x));
  panel.push(['큰 추세', D && Bd ? biasTxt(bias) : '일봉 자료를 받는 중…', bias === 1 ? CL : bias === -1 ? CS : GY], ['BTC / 이 코인', `${btcUp ? `BTC ${btcLen}일선 위` : `BTC ${btcLen}일선 아래`} / ${coinUp ? `${maLen}일선 위` : `${maLen}일선 아래`}`, WH], ['지금 세션', intr ? sesTxt : '일봉 이상에서는 세션을 보지 않아요', WH], ['레인지', rSt === 2 ? `${px(rLo, v)} ~ ${px(rHi, v)}` : rSt === 1 ? '확인 중' : '없음', WH]);
  if(lastSweep && n - 1 - lastSweep.i <= 20) panel.push(['최근 스윕', `${n - 1 - lastSweep.i}봉 전 · ${lastSweep.up ? '저점 쪽' : '고점 쪽'} (참고 정보)`, GY]);
  /* 지금 장세에서 켜 둘 내 지표 */
  const PK = +p.pick !== 0 && ok ? regimePick(v) : null;
  if(PK){ const L8 = PK.list.filter(x => !x.all), on = L8.filter(x => x.on === true), off = L8.filter(x => x.on === false), wt = L8.some(x => x.on == null);   /* 큰 추세 바로 아래에 */
    panel.splice(1, 0, ['켤 지표', on.length ? on.map(x => `${x.nm} ${x.tf}${x.s ? ` (${x.s})` : ''}`).join(' · ') : wt ? '장세 자료를 받는 중…' : '없음 (지금은 쉬는 장세)', on.length ? CL : GY], ...(off.length ? [['쉴 지표', off.map(x => x.nm).join(' · '), GY]] : [])) }
  if(+p.mini) panel.length = 1;
  const x = ev[n - 2];
  return { h: H, l: L, _sh:{ boxes, marks: marks.slice(-120), texts: texts.slice(-80), panel }, _sig: sig, _ev: x ? { t: c[n - 2].time, ...x } : null,
    _st: { pick: PK, bias, coinUp, btcUp, ses: sesTxt, rSt, rLo, rHi, pdh, pdl, swH, swL, asia: [A.lH, A.lL], lon: [Ln.lH, Ln.lL], nSweep: marks.length, nSes: sesBoxes.length } };
}

const evAlert = r => r && r._ev ? { t: r._ev.t, up: r._ev.up, msg: r._ev.msg } : null;
const chips = (ind, v) => [{ k:'more', label:'과거 더 보기', tip:'과거 봉을 더 불러와 지난 타점을 더 많이 봐요' }, { k:'mini', label: +ind.params.mini ? '상태판 펴기' : '상태판 접기', tip:'상태판을 한 줄만 남기거나 다시 펴요' }];
const chip = async (k, ind, v) => { if(k === 'mini'){ ind.params.mini = +ind.params.mini ? 0 : 1; v.computeInd(ind, true); v.renderLegendInds(); v.app.save(); return }
  if(k === 'more'){ if(v._moreBusy) return; v._moreBusy = true; LC.toast && LC.toast('과거 봉을 더 불러오는 중이에요…', '', 2500); try{ for(let i = 0; i < 2 && !v.noMore; i++) await v.loadMore() }catch(e){} v._moreBusy = false; v.chart.timeScale().scrollToRealTime(); LC.toast && LC.toast(`지금 ${v.candles.length.toLocaleString('en-US')}봉으로 다시 계산했어요`, '', 3000) } };

DEFS.EWS = { label:'엘리엇 타점 표시기 v3.4', overlay:true, params:{ mult:3, w3:1, shallow:0.5, w3exp:150, pb:1, pbR:0.382, pbStop:0, lbk:300, drop:30, pbexp:100, s3:1, s3Low:30, s3Drop:10, s4:1, s4atr:8, s4R:0.618, s4Stop:0, s5:2, s6:1, s6RR:2, s7:1, fLen:50, fLong:200, strict:1, minRR:0.9,
    useAlt:1, altLag:4, altDays:30, longGrade:1, exitA:0, maxHold:200, riskPct:0.5, multA:2, multU:1, multB:0.5, multS:1, lateMax:0.5, lateBars:18, view:0, struct:1, forming:1, map:1, pend:1, track:1, levels:1, band:1, gap:8, mini:0 },
  labels:{ s3Low:'BTC 신저가 기준 (일)', s3Drop:'최근 7일 하락 한도 (%)', s6:'⑥ 쓰기', s6RR:'⑥ 최소 익절1 손익비', exitA:'롱 A급 청산 기준', maxHold:'최대 보유 봉 수', useAlt:'알트 상태 쓰기 (롱과 숏을 가르는 기준, 롱 등급 A / B)', altLag:'알트 뒤처짐 기준 (BTC 대비 -%)', altDays:'비교 기간 (일)', longGrade:'롱 표시 등급', riskPct:'기본 거래당 위험 (계좌의 %)', multA:'롱 A급 위험 배수', multU:'상승장 ① 위험 배수', multB:'롱 B급 위험 배수', multS:'숏 위험 배수', lateMax:'늦은 진입 한도 (손절폭의 배수)', lateBars:'늦은 진입 허용 기간 (봉, 4시간봉 18개면 3일)', band:'신호가 나올 수 있는 날 띠 (맨 아래)', gap:'가격 글자와 지금 봉 사이의 간격 (봉)' }, colors:['rgba(0,0,0,0)'], series:[{ key:'x', type:'line', name:'' }], fill:SH, title:() => '엘리엇 타점', calc: ewSetups, alert: r => r && r._ev ? r._ev : null, minAll: 0,
  ui:{ bool:['w3', 'pb', 's3', 's4', 's6', 's7', 'strict', 'useAlt', 'struct', 'forming', 'map', 'pend', 'track', 'levels', 'band'], sel:{ longGrade:[[1, 'A급만 (기본)'], [0, 'A급과 B급']], s5:[[2, '끄기 (기본)'], [1, '켜기']], exitA:[[0, '익절3까지 보유 (권장)'], [1, '1/3씩 나눠 익절']], pbStop:[[0, '진입 − 1.5 ATR'], [1, '0.786 되돌림'], [2, '임펄스 시작점']], s4Stop:[[0, '0.786 되돌림'], [1, '레그 시작 고점']], view:[[0, '전체 보기'], [1, '간단 보기']] },
    groups:[['지그재그', ['mult']], ['① 얕은 2파 뒤 1파 고점 돌파 롱', ['w3', 'shallow', 'w3exp'], '회복장, 그리고 알트가 BTC보다 뒤처진 상승장에서 표시해요. 원본 검증(선물 674종목, 익절3까지 보유): 회복장 A급 238건 평균 +2.1R, 상승장 A급 593건 평균 +0.4R. 상승장 자리는 평균이 작아서 위험 배수를 따로 둬요 (아래 "상승장 ① 위험 배수")'], ['② 큰 하락 뒤 첫 임펄스 눌림 롱', ['pb', 'pbR', 'pbStop', 'lbk', 'drop', 'pbexp']], ['③ 하락장 이탈 숏 (BTC 신저가 다음 날)', ['s3', 's3Low', 's3Drop'], '하락장에서 BTC의 전일 종가가 최근 30일 가운데 가장 낮을 때만, 하락 1파 뒤 반등 고점이 확정되면 1파 저점 이탈에 스탑 숏이에요. 이 종목이 최근 7일 동안 이미 10% 넘게 빠졌으면 빼요. 원본 검증(선물 674종목, 비용 반영): 940건 평균 +0.90R 승률 72%. 이익의 92%가 큰 급락 다섯 번에서 나왔고 나머지 하락(273건)은 평균 +0.26R이었어요. BTC가 신저가가 아닌 날은 6,247건 평균 -0.08R이라 표시하지 않아요. 신저가 기준은 45~60일도 비슷했고 10~20일은 약했대요. 7일 하락 한도는 ⑥에도 같이 써요 (⑥은 10% 이내 +0.86R, 한도가 없으면 +0.50R, 상위 80종목)'], ['④ 큰 하락 뒤 0.618 반등 숏', ['s4', 's4atr', 's4R', 's4Stop']], ['⑤ 상승 5파 종료 숏', ['s5'], '원본 검증(조정장 145건) 평균 +0.44R 승률 59%. 자리가 드물어 켜고 끄는 차이가 계좌 성과에는 거의 없어서 기본은 꺼 둠'], ['⑥ 상승장 낮은 고점 숏 (알트가 뒤처지지 않을 때)', ['s6', 's6RR'], '상승장이고 메이저 알트가 BTC보다 4% 넘게 뒤처져 있지 않을 때, 하락 1파 뒤 반등이 1파의 절반을 못 가고 꺾인 것이 확정되면 그 봉의 종가에 숏이에요. 손절은 반등 고점 위, 목표는 반등 고점에서 1파 길이의 1.0 / 1.618 / 2.0배 아래. 미리 걸어 두는 주문이 아니라 봉이 끝날 때 나오는 신호이고, 나올 만한 가격이 있으면 "⑥ 후보"로 미리 그려 줘요. 강한 장에서 힘이 없는 알트를 파는 자리라 BTC 차트에는 나오지 않아요. 원본 검증(선물 674종목, 비용 반영): 1,696건 평균 +0.66R 승률 40%, 2023년까지 +0.31R / 2024년 이후 +0.77R. 익절1까지 남은 거리가 손절폭의 2배보다 짧은 자리(상위 80종목 125건)는 평균 +0.1R이라 표시하지 않아요. 규칙을 고를 때 쓰지 않은 2018~2019년 현물에서는 55건 평균 +0.1R이었어요'],
      ['⑦ 하락 추세 속 상승 ABC 종료 숏 (C = A 지점)', ['s7'], '하락 임펄스 뒤 상승 조정 A, 되돌림 B(A파의 38.2~88.6%)가 확정되면 C = B + A파 길이에 지정가 숏. 손절 진입 + 1.5ATR. 원본 검증(조정장 592건) +0.55R 승률 32%. 2023년까지는 +0.05R로 약했고 2024년 이후 +0.66R'], ['청산 · 위험', ['exitA', 'maxHold', 'riskPct', 'multA', 'multU', 'multB', 'multS'], '목표: ①③ 1파의 1.618/2.0/2.618배, ⑥ 1.0/1.618/2.0배, ②④ 0.618/1.0/1.618 확장. 롱 A급 690건을 같은 진입 · 같은 손절로 비교하면 1/3씩 익절은 평균 +1.7R 승률 51%, 손절을 옮기지 않고 익절3까지 보유하면 +2.5R 승률 48%였어요(2023년까지와 2024년 이후 모두 보유 쪽이 나음). 대신 거래마다 결과의 폭이 커져요. B급과 숏은 1/3씩이 기준이에요. 최대 보유 200봉 = 4시간봉 약 33일. 라벨 설명에 기본 위험 × 등급 배수와 손절폭으로 계산한 포지션 크기가 나와요. 원본 계좌 시뮬레이션(거래대금 상위 80종목, 기본 0.5%, 동시 10포지션, 비용 반영, 2019년 11월 ~ 2026년 12월): A급 2배(상승장 ①은 1배) · 숏 1배면 연 +86% 낙폭 -18%, A급도 1배면 연 +60% 낙폭 -18%, 숏을 0.5배로 줄이면 연 +66% 낙폭 -17%. 기본 위험을 0.25%로 낮추면 낙폭 -9%, 1%로 올리면 -33%. 살피는 종목이 20개뿐이면 연 +35%. 규칙을 고른 자료로 잰 값이라 실제는 이보다 낮게 봐야 해요 (A급의 이익이 절반에 그치면 연 +53% 낙폭 -37%, ⑥의 이익이 절반이면 ⑥이 없던 v3.3과 같아요)'],
      ['늦은 진입 (놓친 타점)', ['lateMax', 'lateBars'], '주문을 못 건 채 이미 체결된 타점에 지금 따라 들어가도 되는지를 표와 차트에 보여 줘요. 체결 뒤 허용 기간 안이고, 손절과 익절1에 닿기 전이고, 가격이 유리한 쪽으로 손절폭의 이 배수 넘게 달아나지 않았고, 장세가 그대로일 때만이에요. 손절과 익절은 원래 가격 그대로 두고 포지션 크기만 지금 가격의 손절폭으로 다시 계산해요(처음 계획의 1.5배까지만). 원본 계좌 시뮬레이션에서 오전 9시에 하루 한 번만 확인하면서 놓친 자리를 넘기면 연 +55%, 늦은 진입까지 받으면 +89%로 알림에 바로 대응할 때(+86%)와 비슷했어요'],
      ['장세 · 엄선', ['fLen', 'fLong', 'strict', 'minRR'], '장세는 BTC 현물 일봉(전일 확정) 기준이에요. 엄선: ① 회복장, 그리고 알트가 뒤처진 상승장, ② 회복장·상승장 (A급은 거래량 조건 불문, B급은 거래량 조건 통과), ③ 하락장에서 BTC가 30일 신저가를 쓴 다음 날, ④⑦ 조정장, ⑥ 알트가 뒤처지지 않은 상승장. ⑥의 최소 손익비는 위에 따로 있어요'],
      ['알트 상태 (롱과 숏을 가르는 기준, 롱 등급 A / B)', ['useAlt', 'altLag', 'altDays', 'longGrade'], '메이저 알트 12종(ETH·BNB·XRP·ADA·DOGE·SOL·LTC·LINK·TRX·BCH·AVAX·DOT)의 30일 수익률 평균이 BTC보다 기준(4%) 넘게 뒤처져 있으면 "알트 뒤처짐". 장세가 맞고 알트가 뒤처진 구간의 롱(①②)이 A급, 나머지가 B급이에요. 상승장에서 알트가 뒤처지지 않으면 롱 대신 숏 ⑥을 봐요. 검증(선물 674종목 4시간봉): A급 690건 평균 +2.5R 승률 48%, B급 478건 +0.1R 승률 25%. 기준은 2~8%, 기간은 20~60일에서 결과가 비슷했어요. 기본은 A급만이에요: B급은 2024년 이후 상위 80종목 평균이 -0.2R이었고, 0.5배로 넣어도 계좌 결과가 거의 같았어요(연 +86% → +89%, 2024년 이후만 보면 같음). 알트 상태를 끄면 롱 등급 없이 ①은 회복장, ②는 회복장과 상승장에서 표시하고 ⑥은 나오지 않아요'],
      ['화면', ['view', 'struct', 'forming', 'map', 'pend', 'track', 'levels', 'band', 'gap'], '간단 보기는 타점, 손절·익절 상자, 대기 주문 미리보기, 진행 상태, 장세만 남겨요. 보유 중인 타점의 선과 글자는 지금 봉에서 간격만큼 오른쪽까지 따라가요. 완성되어 가는 패턴(이중 바닥, 5파, 하모닉)은 참고용이고 타점이 아니에요. 한 번에 하나만 그리고, 보유 중이거나 대기 중인 타점이 있으면 그림은 숨기고 상태표에만 남겨요. 원본 검증(선물 674종목)에서 이 그림대로 매매하면 하모닉은 평균 -0.06R, 상승 5파를 따라 사면 -0.1R 안팎, 하락 5파를 따라 팔면 0R 안팎이었어요. 이중 바닥의 넥라인 돌파에 사면(상위 80종목 566건) 장세마다 갈렸어요: 회복장 +0.9R(알트가 뒤처질 때) · 0R, 상승장 +0.3R · +0.1R, 조정장 -0.3R · -0.4R, 하락장 -0.2R · -0.4R. 가장 좋았던 회복장 자리도 2018년에는 62건 가운데 61건이 손절이라 타점으로 쓰지 않아요']], hide:['mini'] }, chips, chip };
/* 예전 판에서 저장된 설정은 한 번씩 새 기본값으로 옮겨요. v3.0: ③ 켜짐, A급은 익절3까지 보유. v3.2까지(gap이 없음): 롱은 A급만 */
DEFS.EWS.fixParams = (P, saved) => { if(!('exitA' in saved)){ P.s3 = 1; P.exitA = 0 } if(!('gap' in saved)) P.longGrade = 1; delete P.bars; delete P.s3min; delete P.s3max; delete P.tpFar };
DEFS.MKTB = { label:'② 시장 상황판 (장세 · 세션 · 스윕 · 레인지)', overlay:true, params:{ btcLen:100, maLen:50, n:20, x:10, atrK:2, tpR:5, lines:1, showSig:1, maxW:12, sweep:1, swing:5, dropN:20, dropAtr:6, volX:1.5, arMax:20, wMin:3, wMax:15, life:150, rng:1, ses:1, pick:1, mini:0 },
  colors:['#00e676', '#ff9800'], series:[{ key:'h', type:'line', name:'돌파선 (일봉 고점)' }, { key:'l', type:'line', name:'청산선 (일봉 저점)' }], width:2, fill:SH, title:() => '시장 상황판', calc: board, alert: evAlert, minAll: 0,
  ui:{ bool:['lines', 'showSig', 'sweep', 'rng', 'ses', 'pick'], groups:[['① 큰 추세 (상승장 / 하락장)', ['btcLen', 'maLen']], ['② 일봉 추세돌파 (타점)', ['n', 'x', 'atrK', 'tpR', 'lines', 'showSig', 'maxW'], '손절 폭(일봉 ATR 2배 ÷ 어제 종가) 8% 미만 = A급 ★, 12% 이상은 회색(건너뛰는 신호)'], ['스윕 (배경 정보)', ['sweep', 'swing']], ['③ 레인지 찾기', ['dropN', 'dropAtr', 'volX', 'arMax', 'wMin', 'wMax', 'life', 'rng']], ['④ 세션 (뉴욕 시간 기준)', ['ses'], '아시아 20~24시, 런던 02~05시, 뉴욕 07~10시 (1시간봉 이하에서 상자로)'], ['⑤ 지금 켜 둘 지표', ['pick'], '원본이 검증한 장세와 지금 장세를 맞춰 켤 지표 · 쉴 지표를 상태판에 보여 줘요 (브리핑에도 같이)']], hide:['mini'] }, chips, chip };
const M = { EWS:['내 지표', 'ATR 지그재그로 파동을 세어 ① 돌파 롱 ② 눌림 롱 ③ 하락장 이탈 숏 ④ 반등 숏 ⑥ 상승장 낮은 고점 숏 ⑦ ABC 끝 숏 자리(⑤는 켰을 때)를 손절·익절 구간과 함께 표시. 장세와 거래량 조건을 통과한 자리만 (엄선). 회복장과 상승장에서 알트가 BTC보다 뒤처지면 롱(A급), 상승장에서 뒤처지지 않으면 숏 ⑥. 끝난 타점에는 비용을 뺀 결과가 R로 붙어요'], MKTB:['내 지표', '장세(상승장·하락장), 세션 상자, 유동성 스윕, SC·AR 레인지를 배경 정보로 보여 주고, 타점은 일봉 추세돌파 하나만 표시'] };
Object.entries(M).forEach(([k, m]) => { DEFS[k].cat = m[0]; DEFS[k].desc = m[1]; LC.IND.META[k] = m });
Object.assign(PARAM_LABEL, { s7:'⑦ 하락 추세 속 상승 ABC 종료 숏 쓰기', riskPct:'거래당 위험 (계좌의 %)', pend:'대기 주문 미리보기 (체결 전에 진입·손절·익절 계획)', showSig:'일봉 추세돌파 표시 (① 매매 관리와 같이 쓰면 끄기)', maxW:'손절 폭이 이 값(%) 이상이면 회색 (건너뛰는 신호, 0이면 끄기)', mult:'지그재그 ATR 배수', w3:'① 쓰기', shallow:'2파 되돌림 상한', w3exp:'돌파·이탈 대기 봉 수', pbR:'눌림 되돌림 비율', pbStop:'② 손절 위치', lbk:'저점 판정 구간 (봉)', drop:'직전 고점 대비 최소 하락폭 %', pbexp:'눌림·반등 대기 봉 수',
  s3:'③ 쓰기', s4:'④ 쓰기', s4atr:'하락 레그 최소 크기 (ATR 배수)', s4R:'반등 되돌림 비율', s4Stop:'④ 손절 위치', s5:'⑤ 상승 5파 종료 숏', fLen:'단기 일봉 이동평균', fLong:'장기 일봉 이동평균', strict:'엄선 모드: 과거 성과가 확인된 자리만', minRR:'최소 익절1 손익비',
  view:'화면 보기 방식', struct:'파동 구조선과 번호', forming:'완성되어 가는 패턴 (이중 바닥, 5파 예상 구간, 하모닉 D점. 참고용)', map:'현재 파동 지도 (되돌림 레벨)', track:'타점의 진행 상태와 결과 (익절, 손절 이동, 끝났을 때의 R)', levels:'진입·손절·목표 선과 도달 확률', reach:'과거 중간 도달선',
  btcLen:'BTC 일봉 평균선', maLen:'이 코인 일봉 평균선', pick:'지금 켜 둘 지표 보기', tpR:'1차 익절 (손절 폭의 몇 배)', lines:'돌파선·청산선 보기', sweep:'유동성 스윕 표시', swing:'스윙 고·저점 기준 (좌우 봉 수)', dropN:'급락·급등을 재는 봉 수', dropAtr:'급락·급등 크기 (ATR 배수)', volX:'클라이맥스 거래량 (평균 대비)', arMax:'반등을 기다리는 봉 수', wMin:'레인지 최소 폭 (ATR 배수)', wMax:'레인지 최대 폭 (ATR 배수)', life:'레인지 유지 봉 수', rng:'레인지 상자와 SC·AR 표시', ses:'세션 상자 보기 (1시간봉 이하)' });
if(DEFS.TBREAK && PARAM_LABEL.pb) PARAM_LABEL.pb = '② 쓰기 / 눌림 진입 계획 보기';
Object.assign(LC.IND.GUIDE, {
  EWS:{ chk:'아래는 v3.0 규칙(A급도 1/3씩 익절, ③ 없음)으로 돌려 본 결과예요. 바이낸스 선물 4시간봉 40코인(2020년 1월 ~ 2026년 12월 13일, 장세와 알트 상태는 현물 일봉)에 이 사이트 계산을 그대로 돌린 결과예요. 타점마다 따로, 1/3씩 익절 · 본절 이동 · 최대 200봉 · 수수료 편도 0.075%. A급 ① 61건 평균 +2.20R (원본 +2.23R) · A급 ② 79건 +2.15R (원본 +1.85R) · B급 ① 57건 −0.03R (원본 +0.18R, 2024년 뒤 22건은 −0.64R) · B급 ② 29건 +0.72R (원본 +0.37R, 2024년 뒤 20건은 +0.10R) · ④ 233건 +0.78R (원본 +0.69R) · ⑦ 69건 +0.68R (원본 +0.53R). 익절1 도달률도 원본과 비슷했어요 (A급 ① 70%, A급 ② 42%, ④ 18%, ⑦ 33%). A급은 시장 전체가 같이 움직인 몇 주에 몰려 나와요 (① 61건이 12주, ② 79건이 22주). 코인마다 한 번에 한 포지션으로 굴리면 40코인 중 37개가 플러스, 계좌 중앙값 +9.4% (기본 위험 0.5%), 최대 낙폭은 가장 나쁜 코인이 5.1%였어요. 원본 표는 현물 163종목 2018~2026 값이라 자료가 달라요.', tf:'4시간봉에서 검증한 지표예요. 1시간봉은 ①⑤만 검증을 통과했고(②③④⑥⑦은 4시간봉), 그 밖의 분봉은 숫자가 맞지 않을 수 있어요. 저점 판정에 300봉, 이중 바닥 찾기에 석 달 치 봉을 쓰니 봉이 넉넉히 불러와져 있어야 해요. 알트 상태는 코인 차트에서만 써요.',
    col:[[CL, '초록 = 롱 타점과 익절 구간 (라벨 끝 A = A급 롱)'], [CLB, '연한 초록 = 롱 B급 (알트가 뒤처지지 않은 구간, 설정에서 켰을 때)'], [CL, '맨 아래 띠 = 신호가 나올 수 있는 날: 초록 롱, 빨강 숏, 회색은 쉬는 날 (⑥은 BTC에 나오지 않아서 BTC 차트에서는 상승장이라도 회색일 수 있어요). B급도 켜면 맨 위에 롱 A급 구간 띠가 따로 나와요'], [CS, '빨강 = 숏 타점과 손절 구간'], [GY, '회색 = 엄선에서 탈락한 타점(엄선 모드를 껐을 때), 현재 파동 지도와 되돌림 레벨'], [CF, '파랑 = 완성되어 가는 그림: 이중 바닥, 5파 예상 구간, 하모닉 D점 가운데 하나 (참고용, 타점 아님). 보유 중이거나 대기 중인 타점이 있으면 숨겨요'], [CF, '오른쪽 점선 상자 = 아직 체결 전인 대기 주문 미리보기 (진입·손절·익절 계획). "⑥ 후보"는 아직 신호 전이라 주문을 걸지 않고, 봉이 끝나며 신호가 나오면 시장가로 들어가요. 가격은 어림값이에요']],
    sig:'회복장과 상승장에서는 알트가 BTC보다 뒤처졌는지로 방향을 갈라요. 메이저 알트 12종의 30일 수익률이 BTC보다 4% 넘게 뒤처진 구간(BTC가 먼저 오르고 알트가 아직 따라오지 않은 자리)이면 롱 ① 돌파 · ② 눌림이고, 이때의 롱이 A급이에요(거래량 조건을 보지 않아요). 뒤처지지 않았으면 회복장은 쉬고, 상승장은 숏 ⑥을 봐요: 하락 1파 뒤 반등이 1파의 절반을 못 가고 꺾인 알트를 그 봉의 종가에 파는 자리예요(최근 7일 동안 10% 넘게 빠졌거나 익절1 손익비가 2보다 작으면 제외, BTC에는 나오지 않음). 조정장이면 ④ 반등·⑦ ABC 끝 숏만 보고(⑤ 5파 끝은 켰을 때), 하락장은 쉬다가 BTC가 전일 종가로 30일 신저가를 쓴 날만 ③ 이탈 숏을 봐요(그 종목이 최근 7일 동안 10% 넘게 빠졌으면 제외). 알트가 뒤처지지 않은 구간의 롱은 B급이라 기본으로 숨겨요(최근 성과가 마이너스라서. 설정의 "롱 표시 등급"에서 켤 수 있고, 거래량 조건을 통과한 자리만 나와요). 상태판의 "바뀌는 가격"은 오늘 BTC 일봉이 얼마 위나 아래로 마감하면 내일 무엇이 켜지는지예요. 포지션 크기 안내에 위험 배수(기본 롱 A급 2배, 상승장의 ①은 1배, B급 0.5배, 숏 1배)가 들어가고, 장세나 알트 상태가 바뀌면 이제 롱과 숏 가운데 무엇을 볼지까지 알려요. 걸어 둔 롱 주문의 배수가 달라지는 날에는 포지션 크기를 다시 알려요. 체결 전 대기 주문은 마지막 봉 오른쪽에 진입·손절·익절 계획으로 미리 그려져서 주문을 걸어 둘 수 있어요. 타점이 뜨면 손절(빨간 선)과 익절1·2·3(초록 선)이 지금 봉을 따라오고, 익절1에 닿으면 손절을 진입가로, 익절2에 닿으면 익절1로 옮기는 자리가 "지금 손절"로 표시돼요. 한 종목에서 타점이 겹쳐도 하나씩 따로 따라가요. 끝난 타점은 옅은 상자만 남고 "손절 −1.1R"처럼 수수료와 펀딩비, 미끄러짐을 뺀 결과가 붙어요. 주문을 못 걸고 놓친 타점도 3일 안이고 가격이 많이 달아나지 않았으면 "얼마 이하면 지금 들어가도 됨"과 다시 계산한 포지션 크기를 상태판과 점선으로 알려 줘요. 장세가 바뀌거나 날이 바뀌며 조건에 들어오고 벗어난 주문은 봉이 열리고 1분 뒤에, 체결 · 새 대기 주문 · 취소 · ⑥ 신호는 봉이 끝날 때 알려요. 롱 A급은 손절을 옮기지 않고 익절3까지 들고 가는 것이 기준이고, 모두 200봉(약 33일)이 지나면 정리해요. 피벗은 확정된 뒤에만 써서 신호가 다시 그려지지 않아요.',
    by:'직접 만든 엘리엇 타점 표시기 v3.4 (v3.3에 ⑥ 상승장 낮은 고점 숏과 상승장 ①, 이중 바닥 그림을 더한 판. ②③④⑦의 규칙은 그대로예요). 선에 적힌 도달률과 상태판의 과거 평균 R은 원본에 적힌 바이낸스 무기한 선물 674종목 4시간봉(상장폐지 포함, 2019-10 ~ 2026-12, 수수료 · 펀딩비 · 손절 미끄러짐 차감) 값을 그대로 옮긴 것이에요. 원본 검증: 회복장 ①과 ②의 A급 690건 평균 +2.5R 승률 48%, 상승장 ① 593건 +0.4R 승률 31%, B급 478건 +0.1R 승률 25%, ③ 940건 +0.90R 승률 72%, ④ 1,418건 +0.60R, ⑥ 1,696건 +0.66R 승률 40%, ⑦ 592건 +0.55R. 주의: 규칙은 같은 기간의 자료에서 골랐고 앞으로의 새 기간에서는 아직 확인되지 않았어요. 2018~2019년 메이저 자료에서는 A급 조건이 통하지 않았고(상승장 ①은 16건 평균 -0.3R, ⑥은 55건 +0.1R), 수익은 몇몇 달에 몰려 있어요. 원본의 미결제약정 설명 줄은 과거 기록을 받을 수 없어 뺐어요' },
  MKTB:{ tf:'어느 분봉에서나 써요. 세션 상자는 1시간봉 이하에서만 보여요.',
    col:[['#00e676', '초록 선 = 돌파선 (어제까지의 20일 고점)'], [OR, '주황 선 = 청산선 (어제까지의 10일 저점)'], ['#00e676', '"추세돌파 ▲" = 어제 종가가 20일 고점 위로 마감. 오늘 시가가 진입 자리'], [GY, '"돌파 (쉬기)" = 돌파는 나왔지만 BTC가 100일선 아래'], [GY, '작은 "s" 화살표 = 유동성 스윕 (배경 정보)'], [GY, '회색 상자 = SC·AR 레인지'], ['#ff9800', '주황·파랑·보라 상자 = 아시아·런던·뉴욕 세션']],
    sig:'타점으로 표시하는 것은 일봉 추세돌파 하나뿐이에요. 나머지는 판단을 돕는 배경 정보예요. 원본에는 "스윕만 보고 매매하면 백테스트 평균 −0.25R", "추세돌파는 34코인 2021년부터 수수료 포함 상승장 신호 평균 +0.84R, 승률 약 34%"라고 적혀 있어요.',
    pick:'상태판의 "켤 지표 · 쉴 지표" 줄은 내 지표마다 원본이 검증한 장세와 지금 장세를 맞춰 봐요. 엘리엇 타점: BTC 현물 일봉의 50일 · 200일 평균으로 나눈 장세와 알트 상태 (하락장이면 쉬기. 회복장과 상승장은 알트가 BTC보다 뒤처졌으면 롱, 아니면 회복장은 쉬고 상승장은 ⑥ 숏). 추세 돌파: BTC가 100일 평균 위. 박스 스윕 실패 롱: 이 코인 4시간 종가가 EMA200 위. 박스 스윕 실패 숏: BTC가 50일 평균 아래 (원본 검증이 하락장 위주). 과매도 반등: 시장 투매 때 (BTC 24시간 −7% 이하나 4시간 마감 RSI 25 이하). 일봉 값은 어제 마감 기준이에요. 이유는 브리핑에 한 줄씩 나와요.',
    by:'직접 만든 ② 시장 상황판. 원본의 미결제약정 변화 줄은 과거 기록을 받을 수 없어 뺐어요. 스윙 고·저점에서 같은 값이 나란히 있을 때의 처리는 원본과 다를 수 있어요' } });
if(LC.bt) ['EWS', 'MKTB'].forEach(k => { const d = DEFS[k]; LC.bt.STRATS['i_' + k] = { name:'내 지표: ' + d.label, ind:k, desc:'신호 자리만 가져와요. 청산은 백테스트 창의 손절·목표 값으로 계산돼서 원래 규칙과는 달라요. 장세 자료 없이 계산하므로 차트의 표시와 다를 수 있어요.', params: [], sig:(c) => d.calc(c, k === 'EWS' ? { ...d.params, strict: 0 } : d.params, {})._sig } });
if(LC.indPick){ LC.indPick.PRESETS.push({ name:'내 지표 · 엘리엇 타점', desc:'4시간봉에서 켜세요. 장세에 맞는 타점만 떠요. 상승장에서는 알트가 BTC보다 뒤처졌으면 롱, 아니면 숏을 봐요.', builtin:true, inds:[{ key:'VOL' }, { key:'EWS' }] }, { name:'내 지표 · 매매 관리 + 시장 상황판', desc:'일봉에서 켜세요. ① 매매 관리와 ② 시장 상황판을 같이 봐요.', builtin:true, inds:[{ key:'VOL' }, { key:'TBREAK' }, { key:'MKTB', params:{ lines:0 } }] });
  const TG = LC.indPick.TAGS; TG['내 지표'] = [...(TG['내 지표'] || []), 'EWS', 'MKTB']; TG['엘리어트'] = [...(TG['엘리어트'] || []), 'EWS']; TG['엘리엇'] = ['EWS', 'EW', 'EFADE']; TG['타점'] = ['EWS', 'MKTB', 'TBREAK']; TG['하모닉'] = ['EWS']; TG['상황판'] = ['MKTB']; TG['세션'] = [...(TG['세션'] || []), 'MKTB']; TG['스윕'] = [...(TG['스윕'] || []), 'MKTB']; TG['레인지'] = ['MKTB']; TG['장세'] = ['MKTB', 'EWS'] }
LC.IND.ewFlip = flipOf; LC.IND.ewFlipTxt = flipTxt; LC.IND.ewToday = ewToday; LC.IND.ewWeek = ewWeek; LC.IND.ewOwn = ewOwn; LC.IND.ewCore = ewCore; LC.IND.ewLate = ewLate; LC.IND.ewPlan = ewPlan; LC.IND.ewGot = gotDay; LC.IND.ewTrades = ewTrades; LC.IND.regimePick = regimePick; LC.IND.pickCore = pickCore; LC.IND.ewHist = hist; LC.IND.span = span; LC.IND.before = before; LC.IND.againAt = againAt; LC.IND.redo = redo; LC.IND.histVer = sym => sym ? (HV.s[sym] || 0) + '/' + (HV.s.BTCUSDT || 0) + '/' + ALTS.reduce((a, s) => a + (HV.s[s] || 0), 0) : HV.n;
/* 스캐너가 코인을 많이 훑을 때: 다 계산한 코인의 일봉 · 4시간봉을 치워요 (같이 쓰는 BTC · 알트 12종과 지금 차트에 떠 있는 코인은 남겨요) */
LC.IND.histDrop = (market, sym) => { if(sym === 'BTCUSDT' || ALTS.includes(sym) || (LC.app && LC.app.views || []).some(v => v.sym === sym)) return; ['1d', '4h'].forEach(tf => { const k = market + '|' + sym + '|' + tf; if(HIST[k] && !HIST[k].busy && !(OLDB[k] && OLDB[k].busy)){ delete HIST[k]; delete OLDB[k] } }); if(LC.bars) LC.bars.drop(market, sym, ['1d', '4h']) };
/* 지표가 따로 받는 자료(알짜 타점의 5분봉)도 같이 기다리게 등록해요. pr은 실패해도 끝나기만 하는 약속이에요 */
const SIDE = new Set(); LC.IND.histSide = pr => { SIDE.add(pr); pr.then(() => SIDE.delete(pr)) };
LC.IND.histBusy = () => SIDE.size > 0 || Object.values(HIST).some(d => d && d.busy && d.pr) || Object.values(OLDB).some(d => d.busy); LC.IND.histPending = () => Promise.all([...SIDE, ...Object.values(HIST).filter(d => d && d.busy && d.pr).map(d => d.pr.catch(() => {})), ...Object.values(OLDB).map(d => d.busy)]); LC.IND.ewAbove = aboveMa; LC.IND.ewPrevDay = prevDay; LC.IND.EW = { MARK, TAG, REG, regOkOf, lowFn }; LC.IND.ewAlt = { rows: altRows, fn: altFn, ALTS };
})();
