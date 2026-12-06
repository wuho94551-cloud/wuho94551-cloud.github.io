/* 꾹 눌러 보기 (마우스): 차트를 누른 채 0.35초 가만히 있으면
   ① 누른 가격에 점선을 긋고, 지금 가격까지 몇 %·ATR 몇 배인지 눈금 옆에 보여 주고
   ② 누른 자리 가까운 봉들의 사건(유동성 스윕 · 거래량 몇 배 · 고점 돌파/저점 이탈 · 장악형 · 망치형/유성형 · RSI 다이버전스)을 이름표로 펼쳐요.
   누른 채 움직이면 선과 이름표가 따라가고(그동안 차트는 끌리지 않아요), 손을 떼면 사라져요.
   사건 찾기(events)는 오토 드로잉에서도 같이 써요. 모두 이미 끝난 봉만 보고 정해요 (확인이 늦는 고점·저점은 확인된 봉에서야 셉니다). */
(() => {
const HOLD = 350, SLOP = 5, MAXL = 10;
const KIND = { sweep:'유동성 스윕', vol:'거래량', brk:'돌파·이탈', eng:'장악형', pin:'망치·유성', div:'다이버전스' };
/* ── 사건 찾기 ── */
function events(c){
  const n = c.length, out = []; if(n < 30) return out;
  const atr = new Array(n), rsi = new Array(n).fill(null);
  let a = 0; for(let i = 0; i < n; i++){ const b = c[i], p = c[i - 1], tr = p ? Math.max(b.high - b.low, Math.abs(b.high - p.close), Math.abs(b.low - p.close)) : b.high - b.low; a = i < 14 ? (a * i + tr) / (i + 1) : (a * 13 + tr) / 14; atr[i] = a }
  { let g = 0, l = 0; for(let i = 1; i < n; i++){ const d = c[i].close - c[i - 1].close, up = Math.max(d, 0), dn = Math.max(-d, 0);
      if(i <= 14){ g += up / 14; l += dn / 14; if(i === 14) rsi[i] = l ? 100 - 100 / (1 + g / l) : 100 }
      else { g = (g * 13 + up) / 14; l = (l * 13 + dn) / 14; rsi[i] = l ? 100 - 100 / (1 + g / l) : 100 } } }
  const push = (i, kind, d, side, text, w) => out.push({ i, time: c[i].time, kind, d, side, text, w, price: side === 'top' ? c[i].high : c[i].low });
  /* 거래량: 앞 20봉 평균의 2.5배 이상 */
  let vs = 0; for(let i = 0; i < n; i++){ if(i >= 20){ const avg = vs / 20, m = avg > 0 ? c[i].volume / avg : 0; if(m >= 2.5){ const up = c[i].close >= c[i].open; push(i, 'vol', 0, up ? 'top' : 'bottom', `거래량 ${m >= 10 ? Math.round(m) : m.toFixed(1)}배`, m >= 4 ? 2.6 : 1.6) } }
    vs += c[i].volume || 0; if(i >= 20) vs -= c[i - 20].volume || 0 }
  /* 유동성 스윕: 확인된 고점(왼쪽 5·오른쪽 3봉)을 꼬리로 넘었다가 그 아래에서 끝나면 고점 스윕, 저점은 반대 */
  const L = 5, R = 3, HS = [], LS = [];
  for(let i = 0; i < n; i++){
    const b = c[i];
    const hit = HS.filter(s => b.high > s.p); if(hit.length){ const top = Math.max(...hit.map(s => s.p)); if(b.close < top) push(i, 'sweep', -1, 'top', '고점 유동성 스윕', 3); hit.forEach(s => HS.splice(HS.indexOf(s), 1)) }
    const hit2 = LS.filter(s => b.low < s.p); if(hit2.length){ const bot = Math.min(...hit2.map(s => s.p)); if(b.close > bot) push(i, 'sweep', 1, 'bottom', '저점 유동성 스윕', 3); hit2.forEach(s => LS.splice(LS.indexOf(s), 1)) }
    /* 이 봉에서 확인되는 고점·저점(j = i - 3)은 다음 봉부터 셉니다 */
    const j = i - R; if(j >= L){ let ph = true, pl = true;
      for(let k = j - L; k < j; k++){ if(c[k].high >= c[j].high) ph = false; if(c[k].low <= c[j].low) pl = false }
      for(let k = j + 1; k <= j + R; k++){ if(c[k].high > c[j].high) ph = false; if(c[k].low < c[j].low) pl = false }
      if(ph) HS.push({ p: c[j].high, j }); if(pl) LS.push({ p: c[j].low, j });
      if(HS.length > 12) HS.splice(0, HS.length - 12); if(LS.length > 12) LS.splice(0, LS.length - 12) } }
  /* 돌파·이탈: 앞 20봉 최고가 위(최저가 아래)에서 처음 끝난 봉. 5봉 안에 같은 쪽이 또 나오면 건너뛰어요 */
  let lastUp = -99, lastDn = -99;
  for(let i = 21; i < n; i++){ let hi = -Infinity, lo = Infinity; for(let k = i - 20; k < i; k++){ if(c[k].high > hi) hi = c[k].high; if(c[k].low < lo) lo = c[k].low }
    let hi0 = -Infinity, lo0 = Infinity; for(let k = i - 21; k < i - 1; k++){ if(c[k].high > hi0) hi0 = c[k].high; if(c[k].low < lo0) lo0 = c[k].low }
    if(c[i].close > hi && c[i - 1].close <= hi0 && i - lastUp > 5){ push(i, 'brk', 1, 'top', '고점 돌파', 2); lastUp = i }
    if(c[i].close < lo && c[i - 1].close >= lo0 && i - lastDn > 5){ push(i, 'brk', -1, 'bottom', '저점 이탈', 2); lastDn = i } }
  /* 장악형·망치형·유성형: 최근 10봉의 바닥(천장) 근처에서만 */
  for(let i = 11; i < n; i++){ const b = c[i], p = c[i - 1], body = Math.abs(b.close - b.open), pb = Math.abs(p.close - p.open), rng = b.high - b.low || 1e-12;
    let lo = Infinity, hi = -Infinity; for(let k = i - 10; k < i; k++){ if(c[k].low < lo) lo = c[k].low; if(c[k].high > hi) hi = c[k].high }
    const nearLo = b.low <= lo + .5 * atr[i], nearHi = b.high >= hi - .5 * atr[i];
    if(p.close < p.open && b.close > b.open && b.close >= p.open && b.open <= p.close && body > pb * 1.1 && body >= .6 * atr[i] && nearLo) push(i, 'eng', 1, 'bottom', '상승 장악형', 2);
    else if(p.close > p.open && b.close < b.open && b.close <= p.open && b.open >= p.close && body > pb * 1.1 && body >= .6 * atr[i] && nearHi) push(i, 'eng', -1, 'top', '하락 장악형', 2);
    else { const lw = Math.min(b.open, b.close) - b.low, uw = b.high - Math.max(b.open, b.close);
      if(lw >= 2 * body && lw >= .6 * atr[i] && uw <= .3 * rng && b.low <= lo) push(i, 'pin', 1, 'bottom', '망치형', 1.5);
      else if(uw >= 2 * body && uw >= .6 * atr[i] && lw <= .3 * rng && b.high >= hi) push(i, 'pin', -1, 'top', '유성형', 1.5) } }
  /* RSI 다이버전스: 고점(왼쪽·오른쪽 5봉)이 앞 고점보다 높은데 RSI는 낮으면 하락, 저점은 반대. 오른쪽 5봉이 지나야 확인돼요 */
  const PH = [], PL = [];
  for(let j = 5; j < n - 5; j++){ let ph = true, pl = true; for(let k = j - 5; k <= j + 5; k++){ if(k === j) continue; if(k < j ? c[k].high >= c[j].high : c[k].high > c[j].high) ph = false; if(k < j ? c[k].low <= c[j].low : c[k].low < c[j].low) pl = false }
    if(ph && rsi[j] != null){ const q = PH.filter(x => j - x > 5 && j - x <= 60).pop(); if(q != null && c[j].high > c[q].high && rsi[j] < rsi[q] - 1 && rsi[q] > 55) push(j, 'div', -1, 'top', 'RSI 하락 다이버전스', 3); PH.push(j) }
    if(pl && rsi[j] != null){ const q = PL.filter(x => j - x > 5 && j - x <= 60).pop(); if(q != null && c[j].low < c[q].low && rsi[j] > rsi[q] + 1 && rsi[q] < 45) push(j, 'div', 1, 'bottom', 'RSI 상승 다이버전스', 3); PL.push(j) } }
  return out.sort((x, y) => x.i - y.i);
}
const css = k => (getComputedStyle(document.documentElement).getPropertyValue(k) || '').trim();
const colOf = (d, alpha = 1) => { const c = d > 0 ? css('--up') || '#26a69a' : d < 0 ? css('--down') || '#ef5350' : '#f2b54a'; if(alpha >= 1 || !LC.color) return c; try{ return LC.color.mkColor(LC.color.parseColor(c).hex, alpha) }catch(e){ return c } };
const rrect = (ctx, x, y, w, h, r) => { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath() };
const fmtP = (v, p) => LC.fmtN ? LC.fmtN(v, p) : String(v);
/* ── 보기마다 하나씩 붙는 꾹 누르기 ── */
class Peek {
  constructor(v){ this.v = v; this.on = false; this.cache = null;
    v.box.addEventListener('pointerdown', e => this.down(e), { capture:true });
    this._mv = e => this.move(e); this._up = e => this.up(e);
    window.addEventListener('pointermove', this._mv); window.addEventListener('pointerup', this._up); window.addEventListener('pointercancel', this._up);
    v.box.addEventListener('wheel', () => this.cancel(), { passive:true });
  }
  destroy(){ window.removeEventListener('pointermove', this._mv); window.removeEventListener('pointerup', this._up); window.removeEventListener('pointercancel', this._up); this.cancel() }
  pane(){ const ch = this.v.chart; try{ return { w: ch.timeScale().width(), h: ch.panes()[0].getHeight() } }catch(e){ return null } }
  down(e){
    this.cancel(); if(e.pointerType !== 'mouse' || e.button !== 0 || e.defaultPrevented || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    if(LC.store.get('peekOn', true) === false) return;
    const app = this.v.app; if(app && app.tool && app.tool !== 'cross') return; if(this.v.replayPick || !this.v.loadedSym && !this.v.replay) return;
    const r = this.v.box.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, A = this.pane(); if(!A || x < 0 || y < 0 || x > A.w || y > A.h) return;
    this.p0 = { cx: e.clientX, cy: e.clientY }; this.t = setTimeout(() => this.start(x, y), HOLD) }
  cancel(){ clearTimeout(this.t); this.t = 0; this.p0 = null; if(this.on) this.stop() }
  start(x, y){ this.t = 0; const ch = this.v.chart; this.on = true; this.x = x; this.y = y;
    try{ this.prevScroll = { ...ch.options().handleScroll }; ch.applyOptions({ handleScroll: { ...this.prevScroll, pressedMouseMove:false } }) }catch(e){}
    this.v.box.classList.add('peeking') }
  stop(){ this.on = false; const ch = this.v.chart; try{ if(this.prevScroll) ch.applyOptions({ handleScroll: this.prevScroll }) }catch(e){} this.prevScroll = null; this.v.box.classList.remove('peeking') }
  move(e){ if(this.t && this.p0 && Math.hypot(e.clientX - this.p0.cx, e.clientY - this.p0.cy) > SLOP){ clearTimeout(this.t); this.t = 0; this.p0 = null; return }
    if(!this.on) return; const r = this.v.box.getBoundingClientRect(), A = this.pane(); if(!A) return; this.x = Math.max(0, Math.min(A.w, e.clientX - r.left)); this.y = Math.max(0, Math.min(A.h, e.clientY - r.top)) }
  up(){ clearTimeout(this.t); this.t = 0; this.p0 = null; if(this.on) this.stop() }
  evs(){ const c = this.v.shown || []; if(!c.length) return []; const k = c.length + ':' + c[0].time + ':' + c[c.length - 1].time + ':' + c[c.length - 1].close;
    if(!this.cache || this.cache.k !== k){ let E = []; try{ E = events(c) }catch(err){ console.error(err) } this.cache = { k, E } } return this.cache.E }
  /* 그리기: 그리기 층이 매 프레임 불러요 */
  draw(ctx, d){
    if(!this.on) return; const v = this.v, A = this.pane(), c = v.shown || []; if(!A || !c.length) return;
    const ts = v.chart.timeScale(), price = v.series.coordinateToPrice(this.y); if(price == null) return;
    const last = c[c.length - 1].close, pct = (price - last) / last * 100, prec = v.prec != null ? v.prec : 2, E = this.evs();
    const vr = ts.getVisibleLogicalRange(); if(!vr) return; const i0 = Math.max(0, Math.floor(vr.from)), i1 = Math.min(c.length - 1, Math.ceil(vr.to));
    const tx = ts.coordinateToLogical(this.x), ip = Math.max(0, Math.min(c.length - 1, Math.round(tx == null ? c.length - 1 : tx)));
    const vis = E.filter(ev => ev.i >= i0 && ev.i <= i1);
    ctx.save(); ctx.font = `600 11px ${LC.FONT}`; ctx.textBaseline = 'middle';
    /* ① 가격선과 거리 */
    ctx.setLineDash([5, 4]); ctx.strokeStyle = 'rgba(190,198,212,.75)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, Math.round(this.y) + .5); ctx.lineTo(A.w, Math.round(this.y) + .5); ctx.stroke(); ctx.setLineDash([]);
    const at = ATR(c, ip), txt = `${pct >= 0 ? '+' : '−'}${Math.abs(pct).toFixed(2)}%`, tw = ctx.measureText(txt).width + 14, bx = A.w - tw - 6, by = this.y - 10;
    rrect(ctx, bx, by, tw, 20, 4); ctx.fillStyle = 'rgba(16,19,26,.92)'; ctx.fill(); ctx.strokeStyle = colOf(pct >= 0 ? 1 : -1); ctx.lineWidth = 1; ctx.stroke(); ctx.fillStyle = colOf(pct >= 0 ? 1 : -1); ctx.textAlign = 'center'; ctx.fillText(txt, bx + tw / 2, by + 10);
    /* ② 이름표: 누른 자리 가까운 사건부터, 중요한 것 먼저 */
    const pick = vis.map(ev => ({ ev, s: ev.w * 10 - Math.abs(ev.i - ip) * .6 })).sort((a, b) => b.s - a.s).slice(0, MAXL).map(o => o.ev).sort((a, b) => a.i - b.i);
    const boxes = [], H = 18, P = 6;
    vis.forEach(ev => { const x = ts.logicalToCoordinate(ev.i), y = v.series.priceToCoordinate(ev.price); if(x == null || y == null) return; ctx.beginPath(); ctx.arc(x, y + (ev.side === 'top' ? -5 : 5), 2.6, 0, 7); ctx.fillStyle = colOf(ev.d, .9); ctx.fill() });
    pick.forEach(ev => { const x = ts.logicalToCoordinate(ev.i), y = v.series.priceToCoordinate(ev.price); if(x == null || y == null) return;
      const w = ctx.measureText(ev.text).width + P * 2, up = ev.side === 'top'; let bx = Math.max(2, Math.min(A.w - w - 2, x - w / 2)), by = up ? y - 16 - H : y + 16;
      for(let k = 0; k < 12 && boxes.some(q => bx < q.x + q.w + 2 && bx + w + 2 > q.x && by < q.y + q.h + 2 && by + H + 2 > q.y); k++) by += up ? -(H + 3) : H + 3;
      if(by < 0 || by + H > A.h) return; boxes.push({ x: bx, y: by, w, h: H });
      ctx.strokeStyle = colOf(ev.d, .55); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, y + (up ? -5 : 5)); ctx.lineTo(Math.max(bx + 4, Math.min(bx + w - 4, x)), up ? by + H : by); ctx.stroke();
      rrect(ctx, bx, by, w, H, 4); ctx.fillStyle = 'rgba(16,19,26,.94)'; ctx.fill(); ctx.strokeStyle = colOf(ev.d, .9); ctx.stroke(); ctx.fillStyle = colOf(ev.d); ctx.textAlign = 'center'; ctx.fillText(ev.text, bx + w / 2, by + H / 2 + .5) });
    /* ③ 누른 자리 옆 작은 카드: 거리·ATR, 이 봉의 사건, 보이는 구간 합계 */
    const here = E.filter(ev => ev.i === ip).map(ev => ev.text), cnt = {}; vis.forEach(ev => { cnt[ev.kind] = (cnt[ev.kind] || 0) + 1 });
    const lines = [`지금 가격까지 ${txt} (${pct >= 0 ? '+' : '−'}${fmtP(Math.abs(price - last), prec)})${at ? ` · ATR ${(Math.abs(price - last) / at).toFixed(1)}배` : ''}`];
    if(here.length) lines.push('이 봉: ' + here.join(' · '));
    const sum = Object.keys(KIND).filter(k => cnt[k]).map(k => `${KIND[k]} ${cnt[k]}`).join(' · '); lines.push(sum ? '보이는 구간: ' + sum : '보이는 구간에 표시할 사건이 없어요');
    ctx.font = `500 11px ${LC.FONT}`; const cw = Math.max(...lines.map(s => ctx.measureText(s).width)) + 16, chh = lines.length * 16 + 10;
    let cx = this.x + 16, cy = this.y + 16; if(cx + cw > A.w - 70) cx = this.x - cw - 16; if(cy + chh > A.h) cy = this.y - chh - 16; cx = Math.max(2, cx); cy = Math.max(2, cy);
    rrect(ctx, cx, cy, cw, chh, 6); ctx.fillStyle = 'rgba(16,19,26,.9)'; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.14)'; ctx.stroke();
    ctx.textAlign = 'left'; lines.forEach((s, k) => { ctx.fillStyle = k === 0 ? '#e9ecf2' : 'rgba(200,206,218,.8)'; ctx.fillText(s, cx + 8, cy + 13 + k * 16) });
    ctx.restore() }
}
function ATR(c, i){ let s = 0, n = 0; for(let k = Math.max(1, i - 13); k <= i; k++){ const b = c[k], p = c[k - 1]; s += Math.max(b.high - b.low, Math.abs(b.high - p.close), Math.abs(b.low - p.close)); n++ } return n ? s / n : 0 }
LC.peek = { events, KIND, Peek };
/* 그리기 층 맨 위에 그려요 (작도·선택 손잡이보다 위) */
LC.overlaysTop = LC.overlaysTop || []; LC.overlaysTop.push({ draw: (ctx, d) => { const p = d.v.peek; if(p && p.on) p.draw(ctx, d) } });
})();
