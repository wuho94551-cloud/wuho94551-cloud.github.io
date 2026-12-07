/* 스카우트: 차트 위에 사건 이름표(자막)를 붙여 주는 기능을 한 곳에서 켜고 꺼요.
   캔들 모양 · 차트 패턴(쌍바닥·쌍봉, 삼각 수렴) · 돌파·스윕 · 거래량 급증 · RSI 다이버전스·스퀴즈 · 호가 벽·청산 지도.
   사건 찾기는 꾹 눌러 보기(peek.js)와 같은 계산을 쓰고, 이미 끝난 봉만 봐요. 매매 신호가 아니라 눈여겨볼 자리 표시예요. */
(() => {
const { esc, store } = LC;
const CATS = [
  ['candle', '캔들 모양', '바닥·천장 근처 장악형, 망치형·유성형'],
  ['pattern', '차트 패턴', '쌍바닥·쌍봉, 고점은 낮아지고 저점은 높아지는 삼각 수렴'],
  ['brk', '돌파 · 스윕', '돌파 점수(10점)와 ✓✕ 결과, 리테스트, 추세선 돌파, 손절을 털고 되돌아온 스윕'],
  ['read', '차트 읽기', '눌림 구간 상자에 처음 들어온 봉(점수), 흡수 봉, 101 EMA 돌파·지지·저항, CHoCH·BOS, 압축 터짐'],
  ['vol', '거래량 급증', '앞 20봉 평균의 2.5배 넘는 봉'],
  ['rsi', 'RSI 다이버전스 · 스퀴즈', '가격과 RSI가 엇갈린 고점·저점, 볼린저 밴드 폭이 최근 120봉 중 가장 좁을 때'],
  ['book', '호가 벽 · 청산 지도', '두꺼운 호가 벽 띠(거래소 3곳 합산)와 하이퍼리퀴드 고래 청산가 막대']];
const KIND2CAT = { zone:'read', abs:'read', ema:'read', struct:'read', spr:'read', eng:'candle', pin:'candle', dbl:'pattern', tri:'pattern', brk:'brk', sweep:'brk', vol:'vol', div:'rsi', sqz:'rsi' };
/* 차트 위에서는 짧게 */
const SHORT = [[/^눌림 구간 진입 (\d+)\/10$/, 'Z$1'], [/^저점 스윕(.*)$/, '스윕 ↑$1'], [/^고점 스윕(.*)$/, '스윕 ↓$1'], [/^(돌파|이탈) (\d+)\/10(.*)$/, '$1 $2$3'], [/^(돌파|이탈) 레벨 리테스트$/, '리테스트'], [/^CHoCH (상승|하락) 전환$/, 'CHoCH'], [/^BOS .*$/, 'BOS'], [/^101 EMA (.+)$/, '101 $1'],[/^고점 유동성 스윕$/, '스윕 ↓'], [/^저점 유동성 스윕$/, '스윕 ↑'], [/^고점 돌파$/, '돌파'], [/^저점 이탈$/, '이탈'], [/^상승 장악형$/, '장악 ↑'], [/^하락 장악형$/, '장악 ↓'],
  [/^RSI 하락 다이버전스$/, 'RSI 다이버 ↓'], [/^RSI 상승 다이버전스$/, 'RSI 다이버 ↑'], [/^스퀴즈.*/, '스퀴즈'], [/^거래량 (.+)배$/, '거래량 $1×']];
const short = t => { for(const [re, k] of SHORT) if(re.test(t)) return t.replace(re, k); return t };
const DEF = { on:false, cats:{ candle:true, pattern:true, brk:true, read:true, vol:true, rsi:true }, n:150 };

/* 볼린저 스퀴즈: 20봉 밴드 폭(표준편차 2배 ÷ 평균)이 최근 120봉 중 가장 좁아진 첫 봉. 이어지는 봉은 10봉 지나서 다시 셉니다 */
function squeeze(c, push){
  const n = c.length, P = 20, W = []; let last = -99;
  for(let i = P - 1; i < n; i++){ let s = 0, q = 0; for(let k = i - P + 1; k <= i; k++){ s += c[k].close; q += c[k].close * c[k].close }
    const m = s / P, sd = Math.sqrt(Math.max(0, q / P - m * m)); W[i] = m ? 4 * sd / m : 0;
    if(i >= 140){ let lo = Infinity; for(let k = i - 120; k < i; k++) if(W[k] < lo) lo = W[k]; if(W[i] < lo && i - last > 10){ push(i, 'sqz', 0, 'bottom', '스퀴즈 (밴드 가장 좁음)', 2); last = i } } } }
/* 쌍바닥·쌍봉, 삼각 수렴: 확인된 고점·저점(왼쪽·오른쪽 5봉)으로 봐요 */
function patterns(c, push){
  const n = c.length, L = 5, PH = [], PL = []; if(n < 40) return;
  let atr = 0; for(let i = 1; i < n; i++){ const b = c[i], p = c[i - 1], tr = Math.max(b.high - b.low, Math.abs(b.high - p.close), Math.abs(b.low - p.close)); atr = i < 15 ? (atr * (i - 1) + tr) / i : (atr * 13 + tr) / 14;
    const j = i - L; if(j < L) continue; let ph = true, pl = true;
    for(let k = j - L; k <= j + L; k++){ if(k === j) continue; if(k < j ? c[k].high >= c[j].high : c[k].high > c[j].high) ph = false; if(k < j ? c[k].low <= c[j].low : c[k].low < c[j].low) pl = false }
    /* 확인되는 봉(i)에 이름표를 붙여요. 두 고점(저점) 높이가 ATR 0.5배 안이고 8~80봉 떨어져 있으면 쌍봉(쌍바닥) */
    if(ph){ const q = PH[PH.length - 1]; if(q != null && j - q >= 8 && j - q <= 80 && Math.abs(c[j].high - c[q].high) <= .5 * atr){ let lo = Infinity; for(let k = q; k <= j; k++) lo = Math.min(lo, c[k].low); if(Math.max(c[j].high, c[q].high) - lo >= 2 * atr) push(i, 'dbl', -1, 'top', '쌍봉 후보', 2.5, c[j].high, c[j].time) } PH.push(j) }
    if(pl){ const q = PL[PL.length - 1]; if(q != null && j - q >= 8 && j - q <= 80 && Math.abs(c[j].low - c[q].low) <= .5 * atr){ let hi = -Infinity; for(let k = q; k <= j; k++) hi = Math.max(hi, c[k].high); if(hi - Math.min(c[j].low, c[q].low) >= 2 * atr) push(i, 'dbl', 1, 'bottom', '쌍바닥 후보', 2.5, c[j].low, c[j].time) } PL.push(j) }
    /* 삼각 수렴: 최근 고점 3개가 차례로 낮아지고 저점 3개가 차례로 높아짐 */
    if((ph || pl) && PH.length >= 3 && PL.length >= 3){ const h = PH.slice(-3), l = PL.slice(-3);
      if(c[h[0]].high > c[h[1]].high && c[h[1]].high > c[h[2]].high && c[l[0]].low < c[l[1]].low && c[l[1]].low < c[l[2]].low && Math.min(h[0], l[0]) > (this_lastTri || -1)){ push(i, 'tri', 0, 'top', '삼각 수렴', 2); this_lastTri = Math.max(h[2], l[2]) } } } }
let this_lastTri = -1;

const S = LC.scout = {
  CATS,
  cfg(){ const c = store.get('scout', null) || {}; return { ...DEF, ...c, cats:{ ...DEF.cats, ...(c.cats || {}) } } },
  save(c){ store.set('scout', c); this.cache = null; LC.app && LC.app.views.forEach(v => v.drawings && v.drawings.render()) },
  /* 한 차트의 사건 목록 (봉이 새로 닫힐 때만 다시 계산) */
  events(v){
    const c = v.shown; if(!c || c.length < 40 || !LC.peek) return [];
    const done = c.length - 1, key = v.sym + '|' + v.tf + '|' + c.length + '|' + c[0].time + '|' + c[done].time;
    if(this.cache && this.cache.v === v && this.cache.key === key) return this.cache.list;
    const from = Math.max(0, done - 600), cc = c.slice(from, done);   /* 마지막(아직 안 끝난) 봉은 빼요 */
    const list = LC.peek.events(cc).map(e => ({ ...e }));
    const push = (i, kind, d, side, text, w, price, time) => list.push({ i, time: time || cc[i].time, kind, d, side, text, w, price: price != null ? price : side === 'top' ? cc[i].high : cc[i].low });
    this_lastTri = -1; squeeze(cc, push); patterns(cc, push);
    this.cache = { v, key, list }; return list },
  draw(ctx, d, A){
    const c = this.cfg(); if(!c.on || !d.v || d.v.replay) return;
    const bars = d.bars(); if(!bars.length) return; const tMin = bars[Math.max(0, bars.length - 1 - c.n)].time;
    /* 봉이 촘촘하면(멀리 본 화면) 굵직한 것만: 스윕·다이버전스·쌍바닥/쌍봉·거래량 4배 이상 */
    const sp = d.spacing ? d.spacing() : 8, minW = sp < 5 ? 2.5 : sp < 8 ? 2 : 0;
    let L = this.events(d.v).filter(e => c.cats[KIND2CAT[e.kind]] && e.time >= tMin && e.w >= minW);
    if(L.length > 36) L = L.sort((a, b) => b.w - a.w || b.time - a.time).slice(0, 36);
    if(!L.length) return;
    ctx.save(); ctx.font = '10.5px ' + (LC.FONT || 'sans-serif'); ctx.textBaseline = 'middle';
    const css = k => (getComputedStyle(document.documentElement).getPropertyValue(k) || '').trim(), up = css('--up') || '#5b9cf6', dn = css('--down') || '#f0616d';
    const placed = [];   /* 겹치면 위(아래)로 한 칸씩 비켜요 */
    L.sort((a, b) => a.time - b.time).forEach(e => { const x = d.tToX(e.time), y0 = d.pToY(e.price); if(x == null || y0 == null || x < -40 || x > A.w + 10) return;
      const txt = short(e.text), w = ctx.measureText(txt).width + 8, top = e.side === 'top'; let y = top ? y0 - 12 : y0 + 12;
      for(let k = 0; k < 6; k++){ const hit = placed.find(p => Math.abs(p.x - x) < (p.w + w) / 2 + 2 && Math.abs(p.y - y) < 14); if(!hit) break; y += top ? -15 : 15 }
      if(y < 8 || y > A.h - 8) return; placed.push({ x, y, w });
      const col = e.d > 0 ? up : e.d < 0 ? dn : '#f2b54a';
      ctx.strokeStyle = col; ctx.globalAlpha = .55; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, top ? y0 - 2 : y0 + 2); ctx.lineTo(x, top ? y + 7 : y - 7); ctx.stroke(); ctx.globalAlpha = 1;
      ctx.fillStyle = col; ctx.globalAlpha = .9; const r = 4, lx = x - w / 2, ly = y - 7; ctx.beginPath(); ctx.moveTo(lx + r, ly); ctx.arcTo(lx + w, ly, lx + w, ly + 14, r); ctx.arcTo(lx + w, ly + 14, lx, ly + 14, r); ctx.arcTo(lx, ly + 14, lx, ly, r); ctx.arcTo(lx, ly, lx + w, ly, r); ctx.fill(); ctx.globalAlpha = 1;
      ctx.fillStyle = '#0b0c0f'; ctx.textAlign = 'center'; ctx.fillText(txt, x, y + .5) });
    ctx.restore() },
  /* 호가 벽·청산 지도는 원래 있던 설정을 같이 켜고 꺼요 */
  bookOn(){ const w = LC.walls ? LC.walls.cfg().on : false, P = LC.panels && LC.panels.find(p => p.id === 'whale'); return !!(w || (P && P.cfg && P.cfg.map)) },
  setBook(on){ store.set('wallCfg', { ...(LC.walls ? LC.walls.cfg() : {}), on }); const P = LC.panels && LC.panels.find(p => p.id === 'whale');
    if(P && P.cfg){ P.cfg.map = on; store.set('whaleCfg', P.cfg); if(on && LC.hl) LC.hl.start() } if(on && LC.walls) LC.walls.poll() },
  open(){
    const c = this.cfg(), b = this.bookOn();
    LC.modal('스카우트 · 차트 자막', `<p class="muted sc-top">차트 위에 눈여겨볼 자리를 짧은 이름표로 붙여요. 이미 끝난 봉만 보고 정하고, 매매 신호가 아니에요.</p>
      <label class="sc-main"><input type="checkbox" id="scOn" ${c.on ? 'checked' : ''}><b>스카우트 자막 켜기</b><span class="dim">최근 <select id="scN" class="inp">${[80, 150, 300].map(n => `<option value="${n}"${c.n === n ? ' selected' : ''}>${n}봉</option>`).join('')}</select></span></label>
      <div class="sc-l">${CATS.map(([k, n, d]) => `<label class="sc-r"><input type="checkbox" data-k="${k}" ${k === 'book' ? (b ? 'checked' : '') : c.cats[k] ? 'checked' : ''}><span><b>${esc(n)}</b><small>${esc(d)}</small></span></label>`).join('')}</div>
      <p class="muted" style="font-size:12px;margin-top:10px">호가 벽 · 청산 지도는 스카우트 스위치와 따로 움직여요 (호가 벽 설정, 고래 창의 "차트에 청산 지도"와 같은 설정이에요).</p>`, mb => {
      const q = s => mb.querySelector(s), save = () => { const n = this.cfg(); n.on = q('#scOn').checked; n.n = +q('#scN').value || 150;
        mb.querySelectorAll('[data-k]').forEach(i => { if(i.dataset.k !== 'book') n.cats[i.dataset.k] = i.checked }); this.save(n); S.chip() };
      mb.addEventListener('change', e => { if(e.target.dataset.k === 'book') return this.setBook(e.target.checked); save() }) }, 'mid') },
  /* 차트 왼쪽 위 범례 끝에 작은 스위치 (켜져 있을 때만) */
  chip(){ const on = this.cfg().on; document.documentElement.classList.toggle('scout-on', on) }
};
LC.overlays = LC.overlays || []; LC.overlays.push({ draw: (ctx, d, A) => S.draw(ctx, d, A) });
document.addEventListener('DOMContentLoaded', () => S.chip());
})();
