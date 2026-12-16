/* 주문 흐름 ④ 거래소 합산 미결제약정: 바이낸스 · 바이비트 · OKX 무기한 선물의 미결제약정(달러)을 더해 한 줄로 봐요.
   - 세 곳 모두 지난 기록을 주는 만큼(바이낸스는 최근 30일, 한 번에 500칸) 그려요. 다 있는 구간만 더해서 선이 갑자기 뛰지 않아요.
   - 바이비트는 코인 개수로 줘서 그 시각의 차트 종가를 곱해 달러로 바꿔요. OKX는 달러 값을 그대로 써요.
   - 하이퍼리퀴드는 지난 기록을 안 줘서 선에는 빼고, 지금 값만 범례에 보여요.
   - 처음엔 넉넉히 받고, 그 뒤 1분마다는 최근 몇 칸만 받아 이어 붙여요. */
(() => {
const DEFS = LC.IND.DEFS;
const PMS = { '5m': 3e5, '15m': 9e5, '30m': 18e5, '1h': 36e5, '4h': 144e5, '1d': 864e5 };
const PER = tf => { const ms = LC.TFMS[tf] || 6e4; return ms <= 3e5 ? '5m' : ms <= 9e5 ? '15m' : ms <= 18e5 ? '30m' : ms <= 72e5 ? '1h' : ms <= 432e5 ? '4h' : '1d' };
const BYP = { '5m': '5min', '15m': '15min', '30m': '30min', '1h': '1h', '4h': '4h', '1d': '1d' };
const OKP = { '5m': '5m', '15m': '15m', '30m': '30m', '1h': '1H', '4h': '4H', '1d': '1Dutc' };
const N = 500, EX = ['bn', 'by', 'ok'], NAME = { bn: '바이낸스', by: '바이비트', ok: 'OKX' }, COL = { bn: '#f0b90b', by: '#ff7a45', ok: '#9aa4b2' };
const C = new Map();
const baseOf = sym => sym.replace(/USDT$/, '').replace(/^1000+/, '');
const HL = 'https://api.hyperliquid.xyz/info';

/* 거래소마다 [시각(ms), 달러] */
const SRC = {
  bn: async (sym, per, lim) => { const r = await LC.getJSON(`${LC.EP.futures.data}/openInterestHist?symbol=${sym}&period=${per}&limit=${Math.min(500, lim)}`);
    if(!Array.isArray(r)) throw new Error('응답이 이상해요'); return r.map(x => [+x.timestamp, +x.sumOpenInterestValue]) },
  by: async (sym, per, lim, px) => { const out = []; let cur = '';
    for(let pg = 0; pg < 3 && out.length < lim; pg++){
      const r = await LC.getJSON(`https://api.bybit.com/v5/market/open-interest?category=linear&symbol=${sym}&intervalTime=${BYP[per]}&limit=${Math.min(200, lim - out.length)}${cur ? '&cursor=' + encodeURIComponent(cur) : ''}`);
      if(!r || r.retCode !== 0 || !r.result || !Array.isArray(r.result.list)) throw new Error((r && r.retMsg) || '응답이 이상해요');
      r.result.list.forEach(x => out.push([+x.timestamp, +x.openInterest])); cur = r.result.nextPageCursor; if(!cur || !r.result.list.length) break }
    return out.map(([t, q]) => [t, q * px(t)]) },
  ok: async (sym, per, lim, px) => { const id = baseOf(sym) + '-USDT-SWAP', out = []; let end = '';
    for(let pg = 0; pg < 5 && out.length < lim; pg++){
      const r = await LC.getJSON(`https://www.okx.com/api/v5/rubik/stat/contracts/open-interest-history?instId=${id}&period=${OKP[per]}&limit=${Math.min(100, lim - out.length)}${end ? '&end=' + end : ''}`);
      if(!r || String(r.code) !== '0' || !Array.isArray(r.data)) throw new Error((r && r.msg) || '응답이 이상해요'); if(!r.data.length) break;
      r.data.forEach(x => { const t = +x[0], usd = +x[3]; out.push([t, usd > 0 ? usd : +x[2] * px(t)]) }); end = String(Math.min(...r.data.map(x => +x[0]))) }
    return out } };

/* 그 시각의 차트 종가 (바이비트 코인 개수 → 달러) */
const pxOf = v => { const c = v && v.candles || []; return t => { if(!c.length) return 0; const s = t / 1000; let lo = 0, hi = c.length - 1; if(s >= c[hi].time) return c[hi].close; if(s <= c[0].time) return c[0].close;
  while(hi - lo > 1){ const m = (lo + hi) >> 1; if(c[m].time <= s) lo = m; else hi = m } return c[lo].close } };

async function load(sym, per, v){ const k = sym + '|' + per, ms = PMS[per]; let st = C.get(k);
  if(st && st.busy) return st.busy;
  if(!st){ st = { k, sym, per, m: { bn: new Map(), by: new Map(), ok: new Map() }, err: {}, t: 0, hl: null }; C.set(k, st); if(C.size > 12) C.delete(C.keys().next().value) }
  if(Date.now() - st.t < 45e3) return st;
  st.busy = (async () => { const px = pxOf(v), full = !st.t || Date.now() - st.t > 8 * ms;
    await Promise.all(EX.map(async ex => { try{ const rows = await SRC[ex](sym, per, full || !st.m[ex].size ? N : 12, px), m = st.m[ex];
        rows.forEach(([t, x]) => { if(isFinite(t) && isFinite(x) && x > 0) m.set(Math.floor(t / ms) * ms, x) });
        if(m.size > N + 100){ const ks = [...m.keys()].sort((a, b) => a - b); ks.slice(0, m.size - N - 50).forEach(x => m.delete(x)) }
        delete st.err[ex] }catch(e){ st.err[ex] = (e && e.message) || '못 받았어요' } }));
    /* 하이퍼리퀴드: 지금 값만 */
    try{ const r = await LC.fetchT(HL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: 'metaAndAssetCtxs' }) }, 8000).then(x => x.ok ? x.json() : null);
      const i = r && r[0] && r[0].universe ? r[0].universe.findIndex(u => u.name === baseOf(sym)) : -1, cx = i >= 0 && r[1] && r[1][i];
      st.hl = cx ? +cx.openInterest * +(cx.markPx || cx.oraclePx) : null }catch(e){ st.hl = null }
    st.t = Date.now(); st.busy = null; return st })();
  return st.busy }

/* 세 곳이 다 있는 시각만 더해요. 한 곳이 한두 칸 비면 앞 값을 이어 써요 */
function series(st){ const ms = PMS[st.per], inc = EX.filter(ex => st.m[ex].size > 2); if(!inc.length) return { inc, rows: [] };
  const t0 = Math.max(...inc.map(ex => Math.min(...st.m[ex].keys()))), T = [...new Set(inc.flatMap(ex => [...st.m[ex].keys()]))].filter(t => t >= t0).sort((a, b) => a - b);
  const last = {}, seen = {}, rows = [];
  for(const t of T){ let ok = true; const row = { t, tot: 0 };
    for(const ex of inc){ const x = st.m[ex].get(t); if(x != null){ last[ex] = x; seen[ex] = t } else if(!(seen[ex] != null && t - seen[ex] <= 3 * ms)){ ok = false; break }
      row[ex] = last[ex]; row.tot += last[ex] }
    if(ok) rows.push(row) }
  return { inc, rows } }

const fmtU = x => '$' + LC.fmtBig(x);
DEFS.OIX = { label: '거래소 합산 미결제약정 (바이낸스 · 바이비트 · OKX)', overlay: false, async: true, futuresOnly: true, big: true,
  params: { view: '합계' }, labels: { view: '보기' }, selects: { view: ['합계', '거래소별'] },
  colors: ['#f0b90b', COL.bn, COL.by, COL.ok], series: [{ key: 'o', type: 'area', name: '합계' }, { key: 'bn', type: 'line', name: '바이낸스' }, { key: 'by', type: 'line', name: '바이비트' }, { key: 'ok', type: 'line', name: 'OKX' }],
  title: p => p.view === '거래소별' ? 'OI 거래소별' : 'OI 합산',
  fetch: async ctx => { const v = ctx.v, ind = ctx.ind, per = PER(ctx.tf), st = await load(ctx.sym, per, v), S = series(st), each = ctx.p && ctx.p.view === '거래소별';
    if(ind){ ind._oix = { st, S, per }; if(v && v.renderLegendInds){ const sig = JSON.stringify(DEFS.OIX.chips(ind, v).map(c => c.label)); if(ind._oixSig !== sig){ ind._oixSig = sig; setTimeout(() => { try{ v.renderLegendInds() }catch(e){} }, 0) } } }
    const pt = (r, k) => ({ time: Math.floor(r.t / 1000), value: r[k] });
    return { o: each ? [] : S.rows.map(r => pt(r, 'tot')), bn: each && S.inc.includes('bn') ? S.rows.map(r => pt(r, 'bn')) : [], by: each && S.inc.includes('by') ? S.rows.map(r => pt(r, 'by')) : [], ok: each && S.inc.includes('ok') ? S.rows.map(r => pt(r, 'ok')) : [] } },
  chips: (ind, v) => { const X = ind._oix; if(!X) return [{ k: 'x', label: '받는 중…', tip: '' }]; const { st, S } = X, L = [], r = S.rows[S.rows.length - 1];
    if(r){ const ago = S.rows.find(x => x.t >= r.t - 864e5), ch = ago && ago !== r ? (r.tot / ago.tot - 1) * 100 : null;
      L.push({ k: 'tot', label: `합계 ${fmtU(r.tot)}${ch != null ? ` · 24시간 ${ch > 0 ? '+' : ''}${ch.toFixed(1)}%` : ''}`, tip: `${S.inc.map(ex => NAME[ex]).join(' · ')} 무기한 선물 미결제약정을 더한 값이에요 (${X.per} 간격).` });
      L.push({ k: 'sh', label: S.inc.map(ex => `${NAME[ex]} ${Math.round(r[ex] / r.tot * 100)}%`).join(' · '), tip: '합계에서 거래소마다 차지하는 몫이에요.' }) }
    else L.push({ k: 'x', label: st.t ? '자료 없음' : '받는 중…', tip: '' });
    if(st.hl > 0) L.push({ k: 'hl', label: `하이퍼리퀴드 지금 ${fmtU(st.hl)}`, tip: '하이퍼리퀴드는 지난 기록을 안 줘서 선에는 빠져 있어요. 지금 값만이에요.' });
    EX.forEach(ex => { if(st.err[ex]) L.push({ k: 'e' + ex, label: `${NAME[ex]} 못 받음`, tip: st.err[ex] + ' · 이 거래소에 없는 종목이면 빼고 더해요.' }) });
    return L } };
DEFS.OIX.cat = '주문 흐름'; DEFS.OIX.desc = '바이낸스 · 바이비트 · OKX 미결제약정을 더해서 봐요 (하이퍼리퀴드는 지금 값만)';
LC.IND.META.OIX = ['주문 흐름', DEFS.OIX.desc];
Object.assign(LC.IND.GUIDE || {}, { OIX: { tf: '5분~일봉. 바이낸스가 최근 30일치만 줘서 그만큼 그려요.',
  col: [['#f0b90b', '노랑 면 = 세 거래소 합계'], [COL.bn, '거래소별: 노랑 = 바이낸스'], [COL.by, '주황 = 바이비트'], [COL.ok, '회색 = OKX']],
  sig: '가격이 오르는데 합계도 늘면 새 돈이 들어오며 오르는 거고, 가격만 오르고 합계가 줄면 숏이 손절하며 오르는 쪽이에요. 한 거래소만 크게 늘면 그쪽에 쏠린 포지션이라 그 거래소 펀딩 · 청산을 같이 보세요.',
  by: '바이낸스는 달러 값, 바이비트는 코인 개수 × 그때 종가, OKX는 달러 값이에요. 세 곳이 다 있는 구간만 더해요.' } });
if(LC.indPick){ const TG = LC.indPick.TAGS; ['미결제', 'OI', '합산', '거래소별', '바이비트', 'OKX', '주문 흐름'].forEach(t => { TG[t] = [...new Set([...(TG[t] || []), 'OIX'])] }) }
LC.oiagg = { C, series, load };
})();
