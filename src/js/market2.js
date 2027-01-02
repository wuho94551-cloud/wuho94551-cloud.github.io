/* 시장 자료 창에 더하는 탭: 알트 미결제 비중 · 스테이블코인 · 반감기 주기 · 월별 수익률 · 폴리마켓 */
(() => {
const { esc, getJSON } = LC, M = LC.market;
M.TABS.push(['oish', '알트 미결제 비중'], ['stable', '스테이블코인'], ['halv', '반감기 주기'], ['season', '월별 수익률'], ['poly', '폴리마켓']);
Object.assign(M.EVERY, { oish: 5 * 6e4, stable: 30 * 6e4, halv: 10 * 6e4, season: 10 * 6e4, poly: 6e4 });

/* 받은 자료는 잠깐 기억하고 이 기기에도 둬요 (창을 다시 열면 바로 보여요). 새로 받기를 실패하면 지난 값을 써요 */
const MEM = {};
async function cached(key, ms, fn){
  let m = MEM[key]; if(m && Date.now() - m.t < ms) return m.v;
  if(!m){ try{ const d = await LC.idb.get('mk2:' + key); if(d && d.v != null){ m = MEM[key] = d; if(Date.now() - d.t < ms) return d.v } }catch(e){} }
  try{ const v = await fn(); MEM[key] = { t: Date.now(), v }; LC.idb.set('mk2:' + key, MEM[key]).catch(() => {}); return v }catch(e){ if(m) return m.v; throw e } }
const usd = v => '$' + LC.fmtBig(v), sgn = v => (v > 0 ? '+' : v < 0 ? '−' : '') + '$' + LC.fmtBig(Math.abs(v)), cls = v => v > 0 ? 'up' : v < 0 ? 'down' : '';
const pct = (v, d = 1) => v == null || !isFinite(v) ? '-' : `<span class="${cls(v)}">${v > 0 ? '+' : ''}${v.toFixed(d)}%</span>`;
const pp = (v, d = 1) => v == null || !isFinite(v) ? '-' : `<span class="${cls(v)}">${v > 0 ? '+' : ''}${v.toFixed(d)}%p</span>`;
const kst = (ms, f) => { const d = new Date(ms + 9 * 36e5); return f === 'd' ? `${d.getUTCFullYear()}년 ${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일` : `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${LC.pad(d.getUTCHours())}:${LC.pad(d.getUTCMinutes())}` };
const nice = x => { const e = 10 ** Math.floor(Math.log10(x || 1)), f = x / e; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * e };
const width = el => Math.max(280, Math.min(1100, (el && el.clientWidth) || 600) - 4);

/* 작은 SVG 그래프: 선 · 면 · 막대 · 세로 표시. 축 글자는 그대로 크기 (화면 너비로 그려요) */
function svg({ W, H, x0, x1, y0, y1, log, lines = [], areas = [], bars = [], vlines = [], xT = [], yT = [], zero }){
  const L = Math.max(34, 10 + Math.max(0, ...yT.map(([, t]) => String(t).length)) * 6.2), R = 10, T = 10, B = 20, iw = W - L - R, ih = H - T - B, ly = v => log ? Math.log(v) : v;
  const X = x => L + (x - x0) / ((x1 - x0) || 1) * iw, Y = y => T + (1 - (ly(y) - ly(y0)) / ((ly(y1) - ly(y0)) || 1)) * ih, P = ([x, y]) => X(x).toFixed(1) + ',' + Y(y).toFixed(1);
  let s = `<svg class="mk2-svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`;
  yT.forEach(([y, t]) => { const yy = Y(y).toFixed(1); s += `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" class="g"/><text x="${L - 5}" y="${+yy + 3}" class="ax">${t}</text>` });
  if(zero != null) s += `<line x1="${L}" x2="${W - R}" y1="${Y(zero).toFixed(1)}" y2="${Y(zero).toFixed(1)}" class="z"/>`;
  xT.forEach(([x, t]) => { s += `<text x="${X(x).toFixed(1)}" y="${H - 5}" class="ax c">${t}</text>` });
  areas.forEach(a => { s += `<path d="M${a.top.map(P).join('L')}L${a.bot.slice().reverse().map(P).join('L')}Z" fill="${a.color}"/>` });
  const bw = bars.length > 1 ? Math.max(1, (X(bars[1].x) - X(bars[0].x)) * .7) : 6;
  bars.forEach(b => { const ya = Y(Math.max(0, b.v)), yb = Y(Math.min(0, b.v)); s += `<rect x="${(X(b.x) - bw / 2).toFixed(1)}" y="${ya.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, yb - ya).toFixed(1)}" fill="${b.color}"><title>${esc(b.tip || '')}</title></rect>` });
  lines.forEach(l => { if(l.pts.length > 1) s += `<polyline points="${l.pts.map(P).join(' ')}" fill="none" stroke="${l.color}" stroke-width="${l.w || 1.6}"${l.dash ? ` stroke-dasharray="${l.dash}"` : ''}/>` });
  vlines.forEach(v => { const xx = X(v.x).toFixed(1); s += `<line x1="${xx}" x2="${xx}" y1="${T}" y2="${T + ih}" stroke="${v.color}" stroke-dasharray="3 3"/>${v.t ? `<text x="${+xx + 4}" y="${T + 11}" class="ax l" style="fill:${v.color}">${esc(v.t)}</text>` : ''}` });
  return s + '</svg>' }
const legend = items => `<div class="mk2-lg">${items.map(([c, t]) => `<span><i style="background:${c}"></i>${t}</span>`).join('')}</div>`;

/* ── 알트 미결제 비중: 선물 거래대금 상위 30개의 미결제약정(달러)을 BTC · ETH · 나머지로 나눠요 (최근 30일, 4시간마다) ── */
const STABLE = /^(USDC|FDUSD|TUSD|BUSD|DAI|USDP|USDE|PYUSD|USD1|RLUSD)USDT$/;
M.oish = async function(){
  const D = await cached('oish', 10 * 6e4, async () => {
    const tk = await getJSON(`${LC.EP.futures.rest}/ticker/24hr`), top = tk.filter(x => /USDT$/.test(x.symbol) && !STABLE.test(x.symbol)).sort((a, b) => +b.quoteVolume - +a.quoteVolume).slice(0, 30).map(x => x.symbol);
    ['ETHUSDT', 'BTCUSDT'].forEach(s => { if(!top.includes(s)) top.unshift(s) });
    const H = {};
    for(let i = 0; i < top.length; i += 6){ await Promise.all(top.slice(i, i + 6).map(async s => { try{ const r = await getJSON(`${LC.EP.futures.data}/openInterestHist?symbol=${s}&period=4h&limit=180`); if(Array.isArray(r) && r.length) H[s] = r.map(x => [+x.timestamp, +x.sumOpenInterestValue, +x.sumOpenInterest]) }catch(e){} })); if(this.tab !== 'oish') return null }
    if(!H.BTCUSDT) throw new Error('미결제약정 기록을 못 받았어요'); return { H } });
  if(!D || this.tab !== 'oish') return;
  const at = {}; for(const s in D.H) at[s] = new Map(D.H[s]); const syms = Object.keys(at), ts = [...new Set(syms.flatMap(s => D.H[s].map(x => x[0])))].sort((a, b) => a - b);
  const rows = ts.map(t => { let btc = 0, eth = 0, alt = 0, n = 0; for(const s of syms){ const v = at[s].get(t); if(v == null) continue; n++; if(s === 'BTCUSDT') btc += v; else if(s === 'ETHUSDT') eth += v; else alt += v }
    return { t, btc, eth, alt, tot: btc + eth + alt, n } }).filter(r => r.n >= syms.length * .9 && r.tot > 0);
  if(rows.length < 2) throw new Error('기록이 모자라요');
  const L = rows[rows.length - 1], wk = rows[Math.max(0, rows.length - 1 - 42)], sh = (r, k) => r[k] / r.tot * 100;
  const W = width(this.body), x0 = rows[0].t, x1 = L.t, days = [];
  for(let d = Math.ceil(x0 / 864e5) * 864e5; d <= x1; d += 7 * 864e5) days.push([d, kst(d, 's').split(' ')[0]]);
  const S = k => rows.map(r => [r.t, (k === 'btc' ? r.btc : k === 'eth' ? r.btc + r.eth : r.tot) / r.tot * 100]);
  const chart = svg({ W, H: 230, x0, x1, y0: 0, y1: 100, xT: days, yT: [[0, '0%'], [25, '25%'], [50, '50%'], [75, '75%'], [100, '100%']],
    areas: [{ top: S('btc'), bot: rows.map(r => [r.t, 0]), color: 'rgba(247,147,26,.55)' }, { top: S('eth'), bot: S('btc'), color: 'rgba(98,126,234,.55)' }, { top: S('tot'), bot: S('eth'), color: 'rgba(46,196,182,.45)' }] });
  const alts = syms.filter(s => s !== 'BTCUSDT' && s !== 'ETHUSDT').map(s => { const a = D.H[s], [, cur, q] = a[a.length - 1], w = a[Math.max(0, a.length - 1 - 42)][2], d1 = a[Math.max(0, a.length - 1 - 6)][2];   /* 늘고 준 것은 계약 수로 (달러로 세면 가격이 오른 만큼이 섞여요) */
    return { s, cur, ch7: w ? (q / w - 1) * 100 : null, ch1: d1 ? (q / d1 - 1) * 100 : null, sh: cur / L.tot * 100 } }).sort((a, b) => (b.ch7 ?? -1e9) - (a.ch7 ?? -1e9));
  this.body.innerHTML = `<div class="kpis">
      <div><small>BTC 비중</small><b class="num">${sh(L, 'btc').toFixed(1)}%</b> <span class="num">${pp(sh(L, 'btc') - sh(wk, 'btc'))} 7일</span></div>
      <div><small>ETH 비중</small><b class="num">${sh(L, 'eth').toFixed(1)}%</b> <span class="num">${pp(sh(L, 'eth') - sh(wk, 'eth'))} 7일</span></div>
      <div><small>알트 비중 (나머지 ${syms.length - 2}개)</small><b class="num">${sh(L, 'alt').toFixed(1)}%</b> <span class="num">${pp(sh(L, 'alt') - sh(wk, 'alt'))} 7일</span></div>
      <div><small>미결제약정 합계</small><b class="num">${usd(L.tot)}</b> <span class="num">${pct((L.tot / wk.tot - 1) * 100)} 7일</span></div></div>
    ${legend([['#f7931a', 'BTC'], ['#627eea', 'ETH'], ['#2ec4b6', '알트']])}<div class="mk2-ch">${chart}</div>
    <p class="muted">바이낸스 선물 거래대금 상위 ${syms.length}개의 미결제약정(달러)을 4시간마다 나눠 본 비중이에요 (최근 30일). 알트 비중이 빠르게 늘면 알트 쪽에 레버리지가 몰린다는 뜻이라 과열 · 연쇄 청산 위험 신호로 많이 봐요. 아래는 7일 동안 미결제약정이 계약 수로 많이 늘어난 순서예요. 누르면 그 코인 차트로 가요.</p>
    <div class="scroll"><table class="tbl"><thead><tr><th>종목</th><th>미결제약정</th><th>전체 중</th><th>24시간</th><th>7일</th></tr></thead>
    <tbody>${alts.map(r => `<tr data-s="${esc(r.s)}"><td><b>${esc(r.s.replace(/USDT$/, ''))}</b></td><td class="num">${usd(r.cur)}</td><td class="num">${r.sh.toFixed(2)}%</td><td class="num">${pct(r.ch1)}</td><td class="num">${pct(r.ch7)}</td></tr>`).join('')}</tbody></table></div>`;
  this.body.querySelector('tbody').onclick = e => { const tr = e.target.closest('tr'); if(tr) this.goto(tr.dataset.s) } };

/* ── 스테이블코인: 전체 발행량 흐름과 주간 순발행, 큰 스테이블코인별 1일 · 7일 · 30일 변화 (DefiLlama) ── */
const LL = 'https://stablecoins.llama.fi';
M.stable = async function(){
  const [list, hist] = await Promise.all([
    cached('stl', 30 * 6e4, async () => { const d = await getJSON(`${LL}/stablecoins?includePrices=false`), g = (o, k) => (o && +o.peggedUSD) || 0;
      return (d.peggedAssets || []).filter(a => a.pegType === 'peggedUSD').map(a => ({ s: a.symbol, n: a.name, c: g(a.circulating), d1: g(a.circulatingPrevDay), d7: g(a.circulatingPrevWeek), d30: g(a.circulatingPrevMonth) })).filter(a => a.c > 0).sort((a, b) => b.c - a.c).slice(0, 12) }),
    cached('sth', 3 * 36e5, async () => { const d = await getJSON(`${LL}/stablecoincharts/all`); return d.slice(-420).map(x => [+x.date * 1000, Object.values(x.totalCirculatingUSD || {}).reduce((a, b) => a + (+b || 0), 0)]).filter(x => x[1] > 0) })]);
  if(this.tab !== 'stable') return; if(hist.length < 40) throw new Error('발행량 기록이 모자라요');
  const H = hist.slice(-366), L = H[H.length - 1], ago = n => H[Math.max(0, H.length - 1 - n)][1], W = width(this.body);
  const lo = Math.min(...H.map(x => x[1])), hi = Math.max(...H.map(x => x[1])), pad = (hi - lo) * .08 || hi * .01, months = [];
  for(let i = 0; i < H.length; i++){ const d = new Date(H[i][0] + 9 * 36e5); if(d.getUTCDate() === 1 && (d.getUTCMonth() % 2 === 0)) months.push([H[i][0], `${String(d.getUTCFullYear()).slice(2)}.${d.getUTCMonth() + 1}`]) }
  const yt = []; { const st = nice((hi - lo + 2 * pad) / 4); for(let y = Math.ceil((lo - pad) / st) * st; y <= hi + pad; y += st) yt.push([y, '$' + LC.fmtBig(y)]) }
  const c1 = svg({ W, H: 190, x0: H[0][0], x1: L[0], y0: lo - pad, y1: hi + pad, xT: months, yT: yt, lines: [{ pts: H, color: '#2ec4b6', w: 2 }] });
  /* 주간 순발행: 7일마다 끊어 그 주에 늘거나 준 양 */
  const wk = []; for(let i = H.length - 1; i - 7 >= 0 && wk.length < 52; i -= 7) wk.unshift({ x: H[i][0], v: H[i][1] - H[i - 7][1] });
  const mx = Math.max(...wk.map(b => Math.abs(b.v)), 1), bt = [[-mx, '−$' + LC.fmtBig(mx)], [0, '0'], [mx, '+$' + LC.fmtBig(mx)]];
  const c2 = svg({ W, H: 130, x0: wk[0].x - 3.5 * 864e5, x1: wk[wk.length - 1].x + 3.5 * 864e5, y0: -mx * 1.08, y1: mx * 1.08, yT: bt, zero: 0,
    bars: wk.map(b => ({ x: b.x, v: b.v, color: b.v >= 0 ? 'rgba(91,156,246,.85)' : 'rgba(240,97,109,.85)', tip: `${kst(b.x - 7 * 864e5, 's').split(' ')[0]}~${kst(b.x, 's').split(' ')[0]} ${b.v >= 0 ? '+' : '−'}$${LC.fmtBig(Math.abs(b.v))}` })) });
  const ch = (a, b) => b ? `<span class="${cls(a - b)}">${a - b >= 0 ? '+' : '−'}$${LC.fmtBig(Math.abs(a - b))}</span> <small class="dim">${((a / b - 1) * 100).toFixed(2)}%</small>` : '-';
  this.body.innerHTML = `<div class="kpis">
      <div><small>스테이블코인 전체</small><b class="num">${usd(L[1])}</b></div>
      <div><small>7일 순발행</small><b class="num ${cls(L[1] - ago(7))}">${sgn(L[1] - ago(7))}</b> <span class="num">${pct((L[1] / ago(7) - 1) * 100, 2)}</span></div>
      <div><small>30일 순발행</small><b class="num ${cls(L[1] - ago(30))}">${sgn(L[1] - ago(30))}</b> <span class="num">${pct((L[1] / ago(30) - 1) * 100, 2)}</span></div>
      <div><small>90일 순발행</small><b class="num ${cls(L[1] - ago(90))}">${sgn(L[1] - ago(90))}</b> <span class="num">${pct((L[1] / ago(90) - 1) * 100, 2)}</span></div></div>
    <div class="mk2-h">전체 발행량 (1년)</div><div class="mk2-ch">${c1}</div>
    <div class="mk2-h">주간 순발행 (파랑 = 늘어남, 빨강 = 줄어듦)</div><div class="mk2-ch">${c2}</div>
    <p class="muted">스테이블코인 발행이 늘면 거래소로 들어올 수 있는 달러(매수 여력)가 늘어난다고 많이 봐요. 몇 주 이어서 줄면 돈이 빠져나가는 신호로 봐요. DefiLlama 자료라 하루 단위로 바뀌어요.</p>
    <div class="scroll"><table class="tbl"><thead><tr><th>이름</th><th>발행량</th><th>1일</th><th>7일</th><th>30일</th></tr></thead>
    <tbody>${list.map(a => `<tr><td><b>${esc(a.s)}</b> <small class="dim">${esc(a.n)}</small></td><td class="num">${usd(a.c)}</td><td class="num">${ch(a.c, a.d1)}</td><td class="num">${ch(a.c, a.d7)}</td><td class="num">${ch(a.c, a.d30)}</td></tr>`).join('')}</tbody></table></div>` };

/* ── 반감기 주기: 다음 반감기까지 남은 블록 · 날짜, 지난 주기와 이번 주기를 "반감기 날 가격의 몇 배"로 겹쳐 봐요 ── */
const HALV = [{ d: Date.UTC(2016, 6, 9), b: 420000, y: 2016, c: '#8d95a5' }, { d: Date.UTC(2020, 4, 11), b: 630000, y: 2020, c: '#5b9cf6' }, { d: Date.UTC(2024, 3, 20), b: 840000, y: 2024, c: '#f7931a' }];
const NEXT = 1050000, DAY = 864e5;
/* 비트코인 일봉 종가 [[날(UTC), 종가], …]: 반감기 주기 · 월별 수익률이 같이 써요 */
const btcDaily = () => cached('btcd', 12 * 36e5, async () => { const out = new Map();
      /* 바이낸스 현물 일봉(2017년 8월부터) + 그 앞은 코인베이스 일봉 */
      const pages = await Promise.all([0, 1, 2, 3].map(i => getJSON(`${LC.EP.spot.rest}/klines?symbol=BTCUSDT&interval=1d&limit=1000&endTime=${Date.now() - i * 1000 * DAY}`).catch(() => [])));
      pages.forEach(r => (r || []).forEach(k => out.set(Math.floor(k[0] / DAY), +k[4])));
      const first = Math.min(...out.keys()), need = Math.floor(HALV[0].d / DAY) - 2;
      for(let a = need; a < first; a += 290){ const b = Math.min(first, a + 290); try{ const r = await getJSON(`https://api.exchange.coinbase.com/products/BTC-USD/candles?granularity=86400&start=${new Date(a * DAY).toISOString()}&end=${new Date(b * DAY).toISOString()}`); (r || []).forEach(k => { const d = Math.floor(k[0] * 1000 / DAY); if(!out.has(d)) out.set(d, +k[4]) }) }catch(e){} }
      return [...out.entries()].sort((a, b) => a[0] - b[0]) });
M.halv = async function(){
  const [tip, px] = await Promise.all([
    cached('tip', 5 * 6e4, async () => { const h = await getJSON('https://mempool.space/api/blocks/tip/height'); let avg = null; try{ const d = await getJSON('https://mempool.space/api/v1/difficulty-adjustment'); avg = d && +d.timeAvg }catch(e){} return { h: +h, avg } }),
    btcDaily()]);
  if(this.tab !== 'halv') return; if(!(tip.h > NEXT - 210000)) throw new Error('블록 높이를 못 받았어요');
  const P = new Map(px), today = Math.floor(Date.now() / DAY), live = LC.app && LC.app.v && LC.app.v.sym === 'BTCUSDT' && LC.app.v.last ? LC.app.v.last.close : null; if(live) P.set(today, live);
  const left = NEXT - tip.h, bt = tip.avg > 4e5 && tip.avg < 9e5 ? tip.avg : 6e5, eta = Date.now() + left * bt, prog = (tip.h - 840000) / 210000 * 100, cur = HALV[HALV.length - 1], dayNow = today - Math.floor(cur.d / DAY);
  /* 주기마다 (반감기 뒤 날 수, 반감기 날 가격의 몇 배) */
  const cyc = HALV.map((h, i) => { const d0 = Math.floor(h.d / DAY), base = P.get(d0), end = i + 1 < HALV.length ? Math.floor(HALV[i + 1].d / DAY) - 1 : today; if(!base) return null; const pts = [];
    for(let d = d0; d <= end; d++){ const v = P.get(d); if(v) pts.push([d - d0, v / base]) }
    let pk = pts[0]; pts.forEach(p => { if(p[1] > pk[1]) pk = p }); let tr = null; pts.forEach(p => { if(p[0] > pk[0] && (!tr || p[1] < tr[1])) tr = p });
    const same = pts.find(p => p[0] >= dayNow) || null; return { ...h, base, pts, pk, tr, same, done: i + 1 < HALV.length } }).filter(Boolean);
  const W = width(this.body), all = cyc.flatMap(c => c.pts.map(p => p[1])), y0 = Math.max(.2, Math.min(...all) * .85), y1 = Math.max(...all) * 1.15, yT = [];
  for(let v = 0.25; v <= y1 * 1.01; v *= 2) if(v >= y0) yT.push([v, v >= 1 ? v + '배' : v + '배']);
  const ch = svg({ W, H: 260, x0: 0, x1: 1460, y0, y1, log: true, yT, xT: [0, 365, 730, 1095, 1460].map(d => [d, d ? `${d / 365}년` : '반감기']),
    lines: cyc.map(c => ({ pts: c.pts, color: c.c, w: c.done ? 1.4 : 2.4 })), vlines: [{ x: dayNow, color: '#f7931a', t: `오늘 ${dayNow}일째` }] });
  const row = c => `<tr><td><b>${c.y}년</b> <small class="dim">${kst(c.d, 'd').replace(/^\d+년 /, '')} · 블록 ${c.b.toLocaleString()}</small></td><td class="num">$${Math.round(c.base).toLocaleString()}</td>
      <td class="num">${c.done ? `${c.pk[0]}일째 · ${c.pk[1].toFixed(1)}배` : `지금까지 ${c.pk[0]}일째 · ${c.pk[1].toFixed(2)}배`}</td><td class="num">${c.done && c.tr ? `${c.tr[0]}일째 · ${c.tr[1].toFixed(2)}배` : '-'}</td><td class="num">${c.same ? c.same[1].toFixed(2) + '배' : '-'}</td></tr>`;
  this.body.innerHTML = `<div class="kpis">
      <div><small>다음 반감기까지</small><b class="num">약 ${Math.round(left * bt / DAY).toLocaleString()}일</b> <span class="dim">${kst(eta, 'd')} 무렵</span></div>
      <div><small>남은 블록</small><b class="num">${left.toLocaleString()}</b> <span class="dim">지금 ${tip.h.toLocaleString()} → ${NEXT.toLocaleString()}</span></div>
      <div><small>이번 주기 (2024년 4월 20일부터)</small><b class="num">${dayNow}일째</b> <span class="dim">블록 기준 ${prog.toFixed(1)}%</span></div>
      <div><small>반감기 뒤 블록 보상</small><b class="num">1.5625 BTC</b> <span class="dim">지금 3.125</span></div></div>
    <div class="mk2-bar"><i style="width:${Math.min(100, prog).toFixed(1)}%"></i></div>
    ${legend(cyc.map(c => [c.c, `${c.y}년 반감기부터`]))}<div class="mk2-ch">${ch}</div>
    <p class="muted">가로는 반감기 뒤 날 수, 세로는 반감기 날 가격의 몇 배인지예요 (로그 눈금). 지난 두 주기는 반감기 뒤 약 1년 반(520~550일째)에 고점, 그 1년쯤 뒤에 바닥이었어요. 예가 두세 번뿐이라 참고로만 보세요. 블록은 mempool.space, 가격은 바이낸스(2017년 8월 전은 코인베이스) 일봉 종가예요. 남은 날은 최근 블록 간격으로 어림해요.</p>
    <div class="scroll"><table class="tbl"><thead><tr><th>주기</th><th>반감기 날 가격</th><th>고점</th><th>그 뒤 저점</th><th>오늘과 같은 날째</th></tr></thead><tbody>${cyc.map(row).join('')}</tbody></table></div>` };

/* ── 월별 · 요일별 수익률: 일봉 종가로 달마다 · 요일마다 얼마나 올랐는지 (지난 결과일 뿐, 앞으로도 그렇다는 뜻은 아니에요) ── */
/* 다른 코인 일봉: 바이낸스 현물(없으면 선물) 1000일씩 네 장 (2017년 8월 상장한 ETH도 처음부터) */
const coinDaily = sym => cached('d1:' + sym, 12 * 36e5, async () => { const out = new Map();
  for(const base of [LC.EP.spot.rest, LC.EP.futures.rest]){ const pages = await Promise.all([0, 1, 2, 3].map(i => getJSON(`${base}/klines?symbol=${sym}&interval=1d&limit=1000&endTime=${Date.now() - i * 1000 * DAY}`).catch(() => [])));
    pages.forEach(r => (Array.isArray(r) ? r : []).forEach(k => out.set(Math.floor(k[0] / DAY), +k[4]))); if(out.size) break }
  if(!out.size) throw new Error(sym + ' 일봉을 못 받았어요'); return [...out.entries()].sort((a, b) => a[0] - b[0]) });
const MN = ['1월', '2월', '3월', '4월', '5월', '6월', '7월', '8월', '9월', '10월', '11월', '12월'], WD = ['일', '월', '화', '수', '목', '금', '토'];
const med = a => { if(!a.length) return null; const b = [...a].sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2 };
const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
/* 칸 바탕: 많이 오르거나 내릴수록 진하게 */
const tint = v => { if(v == null || !isFinite(v)) return ''; const a = Math.abs(v), k = a < 3 ? 12 : a < 10 ? 22 : a < 20 ? 34 : 48; return ` style="background:color-mix(in srgb, var(${v >= 0 ? '--up' : '--down'}) ${k}%, transparent)"` };
const pc = (v, d = 1) => v == null || !isFinite(v) ? '' : `${v > 0 ? '+' : ''}${v.toFixed(d)}%`;
M.season = async function(){
  const v = LC.app && LC.app.v, curB = v && v.market !== 'hl' && LC.assets ? LC.assets.base(v.sym).replace(/^1000+/, '') : null, coins = ['BTC', 'ETH'];
  if(curB && /^[A-Z0-9]{2,12}$/.test(curB) && !coins.includes(curB)) coins.push(curB);
  const c = coins.includes(this.ssCoin) ? this.ssCoin : 'BTC';
  const px = c === 'BTC' ? await btcDaily() : await coinDaily(c + 'USDT');
  if(this.tab !== 'season') return;
  const P = new Map(px), today = Math.floor(Date.now() / DAY), live = v && v.market !== 'hl' && v.last && v.loadedSym === v.sym && LC.assets && LC.assets.base(v.sym).replace(/^1000+/, '') === c && !/^1000/.test(v.sym) ? v.last.close : null;
  if(live) P.set(today, live);
  const days = [...P.keys()].sort((a, b) => a - b); if(days.length < 40) throw new Error('일봉이 모자라요');
  /* 달 끝 종가 (그달 마지막으로 있는 날) */
  const ME = new Map(); days.forEach(d => { const t = new Date(d * DAY); ME.set(t.getUTCFullYear() * 12 + t.getUTCMonth(), P.get(d)) });
  const mk = [...ME.keys()].sort((a, b) => a - b), now = new Date(today * DAY), curK = now.getUTCFullYear() * 12 + now.getUTCMonth(), R = new Map();
  for(let i = 1; i < mk.length; i++) if(mk[i] === mk[i - 1] + 1) R.set(mk[i], (ME.get(mk[i]) / ME.get(mk[i - 1]) - 1) * 100);
  const years = [...new Set([...R.keys()].map(k => Math.floor(k / 12)))].sort((a, b) => b - a);
  /* 한 해: 그해 마지막 종가(올해는 지금) ÷ 전해 12월 마지막 종가 */
  const yr = y => { const b = ME.get(y * 12 - 1), e = y === now.getUTCFullYear() ? ME.get(curK) : ME.get(y * 12 + 11); return b && e ? (e / b - 1) * 100 : null };
  /* 달마다 모으기 (진행 중인 이번 달은 빼요) */
  const col = m => years.map(y => y * 12 + m).filter(k => k !== curK && R.has(k)).map(k => R.get(k));
  const S = MN.map((_, m) => { const a = col(m); return { avg: avg(a), med: med(a), up: a.filter(x => x > 0).length, n: a.length } });
  /* 요일마다: 하루 = UTC 일봉 (한국 시각 오전 9시 ~ 다음 날 오전 9시). 오늘(아직 안 끝난 날)은 빼요 */
  const W = WD.map(() => ({ all: [], y1: [] }));
  for(let i = 1; i < days.length; i++){ const d = days[i]; if(d >= today || days[i - 1] !== d - 1) continue; const r = (P.get(d) / P.get(d - 1) - 1) * 100, w = new Date(d * DAY).getUTCDay(); W[w].all.push(r); if(d > today - 366) W[w].y1.push(r) }
  const cm = now.getUTCMonth(), nm = (cm + 1) % 12, tw = now.getUTCDay(), Sc = S[cm], Sn = S[nm], Wt = W[tw];
  const first = new Date(days[0] * DAY), src = c === 'BTC' ? '바이낸스 현물 일봉 (2017년 8월부터), 그 앞은 코인베이스 일봉' : '바이낸스 일봉';
  const cell = (k, cls) => { const r = R.get(k); return `<td class="num ss-c${k === curK ? ' now' : ''}${cls || ''}"${tint(r)}${k === curK ? ' title="진행 중인 달 (지금까지)"' : ''}>${pc(r)}</td>` };
  const rows = years.map(y => `<tr><th>${y}</th>${MN.map((_, m) => cell(y * 12 + m)).join('')}<td class="num ss-c ss-y"${tint(yr(y))}>${pc(yr(y))}</td></tr>`).join('');
  const foot = `<tr class="ss-f"><th>평균</th>${S.map(x => `<td class="num ss-c"${tint(x.avg)}>${pc(x.avg)}</td>`).join('')}<td></td></tr>
    <tr class="ss-f"><th>중앙값</th>${S.map(x => `<td class="num ss-c">${pc(x.med)}</td>`).join('')}<td></td></tr>
    <tr class="ss-f"><th>오른 해</th>${S.map(x => `<td class="num ss-c">${x.n ? `${x.up}/${x.n}` : ''}</td>`).join('')}<td></td></tr>`;
  const wa = WD.map((_, w) => avg(W[w].all)), wy = WD.map((_, w) => avg(W[w].y1)), ORD = [1, 2, 3, 4, 5, 6, 0];
  const wmax = Math.max(.05, ...[...wa, ...wy].filter(x => x != null).map(Math.abs)) * 1.15, Wd = Math.min(560, width(this.body));
  const ch = svg({ W: Wd, H: 170, x0: -.5, x1: 6.5, y0: -wmax, y1: wmax, zero: 0, yT: [[-wmax / 1.15, pc(-wmax / 1.15, 2)], [0, '0%'], [wmax / 1.15, pc(wmax / 1.15, 2)]], xT: ORD.map((w, i) => [i, WD[w]]),
    bars: ORD.map((w, i) => ({ x: i, v: wa[w] || 0, color: (wa[w] || 0) >= 0 ? 'var(--up)' : 'var(--down)', tip: `${WD[w]}요일 평균 ${pc(wa[w], 2)} · 오른 날 ${W[w].all.filter(x => x > 0).length}/${W[w].all.length}` })) });
  const wrow = w => { const A = W[w].all, Y = W[w].y1; return `<tr${w === tw ? ' class="on"' : ''}><td><b>${WD[w]}요일</b></td><td class="num">${pct(avg(A), 2)}</td><td class="num">${A.length ? Math.round(A.filter(x => x > 0).length / A.length * 100) + '%' : '-'}</td><td class="num">${pct(avg(Y), 2)}</td><td class="num">${Y.length ? Math.round(Y.filter(x => x > 0).length / Y.length * 100) + '%' : '-'}</td></tr>` };
  this.body.innerHTML = `<div class="seg ss-coins">${coins.map(x => `<button data-c="${esc(x)}" class="${x === c ? 'on' : ''}">${esc(x)}</button>`).join('')}</div>
    <div class="kpis">
      <div><small>이번 달 (${MN[cm]}) 지금까지</small><b class="num">${pct(R.get(curK))}</b> <span class="dim">아직 안 끝났어요</span></div>
      <div><small>${MN[cm]} 역대 평균</small><b class="num">${pct(Sc.avg)}</b> <span class="dim">오른 해 ${Sc.up}/${Sc.n} · 중앙값 ${pc(Sc.med) || '-'}</span></div>
      <div><small>다음 달 (${MN[nm]}) 역대 평균</small><b class="num">${pct(Sn.avg)}</b> <span class="dim">오른 해 ${Sn.up}/${Sn.n} · 중앙값 ${pc(Sn.med) || '-'}</span></div>
      <div><small>지금 일봉 (${WD[tw]}요일 봉) 평균</small><b class="num">${pct(avg(Wt.all), 2)}</b> <span class="dim">오른 날 ${Wt.all.length ? Math.round(Wt.all.filter(x => x > 0).length / Wt.all.length * 100) : 0}% · 최근 1년 ${pc(avg(Wt.y1), 2) || '-'}</span></div></div>
    <div class="mk2-h">${esc(c)} 월별 수익률 (그달 마지막 날 종가 ÷ 전달 마지막 날 종가)</div>
    <div class="scroll"><table class="tbl ss-t"><thead><tr><th></th>${MN.map(m => `<th>${m}</th>`).join('')}<th>한 해</th></tr></thead><tbody>${rows}</tbody><tfoot>${foot}</tfoot></table></div>
    <div class="mk2-h">요일별 하루 등락 평균 (${first.getUTCFullYear()}년 ${first.getUTCMonth() + 1}월부터)</div><div class="mk2-ch">${ch}</div>
    <div class="scroll"><table class="tbl"><thead><tr><th>요일</th><th>전체 평균</th><th>오른 날</th><th>최근 1년 평균</th><th>오른 날</th></tr></thead><tbody>${ORD.map(wrow).join('')}</tbody></table></div>
    <p class="muted">하루는 한국 시각 오전 9시부터 다음 날 오전 9시까지(UTC 일봉)예요. 평균은 큰 달 하나에 끌려가기 쉬워서 중앙값 · 오른 해 수를 같이 보세요. 지난 결과일 뿐이라 앞으로도 그렇다는 뜻은 아니에요. 가격: ${src}.</p>`;
  this.body.querySelector('.ss-coins').onclick = e => { const b = e.target.closest('[data-c]'); if(!b || b.dataset.c === this.ssCoin) return; this.ssCoin = b.dataset.c; LC.store.set('mkSsCoin', this.ssCoin);
    this.body.querySelectorAll('.ss-coins button').forEach(x => x.classList.toggle('on', x === b)); this.season().catch(err => { if(this.tab === 'season') this.body.insertAdjacentHTML('beforeend', `<div class="empty">${esc(c)} 대신 ${esc(b.dataset.c)} 자료를 못 받았어요 (${esc(err.message)})</div>`) }) } };
M.ssCoin = LC.store.get('mkSsCoin', 'BTC');

/* ── 폴리마켓: 크립토 예측 시장을 24시간 거래액 순으로. 영어 제목은 자주 쓰는 꼴만 우리말로 ── */
const MON = { January: 1, February: 2, March: 3, April: 4, May: 5, June: 6, July: 7, August: 8, September: 9, October: 10, November: 11, December: 12 }, MR = Object.keys(MON).join('|');
const COIN = { Bitcoin: '비트코인', BTC: '비트코인', Ethereum: '이더리움', ETH: '이더리움', Solana: '솔라나', SOL: '솔라나', XRP: 'XRP', Dogecoin: '도지코인', DOGE: '도지코인', Hyperliquid: '하이퍼리퀴드', BNB: 'BNB', Cardano: '카르다노' };
const dko = s => s.replace(new RegExp(`\\b(${MR}) (\\d{1,2})(?:\\s*-\\s*(\\d{1,2}))?(?:, (\\d{4}))?`, 'g'), (m, mo, a, b, y) => `${y ? y + '년 ' : ''}${MON[mo]}월 ${a}${b ? '~' + b : ''}일`)
  .replace(new RegExp(`\\b(${MR})\\b(?:,? (\\d{4}))?`, 'g'), (m, mo, y) => `${y ? y + '년 ' : ''}${MON[mo]}월`).replace(/\b(20\d\d)\b(?!년)/g, '$1년').replace(/(\d{1,2})(?::(\d\d))?\s?(AM|PM) ET/g, (m, h, mi, ap) => `미국 동부 ${ap === 'AM' ? '오전' : '오후'} ${h}${mi ? ':' + mi : ''}시`);
const cko = s => COIN[s] || s;
const tko = t => { let m;
  if((m = /^What price will (.+?) hit (?:in |on )?(.+?)\?$/.exec(t))) return `${dko(m[2])} ${cko(m[1])} 도달 가격`;
  if((m = /^(.+?) above ___ on (.+?)\?$/.exec(t))) return `${dko(m[2])} ${cko(m[1])}, ___ 위에서 끝날까?`;
  if((m = /^(.+?) price on (.+?)\?$/.exec(t))) return `${dko(m[2])} ${cko(m[1])} 가격 구간`;
  if((m = /^(.+?) Up or Down(?: on| -)? (.+)$/i.exec(t))) return `${dko(m[2])} ${cko(m[1])} 오를까 내릴까`;
  return null };
const jp = s => { try{ return typeof s === 'string' ? JSON.parse(s) : s || [] }catch(e){ return [] } };
M.poly = async function(){
  const get = () => getJSON('https://gamma-api.polymarket.com/events?closed=false&active=true&tag_slug=crypto&order=volume24hr&ascending=false&limit=12');
  const ev = await cached('poly', 6e4, () => get().catch(e => { if(e && e.cool) throw e; return new Promise(r => setTimeout(r, 1200)).then(get) }));   /* 가끔 첫 연결이 끊겨서 한 번 더 */
  if(this.tab !== 'poly') return; if(!Array.isArray(ev) || !ev.length) throw new Error('예측 시장 목록이 비었어요');
  const card = e => { const ko = tko(e.title || ''), ms = (e.markets || []).filter(m => m.active !== false && !m.closed).map(m => { const o = jp(m.outcomes), p = jp(m.outcomePrices).map(Number), yes = o[0] === 'Yes';
      return { t: dko(m.groupItemTitle || (yes ? '예' : o[0] || '')), p: p[0], o: yes ? '' : o[0], d: +m.oneDayPriceChange || 0 } }).filter(m => isFinite(m.p));
    /* 가격 칸이면 사다리처럼: 화살표(↑ · ↓)가 있으면 높은 값부터, 숫자만 있으면 낮은 값부터 */
    const num = t => { const x = /([\d,.]+)/.exec(t || ''); return x ? +x[1].replace(/,/g, '') : NaN };
    if(ms.length > 1 && ms.every(m => isFinite(num(m.t)))){ const arrow = ms.some(m => /[↑↓]/.test(m.t)); ms.sort((a, b) => arrow ? num(b.t) - num(a.t) : num(a.t) - num(b.t)) }
    let show = ms.length > 1 ? ms.filter(m => m.p > .02 && m.p < .98) : ms; if(ms.length > 1 && !show.length) show = ms.slice().sort((a, b) => Math.abs(a.p - .5) - Math.abs(b.p - .5)).slice(0, 3);
    const more = ms.length > 1 ? ms.length - Math.min(show.length, 8) : 0;
    return `<a class="pm-ev card" href="https://polymarket.com/event/${encodeURIComponent(e.slug || '')}" target="_blank" rel="noopener">
      <div class="pm-h"><b>${esc(ko || e.title || '')}</b><small class="dim">${ko ? esc(e.title) + ' · ' : ''}${e.endDate ? kst(Date.parse(e.endDate)) + ' 마감 · ' : ''}24시간 $${LC.fmtBig(+e.volume24hr || 0)}</small></div>
      <div class="pm-ms">${show.slice(0, 8).map(m => `<span class="pm-m"><i style="width:${(m.p * 100).toFixed(1)}%"></i><em>${esc(m.t || m.o || '예')}</em><b class="num">${(m.p * 100).toFixed(m.p < .1 || m.p > .9 ? 1 : 0)}%</b>${Math.abs(m.d) >= .01 ? `<small class="num ${cls(m.d)}">${m.d > 0 ? '+' : ''}${(m.d * 100).toFixed(0)}</small>` : ''}</span>`).join('')}${more > 0 ? `<span class="pm-more dim">그 밖 ${more}개</span>` : ''}</div></a>` };
  this.body.innerHTML = `<p class="muted" style="margin-top:0">폴리마켓(예측 시장)에서 사람들이 돈을 걸고 매긴 확률이에요. 크립토 분야를 24시간 거래액 순으로 보여요. 막대는 "예"일 확률, 작은 숫자는 24시간 변화(%p)예요. 누르면 폴리마켓 페이지가 새 탭으로 열려요.</p>
    <div class="pm-list">${ev.map(card).join('')}</div>` };
})();
