/* 시장 자료 창: 김치 프리미엄, 히트맵, RSI 히트맵, 펀딩·OI 흐름, 시장 온도·공포 탐욕 지수 (탭은 market2.js에서 더 붙여요) */
(() => {
const { $, esc, getJSON } = LC;
const TABS = [['kimp','김치 프리미엄'],['heat','히트맵'],['rsi','RSI 히트맵'],['flow','펀딩·OI 흐름'],['temp','시장 온도·공포 탐욕']];
/* RSI(14), 트레이딩뷰와 같은 방식(처음 n봉 평균으로 시작해 와일더 평균). 지금 값과 한 봉 전 값 */
const rsiOf = (c, n = 14) => { if(c.length < n + 2) return null; let g = 0, l = 0;
  for(let i = 1; i <= n; i++){ const d = c[i] - c[i - 1]; if(d > 0) g += d; else l -= d } g /= n; l /= n;
  const val = () => l === 0 ? (g === 0 ? 50 : 100) : 100 - 100 / (1 + g / l); let cur = val(), prev = cur;
  for(let i = n + 1; i < c.length; i++){ const d = c[i] - c[i - 1]; g = (g * (n - 1) + Math.max(d, 0)) / n; l = (l * (n - 1) + Math.max(-d, 0)) / n; prev = cur; cur = val() }
  return { now: cur, prev } };
const RSI_TF = [['15m','15분'],['1h','1시간'],['4h','4시간'],['1d','1일']];
let timer = null;

const M = LC.market = { TABS, EVERY: {},
  open(tab){
    LC.modal('시장 자료', `<div class="sub-tabs mk-tabs">${this.TABS.map(([k,n]) => `<button data-t="${k}">${n}</button>`).join('')}</div><div class="mk-body"></div>`, (mb, close) => {
      this.mb = mb; this.body = mb.querySelector('.mk-body');
      mb.querySelector('.mk-tabs').onclick = e => { const b = e.target.closest('button'); if(b) this.show(b.dataset.t) };
      this.show(tab || LC.store.get('mkTab', 'kimp'));
      const obs = new MutationObserver(() => { if(!document.body.contains(mb)){ clearInterval(timer); obs.disconnect() } });
      obs.observe(document.body, {childList:true});
    }, true);
  },
  show(t){
    if(typeof this[t] !== 'function' || !this.TABS.some(x => x[0] === t)) t = 'kimp';
    clearInterval(timer); LC.store.set('mkTab', t); this.tab = t;
    this.mb.querySelectorAll('.mk-tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
    const on = this.mb.querySelector('.mk-tabs button.on'), bar = on && on.parentNode; if(bar && bar.scrollWidth > bar.clientWidth) bar.scrollLeft = Math.max(0, on.offsetLeft - (bar.clientWidth - on.offsetWidth) / 2);
    this.body.innerHTML = LC.skel(8);
    const run = () => this[t]().catch(e => { if(this.tab === t) this.body.innerHTML = `<div class="empty">자료를 못 불러왔어요 (${esc(e.message)}). 잠시 뒤 다시 열어 주세요.</div>` });
    run(); timer = setInterval(() => { if(!document.hidden) run() }, this.EVERY[t] || (t === 'flow' || t === 'rsi' ? 60000 : t === 'kimp' ? 15000 : 10000));
  },
  goto(sym){ LC.app.openSymbol(sym, 'futures'); document.querySelector('.modal-bg .x') && document.querySelector('.modal-bg .x').click() },

  /* 김치 프리미엄: 업비트·빗썸 원화 가격 ÷ (바이낸스 현물 USDT 가격 × 환율) − 1 */
  async kimp(reuse){
    /* 업비트는 브라우저 요청을 10초에 한 번쯤만 받아 줘서, 원화 전체 시세를 한 번에 받고 실패하면 직전 값을 써요. 정렬만 바꿀 땐 받은 값을 다시 써요 */
    let up = this.upCache, bn, bt;
    if(reuse && this.kpRaw) ({ up, bn, bt } = this.kpRaw);
    else {
      try{ up = await getJSON('https://api.upbit.com/v1/ticker/all?quote_currencies=KRW'); this.upCache = up; this.upAt = Date.now() }catch(e){ if(!up) throw new Error('업비트 요청이 잠시 막혔어요') }
      if(!this.fx || Date.now() - this.fxAt > 6e5){ try{ const f = await getJSON('https://open.er-api.com/v6/latest/USD'); this.fx = f.rates.KRW; this.fxAt = Date.now() }catch(e){ this.fx = this.fx || 1400 } }
      [bn, bt] = await Promise.all([getJSON(`${LC.EP.spot.rest}/ticker/price`), getJSON('https://api.bithumb.com/public/ticker/ALL_KRW').catch(() => ({data:{}}))]); this.kpRaw = { up, bn, bt } }
    const bnP = Object.fromEntries(bn.filter(x => x.symbol.endsWith('USDT')).map(x => [x.symbol.slice(0, -4), +x.price]));
    const usdt = (up.find(x => x.market === 'KRW-USDT') || {}).trade_price;
    const totalVol = up.reduce((s, x) => s + x.acc_trade_price_24h, 0);
    const rows = up.filter(x => bnP[x.market.slice(4)]).map(x => { const c = x.market.slice(4), b = bnP[c];
      const bth = bt.data && bt.data[c] ? +bt.data[c].closing_price : null;
      return { c, up:x.trade_price, ch:x.signed_change_rate*100, vol:x.acc_trade_price_24h, share:x.acc_trade_price_24h/totalVol*100, b, kp:(x.trade_price/(b*this.fx)-1)*100, tp: usdt ? (x.trade_price/(b*usdt)-1)*100 : null, bth, bkp: bth ? (bth/(b*this.fx)-1)*100 : null } })
      .sort((a, b) => b.vol - a.vol);
    if(this.tab !== 'kimp') return;
    const btc = rows.find(r => r.c === 'BTC') || {};
    /* 김프가 ±15%를 넘으면 같은 이름의 다른 코인일 가능성이 커서 평균에서 빼고 표시해요 */
    const ok = rows.filter(r => Math.abs(r.kp) < 15).slice(0, 20), avg = ok.reduce((s, r) => s + r.kp, 0) / (ok.length || 1);
    /* 정렬: 머리글을 누르면 그 칸 기준 큰 순 → 한 번 더 누르면 작은 순 (기본 거래대금 순) */
    const S = this.kpSort || (this.kpSort = LC.store.get('kpSort', { k: 'vol', d: -1 }));
    await LC.kimpNorm.load(); if(this.tab !== 'kimp') return; rows.forEach(r => { const x = LC.kimpNorm.of(r.c, r.tp); r.dv = x ? x.d : null; r.dva = x ? Math.abs(x.d) : null });
    const val = r => r[S.k] == null ? null : r[S.k];
    const shown = (S.k === 'vol' && S.d < 0 ? rows.slice() : rows.slice().sort((a, b) => { const x = val(a), y = val(b); if(x == null) return 1; if(y == null) return -1; return S.k === 'c' ? S.d * String(x).localeCompare(String(y)) : S.d * (x - y) })).slice(0, 60);
    const th = (k, t) => `<th data-k="${k}" class="${S.k === k ? 'on' : ''}">${t}${S.k === k ? (S.d < 0 ? ' ▼' : ' ▲') : ''}</th>`;
    const pc = v => v == null ? '-' : `<span class="${v >= 0 ? 'up' : 'down'}">${LC.fmtPct(v)}</span>`;
    this.body.innerHTML = `<div class="kpis">
        <div><small>BTC 김프 (환율)</small><b class="num">${pc(btc.kp)}</b></div><div><small>BTC 김프 (업비트 테더)</small><b class="num">${pc(btc.tp)}</b></div>
        <div><small>거래 상위 20 평균 김프</small><b class="num">${pc(avg)}</b></div><div><small>원/달러 · 업비트 USDT</small><b class="num">${LC.fmtN(this.fx, 1)} · ${usdt ? LC.fmtN(usdt, 0) : '-'}</b></div></div>
      <p class="muted">김프 = 업비트 원화 가격 ÷ (바이낸스 현물 가격 × 원/달러 환율) − 1. 테더 김프는 환율 대신 업비트 USDT 원화 가격으로 나눠요. 업비트 거래대금 순, 15초마다 새로 고쳐요. 업비트 시세 기준 ${LC.fmtClock(this.upAt)}. ${LC.kimpNorm.note()}.</p>
      <div class="flow-ctl kp-sort"><span class="dim">정렬</span><span class="seg"><button data-q="vol" class="${S.k === 'vol' && S.d < 0 ? 'on' : ''}">거래대금 순</button><button data-q="kpd" class="${S.k === 'kp' && S.d < 0 ? 'on' : ''}">김프 높은 순 ▼</button><button data-q="kpa" class="${S.k === 'kp' && S.d > 0 ? 'on' : ''}">김프 낮은 순 ▲</button><button data-q="dv" class="${S.k === 'dva' ? 'on' : ''}">평소보다 튄 순</button></span><span class="dim">머리글을 눌러도 바뀌어요</span></div>
      <div class="scroll"><table class="tbl"><thead><tr>${th('c', '코인')}${th('up', '업비트 (원)')}${th('ch', '24h')}${th('b', '바이낸스 ($)')}${th('kp', '김프')}${th('tp', '테더 김프')}${th('dv', '평소 대비')}${th('bkp', '빗썸 김프')}${th('vol', '업비트 거래대금')}${th('share', '점유율')}</tr></thead>
      <tbody>${shown.map(r => `<tr data-s="${esc(r.c)}USDT"><td><b>${esc(r.c)}</b>${Math.abs(r.kp) >= 15 ? ' <span class="tag" title="업비트와 바이낸스에서 같은 이름의 다른 코인일 수 있어요">이름 겹침?</span>' : ''}${LC.kimpNorm.flag(r.c)}</td><td class="num">${LC.fmtN(r.up, r.up < 100 ? 2 : 0)}</td><td class="num">${pc(r.ch)}</td>
        <td class="num">${LC.fmtPx(r.b)}</td><td class="num">${pc(r.kp)}</td><td class="num">${pc(r.tp)}</td><td class="num">${LC.kimpNorm.cell(r.c, r.tp)}</td><td class="num">${pc(r.bkp)}</td><td class="num">${LC.fmtBig(r.vol)}</td><td class="num">${r.share.toFixed(1)}%</td></tr>`).join('')}</tbody></table></div>`;
    this.body.querySelector('tbody').onclick = e => { const tr = e.target.closest('tr'); if(tr) this.goto(tr.dataset.s) };
    const reSort = () => { LC.store.set('kpSort', this.kpSort); this.kimp(true).catch(() => {}) };
    this.body.querySelector('thead').onclick = e => { const h = e.target.closest('[data-k]'); if(!h) return; const k = h.dataset.k; this.kpSort = { k, d: this.kpSort.k === k ? -this.kpSort.d : (k === 'c' ? 1 : -1) }; reSort() };
    this.body.querySelector('.kp-sort').onclick = e => { const b = e.target.closest('[data-q]'); if(!b) return; this.kpSort = b.dataset.q === 'dv' ? { k: 'dva', d: -1 } : b.dataset.q === 'vol' ? { k: 'vol', d: -1 } : { k: 'kp', d: b.dataset.q === 'kpd' ? -1 : 1 }; reSort() };
  },

  /* 히트맵: 선물 거래대금 상위 종목을 네모 크기로, 색은 고른 값으로 */
  async heat(){
    const [tk, pi] = await Promise.all([getJSON(`${LC.EP.futures.rest}/ticker/24hr`), getJSON(`${LC.EP.futures.rest}/premiumIndex`)]);
    const fund = Object.fromEntries(pi.map(x => [x.symbol, +x.lastFundingRate * 100]));
    const inf = LC.app.info.futures;
    let items = tk.filter(x => x.symbol.endsWith('USDT') && (!inf || inf[x.symbol])).map(x => ({ s:x.symbol, q:+x.quoteVolume, ch:+x.priceChangePercent, f:fund[x.symbol] ?? 0, p:+x.lastPrice }))
      .sort((a, b) => b.q - a.q).slice(0, 70);
    if(this.tab !== 'heat') return;
    const metric = this.heatMetric || 'ch';
    if(!this.body.querySelector('.heat')){
      this.body.innerHTML = `<div class="heat-ctl"><div class="seg"><button data-m="ch">24h 등락률</button><button data-m="f">펀딩비</button></div><span class="muted">선물 거래대금 상위 70개 · 네모 크기 = 거래대금(제곱근 비율) · 눌러서 차트 열기</span></div><div class="heat"></div>`;
      this.body.querySelector('.heat-ctl .seg').onclick = e => { const b = e.target.closest('button'); if(b){ this.heatMetric = b.dataset.m; this.heat() } };
      this.body.querySelector('.heat').onclick = e => { const t = e.target.closest('[data-s]'); if(t) this.goto(t.dataset.s) };
    }
    this.body.querySelectorAll('.heat-ctl button').forEach(b => b.classList.toggle('on', b.dataset.m === metric));
    const box = this.body.querySelector('.heat'), W = box.clientWidth, H = box.clientHeight;
    const rects = squarify(items.map(i => ({...i, v:Math.sqrt(i.q)})), 0, 0, W, H);
    const col = v => { const lim = metric === 'ch' ? 8 : 0.05; const t = Math.max(-1, Math.min(1, v / lim)); const a = 0.18 + Math.abs(t) * 0.72;
      return metric === 'f' && Math.abs(v - 0.01) < 0.002 ? 'rgba(125,138,156,.35)' : t >= 0 ? `rgba(91,156,246,${a})` : `rgba(240,97,109,${a})` };
    box.innerHTML = rects.map(r => { const big = r.w > 70 && r.h > 38;
      return `<div class="tile" data-s="${esc(r.s)}" style="left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px;background:${col(metric === 'ch' ? r.ch : r.f)}" title="${esc(r.s)} ${LC.fmtPct(r.ch)} · 펀딩 ${r.f.toFixed(4)}%">
        ${r.w > 34 && r.h > 18 ? `<b>${esc(r.s.replace(/USDT$/,''))}</b>` : ''}${big ? `<span class="num">${metric === 'ch' ? LC.fmtPct(r.ch) : r.f.toFixed(4) + '%'}</span>` : ''}</div>` }).join('');
  },

  /* RSI 히트맵: 선물 거래대금 상위 60개의 RSI(14)를 한 판에. 70 이상은 과매수(빨강), 30 이하는 과매도(파랑). 세로 막대는 한 봉 전에서 지금까지 움직인 만큼 */
  rsiLoad(tf){ const C = this.rsiC = this.rsiC || {}, d = C[tf], ttl = { '15m': 6e4, '1h': 12e4, '4h': 3e5, '1d': 6e5 }[tf] || 12e4;
    if(d && Date.now() - d.at < ttl) return Promise.resolve(d); if(this.rsiBusy && this.rsiBusy.tf === tf) return this.rsiBusy.p;
    const p = (async () => { const tk = await getJSON(`${LC.EP.futures.rest}/ticker/24hr`), inf = LC.app.info.futures, out = [];
      const top = tk.filter(x => x.symbol.endsWith('USDT') && (!inf || inf[x.symbol])).sort((a, b) => b.quoteVolume - a.quoteVolume).slice(0, 60);
      for(let i = 0; i < top.length; i += 10){
        out.push(...(await Promise.all(top.slice(i, i + 10).map(async (x, j) => { try{ const k = await getJSON(`${LC.EP.futures.rest}/klines?symbol=${x.symbol}&interval=${tf}&limit=120`), R = rsiOf(k.map(r => +r[4]));
          return R && { s: x.symbol, r: R.now, r1: R.prev, ch: +x.priceChangePercent, rank: i + j } }catch(e){ return null } }))).filter(Boolean));
        this.rsiProg = `${Math.min(top.length, i + 10)}/${top.length}`; if(this.tab === 'rsi' && !C[tf]){ const st = this.body.querySelector('.rsi-st'); if(st) st.textContent = `RSI 계산 중 ${this.rsiProg}` } }
      if(!out.length) throw new Error('봉을 하나도 받지 못했어요');
      return (C[tf] = { at: Date.now(), list: out }) })().finally(() => { this.rsiBusy = null });
    this.rsiBusy = { tf, p }; return p },
  async rsi(){
    const tf = LC.store.get('rsiTf', '1h');
    if(!this.body.querySelector('.rsi')){
      this.body.innerHTML = `<div class="heat-ctl"><div class="seg rsi-tf">${RSI_TF.map(([k, n]) => `<button data-tf="${k}">${n}</button>`).join('')}</div><span class="muted rsi-st">선물 거래대금 상위 60개 · RSI(14) · 지금 봉 포함 · 점을 누르면 차트</span></div><div class="rsi-sum"></div><div class="rsi"></div>`;
      this.body.querySelector('.rsi-tf').onclick = e => { const b = e.target.closest('[data-tf]'); if(b){ LC.store.set('rsiTf', b.dataset.tf); this.body.querySelector('.rsi').innerHTML = LC.skel(6); this.rsi().catch(() => {}) } };
      this.body.onclick = e => { const t = e.target.closest('.rsi [data-s], .rsi-sum [data-s]'); if(t) this.goto(t.dataset.s) };
      this.body.querySelector('.rsi').innerHTML = LC.skel(6);
    }
    this.body.querySelectorAll('.rsi-tf button').forEach(b => b.classList.toggle('on', b.dataset.tf === tf));
    const d = await this.rsiLoad(tf); if(this.tab !== 'rsi' || LC.store.get('rsiTf', '1h') !== tf) return;
    const L = d.list, box = this.body.querySelector('.rsi'), W = Math.max(300, box.clientWidth || 600), H = Math.round(Math.max(300, Math.min(520, W < 560 ? W * 1.2 : W * 0.52)));
    const lo = Math.max(0, Math.min(20, Math.floor(Math.min(...L.map(x => Math.min(x.r, x.r1))) / 5) * 5 - 5)), hi = Math.min(100, Math.max(80, Math.ceil(Math.max(...L.map(x => Math.max(x.r, x.r1))) / 5) * 5 + 5));
    const pl = 30, pr = 8, pt = 8, pb = 8, y = v => pt + (hi - v) / (hi - lo) * (H - pt - pb), x = i => pl + (i + 0.5) * (W - pl - pr) / L.length;
    const zone = v => v >= 70 ? 'ob' : v >= 60 ? 'st' : v > 40 ? 'nu' : v > 30 ? 'wk' : 'os', avg = L.reduce((a, b) => a + b.r, 0) / L.length, nm = s => s.replace(/^1000/, '').replace(/USDT$/, '');
    const cnt = { ob: 0, st: 0, nu: 0, wk: 0, os: 0 }; L.forEach(c => cnt[zone(c.r)]++);
    const ext = (f, srt) => L.filter(f).sort(srt).slice(0, 8).map(c => `<button class="rsi-c ${zone(c.r)}" data-s="${esc(c.s)}">${esc(nm(c.s))} <b>${c.r.toFixed(0)}</b></button>`).join('');
    this.body.querySelector('.rsi-st').textContent = `선물 거래대금 상위 ${L.length}개 · RSI(14) · ${RSI_TF.find(t => t[0] === tf)[1]}봉 · 지금 봉 포함 · 점을 누르면 차트`;
    this.body.querySelector('.rsi-sum').innerHTML = `<div class="rsi-cnt"><span class="ob">과매수(70↑) ${cnt.ob}</span><span class="st">강세 ${cnt.st}</span><span class="nu">중립 ${cnt.nu}</span><span class="wk">약세 ${cnt.wk}</span><span class="os">과매도(30↓) ${cnt.os}</span><span class="dim">평균 ${avg.toFixed(1)}</span></div>`
      + (cnt.ob ? `<div class="rsi-ext"><span class="dim">과매수</span>${ext(c => c.r >= 70, (a, b) => b.r - a.r)}</div>` : '') + (cnt.os ? `<div class="rsi-ext"><span class="dim">과매도</span>${ext(c => c.r <= 30, (a, b) => a.r - b.r)}</div>` : '');
    const band = (a, b, cls) => { const A = Math.min(hi, Math.max(lo, a)), B = Math.min(hi, Math.max(lo, b)); return B > A ? `<rect class="${cls}" x="${pl}" y="${y(B).toFixed(1)}" width="${W - pl - pr}" height="${(y(A) - y(B)).toFixed(1)}"/>` : '' };
    const gl = v => v > lo && v < hi ? `<line class="g${v === 50 ? ' mid' : ''}" x1="${pl}" x2="${W - pr}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text class="ax" x="${pl - 4}" y="${(y(v) + 3).toFixed(1)}">${v}</text>` : '';
    /* 이름표: BTC·ETH와 많이 치우친 코인부터 붙이고, 이미 붙은 이름표와 겹치면 건너뛰어요 (점에 손을 대면 이름이 떠요) */
    const big = c => /^(BTC|ETH)USDT$/.test(c.s), placed = [], lab = new Set();
    L.map((c, i) => ({ c, i })).filter(({ c }) => c.r >= 60 || c.r <= 40 || big(c)).sort((a, b) => big(b.c) - big(a.c) || Math.abs(b.c.r - 50) - Math.abs(a.c.r - 50)).forEach(({ c, i }) => {
      const w = nm(c.s).length * 6.2 + 4, cx = x(i), cy = y(c.r) + (c.r >= 50 ? -12 : 8), bx = [cx - w / 2, cy - 6, cx + w / 2, cy + 6];
      if(!placed.some(b => bx[2] > b[0] && bx[0] < b[2] && bx[3] > b[1] && bx[1] < b[3])){ placed.push(bx); lab.add(c.s) } });
    const lbl = c => lab.has(c.s);
    box.innerHTML = `<svg class="rsi-svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${band(70, 100, 'zob')}${band(0, 30, 'zos')}${[30, 50, 70].map(gl).join('')}
      <line class="avg" x1="${pl}" x2="${W - pr}" y1="${y(avg).toFixed(1)}" y2="${y(avg).toFixed(1)}"/><text class="avgt" x="${W - pr - 2}" y="${(y(avg) - 4).toFixed(1)}">평균 ${avg.toFixed(1)}</text>
      ${L.map((c, i) => { const X = x(i).toFixed(1), Y = y(c.r).toFixed(1), z = zone(c.r);
        return `<g class="pt ${z}" data-s="${esc(c.s)}"><title>${esc(nm(c.s))} RSI ${c.r.toFixed(1)} (한 봉 전 ${c.r1.toFixed(1)}) · 24시간 ${LC.fmtPct(c.ch)}</title><line class="tail" x1="${X}" x2="${X}" y1="${y(c.r1).toFixed(1)}" y2="${Y}"/><circle cx="${X}" cy="${Y}" r="${W < 480 ? 3.6 : 4.6}"/>${lbl(c) ? `<text x="${X}" y="${(+Y + (c.r >= 50 ? -7 : 13)).toFixed(1)}">${esc(nm(c.s))}</text>` : ''}</g>` }).join('')}</svg>`;
  },

  /* 펀딩·OI 흐름: 가격과 미결제약정이 함께 어떻게 움직였는지 */
  async flow(){
    const [tk, pi] = await Promise.all([getJSON(`${LC.EP.futures.rest}/ticker/24hr`), getJSON(`${LC.EP.futures.rest}/premiumIndex`)]);
    const fund = Object.fromEntries(pi.map(x => [x.symbol, +x.lastFundingRate * 100]));
    const inf = LC.app.info.futures;
    const top = tk.filter(x => x.symbol.endsWith('USDT') && (!inf || inf[x.symbol])).sort((a, b) => b.quoteVolume - a.quoteVolume).slice(0, 30);
    const rows = [];
    for(let i = 0; i < top.length; i += 6){
      const part = await Promise.all(top.slice(i, i+6).map(async x => {
        const [oi, ls] = await Promise.all([getJSON(`${LC.EP.futures.data}/openInterestHist?symbol=${x.symbol}&period=1h&limit=25`).catch(() => []),
                                            getJSON(`${LC.EP.futures.data}/globalLongShortAccountRatio?symbol=${x.symbol}&period=1h&limit=1`).catch(() => [])]);
        const n = oi.length, cur = n ? +oi[n-1].sumOpenInterestValue : 0;
        const ch = k => n > k ? (+oi[n-1].sumOpenInterest / +oi[n-1-k].sumOpenInterest - 1) * 100 : null;   /* 늘고 준 것은 계약 수로: 달러로 세면 가격이 움직인 만큼이 섞여서 해석이 뒤집혀요 */
        return { s:x.symbol, p:+x.lastPrice, pc:+x.priceChangePercent, f:fund[x.symbol], oi:cur, oi1:ch(1), oi24:ch(24), ls: ls[0] ? +ls[0].longShortRatio : null };
      }));
      rows.push(...part); if(this.tab !== 'flow') return;
    }
    const tag = r => r.oi24 == null ? '' : r.pc >= 0 && r.oi24 >= 0 ? '<span class="tag up">롱 유입</span>' : r.pc < 0 && r.oi24 >= 0 ? '<span class="tag down">숏 유입</span>' : r.pc >= 0 ? '<span class="tag">숏 정리</span>' : '<span class="tag">롱 정리</span>';
    const pc = v => v == null ? '-' : `<span class="${v >= 0 ? 'up' : 'down'}">${LC.fmtPct(v)}</span>`;
    this.body.innerHTML = `<p class="muted">선물 거래대금 상위 30개. 가격과 미결제약정(OI)이 같이 오르면 새 롱 돈이, 가격이 내리는데 OI가 늘면 새 숏 돈이 들어온 걸로 봐요. OI가 늘고 준 것은 달러가 아니라 계약 수로 세요. 1분마다 새로 고쳐요.</p>
      <div class="scroll"><table class="tbl"><thead><tr><th>종목</th><th class="tl">해석</th><th>가격</th><th>24h</th><th>펀딩비</th><th>OI</th><th>OI 1h</th><th>OI 24h</th><th>롱/숏 계정</th></tr></thead>
      <tbody>${rows.map(r => `<tr data-s="${esc(r.s)}"><td><b>${esc(r.s.replace(/USDT$/,''))}</b></td><td class="tl">${tag(r)}</td><td class="num">${LC.fmtPx(r.p)}</td><td class="num">${pc(r.pc)}</td>
        <td class="num ${r.f > 0.01 ? 'up' : r.f < 0 ? 'down' : ''}">${r.f != null ? r.f.toFixed(4) + '%' : '-'}</td><td class="num">$${LC.fmtBig(r.oi)}</td><td class="num">${pc(r.oi1)}</td><td class="num">${pc(r.oi24)}</td>
        <td class="num">${r.ls != null ? r.ls.toFixed(2) : '-'}</td></tr>`).join('')}</tbody></table></div>`;
    this.body.querySelector('tbody').onclick = e => { const tr = e.target.closest('tr'); if(tr) this.goto(tr.dataset.s) };
  },

  /* 시장 온도 + 공포·탐욕 */
  async temp(){
    const t = await M.measureTemp();
    if(!this.fng || Date.now() - this.fngAt > 6e5){ try{ this.fng = (await getJSON('https://api.alternative.me/fng/?limit=60')).data.reverse(); this.fngAt = Date.now() }catch(e){} }
    if(this.tab !== 'temp') return;
    const f = this.fng ? this.fng[this.fng.length-1] : null;
    const KO = {'Extreme Fear':'극단적 공포','Fear':'공포','Neutral':'중립','Greed':'탐욕','Extreme Greed':'극단적 탐욕'};
    this.body.innerHTML = `<div class="temp-grid">
      <div class="card"><h4>시장 온도 · BTC</h4><div class="gauge"><b class="num" style="color:${t.color}">${t.label}</b><span class="num">${t.score.toFixed(2)}배</span></div>
        <p class="muted">최근 3분을 앞 1시간 평소(3분 평균)와 견줘요.</p>
        <div class="bars">${[['체결 수', t.trades],['거래량', t.vol],['움직임(고저폭)', t.range]].map(([n, v]) => `<div class="bar-row"><span>${n}</span><div class="bar"><i style="width:${Math.min(100, v/3*100)}%;background:${v >= 2 ? 'var(--down)' : v >= 1.2 ? 'var(--accent)' : 'var(--blue)'}"></i></div><b class="num">${v.toFixed(2)}배</b></div>`).join('')}</div></div>
      <div class="card"><h4>공포·탐욕 지수</h4>${f ? `<div class="gauge"><b class="num" style="color:${+f.value < 25 ? 'var(--down)' : +f.value > 75 ? 'var(--up)' : 'var(--accent)'}">${f.value}</b><span>${KO[f.value_classification] || LC.esc(f.value_classification)}</span></div>
        <svg class="spark" viewBox="0 0 300 70" preserveAspectRatio="none">${spark(this.fng.map(x => +x.value), 300, 70)}</svg><p class="muted">최근 60일 · 0 = 극단적 공포, 100 = 극단적 탐욕 · 자료: alternative.me</p>` : '<p class="muted">지수를 못 불러왔어요</p>'}</div></div>`;
  },
  async measureTemp(){
    const k = await getJSON(`${LC.EP.futures.rest}/klines?symbol=BTCUSDT&interval=1m&limit=64`); k.pop();
    const last = k.slice(-3), prev = k.slice(-63, -3);
    const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
    const ratio = f => (sum(last, f)) / (sum(prev, f) / 20 || 1);
    const trades = ratio(x => +x[8]), vol = ratio(x => +x[5]), range = (Math.max(...last.map(x => +x[2])) - Math.min(...last.map(x => +x[3]))) / (sum(prev, x => +x[2] - +x[3]) / 60 * 3 || 1);
    const score = (trades + vol + range) / 3;
    const [label, color] = score < 0.7 ? ['조용', 'var(--blue)'] : score < 1.3 ? ['보통', 'var(--ink)'] : score < 2.2 ? ['활발', 'var(--accent)'] : ['과열', 'var(--down)'];
    return { trades, vol, range, score, label, color };
  }
};

function squarify(items, x, y, w, h){
  const out = []; const total = items.reduce((s, i) => s + i.v, 0); if(!total) return out;
  const scale = w * h / total; let rest = items.map(i => ({...i, a: i.v * scale}));
  while(rest.length){
    const short = Math.min(w, h); let row = [rest[0]], best = worst(row, short);
    for(let i = 1; i < rest.length; i++){ const r = [...row, rest[i]], wv = worst(r, short); if(wv > best) break; row = r; best = wv }
    const sum = row.reduce((s, i) => s + i.a, 0), thick = sum / short;
    let off = 0; row.forEach(i => { const len = i.a / thick;
      if(w >= h) out.push({...i, x:Math.round(x), y:Math.round(y + off), w:Math.round(thick) - 2, h:Math.round(len) - 2});
      else out.push({...i, x:Math.round(x + off), y:Math.round(y), w:Math.round(len) - 2, h:Math.round(thick) - 2}); off += len });
    if(w >= h){ x += thick; w -= thick } else { y += thick; h -= thick }
    rest = rest.slice(row.length);
  }
  return out;
  function worst(r, s){ const sum = r.reduce((a, i) => a + i.a, 0), mx = Math.max(...r.map(i => i.a)), mn = Math.min(...r.map(i => i.a)); return Math.max(s*s*mx/(sum*sum), sum*sum/(s*s*mn)) }
}
function spark(vals, W, H){
  const n = vals.length; if(n < 2) return ''; const pts = vals.map((v, i) => `${(i/(n-1)*W).toFixed(1)},${(H - v/100*H).toFixed(1)}`).join(' ');
  return `<line x1="0" x2="${W}" y1="${H/2}" y2="${H/2}" stroke="rgba(255,255,255,0.1)"/><polyline points="${pts}" fill="none" stroke="#f0b90b" stroke-width="2" vector-effect="non-scaling-stroke"/>`;
}

/* 헤더의 작은 시장 온도 표시 (1분마다) */
async function headerTemp(){
  try{ const t = await M.measureTemp(); const el = $('hTemp'); if(el){ el.innerHTML = `시장 온도 <b style="color:${t.color}">${t.label}</b>`; el.title = `BTC 최근 3분 ÷ 앞 1시간 평소 · 체결 ${t.trades.toFixed(2)}배 · 거래량 ${t.vol.toFixed(2)}배 · 움직임 ${t.range.toFixed(2)}배` } }catch(e){}
}
window.addEventListener('DOMContentLoaded', () => { headerTemp(); setInterval(headerTemp, 60000) });
LC.headerTemp = headerTemp;
})();
