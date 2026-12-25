/* 차트 모양: 색 고르기 도구, 지표 띠 채우기, 차트 설정 창, 오른쪽 클릭 메뉴 */
(() => {
const { esc, store } = LC;
const L = LightweightCharts;

/* 색: '#rrggbb' 또는 'rgba(...)'를 {hex, a}로, 다시 문자열로 */
const parseColor = c => {
  c = (c || '#888888').trim(); let m;
  if((m = c.match(/^#([0-9a-f]{6})([0-9a-f]{2})?$/i))) return { hex:'#' + m[1], a: m[2] ? parseInt(m[2], 16)/255 : 1 };
  if((m = c.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i))) return { hex:'#' + m[1]+m[1]+m[2]+m[2]+m[3]+m[3], a:1 };
  if((m = c.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+))?\s*\)$/i)))
    return { hex:'#' + [m[1],m[2],m[3]].map(x => (+x).toString(16).padStart(2,'0')).join(''), a: m[4] == null ? 1 : +m[4] };
  return { hex:'#888888', a:1 };
};
const mkColor = (hex, a) => { if(a >= 0.999) return hex; const n = parseInt(hex.slice(1), 16); return `rgba(${n>>16&255},${n>>8&255},${n&255},${(+a).toFixed(2)})` };
/* 밝은 배경 위 글자: 너무 밝은 색(노랑 등)은 진하게 바꿔서 읽히게 해요 */
const readable = (c, light) => { const h = parseColor(c).hex; if(!light) return h; const n = parseInt(h.slice(1), 16), r = n >> 16 & 255, g = n >> 8 & 255, b = n & 255, l = (r * .299 + g * .587 + b * .114) / 255; if(l <= .55) return h; const k = .55 / l * .75; return '#' + [r, g, b].map(x => Math.round(x * k).toString(16).padStart(2, '0')).join('') };
/* 색 고르기: 네모 버튼을 누르면 팔레트 + 불투명도 창이 떠요 */
const colorField = (key, val) => `<button type="button" class="swatch" data-ck="${esc(key)}" data-v="${esc(val || '#888888')}"><i style="background:${esc(val || '#888888')}"></i></button>`;
const readColor = el => el.dataset.v;
const GRAYS = ['#ffffff','#d1d4dc','#b2b5be','#9598a1','#787b86','#5d606b','#434651','#2a2e39','#131722','#000000'];
const HUES = ['#f23645','#ff9800','#ffeb3b','#4caf50','#089981','#00bcd4','#2962ff','#673ab7','#9c27b0','#e91e63'];
const mix = (hex, to, k) => { const a = parseInt(hex.slice(1), 16), b = parseInt(to.slice(1), 16);
  return '#' + [16, 8, 0].map(sh => Math.round(((a >> sh) & 255) * (1 - k) + ((b >> sh) & 255) * k).toString(16).padStart(2, '0')).join('') };
const PALETTE = [GRAYS, HUES, ...[.8, .6, .4, .2].map(k => HUES.map(h => mix(h, '#ffffff', k))), ...[.25, .5].map(k => HUES.map(h => mix(h, '#000000', k)))];
/* 색 고르기 창: 색조·채도·밝기·진하기 막대, 색 코드, 스포이드, 팔레트, 최근 쓴 색 */
const hexToHsl = hex => { const n = parseInt(hex.slice(1), 16), r = (n>>16&255)/255, g = (n>>8&255)/255, b = (n&255)/255;
  const mx = Math.max(r,g,b), mn = Math.min(r,g,b), l = (mx+mn)/2, d = mx-mn; let h = 0, s = 0;
  if(d){ s = d/(1-Math.abs(2*l-1)); h = mx === r ? ((g-b)/d) % 6 : mx === g ? (b-r)/d + 2 : (r-g)/d + 4; h *= 60; if(h < 0) h += 360 }
  return [Math.round(h), Math.round(s*100), Math.round(l*100)] };
const hslToHex = (h, s, l) => { s /= 100; l /= 100; const k = n => (n + h/30) % 12, a = s*Math.min(l, 1-l), f = n => l - a*Math.max(-1, Math.min(k(n)-3, 9-k(n), 1));
  return '#' + [f(0), f(8), f(4)].map(x => Math.round(x*255).toString(16).padStart(2, '0')).join('') };
const PAL3 = [GRAYS, HUES, HUES.map(h => mix(h, '#ffffff', .45))];
const I_EYE = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M10.5 2.5l3 3-1.5 1.5-3-3zM9 4L3.5 9.5 3 13l3.5-.5L12 7"/></svg>';
const pick = (anchor, val, onInput) => {
  document.querySelectorAll('.cpop').forEach(x => x.remove());
  const c0 = parseColor(val); let hex = c0.hex, a = c0.a, [h, s, l] = hexToHsl(hex), changed = false;
  const SL = [['h','색조',360,'°'],['s','채도',100,'%'],['l','밝기',100,'%'],['a','진하기',100,'%']];
  const pop = document.createElement('div'); pop.className = 'cpop cpk';
  pop.innerHTML = `<div class="ck-top"><i class="ck-big"><b></b></i><input class="ck-hex num" maxlength="7" spellcheck="false" aria-label="색 코드">
      <button class="ck-eye" title="화면에서 색 집기" ${window.EyeDropper ? '' : 'hidden'}>${I_EYE}스포이드</button></div>
    ${SL.map(([k, n, mx, u]) => `<div class="ck-sl" data-k="${k}"><div class="ck-lb"><span>${n}</span><span class="ck-v"><input class="ck-n num" type="number" min="0" max="${mx}" data-k="${k}">${u}</span></div><div class="ck-tr"><i class="ck-bg"></i><i class="ck-th"></i></div></div>`).join('')}
    <hr><div class="ck-pal">${PAL3.flat().map(c => `<button data-c="${c}" style="background:${c}" aria-label="색 ${c}"></button>`).join('')}</div>
    <div class="ck-rt">최근 쓴 색</div><div class="ck-pal ck-rec"></div>`;
  document.body.appendChild(pop);
  const val4 = () => ({ h, s, l, a: Math.round(a*100) }), MAX = { h:360, s:100, l:100, a:100 };
  const recent = () => { const R = LC.store.get('recentColors', []); pop.querySelector('.ck-rec').innerHTML = R.map(c => `<button data-c="${c}" style="background:${c}" aria-label="색 ${c}"></button>`).join('') || '<span class="ck-none">아직 없어요</span>';
    pop.querySelector('.ck-rt').hidden = false };
  const upd = src => {
    if(!['hex','init','pal','eye'].includes(src)) hex = hslToHex(h, s, l);
    const v = mkColor(hex, a), V = val4();
    pop.querySelector('.ck-big b').style.background = v;
    if(src !== 'hex') pop.querySelector('.ck-hex').value = hex.toUpperCase();
    const bg = { h:'linear-gradient(90deg,' + [0,60,120,180,240,300,360].map(x => `hsl(${x},100%,50%)`).join(',') + ')',
      s:`linear-gradient(90deg,hsl(${h},0%,${l}%),hsl(${h},100%,${l}%))`, l:`linear-gradient(90deg,hsl(${h},${s}%,0%),hsl(${h},${s}%,50%),hsl(${h},${s}%,100%))`,
      a:`linear-gradient(90deg,transparent,${hex})` };
    pop.querySelectorAll('.ck-sl').forEach(el => { const k = el.dataset.k; el.querySelector('.ck-bg').style.background = bg[k]; el.querySelector('.ck-th').style.left = (V[k] / MAX[k] * 100) + '%';
      const n = el.querySelector('.ck-n'); if(src !== 'n' + k) n.value = V[k] });
    pop.querySelectorAll('.ck-pal [data-c]').forEach(b => b.classList.toggle('on', b.dataset.c.toLowerCase() === hex.toLowerCase() && (b.closest('.ck-rec') ? b.dataset.c === v : true)));
    if(src !== 'init'){ changed = true; onInput(v) }
  };
  const setK = (k, x, src) => { x = Math.max(0, Math.min(MAX[k], Math.round(x))); if(k === 'h') h = x; else if(k === 's') s = x; else if(k === 'l') l = x; else a = x/100; upd(src) };
  pop.querySelectorAll('.ck-tr').forEach(tr => tr.addEventListener('pointerdown', e => { const k = tr.closest('.ck-sl').dataset.k;
    const go = ev => { const r = tr.getBoundingClientRect(); setK(k, (ev.clientX - r.left) / r.width * MAX[k], 'drag') };
    go(e); tr.setPointerCapture(e.pointerId); tr.onpointermove = go; tr.onpointerup = () => { tr.onpointermove = null } }));
  pop.querySelectorAll('.ck-n').forEach(n => n.oninput = () => setK(n.dataset.k, +n.value || 0, 'n' + n.dataset.k));
  pop.querySelector('.ck-hex').oninput = e => { let t = e.target.value.trim(); if(!t.startsWith('#')) t = '#' + t;
    if(/^#[0-9a-f]{6}$/i.test(t)){ hex = t.toLowerCase(); [h, s, l] = hexToHsl(hex); upd('hex') } };
  pop.querySelector('.ck-eye').onclick = async () => { try{ const r = await new window.EyeDropper().open(); hex = r.sRGBHex.length === 7 ? r.sRGBHex : parseColor(r.sRGBHex).hex; [h, s, l] = hexToHsl(hex); upd('eye') }catch(e){} };
  pop.addEventListener('click', e => { const b = e.target.closest('[data-c]'); if(!b) return; const c = parseColor(b.dataset.c); hex = c.hex; if(b.closest('.ck-rec')) a = c.a; [h, s, l] = hexToHsl(hex); upd('pal') });
  recent(); upd('init');
  const r = anchor.getBoundingClientRect(), pr = pop.getBoundingClientRect();
  pop.style.left = Math.max(6, Math.min(r.left, innerWidth - pr.width - 6)) + 'px';
  pop.style.top = (r.bottom + pr.height + 6 < innerHeight ? r.bottom + 6 : Math.max(6, r.top - pr.height - 6)) + 'px';
  const close = () => { pop.remove(); document.removeEventListener('mousedown', off, true);
    if(changed){ const v = mkColor(hex, a), R = LC.store.get('recentColors', []).filter(x => x !== v); R.unshift(v); LC.store.set('recentColors', R.slice(0, 10)) } };
  const off = e => { if(!pop.contains(e.target) && !anchor.contains(e.target)) close() };
  setTimeout(() => document.addEventListener('mousedown', off, true));
  pop.close = close;
  return pop;
};
const openPicker = sw => pick(sw, sw.dataset.v, v => { sw.dataset.v = v; sw.querySelector('i').style.background = v; sw.dispatchEvent(new Event('input', { bubbles:true })) });
document.addEventListener('click', e => { const sw = e.target.closest('.swatch'); if(sw){ e.preventDefault(); document.querySelector('.cpop') && document.querySelector('.cpop').dataset.for === sw.dataset.ck ? document.querySelector('.cpop').remove() : (openPicker(sw), document.querySelector('.cpop').dataset.for = sw.dataset.ck) } });
LC.color = { parseColor, mkColor, colorField, readColor, pick, readable };
const DASH = [['0','실선'],['1','점선'],['2','파선'],['3','긴 파선']];
LC.DASH = DASH;

/* 지표 띠 채우기 (차트 안쪽, 봉 뒤에 그려요) */
class IndFill {
  constructor(v, ind){ this.v = v; this.ind = ind; const self = this;
    this.view = { zOrder(){ return ind.def.fill && (ind.def.fill.kind === 'ew' || ind.def.fill.kind === 'shapes') ? 'top' : 'bottom' }, renderer(){ return { draw(t){ try{ self.draw(t) }catch(e){} } } } };
    this.topView = { zOrder(){ return 'top' }, renderer(){ return { draw(t){ try{ self.drawTop(t) }catch(e){} } } } } }
  attached(p){ this.p = p } detached(){ this.p = null }
  updateAllViews(){} paneViews(){ const k = this.ind.def.fill && this.ind.def.fill.kind; return k === 'vwt' || k === 'vp' ? [this.view, this.topView] : [this.view] }
  /* 보이는 구간 매물대: 지금 보이는 봉(시각으로 찾아요)만 모아 계산하고, 보이는 범위·마지막 봉이 그대로면 지난 계산을 다시 써요 */
  vpVis(ind){ const v = this.v, c = v.shown || [], n = c.length; if(n < 3 || !LC.vpCalc) return null; let r = null; try{ r = v.chart.timeScale().getVisibleRange() }catch(e){} if(!r) return null;
    const lb = x => { let lo = 0, hi = n; while(lo < hi){ const m = (lo + hi) >> 1; if(c[m].time < x) lo = m + 1; else hi = m } return lo }, i0 = lb(+r.from), i1 = Math.min(n - 1, lb(+r.to + 1e-6) - 1);
    if(i1 - i0 < 2) return null; const p = ind.params, L = c[n - 1], key = [i0, i1, n, c[i0].time, L.close, L.volume, p.rows, p.va].join('|');
    if(this._vk !== key){ this._vk = key; this._vp = LC.vpCalc(c.slice(i0, i1 + 1), p.rows, p.va); ind.data._vp = this._vp } return this._vp }
  /* 맨 위 층: VWT 캔들 색칠, 매물대 POC 이름표 */
  drawTop(target){
    const ind = this.ind, F = ind.def.fill, st = ind.style, o = st.opts || {}; if(!F || ind.hidden || ind.tfOff || !this.p) return;
    const se = F.vis ? this.v.series : this.p.series, ts = this.v.chart.timeScale();
    target.useBitmapCoordinateSpace(sc => {
      const ctx = sc.context, hr = sc.horizontalPixelRatio, vr = sc.verticalPixelRatio, W = sc.bitmapSize.width;
      const X = t => { const x = ts.timeToCoordinate(t); return x == null ? null : x * hr }, Y = p => { const y = se.priceToCoordinate(p); return y == null ? null : y * vr };
      if(F.kind === 'vwt' && o.bars){ const V = ind.data._vwt || [], cols = V.cols || ['#00ffbb', '#ff1744'], bars = this.v.shown || []; if(!V.length) return;
        const tm = new Map(V.map(d => [d.time, d.t])), bw = Math.max(1, (ts.options().barSpacing || 6) * hr * .7);
        for(let i = bars.length - 1; i >= 0; i--){ const b = bars[i], x = X(b.time); if(x == null) continue; if(x < -bw) break; if(x > W + bw) continue; const t = tm.get(b.time); if(!t) continue;
          const yo = Y(b.open), yc = Y(b.close), yh = Y(b.high), yl = Y(b.low); if(yo == null || yh == null) continue; const col = t > 0 ? cols[0] : cols[1];
          ctx.fillStyle = col; ctx.fillRect(Math.round(x - hr/2), yh, Math.max(1, Math.round(hr)), yl - yh);
          ctx.fillRect(Math.round(x - bw/2), Math.min(yo, yc), Math.round(bw), Math.max(Math.round(hr), Math.abs(yc - yo))) } }
      if(F.kind === 'vp' && o.lbl){ const P = ind.data._vp, pl = st.plots[0]; if(!P || !pl.visible) return; const y = Y(P.pp), x = F.vis ? 0 : X(P.t1); if(y == null || x == null) return;
        const fs = Math.round(11 * vr), txt = 'POC ' + (LC.fmtN ? LC.fmtN(P.pp, this.v.prec) : P.pp.toFixed(2)); ctx.font = `600 ${fs}px ${LC.FONT}`;
        /* 보이는 구간 매물대는 막대가 오른쪽 끝에 붙어서, 이름표는 막대 왼쪽에 둬요 */
        const tw = ctx.measureText(txt).width, pd = 4 * hr, bx = F.vis ? Math.max(2, W - W * Math.max(5, Math.min(60, +o.wid || 28)) / 100 - tw - pd*2 - 6 * hr) : Math.min(x + 6 * hr, W - tw - pd*2 - 2), bh = fs + 6 * vr;
        ctx.fillStyle = pl.color; ctx.globalAlpha = .9; ctx.fillRect(bx, y - bh/2, tw + pd*2, bh); ctx.globalAlpha = 1;
        ctx.fillStyle = '#111'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillText(txt, bx + pd, y + vr) }
    });
  }
  draw(target){
    const ind = this.ind, F = ind.def.fill, st = ind.style.fill, o = ind.style.opts || {}; if(!F || !st || !st.show || ind.hidden || ind.tfOff || !this.p) return;
    const se = F.vis ? this.v.series : this.p.series, ts = this.v.chart.timeScale();
    /* 마지막 봉 뒤(미래) 시각은 차트가 좌표를 주지 않아서, 마지막 봉 위치 + 봉 간격으로 셈해요 (대기 주문 미리보기, 예상 구간 상자) */
    const cs = this.v.shown || this.v.candles || [], nC = cs.length, tL = nC ? cs[nC - 1].time : 0, iv = nC > 1 ? tL - cs[nC - 2].time : 0;
    target.useBitmapCoordinateSpace(sc => {
      const ctx = sc.context, hr = sc.horizontalPixelRatio, vr = sc.verticalPixelRatio, W = sc.bitmapSize.width;
      let xL = null; const X = t => { let x = ts.timeToCoordinate(t); if(x == null && iv > 0 && t > tL){ if(xL == null) xL = ts.timeToCoordinate(tL); if(xL != null) x = xL + (t - tL) / iv * (ts.options().barSpacing || 6) } return x == null ? null : x * hr },
        Y = p => { const y = se.priceToCoordinate(p); return y == null ? null : y * vr };
      if(F.kind === 'levels'){
        const lv = ind.style.levels, a = lv[F.a], b = lv[F.b]; if(!a || !b) return;
        const ya = Y(+a.v), yb = Y(+b.v); if(ya == null || yb == null) return;
        ctx.fillStyle = st.color; ctx.fillRect(0, Math.min(ya, yb), W, Math.abs(yb - ya)); return;
      }
      if(F.kind === 'shapes'){
        /* 상자·선·화살표를 그리는 공용 층 (ICT, 신호 지표). 가격 좌표는 캔들 기준이라 선이 없는 지표도 그려져요 */
        const S = ind.data[F.key]; if(!S) return; const main = this.v.series, Ym = p => { const y = (ind.def.overlay ? main : se).priceToCoordinate(p); return y == null ? null : y * vr };
        let light = null; const isLight = () => { if(light == null){ light = false; try{ light = lumOf(LC.chartStyle.get().bg1) > .55 }catch(e){} } return light };
        /* 'u' 롱 색, 'd' 숏 색, 'n' 회색, 'w' 흰색 (밝은 배경에서는 진한 회색) */
        const col = (c, a) => mkColor(parseColor(c === 'u' ? st.color : c === 'd' ? (st.color2 || st.color) : c === 'n' ? '#8d95a5' : c === 'w' ? (isLight() ? '#434651' : '#ffffff') : c).hex, a);
        const fs = Math.round(10 * vr); ctx.font = `600 ${fs}px ${LC.FONT}`;
        const Hb = sc.bitmapSize.height;
        /* 봉마다 값이 있는 선과 띠 (S.pl.t = 봉 시각). 보이는 구간만 이진 탐색으로 골라 그려요 */
        const PL = S.pl, PT = PL && PL.t; let pi0 = 0, pi1 = -1, pxs = null;
        if(PT && PT.length > 1){ const N = PT.length, xs = i => { const x = X(PT[i]); return x == null ? Infinity : x }; let a = 0, b = N - 1;
          while(a < b){ const m = (a + b) >> 1; if(xs(m) < -30 * hr) a = m + 1; else b = m } pi0 = Math.max(0, a - 1); a = pi0; b = N - 1;
          while(a < b){ const m = (a + b + 1) >> 1; if(xs(m) > W + 30 * hr) b = m - 1; else a = m } pi1 = Math.min(N - 1, a + 1);
          pxs = new Float64Array(pi1 - pi0 + 1); for(let i = pi0; i <= pi1; i++){ const x = X(PT[i]); pxs[i - pi0] = x == null ? NaN : x } }
        const PX = i => pxs[i - pi0], fin = v => v != null && isFinite(v);
        if(pxs) (PL.ribs || []).forEach(r => { const A = r.a, B = r.b, K = r.k, ok = i => fin(A[i]) && fin(B[i]) && fin(PX(i)) && fin(Ym(A[i])) && fin(Ym(B[i]));
          const draw = (s, e) => { ctx.beginPath(); for(let i = s - 1; i <= e; i++){ const x = PX(i), y = Ym(A[i]); i === s - 1 ? ctx.moveTo(x, y) : ctx.lineTo(x, y) }
            for(let i = e; i >= s - 1; i--) ctx.lineTo(PX(i), Ym(B[i])); ctx.closePath(); const cc = r.cols[K[s]]; ctx.fillStyle = col(cc[0], cc[1]); ctx.fill() };
          let s = null; for(let i = pi0 + 1; i <= pi1 + 1; i++){ const good = i <= pi1 && K[i] >= 0 && ok(i - 1) && ok(i); if(s != null && (!good || K[i] !== K[s])){ draw(s, i - 1); s = null } if(good && s == null) s = i } });
        (S.boxes || []).forEach(b => { const x1 = X(b.t1), x2 = b.t2 == null ? W : X(b.t2), sh = 5 * vr, y1 = b.full || b.strip === 'top' ? 0 : b.strip ? Hb - sh : Ym(b.hi), y2 = b.full || (b.strip && b.strip !== 'top') ? Hb : b.strip ? sh : Ym(b.lo);   /* strip: 맨 위·아래 가는 띠 */ if(x1 == null || x2 == null || y1 == null || y2 == null || x2 < 0 || x1 > W) return;
          const w = Math.max(x2 - x1, 2 * hr); ctx.fillStyle = col(b.col, b.a ?? .14); ctx.fillRect(x1, y1, w, y2 - y1);
          if(b.border){ ctx.strokeStyle = col(b.col, b.ba ?? .45); ctx.lineWidth = hr; ctx.strokeRect(x1 + hr / 2, y1, w - hr, y2 - y1) }
          if(b.label && w > 30 * hr){ ctx.fillStyle = col(b.col, .9); ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillText(b.label, Math.max(x1, 0) + 4 * hr, y1 + 2 * vr) } });
        if(pxs) (PL.paths || []).forEach(q => { const Vv = q.v, c0 = col(q.col, q.a ?? .85), k = q.kind || 'line';
          if(k === 'dot' || k === 'cross'){ const r = (q.r || 1.3) * hr; ctx.fillStyle = c0; ctx.strokeStyle = c0; ctx.lineWidth = hr;
            for(let i = pi0; i <= pi1; i++){ const x = PX(i), y = fin(Vv[i]) ? Ym(Vv[i]) : null; if(!fin(x) || y == null) continue;
              if(k === 'dot'){ ctx.beginPath(); ctx.arc(x, y, r, 0, 6.3); ctx.fill() } else { const d = 2.5 * hr; ctx.beginPath(); ctx.moveTo(x - d, y); ctx.lineTo(x + d, y); ctx.moveTo(x, y - d); ctx.lineTo(x, y + d); ctx.stroke() } } return }
          ctx.beginPath(); ctx.setLineDash(q.dash ? [4 * hr, 3 * hr] : []); let on = false, py = null;
          for(let i = pi0; i <= pi1; i++){ const x = PX(i), y = fin(Vv[i]) ? Ym(Vv[i]) : null; if(!fin(x) || y == null){ on = false; continue }
            if(!on){ ctx.moveTo(x, y); on = true } else { if(k === 'step') ctx.lineTo(x, py); ctx.lineTo(x, y) } py = y }
          ctx.strokeStyle = c0; ctx.lineWidth = (q.w || 1) * hr; ctx.stroke(); ctx.setLineDash([]) });
        /* 오른쪽 끝 이름표 (xe = 선이 끝나는 자리, 화면 밖이면 화면 끝): 값이 붙어 있는 선끼리 글자가 겹치면 선 아래로, 거기도 차 있으면 왼쪽으로 비켜요. 줄바꿈이 있으면 두 줄로. halo면 캔들 위에서도 읽히게 배경색 테두리를 둘러요 */
        const used = [], edge = (s, y, xe = W, halo) => { const T = s.split('\n'), lh = Math.round(fs * 1.3), h = fs + lh * (T.length - 1), w = Math.max(...T.map(t => ctx.measureText(t).width)), hit = (x, b) => used.find(u => x - w < u[1] && x > u[0] && b - h < u[3] && b > u[2]); let x = Math.min(xe, W) - 6 * hr, b = y - 2 * vr, u = hit(x, b);
          if(u){ const lo = y + 3 * vr + h; if(!hit(x, lo)) b = lo; else for(let k = 0; u && k < 5; k++){ x = u[0] - 8 * hr; u = hit(x, b) } } used.push([x - w, x, b - h, b]); ctx.textAlign = 'right'; if(halo){ ctx.strokeStyle = isLight() ? 'rgba(255,255,255,.8)' : 'rgba(12,14,20,.75)'; ctx.lineWidth = 3 * hr; ctx.lineJoin = 'round' }
          T.forEach((t, i) => { const yy = b - lh * (T.length - 1 - i); if(halo) ctx.strokeText(t, x, yy); ctx.fillText(t, x, yy) }) };
        /* 선 끝 이름표(end)는 봉에 붙은 글자(파동 번호, 최근 고점 …)와도 겹치지 않게 그 자리를 먼저 채워 둬요 */
        if((S.lines || []).some(l => l.end && l.label)) (S.texts || []).forEach(t => { const x = X(t.time), y0 = Ym(t.price); if(x == null || y0 == null || x < 0 || x > W || t.mid || t.sz || t.big) return; const w = ctx.measureText(t.text).width / 2 + 4 * hr, y = y0 + (t.up ? -7 - (t.off || 0) : 7 + (t.off || 0)) * vr; used.push([x - w, x + w, t.up ? y - fs - 3 * vr : y - vr, t.up ? y + vr : y + fs + 3 * vr]) });
        (S.lines || []).forEach(l => { const x1 = X(l.t1), x2 = l.t2 == null ? W : X(l.t2), y = Ym(l.p); if(x1 == null || x2 == null || y == null || x2 < 0 || x1 > W) return;
          ctx.beginPath(); ctx.setLineDash(l.dot ? [1.5 * hr, 2.5 * hr] : l.dash ? [4 * hr, 3 * hr] : []); ctx.moveTo(x1, y); ctx.lineTo(x2, y); ctx.strokeStyle = col(l.col, l.a ?? .85); ctx.lineWidth = (l.w || 1.2) * hr; ctx.stroke(); ctx.setLineDash([]);
          if(l.label){ ctx.fillStyle = col(l.col, .95); ctx.textBaseline = 'bottom'; if(l.t2 == null || l.end) edge(l.label, y, x2, l.end); else { ctx.textAlign = 'center'; ctx.fillText(l.label, (Math.max(x1, 0) + Math.min(x2, W)) / 2, y - 2 * vr) } } });
        (S.dots || []).forEach(d => { const x = X(d.time), y = Ym(d.p || 0); if(x == null || y == null || x < -5 || x > W + 5) return; ctx.fillStyle = d.col; ctx.beginPath(); ctx.arc(x, y, Math.max(1.5 * hr, Math.min(3 * hr, (ts.options().barSpacing || 6) * hr * .32)), 0, 6.3); ctx.fill() });
        (S.marks || []).forEach(m => { const x = X(m.time), y0 = Ym(m.price); if(x == null || y0 == null || x < -20 || x > W + 20) return; const up = m.d > 0, c = col(up ? 'u' : 'd', 1), s = 5 * hr, y = y0 + (up ? 8 : -8) * vr;
          ctx.fillStyle = c; ctx.beginPath(); if(up){ ctx.moveTo(x, y); ctx.lineTo(x - s, y + s * 1.5); ctx.lineTo(x + s, y + s * 1.5) } else { ctx.moveTo(x, y); ctx.lineTo(x - s, y - s * 1.5); ctx.lineTo(x + s, y - s * 1.5) } ctx.closePath(); ctx.fill();
          if(m.text){ ctx.textAlign = 'center'; ctx.textBaseline = up ? 'top' : 'bottom'; ctx.fillText(m.text, x, y + (up ? s * 1.5 + 2 * vr : -s * 1.5 - 2 * vr)) } });
        (S.segs || []).forEach(g => { const x1 = X(g.t1), x2 = X(g.t2), y1 = Ym(g.p1), y2 = Ym(g.p2); if(x1 == null || x2 == null || y1 == null || y2 == null || (Math.max(x1, x2) < 0 && !g.ext) || Math.min(x1, x2) > W) return;
          let xe = x2, ye = y2; if(g.ext && x2 > x1 && x2 < W){ ye = y1 + (y2 - y1) * (W - x1) / (x2 - x1); xe = W }   /* 오른쪽 끝까지 늘린 추세선 */
          ctx.beginPath(); ctx.setLineDash(g.dot ? [1.5 * hr, 2.5 * hr] : g.dash ? [4 * hr, 3 * hr] : []); ctx.moveTo(x1, y1); ctx.lineTo(xe, ye); ctx.strokeStyle = col(g.col, g.a ?? .85); ctx.lineWidth = (g.w || 1.2) * hr; ctx.stroke(); ctx.setLineDash([]) });
        (S.texts || []).forEach(t => { let x = X(t.time); const y0 = Ym(t.price); if(x == null || y0 == null || x < -30 || x > W + 30) return; const y = t.mid ? y0 : y0 + (t.up ? -7 - (t.off || 0) : 7 + (t.off || 0)) * vr; ctx.textAlign = 'center'; ctx.textBaseline = t.mid ? 'middle' : t.up ? 'bottom' : 'top';
          const f1 = t.sz ? Math.round(t.sz * vr) : t.big ? Math.round(13 * vr) : fs; ctx.font = `600 ${f1}px ${LC.FONT}`;
          if(t.bg || t.bgc){ const w = ctx.measureText(t.text).width + 8 * hr, h = f1 + 4 * vr; if(x <= W) x = Math.min(x, W - w / 2 - 2 * hr);   /* 방금 나온 신호의 이름표가 오른쪽 끝에서 잘리지 않게 */
            ctx.fillStyle = t.bgc ? col(t.bgc, t.bga ?? 1) : t.bg; ctx.fillRect(x - w / 2, t.mid ? y - h / 2 : t.up ? y - h + 1 * vr : y - 1 * vr, w, h) }
          const hasBg = !!(t.bg || t.bgc) && !t.mid; ctx.fillStyle = col(t.col, t.a ?? 1); ctx.fillText(t.text, x, t.up ? y - (hasBg ? 1 * vr : 0) : y + (hasBg ? 1 * vr : 0)) });
        /* 상태판: 지금 할 일과 가격을 왼쪽 위(지표 이름 줄 아래) 카드로. 오른쪽은 가격표가 쓰니까 비워 둬요. 좁은 화면에서도 모든 줄을 보여 주되, 글자와 줄 간격을 줄이고 긴 값은 잘라요.
           지금은 휴대폰 크게 보기에서만 여기서 앞 두 줄을 그려요. 넓은 화면은 접고 펴는 카드(chartview dockSync)로, 휴대폰 세로 화면은 아래 칸 카드로 보여요 */
        const MPg = LC.mpage, mpOn = !!(MPg && MPg.on && LC.app && this.v === LC.app.v);
        if(S.panel && S.panel.length && mpOn && MPg.big){   /* 휴대폰 크게 보기에서만 차트 위에 앞 두 줄. 넓은 화면은 차트 위 접는 카드(chartview dockSync), 휴대폰 세로 화면은 아래 칸 카드(mpage)로 보여요 */ const cssW = W / hr, small = cssW < 560, f2 = Math.round((small ? 10 : 11) * vr), lh = f2 + (small ? 5 : 7) * vr, pad = (small ? 6 : 8) * hr, cut = mpOn ? 2 : 0, rows = cut ? S.panel.slice(0, cut) : S.panel; ctx.font = `600 ${f2}px ${LC.FONT}`; ctx.textBaseline = 'middle';
          const maxW = Math.min(W * (small ? .88 : .5), 430 * hr), kw = Math.max(...rows.map(r => ctx.measureText(r[0]).width)), fit = (s, w) => { if(ctx.measureText(s).width <= w) return s; let t = s; while(t.length > 1 && ctx.measureText(t + '…').width > w) t = t.slice(0, -1); return t + '…' };
          const vwMax = maxW - kw - pad * 3, vals = rows.map(r => fit(String(r[1]), vwMax)), vw = Math.max(...vals.map(s => ctx.measureText(s).width)), bw = kw + vw + pad * 3, bh = rows.length * lh + pad, x0 = 8 * hr; let y0 = 34 * vr; { try{ const lg = this.v.box.querySelector('.lg'), ch = this.v.box.querySelector('.cv-chart'); if(lg && ch) y0 = Math.max(y0, (lg.getBoundingClientRect().bottom - ch.getBoundingClientRect().top + 4) * vr) }catch(e){} }
          /* 앞 지표의 상태판 높이만큼 내려요 (같은 칸에 있는 것만) */
          for(const o2 of this.v.inds){ if(o2 === ind) break; const F2 = o2.def.fill, s2 = o2.style.fill; if(!F2 || F2.kind !== 'shapes' || !s2 || !s2.show || o2.hidden || o2.tfOff || !!o2.def.overlay !== !!ind.def.overlay) continue;
            const P2 = (o2.data[F2.key] || {}).panel; if(P2 && P2.length) y0 += (cut ? Math.min(cut, P2.length) : P2.length) * lh + pad + 6 * vr }
          const lt = isLight(); ctx.fillStyle = lt ? 'rgba(255,255,255,.93)' : 'rgba(16,19,26,.86)'; ctx.fillRect(x0, y0, bw, bh); ctx.strokeStyle = lt ? 'rgba(0,0,0,.14)' : 'rgba(255,255,255,.14)'; ctx.lineWidth = hr; ctx.strokeRect(x0 + hr / 2, y0 + hr / 2, bw - hr, bh - hr);
          rows.forEach((r, i) => { const y = y0 + pad / 2 + lh * (i + .5); ctx.textAlign = 'left'; ctx.fillStyle = lt ? 'rgba(70,76,88,.85)' : 'rgba(200,206,218,.75)'; ctx.fillText(r[0], x0 + pad, y); ctx.fillStyle = readable(col(r[2] || (lt ? '#1f2329' : '#e9ecf2'), 1), lt); ctx.fillText(vals[i], x0 + pad * 2 + kw, y) }) }
        return;
      }
      if(F.kind === 'between'){
        const A = ind.data[F.a] || [], B = ind.data[F.b] || []; if(!A.length || A.length !== B.length) return;
        const up = [], dn = []; for(let i = 0; i < A.length; i++){ const x = X(A[i].time); if(x == null || x < -50 || x > W + 50) continue; up.push([x, Y(A[i].value)]); dn.push([x, Y(B[i].value)]) }
        if(up.length < 2) return;
        if(st.color2){ /* 위·아래가 뒤바뀌면 다른 색 (일목 구름) */
          for(let i = 1; i < up.length; i++){ ctx.beginPath(); ctx.moveTo(up[i-1][0], up[i-1][1]); ctx.lineTo(up[i][0], up[i][1]); ctx.lineTo(dn[i][0], dn[i][1]); ctx.lineTo(dn[i-1][0], dn[i-1][1]); ctx.closePath();
            ctx.fillStyle = up[i][1] <= dn[i][1] ? st.color : st.color2; ctx.fill() } return }
        ctx.beginPath(); up.forEach(([x,y], i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y)); for(let i = dn.length-1; i >= 0; i--) ctx.lineTo(dn[i][0], dn[i][1]);
        ctx.closePath(); ctx.fillStyle = st.color; ctx.fill(); return;
      }
      if(F.kind === 'ew'){
        const E = ind.data[F.key]; if(!E) return; const up = parseColor(st.color), dn = parseColor(st.color2 || st.color), fs = Math.round(11 * vr);
        ctx.font = `600 ${fs}px ${LC.FONT}`; ctx.textAlign = 'center';
        const path = (pts, col, dash) => { ctx.beginPath(); let ok = false; pts.forEach(q => { const x = X(q.time), y = Y(q.price); if(x == null || y == null) return; ok ? ctx.lineTo(x, y) : ctx.moveTo(x, y); ok = true });
          ctx.setLineDash(dash ? [4*hr, 4*hr] : []); ctx.strokeStyle = col; ctx.lineWidth = 1.6 * hr; ctx.stroke(); ctx.setLineDash([]) };
        const label = (q, prev, col) => { const x = X(q.time), y = Y(q.price); if(x == null || y == null || !q.label) return; const above = prev ? q.price > prev.price : true;
          ctx.fillStyle = col; ctx.textBaseline = above ? 'bottom' : 'top'; ctx.fillText(q.label, x, y + (above ? -5 : 5) * vr) };
        E.waves.forEach(w => { const col = w.bull ? up : dn, solid = mkColor(col.hex, 1);
          path(w.pts, mkColor(col.hex, .9)); w.pts.forEach((q, i) => label(q, w.pts[i-1], solid));
          if(w.abc.length){ const all = [w.pts[5], ...w.abc]; path(all, mkColor(col.hex, .6), true); w.abc.forEach((q, i) => label(q, all[i], mkColor(col.hex, .8))) } });
        if(E.fibs.length && E.from != null){ const x0 = X(E.from); if(x0 != null){ ctx.textAlign = 'left'; ctx.textBaseline = 'bottom'; ctx.font = `${Math.round(10 * vr)}px ${LC.FONT}`;
          E.fibs.forEach(f => { const y = Y(f.p); if(y == null) return; ctx.beginPath(); ctx.setLineDash([2*hr, 3*hr]); ctx.moveTo(x0, y); ctx.lineTo(W, y); ctx.strokeStyle = 'rgba(160,170,185,.55)'; ctx.lineWidth = hr; ctx.stroke(); ctx.setLineDash([]);
            ctx.fillStyle = 'rgba(160,170,185,.9)'; ctx.fillText(`${f.f} (${LC.fmtN ? LC.fmtN(f.p, ind.v ? ind.v.prec : 2) : f.p.toFixed(2)})`, x0 + 4*hr, y - 2*vr) }) } }
        return;
      }
      if(F.kind === 'vwt'){
        /* 리본: 띠~중간선은 진하게, 중간선 사이는 옅게. 네온 빛: VWMA 선 뒤에 넓고 옅은 선을 두 겹 */
        const V = ind.data[F.key] || [], cols = V.cols || ['#00ffbb', '#ff1744'], pts = [];
        for(const d of V){ const x = X(d.time); if(x == null || x < -50 || x > W + 50) continue; pts.push({ x, m:Y(d.m), u:Y(d.u), l:Y(d.l), um:Y(d.um), lm:Y(d.lm), t:d.t }) }
        if(pts.length < 2) return; const alpha = Math.max(0, Math.min(1, (100 - (+o.tr || 0))/100));
        const area = (s, e, k1, k2, col) => { ctx.beginPath(); for(let i = s; i <= e; i++) i === s ? ctx.moveTo(pts[i].x, pts[i][k1]) : ctx.lineTo(pts[i].x, pts[i][k1]);
          for(let i = e; i >= s; i--) ctx.lineTo(pts[i].x, pts[i][k2]); ctx.closePath(); ctx.fillStyle = col; ctx.fill() };
        const line = (s, e, col, w) => { ctx.beginPath(); for(let i = s; i <= e; i++) i === s ? ctx.moveTo(pts[i].x, pts[i].m) : ctx.lineTo(pts[i].x, pts[i].m); ctx.strokeStyle = col; ctx.lineWidth = w * hr; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke() };
        /* 선을 감싸는 리본: 선에서 ATR 띠 끝까지를 네 겹으로, 선 가까이는 진하고 바깥으로 갈수록 옅게 (트레이딩뷰처럼 가장자리 없이) */
        const band = (s, e, f, col) => { ctx.beginPath();
          for(let i = s; i <= e; i++){ const p = pts[i], y = p.m + (p.u - p.m) * f; i === s ? ctx.moveTo(p.x, y) : ctx.lineTo(p.x, y) }
          for(let i = e; i >= s; i--){ const p = pts[i]; ctx.lineTo(p.x, p.m + (p.l - p.m) * f) } ctx.closePath(); ctx.fillStyle = col; ctx.fill() };
        let i0 = 0; const run = (s, e) => { const hex = parseColor(pts[s].t > 0 ? cols[0] : cols[1]).hex;
          if(o.rib && alpha > 0){ const a = Math.min(.6, alpha * 2.4);   /* 투명도 90 → 리본 가장자리 약 8%, 선 가까이 약 45% */ [[1, .35], [.72, .5], [.45, .7], [.22, .9]].forEach(([f, k]) => band(s, e, f, mkColor(hex, a * k))) }
          if(o.glow && ind.style.plots[0].visible){ line(s, e, mkColor(hex, .05), 16); line(s, e, mkColor(hex, .09), 10); line(s, e, mkColor(hex, .18), 5) } };
        for(let i = 1; i <= pts.length; i++) if(i === pts.length || pts[i].t !== pts[i0].t){ run(i0, Math.min(i, pts.length - 1)); i0 = i }
        return;
      }
      if(F.kind === 'vp' && F.vis){
        /* 보이는 구간 매물대: 화면 오른쪽 끝에 붙여 그려요 */
        const P = this.vpVis(ind); if(!P) return; const wmax = W * Math.max(5, Math.min(60, +o.wid || 28)) / 100, mx = Math.max(...P.tot) || 1, xr = W - 2 * hr;
        for(let r = 0; r < P.R; r++){ const ya = Y(P.lo + (r+1)*P.h), yb = Y(P.lo + r*P.h); if(ya == null || yb == null) continue; const inVA = r >= P.a && r <= P.z;
          const h = Math.max(1, yb - ya - Math.max(1, vr)), wu = P.up[r]/mx * wmax, wd = P.dn[r]/mx * wmax;
          ctx.fillStyle = inVA ? o.vaUp : o.up; ctx.fillRect(xr - wu, ya, wu, h); ctx.fillStyle = inVA ? o.vaDn : o.dn; ctx.fillRect(xr - wu - wd, ya, wd, h) }
        const pl = ind.style.plots[0]; if(o.pocL && pl && pl.visible){ const y = Y(P.pp); if(y != null){ ctx.strokeStyle = pl.color; ctx.lineWidth = Math.max(1, (+pl.width || 1) * hr); ctx.setLineDash([6*hr, 4*hr]); ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); ctx.setLineDash([]) } }
        if(o.vaL){ ctx.setLineDash([4*hr, 3*hr]); ctx.strokeStyle = 'rgba(160,170,185,0.7)'; ctx.lineWidth = hr; [P.vaHi, P.vaLo].forEach(v => { const y = Y(v); if(y == null) return; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke() }); ctx.setLineDash([]) }
        return;
      }
      if(F.kind === 'vp'){
        const P = ind.data[F.key]; if(!P) return; const x0 = X(P.t0), x1 = X(P.t1); if(x0 == null || x1 == null) return;
        const span = Math.max(40 * hr, x1 - x0), mx = Math.max(...P.tot) || 1, wmax = span * Math.max(5, Math.min(100, +o.wid || 40))/100, yT = Y(P.hi), yB = Y(P.lo);
        if(o.box && yT != null && yB != null){ ctx.fillStyle = 'rgba(120,134,156,0.05)'; ctx.fillRect(x0, yT, x1 - x0, yB - yT); ctx.strokeStyle = 'rgba(120,134,156,0.45)'; ctx.lineWidth = hr; ctx.strokeRect(x0, yT, x1 - x0, yB - yT) }
        for(let r = 0; r < P.R; r++){ const ya = Y(P.lo + (r+1)*P.h), yb = Y(P.lo + r*P.h); if(ya == null || yb == null) continue; const inVA = r >= P.a && r <= P.z;
          const h = Math.max(1, yb - ya - Math.max(1, vr)), wu = P.up[r]/mx * wmax, wd = P.dn[r]/mx * wmax;
          if(o.right){ ctx.fillStyle = inVA ? o.vaUp : o.up; ctx.fillRect(x1 - wu, ya, wu, h); ctx.fillStyle = inVA ? o.vaDn : o.dn; ctx.fillRect(x1 - wu - wd, ya, wd, h) }
          else { ctx.fillStyle = inVA ? o.vaUp : o.up; ctx.fillRect(x0, ya, wu, h); ctx.fillStyle = inVA ? o.vaDn : o.dn; ctx.fillRect(x0 + wu, ya, wd, h) } }
        if(o.vaL){ ctx.setLineDash([4*hr, 3*hr]); ctx.strokeStyle = 'rgba(160,170,185,0.7)'; ctx.lineWidth = hr;
          [P.vaHi, P.vaLo].forEach(v => { const y = Y(v); if(y == null) return; ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke() }); ctx.setLineDash([]) }
        return;
      }
      if(F.kind === 'band'){
        const D = ind.data[F.key] || []; const pts = [];
        for(const d of D){ const x = X(d.time); if(x == null || x < -50 || x > W + 50) continue; pts.push({ x, u:Y(d.up), l:Y(d.lo), t:d.t }) }
        if(pts.length < 2) return;
        /* 같은 방향이 이어지는 구간마다 바깥 → 안쪽으로 겹겹이 칠해서 은은하게 빛나 보이게 */
        const layers = [[1, .35], [.66, .55], [.33, .8]];
        let i0 = 0;
        const run = (s, e) => { const col = parseColor(pts[s].t > 0 ? st.color : st.color2 || st.color);
          layers.forEach(([k, a]) => { ctx.beginPath();
            for(let i = s; i <= e; i++){ const p = pts[i], m = (p.u + p.l)/2, h = (p.l - p.u)/2*k; i === s ? ctx.moveTo(p.x, m - h) : ctx.lineTo(p.x, m - h) }
            for(let i = e; i >= s; i--){ const p = pts[i], m = (p.u + p.l)/2, h = (p.l - p.u)/2*k; ctx.lineTo(p.x, m + h) }
            ctx.closePath(); ctx.fillStyle = mkColor(col.hex, col.a * a); ctx.fill() }) };
        for(let i = 1; i <= pts.length; i++) if(i === pts.length || pts[i].t !== pts[i0].t){ run(i0, Math.min(i, pts.length - 1)); i0 = i }
      }
    });
  }
}
LC.IndFill = IndFill;

/* 차트 전체 설정 (모든 칸에 같이 적용, 바꾼 값만 저장) */
const DEF = theme => { const light = theme === 'light';
  return { upColor:'#3d5f99', downColor:'#8a8e96', bodyVisible:false, borderVisible:true, borderUp:'#5b9cf6', borderDown: light ? '#787b86' : '#d1d4dc', wickVisible:true, wickUp:'#5b9cf6', wickDown: light ? '#787b86' : '#d1d4dc',
    lineColor:'#5b9cf6', lineWidth:2,
    bgType:'solid', bg1: light ? '#ffffff' : '#0b0c0f', bg2: light ? '#eef2f7' : '#14161b',
    vGrid:true, vGridColor: light ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.045)', hGrid:true, hGridColor: light ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.045)',
    crossMode:'0', crossColor: light ? '#8a8e96' : '#6b6f78', crossStyle:'3',
    textColor: light ? '#5f636b' : '#8b8f98', fontSize:11, lastLine:true, lastLabel:true,
    watermark:false, legendOHLC:true, legendVals:true, countdown:true, prevClose:false, precision:'auto', legendTitle:true, legendChange:true, scaleLabels:true, indLabels:true,
    /* 2026-12 설정 창 확장 */
    pal:'wuho', bgPreset:'', swapUD:false, titleFmt:'full', legendVol:false, invert:false, rightOffset:8, marginTop:12, marginBottom:14, crossWidth:1,
    sepColor:'', scaleBorder:'', wmColor:'', wheelZoom:true, tfZoom:true, sigKeep:true, kinetic:false, time12:false, alertLines:true, alertPlus:true } };
/* 배경이 밝은지 (밝은 배경이면 칸 경계·십자선 꼬리표를 밝은 쪽 색으로) */
const lumOf = c => { const h = parseColor(c).hex, r = parseInt(h.slice(1, 3), 16), g = parseInt(h.slice(3, 5), 16), b = parseInt(h.slice(5, 7), 16); return (r * .299 + g * .587 + b * .114) / 255 };
/* 예전에 한 종목에만 저장하던 정밀도는 종목별 목록으로 옮겨요 */
const CS0 = store.get('chartStyle', {}); if(CS0.precSym && CS0.precision && CS0.precision !== 'auto'){ CS0.precBy = { ...(CS0.precBy || {}), [CS0.precSym]: CS0.precision } } delete CS0.precSym; delete CS0.precision;
const CS = LC.chartStyle = {
  user: CS0,
  get(){ const o = { ...DEF(LC.app && LC.app.theme), ...this.user }, sym = LC.app && LC.app.v ? LC.app.v.sym : null; o.precision = (this.user.precBy || {})[sym] || 'auto'; return o },
  precFor(sym){ return (this.user.precBy || {})[sym] || 'auto' },
  set(k, v){ if(k === 'precision'){ const sym = LC.app && LC.app.v ? LC.app.v.sym : null; const P = this.user.precBy = { ...(this.user.precBy || {}) }; if(sym){ if(v === 'auto') delete P[sym]; else P[sym] = v } }
    else this.user[k] = v; store.set('chartStyle', this.user); this.applyAll() },
  setMany(o){ Object.assign(this.user, o); store.set('chartStyle', this.user); this.applyAll() },
  reset(){ this.user = {}; store.set('chartStyle', {}); this.applyAll() },
  DEF, lumOf,
  applyAll(){ (LC.app ? LC.app.views : []).forEach(v => this.apply(v)) },
  mainOpts(type){ const S = this.get(), o = { priceLineVisible:S.lastLine, lastValueVisible:S.lastLabel };
    if((type === 'candle' || type === 'ha') && !S.bodyVisible) Object.assign(o, { priceLineVisible:false, lastValueVisible:false });
    if(type === 'candle' || type === 'ha') Object.assign(o, { upColor: S.bodyVisible ? S.upColor : 'rgba(0,0,0,0)', downColor: S.bodyVisible ? S.downColor : 'rgba(0,0,0,0)', borderVisible:S.borderVisible, borderUpColor:S.borderUp, borderDownColor:S.borderDown,
      wickVisible:S.wickVisible, wickUpColor:S.wickUp, wickDownColor:S.wickDown });
    if(type === 'hollow') Object.assign(o, { upColor:'rgba(0,0,0,0)', downColor:S.downColor, borderVisible:true, borderUpColor:S.upColor, borderDownColor:S.downColor, wickVisible:S.wickVisible, wickUpColor:S.wickUp, wickDownColor:S.wickDown });
    if(type === 'bar') Object.assign(o, { upColor:S.upColor, downColor:S.downColor, thinBars:false });
    if(type === 'line') Object.assign(o, { color:S.lineColor, lineWidth:+S.lineWidth });
    if(type === 'area'){ const c = parseColor(S.lineColor); Object.assign(o, { lineColor:S.lineColor, lineWidth:+S.lineWidth, topColor:mkColor(c.hex, .35), bottomColor:mkColor(c.hex, 0) }) }
    return o },
  apply(v){
    const S = this.get(); let light = LC.app && LC.app.theme === 'light'; try{ light = lumOf(S.bg1) > .55 }catch(e){}
    const border = S.scaleBorder || (light ? '#d6dce4' : 'rgba(255,255,255,0.08)'), sep = S.sepColor || border;
    const line = (c) => ({ color:c, style:+S.crossStyle, width:Math.max(1, Math.min(4, +S.crossWidth || 1)), labelBackgroundColor: light ? '#5b6678' : '#2b3647' });
    v.chart.applyOptions({
      layout:{ background: S.bgType === 'gradient' ? { type:L.ColorType.VerticalGradient, topColor:S.bg1, bottomColor:S.bg2 } : { type:L.ColorType.Solid, color:S.bg1 },
        textColor:S.textColor, fontSize:+S.fontSize, fontFamily:LC.FONT, panes:{ separatorColor:sep, separatorHoverColor: light ? '#b8c2cf' : 'rgba(255,255,255,0.2)' } },
      grid:{ vertLines:{ visible:S.vGrid, color:S.vGridColor }, horzLines:{ visible:S.hGrid, color:S.hGridColor } },
      crosshair:{ mode:+S.crossMode, vertLine:line(S.crossColor), horzLine:line(S.crossColor) },
      handleScale:{ mouseWheel: S.wheelZoom !== false }, kineticScroll:{ mouse: !!S.kinetic },
      rightPriceScale:{ borderColor:border, invertScale: !!S.invert, scaleMargins:{ top: Math.max(0, Math.min(40, +S.marginTop)) / 100, bottom: Math.max(0, Math.min(40, +S.marginBottom)) / 100 } },
      /* 끝없는 확대·축소를 켜 두면 봉 굵기에 끝을 둬요 (거기서 더 키우면 작은 분봉으로) */
      timeScale:{ borderColor:border, maxBarSpacing: S.tfZoom !== false ? (v.zmax ? v.zmax() : LC.ZMAX || 50) : 0 } });
    /* 오른쪽 여백은 바뀔 때만 (넣을 때마다 차트가 맨 오른쪽으로 튀어요) */
    const ro = Math.max(0, Math.min(60, +S.rightOffset || 0)); if(v._ro !== ro){ if(v._ro != null || ro !== 8) v.chart.timeScale().applyOptions({ rightOffset: ro }); v._ro = ro }
    /* 시간 글자: 24시간 / 오전·오후 */
    if(v._t12 !== !!S.time12){ v._t12 = !!S.time12; const hm = (d, sec) => (S.time12 ? `${d.getHours() < 12 ? '오전' : '오후'} ${(d.getHours() % 12) || 12}:${LC.pad(d.getMinutes())}` : LC.pad(d.getHours()) + ':' + LC.pad(d.getMinutes())) + (sec ? ':' + LC.pad(d.getSeconds()) : '');
      v.chart.applyOptions({ timeScale:{ tickMarkFormatter:(t, type) => { const d = new Date(t*1000); return type===0 ? String(d.getFullYear()) : type===1 ? (d.getMonth()+1)+'월' : type===2 ? (d.getMonth()+1)+'/'+d.getDate() : hm(d, type === 4) } },
        localization:{ locale:'ko-KR', timeFormatter:t => { const d = new Date(t*1000); return `${d.getFullYear()}-${LC.pad(d.getMonth()+1)}-${LC.pad(d.getDate())} ${hm(d, !!(LC.secs && LC.secs.is(v.tf)))}` } } }) }
    /* 숨긴 지표 신호 점을 켜고 끄면 바로 다시 계산해요 */
    if(v._sk !== (S.sigKeep !== false)){ const was = v._sk; v._sk = S.sigKeep !== false; if(was != null && v.sigOnly) v.inds.forEach(i => { if(i.hidden) v.sigOnly(i, true) }) }
    v.setTitle && v.setTitle(); v.box.classList.toggle('lg-vol', !!S.legendVol);
    v.series.applyOptions(this.mainOpts(v.type)); v.lastLabel && v.lastLabel();
    const ck = S.borderUp + S.borderDown + S.upColor + S.downColor + S.borderVisible; if(v.indColorKey !== ck){ const first = v.indColorKey == null; v.indColorKey = ck; if(!first && v.shown && v.shown.length) v.updateInds(true) }
    /* 정밀도는 바꿀 때 보던 종목에만 써요 (BTC에서 1로 맞춘 게 0.08짜리 코인에 가면 눈금이 전부 0이 돼요) */
    const pv = this.precFor(v.sym), fixed = pv !== 'auto', pr = fixed ? +pv : (v.autoPrec ?? v.prec); if(v.prec !== pr){ v.autoPrec = v.autoPrec ?? v.prec; v.prec = pr; v.applyPrec ? v.applyPrec() : v.series.applyOptions({ priceFormat:{ type:'price', precision:pr, minMove:1/10**pr } }) }
    if(v.prevCloseOn !== S.prevClose){ v.prevCloseOn = S.prevClose; if(v.shown && v.shown.length) v.renderAll() }
    v.inds.forEach(i => i.series.forEach(se => { try{ se.applyOptions({ lastValueVisible: !i.def.overlay && S.indLabels }) }catch(e){} }));
    v.box.classList.toggle('no-title', !S.legendTitle); v.box.classList.toggle('no-chg', !S.legendChange);
    v.box.classList.toggle('no-ohlc', !S.legendOHLC); v.box.classList.toggle('no-vals', !S.legendVals); v.box.classList.toggle('no-cd', !S.countdown);
    try{
      if(S.watermark && L.createTextWatermark){ const lines = [{ text:v.sym.replace(/USDT$/, '') + (v.market === 'futures' ? ' · 무기한' : ''), color: S.wmColor || (light ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.05)'), fontSize:64, fontFamily:LC.FONT, fontStyle:'700' }];
        if(v.wm) v.wm.applyOptions({ lines }); else v.wm = L.createTextWatermark(v.chart.panes()[0], { horzAlign:'center', vertAlign:'center', lines }) }
      else if(v.wm){ v.wm.detach(); v.wm = null }
    }catch(e){}
  },
  /* 설정 창은 chartset.js 에 있어요 (LC.chartStyle.modal) */
  modal(){ LC.toast('설정 창을 불러오지 못했어요. 새로고침해 주세요.', 'err') }
};

/* 오른쪽 클릭 메뉴 */
LC.ctxMenu = (x, y, items) => {
  document.querySelectorAll('.ctxm').forEach(m => m.remove());
  const m = document.createElement('div'); m.className = 'ctxm';
  m.innerHTML = items.map((it, i) => it === '-' ? '<hr>' : `<button data-i="${i}">${esc(it[0])}${it[2] ? `<small>${esc(it[2])}</small>` : ''}</button>`).join('');
  document.body.appendChild(m);
  const r = m.getBoundingClientRect(); m.style.left = Math.min(x, innerWidth - r.width - 6) + 'px'; m.style.top = Math.min(y, innerHeight - r.height - 6) + 'px';
  const off = e => { if(!m.contains(e.target)){ m.remove(); document.removeEventListener('mousedown', off, true) } };
  setTimeout(() => document.addEventListener('mousedown', off, true));
  m.onclick = e => { const b = e.target.closest('button'); if(!b) return; m.remove(); document.removeEventListener('mousedown', off, true); items[+b.dataset.i][1]() };
};
})();
