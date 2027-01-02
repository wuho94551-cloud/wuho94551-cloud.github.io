/* 내 지표: 급등 뒤 반등 숏 v1 (PBS). 업로드된 파인 스크립트 "급등 뒤 반등 숏 v1"을 규칙 그대로 옮긴 것. 1시간봉 차트 전용이에요.
     급등   72시간 안 저점에서 종가 +30%, 24시간 거래대금이 평소의 5배면 지켜보기 시작
     크기   시작 저점에서 꼭대기까지 +150% 이상일 때만 신호로 쳐요
     꺾임   꼭대기 봉부터 쌓은 VWAP 아래에서 24봉 이어서 마감
     반등   고가가 그 선에 닿았다가 선 아래 음봉으로 마감하면 다음 봉 시가에 숏. 급등 하나에 첫 번째 한 번만 (크기가 모자랄 때 지나갔어도 그 급등은 끝이에요)
   계산은 두 조각이에요 (시험이 원본을 따로 옮겨 적은 tests/pbsref.js와 견줘요):
     dayOf  날마다: 평소 거래대금과 상장 뒤 지난 날 수. 어제까지 마감된 일봉만 봐요
     sim    봉마다 차례로: 급등 따라가기 → 진입 → 손절 · 익절 · 기한
   원본과 다른 점: ① 차트 첫 봉 앞의 1시간봉 1,000개를 미리 받아 이어서 계산해요. 그래서 왼쪽 끝에서 급등이 이미 진행 중이어도 신호가 맞아요
     ② 기록에 평균 R(손절까지의 거리를 1로 본 이익, 수수료 뺌)도 적어요 */
(() => {
const { DEFS } = LC.IND, ONE = LC.IND.ONE_, { SH, nf, pct, fR } = ONE, { GY, WH, GR, RD, AQ, OR, HOT } = ONE.C;
const H1 = 3600, DAY = 86400, NA = NaN, PRE = 1000, AMB = '#ffb300', fin = x => x != null && isFinite(x);
/* 원본이 정해 둔 값 */
const LOW = 72, UP = .3, VX = 5, GAP = 3, LIFE = 336, CUT = .95, SLN = 12, BUF = .25, SMAX = .5, HOLD = 168, WARM = 80;
const MAJOR = 'BTC,ETH,SOL,XRP,DOGE,ADA,AVAX,LINK,BNB,LTC,SUI,NEAR,AAVE,UNI,TRX,BCH,ZEC,ENA,HYPE,INJ';
const usdOf = b => (b.volume || 0) * (b.high + b.low + b.close) / 3;

/* ── 날마다 ── D = 일봉. 돌려주는 함수(t)는 그 시각에 쓰는 값: med 평소 거래대금(사흘 전까지 30일의 가운데 값) · n 그날 앞에 마감된 일봉 수 */
const dayOf = D => { const q = D.map(usdOf), ix = new Map(D.map((b, i) => [Math.floor(b.time / DAY), i])), memo = new Map();
  return t => { const d = Math.floor(t / DAY); let x = memo.get(d); if(x) return x; let k = ix.get(d); if(k == null){ k = ix.get(d - 1); k = k == null ? null : k + 1 }   /* 오늘 일봉은 아직 안 왔을 수 있어요 */
    const w = k != null && k >= 32 ? q.slice(k - 32, k - 2).sort((a, b) => a - b) : null; x = { med: w ? (w[14] + w[15]) / 2 : NA, n: k || 0 }; memo.set(d, x); return x } };

/* ── 봉마다 차례로 ── A = 1시간봉 (마지막은 진행 중인 봉), day = dayOf(…), o = 설정.
   급등 g = { L0 시작 저점, P 꼭대기, pk 꼭대기 봉, ap · av VWAP의 합, vw, below 선 아래로 이어서 마감한 봉 수, used 신호가 지나갔는지 }
   포지션 q = { i 들어간 봉, e, s0 처음 손절, s 지금 손절, rk, t1, t2, up 급등 크기, took 절반 익절했는지, at 그 봉, out { i, xp, R, ev, win } }
     ev 1 손절 · 2 본전 · 3 익절 · 4 기한 · 5 새 신호로 바뀜(원본처럼 끝난 거래로 세지 않아요) */
function sim(A, day, o){
  const n = A.length, at = ONE.atr(A, 14), usd = A.map(usdOf), vwap = new Array(n).fill(NA), done = [], evs = [], miss = []; let g = null, sg = null, q = null, q24 = 0;
  const end = (i, ev, xp) => { const r = x => (q.e - x) / q.rk; q.out = { i, xp, ev, win: ev === 3 || q.took || (ev === 4 && xp < q.e), R: (q.took ? .5 * r(q.t1) + .5 * r(xp) : r(xp)) - o.fee / 100 * q.e / q.rk }; done.push(q); evs.push({ a:'end', i, q }); q = null };
  for(let i = 0; i < n; i++){ const b = A[i], live = i === n - 1; q24 += usd[i] - (i >= 24 ? usd[i - 24] : 0);
    /* ① 방금 마감된 봉에서 신호가 났으면 이 시가에 */
    if(sg && sg.i === i - 1){ let s = sg.hi; const why = !(s > b.open) ? 'gap' : sg.up < o.pump ? 'small' : day(b.time).n < o.age ? 'new' : null; if(s > b.open && s - b.open < sg.at) s = b.open + sg.at;
      if(why || (s - b.open) / b.open > SMAX) miss.push({ i, why: why || 'wide', up: sg.up });
      else { if(q){ q.out = { i, xp: b.open, ev: 5, win: false, R: NA }; done.push(q) } const e = b.open, rk = s - e; q = { i, t: b.time, e, s0: s, s, rk, t1: e - o.r1 * rk, t2: o.r2 ? e - o.r2 * rk : NA, up: sg.up, took: false, at: null, out: null }; evs.push({ a:'in', i, q, now: true }) } }
    if(live) break;
    /* ② 손절(먼저) → 익절 → 기한. 절반 익절한 봉에서는 나머지 익절을 보지 않아요 */
    if(q){ const half = q.took; if(b.high >= q.s) end(i, half ? 2 : 1, q.s); else if(!half && b.low <= q.t1){ if(o.r2){ q.took = true; q.at = i; q.s = q.e; evs.push({ a:'tp', i, q }) } else end(i, 3, q.t1) } else if(half && b.low <= q.t2) end(i, 3, q.t2);
      if(q && i - q.i >= HOLD - 1) end(i, 4, b.close) }
    /* ③ 급등 따라가기 */
    if(i < WARM) continue; const m = g ? 0 : day(b.time).med;
    if(!g && m > 0 && q24 >= VX * m){ let so = i - LOW + 1; for(let k = so + 1; k <= i; k++) if(A[k].low < A[so].low) so = k;
      if(b.close / A[so].low - 1 >= UP){ let po = so; for(let k = so + 1; k <= i; k++) if(A[k].high > A[po].high) po = k; g = { L0: A[so].low, P: A[po].high, pk: po, ap: 0, av: 0, vw: NA, below: 0, used: false }; for(let k = po; k < i; k++){ g.ap += usd[k]; g.av += A[k].volume || 0 } } }
    if(!g) continue;
    if(b.high > g.P) Object.assign(g, { P: b.high, pk: i, ap: 0, av: 0, below: 0 }); g.ap += usd[i]; g.av += b.volume || 0; g.vw = g.av > 0 ? g.ap / g.av : NA;
    if(!g.used && i > g.pk + GAP && g.below >= o.belowN && b.high >= g.vw && b.close < g.vw && b.close < b.open){ let hb = b.high; for(let k = Math.max(g.pk, i - SLN + 1); k < i; k++) hb = Math.max(hb, A[k].high); g.used = true; sg = { i, hi: hb + BUF * at[i], at: at[i], up: g.P / g.L0 - 1 } }
    g.below = b.close < g.vw ? g.below + 1 : 0; if(g.P / g.L0 - 1 >= o.pump) vwap[i] = g.vw;
    if(i + 1 - g.pk > LIFE || b.close < g.L0 * CUT){ vwap[i] = NA; g = null } }
  return { done, evs, miss, pos: q, g, vwap } }

const MODES = { 1: [1, 2], 2: [.5, 0], 3: [3, 0] };
const optOf = p => { const num = (k, lo) => { const x = +p[k]; return fin(x) && p[k] !== '' ? Math.max(lo, x) : P[k] }, [r1, r2] = MODES[+p.exitM] || MODES[1]; return { pump: num('pump', 50) / 100, belowN: Math.round(num('belowN', 6)), age: Math.round(num('age', 0)), r1, r2, fee: num('fee', 0) } };
const OUT = ['', '손절', '남은 절반은 본전', '익절', '7일이 지나 정리', '새 신호로 바뀜'];
const HIST = '원본 백테스트 (중소형 알트 전체, 비용과 펀딩비 뺌)\n2020년 ~ 2026년 6월: 148번 중 60% 이익, 평균 +0.22R\n따로 빼 둔 2026년 7 ~ 12월: 49번 중 71% 이익, 평균 +0.38R\n아직 "후보"예요. 한 시간 늦게 들어가면 빼 둔 기간의 이득이 3분의 1로 줄었어요';

function core(c, p, v, pre){
  const only = (t, st) => ({ x: [], _sh:{ panel:[['반등 숏', t, GY]] }, _st: st }), n = c.length, cs = n > 1 ? LC.TFMS && v && LC.TFMS[v.tf] ? LC.TFMS[v.tf] / 1000 : c[1].time - c[0].time : 0;
  if(cs !== H1) return only('1시간봉 차트에서 쓰세요', { bad:'봉' });
  const on = k => +p[k] !== 0, o = optOf(p), mk = v && v.market === 'spot' ? 'spot' : 'futures', sym = (v && v.sym) || '', px = ONE.pxOf(v), A = pre.rows.concat(c), off = pre.rows.length, N = A.length, last = N - 1, t0 = c[0].time, tL = c[n - 1].time;
  /* 그 코인의 일봉: 평소 거래대금과 상장 일수. 첫 봉의 o.age일 앞부터 받으니, 상장 일수는 그보다 오래된 코인이면 늘 o.age를 넘어요 */
  const from = Math.floor(A[0].time / DAY) * DAY - Math.max(40, o.age + 1) * DAY, S = LC.IND.span, lim = (tL - from) / DAY < 496 ? 499 : 1500; let D = S && S(mk, sym, '1d', v, lim, from, Math.floor(tL / DAY) * DAY - DAY), wait = pre.st === 'wait'; const dead = S && S.fail(mk, sym, '1d', v);
  if(D == null || (D.length && S.miss(mk, sym, '1d', from, v) && !dead)) wait = true; D = D || [];
  const day = dayOf(D), X = sim(A, day, o), { pos: q, g } = X, cl = c[n - 1].close, big = LC.IND.UNI6_.inList(sym, MAJOR), T = i => A[i].time, ix = i => i - off, share = (x, e) => `${px(x)} (${pct((x / e - 1) * 100, 2)})`, kind = big ? '참고만' : '후보', N1 = `반등 숏 (${kind})`, gain = z => (z.e - cl) / z.rk;

  /* ── 라벨 · 구역 · 선 ── */
  const boxes = [], lines = [], texts = [], sig = new Array(n).fill(0), tag = (i, up, text, bgc, bga, sz, tip, col = '#ffffff') => { if(ix(i) >= 0) texts.push({ time: T(i), price: up ? A[i].high : A[i].low, up, text, col, bgc, bga, sz, tip }) };
  for(const z of q ? [...X.done, q] : X.done){ const e = z.out ? z.out.i : last; if(ix(e) < 0) continue; if(ix(z.i) >= 0) sig[ix(z.i)] = -1;
    tag(z.i, true, N1, RD, big ? .5 : .95, 12, `${big ? '대형 코인이라 참고만 하세요. 원본은 거래대금 50위 밖의 중소형 알트에서만 이득이 있었어요.\n\n' : ''}급등 +${nf(z.up * 100, 0)}% 뒤 꼭대기 VWAP까지의 반등이 막혔어요.\n이 봉에서만 유효해요. 늦게 봤으면 건너뛰세요.\n\n진입 ${px(z.e)}\n손절 ${share(z.s0, z.e)}\n${fin(z.t2) ? `절반 익절 ${share(z.t1, z.e)}, +1R. 남은 절반의 손절을 진입가로\n나머지 익절 ${share(z.t2, z.e)}, +2R` : `전부 익절 ${share(z.t1, z.e)}, +${nf(o.r1, 1)}R`}\n7일 안에 안 끝나면 종가에 정리\n\n${HIST}`);
    if(on('showLv')){ const a = Math.max(T(z.i), t0), to = i => i > z.i ? T(i) : T(z.i) + H1, h = to(z.at == null ? e : z.at), seg = (t2, y, col) => { if(t2 > a) lines.push({ t1: a, t2, p: y, col, w: 1, dash: col === AQ, a: .8 }) }, box = (t2, x, y, col, al) => { if(t2 > a) boxes.push({ t1: a, t2, hi: Math.max(x, y), lo: Math.min(x, y), col, a: al }) };
      box(h, z.e, z.s0, RD, .16); box(to(e), z.e, fin(z.t2) ? z.t2 : z.t1, GR, .12); seg(to(e), z.e, '#b2b5be'); if(fin(z.t2)) seg(h, z.t1, AQ) }
    if(z.at != null) tag(z.at, false, '절반 익절', AQ, .8, 9, `+1R (${px(z.t1)})에 닿음\n절반을 정리하고 남은 절반의 손절을 진입가 ${px(z.e)}로 옮겨요`, '#000000');
    if(z.out && z.out.ev !== 5){ const w = z.out; tag(w.i, w.ev < 3, `${OUT[w.ev].replace('남은 절반은 ', '')} ${fR(w.R)}`, w.win ? '#00897b' : '#b0413e', .95, 9, `반등 숏 종료 (${OUT[w.ev]})\n진입 ${px(z.e)} · 정리 ${px(w.xp)} · 보유 ${w.i - z.i + 1}시간\n${fR(w.R)} (수수료 포함)`) } }
  const pl = { t: c.map(b => b.time), paths: [] }, vw = X.vwap.slice(off); if(on('showVw') && vw.some(fin)) pl.paths.push({ v: vw, col: AMB, w: 2, kind:'line', a: .95 });

  /* ── 상태판 ── */
  const old = day(tL).n, up = g ? g.P / g.L0 - 1 : NA, ready = !!g && up >= o.pump && !g.used && g.below >= o.belowN && old >= o.age, isNew = !!q && q.i === last, just = X.evs.find(e => e.a === 'end' && e.i === last - 1 && e.q.out.ev === 4), ph = [], row = (a, t, col) => ph.push([a, t, col]);
  row('지금', wait && !D.length ? '일봉을 받는 중…' : !D.length ? '일봉을 못 받았어요. 잠시 뒤 다시 받아요' : just && !q ? '7일이 지났어요: 남은 물량을 지금 시장가로 정리' : isNew ? `새 타점(${kind}): 숏 · 지금 시장가 · 손절 ${share(q.s, q.e)}` : q ? `숏 보유 중 ${fR(gain(q))}` : old < o.age ? `쉬는 중: 상장 ${old}일째 (${o.age}일부터 봐요)` : !g ? '급등 없음' : up < o.pump ? `급등 +${nf(up * 100, 0)}%: 크기가 모자라요` : g.used ? '이번 급등은 신호가 끝났어요' : ready ? `준비됨: ${px(g.vw)}까지 반등하기를 기다림` : `꺾이는 중: 선 아래에서 ${g.below}/${o.belowN}봉`, (just && !q) || isNew ? HOT : q ? RD : ready ? OR : g ? WH : GY);
  row('급등 크기', g ? `+${nf(up * 100, 0)}% (${nf(o.pump * 100, 0)}% 이상이어야 해요)` : '-', g ? WH : GY); if(g && up >= o.pump) row('꼭대기 VWAP', `${share(g.vw, cl)}`, AMB);
  row('지금 포지션', q ? `진입 ${px(q.e)} · 손절 ${px(q.s)}${q.took ? ' (본전)' : ''} · ${!q.took && fin(q.t2) ? `절반 익절 ${px(q.t1)} · 나머지 ` : '익절 '}${px(fin(q.t2) ? q.t2 : q.t1)}` : '없음', q ? RD : GY);
  const seen = X.done.filter(z => ix(z.i) >= 0), fin1 = seen.filter(z => z.out.ev !== 5), cnt = seen.length + (q && ix(q.i) >= 0 ? 1 : 0); row(`기록 (차트 ${nf((tL - t0) / DAY, 0)}일)`, cnt ? `${cnt}번${fin1.length ? ` · 끝난 ${fin1.length}번 중 ${fin1.filter(z => z.out.win).length}번 이익, 평균 ${fR(fin1.reduce((s, z) => s + z.out.R, 0) / fin1.length)}` : ''}` : '나온 타점 없음', cnt ? WH : GY);
  row('대상', big ? '대형 코인이라 참고만 (중소형 알트용 지표예요)' : '중소형 알트용 (거래대금 50위 밖에서 쓰세요)', big ? OR : WH); if(pre.st === 'bad') row('과거 봉', '앞 봉을 못 받아서 왼쪽 앞부분의 타점이 빠졌을 수 있어요 (1분 뒤 다시 받아요)', GY);

  /* ── 알림 ── 진입은 봉이 열리자마자(_evo), 나머지는 그 봉이 마감되면(_ev) */
  const say = e => { const z = e.q; return e.a === 'in' ? `★ ${N1} 진입 | ${px(z.e)} · 손절 ${px(z.s0)} · ${fin(z.t2) ? `절반 익절 ${px(z.t1)} · 나머지 ${px(z.t2)}` : `익절 ${px(z.t1)}`} · 이 봉에서만 유효해요` : e.a === 'tp' ? `절반 익절 | ${px(z.t1)} · 남은 절반의 손절을 진입가 ${px(z.e)}로` : `종료 | ${px(z.out.xp)} · ${OUT[z.out.ev]}${z.out.ev === 4 ? '. 남은 물량을 지금 시장가로 정리하세요' : ''} · ${fR(z.out.R)}` };
  const note = f => wait || !on('useAl') ? [] : X.evs.filter(f).map(e => ({ id: `${e.a}|${e.q.t}`, up: e.a === 'end' ? e.q.out.R > 0 : false, msg: say(e) })), eN = note(e => e.i === last - 1 && !e.now), eO = note(e => e.i === last && e.now), head = '급등 뒤 반등 숏 · ', base = z => ({ t0: z.t, tf:'1h', d: -1, e: z.e, rk: z.rk, nm:'급등 뒤 반등 숏', k:'P' });
  return { x: [], _sh:{ panel: on('showTb') ? ph : ph.slice(0, 1), boxes, lines, texts, pl }, _sig: sig, _trades: fin1.map(z => ({ nm:'P', d: -1, e: z.e, rk: z.rk, R: z.out.R, t0: z.t, at: z.t, t: T(z.out.i), ev: z.out.ev, half: z.took })),
    _hist: () => fin1.map(z => ({ ...base(z), t: T(z.out.i), g: z.out.R + o.fee / 100 * z.e / z.rk })), _open: () => q ? [{ ...base(q), sl: q.s, tp: !q.took ? q.t1 : q.t2, f: !q.took && fin(q.t2) ? .5 : 1, ns: !q.took && fin(q.t2) ? q.e : null, st: q.took ? 1 : 0, rem: q.took ? .5 : 1, got: q.took ? .5 * o.r1 : 0, end: q.t + HOLD * H1 }] : [],
    _ev: eN.length ? { t: T(last - 1), up: eN[eN.length - 1].up, msg: head + eN.map(e => e.msg).join(' / '), head, ev: eN } : null, _evo: eO.length ? { t: tL, head, ev: eO } : null, _st:{ wait, X, big } } }

function pbs(c, p, st, v){
  const live = !!(v && v.updateInds && v.candles && v.tf === '1h' && (v.market === 'spot' || v.market === 'futures') && LC.IND.before && c.length > 1); if(!live) return core(c, p, v, { rows: [], st:'ok' });
  const pre = ONE.back(v, '1h', c[0].time, PRE);
  return LC.IND.keep(v, ['PBS', v.market, v.sym, v.tf, c.length, c[0].time, c[c.length - 1].time, LC.IND.histVer(v.sym), JSON.stringify(p)].join('|'), () => core(c, p, v, pre)) }

const P = { pump:150, belowN:24, age:240, exitM:1, fee:.11, showTb:1, showVw:1, showLv:1, useAl:1 };
LC.IND.PBS_ = { dayOf, sim, optOf, core, MAJOR };   /* 시험이 써요 */
DEFS.PBS = { label:'급등 뒤 반등 숏 v1', overlay:true, params: P, colors:['rgba(0,0,0,0)'], series:[{ key:'x', type:'line', name:'' }], fill: SH, title:() => '급등 뒤 반등 숏 v1', calc: pbs, alert: r => r && r._ev ? r._ev : null, minAll: 0,
  labels:{ pump:'급등 크기 (시작 저점에서 꼭대기까지, % 이상)', belowN:'꼭대기 VWAP 아래에서 이어서 마감한 봉 수', age:'상장 뒤 며칠부터', exitM:'익절 방식 (1R = 손절까지의 거리)', fee:'왕복 수수료 + 슬리피지 (%)', showTb:'상태판 전부 보기 (끄면 "지금" 한 줄만)', showVw:'꼭대기 VWAP 선', showLv:'손절 · 익절 구역', useAl:'진입 · 절반 익절 · 종료 알림 (⋯ 메뉴에서 알림을 켜 두세요)' },
  ui:{ bool:['showTb', 'showVw', 'showLv', 'useAl'], sel:{ exitM:[[1, '+1R에 절반, 나머지는 +2R'], [2, '+0.5R에 전부 (약익절)'], [3, '+3R에 전부 (크게)']] }, groups:[
    ['① 신호', ['pump', 'belowN', 'age'], '급등 크기는 150%가 기본이에요. 원본에서 100 ~ 125% 구간은 손해였어요. 상장 240일이 안 된 코인은 이득이 거의 없었고, 2026년 새 상장 코인에서는 7번 모두 손절이었어요.'],
    ['② 익절', ['exitM', 'fee'], '약익절은 이기는 비율이 가장 높지만 한 번에 남는 돈은 기본의 절반쯤이었어요. 어느 방식이든 7일이 지나면 종가에 정리해요.'],
    ['③ 화면 · 알림', ['showTb', 'showVw', 'showLv', 'useAl'], '신호는 바로 다음 봉에서만 유효해서, 들어갈 생각이면 알림을 켜 두는 것이 좋아요.']] } };
DEFS.PBS.cat = '내 지표'; DEFS.PBS.desc = '중소형 알트의 1시간봉용. +150% 넘게 오른 코인이 꺾인 뒤, 꼭대기부터 잰 VWAP까지 되올랐다가 막히면 숏. 손절 · 익절 구역과 지금 상태를 보여 줘요';
LC.IND.META.PBS = [DEFS.PBS.cat, DEFS.PBS.desc];
Object.assign(LC.IND.GUIDE, {
  PBS:{ tf:'1시간봉에서만 나와요. 거래대금 50위 밖의 중소형 알트에서 쓰세요. BTC · ETH 같은 대형 코인에서는 라벨에 "참고만"이라고 적혀요.',
    col:[[AMB, '노란 선 = 꼭대기 봉부터 쌓은 VWAP. 꼭대기에서 산 사람들의 평균 단가예요 (급등이 충분히 클 때만 보여요)'], [RD, '빨간 라벨 = 숏 진입, 빨간 상자 = 손절까지'], [GR, '초록 상자 = 익절까지'], [AQ, '하늘색 점선 = +1R 절반 익절']],
    sig:'라벨이 뜨면 그 봉의 시가에 숏으로 들어가요. 손절은 최근 12봉 고점 + ATR의 4분의 1, 익절은 +1R에 절반(손절을 진입가로 옮겨요), 나머지는 +2R이에요. 급등 하나에 한 번만 나와요. 원본은 이 지표를 아직 "후보"로 적어 뒀어요: 2020년 ~ 2026년 6월 148번 중 60% 이익에 평균 +0.22R(여러 규칙에서 고른 것이라 부풀려진 값), 따로 빼 둔 2026년 7 ~ 12월 49번 중 71% 이익에 +0.38R. 미리 정한 기준 셋 중 하나에는 조금 모자랐어요. 한 시간 늦게 들어가면 이득이 3분의 1로 줄었으니 늦게 봤으면 건너뛰세요. 급등한 코인은 손절 폭이 넓어요(50%까지). 과거 수치이며 투자 조언이 아니에요.',
    by:'업로드한 파인 스크립트 "급등 뒤 반등 숏 v1"을 옮긴 것. 코인 하나에서는 몇 년에 한 번 나올 만큼 드물어요 (모든 알트를 합쳐 6년 반 동안 197번).' } });
if(LC.indPick){ LC.indPick.PRESETS.push({ name:'내 지표 · 급등 뒤 반등 숏', desc:'크게 오른 중소형 알트의 1시간봉에서 켜세요. 꼭대기 VWAP까지의 반등이 막히면 숏.', builtin:true, inds:[{ key:'VOL' }, { key:'PBS' }] });
  const TG = LC.indPick.TAGS; ['내 지표', '타점', '숏', 'VWAP', '급등'].forEach(k => { TG[k] = [...(TG[k] || []), 'PBS'] }) }
})();
