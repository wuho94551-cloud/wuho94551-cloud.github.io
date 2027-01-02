/* 오른쪽 창: 종목 목록(즐겨찾기·전체) */
(() => {
const { esc, store } = LC;
const cap = v => { const f = (x, u) => (x >= 100 ? Math.round(x) : x >= 10 ? x.toFixed(1) : x.toFixed(2)) + u; return v >= 1e12 ? f(v/1e12, 'T') : v >= 1e9 ? f(v/1e9, 'B') : v >= 1e6 ? f(v/1e6, 'M') : v >= 1e3 ? f(v/1e3, 'K') : String(Math.round(v)) };
const P = LC.listP = {
  id:'list', label:'목록', tab:'fav', market:null, ws:null, sortKey:'q', sortDir:-1, col4:store.get('lsCol4', 'cap'), lastFl:{}, CH:60, nShow:60,
  mount(el, app){
    this.el = el; this.app = app; this.top = store.get('lsTop', 'fav'); this.cat = store.get('lsCat', 'coin'); this.sub = store.get('lsSub', {});
    Object.assign(this, { favKey:'', favDir:-1 }, store.get('lsFavSort', {}));
    if(store.get('lsSort2', null) == null){ this.sortKey = 'q'; this.sortDir = -1 } else Object.assign(this, store.get('lsSort2'));
    el.innerHTML = `<div class="ls-top"><div class="ls-tabs"><button data-top="fav">내 목록</button><button data-top="all">전체 종목</button></div><span class="ls-n num"></span><button class="ls-addsec" title="내 목록에 구역(그룹)을 만들어요. 종목을 꾹 눌러 끌어서 구역 사이로 옮기거나, 오른쪽 클릭으로 옮겨요">+ 구역</button></div>
      <div class="ls-cats"></div><div class="ls-subs"></div>
      <div class="search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/></svg><input id="q" placeholder="종목 찾기" autocomplete="off" aria-label="종목 찾기"></div>
      <div class="ls-rec" hidden></div>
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
    el.querySelector('.ls-rec').onclick = e => { if(e.target.closest('[data-clr]')){ store.set('srRecent', []); this.recent(); return } const b = e.target.closest('[data-s]'); if(b) app.openSymbol(b.dataset.s, b.dataset.m) };
    el.querySelector('#q').oninput = () => this.render();
    el.querySelector('.ls-addsec').onclick = () => this.secName('', nm => this.secAdd(nm));
    el.querySelector('.lhead').onclick = e => { if(e.target.closest('[data-col4]')){ this.col4 = this.col4 === 'spark' ? 'cap' : 'spark'; store.set('lsCol4', this.col4); this.render(); return }
      const d = e.target.closest('[data-s]'); if(!d) return;
      const k = d.dataset.s, d0 = k === 's' ? 1 : -1;
      if(this.top === 'fav' && !(this.el.querySelector('#q').value || '').trim()){
        if(this.favKey !== k){ this.favKey = k; this.favDir = d0 } else if(this.favDir === d0) this.favDir = -d0; else this.favKey = '';
        store.set('lsFavSort', { favKey:this.favKey, favDir:this.favDir }); this.render(); return }
      if(this.sortKey === k) this.sortDir *= -1; else { this.sortKey = k; this.sortDir = d0 } store.set('lsSort2', { sortKey:this.sortKey, sortDir:this.sortDir }); this.render() };
    this.list.onclick = e => {
      if(e.target.closest('.ls-more')){ this.showThin = !this.showThin; this.render(); return }
      const sh = e.target.closest('.wsec'); if(sh){ const id = sh.dataset.sec;
        if(e.target.closest('.wsec-m')){ const r = e.target.closest('.wsec-m').getBoundingClientRect(); return LC.ctxMenu(Math.max(8, r.right - 200), r.bottom + 4, this.secMenu(id)) }
        const C = store.get('lsSecCol', {}); if(C[id]) delete C[id]; else C[id] = 1; store.set('lsSecCol', C); this.render(); return }
      const st = e.target.closest('[data-star]');
      if(st){ const r = st.closest('.wrow'), m = r.dataset.m; app.favToggle(r.dataset.s, m); return }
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
  /* 최근 본 종목 단추 줄 (지금 보는 종목은 빼고). 글자를 치는 동안은 숨겨요 */
  recent(){ const el = this.el && this.el.querySelector('.ls-rec'), v = this.app.v; if(!el || !v) return; const A = LC.assets, L = (this.el.querySelector('#q').value || '').trim() ? [] : store.get('srRecent', []).filter(x => x && x.s && !(x.s === v.sym && x.m === v.market)).slice(0, 10);
    const h = L.length ? `<span>최근 본</span><div>${L.map(x => { const nm = ['kr', 'cmd', 'fx'].includes(A.group(x.s, x.m)) ? A.info(x.s, x.m)[0] : A.base(x.s); return `<button data-s="${esc(x.s)}" data-m="${esc(x.m)}" title="${esc(nm)} 차트 열기">${A.icon(x.s, x.m, 14)}${esc(nm)}${x.m === 'spot' ? '<small>현물</small>' : ''}</button>` }).join('')}</div><button data-clr title="최근 본 종목 지우기" aria-label="최근 본 종목 지우기">✕</button>` : '';
    if(h !== this._rec){ this._rec = h; el.innerHTML = h; el.hidden = !h } },
  onSymbol(v){ this.recent(); if(v.market !== this.market && v.market !== 'hl') this.onMarket(v.market); else this.markSel(); if(v.market === 'hl') LC.hlm.start(); this.oi = null; this.loadOI(); this.detail() },
  async loadOI(){ const v = this.app.v; if(!v || v.market !== 'futures' || this.el.hidden) return;
    try{ const d = await LC.getJSON(`${LC.EP.futures.rest}/openInterest?symbol=${v.sym}`); if(v.sym === d.symbol) this.oi = { sym:v.sym, q:+d.openInterest } }catch(e){} },
  /* 아래쪽 종목 상세 */
  detail(){
    const v = this.app.v, el = this.el.querySelector('.detail'); if(!v || !el) return;
    const t = (this.app.tickers[v.market] || {})[v.sym] || {}, last = v.last ? v.last.close : t.c, pr = v.prec, P = last ? LC.day.pct(v.market, v.sym, last, 1) : null, cls = LC.day.cls(P);
    const chg = P != null ? last - last/(1 + P/100) : null, f = this.app.fund && this.app.fund.sym === v.sym ? this.app.fund : null;
    const hl = LC.hl && LC.hl.ready ? LC.hl.positions(v.sym.replace(/USDT$/, '').replace(/^1000/, 'k')) : [], lv = hl.filter(p => p.szi > 0).reduce((s, p) => s + p.val, 0), sv = hl.filter(p => p.szi < 0).reduce((s, p) => s + p.val, 0);
    const kv = (k, val) => `<div class="dk"><span>${k}</span><b class="num">${val}</b></div>`;
    el.innerHTML = `<div class="d-h">${LC.assets.icon(v.sym, v.market, 26)}<b>${esc(LC.assets.base(v.sym))}</b><span class="dim">${esc(LC.assets.info(v.sym, v.market)[0])}</span><span class="dim" style="margin-left:auto;font-size:11px">${v.market === 'hl' ? '무기한 · 하이퍼리퀴드 ' + esc((v.sym.split(':')[0] || '').toUpperCase()) : v.market === 'futures' ? 'USDT 무기한 · 바이낸스' : 'USDT 현물 · 바이낸스'}</span></div>
      <div class="d-p"><span class="num big ${cls}">${last ? LC.fmtN(last, pr) : '-'}</span><span class="dim">USDT</span><span class="num ${cls}">${chg != null ? (chg >= 0 ? '+' : '') + LC.fmtN(chg, pr) : ''}</span><span class="num ${cls}" title="${LC.day.TIP}">${P != null ? LC.day.text(P) : ''}</span></div>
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
  /* ── 내 목록 구역(그룹): 순서 목록(lsFavOrd_시장) 안에 '#|구역id' 표시를 끼워 넣어요. 표시 아래 종목은 다음 표시까지 그 구역이에요 ── */
  secs(){ return store.get('lsSecs', {}) },
  hasSecs(mk){ const S = this.secs(); return (store.get('lsFavOrd_' + (mk || this.market), null) || []).some(k => k.startsWith('#|') && S[k.slice(2)] != null) },
  /* [{sec:id} | [종목, 시장]] 차례. 머리줄 정렬 중이면 구역 안에서만 정렬해요 */
  favItems(mk){ mk = mk || this.market || 'futures'; const S = this.secs(), ord = store.get('lsFavOrd_' + mk, null) || [];
    const L = this.favs(mk).map(s => [s, mk]).concat(mk === 'futures' ? this.favs('hl').map(s => [s, 'hl']) : []), byK = new Map(L.map(x => [x[1] + '|' + x[0], x])), used = new Set(), G = [{ sec:'', rows:[] }];
    ord.forEach(k => { if(k.startsWith('#|')){ const id = k.slice(2); if(S[id] != null && !G.some(g => g.sec === id)) G.push({ sec:id, rows:[] }); return } const x = byK.get(k); if(x && !used.has(k)){ used.add(k); G[G.length - 1].rows.push(x) } });
    L.forEach(x => { const k = x[1] + '|' + x[0]; if(!used.has(k)) G[G.length - 1].rows.push(x) });
    if(this.favKey) G.forEach(g => { g.rows = this.sortL(g.rows, this.favKey, this.favDir) });
    const out = []; G.forEach(g => { if(g.sec) out.push({ sec:g.sec }); g.rows.forEach(r => out.push(r)) }); return out },
  keysOf(items){ return items.map(it => it.sec != null ? '#|' + it.sec : it[1] + '|' + it[0]) },
  secName(cur, done){ LC.modal(cur ? '구역 이름 바꾸기' : '새 구역', `<input class="inp" id="secNm" maxlength="24" value="${esc(cur)}" placeholder="예: 메이저 · 밈 코인 · 보유 중" style="width:100%"><div class="row-end" style="margin-top:12px"><button class="btn pri" id="secOk">${cur ? '바꾸기' : '만들기'}</button></div>`, (mb, close) => {
      const q = mb.querySelector('#secNm'), ok = () => { const v = q.value.trim().slice(0, 24); if(!v) return q.focus(); close(); done(v) };
      mb.querySelector('#secOk').onclick = ok; q.onkeydown = e => { if(e.key === 'Enter') ok() }; setTimeout(() => q.focus(), 30) }) },
  secAdd(name){ const mk = this.market, S = this.secs(), id = 's' + Date.now().toString(36); S[id] = name; store.set('lsSecs', S);
    if(this.favKey){ this.favKey = ''; store.set('lsFavSort', { favKey:'', favDir:this.favDir }) }
    store.set('lsFavOrd_' + mk, this.keysOf(this.favItems(mk)).concat('#|' + id)); this.top = 'fav'; store.set('lsTop', 'fav'); this.render();
    LC.toast(`"${name}" 구역을 만들었어요. 종목을 꾹 눌러 끌어 넣거나, 오른쪽 클릭으로 옮겨요`, 'ok', 4000) },
  /* 구역을 통째로 위·아래로: [구역 머리 + 그 종목들] 덩어리를 옆 덩어리와 바꿔요. 맨 위 구역 없는 종목들은 그대로 */
  secMove(id, d){ const mk = this.market, K = this.keysOf(this.favItems(mk)), B = []; K.forEach(k => { if(k.startsWith('#|') || !B.length) B.push([]); B[B.length - 1].push(k) });
    const i = B.findIndex(b => b[0] === '#|' + id), j = i + d; if(i < 0 || j < 0 || j >= B.length || !B[j][0].startsWith('#|')) return;
    [B[i], B[j]] = [B[j], B[i]]; store.set('lsFavOrd_' + mk, B.flat()); this.render() },
  secDel(id){ const S = this.secs(), nm = S[id]; delete S[id]; store.set('lsSecs', S); ['futures', 'spot'].forEach(m => { const o = store.get('lsFavOrd_' + m, null); if(o) store.set('lsFavOrd_' + m, o.filter(k => k !== '#|' + id)) }); this.render(); LC.toast(`"${nm}" 구역을 없앴어요. 종목은 내 목록에 그대로 있어요`) },
  secMenu(id){ const S = this.secs(); return [['이름 바꾸기…', () => this.secName(S[id] || '', v => { const T = this.secs(); T[id] = v; store.set('lsSecs', T); this.render() })], ['구역째 위로', () => this.secMove(id, -1)], ['구역째 아래로', () => this.secMove(id, 1)], '-', ['구역 없애기 (종목은 남겨요)', () => this.secDel(id)], '-', ['+ 새 구역…', () => this.secName('', nm => this.secAdd(nm))]] },
  /* 한 종목을 어느 구역 끝으로 옮겨요 ('' = 맨 위 구역 없는 자리) */
  moveTo(s, m, id){ const mk = this.market, key = m + '|' + s, K = this.keysOf(this.favItems(mk)).filter(k => k !== key);
    let at = id ? K.indexOf('#|' + id) : -1; if(id && at < 0) return; at++; while(at < K.length && !K[at].startsWith('#|')) at++;
    if(!id){ at = K.findIndex(k => k.startsWith('#|')); if(at < 0) at = K.length }
    K.splice(at, 0, key); store.set('lsFavOrd_' + mk, K); if(this.favKey){ this.favKey = ''; store.set('lsFavSort', { favKey:'', favDir:this.favDir }) } this.render() },
  /* 오른쪽 클릭 메뉴에 붙일 줄 */
  secCtx(s, m){ if(!this.favs(m).includes(s) || (m === 'hl' ? false : m !== this.market)) return []; const S = this.secs(), mk = this.market, ids = (store.get('lsFavOrd_' + mk, null) || []).filter(k => k.startsWith('#|') && S[k.slice(2)] != null).map(k => k.slice(2));
    const cur = (() => { let c = ''; for(const it of this.favItems(mk)){ if(it.sec != null) c = it.sec; else if(it[0] === s && it[1] === m) return c } return null })();
    return ['-', ...ids.filter(id => id !== cur).map(id => ['구역으로 옮기기: ' + S[id], () => this.moveTo(s, m, id)]), ...(cur ? [['구역에서 빼기 (맨 위로)', () => this.moveTo(s, m, '')]] : []), ['+ 새 구역 만들어 넣기…', () => this.secName('', nm => { this.secAdd(nm); const id = Object.keys(this.secs()).pop(); this.moveTo(s, m, id) })]] },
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
    /* 일봉 등락 순: 시가를 아직 못 받은 종목은 어느 쪽으로 정렬해도 맨 뒤 */
    if(k === 'P'){ const V = new Map(L.map(x => [x, LC.day.pct(x[1], x[0])])); return L.slice().sort((a, b) => { const p = V.get(a), q = V.get(b); return p == null || q == null ? (p == null) - (q == null) : d*(p - q) }) }
    return L.slice().sort((a, b) => k === 's' ? d*(A.base(a[0]).localeCompare(A.base(b[0]))) : k === 'm' ? d*(mc(a) - mc(b)) : d*((tv(a)[k] || 0) - (tv(b)[k] || 0)));
  },
  row(s, m){
    const t = (this.app.tickers[m] || {})[s] || {}, fav = this.favs(m).includes(s), A = LC.assets, [nm, mc] = A.info(s, m);
    const ex = m === 'hl' ? LC.hlm.label(s) : m === 'futures' ? 'BINANCE' : 'BINANCE 현물', g = A.group(s, m), main = g === 'kr' || g === 'cmd' || g === 'fx' ? nm : A.base(s), sub2 = g === 'kr' || g === 'cmd' || g === 'fx' ? A.base(s) : nm;
    return `<div class="wrow ${this.app.v && s === this.app.v.sym ? 'sel' : ''}" data-s="${esc(s)}" data-m="${m}"><button class="star ${fav?'on':''}" data-star="1" aria-label="즐겨찾기">${fav ? '★' : '☆'}</button>
      ${A.icon(s, m, 24)}<div class="nm"><b>${esc(main)}${m === 'hl' ? '<i class="xb hl">HL</i>' : m === 'spot' ? '<i class="xb">현물</i>' : ''}</b><small title="${esc(ex)}">${esc(sub2 && sub2 !== main ? sub2 : m === 'hl' ? ex : m === 'spot' ? 'USDT 현물' : 'USDT 무기한')}</small></div>
      <div class="px num">${t.c != null ? LC.fmtPx(t.c) : '-'}</div>${LC.day.cell(m, s, 'div', 'pc')}${this.col4 === 'spark' ? `<div class="mc sp" data-sp="${esc(s)}|${m}">${this.sparkSvg(s, m)}</div>` : `<div class="mc num">${mc ? cap(mc) : t.q ? cap(t.q) : '-'}</div>`}</div>`;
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
    el.querySelector('.lhead').innerHTML = `<div data-s="s" style="grid-column:1/3" title="${favMode ? '머리줄을 눌러 정렬 · 같은 칸을 세 번 누르면 내 순서로 · 종목을 꾹 눌러 끌면 순서를 바꿔요' : '이름순'}">종목${ar('s')}${favMode && !sk ? `<small class="dim"> · ${(store.get('lsFavOrd_' + this.market, null) || []).length ? '내 순서' : '담은 순서'}</small>` : ''}</div><div data-s="c">현재가${ar('c')}</div><div data-s="P" title="${LC.day.TIP}">일봉${ar('P')}</div>${this.col4 === 'spark' ? `<div class="col4" data-col4="1" title="눌러서 ${isCap ? '시총' : '거래대금'} 보기로 바꾸기">24시간 ▾</div>` : `<div class="col4"><span data-s="${isCap ? 'm' : 'q'}" title="${isCap ? '시가총액 (없으면 하루 거래대금)' : '하루 거래대금'}">${isCap ? '시총' : '거래대금'}${ar(isCap ? 'm' : 'q')}</span><span class="c4b" data-col4="1" title="24시간 흐름 보기로 바꾸기">▾</span></div>`}`;
    this.recent(); el.querySelector('.ls-n').textContent = s.length + '개';
    /* 주식·원자재 칸이 저장돼 있어 바로 열려도 하이퍼리퀴드 시세를 받기 시작해요 (안 하면 '불러오는 중'에서 멈춰요) */
    if(all && this.cat !== 'coin') LC.hlm.start();
    const loading = all && this.cat !== 'coin' && !LC.hlm.ready ? '<div class="ls-note">하이퍼리퀴드 종목도 불러오는 중…</div>' : '';
    const cu = LC.netCool && LC.netCool(this.market === 'spot' ? 'api.binance.com' : 'fapi.binance.com'), cool = cu ? `<div class="ls-note">바이낸스가 요청이 많다고 ${LC.pad(new Date(cu).getHours())}:${LC.pad(new Date(cu).getMinutes())}까지 잠깐 막았어요. 가격·등락은 실시간 연결로 계속 채워요.</div>` : '';
    const more = this.thinN || this.showThin ? `<button class="ls-more">${this.showThin ? '거래 적은 종목 접기' : `하루 거래대금 $300K 안 되는 ${this.thinN}개 더 보기`}</button>` : '';
    const key = [this.top, this.cat, this.subOf ? this.subOf(this.cat) : '', this.market, (el.querySelector('#q') || {}).value, this.showThin].join('|');
    if(key !== this.lkey){ this.lkey = key; this.nShow = this.CH; this.list.scrollTop = 0 }
    this.rowsAll = s;
    el.querySelector('.ls-addsec').hidden = !(this.top === 'fav' && !(el.querySelector('#q').value || '').trim());
    if(favMode && this.hasSecs()){ const S = this.secs(), C = store.get('lsSecCol', {}), items = this.favItems(); let col = false, h = '';
      items.forEach((it, i) => { if(it.sec != null){ col = !!C[it.sec]; let n = 0; for(let j = i + 1; j < items.length && items[j].sec == null; j++) n++;
          h += `<div class="wsec ${col ? 'col' : ''}" data-sec="${esc(it.sec)}" title="눌러서 접기/펴기"><span class="wsec-a">${col ? '▸' : '▾'}</span><b>${esc(S[it.sec])}</b><small class="num">${n}</small><button class="wsec-m" title="구역 메뉴: 이름 바꾸기 · 위아래로 · 없애기" aria-label="구역 메뉴">⋯</button></div>`; return }
        h += col ? this.row(it[0], it[1]).replace('class="wrow ', 'class="wrow wcol ') : this.row(it[0], it[1]) });
      this.list.innerHTML = cool + loading + h; if(this.col4 === 'spark') this.sparkWatch(); return }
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
      st = { row, id: e.pointerId, x: e.clientX, y: e.clientY, lastY: e.clientY, touch: e.pointerType !== 'mouse', on: false, sig: this.domKeys().join(',') };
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
      const moved = this.domKeys().join(',') !== s0.sig;
      if(!cancel && moved) this.dragSave(); this._rLater = false; this.render() };
    L.addEventListener('pointerup', e => end(e, false)); L.addEventListener('pointercancel', e => end(e, true));
    L.addEventListener('lostpointercapture', e => { if(st && st.on && e.pointerId === st.id) end(e, false) });
    /* 손가락으로 끄는 동안에는 목록이 같이 밀리지 않게, 꾹 누를 때 뜨는 메뉴도 막아요 */
    L.addEventListener('touchmove', e => { if(st && st.on && e.cancelable) e.preventDefault() }, { passive: false });
    L.addEventListener('contextmenu', e => { if(st || (this._noClick && Date.now() - this._noClick < 600)) e.preventDefault() });
    /* 놓은 직후의 클릭은 차트를 열지 않아요 */
    L.addEventListener('click', e => { if(this._noClick && Date.now() - this._noClick < 350){ e.stopPropagation(); e.preventDefault(); this._noClick = 0 } }, true);
  },
  /* 목록에 보이는 차례 (구역 머리 포함, 접힌 줄도 포함) */
  domKeys(){ return [...this.list.querySelectorAll('.wrow,.wsec')].map(r => r.dataset.sec != null ? '#|' + r.dataset.sec : r.dataset.m + '|' + r.dataset.s) },
  dragPlace(st){ const row = st.row, others = [...this.list.querySelectorAll('.wrow,.wsec')].filter(r => r !== row && r.offsetParent !== null); let k = 0;
    for(const r of others){ const b = r.getBoundingClientRect(); if(st.lastY > b.top + b.height / 2) k++; else break }
    const ref = others[k];
    if(ref){ if(row.nextElementSibling !== ref) ref.before(row) } else { const last = others[others.length - 1]; if(last && last.nextElementSibling !== row) last.after(row) } },
  /* 보이는 순서 그대로 저장해요. 머리줄로 정렬해 둔 상태였다면 그 정렬을 풀고 지금 순서가 내 순서가 돼요 */
  dragSave(){ const mk = this.market, D = this.domKeys(), shown = [...this.list.querySelectorAll('.wrow')].map(r => [r.dataset.s, r.dataset.m]), seen = new Set(shown.map(([s, m]) => m + '|' + s));
    const order = shown.concat((this.rowsAll || []).filter(([s, m]) => !seen.has(m + '|' + s))), rest = order.filter(([s, m]) => !seen.has(m + '|' + s)).map(([s, m]) => m + '|' + s);
    [mk].concat(mk === 'futures' ? ['hl'] : []).forEach(m => { const cur = this.favs(m), mine = order.filter(x => x[1] === m).map(x => x[0]); store.set('favs_' + m, mine.concat(cur.filter(x => !mine.includes(x)))) });
    store.set('lsFavOrd_' + mk, D.concat(rest));
    if(this.favKey){ this.favKey = ''; store.set('lsFavSort', { favKey:'', favDir:this.favDir }); LC.toast('옮긴 순서로 저장했어요. 머리줄 정렬은 풀었어요', 'ok') } },
  markSel(){ this.list.querySelectorAll('.wrow').forEach(r => r.classList.toggle('sel', !!this.app.v && r.dataset.s === this.app.v.sym)) },
  patch(ch){
    if(this.el.hidden) return;
    const map = {}; this.list.querySelectorAll('.wrow').forEach(r => { if(r.dataset.m === this.market) map[r.dataset.s] = r });
    const T = this.app.tickers[this.market];
    ch.forEach(([s, dir]) => { const r = map[s]; if(!r) return; const t = T[s], px = r.querySelector('.px');
      px.textContent = LC.fmtPx(t.c); LC.day.paint(r.querySelector('.pc'), LC.day.pct(this.market, s, t.c));
      const now = Date.now(), lf = this.lastFl[s] || 0; if(now - lf < 1000) return; this.lastFl[s] = now;
      px.classList.remove('fx-up','fx-dn'); void px.offsetWidth; px.classList.add(dir > 0 ? 'fx-up' : 'fx-dn') });
  },
  onShow(on){ if(on) this.render() }
};
LC.panels.push(P);

/* 아주 작은 이벤트 버스: 다른 창들이 시세 흐름을 함께 쓰도록 */
LC.bus = LC.bus || { h:{}, on(k, f){ (this.h[k] = this.h[k] || []).push(f) }, emit(k, d){ (this.h[k] || []).forEach(f => { try{ f(d) }catch(e){ console.error(e) } }) } };
/* 등락 순으로 보고 있으면, 오늘 시가가 들어오는 대로 1.5초에 한 번 다시 줄을 세워요 */
let dayT = 0; LC.bus.on('dayOpen', () => { const k = P.top === 'fav' && !((P.el && P.el.querySelector('#q') || {}).value || '').trim() ? P.favKey : P.sortKey; if(k !== 'P' || dayT || !P.el || P.el.hidden) return; dayT = setTimeout(() => { dayT = 0; P.render() }, 1500) });
})();
