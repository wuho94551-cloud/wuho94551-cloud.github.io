/* 내 지표: 박스 스윕 실패 숏 v2 (BSFS). 업로드된 파인 스크립트 두 개(전략판 v2 + 연구 스캐너)를 규칙 그대로 옮긴 것.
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
const stats = (tr, split) => { const a = { n: 0, w: 0, s: 0, ni: 0, wi: 0, si: 0 };
  tr.forEach(t => { a.n++; a.s += t.r; if(t.r > 0) a.w++; if(t.i < split){ a.ni++; a.si += t.r; if(t.r > 0) a.wi++ } }); return a };

function bsfs(c, p, st, v){
  const n = c.length, R = Math.round, sig = new Array(n).fill(0);
  if(n < 80) return { x: [], _sh:{ panel:[['상태', '봉이 모자라요', GY]] }, _sig: sig };
  const T = c.map(b => b.time), last = n - 1, end = last - 1, sec = SEC[v && v.tf] || (T[last] - T[last - 1]) || 60, tAt = k => k <= last ? T[Math.max(0, k)] : T[last] + (k - last) * sec;
  const bl = Math.max(6, R(+p.boxLen)), trig = +p.trig, rr = +p.rr, atr = atrOf(c, 14);
  const o = { cost: +p.cost, minH: +p.minH, maxH: +p.maxH, dev: +p.dev, recl: Math.max(1, R(+p.recl)), fail: Math.max(1, R(+p.fail)), stopAtr: +p.stopAtr, hold: Math.max(0, R(+p.hold)), ema: +p.useEma ? emaOf(c, Math.max(10, R(+p.emaLen))) : null, scan: false, wk: +p.skipWk ? 1 : 0, sec };
  const S = sim(c, end, bl, trig, rr, o, atr), tr = S.trades, boxes = [], lines = [], marks = [], texts = [], panel = [], paths = [];
  const shown = tr.concat(S.pos ? [S.pos] : []);
  shown.forEach(t => { sig[t.i] = -1 });
  if(+p.draw) shown.slice(-60).forEach(t => { const j = t.j != null ? t.j : last;
    boxes.push({ t1: T[Math.max(0, t.aBar - bl)], t2: T[t.i], hi: t.aTop, lo: t.aBot, col: MR, a: .1, border: true });
    lines.push({ t1: T[t.aBar], t2: T[t.i], p: t.ext, col: OR, a: .9, w: 1, dot: true });
    lines.push({ t1: T[t.i], t2: T[j], p: t.stp, col: RD, a: .85, w: 1 }, { t1: T[t.i], t2: T[j], p: t.tgt, col: GR, a: .85, w: 1 });
    const tip = `스윕 실패 숏\n진입 ${px(t.ent, v)} · 손절 ${px(t.stp, v)} · 목표 ${px(t.tgt, v)}` + (t.r != null ? `\n결과: ${t.why} ${fR(t.r)}R (비용 차감)` : '\n진행 중');
    marks.push({ time: T[t.i], price: t.hi, d: -1, text: `숏 ${rr ? nf(rr, 1) + 'R' : '박스'}`, tip });
    if(t.r != null) texts.push({ time: T[j], price: t.r > 0 ? t.tgt : t.stp, up: t.r <= 0, text: fR(t.r) + 'R', col: t.r > 0 ? GR : RD, tip: `${t.why} · ${fR(t.r)}R` }) });
  if(+p.draw) S.skips.slice(-60).forEach(k => texts.push({ time: T[k.i], price: k.hi, up: true, text: '주말 건너뜀', col: GY, a: .9, tip: '스윕 실패 신호가 났지만 주말(UTC 토·일)에 마감된 봉이라 진입하지 않았어요\n설정 → 3. 필터 · 표시에서 끌 수 있어요' }));
  if(S.live && +p.draw){ const L = S.live; boxes.push({ t1: T[Math.max(0, L.aBar - bl)], t2: tAt(last + 3), hi: L.aTop, lo: L.aBot, col: YL, a: .07, border: true, label: L.phase === 1 ? '스윕 중' : '복귀 · 실패 감시' });
    lines.push({ t1: T[L.aBar], t2: tAt(last + 3), p: L.ext, col: OR, a: .6, w: 1, dot: true, label: '스윕 저점 ' + px(L.ext, v) }) }
  if(o.ema) paths.push({ v: o.ema, col: '#9E9E9E', a: .6, w: 1 });
  /* 상태 · 성적 */
  const a = stats(tr, 0), gp = tr.filter(t => t.r > 0).reduce((s, t) => s + t.r, 0), gl = -tr.filter(t => t.r <= 0).reduce((s, t) => s + t.r, 0);
  let eq = 0, pk = 0, dd = 0; tr.forEach(t => { eq += t.r; pk = Math.max(pk, eq); dd = Math.max(dd, pk - eq) });
  const L = S.live, l5 = tr.slice(-5).reduce((s, t) => s + t.r, 0);
  /* 지금 = 파인 v2 표의 "지금" (숏 보유 중 / 주말 · 쉬는 중 / EMA 위 · 쉬는 중 / 숏 신호 대기) + 진행 중인 셋업 */
  const wkNow = !!o.wk && wkAt(T[last] + sec), emaUp = !!o.ema && fin(o.ema[last]) && c[last].close >= o.ema[last];
  const setTxt = !L ? '' : L.phase === 1 ? `하단 스윕 중 · ${o.recl - (end - L.aBar)}봉 안 복귀 필요` : `복귀함 · ${Math.max(0, o.fail - (end - L.rBar))}봉 안 ${px(trig ? L.ext : L.aBot, v)} 아래 마감이면 숏`;
  panel.push(['지금', S.pos ? `숏 보유 중 · 손절 ${px(S.pos.stp, v)} · 목표 ${px(S.pos.tgt, v)}` : wkNow ? '주말 · 쉬는 중 (UTC 토·일 신호는 진입 안 해요)' + (setTxt && ' · ' + setTxt) : emaUp ? 'EMA 위 · 쉬는 중' + (setTxt && ' · ' + setTxt) : setTxt || '숏 신호 대기 · 스윕 기다리는 중',
    S.pos ? 'd' : wkNow || emaUp ? GY : L ? YL : WH]);
  panel.push([`성적 (${bl}봉·${trig ? '저점이탈' : '박스이탈'}·${rr ? nf(rr, 1) + 'R' : '박스높이'})`, a.n ? `${a.n}회 · ${nf(a.w / a.n * 100, 0)}% · 합 ${fR(a.s)}R · PF ${gl > 0 ? nf(gp / gl, 2) : '-'} · 낙폭 ${nf(dd, 1)}R` : '아직 거래 없음', !a.n ? GY : a.s > 0 ? 'u' : 'd']);
  panel.push(['평균 · 최근 5건', a.n ? `평균 ${fR(a.s / a.n)}R · 최근 ${Math.min(5, a.n)}건 합 ${fR(l5)}R` : '아직 거래 없음', !a.n ? GY : l5 >= 0 ? 'u' : 'd']);
  panel.push(['계산', `종가 진입 · 같은 봉은 손절 · 비용 ${nf(o.cost, 2)}% · ` + (o.wk ? `주말 신호 ${S.skips.length}번 건너뜀` : '주말도 진입'), GY]);
  /* 연구 표: 박스 48·96·192봉 × 진입 기준 2 × 목표 3 = 18가지, 앞 구간에서 고르고 뒤 구간에서 확인 */
  if(+p.study && !+p.mini){ const split = Math.floor(last * Math.min(90, Math.max(20, +p.split)) / 100), oS = { ...o, ema: null, scan: true, wk: 0 };
    panel.push([`연구 표 (뒤 ${100 - R(+p.split)}% 확인)`, '전체 회·승률·평균R │ 뒤 회·평균R', GY]);
    [48, 96, 192].forEach(L2 => [0, 1].forEach(tg => [0, 2, 3].forEach(m => { const r = stats(sim(c, end, L2, tg, m, oS, atr).trades, split), no = r.n - r.ni, ao = no ? (r.s - r.si) / no : null;
      panel.push([`└ ${L2}·${tg ? '저점' : '박스'}·${m ? m + 'R' : '높이'}`, r.n ? `${r.n} · ${nf(r.w / r.n * 100, 0)}% · ${fR(r.s / r.n)} │ ${no} · ${fR(ao)}` : '거래 없음', ao == null ? GY : ao > 0 ? 'u' : 'd']) })));
    panel.push(['읽는 법', '저점=스윕저점 이탈 · 박스=하단 재이탈 · 높이=박스 높이 목표', GY]) }
  const ev = S.pos && S.pos.i === end ? S.pos : null;
  return { x: [], _sh:{ boxes, lines, marks: marks.slice(-200), texts: texts.slice(-200), panel, pl: { t: T, paths } }, _sig: sig,
    _ev: ev ? { t: T[end], up: false, msg: `스윕 실패 숏 · 진입 ${px(ev.ent, v)} 손절 ${px(ev.stp, v)} 목표 ${px(ev.tgt, v)}` } : null,
    _st: { n: a.n, w: a.w, sumR: a.s, l5, wk: wkNow ? 1 : 0, skips: S.skips.length, last: tr.length ? { ent: tr[tr.length - 1].ent, stp: tr[tr.length - 1].stp, tgt: tr[tr.length - 1].tgt, i: tr[tr.length - 1].i } : null, pos: S.pos ? { ent: S.pos.ent, stp: S.pos.stp, tgt: S.pos.tgt } : null, phase: L ? L.phase : 0 } };
}

const evAlert = r => r && r._ev ? { t: r._ev.t, up: r._ev.up, msg: r._ev.msg } : null;
const chips = (ind) => [{ k:'more', label:'과거 더 보기', tip:'과거 봉을 더 불러와 성적과 연구 표를 더 길게 봐요' }, { k:'mini', label: +ind.params.mini ? '연구 표 펴기' : '연구 표 접기', tip:'18가지 설정 연구 표를 숨기거나 다시 보여요' }];
const chip = async (k, ind, v) => { if(k === 'mini'){ ind.params.mini = +ind.params.mini ? 0 : 1; v.computeInd(ind, true); v.renderLegendInds(); v.app.save(); return }
  if(k === 'more'){ if(v._moreBusy) return; v._moreBusy = true; LC.toast && LC.toast('과거 봉을 더 불러오는 중이에요…', '', 2500); try{ for(let i = 0; i < 2 && !v.noMore; i++) await v.loadMore() }catch(e){} v._moreBusy = false; v.chart.timeScale().scrollToRealTime(); LC.toast && LC.toast(`지금 ${v.candles.length.toLocaleString('en-US')}봉으로 다시 계산했어요`, '', 3000) } };
const P = { boxLen:48, minH:1, maxH:8, dev:0.5, recl:3, fail:12, trig:1, rr:3, stopAtr:0.25, hold:3, cost:0.11, skipWk:1, useEma:0, emaLen:200, draw:1, study:1, split:60, mini:1 };
const LB = { boxLen:'박스 길이 (봉)', minH:'박스 최소 높이 %', maxH:'박스 최대 높이 %', dev:'최대 스윕 깊이 (박스 높이 배수)', recl:'박스 복귀 허용 봉 수', fail:'복귀 실패 확인 봉 수', trig:'숏 진입 기준',
  rr:'목표', stopAtr:'손절 여유 (ATR 배수)', hold:'최대 보유 = 박스 길이 × N (0 = 무제한)', cost:'왕복 비용 %', skipWk:'주말 진입 건너뛰기 (UTC 토·일)', useEma:'추세 필터: 종가 < EMA일 때만 숏', emaLen:'EMA 길이',
  draw:'신호 박스 · 손절/목표 선 그리기', study:'연구 표 (18가지 설정 비교)', split:'연구 표 앞 구간 비율 %' };
DEFS.BSFS = { label:'박스 스윕 실패 숏 v2', overlay:true, params: P, labels: LB, colors:['rgba(0,0,0,0)'], series:[{ key:'x', type:'line', name:'' }], fill: SH, title:() => '스윕 실패 숏', calc: bsfs, alert: evAlert, minAll: 0,
  ui:{ bool:['skipWk', 'useEma', 'draw', 'study'], sel:{ trig:[[1, '스윕 저점 이탈'], [0, '박스 하단 재이탈']], rr:[[3, '3R'], [2, '2R'], [1.5, '1.5R'], [0, '박스 높이만큼 (측정 이동)']] },
    groups:[['1. 셋업', ['boxLen', 'minH', 'maxH', 'dev', 'recl', 'fail', 'trig']],
      ['2. 청산', ['rr', 'stopAtr', 'hold', 'cost'], '손절 = 스윕 이후 최고가 + ATR(14)×여유. 같은 봉에 손절과 목표가 다 닿으면 손절로 쳐요'],
      ['3. 필터 · 표시', ['skipWk', 'useEma', 'emaLen', 'draw'], '주말 건너뛰기: 한국 시간 토요일 09:00부터 월요일 09:00 전까지 마감된 봉의 신호는 진입하지 않아요 (끄면 v1과 같아요). 12개 코인 재검증에서 주말 진입 평균이 1시간봉 -0.48R(평일 +0.38R), 15분봉 -0.10R(평일 +0.52R)이었어요. 다만 15분봉 최근 5주(11/6~)는 주말도 플러스라 확정된 사실은 아니에요. EMA 추세 필터는 재검증에서 효과가 확인되지 않아 기본은 꺼져 있어요'],
      ['4. 연구 표', ['study', 'split'], '박스 48·96·192봉 × 진입 기준 2가지 × 목표 3가지를 앞 구간에서 고르고 뒤 구간에서 확인해요. 연구 표는 추세 필터와 주말 건너뛰기 없이, 포지션 중엔 셋업을 보지 않는 원본 스캐너 방식으로 계산해요']], hide:['mini'] }, chips, chip };
DEFS.BSFS.cat = '내 지표'; DEFS.BSFS.desc = '박스 하단을 스윕하고 박스 안으로 복귀했다가 다시 무너지면(복귀 실패) 숏. 주말(UTC 토·일) 신호는 건너뛰어요. 손절·목표 선, 이 차트 성적(평균 R · 최근 5건), 18가지 설정 연구 표(앞 구간/뒤 구간) (15분·1시간봉)';
LC.IND.META.BSFS = [DEFS.BSFS.cat, DEFS.BSFS.desc];
Object.assign(LC.IND.GUIDE, {
  BSFS:{ tf:'15분봉 권장 (1시간봉도). 원본 메모: 연구 스캐너에서 BTC·ETH·SOL 15분봉과 BTC 1시간봉 모두 플러스였던 설정이 기본값(48봉 박스 · 스윕 저점 이탈 · 3R)이에요. 2026년 하락장(15분·1시간봉) 위주로 검증됐고, 4시간봉 2024-01~2025-06 구간은 손실이라 장세가 바뀌면 안 통할 수 있다고 적혀 있어요. 상태판의 "최근 5건"으로 요즘도 통하는지 보세요.',
    col:[[MR, '붉은 박스 = 신호가 난 박스 (직전 N봉 고가·저가)'], [OR, '주황 점선 = 스윕 저점'], [RD, '빨간 선 = 손절'], [GR, '초록 선 = 목표'], [YL, '노란 박스 = 지금 진행 중인 셋업'], [GY, '회색 "주말 건너뜀" = 주말에 마감된 봉이라 진입하지 않은 신호']],
    sig:'1) 직전 박스 길이만큼의 봉으로 만든 박스 하단을 저가가 뚫되 박스 높이 × 최대 깊이 안쪽까지만 → 2) 정해진 봉 수 안에 종가로 박스 안 복귀 → 3) 복귀 뒤 정해진 봉 수 안에 종가가 스윕 저점(또는 박스 하단) 아래로 마감하면 그 봉 종가에 숏. 복귀 중 종가가 박스 상단 위로 가면 셋업이 취소돼요.',
    by:'업로드한 파인 스크립트 두 개(전략판 "박스 스윕 실패 숏 v2"와 연구 스캐너)를 하나로 합친 것. v2는 주말 진입 건너뛰기(기본 켜짐)와 평균 R · 최근 5건 · 지금 상태를 더했어요. 3R 목표, 본절 이동·분할 익절 없음, 48봉 박스, 스윕 저점 이탈, EMA 필터 꺼짐은 그대로예요(바꿔 본 변형은 기대값이 내려가거나 다른 코인에서 재현되지 않았대요). 전략판의 자금 관리(1회 리스크 %, 최대 레버리지)와 백테스트 시작일은 빼고 성적을 R로 보여 줘요' } });
if(LC.indPick){ LC.indPick.PRESETS.push({ name:'내 지표 · 스윕 실패 숏', desc:'15분봉에서 켜세요. 박스 하단 스윕 뒤 복귀 실패를 숏으로 (주말 신호는 건너뜀).', builtin:true, inds:[{ key:'VOL' }, { key:'BSFS' }] });
  const TG = LC.indPick.TAGS; ['내 지표', '스윕', '박스', '숏', '타점', '백테스트'].forEach(k => { TG[k] = [...(TG[k] || []), 'BSFS'] }) }
})();
