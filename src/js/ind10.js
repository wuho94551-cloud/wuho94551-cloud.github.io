/* 내 지표: 박스 스윕 실패 숏 v2 (BSFS) · 박스 스윕 실패 롱 v2 (BSFL, 파일 아래쪽). 업로드된 파인 스크립트 두 개(전략판 v2 + 연구 스캐너)를 규칙 그대로 옮긴 것.
   1) 직전 N봉 박스 하단을 아래로 스윕 → 2) M봉 안에 종가로 박스 안 복귀 → 3) 복귀 후 K봉 안에 종가가 스윕 저점(또는 박스 하단) 아래로 마감 = 숏.
   손절 = 스윕 이후 최고가 + ATR×여유, 목표 = R 배수, 박스 길이 × N봉 지나면 시간 청산. 같은 봉에 손절·목표가 다 닿으면 손절로 쳐요.
   v2 (2026-12-12 재검증): 주말(UTC 토·일)에 마감된 봉의 신호는 진입하지 않아요(기본 켜짐, 끄면 v1과 같아요). 상태판에 평균 R · 최근 5건 합계 R · 지금 상태를 더했어요.
   진행 중인 마지막 봉은 계산에서 빼요(봉 마감 기준). 신호는 매매 권유가 아니에요. */
(() => {
const { DEFS } = LC.IND;
const GY = '#787b86', WH = '#e9ecf2', YL = '#FFD54F', MR = '#C62828', OR = '#FF9800', GR = '#00E676', RD = '#FF5252';
const SH = { kind:'shapes', key:'_sh', color:'#00E676', color2:'#FF5252', name:'롱 색 / 숏 색' };
const SEC = { '1m':60, '3m':180, '5m':300, '15m':900, '30m':1800, '1h':3600, '2h':7200, '4h':14400, '6h':21600, '8h':28800, '12h':43200, '1d':86400, '3d':259200, '1w':604800 };
const fin = x => x != null && isFinite(x);
const px = (x, v) => !fin(x) ? '-' : LC.fmtN ? LC.fmtN(x, v && v.prec != null ? v.prec : LC.autoPrec(x)) : String(x);
const nf = (x, d) => { if(!fin(x)) return '-'; const s = String(+(+x).toFixed(d)); return s === '-0' ? '0' : s };
const fR = x => !fin(x) ? '-' : (x >= 0 ? '+' : '') + nf(x, 2);
const fP = x => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x).toFixed(4)}%`;   /* 펀딩비 */
/* 파인 dayofweek(time_close, "UTC")가 토·일인지: 봉이 마감되는 시각(시작 + 봉 길이)의 UTC 요일 */
const wkAt = t => { const d = new Date(t * 1000).getUTCDay(); return d === 0 || d === 6 };
/* ta.atr(14) = RMA(TR) */
const atrOf = (c, p) => { const o = new Array(c.length).fill(null); let r = null, s = 0;
  for(let i = 0; i < c.length; i++){ const b = c[i], tr = i === 0 ? b.high - b.low : Math.max(b.high - b.low, Math.abs(b.high - c[i - 1].close), Math.abs(b.low - c[i - 1].close));
    if(r == null){ s += tr; if(i === p - 1){ r = s / p; o[i] = r } } else { r = (r * (p - 1) + tr) / p; o[i] = r } } return o };
/* 직전 bl봉(현재 봉 제외)의 최고가·최저가 = ta.highest(high, bl)[1] */
const boxOf = (c, bl) => { const n = c.length, top = new Array(n).fill(null), bot = new Array(n).fill(null), qh = [], ql = [];
  for(let i = 0; i < n; i++){ if(i >= bl){ top[i] = c[qh[0]].high; bot[i] = c[ql[0]].low }
    while(qh.length && c[qh[qh.length - 1]].high <= c[i].high) qh.pop(); qh.push(i); while(qh[0] <= i - bl) qh.shift();
    while(ql.length && c[ql[ql.length - 1]].low >= c[i].low) ql.pop(); ql.push(i); while(ql[0] <= i - bl) ql.shift() } return { top, bot } };
const emaOf = (c, p) => { const o = new Array(c.length).fill(null), k = 2 / (p + 1); let e = null, s = 0;
  for(let i = 0; i < c.length; i++){ const x = c[i].close; if(e == null){ s += x; if(i === p - 1){ e = s / p; o[i] = e } } else { e = x * k + e * (1 - k); o[i] = e } } return o };

/* 한 설정을 처음부터 끝(end, 마감된 봉까지)으로 돌려요.
   o.scan = 연구 스캐너 방식(포지션 중에는 셋업을 보지 않음), 아니면 전략판 방식(셋업은 계속 보고 진입만 포지션 없을 때).
   o.tgt: 0 = 박스 높이만큼 아래(측정 이동), 그 밖 = R 배수. o.wk = 주말에 마감된 봉의 신호는 진입하지 않고 skips에 남겨요 */
function sim(c, end, bl, trig, tgtR, o, atr){
  const { top, bot } = boxOf(c, bl), trades = [], skips = [];
  let phase = 0, aTop = null, aBot = null, ext = null, hi = null, aBar = 0, rBar = 0, pos = null;
  for(let i = 0; i <= end; i++){ const b = c[i];
    let r = null;
    if(pos){ let x = null, why = '';
      const risk = pos.stp - pos.ent, costR = pos.ent * o.cost / 100 / risk;
      if(i > pos.i){ if(b.high >= pos.stp){ x = pos.stp; why = '손절' } else if(b.low <= pos.tgt){ x = pos.tgt; why = '목표' } }
      if(x == null && o.hold > 0 && i - pos.i >= bl * o.hold){ x = b.close; why = '시간 청산' }
      if(x != null){ r = (pos.ent - x) / risk - costR; trades.push({ ...pos, j: i, x, r, why }); pos = null }
      if(o.scan) continue }
    let sig = false;
    if(phase === 1){ ext = Math.min(ext, b.low); hi = Math.max(hi, b.high);
      if(ext < aBot - o.dev * (aTop - aBot) || i - aBar >= o.recl) phase = 0; else if(b.close > aBot){ phase = 2; rBar = i } }
    else if(phase === 2){ hi = Math.max(hi, b.high); const failed = trig === 0 ? b.close < aBot : b.close < ext;
      if(failed){ sig = true; phase = 0 } else if(i - rBar > o.fail || b.close > aTop) phase = 0 }
    const t = top[i], d = bot[i];
    if(phase === 0 && !sig && !pos && t != null){ const bh = t - d, hp = bh / d * 100;
      if(hp >= o.minH && hp <= o.maxH && b.low < d && b.low >= d - o.dev * bh){ phase = 1; aTop = t; aBot = d; ext = b.low; hi = b.high; aBar = i; if(b.close > d){ phase = 2; rBar = i } } }
    if(sig && !pos && atr[i] != null && (!o.ema || b.close < o.ema[i])){
      if(o.wk && wkAt(b.time + o.sec)) skips.push({ i, hi });
      else { const s = hi + o.stopAtr * atr[i], rk = s - b.close, tg = tgtR === 0 ? b.close - (aTop - aBot) : b.close - tgtR * rk;
        if(rk > 0 && tg < b.close){ pos = { i, ent: b.close, stp: s, tgt: tg, aTop, aBot, aBar, ext, hi }; } } }
  }
  const live = phase ? { phase, aTop, aBot, ext, hi, aBar, rBar } : null;
  return { trades, pos, live, skips };
}
/* 끝난 거래를 공통 모양으로 (지난 성적용, js/sighist.js): t0 신호 봉 · t 끝난 봉 · e 진입가 · rk 손절 폭 · g 수수료를 빼기 전 R · tp 목표. cost = 이 거래들의 r에서 이미 뺀 왕복 비용(%)
   4시간봉 숏처럼 손절을 옮긴 거래는 mv 옮긴 봉, 한 번 더 얹었으면 ad 얹은 가격 (g에는 얹은 물량의 손익까지 들어 있어요) */
const extra = (t, T) => ({ ...(t.mv ? { mv: T[t.mv] } : {}), ...(t.ad != null ? { ad: t.ad } : {}) });
const histOf = (tr, T, d, cost) => tr.map(t => { const rk = t.rk || Math.abs(t.stp - t.ent); return { t0: T[t.i], t: T[t.j], d, e: t.ent, rk, g: t.r + (t.ent + (t.ad || 0)) * cost / 100 / rk, tp: t.tgt, ...extra(t, T), ...(t.ad != null ? { nm: '추가', x: t.x } : {}) } });   /* x = 끝난 가격 */
/* 지금 들고 있는 거래를 공통 모양으로 ("내가 든 것"용, js/held.js. 지표마다 같은 모양의 _open()이 있어요):
     t0 신호 봉 · d 방향 · e 진입가 · rk 처음 손절 폭 · sl 지금 손절 · tp 다음 목표(없으면 null) · f 그 목표에서 처음 물량의 얼마를 파는지(rem만큼이면 전부) · ns 그 뒤 손절(그대로면 null) ·
     st 익절 단계 · rem 남은 물량 · got 이미 챙긴 R(수수료 전) · end 이때까지 안 끝나면 시장가로 정리하는 시각(초) · cl 봉 종가가 이 선을 넘으면 정리(돌파) · nw 손절은 봉이 끝난 뒤에 옮김 · nm 종류 ·
     mv 손절을 옮긴 봉 · ad 처음과 같은 물량을 한 번 더 얹은 가격 (박스 스윕 4시간봉 숏만) */
const openOf = (P, T, d, sec, hold) => P ? [{ t0: T[P.i], d, e: P.ent, rk: P.rk || Math.abs(P.stp - P.ent), sl: P.stp, tp: P.tgt, f: 1, ns: null, st: 0, rem: 1, got: 0, end: hold > 0 ? T[P.i] + (hold + 1) * sec : null, nm: '', ...extra(P, T) }] : [];
const stats = (tr, split) => { const a = { n: 0, w: 0, s: 0, ni: 0, wi: 0, si: 0 };
  tr.forEach(t => { a.n++; a.s += t.r; if(t.r > 0) a.w++; if(t.i < split){ a.ni++; a.si += t.r; if(t.r > 0) a.wi++ } }); return a };

/* ── 시장 펀딩비 ── 아래 4시간봉 숏이 써요: 12개 코인의 최근 3일(4시간봉 18개) 평균 펀딩비 가운데 값(%). 0 이하면 이미 숏이 몰린 시장이라 새 숏을 쉬어요.
   봉마다의 펀딩비 = 그 봉이 마감되기 전에 마지막으로 정산된 값이라, 한번 정해진 값은 나중에 바뀌지 않아요. 원본은 트레이딩뷰의 펀딩비 종목을 봐서, 0에 아주 가까울 때는 판단이 다를 수 있어요 */
const FC = ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'BNB', 'ADA', 'LINK', 'AVAX', 'ZEC', '1000PEPE', 'SUI'].map(b => b + 'USDT'), FN = 18, H4 = 14400;
/* R = 코인마다 정산 기록 [[정산 시각(1970년부터 센 시간), 펀딩비 × 1억]] (오래된 것부터), t0 = 첫 4시간봉이 열린 때(초), n = 봉 수. 봉마다 가운데 값(%). 기록이 18봉이 안 되는 코인은 빼고 세고, 셀 코인이 없으면 null.
   더하기는 정수로 해요 (0과 견주는 값이라 소수 오차가 끼면 안 돼서) */
const fundMed = (R, t0, n) => { const S = R.map(r => { const o = [], q = []; let j = 0, v = null, s = 0;
    for(let k = 1 - FN; k < n; k++){ const e = (t0 + (k + 1) * H4) / 3600; while(j < r.length && r[j][0] < e) v = r[j++][1]; if(v != null){ q.push(v); s += v; if(q.length > FN) s -= q.shift() } if(k >= 0) o.push(q.length === FN ? s : null) } return o });
  return Array.from({ length: n }, (_, k) => { const u = S.map(o => o[k]).filter(x => x != null).sort((a, b) => a - b), m = u.length; return m ? (u[(m - 1) >> 1] + u[m >> 1]) / 2 / FN / 1e6 : null }) };
/* 받아 두는 곳. 모든 화면이 같이 써요. from = 이때(초)부터의 기록이 있음, at = 마지막으로 받은 때, bad = 마지막으로 실패한 때(ms) */
const fund = LC.IND.fund = { coins: FC, med: fundMed, R: FC.map(() => []), from: Infinity, at: 0, bad: 0, pr: null, M: null,
  /* t에 열린 봉의 값이 정해졌는지. 정산은 잦아도 1시간마다라, 봉이 열리고 3시간 뒤까지 받았으면 그 봉의 마지막 정산까지 본 거예요 */
  known(t){ return t + 10860 <= this.at },
  has(from, to){ return Math.floor(from / H4) * H4 - 20 * H4 >= this.from && this.known(to) },   /* 앞의 20봉 = 18봉 평균 + 8시간마다 정산되는 코인의 직전 정산 */
  async page(s, a, b){ const o = []; for(let k = 0, st = a * 1000; k < 20; k++){ const r = await LC.getJSON(`${LC.EP.futures.rest}/fundingRate?symbol=${s}&startTime=${st}${b < Infinity ? `&endTime=${b * 1000 - 1}` : ''}&limit=1000`); r.forEach(x => o.push([Math.round(+x.fundingTime / 36e5), Math.round(+x.fundingRate * 1e8)])); if(r.length < 1000) break; st = +r[r.length - 1].fundingTime + 1 } return o },
  /* 받아 둔 구간의 앞뒤로 모자란 만큼만 받아요. 하나라도 못 받으면 아무것도 바꾸지 않고 오류를 내요 (코인이 빠진 가운데 값으로 판단하지 않게). 거래소에 없는 코인(400)만 빼고 세요 */
  async load(from){ const at = Date.now() / 1000, a = Math.min(this.from, Math.floor(from / H4) * H4 - 20 * H4), R0 = this.R, f0 = this.from, get = (...q) => this.page(...q).catch(e => { if(e && e.message === '400') return []; throw e });
    const R = await Promise.all(FC.map(async (s, i) => { const r = R0[i], L = r.length ? r[r.length - 1][0] : 0, old = L && a < f0 ? await get(s, a, f0) : [], nw = await get(s, L ? L * 3600 + 60 : a, Infinity); return [...old, ...r, ...nw.filter(x => x[0] > L)] })); this.R = R; this.from = a; this.at = at; this.M = null },
  /* from에 열린 봉부터 to에 열린 봉까지 다 받을 때까지 기다려요 (스캐너 · 내가 든 것 · 성적 계산). 못 받으면 오류 */
  async ready(from, to = Math.floor(Date.now() / 1000 / H4) * H4 - H4){ for(let k = 0; k < 4 && !this.has(from, to); k++){ if(!this.pr) this.pr = this.load(from).catch(e => { this.bad = Date.now(); throw e }).finally(() => { this.pr = null }); await this.pr } if(!this.has(from, to)) throw new Error('펀딩비를 못 받았어요') },
  /* 봉이 열린 때들(T)의 값. 받아 둔 구간 밖이거나 아직 정해지지 않은 봉은 null */
  row(T){ if(!this.at) return null; const t0 = this.from + 20 * H4, m = this.M || (this.M = fundMed(this.R, t0, Math.max(0, Math.floor((this.at - t0) / H4) + 1))); return T.map(t => { const x = m[Math.floor((t - t0) / H4)]; return x == null || !this.known(t) ? null : x }) },
  /* 기다릴 수 없는 곳(차트): 지금 아는 값을 주고, 모자라면 뒤에서 받은 다음 그 차트를 다시 그려요. 못 받았으면(bad) 1분 뒤에 다시 해 봐요 */
  peek(T, v){ const to = T[T.length - 2], ok = this.has(T[0], to), bad = !ok && Date.now() - this.bad < 6e4; if(!ok && !bad && v && !v._fund){ v._fund = true; const end = () => { v._fund = false; if(!v.dead && v.updateInds) v.updateInds(true) }; this.ready(T[0], to).then(end, end) } return { m: this.row(T), wait: !ok && !bad, bad } } };

/* ───────── 4시간봉 규칙 (숏 v5 · 롱 v3): 업로드된 "박스 스윕 실패 스캐너 v6 (4시간봉)"의 계산을 그대로 (매매 규칙은 스캐너 v5와 v6이 같아요) ─────────
   v2와 다른 점: 포지션이 있는 동안은 셋업을 보지 않고, 시가가 손절·목표를 넘어 열리면 그 시가로, 한 봉에 둘 다 닿으면 시가에서 가까운 쪽이 먼저.
   숏: 박스 1~12%, 4R (스캐너 v2에서 3R → 4R), 종가가 EMA200(직전 봉) + 3% 아래, 주말(UTC 토·일) 신호는 건너뜀 · 롱: 박스 1~15%, 2R, 종가가 EMA200 위.
   숏에 더해진 것 (스캐너 v5, 2026-12-25): ① o.mf = 봉마다의 시장 펀딩비. 신호 봉에서 0 이하면 들어가지 않아요 (모르면 쉬지 않아요). 이미 든 숏은 그대로 둬요
     ② 종가로 1.5R 넘게 벌면 한 번만 손절을 +0.5R 자리로 옮기고(mv = 그 봉), 그 종가가 2R 안이면 처음과 같은 수량을 더 얹어요(ad = 얹은 가격). o.add = 0이면 쓰지 않아요
   d = -1 숏, 1 롱 (롱은 가격을 뒤집어 같은 순서로). end = 마감된 마지막 봉. state = 그 봉의 상태: 0 없음, 1 스윕 발생, 2 준비, 3 보유, 4 방금 진입, 5 주말 건너뜀, 6 방금 추가, 7 펀딩비 건너뜀
   거래의 rk = 처음 손절 폭(1R), s0 = 처음 손절, stp = 지금 손절(끝난 거래면 끝날 때의 손절), r = 얹은 물량까지 더한 R */
const F4 = { bl: 48, dev: .5, recl: 3, fail: 12, stopAtr: .25, hold: 144, minH: 1, ema: 200, add: { at: 1.5, max: 2, sl: .5 }, S: { maxH: 12, rr: 4, buf: 3, wk: 1, add: 1 }, L: { maxH: 15, rr: 2, buf: 0, wk: 0, add: 0 } };
/* 진입가 e, 처음 손절 폭 rk인 숏이 종가 p로 마감했을 때: 아직 1.5R을 못 벌었으면 null, 벌었으면 { sl 옮길 손절, ad 얹는 가격 (2R을 넘겼으면 null) }. 거래마다 한 번만 */
const addAt = (e, rk, p) => { const A = F4.add; return e - p < A.at * rk ? null : { sl: e - A.sl * rk, ad: e - p <= A.max * rk ? p : null } };
function sim4(c, end, d, o, atr, ema){
  const R4 = d < 0 ? F4.S : F4.L, wk = o.wk == null ? R4.wk : o.wk, add = R4.add && o.add !== 0, mf = (d < 0 && o.mf) || [], cost = o.cost || 0, { top, bot } = boxOf(c, F4.bl), g = d < 0 ? 1 : -1, trades = [], skips = [];
  let phase = 0, aTop = 0, aBot = 0, ext = 0, opp = 0, aBar = 0, rBar = 0, pos = null, state = 0;
  for(let i = 0; i <= end; i++){ const b = c[i], O = g * b.open, H = d < 0 ? b.high : -b.low, L = d < 0 ? b.low : -b.high, C = g * b.close; let flat = !pos, sig = false, held = 3; state = 0;
    if(pos){ const { E, S, T, rk, A } = pos, sl = pos.mv ? '옮긴 손절' : '손절'; let x = null, why = '';
      if(O >= S || O <= T){ x = O; why = O >= S ? sl + ' (시가 갭)' : '목표 (시가 갭)' }
      else if(H >= S && L <= T){ if(H - O < O - L){ x = S; why = sl } else { x = T; why = '목표' } }
      else if(H >= S){ x = S; why = sl } else if(L <= T){ x = T; why = '목표' }
      if(x != null) flat = true; else if(i - pos.i >= F4.hold){ x = C; why = '시간 청산' }
      if(x != null){ trades.push({ ...pos, j: i, x: g * x, r: (E - x) / rk + (A == null ? 0 : (A - x) / rk) - (pos.ent + (pos.ad || 0)) * cost / 100 / rk, why }); pos = null }
      else { const q = add && !pos.mv ? addAt(E, rk, C) : null; if(q){ pos = { ...pos, S: q.sl, stp: g * q.sl, mv: i }; if(q.ad != null){ pos.A = q.ad; pos.ad = b.close; held = 6 } } } }
    if(flat){
      if(phase === 1){ ext = Math.min(ext, L); opp = Math.max(opp, H);
        if(ext < aBot - F4.dev * (aTop - aBot) || i - aBar >= F4.recl) phase = 0; else if(C > aBot){ phase = 2; rBar = i } }
      else if(phase === 2){ opp = Math.max(opp, H); if(C < ext){ sig = true; phase = 0 } else if(i - rBar > F4.fail || C > aTop) phase = 0 }
      if(phase === 0 && !sig && top[i] != null){ const t = d < 0 ? top[i] : -bot[i], m = d < 0 ? bot[i] : -top[i], bh = t - m, hp = bh / bot[i] * 100;
        if(hp >= F4.minH && hp <= R4.maxH && L < m && L >= m - F4.dev * bh){ phase = 1; aTop = t; aBot = m; ext = L; opp = H; aBar = i; if(C > m){ phase = 2; rBar = i } } } }
    if(sig && atr[i] != null){ const S = opp + F4.stopAtr * atr[i], rk = S - C, e = i > 0 ? ema[i - 1] : null, ok = fin(e) && (d < 0 ? b.close < e * (1 + R4.buf / 100) : b.close > e);
      if(rk > 0 && ok){
        if(wk && wkAt(b.time + o.sec)){ state = 5; skips.push({ i, hi: g * opp, lo: g * opp }) }
        else if(fin(mf[i]) && mf[i] <= 0){ state = 7; skips.push({ i, hi: g * opp, lo: g * opp, f: mf[i] }) }
        else { const T = C - R4.rr * rk; pos = { i, E: C, S, T, rk, ent: b.close, stp: g * S, s0: g * S, tgt: g * T, aTop: d < 0 ? aTop : -aBot, aBot: d < 0 ? aBot : -aTop, aBar, ext: g * ext, hi: g * opp, lo: g * opp }; state = 4 } } }
    if(state === 0) state = pos ? held : phase }
  const live = !pos && phase ? { phase, aTop: d < 0 ? aTop : -aBot, aBot: d < 0 ? aBot : -aTop, ext: g * ext, hi: g * opp, lo: g * opp, aBar, rBar } : null;
  return { trades, pos, live, skips, state, below: 0 } }
/* 스캐너 한 줄 (스캐너 v6): 마감된 봉의 상태에 지금 가격과 지금 시각(now, 초)을 겹쳐 읽어요. 늦게 봤을 때 아직 들어가도 되는지 = 신호 봉이 마감된 뒤 LATE4.h시간 안이고 신호가에서 손절 폭의 LATE4.r배 안 (0.1 단위로 반올림해서 비교).
   pr = 원본의 우선순위: 7 진입!, 추가!(방금 마감된 봉) · 6 진입 가능, 추가 가능 · 5 준비 · 4 이미 감, 밀림(시간 안이지만 가격이 벗어남) · 3 보유 · 2 진행 중인 봉에서 손절, 목표 닿음 · 1 주말, 펀딩비 건너뜀 · 0 없음 (스윕 중은 표 머리에)
   v4에서 더해진 것: 최근 8일 박스(hi · lo · pct), 코인 · 방향마다 신호가 나올 수 있는 가장 이른 마감 시각(soon), 정리 시한(dl), 끝난 거래(fin, 수수료를 뺀 R)
   v5에서 더해진 것: 시장 펀딩비(f, foff = 0 이하라 새 숏을 쉼), 추가 진입 줄(add. 숫자는 두 물량을 더한 R이고, 늦게 얹어도 되는지는 얹은 가격에서 재요), 옮긴 손절(pos.mv = 옮긴 봉, pos.ad = 얹은 가격)
   v6에서 더해진 것 (매매 규칙은 v5 그대로): 준비 줄의 brk = 지금 가격이 벌써 신호가를 넘어섬, ord = 자는 동안 걸어 둘 숏 예약 주문 { e 스톱 가격, s 손절, t 목표, rk 손절 폭 } (주말과 넘어선 가격은 없음), d60 = 최근 60일에 끝난 거래 [건수, 수수료를 뺀 R 합계] */
const LATE4 = { h: 12, r: .3 }, FEE4 = .0011, D60 = 360;   /* D60 = 60일의 4시간봉 수 */
/* 최근 48봉 박스가 기준(cap %)보다 넓을 때, 큰 봉이 박스 밖으로 빠져서 기준 안으로 들어오기까지 남은 봉 수 (0 = 지금도 기준 안). 앞으로 새 고점 · 저점이 없다고 친 가장 이른 때예요 */
const fitIn = (c, end, cap) => { if(end < F4.bl - 1) return 0; let hi = c[end].high, lo = c[end].low;
  for(let i = 0; i < F4.bl; i++){ const b = c[end - i]; hi = Math.max(hi, b.high); lo = Math.min(lo, b.low); if((hi - lo) / lo * 100 > cap) return F4.bl - i }
  return 0 };
/* 지금 장세에서 신호가 나올 수 있는 가장 이른 마감 시각: 스윕이 시작됐으면 다음 마감, 아니면 (박스가 줄어든 뒤) 스윕 봉과 실패 봉이 하나씩 더. 숏은 주말(UTC 토 · 일) 마감을 건너뛰어요 */
const soonest = (close, d, state, fit, sec) => { let t = close + (state === 1 || state === 2 ? 1 : fit + 2) * sec; if(d < 0) for(let i = 0; i < 12 && wkAt(t); i++) t += sec; return t };
function row4(c, sec = 14400, now = Date.now() / 1000, mf = fund.row(c.map(b => b.time))){
  const last = c.length - 1, end = last - 1, atr = atrOf(c, 14), ema = emaOf(c, F4.ema), em = ema[end], k = c[last], box = c.slice(Math.max(0, end - F4.bl + 1), end + 1), hi = Math.max(...box.map(b => b.high)), lo = Math.min(...box.map(b => b.low)), f1 = r => Math.abs(r) < .05 ? '0.0R' : (r > 0 ? '+' : '-') + Math.abs(r).toFixed(1) + 'R';
  const f = mf ? mf[end] : null, foff = fin(f) && f <= 0, near = x => Math.round(Math.abs(x) * 10) <= Math.round(LATE4.r * 10), young = i => now - (c[i].time + sec) <= LATE4.h * 3600;
  const one = d => { const X = sim4(c, end, d, { sec, mf }, atr, ema), off = d < 0 && foff, cap = (d < 0 ? F4.S : F4.L).maxH, lim = d < 0 ? em * (1 + F4.S.buf / 100) : em, allow = fin(em) && (d < 0 ? k.close < lim : k.close > lim) && !off, P = X.pos, s = X.state; let txt = allow ? '대기' : '쉬는 중', kind = allow ? 'wait' : 'rest', pr = 0, r = null, add = false, brk = false, ord = null;
    if(P){ const hS = d < 0 ? k.high >= P.stp : k.low <= P.stp, hT = d < 0 ? k.low <= P.tgt : k.high >= P.tgt, fresh = !P.mv && young(P.i), rA = P.ad == null ? null : (k.close - P.ad) * d / P.rk; r = (k.close - P.ent) * d / P.rk + (rA || 0);
      if(hS || hT){ txt = hS && hT ? '손절·목표 닿음' : hS ? '손절 닿음' : '목표 닿음'; kind = hS ? 'stop' : 'tgt'; pr = 2 }
      else if(rA != null && young(P.mv) && near(rA)){ txt = (s === 6 ? '추가! ' : '추가 가능 ') + f1(r); kind = s === 6 ? 'new' : 'late'; pr = s === 6 ? 7 : 6; add = true }
      else if(fresh && near(r)){ txt = (s === 4 ? '진입! ' : '진입 가능 ') + f1(r); kind = s === 4 ? 'new' : 'late'; pr = s === 4 ? 7 : 6 }
      else if(fresh){ txt = (r > 0 ? '이미 감 ' : '밀림 ') + f1(r); kind = 'gone'; pr = 4 }
      else { txt = '보유 ' + f1(r); kind = 'hold'; pr = 3 } }
    else if(s === 5 || s === 7){ txt = s === 5 ? '주말 건너뜀' : '펀딩비 건너뜀'; kind = s === 5 ? 'wk' : 'fr'; pr = 1 }
    else if(s === 2 && !off && (d < 0 ? X.live.ext < lim : X.live.ext > lim)){ const e = X.live.ext, sl = X.live.hi + F4.stopAtr * atr[end]; brk = d < 0 ? k.close < e : k.close > e; if(d < 0 && !brk && !wkAt(now)) ord = { e, s: sl, t: e - F4.S.rr * (sl - e), rk: sl - e };
      txt = brk ? '준비 (돌파 중)' : ord ? '준비 (예약 가능)' : '준비'; kind = 'ready'; pr = 5 }
    else if(s === 1 && allow){ txt = '스윕'; kind = 'sweep' }
    const fee = t => (t.ent + (t.ad || 0)) * FEE4 / t.rk, L6 = X.trades.filter(t => t.j > end - D60);
    return { d, txt, kind, pr, allow, off, add, brk, ord, d60: [L6.length, L6.reduce((a, t) => a + t.r - fee(t), 0)], now: r, lv: X.live ? X.live.ext : null, pos: P ? { e: P.ent, s: P.stp, t: P.tgt, at: c[P.i].time, i: P.i, rk: P.rk, ...extra(P, c.map(b => b.time)) } : null, st: s, cap, soon: soonest(c[end].time + sec, d, s, fitIn(c, end, cap), sec), dl: P && pr !== 2 ? c[P.i].time + (F4.hold + 1) * sec : null,
      fin: X.trades.map(t => ({ t0: c[t.i].time + sec, t: c[t.j].time + sec, r: t.r - fee(t) })), n: X.trades.length, w: X.trades.filter(t => t.r > 0).length, r: X.trades.reduce((a, t) => a + t.r, 0) } };
  return { S: one(-1), L: one(1), close: k.close, hi, lo, pct: (hi - lo) / lo * 100, dist: fin(em) ? (k.close / em - 1) * 100 : null, t: c[end].time, f, foff } }
/* hist · open: mf = 봉마다의 시장 펀딩비. 부르기 전에 fund.ready로 받아 두면 저절로 넣어요 */
const all4 = (c, sec, mf, f) => { const a = atrOf(c, 14), e = emaOf(c, F4.ema), T = c.map(b => b.time), m = mf || fund.row(T); return [-1, 1].flatMap(d => f(sim4(c, c.length - 2, d, { sec, mf: m }, a, e), T, d)) };
LC.IND.BS4 = { sim4, row4, addAt, F4, LATE: LATE4, fund, fP, since: Date.UTC(2026, 11, 24, 20) / 1000 /* 스캐너 v5 규칙을 고정한 때 (2026-12-25 5시, 한국) */, _ae: c => ({ a: atrOf(c, 14), e: emaOf(c, F4.ema) }),
  hist: (c, sec = 14400, mf) => all4(c, sec, mf, (X, T, d) => histOf(X.trades, T, d, 0)),
  open: (c, sec = 14400, mf) => all4(c, sec, mf, (X, T, d) => openOf(X.pos, T, d, sec, F4.hold)) };

function bsfs(c, p, st, v){
  const n = c.length, R = Math.round, sig = new Array(n).fill(0);
  if(n < 80) return { x: [], _sh:{ panel:[['상태', '봉이 모자라요', GY]] }, _sig: sig };
  const T = c.map(b => b.time), last = n - 1, end = last - 1, sec = SEC[v && v.tf] || (T[last] - T[last - 1]) || 60, tAt = k => k <= last ? T[Math.max(0, k)] : T[last] + (k - last) * sec;
  /* 4시간봉은 원본 최신 스캐너(v6)의 4시간봉 규칙(목표 4R, 시장 펀딩비, 추가 진입)으로 (설정에서 v2 규칙으로 되돌릴 수 있어요) */
  const h4 = sec === 14400 && +p.rule !== 1, bl = h4 ? F4.bl : Math.max(6, R(+p.boxLen)), trig = h4 ? 1 : +p.trig, rr = h4 ? F4.S.rr : +p.rr, atr = atrOf(c, 14);
  const o = { cost: +p.cost, minH: +p.minH, maxH: +p.maxH, dev: +p.dev, recl: Math.max(1, R(+p.recl)), fail: Math.max(1, R(+p.fail)), stopAtr: +p.stopAtr, hold: Math.max(0, R(+p.hold)), ema: h4 ? emaOf(c, F4.ema) : +p.useEma ? emaOf(c, Math.max(10, R(+p.emaLen))) : null, scan: false, wk: +p.skipWk ? 1 : 0, sec };
  if(h4) o.recl = F4.recl, o.fail = F4.fail;
  const FR = h4 && +p.useF ? fund.peek(T, v) : null, fNow = FR && FR.m ? FR.m[end] : null, fOff = fin(fNow) && fNow <= 0;
  const S = h4 ? sim4(c, end, -1, { wk: o.wk, sec, cost: o.cost, mf: FR && FR.m, add: +p.useA ? 1 : 0 }, atr, o.ema) : sim(c, end, bl, trig, rr, o, atr), tr = S.trades, boxes = [], lines = [], marks = [], texts = [], panel = [], paths = [];
  const shown = tr.concat(S.pos ? [S.pos] : []);
  shown.forEach(t => { sig[t.i] = -1 });
  if(+p.draw) shown.slice(-60).forEach(t => { const j = t.j != null ? t.j : last;
    boxes.push({ t1: T[Math.max(0, t.aBar - bl)], t2: T[t.i], hi: t.aTop, lo: t.aBot, col: MR, a: .1, border: true });
    lines.push({ t1: T[t.aBar], t2: T[t.i], p: t.ext, col: OR, a: .9, w: 1, dot: true });
    lines.push({ t1: T[t.i], t2: T[t.mv || j], p: t.mv ? t.s0 : t.stp, col: RD, a: .85, w: 1 }, { t1: T[t.i], t2: T[j], p: t.tgt, col: GR, a: .85, w: 1 });
    const mvT = !t.mv ? '' : t.ad != null ? `종가 ${px(t.ad, v)}에 처음과 같은 수량을 한 번 더 얹고, 두 물량 모두 손절을 ${px(t.stp, v)}로 옮김 (+0.5R 자리)` : `2R을 넘겨 마감해서 더 얹지 않고 손절만 ${px(t.stp, v)}로 옮김 (+0.5R 자리)`;
    const tip = `스윕 실패 숏\n진입 ${px(t.ent, v)} · 손절 ${px(t.mv ? t.s0 : t.stp, v)} · 목표 ${px(t.tgt, v)}${mvT && '\n' + mvT}` + (t.r != null ? `\n결과: ${t.why} ${fR(t.r)}R (${t.ad != null ? '두 물량 합, ' : ''}비용 차감)` : '\n진행 중');
    marks.push({ time: T[t.i], price: t.hi, d: -1, text: `숏 ${rr ? nf(rr, 1) + 'R' : '박스'}`, tip });
    if(t.mv){ lines.push({ t1: T[t.mv], t2: T[j], p: t.stp, col: RD, a: .85, w: 1 }); texts.push({ time: T[t.mv], price: c[t.mv].low, up: false, text: t.ad != null ? '추가' : '손절 옮김', col: YL, tip: mvT }) }
    if(t.r != null) texts.push({ time: T[j], price: t.mv ? t.x : t.r > 0 ? t.tgt : t.stp, up: t.r <= 0, text: fR(t.r) + 'R', col: t.r > 0 ? GR : RD, tip: `${t.why} · ${fR(t.r)}R` }) });
  if(+p.draw) S.skips.slice(-60).forEach(k => texts.push({ time: T[k.i], price: k.hi, up: true, text: k.f != null ? '펀딩비 건너뜀' : '주말 건너뜀', col: GY, a: .9, tip: k.f != null ? `스윕 실패 신호가 났지만 시장 펀딩비가 0 이하(${fP(k.f)})라 진입하지 않았어요. 이미 숏이 몰린 시장이라는 뜻이에요\n설정 → 4시간봉에서 끌 수 있어요` : '스윕 실패 신호가 났지만 주말(UTC 토·일)에 마감된 봉이라 진입하지 않았어요\n설정 → 3. 필터 · 표시에서 끌 수 있어요' }));
  if(S.live && +p.draw){ const L = S.live; boxes.push({ t1: T[Math.max(0, L.aBar - bl)], t2: tAt(last + 3), hi: L.aTop, lo: L.aBot, col: YL, a: .07, border: true, label: L.phase === 1 ? '스윕 중' : '복귀 · 실패 감시' });
    lines.push({ t1: T[L.aBar], t2: tAt(last + 3), p: L.ext, col: OR, a: .6, w: 1, dot: true, label: '스윕 저점 ' + px(L.ext, v) }) }
  if(o.ema) paths.push({ v: o.ema, col: '#9E9E9E', a: .6, w: 1 });
  /* 상태 · 성적 */
  const a = stats(tr, 0), gp = tr.filter(t => t.r > 0).reduce((s, t) => s + t.r, 0), gl = -tr.filter(t => t.r <= 0).reduce((s, t) => s + t.r, 0);
  let eq = 0, pk = 0, dd = 0; tr.forEach(t => { eq += t.r; pk = Math.max(pk, eq); dd = Math.max(dd, pk - eq) });
  const L = S.live, l5 = tr.slice(-5).reduce((s, t) => s + t.r, 0), wkN = S.skips.filter(k => k.f == null).length;
  /* 지금 = 파인 v2 표의 "지금" (숏 보유 중 / 주말 · 쉬는 중 / EMA 위 · 쉬는 중 / 숏 신호 대기) + 진행 중인 셋업 */
  const wkNow = !!o.wk && wkAt(T[last] + sec), emaUp = !!o.ema && fin(o.ema[last]) && c[last].close >= o.ema[last] * (h4 ? 1 + F4.S.buf / 100 : 1);
  const setTxt = !L ? '' : L.phase === 1 ? `하단 스윕 중 · ${o.recl - (end - L.aBar)}봉 안 복귀 필요` : `복귀함 · ${Math.max(0, o.fail - (end - L.rBar))}봉 안 ${px(trig ? L.ext : L.aBot, v)} 아래 마감이면 숏`;
  panel.push(['지금', S.pos ? `숏 보유 중${S.pos.ad != null ? ` · ${px(S.pos.ad, v)}에 한 번 더 얹음` : ''} · 손절 ${px(S.pos.stp, v)}${S.pos.mv ? ' (옮김)' : ''} · 목표 ${px(S.pos.tgt, v)}` : wkNow ? '주말 · 쉬는 중 (UTC 토·일 신호는 진입 안 해요)' + (setTxt && ' · ' + setTxt) : fOff ? '시장 펀딩비가 0 이하 · 새 숏은 쉬는 중' + (setTxt && ' · ' + setTxt) : emaUp ? (h4 ? 'EMA200 + 3% 위 · 쉬는 중' : 'EMA 위 · 쉬는 중') + (setTxt && ' · ' + setTxt) : setTxt || '숏 신호 대기 · 스윕 기다리는 중',
    S.pos ? 'd' : wkNow || emaUp || fOff ? GY : L ? YL : WH]);
  if(FR) panel.push(['시장 펀딩비', fin(fNow) ? `${fP(fNow)} · ${fOff ? '0 이하라 새 숏은 쉬어요' : '숏 가능'}` : FR.wait ? '받는 중이에요' : '받지 못해서 이 조건 없이 계산했어요', fOff || FR.bad ? OR : GY]);
  panel.push([`성적 (${bl}봉·${trig ? '저점이탈' : '박스이탈'}·${rr ? nf(rr, 1) + 'R' : '박스높이'})`, a.n ? `${a.n}회 · ${nf(a.w / a.n * 100, 0)}% · 합 ${fR(a.s)}R · PF ${gl > 0 ? nf(gp / gl, 2) : '-'} · 낙폭 ${nf(dd, 1)}R` : '아직 거래 없음', !a.n ? GY : a.s > 0 ? 'u' : 'd']);
  panel.push(['평균 · 최근 5건', a.n ? `평균 ${fR(a.s / a.n)}R · 최근 ${Math.min(5, a.n)}건 합 ${fR(l5)}R` : '아직 거래 없음', !a.n ? GY : l5 >= 0 ? 'u' : 'd']);
  panel.push(['계산', `종가 진입 · 같은 봉은 ${h4 ? '시가에서 가까운 쪽 먼저' : '손절'} · 비용 ${nf(o.cost, 2)}% · ` + (o.wk ? `주말 신호 ${wkN}번 건너뜀` : '주말도 진입') + (FR ? ` · 펀딩비로 ${S.skips.length - wkN}번 건너뜀` : ''), GY]);
  if(h4) panel.push(['규칙', `4시간봉 규칙 (스캐너 v6): 박스 1~12% · 4R · EMA200 + 3% 아래에서만${FR ? ' · 시장 펀딩비가 0보다 클 때만' : ''}${+p.useA ? ' · 1.5R 벌면 한 번 더 얹기' : ''}`, GY]);
  /* 연구 표: 박스 48·96·192봉 × 진입 기준 2 × 목표 3 = 18가지, 앞 구간에서 고르고 뒤 구간에서 확인 */
  if(+p.study && !+p.mini && !h4){ const split = Math.floor(last * Math.min(90, Math.max(20, +p.split)) / 100), oS = { ...o, ema: null, scan: true, wk: 0 };
    panel.push([`연구 표 (뒤 ${100 - R(+p.split)}% 확인)`, '전체 회·승률·평균R │ 뒤 회·평균R', GY]);
    [48, 96, 192].forEach(L2 => [0, 1].forEach(tg => [0, 2, 3].forEach(m => { const r = stats(sim(c, end, L2, tg, m, oS, atr).trades, split), no = r.n - r.ni, ao = no ? (r.s - r.si) / no : null;
      panel.push([`└ ${L2}·${tg ? '저점' : '박스'}·${m ? m + 'R' : '높이'}`, r.n ? `${r.n} · ${nf(r.w / r.n * 100, 0)}% · ${fR(r.s / r.n)} │ ${no} · ${fR(ao)}` : '거래 없음', ao == null ? GY : ao > 0 ? 'u' : 'd']) })));
    panel.push(['읽는 법', '저점=스윕저점 이탈 · 박스=하단 재이탈 · 높이=박스 높이 목표', GY]) }
  /* 방금 마감된 봉의 소식: 새 진입, 한 번 더 얹기, 손절 옮기기. 시장 펀딩비를 받는 중이면 쉬어야 할 신호일 수 있어서, 다 받고 다시 계산한 뒤에 알려요 */
  const Q = S.pos, ev = !Q ? '' : Q.i === end ? (FR && FR.wait ? '' : `스윕 실패 숏 · 진입 ${px(Q.ent, v)} 손절 ${px(Q.stp, v)} 목표 ${px(Q.tgt, v)}${FR && FR.bad ? ' · 시장 펀딩비는 확인하지 못했어요' : ''}`) : Q.mv !== end ? '' : Q.ad != null ? `스윕 실패 숏 추가 · ${px(Q.ad, v)}에 처음과 같은 수량을 한 번 더 · 두 물량 모두 손절 ${px(Q.stp, v)}` : `스윕 실패 숏 손절 옮기기 · ${px(Q.stp, v)} (+0.5R 자리)`;
  return { x: [], _sh:{ boxes, lines, marks: marks.slice(-200), texts: texts.slice(-200), panel, pl: { t: T, paths } }, _sig: sig,
    _ev: ev ? { t: T[end], up: false, msg: ev } : null,
    _hist: () => histOf(tr, T, -1, o.cost), _open: () => openOf(S.pos, T, -1, sec, h4 ? F4.hold : bl * o.hold),
    _st: { n: a.n, w: a.w, sumR: a.s, l5, wk: wkNow ? 1 : 0, skips: wkN, ...(FR ? { wait: FR.wait ? 1 : 0, f: fNow, fSkips: S.skips.length - wkN } : {}), last: tr.length ? { ent: tr[tr.length - 1].ent, stp: tr[tr.length - 1].stp, tgt: tr[tr.length - 1].tgt, i: tr[tr.length - 1].i } : null, pos: S.pos ? { ent: S.pos.ent, stp: S.pos.stp, tgt: S.pos.tgt } : null, phase: L ? L.phase : 0 } };
}

const evAlert = r => r && r._ev ? { t: r._ev.t, up: r._ev.up, msg: r._ev.msg } : null;
const chips = (ind) => [{ k:'more', label:'과거 더 보기', tip:'과거 봉을 더 불러와 성적과 연구 표를 더 길게 봐요' }, { k:'mini', label: +ind.params.mini ? '연구 표 펴기' : '연구 표 접기', tip:'18가지 설정 연구 표를 숨기거나 다시 보여요' }];
const chip = async (k, ind, v) => { if(k === 'mini'){ ind.params.mini = +ind.params.mini ? 0 : 1; v.computeInd(ind, true); v.renderLegendInds(); v.app.save(); return }
  if(k === 'more'){ if(v._moreBusy) return; v._moreBusy = true; LC.toast && LC.toast('과거 봉을 더 불러오는 중이에요…', '', 2500); try{ for(let i = 0; i < 2 && !v.noMore; i++) await v.loadMore() }catch(e){} v._moreBusy = false; v.chart.timeScale().scrollToRealTime(); LC.toast && LC.toast(`지금 ${v.candles.length.toLocaleString('en-US')}봉으로 다시 계산했어요`, '', 3000) } };
const P = { rule:0, useF:1, useA:1, boxLen:48, minH:1, maxH:8, dev:0.5, recl:3, fail:12, trig:1, rr:3, stopAtr:0.25, hold:3, cost:0.11, skipWk:1, useEma:0, emaLen:200, draw:1, study:1, split:60, mini:1 };
const LB = { rule:'4시간봉에서 쓸 규칙', useF:'시장 펀딩비가 0 이하면 새 숏 쉬기', useA:'숏이 1.5R 벌면 한 번 더 얹기', boxLen:'박스 길이 (봉)', minH:'박스 최소 높이 %', maxH:'박스 최대 높이 %', dev:'최대 스윕 깊이 (박스 높이 배수)', recl:'박스 복귀 허용 봉 수', fail:'복귀 실패 확인 봉 수', trig:'숏 진입 기준',
  rr:'목표', stopAtr:'손절 여유 (ATR 배수)', hold:'최대 보유 = 박스 길이 × N (0 = 무제한)', cost:'왕복 비용 %', skipWk:'주말 진입 건너뛰기 (UTC 토·일)', useEma:'추세 필터: 종가 < EMA일 때만 숏', emaLen:'EMA 길이',
  draw:'신호 박스 · 손절/목표 선 그리기', study:'연구 표 (18가지 설정 비교)', split:'연구 표 앞 구간 비율 %' };
DEFS.BSFS = { label:'박스 스윕 실패 숏 v2', overlay:true, params: P, labels: LB, colors:['rgba(0,0,0,0)'], series:[{ key:'x', type:'line', name:'' }], fill: SH, title:() => '스윕 실패 숏', calc: bsfs, alert: evAlert, minAll: 0,
  ui:{ bool:['useF', 'useA', 'skipWk', 'useEma', 'draw', 'study'], sel:{ rule:[[0, '4시간봉 규칙 (스캐너 v6)'], [1, 'v2 규칙 (아래 설정 그대로)']], trig:[[1, '스윕 저점 이탈'], [0, '박스 하단 재이탈']], rr:[[3, '3R'], [2, '2R'], [1.5, '1.5R'], [0, '박스 높이만큼 (측정 이동)']] },
    groups:[['4시간봉', ['rule', 'useF', 'useA'], '4시간봉 차트에서는 원본 최신 스캐너의 규칙(박스 1~12%, 4R, EMA200 + 3% 아래에서만)으로 계산해요. 시장 펀딩비는 12개 코인의 최근 3일 평균 가운데 값(바이낸스)이고, 0 이하면 이미 숏이 몰린 시장이라 새 숏을 쉬어요. 들고 있는 숏은 그대로 둬요. 한 번 더 얹기는 4시간봉 종가로 1.5R에서 2R을 벌고 있을 때 처음과 같은 수량을 한 번만 더하고, 두 물량 모두 손절을 +0.5R 자리로 옮기는 거예요. 2R을 넘겨 마감했으면 더 얹지 않고 손절만 옮겨요. 4시간봉에서는 비용 · 주말 건너뛰기 · 그리기 말고 아래 설정을 쓰지 않아요'], ['1. 셋업', ['boxLen', 'minH', 'maxH', 'dev', 'recl', 'fail', 'trig']],
      ['2. 청산', ['rr', 'stopAtr', 'hold', 'cost'], '손절 = 스윕 이후 최고가 + ATR(14)×여유. 같은 봉에 손절과 목표가 다 닿으면 손절로 쳐요'],
      ['3. 필터 · 표시', ['skipWk', 'useEma', 'emaLen', 'draw'], '주말 건너뛰기: 한국 시간 토요일 09:00부터 월요일 09:00 전까지 마감된 봉의 신호는 진입하지 않아요 (끄면 v1과 같아요). 12개 코인 재검증에서 주말 진입 평균이 1시간봉 -0.48R(평일 +0.38R), 15분봉 -0.10R(평일 +0.52R)이었어요. 다만 15분봉 최근 5주(11/6~)는 주말도 플러스라 확정된 사실은 아니에요. EMA 추세 필터는 재검증에서 효과가 확인되지 않아 기본은 꺼져 있어요'],
      ['4. 연구 표', ['study', 'split'], '박스 48·96·192봉 × 진입 기준 2가지 × 목표 3가지를 앞 구간에서 고르고 뒤 구간에서 확인해요. 연구 표는 추세 필터와 주말 건너뛰기 없이, 포지션 중엔 셋업을 보지 않는 원본 스캐너 방식으로 계산해요']], hide:['mini'] }, chips, chip };
DEFS.BSFS.cat = '내 지표'; DEFS.BSFS.desc = '박스 하단을 스윕하고 박스 안으로 복귀했다가 다시 무너지면(복귀 실패) 숏. 주말(UTC 토·일) 신호는 건너뛰어요. 손절·목표 선, 이 차트 성적(평균 R · 최근 5건), 18가지 설정 연구 표(앞 구간/뒤 구간) (15분·1시간봉)';
LC.IND.META.BSFS = [DEFS.BSFS.cat, DEFS.BSFS.desc];
Object.assign(LC.IND.GUIDE, {
  BSFS:{ tf:'15분봉 권장 (1시간봉도). 4시간봉에서는 원본 최신 스캐너(v6)의 규칙(박스 1~12%, 목표 4R, EMA200 + 3% 아래, 시장 펀딩비가 0보다 클 때만, 1.5R 벌면 한 번 더 얹기)으로 계산하고, 12코인을 한눈에 보는 표는 내 지표 스캐너의 "스윕4H" 탭에 있어요. 원본 메모: 연구 스캐너에서 BTC·ETH·SOL 15분봉과 BTC 1시간봉 모두 플러스였던 설정이 기본값(48봉 박스 · 스윕 저점 이탈 · 3R)이에요. 2026년 하락장(15분·1시간봉) 위주로 검증됐고, 4시간봉 2024-01~2025-06 구간은 손실이라 장세가 바뀌면 안 통할 수 있다고 적혀 있어요. 상태판의 "최근 5건"으로 요즘도 통하는지 보세요.',
    col:[[MR, '붉은 박스 = 신호가 난 박스 (직전 N봉 고가·저가)'], [OR, '주황 점선 = 스윕 저점'], [RD, '빨간 선 = 손절'], [GR, '초록 선 = 목표'], [YL, '노란 박스 = 지금 진행 중인 셋업'], [GY, '회색 "주말 건너뜀" · "펀딩비 건너뜀" = 주말에 마감된 봉이거나 시장 펀딩비가 0 이하라 진입하지 않은 신호'], [YL, '노란 "추가" = 처음과 같은 수량을 한 번 더 얹고 손절을 옮긴 봉 (4시간봉)']],
    sig:'1) 직전 박스 길이만큼의 봉으로 만든 박스 하단을 저가가 뚫되 박스 높이 × 최대 깊이 안쪽까지만 → 2) 정해진 봉 수 안에 종가로 박스 안 복귀 → 3) 복귀 뒤 정해진 봉 수 안에 종가가 스윕 저점(또는 박스 하단) 아래로 마감하면 그 봉 종가에 숏. 복귀 중 종가가 박스 상단 위로 가면 셋업이 취소돼요.',
    by:'업로드한 파인 스크립트 두 개(전략판 "박스 스윕 실패 숏 v2"와 연구 스캐너)를 하나로 합친 것. v2는 주말 진입 건너뛰기(기본 켜짐)와 평균 R · 최근 5건 · 지금 상태를 더했어요. 3R 목표, 본절 이동·분할 익절 없음, 48봉 박스, 스윕 저점 이탈, EMA 필터 꺼짐은 그대로예요(바꿔 본 변형은 기대값이 내려가거나 다른 코인에서 재현되지 않았대요). 전략판의 자금 관리(1회 리스크 %, 최대 레버리지)와 백테스트 시작일은 빼고 성적을 R로 보여 줘요' } });
if(LC.indPick){ LC.indPick.PRESETS.push({ name:'내 지표 · 스윕 실패 숏', desc:'15분봉에서 켜세요. 박스 하단 스윕 뒤 복귀 실패를 숏으로 (주말 신호는 건너뜀).', builtin:true, inds:[{ key:'VOL' }, { key:'BSFS' }] });
  const TG = LC.indPick.TAGS; ['내 지표', '스윕', '박스', '숏', '타점', '백테스트'].forEach(k => { TG[k] = [...(TG[k] || []), 'BSFS'] }) }
/* ───────── 박스 스윕 실패 롱 v2 (BSFL): 스윕 실패 숏을 위아래로 뒤집은 셋업 (상승장용, 4시간봉 전용) ─────────
   업로드된 파인 스크립트 두 개(전략판 "박스 스윕 실패 롱 v2" + "롱 셋업 스캐너 (MA200 필터)")를 규칙 그대로 옮긴 것.
   1) 직전 N봉 박스 상단을 위로 스윕 → 2) M봉 안에 종가로 박스 안 복귀 → 3) 복귀 후 K봉 안에 종가가 스윕 고점 위로 마감 = 롱.
   필터: 종가가 MA200 위일 때만 (기본 4시간봉 EMA, 마감된 직전 봉 값). 손절 = 스윕 이후 최저가 − ATR×여유, 목표 = R 배수(기본 2R). */
const X3 = LC.IND.ict3;
const TL = '#26A69A';
const smaOf = (c, p) => { const o = new Array(c.length).fill(null); let s = 0; for(let i = 0; i < c.length; i++){ s += c[i].close; if(i >= p) s -= c[i - p].close; if(i >= p - 1) o[i] = s / p } return o };
/* setup 1 = 리클레임 롱 (하단 스윕 뒤 박스 안 종가 복귀에 롱, 손절 = 스윕 저점 − ATR×여유)
   setup 2 = 실패 롱 (상단 스윕 → 박스 안 복귀 → 스윕 고점 위 마감에 롱, 손절 = 스윕 이후 최저가 − ATR×여유)
   o.scan = 롱 셋업 스캐너 방식(청산한 봉에서도 셋업을 보지 않음), 아니면 전략판 방식(손절·목표로 청산한 봉에서는 셋업을 봄).
   ma: 진입 봉 종가가 이 값 위일 때만 진입 (null이면 필터 없음). o.wk = 주말에 마감된 봉의 신호는 진입하지 않고 skips에 남겨요 */
function simL(c, end, setup, rr, o, atr, ma){
  const bl = o.bl, { top, bot } = boxOf(c, bl), trades = [], skips = [];
  let phase = 0, aTop = null, aBot = null, ext = null, opp = null, aBar = 0, rBar = 0, pos = null, below = 0;
  for(let i = 0; i <= end; i++){ const b = c[i];
    if(pos){ const risk = pos.ent - pos.stp, costR = pos.ent * o.cost / 100 / risk; let x = null, why = '';
      if(i > pos.i){ if(b.low <= pos.stp){ x = pos.stp; why = '손절' } else if(b.high >= pos.tgt){ x = pos.tgt; why = '목표' } else if(o.hold > 0 && i - pos.i >= bl * o.hold){ x = b.close; why = '시간 청산' } }
      if(x == null) continue;
      trades.push({ ...pos, j: i, x, r: (x - pos.ent) / risk - costR, why }); pos = null;
      if(o.scan || why === '시간 청산') continue }
    let sig = false; const t = top[i], d = bot[i];
    if(setup === 1){
      if(phase === 1){ ext = Math.min(ext, b.low); if(ext < aBot - o.dev * (aTop - aBot) || i - aBar >= o.recl) phase = 0; else if(b.close > aBot){ sig = true; phase = 0 } }
      if(phase === 0 && !sig && t != null){ const bh = t - d, hp = bh / d * 100;
        if(hp >= o.minH && hp <= o.maxH && b.low < d && b.low >= d - o.dev * bh){ phase = 1; aTop = t; aBot = d; ext = b.low; opp = b.low; aBar = i; if(b.close > d){ sig = true; phase = 0 } } } }
    else {
      if(phase === 1){ ext = Math.max(ext, b.high); opp = Math.min(opp, b.low);
        if(ext > aTop + o.dev * (aTop - aBot) || i - aBar >= o.recl) phase = 0; else if(b.close < aTop){ phase = 2; rBar = i } }
      else if(phase === 2){ opp = Math.min(opp, b.low); if(b.close > ext){ sig = true; phase = 0 } else if(i - rBar > o.fail || b.close < aBot) phase = 0 }
      if(phase === 0 && !sig && t != null){ const bh = t - d, hp = bh / d * 100;
        if(hp >= o.minH && hp <= o.maxH && b.high > t && b.high <= t + o.dev * bh){ phase = 1; aTop = t; aBot = d; ext = b.high; opp = b.low; aBar = i; if(b.close < t){ phase = 2; rBar = i } } } }
    if(!sig || atr[i] == null) continue;
    const lo = setup === 1 ? ext : opp;
    if(ma && !(fin(ma[i]) && b.close > ma[i])){ below++; continue }
    if(o.wk && wkAt(b.time + o.sec)){ skips.push({ i, lo }); continue }
    const s = lo - o.stopAtr * atr[i], rk = b.close - s;
    if(rk > 0) pos = { i, ent: b.close, stp: s, tgt: b.close + rr * rk, aTop, aBot, aBar, ext, lo } }
  const live = phase ? { phase, aTop, aBot, ext, lo: opp, aBar, rBar } : null;
  return { trades, pos, live, skips, below };
}
/* 상위 봉 MA: 마감된 직전 봉 값 (원본 request.security(..., ma[1], lookahead_on)). 차트 봉이 그보다 크면 차트 봉 MA */
const maOf = (c, tf, len, sma, cSec, v) => { const f = sma ? smaOf : emaOf, s = SEC[tf];
  if(!tf || !s || s < cSec || !X3) return { ma: f(c, len), wait: false, chart: true };
  if(s === cSec){ const m = f(c, len); return { ma: m.map((x, i) => i > 0 ? m[i - 1] : null), wait: false, chart: false } }   /* 같은 봉이면 직전 봉 값 (받을 것 없음) */
  const H = X3.htfBars(c, tf, cSec, v, 1000), hm = f(H.bars, len), hi = X3.prevIdx(H.bars, s, c);
  return { ma: Array.from(hi, j => j >= 0 && hm[j] != null ? hm[j] : null), wait: H.wait, chart: false } };

function bsfl(c, p, st, v){
  const n = c.length, R = Math.round, sig = new Array(n).fill(0);
  if(n < 80) return { x: [], _sh:{ panel:[['상태', '봉이 모자라요', GY]] }, _sig: sig };
  const T = c.map(b => b.time), last = n - 1, end = last - 1, sec = SEC[v && v.tf] || (T[last] - T[last - 1]) || 60, tAt = k => k <= last ? T[Math.max(0, k)] : T[last] + (k - last) * sec;
  const bl = Math.max(6, R(+p.boxLen)), rr = +p.rr > 0 ? +p.rr : 2, atr = atrOf(c, 14), maLen = Math.max(10, R(+p.maLen)), useMa = +p.useMa !== 0, tfM = { 240:'4h', 1440:'1d' }[R(+p.maTf)] || null;
  const M = maOf(c, tfM, maLen, +p.maType === 1, sec, v), maNm = (M.chart ? '차트' : tfM === '4h' ? '4시간' : '일봉') + ' ' + (+p.maType === 1 ? 'SMA' : 'EMA') + maLen;
  const o = { bl, cost: +p.cost, minH: +p.minH, maxH: +p.maxH, dev: +p.dev, recl: Math.max(1, R(+p.recl)), fail: Math.max(1, R(+p.fail)), stopAtr: +p.stopAtr, hold: Math.max(0, R(+p.hold)), scan: false, wk: +p.skipWk ? 1 : 0, sec };
  const S = simL(c, end, 2, rr, o, atr, useMa ? M.ma : null), tr = S.trades, boxes = [], lines = [], marks = [], texts = [], panel = [], paths = [];
  const shown = tr.concat(S.pos ? [S.pos] : []);
  shown.forEach(t => { sig[t.i] = 1 });
  if(+p.draw) shown.slice(-60).forEach(t => { const j = t.j != null ? t.j : last;
    boxes.push({ t1: T[Math.max(0, t.aBar - bl)], t2: T[t.i], hi: t.aTop, lo: t.aBot, col: TL, a: .12, border: true });
    lines.push({ t1: T[t.aBar], t2: T[t.i], p: t.ext, col: OR, a: .9, w: 1, dot: true });
    lines.push({ t1: T[t.i], t2: T[j], p: t.stp, col: RD, a: .85, w: 1 }, { t1: T[t.i], t2: T[j], p: t.tgt, col: GR, a: .85, w: 1 });
    const tip = `스윕 실패 롱\n진입 ${px(t.ent, v)} · 손절 ${px(t.stp, v)} · 목표 ${px(t.tgt, v)}` + (t.r != null ? `\n결과: ${t.why} ${fR(t.r)}R (비용 차감)` : '\n진행 중');
    marks.push({ time: T[t.i], price: t.lo, d: 1, text: `롱 ${nf(rr, 1)}R`, tip });
    if(t.r != null) texts.push({ time: T[j], price: t.r > 0 ? t.tgt : t.stp, up: t.r > 0, text: fR(t.r) + 'R', col: t.r > 0 ? GR : RD, tip: `${t.why} · ${fR(t.r)}R` }) });
  if(+p.draw) S.skips.slice(-60).forEach(k => texts.push({ time: T[k.i], price: k.lo, up: false, text: '주말 건너뜀', col: GY, a: .9, tip: '스윕 실패 롱 신호가 났지만 주말(UTC 토·일)에 마감된 봉이라 진입하지 않았어요\n설정 → 4. 필터 · 표시에서 끌 수 있어요' }));
  if(S.live && +p.draw){ const L = S.live; boxes.push({ t1: T[Math.max(0, L.aBar - bl)], t2: tAt(last + 3), hi: L.aTop, lo: L.aBot, col: YL, a: .07, border: true, label: L.phase === 1 ? '스윕 중' : '복귀 · 실패 감시' });
    lines.push({ t1: T[L.aBar], t2: tAt(last + 3), p: L.ext, col: OR, a: .6, w: 1, dot: true, label: '스윕 고점 ' + px(L.ext, v) }) }
  if(+p.showMa) paths.push({ v: M.ma, col: OR, a: .7, w: 2 });
  /* 상태 · 성적 (파인 v2 표: 거래 수 · 승률 · PF · 최대낙폭 · 평균 R · 최근 5건 · 지금) */
  const a = stats(tr, 0), gp = tr.filter(t => t.r > 0).reduce((s, t) => s + t.r, 0), gl = -tr.filter(t => t.r <= 0).reduce((s, t) => s + t.r, 0);
  let eq = 0, pk = 0, dd = 0; tr.forEach(t => { eq += t.r; pk = Math.max(pk, eq); dd = Math.max(dd, pk - eq) });
  const L = S.live, l5 = tr.slice(-5).reduce((s, t) => s + t.r, 0), tfOk = !v || !v.tf || v.tf === '4h';
  const wkNow = !!o.wk && wkAt(T[last] + sec), maNow = M.ma[last], below = useMa && !(fin(maNow) && c[last].close > maNow);
  const setTxt = !L ? '' : L.phase === 1 ? `상단 스윕 중 · ${o.recl - (end - L.aBar)}봉 안 복귀 필요` : `복귀함 · ${Math.max(0, o.fail - (end - L.rBar))}봉 안 ${px(L.ext, v)} 위 마감이면 롱`;
  if(!tfOk) panel.push(['분봉', `4시간봉 전용이에요 (원본 검증에서 1시간봉·15분봉은 MA 필터를 켜도 마이너스)`, YL]);
  panel.push(['지금', S.pos ? `롱 보유 중 · 손절 ${px(S.pos.stp, v)} · 목표 ${px(S.pos.tgt, v)}` : below ? (M.wait && !fin(maNow) ? 'MA 받는 중…' : 'MA 아래 · 쉬는 중') + (setTxt && ' · ' + setTxt) : wkNow ? '주말 · 쉬는 중 (UTC 토·일 신호는 진입 안 해요)' + (setTxt && ' · ' + setTxt) : setTxt || 'MA 위 · 롱 대기 · 스윕 기다리는 중',
    S.pos ? 'u' : below || wkNow ? GY : L ? YL : WH]);
  panel.push([`성적 (${bl}봉 · ${nf(rr, 1)}R · ${useMa ? maNm + ' 위' : 'MA 필터 없음'})`, a.n ? `${a.n}회 · ${nf(a.w / a.n * 100, 0)}% · 합 ${fR(a.s)}R · PF ${gl > 0 ? nf(gp / gl, 2) : '-'} · 낙폭 ${nf(dd, 1)}R` : '아직 거래 없음', !a.n ? GY : a.s > 0 ? 'u' : 'd']);
  panel.push(['평균 · 최근 5건', a.n ? `평균 ${fR(a.s / a.n)}R · 최근 ${Math.min(5, a.n)}건 합 ${fR(l5)}R` : '아직 거래 없음', !a.n ? GY : l5 >= 0 ? 'u' : 'd']);
  panel.push(['계산', `종가 진입 · 같은 봉은 손절 · 비용 ${nf(o.cost, 2)}% · ` + (o.wk ? `주말 신호 ${S.skips.length}번 건너뜀` : '주말도 진입') + (useMa ? ` · MA 아래 신호 ${S.below}번 건너뜀` : ''), GY]);
  /* 연구 표 (롱 셋업 스캐너): 리클레임 롱 · 실패 롱 × 필터 없음 · 차트 · 4시간 · 일봉 EMA × 2R · 3R = 16가지, 앞 구간에서 고르고 뒤 구간(청산 봉 기준)에서 확인 */
  if(+p.study && !+p.mini){ const split = Math.floor(last * Math.min(90, Math.max(20, +p.split)) / 100), oS = { ...o, scan: true, wk: 0, hold: Math.max(1, o.hold) };
    const MC = emaOf(c, maLen), M4 = maOf(c, '4h', maLen, false, sec, v).ma, MD = maOf(c, '1d', maLen, false, sec, v).ma, FL = [['필터없음', null], ['차트200↑', MC], ['4H200↑', M4], ['일봉200↑', MD]];
    panel.push([`연구 표 (뒤 ${100 - R(+p.split)}% 확인)`, '전체 회·승률·평균R │ 뒤 회·평균R', GY]);
    [[1, '리클레임롱'], [2, '실패롱']].forEach(([su, sn]) => FL.forEach(([fn, fm]) => [2, 3].forEach(m => { const t2 = simL(c, end, su, m, oS, atr, fm).trades; let nn = 0, w = 0, s = 0, no = 0, so = 0;
      t2.forEach(t => { nn++; s += t.r; if(t.r > 0) w++; if(t.j >= split){ no++; so += t.r } }); const ao = no ? so / no : null;
      panel.push([`└ ${sn}/${fn}/${m}R`, nn ? `${nn} · ${nf(w / nn * 100, 0)}% · ${fR(s / nn)} │ ${no} · ${fR(ao)}` : '거래 없음', ao == null ? GY : ao > 0 ? 'u' : 'd']) })));
    panel.push(['읽는 법', '리클레임롱 = 하단 스윕 뒤 박스 안 복귀 마감 · 실패롱 = 이 지표 · 200↑ = 진입 종가가 EMA200 위', GY]) }
  const ev = S.pos && S.pos.i === end ? S.pos : null;
  return { x: [], _sh:{ boxes, lines, marks: marks.slice(-200), texts: texts.slice(-200), panel, pl: { t: T, paths } }, _sig: sig,
    _ev: ev ? { t: T[end], up: true, msg: `스윕 실패 롱 · 진입 ${px(ev.ent, v)} 손절 ${px(ev.stp, v)} 목표 ${px(ev.tgt, v)}` } : null,
    _hist: () => histOf(tr, T, 1, o.cost), _open: () => openOf(S.pos, T, 1, sec, bl * o.hold),
    _st: { n: a.n, w: a.w, sumR: a.s, l5, wk: wkNow ? 1 : 0, skips: S.skips.length, below: S.below, ma: maNow, last: tr.length ? { ent: tr[tr.length - 1].ent, stp: tr[tr.length - 1].stp, tgt: tr[tr.length - 1].tgt, i: tr[tr.length - 1].i } : null, pos: S.pos ? { ent: S.pos.ent, stp: S.pos.stp, tgt: S.pos.tgt } : null, phase: L ? L.phase : 0 } };
}
const chipsL = (ind, v) => v && v.tf && v.tf !== '4h' ? [{ k:'tf:4h', label:'4시간봉으로 바꾸기', tip:'이 지표는 4시간봉 전용이에요', hot: true }] : [{ k:'more', label:'과거 더 보기', tip:'과거 봉을 더 불러와 성적과 연구 표를 더 길게 봐요' }, { k:'mini', label: +ind.params.mini ? '연구 표 펴기' : '연구 표 접기', tip:'롱 셋업 16가지 연구 표를 숨기거나 다시 보여요' }];
const chipL = async (k, ind, v) => { if(k.startsWith('tf:')){ v.setTf(k.slice(3)); v.app.syncHeader && v.app.syncHeader(); return } return chip(k, ind, v) };
const PL = { boxLen:48, minH:1, maxH:15, dev:0.5, recl:3, fail:12, useMa:1, maTf:240, maType:0, maLen:200, showMa:1, rr:2, stopAtr:0.25, hold:3, cost:0.11, skipWk:0, draw:1, study:1, split:60, mini:1 };
const LBL = { boxLen:'박스 길이 (봉)', minH:'박스 최소 높이 %', maxH:'박스 최대 높이 %', dev:'최대 스윕 깊이 (박스 높이 배수)', recl:'박스 복귀 허용 봉 수', fail:'복귀 실패 확인 봉 수',
  useMa:'MA 위에서만 롱', maTf:'MA 기준 봉', maType:'MA 종류', maLen:'MA 길이', showMa:'MA 선 표시', rr:'목표 R 배수', stopAtr:'손절 여유 (ATR 배수)', hold:'최대 보유 = 박스 길이 × N (0 = 무제한)', cost:'왕복 비용 %',
  skipWk:'주말 진입 건너뛰기 (UTC 토·일)', draw:'신호 박스 · 손절/목표 선 그리기', study:'연구 표 (롱 셋업 16가지 비교)', split:'연구 표 앞 구간 비율 %' };
DEFS.BSFL = { label:'박스 스윕 실패 롱 v2', overlay:true, params: PL, labels: LBL, colors:['rgba(0,0,0,0)'], series:[{ key:'x', type:'line', name:'' }], fill: SH, title:() => '스윕 실패 롱', calc: bsfl, alert: evAlert, minAll: 0,
  ui:{ bool:['useMa', 'showMa', 'skipWk', 'draw', 'study'], sel:{ maTf:[[240, '4시간봉'], [1440, '일봉'], [0, '차트 봉']], maType:[[0, 'EMA'], [1, 'SMA']] },
    groups:[['1. 셋업', ['boxLen', 'minH', 'maxH', 'dev', 'recl', 'fail']],
      ['2. 상승장 필터 (MA200)', ['useMa', 'maTf', 'maType', 'maLen', 'showMa'], '상위 봉 MA는 마감된 직전 봉 값을 써서 미래 참조가 없어요. 차트 봉이 MA 기준 봉보다 크면 차트 봉 MA를 써요'],
      ['3. 청산', ['rr', 'stopAtr', 'hold', 'cost'], '손절 = 스윕 이후 최저가 − ATR(14)×여유. 같은 봉에 손절과 목표가 다 닿으면 손절로 쳐요'],
      ['4. 필터 · 표시', ['skipWk', 'draw'], '주말 건너뛰기는 기본 꺼짐: 12개 코인 4시간봉 합산은 주말 진입 평균 -0.01R, 평일 +0.48R이었지만 BTC·ETH는 켜면 오히려 수익이 줄었대요 (BTC +13.6% → +7.9%)'],
      ['5. 연구 표', ['study', 'split'], '롱 셋업 스캐너(MA200 필터) 원본: 리클레임 롱(하단 스윕 뒤 박스 안 복귀 마감) · 실패 롱(이 지표) × 필터 없음 · 차트 EMA · 4시간 EMA · 일봉 EMA × 2R · 3R을 앞 구간에서 고르고 뒤 구간에서 확인해요. 포지션 중엔 셋업을 보지 않는 스캐너 방식이고 주말 건너뛰기는 없어요']], hide:['mini'] }, chips: chipsL, chip: chipL };
DEFS.BSFL.cat = '내 지표'; DEFS.BSFL.desc = '박스 상단을 스윕하고 박스 안으로 복귀했다가 다시 스윕 고점 위로 마감하면(하락 시도 실패) 롱. 4시간 EMA200 위에서만. 손절·목표 선, 이 차트 성적(평균 R · 최근 5건), 롱 셋업 16가지 연구 표 (4시간봉 전용)';
LC.IND.META.BSFL = [DEFS.BSFL.cat, DEFS.BSFL.desc];
Object.assign(LC.IND.GUIDE, {
  BSFL:{ tf:'4시간봉 전용. 원본 검증: 12개 코인 4시간봉 2024-01~2026-12에서 거래당 평균 +0.43R (194건, 4개 묶음 모두 플러스). 1시간봉·15분봉(2026년)은 MA 필터를 켜도 마이너스였어요 (BTC 1시간봉 -9.1%, 15분봉 -4.3%). 상태판의 "최근 5건"으로 요즘도 통하는지 보세요.',
    col:[[TL, '청록 박스 = 신호가 난 박스 (직전 N봉 고가·저가)'], [OR, '주황 점선 = 스윕 고점, 주황 선 = MA200'], [RD, '빨간 선 = 손절'], [GR, '초록 선 = 목표'], [YL, '노란 박스 = 지금 진행 중인 셋업'], [GY, '회색 "주말 건너뜀" = 주말에 마감된 봉이라 진입하지 않은 신호 (설정에서 켰을 때)']],
    sig:'1) 직전 박스 길이만큼의 봉으로 만든 박스 상단을 고가가 뚫되 박스 높이 × 최대 깊이 안쪽까지만 (고점 돌파 매수와 숏 손절을 털어냄) → 2) 정해진 봉 수 안에 종가로 박스 안 복귀 (숏이 들어오는 자리) → 3) 복귀 뒤 정해진 봉 수 안에 종가가 스윕 고점 위로 마감하면 그 봉 종가에 롱 (하락 시도 실패). 복귀 중 종가가 박스 하단 아래로 가면 셋업이 취소돼요. 진입은 종가가 MA200(기본 4시간봉 EMA, 마감된 직전 봉 값) 위일 때만이에요.',
    by:'업로드한 파인 스크립트 두 개(전략판 "박스 스윕 실패 롱 v2"와 롱 셋업 스캐너)를 하나로 합친 것. 박스 스윕 실패 숏을 위아래로 뒤집은 셋업이에요. 2R 목표, 박스 최대 높이 15%, MA 필터는 원본에서 바꾸지 않은 값이에요 (박스가 15%보다 큰 자리는 기대값이 0 근처, MA 아래 자리는 표본이 적고 들쭉날쭉했대요). 전략판의 자금 관리(1회 리스크 %, 최대 레버리지)와 백테스트 시작일은 빼고 성적을 R로 보여 줘요' } });
if(LC.indPick){ LC.indPick.PRESETS.push({ name:'내 지표 · 스윕 실패 롱', desc:'4시간봉에서 켜세요. 박스 상단 스윕 뒤 하락 시도 실패를 롱으로 (EMA200 위에서만).', builtin:true, inds:[{ key:'VOL' }, { key:'BSFL' }] });
  const TG = LC.indPick.TAGS; ['내 지표', '스윕', '박스', '롱', '타점', '백테스트'].forEach(k => { TG[k] = [...(TG[k] || []), 'BSFL'] }) }
})();
