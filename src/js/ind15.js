/* ══ 한 번에 하나만 드는 타점이 같이 쓰는 조각 ══ 알짜 타점(이 파일)과 VWT 타점(js/ind16.js)이 써요: 거래를 봉마다 따라가기(run) · 차트 앞의 봉 받기(back) · 거래를 선 · 라벨 · 알림 글로 바꾸기(book) */
(() => {
const GY = '#787b86', RD = '#ef5350', AQ = '#00bcd4', HOT = '#f2c94c', H1 = 3600, DAY = 86400;
const fin = x => x != null && isFinite(x), nf = (x, d) => { if(!fin(x)) return '-'; const s = String(+(+x).toFixed(d)); return s === '-0' ? '0' : s };
const sgn = (x, d) => { const t = nf(Math.abs(x), d); return (t === '0' ? '' : x > 0 ? '+' : '−') + t }, pct = (x, d = 1) => fin(x) ? sgn(x, d) + '%' : '-', fR = x => sgn(x, 2) + 'R';
/* ATR: 첫 n봉의 평균에서 시작하는 RMA (Pine의 ta.atr과 같아요). 첫 봉은 고가 − 저가 */
const atr = (c, n) => { let r = 0; return c.map((b, i) => { const q = i ? c[i - 1].close : b.low, tr = i ? Math.max(b.high - b.low, Math.abs(b.high - q), Math.abs(b.low - q)) : b.high - b.low; if(i < n){ r += tr; if(i < n - 1) return NaN; return r /= n } return r = (r * (n - 1) + tr) / n }) };

/* 봉마다 차례로: ① 앞 봉이 신호였으면 이 봉 시가에 진입 (갈아타는 신호면 들고 있던 것을 같은 시가에 먼저 정리) ② 손절, 익절, 그리고 마감된 봉이면 추세가 바뀌었는지와 기한 순서로 확인 ③ 마감된 봉이면 새 신호를 봐요 (비어 있거나 갈아탈 수 있을 때만).
   마지막 봉은 진행 중이라 ①과 손절 · 익절에 닿은 것만 봐요.
   S = { k 봉마다의 타점 번호(0 = 없음), a ATR(14), f5 타점에 딸린 값(없어도 돼요), out(i) 추세가 바뀌어 정리하는 봉인지(mode 4) }
   o = { of(k) 그 타점의 { d 방향, sk 손절 폭(ATR 배수), max 가장 오래 드는 봉 수, mode 3 나눠서 · 2 크게 · 1 짧게 · 4 추세가 바뀔 때까지 }, swap(든 것, 새것) 갈아타는지, fee 왕복 수수료 % }
   거래 { k, d, mode, max, i 들어간 봉, e, s 지금 손절, s0 처음 손절, rk, t1, t2, st 절반 익절했는지, at 그 봉, got 챙긴 R, rem 남은 몫, f5, out { i, xp, R, why } }. 소식 { a: in 진입 · tp 절반 익절 · end 종료, i, q } */
const run = (c, S, o) => { const done = [], evs = [], last = c.length - 1; let q = null, w = 0;
  const end = (i, xp, r, why) => { q.out = { i, xp, R: r - o.fee / 100 * q.e / q.rk, why }; done.push(q); evs.push({ a:'end', i, q }); q = null }, left = x => q.got + q.rem * q.d * (x - q.e) / q.rk;
  for(let i = 1; i <= last; i++){ const b = c[i], live = i === last;
    if(w){ if(q) end(i, b.open, left(b.open), 'sw'); const { d, sk, max, mode } = o.of(w), rk = sk * S.a[i - 1], e = b.open;
      q = { k: w, d, mode, max, i, e, s: e - d * rk, s0: e - d * rk, rk, t1: e + d * rk, t2: e + 2 * d * rk, st: 0, at: null, got: 0, rem: 1, f5: S.f5 ? S.f5[i - 1] : NaN }; evs.push({ a:'in', i, q }); w = 0 }
    if(q){ const up = q.d > 0, hit = x => up ? b.high >= x : b.low <= x;
      if(up ? b.low <= q.s : b.high >= q.s){ const x = up ? Math.min(q.s, b.open) : Math.max(q.s, b.open); end(i, x, left(x), q.st ? 'be' : 'sl') }
      else if(q.mode < 3){ const x = q.mode === 1 ? q.t1 : q.t2; if(hit(x)) end(i, x, q.mode, 'tp') }
      else if(q.mode === 3){ if(!q.st && hit(q.t1)){ q.st = 1; q.at = i; q.got = q.rem = .5; q.s = q.e; evs.push({ a:'tp', i, q }) } if(q.st && hit(q.t2)) end(i, q.t2, q.got + q.rem * 2, 'tp') }
      if(q && !live){ if(q.mode === 4 && S.out(i)) end(i, b.close, left(b.close), 'vw'); else if(i - q.i >= q.max) end(i, b.close, left(b.close), 'tm') } }
    const k = S.k[i]; if(k && !live && (!q || o.swap(q.k, k))) w = k }
  return { done, evs, pos: q } };
/* 차트 첫 봉 앞의 봉 want개 (현물은 한 번에 1,000개까지라 두 번에). st = ok · wait 받는 중 · bad 못 받음 */
const back = (v, tf, t0, want) => { let rows = []; while(rows.length < want){ const A = LC.IND.before(v.market, v.sym, tf, rows.length ? rows[0].time : t0, v, Math.min(v.market === 'futures' ? 1500 : 1000, want - rows.length)); if(A.wait || A.bad) return { rows, st: A.wait ? 'wait' : 'bad' }; rows = A.rows.concat(rows); if(A.none || !A.rows.length) break } return { rows, st: 'ok' } };

/* 가격 글(그 차트의 소수 자릿수로)과 수량: u = 손절 때 잃는 돈(USDT). 거래소 최소 주문보다 작으면 w에 알림 글 */
const pxOf = v => x => !fin(x) ? '-' : LC.fmtN ? LC.fmtN(x, v && v.prec != null ? v.prec : LC.autoPrec(x)) : String(x);
const amount = (u, x, p, sym, mk) => { const z = u / x.rk; return { u, z, t: `수량 약 ${nf(z, z >= 100 ? 0 : z >= 1 ? 2 : 5)}개`, w: LC.IND.UNI3_.qWarn(p, sym, mk, z, x.e) } };

/* 거래를 차트에 보일 모양과 글로.
   all 계산한 봉들 · off 그 가운데 차트 첫 봉의 번호 · X run의 결과 · tf, sec 시간봉 · px 가격 글 · fee · qty(거래) 수량 { u 손절 때 잃는 돈, z 개수, t, w } · head 알림 앞의 이름 · al 알림을 보낼지, mv 절반 익절도 보낼지
   look(k) 타점의 { nm 종류(지난 성적 · 스캐너용), full 이름, tag 진입 라벨, mk 결과 라벨 앞의 기호, col, a, sz } · why(거래) 라벨 설명의 까닭 · past(거래) 원본에 적힌 성적 · flip 추세가 바뀔 때까지 드는 방식의 글 { goal, tp, out }과 정리하는 선 cl
   돌려주는 것: lines · texts · sig 신호 봉 / todo 지금 할 일(없으면 null) · pos 포지션 줄 · rec 기록 글 / ev, evo 알림 · evs 지금 봉(now)과 방금 마감된 봉에 생긴 일을 글(msg)까지 (스캐너가 써요) / trades 끝난 거래 · hist, open (모양은 js/ind10.js의 histOf · openOf) */
const OUT = { sl:'손절', be:'남은 절반을 진입가에서 정리', tp:'익절', sw:'더 강한 타점으로 갈아탐' };
const book = ({ all, off, X, tf, sec, px, fee, qty, look, why, past, flip, head, al, mv }) => {
  const q = X.pos, last = all.length - 1, T = i => all[i].time, t0 = T(off), lines = [], texts = [], sig = new Array(all.length - off).fill(0), life = x => { const h = x.max * sec / H1; return h < 72 ? h + '시간' : h / 24 + '일' };
  const outT = x => x.out.why === 'tm' ? life(x) + '이 지남' : x.out.why === 'vw' ? flip.out : OUT[x.out.why], at = (p, x, r) => `${px(p)} (${pct((p / x.e - 1) * 100, 2)}${r ? `, +${r}R` : ''})`, one = x => x.mode === 1 ? x.t1 : x.t2;
  const tag = (i, below, text, bgc, bga, sz, tip, col = '#ffffff') => { if(i >= off) texts.push({ time: T(i), price: below ? all[i].low : all[i].high, up: !below, text, col, bgc, bga, sz, tip }) }, seg = (a, b, y, col, w) => { const t1 = Math.max(T(a), t0), t2 = b > a ? T(b) : T(a) + sec; if(t2 > t1) lines.push({ t1, t2, p: y, col, w }) };
  const goal = x => x.mode === 4 ? flip.goal : x.mode === 3 ? `익절1 ${at(x.t1, x, 1)} 절반 정리하고 남은 절반의 손절을 진입가로\n익절2 ${at(x.t2, x, 2)} 나머지 정리` : `익절 ${at(one(x), x, x.mode)} 한 번에 전부`;
  for(const x of q ? [...X.done, q] : X.done){ const z = x.out ? x.out.i : last; if(z < off) continue; const Q = qty(x), L = look(x.k), m = x.at == null ? z : x.at, long = x.d > 0;
    seg(x.i, z, x.e, GY, 1); seg(x.i, m, x.s0, RD, 2); if(x.mode < 4) seg(x.i, m, x.mode === 2 ? x.t2 : x.t1, AQ, 2); if(x.at != null && z > m){ seg(m, z, x.e, RD, 2); seg(m, z, x.t2, AQ, 2) }
    if(x.i - 1 >= off) sig[x.i - 1 - off] = x.d;
    tag(x.i, long, L.tag, L.col, L.a, L.sz, `${L.full}\n${why(x)}\n\n진입 ${px(x.e)}\n손절 ${at(x.s0, x)}\n${goal(x)}\n기한 ${life(x)}(${x.max}봉). 그 안에 안 끝나면 그때 종가에 정리\n${Q.t} (${nf(Q.z * x.e, 0)} USDT어치), 손절 때 −${nf(Q.u, 2)} USDT${Q.w}\n\n${past(x)}\n같은 시각 다른 코인의 타점과 함께 틀릴 수 있으니 수량을 늘리지 마세요`);
    if(x.at != null) tag(x.at, !long, '익절 50%', AQ, .8, 9, `${L.full} 1차 익절가 ${px(x.t1)}에 닿음\n절반을 정리하고 남은 절반의 손절을 진입가 ${px(x.e)}로 옮겨요. 나머지는 ${px(x.t2)}에서 정리`, '#000000');
    if(x.out) tag(z, !long, `${L.mk} ${fR(x.out.R)}`, x.out.R >= 0 ? '#00897b' : '#e53935', x.out.why === 'sw' ? .75 : .95, 10, `${L.full} 종료 (${outT(x)})\n진입 ${px(x.e)} · 정리 ${px(x.out.xp)} · 보유 ${z - x.i}봉\n${fR(x.out.R)} = ${x.out.R >= 0 ? '+' : '−'}${nf(Math.abs(Q.u * x.out.R), 2)} USDT (수수료 포함)`) }

  /* 지금 할 일: 방금 열린 봉에서 들어갈 것, 방금 마감된 봉에서 시장가로 정리할 것, 들고 있는 것 */
  const now = q && q.i === last, hand = e => e.q.out.why === 'tm' || e.q.out.why === 'vw', cut = X.evs.find(e => e.a === 'end' && e.i === last - 1 && hand(e)), sw = now && X.evs.find(e => e.a === 'end' && e.i === last && e.q.out.why === 'sw'), Q = q && qty(q);
  const todo = now ? `${sw ? `들고 있는 ${look(sw.q.k).mk}를 정리하고 갈아타기: ` : '지금 시장가로 진입: '}${look(q.k).full} · ${Q.t}${Q.w} · 손절 ${px(q.s)}` : cut ? `${look(cut.q.k).full} · 지금 시장가로 남은 물량 정리 (${outT(cut.q)}), 걸어 둔 주문은 취소` : q ? `보유 중: ${look(q.k).full} (손절 · 익절 주문 확인)` : null;
  const lb = q ? Math.max(0, q.max - (last - q.i)) * sec : 0, pos = q ? `진입 ${px(q.e)} · 손절 ${px(q.s)}${q.st ? ' (진입가로 옮김)' : ''} · 익절 ${q.mode === 4 ? flip.tp : q.mode === 3 ? (q.st ? px(q.t2) : `${px(q.t1)} (절반), ${px(q.t2)}`) : px(one(q))} · 지금 ${fR(q.got + q.rem * q.d * (all[last].close - q.e) / q.rk)} · 기한까지 ${lb >= 3 * DAY ? nf(lb / DAY, 0) + '일' : lb >= H1 ? nf(lb / H1, 0) + '시간' : lb / 60 + '분'}` : null;
  const rec = L => `${L.length}번${L.length ? ` (이김 ${L.filter(x => x.out.R > 0).length}) ${fR(L.reduce((s, x) => s + x.out.R, 0))}` : ''}`;

  /* 알림: 진입과 손절 · 익절에 닿은 것은 바로(evo), 종가에 정리하는 것은 그 봉이 마감되면(ev). 바로 알린 것은 마감 때 다시 보내지 않아요 */
  const say = ({ a, q: x }) => { const h = look(x.k).full; if(a === 'in'){ const W = qty(x); return `${h} 진입 · ${px(x.e)} · 손절 ${px(x.s0)} · ${x.mode === 4 ? '익절은 ' + flip.tp : x.mode === 3 ? `익절1 ${px(x.t1)} (절반) · 익절2 ${px(x.t2)}` : `익절 ${px(one(x))}`} · ${W.t}${W.w} · ${life(x)} 안에 안 끝나면 정리` }
    return a === 'tp' ? `${h} 절반 익절 · ${px(x.t1)}에서 절반 정리 · 남은 절반의 손절을 ${px(x.e)} (진입가)로 · 나머지 익절 ${px(x.t2)}` : `${h} 종료 · ${px(x.out.xp)}에서 정리 (${outT(x)}${x.out.why === 'tm' || x.out.why === 'vw' ? '. 남은 물량을 시장가로 정리하고 걸어 둔 주문을 취소하세요' : ''}) · ${fR(x.out.R)}` };
  const evs = X.evs.filter(e => e.i >= last - 1).map(e => ({ ...e, now: e.i === last, id: `${e.a}|${T(e.q.i)}`, up: e.a === 'end' ? e.q.out.R >= 0 : e.q.d > 0, msg: say(e) })), note = now => al ? evs.filter(e => e.now === now && (e.a !== 'tp' || mv)).map(({ id, up, msg }) => ({ id, up, msg })) : [], eN = note(false), eO = note(true), D = X.done.filter(x => x.i > off);
  return { lines, texts, sig, todo, hot: !!(now || cut), pos, rec, evs, qty: q ? Q : null,
    ev: eN.length ? { t: T(last - 1), up: eN[eN.length - 1].up, msg: head + eN.map(e => e.msg).join(' / '), head, ev: eN } : null, evo: eO.length ? { t: T(last), head, ev: eO } : null,
    trades: D.map(x => ({ nm: x.k, d: x.d, e: x.e, rk: x.rk, R: x.out.R, t0: T(x.i - 1), at: T(x.i), t: T(x.out.i), why: x.out.why, half: x.st })),
    /* te = 갈아탄 거래는 그 봉이 열릴 때 끝나요 */
    hist: () => D.map(x => ({ t0: T(x.i - 1), t: T(x.out.i), ...(x.out.why === 'sw' ? { te: T(x.out.i), sw: 1 } : {}), tf, d: x.d, e: x.e, rk: x.rk, g: x.out.R + fee / 100 * x.e / x.rk, nm: look(x.k).nm, k: x.k })),
    open: () => q && q.i > off ? [{ t0: T(q.i - 1), tf, d: q.d, e: q.e, rk: q.rk, sl: q.s, tp: q.mode === 4 ? null : q.mode === 3 && !q.st ? q.t1 : one(q), f: q.mode === 3 ? .5 : 1, ns: q.mode === 3 && !q.st ? q.e : null, st: q.st, rem: q.rem, got: q.got, end: T(q.i) + (q.max + 1) * sec, ...(q.mode === 4 ? { cl: flip.cl } : {}), nm: look(q.k).nm, k: q.k }] : [] } };
LC.IND.ONE_ = { SH: { kind:'shapes', key:'_sh', color:'#089981', color2:'#f23645', name:'롱 색 / 숏 색' }, C: { GY, WH:'#e9ecf2', GR:'#26a69a', RD, AQ, OR:'#ff9800', HOT }, nf, pct, fR, atr, run, back, pxOf, amount, book };
})();

/* 내 지표: 통합 알짜 타점 v1 (ALZ). 업로드된 파인 스크립트 "통합 알짜 타점 v1 (15분봉 차트용)"을 규칙 그대로 옮긴 것. 15분봉 차트에서만 계산하고, 두 타점 모두 롱이에요.
     ★ 급락 반등 A~D급   BTC가 급락한 구간에서 깊이 빠진 코인의 15분봉이 양봉으로 돌아서며 앞 봉 고가 위로 마감
     ◆ BTC 급등 따라 사기   15분봉 안의 5분봉 하나에서 BTC가 1.2% 넘게 급등했는데, 이 코인은 같은 5분 동안 그 절반도 못 오름
   신호 봉이 마감되면 다음 봉 시가에 들어가고 한 번에 하나만 들어요. ◆를 들고 있는데 ★가 나오면 그 시가에 갈아타요.
   계산은 세 조각이에요 (시험이 원본을 따로 옮겨 적은 tests/alzref.js와 견줘요):
     btcOf    BTC 15분봉마다: 24시간 수익률 · 4시간 RSI · 강한 급락 구간이 이어진 시간
     signals  이 코인의 봉마다: 어느 타점이 나왔는지
     run      그 신호로 진입 · 절반 익절 · 종료를 차례로 (위의 ONE_.run)
   원본과 다른 점: ① 차트 첫 봉 앞의 15분봉 1,500개를 미리 받아 같이 계산해서, 준비 구간 때문에 차트 왼쪽이 비지 않아요
     ② ◆에 필요한 이 코인의 5분봉은 BTC가 급등한 15분봉에서만 받아요 (다른 봉은 볼 필요가 없어요)
     ③ 상황판의 시장 · 이 코인 줄은 마감된 봉 기준이에요 (타점도 마감된 봉에서만 나와요) ④ 수량이 거래소 최소 주문보다 작으면 알려 줘요 */
(() => {
const { DEFS, rsiCalc } = LC.IND, ONE = LC.IND.ONE_, { SH, nf, pct, fR } = ONE, { GY, WH, GR, RD, AQ, OR, HOT } = ONE.C;
const BAR = 900, H4 = 14400, DAY = 86400, WARM = 700, PRE = 1500, BL = '#2962ff', LB2 = '#5b8cff';   /* WARM = 계산을 준비하는 봉 수 (이 앞에서는 타점을 내지 않아요), PRE = 차트 첫 봉 앞에 더 받는 봉 수 */
/* 타점 번호: 1~4 = ★ 급락 반등 A~D급, 5 = ◆ BTC 급등 따라 사기. 손절 폭(ATR 배수)과 가장 오래 들고 있는 봉 수도 둘이 달라요 */
const NM = ['', '급락 반등 A급', '급락 반등 B급', '급락 반등 C급', '급락 반등 D급', 'BTC 급등 따라 사기'], mark = k => k < 5 ? '★' : '◆', nameOf = k => `${mark(k)} ${NM[k]} 롱`, tagOf = k => k < 5 ? `★ 급락 반등 ${' ABCD'[k]}` : '◆ 따라 사기';
const stopK = k => k < 5 ? 2 : 4, maxBars = k => k < 5 ? 96 : 192, look = k => ({ nm: NM[k], full: nameOf(k), tag: tagOf(k), mk: mark(k), col: k < 5 ? GR : BL, a: k === 1 ? 1 : .85, sz: k === 1 ? 13 : 11 });

/* 4시간봉 RSI(14)를 15분봉 종가로: 4시간의 마지막 15분봉이 마감될 때 그 종가를 넣어요. 그 봉이 없으면 다음 4시간의 첫 봉에서 넣어요 */
const rsi4 = c => { let pc = null, up = 0, dn = 0, n = 0, r = NaN, done = null;
  const put = x => { if(pc != null){ const u = Math.max(x - pc, 0), d = Math.max(pc - x, 0); n++;
      if(n > 14){ up = (up * 13 + u) / 14; dn = (dn * 13 + d) / 14 } else { up += u; dn += d; if(n === 14){ up /= 14; dn /= 14 } }
      if(n >= 14) r = dn === 0 ? 100 : 100 - 100 / (1 + up / dn) } pc = x };
  return c.map((b, i) => { const k = Math.floor(b.time / H4), p = i ? Math.floor(c[i - 1].time / H4) : k; if(p !== k && done !== p) put(c[i - 1].close); if((b.time + BAR) % H4 === 0){ put(b.close); done = k } return r }) };
/* BTC 15분봉 시각 → { ret 24시간 수익률(%), r4 4시간 RSI, age 강한 급락 구간이 시작된 뒤 지난 시간. 하루 넘게 끊기면 새 구간으로 세요 } */
const btcOf = B => { const M = new Map(), R = rsi4(B); let st = 0, lt = null; B.forEach((b, i) => { const ret = i < 96 ? NaN : (b.close / B[i - 96].close - 1) * 100, on = ret <= -7 || R[i] <= 25; if(on){ if(lt == null || b.time - lt > DAY) st = b.time; lt = b.time } M.set(b.time, { ret, r4: R[i], age: on ? (b.time - st) / 3600 : NaN }) }); return M };
/* 5분봉 → 15분봉 시각마다 그 안의 5분봉 수익률(%)들. 셋이 다 있는 15분봉만 판정에 써요 */
const by15 = F => { const M = new Map(); for(let j = 1; j < F.length; j++){ const t = F[j].time - F[j].time % BAR, r = (F[j].close / F[j - 1].close - 1) * 100, a = M.get(t); a ? a.push(r) : M.set(t, [r]) } return M };
const full = a => !!a && a.length === 3 && a.every(isFinite);
/* 시장이 급락 구간인지: 2 강한 급락(A · B급의 조건), 1 급락(C · D급은 여기에 조건이 더 붙어요), 0 아님. m = 그 봉의 BTC 값(btcOf) */
const gateOf = m => m.ret <= -7 || m.r4 <= 25 ? 2 : m.ret <= -5 || m.r4 <= 30 ? 1 : 0;
/* ◆ 조건을 채운 5분봉들 가운데 가장 큰 BTC 5분봉 수익률 (없으면 NaN). a = BTC, b = 이 코인 */
const lagged = (a, b) => { let f = NaN; if(full(a) && full(b)) a.forEach((x, j) => { if(x > 0 && b[j] < .5 * x && !(f >= x)) f = x }); return f };

/* 봉마다의 타점. at(i) = 그 봉의 BTC 값(btcOf), lag(i) = 그 봉의 ◆ 값(lagged), o = { grade 받을 등급(1 = A만 … 4 = 전부), useF, fx 기준 % }
   k 타점 번호(0 = 없음) · f5 ◆ 값 · a ATR · z 봉마다의 상태 { g 급락 구간(2 강함, 1), can 이 코인이 채운 등급 조건(2 A · B, 3 C, 4 D), r1 24시간 · r7 7일 수익률, r4 4시간 RSI, r15 } */
const signals = (c, at, lag, o) => { const n = c.length, a = ONE.atr(c, 14), R = rsiCalc(c.map(b => b.close), 14).map(x => x == null ? NaN : x), R4 = rsi4(c), k = new Uint8Array(n), f5 = new Array(n).fill(NaN), z = new Array(n), ret = (i, m) => i < m ? NaN : (c[i].close / c[i - m].close - 1) * 100;
  for(let i = 0; i < n; i++){ const b = c[i], m = at(i) || { ret: NaN, r4: NaN, age: NaN }, r1 = ret(i, 96), r7 = ret(i, 672), deep = R4[i] <= 30;
    const gt = gateOf(m), ab = gt === 2 && deep && r7 <= -30, cc = gt > 0 && deep && r7 <= -20, dd = m.ret <= -5 && m.r4 <= 30 && r1 <= -10; z[i] = { g: gt, can: ab ? 2 : cc ? 3 : dd ? 4 : 0, r1, r7, r4: R4[i], r15: R[i] };
    if(i < WARM || !isFinite(a[i])) continue; const p = c[i - 1], turn = b.close > b.open && b.close > p.high, r = R[i - 1];
    const g = !turn ? 0 : ab && r <= 30 ? (b.close - b.open >= a[i] && m.age >= 2 ? 1 : 2) : cc && r <= 30 ? 3 : dd && r <= 35 ? 4 : 0; if(g && g <= o.grade){ k[i] = g; continue }
    if(o.useF && b.volume > 0 && p.volume > 0 && a[i] / b.close >= .0005){ const f = lag(i); if(f >= o.fx){ k[i] = 5; f5[i] = f } } }
  return { k, f5, a, z } };

/* 그 신호로 진입 · 절반 익절 · 종료를 차례로. A급은 늘 +2R에 한 번에 정리하고, ◆를 들고 있는데 ★가 나오면 갈아타요. o = { exit 3 나눠서 · 2 크게 · 1 짧게, fee 왕복 수수료 % } */
const run = (c, S, o) => ONE.run(c, S, { of: k => ({ d: 1, sk: stopK(k), max: maxBars(k), mode: k === 1 ? 2 : o.exit }), swap: (old, k) => old === 5 && k < 5, fee: o.fee });

/* ── 자료 ── */
/* BTC가 급등한 15분봉들(L = 시각)에서 이 코인의 5분봉 수익률. 가까운 것끼리 묶어 작게 받고, 마감된 봉이라 한 번만 받아요. n = 받을 때마다 커지는 번호 */
const FIVE = new Map(), NO5 = { M: new Map(), wait: false, bad: true, n: 0 };
const coin5 = (v, L) => { const ep = LC.EP[v.market]; if(!ep || !ep.rest) return NO5; const key = v.market + '|' + v.sym, d = FIVE.get(key) || { M: new Map(), wait: false, bad: false, again: 0, n: 0, vs: new Set() }; FIVE.delete(key); FIVE.set(key, d); while(FIVE.size > 120) FIVE.delete(FIVE.keys().next().value);   /* 스캐너가 코인 50개를 한꺼번에 봐요 */
  const miss = L.filter(t => !d.M.has(t)); if(!miss.length){ d.bad = false; return d } d.vs.add(v); if(d.wait || Date.now() < d.again) return d;
  const G = []; miss.forEach(t => { const g = G[G.length - 1]; g && t - g[0] < 7 * 3600 ? g.push(t) : G.push([t]) }); d.wait = true; d.bad = false;
  LC.IND.histSide(Promise.all(G.map(g => { const to = g[g.length - 1] + BAR; return LC.getJSON(`${ep.rest}/klines?symbol=${v.sym}&interval=5m&limit=${(to - g[0]) / 300 + 1}&endTime=${to * 1000 - 1}`).then(r => { const T = by15(r.map(x => ({ time: x[0] / 1000, close: +x[4] }))); g.forEach(t => d.M.set(t, T.get(t) || null)) }) }))
    .catch(e => { d.bad = true; d.again = LC.IND.againAt(e, ep) }).then(() => { const W = d.vs; d.vs = new Set(); d.wait = false; d.n++; LC.IND.redo(W) })); return d };

/* ── 글 ── */
const WHY = ['', 'BTC의 강한 급락 구간(24시간 −7% 이하 또는 4시간 RSI 25 이하)이 2시간 넘게 이어진 뒤, 이 코인이 4시간 RSI 30 이하 · 7일 −30% 이하에서 몸통이 ATR 이상인 양봉으로 돌아섬', 'BTC의 강한 급락 구간(24시간 −7% 이하 또는 4시간 RSI 25 이하)에, 이 코인이 4시간 RSI 30 이하 · 7일 −30% 이하에서 양봉으로 돌아섬',
  'BTC 급락 구간(24시간 −5% 이하 또는 4시간 RSI 30 이하)에, 이 코인이 4시간 RSI 30 이하 · 7일 −20% 이하에서 양봉으로 돌아섬', 'BTC 급락 구간(24시간 −5% 이하이면서 4시간 RSI 30 이하)에, 이 코인이 24시간 −10% 넘게 빠진 뒤 양봉으로 돌아섬'];
/* 원본에 적힌 타점마다의 성적 (2020~2026년, 왕복 0.11%를 뺀 값. 지표를 만들 때 쓴 34개 코인 / 안 쓴 57개 코인) */
const HIST = ['', '+2R에 한 번에: 117건 승률 72% 평균 +0.97R / 199건 80% +1.21R', '나눠서 51% +0.10R / 53% +0.15R · 크게 43% +0.22R / 48% +0.33R · 짧게 51% +0.01R / 53% +0.04R', '나눠서 60% +0.22R / 58% +0.17R · 크게 50% +0.37R / 47% +0.28R · 짧게 60% +0.16R / 58% +0.13R', '나눠서 59% +0.16R / 60% +0.17R · 크게 47% +0.22R / 49% +0.27R · 짧게 59% +0.14R / 60% +0.15R. 주요 코인에서 2022년과 2026년은 손해',
  '나눠서 61% +0.20R / 60% +0.20R · 크게 50% +0.27R / 49% +0.30R · 짧게 61% +0.17R / 61% +0.18R. 만들 때 안 쓴 2026년 12월 1~20일은 49건 37% −0.37R'], HIST10 = '기준 1.0%로: 나눠서 57% +0.13R / 57% +0.13R · 크게 46% +0.19R / 45% +0.20R · 짧게 57% +0.10R / 58% +0.12R. 이 가운데 BTC가 +1.0~1.2%인 타점은 본전 근처';

function core(c, p, v){
  const n = c.length, on = k => +p[k] !== 0, only = (t, wait) => ({ x: [], _sh:{ panel:[['알짜 타점', t, GY]] }, _st:{ wait: !!wait } }), px = ONE.pxOf(v);
  const mk = v && v.market === 'spot' ? 'spot' : 'futures', sym = (v && v.sym) || '', self = mk === 'futures' && sym === 'BTCUSDT', net = !!(v && v.sym && LC.IND.span), o = { grade: +p.grade, useF: on('useF'), fx: +p.fx, exit: +p.exit, fee: +p.fee };
  const A = v && v.updateInds && v.candles && (v.market === 'spot' || v.market === 'futures') ? ONE.back(v, '15m', c[0].time, PRE) : { rows: [], st: 'ok' }, all = A.rows.length ? A.rows.concat(c) : c, off = all.length - n, last = all.length - 1, T = all.map(b => b.time), tL = T[last], w0 = Math.min(WARM, last); let miss = A.st === 'wait';
  /* BTC 15분봉과 5분봉. 봉이 바뀌면 방금 마감된 값까지 새로 받고, 마감되기 전에 받아 둔 봉은 판정에 쓰지 않아요 */
  const btc = (tf, from) => { const S = LC.IND.span, r = net ? S('futures', 'BTCUSDT', tf, v, 1500, from, tL) : []; if(!r || (r.length && S.miss('futures', 'BTCUSDT', tf, from, v) && !S.fail('futures', 'BTCUSDT', tf, v))) miss = true; return r }, endOf = r => r.length ? r[r.length - 1].time : 0;
  const B = self ? all : btc('15m', T[0]); if(!B) return only('BTC 15분봉을 받는 중…', true); if(!B.length) return only('BTC 15분봉을 못 받았어요. 잠시 뒤 다시 받아요', true);
  const M = btcOf(B), endB = endOf(B), at = i => self || T[i] < endB ? M.get(T[i]) : null;
  const F = o.useF && !self ? btc('5m', T[w0]) || [] : [], M5 = by15(F), end5 = endOf(F), a5 = i => { const a = T[i] + BAR <= end5 ? M5.get(T[i]) : null; return full(a) ? a : null }, hot = a => !!a && Math.max(...a) >= o.fx;
  const need = []; for(let i = w0; F.length && i < last; i++) if(hot(a5(i))) need.push(T[i]); const C5 = need.length ? coin5(v, need) : null; if(C5 && C5.wait) miss = true;
  if(miss && !(v && v.updateInds)) return only('자료를 받는 중…', true);   /* 스캐너는 다 받은 뒤에 다시 계산해요. 차트는 받은 만큼 먼저 보여 줘요 */
  const S = signals(all, at, i => { const a = a5(i); return hot(a) ? lagged(a, C5.M.get(T[i])) : NaN }, o), X = run(all, S, o), q = X.pos;

  /* ── 선과 라벨 ── */
  const boxes = [], qty = x => ONE.amount(+p.equity * (x.k === 1 ? +p.riskA : +p.riskN) / 100, x, p, sym, mk);
  const K = ONE.book({ all, off, X, tf:'15m', sec: BAR, px, fee: o.fee, qty, look, head:'알짜 타점 · ', al: on('useAl') && !miss, mv: on('alMove'),
    why: x => x.k < 5 ? WHY[x.k] : `15분봉 안의 5분봉 하나에서 BTC가 ${pct(x.f5, 2)} 급등했는데 이 코인은 같은 5분 동안 그 절반도 못 오름. 뒤늦게 따라 오르는 것을 노려요`,
    past: x => `원본 백테스트 (2020~2026년, 수수료 뒤, 만들 때 쓴 34개 / 안 쓴 57개 코인)\n${x.k === 5 && o.fx < 1.1 ? HIST10 : HIST[x.k]}` });
  /* 급락 구간 배경: 진한 주황 = 강한 급락, 옅은 주황 = 급락. ★는 이때만 나와요 */
  if(on('bg')) for(let i = off; i <= last; ){ const g = S.z[i].g; let j = i + 1; while(j <= last && S.z[j].g === g) j++; if(g) boxes.push({ t1: T[i], t2: j <= last ? T[j] : tL + BAR, full: true, col: OR, a: g === 2 ? .15 : .07 }); i = j }

  /* ── 상황판 ── */
  const panel = [], z = S.z[last - 1], m = at(last - 1), ready = last > WARM, col = k => k < 5 ? GR : LB2, g = m ? z.g : 0;
  panel.push(['지금 할 일', K.todo || (!ready ? '15분봉이 700개(약 7일)보다 적어 준비 중' : !m ? 'BTC 자료를 기다리는 중' : g ? '급락 구간: ★ 양봉 반전을 기다림' : '타점 대기 (라벨이 뜨면 바로 시장가로 진입)'), K.hot ? HOT : q ? col(q.k) : g ? OR : WH]);
  const b5 = F.length ? a5(last - 1) : null; panel.push(['시장 (BTC)', !m ? '받는 중…' : `24시간 ${pct(m.ret)} · 4시간 RSI ${nf(m.r4, 0)}${b5 ? ` · 방금 마감된 봉의 5분봉 최대 ${pct(Math.max(...b5), 2)} (◆ 기준 +${nf(o.fx, 1)}%)` : ''}${g ? ` → ${g === 2 ? '강한 급락' : '급락'} 구간` : ''}`, g ? OR : hot(b5) ? LB2 : GY]);
  panel.push(['이 코인', `24시간 ${pct(z.r1)} · 7일 ${pct(z.r7)} · 4시간 RSI ${nf(z.r4, 0)} · 15분 RSI ${nf(z.r15, 0)}${m && z.can ? ` → ★ ${['', '', 'A · B급', 'C급', 'D급'][z.can]} 조건 충족` : ''}`, m && z.can ? OR : GY]);
  if(q) panel.push(['포지션', K.pos, col(q.k)]);
  if(on('showTbl')){ panel.push(['과거 성적', `주요 코인 7년: ★ 승률 59% 평균 +0.22R · ◆ ${o.fx < 1.1 ? '57% +0.14R' : '61% +0.22R'} (수수료 뒤). 요즘은 코인 하나에 한 해 ★ 9번 · ◆ ${o.fx < 1.1 ? 5 : 3}번쯤`, GY]);
    const D = X.done.filter(x => x.i >= off), rec = (nm, L) => `${nm} ${K.rec(L)}`, r0 = Math.max(off, w0), days = i => nf((tL - T[i]) / DAY, 0); let i5 = r0; while(F.length && i5 < last && !full(M5.get(T[i5]))) i5++;
    panel.push([`이 차트 기록`, `최근 ${days(r0)}일: ${D.length ? rec('★', D.filter(x => x.k < 5)) + ' · ' + rec('◆', D.filter(x => x.k === 5)) : '끝난 타점 없음'}${!o.useF || self ? '' : !F.length || i5 >= last ? ' (5분봉 자료가 없어 ◆는 판정하지 못했어요)' : T[i5] - T[r0] > DAY ? ` (◆는 5분봉 자료가 있는 최근 ${days(i5)}일만)` : ''}`, !D.length ? GY : D.reduce((s, x) => s + x.out.R, 0) >= 0 ? GR : RD]) }
  if(A.st !== 'ok') panel.push(['과거 봉', A.st === 'bad' ? '앞 봉을 못 받아서 왼쪽 앞부분에는 타점이 없어요 (1분 뒤 다시 받아요)' : '받는 중이라 왼쪽 앞부분 타점은 곧 보여요', GY]); if(C5 && C5.bad) panel.push(['5분봉', '이 코인의 5분봉을 못 받아서 ◆가 빠졌을 수 있어요 (잠시 뒤 다시 받아요)', GY]);

  return { x: [], _sh:{ panel, lines: K.lines, texts: K.texts, boxes }, _sig: K.sig, _trades: K.trades, _hist: K.hist, _open: K.open, _ev: K.ev, _evo: K.evo, _evs: K.evs, _st:{ wait: miss, k: S.k[last - 1], g, pos: q, qty: K.qty, z, m, bars: last } } }

function alz(c, p, st, v){
  const n = c.length, only = t => ({ x: [], _sh:{ panel:[['알짜 타점', t, GY]] }, _st: {} }); if(v && v.tf ? v.tf !== '15m' : n > 1 && c[1].time - c[0].time !== BAR) return only('15분봉 차트에서만 계산해요. 차트를 15분봉으로 바꿔 주세요'); if(n < 30) return only('봉이 모자라요');
  if(!v || !v.updateInds) return core(c, p, v);
  const d = FIVE.get(v.market + '|' + v.sym); return LC.IND.keep(v, ['ALZ', v.market, v.sym, n, c[0].time, c[n - 1].time, LC.IND.histVer(v.sym), d ? d.n : 0, JSON.stringify(p)].join('|'), () => core(c, p, v)) }
LC.IND.ALZ_ = { WARM, btcOf, by15, full, gateOf, lagged, signals, run, look };   /* 시험과 스캐너(js/alzscan.js)가 써요 */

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
