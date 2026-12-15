/* 주문 흐름 ③ 거래소별 현물 CVD: 바이낸스 · 코인베이스 · 바이비트 현물의 시장가 매수 − 매도 누적을 한 칸에 겹쳐 봐요.
   - 바이낸스 현물: 봉마다 매수 체결량이 들어 있어서 지난 기록까지 다 그려요 (선물 차트를 봐도 같은 코인의 현물로).
   - 코인베이스(코인-USD) · 바이비트 현물: 켜 둔 뒤의 체결을 실시간으로 1분씩 모아 그 뒤부터 그려요 (이 기기에 12시간 보관, 처음엔 최근 체결 조금 받아 채움).
   거래소마다 거래량이 크게 달라서 선마다 높이를 따로 맞춰요(모양 비교용). 숫자는 범례에서 봐요. */
(() => {
const MIN = 6e4, KEEP = 720 * MIN;
const minOf = ms => Math.floor(ms / MIN) * MIN;
const S = new Map(), BN = new Map();
const baseOf = sym => (LC.assets && LC.assets.base ? LC.assets.base(sym) : sym.replace(/USDT$/, '')).replace(/^1000+/, '');

/* 거래소 하나의 연결 + 1분 델타 */
const EX = {
  cb: { name: '코인베이스', url: () => 'wss://ws-feed.exchange.coinbase.com', pid: b => b + '-USD',
    sub: (ws, b) => ws.send(JSON.stringify({ type: 'subscribe', product_ids: [b + '-USD'], channels: ['matches'] })),
    msg: (st, d) => { if(d.type === 'error'){ st.err = '코인베이스에 없는 종목이에요'; st.dead = true; return } if(d.type !== 'match' && d.type !== 'last_match') return;
      const t = Date.parse(d.time); if(d.type === 'match') X.put(st, t, d.side === 'sell' ? +d.size : -+d.size) },   /* side는 걸려 있던 쪽: sell이면 시장가 매수 */
    rest: async (st, b) => { const r = await LC.getJSON(`https://api.exchange.coinbase.com/products/${b}-USD/trades?limit=1000`); return Array.isArray(r) ? r.map(x => ({ t: Date.parse(x.time), d: x.side === 'sell' ? +x.size : -+x.size, id: +x.trade_id })) : [] } },
  by: { name: '바이비트', url: () => 'wss://stream.bybit.com/v5/public/spot', ping: { op: 'ping' },
    sub: (ws, b) => ws.send(JSON.stringify({ op: 'subscribe', args: ['publicTrade.' + b + 'USDT'] })),
    msg: (st, d) => { if(d.success === false && d.op === 'subscribe'){ st.err = '바이비트 현물에 없는 종목이에요'; st.dead = true; return } if(!d.topic || !Array.isArray(d.data)) return;
      d.data.forEach(x => X.put(st, +x.T, x.S === 'Buy' ? +x.v : -+x.v)) },
    rest: async (st, b) => { const r = await LC.getJSON(`https://api.bybit.com/v5/market/recent-trade?category=spot&symbol=${b}USDT&limit=60`); const L = r && r.result && r.result.list; return Array.isArray(L) ? L.map(x => ({ t: +x.time, d: x.side === 'Buy' ? +x.size : -+x.size })) : [] } }
};

const X = LC.xcvd = {
  S, BN, EX, baseOf,
  get(ex, base){ const k = ex + '|' + base; let st = S.get(k);
    if(!st){ st = { k, ex, base, mins: new Map(), up: [], ver: 0, used: Date.now(), err: '', dead: false, dirty: false, t0: Date.now() }; S.set(k, st); this.start(st) }
    st.used = Date.now(); return st },
  async start(st){ const E = EX[st.ex];
    try{ const s = await LC.idb.get('xcvd:' + st.k); if(s && s.v === 1){ const lim = Date.now() - KEEP; (s.mins || []).forEach(([mt, d]) => { if(mt >= lim) st.mins.set(mt, (st.mins.get(mt) || 0) + d) }); st.up = (s.up || []).filter(u => u[1] >= lim).concat(st.up) } }catch(e){}
    if(S.get(st.k) !== st) return;
    /* 이어서 실시간: 연결된 동안을 [시작, 끝] 구간으로 적어 둬요 (그 안에 통째로 든 분만 다 본 걸로) */
    st.ws = LC.openWS(E.url(), d => { if(S.get(st.k) !== st) return; E.msg(st, d); if(st.dead){ try{ st.ws.close() }catch(e){} } }, ok => { const now = Date.now(), u = st.up[st.up.length - 1];
        if(ok){ if(!u || u[1] !== Infinity) st.up.push([now, Infinity]) } else if(u && u[1] === Infinity) u[1] = now; st.ver++; st.dirty = true },
      ws => E.sub(ws, st.base));
    if(E.ping) st.ws.keepAlive(E.ping, 20000);
    /* 처음 한 번: 최근 체결 조금 (연결 전 몇 분을 채워요) */
    try{ const R = await E.rest(st, st.base); if(R.length && S.get(st.k) === st){ const live = st.up.length ? st.up[st.up.length - 1][0] : Date.now(), t0 = Math.min(...R.map(x => x.t));
        R.forEach(x => { if(x.t < live) this.put(st, x.t, x.d, true) }); if(isFinite(t0) && t0 < live){ const u = st.up[st.up.length - 1]; if(u && u[0] === live) u[0] = t0 } } }catch(e){} },
  put(st, t, d, quiet){ if(!(t > 0) || !isFinite(d)) return; const mt = minOf(t); st.mins.set(mt, (st.mins.get(mt) || 0) + d); if(!quiet) st.ver++; st.dirty = true;
    if(st.mins.size > 760){ const lim = Date.now() - KEEP; for(const k of [...st.mins.keys()]) if(k < lim) st.mins.delete(k) } },
  /* [t0, t1)를 통째로 봤는지 */
  full(st, t0, t1){ const e = Math.min(t1, Date.now()); return st.up.some(u => u[0] <= t0 && u[1] >= e) },
  async save(st){ if(!st.dirty) return; st.dirty = false; const lim = Date.now() - KEEP;
    try{ await LC.idb.set('xcvd:' + st.k, { v: 1, mins: [...st.mins.entries()].filter(([mt]) => mt >= lim).map(([mt, d]) => [mt, +d.toPrecision(7)]), up: st.up.map(u => [u[0], u[1] === Infinity ? Date.now() : u[1]]).filter(u => u[1] >= lim).slice(-50) }) }catch(e){} },
  close(st){ this.save(st); try{ st.ws && st.ws.close() }catch(e){} if(S.get(st.k) === st) S.delete(st.k) },
  /* 바이낸스 현물 봉 (매수 체결량 포함): 종목 · 분봉마다 1,000봉, 30초마다 끝 두 봉만 새로 */
  bn(base, tf, onNew){ const k = base + '|' + tf; let o = BN.get(k);
    if(!o){ o = { k, rows: null, at: 0, busy: false, none: false }; BN.set(k, o) }
    if(!o.busy && !o.none && Date.now() - o.at > 30000){ o.busy = true; const full = !o.rows, sym = base + 'USDT';
      LC.getJSON(`${LC.EP.spot.rest}/klines?symbol=${sym}&interval=${tf}&limit=${full ? 1000 : 3}`).then(r => { if(!Array.isArray(r)) return; const add = r.map(x => ({ time: Math.floor(x[0] / 1000), d: 2 * +x[9] - +x[5] }));
          if(full) o.rows = add; else { const m = new Map(o.rows.map(x => [x.time, x])); add.forEach(x => m.set(x.time, x)); o.rows = [...m.values()].sort((a, b) => a.time - b.time).slice(-1500) } o.at = Date.now(); onNew && onNew() })
        .catch(e => { if(e && /400/.test(e.message || '')) o.none = true; o.at = Date.now() }).finally(() => { o.busy = false }) }
    return o }
};
setInterval(() => { const now = Date.now(); S.forEach(st => { if(st.dirty && now - (st.savedAt || st.t0) > 60000){ st.savedAt = now; X.save(st) } if(now - st.used > 120000) X.close(st) }) }, 15000);
/* 거래소별 CVD를 켠 칸: 새 체결이 쌓였으면 3초마다 다시 그리고, 범례 상태 글자가 바뀌었을 때만 범례를 고쳐요 */
setInterval(() => { const app = LC.app; if(!app || !app.views || document.hidden) return;
  app.views.forEach(v => { const ind = !v.dead && v.inds && v.inds.find(i => i.key === 'CVDX' && !i.hidden && !i.tfOff); if(!ind) return; const base = baseOf(v.sym);
    const ver = ['cb', 'by'].map(ex => { const st = S.get(ex + '|' + base); return st ? st.ver + (st.dead ? 'd' : '') : '-' }).join(',');
    if(ind._xv !== ver){ ind._xv = ver; v.computeInd(ind, true) }
    const ch = (ind.def.chips(ind, v) || []).map(c => c.label).join('|'); if(ind._xc !== ch){ ind._xc = ch; v.renderLegendInds() } }) }, 3000);
addEventListener('pagehide', () => S.forEach(st => X.save(st)));
document.addEventListener('visibilitychange', () => { if(document.hidden) S.forEach(st => X.save(st)) });

const okTf = tf => (LC.TFMS[tf] || 0) >= 6e4 && LC.TFMS[tf] <= 4 * 36e5;
const DEFS = LC.IND.DEFS;
DEFS.CVDX = { label: '거래소별 현물 CVD (바이낸스 · 코인베이스 · 바이비트)', overlay: false, params: {}, colors: ['#f0b90b', '#4f8cff', '#ff7a45'],
  series: [{ key: 'b', type: 'line', name: '바이낸스 현물' }, { key: 'c', type: 'line', name: '코인베이스', scale: 'cvx1', margins: { top: .12, bottom: .12 } }, { key: 'y', type: 'line', name: '바이비트 현물', scale: 'cvx2', margins: { top: .12, bottom: .12 } }],
  title: () => 'CVD 거래소별',
  calc: (c, p, sty, v) => { const out = { b: [], c: [], y: [] }; if(!v || v.market === 'hl' || !c.length) return out; const base = baseOf(v.sym), tf = LC.TFMS[v.tf] || 6e4;
    /* 바이낸스 현물: 현물 차트면 지금 봉 그대로, 선물이면 같은 코인 현물 봉을 따로 받아요 */
    if(v.market === 'spot'){ let cum = 0; c.forEach(b => { if(b.tbv == null) return; cum += 2 * b.tbv - b.volume; out.b.push({ time: b.time, value: cum }) }) }
    else if(tf >= 6e4){ const o = X.bn(base, v.tf, () => { const ind = v.inds.find(i => i.key === 'CVDX'); if(ind && !v.dead) v.computeInd(ind, true) });
      if(o.rows){ const m = new Map(o.rows.map(x => [x.time, x.d])), t0 = c[0].time; let cum = 0; c.forEach(b => { const d = m.get(b.time); if(d == null || b.time < t0) return; cum += d; out.b.push({ time: b.time, value: cum }) }) } }
    /* 코인베이스 · 바이비트: 다 본 첫 봉부터 0에서, 못 본 구간은 비워요 */
    if(okTf(v.tf)) [['cb', 'c'], ['by', 'y']].forEach(([ex, key]) => { const st = X.get(ex, base); if(st.dead) return; let cum = 0, on = false;
      for(const b of c){ const t0 = b.time * 1000, t1 = t0 + tf; if(t1 < Date.now() - KEEP) continue; const f = X.full(st, t0, t1);
        if(!on){ if(!f) continue; on = true } if(!f){ out[key].push({ time: b.time }); continue }
        for(let mt = t0; mt < t1; mt += MIN) cum += st.mins.get(mt) || 0; out[key].push({ time: b.time, value: cum }) } });
    return out },
  chips: (ind, v) => { if(v.market === 'hl') return [{ k: 'x', label: '바이낸스 종목만', tip: '' }]; const base = baseOf(v.sym), L = [];
    ['cb', 'by'].forEach(ex => { const st = S.get(ex + '|' + base); if(!st) return; const u = st.up[st.up.length - 1], m = u ? Math.round((Date.now() - u[0]) / 6e4) : 0;
      L.push({ k: ex, label: st.dead ? `${EX[ex].name} 없음` : u && u[1] === Infinity ? `${EX[ex].name} ${m >= 60 ? Math.floor(m / 60) + '시간 ' + (m % 60) + '분째' : m + '분째'}` : `${EX[ex].name} 연결 중…`, tip: st.err || '켜 둔 뒤부터 모은 체결이에요. 이 기기에 12시간 보관해요.' }) });
    if(!okTf(v.tf)) L.push({ k: 'tf', label: (LC.TFMS[v.tf] || 0) < 6e4 ? (v.market === 'spot' ? '코인베이스 · 바이비트는 1분봉 이상' : '1분봉 이상에서 보여요') : '코인베이스 · 바이비트는 4시간봉 이하', tip: '' }); return L } };
DEFS.CVDX.cat = '주문 흐름'; DEFS.CVDX.desc = '바이낸스 · 코인베이스 · 바이비트 현물 CVD를 겹쳐 봐요 (코인베이스 · 바이비트는 켜 둔 뒤부터)'; LC.IND.META.CVDX = ['주문 흐름', DEFS.CVDX.desc];
Object.assign(LC.IND.GUIDE || {}, { CVDX: { tf: '1분~1시간봉. 바이낸스 현물은 지난 기록까지, 코인베이스 · 바이비트는 켜 둔 뒤부터 쌓여요.',
  col: [['#f0b90b', '노랑 = 바이낸스 현물'], ['#4f8cff', '파랑 = 코인베이스 (미국 달러)'], ['#ff7a45', '주황 = 바이비트 현물']],
  sig: '세 거래소가 같이 오르면 현물 매수가 넓게 들어오는 거예요. 코인베이스만 따로 오르면 미국 쪽 현물 매수(기관 · ETF 쪽일 수 있음)가 강하다는 뜻으로 많이 봐요. 선마다 높이를 따로 맞춰서 기울기 · 모양을 비교하세요.',
  by: '바이낸스는 봉의 매수 체결량(taker buy), 코인베이스 · 바이비트는 실시간 체결로 직접 셈해요.' } });
if(LC.indPick){ const TG = LC.indPick.TAGS; ['코인베이스', '현물', '거래소별', 'CVD', '주문 흐름', '체결'].forEach(t => { TG[t] = [...new Set([...(TG[t] || []), 'CVDX'])] }) }
})();
