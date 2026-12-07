/* 오른쪽 창: 종목 목록(즐겨찾기·전체) */
(() => {
const { esc, store } = LC;
const cap = v => { const f = (x, u) => (x >= 100 ? Math.round(x) : x >= 10 ? x.toFixed(1) : x.toFixed(2)) + u; return v >= 1e12 ? f(v/1e12, 'T') : v >= 1e9 ? f(v/1e9, 'B') : v >= 1e6 ? f(v/1e6, 'M') : v >= 1e3 ? f(v/1e3, 'K') : String(Math.round(v)) };
const P = {
  id:'list', label:'목록', tab:'fav', market:null, ws:null, sortKey:'q', sortDir:-1, col4:store.get('lsCol4', 'cap'), lastFl:{}, CH:60, nShow:60,
  mount(el, app){
    this.el = el; this.app = app; this.top = store.get('lsTop', 'fav'); this.cat = store.get('lsCat', 'coin'); this.sub = store.get('lsSub', {});
    Object.assign(this, { favKey:'', favDir:-1 }, store.get('lsFavSort', {}));
    if(store.get('lsSort2', null) == null){ this.sortKey = 'q'; this.sortDir = -1 } else Object.assign(this, store.get('lsSort2'));
    el.innerHTML = `<div class="ls-top"><div class="ls-tabs"><button data-top="fav">내 목록</button><button data-top="all">전체 종목</button></div><span class="ls-n num"></span></div>
      <div class="ls-cats"></div><div class="ls-subs"></div>
      <div class="search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/></svg><input id="q" placeholder="종목 찾기" autocomplete="off" aria-label="종목 찾기"></div>
      <div class="lhead"></div>
      <div class="list"></div><div class="lgrip" title="끌어서 높이 조절"></div><div class="detail"></div>`;
    const det = el.querySelector('.detail'), grip = el.querySelector('.lgrip'); det.style.height = store.get('detailH', 300) + 'px';
    grip.onmousedown = e => { e.preventDefault(); const y0 = e.clientY, h0 = det.offsetHeight; let h = h0;
      const mv = ev => { h = Math.max(120, Math.min(el.offsetHeight - 160, h0 + y0 - ev.clientY)); det.style.height = h + 'px' };
      const up = () => { store.set('detailH', h); document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up) };
      document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up) };
    setInterval(() => { if(!this.el.hidden) this.detail() }, 1000);
    setInterval(() => { if(!document.hidden) this.loadOI() }, 30000);
    this.list = el.querySelector('.list');
    el.querySelector('.ls-tabs').onclick = e => { const b = e.target.closest('[data-top]'); if(!b) return; this.top = b.dataset.top; store.set('lsTop', this.top); this.render() };
    el.querySelector('.ls-cats').onclick = e => { const b = e.target.closest('[data-cat]'); if(!b) return; this.cat = b.dataset.cat; store.set('lsCat', this.cat); this.fixMarket(); this.render() };
    el.querySelector('.ls-subs').onclick = e => { const b = e.target.closest('[data-sub]'); if(!b) return; this.sub[this.cat] = b.dataset.sub; store.set('lsSub', this.sub); this.fixMarket(); this.render() };
    el.querySelector('#q').oninput = () => this.render();
    el.querySelector('.lhead').onclick = e => { if(e.target.closest('[data-col4]')){ this.col4 = this.col4 === 'spark' ? 'cap' : 'spark'; store.set('lsCol4', this.col4); this.render(); return }
      const d = e.target.closest('[data-s]'); if(!d) return;
      const k = d.dataset.s, d0 = k === 's' ? 1 : -1;
      if(this.top === 'fav' && !(this.el.querySelector('#q').value || '').trim()){
        if(this.favKey !== k){ this.favKey = k; this.favDir = d0 } else if(this.favDir === d0) this.favDir = -d0; else this.favKey = '';
        store.set('lsFavSort', { favKey:this.favKey, favDir:this.favDir }); this.render(); return }
      if(this.sortKey === k) this.sortDir *= -1; else { this.sortKey = k; this.sortDir = d0 } store.set('lsSort2', { sortKey:this.sortKey, sortDir:this.sortDir }); this.render() };
    this.list.onclick = e => {
      if(e.target.closest('.ls-more')){ this.showThin = !this.showThin; this.render(); return }
      const st = e.target.closest('[data-star]');
      if(st){ const r = st.closest('.wrow'), m = r.dataset.m, sy = r.dataset.s, f = this.favs(m); store.set('favs_'+m, f.includes(sy) ? f.filter(x => x !== sy) : [...f, sy]);
        if(f.includes(sy)) ['futures','spot'].forEach(k => { const o = store.get('lsFavOrd_' + k, null); if(o && o.includes(m + '|' + sy)) store.set('lsFavOrd_' + k, o.filter(x => x !== m + '|' + sy)) }); this.render(); return }
      const r = e.target.closest('.wrow'); if(r) app.openSymbol(r.dataset.s, r.dataset.m);
    };
    this.dragInit();
    this.list.onscroll = () => { this.scrolled = Date.now(); const L = this.list, all = this.rowsAll || [];
      if(this.nShow < all.length && L.scrollTop + L.clientHeight > L.scrollHeight - 400){ const from = this.nShow; this.nShow = Math.min(all.length, from + this.CH);
        const html = all.slice(from, this.nShow).map(([x, m]) => this.row(x, m)).join(''), mb = L.querySelector('.ls-more');
        mb ? mb.insertAdjacentHTML('beforebegin', html) : L.insertAdjacentHTML('beforeend', html); if(this.col4 === 'spark') this.sparkWatch() } };
    LC.bus.on('assets', () => this.render()); LC.bus.on('info', () => this.render());
    LC.bus.on('netCool', ({ until }) => { if(!this.el.hidden) this.render(); clearTimeout(this._coolT); this._coolT = setTimeout(() => { if(!this.el.hidden) this.render() }, Math.max(1000, until - Date.now() + 1500)) });
    LC.bus.on('hlTick', () => { if(!this.el.hidden && (this.top === 'fav' || this.cat !== 'coin') && (!this.scrolled || Date.now() - this.scrolled > 1500)) this.render() });
  },
  CATS: [['coin','코인',[['futures','선물'],['spot','현물']]], ['stock','주식',[['us','미국'],['kr','한국'],['hk','아시아'],['idx','지수·ETF']]], ['cmd','원자재·외환',[['cmd','원자재'],['fx','외환']]]],
  THIN: 3e5,   /* 하루 거래대금이 이보다 적으면 접어 둬요 */
  subOf(c){ const C = this.CATS.find(x => x[0] === c); return this.sub[c] || C[2][0][0] },
  /* 주식·원자재는 바이낸스 선물에만 있어요 */
  fixMarket(){ if(this.top !== 'fav' && this.cat !== 'coin') LC.hlm.start(); if(this.top !== 'all') return; const want = this.cat === 'coin' ? this.subOf('coin') : 'futures'; if(want !== this.market) this.onMarket(want) },
  favs(m){ m = m || this.market; return store.get('favs_' + m, m === 'hl' ? [] : ['BTCUSDT','ETHUSDT','SOLUSDT','XRPUSDT','DOGEUSDT','BNBUSDT']) },
  onSymbol(v){ if(v.market !== this.market && v.market !== 'hl') this.onMarket(v.market); else this.markSel(); if(v.market === 'hl') LC.hlm.start(); this.oi = null; this.loadOI(); this.detail() },
  async loadOI(){ const v = this.app.v; if(!v || v.market !== 'futures' || this.el.hidden) return;
    try{ const d = await LC.getJSON(`${LC.EP.futures.rest}/openInterest?symbol=${v.sym}`); if(v.sym === d.symbol) this.oi = { sym:v.sym, q:+d.openInterest } }catch(e){} },
  /* 아래쪽 종목 상세 */
  detail(){
    const v = this.app.v, el = this.el.querySelector('.detail'); if(!v || !el) return;
    const t = (this.app.tickers[v.market] || {})[v.sym] || {}, last = v.last ? v.last.close : t.c, pr = v.prec, P = t.P || 0, cls = P >= 0 ? 'up' : 'down';
    const chg = last && t.P != null ? last - last/(1 + P/100) : null, f = this.app.fund && this.app.fund.sym === v.sym ? this.app.fund : null;
    const hl = LC.hl && LC.hl.ready ? LC.hl.positions(v.sym.replace(/USDT$/, '').replace(/^1000/, 'k')) : [], lv = hl.filter(p => p.szi > 0).reduce((s, p) => s + p.val, 0), sv = hl.filter(p => p.szi < 0).reduce((s, p) => s + p.val, 0);
    const kv = (k, val) => `<div class="dk"><span>${k}</span><b class="num">${val}</b></div>`;
    el.innerHTML = `<div class="d-h">${LC.assets.icon(v.sym, v.market, 26)}<b>${esc(LC.assets.base(v.sym))}</b><span class="dim">${esc(LC.assets.info(v.sym, v.market)[0])}</span><span class="dim" style="margin-left:auto;font-size:11px">${v.market === 'hl' ? '무기한 · 하이퍼리퀴드 ' + esc((v.sym.split(':')[0] || '').toUpperCase()) : v.market === 'futures' ? 'USDT 무기한 · 바이낸스' : 'USDT 현물 · 바이낸스'}</span></div>
      <div class="d-p"><span class="num big ${cls}">${last ? LC.fmtN(last, pr) : '-'}</span><span class="dim">USDT</span><span class="num ${cls}">${chg != null ? (chg >= 0 ? '+' : '') + LC.fmtN(chg, pr) : ''}</span><span class="num ${cls}">${t.P != null ? LC.fmtChg(P) : ''}</span></div>
      <div class="d-live"><i class="dotl"></i>${v.kws ? '실시간' : '연결 중'}</div>
      <div class="d-grid">${kv('24h 고가', t.h ? LC.fmtN(t.h, pr) : '-')}${kv('24h 저가', t.l ? LC.fmtN(t.l, pr) : '-')}${kv('24h 거래대금', t.q ? LC.fmtBig(t.q) : '-')}
        ${v.market === 'futures' ? kv('펀딩비', f ? `<span class="${f.rate >= 0 ? 'up' : 'down'}">${(f.rate*100).toFixed(4)}%</span>` : '-') + kv('다음 펀딩', f ? LC.fmtDur(Math.max(0, f.next - Date.now())) : '-')
          + kv('미결제약정', this.oi && this.oi.sym === v.sym && last ? '$' + LC.fmtBig(this.oi.q * last) : '-') + kv('마크 가격', f ? LC.fmtN(f.mark, pr) : '-') : ''}
        ${hl.length ? kv('HL 고래 롱', '<span class="up">$' + LC.fmtBig(lv) + '</span>') + kv('HL 고래 숏', '<span class="down">$' + LC.fmtBig(sv) + '</span>') : ''}</div>`;
  },
  async onMarket(m){
    if(this.market === m || m === 'hl') return; this.market = m; this.ws && this.ws.close();
    const T = this.app.tickers[m] = {};
    /* 실시간 연결(1초마다 바뀐 종목)을 먼저 열어서 값을 고쳐요. 처음 목록을 못 받았어도(거래소가 잠깐 막는 등) 여기서 종목을 채워서 "-"로 남지 않게 해요 */
    this.ws = LC.openWS(`${LC.EP[m].ws}/!miniTicker@arr`, arr => {
      if(!Array.isArray(arr) || this.market !== m) return; const ch = [], inf = m === 'futures' ? this.app.info.futures : null; let add = 0;
      arr.forEach(r => { let t = T[r.s]; const nc = +r.c, o = +r.o;
        if(!t){ if(!/USDT$/.test(r.s) || !(+r.q > 0) || (inf && !inf[r.s])) return; T[r.s] = { c:nc, P: o ? (nc-o)/o*100 : 0, q:+r.q, h:+r.h, l:+r.l }; add++; return }
        const dir = nc > t.c ? 1 : nc < t.c ? -1 : 0;
        Object.assign(t, { c:nc, P: o ? (nc-o)/o*100 : 0, q:+r.q, h:+r.h, l:+r.l }); if(dir) ch.push([r.s, dir]) });
      LC.bus && LC.bus.emit('tickers', {market:m, arr});
      if(add && !this._addT) this._addT = setTimeout(() => { this._addT = 0; if(this.market === m){ this.render(); this.app.updateHeader() } }, 800);
      this.patch(ch);
    });
    try{ const rows = await LC.getJSON(`${LC.EP[m].rest}/ticker/24hr`);
      rows.forEach(r => { if(r.symbol.endsWith('USDT') && +r.quoteVolume > 0) T[r.symbol] = { c:+r.lastPrice, P:+r.priceChangePercent, q:+r.quoteVolume, h:+r.highPrice, l:+r.lowPrice } }) }catch(e){}
    const fut = async () => { if(m !== 'futures') return; for(let i = 0; i < 20 && !this.app.info.futures && Object.keys(T).length && !LC.netCool(); i++) await new Promise(r => setTimeout(r, 300));
      const inf = this.app.info.futures; if(inf) Object.keys(T).forEach(k => { if(!inf[k]) delete T[k] }) };
    await fut(); this.render(); this.app.updateHeader();
  },
  /* 내 목록 줄: 기본은 담은 순서. 머리줄을 누르면 그 기준으로 정렬하고, 같은 칸을 세 번째 누르면 다시 내 순서로 (휴대폰 아래 줄 종목 넘기기도 이 순서를 써요) */
  favRows(mk){ mk = mk || this.market || 'futures';
    const L = this.favs(mk).map(s => [s, mk]).concat(mk === 'futures' ? this.favs('hl').map(s => [s, 'hl']) : []); if(this.favKey) return this.sortL(L, this.favKey, this.favDir);
    /* 꾹 눌러 옮긴 순서 (하이퍼리퀴드 종목과 섞인 순서까지). 새로 담은 종목은 맨 뒤에 붙어요 */
    const ord = store.get('lsFavOrd_' + mk, null); if(!ord || !ord.length) return L; const ix = new Map(ord.map((k, i) => [k, i]));
    return L.map((x, i) => [x, ix.has(x[1] + '|' + x[0]) ? ix.get(x[1] + '|' + x[0]) : 1e6 + i]).sort((a, b) => a[1] - b[1]).map(a => a[0]) },
  /* 보여 줄 줄: [종목, 시장] */
  syms(){
    const A = LC.assets, TK = this.app.tickers, q = (this.el.querySelector('#q').value || '').trim().toUpperCase(), mk = this.market;
    const T = TK[mk] || {}, H = TK.hl || {};
    let L; this.thinN = 0;
    /* 내 목록: 기본은 담은 순서. 머리줄을 누르면 그 기준으로 정렬하고, 같은 칸을 세 번째 누르면 다시 내 순서로 */
    if(this.top === 'fav' && !q) return this.favRows(mk);
    if(this.cat === 'coin' && !q) L = Object.keys(T).filter(k => A.group(k, mk) === 'coin').map(k => [k, mk]);
    else {
      /* 주식·원자재: 바이낸스 선물과 하이퍼리퀴드를 합치고, 같은 종목은 거래가 더 많은 곳 하나만 */
      const want = this.subOf(this.cat), best = {};
      const add = (k, m, t) => { if(!t || !t.c) return; const g = A.group(k, m); if(!q && g !== want) return; if(q && g === 'coin' && m === 'hl') return;
        const id = g + ':' + A.key(k); if(!best[id] || (t.q || 0) > best[id][2]) best[id] = [k, m, t.q || 0] };
      if(q){ Object.keys(T).forEach(k => { const nm = (A.info(k, mk)[0] || '').toUpperCase(); if(k.includes(q) || nm.includes(q)) add(k, mk, T[k]) }) }
      else Object.keys(TK.futures || {}).forEach(k => add(k, 'futures', TK.futures[k]));
      Object.keys(H).forEach(k => { if(q){ const nm = (A.info(k, 'hl')[0] || '').toUpperCase(); if(!k.toUpperCase().includes(q) && !nm.includes(q)) return } add(k, 'hl', H[k]) });
      L = Object.values(best).map(x => [x[0], x[1]]);
      if(!q && !this.showThin){ const n = L.length; L = L.filter(([k, m]) => ((TK[m][k] || {}).q || 0) >= this.THIN); this.thinN = n - L.length }
      if(this.sortKey === 'm' && this.cat !== 'coin'){ this.sortKey = 'q' }
    }
    return this.sortL(L, this.sortKey, this.sortDir).slice(0, 400);
  },
  sortL(L, k, d){
    const A = LC.assets, TK = this.app.tickers, mc = x => A.info(x[0], x[1])[1] || ((TK[x[1]] || {})[x[0]] || {}).q || 0, tv = x => ((TK[x[1]] || {})[x[0]] || {});
    return L.slice().sort((a, b) => k === 's' ? d*(A.base(a[0]).localeCompare(A.base(b[0]))) : k === 'm' ? d*(mc(a) - mc(b)) : d*((tv(a)[k] || 0) - (tv(b)[k] || 0)));
  },
  row(s, m){
    const t = (this.app.tickers[m] || {})[s] || {}, fav = this.favs(m).includes(s), cls = (t.P||0) >= 0 ? 'up' : 'down', A = LC.assets, [nm, mc] = A.info(s, m);
    const ex = m === 'hl' ? LC.hlm.label(s) : m === 'futures' ? 'BINANCE' : 'BINANCE 현물', g = A.group(s, m), main = g === 'kr' || g === 'cmd' || g === 'fx' ? nm : A.base(s), sub2 = g === 'kr' || g === 'cmd' || g === 'fx' ? A.base(s) : nm;
    return `<div class="wrow ${this.app.v && s === this.app.v.sym ? 'sel' : ''}" data-s="${esc(s)}" data-m="${m}"><button class="star ${fav?'on':''}" data-star="1" aria-label="즐겨찾기">${fav ? '★' : '☆'}</button>
      ${A.icon(s, m, 24)}<div class="nm"><b>${esc(main)}${m === 'hl' ? '<i class="xb hl">HL</i>' : m === 'spot' ? '<i class="xb">현물</i>' : ''}</b><small title="${esc(ex)}">${esc(sub2 && sub2 !== main ? sub2 : m === 'hl' ? ex : m === 'spot' ? 'USDT 현물' : 'USDT 무기한')}</small></div>
      <div class="px num">${t.c != null ? LC.fmtPx(t.c) : '-'}</div><div class="pc num ${cls}">${t.P != null ? LC.fmtChg(t.P) : '-'}</div>${this.col4 === 'spark' ? `<div class="mc sp" data-sp="${esc(s)}|${m}">${this.sparkSvg(s, m)}</div>` : `<div class="mc num">${mc ? cap(mc) : t.q ? cap(t.q) : '-'}</div>`}</div>`;
  },
  /* 24시간 흐름: 1시간봉 24개를 화면에 보이는 줄만 받아 와서 작은 선으로 그려요 (10분 보관) */
  sparkSvg(s, m){ const c = (this.spc || {})[s + '|' + m]; if(!c || !c.p.length) return '';
    const p = c.p, lo = Math.min(...p), hi = Math.max(...p), W = 46, H = 18, k = hi > lo ? H / (hi - lo) : 0;
    const pts = p.map((v, i) => `${(i * W / (p.length - 1)).toFixed(1)},${(H - (v - lo) * k + 1).toFixed(1)}`).join(' ');
    return `<svg viewBox="0 0 ${W} ${H+2}" width="${W}" height="${H+2}"><polyline points="${pts}" fill="none" stroke="var(--${p[p.length-1] >= p[0] ? 'up' : 'down'})" stroke-width="1.3" stroke-linejoin="round"/></svg>`;
  },
  sparkWatch(){
    this.spc = this.spc || {}; this.spq = this.spq || [];
    if(!this.spo) this.spo = new IntersectionObserver(es => es.forEach(e => { if(!e.isIntersecting) return; this.spo.unobserve(e.target); const k = e.target.dataset.sp;
      const c = this.spc[k]; if(c && Date.now() - c.t < 6e5) return; if(!this.spq.includes(k)) this.spq.push(k); this.sparkRun() }), { root:this.list });
    this.spo.disconnect(); this.list.querySelectorAll('.sp[data-sp]').forEach(el => this.spo.observe(el));
  },
  async sparkRun(){
    this.spn = this.spn || 0; if(this.spn >= 4) return;
    const k = this.spq.shift(); if(!k) return; this.spn++;
    try{ const [s, m] = k.split('|'); let p;
      if(m === 'hl') p = (await LC.hlm.klines(s, '1h')).slice(-24).map(b => b.close);
      else p = (await LC.getJSON(`${LC.EP[m].rest}/klines?symbol=${s}&interval=1h&limit=24`)).map(r => +r[4]).slice(-24);
      this.spc[k] = { t:Date.now(), p };
      this.list.querySelectorAll('.sp[data-sp]').forEach(el => { if(el.dataset.sp === k) el.innerHTML = this.sparkSvg(s, m) });
    }catch(e){ this.spc[k] = { t:Date.now() - 5e5, p:[] } }
    this.spn--; this.sparkRun();
  },
  render(){ if(!this.market) return; if(this.dragging){ this._rLater = true; return }
    const el = this.el, all = this.top === 'all';
    el.querySelectorAll('.ls-tabs [data-top]').forEach(b => b.classList.toggle('on', b.dataset.top === this.top));
    el.querySelector('.ls-cats').hidden = el.querySelector('.ls-subs').hidden = !all;
    if(all){ el.querySelector('.ls-cats').innerHTML = this.CATS.map(c => `<button data-cat="${c[0]}" class="${this.cat === c[0] ? 'on' : ''}">${c[1]}</button>`).join('');
      const C = this.CATS.find(x => x[0] === this.cat), cur = this.subOf(this.cat);
      el.querySelector('.ls-subs').innerHTML = C[2].map(([k, n]) => `<button data-sub="${k}" class="${cur === k ? 'on' : ''}">${n}</button>`).join('') }
    const s = this.syms(), favMode = this.top === 'fav' && !(el.querySelector('#q').value || '').trim(), sk = favMode ? this.favKey : this.sortKey, sd = favMode ? this.favDir : this.sortDir, ar = k => sk === k ? (sd > 0 ? ' ▲' : ' ▼') : '';
    const isCap = !all || this.cat === 'coin', mk = isCap && this.sortKey !== 'q' ? 'm' : 'q';
    el.querySelector('.lhead').innerHTML = `<div data-s="s" style="grid-column:1/3" title="${favMode ? '머리줄을 눌러 정렬 · 같은 칸을 세 번 누르면 내 순서로 · 종목을 꾹 눌러 끌면 순서를 바꿔요' : '이름순'}">종목${ar('s')}${favMode && !sk ? `<small class="dim"> · ${(store.get('lsFavOrd_' + this.market, null) || []).length ? '내 순서' : '담은 순서'}</small>` : ''}</div><div data-s="c">현재가${ar('c')}</div><div data-s="P">일봉${ar('P')}</div>${this.col4 === 'spark' ? `<div class="col4" data-col4="1" title="눌러서 ${isCap ? '시총' : '거래대금'} 보기로 바꾸기">24시간 ▾</div>` : `<div class="col4"><span data-s="${isCap ? 'm' : 'q'}" title="${isCap ? '시가총액 (없으면 하루 거래대금)' : '하루 거래대금'}">${isCap ? '시총' : '거래대금'}${ar(isCap ? 'm' : 'q')}</span><span class="c4b" data-col4="1" title="24시간 흐름 보기로 바꾸기">▾</span></div>`}`;
    el.querySelector('.ls-n').textContent = s.length + '개';
    /* 주식·원자재 칸이 저장돼 있어 바로 열려도 하이퍼리퀴드 시세를 받기 시작해요 (안 하면 '불러오는 중'에서 멈춰요) */
    if(all && this.cat !== 'coin') LC.hlm.start();
    const loading = all && this.cat !== 'coin' && !LC.hlm.ready ? '<div class="ls-note">하이퍼리퀴드 종목도 불러오는 중…</div>' : '';
    const cu = LC.netCool && LC.netCool(this.market === 'spot' ? 'api.binance.com' : 'fapi.binance.com'), cool = cu ? `<div class="ls-note">바이낸스가 요청이 많다고 ${LC.pad(new Date(cu).getHours())}:${LC.pad(new Date(cu).getMinutes())}까지 잠깐 막았어요. 가격·등락은 실시간 연결로 계속 채워요.</div>` : '';
    const more = this.thinN || this.showThin ? `<button class="ls-more">${this.showThin ? '거래 적은 종목 접기' : `하루 거래대금 $300K 안 되는 ${this.thinN}개 더 보기`}</button>` : '';
    const key = [this.top, this.cat, this.subOf ? this.subOf(this.cat) : '', this.market, (el.querySelector('#q') || {}).value, this.showThin].join('|');
    if(key !== this.lkey){ this.lkey = key; this.nShow = this.CH; this.list.scrollTop = 0 }
    this.rowsAll = s;
    this.list.innerHTML = cool + loading + (s.length ? s.slice(0, this.nShow).map(([x, m]) => this.row(x, m)).join('') : `<div class="empty">${this.top === 'fav' ? '전체 종목에서 ☆을 눌러 내 목록에 담아 보세요' : '종목이 없어요'}</div>`) + more;
    if(this.col4 === 'spark') this.sparkWatch() },
  /* 내 목록 순서 바꾸기: 종목 줄을 꾹 누르면(마우스 0.35초, 손가락 0.45초) 줄이 들려요. 그대로 끌어서 놓으면 그 자리로 옮기고 저장해요.
     누르자마자 움직이면 예전처럼 목록이 밀리고, 짧게 누르면 예전처럼 그 종목 차트가 열려요 */
  dragInit(){
    const L = this.list; let st = null;
    const can = () => this.top === 'fav' && !(this.el.querySelector('#q').value || '').trim();
    const stop = () => { if(!st) return; clearTimeout(st.t); clearInterval(st.auto); if(st.on){ st.row.classList.remove('lift'); L.classList.remove('dragging'); try{ L.releasePointerCapture(st.id) }catch(_){} } st = null; this.dragging = false };
    L.addEventListener('pointerdown', e => {
      if(st || e.button > 0 || !can() || e.target.closest('[data-star]')) return; const row = e.target.closest('.wrow'); if(!row) return;
      st = { row, id: e.pointerId, x: e.clientX, y: e.clientY, lastY: e.clientY, touch: e.pointerType !== 'mouse', on: false, from: [...L.querySelectorAll('.wrow')].indexOf(row) };
      st.t = setTimeout(() => { if(!st) return; st.on = true; this.dragging = true; row.classList.add('lift'); L.classList.add('dragging'); try{ L.setPointerCapture(st.id) }catch(_){}
        if(st.touch && navigator.vibrate) try{ navigator.vibrate(12) }catch(_){} }, st.touch ? 450 : 350) });
    L.addEventListener('pointermove', e => { if(!st || e.pointerId !== st.id) return;
      if(!st.on){ if(Math.abs(e.clientX - st.x) > 8 || Math.abs(e.clientY - st.y) > 8) stop(); return }
      e.preventDefault(); st.lastY = e.clientY;
      /* 목록 위·아래 끝에 가까이 가면 저절로 넘겨요 */
      const R = L.getBoundingClientRect(), E = 40; st.vel = e.clientY < R.top + E ? -Math.ceil((R.top + E - e.clientY) / 3) : e.clientY > R.bottom - E ? Math.ceil((e.clientY - R.bottom + E) / 3) : 0;
      if(st.vel && !st.auto){ const s0 = st; st.auto = setInterval(() => { if(st !== s0 || !st.vel){ clearInterval(s0.auto); s0.auto = 0; return } L.scrollTop += st.vel; this.dragPlace(st) }, 16) }
      this.dragPlace(st) });
    const end = (e, cancel) => { if(!st || (e && e.pointerId !== st.id)) return; const s0 = st, was = st.on; stop();
      if(!was) return; this._noClick = Date.now();
      const moved = [...L.querySelectorAll('.wrow')].indexOf(s0.row) !== s0.from;
      if(!cancel && moved) this.dragSave(); this._rLater = false; this.render() };
    L.addEventListener('pointerup', e => end(e, false)); L.addEventListener('pointercancel', e => end(e, true));
    L.addEventListener('lostpointercapture', e => { if(st && st.on && e.pointerId === st.id) end(e, false) });
    /* 손가락으로 끄는 동안에는 목록이 같이 밀리지 않게, 꾹 누를 때 뜨는 메뉴도 막아요 */
    L.addEventListener('touchmove', e => { if(st && st.on && e.cancelable) e.preventDefault() }, { passive: false });
    L.addEventListener('contextmenu', e => { if(st || (this._noClick && Date.now() - this._noClick < 600)) e.preventDefault() });
    /* 놓은 직후의 클릭은 차트를 열지 않아요 */
    L.addEventListener('click', e => { if(this._noClick && Date.now() - this._noClick < 350){ e.stopPropagation(); e.preventDefault(); this._noClick = 0 } }, true);
  },
  dragPlace(st){ const row = st.row, others = [...this.list.querySelectorAll('.wrow')].filter(r => r !== row); let k = 0;
    for(const r of others){ const b = r.getBoundingClientRect(); if(st.lastY > b.top + b.height / 2) k++; else break }
    const ref = others[k];
    if(ref){ if(row.nextElementSibling !== ref) ref.before(row) } else { const last = others[others.length - 1]; if(last && last.nextElementSibling !== row) last.after(row) } },
  /* 보이는 순서 그대로 저장해요. 머리줄로 정렬해 둔 상태였다면 그 정렬을 풀고 지금 순서가 내 순서가 돼요 */
  dragSave(){ const mk = this.market, shown = [...this.list.querySelectorAll('.wrow')].map(r => [r.dataset.s, r.dataset.m]), seen = new Set(shown.map(([s, m]) => m + '|' + s));
    const order = shown.concat((this.rowsAll || []).filter(([s, m]) => !seen.has(m + '|' + s)));
    [mk].concat(mk === 'futures' ? ['hl'] : []).forEach(m => { const cur = this.favs(m), mine = order.filter(x => x[1] === m).map(x => x[0]); store.set('favs_' + m, mine.concat(cur.filter(x => !mine.includes(x)))) });
    store.set('lsFavOrd_' + mk, order.map(([s, m]) => m + '|' + s));
    if(this.favKey){ this.favKey = ''; store.set('lsFavSort', { favKey:'', favDir:this.favDir }); LC.toast('옮긴 순서로 저장했어요. 머리줄 정렬은 풀었어요', 'ok') } },
  markSel(){ this.list.querySelectorAll('.wrow').forEach(r => r.classList.toggle('sel', !!this.app.v && r.dataset.s === this.app.v.sym)) },
  patch(ch){
    if(this.el.hidden) return;
    const map = {}; this.list.querySelectorAll('.wrow').forEach(r => { if(r.dataset.m === this.market) map[r.dataset.s] = r });
    const T = this.app.tickers[this.market];
    ch.forEach(([s, dir]) => { const r = map[s]; if(!r) return; const t = T[s], cls = t.P >= 0 ? 'up' : 'down';
      const px = r.querySelector('.px'), pc = r.querySelector('.pc');
      px.textContent = LC.fmtPx(t.c); pc.textContent = LC.fmtChg(t.P); pc.className = 'pc num ' + cls;
      const now = Date.now(), lf = this.lastFl[s] || 0; if(now - lf < 1000) return; this.lastFl[s] = now;
      px.classList.remove('fx-up','fx-dn'); void px.offsetWidth; px.classList.add(dir > 0 ? 'fx-up' : 'fx-dn') });
  },
  onShow(on){ if(on) this.render() }
};
LC.panels.push(P);

/* 아주 작은 이벤트 버스: 다른 창들이 시세 흐름을 함께 쓰도록 */
LC.bus = LC.bus || { h:{}, on(k, f){ (this.h[k] = this.h[k] || []).push(f) }, emit(k, d){ (this.h[k] || []).forEach(f => { try{ f(d) }catch(e){ console.error(e) } }) } };
})();
