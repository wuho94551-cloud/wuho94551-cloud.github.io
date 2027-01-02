/* 오늘 등락: 오늘 오전 9시(한국, UTC 0시)에 시작한 일봉의 시가와 지금 가격을 견줘요. 거래소가 주는 등락(tickers의 P)은 지난 24시간 기준이라 따로 계산해요.
   시가는 화면에 나온 종목만 일봉 한 개씩 받아서 그날 하루 기억해요 (이 브라우저의 lcx:dayOpen. 동기화하지 않아요).
   화면 쪽은 cell()로 칸을 만들거나 pct()로 값만 읽으면 되고, 아직 시가가 없으면 그때 받기 시작해서 오는 대로 data-dc 칸을 채워요 */
(() => {
const DAY = 864e5, KEY = 'lcx:dayOpen', BY = 'https://api.bybit.com/v5/market/kline', MAX = 4, CALM = 900, MANY = 80, HL_GAP = 2000, RETRY = 30000;
const day = () => Math.floor(Date.now() / DAY), blank = d => ({ d, m: { futures: {}, spot: {}, hl: {} } });
const read = () => { try{ const o = JSON.parse(localStorage.getItem(KEY)); if(o && o.d === day() && o.m && o.m.futures && o.m.spot && o.m.hl) return o }catch(e){} return blank(day()) };
let O = read(), T = {}, Q = [], wait = {}, run = 0, hlAt = 0, hlT = 0, calmT = 0, seenAt = Date.now(), saveT = 0, tellT = 0;
const key = (m, s) => m + '|' + s, tk = (m, s) => ((LC.app && LC.app.tickers || {})[m] || {})[s];
/* 오전 9시가 지나면 새로 시작해요. 보고 있던 중이면 새 시가를 받을 때까지 바로 앞 가격을 시가로 써요 (새 일봉의 시가는 앞 봉의 종가와 거의 같아요) */
function roll(){ const d = day(), now = Date.now(); if(O.d !== d){ T = {}; if(now - seenAt < 5000) for(const m in O.m) for(const s in O.m[m]){ const t = tk(m, s); if(t && t.c) T[key(m, s)] = t.c } O = read(); Q = []; wait = {} } seenAt = now }
/* 다른 탭이 받아 둔 시가와 합쳐서 저장해요 */
function save(){ clearTimeout(saveT); saveT = setTimeout(() => { const o = read(); if(o.d !== O.d) return; for(const m in O.m) Object.assign(o.m[m], O.m[m]); O = o; try{ localStorage.setItem(KEY, JSON.stringify(o)) }catch(e){} }, 1500) }
async function load({ m, s, pri }){ const t0 = O.d * DAY; let r;
  /* 바이낸스가 잠깐 막았으면 바이비트의 오늘 시가로 대신해요 (값이 아주 조금 달라서 저장하지 않아요) */
  if(m === 'futures' && LC.netCool()){ const b = await LC.getJSON(`${BY}?category=linear&symbol=${s}&interval=D&limit=1`, 10000), k = b && b.result && b.result.list && b.result.list[0]; if(!k || +k[0] !== t0 || !(+k[1] > 0)) throw new Error('대신 쓸 시가가 없어요'); T[key(m, s)] = +k[1]; tell(); throw new Error('바이낸스가 풀리면 다시 받아요') }
  if(m === 'hl') r = (await LC.hlm.klines(s, '1d', 0, 2)).slice(-1).map(b => [b.time * 1000, b.open]);
  else r = await LC.getJSON(`${LC.EP[m].rest}/klines?symbol=${s}&interval=1d&limit=1`, 10000, pri);
  const k = Array.isArray(r) && r[r.length - 1]; if(!k || +k[0] !== t0 || !(+k[1] > 0) || O.d * DAY !== t0) throw new Error('오늘 일봉이 아직 없어요');
  O.m[m][s] = +k[1]; delete T[key(m, s)]; save(); tell() }
/* 기다리는 줄에서 지금 보낼 수 있는 것부터. 하이퍼리퀴드는 요청 한 번이 무거워서 2초에 하나씩 */
function pump(){
  while(run < MAX && Q.length){ const gap = hlAt + HL_GAP - Date.now(), i = Q.findIndex(x => x.m !== 'hl' || gap <= 0);
    if(i < 0){ if(!hlT) hlT = setTimeout(() => { hlT = 0; pump() }, gap); return }
    /* 등락 순 정렬은 종목 수백 개의 시가가 필요해요. 바이낸스 요청을 많이 쓴 1분 동안은 쉬어서 차트와 스캐너가 밀리지 않게 해요 */
    if(Q.length > MANY && Q[i].m !== 'hl' && !Q[i].pri && LC.netUsed(new URL(LC.EP[Q[i].m].rest).host) > CALM){ if(!calmT) calmT = setTimeout(() => { calmT = 0; pump() }, 1500); return }
    const x = Q.splice(i, 1)[0], k = key(x.m, x.s); if(x.m === 'hl') hlAt = Date.now(); run++;
    load(x).then(() => { delete wait[k] }, () => { wait[k] = Date.now() + RETRY }).finally(() => { run--; pump() }) } }
/* wait: 줄에 있거나 받는 중이면 Infinity, 실패했으면 다시 해 볼 시각. pri(지금 차트)는 맨 앞으로 */
function want(m, s, pri){ const k = key(m, s), w = wait[k]; if(!O.m[m] || O.m[m][s] || (m !== 'hl' && !(LC.EP[m] || {}).rest)) return;
  if(w === Infinity){ const i = pri ? Q.findIndex(x => x.m === m && x.s === s) : -1; if(i > 0) Q.unshift(Q.splice(i, 1)[0]); return }
  if(w > Date.now()) return; wait[k] = Infinity; Q[pri ? 'unshift' : 'push']({ m, s, pri: pri ? 1 : 0 }); pump() }
/* 시가를 받으면 칸을 채우고 알려요 (여러 개가 한꺼번에 오니 모아서 한 번) */
function tell(){ if(!tellT) tellT = setTimeout(() => { tellT = 0; document.querySelectorAll('[data-dc]').forEach(el => paint(el)); LC.bus && LC.bus.emit('dayOpen'); LC.app && LC.app.updateHeader && LC.app.updateHeader() }, 120) }
function paint(el, p){ if(p === undefined){ const k = el.dataset.dc, i = k.indexOf('|'); p = pct(k.slice(0, i), k.slice(i + 1)) } const t = text(p), dn = p != null && p < 0, up = p != null && p >= 0;
  if(el.textContent !== t) el.textContent = t; if(el.classList.contains('up') !== up) el.classList.toggle('up', up); if(el.classList.contains('down') !== dn) el.classList.toggle('down', dn) }
/* 오늘 등락 (%). px를 안 주면 목록의 지금 가격으로. 모르면 null */
function pct(m, s, px, pri){ roll(); const o = O.m[m] && O.m[m][s]; if(!o) want(m, s, pri); const a = o || T[key(m, s)], p = px || (tk(m, s) || {}).c; return a && p ? (p / a - 1) * 100 : null }
const text = p => p == null ? '-' : LC.fmtChg(p);
LC.day = { TIP: '오늘 오전 9시(한국)에 시작한 일봉의 시가와 지금 가격을 견준 등락이에요', pct, paint, text, open: (m, s) => { roll(); return (O.m[m] || {})[s] || T[key(m, s)] || null },
  cls: p => p == null ? '' : p >= 0 ? 'up' : 'down',
  cell: (m, s, tag = 'span', c = '') => { const p = pct(m, s); return `<${tag} class="num ${c} ${LC.day.cls(p)}" data-dc="${LC.esc(key(m, s))}">${text(p)}</${tag}>` } };
})();
