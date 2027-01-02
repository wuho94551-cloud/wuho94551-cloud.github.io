/* 수급 자료 창: 코인베이스 프리미엄 · 현물 대 선물 · 옵션 감마 · 코인 정보.
   모두 로그인 없이 받는 공개 자료예요 (코인베이스·바이낸스·데리비트·코인게코). 받은 숫자를 그대로 보여 주고, 감마는 아래 가정으로 계산해요. */
(() => {
const { esc, store } = LC;
const TABS = [['prem', '코인베이스 프리미엄'], ['basis', '현물 대 선물'], ['gex', '옵션 감마'], ['info', '코인 정보']];
const BN = 'https://api.binance.com/api/v3', BF = 'https://fapi.binance.com/fapi/v1';
const pct = (v, d = 3) => v == null || !isFinite(v) ? '-' : (v >= 0 ? '+' : '') + v.toFixed(d) + '%';
const usd = v => v == null || !isFinite(v) ? '-' : '$' + LC.fmtBig(v);
const num = v => v == null || !isFinite(v) ? '-' : LC.fmtBig(v);
const css = k => (getComputedStyle(document.documentElement).getPropertyValue(k) || '').trim();
const kstH = t => new Date(t).toLocaleString('ko-KR', { timeZone:'Asia/Seoul', hour12:false, month:'numeric', day:'numeric', hour:'2-digit' });
/* 캔버스 준비 */
const cvs = (cv, h) => { const W = cv.clientWidth || 600, H = h || cv.clientHeight || 200, dpr = window.devicePixelRatio || 1; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.height = H + 'px'; const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.font = '11px ' + (LC.FONT || 'sans-serif'); return [c, W, H] };
/* 선 그래프: 여러 줄을 각자 위아래로 맞춰서 (0선이 있으면 그 줄 기준으로) */
function lines(cv, S, opt = {}){
  const [c, W, H] = cvs(cv, opt.h || 190), pl = 8, pr = 58, pt = 10, pb = 20, n = Math.max(...S.map(s => s.v.length)); if(n < 2) return;
  S.forEach((s, si) => { const v = s.v.filter(x => x != null && isFinite(x)); if(!v.length) return; let lo = Math.min(...v), hi = Math.max(...v); if(s.zero){ lo = Math.min(lo, 0); hi = Math.max(hi, 0) } const sp = hi - lo || 1;
    const Y = x => pt + (1 - (x - lo) / sp) * (H - pt - pb), X = i => pl + i / (n - 1) * (W - pl - pr);
    if(s.zero){ c.strokeStyle = css('--line2') || '#333'; c.setLineDash([3, 3]); c.beginPath(); c.moveTo(pl, Y(0)); c.lineTo(W - pr, Y(0)); c.stroke(); c.setLineDash([]) }
    c.strokeStyle = s.col; c.lineWidth = s.w || 1.4; c.globalAlpha = s.a || 1; c.beginPath(); let st = false; s.v.forEach((x, i) => { if(x == null || !isFinite(x)) return; st ? c.lineTo(X(i), Y(x)) : c.moveTo(X(i), Y(x)); st = true }); c.stroke(); c.globalAlpha = 1;
    if(s.axis){ c.fillStyle = css('--dim') || '#999'; c.textAlign = 'left'; c.textBaseline = 'middle'; [hi, (hi + lo) / 2, lo].forEach(t => c.fillText(s.fmt ? s.fmt(t) : t.toFixed(2), W - pr + 6, Y(t))) } });
  if(opt.t){ c.fillStyle = css('--faint') || '#777'; c.textBaseline = 'alphabetic'; [0, .5, 1].forEach(f => { const i = Math.round(f * (n - 1)); c.textAlign = f === 0 ? 'left' : f === 1 ? 'right' : 'center'; c.fillText(kstH(opt.t[i]), pl + f * (W - pl - pr), H - 4) }) } }

/* ── 1. 코인베이스 프리미엄: 코인베이스 USD 가격 ÷ 바이낸스 USDT 가격 − 1 ── */
async function prem(box, coin){
  box.innerHTML = `<div class="of-sel">${['BTC', 'ETH', 'SOL'].map(c => `<button data-c="${c}" class="${c === coin ? 'on' : ''}">${c}</button>`).join('')}<span class="dim of-src">코인베이스 ${coin}-USD · 바이낸스 ${coin}USDT 현물 · 1시간봉 300개</span></div>
    <div class="of-big"><b class="num" id="ofNow">-</b><span class="dim" id="ofNowS"></span></div><canvas class="of-cv"></canvas>
    <p class="muted of-note">양수(+)면 미국 거래소에서 더 비싸게 사고 있다는 뜻이라 미국 쪽 현물 매수세를 보는 데 써요. USDT가 1달러에서 조금 벗어나면 그만큼 같이 움직여요.</p>`;
  const [t, b, cc, bk] = await Promise.all([LC.getJSON(`https://api.exchange.coinbase.com/products/${coin}-USD/ticker`), LC.getJSON(`${BN}/ticker/price?symbol=${coin}USDT`),
    LC.getJSON(`https://api.exchange.coinbase.com/products/${coin}-USD/candles?granularity=3600`), LC.getJSON(`${BN}/klines?symbol=${coin}USDT&interval=1h&limit=300`)]);
  const now = (+t.price / +b.price - 1) * 100, el = box.querySelector('#ofNow'); el.textContent = pct(now); el.className = 'num ' + (now >= 0 ? 'up' : 'down');
  box.querySelector('#ofNowS').textContent = `지금 · 코인베이스 $${LC.fmtN(+t.price, 2)} / 바이낸스 ${LC.fmtN(+b.price, 2)} USDT`;
  const m = new Map(cc.map(r => [r[0] * 1000, r[4]])), T = [], P = [], PX = [];
  bk.forEach(k => { const cb = m.get(k[0]); if(cb == null) return; T.push(k[0]); P.push((cb / +k[4] - 1) * 100); PX.push(+k[4]) });
  const avg = P.length ? P.reduce((s, x) => s + x, 0) / P.length : 0;
  box.querySelector('#ofNowS').textContent += ` · 300시간 평균 ${pct(avg)}`;
  lines(box.querySelector('.of-cv'), [{ v: PX, col: css('--faint') || '#666', a: .5 }, { v: P, col: css('--accent') || '#5b9cf6', zero: true, axis: true, fmt: x => x.toFixed(3) + '%', w: 1.6 }], { t: T, h: 200 });
  return { now, n: P.length } }

/* ── 2. 현물 대 선물: 가격 차이(베이시스), 거래대금, 시장가 매수 비중 ── */
async function basis(box, sym){
  if(!/USDT$/.test(sym)) sym = 'BTCUSDT';
  const [sk, fk, pi, st, ft] = await Promise.all([LC.getJSON(`${BN}/klines?symbol=${sym}&interval=1h&limit=72`), LC.getJSON(`${BF}/klines?symbol=${sym}&interval=1h&limit=72`), LC.getJSON(`${BF}/premiumIndex?symbol=${sym}`),
    LC.getJSON(`${BN}/ticker/24hr?symbol=${sym}`), LC.getJSON(`${BF}/ticker/24hr?symbol=${sym}`)]);
  const tb = (K, n) => { const s = K.slice(-n); const v = s.reduce((a, k) => a + +k[7], 0), b = s.reduce((a, k) => a + +k[10], 0); return v ? b / v * 100 : null };
  const cvd = K => { let a = 0; return K.map(k => (a += 2 * +k[10] - +k[7])) };
  const mark = +pi.markPrice, idx = +pi.indexPrice, bs = idx ? (mark / idx - 1) * 100 : null, sv = +st.quoteVolume, fv = +ft.quoteVolume;
  const row = (k, a, b, f) => `<tr><td>${k}</td><td class="num">${f(a)}</td><td class="num">${f(b)}</td></tr>`, p1 = x => x == null ? '-' : x.toFixed(1) + '%';
  box.innerHTML = `<div class="of-sel"><b>${esc(sym.replace(/USDT$/, ''))}</b><span class="dim of-src">바이낸스 현물·무기한 선물 · 1시간봉 72개</span></div>
    <div class="of-kv"><div><span>선물 − 현물 (베이시스)</span><b class="num ${bs >= 0 ? 'up' : 'down'}">${pct(bs, 3)}</b></div><div><span>펀딩비</span><b class="num">${pct(+pi.lastFundingRate * 100, 4)}</b></div>
      <div><span>24시간 거래대금 선물 ÷ 현물</span><b class="num">${sv ? (fv / sv).toFixed(1) + '배' : '-'}</b></div></div>
    <table class="of-tb"><thead><tr><th>시장가 매수 비중</th><th>현물</th><th>선물</th></tr></thead><tbody>${row('최근 1시간', tb(sk, 1), tb(fk, 1), p1)}${row('최근 4시간', tb(sk, 4), tb(fk, 4), p1)}${row('최근 24시간', tb(sk, 24), tb(fk, 24), p1)}${row('24시간 거래대금', sv, fv, usd)}</tbody></table>
    <div class="of-lg"><i style="background:${css('--accent') || '#5b9cf6'}"></i>현물 누적 매수−매도 <i style="background:#f2b54a"></i>선물 누적 매수−매도 <span class="dim">(각자 크기에 맞춰 그렸어요)</span></div><canvas class="of-cv"></canvas>
    <p class="muted of-note">시장가 매수 비중이 50%보다 크면 시장가로 사는 쪽이 더 많았다는 뜻이에요. 현물과 선물이 같은 쪽이면 같은 방향 힘, 엇갈리면 어느 한쪽이 끌고 가는 중이에요.</p>`;
  lines(box.querySelector('.of-cv'), [{ v: cvd(sk), col: css('--accent') || '#5b9cf6', w: 1.6 }, { v: cvd(fk), col: '#f2b54a', w: 1.6 }], { t: sk.map(k => k[0]), h: 180 });
  return { bs } }

/* ── 3. 옵션 감마: 데리비트 옵션 미결제약정 × 블랙-숄즈 감마 ── */
const MON = { JAN:0, FEB:1, MAR:2, APR:3, MAY:4, JUN:5, JUL:6, AUG:7, SEP:8, OCT:9, NOV:10, DEC:11 };
const nd = x => Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI);
const gammaOf = (S, K, T, iv) => { if(!(S > 0 && K > 0 && T > 0 && iv > 0)) return 0; const d1 = (Math.log(S / K) + iv * iv / 2 * T) / (iv * Math.sqrt(T)); return nd(d1) / (S * iv * Math.sqrt(T)) };
function gexCalc(rows, which, now = Date.now()){
  const L = []; rows.forEach(r => { const m = /^([A-Z]+)-(\d{1,2})([A-Z]{3})(\d{2})-([\d.]+)-([CP])$/.exec(r.instrument_name); if(!m) return;
    const exp = Date.UTC(2000 + +m[4], MON[m[3]], +m[2], 8); if(exp <= now) return; L.push({ exp, K: +m[5], cp: m[6], oi: +r.open_interest || 0, iv: (+r.mark_iv || 0) / 100, S: +r.underlying_price || 0, idx: +r.estimated_delivery_price || 0 }) });
  if(!L.length) return null;
  const exps = [...new Set(L.map(x => x.exp))].sort((a, b) => a - b), first = exps[0], mEnd = Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth() + 1, 1, 8);
  const use = L.filter(x => which === 'near' ? x.exp === first : which === 'month' ? x.exp <= mEnd : true);
  /* 지금 가격: 데리비트 지수. 없으면 가장 가까운 만기의 선물 가격 (먼 만기의 선물은 지금 가격보다 몇 %씩 비싸요) */
  const S = (L.find(x => x.idx) || {}).idx || (L.filter(x => x.S).sort((a, b) => a.exp - b.exp)[0] || {}).S || 0, by = new Map();
  let cOI = 0, pOI = 0;
  use.forEach(x => { const T = (x.exp - now) / (365 * 864e5), g = gammaOf(x.S || S, x.K, T, x.iv) * x.oi * (x.S || S) ** 2 * .01 * (x.cp === 'C' ? 1 : -1);
    by.set(x.K, (by.get(x.K) || 0) + g); x.cp === 'C' ? cOI += x.oi : pOI += x.oi });
  const ks = [...by.keys()].sort((a, b) => a - b), strikes = ks.map(k => ({ k, g: by.get(k) }));
  /* 맥스 페인: 가장 가까운 만기에서 옵션 매수자 전체 이익이 가장 작은 행사가 */
  const near = L.filter(x => x.exp === first), nk = [...new Set(near.map(x => x.K))].sort((a, b) => a - b);
  let mp = null, best = Infinity; nk.forEach(P => { const pay = near.reduce((s, x) => s + x.oi * (x.cp === 'C' ? Math.max(0, P - x.K) : Math.max(0, x.K - P)), 0); if(pay < best){ best = pay; mp = P } });
  const total = strikes.reduce((s, x) => s + x.g, 0), cw = strikes.reduce((a, x) => x.g > (a ? a.g : 0) ? x : a, null), pw = strikes.reduce((a, x) => x.g < (a ? a.g : 0) ? x : a, null);
  /* 감마가 0이 되는 가격(대략): 현물 가격을 옮겨 가며 전체 감마 합의 부호가 바뀌는 곳 */
  let flip = null; { const tot = s0 => use.reduce((s, x) => { const T = (x.exp - now) / (365 * 864e5); return s + gammaOf(s0, x.K, T, x.iv) * x.oi * s0 * s0 * .01 * (x.cp === 'C' ? 1 : -1) }, 0);
    let prev = null; for(let f = .8; f <= 1.2001; f += .005){ const s0 = S * f, v = tot(s0); if(prev && Math.sign(prev[1]) !== Math.sign(v)){ flip = prev[0] + (s0 - prev[0]) * Math.abs(prev[1]) / (Math.abs(prev[1]) + Math.abs(v)); if(Math.abs(flip - S) < S * .2) break } prev = [s0, v] } }
  return { S, strikes, total, cw, pw, mp, first, pcr: cOI ? pOI / cOI : null, flip, n: use.length };
}
async function gex(box, coin, which){
  coin = coin === 'ETH' ? 'ETH' : 'BTC'; which = which || 'all';
  const d = await LC.getJSON(`https://www.deribit.com/api/v2/public/get_book_summary_by_currency?currency=${coin}&kind=option`, 20000);
  const G = gexCalc(d.result || [], which); if(!G){ box.innerHTML = '<div class="empty">옵션 자료가 없어요</div>'; return }
  const W = which, sel = (k, n) => `<button data-w="${k}" class="${W === k ? 'on' : ''}">${n}</button>`;
  box.innerHTML = `<div class="of-sel">${['BTC', 'ETH'].map(c => `<button data-c="${c}" class="${c === coin ? 'on' : ''}">${c}</button>`).join('')}<span class="of-sp"></span>${sel('near', '가장 가까운 만기')}${sel('month', '이번 달')}${sel('all', '전체')}</div>
    <div class="of-kv"><div><span>지금 가격</span><b class="num">${LC.fmtN(G.S, 0)}</b></div><div><span>전체 감마 (1% 움직일 때)</span><b class="num ${G.total >= 0 ? 'up' : 'down'}">${G.total >= 0 ? '+' : '−'}${usd(Math.abs(G.total))}</b></div>
      <div><span>감마 0 근처</span><b class="num">${G.flip ? LC.fmtN(G.flip, 0) : '-'}</b></div><div><span>콜 벽 · 풋 벽</span><b class="num">${G.cw ? LC.fmtN(G.cw.k, 0) : '-'} · ${G.pw ? LC.fmtN(G.pw.k, 0) : '-'}</b></div>
      <div><span>맥스 페인 (${new Date(G.first).toLocaleDateString('ko-KR', { month:'numeric', day:'numeric' })} 만기)</span><b class="num">${G.mp ? LC.fmtN(G.mp, 0) : '-'}</b></div><div><span>풋 ÷ 콜 미결제</span><b class="num">${G.pcr != null ? G.pcr.toFixed(2) : '-'}</b></div></div>
    <canvas class="of-cv"></canvas>
    <p class="muted of-note">행사가별 감마 노출이에요 (위 파랑: 콜, 아래 빨강: 풋, 지금 가격 ±20%). 딜러가 콜은 팔고 풋은 샀다고 가정한 흔한 계산이라 실제 포지션과 다를 수 있어요. 전체가 +면 가격 움직임을 누르는 쪽, −면 키우는 쪽으로 봐요. 옵션 ${G.n}개 · 데리비트.</p>`;
  const cv = box.querySelector('.of-cv'), [c, Wd, H] = cvs(cv, 210), L = G.strikes.filter(x => x.k > G.S * .8 && x.k < G.S * 1.2); if(!L.length) return G;
  const mx = Math.max(...L.map(x => Math.abs(x.g))) || 1, lo = G.S * .8, hi = G.S * 1.2, X = k => 8 + (k - lo) / (hi - lo) * (Wd - 16), mid = (H - 18) / 2, bw = Math.max(2, Math.min(14, (Wd - 16) / L.length * .7));
  L.forEach(x => { const h = Math.abs(x.g) / mx * (mid - 6); c.fillStyle = x.g >= 0 ? (css('--up') || '#5b9cf6') : (css('--down') || '#f0616d'); c.fillRect(X(x.k) - bw / 2, x.g >= 0 ? mid - h : mid, bw, h) });
  c.strokeStyle = css('--line2') || '#333'; c.beginPath(); c.moveTo(8, mid); c.lineTo(Wd - 8, mid); c.stroke();
  const vl = (k, col, t) => { if(!k) return; const x = X(k); c.strokeStyle = col; c.setLineDash([3, 3]); c.beginPath(); c.moveTo(x, 4); c.lineTo(x, H - 18); c.stroke(); c.setLineDash([]); c.fillStyle = col; c.textAlign = 'center'; c.fillText(t, x, H - 5) };
  vl(G.S, css('--ink') || '#ddd', '지금 ' + LC.fmtN(G.S, 0)); if(G.flip && G.flip > lo && G.flip < hi) vl(G.flip, '#f2b54a', '감마 0'); if(G.mp && G.mp > lo && G.mp < hi && Math.abs(X(G.mp) - X(G.S)) > 50) vl(G.mp, css('--dim') || '#999', '맥스 페인');
  return G }

/* ── 4. 코인 정보: 코인게코 공개 자료 ── */
const BADCAT = /Portfolio|Holdings|Index|Launchpad|Ecosystem$|Made in|Alleged/i;
async function info(box, sym){
  const base = LC.assets ? LC.assets.coinBase(sym) : sym.replace(/USDT$/, ''), ck = store.get('cgInfo_' + base, null);
  let c = ck && Date.now() - ck.t < 6 * 36e5 ? ck.d : null;
  if(!c){ const s = await LC.getJSON(`https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(base)}`);
    const hit = (s.coins || []).filter(x => (x.symbol || '').toUpperCase() === base.toUpperCase()).sort((a, b) => (a.market_cap_rank || 1e9) - (b.market_cap_rank || 1e9))[0];
    if(!hit){ box.innerHTML = `<div class="empty">${esc(base)} 정보를 못 찾았어요</div>`; return }
    const r = await LC.getJSON(`https://api.coingecko.com/api/v3/coins/${encodeURIComponent(hit.id)}?localization=true&tickers=false&market_data=true&community_data=false&developer_data=false&sparkline=false`);
    const md = r.market_data || {}, L = r.links || {};
    c = { id: r.id, name: r.name, sym: (r.symbol || '').toUpperCase(), rank: r.market_cap_rank, img: (r.image || {}).small, desc: ((r.description || {}).ko || (r.description || {}).en || '').replace(/<[^>]+>/g, '').slice(0, 900), ko: !!(r.description || {}).ko,
      cats: (r.categories || []).filter(x => x && !BADCAT.test(x)).slice(0, 5), gen: r.genesis_date, px: (md.current_price || {}).usd, mc: (md.market_cap || {}).usd, fdv: (md.fully_diluted_valuation || {}).usd, vol: (md.total_volume || {}).usd,
      circ: md.circulating_supply, tot: md.total_supply, max: md.max_supply, ath: (md.ath || {}).usd, athP: (md.ath_change_percentage || {}).usd, athD: (md.ath_date || {}).usd,
      links: [['홈페이지', (L.homepage || [])[0]], ['백서', L.whitepaper], ['블록 탐색기', (L.blockchain_site || []).find(Boolean)], ['X', L.twitter_screen_name ? 'https://x.com/' + L.twitter_screen_name : ''], ['깃허브', ((L.repos_url || {}).github || [])[0]]].filter(x => x[1] && /^https?:\/\//.test(x[1])) };
    store.set('cgInfo_' + base, { t: Date.now(), d: c }) }
  const cap = c.max || c.tot, unl = cap && c.circ ? Math.min(100, c.circ / cap * 100) : null;
  box.innerHTML = `<div class="of-ih">${c.img ? `<img src="${esc(c.img)}" alt="" width="34" height="34">` : ''}<div><b>${esc(c.name)}</b> <span class="dim">${esc(c.sym)}${c.rank ? ' · 시가총액 ' + c.rank + '위' : ''}</span><div class="of-cats">${c.cats.map(x => `<span>${esc(x)}</span>`).join('')}</div></div></div>
    <div class="of-kv"><div><span>시가총액</span><b class="num">${usd(c.mc)}</b></div><div><span>완전 희석 가치 (FDV)</span><b class="num">${usd(c.fdv)}</b></div><div><span>시총 ÷ FDV</span><b class="num">${c.mc && c.fdv ? (c.mc / c.fdv * 100).toFixed(0) + '%' : '-'}</b></div>
      <div><span>24시간 거래대금</span><b class="num">${usd(c.vol)}</b></div><div><span>역대 최고가</span><b class="num">${c.ath ? '$' + LC.fmtN(c.ath, c.ath < 1 ? 5 : 2) : '-'}</b><small class="dim">${c.athP != null ? pct(c.athP, 1) + ' · ' + (c.athD || '').slice(0, 10) : ''}</small></div><div><span>시작</span><b class="num">${esc(c.gen || '-')}</b></div></div>
    <div class="of-sup"><div class="of-sup-h"><span>유통량 ${num(c.circ)}</span><span class="dim">총 ${num(c.tot)} · 최대 ${c.max ? num(c.max) : '정해지지 않음'}</span></div>
      ${unl != null ? `<div class="of-bar"><i style="width:${unl.toFixed(1)}%"></i></div><small class="dim">${unl.toFixed(1)}%가 풀렸어요${unl < 99.5 ? ` · 남은 ${(100 - unl).toFixed(1)}%는 앞으로 풀릴 수 있어요 (정확한 언락 날짜는 공개 무료 자료가 없어 넣지 않았어요)` : ''}</small>` : ''}</div>
    ${c.desc ? `<p class="of-desc">${esc(c.desc)}${c.desc.length >= 900 ? '…' : ''}</p>${c.ko ? '' : '<small class="dim">설명은 영어 원문이에요.</small>'}` : ''}
    <div class="of-links">${c.links.map(([n, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(n)} ↗</a>`).join('')}</div>
    <p class="muted of-note">자료: 코인게코 공개 정보 (6시간마다 새로).</p>`;
  return c }

const OF = LC.oflow = {
  TABS, gexCalc,
  open(tab){
    tab = TABS.some(t => t[0] === tab) ? tab : store.get('ofTab', 'prem');
    const v = LC.app && LC.app.v, coinOf = () => { const b = v && LC.assets ? LC.assets.coinBase(v.sym) : 'BTC'; return b };
    LC.modal('수급 자료', `<div class="of-tabs">${TABS.map(([k, n]) => `<button data-t="${k}">${n}</button>`).join('')}</div><div class="of-box"></div>`, mb => {
      const box = mb.querySelector('.of-box'); let st = { prem: ['BTC', 'ETH', 'SOL'].includes(coinOf()) ? coinOf() : 'BTC', gex: coinOf() === 'ETH' ? 'ETH' : 'BTC', gw: 'all' };
      const go = async t => { tab = t; store.set('ofTab', t); mb.querySelectorAll('.of-tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === t)); box.innerHTML = LC.skel ? LC.skel(6) : '<div class="empty">불러오는 중…</div>';
        const sym = v && v.market !== 'hl' ? v.sym : 'BTCUSDT';
        try{ if(t === 'prem') await prem(box, st.prem); else if(t === 'basis') await basis(box, sym); else if(t === 'gex') await gex(box, st.gex, st.gw); else await info(box, sym) }
        catch(e){ if(tab === t) box.innerHTML = `<div class="empty">자료를 못 받았어요 (${esc(String(e && e.message || e).slice(0, 80))}). 잠시 뒤 다시 열어 주세요.</div>` } };
      mb.querySelector('.of-tabs').onclick = e => { const b = e.target.closest('[data-t]'); if(b) go(b.dataset.t) };
      box.onclick = e => { const b = e.target.closest('button'); if(!b) return; if(b.dataset.c){ if(tab === 'prem') st.prem = b.dataset.c; else st.gex = b.dataset.c; go(tab) } if(b.dataset.w){ st.gw = b.dataset.w; go(tab) } };
      go(tab) }, 'mid') }
};
})();
