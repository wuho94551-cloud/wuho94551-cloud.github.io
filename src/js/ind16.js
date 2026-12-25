/* 내 지표: 통합 VWT 타점 v1 (VWS). 업로드된 파인 스크립트 "통합 VWT 타점 v1 (1시간봉 차트용)"을 규칙 그대로 옮긴 것. VWT 선은 어느 봉에서나 그리고, 타점은 1시간봉 차트에서만 계산해요. 타점은 숏 하나예요.
     ▼ 약한 코인 숏   ① 이 코인의 4시간봉 VWT가 하락 ② BTC의 4시간봉 VWT는 상승 ③ 이 코인의 1시간봉 VWT가 상승에서 하락으로 바뀌는 봉이 마감
   신호 봉이 마감되면 다음 봉 시가에 숏. 손절은 ATR(14)의 2배, 기한은 48시간("길게"는 10일)이고 한 번에 하나만 들어요. 이 코인과 BTC의 방향이 달라야 하니 BTC 차트에서는 나오지 않아요.
   계산은 세 조각이에요 (시험이 원본을 따로 옮겨 적은 tests/vwsref.js와 견줘요. 진입 · 익절 · 종료를 따라가는 것은 js/ind15.js의 ONE_.run):
     vwt      봉마다의 기준선 · 밴드 폭 · 방향
     big      1시간봉 넷을 묶은 4시간봉 VWT (이 코인과 BTC에 같은 계산)
     signals  봉마다: 조건이 맞았는지, 타점이 나왔는지
   원본과 다른 점: ① 차트 첫 봉 앞의 1시간봉 1,500개를 미리 받아 같이 계산해서, 준비 구간(600봉) 때문에 차트 왼쪽이 비지 않아요
     ② 상황판의 VWT 방향은 마감된 봉 기준이에요 (타점도 마감된 봉에서만 나와요) ③ 수량이 거래소 최소 주문보다 작으면 알려 줘요 */
(() => {
const { DEFS } = LC.IND, ONE = LC.IND.ONE_, { SH, nf } = ONE, { GY, WH, GR, RD, AQ, OR, HOT } = ONE.C;
const H1 = 3600, H4 = 14400, DAY = 86400, WARM = 600, PRE = 1500, PK = '#d81b60', UP = '#00e676', DN = '#ff1744';   /* WARM = 계산을 준비하는 봉 수 (이 앞에서는 타점을 내지 않아요), PRE = 차트 첫 봉 앞에 더 받는 봉 수 */
const MAX = 48, MAXV = 240, dirT = d => d > 0 ? '상승' : d < 0 ? '하락' : '계산 중';

/* VWT: 기준선 m = 거래량 가중 이동평균(n봉), 밴드 폭 w = ATR(n) × k. 종가가 위 밴드를 넘어 마감하면 방향 d = 1, 아래 밴드 밑으로 마감하면 −1, 그 사이면 앞의 방향 그대로. 밴드를 한 번도 넘기 전에는 0 */
const vwt = (c, n, k) => { const a = ONE.atr(c, n), m = new Array(c.length).fill(NaN), w = new Array(c.length).fill(NaN), d = new Int8Array(c.length); let pv = 0, v = 0, on = 0, dir = 0;
  c.forEach((b, i) => { pv += b.close * b.volume; v += b.volume; if(b.volume > 0) on++; if(i >= n){ const o = c[i - n]; pv -= o.close * o.volume; v -= o.volume; if(o.volume > 0) on-- } if(!on) pv = v = 0;   /* 거래가 없던 구간에서는 더하고 뺀 찌꺼기를 지워요 */
    if(i >= n - 1 && on){ m[i] = pv / v; w[i] = k * a[i]; if(b.close > m[i] + w[i]) dir = 1; else if(b.close < m[i] - w[i]) dir = -1 } d[i] = dir });
  return { m, w, d } };
/* 4시간봉 VWT를 1시간봉으로. 1시간봉 넷이 다 있는 4시간 묶음(UTC 0 · 4 · 8 · 12 · 16 · 20시 시작)만 4시간봉으로 치고, 묶음의 마지막 1시간봉이 마감될 때 방향을 다시 판정해요. live = 마지막 봉이 진행 중이라 아직 세지 않아요
   d 1시간봉마다의 방향 · hi, lo 마지막으로 마감된 4시간봉의 위 · 아래 밴드 · n 4시간봉 수 */
const big = (c, n, k, live) => { const F = [], d = new Int8Array(c.length), last = live ? c.length - 1 : c.length; let q = null;
  for(let i = 0; i < last; i++){ const b = c[i], t = b.time - b.time % H4; if(!q || q.time !== t) q = { time: t, high: b.high, low: b.low, close: 0, volume: b.volume, n: 1 }; else { q.high = Math.max(q.high, b.high); q.low = Math.min(q.low, b.low); q.volume += b.volume; q.n++ } if(q.n === 4 && (b.time + H1) % H4 === 0){ q.close = b.close; q.at = i; F.push(q) } }
  const V = vwt(F, n, k), z = F.length - 1; F.forEach((f, j) => d.fill(V.d[j], f.at, j < z ? F[j + 1].at : c.length)); return { d, hi: V.m[z] + V.w[z], lo: V.m[z] - V.w[z], n: F.length } };
/* BTC의 봉 시각 → 방향. 그 시각의 봉이 없으면 바로 앞의 값. 마지막 봉은 마감되기 전에 받은 것일 수 있어 쓰지 않아요 (null = 아직 몰라요) */
const lookup = (B, D) => { let j = -1; return t => { if(j >= 0 && B[j].time > t) j = -1; while(j + 1 < B.length && B[j + 1].time <= t) j++; return j < 0 || j >= B.length - 1 ? null : D[j] } };
/* 봉마다의 타점. b4(i) = 그 봉의 BTC 4시간봉 방향. k 타점(1 = 있음) · a ATR(14) · W 1시간봉 VWT · C 4시간봉 VWT · on 숏을 받는 구간인지 */
const signals = (c, b4, o) => { const n = c.length, W = vwt(c, o.len, o.mult), C = big(c, o.len, o.mult, true), a = ONE.atr(c, 14), k = new Uint8Array(n), on = new Uint8Array(n);
  for(let i = 0; i < n; i++){ on[i] = C.d[i] === -1 && b4(i) === 1 ? 1 : 0; if(o.useS && on[i] && i >= WARM && W.d[i] === -1 && W.d[i - 1] === 1 && c[i].volume > 0 && c[i - 1].volume > 0 && a[i] / c[i].close >= .0005) k[i] = 1 }
  if(n > 1) on[n - 1] = on[n - 2];   /* 진행 중인 봉은 방금 마감된 봉의 상태 그대로 */
  return { k, a, W, C, on } };
const run = (c, S, o) => ONE.run(c, { k: S.k, a: S.a, out: i => S.W.d[i] === 1 }, { of: () => ({ d: -1, sk: 2, max: o.exit === 4 ? MAXV : MAX, mode: o.exit }), swap: () => false, fee: o.fee });

/* ── 글 ── */
/* 원본에 적힌 익절 방식별 성적 (BTC를 뺀 90개 코인, 2020년 1월 ~ 2026년 11월, 왕복 0.11%를 뺀 값). [지표를 만들 때 쓴 33개 / 안 쓴 57개 코인, 주요 코인 18개] */
const HIST = [null, ['짧게: 승률 59% 평균 +0.12R / 59% +0.14R', '승률 57% 평균 +0.10R'], ['크게: 승률 45% 평균 +0.18R / 48% +0.27R', '승률 45% 평균 +0.18R'], ['나눠서: 승률 59% 평균 +0.14R / 59% +0.18R', '승률 57% 평균 +0.12R'], ['길게: 승률 32% 평균 +0.47R / 34% +0.58R. 열 번에 일곱 번은 지고 이긴 거래의 평균이 +3.7R', '승률 30% 평균 +0.45R']];
const look = () => ({ nm:'', full:'▼ 약한 코인 숏', tag:'▼ 약한 코인 숏', mk:'▼', col: PK, a: .95, sz: 11 });

/* 설정 → 계산에 쓸 값 */
const optOf = p => ({ len: Math.max(5, Math.round(+p.len) || 100), mult: +p.mult > 0 ? +p.mult : 1.5, useS: +p.useS !== 0, exit: +p.exit, fee: +p.fee });

function core(c, p, st, v, h1){
  const n = c.length, on = k => +p[k] !== 0, px = ONE.pxOf(v), o = optOf(p), { len, mult } = o, C = (st && st.opts) || {}, cU = C.up || UP, cD = C.dn || DN, fade = x => LC.color ? LC.color.mkColor(LC.color.parseColor(x).hex, .3) : x;
  const line = (W, all, off) => { const o = { m: [], u: [], l: [] }, u = fade(cU), l = fade(cD); for(let i = off; i < all.length; i++){ const t = all[i].time, m = W.m[i], w = W.w[i]; if(!isFinite(m) || !isFinite(w)) continue; o.m.push({ time: t, value: m, color: W.d[i] > 0 ? cU : W.d[i] < 0 ? cD : GY }); o.u.push({ time: t, value: m + w, color: u }); o.l.push({ time: t, value: m - w, color: l }) } return o };
  const col = d => d > 0 ? cU : d < 0 ? cD : GY;
  if(!h1){ const W = vwt(c, len, mult), d = W.d[n - 1]; return { ...line(W, c, 0), _sh:{ panel:[['지금 할 일', '타점은 1시간봉 차트에서만 계산해요. 차트를 1시간봉으로 바꿔 주세요 (VWT 선은 어느 봉에서나 그려요)', GY], ['이 차트 VWT', `${dirT(d)} (기간 ${len} · 배수 ${nf(mult, 2)})`, col(d)]] }, _st: {} } }

  const mk = v && v.market === 'spot' ? 'spot' : 'futures', sym = (v && v.sym) || '', btc = sym === 'BTCUSDT', self = btc && mk === 'futures', net = !!(v && v.sym && LC.IND.span);
  const A = v && v.updateInds && v.candles && (v.market === 'spot' || v.market === 'futures') ? ONE.back(v, '1h', c[0].time, PRE) : { rows: [], st: 'ok' }, all = A.rows.length ? A.rows.concat(c) : c, off = all.length - n, last = all.length - 1, tL = all[last].time; let miss = A.st === 'wait';
  /* BTC 1시간봉은 앞으로 1,500개 더 받아요 (4시간봉 100개로 만드는 평균이 차트 첫머리에서도 자리를 잡게) */
  const from = all[0].time - PRE * H1, S1 = LC.IND.span, B = self ? all : net ? S1('futures', 'BTCUSDT', '1h', v, 1500, from, tL) : [];
  if(!self && (!B || (B.length && S1.miss('futures', 'BTCUSDT', '1h', from, v) && !S1.fail('futures', 'BTCUSDT', '1h', v)))) miss = true;
  if(miss && v && !v.updateInds) return { m: [], u: [], l: [], _sh:{ panel:[['VWT 타점', 'BTC 1시간봉을 받는 중…', GY]] }, _st:{ wait: true } };   /* 스캐너는 다 받은 뒤에 다시 계산해요. 차트는 VWT 선부터 보여 줘요 */
  const G = B && B.length ? big(B, len, mult, true) : null, at = G && lookup(B, G.d), b4 = i => self ? G.d[i] : at ? at(all[i].time) : null, S = signals(all, b4, o), X = run(all, S, o), q = X.pos, W = S.W;

  const flip = { goal:'익절가는 두지 않아요. 1시간봉 VWT가 상승으로 바뀌는 봉의 종가에 정리', tp:'1시간봉 VWT가 상승으로 바뀔 때', out:'1시간봉 VWT가 상승으로 바뀜', cl: W.m[last] + W.w[last] }, std = len === 100 && mult === 1.5 ? '' : ' (기간 100 · 배수 1.5로 잰 값)';
  const K = ONE.book({ all, off, X, tf:'1h', sec: H1, px, fee: o.fee, qty: x => ONE.amount(+p.equity * +p.riskN / 100, x, p, sym, mk), look, flip, head:'VWT 타점 · ', al: on('useAl') && !miss, mv: on('alMove'),
    why: () => 'BTC는 4시간봉 VWT가 상승인데 이 코인은 4시간봉 VWT가 하락이고, 1시간봉 VWT가 방금 하락으로 바뀜. 반등 실패를 따라 숏',
    past: () => `원본 백테스트 (2020~2026년, 수수료 뒤, 만들 때 쓴 33개 / 안 쓴 57개 코인)\n${HIST[o.exit][0]}${std}` });
  /* 숏을 받는 구간 배경 */
  const boxes = []; if(on('bg')) for(let i = off; i <= last; ){ let j = i + 1; while(j <= last && S.on[j] === S.on[i]) j++; if(S.on[i]) boxes.push({ t1: all[i].time, t2: j <= last ? all[j].time : tL + H1, full: true, col: cD, a: .08 }); i = j }

  /* ── 상황판 ── */
  const z = last - 1, c4 = S.C.d[z], d1 = W.d[z], g4 = b4(z), arm = S.on[z] === 1, wait = arm && d1 === 1, lo = W.m[last] - W.w[last], panel = [];
  panel.push(['지금 할 일', K.todo || (!o.useS ? '타점 받기를 꺼 두었어요 (VWT 선만 그려요)' : btc ? 'BTC 차트에서는 타점이 나오지 않아요. 알트코인 차트에서 켜 주세요' : last <= WARM ? '1시간봉이 600개(25일)보다 적어 준비 중' : !B ? 'BTC 1시간봉을 받는 중…' : !B.length ? 'BTC 1시간봉을 못 받았어요. 잠시 뒤 다시 받아요' : g4 == null ? 'BTC 자료를 기다리는 중' : !c4 || !g4 ? '4시간봉 VWT를 계산할 자료가 모자라요 (4시간봉 100개 필요)'
    : wait ? `숏 대기: 1시간봉이 약 ${px(lo)} 아래로 마감하면 VWT가 하락으로 바뀌고 진입 자리예요` : arm ? '숏 구간이지만 1시간봉 VWT가 이미 하락이에요. 상승으로 바뀐 뒤 다시 하락으로 바뀔 때를 기다려요' : c4 < 0 ? '쉬는 중: BTC 4시간봉 VWT도 하락이라 받지 않아요 (이때의 숏은 이득이 없었어요)' : '쉬는 중: 이 코인 4시간봉 VWT가 상승이라 숏 자리가 아니에요'), K.hot ? HOT : q ? PK : wait ? OR : arm ? '#f7a94b' : WH]);
  if(!btc) panel.push(['BTC 4시간봉 VWT', g4 == null ? '받는 중…' : dirT(g4) + (g4 > 0 ? ' (조건 ② 충족)' : ''), col(g4 || 0)]);
  panel.push([`이 코인 VWT`, `4시간봉 ${dirT(c4)}${!btc && c4 < 0 ? ' (조건 ① 충족)' : ''} · 1시간봉 ${dirT(d1)}`, col(c4)]); if(q) panel.push(['포지션', K.pos, PK]);
  if(on('showTbl') && !btc){ const D = X.done.filter(x => x.i >= off), i0 = Math.max(off, Math.min(WARM, last)); panel.push(['과거 성적', `주요 코인 7년: ${HIST[o.exit][1]} (수수료 뒤)${std} · 코인 하나에 한 해 6번쯤`, GY]);
    panel.push(['이 차트 기록', `최근 ${nf((tL - all[i0].time) / DAY, 0)}일: ${D.length ? '▼ ' + K.rec(D) : '끝난 타점 없음'}`, !D.length ? GY : D.reduce((s, x) => s + x.out.R, 0) >= 0 ? GR : RD]) }
  if(A.st !== 'ok') panel.push(['과거 봉', A.st === 'bad' ? '앞 봉을 못 받아서 왼쪽 앞부분에는 타점이 없어요 (1분 뒤 다시 받아요)' : '받는 중이라 왼쪽 앞부분 타점은 곧 보여요', GY]);
  return { ...line(W, all, off), _sh:{ panel, lines: K.lines, texts: K.texts, boxes }, _sig: K.sig, _trades: K.trades, _hist: K.hist, _open: K.open, _ev: K.ev, _evo: K.evo, _evs: K.evs, _st:{ wait: miss, k: S.k[z], pos: q, qty: K.qty, c4, g4, d1, arm, lo, hi: flip.cl, px: all[last].close, btc: G && { d: g4, hi: G.hi, lo: G.lo }, bars: last } } }

function vws(c, p, st, v){
  const n = c.length; if(n < 30) return { m: [], u: [], l: [], _sh:{ panel:[['VWT 타점', '봉이 모자라요', GY]] }, _st: {} }; const h1 = v && v.tf ? v.tf === '1h' : c[1].time - c[0].time === H1;
  if(!h1 || !v || !v.updateInds) return core(c, p, st, v, h1);
  return LC.IND.keep(v, ['VWS', v.market, v.sym, n, c[0].time, c[n - 1].time, LC.IND.histVer(v.sym), JSON.stringify([p, st && st.opts])].join('|'), () => core(c, p, st, v, h1)) }
LC.IND.VWS_ = { WARM, PRE, MAXV, vwt, big, lookup, signals, run, optOf, look };   /* 시험과 스캐너(js/alzscan.js)가 써요 */

const P = { len:100, mult:1.5, equity:1000, riskN:.25, fee:.11, minUsd:0, useS:1, exit:3, showTbl:1, bg:1, useAl:1, alMove:1 };
const LB = { len:'기간', mult:'ATR 배수', equity:'내 계좌 크기 (USDT)', riskN:'한 번에 잃어도 되는 금액 (계좌의 %)', fee:'왕복 수수료 (%, 결과 R에 반영)', minUsd:'거래소 최소 주문 금액 (USDT, 0 = 자동: ETH 20 · 나머지 5)', useS:'▼ 약한 코인 숏 받기', exit:'익절 방식',
  showTbl:'상황판 전부 보기 (끄면 지금 할 일 · VWT 방향 · 포지션만)', bg:'숏을 받는 구간을 옅은 배경으로 표시', useAl:'진입 · 종료 알림 (⋯ 메뉴에서 알림을 켜 두세요)', alMove:'절반 익절 · 손절 이동도 알림에 넣기' };
DEFS.VWS = { label:'통합 VWT 타점 v1 (1시간봉)', overlay:true, params: P, labels: LB, colors:[UP, 'rgba(0,230,118,0.3)', 'rgba(255,23,68,0.3)'], series:[{ key:'m', type:'line', name:'VWT 기준선', w:2, trend:1 }, { key:'u', type:'line', name:'위 밴드', trend:1 }, { key:'l', type:'line', name:'아래 밴드', trend:1 }],
  opts:[{ k:'up', t:'color', label:'상승 색', v: UP }, { k:'dn', t:'color', label:'하락 색', v: DN }], fill: SH, title: p => `VWT 타점 v1${+p.len === 100 && +p.mult === 1.5 ? '' : ` ${p.len} ${p.mult}`}`, calc: vws, alert: r => r && r._ev ? r._ev : null, minAll: 0,
  ui:{ bool:['useS', 'showTbl', 'bg', 'useAl', 'alMove'], sel:{ exit:[[3, '나눠서: +1R에 절반, 나머지 +2R'], [2, '크게: +2R에 한 번에'], [1, '짧게: +1R에 한 번에'], [4, '길게: 1시간봉 VWT가 상승으로 바뀔 때까지']] }, groups:[
    ['① VWT (거래량 가중 추세)', ['len', 'mult'], '쓰시던 VWT와 같은 기간 · 배수예요. 성적은 100 · 1.5로 잰 값이라 바꾸면 맞지 않아요. 원본이 기간만 바꿔 잰 평균 ("나눠서", 만들 때 쓴 33개 / 안 쓴 57개 코인): 50은 −0.02 / 0.00R, 80은 +0.11 / +0.16R, 100은 +0.14 / +0.18R, 120은 +0.14 / +0.15R, 150은 +0.13 / +0.14R, 200은 +0.03 / +0.04R. 배수는 1.25~2.0에서 비슷했어요.'],
    ['② 돈 관리', ['equity', 'riskN', 'fee', 'minUsd'], '이득이 작고 같은 날 여러 코인에서 함께 나오기도 해서 0.25%가 기본이에요. 원본이 주요 코인 18개를 전부 받았을 때(7년, "나눠서") 0.25%면 연 +3%에 최대 낙폭 6%, 0.5%면 +7%에 11%, 1%면 +14%에 22%였어요. 가장 나쁜 날은 8건에 −6.3R, 가장 긴 연속 손실은 10번이었어요.'],
    ['③ 타점', ['useS', 'exit'], '"나눠서"는 승률 59%, "크게"는 45~48%예요. "길게"는 익절가 없이 1시간봉 VWT가 다시 상승으로 바뀌는 봉의 종가에 정리해요 (손절은 그대로, 기한 10일). 평균은 가장 크지만 열 번에 일곱 번은 지고, 주요 코인 18개에서 가장 긴 연속 손실이 37번이었어요.'],
    ['④ 화면 · 알림', ['showTbl', 'bg', 'useAl', 'alMove'], '배경에 색이 있으면 이 코인의 4시간봉 VWT는 하락, BTC는 상승이라 숏을 받는 구간이에요. 이때 1시간봉 VWT가 하락으로 바뀌면 타점이 나와요. 선은 모양 설정에서 하나씩 끌 수 있어요.']] } };
DEFS.VWS.cat = '내 지표'; DEFS.VWS.desc = '1시간봉 전용 숏 타점 하나: BTC는 4시간봉 VWT가 상승인데 혼자 하락인 코인이 1시간봉에서 반등에 실패할 때. VWT 선(기준선 · 밴드)도 같이 그려서 VWT 지표 대신 이것 하나만 켜도 돼요';
LC.IND.META.VWS = [DEFS.VWS.cat, DEFS.VWS.desc];
Object.assign(LC.IND.GUIDE, {
  VWS:{ tf:'타점은 1시간봉 차트에서만 계산해요. 다른 봉에서는 VWT 선만 그려요. BTC 차트에서는 타점이 나오지 않아요.',
    col:[[UP, '초록 선 = VWT 상승, 빨간 선 = VWT 하락 (옅은 선 둘은 밴드)'], [DN, '옅은 빨강 배경 = 숏을 받는 구간 (이 코인 4시간봉 VWT 하락 · BTC 4시간봉 VWT 상승)'], [PK, '진분홍 라벨 = ▼ 약한 코인 숏 진입'], [GY, '회색 선 = 진입가'], [RD, '빨간 가로선 = 손절 (절반 익절 뒤에는 진입가)'], [AQ, '하늘색 선 = 다음 익절, 하늘색 라벨 = 절반 익절']],
    sig:'라벨이 뜨면 그 봉의 시가에 숏으로 들어가고 손절 · 익절 주문을 걸어요. "익절 50%"가 뜨면 절반을 정리하고 손절을 진입가로 옮겨요. 원본 백테스트 (BTC를 뺀 바이낸스 90개 코인, 2020년 1월 ~ 2026년 11월, 왕복 0.11% 뺌, "나눠서"): 만들 때 쓴 33개 코인 1,431건 승률 59%에 거래당 +0.14R, 안 쓴 57개 코인 2,189건 59%에 +0.18R, 주요 코인 18개 751건 57%에 +0.12R. 주요 코인 하나에 한 해 6번쯤이라 몇 주씩 조용한 것이 정상이에요. 이득이 작고(수수료와 미끄러짐이 0.25%면 +0.05~0.12R), 100가지쯤을 재 보고 고른 타점이라 실전은 이보다 낮게 봐야 해요. 알트가 강했던 2020~2021년에는 0 근처였고 주요 코인은 2021년에 −0.16R이었어요. 2026년 12월 1~20일에는 BTC 4시간봉 VWT가 내내 하락이라 타점이 한 번도 없어서, 새 자료로는 확인하지 못했어요. 라벨을 늦게 봐도 1~4시간까지는 결과가 비슷했어요. 과거 수치이며 투자 조언이 아니에요.',
    by:'업로드한 파인 스크립트 "통합 VWT 타점 v1"을 옮긴 것. 다른 통합 지표와는 따로 써요. 4시간봉 VWT는 원본처럼 1시간봉 넷을 묶어 직접 계산해요 (UTC 0 · 4 · 8 · 12 · 16 · 20시 시작). 원본은 차트의 첫 600봉에서 타점을 내지 않는데, 여기서는 차트 첫 봉 앞의 1시간봉 1,500개를 미리 받아 계산해서 보이는 곳 전부에 타점이 나와요. 진입과 손절 · 익절에 닿은 것은 바로, 봉 종가에 정리하는 것은 봉이 마감되면 알려요.' } });
if(LC.indPick){ LC.indPick.PRESETS.push({ name:'내 지표 · VWT 타점', desc:'알트코인 1시간봉에서 켜세요. VWT 선과, BTC는 강한데 혼자 약한 코인의 숏 타점.', builtin:true, inds:[{ key:'VOL' }, { key:'VWS' }] });
  const TG = LC.indPick.TAGS; ['내 지표', '타점', '숏', '추세', '통합'].forEach(k => { TG[k] = [...(TG[k] || []), 'VWS'] }) }
})();
