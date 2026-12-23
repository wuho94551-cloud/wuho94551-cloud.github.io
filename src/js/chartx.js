/* 차트 손질: ① 시간 눈금 아래 미니맵(받아 둔 봉 전체 + 지금 보는 구간, 끌어서 이동) ② 가격 눈금 아래 구석의 A(가격 자동 맞춤)·L(로그)·↕(최고/최저 표시)·▭(미니맵) 단추
   ③ 지금 화면에 보이는 봉 중 최고가·최저가 이름표 */
(() => {
const { store } = LC;
const MMH = 24;
const phone = () => !!(LC.app && LC.app.isPhone);
const X = LC.chartx = {
  mmOn(){ return !phone() && store.get('miniMap', true) },
  hiloOn(){ return store.get('hiLo', true) },
  attach(v){
    if(v._x || !v.box || !v.chart) return; v._x = true;
    const mm = document.createElement('canvas'); mm.className = 'cv-mm'; mm.title = '미니맵: 받아 둔 봉 전체예요. 밝은 칸이 지금 보는 구간이고, 끌거나 눌러서 옮겨요';
    const cn = document.createElement('div'); cn.className = 'cv-corner';
    cn.innerHTML = '<button data-c="auto" title="가격 눈금 자동 맞춤 켜기 · 끄기 (켜져 있으면 밝아요. 가격 칸을 끌거나 차트를 위아래로 밀면 꺼져요)">A</button><button data-c="log" title="로그 눈금">L</button><button data-c="hilo" class="pc" title="화면 안 최고가·최저가 표시">↕</button><button data-c="mm" class="pc" title="미니맵 보이기/숨기기">▭</button>';
    v.box.appendChild(mm); v.box.appendChild(cn); v._mm = mm; v._cn = cn;
    cn.onclick = e => { const b = e.target.closest('button'); if(!b) return; const c = b.dataset.c, ps = v.chart.priceScale('right');
      if(c === 'auto'){ let on = true; try{ on = ps.options().autoScale !== false }catch(x){} ps.applyOptions({ autoScale: !on }); LC.toast && LC.toast(on ? '가격 눈금을 지금 그대로 고정했어요' : '가격 눈금을 자동으로 맞췄어요', '', 1500) }
      if(c === 'log'){ v.setLog(!v.log); if(v === LC.app.v){ const l = document.getElementById('btnLog'), p = document.getElementById('btnPct'); l && l.classList.toggle('on', v.log); p && p.classList.remove('on') } }
      if(c === 'hilo'){ store.set('hiLo', !X.hiloOn()); LC.app.views.forEach(o => o.sigP && o.sigP.req && o.sigP.req()) }
      if(c === 'mm'){ store.set('miniMap', !store.get('miniMap', true)); LC.app.views.forEach(o => X.layout(o)) }
      X.sync(v) };
    /* 미니맵 끌기: 밝은 칸 안을 잡으면 그대로 옮기고, 밖을 누르면 그 자리가 가운데로 와요 */
    let drag = null;
    mm.addEventListener('pointerdown', e => { const r = X.win(v); if(!r) return; const W = mm.clientWidth, n = v.shown.length, x = e.offsetX, li = x / W * (n - 1), w = r.to - r.from;
      if(li < r.from || li > r.to) X.go(v, li - w / 2, w); drag = { x0: x, f0: (li < r.from || li > r.to) ? li - w / 2 : r.from, w }; try{ mm.setPointerCapture(e.pointerId) }catch(_){} e.preventDefault() });
    mm.addEventListener('pointermove', e => { if(!drag) return; const n = v.shown.length; X.go(v, drag.f0 + (e.offsetX - drag.x0) / mm.clientWidth * (n - 1), drag.w) });
    const end = () => { drag = null }; mm.addEventListener('pointerup', end); mm.addEventListener('pointercancel', end);
    try{ v.chart.timeScale().subscribeVisibleLogicalRangeChange(() => X.drawMM(v)) }catch(e){}
    /* 휴대폰 십자선(꾹 누르기)에 지금가에서 몇 %인지 붙여요 */
    try{ v.chart.subscribeCrosshairMove(p => { const k = p && p.point && (p.paneIndex == null || p.paneIndex === 0) ? p.point.y : null; if(k !== (v._xhY == null ? null : v._xhY)){ v._xhY = k; v.drawings && v.drawings.poke && v.drawings.poke(1) } }) }catch(e){}
    this.layout(v);
  },
  win(v){ try{ return v.chart.timeScale().getVisibleLogicalRange() }catch(e){ return null } },
  go(v, from, w){ const n = v.shown.length; from = Math.max(-w * .5, Math.min(n - 1 - w * .2, from)); v.chart.timeScale().setVisibleLogicalRange({ from, to: from + w }) },
  layout(v){ if(!v._mm) return; const on = this.mmOn() && !v._rv; v.box.classList.toggle('mm-on', on); v._mm.hidden = !on; this.sync(v); setTimeout(() => { this.sync(v); this.drawMM(v) }, 60) },
  /* 구석 단추 자리와 켜짐 표시를 눈금 크기에 맞춰요 */
  /* 휴대폰은 A · L을 손가락 크기로 키워서 가격 칸 맨 아래(시간 칸 바로 위)에 둬요 */
  sync(v){ const cn = v._cn; if(!cn) return; let pw = 60, th = 26; try{ pw = v.chart.priceScale('right').width() || 60; th = v.chart.timeScale().height() || 26 }catch(e){}
    const bottom = v._rv ? LC.review.H(v) : this.mmOn() ? MMH : 0, ph = phone(),   /* 복기 막대가 있으면 그 위로 */ css = ph ? `width:${pw}px;height:${th + 42}px;bottom:${bottom}px;--th:${th}px` : `width:${pw}px;height:${th}px;bottom:${bottom}px`;
    if(cn._css !== css){ cn._css = css; cn.style.cssText = css } cn.classList.toggle('narrow', pw < 64 || ph); cn.classList.toggle('ph', ph);
    let auto = true; try{ auto = v.chart.priceScale('right').options().autoScale !== false }catch(e){}
    const B = k => cn.querySelector(`[data-c="${k}"]`); B('auto').classList.toggle('on', auto); B('log').classList.toggle('on', !!v.log); B('hilo').classList.toggle('on', this.hiloOn()); B('mm').classList.toggle('on', this.mmOn());
    if(v._mm && !v._mm.hidden){ const w = `calc(100% - ${pw}px)`; if(v._mm.style.width !== w) v._mm.style.width = w } },
  drawMM(v){
    const cv = v._mm; if(!cv || cv.hidden) return; const c = v.shown, n = c.length; const W = cv.clientWidth, H = cv.clientHeight; if(!W || !H || n < 2) return;
    const dpr = window.devicePixelRatio || 1; if(cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)){ cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr) }
    const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    let lo = Infinity, hi = -Infinity; for(const b of c){ if(b.close < lo) lo = b.close; if(b.close > hi) hi = b.close } const sp = hi - lo || 1;
    const css = k => (getComputedStyle(document.documentElement).getPropertyValue(k) || '').trim(), acc = css('--accent') || '#5b9cf6', step = Math.max(1, Math.floor(n / (W * 1.5)));
    ctx.beginPath(); for(let i = 0; i < n; i += step){ const x = i / (n - 1) * W, y = H - 3 - (c[i].close - lo) / sp * (H - 6); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y) } ctx.lineTo(W, H - 3 - (c[n - 1].close - lo) / sp * (H - 6));
    ctx.strokeStyle = acc; ctx.globalAlpha = .65; ctx.lineWidth = 1; ctx.stroke(); ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath(); ctx.globalAlpha = .08; ctx.fillStyle = acc; ctx.fill(); ctx.globalAlpha = 1;
    const r = this.win(v); if(!r) return; const x1 = Math.max(0, r.from / (n - 1) * W), x2 = Math.min(W, r.to / (n - 1) * W);
    ctx.fillStyle = document.documentElement.dataset.theme === 'light' ? 'rgba(0,0,0,.08)' : 'rgba(255,255,255,.10)'; ctx.fillRect(x1, 0, Math.max(3, x2 - x1), H);
    ctx.strokeStyle = acc; ctx.globalAlpha = .8; ctx.strokeRect(x1 + .5, .5, Math.max(3, x2 - x1) - 1, H - 1); ctx.globalAlpha = 1 },
  /* 휴대폰 십자선 % : 십자선 가로줄 오른쪽 끝(가격 칸 바로 왼쪽)에 지금가 대비 등락 */
  drawPct(ctx, d, A){ const v = d.v, y = v && v._xhY; if(!phone() || y == null || !v.series || !v.last || !(y >= 0 && y <= A.h)) return;
    let p = null; try{ p = v.series.coordinateToPrice(y) }catch(e){} const c = v.last.close; if(p == null || !isFinite(p) || !c) return;
    const pc = (p / c - 1) * 100, txt = (pc > 0 ? '+' : '') + pc.toFixed(2) + '%', css = k => (getComputedStyle(document.documentElement).getPropertyValue(k) || '').trim();
    ctx.save(); ctx.font = '600 11px ' + (LC.FONT || 'sans-serif'); ctx.textBaseline = 'middle'; const w = ctx.measureText(txt).width + 10, h = 18, x = A.w - w - (v._plus && !v._plus.hidden ? 24 : 2), yy = Math.max(h / 2, Math.min(A.h - h / 2, y));
    ctx.fillStyle = Math.abs(pc) < 0.005 ? (css('--panel2') || '#333') : pc > 0 ? (css('--up') || '#26a69a') : (css('--down') || '#ef5350'); ctx.globalAlpha = .92;
    ctx.beginPath(); if(ctx.roundRect) ctx.roundRect(x, yy - h / 2, w, h, 4); else ctx.rect(x, yy - h / 2, w, h); ctx.fill(); ctx.globalAlpha = 1;
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.fillText(txt, x + w / 2, yy + .5); ctx.restore() },
  /* ③ 화면 안 최고·최저 이름표 */
  drawHiLo(ctx, d, A){
    if(!this.hiloOn() || !d.v) return; const c = d.bars(), r = this.win(d.v); if(!r || c.length < 3) return;
    const a = Math.max(0, Math.ceil(r.from)), b = Math.min(c.length - 1, Math.floor(r.to)); if(b - a < 2) return;
    let hi = a, lo = a; for(let i = a; i <= b; i++){ if(c[i].high > c[hi].high) hi = i; if(c[i].low < c[lo].low) lo = i }
    const th = document.documentElement.dataset.theme || ''; if(this._inkTh !== th){ this._inkTh = th; this._ink = (getComputedStyle(document.documentElement).getPropertyValue('--dim') || '').trim() || '#9aa0aa' } const ink = this._ink;
    ctx.save(); ctx.font = '11px ' + (LC.FONT || 'sans-serif'); ctx.textBaseline = 'middle';
    [[hi, c[hi].high, -1], [lo, c[lo].low, 1]].forEach(([i, p, s]) => { const x = d.tToX(c[i].time), y = d.pToY(p); if(x == null || y == null) return;
      const txt = (LC.fmtN ? LC.fmtN(p, d.v.prec) : String(p)), w = ctx.measureText(txt).width, left = x + 22 + w > A.w - 4, yy = y + s * 9;
      ctx.strokeStyle = ink; ctx.globalAlpha = .7; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, yy); ctx.lineTo(left ? x - 14 : x + 14, yy); ctx.stroke(); ctx.globalAlpha = 1;
      ctx.fillStyle = ink; ctx.textAlign = left ? 'right' : 'left'; ctx.fillText(txt, left ? x - 17 : x + 17, yy) });
    ctx.restore() }
};
LC.overlaysTop = LC.overlaysTop || []; LC.overlaysTop.push({ draw: (ctx, d, A) => X.drawPct(ctx, d, A) });
/* 차트 칸이 새로 생기면 붙이고, 1초마다 미니맵과 구석 단추를 맞춰요 */
setInterval(() => { if(!LC.app || !LC.app.views) return; LC.app.views.forEach(v => { if(!v._x) X.attach(v); else if(v._rv) LC.review.fitBar(v); else { if(v._mm && v._mm.hidden !== !X.mmOn()) X.layout(v); X.sync(v); X.drawMM(v) } }) }, 1000);
document.addEventListener('DOMContentLoaded', () => setTimeout(() => LC.app && LC.app.views.forEach(v => X.attach(v)), 300));
})();
