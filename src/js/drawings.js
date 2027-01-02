/* 작도 엔진: 차트 위 캔버스에 선·도형을 그리고, 끌어서 옮기고, 종목별로 저장해요 */
(() => {
const FIB = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.272, 1.618];
/* 피보나치 되돌림의 [0인 가격, 1인 가격]. 2027-01-03부터 손으로 그린 것은 처음 점이 0, 두 번째 점이 1이에요 (o01). 그 전에 그린 것과 오토 드로잉은 거꾸로예요 */
const fibEnds = it => { const [a, b] = it.pts; return it.o01 ? [a.p, b.p] : [b.p, a.p] };
const FIB_COL = ['#8a94a6','#f0616d','#f0a33b','#5b9cf6','#2ec4b6','#5b9cf6','#8a94a6','#b38cff','#e05bd6'];
/* 피보나치 확장 (추세 기반): A→B 길이를 C에서 다시 재요 */
const FIBX = [0, 0.382, 0.618, 1, 1.272, 1.618, 2, 2.618], FIBX_COL = ['#8a94a6','#f0a33b','#2ec4b6','#5b9cf6','#b38cff','#e05bd6','#f0616d','#f0b90b'];
const COLORS = ['#f0b90b','#5b9cf6','#26c6a0','#f0616d','#e05bd6','#ffffff'];
const TWO = ['trend','ray','ext','arrow','rect','ellipse','fib','fibext','pos','measure','prange','channel','xabcd','zoom','pfork','ew5','ewabc','ewchk'];
const ONE = ['hline','hray','vline','text','alert','avwap'];
const ALARM = ['trend','ray','ext','hline','hray','channel'];   /* 알림을 걸 수 있는 선 */
const HOLD_MS = 350;   /* 손가락으로 그림을 집으려면 이만큼 꾹 눌러요 (그냥 밀면 차트가 움직여요) */
const NEED = { channel:3, fibext:3, xabcd:5, pfork:3, ew5:6, ewabc:4, ewchk:6 };              /* 몇 번 눌러야 완성되는지 (나머지는 2번). 파동 검산기(ewchk)는 3번부터 일찍 끝낼 수 있어요 */
const NAMES = { trend:'추세선', ray:'반직선', ext:'연장선', arrow:'화살표', hline:'수평선', hray:'수평 반직선', vline:'수직선', rect:'사각형', ellipse:'원',
  fib:'피보나치 되돌림', fibext:'피보나치 확장', pos:'포지션', measure:'재기', prange:'가격 범위', channel:'평행 채널', xabcd:'XABCD 패턴', text:'글자', alert:'가격 알림선',
  pfork:'피치포크', ew5:'엘리어트 충격파 (1~5)', ewabc:'엘리어트 조정파 (A·B·C)', ewchk:'파동 검산기', brush:'붓', avwap:'고정 VWAP' };
const DEFAULT_COLOR = {alert:'#ff9f1c', pos:'#5b9cf6', text:'#e6e8ec', prange:'#5b9cf6', ew5:'#5b9cf6', ewabc:'#f0a33b', ewchk:'#8c9eff', avwap:'#e05bd6', pfork:'#26c6a0'};
const WIDTHS = [1, 1.5, 2, 3, 4], DASHES = [[], [1.5, 3], [5, 4], [10, 6]], DASH_N = ['실선', '점선', '파선', '긴 파선'], SIZES = [11, 13, 16, 20, 24, 32];
const FILLED = ['rect','ellipse','channel','prange','xabcd','pfork'];
/* 모양 항목: 설정창 "함께 바꾸기"에서 써요. 종류에 맞는 항목만 옮겨요 (글자 크기는 글자에만, 채우기는 도형에만) */
const STY = ['color','width','dash','fill','size','noBg','noLabel'];
const styFits = (k, x) => k === 'color' || ((k === 'width' || k === 'dash') && x.type !== 'text') || (k === 'fill' && FILLED.includes(x.type)) || ((k === 'size' || k === 'noBg') && x.type === 'text') || (k === 'noLabel' && ['hline','hray'].includes(x.type));
const getSty = x => Object.fromEntries(STY.map(k => [k, x[k]]));
const setSty = (x, src, keys) => keys.forEach(k => { if(src[k] === undefined) delete x[k]; else x[k] = src[k] });
const FLAT_T = ['hline','alert'];   /* 시간이 의미 없는 것 (옮겨도 시간은 그대로) */
/* 도구마다 마지막으로 쓴 색·굵기·모양을 기억해서 다음에 그릴 때 그대로 써요 */
const defOf = t => Object.assign({ color: DEFAULT_COLOR[t] || COLORS[0] }, (LC.store.get('drawDef', {}) || {})[t] || {});
const SV = p => `<svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
const BI = { grip: '<svg viewBox="0 0 10 16" fill="currentColor"><circle cx="3" cy="3" r="1.2"/><circle cx="7" cy="3" r="1.2"/><circle cx="3" cy="8" r="1.2"/><circle cx="7" cy="8" r="1.2"/><circle cx="3" cy="13" r="1.2"/><circle cx="7" cy="13" r="1.2"/></svg>',
  pen: SV('<path d="M3 15l1-4 8-8 3 3-8 8z"/><path d="M10.5 4.5l3 3"/>'), T: SV('<path d="M4 4h10M9 4v10"/>'),
  lock: SV('<rect x="4" y="8" width="10" height="7.5" rx="1.5"/><path d="M6 8V6a3 3 0 016 0v2"/>'), unlock: SV('<rect x="4" y="8" width="10" height="7.5" rx="1.5"/><path d="M6 8V6a3 3 0 015.6-1.5"/>'),
  gear: SV('<circle cx="9" cy="9" r="2.3"/><path d="M9 2v2M9 14v2M2 9h2M14 9h2M4 4l1.4 1.4M12.6 12.6L14 14M4 14l1.4-1.4M12.6 5.4L14 4"/>'),
  trash: SV('<path d="M3.5 5h11M7 5V3h4v2M5 5l.8 10h6.4L13 5"/>'), more: '<svg viewBox="0 0 18 18" fill="currentColor"><circle cx="4" cy="9" r="1.4"/><circle cx="9" cy="9" r="1.4"/><circle cx="14" cy="9" r="1.4"/></svg>',
  book: SV('<path d="M4 3h9.5a1 1 0 011 1v11a1 1 0 01-1 1H4z"/><path d="M7 7h5M7 10h5"/>'),
  eye: SV('<path d="M1.5 9S4.5 4 9 4s7.5 5 7.5 5-3 5-7.5 5S1.5 9 1.5 9z"/><circle cx="9" cy="9" r="2.2"/>'), eyeOff: SV('<path d="M1.5 9S4.5 4 9 4s7.5 5 7.5 5-3 5-7.5 5S1.5 9 1.5 9z"/><path d="M3 15L15 3"/>') };
const uid = () => Math.random().toString(36).slice(2, 9);
const textOf = L => new Map(L.map(x => [x.id, JSON.stringify(x)]));   /* 그림마다 저장된 모습 (번호 → 글) */
/* 바뀐 그림에 고친 시각을 적어요. 다른 기기와 합칠 때 어느 쪽이 새것인지 가리는 데 써요 */
const stamp = (L, was) => L.forEach(x => { if(!x.id) x.id = uid(); if(was.get(x.id) !== JSON.stringify(x)) x.upd = LC.after(x.upd) });
/* 그림이 저장된 종목들 */
LC.drawSyms = () => Object.keys(localStorage).filter(k => k.startsWith('lc_dr_')).map(k => k.slice(6));
/* 차트 밖에서 저장된 그림을 고치는 길 (알림 창 · 스캐너 · 서버에서 울린 알림 · 다른 종목에 모양 옮기기). fn이 목록을 고치면 저장하고 그 종목을 연 차트에 반영해요 */
LC.drawEdit = (sym, fn) => { const k = 'dr_' + sym, raw = localStorage.getItem('lc_' + k), L = LC.idList(raw), was = textOf(L), r = fn(L);
  if(JSON.stringify(L) !== (raw || '[]')){ stamp(L, was); LC.store.set(k, L) }
  ((LC.app && LC.app.views) || []).forEach(v => { if(v.sym === sym && v.drawings) v.drawings.follow() }); return r };

class Drawings {
  constructor(view){
    this.v = view; this.items = []; this.sel = null; this.msel = null; this.draft = null; this.drag = null; this.undoStack = []; this.redoStack = [];
    const cv = this.cv = document.createElement('canvas'); cv.className = 'draw-layer';
    view.box.appendChild(cv);
    this.ctx = cv.getContext('2d');
    /* 이번에 그린 게 있는지 적어 둬요. 그린 게 없던 층은 지우지도 않아서, 작도가 없는 차트를 끌 때는 이 층을 아예 안 건드려요 */
    ['fill', 'stroke', 'fillText', 'strokeText', 'fillRect', 'strokeRect', 'drawImage'].forEach(k => { const f = this.ctx[k]; this.ctx[k] = (...a) => { this._ink = true; return f.apply(this.ctx, a) } });
    this.bar = document.createElement('div'); this.bar.className = 'sel-bar'; view.box.appendChild(this.bar);
    const cap = {capture:true};
    ['pointerdown','mousedown','touchstart'].forEach(ev => view.box.addEventListener(ev, e => this.onDown(e), { capture:true, passive:false }));
    /* 손가락: 끌어서 그리기·옮기기 */
    /* 마우스: pointerdown을 막으면 브라우저가 mousemove·mouseup을 안 보내요. 그래서 끌기·지우개는 pointer로도 받아요 */
    const W = this._win = [], on = (t, f) => { window.addEventListener(t, f); W.push([t, f]) };
    on('pointermove', e => { if(this._brush){ this.brushMove(e); return } if(e.pointerType === 'mouse'){ if(this.drag || this._erase) this.onMove(e); return }
      const h = this._hold; if(h && !h.grabbed){ if(Math.hypot(e.clientX - h.cx, e.clientY - h.cy) > 8) this.holdEnd(); return }
      if(this.draft){ const {x, y} = this.pos(e), pt = this.ptAt(x, y); if(pt) this.draft.pts[this.draft.pts.length-1] = pt; if(this._tDraft && Math.hypot(e.clientX - this._tDraft.x, e.clientY - this._tDraft.y) > 12) this._tDraft.moved = true }
      else this.onMove(e) });
    on('pointerup', e => { if(this._brush){ this.brushEnd(); this._tDraft = null; return } if(e.pointerType === 'mouse'){ this.onUp(e); return }
      if(this.draft && this._tDraft && this._tDraft.moved){ const d = this.draft; if(this.offPt(d.pts[d.pts.length-1])){} else if(d.pts.length >= this.need(d)) this.finishDraft(); else { d.pts.push({...d.pts[d.pts.length-1]}); this.draftHint() } }
      this._tDraft = null; const h = this.holdEnd(); if(h && !h.grabbed && Math.hypot(e.clientX - h.cx, e.clientY - h.cy) <= 8) this.setSel([h.hit.item]);   /* 짧게 눌렀다 떼면 골라요 */
      this.onUp() });
    view.box.addEventListener('mousemove', e => this.onHover(e));
    on('mousemove', e => this.onMove(e));
    on('mouseup', e => this.onUp(e));
    on('pointercancel', () => { if(this._brush) this.brushEnd(); if(this.holdEnd()) this.onUp() });
    /* 그림을 꾹 눌러 집은 동안에는 손가락 움직임을 차트에 안 넘겨요 (차트가 같이 밀리지 않게) */
    view.box.addEventListener('touchmove', e => { const h = this._hold; if(h && h.grabbed){ e.stopPropagation(); if(e.cancelable) e.preventDefault() } }, { capture:true, passive:false });
    view.box.addEventListener('dblclick', e => this.onDbl(e), cap);
    /* 다시 그리기는 바뀐 게 있을 때만 해요 (예전엔 아무것도 안 바뀌어도 1초에 60번 그려서 휴대폰 메인 스레드가 늘 바빴어요).
       손가락·마우스·휠·키가 움직이면 바로 몇 장 그리고, 그 밖에는 due()가 보이는 구간·가격 눈금·마지막 봉·그림 목록이 바뀌었는지 봐요 */
    const poke = () => this.poke();
    ['pointerdown', 'pointermove', 'pointerup', 'touchmove', 'wheel', 'keydown', 'resize'].forEach(t => { window.addEventListener(t, poke, { passive: true }); W.push([t, poke]) });
    /* 프레임도 일이 있을 때만 받아요 (늘 받으면 그리지 않아도 브라우저가 매 프레임 화면을 넘겨요): 손가락·마우스·키, 차트 구간·크기 바뀜,
       새 시세(chartview가 kick), 그리고 1초에 한 번 (비동기로 오는 겹쳐 그리기 자료). 그린 프레임 다음에도 한 번 더 보고, 바뀐 게 없으면 멈춰요 */
    this._tick = () => { this._raf = 0; if(this.dead) return; let drew = false; try{ if(this.due()){ this.render(); drew = true } }catch(e){ console.error(e) } if(drew || this._due > 0) this.kick() };
    try{ const ts = view.chart.timeScale(); ts.subscribeVisibleLogicalRangeChange(() => this.kick()); ts.subscribeSizeChange(() => this.kick()) }catch(e){}
    this._iv = setInterval(() => this.kick(), 1000);
    /* 차트 칸 크기는 바뀔 때만 읽어요 (매 프레임 clientWidth 를 읽으면 막 바뀐 글자 때문에 브라우저가 배치를 다시 계산해요) */
    this._bw = view.box.clientWidth; this._bh = view.box.clientHeight;
    try{ this._ro = new ResizeObserver(() => { this._bw = view.box.clientWidth; this._bh = view.box.clientHeight; this.poke(2) }); this._ro.observe(view.box) }catch(e){ this._ro = null }
    this.kick();
  }
  boxW(){ return this._ro ? this._bw : this.v.box.clientWidth }
  boxH(){ return this._ro ? this._bh : this.v.box.clientHeight }
  kick(){ if(!this._raf && !this.dead) this._raf = requestAnimationFrame(this._tick) }
  poke(n = 3){ this._due = Math.max(this._due || 0, n); this.kick() }
  /* 이번 프레임에 그릴지: 입력 직후 몇 프레임, 화면에 영향을 주는 값이 바뀌었을 때, 아니면 1초에 한 번 (비동기로 오는 겹쳐 그리기 자료를 위해) */
  due(){ const now = performance.now();
    if(this._due > 0){ this._due--; this._sig = null; this._at = now; return true }
    let sig; try{ const ch = this.v.chart, r = ch.timeScale().getVisibleLogicalRange(), c = this.bars(), b = c[c.length - 1], AD = LC.autoDraw && LC.autoDraw.st;
      /* 종가가 바뀔 때마다 그릴 필요는 포지션 도구 · 앵커 VWAP 이 있을 때뿐이에요 (나머지는 가격 눈금이 움직였는지만 봐요: 시가 기준) */
      if(this._liveRef !== this.items || this._liveN !== this.items.length){ this._liveRef = this.items; this._liveN = this.items.length; this._live = this.items.some(i => i.type === 'pos' || i.type === 'avwap') }
      sig = [this.boxW(), this.boxH(), window.devicePixelRatio, r ? r.from.toFixed(3) + ',' + r.to.toFixed(3) : '', c.length, b ? [b.time, b.open, b.high, b.low, this._live || this.draft || this.measure ? b.close : ''].join(',') : '',
        b ? this.pToY(b.open) + ',' + this.pToY(b.open * 1.01) : '', this.items.length, this.v.loadedSym, !!this.v.replay, this.app && this.app.drawHidden, this.v.bubbles ? this.v.bubbles.items.length : 0,
        LC.drawVer || 0, AD ? (AD.done ? 'd' : now) : '', this.v.peek && this.v.peek.on ? 'pk' : ''].join('|') }catch(e){ sig = null }
    if(sig == null || sig !== this._sig || this.items !== this._iref || now - (this._at || 0) > 1000){ this._sig = sig; this._iref = this.items; this._at = now; return true }
    return false }
  destroy(){ this.dead = true; clearInterval(this._iv); try{ this._ro && this._ro.disconnect() }catch(e){} if(this._raf) cancelAnimationFrame(this._raf); (this._win || []).forEach(([t, f]) => window.removeEventListener(t, f)); this._win = []; this.cv.remove(); this.bar.remove() }
  get app(){ return LC.app }
  key(){ return 'dr_' + this.v.sym }
  /* 불러올 때 저장된 모습을 기억해 둬요: _raw 글 그대로, _base 그림마다 */
  load(){ this.k = this.key(); this._raw = localStorage.getItem('lc_' + this.k); this.items = LC.idList(this._raw); this._base = textOf(this.items); this._del = new Map(); this.tombs();
    this.sel = null; this.msel = null; this.draft = null; this.undoStack = []; this.redoStack = []; this.updateBar(); this.poke(); if(LC.app.v === this.v) LC.undo.sync() }
  save(){ const knew = this._base; this.follow(true); stamp(this.items, this._base);
    /* 이 창에서 지운 것과 그 시각 (다른 창이 동시에 저장해서 되살아나면 다시 지워요) */
    const live = new Set(this.items.map(x => x.id)); live.forEach(id => this._del.delete(id)); [knew, this._base].forEach(B => B.forEach((s, id) => { if(!live.has(id)) this._del.set(id, LC.after(JSON.parse(s).upd)) }));
    if(LC.store.set(this.k, this.items)){ this._raw = localStorage.getItem('lc_' + this.k); this._base = textOf(this.items); this.tombs() }
    this.poke(); this.app && this.app.views.forEach(o => { if(o !== this.v && o.sym === this.v.sym) o.drawings.follow() }); this.dock() }
  /* 파동 검산기의 카드는 점이나 설정을 바꾸면 바로 따라 바뀌어요 */
  dock(){ const w = this.items.some(i => i.type === 'ewchk'); if((w || this._wc) && this.v.dockSync) this.v.dockSync(); this._wc = w }
  /* 지운 표시(js/sync.js가 적어요: 번호 → 지운 시각)를 마지막으로 본 모습 */
  tombs(){ this._tr = localStorage.getItem('lc_tomb'); this._T = LC.store.get('tomb', {}) || {} }
  /* 저장된 그림을 다른 창이나 다른 칸이 바꿨으면 받아요. 통째로 덮어쓰면 그쪽에서 그린 그림이 지워지고, 지운 기록까지 남아서 다른 기기에서도 사라져요.
     그래서 마지막으로 읽었을 때(_base)와 견줘서 여기서 그리거나 고치거나 지운 것은 그대로 두고, 나머지는 저장된 것을 따라요. saving: 곧 저장할 때 (순서는 이 창의 것으로).
     두 창이 거의 같은 순간에 저장하면 서로의 것을 못 본 채 나중 것이 먼저 것을 덮어요. 지운 표시도 없이 빠졌거나, 내 것보다 오래된 모습이거나, 지운 뒤에 고친 적도 없이 되살아난 것이 그런 것이라 제대로 다시 저장해요 */
  follow(saving){ const raw = localStorage.getItem('lc_' + this.k), T0 = this._T; if(!T0 || raw === this._raw && !(saving && localStorage.getItem('lc_tomb') !== this._tr)) return; this.tombs();
    const T = this._T, base = this._base, disk = LC.idList(raw), D = new Map(disk.map(x => [x.id, x])), mine = new Set(this.items.map(x => x.id)), out = [], ch = [], kept = [], at = x => +x.upd || 0; let again = false;
    this.items.forEach(x => { const was = x.id && base.get(x.id), d = D.get(x.id); if(!was || JSON.stringify(x) !== was){ out.push(x); return }   /* 여기서 그렸거나 고친 것 */
      if(T[x.id] >= at(x) && T[x.id] !== T0[x.id]){ ch.push([x.id, null]); if(d) again = true; return }   /* 그쪽에서 지운 것 */
      if(!d || at(d) < at(x)){ kept.push(x); out.push(x); again = true; return }   /* 덮인 것 */
      if(JSON.stringify(d) !== was){ Object.keys(x).forEach(k => delete x[k]); Object.assign(x, d); ch.push([x.id, d]) } out.push(x) });
    /* 여기 없는 것: 이 창이 알던 것이면 여기서 지운 것(곧 저장해요), 지운 시각이 더 나중이면 덮여서 되살아난 것, 나머지는 그쪽에서 새로 그린 것 */
    disk.forEach(d => { if(mine.has(d.id) || base.has(d.id)) return; const gone = Math.max(T[d.id] || 0, this._del.get(d.id) || 0); if(gone && gone >= at(d)){ again = true; return } out.push(d); ch.push([d.id, d, true]) });
    if(!saving){ const pos = new Map(disk.map((x, i) => [x.id, i])), no = x => pos.has(x.id) ? pos.get(x.id) : disk.length; out.sort((a, b) => no(a) - no(b)) }
    this.items = out; this._raw = raw; this._base = textOf(disk); kept.forEach(x => this._base.set(x.id, JSON.stringify(x)));
    /* 되돌리기 기록에도 넣어요. 안 그러면 여기서 되돌리기를 누를 때 그쪽에서 바꾼 것까지 되돌아가요 */
    if(ch.length) [this.undoStack, this.redoStack].forEach(S => S.forEach(u => { const L = JSON.parse(u.s); ch.forEach(([id, d, fresh]) => { const i = L.findIndex(x => x.id === id); if(i < 0){ if(fresh) L.push(d) } else if(d) L[i] = d; else L.splice(i, 1) }); u.s = JSON.stringify(L) }));
    if(this.msel){ this.msel = this.msel.filter(x => out.includes(x)); if(this.msel.length < 2) this.msel = null } if(this.sel && !out.includes(this.sel)) this.sel = null;
    if(!saving){ this.updateBar(); this.poke(); this.dock(); if(again) this.save() } }
  /* 되돌리기 기록: { at 바꾼 순서, s 그 전 그림들 }. 지표와 섞어서 차례로 되돌리는 것은 js/undo.js */
  snapshot(){ this.undoStack.push({ at: LC.undo.next(), s: JSON.stringify(this.items), redo: [this.redoStack, this.v._ih && this.v._ih.redo] }); if(this.undoStack.length > 50) this.undoStack.shift(); const p = this.undoStack[this.undoStack.length - 2]; if(p) delete p.redo; LC.undo.fresh(this.v); LC.undo.sync() }
  /* 눌렀다 그냥 뗐거나 취소했을 때: 방금 적은 기록을 빼고, 다시 할 것도 그대로 둬요 */
  unsnap(){ const u = this.undoStack.pop(); if(u && u.redo){ this.redoStack = u.redo[0]; if(u.redo[1]) this.v._ih.redo = u.redo[1] } LC.undo.sync() }
  undo(){ this.step(this.undoStack, this.redoStack) }
  redo(){ this.step(this.redoStack, this.undoStack) }
  step(from, to){ const u = from.pop(); if(!u) return; to.push({ at: LC.undo.next(), s: JSON.stringify(this.items) }); this.items = JSON.parse(u.s); this.sel = null; this.msel = null; this.save(); this.updateBar(); LC.undo.sync() }
  clear(){ if(!this.items.length) return; this.snapshot(); this.items = []; this.sel = null; this.msel = null; this.save(); this.updateBar() }
  remove(it){ this.snapshot(); this.items = this.items.filter(x => x !== it); if(this.msel){ this.msel = this.msel.filter(x => x !== it); if(this.msel.length < 2) this.msel = null } if(this.sel === it) this.sel = this.msel ? this.msel[this.msel.length - 1] : null; this.save(); this.updateBar() }
  /* 여러 개 고르기: Ctrl(⌘)·Shift+클릭으로 더하고 빼요. msel이 있으면 그게 고른 전부, 없으면 sel 하나 */
  sels(){ const L = this.msel && this.msel.length > 1 ? this.msel : this.sel ? [this.sel] : []; return L.filter(i => this.items.includes(i)) }
  setSel(list){ list = (list || []).filter(i => this.items.includes(i) && !i.hidden); this.msel = list.length > 1 ? list : null; this.sel = list.length ? list[list.length - 1] : null; this.updateBar() }
  removeMany(list){ if(!list.length) return; this.snapshot(); this.items = this.items.filter(x => !list.includes(x)); this.sel = null; this.msel = null; this.save(); this.updateBar() }
  selectAll(){ const L = this.items.filter(i => !i.hidden); if(!L.length) return false; this.setSel(L); return true }
  /* 복사본: 시간은 dt초 옮기고 가격은 k배. 알림·일지 연결은 새로 하고, 잠금·숨김은 풀어요 */
  copies(list, dt, k){ return list.map(o => { const c = JSON.parse(JSON.stringify(o)); c.id = c.type === 'alert' ? null : uid(); c.fired = false; c.alarmFired = false; delete c.dir; delete c.jid; delete c.hidden; delete c.locked; delete c.as; if(c.o && c.o.al) c.o.al = 0;
    c.pts = c.pts.map(p => ({ t: FLAT_T.includes(c.type) ? p.t : p.t + dt, p: p.p * k })); return c }) }
  insert(list){ if(!list.length) return; this.snapshot(); this.items.push(...list); this.save(); this.setSel(list) }
  /* Ctrl+C·X: 고른 작도를 기기에 기억해요 (다른 칸·다른 종목·새로고침 뒤에도 붙일 수 있어요) */
  copy(cut){ const L = this.sels(); if(!L.length) return false; const c = this.bars(), last = c[c.length - 1];
    LC.store.set('drawClip', { sym: this.v.sym, ref: last ? last.close : null, n: 0, items: JSON.parse(JSON.stringify(L)) });
    if(cut) this.removeMany(L);
    LC.toast(`${L.length}개 ${cut ? '잘라 뒀어요' : '복사했어요'} · Ctrl+V로 붙여요`, 'ok'); return true }
  /* Ctrl+V: 같은 종목이면 5봉씩 옆에, 다른 종목이면 지금 가격 비율로 옮겨 붙여요. 붙일 자리가 화면 밖이면 지금 보는 곳 가운데로 */
  paste(){ const C = LC.store.get('drawClip', null), c = this.bars(); if(!C || !Array.isArray(C.items) || !C.items.length || !c.length) return 0;
    const same = C.sym === this.v.sym, last = c[c.length - 1], sec = this.tfSec(), k = !same && C.ref > 0 && last.close > 0 ? last.close / C.ref : 1;
    C.n = (C.n || 0) + 1; LC.store.set('drawClip', C);
    const list = this.copies(C.items.filter(x => x && Array.isArray(x.pts) && x.pts.length), same ? 5 * C.n * sec : 0, k);
    const A = this.area(), t0 = this.xToT(0), t1 = this.xToT(A.w), pTop = this.yToP(0), pBot = this.yToP(A.h);
    const ts = list.filter(x => !FLAT_T.includes(x.type)).flatMap(x => x.pts.map(p => p.t)), ps = list.filter(x => x.type !== 'vline').flatMap(x => x.pts.map(p => p.p));
    if(ts.length && t0 != null && t1 != null){ const lo = Math.min(...ts), hi = Math.max(...ts);
      if(hi < t0 || lo > t1){ const dt = Math.round(((t0 + t1) / 2 - (lo + hi) / 2) / sec) * sec; list.forEach(x => { if(!FLAT_T.includes(x.type)) x.pts.forEach(p => p.t += dt) }) } }
    if(ps.length && pTop != null && pBot != null){ const lo = Math.min(...ps), hi = Math.max(...ps);
      if(hi < pBot || lo > pTop){ const dp = (pTop + pBot) / 2 - (lo + hi) / 2; list.forEach(x => { if(x.type !== 'vline') x.pts.forEach(p => p.p += dp) }) } }
    this.insert(list); return list.length }
  /* 다른 종목에 저장된 같은 종류 작도에도 모양 항목을 넣어요 (그 종목을 연 다른 칸은 다시 불러요) */
  otherSyms(){ return LC.drawSyms().filter(s => s !== this.v.sym) }
  otherCount(type){ return this.otherSyms().reduce((n, s) => n + LC.idList(localStorage.getItem('lc_dr_' + s)).filter(x => x.type === type).length, 0) }
  spreadOthers(src, keys){ let n = 0;
    this.otherSyms().forEach(s => LC.drawEdit(s, L => L.forEach(x => { if(x.type === src.type && Array.isArray(x.pts)){ setSty(x, src, keys.filter(q => styFits(q, x))); n++ } })));
    return n }

  /* 좌표 변환: 시간(초) ↔ x, 가격 ↔ y */
  bars(){ return this.v.shown }
  tfSec(){ return LC.TFMS[this.v.tf] / 1000 }
  tToL(t){ const c = this.bars(); if(!c.length) return null; const n = c.length, sec = this.tfSec();
    if(t >= c[n-1].time) return n-1 + (t - c[n-1].time)/sec;
    if(t <= c[0].time) return (t - c[0].time)/sec;
    let lo = 0, hi = n-1; while(hi - lo > 1){ const m = (lo+hi) >> 1; if(c[m].time <= t) lo = m; else hi = m }
    return lo + (t - c[lo].time)/(c[hi].time - c[lo].time) }
  /* 지표 칸이 다른 시간 점을 더할 수 있어서, 봉 시각 → 화면 좌표를 직접 이어 계산해요 */
  spacing(){ const ts = this.v.chart.timeScale(); const a = ts.logicalToCoordinate(0), b = ts.logicalToCoordinate(1); return (a != null && b != null && b !== a) ? b - a : 6 }
  tToX(t){ const c = this.bars(); if(!c.length) return null; const ts = this.v.chart.timeScale(), n = c.length, sec = this.tfSec();
    if(t >= c[n-1].time){ const xl = ts.timeToCoordinate(c[n-1].time); return xl == null ? null : xl + (t - c[n-1].time)/sec * this.spacing() }
    if(t <= c[0].time){ const x0 = ts.timeToCoordinate(c[0].time); return x0 == null ? null : x0 + (t - c[0].time)/sec * this.spacing() }
    let lo = 0, hi = n-1; while(hi - lo > 1){ const m = (lo+hi) >> 1; if(c[m].time <= t) lo = m; else hi = m }
    const x0 = ts.timeToCoordinate(c[lo].time); if(x0 == null || t === c[lo].time) return x0;
    const x1 = ts.timeToCoordinate(c[hi].time); return x1 == null ? x0 : x0 + (x1 - x0) * (t - c[lo].time)/(c[hi].time - c[lo].time) }
  xToT(x){ const c = this.bars(); if(!c.length) return null; const ts = this.v.chart.timeScale(), n = c.length, sec = this.tfSec(), sp = this.spacing();
    const xl = ts.timeToCoordinate(c[n-1].time), x0 = ts.timeToCoordinate(c[0].time);
    if(xl != null && x > xl + sp/2) return c[n-1].time + Math.round((x - xl)/sp) * sec;
    if(x0 != null && x < x0 - sp/2) return c[0].time + Math.round((x - x0)/sp) * sec;
    const t = ts.coordinateToTime(x); if(t == null) return null;
    let lo = 0, hi = n-1; while(hi - lo > 1){ const m = (lo+hi) >> 1; if(c[m].time <= t) lo = m; else hi = m }
    return Math.abs(c[hi].time - t) < Math.abs(t - c[lo].time) ? c[hi].time : c[lo].time }
  /* 붓: 봉 사이도 그대로 (봉 시각에 붙이지 않아요) */
  xToTf(x){ const c = this.bars(); if(!c.length) return null; const ts = this.v.chart.timeScale(), n = c.length, sec = this.tfSec(), sp = this.spacing(), X = i => ts.timeToCoordinate(c[i].time);
    const x0 = X(0), xl = X(n - 1); if(x0 == null || xl == null) return this.xToT(x);
    if(x >= xl) return c[n-1].time + (x - xl) / sp * sec; if(x <= x0) return c[0].time + (x - x0) / sp * sec;
    let lo = 0, hi = n - 1; while(hi - lo > 1){ const m = (lo + hi) >> 1, xm = X(m); if(xm == null) return this.xToT(x); if(xm <= x) lo = m; else hi = m }
    const a = X(lo), b = X(hi); return c[lo].time + (b > a ? (x - a) / (b - a) : 0) * (c[hi].time - c[lo].time) }
  ptAtF(x, y){ const t = this.xToTf(x), p = this.yToP(y); return t == null || p == null ? null : { t, p } }
  brushMove(e){ const d = this.draft; if(!d || d.type !== 'brush'){ this._brush = null; return } if(e.pointerType === 'mouse' && !e.buttons) return this.brushEnd();
    const { x, y } = this.pos(e), B = this._brush; if(Math.hypot(x - B.x, y - B.y) < 3) return; const pt = this.ptAtF(x, y); if(!pt) return; B.x = x; B.y = y; d.pts.push(pt); if(d.pts.length >= 800) this.brushEnd() }
  brushEnd(){ const d = this.draft; this._brush = null; if(!d || d.type !== 'brush') return; this.draft = null; if(d.pts.length >= 2) this.add(d) }
  /* 고정 VWAP: 기준 봉(그 시각이 든 봉)부터 (고가+저가+종가)/3 × 거래량을 쌓아 거래량으로 나눠요 */
  avIdx(t){ const c = this.bars(); if(!c.length || t < c[0].time) return -1; let lo = 0, hi = c.length - 1; while(lo < hi){ const m = (lo + hi + 1) >> 1; if(c[m].time <= t) lo = m; else hi = m - 1 } return lo }
  avFix(it){ const c = this.bars(), k = this.avIdx(it.pts[0].t); if(k < 0 || !c[k]) return; const q = c[k]; it.pts[0] = { t: q.time, p: (q.high + q.low + q.close) / 3 } }
  avAt(it, upto){ const c = this.bars(), k = this.avIdx(it.pts[0].t); if(k < 0) return null; let pv = 0, vv = 0, w = null;
    for(let i = k; i <= Math.min(upto, c.length - 1); i++){ const q = c[i], tp = (q.high + q.low + q.close) / 3, vo = q.volume || 0; pv += tp * vo; vv += vo; w = vv > 0 ? pv / vv : tp } return w }
  /* 피치포크: 시작점에서 위·아래 두 점의 가운데로 가는 중심선, 위·아래 점에서 중심선과 나란한 두 갈래. 오른쪽 끝까지 이어요 */
  pforkLines(a, b, c, A){ const mx = (b.x + c.x) / 2, my = (b.y + c.y) / 2, dx = mx - a.x, dy = my - a.y;
    const ext = (x0, y0) => { if(Math.abs(dx) < 1e-6) return [x0, dy > 0 ? A.h : 0]; const ex = dx > 0 ? A.w : 0; return [ex, y0 + dy / dx * (ex - x0)] };
    const e = ext(a.x, a.y), eb = ext(b.x, b.y), ec = ext(c.x, c.y); return [[a.x, a.y, e[0], e[1]], [b.x, b.y, eb[0], eb[1]], [c.x, c.y, ec[0], ec[1]]] }
  pToY(p){ return this.v.series.priceToCoordinate(p) }
  yToP(y){ return this.v.series.coordinateToPrice(y) }
  area(){ const ch = this.v.chart; return { w: ch.timeScale().width(), h: ch.panes()[0].getHeight() } }
  snap(t, p, y){
    if(!this.app || !this.app.magnet) return p;
    const c = this.bars(); const l = Math.round(this.tToL(t)); const b = c[l]; if(!b) return p;
    let best = p, bd = 1e9; [b.open, b.high, b.low, b.close].forEach(v => { const d = Math.abs(this.pToY(v) - y); if(d < bd){ bd = d; best = v } });
    return bd < 40 ? best : p;
  }
  pos(e){ const r = this.v.box.getBoundingClientRect(); const pt = e.touches ? e.touches[0] : e; return { x: pt.clientX - r.left, y: pt.clientY - r.top } }
  ptAt(x, y){ const t = this.xToT(x); let p = this.yToP(y); if(t == null || p == null) return null; p = this.snap(t, p, y); return { t, p } }

  /* 마우스 */
  onDown(e){
    if(this.bar.contains(e.target) || (e.target.closest && e.target.closest('.cbd,.lg-b,.lg-tg,.lg-off'))) return;   /* 차트 위 상태판 카드를 누를 땐 작도하지 않아요 */
    if(e.type === 'touchstart'){ if(this._tStop){ this._tStop = false; e.stopPropagation(); if(e.cancelable) e.preventDefault() } return }
    if(e.type === 'pointerdown') this._handled = false;
    if(e.button > 0) return;
    const touch = e.type === 'pointerdown' && e.pointerType !== 'mouse'; this._tStop = false;
    if(e.type === 'mousedown' && this._handled){ this._handled = false; e.stopPropagation(); e.preventDefault(); return }
    const {x, y} = this.pos(e); const A = this.area();
    if(x > A.w || (y > A.h && !this.draft)) return;
    this.app && this.app.setActive(this.v);
    const tool = this.app ? this.app.tool : 'cross';
    const stop = () => { e.stopPropagation(); e.preventDefault(); if(e.type === 'pointerdown') this._handled = true; if(touch) this._tStop = true };
    /* 지우개: 누른 작도를 지우고, 누른 채 끌면 지나가는 작도도 지워요 */
    if(tool === 'eraser'){ const h = this.hitTest(x, y); if(h) this.remove(h.item); this._erase = true; stop(); return }
    if(tool === 'brush'){ const pt = this.ptAtF(x, y); if(!pt){ stop(); return } this.draft = { id:uid(), type:'brush', width:2, ...defOf('brush'), pts:[pt] }; this._brush = { x, y }; stop(); return }
    if(tool !== 'cross'){
      const pt = this.ptAt(x, y); if(!pt){ stop(); return }
      if(this.offPt(pt)){ stop(); return }
      if(this.draft){ const d = this.draft; d.pts[d.pts.length-1] = pt; if(d.pts.length >= this.need(d)) this.finishDraft(); else { d.pts.push({...pt}); this.draftHint(); if(touch) this._tDraft = { x:e.clientX, y:e.clientY, moved:false } } stop(); return }
      if(ONE.includes(tool)){
        if(tool === 'text'){ this.askText(txt => { if(!txt) return; this.add({type:'text', pts:[pt], text:txt}) }); stop(); return }
        this.add({type:tool, pts:[pt]}); stop(); return;
      }
      this.draft = { id:uid(), type:tool, pts:[pt, {...pt}], ...defOf(tool), ...(tool === 'fib' ? { o01:true } : {}) }; this.draftHint(); if(touch) this._tDraft = { x:e.clientX, y:e.clientY, moved:false };
      stop(); return;
    }
    if(this.app && this.app.drawLocked) return;
    const hit = this.hitTest(x, y, touch), add = !touch && (e.ctrlKey || e.metaKey || e.shiftKey), cur = this.sels();
    /* 손가락: 그림은 꾹 눌러야 집혀요. 그냥 밀면 차트가 움직이고, 짧게 누르면 골라요. 이미 고른 그림의 점(손잡이)은 바로 끌어요 */
    if(hit && touch && !(hit.handle != null && cur.includes(hit.item))){ this.holdStart(e, hit, x, y); return }
    if(hit && add){ const it = hit.item; this.setSel(cur.includes(it) ? cur.filter(q => q !== it) : [...cur, it]); stop(); return }
    if(hit){ const it = hit.item;
      if(hit.handle == null && cur.length > 1 && cur.includes(it)){
        /* 고른 묶음 안의 것을 끌면 묶음째 옮겨요. 움직이지 않고 떼면 그것 하나만 골라요 */
        this.sel = it; this.updateBar(); const mv = cur.filter(q => !q.locked && q.type !== 'ewchk'); if(mv.length) this.snapshot();
        this.drag = { group: mv, item: it, handle: null, start: this.ptAt(x, y), origs: mv.map(q => JSON.parse(JSON.stringify(q.pts))), moved:false, cx: e.clientX, cy: e.clientY };
      } else {
        this.setSel([it]);
        if(!it.locked && !this.stay(hit)){ this.snapshot(); this.drag = { item: it, handle: hit.handle, start: this.ptAt(x, y), orig: JSON.parse(JSON.stringify(it.pts)), moved:false } } }
      stop();
    } else if(!add && cur.length) this.setSel([])
  }
  /* 파동 검산기는 점만 끌어 옮겨요. 통째로 밀면 세어 둔 점이 모두 어긋나서요 */
  stay(hit){ return hit.item.type === 'ewchk' && hit.handle == null }
  /* 화면에 놓을 점: 파동 검산기는 꼬리 끝에 맞춘 자리, 나머지는 누른 자리 */
  ptsOf(it){ return it.type === 'ewchk' ? LC.waveChk.ptsOf(it, this.v) : it.pts }
  holdStart(e, hit, x, y){ this.holdEnd(); const h = this._hold = { cx: e.clientX, cy: e.clientY, hit, grabbed: false };
    h.t = setTimeout(() => { if(this._hold !== h || this.dead) return; h.grabbed = true; const it = hit.item; this.setSel([it]);
      if(!it.locked && !this.stay(hit)){ this.snapshot(); this.drag = { item: it, handle: hit.handle, start: this.ptAt(x, y), orig: JSON.parse(JSON.stringify(it.pts)), moved:false } }
      try{ navigator.vibrate && navigator.vibrate(10) }catch(_){} try{ this.v.chart.clearCrosshairPosition() }catch(_){} this.poke() }, HOLD_MS) }
  holdEnd(){ const h = this._hold; if(h){ clearTimeout(h.t); this._hold = null } return h }
  onHover(e){
    const {x, y} = this.pos(e);
    if(this.draft){ if(this.draft.type === 'brush') return; const pt = this.ptAt(x, y); if(pt) this.draft.pts[this.draft.pts.length-1] = pt; return }
    if(this.drag) return;
    const tool = this.app ? this.app.tool : 'cross';
    const er = tool === 'eraser', hit = (tool === 'cross' && !(this.app && this.app.drawLocked)) || er ? this.hitTest(x, y) : null;
    this.v.box.classList.toggle('hover-draw', !!hit && !er); this.v.box.classList.toggle('erase-hit', !!hit && er); this.hoverErase = er && hit ? hit.item : null;
    this.v.box.classList.toggle('tool-on', tool !== 'cross');
  }
  onMove(e){
    if(this._erase){ if(!e.buttons && e.pointerType !== 'touch'){ this._erase = false; return } const {x, y} = this.pos(e), h = this.hitTest(x, y); if(h) this.remove(h.item); return }
    if(!this.drag) return;
    const {x, y} = this.pos(e); const pt = this.ptAt(x, y); if(!pt || !this.drag.start) return;
    if(this.drag.group){ const g = this.drag; if(!g.group.length || (!g.moved && Math.hypot(e.clientX - g.cx, e.clientY - g.cy) < 4)) return; g.moved = true;
      const dt = pt.t - g.start.t, dp = pt.p - g.start.p;
      g.group.forEach((q, k) => { q.pts = g.origs[k].map(o => ({ t: FLAT_T.includes(q.type) ? o.t : o.t + dt, p: q.type === 'vline' ? o.p : o.p + dp })); if(q.type === 'alert'){ q.fired = false; q.id = null; delete q.dir } }); return }
    const d = this.drag, it = d.item; d.moved = true;
    if(d.handle == null){
      const dt = pt.t - d.start.t, dp = pt.p - d.start.p;
      it.pts = d.orig.map(o => ({ t: ['hline','alert'].includes(it.type) ? o.t : o.t + dt, p: it.type === 'vline' ? o.p : o.p + dp }));
      if(it.type === 'alert'){ it.fired = false; it.id = null; delete it.dir }
      if(it.type === 'avwap') this.avFix(it)
    } else if(it.type === 'pos' && d.handle > 0){
      it.pts[d.handle] = { t: it.pts[d.handle].t, p: pt.p };
      if(d.handle === 1) it.pts[1].t = pt.t;
    } else {
      it.pts[d.handle] = pt; if(it.type === 'avwap') this.avFix(it);
      if(it.type === 'pos' && d.handle === 0){ const dp = pt.p - d.orig[0].p; it.pts[1].p = d.orig[1].p + dp; it.pts[2].p = d.orig[2].p + dp }
    }
  }
  onUp(){ this._erase = false; const d = this.drag; if(!d) return; this.drag = null; if(d.moved) this.save(); else { if(!d.group || d.group.length) this.unsnap(); if(d.group) this.setSel([d.item]) } }
  onDbl(e){ if(this.draft && this.draft.type === 'ewchk' && this.endDraft()){ e.stopPropagation(); e.preventDefault(); return }
    const {x, y} = this.pos(e); const hit = this.hitTest(x, y);
    if(!hit) return; e.stopPropagation(); e.preventDefault();
    if(hit.item.type === 'text') this.askText(t => { if(t){ this.snapshot(); hit.item.text = t; this.save() } }, hit.item.text);
    else { if(!this.sels().includes(hit.item)) this.setSel([hit.item]); this.settings(hit.item) } }
  finishDraft(){
    const d = this.draft; this.draft = null;
    if(d.type === 'zoom'){ this.zoomTo(d); this.app && this.app.setTool('cross'); return }
    if(d.type === 'measure'){ this.measure = d; setTimeout(() => { if(this.measure === d) this.measure = null }, 8000); this.app && this.app.setTool('cross'); return }
    if(d.type === 'pos'){ const e = d.pts[0].p, s = d.pts[1].p; d.pts[2] = { t: d.pts[1].t, p: e + 2*(e - s) } }
    if(d._of){ const it = this.items.find(x => x.id === d._of); if(it){ this.snapshot(); it.pts = d.pts; this.save(); this.setSel([it]) } this.app && this.app.setTool('cross'); return }
    if(d.type === 'ewchk') this.items.forEach(x => { if(x.type === 'ewchk') x.fd = 1 });   /* 새로 그리면 먼저 그린 검산기의 카드는 접어요 */
    this.add(d);
  }
  /* 파동 검산기: 지나간 봉이면서 앞 점보다 오른쪽인 곳에만 찍어요. 아니면 알려 주고 그 점은 넘겨요 (같은 자리를 한 번 더 누른 것은 조용히) */
  offPt(pt){ const d = this.draft, c = this.bars(); if(!pt || !(d ? d.type === 'ewchk' : this.app && this.app.tool === 'ewchk')) return false; const q = d && d.pts.length > 1 ? d.pts[d.pts.length - 2] : null;
    if(pt.t > c[c.length - 1].time) LC.toast('아직 오지 않은 시간이에요. 지나간 봉을 누르세요', 'alert'); else if(!q || pt.t > q.t) return false;
    else if(Math.hypot(this.tToX(pt.t) - this.tToX(q.t), this.pToY(pt.p) - this.pToY(q.p)) >= 8) LC.toast('앞 점보다 오른쪽 봉을 누르세요', 'alert'); return true }
  need(d){ return d.type === 'ewchk' ? d._to || LC.waveChk.maxPts(d) : NEED[d.type] || 2 }
  draftHint(){ const d = this.draft; if(d && d.type === 'ewchk' && this.app) this.app.hint(LC.waveChk.hint(d.pts.length - 1, this.app.isPhone)) }
  /* 점을 다 채우기 전에 끝내기 (Enter · 두 번 누르기 · 휴대폰 "끝내기"). 파동 검산기만 되고, 점이 3개보다 적으면 끝내지 않아요 */
  endDraft(){ const d = this.draft; if(!d || d.type !== 'ewchk' || d._to) return false; const p = d.pts.slice(0, -1), same = (a, b) => Math.hypot(this.tToX(a.t) - this.tToX(b.t), this.pToY(a.p) - this.pToY(b.p)) < 8;
    while(p.length > 1 && same(p[p.length - 1], p[p.length - 2])) p.pop(); if(p.length < 3){ LC.toast('점을 3개 이상 찍으면 검산해요', 'alert'); d.pts = [...p, { ...p[p.length - 1] }]; this.draftHint(); return true }
    d.pts = p; this.finishDraft(); return true }
  /* 이미 그린 파동 검산기에 다음 점 하나 이어 찍기 */
  extend(it){ if(!this.items.includes(it) || !this.app) return; this.app.setActive(this.v); this.app.setTool('ewchk'); this.setSel([]); this.draft = { ...it, _of: it.id, _to: it.pts.length + 1, pts: [...it.pts.map(q => ({ ...q })), { ...it.pts[it.pts.length - 1] }] }; this.draftHint(); this.poke() }
  add(it){
    this.snapshot(); it.id = it.id || uid(); Object.assign(it, { ...defOf(it.type), ...it }); if(it.type === 'avwap') this.avFix(it);
    this.items.push(it); this.sel = it; this.msel = null; this.save(); this.updateBar();
    if(this.app && !this.app.keepTool) this.app.setTool('cross');
  }
  askText(cb, cur = ''){
    LC.modal('글자 넣기', `<input class="inp" id="txtIn" maxlength="120" value="${LC.esc(cur)}" placeholder="차트에 적을 글자"><div class="row-end"><button class="btn pri" id="txtOk">넣기</button></div>`, (mb, close) => {
      const i = mb.querySelector('#txtIn'); i.focus();
      const ok = () => { const v = i.value.trim(); close(); cb(v) };
      mb.querySelector('#txtOk').onclick = ok; i.onkeydown = e => { if(e.key === 'Enter') ok() };
    });
  }

  /* 선택된 개체 도구 막대: 끌어서 옮길 수 있고, 색·굵기·선 모양·설정·잠금·지우기·더보기 */
  remember(it){ const all = LC.store.get('drawDef', {}) || {}; all[it.type] = { color:it.color, width:it.width, dash:it.dash, ...(it.type === 'text' ? { size:it.size } : {}) }; LC.store.set('drawDef', all) }
  change(it, f, ok){ const L = this.msel && this.msel.includes(it) ? this.sels() : [it]; if(!this._chg || this._chg !== it){ this.snapshot(); this._chg = it; clearTimeout(this._chgT) } this._chgT = setTimeout(() => this._chg = null, 1200); L.forEach(x => { if(!ok || ok(x)) f(x) }); this.save(); this.remember(it) }
  placeBar(){ const b = this.bar, pos = LC.store.get('selBarPos', null), W = this.v.box.clientWidth, H = this.v.box.clientHeight;
    if(pos){ b.style.right = 'auto'; b.style.left = Math.max(4, Math.min(W - b.offsetWidth - 4, pos.x)) + 'px'; b.style.top = Math.max(4, Math.min(H - b.offsetHeight - 4, pos.y)) + 'px' }
    else { b.style.left = 'auto'; b.style.right = '74px'; b.style.top = '8px' } }
  updateBar(){
    const it = this.sel, L = this.sels(), many = L.length > 1, allLock = L.length && L.every(x => x.locked), slim = !many && it && (it.type === 'ewchk' || it.type === 'pos') && this.app && this.app.isPhone;   /* slim: 단추가 더 있는 도구. 휴대폰에서는 자리가 모자라서 선 모양을 설정 창에만 둬요 */
    if(!it || !this.items.includes(it)){ this.bar.style.display = 'none'; document.querySelectorAll('.cpop.for-draw').forEach(p => p.close ? p.close() : p.remove()); return }
    const txt = it.type === 'text', W = it.width || 1.5, Dd = +it.dash || 0, bs = ['solid','dotted','dashed','dashed'][Dd];
    this.bar.style.display = 'flex';
    this.bar.innerHTML = `<span class="sb-grip" title="끌어서 옮기기 (두 번 누르면 제자리)">${BI.grip}</span><span class="sb-name">${many ? `${L.length}개 고름` : NAMES[it.type] || ''}</span><span class="sb-sep"></span>
      <button data-a="color" title="${many ? '색 (고른 것 모두)' : '색'}">${txt ? BI.T : BI.pen}<i class="sb-cu" style="background:${LC.esc(it.color)}"></i></button>
      ${txt ? `<button data-a="size" class="sb-w" title="글자 크기"><span class="sb-px num">${+it.size || 13}px</span></button>`
        : `<button data-a="width" class="sb-w" title="선 굵기"><i class="sb-ln" style="border-top-width:${Math.max(1, Math.round(W))}px"></i><span class="sb-px num">${W}px</span></button>
      ${slim ? '' : `<button data-a="dash" class="sb-w" title="선 모양: ${DASH_N[Dd]}"><i class="sb-ln wide" style="border-top-style:${bs}"></i></button>`}`}
      ${!many && it.type === 'pos' && LC.journal ? `<span class="sb-sep"></span><button data-a="jr" class="sb-jr ${it.jid ? 'on' : ''}" title="매매 일지에 기록 (진입·손절·목표가 채워져요)">${BI.book}<span class="sb-px">${it.jid ? '일지 ✓' : '일지'}</span></button>` : ''}
      ${!many && it.type === 'pos' && LC.plan ? `<button data-a="plan" class="sb-jr sb-plan" title="진입 계획: 수량·증거금·수수료 뺀 손익비·청산가, 알림 3개 걸기"><span class="sb-px">계획</span></button>` : ''}
      ${!many && it.type === 'ewchk' ? `<span class="sb-sep"></span>${it.pts.length < LC.waveChk.maxPts(it) ? `<button data-a="wnext" class="sb-jr" title="다음 점 이어 찍기"><span class="sb-px">${it.pts.length}번 점</span></button>` : ''}<button data-a="winfo" class="sb-jr sb-plan" title="규칙 · 확인 가격 · 무효 가격 · 목표 자세히 보기"><span class="sb-px">검산</span></button>` : ''}
      <span class="sb-sep"></span>
      <button data-a="set" title="${many ? '설정 (고른 것 모두에 적용)' : '설정'}">${BI.gear}</button>
      <button data-a="lock" class="${allLock ? 'on' : ''}" title="${allLock ? '잠금 풀기' : '잠그기 (움직이지 않게)'}">${allLock ? BI.lock : BI.unlock}</button>
      <button data-a="del" title="${many ? '고른 것 모두 지우기 (Delete)' : '지우기 (Delete)'}">${BI.trash}</button>
      <button data-a="more" title="더 보기">${BI.more}</button>`;
    this.placeBar();
    this.bar.onmousedown = e => e.stopPropagation();
    this.bar.onpointerdown = e => { e.stopPropagation(); const g = e.target.closest('.sb-grip'); if(!g) return; e.preventDefault();
      const br = this.v.box.getBoundingClientRect(), r0 = this.bar.getBoundingClientRect(), dx = e.clientX - r0.left, dy = e.clientY - r0.top;
      const mv = ev => { LC.store.set('selBarPos', { x: ev.clientX - br.left - dx, y: ev.clientY - br.top - dy }); this.placeBar() };
      const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up) };
      addEventListener('pointermove', mv); addEventListener('pointerup', up) };
    this.bar.ondblclick = e => { if(e.target.closest('.sb-grip')){ LC.store.set('selBarPos', null); this.placeBar() } };
    this.bar.onclick = e => { const b = e.target.closest('button'); if(!b) return; const r = b.getBoundingClientRect(), a = b.dataset.a;
      if(a === 'color'){ const open = document.querySelector('.cpop.for-draw'); if(open){ open.close(); return }
        const pop = LC.color.pick(b, it.color, v => { this.change(it, x => x.color = v); b.querySelector('.sb-cu').style.background = v }); pop.classList.add('for-draw') }
      else if(a === 'width') LC.ctxMenu(r.left, r.bottom + 4, WIDTHS.map(w => [`${w === W ? '✓ ' : '　'}${w}px`, () => { this.change(it, x => x.width = w, x => x.type !== 'text'); this.updateBar() }]));
      else if(a === 'dash') LC.ctxMenu(r.left, r.bottom + 4, DASH_N.map((n, k) => [`${k === Dd ? '✓ ' : '　'}${n}`, () => { this.change(it, x => x.dash = k, x => x.type !== 'text'); this.updateBar() }]));
      else if(a === 'size') LC.ctxMenu(r.left, r.bottom + 4, SIZES.map(z => [`${z === (it.size || 13) ? '✓ ' : '　'}${z}px`, () => { this.change(it, x => x.size = z, x => x.type === 'text'); this.updateBar() }]));
      else if(a === 'set') this.settings(it);
      else if(a === 'jr') LC.journal.fromPos(it, this.v);
      else if(a === 'plan') LC.plan.open(it, this);
      else if(a === 'winfo') LC.waveChk.detail(it, this.v);
      else if(a === 'wnext') this.extend(it);
      else if(a === 'lock'){ const S = this.sels(), on = !S.every(x => x.locked); S.forEach(x => x.locked = on); this.save(); this.updateBar() }
      else if(a === 'del') this.removeMany(this.sels());
      else if(a === 'more' && many){ const S = this.sels(); LC.ctxMenu(r.right - 190, r.bottom + 4, [['복사 (Ctrl+C)', () => this.copy()], ['복제', () => this.insert(this.copies(S, 5 * this.tfSec(), 1))], ['맨 앞으로', () => this.order(S, 1)], ['맨 뒤로', () => this.order(S, -1)],
        ['숨기기', () => { S.forEach(x => x.hidden = true); this.save(); this.setSel([]) }], '-', ['작도 목록…', () => this.listModal()], ['이 종목 작도 모두 지우기', () => this.clear()]]) }
      else if(a === 'more') LC.ctxMenu(r.right - 190, r.bottom + 4, [...(ALARM.includes(it.type) ? [[it.alarm && !it.alarmFired ? '🔔 알림 끄기' : '🔔 가격이 닿으면 알림', () => { const on = !(it.alarm && !it.alarmFired); this.change(it, x => { x.alarm = on; x.alarmFired = false });
          LC.toast(on ? '켰어요. 가격이 이 선을 넘으면 한 번 소리와 함께 알려요 (추세선은 오른쪽으로 이어서 봐요)' : '알림을 껐어요', 'ok') }], '-'] : []), ...(it.type === 'fib' ? [['0과 1 자리 바꾸기', () => this.change(it, x => { x.o01 = !x.o01 }, x => x.type === 'fib')]] : []), ['복사 (Ctrl+C)', () => this.copy()], ['복제', () => this.clone(it)], ['맨 앞으로', () => this.order(it, 1)], ['맨 뒤로', () => this.order(it, -1)],
        ['숨기기', () => { it.hidden = true; this.save(); this.setSel([]) }], '-', ['작도 목록…', () => this.listModal()], ['이 종목 작도 모두 지우기', () => this.clear()]]);
    };
  }
  clone(it){ this.insert(this.copies([it], 5 * this.tfSec(), 1)) }
  order(it, d){ const L = Array.isArray(it) ? it : [it]; this.snapshot(); const rest = this.items.filter(x => !L.includes(x)); this.items = d > 0 ? rest.concat(L) : L.concat(rest); this.save() }
  /* 확대 도구: 끌어서 고른 시간만큼 크게. 축소 버튼은 바로 전 화면으로 돌아가요 */
  zoomTo(d){ const ts = this.v.chart.timeScale(), a = this.tToL(d.pts[0].t), b = this.tToL(d.pts[1].t); if(a == null || b == null || Math.abs(b - a) < 3) return;
    (this.v.zoomStack = this.v.zoomStack || []).push(ts.getVisibleLogicalRange()); ts.setVisibleLogicalRange({ from:Math.min(a, b), to:Math.max(a, b) }) }
  zoomOut(){ const ts = this.v.chart.timeScale(), z = this.v.zoomStack && this.v.zoomStack.pop();
    if(z) return ts.setVisibleLogicalRange(z); const r = ts.getVisibleLogicalRange(); if(r){ const w = r.to - r.from; ts.setVisibleLogicalRange({ from:r.from - w/2, to:r.to + w/2 }) } }

  /* 작도 설정 창: 모양 / 좌표 (바꾸면 바로 보여요, 취소하면 되돌려요) */
  settings(it){
    const C = LC.color, snap = JSON.stringify(it), prec = this.v.prec, txt = it.type === 'text', W = it.width || 1.5, Dd = +it.dash || 0;
    /* 함께 바꾸기: 이것만 · 고른 것 · 이 종목 같은 종류 · 모든 종목 같은 종류. 이 창에서 바꾼 모양 항목만 옮겨 가요 */
    const L = this.sels(), many = L.length > 1 && L.includes(it), nm = NAMES[it.type] || '작도', same = this.items.filter(x => x.type === it.type), nAll = same.length + this.otherCount(it.type);
    const SC = LC.store.get('dsScope', {}) || {}; let scope = many ? 'sel' : SC[it.type] === 'sym' && same.length > 1 ? 'sym' : 'one';
    const scOpts = [['one', '이것만'], ...(many ? [['sel', `고른 ${L.length}개`]] : []), ...(same.length > 1 ? [['sym', `이 종목 ${nm} ${same.length}개`]] : []), ...(nAll > same.length ? [['all', `모든 종목 ${nm} ${nAll}개`]] : [])];
    const hook = {};
    const PN = it.type === 'pos' ? ['진입','손절','목표'] : it.type === 'xabcd' ? ['X','A','B','C','D'] : it.type === 'ew5' || it.type === 'ewchk' ? ['0','1','2','3','4','5'] : it.type === 'ewabc' ? ['0','A','B','C'] : it.type === 'pfork' ? ['시작점','위 점','아래 점'] : it.type === 'avwap' ? ['기준 봉'] : it.type === 'channel' ? ['점 1','점 2','폭'] : it.type === 'fibext' ? ['A (시작)','B (끝)','C (되돌림)'] : it.pts.length > 1 ? ['시작','끝'] : ['가격'];
    const tstr = t => new Date(t * 1000).toLocaleString('ko-KR', { timeZone:'Asia/Seoul', hour12:false, month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit' });
    const html = `<div class="sub-tabs st-tabs"><button data-t="0" class="on">모양</button>${it.type === 'vline' || it.type === 'brush' ? '' : '<button data-t="1">좌표</button>'}</div>
      <div class="st-pane ds" data-t="0">
        ${scOpts.length > 1 ? `<h6>함께 바꾸기</h6><div class="seg" id="dsScope" role="radiogroup">${scOpts.map(([k, t]) => `<button type="button" role="radio" data-s="${k}" class="${k === scope ? 'on' : ''}" aria-checked="${k === scope}">${LC.esc(t)}</button>`).join('')}</div><p class="ds-note" id="dsNote" hidden></p>` : ''}
        ${it.type === 'ewchk' ? LC.waveChk.optHtml(it) : ''}<h6>${txt ? '글자' : '선'}</h6>
        <div class="srow"><label>색</label><span class="sctl">${C.colorField('dc', it.color)}</span></div>
        ${txt ? `<div class="srow"><label>글자</label><span class="sctl"><input class="inp" id="dsTxt" maxlength="120" value="${LC.esc(it.text || '')}"></span></div>
          <div class="srow"><label>글자 크기</label><span class="sctl"><select id="dsSize">${SIZES.map(z => `<option ${z === (it.size || 13) ? 'selected' : ''}>${z}</option>`).join('')}</select></span></div>
          <div class="srow"><label><input type="checkbox" id="dsBg" ${it.noBg ? '' : 'checked'}> 글자 뒤 배경</label></div>`
        : `<div class="srow"><label>굵기 · 모양</label><span class="sctl"><select id="dsW" title="굵기">${WIDTHS.map(w => `<option value="${w}" ${w === W ? 'selected' : ''}>${w}px</option>`).join('')}</select>
            <select id="dsD" title="선 모양">${DASH_N.map((n, k) => `<option value="${k}" ${k === Dd ? 'selected' : ''}>${n}</option>`).join('')}</select></span></div>`}
        ${FILLED.includes(it.type) ? `<h6>채우기</h6><div class="srow"><label>진하기</label><span class="sctl"><input type="range" id="dsF" min="0" max="60" value="${Math.round((it.fill != null ? it.fill : .12) * 100)}"><b class="num" id="dsFv">${Math.round((it.fill != null ? it.fill : .12) * 100)}%</b></span></div>` : ''}
        ${!txt && it.type !== 'alert' ? `<h6>메모</h6><div class="srow"><label>선 옆 글</label><span class="sctl"><input class="inp" id="dsMemo" maxlength="60" value="${LC.esc(it.note || '')}" placeholder="비우면 안 보여요"></span></div>` : ''}
        ${['hline','hray'].includes(it.type) ? `<h6>이름표</h6><div class="srow"><label><input type="checkbox" id="dsLab" ${it.noLabel ? '' : 'checked'}> 오른쪽에 가격 표시</label></div>` : ''}
        ${it.type === 'pos' ? (() => { const rc = Object.assign({ acct:'', pct:1 }, LC.store.get('riskCfg', {})); return `<h6>위험 계산</h6>
          <div class="srow"><label>내 계좌 (USDT)</label><span class="sctl"><input class="inp num" type="number" step="any" min="0" id="dsAc" value="${rc.acct || ''}" placeholder="예: 5000"></span></div>
          <div class="srow"><label>한 번에 잃어도 되는 %</label><span class="sctl"><input class="inp num" type="number" step="any" min="0" id="dsRk" value="${rc.pct || 1}"></span></div>
          <p class="muted" style="margin:6px 0 0">넣어 두면 진입 이름표에 손절 폭에 맞춘 권장 규모가 보여요.</p>` })() : ''}
      </div>
      <div class="st-pane ds" data-t="1" hidden>${it.pts.map((p, i) => `<div class="srow"><label>${PN[i] || '점 ' + (i+1)}${it.type === 'hline' || it.type === 'alert' ? '' : `<small class="dim"> ${tstr(p.t)}</small>`}</label>
        <span class="sctl"><input class="inp num" type="number" step="any" data-pi="${i}" value="${+p.p.toFixed(prec)}"></span></div>`).join('')}</div>
      <div class="row-end"><button class="btn ghost" id="dsDef">이 모양을 기본으로</button><span class="sp"></span><button class="btn" id="dsCancel">취소</button><button class="btn pri" id="dsOk">확인</button></div>`;
    let ok = false; this.snapshot();
    LC.modal((NAMES[it.type] || '작도') + ' 설정', html, (mb, close) => { mb.parentNode.classList.add('sdlg');
      mb.querySelector('.st-tabs').onclick = e => { const b = e.target.closest('button'); if(!b) return;
        mb.querySelectorAll('.st-tabs button').forEach(x => x.classList.toggle('on', x === b)); mb.querySelectorAll('.st-pane').forEach(p => p.hidden = p.dataset.t !== b.dataset.t) };
      const q = s => mb.querySelector(s);
      const o0 = JSON.parse(snap); let tg = [], tgo = [];
      /* 비어 있는 값은 기본값으로 보고 견줘요 (창을 열기만 해도 1.5px·12%가 채워져서 바뀐 걸로 치면 안 돼요) */
      const DEFV = { width:1.5, dash:0, fill:.12, size:13, noBg:false, noLabel:false }, nv = (k, x) => x == null ? DEFV[k] : x;
      const changed = () => STY.filter(k => JSON.stringify(nv(k, it[k])) !== JSON.stringify(nv(k, o0[k])));
      const pick = s => s === 'sel' ? L.filter(x => x !== it && this.items.includes(x)) : s === 'sym' || s === 'all' ? this.items.filter(x => x !== it && x.type === it.type) : [];
      const restore = () => tg.forEach((x, i) => setSty(x, tgo[i], STY));
      const spread = () => { restore(); tg = pick(scope); tgo = tg.map(getSty); const ch = changed(); tg.forEach(x => setSty(x, it, ch.filter(k => styFits(k, x)))) };
      const note = () => { const el = q('#dsNote'); if(!el) return;
        el.textContent = scope === 'one' ? '' : scope === 'all' ? `확인을 누르면 다른 종목에 그려 둔 ${nm}에도 바꾼 항목이 들어가요 (모두 ${nAll}개). 다른 종목 것은 Ctrl+Z로 되돌릴 수 없어요.`
          : `${scope === 'sel' ? `고른 ${L.length}개` : `이 종목 ${nm} ${same.length}개`}가 같이 바뀌어요. 바꾼 항목만 옮겨 가고, 안 건드린 색·굵기는 각자 그대로예요.`; el.hidden = !el.textContent };
      const sc = q('#dsScope'); if(sc) sc.onclick = e => { const b = e.target.closest('[data-s]'); if(!b) return; scope = b.dataset.s;
        sc.querySelectorAll('[data-s]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b) }); spread(); this.save(); note() };
      note();
      hook.restore = restore;
      hook.done = () => { if(scope !== 'sel'){ const S2 = LC.store.get('dsScope', {}) || {}; S2[it.type] = scope === 'one' ? 'one' : 'sym'; LC.store.set('dsScope', S2) }
        const ch = changed(); if(scope === 'all' && ch.length){ const n = this.spreadOthers(it, ch); LC.toast(`이 종목 ${tg.length + 1}개${n ? `, 다른 종목 ${n}개` : ''}의 ${nm} 모양을 바꿨어요`, 'ok') } };
      const read = () => { it.color = C.readColor(q('[data-ck="dc"]'));
        if(txt){ it.text = q('#dsTxt').value; it.size = +q('#dsSize').value; it.noBg = !q('#dsBg').checked }
        else { it.width = +q('#dsW').value; it.dash = +q('#dsD').value }
        if(q('#dsF')){ it.fill = q('#dsF').value / 100; q('#dsFv').textContent = q('#dsF').value + '%' }
        if(q('#dsLab')) it.noLabel = !q('#dsLab').checked; if(it.type === 'ewchk') LC.waveChk.optRead(it, q);
        if(q('#dsMemo')){ const m = q('#dsMemo').value.trim(); if(m) it.note = m; else delete it.note }
        if(q('#dsAc')) LC.store.set('riskCfg', { acct: parseFloat(q('#dsAc').value) || null, pct: parseFloat(q('#dsRk').value) || 1 });
        mb.querySelectorAll('[data-pi]').forEach(el => { const v = parseFloat(el.value); if(isFinite(v) && v > 0){ const i = +el.dataset.pi; it.pts[i].p = v;
          if(it.type === 'alert' && Math.abs(v - JSON.parse(snap).pts[i].p) > 1e-12){ it.fired = false; it.id = null; delete it.dir } } });
        spread(); this.save(); this.updateBar() };
      mb.addEventListener('input', read); mb.addEventListener('change', read);
      q('#dsDef').onclick = () => { read(); this.remember(it); q('#dsDef').textContent = '기본으로 저장했어요' };
      q('#dsCancel').onclick = close; q('#dsOk').onclick = () => { ok = true; close() };
    }, 'mid', () => { document.querySelectorAll('.cpop').forEach(x => x.remove()); if(it.type === 'ewchk') LC.waveChk.optEnd(ok);
      if(!ok){ hook.restore && hook.restore(); const o = JSON.parse(snap); Object.keys(it).forEach(k => delete it[k]); Object.assign(it, o); this.unsnap(); this.save(); this.updateBar() }
      else hook.done && hook.done() });
  }
  /* 작도 목록: 이 종목에 그린 것들을 한눈에 (숨기기·잠그기·지우기) */
  listModal(){
    const prec = this.v.prec;
    const body = () => this.items.length ? this.items.map(it => `<div class="dl-row ${it.hidden ? 'off' : ''}" data-i="${LC.esc(it.id)}"><i class="dl-c" style="background:${LC.esc(it.color)}"></i>
        <span class="dl-n">${NAMES[it.type] || it.type}${it.type === 'text' ? ` <small class="dim">${LC.esc((it.text || '').slice(0, 20))}</small>` : it.note ? ` <small class="dim">${LC.esc(String(it.note).slice(0, 20))}</small>` : ''}</span><span class="dl-p num dim">${LC.fmtN(it.pts[0].p, prec)}</span>
        <button data-a="eye" title="${it.hidden ? '보이기' : '숨기기'}">${it.hidden ? BI.eyeOff : BI.eye}</button><button data-a="lock" class="${it.locked ? 'on' : ''}" title="잠그기">${it.locked ? BI.lock : BI.unlock}</button><button data-a="del" title="지우기">${BI.trash}</button></div>`).reverse().join('')
      : '<div class="empty">이 종목에 그린 게 없어요</div>';
    LC.modal(`작도 목록 · ${this.v.sym}`, `<div class="dl">${body()}</div><div class="row-end"><button class="btn" id="dlShow">모두 보이기</button><button class="btn" id="dlUndo">되돌리기</button></div>`, mb => {
      const L = mb.querySelector('.dl'), re = () => { L.innerHTML = body() };
      L.onclick = e => { const r = e.target.closest('.dl-row'); if(!r) return; const it = this.items.find(x => x.id === r.dataset.i), a = (e.target.closest('button') || {}).dataset?.a; if(!it) return re();
        if(a === 'eye'){ it.hidden = !it.hidden; this.save(); if(it.hidden) this.setSel(this.sels().filter(x => x !== it)) }
        else if(a === 'lock'){ it.locked = !it.locked; this.save() }
        else if(a === 'del') this.remove(it);
        else if(!it.hidden){ this.setSel([it]); this.app && this.app.setTool('cross') }
        this.updateBar(); re() };
      mb.querySelector('#dlShow').onclick = () => { this.items.forEach(i => i.hidden = false); this.save(); re() };
      mb.querySelector('#dlUndo').onclick = () => { this.undo(); re() };
    });
  }

  /* 맞춤 검사 */
  hitTest(x, y, touch){
    if((this.app && this.app.drawHidden) || (!this.v.loadedSym && !this.v.replay)) return null;
    const A = this.area();
    const segD = (px, py, x1, y1, x2, y2) => { const dx = x2-x1, dy = y2-y1; const L = dx*dx+dy*dy; let t = L ? ((px-x1)*dx+(py-y1)*dy)/L : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(px-x1-t*dx, py-y1-t*dy) };
    const S = this.sels(), list = [...S.slice().reverse(), ...this.items.filter(i => !S.includes(i)).reverse()];
    for(const it of list){
      if(it.hidden) continue;
      const P = this.ptsOf(it).map(p => ({x: this.tToX(p.t), y: this.pToY(p.p)}));
      if(P.some(p => p.x == null || p.y == null)) continue;
      const TOL = touch ? Math.max(11, (it.width || 1.5) / 2 + 9) : Math.max(6, (it.width || 1.5) / 2 + 4);   /* 손가락은 조금 넉넉하게 */
      if(S.includes(it) && it.type !== 'brush') for(let i=0;i<P.length;i++) if(Math.hypot(P[i].x-x, P[i].y-y) < (touch ? 16 : 8)) return {item:it, handle:i};
      const [a, b] = P; let hit = false;
      switch(it.type){
        case 'trend': case 'measure': case 'arrow': hit = segD(x,y,a.x,a.y,b.x,b.y) < TOL; break;
        case 'ellipse': { const cx = (a.x+b.x)/2, cy = (a.y+b.y)/2, rx = Math.abs(b.x-a.x)/2 || 1, ry = Math.abs(b.y-a.y)/2 || 1; hit = ((x-cx)/(rx+TOL))**2 + ((y-cy)/(ry+TOL))**2 <= 1; break }
        case 'prange': { const l = Math.min(a.x,b.x), r = Math.max(a.x,b.x, l+30); hit = x>=l-TOL && x<=r+TOL && y>=Math.min(a.y,b.y)-TOL && y<=Math.max(a.y,b.y)+TOL; break }
        case 'channel': { const c = P[2] || b, k = (b.y-a.y)/((b.x-a.x)||1e-9), dy = c.y - (a.y + k*(c.x-a.x));
          hit = segD(x,y,a.x,a.y,b.x,b.y) < TOL || segD(x,y,a.x,a.y+dy,b.x,b.y+dy) < TOL || segD(x,y,a.x,a.y+dy/2,b.x,b.y+dy/2) < TOL; break }
        case 'xabcd': case 'ew5': case 'ewabc': case 'ewchk': case 'brush': for(let i = 1; i < P.length; i++) if(segD(x,y,P[i-1].x,P[i-1].y,P[i].x,P[i].y) < TOL){ hit = true; break } break;
        case 'pfork': { const c = P[2]; hit = segD(x,y,a.x,a.y,b.x,b.y) < TOL; if(!c || hit) break; hit = this.pforkLines(a, b, c, A).some(L => segD(x,y,L[0],L[1],L[2],L[3]) < TOL) || segD(x,y,b.x,b.y,c.x,c.y) < TOL; break }
        case 'avwap': { if(x < a.x - TOL) break; const t = this.xToT(x); if(t == null) break; const k = this.avIdx(t), w = k < 0 ? null : this.avAt(it, k), yy = w == null ? null : this.pToY(w); hit = yy != null && Math.abs(y - yy) < TOL; break }
        case 'ray': { const k = (b.y-a.y)/((b.x-a.x)||1e-9); const ex = b.x >= a.x ? A.w : 0; hit = segD(x,y,a.x,a.y,ex,a.y+k*(ex-a.x)) < TOL; break }
        case 'ext': { const k = (b.y-a.y)/((b.x-a.x)||1e-9); hit = segD(x,y,0,a.y-k*a.x,A.w,a.y+k*(A.w-a.x)) < TOL; break }
        case 'hline': case 'alert': hit = Math.abs(y-a.y) < TOL; break;
        case 'hray': hit = Math.abs(y-a.y) < TOL && x >= a.x - TOL; break;
        case 'vline': hit = Math.abs(x-a.x) < TOL; break;
        case 'rect': { const l = Math.min(a.x,b.x), r = Math.max(a.x,b.x), t = Math.min(a.y,b.y), bo = Math.max(a.y,b.y); hit = x>=l-TOL && x<=r+TOL && y>=t-TOL && y<=bo+TOL; break }
        case 'fibext': { const c = P[2]; if(segD(x,y,a.x,a.y,b.x,b.y) < TOL || (c && segD(x,y,b.x,b.y,c.x,c.y) < TOL)) { hit = true; break } if(!c) break; const d = it.pts[1].p - it.pts[0].p;
          hit = x >= c.x-TOL && FIBX.some(f => Math.abs(y - this.pToY(it.pts[2].p + d*f)) < TOL); break }
        case 'fib': { const l = Math.min(a.x,b.x), [p0, p1] = fibEnds(it); hit = x >= l-TOL && FIB.some(f => Math.abs(y - this.pToY(p0 + (p1-p0)*f)) < TOL); break }
        case 'pos': { const c = P[2]; const l = Math.min(a.x,b.x), r = Math.max(a.x,b.x); const ys = [a.y,b.y,c.y]; hit = x>=l && x<=r && y>=Math.min(...ys)-TOL && y<=Math.max(...ys)+TOL; break }
        case 'text': { const fs = it.size || 13; this.ctx.font = fs + 'px  "Noto Sans KR", sans-serif'; const w = this.ctx.measureText(it.text||'').width; hit = x>=a.x-4 && x<=a.x+w+8 && y>=a.y-fs-5 && y<=a.y+6; break }
      }
      if(hit) return {item:it, handle:null};
    }
    return null;
  }

  /* 그리기 */
  render(){
    const cv = this.cv, ctx = this.ctx, dpr = window.devicePixelRatio || 1;
    const W = this.boxW(), H = this.boxH();
    if(cv.width !== Math.round(W*dpr) || cv.height !== Math.round(H*dpr)){ cv.width = Math.round(W*dpr); cv.height = Math.round(H*dpr); cv.style.width = W+'px'; cv.style.height = H+'px'; this._ink = false }
    ctx.setTransform(dpr,0,0,dpr,0,0); if(this._ink){ ctx.clearRect(0,0,W,H); this._ink = false }
    if(!this.bars().length) return;
    /* 분봉·종목을 바꿔 새 봉을 받는 동안은 그리지 않아요. 예전 봉에 새 분봉 간격을 섞어 계산하면 오른쪽(미래)으로 뻗은 박스가 잠깐 찌그러져 보여요 */
    if(!this.v.loadedSym && !this.v.replay) return;
    const A = this.area();
    ctx.save(); ctx.beginPath(); ctx.rect(0,0,A.w,A.h); ctx.clip();
    if(this.v.bubbles) this.v.bubbles.draw(ctx, this, A);
    (LC.overlays || []).forEach(o => { try{ o.draw(ctx, this, A) }catch(e){} });
    const hidden = this.app && this.app.drawHidden;
    const noAl = LC.chartStyle && LC.chartStyle.user.alertLines === false;   /* 차트 설정 → 알림 → 알림 선 보이기 */
    const list = hidden ? [] : this.items.filter(i => !i.hidden && !(noAl && i.type === 'alert'));
    if(this.draft){ const k = list.findIndex(i => this.draft._of && i.id === this.draft._of); if(k >= 0) list.splice(k, 1); list.push(this.draft) }
    if(this.measure) list.push(this.measure);
    this._nr = [];   /* 이번 화면에 놓인 메모 자리 (서로 겹치면 위아래로 비켜요) */
    for(const it of list) this.drawItem(ctx, it, A);
    ctx.restore();
    (hidden ? [] : this.sels()).filter(s => s.type !== 'brush').forEach(s => { const col = LC.color.parseColor(s.color).hex, r = s === this.sel ? 5 : 4;
      this.ptsOf(s).forEach(q => { const px = this.tToX(q.t), py = this.pToY(q.p); if(px == null || py == null) return; ctx.setLineDash([]); ctx.beginPath(); ctx.arc(px, py, r, 0, 7); ctx.fillStyle = '#0b0c0f'; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = col; ctx.stroke() }) });
    (LC.overlaysTop || []).forEach(o => { try{ o.draw(ctx, this, A) }catch(e){} });
  }
  label(ctx, txt, x, y, bg, fg = '#0b0c0f', align = 'left'){
    ctx.font = '11px  "Noto Sans KR", sans-serif'; const w = ctx.measureText(txt).width + 8;
    const lx = align === 'right' ? x - w : align === 'center' ? x - w/2 : x;
    ctx.fillStyle = bg; ctx.fillRect(lx, y-9, w, 18); ctx.fillStyle = fg; ctx.textBaseline = 'middle'; ctx.fillText(txt, lx+4, y);
  }
  drawItem(ctx, it, A){
    const P = it.pts.map(p => ({x:this.tToX(p.t), y:this.pToY(p.p)}));
    if(P.some(p => p.x == null || p.y == null)) return;
    const [a, b] = P; const col = it.color || '#f0b90b'; const prec = this.v.prec;
    const lw = it.width || 1.5, dash = (DASHES[+it.dash || 0] || []).map(v => v * Math.max(1, lw * .8)), fa = it.fill != null ? it.fill : 0.12;
    ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = lw; ctx.setLineDash(dash);
    const line = (x1,y1,x2,y2) => { ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.stroke() };
    const lab = (txt, x, y, al) => { if(!it.noLabel) this.label(ctx, txt, x, y, col, '#0b0c0f', al) };
    if(it.alarm && !it.alarmFired){ ctx.save(); ctx.font = '12px sans-serif'; ctx.textBaseline = 'bottom'; ctx.fillText('🔔', a.x + 4, a.y - 4); ctx.restore() }   /* 알림 걸린 선 표시 */
    switch(it.type){
      case 'trend': line(a.x,a.y,b.x,b.y); break;
      case 'arrow': { line(a.x,a.y,b.x,b.y); const ang = Math.atan2(b.y-a.y, b.x-a.x), hl = 9 + lw*2; ctx.setLineDash([]); ctx.beginPath();
        ctx.moveTo(b.x - hl*Math.cos(ang-0.45), b.y - hl*Math.sin(ang-0.45)); ctx.lineTo(b.x, b.y); ctx.lineTo(b.x - hl*Math.cos(ang+0.45), b.y - hl*Math.sin(ang+0.45)); ctx.stroke(); break }
      case 'ellipse': { const cx = (a.x+b.x)/2, cy = (a.y+b.y)/2; ctx.beginPath(); ctx.ellipse(cx, cy, Math.abs(b.x-a.x)/2, Math.abs(b.y-a.y)/2, 0, 0, 7);
        ctx.globalAlpha = fa; ctx.fill(); ctx.globalAlpha = 1; ctx.stroke(); break }
      case 'prange': { const l = Math.min(a.x,b.x), w = Math.max(Math.abs(b.x-a.x), 30), cx = l + w/2, up = b.y < a.y, d = it.pts[1].p - it.pts[0].p;
        ctx.globalAlpha = fa; ctx.fillRect(l, Math.min(a.y,b.y), w, Math.abs(b.y-a.y)); ctx.globalAlpha = 1;
        line(l,a.y,l+w,a.y); line(l,b.y,l+w,b.y); ctx.setLineDash([]); line(cx,a.y,cx,b.y);
        ctx.beginPath(); ctx.moveTo(cx-5, b.y + (up?6:-6)); ctx.lineTo(cx, b.y); ctx.lineTo(cx+5, b.y + (up?6:-6)); ctx.stroke();
        this.label(ctx, `${d >= 0 ? '+' : ''}${LC.fmtN(d, prec)} (${LC.fmtPct(d/it.pts[0].p*100)})`, cx, b.y + (up?-13:13), col, '#0b0c0f', 'center'); break }
      case 'channel': { const c = P[2]; line(a.x,a.y,b.x,b.y); if(!c) break; const k = (b.y-a.y)/((b.x-a.x)||1e-9), dy = c.y - (a.y + k*(c.x-a.x));
        line(a.x,a.y+dy,b.x,b.y+dy); ctx.globalAlpha = fa; ctx.beginPath(); ctx.moveTo(a.x,a.y); ctx.lineTo(b.x,b.y); ctx.lineTo(b.x,b.y+dy); ctx.lineTo(a.x,a.y+dy); ctx.closePath(); ctx.fill();
        ctx.globalAlpha = .55; ctx.setLineDash([4,4]); ctx.lineWidth = 1; line(a.x,a.y+dy/2,b.x,b.y+dy/2); ctx.globalAlpha = 1; break }
      case 'xabcd': { const L = 'XABCD', pp = it.pts;
        ctx.globalAlpha = fa; [[0,1,2],[2,3,4]].forEach(tr => { if(P[tr[2]]){ ctx.beginPath(); tr.forEach((i, j) => j ? ctx.lineTo(P[i].x,P[i].y) : ctx.moveTo(P[i].x,P[i].y)); ctx.closePath(); ctx.fill() } }); ctx.globalAlpha = 1;
        ctx.beginPath(); P.forEach((p, i) => i ? ctx.lineTo(p.x,p.y) : ctx.moveTo(p.x,p.y)); ctx.stroke();
        const ratio = (i, j, m, n, txt) => { if(!P[j] || !P[n]) return; const r = Math.abs(pp[j].p - pp[i].p) / (Math.abs(pp[n].p - pp[m].p) || 1e-9);
          ctx.save(); ctx.globalAlpha = .6; ctx.setLineDash([3,3]); ctx.lineWidth = 1; line(P[j-2].x, P[j-2].y, P[j].x, P[j].y); ctx.restore();
          const a0 = P[j-2]; this.label(ctx, r.toFixed(3), (a0.x+P[j].x)/2, (a0.y+P[j].y)/2, 'rgba(19,25,34,.9)', '#e6e8ec', 'center') };
        ratio(1, 2, 0, 1); ratio(2, 3, 1, 2); ratio(3, 4, 2, 3);
        P.forEach((p, i) => { const nb = P[i+1] || P[i-1], top = !nb || p.y <= nb.y; this.label(ctx, L[i], p.x, p.y + (top ? -14 : 14), col, '#0b0c0f', 'center') }); break }
      case 'ray': { const k = (b.y-a.y)/((b.x-a.x)||1e-9); const ex = b.x >= a.x ? A.w : 0; line(a.x,a.y,ex,a.y+k*(ex-a.x)); break }
      case 'brush': { if(P.length < 2) break; ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.beginPath(); P.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.stroke(); ctx.restore(); break }
      case 'pfork': { const c = P[2]; if(!c || !b){ if(b) line(a.x,a.y,b.x,b.y); break } const [m, u, d] = this.pforkLines(a, b, c, A);
        ctx.globalAlpha = fa; ctx.beginPath(); ctx.moveTo(u[0],u[1]); ctx.lineTo(u[2],u[3]); ctx.lineTo(d[2],d[3]); ctx.lineTo(d[0],d[1]); ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1;
        line(m[0],m[1],m[2],m[3]); line(u[0],u[1],u[2],u[3]); line(d[0],d[1],d[2],d[3]);
        ctx.save(); ctx.globalAlpha = .6; ctx.setLineDash([4,4]); ctx.lineWidth = 1; line(b.x,b.y,c.x,c.y); ctx.restore(); break }
      case 'ew5': case 'ewabc': { const L = it.type === 'ew5' ? '012345' : '0ABC', v = it.pts.map(q => q.p), n = P.length, done = this.draft !== it, sel = done && this.sels().includes(it);
        ctx.beginPath(); P.forEach((p, i) => i ? ctx.lineTo(p.x,p.y) : ctx.moveTo(p.x,p.y)); ctx.stroke(); ctx.setLineDash([]);
        const len = (i, j) => Math.abs(v[j] - v[i]), rt = (x, y) => (len(x[0], x[1]) / (len(y[0], y[1]) || 1e-9)).toFixed(2);
        /* 고르면 비율도 보여요: 되돌림 = 이번 파동 ÷ 앞 파동, 3·5파·C = 1파(A) 대비 */
        const R = !sel ? {} : it.type === 'ew5' ? { 2: rt([1,2],[0,1]), 3: rt([2,3],[0,1]) + '×', 4: rt([3,4],[2,3]), 5: rt([4,5],[0,1]) + '×' } : { 2: rt([1,2],[0,1]), 3: rt([2,3],[0,1]) + '×' };
        P.forEach((p, i) => { const nb = P[i+1] || P[i-1], top = !nb || p.y <= nb.y, cy = p.y + (top ? -13 : 13);
          ctx.beginPath(); ctx.arc(p.x, cy, 8, 0, 7); ctx.fillStyle = i ? col : 'rgba(19,25,34,.9)'; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = col; ctx.stroke();
          ctx.font = '600 11px "Noto Sans KR", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = i ? '#0b0c0f' : col; ctx.fillText(L[i], p.x, cy + .5);
          if(R[i] && i < n){ ctx.font = '10px "Noto Sans KR", sans-serif'; ctx.fillStyle = col; ctx.fillText(R[i], p.x, cy + (top ? -15 : 15)) } });
        ctx.textAlign = 'left'; ctx.strokeStyle = col; ctx.lineWidth = lw;
        /* 충격파 규칙 확인 (고르면): 2파가 시작점을 넘지 않음 · 3파가 1·3·5파 중 가장 짧지 않음 · 4파가 1파 끝과 겹치지 않음 */
        if(sel && it.type === 'ew5' && n === 6){ const sg = v[1] > v[0] ? 1 : -1, bad = [];
          if(!v.every((q, i) => !i || (q - v[i-1]) * sg * (i % 2 ? 1 : -1) > 0)) bad.push('오르내림이 번갈아 가지 않아요');
          if((v[2] - v[0]) * sg <= 0) bad.push('2파가 시작점을 넘었어요'); if(len(2,3) < len(0,1) && len(2,3) < len(4,5)) bad.push('3파가 가장 짧아요'); if((v[4] - v[1]) * sg <= 0) bad.push('4파가 1파와 겹쳐요');
          const p5 = P[5], nb = P[4], top = p5.y <= nb.y; this.label(ctx, bad.length ? '⚠ ' + bad.join(' · ') : '✓ 충격파 규칙에 맞아요', p5.x, p5.y + (top ? -44 : 44), bad.length ? '#f0a33b' : 'rgba(19,25,34,.9)', bad.length ? '#0b0c0f' : '#e6e8ec', 'center') }
        break }
      case 'ewchk': LC.waveChk.paint(ctx, this, it, A); break;
      case 'avwap': { const cs = this.bars(), k = this.avIdx(it.pts[0].t); if(k < 0) break; const ts = this.v.chart.timeScale(); let pv = 0, vv = 0, w = null, on = false, lx = null, ly = null;
        ctx.beginPath(); for(let i = k; i < cs.length; i++){ const q = cs[i], tp = (q.high + q.low + q.close) / 3, vo = q.volume || 0; pv += tp * vo; vv += vo; w = vv > 0 ? pv / vv : tp;
          const x = ts.timeToCoordinate(q.time); if(x == null || x < -40) continue; const y = this.pToY(w); if(y == null) continue; if(on) ctx.lineTo(x, y); else { ctx.moveTo(x, y); on = true } lx = x; ly = y; if(x > A.w + 40) break }
        if(on) ctx.stroke(); if(lx != null && w != null && !it.noLabel) this.label(ctx, 'VWAP ' + LC.fmtN(w, prec), Math.min(lx + 6, A.w - 2), ly, col, '#0b0c0f', lx + 90 > A.w ? 'right' : 'left'); break }
      case 'ext': { const k = (b.y-a.y)/((b.x-a.x)||1e-9); line(0,a.y-k*a.x,A.w,a.y+k*(A.w-a.x)); break }
      case 'hline': line(0,a.y,A.w,a.y); lab(LC.fmtN(it.pts[0].p, prec), A.w-2, a.y, 'right'); break;
      case 'hray': line(a.x,a.y,A.w,a.y); lab(LC.fmtN(it.pts[0].p, prec), A.w-2, a.y, 'right'); break;
      case 'vline': line(a.x,0,a.x,A.h); break;
      case 'alert': { const fired = it.fired; ctx.setLineDash([6,4]); ctx.strokeStyle = fired ? '#5d6069' : col; line(0,a.y,A.w,a.y); ctx.setLineDash([]);
        this.label(ctx, (fired ? '✓ ' : '🔔 ') + LC.fmtN(it.pts[0].p, prec), A.w-2, a.y, fired ? '#5d6069' : col, '#0b0c0f', 'right'); break }
      case 'rect': { ctx.globalAlpha = fa; ctx.fillRect(Math.min(a.x,b.x), Math.min(a.y,b.y), Math.abs(b.x-a.x), Math.abs(b.y-a.y)); ctx.globalAlpha = 1;
        ctx.strokeRect(Math.min(a.x,b.x), Math.min(a.y,b.y), Math.abs(b.x-a.x), Math.abs(b.y-a.y)); break }
      case 'fibext': { const c = P[2]; ctx.setLineDash([4,3]); ctx.strokeStyle = '#8a94a6'; ctx.lineWidth = 1; line(a.x,a.y,b.x,b.y); if(c) line(b.x,b.y,c.x,c.y); ctx.setLineDash(dash); ctx.lineWidth = lw;
        [['A',a],['B',b],['C',c]].forEach(([n, q], i) => { if(!q) return; const up = i === 1 ? b.y <= a.y : i === 0 ? a.y >= b.y : c.y >= b.y; this.label(ctx, n, q.x, q.y + (up ? 14 : -14), col, '#0b0c0f', 'center') });
        if(!c) break; const d = it.pts[1].p - it.pts[0].p, l = c.x, c0 = it.pts[2].p;
        FIBX.forEach((f, i) => { const pr = c0 + d*f, y = this.pToY(pr); if(y == null) return;
          ctx.strokeStyle = FIBX_COL[i]; line(l, y, A.w, y); ctx.font = '11px "Noto Sans KR", sans-serif'; ctx.fillStyle = FIBX_COL[i]; ctx.textBaseline = 'bottom';
          ctx.fillText(`${f} (${LC.fmtN(pr, prec)})`, l + 4, y - 2) }); break }
      case 'fib': { const l = Math.min(a.x,b.x), [p0, p1] = fibEnds(it);
        ctx.setLineDash([4,3]); ctx.strokeStyle = '#5d6069'; ctx.lineWidth = 1; line(a.x,a.y,b.x,b.y); ctx.setLineDash(dash); ctx.lineWidth = lw;
        FIB.forEach((f,i) => { const pr = p0 + (p1-p0)*f; const y = this.pToY(pr); if(y == null) return;
          ctx.strokeStyle = FIB_COL[i]; line(l,y,A.w,y); ctx.font = '11px  "Noto Sans KR", sans-serif'; ctx.fillStyle = FIB_COL[i]; ctx.textBaseline = 'bottom';
          ctx.fillText(`${f} (${LC.fmtN(pr, prec)})`, l+4, y-2) }); break }
      case 'pos': { const e = it.pts[0].p, s = it.pts[1].p, t = it.pts[2] ? it.pts[2].p : e + 2*(e - s); const long = t > e;
        const c = {x:b.x, y:this.pToY(t)}; if(c.y == null) break; const l = Math.min(a.x,b.x), r = Math.max(a.x,b.x), w = Math.max(r-l, 30);
        ctx.globalAlpha = 0.18; ctx.fillStyle = '#5b9cf6'; ctx.fillRect(l, Math.min(a.y,c.y), w, Math.abs(c.y-a.y));
        ctx.fillStyle = '#f0616d'; ctx.fillRect(l, Math.min(a.y,b.y), w, Math.abs(b.y-a.y)); ctx.globalAlpha = 1;
        ctx.strokeStyle = '#e6e8ec'; ctx.lineWidth = 1; line(l,a.y,l+w,a.y);
        /* 손절·목표·진입가에 왼쪽으로 가장 최근에 닿았던 봉까지 점선 (그 가격이 예전에 어디서 막혔는지 보이게) */
        { const cs = this.bars(), t0 = Math.min(it.pts[0].t, it.pts[1].t); let k = cs.length - 1; while(k >= 0 && cs[k].time >= t0) k--;
          [[s, '#f0616d'], [t, '#5b9cf6'], [e, '#9aa4b2']].forEach(([pr, col]) => { const y = this.pToY(pr); if(y == null) return;
            /* 바로 앞 봉들이 이미 그 가격을 지나고 있으면(지금 움직임 안) 그 묶음은 건너뛰고, 그 전에 닿았던 봉을 찾아요 */
            const hit = q => q.low <= pr && q.high >= pr; let j0 = k; while(j0 >= 0 && k - j0 < 600 && hit(cs[j0])) j0--;
            for(let j = j0, n = k - j0; j >= 0 && n < 900; j--, n++){ const bj = cs[j]; if(hit(bj)){ const x = this.tToX(bj.time); if(x == null || x >= l - 2) return;
              ctx.save(); ctx.strokeStyle = col; ctx.globalAlpha = .75; ctx.lineWidth = 1; ctx.setLineDash([3, 3]); line(x, y, l, y); ctx.setLineDash([]);
              ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, 2.6, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = .9;
              ctx.font = '10px "Noto Sans KR", sans-serif'; ctx.textBaseline = 'bottom'; const lab = `${n + 1}봉 전`; if(l - x > 46){ ctx.textAlign = 'left'; ctx.fillText(lab, x + 5, y - 2) } else { ctx.textAlign = 'right'; ctx.fillText(lab, x - 5, y + 5) } ctx.restore(); return } } }) }
        const rr = Math.abs(t-e)/Math.abs(e-s || 1e-9);
        const rc = LC.store.get('riskCfg', {}), R1 = rc.acct && rc.pct ? rc.acct * rc.pct / 100 : null, usd = x => '$' + (x >= 1e4 ? LC.fmtBig(x) : x >= 100 ? x.toFixed(0) : x.toFixed(1));
        this.label(ctx, `${long?'롱':'숏'} 목표 ${LC.fmtN(t,prec)} (${LC.fmtPct((t-e)/e*100)}) · +${rr.toFixed(1)}R${R1 ? ' = +' + usd(R1 * rr) : ''}`, l+w/2, c.y + (long?-11:11), '#5b9cf6', '#0b0c0f', 'center');
        this.label(ctx, `손절 ${LC.fmtN(s,prec)} (${LC.fmtPct((s-e)/e*100)}) · -1R${R1 ? ' = -' + usd(R1) : ''}`, l+w/2, b.y + (long?11:-11), '#f0616d', '#fff', 'center');
        const sz = LC.riskSize ? LC.riskSize(e, s) : null;
        this.label(ctx, `진입 ${LC.fmtN(e,prec)} · 손익비 ${rr.toFixed(2)}${sz ? ` · 권장 $${sz >= 1e4 ? LC.fmtBig(sz) : sz.toFixed(0)}` : ''}`, l+w/2, a.y, '#e6e8ec', '#0b0c0f', 'center');
        if(this.v.last){ const lp = this.v.last.close; const pnl = (long ? lp-e : e-lp)/e*100;
          this.label(ctx, `지금 ${LC.fmtPct(pnl)}`, l+w+4, a.y, pnl>=0?'#5b9cf6':'#f0616d', '#0b0c0f') }
        break }
      case 'measure': { const up = b.y < a.y; ctx.globalAlpha = 0.15; ctx.fillStyle = up ? '#5b9cf6' : '#f0616d';
        ctx.fillRect(Math.min(a.x,b.x), Math.min(a.y,b.y), Math.abs(b.x-a.x), Math.abs(b.y-a.y)); ctx.globalAlpha = 1;
        const p0 = it.pts[0].p, p1 = it.pts[1].p; const bars = Math.round(this.tToL(it.pts[1].t) - this.tToL(it.pts[0].t));
        const secs = Math.abs(it.pts[1].t - it.pts[0].t);
        const dur = secs >= 86400 ? (secs/86400).toFixed(1)+'일' : secs >= 3600 ? (secs/3600).toFixed(1)+'시간' : Math.round(secs/60)+'분';
        this.label(ctx, `${LC.fmtN(p1-p0, prec)} (${LC.fmtPct((p1-p0)/p0*100)}) · ${bars}봉 · ${dur}`, (a.x+b.x)/2, b.y + (up?-14:14), up ? '#5b9cf6' : '#f0616d', '#fff', 'center'); break }
      case 'text': { const fs = it.size || 13; ctx.font = fs + 'px  "Noto Sans KR", sans-serif'; ctx.textBaseline = 'alphabetic'; const w = ctx.measureText(it.text||'').width;
        ctx.globalAlpha = it.noBg ? 0 : 0.85; ctx.fillStyle = '#131922'; ctx.fillRect(a.x-4, a.y-fs-4, w+8, fs+9); ctx.globalAlpha = 1; ctx.fillStyle = col; ctx.fillText(it.text||'', a.x, a.y); break }
    }
    if(it.note && it.type !== 'text') this.noteLab(ctx, it, P, A, col);
  }
  /* 선 옆 메모 (오토 드로잉이 붙이는 '저항 · 3번 돌아섬' 같은 글, 설정 창에서 고칠 수 있어요).
     가로선은 오른쪽 가격표 왼쪽 위, 상자는 안쪽 왼쪽 위, 나머지는 두 번째 점 위에 놓아요 */
  noteLab(ctx, it, P, A, col){ const [a, b] = P, F = '11px "Noto Sans KR", sans-serif', txt = String(it.note).slice(0, 60);
    ctx.save(); ctx.setLineDash([]); ctx.font = F; const tw = ctx.measureText(txt).width + 10; let x, y;
    if(it.type === 'hline' || it.type === 'hray'){ const pw = it.noLabel ? 0 : ctx.measureText(LC.fmtN(it.pts[0].p, this.v.prec)).width + 14; x = A.w - 2 - pw - tw; y = a.y - 10; if(it.type === 'hray') x = Math.max(a.x + 4, x) }
    else if(it.type === 'rect' && b){ x = Math.min(a.x, b.x) + 3; y = Math.min(a.y, b.y) + 11 }
    else if(b){ x = b.x + 6; y = b.y - 12 } else { x = a.x + 6; y = a.y - 12 }
    x = Math.max(2, Math.min(A.w - tw - 2, x)); y = Math.max(9, Math.min(A.h - 9, y));
    const R = this._nr || (this._nr = []), hit = yy => R.some(r => x < r.x + r.w && x + tw > r.x && Math.abs(yy - r.y) < 17);
    if(hit(y)) for(const dy of [-18, 18, -36, 36, -54, 54]){ const yy = Math.max(9, Math.min(A.h - 9, y + dy)); if(!hit(yy)){ y = yy; break } }
    R.push({ x, y, w: tw });
    ctx.globalAlpha = .85; ctx.fillStyle = document.documentElement.dataset.theme === 'light' ? '#ffffff' : '#131922'; ctx.fillRect(x, y - 8, tw, 16);
    ctx.globalAlpha = 1; ctx.fillStyle = col; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillText(txt, x + 5, y + .5); ctx.restore() }
}
/* 그림 층 밖(오토 드로잉 같은 겹쳐 그리기)에서 화면을 바꿨을 때 다시 그리게 해요 */
LC.drawPoke = () => { LC.drawVer = (LC.drawVer || 0) + 1; ((LC.app && LC.app.views) || []).forEach(v => v.drawings && v.drawings.poke && v.drawings.poke(1)) };
LC.Drawings = Drawings;
/* 다른 창이 그림을 바꾸면 바로 따라가고, 이 탭으로 돌아올 때도 한 번 더 봐요 */
{ const follow = k => ((LC.app && LC.app.views) || []).forEach(v => { if(v.drawings && v.drawings.k && (!k || v.drawings.k === k)) v.drawings.follow() });
  LC.onStore(/^dr_/, follow); document.addEventListener('visibilitychange', () => { if(!document.hidden) follow() }) }
LC.DRAW_TOOLS = { TWO, ONE, NAMES };
})();
