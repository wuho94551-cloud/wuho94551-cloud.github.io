/* 5초 · 15초봉: 거래소가 주지 않는 초 단위 봉을 직접 만들어요.
   현물은 바이낸스 1초봉을 받아 묶고, 선물은 최근 체결(aggTrades)을 받아 묶어요. 그다음부터는 실시간 체결로 이어 그려요 (chartview.onTrade) */
(() => {
const SEC = { '5s': 5, '15s': 15 };
/* 한 번에 받는 양: 현물은 1초봉 몇 장(1장 = 1,000초), 선물은 체결 몇 장(1장 = 1,000건) */
const KP = { '5s': 5, '15s': 10 }, TP = 8;
const kPage = (sym, q) => LC.getJSON(`${LC.EP.spot.rest}/klines?symbol=${sym}&interval=1s&limit=1000${q}`, undefined, 1);
const tPage = (sym, q) => LC.getJSON(`${LC.EP.futures.rest}/aggTrades?symbol=${sym}&limit=1000${q}`, undefined, 1);
/* 1초봉 → n초봉 */
const fromK = (rows, n) => { const out = []; let b = null;
  for(const k of rows){ const t = Math.floor(k[0] / 1000 / n) * n;
    if(!b || b.time !== t){ b = { time: t, open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5], tbv: +k[9] }; out.push(b) }
    else { b.high = Math.max(b.high, +k[2]); b.low = Math.min(b.low, +k[3]); b.close = +k[4]; b.volume += +k[5]; b.tbv += +k[9] } }
  return out };
/* 체결 → n초봉 (체결 번호 순서) */
const fromT = (rows, n) => { const out = []; let b = null;
  for(const x of rows){ const t = Math.floor(x.T / 1000 / n) * n, p = +x.p, q = +x.q, buy = !x.m;
    if(!b || b.time !== t){ if(b && t < b.time) continue; b = { time: t, open: p, high: p, low: p, close: p, volume: q, tbv: buy ? q : 0 }; out.push(b) }
    else { if(p > b.high) b.high = p; if(p < b.low) b.low = p; b.close = p; b.volume += q; if(buy) b.tbv += q } }
  return out };
/* 이어 붙인 체결 묶음: 앞 장의 마지막 번호가 다음 장 첫 번호 바로 앞일 때만 이어요 (빈 곳이 생기면 거기서 멈춰요) */
const chain = (tail, older) => { let rows = tail; for(const r of older){ if(!Array.isArray(r) || !r.length) break; const keep = r.filter(x => +x.a < +rows[0].a); if(!keep.length || +keep[keep.length - 1].a !== +rows[0].a - 1) break; rows = keep.concat(rows) } return rows };
/* 앞쪽 봉은 처음부터 다 받은 게 아닐 수 있어서 버리고, 남은 첫 봉의 첫 체결 번호를 기억해요 (과거 더 받기는 그 앞에서 이어요) */
const cut = (rows, n, o) => { const out = fromT(rows, n); if(out.length < 2) return []; const t1 = out[1].time * 1000, f = rows.find(x => x.T >= t1); if(o.v && f) o.v._secFid = +f.a; return out.slice(1) };
const S = LC.secs = {
  SEC, is: tf => !!SEC[tf],
  /* o.since(초): 그 봉부터 지금까지 (끊겼다 붙을 때). o.end(ms): 그 앞 과거. 둘 다 없으면 최근.
     다 못 메우면 결과에 reload가 붙어요 (차트를 통째로 다시 받아요) */
  async klines(market, sym, tf, o = {}){ const n = SEC[tf]; if(!n) return [];
    if(market === 'spot'){
      if(o.since){ if(Date.now() - o.since * 1000 > 36e5) return Object.assign([], { reload: true }); let from = o.since * 1000, all = [];
        for(let i = 0; i < 4; i++){ const r = await kPage(sym, '&startTime=' + from); if(!Array.isArray(r) || !r.length) break; all = all.concat(r); if(r.length < 1000) return fromK(all, n); from = +r[r.length - 1][0] + 1000 }
        return Object.assign(fromK(all, n), { reload: true }) }
      const end = o.end || Date.now(), P = o.pages || KP[tf];
      const pages = await Promise.all(Array.from({ length: P }, (_, i) => kPage(sym, '&endTime=' + (end - i * 1e6)).catch(e => { if(!i) throw e; return [] })));
      const by = new Map(); for(const r of pages){ if(!Array.isArray(r) || !r.length) break; r.forEach(k => by.set(k[0], k)) }
      const all = [...by.values()].sort((a, b) => a[0] - b[0]), out = fromK(all, n); return all.length && (all[0][0] / 1000) % n ? out.slice(1) : out }
    if(o.since){ if(Date.now() - o.since * 1000 > 18e5) return Object.assign([], { reload: true }); const t0 = o.since * 1000; let all = [], r = await tPage(sym, `&startTime=${t0}&endTime=${t0 + 36e5 - 1}`), full = false;
      for(let i = 0; Array.isArray(r) && r.length; i++){ all = all.concat(r); full = r.length >= 1000; if(!full || i >= 4) break; r = await tPage(sym, '&fromId=' + (+r[r.length - 1].a + 1)) }
      const out = fromT(all.filter(x => x.T >= t0), n); return full ? Object.assign(out, { reload: true }) : out }
    const P = o.pages || TP;
    if(o.end){ const f = o.v && o.v._secFid; if(!f || f <= 0) return [];
      const older = await Promise.all(Array.from({ length: P }, (_, i) => { const id = f - 1000 * (i + 1); return id + 1000 <= 0 ? [] : tPage(sym, '&fromId=' + Math.max(0, id)).catch(() => []) }));
      const first = older[0]; if(!Array.isArray(first) || !first.length) return []; const tail = first.filter(x => +x.a < f); if(!tail.length) return [];
      const rows = chain(tail, older.slice(1)).filter(x => x.T <= o.end); return +rows[0].a <= 0 ? fromT(rows, n) : cut(rows, n, o) }
    const last = await tPage(sym, ''); if(!Array.isArray(last) || !last.length) return []; const a0 = +last[0].a;
    const older = await Promise.all(Array.from({ length: P - 1 }, (_, i) => { const id = a0 - 1000 * (i + 1); return id + 1000 <= 0 ? [] : tPage(sym, '&fromId=' + Math.max(0, id)).catch(() => []) }));
    return cut(chain(last, older), n, o) } };
})();
