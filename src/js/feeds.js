/* 오른쪽 창: 지표 목록, 아비트라지, 뉴스, X 피드 */
(() => {
const { esc, plain, link, store, getJSON } = LC;
const ago = t => { const s = Math.max(0, (Date.now() - t) / 1000); return s < 60 ? '방금' : s < 3600 ? Math.floor(s/60) + '분 전' : s < 86400 ? Math.floor(s/3600) + '시간 전' : Math.floor(s/86400) + '일 전' };
const RSS = u => `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(u)}`;
const pTime = s => { const t = Date.parse(String(s).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? '' : 'Z')); return isNaN(t) ? Date.now() : t };

/* ── 지금 차트에 들어간 지표 ── */
const IND = {
  id:'ind', label:'지표',
  mount(el, app){ this.el = el; this.app = app;
    el.innerHTML = `<div class="fd-head"><b>이 차트의 지표</b><button class="btn sm" id="indAdd">+ 지표 추가</button></div><div class="fd-list ind-list"></div>`;
    el.querySelector('#indAdd').onclick = () => app.indModal();
    el.querySelector('.ind-list').onclick = e => { const a = e.target.closest('[data-a]'), r = e.target.closest('[data-id]'); if(!r) return; const v = app.v, ind = v && v.inds.find(i => i.id === r.dataset.id); if(!ind) return;
      if(!a || a.dataset.a === 'set') return v.editInd(ind);
      if(a.dataset.a === 'del') v.removeInd(ind); else v.toggleInd(ind); this.render() };
    setInterval(() => { if(!el.hidden) this.render() }, 2000) },
  onSymbol(){ if(!this.el.hidden) this.render() }, onShow(on){ if(on) this.render() },
  render(){ const v = this.app.v, L = this.el.querySelector('.ind-list'); if(!v) return;
    /* 선이 없는 지표는 대표 색이 투명이라 까만 점으로 보였어요: 그때는 상자 · 라벨 색을 써요 */
    const dot = i => { const f = i.style && i.style.fill, c = LC.color.parseColor(i.color || '#888888'); return c.a === 0 && f && f.color ? LC.color.parseColor(f.color).hex : c.hex };
    const sig = v.inds.map(i => i.id + i.hidden + dot(i) + JSON.stringify(i.params)).join('|'); if(sig === this.sig) return; this.sig = sig;
    L.innerHTML = v.inds.length ? v.inds.map(i => `<div class="ind-row ${i.hidden ? 'off' : ''}" data-id="${i.id}"><i style="background:${dot(i)}"></i>
      <div><b>${esc(i.def.title ? i.def.title(i.params) : i.def.label)}</b><small class="dim">${esc(i.def.cat || '')} · ${i.def.overlay ? '차트 위' : '아래 칸'}</small></div>
      <span class="ix-act"><button data-a="eye" title="보이기/숨기기">${i.hidden ? '◌' : '◉'}</button><button data-a="set" title="설정">⚙</button><button data-a="del" title="지우기">✕</button></span></div>`).join('')
      : '<div class="empty">아직 지표가 없어요. 위의 "지표 추가"를 눌러 보세요.</div>' }
};

/* ── 아비트라지: 거래소 간 선물 가격·펀딩 차이 ── */
const EX = {
  Binance: async () => { const [p, f] = await Promise.all([getJSON(`${LC.EP.futures.rest}/ticker/price`), getJSON(`${LC.EP.futures.rest}/premiumIndex`)]);
    const o = {}; p.forEach(x => { if(x.symbol.endsWith('USDT')) o[x.symbol.slice(0, -4)] = { p:+x.price } }); f.forEach(x => { const b = x.symbol.slice(0, -4); if(o[b]) o[b].f = +x.lastFundingRate*100 }); return o },
  Bybit: async () => { const d = await getJSON('https://api.bybit.com/v5/market/tickers?category=linear'); const o = {};
    d.result.list.forEach(x => { if(x.symbol.endsWith('USDT') && +x.lastPrice) o[x.symbol.slice(0, -4)] = { p:+x.lastPrice, f: x.fundingRate === '' ? null : +x.fundingRate*100 } }); return o },
  OKX: async () => { const d = await getJSON('https://www.okx.com/api/v5/market/tickers?instType=SWAP'); const o = {};
    d.data.forEach(x => { if(x.instId.endsWith('-USDT-SWAP') && +x.last) o[x.instId.split('-')[0]] = { p:+x.last } }); return o },
  Bitget: async () => { const d = await getJSON('https://api.bitget.com/api/v2/mix/market/tickers?productType=USDT-FUTURES'); const o = {};
    d.data.forEach(x => { if(x.symbol.endsWith('USDT') && +x.lastPr) o[x.symbol.slice(0, -4)] = { p:+x.lastPr, f: x.fundingRate != null ? +x.fundingRate*100 : null } }); return o },
  Gate: async () => { const d = await getJSON('https://api.gateio.ws/api/v4/futures/usdt/tickers'); const o = {};
    d.forEach(x => { if(x.contract.endsWith('_USDT') && +x.last) o[x.contract.slice(0, -5)] = { p:+x.last, f: x.funding_rate != null ? +x.funding_rate*100 : null } }); return o }
};
const ARB = {
  id:'arb', label:'아비트라지', tab: store.get('arbTab', 'px'), data:{}, sort: Object.assign({ px:'d', fd:'d', kp:'vol', fs:'x' }, store.get('arbSort', {})),
  mount(el, app){ this.el = el; this.app = app;
    el.innerHTML = `<div class="sub-tabs"><button data-t="px">가격 차이</button><button data-t="fd">펀딩 차이</button><button data-t="fs">선물 · 현물</button><button data-t="kp">김치 프리미엄</button></div>
      <div class="fd-sub dim"></div><div class="flow-ctl arb-sort"></div><div class="arb-head"></div><div class="fd-list arb-list"></div>`;
    /* 정렬: 큰 순(내림차순) · 작은 순(오름차순), 김프는 거래대금 순도 */
    const setSort = v => { this.sort[this.tab] = v; store.set('arbSort', this.sort); this.render() };
    el.querySelector('.arb-sort').onclick = e => { const b = e.target.closest('[data-o]'); if(b) setSort(b.dataset.o) };
    el.querySelector('.arb-head').onclick = e => { const h = e.target.closest('[data-hk]'); if(h) setSort(this.sort[this.tab] === 'd' ? 'a' : 'd') };
    el.querySelector('.sub-tabs').onclick = e => { const b = e.target.closest('button'); if(!b) return; this.tab = b.dataset.t; store.set('arbTab', this.tab); this.render(); this.more() };
    el.querySelector('.arb-list').onclick = e => { const r = e.target.closest('[data-s]'); if(r) app.openSymbol(r.dataset.s, 'futures') };
    setInterval(() => { if(!el.hidden){ this.load(); this.more() } }, 15000) },
  onShow(on){ if(on){ this.load(); this.more() } },
  more(){ if(this.tab === 'kp') this.loadKp(); else if(this.tab === 'fs') this.loadFs() },
  async load(){ if(this.busy) return; this.busy = true;
    const r = await Promise.allSettled(Object.entries(EX).map(async ([n, f]) => [n, await f()]));
    r.forEach(x => { if(x.status === 'fulfilled') this.data[x.value[0]] = x.value[1] }); this.at = Date.now(); this.busy = false; this.render() },
  /* 바이낸스 선물과 현물을 같은 순간의 호가 가운데로 견줘요 (요청 무게 5 + 4). 1000PEPE처럼 묶어서 거래하는 선물은 현물 값에 그만큼 곱해요 */
  async loadFs(){ try{ const mid = L => { const o = {}; L.forEach(x => { const b = +x.bidPrice, a = +x.askPrice; if(b > 0 && a > 0 && /USDT$/.test(x.symbol)) o[x.symbol.slice(0, -4)] = (b + a) / 2 }); return o };
      const [f, s] = (await Promise.all([getJSON(`${LC.EP.futures.rest}/ticker/bookTicker`), getJSON(`${LC.EP.spot.rest}/ticker/bookTicker`)])).map(mid), T = this.app.tickers.futures || {};
      this.fs = Object.keys(f).map(b => { const m = s[b] ? null : b.match(/^(1000000|10000|1000|1M)(?=[A-Z])/), k = m ? (m[1] === '1M' ? 1e6 : +m[1]) : 1, c = m ? b.slice(m[1].length) : b, sp = s[c] * k, q = (T[b + 'USDT'] || {}).q || 0; return sp > 0 && q >= 3e6 ? { b, c, k, f:f[b], s:sp, q, d:(f[b] / sp - 1) * 100 } : null }).filter(r => r && Math.abs(r.d) < 20); this.fsAt = Date.now() }catch(e){ if(!this.fs) this.fsErr = true } this.render() },
  async loadKp(){ await LC.kimpNorm.load(); try{ if(!this.kpAt || Date.now() - this.kpAt > 14000){ this.kpAt = Date.now();
      const [up, bn] = await Promise.all([getJSON('https://api.upbit.com/v1/ticker/all?quote_currencies=KRW'), getJSON(`${LC.EP.spot.rest}/ticker/price`)]);
      const P = Object.fromEntries(bn.filter(x => x.symbol.endsWith('USDT')).map(x => [x.symbol.slice(0, -4), +x.price])), usdt = (up.find(x => x.market === 'KRW-USDT') || {}).trade_price;
      this.kp = { usdt, rows: up.filter(x => P[x.market.slice(4)] && usdt).map(x => { const c = x.market.slice(4); return { c, krw:x.trade_price, kp:(x.trade_price/(P[c]*usdt) - 1)*100, vol:x.acc_trade_price_24h } }).sort((a, b) => b.vol - a.vol) } } }catch(e){} this.render() },
  render(){
    if(this.el.hidden) return; this.el.querySelectorAll('.sub-tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === this.tab));
    const L = this.el.querySelector('.arb-list'), H = this.el.querySelector('.arb-head'), sub = this.el.querySelector('.fd-sub'), names = Object.keys(this.data), so = this.sort[this.tab] || 'd';
    const SO = this.tab === 'fs' ? [['x', '많이 벌어진 순'], ['d', '선물이 비싼 순 ▼'], ['a', '현물이 비싼 순 ▲']] : this.tab === 'kp' ? [['vol', '거래대금 순'], ['d', '김프 높은 순 ▼'], ['a', '김프 낮은 순 ▲'], ['n', '평소보다 튄 순']] : [['d', '차이 큰 순 ▼'], ['a', '차이 작은 순 ▲']];
    this.el.querySelector('.arb-sort').innerHTML = `<span class="dim">정렬</span><span class="seg">${SO.map(([k, t]) => `<button data-o="${k}" class="${so === k ? 'on' : ''}">${t}</button>`).join('')}</span>`;
    const arrow = so === 'a' ? ' ▲' : so === 'd' ? ' ▼' : '', ord = (A, f) => so === 'a' ? A.sort((x, y) => f(x) - f(y)) : A.sort((x, y) => f(y) - f(x));
    if(this.tab === 'fs'){ sub.textContent = `바이낸스 선물 ÷ 현물 − 1 · 하루 거래대금 $3M 이상 · ${this.fsAt ? ago(this.fsAt) + ' 갱신' : ''}. 펀딩은 다음에 낼 비율이고, +면 롱이 숏에게 내요`;
      H.innerHTML = `<div class="arow h"><span>코인</span><span>선물 / 현물</span><span data-hk="fs" title="눌러서 선물이 비싼 순 / 현물이 비싼 순">차이${arrow}</span></div>`;
      const R = this.fs ? (so === 'x' ? this.fs.slice().sort((a, b) => Math.abs(b.d) - Math.abs(a.d)) : ord(this.fs.slice(), r => r.d)).slice(0, 60) : null, F = b => { const x = (this.data.Binance || {})[b]; return x && x.f != null && isFinite(x.f) ? ` · 펀딩 ${x.f >= 0 ? '+' : ''}${x.f.toFixed(3)}%` : '' };
      L.innerHTML = R ? (R.length ? R.map(r => `<div class="arow" data-s="${esc(r.b)}USDT"><b>${esc(r.b)}<small class="dim">${LC.watch.usd(r.q)}</small></b><span class="num"><small>선물</small> ${LC.fmtPx(r.f)}<br><small>현물</small> ${LC.fmtPx(r.s)}</span><span class="num ${r.d >= 0.1 ? 'up' : r.d <= -0.1 ? 'down' : ''}">${r.d >= 0 ? '+' : ''}${r.d.toFixed(3)}%<small class="dim" style="display:block">${F(r.b).slice(3)}</small></span></div>`).join('') : '<div class="empty">견줄 종목이 없어요</div>') : `<div class="empty">${this.fsErr ? '시세를 못 받았어요. 잠시 뒤 다시 받아요' : '불러오는 중…'}</div>`; return }
    if(this.tab === 'kp'){ sub.textContent = `업비트 원화 가격을 업비트 USDT 시세로 바꿔 바이낸스와 비교 (${so === 'vol' ? '거래대금 순' : so === 'd' ? '김프 높은 순' : so === 'n' ? '평소보다 튄 순' : '김프 낮은 순'}, 60개). ${LC.kimpNorm.note()}`;
      H.innerHTML = `<div class="arow h"><span>코인</span><span>업비트</span><span data-hk="kp" title="눌러서 높은 순 / 낮은 순">김프${arrow}</span></div>`;
      const kn = r => { const x = LC.kimpNorm.of(r.c, r.kp); return x ? Math.abs(x.d) : -1 }, R = this.kp ? (so === 'vol' ? this.kp.rows.slice() : so === 'n' ? this.kp.rows.slice().sort((a, b) => kn(b) - kn(a)) : ord(this.kp.rows.slice(), r => r.kp)).slice(0, 60) : null;
      L.innerHTML = R ? R.map(r => `<div class="arow" data-s="${esc(r.c)}USDT"><b>${esc(r.c)}<small class="dim">${r.vol >= 1e8 ? Math.round(r.vol / 1e8).toLocaleString('ko-KR') + '억' : Math.round(r.vol / 1e4).toLocaleString('ko-KR') + '만'}</small>${LC.kimpNorm.flag(r.c)}</b><span class="num">₩${LC.fmtPx(r.krw)}</span><span class="num ${r.kp >= 0 ? 'up' : 'down'}">${Math.abs(r.kp) >= 15 ? '⚠ ' : ''}${LC.fmtPct(r.kp)}${LC.kimpNorm.of(r.c, r.kp) ? `<small class="dim" style="display:block">평소 ${LC.kimpNorm.cell(r.c, r.kp)}</small>` : ''}</span></div>`).join('') : '<div class="empty">불러오는 중…</div>'; return }
    if(!names.length){ L.innerHTML = '<div class="empty">거래소 5곳 시세를 모으는 중…</div>'; return }
    const top = new Set(Object.entries((this.app.tickers.futures || {})).sort((a, b) => b[1].q - a[1].q).slice(0, 200).map(x => x[0].slice(0, -4)));
    const bases = Object.keys(this.data.Binance || {}).filter(b => !top.size || top.has(b));
    sub.textContent = `${names.join(' · ')} 무기한 선물 · ${this.at ? ago(this.at) : ''} 갱신 · 차이가 20% 넘으면 같은 이름 다른 코인일 수 있어 뺐어요`;
    if(this.tab === 'px'){
      const rows = bases.map(b => { const q = names.map(n => [n, (this.data[n][b] || {}).p]).filter(x => x[1]); if(q.length < 3) return null;
        q.sort((x, y) => x[1] - y[1]); const lo = q[0], hi = q[q.length-1], sp = (hi[1]/lo[1] - 1)*100; return sp > 20 ? null : { b, lo, hi, sp, n:q.length } }).filter(Boolean);
      ord(rows, r => r.sp); rows.length = Math.min(rows.length, 60);
      H.innerHTML = `<div class="arow h"><span>코인</span><span>싸게 → 비싸게</span><span data-hk="sp" title="눌러서 큰 순 / 작은 순">차이${arrow}</span></div>`;
      L.innerHTML = rows.map(r => `<div class="arow" data-s="${esc(r.b)}USDT"><b>${esc(r.b)}<small class="dim">${r.n}곳</small></b><span class="num"><small>${r.lo[0]}</small> ${LC.fmtPx(r.lo[1])}<br><small>${r.hi[0]}</small> ${LC.fmtPx(r.hi[1])}</span><span class="num ${r.sp >= 0.3 ? 'up' : ''}">${r.sp.toFixed(3)}%</span></div>`).join('');
    } else {
      const rows = bases.map(b => { const q = names.map(n => [n, (this.data[n][b] || {}).f]).filter(x => x[1] != null && isFinite(x[1])); if(q.length < 2) return null;
        q.sort((x, y) => x[1] - y[1]); const lo = q[0], hi = q[q.length-1]; return { b, lo, hi, d:hi[1] - lo[1] } }).filter(Boolean);
      ord(rows, r => r.d); rows.length = Math.min(rows.length, 60);
      H.innerHTML = `<div class="arow h"><span>코인</span><span>낮은 곳 → 높은 곳</span><span data-hk="d" title="눌러서 큰 순 / 작은 순">차이${arrow}</span></div>`;
      L.innerHTML = rows.map(r => `<div class="arow" data-s="${esc(r.b)}USDT"><b>${esc(r.b)}</b><span class="num"><small>${r.lo[0]}</small> <span class="${r.lo[1] >= 0 ? 'up' : 'down'}">${r.lo[1].toFixed(4)}%</span><br><small>${r.hi[0]}</small> <span class="${r.hi[1] >= 0 ? 'up' : 'down'}">${r.hi[1].toFixed(4)}%</span></span><span class="num">${r.d.toFixed(4)}%</span></div>`).join('');
    }
  }
};

/* ── 뉴스: newscore.js(LC.news)가 모으고 분류한 걸 중요도·시간 순으로 보여줘요 ── */
const NEWS = {
  id:'news', label:'뉴스', tab: store.get('newsTab2', 'all'),
  mount(el, app){ this.el = el; this.app = app;
    el.innerHTML = `<div class="fd-head"><b>암호화폐 뉴스</b><a class="btn sm" href="news.html" target="_blank" rel="noopener">크게 보기 ↗</a></div>
      <div class="sub-tabs"><button data-t="all">최신</button><button data-t="imp">중요도 순</button><button data-t="coin">이 종목</button><button data-t="ntc">거래소 공지</button></div><div class="fd-sub dim"></div><div class="fd-list news-list"></div>`;
    el.querySelector('.sub-tabs').onclick = e => { const b = e.target.closest('button'); if(!b) return; this.tab = b.dataset.t; store.set('newsTab2', this.tab); this.render(); if(this.tab === 'ntc' && !LC.news.notices.length) this.loadN() };
    setInterval(() => { if(!el.hidden) this.load() }, 300000); setInterval(() => { if(!el.hidden) this.render() }, 30000) },
  onShow(on){ if(on){ if(!LC.news.at || Date.now() - LC.news.at > 120000) this.load(); if(this.tab === 'ntc') this.loadN(); this.render() } }, onSymbol(){ if(!this.el.hidden && this.tab === 'coin') this.render() },
  async load(){ if(!this._tr){ this._tr = 1; LC.bus && LC.bus.on('newsTr', () => this.render()) } if(this.busy) return; this.busy = true; this.render(); try{ await LC.news.load() }catch(e){} LC.news.loadedOnce = true; this.busy = false; this.render() },
  async loadN(){ try{ await LC.news.loadNotices() }catch(e){} this.render() },
  render(){ if(this.el.hidden) return; const N = LC.news; this.el.querySelectorAll('.sub-tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === this.tab));
    const sub = this.el.querySelector('.fd-sub'), L = this.el.querySelector('.news-list');
    if(this.tab === 'ntc'){ sub.textContent = LC.srv && LC.srv.on ? '바이낸스 · 바이비트 · 비트겟 · 업비트 · OKX 공지' : '바이낸스 · 바이비트 · 비트겟 공지 (업비트·OKX는 내 서버를 연결하면 보여요)';
      L.innerHTML = N.notices.length ? N.notices.slice(0, 80).map(x => `<a class="nrow"${link(x.link)}><div class="nmeta"><b>${esc(x.ex)}</b><span class="nk ${x.kind}">${N.NKIND[x.kind]}</span><span class="dim">${ago(x.t)}</span></div><div class="ntitle">${esc(x.title)}</div></a>`).join('') : '<div class="empty">공지를 불러오는 중…</div>'; return }
    const v = this.app.v, coin = v ? v.sym.replace(/USDT$/, '').replace(/^1000/, '') : 'BTC', NM = { BTC:'비트코인|bitcoin', ETH:'이더리움|ethereum|ether', SOL:'솔라나|solana', XRP:'리플|xrp|ripple', DOGE:'도지|dogecoin' };
    const re = new RegExp(`(\\b${coin}\\b|${NM[coin] || coin})`, 'i');
    let items = N.items.filter(x => !x.cl || x.cl === x);
    if(this.tab === 'coin') items = items.filter(x => re.test(x.title));
    if(this.tab === 'imp') items = items.filter(x => Date.now() - x.t < 864e5).sort((a, b) => b.stars - a.stars || b.srcN - a.srcN || b.t - a.t);
    sub.textContent = this.busy && !N.items.length ? '뉴스를 모으는 중…' : N.at ? `${N.ok}/${N.SOURCES.length}곳 · ${ago(N.at)} 갱신 · ★ 많을수록 시장 전체에 큰 뉴스` : '';
    L.innerHTML = items.length ? items.slice(0, 120).map(x => { const S = N.STATUS[x.status]; return `<a class="nrow"${link(x.link)}><div class="nmeta"><span class="nst" style="--c:${S[2]}">${S[0]}</span><b class="${x.lang}">${esc(x.src)}</b>${x.srcN > 1 ? `<span class="dim">+${x.srcN - 1}곳</span>` : ''}<span class="stars s${x.stars}">${'★'.repeat(x.stars)}</span><span class="dim" style="margin-left:auto">${ago(x.t)}</span></div><div class="ntitle"${x.ko ? ` title="${esc(x.title)}"` : ''}>${esc(x.ko || x.title)}</div></a>` }).join('')
      : `<div class="empty">${this.busy ? LC.skel(7, 'tall') : this.tab === 'coin' ? `${esc(coin)} 관련 최근 뉴스가 없어요` : '뉴스를 못 받았어요. 잠시 뒤 다시 열어 주세요.'}</div>` }
};

/* ── X 피드: 계정들의 최근 글을 모아요 ──
   1순위: 내 서버(도우미 v1.7 이상)의 /x. 서버가 RSS를 열어 둔 공개 니터 인스턴스에서 바로 받아서 최신이에요 (브라우저는 CORS 때문에 직접 못 받아요).
   서버가 없거나 옛 버전이면 예전처럼 RSS 변환 서비스로 받는데, 이 서비스는 X 계정이면 오래된 사본만 돌려줘서(예전 미러 nitter.net·xcancel은 막힘) "늦은 사본"이라고 알려요 */
const X_DEF = ['WuBlockchain','tier10k','whale_alert','lookonchain','KobeissiLetter','zerohedge','BitcoinMagazine','DeItaone'];
const ACC = LC.live('xAccts', () => [...X_DEF]);
const XF = {
  id:'x', label:'X 피드', items:[], get accts(){ return ACC.get() }, set accts(v){ ACC.set(v) },
  mount(el, app){ this.el = el;
    el.innerHTML = `<div class="sub-tabs"><button data-t="feed" class="on">피드</button><button data-t="set">계정 설정</button></div><div class="fd-sub dim"></div><div class="fd-list x-list"></div>`;
    el.querySelector('.sub-tabs').onclick = e => { const b = e.target.closest('button'); if(!b) return; this.tab = b.dataset.t; el.querySelectorAll('.sub-tabs button').forEach(x => x.classList.toggle('on', x === b)); this.render() };
    el.querySelector('.x-list').addEventListener('click', e => { if(e.target.closest('[data-srv]')){ e.preventDefault(); LC.srv && LC.srv.open && LC.srv.open(); return } const d = e.target.closest('[data-del]'); if(d){ this.accts = this.accts.filter(a => a !== d.dataset.del); this.render() }
      if(e.target.id === 'xAdd'){ const v = (el.querySelector('#xIn').value || '').trim().replace(/^@/, '').replace(/^https?:\/\/(x|twitter)\.com\//, '').split(/[/?]/)[0];
        if(/^\w{1,15}$/.test(v) && !this.accts.includes(v)){ this.accts = [...this.accts, v]; this.render(); this.load() } }
      if(e.target.id === 'xReset'){ this.accts = [...X_DEF]; this.render(); this.load() } });
    this.tab = 'feed'; setInterval(() => { if(!el.hidden) this.load() }, 180000); setInterval(() => { if(!el.hidden && this.tab === 'feed') this.render() }, 30000) },
  onShow(on){ if(on){ if(!this.at || Date.now() - this.at > 90000) this.load(); this.render() } },
  /* 예전 길: RSS 변환 서비스 (X 계정이면 늦은 사본) */
  async one(a){ const d = await getJSON(RSS(`https://nitter.net/${a}/rss`)); if(d.status === 'ok' && d.items.length) return d.items.map(i => {
      const rt = /^RT by/i.test(i.title); return { a, rt, by: '', text: plain(i.description, true) || plain(i.title, true), link: String(i.link).replace(/^https?:\/\/[^/]+/, 'https://x.com').replace(/#m$/, ''), t:pTime(i.pubDate) } }); throw 0 },
  async load(){ if(this.busy) return; this.busy = true; this.render(); let d = null; this.srvErr = '';
    if(LC.srv && LC.srv.on){ try{ d = await LC.srv.api('/x?u=' + encodeURIComponent(this.accts.join(',')), { ms: 40000 }); if(!d || !Array.isArray(d.items)) throw new Error('응답이 이상해요') }catch(e){ d = null; this.srvErr = String((e && e.message) || e) } }
    if(d){ this.items = d.items.filter(x => x && +x.t > 0).map(x => ({ a: String(x.a || ''), rt: !!x.rt, by: String(x.by || ''), text: String(x.text || ''), link: String(x.link || ''), t: +x.t })).sort((a, b) => b.t - a.t).slice(0, 150);
      this.ok = (d.ok || []).length; this.fail = d.fail || []; this.mode = 'srv' }
    else { const r = await Promise.allSettled(this.accts.map(a => this.one(a))); const all = []; let ok = 0;
      r.forEach(x => { if(x.status === 'fulfilled'){ ok++; all.push(...x.value) } });
      this.items = all.sort((a, b) => b.t - a.t).slice(0, 150); this.ok = ok; this.fail = []; this.mode = 'old' }
    this.at = Date.now(); this.busy = false; this.render() },
  /* 늦은 사본일 때 위에 띄우는 안내 */
  warn(){ if(this.mode !== 'old') return ''; const newest = this.items.length ? this.items[0].t : 0, S = LC.srv || {};
    const why = !S.on ? '내 서버(도우미)를 연결하면' : /not found/i.test(this.srvErr) ? `내 서버 코드를 새 버전(v${S.need || '1.8'})으로 바꾸면` : `내 서버에서도 못 받았어요(${esc(this.srvErr.slice(0, 60))}). 잠시 뒤 다시 열거나 서버 설정을 확인하면`;
    return `<div class="x-warn"><b>지금 보이는 글은 늦은 사본이에요.</b> X 글을 주던 공개 미러가 막혀서, 남은 길은 오래된 사본만 돌려줘요${newest ? ` (가장 최근 글 ${ago(newest)})` : ''}. ${why} 최신 글을 받아요. <button class="btn sm" data-srv>서버 설정</button></div>` },
  render(){ if(this.el.hidden) return; const L = this.el.querySelector('.x-list'), sub = this.el.querySelector('.fd-sub');
    if(this.tab === 'set'){ sub.textContent = '글을 모을 X 계정 (아이디만, @ 없이) · 글은 내 서버(v1.7)가 공개 니터 인스턴스에서 받아요';
      L.innerHTML = `<div class="x-add"><input class="inp" id="xIn" placeholder="예: lookonchain"><button class="btn sm" id="xAdd">추가</button></div>`
        + this.accts.map(a => `<div class="arow"><b>@${esc(a)}</b><span></span><button class="hb" data-del="${esc(a)}" title="빼기">✕</button></div>`).join('') + '<div style="padding:10px"><button class="btn sm" id="xReset">기본 계정으로</button></div>'; return }
    const fl = this.mode === 'srv' && this.fail && this.fail.length ? ` · 못 받은 계정 ${this.fail.length}개` : '';
    sub.textContent = this.busy && !this.items.length ? `계정 ${this.accts.length}곳 글을 모으는 중…` : `${this.ok || 0}/${this.accts.length}개 계정 · ${this.at ? ago(this.at) : ''} 갱신${fl}${this.mode === 'srv' ? ' · 내 서버 경유' : ''}`;
    if(fl) sub.title = this.fail.join('\n'); else sub.removeAttribute('title');
    L.innerHTML = this.warn() + (this.items.length ? this.items.map(x => `<a class="xrow"${link(x.link)}><div class="nmeta"><b>@${esc(x.a)}</b>${x.rt ? `<span class="tag">리포스트${x.by ? ' @' + esc(x.by) : ''}</span>` : ''}<span class="dim">${ago(x.t)}</span></div><div class="xtext">${esc(x.text.slice(0, 420))}</div></a>`).join('')
      : `<div class="empty">${this.busy ? LC.skel(7, 'tall') : this.mode === 'srv' ? '글을 못 받았어요. 니터 인스턴스가 잠시 막혔을 수 있어요. 서버 변수 NITTER로 다른 인스턴스를 넣을 수 있어요.' : '글을 못 받았어요.'}</div>`) }
};

LC.panels.push(IND, ARB, NEWS, XF);
})();
