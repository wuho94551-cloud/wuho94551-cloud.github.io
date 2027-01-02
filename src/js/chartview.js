/* 차트 한 칸: 캔들, 지표, 작도, 알림, 리플레이 */
(() => {
/* 봉 마감까지 남은 시간: 59:12, 3:05:09, 2일 4시간 */
const cdFmt = ms => { ms = Math.max(0, ms); const s = Math.floor(ms/1000), d = Math.floor(s/86400), h = Math.floor(s%86400/3600), m = Math.floor(s%3600/60), x = s%60, P = n => String(n).padStart(2, '0');
  return d ? `${d}일 ${h}시간` : h ? `${h}:${P(m)}:${P(x)}` : `${P(m)}:${P(x)}` };
const KC = new Map();   /* 최근 본 봉 묶음: 종목|시장|분봉 → { t, c } */
const L = LightweightCharts;
const SERIES_BY_TYPE = { candle:L.CandlestickSeries, hollow:L.CandlestickSeries, ha:L.CandlestickSeries, bar:L.BarSeries, line:L.LineSeries, area:L.AreaSeries };
const UP = '#5b9cf6', DN = '#f0616d';
const ZMAX = LC.ZMAX = 50;   /* 끝없는 확대·축소를 켜 두면 봉은 이 굵기(px)까지만 커지고, 더 키우면 작은 분봉으로 넘어가요 */
const FUT_N = 1000, FUT_MIN = 500;   /* 마지막 봉 오른쪽에 시각을 깔아 두는 칸 수, 이보다 적게 남으면 다시 깔아요 */
let seq = 0;
const RI = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`, RI_PLAY = RI('M7 5l11 7-11 7z');   /* 리플레이 단추 그림 */

/* 숨긴 지표의 신호 점: 지표를 숨겨도(눈 단추) 그 지표가 낸 롱·숏 신호 자리는 봉 아래·위에 작은 삼각형으로 남겨요.
   선·상자는 안 그려서 차트가 깔끔해요. "지표 모두 숨기기"를 눌렀을 땐 이것도 숨겨요. 차트 설정 → 캔버스 → 차트 위 표시에서 끌 수 있어요 */
class SigDots {
  constructor(v){ this.v = v; const self = this; this.pv = { zOrder(){ return 'top' }, renderer(){ return { draw(t){ try{ self.draw(t) }catch(e){} } } } };
    /* 화면 안 최고 · 최저 이름표는 봉과 같은 층에 그려요. 작도 층에 그리면 차트를 끄는 동안 그 이름표 두 개 때문에 화면만 한 층을 매번 하나 더 칠해야 해요 */
    this.hl = { zOrder(){ return 'normal' }, renderer(){ return { draw(t){ try{ t.useMediaCoordinateSpace(({ context, mediaSize }) => LC.chartx.drawHiLo(context, v.drawings, { w: mediaSize.width, h: mediaSize.height })) }catch(e){} } } } } }
  attached(p){ this.req = p.requestUpdate } detached(){ this.req = null }
  updateAllViews(){} paneViews(){ return [this.hl, this.pv] }
  draw(target){
    const v = this.v; if(v._indHid || v.replay) return; const key = v.sym + v.market + v.tf, L = v.inds.filter(i => i.hidden && !i.tfOff && i._sg && i._sg.length && i._sgK === key); if(!L.length) return;
    const S = LC.chartStyle.get(); if(S.sigKeep === false) return;
    const ts = v.chart.timeScale(), vr0 = ts.getVisibleRange(); if(!vr0) return; const t0 = +vr0.from, t1 = +vr0.to, bs = ts.options().barSpacing;
    target.useBitmapCoordinateSpace(({ context: ctx, horizontalPixelRatio: hr, verticalPixelRatio: vr }) => {
      const r = Math.max(3, Math.min(5, bs * .35)), gap = r * 2 + 2, stack = new Map(); ctx.save(); ctx.lineWidth = Math.max(1, hr); ctx.strokeStyle = LC.chartStyle.lumOf(S.bg1) > .55 ? 'rgba(255,255,255,.9)' : 'rgba(11,12,15,.85)';
      for(const ind of L){ const g = ind._sg; let lo = 0, hi = g.length; while(lo < hi){ const m = (lo + hi) >> 1; if(g[m].t < t0) lo = m + 1; else hi = m }
        for(let k = lo; k < g.length && g[k].t <= t1; k++){ const s = g[k], x = ts.timeToCoordinate(s.t); if(x == null) continue; const y0 = v.series.priceToCoordinate(s.p); if(y0 == null) continue;
          const sk = s.t * 2 + (s.d > 0 ? 1 : 0), n = stack.get(sk) || 0; stack.set(sk, n + 1);
          const X = x * hr, R = r * hr, Y = (s.d > 0 ? y0 + 4 + r + n * gap : y0 - 4 - r - n * gap) * vr;
          ctx.fillStyle = s.d > 0 ? '#00C176' : '#FF4D5E'; ctx.beginPath();
          if(s.d > 0){ ctx.moveTo(X, Y - R); ctx.lineTo(X + R, Y + R * .8); ctx.lineTo(X - R, Y + R * .8) } else { ctx.moveTo(X, Y + R); ctx.lineTo(X + R, Y - R * .8); ctx.lineTo(X - R, Y - R * .8) }
          ctx.closePath(); ctx.stroke(); ctx.fill() } }
      ctx.restore() }) }
}

class ChartView {
  constructor(app, host, cfg){
    this.app = app; this.id = ++seq;
    this.sym = cfg.sym || 'BTCUSDT'; this.market = cfg.market || 'futures'; this.tf = cfg.tf || '1m'; this.type = cfg.type || 'candle';
    this.candles = []; this.shown = []; this.inds = []; this.prec = 2; this.replay = null; this.log = false;
    const box = this.box = document.createElement('div'); box.className = 'cv';
    box.innerHTML = `<div class="cv-chart"></div>
      <div class="lg"><div class="lg1"><b class="lg-t"></b><span class="lg-bs"><button type="button" class="lg-b lg-fv" data-lg="fav" aria-label="즐겨찾기" aria-pressed="false"></button><button type="button" class="lg-b" data-lg="info" title="코인 정보: 설명 · 시가총액 · 유통량 · 링크" aria-label="코인 정보"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.1"/></svg></button><button type="button" class="lg-b" data-lg="cmp" title="종목 비교: 다른 종목을 같은 차트에 겹쳐 보기" aria-label="종목 비교"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button></span><span class="lg-mk"></span><span class="lg-o"></span><button type="button" class="lg-off" hidden>평소와 다름 <b></b></button></div><div class="lg-i"></div></div><div class="lg-p"></div>
      <div class="cv-cd num"></div><div class="cv-lat" hidden><i></i><span></span></div><div class="cv-load"><div class="cv-sk"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div></div>
      <div class="cv-replay" hidden><div class="rp-x" hidden></div><div class="rp-c"><span class="rp-t">리플레이</span><button data-r="back" title="한 봉 뒤로 (Shift+←)" aria-label="한 봉 뒤로">${RI('M18 5l-9 7 9 7zM6 5v14')}</button><button data-r="play" title="재생/멈춤" aria-label="재생">${RI_PLAY}</button><button data-r="step" title="한 봉 앞으로 (Shift+→)" aria-label="한 봉 앞으로">${RI('M6 5l9 7-9 7zM18 5v14')}</button>
        <select data-r="speed" aria-label="속도"><option value="1000">1x</option><option value="333">3x</option><option value="100">10x</option></select><span class="rp-time num"></span><button data-r="end" hidden>결과 보기</button><button data-r="exit">실시간으로</button></div></div>`;
    host.appendChild(box);
    this.q = s => box.querySelector(s);
    this.chart = L.createChart(this.q('.cv-chart'), {
      autoSize:true,
      layout:{ background:{color:'transparent'}, textColor:'#8b8f98', fontFamily:LC.FONT, fontSize:11, panes:{separatorColor:'rgba(255,255,255,0.08)', separatorHoverColor:'rgba(255,255,255,0.2)'} },
      grid:{ vertLines:{color:'rgba(255,255,255,.045)'}, horzLines:{color:'rgba(255,255,255,.045)'} },
      crosshair:{ mode:L.CrosshairMode.Normal },
      rightPriceScale:{ borderColor:'rgba(255,255,255,0.08)', scaleMargins:{top:0.12, bottom:0.14} },
      timeScale:{ borderColor:'rgba(255,255,255,0.08)', timeVisible:true, secondsVisible:false, rightOffset:8, barSpacing:4, minBarSpacing:0.5, allowShiftVisibleRangeOnWhitespaceReplacement:true,
        tickMarkFormatter:(t, type) => { const d = new Date(t*1000); return type===0 ? String(d.getFullYear()) : type===1 ? (d.getMonth()+1)+'월' : type===2 ? (d.getMonth()+1)+'/'+d.getDate() : LC.pad(d.getHours())+':'+LC.pad(d.getMinutes())+(type===4 ? ':'+LC.pad(d.getSeconds()) : '') } },
      localization:{ locale:'ko-KR', timeFormatter:t => { const d = new Date(t*1000); return `${d.getFullYear()}-${LC.pad(d.getMonth()+1)}-${LC.pad(d.getDate())} ${LC.pad(d.getHours())}:${LC.pad(d.getMinutes())}${LC.secs && LC.secs.is(this.tf) ? ':' + LC.pad(d.getSeconds()) : ''}` }, tickmarksPriceFormatter: LC.tickFmt }
    });
    /* 마지막 봉 오른쪽 빈 곳의 시간 눈금용 (값이 없어서 아무것도 안 그려져요) */
    this.futS = this.chart.addSeries(L.LineSeries, { priceScaleId:'fut', lastValueVisible:false, priceLineVisible:false, crosshairMarkerVisible:false }, 0);
    this.makeMain();
    this.bubbles = LC.Bubbles ? new LC.Bubbles() : null;
    this.drawings = new LC.Drawings(this); this.peek = LC.peek ? new LC.peek.Peek(this) : null;
    this.chart.subscribeCrosshairMove(p => { this.onCross(p); if(p.sourceEvent !== undefined || p.point) this.app.syncCross(this, p) });
    this.chart.timeScale().subscribeVisibleTimeRangeChange(r => this.app.syncRange(this, r));
    this.chart.subscribeClick(p => this.onClick(p));
    this.chart.timeScale().subscribeVisibleLogicalRangeChange(r => { LC.moved(); if(r && r.from < 150 && !this.replay) this.loadMore() });
    this.bindTfZoom();
    this.q('.cv-replay').addEventListener('click', e => { const b = e.target.closest('button'); if(!b) return;
      const f = { play:() => this.replayToggle(), step:() => this.replayStep(), back:() => this.replayBack(), exit:() => this.replayExit(), end:() => LC.review.end(this), prev:() => LC.review.go(this, 1), next:() => LC.review.go(this, -1) }[b.dataset.r]; f && f() });
    this.q('.cv-replay select').onchange = e => { if(this.replay){ this.replay.speed = +e.target.value; if(this.replay.timer){ this.replayToggle(); this.replayToggle() } } };
    box.addEventListener('click', e => { if(e.target.closest('.cv-cd')){ LC.clock && LC.clock.open(); return }
      if(e.target.closest('.lg-tg')){ this.lgCol = !this.lgCol; LC.store.set('lgCol', this.lgCol); this.renderLegendInds(); return }
      if(e.target.closest('.lg-all')){ this.eyeAll(); return }
      /* 범례 옆 작은 단추: 코인 정보 · 종목 비교 (메뉴를 거치지 않고 바로) */
      if(e.target.closest('.lg-off')){ LC.norm && LC.norm.open(); return }
      const lb = e.target.closest('.lg-b'); if(lb){ this.app && this.app.setActive && this.app.setActive(this); if(lb.dataset.lg === 'info'){ LC.oflow && LC.oflow.open('info') } else if(lb.dataset.lg === 'fav') this.app.favToggle(this.sym, this.market); else LC.compare && LC.compare.open(); return }
      if(e.target.closest('.lgr')) this.onLegendClick(e) });
    box.addEventListener('dblclick', e => { const row = e.target.closest('.lgr'); if(!row || e.target.closest('button')) return; const ind = this.inds.find(i => i.id === row.dataset.id); if(ind) this.editInd(ind) });
    /* 휴대폰은 처음에 지표 이름을 접어 둬요 (차트를 덜 가리게). 한 번 펼치거나 접으면 그대로 기억해요 */
    this.lgCol = LC.store.get('lgCol', matchMedia('(max-width:760px), (max-height:500px) and (pointer:coarse)').matches);
    /* 아래 칸 지표 이름은 각 칸 왼쪽 위에 붙여요. 칸 높이가 바뀌면 다시 맞춰요 */
    this.lgTimer = setInterval(() => this.placePaneLegends(), 700);
    box.addEventListener('dblclick', e => { if(e.target.closest('.lg,.cv-replay,.sel-bar,button') || (this.app.tool && this.app.tool !== 'cross')) return; this.resetView(true) });
    box.addEventListener('contextmenu', e => { if(e.target.closest('.lg,.cv-replay')) return; e.preventDefault(); this.app.setActive(this);
      const D = this.drawings, rc = D.cv.getBoundingClientRect(), hit = D.hitTest(e.clientX - rc.left, e.clientY - rc.top);
      const top = hit ? [[`이 작도 지우기`, () => D.remove(hit.item), ''], ['이 작도 설정…', () => { if(!D.sels().includes(hit.item)) D.setSel([hit.item]); D.settings(hit.item) }], '-'] : [];
      LC.ctxMenu(e.clientX, e.clientY, [...top, ['차트 설정…', () => LC.chartStyle.modal(), '모양·색'], ['지표 추가…', () => this.app.indModal()], '-',
        [(LC.mtf && LC.mtf.on ? '✓ ' : '　') + '여러 분봉 요약 (오른쪽 위)', () => LC.mtf && LC.mtf.toggle()],
        [(LC.walls && LC.walls.cfg().on ? '✓ ' : '　') + '호가 벽 표시', () => { const c = LC.walls.cfg(); c.on = !c.on; LC.store.set('wallCfg', c); LC.walls.poll() }], ['호가 벽 · 알림 설정…', () => LC.walls.modal()], '-',
        ['차트 그림 저장', () => this.screenshot()], ['리플레이', () => this.replayBegin()], ['처음 화면으로', () => this.resetView(true), '더블클릭'], ['오른쪽 끝으로', () => this.scrollNow()], ['가격 눈금 자동 맞춤', () => this.chart.priceScale('right').applyOptions({autoScale:true})], '-',
        ['이 종목 작도 모두 지우기', () => this.drawings.clear()]]) });
    /* 예전에 따로 넣은 이동평균선 여러 개는 '이동평균선 묶음' 하나로 합쳐요 */
    let inds = cfg.inds || [{key:'VOL'}, {key:'MAS'}]; const mas = inds.filter(x => x.key === 'MA');
    if(mas.length >= 2){ const P = { ...LC.IND.DEFS.MAS.params }, plots = []; for(let i = 1; i <= 8; i++) P['p'+i] = 0;
      mas.slice(0, 8).forEach((x, i) => { const q = x.params || {}; P['t'+(i+1)] = q.type || 'SMA'; P['p'+(i+1)] = +q.period || 20; plots[i] = (x.style && x.style.plots && x.style.plots[0]) || (x.color ? { color:x.color } : undefined) });
      const at = inds.indexOf(mas[0]); inds = inds.filter(x => x.key !== 'MA'); inds.splice(Math.min(at, inds.length), 0, { key:'MAS', params:P, style:{ plots:plots.map(p => p || {}) } }) }
    /* 추세 돌파 v4 → v5: 예전 기본값(1차 3R · 2차 6R)으로 저장돼 있으면 새 기본값(5R · 10R)으로 한 번 올려요. 직접 바꾼 값은 그대로 둬요 */
    inds.forEach(c => { if(c.key === 'TBREAK' && c.params && c.params.ver == null){ if(+c.params.tp1r === 3) c.params.tp1r = 5; if(+c.params.tp2r === 6) c.params.tp2r = 10; c.params.ver = 5 }
      /* 2026-12-26판부터 눌림 계획은 기본이 꺼짐. 켜 둔 적 없이 기본값 그대로이던 것만 한 번 꺼요 (새로 생긴 설정은 기본값으로) */
      if(c.key === 'TBREAK' && c.params && !(+c.params.ver >= 6)){ c.params.pb = 0; c.params.ver = 6 } });
    inds
      .forEach(c => this.addInd(c.key, c.params, c.color, c.hidden, true, c.style));
    LC.chartStyle.apply(this);
    this.load();
  }
  /* 복기 중에는 복기하기 전의 차트를 저장해요 (사이트를 닫았다 열어도 보던 차트로) */
  cfg(){ const b = this._rv ? this._rv.back : this; return { sym:b.sym, market:b.market, tf:b.tf, type:this.type, inds:this.inds.filter(i => !i._tmp).map(i => ({key:i.key, params:i.params, color:i.color, hidden:i.hidden && !i._rvHid && !(this._indHid || []).includes(i.id), style:i.style})) } }
  destroy(){ this.dead = true; this._indTok = null; this.closeStreams(); this.replayExit(true); this.drawings.destroy(); this.peek && this.peek.destroy(); this.chart.remove(); this.box.remove() }

  makeMain(){
    if(this.series) this.chart.removeSeries(this.series);
    const t = this.type, opts = { priceFormat:{type:'price', precision:this.prec, minMove:1/10**this.prec}, ...LC.chartStyle.mainOpts(t) };
    this.series = this.chart.addSeries(SERIES_BY_TYPE[t], opts, 0); this.lastPL = null;
    this.sigP = new SigDots(this); this.series.attachPrimitive(this.sigP);
    if(this.drawings) this.drawings.v = this;
  }
  /* 마지막 봉 뒤로 앞으로 올 봉들의 시각을 깔아요. 그래야 오른쪽 빈 곳에도 아래 시간 눈금과 커서 시간이 나와요.
     새 봉이 차례대로 열리면 그대로 쓰고, 분봉이 바뀌거나 봉이 건너뛰거나 남은 칸이 적을 때만 다시 깔아요 */
  future(){
    const c = this.shown, n = c ? c.length : 0, F = this._fut; if(!n) return this.futureClear(); const t = c[n-1].time;
    if(F && F.tf === this.tf){
      if(F.at === t) return;
      if(n > 1 && F.at === c[n-2].time && F.T[F.i] === t && F.T.length - F.i > FUT_MIN){ F.at = t; F.i++; return } }
    const T = []; for(let i = 0, x = t; i < FUT_N; i++) T.push(x = LC.tfEnd(this.tf, x) / 1000);
    this._fut = { tf:this.tf, at:t, i:0, T }; this.futS.setData(T.map(time => ({ time }))) }
  futureClear(){ if(!this._fut) return; this._fut = null; this.futS.setData([]) }
  /* 그 시각이 들어 있는 칸의 시작 시각 (마지막 봉 뒤쪽만). 깔아 둔 칸보다 더 뒤면 null */
  futureAt(t){ const F = this._fut; if(!F || t >= LC.tfEnd(this.tf, F.T[F.T.length-1]) / 1000) return null; let r = F.at; for(let i = F.i; i < F.T.length && F.T[i] <= t; i++) r = F.T[i]; return r }
  /* 몸통을 비운 캔들은 현재가 라벨이 투명해져서, 경계선 색으로 직접 그려요 */
  lastLabel(){ requestAnimationFrame(() => this.placeCd && this.placeCd());
    const S = LC.chartStyle.get(), b = this.shown[this.shown.length-1], need = (this.type === 'candle' || this.type === 'ha') && !S.bodyVisible;
    if(!need || !b){ if(this.lastPL){ try{ this.series.removePriceLine(this.lastPL) }catch(e){} this.lastPL = null } return }
    const o = { price:b.close, color: b.close >= b.open ? S.borderUp : S.borderDown, lineWidth:1, lineStyle:2, lineVisible:S.lastLine, axisLabelVisible:S.lastLabel, axisLabelTextColor:'#0b0c0f' };
    if(this.lastPL) this.lastPL.applyOptions(o); else this.lastPL = this.series.createPriceLine(o);
  }
  setType(t){ this.type = t; this.makeMain(); this.renderAll(); this.app.save(); LC.paper && LC.paper.lines() }
  toMain(bars){
    if(this.type === 'line' || this.type === 'area') return bars.map(b => ({time:b.time, value:b.close}));
    if(this.type !== 'ha'){ const S = LC.chartStyle.get();
      if(S.prevClose && this.type !== 'hollow') return bars.map((b, i) => { const up = b.close >= (i ? bars[i-1].close : b.open), c = up ? S.upColor : S.downColor;
        return {time:b.time, open:b.open, high:b.high, low:b.low, close:b.close, color: S.bodyVisible ? c : 'rgba(0,0,0,0)', borderColor: up ? S.borderUp : S.borderDown, wickColor: up ? S.wickUp : S.wickDown} });
      return bars.map(b => ({time:b.time, open:b.open, high:b.high, low:b.low, close:b.close})) }
    const out = []; bars.forEach((b, i) => { const c = (b.open+b.high+b.low+b.close)/4; const o = i ? (out[i-1].open + out[i-1].close)/2 : (b.open+b.close)/2;
      out.push({time:b.time, open:o, high:Math.max(b.high,o,c), low:Math.min(b.low,o,c), close:c}) }); this.ha = out; return out;
  }
  mainLast(b){
    if(this.type === 'line' || this.type === 'area') return {time:b.time, value:b.close};
    if(this.type !== 'ha'){ const S = LC.chartStyle.get(), c = this.candles, pc = c.length > 1 ? c[c.length-2].close : b.open;
      if(S.prevClose && this.type !== 'hollow'){ const up = b.close >= pc; return {time:b.time, open:b.open, high:b.high, low:b.low, close:b.close, color: S.bodyVisible ? (up ? S.upColor : S.downColor) : 'rgba(0,0,0,0)', borderColor: up ? S.borderUp : S.borderDown, wickColor: up ? S.wickUp : S.wickDown} }
      return {time:b.time, open:b.open, high:b.high, low:b.low, close:b.close} }
    const prev = this.ha && this.ha.length > 1 ? this.ha[this.ha.length - (this.ha[this.ha.length-1].time === b.time ? 2 : 1)] : null;
    const c = (b.open+b.high+b.low+b.close)/4, o = prev ? (prev.open+prev.close)/2 : (b.open+b.close)/2;
    const h = {time:b.time, open:o, high:Math.max(b.high,o,c), low:Math.min(b.low,o,c), close:c};
    if(this.ha){ if(this.ha.length && this.ha[this.ha.length-1].time === b.time) this.ha[this.ha.length-1] = h; else this.ha.push(h) }
    return h;
  }

  /* 데이터 */
  get rest(){ return LC.EP[this.market].rest }
  /* 거래소에서 봉 받기. since(초)를 주면 그 봉부터 지금까지만 */
  async fetchK(since){
    if(LC.secs && LC.secs.is(this.tf)){ const r = await LC.secs.klines(this.market, this.sym, this.tf, { since, v: this }); if(!since) this._bk = false; return r }
    if(this.market === 'hl'){ const r = await LC.hlm.klines(this.sym, this.tf); return since ? r.filter(b => b.time >= since) : r }
    /* 페이지가 뜨자마자(스크립트를 받기도 전에) 미리 걸어 둔 요청이 있으면 그 결과를 써요 */
    const E = window.__early; if(E && E.k === `${this.sym}|${this.market}|${this.tf}` && Date.now() - E.t < 20000){ window.__early = null; const er = await E.p; if(er && er.length){ const m = er.map(k => ({time:Math.floor(k[0]/1000), open:+k[1], high:+k[2], low:+k[3], close:+k[4], volume:+k[5], tbv:+k[9]})); LC.earlyUsed = true; if(!since) return m; if(m[0].time <= since) return m.filter(b => b.time >= since) } }
    try{ const rows = await LC.getJSON(`${this.rest}/klines?symbol=${this.sym}&interval=${this.tf}&limit=1000${since ? '&startTime=' + since * 1000 : ''}`, undefined, 1);
      if(!since) this._bk = false; return rows.map(k => ({time:Math.floor(k[0]/1000), open:+k[1], high:+k[2], low:+k[3], close:+k[4], volume:+k[5], tbv:+k[9]})) }
    catch(e){ /* 바이낸스가 막혔거나 응답이 없으면 바이비트에서 같은 종목 봉을 받아 보여 줘요 (실시간 시세도 바이비트 예비가 있어요) */
      const alt = await this.fetchBybit(since).catch(() => null); if(!alt || !alt.length) throw e; if(!since) this._bk = true; return alt } }
  async fetchBybit(since){ const I = { '1m':'1', '3m':'3', '5m':'5', '15m':'15', '30m':'30', '1h':'60', '2h':'120', '4h':'240', '6h':'360', '12h':'720', '1d':'D', '1w':'W', '1M':'M' }[this.tf]; if(!I) return null;
    const d = await LC.getJSON(`https://api.bybit.com/v5/market/kline?category=${this.market === 'spot' ? 'spot' : 'linear'}&symbol=${this.sym}&interval=${I}&limit=1000${since ? '&start=' + since * 1000 : ''}`, 9000);
    const L = (d && d.result && d.result.list) || []; return L.map(k => ({ time: Math.floor(+k[0] / 1000), open:+k[1], high:+k[2], low:+k[3], close:+k[4], volume:+k[5] })).reverse() }
  /* 연결이 끊겼다 다시 붙거나 잠자기에서 깨면, 끊긴 동안의 봉을 받아 채워요. 마지막 봉도 다시 받아서 덜 반영된 값을 고쳐요 */
  /* 지금 봉 묶음을 기기에 저장해요 (최근 1500봉, 종목·분봉 조합 40개까지) */
  saveDisk(){ if(!this.loadedSym || !this._ck || this.market === 'hl' || (LC.secs && LC.secs.is(this.tf)) || this.replay || this._bk || !this.candles || this.candles.length < 50) return;
    const ck = this._ck, c = this.candles.slice(-1500); LC.idb.set('kc:' + ck, { t: Date.now(), c, noMore: this.candles.length <= 1500 && !!this.noMore }).then(() => LC.idb.get('kcIdx')).then(ix => { ix = (ix || []).filter(k => k !== ck); ix.push(ck);
      const drop = ix.splice(0, Math.max(0, ix.length - 40)); drop.forEach(k => LC.idb.del('kc:' + k).catch(() => {})); return LC.idb.set('kcIdx', ix) }).catch(() => {}) }
  async backfill(tok = this.tok){
    if(this._win || this._bfBusy || !this.candles || !this.candles.length || !this.loadedSym) return; this._bfBusy = true;
    try{ const last = this.candles[this.candles.length - 1], rows = await this.fetchK(last.time); if(tok !== this.tok || (!rows.length && !rows.reload)) return;
      if(rows.reload || (this.market !== 'hl' && rows.length >= 1000)){ KC.delete(this._ck); return this.load() }   /* 너무 오래 끊겼으면 통째로 다시 */
      const c = this.candles; let n = 0;
      rows.forEach(b => { const L = c[c.length - 1]; if(L.time === b.time){ c[c.length - 1] = b; n++ } else if(b.time > L.time){ c.push(b); n++ } });
      if(!n || this.replay) return; this.shown = c;
      if(n <= 1){ const b = c[c.length - 1]; this.series.update(this.mainLast(b)); this.future(); this.lastLabel(); this.updateInds(false) } else { const r = this.chart.timeScale().getVisibleLogicalRange(); this.renderAll(); if(r) this.chart.timeScale().setVisibleLogicalRange({ from: r.from + n - 1, to: r.to + n - 1 }) }
      this.setLegend(c[c.length - 1]);
    }catch(e){} finally{ this._bfBusy = false; if(tok === this.tok) this.saveDisk() } }
  /* 자주 쓰는 다른 분봉을 한가할 때 미리 받아 둬요. 분봉을 바꾸면 기다림 없이 바로 떠요 */
  prefetchTf(){ if(this.market === 'hl' || this.replay) return; const sym = this.sym, m = this.market; if(this._pfKey === sym + m) return; this._pfKey = sym + m; clearTimeout(this._pfT);
    const favs = LC.store.get('tfFav', ['1m','5m','15m','1h','4h','1d']).filter(tf => tf !== this.tf && !(LC.secs && LC.secs.is(tf))).slice(0, 5); let i = 0;
    const next = () => { if(this.dead || this.sym !== sym || this.market !== m || i >= favs.length) return; if(document.hidden || navigator.onLine === false){ this._pfT = setTimeout(next, 5000); return }
      const tf = favs[i++], ck = `${sym}|${m}|${tf}`; if(KC.has(ck)) return next();
      LC.getJSON(`${LC.EP[m].rest}/klines?symbol=${sym}&interval=${tf}&limit=1000`).then(rows => { if(!KC.has(ck) && rows && rows.length){ KC.set(ck, { t: Date.now(), c: rows.map(k => ({time:Math.floor(k[0]/1000), open:+k[1], high:+k[2], low:+k[3], close:+k[4], volume:+k[5], tbv:+k[9]})), noMore: false }); while(KC.size > 14) KC.delete(KC.keys().next().value) } }).catch(() => {}).finally(() => { this._pfT = setTimeout(next, 600) }) };
    this._pfT = setTimeout(next, 2500) }
  /* 지난 신호 복기(js/review.js): 그 신호가 난 때의 봉만 받아요. w = { from, to, at } (초) */
  async fetchWin(w){ const s = LC.TFMS[this.tf], lim = this.market === 'futures' ? 1500 : 1000, end = Math.min(w.to * 1000, Date.now()), P = []; for(let t = w.from * 1000; t < end; t += lim * s) P.push(LC.getJSON(`${this.rest}/klines?symbol=${this.sym}&interval=${this.tf}&limit=${lim}&startTime=${t}&endTime=${Math.min(t + lim * s, end) - 1}`, undefined, 1));
    const by = new Map(); (await Promise.all(P)).forEach(r => r.forEach(k => by.set(k[0], k))); return [...by.values()].sort((a, b) => a[0] - b[0]).filter(k => k[0] + s <= Date.now()).map(k => ({ time:Math.floor(k[0]/1000), open:+k[1], high:+k[2], low:+k[3], close:+k[4], volume:+k[5], tbv:+k[9] })) }
  async load(){
    const win = this._wp || null; this._wp = null; if(!win && this._rv) LC.review.drop(this);   /* 복기하다가 다른 종목으로 가면 복기는 끝나요 */
    /* 그 거래소에 없는 분봉이면(하이퍼리퀴드 6시간봉) 가까운 4시간봉으로 열어요 */
    if(!LC.tfOk(this.market, this.tf)){ const sc = LC.secs && LC.secs.is(this.tf); this.tf = sc ? '1m' : '4h'; LC.toast(sc ? '하이퍼리퀴드 종목은 초봉이 없어서 1분봉으로 열었어요' : '하이퍼리퀴드에는 6시간봉이 없어서 4시간봉으로 열었어요'); setTimeout(() => { if(this.app){ this.app.syncHeader && this.app.syncHeader(); this.app.save() } }, 0) }
    /* 떠나는 봉 묶음은 잠깐 기억해 둬요 (분봉을 오갈 때 바로 보이게) */
    if(this.loadedSym && this._ck && this.candles && this.candles.length && !this.replay && !this._bk){ KC.delete(this._ck); KC.set(this._ck, { t: Date.now(), c: this.candles, noMore: this.noMore }); while(KC.size > 14) KC.delete(KC.keys().next().value); this.saveDisk() }
    const tok = this.tok = Math.random(), ck = `${this.sym}|${this.market}|${this.tf}`; const sec = !!(LC.secs && LC.secs.is(this.tf)); let hit = win ? null : KC.get(ck), fresh = hit && Date.now() - hit.t < (sec ? 5 : 30) * 6e4;
    this.closeStreams(); this.replayExit(true); this._win = win; this._live = null; this.noMore = !!win; this.loadedSym = null; this._lastMsg = 0; this._lag = null; this.inds.forEach(i => { i._alReady = false });
    const ld = this.q('.cv-load'); ld.hidden = false; ld.innerHTML = '<div class="cv-sk"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>';
    this.setTitle();
    this.q('.lg-mk').innerHTML = LC.session ? LC.session.badge(this.sym, this.market) : '';
    this.drawings.load(); if(this.bubbles) this.bubbles.items = []; if(this.wm) LC.chartStyle.apply(this);
    try{
      /* 기기에 저장해 둔 봉이 있으면 그걸 먼저 그리고, 빈 구간만 받아 채워요 (끊긴 구간이 900봉을 넘으면 통째로 다시 받아요) */
      if(!win && !fresh && this.market !== 'hl' && !sec){ const d = await LC.idb.get('kc:' + ck).catch(() => null); if(tok !== this.tok) return;
        const ms = LC.TFMS[this.tf] || 6e4; if(d && d.c && d.c.length > 50 && Date.now() - d.c[d.c.length - 1].time * 1000 < 900 * ms){ hit = d; fresh = true; this._fromDisk = true } }
      if(fresh){ this.candles = hit.c.slice(); this.noMore = !!hit.noMore }
      else { const r = await (win ? this.fetchWin(win) : this.fetchK()); if(tok !== this.tok) return; if(win && r.length < 30) throw new Error('그때 봉이 없어요'); this.candles = r }
      this.autoPrec = null; this.prec = this.app.precOf(this.sym, this.market) ?? LC.autoPrec(this.candles.length ? this.candles[this.candles.length-1].close : 1);
      this.applyPrec(); LC.chartStyle.apply(this);
      this.shown = this.candles; if(win) this.winBegin(win); this.renderAll(true);
      /* 종목이 바뀌면 가격 눈금을 새 종목에 맞추고 지금 봉이 보이게 해요 (시간 단위만 바뀌면 확대 정도는 그대로) */
      if(win){ this._zr = null; LC.review.view(this) } else if(this._vSym !== this.sym + this.market){ this._zr = null; this.resetView(false) } else if(this._zr) this.applyZr(tok); else { const ts = this.chart.timeScale(); if(ts.options().barSpacing < 1) ts.applyOptions({ barSpacing: 6 });   /* 봉이 점처럼 눌려 있으면 기본 굵기로 */
        this.scrollNow() } if(!win && this._bs1){ this.chart.timeScale().applyOptions({ barSpacing: this._bs1 }); this._bs1 = 0 }   /* 복기하기 전의 봉 너비로 (새 봉을 넣기 전에 바꾸면 차트 라이브러리가 잊어버려요) */
        this._vSym = win ? '' : this.sym + this.market; this.loadedSym = this.sym; this._ck = win ? '' : ck;
      ld.hidden = true; if(fresh) this.backfill(tok); this.prefetchTf();
      if(this._bk){ const cu = LC.netCool(this.market === 'spot' ? 'api.binance.com' : 'fapi.binance.com'), hm = cu ? `${LC.pad(new Date(cu).getHours())}:${LC.pad(new Date(cu).getMinutes())}까지` : '지금';
        if(!LC._bkToast || Date.now() - LC._bkToast > 5 * 6e4){ LC._bkToast = Date.now(); LC.toast(`바이낸스가 ${hm} 응답하지 않아서 바이비트 봉으로 보여 드려요. 풀리면 저절로 바이낸스로 돌아가요.`, 'alert', 8000) }
        clearTimeout(this._bkT); this._bkT = setTimeout(() => { if(tok === this.tok && this._bk) this.load() }, Math.max(30000, (cu || 0) - Date.now() + 3000)) }
    }catch(e){ if(tok !== this.tok) return;
      const cu = e && e.cool ? LC.netCool(this.market === 'spot' ? 'api.binance.com' : 'fapi.binance.com') : 0;
      ld.innerHTML = `<div class="cv-err">${cu ? `바이낸스가 요청이 많다고 ${LC.pad(new Date(cu).getHours())}:${LC.pad(new Date(cu).getMinutes())}까지 막아 두었어요. 풀리면 저절로 다시 불러와요.` : /늦어요/.test(e.message) ? '거래소 응답이 너무 늦어요.' : '데이터를 못 불러왔어요. 종목이나 인터넷 연결을 확인해 주세요.'}<button class="btn sm" data-retry>다시 시도</button></div>`;
      const retry = () => { this._wp = win; this.load() }; ld.querySelector('[data-retry]').onclick = retry;
      /* 저절로도 다시 시도해요: 5초, 10초, 20초… (최대 1분 간격). 인터넷이 다시 붙으면 바로 */
      this._loadTry = (this._loadTry || 0) + 1; clearTimeout(this._loadT); const again = () => { clearTimeout(this._loadT); window.removeEventListener('online', again); if(tok === this.tok) retry() };
      this._loadT = setTimeout(again, cu ? Math.max(5000, cu - Date.now() + 2500) : Math.min(6e4, 5000 * 2 ** (this._loadTry - 1))); window.addEventListener('online', again, { once:true }); return }
    this._loadTry = 0;
    this.prevPrice = win ? null : this.last && this.last.close;
    this._down = false;
    if(sec){ /* 초봉은 봉 스트림이 없어서 체결로 봉을 이어 그려요. 1분봉 스트림은 연결 상태만 봐요 (끊겼다 붙으면 빈 곳을 받아 채워요) */
      this.kws = LC.openWS(`${LC.EP[this.market].ws}/${this.sym.toLowerCase()}@kline_1m`, () => {}, ok => { if(!ok) this._down = true; else if(this._down){ this._down = false; this.backfill(tok) } this.app.setConn(this, ok) }, null, { stale:20000 });
      this.tws = LC.tradeHub(this.market, this.sym, m => { if(tok === this.tok && m && m.p) this.onTrade(+m.p, +m.q, +m.T, !!m.m) }) }
    else if(this.market === 'hl') this.kws = LC.hlm.stream(this.sym, this.tf, b => { if(tok === this.tok) this.onBar(b) }, ok => { this.app.setConn(this, ok); if(!ok) this._down = true; else if(this._down){ this._down = false; this.backfill(tok) } });
    else { let bnOk = false;
      this.kws = LC.openWS(`${LC.EP[this.market].ws}/${this.sym.toLowerCase()}@kline_${this.tf}`, m => {
        if(tok !== this.tok || !m.k) return; const k = m.k;
        this.queueBar({time:Math.floor(k.t/1000), open:+k.o, high:+k.h, low:+k.l, close:+k.c, volume:+k.v, tbv:+k.V});
      }, ok => { bnOk = ok; if(!ok) this._down = true; else if(this._down){ this._down = false; this.backfill(tok) }
        if(ok){ clearTimeout(this.bkT); this.bkT = null; this.stopBackup() } else if(!this.bkT && !this.bkws) this.bkT = setTimeout(() => { this.bkT = null; this.startBackup(tok) }, 8000);
        this.app.setConn(this, ok || this.bkOk, ok ? '' : this.bkOk ? 'bybit' : '') }, null, { stale:20000 });
      /* 처음 8초 안에 바이낸스가 안 열리면(막힌 지역 등) 바로 바이비트로 */
      clearTimeout(this.bkT); this.bkT = setTimeout(() => { this.bkT = null; if(!bnOk) this.startBackup(tok) }, 8000);
      /* 체결마다 마지막 봉을 바로 움직여요 (현물 봉 스트림은 2초에 한 번이라 느려요). 봉 스트림 값이 오면 그걸로 바로잡아요 */
      if(!win) this.tws = LC.tradeHub(this.market, this.sym, m => { if(tok === this.tok && m && m.p) this.onTrade(+m.p, +m.q, +m.T, !!m.m) }) }
    if(win){ this.app.onViewLoaded(this); return LC.review.ready(this) }   /* 옛 구간이라 실시간 자료(미결제약정 등)는 받지 않아요 */
    this.inds.filter(i => i.def.async).forEach(i => this.fetchAsync(i));
    clearInterval(this.asyncTimer); this.asyncTimer = setInterval(() => this.inds.filter(i => i.def.async).forEach(i => this.fetchAsync(i)), 60000);
    this.app.onViewLoaded(this);
  }
  /* 지금 봉으로. 차트 라이브러리의 부드러운 이동은 마지막 한 걸음을 빼먹어서 멀리서 오면 몇 봉 모자라게 멈춰요. 다 움직인 뒤 정확한 자리로 맞추고, 그 사이 차트를 만지면 그대로 둬요 */
  scrollNow(){ const ts = this.chart.timeScale(), stop = () => { clearTimeout(this._snT); this._snT = 0; ['pointerdown', 'wheel'].forEach(ev => this.box.removeEventListener(ev, stop, true)) }; if(this._snT) this._snX(); this._snX = stop; ts.scrollToRealTime();
    ['pointerdown', 'wheel'].forEach(ev => this.box.addEventListener(ev, stop, true)); this._snT = setTimeout(() => { stop(); if(!this.dead) ts.scrollToPosition(ts.options().rightOffset, false) }, 480) }
  /* 그 시각의 봉이 화면 밖이면 보이게 옮겨요 (뒤에 어떻게 됐는지도 보이게 가운데보다 조금 왼쪽에). 아직 받지 않은 옛날이면 그대로 둬요 */
  showAt(t){ const c = this.shown || [], ts = this.chart.timeScale(), r = ts.getVisibleLogicalRange(); if(!r || !c.length || t < c[0].time) return false;
    let k = c.length - 1; while(k > 0 && c[k].time > t) k--; const w = r.to - r.from, to = this._snT ? c.length - 1 + ts.options().rightOffset : r.to;   /* 지금 봉으로 옮기는 중이면 다 옮긴 자리로 봐요 */
    if(k < to - w + 2 || k > to){ if(this._snT) this._snX(); ts.setVisibleLogicalRange({ from: k - w * .4, to: k + w * .6 }) } return true }
  /* 끝없는 확대·축소: 봉이 가장 가늘 때 더 줄이면 다음 큰 분봉으로, 가장 굵을 때 더 키우면 다음 작은 분봉으로 넘어가요.
     보던 시간 범위는 그대로 두고, 고르는 분봉은 위 줄에 보이게 고른 분봉들이에요. PC는 Shift+휠로 바로 넘길 수 있어요 */
  bindTfZoom(){
    const box = this.box, T = () => this.chart.timeScale(), on = () => !this.replay && (!LC.chartStyle || LC.chartStyle.get().tfZoom !== false);
    const bs = () => T().options().barSpacing, atMin = () => bs() <= 0.51, atMax = () => bs() >= this.zmax() - 0.5;
    let acc = 0, accT = 0;
    const push = (dir, amt, need) => { const now = performance.now(); if(now - accT > 700 || Math.sign(acc) !== dir) acc = 0; accT = now; acc += dir * amt; if(Math.abs(acc) >= need){ acc = 0; this.tfStep(dir) } };
    box.addEventListener('wheel', e => {
      if(!on() || e.target.closest('.lg,.cv-replay,.sel-bar,.mtf,.cbd,.cv-load')) return;
      const k = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1, d = (e.deltaY || (e.shiftKey ? e.deltaX : 0)) * k; if(!d) return;
      /* Shift+휠: 차트를 옆으로 밀지 않고 분봉을 바로 한 칸씩 */
      if(e.shiftKey && !e.ctrlKey){ e.preventDefault(); e.stopPropagation(); if(!this._tzBusy) push(d > 0 ? 1 : -1, Math.min(Math.abs(d), 120), 90); return }
      if(this._tzBusy || e.altKey || e.metaKey || (LC.chartStyle && LC.chartStyle.get().wheelZoom === false && !e.ctrlKey)) return;
      const amt = Math.abs(d) * (e.ctrlKey ? 8 : 1);   /* 노트북 터치패드 오므리기는 값이 작아요 */
      if(d > 0 && atMin()) push(1, amt, 260); else if(d < 0 && atMax()) push(-1, amt, 260); else acc = 0 }, { capture: true, passive: false });
    /* 휴대폰 두 손가락: 가장 가늘 때 더 오므리거나, 가장 굵을 때 더 벌리면 */
    let pd = 0, pa = 1;
    const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    box.addEventListener('touchstart', e => { if(e.touches.length === 2){ pd = dist(e.touches); pa = 1 } else if(e.touches.length > 2) pd = 0 }, { passive: true });
    box.addEventListener('touchmove', e => { if(e.touches.length !== 2 || !pd) return; const d = dist(e.touches), r = d / pd; pd = d;
      if(!on() || this._tzBusy){ pa = 1; return }
      if(r < 1 && atMin()){ pa *= r; if(pa < 0.72){ pa = 1; this.tfStep(1) } } else if(r > 1 && atMax()){ pa *= r; if(pa > 1.38){ pa = 1; this.tfStep(-1) } } else if(r !== 1) pa = 1 }, { passive: true });
    box.addEventListener('touchend', e => { if(e.touches.length < 2) pd = 0 }, { passive: true });
  }
  /* dir 1: 더 큰 분봉, -1: 더 작은 분봉. 넘어갔으면 true */
  tfStep(dir){
    if(this._tzBusy || this.replay || !this.candles.length) return false;
    const M = LC.TFMS, cur = M[this.tf]; if(!cur) return false;
    let lad = LC.store.get('tfFav', ['1m','5m','15m','1h','4h','1d']).filter(k => M[k]); if(lad.length < 2) lad = LC.TF.map(x => x[0]);
    lad = [...new Set(lad)].sort((a, b) => M[a] - M[b]);
    const nx = dir > 0 ? lad.find(k => M[k] > cur) : [...lad].reverse().find(k => M[k] < cur);
    if(!nx){ this.zoomHint(dir > 0 ? '위 줄 분봉 중 가장 큰 단위예요' : '위 줄 분봉 중 가장 작은 단위예요'); return false }
    const t = this.chart.timeScale(), r = t.getVisibleLogicalRange(), n = this.candles.length; if(!r) return false;
    const mid = Math.max(0, Math.min(n - 1, Math.round((r.from + r.to) / 2)));
    /* 마지막 봉이 보이고 있었으면 바뀐 뒤에도 오른쪽 끝에 붙여요. 아니면 보던 가운데 시각을 가운데에 */
    this._zr = { edge: r.to >= n - 1.5, cT: this.candles[mid].time, sp: t.options().barSpacing * M[nx] / cur, w: t.width() };
    this._tzBusy = true; clearTimeout(this._tzT); this._tzT = setTimeout(() => { this._tzBusy = false }, 5000);
    const nm = k => (LC.TF.find(x => x[0] === k) || [k, k])[1];
    this.zoomHint(`${nm(this.tf)} → ${nm(nx)}`);
    this.setTf(nx); if(this.app && this.app.v === this && this.app.syncHeader) this.app.syncHeader();
    return true }
  /* 봉 굵기 끝: 풋프린트를 켜 두면 숫자가 들어가게 더 크게 */
  zmax(){ return this.inds.some(i => i.def.wide && !i.hidden) ? 160 : ZMAX }
  applyZmax(){ try{ const S = LC.chartStyle.get(); this.chart.timeScale().applyOptions({ maxBarSpacing: S.tfZoom !== false ? this.zmax() : 0 }) }catch(e){} }
  async applyZr(tok){ const z = this._zr; this._zr = null; if(!z) return; const t = this.chart.timeScale(), sp = Math.max(0.5, Math.min(this.zmax(), z.sp));
    const done = () => { clearTimeout(this._tzT); this._tzT = setTimeout(() => { this._tzBusy = false }, 280) };
    if(z.edge){ t.applyOptions({ barSpacing: sp }); this.scrollNow(); return done() }
    /* 보던 시각이 아직 안 불러온 옛날이면 조금 더 불러와요 */
    for(let i = 0; i < 4 && this.candles.length && this.candles[0].time > z.cT && !this.noMore; i++){ const n0 = this.candles.length; try{ await this.loadMore() }catch(e){} if(tok !== this.tok) return done(); if(this.candles.length === n0) break }
    const c = this.candles; let lo = 0, hi = c.length - 1; while(lo < hi){ const m = (lo + hi) >> 1; if(c[m].time < z.cT) lo = m + 1; else hi = m }
    const half = (t.width() || z.w) / sp / 2; t.setVisibleLogicalRange({ from: lo - half, to: lo + half }); done() }
  zoomHint(txt){ let h = this.box.querySelector('.cv-zh'); if(!h){ h = document.createElement('div'); h.className = 'cv-zh'; this.box.appendChild(h) }
    h.textContent = txt; h.classList.add('on'); clearTimeout(this._zhT); this._zhT = setTimeout(() => h.classList.remove('on'), 1100) }
  /* 처음 화면: 가격 눈금 자동, 지금 봉이 오른쪽에 보이게. full이면 봉 간격도 기본으로 */
  resetView(full){ try{ this.chart.priceScale('right').applyOptions({ autoScale:true }); this.chart.priceScale('left') && this.chart.priceScale('left').applyOptions({ autoScale:true }) }catch(e){}
    const ts = this.chart.timeScale(); if(full){ ts.applyOptions({ barSpacing: 6 }) } else { const bs = ts.options().barSpacing; if(!(bs >= 2.5 && bs <= 40)) ts.applyOptions({ barSpacing: 6 }) }
    ts.applyOptions({ rightOffset: 8 }); this.scrollNow(); this.zoomStack = [] }
  closeStreams(){ this.kws && this.kws.close(); this.kws = null; this.tws && this.tws.close(); this.tws = null; if(this._pend) this._pend.clear(); clearInterval(this.asyncTimer); clearTimeout(this.bkT); this.bkT = null; this.stopBackup() }
  /* 예비 실시간 시세: 바이낸스 봉 스트림이 8초 넘게 끊기면 바이비트 봉으로 잠시 이어 그려요 */
  startBackup(tok){
    const iv = {'1m':'1','3m':'3','5m':'5','15m':'15','30m':'30','1h':'60','2h':'120','4h':'240','6h':'360','12h':'720','1d':'D','1w':'W','1M':'M'}[this.tf];
    if(this.bkws || tok !== this.tok || !iv || this.market === 'hl') return;
    const topic = `kline.${iv}.${this.sym}`;
    this.bkws = LC.openWS(`wss://stream.bybit.com/v5/public/${this.market === 'spot' ? 'spot' : 'linear'}`, m => {
      if(tok !== this.tok || m.topic !== topic || !Array.isArray(m.data)) return;
      m.data.forEach(k => { const t = Math.floor(k.start/1000), l = this.candles[this.candles.length-1];
        this.onBar({time:t, open:+k.open, high:+k.high, low:+k.low, close:+k.close, volume:+k.volume, tbv: l && l.time === t ? l.tbv : null}) });
    }, ok => { this.bkOk = ok; if(this.kws) this.app.setConn(this, ok, ok ? 'bybit' : '') }, ws => ws.send(JSON.stringify({op:'subscribe', args:[topic]})), { stale:30000 });
    this.bkws.keepAlive({op:'ping'}, 20000);
  }
  stopBackup(){ if(this.bkws){ this.bkws.close(); this.bkws = null } this.bkOk = false }
  /* 과거 봉 더 받기: 왼쪽 끝에 닿기 전에 미리, 한 번에 두 묶음(선물 3,000봉 · 현물 2,000봉)을 같이 받아요.
     받는 동안 왼쪽 위에 표시가 뜨고, 실패하면 잠깐 뒤에 두 번까지 다시 해 봐요 */
  moreBadge(on, txt){ let el = this.box.querySelector('.more-b'); clearTimeout(this._mbT); if(!on){ if(el) el.remove(); return }
    this._mbT = setTimeout(() => { if(!this.loadingMore && !txt) return; if(!el){ el = document.createElement('div'); el.className = 'more-b'; this.box.appendChild(el) } el.textContent = txt || '과거 봉 불러오는 중…'; if(txt) this._mbT = setTimeout(() => this.moreBadge(false), 4000) }, txt ? 0 : 250) }
  edgeCheck(){ const r = this.chart.timeScale().getVisibleLogicalRange(); if(r && r.from < 150 && !this.replay) this.loadMore() }
  async loadMore(){
    if(this.loadingMore || this.noMore || !this.candles.length) return;
    this.loadingMore = true; const tok = this.tok; let fail = false; this.moreBadge(true);
    try{
      const end = this.candles[0].time*1000 - 1, ms = this.tf === '1M' ? 0 : (LC.TFMS[this.tf] || 0), lim = this.market === 'futures' ? 1500 : 1000;
      const one = e => LC.getJSON(`${this.rest}/klines?symbol=${this.sym}&interval=${this.tf}&limit=${lim}&endTime=${e}`, undefined, 1);
      let more;
      if(LC.secs && LC.secs.is(this.tf)) more = await LC.secs.klines(this.market, this.sym, this.tf, { end, v: this });
      else if(this.market === 'hl') more = await LC.hlm.klines(this.sym, this.tf, end);
      else { const [a, b] = await Promise.all([one(end), ms ? one(end - lim * ms).catch(() => []) : []]), by = new Map();
        /* 거래소가 쉬었던 구간이 있으면 두 묶음이 겹칠 수 있어서 시각으로 한 번 걸러요. 앞 묶음이 꽉 차지 않았으면 그 앞은 없는 거라 뒷 묶음은 버려요 */
        (a.length >= lim ? b : []).concat(a).forEach(k => by.set(k[0], k));
        more = [...by.values()].sort((x, y) => x[0] - y[0]).map(k => ({time:Math.floor(k[0]/1000), open:+k[1], high:+k[2], low:+k[3], close:+k[4], volume:+k[5], tbv:+k[9]})) }
      if(tok !== this.tok) return; const old = more.filter(b => b.time < this.candles[0].time); if(!old.length){ this.noMore = true; return }
      this.candles = old.concat(this.candles);
      this.shown = this.candles; this.renderAll(false, true); this._moreErr = 0;
    }catch(e){ fail = tok === this.tok } finally{ this.loadingMore = false; this.moreBadge(false);
      const cu = fail && LC.netCool(this.market === 'spot' ? 'api.binance.com' : 'fapi.binance.com'); if(cu){ this._moreErr = 0; this.moreBadge(true, `바이낸스가 ${LC.pad(new Date(cu).getHours())}:${LC.pad(new Date(cu).getMinutes())}까지 쉬는 중이라 과거 봉은 그 뒤에 받아요`) }
      else if(fail){ this._moreErr = (this._moreErr || 0) + 1; if(this._moreErr <= 2) setTimeout(() => { if(tok === this.tok) this.edgeCheck() }, 1500); else { this._moreErr = 0; this.moreBadge(true, '과거 봉을 받지 못했어요. 차트를 조금 움직이면 다시 해 봐요') } } }
  }
  /* 화면에 보이는 마지막 봉 (리플레이 중에는 막 열린 봉 말고 마지막으로 마감된 봉) */
  get tip(){ return this.replay ? this.candles[this.replay.idx] : this.shown[this.shown.length-1] }
  /* 지금 봉. 복기 중에는 옛 봉 묶음이 아니라 실시간으로 온 봉이에요 (위 줄의 지금 가격이 옛날 값이 되지 않게) */
  get last(){ return this._win ? this._live || undefined : this.candles[this.candles.length-1] }
  set(sym, market){ if(this._rv) LC.review.drop(this); this.sym = sym; if(market) this.market = market; this.load(); this.app.save() }
  setTf(tf){ if(this._rv) return LC.review.tf(this, tf); this.tf = tf; this.inds.forEach(i => this.applyIndStyle(i)); this.renderLegendInds(); this.load(); this.app.save() }

  /* 체결 한 건을 마지막 봉에 반영해요. 아직 그리기 전인 값이 있으면 그 위에 이어서 */
  onTrade(p, q, T, sellTaker){
    /* 지연: 거래소가 체결한 시각 → 내 화면에 온 시각 (시계 차이는 빼요). 튀는 값은 부드럽게 */
    const now = Date.now(); this._lastMsg = now; if(T > 0){ const d = now + (this._skew || 0) - T; if(d > -2000 && d < 6e4) this._lag = this._lag == null ? d : this._lag * 0.8 + d * 0.2 }
    if(!(p > 0) || this.replay) return; const pend = this._pend, c = this.candles; let cur = c[c.length-1]; if(!cur) return;
    if(pend && pend.size){ const k = Math.max(...pend.keys()); if(k >= cur.time) cur = pend.get(k) }
    const ms = LC.TFMS[this.tf], t0 = cur.time * 1000; if(!ms || T < t0) return;
    let b;
    /* 주·3일·달봉은 시작 시각이 단순 나눗셈으로 안 맞아서, 새 봉은 거래소 봉 스트림이 열어 줄 때까지 기다려요 */
    if(T >= LC.tfEnd(this.tf, cur.time)){ if(/^(1w|3d|1M)$/.test(this.tf)) return; b = { time: Math.floor(T / ms) * ms / 1000, open:p, high:p, low:p, close:p, volume:q, tbv: sellTaker ? 0 : q } }
    else b = { ...cur, close:p, high:Math.max(cur.high, p), low:Math.min(cur.low, p), volume:(cur.volume || 0) + q, tbv:(cur.tbv || 0) + (sellTaker ? 0 : q) };
    this.queueBar(b);
  }
  /* 들어온 봉은 모아 뒀다가 화면 한 프레임에 한 번만 그려요. 탭이 숨어 있거나 숨는 순간이면 프레임도 타이머도 제때 안 와서 시세가 올 때 바로 (가격 알림도 이걸로 돼요) */
  queueBar(b){
    (this._pend = this._pend || new Map()).set(b.time, b); const flush = () => { this._flAt = Date.now(); const arr = [...this._pend.values()].sort((x, y) => x.time - y.time); this._pend.clear(); arr.forEach(x => this.onBar(x)) };
    this.app.titleTick(this, b.close);
    /* 숨은 탭: 늦춰지는 타이머 대신, 시세가 들어온 때에 1초에 한 번 바로 반영해요. 그 사이 것은 아래 타이머나 다음 시세가 반영해요 */
    if(document.hidden){ if(Date.now() - (this._flAt || 0) >= 1000) return flush() }
    if(this._flushT) return; this._flushT = 1; LC.onFrame(() => { this._flushT = 0; flush() });
  }
  onBar(b){
    if(this._win){ this._live = b; return this.checkAlerts(b.close) }   /* 복기 중: 가격 알림만 봐요 */
    this.app.titleTick(this, b.close); const c = this.candles, last = c[c.length-1];
    if(last && last.time === b.time) c[c.length-1] = b; else if(!last || b.time > last.time) c.push(b);
    else { const i = c.length - 2; if(i >= 0 && c[i].time === b.time){ c[i] = b; if(!this.replay && this.type !== 'ha'){ try{ this.series.update(this.toMain(c.slice(Math.max(0, i-1), i+1)).pop(), true) }catch(e){} } } return }
    this.checkAlerts(b.close);
    if(this.replay) return;
    this.shown = c;
    this.series.update(this.mainLast(b)); this.future(); this.lastLabel(); if(this.drawings && this.drawings.kick) this.drawings.kick();
    this.updateInds(false);
    if(!this.hovering) this.setLegend(b);
  }
  /* defer: 분봉 · 종목을 바꿀 때, more: 옛 봉을 앞에 더 붙였을 때 (봉은 바로 붙이고, 차트를 끄는 중이면 지표는 손을 멈춘 뒤에. 지표 그림은 시각으로 자리를 잡아서 그동안 그대로 있어도 안 어긋나요) */
  renderAll(defer, more){
    /* 현재가 선은 새로 그리기 전에 꼭 떼요. 안 떼면 분봉을 바꿀 때마다 쌓여요 */
    if(this.lastPL){ try{ this.series.removePriceLine(this.lastPL) }catch(e){} this.lastPL = null }
    if(this._fut && this._fut.tf !== this.tf) this.futureClear();   /* 예전 분봉의 시각이 새 봉 사이에 끼지 않게 먼저 비워요 */
    this.series.setData(this.toMain(this.shown)); this.future(); this.lastLabel();
    /* 분봉 · 종목을 바꿀 때 지표 계산이 무거우면(한 화면 시간인 16ms 넘게) 캔들부터 보여 주고, 지표는 그 화면이 나간 바로 뒤에 채워요.
       예전 분봉의 지표 선이 새 캔들 위에 잘못 겹쳐 보이지 않게 먼저 비워 둬요. 가벼우면 지금처럼 한 번에 그려요 */
    const late = defer && (this.fullCost || 0) > 16 && this.inds.some(i => !i.def.async && !i.hidden && !i.tfOff);
    if(late){ const tok = this._indTok = Math.random();
      this.inds.forEach(i => { if(i.def.async) return; i.def.series.forEach((sd, k) => { i.data[sd.key] = []; if(i.series[k]) i.series[k].setData([]) }) });
      /* 이번 화면(캔들)이 그려진 다음 화면 차례에 바로 계산해요. 타이머로 미루면 다른 일 뒤로 밀려 늦게 나와요 (화면이 가려져 차례가 안 오면 그때만 타이머로) */
      LC.onFrame(() => LC.onFrame(() => { if(this._indTok !== tok || this.dead) return; this._indTok = null; this.updateInds(true);
        if(this.drawings && this.drawings.poke) this.drawings.poke(1); this.setLegend(this.hoverBar || this.tip) }, 500), 500) }
    else { this._indTok = null; more ? this.updateInds(true) : this.allInds() }
    if(this.drawings && this.drawings.poke) this.drawings.poke(1);
    this.setLegend(this.tip);
  }

  /* 지표 */
  /* 지표 모양 기본값: 선마다 색·굵기·모양·보이기, 기준선, 띠 채우기 */
  defStyle(def, color){
    return { plots: def.series.map((s, i) => ({ color: (i === 0 && color) || (def.colors||[])[i] || '#888888', width: s.type === 'hist' ? 1 : s.w || def.width || (def.overlay ? 1 : 1.5), dash: s.dash ? 2 : 0, visible:!s.hide })),
      opts: def.opts ? Object.fromEntries(def.opts.map(o => [o.k, o.v])) : null, tfs: [], ver: def.ver || 1,
      levels: (def.levels||[]).map(v => ({ v, color:'rgba(120,134,156,0.6)', dash:2, show:true })),
      fill: def.fill ? { show:true, color:def.fill.color, color2:def.fill.color2 } : null };
  }
  addInd(key, params, color, hidden, silent, style){
    const def = LC.IND.DEFS[key]; if(!def || (def.noPick && silent)) return;   /* 목록에서 뺀 지표는 저장된 차트에서도 빼요 */
    const ds = this.defStyle(def, color);
    if(style){ ds.plots.forEach((p, i) => style.plots && style.plots[i] && Object.assign(p, style.plots[i]));
      if(style.levels && style.levels.length === ds.levels.length) ds.levels = style.levels; if(style.fill && ds.fill) Object.assign(ds.fill, style.fill)
      if(style.opts && ds.opts) Object.keys(ds.opts).forEach(k => { if(k in style.opts) ds.opts[k] = style.opts[k] }); if(Array.isArray(style.tfs)) ds.tfs = style.tfs.slice()
      if(def.ver && (style.ver || 1) < def.ver && def.migrate) def.migrate(ds); ds.ver = def.ver || 1 }
    const ind = { id:Math.random().toString(36).slice(2,8), key, def, params:{...def.params, ...(params||{})}, hidden:!!hidden, series:[], data:{}, style:ds, lines:[] };
    if(def.fixParams && params) def.fixParams(ind.params, params);
    ind.color = ds.plots[0].color;
    const pane = def.overlay ? 0 : this.chart.panes().length;
    def.series.forEach((s, i) => {
      const base = { priceLineVisible:false, lastValueVisible:!def.overlay };
      /* 아주 큰 값(달러 미결제약정 등)은 눈금도 15.2B 꼴로 */
      const bigF = def.big ? { priceFormat: { type: 'custom', minMove: 1, formatter: x => LC.fmtBig(x), tickmarksFormatter: xs => xs.map(x => LC.fmtBig(x)) } } : null;
      let se;
      if(s.type === 'hist') se = this.chart.addSeries(L.HistogramSeries, {...base, priceScaleId: s.scale || 'right', priceFormat:{type: key==='VOL' ? 'volume' : 'price', precision:4, minMove:0.0001}, lastValueVisible:false}, pane);
      /* 아주 큰 값(달러 미결제약정 등)은 눈금도 15.2B 꼴로 */
      else if(s.type === 'area') se = this.chart.addSeries(L.AreaSeries, {...base, priceFormat:{type:'volume'}, ...bigF}, pane);
      else se = this.chart.addSeries(L.LineSeries, {...base, ...(s.scale ? { priceScaleId: s.scale } : {}), crosshairMarkerVisible:!def.overlay, ...(s.type === 'dots' ? {lineVisible:false, pointMarkersVisible:true, pointMarkersRadius:s.r || 1.6} : s.type === 'step' ? {lineType:1} : {}),
                 priceFormat: def.overlay ? {type:'price', precision:this.prec, minMove:1/10**this.prec} : {type:'price', precision:2, minMove:0.01}, ...bigF}, pane);
      if(s.scale) se.priceScale().applyOptions({ scaleMargins: s.margins || {top: s.scale === 'vol' ? 0.88 : 0.6, bottom:0} });
      ind.series.push(se);
    });
    if(def.fill){ ind.fillP = new LC.IndFill(this, ind); ind.series[0].attachPrimitive(ind.fillP) }
    /* 따로 그리는 층이 있는 지표(풋프린트 · 호가 히트맵 · TPO): 첫 선에 붙여요 (지표를 지우면 같이 떨어져요) */
    if(def.prim){ try{ ind.primP = def.prim(this, ind); ind.series[0].attachPrimitive(ind.primP) }catch(e){} }
    this.applyIndStyle(ind);
    this.inds.push(ind); this.layoutPanes(); if(def.wide) this.applyZmax();
    if(!silent){ this.computeInd(ind, true); if(def.async) this.fetchAsync(ind); this.renderLegendInds(); this.app.save() }
    return ind;
  }
  /* 지표를 한꺼번에: 묶음 · 되돌리기 · 저장한 차트. replace면 지금 것을 모두 빼고 */
  putInds(list, replace){ if(replace){ [...this.inds].forEach(i => i.series.forEach(s => this.chart.removeSeries(s))); this.inds = []; this._indHid = null }
    list.forEach(x => this.addInd(x.key, x.params, x.color, x.hidden, true, x.style));
    this.applyZmax(); this.layoutPanes(); this.inds.forEach(i => { this.computeInd(i, true); if(i.def.async) this.fetchAsync(i) }); this.renderLegendInds(); this.dockSync(); this.app.save() }
  /* 왼쪽 막대의 '지표 모두 숨기기': 켜 둔 지표만 기억했다가 그대로 다시 보여요 (저장은 안 해요) */
  setIndsHidden(on){
    if(on){ const L = this.inds.filter(i => !i.hidden); this._indHid = [...(this._indHid || []), ...L.map(i => i.id)]; L.forEach(i => { i.hidden = true; this.applyIndStyle(i) }) }
    else { (this._indHid || []).forEach(id => { const i = this.inds.find(x => x.id === id); if(i){ i.hidden = i._cdHid = false; this.applyIndStyle(i); i.def.async ? this.fetchAsync(i) : this.computeInd(i, true) } }); this._indHid = null }
    this.renderLegendInds(); this.dockSync() }
  /* 눈 단추: 지표 하나 보이기 · 숨기기. 이름 줄 · 상태 카드 · 지표 창이 같이 써요 (이름을 접어 둬서 줄이 없을 때도 돼요) */
  toggleInd(ind){ ind.hidden = !ind.hidden; if(!ind.hidden) ind._cdHid = false;
    if(this._indHid) this._indHid = ind.hidden ? [...this._indHid, ind.id] : this._indHid.filter(x => x !== ind.id);
    this.applyIndStyle(ind); if(ind.def.wide) this.applyZmax();
    if(ind.hidden) this.sigOnly(ind, true); else ind.def.async ? this.fetchAsync(ind) : this.computeInd(ind, true);
    this.renderLegendInds(); this.dockSync(); this.app.save() }
  /* 이름 줄 아래 눈 단추: 이 차트의 지표를 한꺼번에. 하나라도 보이면 모두 숨기고, 다시 누르면 숨기기 전에 켜 둔 것만 돌아와요.
     하나씩 눌러 모두 숨겨 둔 때는 돌아올 것이 따로 없어서 전부 보여요 */
  eyeAll(){ const A = this.app;
    if(this.inds.some(i => !i.hidden)) this.setIndsHidden(true);
    else if(this._indHid && this._indHid.length) this.setIndsHidden(false);
    else { this._indHid = this.inds.map(i => i.id); this.setIndsHidden(false); A.save() }
    A.hideInd = A.views.every(v => !!v._indHid); if(A.syncTools) A.syncTools() }
  applyIndStyle(ind){
    const st = ind.style; ind.color = st.plots[0].color; ind.tfOff = (st.tfs || []).includes(this.tf);
    ind.def.series.forEach((s, i) => { const p = st.plots[i], se = ind.series[i], vis = !ind.hidden && !ind.tfOff && p.visible;
      if(s.type === 'hist') se.applyOptions({ color:p.color, visible:vis });
      else if(s.type === 'area'){ const c = LC.color.parseColor(p.color); se.applyOptions({ lineColor:p.color, topColor:LC.color.mkColor(c.hex, .3), bottomColor:LC.color.mkColor(c.hex, .02), lineWidth:+p.width, lineStyle:+p.dash, visible:vis }) }
      else se.applyOptions({ color:p.color, lineWidth:+p.width, lineStyle:+p.dash, visible:vis }) });
    ind.lines.forEach(l => { try{ ind.series[0].removePriceLine(l) }catch(e){} });
    ind.lines = st.levels.filter(l => l.show).map(l => ind.series[0].createPriceLine({ price:+l.v, color:l.color, lineWidth:1, lineStyle:+l.dash, axisLabelVisible:false }));
    if(this.chart) this.chart.applyOptions({});
  }
  removeInd(ind){ ind.series.forEach(s => this.chart.removeSeries(s)); this.inds = this.inds.filter(i => i !== ind); if(ind.def.wide) this.applyZmax(); this.layoutPanes(); this.renderLegendInds(); this.app.save() }
  layoutPanes(){ try{ this.chart.panes().forEach((p, i) => p.setStretchFactor(i === 0 ? 4 : 1)) }catch(e){} }
  /* 켜 둔 지표를 모두 한 번 다시 계산하는 데 드는 시간(ms). 지표마다 잰 값(_ms)을 더해서, 지표를 켜고 끄거나 옛 봉을 더 붙이면 바로 맞춰져요 */
  get indCost(){ return this.inds.reduce((a, i) => a + (i._ms || 0), 0) }
  computeInd(ind, full){
    if(ind.def.async || !this.shown.length || ind.tfOff){ ind._ms = 0; return }
    if(ind.hidden){ ind._ms = 0; return this.sigOnly(ind, full) }
    const t0 = performance.now(), r = ind.def.calc(this.shown, ind.params, ind.style, this); ind._sg = null; ind._hasSig = !!(r && r._sig);
    if(ind.style.alert && ind.def.alert && !this.replay) this.indAlert(ind, r);
    Object.keys(r).forEach(k => { if(k[0] === '_') ind.data[k] = r[k] });
    ind.def.series.forEach((s, i) => { const arr = r[s.key] || []; ind.data[s.key] = arr;
      if(ind.hidden) return;
      if(full) ind.series[i].setData(arr); else if(arr.length) ind.series[i].update(arr[arr.length-1]) });
    const dt = performance.now() - t0; ind._ms = full ? Math.max(ind._ms || 0, dt * .5) : ((ind._ms == null ? dt : ind._ms) + dt) / 2;
  }
  /* 숨긴 지표: 신호(_sig)만 봉이 새로 생길 때 한 번씩 계산해 둬요 (신호가 없는 지표는 한 번 보고 다시 안 해요) */
  sigOnly(ind, full){
    const c = this.shown; if(!c.length) return; const lt = c[c.length - 1].time, key = this.sym + this.market + this.tf;
    if(!full && ind._sgT === lt && ind._sgK === key) return; ind._sgT = lt;
    const had = !!(ind._sg && ind._sg.length); ind._sg = null;
    if(ind._hasSig === false || ind.def.async || (this._indHid || []).includes(ind.id) || LC.chartStyle.get().sigKeep === false){ if(had && this.sigP && this.sigP.req) this.sigP.req(); return }
    let r = null; try{ r = ind.def.calc(c, ind.params, ind.style, this) }catch(e){}
    const g = r && r._sig; ind._hasSig = !!g;
    if(g){ const out = []; for(let i = Math.max(0, Math.min(c.length, g.length) - 2000); i < c.length && i < g.length; i++) if(g[i]) out.push({ t: c[i].time, d: g[i] > 0 ? 1 : -1, p: g[i] > 0 ? c[i].low : c[i].high });
      ind._sg = out.slice(-400); ind._sgK = key }
    if((had || (ind._sg && ind._sg.length)) && this.sigP && this.sigP.req) this.sigP.req() }
  /* 지표 알림: 처음 계산할 땐 기준만 잡고(자료를 더 받는 중이면 다 받을 때까지 미뤄요), 그 뒤 새로 마감된 봉에서 바뀌면 알려요.
     r._evo = 마감을 기다리지 않아도 정해지는 일(새 날 시가 진입, 날이 바뀌며 조건에 들어오거나 벗어난 주문, 봉 중간에 손절 · 익절에 닿은 것)이라 바로 알려요.
     그렇게 알린 것(id나 문장이 같은 것)은 봉이 마감될 때 다시 보내지 않아요 */
  indAlert(ind, r){
    const s = this.shown, n = s.length, lt = n > 1 ? s[n - 2].time : null, nt = n ? s[n - 1].time : null, o = r && r._evo && r._evo.t === nt ? r._evo : null, idOf = e => e.id || e.msg;
    let a = null; try{ a = ind.def.alert(r, ind.params, s) }catch(e){}
    if(!ind._alReady){ if(r && r._st && r._st.wait) return; ind._alReady = true; ind._alT = a ? a.t : null; ind._alO = { t: nt, base: new Set(o ? o.ev.map(idOf) : []), sent: new Set() }; ind._alP = null; return }
    if(!ind._alO || ind._alO.t !== nt){ ind._alP = ind._alO; ind._alO = { t: nt, base: new Set(), sent: new Set() } }
    const say = (up, msg) => { const tfN = (LC.TF.find(x => x[0] === this.tf) || [,''])[1];
      LC.notify(`${this.sym} · ${tfN}`, msg, { tag: ind.def.label + ' 알림', ...(up == null ? {} : { dir: up ? 'up' : 'down', dirText: up ? '▲ 상승' : '▼ 하락', tone: up ? 'up' : 'down' }), sym: this.sym, m: this.market }) };   /* 방향이 없는 소식(아침 점검)은 화살표 없이 */
    const all = (head, L, sep = ' / ') => say(L[L.length - 1].up, (head || '') + L.map(e => e.msg).join(sep));
    if(o){ const L = o.ev.filter(e => !ind._alO.base.has(idOf(e)) && !ind._alO.sent.has(idOf(e))); if(L.length){ L.forEach(e => ind._alO.sent.add(idOf(e))); all(o.head, L, o.sep) } }
    if(a && a.t === lt && a.t !== ind._alT){ ind._alT = a.t; const P = ind._alP && ind._alP.t === lt ? ind._alP.sent : null, L = P && P.size && a.ev ? a.ev.filter(e => !P.has(idOf(e))) : null;
      if(!L) say(a.up, a.msg); else if(L.length) all(a.head, L) }
  }
  /* 지표를 처음부터 모두 다시 계산해요 */
  allInds(){ this._rf = this._hq = null; const t0 = performance.now(); this.inds.forEach(i => this.computeInd(i, true)); const dt = performance.now() - t0;
    this.fullCost = this.fullCost == null ? dt : this.fullCost * 0.5 + dt * 0.5; this.lastIndCalc = Date.now(); this.renderLegendInds() }
  /* 무거운 지표를 하나씩 나눠서 계산해요 (한꺼번에 하면 그 시간만큼 화면이 통째로 멈춰요). 그 사이 차트를 끌기 시작하면 남은 것은 손을 멈춘 뒤에 이어서 해요 (10초까지만 미뤄요) */
  runInds(L, full, end){ const q = this._hq = [...L], t0 = Date.now(), step = () => { if(this._hq !== q) return;
      if(this.dead || this.replay || this._win || this._indTok || !q.length){ this._hq = null; if(end && !this.dead) end(); return }
      if(LC.moving(300) && Date.now() - t0 < 1e4){ setTimeout(step, 120); return } const i = q.shift(); if(this.inds.includes(i)) this.computeInd(i, full); setTimeout(step, 0) }; step() }
  /* full: 지표가 쓰는 다른 자료가 뒤늦게 왔거나 옛 봉을 더 붙여서 처음부터 다시 계산할 때. 아니면 새 시세가 왔을 때 */
  updateInds(full){
    if(full){ if(this.indCost < 4 || !LC.moving(350)) return this.allInds();
      /* 느린 휴대폰은 0.3초쯤 멈추는 일이라, 차트를 끄는 중이면 손을 멈춘 뒤에 한 번만 해요 (계속 끌면 10초에 한 번) */
      if(!this._rf){ const t = this._rf = {}; LC.still(1e4, () => this._rf !== t || this.dead, 350).then(() => { if(this._rf !== t || this.dead) return; if(this.replay || this._win) return this.allInds(); this._rf = null; this.runInds(this.inds, true, () => { this.lastIndCalc = Date.now(); this.renderLegendInds() }) }) } return }
    if(this._indTok || this._rf || this._hq) return;   /* 캔들부터 그리고 지표는 곧 채울 참이면 그때까지 기다려요 */
    /* 지표 계산이 가벼우면(4ms 미만) 0.1초마다, 무거우면 0.4초마다 다시 계산해요. 느린 휴대폰에서 한 번에 0.1~0.4초씩 걸리면 그만큼 더 띄워서(걸린 시간의 12배, 5초까지) 화면이 멈칫하는 때를 줄여요.
       새 봉이 열리면 방금 마감된 봉의 신호가 늦지 않게 0.4초만 지켜요. 차트를 만지는 동안에는 무거운 계산을 미뤘다가 손을 멈추면 해요 (연달아 넘길 때 그 사이에 끼어들지 않게 무거울수록 조금 더 기다리고, 계속 만지고 있으면 10초에 한 번은 해요) */
    const cost = this.indCost, n = this.shown.length, ago = Date.now() - (this.lastIndCalc || 0), gap = cost < 4 ? 100 : n !== this._ilN ? 400 : Math.min(5000, Math.max(400, cost * 12)), later = ms => { if(!this._ilT) this._ilT = setTimeout(() => { this._ilT = 0; if(!this.dead && !this.replay && !this._win) this.updateInds(false) }, ms) };
    if(ago < gap) return cost < 4 ? undefined : later(gap - ago + 10);
    if(cost >= 4 && LC.moving(Math.min(450, 160 + cost * 4))){ this._dfAt = this._dfAt || Date.now(); if(Date.now() - this._dfAt < 1e4) return later(120) } this._dfAt = 0;
    this.lastIndCalc = Date.now(); this._ilN = n; const hv = cost > 30 && !document.hidden ? this.inds.filter(i => i._ms > 8) : [];
    if(hv.length < 2) this.inds.forEach(i => this.computeInd(i, false)); else { this.inds.forEach(i => { if(!hv.includes(i)) this.computeInd(i, false) }); this.runInds(hv, false) }
  }
  async fetchAsync(ind){
    if(ind.def.futuresOnly && this.market !== 'futures'){ ind.series.forEach(s => s.setData([])); return }
    if(ind.hidden || ind.tfOff) return;
    /* 받는 사이 종목이나 분봉을 바꿨으면 버려요 (예전 분봉 값이 섞이면 봉 간격이 깨져요) */
    const tok = this.tok, key = this.sym + '|' + this.market + '|' + this.tf;
    try{ const r = await ind.def.fetch({sym:this.sym, tf:this.tf, p:ind.params, v:this, ind}); if(tok !== this.tok || key !== this.sym + '|' + this.market + '|' + this.tf || !this.inds.includes(ind)) return;
      ind.def.series.forEach((s, i) => { r[s.key] = this.snapToBars(r[s.key] || []); ind.data[s.key] = r[s.key]; if(!ind.hidden) ind.series[i].setData(r[s.key]) }); if(this.drawings && this.drawings.poke) this.drawings.poke(1) }catch(e){}
  }
  /* 바깥 데이터(미결제약정 등)의 시각을 차트 봉 시각에 맞춰요. 봉 사이에 시각이 끼면 차트에 빈 칸이 생겨 봉이 띄엄띄엄 그려져요 */
  snapToBars(arr){
    const c = this.candles; if(!c.length) return []; const out = new Map(); let j = 0;
    [...arr].sort((a, b) => a.time - b.time).forEach(d => { if(d.time < c[0].time) return; while(j + 1 < c.length && c[j+1].time <= d.time) j++; out.set(c[j].time, {...d, time:c[j].time}) });
    return [...out.values()];
  }
  /* 가격 소수점 자리를 본 차트와 위에 겹친 지표 모두에 맞춰요 (예전 종목 자리수가 남으면 눈금이 0으로만 보여요) */
  applyPrec(){
    const pf = { type:'price', precision:this.prec, minMove:1/10**this.prec };
    try{ this.series.applyOptions({ priceFormat:pf }) }catch(e){}
    this.inds.forEach(i => { if(i.def.overlay) i.def.series.forEach((s, k) => { if(s.type !== 'hist' && s.type !== 'area') try{ i.series[k].applyOptions({ priceFormat:pf }) }catch(e){} }) });
  }
  indPane(ind){ try{ return ind.series[0].getPane().paneIndex() }catch(e){ return ind.def.overlay ? 0 : 1 } }
  renderLegendInds(){
    const I = LC.LG_ICON, title = i => LC.esc(i.def.title ? i.def.title(i.params) : i.def.label);
    const row = i => `<div class="lgr ${i.hidden || i.tfOff ? 'off' : ''}${i.style.alert ? ' al' : ''}" data-id="${i.id}"${i.tfOff ? ' title="이 분봉에선 숨겨 둔 지표예요 (설정 → 보임)"' : i.hidden && i._sg && i._sg.length ? ' title="숨긴 지표예요. 신호 자리는 봉 아래·위 작은 삼각형으로 남겨 뒀어요"' : ''}><span class="nm">${title(i)}</span><button class="ey" data-a="eye" title="${i.hidden ? '보이기' : '숨기기'}" aria-label="${title(i)} ${i.hidden ? '보이기' : '숨기기'}" aria-pressed="${!i.hidden}">${i.hidden ? I.eyeOff : I.eye}</button><span class="vals num"></span>${i.def.chips && !i.hidden && !i.tfOff ? (i.def.chips(i, this) || []).map(c => `<button class="lg-chip${c.hot ? ' hot' : ''}" data-a="chip" data-c="${c.k}" title="${LC.esc(c.tip || '')}">${LC.esc(c.label)}</button>`).join('') : ''}
      <span class="act"><button data-a="help" title="보는 법: 색 뜻 · 신호 · 맞는 분봉">?</button><button data-a="set" title="설정">${I.gear}</button><button data-a="del" title="지우기">${I.trash}</button><button data-a="more" title="더 보기">${I.more}</button></span></div>`;
    const by = {}; this.inds.forEach(i => { const p = this.indPane(i); (by[p] = by[p] || []).push(i) });
    const main = by[0] || [], vis = this.inds.some(i => !i.hidden);
    this.q('.lg-i').innerHTML = (this.lgCol ? '' : main.map(row).join(''))
      + (main.length ? `<button class="lg-tg" title="${this.lgCol ? '지표 이름 펼치기' : '지표 이름 접기'}">${this.lgCol ? I.down + `<span class="num">${main.length}</span>` : I.up}</button>` : '')
      + (this.inds.length > (this.lgCol ? 0 : 1) ? `<button class="lg-all${vis ? '' : ' off'}" title="${vis ? '이 차트의 지표 모두 숨기기' : '지표 다시 보이기'}" aria-label="${vis ? '이 차트의 지표 모두 숨기기' : '지표 다시 보이기'}">${vis ? I.eye : I.eyeOff}</button>` : '');
    this.q('.lg-p').innerHTML = Object.keys(by).filter(k => +k > 0).map(k => `<div class="lgp" data-pane="${k}">${by[k].map(row).join('')}</div>`).join('');
    this.lgSig = null; this.placePaneLegends(); this.lgDup();
    this.setLegend(this.hoverBar || this.shown[this.shown.length-1]);
  }
  /* 상태 카드가 펴져 있는 지표는 이름 줄의 같은 단추를 숨겨요 (카드를 접으면 다시 나와요) */
  lgDup(){ const on = this._bdOpen || ''; this.box.querySelectorAll('.lg-i .lgr').forEach(r => r.classList.toggle('dup', on.includes('|' + r.dataset.id + '|'))) }
  placePaneLegends(){
    if(!this.box.isConnected){ clearInterval(this.lgTimer); return }
    let panes; try{ panes = this.chart.panes() }catch(e){ return }
    const tops = []; let y = 0; panes.forEach((p, i) => { tops[i] = y; y += p.getHeight() + 1 });
    const sig = tops.join(','); if(sig === this.lgSig) return; this.lgSig = sig;
    this.q('.lg-p').querySelectorAll('.lgp').forEach(d => { const t = tops[+d.dataset.pane]; d.hidden = t == null; if(t != null) d.style.top = (t + 4) + 'px' });
  }
  onLegendClick(e){
    const b = e.target.closest('button'); if(!b) return; const row = b.closest('.lgr'); if(!row) return; const ind = this.inds.find(i => i.id === row.dataset.id); if(!ind) return;
    if(b.dataset.a === 'chip'){ if(ind.def.chip) ind.def.chip(b.dataset.c, ind, this); return }
    const eye = () => this.toggleInd(ind);
    if(b.dataset.a === 'del') this.removeInd(ind);
    if(b.dataset.a === 'eye') eye();
    if(b.dataset.a === 'set') this.editInd(ind);
    if(b.dataset.a === 'help') LC.indGuide && LC.indGuide(ind.key, ind);
    if(b.dataset.a === 'more'){ const r = b.getBoundingClientRect();
      LC.ctxMenu(r.left, r.bottom + 4, [['설정…', () => this.editInd(ind)], [ind.hidden ? '보이기' : '숨기기', eye],
        ...(ind.def.alert ? [[ind.style.alert ? '🔔 알림 끄기' : '🔔 알림 켜기 (마감된 봉 기준)', () => { ind.style.alert = !ind.style.alert; ind._alReady = false; this.renderLegendInds(); this.app.save();
          LC.toast(ind.style.alert ? `${ind.def.label} 알림을 켰어요. 봉이 마감될 때 신호가 바뀌면 소리와 함께 알려요` : '알림을 껐어요', 'ok') }]] : []),
        ['같은 지표 하나 더', () => { const n = this.addInd(ind.key, ind.params, null, false, false, JSON.parse(JSON.stringify(ind.style))); if(n) this.renderLegendInds() }], '-',
        ['지우기', () => this.removeInd(ind)], ['지표 모두 지우기', () => { [...this.inds].forEach(i => i.series.forEach(s => this.chart.removeSeries(s))); this.inds = []; this.layoutPanes(); this.renderLegendInds(); this.app.save() }]]) }
  }
  /* 지표 설정 창: 입력값 / 모양 (바꾸면 바로 차트에 보여요) */
  editInd(ind){
    const P = ind.params, keys = Object.keys(P), st = ind.style, C = LC.color, D = ind.def, UI = D.ui || {};
    const old = { params:{...P}, style:JSON.parse(JSON.stringify(st)) };
    const field = k => (k === 'type' || /^t\d$/.test(k)) ? `<select class="inp" data-k="${k}">${['SMA','EMA','WMA','HMA','RMA'].map(t => `<option ${P[k]===t?'selected':''}>${t}</option>`).join('')}</select>`
      : k === 'reset' ? `<select class="inp" data-k="reset">${['없음','일간'].map(s => `<option ${P.reset===s?'selected':''}>${s}</option>`).join('')}</select>`
      : D.selects && D.selects[k] ? `<select class="inp" data-k="${k}">${D.selects[k].map(s => `<option ${P[k]===s?'selected':''}>${s}</option>`).join('')}</select>`
      : k === 'source' ? `<select class="inp" data-k="source">${['close','open','high','low','hl2','hlc3'].map(s => `<option ${P.source===s?'selected':''}>${s}</option>`).join('')}</select>`
      : UI.bool && UI.bool.includes(k) ? `<input type="checkbox" data-k="${k}" ${+P[k] ? 'checked' : ''}>`
      : UI.sel && UI.sel[k] ? `<select class="inp" data-k="${k}" data-num="1">${UI.sel[k].map(([val, name]) => `<option value="${val}" ${+P[k] === val ? 'selected' : ''}>${LC.esc(name)}</option>`).join('')}</select>`
      : UI.text && UI.text.includes(k) ? `<input class="inp" type="text" autocomplete="off" spellcheck="false" data-k="${k}" value="${LC.esc(P[k])}">`
      : UI.date && UI.date.includes(k) ? `<input class="inp" type="date" data-k="${k}" value="${LC.esc(P[k])}">`
      : `<input class="inp" type="number" step="any" min="0" data-k="${k}" value="${LC.esc(P[k])}">`;
    /* 입력 칸 한 줄. 지표가 ui(묶음·스위치·고르기)를 정해 두면 그 모양으로, 아니면 예전처럼 숫자 칸으로 */
    const plab = k => (D.labels && D.labels[k]) || LC.IND.PARAM_LABEL[k] || k;   /* 지표마다 따로 붙인 이름이 있으면 그걸로 */
    const prow = k => UI.bool && UI.bool.includes(k) ? `<label class="p-chk">${field(k)}<span>${LC.esc(plab(k))}</span></label>` : `<label>${LC.esc(plab(k))}${field(k)}</label>`;
    const pform = () => { if(!UI.groups) return keys.filter(k => !(UI.hide || []).includes(k)).map(prow).join(''); const used = new Set(); let h = UI.groups.map(([name, ks, note]) => { const on = ks.filter(k => k in P); on.forEach(k => used.add(k)); return on.length ? `<h6 class="p-grp">${LC.esc(name)}</h6>${note ? `<p class="muted p-note">${LC.esc(note)}</p>` : ''}${on.map(prow).join('')}` : '' }).join('');
      return h + keys.filter(k => !used.has(k) && !(UI.hide || []).includes(k)).map(prow).join('') };
    const dashSel = (attr, v) => `<select ${attr} title="선 모양">${LC.DASH.map(([k, n]) => `<option value="${k}" ${String(v) === k ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
    const plots = D.series.map((s, i) => { const p = st.plots[i];
      return `<div class="srow"><label><input type="checkbox" data-pv="${i}" ${p.visible ? 'checked' : ''}> ${LC.esc(s.name || (D.series.length > 1 ? '선 ' + (i+1) : D.label))}</label><span class="sctl">${s.trend ? '<span class="muted" style="font-size:11px">추세 색</span>' : C.colorField('p' + i, p.color)}
        ${s.type === 'hist' ? '' : `<select data-pw="${i}" title="굵기">${[1,1.5,2,3,4].map(w => `<option ${+p.width === w ? 'selected' : ''}>${w}</option>`).join('')}</select>${dashSel(`data-pd="${i}"`, p.dash)}`}</span></div>` }).join('');
    const levels = st.levels.map((l, i) => `<div class="srow"><label><input type="checkbox" data-lv="${i}" ${l.show ? 'checked' : ''}> 기준선 <input class="inp sm" type="number" step="any" data-lval="${i}" value="${LC.esc(l.v)}"></label><span class="sctl">${C.colorField('l' + i, l.color)}${dashSel(`data-ld="${i}"`, l.dash)}</span></div>`).join('');
    const fill = st.fill && !D.fill.hideUi ? `<div class="srow"><label><input type="checkbox" data-fill ${st.fill.show ? 'checked' : ''}> ${D.fill.name || (D.fill.kind === 'band' ? '띠 (상승 / 하락)' : '사이 채우기')}</label><span class="sctl">${C.colorField('f1', st.fill.color)}${D.fill.color2 ? C.colorField('f2', st.fill.color2) : ''}</span></div>` : '';
    const opts = (D.opts || []).map(o => { const v = st.opts[o.k];
      return `<div class="srow">${o.t === 'bool' ? `<label><input type="checkbox" data-ok="${o.k}" ${v ? 'checked' : ''}> ${LC.esc(o.label)}</label>`
        : `<label>${LC.esc(o.label)}</label><span class="sctl">${o.t === 'color' ? C.colorField('o_' + o.k, v) : `<input class="inp sm" type="number" step="any" data-ok="${o.k}" value="${LC.esc(v)}">`}</span>`}</div>` }).join('');
    const tfs = `<p class="muted" style="font-size:12px;margin:4px 0 8px">체크를 끈 분봉에선 이 지표를 숨겨요.</p>` + LC.TF.map(([k, n]) => `<div class="srow"><label><input type="checkbox" data-tf="${k}" ${(st.tfs || []).includes(k) ? '' : 'checked'}> ${n}</label></div>`).join('');
    const html = `<div class="sub-tabs st-tabs"><button data-t="0" class="on">입력값</button><button data-t="1">모양</button><button data-t="2">보임</button></div>
      <div class="st-pane" data-t="0"><div class="form">${ind.key === 'MAS' ? `<label>기준값${field('source')}</label><div class="mas-h"><span></span><span>종류</span><span>기간 (0이면 끔)</span></div>${[1,2,3,4,5,6,7,8].map(i => `<div class="mas-r"><i style="background:${LC.color.parseColor(st.plots[i-1].color).hex}"></i>${field('t'+i)}${field('p'+i)}</div>`).join('')}` : keys.length ? pform() : '<p class="muted">바꿀 입력값이 없는 지표예요. 모양 탭에서 색과 선을 바꿀 수 있어요.</p>'}</div></div>
      <div class="st-pane" data-t="1" hidden>${plots}${levels ? '<h6>기준선</h6>' + levels : ''}${fill ? '<h6>채우기</h6>' + fill : ''}${opts ? '<h6>옵션</h6>' + opts : ''}</div>
      <div class="st-pane" data-t="2" hidden>${tfs}</div>
      <div class="row-end"><button class="btn ghost" id="indDef">기본값으로</button><span class="sp"></span><button class="btn" id="indCancel">취소</button><button class="btn pri" id="indOk">확인</button></div>`;
    let done = false;
    const close = LC.modal(D.label + ' 설정', html, (mb, close) => { mb.parentNode.classList.add('sdlg');
      mb.querySelector('.st-tabs').onclick = e => { const b = e.target.closest('button'); if(!b) return;
        mb.querySelectorAll('.st-tabs button').forEach(x => x.classList.toggle('on', x === b)); mb.querySelectorAll('.st-pane').forEach(p => p.hidden = p.dataset.t !== b.dataset.t) };
      const read = e => { if(e && e.type === 'input' && e.target.type === 'text') return;   /* 글 칸은 다 적고 칸을 벗어날 때 한 번에 (한 글자마다 다시 계산하지 않게) */
        /* 숫자 칸의 최솟값: 기본값이 1보다 작은 값(0.02, 0.5 같은 배수)이나 0을 허용한 지표는 0부터, 나머지(기간 등)는 1부터.
           예전에는 전부 1부터라서 0.5나 0.02를 넣어 둔 칸이 설정 창을 건드리는 순간 1로 바뀌었어요 */
        mb.querySelectorAll('[data-k]').forEach(el => { const k = el.dataset.k, lo = /^(ma|p\d|fib)$/.test(k) || D.minAll === 0 || (typeof D.params[k] === 'number' && D.params[k] < 1) ? 0 : 1;
          P[k] = el.type === 'checkbox' ? (el.checked ? 1 : 0) : el.dataset.num ? +el.value : el.type === 'number' ? (el.value === '' ? old.params[k] : Math.max(lo, +el.value)) : el.type === 'date' ? el.value || P[k] : el.value });
        D.series.forEach((s, i) => { const p = st.plots[i]; p.visible = mb.querySelector(`[data-pv="${i}"]`).checked; const ck = mb.querySelector(`[data-ck="p${i}"]`); if(ck) p.color = C.readColor(ck);
          const w = mb.querySelector(`[data-pw="${i}"]`); if(w){ p.width = +w.value; p.dash = +mb.querySelector(`[data-pd="${i}"]`).value } });
        st.levels.forEach((l, i) => { l.show = mb.querySelector(`[data-lv="${i}"]`).checked; const v = mb.querySelector(`[data-lval="${i}"]`).value; if(v !== '') l.v = +v;
          l.color = C.readColor(mb.querySelector(`[data-ck="l${i}"]`)); l.dash = +mb.querySelector(`[data-ld="${i}"]`).value });
        (D.opts || []).forEach(o => { if(o.t === 'color') st.opts[o.k] = C.readColor(mb.querySelector(`[data-ck="o_${o.k}"]`));
          else { const el = mb.querySelector(`[data-ok="${o.k}"]`); st.opts[o.k] = o.t === 'bool' ? el.checked : (el.value === '' ? o.v : +el.value) } });
        st.tfs = [...mb.querySelectorAll('[data-tf]')].filter(x => !x.checked).map(x => x.dataset.tf);
        if(st.fill && mb.querySelector('[data-fill]')){ st.fill.show = mb.querySelector('[data-fill]').checked; st.fill.color = C.readColor(mb.querySelector('[data-ck="f1"]')); const f2 = mb.querySelector('[data-ck="f2"]'); if(f2) st.fill.color2 = C.readColor(f2) }
        this.applyIndStyle(ind); ind.def.async ? this.fetchAsync(ind) : this.computeInd(ind, true); this.renderLegendInds() };
      mb.addEventListener('input', read); mb.addEventListener('change', read);
      mb.querySelector('#indDef').onclick = () => { Object.assign(P, D.params); Object.assign(st, this.defStyle(D)); this.applyIndStyle(ind); this.computeInd(ind, true); this.renderLegendInds(); done = true; close(); this.editInd(ind) };
      mb.querySelector('#indCancel').onclick = () => close();
      mb.querySelector('#indOk').onclick = () => { if(UI.text) read(); done = true; this.app.save(); close() };
    }, false, () => { if(done) return; Object.keys(P).forEach(k => delete P[k]); Object.assign(P, old.params); Object.assign(st, old.style);
      this.applyIndStyle(ind); ind.def.async ? this.fetchAsync(ind) : this.computeInd(ind, true); this.renderLegendInds() });
  }

  /* 범례 */
  /* 범례 제목: 전체 (BTCUSDT.P · 4시간 · BINANCE) / 짧게 (BTC · 4시간) / 종목만 (BTCUSDT.P) — 차트 설정 → 상태줄 */
  setTitle(){ const el = this.q('.lg-t'); if(!el) return; if(LC.fav) LC.fav.view(this); const f = (LC.chartStyle && LC.chartStyle.get().titleFmt) || 'full', tfn = (LC.TF.find(x=>x[0]===this.tf)||[,''])[1];
    const hl = this.market === 'hl', base = hl ? (this.sym.split(':')[1] || this.sym) : this.sym.replace(/USDT$/, ''), full = hl ? `${this.sym.split(':')[1] || this.sym} · ${tfn} · HYPERLIQUID ${(this.sym.split(':')[0] || '').toUpperCase()}` : `${this.sym}${this.market==='futures'?'.P':''} · ${tfn} · BINANCE`;
    el.textContent = f === 'short' ? `${base} · ${tfn}` : f === 'sym' ? (hl ? base : `${this.sym}${this.market==='futures'?'.P':''}`) : full }
  /* 가격 눈금 옆 + 단추: 십자선 높이에 붙어 다니고, 누르면 그 가격에 알림 선을 만들어요 (차트 설정 → 알림에서 끄기) */
  plusMove(p){ let b = this._plus; const S = LC.chartStyle ? LC.chartStyle.get() : {};
    const hide = () => { if(b && !b.matches(':hover')) b.hidden = true };   /* 단추 위로 올라가면 차트는 마우스가 나갔다고 알려도 단추는 남겨 둬요 */
    if(S.alertPlus === false || this.replay || !p || !p.point || this.app.tool !== 'cross' || (this.peek && this.peek.on)) return hide();
    let pi = 0; try{ pi = p.paneIndex != null ? p.paneIndex : 0 }catch(e){} if(pi !== 0) return hide();
    const w = this.chart.timeScale().width(), h = this.chart.panes()[0].getHeight(), y = p.point.y; if(y < 8 || y > h - 8) return hide();
    const price = this.series.coordinateToPrice(y); if(price == null || !(price > 0)) return hide();
    if(!b){ b = this._plus = document.createElement('button'); b.className = 'cv-plus'; b.type = 'button'; b.textContent = '+'; b.setAttribute('aria-label', '이 가격에 알림 만들기'); this.box.appendChild(b);
      b.addEventListener('mousedown', e => e.stopPropagation(), true); b.addEventListener('pointerdown', e => e.stopPropagation(), true); b.onmouseleave = () => { b.hidden = true };
      b.onclick = e => { e.stopPropagation(); const pr = +b.dataset.p, last = this.shown[this.shown.length - 1]; if(!(pr > 0) || !last) return;
        this.drawings.add({ type:'alert', pts:[{ t: last.time, p: pr }] }); LC.toast(`${LC.fmtN(pr, this.prec)}에 가격 알림을 걸었어요`, 'ok', 2500); b.hidden = true } }
    b.dataset.p = price; b.title = `${LC.fmtN(price, this.prec)}에 가격 알림 만들기`; b.style.left = (w - 20) + 'px'; b.style.top = (y - 9) + 'px'; b.hidden = false }
  /* 지표가 그린 작은 글자(ⓘ, 결과 R, ×)에 마우스를 올리면 설명 풍선 */
  shapeTip(p){ let el = this._stip; const hide = () => { if(el) el.hidden = true };
    let pi = 0; try{ pi = p && p.paneIndex != null ? p.paneIndex : 0 }catch(e){}
    if(!p || !p.point || this.replay || pi !== 0) return hide();
    const ts = this.chart.timeScale(), x0 = p.point.x, y0 = p.point.y; let best = null, bd = 1e9;
    for(const ind of this.inds){ if(ind.hidden || ind.tfOff) continue; const S = ind.data && ind.data._sh; if(!S) continue;
      for(const t of (S.texts || []).concat(S.marks || [])){ if(!t.tip) continue; const x = ts.timeToCoordinate(t.time); if(x == null || Math.abs(x - x0) > 12) continue; const yp = this.series.priceToCoordinate(t.price); if(yp == null) continue;
        const y = t.d != null ? yp + (t.d > 0 ? 16 : -16) : t.mid ? yp : yp + (t.up ? -13 - (t.off || 0) : 13 + (t.off || 0)), d = Math.abs(x - x0) + Math.abs(y - y0); if(Math.abs(y - y0) < 14 && d < bd){ bd = d; best = t } } }
    if(!best) return hide();
    if(!el){ el = this._stip = document.createElement('div'); el.className = 'cv-stip'; this.box.appendChild(el) }
    if(el.textContent !== best.tip) el.textContent = best.tip; el.hidden = false;
    const W = this.box.clientWidth, H = this.box.clientHeight, w = el.offsetWidth, h = el.offsetHeight;
    el.style.left = Math.max(4, x0 + 16 + w > W ? x0 - 16 - w : x0 + 16) + 'px'; el.style.top = Math.max(4, Math.min(H - h - 4, y0 + 14)) + 'px' }
  onCross(p){
    this.plusMove(p); this.shapeTip(p);
    const b = p && p.time ? this.shown.find(x => x.time === p.time) : null;
    this.hovering = !!b;   /* 마지막 봉 오른쪽 빈 곳에는 시각만 있고 봉이 없어요. 그때 범례는 지금 봉 */
    /* 휴대폰: 평소 범례는 종가만, 꾹 눌러 십자선을 띄우면 그 봉의 시가 · 고가 · 저가 · 종가를 다 보여요 */
    if(this._xhC !== this.hovering){ this._xhC = this.hovering; this.box.classList.toggle('xh', this.hovering) }
    this.hoverBar = b; this.setLegend(b || this.shown[this.shown.length-1]);
  }
  setLegend(b){
    if(!b) return; const pr = this.prec, cls = b.close >= b.open ? 'up' : 'down', d = b.close - b.open;
    this.q('.lg-o').innerHTML = ['시','고','저','종'].map((k, i) => `<i>${k}</i><span class="num ${cls}">${LC.fmtN([b.open,b.high,b.low,b.close][i], pr)}</span>`).join(' ')   /* 줄이 넘치면 '종'과 값 사이가 아니라 칸 사이에서 넘어가요 */
      + `<span class="num lg-chg ${cls}">${d>=0?'+':''}${LC.fmtN(d, pr)} (${LC.fmtPct(b.open ? d/b.open*100 : 0)})</span>`
      + `<span class="lg-v"><i>거래량</i><span class="num">${LC.fmtBig(b.volume || 0)}</span></span>`;
    this.box.querySelectorAll('.lgr').forEach(row => { const ind = this.inds.find(i => i.id === row.dataset.id); if(!ind) return;
      const vals = ind.def.series.map((s, si) => { const p = ind.style.plots[si]; if((p && !p.visible) || !(ind.data[s.key] || []).length || ind.key === 'EW') return ''; const arr = ind.data[s.key] || []; let v = null;
        for(let i = arr.length-1; i >= 0 && i >= arr.length-1500; i--) if(arr[i].time <= b.time){ if(arr[i].time === b.time || ind.def.async) v = arr[i].off ? undefined : arr[i].value; break }
        const t = v == null ? '-' : ['VOL','OBV','OI','CVD'].includes(ind.key) || ind.def.big ? LC.fmtBig(v) : ind.def.overlay ? LC.fmtN(v, pr) : LC.fmtN(v, 2);
        return `<span style="color:${LC.color.parseColor(p ? p.color : ind.color || '#cccccc').hex}">${t}</span>` });
      row.querySelector('.vals').innerHTML = ind.hidden ? '' : vals.join('') });
  }

  /* 클릭: 리플레이 시작점 고르기 */
  onClick(p){
    if(this.replayPick && p.time){ const i = this.candles.findIndex(b => b.time === p.time); if(i < 0) return;   /* 마지막 봉 오른쪽 빈 곳 */
      this.replayPick = false; this.app.hint(''); if(i > 5) this.replayStart(i) }
  }
  /* 알림 */
  /* 추세선·수평선 알림: 지금 시각에서 선이 지나는 가격을 구해, 가격이 그 선을 넘으면 한 번 알려요 */
  linePrice(it, t){
    const [a, b] = it.pts; if(['hline','hray'].includes(it.type)) return a.p; if(!b || b.t === a.t) return null;
    const at = k => k.p + (b.p - a.p) * (t - a.t) / (b.t - a.t);
    if(it.type === 'channel'){ const c = it.pts[2]; return c ? [at(a), at(a) + (c.p - (a.p + (b.p - a.p) * (c.t - a.t) / (b.t - a.t)))] : at(a) }
    return at(a);
  }
  checkAlerts(price){
    const prev = this.prevPrice; this.prevPrice = price; if(prev == null) return;
    let changed = false; const now = Math.floor(Date.now() / 1000);
    this.drawings.items.forEach(it => { if(!it.alarm || it.alarmFired || it.hidden) return; let lv = this.linePrice(it, now); if(lv == null) return;
      (Array.isArray(lv) ? lv : [lv]).some(l => { if(!((prev < l && price >= l) || (prev > l && price <= l))) return false;
        it.alarmFired = true; changed = true; const up = price >= l, nm = { trend:'추세선', ray:'반직선', ext:'연장선', hline:'수평선', hray:'수평 반직선', channel:'평행 채널' }[it.type] || '선';
        LC.notify(`${this.sym} ${nm} 알림`, `${nm} ${up ? '위로 돌파' : '아래로 이탈'} · 선 ${LC.fmtN(l, this.prec)} · 지금 ${LC.fmtN(price, this.prec)}`, { tag:'추세선 알림', dir: up ? 'up' : 'down', dirText: up ? '▲ 돌파' : '▼ 이탈', tone: up ? 'up' : 'down', sym: this.sym, m: this.market }); return true }) });
    this.drawings.items.forEach(it => { if(it.type !== 'alert' || it.fired) return; const lv = it.pts[0].p;
      if((prev < lv && price >= lv) || (prev > lv && price <= lv)){ it.fired = true; changed = true;
        LC.notify(`${this.sym} 가격 알림`, `${LC.fmtN(lv, this.prec)} ${price >= lv ? '위로 돌파' : '아래로 이탈'} · 지금 ${LC.fmtN(price, this.prec)}`, { sym: this.sym, m: this.market }) } });
    if(changed) this.drawings.save();
  }

  /* 리플레이 */
  replayBegin(){ this.replayPick = true; this.app.hint('차트에서 리플레이를 시작할 봉을 누르세요 (Esc 취소)') }
  /* w.at(초)까지 마감된 봉만 보이게 시작해요 */
  winBegin(w){ const c = this.candles, s = LC.TFMS[this.tf] / 1000; let i = c.length - 1; while(i > 0 && c[i].time + s > w.at) i--; this.replay = { idx:i, speed:+this.q('.cv-replay select').value, timer:null }; this.shown = this.cut(i) }
  /* 리플레이에 보일 봉: 정한 봉까지는 마감된 봉이고, 그 뒤에 "지금 막 열린 봉"을 하나 붙여요. 지표는 마지막 봉을 아직 진행 중이라고 보니까, 붙이지 않으면 신호가 한 봉 늦게 떠요 */
  cut(i){ const c = this.candles, b = c[i + 1], a = c.slice(0, i + 1); if(b) a.push({ time:b.time, open:b.open, high:b.open, low:b.open, close:b.open, volume:0, tbv:0 }); return a }
  replayStart(i){
    this.replay = { idx:i, speed:+this.q('.cv-replay select').value, timer:null };
    this.q('.cv-replay').hidden = false; this.shown = this.cut(i); this.renderAll(); this.replayLabel();
  }
  replayStep(){
    const r = this.replay; if(!r) return; if(r.idx >= this.candles.length-1){ if(this._win) return LC.review.more(this); this.replayExit(); return }
    r.idx++; const b = this.candles[r.idx], s = this.shown = this.cut(r.idx), n = s.length - r.idx;   /* n = 새로 열린 봉이 있으면 2 (방금 마감된 봉도 고쳐요) */
    if(this.type === 'ha') this.series.setData(this.toMain(s)); else this.toMain(s.slice(-n - 1)).slice(-n).forEach(x => this.series.update(x)); this.future(); this.inds.forEach(i => this.computeInd(i, false)); this.setLegend(b); this.replayLabel(); if(this.drawings && this.drawings.poke) this.drawings.poke(1);
  }
  /* 정한 봉까지 보이게 (한 봉 뒤로 · 결과 보기). 처음 30봉보다 앞으로는 가지 않아요 */
  replayTo(i){ const r = this.replay; if(!r) return; i = Math.max(Math.min(30, this.candles.length - 1), Math.min(this.candles.length - 1, i)); if(i === r.idx) return; r.idx = i; this.shown = this.cut(i); this.renderAll(); this.replayLabel() }
  replayBack(){ const r = this.replay; if(!r) return; if(r.timer) this.replayToggle(); this.replayTo(r.idx - 1) }
  replayToggle(){ const r = this.replay; if(!r) return;
    if(r.timer){ clearInterval(r.timer); r.timer = null } else r.timer = setInterval(() => this.replayStep(), r.speed);
    const b = this.q('[data-r=play]'); b.innerHTML = r.timer ? RI('M8 5v14M16 5v14') : RI_PLAY; b.setAttribute('aria-label', r.timer ? '멈춤' : '재생') }
  replayLabel(){ if(this._win) return LC.review.label(this); const b = this.tip; const d = new Date(b.time*1000);
    this.q('.rp-time').textContent = `${d.getMonth()+1}/${d.getDate()} ${LC.pad(d.getHours())}:${LC.pad(d.getMinutes())} · 남은 봉 ${this.candles.length-1-this.replay.idx}` }
  replayExit(silent){
    if(this.replayPick && this.app) this.app.hint(''); this.replayPick = false;
    if(!silent && this._rv) return LC.review.exit(this);   /* 복기를 끝내면 보던 차트로 */
    if(!this.replay) return; clearInterval(this.replay.timer); this.replay = null; if(!this._rv) this.q('.cv-replay').hidden = true; const b = this.q('[data-r=play]'); b.innerHTML = RI_PLAY; b.setAttribute('aria-label', '재생');
    if(!silent){ this.shown = this.candles; this.renderAll(); this.scrollNow() }
  }

  /* 지표 상태판: 넓은 화면에서는 차트 위 왼쪽, 지표 이름 줄 바로 아래에 카드로 이어 쌓아요 (휴대폰 세로 화면은 아래 탭 위 카드, mpage).
     카드 이름 줄을 누르면 한 줄(이름 + 지금 할 일)로 접히고, 다시 누르면 그 아래로 내용이 이어서 펼쳐져요. 접은 지표는 기억해요(cbdFold).
     값이 1초마다 바뀌어도 누른 단추가 사라지지 않게 카드는 그대로 두고 바뀐 글자만 고쳐요. 누름은 pointerup으로 받아요 (누르는 사이 다시 그려져도 놓치지 않게) */
  dockSync(){ const M = LC.mpage, L = (M && M.on) || !LC.bdData ? [] : LC.bdData(this); let d = this._bd; if(!L.length && !d) return;
    if(!d){ d = this._bd = document.createElement('div'); d.className = 'cbd'; d.hidden = true; (this.q('.lg') || this.box).appendChild(d); this._bdC = new Map(); let p0 = null;
      const act = b => { const c = b.closest('.mbd-c'), w = c && LC.bdData(this).find(x => x.act && x.id === c.dataset.id); if(w){ w.act(b.dataset.bd === 'fold' ? 'fold' : b.dataset.c); return this.dockSync() }
        const ind = c && this.inds.find(i => String(i.id) === c.dataset.id); if(!ind) return;
        if(b.dataset.bd === 'eye' || ind.hidden){ this.toggleInd(ind); ind._cdHid = ind.hidden; return this.dockSync() }
        if(b.dataset.bd === 'fold'){ const f = LC.store.get('cbdFold', []), k = ind.key; LC.store.set('cbdFold', f.includes(k) ? f.filter(x => x !== k) : [...f, k]) }
        else if(b.dataset.bd === 'chip' && ind.def.chip) ind.def.chip(b.dataset.c, ind, this);
        this.dockSync(); setTimeout(() => this.dockSync(), 300) };
      d.addEventListener('pointerdown', e => { p0 = e.button === 0 && e.target.closest('[data-bd]') ? [e.clientX, e.clientY] : null });
      d.addEventListener('pointerup', e => { const b = p0 && Math.hypot(e.clientX - p0[0], e.clientY - p0[1]) < 10 && e.target.closest('[data-bd]'); p0 = null; if(b) act(b) });
      d.addEventListener('click', e => { const b = e.detail === 0 && e.target.closest('[data-bd]'); if(b) act(b) });   /* 키보드 Enter·Space */
      d.addEventListener('wheel', e => { if(d.scrollHeight <= d.clientHeight + 1) return; e.stopPropagation() }, { passive: true }) }
    const fold = LC.store.get('cbdFold', []), C = this._bdC, seen = new Set();
    const open = L.filter(b => !LC.bdFold(b, fold) && b.chips.length).map(b => '|' + b.id + '|').join(''); if(open !== this._bdOpen){ this._bdOpen = open; this.lgDup() }
    L.forEach((b, n) => { let c = C.get(b.id); const f = LC.bdFold(b, fold), s = b.rows[0];
      if(!c){ c = document.createElement('div'); c.className = 'mbd-c'; c.dataset.id = b.id; C.set(b.id, c);
        c.innerHTML = '<button type="button" class="mbd-t" data-bd="fold"><i class="cv"></i><b></b><em></em></button><div class="mbd-g"></div><div class="mbd-x"></div>' + (b.act ? '' : '<button type="button" class="mbd-e" data-bd="eye"></button>') }
      if(d.children[n] !== c) d.insertBefore(c, d.children[n] || null); seen.add(b.id);
      const sig = JSON.stringify([b.title, f ? (s || []) : b.rows, f ? 0 : b.chips.map(x => [x.k, x.label, !!x.hot]), f, !!b.hid]); if(c._sig === sig) return; c._sig = sig;
      const [t, g, x, e] = c.children; c.classList.toggle('fold', f); c.classList.toggle('hid', !!b.hid); t.setAttribute('aria-expanded', String(!f)); t.title = b.hid ? '숨긴 지표예요. 누르면 다시 보여요' : f ? '눌러서 펴기' : '눌러서 접기';
      if(e){ e.innerHTML = b.hid ? LC.LG_ICON.eyeOff : LC.LG_ICON.eye; e.title = b.hid ? '보이기' : '숨기기'; e.setAttribute('aria-label', b.title + ' ' + e.title) }
      t.children[1].textContent = b.title; t.children[2].textContent = b.hid ? '숨김' : f && s ? s[1] : ''; t.children[2].style.color = f && s && s[2] ? s[2] : '';
      g.innerHTML = f ? '' : b.rows.map(r => `<span>${LC.esc(r[0])}</span><b${r[2] ? ` style="color:${r[2]}"` : ''}${r[3] ? ` title="${LC.esc(r[3])}"` : ''}>${LC.esc(r[1])}</b>`).join('');
      const xs = f ? '' : b.chips.map(c2 => `<button type="button" class="mbd-chip${c2.hot ? ' hot' : ''}" data-bd="chip" data-c="${LC.esc(c2.k)}"${c2.tip ? ` title="${LC.esc(c2.tip)}"` : ''}>${LC.esc(c2.label)}</button>`).join('');
      if(x._s !== xs){ x._s = xs; x.innerHTML = xs } x.hidden = !xs });
    C.forEach((c, id) => { if(!seen.has(id)){ c.remove(); C.delete(id) } });
    d.hidden = !L.length; d.classList.toggle('wide', L.some(b => b.wide)); if(L.length){ const top = d.getBoundingClientRect().top - this.box.getBoundingClientRect().top; d.style.maxHeight = Math.max(72, this.box.clientHeight - top - 40) + 'px' } }
  tick(){ /* 1초마다 */
    this.showLat(); this.dockSync(); if(LC.waveChk) LC.waveChk.live(this);
    const ms = LC.TFMS[this.tf], now = Date.now(); const b = this.last;
    const left = b && /^(1w|3d|1M)$/.test(this.tf) ? LC.tfEnd(this.tf, b.time) - now : ms - (now % ms);
    const el = this.q('.cv-cd'); el.textContent = this.replay ? '' : cdFmt(left); this.placeCd();
  }
  /* 데이터 상태 표시: 초록 = 실시간 (지연 초), 노랑 = 예비 거래소, 회색 = 체결이 뜸함, 빨강 = 끊김 */
  showLat(){
    const el = this.q('.cv-lat'); if(!el) return; if(this.replay || this.market === 'hl' || !this.loadedSym){ el.hidden = true; return }
    if(this._skewMkt !== this.market){ this._skewMkt = this.market; LC.clockSkew(this.market).then(v => { this._skew = v }) }
    const c = this._conn || { ok:true }, age = this._lastMsg ? Date.now() - this._lastMsg : null, lag = this._lag;
    let cls, txt;
    if(!c.ok){ cls = 'bad'; txt = '끊김 · 다시 연결 중' }
    else if(c.via === 'bybit'){ cls = 'warn'; txt = '예비(바이비트) 시세' }
    else if(age == null || age > 15000){ cls = 'idle'; txt = age == null ? '체결 기다리는 중' : `최근 체결 ${Math.round(age/1000)}초 전` }
    else { cls = lag != null && lag > 1500 ? 'warn' : 'ok'; txt = `실시간 · 지연 ${lag == null ? '-' : lag < 1000 ? (Math.max(0, lag)/1000).toFixed(2) : (lag/1000).toFixed(1)}초` }
    el.hidden = false; el.className = 'cv-lat ' + cls; el.querySelector('span').textContent = txt;
    el.title = '거래소가 체결한 순간부터 이 화면에 뜨기까지 걸린 시간이에요. 1.5초가 넘으면 노란색, 연결이 끊기면 빨간색으로 바뀌어요.';
  }
  /* 남은 시간 이름표: 오른쪽 가격 눈금의 현재가 이름표 바로 아래, 같은 색으로 붙여요 */
  placeCd(){
    const el = this.q('.cv-cd'), b = this.shown[this.shown.length-1]; if(!el || !b || this.replay){ if(el) el.hidden = true; return }
    let y = null, w = 0, H = 0; try{ y = this.series.priceToCoordinate(b.close); w = this.chart.priceScale('right').width(); H = this.chart.panes()[0].getHeight() }catch(e){}
    if(y == null || !w || y < 0 || y > H - 8){ el.hidden = true; return }
    const S = LC.chartStyle.get(); if(!S.lastLabel){ el.hidden = true; return } el.hidden = false;
    el.style.background = b.close >= b.open ? S.borderUp : S.borderDown; el.style.width = w + 'px'; el.style.top = Math.round(y + 9) + 'px';
  }
  setLog(on){ this.log = on; this.chart.priceScale('right').applyOptions({ mode: on ? L.PriceScaleMode.Logarithmic : L.PriceScaleMode.Normal }) }
  setPercent(on){ this.chart.priceScale('right').applyOptions({ mode: on ? L.PriceScaleMode.Percentage : L.PriceScaleMode.Normal }) }
  snapCanvas(){
    const c = this.chart.takeScreenshot(true); const ctx = c.getContext('2d');   /* true = 지표가 그린 상자 · 선 · 신호 이름표까지 (빼면 캔들과 선만 남아요) */
    ctx.drawImage(this.drawings.cv, 0, 0, this.drawings.cv.width, this.drawings.cv.height, 0, 0, c.width, c.height);
    ctx.font = '600 14px  "Noto Sans KR", sans-serif'; ctx.fillStyle = '#e6e8ec'; ctx.fillText(this.q('.lg-t').textContent, 12, 22);
    return c;
  }
  screenshot(){
    const c = this.snapCanvas();
    const d = new Date(); LC.download(`${this.sym}_${this.tf}_${d.getFullYear()}${LC.pad(d.getMonth()+1)}${LC.pad(d.getDate())}_${LC.pad(d.getHours())}${LC.pad(d.getMinutes())}.png`, c.toDataURL('image/png'));
  }
}
LC.ChartView = ChartView;
})();
