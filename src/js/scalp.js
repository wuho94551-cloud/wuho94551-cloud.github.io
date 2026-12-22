/* 스캘핑 현황: 선물 거래대금 상위 종목들의 상대 강도(같은 시작점 대비 등락률)를 한 화면에 */
(() => {
const { $, esc, store } = LC;
const FUT = LC.EP.futures.rest;
const TFS = [['1m','1분'],['5m','5분'],['15m','15분'],['1h','1시간'],['4h','4시간'],['1d','일봉'],['1w','주봉']];
const TFMS = LC.TFMS;
const short = s => s.replace(/USDT$/, '');
const pct = v => (v >= 0 ? '+' : '') + v.toFixed(2) + '%';
const sleep = ms => new Promise(r => setTimeout(r, ms));

const S = LC.scalp = {
  syms: [], t24: {}, fund: {}, data: {}, panes: [], sel: null, hover: null, news: [], seen: {},
  N: +store.get('scN', 100),
  async init(){
    document.documentElement.dataset.theme = store.get('theme', 'dark');
    $('scN').value = String(this.N);
    $('scN').onchange = e => { this.N = +e.target.value; store.set('scN', this.N); this.data = {}; this.loadUniverse().then(() => this.panes.forEach(p => p.load())) };
    $('btnTheme').onclick = () => { const t = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'; document.documentElement.dataset.theme = t; store.set('theme', t); this.panes.forEach(p => p.draw()) };
    $('btnFull').onclick = () => { try{ document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen() }catch(e){} };
    $('split').onclick = e => { const b = e.target.closest('button'); if(b) this.layout(+b.dataset.n) };
    setInterval(() => { const d = new Date(); $('clock').textContent = d.toLocaleTimeString('ko-KR', {timeZone:'Asia/Seoul', hour12:false}) + ' KST'; $('sbTime').textContent = d.toLocaleString('ko-KR', {timeZone:'Asia/Seoul', hour12:false}) }, 1000);
    await this.loadUniverse();
    this.layout(+store.get('scSplit', 1));
    this.openStream();
    this.loadFunding(); setInterval(() => { if(!document.hidden) this.loadFunding() }, 60000);
    this.loadMacro(); setInterval(() => { if(!document.hidden) this.loadMacro() }, 300000);
    setInterval(() => { if(document.hidden) return; this.summary(); this.tape(); this.ranks() }, 1500);
    setInterval(() => { if(!document.hidden) this.panes.forEach(p => p.draw()) }, 1000);
    document.addEventListener('visibilitychange', () => { if(!document.hidden){ this.loadFunding(); this.summary(); this.tape(); this.ranks(); this.panes.forEach(p => p.draw()) } });
  },
  async loadUniverse(){
    try{
      const rows = await LC.getJSON(`${FUT}/ticker/24hr`);
      rows.forEach(r => { this.t24[r.symbol] = { c:+r.lastPrice, P:+r.priceChangePercent, q:+r.quoteVolume } });
      this.syms = rows.filter(r => r.symbol.endsWith('USDT') && +r.quoteVolume > 0 && +r.count > 1000 && Date.now() - r.closeTime < 6e5)
        .sort((a, b) => b.quoteVolume - a.quoteVolume).slice(0, this.N).map(r => r.symbol);
      $('pairs').textContent = this.syms.length;
    }catch(e){ LC.toast('바이낸스 시세를 못 불러왔어요. 새로 고침해 주세요.') }
  },
  /* 봉 묶음 불러오기 (같은 봉 단위·기간은 여러 칸이 같이 써요) */
  async series(tf, n){
    const key = tf + ':' + n; if(this.data[key] && this.data[key].ready) return this.data[key];
    if(this.data[key] && this.data[key].loading) return this.data[key].loading;
    const D = this.data[key] = { tf, n, map:{}, ready:false };
    D.loading = (async () => { const list = [...this.syms]; let i = 0, done = 0;
      const work = async () => { while(i < list.length){ const s = list[i++];
        try{ const k = await LC.getJSON(`${FUT}/klines?symbol=${s}&interval=${tf}&limit=${n}`);
          if(k.length > 2) D.map[s] = { t:k.map(x => +x[0]), o:+k[0][1], c:k.map(x => +x[4]) } }catch(e){ await sleep(500) }
        done++; this.panes.forEach(p => { if(p.tf !== tf || p.n !== n) return; p.progress(done, list.length);
          if(done % 8 === 0 && Object.keys(D.map).length){ p.D = D; p.draw() } });
        if(done % 8 === 0) try{ this.ranks() }catch(e){} } };
      await Promise.all(Array.from({length:12}, work)); D.ready = true; D.loading = null; return D })();
    return D.loading;
  },
  openStream(){
    LC.openWS(`${LC.EP.futures.ws}/!miniTicker@arr`, arr => {
      if(!Array.isArray(arr)) return; const now = Date.now();
      arr.forEach(r => { const c = +r.c, o = +r.o, t = this.t24[r.s] || (this.t24[r.s] = {}); t.c = c; t.P = o ? (c - o)/o*100 : 0; t.q = +r.q;
        Object.values(this.data).forEach(D => { const d = D.map[r.s]; if(!d) return; const ms = TFMS[D.tf], bt = D.tf === '1w' ? null : Math.floor(now/ms)*ms;
          if(bt && bt > d.t[d.t.length-1]){ d.t.push(bt); d.c.push(c); if(d.t.length > D.n){ d.t.shift(); d.o = d.c.shift() } } else d.c[d.c.length-1] = c }) });
      this.detect();
    }, ok => { $('live').classList.toggle('off', !ok); $('liveTxt').textContent = ok ? 'LIVE' : '재연결 중' });
  },
  async loadFunding(){ try{ const rows = await LC.getJSON(`${FUT}/premiumIndex`); rows.forEach(r => { this.fund[r.symbol] = +r.lastFundingRate * 100 });
    if(!this.fundNews){ this.fundNews = true; Object.entries(this.fund).forEach(([s, f]) => { if(f >= 0.03) this.addNews('FN', `${short(s)} 펀딩 ${f.toFixed(3)}% 롱 과열`); else if(f <= -0.1) this.addNews('FN', `${short(s)} 펀딩 ${f.toFixed(3)}% 숏 과열`) }) } }catch(e){} },
  async loadMacro(){
    try{ const d = await LC.getJSON('https://api.alternative.me/fng/?limit=1'); const v = +d.data[0].value; $('sFng').innerHTML = `<b class="${v < 45 ? 'down' : v > 55 ? 'up' : ''}">${v}</b>` }catch(e){}
    try{ const d = await LC.getJSON('https://api.coingecko.com/api/v3/global'); $('sDom').textContent = d.data.market_cap_percentage.btc.toFixed(1) + '%' }catch(e){}
  },
  /* 위쪽 시장 요약 */
  summary(){
    const L = this.syms.map(s => [s, this.t24[s]]).filter(x => x[1] && x[1].P != null); if(!L.length) return;
    const up = L.filter(x => x[1].P > 0).length, dn = L.filter(x => x[1].P < 0).length, avg = L.reduce((a, x) => a + x[1].P, 0) / L.length;
    const vol = Math.sqrt(L.reduce((a, x) => a + (x[1].P - avg)**2, 0) / L.length), hi = L.reduce((a, x) => x[1].P > a[1].P ? x : a), lo = L.reduce((a, x) => x[1].P < a[1].P ? x : a);
    const F = Object.entries(this.fund).filter(([s]) => this.syms.includes(s)), fh = F.length ? F.reduce((a, x) => x[1] > a[1] ? x : a) : null, fl = F.length ? F.reduce((a, x) => x[1] < a[1] ? x : a) : null;
    const c = v => v >= 0 ? 'up' : 'down', T = s => this.t24[s] || {};
    $('sUp').textContent = '▲ ' + up; $('sDn').textContent = '▼ ' + dn; $('sAvg').innerHTML = `<b class="${c(avg)}">${pct(avg)}</b>`; $('sVol').textContent = vol.toFixed(2) + '%';
    $('sHi').innerHTML = `<b class="up">${esc(short(hi[0]))} ${pct(hi[1].P)}</b>`; $('sLo').innerHTML = `<b class="down">${esc(short(lo[0]))} ${pct(lo[1].P)}</b>`;
    if(fh){ $('sFh').innerHTML = `<b class="up">${esc(short(fh[0]))} ${fh[1] >= 0 ? '+' : ''}${fh[1].toFixed(3)}%</b>`; $('sFl').innerHTML = `<b class="down">${esc(short(fl[0]))} ${fl[1].toFixed(3)}%</b>` }
    ['BTCUSDT','ETHUSDT'].forEach((s, i) => { const P = T(s).P; if(P != null) $(i ? 'sEth' : 'sBtc').innerHTML = `<b class="${c(P)}">${pct(P)}</b>` });
  },
  tape(){
    const head = ['BTCUSDT','ETHUSDT','SOLUSDT','XRPUSDT','BNBUSDT','DOGEUSDT'], rest = this.syms.filter(s => !head.includes(s)).slice(0, 18), L = [...head, ...rest];
    const html = L.map(s => { const t = this.t24[s] || {}; return `<span class="tp"><b>${esc(short(s))}</b><span class="num">${t.c != null ? LC.fmtPx(t.c) : '-'}</span><span class="num ${t.P >= 0 ? 'up' : 'down'}">${t.P >= 0 ? '▲' : '▼'}${t.P != null ? Math.abs(t.P).toFixed(2) + '%' : ''}</span></span>` }).join('');
    const el = $('tapeIn'); if(el.dataset.n !== String(L.length)){ el.dataset.n = L.length; el.innerHTML = html + html } else { const h = el.children; const tmp = document.createElement('div'); tmp.innerHTML = html + html; [...tmp.children].forEach((x, i) => { if(h[i]) h[i].innerHTML = x.innerHTML }) }
  },
  /* 소식 띠: 24시간 급등락, 펀딩 과열, 첫 칸에서 짧은 시간 크게 움직인 종목 */
  addNews(tag, txt){ const k = tag + txt.split(' ')[0] + txt.split(' ')[1]; if(this.seen[k] && Date.now() - this.seen[k] < 30*6e4) return; this.seen[k] = Date.now();
    this.news.unshift({ n: (this.newsN = (this.newsN || 0) + 1), tag, txt, t:Date.now() }); this.news = this.news.slice(0, 24);
    const html = this.news.map(x => `<span class="nw"><i>${x.n})</i><em class="${x.tag}">${x.tag}</em><span class="num dim">${LC.fmtClock(x.t).slice(0,5)}</span>${esc(x.txt)}</span>`).join('');
    $('newsIn').innerHTML = html + html },
  detect(){
    if(!this.news24){ this.news24 = true; this.syms.forEach(s => { const P = (this.t24[s] || {}).P; if(P >= 15) this.addNews('NT', `${short(s)} 급등 ${pct(P)}`); else if(P <= -15) this.addNews('NT', `${short(s)} 급락 ${pct(P)}`) }) }
    const p = this.panes[0]; if(!p || !p.D || !p.D.ready) return;
    Object.entries(p.D.map).forEach(([s, d]) => { const k = Math.max(0, d.c.length - 6), v = (d.c[d.c.length-1] / d.c[k] - 1) * 100;
      if(Math.abs(v) >= 3) this.addNews('MV', `${short(s)} ${p.tfName()} 5봉 새 ${pct(v)}`) });
  },
  ranks(){
    const p = this.panes[0]; if(!p) return; const L = p.values(); if(!L.length) return;
    const row = (x, i) => `<div class="rk ${x.s === this.sel ? 'sel' : ''}" data-s="${esc(x.s)}"><span class="dim num">${i+1}</span><i style="background:${p.color(x.v, p.maxAbs)}"></i><b title="${esc(x.s)}">${esc(short(x.s))}</b><span class="num ${x.v >= 0 ? 'up' : 'down'}">${pct(x.v)}</span></div>`;
    const sorted = [...L].sort((a, b) => b.v - a.v);
    $('rkUp').innerHTML = sorted.filter(x => x.v > 0).slice(0, 40).map(row).join('') || '<div class="empty">없음</div>';
    $('rkDn').innerHTML = sorted.reverse().filter(x => x.v < 0).slice(0, 40).map(row).join('') || '<div class="empty">없음</div>';
    $('rkTf').textContent = `${p.tfName()} · ${p.n}봉`;
  },
  layout(n){
    store.set('scSplit', n); document.querySelectorAll('#split button').forEach(b => b.classList.toggle('on', +b.dataset.n === n));
    const host = $('panes'); host.className = 'panes s' + n;
    const cfg = store.get('scPanes', [{tf:'1m', n:60}, {tf:'5m', n:60}, {tf:'15m', n:60}, {tf:'1h', n:48}]);
    while(this.panes.length > n) this.panes.pop().destroy();
    for(let i = this.panes.length; i < n; i++) this.panes.push(new Pane(host, cfg[i] || {tf:'5m', n:60}, i));
    this.panes.forEach(p => p.resize());
  },
  savePanes(){ const cfg = store.get('scPanes', []); this.panes.forEach((p, i) => cfg[i] = {tf:p.tf, n:p.n}); store.set('scPanes', cfg) },
  select(s){ this.sel = this.sel === s ? null : s; this.panes.forEach(p => p.draw()); this.ranks() }
};

class Pane {
  constructor(host, cfg, idx){
    this.tf = cfg.tf; this.n = cfg.n; this.idx = idx;
    const el = this.el = document.createElement('div'); el.className = 'pane';
    el.innerHTML = `<div class="ph"><b>스캘핑 차트</b><span class="dim ph-st"></span><span style="flex:1"></span>
      <div class="seg tfs">${TFS.map(([k, n]) => `<button data-tf="${k}">${n}</button>`).join('')}</div>
      <select class="lb" title="볼 봉 개수">${[30,48,60,90,120,240].map(v => `<option value="${v}">${v}봉</option>`).join('')}</select>
      <button class="hb cap" title="그림으로 저장">캡처</button></div><div class="pc"><canvas></canvas><div class="tip" hidden></div></div>`;
    host.appendChild(el);
    this.cv = el.querySelector('canvas'); this.ctx = this.cv.getContext('2d'); this.tip = el.querySelector('.tip');
    el.querySelector('.lb').value = String(this.n);
    el.querySelector('.tfs').onclick = e => { const b = e.target.closest('button'); if(!b) return; this.tf = b.dataset.tf; S.savePanes(); this.load() };
    el.querySelector('.lb').onchange = e => { this.n = +e.target.value; S.savePanes(); this.load() };
    el.querySelector('.cap').onclick = () => { const d = new Date(); LC.download(`wuho_scalp_${this.tf}_${d.getHours()}${d.getMinutes()}.png`, this.cv.toDataURL('image/png')) };
    this.cv.addEventListener('mousemove', e => this.onMove(e)); this.cv.addEventListener('mouseleave', () => { S.hover = null; this.tip.hidden = true; S.panes.forEach(p => p.draw()) });
    this.cv.addEventListener('click', () => { if(this.hov) S.select(this.hov) });
    this.cv.addEventListener('dblclick', () => { if(this.hov) location.href = `./?s=${this.hov}` });
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(el.querySelector('.pc'));
    this.load();
  }
  destroy(){ this.ro.disconnect(); this.el.remove() }
  tfName(){ return (TFS.find(x => x[0] === this.tf) || [,''])[1] }
  progress(a, b){ this.el.querySelector('.ph-st').textContent = a < b ? `불러오는 중 ${a}/${b}` : '' }
  async load(){
    this.el.querySelectorAll('.tfs button').forEach(b => b.classList.toggle('on', b.dataset.tf === this.tf));
    this.D = null; this.draw(); const tf = this.tf, n = this.n;
    const D = await S.series(tf, n); if(tf !== this.tf || n !== this.n) return; this.D = D; this.progress(1, 1); this.draw(); S.ranks();
  }
  resize(){ const r = this.cv.parentElement.getBoundingClientRect(), dpr = devicePixelRatio || 1; this.W = r.width; this.H = r.height;
    this.cv.width = Math.max(1, r.width * dpr); this.cv.height = Math.max(1, r.height * dpr); this.cv.style.width = r.width + 'px'; this.cv.style.height = r.height + 'px'; this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0); this.draw() }
  values(){ if(!this.D) return []; return Object.entries(this.D.map).map(([s, d]) => ({ s, v:(d.c[d.c.length-1]/d.o - 1)*100 })) }
  color(v, m){ const k = Math.min(1, Math.abs(v) / Math.max(m || 1, 0.01)); return v >= 0 ? `rgba(91,156,246,${(0.25 + 0.75*k).toFixed(2)})` : `rgba(240,97,109,${(0.25 + 0.75*k).toFixed(2)})` }
  /* gut = 오른쪽 이름표 자리 (기본 118px, 긴 이름이 있으면 그만큼 더) */
  geom(gut = 118){ return { x0:8, x1:this.W - gut, y0:14, y1:this.H - 22 } }
  tag(p){ const n = short(p.s), m = this.W < 700 ? 7 : 10; return `${n.length > m ? n.slice(0, m - 1) + '…' : n} ${pct(p.last)}` }   /* 아주 긴 이름은 줄여요 (좁은 칸에서는 더 짧게) */
  draw(){
    const c = this.ctx, W = this.W, H = this.H; if(!W) return;
    const css = getComputedStyle(document.documentElement), dim = css.getPropertyValue('--dim').trim(), line = css.getPropertyValue('--line').trim();
    c.clearRect(0, 0, W, H);
    if(!this.D){ c.fillStyle = dim; c.font = '13px ' + LC.FONT; c.textAlign = 'center'; c.fillText('선물 거래대금 상위 종목의 봉을 모으는 중이에요…', W/2, H/2); c.textAlign = 'left'; return }
    const L = Object.entries(this.D.map); if(!L.length) return;
    let mn = 0, mx = 0; const P = L.map(([s, d]) => { const v = d.c.map(x => (x/d.o - 1)*100); v.forEach(x => { if(x < mn) mn = x; if(x > mx) mx = x }); return { s, v, last:v[v.length-1] } });
    /* 가장 긴 이름표에 맞춰요 (올려 둔 종목마다 바꾸면 그래프가 흔들려서 전체 종목 기준) */
    c.font = '600 10.5px ' + LC.FONT; const G = this.geom(Math.min(W * .5, Math.max(118, 44 + 10 + Math.ceil(Math.max(...P.map(p => c.measureText(this.tag(p)).width))))));
    const pad = (mx - mn) * 0.06 || 0.5; mn -= pad; mx += pad; this.maxAbs = Math.max(Math.abs(mn), Math.abs(mx)) * 0.7;
    const n = this.n, X = i => G.x0 + (G.x1 - G.x0) * i / (n - 1), Y = v => G.y1 - (v - mn) / (mx - mn) * (G.y1 - G.y0);
    this.sc = { X, Y, P, G };
    /* 격자와 % 눈금 */
    c.font = '10px ' + LC.FONT; c.lineWidth = 1;
    const step = [0.1,0.2,0.5,1,2,5,10,20,50,100].find(s => (mx - mn) / s <= 8) || 100;
    for(let v = Math.ceil(mn/step)*step; v <= mx; v += step){ const y = Y(v), zero = Math.abs(v) < 1e-9; c.strokeStyle = zero ? dim : line; c.globalAlpha = zero ? .8 : .5;
      c.beginPath(); c.moveTo(G.x0, y); c.lineTo(G.x1, y); c.stroke(); c.globalAlpha = 1; c.fillStyle = dim; c.fillText((v > 0 ? '+' : '') + (+v.toFixed(2)) + '%', G.x1 + 4, y + 3) }
    const d0 = L[0][1]; c.fillStyle = dim; c.textAlign = 'center';
    for(let k = 0; k < 5; k++){ const i = Math.round((n - 1) * k / 4), t = d0.t[Math.min(i, d0.t.length - 1)]; if(t == null) continue;
      const dt = new Date(t); c.textAlign = k === 0 ? 'left' : k === 4 ? 'right' : 'center'; c.fillText(this.tf === '1d' || this.tf === '1w' ? `${dt.getMonth()+1}/${dt.getDate()}` : `${LC.pad(dt.getHours())}:${LC.pad(dt.getMinutes())}`, X(i), H - 6) }
    c.textAlign = 'left';
    /* 선: 약한 것부터, 강한 것과 고른 것은 위에 */
    const focus = S.hover || S.sel;
    P.sort((a, b) => Math.abs(a.last) - Math.abs(b.last)).forEach(p => { if(p.s === focus) return; this.path(p, X, Y, n); c.strokeStyle = this.color(p.last, this.maxAbs); c.globalAlpha = focus ? .25 : .8; c.lineWidth = 1; c.stroke() });
    c.globalAlpha = 1;
    /* 오른쪽 이름표: 위아래 강한 종목, 겹치지 않게 */
    const LH = 15, fit = Math.max(2, Math.min(9, Math.floor((G.y1 - G.y0) / LH / 2) - 1)), tops = [...P].sort((a, b) => b.last - a.last), lab = [...tops.slice(0, fit), ...tops.slice(-fit)].filter((x, i, a) => a.indexOf(x) === i);
    if(focus && !lab.find(x => x.s === focus)){ const f = P.find(x => x.s === focus); if(f) lab.push(f) }
    lab.sort((a, b) => Y(a.last) - Y(b.last)); const ys = []; let lastY = -1e9;
    lab.forEach(p => { lastY = Math.max(Y(p.last), lastY + LH, 8); ys.push(lastY) }); for(let k = ys.length - 1, lim = H - 10; k >= 0; k--){ if(ys[k] > lim) ys[k] = lim; lim = ys[k] - LH }
    this.sc.tags = lab.map((p, k) => { const y = ys[k]; const sel = p.s === focus, txt = this.tag(p), col = sel ? '#f0b90b' : this.color(p.last, this.maxAbs);
      c.font = (sel ? '600 ' : '') + '10.5px ' + LC.FONT; const w = c.measureText(txt).width + 8;
      c.strokeStyle = col; c.beginPath(); c.moveTo(G.x1, Y(p.last)); c.lineTo(G.x1 + 44, y); c.stroke();
      c.fillStyle = col; c.fillRect(G.x1 + 44, y - 6.5, w, 13); c.fillStyle = sel ? '#111' : '#fff'; c.fillText(txt, G.x1 + 48, y + 3.5); return { txt, x: G.x1 + 44, w } });
    if(focus){ const p = P.find(x => x.s === focus); if(p){ this.path(p, X, Y, n); c.strokeStyle = '#f0b90b'; c.lineWidth = 2.2; c.stroke(); c.lineWidth = 1 } }
  }
  path(p, X, Y, n){ const c = this.ctx, off = n - p.v.length; c.beginPath(); p.v.forEach((v, i) => i ? c.lineTo(X(i + off), Y(v)) : c.moveTo(X(i + off), Y(v))) }
  onMove(e){
    if(!this.sc) return; const r = this.cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, { Y, P, G } = this.sc, n = this.n;
    if(x > G.x1){ this.tip.hidden = true; return }
    const i = Math.max(0, Math.min(n - 1, Math.round((x - G.x0) / (G.x1 - G.x0) * (n - 1))));
    let best = null, bd = 14; P.forEach(p => { const j = i - (n - p.v.length); if(j < 0) return; const d = Math.abs(Y(p.v[j]) - y); if(d < bd){ bd = d; best = p } });
    const h = best ? best.s : null; this.hov = h;
    if(h !== S.hover){ S.hover = h; S.panes.forEach(p => p.draw()) }
    if(best){ const j = i - (n - best.v.length); this.tip.hidden = false; this.tip.style.left = Math.min(x + 14, G.x1 - 180) + 'px'; this.tip.style.top = Math.max(4, y - 40) + 'px';
      this.tip.innerHTML = `<b>${esc(short(h))}</b> <span class="num ${best.v[j] >= 0 ? 'up' : 'down'}">${pct(best.v[j])}</span><br><span class="dim">지금 ${pct(best.last)} · 클릭 고정, 두 번 클릭 차트로</span>` } else this.tip.hidden = true;
  }
}

document.addEventListener('click', e => { const r = e.target.closest('.rk'); if(r) S.select(r.dataset.s) });
document.addEventListener('dblclick', e => { const r = e.target.closest('.rk'); if(r) location.href = `./?s=${r.dataset.s}` });
document.addEventListener('mouseover', e => { if(!e.target.closest('#ranks')) return; const r = e.target.closest('.rk'), s = r ? r.dataset.s : null; if(s !== S.hover){ S.hover = s; S.panes.forEach(p => p.draw()) } });
window.addEventListener('DOMContentLoaded', () => S.init());
})();
