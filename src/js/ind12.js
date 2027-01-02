/* 내 지표: 추세 통합 보드 v2.0 (STB). 업로드된 파인 스크립트를 규칙 그대로 옮긴 것 (추세 스탠스 보드 v1.2의 다음 판).
   코인마다 지금 들고 있어야 할 양(기본 포지션 + 파동 타점)과 할 일을 표 하나로 보여 줘요. 바이낸스 무기한의 마감된 4시간봉만 써서, 어느 차트에 켜도 값이 같고 지난 표시가 안 바뀌어요.
   기본: 어제 일봉 종가가 30일 전 종가보다 높으면 롱, 낮으면 숏(스탠스). 매일 09:00(KST, UTC 0시)에 한 번만 바뀌어요. 바뀐 날은 정리만 하고 하루 쉬었다가 들어가요.
     크기 = 목표 변동성(연 20%) ÷ 그 코인의 30일 변동성(최대 3배) × 단계 배수 ÷ 코인 수. 단계는 초기(0~4일) 0.5 · 주력(5~14일) 1.5 · 성숙(15~44일) 1 · 노화(45일~) 0.5배. 들어가는 날과 전환 후 5·15·45일째에만 새로 정해요.
   타점: 4시간봉에서 스탠스와 같은 방향으로 ABC 조정이 끝난 자리. 토·일(UTC)에 마감한 봉은 건너뛰어요. 손절 = 조정 끝에서 0.2 ATR 바깥까지 거리의 1.5배, +1R이면 본절, 그 뒤로는 가장 좋았던 종가에서 3 ATR. 30봉(5일)이 지나면 정리.
     크기 = 타점 하나에 거는 위험(계좌의 0.25%) ÷ 처음 손절 폭.
   성적: 시작일 09:00에 기본 크기대로 맞추고 그 뒤로 할 일을 모두 따라 했을 때의 계좌 (하루 단위, 거래 금액의 0.045%를 뺌. 펀딩비는 안 뺌).
   계산은 네 조각이에요: unit 한 코인의 기본 포지션과 타점, todo 그 코인의 할 일, record 성적, board 그것을 모은 표 · 지금 차트의 표시 · 알림. 참고용이며 매매 권유가 아니에요. */
(() => {
const { DEFS } = LC.IND;
const GY = '#787b86', YL = '#f2c94c', OR = '#f9a825', LG = '#26a69a', SG = '#ef5350', BL = '#5b9cf6';
const SH = { kind:'shapes', key:'_sh', color: LG, color2: SG, name:'롱 색 / 숏 색' };
const COINS = ['BTC', 'ETH', 'SOL', 'ZEC', 'XRP', 'HYPE', 'NEAR', 'DOGE', 'BNB', '1000PEPE', 'ENA', 'SUI'], MAXC = 30;   /* 원본의 권장 12개 (지난 6개월 거래대금 순서. 2026-12-31 기준으로 다시 세어도 그대로예요) */
const SEC = { '1m':60, '3m':180, '5m':300, '15m':900, '30m':1800, '1h':3600, '2h':7200, '4h':14400, '6h':21600, '8h':28800, '12h':43200, '1d':86400 };
const DAY = 86400, H4 = 14400, COST = .00045, HOLD = 30, LATE = 12 * 3600;   /* COST = 거래 금액에서 빼는 수수료와 슬리피지, HOLD = 타점을 들고 가는 봉 수, LATE = 타점이 나온 지 이만큼 지나면 새로 안 들어가요 */
const fin = x => x != null && isFinite(x), dayOf = t => Math.floor(t / DAY);
const nf = (x, d) => { if(!fin(x)) return '-'; const s = String(+(+x).toFixed(d)); return s === '-0' ? '0' : s }, sgn = (x, d) => { const s = nf(Math.abs(x), d); return s === '-' || s === '0' ? s : (x > 0 ? '+' : '−') + s };
const price = x => fin(x) ? LC.fmtN(x, LC.autoPrec(x)) : '-', dirN = x => x > 0 ? '롱' : '숏';
const kst = t => new Date((t + 32400) * 1000), hh = t => String(kst(t).getUTCHours()).padStart(2, '0') + '시', md = t => `${kst(t).getUTCMonth() + 1}월 ${kst(t).getUTCDate()}일`;
const PH_NM = ['초기', '주력', '성숙', '노화'], PH_W = [.5, 1.5, 1, .5], phOf = ag => ag < 5 ? 0 : ag < 15 ? 1 : ag < 45 ? 2 : 3, nextAdj = ag => ag < 5 ? 5 : ag < 15 ? 15 : ag < 45 ? 45 : 0;

/* ── 한 코인의 계산 ── R 4시간봉(마지막은 진행 중인 봉), o 설정(optOf). 봉이 마감될 때마다 ① 사고 방지 손절 ② 열린 타점 ③ 새 타점 ④ 새 날이면 스탠스와 기본 크기, 이 순서로 한 번씩 봐요. 돌려주는 값:
   기본  s 스탠스(1 · -1 · 0 자료 부족) · ag 바뀐 뒤 날수 · mom 30일 등락 · vol 30일 변동성(연) · w 크기(계좌의 %, 숏은 −, 코인 수로 나누기 전) · w0 바뀌기 직전 크기(바뀐 때의 가격으로) · wx 바뀐 때의 가격 · wt 바뀐 시각 · es 사고 방지 손절가 · out 그 손절에 닿아 다음 전환까지 쉬는 중 · hit 마지막으로 바뀐 까닭이 그 손절 · sr 오늘 닿았으면 09:00부터 그때까지의 수익률
   타점  d 열린 타점의 방향(없으면 0) · e 진입가 · s0 처음 손절가 · sl 지금 손절가 · rk 1R · te 신호 봉이 마감된 시각 · nb 지난 봉 수 · mb 손절가를 옮긴 뒤 지난 봉 수 · last 마지막으로 끝난 타점 { d, R, t, why 1 손절선 · 2 30봉, w 처음 손절 폭 ÷ 진입가 }
   성적  rl 시작일 뒤 타점들의 손익 합(R, 비용 뺌) · cnt 열린 타점도 성적에 넣는지 · K 날마다 [새로 정한 크기(그대로면 null), 그날 수익률, 그날 09:00까지의 타점 손익]
   그 밖  tb 진행 중인 봉이 열린 시각 · px 그 종가 · c0 오늘 09:00 가격 · ref 내일 스탠스를 가르는 가격 */
function unit(R, o){
  const n = R.length, C = [], TR = [], pv = [], u = { s: 0, ag: 999, mom: NaN, vol: NaN, w: 0, w0: 0, wx: NaN, wt: 0, es: NaN, out: false, hit: false, sr: NaN, d: 0, e: NaN, s0: NaN, sl: NaN, rk: NaN, te: 0, nb: 0, mb: 999, last: null, rl: 0, cnt: false, K: [] };
  let atr = NaN, sum = 0, hi = 0, lo = 0, vE = NaN, ext = 0;   /* C 일봉 종가, TR 최근 14일의 하루 변동폭, vE 크기에 쓰는 변동성(다음 조정일까지 그대로), ext 타점이 나온 뒤 가장 좋았던 종가 */
  /* 고점(1) · 저점(-1)이 번갈아 나오는 목록: 같은 쪽이면 더 나간 값으로 바꾸고, 반대쪽이면 1 ATR 이상 움직인 것만 넣어요. 목록이 바뀌었으면 true */
  const put = (t, x) => { const l = pv[pv.length - 1]; if(l && l[0] === t){ if((x - l[1]) * t <= 0) return false; l[1] = x; return true } if(l && Math.abs(x - l[1]) < atr) return false; pv.push([t, x]); if(pv.length > 60) pv.shift(); return true };
  /* 좌우 4봉보다 높은 고점 · 낮은 저점: 왼쪽과는 같아도 되고 오른쪽과는 같으면 안 돼요 (파인의 pivothigh · pivotlow와 같게) */
  const piv = (j, f, t) => { const k = j - 4; if(k < 4) return NaN; const x = R[k][f]; for(let m = 1; m < 5; m++) if((R[k - m][f] - x) * t > 0 || (R[k + m][f] - x) * t >= 0) return NaN; return x };
  for(let j = 0; j < n - 1; j++){ const b = R[j], p = R[j - 1], next = R[j + 1].time, end = b.time + H4, x1 = b.close;
    const tr = p ? Math.max(b.high, p.close) - Math.min(b.low, p.close) : b.high - b.low; if(j < 14) sum += tr; atr = j < 13 ? NaN : j === 13 ? sum / 14 : (atr * 13 + tr) / 14;
    const d1 = !p || dayOf(p.time) !== dayOf(b.time); hi = d1 ? b.high : Math.max(hi, b.high); lo = d1 ? b.low : Math.min(lo, b.low);
    /* ① 사고 방지 손절: 봉 안에서 닿았으면 그 값에, 시가가 벌써 지나쳤으면 시가에 */
    if(u.w > 0 ? b.low <= u.es : u.w < 0 && b.high >= u.es){ const x = u.w > 0 ? Math.min(b.open, u.es) : Math.max(b.open, u.es); Object.assign(u, { w0: u.w * x / u.wx, w: 0, wx: x, wt: next, es: NaN, out: true, hit: true, sr: x / C[C.length - 1] - 1 }) }
    /* ② 열린 타점: 손절선, 본절과 추적, 30봉 */
    if(u.d){ const d = u.d; let x = NaN, why = 1; u.nb++; u.mb++;
      if((u.sl - (d > 0 ? b.low : b.high)) * d >= 0) x = (u.sl - b.open) * d > 0 ? b.open : u.sl;
      else { ext = d > 0 ? Math.max(ext, x1) : Math.min(ext, x1);
        if((ext - u.e) * d >= u.rk){ let s = ext - d * 3 * atr; if((u.e - s) * d > 0) s = u.e; if((s - u.sl) * d > 0){ u.sl = s; u.mb = 0 } }
        if(u.nb >= HOLD){ x = x1; why = 2 } }
      if(fin(x)){ const r = (x - u.e) * d / u.rk; u.last = { d, R: r, t: end, why, w: u.rk / u.e }; if(u.cnt) u.rl += r - COST * x / u.rk; u.d = 0; u.cnt = false } }
    /* ③ 새 타점: S-A-B-C 조정이 끝난 자리, 스탠스와 같은 방향만. 다음 목표(되돌림의 0.382 · 0.5)가 아직 남아 있어야 해요 */
    let ev = false; if(fin(atr)){ const h = piv(j, 'high', 1), l = piv(j, 'low', -1); if(fin(h)) ev = put(1, h); if(fin(l)) ev = put(-1, l) || ev }
    if(o.wave && ev && !u.d && pv.length > 4){ const [[, S], [, A], [, B], [t, E]] = pv.slice(-4), d = -t, a = Math.abs(S - A), br = Math.abs(B - A) / a, ra = Math.abs(B - E) / a, wd = new Date(end * 1000).getUTCDay();
      if(d === u.s && (d > 0 ? B < S && E < A : B > S && E > A) && ra >= .618 && ra <= 2.618 && br >= .236 && br <= .886 && !(o.dow && (wd === 0 || wd === 6))){
        const all = Math.abs(S - E), r0 = (x1 - (E - d * .2 * atr)) * d;
        if(r0 > 0 && (E + d * .382 * all - x1) * d > 0 && (E + d * .5 * all - x1) * d / r0 >= 1){ const rk = 1.5 * r0, s0 = x1 - d * rk; ext = x1; Object.assign(u, { d, e: x1, s0, sl: s0, rk, te: end, nb: 0, mb: 999, cnt: o.trk && end >= o.from }); if(u.cnt) u.rl -= COST * x1 / rk } } }
    /* ④ 새 날 (UTC 0시 = 한국 09:00) */
    if(dayOf(next) !== dayOf(b.time)){ const pc = C.length ? C[C.length - 1] : NaN; TR.push(fin(pc) ? Math.max(hi, pc) - Math.min(lo, pc) : hi - lo); if(TR.length > 14) TR.shift(); C.push(x1);
      const L = C.length; u.mom = L > o.mom ? x1 / C[L - 1 - o.mom] - 1 : NaN; const s = u.mom > 0 ? 1 : u.mom < 0 ? -1 : 0; if(s !== u.s) Object.assign(u, { s, ag: 0, out: false }); else if(u.ag < 999) u.ag++;
      u.vol = volOf(C); if(!o.adj || !fin(vE) || u.ag === o.wait || u.ag === 5 || u.ag === 15 || u.ag === 45) vE = u.vol;
      const w = u.s && u.ag >= o.wait && !u.out ? u.s * sizeOf(vE, phOf(u.ag), o) : 0, chg = w !== u.w;
      if(chg){ Object.assign(u, { w0: u.w ? u.w * x1 / u.wx : 0, w, wx: x1, wt: next, hit: false, es: o.es && w && TR.length === 14 ? x1 - u.s * 8 * TR.reduce((q, x) => q + x, 0) / 14 : NaN }); if(u.es <= 0) u.es = NaN }
      if(o.trk && next >= o.from){ const K = u.K, i = Math.round((next - o.from) / DAY), first = !K.length, cm = first ? 0 : u.rl + openR(u, x1); while(K.length < i) K.push([null, 0, cm]); if(i > 0) K[i - 1][1] = !fin(pc) ? 0 : fin(u.sr) ? u.sr : x1 / pc - 1; K.push([chg || first || fin(u.sr) ? u.w : null, 0, cm]) }
      u.sr = NaN } }
  const L = C.length; return Object.assign(u, { tb: n ? R[n - 1].time : 0, px: n ? R[n - 1].close : NaN, c0: L ? C[L - 1] : NaN, ref: L >= o.mom ? C[L - o.mom] : NaN }) }
/* 최근 30일 일간 수익률의 표준편차를 한 해치로 */
const volOf = C => { const n = C.length; if(n < 31) return NaN; let a = 0, q = 0; for(let k = n - 30; k < n; k++){ const r = C[k] / C[k - 1] - 1; a += r; q += r * r } return Math.sqrt((q - a * a / 30) / 29 * 365) };
const sizeOf = (vol, ph, o) => vol > 0 ? Math.min(o.tv / 100 / vol, 3) * (o.phW ? PH_W[ph] : 1) * 100 : 0;
const openR = (u, px) => u.d && u.cnt ? (px - u.e) * u.d / u.rk : 0;
/* 크기(계좌의 %, 숏은 −): 타점에 들어갈 때 · 끝난 타점이 정리되던 때 · 지금 거래소에 보여야 할 기본분과 타점분(들어간 뒤 움직인 가격까지) */
const waveW = (u, o) => u.d ? u.d * o.risk / (u.rk / u.e) : 0, endW = ({ d, R, w }, o) => d * o.risk / w * (1 + d * R * w), baseNow = (u, o, px) => u.w ? u.w / o.n * px / u.wx : 0, waveNow = (u, o, px) => u.d ? waveW(u, o) * px / u.e : 0;

/* ── 할 일 ── from(초) 뒤에 생긴 일을 생긴 순서대로. mv = 옮겨진 손절가도 넣을지, F = 크기를 글로 바꾸는 함수들.
   { k, L: [{ t 시각, m 글, tip 설명 }] }. k: 0 없음 · 1 확인만 · 2 크기 맞추기나 손절 옮기기 · 3 롱 진입 · 4 숏 진입 · 5 정리 */
function todo(u, o, from, mv, { num, dn }){
  const L = [], t0 = from - 60, add = (t, q, m, tip) => L.push({ t, q, m, tip }), w1 = u.w / o.n, w0 = u.w0 / o.n, es = fin(u.es) ? `, 기본 손절 ${price(u.es)}` : '', esT = es ? `\n기본분의 사고 방지 손절 주문을 ${price(u.es)}에 다시 걸어요 (감소 전용).` : ''; let k = 0;
  if(u.wt >= t0){ const more = Math.abs(w1) - Math.abs(w0);
    if(u.hit){ add(u.wt, 0, `기본 ${dn(w0)} 사고 방지 손절에 닿음 (체결 확인)`, '손절 주문이 체결됐는지만 확인하세요. 다음 전환까지 이 코인의 기본분은 쉬어요.'); k = 1 }
    else if(!w1){ add(u.wt, 0, `기본 ${dn(w0)} 정리${u.d ? ' (타점분은 그대로)' : ''}`, `${u.s ? `스탠스가 ${dirN(u.s)}으로 바뀌었어요.` : '어제 종가가 기준가와 같아 스탠스가 없어요.'}${u.d ? ' 타점으로 산 양은 그대로 둬요.' : ''}${u.s ? ` ${dirN(u.s)}은 바로 들어가지 않고, ${o.wait}일 뒤 09:00에도 그대로면 들어가요.` : ''}`); k = 5 }
    else if(!w0 || w0 * w1 < 0){ add(u.wt, 0, `기본 ${w0 ? `${dn(w0)} 정리하고 ` : ''}${dn(w1)} 진입${es ? ` (${es.slice(2)})` : ''}`, `${o.wait && !w0 ? `전환 뒤 ${o.wait}일 확인이 끝났어요.` : '스탠스가 바뀌었어요.'}${esT}`); k = w1 > 0 ? 3 : 4 }
    else { add(u.wt, 0, `기본 ${num(more)} ${more >= 0 ? '늘리기' : '줄이기'} (${dirN(w1)} ${num(w0)}에서 ${num(w1)}로${es})`, `전환 후 ${u.ag}일째라 크기를 새로 정하는 날이에요 (${PH_NM[phOf(u.ag)]} 단계).${esT}`); k = 2 } }
  const l = u.last; if(l && l.t >= t0){ if(l.why === 2){ add(l.t, 1, `타점 ${dn(endW(l, o))} 정리 (5일 지남, ${sgn(l.R, 2)}R)`, '시장가로 정리하고, 걸어 둔 손절 주문을 지우세요.'); k = 5 } else { add(l.t, 1, `타점 ${dirN(l.d)} 손절선에 닿음 (${sgn(l.R, 2)}R, 체결 확인)`, '손절 주문이 체결됐는지만 확인하세요.'); k = Math.max(k, 1) } }
  if(u.d && u.te >= t0){ add(u.te, 2, `타점 ${dn(waveW(u, o))} 진입 (진입가 ${price(u.e)} · 손절 ${price(u.sl)})`, '들어간 계약 수만큼 손절 주문을 걸어요 (감소 전용). 몇 시간 늦어도 같은 크기로 들어가고, 12시간이 넘었으면 따라 들어가지 말고 다음 타점을 기다리세요.'); if(k !== 5) k = u.d > 0 ? 3 : 4 }
  else if(mv && u.d && u.mb < 999){ const t = u.tb - u.mb * H4; if(t >= t0){ add(t, 2, `타점 손절을 ${price(u.sl)}로 옮기기`, '타점의 손절 주문을 옮겨요.'); k = Math.max(k, 2) } }
  return { k, L: L.sort((a, b) => a.t - b.t || a.q - b.q) } }

/* ── 성적 ── U = [{ u, px 지금 가격 }]. 하루씩 더하고 그 사이에는 계약 수를 고정해요. 아직 시작 전이면 null.
   { r 시작부터의 수익률, cur 고점 대비, dd 최대 낙폭, days 며칠째, t0 실제로 잰 첫날, late 받은 봉이 시작일까지 닿지 않았는지 } */
function record(U, o){ const L = U.filter(x => x.u.K.length); if(!L.length) return null;
  const days = Math.min(...L.map(x => x.u.K.length)), at = L.map(x => x.u.K.findIndex(k => k[0] != null)).filter(i => i >= 0), f0 = at.length ? Math.min(...at) : 0, W = L.map(() => 0); let eq = 1, top = 1, dd = 0;
  for(let i = 0; i < days; i++){ let g = 0; const r = L.map(({ u, px }, m) => { const [w, q, c] = u.K[i], nx = u.K[i + 1], y = nx ? q : fin(u.sr) ? u.sr : px / u.c0 - 1; if(w != null){ g -= Math.abs(w / o.n / 100 - W[m]) * COST; W[m] = w / o.n / 100 } g += W[m] * y + o.risk / 100 * ((nx ? nx[2] : u.rl + openR(u, px)) - c); return y });
    r.forEach((y, m) => { W[m] *= (1 + y) / (1 + g) }); eq *= 1 + g; top = Math.max(top, eq); dd = Math.max(dd, 1 - eq / top) }
  return { r: eq - 1, cur: eq / top - 1, dd, days: Math.max(days - f0, 1), t0: o.from + f0 * DAY, late: f0 > 0 } }

/* ── 설정 ── 코인 이름은 BTC, BTCUSDT, BINANCE:BTCUSDT.P 어느 쪽으로 적어도 돼요. 바이낸스에서 1,000개씩 묶은 코인(PEPE 등)은 1000을 붙여 줘요 */
const ticks = () => LC.app && LC.app.tickers && LC.app.tickers.futures || {};
const namesOf = (p, T = ticks()) => { const out = []; String(p.coins || '').toUpperCase().split(/[\s,]+/).forEach(x => { let b = x.replace(/^.*:/, '').replace(/USDT(\.P)?$/, '').replace(/[^A-Z0-9]/g, ''); if(b && !T[b + 'USDT'] && T['1000' + b + 'USDT']) b = '1000' + b; if(b && out.length < MAXC && !out.includes(b)) out.push(b) }); return out.length ? out : COINS };
const START = '2026-12-23', startOf = p => { const t = Date.parse(String(p.start || '') + 'T00:00:00Z') / 1000; return fin(t) ? t : Date.parse(START + 'T00:00:00Z') / 1000 };
const lim = (x, a, b, z) => Math.max(a, Math.min(b, fin(+x) ? +x : z)), on = x => +x !== 0;
const optOf = (p, n) => ({ n, mom: Math.round(lim(p.mom, 5, 200, 30)), wait: Math.round(lim(p.wait, 0, 3, 1)), tv: lim(p.tvol, 1, 100, 20), phW: on(p.phW), adj: on(p.adjOnly), es: on(p.useEs), wave: on(p.useWv), risk: lim(p.risk, .05, 5, .25), dow: on(p.useDow), trk: on(p.trk), from: startOf(p) });
/* 같은 봉으로 다시 계산하지 않게: 받은 봉 목록이 바뀔 때만 새로 셈해요 */
const UC = new WeakMap(), unitOf = (R, o, key) => { let m = UC.get(R); if(!m) UC.set(R, m = {}); return m[key] || (m[key] = unit(R, o)) };

/* ── 표 · 지금 차트 · 알림 ── */
/* 아직 안 온 코인이 있으면, 모두 온 뒤에 차트를 한 번만 다시 계산해요 (코인마다 따로 하면 차트의 다른 지표까지 열두 번 다시 계산하게 돼요) */
const WAIT = new WeakSet(), after = v => { if(!v || !v.updateInds || WAIT.has(v)) return; WAIT.add(v); LC.IND.histPending().then(() => { WAIT.delete(v); if(!v.dead) v.updateInds(true) }) };
/* 알림은 처음 나온 차트 봉에서만 내보내요 (봉이 바뀌어도 같은 일을 또 보내지 않게). 지표마다(설정 묶음 p) 따로 기억하고, 처음 만든 글을 그대로 써요 */
const SAID = new WeakMap(), once = (p, slot, nt, make) => { let m = SAID.get(p); if(!m || m.slot !== slot) SAID.set(p, m = { slot, at: new Map() }); make().forEach(e => { if(!m.at.has(e.id)) m.at.set(e.id, { nt, e }) }); return [...m.at.values()].filter(x => x.nt === nt && x.e.msg).map(x => x.e) };
const TONE = { 1: GY, 2: BL, 3: LG, 4: SG, 5: OR };
function board(c, p, st, v){
  const n = c.length, now = Date.now() / 1000, t4 = Math.floor(now / H4) * H4, S = { panel: [], boxes: [], lines: [], texts: [] }, P = S.panel, T = ticks(), known = Object.keys(T).length > 50, names = namesOf(p, T), o = optOf(p, names.length), key = JSON.stringify(o), acct = Math.max(0, +p.acct || 0), recH = lim(p.recH, 4, 24, 12);
  const num = x => { const a = Math.abs(x); return acct > 0 ? nf(acct * a / 100, acct * a >= 1e4 ? 0 : 1) + ' USDT' : nf(a, a < 1 ? 2 : 1) + '%' }, dn = x => x ? `${dirN(x)} ${num(x)}` : '0', F = { num, dn };
  /* 4시간봉 250일치. 성적 시작일이 더 앞이면 그 넉 달 전부터(500일까지). 새 4시간봉이 열리면 그 봉이 올 때까지 20초마다 다시 받아요 */
  const far = Math.max(now - 500 * DAY, Math.min(now - 240 * DAY, o.from - 120 * DAY)), span = LC.IND.span; let wait = false;
  const rows = names.map(b => { const s = b + 'USDT', tk = T[s]; if(known && !tk) return { b, none: true }; const R = span('futures', s, '4h', null, 1500, far, t4); if(!R){ wait = true; return { b } } if(!R.length) return { b, fail: true };
    if(span.miss('futures', s, '4h', far) && !span.fail('futures', s, '4h')) wait = true; const u = unitOf(R, o, key), px = tk && +tk.c > 0 ? +tk.c : u.px; if(!u.s && !u.d) return { b, none: true };
    const tm = px > u.ref ? 1 : px < u.ref ? -1 : 0; return { b, u, px, hold: !!u.s && u.ag < o.wait, tm, chg: !!u.s && !!tm && tm !== u.s, net: baseNow(u, o, px) + waveNow(u, o, px), now: todo(u, o, now - recH * 3600, true, F), day: todo(u, o, now - DAY, true, F) } });
  if(wait) after(v);
  const live = rows.filter(r => r.u), doing = live.filter(r => r.now.k > 1), names1 = k => rows.filter(r => r[k]).map(r => r.b).join(' · '), none = names1('none'), fail = names1('fail'), got = rows.filter(r => r.u || r.none || r.fail).length;
  /* 할 일이 있는 코인부터. 색은 최근 recH시간 안의 일, 회색은 확인만 하면 되거나 그보다 오래된 오늘 일 */
  P.push(['할 일', got < rows.length ? `코인 시세를 받는 중… (${got}/${rows.length})` : doing.length ? `${doing.map(r => r.b).join(' · ')} (${doing.length}개)` : live.length ? '없음 · 계약 수를 그대로 두세요' : '받은 시세가 없어요', doing.length ? YL : GY]);
  live.forEach(r => { const q = r.now.k ? r.now : r.day; let lt = 0; if(q.k) P.push(['▸ ' + r.b, q.L.map(x => { const s = (x.t === lt ? '' : hh(x.t) + ' ') + x.m; lt = x.t; return s }).join('\n') + (r.net ? `\n하고 나면 합계 ${dn(r.net)}` : '\n하고 나면 포지션 없음'), r.now.k ? TONE[r.now.k] : GY, q.L.map(x => `${hh(x.t)}: ${x.tip}`).join('\n') + thou(r.b)]) });
  let nL = 0, nS = 0, sum = 0, all = 0, nW = 0, lose = 0, x1 = 0, x2 = 0;
  rows.forEach(r => { const { b, u, px } = r; if(!u){ if(!r.none && !r.fail) P.push([b, '받는 중…', GY]); return }
    const ph = phOf(u.ag), w = u.w / o.n, R1 = u.d ? (px - u.e) * u.d / u.rk : 0; nL += r.net > 0; nS += r.net < 0; sum += r.net; all += Math.abs(r.net); { const q = r.net / 100 * (u.vol || 0); x1 += q; x2 += q * q } if(u.d){ nW++; lose += o.risk * Math.max(0, (u.e - u.sl) * u.d / u.rk) }
    if(on(p.only) && !r.day.k) return;
    const stage = !u.s ? '스탠스 없음' : `${dirN(u.s)} ${u.ag >= 999 ? '?' : u.ag}일 ${PH_NM[ph]}${ph === 1 ? '★' : ''}`, base = w ? `기본 ${num(w)}` : u.out ? '기본 손절됨, 다음 전환까지 쉼' : r.hold ? `대기, ${o.wait - u.ag}일 뒤에도 그대로면 ${num(sizeOf(u.vol, 0, o) / o.n)}쯤` : '기본 없음';
    const tip = [`${b}: 어제 일봉 종가가 ${o.mom}일 전보다 ${sgn(u.mom * 100, 1)}%, 내일을 가르는 기준가 ${price(u.ref)}, 30일 변동성 연 ${nf(u.vol * 100, 0)}%`, w ? `기본 ${dn(w)} = ${md(u.wt)} ${hh(u.wt)} 가격 ${price(u.wx)}에서 정한 크기${acct ? ` (약 ${qty(acct * Math.abs(w) / 100 / u.wx)})` : ''}${fin(u.es) ? `, 사고 방지 손절 ${price(u.es)}` : ''}${o.adj && u.ag < 999 ? nextAdj(u.ag) ? `\n다음에 크기를 정하는 날은 ${nextAdj(u.ag) - u.ag}일 뒤` : '\n스탠스가 바뀔 때까지 그대로' : ''}` : '', u.d ? `타점: ${md(u.te)} ${hh(u.te)} 마감 봉, 진입가 ${price(u.e)}, 처음 손절 ${price(u.s0)} (${nf(u.rk / u.e * 100, 2)}%)${acct ? `, 약 ${qty(acct * Math.abs(waveW(u, o)) / 100 / u.e)}` : ''}, ${HOLD - u.nb}봉 뒤 정리` : u.last ? `마지막 타점: ${dirN(u.last.d)} ${md(u.last.t)} ${hh(u.last.t)} 끝, ${sgn(u.last.R, 2)}R` : ''].filter(Boolean).join('\n') + thou(b);
    P.push([b, `${stage} · ${base} · 합계 ${r.net * u.s > 0 ? num(r.net) : dn(r.net)}${r.chg ? `\n⚠ 이대로 마감하면 내일 ${dirN(r.tm)} (기준가 ${price(u.ref)})` : ''}${u.d ? `\n타점 ${dn(waveW(u, o))} · 손절 ${price(u.sl)} · 지금 ${sgn(R1, 2)}R${now - u.te > LATE ? ' · 새로 들어가기엔 늦음' : ''}` : ''}`, r.chg ? OR : r.hold || !u.s ? GY : u.s > 0 ? LG : SG, tip]) });
  if(live.length){ const dayV = Math.sqrt((.6 * x1 * x1 + .4 * x2) / 365) * 100, Q = o.trk ? record(live, o) : null;
    P.push(['합계', `롱 ${nL} · 숏 ${nS} · 순 ${dn(sum)} · 총 ${num(all)}`, sum >= 0 ? LG : SG]); if(nW) P.push(['열린 타점', `${nW}개 · 모두 지금 손절가에 닿으면 계좌 ${sgn(-lose, 2)}%`, GY]);
    P.push(['하루 흔들림', `보통 ±${nf(dayV, 2)}%${acct ? ` (±${num(dayV)})` : ''} 안쪽`, GY, '지금 들고 있어야 할 것을 모두 들었을 때 계좌가 하루에 움직이는 폭을 어림한 값이에요. 과거에는 열흘 중 이레꼴로 이 안에 들었어요.']);
    if(o.trk) P.push(['성적', Q ? `${sgn(Q.r * 100, 2)}% (${Q.days}일째) · 고점 대비 ${sgn(Q.cur * 100, 2)}%${Q.late ? '\n받은 봉이 시작일까지 닿지 않아 처음 닿는 날부터 셌어요' : ''}${Q.cur * 100 <= -o.tv ? `\n⚠ 고점보다 ${nf(o.tv, 0)}% 넘게 줄었어요. 새로 들어가지 말고 점검하세요` : ''}` : `${md(o.from)} 09시부터 재요`, !Q ? GY : Q.cur * 100 <= -o.tv ? OR : Q.r >= 0 ? LG : SG, `${Q ? `${md(Q.t0)} 09시부터 쟀고, 그동안 가장 깊었던 낙폭은 ${sgn(-Q.dd * 100, 2)}%예요.\n` : ''}이 보드를 그대로 따랐을 때의 계좌예요. 수수료와 슬리피지 0.045%는 뺐고 펀딩비는 안 뺐어요. 실제 계좌가 이보다 뚜렷하게 나쁘면 빠뜨린 주문이나 크기 차이부터 확인하세요.`]) }
  if(fail) P.push(['못 받음', `${fail} (잠시 뒤 다시 받아요)`, OR]); if(none) P.push(['자료 없음', `${none} (상장한 지 ${o.mom + 1}일이 안 됐거나 바이낸스 무기한에 없는 이름)`, GY]);
  if(v && n) marks(c, p, o, v, S, now, live.find(r => v.market === 'futures' && r.b + 'USDT' === v.sym));
  /* 알림: 4시간봉이 마감되고 1분 뒤 모든 코인의 새 봉이 왔을 때 할 일을 한 번에 (5분이 지나면 온 코인부터, 나머지는 오는 대로. 30분이 지나면 안 보내요). 전환 예고는 08시에 한 번 */
  let evo = null; const nt = n ? c[n - 1].time : 0, say = (slot, head, make) => { const L = once(p, slot, nt, make); if(L.length) evo = { t: nt, head, sep: '\n', ev: L } }, age = now - t4, d0 = dayOf(now) * DAY;
  if(!wait && n && on(p.useAl) && age >= 60 && age <= 1800 && (age >= 300 || live.every(r => r.u.tb >= t4))) say('do' + t4, `통합 보드 ${hh(t4)} 할 일\n`, () => live.filter(r => r.u.tb >= t4).map(r => { const q = todo(r.u, o, t4, on(p.alStop), F); return { id: `${r.b}|${t4}`, up: null, msg: q.k ? `${r.b} ${q.L.map(x => x.m).join(' · ')}, 하고 나면 ${r.net ? '합계 ' + dn(r.net) : '포지션 없음'}` : '' } }));
  if(!wait && n && on(p.alPre) && now - d0 >= 82800 && now - d0 <= 84600) say('pre' + d0, '통합 보드 전환 예고: 지금 가격으로 09시에 마감하면\n', () => [{ id: 'pre|' + d0, up: null, msg: live.filter(r => r.chg).map(r => `${r.b} ${dirN(r.u.s)}에서 ${dirN(r.tm)}으로 (기준가 ${price(r.u.ref)}까지 ${sgn((r.u.ref / r.px - 1) * 100, 2)}%)`).join('\n') }]);
  return { x: [], _sh: S, _ev: null, _evo: evo, _st: { wait, t4, o, rows } } }
const qty = q => nf(q, q >= 100 ? 0 : q >= 1 ? 2 : 4) + '개', thou = b => /^1000/.test(b) ? `\n다른 거래소에서는 이름이 ${b.slice(4)}이고 가격이 1,000분의 1이에요. 가격은 1,000으로 나누고 수량은 1,000을 곱하세요.` : '';

/* 지금 차트: 스탠스 배경 · 기준선 · 전환과 확인 표시(그 코인의 일봉으로), 표에 있는 코인이면 열린 타점의 진입가와 손절가 */
function marks(c, p, o, v, S, now, row){
  const n = c.length, tL = c[n - 1].time, cs = SEC[v.tf]; if(!cs){ S.panel.push(['지금 차트', '일봉보다 큰 봉에서는 배경과 기준선을 그리지 않아요', GY]); return } if(v.market !== 'futures' && v.market !== 'spot') return;
  if(on(p.showTr) && row && row.u.d){ const { d, e, sl, te } = row.u; let i = n - 1; while(i > 0 && c[i].time > te) i--; const x = { t1: c[i].time, t2: tL + 6 * cs, end: true }; S.lines.push({ ...x, p: e, col: d > 0 ? 'u' : 'd', w: 1, dash: true, label: `타점 ${dirN(d)} 진입 ${price(e)}` }, { ...x, p: sl, col: OR, w: 2, label: `타점 손절 ${price(sl)}` }) }
  if(!on(p.showBg) && !on(p.showRef) && !on(p.showFlip)) return;
  const R = LC.IND.span(v.market, v.sym, '1d', v, 1000, c[0].time - (o.mom + 60) * DAY, dayOf(now) * DAY) || [], L = R.length - 1; if(L <= o.mom) return;   /* 마지막 일봉은 아직 진행 중이라 스탠스에 안 써요 */
  const C = R.slice(0, L).map(x => x.close), { s, age } = series(C, o.mom), at = new Map(R.map((x, i) => [x.time, i])); let k = 0;
  for(let t = dayOf(c[0].time) * DAY; t <= tL; t += DAY){ while(k < n - 1 && c[k].time < t) k++; const j = at.get(t); if(j == null) continue; const d = s[j], ag = age[j] == null ? 999 : age[j], x = { t1: Math.max(t, c[0].time), t2: t + DAY > tL ? null : t + DAY }, ref = C[j - o.mom], ph = phOf(ag);
    if(d && on(p.showBg)) S.boxes.push({ ...x, full: true, col: d > 0 ? 'u' : 'd', a: ag < o.wait ? .03 : ph === 1 ? .15 : ph === 2 ? .1 : .06 });
    if(fin(ref) && on(p.showRef)) S.lines.push({ ...x, p: ref, col: (j < L ? C[j] : c[n - 1].close) < ref ? 'd' : 'u', a: .65, w: 1 });
    const flip = d && s[j - 1] && d !== s[j - 1]; if(!on(p.showFlip) || !d || c[k].time < t || !(flip || (o.wait && ag === o.wait))) continue; const nm = dirN(d);
    S.texts.push({ time: c[k].time, price: d > 0 ? c[k].low : c[k].high, up: d < 0, col: 'w', bgc: d > 0 ? 'u' : 'd', bga: flip ? .75 : .45, text: flip ? nm + ' 스탠스' : '확인', tip: flip ? `스탠스 전환: 어제 일봉 종가가 ${o.mom}일 전보다 ${d > 0 ? '높아' : '낮아'}졌어요.\n반대 방향 기본분이 있으면 정리해요. ${o.wait ? `${nm}은 ${o.wait}일 뒤 09:00에도 그대로면 들어가요.` : `같은 날 ${nm}으로 들어가요.`}\n열린 타점은 원래 손절을 그대로 둬요.` : `확인 대기 끝: 전환 뒤 ${o.wait}일이 지나도 ${nm} 스탠스가 그대로라 기본 포지션에 들어가는 날이에요.\n크기는 표를 보세요.` }) } }

/* ── 예전 판(스탠스 보드 v1.2)의 셈 ── 파동 스윙 v4.2(js/ind6.js)의 기본 포지션이 써요. 날마다 스탠스와 나이: j번째 날(그날 09:00부터)의 스탠스 = C[j-1] ÷ C[j-1-n] - 1의 부호. j = C.length가 오늘. 위의 marks도 같이 써요 */
const series = (C, n) => { const N = C.length + 1, s = new Array(N).fill(0), age = new Array(N).fill(null);
  for(let j = n + 1; j < N; j++){ const m = C[j - 1] / C[j - 1 - n] - 1; s[j] = m > 0 ? 1 : m < 0 ? -1 : 0 }
  for(let j = 1; j < N; j++){ if(s[j] !== s[j - 1]) age[j] = 0; else if(age[j - 1] != null) age[j] = age[j - 1] + 1 }
  return { s, age } };
/* j번째 날에 쓰는 변동성: 전날까지 30일 일간 수익률 표준편차(모집단) × √365 */
const volAt = (C, j) => { const e = j - 1; if(e - 30 < 0) return null; let a = 0, q = 0; for(let k = e - 29; k <= e; k++){ const r = C[k] / C[k - 1] - 1; a += r; q += r * r } const m = a / 30; return Math.sqrt(Math.max(0, q / 30 - m * m)) * Math.sqrt(365) };
/* 크기를 새로 정하는 날(들어가는 날, 전환 후 5·15·45일째) 가운데 마지막 날의 변동성. 못 재면 오늘 변동성 */
const evAge = (ag, wait) => ag >= 45 ? 45 : ag >= 15 ? 15 : ag >= 5 ? 5 : wait;
const evVol = (C, j, ag, wait) => { const today = volAt(C, j); if(ag == null || ag >= 999 || ag < wait) return today; const x = volAt(C, j - (ag - evAge(ag, wait))); return x == null ? today : x };
/* 오늘 할 일: 정리(전환 날, 대기가 있을 때) · 대기 · 진입 · 조정 · 그대로 / 맞추기(매일 맞출 때) */
const actOf = (ag, wait, adj) => wait > 0 && ag === 0 ? '정리' : ag < wait ? '대기' : ag === wait ? '진입' : adj ? (ag === 5 || ag === 15 || ag === 45 ? '조정' : '그대로') : '맞추기';
LC.IND.STB_ = { series, volAt, evVol, actOf, phOf, PH_NM, unit, todo, record, optOf, namesOf, waveW, baseNow, waveNow, COINS };

/* 같은 봉이 움직이는 동안은 1~3초에 한 번만 다시 계산해요 (봉 · 설정 · 받은 자료가 바뀌면 바로) */
const calc = (c, p, st, v) => { const f = () => board(c, p, st, v); return v && v.updateInds && LC.IND.keep && c.length ? LC.IND.keep(v, ['STB', v.market, v.sym, v.tf, c.length, c[0].time, c[c.length - 1].time, LC.IND.histVer(), JSON.stringify(p)].join('|'), f) : f() };
const PARAMS = { coins: COINS.join(', '), acct:0, tvol:20, useEs:0, useWv:1, risk:.25, mom:30, wait:1, phW:1, adjOnly:1, useDow:1, only:0, recH:12, showBg:1, showRef:1, showFlip:1, showTr:1, useAl:1, alStop:0, alPre:0, trk:1, start: START };
DEFS.STB = { label:'추세 통합 보드 v2.0', overlay:true, params: PARAMS, colors:['rgba(0,0,0,0)'], series:[{ key:'x', type:'line', name:'' }], fill: SH, title:() => '통합 보드', calc, alert: () => null, minAll: 0, wide: true,
  labels:{ coins:'코인 목록 (쉼표로 구분, 30개까지)', acct:'계좌 금액 (USDT, 0이면 %로 표시)', tvol:'기본: 코인당 목표 변동성 (연 %)', useEs:'기본: 사고 방지 손절 쓰기 (일봉 ATR의 8배)', useWv:'파동 타점도 쓰기', risk:'타점 하나에 거는 위험 (계좌의 %)', mom:'추세 기간 (일)', wait:'전환 후 확인 대기', phW:'단계별 크기 조절 (초기 0.5 · 주력 1.5 · 성숙 1 · 노화 0.5배)', adjOnly:'크기는 바뀐 날에만 조정 (권장)', useDow:'타점: 토 · 일(UTC)에 마감한 봉은 건너뛰기', only:'24시간 안에 할 일이 있던 코인만 보기', recH:'몇 시간 안의 일을 색으로 강조할지',
    showBg:'스탠스 배경색 (단계별 진하기)', showRef:'기준선 (30일 전 일봉 종가)', showFlip:'전환 · 확인 표시', showTr:'열린 타점의 진입가 · 손절가 선', useAl:'할 일 알림 (⋯ 메뉴에서 알림을 켜 두세요)', alStop:'타점의 손절가가 옮겨졌을 때도 알림', alPre:'전환 예고 (오전 8시)', trk:'시작일부터 성적 재기', start:'시작일 (보드대로 들기 시작한 날)' },
  ui:{ bool:['useEs', 'useWv', 'phW', 'adjOnly', 'useDow', 'only', 'showBg', 'showRef', 'showFlip', 'showTr', 'useAl', 'alStop', 'alPre', 'trk'], text:['coins'], date:['start'], sel:{ wait:[0, 1, 2, 3].map(x => [x, x ? x + '일' : '없음']), recH:[4, 8, 12, 16, 20, 24].map(x => [x, x + '시간']) }, groups:[
    ['① 코인', ['coins'], '바이낸스 무기한 이름에서 USDT를 뺀 이름이에요. 처음 값은 지난 6개월 거래대금이 큰 순서로 12개(2026년 12월 31일 기준)이고, 한 해에 한 번 연초에 다시 고르면 돼요. 기본분의 크기는 목록의 코인 수로 나눠요. 원본의 과거 성적 (기본만, 연 수익률 / 최대 낙폭 / 샤프): 8개 18.7% / 16.8% / 1.19, 12개 18.0% / 14.9% / 1.23, 16개 17.3% / 12.8% / 1.24.'],
    ['② 크기', ['acct', 'tvol', 'useEs', 'useWv', 'risk'], '계좌 금액은 크기를 USDT로 보여 줄 때만 쓰고 이 브라우저에만 저장돼요. 목표 변동성을 2배로 하면 수익과 낙폭도 대략 2배예요 (40% = 연 36%, 낙폭 28%). 사고 방지 손절은 크기를 정한 날의 가격에서 일봉 ATR의 8배 떨어진 곳이고, 닿으면 다음 전환까지 그 코인의 기본분을 쉬어요. 과거에는 한 해에 한두 번 닿았고 성적은 그대로였지만, 한 코인이 하루에 낸 가장 큰 손실이 계좌의 3.4%에서 2.0%로 줄었어요. 타점 위험별 과거 성적 (기본과 같이, 연 수익률 / 최대 낙폭 / 샤프): 안 씀 18.0% / 14.9% / 1.23, 0.25% 23.6% / 17.2% / 1.37, 0.5% 29.0% / 20.3% / 1.42, 1% 39.6% / 27.0% / 1.40.'],
    ['③ 규칙 (그대로 두기를 권해요)', ['mom', 'wait', 'phW', 'adjOnly', 'useDow'], '추세 기간별 과거 성적 (기본만, 연 수익률 / 샤프): 15일 13.3% / 0.87, 20일 9.6% / 0.68, 25일 11.9% / 0.85, 30일 18.0% / 1.23, 35일 16.8% / 1.15, 40일 12.2% / 0.88, 45일 8.9% / 0.69. 30일에는 운도 섞여 있다고 적혀 있어요. 전환 바로 다음 날은 다시 뒤집히는 일이 많아 하루 쉬어요. 크기를 매일 다시 맞추면 잘 가는 포지션을 계속 깎게 돼서 과거 성적이 더 나빴어요 (연 13.7%, 샤프 1.02). 주말에는 타점이 약했어요 (한국 시간 토요일 09시부터 월요일 05시까지 마감한 봉).'],
    ['④ 표', ['only', 'recH'], '하루 두 번 본다면 12시간, 한 번 본다면 24시간으로 두세요. 그보다 오래된 오늘 일은 회색으로 남아요.'],
    ['⑤ 지금 차트', ['showBg', 'showRef', 'showFlip', 'showTr'], '초록 = 롱, 빨강 = 숏. 주력 단계가 가장 진해요. 오늘 일봉이 기준선 위에서 마감하면 내일 롱, 아래면 숏이에요. 파동 스윙과 같은 차트에 켜면 배경이 겹치니 한쪽만 켜세요.'],
    ['⑥ 알림', ['useAl', 'alStop', 'alPre'], '4시간봉이 마감되고 1분쯤 뒤에, 할 일이 있는 코인만 모아 한 번 알려요. 할 일이 없으면 울리지 않아요. 손절가 옮기기는 자주 울릴 수 있어 꺼 두었어요. 전환 예고는 지금 가격으로 마감하면 한 시간 뒤 09시에 스탠스가 바뀌는 코인을 미리 알려요.'],
    ['⑦ 실전 점검', ['trk', 'start'], '시작일 09시에 기본 크기대로 모두 맞췄다고 치고, 그 뒤에 나온 타점부터 세요. 실제로 시작한 날로 바꾸세요 (1년 3개월 전까지). 내 계좌와 견줘 빠뜨린 주문이 있는지 보려는 것이에요. 수수료와 슬리피지(거래 금액의 0.045%)는 뺐고 펀딩비는 안 뺐어요.']] },
  chips: ind => [{ k:'only', label: on(ind.params.only) ? '코인 모두 보기' : '할 일만 보기', tip:'24시간 안에 할 일이 있던 코인만 남기거나 모두 보여요. 합계와 성적은 늘 목록 전체로 계산해요' }],
  chip: (k, ind, v) => { ind.params.only = on(ind.params.only) ? 0 : 1; v.computeInd(ind, true); v.app.save() } };
/* 스탠스 보드 v1.2까지의 설정: 코인을 하나씩 고르던 칸을 목록 한 줄로. 처음 값 그대로였으면 새 권장 목록으로, 고쳐 썼으면 고른 코인을 그대로 둬요 */
const OLD = ['BTC', 'ETH', 'SOL', 'XRP', 'BNB', 'DOGE', 'ADA', 'LINK', 'AVAX', 'SUI', 'LTC', 'DOT', 'TRX', 'BCH', 'NEAR', 'AAVE'];
DEFS.STB.fixParams = (Q, saved) => { if('coins' in saved) return; const n = Math.round(lim(saved.nUse, 1, 16, 12)), L = OLD.slice(0, n).map((b, i) => String(saved['c' + (i + 1)] || b)); if(L.join() !== OLD.slice(0, 12).join()) Q.coins = [...new Set(L)].join(', '); Object.keys(Q).forEach(k => { if(!(k in PARAMS)) delete Q[k] }) };
DEFS.STB.cat = '내 지표'; DEFS.STB.desc = '코인 12개를 표 하나로: 30일 추세 방향(스탠스)으로 들고 가는 기본 포지션과 4시간봉 파동 타점을 합쳐, 지금 들고 있어야 할 양과 할 일을 보여 줘요. 하루 두 번 할 일만 하면 돼요. 할 일은 알림 하나로 모아 받을 수 있어요';
LC.IND.META.STB = [DEFS.STB.cat, DEFS.STB.desc];
Object.assign(LC.IND.GUIDE, {
  STB:{ tf:'어느 차트에 켜도 표의 값은 같아요 (코인마다 바이낸스 무기한 4시간봉을 따로 받아 계산해요). 스탠스는 매일 09시에 한 번, 타점은 4시간봉이 마감될 때 바뀌어요. 배경과 기준선은 일봉 이하 차트에서만 그려요.',
    col:[[OR, '주황 = 정리할 것이 있는 코인, 또는 ⚠ 이대로 마감하면 내일 바뀌는 코인'], [LG, '초록 = 롱 진입, 롱 스탠스 (배경은 주력 단계 ★가 가장 진함)'], [SG, '빨강 = 숏 진입, 숏 스탠스'], [BL, '파랑 = 크기 맞추기, 손절 옮기기'], [GY, '회색 = 확인만 하면 되거나 오래된 오늘 일, 전환 직후 대기 중인 코인']],
    sig:'쓰는 법: 처음 시작하는 날에 "기본" 크기대로 한 번 맞추고, 타점은 나온 지 12시간이 안 된 것만 따라 들어가요. 그 다음부터는 하루 두 번(09시와 21시쯤) 맨 위의 할 일만 하고 나머지는 계약 수를 그대로 둬요. 거래소에서는 기본분과 타점분이 한 포지션으로 합쳐져서 "합계"가 거래소에 보여야 할 양이에요. 손절 주문은 타점으로 산 계약 수만큼만 걸어요(감소 전용). 타점은 열 번 중 여섯 번이 손실이고 가끔 나오는 큰 타점이 이익을 만들어서, 골라 들어가지 말고 나오는 대로 같은 위험으로 들어가야 한대요. 원본 검증(그때그때 거래대금 상위 12개를 골랐다고 치고, 수수료 · 슬리피지 · 실제 펀딩비 차감, 2020년 2월 ~ 2026년 12월, 연 수익률 / 최대 낙폭 / 샤프): 기본만 18.0% / 14.9% / 1.23, 기본 + 타점 23.6% / 17.2% / 1.37. 규칙을 고를 때 과거를 봤기 때문에 앞으로의 기대치는 기본만 연 12 ~ 18%로 낮춰 잡고, 고점보다 20% 줄면 멈추고 점검하라고 적혀 있어요. 타점은 한 번도 안 쓴 코인 321개에서도 평균 +0.26R이었어요. 할 일은 한 주에 기본 14번, 타점 1번쯤이에요. 과거 수치이며 투자 조언이 아니에요.',
    by:'업로드한 파인 스크립트 "통합 보드 v2.0"(스탠스 보드의 다음 판)을 옮긴 것. 표 위치 · 글자 크기 설정은 이 사이트의 지표 표 자리를 그대로 써서 뺐어요. 원본은 4시간봉 3,000개로, 여기서는 1,500개(성적 시작일이 더 앞이면 그만큼 더)로 계산해요. 한 방향이 일곱 달 넘게 이어진 코인이 아니면 값이 같아요. 할 일 알림은 사이트가 열려 있을 때만 와요' } });
if(LC.indPick){ LC.indPick.PRESETS.push({ name:'내 지표 · 통합 보드', desc:'아무 차트에나 켜세요. 12코인의 기본 포지션 · 파동 타점 · 할 일을 표 하나로.', builtin:true, inds:[{ key:'STB' }] });
  const TG = LC.indPick.TAGS; ['내 지표', '추세', '스탠스', '파동', '통합', '포트폴리오', '비중'].forEach(k => { TG[k] = [...(TG[k] || []), 'STB'] }) }
})();
