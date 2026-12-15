/* 휴대폰 세로 화면: 거래소 앱 차트 화면처럼 위에서 아래로 읽는 배치 (주문 기능은 없어요)
   맨 위 가격 한 줄(종목 · 현재가 · 24시간 등락 · ★ · 알림 · 펼치기. 펼치면 큰 현재가 · 표시 가격 | 24시간 고가·저가·거래대금 · 펀딩비)
   → 시간 단위 줄 → 차트(첫 화면에서 지표 빠르게 켜기 줄까지 빼고 다) → 지표 빠르게 켜기 → 기간별 등락 → 호가 / 깊이 / 체결.
   차트 위에서는 손가락을 차트가 다 받아요(위아래로 밀면 가격이 움직여요). 아래 칸은 차트 밖(위 줄 · 지표 줄 · 아래 칸)을 밀어서 보고,
   아래 탭(목록·차트·지표·알림·메뉴)은 늘 맨 아래에 있어요.
   가로로 눕힌 휴대폰이나 넓은 화면은 예전 배치 그대로예요.
   실시간 연결(표시 가격·호가·체결)은 보일 때만 열고, 안 보인 지 20초가 지나면 닫아요 */
(() => {
const { esc, store } = LC;
const kit = () => LC.bookKit;
const SVG = p => `<svg viewBox="0 0 24 24">${p}</svg>`;
const STAR = '<path d="M12 3.6l2.55 5.2 5.75.83-4.15 4.05.98 5.7L12 16.7l-5.13 2.68.98-5.7L3.7 9.63l5.75-.83z"/>';
const EXP = '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>', SHR = '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>';
const BELL = '<path d="M6 16v-5a6 6 0 0112 0v5l2 2H4z"/><path d="M10 20.5a2 2 0 004 0"/>';
const GEAR = '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.34 1.87l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.7 1.7 0 00-1.87-.34 1.7 1.7 0 00-1 1.55V21a2 2 0 11-4 0v-.09a1.7 1.7 0 00-1.1-1.55 1.7 1.7 0 00-1.87.34l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.7 1.7 0 00.34-1.87 1.7 1.7 0 00-1.55-1H3a2 2 0 110-4h.09a1.7 1.7 0 001.55-1.1 1.7 1.7 0 00-.34-1.87l-.06-.06a2 2 0 112.83-2.83l.06.06a1.7 1.7 0 001.87.34H9a1.7 1.7 0 001-1.55V3a2 2 0 114 0v.09a1.7 1.7 0 001 1.55 1.7 1.7 0 001.87-.34l.06-.06a2 2 0 112.83 2.83l-.06.06a1.7 1.7 0 00-.34 1.87V9a1.7 1.7 0 001.55 1H21a2 2 0 110 4h-.09a1.7 1.7 0 00-1.55 1z"/>';
/* 지표 빠르게 켜기: [이름, 지표 키들]. 앞쪽은 차트 위에 겹치는 것, null 뒤는 아래 칸 지표 */
const QI = [['MA', ['MAS', 'MA']], ['EMA', ['RIBBON']], ['BOLL', ['BB']], ['SAR', ['PSAR']], ['SUPER', ['ST']], ['VWAP', ['VWAP']], ['일목', ['ICHI']], null, ['VOL', ['VOL']], ['RSI', ['RSI']], ['MACD', ['MACD']], ['StochRSI', ['STOCHRSI']]];
/* 기간별 등락: UTC 0시(한국 오전 9시)에 시작하는 일봉 시가 기준 */
const RET = [['오늘', 0], ['7일', 7], ['30일', 30], ['90일', 90], ['180일', 180], ['1년', 365]];
/* 체결 금액 거르기 · 데이터 탭 기간 (바이낸스 선물 통계가 주는 기간) */
const TRMIN = [[0, '전체'], [1e3, '$1K+'], [1e4, '$10K+'], [5e4, '$50K+'], [1e5, '$100K+']];
const DPER = [['5m', '5분'], ['15m', '15분'], ['1h', '1시간'], ['4h', '4시간'], ['1d', '1일']];
const usdT = x => x >= 1e3 ? LC.fmtBig(x) : x.toFixed(0);
const hms = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return [s / 3600, s / 60 % 60, s % 60].map(x => String(Math.floor(x)).padStart(2, '0')).join(':') };
const pct = v => v == null || !isFinite(v) ? '-' : (v > 0 ? '+' : '') + v.toFixed(2) + '%';
const cls = v => v == null || !isFinite(v) ? '' : v >= 0 ? 'up' : 'down';
const setH = (el, h) => { if(el && el.innerHTML !== h) el.innerHTML = h };
const setT = (el, t) => { if(el && el.textContent !== t) el.textContent = t };
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

/* 지표 상태판 카드 HTML (지표마다 한 장, 이름을 누르면 첫 줄만 남기고 접혀요). 휴대폰 아래 칸에서 써요 */
/* 상태판 자료: 지표마다 제목 · 줄([이름, 값, 색]) · 작은 버튼. 휴대폰 카드(bdHTML)와 넓은 화면 차트 위 카드(chartview dockSync)가 같이 써요 */
LC.bdData = v => { if(!v) return []; const lt = document.documentElement.dataset.theme === 'light';
  const list = v.inds.filter(i => { const F = i.def.fill, st = i.style.fill; if(!F || F.kind !== 'shapes' || !st || !st.show || i.hidden || i.tfOff) return false; const S = i.data[F.key]; return !!(S && S.panel && S.panel.length) });
  const pc = (c, i) => { const st = i.style.fill || {}, x = c === 'u' ? st.color : c === 'd' ? (st.color2 || st.color) : c === 'n' ? '#8d95a5' : c === 'w' ? '' : c; return x ? (LC.color && LC.color.readable ? LC.color.readable(x, lt) : x) : '' };
  return list.map(i => ({ ind: i, id: String(i.id), key: i.key, title: i.def.title ? i.def.title(i.params) : i.def.label,
    rows: i.data[i.def.fill.key].panel.filter(r => r[0] || (r[1] !== '' && r[1] !== '-')).map(r => [String(r[0]), String(r[1]), pc(r[2], i)]),
    chips: i.def.chips ? (i.def.chips(i, v) || []).filter(c => c.k !== 'mini') : [] })) };
LC.bdHTML = v => { const fold = store.get('mbdFold', []);
  return LC.bdData(v).map(d => { const f = fold.includes(d.key);
    return `<div class="mbd-c${f ? ' fold' : ''}" data-id="${esc(d.id)}"><div class="mbd-h"><button class="mbd-t" data-bd="fold" aria-expanded="${!f}"><b>${esc(d.title)}</b><i>${f ? '펼치기 ▾' : '접기 ▴'}</i></button>${d.chips.map(c => `<button class="mbd-chip${c.hot ? ' hot' : ''}" data-bd="chip" data-c="${esc(c.k)}">${esc(c.label)}</button>`).join('')}</div>`
      + `<div class="mbd-g">${d.rows.map(r => `<span>${esc(r[0])}</span><b${r[2] ? ` style="color:${r[2]}"` : ''}>${esc(r[1])}</b>`).join('')}</div></div>` }).join('') };
const MP = {
  on: false, tab: store.get('mTab', 'book'), gi: 0, ob: null, tr: null, mk: null, obIn: false,
  unit: store.get('mUnit', 'coin'), cum: !!store.get('mCum', false), trMin: +store.get('mTrMin', 0) || 0, dPer: store.get('mDataPer', '1h'),
  init(app){ if(this.app) return; this.app = app; const root = document.querySelector('.app'), main = document.querySelector('.main'); if(!root || !main) return;
    const top = this.top = document.createElement('div'); top.id = 'mtop';
    top.innerHTML = `<div class="mt-row"><button class="mt-sym" id="mtSym" title="눌러서 종목 찾기 · 위아래로 밀면 내 목록의 다음/앞 종목"><b></b><span class="mt-tag"></span><i class="mt-caret">▾</i><small class="mt-name"></small><small class="mt-next"></small></button>
        <button class="mt-q" data-a="more" aria-expanded="false" title="눌러서 24시간 고가 · 저가 · 거래대금 · 펀딩비 보기"><b class="mt-qp num">-</b><span class="mt-qc num"></span></button>
        <span class="mt-act"><button data-a="fav" aria-label="관심 항목에 넣기">${SVG(STAR)}</button><button data-a="al" aria-label="알림">${SVG(BELL)}</button><button data-a="more" class="mt-more" aria-expanded="false" aria-label="24시간 정보 펼치기">${SVG('<path d="M6 9l6 6 6-6"/>')}</button></span></div>
      <div class="mt-px"><div class="mt-l"><b class="mt-last num">-</b><div class="mt-sub num"></div><div class="mt-mark num"></div></div>
        <dl class="mt-r num"><dt>24시간 고가</dt><dd data-k="h">-</dd><dt>24시간 저가</dt><dd data-k="l">-</dd><dt>24시간 거래대금</dt><dd data-k="q">-</dd><dt data-k="fl">펀딩비</dt><dd data-k="f">-</dd><dt data-k="nl">다음 펀딩</dt><dd data-k="n">-</dd></dl></div>`;
    root.insertBefore(top, main);
    const below = this.below = document.createElement('div'); below.id = 'mbelow';
    below.innerHTML = `<div class="mq" role="toolbar" aria-label="지표 빠르게 켜기">${QI.map((q, i) => q ? `<button data-q="${i}">${esc(q[0])}</button>` : '<i></i>').join('')}<button class="mq-set" data-q="set" aria-label="지표 더 고르기">${SVG(GEAR)}</button></div>
      <div class="mr" title="UTC 0시(한국 오전 9시)에 시작하는 일봉 시가와 지금 가격을 비교해요">${RET.map(([n], i) => `<div><span>${n}</span><b data-r="${i}">-</b></div>`).join('')}</div>
      <div class="mo"><div class="mo-tabs"><button data-t="book">호가</button><button data-t="depth">깊이</button><button data-t="trades">체결</button><button data-t="data">데이터</button><span class="mo-src dim"></span></div>
        <div class="mo-ratio num"><span class="up">-</span><i><b></b><s></s></i><span class="down">-</span></div>
        <div class="mo-str num" hidden title="체결강도 = 매수 체결량 ÷ 매도 체결량 × 100. 100보다 크면 사는 쪽이 더 많이 체결됐어요"></div>
        <div class="mo-ctl"><span class="seg" data-c="ex"><button data-v="Binance">Binance</button><button data-v="Bybit">Bybit</button></span><span class="seg" data-c="unit" title="수량을 코인 개수로 볼지, USDT 금액으로 볼지"><button data-v="coin">코인</button><button data-v="usdt">USDT</button></span><button class="mo-cum" data-c="cum" aria-pressed="false" title="가까운 호가부터 쌓은 합계로 보기">누적</button><label class="mo-g">묶음 <select aria-label="호가 묶음"></select></label><label class="mo-f">금액 <select aria-label="체결 금액 거르기">${TRMIN.map(([m, n]) => `<option value="${m}">${n}</option>`).join('')}</select></label></div>
        <div class="mo-body" data-b="book"><div class="mo-h"><span><i>수량</i><i>매수 가격</i></span><span><i>매도 가격</i><i>수량</i></span></div><div class="mo-rows"></div></div>
        <div class="mo-body" data-b="depth"><canvas class="mo-cv"></canvas></div>
        <div class="mo-body" data-b="trades"><div class="mo-th"><span>시간</span><span>가격</span><span>수량</span></div><div class="mo-tl"></div></div>
        <div class="mo-body" data-b="data"><div class="md-top"><span class="seg" data-c="per">${DPER.map(([k, n]) => `<button data-v="${k}">${n}</button>`).join('')}</span><span class="md-at dim"></span></div><div class="md-cards"></div></div></div>`;
    main.after(below);
    /* 지표 상태판 카드 자리 (지표 빠르게 켜기 줄 바로 밑). 휴대폰 세로 화면에서는 상태판을 차트 위가 아니라 여기에 보여요 */
    const bd = this.bd = document.createElement('div'); bd.className = 'mbd'; bd.hidden = true; below.querySelector('.mq').after(bd);
    bd.onclick = e => { const b = e.target.closest('[data-bd]'), c = b && b.closest('.mbd-c'), v = app.v; if(!c || !v) return; const ind = v.inds.find(i => String(i.id) === c.dataset.id); if(!ind) return;
      if(b.dataset.bd === 'fold'){ const f = store.get('mbdFold', []), k = ind.key, on = !f.includes(k); store.set('mbdFold', on ? [...f, k] : f.filter(x => x !== k)); this.bdSig = null; this.boards() }
      else if(b.dataset.bd === 'chip' && ind.def.chip){ ind.def.chip(b.dataset.c, ind, v); this.bdSig = null; setTimeout(() => this.boards(), 300) } };
    /* 아래로 내려가면 맨 위에 종목 · 현재가 한 줄이 남아요. 누르면 차트로 올라가요 */
    const mini = this.mini = document.createElement('div'); mini.id = 'mmini'; mini.hidden = true;
    mini.innerHTML = `<button class="mm-s" data-mm="top"><b></b><span class="mm-p num"></span><span class="mm-c num"></span></button><button class="mm-up" data-mm="top" aria-label="차트로 올라가기">${SVG('<path d="M6 15l6-6 6 6"/>')}</button>`;
    root.appendChild(mini); mini.onclick = e => { if(e.target.closest('[data-mm]')) root.scrollTo({ top: 0, behavior: 'smooth' }) };
    root.addEventListener('scroll', () => this.miniSync(), { passive: true });
    /* 차트 크게 보기: 차트가 화면을 다 쓰고, 위아래로 밀면 가격이 움직여요. 보통 때는 차트 위에서 위아래로 밀면 화면이 내려가요 */
    const mb = document.getElementById('mbar'); if(mb && !mb.querySelector('.mb-big')){ mb.insertAdjacentHTML('beforeend', `<button class="mb-b mb-big" data-mb="big" aria-label="차트 크게 보기" title="차트 크게 보기">${SVG(EXP)}</button>`); mb.querySelector('.mb-big').onclick = () => this.setBig(!this.big) }
    app.bindSymSwipe && app.bindSymSwipe(top.querySelector('#mtSym'));
    top.querySelector('.mt-row').onclick = e => { const b = e.target.closest('[data-a]'), v = app.v; if(!b || !v) return;
      if(b.dataset.a === 'more') return this.setTopOpen(!this.topOpen);
      if(b.dataset.a === 'fav'){ app.favToggle(v.sym, v.market); this.drawTop(true) } else if(LC.srv && LC.srv.alerts) LC.srv.alerts() };
    this.setTopOpen(!!store.get('mTopOpen', false), true);
    below.querySelector('.mq').onclick = e => { const b = e.target.closest('[data-q],[data-f]'); if(!b) return; if(b.dataset.f) return this.fToggle(b.dataset.f); if(b.dataset.q === 'set') return app.indModal(); this.qToggle(+b.dataset.q) };
    below.querySelector('.mo-tabs').onclick = e => { const b = e.target.closest('[data-t]'); if(!b) return; this.tab = b.dataset.t; store.set('mTab', this.tab); this.layoutOb(); this.sync(); this.drawOb() };
    below.querySelector('[data-c=ex]').onclick = e => { const b = e.target.closest('[data-v]'), B = kit().book; if(!b) return; B.ex = b.dataset.v; store.set('bookEx', B.ex); this.sync(); this.layoutOb() };
    below.querySelector('.mo-g select').onchange = e => { this.gi = Math.max(0, e.target.selectedIndex); this.drawOb() };
    below.querySelector('[data-c=unit]').onclick = e => { const b = e.target.closest('[data-v]'); if(!b) return; this.unit = b.dataset.v; store.set('mUnit', this.unit); this.layoutOb(); this.drawOb() };
    below.querySelector('[data-c=cum]').onclick = () => { this.cum = !this.cum; store.set('mCum', this.cum); this.layoutOb(); this.drawOb() };
    below.querySelector('.mo-f select').onchange = e => { this.trMin = +e.target.value || 0; store.set('mTrMin', this.trMin); this.drawOb() };
    below.querySelector('[data-c=per]').onclick = e => { const b = e.target.closest('[data-v]'); if(!b) return; this.dPer = b.dataset.v; store.set('mDataPer', this.dPer); this.layoutOb(); this.drawOb() };
    /* 호가 줄을 누르면 그 가격이 들어간 가격 알림 창 */
    below.querySelector('.mo-rows').onclick = e => { const r = e.target.closest('[data-p]'); if(r && LC.srv && LC.srv.alerts) LC.srv.alerts(+r.dataset.p) };
    if('IntersectionObserver' in window) new IntersectionObserver(es => { this.obIn = es.some(x => x.isIntersecting); this.sync() }, { root: root, rootMargin: '150px 0px' }).observe(below.querySelector('.mo'));
    else this.obIn = true;
    addEventListener('resize', () => this.apply());
    document.addEventListener('visibilitychange', () => this.tick());
    document.addEventListener('touchstart', e => { this.axisTouch(e); this.vStart(e) }, { capture: true, passive: true });
    document.addEventListener('touchmove', e => this.vMove(e), { capture: true, passive: true });
    setInterval(() => this.tick(), 400);
    LC.mpage = this; this.layoutOb() },
  /* 휴대폰이고 세로일 때만 이 배치 */
  apply(){ const A = this.app; if(!A || !this.top) return; const on = !!A.isPhone && innerWidth <= 760 && innerHeight >= innerWidth;
    /* 차트는 크기가 바뀌면 저절로 맞춰져요(autoSize) */
    if(on !== this.on){ this.on = on; document.querySelector('.app').classList.toggle('m-page', on); if(!on){ this.closeAll(); this.setBig(false) } else this.drawTop(true) }
    this.dSig = null; this.fitCh(); this.fitBig(); this.touch(); this.miniSync(); this.tick() },
  /* 맨 위 가격 줄 펼치기 · 접기 (기억해요). 펼치면 예전처럼 큰 현재가와 24시간 정보 */
  setTopOpen(on, quiet){ this.topOpen = !!on; if(!quiet) store.set('mTopOpen', this.topOpen); const t = this.top; if(!t) return; t.classList.toggle('open', this.topOpen);
    t.querySelectorAll('[data-a=more]').forEach(b => { b.setAttribute('aria-expanded', String(this.topOpen)); if(b.classList.contains('mt-more')) b.setAttribute('aria-label', this.topOpen ? '24시간 정보 접기' : '24시간 정보 펼치기') });
    this.drawTop(true); this.fitCh() },
  /* 차트 높이: 첫 화면에서 위 가격 줄 · 시간 단위 줄 · 지표 빠르게 켜기 줄 · 아래 탭을 뺀 만큼 */
  fitCh(){ const root = document.querySelector('.app'); if(!root) return; if(!this.on){ if(this._ch){ this._ch = 0; root.style.removeProperty('--m-ch') } return }
    const H = el => el ? el.offsetHeight : 0, mq = this.below && this.below.querySelector('.mq');
    const ch = Math.max(300, Math.round(innerHeight - H(this.top) - H(document.getElementById('mbar')) - H(mq) - H(document.getElementById('mnav'))));
    if(ch !== this._ch){ this._ch = ch; root.style.setProperty('--m-ch', ch + 'px') } },
  /* 차트 위 손가락은 늘 차트가 받아요: 옆으로 밀면 시간, 위아래로 밀면 가격, 가격 칸을 끌면 세로 늘이기 · 줄이기 (트레이딩뷰처럼).
     예전에는 보통 화면에서 위아래로 밀면 화면이 내려가서, 누른 자리(몸통 · 가격 칸 · 크게 보기)에 따라 다르게 움직였어요 */
  touch(){ const A = this.app; if(!A || !A.views) return; const want = true;
    A.views.forEach(v => { if(!v.chart || v._vtd === want) return; try{ v.chart.applyOptions({ handleScroll: { vertTouchDrag: want } }); v._vtd = want }catch(e){} }) },
  /* 오른쪽 가격 칸을 손가락으로 위아래로 끌면 세로로 늘이고 줄여요 (트레이딩뷰처럼, 두 번 누르면 자동 맞춤). 처음 한 번은 되돌리는 법을 알려 줘요 */
  axisTouch(e){ const A = this.app; if(!A || !A.views || !A.isPhone || e.touches.length !== 1) return; const t = e.touches[0], box = e.target && e.target.closest && e.target.closest('.cv'); if(!box) return;
    const v = A.views.find(x => x.box === box); if(!v || !v.chart) return;
    const el = v.box.querySelector('.cv-chart'); if(!el || !el.contains(e.target)) return; const r = el.getBoundingClientRect(); let pw = 0, th = 0;
    try{ pw = v.chart.priceScale('right').width(); th = v.chart.timeScale().height() }catch(x){ return }
    if(!(pw > 0) || t.clientX < r.right - pw || t.clientX > r.right || t.clientY < r.top || t.clientY > r.bottom - th) return;
    const end = () => { document.removeEventListener('touchend', end, true); document.removeEventListener('touchcancel', end, true);
      try{ if(!store.get('axHint', false) && !v.chart.priceScale('right').options().autoScale){ store.set('axHint', true); LC.toast && LC.toast('가격 칸을 두 번 누르면 다시 자동으로 맞춰져요', '', 2600) } }catch(x){} };
    document.addEventListener('touchend', end, true); document.addEventListener('touchcancel', end, true) },
  /* 차트 몸통을 위아래로 밀면 가격이 따라 움직여요. 자동 맞춤이 켜져 있으면 차트가 위아래 밀기를 무시하니까, 손가락이 위아래로 간다고 보이면
     (옆보다 1.2배 넘게, 십자선이 뜨는 0.24초 안에) 그때 자동 맞춤을 꺼요. 차트는 그 손가락이 처음 닿은 곳부터 그대로 따라와요. 옆으로 밀 때는 자동 맞춤이 그대로예요.
     가격 칸 · 시간 칸 · 아래 칸 지표, 그리는 중, 두 손가락은 빼요. 되돌리기: 오른쪽 아래 A, 가격 칸 두 번 누르기 */
  vStart(e){ this.vg = null; const A = this.app; if(!A || !A.isPhone || !A.views || e.touches.length !== 1 || (A.tool && A.tool !== 'cross')) return;
    const box = e.target && e.target.closest && e.target.closest('.cv'), v = box && A.views.find(x => x.box === box); if(!v || !v.chart) return;
    const el = v.box.querySelector('.cv-chart'); if(!el || !el.contains(e.target)) return; const r = el.getBoundingClientRect(), t = e.touches[0]; let pw = 0, ph = 0;
    try{ pw = v.chart.priceScale('right').width(); ph = v.chart.panes()[0].getHeight() }catch(x){ return }
    if(t.clientX >= r.right - pw || t.clientY >= r.top + ph) return;
    this.vg = { v, x: t.clientX, y: t.clientY, at: performance.now(), done: false } },
  vMove(e){ const g = this.vg; if(!g || g.done) return; if(e.touches.length !== 1){ g.done = true; return } const t = e.touches[0], dx = t.clientX - g.x, dy = t.clientY - g.y;
    if(Math.abs(dx) < 8 && Math.abs(dy) < 8) return; g.done = true;
    if(performance.now() - g.at > 240 || Math.abs(dy) <= Math.abs(dx) * 1.2) return;   /* 0.24초 넘게 가만히 누르면 차트는 십자선으로 바뀌어요 */
    const v = g.v; let ps = null; try{ ps = v.chart.priceScale('right'); if(ps.options().autoScale === false) return; ps.applyOptions({ autoScale: false }) }catch(x){ return }
    LC.chartx && LC.chartx.sync(v);
    if(!store.get('vHint', false)){ store.set('vHint', true); LC.toast && LC.toast('위아래로 밀면 가격이 움직여요. 다시 자동으로 맞추려면 오른쪽 아래 A', '', 3000) } },
  setBig(on){ on = !!on && this.on; if(on === !!this.big) return; this.big = on; const root = document.querySelector('.app'); root.classList.toggle('m-big', on);
    const b = document.querySelector('#mbar .mb-big'); if(b){ const t = on ? '차트 원래 크기로' : '차트 크게 보기'; b.innerHTML = SVG(on ? SHR : EXP); b.classList.toggle('on', on); b.setAttribute('aria-label', t); b.title = t }
    if(on) root.scrollTop = 0; this.fitBig(); this.touch(); this.miniSync(); this.sync();
    if(this.on && LC.toast) LC.toast(on ? '차트를 화면 가득 봐요' : '원래 크기예요', '', 1500) },
  fitBig(){ const root = document.querySelector('.app'); if(!root) return; if(!this.big){ root.style.removeProperty('--m-big'); return }
    const bar = document.getElementById('mbar'), nav = document.getElementById('mnav'); root.style.setProperty('--m-big', Math.max(300, innerHeight - (bar ? bar.offsetHeight : 46) - (nav ? nav.offsetHeight : 56)) + 'px') },
  /* 위 가격 줄: 차트가 거의 다 위로 지나가면 보여요 */
  miniSync(){ const m = this.mini; if(!m) return; const root = document.querySelector('.app'), main = document.querySelector('.main');
    const show = !!(this.on && !this.big && this.app && !this.app.mPn && main && root.scrollTop > (this.top ? this.top.offsetHeight : 0) + main.offsetHeight * .6);
    if(m.hidden === show){ m.hidden = !show; if(show) this.drawMini() } },
  drawMini(){ const A = this.app, v = A && A.v, m = this.mini; if(!v || !m || m.hidden) return; const t = (A.tickers[v.market] || {})[v.sym] || {}, P = t.P != null ? +t.P : null, pr = Math.max(0, v.prec != null ? v.prec : 2);
    const last = v.last && v.loadedSym === v.sym ? v.last.close : +t.c || 0; setT(m.querySelector('b'), kit().nmOf(v.sym, v.market)); const p = m.querySelector('.mm-p'); setT(p, last ? LC.fmtN(last, pr) : '-'); p.className = 'mm-p num ' + cls(P);
    const c = m.querySelector('.mm-c'); setT(c, pct(P)); c.className = 'mm-c num ' + cls(P) },
  /* 아래 칸 지표(RSI · MACD 등)가 있으면 그만큼 차트를 늘려서 캔들이 납작해지지 않게 해요 */
  subH(){ const v = this.app.v, root = document.querySelector('.app'); let n = 0; try{ n = Math.max(0, v.chart.panes().length - 1) }catch(e){} if(n === this.nSub) return; this.nSub = n; root.style.setProperty('--m-sub', (n * 120) + 'px') },
  /* 지표 상태판 카드: 지표마다 한 장. 이름을 누르면 첫 줄만 남기고 접혀요 */
  boards(){ const A = this.app, v = A && A.v, el = this.bd; if(!v || !el) return; const h = LC.bdHTML(v); if(h === this.bdSig) return; this.bdSig = h; el.innerHTML = h; el.hidden = !h },
  vis(){ const A = this.app; return this.on && !!A && !A.mPn && !document.hidden },
  tick(){ if(!this.on) return; this.sync(); if(!this.vis()) return; const v = this.app.v; if(!v) return;
    this.n = (this.n || 0) + 1; this.touch(); this.subH(); if(this.n % 5 === 1) this.fitCh(); this.drawTop(); this.drawQuick(); this.boards(); this.drawMini(); if(this.n % 3 === 1) this.drawRet(); if(this.obIn) this.drawOb() },
  /* 연결 맞추기: 표시 가격(선물) · 호가 · 체결 */
  sync(){ const A = this.app, v = A && A.v, vis = this.vis() && !!v, now = Date.now();
    const keep = (name, want, open) => { const c = this[name];
      if(want){ if(!c || c.key !== want){ c && c.close(); this[name] = open(want) } this[name].off = 0 }
      else if(c){ c.off = c.off || now; if(now - c.off > 20000){ c.close(); this[name] = null } } };
    keep('mk', vis && v.market === 'futures' ? 'mk|' + v.sym : '', key => this.openMark(key, v.sym));
    const ex = v && v.market === 'hl' ? 'HL' : kit().book.ex;
    keep('ob', vis && this.obIn && (this.tab === 'book' || this.tab === 'depth') ? `${ex}|${v.market}|${v.sym}` : '', key => this.openOb(key, v));
    keep('tr', vis && this.obIn && this.tab === 'trades' ? `tr|${v.market}|${v.sym}` : '', key => this.openTr(key, v)) },
  closeAll(){ ['mk', 'ob', 'tr'].forEach(k => { if(this[k]){ this[k].close(); this[k] = null } }) },
  openMark(key, sym){ const o = { key, close(){ this.ws && this.ws.close() } };
    o.ws = LC.openWS(`${LC.EP.futures.ws}/${sym.toLowerCase()}@markPrice@1s`, d => { if(d.e === 'markPriceUpdate' && d.s === sym){ o.mark = +d.p; o.rate = +d.r; o.next = +d.T } }); return o },
  openOb(key, v){ const o = { key, sym: v.sym, market: v.market, ex: key.split('|')[0], bids: new Map(), asks: new Map(), close(){ this.ws && this.ws.close() } }; o.ws = kit().openBook(o);
    this.setupGroups(v); return o },
  /* 체결: 최근 40건 + 금액 기준마다 따로 40건 (큰 체결은 드물어서 따로 모아 둬요) + 체결강도 */
  openTr(key, v){ const o = { key, list: [], big: {}, str: LC.tStr(), close(){ this.ws && this.ws.close() } }, s = v.sym;
    const push = x => { o.list.unshift(x); if(o.list.length > 40) o.list.length = 40; const usd = x.p * x.q; o.str.add(x.t, x.q, x.buy);
      TRMIN.forEach(([m]) => { if(m && usd >= m){ const L = o.big[m] = o.big[m] || []; L.unshift(x); if(L.length > 40) L.length = 40 } }) };
    if(v.market === 'hl'){ o.ws = LC.openWS('wss://api.hyperliquid.xyz/ws', d => { if(d.channel === 'trades' && Array.isArray(d.data)) d.data.forEach(x => { if(x.coin === s) push({ p: +x.px, q: +x.sz, t: +x.time, buy: x.side === 'B' }) }) }, null,
        w => w.send(JSON.stringify({ method:'subscribe', subscription:{ type:'trades', coin:s } }))); o.ws.keepAlive({ method:'ping' }, 45000); o.src = 'Hyperliquid 체결' }
    else { o.ws = LC.openWS(`${LC.EP[v.market].ws}/${s.toLowerCase()}@aggTrade`, d => { if(d.e === 'aggTrade' && d.s === s) push({ p: +d.p, q: +d.q, t: +d.T, buy: !d.m }) }); o.src = 'Binance 체결' }
    return o },
  setupGroups(v){ if(this.gp === v.prec && this.gs === v.sym) return; this.gp = v.prec; this.gs = v.sym; this.gi = 0; const t = 1 / 10 ** Math.max(0, v.prec != null ? v.prec : 2);
    this.below.querySelector('.mo-g select').innerHTML = kit().MULT.map(m => { const x = +(t * m).toFixed(10); return `<option value="${x}">${x}</option>` }).join('') },
  /* 맨 위 가격 칸 */
  drawTop(force){ const A = this.app, v = A && A.v, el = this.top; if(!v || !el || (!force && !this.vis())) return;
    const t = (A.tickers[v.market] || {})[v.sym] || {}, pr = Math.max(0, v.prec != null ? v.prec : 2), P = t.P != null ? +t.P : null;
    const last = v.last && v.loadedSym === v.sym ? v.last.close : +t.c || 0, [nm] = LC.assets && LC.assets.info ? LC.assets.info(v.sym, v.market) : [''];
    setT(el.querySelector('.mt-sym b'), kit().nmOf(v.sym, v.market)); setT(el.querySelector('.mt-tag'), v.market === 'futures' ? '무기한' : v.market === 'spot' ? '현물' : LC.hlm ? LC.hlm.label(v.sym) : 'HL');
    setT(el.querySelector('.mt-name'), nm && nm !== kit().nmOf(v.sym, v.market) ? nm : v.sym);
    /* 내 목록 다음 종목을 이름 밑에 살짝 보여 줘요: 위로 밀면 그 종목으로 넘어가요 */
    const nx = A.mSymNext ? A.mSymNext(1) : null; setT(el.querySelector('.mt-next'), nx ? '↑ 다음 ' + kit().nmOf(nx[0], nx[1]) : '');
    const lb = el.querySelector('.mt-last'); setT(lb, last ? LC.fmtN(last, pr) : '-'); lb.className = 'mt-last num ' + cls(P);
    const qp = el.querySelector('.mt-qp'), qc = el.querySelector('.mt-qc'); setT(qp, last ? LC.fmtN(last, pr) : '-'); qp.className = 'mt-qp num ' + cls(P); setT(qc, pct(P)); qc.className = 'mt-qc num ' + cls(P);
    setH(el.querySelector('.mt-sub'), P == null ? '' : `<span class="${cls(P)}">${pct(P)}</span> <span class="dim">24시간</span>`);
    const m = this.mk, f = A.fund && A.fund.sym === v.sym ? A.fund : null, mark = v.market === 'futures' ? (m && m.mark) || (f && f.mark) : 0;
    setH(el.querySelector('.mt-mark'), mark ? `표시 가격 <b>${LC.fmtN(mark, pr)}</b>` : '');
    const dd = k => el.querySelector(`[data-k="${k}"]`);
    setT(dd('h'), t.h ? LC.fmtN(+t.h, pr) : '-'); setT(dd('l'), t.l ? LC.fmtN(+t.l, pr) : '-'); setT(dd('q'), t.q ? LC.fmtBig(+t.q) : '-');
    const rate = m && m.rate != null && !isNaN(m.rate) ? m.rate : f ? f.rate : null, next = (m && m.next) || (f && f.next) || 0;
    dd('fl').hidden = dd('f').hidden = dd('nl').hidden = dd('n').hidden = v.market !== 'futures';
    setH(dd('f'), rate == null ? '-' : `<span class="${cls(rate)}">${(rate * 100).toFixed(4)}%</span>`); setT(dd('n'), next > Date.now() ? hms(next - Date.now()) : '-');
    const fav = el.querySelector('[data-a=fav]'), on = A.favOf ? A.favOf(v.market).includes(v.sym) : false;
    if(fav.classList.contains('on') !== on){ fav.classList.toggle('on', on); fav.setAttribute('aria-label', on ? '관심 항목에서 빼기' : '관심 항목에 넣기') } },
  /* 지표 빠르게 켜기: 켜져 있으면 끄고, 꺼져 있으면 켜요 */
  drawQuick(){ const v = this.app.v; if(!v) return; const D = (LC.IND && LC.IND.DEFS) || {};
    /* ★ 즐겨찾기한 지표를 맨 앞에 (기본 단추에 있는 건 빼고, 12개까지) */
    const fav = (store.get('indFav', []) || []).filter(k => D[k] && !D[k].noPick && !QI.some(q => q && q[1].includes(k))).slice(0, 12), fs = fav.join(',');
    if(fs !== this.fs){ this.fs = fs; this.qs = null; const mq = this.below.querySelector('.mq'); mq.querySelectorAll('.mq-f,.mq-fs').forEach(x => x.remove());
      /* 단추 글자는 범례 이름에서 숫자 설정값을 뺀 짧은 이름 (예: 추세 돌파 20/10 → 추세 돌파) */
      const nm = k => { const d = D[k]; let t = ''; try{ t = d.title ? d.title({ ...(d.params || {}) }) : '' }catch(e){} t = String(t || d.label).replace(/^[①-⑳]\s*/, '').replace(/\s*\([^)]*\)/g, '').replace(/(\s+[\d./]+)+$/, '').trim(); return t || d.label };
      mq.insertAdjacentHTML('afterbegin', fav.map(k => `<button class="mq-f" data-f="${esc(k)}" title="${esc(D[k].label)}">★ ${esc(nm(k))}</button>`).join('') + (fav.length ? '<i class="mq-fs"></i>' : '')) }
    const sig = v.inds.map(i => i.key).join(','); if(sig === this.qs) return; this.qs = sig;
    this.below.querySelectorAll('.mq [data-q]').forEach(b => { const q = QI[+b.dataset.q]; if(q) b.classList.toggle('on', v.inds.some(i => q[1].includes(i.key))) });
    this.below.querySelectorAll('.mq [data-f]').forEach(b => b.classList.toggle('on', v.inds.some(i => i.key === b.dataset.f))) },
  fToggle(k){ const v = this.app.v, d = LC.IND && LC.IND.DEFS[k]; if(!v || !d) return; const have = v.inds.filter(x => x.key === k);
    if(have.length) have.forEach(x => v.removeInd(x)); else { if(d.futuresOnly && v.market !== 'futures') return LC.toast && LC.toast('선물 차트에서만 쓸 수 있는 지표예요'); v.addInd(k) }
    LC.toast && LC.toast(`${d.label} ${have.length ? '껐어요' : '켰어요'}`, '', 1200); this.qs = null; this.drawQuick() },
  qToggle(i){ const v = this.app.v, q = QI[i]; if(!v || !q) return; const have = v.inds.filter(x => q[1].includes(x.key));
    if(have.length) have.forEach(x => v.removeInd(x)); else v.addInd(q[1][0]);
    LC.toast && LC.toast(`${q[0]} ${have.length ? '껐어요' : '켰어요'}`, '', 1200); this.qs = null; this.drawQuick() },
  /* 기간별 등락: 일봉을 한 번 받아 10분 보관 */
  async loadRet(v){ const key = v.market + '|' + v.sym; if(this.rcBusy === key) return; this.rcBusy = key;
    try{ let k;
      if(v.market === 'hl'){ const r = LC.hlm ? await LC.hlm.klines(v.sym, '1d') : []; k = r.map(x => [x.time * 1000, x.open, x.close]) }
      else { const r = await LC.getJSON(`${LC.EP[v.market].rest}/klines?symbol=${v.sym}&interval=1d&limit=370`); k = Array.isArray(r) ? r.map(x => [+x[0], +x[1], +x[4]]) : [] }
      this.rc = { key, at: Date.now(), k } }
    catch(_){ this.rc = { key, at: Date.now(), k: [] } } finally { this.rcBusy = null } this.drawRet() },
  drawRet(){ const A = this.app, v = A.v; if(!v) return; const key = v.market + '|' + v.sym, rc = this.rc;
    if(!rc || rc.key !== key || Date.now() - rc.at > 6e5) this.loadRet(v);
    const k = rc && rc.key === key ? rc.k : [], t = (A.tickers[v.market] || {})[v.sym] || {}, last = v.last && v.loadedSym === v.sym ? v.last.close : +t.c || 0;
    RET.forEach(([, d], i) => { const b = this.below.querySelector(`[data-r="${i}"]`), c = k.length > d ? k[k.length - 1 - d] : null, r = c && last && c[1] ? (last / c[1] - 1) * 100 : null;
      setT(b, pct(r)); b.className = cls(r) }) },
  layoutOb(){ const b = this.below; if(!b) return; const hl = this.app && this.app.v && this.app.v.market === 'hl', t = this.tab, U = this.unit === 'usdt';
    b.querySelectorAll('.mo-tabs [data-t]').forEach(x => x.classList.toggle('on', x.dataset.t === t));
    b.querySelectorAll('.mo-body').forEach(x => { x.hidden = x.dataset.b !== t });
    b.querySelector('[data-c=ex]').hidden = hl || t === 'trades' || t === 'data'; b.querySelector('.mo-g').hidden = t !== 'book';
    b.querySelector('[data-c=unit]').hidden = t !== 'book' && t !== 'trades'; b.querySelector('[data-c=cum]').hidden = t !== 'book'; b.querySelector('.mo-f').hidden = t !== 'trades';
    b.querySelector('.mo-ratio').hidden = t === 'data'; b.querySelector('.mo-str').hidden = t !== 'trades';
    b.querySelectorAll('[data-c=ex] button').forEach(x => x.classList.toggle('on', x.dataset.v === kit().book.ex));
    b.querySelectorAll('[data-c=unit] button').forEach(x => x.classList.toggle('on', x.dataset.v === (U ? 'usdt' : 'coin')));
    b.querySelectorAll('[data-c=per] button').forEach(x => x.classList.toggle('on', x.dataset.v === this.dPer));
    const cb = b.querySelector('[data-c=cum]'); cb.classList.toggle('on', this.cum); cb.setAttribute('aria-pressed', String(this.cum));
    const f = b.querySelector('.mo-f select'); if(+f.value !== this.trMin) f.value = String(this.trMin);
    const ql = (this.cum ? '누적 ' : '') + (U ? 'USDT' : '수량'), H = b.querySelectorAll('.mo-h i'); setT(H[0], ql); setT(H[3], ql); setT(b.querySelectorAll('.mo-th span')[2], U ? '금액(USDT)' : '수량') },
  /* 호가 / 깊이 / 체결 */
  drawOb(){ const v = this.app.v, b = this.below; if(!v || !b) return; this.layoutOb(); const pr = Math.max(0, v.prec != null ? v.prec : 2), K = kit();
    const src = b.querySelector('.mo-src'), ratio = b.querySelector('.mo-ratio');
    if(this.tab === 'data'){ setT(src, v.market === 'futures' ? '바이낸스 선물 통계' : ''); this.dataSync(v); return }
    if(this.tab === 'trades'){ const o = this.tr, U = this.unit === 'usdt', min = this.trMin || 0; setT(src, o ? o.src : '');
      const L = o ? (min ? o.big[min] || [] : o.list).slice(0, 30) : [], tl = b.querySelector('.mo-tl');
      setH(tl, L.length ? L.map(x => { const d = new Date(x.t), usd = x.p * x.q; return `<div class="mo-t${usd >= 1e5 ? ' big' : ''}"><span class="dim">${LC.pad(d.getHours())}:${LC.pad(d.getMinutes())}:${LC.pad(d.getSeconds())}</span><span class="${x.buy ? 'up' : 'down'}">${LC.fmtN(x.p, pr)}</span><span>${U ? usdT(usd) : K.qtyTxt(x.q)}</span></div>` }).join('')
        : `<div class="mo-empty dim">${min ? (TRMIN.find(m => m[0] === min) || [, ''])[1] + ' 체결을 기다리는 중' : '체결 기다리는 중'}</div>`);
      const bq = L.reduce((s, x) => s + (x.buy ? x.p * x.q : 0), 0), aq = L.reduce((s, x) => s + (x.buy ? 0 : x.p * x.q), 0); this.drawRatio(ratio, bq, aq, min ? '큰 체결' : '최근 체결');
      /* 체결강도: 연 지 5분이 안 됐으면 연 뒤부터 센 값이에요 */
      const S = o && o.str, age = S ? (Date.now() - S.at) / 1000 : 0, s1 = S ? S.get(60) : null, s5 = S ? S.get(300) : null, c = x => x == null ? '' : x >= 100 ? 'up' : 'down';
      setH(b.querySelector('.mo-str'), `<span>체결강도</span><b class="${c(s1)}">${LC.tStrTxt(s1)}</b><small>${age < 60 ? Math.round(age) + '초' : '1분'}</small><b class="${c(s5)}">${LC.tStrTxt(s5)}</b><small>${age < 300 ? (age < 60 ? Math.round(age) + '초' : Math.floor(age / 60) + '분 ' + Math.round(age % 60) + '초') : '5분'}</small>`); return }
    const o = this.ob; setT(src, o ? (o.ex === 'HL' ? 'Hyperliquid' : o.ex) + ' 호가' : '');
    if(!o){ this.drawRatio(ratio, 0, 0); return } this.setupGroups(v);
    const n = 20, g = this.tab === 'book' ? +((1 / 10 ** pr) * K.MULT[this.gi || 0]).toFixed(10) : 0, bids = K.aggOf(o.bids, 'bid', g, n), asks = K.aggOf(o.asks, 'ask', g, n);
    const sb = bids.reduce((s, [p, q]) => s + p * q, 0), sa = asks.reduce((s, [p, q]) => s + p * q, 0); this.drawRatio(ratio, sb, sa, '호가 20단계');
    if(this.tab === 'depth') return this.drawDepth(this.deepOf(v, o), pr);
    const rows = b.querySelector('.mo-rows');
    if(!bids.length || !asks.length){ setH(rows, '<div class="mo-empty dim">호가 기다리는 중</div>'); return }
    /* 코인 개수 / USDT 금액, 한 줄씩 / 가까운 호가부터 쌓은 누적 */
    const U = this.unit === 'usdt', cum = this.cum, val = L => { let c = 0; return L.map(([p, q]) => { const x = U ? p * q : q; c += x; return [p, cum ? c : x] }) };
    const bv = val(bids), av = val(asks), maxQ = Math.max(...bv.map(x => x[1]), ...av.map(x => x[1]), 1e-12), w = q => Math.min(100, q / maxQ * 100).toFixed(1) + '%', qt = q => U ? usdT(q) : K.qtyTxt(q);
    /* 줄은 한 번 만들고 글자·막대만 바꿔요. 매번 새로 만들면 누르는 사이에 줄이 바뀌어 눌림이 빠질 수 있어요 */
    if(rows.children.length !== n || !rows.firstElementChild.classList.contains('mo-r'))
      rows.innerHTML = Array.from({ length: n }, () => '<div class="mo-r"><div class="mo-b"><i></i><span></span><span class="up"></span></div><div class="mo-a"><i></i><span class="down"></span><span></span></div></div>').join('');
    const put = (c, L, side) => { if(!L){ if(c.dataset.p){ delete c.dataset.p; c.style.visibility = 'hidden' } return } const px = String(L[0]); if(c.dataset.p !== px) c.dataset.p = px; c.style.visibility = '';
      const bar = c.children[0], ww = w(L[1]); if(bar.style.width !== ww) bar.style.width = ww; const q = qt(L[1]), pt = LC.fmtN(L[0], pr);
      if(side === 'b'){ setT(c.children[1], q); setT(c.children[2], pt) } else { setT(c.children[1], pt); setT(c.children[2], q) } };
    for(let i = 0; i < n; i++){ const r = rows.children[i]; put(r.children[0], bv[i], 'b'); put(r.children[1], av[i], 'a') } },
  /* 데이터 탭: 바이낸스 선물 통계(미결제약정 · 롱/숏 비율 · 상위 트레이더 · 테이커 매수/매도 · 펀딩비 기록)를 1분마다 받아 작은 그래프로 */
  dataSync(v, force){ const el = this.below.querySelector('.md-cards'), at = this.below.querySelector('.md-at');
    if(v.market !== 'futures'){ this.dd = null; setT(at, ''); setH(el, '<div class="mo-empty dim">데이터 탭은 바이낸스 선물(USDT 무기한) 종목에서 보여요</div>'); return }
    const key = v.sym + '|' + this.dPer, d = this.dd;
    if(d && d.key === key){ if(this.dSig !== d.at + '|' + key) this.drawData() } else if(!d || d.key !== key){ if(this.dKey !== key){ this.dKey = key; setH(el, '<div class="mo-empty dim">데이터 받는 중</div>') } }
    if(this.dBusy || (!force && d && d.key === key && Date.now() - d.at < 6e4)) return; this.dBusy = true;
    const F = LC.EP.futures, s = v.sym, per = this.dPer, g = u => LC.getJSON(u).catch(() => null), q = `symbol=${s}&period=${per}&limit=30`;
    Promise.all([g(`${F.data}/openInterestHist?${q}`), g(`${F.data}/globalLongShortAccountRatio?${q}`), g(`${F.data}/topLongShortPositionRatio?${q}`), g(`${F.data}/takerlongshortRatio?${q}`), g(`${F.rest}/fundingRate?symbol=${s}&limit=30`)])
      .then(([oi, ls, top, tk, fr]) => { const A = x => Array.isArray(x) ? x.slice().sort((a, b) => (+a.timestamp || +a.fundingTime) - (+b.timestamp || +b.fundingTime)) : [];
        this.dd = { key, at: Date.now(), oi: A(oi), ls: A(ls), top: A(top), tk: A(tk), fr: A(fr) }; if(this.tab === 'data') this.drawData() })
      .finally(() => { this.dBusy = false }) },
  drawData(){ const d = this.dd, el = this.below.querySelector('.md-cards'); if(!d || !el) return; this.dSig = d.at + '|' + d.key;
    const nm = (DPER.find(x => x[0] === d.key.split('|')[1]) || [, ''])[1], last = a => a[a.length - 1], pc = (a, b) => b ? (a / b - 1) * 100 : null;
    const C = [];
    if(d.oi.length){ const L = last(d.oi), F = d.oi[0], vv = +L.sumOpenInterestValue, ch = pc(vv, +F.sumOpenInterestValue);
      C.push(['oi', '미결제약정', '$' + LC.fmtBig(vv), `${LC.fmtBig(+L.sumOpenInterest)} ${kit().nmOf(this.app.v.sym, 'futures')} · ${nm} ${d.oi.length - 1}개 전보다 <b class="${cls(ch)}">${pct(ch)}</b>`, d.oi.map(x => +x.sumOpenInterestValue), 'line']) }
    if(d.ls.length){ const L = last(d.ls); C.push(['ls', '롱/숏 계정 비율', (+L.longShortRatio).toFixed(2), `롱 <b class="up">${(+L.longAccount * 100).toFixed(1)}%</b> · 숏 <b class="down">${(+L.shortAccount * 100).toFixed(1)}%</b> (모든 계정)`, d.ls.map(x => +x.longShortRatio), 'line', 1]) }
    if(d.top.length){ const L = last(d.top); C.push(['top', '상위 트레이더 롱/숏', (+L.longShortRatio).toFixed(2), `롱 <b class="up">${(+L.longAccount * 100).toFixed(1)}%</b> · 숏 <b class="down">${(+L.shortAccount * 100).toFixed(1)}%</b> (포지션 기준)`, d.top.map(x => +x.longShortRatio), 'line', 1]) }
    if(d.tk.length){ const L = last(d.tk), r = +L.buySellRatio; C.push(['tk', '테이커 매수/매도', r.toFixed(2), `시장가 매수 ${LC.fmtBig(+L.buyVol)} · 매도 ${LC.fmtBig(+L.sellVol)} (${nm} 한 칸)`, d.tk.map(x => +x.buySellRatio - 1), 'bar']) }
    if(d.fr.length){ const L = last(d.fr), f = +L.fundingRate * 100, avg = d.fr.reduce((s, x) => s + +x.fundingRate, 0) / d.fr.length * 100, pos = d.fr.filter(x => +x.fundingRate > 0).length;
      C.push(['fr', '펀딩비 기록', (f >= 0 ? '+' : '') + f.toFixed(4) + '%', `최근 ${d.fr.length}번 평균 ${(avg >= 0 ? '+' : '') + avg.toFixed(4)}% · 양수 ${pos}번`, d.fr.map(x => +x.fundingRate), 'bar']) }
    if(!C.length){ setH(el, '<div class="mo-empty dim">데이터를 받지 못했어요. 잠시 뒤 다시 해 볼게요</div>'); return }
    const t = new Date(d.at); setT(this.below.querySelector('.md-at'), `${LC.pad(t.getHours())}:${LC.pad(t.getMinutes())} 받음 · 1분마다`);
    setH(el, C.map(([k, ti, vv, sub]) => `<div class="md-c" data-k="${k}"><div class="md-h"><b>${ti}</b><span class="md-v num">${vv}</span></div><div class="md-s num">${sub}</div><canvas class="md-cv"></canvas></div>`).join(''));
    C.forEach(([k, , , , vals, kind, ref]) => this.spark(el.querySelector(`[data-k="${k}"] canvas`), vals, kind, ref)) },
  /* 작은 그래프: 선(기준선이 있으면 점선) 또는 0을 가운데로 한 막대 */
  spark(cv, vals, kind, ref){ if(!cv || !vals.length) return; const W = cv.clientWidth, H = cv.clientHeight; if(!W || !H) return; const dpr = devicePixelRatio || 1;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
    const up = css('--up') || '#5b9cf6', dn = css('--down') || '#f0616d', dim = css('--dim') || '#8b8f98', pad = 4;
    if(kind === 'bar'){ const m = Math.max(...vals.map(Math.abs), 1e-12), bw = W / vals.length, mid = H / 2;
      vals.forEach((x, i) => { const h = Math.abs(x) / m * (mid - pad); c.fillStyle = x >= 0 ? up : dn; c.fillRect(i * bw + 1, x >= 0 ? mid - h : mid, Math.max(1, bw - 2), Math.max(1, h)) });
      c.fillStyle = dim; c.globalAlpha = .4; c.fillRect(0, mid, W, 1); c.globalAlpha = 1; return }
    const all = ref != null ? vals.concat(ref) : vals, lo = Math.min(...all), hi = Math.max(...all), rg = hi - lo || 1, X = i => vals.length > 1 ? i / (vals.length - 1) * (W - 2) + 1 : W / 2, Y = x => H - pad - (x - lo) / rg * (H - pad * 2);
    if(ref != null){ c.strokeStyle = dim; c.globalAlpha = .6; c.setLineDash([3, 3]); c.beginPath(); c.moveTo(0, Y(ref)); c.lineTo(W, Y(ref)); c.stroke(); c.setLineDash([]); c.globalAlpha = 1 }
    const col = vals[vals.length - 1] >= vals[0] ? up : dn; c.strokeStyle = col; c.lineWidth = 1.6; c.beginPath(); vals.forEach((x, i) => i ? c.lineTo(X(i), Y(x)) : c.moveTo(X(i), Y(x))); c.stroke();
    c.lineTo(X(vals.length - 1), H); c.lineTo(X(0), H); c.closePath(); c.globalAlpha = .12; c.fillStyle = col; c.fill(); c.globalAlpha = 1 },
  /* 깊이: 바이낸스 실시간 호가는 20단계뿐이라, 깊이 탭이 보이는 동안 8초마다 더 깊은 호가(선물 1000 · 현물 500단계)를 한 번 받아 실시간 20단계 바깥에 이어 붙여요 */
  deepOf(v, o){ if(o.ex !== 'Binance' || v.market === 'hl' || !o.bids.size || !o.asks.size) return o; const key = v.market + '|' + v.sym, d = this.dp;
    if(!this.dpBusy && (!d || d.key !== key || Date.now() - d.at > 8000)){ this.dpBusy = true;
      LC.getJSON(`${LC.EP[v.market].rest}/depth?symbol=${v.sym}&limit=${v.market === 'futures' ? 1000 : 500}`)
        .then(r => { if(r && Array.isArray(r.bids) && Array.isArray(r.asks)) this.dp = { key, at: Date.now(), bids: r.bids.map(x => [+x[0], +x[1]]), asks: r.asks.map(x => [+x[0], +x[1]]) } })
        .catch(() => {}).finally(() => { this.dpBusy = false }) }
    if(!d || d.key !== key || Date.now() - d.at > 30000) return o;
    const lb = Math.min(...o.bids.keys()), ha = Math.max(...o.asks.keys());
    return { ex: o.ex, bids: new Map([...d.bids.filter(([p]) => p < lb), ...o.bids]), asks: new Map([...d.asks.filter(([p]) => p > ha), ...o.asks]) } },
  drawRatio(el, b, a, what){ const t = b + a, r = t ? b / t * 100 : 50, sp = el.children, bar = el.querySelector('i');
    setT(sp[0], t ? r.toFixed(2) + '%' : '-'); setT(sp[2], t ? (100 - r).toFixed(2) + '%' : '-'); bar.children[0].style.flexBasis = r.toFixed(2) + '%';
    if(what && el.title !== `매수·매도 비율 (${what})`) el.title = `매수·매도 비율 (${what})` },
  /* 깊이: 가운데 값에서 양쪽으로 누적 수량 계단 (매수 왼쪽 · 매도 오른쪽) */
  drawDepth(o, pr){ const cv = this.below.querySelector('.mo-cv'), W = cv.clientWidth, H = cv.clientHeight; if(!W || !H) return;
    const dpr = devicePixelRatio || 1; if(cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)){ cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr) }
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
    const B = [...o.bids].filter(x => x[1] > 0).sort((a, b) => b[0] - a[0]), A = [...o.asks].filter(x => x[1] > 0).sort((a, b) => a[0] - b[0]);
    const font = `11px ${LC.FONT || 'sans-serif'}`; c.font = font; c.fillStyle = css('--dim') || '#8b8f98';
    if(!B.length || !A.length){ c.textAlign = 'center'; c.fillText('호가 기다리는 중', W / 2, H / 2); return }
    /* 가운데 값에서 ±2%까지만 그려요. 멀리 있는 큰 벽 때문에 가까운 쪽이 납작해지지 않게, 누적도 그 안에서만 세요 */
    const mid = (B[0][0] + A[0][0]) / 2, half = Math.max(Math.min(Math.max(mid - B[B.length - 1][0], A[A.length - 1][0] - mid) || mid * 0.001, mid * 0.02), (A[0][0] - B[0][0]) * 0.6), padB = 18, padT = 16;
    let cb = 0, ca = 0; const cB = [], cA = []; for(const [p, q] of B){ if(p < mid - half) break; cB.push([p, cb += q]) } for(const [p, q] of A){ if(p > mid + half) break; cA.push([p, ca += q]) }
    const maxC = Math.max(cb, ca) || 1; this.dRange = [mid - half, mid + half, cB.length, cA.length];
    const X = p => (p - (mid - half)) / (2 * half) * W, Y = q => H - padB - q / maxC * (H - padB - padT);
    const area = (pts, col) => { c.beginPath(); c.moveTo(X(pts[0][0]), H - padB); let py = H - padB; pts.forEach(([p, q]) => { const x = X(p); c.lineTo(x, py); py = Y(q); c.lineTo(x, py) });
      c.lineTo(pts === cB ? 0 : W, py); c.lineTo(pts === cB ? 0 : W, H - padB); c.closePath(); c.globalAlpha = .18; c.fillStyle = col; c.fill(); c.globalAlpha = 1;
      c.beginPath(); c.moveTo(X(pts[0][0]), H - padB); py = H - padB; pts.forEach(([p, q]) => { const x = X(p); c.lineTo(x, py); py = Y(q); c.lineTo(x, py) }); c.lineTo(pts === cB ? 0 : W, py); c.strokeStyle = col; c.lineWidth = 1.5; c.stroke() };
    area(cB, css('--up') || '#5b9cf6'); area(cA, css('--down') || '#f0616d');
    c.fillStyle = css('--dim') || '#8b8f98'; c.textBaseline = 'alphabetic';
    c.textAlign = 'left'; c.fillText(LC.fmtN(mid - half, pr), 4, H - 4); c.textAlign = 'right'; c.fillText(LC.fmtN(mid + half, pr), W - 4, H - 4);
    c.textAlign = 'center'; c.fillStyle = css('--ink') || '#e6e8ec'; c.fillText(LC.fmtN(mid, pr), W / 2, H - 4);
    c.textAlign = 'left'; c.fillStyle = css('--dim') || '#8b8f98'; c.fillText('누적 ' + kit().qtyTxt(maxC), 4, 12) }
};
LC.mpage = MP;
})();
