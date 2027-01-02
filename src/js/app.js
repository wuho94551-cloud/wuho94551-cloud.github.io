/* 화면 전체: 헤더, 작도 도구 막대, 차트 칸 배치, 오른쪽 창 */
(() => {
const { $, esc, store } = LC;
const TOOLS = [
  ['cross','십자선 (Esc)','<path d="M12 3v18M3 12h18"/>'],
  ['trend','추세선 (Alt+T)','<path d="M4 19L20 5"/><circle cx="4" cy="19" r="1.6"/><circle cx="20" cy="5" r="1.6"/>'],
  ['ray','반직선','<path d="M4 18L21 6"/><circle cx="4" cy="18" r="1.6"/>'],
  ['ext','연장선','<path d="M2 20L22 4"/>'],
  ['hline','수평선 (Alt+H)','<path d="M2 12h20"/><circle cx="12" cy="12" r="1.6"/>'],
  ['hray','수평 반직선','<path d="M8 12h14"/><circle cx="8" cy="12" r="1.6"/>'],
  ['vline','수직선 (Alt+V)','<path d="M12 2v20"/>'],
  ['avwap','고정 VWAP (Alt+W · 봉 하나를 누르면 그 봉부터 거래량 가중 평균가)','<path d="M3 18c4-2 6-9 10-9s5 4 8 3"/><path d="M5 21V12"/><circle cx="5" cy="12" r="1.6"/>'],
  ['arrow','화살표','<path d="M4 20L19 5"/><path d="M11 5h8v8"/>'],
  ['channel','평행 채널 (점 두 개로 선, 세 번째로 폭)','<path d="M3 14L15 4M9 20L21 10"/><circle cx="3" cy="14" r="1.4"/><circle cx="21" cy="10" r="1.4"/>'],
  ['xabcd','XABCD 패턴 (다섯 점을 차례로)','<path d="M3 18l5-11 4 7 5-10 4 12"/>'],
  ['pfork','피치포크 (시작점 → 위 → 아래 세 점)','<path d="M3 13l18-6M7 6.5l14-0.5M7 19.5l14-4"/><circle cx="3" cy="13" r="1.4"/><path d="M7 6.5L7 19.5" stroke-dasharray="2 2"/>'],
  ['ew5','엘리어트 충격파 (0 → 1 → 2 → 3 → 4 → 5 여섯 점을 차례로)','<path d="M2 19l4-7 3 3 5-11 3 5 5-6"/><circle cx="14" cy="4" r="1.3"/>'],
  ['ewabc','엘리어트 조정파 (0 → A → B → C 네 점을 차례로)','<path d="M3 5l6 10 5-5 7 10"/><circle cx="9" cy="15" r="1.3"/><circle cx="14" cy="10" r="1.3"/>'],
  ['ewchk','파동 검산기 (직접 센 파동의 점을 찍으면 규칙과 확인 · 무효 가격을 검산)','<path d="M2 17l4-7 3 4 4-9 3 5"/><path d="M14.5 17.5l2.5 2.5 5-6"/>'],
  ['prange','가격 범위','<path d="M12 5v14M8.5 8.5L12 5l3.5 3.5M8.5 15.5L12 19l3.5-3.5M5 4h14M5 20h14"/>'],
  ['ellipse','원','<ellipse cx="12" cy="12" rx="8.5" ry="6.5"/>'],
  ['brush','붓 (누른 채 끌어서 자유롭게)','<path d="M3 17c3-1 4-6 7-6s3 5 6 5 4-4 5-6"/>'],
  ['zoom','확대 (끌어서 고른 구간을 크게)','<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21M10.5 7.5v6M7.5 10.5h6"/>'],
  ['rect','사각형 (Alt+R)','<rect x="4" y="6" width="16" height="12" rx="1"/>'],
  ['fib','피보나치 되돌림 (Alt+F)','<path d="M3 5h18M3 9.5h18M3 14h18M3 19h18"/>'],
  ['fibext','피보나치 확장 (A → B → C 세 점을 차례로)','<path d="M3 20l5-9 4 5"/><path d="M12 6h9M12 10h9M12 14h9" stroke-dasharray="2 2"/><path d="M14 3h7"/>'],
  ['pos','롱/숏 포지션 (Alt+P · 진입 → 손절 순서로 클릭)','<rect x="5" y="4" width="14" height="8" fill="rgba(91,156,246,.35)"/><rect x="5" y="12" width="14" height="7" fill="rgba(240,97,109,.35)"/>'],
  ['measure','재기 (Alt+M · 가격·% ·봉 수)','<path d="M3 17L17 3l4 4L7 21z"/><path d="M7.5 12.5l2 2M10.5 9.5l2 2M13.5 6.5l2 2"/>'],
  ['text','글자','<path d="M5 6h14M12 6v13"/>'],
  ['alert','가격 알림선 (Alt+A)','<path d="M6 16V11a6 6 0 0112 0v5l2 2H4zM10 20a2 2 0 004 0"/>']
];
LC.TOOL_LIST = TOOLS;
const EXTRA = [
  ['magnet','자석 (봉의 시가·고가·저가·종가에 붙임)','<path d="M6 4v8a6 6 0 0012 0V4h-4v8a2 2 0 01-4 0V4z"/>'],
  ['keepTool','그리기 유지 (도구가 계속 선택돼 있음)','<path d="M5 19l4-1 10-10-3-3L6 15z"/><path d="M14 5l3 3"/>'],
  ['drawLocked','모든 작도 잠그기','<rect x="5" y="11" width="14" height="9" rx="1"/><path d="M8 11V8a4 4 0 018 0v3"/>'],
  ['drawHidden','모든 작도 숨기기','<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'],
  ['hideInd','지표 모두 숨기기','<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><path d="M7.5 13l2.5-3 3 3.5 3-4"/>'],
  ['objList','작도 목록 (숨기기·잠그기·지우기·되돌리기)','<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 9h8M8 13h8M8 17h5"/>', 1]
];
const EXTRA2 = [
  ['favBar','자주 쓰는 도구 막대 (위 줄에 보이기 · 숨기기)','<path d="M12 4l2.5 5.2 5.7.7-4.2 3.9 1.1 5.7L12 16.7l-5.1 2.8L8 13.8 3.8 9.9l5.7-.7z"/>', 1],
  ['memo','종목 메모','<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 12h7M9 16h5"/>', 1],
  ['clear','지우개 (Alt+X · 누른 작도 지우기 · 오른쪽 클릭: 모두 지우기)','<path d="M15.5 4.5l4 4L10 18H6l-2-2z"/><path d="M10.5 9.5l4 4M6 18h14"/>', 1]
];
const CHART_TYPES = [['candle','캔들'],['hollow','속 빈 캔들'],['ha','하이킨 아시'],['bar','바'],['line','라인'],['area','영역']];
const LAYOUTS = [['1','1칸'],['2h','좌우 2칸'],['2v','위아래 2칸'],['4','4칸']];
const DEFAULT_SYMS = ['BTCUSDT','ETHUSDT','SOLUSDT','XRPUSDT'];
const RANGES = [['1일','1m'],['5일','5m'],['1개월','30m'],['3개월','1h'],['1년','1d'],['전체','1w']];
const RAIL = {
  list:['목록','<path d="M4 6h16M4 12h16M4 18h16"/>'],
  flow:['체결','<path d="M4 18l5-6 4 3 7-9"/><path d="M15 6h5v5"/>'],
  book:['호가','<path d="M4 5h9M4 9h12M4 13h7M4 17h14M4 21h5"/>'],
  move:['급변','<path d="M12 3l4 6h-3v6h-2V9H8zM5 21h14"/>'],
  journal:['일지','<path d="M6 3h11a1 1 0 011 1v16a1 1 0 01-1 1H6z"/><path d="M6 3a2 2 0 00-2 2v14a2 2 0 002 2"/><path d="M9 8h6M9 12h6M9 16h3"/>'],
  paper:['매매','<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M8 15l3-3 2 2 4-4"/>'],
  pf:['자산','<circle cx="12" cy="12" r="8"/><path d="M12 4v8l6 4"/>'],
  whale:['고래', null],
  ind:['지표','<path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/>'],
  tb:['돌파', null],
  fs:['페이드', null],
  ews:['타점', null],
  mysc:['스캐너', null],   /* 오른쪽 줄은 폭이 좁아서 '내 스캐너'가 잘렸어요. 마우스를 올리면 전체 이름이 나와요 */
  arb:['차익','<path d="M7 7h11l-3-3M17 17H6l3 3"/>'],
  news:['뉴스','<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 9h8M8 13h8M8 17h5"/>'],
  x:['X','<path d="M5 4l14 16M19 4L5 20"/>']
};
const ORDER = ['list','ind','tb','fs','ews','mysc','flow','book','move','journal','arb','news','x','whale','paper','pf'];

const app = LC.app = {
  views: [], active: null, tool: 'cross',
  magnet: store.get('magnet', false), keepTool: false, drawHidden: false, drawLocked: false,
  layout: store.get('layout', '1'), tickers: { futures:{}, spot:{}, hl:{} }, info: { futures:null, spot:null, hl:{} }, panels: LC.panels || [],

  init(){
    this.buildHeader(); this.buildTools(); this.buildMobileDraw();
    document.documentElement.dataset.theme = this.theme = store.get('theme', 'dark'); document.documentElement.dataset.ic = store.get('iconSize', 'l');
    const keep = LC.undo.saved(), saved = store.get(LC.viewsKey, null) || (LC.viewsKey === 'viewsM' && store.get('views', null)) || (keep && keep.views);
    const cfgs = saved && saved.length ? saved : [{ sym:store.get('sym','BTCUSDT'), market:store.get('market','futures'), tf:store.get('tf','1m') }];
    /* 주소로 차트 열기: ?s=BTCUSDT&m=futures · ?s=xyz:TSLA&m=hl (텔레그램 알림의 "차트 열기") */
    const Q = new URLSearchParams(location.search), qs = Q.get('s'), qm = ['futures','spot','hl'].includes(Q.get('m')) ? Q.get('m') : (qs && qs.includes(':') ? 'hl' : 'futures');
    if(qs && /^[A-Za-z0-9]{1,12}:?[A-Za-z0-9]{1,24}$/.test(qs)){ const qt = Q.get('t'); cfgs[0] = { ...cfgs[0], sym:qs, market:qm, ...(qt && LC.TF.some(x => x[0] === qt) ? { tf:qt } : {}) }; history.replaceState(null, '', location.pathname + location.hash) }
    this.applyLayout(this.layout, cfgs); { const g = this.sigOf(Q); if(g) setTimeout(() => this.openSig(g), 0) }   /* 휴대폰 알림으로 연 스캐너 신호면 그 지표까지 */
    this.buildAside(); this.buildPhone(); LC.favBar.mount(this);
    { const qw = Q.get('w'); if(qw && LC.widgets && LC.widgets.items.some(x => x[0] === qw)){ setTimeout(() => LC.widgets.open(qw), 900); history.replaceState(null, '', location.pathname + location.hash) } }   /* ?w=창: 그 창을 바로 열어요 */
    { const qp = Q.get('panel'); if(qp && this.hasPanel(qp)){ setTimeout(() => this.openScan(qp), 300); history.replaceState(null, '', location.pathname + location.hash) } }
    this.loadInfo('futures'); this.loadInfo('spot'); this.watchWake(); LC.brief && LC.brief.auto();
    setInterval(() => { this.views.forEach(v => v.tick()); this.updateHeader(); this.updateFunding() }, 1000);
    document.addEventListener('keydown', e => this.onKey(e));
    this.chartFocus = true; document.addEventListener('pointerdown', e => { this.chartFocus = !!(e.target && e.target.closest && e.target.closest('.cv')) }, true);
    if('Notification' in window && Notification.permission === 'default') document.addEventListener('click', () => { try{ Notification.requestPermission() }catch(e){} }, {once:true});
  },
  /* 창을 둘 이상 열어 두면 한 창에서 종목만 바꿔도 그 창의 지표가 다른 창에서 켠 지표를 덮었어요.
     그래서 이 창에서 지표를 안 바꿨으면(_sv: 이 창이 마지막으로 적은 지표) 저장된 지표는 그대로 두고 종목 · 시간 단위만 적어요 */
  save(){ const L = this.views.map(v => v.cfg()), old = store.get(LC.viewsKey, null) || [];
    L.forEach((c, i) => { const v = this.views[i], s = JSON.stringify(c.inds), was = v._sv; LC.undo.note(v, c.inds); if(was === s && old[i] && Array.isArray(old[i].inds)) c.inds = old[i].inds; else v._sv = s });
    store.set(LC.viewsKey, L); store.set('layout', this.layout) },
  get v(){ return this.active },

  /* 칸 배치 */
  applyLayout(lay, cfgs){
    this.layout = lay; const n = lay === '1' ? 1 : lay === '4' ? 4 : 2;
    const host = $('views'); host.className = 'views l' + lay;
    cfgs = cfgs || this.views.map(v => v.cfg());
    while(this.views.length > n){ const v = this.views.pop(); v.destroy() }
    for(let i = 0; i < n; i++){
      if(this.views[i]) continue;
      const v0 = this.views[0]; const base = cfgs[i] || { sym: DEFAULT_SYMS.find(x => !this.views.some(v => v.sym === x)) || DEFAULT_SYMS[i], market: v0 ? v0.market : 'futures', tf: v0 ? v0.tf : '1m' };
      this.views.push(new LC.ChartView(this, host, base));
    }
    if(!this.views.includes(this.active)) this.setActive(this.views[0]);
    if(this.theme) this.setTheme(this.theme);
    host.classList.toggle('multi', n > 1); $('btnSync').hidden = n < 2; $('btnSymLink').hidden = n < 2;
    $('laySel').value = lay; this.save();
  },
  /* 분할 화면 연동: 십자선 시간, 보이는 시간 범위 */
  syncCross(src, p){
    if(!this.syncOn || this.views.length < 2 || this.syncing) return; this.syncing = true;
    try{ this.views.forEach(v => { if(v === src) return;
      if(!p.time || !p.point){ v.chart.clearCrosshairPosition(); return }
      const t = p.time, c = v.shown; if(!c.length) return; let lo = 0, hi = c.length - 1;
      while(lo < hi){ const m = (lo + hi + 1) >> 1; if(c[m].time <= t) lo = m; else hi = m - 1 }
      const b = c[lo]; if(b.time > t) return;
      /* 마지막 봉 오른쪽 빈 곳: 앞으로 올 봉의 시각에 맞춰요 */
      if(lo === c.length - 1){ const ft = v.futureAt(t); ft == null ? v.chart.clearCrosshairPosition() : v.chart.setCrosshairPosition(b.close, ft, v.series); return }
      v.chart.setCrosshairPosition(b.close, b.time, v.series) }) }catch(e){}
    this.syncing = false },
  syncRange(src, r){
    if(!this.syncOn || this.views.length < 2 || !r || this.syncingR || src !== this.active) return; this.syncingR = true;
    /* 같은 분봉끼리는 보이는 기간을 통째로 맞추고, 분봉이 다르면 확대 정도는 그대로 두고 오른쪽 끝 시각만 맞춰요.
       (예전에는 12시간봉의 두 달치 기간을 15분봉 칸에 그대로 넣어서 봉이 점처럼 작아졌어요) */
    try{ this.views.forEach(v => { if(v === src || !v.shown.length) return; const ts = v.chart.timeScale();
        if(v.tf === src.tf) return ts.setVisibleRange(r);
        const c = v.shown, cur = ts.getVisibleLogicalRange(); if(!cur || r.to < c[0].time) return; const sl = src.shown[src.shown.length - 1];
        if(sl && r.to >= sl.time) return ts.scrollToRealTime();   /* 기준 칸이 지금 봉을 보고 있으면 이쪽도 지금 봉으로 */
        let lo = 0, hi = c.length - 1; while(lo < hi){ const m = (lo + hi + 1) >> 1; if(c[m].time <= r.to) lo = m; else hi = m - 1 }
        const w = cur.to - cur.from; ts.setVisibleLogicalRange({ from: lo - w, to: lo }) }) }catch(e){}
    setTimeout(() => this.syncingR = false, 0) },
  setActive(v){
    if(this.active === v) return;
    this.active = v; this.views.forEach(o => o.box.classList.toggle('active', o === v));
    this.syncHeader(); LC.undo.sync(); if(this.asideReady) this.panels.forEach(p => p.onSymbol && p.onSymbol(v));
  },
  onViewLoaded(v){ if(v === this.active && this.asideReady){ this.syncHeader(); this.panels.forEach(p => p.onSymbol && p.onSymbol(v)) } this.loadFunding(); LC.paper && LC.paper.lines(); if(v === this.active && LC.walls) setTimeout(() => LC.walls.poll(), 300) },
  /* 최근 본 종목: 찾기 창뿐 아니라 스캐너 · 목록 · 알림에서 연 것도 남겨요. 처음 쌓일 때는 보고 있던 종목도 같이 */
  seen(sym, m){ const v = this.active, same = (a, b) => a.s === b.s && a.m === b.m, n = { s: sym, m }, p = v && v.sym ? { s: v.sym, m: v.market } : n, L = store.get('srRecent', []).filter(x => x && x.s && !same(x, n));
    if(!same(p, n) && !L.some(x => same(x, p))) L.unshift(p); store.set('srRecent', [n, ...L].slice(0, 12)) },
  /* keep: 최근 본 종목에 남기지 않아요 (차트 탭 바꾸기, 목록을 밀어서 넘기기) */
  openSymbol(sym, market, keep){
    const v = this.active; if(!v) return;
    if(!keep && sym) this.seen(sym, market || v.market);
    if(market && market !== v.market) v.market = market;
    if(this.symLink && this.views.length > 1) this.views.forEach(o => { if(o === v) return; if(market) o.market = market; if(o.sym !== sym) o.set(sym) });
    v.set(sym); this.syncHeader(); this.panels.forEach(p => p.onSymbol && p.onSymbol(v));
    /* 휴대폰: 목록·스캐너 같은 창에서 종목을 고르면 바로 차트 화면으로 돌아가요 */
    if(this.isPhone && this.mPn) this.mPanel(false);
  },
  setConn(v, ok, via){ v._conn = { ok, via: ok ? via || '' : '' }; if(v === this.active){ const bk = ok && via === 'bybit'; $('dot').classList.toggle('ok', ok && !bk); $('dot').classList.toggle('bk', bk); $('connTxt').textContent = bk ? '예비' : ok ? '' : '재연결'; $('connTxt').parentNode.title = bk ? '바이낸스 연결이 끊겨 바이비트 시세로 잠시 이어 그리는 중이에요 (값이 조금 다를 수 있어요)' : ok ? '실시간 연결됨' : '연결이 끊겨 다시 잇는 중이에요' } },
  hint(t){ const h = $('hint'); h.textContent = t; h.classList.toggle('show', !!t) },

  applyInfo(m, map){ this.info[m] = map; this.views.forEach(v => { if(v.market === m){ const p = this.precOf(v.sym, m); if(p != null && p !== v.prec){ v.prec = p; v.applyPrec() } } }); if(LC.bus) LC.bus.emit('info', m) },
  /* 거래소 종목 정보 (가격 소수점) */
  async loadInfo(m){
    /* 하루 안에 받아 둔 게 있으면 그걸 써요 (현물 원본은 17MB가 넘어서 필요한 것만 받아요) */
    try{ const c = await LC.idb.get('info_' + m); if(c && c.map && Date.now() - c.t < 864e5){ this.applyInfo(m, c.map); if(Date.now() - c.t < 6 * 36e5) return } }catch(e){}   /* 6시간 지났으면 쓰면서 뒤에서 새로 받아요 */
    try{ const d = await LC.getJSON(`${LC.EP[m].rest}/exchangeInfo${m === 'spot' ? '?permissions=SPOT&symbolStatus=TRADING&showPermissionSets=false' : ''}`, 20000); const map = {};
      d.symbols.forEach(s => { if(m === 'futures' && (!/PERPETUAL$/.test(s.contractType) || s.status !== 'TRADING')) return; if(m === 'spot' && s.status !== 'TRADING') return;
        const f = (s.filters||[]).find(x => x.filterType === 'PRICE_FILTER'); const ts = f ? f.tickSize : '0.01';
        map[s.symbol] = { prec: Math.max(0, (ts.replace(/0+$/,'').split('.')[1]||'').length), base:s.baseAsset, ut:s.underlyingType || 'COIN' } });
      LC.idb.set('info_' + m, { t: Date.now(), map }).catch(() => {}); this.applyInfo(m, map);
    }catch(e){}
  },
  precOf(sym, m){ const i = this.info[m] && this.info[m][sym]; return i ? i.prec : null },

  tfPick(){ const fav = store.get('tfFav', ['1m','5m','15m','1h','4h','1d']);
    LC.modal('위에 보일 시간 단위', `<div class="tfp">${LC.TF.map(([k,n]) => `<label><input type="checkbox" value="${k}" ${fav.includes(k) ? 'checked' : ''}> ${n}</label>`).join('')}</div>`, mb => {
      mb.onchange = () => { store.set('tfFav', [...mb.querySelectorAll('input:checked')].map(i => i.value)); this.drawTfs() } }) },
  /* 헤더 */
  buildHeader(){
    /* 시간 단위: 자주 쓰는 것만 보이고 나머지는 ▾ 안에 */
    this.drawTfs = () => { const fav = store.get('tfFav', ['1m','5m','15m','1h','4h','1d']), cur = this.v && this.v.tf;
      const show = LC.TF.filter(([k]) => fav.includes(k) || k === cur);
      $('tfs').innerHTML = show.map(([k,n]) => `<button data-tf="${k}" class="${k === cur ? 'on' : ''}">${n}</button>`).join('') + '<button data-x="more" class="tf-more" title="다른 시간 단위">▾</button>'; this.mTfMarks && this.mTfMarks(); this.tfInView() };
    /* 줄이 좁아서(휴대폰) 지금 시간 단위가 가려져 있으면, 양옆 단위도 같이 보이게 가운데로 밀어요 */
    this.tfInView = () => { const box = $('tfs'), b = box && box.querySelector('[data-tf].on'); if(!b || box.scrollWidth <= box.clientWidth + 1) return;
      const m = box.querySelector('.tf-more'), w = box.clientWidth - (m ? m.offsetWidth : 0), l = b.getBoundingClientRect().left - box.getBoundingClientRect().left + box.scrollLeft;
      if(l < box.scrollLeft || l + b.offsetWidth > box.scrollLeft + w) box.scrollLeft = l - (w - b.offsetWidth) / 2 };
    this.drawTfs();
    $('tfs').onclick = e => { const b = e.target.closest('button'); if(!b || !this.v) return;
      if(b.dataset.x === 'more'){ const r = b.getBoundingClientRect(), fav = store.get('tfFav', ['1m','5m','15m','1h','4h','1d']);
        return LC.ctxMenu(r.left, r.bottom + 4, [...LC.TF.map(([k,n]) => [(k === this.v.tf ? '✓ ' : '') + n, () => { this.v.setTf(k); this.syncHeader() }, fav.includes(k) ? '위에 보임' : '']), '-', ['위에 보일 단위 고르기…', () => this.tfPick()]]) }
      this.v.setTf(b.dataset.tf); this.syncHeader() };
    $('typeSel').innerHTML = CHART_TYPES.map(([k,n]) => `<option value="${k}">${n}</option>`).join('');
    $('typeSel').onchange = e => this.v && this.v.setType(e.target.value);
    $('laySel').innerHTML = LAYOUTS.map(([k,n]) => `<option value="${k}">${n}</option>`).join('');
    $('laySel').onchange = e => this.applyLayout(e.target.value);
    this.symLink = store.get('symLink', false); $('btnSymLink').classList.toggle('on', this.symLink);
    $('btnSymLink').onclick = () => { this.symLink = !this.symLink; store.set('symLink', this.symLink); $('btnSymLink').classList.toggle('on', this.symLink);
      LC.toast(this.symLink ? '한 칸에서 종목을 바꾸면 다른 칸도 같은 종목으로 바뀌어요 (시간 단위는 칸마다 그대로)' : '칸마다 따로 종목을 골라요', '', 3500); if(this.symLink && this.v) this.openSymbol(this.v.sym, this.v.market, true) };
    this.syncOn = store.get('syncOn', true); $('btnSync').classList.toggle('on', this.syncOn);
    $('btnSync').onclick = () => { this.syncOn = !this.syncOn; store.set('syncOn', this.syncOn); $('btnSync').classList.toggle('on', this.syncOn); LC.toast(this.syncOn ? '분할 화면 십자선·시간 범위를 같이 움직여요' : '분할 화면 연동을 껐어요') };
    $('mkt').onclick = e => { const b = e.target.closest('button'); if(!b || !this.v || b.dataset.m === this.v.market) return; if(this.v.market === 'hl') return LC.toast('하이퍼리퀴드 종목은 무기한 선물만 있어요');
      const m = b.dataset.m, sym = this.v.sym; this.v.market = m; this.v.set(sym, m); this.syncHeader(); this.panels.forEach(p => p.onMarket && p.onMarket(m)) };
    setInterval(() => { this.v && ($('hMk').innerHTML = LC.session.badge(this.v.sym, this.v.market)); this.views.forEach(v => { const e = v.q('.lg-mk'); if(e) e.innerHTML = LC.session.badge(v.sym, v.market) }) }, 30000);
    $('btnInd').onclick = () => this.indModal();
    $('btnWg').onclick = e => LC.widgets.menu(e.currentTarget);
    $('btnAl').onclick = () => LC.srv.alerts();
    $('btnReplay').onclick = () => this.v && (this.v.replay ? this.v.replayExit() : this.v.replayBegin());
    $('btnLog').onclick = () => { if(!this.v) return; this.v.setLog(!this.v.log); $('btnLog').classList.toggle('on', this.v.log); $('btnPct').classList.remove('on') };
    $('btnPct').onclick = () => { if(!this.v) return; const on = !$('btnPct').classList.contains('on'); this.v.setPercent(on); this.v.log = false; $('btnPct').classList.toggle('on', on); $('btnLog').classList.remove('on') };
    $('btnShot').onclick = () => this.v && this.v.screenshot();
    $('btnSet').onclick = () => LC.chartStyle.modal();
    $('hTemp').onclick = () => LC.market.open('temp');
    $('btnTheme').onclick = () => this.setTheme(this.theme === 'light' ? 'dark' : 'light');
    $('btnFull').onclick = () => { try{ document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen() }catch(e){} };
    $('btnReplay2').onclick = $('btnReplay').onclick;
    $('btnBt').onclick = $('btnBt2').onclick = () => LC.bt && LC.bt.open();

    $('btnSym').onclick = () => this.symSearch();
    $('btnFav').onclick = () => { const v = this.v; if(v) this.favToggle(v.sym, v.market) };
    $('ranges').innerHTML = RANGES.map(([n,tf]) => `<button data-tf="${tf}" title="${n} 보기 (${tf} 봉)">${n}</button>`).join('');
    $('ranges').onclick = e => { const b = e.target.closest('button'); if(b && this.v){ this.v.setTf(b.dataset.tf); this.syncHeader() } };
    $('tabAdd2').onclick = () => $('ctabAdd').click();
    $('ctabAdd').onclick = () => { const v = this.v; if(!v) return; this.ctabs.push({ sym:v.sym, market:v.market, tf:v.tf }); this.ctabOn = this.ctabs.length - 1; this.saveTabs() };
    $('ctabs').onclick = e => { const t = e.target.closest('.ctab'); if(!t) return; const i = +t.dataset.i;
      if(e.target.closest('.x')){ if(this.ctabs.length < 2) return; this.ctabs.splice(i, 1); if(this.ctabOn >= this.ctabs.length) this.ctabOn = this.ctabs.length - 1; this.saveTabs(); this.goTab(this.ctabOn); return }
      this.goTab(i) };
    setTimeout(() => this.tour(), 1800);
    const clk = () => { $('clock').textContent = new Date().toLocaleTimeString('ko-KR', { timeZone:'Asia/Seoul', hour12:false }) + ' KST' }; clk(); setInterval(clk, 1000);
  },
  /* 위쪽 차트 탭: 종목·시장·봉 묶음을 저장해 두고 눌러서 바꿔요 */
  ctabs: store.get('ctabs', null) || [{ sym:'BTCUSDT', market:'futures', tf:'1m' }], ctabOn: store.get('ctabOn', 0),
  saveTabs(){ store.set('ctabs', this.ctabs); store.set('ctabOn', this.ctabOn); this.renderTabs() },
  renderTabs(){ const ap = document.querySelector('.app'), on = this.ctabs.length > 1; if(ap.classList.contains('tabs-on') !== on){ ap.classList.toggle('tabs-on', on); window.dispatchEvent(new Event('resize')) } $('ctabs').innerHTML = this.ctabs.map((t, i) => `<div class="ctab ${i === this.ctabOn ? 'on' : ''}" data-i="${i}"><b>${esc(LC.assets.base(t.sym))}</b><span class="dim">${t.market === 'futures' ? '선물' : t.market === 'hl' ? 'HL' : '현물'} · ${esc(t.tf)}</span>${this.ctabs.length > 1 ? '<span class="x" title="탭 닫기">✕</span>' : ''}</div>`).join('') },
  goTab(i){ const t = this.ctabs[i], v = this.v; if(!t || !v) return; if(v._rv) LC.review.drop(v); this.ctabOn = i; this.saveTabs();
    if(v.tf !== t.tf){ v.tf = t.tf; v.inds.forEach(x => v.applyIndStyle(x)); v.renderLegendInds() } this.openSymbol(t.sym, t.market, true) },
  tabSync(){ const t = this.ctabs[this.ctabOn], v = this.v; if(!t || !v || v._rv) return; if(t.sym !== v.sym || t.market !== v.market || t.tf !== v.tf){ Object.assign(t, { sym:v.sym, market:v.market, tf:v.tf }); this.saveTabs() } },
  /* 종목 찾기 창 */
  /* 종목과 분봉을 한 번에 (찾기에서 "eth 15"처럼 쳤을 때) */
  openSymTf(sym, market, tf){ const v = this.active; if(v && v._rv) LC.review.drop(v); if(v && tf && tf !== v.tf && LC.tfOk(market || v.market, tf)){ v.tf = tf; v.inds.forEach(x => v.applyIndStyle(x)); v.renderLegendInds() } this.openSymbol(sym, market) },
  /* 스캐너 신호의 차트로: 그 스캐너의 시간봉과 지표로 열고, 신호 봉이 화면 밖으로 지나갔으면 그 봉으로 옮겨요. 스캐너 줄 · 알림 · 알림 기록 · 휴대폰 알림이 모두 이 길로 열어요.
     x = { s 코인, src 스캐너 id(js/nowsig.js의 SRC), tf 시간봉, d 방향, t 신호 봉(초), ind 켤 지표(SRC에 없는 상대강도 목록용) }. 이미 그 차트면 다시 받지 않아요 */
  /* 주소에 적힌 신호 읽기: ?s=SOLUSDT&sig=sc_bss&t=15m&d=-1&at=1797900000 */
  sigOf(q){ const s = q.get('s') || '', src = q.get('sig'), t = q.get('t'); return src && /^[A-Za-z0-9]{2,24}$/.test(s) && LC.nowSig.srcOf(src).ind ? { s, src, tf: LC.TF.some(x => x[0] === t) ? t : undefined, d: +q.get('d') || 0, t: +q.get('at') || 0 } : null },
  openSig(x){ const v = this.active, z = LC.nowSig.srcOf(x.src); if(!v || !x.s) return; const m = x.m || 'futures', tf = x.tf || (z.P ? z.P.info().tf : z.tf || v.tf), key = x.ind || (Array.isArray(z.ind) ? z.ind[x.d < 0 ? 1 : 0] : z.ind);
    if(v._rv || v.sym !== x.s || v.market !== m || v.tf !== tf) this.openSymTf(x.s, m, tf); else { if(v.replay) v.replayExit(); if(this.isPhone && this.mPn) this.mPanel(false) }
    const me = this._sig = {}, t0 = Date.now(), on = () => { if(this._sig !== me || v.dead || v.sym !== x.s || v.tf !== tf || Date.now() - t0 > 3e4) return; if(!v.loadedSym || v._bfBusy) return void setTimeout(on, 120);   /* 저장해 둔 봉 뒤를 채우는 중이면 그것까지 끝난 뒤에 (다시 그리면서 자리가 처음으로 돌아가요) */
      if(key && !v.inds.some(i => i.key === key)) v.addInd(key); if(x.t > 0) v.showAt(x.t) }; on() },
  /* 주소의 ?panel= 로 열 수 있는 창인지 (오른쪽 창이나 "내 지표 스캐너"의 탭) */
  hasPanel(id){ return this.panels.some(p => p.id === id) || LC.scanUi.tabs.some(x => x.id === id) },
  /* 창 열기 (sc_로 시작하면 "내 지표 스캐너"의 탭, 나머지는 오른쪽 창) */
  openScan(id){ if(id.startsWith('sc_')) return LC.panels.find(x => x.id === 'mysc').open(id); if(this.isPhone) return this.mPanel(id); if(this.asideHidden) this.toggleAside(false); this.showPanel(id) },
  /* pre: 처음부터 칸에 넣어 둘 글자 (차트에서 그냥 글자를 치면 그 글자로 열려요) */
  symSearch(pre){
    const v = this.v; if(!v) return; const A = LC.assets; LC.hlm.start();
    let cat = store.get('srCat', 'all');
    const CATS = [['all','전체'],['coin','코인 선물'],['spot','코인 현물'],['stock','주식·지수'],['cmd','원자재·외환']];
    const html = `<div class="sr-cats" id="srM">${CATS.map(c => `<button data-c="${c[0]}">${c[1]}</button>`).join('')}</div>
      <input class="sr-in" id="srQ" placeholder="종목 이름 (예: BTC, 삼성전자, 금, NVDA)" autocomplete="off"><div class="sr-list" id="srL"></div>`;
    LC.modal('종목 찾기', html, (mb, close) => {
      const q = mb.querySelector('#srQ'), L = mb.querySelector('#srL'); let sel = 0, rows = [], wantTf = null; if(pre) q.value = pre;
      const favOf = m => this.favOf(m), toggleFav = (sy, m) => this.favToggle(sy, m);
      const loadSpot = async () => { if(Object.keys(this.tickers.spot || {}).length || this.spotBusy) return; this.spotBusy = true;
        try{ const r = await LC.getJSON(`${LC.EP.spot.rest}/ticker/24hr`); const T = this.tickers.spot = {}; r.forEach(x => { if(x.symbol.endsWith('USDT') && +x.quoteVolume > 0) T[x.symbol] = { c:+x.lastPrice, P:+x.priceChangePercent, q:+x.quoteVolume, h:+x.highPrice, l:+x.lowPrice } }) }catch(e){}
        this.spotBusy = false; if(document.body.contains(L)) draw() };
      const draw = () => { mb.querySelectorAll('#srM button').forEach(b => b.classList.toggle('on', b.dataset.c === cat));
        /* "eth 15", "btc 4시간"처럼 끝에 분봉을 붙이면 그 분봉으로 열어요 */
        let k = q.value.trim().toUpperCase(); wantTf = null; { const m = q.value.trim().match(/^(.+?)\s+(\S+)$/), t = m && LC.parseTf(m[2]); if(t){ k = m[1].trim().toUpperCase(); wantTf = t } } const all = [];
        const push = (m, T) => Object.keys(T || {}).forEach(s => { const g = A.group(s, m), c = m === 'spot' ? 'spot' : g === 'coin' ? 'coin' : (g === 'cmd' || g === 'fx') ? 'cmd' : 'stock';
          if(cat !== 'all' && cat !== c) return; if(cat === 'all' && m === 'spot' && !k) return;
          const base = A.base(s).toUpperCase(), nm = (A.info(s, m)[0] || '').toUpperCase(), key = A.key(s).toUpperCase(), ko = ' ' + A.ko(s) + ' ';
          let sc = 0; if(k){ if(base === k || key === k || nm === k || ko.includes(' ' + k + ' ')) sc = 3; else if(base.startsWith(k) || nm.startsWith(k) || key.startsWith(k) || ko.includes(' ' + k)) sc = 2; else if(base.includes(k) || nm.includes(k) || s.toUpperCase().includes(k) || (k.length > 1 && ko.includes(k))) sc = 1; else return }
          all.push({ s, m, sc, q:(T[s] || {}).q || 0 }) });
        push('futures', this.tickers.futures); push('hl', this.tickers.hl); push('spot', this.tickers.spot);
        rows = all.sort((x, y) => y.sc - x.sc || y.q - x.q).slice(0, 80);
        /* 검색어가 없으면: 최근 본 종목 → 즐겨찾기(내 목록 별표) → 거래 많은 순 */
        if(!k){ const catOf = (sy, m) => { const g = A.group(sy, m); return m === 'spot' ? 'spot' : g === 'coin' ? 'coin' : (g === 'cmd' || g === 'fx') ? 'cmd' : 'stock' }, okc = (sy, m) => cat === 'all' || catOf(sy, m) === cat;
          const seen = new Set(), take = (L, sec) => L.filter(x => x && x.s && okc(x.s, x.m) && !seen.has(x.m + '|' + x.s)).map(x => { seen.add(x.m + '|' + x.s); return { s: x.s, m: x.m, sec } });
          const rec = take(store.get('srRecent', []).slice(0, 8), '최근 본 종목'), fav = take((cat === 'spot' ? ['spot'] : ['futures', 'hl'].concat(store.get('favs_spot', null) ? ['spot'] : [])).flatMap(m => favOf(m).map(sy => ({ s: sy, m }))), '즐겨찾기');
          if((rec.concat(fav)).some(x => x.m === 'spot')) loadSpot();
          rows = rec.concat(fav, rows.filter(x => !seen.has(x.m + '|' + x.s)).slice(0, 60).map(x => ({ ...x, sec: rec.length || fav.length ? '거래 많은 순' : '' }))) }
        sel = Math.min(sel, Math.max(0, rows.length - 1));
        L.innerHTML = rows.map((r, i) => { const t = (this.tickers[r.m] || {})[r.s] || {}, [nm] = A.info(r.s, r.m), g = A.group(r.s, r.m), fv = favOf(r.m).includes(r.s);
          const ex = r.m === 'hl' ? LC.hlm.label(r.s) : r.m === 'spot' ? 'BINANCE 현물' : 'BINANCE 무기한';
          const head = r.sec && (i === 0 || rows[i - 1].sec !== r.sec) ? `<div class="sr-sec"><span>${r.sec}</span>${r.sec === '최근 본 종목' ? '<button data-clr title="최근 본 종목 지우기">지우기</button>' : ''}</div>` : '';
          return `${head}<div class="sr-row ${i === sel ? 'on' : ''}" data-i="${i}">${A.icon(r.s, r.m, 22)}<div class="sr-nm"><b>${esc(g === 'kr' || g === 'cmd' || g === 'fx' ? nm : A.base(r.s))}</b><small>${esc(g === 'kr' || g === 'cmd' || g === 'fx' ? A.base(r.s) : (/[가-힣]/.test(k) && A.ko(r.s) ? A.ko(r.s).split(' ')[0] + ' · ' : '') + nm)} · ${ex}${wantTf && k ? ' · ' + LC.TF.find(x => x[0] === wantTf)[1] + '봉으로' : ''}</small></div>
          <span class="num">${t.c ? LC.fmtPx(t.c) : '-'}</span>${LC.day.cell(r.m, r.s)}<span class="num dim">${t.q ? LC.fmtBig(t.q) : ''}</span><button class="sr-fav ${fv ? 'on' : ''}" data-f="${i}" title="${fv ? '즐겨찾기에서 빼기' : '즐겨찾기(내 목록)에 넣기'}" aria-label="즐겨찾기">${fv ? '★' : '☆'}</button></div>` }).join('')
          || (k ? '<div class="empty">찾는 종목이 없어요</div>' : LC.skel(8));
        const on = L.querySelector('.sr-row.on'); on && on.scrollIntoView({ block:'nearest' }) };
      const pick = r => { close(); if(wantTf) this.openSymTf(r.s, r.m, wantTf); else this.openSymbol(r.s, r.m) };
      q.oninput = () => { sel = 0; draw() };
      q.onkeydown = e => { if(e.key === 'ArrowDown'){ sel = Math.min(sel + 1, rows.length - 1); draw(); e.preventDefault() } else if(e.key === 'ArrowUp'){ sel = Math.max(sel - 1, 0); draw(); e.preventDefault() } else if(e.key === 'Enter' && rows[sel]) pick(rows[sel]) };
      L.onclick = e => { if(e.target.closest('[data-clr]')){ store.set('srRecent', []); LC.listP.recent(); draw(); q.focus(); return }
        const f = e.target.closest('[data-f]'); if(f){ const r = rows[+f.dataset.f]; if(r) toggleFav(r.s, r.m); draw(); return }
        const r = e.target.closest('[data-i]'); if(r) pick(rows[+r.dataset.i]) };
      mb.querySelector('#srM').onclick = e => { const b = e.target.closest('button'); if(b){ cat = b.dataset.c; store.set('srCat', cat); sel = 0; if(cat === 'spot') loadSpot(); draw(); q.focus() } };
      if(cat === 'spot') loadSpot();
      const tick = () => { if(!document.body.contains(L)) return LC.bus.h.hlTick = (LC.bus.h.hlTick || []).filter(f => f !== tick); draw() }; LC.bus.on('hlTick', tick);
      draw(); q.focus();
    }, 'mid');
  },
  setTheme(t){
    this.theme = t; store.set('theme', t); document.documentElement.dataset.theme = t;
    const light = t === 'light', grid = light ? 'rgba(0,0,0,.06)' : 'rgba(255,255,255,.045)', border = light ? '#d6dce4' : 'rgba(255,255,255,0.08)';
    LC.chartStyle.applyAll();
  },
  syncHeader(){
    this.syncTools && this.syncTools();
    const v = this.v; if(!v) return;
    $('hSym').textContent = v.market === 'hl' ? (v.sym.split(':')[1] || v.sym) + ' · ' + LC.hlm.label(v.sym) : v.sym + (v.market === 'futures' ? '.P' : '');
    if(v.market === 'hl') LC.hlm.start();
    LC.fav.head(); $('hMk').innerHTML = LC.session.badge(v.sym, v.market);
    this.drawTfs();
    [...$('ranges').children].forEach(b => b.classList.toggle('on', b.dataset.tf === v.tf));
    this.tabSync();
    [...$('mkt').children].forEach(b => b.classList.toggle('on', b.dataset.m === v.market));
    $('typeSel').value = v.type; $('btnLog').classList.toggle('on', v.log);
    $('fundBox').style.display = v.market === 'futures' ? '' : 'none';
    this.updateHeader();
  },
  /* 탭 제목(작업표시줄)의 가격: 좁은 탭에서도 보이게 가격을 맨 앞에. 탭을 안 보는 동안에는 브라우저가 타이머를 1분에 한 번까지 늦춰서,
     타이머를 기다리지 않고 시세가 들어올 때 바로 바꿔요 (0.3초에 한 번까지) */
  titleTick(v, p, force){ if(v !== this.v || v.loadedSym !== v.sym || !(p > 0)) return; const now = Date.now(); if(!force && now - (this._ttT || 0) < 300) return; this._ttT = now;
    const P = LC.day.pct(v.market, v.sym, p, 1), t = `${LC.fmtN(p, v.prec)}${P == null || !isFinite(P) ? '' : ` ${P >= 0 ? '▲' : '▼'}${Math.abs(P).toFixed(2)}%`} ${v.market === 'hl' ? v.sym : LC.assets.base(v.sym)} · 우호`; if(document.title !== t) document.title = t },
  updateHeader(){
    const v = this.v; if(!v) return;
    const t = (this.tickers[v.market] || {})[v.sym], last = v.last, pr = v.prec;
    if(last && v.loadedSym === v.sym){ const hl = $('hLast'), nv = last.close; if(this._hlv != null && this._hlsym === v.sym && nv !== this._hlv && Date.now() - (this._hlT || 0) > 1000){ this._hlT = Date.now(); hl.classList.remove('fl-up','fl-dn'); void hl.offsetWidth; hl.classList.add(nv > this._hlv ? 'fl-up' : 'fl-dn') } this._hlv = nv; this._hlsym = v.sym; hl.textContent = LC.fmtN(nv, pr); this.titleTick(v, nv, true) }
    if(t && v.market === 'hl' && v.loadedSym === v.sym && last){ const d = v.candles.filter(b => b.time >= Date.now()/1000 - 86400); if(d.length){ t.h = Math.max(...d.map(b => b.high)); t.l = Math.min(...d.map(b => b.low)) } }
    if(t){ const P = LC.day.pct(v.market, v.sym, last && v.loadedSym === v.sym ? last.close : t.c, 1), cls = LC.day.cls(P); $('hLast').className = 'last num ' + cls; $('hChg').textContent = LC.day.text(P); $('hChg').className = 'chg num ' + cls; $('hChg').title = LC.day.TIP;
      $('sHigh').textContent = LC.fmtN(t.h, pr); $('sLow').textContent = LC.fmtN(t.l, pr); $('sVol').textContent = LC.fmtBig(t.q) + ' USDT' }
    this.mSymSync && this.mSymSync();
  },
  async loadFunding(){
    const v = this.v; if(!v || v.market !== 'futures') return;
    try{ const d = await LC.getJSON(`${LC.EP.futures.rest}/premiumIndex?symbol=${v.sym}`); this.fund = { sym:v.sym, rate:+d.lastFundingRate, next:+d.nextFundingTime, mark:+d.markPrice } }catch(e){}
  },
  updateFunding(){
    const f = this.fund, v = this.v; if(!f || !v || f.sym !== v.sym) return;
    const left = f.next - Date.now(); if(left <= 0){ this.fund = null; this.loadFunding(); return }
    $('sFund').innerHTML = `<span class="${f.rate>=0?'up':'down'}">${(f.rate*100).toFixed(4)}%</span> · ${LC.fmtDur(left)}`;
  },

  /* 작도 도구 막대: 트레이딩뷰처럼 묶음별로, 오른쪽 작은 화살표를 누르면 묶음 안 도구가 펼쳐져요 */
  buildTools(){
    const svg = p => `<svg viewBox="0 0 24 24">${p}</svg>`, T = Object.fromEntries(TOOLS.map(t => [t[0], t]));
    const GROUPS = [['cross',['cross']], ['line',['trend','ray','ext','arrow','hline','hray','vline','avwap']], ['chan',['channel','pfork','fib','fibext','prange']], ['wave',['ew5','ewabc','ewchk','xabcd']],
      ['shape',['rect','ellipse','brush']], ['text',['text']], ['pos',['pos']], ['measure',['measure','zoom']], ['zoomOut',[]], ['alert',['alert']]];
    this.groupPick = store.get('toolPick', {});
    const btn = ([g, list]) => { if(g === 'zoomOut') return `<button data-act="zoomOut" title="축소 (확대 전 화면으로)" aria-label="축소">${svg('<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21M7.5 10.5h6"/>')}</button>`; const k = this.groupPick[g] && list.includes(this.groupPick[g]) ? this.groupPick[g] : list[0], t = T[k];
      return `<div class="tg" data-g="${g}"><button data-tool="${k}" title="${t[1]}" aria-label="${t[1]}">${svg(t[2])}</button>${list.length > 1 ? `<button class="fly" data-fly="${g}" title="더 보기" aria-label="${t[1]} 묶음 펼치기"><svg viewBox="0 0 8 8"><path d="M2 1l3 3-3 3"/></svg></button>` : ''}</div>` };
    const AD_ICON = '<path d="M5 4l5.6 13.4 2-5.4 5.4-2z"/><path d="M17.5 2.5v4M15.5 4.5h4M19.5 14v3M18 15.5h3"/>';
    const draw = () => { $('tools').innerHTML = GROUPS.map(btn).join('')
      + `<button data-act="autoDraw" class="${LC.autoDraw && LC.autoDraw.st ? 'on' : ''}" title="오토 드로잉: 보이는 구간에 추세선·지지·저항·스윕·매물대 등을 대신 그려요 (골라서 넣을 수 있어요)" aria-label="오토 드로잉">${svg(AD_ICON)}</button>`
      + '<span class="tsep"></span>' + EXTRA.map(([k,t,p,act]) => `<button data-${act ? 'act' : 'x'}="${k}" title="${t}" aria-label="${t}">${svg(p)}</button>`).join('')
      + '<span class="tsep"></span>' + EXTRA2.map(([k,t,p]) => `<button data-act="${k}" title="${t}" aria-label="${t}">${svg(p)}</button>`).join(''); this.syncTools() };
    draw();
    $('tools').oncontextmenu = e => { const b = e.target.closest('[data-act="clear"]'); if(!b) return; e.preventDefault(); const r = b.getBoundingClientRect(); this.clearMenu(r.right + 6, r.top) };
    $('tools').onclick = e => { const f = e.target.closest('[data-fly]');
      if(f){ const g = f.dataset.fly, list = GROUPS.find(x => x[0] === g)[1], r = f.closest('.tg').getBoundingClientRect();
        document.querySelectorAll('.tfly').forEach(m => m.remove());
        const m = document.createElement('div'); m.className = 'tfly'; m.style.left = (r.right + 4) + 'px'; m.style.top = r.top + 'px';
        m.innerHTML = list.map(k => `<button data-k="${k}" class="${k === this.tool ? 'on' : ''}">${svg(T[k][2])}<span>${T[k][1]}</span>${LC.favBar.star(k)}</button>`).join('');
        document.body.appendChild(m);
        const off = ev => { if(!m.contains(ev.target)){ m.remove(); document.removeEventListener('mousedown', off, true) } }; setTimeout(() => document.addEventListener('mousedown', off, true));
        m.onclick = ev => { const s = ev.target.closest('[data-star]'); if(s){ LC.favBar.toggle(s.dataset.star); s.outerHTML = LC.favBar.star(s.dataset.star); return }
          const b = ev.target.closest('[data-k]'); if(!b) return; this.groupPick[g] = b.dataset.k; store.set('toolPick', this.groupPick); m.remove(); draw(); this.setTool(b.dataset.k) };
        return }
      const b = e.target.closest('button'); if(!b) return;
      if(b.dataset.tool) return this.setTool(this.tool === b.dataset.tool && b.dataset.tool !== 'cross' ? 'cross' : b.dataset.tool);
      const act = b.dataset.act, D = this.v && this.v.drawings;
      if(act === 'favBar') return LC.favBar.show(!LC.favBar.on());
      if(act){ if(!D) return; const r = b.getBoundingClientRect();
        if(act === 'zoomOut') return D.zoomOut();
        if(act === 'autoDraw') return LC.autoDraw && (LC.autoDraw.st ? LC.autoDraw.close() : LC.autoDraw.run(this.v));
        if(act === 'objList') return D.listModal();
        if(act === 'memo') return this.memo();
        if(act === 'clear') return this.eraser(this.tool !== 'eraser');
        return }
      const x = b.dataset.x;
      this[x] = !this[x]; if(x === 'magnet') store.set('magnet', this.magnet);
      if(x === 'hideInd') this.views.forEach(v => v.setIndsHidden(this.hideInd));
      this.syncTools() };
  },
  /* 휴대폰: 차트 왼쪽 아래 연필 단추 → 도구 고르기 */
  buildMobileDraw(){
    const main = document.querySelector('.main'); if(!main || $('mDraw')) return;
    const svg = p => `<svg viewBox="0 0 24 24">${p}</svg>`, T = Object.fromEntries(TOOLS.map(t => [t[0], t]));
    const LIST = ['trend','ray','hline','vline','channel','fib','fibext','rect','ellipse','pos','measure','prange','text','alert','arrow','pfork','ew5','ewabc','ewchk','brush','avwap'];
    const b = document.createElement('button'); b.id = 'mDraw'; b.setAttribute('aria-label', '그리기 도구'); main.appendChild(b);
    this.mDrawSync = () => { const on = this.tool && this.tool !== 'cross'; b.classList.toggle('on', on); if(!on && this._mOn) this.hint(''); this._mOn = on;
      b.innerHTML = on ? `${svg(T[this.tool] ? T[this.tool][2] : '')}<span>끝내기</span>` : `${svg('<path d="M4 20l1.2-4.6L16 4.6 19.4 8 8.6 18.8z"/><path d="M14 6.6l3.4 3.4"/>')}<span>그리기</span>` };
    b.onclick = () => {
      if(this.tool === 'ewchk' && this.v && this.v.drawings.draft && this.v.drawings.draft.pts.length > 3 && this.v.drawings.endDraft()) return;   /* 파동 검산기: 점을 3개 넘게 찍었으면 여기까지로 검산해요 */
      if(this.tool && this.tool !== 'cross'){ this.setTool('cross'); this.hint(''); return }
      const sh = document.createElement('div'); sh.className = 'msheet';
      sh.innerHTML = `<div class="ms-in"><div class="ms-h"><b>그리기</b><small class="dim">고른 뒤 차트를 눌러 점을 찍거나 끌어서 그려요</small></div>
        <div class="ms-g">${[...LC.favBar.list().filter(k => LIST.includes(k)), ...LIST.filter(k => !LC.favBar.has(k))].map(k => `<button data-k="${k}">${svg(T[k][2])}<span>${esc(T[k][1].replace(/ \(.*$/, ''))}</span></button>`).join('')}</div>
        <div class="ms-f"><button data-a="magnet" class="${this.magnet ? 'on' : ''}">자석 ${this.magnet ? '켬' : '끔'}</button><button data-a="erase">지우개</button><button data-a="undo">되돌리기</button><button data-a="list">작도 목록</button><button data-a="auto">오토 드로잉</button><button data-a="close">닫기</button></div></div>`;
      document.body.appendChild(sh);
      sh.onclick = e => { const k = e.target.closest('[data-k]'), a = e.target.closest('[data-a]');
        if(e.target === sh || (a && a.dataset.a === 'close')) return sh.remove();
        if(k){ sh.remove(); this.setTool(k.dataset.k); if(this.tool !== 'ewchk') this.hint('차트를 눌러 점을 찍거나, 손가락으로 끌어서 그려요'); return }
        if(!a || !this.v) return; const D = this.v.drawings;
        if(a.dataset.a === 'magnet'){ this.magnet = !this.magnet; store.set('magnet', this.magnet); this.syncTools(); a.classList.toggle('on', this.magnet); a.textContent = '자석 ' + (this.magnet ? '켬' : '끔') }
        if(a.dataset.a === 'undo') LC.undo.go();
        if(a.dataset.a === 'erase'){ sh.remove(); this.eraser(true); this.hint('지울 작도를 누르거나 손가락으로 지나가세요') }
        if(a.dataset.a === 'list'){ sh.remove(); D.listModal() }
        if(a.dataset.a === 'auto'){ sh.remove(); LC.autoDraw && LC.autoDraw.run(this.v) } };
    };
    this.mDrawSync();
  },
  syncTools(){
    this.mDrawSync && this.mDrawSync(); LC.favBar.sync(this.tool); document.querySelectorAll('#tools [data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === this.tool));
    document.querySelectorAll('#tools [data-x]').forEach(b => b.classList.toggle('on', !!this[b.dataset.x]));
    const eb = document.querySelector('#tools [data-act="clear"]'); if(eb) eb.classList.toggle('on', this.tool === 'eraser');
    if(this.tool !== 'eraser' && this._erOn) this.hint(''); this._erOn = this.tool === 'eraser';
    const mb = document.querySelector('#tools [data-act="memo"]'); if(mb && this.v) mb.classList.toggle('has', !!store.get('memo_' + this.v.sym, '')) },
  /* 종목 메모: 종목마다 한 장씩, 적어 두면 버튼에 점이 생겨요 */
  memo(){ const v = this.v; if(!v) return; const k = 'memo_' + v.sym;
    LC.modal(`메모 · ${v.sym}`, `<textarea class="inp memo-ta" id="memoTa" maxlength="4000" placeholder="이 종목에 대한 생각, 진입 계획, 주의할 점…">${esc(store.get(k, ''))}</textarea><p class="muted" style="margin:6px 0 0">적는 대로 저장돼요. 동기화를 켜 두면 다른 기기에서도 보여요.</p>`, mb => {
      const ta = mb.querySelector('#memoTa'); ta.focus(); ta.oninput = () => { store.set(k, ta.value); this.syncTools() } }, 'mid') },
  /* 지우개: 켜면 누르는 작도가 지워져요. 다시 누르거나 Esc로 꺼요 */
  eraser(on){ this.setTool(on ? 'eraser' : 'cross'); if(on){ this.hint('지울 작도를 누르거나 끌어서 지나가세요 · 다 지우려면 지우개를 오른쪽 클릭 · Esc 끝') } else this.hint('') },
  clearMenu(x, y){ const D = this.v && this.v.drawings; if(!D) return;
    LC.ctxMenu(x, y, [[this.tool === 'eraser' ? '지우개 끄기' : '지우개 켜기', () => this.eraser(this.tool !== 'eraser'), '누른 작도만 지워요'], '-', ['이 종목 작도 모두 지우기', () => D.clear()],
      ['알림선은 남기고 지우기', () => { D.snapshot(); D.items = D.items.filter(i => i.type === 'alert'); D.sel = null; D.msel = null; D.save(); D.updateBar() }],
      ['되돌리기  Ctrl+Z', () => LC.undo.go()], ['다시 하기  Ctrl+Y', () => LC.undo.go(true)]]) },
  setTool(t){
    const G = {trend:'line',ray:'line',ext:'line',arrow:'line',hline:'line',hray:'line',vline:'line',avwap:'line',channel:'chan',pfork:'chan',fib:'chan',fibext:'chan',prange:'chan',ew5:'wave',ewabc:'wave',ewchk:'wave',xabcd:'wave',rect:'shape',ellipse:'shape',brush:'shape'};
    if(G[t] && this.groupPick && this.groupPick[G[t]] !== t && document.querySelector(`#tools .tg[data-g="${G[t]}"]`)){ this.groupPick[G[t]] = t; store.set('toolPick', this.groupPick); this.buildTools() }
    this.tool = t; this.views.forEach(v => { v.drawings.draft = null; v.drawings._brush = null; v.box.classList.toggle('tool-on', t !== 'cross') }); this.syncTools();
    if(t === 'ewchk'){ this._wcOn = true; this.hint(LC.waveChk.hint(0, this.isPhone)) } else if(this._wcOn){ this._wcOn = false; this.hint('') } if(LC.mpage && LC.mpage.touch) LC.mpage.touch() },

  onKey(e){
    const tag = (e.target.tagName || '').toLowerCase(), typing = tag === 'input' || tag === 'textarea' || tag === 'select'; if(LC.undo.key(e, typing) || typing) return;
    const v = this.v;
    if(e.key === 'Escape'){ this.setTool('cross'); this.hint(''); if(v){ v.replayPick = false; v.drawings.setSel([]) } }
    else if(e.key === 'Enter' && v && v.drawings.endDraft()) e.preventDefault();   /* 파동 검산기: 여기까지 찍고 검산 */
    else if((e.key === 'Delete' || e.key === 'Backspace') && v && v.drawings.sels().length){ v.drawings.removeMany(v.drawings.sels()); e.preventDefault() }
    else if((e.ctrlKey || e.metaKey) && !e.altKey && v && /^Key[CVXA]$/.test(e.code || '') && this.drawKey(e.code.slice(3).toLowerCase(), v)) e.preventDefault();
    /* 자판이 한글이어도 되게 글쇠 자리(code)로 봐요. 숫자판의 Alt + 숫자는 윈도우가 특수 문자로 쓰니 위쪽 숫자만 */
    else if(e.altKey && !e.ctrlKey && !e.metaKey){ if(document.querySelector('.modal-bg,.pal-bg')) return; const c = e.code || '', d = /^Digit([1-9])$/.exec(c), m = { T:'trend', H:'hline', V:'vline', F:'fib', A:'alert', R:'rect', P:'pos', M:'measure', W:'avwap', X:'eraser' }[c ? c.replace(/^Key/, '') : e.key.toUpperCase()];
      if(d ? LC.favBar.key(+d[1]) : m){ if(m) m === 'eraser' ? this.eraser(this.tool !== 'eraser') : this.setTool(m); e.preventDefault() } }
    else if(e.shiftKey && e.key === 'ArrowRight' && v && v.replay){ v.replayStep(); e.preventDefault() }
    else if(e.shiftKey && e.key === 'ArrowLeft' && v && v.replay){ v.replayBack(); e.preventDefault() }
    else if(e.key === '/' && !e.ctrlKey){ this.symSearch(); e.preventDefault() }
    else if(e.key === '?' && !e.ctrlKey && !document.querySelector('.modal-bg')){ this.keysHelp(); e.preventDefault() }
    /* 차트에서 그냥 치기: 숫자는 분봉 칸(15 → 15분, 60 → 1시간, 4h, 1d · Enter), 글자는 그 글자로 종목 찾기. I는 지표 창 그대로 */
    else if(!e.ctrlKey && !e.altKey && !e.metaKey && v && !e.repeat && !document.querySelector('.modal-bg,.pal-bg,.tfbox')){
      if(/^[0-9]$/.test(e.key) && !e.shiftKey){ this.tfType(e.key); e.preventDefault() }
      else if(/^Key[A-HJ-Z]$/.test(e.code || '')){ this.symSearch(e.code.slice(3).toLowerCase()); e.preventDefault() } }
  },
  /* 분봉 칸: 숫자와 단위(s·m·h·d·w, 달은 M)를 치고 Enter. 칸 밖을 누르거나 Esc면 닫혀요 */
  tfType(first){ const v = this.v; if(!v) return; let txt = first;
    const box = document.createElement('div'); box.className = 'tfbox'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', '분봉 바꾸기'); document.body.appendChild(box);
    const name = tf => (LC.TF.find(x => x[0] === tf) || [, tf])[1];
    const draw = () => { const tf = LC.parseTf(txt), ok = tf && LC.tfOk(v.market, tf);
      box.innerHTML = `<b class="num">${esc(txt)}</b><span>${ok ? name(tf) + '봉 · <kbd>Enter</kbd>' : tf ? '이 시장엔 없는 분봉이에요' : '분봉: 15 · 60 · 240 · 4h · 1d · 1w'}</span>` };
    const close = () => { box.remove(); document.removeEventListener('keydown', key, true); document.removeEventListener('pointerdown', out, true) };
    const go = () => { const tf = LC.parseTf(txt); if(tf && LC.tfOk(v.market, tf)){ close(); if(tf !== v.tf){ v.setTf(tf); this.syncHeader() } } else { box.classList.remove('bad'); void box.offsetWidth; box.classList.add('bad') } };
    const key = e => { if(e.ctrlKey || e.metaKey || e.altKey) return; if(e.key.length > 1 && !/^(Escape|Enter|Backspace|Process|Shift)$/.test(e.key)){ close(); return } e.preventDefault(); e.stopPropagation(); if(e.key === 'Shift') return;
      if(e.key === 'Escape') return close(); if(e.key === 'Enter') return go();
      if(e.key === 'Backspace'){ txt = txt.slice(0, -1); return txt ? draw() : close() }
      if(txt.length < 6 && /^[0-9smhdwM]$/.test(e.key)) txt += e.key; else if(txt.length < 6 && /^Key[SMHDW]$/.test(e.code || '')) txt += e.shiftKey && e.code === 'KeyM' ? 'M' : e.code.slice(3).toLowerCase(); draw() };
    const out = e => { if(!box.contains(e.target)) close() };
    document.addEventListener('keydown', key, true); document.addEventListener('pointerdown', out, true); draw() },
  /* Ctrl+C·X: 고른 그림이 있고 글자를 고르지 않았을 때. Ctrl+V·A: 마지막으로 누른 곳이 차트일 때만 (다른 곳의 기본 동작은 그대로) */
  drawKey(k, v){ if(document.querySelector('.modal-bg,.pal-bg')) return false; const D = v.drawings, txtSel = window.getSelection ? String(window.getSelection()) : '';
    if(k === 'c' || k === 'x') return !txtSel && D.sels().length > 0 && D.copy(k === 'x');
    if(!this.chartFocus) return false;
    if(k === 'v') return D.paste() > 0;
    if(k === 'a') return D.selectAll();
    return false },
  keysHelp(){
    const K = [['Ctrl + K', '무엇이든 찾기 (기능·종목·지표·설정)'], ['/', '종목 찾기'], ['I', '지표 넣기·빼기'], ['?', '이 단축키 안내'], ['Esc', '그리기 취소 · 선택 풀기 · 창 닫기'], ['숫자 + Enter', '그 분봉으로 (15 → 15분, 60 → 1시간, 4h, 1d, 1w)'], ['아무 글자', '그 글자로 종목 찾기 (eth 15처럼 분봉까지 한 줄로)'], ['Del', '고른 그림 지우기'], ['Ctrl + Z', '되돌리기 (그림 · 지표)'], ['Ctrl + Y', '되돌린 것 다시 하기 (Ctrl + Shift + Z도 돼요)'], ['Ctrl + S', '지금 차트 저장 (지표 · 종목 · 칸 배치)'], ['Ctrl + 클릭', '그림 여러 개 고르기 (Shift + 클릭도 돼요)'], ['Ctrl + A', '이 차트 그림 모두 고르기'], ['Ctrl + C', '고른 그림 복사'], ['Ctrl + X', '고른 그림 잘라내기'], ['Ctrl + V', '붙여넣기 (다른 칸·다른 종목에도 돼요)'],
      ['Alt + T', '추세선'], ['Alt + H', '수평선'], ['Alt + V', '수직선'], ['Alt + R', '네모'], ['Alt + F', '피보나치'], ['Alt + A', '가격 알림선'], ['Alt + P', '롱/숏 포지션'], ['Alt + M', '재기'], ['Alt + W', '고정 VWAP'], ['Alt + X', '지우개 켜고 끄기'], ['Alt + 1 ~ 9', '위 줄 막대의 그 번째 도구 (다시 누르면 꺼져요)'],
      ['Shift + →', '리플레이에서 한 봉 앞으로'], ['마우스 휠', '차트 확대·축소'], ['왼쪽 버튼 꾹 누르기', '누른 가격까지 거리(%)와 근처 사건(스윕·거래량 몇 배·돌파·장악형·다이버전스) 이름표 보기'], ['오른쪽 클릭', '차트 설정']];
    LC.modal('단축키', `<div class="kh">${K.map(([k, d]) => `<div><span>${k.split(' + ').map(x => `<kbd>${esc(x)}</kbd>`).join(' + ')}</span><em>${d}</em></div>`).join('')}</div>`);
  },
  /* 처음 온 사람에게 3단계로 화면을 짚어 줘요 */
  tour(force){
    if(!force && store.get('tourDone', false)) return;
    const S = [['#tfs', '시간 단위', this.isPhone ? '자주 쓰는 시간 단위가 차트 바로 위 줄에 있어요. 옆으로 밀면 더 있고, ▾를 누르면 즐겨찾기를 바꿔요. 지표는 맨 아래 지표 탭에서 넣어요.' : '자주 쓰는 시간 단위가 여기 있어요. ▾를 누르면 다른 단위를 고르고 즐겨찾기를 바꿀 수 있어요. 지표는 옆의 지표 버튼에서 넣어요.'],
      this.isPhone ? ['#mnav [data-n=list]', '종목 목록', '아래 목록 탭에서 종목을 눌러 차트를 바꿔요. ☆을 누르면 내 목록에 담겨요. 차트 탭을 누르면 다시 차트로 와요.'] : ['aside', '종목 목록', '오른쪽 목록에서 종목을 눌러 차트를 바꿔요. ☆을 누르면 내 목록에 담겨요. 키보드 / 를 눌러도 찾을 수 있어요.'],
      [this.isPhone ? '#mnav [data-n=al]' : '#btnAl', '알림', '가격선, 급등락, 펀딩비, 거래대금 알림을 한곳에서 관리해요. 텔레그램을 이어 두면 창을 닫아도 휴대폰으로 받아요.']];
    /* 휴대폰 세로 화면: 차트 아래로 내려가면 무엇이 있는지 */
    if(this.isPhone && LC.mpage && LC.mpage.on) S.splice(1, 0, ['#mbar .mb-info', '차트 아래', '이 단추를 누르거나 위 줄을 위로 밀면 차트 아래로 내려가요. 현재가 · 24시간 정보, 지표 상태판, 기간별 등락, 호가 · 깊이 · 체결이 있어요. 차트 위에서는 위아래로 밀면 가격이, 옆으로 밀면 시간이 움직여요.']);
    let i = 0; const ov = document.createElement('div'); ov.className = 'tour'; document.body.appendChild(ov);
    const end = () => { ov.remove(); store.set('tourDone', true); removeEventListener('resize', show) };
    const show = () => { const [sel, t, d] = S[i], el = document.querySelector(sel), r = el && el.offsetParent ? el.getBoundingClientRect() : null;
      const hole = r ? `left:${r.left-6}px;top:${r.top-6}px;width:${r.width+12}px;height:${r.height+12}px` : 'left:50%;top:40%;width:0;height:0';
      const bw = 300, bx = r ? Math.max(12, Math.min(innerWidth - bw - 12, r.left + r.width/2 - bw/2)) : innerWidth/2 - bw/2;
      const by = r ? (r.bottom + 180 < innerHeight ? r.bottom + 14 : Math.max(12, r.top - 170)) : innerHeight * .4;
      ov.innerHTML = `<div class="tour-hole" style="${hole}"></div><div class="tour-box" style="left:${bx}px;top:${by}px;width:${bw}px"><small>${i+1} / ${S.length}</small><b>${t}</b><p>${d}</p>
        <div class="tour-b"><button class="tour-skip">건너뛰기</button><button class="tour-next">${i < S.length-1 ? '다음' : '시작하기'}</button></div></div>`;
      ov.querySelector('.tour-skip').onclick = end; ov.querySelector('.tour-next').onclick = () => { if(++i >= S.length) end(); else show() } };
    addEventListener('resize', show); show();
  },

  /* 지표 고르기 */
  /* 지표 찾기 창: 검색, 분류, 즐겨찾기, 지금 차트에 있는 지표 */
  indModal(){ if(this.v) LC.indPick.open(this) },

  /* 오른쪽 창 */
  buildAside(){
    this.panels.sort((a, b) => { const i = ORDER.indexOf(a.id), j = ORDER.indexOf(b.id); return (i < 0 ? 99 : i) - (j < 0 ? 99 : j) });
    const body = $('asideBody'), rail = $('rail'), svg = p => `<svg viewBox="0 0 24 24">${p}</svg>`;
    this.railHide = store.get('railHide', ['paper','pf']);
    const GRP = { list:0, ind:0, tb:0, fs:0, ews:0, mysc:0, flow:1, book:1, move:1, journal:1, arb:2, news:2, x:2, whale:3, paper:3, pf:3 };
    const btn = p => { const r = RAIL[p.id] || [p.label, null]; return `<button data-p="${p.id}" title="${esc(p.label)}">${svg(p.icon || r[1] || '<circle cx="12" cy="12" r="6"/>')}<span>${esc(r[0])}</span></button>` };
    this.drawRail = () => { let g = -1, h = '';
      this.panels.filter(p => !this.railHide.includes(p.id)).forEach(p => { const k = GRP[p.id] ?? 4; if(g >= 0 && k !== g) h += '<span class="tsep"></span>'; g = k; h += btn(p) });
      rail.innerHTML = h + '<span class="tsep"></span><button data-x="more" title="더 보기 · 아이콘 고르기">' + svg('<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>') + '<span>더보기</span></button>'
        + '<button data-href="scalp.html" title="스캘핑 화면 (새 페이지)">' + svg('<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>') + '<span>스캘핑</span></button>'
        + '<button data-href="news.html" title="뉴스 화면 (새 페이지)">' + svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 8h10M7 12h10M7 16h6"/>') + '<span>뉴스판</span></button>'
        + '<button data-x="market" title="위젯 · 시장 자료">' + svg('<rect x="3" y="3" width="8" height="8"/><rect x="13" y="3" width="8" height="5"/><rect x="13" y="10" width="8" height="11"/><rect x="3" y="13" width="8" height="8"/>') + '<span>위젯</span></button>';
      rail.querySelectorAll('[data-p]').forEach(b => b.classList.toggle('on', b.dataset.p === this.panelId && !this.asideHidden));
      const mb = rail.querySelector('[data-x=more]'); mb.classList.toggle('on', this.railHide.includes(this.panelId) && !this.asideHidden); fitRail() };
    /* 화면이 낮아서 오른쪽 아이콘이 다 안 들어가면, 칸 높이를 줄이고 그래도 넘치면 글자를 숨겨요 (아래쪽 아이콘이 잘려 안 보이지 않게) */
    const fit1 = el => { if(!el) return; el.classList.remove('tight', 'tight2', 'tight3', 'tight4', 'tight5'); if(getComputedStyle(el).flexDirection === 'row' || el.offsetParent === null) return;
      if(el.scrollHeight <= el.clientHeight + 1) return; el.classList.add('tight');
      if(el.scrollHeight > el.clientHeight + 1){ el.classList.remove('tight'); el.classList.add('tight2') }
      if(el.scrollHeight > el.clientHeight + 1) el.classList.add('tight3');
      if(el.scrollHeight > el.clientHeight + 1) el.classList.add('tight4');
      if(el.scrollHeight > el.clientHeight + 1) el.classList.add('tight5') };
    const fitRail = () => { fit1(rail); fit1($('tools')) };
    window.addEventListener('resize', () => { clearTimeout(this._fitT); this._fitT = setTimeout(fitRail, 150) });
    this.drawRail(); setTimeout(fitRail, 600);
    const pickIcons = () => LC.modal('오른쪽 아이콘 고르기', `<p class="muted">줄에 늘 보일 칸을 골라요. 뺀 칸은 "더보기"에서 열 수 있어요.</p>${this.panels.map(p => `<label class="srow"><span><input type="checkbox" data-rp="${p.id}" ${this.railHide.includes(p.id) ? '' : 'checked'}> ${esc(p.label)}</span></label>`).join('')}`, mb => {
      mb.addEventListener('change', e => { const c = e.target.closest('[data-rp]'); if(!c) return; const id = c.dataset.rp;
        this.railHide = c.checked ? this.railHide.filter(x => x !== id) : [...this.railHide, id]; store.set('railHide', this.railHide); this.drawRail() }) });
    body.innerHTML = this.panels.map(p => `<div class="pn" data-p="${p.id}" hidden></div>`).join('');
    this.panels.forEach(p => p.mount(body.querySelector(`.pn[data-p="${p.id}"]`), this));
    rail.onclick = e => { const b = e.target.closest('button'); if(!b) return; if(b.dataset.href){ const v = this.v; location.href = b.dataset.href + (v ? '?s=' + encodeURIComponent(v.sym) : ''); return } if(b.dataset.x === 'market') return LC.widgets.menu(b);
      if(b.dataset.x === 'more'){ const r = b.getBoundingClientRect(), hid = this.panels.filter(p => this.railHide.includes(p.id));
        return LC.ctxMenu(r.left - 210, r.top, [...hid.map(p => [p.label, () => { this.toggleAside(false); this.showPanel(p.id) }]), ...(hid.length ? ['-'] : []), ['아이콘 고르기…', pickIcons], ['알림 목록…', () => LC.srv.alerts()], ['내 서버 · 텔레그램 · 동기화…', () => LC.srv.open()], ['아이콘 크기: ' + ({ m:'보통', l:'크게', xl:'아주 크게' })[store.get('iconSize', 'l')] + ' → ' + ({ m:'크게', l:'아주 크게', xl:'보통' })[store.get('iconSize', 'l')], () => { const n = ({ m:'l', l:'xl', xl:'m' })[store.get('iconSize', 'l')]; store.set('iconSize', n); document.documentElement.dataset.ic = n; this.drawRail(); LC.toast('아이콘 크기: ' + ({ m:'보통', l:'크게', xl:'아주 크게' })[n]) }], ['단축키 보기  ?', () => this.keysHelp()], ['처음 안내 다시 보기', () => this.tour(true)], [this.asideHidden ? '오른쪽 창 열기' : '오른쪽 창 닫기', () => this.toggleAside(!this.asideHidden)]]) }
      if(b.dataset.p === this.panelId && !this.asideHidden) return this.toggleAside(true); this.toggleAside(false); this.showPanel(b.dataset.p) };
    /* 왼쪽 가장자리를 끌어 너비 조절 */
    const app = document.querySelector('.app'), grip = $('asideGrip');
    const setW = w => { w = Math.max(260, Math.min(720, w)); app.style.setProperty('--asideW', w + 'px'); return w };
    setW(store.get('asideW', 340));
    grip.ondblclick = () => { setW(340); store.set('asideW', 340); window.dispatchEvent(new Event('resize')) }; grip.title = '끌어서 너비 조절 · 두 번 누르면 처음 너비';
    grip.onmousedown = e => { e.preventDefault(); grip.classList.add('on'); const x0 = e.clientX, w0 = $('asideBody').offsetWidth; let w = w0;
      const mv = ev => { w = setW(w0 + x0 - ev.clientX); this.views.forEach(v => v.resize && v.resize()) };
      const up = () => { grip.classList.remove('on'); store.set('asideW', w); document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); window.dispatchEvent(new Event('resize')) };
      document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up) };
    this.asideReady = true;
    this.showPanel(store.get('panel', this.panels[0] && this.panels[0].id));
    if(store.get('asideHidden', false)) this.toggleAside(true);
    if(this.v) this.panels.forEach(p => p.onSymbol && p.onSymbol(this.v));
    this.renderTabs();
  },
  /* 휴대폰 (760px 이하, 또는 가로로 눕힌 휴대폰): 차트 아래에 시간 단위·그리기·되돌리기 줄, 맨 아래에 목록 · 차트 · 지표 · 알림 · 메뉴 탭.
     위 메뉴의 시간 단위 칸과 그리기 단추를 옮겨 와서 같은 동작을 그대로 써요. 넓어지면 제자리로 돌려놔요 */
  buildPhone(){
    const mq = matchMedia('(max-width:760px), (max-height:500px) and (pointer:coarse)'), bar = $('mbar'), nav = $('mnav'), tfs = $('tfs'), md = $('mDraw');
    if(!bar || !nav || !tfs) return;
    const svg = p => `<svg viewBox="0 0 24 24">${p}</svg>`, home = document.createComment('tfs');
    tfs.parentNode.insertBefore(home, tfs);
    bar.innerHTML = '<button class="mb-sym" id="mSym" title="눌러서 종목 찾기 · 위아래로 밀면 내 목록의 다음/앞 종목"><span class="mb-l1"><b>-</b><i class="mb-chg num"></i></span><span class="mb-px num"></span><small class="mb-next"></small></button><span class="mb-sep"></span><button class="mb-b" data-m="undo" title="작도 되돌리기" aria-label="작도 되돌리기">' + svg('<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 010 11H11"/>') + '</button>';
    bar.onclick = e => { const b = e.target.closest('[data-m]'); if(!b || !this.v) return; if(b.dataset.m === 'undo') LC.undo.go() };
    /* 종목 칸: 누르면 종목 찾기, 위로 밀면 내 목록의 다음 종목, 아래로 밀면 앞 종목 (휴대폰 위 줄 왼쪽 종목 칸) */
    this.bindSymSwipe = ms => { let sy = null, sx = 0, moved = false;
      ms.addEventListener('pointerdown', e => { sy = e.clientY; sx = e.clientX; moved = false; try{ ms.setPointerCapture(e.pointerId) }catch(_){} });
      ms.addEventListener('pointermove', e => { if(sy != null && Math.abs(e.clientY - sy) > 10) moved = true });
      ms.addEventListener('pointerup', e => { if(sy == null) return; const dy = e.clientY - sy, dx = e.clientX - sx; sy = null;
        if(Math.abs(dy) > 24 && Math.abs(dy) > Math.abs(dx)) return this.mSymStep(dy < 0 ? 1 : -1);
        if(!moved) this.symSearch() });
      ms.addEventListener('pointercancel', () => { sy = null }) };
    this.bindSymSwipe($('mSym'));
    const NAV = [['list', '목록', '<path d="M4 6h16M4 12h16M4 18h16"/>'],
      ['chart', '차트', '<path d="M8 3.5v3.5M8 17v3.5M16 3.5v2.5M16 16v4.5"/><rect x="5.5" y="7" width="5" height="10" rx="1"/><rect x="13.5" y="6" width="5" height="10" rx="1"/>'],
      ['sig', '신호', '<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="2"/><path d="M12 1.8v4.4M12 17.8v4.4M1.8 12h4.4M17.8 12h4.4"/>'],
      ['ind', '지표', '<path d="M3 17l5-6 4 4 9-10"/><path d="M15 5h6v6"/>'],
      ['al', '알림', '<path d="M6 16v-5a6 6 0 0112 0v5l2 2H4z"/><path d="M10 20.5a2 2 0 004 0"/>'],
      ['menu', '메뉴', '<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>']];
    nav.innerHTML = NAV.map(([k, n, p]) => `<button data-n="${k}">${svg(p)}<span>${n}</span></button>`).join('');
    /* 아래 탭은 창이 떠 있어도 늘 위에 있어서 한 번에 넘어가요: 누르면 떠 있던 창 · 메뉴를 모두 닫고 그 탭을 열어요 (쌓이지 않게).
       지금 열린 탭을 다시 누르면 닫기만 해요. 탭에서 연 창은 탭 위 화면을 채우는 한 장으로 보여요 (data-nav) */
    nav.onclick = e => { const b = e.target.closest('[data-n]'); if(!b) return; const k = b.dataset.n, cur = this.mNavCur(), pop = !!document.querySelector('.msheet,.modal-bg');
      this.mCloseAll();
      if(k === 'chart'){ if(cur === 'chart' && !pop){ const ap = document.querySelector('.app'); if(ap && ap.scrollTop > 0) ap.scrollTo({ top: 0, behavior: 'smooth' }) } return this.mPanel(false) }   /* 차트 탭을 다시 누르면 맨 위(차트)로 */
      if(k === 'list') return this.mPn && this.panelId === 'list' && !pop ? this.mPanel(false) : this.mPanel('list');
      if(k === 'sig') return this.mSig(cur === 'sig' && !pop);
      if(k === cur && pop) return this.mNavSync();
      this._navAt = [k, Date.now()];
      if(k === 'ind'){ if(this.mPn) this.mPanel(false); return this.indModal() }
      if(k === 'al'){ if(this.mPn) this.mPanel(false); return $('btnAl').click() }
      if(k === 'menu') return this.mMenu() };
    /* 창이 뜨고 닫힐 때 아래 탭 불 맞추기 · 탭(또는 메뉴)에서 바로 연 창에 표시 */
    new MutationObserver(R => { let hit = false;
      for(const r of R){ for(const n of r.addedNodes){ if(n.nodeType !== 1) continue; if(n.classList.contains('modal-bg')){ hit = true; const a = this._navAt; if(a && Date.now() - a[1] < 2500){ n.dataset.nav = a[0]; this._navAt = null } } else if(n.classList.contains('msheet')) hit = true }
        for(const n of r.removedNodes) if(n.nodeType === 1 && (n.classList.contains('modal-bg') || n.classList.contains('msheet'))) hit = true }
      if(hit && this.isPhone) this.mNavSync() }).observe(document.body, { childList: true });
    const navH = () => document.documentElement.style.setProperty('--mnav-h', (this.isPhone && nav.offsetHeight ? nav.offsetHeight : 0) + 'px');
    window.addEventListener('resize', navH);
    const dot = () => { const b = nav.querySelector('[data-n=al]'), d = b && b.querySelector('.al-dot'), on = store.get('alertUnseen', false); if(!b) return; if(on && !d) b.insertAdjacentHTML('beforeend', '<i class="al-dot"></i>'); else if(!on && d) d.remove() };
    window.addEventListener('lc-alert', dot); dot();
    /* 오늘 볼 신호가 새로 생겼는데 아직 안 봤으면 "신호" 단추에 점 (js/nowsig.js) */
    const sdot = () => { const b = nav.querySelector('[data-n=sig]'), d = b && b.querySelector('.al-dot'), on = !!(LC.nowSig && LC.nowSig.news); if(!b) return; b.setAttribute('aria-label', on ? '신호 (오늘 볼 신호가 새로 있어요)' : '신호'); if(on && !d) b.insertAdjacentHTML('beforeend', '<i class="al-dot"></i>'); else if(!on && d) d.remove() };
    window.addEventListener('lc-now', sdot); sdot();
    const place = () => { const on = this.isPhone = mq.matches;
      if(on){ if(tfs.parentNode !== bar) bar.insertBefore(tfs, $('mSym').nextSibling); if(md && md.parentNode !== bar) bar.insertBefore(md, bar.querySelector('[data-m=undo]')) }
      else { if(tfs.parentNode === bar) home.parentNode.insertBefore(tfs, home.nextSibling); if(md && md.parentNode === bar) document.querySelector('.main').appendChild(md); if(this.mPn) this.mPanel(false) }
      document.documentElement.classList.toggle('m-ph', on); navH();
      this.mNavSync(); this.mTfMarks(); this.mSymSync(); LC.mpage && LC.mpage.apply(); this.tfInView && this.tfInView() };
    mq.addEventListener ? mq.addEventListener('change', place) : mq.addListener(place);
    LC.mpage && LC.mpage.init(this);
    place();
    addEventListener('beforeinstallprompt', e => { e.preventDefault(); this._bip = e });
    store.set('visits', store.get('visits', 0) + 1); setTimeout(() => this.installHint(), 25000);
  },
  /* 즐겨찾기(내 목록) 넣기·빼기: 종목 찾기의 ☆와 휴대폰 세로 화면 위 가격 칸의 ☆가 같이 써요 */
  favOf(m){ const LP = this.panels.find(p => p.id === 'list'); return LP && LP.favs ? LP.favs(m) : store.get('favs_' + m, []) },
  favToggle(sy, m){ const A = LC.assets, LP = this.panels.find(p => p.id === 'list'), f = this.favOf(m), had = f.includes(sy); store.set('favs_' + m, had ? f.filter(x => x !== sy) : [...f, sy]);
    if(had) ['futures', 'spot'].forEach(k => { const o = store.get('lsFavOrd_' + k, null); if(o && o.includes(m + '|' + sy)) store.set('lsFavOrd_' + k, o.filter(x => x !== m + '|' + sy)) });
    LC.toast && LC.toast(had ? `즐겨찾기에서 뺐어요 · ${A.base(sy)}` : `즐겨찾기(내 목록)에 넣었어요 · ${A.base(sy)}`, '', 1800); try{ LP && LP.render && LP.render() }catch(e){} LC.fav.sync(); return !had },
  /* 휴대폰 아래 줄 종목 칸: 이름 · 지금 가격 · 오늘 등락 */
  mSymSync(){ const el = this.isPhone && $('mSym'), v = this.v; if(!el || !v) return;
    const nm = v.market === 'hl' ? (v.sym.split(':')[1] || v.sym) : LC.assets.base(v.sym), t = (this.tickers[v.market] || {})[v.sym], px = v.last && v.loadedSym === v.sym ? v.last.close : t && t.c;
    const b = el.querySelector('b'), sp = el.querySelector('.mb-px'), ch = el.querySelector('.mb-chg'), pt = px ? LC.fmtN(px, v.prec) : '-', P = px ? LC.day.pct(v.market, v.sym, px, 1) : null, ct = P == null ? '' : LC.day.text(P), cc = 'mb-chg num ' + LC.day.cls(P);
    if(b.textContent !== nm) b.textContent = nm; if(sp.textContent !== pt) sp.textContent = pt; if(ch.textContent !== ct) ch.textContent = ct; if(ch.className !== cc) ch.className = cc;
    /* 내 목록 다음 종목을 밑에 살짝 (위로 밀면 그 종목으로) */
    const nx = this.mSymNext(1), nt = nx ? '↑ ' + (nx[1] === 'hl' ? (nx[0].split(':')[1] || nx[0]) : LC.assets.base(nx[0])) : '', ne = el.querySelector('.mb-next'); if(ne && ne.textContent !== nt) ne.textContent = nt },
  /* 내 목록 순서대로 다음(1)·앞(-1) 종목 */
  /* 내 목록에서 다음(1)·앞(-1) 종목 [종목, 시장]. 목록이 비었거나 지금 종목 하나뿐이면 null */
  mSymNext(d){ const P = this.panels.find(p => p.id === 'list'), v = this.v; if(!P || !P.favRows || !v) return null; let R = []; try{ R = P.favRows(v.market === 'hl' ? 'futures' : v.market) || [] }catch(e){} if(!R.length) return null;
    const i = R.findIndex(r => r[0] === v.sym && r[1] === v.market), n = R[((i < 0 ? (d > 0 ? -1 : 0) : i) + d + R.length) % R.length]; return n && !(n[0] === v.sym && n[1] === v.market) ? n : null },
  mSymStep(d){ const P = this.panels.find(p => p.id === 'list'), v = this.v; if(!P || !P.favRows || !v) return;
    const R = P.favRows(v.market === 'hl' ? 'futures' : v.market); if(!R.length) return LC.toast('내 목록이 비어 있어요. 목록에서 ☆을 눌러 담아요');
    const n = this.mSymNext(d); if(!n) return;
    [$('mSym')].forEach(el => { if(el){ el.classList.remove('sw-up', 'sw-dn'); void el.offsetWidth; el.classList.add(d > 0 ? 'sw-up' : 'sw-dn') } });
    this.openSymbol(n[0], n[1], true); this.mSymSync() },
  /* 휴대폰 브라우저로 두 번째 이상 들어왔을 때 한 번만: 홈 화면에 추가하면 주소창 없이 전체 화면으로 써요 */
  installHint(force){
    const solo = matchMedia('(display-mode: standalone)').matches || navigator.standalone; if(solo){ if(force) LC.toast('이미 앱으로 열려 있어요'); return }
    if(!force && (!this.isPhone || store.get('instHint', 0) || (store.get('visits', 0) < 2) || document.querySelector('.tour,.modal-bg'))) return;
    document.querySelectorAll('.inst-h').forEach(x => x.remove()); store.set('instHint', Date.now());
    const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), bip = this._bip;
    const d = document.createElement('div'); d.className = 'inst-h';
    d.innerHTML = `<div><b>앱처럼 쓰기</b><p>${bip ? '홈 화면에 추가하면 주소창 없이 차트를 화면 가득 볼 수 있어요.' : ios ? 'Safari 아래 공유 단추(네모에 화살표)를 누르고 "홈 화면에 추가"를 고르면 주소창 없이 화면 가득 써요.' : '브라우저 메뉴(⋮)에서 "홈 화면에 추가" 또는 "앱 설치"를 고르면 주소창 없이 화면 가득 써요.'}</p>${bip ? '<button class="inst-go">홈 화면에 추가</button>' : ''}</div><button class="inst-x" aria-label="닫기">✕</button>`;
    document.body.appendChild(d);
    d.querySelector('.inst-x').onclick = () => d.remove();
    const go = d.querySelector('.inst-go'); if(go) go.onclick = async () => { d.remove(); try{ bip.prompt(); await bip.userChoice }catch(e){} this._bip = null };
    if(!force) setTimeout(() => d.remove(), 20000) },
  /* 휴대폰: 차트 위 '여러 분봉 요약' 띠 대신, 아래 시간 단위 칸 밑에 그 분봉 추세를 초록(위)·빨강(아래) 짧은 줄로 보여 줘요 */
  mTfMarks(){ const D = this.isPhone && LC.mtf && LC.mtf.on ? LC.mtf.data || {} : {};
    document.querySelectorAll('#tfs [data-tf]').forEach(b => { const d = D[b.dataset.tf], up = !!d && d.tr > 0, dn = !!d && d.tr < 0; b.classList.toggle('mt-up', up); b.classList.toggle('mt-dn', dn);
      if(up || dn) b.title = b.textContent + ' 추세: ' + (up ? '위 방향' : '아래 방향') + (d.rsi != null ? ' · RSI ' + Math.round(d.rsi) : ''); else b.removeAttribute('title') }) },
  /* 지금 보이는 아래 탭: 메뉴 시트 > 탭에서 연 창(맨 위) > 오른쪽 창 > 차트 */
  mNavCur(){ if(document.querySelector('.msheet')) return 'menu'; const M = document.querySelectorAll('.modal-bg[data-nav]'); if(M.length) return M[M.length - 1].dataset.nav;
    return !this.mPn ? 'chart' : this.panelId === 'list' ? 'list' : this.panelId === 'mysc' ? 'sig' : 'menu' },
  /* 아래 "신호" 단추: 이 페이지에서 처음 누르거나 오늘 볼 신호가 새로 있으면 "지금" 탭을, 그 뒤로는 마지막에 보던 탭을 열어요 (목록과 차트를 오갈 때 보던 자리로 돌아오게).
     열려 있을 때 다시 누르면 "지금" 탭으로, "지금" 탭이면 차트로 */
  mSig(open){ const W = LC.panels.find(p => p.id === 'mysc'), now = 'sc_now'; if(open && W.tab() === now) return this.mPanel(false); const id = open || !this._sigOn || (LC.nowSig && LC.nowSig.news) ? now : W.tab(); this._sigOn = true; W.open(id) },
  mNavSync(){ const nav = $('mnav'); if(!nav) return; const k = this.mNavCur();
    nav.querySelectorAll('[data-n]').forEach(b => b.classList.toggle('on', b.dataset.n === k)) },
  /* 떠 있는 창 · 메뉴를 모두 닫아요 (창마다 닫을 때 할 일은 그대로) */
  mCloseAll(){ document.querySelectorAll('.msheet').forEach(x => x.remove());
    [...document.querySelectorAll('.modal-bg')].reverse().forEach(bg => { try{ bg._close ? bg._close() : bg.remove() }catch(e){ bg.remove() } }) },
  /* 휴대폰에서 오른쪽 창은 차트 자리를 덮는 한 화면이에요 (닫으면 다시 차트) */
  mPanel(id){ this.mPn = !!id; document.querySelector('.app').classList.toggle('m-pn', this.mPn); if(id) this.showPanel(id); this.mNavSync(); window.dispatchEvent(new Event('resize')); LC.mpage && LC.mpage.tick() },
  /* 휴대폰 메뉴: 위 메뉴·아래 줄·오른쪽 줄에 있던 나머지를 한 장에 모아요 */
  mMenu(){
    document.querySelectorAll('.msheet').forEach(x => x.remove());
    const svg = p => `<svg viewBox="0 0 24 24">${p}</svg>`, v = this.v, WI = ((LC.widgets && LC.widgets.items) || []).filter(x => x !== '-');
    const NM = { ind:'차트 지표', tb:'돌파 스캐너', fs:'페이드 스캐너', ews:'타점 스캐너', flow:'체결·청산', book:'호가', move:'급등락', journal:'매매 일지', arb:'차익', news:'뉴스', x:'X 피드', whale:'고래', paper:'가상 매매', pf:'포트폴리오' };
    const PN = this.panels.filter(p => p.id !== 'list'), pIc = p => p.icon || (RAIL[p.id] && RAIL[p.id][1]) || '<circle cx="12" cy="12" r="6"/>';
    const T = [['replay', v && v.replay ? '리플레이 끝' : '리플레이', '<path d="M11 6l-6 6 6 6zM19 6l-6 6 6 6z"/>'],
      ['bt', '백테스트', '<path d="M4 4v16h16"/><path d="M7 14l4-4 3 3 5-6"/>'],
      ['find', '무엇이든 찾기', '<circle cx="11" cy="11" r="6"/><path d="M16 16l4 4"/>'],
      ['set', '차트 설정', '<circle cx="12" cy="12" r="3"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8"/>'],
      ['shot', '그림 저장', '<rect x="3" y="7" width="18" height="13" rx="2.5"/><circle cx="12" cy="13.5" r="3.5"/><path d="M8.5 7l1.5-3h4l1.5 3"/>'],
      ['theme', this.theme === 'light' ? '어두운 화면' : '밝은 화면', '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 000 16z" fill="currentColor"/>'],
      ['cal', '경제 일정', '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'],
      ['srv', '텔레그램·서버', '<path d="M21 4L3 11l6 2.5M21 4l-4 16-8-6.5M21 4L9 13.5V19l3-3"/>'],
      ['stat', '연결 상태', '<path d="M2.5 9a14 14 0 0119 0M5.5 12.5a9.5 9.5 0 0113 0M8.5 16a5 5 0 017 0"/><circle cx="12" cy="19.3" r="1"/>'],
      ['log', '업데이트', '<path d="M12 3l2.2 5.5L20 9.3l-4.4 3.8L17 19l-5-3.2L7 19l1.4-5.9L4 9.3l5.8-.8z"/>'],
      ['scalp', '스캘핑 화면', '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>'],
      ['news', '뉴스판', '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 8h10M7 12h10M7 16h6"/>'],
      ['inst', '앱으로 설치', '<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M12 8v7M9 12l3 3 3-3"/>'],
      ['tour', '처음 안내', '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 114 2c-.9.6-1.5 1.1-1.5 2.2M12 17.2v.1"/>']];
    const pct = $('btnPct').classList.contains('on');
    /* 자주 쓰는 것: 메뉴에서 누른 횟수를 세어 두 번 넘게 쓴 것 8개를 맨 위에 모아요 */
    const use = store.get('msUse', {}), btnOf = k => { const [t, id] = [k.slice(0, 1), k.slice(2)];
      if(t === 'p'){ const p = PN.find(x => x.id === id); return p ? `<button data-p="${p.id}">${svg(pIc(p))}<span>${esc(NM[p.id] || p.label)}</span></button>` : '' }
      if(t === 't'){ const x = T.find(y => y[0] === id); return x ? `<button data-t="${x[0]}">${svg(x[2])}<span>${esc(x[1])}</span></button>` : '' }
      if(t === 'w'){ const x = WI.find(y => y[0] === id); return x ? `<button data-w="${esc(x[0])}">${x[3]}<span>${esc(x[1])}</span></button>` : '' } return '' };
    const top = Object.entries(use).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).map(([k]) => btnOf(k)).filter(Boolean).slice(0, 8);
    const sh = document.createElement('div'); sh.className = 'msheet';
    sh.innerHTML = `<div class="ms-in mm"><div class="ms-h"><b>메뉴</b><small class="dim">${esc(v ? v.sym + ' · ' + (LC.TF.find(t => t[0] === v.tf) || [0, v.tf])[1] : '')}</small></div>
      ${top.length ? `<h6>자주 쓰는 것</h6><div class="ms-g ms-top">${top.join('')}</div>` : ''}
      <h6>창</h6><div class="ms-g">${PN.map(p => `<button data-p="${p.id}" class="${this.mPn && this.panelId === p.id ? 'on' : ''}">${svg(pIc(p))}<span>${esc(NM[p.id] || p.label)}</span></button>`).join('')}</div>
      <h6>차트</h6>
      <div class="mm-row"><button data-mk="futures" class="${v && v.market === 'futures' ? 'on' : ''}">선물</button><button data-mk="spot" class="${v && v.market === 'spot' ? 'on' : ''}">현물</button>
        <select data-a="type" aria-label="차트 종류">${CHART_TYPES.map(([k, n]) => `<option value="${k}"${v && v.type === k ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>
        <button data-a="pct" class="${pct ? 'on' : ''}" title="퍼센트 눈금">%</button><button data-a="logs" class="${v && v.log ? 'on' : ''}" title="로그 눈금">log</button></div>
      <div class="mm-row">${RANGES.map(([n, tf]) => `<button data-rg="${tf}" title="${esc(n)} 보기">${esc(n)}</button>`).join('')}</div>
      <div class="ms-g">${T.map(([k, n, p]) => `<button data-t="${k}">${svg(p)}<span>${esc(n)}</span></button>`).join('')}</div>
      ${WI.length ? `<h6>위젯 · 시장 자료</h6><div class="ms-g">${WI.map(x => `<button data-w="${esc(x[0])}">${x[3]}<span>${esc(x[1])}</span></button>`).join('')}</div>` : ''}
      <div class="ms-f"><button data-a="close">닫기</button></div></div>`;
    document.body.appendChild(sh);
    const go = f => { sh.remove(); this._navAt = ['menu', Date.now()]; f(); setTimeout(() => { if(this._navAt && this._navAt[0] === 'menu') this._navAt = null }, 0) };
    sh.onchange = e => { if(e.target.dataset.a === 'type' && this.v){ this.v.setType(e.target.value); $('typeSel').value = e.target.value } };
    sh.onclick = e => { if(e.target === sh) return sh.remove(); const b = e.target.closest('button'); if(!b) return; const d = b.dataset;
      if(d.a === 'close') return sh.remove();
      const uk = d.p ? 'p:' + d.p : d.t ? 't:' + d.t : d.w ? 'w:' + d.w : ''; if(uk){ const u = store.get('msUse', {}); u[uk] = (u[uk] || 0) + 1; store.set('msUse', u) }
      if(d.p) return go(() => this.mPanel(d.p));
      if(d.mk){ const t = $('mkt').querySelector(`[data-m="${d.mk}"]`); return go(() => t && t.click()) }
      if(d.a === 'pct'){ $('btnPct').click(); b.classList.toggle('on', $('btnPct').classList.contains('on')); sh.querySelector('[data-a=logs]').classList.toggle('on', !!(this.v && this.v.log)); return }
      if(d.a === 'logs'){ $('btnLog').click(); b.classList.toggle('on', !!(this.v && this.v.log)); sh.querySelector('[data-a=pct]').classList.toggle('on', $('btnPct').classList.contains('on')); return }
      if(d.rg) return go(() => { if(this.v){ this.v.setTf(d.rg); this.syncHeader() } });
      if(d.w) return go(() => LC.widgets.open(d.w));
      const sym = this.v ? '?s=' + encodeURIComponent(this.v.sym) : '';
      const A = { replay:() => $('btnReplay').click(), bt:() => LC.bt && LC.bt.open(), find:() => $('btnFind').click(), set:() => $('btnSet').click(), shot:() => $('btnShot').click(),
        theme:() => $('btnTheme').click(), cal:() => $('calChip').click(), srv:() => LC.srv && LC.srv.open(), stat:() => $('hStat').click(), log:() => $('btnLog2').click(),
        scalp:() => { location.href = 'scalp.html' + sym }, news:() => { location.href = 'news.html' + sym }, tour:() => this.tour(true), inst:() => this.installHint(true) };
      if(A[d.t]) go(A[d.t]) };
  },
  toggleAside(hide){ if(this.isPhone) return this.mPanel(hide ? false : (this.panelId || 'list')); this.asideHidden = hide; store.set('asideHidden', hide); document.querySelector('aside').style.display = hide ? 'none' : ''; document.querySelector('.app').classList.toggle('aside-off', hide);
    document.querySelector('.app').style.setProperty('--asideW', hide ? '0px' : store.get('asideW', 340) + 'px');
    this.drawRail && this.drawRail(); window.dispatchEvent(new Event('resize')) },
  /* 탭을 30초 넘게 안 봤다가 다시 보면, 그 사이 빠졌을 수 있는 봉을 채워요 */
  watchWake(){ let hidAt = 0; document.addEventListener('visibilitychange', () => { if(document.hidden){ hidAt = Date.now(); return } if(hidAt && Date.now() - hidAt > 30000) this.views.forEach(v => v.backfill()) });
    let tick = Date.now(); setInterval(() => { const now = Date.now(); if(now - tick > 60000) this.views.forEach(v => v.backfill());
      /* 실시간이 끊긴 동안에도 15초마다 봉을 받아와 차트가 멈춰 보이지 않게 해요 */
      else if(!document.hidden) this.views.forEach(v => { if(v._conn && !v._conn.ok && v.loadedSym) v.backfill() }); tick = now }, 15000);
    window.addEventListener('online', () => setTimeout(() => this.views.forEach(v => v.backfill()), 800));
    /* 봉을 기기에 저장: 3분마다, 그리고 탭을 떠날 때 */
    setInterval(() => { if(!document.hidden) this.views.forEach(v => v.saveDisk()) }, 18e4); window.addEventListener('pagehide', () => this.views.forEach(v => v.saveDisk()));
    this.healthBar() },
  /* 아래 상태줄: 실시간 연결과 바깥 데이터(거래소·뉴스 등)의 상태를 한 칸에 보여 주고, 누르면 어디가 느린지 나와요 */
  healthBar(){
    const el = $('hStat'); if(!el) return;
    const rows = () => Object.entries(LC.health).map(([host, h]) => ({ host, h, st: h.streak >= 2 ? 2 : h.streak === 1 || h.ms > 2500 ? 1 : 0 })).sort((a, b) => b.st - a.st || a.host.localeCompare(b.host));
    /* 차트 시세를 주는 곳(바이낸스 선물 · 현물, 하이퍼리퀴드)만 빨간불이에요. 시총 · 뉴스 같은 보조 자료가 안 되면 노란불로 따로 알려요 */
    const CORE = new Set(['fapi.binance.com', 'api.binance.com', 'api.hyperliquid.xyz']), core = r => CORE.has(r.host);
    const draw = () => { const R = rows(), bad = R.filter(r => r.st === 2 && core(r)).length, slow = R.filter(r => r.st === 1 && core(r)).length, aux = R.filter(r => r.st === 2 && !core(r)).length, c = this.v && this.v._conn, live = !c || c.ok, off = navigator.onLine === false;
      const nb = LC.netCheck ? LC.netCheck.bad().length : 0, cu = LC.netCool && LC.netCool();
      el.className = 'hb hstat ' + (off || !live || bad || nb || cu ? 'bad' : slow || aux ? 'slow' : 'ok');
      el.innerHTML = `<i></i>${off ? '인터넷 끊김' : cu ? `바이낸스 ${LC.pad(new Date(cu).getHours())}:${LC.pad(new Date(cu).getMinutes())}까지 쉬는 중` : nb ? `점검: 안 되는 곳 ${nb}` : !live ? '실시간 다시 연결 중' : bad ? `데이터 ${bad}곳 실패` : slow ? `데이터 ${slow}곳 느림` : aux ? `보조 자료 ${aux}곳 안 됨` : '연결 정상'}`;
      el.title = aux && !bad ? '차트 시세는 정상이에요. 시총 · 뉴스 같은 보조 자료 몇 곳이 안 돼요 (눌러서 자세히)' : '연결 상태 자세히 보기' };
    LC.bus && LC.bus.on('netCheck', draw); LC.bus && LC.bus.on('netCool', draw);
    el.onclick = () => { const R = rows(), nm = ['정상', '느림', '실패'], c = this.v && this.v._conn;
      LC.modal('연결 상태', `${LC.netCheck ? LC.netCheck.html() : ''}<h4 class="hs-h">주소별 기록</h4><p class="muted">실시간 시세: <b>${!c || c.ok ? (c && c.via === 'bybit' ? '예비(바이비트)로 연결됨' : '연결됨') : '다시 연결 중'}</b>${this.v && this.v._lag != null ? ` · 지연 ${(this.v._lag / 1000).toFixed(2)}초` : ''}</p>
        <div class="hs-l">${R.map(r => `<div class="hs-r s${r.st}"><i></i><b>${esc(r.host)}</b><span class="num dim">${r.h.ms ? Math.round(r.h.ms) + 'ms' : '-'}</span><span class="dim">${core(r) ? '' : '보조 자료 · '}${r.h.n}번 중 ${r.h.fail}번 실패${r.st === 2 && r.h.err ? ' · ' + esc(r.h.err) : ''}</span><em>${nm[r.st]}</em></div>`).join('') || '<div class="empty">아직 기록이 없어요</div>'}</div>
        <p class="muted" style="margin-top:10px">이 탭을 연 뒤부터의 기록이에요. 한 곳이 실패해도 차트 시세는 따로 들어와요.</p>`, mb => { if(LC.netCheck){ LC.netCheck.hide(); LC.netCheck.bind(mb) } }) };
    draw(); setInterval(draw, 4000); window.addEventListener('online', draw); window.addEventListener('offline', draw) },
  showPanel(id){
    if(!this.panels.find(p => p.id === id)) id = this.panels[0].id;
    this.panelId = id; const P = this.panels.find(p => p.id === id); document.querySelector('.app').dataset.pn = id;
    $('asideHead').innerHTML = `<span>${esc(P.label)}</span><button class="hb" title="창 접기" id="asideClose">›</button>`;
    $('asideClose').onclick = () => this.toggleAside(true);
    this.drawRail && this.drawRail();
    document.querySelectorAll('#asideBody .pn').forEach(el => el.hidden = el.dataset.p !== id);
    this.panels.forEach(p => p.onShow && p.onShow(p.id === id)); store.set('panel', id); this.mNavSync && this.mNavSync();
  },
};
window.addEventListener('DOMContentLoaded', () => app.init());
})();
