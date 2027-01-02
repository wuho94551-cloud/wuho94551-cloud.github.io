/* 가리고 연습하기: 스캐너의 지난 신호가 난 순간을, 코인 이름 · 날짜 · 가격을 가린 채로 보여 주고 롱 · 숏 · 패스를 골라 봐요. 고르면 그 뒤 봉이 이어지고, 끝나면 무슨 코인의 언제였는지와 규칙이 간 방향을 알려 줘요.
   문제는 규칙 성적의 지난 거래 목록(js/sighist.js가 받는 rules-trades.json)에서 뽑아요. 롱 신호와 숏 신호를 반반, 그 안에서는 스캐너를 고르게 골라요 (신호가 많은 스캐너 하나가 문제를 다 차지하면 한쪽만 찍어도 맞아서요).
   채점: 마지막 봉 종가에 들어가서 손절은 1R(그 신호의 손절 폭), 익절은 2R. 한 봉에서 둘 다 닿으면 손절로 치고, 100봉 안에 안 끝나면 그때 종가로 정리해요. 왕복 수수료를 빼요.
   규칙의 결과는 그 규칙의 익절 · 손절대로 한 것이라, 같은 방향이어도 내 결과와 다를 수 있어요 */
(() => {
const { esc, store } = LC, H = LC.sigHist, PRE = 260, POST = 100, TP = 2, KEEP = 400, UPC = '#5b9cf6', DNC = '#f0616d';
const TFN = { '5m':'5분봉', '15m':'15분봉', '1h':'1시간봉', '4h':'4시간봉', '1d':'일봉' }, TFS = [['', '전체'], ['1d', '일봉'], ['4h', '4시간'], ['1h', '1시간'], ['m', '분봉']];
const sR = (r, n = 1) => (r >= 0 ? '+' : '−') + Math.abs(r).toFixed(n) + 'R', cls = r => r > 0 ? 'up' : 'down', sideT = d => d > 0 ? '<b class="up">▲ 롱</b>' : '<b class="down">▼ 숏</b>';
const day = t => new Date(t * 1000).toLocaleString('ko-KR', { timeZone:'Asia/Seoul', hour12:false, year:'numeric', month:'long', day:'numeric', hour:'2-digit', minute:'2-digit' });
const key = x => `${x.src}|${x.s}|${x.t0}`, sure = x => LC.evid.atOf(LC.evid.famOf(x.src, '', x.nm), x.tf, x.t0), secOf = tf => LC.TFMS[tf] / 1000, pickOf = A => A[Math.floor(Math.random() * A.length)];

/* B = 봉들, n = 마지막으로 보인 봉. d 방향으로 들어갔을 때 { k 몇 봉 뒤, R, why } */
const grade = (B, n, d, rk, fee) => { const e = B[n].close, sl = e - d * rk, tp = e + d * rk * TP, cost = fee / 100 * e / rk, end = Math.min(B.length - 1, n + POST);
  for(let i = n + 1; i <= end; i++){ const b = B[i]; if(d > 0 ? b.low <= sl : b.high >= sl) return { k: i - n, R: -1 - cost, why: '손절' }; if(d > 0 ? b.high >= tp : b.low <= tp) return { k: i - n, R: TP - cost, why: '익절' } }
  return { k: end - n, R: (B[end].close - e) * d / rk - cost, why: `${end - n}봉이 지나 정리` } };

const D = LC.drill = {
  TP, POST, grade, cfg: Object.assign({ tf: '' }, store.get('drillCfg', {})), run: 0,
  /* 기록 한 줄 = { k 문제, a 내가 고른 것(1 롱 · -1 숏 · 0 패스), R 내 결과, d 규칙 방향, r 규칙 결과 } */
  log: () => { const L = store.get('drillLog', []); return Array.isArray(L) ? L : [] },
  /* 문제로 쓸 수 있는 지난 신호: 뒤에 이어질 봉이 다 나온 것만 */
  pool(){ const now = Date.now() / 1000, tf = this.cfg.tf, out = { 1: {}, '-1': {} }; if(!H.T) return out;
    Object.keys(H.T.src).filter(id => id !== 'pick').forEach(id => H.list(id).forEach(x => { if(!(x.rk > 0 && x.e > 0) || (tf && (tf === 'm' ? !/m$/.test(x.tf) : x.tf !== tf)) || sure(x) + POST * secOf(x.tf) > now) return; (out[x.d][id] = out[x.d][id] || []).push(x) })); return out },
  next(){ const P = this.P || (this.P = this.pool()), seen = new Set(this.log().map(x => x.k)), sides = [1, -1].filter(d => Object.keys(P[d]).length); if(!sides.length) return null;
    for(let i = 0; i < 40; i++){ const S = P[pickOf(sides)], x = pickOf(S[pickOf(Object.keys(S))]); if(!seen.has(key(x)) || i > 30) return x } return null },
  async bars(x){ const s = secOf(x.tf), at = Math.floor(sure(x) / s) * s, r = await LC.getJSON(`${LC.EP.futures.rest}/klines?symbol=${x.s}&interval=${x.tf}&limit=${PRE + POST}&startTime=${(at - PRE * s) * 1000}&endTime=${(at + POST * s) * 1000 - 1}`, undefined, 1);
    const B = r.map(k => ({ time: k[0] / 1000, open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] })), n = B.filter(b => b.time + s <= at).length - 1; return n >= 80 && B.length > n + 5 ? { x, B, n } : null },
  /* 다음 문제를 미리 받아 둬요. 앞 봉이 모자라거나 못 받은 코인은 다른 문제로 */
  ahead(){ if(!this.nx) this.nx = (async () => { for(let i = 0; i < 6; i++){ const x = this.next(); if(!x) return null; try{ const q = await this.bars(x); if(q) return q }catch(e){ if(LC.netCool && LC.netCool('fapi.binance.com')) break } } throw new Error('봉을 받지 못했어요') })(); this.nx.catch(() => {}); return this.nx },
  async ready(){ if(!H.S) await H.load(); return !!(await H.trades()) },

  open(){ const run = ++this.run; this.P = null; this.nx = null; this.q = null;
    LC.modal('가리고 연습하기', `<div class="dr"><div class="dr-top"><div class="seg dr-tf" role="group" aria-label="시간봉">${TFS.map(([k, t]) => `<button data-tf="${k}">${t}</button>`).join('')}</div><span class="dr-sum num"></span></div>
      <div class="dr-c"><div class="dr-ch"></div><div class="dr-w"></div></div><div class="dr-b"></div><details class="dr-how"><summary>채점 방법과 기록</summary><div></div></details></div>`, (mb, close) => { this.mb = mb; this.close = close; this.chart();
      mb.querySelector('.dr-tf').onclick = e => { const b = e.target.closest('[data-tf]'); if(!b || b.dataset.tf === this.cfg.tf) return; this.cfg.tf = b.dataset.tf; store.set('drillCfg', this.cfg); this.P = null; this.nx = null; this.ask() };
      mb.querySelector('.dr-b').onclick = e => { const b = e.target.closest('[data-g]'), g = b && b.dataset.g; if(!g) return; if(g === 'next' || g === 'retry') this.ask(); else if(g === 'skip') this.finish(); else if(g === 'see'){ const x = this.q.x; close(); LC.review.open(x) } else this.pick(+g) };
      mb.querySelector('.dr-how').onclick = e => { const b = e.target.closest('[data-clear]'); if(!b) return; if(!b.dataset.sure){ b.dataset.sure = 1; b.textContent = '정말 지울까요? 한 번 더 누르면 지워요'; return } store.set('drillLog', []); this.sum() };
      this.onKey = e => { if(!this.q || e.ctrlKey || e.metaKey || e.altKey) return; const k = { ArrowUp: '1', ArrowDown: '-1', ArrowRight: this.q.a == null ? '0' : this.q.done ? 'next' : 'skip' }[e.key], b = k && mb.querySelector(`[data-g="${k}"]`); if(b){ e.preventDefault(); e.stopPropagation(); b.click() } }; document.addEventListener('keydown', this.onKey, true);
      this.sum(); this.ask() }, 'wide', () => { if(this.run === run) this.run++; clearInterval(this.tm); document.removeEventListener('keydown', this.onKey, true); try{ this.ch.remove() }catch(e){} this.ch = null; this.q = null }) },
  /* 가격은 마지막 봉을 100으로 바꿔 그리고, 시간 눈금은 숨겨요 */
  chart(){ const L = LightweightCharts, lt = document.documentElement.dataset.theme === 'light', line = lt ? 'rgba(0,0,0,.06)' : 'rgba(255,255,255,.045)', c = this.ch = L.createChart(this.mb.querySelector('.dr-ch'), { autoSize: true, layout: { background: { color: 'transparent' }, textColor: '#8b8f98', fontFamily: LC.FONT, fontSize: 11 }, grid: { vertLines: { color: line }, horzLines: { color: line } }, rightPriceScale: { borderVisible: false, scaleMargins: { top: .08, bottom: .2 } }, timeScale: { visible: false, rightOffset: 12 }, crosshair: { mode: L.CrosshairMode.Normal, vertLine: { labelVisible: false } }, localization: { locale: 'ko-KR' } });
    this.cs = c.addSeries(L.CandlestickSeries, { upColor: UPC, downColor: DNC, borderVisible: false, wickUpColor: UPC, wickDownColor: DNC, priceLineVisible: false, lastValueVisible: false });
    this.vs = c.addSeries(L.HistogramSeries, { priceScaleId: 'v', priceFormat: { type: 'volume' }, priceLineVisible: false, lastValueVisible: false }); c.priceScale('v').applyOptions({ scaleMargins: { top: .86, bottom: 0 } });
    this.ms = [[20, '#e0b04a'], [60, '#b56ad8'], [120, '#3aa99f']].map(([n, color]) => ({ n, s: c.addSeries(L.LineSeries, { color, lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }) })); this.pl = [] },
  paint(){ const { B, n, at, k } = this.q, V = B.slice(0, at + 1); this.cs.setData(V.map((b, i) => ({ time: (i + 1) * 3600, open: b.open * k, high: b.high * k, low: b.low * k, close: b.close * k }))); this.vs.setData(V.map((b, i) => ({ time: (i + 1) * 3600, value: b.volume, color: (b.close >= b.open ? UPC : DNC) + '55' })));
    this.ms.forEach(m => { let s = 0; const out = []; V.forEach((b, i) => { s += b.close; if(i >= m.n) s -= V[i - m.n].close; if(i >= m.n - 1) out.push({ time: (i + 1) * 3600, value: s / m.n * k }) }); m.s.setData(out) }) },
  view(){ const { n, at } = this.q, w = this.mb.clientWidth < 560 ? 75 : 130; this.ch.timeScale().setVisibleLogicalRange({ from: n - w, to: Math.max(n + w * .2, at + 6) }) },

  async ask(){ const run = this.run, W = this.mb.querySelector('.dr-w'), B = this.mb.querySelector('.dr-b'), tok = this.tok = {}; clearInterval(this.tm); this.q = null; this.pl.forEach(l => this.cs.removePriceLine(l)); this.pl = []; this.mb.querySelectorAll('[data-tf]').forEach(b => { const on = b.dataset.tf === this.cfg.tf; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on) });
    W.hidden = false; W.textContent = '문제를 고르는 중이에요…'; B.innerHTML = ''; const live = () => this.run === run && this.tok === tok, fail = t => { W.textContent = t; B.innerHTML = '<button class="btn" data-g="retry">다시 해 보기</button>' };
    try{ if(!(await this.ready())){ if(live()) fail('지난 신호 목록을 받지 못했어요. 잠시 뒤 다시 해 주세요.'); return } if(!live()) return; const q = await this.ahead(); if(!live()) return; this.nx = null; if(!q) return fail('이 시간봉에는 낼 문제가 없어요. 위에서 다른 시간봉을 골라 주세요.');
      this.q = { ...q, at: q.n, k: 100 / q.B[q.n].close, a: null, done: false }; this.paint(); this.view(); W.hidden = true;
      B.innerHTML = `<div class="dr-q"><b>여기서 어떻게 할까요?</b> <span class="dim">${TFN[q.x.tf]} · 손절 ${(q.x.rk / q.B[q.n].close * 100).toFixed(1)}% · 익절은 그 두 배</span></div><div class="dr-g"><button data-g="1" class="up" title="키보드 ↑">▲ 롱</button><button data-g="0" title="키보드 →">패스</button><button data-g="-1" class="down" title="키보드 ↓">▼ 숏</button></div>`; this.ahead()
    }catch(e){ if(live()){ this.nx = null; fail('봉을 받지 못했어요. 잠시 뒤 다시 해 주세요.') } } },
  pick(a){ const q = this.q; if(!q || q.a != null) return; q.a = a; const fee = (H.S && H.S.fee) || .1; q.g = grade(q.B, q.n, a || q.x.d, q.x.rk, fee); q.end = a ? q.n + q.g.k : Math.min(q.B.length - 1, q.n + POST);
    if(a){ const e = q.B[q.n].close * q.k, r = q.x.rk * q.k, ln = (price, color, title) => this.pl.push(this.cs.createPriceLine({ price, color, lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title })); ln(e, '#9aa4b2', '진입'); ln(e - a * r, DNC, '손절'); ln(e + a * r * TP, UPC, '익절') }
    store.set('drillLog', [{ k: key(q.x), a, R: a ? +q.g.R.toFixed(3) : 0, d: q.x.d, r: q.x.R }, ...this.log()].slice(0, KEEP));
    this.mb.querySelector('.dr-b').innerHTML = `<div class="dr-q"><b>${a ? sideT(a) + ' 으로 들어갔어요' : '패스했어요'}</b> <span class="dim">그 뒤를 보는 중…</span></div><div class="dr-g"><button data-g="skip">바로 결과 보기</button></div>`;
    const step = Math.max(1, Math.ceil((q.end - q.n) / 50)); this.tm = setInterval(() => { q.at = Math.min(q.end, q.at + step); this.paint(); this.view(); if(q.at >= q.end) this.finish() }, 70) },
  finish(){ const q = this.q; if(!q || q.a == null || q.done) return; clearInterval(this.tm); q.done = true; q.at = q.end; this.paint(); this.view(); const x = q.x, z = LC.nowSig.srcOf(x.src), same = q.a && q.a === x.d;
    this.mb.querySelector('.dr-b').innerHTML = `<div class="dr-r">${q.a ? `<b class="dr-R ${cls(q.g.R)}">${sR(q.g.R)}</b><span>${esc(q.g.why)} · ${q.g.k}봉 뒤</span>` : '<b class="dr-R">패스</b><span>기록에는 남지만 승률에는 넣지 않아요</span>'}</div>
      <div class="dr-x"><b>${esc(LC.assets.base(x.s))}</b> ${TFN[x.tf]} · ${day(sure(x))}<br>${esc(z ? z.n : '')} 스캐너의 ${sideT(x.d)} 신호${x.nm && !/^[롱숏]$/.test(x.nm) ? ` <span class="dim">(${esc(x.nm)})</span>` : ''} · 규칙대로 했다면 <b class="${cls(x.R)}">${sR(x.R)}</b>${q.a ? ` · <span class="dim">${same ? '규칙과 같은 방향' : '규칙과 반대 방향'}</span>` : ''}</div>
      <div class="dr-g"><button data-g="see" title="이 창을 닫고 진짜 차트에서 지표와 함께 한 봉씩 봐요">차트에서 복기</button><button data-g="next" class="on" title="키보드 →">다음 문제</button></div>`; this.sum() },
  /* 지금까지: 내 결과와, 같은 문제를 규칙대로 했을 때 */
  stats(L = this.log()){ const M = L.filter(x => x.a), avg = (A, f) => A.length ? A.reduce((s, x) => s + f(x), 0) / A.length : 0, P = L.filter(x => !x.a); return { n: L.length, m: M.length, w: M.filter(x => x.R > 0).length, avg: avg(M, x => x.R), rule: avg(M, x => x.r), same: M.filter(x => x.a === x.d).length, p: P.length, pass: avg(P, x => x.r) } },
  sum(){ const s = this.stats(), pc = (a, b) => Math.round(a / b * 100) + '%', el = this.mb.querySelector('.dr-sum'); el.innerHTML = s.m ? `${s.m}번 · 승률 ${pc(s.w, s.m)} · 회당 <b class="${cls(s.avg)}">${sR(s.avg, 2)}</b>` : '아직 기록이 없어요';
    this.mb.querySelector('.dr-how div').innerHTML = `<p>마지막 봉의 종가에 들어가요. 손절은 그 신호의 손절 폭(1R), 익절은 그 두 배(2R)예요. 한 봉에서 둘 다 닿으면 손절로 치고, ${POST}봉 안에 안 끝나면 그때 종가로 정리해요. 왕복 수수료 ${(H.S && H.S.fee) || .1}%를 빼요. 승률이 36% 안팎은 돼야 본전이에요.</p>
      ${s.n ? `<p>규칙과 같은 방향을 고른 것 ${s.m ? pc(s.same, s.m) : '-'} · 내가 들어간 문제를 규칙대로 했다면 회당 ${s.m ? sR(s.rule, 2) : '-'}${s.p ? ` · 패스한 ${s.p}문제는 규칙대로 했다면 회당 ${sR(s.pass, 2)}` : ''}</p>` : ''}
      <p class="dim">롱 신호와 숏 신호가 반반 나와요. 모두 규칙이 신호를 낸 순간이라 아무 때나 들어가는 연습은 아니에요. 서른 번은 넘어야 우연이 줄어요. 지난 일이라 앞으로의 성적을 뜻하지도 않아요.${s.n ? ' <button class="lnk" data-clear>기록 지우기</button>' : ''}</p>` }
};
})();
