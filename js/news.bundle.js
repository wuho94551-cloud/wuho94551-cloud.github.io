/* js/util.js */
/* 공용 도구: 저장소, 포맷, 거래소 주소, 웹소켓, 소리, 알림창 */
window.LC = window.LC || {};
LC.FONT = "-apple-system, BlinkMacSystemFont, 'Trebuchet MS', Roboto, Ubuntu, 'Noto Sans KR', 'Malgun Gothic', sans-serif";
LC.panels = LC.panels || [];
/* 휴대폰에서 화면 전체가 확대된 채 굳는 것 막기 (차트 페이지만: viewport에 user-scalable=no가 있는 페이지).
   차트는 두 손가락 확대를 직접 처리하니까 화면 전체 확대는 막고, 그래도 확대돼 버리면(아이폰 입력칸 자동 확대 등) 원래 크기로 되돌려요. */
(() => {
  const vp = document.querySelector('meta[name=viewport]'); if(!vp || !/user-scalable=no/.test(vp.content)) return;
  const base = vp.content;
  /* 아이폰 사파리는 user-scalable=no를 무시하므로 확대 제스처 자체를 막아요 */
  ['gesturestart', 'gesturechange', 'gestureend'].forEach(t => document.addEventListener(t, e => e.preventDefault(), { passive: false }));
  /* 아래 touchmove 처리는 아이폰·아이패드 사파리(GestureEvent가 있는 브라우저)에만 붙여요. 다른 휴대폰에 붙이면 계산이 바쁠 때 스크롤이 그 계산을 기다려서 멈칫해요 */
  if(window.GestureEvent) document.addEventListener('touchmove', e => { if(e.scale != null && e.scale !== 1 && e.cancelable) e.preventDefault() }, { passive: false });
  /* 빠르게 두 번 톡 쳐서 확대되는 건 CSS(touch-action: manipulation)로 막아요 */
  /* 그래도 확대돼 있으면 되돌리기: viewport 내용을 잠깐 바꿨다 돌려놓으면 브라우저가 배율을 1로 다시 잡아요 */
  const reset = () => { vp.content = base.replace('maximum-scale=1', 'maximum-scale=1.0'); requestAnimationFrame(() => { vp.content = base; window.scrollTo(window.scrollX, window.scrollY) }) };
  LC.zoomReset = reset;
  const V = window.visualViewport; if(!V) return; let tm = 0;
  const check = () => { clearTimeout(tm); if(V.scale <= 1.01) return;
    tm = setTimeout(() => { const a = document.activeElement; if(V.scale > 1.01 && !(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) reset() }, 600) };
  V.addEventListener('resize', check); document.addEventListener('focusout', () => setTimeout(check, 50));
})();
(() => {
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const store = {
  get(k, d){ try{ const v = localStorage.getItem('lc_'+k); return v ? JSON.parse(v) : d }catch(e){ return d } },
  set(k, v){ try{ localStorage.setItem('lc_'+k, JSON.stringify(v)); return true }catch(e){ storeFull(k); return false } }
};
/* 브라우저 저장 공간(약 5MB)이 차서 저장이 안 되면 30초에 한 번 알려요 */
let fullAt = 0;
function storeFull(k){ if(Date.now() - fullAt < 30000) return; fullAt = Date.now();
  setTimeout(() => LC.toast && LC.toast('저장 공간이 가득 차서 방금 바꾼 내용을 저장하지 못했어요 (' + k + '). 작도 목록이나 일지에서 안 쓰는 것을 지워 주세요.', 'alert', 9000)) }
/* 큰 자료(일지 차트 그림)는 IndexedDB에 둬요. 용량이 훨씬 커요 */
const idb = (() => { let p;
  const open = () => p || (p = new Promise((res, rej) => { if(!window.indexedDB) return rej(new Error('no idb')); const r = indexedDB.open('wuho', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error) }));
  const run = (mode, fn) => open().then(db => new Promise((res, rej) => { const t = db.transaction('kv', mode), q = fn(t.objectStore('kv')); t.oncomplete = () => res(q && q.result); t.onerror = t.onabort = () => rej(t.error) }));
  return { get: k => run('readonly', s => s.get(k)), set: (k, v) => run('readwrite', s => s.put(v, k)), del: k => run('readwrite', s => s.delete(k)) } })();
const TF = [['1m','1분'],['3m','3분'],['5m','5분'],['15m','15분'],['30m','30분'],['1h','1시간'],['2h','2시간'],['4h','4시간'],['6h','6시간'],['8h','8시간'],['12h','12시간'],['1d','1일'],['3d','3일'],['1w','1주'],['1M','1달']];
/* 1달은 날 수가 달마다 달라서 30일로 어림해요. 봉이 끝나는 시각은 tfEnd로 정확히 셈해요 */
const TFMS = {'1m':6e4,'3m':18e4,'5m':3e5,'15m':9e5,'30m':18e5,'1h':36e5,'2h':72e5,'4h':144e5,'6h':216e5,'8h':288e5,'12h':432e5,'1d':864e5,'3d':2592e5,'1w':6048e5,'1M':2592e6};
/* 봉 하나가 끝나는(다음 봉이 시작하는) 시각(ms). t = 그 봉의 시작 시각(초). 1달봉은 다음 달 1일 0시(UTC) */
const tfEnd = (tf, t) => { if(tf === '1M'){ const d = new Date(t * 1000); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) } return t * 1000 + (TFMS[tf] || 6e4) };
/* 거래소마다 없는 분봉: 하이퍼리퀴드는 6시간봉이 없어요 (바이비트 예비 시세는 8시간·3일봉이 없어서 그때는 예비 없이 바이낸스만 써요) */
const tfOk = (market, tf) => !(market === 'hl' && tf === '6h');
const EP = {
  futures:{ rest:'https://fapi.binance.com/fapi/v1', data:'https://fapi.binance.com/futures/data',
            ws:'wss://fstream.binance.com/market/ws', wsPub:'wss://fstream.binance.com/public/ws' },
  hl:{ rest:'', ws:'', wsPub:'' },
  spot:{ rest:'https://api.binance.com/api/v3', ws:'wss://stream.binance.com:9443/ws', wsPub:'wss://stream.binance.com:9443/ws' }
};
const autoPrec = v => { v = Math.abs(v); return v>=1000?1 : v>=100?2 : v>=1?3 : v>=0.01?5 : 7 };
const fmtN = (v, d) => (v==null || isNaN(v)) ? '-' : Number(v).toLocaleString('en-US',{minimumFractionDigits:d, maximumFractionDigits:d});
const fmtPx = v => fmtN(v, autoPrec(v));
const fmtBig = v => { v = Number(v); const a = Math.abs(v);
  return a>=1e9 ? (v/1e9).toFixed(2)+'B' : a>=1e6 ? (v/1e6).toFixed(2)+'M' : a>=1e3 ? (v/1e3).toFixed(1)+'K' : v.toFixed(a<10?2:0) };
const fmtPct = v => (v>=0?'+':'') + Number(v).toFixed(2) + '%';
/* 변동률: 색과 함께 ▲▼도 붙여요 (색만으로 구분하지 않게) */
const fmtChg = v => v == null || isNaN(v) ? '-' : (v > 0 ? '▲ ' : v < 0 ? '▼ ' : '') + Math.abs(+v).toFixed(2) + '%';
const pad = n => String(n).padStart(2,'0');
const fmtClock = ms => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` };
const fmtDur = ms => { ms = Math.max(0, ms); const h = Math.floor(ms/36e5), m = Math.floor(ms%36e5/6e4), s = Math.floor(ms%6e4/1e3);
  return h>0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}` };
/* 응답이 멈춰도 로딩이 끝없이 이어지지 않게 시간 제한을 둬요 */
/* 데이터 건강 기록: 바깥 주소(호스트)마다 마지막 응답 시간과 연속 실패 횟수를 적어 둬요. 아래 상태줄이 이걸 보여 줘요 */
const health = {};
const hmark = (u, ok, ms, err) => { let host = ''; try{ host = new URL(u, location.href).host }catch(e){ return } if(!host || host === location.host) return;
  const h = health[host] || (health[host] = { n:0, fail:0, streak:0, ms:0 }); h.n++; h.t = Date.now();
  if(ok){ h.streak = 0; h.ms = h.ms ? h.ms * .6 + ms * .4 : ms; h.okAt = h.t } else { h.fail++; h.streak++; h.err = String(err || '').slice(0, 80) } };
function fetchT(u, opt = {}, ms = 12000){ const c = new AbortController(), t = setTimeout(() => c.abort(), ms), t0 = Date.now();
  return fetch(u, { ...opt, signal: c.signal }).then(r => { hmark(u, r.ok, Date.now() - t0, r.status); return r }, e => { const slow = e && e.name === 'AbortError'; hmark(u, false, 0, slow ? '응답 없음' : (e && e.message) || '연결 실패'); throw slow ? new Error('응답이 너무 늦어요') : e }).finally(() => clearTimeout(t)) }
/* 바이낸스 요청 한도 지키기
   거래소는 같은 인터넷 주소에서 1분에 쓸 수 있는 요청 무게를 정해 둬요 (선물 2400, 현물 6000). 넘기면 429, 그 뒤에도 계속 보내면 418로 몇 분에서 며칠까지 막아요.
   우호 탭을 여러 개 열어도 주소는 하나라서, 탭끼리 최근 1분 사용량과 쉬는 시각을 localStorage로 같이 봐요 (동기화·백업에 안 들어가게 lcx: 이름).
   보통 요청은 한도의 약 58%, 지금 보는 차트를 불러오는 요청은 약 83%까지만 쓰고, 넘칠 것 같으면 차례를 기다려요.
   같은 주소를 동시에 부르면 한 번만 보내고, 전체 종목 시세처럼 큰 목록은 20초 동안 기억해서 다른 탭과도 나눠 써요. */
const RL = { 'fapi.binance.com': [1400, 2000], 'api.binance.com': [3500, 5000] };
const lsJ = (k, d) => { try{ const v = localStorage.getItem(k); return v ? JSON.parse(v) : d }catch(e){ return d } };
const lsS = (k, v) => { try{ localStorage.setItem(k, JSON.stringify(v)) }catch(e){} };
const coolUntil = {}, coolMsg = {};
const coolOf = host => Math.max(coolUntil[host] || 0, +lsJ('lcx:cool:' + host, 0) || 0);
function setCool(host, until, why){ until = Math.min(until, Date.now() + 3 * 864e5); coolUntil[host] = Math.max(coolUntil[host] || 0, until);
  if(until > (+lsJ('lcx:cool:' + host, 0) || 0)) lsS('lcx:cool:' + host, until);
  const mk = 'lcx:coolMsg:' + host, last = Math.max(coolMsg[host] || 0, +lsJ(mk, 0) || 0);
  if(Date.now() - last > 5 * 6e4){ coolMsg[host] = Date.now(); lsS(mk, Date.now()); const d = new Date(until), hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`, who = /binance/.test(host) ? '바이낸스' : host;
    setTimeout(() => LC.toast && LC.toast(`${who}가 ${why === 418 ? '요청이 너무 많다고 잠깐 막아서' : '요청이 많다고 해서'} ${hm}까지 새 요청을 쉬어요. 가격은 실시간 연결로 계속 들어와요.`, 'alert', 9000)) }
  LC.bus && LC.bus.emit('netCool', { host, until }) }
/* 요청 하나의 무게 (바이낸스 안내 기준, 모르는 건 1~2) */
const wOf = url => { const p = url.pathname, q = url.searchParams, lim = +q.get('limit') || 500, one = q.has('symbol'), spot = url.host === 'api.binance.com';
  if(p.startsWith('/futures/data/')) return 1;
  if(/[kK]lines$/.test(p)) return spot ? 2 : lim < 100 ? 1 : lim < 500 ? 2 : lim <= 1000 ? 5 : 10;
  if(p.endsWith('/ticker/24hr')) return one ? (spot ? 2 : 1) : (spot ? 80 : 40);
  if(p.endsWith('/ticker/price') || p.endsWith('/ticker/bookTicker')) return one ? (spot ? 2 : 1) : (spot ? 4 : 2);
  if(p.endsWith('/premiumIndex')) return one ? 1 : 10;
  if(p.endsWith('/depth')) return spot ? (lim <= 100 ? 5 : lim <= 500 ? 25 : lim <= 1000 ? 50 : 250) : (lim <= 50 ? 2 : lim <= 100 ? 5 : lim <= 500 ? 10 : 20);
  if(p.endsWith('/exchangeInfo')) return spot ? 20 : 1;
  if(p.endsWith('/aggTrades')) return spot ? 4 : 20;
  return spot ? 2 : 1 };
const usedW = host => { const now = Math.floor(Date.now() / 1000); let s = 0; for(const [t, w] of lsJ('lcx:rl:' + host, [])) if(now - t < 61) s += w; return s };
const spendW = (host, w) => { const now = Math.floor(Date.now() / 1000), L = lsJ('lcx:rl:' + host, []).filter(([t]) => now - t < 61), z = L[L.length - 1];
  if(z && z[0] === now) z[1] += w; else L.push([now, w]); lsS('lcx:rl:' + host, L) };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const coolErr = () => Object.assign(new Error('요청을 잠시 쉬는 중이에요'), { cool: true });
async function slot(host, w, pri){ const cap = RL[host][pri ? 1 : 0], t0 = Date.now();
  for(;;){ if(coolOf(host) > Date.now()) throw coolErr();
    const u = usedW(host); if(u + w <= cap || u === 0){ spendW(host, w); return }
    if(Date.now() - t0 > (pri ? 25000 : 120000)) throw new Error('요청이 밀려 있어요');
    await sleep(400 + Math.random() * 600) } }
/* 같은 주소 동시 요청은 하나로 묶고, 큰 목록은 잠깐 기억해요. 다른 탭이 받은 큰 목록도 BroadcastChannel로 받아 둬요 */
const INF = new Map(), MEMO = new Map();
const memoMs = url => { if(url.searchParams.has('symbol')) return 0; const p = url.pathname; return /\/ticker\/(24hr|price|bookTicker)$|\/premiumIndex$/.test(p) ? 20000 : p.endsWith('/exchangeInfo') ? 6e5 : 0 };
let BC = null; try{ BC = new BroadcastChannel('lcx-net'); BC.onmessage = e => { const d = e.data || {}; if(d.u && typeof d.text === 'string' && d.t && Date.now() - d.t < 6e5) MEMO.set(d.u, { t: d.t, text: d.text }) } }catch(e){}
/* pri: 지금 보는 차트를 불러오는 요청이면 1 (한도를 조금 더 쓰고 덜 기다려요) */
async function getJSON(u, ms, pri){ let url = null; try{ url = new URL(u) }catch(e){} const host = url ? url.host : '';
  if(!url || !RL[host]){ if(coolOf(host) > Date.now()) throw coolErr(); const r = await fetchT(u, {}, ms);
    if(r.status === 429 || r.status === 418){ const ra = +r.headers.get('retry-after'); setCool(host, Date.now() + (ra > 0 ? ra * 1000 : 6e4), r.status); throw coolErr() }
    if(!r.ok) throw new Error(r.status); return r.json() }
  const keep = memoMs(url), m = MEMO.get(u); if(keep && m && Date.now() - m.t < keep) return JSON.parse(m.text);
  if(coolOf(host) > Date.now()) throw coolErr();
  if(!INF.has(u)) INF.set(u, (async () => { try{
      await slot(host, wOf(url), pri);
      const r = await fetchT(u, {}, ms);
      if(r.status === 429 || r.status === 418){ let until = 0; try{ const j = await r.json(), mm = /until (\d{12,14})/.exec((j && j.msg) || ''); if(mm) until = +mm[1] + 3000 }catch(e){}
        const ra = +r.headers.get('retry-after'); if(!until && ra > 0) until = Date.now() + ra * 1000; if(!until) until = Date.now() + (r.status === 418 ? 10 * 6e4 : 65000);
        setCool(host, until, r.status); throw coolErr() }
      if(!r.ok) throw new Error(r.status);
      const text = await r.text(); if(keep){ const t = Date.now(); MEMO.set(u, { t, text }); try{ BC && BC.postMessage({ u, t, text }) }catch(e){} } return text
    } finally { INF.delete(u) } })());
  return JSON.parse(await INF.get(u)) }
/* 지금 쉬는 중이면 끝나는 시각(ms), 아니면 0 */
const netCool = (host = 'fapi.binance.com') => { const c = coolOf(host); return c > Date.now() ? c : 0 };
/* 최근 1분 동안 이 주소(모든 탭 합계)에 쓴 요청 무게 */
const netUsed = (host = 'fapi.binance.com') => usedW(host);

/* 자동 재연결 웹소켓. onOpen(ws)에서 구독 메시지를 보낼 수 있어요 */
let visAt = 0; document.addEventListener('visibilitychange', () => { if(!document.hidden) visAt = Date.now() });
/* 체결(aggTrade) 연결은 같은 시장·종목이면 하나만 열고 여럿이 같이 들어요. close()는 내 몫만 빼고, 아무도 안 들으면 닫아요 */
/* 체결강도 = 매수 체결량 ÷ 매도 체결량 × 100. 초마다 모아 최근 5분까지 들고 있어요 (100보다 크면 사는 쪽이 더 많이 체결됨) */
const tStr = () => { const m = new Map(), at = Date.now(); return { at,
  add(T, q, buy){ const k = Math.floor((T || Date.now()) / 1000); let o = m.get(k); if(!o){ o = [0, 0]; m.set(k, o); if(m.size > 360){ const lim = k - 300; for(const key of [...m.keys()]) if(key < lim) m.delete(key) } } o[buy ? 0 : 1] += +q || 0 },
  get(sec, now = Date.now()){ const lim = Math.floor(now / 1000) - sec; let b = 0, s = 0; m.forEach((o, k) => { if(k > lim){ b += o[0]; s += o[1] } }); return s > 0 ? b / s * 100 : b > 0 ? Infinity : null } } };
const tStrTxt = v => v == null ? '-' : !isFinite(v) || v >= 999.95 ? '999%+' : v.toFixed(1) + '%';
const TH = {};
function tradeHub(mkt, sym, fn){
  const k = mkt + '|' + sym.toLowerCase(); let h = TH[k];
  if(!h){ h = TH[k] = { fns:new Set() }; h.ws = openWS(`${EP[mkt].ws}/${sym.toLowerCase()}@aggTrade`, m => h.fns.forEach(f => { try{ f(m) }catch(e){} })) }
  h.fns.add(fn); let done = false;
  return { close(){ if(done) return; done = true; h.fns.delete(fn); if(!h.fns.size){ try{ h.ws.close() }catch(e){} if(TH[k] === h) delete TH[k] } }, send(){}, keepAlive(){} };
}
const SKEW = {};
async function clockSkew(mkt){
  const s = SKEW[mkt]; if(s && Date.now() - s.t < 6e5) return s.v; if(!EP[mkt] || !EP[mkt].rest) return 0;
  try{ const a = Date.now(), r = await getJSON(`${EP[mkt].rest}/time`, 4000), b = Date.now(); const v = r.serverTime - (a + b)/2; SKEW[mkt] = { t: Date.now(), v }; return v }catch(e){ return s ? s.v : 0 } }
/* 열려 있는 실시간 연결 모음: 인터넷이 다시 붙거나 탭으로 돌아오면 기다리지 않고 바로 다시 연결해요 */
const LIVE = new Set();
const kick = () => LIVE.forEach(s => s.kick());
window.addEventListener('online', kick);
window.addEventListener('offline', () => LIVE.forEach(s => s.drop()));
document.addEventListener('visibilitychange', () => { if(!document.hidden) LIVE.forEach(s => s.check()) });
function openWS(url, onMsg, onState, onOpen, opt = {}){
  if(!/^wss?:\/\/[a-z]/i.test(url)) return { close(){}, send(){}, keepAlive(){} };   /* 하이퍼리퀴드 종목처럼 바이낸스 주소가 없는 경우 */
  let ws, closed = false, retry = 0, ping, last = Date.now(), timer = null;
  /* 연결은 살아 있는데 한동안(기본 90초, 봉 스트림은 20초) 아무 소식이 없으면 멈춘 것으로 보고 다시 연결해요 (탭을 안 볼 땐 건너뛰어요) */
  const stale = opt.stale || 90000;
  const dog = setInterval(() => { if(closed){ clearInterval(dog); return } if(!document.hidden && ws && ws.readyState === 1 && Date.now() - Math.max(last, visAt) > stale){ last = Date.now(); try{ ws.close() }catch(e){} } }, Math.min(15000, stale / 2));
  const go = () => {
    clearTimeout(timer); timer = null; if(closed) return;
    ws = new WebSocket(url); last = Date.now();
    ws.onopen = () => { retry = 0; last = Date.now(); onState && onState(true); onOpen && onOpen(ws) };
    ws.onmessage = e => { last = Date.now(); try{ onMsg(JSON.parse(e.data)) }catch(x){ console.error(x) } };
    ws.onclose = () => { if(closed) return; onState && onState(false); clearTimeout(timer);
      /* 오프라인이면 다시 붙을 때(online)까지 기다려요. 아니면 1·2·4·8·10초 간격으로 */
      if(navigator.onLine !== false) timer = setTimeout(go, Math.min(1e4, 1000 * 2 ** retry++)) };
    ws.onerror = () => { try{ ws.close() }catch(e){} };
  };
  const me = {
    kick(){ if(closed || (ws && ws.readyState <= 1)) return; retry = 0; go() },
    drop(){ if(closed || !ws) return; try{ ws.close() }catch(e){} },
    check(){ if(closed || !ws) return; if(ws.readyState > 1){ retry = 0; go() } else if(ws.readyState === 1 && Date.now() - last > stale){ last = Date.now(); try{ ws.close() }catch(e){} } } };
  LIVE.add(me); go();
  return { close(){ closed = true; LIVE.delete(me); clearTimeout(timer); clearInterval(ping); clearInterval(dog); try{ ws.close() }catch(e){} },
           send(m){ try{ ws.readyState === 1 && ws.send(typeof m === 'string' ? m : JSON.stringify(m)) }catch(e){} },
           keepAlive(msg, ms){ ping = setInterval(() => this.send(msg), ms) } };
}

let actx;
function beep(freq = 880, dur = 0.12, vol = 0.15){
  try{
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain();
    o.frequency.value = freq; g.gain.value = vol; o.connect(g); g.connect(actx.destination);
    o.start(); g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + dur); o.stop(actx.currentTime + dur);
  }catch(e){}
}
function toast(msg, cls = '', ms = 5000){
  let box = $('toasts');
  if(!box){ box = document.createElement('div'); box.id = 'toasts'; document.body.appendChild(box) }
  const t = document.createElement('div'); t.className = 'toast ' + cls; t.textContent = msg;
  t.onclick = () => t.remove();
  box.prepend(t); setTimeout(() => t.remove(), ms);
  while(box.children.length > 6) box.lastChild.remove();
}
/* 큰 페이지 알림: 위에 작은 꼬리표, 가운데 굵은 제목, 아래 한 줄 설명. 소리도 같이 내요.
   사이트를 안 보고 있을 땐(다른 탭·다른 프로그램) 윈도우 알림도 띄워요. 탭이 열려 있으면 소리는 나요 */
const TONES = { up:[[660, .12], [880, .16]], down:[[880, .12], [620, .18]], pull:[[740, .07], [740, .07], [520, .16]], alert:[[990, .16], [1320, .18]] };
function chime(tone = 'alert', force){ const v = Math.max(0, Math.min(1, +(store.get('alertVol', 0.6)))); if(!v) return; let t = 0;
  /* 차트 설정 → 알림 → 울릴 때 소리: auto(오르면 오르는 소리, 내리면 내리는 소리) / 한 가지로 고정 / 끔 */
  const pref = force ? tone : store.get('alertTone', 'auto'); if(pref === 'off') return; if(pref !== 'auto' && TONES[pref]) tone = pref;
  (TONES[tone] || TONES.alert).forEach(([f, d]) => { setTimeout(() => beep(f, d + .05, .22 * v), t * 1000); t += d + .04 }) }
let bigQ = [], bigOn = false;
/* 알림 종류: 가격·작도선 / 지표 / 호가 벽. 종류별로 끄거나, 잠깐 조용히 해 둘 수 있고, 울린 건 기록에 남아요 */
const alKind = o => o.tag === '호가 벽' ? 'wall' : o.tag === '급등락' ? 'move' : o.tag === '청산' ? 'liq' : o.tag === '김프' ? 'kimp' : o.tag && o.tag !== '알림' && / 알림$/.test(o.tag) ? 'ind' : 'price';
function bigAlert(o){
  const kind = alKind(o), mute = store.get('alertMute', {}), quiet = +store.get('alertQuiet', 0) > Date.now();
  if(o._test){ bigQ.push(o); if(!bigOn) bigNext(); return }
  try{ const L = store.get('alertLog', []); L.unshift({ t: Date.now(), k: kind, tag: o.tag || '알림', title: o.title, sub: o.sub || '' }); store.set('alertLog', L.slice(0, 60)); store.set('alertUnseen', true); window.dispatchEvent(new Event('lc-alert')) }catch(e){}
  if(mute[kind] || quiet) return;
  chime(o.tone || 'alert');
  try{ if(document.hidden && store.get('alertDesk', true) && 'Notification' in window && Notification.permission === 'granted') new Notification(`${o.tag ? '[' + o.tag + '] ' : ''}${o.title}`, { body: `${o.dirText ? o.dirText + ' · ' : ''}${o.sub || ''}`, tag: 'wuho-' + (o.tag || 'a'), renotify: true }) }catch(e){}
  if(store.get('alertBig', true) === false){ toast(`${o.tag ? '[' + o.tag + '] ' : ''}${o.title}${o.sub ? ' · ' + o.sub : ''}`, o.dir === 'down' ? 'err' : 'ok', 5000); return }   /* 차트 위 큰 알림 끔 → 작은 알림만 */
  bigQ.push(o); if(!bigOn) bigNext() }
function bigNext(){
  const o = bigQ.shift(); if(!o){ bigOn = false; return } bigOn = true;
  const host = document.querySelector('.main') || document.body, el = document.createElement('div'); el.className = 'bigal ' + (o.dir || '') + ' p-' + store.get('alertPos', 'tc');
  el.innerHTML = `${o.tag ? `<span class="ba-tag">${esc(o.tag)}</span>` : ''}<b class="ba-t">${esc(o.title)}</b><span class="ba-s">${o.dirText ? `<i class="ba-d">${esc(o.dirText)}</i>` : ''}${esc(o.sub || '')}</span>`;
  el.title = '누르면 닫혀요'; host.appendChild(el); requestAnimationFrame(() => el.classList.add('in'));
  const end = () => { if(!el.isConnected) return; el.classList.remove('in'); setTimeout(() => { el.remove(); bigNext() }, 250) };
  el.onclick = end; setTimeout(end, o.ms || 6500) }
/* 브라우저는 사용자가 한 번 누른 뒤에야 소리를 허락해요. 첫 클릭 때 소리 장치를 깨워 두면, 다른 탭을 볼 때도 알림 소리가 나요 */
['pointerdown', 'keydown'].forEach(ev => document.addEventListener(ev, () => { try{ actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if(actx.state === 'suspended') actx.resume() }catch(e){} }, { capture:true, passive:true }));
function notify(title, body, o = {}){
  bigAlert({ tag: o.tag || '알림', title, sub: body, dir: o.dir || '', dirText: o.dirText || '', tone: o.tone || 'alert' });
}
/* 공용 모달 */
function modal(title, html, onMount, wide, onClose){
  const bg = document.createElement('div'); bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal ${wide === true ? 'wide' : wide || ''}" role="dialog" aria-label="${esc(title)}"><div class="mh"><b>${esc(title)}</b><button class="x" aria-label="닫기">✕</button></div><div class="mb">${html}</div></div>`;
  let shut = false; const close = () => { if(shut) return; shut = true; bg.remove(); document.removeEventListener('keydown', onKey); onClose && onClose() };
  const onKey = e => { if(e.key === 'Escape') close() };
  bg.addEventListener('mousedown', e => { if(e.target === bg) close() });
  bg.querySelector('.x').onclick = close;
  document.addEventListener('keydown', onKey);
  document.body.appendChild(bg);
  onMount && onMount(bg.querySelector('.mb'), close);
  return close;
}
function download(name, href){ const a = document.createElement('a'); a.href = href; a.download = name; document.body.appendChild(a); a.click(); a.remove() }

const ic = p => `<svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
LC.LG_ICON = { eye: ic('<path d="M1.5 9S4.3 4 9 4s7.5 5 7.5 5-2.8 5-7.5 5S1.5 9 1.5 9z"/><circle cx="9" cy="9" r="2.2"/>'),
  eyeOff: ic('<path d="M3 3l12 12M7.2 4.3A7 7 0 0 1 9 4c4.7 0 7.5 5 7.5 5a12 12 0 0 1-2 2.6M11 13.6a7 7 0 0 1-2 .4C4.3 14 1.5 9 1.5 9a12 12 0 0 1 2.6-3.1"/><path d="M7.5 7.6a2.2 2.2 0 0 0 3 3"/>'),
  gear: ic('<circle cx="9" cy="9" r="2.3"/><path d="M9 1.8v2M9 14.2v2M1.8 9h2M14.2 9h2M3.9 3.9l1.4 1.4M12.7 12.7l1.4 1.4M3.9 14.1l1.4-1.4M12.7 5.3l1.4-1.4"/>'),
  trash: ic('<path d="M3 5h12M7 5V3h4v2M4.5 5l.8 10h7.4l.8-10M7.5 8v4.5M10.5 8v4.5"/>'),
  more: ic('<circle cx="4" cy="9" r=".9" fill="currentColor"/><circle cx="9" cy="9" r=".9" fill="currentColor"/><circle cx="14" cy="9" r=".9" fill="currentColor"/>'),
  up: ic('<path d="M5 11l4-4 4 4"/>'), down: ic('<path d="M5 7l4 4 4-4"/>') };
/* 불러오는 동안 보여 줄 회색 줄 */
const skel = (n = 6, cls = '') => `<div class="skel-wrap ${cls}">${'<div class="skel-row"></div>'.repeat(n)}</div>`;
Object.assign(LC, { health, hmark, clockSkew, tradeHub, tStr, tStrTxt, idb, fetchT, bigAlert, chime, skel, $, esc, store, TF, TFMS, tfEnd, tfOk, EP, autoPrec, fmtN, fmtPx, fmtBig, fmtPct, fmtChg, pad, fmtClock, fmtDur, getJSON, netCool, netUsed, openWS, beep, toast, notify, modal, download });
})();

;
/* js/server.js */
/* 내 도우미 서버(Cloudflare Workers) 연결: 텔레그램 가격 알림, 영어 뉴스 번역, 설정 동기화, 막힌 거래소 공지 */
(() => {
const { store, esc } = LC;
LC.bus = LC.bus || { h:{}, on(k, f){ (this.h[k] = this.h[k] || []).push(f) }, emit(k, d){ (this.h[k] || []).forEach(f => { try{ f(d) }catch(e){ console.error(e) } }) } };
const NOSYNC = /^lc_(newsSeen|cgMeta|trCache|srv|jrImg)/;   /* 일지 그림은 커서 이 기기에만 */
/* 동기화 합치기: 일지와 작도는 통째로 덮어쓰지 않고 기록(id) 단위로 합쳐요.
   지운 기록은 lc_tomb에 지운 시각을 남겨서, 다른 기기의 옛 자료 때문에 되살아나지 않게 해요 (90일 보관) */
const MERGEABLE = k => k === 'lc_journal' || k.startsWith('lc_dr_');
const parse = (s, d) => { try{ const v = JSON.parse(s); return v == null ? d : v }catch(e){ return d } };
const tombPrune = T => { const old = Date.now() - 90 * 864e5; Object.keys(T).forEach(id => { if(!(T[id] > old)) delete T[id] }); return T };
function mergeArr(localStr, remoteStr, T, prefer){
  const L = parse(localStr, []), Rm = parse(remoteStr, []); if(!Array.isArray(L) || !Array.isArray(Rm)) return prefer === 'local' ? localStr : remoteStr;
  const key = it => it && it.id ? 'i:' + it.id : 'j:' + JSON.stringify(it), ts = it => +((it && (it.upd || it.closeAt || it.at)) || 0);
  const [main, other] = prefer === 'local' ? [L, Rm] : [Rm, L], om = new Map(other.map(it => [key(it), it])), seen = new Set(), out = [];
  for(const it of main){ const k = key(it); seen.add(k); const o = om.get(k); out.push(o && ts(o) > ts(it) ? o : it) }
  for(const it of other){ const k = key(it); if(!seen.has(k)){ seen.add(k); out.push(it) } }
  return JSON.stringify(out.filter(it => !(it && it.id && T[it.id])));
}
/* 서버 자료를 이 기기에 반영. prefer 'remote'(받기): 설정은 서버 것으로, 'local'(올리기 전): 설정은 그대로 두고 일지·작도만 합쳐요 */
function applyRemote(data, prefer){
  let changed = false; const T = tombPrune({ ...parse(localStorage.getItem('lc_tomb'), {}), ...parse(data.lc_tomb, {}) });
  const put = (k, v) => { if(localStorage.getItem(k) === v) return; try{ localStorage.setItem(k, v); changed = true }catch(e){} };
  put('lc_tomb', JSON.stringify(T));
  Object.keys(data).forEach(k => { if(!k.startsWith('lc_') || NOSYNC.test(k) || k === 'lc_tomb') return;
    if(MERGEABLE(k)) put(k, mergeArr(localStorage.getItem(k), data[k], T, prefer)); else if(prefer === 'remote') put(k, data[k]) });
  /* 서버에는 없고 이 기기에만 있는 작도에도 지운 기록을 반영해요 */
  Object.keys(localStorage).forEach(k => { if(MERGEABLE(k) && !(k in data)){ const a = parse(localStorage.getItem(k), []); if(Array.isArray(a) && a.some(it => it && it.id && T[it.id])) put(k, JSON.stringify(a.filter(it => !(it && it.id && T[it.id])))) } });
  return changed;
}
/* 지운 기록 표시: 일지·작도를 저장할 때 이전에 있던 id가 빠졌으면 남기고, 되돌리기로 돌아오면 지워요 */
function tombTrack(k, v){ if(!Array.isArray(v)) return; const old = store.get(k, []); if(!Array.isArray(old)) return;
  const now = new Set(v.map(x => x && x.id).filter(Boolean)), T = store.get('tomb', {}); let ch = false;
  old.forEach(x => { if(x && x.id && !now.has(x.id) && !T[x.id]){ T[x.id] = Date.now(); ch = true } });
  now.forEach(id => { if(T[id]){ delete T[id]; ch = true } });
  if(ch) try{ localStorage.setItem('lc_tomb', JSON.stringify(tombPrune(T))) }catch(e){} }
/* 사이트가 기대하는 서버 버전. 이보다 낮으면 새 서버 코드를 붙여넣으라고 알려요 */
const NEED_V = '1.7', oldV = i => !!(i && i.ok !== false && (parseFloat(i.v) || 0) < parseFloat(NEED_V));
const S = LC.srv = {
  need: NEED_V,
  get url(){ return (store.get('srvUrl', '') || '').replace(/\/+$/, '') },
  get code(){ return store.get('srvCode', '') },
  get on(){ return !!this.url },
  info: store.get('srvInfo', null),
  async api(path, opt = {}){
    if(!this.on) throw new Error('서버 주소가 없어요');
    const r = await LC.fetchT(this.url + path, { ...opt, headers: { 'content-type': 'application/json', ...(opt.headers || {}) }, body: opt.body && typeof opt.body !== 'string' ? JSON.stringify(opt.body) : opt.body }, opt.ms || 20000);
    const d = await r.json().catch(() => ({})); if(!r.ok) throw new Error(d.error || ('서버 응답 ' + r.status)); return d;
  },
  /* 내 지표 스캐너 알림을 텔레그램으로 (사이트가 열려 있을 때) */
  pushSig(items){ if(!this.on || !this.code || !store.get('srvPush', false) || !items.length) return; this.api('/push/' + this.code, { method: 'POST', body: { items: items.slice(0, 10) } }).catch(() => {}) },
  async check(){ const d = await this.api('/health'); this.info = d; store.set('srvInfo', d); return d },

  /* 번역: 브라우저에 600개까지 기억해 두고, 새 제목만 서버에 물어봐요 */
  tr: store.get('trCache', {}),
  get trOn(){ return this.on && store.get('srvTr', true) && !!(this.info && this.info.ai) },
  async translate(items, done){
    if(!this.on || !store.get('srvTr', true)) return;
    if(!this.info) await this.check().catch(() => {});
    if(!this.trOn) return;
    items.forEach(x => { if(x.lang === 'en' && this.tr[x.title]) x.ko = this.tr[x.title] });
    const need = [...new Set(items.filter(x => x.lang === 'en' && !x.ko).map(x => x.title))].slice(0, 80);
    for(let i = 0; i < need.length; i += 40){
      try{ const d = await this.api('/translate', { method: 'POST', body: { titles: need.slice(i, i + 40) } }); Object.assign(this.tr, d.map || {}) }catch(e){ break }
    }
    const keys = Object.keys(this.tr); if(keys.length > 600) keys.slice(0, keys.length - 600).forEach(k => delete this.tr[k]);
    store.set('trCache', this.tr);
    items.forEach(x => { if(x.lang === 'en' && this.tr[x.title]) x.ko = this.tr[x.title] });
    done && done();
  },
  async notices(){ if(!this.on) return []; const d = await this.api('/notices?ex=upbit,okx'); return d.items || [] },

  /* 동기화 */
  async newCode(){ const d = await this.api('/sync/new', { method: 'POST' }); store.set('srvCode', d.code); return d.code },
  snapshot(){ const o = {}; for(let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if(k.startsWith('lc_') && !NOSYNC.test(k)) o[k] = localStorage.getItem(k) } return o },
  async upload(){ if(!this.code) await this.newCode();
    try{ const r = await this.api('/sync/' + this.code); if(r && r.data && r.dev && r.dev !== this.dev && applyRemote(r.data, 'local')) this.refreshLocal() }catch(e){}
    const data = this.snapshot(); const d = await this.api('/sync/' + this.code, { method: 'PUT', body: { data, dev: this.dev } }); store.set('srvSyncAt', d.at); return Object.keys(data).length },
  async download(code = this.code){
    const d = await this.api('/sync/' + code); const data = d.data || {}, n = Object.keys(data).length; if(!n) throw new Error('이 코드에는 아직 올린 설정이 없어요');
    applyRemote(data, 'remote'); store.set('srvCode', code); store.set('srvSyncAt', d.at || Date.now()); sessionStorage.srvPulled = 1; return n;
  },

  /* 텔레그램 알림: 차트에 그은 가격 알림선 + 알림 목록의 조건 알림을 모아 서버에 올려요 */
  newId(){ return Math.random().toString(36).slice(2, 10) },
  /* 바이낸스 주식·원자재는 하이퍼리퀴드 같은 종목을 대체 가격으로 붙여요 */
  altOf(sym, m){ if(m !== 'futures' || !LC.assets) return ''; const A = LC.assets; if(A.group(sym, 'futures') === 'coin') return '';
    const k = A.key(sym), hl = Object.keys(((LC.app && LC.app.tickers) || {}).hl || {}); return hl.find(h => A.key(h) === k) || '' },
  lineAlerts(){ const T = (LC.app && LC.app.tickers) || {}, out = [];
    for(let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if(!k.startsWith('lc_dr_')) continue; const sym = k.slice(6), m = sym.includes(':') ? 'hl' : 'futures';
      let items = [], dirty = false; try{ items = JSON.parse(localStorage.getItem(k)) || [] }catch(e){}
      const px = ((T[m] || {})[sym] || (T.spot || {})[sym] || {}).c;
      items.forEach(it => { if(it.type !== 'alert' || !it.pts || !it.pts[0]) return; if(!it.id){ it.id = this.newId(); dirty = true }
        const lv = +it.pts[0].p; out.push({ id: it.id, sym, m, kind: 'price', lv, fired: !!it.fired, dir: it.dir || (px ? (px < lv ? 'up' : 'dn') : null), name: LC.assets ? LC.assets.base(sym) : sym, alt: this.altOf(sym, m), line: true }) });
      if(dirty) localStorage.setItem(k, JSON.stringify(items)) }
    return out },
  get conds(){ return store.get('condAlerts', []) },
  set conds(v){ store.set('condAlerts', v); this.pushAlerts() },
  /* 매매 일지에서 진행 중인 기록의 손절가·목표가도 서버 알림으로 */
  journalAlerts(){ if(!store.get('jrTg', true)) return [];
    return (store.get('journal', []) || []).filter(r => r.status === 'open' && r.entry && r.sym).flatMap(r => { const long = r.side !== 'short', m = r.m || 'futures', nm = LC.assets ? LC.assets.base(r.sym) : r.sym, o = [];
      if(r.stop) o.push({ id:'j' + r.id + 's', sym:r.sym, m, kind:'price', lv:r.stop, dir: long ? 'dn' : 'up', name:nm, alt:this.altOf(r.sym, m), note:`📒 일지 ${long ? '롱' : '숏'} 손절가 도달 (진입 ${r.entry})` });
      if(r.target) o.push({ id:'j' + r.id + 't', sym:r.sym, m, kind:'price', lv:r.target, dir: long ? 'up' : 'dn', name:nm, alt:this.altOf(r.sym, m), note:`📒 일지 ${long ? '롱' : '숏'} 목표가 도달 (진입 ${r.entry})` });
      return o }) },
  collectAlerts(){ return [...this.lineAlerts().filter(a => !a.fired && a.dir), ...this.conds.filter(c => c.on !== false), ...this.journalAlerts()].map(({ fired, line, on, ...a }) => a) },
  pushAlerts(){ if(!this.on || !this.code || !store.get('srvTg', false)) return; clearTimeout(this._at);
    this._at = setTimeout(() => this.api('/alerts/' + this.code, { method: 'PUT', body: { list: this.collectAlerts() } }).then(d => d.done && this.markFired(d.done)).catch(e => console.warn('알림 올리기 실패', e)), 1500) },
  /* 서버에서 울린 가격 알림을 차트의 선에도 반영해요 */
  markFired(ids){ if(!ids || !ids.length) return; const set = new Set(ids), syms = [];
    for(let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if(!k.startsWith('lc_dr_')) continue; let items; try{ items = JSON.parse(localStorage.getItem(k)) || [] }catch(e){ continue }
      let ch = false; items.forEach(it => { if(it.type === 'alert' && it.id && set.has(it.id) && !it.fired){ it.fired = true; ch = true } }); if(ch){ localStorage.setItem(k, JSON.stringify(items)); syms.push(k.slice(6)) } }
    if(syms.length && LC.app) LC.app.views.forEach(v => syms.includes(v.sym) && v.drawings.load()) },
  async pull(){ if(!this.on || !this.code) return null; try{ const d = await this.api('/alerts/' + this.code); this.markFired(d.done); store.set('srvHist', d.hist || []); this.remote = d; return d }catch(e){ return null } },

  /* 알림 목록 창. at: 가격 알림 칸에 미리 넣을 가격 (휴대폰 차트 옆 호가에서 줄을 누르면) */
  alerts(at){
    const A = LC.assets, app = LC.app, v = app && app.active;
    const KIND = { price: '가격', move: '변동률', fund: '펀딩비', vol: '거래대금 급증' };
    const desc = a => a.kind === 'move' ? `${a.win}분 ${a.dir === 'up' ? '+' : a.dir === 'dn' ? '-' : '±'}${a.pct}% 변동` : a.kind === 'fund' ? `펀딩비 ${a.dir === 'dn' ? '≤ -' : a.dir === 'up' ? '≥ ' : '절댓값 ≥ '}${a.lv}%` : a.kind === 'vol' ? `5분 거래대금 ${a.x}배 급증` : `${LC.fmtN(a.lv, app ? app.precOf(a.sym, a.m) : undefined)} ${a.dir === 'up' ? '위로 돌파' : a.dir === 'dn' ? '아래로 이탈' : ''}`;
    const ago = t => { const s = (Date.now() - t) / 1000; return s < 3600 ? Math.max(1, Math.floor(s / 60)) + '분 전' : s < 86400 ? Math.floor(s / 3600) + '시간 전' : Math.floor(s / 86400) + '일 전' };
    LC.modal('알림', `<div class="al">
      <div class="al-add"><div class="al-sym">${v ? A.icon(v.sym, v.market, 22) : ''}<b>${v ? esc(A.base(v.sym)) : '-'}</b><span class="dim">${v ? esc(A.info(v.sym, v.market)[0]) : ''}</span><span class="dim al-hint">다른 종목은 차트에서 바꾼 뒤 추가해요</span></div>
        <div class="al-f"><select id="al-k"><option value="price">가격 도달</option><option value="move">급등락 (변동률)</option><option value="fund">펀딩비</option><option value="vol">거래대금 급증</option></select>
          <span id="al-ps"></span><button class="btn pri" id="al-go">추가</button></div><div class="st" id="al-st"></div></div>
      <div class="al-h"><b>걸어 둔 알림</b><span class="dim" id="al-srv"></span><button class="btn" id="al-hub" style="margin-left:auto">소리 · 팝업 · 종류별 설정</button></div><div id="al-list"></div>
      <div class="al-h"><b>울린 기록</b></div><div id="al-hist"></div></div>`, (mb, close) => {
      const $ = s => mb.querySelector(s), say = (t, bad) => { $('#al-st').textContent = t; $('#al-st').classList.toggle('bad', !!bad) };
      $('#al-hub').onclick = () => LC.alertHub && LC.alertHub();
      const params = () => { const k = $('#al-k').value, px = v && v.last ? v.last.close : 0;
        $('#al-ps').innerHTML = k === 'price' ? `<input id="al-lv" type="number" step="any" value="${at > 0 ? at : px ? +px.toPrecision(6) : ''}"> <span class="dim">지금 ${px ? LC.fmtN(px, v.prec) : '-'}</span>`
          : k === 'move' ? `<select id="al-w"><option>5</option><option selected>15</option><option>60</option><option>240</option></select>분 동안 <select id="al-d"><option value="both">위아래</option><option value="up">상승</option><option value="dn">하락</option></select> <input id="al-p" type="number" step="0.1" value="3" style="width:64px">% 이상`
          : k === 'fund' ? `<select id="al-d"><option value="both">절댓값</option><option value="up">플러스</option><option value="dn">마이너스</option></select> <input id="al-p" type="number" step="0.01" value="0.1" style="width:72px">% 이상 <span class="dim">(8시간 기준)</span>`
          : `최근 1시간 평균보다 <input id="al-p" type="number" step="0.5" value="3" style="width:60px">배 이상`;
        const needSrv = k !== 'price' && !(this.on && this.code && store.get('srvTg', false));
        $('#al-go').disabled = needSrv; say(needSrv ? '이 알림은 서버가 1분마다 확인해요. 더보기 → 내 서버에서 텔레그램을 먼저 연결해 주세요' : k === 'price' ? '차트에 알림선으로 그려지고, 서버가 연결돼 있으면 텔레그램으로도 와요' : '') };
      const render = () => {
        const rows = [...this.lineAlerts(), ...this.conds.map(c => ({ ...c, cond: true }))], srv = this.remote, onSrv = new Set(((srv && srv.list) || []).map(a => a.id));
        $('#al-srv').textContent = !this.on ? '서버 없음: 사이트가 열려 있을 때만 울려요' : !store.get('srvTg', false) ? '텔레그램 보내기가 꺼져 있어요' : srv && srv.linked ? `텔레그램 연결됨 · 서버 ${onSrv.size}개` : '텔레그램 미연결';
        $('#al-list').innerHTML = rows.length ? rows.map(a => `<div class="al-r ${a.fired ? 'fired' : ''} ${a.on === false ? 'off' : ''}" data-id="${esc(a.id)}" data-s="${esc(a.sym)}" data-m="${a.m}">
            ${A.icon(a.sym, a.m, 20)}<b>${esc(A.base(a.sym))}</b><span class="kd">${KIND[a.kind]}</span><span class="ds">${esc(desc(a))}</span>
            <span class="sv">${a.fired ? '울림' : a.on === false ? '꺼짐' : onSrv.has(a.id) ? '📨 서버' : a.line ? '화면' : '대기'}</span>
            <button data-a="go" title="차트로">차트</button>${a.cond ? `<button data-a="tg" title="켜기/끄기">${a.on === false ? '켜기' : '끄기'}</button>` : a.fired ? '<button data-a="re" title="다시 걸기">다시</button>' : ''}<button data-a="del" title="지우기">✕</button></div>`).join('')
          : '<div class="empty">아직 알림이 없어요. 위에서 추가하거나 차트에서 Alt+A로 선을 그어 보세요</div>';
        const H = store.get('srvHist', []);
        $('#al-hist').innerHTML = H.length ? H.map(h => `<div class="al-r" data-s="${esc(h.sym)}" data-m="${h.m}">${A.icon(h.sym, h.m, 20)}<b>${esc(h.name)}</b><span class="ds">${esc(h.text)} · ${esc(h.info || '')}</span><span class="sv">${ago(h.t)}</span><button data-a="go">차트</button></div>`).join('') : '<div class="empty">텔레그램으로 울린 알림이 여기에 쌓여요</div>';
      };
      const editLine = (sym, id, fn) => { const k = 'dr_' + sym, items = store.get(k, []); fn(items, items.findIndex(x => x.id === id)); store.set(k, items); app && app.views.forEach(o => o.sym === sym && o.drawings.load()) };
      $('#al-k').onchange = params;
      $('#al-go').onclick = () => { if(!v) return; const k = $('#al-k').value, num = s => +($(s) || {}).value;
        if(k === 'price'){ const lv = num('#al-lv'); if(!(lv > 0)) return say('가격을 넣어 주세요', true); const px = v.last ? v.last.close : lv;
          editLine(v.sym, null, items => items.push({ type: 'alert', id: this.newId(), dir: px < lv ? 'up' : 'dn', pts: [{ t: v.last ? v.last.time : Math.floor(Date.now() / 1000), p: lv }], color: '#ff9f1c' })); this.pushAlerts(); say('추가했어요') }
        else { const p = num('#al-p'); if(!(p > 0)) return say('숫자를 넣어 주세요', true);
          const c = { id: this.newId(), sym: v.sym, m: v.market, alt: this.altOf(v.sym, v.market), name: A.base(v.sym), kind: k, dir: ($('#al-d') || {}).value || 'both', win: +(($('#al-w') || {}).value || 15), pct: p, lv: p, x: p, on: true };
          this.conds = [...this.conds, c]; say('추가했어요. 서버가 1분마다 확인해요') }
        render() };
      $('#al-list').onclick = $('#al-hist').onclick = e => { const b = e.target.closest('button'), r = e.target.closest('.al-r'); if(!b || !r) return; const { id, s: sym, m } = r.dataset, isCond = this.conds.some(c => c.id === id);
        if(b.dataset.a === 'go'){ close(); app && app.openSymbol(sym, m); return }
        if(b.dataset.a === 'del'){ if(isCond) this.conds = this.conds.filter(c => c.id !== id); else { editLine(sym, id, (items, i) => i >= 0 && items.splice(i, 1)); this.pushAlerts() } }
        if(b.dataset.a === 'tg') this.conds = this.conds.map(c => c.id === id ? { ...c, on: c.on === false } : c);
        if(b.dataset.a === 're'){ const px = (((app && app.tickers[m]) || {})[sym] || {}).c; editLine(sym, id, (items, i) => { if(i >= 0){ const it = items[i]; it.fired = false; it.id = this.newId(); if(px) it.dir = px < it.pts[0].p ? 'up' : 'dn' } }); this.pushAlerts() }
        render() };
      params(); render(); this.pull().then(render);
    }, 'mid');
  },

  /* 자동 동기화: 바뀐 설정은 잠시 뒤 올리고, 열 때 다른 기기에서 바뀐 게 있으면 받아요 */
  get dev(){ let d = store.get('srvDev', ''); if(!d){ d = this.newId(); store.set('srvDev', d) } return d },
  autoQueue(k){ if(!this.on || !this.code || !this.ready || store.get('srvAuto', true) === false || NOSYNC.test('lc_' + k)) return;
    clearTimeout(this._sy); const wait = Math.max(8000, 60000 - (Date.now() - (this._last || 0)));
    this._sy = setTimeout(() => { this._last = Date.now(); this.upload().catch(() => {}) }, wait) },
  /* 합친 결과를 열려 있는 화면에 반영 */
  refreshLocal(){ try{ LC.app && LC.app.views.forEach(v => { if(!v.drawings.drag && !v.drawings.draft) v.drawings.load() }); LC.journal && LC.journal.render() }catch(e){} },
  async autoPull(){
    if(!this.on || !this.code || store.get('srvAuto', true) === false){ this.ready = true; return }
    try{ const d = await this.api('/sync/' + this.code);
      if(d.dev && d.dev !== this.dev && d.at > store.get('srvSyncAt', 0) && Object.keys(d.data || {}).length && !sessionStorage.srvPulled){
        sessionStorage.srvPulled = 1; applyRemote(d.data, 'remote'); store.set('srvSyncAt', d.at);
        LC.toast('다른 기기에서 바꾼 설정을 받아 왔어요. 새로 고칠게요', '', 3000); setTimeout(() => location.reload(), 1200); return }
    }catch(e){}
    this.ready = true;
  },

  /* 설정 창 */
  open(){
    LC.modal('내 서버 · 텔레그램 알림 · 동기화', `<div class="srv">
      <section><h4>서버 주소</h4><p class="dim">Cloudflare에 올린 도우미 서버 주소예요. 예: https://wuho-api.이름.workers.dev</p>
        <div class="row"><input id="sv-url" placeholder="https://…workers.dev" value="${esc(this.url)}"><button class="btn" id="sv-chk">연결 확인</button></div><div id="sv-st" class="st"></div></section>
      <section><h4>설정 동기화</h4><p class="dim">이 코드를 다른 기기에 넣으면 즐겨찾기·지표·그림·레이아웃이 그대로 옮겨져요. 코드는 비밀번호처럼 남에게 보이지 마세요.</p>
        <div class="row"><b class="num" id="sv-code">${esc(this.code || '아직 없음')}</b><button class="btn" id="sv-up">이 기기 설정 올리기</button><button class="btn" id="sv-dn">서버에서 가져오기</button></div>
        <div class="row"><input id="sv-in" placeholder="다른 기기의 코드 10자리" maxlength="10"><button class="btn" id="sv-use">이 코드로 가져오기</button></div>
        <div class="row"><label><input type="checkbox" id="sv-auto" ${store.get('srvAuto', true) ? 'checked' : ''}> 자동 동기화 (바꾸면 1분 안에 올리고, 열 때 다른 기기 설정을 받아요)</label></div><div id="sv-sy" class="st"></div></section>
      <section><h4>파일로 백업</h4><p class="dim">서버 없이 이 기기의 즐겨찾기·지표·지표 묶음·그림·알림선·레이아웃·일지를 파일 하나로 내려받아요. 다른 브라우저에서 불러오면 그대로 옮겨져요.</p>
        <div class="row"><button class="btn" id="bk-out">파일로 내보내기</button><label><input type="checkbox" id="bk-img" checked> 일지 차트 그림도 넣기</label></div>
        <div class="row"><button class="btn" id="bk-in">파일에서 불러오기…</button><input type="file" id="bk-file" accept=".json,application/json" hidden><span id="bk-st" class="st"></span></div></section>
      <section><h4>텔레그램 가격 알림</h4><p class="dim">차트에 그은 가격 알림선(Alt+A)이 서버로 올라가서, 사이트를 꺼 둬도 1분마다 확인하고 텔레그램으로 알려 줘요.</p>
        <div class="row"><label><input type="checkbox" id="sv-tg" ${store.get('srvTg', false) ? 'checked' : ''}> 알림선을 서버로 보내기</label><label title="내 지표 스캐너에서 '새 타점 알림'을 켠 탭의 알림을 텔레그램으로도 보내요. 스캐너 계산은 사이트에서 하니까 사이트가 열려 있어야 해요. 서버 v1.6부터"><input type="checkbox" id="sv-push" ${store.get('srvPush', false) ? 'checked' : ''}> 내 지표 스캐너 알림도 텔레그램으로</label></div>
        <div class="row"><label><input type="checkbox" id="sv-up1"> 업비트 상장·유의 공지</label><label><input type="checkbox" id="sv-nw"> ★★★ 중요 뉴스</label><label title="매주 월요일 오전 9시, 지난 7일 매매 일지 요약"><input type="checkbox" id="sv-wk"> 주간 복기</label><label title="FOMC·CPI 같은 큰 발표 30분 전"><input type="checkbox" id="sv-cal"> 경제 발표 30분 전</label><label title="사이트를 닫아도 와요. 일봉 34코인에 추세 돌파 v4 규칙(기본값)을 돌려 매수 확정·1차 익절·손절·청산을 알려요. 서버 v1.4부터"><input type="checkbox" id="sv-tb"> 추세 돌파 신호 (일봉 34코인)</label><label title="사이트를 닫아도 와요. 15분봉 주요 20코인에 박스 스윕 실패 숏 기본값을 돌려, 봉이 마감될 때마다 새 숏 신호(진입·손절·목표)를 알려요. 서버 v1.6부터"><input type="checkbox" id="sv-bs"> 박스 스윕 실패 숏 (15분봉 20코인)</label><button class="btn" id="sv-al">알림 목록 열기</button></div>
        <div class="row"><a class="btn" id="sv-link" target="_blank" rel="noopener">텔레그램 연결하기 ↗</a><button class="btn" id="sv-test">시험 알림</button><span id="sv-tgst" class="st"></span></div></section>
      <section><h4>뉴스 번역</h4><div class="row"><label><input type="checkbox" id="sv-tr" ${store.get('srvTr', true) ? 'checked' : ''}> 영어 뉴스 제목을 한국어로 보기</label><span id="sv-trst" class="st"></span></div></section>
    </div>`, (mb) => {
      const $ = s => mb.querySelector(s), say = (id, t, bad) => { const e = $(id); e.textContent = t; e.classList.toggle('bad', !!bad) };
      /* 백업: lc_로 시작하는 저장값 전부(오류 기록 빼고) + 원하면 일지 그림 */
      $('#bk-out').onclick = async () => { const data = {};
        for(let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if(k.startsWith('lc_') && k !== 'lc_errLog') data[k] = localStorage.getItem(k) }
        let imgs = null; if($('#bk-img').checked){ try{ imgs = await LC.idb.get('jrImg') }catch(e){} }
        const d = new Date(), name = `wuho-backup-${d.getFullYear()}${LC.pad(d.getMonth()+1)}${LC.pad(d.getDate())}.json`;
        const url = URL.createObjectURL(new Blob([JSON.stringify({ app:'wuho', v:1, t:Date.now(), data, imgs })], { type:'application/json' }));
        LC.download(name, url); setTimeout(() => URL.revokeObjectURL(url), 5000); say('#bk-st', `${Object.keys(data).length}개 항목${imgs ? ` · 그림 ${Object.keys(imgs).length}장` : ''} 내보냈어요`) };
      $('#bk-in').onclick = () => $('#bk-file').click();
      $('#bk-file').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if(!f) return;
        try{ const j = JSON.parse(await f.text()); if(!j || j.app !== 'wuho' || typeof j.data !== 'object') throw new Error('우호 백업 파일이 아니에요');
          const n = Object.keys(j.data).filter(k => k.startsWith('lc_')).length;
          if(!confirm(`백업(${new Date(j.t).toLocaleString()})의 ${n}개 항목으로 지금 설정을 바꿀까요? 이 파일에 없는 설정은 그대로 둬요. 바꾼 뒤 새로 고쳐요.`)) return;
          Object.entries(j.data).forEach(([k, v]) => { if(k.startsWith('lc_') && typeof v === 'string') localStorage.setItem(k, v) });
          if(j.imgs && typeof j.imgs === 'object'){ const cur = await LC.idb.get('jrImg').catch(() => null); await LC.idb.set('jrImg', { ...(cur || {}), ...j.imgs }) }
          say('#bk-st', '불러왔어요. 새로 고칠게요'); setTimeout(() => location.reload(), 800) }
        catch(err){ say('#bk-st', /quota/i.test(err.message) ? '저장 공간이 모자라요' : err.message, true) } };
      const paint = () => { const i = this.info; $('#sv-code').textContent = this.code || '아직 없음';
        say('#sv-st', !this.on ? '주소를 넣고 연결 확인을 눌러 주세요' : !i ? '확인 전' : `연결됨 · 서버 v${esc(String(i.v || '?'))} · 텔레그램 ${i.tg ? '✓' : '✗ (TG_TOKEN 없음)'} · 번역 ${i.ai ? '✓' : '✗ (번역 연결 없음)'} · 저장소 ${i.kv ? '✓' : '✗'}`
          + (oldV(i) ? ` · ⚠ 서버 코드가 옛 버전이에요. GitHub의 worker/wuho-api.js(v${NEED_V})를 Cloudflare에 붙여넣으면 X 피드 최신 글·경제 일정·주간 복기·무료 번역·추세 돌파 텔레그램 알림이 켜져요` : ''), this.on && i && (!(i.kv && i.tg) || oldV(i)));
        say('#sv-trst', this.info && !this.info.ai ? '서버에 번역이 아직 꺼져 있어요. Cloudflare 워커 설정 → 바인딩에서 Workers AI 를 이름 AI 로 넣으면 키 없이 무료로 켜져요' : this.info && this.info.aiKind === 'workers-ai' ? 'Cloudflare 무료 번역 모델을 쓰는 중이에요' : '');
        const a = $('#sv-link'); if(i && i.bot && this.code){ a.href = `https://t.me/${i.bot}?start=${this.code}`; a.classList.remove('off') } else { a.removeAttribute('href'); a.classList.add('off') } };
      const tgStatus = async () => { if(!this.on || !this.code) return say('#sv-tgst', '먼저 동기화 코드를 만들어 주세요(“이 기기 설정 올리기”)');
        try{ const d = await this.api('/tg/status/' + this.code); say('#sv-tgst', d.linked ? `연결됨 · 서버에 알림 ${d.alerts}개` : '아직 연결 안 됨: 위 버튼으로 봇을 열고 시작(Start)을 눌러 주세요') }catch(e){ say('#sv-tgst', e.message, true) } };
      const run = (id, fn) => async () => { say(id, '처리 중…'); try{ say(id, await fn()) }catch(e){ say(id, e.message, true) } paint() };
      $('#sv-chk').onclick = run('#sv-st', async () => { let u = $('#sv-url').value.trim(); if(u && !/^https:\/\//.test(u)) u = 'https://' + u; store.set('srvUrl', u); if(!u){ this.info = null; return '서버 연결을 껐어요' } await this.check(); setTimeout(tgStatus, 100); return '연결됐어요' });
      $('#sv-up').onclick = run('#sv-sy', async () => { const n = await this.upload(); setTimeout(tgStatus, 50); this.pushAlerts(); return `설정 ${n}개를 올렸어요` });
      $('#sv-dn').onclick = run('#sv-sy', async () => { if(!this.code) throw new Error('아직 코드가 없어요'); const n = await this.download(); setTimeout(() => location.reload(), 900); return `설정 ${n}개를 가져왔어요. 새로 고칠게요` });
      $('#sv-use').onclick = run('#sv-sy', async () => { const c = $('#sv-in').value.trim().toUpperCase(); if(!/^[A-Z2-9]{10}$/.test(c)) throw new Error('코드는 10자리예요'); const n = await this.download(c); setTimeout(() => location.reload(), 900); return `설정 ${n}개를 가져왔어요. 새로 고칠게요` });
      $('#sv-tg').onchange = e => { store.set('srvTg', e.target.checked); if(e.target.checked) this.pushAlerts() };
      $('#sv-link').onclick = e => { if(!$('#sv-link').href){ e.preventDefault(); say('#sv-tgst', !this.code ? '먼저 “이 기기 설정 올리기”로 코드를 만들어 주세요' : '먼저 연결 확인을 눌러 주세요', true) } else { store.set('srvTg', true); $('#sv-tg').checked = true; this.pushAlerts(); let n = 0; const t = setInterval(async () => { if(!document.body.contains(mb) || ++n > 20) return clearInterval(t); await tgStatus(); if(/^연결됨/.test($('#sv-tgst').textContent)) clearInterval(t) }, 4000) } };
      $('#sv-auto').onchange = e => store.set('srvAuto', e.target.checked);
      $('#sv-al').onclick = () => { this.alerts() };
      const opt = () => this.code && this.api('/opt/' + this.code, { method: 'PUT', body: { upbit: $('#sv-up1').checked, news: $('#sv-nw').checked, weekly: $('#sv-wk').checked, cal: $('#sv-cal').checked, tb: $('#sv-tb').checked, bs: $('#sv-bs').checked } }).catch(e => say('#sv-tgst', e.message, true));
      $('#sv-up1').onchange = $('#sv-nw').onchange = $('#sv-wk').onchange = $('#sv-cal').onchange = $('#sv-tb').onchange = opt; $('#sv-bs').onchange = () => { store.set('srvBs', $('#sv-bs').checked); opt() };
      $('#sv-push').onchange = e => store.set('srvPush', e.target.checked);
      if(this.on && this.code) this.pull().then(d => { const o = (d && d.opt) || {}; $('#sv-up1').checked = o.upbit !== false; $('#sv-nw').checked = o.news !== false; $('#sv-wk').checked = o.weekly !== false; $('#sv-cal').checked = o.cal !== false; $('#sv-tb').checked = o.tb === true; $('#sv-bs').checked = o.bs === true; store.set('srvBs', o.bs === true) });
      else { $('#sv-up1').checked = $('#sv-nw').checked = $('#sv-wk').checked = $('#sv-cal').checked = true }
      $('#sv-test').onclick = run('#sv-tgst', async () => { await this.api('/tg/test', { method: 'POST', body: { code: this.code } }); return '보냈어요. 텔레그램을 확인해 보세요' });
      $('#sv-tr').onchange = e => { store.set('srvTr', e.target.checked); LC.news && LC.news.items.length && (e.target.checked ? this.translate(LC.news.items, () => LC.bus && LC.bus.emit && LC.bus.emit('newsTr')) : (LC.news.items.forEach(x => delete x.ko), LC.bus && LC.bus.emit && LC.bus.emit('newsTr'))) };
      paint(); if(this.on) this.check().then(paint, () => say('#sv-st', '서버에 닿지 않아요. 주소를 확인해 주세요', true)).then(tgStatus);
    }, 'mid');
  }
};
if(LC.Drawings){ const o = LC.Drawings.prototype.save; LC.Drawings.prototype.save = function(){ this.items.forEach(x => { if(x.type === 'alert' && !x.id) x.id = S.newId() }); o.call(this); if(this.items.some(x => x.type === 'alert') || this._hadAlert) S.pushAlerts(); this._hadAlert = this.items.some(x => x.type === 'alert') } }
{ const set0 = store.set.bind(store); store.set = (k, v) => { if(k === 'journal' || k.startsWith('dr_')) tombTrack(k, v); const ok = set0(k, v); if(!/^(srv|newsSeen|cgMeta|trCache)/.test(k)) S.autoQueue(k); return ok } }
S._merge = { mergeArr, applyRemote, tombTrack };
if(S.on){ S.check().then(i => { if(oldV(i) && Date.now() - store.get('srvOldWarn', 0) > 864e5){ store.set('srvOldWarn', Date.now());
    setTimeout(() => LC.toast(`내 서버가 옛 버전(v${i.v || '?'})이에요. 새 서버 코드(v${NEED_V})를 Cloudflare에 붙여넣으면 X 피드가 다시 최신 글을 받고, 박스 스윕 실패 숏 서버 알림과 내 지표 스캐너 텔레그램 알림도 켜져요.`, 'alert', 12000), 3000) } }).catch(() => {}); S.autoPull(); if(LC.Drawings){ setTimeout(() => S.pull(), 4000); setInterval(() => S.pull(), 60000) } } else S.ready = true;
})();

;
/* js/calendar.js */
/* 경제 일정: 이번 주·다음 주 미국 주요 지표 발표 (FOMC, CPI, 고용…)
   내 서버가 켜져 있으면 서버에서, 아니면 공개 일정 파일에서 바로 받아요. */
(() => {
const { esc, store } = LC;
const KO = [
  [/^Core CPI/i, '근원 소비자물가 (CPI)'], [/^CPI/i, '소비자물가 (CPI)'], [/^Core PPI/i, '근원 생산자물가 (PPI)'], [/^PPI/i, '생산자물가 (PPI)'],
  [/^Core PCE/i, '근원 PCE 물가'], [/^PCE Price/i, 'PCE 물가'], [/^Non-Farm Employment Change/i, '비농업 고용'], [/^ADP Non-Farm/i, 'ADP 민간 고용'],
  [/^ADP Weekly/i, 'ADP 주간 고용'], [/^Unemployment Rate/i, '실업률'], [/^Unemployment Claims/i, '신규 실업수당 청구'], [/^Average Hourly Earnings/i, '시간당 임금'],
  [/^Federal Funds Rate/i, '기준금리 발표 (FOMC)'], [/^FOMC Statement/i, 'FOMC 성명'], [/^FOMC Press Conference/i, 'FOMC 기자회견'], [/^FOMC Meeting Minutes/i, 'FOMC 의사록'],
  [/^FOMC Economic Projections/i, 'FOMC 경제 전망'], [/^Fed Chair .* Speaks/i, '연준 의장 연설'], [/^FOMC Member (.+) Speaks/i, (m) => `FOMC 위원 연설 (${m[1]})`],
  [/GDP q\/q/i, 'GDP 성장률'], [/^Retail Sales/i, '소매판매'], [/^Core Retail Sales/i, '근원 소매판매'], [/^ISM Manufacturing PMI/i, 'ISM 제조업 지수'],
  [/^ISM Services PMI/i, 'ISM 서비스업 지수'], [/^Flash Manufacturing PMI/i, '제조업 PMI 예비치'], [/^Flash Services PMI/i, '서비스업 PMI 예비치'],
  [/^JOLTS Job Openings/i, '구인 건수 (JOLTS)'], [/^CB Consumer Confidence/i, '소비자신뢰지수'], [/UoM Consumer Sentiment/i, '미시간대 소비자심리'],
  [/UoM Inflation Expectations/i, '미시간대 기대 인플레이션'], [/^Durable Goods Orders/i, '내구재 주문'], [/^Core Durable Goods/i, '근원 내구재 주문'],
  [/^Pending Home Sales/i, '미결 주택 판매'], [/^New Home Sales/i, '신규 주택 판매'], [/^Existing Home Sales/i, '기존 주택 판매'], [/^Building Permits/i, '건축 허가'],
  [/^Crude Oil Inventories/i, '원유 재고'], [/^Empire State Manufacturing/i, '뉴욕 제조업 지수'], [/^Philly Fed Manufacturing/i, '필라델피아 제조업 지수'],
  [/^Trade Balance/i, '무역수지'], [/^Prelim GDP/i, 'GDP 잠정치'], [/^Bank Holiday/i, '미국 휴장']];
const ko = t => { for(const [re, k] of KO){ const m = t.match(re); if(m) return typeof k === 'function' ? k(m) : k } return t };
const kst = (ms, o) => new Date(ms).toLocaleString('ko-KR', { timeZone:'Asia/Seoul', hour12:false, ...o });
const left = ms => { const d = ms - Date.now(), a = Math.abs(d), mins = Math.round(a / 6e4), h = Math.floor(mins / 60), m = mins % 60;
  if(d < 0) return a < 30 * 6e4 ? '방금 발표' : '발표됨'; if(a < 6e4) return '곧 발표'; return (h >= 24 ? Math.floor(h / 24) + '일 ' + (h % 24) + '시간' : h ? h + '시간 ' + m + '분' : m + '분') + ' 뒤' };

const CAL = {
  list: (store.get('calCache', null) || {}).list || [], at: (store.get('calCache', null) || {}).at || 0,
  async load(force){
    if(!force && this.list.length && Date.now() - this.at < 30 * 6e4) return this.list;
    let rows = null;
    if(LC.srv && LC.srv.on){ try{ const d = await LC.srv.api('/calendar'); if(d && Array.isArray(d.list)) rows = d.list }catch(e){} }
    this.need = !rows && !this.list.length;
    if(rows){ this.list = rows.filter(x => x.country === 'USD' && ['High','Medium','Holiday'].includes(x.impact))
        .map(x => ({ t: Date.parse(x.date), title: x.title, ko: ko(x.title), imp: x.impact === 'High' ? 3 : x.impact === 'Medium' ? 2 : 0, fc: x.forecast || '', pv: x.previous || '', act: x.actual || '' }))
        .filter(x => isFinite(x.t)).sort((a, b) => a.t - b.t);
      this.at = Date.now(); store.set('calCache', { at:this.at, list:this.list }) }
    LC.bus && LC.bus.emit('cal', this.list); return this.list;
  },
  next(minImp = 3){ const now = Date.now(); return this.list.find(x => x.imp >= minImp && x.t > now - 30 * 6e4) },
  left, kst,
  /* 날짜별 목록 */
  html(opt = {}){
    const now = Date.now(), L = this.list.filter(x => x.imp >= (opt.min || 2));
    if(!L.length) return `<div class="empty">${this.at ? '이번 주 큰 일정이 없어요' : this.need ? '경제 일정은 우호 서버(v1.3 이상)를 거쳐 받아와요. 서버 코드를 새 버전으로 바꾸면 보여요.' : '일정을 불러오는 중이에요'}</div>`;
    let day = '';
    return L.map(x => { const d = kst(x.t, { month:'numeric', day:'numeric', weekday:'short' }), past = x.t < now - 30 * 6e4, soon = !past && x.t - now < 3 * 36e5;
      const h = d !== day ? `<div class="cal-d">${esc(d)}</div>` : ''; day = d;
      return h + `<div class="cal-r ${past ? 'past' : ''} ${soon ? 'soon' : ''}"><span class="num cal-t">${kst(x.t, { hour:'2-digit', minute:'2-digit' })}</span>
        <span class="cal-i i${x.imp}" title="${x.imp === 3 ? '영향 큼' : x.imp === 2 ? '영향 중간' : '휴장'}">${x.imp === 3 ? '★★★' : x.imp === 2 ? '★★' : '휴장'}</span>
        <span class="cal-n"><b>${esc(x.ko)}</b>${x.ko !== x.title ? `<small class="dim">${esc(x.title)}</small>` : ''}</span>
        <span class="cal-v num">${x.act ? `<b>${esc(x.act)}</b>` : ''}${x.fc ? `<small>예상 ${esc(x.fc)}</small>` : ''}${x.pv ? `<small class="dim">이전 ${esc(x.pv)}</small>` : ''}${!past ? `<small class="cal-l">${left(x.t)}</small>` : ''}</span></div>` }).join('');
  },
  modal(){
    LC.modal('경제 일정 · 미국', `<div class="cal-top"><label class="chk"><input type="checkbox" id="calHi" ${store.get('calHi', false) ? 'checked' : ''}> 영향 큰 것만</label>
      ${LC.app ? `<label class="chk"><input type="checkbox" id="calLn" ${store.get('calLines', true) ? 'checked' : ''}> 차트에 세로선 표시</label>` : ''}<span class="dim" style="margin-left:auto;font-size:12px">한국 시간 · 이번 주</span></div><div class="cal-list" id="calL"></div>`, mb => {
      const draw = () => { mb.querySelector('#calL').innerHTML = this.html({ min: store.get('calHi', false) ? 3 : 2 }) };
      mb.querySelector('#calHi').onchange = e => { store.set('calHi', e.target.checked); draw() };
      const ln = mb.querySelector('#calLn'); if(ln) ln.onchange = e => store.set('calLines', e.target.checked);
      draw(); this.load().then(draw) }, 'mid');
  },
  /* 차트: 영향 큰 일정에 세로 점선 */
  drawOn(ctx, d, A){
    if(!store.get('calLines', true) || !d.v || d.v.replay || (LC.TFMS[d.v.tf] || 0) > 4 * 36e5) return;
    const c = d.bars(); if(!c.length) return; const t0 = c[0].time, t1 = c[c.length - 1].time + 50 * d.tfSec();
    ctx.save(); ctx.font = '10.5px ' + (LC.FONT || 'sans-serif');
    this.list.filter(x => x.imp === 3 && x.t / 1000 >= t0 && x.t / 1000 <= t1).forEach(x => { const X = d.tToX(x.t / 1000); if(X == null || X < 0 || X > A.w) return;
      ctx.strokeStyle = 'rgba(240,185,11,.55)'; ctx.setLineDash([3, 4]); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(X, 18); ctx.lineTo(X, A.h); ctx.stroke(); ctx.setLineDash([]);
      const txt = x.ko.replace(/ \(.*\)$/, ''), w = ctx.measureText(txt).width + 8; ctx.fillStyle = 'rgba(240,185,11,.9)'; ctx.fillRect(X - w / 2, A.h - 18, w, 15);
      ctx.fillStyle = '#111'; ctx.textBaseline = 'middle'; ctx.textAlign = 'center'; ctx.fillText(txt, X, A.h - 10.5); ctx.textAlign = 'left' });
    ctx.restore();
  },
  /* 차트 아래 막대: 다음 큰 일정까지 남은 시간 */
  chip(){
    const b = document.getElementById('calChip'); if(!b) return; const n = this.next();
    b.innerHTML = n ? `<span>📅</span><b>${esc(n.ko.replace(/ \(.*\)$/, ''))}</b><span class="num">${left(n.t)}</span>` : '<span>📅</span>경제 일정';
    b.title = n ? `${n.ko} · ${kst(n.t, { month:'numeric', day:'numeric', weekday:'short', hour:'2-digit', minute:'2-digit' })} (한국 시간)${n.fc ? ' · 예상 ' + n.fc : ''}` : '이번 주 미국 경제 일정';
    b.classList.toggle('soon', !!n && n.t - Date.now() < 36e5 && n.t > Date.now() - 30 * 6e4);
  },
  init(){
    LC.overlays = LC.overlays || []; LC.overlays.push({ draw:(ctx, d, A) => this.drawOn(ctx, d, A) });
    const b = document.getElementById('calChip'); if(b) b.onclick = () => this.modal();
    const box = document.getElementById('calBox'), draw = () => { if(box) box.innerHTML = this.html({ min:2 }) };
    this.load().then(() => { this.chip(); draw() }).catch(() => {});
    setInterval(() => { this.chip(); draw() }, 30000); setInterval(() => this.load(true).then(() => { this.chip(); draw() }), 30 * 6e4);
    this.chip(); draw();
  }
};
LC.cal = CAL;
if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(() => CAL.init(), 1200)); else setTimeout(() => CAL.init(), 1200);
})();

;
/* js/newscore.js */
/* 뉴스 모으기·분류: 공개 RSS(rss2json 경유) + 거래소 공지 API. 섹션, 중요도(★), 상태(속보·전개중·확인·정정)를 제목으로 판단해요 */
(() => {
const { getJSON } = LC;
const RSS = u => `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(u)}`;
const strip = h => { const d = document.createElement('div'); d.innerHTML = String(h || ''); return (d.textContent || '').replace(/\s+/g, ' ').trim() };
/* 시간대 표시 없이 한국 시간으로 적힌 피드는 9시간 앞서 보이니 되돌려요 */
const pTime = s => { let t = Date.parse(String(s).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? '' : 'Z')); if(isNaN(t)) return Date.now(); if(t > Date.now() + 3e5) t -= 9*36e5; return Math.min(t, Date.now()) };
const CRYPTO = /비트코인|이더리움|코인|가상자산|암호화폐|가상화폐|블록체인|스테이블|BTC|ETH|XRP|ETF|거래소|업비트|빗썸|바이낸스|연준|FOMC|금리|나스닥|증시|CPI|관세|달러/i;
/* [이름, 언어, 주소, 일반 매체라 코인·매크로 관련만 거를지] */
const SOURCES = [
  ['토큰포스트','ko','https://www.tokenpost.kr/rss'], ['블록미디어','ko','https://www.blockmedia.co.kr/feed'],
  ['디지털투데이','ko','https://www.digitaltoday.co.kr/rss/allArticle.xml', true], ['파이낸셜뉴스','ko','https://www.fnnews.com/rss/r20/fn_realnews_all.xml', true],
  ['연합뉴스','ko','https://www.yna.co.kr/rss/economy.xml', true],
  ['구글 뉴스','ko','https://news.google.com/rss/search?q=%EB%B9%84%ED%8A%B8%EC%BD%94%EC%9D%B8%20OR%20%EC%95%94%ED%98%B8%ED%99%94%ED%8F%90%20OR%20%EA%B0%80%EC%83%81%EC%9E%90%EC%82%B0&hl=ko&gl=KR&ceid=KR:ko'],
  ['CoinDesk','en','https://www.coindesk.com/arc/outboundfeeds/rss/'], ['Cointelegraph','en','https://cointelegraph.com/rss'],
  ['The Block','en','https://www.theblock.co/rss.xml'], ['Decrypt','en','https://decrypt.co/feed'], ['Bitcoin Magazine','en','https://bitcoinmagazine.com/.rss/full/']
];
const SECTIONS = [
  ['flash','속보','FLASH', /속보|BREAKING|긴급|\[단독\]|JUST IN|^\s*\[?1보/i],
  ['etf','ETF','ETF', /ETF|상장지수|현물\s?펀드/i],
  ['exch','거래소','EXCH', /거래소|업비트|빗썸|코인원|코빗|바이낸스|코인베이스|바이비트|OKX|Binance|Coinbase|Bybit|Kraken|상장|상폐|listing|delist/i],
  ['chain','온체인','CHAIN', /온체인|고래|지갑|이체|스테이킹|해시레이트|채굴|on-?chain|whale|wallet|staking|hashrate|miner|transfer/i],
  ['deriv','파생','DERIV', /선물|옵션|청산|펀딩|미결제|레버리지|futures|options|liquidat|funding|open interest|leverage/i],
  ['macro','매크로','MACRO', /연준|Fed\b|FOMC|금리|CPI|PCE|물가|고용|실업|달러|증시|나스닥|S&P|다우|국채|관세|트럼프|유가|환율|파월|inflation|rates?\b|treasury|tariff|Trump|Powell|Nasdaq|stocks?\b|yields?\b|GDP/i],
  ['reg','규제','REG', /SEC\b|CFTC|규제|법안|금융위|금감원|당국|국회|소송|법원|세금|과세|regulat|lawsuit|court|bill\b|tax|Congress|Senate|ban\b/i],
  ['sec','보안','SEC', /해킹|해커|탈취|유출|사기|피싱|도난|exploit|hack|breach|scam|drain|stolen|phishing|attack/i]
];
const BIG = /SEC\b|FOMC|금리\s?(인상|인하|동결)|rate (cut|hike)|ETF\s?(승인|거부|approv|reject)|해킹|hack|exploit|폭락|폭등|급락|급등|crash|plunge|surge|사상\s?최고|역대\s?최고|all-time high|record high|파산|bankrupt|트럼프|Trump|CPI|비상|emergency|전쟁|war\b|폭발|explosion/i;
const MID = /비트코인|이더리움|Bitcoin|Ethereum|BTC|ETH|ETF|고래|whale|청산|liquidat|상장|listing|연준|Fed\b|관세|tariff|규제|regulat|SEC/i;
const STOP = new Set('the a an of to in on for and or with by is are at as from its it this that be was were will has have after over new says said than into up out more amid how why what 등 및 위해 대한 관련 통해 이후 지난 올해 오늘 기자 뉴스 대해 가장 위한 것으로 있는 없는 한다 했다 밝혀 전망 분석 기대 경신 가능성 예상 소식 오전 오후 하루 이번 지금 최근 사상 최대 역대 까지 just new daily week report price prices market markets crypto happened today here whats could would should about january february march april may june july august september october november december jan feb mar apr jun jul aug sep sept oct nov dec monday tuesday wednesday thursday friday saturday sunday group first second third year years month months million billion trillion record top big high low back still set plans plan now may deal update updates latest live users firm firms company companies inc ltd ceo amid against while before during despite since under within week weeks day days hours time times other another some many most much very also been being had does did get gets got make makes made take takes took see sees one two three four five next last early late major key global news analysis exclusive breaking 이날 지난해 내년 이달 다음 처음 당시 현재 이상 이하 가운데 따르면 따라 경우 정도 위원 관계자 업계'.split(' '));
const JOSA = /(으로|에서|에게|까지|부터|보다|이며|이고|에도|으로써|하고|했다|한다|하며|된|될|하는|했던|이다|에|의|은|는|이|가|을|를|로|와|과|도|만)$/;
const words = t => (t.match(/[A-Za-z][A-Za-z0-9.]{2,}|[가-힣]{2,}/g) || []).map(w => { w = w.toLowerCase(); if(/[가-힣]/.test(w) && w.length > 2) w = w.replace(JOSA, ''); return w }).filter(w => w.length >= 2 && !STOP.has(w));

const NC = LC.news = {
  SOURCES, SECTIONS, items: [], notices: [], seenAt: LC.store.get('newsSeen', {}), at: 0,
  classify(it){
    const t = it.title;
    it.secs = SECTIONS.filter(s => s[3].test(t)).map(s => s[0]);
    it.stars = BIG.test(t) ? 3 : MID.test(t) ? 2 : 1;
    it.words = words(t);
    return it;
  },
  /* 비슷한 제목끼리 묶어서 몇 곳이 같은 걸 다뤘는지 세고, 상태를 정해요 */
  cluster(){
    const L = this.items; L.forEach(x => { x.cl = null });
    for(let i = 0; i < L.length; i++){ const a = L[i]; if(a.cl) continue; a.cl = a; a.clN = 1; a.clSrc = new Set([a.src]); const A = new Set(a.words); if(A.size < 2) continue;
      for(let j = i + 1; j < L.length; j++){ const b = L[j]; if(b.cl || Math.abs(a.t - b.t) > 12*36e5) continue; const B = b.words; let hit = 0; B.forEach(w => A.has(w) && hit++);
        if(hit >= 3 && hit / Math.min(A.size, B.length) >= 0.5){ b.cl = a; a.clN++; a.clSrc.add(b.src) } } }
    const now = Date.now();
    L.forEach(x => { const head = x.cl || x, n = head.clSrc ? head.clSrc.size : 1; x.srcN = n;
      if(n >= 3 && x.stars < 3) x.stars = Math.min(3, x.stars + 1);
      x.status = /정정|correction|corrected|clarif/i.test(x.title) ? 'fix' : (x.secs.includes('flash') && now - x.t < 36e5) ? 'flash' : (n >= 3 || now - x.t > 6*36e5) ? 'ok' : 'dev' });
  },
  async load(){
    const r = await Promise.allSettled(SOURCES.map(async ([n, lang, u, filter]) => { const d = await getJSON(RSS(u)); if(d.status !== 'ok') throw 0;
      return d.items.map(i => { const g = n === '구글 뉴스', title = g ? strip(i.title).replace(/ - [^-]+$/, '') : strip(i.title);
        return { src: g ? ((strip(i.title).match(/ - ([^-]+)$/) || [, '구글 뉴스'])[1]).trim() : n, lang, title, link:i.link, t:pTime(i.pubDate) } }).filter(x => x.title && (!filter || CRYPTO.test(x.title))) }));
    const all = []; let ok = 0; r.forEach(x => { if(x.status === 'fulfilled'){ ok++; all.push(...x.value) } });
    const seen = new Set(), now = Date.now();
    this.items = all.filter(x => { const k = x.title.slice(0, 36); if(seen.has(k)) return false; seen.add(k); return now - x.t < 4*864e5 }).sort((a, b) => b.t - a.t).map(x => this.classify(x));
    this.items.forEach(x => { if(!this.seenAt[x.link]) this.seenAt[x.link] = now; x.first = this.seenAt[x.link] });
    const keep = {}; this.items.forEach(x => keep[x.link] = this.seenAt[x.link]); this.seenAt = keep; LC.store.set('newsSeen', keep);
    this.cluster(); this.ok = ok; this.at = Date.now();
    if(LC.srv && LC.srv.on) LC.srv.translate(this.items, () => LC.bus && LC.bus.emit('newsTr'));
    return this.items;
  },
  isNew(x){ return Date.now() - x.t < 15*6e4 },
  trending(){
    const now = Date.now(), cnt = {}, prev = {};
    /* 같은 이야기 묶음은 한 번만 세서, 여러 이야기에 걸쳐 나오는 낱말만 뜨게 해요 */
    const per = new Map(); this.items.forEach(x => { const age = now - x.t, k = age < 3*36e5 ? 'c' : age < 6*36e5 ? 'p' : null; if(!k) return; const h = x.cl || x; if(!per.has(h)) per.set(h, { k, w:new Set() }); x.words.forEach(w => per.get(h).w.add(w)) });
    per.forEach(({ k, w }) => w.forEach(x => { const tgt = k === 'c' ? cnt : prev; tgt[x] = (tgt[x] || 0) + 1 }));
    return Object.entries(cnt).filter(([w, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([w, n]) => ({ w, n, isNew: !prev[w], up: (prev[w] || 0) < n }));
  },
  /* 거래소 공지: 바이낸스·바이비트·비트겟 공개 API */
  async loadNotices(){
    const kind = t => /delist|removal|상장\s?폐지|폐지|cease|terminate/i.test(t) ? 'delist' : /new listing|will list|lists?\b|listing|상장|launchpool|launch/i.test(t) ? 'list' : /maintenance|점검|suspend|upgrade|일시\s?중지/i.test(t) ? 'maint'
      : /caution|monitoring|warning|유의|주의/i.test(t) ? 'warn' : /campaign|event|promo|tournament|airdrop|reward|bonanza|giveaway|arena|이벤트|competition/i.test(t) ? 'event' : 'notice';
    const jobs = [
      (async () => { const d = await getJSON('https://www.binance.com/bapi/composite/v1/public/cms/article/list/query?type=1&pageNo=1&pageSize=15');
        const out = []; d.data.catalogs.forEach(c => (c.articles || []).forEach(a => out.push({ ex:'Binance', title:a.title, t:a.releaseDate, link:`https://www.binance.com/en/support/announcement/detail/${a.code}` }))); return out })(),
      (async () => { const d = await getJSON('https://api.bybit.com/v5/announcements/index?locale=en-US&limit=30'); return d.result.list.map(a => ({ ex:'Bybit', title:a.title, t:+a.publishTime || +a.dateTimestamp, link:a.url })) })(),
      (async () => { const d = await getJSON('https://api.bitget.com/api/v2/public/annoucements?language=en_US'); return d.data.map(a => ({ ex:'Bitget', title:a.annTitle, t:+a.cTime, link:a.annUrl })) })(),
      /* 업비트·OKX는 브라우저에서 막혀 있어서 내 서버가 있을 때만 가져와요 */
      LC.srv && LC.srv.on ? LC.srv.notices() : Promise.resolve([])
    ];
    const r = await Promise.allSettled(jobs), all = []; r.forEach(x => x.status === 'fulfilled' && all.push(...x.value));
    this.notices = all.filter(x => x.title).map(x => ({ ...x, kind:kind(x.title) })).sort((a, b) => b.t - a.t).slice(0, 120); return this.notices;
  }
};
NC.STATUS = { flash:['속보','BREAKING','#f0616d'], dev:['전개중','DEVELOPING','#f0a33b'], ok:['확인','CONFIRMED','#5b9cf6'], fix:['정정','CORRECTION','#5b9cf6'] };
NC.NKIND = { list:'상장', warn:'유의', delist:'폐지', maint:'점검', notice:'공지', event:'이벤트' };
})();

;
/* js/newspage.js */
/* 뉴스 페이지: 왼쪽 섹션·상태·키워드, 가운데 실시간 와이어, 오른쪽 레포트·거래소 공지 */
(() => {
const { $, esc, store } = LC, N = LC.news;
const REPORTS = [
  ['한국 주식 레포트', [['한경컨센서스','증권사 리포트 모음','https://consensus.hankyung.com/'], ['네이버페이 리서치','종목·산업 분석','https://finance.naver.com/research/'], ['FnGuide','컨센서스·재무','https://www.fnguide.com/']]],
  ['크립토 레포트', [['쟁글 Xangle','국내 코인 공시·리서치','https://xangle.io/research'], ['Messari','프로젝트 리서치','https://messari.io/research'], ['The Block','데이터·리서치','https://www.theblock.co/data']]],
  ['미국 주식 레포트', [['TipRanks','애널리스트 목표가','https://www.tipranks.com/'], ['Seeking Alpha','종목 분석 글','https://seekingalpha.com/'], ['Koyfin','차트·재무 데이터','https://www.koyfin.com/']]]
];
const S = { sec: store.get('nwSec', 'all'), imp: store.get('nwImp', 0), sort: store.get('nwSort', 't'), lang: store.get('nwLang', 'all'), q:'', nk:'all' };
const hm = t => new Date(t).toLocaleTimeString('ko-KR', { timeZone:'Asia/Seoul', hour:'2-digit', minute:'2-digit', hour12:false });
const hour = t => new Date(t).toLocaleString('ko-KR', { timeZone:'Asia/Seoul', month:'numeric', day:'numeric', hour:'2-digit', hour12:false });
const ago = t => { const s = Math.max(0, (Date.now() - t)/1000); return s < 60 ? '방금' : s < 3600 ? Math.floor(s/60) + '분 전' : s < 86400 ? Math.floor(s/3600) + '시간 전' : Math.floor(s/86400) + '일 전' };
const heads = () => N.items.filter(x => !x.cl || x.cl === x);

function left(){
  const H = heads(), cnt = { all:H.length }; H.forEach(x => x.secs.forEach(s => cnt[s] = (cnt[s] || 0) + 1));
  $('secs').innerHTML = [['all','전체','ALL'], ...N.SECTIONS].map(s => `<button class="sec ${S.sec === s[0] ? 'on' : ''}" data-s="${s[0]}">${s[1]} <small>${s[2]}</small><span class="n num">${cnt[s[0]] || 0}</span></button>`).join('');
  const st = {}; H.forEach(x => st[x.status] = (st[x.status] || 0) + 1);
  const DESC = { flash:'1시간 안의 속보', dev:'아직 한두 곳만 보도', ok:'3곳 이상 보도', fix:'정정·수정 보도' };
  $('stat').innerHTML = Object.entries(N.STATUS).map(([k, v]) => `<div class="leg" title="${DESC[k]}"><span class="nst" style="--c:${v[2]}">${v[0]}</span><span class="dim" style="font-size:11px">${DESC[k]}</span><span class="n num">${st[k] || 0}</span></div>`).join('');
  [1, 2, 3].forEach(k => $('c' + k).textContent = H.filter(x => x.stars === k).length);
  const T = N.trending();
  $('trend').innerHTML = T.length ? T.map((k, i) => `<div class="kw" data-q="${esc(k.w)}"><i class="num">${i + 1}</i>${esc(k.w)}${k.isNew ? '<em>NEW</em>' : ''}<span class="n num">${k.n}${k.up ? ' ▲' : ''}</span></div>`).join('') : '<div class="empty">아직 모인 게 적어요</div>';
  const hot = H.filter(x => x.srcN > 1 && Date.now() - x.t < 864e5).sort((a, b) => b.srcN - a.srcN || b.t - a.t).slice(0, 6);
  $('hot').innerHTML = hot.length ? hot.map(x => `<a class="hot" href="${esc(x.link)}" target="_blank" rel="noopener"><b class="num">${x.srcN}곳</b>${esc(x.ko || x.title)}</a>`).join('') : '<div class="empty">겹친 보도가 아직 없어요</div>';
}
function wire(){
  ['imp','sort','lang'].forEach(k => $(k).querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v == S[k])));
  const q = S.q.toLowerCase();
  let L = heads().filter(x => (S.sec === 'all' || x.secs.includes(S.sec)) && x.stars >= S.imp && (S.lang === 'all' || x.lang === S.lang) && (!q || x.title.toLowerCase().includes(q) || (x.ko || '').toLowerCase().includes(q) || x.src.toLowerCase().includes(q)));
  if(!L.length){ $('wire').innerHTML = `<div class="empty">${N.at ? '조건에 맞는 뉴스가 없어요' : '뉴스를 모으는 중이에요…'}</div>`; return }
  const row = x => { const s = N.STATUS[x.status]; return `<a class="wr s${x.stars}" href="${esc(x.link)}" target="_blank" rel="noopener"><span class="t num">${hm(x.t)}</span><span class="nst" style="--c:${s[2]}">${s[0]}</span><span class="src ${x.lang}" title="${esc(x.src)}">${esc(x.src)}</span><span class="ti"${x.ko ? ` title="${esc(x.title)}"` : ''}>${N.isNew(x) ? '<span class="new">NEW</span>' : ''}${esc(x.ko || x.title)}${x.srcN > 1 ? `<span class="cnt">+${x.srcN - 1}곳</span>` : ''}</span><span class="stars s${x.stars}">${'★'.repeat(x.stars)}</span></a>` };
  if(S.sort === 's'){ L = L.filter(x => Date.now() - x.t < 864e5).sort((a, b) => b.stars - a.stars || b.srcN - a.srcN || b.t - a.t);
    const g = { 3:'★★★ 시장 전체', 2:'★★ 한 섹터', 1:'★ 참고' }; let last = 0, h = '';
    L.slice(0, 250).forEach(x => { if(x.stars !== last){ last = x.stars; h += `<div class="tsep">${g[x.stars]} · 최근 24시간</div>` } h += row(x) }); $('wire').innerHTML = h; return }
  let lastH = '', h = ''; L.slice(0, 300).forEach(x => { const hh = hour(x.t); if(hh !== lastH){ lastH = hh; h += `<div class="tsep">${esc(hh)}</div>` } h += row(x) }); $('wire').innerHTML = h;
}
function right(){
  $('reports').innerHTML = REPORTS.map(([t, L]) => `<div class="rg"><h5>${t}</h5><div class="rl">${L.map(r => `<a class="rc" href="${r[2]}" target="_blank" rel="noopener"><b>${esc(r[0])}</b><small>${esc(r[1])}</small></a>`).join('')}</div></div>`).join('');
}
function notices(){
  const K = [['all','전체'], ...Object.entries(N.NKIND)], cnt = { all:N.notices.length }; N.notices.forEach(x => cnt[x.kind] = (cnt[x.kind] || 0) + 1);
  $('nk').innerHTML = K.map(([k, v]) => `<button data-k="${k}" class="${S.nk === k ? 'on' : ''}">${v} ${cnt[k] || 0}</button>`).join('');
  const L = N.notices.filter(x => S.nk === 'all' || x.kind === S.nk).slice(0, 60);
  $('notices').innerHTML = L.length ? L.map(x => `<a class="ni" href="${esc(x.link)}" target="_blank" rel="noopener"><span class="exl ${x.ex}">${x.ex.slice(0, 2).toUpperCase()}</span><div><div class="m"><b>${x.ex}</b><span class="nk ${x.kind}">${N.NKIND[x.kind]}</span><span class="dim">${ago(x.t)}</span></div><div class="ti">${esc(x.title)}</div></div></a>`).join('')
    : `<div class="empty">${N.notices.length ? '이 분류 공지가 없어요' : '공지를 못 받았어요'}</div>`;
  $('nAt').textContent = N.notices.length ? ago(Date.now()) + ' 갱신' : '';
}
const all = () => { left(); wire() };
async function load(){ $('liveTxt').textContent = '모으는 중'; try{ await N.load() }catch(e){} N.loadedOnce = true;
  $('liveTxt').textContent = N.at ? `${N.ok}/${N.SOURCES.length}곳 · ${hm(N.at)} 갱신` : '못 받음'; all() }
async function loadN(){ try{ await N.loadNotices() }catch(e){} notices() }

document.documentElement.dataset.theme = store.get('theme', 'dark');
$('btnFull').onclick = () => { try{ document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen() }catch(e){} };
$('btnTheme').onclick = () => { const t = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'; document.documentElement.dataset.theme = t; store.set('theme', t) };
setInterval(() => { $('clock').textContent = new Date().toLocaleTimeString('ko-KR', { timeZone:'Asia/Seoul', hour12:false }) + ' KST' }, 1000);
$('secs').onclick = e => { const b = e.target.closest('[data-s]'); if(!b) return; S.sec = b.dataset.s; store.set('nwSec', S.sec); all(); $('wireCol').scrollTop = 0 };
const chip = (k, num) => $(k).onclick = e => { const b = e.target.closest('[data-v]'); if(!b) return; S[k] = num ? +b.dataset.v : b.dataset.v; store.set('nw' + k[0].toUpperCase() + k.slice(1), S[k]); wire() };
chip('imp', true); chip('sort'); chip('lang');
$('q').oninput = e => { S.q = e.target.value.trim(); wire() };
$('trend').onclick = e => { const k = e.target.closest('[data-q]'); if(!k) return; $('q').value = S.q = k.dataset.q; wire() };
$('nk').onclick = e => { const b = e.target.closest('[data-k]'); if(!b) return; S.nk = b.dataset.k; notices() };
right(); load(); loadN();
LC.bus.on('newsTr', all);
if(LC.srv && LC.srv.on && $('nfoot')) $('nfoot').textContent = '바이낸스·바이비트·비트겟·업비트·OKX 공지예요.';
/* 탭을 안 볼 땐 쉬고, 다시 보면 오래된 것만 새로 받아요 */
let lastL = Date.now(), lastN = Date.now();
const L2 = () => { lastL = Date.now(); load() }, N2 = () => { lastN = Date.now(); loadN() };
setInterval(() => { if(!document.hidden) L2() }, 180000); setInterval(() => { if(!document.hidden) N2() }, 300000); setInterval(() => { if(!document.hidden) all() }, 60000);
document.addEventListener('visibilitychange', () => { if(document.hidden) return; if(Date.now() - lastL > 180000) L2(); if(Date.now() - lastN > 300000) N2(); all() });
})();
