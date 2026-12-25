/* 봉 창고: 스캐너와 지표가 같이 쓰는 지난 봉이에요. 코인 · 시간봉마다 한 번만 길게 받고, 다음부터는 그 뒤에 새로 생긴 봉만 받아 붙여요.
   받은 봉은 브라우저 저장소(IndexedDB)에도 남겨서, 사이트를 새로 열어도 처음부터 다시 받지 않아요 (바이낸스 요청 무게: 봉 1,000개는 5, 새 봉 몇 개는 1).
   같은 봉을 여럿이 한꺼번에 달라고 하면 한 번만 받아서 나눠 줘요 */
(() => {
const SEC = { '1m':60, '3m':180, '5m':300, '15m':900, '30m':1800, '1h':3600, '2h':7200, '4h':14400, '6h':21600, '8h':28800, '12h':43200, '1d':86400, '3d':259200, '1w':604800 };
const PRE = 'bar:', IDX = 'barIdx', KEEP = 8 * 864e5, MAXK = 400, HOT = 1e4;   /* 여드레 넘게 안 쓴 것은 지우고, 400묶음까지만 남겨요 (한 묶음 48KB쯤). HOT = 방금 받은 것을 그대로 쓰는 시간 */
const M = new Map(), BUSY = new Map(), DIRTY = new Set(), NODB = new Set(); let tm = 0;
const toBar = x => ({ time: Math.floor(x[0] / 1000), open: +x[1], high: +x[2], low: +x[3], close: +x[4], volume: +x[5] });
const pack = c => { const a = new Float64Array(c.length * 6); c.forEach((b, i) => { i *= 6; a[i] = b.time; a[i + 1] = b.open; a[i + 2] = b.high; a[i + 3] = b.low; a[i + 4] = b.close; a[i + 5] = b.volume }); return a };
const unpack = a => { const c = []; for(let i = 0; i + 5 < a.length; i += 6) c.push({ time: a[i], open: a[i + 1], high: a[i + 2], low: a[i + 3], close: a[i + 4], volume: a[i + 5] }); return c };
const last = c => c[c.length - 1].time;
/* 가진 것 꺼내기: 메모리, 없으면 저장소에서 한 번 */
const held = async k => { if(M.has(k) || NODB.has(k)) return M.get(k); NODB.add(k); let d = null; try{ d = await LC.idb.get(PRE + k) }catch(e){} if(M.has(k)) return M.get(k);
  if(!d || d.v !== 1 || !d.a || d.a.length < 18 || Date.now() - d.t > KEEP) return; const c = unpack(d.a), o = { c, full: d.full || 0, cap: c.length, at: 0, sv: last(c) };   /* cap = 새 봉을 붙인 뒤에도 남겨 둘 봉 수 */ M.set(k, o); return o };
const put = (k, o, sec) => { M.set(k, o); if(o.c.length > 3 && sec >= 300 && (!o.sv || (last(o.c) - o.sv) / sec >= 48)){ DIRTY.add(k); if(!tm) tm = setTimeout(flush, 4000) } return o.c };
async function pull(k, market, sym, tf, want){
  const sec = SEC[tf], url = n => `${LC.EP[market].rest}/klines?symbol=${sym}&interval=${tf}&limit=${n}`, o = sec ? await held(k) : null, now = Date.now(), bar = t => Math.floor(t / 1000 / sec);
  if(o && o.c.length > 3 && o.c.length >= Math.min(want, o.full || want) * 0.9){ const L = last(o.c), n = Math.ceil((now / 1000 - L) / sec) + 2;
    if(now - o.at < HOT && bar(o.at) === bar(now)) return o.c;
    if(n <= 499){ const add = (await LC.getJSON(url(Math.max(3, n)))).map(toBar);
      /* 겹치는 마감된 봉의 값이 다르면(저장해 둔 것이 상했거나 거래소가 고친 것) 처음부터 다시 받아요 */
      if(add.length && add[0].time <= L){ const by = new Map(add.filter(b => b.time < L).map(b => [b.time, b])); let bad = false; for(let i = o.c.length - 2; i >= 0 && o.c[i].time >= add[0].time; i--){ const b = by.get(o.c[i].time); if(!b || b.close !== o.c[i].close || b.high !== o.c[i].high || b.low !== o.c[i].low){ bad = true; break } }
        if(!bad){ const t0 = add[0].time, c = o.c.filter(b => b.time < t0).concat(add).slice(-Math.max(1000, o.cap || 0)); return put(k, { ...o, c, at: now }, sec) } } } }
  const c = (await LC.getJSON(url(want))).map(toBar); return put(k, { c, full: c.length < want ? c.length : 0, cap: want, at: now, sv: 0 }, sec || 0) }
/* market 'futures' · 'spot', want = 필요한 봉 수. 마지막 봉은 아직 진행 중인 봉이에요. 돌려주는 목록은 부를 때마다 새것이라 고쳐 써도 돼요 */
const bars = (market, sym, tf, want = 1000) => { const k = market + '|' + sym + '|' + tf, b = BUSY.get(k); if(b && b.want >= want) return b.pr.then(c => c.slice(-want));
  const o = { want }; o.pr = (b ? b.pr.catch(() => {}) : Promise.resolve()).then(() => pull(k, market, sym, tf, want)).finally(() => { if(BUSY.get(k) === o) BUSY.delete(k) }); BUSY.set(k, o); return o.pr.then(c => c.slice(-want)) };
/* 저장소에 적기: 한가할 때 하나씩. 진행 중인 마지막 봉은 빼요 */
async function flush(){ tm = 0; if(LC.moving && LC.moving(400)){ tm = setTimeout(flush, 1500); return } const L = [...DIRTY]; DIRTY.clear(); if(!L.length) return;
  try{ const ix = (await LC.idb.get(IDX).catch(() => null)) || {}; for(const k of L){ const o = M.get(k); if(!o || o.c.length < 4) continue; const c = o.c.slice(0, -1); await LC.idb.set(PRE + k, { v: 1, t: Date.now(), full: o.full, a: pack(c) }); o.sv = last(c); ix[k] = Date.now() }
    const old = Object.keys(ix).sort((a, b) => ix[b] - ix[a]).filter((k, i) => i >= MAXK || Date.now() - ix[k] > KEEP); for(const k of old){ delete ix[k]; await LC.idb.del(PRE + k) } await LC.idb.set(IDX, ix) }catch(e){} }
/* 목록에 없는 묶음(탭 여러 개가 같이 적다가 빠진 것) 지우기: 켠 뒤 한 번 */
const tidy = async () => { try{ const ix = (await LC.idb.get(IDX)) || {}, ks = (await LC.idb.keys()) || []; for(const k of ks) if(typeof k === 'string' && k.startsWith(PRE) && !ix[k.slice(PRE.length)] && !DIRTY.has(k.slice(PRE.length))) await LC.idb.del(k) }catch(e){} };
/* 코인을 많이 훑을 때 메모리에서 치우기 (저장소에는 남아요) */
bars.drop = (market, sym, tfs) => tfs.forEach(tf => { const k = market + '|' + sym + '|' + tf; if(!BUSY.has(k) && !DIRTY.has(k)){ M.delete(k); NODB.delete(k) } });
bars.flush = flush; bars.M = M; bars.forget = () => { M.clear(); NODB.clear() };
LC.bars = bars; if(document.addEventListener) document.addEventListener('DOMContentLoaded', () => setTimeout(() => LC.still ? LC.still(6e4, null, 2000).then(tidy) : tidy(), 9e4));
})();
