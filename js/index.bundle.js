/* js/util.js */
/* 공용 도구: 저장소, 포맷, 거래소 주소, 웹소켓, 소리, 알림창 */
window.LC = window.LC || {};
LC.FONT = "-apple-system, BlinkMacSystemFont, 'Trebuchet MS', Roboto, Ubuntu, 'Noto Sans KR', 'Malgun Gothic', sans-serif";
LC.panels = LC.panels || [];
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
const TF = [['1m','1분'],['3m','3분'],['5m','5분'],['15m','15분'],['30m','30분'],['1h','1시간'],['2h','2시간'],['4h','4시간'],['12h','12시간'],['1d','1일'],['1w','1주']];
const TFMS = {'1m':6e4,'3m':18e4,'5m':3e5,'15m':9e5,'30m':18e5,'1h':36e5,'2h':72e5,'4h':144e5,'12h':432e5,'1d':864e5,'1w':6048e5};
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
Object.assign(LC, { health, hmark, clockSkew, tradeHub, idb, fetchT, bigAlert, chime, skel, $, esc, store, TF, TFMS, EP, autoPrec, fmtN, fmtPx, fmtBig, fmtPct, fmtChg, pad, fmtClock, fmtDur, getJSON, netCool, netUsed, openWS, beep, toast, notify, modal, download });
})();

;
/* js/style.js */
/* 차트 모양: 색 고르기 도구, 지표 띠 채우기, 차트 설정 창, 오른쪽 클릭 메뉴 */
(() => {
const { esc, store } = LC;
const L = LightweightCharts;

/* 색: '#rrggbb' 또는 'rgba(...)'를 {hex, a}로, 다시 문자열로 */
const parseColor = c => {
  c = (c || '#888888').trim(); let m;
  if((m = c.match(/^#([0-9a-f]{6})([0-9a-f]{2})?$/i))) return { hex:'#' + m[1], a: m[2] ? parseInt(m[2], 16)/255 : 1 };
  if((m = c.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i))) return { hex:'#' + m[1]+m[1]+m[2]+m[2]+m[3]+m[3], a:1 };
  if((m = c.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+))?\s*\)$/i)))
    return { hex:'#' + [m[1],m[2],m[3]].map(x => (+x).toString(16).padStart(2,'0')).join(''), a: m[4] == null ? 1 : +m[4] };
  return { hex:'#888888', a:1 };
};
const mkColor = (hex, a) => { if(a >= 0.999) return hex; const n = parseInt(hex.slice(1), 16); return `rgba(${n>>16&255},${n>>8&255},${n&255},${(+a).toFixed(2)})` };
/* 색 고르기: 네모 버튼을 누르면 팔레트 + 불투명도 창이 떠요 */
const colorField = (key, val) => `<button type="button" class="swatch" data-ck="${esc(key)}" data-v="${esc(val || '#888888')}"><i style="background:${esc(val || '#888888')}"></i></button>`;
const readColor = el => el.dataset.v;
const GRAYS = ['#ffffff','#d1d4dc','#b2b5be','#9598a1','#787b86','#5d606b','#434651','#2a2e39','#131722','#000000'];
const HUES = ['#f23645','#ff9800','#ffeb3b','#4caf50','#089981','#00bcd4','#2962ff','#673ab7','#9c27b0','#e91e63'];
const mix = (hex, to, k) => { const a = parseInt(hex.slice(1), 16), b = parseInt(to.slice(1), 16);
  return '#' + [16, 8, 0].map(sh => Math.round(((a >> sh) & 255) * (1 - k) + ((b >> sh) & 255) * k).toString(16).padStart(2, '0')).join('') };
const PALETTE = [GRAYS, HUES, ...[.8, .6, .4, .2].map(k => HUES.map(h => mix(h, '#ffffff', k))), ...[.25, .5].map(k => HUES.map(h => mix(h, '#000000', k)))];
/* 색 고르기 창: 색조·채도·밝기·진하기 막대, 색 코드, 스포이드, 팔레트, 최근 쓴 색 */
const hexToHsl = hex => { const n = parseInt(hex.slice(1), 16), r = (n>>16&255)/255, g = (n>>8&255)/255, b = (n&255)/255;
  const mx = Math.max(r,g,b), mn = Math.min(r,g,b), l = (mx+mn)/2, d = mx-mn; let h = 0, s = 0;
  if(d){ s = d/(1-Math.abs(2*l-1)); h = mx === r ? ((g-b)/d) % 6 : mx === g ? (b-r)/d + 2 : (r-g)/d + 4; h *= 60; if(h < 0) h += 360 }
  return [Math.round(h), Math.round(s*100), Math.round(l*100)] };
const hslToHex = (h, s, l) => { s /= 100; l /= 100; const k = n => (n + h/30) % 12, a = s*Math.min(l, 1-l), f = n => l - a*Math.max(-1, Math.min(k(n)-3, 9-k(n), 1));
  return '#' + [f(0), f(8), f(4)].map(x => Math.round(x*255).toString(16).padStart(2, '0')).join('') };
const PAL3 = [GRAYS, HUES, HUES.map(h => mix(h, '#ffffff', .45))];
const I_EYE = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M10.5 2.5l3 3-1.5 1.5-3-3zM9 4L3.5 9.5 3 13l3.5-.5L12 7"/></svg>';
const pick = (anchor, val, onInput) => {
  document.querySelectorAll('.cpop').forEach(x => x.remove());
  const c0 = parseColor(val); let hex = c0.hex, a = c0.a, [h, s, l] = hexToHsl(hex), changed = false;
  const SL = [['h','색조',360,'°'],['s','채도',100,'%'],['l','밝기',100,'%'],['a','진하기',100,'%']];
  const pop = document.createElement('div'); pop.className = 'cpop cpk';
  pop.innerHTML = `<div class="ck-top"><i class="ck-big"><b></b></i><input class="ck-hex num" maxlength="7" spellcheck="false" aria-label="색 코드">
      <button class="ck-eye" title="화면에서 색 집기" ${window.EyeDropper ? '' : 'hidden'}>${I_EYE}스포이드</button></div>
    ${SL.map(([k, n, mx, u]) => `<div class="ck-sl" data-k="${k}"><div class="ck-lb"><span>${n}</span><span class="ck-v"><input class="ck-n num" type="number" min="0" max="${mx}" data-k="${k}">${u}</span></div><div class="ck-tr"><i class="ck-bg"></i><i class="ck-th"></i></div></div>`).join('')}
    <hr><div class="ck-pal">${PAL3.flat().map(c => `<button data-c="${c}" style="background:${c}" aria-label="색 ${c}"></button>`).join('')}</div>
    <div class="ck-rt">최근 쓴 색</div><div class="ck-pal ck-rec"></div>`;
  document.body.appendChild(pop);
  const val4 = () => ({ h, s, l, a: Math.round(a*100) }), MAX = { h:360, s:100, l:100, a:100 };
  const recent = () => { const R = LC.store.get('recentColors', []); pop.querySelector('.ck-rec').innerHTML = R.map(c => `<button data-c="${c}" style="background:${c}" aria-label="색 ${c}"></button>`).join('') || '<span class="ck-none">아직 없어요</span>';
    pop.querySelector('.ck-rt').hidden = false };
  const upd = src => {
    if(!['hex','init','pal','eye'].includes(src)) hex = hslToHex(h, s, l);
    const v = mkColor(hex, a), V = val4();
    pop.querySelector('.ck-big b').style.background = v;
    if(src !== 'hex') pop.querySelector('.ck-hex').value = hex.toUpperCase();
    const bg = { h:'linear-gradient(90deg,' + [0,60,120,180,240,300,360].map(x => `hsl(${x},100%,50%)`).join(',') + ')',
      s:`linear-gradient(90deg,hsl(${h},0%,${l}%),hsl(${h},100%,${l}%))`, l:`linear-gradient(90deg,hsl(${h},${s}%,0%),hsl(${h},${s}%,50%),hsl(${h},${s}%,100%))`,
      a:`linear-gradient(90deg,transparent,${hex})` };
    pop.querySelectorAll('.ck-sl').forEach(el => { const k = el.dataset.k; el.querySelector('.ck-bg').style.background = bg[k]; el.querySelector('.ck-th').style.left = (V[k] / MAX[k] * 100) + '%';
      const n = el.querySelector('.ck-n'); if(src !== 'n' + k) n.value = V[k] });
    pop.querySelectorAll('.ck-pal [data-c]').forEach(b => b.classList.toggle('on', b.dataset.c.toLowerCase() === hex.toLowerCase() && (b.closest('.ck-rec') ? b.dataset.c === v : true)));
    if(src !== 'init'){ changed = true; onInput(v) }
  };
  const setK = (k, x, src) => { x = Math.max(0, Math.min(MAX[k], Math.round(x))); if(k === 'h') h = x; else if(k === 's') s = x; else if(k === 'l') l = x; else a = x/100; upd(src) };
  pop.querySelectorAll('.ck-tr').forEach(tr => tr.addEventListener('pointerdown', e => { const k = tr.closest('.ck-sl').dataset.k;
    const go = ev => { const r = tr.getBoundingClientRect(); setK(k, (ev.clientX - r.left) / r.width * MAX[k], 'drag') };
    go(e); tr.setPointerCapture(e.pointerId); tr.onpointermove = go; tr.onpointerup = () => { tr.onpointermove = null } }));
  pop.querySelectorAll('.ck-n').forEach(n => n.oninput = () => setK(n.dataset.k, +n.value || 0, 'n' + n.dataset.k));
  pop.querySelector('.ck-hex').oninput = e => { let t = e.target.value.trim(); if(!t.startsWith('#')) t = '#' + t;
    if(/^#[0-9a-f]{6}$/i.test(t)){ hex = t.toLowerCase(); [h, s, l] = hexToHsl(hex); upd('hex') } };
  pop.querySelector('.ck-eye').onclick = async () => { try{ const r = await new window.EyeDropper().open(); hex = r.sRGBHex.length === 7 ? r.sRGBHex : parseColor(r.sRGBHex).hex; [h, s, l] = hexToHsl(hex); upd('eye') }catch(e){} };
  pop.addEventListener('click', e => { const b = e.target.closest('[data-c]'); if(!b) return; const c = parseColor(b.dataset.c); hex = c.hex; if(b.closest('.ck-rec')) a = c.a; [h, s, l] = hexToHsl(hex); upd('pal') });
  recent(); upd('init');
  const r = anchor.getBoundingClientRect(), pr = pop.getBoundingClientRect();
  pop.style.left = Math.max(6, Math.min(r.left, innerWidth - pr.width - 6)) + 'px';
  pop.style.top = (r.bottom + pr.height + 6 < innerHeight ? r.bottom + 6 : Math.max(6, r.top - pr.height - 6)) + 'px';
  const close = () => { pop.remove(); document.removeEventListener('mousedown', off, true);
    if(changed){ const v = mkColor(hex, a), R = LC.store.get('recentColors', []).filter(x => x !== v); R.unshift(v); LC.store.set('recentColors', R.slice(0, 10)) } };
  const off = e => { if(!pop.contains(e.target) && !anchor.contains(e.target)) close() };
  setTimeout(() => document.addEventListener('mousedown', off, true));
  pop.close = close;
  return pop;
};
const openPicker = sw => pick(sw, sw.dataset.v, v => { sw.dataset.v = v; sw.querySelector('i').style.background = v; sw.dispatchEvent(new Event('input', { bubbles:true })) });
document.addEventListener('click', e => { const sw = e.target.closest('.swatch'); if(sw){ e.preventDefault(); document.querySelector('.cpop') && document.querySelector('.cpop').dataset.for === sw.dataset.ck ? document.querySelector('.cpop').remove() : (openPicker(sw), document.querySelector('.cpop').dataset.for = sw.dataset.ck) } });
LC.color = { parseColor, mkColor, colorField, readColor, pick };
const DASH = [['0','실선'],['1','점선'],['2','파선'],['3','긴 파선']];
LC.DASH = DASH;

/* 지표 띠 채우기 (차트 안쪽, 봉 뒤에 그려요) */
class IndFill {
  constructor(v, ind){ this.v = v; this.ind = ind; const self = this;
    this.view = { zOrder(){ return ind.def.fill && (ind.def.fill.kind === 'ew' || ind.def.fill.kind === 'shapes') ? 'top' : 'bottom' }, renderer(){ return { draw(t){ try{ self.draw(t) }catch(e){} } } } };
    this.topView = { zOrder(){ return 'top' }, renderer(){ return { draw(t){ try{ self.drawTop(t) }catch(e){} } } } } }
  attached(p){ this.p = p } detached(){ this.p = null }
  updateAllViews(){} paneViews(){ const k = this.ind.def.fill && this.ind.def.fill.kind; return k === 'vwt' || k === 'vp' ? [this.view, this.topView] : [this.view] }
  /* 맨 위 층: VWT 캔들 색칠, 매물대 POC 이름표 */
  drawTop(target){
    const ind = this.ind, F = ind.def.fill, st = ind.style, o = st.opts || {}; if(!F || ind.hidden || ind.tfOff || !this.p) return;
    const se = this.p.series, ts = this.v.chart.timeScale();
    target.useBitmapCoordinateSpace(sc => {
      const ctx = sc.context, hr = sc.horizontalPixelRatio, vr = sc.verticalPixelRatio, W = sc.bitmapSize.width;
      const X = t => { const x = ts.timeToCoordinate(t); return x == null ? null : x * hr }, Y = p => { const y = se.priceToCoordinate(p); return y == null ? null : y * vr };
      if(F.kind === 'vwt' && o.bars){ const V = ind.data._vwt || [], cols = V.cols || ['#00ffbb', '#ff1744'], bars = this.v.shown || []; if(!V.length) return;
        const tm = new Map(V.map(d => [d.time, d.t])), bw = Math.max(1, (ts.options().barSpacing || 6) * hr * .7);
        for(let i = bars.length - 1; i >= 0; i--){ const b = bars[i], x = X(b.time); if(x == null) continue; if(x < -bw) break; if(x > W + bw) continue; const t = tm.get(b.time); if(!t) continue;
          const yo = Y(b.open), yc = Y(b.close), yh = Y(b.high), yl = Y(b.low); if(yo == null || yh == null) continue; const col = t > 0 ? cols[0] : cols[1];
          ctx.fillStyle = col; ctx.fillRect(Math.round(x - hr/2), yh, Math.max(1, Math.round(hr)), yl - yh);
          ctx.fillRect(Math.round(x - bw/2), Math.min(yo, yc), Math.round(bw), Math.max(Math.round(hr), Math.abs(yc - yo))) } }
      if(F.kind === 'vp' && o.lbl){ const P = ind.data._vp, pl = st.plots[0]; if(!P || !pl.visible) return; const y = Y(P.pp), x = X(P.t1); if(y == null || x == null) return;
        const fs = Math.round(11 * vr), txt = 'POC ' + (LC.fmtN ? LC.fmtN(P.pp, this.v.prec) : P.pp.toFixed(2)); ctx.font = `600 ${fs}px ${LC.FONT}`;
        const tw = ctx.measureText(txt).width, pd = 4 * hr, bx = Math.min(x + 6 * hr, W - tw - pd*2 - 2), bh = fs + 6 * vr;
        ctx.fillStyle = pl.color; ctx.globalAlpha = .9; ctx.fillRect(bx, y - bh/2, tw + pd*2, bh); ctx.globalAlpha = 1;
        ctx.fillStyle = '#111'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillText(txt, bx + pd, y + vr) }
    });
  }
  draw(target){
    const ind = this.ind, F = ind.def.fill, st = ind.style.fill, o = ind.style.opts || {}; if(!F || !st || !st.show || ind.hidden || ind.tfOff || !this.p) return;
    const se = this.p.series, ts = this.v.chart.timeScale();
    target.useBitmapCoordinateSpace(sc => {
      const ctx = sc.context, hr = sc.horizontalPixelRatio, vr = sc.verticalPixelRatio, W = sc.bitmapSize.width;
      const X = t => { const x = ts.timeToCoordinate(t); return x == null ? null : x * hr }, Y = p => { const y = se.priceToCoordinate(p); return y == null ? null : y * vr };
      if(F.kind === 'levels'){
        const lv = ind.style.levels, a = lv[F.a], b = lv[F.b]; if(!a || !b) return;
        const ya = Y(+a.v), yb = Y(+b.v); if(ya == null || yb == null) return;
        ctx.fillStyle = st.color; ctx.fillRect(0, Math.min(ya, yb), W, Math.abs(yb - ya)); return;
      }
      if(F.kind === 'shapes'){
        /* 상자·선·화살표를 그리는 공용 층 (ICT, 신호 지표). 가격 좌표는 캔들 기준이라 선이 없는 지표도 그려져요 */
        const S = ind.data[F.key]; if(!S) return; const main = this.v.series, Ym = p => { const y = (ind.def.overlay ? main : se).priceToCoordinate(p); return y == null ? null : y * vr };
        let light = null; const isLight = () => { if(light == null){ light = false; try{ light = lumOf(LC.chartStyle.get().bg1) > .55 }catch(e){} } return light };
        /* 'u' 롱 색, 'd' 숏 색, 'n' 회색, 'w' 흰색 (밝은 배경에서는 진한 회색) */
        const col = (c, a) => mkColor(parseColor(c === 'u' ? st.color : c === 'd' ? (st.color2 || st.color) : c === 'n' ? '#8d95a5' : c === 'w' ? (isLight() ? '#434651' : '#ffffff') : c).hex, a);
        const fs = Math.round(10 * vr); ctx.font = `600 ${fs}px ${LC.FONT}`;
        const Hb = sc.bitmapSize.height;
        /* 봉마다 값이 있는 선과 띠 (S.pl.t = 봉 시각). 보이는 구간만 이진 탐색으로 골라 그려요 */
        const PL = S.pl, PT = PL && PL.t; let pi0 = 0, pi1 = -1, pxs = null;
        if(PT && PT.length > 1){ const N = PT.length, xs = i => { const x = X(PT[i]); return x == null ? Infinity : x }; let a = 0, b = N - 1;
          while(a < b){ const m = (a + b) >> 1; if(xs(m) < -30 * hr) a = m + 1; else b = m } pi0 = Math.max(0, a - 1); a = pi0; b = N - 1;
          while(a < b){ const m = (a + b + 1) >> 1; if(xs(m) > W + 30 * hr) b = m - 1; else a = m } pi1 = Math.min(N - 1, a + 1);
          pxs = new Float64Array(pi1 - pi0 + 1); for(let i = pi0; i <= pi1; i++){ const x = X(PT[i]); pxs[i - pi0] = x == null ? NaN : x } }
        const PX = i => pxs[i - pi0], fin = v => v != null && isFinite(v);
        if(pxs) (PL.ribs || []).forEach(r => { const A = r.a, B = r.b, K = r.k, ok = i => fin(A[i]) && fin(B[i]) && fin(PX(i)) && fin(Ym(A[i])) && fin(Ym(B[i]));
          const draw = (s, e) => { ctx.beginPath(); for(let i = s - 1; i <= e; i++){ const x = PX(i), y = Ym(A[i]); i === s - 1 ? ctx.moveTo(x, y) : ctx.lineTo(x, y) }
            for(let i = e; i >= s - 1; i--) ctx.lineTo(PX(i), Ym(B[i])); ctx.closePath(); const cc = r.cols[K[s]]; ctx.fillStyle = col(cc[0], cc[1]); ctx.fill() };
          let s = null; for(let i = pi0 + 1; i <= pi1 + 1; i++){ const good = i <= pi1 && K[i] >= 0 && ok(i - 1) && ok(i); if(s != null && (!good || K[i] !== K[s])){ draw(s, i - 1); s = null } if(good && s == null) s = i } });
        (S.boxes || []).forEach(b => { const x1 = X(b.t1), x2 = b.t2 == null ? W : X(b.t2), y1 = b.full ? 0 : Ym(b.hi), y2 = b.full ? Hb : Ym(b.lo); if(x1 == null || x2 == null || y1 == null || y2 == null || x2 < 0 || x1 > W) return;
          const w = Math.max(x2 - x1, 2 * hr); ctx.fillStyle = col(b.col, b.a ?? .14); ctx.fillRect(x1, y1, w, y2 - y1);
          if(b.border){ ctx.strokeStyle = col(b.col, b.ba ?? .45); ctx.lineWidth = hr; ctx.strokeRect(x1 + hr / 2, y1, w - hr, y2 - y1) }
          if(b.label && w > 30 * hr){ ctx.fillStyle = col(b.col, .9); ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillText(b.label, Math.max(x1, 0) + 4 * hr, y1 + 2 * vr) } });
        if(pxs) (PL.paths || []).forEach(q => { const Vv = q.v, c0 = col(q.col, q.a ?? .85), k = q.kind || 'line';
          if(k === 'dot' || k === 'cross'){ const r = (q.r || 1.3) * hr; ctx.fillStyle = c0; ctx.strokeStyle = c0; ctx.lineWidth = hr;
            for(let i = pi0; i <= pi1; i++){ const x = PX(i), y = fin(Vv[i]) ? Ym(Vv[i]) : null; if(!fin(x) || y == null) continue;
              if(k === 'dot'){ ctx.beginPath(); ctx.arc(x, y, r, 0, 6.3); ctx.fill() } else { const d = 2.5 * hr; ctx.beginPath(); ctx.moveTo(x - d, y); ctx.lineTo(x + d, y); ctx.moveTo(x, y - d); ctx.lineTo(x, y + d); ctx.stroke() } } return }
          ctx.beginPath(); ctx.setLineDash(q.dash ? [4 * hr, 3 * hr] : []); let on = false, py = null;
          for(let i = pi0; i <= pi1; i++){ const x = PX(i), y = fin(Vv[i]) ? Ym(Vv[i]) : null; if(!fin(x) || y == null){ on = false; continue }
            if(!on){ ctx.moveTo(x, y); on = true } else { if(k === 'step') ctx.lineTo(x, py); ctx.lineTo(x, y) } py = y }
          ctx.strokeStyle = c0; ctx.lineWidth = (q.w || 1) * hr; ctx.stroke(); ctx.setLineDash([]) });
        (S.lines || []).forEach(l => { const x1 = X(l.t1), x2 = l.t2 == null ? W : X(l.t2), y = Ym(l.p); if(x1 == null || x2 == null || y == null || x2 < 0 || x1 > W) return;
          ctx.beginPath(); ctx.setLineDash(l.dot ? [1.5 * hr, 2.5 * hr] : l.dash ? [4 * hr, 3 * hr] : []); ctx.moveTo(x1, y); ctx.lineTo(x2, y); ctx.strokeStyle = col(l.col, l.a ?? .85); ctx.lineWidth = (l.w || 1.2) * hr; ctx.stroke(); ctx.setLineDash([]);
          if(l.label){ ctx.fillStyle = col(l.col, .95); ctx.textBaseline = 'bottom'; if(l.t2 == null){ ctx.textAlign = 'right'; ctx.fillText(l.label, W - 6 * hr, y - 2 * vr) } else { ctx.textAlign = 'center'; ctx.fillText(l.label, (Math.max(x1, 0) + Math.min(x2, W)) / 2, y - 2 * vr) } } });
        (S.dots || []).forEach(d => { const x = X(d.time), y = Ym(d.p || 0); if(x == null || y == null || x < -5 || x > W + 5) return; ctx.fillStyle = d.col; ctx.beginPath(); ctx.arc(x, y, Math.max(1.5 * hr, Math.min(3 * hr, (ts.options().barSpacing || 6) * hr * .32)), 0, 6.3); ctx.fill() });
        (S.marks || []).forEach(m => { const x = X(m.time), y0 = Ym(m.price); if(x == null || y0 == null || x < -20 || x > W + 20) return; const up = m.d > 0, c = col(up ? 'u' : 'd', 1), s = 5 * hr, y = y0 + (up ? 8 : -8) * vr;
          ctx.fillStyle = c; ctx.beginPath(); if(up){ ctx.moveTo(x, y); ctx.lineTo(x - s, y + s * 1.5); ctx.lineTo(x + s, y + s * 1.5) } else { ctx.moveTo(x, y); ctx.lineTo(x - s, y - s * 1.5); ctx.lineTo(x + s, y - s * 1.5) } ctx.closePath(); ctx.fill();
          if(m.text){ ctx.textAlign = 'center'; ctx.textBaseline = up ? 'top' : 'bottom'; ctx.fillText(m.text, x, y + (up ? s * 1.5 + 2 * vr : -s * 1.5 - 2 * vr)) } });
        (S.segs || []).forEach(g => { const x1 = X(g.t1), x2 = X(g.t2), y1 = Ym(g.p1), y2 = Ym(g.p2); if(x1 == null || x2 == null || y1 == null || y2 == null || (Math.max(x1, x2) < 0 && !g.ext) || Math.min(x1, x2) > W) return;
          let xe = x2, ye = y2; if(g.ext && x2 > x1 && x2 < W){ ye = y1 + (y2 - y1) * (W - x1) / (x2 - x1); xe = W }   /* 오른쪽 끝까지 늘린 추세선 */
          ctx.beginPath(); ctx.setLineDash(g.dot ? [1.5 * hr, 2.5 * hr] : g.dash ? [4 * hr, 3 * hr] : []); ctx.moveTo(x1, y1); ctx.lineTo(xe, ye); ctx.strokeStyle = col(g.col, g.a ?? .85); ctx.lineWidth = (g.w || 1.2) * hr; ctx.stroke(); ctx.setLineDash([]) });
        (S.texts || []).forEach(t => { const x = X(t.time), y0 = Ym(t.price); if(x == null || y0 == null || x < -30 || x > W + 30) return; const y = t.mid ? y0 : y0 + (t.up ? -7 - (t.off || 0) : 7 + (t.off || 0)) * vr; ctx.textAlign = 'center'; ctx.textBaseline = t.mid ? 'middle' : t.up ? 'bottom' : 'top';
          const f1 = t.sz ? Math.round(t.sz * vr) : t.big ? Math.round(13 * vr) : fs; ctx.font = `600 ${f1}px ${LC.FONT}`;
          if(t.bg || t.bgc){ const w = ctx.measureText(t.text).width + 8 * hr, h = f1 + 4 * vr; ctx.fillStyle = t.bgc ? col(t.bgc, t.bga ?? 1) : t.bg; ctx.fillRect(x - w / 2, t.mid ? y - h / 2 : t.up ? y - h + 1 * vr : y - 1 * vr, w, h) }
          const hasBg = !!(t.bg || t.bgc) && !t.mid; ctx.fillStyle = col(t.col, t.a ?? 1); ctx.fillText(t.text, x, t.up ? y - (hasBg ? 1 * vr : 0) : y + (hasBg ? 1 * vr : 0)) });
        /* 상태판: 지금 할 일과 가격을 왼쪽 위(지표 이름 줄 아래) 카드로. 오른쪽은 가격표가 쓰니까 비워 둬요. 좁은 화면(휴대폰)에서도 모든 줄을 보여 주되, 글자와 줄 간격을 줄이고 긴 값은 잘라요 */
        if(S.panel && S.panel.length){ const cssW = W / hr, small = cssW < 560, f2 = Math.round((small ? 10 : 11) * vr), lh = f2 + (small ? 5 : 7) * vr, pad = (small ? 6 : 8) * hr, rows = S.panel; ctx.font = `600 ${f2}px ${LC.FONT}`; ctx.textBaseline = 'middle';
          const maxW = Math.min(W * (small ? .88 : .5), 430 * hr), kw = Math.max(...rows.map(r => ctx.measureText(r[0]).width)), fit = (s, w) => { if(ctx.measureText(s).width <= w) return s; let t = s; while(t.length > 1 && ctx.measureText(t + '…').width > w) t = t.slice(0, -1); return t + '…' };
          const vwMax = maxW - kw - pad * 3, vals = rows.map(r => fit(String(r[1]), vwMax)), vw = Math.max(...vals.map(s => ctx.measureText(s).width)), bw = kw + vw + pad * 3, bh = rows.length * lh + pad, x0 = 8 * hr; let y0 = 34 * vr; { try{ const lg = this.v.box.querySelector('.lg'), ch = this.v.box.querySelector('.cv-chart'); if(lg && ch) y0 = Math.max(y0, (lg.getBoundingClientRect().bottom - ch.getBoundingClientRect().top + 4) * vr) }catch(e){} }
          ctx.fillStyle = 'rgba(16,19,26,.86)'; ctx.fillRect(x0, y0, bw, bh); ctx.strokeStyle = 'rgba(255,255,255,.14)'; ctx.lineWidth = hr; ctx.strokeRect(x0 + hr / 2, y0 + hr / 2, bw - hr, bh - hr);
          rows.forEach((r, i) => { const y = y0 + pad / 2 + lh * (i + .5); ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(200,206,218,.75)'; ctx.fillText(r[0], x0 + pad, y); ctx.fillStyle = col(r[2] || '#e9ecf2', 1); ctx.fillText(vals[i], x0 + pad * 2 + kw, y) }) }
        return;
      }
      if(F.kind === 'between'){
        const A = ind.data[F.a] || [], B = ind.data[F.b] || []; if(!A.length || A.length !== B.length) return;
        const up = [], dn = []; for(let i = 0; i < A.length; i++){ const x = X(A[i].time); if(x == null || x < -50 || x > W + 50) continue; up.push([x, Y(A[i].value)]); dn.push([x, Y(B[i].value)]) }
        if(up.length < 2) return;
        if(st.color2){ /* 위·아래가 뒤바뀌면 다른 색 (일목 구름) */
          for(let i = 1; i < up.length; i++){ ctx.beginPath(); ctx.moveTo(up[i-1][0], up[i-1][1]); ctx.lineTo(up[i][0], up[i][1]); ctx.lineTo(dn[i][0], dn[i][1]); ctx.lineTo(dn[i-1][0], dn[i-1][1]); ctx.closePath();
            ctx.fillStyle = up[i][1] <= dn[i][1] ? st.color : st.color2; ctx.fill() } return }
        ctx.beginPath(); up.forEach(([x,y], i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y)); for(let i = dn.length-1; i >= 0; i--) ctx.lineTo(dn[i][0], dn[i][1]);
        ctx.closePath(); ctx.fillStyle = st.color; ctx.fill(); return;
      }
      if(F.kind === 'ew'){
        const E = ind.data[F.key]; if(!E) return; const up = parseColor(st.color), dn = parseColor(st.color2 || st.color), fs = Math.round(11 * vr);
        ctx.font = `600 ${fs}px ${LC.FONT}`; ctx.textAlign = 'center';
        const path = (pts, col, dash) => { ctx.beginPath(); let ok = false; pts.forEach(q => { const x = X(q.time), y = Y(q.price); if(x == null || y == null) return; ok ? ctx.lineTo(x, y) : ctx.moveTo(x, y); ok = true });
          ctx.setLineDash(dash ? [4*hr, 4*hr] : []); ctx.strokeStyle = col; ctx.lineWidth = 1.6 * hr; ctx.stroke(); ctx.setLineDash([]) };
        const label = (q, prev, col) => { const x = X(q.time), y = Y(q.price); if(x == null || y == null || !q.label) return; const above = prev ? q.price > prev.price : true;
          ctx.fillStyle = col; ctx.textBaseline = above ? 'bottom' : 'top'; ctx.fillText(q.label, x, y + (above ? -5 : 5) * vr) };
        E.waves.forEach(w => { const col = w.bull ? up : dn, solid = mkColor(col.hex, 1);
          path(w.pts, mkColor(col.hex, .9)); w.pts.forEach((q, i) => label(q, w.pts[i-1], solid));
          if(w.abc.length){ const all = [w.pts[5], ...w.abc]; path(all, mkColor(col.hex, .6), true); w.abc.forEach((q, i) => label(q, all[i], mkColor(col.hex, .8))) } });
        if(E.fibs.length && E.from != null){ const x0 = X(E.from); if(x0 != null){ ctx.textAlign = 'left'; ctx.textBaseline = 'bottom'; ctx.font = `${Math.round(10 * vr)}px ${LC.FONT}`;
          E.fibs.forEach(f => { const y = Y(f.p); if(y == null) return; ctx.beginPath(); ctx.setLineDash([2*hr, 3*hr]); ctx.moveTo(x0, y); ctx.lineTo(W, y); ctx.strokeStyle = 'rgba(160,170,185,.55)'; ctx.lineWidth = hr; ctx.stroke(); ctx.setLineDash([]);
            ctx.fillStyle = 'rgba(160,170,185,.9)'; ctx.fillText(`${f.f} (${LC.fmtN ? LC.fmtN(f.p, ind.v ? ind.v.prec : 2) : f.p.toFixed(2)})`, x0 + 4*hr, y - 2*vr) }) } }
        return;
      }
      if(F.kind === 'vwt'){
        /* 리본: 띠~중간선은 진하게, 중간선 사이는 옅게. 네온 빛: VWMA 선 뒤에 넓고 옅은 선을 두 겹 */
        const V = ind.data[F.key] || [], cols = V.cols || ['#00ffbb', '#ff1744'], pts = [];
        for(const d of V){ const x = X(d.time); if(x == null || x < -50 || x > W + 50) continue; pts.push({ x, m:Y(d.m), u:Y(d.u), l:Y(d.l), um:Y(d.um), lm:Y(d.lm), t:d.t }) }
        if(pts.length < 2) return; const alpha = Math.max(0, Math.min(1, (100 - (+o.tr || 0))/100));
        const area = (s, e, k1, k2, col) => { ctx.beginPath(); for(let i = s; i <= e; i++) i === s ? ctx.moveTo(pts[i].x, pts[i][k1]) : ctx.lineTo(pts[i].x, pts[i][k1]);
          for(let i = e; i >= s; i--) ctx.lineTo(pts[i].x, pts[i][k2]); ctx.closePath(); ctx.fillStyle = col; ctx.fill() };
        const line = (s, e, col, w) => { ctx.beginPath(); for(let i = s; i <= e; i++) i === s ? ctx.moveTo(pts[i].x, pts[i].m) : ctx.lineTo(pts[i].x, pts[i].m); ctx.strokeStyle = col; ctx.lineWidth = w * hr; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke() };
        /* 선을 감싸는 리본: 선에서 ATR 띠 끝까지를 네 겹으로, 선 가까이는 진하고 바깥으로 갈수록 옅게 (트레이딩뷰처럼 가장자리 없이) */
        const band = (s, e, f, col) => { ctx.beginPath();
          for(let i = s; i <= e; i++){ const p = pts[i], y = p.m + (p.u - p.m) * f; i === s ? ctx.moveTo(p.x, y) : ctx.lineTo(p.x, y) }
          for(let i = e; i >= s; i--){ const p = pts[i]; ctx.lineTo(p.x, p.m + (p.l - p.m) * f) } ctx.closePath(); ctx.fillStyle = col; ctx.fill() };
        let i0 = 0; const run = (s, e) => { const hex = parseColor(pts[s].t > 0 ? cols[0] : cols[1]).hex;
          if(o.rib && alpha > 0){ const a = Math.min(.6, alpha * 2.4);   /* 투명도 90 → 리본 가장자리 약 8%, 선 가까이 약 45% */ [[1, .35], [.72, .5], [.45, .7], [.22, .9]].forEach(([f, k]) => band(s, e, f, mkColor(hex, a * k))) }
          if(o.glow && ind.style.plots[0].visible){ line(s, e, mkColor(hex, .05), 16); line(s, e, mkColor(hex, .09), 10); line(s, e, mkColor(hex, .18), 5) } };
        for(let i = 1; i <= pts.length; i++) if(i === pts.length || pts[i].t !== pts[i0].t){ run(i0, Math.min(i, pts.length - 1)); i0 = i }
        return;
      }
      if(F.kind === 'vp'){
        const P = ind.data[F.key]; if(!P) return; const x0 = X(P.t0), x1 = X(P.t1); if(x0 == null || x1 == null) return;
        const span = Math.max(40 * hr, x1 - x0), mx = Math.max(...P.tot) || 1, wmax = span * Math.max(5, Math.min(100, +o.wid || 40))/100, yT = Y(P.hi), yB = Y(P.lo);
        if(o.box && yT != null && yB != null){ ctx.fillStyle = 'rgba(120,134,156,0.05)'; ctx.fillRect(x0, yT, x1 - x0, yB - yT); ctx.strokeStyle = 'rgba(120,134,156,0.45)'; ctx.lineWidth = hr; ctx.strokeRect(x0, yT, x1 - x0, yB - yT) }
        for(let r = 0; r < P.R; r++){ const ya = Y(P.lo + (r+1)*P.h), yb = Y(P.lo + r*P.h); if(ya == null || yb == null) continue; const inVA = r >= P.a && r <= P.z;
          const h = Math.max(1, yb - ya - Math.max(1, vr)), wu = P.up[r]/mx * wmax, wd = P.dn[r]/mx * wmax;
          if(o.right){ ctx.fillStyle = inVA ? o.vaUp : o.up; ctx.fillRect(x1 - wu, ya, wu, h); ctx.fillStyle = inVA ? o.vaDn : o.dn; ctx.fillRect(x1 - wu - wd, ya, wd, h) }
          else { ctx.fillStyle = inVA ? o.vaUp : o.up; ctx.fillRect(x0, ya, wu, h); ctx.fillStyle = inVA ? o.vaDn : o.dn; ctx.fillRect(x0 + wu, ya, wd, h) } }
        if(o.vaL){ ctx.setLineDash([4*hr, 3*hr]); ctx.strokeStyle = 'rgba(160,170,185,0.7)'; ctx.lineWidth = hr;
          [P.vaHi, P.vaLo].forEach(v => { const y = Y(v); if(y == null) return; ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke() }); ctx.setLineDash([]) }
        return;
      }
      if(F.kind === 'band'){
        const D = ind.data[F.key] || []; const pts = [];
        for(const d of D){ const x = X(d.time); if(x == null || x < -50 || x > W + 50) continue; pts.push({ x, u:Y(d.up), l:Y(d.lo), t:d.t }) }
        if(pts.length < 2) return;
        /* 같은 방향이 이어지는 구간마다 바깥 → 안쪽으로 겹겹이 칠해서 은은하게 빛나 보이게 */
        const layers = [[1, .35], [.66, .55], [.33, .8]];
        let i0 = 0;
        const run = (s, e) => { const col = parseColor(pts[s].t > 0 ? st.color : st.color2 || st.color);
          layers.forEach(([k, a]) => { ctx.beginPath();
            for(let i = s; i <= e; i++){ const p = pts[i], m = (p.u + p.l)/2, h = (p.l - p.u)/2*k; i === s ? ctx.moveTo(p.x, m - h) : ctx.lineTo(p.x, m - h) }
            for(let i = e; i >= s; i--){ const p = pts[i], m = (p.u + p.l)/2, h = (p.l - p.u)/2*k; ctx.lineTo(p.x, m + h) }
            ctx.closePath(); ctx.fillStyle = mkColor(col.hex, col.a * a); ctx.fill() }) };
        for(let i = 1; i <= pts.length; i++) if(i === pts.length || pts[i].t !== pts[i0].t){ run(i0, Math.min(i, pts.length - 1)); i0 = i }
      }
    });
  }
}
LC.IndFill = IndFill;

/* 차트 전체 설정 (모든 칸에 같이 적용, 바꾼 값만 저장) */
const DEF = theme => { const light = theme === 'light';
  return { upColor:'#3d5f99', downColor:'#8a8e96', bodyVisible:false, borderVisible:true, borderUp:'#5b9cf6', borderDown: light ? '#787b86' : '#d1d4dc', wickVisible:true, wickUp:'#5b9cf6', wickDown: light ? '#787b86' : '#d1d4dc',
    lineColor:'#5b9cf6', lineWidth:2,
    bgType:'solid', bg1: light ? '#ffffff' : '#0b0c0f', bg2: light ? '#eef2f7' : '#14161b',
    vGrid:true, vGridColor: light ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.045)', hGrid:true, hGridColor: light ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.045)',
    crossMode:'0', crossColor: light ? '#8a8e96' : '#6b6f78', crossStyle:'3',
    textColor: light ? '#5f636b' : '#8b8f98', fontSize:11, lastLine:true, lastLabel:true,
    watermark:false, legendOHLC:true, legendVals:true, countdown:true, prevClose:false, precision:'auto', legendTitle:true, legendChange:true, scaleLabels:true, indLabels:true,
    /* 2026-12 설정 창 확장 */
    pal:'wuho', bgPreset:'', swapUD:false, titleFmt:'full', legendVol:false, invert:false, rightOffset:8, marginTop:12, marginBottom:14, crossWidth:1,
    sepColor:'', scaleBorder:'', wmColor:'', wheelZoom:true, kinetic:false, time12:false, alertLines:true, alertPlus:true } };
/* 배경이 밝은지 (밝은 배경이면 칸 경계·십자선 꼬리표를 밝은 쪽 색으로) */
const lumOf = c => { const h = parseColor(c).hex, r = parseInt(h.slice(1, 3), 16), g = parseInt(h.slice(3, 5), 16), b = parseInt(h.slice(5, 7), 16); return (r * .299 + g * .587 + b * .114) / 255 };
/* 예전에 한 종목에만 저장하던 정밀도는 종목별 목록으로 옮겨요 */
const CS0 = store.get('chartStyle', {}); if(CS0.precSym && CS0.precision && CS0.precision !== 'auto'){ CS0.precBy = { ...(CS0.precBy || {}), [CS0.precSym]: CS0.precision } } delete CS0.precSym; delete CS0.precision;
const CS = LC.chartStyle = {
  user: CS0,
  get(){ const o = { ...DEF(LC.app && LC.app.theme), ...this.user }, sym = LC.app && LC.app.v ? LC.app.v.sym : null; o.precision = (this.user.precBy || {})[sym] || 'auto'; return o },
  precFor(sym){ return (this.user.precBy || {})[sym] || 'auto' },
  set(k, v){ if(k === 'precision'){ const sym = LC.app && LC.app.v ? LC.app.v.sym : null; const P = this.user.precBy = { ...(this.user.precBy || {}) }; if(sym){ if(v === 'auto') delete P[sym]; else P[sym] = v } }
    else this.user[k] = v; store.set('chartStyle', this.user); this.applyAll() },
  setMany(o){ Object.assign(this.user, o); store.set('chartStyle', this.user); this.applyAll() },
  reset(){ this.user = {}; store.set('chartStyle', {}); this.applyAll() },
  DEF, lumOf,
  applyAll(){ (LC.app ? LC.app.views : []).forEach(v => this.apply(v)) },
  mainOpts(type){ const S = this.get(), o = { priceLineVisible:S.lastLine, lastValueVisible:S.lastLabel };
    if((type === 'candle' || type === 'ha') && !S.bodyVisible) Object.assign(o, { priceLineVisible:false, lastValueVisible:false });
    if(type === 'candle' || type === 'ha') Object.assign(o, { upColor: S.bodyVisible ? S.upColor : 'rgba(0,0,0,0)', downColor: S.bodyVisible ? S.downColor : 'rgba(0,0,0,0)', borderVisible:S.borderVisible, borderUpColor:S.borderUp, borderDownColor:S.borderDown,
      wickVisible:S.wickVisible, wickUpColor:S.wickUp, wickDownColor:S.wickDown });
    if(type === 'hollow') Object.assign(o, { upColor:'rgba(0,0,0,0)', downColor:S.downColor, borderVisible:true, borderUpColor:S.upColor, borderDownColor:S.downColor, wickVisible:S.wickVisible, wickUpColor:S.wickUp, wickDownColor:S.wickDown });
    if(type === 'bar') Object.assign(o, { upColor:S.upColor, downColor:S.downColor, thinBars:false });
    if(type === 'line') Object.assign(o, { color:S.lineColor, lineWidth:+S.lineWidth });
    if(type === 'area'){ const c = parseColor(S.lineColor); Object.assign(o, { lineColor:S.lineColor, lineWidth:+S.lineWidth, topColor:mkColor(c.hex, .35), bottomColor:mkColor(c.hex, 0) }) }
    return o },
  apply(v){
    const S = this.get(); let light = LC.app && LC.app.theme === 'light'; try{ light = lumOf(S.bg1) > .55 }catch(e){}
    const border = S.scaleBorder || (light ? '#d6dce4' : 'rgba(255,255,255,0.08)'), sep = S.sepColor || border;
    const line = (c) => ({ color:c, style:+S.crossStyle, width:Math.max(1, Math.min(4, +S.crossWidth || 1)), labelBackgroundColor: light ? '#5b6678' : '#2b3647' });
    v.chart.applyOptions({
      layout:{ background: S.bgType === 'gradient' ? { type:L.ColorType.VerticalGradient, topColor:S.bg1, bottomColor:S.bg2 } : { type:L.ColorType.Solid, color:S.bg1 },
        textColor:S.textColor, fontSize:+S.fontSize, fontFamily:LC.FONT, panes:{ separatorColor:sep, separatorHoverColor: light ? '#b8c2cf' : 'rgba(255,255,255,0.2)' } },
      grid:{ vertLines:{ visible:S.vGrid, color:S.vGridColor }, horzLines:{ visible:S.hGrid, color:S.hGridColor } },
      crosshair:{ mode:+S.crossMode, vertLine:line(S.crossColor), horzLine:line(S.crossColor) },
      handleScale:{ mouseWheel: S.wheelZoom !== false }, kineticScroll:{ mouse: !!S.kinetic },
      rightPriceScale:{ borderColor:border, invertScale: !!S.invert, scaleMargins:{ top: Math.max(0, Math.min(40, +S.marginTop)) / 100, bottom: Math.max(0, Math.min(40, +S.marginBottom)) / 100 } }, timeScale:{ borderColor:border } });
    /* 오른쪽 여백은 바뀔 때만 (넣을 때마다 차트가 맨 오른쪽으로 튀어요) */
    const ro = Math.max(0, Math.min(60, +S.rightOffset || 0)); if(v._ro !== ro){ if(v._ro != null || ro !== 8) v.chart.timeScale().applyOptions({ rightOffset: ro }); v._ro = ro }
    /* 시간 글자: 24시간 / 오전·오후 */
    if(v._t12 !== !!S.time12){ v._t12 = !!S.time12; const hm = d => S.time12 ? `${d.getHours() < 12 ? '오전' : '오후'} ${(d.getHours() % 12) || 12}:${LC.pad(d.getMinutes())}` : LC.pad(d.getHours()) + ':' + LC.pad(d.getMinutes());
      v.chart.applyOptions({ timeScale:{ tickMarkFormatter:(t, type) => { const d = new Date(t*1000); return type===0 ? String(d.getFullYear()) : type===1 ? (d.getMonth()+1)+'월' : type===2 ? (d.getMonth()+1)+'/'+d.getDate() : hm(d) } },
        localization:{ locale:'ko-KR', timeFormatter:t => { const d = new Date(t*1000); return `${d.getFullYear()}-${LC.pad(d.getMonth()+1)}-${LC.pad(d.getDate())} ${hm(d)}` } } }) }
    v.setTitle && v.setTitle(); v.box.classList.toggle('lg-vol', !!S.legendVol);
    v.series.applyOptions(this.mainOpts(v.type)); v.lastLabel && v.lastLabel();
    const ck = S.borderUp + S.borderDown + S.upColor + S.downColor + S.borderVisible; if(v.indColorKey !== ck){ const first = v.indColorKey == null; v.indColorKey = ck; if(!first && v.shown && v.shown.length) v.updateInds(true) }
    /* 정밀도는 바꿀 때 보던 종목에만 써요 (BTC에서 1로 맞춘 게 0.08짜리 코인에 가면 눈금이 전부 0이 돼요) */
    const pv = this.precFor(v.sym), fixed = pv !== 'auto', pr = fixed ? +pv : (v.autoPrec ?? v.prec); if(v.prec !== pr){ v.autoPrec = v.autoPrec ?? v.prec; v.prec = pr; v.applyPrec ? v.applyPrec() : v.series.applyOptions({ priceFormat:{ type:'price', precision:pr, minMove:1/10**pr } }) }
    if(v.prevCloseOn !== S.prevClose){ v.prevCloseOn = S.prevClose; if(v.shown && v.shown.length) v.renderAll() }
    v.inds.forEach(i => i.series.forEach(se => { try{ se.applyOptions({ lastValueVisible: !i.def.overlay && S.indLabels }) }catch(e){} }));
    v.box.classList.toggle('no-title', !S.legendTitle); v.box.classList.toggle('no-chg', !S.legendChange);
    v.box.classList.toggle('no-ohlc', !S.legendOHLC); v.box.classList.toggle('no-vals', !S.legendVals); v.box.classList.toggle('no-cd', !S.countdown);
    try{
      if(S.watermark && L.createTextWatermark){ const lines = [{ text:v.sym.replace(/USDT$/, '') + (v.market === 'futures' ? ' · 무기한' : ''), color: S.wmColor || (light ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.05)'), fontSize:64, fontFamily:LC.FONT, fontStyle:'700' }];
        if(v.wm) v.wm.applyOptions({ lines }); else v.wm = L.createTextWatermark(v.chart.panes()[0], { horzAlign:'center', vertAlign:'center', lines }) }
      else if(v.wm){ v.wm.detach(); v.wm = null }
    }catch(e){}
  },
  /* 설정 창은 chartset.js 에 있어요 (LC.chartStyle.modal) */
  modal(){ LC.toast('설정 창을 불러오지 못했어요. 새로고침해 주세요.', 'err') }
};

/* 오른쪽 클릭 메뉴 */
LC.ctxMenu = (x, y, items) => {
  document.querySelectorAll('.ctxm').forEach(m => m.remove());
  const m = document.createElement('div'); m.className = 'ctxm';
  m.innerHTML = items.map((it, i) => it === '-' ? '<hr>' : `<button data-i="${i}">${esc(it[0])}${it[2] ? `<small>${esc(it[2])}</small>` : ''}</button>`).join('');
  document.body.appendChild(m);
  const r = m.getBoundingClientRect(); m.style.left = Math.min(x, innerWidth - r.width - 6) + 'px'; m.style.top = Math.min(y, innerHeight - r.height - 6) + 'px';
  const off = e => { if(!m.contains(e.target)){ m.remove(); document.removeEventListener('mousedown', off, true) } };
  setTimeout(() => document.addEventListener('mousedown', off, true));
  m.onclick = e => { const b = e.target.closest('button'); if(!b) return; m.remove(); document.removeEventListener('mousedown', off, true); items[+b.dataset.i][1]() };
};
})();

;
/* js/chartset.js */
/* 차트 설정 창: 위에 찾기, 왼쪽 목차, 오른쪽은 한 장으로 죽 이어지는 항목들.
   바꾸면 바로 차트에 보이고, 취소(또는 Esc·바깥 누르기)하면 창을 열기 전으로 되돌려요. 모든 칸(분할 화면)에 같이 적용돼요.
   style.js 의 LC.chartStyle 값(바꾼 것만 저장)을 그대로 쓰고, 몇 가지는 원래 쓰던 저장 이름(peekOn·alertTone 등)에 둬요. */
(() => {
const { store, esc } = LC, CS = LC.chartStyle, { colorField, readColor } = LC.color;
const byId = id => document.getElementById(id);
const I = p => `<svg viewBox="0 0 24 24">${p}</svg>`;
/* 차트 바탕 4가지 (배경·격자·눈금 글자·십자선 색을 같이 바꿔요) */
const BGS = [
  ['dark', '어두움', { bgType:'solid', bg1:'#0b0c0f', bg2:'#14161b', vGridColor:'rgba(255,255,255,0.045)', hGridColor:'rgba(255,255,255,0.045)', textColor:'#8b8f98', crossColor:'#6b6f78' }],
  ['gray', '회색', { bgType:'solid', bg1:'#1d2027', bg2:'#252932', vGridColor:'rgba(255,255,255,0.06)', hGridColor:'rgba(255,255,255,0.06)', textColor:'#9ba1ab', crossColor:'#7c818b' }],
  ['light', '밝음', { bgType:'solid', bg1:'#ffffff', bg2:'#eef2f7', vGridColor:'rgba(0,0,0,0.06)', hGridColor:'rgba(0,0,0,0.06)', textColor:'#5f636b', crossColor:'#8a8e96' }],
  ['paper', '종이', { bgType:'solid', bg1:'#f5efe3', bg2:'#ece3d0', vGridColor:'rgba(70,50,20,0.08)', hGridColor:'rgba(70,50,20,0.08)', textColor:'#6d6150', crossColor:'#9a8d78' }] ];
/* 색 묶음 9가지: [이름, [상승, 하락]]. 우호 기본은 속이 빈 캔들이고, 배경 밝기에 맞춰 하락 색이 달라요 */
const PALS = [['wuho', '우호 기본', null], ['classic', '초록·빨강', ['#26a69a', '#ef5350']], ['kr', '한국식', ['#e8414e', '#2f6fe0']], ['neon', '형광', ['#00e5a0', '#ff2d6f']],
  ['sea', '바다', ['#29c5d6', '#6274d8']], ['dusk', '노을', ['#ffb547', '#e2626b']], ['pastel', '파스텔', ['#8fd3c8', '#f3a0bd']], ['mono', '흑백', ['#e3e5e8', '#7a7f88']], ['forest', '숲', ['#8cc152', '#b0876b']]];
const CANDLE = ['upColor', 'downColor', 'borderUp', 'borderDown', 'wickUp', 'wickDown', 'bodyVisible', 'borderVisible', 'wickVisible', 'lineColor'];
const lightOf = c => { try{ return CS.lumOf(c) > .55 }catch(e){ return false } };
const palVals = (id, light) => { if(id === 'wuho'){ const D = CS.DEF(light ? 'light' : 'dark'); return Object.fromEntries(CANDLE.map(k => [k, D[k]])) }
  const P = PALS.find(x => x[0] === id); if(!P) return {}; const [u, d] = P[2];
  return { upColor:u, downColor:d, borderUp:u, borderDown:d, wickUp:u, wickDown:d, bodyVisible:true, borderVisible:true, wickVisible:true, lineColor:u } };
const swapVals = S => ({ upColor:S.downColor, downColor:S.upColor, borderUp:S.borderDown, borderDown:S.borderUp, wickUp:S.wickDown, wickDown:S.wickUp });
/* 작은 캔들 그림 (카드 미리보기) */
const mini = (bg, up, dn, hollow) => { const K = [[8, 7, 25, 11, 19, 1], [18, 10, 26, 13, 21, 0], [28, 4, 21, 7, 15, 1], [38, 2, 18, 5, 12, 1], [48, 6, 23, 9, 17, 0]];
  return `<svg class="cs-mini" viewBox="0 0 56 30" preserveAspectRatio="xMidYMid meet" style="background:${esc(bg)}">${K.map(([x, hi, lo, t, b, u]) => { const c = esc(u ? up : dn);
    return `<line x1="${x}" y1="${hi}" x2="${x}" y2="${lo}" stroke="${c}" stroke-width="1.1"/><rect x="${x - 2.6}" y="${t}" width="5.2" height="${b - t}" rx=".6" fill="${hollow && u ? 'none' : c}" stroke="${c}" stroke-width="1"/>` }).join('')}</svg>` };
const lc = s => String(s || '').toLowerCase();
const SKEYS = ['peekOn', 'alertTone', 'alertBig', 'alertVol', 'drawDef'];
const TONE_OPTS = [['auto', '방향 따라 (오르면 높게 · 내리면 낮게)'], ['alert', '띵동 두 번'], ['up', '짧게 올라가는 소리'], ['pull', '톡톡톡 세 번'], ['off', '소리 끔']];

CS.modal = function(){
  const v0 = LC.app && LC.app.v, snap = JSON.stringify(this.user), snapS = Object.fromEntries(SKEYS.map(k => [k, JSON.stringify(store.get(k, null))]));
  const th0 = LC.app && LC.app.theme, type0 = v0 && v0.type; let mode0 = 0; try{ mode0 = v0 ? v0.chart.priceScale('right').options().mode : 0 }catch(e){}
  let ok = false, B = null, Q = '';
  const F = LC.panels && LC.panels.find(p => p.id === 'flow'), W = LC.panels && LC.panels.find(p => p.id === 'whale');
  const curMode = () => { const v = LC.app && LC.app.v; try{ return v ? v.chart.priceScale('right').options().mode : 0 }catch(e){ return 0 } };
  const setMode = m => { const v = LC.app && LC.app.v; if(!v) return; m = +m; v.log = m === 1; v.chart.priceScale('right').applyOptions({ mode: m });
    const bl = byId('btnLog'), bp = byId('btnPct'); bl && bl.classList.toggle('on', m === 1); bp && bp.classList.toggle('on', m === 2) };
  /* 항목 그리기 도우미: data-q 는 찾기에 쓰는 글자예요 */
  const row = (label, ctl, kw = '') => `<div class="cs-row" data-q="${esc(lc(label.replace(/<[^>]+>/g, '') + ' ' + kw))}"><span>${label}</span><span class="sctl">${ctl}</span></div>`;
  const note = t => `<p class="cs-note" data-q="${esc(lc(t))}">${t}</p>`;
  const grp = (title, items, kw = '') => `<div class="cs-g" data-q="${esc(lc(title + ' ' + kw))}"><h5>${title}</h5>${items.join('')}</div>`;
  const chk = (k, on) => `<input type="checkbox" data-sk="${k}" ${on ? 'checked' : ''}>`;
  const seg = (k, val, opts) => `<span class="cs-seg" data-seg="${k}">${opts.map(([v, n]) => `<button type="button" data-v="${v}" class="${String(val) === String(v) ? 'on' : ''}">${n}</button>`).join('')}</span>`;
  const sel = (k, val, opts) => `<select data-sk="${k}">${opts.map(([v, n]) => `<option value="${esc(v)}" ${String(val) === String(v) ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
  const num = (k, val, min, max) => `<input class="inp num cs-num" type="number" data-sk="${k}" data-num="1" min="${min}" max="${max}" step="1" value="${esc(val)}">`;
  const col = (k, val) => colorField(k, val);
  const SECS = () => { const S = CS.get(), light = lightOf(S.bg1), dd = (store.get('drawDef', {}) || {}).alert || {}, vol = +store.get('alertVol', 0.6);
    const W0 = palVals('wuho', light), prevCols = S.pal && S.pal !== 'wuho' ? palVals(S.pal, light) : W0, sw = o => S.swapUD ? { ...o, ...swapVals(o) } : o;
    const types = byId('typeSel') ? [...byId('typeSel').options].map(o => [o.value, o.textContent]) : [];
    const grid = S.vGrid && S.hGrid ? 'both' : S.vGrid ? 'v' : S.hGrid ? 'h' : 'none';
    return [
    ['테마', I('<circle cx="12" cy="12" r="8.5"/><circle cx="8.5" cy="10" r="1.2"/><circle cx="12" cy="7.5" r="1.2"/><circle cx="15.5" cy="10" r="1.2"/><path d="M12 20.5c-1.5 0-2-1-1.5-2.2.6-1.4-.4-2.3-1.8-2.3H7"/>'), '배경 색 묶음 팔레트 다크 라이트', [
      grp('차트 바탕', [`<div class="cs-cards" data-q="차트 바탕 배경 어두움 회색 밝음 종이">${BGS.map(([id, nm, b]) => { const c = sw(S.pal && S.pal !== 'wuho' ? palVals(S.pal, lightOf(b.bg1)) : palVals('wuho', lightOf(b.bg1)));
          return `<button type="button" class="cs-card ${S.bgPreset === id ? 'on' : ''}" data-act="bg:${id}">${mini(b.bg1, c.borderUp, c.borderDown, !c.bodyVisible)}<span>${nm}</span></button>` }).join('')}</div>`,
        note('차트 칸 배경만 바뀌어요. 사이트 전체 밝기는 아래 "화면"의 "사이트 밝기"나 위 메뉴의 해·달 단추로 바꿔요.')], '배경'),
      grp('색 묶음', [`<div class="cs-pals" data-q="색 묶음 팔레트 우호 기본 초록 빨강 한국식 형광 바다 노을 파스텔 흑백 숲">${PALS.map(([id, nm]) => { const c = palVals(id, light);
          return `<button type="button" class="cs-pal ${S.pal === id ? 'on' : ''}" data-act="pal:${id}"><span class="cs-dots"><i style="background:${esc(c.borderUp)}"></i><i style="background:${esc(c.borderDown)}"></i></span>${nm}</button>` }).join('')}</div>`,
        note('캔들 몸통·테두리·심지와 라인 차트 색을 한 번에 바꿔요. 거래량 막대처럼 캔들 색을 따르는 지표도 같이 바뀌어요.')], '팔레트 캔들 색'),
      grp('상승·하락 색', [`<div class="cs-sw" data-q="상승 하락 색 서로 바꾸기 반대">${[[0, '그대로', '상승 · 하락 색 그대로'], [1, '서로 바꾸기', '상승 칸에 하락 색, 하락 칸에 상승 색']].map(([k, nm, sub]) => { const c = k ? swapVals(prevCols) : prevCols;
          return `<button type="button" class="cs-card ${!!S.swapUD === !!k ? 'on' : ''}" data-act="swap:${k}">${mini(S.bg1, c.borderUp, c.borderDown, !prevCols.bodyVisible)}<span><b>${nm}</b><small>${sub}</small></span></button>` }).join('')}</div>`,
        note('작도와 지표가 따로 가진 색은 그대로예요. 캔들 색을 하나씩 고르려면 아래 "봉 모양"의 "캔들"에서 바꿔요.')], '반대 뒤집기') ], `<button type="button" class="cs-rnd" data-act="rnd" title="바탕과 색 묶음을 아무거나 골라 봐요 (마음에 안 들면 취소)">${I('<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1.2"/><circle cx="15" cy="15" r="1.2"/><circle cx="15" cy="9" r="1.2"/><circle cx="9" cy="15" r="1.2"/>')}무작위</button>`],
    ['화면', I('<rect x="3" y="4.5" width="18" height="12" rx="1.5"/><path d="M9 20h6M12 16.5V20"/>'), '밝기 글자 크기 마우스 여백', [
      grp('밝기와 글자', [row('사이트 밝기', seg('appTheme', LC.app ? LC.app.theme || 'dark' : 'dark', [['dark', '어둡게'], ['light', '밝게']]), '테마 다크 라이트'),
        row('차트 눈금 글자 크기', seg('fontSize', String(S.fontSize), [['10', '작게'], ['11', '보통'], ['13', '크게'], ['15', '아주 크게']]), '폰트'),
        note('사이트 밝기는 위 줄·목록·창까지 전체가 바뀌어요. 눈금 글자 크기는 가격·시간 눈금 글자예요.')]),
      grp('마우스', [row('마우스 휠로 확대·축소', chk('wheelZoom', S.wheelZoom !== false), '스크롤 줌'),
        row('끌다가 놓으면 미끄러지듯 이어서 밀기', chk('kinetic', !!S.kinetic), '관성 스크롤'),
        row('왼쪽 버튼 꾹 누르면 가격 거리·사건 이름표 보기', chk('@peekOn', store.get('peekOn', true) !== false), '꾹 눌러 보기 스윕 거래량 롱프레스'),
        note('꾹 눌러 보기를 켜 두면 차트를 0.35초 넘게 누르고 있을 때 누른 가격까지 몇 %인지와 근처 스윕·거래량 몇 배·돌파 같은 이름표가 떠요. 짧게 끌면 예전처럼 차트가 밀려요.')]),
      grp('여백', [row('오른쪽 빈칸 (봉 수)', num('rightOffset', S.rightOffset, 0, 60), '오른쪽 여백 마진'),
        row('위 여백 (%)', num('marginTop', S.marginTop, 0, 40), '마진'), row('아래 여백 (%)', num('marginBottom', S.marginBottom, 0, 40), '마진'),
        note('오른쪽 빈칸은 마지막 봉 오른쪽에 비워 둘 봉 개수예요. 위·아래 여백은 가격 칸 높이에서 비워 둘 비율이에요.')]) ]],
    ['봉 모양', I('<path d="M8 4v16M16 6v12"/><rect x="5.5" y="8" width="5" height="8" rx="1"/><rect x="13.5" y="9" width="5" height="6" rx="1"/>'), '캔들 종류 정밀도 시간', [
      grp('차트 종류', [row('지금 칸 차트 종류', sel('@type', v0 ? v0.type : 'candle', types), '캔들 바 라인 영역 하이킨아시')]),
      grp('캔들', [row('앞 봉 종가와 견줘 색 정하기', chk('prevClose', !!S.prevClose), '이전 종가 기준'),
        note('켜면 봉 색을 그 봉 시가 대신 바로 앞 봉 종가와 견줘 정해요 (앞 봉보다 높게 끝나면 상승 색).'),
        row('몸통 · 상승 · 하락', chk('bodyVisible', S.bodyVisible) + col('upColor', S.upColor) + col('downColor', S.downColor), '바디'),
        row('테두리 · 상승 · 하락', chk('borderVisible', S.borderVisible) + col('borderUp', S.borderUp) + col('borderDown', S.borderDown), '경계선'),
        row('심지 · 상승 · 하락', chk('wickVisible', S.wickVisible) + col('wickUp', S.wickUp) + col('wickDown', S.wickDown), '윅 꼬리'),
        row('빠르게 고르기', ['wuho', 'classic', 'kr'].map(id => `<button type="button" class="cs-chip" data-act="pal:${id}">${PALS.find(p => p[0] === id)[1]}</button>`).join(''), '프리셋')]),
      grp('라인·영역 차트', [row('선 색', col('lineColor', S.lineColor)), row('선 굵기', seg('lineWidth', String(S.lineWidth), [['1', '1'], ['2', '2'], ['3', '3'], ['4', '4']]))]),
      grp('숫자와 시간', [row('가격 소수 자리 (이 종목)', sel('precision', S.precision, [['auto', '기본 (거래소 호가 단위)'], ['0', '1'], ['1', '0.1'], ['2', '0.01'], ['3', '0.001'], ['4', '0.0001'], ['5', '0.00001'], ['6', '0.000001'], ['8', '0.00000001']]), '정밀도 소수점'),
        row('시간 글자', seg('time12', S.time12 ? '1' : '0', [['0', '24시간 (14:30)'], ['1', '오전·오후 (오후 2:30)']]), '시간 형식 12시간'),
        row('시간대', '<b class="cs-fix">한국 (UTC+9)</b>', '타임존'),
        note('소수 자리는 지금 보는 종목에만 저장돼요. 시간은 모두 한국 시간이에요.')]) ]],
    ['상태줄', I('<path d="M4 6h16M4 12h10M4 18h13"/>'), '범례 레전드 종목 이름 시고저종', [
      grp('종목', [row('종목 이름', chk('legendTitle', S.legendTitle) + sel('titleFmt', S.titleFmt, [['full', '전체 (BTCUSDT.P · 4시간 · BINANCE)'], ['short', '짧게 (BTC · 4시간)'], ['sym', '종목만 (BTCUSDT.P)']]), '제목'),
        row('시가·고가·저가·종가', chk('legendOHLC', S.legendOHLC), 'ohlc'), row('봉 변화량 (가격 · %)', chk('legendChange', S.legendChange)), row('거래량', chk('legendVol', !!S.legendVol), '볼륨')]),
      grp('지표', [row('지표 값', chk('legendVals', S.legendVals))]),
      grp('시간', [row('봉 마감까지 남은 시간 (가격 꼬리표 아래)', chk('countdown', S.countdown), '카운트다운')]) ]],
    ['눈금과 선', I('<path d="M5 4v16h15"/><path d="M9 14l3-3 3 2 4-5"/>'), '가격 눈금 로그 퍼센트 꼬리표 십자선', [
      grp('가격 눈금', [row('눈금 방식 (지금 칸)', seg('scaleMode', String(curMode()), [['0', '보통'], ['1', '로그'], ['2', '퍼센트'], ['3', '100 기준']]), '로그 퍼센트 인덱스'),
        row('눈금 뒤집기 (위아래 반대로)', chk('invert', !!S.invert), '반전 인버트'),
        note('퍼센트는 화면 맨 왼쪽 봉을 0%로, 100 기준은 그 봉을 100으로 놓고 보여 줘요. 아래 줄의 % · 로그 단추와 같은 설정이에요.')]),
      grp('꼬리표와 선', [row('현재가 꼬리표', chk('lastLabel', S.lastLabel), '라벨'), row('현재가 가로선', chk('lastLine', S.lastLine), '라인'), row('지표 값 꼬리표 (아래 칸 지표)', chk('indLabels', S.indLabels), '라벨')]),
      grp('십자선', [row('선 색 · 모양', col('crossColor', S.crossColor) + sel('crossStyle', String(S.crossStyle), [['0', '실선'], ['1', '점선'], ['2', '파선'], ['3', '긴 파선']])),
        row('굵기', seg('crossWidth', String(S.crossWidth || 1), [['1', '1px'], ['2', '2px'], ['3', '3px'], ['4', '4px']])),
        row('움직임', sel('crossMode', String(S.crossMode), [['0', '자유롭게'], ['1', '종가에 붙기'], ['3', '시·고·저·종에 붙기'], ['2', '숨기기']]), '자석 크로스헤어')], '크로스헤어') ]],
    ['캔버스', I('<rect x="3.5" y="4.5" width="17" height="15" rx="1.5"/><path d="M3.5 10h17M10 4.5v15"/>'), '배경 격자 워터마크 칸 나눔', [
      grp('배경', [row('배경 칠하기', sel('bgType', S.bgType, [['solid', '단색'], ['gradient', '위아래 그라데이션']]) + col('bg1', S.bg1) + (S.bgType === 'gradient' ? col('bg2', S.bg2) : ''), '그라데이션')]),
      grp('격자', [row('격자선', seg('grid', grid, [['both', '세로·가로'], ['v', '세로만'], ['h', '가로만'], ['none', '없음']]), '그리드'),
        row('세로 격자 색', col('vGridColor', S.vGridColor)), row('가로 격자 색', col('hGridColor', S.hGridColor))], '그리드'),
      grp('선과 글자', [row('칸 나눔 선', col('sepColor', S.sepColor || (light ? '#d6dce4' : '#24272e')), '구분선 패널'), row('눈금 테두리', col('scaleBorder', S.scaleBorder || (light ? '#d6dce4' : '#24272e')), '경계'),
        row('눈금 글자', col('textColor', S.textColor), '폰트 색')]),
      grp('워터마크', [row('가운데 종목 이름', chk('watermark', !!S.watermark) + col('wmColor', S.wmColor || (light ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.05)')))]),
      grp('차트 위 표시', [row('큰 체결·청산 동그라미', `<input type="checkbox" id="csBub" ${F && F.cfg.bubbles ? 'checked' : ''}>`, '버블'),
        row('하이퍼리퀴드 고래 청산 지도', `<input type="checkbox" id="csMap" ${W && W.cfg.map ? 'checked' : ''}>`, '고래')]) ]],
    ['알림', I('<path d="M6 16V11a6 6 0 0112 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 004 0"/>'), '가격 알림 소리 팝업', [
      grp('가격 알림', [row('차트에 알림 선 보이기', chk('alertLines', S.alertLines !== false)), row('새 알림 선 색', col('@alertColor', dd.color || '#ff9f1c')),
        row('가격 눈금 옆 + 단추 (누르면 그 가격에 알림)', chk('alertPlus', S.alertPlus !== false), '플러스 버튼'),
        note('알림은 왼쪽 도구 막대의 종 모양, Alt+A, 가격 눈금 옆 + 단추로 만들어요. 알림 선을 끌면 가격이 옮겨지고, 두 번 누르면 고치거나 지울 수 있어요.')]),
      grp('울릴 때', [row('소리', sel('@alertTone', store.get('alertTone', 'auto'), TONE_OPTS) + '<button type="button" class="cs-chip" data-act="tone">▶ 들어 보기</button>', '사운드'),
        row('소리 크기', `<input type="range" min="0" max="1" step="0.05" data-sk="@alertVol" value="${vol}"><b class="num cs-vol">${vol ? Math.round(vol * 100) + '%' : '끔'}</b>`, '볼륨'),
        row('차트 위에 큰 알림 띄우기', chk('@alertBig', store.get('alertBig', true) !== false), '팝업'),
        note('큰 알림을 끄면 오른쪽 아래 작은 알림만 떠요. 이 탭이 열려 있을 때 울리고, 알림 기록·바탕화면 알림·텔레그램은 위 메뉴 "알림"에서 관리해요.')]) ]] ] };
  const html = () => SECS().map(([nm, , kw, groups, extra], i) => `<section class="cs-sec" data-s="${i}" data-q="${esc(lc(nm))}"><h4>${nm}${extra || ''}</h4>${groups.join('')}</section>`).join('')
    + '<div class="cs-empty" hidden></div>';
  const shell = `<label class="cs-find">${I('<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>')}<input id="csQ" type="search" placeholder="설정 찾기 (예: 격자, 소리, 여백, 로그)" autocomplete="off"></label>
    <div class="cs-mid"><nav class="cs-nav">${SECS().map(([nm, ic], i) => `<button type="button" data-s="${i}" class="${i ? '' : 'on'}">${ic}<span>${nm}</span></button>`).join('')}</nav><div class="cs-body">${html()}</div></div>
    <div class="row-end"><button class="btn" id="csTpl" title="지금 설정을 이름 붙여 저장하거나 불러와요">템플릿 ▾</button><button class="btn" id="csReset" title="차트 설정을 처음 값으로 (취소를 누르면 되돌아가요)">초기화</button><span class="sp"></span><button class="btn" id="csCancel">취소</button><button class="btn pri" id="csOk">확인</button></div>`;
  LC.modal('차트 설정', shell, (mb, close) => { mb.parentNode.classList.add('sdlg'); B = mb.querySelector('.cs-body'); const nav = mb.querySelector('.cs-nav'), qi = mb.querySelector('#csQ');
    const spy = () => { if(Q) return; let cur = 0; const st = B.scrollTop; B.querySelectorAll('.cs-sec').forEach(s => { if(s.offsetTop - 40 <= st) cur = +s.dataset.s });
      if(st + B.clientHeight >= B.scrollHeight - 4){ const L = [...B.querySelectorAll('.cs-sec')].pop(); if(L) cur = +L.dataset.s }
      nav.querySelectorAll('button').forEach(b => b.classList.toggle('on', +b.dataset.s === cur)) };
    const filter = () => { const q = lc(Q.trim()); let any = false;
      B.querySelectorAll('.cs-sec').forEach(sec => { const sm = !q || sec.dataset.q.includes(q); let sAny = false;
        sec.querySelectorAll('.cs-g').forEach(g => { const gm = sm || g.dataset.q.includes(q); let gAny = false;
          g.querySelectorAll('[data-q]').forEach(r => { const m = gm || r.dataset.q.includes(q); r.hidden = !m; if(m) gAny = true }); g.hidden = !gAny; if(gAny) sAny = true });
        sec.hidden = !sAny; if(sAny) any = true });
      const em = B.querySelector('.cs-empty'); em.hidden = any; em.textContent = any ? '' : `"${Q.trim()}"에 맞는 설정이 없어요. 다른 말로 찾아보세요 (예: 색, 눈금, 알림).`;
      nav.querySelectorAll('button').forEach(b => { const s = B.querySelector(`.cs-sec[data-s="${b.dataset.s}"]`); b.classList.toggle('dim', !!q && (!s || s.hidden)); if(q) b.classList.remove('on') });
      if(!q) spy() };
    const render = () => { const st = B.scrollTop; B.innerHTML = html(); filter(); B.scrollTop = st; spy() };
    B.addEventListener('scroll', spy, { passive: true });
    qi.oninput = () => { Q = qi.value; filter(); B.scrollTop = 0 };
    nav.onclick = e => { const b = e.target.closest('[data-s]'); if(!b) return; if(Q){ Q = ''; qi.value = ''; filter() } const s = B.querySelector(`.cs-sec[data-s="${b.dataset.s}"]`); if(s) B.scrollTo({ top: s.offsetTop - 4 }) };
    /* 값 바꾸기 */
    const setStore = (k, v) => { if(k === 'alertColor'){ const D = store.get('drawDef', {}) || {}; D.alert = { ...(D.alert || {}), color: v }; store.set('drawDef', D); return }
      store.set(k, v); if(k === 'alertVol'){ const b = B.querySelector('.cs-vol'); if(b) b.textContent = +v ? Math.round(v * 100) + '%' : '끔' } };
    const setKey = (k, v) => { if(k[0] === '@'){ k = k.slice(1); if(k === 'type'){ const vw = LC.app && LC.app.v; if(vw){ vw.setType(v); const ts = byId('typeSel'); if(ts) ts.value = v } return } return setStore(k, v) }
      if(CANDLE.includes(k)) CS.setMany({ [k]: v, pal: '' }); else if(k === 'bgType' || k === 'bg1'){ CS.setMany({ [k]: v, bgPreset: '' }); if(k === 'bgType') render() } else CS.set(k, v) };
    mb.addEventListener('input', e => { const t = e.target, ck = t.closest && t.closest('[data-ck]'); if(ck) return setKey(ck.dataset.ck, readColor(ck));
      const k = t.dataset && t.dataset.sk; if(!k) return; setKey(k, t.type === 'checkbox' ? t.checked : t.dataset.num || t.type === 'range' ? +t.value : t.value) });
    B.addEventListener('click', e => { const sg = e.target.closest('[data-seg] [data-v]'); if(sg){ const k = sg.closest('[data-seg]').dataset.seg, v = sg.dataset.v;
        sg.parentNode.querySelectorAll('[data-v]').forEach(x => x.classList.toggle('on', x === sg));
        if(k === 'grid') CS.setMany({ vGrid: v === 'both' || v === 'v', hGrid: v === 'both' || v === 'h' });
        else if(k === 'appTheme'){ LC.app && LC.app.setTheme(v); render() }
        else if(k === 'scaleMode') setMode(v);
        else if(k === 'time12') CS.set('time12', v === '1');
        else if(k === 'crossWidth') CS.set('crossWidth', +v);
        else CS.set(k, v);
        return }
      const a = e.target.closest('[data-act]'); if(!a) return; const [act, arg] = a.dataset.act.split(':'), S = CS.get();
      if(act === 'bg'){ const b = BGS.find(x => x[0] === arg)[2], o = { ...b, bgPreset: arg }, Wn = S.swapUD ? { ...palVals('wuho', lightOf(S.bg1)), ...swapVals(palVals('wuho', lightOf(S.bg1))) } : palVals('wuho', lightOf(S.bg1));
        /* 캔들이 우호 기본 색 그대로면 새 바탕 밝기에 맞는 기본 색으로 (밝은 바탕에 밝은 회색 캔들이 안 보이지 않게) */
        if(S.pal === 'wuho' && CANDLE.every(k => CS.user[k] === undefined || String(S[k]) === String(Wn[k]))){ const nw = palVals('wuho', lightOf(b.bg1)); Object.assign(o, nw, S.swapUD ? swapVals(nw) : {}) }
        CS.setMany(o); render() }
      else if(act === 'pal'){ const o = { ...palVals(arg, lightOf(S.bg1)), pal: arg }; if(S.swapUD) Object.assign(o, swapVals(o)); CS.setMany(o); render() }
      else if(act === 'swap'){ const want = arg === '1'; if(!!S.swapUD !== want) CS.setMany({ ...swapVals(S), swapUD: want }); render() }
      else if(act === 'rnd'){ const pick = (L, cur) => { const R = L.filter(x => x[0] !== cur); return R[Math.floor(Math.random() * R.length)] };
        const [bid, , b] = pick(BGS, S.bgPreset), [pid] = pick(PALS, S.pal); CS.setMany({ ...b, bgPreset: bid, ...palVals(pid, lightOf(b.bg1)), pal: pid, swapUD: false }); render() }
      else if(act === 'tone'){ const t = store.get('alertTone', 'auto'); if(t === 'off') LC.toast('소리를 꺼 두었어요. 위에서 다른 소리를 고르면 들려요.', '', 3000); else if(!(+store.get('alertVol', 0.6))) LC.toast('소리 크기가 0이에요', '', 2500); else LC.chime(t === 'auto' ? 'up' : t, true) } });
    mb.querySelector('#csBub').onchange = e => { if(!F) return; F.cfg.bubbles = e.target.checked; store.set('flowCfg', F.cfg); const c = F.el && F.el.querySelector('[data-c=bubbles]'); if(c) c.checked = e.target.checked };
    mb.querySelector('#csMap').onchange = e => { if(!W) return; W.cfg.map = e.target.checked; store.set('whaleCfg', W.cfg); const c = W.el && W.el.querySelector('[data-c=map]'); if(c) c.checked = e.target.checked };
    /* 템플릿: 지금 설정을 이름 붙여 저장 · 불러오기 · 지우기 */
    mb.querySelector('#csTpl').onclick = e => { const r = e.currentTarget.getBoundingClientRect(), T = store.get('styleTpl', {}) || {}, names = Object.keys(T);
      const save = () => { const n = (prompt('템플릿 이름 (같은 이름이면 덮어써요)') || '').trim(); if(!n) return; const T2 = store.get('styleTpl', {}) || {}; T2[n] = { ...CS.user }; store.set('styleTpl', T2); LC.toast(`템플릿 "${n}"을 저장했어요`, 'ok', 2500) };
      const load = n => { const t = (store.get('styleTpl', {}) || {})[n]; if(!t) return; CS.user = { ...t }; store.set('chartStyle', CS.user); CS.applyAll(); render(); LC.toast(`템플릿 "${n}"을 불러왔어요`, 'ok', 2000) };
      /* 메뉴는 단추 위로 펼쳐요 (창 아래쪽이라 아래로 펴면 잘려요) */
      const up = items => { LC.ctxMenu(r.left, r.bottom, items); const m = document.querySelector('.ctxm'); if(m) m.style.top = Math.max(6, r.top - m.getBoundingClientRect().height - 6) + 'px' };
      const del = () => up(names.map(n => [`"${n}" 지우기`, () => { const T2 = store.get('styleTpl', {}) || {}; delete T2[n]; store.set('styleTpl', T2); LC.toast(`템플릿 "${n}"을 지웠어요`, '', 2000) }]));
      up([['지금 설정을 템플릿으로 저장…', save], ...(names.length ? ['-', ...names.map(n => [n, () => load(n), '불러오기']), '-', ['템플릿 지우기…', del]] : [])]) };
    mb.querySelector('#csReset').onclick = () => { CS.reset(); ['peekOn', 'alertTone', 'alertBig'].forEach(k => store.set(k, k === 'alertTone' ? 'auto' : true));
      const D = store.get('drawDef', {}) || {}; if(D.alert){ delete D.alert.color; store.set('drawDef', D) } render(); LC.toast('차트 설정을 처음 값으로 돌렸어요. 취소를 누르면 되돌아가요.', '', 3500) };
    mb.querySelector('#csCancel').onclick = close;
    mb.querySelector('#csOk').onclick = () => { ok = true; close() };
    setTimeout(() => qi.focus({ preventScroll: true }), 30);
  }, 'csdlg', () => { document.querySelectorAll('.cpop,.ctxm').forEach(x => x.remove()); if(ok) return;
    CS.user = JSON.parse(snap); store.set('chartStyle', CS.user);
    SKEYS.forEach(k => { const o = JSON.parse(snapS[k]); if(o === null){ try{ localStorage.removeItem('lc_' + k) }catch(e){} } else store.set(k, o) });
    if(LC.app && th0 && LC.app.theme !== th0) LC.app.setTheme(th0);
    const v = LC.app && LC.app.v; if(v && v === v0){ if(type0 && v.type !== type0){ v.setType(type0); const ts = byId('typeSel'); if(ts) ts.value = type0 } if(curMode() !== mode0) setMode(mode0) }
    CS.applyAll() });
};
})();

;
/* js/indicators.js */
/* 지표 계산과 목록. calc(candles, params, ctx)는 {키: [{time,value,color?}]}를 돌려줘요 */
(() => {
const sma = (vals, p) => { const out = new Array(vals.length).fill(null); let s = 0;
  for(let i=0;i<vals.length;i++){ s += vals[i]; if(i>=p) s -= vals[i-p]; if(i>=p-1) out[i] = s/p } return out };
const ema = (vals, p) => { const out = new Array(vals.length).fill(null); const k = 2/(p+1); let e = null, sum = 0, n = 0;
  for(let i=0;i<vals.length;i++){ const v = vals[i]; if(v==null) continue;
    if(e==null){ sum += v; n++; if(n===p){ e = sum/p; out[i] = e } } else { e = v*k + e*(1-k); out[i] = e } } return out };
/* 앞쪽 빈 값(null)을 건너뛰는 단순 이동평균 */
const smaN = (vals, p) => { const out = new Array(vals.length).fill(null); const w = []; let sum = 0;
  for(let i=0;i<vals.length;i++){ const v = vals[i]; if(v==null) continue; w.push(v); sum += v; if(w.length>p) sum -= w.shift(); if(w.length===p) out[i] = sum/p } return out };
const rma = (vals, p) => { const out = new Array(vals.length).fill(null); let r = null, s = 0, n = 0;
  for(let i=0;i<vals.length;i++){ const v = vals[i]; if(v==null) continue;
    if(r==null){ s += v; n++; if(n===p){ r = s/p; out[i] = r } } else { r = (r*(p-1)+v)/p; out[i] = r } } return out };
const stdev = (vals, p, mean) => vals.map((_, i) => { if(mean[i]==null) return null; let s = 0;
  for(let j=i-p+1;j<=i;j++) s += (vals[j]-mean[i])**2; return Math.sqrt(s/p) });
const src = (c, key) => c.map(b => key==='hl2' ? (b.high+b.low)/2 : key==='hlc3' ? (b.high+b.low+b.close)/3 : b[key]);
const toSeries = (c, vals) => { const out = []; for(let i=0;i<c.length;i++) if(vals[i]!=null && isFinite(vals[i])) out.push({time:c[i].time, value:vals[i]}); return out };
const rsiCalc = (vals, p) => { const g = [null], l = [null];
  for(let i=1;i<vals.length;i++){ const d = vals[i]-vals[i-1]; g.push(Math.max(d,0)); l.push(Math.max(-d,0)) }
  const ag = rma(g.slice(1),p), al = rma(l.slice(1),p);
  return [null, ...ag.map((a,i) => a==null ? null : al[i]===0 ? 100 : 100 - 100/(1 + a/al[i]))] };
const trueRange = c => c.map((b,i) => i===0 ? b.high-b.low : Math.max(b.high-b.low, Math.abs(b.high-c[i-1].close), Math.abs(b.low-c[i-1].close)));

const wma = (vals, p) => vals.map((_, i) => { if(i < p-1) return null; let s = 0, w = 0; for(let j = 0; j < p; j++){ const v = vals[i-j]; if(v == null) return null; s += v*(p-j); w += p-j } return s/w });
const hma = (vals, p) => { const h = Math.max(1, Math.round(p/2)), q = Math.max(1, Math.round(Math.sqrt(p))); const a = wma(vals, h), b = wma(vals, p); return wma(a.map((x,i) => x == null || b[i] == null ? null : 2*x - b[i]), q) };
const maBy = (type, v, p) => type === 'EMA' ? ema(v,p) : type === 'WMA' ? wma(v,p) : type === 'HMA' ? hma(v,p) : type === 'RMA' ? rma(v,p) : sma(v,p);
const hiN = (c, i, n, k='high') => { let m = -Infinity; for(let j = Math.max(0, i-n+1); j <= i; j++) m = Math.max(m, c[j][k]); return m };
const loN = (c, i, n, k='low') => { let m = Infinity; for(let j = Math.max(0, i-n+1); j <= i; j++) m = Math.min(m, c[j][k]); return m };

const colorBars = (arr, upFn) => arr.map((d, i, a) => ({...d, color: upFn(d, i, a) ? U(.6) : D(.6)}));
/* 지표의 오름/내림 색은 차트 캔들 색(경계선)을 따라가요 */
const U = a => { const S = LC.chartStyle ? LC.chartStyle.get() : null; return S ? LC.color.mkColor(LC.color.parseColor(S.borderVisible ? S.borderUp : S.upColor).hex, a) : `rgba(91,156,246,${a})` };
const D = a => { const S = LC.chartStyle ? LC.chartStyle.get() : null; return S ? LC.color.mkColor(LC.color.parseColor(S.borderVisible ? S.borderDown : S.downColor).hex, a) : `rgba(209,212,220,${a})` };
/* VWT 설정 묶음 [기간, 배수]과 색 묶음 */
const VWT_PRE = { '빠르게':[50, 1.2], '기본':[100, 1.5], '느리게':[200, 2] };
const vwtCols = (p, st) => p.theme === '클래식' ? ['#26a69a', '#ef5350'] : p.theme === '차트색' ? [U(1), D(1)]
  : p.theme === '직접' ? [(st && st.opts && st.opts.bull) || '#00ffbb', (st && st.opts && st.opts.bear) || '#ff1744'] : ['#00ffbb', '#ff1744'];
const DEFS = {
  VOL:{ label:'거래량', overlay:true, params:{}, series:[{key:'v', type:'hist', scale:'vol'}],
    calc:c => ({ v: c.map(b => ({time:b.time, value:b.volume, color: b.close>=b.open ? U(.45) : D(.45)})) }) },
  MA:{ label:'이동평균선', overlay:true, params:{period:20, type:'SMA', source:'close'}, colors:['#f0b90b'], series:[{key:'m', type:'line'}],
    title:p => `${p.type} ${p.period}`,
    calc:(c,p) => { const v = src(c,p.source); return { m: toSeries(c, maBy(p.type, v, +p.period)) } } },
  MAS:{ label:'이동평균선 묶음', overlay:true, params:{source:'close', t1:'SMA', p1:7, t2:'SMA', p2:25, t3:'SMA', p3:99, t4:'EMA', p4:0, t5:'SMA', p5:0, t6:'SMA', p6:0, t7:'SMA', p7:0, t8:'SMA', p8:0}, colors:['#f0b90b', '#e05bd6', '#5b9cf6', '#ff9f43', '#2ec4b6', '#c38bff', '#f0616d', '#9aa4b2'], series:[{key:'m1',type:'line',name:'1번'},{key:'m2',type:'line',name:'2번'},{key:'m3',type:'line',name:'3번'},{key:'m4',type:'line',name:'4번'},{key:'m5',type:'line',name:'5번'},{key:'m6',type:'line',name:'6번'},{key:'m7',type:'line',name:'7번'},{key:'m8',type:'line',name:'8번'}],
    /* 기간을 0으로 두면 그 줄은 꺼져요. 한 지표에 최대 8줄 */
    title:p => 'MA ' + [1,2,3,4,5,6,7,8].filter(i => +p['p'+i] > 0).map(i => (p['t'+i] !== 'SMA' ? p['t'+i][0] : '') + p['p'+i]).join(' '),
    calc:(c,p) => { const v = src(c,p.source), o = {}; for(let i = 1; i <= 8; i++) o['m'+i] = +p['p'+i] > 0 ? toSeries(c, maBy(p['t'+i], v, +p['p'+i])) : []; return o } },
  RIBBON:{ label:'이동평균 리본 (EMA 20·50·100·200)', overlay:true, params:{}, colors:['#f0b90b','#ff9f43','#e05bd6','#5b9cf6'],
    series:[{key:'a',type:'line',name:'EMA 20'},{key:'b',type:'line',name:'EMA 50'},{key:'c',type:'line',name:'EMA 100'},{key:'d',type:'line',name:'EMA 200'}], title:()=>'EMA 20 50 100 200',
    calc:c => { const v = src(c,'close'); return { a:toSeries(c,ema(v,20)), b:toSeries(c,ema(v,50)), c:toSeries(c,ema(v,100)), d:toSeries(c,ema(v,200)) } } },
  KC:{ label:'켈트너 채널', overlay:true, params:{period:20, mult:2}, colors:['#2ec4b6','#8aa0b8','#2ec4b6'], series:[{key:'u',type:'line',name:'위'},{key:'m',type:'line',dash:true,name:'중심'},{key:'l',type:'line',name:'아래'}],
    fill:{kind:'between', a:'u', b:'l', color:'rgba(46,196,182,0.07)'}, title:p=>`KC ${p.period} ${p.mult}`,
    calc:(c,p) => { const m = ema(src(c,'close'), +p.period), a = rma(trueRange(c), +p.period);
      return { m:toSeries(c,m), u:toSeries(c,m.map((x,i)=>x==null||a[i]==null?null:x+p.mult*a[i])), l:toSeries(c,m.map((x,i)=>x==null||a[i]==null?null:x-p.mult*a[i])) } } },
  DC:{ label:'돈치안 채널', overlay:true, params:{period:20}, colors:['#5b9cf6','#8aa0b8','#5b9cf6'], series:[{key:'u',type:'line',name:'최고'},{key:'m',type:'line',dash:true,name:'중간'},{key:'l',type:'line',name:'최저'}],
    fill:{kind:'between', a:'u', b:'l', color:'rgba(91,156,246,0.06)'}, title:p=>`DC ${p.period}`,
    calc:(c,p) => { const n = +p.period, u = c.map((b,i) => i < n-1 ? null : hiN(c,i,n)), l = c.map((b,i) => i < n-1 ? null : loN(c,i,n));
      return { u:toSeries(c,u), l:toSeries(c,l), m:toSeries(c,u.map((x,i)=>x==null?null:(x+l[i])/2)) } } },
  ENV:{ label:'엔벨로프', overlay:true, params:{period:20, pct:2}, colors:['#ff9f43','#8aa0b8','#ff9f43'], series:[{key:'u',type:'line',name:'위'},{key:'m',type:'line',dash:true,name:'중심'},{key:'l',type:'line',name:'아래'}],
    title:p=>`ENV ${p.period} ${p.pct}%`, calc:(c,p) => { const m = sma(src(c,'close'), +p.period);
      return { m:toSeries(c,m), u:toSeries(c,m.map(x=>x==null?null:x*(1+p.pct/100))), l:toSeries(c,m.map(x=>x==null?null:x*(1-p.pct/100))) } } },
  ICHI:{ label:'일목균형표', overlay:true, params:{conv:9, base:26, span:52, disp:26}, colors:['#5b9cf6',D(1),U(1),'#f0a33b','#b38cff','#4caf50','#ef5350'],
    series:[{key:'t',type:'line',name:'전환선'},{key:'k',type:'line',name:'기준선'},{key:'a',type:'line',name:'선행 스팬 A'},{key:'b',type:'line',name:'선행 스팬 B'},{key:'g',type:'line',name:'래깅 스팬'},
            {key:'ku',type:'line',name:'구름 윗선',hide:1},{key:'kl',type:'line',name:'구름 아랫선',hide:1}],
    fill:{kind:'between', a:'a', b:'b', color:U(0.12), color2:D(0.12), name:'구름 채우기 (상승 / 하락)'}, title:p=>`일목 ${p.conv} ${p.base} ${p.span} ${p.disp}`,
    calc:(c,p) => { const mid = (i,n) => (hiN(c,i,n)+loN(c,i,n))/2, n = c.length, d = +p.disp, step = n > 1 ? c[n-1].time - c[n-2].time : 60;
      const T = i => i < n ? c[i].time : c[n-1].time + (i-n+1)*step;
      const t = [], k = [], a = [], b = [], g = [];
      for(let i = 0; i < n; i++){ const tv = i >= +p.conv-1 ? mid(i,+p.conv) : null, kv = i >= +p.base-1 ? mid(i,+p.base) : null;
        if(tv != null) t.push({time:c[i].time, value:tv}); if(kv != null) k.push({time:c[i].time, value:kv});
        if(tv != null && kv != null && i+d-1 >= 0){ a.push({time:T(i+d-1), value:(tv+kv)/2}) }
        if(i >= +p.span-1) b.push({time:T(i+d-1), value:mid(i,+p.span)});
        if(i-d+1 >= 0) g.push({time:c[i-d+1].time, value:c[i].close}) }
      const bt = new Set(b.map(x=>x.time)); const a2 = a.filter(x=>bt.has(x.time)), at = new Set(a2.map(x=>x.time));
      const b2 = b.filter(x=>at.has(x.time));
      return { t, k, a:a2, b:b2, g, ku:a2.map((x, i) => ({time:x.time, value:Math.max(x.value, b2[i].value)})), kl:a2.map((x, i) => ({time:x.time, value:Math.min(x.value, b2[i].value)})) } } },
  PSAR:{ label:'파라볼릭 SAR', overlay:true, params:{start:0.02, inc:0.02, max:0.2}, colors:['#f0b90b'], series:[{key:'s',type:'dots',name:'SAR'}], title:p=>`SAR ${p.start} ${p.inc} ${p.max}`,
    calc:(c,p) => { if(c.length < 3) return {s:[]}; let up = c[1].close >= c[0].close, af = +p.start, ep = up ? c[0].high : c[0].low, sar = up ? c[0].low : c[0].high; const out = [];
      for(let i = 1; i < c.length; i++){ const b = c[i]; sar = sar + af*(ep - sar);
        if(up){ sar = Math.min(sar, c[i-1].low, c[Math.max(0,i-2)].low); if(b.low < sar){ up = false; sar = ep; ep = b.low; af = +p.start } else if(b.high > ep){ ep = b.high; af = Math.min(af + +p.inc, +p.max) } }
        else { sar = Math.max(sar, c[i-1].high, c[Math.max(0,i-2)].high); if(b.high > sar){ up = true; sar = ep; ep = b.high; af = +p.start } else if(b.low < ep){ ep = b.low; af = Math.min(af + +p.inc, +p.max) } }
        out.push({time:b.time, value:sar, color: up ? U(1) : D(1)}) } return { s:out } } },
  PIVOT:{ label:'피벗 포인트 (일간)', overlay:true, params:{}, colors:['#f0b90b',D(1),D(1),U(1),U(1)],
    series:[{key:'p',type:'step',name:'P'},{key:'r1',type:'step',name:'R1'},{key:'r2',type:'step',name:'R2'},{key:'s1',type:'step',name:'S1'},{key:'s2',type:'step',name:'S2'}], title:()=>'Pivot (일간)',
    calc:c => { const o = {p:[],r1:[],r2:[],s1:[],s2:[]}; let day = -1, H = -Infinity, Lo = Infinity, C = null, cur = null;
      c.forEach(b => { const d = Math.floor((b.time+9*3600)/86400); if(d !== day){ if(C != null){ const P = (H+Lo+C)/3; cur = {p:P, r1:2*P-Lo, s1:2*P-H, r2:P+(H-Lo), s2:P-(H-Lo)} } day = d; H = -Infinity; Lo = Infinity }
        H = Math.max(H, b.high); Lo = Math.min(Lo, b.low); C = b.close; if(cur) Object.keys(o).forEach(k => o[k].push({time:b.time, value:cur[k]})) }); return o } },
  BB:{ label:'볼린저 밴드', overlay:true, params:{period:20, mult:2}, colors:['#5b9cf6','#8aa0b8','#5b9cf6'],
    series:[{key:'u',type:'line',name:'위 밴드'},{key:'m',type:'line',dash:true,name:'중심선'},{key:'l',type:'line',name:'아래 밴드'}], fill:{kind:'between', a:'u', b:'l', color:'rgba(91,156,246,0.08)'}, title:p=>`BB ${p.period} ${p.mult}`,
    calc:(c,p) => { const v = src(c,'close'), m = sma(v,+p.period), sd = stdev(v,+p.period,m);
      return { m:toSeries(c,m), u:toSeries(c,m.map((x,i)=>x==null?null:x+p.mult*sd[i])), l:toSeries(c,m.map((x,i)=>x==null?null:x-p.mult*sd[i])) } } },
  VWAP:{ label:'VWAP (일간)', overlay:true, params:{}, colors:['#e05bd6'], series:[{key:'v',type:'line'}], title:()=>'VWAP',
    calc:c => { let day = -1, pv = 0, vv = 0; return { v: c.map(b => { const d = Math.floor(b.time/86400);
      if(d!==day){ day = d; pv = 0; vv = 0 } const tp = (b.high+b.low+b.close)/3; pv += tp*b.volume; vv += b.volume;
      return {time:b.time, value: vv ? pv/vv : tp} }) } } },
  ST:{ label:'슈퍼트렌드', overlay:true, params:{period:10, mult:3}, colors:[U(1),D(1)], series:[{key:'s',type:'line'}], title:p=>`ST ${p.period} ${p.mult}`,
    calc:(c,p) => { const atr = rma(trueRange(c), +p.period); let up=null, dn=null, trend=1; const out = [];
      c.forEach((b,i) => { if(atr[i]==null) return; const hl = (b.high+b.low)/2;
        let nu = hl - p.mult*atr[i], nd = hl + p.mult*atr[i]; const pc = i ? c[i-1].close : b.close;
        if(up!=null && pc > up) nu = Math.max(nu, up); if(dn!=null && pc < dn) nd = Math.min(nd, dn);
        if(trend===1 && b.close < (up ?? nu)) trend = -1; else if(trend===-1 && b.close > (dn ?? nd)) trend = 1;
        up = nu; dn = nd; out.push({time:b.time, value: trend===1 ? up : dn, color: trend===1 ? U(1) : D(1)}) });
      return { s: out } },
    alert:(r, p, c) => { const s = r.s, n = s.length, m = c.length; if(n < 3 || m < 3) return null; const up = k => s[n-k].value < c[m-k].close;
      return up(2) !== up(3) ? { t: s[n-2].time, up: up(2), msg: up(2) ? '슈퍼트렌드가 상승으로 바뀌었어요' : '슈퍼트렌드가 하락으로 바뀌었어요' } : null } },
  RSI:{ label:'RSI', overlay:false, params:{period:14, ma:14}, colors:['#b38cff','#f0b90b'], series:[{key:'r',type:'line',name:'RSI'},{key:'m',type:'line',name:'RSI 이동평균'}], levels:[70,50,30],
    fill:{kind:'levels', a:0, b:2, color:'rgba(126,87,194,0.10)'}, title:p=>`RSI ${p.period}${+p.ma ? ' · MA ' + p.ma : ''}`,
    calc:(c,p) => { const r = rsiCalc(src(c,'close'), +p.period); return { r: toSeries(c, r), m: +p.ma > 0 ? toSeries(c, smaN(r, +p.ma)) : [] } },
    alert:(r) => { const s = r.r, n = s.length; if(n < 3) return null; const a = s[n-3].value, b = s[n-2].value, t = s[n-2].time;
      if(a < 70 && b >= 70) return { t, up:true, msg:`RSI ${b.toFixed(1)} · 과매수 구간(70) 진입` }; if(a > 30 && b <= 30) return { t, up:false, msg:`RSI ${b.toFixed(1)} · 과매도 구간(30) 진입` };
      if(a >= 70 && b < 70) return { t, up:false, msg:`RSI ${b.toFixed(1)} · 과매수 구간에서 내려왔어요` }; if(a <= 30 && b > 30) return { t, up:true, msg:`RSI ${b.toFixed(1)} · 과매도 구간에서 올라왔어요` }; return null } },
  VWT:{ label:'거래량 가중 추세 (VWT)', overlay:true, params:{period:100, mult:1.5, preset:'직접', theme:'네온'},
    selects:{ preset:['직접','빠르게','기본','느리게'], theme:['네온','클래식','차트색','직접'] },
    colors:['#00ffbb','#00ffbb','#00ffbb','#00ffbb','#00ffbb'],
    ver:2, migrate:st => { if(st.plots[1]) st.plots[1].visible = false; if(st.plots[2]) st.plots[2].visible = false; if(st.plots[0]) st.plots[0].width = 2.5 },   /* 예전 저장값: 바깥 띠 선을 숨겨 깔끔하게 */
    series:[{key:'m',type:'line',name:'VWMA 선',w:2.5,trend:1},{key:'u',type:'line',name:'위 띠',trend:1,hide:1},{key:'l',type:'line',name:'아래 띠',trend:1,hide:1},
            {key:'um',type:'line',name:'위 중간선',dash:1,trend:1,hide:1},{key:'lm',type:'line',name:'아래 중간선',dash:1,trend:1,hide:1}],
    opts:[{k:'bull',t:'color',label:'상승 색 (색 묶음이 직접일 때)',v:'#00ffbb'},{k:'bear',t:'color',label:'하락 색 (색 묶음이 직접일 때)',v:'#ff1744'},
          {k:'glow',t:'bool',label:'네온 빛',v:true},{k:'rib',t:'bool',label:'변동성 리본 (띠 채우기)',v:true},{k:'tr',t:'num',label:'띠 투명도 (0 진하게 ~ 100 안 보임)',v:90},{k:'bars',t:'bool',label:'캔들을 추세 색으로 칠하기',v:false}],
    fill:{kind:'vwt', key:'_vwt', hideUi:true}, title:p=>{ const r = VWT_PRE[p.preset]; return `VWT ${r ? r[0] : p.period} ${r ? r[1] : p.mult}` },
    /* 거래량 가중 이동평균(VWMA)에 ATR 폭의 띠를 둘러요. 종가가 위 띠를 넘으면 상승, 아래 띠를 깨면 하락으로 바뀌고 그 사이에선 앞 추세를 이어가요 */
    calc:(c,p,st) => { const r = VWT_PRE[p.preset], n = Math.max(2, Math.round(+(r ? r[0] : p.period) || 100)), k = +(r ? r[1] : p.mult) || 1.5;
      const [bu, be] = vwtCols(p, st), atr = rma(trueRange(c), n), fade = (x, a) => LC.color.mkColor(LC.color.parseColor(x).hex, a);
      const fu = [fade(bu, .8), fade(be, .8)], fm = [fade(bu, .5), fade(be, .5)];
      let pv = 0, vv = 0, tr = 0; const o = { m:[], u:[], l:[], um:[], lm:[], _vwt:[] };
      c.forEach((b, i) => { pv += b.close*b.volume; vv += b.volume; if(i >= n){ pv -= c[i-n].close*c[i-n].volume; vv -= c[i-n].volume }
        if(i < n-1 || atr[i] == null) return; const w = vv > 0 ? pv/vv : b.close, a = k*atr[i], hi = w + a, lo = w - a;
        if(b.close > hi) tr = 1; else if(b.close < lo) tr = -1; else if(!tr) tr = b.close >= w ? 1 : -1;
        const j = tr > 0 ? 0 : 1, t = b.time;
        o.m.push({time:t, value:w, color: j ? be : bu}); o.u.push({time:t, value:hi, color:fu[j]}); o.l.push({time:t, value:lo, color:fu[j]});
        o.um.push({time:t, value:w + a/2, color:fm[j]}); o.lm.push({time:t, value:w - a/2, color:fm[j]});
        o._vwt.push({time:t, m:w, u:hi, l:lo, um:w + a/2, lm:w - a/2, t:tr}) });
      o._vwt.cols = [bu, be]; return o },
    alert:(r) => { const V = r._vwt, n = V.length; if(n < 3 || V[n-2].t === V[n-3].t) return null; const up = V[n-2].t > 0;
      return { t: V[n-2].time, up, msg: up ? 'VWT 추세가 상승(위 띠 돌파)으로 바뀌었어요' : 'VWT 추세가 하락(아래 띠 이탈)으로 바뀌었어요' } } },
  VP:{ label:'매물대 (고정 범위)', overlay:true, params:{bars:180, rows:28, va:60}, colors:['#ffd400'], width:1,
    series:[{key:'poc',type:'line',name:'POC 선'}],
    opts:[{k:'vaUp',t:'color',label:'가치 영역 상승',v:'rgba(0,200,160,0.55)'},{k:'vaDn',t:'color',label:'가치 영역 하락',v:'rgba(255,82,82,0.55)'},
          {k:'up',t:'color',label:'상승 거래량 (가치 영역 밖)',v:'rgba(0,200,160,0.2)'},{k:'dn',t:'color',label:'하락 거래량 (가치 영역 밖)',v:'rgba(255,82,82,0.2)'},
          {k:'lbl',t:'bool',label:'POC 이름표',v:true},{k:'box',t:'bool',label:'범위 상자',v:true},{k:'vaL',t:'bool',label:'가치 영역 위·아래 선',v:true},{k:'right',t:'bool',label:'막대를 범위 오른쪽에 붙이기',v:false},{k:'wid',t:'num',label:'막대 최대 길이 (범위의 %)',v:40}],
    fill:{kind:'vp', key:'_vp', hideUi:true}, title:p=>`매물대 ${p.bars} ${p.rows} ${p.va}%`,
    /* 최근 N개 봉의 거래량을 가격 줄마다 나눠 쌓아요. 봉이 걸친 가격 폭만큼 나눠 담고, 가장 많은 줄이 POC, POC에서 양옆으로 넓혀 거래량 va%를 담는 구간이 가치 영역이에요 */
    calc:(c,p) => { const N = Math.min(c.length, Math.max(10, Math.round(+p.bars) || 180)), R = Math.max(5, Math.min(200, Math.round(+p.rows) || 28)), s = c.slice(-N);
      let hi = -Infinity, lo = Infinity; s.forEach(b => { if(b.high > hi) hi = b.high; if(b.low < lo) lo = b.low });
      if(!s.length || !(hi > lo)) return { poc:[], _vp:null };
      const h = (hi - lo)/R, up = new Array(R).fill(0), dn = new Array(R).fill(0);
      s.forEach(b => { const A = b.close >= b.open ? up : dn, rg = b.high - b.low;
        if(!(rg > 0)){ A[Math.min(R-1, Math.floor((b.close - lo)/h))] += b.volume; return }
        const r0 = Math.max(0, Math.floor((b.low - lo)/h)), r1 = Math.min(R-1, Math.floor((b.high - lo)/h));
        for(let r = r0; r <= r1; r++){ const ov = Math.min(b.high, lo + (r+1)*h) - Math.max(b.low, lo + r*h); if(ov > 0) A[r] += b.volume*ov/rg } });
      const tot = up.map((u, i) => u + dn[i]), all = tot.reduce((a, b) => a + b, 0); let poc = 0; tot.forEach((v, i) => { if(v > tot[poc]) poc = i });
      let a = poc, z = poc, sum = tot[poc]; const need = all*Math.min(100, Math.max(1, +p.va || 60))/100;
      while(sum < need && (a > 0 || z < R-1)){ const da = a > 0 ? tot[a-1] : -1, dz = z < R-1 ? tot[z+1] : -1; if(dz >= da){ z++; sum += tot[z] } else { a--; sum += tot[a] } }
      const pp = lo + (poc + .5)*h, t0 = s[0].time, t1 = s[s.length-1].time;
      return { poc: t1 > t0 ? [{time:t0, value:pp}, {time:t1, value:pp}] : [{time:t1, value:pp}],
        _vp:{ t0, t1, lo, hi, h, R, up, dn, tot, poc, pp, a, z, vaLo: lo + a*h, vaHi: lo + (z+1)*h } } } },
  EW:{ label:'엘리어트 파동', overlay:true, params:{len:5, fib:1}, colors:['rgba(140,150,165,0.55)'], series:[{key:'zz',type:'line',name:'지그재그'}], width:1,
    fill:{kind:'ew', key:'_ew', color:U(1), color2:D(1)}, title:p=>`엘리어트 파동 ${p.len}`,
    /* 고점·저점(앞뒤 len봉 중 가장 높고 낮은 봉)을 이어 지그재그를 만들고, 그 안에서 규칙에 맞는 5파(1~5)와 뒤따르는 조정파(a·b·c)를 찾아요.
       규칙: 2파는 1파 시작점 아래로 안 내려가고, 3파가 1·3·5파 중 가장 짧지 않고, 4파는 1파 끝과 겹치지 않아요 (하락 파동은 반대로) */
    calc:(c,p) => { const n = Math.max(2, Math.round(+p.len)), P = [];
      for(let i = n; i < c.length - n; i++){ let hi = true, lo = true;
        for(let k = i - n; k <= i + n; k++){ if(k === i) continue; if(c[k].high > c[i].high) hi = false; if(c[k].low < c[i].low) lo = false }
        const add = (t, price) => { const L = P[P.length - 1]; if(L && L.t === t){ if(t > 0 ? price > L.p : price < L.p){ L.p = price; L.i = i } return } P.push({ t, p:price, i }) };
        if(hi) add(1, c[i].high); if(lo) add(-1, c[i].low) }
      const zz = P.map(x => ({ time:c[x.i].time, value:x.p })), waves = [];
      for(let k = 0; k + 5 < P.length; k++){ const q = P.slice(k, k + 6), s = q[0].t < 0 ? 1 : -1, v = q.map(x => x.p * s);
        if(q[1].t !== s) continue;
        const w1 = v[1] - v[0], w3 = v[3] - v[2], w5 = v[5] - v[4];
        if(!(w1 > 0 && w3 > 0 && w5 > 0 && v[2] > v[0] && v[3] > v[1] && v[4] > v[1] && v[5] > v[3] && w3 >= Math.min(w1, w5))) continue;
        const pts = q.map((x, j) => ({ time:c[x.i].time, price:x.p, label: j ? String(j) : '' }));
        const r = P.slice(k + 6, k + 9), abc = [];
        if(r.length && r[0].p * s < v[5]) r.forEach((x, j) => { if(j === 1 && x.p * s > v[5]) return; abc.push({ time:c[x.i].time, price:x.p, label:'abc'[j] }) });
        waves.push({ bull: s > 0, pts, abc }); k += 4 + abc.length }
      const last = waves[waves.length - 1], fibs = [];
      if(last && +p.fib){ const a = last.pts[0].price, b = last.pts[5].price; [0.5, 0.618, 0.764, 0.854].forEach(f => fibs.push({ f, p: b - (b - a) * f })) }
      return { zz, _ew:{ waves, fibs, from: last ? last.pts[5].time : null } } } },
  MACD:{ label:'MACD', overlay:false, params:{fast:12, slow:26, signal:9}, colors:['#5b9cf6','#f0a33b','#888'],
    series:[{key:'m',type:'line',name:'MACD'},{key:'s',type:'line',name:'시그널'},{key:'h',type:'hist',name:'히스토그램'}], levels:[0], title:p=>`MACD ${p.fast} ${p.slow} ${p.signal}`,
    calc:(c,p) => { const v = src(c,'close'), f = ema(v,+p.fast), s = ema(v,+p.slow);
      const m = f.map((x,i) => x==null || s[i]==null ? null : x - s[i]);
      const sig = ema(m, +p.signal);
      const h = m.map((x,i) => x==null || sig[i]==null ? null : x - sig[i]);
      return { m:toSeries(c,m), s:toSeries(c,sig), h: toSeries(c,h).map((d,i,a) => ({...d, color: d.value>=0 ? (i && a[i-1].value>d.value ? U(.45) : U(1)) : (i && a[i-1].value<d.value ? D(.45) : D(1))})) } } },
  STOCHRSI:{ label:'스토캐스틱 RSI', overlay:false, params:{rsi:14, stoch:14, k:3, d:3}, colors:['#5b9cf6','#f0a33b'],
    series:[{key:'k',type:'line',name:'%K'},{key:'d',type:'line',name:'%D'}], levels:[80,20], fill:{kind:'levels', a:0, b:1, color:'rgba(91,156,246,0.07)'}, title:p=>`StochRSI ${p.rsi} ${p.stoch}`,
    calc:(c,p) => { const r = rsiCalc(src(c,'close'), +p.rsi);
      const st = r.map((x,i) => { if(x==null || i < +p.stoch-1) return null; const w = r.slice(i-p.stoch+1, i+1); if(w.some(v=>v==null)) return null;
        const lo = Math.min(...w), hi = Math.max(...w); return hi===lo ? 0 : (x-lo)/(hi-lo)*100 });
      const k = smaN(st, +p.k), d = smaN(k, +p.d);
      return { k:toSeries(c,k), d:toSeries(c,d) } } },
  ADX:{ label:'ADX / DMI', overlay:false, params:{period:14}, colors:['#f0b90b',U(1),D(1)], series:[{key:'a',type:'line',name:'ADX'},{key:'p',type:'line',name:'+DI'},{key:'m',type:'line',name:'−DI'}], levels:[25], title:p=>`ADX ${p.period}`,
    calc:(c,p) => { const n = +p.period, pd = [0], md = [0];
      for(let i = 1; i < c.length; i++){ const u = c[i].high - c[i-1].high, d = c[i-1].low - c[i].low; pd.push(u > d && u > 0 ? u : 0); md.push(d > u && d > 0 ? d : 0) }
      const tr = rma(trueRange(c), n), P = rma(pd, n), M = rma(md, n);
      const pi = P.map((x,i) => x==null||!tr[i] ? null : 100*x/tr[i]), mi = M.map((x,i) => x==null||!tr[i] ? null : 100*x/tr[i]);
      const dx = pi.map((x,i) => x==null||mi[i]==null||x+mi[i]===0 ? null : 100*Math.abs(x-mi[i])/(x+mi[i]));
      return { a:toSeries(c, rma(dx, n)), p:toSeries(c, pi), m:toSeries(c, mi) } } },
  STOCH:{ label:'스토캐스틱', overlay:false, params:{k:14, smooth:3, d:3}, colors:['#5b9cf6','#f0a33b'], series:[{key:'k',type:'line',name:'%K'},{key:'d',type:'line',name:'%D'}], levels:[80,20],
    fill:{kind:'levels', a:0, b:1, color:'rgba(91,156,246,0.07)'}, title:p=>`Stoch ${p.k} ${p.smooth} ${p.d}`,
    calc:(c,p) => { const raw = c.map((b,i) => { if(i < +p.k-1) return null; const h = hiN(c,i,+p.k), l = loN(c,i,+p.k); return h===l ? 50 : (b.close-l)/(h-l)*100 });
      const k = smaN(raw, +p.smooth), d = smaN(k, +p.d); return { k:toSeries(c,k), d:toSeries(c,d) } } },
  CCI:{ label:'CCI', overlay:false, params:{period:20}, colors:['#2ec4b6'], series:[{key:'c',type:'line'}], levels:[100,0,-100], fill:{kind:'levels', a:0, b:2, color:'rgba(46,196,182,0.07)'}, title:p=>`CCI ${p.period}`,
    calc:(c,p) => { const n = +p.period, tp = src(c,'hlc3'), m = sma(tp, n);
      return { c: toSeries(c, tp.map((x,i) => { if(m[i]==null) return null; let md = 0; for(let j=i-n+1;j<=i;j++) md += Math.abs(tp[j]-m[i]); md /= n; return md ? (x-m[i])/(0.015*md) : 0 })) } } },
  WR:{ label:'윌리엄스 %R', overlay:false, params:{period:14}, colors:['#b38cff'], series:[{key:'w',type:'line'}], levels:[-20,-50,-80], fill:{kind:'levels', a:0, b:2, color:'rgba(126,87,194,0.08)'}, title:p=>`%R ${p.period}`,
    calc:(c,p) => ({ w: toSeries(c, c.map((b,i) => { if(i < +p.period-1) return null; const h = hiN(c,i,+p.period), l = loN(c,i,+p.period); return h===l ? -50 : (h-b.close)/(h-l)*-100 })) }) },
  MFI:{ label:'MFI (자금 흐름 지수)', overlay:false, params:{period:14}, colors:['#ff7aa8'], series:[{key:'m',type:'line'}], levels:[80,20], fill:{kind:'levels', a:0, b:1, color:'rgba(255,122,168,0.07)'}, title:p=>`MFI ${p.period}`,
    calc:(c,p) => { const n = +p.period, tp = src(c,'hlc3');
      return { m: toSeries(c, c.map((b,i) => { if(i < n) return null; let po = 0, ne = 0; for(let j=i-n+1;j<=i;j++){ const f = tp[j]*c[j].volume; if(tp[j] > tp[j-1]) po += f; else if(tp[j] < tp[j-1]) ne += f } return ne ? 100 - 100/(1+po/ne) : 100 })) } } },
  ROC:{ label:'ROC (변화율 %)', overlay:false, params:{period:9}, colors:['#5b9cf6'], series:[{key:'r',type:'line'}], levels:[0], title:p=>`ROC ${p.period}`,
    calc:(c,p) => ({ r: toSeries(c, c.map((b,i) => i < +p.period ? null : (b.close/c[i-p.period].close - 1)*100)) }) },
  MOM:{ label:'모멘텀', overlay:false, params:{period:10}, colors:['#f0a33b'], series:[{key:'m',type:'line'}], levels:[0], title:p=>`MOM ${p.period}`,
    calc:(c,p) => ({ m: toSeries(c, c.map((b,i) => i < +p.period ? null : b.close - c[i-p.period].close)) }) },
  AO:{ label:'오썸 오실레이터', overlay:false, params:{}, colors:[U(1)], series:[{key:'a',type:'hist'}], levels:[0], title:()=>'AO',
    calc:c => { const m = src(c,'hl2'), f = sma(m,5), s = sma(m,34); return { a: colorBars(toSeries(c, f.map((x,i)=>x==null||s[i]==null?null:x-s[i])), (d,i,a) => !i || d.value >= a[i-1].value) } } },
  TRIX:{ label:'TRIX', overlay:false, params:{period:18}, colors:['#e05bd6'], series:[{key:'t',type:'line'}], levels:[0], title:p=>`TRIX ${p.period}`,
    calc:(c,p) => { const e = ema(ema(ema(src(c,'close'),+p.period),+p.period),+p.period); return { t: toSeries(c, e.map((x,i)=>x==null||!e[i-1]?null:(x/e[i-1]-1)*10000)) } } },
  AROON:{ label:'아룬', overlay:false, params:{period:14}, colors:[U(1),D(1)], series:[{key:'u',type:'line',name:'아룬 업'},{key:'d',type:'line',name:'아룬 다운'}], title:p=>`Aroon ${p.period}`,
    calc:(c,p) => { const n = +p.period, u = [], d = []; c.forEach((b,i) => { if(i < n) return; let hi = i, lo = i; for(let j=i-n;j<=i;j++){ if(c[j].high >= c[hi].high) hi = j; if(c[j].low <= c[lo].low) lo = j }
      u.push({time:b.time, value:100*(n-(i-hi))/n}); d.push({time:b.time, value:100*(n-(i-lo))/n}) }); return { u, d } } },
  CHOP:{ label:'초피니스 (횡보 지수)', overlay:false, params:{period:14}, colors:['#8aa0b8'], series:[{key:'c',type:'line'}], levels:[61.8,38.2], fill:{kind:'levels', a:0, b:1, color:'rgba(138,160,184,0.08)'}, title:p=>`CHOP ${p.period}`,
    calc:(c,p) => { const n = +p.period, tr = trueRange(c); return { c: toSeries(c, c.map((b,i) => { if(i < n) return null; let s = 0; for(let j=i-n+1;j<=i;j++) s += tr[j]; const r = hiN(c,i,n)-loN(c,i,n); return r ? 100*Math.log10(s/r)/Math.log10(n) : null })) } } },
  BBW:{ label:'볼린저 밴드 폭', overlay:false, params:{period:20, mult:2}, colors:['#5b9cf6'], series:[{key:'w',type:'line'}], title:p=>`BBW ${p.period}`,
    calc:(c,p) => { const v = src(c,'close'), m = sma(v,+p.period), sd = stdev(v,+p.period,m); return { w: toSeries(c, m.map((x,i)=>x==null?null:2*p.mult*sd[i]/x*100)) } } },
  BBP:{ label:'볼린저 %B', overlay:false, params:{period:20, mult:2}, colors:['#5b9cf6'], series:[{key:'b',type:'line'}], levels:[1,0.5,0], fill:{kind:'levels', a:0, b:2, color:'rgba(91,156,246,0.07)'}, title:p=>`%B ${p.period}`,
    calc:(c,p) => { const v = src(c,'close'), m = sma(v,+p.period), sd = stdev(v,+p.period,m); return { b: toSeries(c, m.map((x,i)=>x==null||!sd[i]?null:(v[i]-(x-p.mult*sd[i]))/(2*p.mult*sd[i]))) } } },
  HV:{ label:'역사적 변동성 (연율 %)', overlay:false, params:{period:20}, colors:['#ff9f43'], series:[{key:'h',type:'line'}], title:p=>`HV ${p.period}`,
    calc:(c,p) => { const r = c.map((b,i) => i ? Math.log(b.close/c[i-1].close) : 0), n = +p.period, per = c.length > 1 ? (c[1].time-c[0].time) : 86400, ann = Math.sqrt(365*86400/per);
      return { h: toSeries(c, r.map((x,i) => { if(i < n) return null; let m = 0; for(let j=i-n+1;j<=i;j++) m += r[j]; m /= n; let s = 0; for(let j=i-n+1;j<=i;j++) s += (r[j]-m)**2; return Math.sqrt(s/(n-1))*ann*100 })) } } },
  CMF:{ label:'차이킨 자금 흐름', overlay:false, params:{period:20}, colors:[U(1)], series:[{key:'c',type:'line'}], levels:[0], title:p=>`CMF ${p.period}`,
    calc:(c,p) => { const n = +p.period, mf = c.map(b => b.high===b.low ? 0 : ((b.close-b.low)-(b.high-b.close))/(b.high-b.low)*b.volume);
      return { c: toSeries(c, c.map((b,i) => { if(i < n-1) return null; let a = 0, v = 0; for(let j=i-n+1;j<=i;j++){ a += mf[j]; v += c[j].volume } return v ? a/v : 0 })) } } },
  VOLMA:{ label:'거래량 + 이동평균', overlay:false, params:{period:20}, colors:['#8aa0b8','#f0b90b'], series:[{key:'v',type:'hist',name:'거래량'},{key:'m',type:'line',name:'이동평균'}], title:p=>`거래량 MA ${p.period}`,
    calc:(c,p) => ({ v: c.map(b => ({time:b.time, value:b.volume, color: b.close>=b.open ? U(.5) : D(.5)})), m: toSeries(c, sma(c.map(b=>b.volume), +p.period)) }) },
  DELTA:{ label:'봉별 체결 델타 (매수−매도)', overlay:false, params:{}, colors:[U(1)], series:[{key:'d',type:'hist'}], levels:[0], title:()=>'Delta',
    calc:c => ({ d: c.filter(b => b.tbv != null).map(b => { const d = 2*b.tbv - b.volume; return {time:b.time, value:d, color: d >= 0 ? U(.6) : D(.6)} }) }) },
  ATR:{ label:'ATR', overlay:false, params:{period:14}, colors:['#ff7aa8'], series:[{key:'a',type:'line'}], title:p=>`ATR ${p.period}`,
    calc:(c,p) => ({ a: toSeries(c, rma(trueRange(c), +p.period)) }) },
  OBV:{ label:'OBV', overlay:false, params:{}, colors:['#2ec4b6'], series:[{key:'o',type:'line'}], title:()=>'OBV',
    calc:c => { let o = 0; return { o: c.map((b,i) => { if(i){ if(b.close>c[i-1].close) o += b.volume; else if(b.close<c[i-1].close) o -= b.volume } return {time:b.time, value:o} }) } } },
  CVD:{ label:'CVD (체결 매수−매도 누적)', overlay:false, params:{reset:'없음'}, colors:['#2ec4b6'], series:[{key:'c',type:'line',name:'누적 CVD'},{key:'d',type:'hist',scale:'cvdd',name:'봉별 델타'}], levels:[0],
    title:p => `CVD${p.reset === '일간' ? ' (일간)' : ''}`,
    /* 봉마다 '시장가 매수 체결량 − 시장가 매도 체결량'(델타)을 막대로, 그 누적을 선으로 보여 줘요 */
    calc:(c,p) => { let cum = 0, day = -1; const cv = [], dv = [];
      c.forEach(b => { if(b.tbv == null) return; const d = 2*b.tbv - b.volume; const dd = Math.floor(b.time/86400);
        if(p.reset === '일간' && dd !== day){ day = dd; cum = 0 } cum += d;
        cv.push({time:b.time, value:cum}); dv.push({time:b.time, value:d, color: d >= 0 ? U(.5) : D(.5)}) });
      return { c:cv, d:dv } } },
  OI:{ label:'미결제약정 (선물)', overlay:false, async:true, futuresOnly:true, params:{}, colors:['#f0b90b'], series:[{key:'o',type:'area'}], title:()=>'Open Interest',
    fetch: async (ctx) => { const per = {'1m':'5m','3m':'5m'}[ctx.tf] || (['5m','15m','30m','1h','2h','4h','12h','1d'].includes(ctx.tf) ? ctx.tf : '1d');
      const rows = await LC.getJSON(`${LC.EP.futures.data}/openInterestHist?symbol=${ctx.sym}&period=${per}&limit=500`);
      return { o: rows.map(r => ({time: Math.floor(r.timestamp/1000), value: +r.sumOpenInterestValue})) } } },
  FUND:{ label:'펀딩비 (%)', overlay:false, async:true, futuresOnly:true, params:{}, colors:['#f0b90b'], series:[{key:'f',type:'hist'}], levels:[0.01], title:()=>'Funding %',
    fetch: async (ctx) => { const rows = await LC.getJSON(`${LC.EP.futures.rest}/fundingRate?symbol=${ctx.sym}&limit=1000`);
      return { f: rows.map(r => { const v = +r.fundingRate*100; return {time: Math.floor(r.fundingTime/1000/60)*60, value:v, color: v >= 0 ? U(.7) : D(.7)} }) } } },
  TAKER:{ label:'테이커 매수/매도 비율 (선물)', overlay:false, async:true, futuresOnly:true, params:{}, colors:['#2ec4b6'], series:[{key:'r',type:'line'}], levels:[1], title:()=>'Taker Buy/Sell',
    fetch: async (ctx) => { const per = {'1m':'5m','3m':'5m'}[ctx.tf] || (['5m','15m','30m','1h','2h','4h','12h','1d'].includes(ctx.tf) ? ctx.tf : '1d');
      const rows = await LC.getJSON(`${LC.EP.futures.data}/takerlongshortRatio?symbol=${ctx.sym}&period=${per}&limit=500`);
      return { r: rows.map(r => ({time: Math.floor(r.timestamp/1000), value: +r.buySellRatio})) } } },
  TOPLSR:{ label:'상위 트레이더 롱/숏 (포지션)', overlay:false, async:true, futuresOnly:true, params:{}, colors:['#b38cff'], series:[{key:'r',type:'line'}], levels:[1], title:()=>'Top Trader L/S',
    fetch: async (ctx) => { const per = {'1m':'5m','3m':'5m'}[ctx.tf] || (['5m','15m','30m','1h','2h','4h','12h','1d'].includes(ctx.tf) ? ctx.tf : '1d');
      const rows = await LC.getJSON(`${LC.EP.futures.data}/topLongShortPositionRatio?symbol=${ctx.sym}&period=${per}&limit=500`);
      return { r: rows.map(r => ({time: Math.floor(r.timestamp/1000), value: +r.longShortRatio})) } } },
  LSR:{ label:'롱/숏 비율 (선물)', overlay:false, async:true, futuresOnly:true, params:{}, colors:[U(1)], series:[{key:'r',type:'line'}], levels:[1], title:()=>'Long/Short 계정 비율',
    fetch: async (ctx) => { const per = {'1m':'5m','3m':'5m'}[ctx.tf] || (['5m','15m','30m','1h','2h','4h','12h','1d'].includes(ctx.tf) ? ctx.tf : '1d');
      const rows = await LC.getJSON(`${LC.EP.futures.data}/globalLongShortAccountRatio?symbol=${ctx.sym}&period=${per}&limit=500`);
      return { r: rows.map(r => ({time: Math.floor(r.timestamp/1000), value: +r.longShortRatio})) } } }
};
const PARAM_LABEL = {t1:'1번 종류',p1:'1번 기간 (0=끔)',t2:'2번 종류',p2:'2번 기간 (0=끔)',t3:'3번 종류',p3:'3번 기간 (0=끔)',t4:'4번 종류',p4:'4번 기간 (0=끔)',t5:'5번 종류',p5:'5번 기간 (0=끔)',t6:'6번 종류',p6:'6번 기간 (0=끔)',t7:'7번 종류',p7:'7번 기간 (0=끔)',t8:'8번 종류',p8:'8번 기간 (0=끔)',len:'고점·저점 판단 봉 수',fib:'피보나치 되돌림 (1=표시)',pct:'폭 %', conv:'전환선', base:'기준선', span:'선행스팬 2', disp:'후행 이동', start:'시작', inc:'증가', max:'최대', smooth:'%K 평활',ma:'이동평균 기간 (0이면 끔)', period:'기간', type:'종류', source:'기준값', mult:'배수', fast:'빠른선', slow:'느린선', signal:'시그널', rsi:'RSI 기간', stoch:'스토캐스틱 기간', k:'%K', d:'%D', reset:'누적 초기화'};
/* 분류와 한 줄 설명 (지표 찾기 창) */
const META = {
  VOL:['거래량','봉마다 거래량'], VOLMA:['거래량','거래량과 그 평균'], VWAP:['거래량','하루 동안의 거래량 가중 평균가'], OBV:['거래량','오르면 더하고 내리면 빼는 누적 거래량'], CMF:['거래량','매집·분산 강도'], MFI:['거래량','거래량을 넣은 RSI'],
  MAS:['추세','이동평균선 여러 개를 한 줄로 (최대 8개)'], MA:['추세','SMA·EMA·WMA·HMA·RMA'], RIBBON:['추세','EMA 20·50·100·200 한 번에'], ST:['추세','ATR 기반 추세 따라가기'], VWT:['추세','거래량 가중 이동평균 + ATR 띠, 네온 빛·리본·캔들 색칠'], VP:['거래량','최근 N개 봉의 가격대별 거래량, POC·가치 영역'], ICHI:['추세','전환·기준선과 구름'], EW:['추세','고점·저점으로 1~5파와 a·b·c 조정파 자동 표시'], PSAR:['추세','추세 반전 점'], ADX:['추세','추세 세기와 방향'], AROON:['추세','최근 고점·저점이 얼마나 가까운지'], PIVOT:['추세','전날 고저종으로 만든 지지·저항'],
  RSI:['모멘텀','과매수·과매도 (이동평균 포함)'], STOCH:['모멘텀','기간 내 종가 위치'], STOCHRSI:['모멘텀','RSI의 스토캐스틱'], MACD:['모멘텀','두 EMA 차이와 시그널'], CCI:['모멘텀','평균에서 얼마나 벗어났는지'], WR:['모멘텀','기간 고가 대비 종가 위치'], ROC:['모멘텀','N봉 전 대비 변화율'], MOM:['모멘텀','N봉 전 대비 가격 차'], AO:['모멘텀','5·34 중간값 이동평균 차'], TRIX:['모멘텀','3중 EMA 변화율'],
  BB:['변동성','평균 ± 표준편차 띠'], KC:['변동성','EMA ± ATR 띠'], DC:['변동성','기간 최고·최저 띠'], ENV:['변동성','이동평균 ± 고정 %'], ATR:['변동성','평균 실제 변동폭'], BBW:['변동성','볼린저 밴드 폭 %'], BBP:['변동성','밴드 안 가격 위치'], HV:['변동성','연율로 본 변동성'], CHOP:['변동성','추세장인지 횡보장인지'],
  CVD:['우호 전용','체결 기반 누적 매수−매도'], DELTA:['우호 전용','봉별 체결 매수−매도'],
  OI:['선물 데이터','미결제약정 금액'], LSR:['선물 데이터','전체 계정 롱/숏 비율'], TOPLSR:['선물 데이터','상위 트레이더 포지션 롱/숏'], TAKER:['선물 데이터','시장가 매수/매도 비율'], FUND:['선물 데이터','8시간 펀딩비 기록']
};
Object.assign(PARAM_LABEL, { conv:'전환선', base:'기준선', span:'선행 스팬 B', disp:'래깅 스팬', mult:'ATR 배수', preset:'설정 묶음 (직접이면 위 값)', theme:'색 묶음', bars:'봉 개수', rows:'가격 줄 수', va:'가치 영역 거래량 %' });
Object.entries(META).forEach(([k, [cat, desc]]) => { if(DEFS[k]){ DEFS[k].cat = cat; DEFS[k].desc = desc } });
LC.IND = { DEFS, META, PARAM_LABEL, sma, ema, smaN, rsiCalc };
})();

;
/* js/drawings.js */
/* 작도 엔진: 차트 위 캔버스에 선·도형을 그리고, 끌어서 옮기고, 종목별로 저장해요 */
(() => {
const FIB = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.272, 1.618];
const FIB_COL = ['#8a94a6','#f0616d','#f0a33b','#5b9cf6','#2ec4b6','#5b9cf6','#8a94a6','#b38cff','#e05bd6'];
/* 피보나치 확장 (추세 기반): A→B 길이를 C에서 다시 재요 */
const FIBX = [0, 0.382, 0.618, 1, 1.272, 1.618, 2, 2.618], FIBX_COL = ['#8a94a6','#f0a33b','#2ec4b6','#5b9cf6','#b38cff','#e05bd6','#f0616d','#f0b90b'];
const COLORS = ['#f0b90b','#5b9cf6','#26c6a0','#f0616d','#e05bd6','#ffffff'];
const TWO = ['trend','ray','ext','arrow','rect','ellipse','fib','fibext','pos','measure','prange','channel','xabcd','zoom'];
const ONE = ['hline','hray','vline','text','alert'];
const ALARM = ['trend','ray','ext','hline','hray','channel'];   /* 알림을 걸 수 있는 선 */
const NEED = { channel:3, fibext:3, xabcd:5 };                       /* 몇 번 눌러야 완성되는지 (나머지는 2번) */
const NAMES = { trend:'추세선', ray:'반직선', ext:'연장선', arrow:'화살표', hline:'수평선', hray:'수평 반직선', vline:'수직선', rect:'사각형', ellipse:'원',
  fib:'피보나치 되돌림', fibext:'피보나치 확장', pos:'포지션', measure:'재기', prange:'가격 범위', channel:'평행 채널', xabcd:'XABCD 패턴', text:'글자', alert:'가격 알림선' };
const DEFAULT_COLOR = {alert:'#ff9f1c', pos:'#5b9cf6', text:'#e6e8ec', prange:'#5b9cf6'};
const WIDTHS = [1, 1.5, 2, 3, 4], DASHES = [[], [1.5, 3], [5, 4], [10, 6]], DASH_N = ['실선', '점선', '파선', '긴 파선'], SIZES = [11, 13, 16, 20, 24, 32];
const FILLED = ['rect','ellipse','channel','prange','xabcd'];
/* 모양 항목: 설정창 "함께 바꾸기"에서 써요. 종류에 맞는 항목만 옮겨요 (글자 크기는 글자에만, 채우기는 도형에만) */
const STY = ['color','width','dash','fill','size','noBg','noLabel'];
const styFits = (k, x) => k === 'color' || ((k === 'width' || k === 'dash') && x.type !== 'text') || (k === 'fill' && FILLED.includes(x.type)) || ((k === 'size' || k === 'noBg') && x.type === 'text') || (k === 'noLabel' && ['hline','hray'].includes(x.type));
const getSty = x => Object.fromEntries(STY.map(k => [k, x[k]]));
const setSty = (x, src, keys) => keys.forEach(k => { if(src[k] === undefined) delete x[k]; else x[k] = src[k] });
const FLAT_T = ['hline','alert'];   /* 시간이 의미 없는 것 (옮겨도 시간은 그대로) */
/* 도구마다 마지막으로 쓴 색·굵기·모양을 기억해서 다음에 그릴 때 그대로 써요 */
const defOf = t => Object.assign({ color: DEFAULT_COLOR[t] || COLORS[0] }, (LC.store.get('drawDef', {}) || {})[t] || {});
const SV = p => `<svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
const BI = { grip: '<svg viewBox="0 0 10 16" fill="currentColor"><circle cx="3" cy="3" r="1.2"/><circle cx="7" cy="3" r="1.2"/><circle cx="3" cy="8" r="1.2"/><circle cx="7" cy="8" r="1.2"/><circle cx="3" cy="13" r="1.2"/><circle cx="7" cy="13" r="1.2"/></svg>',
  pen: SV('<path d="M3 15l1-4 8-8 3 3-8 8z"/><path d="M10.5 4.5l3 3"/>'), T: SV('<path d="M4 4h10M9 4v10"/>'),
  lock: SV('<rect x="4" y="8" width="10" height="7.5" rx="1.5"/><path d="M6 8V6a3 3 0 016 0v2"/>'), unlock: SV('<rect x="4" y="8" width="10" height="7.5" rx="1.5"/><path d="M6 8V6a3 3 0 015.6-1.5"/>'),
  gear: SV('<circle cx="9" cy="9" r="2.3"/><path d="M9 2v2M9 14v2M2 9h2M14 9h2M4 4l1.4 1.4M12.6 12.6L14 14M4 14l1.4-1.4M12.6 5.4L14 4"/>'),
  trash: SV('<path d="M3.5 5h11M7 5V3h4v2M5 5l.8 10h6.4L13 5"/>'), more: '<svg viewBox="0 0 18 18" fill="currentColor"><circle cx="4" cy="9" r="1.4"/><circle cx="9" cy="9" r="1.4"/><circle cx="14" cy="9" r="1.4"/></svg>',
  book: SV('<path d="M4 3h9.5a1 1 0 011 1v11a1 1 0 01-1 1H4z"/><path d="M7 7h5M7 10h5"/>'),
  eye: SV('<path d="M1.5 9S4.5 4 9 4s7.5 5 7.5 5-3 5-7.5 5S1.5 9 1.5 9z"/><circle cx="9" cy="9" r="2.2"/>'), eyeOff: SV('<path d="M1.5 9S4.5 4 9 4s7.5 5 7.5 5-3 5-7.5 5S1.5 9 1.5 9z"/><path d="M3 15L15 3"/>') };
const uid = () => Math.random().toString(36).slice(2, 9);

class Drawings {
  constructor(view){
    this.v = view; this.items = []; this.sel = null; this.msel = null; this.draft = null; this.drag = null; this.undoStack = [];
    const cv = this.cv = document.createElement('canvas'); cv.className = 'draw-layer';
    view.box.appendChild(cv);
    this.ctx = cv.getContext('2d');
    this.bar = document.createElement('div'); this.bar.className = 'sel-bar'; view.box.appendChild(this.bar);
    const cap = {capture:true};
    ['pointerdown','mousedown','touchstart'].forEach(ev => view.box.addEventListener(ev, e => this.onDown(e), { capture:true, passive:false }));
    /* 손가락: 끌어서 그리기·옮기기 */
    /* 마우스: pointerdown을 막으면 브라우저가 mousemove·mouseup을 안 보내요. 그래서 끌기·지우개는 pointer로도 받아요 */
    const W = this._win = [], on = (t, f) => { window.addEventListener(t, f); W.push([t, f]) };
    on('pointermove', e => { if(e.pointerType === 'mouse'){ if(this.drag || this._erase) this.onMove(e); return }
      if(this.draft){ const {x, y} = this.pos(e), pt = this.ptAt(x, y); if(pt) this.draft.pts[this.draft.pts.length-1] = pt; if(this._tDraft && Math.hypot(e.clientX - this._tDraft.x, e.clientY - this._tDraft.y) > 12) this._tDraft.moved = true }
      else this.onMove(e) });
    on('pointerup', e => { if(e.pointerType === 'mouse'){ this.onUp(e); return }
      if(this.draft && this._tDraft && this._tDraft.moved){ const d = this.draft; if(d.pts.length >= (NEED[d.type] || 2)) this.finishDraft(); else d.pts.push({...d.pts[d.pts.length-1]}) }
      this._tDraft = null; this.onUp() });
    view.box.addEventListener('mousemove', e => this.onHover(e));
    on('mousemove', e => this.onMove(e));
    on('mouseup', e => this.onUp(e));
    view.box.addEventListener('dblclick', e => this.onDbl(e), cap);
    const loop = () => { if(this.dead) return; try{ this.render() }catch(e){ console.error(e) } requestAnimationFrame(loop) };
    requestAnimationFrame(loop);
  }
  destroy(){ this.dead = true; (this._win || []).forEach(([t, f]) => window.removeEventListener(t, f)); this._win = []; this.cv.remove(); this.bar.remove() }
  get app(){ return LC.app }
  key(){ return 'dr_' + this.v.sym }
  load(){ this.items = LC.store.get(this.key(), []); this.sel = null; this.msel = null; this.draft = null; this.undoStack = []; this.updateBar() }
  save(){ LC.store.set(this.key(), this.items); this.app && this.app.views.forEach(o => { if(o !== this.v && o.sym === this.v.sym) o.drawings.load() }) }
  snapshot(){ this.undoStack.push(JSON.stringify(this.items)); if(this.undoStack.length > 50) this.undoStack.shift() }
  undo(){ const s = this.undoStack.pop(); if(s){ this.items = JSON.parse(s); this.sel = null; this.msel = null; this.save(); this.updateBar() } }
  clear(){ if(!this.items.length) return; this.snapshot(); this.items = []; this.sel = null; this.msel = null; this.save(); this.updateBar() }
  remove(it){ this.snapshot(); this.items = this.items.filter(x => x !== it); if(this.msel){ this.msel = this.msel.filter(x => x !== it); if(this.msel.length < 2) this.msel = null } if(this.sel === it) this.sel = this.msel ? this.msel[this.msel.length - 1] : null; this.save(); this.updateBar() }
  /* 여러 개 고르기: Ctrl(⌘)·Shift+클릭으로 더하고 빼요. msel이 있으면 그게 고른 전부, 없으면 sel 하나 */
  sels(){ const L = this.msel && this.msel.length > 1 ? this.msel : this.sel ? [this.sel] : []; return L.filter(i => this.items.includes(i)) }
  setSel(list){ list = (list || []).filter(i => this.items.includes(i) && !i.hidden); this.msel = list.length > 1 ? list : null; this.sel = list.length ? list[list.length - 1] : null; this.updateBar() }
  removeMany(list){ if(!list.length) return; this.snapshot(); this.items = this.items.filter(x => !list.includes(x)); this.sel = null; this.msel = null; this.save(); this.updateBar() }
  selectAll(){ const L = this.items.filter(i => !i.hidden); if(!L.length) return false; this.setSel(L); return true }
  /* 복사본: 시간은 dt초 옮기고 가격은 k배. 알림·일지 연결은 새로 하고, 잠금·숨김은 풀어요 */
  copies(list, dt, k){ return list.map(o => { const c = JSON.parse(JSON.stringify(o)); c.id = c.type === 'alert' ? null : uid(); c.fired = false; c.alarmFired = false; delete c.dir; delete c.jid; delete c.hidden; delete c.locked;
    c.pts = c.pts.map(p => ({ t: FLAT_T.includes(c.type) ? p.t : p.t + dt, p: p.p * k })); return c }) }
  insert(list){ if(!list.length) return; this.snapshot(); this.items.push(...list); this.save(); this.setSel(list) }
  /* Ctrl+C·X: 고른 작도를 기기에 기억해요 (다른 칸·다른 종목·새로고침 뒤에도 붙일 수 있어요) */
  copy(cut){ const L = this.sels(); if(!L.length) return false; const c = this.bars(), last = c[c.length - 1];
    LC.store.set('drawClip', { sym: this.v.sym, ref: last ? last.close : null, n: 0, items: JSON.parse(JSON.stringify(L)) });
    if(cut) this.removeMany(L);
    LC.toast(`${L.length}개 ${cut ? '잘라 뒀어요' : '복사했어요'} · Ctrl+V로 붙여요`, 'ok'); return true }
  /* Ctrl+V: 같은 종목이면 5봉씩 옆에, 다른 종목이면 지금 가격 비율로 옮겨 붙여요. 붙일 자리가 화면 밖이면 지금 보는 곳 가운데로 */
  paste(){ const C = LC.store.get('drawClip', null), c = this.bars(); if(!C || !Array.isArray(C.items) || !C.items.length || !c.length) return 0;
    const same = C.sym === this.v.sym, last = c[c.length - 1], sec = this.tfSec(), k = !same && C.ref > 0 && last.close > 0 ? last.close / C.ref : 1;
    C.n = (C.n || 0) + 1; LC.store.set('drawClip', C);
    const list = this.copies(C.items.filter(x => x && Array.isArray(x.pts) && x.pts.length), same ? 5 * C.n * sec : 0, k);
    const A = this.area(), t0 = this.xToT(0), t1 = this.xToT(A.w), pTop = this.yToP(0), pBot = this.yToP(A.h);
    const ts = list.filter(x => !FLAT_T.includes(x.type)).flatMap(x => x.pts.map(p => p.t)), ps = list.filter(x => x.type !== 'vline').flatMap(x => x.pts.map(p => p.p));
    if(ts.length && t0 != null && t1 != null){ const lo = Math.min(...ts), hi = Math.max(...ts);
      if(hi < t0 || lo > t1){ const dt = Math.round(((t0 + t1) / 2 - (lo + hi) / 2) / sec) * sec; list.forEach(x => { if(!FLAT_T.includes(x.type)) x.pts.forEach(p => p.t += dt) }) } }
    if(ps.length && pTop != null && pBot != null){ const lo = Math.min(...ps), hi = Math.max(...ps);
      if(hi < pBot || lo > pTop){ const dp = (pTop + pBot) / 2 - (lo + hi) / 2; list.forEach(x => { if(x.type !== 'vline') x.pts.forEach(p => p.p += dp) }) } }
    this.insert(list); return list.length }
  /* 다른 종목에 저장된 같은 종류 작도에도 모양 항목을 넣어요 (그 종목을 연 다른 칸은 다시 불러요) */
  otherKeys(){ const mine = 'lc_' + this.key(), ks = []; for(let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if(k && k.startsWith('lc_dr_') && k !== mine) ks.push(k) } return ks }
  otherCount(type){ let n = 0; this.otherKeys().forEach(k => { try{ const a = JSON.parse(localStorage.getItem(k)); if(Array.isArray(a)) n += a.filter(x => x && x.type === type).length }catch(e){} }); return n }
  spreadOthers(src, keys){ let n = 0;
    this.otherKeys().forEach(k => { const a = LC.store.get(k.slice(3), null); if(!Array.isArray(a)) return; let ch = 0;
      a.forEach(x => { if(x && x.type === src.type && Array.isArray(x.pts)){ setSty(x, src, keys.filter(q => styFits(q, x))); ch++ } });
      if(ch){ LC.store.set(k.slice(3), a); n += ch; (this.app ? this.app.views : []).forEach(o => { if(o !== this.v && o.drawings && 'lc_' + o.drawings.key() === k) o.drawings.load() }) } });
    return n }

  /* 좌표 변환: 시간(초) ↔ x, 가격 ↔ y */
  bars(){ return this.v.shown }
  tfSec(){ return LC.TFMS[this.v.tf] / 1000 }
  tToL(t){ const c = this.bars(); if(!c.length) return null; const n = c.length, sec = this.tfSec();
    if(t >= c[n-1].time) return n-1 + (t - c[n-1].time)/sec;
    if(t <= c[0].time) return (t - c[0].time)/sec;
    let lo = 0, hi = n-1; while(hi - lo > 1){ const m = (lo+hi) >> 1; if(c[m].time <= t) lo = m; else hi = m }
    return lo + (t - c[lo].time)/(c[hi].time - c[lo].time) }
  /* 지표 칸이 다른 시간 점을 더할 수 있어서, 봉 시각 → 화면 좌표를 직접 이어 계산해요 */
  spacing(){ const ts = this.v.chart.timeScale(); const a = ts.logicalToCoordinate(0), b = ts.logicalToCoordinate(1); return (a != null && b != null && b !== a) ? b - a : 6 }
  tToX(t){ const c = this.bars(); if(!c.length) return null; const ts = this.v.chart.timeScale(), n = c.length, sec = this.tfSec();
    if(t >= c[n-1].time){ const xl = ts.timeToCoordinate(c[n-1].time); return xl == null ? null : xl + (t - c[n-1].time)/sec * this.spacing() }
    if(t <= c[0].time){ const x0 = ts.timeToCoordinate(c[0].time); return x0 == null ? null : x0 + (t - c[0].time)/sec * this.spacing() }
    let lo = 0, hi = n-1; while(hi - lo > 1){ const m = (lo+hi) >> 1; if(c[m].time <= t) lo = m; else hi = m }
    const x0 = ts.timeToCoordinate(c[lo].time); if(x0 == null || t === c[lo].time) return x0;
    const x1 = ts.timeToCoordinate(c[hi].time); return x1 == null ? x0 : x0 + (x1 - x0) * (t - c[lo].time)/(c[hi].time - c[lo].time) }
  xToT(x){ const c = this.bars(); if(!c.length) return null; const ts = this.v.chart.timeScale(), n = c.length, sec = this.tfSec(), sp = this.spacing();
    const xl = ts.timeToCoordinate(c[n-1].time), x0 = ts.timeToCoordinate(c[0].time);
    if(xl != null && x > xl + sp/2) return c[n-1].time + Math.round((x - xl)/sp) * sec;
    if(x0 != null && x < x0 - sp/2) return c[0].time + Math.round((x - x0)/sp) * sec;
    const t = ts.coordinateToTime(x); if(t == null) return null;
    let lo = 0, hi = n-1; while(hi - lo > 1){ const m = (lo+hi) >> 1; if(c[m].time <= t) lo = m; else hi = m }
    return Math.abs(c[hi].time - t) < Math.abs(t - c[lo].time) ? c[hi].time : c[lo].time }
  pToY(p){ return this.v.series.priceToCoordinate(p) }
  yToP(y){ return this.v.series.coordinateToPrice(y) }
  area(){ const ch = this.v.chart; return { w: ch.timeScale().width(), h: ch.panes()[0].getHeight() } }
  snap(t, p, y){
    if(!this.app || !this.app.magnet) return p;
    const c = this.bars(); const l = Math.round(this.tToL(t)); const b = c[l]; if(!b) return p;
    let best = p, bd = 1e9; [b.open, b.high, b.low, b.close].forEach(v => { const d = Math.abs(this.pToY(v) - y); if(d < bd){ bd = d; best = v } });
    return bd < 40 ? best : p;
  }
  pos(e){ const r = this.v.box.getBoundingClientRect(); const pt = e.touches ? e.touches[0] : e; return { x: pt.clientX - r.left, y: pt.clientY - r.top } }
  ptAt(x, y){ const t = this.xToT(x); let p = this.yToP(y); if(t == null || p == null) return null; p = this.snap(t, p, y); return { t, p } }

  /* 마우스 */
  onDown(e){
    if(this.bar.contains(e.target)) return;
    if(e.type === 'touchstart'){ if(this._tStop){ this._tStop = false; e.stopPropagation(); if(e.cancelable) e.preventDefault() } return }
    if(e.type === 'pointerdown') this._handled = false;
    if(e.button > 0) return;
    const touch = e.type === 'pointerdown' && e.pointerType !== 'mouse'; this._tStop = false;
    if(e.type === 'mousedown' && this._handled){ this._handled = false; e.stopPropagation(); e.preventDefault(); return }
    const {x, y} = this.pos(e); const A = this.area();
    if(x > A.w || (y > A.h && !this.draft)) return;
    this.app && this.app.setActive(this.v);
    const tool = this.app ? this.app.tool : 'cross';
    const stop = () => { e.stopPropagation(); e.preventDefault(); if(e.type === 'pointerdown') this._handled = true; if(touch) this._tStop = true };
    /* 지우개: 누른 작도를 지우고, 누른 채 끌면 지나가는 작도도 지워요 */
    if(tool === 'eraser'){ const h = this.hitTest(x, y); if(h) this.remove(h.item); this._erase = true; stop(); return }
    if(tool !== 'cross'){
      const pt = this.ptAt(x, y); if(!pt){ stop(); return }
      if(this.draft){ const d = this.draft; d.pts[d.pts.length-1] = pt; if(d.pts.length >= (NEED[d.type] || 2)) this.finishDraft(); else { d.pts.push({...pt}); if(touch) this._tDraft = { x:e.clientX, y:e.clientY, moved:false } } stop(); return }
      if(ONE.includes(tool)){
        if(tool === 'text'){ this.askText(txt => { if(!txt) return; this.add({type:'text', pts:[pt], text:txt}) }); stop(); return }
        this.add({type:tool, pts:[pt]}); stop(); return;
      }
      this.draft = { id:uid(), type:tool, pts:[pt, {...pt}], ...defOf(tool) }; if(touch) this._tDraft = { x:e.clientX, y:e.clientY, moved:false };
      stop(); return;
    }
    if(this.app && this.app.drawLocked) return;
    const hit = this.hitTest(x, y), add = !touch && (e.ctrlKey || e.metaKey || e.shiftKey), cur = this.sels();
    if(hit && add){ const it = hit.item; this.setSel(cur.includes(it) ? cur.filter(q => q !== it) : [...cur, it]); stop(); return }
    if(hit){ const it = hit.item;
      if(hit.handle == null && cur.length > 1 && cur.includes(it)){
        /* 고른 묶음 안의 것을 끌면 묶음째 옮겨요. 움직이지 않고 떼면 그것 하나만 골라요 */
        this.sel = it; this.updateBar(); const mv = cur.filter(q => !q.locked); if(mv.length) this.snapshot();
        this.drag = { group: mv, item: it, handle: null, start: this.ptAt(x, y), origs: mv.map(q => JSON.parse(JSON.stringify(q.pts))), moved:false, cx: e.clientX, cy: e.clientY };
      } else {
        this.setSel([it]);
        if(!it.locked){ this.snapshot(); this.drag = { item: it, handle: hit.handle, start: this.ptAt(x, y), orig: JSON.parse(JSON.stringify(it.pts)), moved:false } } }
      stop();
    } else if(!add && cur.length) this.setSel([])
  }
  onHover(e){
    const {x, y} = this.pos(e);
    if(this.draft){ const pt = this.ptAt(x, y); if(pt) this.draft.pts[this.draft.pts.length-1] = pt; return }
    if(this.drag) return;
    const tool = this.app ? this.app.tool : 'cross';
    const er = tool === 'eraser', hit = (tool === 'cross' && !(this.app && this.app.drawLocked)) || er ? this.hitTest(x, y) : null;
    this.v.box.classList.toggle('hover-draw', !!hit && !er); this.v.box.classList.toggle('erase-hit', !!hit && er); this.hoverErase = er && hit ? hit.item : null;
    this.v.box.classList.toggle('tool-on', tool !== 'cross');
  }
  onMove(e){
    if(this._erase){ if(!e.buttons && e.pointerType !== 'touch'){ this._erase = false; return } const {x, y} = this.pos(e), h = this.hitTest(x, y); if(h) this.remove(h.item); return }
    if(!this.drag) return;
    const {x, y} = this.pos(e); const pt = this.ptAt(x, y); if(!pt || !this.drag.start) return;
    if(this.drag.group){ const g = this.drag; if(!g.group.length || (!g.moved && Math.hypot(e.clientX - g.cx, e.clientY - g.cy) < 4)) return; g.moved = true;
      const dt = pt.t - g.start.t, dp = pt.p - g.start.p;
      g.group.forEach((q, k) => { q.pts = g.origs[k].map(o => ({ t: FLAT_T.includes(q.type) ? o.t : o.t + dt, p: q.type === 'vline' ? o.p : o.p + dp })); if(q.type === 'alert'){ q.fired = false; q.id = null; delete q.dir } }); return }
    const d = this.drag, it = d.item; d.moved = true;
    if(d.handle == null){
      const dt = pt.t - d.start.t, dp = pt.p - d.start.p;
      it.pts = d.orig.map(o => ({ t: ['hline','alert'].includes(it.type) ? o.t : o.t + dt, p: it.type === 'vline' ? o.p : o.p + dp }));
      if(it.type === 'alert'){ it.fired = false; it.id = null; delete it.dir }
    } else if(it.type === 'pos' && d.handle > 0){
      it.pts[d.handle] = { t: it.pts[d.handle].t, p: pt.p };
      if(d.handle === 1) it.pts[1].t = pt.t;
    } else {
      it.pts[d.handle] = pt;
      if(it.type === 'pos' && d.handle === 0){ const dp = pt.p - d.orig[0].p; it.pts[1].p = d.orig[1].p + dp; it.pts[2].p = d.orig[2].p + dp }
    }
  }
  onUp(){ this._erase = false; const d = this.drag; if(!d) return; this.drag = null; if(d.moved) this.save(); else { if(!d.group || d.group.length) this.undoStack.pop(); if(d.group) this.setSel([d.item]) } }
  onDbl(e){ const {x, y} = this.pos(e); const hit = this.hitTest(x, y);
    if(!hit) return; e.stopPropagation(); e.preventDefault();
    if(hit.item.type === 'text') this.askText(t => { if(t){ this.snapshot(); hit.item.text = t; this.save() } }, hit.item.text);
    else { if(!this.sels().includes(hit.item)) this.setSel([hit.item]); this.settings(hit.item) } }
  finishDraft(){
    const d = this.draft; this.draft = null;
    if(d.type === 'zoom'){ this.zoomTo(d); this.app && this.app.setTool('cross'); return }
    if(d.type === 'measure'){ this.measure = d; setTimeout(() => { if(this.measure === d) this.measure = null }, 8000); this.app && this.app.setTool('cross'); return }
    if(d.type === 'pos'){ const e = d.pts[0].p, s = d.pts[1].p; d.pts[2] = { t: d.pts[1].t, p: e + 2*(e - s) } }
    this.add(d);
  }
  add(it){
    this.snapshot(); it.id = it.id || uid(); Object.assign(it, { ...defOf(it.type), ...it });
    this.items.push(it); this.sel = it; this.msel = null; this.save(); this.updateBar();
    if(this.app && !this.app.keepTool) this.app.setTool('cross');
  }
  askText(cb, cur = ''){
    LC.modal('글자 넣기', `<input class="inp" id="txtIn" maxlength="120" value="${LC.esc(cur)}" placeholder="차트에 적을 글자"><div class="row-end"><button class="btn pri" id="txtOk">넣기</button></div>`, (mb, close) => {
      const i = mb.querySelector('#txtIn'); i.focus();
      const ok = () => { const v = i.value.trim(); close(); cb(v) };
      mb.querySelector('#txtOk').onclick = ok; i.onkeydown = e => { if(e.key === 'Enter') ok() };
    });
  }

  /* 선택된 개체 도구 막대: 끌어서 옮길 수 있고, 색·굵기·선 모양·설정·잠금·지우기·더보기 */
  remember(it){ const all = LC.store.get('drawDef', {}) || {}; all[it.type] = { color:it.color, width:it.width, dash:it.dash, ...(it.type === 'text' ? { size:it.size } : {}) }; LC.store.set('drawDef', all) }
  change(it, f, ok){ const L = this.msel && this.msel.includes(it) ? this.sels() : [it]; if(!this._chg || this._chg !== it){ this.snapshot(); this._chg = it; clearTimeout(this._chgT) } this._chgT = setTimeout(() => this._chg = null, 1200); L.forEach(x => { if(!ok || ok(x)) f(x) }); this.save(); this.remember(it) }
  placeBar(){ const b = this.bar, pos = LC.store.get('selBarPos', null), W = this.v.box.clientWidth, H = this.v.box.clientHeight;
    if(pos){ b.style.right = 'auto'; b.style.left = Math.max(4, Math.min(W - b.offsetWidth - 4, pos.x)) + 'px'; b.style.top = Math.max(4, Math.min(H - b.offsetHeight - 4, pos.y)) + 'px' }
    else { b.style.left = 'auto'; b.style.right = '74px'; b.style.top = '8px' } }
  updateBar(){
    const it = this.sel, L = this.sels(), many = L.length > 1, allLock = L.length && L.every(x => x.locked);
    if(!it || !this.items.includes(it)){ this.bar.style.display = 'none'; document.querySelectorAll('.cpop.for-draw').forEach(p => p.close ? p.close() : p.remove()); return }
    const txt = it.type === 'text', W = it.width || 1.5, Dd = +it.dash || 0, bs = ['solid','dotted','dashed','dashed'][Dd];
    this.bar.style.display = 'flex';
    this.bar.innerHTML = `<span class="sb-grip" title="끌어서 옮기기 (두 번 누르면 제자리)">${BI.grip}</span><span class="sb-name">${many ? `${L.length}개 고름` : NAMES[it.type] || ''}</span><span class="sb-sep"></span>
      <button data-a="color" title="${many ? '색 (고른 것 모두)' : '색'}">${txt ? BI.T : BI.pen}<i class="sb-cu" style="background:${LC.esc(it.color)}"></i></button>
      ${txt ? `<button data-a="size" class="sb-w" title="글자 크기"><span class="sb-px num">${it.size || 13}px</span></button>`
        : `<button data-a="width" class="sb-w" title="선 굵기"><i class="sb-ln" style="border-top-width:${Math.max(1, Math.round(W))}px"></i><span class="sb-px num">${W}px</span></button>
      <button data-a="dash" class="sb-w" title="선 모양: ${DASH_N[Dd]}"><i class="sb-ln wide" style="border-top-style:${bs}"></i></button>`}
      ${!many && it.type === 'pos' && LC.journal ? `<span class="sb-sep"></span><button data-a="jr" class="sb-jr ${it.jid ? 'on' : ''}" title="매매 일지에 기록 (진입·손절·목표가 채워져요)">${BI.book}<span class="sb-px">${it.jid ? '일지 ✓' : '일지'}</span></button>` : ''}
      <span class="sb-sep"></span>
      <button data-a="set" title="${many ? '설정 (고른 것 모두에 적용)' : '설정'}">${BI.gear}</button>
      <button data-a="lock" class="${allLock ? 'on' : ''}" title="${allLock ? '잠금 풀기' : '잠그기 (움직이지 않게)'}">${allLock ? BI.lock : BI.unlock}</button>
      <button data-a="del" title="${many ? '고른 것 모두 지우기 (Delete)' : '지우기 (Delete)'}">${BI.trash}</button>
      <button data-a="more" title="더 보기">${BI.more}</button>`;
    this.placeBar();
    this.bar.onmousedown = e => e.stopPropagation();
    this.bar.onpointerdown = e => { e.stopPropagation(); const g = e.target.closest('.sb-grip'); if(!g) return; e.preventDefault();
      const br = this.v.box.getBoundingClientRect(), r0 = this.bar.getBoundingClientRect(), dx = e.clientX - r0.left, dy = e.clientY - r0.top;
      const mv = ev => { LC.store.set('selBarPos', { x: ev.clientX - br.left - dx, y: ev.clientY - br.top - dy }); this.placeBar() };
      const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up) };
      addEventListener('pointermove', mv); addEventListener('pointerup', up) };
    this.bar.ondblclick = e => { if(e.target.closest('.sb-grip')){ LC.store.set('selBarPos', null); this.placeBar() } };
    this.bar.onclick = e => { const b = e.target.closest('button'); if(!b) return; const r = b.getBoundingClientRect(), a = b.dataset.a;
      if(a === 'color'){ const open = document.querySelector('.cpop.for-draw'); if(open){ open.close(); return }
        const pop = LC.color.pick(b, it.color, v => { this.change(it, x => x.color = v); b.querySelector('.sb-cu').style.background = v }); pop.classList.add('for-draw') }
      else if(a === 'width') LC.ctxMenu(r.left, r.bottom + 4, WIDTHS.map(w => [`${w === W ? '✓ ' : '　'}${w}px`, () => { this.change(it, x => x.width = w, x => x.type !== 'text'); this.updateBar() }]));
      else if(a === 'dash') LC.ctxMenu(r.left, r.bottom + 4, DASH_N.map((n, k) => [`${k === Dd ? '✓ ' : '　'}${n}`, () => { this.change(it, x => x.dash = k, x => x.type !== 'text'); this.updateBar() }]));
      else if(a === 'size') LC.ctxMenu(r.left, r.bottom + 4, SIZES.map(z => [`${z === (it.size || 13) ? '✓ ' : '　'}${z}px`, () => { this.change(it, x => x.size = z, x => x.type === 'text'); this.updateBar() }]));
      else if(a === 'set') this.settings(it);
      else if(a === 'jr') LC.journal.fromPos(it, this.v);
      else if(a === 'lock'){ const S = this.sels(), on = !S.every(x => x.locked); S.forEach(x => x.locked = on); this.save(); this.updateBar() }
      else if(a === 'del') this.removeMany(this.sels());
      else if(a === 'more' && many){ const S = this.sels(); LC.ctxMenu(r.right - 190, r.bottom + 4, [['복사 (Ctrl+C)', () => this.copy()], ['복제', () => this.insert(this.copies(S, 5 * this.tfSec(), 1))], ['맨 앞으로', () => this.order(S, 1)], ['맨 뒤로', () => this.order(S, -1)],
        ['숨기기', () => { S.forEach(x => x.hidden = true); this.save(); this.setSel([]) }], '-', ['작도 목록…', () => this.listModal()], ['이 종목 작도 모두 지우기', () => this.clear()]]) }
      else if(a === 'more') LC.ctxMenu(r.right - 190, r.bottom + 4, [...(ALARM.includes(it.type) ? [[it.alarm && !it.alarmFired ? '🔔 알림 끄기' : '🔔 가격이 닿으면 알림', () => { const on = !(it.alarm && !it.alarmFired); this.change(it, x => { x.alarm = on; x.alarmFired = false });
          LC.toast(on ? '켰어요. 가격이 이 선을 넘으면 한 번 소리와 함께 알려요 (추세선은 오른쪽으로 이어서 봐요)' : '알림을 껐어요', 'ok') }], '-'] : []), ['복사 (Ctrl+C)', () => this.copy()], ['복제', () => this.clone(it)], ['맨 앞으로', () => this.order(it, 1)], ['맨 뒤로', () => this.order(it, -1)],
        ['숨기기', () => { it.hidden = true; this.save(); this.setSel([]) }], '-', ['작도 목록…', () => this.listModal()], ['이 종목 작도 모두 지우기', () => this.clear()]]);
    };
  }
  clone(it){ this.insert(this.copies([it], 5 * this.tfSec(), 1)) }
  order(it, d){ const L = Array.isArray(it) ? it : [it]; this.snapshot(); const rest = this.items.filter(x => !L.includes(x)); this.items = d > 0 ? rest.concat(L) : L.concat(rest); this.save() }
  /* 확대 도구: 끌어서 고른 시간만큼 크게. 축소 버튼은 바로 전 화면으로 돌아가요 */
  zoomTo(d){ const ts = this.v.chart.timeScale(), a = this.tToL(d.pts[0].t), b = this.tToL(d.pts[1].t); if(a == null || b == null || Math.abs(b - a) < 3) return;
    (this.v.zoomStack = this.v.zoomStack || []).push(ts.getVisibleLogicalRange()); ts.setVisibleLogicalRange({ from:Math.min(a, b), to:Math.max(a, b) }) }
  zoomOut(){ const ts = this.v.chart.timeScale(), z = this.v.zoomStack && this.v.zoomStack.pop();
    if(z) return ts.setVisibleLogicalRange(z); const r = ts.getVisibleLogicalRange(); if(r){ const w = r.to - r.from; ts.setVisibleLogicalRange({ from:r.from - w/2, to:r.to + w/2 }) } }

  /* 작도 설정 창: 모양 / 좌표 (바꾸면 바로 보여요, 취소하면 되돌려요) */
  settings(it){
    const C = LC.color, snap = JSON.stringify(it), prec = this.v.prec, txt = it.type === 'text', W = it.width || 1.5, Dd = +it.dash || 0;
    /* 함께 바꾸기: 이것만 · 고른 것 · 이 종목 같은 종류 · 모든 종목 같은 종류. 이 창에서 바꾼 모양 항목만 옮겨 가요 */
    const L = this.sels(), many = L.length > 1 && L.includes(it), nm = NAMES[it.type] || '작도', same = this.items.filter(x => x.type === it.type), nAll = same.length + this.otherCount(it.type);
    const SC = LC.store.get('dsScope', {}) || {}; let scope = many ? 'sel' : SC[it.type] === 'sym' && same.length > 1 ? 'sym' : 'one';
    const scOpts = [['one', '이것만'], ...(many ? [['sel', `고른 ${L.length}개`]] : []), ...(same.length > 1 ? [['sym', `이 종목 ${nm} ${same.length}개`]] : []), ...(nAll > same.length ? [['all', `모든 종목 ${nm} ${nAll}개`]] : [])];
    const hook = {};
    const PN = it.type === 'pos' ? ['진입','손절','목표'] : it.type === 'xabcd' ? ['X','A','B','C','D'] : it.type === 'channel' ? ['점 1','점 2','폭'] : it.type === 'fibext' ? ['A (시작)','B (끝)','C (되돌림)'] : it.pts.length > 1 ? ['시작','끝'] : ['가격'];
    const tstr = t => new Date(t * 1000).toLocaleString('ko-KR', { timeZone:'Asia/Seoul', hour12:false, month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit' });
    const html = `<div class="sub-tabs st-tabs"><button data-t="0" class="on">모양</button>${it.type === 'vline' ? '' : '<button data-t="1">좌표</button>'}</div>
      <div class="st-pane ds" data-t="0">
        ${scOpts.length > 1 ? `<h6>함께 바꾸기</h6><div class="seg" id="dsScope" role="radiogroup">${scOpts.map(([k, t]) => `<button type="button" role="radio" data-s="${k}" class="${k === scope ? 'on' : ''}" aria-checked="${k === scope}">${LC.esc(t)}</button>`).join('')}</div><p class="ds-note" id="dsNote" hidden></p>` : ''}
        <h6>${txt ? '글자' : '선'}</h6>
        <div class="srow"><label>색</label><span class="sctl">${C.colorField('dc', it.color)}</span></div>
        ${txt ? `<div class="srow"><label>글자</label><span class="sctl"><input class="inp" id="dsTxt" maxlength="120" value="${LC.esc(it.text || '')}"></span></div>
          <div class="srow"><label>글자 크기</label><span class="sctl"><select id="dsSize">${SIZES.map(z => `<option ${z === (it.size || 13) ? 'selected' : ''}>${z}</option>`).join('')}</select></span></div>
          <div class="srow"><label><input type="checkbox" id="dsBg" ${it.noBg ? '' : 'checked'}> 글자 뒤 배경</label></div>`
        : `<div class="srow"><label>굵기 · 모양</label><span class="sctl"><select id="dsW" title="굵기">${WIDTHS.map(w => `<option value="${w}" ${w === W ? 'selected' : ''}>${w}px</option>`).join('')}</select>
            <select id="dsD" title="선 모양">${DASH_N.map((n, k) => `<option value="${k}" ${k === Dd ? 'selected' : ''}>${n}</option>`).join('')}</select></span></div>`}
        ${FILLED.includes(it.type) ? `<h6>채우기</h6><div class="srow"><label>진하기</label><span class="sctl"><input type="range" id="dsF" min="0" max="60" value="${Math.round((it.fill != null ? it.fill : .12) * 100)}"><b class="num" id="dsFv">${Math.round((it.fill != null ? it.fill : .12) * 100)}%</b></span></div>` : ''}
        ${!txt && it.type !== 'alert' ? `<h6>메모</h6><div class="srow"><label>선 옆 글</label><span class="sctl"><input class="inp" id="dsMemo" maxlength="60" value="${LC.esc(it.note || '')}" placeholder="비우면 안 보여요"></span></div>` : ''}
        ${['hline','hray'].includes(it.type) ? `<h6>이름표</h6><div class="srow"><label><input type="checkbox" id="dsLab" ${it.noLabel ? '' : 'checked'}> 오른쪽에 가격 표시</label></div>` : ''}
        ${it.type === 'pos' ? (() => { const rc = Object.assign({ acct:'', pct:1 }, LC.store.get('riskCfg', {})); return `<h6>위험 계산</h6>
          <div class="srow"><label>내 계좌 (USDT)</label><span class="sctl"><input class="inp num" type="number" step="any" min="0" id="dsAc" value="${rc.acct || ''}" placeholder="예: 5000"></span></div>
          <div class="srow"><label>한 번에 잃어도 되는 %</label><span class="sctl"><input class="inp num" type="number" step="any" min="0" id="dsRk" value="${rc.pct || 1}"></span></div>
          <p class="muted" style="margin:6px 0 0">넣어 두면 진입 이름표에 손절 폭에 맞춘 권장 규모가 보여요.</p>` })() : ''}
      </div>
      <div class="st-pane ds" data-t="1" hidden>${it.pts.map((p, i) => `<div class="srow"><label>${PN[i] || '점 ' + (i+1)}${it.type === 'hline' || it.type === 'alert' ? '' : `<small class="dim"> ${tstr(p.t)}</small>`}</label>
        <span class="sctl"><input class="inp num" type="number" step="any" data-pi="${i}" value="${+p.p.toFixed(prec)}"></span></div>`).join('')}</div>
      <div class="row-end"><button class="btn ghost" id="dsDef">이 모양을 기본으로</button><span class="sp"></span><button class="btn" id="dsCancel">취소</button><button class="btn pri" id="dsOk">확인</button></div>`;
    let ok = false; this.snapshot();
    LC.modal((NAMES[it.type] || '작도') + ' 설정', html, (mb, close) => { mb.parentNode.classList.add('sdlg');
      mb.querySelector('.st-tabs').onclick = e => { const b = e.target.closest('button'); if(!b) return;
        mb.querySelectorAll('.st-tabs button').forEach(x => x.classList.toggle('on', x === b)); mb.querySelectorAll('.st-pane').forEach(p => p.hidden = p.dataset.t !== b.dataset.t) };
      const q = s => mb.querySelector(s);
      const o0 = JSON.parse(snap); let tg = [], tgo = [];
      /* 비어 있는 값은 기본값으로 보고 견줘요 (창을 열기만 해도 1.5px·12%가 채워져서 바뀐 걸로 치면 안 돼요) */
      const DEFV = { width:1.5, dash:0, fill:.12, size:13, noBg:false, noLabel:false }, nv = (k, x) => x == null ? DEFV[k] : x;
      const changed = () => STY.filter(k => JSON.stringify(nv(k, it[k])) !== JSON.stringify(nv(k, o0[k])));
      const pick = s => s === 'sel' ? L.filter(x => x !== it && this.items.includes(x)) : s === 'sym' || s === 'all' ? this.items.filter(x => x !== it && x.type === it.type) : [];
      const restore = () => tg.forEach((x, i) => setSty(x, tgo[i], STY));
      const spread = () => { restore(); tg = pick(scope); tgo = tg.map(getSty); const ch = changed(); tg.forEach(x => setSty(x, it, ch.filter(k => styFits(k, x)))) };
      const note = () => { const el = q('#dsNote'); if(!el) return;
        el.textContent = scope === 'one' ? '' : scope === 'all' ? `확인을 누르면 다른 종목에 그려 둔 ${nm}에도 바꾼 항목이 들어가요 (모두 ${nAll}개). 다른 종목 것은 Ctrl+Z로 되돌릴 수 없어요.`
          : `${scope === 'sel' ? `고른 ${L.length}개` : `이 종목 ${nm} ${same.length}개`}가 같이 바뀌어요. 바꾼 항목만 옮겨 가고, 안 건드린 색·굵기는 각자 그대로예요.`; el.hidden = !el.textContent };
      const sc = q('#dsScope'); if(sc) sc.onclick = e => { const b = e.target.closest('[data-s]'); if(!b) return; scope = b.dataset.s;
        sc.querySelectorAll('[data-s]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b) }); spread(); this.save(); note() };
      note();
      hook.restore = restore;
      hook.done = () => { if(scope !== 'sel'){ const S2 = LC.store.get('dsScope', {}) || {}; S2[it.type] = scope === 'one' ? 'one' : 'sym'; LC.store.set('dsScope', S2) }
        const ch = changed(); if(scope === 'all' && ch.length){ const n = this.spreadOthers(it, ch); LC.toast(`이 종목 ${tg.length + 1}개${n ? `, 다른 종목 ${n}개` : ''}의 ${nm} 모양을 바꿨어요`, 'ok') } };
      const read = () => { it.color = C.readColor(q('[data-ck="dc"]'));
        if(txt){ it.text = q('#dsTxt').value; it.size = +q('#dsSize').value; it.noBg = !q('#dsBg').checked }
        else { it.width = +q('#dsW').value; it.dash = +q('#dsD').value }
        if(q('#dsF')){ it.fill = q('#dsF').value / 100; q('#dsFv').textContent = q('#dsF').value + '%' }
        if(q('#dsLab')) it.noLabel = !q('#dsLab').checked;
        if(q('#dsMemo')){ const m = q('#dsMemo').value.trim(); if(m) it.note = m; else delete it.note }
        if(q('#dsAc')) LC.store.set('riskCfg', { acct: parseFloat(q('#dsAc').value) || null, pct: parseFloat(q('#dsRk').value) || 1 });
        mb.querySelectorAll('[data-pi]').forEach(el => { const v = parseFloat(el.value); if(isFinite(v) && v > 0){ const i = +el.dataset.pi; it.pts[i].p = v;
          if(it.type === 'alert' && Math.abs(v - JSON.parse(snap).pts[i].p) > 1e-12){ it.fired = false; it.id = null; delete it.dir } } });
        spread(); this.save(); this.updateBar() };
      mb.addEventListener('input', read); mb.addEventListener('change', read);
      q('#dsDef').onclick = () => { read(); this.remember(it); q('#dsDef').textContent = '기본으로 저장했어요' };
      q('#dsCancel').onclick = close; q('#dsOk').onclick = () => { ok = true; close() };
    }, 'mid', () => { document.querySelectorAll('.cpop').forEach(x => x.remove());
      if(!ok){ hook.restore && hook.restore(); const o = JSON.parse(snap); Object.keys(it).forEach(k => delete it[k]); Object.assign(it, o); this.undoStack.pop(); this.save(); this.updateBar() }
      else hook.done && hook.done() });
  }
  /* 작도 목록: 이 종목에 그린 것들을 한눈에 (숨기기·잠그기·지우기) */
  listModal(){
    const prec = this.v.prec;
    const body = () => this.items.length ? this.items.map((it, i) => `<div class="dl-row ${it.hidden ? 'off' : ''}" data-i="${i}"><i class="dl-c" style="background:${LC.esc(it.color)}"></i>
        <span class="dl-n">${NAMES[it.type] || it.type}${it.type === 'text' ? ` <small class="dim">${LC.esc((it.text || '').slice(0, 20))}</small>` : it.note ? ` <small class="dim">${LC.esc(String(it.note).slice(0, 20))}</small>` : ''}</span><span class="dl-p num dim">${LC.fmtN(it.pts[0].p, prec)}</span>
        <button data-a="eye" title="${it.hidden ? '보이기' : '숨기기'}">${it.hidden ? BI.eyeOff : BI.eye}</button><button data-a="lock" class="${it.locked ? 'on' : ''}" title="잠그기">${it.locked ? BI.lock : BI.unlock}</button><button data-a="del" title="지우기">${BI.trash}</button></div>`).reverse().join('')
      : '<div class="empty">이 종목에 그린 게 없어요</div>';
    LC.modal(`작도 목록 · ${this.v.sym}`, `<div class="dl">${body()}</div><div class="row-end"><button class="btn" id="dlShow">모두 보이기</button><button class="btn" id="dlUndo">되돌리기</button></div>`, mb => {
      const L = mb.querySelector('.dl'), re = () => { L.innerHTML = body() };
      L.onclick = e => { const r = e.target.closest('.dl-row'); if(!r) return; const it = this.items[+r.dataset.i], a = (e.target.closest('button') || {}).dataset?.a; if(!it) return;
        if(a === 'eye'){ it.hidden = !it.hidden; this.save(); if(it.hidden) this.setSel(this.sels().filter(x => x !== it)) }
        else if(a === 'lock'){ it.locked = !it.locked; this.save() }
        else if(a === 'del') this.remove(it);
        else if(!it.hidden){ this.setSel([it]); this.app && this.app.setTool('cross') }
        this.updateBar(); re() };
      mb.querySelector('#dlShow').onclick = () => { this.items.forEach(i => i.hidden = false); this.save(); re() };
      mb.querySelector('#dlUndo').onclick = () => { this.undo(); re() };
    });
  }

  /* 맞춤 검사 */
  hitTest(x, y){
    if((this.app && this.app.drawHidden) || (!this.v.loadedSym && !this.v.replay)) return null;
    const A = this.area();
    const segD = (px, py, x1, y1, x2, y2) => { const dx = x2-x1, dy = y2-y1; const L = dx*dx+dy*dy; let t = L ? ((px-x1)*dx+(py-y1)*dy)/L : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(px-x1-t*dx, py-y1-t*dy) };
    const S = this.sels(), list = [...S.slice().reverse(), ...this.items.filter(i => !S.includes(i)).reverse()];
    for(const it of list){
      if(it.hidden) continue;
      const P = it.pts.map(p => ({x: this.tToX(p.t), y: this.pToY(p.p)}));
      if(P.some(p => p.x == null || p.y == null)) continue;
      const TOL = Math.max(6, (it.width || 1.5) / 2 + 4);
      if(S.includes(it)) for(let i=0;i<P.length;i++) if(Math.hypot(P[i].x-x, P[i].y-y) < 8) return {item:it, handle:i};
      const [a, b] = P; let hit = false;
      switch(it.type){
        case 'trend': case 'measure': case 'arrow': hit = segD(x,y,a.x,a.y,b.x,b.y) < TOL; break;
        case 'ellipse': { const cx = (a.x+b.x)/2, cy = (a.y+b.y)/2, rx = Math.abs(b.x-a.x)/2 || 1, ry = Math.abs(b.y-a.y)/2 || 1; hit = ((x-cx)/(rx+TOL))**2 + ((y-cy)/(ry+TOL))**2 <= 1; break }
        case 'prange': { const l = Math.min(a.x,b.x), r = Math.max(a.x,b.x, l+30); hit = x>=l-TOL && x<=r+TOL && y>=Math.min(a.y,b.y)-TOL && y<=Math.max(a.y,b.y)+TOL; break }
        case 'channel': { const c = P[2] || b, k = (b.y-a.y)/((b.x-a.x)||1e-9), dy = c.y - (a.y + k*(c.x-a.x));
          hit = segD(x,y,a.x,a.y,b.x,b.y) < TOL || segD(x,y,a.x,a.y+dy,b.x,b.y+dy) < TOL || segD(x,y,a.x,a.y+dy/2,b.x,b.y+dy/2) < TOL; break }
        case 'xabcd': for(let i = 1; i < P.length; i++) if(segD(x,y,P[i-1].x,P[i-1].y,P[i].x,P[i].y) < TOL) hit = true; break;
        case 'ray': { const k = (b.y-a.y)/((b.x-a.x)||1e-9); const ex = b.x >= a.x ? A.w : 0; hit = segD(x,y,a.x,a.y,ex,a.y+k*(ex-a.x)) < TOL; break }
        case 'ext': { const k = (b.y-a.y)/((b.x-a.x)||1e-9); hit = segD(x,y,0,a.y-k*a.x,A.w,a.y+k*(A.w-a.x)) < TOL; break }
        case 'hline': case 'alert': hit = Math.abs(y-a.y) < TOL; break;
        case 'hray': hit = Math.abs(y-a.y) < TOL && x >= a.x - TOL; break;
        case 'vline': hit = Math.abs(x-a.x) < TOL; break;
        case 'rect': { const l = Math.min(a.x,b.x), r = Math.max(a.x,b.x), t = Math.min(a.y,b.y), bo = Math.max(a.y,b.y); hit = x>=l-TOL && x<=r+TOL && y>=t-TOL && y<=bo+TOL; break }
        case 'fibext': { const c = P[2]; if(segD(x,y,a.x,a.y,b.x,b.y) < TOL || (c && segD(x,y,b.x,b.y,c.x,c.y) < TOL)) { hit = true; break } if(!c) break; const d = it.pts[1].p - it.pts[0].p;
          hit = x >= c.x-TOL && FIBX.some(f => Math.abs(y - this.pToY(it.pts[2].p + d*f)) < TOL); break }
        case 'fib': { const l = Math.min(a.x,b.x); hit = x >= l-TOL && FIB.some(f => Math.abs(y - this.pToY(it.pts[1].p + (it.pts[0].p-it.pts[1].p)*f)) < TOL); break }
        case 'pos': { const c = P[2]; const l = Math.min(a.x,b.x), r = Math.max(a.x,b.x); const ys = [a.y,b.y,c.y]; hit = x>=l && x<=r && y>=Math.min(...ys)-TOL && y<=Math.max(...ys)+TOL; break }
        case 'text': { const fs = it.size || 13; this.ctx.font = fs + 'px  "Noto Sans KR", sans-serif'; const w = this.ctx.measureText(it.text||'').width; hit = x>=a.x-4 && x<=a.x+w+8 && y>=a.y-fs-5 && y<=a.y+6; break }
      }
      if(hit) return {item:it, handle:null};
    }
    return null;
  }

  /* 그리기 */
  render(){
    const cv = this.cv, ctx = this.ctx, dpr = window.devicePixelRatio || 1;
    const W = this.v.box.clientWidth, H = this.v.box.clientHeight;
    if(cv.width !== Math.round(W*dpr) || cv.height !== Math.round(H*dpr)){ cv.width = Math.round(W*dpr); cv.height = Math.round(H*dpr); cv.style.width = W+'px'; cv.style.height = H+'px' }
    ctx.setTransform(dpr,0,0,dpr,0,0); ctx.clearRect(0,0,W,H);
    if(!this.bars().length) return;
    /* 분봉·종목을 바꿔 새 봉을 받는 동안은 그리지 않아요. 예전 봉에 새 분봉 간격을 섞어 계산하면 오른쪽(미래)으로 뻗은 박스가 잠깐 찌그러져 보여요 */
    if(!this.v.loadedSym && !this.v.replay) return;
    const A = this.area();
    ctx.save(); ctx.beginPath(); ctx.rect(0,0,A.w,A.h); ctx.clip();
    if(this.v.bubbles) this.v.bubbles.draw(ctx, this, A);
    (LC.overlays || []).forEach(o => { try{ o.draw(ctx, this, A) }catch(e){} });
    const hidden = this.app && this.app.drawHidden;
    const noAl = LC.chartStyle && LC.chartStyle.user.alertLines === false;   /* 차트 설정 → 알림 → 알림 선 보이기 */
    const list = hidden ? [] : this.items.filter(i => !i.hidden && !(noAl && i.type === 'alert'));
    if(this.draft) list.push(this.draft);
    if(this.measure) list.push(this.measure);
    this._nr = [];   /* 이번 화면에 놓인 메모 자리 (서로 겹치면 위아래로 비켜요) */
    for(const it of list) this.drawItem(ctx, it, A);
    ctx.restore();
    (hidden ? [] : this.sels()).forEach(s => { const col = LC.color.parseColor(s.color).hex, r = s === this.sel ? 5 : 4;
      s.pts.forEach(q => { const px = this.tToX(q.t), py = this.pToY(q.p); if(px == null || py == null) return; ctx.setLineDash([]); ctx.beginPath(); ctx.arc(px, py, r, 0, 7); ctx.fillStyle = '#0b0c0f'; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = col; ctx.stroke() }) });
    (LC.overlaysTop || []).forEach(o => { try{ o.draw(ctx, this, A) }catch(e){} });
  }
  label(ctx, txt, x, y, bg, fg = '#0b0c0f', align = 'left'){
    ctx.font = '11px  "Noto Sans KR", sans-serif'; const w = ctx.measureText(txt).width + 8;
    const lx = align === 'right' ? x - w : align === 'center' ? x - w/2 : x;
    ctx.fillStyle = bg; ctx.fillRect(lx, y-9, w, 18); ctx.fillStyle = fg; ctx.textBaseline = 'middle'; ctx.fillText(txt, lx+4, y);
  }
  drawItem(ctx, it, A){
    const P = it.pts.map(p => ({x:this.tToX(p.t), y:this.pToY(p.p)}));
    if(P.some(p => p.x == null || p.y == null)) return;
    const [a, b] = P; const col = it.color || '#f0b90b'; const prec = this.v.prec;
    const lw = it.width || 1.5, dash = (DASHES[+it.dash || 0] || []).map(v => v * Math.max(1, lw * .8)), fa = it.fill != null ? it.fill : 0.12;
    ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = lw; ctx.setLineDash(dash);
    const line = (x1,y1,x2,y2) => { ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.stroke() };
    const lab = (txt, x, y, al) => { if(!it.noLabel) this.label(ctx, txt, x, y, col, '#0b0c0f', al) };
    if(it.alarm && !it.alarmFired){ ctx.save(); ctx.font = '12px sans-serif'; ctx.textBaseline = 'bottom'; ctx.fillText('🔔', a.x + 4, a.y - 4); ctx.restore() }   /* 알림 걸린 선 표시 */
    switch(it.type){
      case 'trend': line(a.x,a.y,b.x,b.y); break;
      case 'arrow': { line(a.x,a.y,b.x,b.y); const ang = Math.atan2(b.y-a.y, b.x-a.x), hl = 9 + lw*2; ctx.setLineDash([]); ctx.beginPath();
        ctx.moveTo(b.x - hl*Math.cos(ang-0.45), b.y - hl*Math.sin(ang-0.45)); ctx.lineTo(b.x, b.y); ctx.lineTo(b.x - hl*Math.cos(ang+0.45), b.y - hl*Math.sin(ang+0.45)); ctx.stroke(); break }
      case 'ellipse': { const cx = (a.x+b.x)/2, cy = (a.y+b.y)/2; ctx.beginPath(); ctx.ellipse(cx, cy, Math.abs(b.x-a.x)/2, Math.abs(b.y-a.y)/2, 0, 0, 7);
        ctx.globalAlpha = fa; ctx.fill(); ctx.globalAlpha = 1; ctx.stroke(); break }
      case 'prange': { const l = Math.min(a.x,b.x), w = Math.max(Math.abs(b.x-a.x), 30), cx = l + w/2, up = b.y < a.y, d = it.pts[1].p - it.pts[0].p;
        ctx.globalAlpha = fa; ctx.fillRect(l, Math.min(a.y,b.y), w, Math.abs(b.y-a.y)); ctx.globalAlpha = 1;
        line(l,a.y,l+w,a.y); line(l,b.y,l+w,b.y); ctx.setLineDash([]); line(cx,a.y,cx,b.y);
        ctx.beginPath(); ctx.moveTo(cx-5, b.y + (up?6:-6)); ctx.lineTo(cx, b.y); ctx.lineTo(cx+5, b.y + (up?6:-6)); ctx.stroke();
        this.label(ctx, `${d >= 0 ? '+' : ''}${LC.fmtN(d, prec)} (${LC.fmtPct(d/it.pts[0].p*100)})`, cx, b.y + (up?-13:13), col, '#0b0c0f', 'center'); break }
      case 'channel': { const c = P[2]; line(a.x,a.y,b.x,b.y); if(!c) break; const k = (b.y-a.y)/((b.x-a.x)||1e-9), dy = c.y - (a.y + k*(c.x-a.x));
        line(a.x,a.y+dy,b.x,b.y+dy); ctx.globalAlpha = fa; ctx.beginPath(); ctx.moveTo(a.x,a.y); ctx.lineTo(b.x,b.y); ctx.lineTo(b.x,b.y+dy); ctx.lineTo(a.x,a.y+dy); ctx.closePath(); ctx.fill();
        ctx.globalAlpha = .55; ctx.setLineDash([4,4]); ctx.lineWidth = 1; line(a.x,a.y+dy/2,b.x,b.y+dy/2); ctx.globalAlpha = 1; break }
      case 'xabcd': { const L = 'XABCD', pp = it.pts;
        ctx.globalAlpha = fa; [[0,1,2],[2,3,4]].forEach(tr => { if(P[tr[2]]){ ctx.beginPath(); tr.forEach((i, j) => j ? ctx.lineTo(P[i].x,P[i].y) : ctx.moveTo(P[i].x,P[i].y)); ctx.closePath(); ctx.fill() } }); ctx.globalAlpha = 1;
        ctx.beginPath(); P.forEach((p, i) => i ? ctx.lineTo(p.x,p.y) : ctx.moveTo(p.x,p.y)); ctx.stroke();
        const ratio = (i, j, m, n, txt) => { if(!P[j] || !P[n]) return; const r = Math.abs(pp[j].p - pp[i].p) / (Math.abs(pp[n].p - pp[m].p) || 1e-9);
          ctx.save(); ctx.globalAlpha = .6; ctx.setLineDash([3,3]); ctx.lineWidth = 1; line(P[j-2].x, P[j-2].y, P[j].x, P[j].y); ctx.restore();
          const a0 = P[j-2]; this.label(ctx, r.toFixed(3), (a0.x+P[j].x)/2, (a0.y+P[j].y)/2, 'rgba(19,25,34,.9)', '#e6e8ec', 'center') };
        ratio(1, 2, 0, 1); ratio(2, 3, 1, 2); ratio(3, 4, 2, 3);
        P.forEach((p, i) => { const nb = P[i+1] || P[i-1], top = !nb || p.y <= nb.y; this.label(ctx, L[i], p.x, p.y + (top ? -14 : 14), col, '#0b0c0f', 'center') }); break }
      case 'ray': { const k = (b.y-a.y)/((b.x-a.x)||1e-9); const ex = b.x >= a.x ? A.w : 0; line(a.x,a.y,ex,a.y+k*(ex-a.x)); break }
      case 'ext': { const k = (b.y-a.y)/((b.x-a.x)||1e-9); line(0,a.y-k*a.x,A.w,a.y+k*(A.w-a.x)); break }
      case 'hline': line(0,a.y,A.w,a.y); lab(LC.fmtN(it.pts[0].p, prec), A.w-2, a.y, 'right'); break;
      case 'hray': line(a.x,a.y,A.w,a.y); lab(LC.fmtN(it.pts[0].p, prec), A.w-2, a.y, 'right'); break;
      case 'vline': line(a.x,0,a.x,A.h); break;
      case 'alert': { const fired = it.fired; ctx.setLineDash([6,4]); ctx.strokeStyle = fired ? '#5d6069' : col; line(0,a.y,A.w,a.y); ctx.setLineDash([]);
        this.label(ctx, (fired ? '✓ ' : '🔔 ') + LC.fmtN(it.pts[0].p, prec), A.w-2, a.y, fired ? '#5d6069' : col, '#0b0c0f', 'right'); break }
      case 'rect': { ctx.globalAlpha = fa; ctx.fillRect(Math.min(a.x,b.x), Math.min(a.y,b.y), Math.abs(b.x-a.x), Math.abs(b.y-a.y)); ctx.globalAlpha = 1;
        ctx.strokeRect(Math.min(a.x,b.x), Math.min(a.y,b.y), Math.abs(b.x-a.x), Math.abs(b.y-a.y)); break }
      case 'fibext': { const c = P[2]; ctx.setLineDash([4,3]); ctx.strokeStyle = '#8a94a6'; ctx.lineWidth = 1; line(a.x,a.y,b.x,b.y); if(c) line(b.x,b.y,c.x,c.y); ctx.setLineDash(dash); ctx.lineWidth = lw;
        [['A',a],['B',b],['C',c]].forEach(([n, q], i) => { if(!q) return; const up = i === 1 ? b.y <= a.y : i === 0 ? a.y >= b.y : c.y >= b.y; this.label(ctx, n, q.x, q.y + (up ? 14 : -14), col, '#0b0c0f', 'center') });
        if(!c) break; const d = it.pts[1].p - it.pts[0].p, l = c.x, c0 = it.pts[2].p;
        FIBX.forEach((f, i) => { const pr = c0 + d*f, y = this.pToY(pr); if(y == null) return;
          ctx.strokeStyle = FIBX_COL[i]; line(l, y, A.w, y); ctx.font = '11px "Noto Sans KR", sans-serif'; ctx.fillStyle = FIBX_COL[i]; ctx.textBaseline = 'bottom';
          ctx.fillText(`${f} (${LC.fmtN(pr, prec)})`, l + 4, y - 2) }); break }
      case 'fib': { const l = Math.min(a.x,b.x); const p0 = it.pts[0].p, p1 = it.pts[1].p;
        ctx.setLineDash([4,3]); ctx.strokeStyle = '#5d6069'; ctx.lineWidth = 1; line(a.x,a.y,b.x,b.y); ctx.setLineDash(dash); ctx.lineWidth = lw;
        FIB.forEach((f,i) => { const pr = p1 + (p0-p1)*f; const y = this.pToY(pr); if(y == null) return;
          ctx.strokeStyle = FIB_COL[i]; line(l,y,A.w,y); ctx.font = '11px  "Noto Sans KR", sans-serif'; ctx.fillStyle = FIB_COL[i]; ctx.textBaseline = 'bottom';
          ctx.fillText(`${f} (${LC.fmtN(pr, prec)})`, l+4, y-2) }); break }
      case 'pos': { const e = it.pts[0].p, s = it.pts[1].p, t = it.pts[2] ? it.pts[2].p : e + 2*(e - s); const long = t > e;
        const c = {x:b.x, y:this.pToY(t)}; if(c.y == null) break; const l = Math.min(a.x,b.x), r = Math.max(a.x,b.x), w = Math.max(r-l, 30);
        ctx.globalAlpha = 0.18; ctx.fillStyle = '#5b9cf6'; ctx.fillRect(l, Math.min(a.y,c.y), w, Math.abs(c.y-a.y));
        ctx.fillStyle = '#f0616d'; ctx.fillRect(l, Math.min(a.y,b.y), w, Math.abs(b.y-a.y)); ctx.globalAlpha = 1;
        ctx.strokeStyle = '#e6e8ec'; ctx.lineWidth = 1; line(l,a.y,l+w,a.y);
        /* 손절·목표·진입가에 왼쪽으로 가장 최근에 닿았던 봉까지 점선 (그 가격이 예전에 어디서 막혔는지 보이게) */
        { const cs = this.bars(), t0 = Math.min(it.pts[0].t, it.pts[1].t); let k = cs.length - 1; while(k >= 0 && cs[k].time >= t0) k--;
          [[s, '#f0616d'], [t, '#5b9cf6'], [e, '#9aa4b2']].forEach(([pr, col]) => { const y = this.pToY(pr); if(y == null) return;
            /* 바로 앞 봉들이 이미 그 가격을 지나고 있으면(지금 움직임 안) 그 묶음은 건너뛰고, 그 전에 닿았던 봉을 찾아요 */
            const hit = q => q.low <= pr && q.high >= pr; let j0 = k; while(j0 >= 0 && k - j0 < 600 && hit(cs[j0])) j0--;
            for(let j = j0, n = k - j0; j >= 0 && n < 900; j--, n++){ const bj = cs[j]; if(hit(bj)){ const x = this.tToX(bj.time); if(x == null || x >= l - 2) return;
              ctx.save(); ctx.strokeStyle = col; ctx.globalAlpha = .75; ctx.lineWidth = 1; ctx.setLineDash([3, 3]); line(x, y, l, y); ctx.setLineDash([]);
              ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, 2.6, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = .9;
              ctx.font = '10px "Noto Sans KR", sans-serif'; ctx.textBaseline = 'bottom'; const lab = `${n + 1}봉 전`; if(l - x > 46){ ctx.textAlign = 'left'; ctx.fillText(lab, x + 5, y - 2) } else { ctx.textAlign = 'right'; ctx.fillText(lab, x - 5, y + 5) } ctx.restore(); return } } }) }
        const rr = Math.abs(t-e)/Math.abs(e-s || 1e-9);
        const rc = LC.store.get('riskCfg', {}), R1 = rc.acct && rc.pct ? rc.acct * rc.pct / 100 : null, usd = x => '$' + (x >= 1e4 ? LC.fmtBig(x) : x >= 100 ? x.toFixed(0) : x.toFixed(1));
        this.label(ctx, `${long?'롱':'숏'} 목표 ${LC.fmtN(t,prec)} (${LC.fmtPct((t-e)/e*100)}) · +${rr.toFixed(1)}R${R1 ? ' = +' + usd(R1 * rr) : ''}`, l+w/2, c.y + (long?-11:11), '#5b9cf6', '#0b0c0f', 'center');
        this.label(ctx, `손절 ${LC.fmtN(s,prec)} (${LC.fmtPct((s-e)/e*100)}) · -1R${R1 ? ' = -' + usd(R1) : ''}`, l+w/2, b.y + (long?11:-11), '#f0616d', '#fff', 'center');
        const sz = LC.riskSize ? LC.riskSize(e, s) : null;
        this.label(ctx, `진입 ${LC.fmtN(e,prec)} · 손익비 ${rr.toFixed(2)}${sz ? ` · 권장 $${sz >= 1e4 ? LC.fmtBig(sz) : sz.toFixed(0)}` : ''}`, l+w/2, a.y, '#e6e8ec', '#0b0c0f', 'center');
        if(this.v.last){ const lp = this.v.last.close; const pnl = (long ? lp-e : e-lp)/e*100;
          this.label(ctx, `지금 ${LC.fmtPct(pnl)}`, l+w+4, a.y, pnl>=0?'#5b9cf6':'#f0616d', '#0b0c0f') }
        break }
      case 'measure': { const up = b.y < a.y; ctx.globalAlpha = 0.15; ctx.fillStyle = up ? '#5b9cf6' : '#f0616d';
        ctx.fillRect(Math.min(a.x,b.x), Math.min(a.y,b.y), Math.abs(b.x-a.x), Math.abs(b.y-a.y)); ctx.globalAlpha = 1;
        const p0 = it.pts[0].p, p1 = it.pts[1].p; const bars = Math.round(this.tToL(it.pts[1].t) - this.tToL(it.pts[0].t));
        const secs = Math.abs(it.pts[1].t - it.pts[0].t);
        const dur = secs >= 86400 ? (secs/86400).toFixed(1)+'일' : secs >= 3600 ? (secs/3600).toFixed(1)+'시간' : Math.round(secs/60)+'분';
        this.label(ctx, `${LC.fmtN(p1-p0, prec)} (${LC.fmtPct((p1-p0)/p0*100)}) · ${bars}봉 · ${dur}`, (a.x+b.x)/2, b.y + (up?-14:14), up ? '#5b9cf6' : '#f0616d', '#fff', 'center'); break }
      case 'text': { const fs = it.size || 13; ctx.font = fs + 'px  "Noto Sans KR", sans-serif'; ctx.textBaseline = 'alphabetic'; const w = ctx.measureText(it.text||'').width;
        ctx.globalAlpha = it.noBg ? 0 : 0.85; ctx.fillStyle = '#131922'; ctx.fillRect(a.x-4, a.y-fs-4, w+8, fs+9); ctx.globalAlpha = 1; ctx.fillStyle = col; ctx.fillText(it.text||'', a.x, a.y); break }
    }
    if(it.note && it.type !== 'text') this.noteLab(ctx, it, P, A, col);
  }
  /* 선 옆 메모 (오토 드로잉이 붙이는 '저항 · 3번 돌아섬' 같은 글, 설정 창에서 고칠 수 있어요).
     가로선은 오른쪽 가격표 왼쪽 위, 상자는 안쪽 왼쪽 위, 나머지는 두 번째 점 위에 놓아요 */
  noteLab(ctx, it, P, A, col){ const [a, b] = P, F = '11px "Noto Sans KR", sans-serif', txt = String(it.note).slice(0, 60);
    ctx.save(); ctx.setLineDash([]); ctx.font = F; const tw = ctx.measureText(txt).width + 10; let x, y;
    if(it.type === 'hline' || it.type === 'hray'){ const pw = it.noLabel ? 0 : ctx.measureText(LC.fmtN(it.pts[0].p, this.v.prec)).width + 14; x = A.w - 2 - pw - tw; y = a.y - 10; if(it.type === 'hray') x = Math.max(a.x + 4, x) }
    else if(it.type === 'rect' && b){ x = Math.min(a.x, b.x) + 3; y = Math.min(a.y, b.y) + 11 }
    else if(b){ x = b.x + 6; y = b.y - 12 } else { x = a.x + 6; y = a.y - 12 }
    x = Math.max(2, Math.min(A.w - tw - 2, x)); y = Math.max(9, Math.min(A.h - 9, y));
    const R = this._nr || (this._nr = []), hit = yy => R.some(r => x < r.x + r.w && x + tw > r.x && Math.abs(yy - r.y) < 17);
    if(hit(y)) for(const dy of [-18, 18, -36, 36, -54, 54]){ const yy = Math.max(9, Math.min(A.h - 9, y + dy)); if(!hit(yy)){ y = yy; break } }
    R.push({ x, y, w: tw });
    ctx.globalAlpha = .85; ctx.fillStyle = document.documentElement.dataset.theme === 'light' ? '#ffffff' : '#131922'; ctx.fillRect(x, y - 8, tw, 16);
    ctx.globalAlpha = 1; ctx.fillStyle = col; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillText(txt, x + 5, y + .5); ctx.restore() }
}
LC.Drawings = Drawings;
LC.DRAW_TOOLS = { TWO, ONE, NAMES };
})();

;
/* js/peek.js */
/* 꾹 눌러 보기 (마우스): 차트를 누른 채 0.35초 가만히 있으면
   ① 누른 가격에 점선을 긋고, 지금 가격까지 몇 %·ATR 몇 배인지 눈금 옆에 보여 주고
   ② 누른 자리 가까운 봉들의 사건(유동성 스윕 · 거래량 몇 배 · 고점 돌파/저점 이탈 · 장악형 · 망치형/유성형 · RSI 다이버전스)을 이름표로 펼쳐요.
   누른 채 움직이면 선과 이름표가 따라가고(그동안 차트는 끌리지 않아요), 손을 떼면 사라져요.
   사건 찾기(events)는 오토 드로잉에서도 같이 써요. 모두 이미 끝난 봉만 보고 정해요 (확인이 늦는 고점·저점은 확인된 봉에서야 셉니다). */
(() => {
const HOLD = 350, SLOP = 5, MAXL = 10;
const KIND = { sweep:'유동성 스윕', vol:'거래량', brk:'돌파·이탈', eng:'장악형', pin:'망치·유성', div:'다이버전스' };
/* ── 사건 찾기 ── */
function events(c){
  const n = c.length, out = []; if(n < 30) return out;
  const atr = new Array(n), rsi = new Array(n).fill(null);
  let a = 0; for(let i = 0; i < n; i++){ const b = c[i], p = c[i - 1], tr = p ? Math.max(b.high - b.low, Math.abs(b.high - p.close), Math.abs(b.low - p.close)) : b.high - b.low; a = i < 14 ? (a * i + tr) / (i + 1) : (a * 13 + tr) / 14; atr[i] = a }
  { let g = 0, l = 0; for(let i = 1; i < n; i++){ const d = c[i].close - c[i - 1].close, up = Math.max(d, 0), dn = Math.max(-d, 0);
      if(i <= 14){ g += up / 14; l += dn / 14; if(i === 14) rsi[i] = l ? 100 - 100 / (1 + g / l) : 100 }
      else { g = (g * 13 + up) / 14; l = (l * 13 + dn) / 14; rsi[i] = l ? 100 - 100 / (1 + g / l) : 100 } } }
  const push = (i, kind, d, side, text, w) => out.push({ i, time: c[i].time, kind, d, side, text, w, price: side === 'top' ? c[i].high : c[i].low });
  /* 거래량: 앞 20봉 평균의 2.5배 이상 */
  let vs = 0; for(let i = 0; i < n; i++){ if(i >= 20){ const avg = vs / 20, m = avg > 0 ? c[i].volume / avg : 0; if(m >= 2.5){ const up = c[i].close >= c[i].open; push(i, 'vol', 0, up ? 'top' : 'bottom', `거래량 ${m >= 10 ? Math.round(m) : m.toFixed(1)}배`, m >= 4 ? 2.6 : 1.6) } }
    vs += c[i].volume || 0; if(i >= 20) vs -= c[i - 20].volume || 0 }
  /* 유동성 스윕: 확인된 고점(왼쪽 5·오른쪽 3봉)을 꼬리로 넘었다가 그 아래에서 끝나면 고점 스윕, 저점은 반대 */
  const L = 5, R = 3, HS = [], LS = [];
  for(let i = 0; i < n; i++){
    const b = c[i];
    const hit = HS.filter(s => b.high > s.p); if(hit.length){ const top = Math.max(...hit.map(s => s.p)); if(b.close < top) push(i, 'sweep', -1, 'top', '고점 유동성 스윕', 3); hit.forEach(s => HS.splice(HS.indexOf(s), 1)) }
    const hit2 = LS.filter(s => b.low < s.p); if(hit2.length){ const bot = Math.min(...hit2.map(s => s.p)); if(b.close > bot) push(i, 'sweep', 1, 'bottom', '저점 유동성 스윕', 3); hit2.forEach(s => LS.splice(LS.indexOf(s), 1)) }
    /* 이 봉에서 확인되는 고점·저점(j = i - 3)은 다음 봉부터 셉니다 */
    const j = i - R; if(j >= L){ let ph = true, pl = true;
      for(let k = j - L; k < j; k++){ if(c[k].high >= c[j].high) ph = false; if(c[k].low <= c[j].low) pl = false }
      for(let k = j + 1; k <= j + R; k++){ if(c[k].high > c[j].high) ph = false; if(c[k].low < c[j].low) pl = false }
      if(ph) HS.push({ p: c[j].high, j }); if(pl) LS.push({ p: c[j].low, j });
      if(HS.length > 12) HS.splice(0, HS.length - 12); if(LS.length > 12) LS.splice(0, LS.length - 12) } }
  /* 돌파·이탈: 앞 20봉 최고가 위(최저가 아래)에서 처음 끝난 봉. 5봉 안에 같은 쪽이 또 나오면 건너뛰어요 */
  let lastUp = -99, lastDn = -99;
  for(let i = 21; i < n; i++){ let hi = -Infinity, lo = Infinity; for(let k = i - 20; k < i; k++){ if(c[k].high > hi) hi = c[k].high; if(c[k].low < lo) lo = c[k].low }
    let hi0 = -Infinity, lo0 = Infinity; for(let k = i - 21; k < i - 1; k++){ if(c[k].high > hi0) hi0 = c[k].high; if(c[k].low < lo0) lo0 = c[k].low }
    if(c[i].close > hi && c[i - 1].close <= hi0 && i - lastUp > 5){ push(i, 'brk', 1, 'top', '고점 돌파', 2); lastUp = i }
    if(c[i].close < lo && c[i - 1].close >= lo0 && i - lastDn > 5){ push(i, 'brk', -1, 'bottom', '저점 이탈', 2); lastDn = i } }
  /* 장악형·망치형·유성형: 최근 10봉의 바닥(천장) 근처에서만 */
  for(let i = 11; i < n; i++){ const b = c[i], p = c[i - 1], body = Math.abs(b.close - b.open), pb = Math.abs(p.close - p.open), rng = b.high - b.low || 1e-12;
    let lo = Infinity, hi = -Infinity; for(let k = i - 10; k < i; k++){ if(c[k].low < lo) lo = c[k].low; if(c[k].high > hi) hi = c[k].high }
    const nearLo = b.low <= lo + .5 * atr[i], nearHi = b.high >= hi - .5 * atr[i];
    if(p.close < p.open && b.close > b.open && b.close >= p.open && b.open <= p.close && body > pb * 1.1 && body >= .6 * atr[i] && nearLo) push(i, 'eng', 1, 'bottom', '상승 장악형', 2);
    else if(p.close > p.open && b.close < b.open && b.close <= p.open && b.open >= p.close && body > pb * 1.1 && body >= .6 * atr[i] && nearHi) push(i, 'eng', -1, 'top', '하락 장악형', 2);
    else { const lw = Math.min(b.open, b.close) - b.low, uw = b.high - Math.max(b.open, b.close);
      if(lw >= 2 * body && lw >= .6 * atr[i] && uw <= .3 * rng && b.low <= lo) push(i, 'pin', 1, 'bottom', '망치형', 1.5);
      else if(uw >= 2 * body && uw >= .6 * atr[i] && lw <= .3 * rng && b.high >= hi) push(i, 'pin', -1, 'top', '유성형', 1.5) } }
  /* RSI 다이버전스: 고점(왼쪽·오른쪽 5봉)이 앞 고점보다 높은데 RSI는 낮으면 하락, 저점은 반대. 오른쪽 5봉이 지나야 확인돼요 */
  const PH = [], PL = [];
  for(let j = 5; j < n - 5; j++){ let ph = true, pl = true; for(let k = j - 5; k <= j + 5; k++){ if(k === j) continue; if(k < j ? c[k].high >= c[j].high : c[k].high > c[j].high) ph = false; if(k < j ? c[k].low <= c[j].low : c[k].low < c[j].low) pl = false }
    if(ph && rsi[j] != null){ const q = PH.filter(x => j - x > 5 && j - x <= 60).pop(); if(q != null && c[j].high > c[q].high && rsi[j] < rsi[q] - 1 && rsi[q] > 55) push(j, 'div', -1, 'top', 'RSI 하락 다이버전스', 3); PH.push(j) }
    if(pl && rsi[j] != null){ const q = PL.filter(x => j - x > 5 && j - x <= 60).pop(); if(q != null && c[j].low < c[q].low && rsi[j] > rsi[q] + 1 && rsi[q] < 45) push(j, 'div', 1, 'bottom', 'RSI 상승 다이버전스', 3); PL.push(j) } }
  return out.sort((x, y) => x.i - y.i);
}
const css = k => (getComputedStyle(document.documentElement).getPropertyValue(k) || '').trim();
const colOf = (d, alpha = 1) => { const c = d > 0 ? css('--up') || '#26a69a' : d < 0 ? css('--down') || '#ef5350' : '#f2b54a'; if(alpha >= 1 || !LC.color) return c; try{ return LC.color.mkColor(LC.color.parseColor(c).hex, alpha) }catch(e){ return c } };
const rrect = (ctx, x, y, w, h, r) => { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath() };
const fmtP = (v, p) => LC.fmtN ? LC.fmtN(v, p) : String(v);
/* ── 보기마다 하나씩 붙는 꾹 누르기 ── */
class Peek {
  constructor(v){ this.v = v; this.on = false; this.cache = null;
    v.box.addEventListener('pointerdown', e => this.down(e), { capture:true });
    this._mv = e => this.move(e); this._up = e => this.up(e);
    window.addEventListener('pointermove', this._mv); window.addEventListener('pointerup', this._up); window.addEventListener('pointercancel', this._up);
    v.box.addEventListener('wheel', () => this.cancel(), { passive:true });
  }
  destroy(){ window.removeEventListener('pointermove', this._mv); window.removeEventListener('pointerup', this._up); window.removeEventListener('pointercancel', this._up); this.cancel() }
  pane(){ const ch = this.v.chart; try{ return { w: ch.timeScale().width(), h: ch.panes()[0].getHeight() } }catch(e){ return null } }
  down(e){
    this.cancel(); if(e.pointerType !== 'mouse' || e.button !== 0 || e.defaultPrevented || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    if(LC.store.get('peekOn', true) === false) return;
    const app = this.v.app; if(app && app.tool && app.tool !== 'cross') return; if(this.v.replayPick || !this.v.loadedSym && !this.v.replay) return;
    const r = this.v.box.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, A = this.pane(); if(!A || x < 0 || y < 0 || x > A.w || y > A.h) return;
    this.p0 = { cx: e.clientX, cy: e.clientY }; this.t = setTimeout(() => this.start(x, y), HOLD) }
  cancel(){ clearTimeout(this.t); this.t = 0; this.p0 = null; if(this.on) this.stop() }
  start(x, y){ this.t = 0; const ch = this.v.chart; this.on = true; this.x = x; this.y = y;
    try{ this.prevScroll = { ...ch.options().handleScroll }; ch.applyOptions({ handleScroll: { ...this.prevScroll, pressedMouseMove:false } }) }catch(e){}
    this.v.box.classList.add('peeking') }
  stop(){ this.on = false; const ch = this.v.chart; try{ if(this.prevScroll) ch.applyOptions({ handleScroll: this.prevScroll }) }catch(e){} this.prevScroll = null; this.v.box.classList.remove('peeking') }
  move(e){ if(this.t && this.p0 && Math.hypot(e.clientX - this.p0.cx, e.clientY - this.p0.cy) > SLOP){ clearTimeout(this.t); this.t = 0; this.p0 = null; return }
    if(!this.on) return; const r = this.v.box.getBoundingClientRect(), A = this.pane(); if(!A) return; this.x = Math.max(0, Math.min(A.w, e.clientX - r.left)); this.y = Math.max(0, Math.min(A.h, e.clientY - r.top)) }
  up(){ clearTimeout(this.t); this.t = 0; this.p0 = null; if(this.on) this.stop() }
  evs(){ const c = this.v.shown || []; if(!c.length) return []; const k = c.length + ':' + c[0].time + ':' + c[c.length - 1].time + ':' + c[c.length - 1].close;
    if(!this.cache || this.cache.k !== k){ let E = []; try{ E = events(c) }catch(err){ console.error(err) } this.cache = { k, E } } return this.cache.E }
  /* 그리기: 그리기 층이 매 프레임 불러요 */
  draw(ctx, d){
    if(!this.on) return; const v = this.v, A = this.pane(), c = v.shown || []; if(!A || !c.length) return;
    const ts = v.chart.timeScale(), price = v.series.coordinateToPrice(this.y); if(price == null) return;
    const last = c[c.length - 1].close, pct = (price - last) / last * 100, prec = v.prec != null ? v.prec : 2, E = this.evs();
    const vr = ts.getVisibleLogicalRange(); if(!vr) return; const i0 = Math.max(0, Math.floor(vr.from)), i1 = Math.min(c.length - 1, Math.ceil(vr.to));
    const tx = ts.coordinateToLogical(this.x), ip = Math.max(0, Math.min(c.length - 1, Math.round(tx == null ? c.length - 1 : tx)));
    const vis = E.filter(ev => ev.i >= i0 && ev.i <= i1);
    ctx.save(); ctx.font = `600 11px ${LC.FONT}`; ctx.textBaseline = 'middle';
    /* ① 가격선과 거리 */
    ctx.setLineDash([5, 4]); ctx.strokeStyle = 'rgba(190,198,212,.75)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, Math.round(this.y) + .5); ctx.lineTo(A.w, Math.round(this.y) + .5); ctx.stroke(); ctx.setLineDash([]);
    const at = ATR(c, ip), txt = `${pct >= 0 ? '+' : '−'}${Math.abs(pct).toFixed(2)}%`, tw = ctx.measureText(txt).width + 14, bx = A.w - tw - 6, by = this.y - 10;
    rrect(ctx, bx, by, tw, 20, 4); ctx.fillStyle = 'rgba(16,19,26,.92)'; ctx.fill(); ctx.strokeStyle = colOf(pct >= 0 ? 1 : -1); ctx.lineWidth = 1; ctx.stroke(); ctx.fillStyle = colOf(pct >= 0 ? 1 : -1); ctx.textAlign = 'center'; ctx.fillText(txt, bx + tw / 2, by + 10);
    /* ② 이름표: 누른 자리 가까운 사건부터, 중요한 것 먼저 */
    const pick = vis.map(ev => ({ ev, s: ev.w * 10 - Math.abs(ev.i - ip) * .6 })).sort((a, b) => b.s - a.s).slice(0, MAXL).map(o => o.ev).sort((a, b) => a.i - b.i);
    const boxes = [], H = 18, P = 6;
    vis.forEach(ev => { const x = ts.logicalToCoordinate(ev.i), y = v.series.priceToCoordinate(ev.price); if(x == null || y == null) return; ctx.beginPath(); ctx.arc(x, y + (ev.side === 'top' ? -5 : 5), 2.6, 0, 7); ctx.fillStyle = colOf(ev.d, .9); ctx.fill() });
    pick.forEach(ev => { const x = ts.logicalToCoordinate(ev.i), y = v.series.priceToCoordinate(ev.price); if(x == null || y == null) return;
      const w = ctx.measureText(ev.text).width + P * 2, up = ev.side === 'top'; let bx = Math.max(2, Math.min(A.w - w - 2, x - w / 2)), by = up ? y - 16 - H : y + 16;
      for(let k = 0; k < 12 && boxes.some(q => bx < q.x + q.w + 2 && bx + w + 2 > q.x && by < q.y + q.h + 2 && by + H + 2 > q.y); k++) by += up ? -(H + 3) : H + 3;
      if(by < 0 || by + H > A.h) return; boxes.push({ x: bx, y: by, w, h: H });
      ctx.strokeStyle = colOf(ev.d, .55); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, y + (up ? -5 : 5)); ctx.lineTo(Math.max(bx + 4, Math.min(bx + w - 4, x)), up ? by + H : by); ctx.stroke();
      rrect(ctx, bx, by, w, H, 4); ctx.fillStyle = 'rgba(16,19,26,.94)'; ctx.fill(); ctx.strokeStyle = colOf(ev.d, .9); ctx.stroke(); ctx.fillStyle = colOf(ev.d); ctx.textAlign = 'center'; ctx.fillText(ev.text, bx + w / 2, by + H / 2 + .5) });
    /* ③ 누른 자리 옆 작은 카드: 거리·ATR, 이 봉의 사건, 보이는 구간 합계 */
    const here = E.filter(ev => ev.i === ip).map(ev => ev.text), cnt = {}; vis.forEach(ev => { cnt[ev.kind] = (cnt[ev.kind] || 0) + 1 });
    const lines = [`지금 가격까지 ${txt} (${pct >= 0 ? '+' : '−'}${fmtP(Math.abs(price - last), prec)})${at ? ` · ATR ${(Math.abs(price - last) / at).toFixed(1)}배` : ''}`];
    if(here.length) lines.push('이 봉: ' + here.join(' · '));
    const sum = Object.keys(KIND).filter(k => cnt[k]).map(k => `${KIND[k]} ${cnt[k]}`).join(' · '); lines.push(sum ? '보이는 구간: ' + sum : '보이는 구간에 표시할 사건이 없어요');
    ctx.font = `500 11px ${LC.FONT}`; const cw = Math.max(...lines.map(s => ctx.measureText(s).width)) + 16, chh = lines.length * 16 + 10;
    let cx = this.x + 16, cy = this.y + 16; if(cx + cw > A.w - 70) cx = this.x - cw - 16; if(cy + chh > A.h) cy = this.y - chh - 16; cx = Math.max(2, cx); cy = Math.max(2, cy);
    rrect(ctx, cx, cy, cw, chh, 6); ctx.fillStyle = 'rgba(16,19,26,.9)'; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.14)'; ctx.stroke();
    ctx.textAlign = 'left'; lines.forEach((s, k) => { ctx.fillStyle = k === 0 ? '#e9ecf2' : 'rgba(200,206,218,.8)'; ctx.fillText(s, cx + 8, cy + 13 + k * 16) });
    ctx.restore() }
}
function ATR(c, i){ let s = 0, n = 0; for(let k = Math.max(1, i - 13); k <= i; k++){ const b = c[k], p = c[k - 1]; s += Math.max(b.high - b.low, Math.abs(b.high - p.close), Math.abs(b.low - p.close)); n++ } return n ? s / n : 0 }
LC.peek = { events, KIND, Peek };
/* 그리기 층 맨 위에 그려요 (작도·선택 손잡이보다 위) */
LC.overlaysTop = LC.overlaysTop || []; LC.overlaysTop.push({ draw: (ctx, d) => { const p = d.v.peek; if(p && p.on) p.draw(ctx, d) } });
})();

;
/* js/autodraw.js */
/* 오토 드로잉: 지금 보이는 구간을 규칙으로 읽어서 선을 대신 그려 줘요.
   추세선 · 지지·저항(돌아선 횟수) · 의미 있는 고점·저점 · 유동성 스윕 · 매물대 · 매수벽·매도벽 · 파동 · 피보나치.
   작은 커서들이 하나씩 그리는 모습을 보여 준 뒤, 요약 카드에서 "그대로 적용"이나 "골라서 적용"을 누르면 진짜 작도가 돼요 (Ctrl+Z 한 번에 되돌림).
   적용하기 전에는 미리보기라서 저장되지 않아요. 모두 이미 지나간 봉으로 정하고, 파동·피보나치는 지나고 보니 보이는 모양이에요. */
(() => {
const { esc } = LC;
const STEP = 170, DUR = 480, LANES = 3;
const css = k => (getComputedStyle(document.documentElement).getPropertyValue(k) || '').trim();
const COL = () => ({ up: css('--up') || '#26a69a', dn: css('--down') || '#ef5350', gray: '#9aa4b5', sweep: '#f2b54a', zone: '#9c7cf4', fib: '#d4a84b', wall: '#4dd0e1' });
const CATS = [['hl', '의미 있는 고점·저점'], ['sr', '지지·저항'], ['trend', '추세선'], ['sweep', '유동성 스윕'], ['zone', '매물대'], ['wall', '매수벽·매도벽'], ['wave', '파동', '지나고 보니 보이는 모양'], ['fib', '피보나치 되돌림', '지나고 보니 보이는 값']];
const catName = k => (CATS.find(c => c[0] === k) || [k, k])[1];
const uid = () => Math.random().toString(36).slice(2, 9);
function atrAt(c, i){ let s = 0, n = 0; for(let k = Math.max(1, i - 13); k <= i; k++){ const b = c[k], p = c[k - 1]; s += Math.max(b.high - b.low, Math.abs(b.high - p.close), Math.abs(b.low - p.close)); n++ } return n ? s / n : 0 }

/* ── 구간 읽기 ── */
function compute(v, walls){
  const c = v.shown || [], n = c.length; if(n < 60) return null;
  const vr = v.chart.timeScale().getVisibleLogicalRange();
  let i0 = vr ? Math.max(0, Math.floor(vr.from)) : Math.max(0, n - 300), i1 = vr ? Math.min(n - 1, Math.ceil(vr.to)) : n - 1;
  if(i1 < n - 1 && i1 < i0 + 30) i1 = n - 1; if(i1 - i0 < 120) i0 = Math.max(0, i1 - 120);
  const N = i1 - i0 + 1, last = c[n - 1].close, prec = v.prec != null ? v.prec : 2, C = COL(), atr = atrAt(c, i1) || last * .002;
  const sec = (LC.TFMS[v.tf] || 6e4) / 1000, tEnd = c[n - 1].time + sec * 5;
  const fmt = p => LC.fmtN(p, prec), pct = p => { const x = (p - last) / last * 100; return `${x >= 0 ? '+' : '−'}${Math.abs(x).toFixed(2)}%` };
  const k = Math.max(3, Math.min(12, Math.round(N / 50))), PH = [], PL = [];
  for(let j = i0 + k; j <= i1 - k; j++){ let ph = true, pl = true;
    for(let q = j - k; q <= j + k; q++){ if(q === j) continue; if(q < j ? c[q].high >= c[j].high : c[q].high > c[j].high) ph = false; if(q < j ? c[q].low <= c[j].low : c[q].low < c[j].low) pl = false }
    if(ph) PH.push(j); if(pl) PL.push(j) }
  const items = [], add = (cat, label, sub, draw) => items.push({ cat, label, sub, draw: { id: uid(), width: 1.2, dash: 0, ...draw } });
  /* 의미 있는 고점·저점 */
  let jH = i0, jL = i0; for(let q = i0; q <= i1; q++){ if(c[q].high > c[jH].high) jH = q; if(c[q].low < c[jL].low) jL = q }
  add('hl', '구간 최고점', fmt(c[jH].high), { type:'hray', pts:[{ t:c[jH].time, p:c[jH].high }], color:C.gray, width:1, dash:2, note:'구간 최고점' });
  add('hl', '구간 최저점', fmt(c[jL].low), { type:'hray', pts:[{ t:c[jL].time, p:c[jL].low }], color:C.gray, width:1, dash:2, note:'구간 최저점' });
  /* 지지·저항: 고점·저점이 비슷한 가격에 두 번 넘게 모인 자리. 지금 가격 위 두 줄은 저항, 아래 두 줄은 지지 */
  /* 한 줄로 묶는 폭: ATR의 0.35배 (보이는 폭의 1%~3% 사이로). 가장 많이 모인 자리부터 하나씩 떼어 내서, 한 줄이 끝없이 길게 이어 붙지 않게 해요 */
  const rng = c[jH].high - c[jL].low || atr, tol = Math.min(Math.max(atr * .35, rng * .01), rng * .03), lv = [];
  let pool = [...PH.map(j => ({ j, p: c[j].high })), ...PL.map(j => ({ j, p: c[j].low }))];
  while(pool.length >= 2){ let best = null;
    pool.forEach(q => { const m = pool.filter(o => Math.abs(o.p - q.p) <= tol); if(!best || m.length > best.length || (m.length === best.length && Math.max(...m.map(o => o.j)) > Math.max(...best.map(o => o.j)))) best = m });
    if(!best || best.length < 2) break; lv.push({ p: best.reduce((s, o) => s + o.p, 0) / best.length, n: best.length, j0: Math.min(...best.map(o => o.j)) }); pool = pool.filter(o => !best.includes(o)) }
  for(let a = lv.length - 1; a >= 0; a--) if(Math.abs(lv[a].p - c[jH].high) <= tol || Math.abs(lv[a].p - c[jL].low) <= tol) lv.splice(a, 1);
  /* 줄끼리 너무 붙으면 화면이 줄무늬가 돼요: 많이 돌아선 줄부터 고르고, 이미 고른 줄과 보이는 폭의 5%보다 가까우면 빼요 */
  const gap = Math.max(tol * 2, rng * .05), keep = [];
  lv.sort((a, b) => b.n - a.n || b.j0 - a.j0).forEach(L => { if(keep.every(K => Math.abs(K.p - L.p) >= gap)) keep.push(L) });
  const above = keep.filter(L => L.p > last).sort((a, b) => a.p - b.p).slice(0, 2), below = keep.filter(L => L.p <= last).sort((a, b) => b.p - a.p).slice(0, 2);
  above.forEach(L => add('sr', `저항 · ${L.n}번 돌아섬`, fmt(L.p), { type:'hray', pts:[{ t:c[L.j0].time, p:L.p }], color:C.dn, note:`저항 · ${L.n}번 돌아섬` }));
  below.forEach(L => add('sr', `지지 · ${L.n}번 돌아섬`, fmt(L.p), { type:'hray', pts:[{ t:c[L.j0].time, p:L.p }], color:C.up, note:`지지 · ${L.n}번 돌아섬` }));
  /* 큰 흐름: 보이는 폭의 5%나 ATR 2.5배보다 크게 꺾인 자리만 이은 지그재그 (작은 흔들림은 무시). 마지막 점은 아직 진행 중일 수 있어요 */
  const dev = Math.max(atr * 2.5, rng * .05), ZZ = []; { let dir = 0, hj = i0, lj = i0;
    for(let q = i0 + 1; q <= i1; q++){ const b = c[q];
      if(dir === 0){ if(b.high > c[hj].high) hj = q; if(b.low < c[lj].low) lj = q;
        if(c[hj].high - c[lj].low >= dev){ if(hj > lj){ ZZ.push({ j: lj, p: c[lj].low, h: 0 }); dir = 1 } else { ZZ.push({ j: hj, p: c[hj].high, h: 1 }); dir = -1 } } }
      else if(dir === 1){ if(b.high >= c[hj].high) hj = q; else if(c[hj].high - b.low >= dev){ ZZ.push({ j: hj, p: c[hj].high, h: 1 }); dir = -1; lj = q } }
      else { if(b.low <= c[lj].low) lj = q; else if(b.high - c[lj].low >= dev){ ZZ.push({ j: lj, p: c[lj].low, h: 0 }); dir = 1; hj = q } } }
    if(dir === 1) ZZ.push({ j: hj, p: c[hj].high, h: 1, open: 1 }); else if(dir === -1) ZZ.push({ j: lj, p: c[lj].low, h: 0, open: 1 }) }
  /* 추세선: 큰 흐름의 저점 두 개를 이은 오르는 선(고점이면 내리는 선). 그 뒤로 종가가 선을 크게 깬 적이 없는 것 중 많이 닿은 것, 같으면 최근 것 */
  const tline = low => { let best = null; const A = ZZ.filter(q => q.h === (low ? 0 : 1) && !q.open).slice(-5), T = low ? PL : PH;
    for(let a = 0; a < A.length; a++) for(let b = a + 1; b < A.length; b++){
      const ja = A[a].j, jb = A[b].j, pa = A[a].p, pb = A[b].p; if(low ? pb <= pa : pb >= pa) continue;
      if(jb - ja < k * 2 || Math.abs(pb - pa) < atr * .5) continue;   /* 너무 붙었거나 거의 평평하면 추세선이 아니라 가로줄이에요 */
      const sl = (pb - pa) / (jb - ja); let ok = true;
      for(let q = ja; q <= i1; q++){ const lp = pa + sl * (q - ja); if(low ? c[q].close < lp - atr * .25 : c[q].close > lp + atr * .25){ ok = false; break } }
      if(!ok) continue; const js = new Set([ja, jb]); T.forEach(j => { if(j <= ja) return; const lp = pa + sl * (j - ja), pj = low ? c[j].low : c[j].high; if(Math.abs(pj - lp) <= atr * .35) js.add(j) });
      const touch = js.size; if(!best || touch > best.touch || (touch === best.touch && jb > best.jb)) best = { ja, jb, pa, pb, touch } }
    return best };
  [true, false].forEach(low => { const T = tline(low); if(!T) return;
    add('trend', `${low ? '오르는' : '내리는'} 추세선 · ${T.touch}번 닿음`, `${fmt(T.pa)} → ${fmt(T.pb)}`, { type:'ray', pts:[{ t:c[T.ja].time, p:T.pa }, { t:c[T.jb].time, p:T.pb }], color: low ? C.up : C.dn, width:1.4, note:`추세선 · ${T.touch}번 닿음` }) });
  /* 직전 큰 고점·저점: 큰 흐름에서 아직 안 깨진 가장 최근 고점(저점). 이미 그린 줄과 겹치면 빼요 */
  const near = p => items.some(x => x.draw.type === 'hray' && Math.abs(x.draw.pts[0].p - p) <= tol);
  [[1, '직전 큰 고점'], [0, '직전 큰 저점']].forEach(([h, nm]) => { const L = ZZ.filter(q => q.h === h && !q.open && q.j !== jH && q.j !== jL);
    for(let a = L.length - 1; a >= 0; a--){ const { j, p } = L[a]; let broke = false; for(let q = j + 1; q < n; q++) if(h ? c[q].high > p : c[q].low < p){ broke = true; break }
      if(!broke){ if(!near(p)) add('hl', nm, fmt(p), { type:'hray', pts:[{ t:c[j].time, p }], color:C.gray, width:1, dash:1, note:nm }); break } } });
  /* 유동성 스윕: 보이는 구간의 마지막 두 개 (꾹 눌러 보기와 같은 규칙) */
  const E = LC.peek ? LC.peek.events(c) : [];
  E.filter(e => e.kind === 'sweep' && e.i >= i0 && e.i <= i1).slice(-2).forEach(e => { const b = c[e.i], lowSw = e.d > 0, top = lowSw ? Math.min(b.open, b.close) : b.high, bot = lowSw ? b.low : Math.max(b.open, b.close);
    const h = Math.max(top - bot, atr * .15), t1 = c[Math.max(0, e.i - 3)].time, t2 = e.i + 3 < n ? c[e.i + 3].time : c[n - 1].time + sec * 3;
    add('sweep', `${lowSw ? '저점' : '고점'} 스윕`, fmt(e.price), { type:'rect', pts:[{ t:t1, p: lowSw ? bot + h : top }, { t:t2, p: lowSw ? bot : top - h }], color:C.sweep, width:1, fill:.18, note:`${lowSw ? '저점' : '고점'} 스윕` }) });
  /* 매물대: 보이는 구간의 거래량을 가격 칸 36개에 나눠 담고, 많이 몰린 칸 둘레를 상자로. 고점이 모이면 천장, 저점이 모이면 바닥 */
  { const lo = c[jL].low, hi = c[jH].high, B = 36, h = (hi - lo) / B; if(h > 0){ const vol = new Array(B).fill(0);
      for(let q = i0; q <= i1; q++){ const b = c[q], a0 = Math.max(0, Math.floor((b.low - lo) / h)), a1 = Math.min(B - 1, Math.floor((b.high - lo) / h)), per = (b.volume || 0) / (a1 - a0 + 1); for(let z = a0; z <= a1; z++) vol[z] += per }
      const med = [...vol].sort((x, y) => x - y)[Math.floor(B / 2)] || 0, peaks = []; for(let z = 0; z < B; z++) if((z === 0 || vol[z] >= vol[z - 1]) && (z === B - 1 || vol[z] >= vol[z + 1])) peaks.push(z);
      peaks.sort((a, b) => vol[b] - vol[a]); const used = new Set(), zones = [];
      for(const z of peaks){ if(zones.length >= 2) break; if(used.has(z) || vol[z] < med * 1.3) continue; let a = z, b = z;
        while(a > 0 && vol[a - 1] >= vol[z] * .7 && !used.has(a - 1)) a--; while(b < B - 1 && vol[b + 1] >= vol[z] * .7 && !used.has(b + 1)) b++;
        for(let q = a - 1; q <= b + 1; q++) used.add(q); if(b - a + 1 <= B * .2) zones.push({ lo: lo + a * h, hi: lo + (b + 1) * h }) }
      zones.sort((a, b) => b.hi - a.hi).forEach(Z => { const tops = PH.filter(j => c[j].high >= Z.lo && c[j].high <= Z.hi).length, bots = PL.filter(j => c[j].low >= Z.lo && c[j].low <= Z.hi).length;
        const nm = tops >= 2 && tops > bots ? '천장을 다진 자리' : bots >= 2 && bots >= tops ? '바닥을 다진 자리' : '거래가 몰린 자리';
        let jz = i0; for(let q = i0; q <= i1; q++) if(c[q].low <= Z.hi && c[q].high >= Z.lo){ jz = q; break }
        add('zone', nm, `${fmt(Z.lo)}–${fmt(Z.hi)}`, { type:'rect', pts:[{ t:c[jz].time, p:Z.hi }, { t:tEnd, p:Z.lo }], color:C.zone, width:1, fill:.1, note:nm }) }) } }
  /* 매수벽·매도벽: 지금 호가에서 가장 두꺼운 매수벽(아래)·매도벽(위) 하나씩 */
  { const bid = (walls || []).filter(w => w.side === 'bid' && w.p < last).sort((a, b) => b.usd - a.usd)[0], ask = (walls || []).filter(w => w.side === 'ask' && w.p > last).sort((a, b) => b.usd - a.usd)[0], t0 = c[Math.max(i0, n - 30)].time;
    [[bid, '매수벽', C.up], [ask, '매도벽', C.dn]].forEach(([w, nm, col]) => { if(!w) return; const tag = `${nm} $${LC.fmtBig(w.usd)}`; add('wall', tag, fmt(w.p), { type:'hray', pts:[{ t:t0, p:w.p }], color:col, width:2, dash:3, note:tag }) }) }
  /* 파동: 고점·저점을 번갈아 이은 뒤, 마지막 6점이 1~5파 규칙(2파가 시작점 아래로 안 감 · 4파가 1파 꼭대기와 안 겹침 · 3파가 가장 짧지 않음)에 맞으면 번호를 붙여요 */
  const zz = ZZ;
  const ok5 = W => { const [p0, p1, p2, p3, p4, p5] = W.map(q => q.p), up = !W[0].h;
    if(up ? !(p1 > p0 && p2 > p0 && p3 > p1 && p4 > p1 && p5 > p3) : !(p1 < p0 && p2 < p0 && p3 < p1 && p4 < p1 && p5 < p3)) return false;
    const l1 = Math.abs(p1 - p0), l3 = Math.abs(p3 - p2), l5 = Math.abs(p5 - p4); return !(l3 < l1 && l3 < l5) };
  let WV = null; for(let e = zz.length; e >= 6 && e >= zz.length - 2; e--){ const w = zz.slice(e - 6, e); if(ok5(w)){ WV = w; break } }
  if(WV){ const up = !WV[0].h; WV.slice(1).forEach((q, k2) => { const top = q.h === 1; add('wave', `${k2 + 1}파`, fmt(q.p), { type:'text', pts:[{ t:c[q.j].time, p: q.p + (top ? Math.max(atr * .35, rng * .012) : -Math.max(atr * .9, rng * .035)) }], text:String(k2 + 1), color: up ? C.up : C.dn, size:13 }) }) }
  /* 피보나치 되돌림: 보이는 구간의 가장 큰 흐름(최저점↔최고점) 중 나중에 온 쪽을 끝으로 */
  if(jH !== jL){ const upLeg = jH > jL, A0 = upLeg ? { t:c[jL].time, p:c[jL].low } : { t:c[jH].time, p:c[jH].high }, A1 = upLeg ? { t:c[jH].time, p:c[jH].high } : { t:c[jL].time, p:c[jL].low };
    add('fib', `${upLeg ? '오른' : '내린'} 흐름 되돌림`, `${fmt(A0.p)} → ${fmt(A1.p)}`, { type:'fib', pts:[A0, A1], color:C.fib, width:1 }) }
  /* 요약 */
  /* 구조는 큰 흐름의 마지막 고점 둘·저점 둘로 봐요 (모자라면 작은 고점·저점으로) */
  const ch = (last - c[i0].open) / c[i0].open * 100, zh = ZZ.filter(q => q.h === 1).slice(-2), zl = ZZ.filter(q => q.h === 0).slice(-2);
  const H2 = zh.length === 2 && zl.length === 2 ? zh.map(q => q.p) : PH.slice(-2).map(j => c[j].high), L2 = zh.length === 2 && zl.length === 2 ? zl.map(q => q.p) : PL.slice(-2).map(j => c[j].low);
  let struct = '고점·저점이 아직 뚜렷하지 않아요';
  if(H2.length === 2 && L2.length === 2){ const hh = H2[1] > H2[0], hl = L2[1] > L2[0]; struct = hh && hl ? '고점과 저점을 같이 높이는 중이에요' : !hh && !hl ? '고점과 저점을 같이 낮추는 중이에요' : hh && !hl ? '위아래로 폭이 넓어지는 중이에요' : '폭이 좁아지며 모이는 중이에요' }
  const hz = items.filter(x => x.draw.type === 'hray').map(x => ({ p: x.draw.pts[0].p, nm: x.label.split(' · ')[0] })), R1 = hz.filter(x => x.p > last).sort((a, b) => a.p - b.p)[0], S1 = hz.filter(x => x.p < last).sort((a, b) => b.p - a.p)[0], rec = E.filter(e => e.i >= n - 6), has = (kd, d) => rec.some(e => e.kind === kd && (d == null || e.d === d)), vb = rec.filter(e => e.kind === 'vol').pop();
  const recent = has('sweep', 1) ? ' 방금 저점을 쓸고 다시 올라왔어요.' : has('sweep', -1) ? ' 방금 고점을 쓸고 다시 내려왔어요.' : has('brk', 1) ? ' 방금 20봉 고점을 넘었어요.' : has('brk', -1) ? ' 방금 20봉 저점을 깼어요.' : vb ? ` 방금 ${vb.text.replace('거래량 ', '거래량이 평소의 ')}로 늘었어요.` : '';
  const sum = `보이는 ${N}봉 동안 ${ch >= 0 ? '+' : '−'}${Math.abs(ch).toFixed(1)}%, ${struct}. ${R1 ? `바로 위는 ${R1.nm} ${fmt(R1.p)}(${pct(R1.p)})` : '위로는 그은 가로줄이 없어요'}, ${S1 ? `바로 아래는 ${S1.nm} ${fmt(S1.p)}(${pct(S1.p)})예요` : '아래로는 그은 가로줄이 없어요'}.${recent}`;
  const order = CATS.map(x => x[0]); items.sort((a, b) => order.indexOf(a.cat) - order.indexOf(b.cat));
  return { items, sum, N };
}

/* 미리보기: 왼쪽에서 오른쪽으로 닦아 내듯 드러나요. 커서는 닦는 끝을 따라 선 위를 움직여요 */
const ease = p => 1 - (1 - p) * (1 - p);
function wipe(dr, p, d, A){ const P = dr.pts.map(q => ({ x: d.tToX(q.t), y: d.pToY(q.p) })); if(P.some(q => q.x == null || q.y == null)) return null;
  const x0 = Math.max(0, Math.min(...P.map(q => q.x))), X = x0 + (A.w - x0) * ease(p), [a, b] = P; let y = a.y;
  if(b && (dr.type === 'ray' || dr.type === 'trend')){ const k = (b.y - a.y) / ((b.x - a.x) || 1e-9); y = a.y + k * (X - a.x) }
  else if(b && dr.type === 'rect') y = Math.min(a.y, b.y);
  else if(b && dr.type === 'fib') y = a.y + (b.y - a.y) * Math.min(1, Math.max(0, (X - a.x) / ((b.x - a.x) || 1e-9)));
  return { X, y } }
function cursor(ctx, x, y, col, label){ ctx.save(); ctx.translate(x, y); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 15); ctx.lineTo(4, 11.5); ctx.lineTo(7, 18); ctx.lineTo(9.5, 17); ctx.lineTo(6.5, 10.5); ctx.lineTo(11.5, 10.5); ctx.closePath();
  ctx.fillStyle = col; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.font = `600 11px ${LC.FONT}`; const w = ctx.measureText(label).width + 12; ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(12, 16, w, 18, 5) : ctx.rect(12, 16, w, 18); ctx.fill();
  ctx.fillStyle = '#0b0c0f'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillText(label, 18, 25.5); ctx.restore() }

const AD = LC.autoDraw = {
  st: null, compute,
  async run(v){
    v = v || (LC.app && LC.app.v); if(!v || !v.shown || v.shown.length < 60 || !v.loadedSym && !v.replay){ LC.toast('봉을 더 불러오면 그릴 수 있어요', '', 3000); return }
    this.close(); let walls = [];
    try{ const W = LC.walls, coin = !LC.assets || !LC.assets.group || LC.assets.group(v.sym, v.market) === 'coin'; if(W && v.market !== 'hl' && coin){ if(W.key === v.sym + '|' + v.market && W.active && W.active.some(a => a.ok)) walls = W.active.filter(a => a.ok);
        else { const bk = await Promise.race([W.books(v.sym, v.market), new Promise(r => setTimeout(() => r(null), 3500))]); const r = bk && W.find(bk); walls = r ? r.list : [] } } }catch(e){}
    let R = null; try{ R = compute(v, walls) }catch(e){ console.error(e) }
    if(!R || !R.items.length){ LC.toast('지금 보이는 구간에서는 그릴 만한 줄을 못 찾았어요. 화면을 조금 넓혀 보세요.', '', 4000); return }
    this.st = { v, sym: v.sym, tf: v.tf, ...R, t0: performance.now(), done: false, sel: new Set(R.items.map((_, i) => i)), hover: null };
    this.sync(); this.prog(); const loop = () => { const S = this.st; if(!S || S.done) return; const el = performance.now() - S.t0;
      if(el >= (S.items.length - 1) * STEP + DUR) this.finish(); else { this.prog(); requestAnimationFrame(loop) } }; requestAnimationFrame(loop) },
  prog(){ const S = this.st; if(!S) return; let el = document.getElementById('adProg'); const host = S.v.box;
    if(!el){ el = document.createElement('div'); el.id = 'adProg'; el.className = 'ad-prog'; el.innerHTML = '<b>오토 드로잉</b><span class="num"></span><button class="btn sm" data-a="skip">건너뛰기</button>'; host.appendChild(el); el.querySelector('[data-a="skip"]').onclick = () => this.finish() }
    const k = Math.min(S.items.length, Math.floor((performance.now() - S.t0) / STEP) + 1); el.querySelector('span').textContent = `${k}/${S.items.length}` },
  finish(){ const S = this.st; if(!S || S.done) return; S.done = true; const p = document.getElementById('adProg'); p && p.remove(); this.card() },
  close(){ this.st = null; ['adProg', 'adCard'].forEach(id => { const el = document.getElementById(id); el && el.remove() }); this.sync() },
  sync(){ document.querySelectorAll('#tools [data-act="autoDraw"]').forEach(b => b.classList.toggle('on', !!this.st)) },
  card(){ const S = this.st; if(!S) return; const nc = document.getElementById('ncCard'); nc && nc.remove();
    const el = document.createElement('div'); el.id = 'adCard'; el.className = 'ad-card'; const v = S.v, tfn = (LC.TF.find(x => x[0] === v.tf) || [, v.tf])[1];
    el.innerHTML = `<div class="ad-h"><b>오토 드로잉</b><span>${esc(v.sym.replace(/USDT$/, ''))} · ${esc(tfn)}</span><button class="ad-x" title="닫기" aria-label="닫기">×</button></div>
      <p class="ad-sum">${esc(S.sum)}</p><p class="ad-note">규칙으로 그린 선이에요. 파동·피보나치는 지나고 보니 보이는 모양이라 매매 신호가 아니에요.</p>
      <div class="ad-list" hidden></div><div class="ad-f"></div>`;
    (document.querySelector('.main') || document.body).appendChild(el); el.querySelector('.ad-x').onclick = () => this.close(); this.foot(false) },
  foot(pick){ const S = this.st, el = document.getElementById('adCard'); if(!S || !el) return; const L = el.querySelector('.ad-list'), F = el.querySelector('.ad-f'); L.hidden = !pick;
    if(!pick){ F.innerHTML = `<button class="btn pri" data-a="all">그대로 적용 (${S.items.length}개)</button><button class="btn" data-a="pick">골라서 적용</button>`;
      F.querySelector('[data-a="all"]').onclick = () => this.apply(S.items.map((_, i) => i)); F.querySelector('[data-a="pick"]').onclick = () => this.foot(true); return }
    L.innerHTML = CATS.filter(([k]) => S.items.some(x => x.cat === k)).map(([k, nm, hint]) => { const ks = S.items.map((x, i) => [x, i]).filter(([x]) => x.cat === k);
      return `<div class="ad-cat"><label><input type="checkbox" data-cat="${k}" ${ks.every(([, i]) => S.sel.has(i)) ? 'checked' : ''}><b>${esc(nm)}</b><span class="dim">${ks.length}</span></label>${hint ? `<small>${esc(hint)}</small>` : ''}</div>`
        + ks.map(([x, i]) => `<label class="ad-it" data-k="${i}"><input type="checkbox" data-k="${i}" ${S.sel.has(i) ? 'checked' : ''}><span>${esc(x.label)}</span><em class="num">${esc(x.sub || '')}</em></label>`).join('') }).join('');
    const sync = () => { L.querySelectorAll('[data-cat]').forEach(cb => { const ks = S.items.map((x, i) => [x, i]).filter(([x]) => x.cat === cb.dataset.cat); cb.checked = ks.every(([, i]) => S.sel.has(i)); cb.indeterminate = !cb.checked && ks.some(([, i]) => S.sel.has(i)) });
      L.querySelectorAll('input[data-k]').forEach(cb => cb.checked = S.sel.has(+cb.dataset.k)); F.querySelector('[data-a="ok"]').textContent = `선택한 ${S.sel.size}개 적용`; F.querySelector('[data-a="ok"]').disabled = !S.sel.size };
    L.onchange = e => { const t = e.target; if(t.dataset.cat){ S.items.forEach((x, i) => { if(x.cat === t.dataset.cat){ t.checked ? S.sel.add(i) : S.sel.delete(i) } }) } else if(t.dataset.k != null){ t.checked ? S.sel.add(+t.dataset.k) : S.sel.delete(+t.dataset.k) } sync() };
    L.onmouseover = e => { const r = e.target.closest('[data-k]'); S.hover = r ? +r.dataset.k : null }; L.onmouseleave = () => { S.hover = null };
    F.innerHTML = '<button class="btn pri" data-a="ok"></button><button class="btn" data-a="no">취소</button>';
    F.querySelector('[data-a="ok"]').onclick = () => this.apply([...S.sel].sort((a, b) => a - b)); F.querySelector('[data-a="no"]').onclick = () => this.close(); sync() },
  apply(ks){ const S = this.st; if(!S || !ks.length) return; const d = S.v.drawings; if(!d) return;
    const list = ks.map(i => { const x = JSON.parse(JSON.stringify(S.items[i].draw)); x.id = uid(); x.auto = 1; return x });
    d.insert(list); this.close(); LC.toast(`작도 ${list.length}개를 넣었어요. 마음에 안 들면 Ctrl+Z 한 번에 되돌려요.`, '', 4500) },
  /* 그리기 층에서 매 프레임 불러요 */
  draw(ctx, d, A){ const S = this.st; if(!S || S.v !== d.v) return; if(S.v.sym !== S.sym || S.v.tf !== S.tf || !S.v.box.isConnected){ this.close(); return } const el = performance.now() - S.t0, C = COL(), pickMode = !!document.querySelector('#adCard .ad-list:not([hidden])');
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, A.w, A.h); ctx.clip();
    S.items.forEach((x, i) => { const p = S.done ? 1 : Math.max(0, Math.min(1, (el - i * STEP) / DUR)); if(p <= 0) return; if(pickMode && !S.sel.has(i) && S.hover !== i) return;
      ctx.save(); if(p < 1){ const w = wipe(x.draw, p, d, A); if(!w){ ctx.restore(); return } ctx.beginPath(); ctx.rect(0, 0, w.X, A.h); ctx.clip() }
      ctx.globalAlpha = S.hover != null && S.hover !== i ? .3 : .95; try{ d.drawItem(ctx, x.draw, A) }catch(e){} ctx.restore() });
    ctx.restore();
    if(!S.done){ const cur = {}; S.items.forEach((x, i) => { const p = (el - i * STEP) / DUR; if(p <= 0 || p >= 1) return; const lane = i % LANES; if(!cur[lane] || cur[lane].i < i) cur[lane] = { i, p } });
      Object.values(cur).forEach(({ i, p }) => { const x = S.items[i], w = wipe(x.draw, p, d, A); if(!w) return; cursor(ctx, Math.max(0, Math.min(A.w - 20, w.X)), Math.max(0, Math.min(A.h - 30, w.y)), x.draw.color || C.gray, catName(x.cat)) }) } }
};
LC.overlaysTop = LC.overlaysTop || []; LC.overlaysTop.push({ draw: (ctx, d, A) => AD.draw(ctx, d, A) });
/* 종목·분봉을 바꾸면 미리보기는 닫아요 (draw에서 확인). Esc로도 닫아요 */
document.addEventListener('keydown', e => { if(e.key === 'Escape' && AD.st && !document.querySelector('.modal-bg,.pal-bg')) AD.close() });
})();

;
/* js/chartview.js */
/* 차트 한 칸: 캔들, 지표, 작도, 알림, 리플레이 */
(() => {
/* 봉 마감까지 남은 시간: 59:12, 3:05:09, 2일 4시간 */
const cdFmt = ms => { ms = Math.max(0, ms); const s = Math.floor(ms/1000), d = Math.floor(s/86400), h = Math.floor(s%86400/3600), m = Math.floor(s%3600/60), x = s%60, P = n => String(n).padStart(2, '0');
  return d ? `${d}일 ${h}시간` : h ? `${h}:${P(m)}:${P(x)}` : `${P(m)}:${P(x)}` };
const KC = new Map();   /* 최근 본 봉 묶음: 종목|시장|분봉 → { t, c } */
const L = LightweightCharts;
const SERIES_BY_TYPE = { candle:L.CandlestickSeries, hollow:L.CandlestickSeries, ha:L.CandlestickSeries, bar:L.BarSeries, line:L.LineSeries, area:L.AreaSeries };
const UP = '#5b9cf6', DN = '#f0616d';
let seq = 0;

class ChartView {
  constructor(app, host, cfg){
    this.app = app; this.id = ++seq;
    this.sym = cfg.sym || 'BTCUSDT'; this.market = cfg.market || 'futures'; this.tf = cfg.tf || '1m'; this.type = cfg.type || 'candle';
    this.candles = []; this.shown = []; this.inds = []; this.prec = 2; this.replay = null; this.log = false;
    const box = this.box = document.createElement('div'); box.className = 'cv';
    box.innerHTML = `<div class="cv-chart"></div>
      <div class="lg"><div class="lg1"><b class="lg-t"></b><span class="lg-mk"></span><span class="lg-o"></span></div><div class="lg-i"></div></div><div class="lg-p"></div>
      <div class="cv-cd num"></div><div class="cv-lat" hidden><i></i><span></span></div><div class="cv-load"><div class="cv-sk"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div></div>
      <div class="cv-replay" hidden><span class="rp-t">리플레이</span><button data-r="play" title="재생/멈춤">▶</button><button data-r="step" title="한 봉 앞으로 (Shift+→)">⏭</button>
        <select data-r="speed" aria-label="속도"><option value="1000">1x</option><option value="333">3x</option><option value="100">10x</option></select><span class="rp-time num"></span><button data-r="exit">실시간으로</button></div>`;
    host.appendChild(box);
    this.q = s => box.querySelector(s);
    this.chart = L.createChart(this.q('.cv-chart'), {
      autoSize:true,
      layout:{ background:{color:'transparent'}, textColor:'#8b8f98', fontFamily:LC.FONT, fontSize:11, panes:{separatorColor:'rgba(255,255,255,0.08)', separatorHoverColor:'rgba(255,255,255,0.2)'} },
      grid:{ vertLines:{color:'rgba(255,255,255,.045)'}, horzLines:{color:'rgba(255,255,255,.045)'} },
      crosshair:{ mode:L.CrosshairMode.Normal },
      rightPriceScale:{ borderColor:'rgba(255,255,255,0.08)', scaleMargins:{top:0.12, bottom:0.14} },
      timeScale:{ borderColor:'rgba(255,255,255,0.08)', timeVisible:true, secondsVisible:false, rightOffset:8, barSpacing:4, minBarSpacing:0.5,
        tickMarkFormatter:(t, type) => { const d = new Date(t*1000); return type===0 ? String(d.getFullYear()) : type===1 ? (d.getMonth()+1)+'월' : type===2 ? (d.getMonth()+1)+'/'+d.getDate() : LC.pad(d.getHours())+':'+LC.pad(d.getMinutes()) } },
      localization:{ locale:'ko-KR', timeFormatter:t => { const d = new Date(t*1000); return `${d.getFullYear()}-${LC.pad(d.getMonth()+1)}-${LC.pad(d.getDate())} ${LC.pad(d.getHours())}:${LC.pad(d.getMinutes())}` } }
    });
    this.makeMain();
    this.bubbles = LC.Bubbles ? new LC.Bubbles() : null;
    this.drawings = new LC.Drawings(this); this.peek = LC.peek ? new LC.peek.Peek(this) : null;
    this.chart.subscribeCrosshairMove(p => { this.onCross(p); if(p.sourceEvent !== undefined || p.point) this.app.syncCross(this, p) });
    this.chart.timeScale().subscribeVisibleTimeRangeChange(r => this.app.syncRange(this, r));
    this.chart.subscribeClick(p => this.onClick(p));
    this.chart.timeScale().subscribeVisibleLogicalRangeChange(r => { if(r && r.from < 150 && !this.replay) this.loadMore() });
    this.q('.cv-replay').addEventListener('click', e => { const b = e.target.closest('button'); if(!b) return;
      ({play:() => this.replayToggle(), step:() => this.replayStep(), exit:() => this.replayExit()})[b.dataset.r]() });
    this.q('.cv-replay select').onchange = e => { if(this.replay){ this.replay.speed = +e.target.value; if(this.replay.timer){ this.replayToggle(); this.replayToggle() } } };
    box.addEventListener('click', e => { if(e.target.closest('.lg-tg')){ this.lgCol = !this.lgCol; LC.store.set('lgCol', this.lgCol); this.renderLegendInds(); return }
      if(e.target.closest('.lgr')) this.onLegendClick(e) });
    box.addEventListener('dblclick', e => { const row = e.target.closest('.lgr'); if(!row || e.target.closest('button')) return; const ind = this.inds.find(i => i.id === row.dataset.id); if(ind) this.editInd(ind) });
    /* 휴대폰은 처음에 지표 이름을 접어 둬요 (차트를 덜 가리게). 한 번 펼치거나 접으면 그대로 기억해요 */
    this.lgCol = LC.store.get('lgCol', matchMedia('(max-width:760px), (max-height:500px) and (pointer:coarse)').matches);
    /* 아래 칸 지표 이름은 각 칸 왼쪽 위에 붙여요. 칸 높이가 바뀌면 다시 맞춰요 */
    this.lgTimer = setInterval(() => this.placePaneLegends(), 700);
    box.addEventListener('dblclick', e => { if(e.target.closest('.lg,.cv-replay,.sel-bar,button') || (this.app.tool && this.app.tool !== 'cross')) return; this.resetView(true) });
    box.addEventListener('contextmenu', e => { if(e.target.closest('.lg,.cv-replay')) return; e.preventDefault(); this.app.setActive(this);
      const D = this.drawings, rc = D.cv.getBoundingClientRect(), hit = D.hitTest(e.clientX - rc.left, e.clientY - rc.top);
      const top = hit ? [[`이 작도 지우기`, () => D.remove(hit.item), ''], ['이 작도 설정…', () => { if(!D.sels().includes(hit.item)) D.setSel([hit.item]); D.settings(hit.item) }], '-'] : [];
      LC.ctxMenu(e.clientX, e.clientY, [...top, ['차트 설정…', () => LC.chartStyle.modal(), '모양·색'], ['지표 추가…', () => this.app.indModal()], '-',
        [(LC.mtf && LC.mtf.on ? '✓ ' : '　') + '여러 분봉 요약 (오른쪽 위)', () => LC.mtf && LC.mtf.toggle()],
        [(LC.walls && LC.walls.cfg().on ? '✓ ' : '　') + '호가 벽 표시', () => { const c = LC.walls.cfg(); c.on = !c.on; LC.store.set('wallCfg', c); LC.walls.poll() }], ['호가 벽 · 알림 설정…', () => LC.walls.modal()], '-',
        ['차트 그림 저장', () => this.screenshot()], ['리플레이', () => this.replayBegin()], ['처음 화면으로', () => this.resetView(true), '더블클릭'], ['오른쪽 끝으로', () => this.scrollNow()], ['가격 눈금 자동 맞춤', () => this.chart.priceScale('right').applyOptions({autoScale:true})], '-',
        ['이 종목 작도 모두 지우기', () => this.drawings.clear()]]) });
    /* 예전에 따로 넣은 이동평균선 여러 개는 '이동평균선 묶음' 하나로 합쳐요 */
    let inds = cfg.inds || [{key:'VOL'}, {key:'MAS'}]; const mas = inds.filter(x => x.key === 'MA');
    if(mas.length >= 2){ const P = { ...LC.IND.DEFS.MAS.params }, plots = []; for(let i = 1; i <= 8; i++) P['p'+i] = 0;
      mas.slice(0, 8).forEach((x, i) => { const q = x.params || {}; P['t'+(i+1)] = q.type || 'SMA'; P['p'+(i+1)] = +q.period || 20; plots[i] = (x.style && x.style.plots && x.style.plots[0]) || (x.color ? { color:x.color } : undefined) });
      const at = inds.indexOf(mas[0]); inds = inds.filter(x => x.key !== 'MA'); inds.splice(Math.min(at, inds.length), 0, { key:'MAS', params:P, style:{ plots:plots.map(p => p || {}) } }) }
    /* 추세 돌파 v4 → v5: 예전 기본값(1차 3R · 2차 6R)으로 저장돼 있으면 새 기본값(5R · 10R)으로 한 번 올려요. 직접 바꾼 값은 그대로 둬요 */
    inds.forEach(c => { if(c.key === 'TBREAK' && c.params && c.params.ver == null){ if(+c.params.tp1r === 3) c.params.tp1r = 5; if(+c.params.tp2r === 6) c.params.tp2r = 10; c.params.ver = 5 } });
    inds
      .forEach(c => this.addInd(c.key, c.params, c.color, c.hidden, true, c.style));
    LC.chartStyle.apply(this);
    this.load();
  }
  cfg(){ return { sym:this.sym, market:this.market, tf:this.tf, type:this.type, inds:this.inds.map(i => ({key:i.key, params:i.params, color:i.color, hidden:i.hidden && !(this._indHid || []).includes(i.id), style:i.style})) } }
  destroy(){ this.closeStreams(); this.replayExit(true); this.drawings.destroy(); this.peek && this.peek.destroy(); this.chart.remove(); this.box.remove() }

  makeMain(){
    if(this.series) this.chart.removeSeries(this.series);
    const t = this.type, opts = { priceFormat:{type:'price', precision:this.prec, minMove:1/10**this.prec}, ...LC.chartStyle.mainOpts(t) };
    this.series = this.chart.addSeries(SERIES_BY_TYPE[t], opts, 0); this.lastPL = null;
    if(this.drawings) this.drawings.v = this;
  }
  /* 몸통을 비운 캔들은 현재가 라벨이 투명해져서, 경계선 색으로 직접 그려요 */
  lastLabel(){ requestAnimationFrame(() => this.placeCd && this.placeCd());
    const S = LC.chartStyle.get(), b = this.shown[this.shown.length-1], need = (this.type === 'candle' || this.type === 'ha') && !S.bodyVisible;
    if(!need || !b){ if(this.lastPL){ try{ this.series.removePriceLine(this.lastPL) }catch(e){} this.lastPL = null } return }
    const o = { price:b.close, color: b.close >= b.open ? S.borderUp : S.borderDown, lineWidth:1, lineStyle:2, lineVisible:S.lastLine, axisLabelVisible:S.lastLabel, axisLabelTextColor:'#0b0c0f' };
    if(this.lastPL) this.lastPL.applyOptions(o); else this.lastPL = this.series.createPriceLine(o);
  }
  setType(t){ this.type = t; this.makeMain(); this.renderAll(); this.app.save(); LC.paper && LC.paper.lines() }
  toMain(bars){
    if(this.type === 'line' || this.type === 'area') return bars.map(b => ({time:b.time, value:b.close}));
    if(this.type !== 'ha'){ const S = LC.chartStyle.get();
      if(S.prevClose && this.type !== 'hollow') return bars.map((b, i) => { const up = b.close >= (i ? bars[i-1].close : b.open), c = up ? S.upColor : S.downColor;
        return {time:b.time, open:b.open, high:b.high, low:b.low, close:b.close, color: S.bodyVisible ? c : 'rgba(0,0,0,0)', borderColor: up ? S.borderUp : S.borderDown, wickColor: up ? S.wickUp : S.wickDown} });
      return bars.map(b => ({time:b.time, open:b.open, high:b.high, low:b.low, close:b.close})) }
    const out = []; bars.forEach((b, i) => { const c = (b.open+b.high+b.low+b.close)/4; const o = i ? (out[i-1].open + out[i-1].close)/2 : (b.open+b.close)/2;
      out.push({time:b.time, open:o, high:Math.max(b.high,o,c), low:Math.min(b.low,o,c), close:c}) }); this.ha = out; return out;
  }
  mainLast(b){
    if(this.type === 'line' || this.type === 'area') return {time:b.time, value:b.close};
    if(this.type !== 'ha'){ const S = LC.chartStyle.get(), c = this.candles, pc = c.length > 1 ? c[c.length-2].close : b.open;
      if(S.prevClose && this.type !== 'hollow'){ const up = b.close >= pc; return {time:b.time, open:b.open, high:b.high, low:b.low, close:b.close, color: S.bodyVisible ? (up ? S.upColor : S.downColor) : 'rgba(0,0,0,0)', borderColor: up ? S.borderUp : S.borderDown, wickColor: up ? S.wickUp : S.wickDown} }
      return {time:b.time, open:b.open, high:b.high, low:b.low, close:b.close} }
    const prev = this.ha && this.ha.length > 1 ? this.ha[this.ha.length - (this.ha[this.ha.length-1].time === b.time ? 2 : 1)] : null;
    const c = (b.open+b.high+b.low+b.close)/4, o = prev ? (prev.open+prev.close)/2 : (b.open+b.close)/2;
    const h = {time:b.time, open:o, high:Math.max(b.high,o,c), low:Math.min(b.low,o,c), close:c};
    if(this.ha){ if(this.ha.length && this.ha[this.ha.length-1].time === b.time) this.ha[this.ha.length-1] = h; else this.ha.push(h) }
    return h;
  }

  /* 데이터 */
  get rest(){ return LC.EP[this.market].rest }
  /* 거래소에서 봉 받기. since(초)를 주면 그 봉부터 지금까지만 */
  async fetchK(since){
    if(this.market === 'hl'){ const r = await LC.hlm.klines(this.sym, this.tf); return since ? r.filter(b => b.time >= since) : r }
    /* 페이지가 뜨자마자(스크립트를 받기도 전에) 미리 걸어 둔 요청이 있으면 그 결과를 써요 */
    const E = window.__early; if(E && E.k === `${this.sym}|${this.market}|${this.tf}` && Date.now() - E.t < 20000){ window.__early = null; const er = await E.p; if(er && er.length){ const m = er.map(k => ({time:Math.floor(k[0]/1000), open:+k[1], high:+k[2], low:+k[3], close:+k[4], volume:+k[5], tbv:+k[9]})); LC.earlyUsed = true; if(!since) return m; if(m[0].time <= since) return m.filter(b => b.time >= since) } }
    try{ const rows = await LC.getJSON(`${this.rest}/klines?symbol=${this.sym}&interval=${this.tf}&limit=1000${since ? '&startTime=' + since * 1000 : ''}`, undefined, 1);
      if(!since) this._bk = false; return rows.map(k => ({time:Math.floor(k[0]/1000), open:+k[1], high:+k[2], low:+k[3], close:+k[4], volume:+k[5], tbv:+k[9]})) }
    catch(e){ /* 바이낸스가 막혔거나 응답이 없으면 바이비트에서 같은 종목 봉을 받아 보여 줘요 (실시간 시세도 바이비트 예비가 있어요) */
      const alt = await this.fetchBybit(since).catch(() => null); if(!alt || !alt.length) throw e; if(!since) this._bk = true; return alt } }
  async fetchBybit(since){ const I = { '1m':'1', '3m':'3', '5m':'5', '15m':'15', '30m':'30', '1h':'60', '2h':'120', '4h':'240', '12h':'720', '1d':'D', '1w':'W' }[this.tf]; if(!I) return null;
    const d = await LC.getJSON(`https://api.bybit.com/v5/market/kline?category=${this.market === 'spot' ? 'spot' : 'linear'}&symbol=${this.sym}&interval=${I}&limit=1000${since ? '&start=' + since * 1000 : ''}`, 9000);
    const L = (d && d.result && d.result.list) || []; return L.map(k => ({ time: Math.floor(+k[0] / 1000), open:+k[1], high:+k[2], low:+k[3], close:+k[4], volume:+k[5] })).reverse() }
  /* 연결이 끊겼다 다시 붙거나 잠자기에서 깨면, 끊긴 동안의 봉을 받아 채워요. 마지막 봉도 다시 받아서 덜 반영된 값을 고쳐요 */
  /* 지금 봉 묶음을 기기에 저장해요 (최근 1500봉, 종목·분봉 조합 40개까지) */
  saveDisk(){ if(!this.loadedSym || !this._ck || this.market === 'hl' || this.replay || this._bk || !this.candles || this.candles.length < 50) return;
    const ck = this._ck, c = this.candles.slice(-1500); LC.idb.set('kc:' + ck, { t: Date.now(), c, noMore: this.candles.length <= 1500 && !!this.noMore }).then(() => LC.idb.get('kcIdx')).then(ix => { ix = (ix || []).filter(k => k !== ck); ix.push(ck);
      const drop = ix.splice(0, Math.max(0, ix.length - 40)); drop.forEach(k => LC.idb.del('kc:' + k).catch(() => {})); return LC.idb.set('kcIdx', ix) }).catch(() => {}) }
  async backfill(tok = this.tok){
    if(this._bfBusy || !this.candles || !this.candles.length || !this.loadedSym) return; this._bfBusy = true;
    try{ const last = this.candles[this.candles.length - 1], rows = await this.fetchK(last.time); if(tok !== this.tok || !rows.length) return;
      if(this.market !== 'hl' && rows.length >= 1000){ KC.delete(this._ck); return this.load() }   /* 너무 오래 끊겼으면 통째로 다시 */
      const c = this.candles; let n = 0;
      rows.forEach(b => { const L = c[c.length - 1]; if(L.time === b.time){ c[c.length - 1] = b; n++ } else if(b.time > L.time){ c.push(b); n++ } });
      if(!n || this.replay) return; this.shown = c;
      if(n <= 1){ const b = c[c.length - 1]; this.series.update(this.mainLast(b)); this.lastLabel(); this.updateInds(false) } else { const r = this.chart.timeScale().getVisibleLogicalRange(); this.renderAll(); if(r) this.chart.timeScale().setVisibleLogicalRange({ from: r.from + n - 1, to: r.to + n - 1 }) }
      this.setLegend(c[c.length - 1]);
    }catch(e){} finally{ this._bfBusy = false; if(tok === this.tok) this.saveDisk() } }
  /* 자주 쓰는 다른 분봉을 한가할 때 미리 받아 둬요. 분봉을 바꾸면 기다림 없이 바로 떠요 */
  prefetchTf(){ if(this.market === 'hl' || this.replay) return; const sym = this.sym, m = this.market; if(this._pfKey === sym + m) return; this._pfKey = sym + m; clearTimeout(this._pfT);
    const favs = LC.store.get('tfFav', ['1m','5m','15m','1h','4h','1d']).filter(tf => tf !== this.tf).slice(0, 5); let i = 0;
    const next = () => { if(this.dead || this.sym !== sym || this.market !== m || i >= favs.length) return; if(document.hidden || navigator.onLine === false){ this._pfT = setTimeout(next, 5000); return }
      const tf = favs[i++], ck = `${sym}|${m}|${tf}`; if(KC.has(ck)) return next();
      LC.getJSON(`${LC.EP[m].rest}/klines?symbol=${sym}&interval=${tf}&limit=1000`).then(rows => { if(!KC.has(ck) && rows && rows.length){ KC.set(ck, { t: Date.now(), c: rows.map(k => ({time:Math.floor(k[0]/1000), open:+k[1], high:+k[2], low:+k[3], close:+k[4], volume:+k[5], tbv:+k[9]})), noMore: false }); while(KC.size > 14) KC.delete(KC.keys().next().value) } }).catch(() => {}).finally(() => { this._pfT = setTimeout(next, 600) }) };
    this._pfT = setTimeout(next, 2500) }
  async load(){
    /* 떠나는 봉 묶음은 잠깐 기억해 둬요 (분봉을 오갈 때 바로 보이게) */
    if(this.loadedSym && this._ck && this.candles && this.candles.length && !this.replay && !this._bk){ KC.delete(this._ck); KC.set(this._ck, { t: Date.now(), c: this.candles, noMore: this.noMore }); while(KC.size > 14) KC.delete(KC.keys().next().value); this.saveDisk() }
    const tok = this.tok = Math.random(), ck = `${this.sym}|${this.market}|${this.tf}`; let hit = KC.get(ck), fresh = hit && Date.now() - hit.t < 30 * 6e4;
    this.closeStreams(); this.replayExit(true); this.noMore = false; this.loadedSym = null; this._lastMsg = 0; this._lag = null; this.inds.forEach(i => { i._alReady = false });
    const ld = this.q('.cv-load'); ld.hidden = false; ld.innerHTML = '<div class="cv-sk"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>';
    this.setTitle();
    this.q('.lg-mk').innerHTML = LC.session ? LC.session.badge(this.sym, this.market) : '';
    this.drawings.load(); if(this.bubbles) this.bubbles.items = []; if(this.wm) LC.chartStyle.apply(this);
    try{
      /* 기기에 저장해 둔 봉이 있으면 그걸 먼저 그리고, 빈 구간만 받아 채워요 (끊긴 구간이 900봉을 넘으면 통째로 다시 받아요) */
      if(!fresh && this.market !== 'hl'){ const d = await LC.idb.get('kc:' + ck).catch(() => null); if(tok !== this.tok) return;
        const ms = LC.TFMS[this.tf] || 6e4; if(d && d.c && d.c.length > 50 && Date.now() - d.c[d.c.length - 1].time * 1000 < 900 * ms){ hit = d; fresh = true; this._fromDisk = true } }
      if(fresh){ this.candles = hit.c.slice(); this.noMore = !!hit.noMore }
      else { const r = await this.fetchK(); if(tok !== this.tok) return; this.candles = r }
      this.autoPrec = null; this.prec = this.app.precOf(this.sym, this.market) ?? LC.autoPrec(this.candles.length ? this.candles[this.candles.length-1].close : 1);
      this.applyPrec(); LC.chartStyle.apply(this);
      this.shown = this.candles; this.renderAll();
      /* 종목이 바뀌면 가격 눈금을 새 종목에 맞추고 지금 봉이 보이게 해요 (시간 단위만 바뀌면 확대 정도는 그대로) */
      if(this._vSym !== this.sym + this.market) this.resetView(false); else { const ts = this.chart.timeScale(); if(ts.options().barSpacing < 1) ts.applyOptions({ barSpacing: 6 });   /* 봉이 점처럼 눌려 있으면 기본 굵기로 */
        this.scrollNow() } this._vSym = this.sym + this.market; this.loadedSym = this.sym; this._ck = ck;
      ld.hidden = true; if(fresh) this.backfill(tok); this.prefetchTf();
      if(this._bk){ const cu = LC.netCool(this.market === 'spot' ? 'api.binance.com' : 'fapi.binance.com'), hm = cu ? `${LC.pad(new Date(cu).getHours())}:${LC.pad(new Date(cu).getMinutes())}까지` : '지금';
        if(!LC._bkToast || Date.now() - LC._bkToast > 5 * 6e4){ LC._bkToast = Date.now(); LC.toast(`바이낸스가 ${hm} 응답하지 않아서 바이비트 봉으로 보여 드려요. 풀리면 저절로 바이낸스로 돌아가요.`, 'alert', 8000) }
        clearTimeout(this._bkT); this._bkT = setTimeout(() => { if(tok === this.tok && this._bk) this.load() }, Math.max(30000, (cu || 0) - Date.now() + 3000)) }
    }catch(e){ if(tok !== this.tok) return;
      const cu = e && e.cool ? LC.netCool(this.market === 'spot' ? 'api.binance.com' : 'fapi.binance.com') : 0;
      ld.innerHTML = `<div class="cv-err">${cu ? `바이낸스가 요청이 많다고 ${LC.pad(new Date(cu).getHours())}:${LC.pad(new Date(cu).getMinutes())}까지 막아 두었어요. 풀리면 저절로 다시 불러와요.` : /늦어요/.test(e.message) ? '거래소 응답이 너무 늦어요.' : '데이터를 못 불러왔어요. 종목이나 인터넷 연결을 확인해 주세요.'}<button class="btn sm" data-retry>다시 시도</button></div>`;
      ld.querySelector('[data-retry]').onclick = () => this.load();
      /* 저절로도 다시 시도해요: 5초, 10초, 20초… (최대 1분 간격). 인터넷이 다시 붙으면 바로 */
      this._loadTry = (this._loadTry || 0) + 1; clearTimeout(this._loadT); const again = () => { clearTimeout(this._loadT); window.removeEventListener('online', again); if(tok === this.tok) this.load() };
      this._loadT = setTimeout(again, cu ? Math.max(5000, cu - Date.now() + 2500) : Math.min(6e4, 5000 * 2 ** (this._loadTry - 1))); window.addEventListener('online', again, { once:true }); return }
    this._loadTry = 0;
    this.prevPrice = this.last && this.last.close;
    this._down = false;
    if(this.market === 'hl') this.kws = LC.hlm.stream(this.sym, this.tf, b => { if(tok === this.tok) this.onBar(b) }, ok => { this.app.setConn(this, ok); if(!ok) this._down = true; else if(this._down){ this._down = false; this.backfill(tok) } });
    else { let bnOk = false;
      this.kws = LC.openWS(`${LC.EP[this.market].ws}/${this.sym.toLowerCase()}@kline_${this.tf}`, m => {
        if(tok !== this.tok || !m.k) return; const k = m.k;
        this.queueBar({time:Math.floor(k.t/1000), open:+k.o, high:+k.h, low:+k.l, close:+k.c, volume:+k.v, tbv:+k.V});
      }, ok => { bnOk = ok; if(!ok) this._down = true; else if(this._down){ this._down = false; this.backfill(tok) }
        if(ok){ clearTimeout(this.bkT); this.bkT = null; this.stopBackup() } else if(!this.bkT && !this.bkws) this.bkT = setTimeout(() => { this.bkT = null; this.startBackup(tok) }, 8000);
        this.app.setConn(this, ok || this.bkOk, ok ? '' : this.bkOk ? 'bybit' : '') }, null, { stale:20000 });
      /* 처음 8초 안에 바이낸스가 안 열리면(막힌 지역 등) 바로 바이비트로 */
      clearTimeout(this.bkT); this.bkT = setTimeout(() => { this.bkT = null; if(!bnOk) this.startBackup(tok) }, 8000);
      /* 체결마다 마지막 봉을 바로 움직여요 (현물 봉 스트림은 2초에 한 번이라 느려요). 봉 스트림 값이 오면 그걸로 바로잡아요 */
      this.tws = LC.tradeHub(this.market, this.sym, m => { if(tok === this.tok && m && m.p) this.onTrade(+m.p, +m.q, +m.T, !!m.m) }) }
    this.inds.filter(i => i.def.async).forEach(i => this.fetchAsync(i));
    clearInterval(this.asyncTimer); this.asyncTimer = setInterval(() => this.inds.filter(i => i.def.async).forEach(i => this.fetchAsync(i)), 60000);
    this.app.onViewLoaded(this);
  }
  scrollNow(){ this.chart.timeScale().scrollToRealTime() }
  /* 처음 화면: 가격 눈금 자동, 지금 봉이 오른쪽에 보이게. full이면 봉 간격도 기본으로 */
  resetView(full){ try{ this.chart.priceScale('right').applyOptions({ autoScale:true }); this.chart.priceScale('left') && this.chart.priceScale('left').applyOptions({ autoScale:true }) }catch(e){}
    const ts = this.chart.timeScale(); if(full){ ts.applyOptions({ barSpacing: 6 }) } else { const bs = ts.options().barSpacing; if(!(bs >= 2.5 && bs <= 40)) ts.applyOptions({ barSpacing: 6 }) }
    ts.applyOptions({ rightOffset: 8 }); ts.scrollToRealTime(); this.zoomStack = [] }
  closeStreams(){ this.kws && this.kws.close(); this.kws = null; this.tws && this.tws.close(); this.tws = null; if(this._pend) this._pend.clear(); clearInterval(this.asyncTimer); clearTimeout(this.bkT); this.bkT = null; this.stopBackup() }
  /* 예비 실시간 시세: 바이낸스 봉 스트림이 8초 넘게 끊기면 바이비트 봉으로 잠시 이어 그려요 */
  startBackup(tok){
    const iv = {'1m':'1','3m':'3','5m':'5','15m':'15','30m':'30','1h':'60','2h':'120','4h':'240','6h':'360','12h':'720','1d':'D','1w':'W'}[this.tf];
    if(this.bkws || tok !== this.tok || !iv || this.market === 'hl') return;
    const topic = `kline.${iv}.${this.sym}`;
    this.bkws = LC.openWS(`wss://stream.bybit.com/v5/public/${this.market === 'spot' ? 'spot' : 'linear'}`, m => {
      if(tok !== this.tok || m.topic !== topic || !Array.isArray(m.data)) return;
      m.data.forEach(k => { const t = Math.floor(k.start/1000), l = this.candles[this.candles.length-1];
        this.onBar({time:t, open:+k.open, high:+k.high, low:+k.low, close:+k.close, volume:+k.volume, tbv: l && l.time === t ? l.tbv : null}) });
    }, ok => { this.bkOk = ok; if(this.kws) this.app.setConn(this, ok, ok ? 'bybit' : '') }, ws => ws.send(JSON.stringify({op:'subscribe', args:[topic]})), { stale:30000 });
    this.bkws.keepAlive({op:'ping'}, 20000);
  }
  stopBackup(){ if(this.bkws){ this.bkws.close(); this.bkws = null } this.bkOk = false }
  /* 과거 봉 더 받기: 왼쪽 끝에 닿기 전에 미리, 한 번에 두 묶음(선물 3,000봉 · 현물 2,000봉)을 같이 받아요.
     받는 동안 왼쪽 위에 표시가 뜨고, 실패하면 잠깐 뒤에 두 번까지 다시 해 봐요 */
  moreBadge(on, txt){ let el = this.box.querySelector('.more-b'); clearTimeout(this._mbT); if(!on){ if(el) el.remove(); return }
    this._mbT = setTimeout(() => { if(!this.loadingMore && !txt) return; if(!el){ el = document.createElement('div'); el.className = 'more-b'; this.box.appendChild(el) } el.textContent = txt || '과거 봉 불러오는 중…'; if(txt) this._mbT = setTimeout(() => this.moreBadge(false), 4000) }, txt ? 0 : 250) }
  edgeCheck(){ const r = this.chart.timeScale().getVisibleLogicalRange(); if(r && r.from < 150 && !this.replay) this.loadMore() }
  async loadMore(){
    if(this.loadingMore || this.noMore || !this.candles.length) return;
    this.loadingMore = true; const tok = this.tok; let fail = false; this.moreBadge(true);
    try{
      const end = this.candles[0].time*1000 - 1, ms = this.tf === '1M' ? 0 : (LC.TFMS[this.tf] || 0), lim = this.market === 'futures' ? 1500 : 1000;
      const one = e => LC.getJSON(`${this.rest}/klines?symbol=${this.sym}&interval=${this.tf}&limit=${lim}&endTime=${e}`, undefined, 1);
      let more;
      if(this.market === 'hl') more = await LC.hlm.klines(this.sym, this.tf, end);
      else { const [a, b] = await Promise.all([one(end), ms ? one(end - lim * ms).catch(() => []) : []]), by = new Map();
        /* 거래소가 쉬었던 구간이 있으면 두 묶음이 겹칠 수 있어서 시각으로 한 번 걸러요. 앞 묶음이 꽉 차지 않았으면 그 앞은 없는 거라 뒷 묶음은 버려요 */
        (a.length >= lim ? b : []).concat(a).forEach(k => by.set(k[0], k));
        more = [...by.values()].sort((x, y) => x[0] - y[0]).map(k => ({time:Math.floor(k[0]/1000), open:+k[1], high:+k[2], low:+k[3], close:+k[4], volume:+k[5], tbv:+k[9]})) }
      if(tok !== this.tok) return; const old = more.filter(b => b.time < this.candles[0].time); if(!old.length){ this.noMore = true; return }
      this.candles = old.concat(this.candles);
      this.shown = this.candles; this.renderAll(); this._moreErr = 0;
    }catch(e){ fail = tok === this.tok } finally{ this.loadingMore = false; this.moreBadge(false);
      const cu = fail && LC.netCool(this.market === 'spot' ? 'api.binance.com' : 'fapi.binance.com'); if(cu){ this._moreErr = 0; this.moreBadge(true, `바이낸스가 ${LC.pad(new Date(cu).getHours())}:${LC.pad(new Date(cu).getMinutes())}까지 쉬는 중이라 과거 봉은 그 뒤에 받아요`) }
      else if(fail){ this._moreErr = (this._moreErr || 0) + 1; if(this._moreErr <= 2) setTimeout(() => { if(tok === this.tok) this.edgeCheck() }, 1500); else { this._moreErr = 0; this.moreBadge(true, '과거 봉을 받지 못했어요. 차트를 조금 움직이면 다시 해 봐요') } } }
  }
  get last(){ return this.candles[this.candles.length-1] }
  set(sym, market){ this.sym = sym; if(market) this.market = market; this.load(); this.app.save() }
  setTf(tf){ this.tf = tf; this.inds.forEach(i => this.applyIndStyle(i)); this.renderLegendInds(); this.load(); this.app.save() }

  /* 체결 한 건을 마지막 봉에 반영해요. 아직 그리기 전인 값이 있으면 그 위에 이어서 */
  onTrade(p, q, T, sellTaker){
    /* 지연: 거래소가 체결한 시각 → 내 화면에 온 시각 (시계 차이는 빼요). 튀는 값은 부드럽게 */
    const now = Date.now(); this._lastMsg = now; if(T > 0){ const d = now + (this._skew || 0) - T; if(d > -2000 && d < 6e4) this._lag = this._lag == null ? d : this._lag * 0.8 + d * 0.2 }
    if(!(p > 0) || this.replay) return; const pend = this._pend, c = this.candles; let cur = c[c.length-1]; if(!cur) return;
    if(pend && pend.size){ const k = Math.max(...pend.keys()); if(k >= cur.time) cur = pend.get(k) }
    const ms = LC.TFMS[this.tf], t0 = cur.time * 1000; if(!ms || T < t0) return;
    let b;
    if(T >= t0 + ms){ if(this.tf === '1w') return; b = { time: Math.floor(T / ms) * ms / 1000, open:p, high:p, low:p, close:p, volume:q, tbv: sellTaker ? 0 : q } }
    else b = { ...cur, close:p, high:Math.max(cur.high, p), low:Math.min(cur.low, p), volume:(cur.volume || 0) + q, tbv:(cur.tbv || 0) + (sellTaker ? 0 : q) };
    this.queueBar(b);
  }
  /* 들어온 봉은 모아 뒀다가 화면 한 프레임에 한 번만 그려요. 탭이 숨어 있으면 프레임이 멈추니 타이머로 (가격 알림은 계속 돼요) */
  queueBar(b){
    (this._pend = this._pend || new Map()).set(b.time, b); if(this._flushT) return;
    const go = () => { this._flushT = 0; const arr = [...this._pend.values()].sort((x, y) => x.time - y.time); this._pend.clear(); arr.forEach(x => this.onBar(x)) };
    this._flushT = document.hidden ? setTimeout(go, 250) : requestAnimationFrame(go);
  }
  onBar(b){
    const c = this.candles, last = c[c.length-1];
    if(last && last.time === b.time) c[c.length-1] = b; else if(!last || b.time > last.time) c.push(b);
    else { const i = c.length - 2; if(i >= 0 && c[i].time === b.time){ c[i] = b; if(!this.replay && this.type !== 'ha'){ try{ this.series.update(this.toMain(c.slice(Math.max(0, i-1), i+1)).pop(), true) }catch(e){} } } return }
    this.checkAlerts(b.close);
    if(this.replay) return;
    this.shown = c;
    this.series.update(this.mainLast(b)); this.lastLabel();
    this.updateInds(false);
    if(!this.hovering) this.setLegend(b);
  }
  renderAll(){
    /* 현재가 선은 새로 그리기 전에 꼭 떼요. 안 떼면 분봉을 바꿀 때마다 쌓여요 */
    if(this.lastPL){ try{ this.series.removePriceLine(this.lastPL) }catch(e){} this.lastPL = null }
    this.series.setData(this.toMain(this.shown)); this.lastLabel();
    this.updateInds(true);
    this.setLegend(this.shown[this.shown.length-1]);
  }

  /* 지표 */
  /* 지표 모양 기본값: 선마다 색·굵기·모양·보이기, 기준선, 띠 채우기 */
  defStyle(def, color){
    return { plots: def.series.map((s, i) => ({ color: (i === 0 && color) || (def.colors||[])[i] || '#888888', width: s.type === 'hist' ? 1 : s.w || def.width || (def.overlay ? 1 : 1.5), dash: s.dash ? 2 : 0, visible:!s.hide })),
      opts: def.opts ? Object.fromEntries(def.opts.map(o => [o.k, o.v])) : null, tfs: [], ver: def.ver || 1,
      levels: (def.levels||[]).map(v => ({ v, color:'rgba(120,134,156,0.6)', dash:2, show:true })),
      fill: def.fill ? { show:true, color:def.fill.color, color2:def.fill.color2 } : null };
  }
  addInd(key, params, color, hidden, silent, style){
    const def = LC.IND.DEFS[key]; if(!def) return;
    const ds = this.defStyle(def, color);
    if(style){ ds.plots.forEach((p, i) => style.plots && style.plots[i] && Object.assign(p, style.plots[i]));
      if(style.levels && style.levels.length === ds.levels.length) ds.levels = style.levels; if(style.fill && ds.fill) Object.assign(ds.fill, style.fill)
      if(style.opts && ds.opts) Object.keys(ds.opts).forEach(k => { if(k in style.opts) ds.opts[k] = style.opts[k] }); if(Array.isArray(style.tfs)) ds.tfs = style.tfs.slice()
      if(def.ver && (style.ver || 1) < def.ver && def.migrate) def.migrate(ds); ds.ver = def.ver || 1 }
    const ind = { id:Math.random().toString(36).slice(2,8), key, def, params:{...def.params, ...(params||{})}, hidden:!!hidden, series:[], data:{}, style:ds, lines:[] };
    ind.color = ds.plots[0].color;
    const pane = def.overlay ? 0 : this.chart.panes().length;
    def.series.forEach((s, i) => {
      const base = { priceLineVisible:false, lastValueVisible:!def.overlay };
      let se;
      if(s.type === 'hist') se = this.chart.addSeries(L.HistogramSeries, {...base, priceScaleId: s.scale || 'right', priceFormat:{type: key==='VOL' ? 'volume' : 'price', precision:4, minMove:0.0001}, lastValueVisible:false}, pane);
      else if(s.type === 'area') se = this.chart.addSeries(L.AreaSeries, {...base, priceFormat:{type:'volume'}}, pane);
      else se = this.chart.addSeries(L.LineSeries, {...base, crosshairMarkerVisible:!def.overlay, ...(s.type === 'dots' ? {lineVisible:false, pointMarkersVisible:true, pointMarkersRadius:s.r || 1.6} : s.type === 'step' ? {lineType:1} : {}),
                 priceFormat: def.overlay ? {type:'price', precision:this.prec, minMove:1/10**this.prec} : {type:'price', precision:2, minMove:0.01}}, pane);
      if(s.scale) se.priceScale().applyOptions({ scaleMargins:{top: s.scale === 'vol' ? 0.88 : 0.6, bottom:0} });
      ind.series.push(se);
    });
    if(def.fill){ ind.fillP = new LC.IndFill(this, ind); ind.series[0].attachPrimitive(ind.fillP) }
    this.applyIndStyle(ind);
    this.inds.push(ind); this.layoutPanes();
    if(!silent){ this.computeInd(ind, true); if(def.async) this.fetchAsync(ind); this.renderLegendInds(); this.app.save() }
    return ind;
  }
  /* 왼쪽 막대의 '지표 모두 숨기기': 켜 둔 지표만 기억했다가 그대로 다시 보여요 (저장은 안 해요) */
  setIndsHidden(on){
    if(on){ this._indHid = this.inds.filter(i => !i.hidden).map(i => i.id); this.inds.forEach(i => { if(this._indHid.includes(i.id)){ i.hidden = true; this.applyIndStyle(i) } }) }
    else { (this._indHid || []).forEach(id => { const i = this.inds.find(x => x.id === id); if(i){ i.hidden = false; this.applyIndStyle(i); i.def.async ? this.fetchAsync(i) : this.computeInd(i, true) } }); this._indHid = null }
    this.renderLegendInds() }
  applyIndStyle(ind){
    const st = ind.style; ind.color = st.plots[0].color; ind.tfOff = (st.tfs || []).includes(this.tf);
    ind.def.series.forEach((s, i) => { const p = st.plots[i], se = ind.series[i], vis = !ind.hidden && !ind.tfOff && p.visible;
      if(s.type === 'hist') se.applyOptions({ color:p.color, visible:vis });
      else if(s.type === 'area'){ const c = LC.color.parseColor(p.color); se.applyOptions({ lineColor:p.color, topColor:LC.color.mkColor(c.hex, .3), bottomColor:LC.color.mkColor(c.hex, .02), lineWidth:+p.width, lineStyle:+p.dash, visible:vis }) }
      else se.applyOptions({ color:p.color, lineWidth:+p.width, lineStyle:+p.dash, visible:vis }) });
    ind.lines.forEach(l => { try{ ind.series[0].removePriceLine(l) }catch(e){} });
    ind.lines = st.levels.filter(l => l.show).map(l => ind.series[0].createPriceLine({ price:+l.v, color:l.color, lineWidth:1, lineStyle:+l.dash, axisLabelVisible:false }));
    if(this.chart) this.chart.applyOptions({});
  }
  removeInd(ind){ ind.series.forEach(s => this.chart.removeSeries(s)); this.inds = this.inds.filter(i => i !== ind); this.layoutPanes(); this.renderLegendInds(); this.app.save() }
  layoutPanes(){ try{ this.chart.panes().forEach((p, i) => p.setStretchFactor(i === 0 ? 4 : 1)) }catch(e){} }
  computeInd(ind, full){
    if(ind.def.async || !this.shown.length || ind.hidden || ind.tfOff) return;
    const r = ind.def.calc(this.shown, ind.params, ind.style, this);
    if(ind.style.alert && ind.def.alert && !this.replay) this.indAlert(ind, r);
    Object.keys(r).forEach(k => { if(k[0] === '_') ind.data[k] = r[k] });
    ind.def.series.forEach((s, i) => { const arr = r[s.key] || []; ind.data[s.key] = arr;
      if(ind.hidden) return;
      if(full) ind.series[i].setData(arr); else if(arr.length) ind.series[i].update(arr[arr.length-1]) });
  }
  /* 지표 알림: 처음 계산할 땐 기준만 잡고, 그 뒤 새로 마감된 봉에서 바뀌면 알려요 */
  indAlert(ind, r){
    let a = null; try{ a = ind.def.alert(r, ind.params, this.shown) }catch(e){} const lt = this.shown.length > 1 ? this.shown[this.shown.length-2].time : null;
    if(!ind._alReady){ ind._alReady = true; ind._alT = a ? a.t : null; return }
    if(a && a.t === lt && a.t !== ind._alT){ ind._alT = a.t; const tfN = (LC.TF.find(x => x[0] === this.tf) || [,''])[1];
      LC.notify(`${this.sym} · ${tfN}`, a.msg, { tag: ind.def.label + ' 알림', dir: a.up ? 'up' : 'down', dirText: a.up ? '▲ 상승' : '▼ 하락', tone: a.up ? 'up' : 'down' }) }
  }
  updateInds(full){
    if(full){ this.inds.forEach(i => this.computeInd(i, true)); this.lastIndCalc = Date.now(); this.renderLegendInds(); return }
    /* 지표 계산이 가벼우면(4ms 미만) 0.1초마다, 무거우면 0.4초마다 다시 계산해요 */
    if(Date.now() - (this.lastIndCalc||0) < ((this.indCost || 0) < 4 ? 100 : 400)) return;
    const t0 = performance.now(); this.lastIndCalc = Date.now(); this.inds.forEach(i => this.computeInd(i, false));
    this.indCost = (this.indCost || 0) * 0.7 + (performance.now() - t0) * 0.3;
  }
  async fetchAsync(ind){
    if(ind.def.futuresOnly && this.market !== 'futures'){ ind.series.forEach(s => s.setData([])); return }
    if(ind.hidden || ind.tfOff) return;
    /* 받는 사이 종목이나 분봉을 바꿨으면 버려요 (예전 분봉 값이 섞이면 봉 간격이 깨져요) */
    const tok = this.tok, key = this.sym + '|' + this.market + '|' + this.tf;
    try{ const r = await ind.def.fetch({sym:this.sym, tf:this.tf}); if(tok !== this.tok || key !== this.sym + '|' + this.market + '|' + this.tf || !this.inds.includes(ind)) return;
      ind.def.series.forEach((s, i) => { r[s.key] = this.snapToBars(r[s.key] || []); ind.data[s.key] = r[s.key]; if(!ind.hidden) ind.series[i].setData(r[s.key]) }) }catch(e){}
  }
  /* 바깥 데이터(미결제약정 등)의 시각을 차트 봉 시각에 맞춰요. 봉 사이에 시각이 끼면 차트에 빈 칸이 생겨 봉이 띄엄띄엄 그려져요 */
  snapToBars(arr){
    const c = this.candles; if(!c.length) return []; const out = new Map(); let j = 0;
    [...arr].sort((a, b) => a.time - b.time).forEach(d => { if(d.time < c[0].time) return; while(j + 1 < c.length && c[j+1].time <= d.time) j++; out.set(c[j].time, {...d, time:c[j].time}) });
    return [...out.values()];
  }
  /* 가격 소수점 자리를 본 차트와 위에 겹친 지표 모두에 맞춰요 (예전 종목 자리수가 남으면 눈금이 0으로만 보여요) */
  applyPrec(){
    const pf = { type:'price', precision:this.prec, minMove:1/10**this.prec };
    try{ this.series.applyOptions({ priceFormat:pf }) }catch(e){}
    this.inds.forEach(i => { if(i.def.overlay) i.def.series.forEach((s, k) => { if(s.type !== 'hist' && s.type !== 'area') try{ i.series[k].applyOptions({ priceFormat:pf }) }catch(e){} }) });
  }
  indPane(ind){ try{ return ind.series[0].getPane().paneIndex() }catch(e){ return ind.def.overlay ? 0 : 1 } }
  renderLegendInds(){
    const I = LC.LG_ICON, title = i => LC.esc(i.def.title ? i.def.title(i.params) : i.def.label);
    const row = i => `<div class="lgr ${i.hidden || i.tfOff ? 'off' : ''}${i.style.alert ? ' al' : ''}" data-id="${i.id}"${i.tfOff ? ' title="이 분봉에선 숨겨 둔 지표예요 (설정 → 보임)"' : ''}><span class="nm">${title(i)}</span><span class="vals num"></span>${i.def.chips && !i.hidden && !i.tfOff ? (i.def.chips(i, this) || []).map(c => `<button class="lg-chip${c.hot ? ' hot' : ''}" data-a="chip" data-c="${c.k}" title="${LC.esc(c.tip || '')}">${LC.esc(c.label)}</button>`).join('') : ''}
      ${i.hidden ? `<button class="hid" data-a="eye" title="다시 보이기">${I.eyeOff}</button>` : ''}
      <span class="act"><button data-a="eye" title="${i.hidden ? '보이기' : '숨기기'}">${i.hidden ? I.eyeOff : I.eye}</button><button data-a="help" title="보는 법: 색 뜻 · 신호 · 맞는 분봉">?</button><button data-a="set" title="설정">${I.gear}</button><button data-a="del" title="지우기">${I.trash}</button><button data-a="more" title="더 보기">${I.more}</button></span></div>`;
    const by = {}; this.inds.forEach(i => { const p = this.indPane(i); (by[p] = by[p] || []).push(i) });
    const main = by[0] || [];
    this.q('.lg-i').innerHTML = (this.lgCol ? '' : main.map(row).join(''))
      + (main.length ? `<button class="lg-tg" title="${this.lgCol ? '지표 이름 펼치기' : '지표 이름 접기'}">${this.lgCol ? I.down + `<span class="num">${main.length}</span>` : I.up}</button>` : '');
    this.q('.lg-p').innerHTML = Object.keys(by).filter(k => +k > 0).map(k => `<div class="lgp" data-pane="${k}">${by[k].map(row).join('')}</div>`).join('');
    this.lgSig = null; this.placePaneLegends();
    this.setLegend(this.hoverBar || this.shown[this.shown.length-1]);
  }
  placePaneLegends(){
    if(!this.box.isConnected){ clearInterval(this.lgTimer); return }
    let panes; try{ panes = this.chart.panes() }catch(e){ return }
    const tops = []; let y = 0; panes.forEach((p, i) => { tops[i] = y; y += p.getHeight() + 1 });
    const sig = tops.join(','); if(sig === this.lgSig) return; this.lgSig = sig;
    this.q('.lg-p').querySelectorAll('.lgp').forEach(d => { const t = tops[+d.dataset.pane]; d.hidden = t == null; if(t != null) d.style.top = (t + 4) + 'px' });
  }
  onLegendClick(e){
    const b = e.target.closest('button'); if(!b) return; const row = b.closest('.lgr'); if(!row) return; const ind = this.inds.find(i => i.id === row.dataset.id); if(!ind) return;
    if(b.dataset.a === 'chip'){ if(ind.def.chip) ind.def.chip(b.dataset.c, ind, this); return }
    const eye = () => { ind.hidden = !ind.hidden; this.applyIndStyle(ind); if(!ind.hidden){ ind.def.async ? this.fetchAsync(ind) : this.computeInd(ind, true) } this.renderLegendInds(); this.app.save() };
    if(b.dataset.a === 'del') this.removeInd(ind);
    if(b.dataset.a === 'eye') eye();
    if(b.dataset.a === 'set') this.editInd(ind);
    if(b.dataset.a === 'help') LC.indGuide && LC.indGuide(ind.key, ind);
    if(b.dataset.a === 'more'){ const r = b.getBoundingClientRect();
      LC.ctxMenu(r.left, r.bottom + 4, [['설정…', () => this.editInd(ind)], [ind.hidden ? '보이기' : '숨기기', eye],
        ...(ind.def.alert ? [[ind.style.alert ? '🔔 알림 끄기' : '🔔 알림 켜기 (마감된 봉 기준)', () => { ind.style.alert = !ind.style.alert; ind._alReady = false; this.renderLegendInds(); this.app.save();
          LC.toast(ind.style.alert ? `${ind.def.label} 알림을 켰어요. 봉이 마감될 때 신호가 바뀌면 소리와 함께 알려요` : '알림을 껐어요', 'ok') }]] : []),
        ['같은 지표 하나 더', () => { const n = this.addInd(ind.key, ind.params, null, false, false, JSON.parse(JSON.stringify(ind.style))); if(n) this.renderLegendInds() }], '-',
        ['지우기', () => this.removeInd(ind)], ['지표 모두 지우기', () => { [...this.inds].forEach(i => i.series.forEach(s => this.chart.removeSeries(s))); this.inds = []; this.layoutPanes(); this.renderLegendInds(); this.app.save() }]]) }
  }
  /* 지표 설정 창: 입력값 / 모양 (바꾸면 바로 차트에 보여요) */
  editInd(ind){
    const P = ind.params, keys = Object.keys(P), st = ind.style, C = LC.color, D = ind.def, UI = D.ui || {};
    const old = { params:{...P}, style:JSON.parse(JSON.stringify(st)) };
    const field = k => (k === 'type' || /^t\d$/.test(k)) ? `<select class="inp" data-k="${k}">${['SMA','EMA','WMA','HMA','RMA'].map(t => `<option ${P[k]===t?'selected':''}>${t}</option>`).join('')}</select>`
      : k === 'reset' ? `<select class="inp" data-k="reset">${['없음','일간'].map(s => `<option ${P.reset===s?'selected':''}>${s}</option>`).join('')}</select>`
      : D.selects && D.selects[k] ? `<select class="inp" data-k="${k}">${D.selects[k].map(s => `<option ${P[k]===s?'selected':''}>${s}</option>`).join('')}</select>`
      : k === 'source' ? `<select class="inp" data-k="source">${['close','open','high','low','hl2','hlc3'].map(s => `<option ${P.source===s?'selected':''}>${s}</option>`).join('')}</select>`
      : UI.bool && UI.bool.includes(k) ? `<input type="checkbox" data-k="${k}" ${+P[k] ? 'checked' : ''}>`
      : UI.sel && UI.sel[k] ? `<select class="inp" data-k="${k}" data-num="1">${UI.sel[k].map(([val, name]) => `<option value="${val}" ${+P[k] === val ? 'selected' : ''}>${LC.esc(name)}</option>`).join('')}</select>`
      : `<input class="inp" type="number" step="any" min="0" data-k="${k}" value="${LC.esc(P[k])}">`;
    /* 입력 칸 한 줄. 지표가 ui(묶음·스위치·고르기)를 정해 두면 그 모양으로, 아니면 예전처럼 숫자 칸으로 */
    const plab = k => (D.labels && D.labels[k]) || LC.IND.PARAM_LABEL[k] || k;   /* 지표마다 따로 붙인 이름이 있으면 그걸로 */
    const prow = k => UI.bool && UI.bool.includes(k) ? `<label class="p-chk">${field(k)}<span>${LC.esc(plab(k))}</span></label>` : `<label>${LC.esc(plab(k))}${field(k)}</label>`;
    const pform = () => { if(!UI.groups) return keys.filter(k => !(UI.hide || []).includes(k)).map(prow).join(''); const used = new Set(); let h = UI.groups.map(([name, ks, note]) => { const on = ks.filter(k => k in P); on.forEach(k => used.add(k)); return on.length ? `<h6 class="p-grp">${LC.esc(name)}</h6>${note ? `<p class="muted p-note">${LC.esc(note)}</p>` : ''}${on.map(prow).join('')}` : '' }).join('');
      return h + keys.filter(k => !used.has(k) && !(UI.hide || []).includes(k)).map(prow).join('') };
    const dashSel = (attr, v) => `<select ${attr} title="선 모양">${LC.DASH.map(([k, n]) => `<option value="${k}" ${String(v) === k ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
    const plots = D.series.map((s, i) => { const p = st.plots[i];
      return `<div class="srow"><label><input type="checkbox" data-pv="${i}" ${p.visible ? 'checked' : ''}> ${LC.esc(s.name || (D.series.length > 1 ? '선 ' + (i+1) : D.label))}</label><span class="sctl">${s.trend ? '<span class="muted" style="font-size:11px">추세 색</span>' : C.colorField('p' + i, p.color)}
        ${s.type === 'hist' ? '' : `<select data-pw="${i}" title="굵기">${[1,1.5,2,3,4].map(w => `<option ${+p.width === w ? 'selected' : ''}>${w}</option>`).join('')}</select>${dashSel(`data-pd="${i}"`, p.dash)}`}</span></div>` }).join('');
    const levels = st.levels.map((l, i) => `<div class="srow"><label><input type="checkbox" data-lv="${i}" ${l.show ? 'checked' : ''}> 기준선 <input class="inp sm" type="number" step="any" data-lval="${i}" value="${l.v}"></label><span class="sctl">${C.colorField('l' + i, l.color)}${dashSel(`data-ld="${i}"`, l.dash)}</span></div>`).join('');
    const fill = st.fill && !D.fill.hideUi ? `<div class="srow"><label><input type="checkbox" data-fill ${st.fill.show ? 'checked' : ''}> ${D.fill.name || (D.fill.kind === 'band' ? '띠 (상승 / 하락)' : '사이 채우기')}</label><span class="sctl">${C.colorField('f1', st.fill.color)}${D.fill.color2 ? C.colorField('f2', st.fill.color2) : ''}</span></div>` : '';
    const opts = (D.opts || []).map(o => { const v = st.opts[o.k];
      return `<div class="srow">${o.t === 'bool' ? `<label><input type="checkbox" data-ok="${o.k}" ${v ? 'checked' : ''}> ${LC.esc(o.label)}</label>`
        : `<label>${LC.esc(o.label)}</label><span class="sctl">${o.t === 'color' ? C.colorField('o_' + o.k, v) : `<input class="inp sm" type="number" step="any" data-ok="${o.k}" value="${LC.esc(v)}">`}</span>`}</div>` }).join('');
    const tfs = `<p class="muted" style="font-size:12px;margin:4px 0 8px">체크를 끈 분봉에선 이 지표를 숨겨요.</p>` + LC.TF.map(([k, n]) => `<div class="srow"><label><input type="checkbox" data-tf="${k}" ${(st.tfs || []).includes(k) ? '' : 'checked'}> ${n}</label></div>`).join('');
    const html = `<div class="sub-tabs st-tabs"><button data-t="0" class="on">입력값</button><button data-t="1">모양</button><button data-t="2">보임</button></div>
      <div class="st-pane" data-t="0"><div class="form">${ind.key === 'MAS' ? `<label>기준값${field('source')}</label><div class="mas-h"><span></span><span>종류</span><span>기간 (0이면 끔)</span></div>${[1,2,3,4,5,6,7,8].map(i => `<div class="mas-r"><i style="background:${LC.color.parseColor(st.plots[i-1].color).hex}"></i>${field('t'+i)}${field('p'+i)}</div>`).join('')}` : keys.length ? pform() : '<p class="muted">바꿀 입력값이 없는 지표예요. 모양 탭에서 색과 선을 바꿀 수 있어요.</p>'}</div></div>
      <div class="st-pane" data-t="1" hidden>${plots}${levels ? '<h6>기준선</h6>' + levels : ''}${fill ? '<h6>채우기</h6>' + fill : ''}${opts ? '<h6>옵션</h6>' + opts : ''}</div>
      <div class="st-pane" data-t="2" hidden>${tfs}</div>
      <div class="row-end"><button class="btn ghost" id="indDef">기본값으로</button><span class="sp"></span><button class="btn" id="indCancel">취소</button><button class="btn pri" id="indOk">확인</button></div>`;
    let done = false;
    const close = LC.modal(D.label + ' 설정', html, (mb, close) => { mb.parentNode.classList.add('sdlg');
      mb.querySelector('.st-tabs').onclick = e => { const b = e.target.closest('button'); if(!b) return;
        mb.querySelectorAll('.st-tabs button').forEach(x => x.classList.toggle('on', x === b)); mb.querySelectorAll('.st-pane').forEach(p => p.hidden = p.dataset.t !== b.dataset.t) };
      const read = () => {
        /* 숫자 칸의 최솟값: 기본값이 1보다 작은 값(0.02, 0.5 같은 배수)이나 0을 허용한 지표는 0부터, 나머지(기간 등)는 1부터.
           예전에는 전부 1부터라서 0.5나 0.02를 넣어 둔 칸이 설정 창을 건드리는 순간 1로 바뀌었어요 */
        mb.querySelectorAll('[data-k]').forEach(el => { const k = el.dataset.k, lo = /^(ma|p\d|fib)$/.test(k) || D.minAll === 0 || (typeof D.params[k] === 'number' && D.params[k] < 1) ? 0 : 1;
          P[k] = el.type === 'checkbox' ? (el.checked ? 1 : 0) : el.dataset.num ? +el.value : el.type === 'number' ? (el.value === '' ? old.params[k] : Math.max(lo, +el.value)) : el.value });
        D.series.forEach((s, i) => { const p = st.plots[i]; p.visible = mb.querySelector(`[data-pv="${i}"]`).checked; const ck = mb.querySelector(`[data-ck="p${i}"]`); if(ck) p.color = C.readColor(ck);
          const w = mb.querySelector(`[data-pw="${i}"]`); if(w){ p.width = +w.value; p.dash = +mb.querySelector(`[data-pd="${i}"]`).value } });
        st.levels.forEach((l, i) => { l.show = mb.querySelector(`[data-lv="${i}"]`).checked; const v = mb.querySelector(`[data-lval="${i}"]`).value; if(v !== '') l.v = +v;
          l.color = C.readColor(mb.querySelector(`[data-ck="l${i}"]`)); l.dash = +mb.querySelector(`[data-ld="${i}"]`).value });
        (D.opts || []).forEach(o => { if(o.t === 'color') st.opts[o.k] = C.readColor(mb.querySelector(`[data-ck="o_${o.k}"]`));
          else { const el = mb.querySelector(`[data-ok="${o.k}"]`); st.opts[o.k] = o.t === 'bool' ? el.checked : (el.value === '' ? o.v : +el.value) } });
        st.tfs = [...mb.querySelectorAll('[data-tf]')].filter(x => !x.checked).map(x => x.dataset.tf);
        if(st.fill && mb.querySelector('[data-fill]')){ st.fill.show = mb.querySelector('[data-fill]').checked; st.fill.color = C.readColor(mb.querySelector('[data-ck="f1"]')); const f2 = mb.querySelector('[data-ck="f2"]'); if(f2) st.fill.color2 = C.readColor(f2) }
        this.applyIndStyle(ind); ind.def.async ? this.fetchAsync(ind) : this.computeInd(ind, true); this.renderLegendInds() };
      mb.addEventListener('input', read); mb.addEventListener('change', read);
      mb.querySelector('#indDef').onclick = () => { Object.assign(P, D.params); Object.assign(st, this.defStyle(D)); this.applyIndStyle(ind); this.computeInd(ind, true); this.renderLegendInds(); done = true; close(); this.editInd(ind) };
      mb.querySelector('#indCancel').onclick = () => close();
      mb.querySelector('#indOk').onclick = () => { done = true; this.app.save(); close() };
    }, false, () => { if(done) return; Object.keys(P).forEach(k => delete P[k]); Object.assign(P, old.params); Object.assign(st, old.style);
      this.applyIndStyle(ind); ind.def.async ? this.fetchAsync(ind) : this.computeInd(ind, true); this.renderLegendInds() });
  }

  /* 범례 */
  /* 범례 제목: 전체 (BTCUSDT.P · 4시간 · BINANCE) / 짧게 (BTC · 4시간) / 종목만 (BTCUSDT.P) — 차트 설정 → 상태줄 */
  setTitle(){ const el = this.q('.lg-t'); if(!el) return; const f = (LC.chartStyle && LC.chartStyle.get().titleFmt) || 'full', tfn = (LC.TF.find(x=>x[0]===this.tf)||[,''])[1];
    const hl = this.market === 'hl', base = hl ? (this.sym.split(':')[1] || this.sym) : this.sym.replace(/USDT$/, ''), full = hl ? `${this.sym.split(':')[1] || this.sym} · ${tfn} · HYPERLIQUID ${(this.sym.split(':')[0] || '').toUpperCase()}` : `${this.sym}${this.market==='futures'?'.P':''} · ${tfn} · BINANCE`;
    el.textContent = f === 'short' ? `${base} · ${tfn}` : f === 'sym' ? (hl ? base : `${this.sym}${this.market==='futures'?'.P':''}`) : full }
  /* 가격 눈금 옆 + 단추: 십자선 높이에 붙어 다니고, 누르면 그 가격에 알림 선을 만들어요 (차트 설정 → 알림에서 끄기) */
  plusMove(p){ let b = this._plus; const S = LC.chartStyle ? LC.chartStyle.get() : {};
    const hide = () => { if(b && !b.matches(':hover')) b.hidden = true };   /* 단추 위로 올라가면 차트는 마우스가 나갔다고 알려도 단추는 남겨 둬요 */
    if(S.alertPlus === false || this.replay || !p || !p.point || this.app.tool !== 'cross' || (this.peek && this.peek.on)) return hide();
    let pi = 0; try{ pi = p.paneIndex != null ? p.paneIndex : 0 }catch(e){} if(pi !== 0) return hide();
    const w = this.chart.timeScale().width(), h = this.chart.panes()[0].getHeight(), y = p.point.y; if(y < 8 || y > h - 8) return hide();
    const price = this.series.coordinateToPrice(y); if(price == null || !(price > 0)) return hide();
    if(!b){ b = this._plus = document.createElement('button'); b.className = 'cv-plus'; b.type = 'button'; b.textContent = '+'; b.setAttribute('aria-label', '이 가격에 알림 만들기'); this.box.appendChild(b);
      b.addEventListener('mousedown', e => e.stopPropagation(), true); b.addEventListener('pointerdown', e => e.stopPropagation(), true); b.onmouseleave = () => { b.hidden = true };
      b.onclick = e => { e.stopPropagation(); const pr = +b.dataset.p, last = this.shown[this.shown.length - 1]; if(!(pr > 0) || !last) return;
        this.drawings.add({ type:'alert', pts:[{ t: last.time, p: pr }] }); LC.toast(`${LC.fmtN(pr, this.prec)}에 가격 알림을 걸었어요`, 'ok', 2500); b.hidden = true } }
    b.dataset.p = price; b.title = `${LC.fmtN(price, this.prec)}에 가격 알림 만들기`; b.style.left = (w - 20) + 'px'; b.style.top = (y - 9) + 'px'; b.hidden = false }
  /* 지표가 그린 작은 글자(ⓘ, 결과 R, ×)에 마우스를 올리면 설명 풍선 */
  shapeTip(p){ let el = this._stip; const hide = () => { if(el) el.hidden = true };
    let pi = 0; try{ pi = p && p.paneIndex != null ? p.paneIndex : 0 }catch(e){}
    if(!p || !p.point || this.replay || pi !== 0) return hide();
    const ts = this.chart.timeScale(), x0 = p.point.x, y0 = p.point.y; let best = null, bd = 1e9;
    for(const ind of this.inds){ if(ind.hidden || ind.tfOff) continue; const S = ind.data && ind.data._sh; if(!S) continue;
      for(const t of (S.texts || []).concat(S.marks || [])){ if(!t.tip) continue; const x = ts.timeToCoordinate(t.time); if(x == null || Math.abs(x - x0) > 12) continue; const yp = this.series.priceToCoordinate(t.price); if(yp == null) continue;
        const y = t.d != null ? yp + (t.d > 0 ? 16 : -16) : t.mid ? yp : yp + (t.up ? -13 - (t.off || 0) : 13 + (t.off || 0)), d = Math.abs(x - x0) + Math.abs(y - y0); if(Math.abs(y - y0) < 14 && d < bd){ bd = d; best = t } } }
    if(!best) return hide();
    if(!el){ el = this._stip = document.createElement('div'); el.className = 'cv-stip'; this.box.appendChild(el) }
    if(el.textContent !== best.tip) el.textContent = best.tip; el.hidden = false;
    const W = this.box.clientWidth, H = this.box.clientHeight, w = el.offsetWidth, h = el.offsetHeight;
    el.style.left = Math.max(4, x0 + 16 + w > W ? x0 - 16 - w : x0 + 16) + 'px'; el.style.top = Math.max(4, Math.min(H - h - 4, y0 + 14)) + 'px' }
  onCross(p){
    this.plusMove(p); this.shapeTip(p);
    this.hovering = !!(p && p.time);
    const b = p && p.time ? this.shown.find(x => x.time === p.time) : null;
    this.hoverBar = b; this.setLegend(b || this.shown[this.shown.length-1]);
  }
  setLegend(b){
    if(!b) return; const pr = this.prec, cls = b.close >= b.open ? 'up' : 'down', d = b.close - b.open;
    this.q('.lg-o').innerHTML = ['시','고','저','종'].map((k, i) => `<i>${k}</i><span class="num ${cls}">${LC.fmtN([b.open,b.high,b.low,b.close][i], pr)}</span>`).join('')
      + `<span class="num lg-chg ${cls}">${d>=0?'+':''}${LC.fmtN(d, pr)} (${LC.fmtPct(b.open ? d/b.open*100 : 0)})</span>`
      + `<span class="lg-v"><i>거래량</i><span class="num">${LC.fmtBig(b.volume || 0)}</span></span>`;
    this.box.querySelectorAll('.lgr').forEach(row => { const ind = this.inds.find(i => i.id === row.dataset.id); if(!ind) return;
      const vals = ind.def.series.map((s, si) => { const p = ind.style.plots[si]; if((p && !p.visible) || !(ind.data[s.key] || []).length || ind.key === 'EW') return ''; const arr = ind.data[s.key] || []; let v = null;
        for(let i = arr.length-1; i >= 0 && i >= arr.length-1500; i--) if(arr[i].time <= b.time){ if(arr[i].time === b.time || ind.def.async) v = arr[i].value; break }
        const t = v == null ? '-' : ['VOL','OBV','OI','CVD'].includes(ind.key) ? LC.fmtBig(v) : ind.def.overlay ? LC.fmtN(v, pr) : LC.fmtN(v, 2);
        return `<span style="color:${LC.color.parseColor(p ? p.color : ind.color || '#cccccc').hex}">${t}</span>` });
      row.querySelector('.vals').innerHTML = ind.hidden ? '' : vals.join('') });
  }

  /* 클릭: 리플레이 시작점 고르기 */
  onClick(p){
    if(this.replayPick && p.time){ this.replayPick = false; this.app.hint(''); const i = this.candles.findIndex(b => b.time === p.time); if(i > 5) this.replayStart(i) }
  }
  /* 알림 */
  /* 추세선·수평선 알림: 지금 시각에서 선이 지나는 가격을 구해, 가격이 그 선을 넘으면 한 번 알려요 */
  linePrice(it, t){
    const [a, b] = it.pts; if(['hline','hray'].includes(it.type)) return a.p; if(!b || b.t === a.t) return null;
    const at = k => k.p + (b.p - a.p) * (t - a.t) / (b.t - a.t);
    if(it.type === 'channel'){ const c = it.pts[2]; return c ? [at(a), at(a) + (c.p - (a.p + (b.p - a.p) * (c.t - a.t) / (b.t - a.t)))] : at(a) }
    return at(a);
  }
  checkAlerts(price){
    const prev = this.prevPrice; this.prevPrice = price; if(prev == null) return;
    let changed = false; const now = Math.floor(Date.now() / 1000);
    this.drawings.items.forEach(it => { if(!it.alarm || it.alarmFired || it.hidden) return; let lv = this.linePrice(it, now); if(lv == null) return;
      (Array.isArray(lv) ? lv : [lv]).some(l => { if(!((prev < l && price >= l) || (prev > l && price <= l))) return false;
        it.alarmFired = true; changed = true; const up = price >= l, nm = { trend:'추세선', ray:'반직선', ext:'연장선', hline:'수평선', hray:'수평 반직선', channel:'평행 채널' }[it.type] || '선';
        LC.notify(`${this.sym} ${nm} 알림`, `${nm} ${up ? '위로 돌파' : '아래로 이탈'} · 선 ${LC.fmtN(l, this.prec)} · 지금 ${LC.fmtN(price, this.prec)}`, { tag:'추세선 알림', dir: up ? 'up' : 'down', dirText: up ? '▲ 돌파' : '▼ 이탈', tone: up ? 'up' : 'down' }); return true }) });
    this.drawings.items.forEach(it => { if(it.type !== 'alert' || it.fired) return; const lv = it.pts[0].p;
      if((prev < lv && price >= lv) || (prev > lv && price <= lv)){ it.fired = true; changed = true;
        LC.notify(`${this.sym} 가격 알림`, `${LC.fmtN(lv, this.prec)} ${price >= lv ? '위로 돌파' : '아래로 이탈'} · 지금 ${LC.fmtN(price, this.prec)}`) } });
    if(changed) this.drawings.save();
  }

  /* 리플레이 */
  replayBegin(){ this.replayPick = true; this.app.hint('차트에서 리플레이를 시작할 봉을 누르세요 (Esc 취소)') }
  replayStart(i){
    this.replay = { idx:i, speed:+this.q('.cv-replay select').value, timer:null };
    this.q('.cv-replay').hidden = false; this.shown = this.candles.slice(0, i+1); this.renderAll(); this.replayLabel();
  }
  replayStep(){
    const r = this.replay; if(!r) return; if(r.idx >= this.candles.length-1){ this.replayExit(); return }
    r.idx++; const b = this.candles[r.idx]; this.shown = this.candles.slice(0, r.idx+1);
    this.series.update(this.mainLast(b)); this.inds.forEach(i => this.computeInd(i, false)); this.setLegend(b); this.replayLabel();
  }
  replayToggle(){ const r = this.replay; if(!r) return;
    if(r.timer){ clearInterval(r.timer); r.timer = null } else r.timer = setInterval(() => this.replayStep(), r.speed);
    this.q('[data-r=play]').textContent = r.timer ? '⏸' : '▶' }
  replayLabel(){ const b = this.shown[this.shown.length-1]; const d = new Date(b.time*1000);
    this.q('.rp-time').textContent = `${d.getMonth()+1}/${d.getDate()} ${LC.pad(d.getHours())}:${LC.pad(d.getMinutes())} · 남은 봉 ${this.candles.length-1-this.replay.idx}` }
  replayExit(silent){
    if(this.replayPick && this.app) this.app.hint(''); this.replayPick = false;
    if(!this.replay) return; clearInterval(this.replay.timer); this.replay = null; this.q('.cv-replay').hidden = true; this.q('[data-r=play]').textContent = '▶';
    if(!silent){ this.shown = this.candles; this.renderAll(); this.chart.timeScale().scrollToRealTime() }
  }

  tick(){ /* 1초마다 */
    this.showLat();
    const ms = LC.TFMS[this.tf], now = Date.now(); const b = this.last;
    const left = this.tf === '1w' && b ? b.time*1000 + ms - now : ms - (now % ms);
    const el = this.q('.cv-cd'); el.textContent = this.replay ? '' : cdFmt(left); this.placeCd();
  }
  /* 데이터 상태 표시: 초록 = 실시간 (지연 초), 노랑 = 예비 거래소, 회색 = 체결이 뜸함, 빨강 = 끊김 */
  showLat(){
    const el = this.q('.cv-lat'); if(!el) return; if(this.replay || this.market === 'hl' || !this.loadedSym){ el.hidden = true; return }
    if(this._skewMkt !== this.market){ this._skewMkt = this.market; LC.clockSkew(this.market).then(v => { this._skew = v }) }
    const c = this._conn || { ok:true }, age = this._lastMsg ? Date.now() - this._lastMsg : null, lag = this._lag;
    let cls, txt;
    if(!c.ok){ cls = 'bad'; txt = '끊김 · 다시 연결 중' }
    else if(c.via === 'bybit'){ cls = 'warn'; txt = '예비(바이비트) 시세' }
    else if(age == null || age > 15000){ cls = 'idle'; txt = age == null ? '체결 기다리는 중' : `최근 체결 ${Math.round(age/1000)}초 전` }
    else { cls = lag != null && lag > 1500 ? 'warn' : 'ok'; txt = `실시간 · 지연 ${lag == null ? '-' : lag < 1000 ? (Math.max(0, lag)/1000).toFixed(2) : (lag/1000).toFixed(1)}초` }
    el.hidden = false; el.className = 'cv-lat ' + cls; el.querySelector('span').textContent = txt;
    el.title = '거래소가 체결한 순간부터 이 화면에 뜨기까지 걸린 시간이에요. 1.5초가 넘으면 노란색, 연결이 끊기면 빨간색으로 바뀌어요.';
  }
  /* 남은 시간 이름표: 오른쪽 가격 눈금의 현재가 이름표 바로 아래, 같은 색으로 붙여요 */
  placeCd(){
    const el = this.q('.cv-cd'), b = this.shown[this.shown.length-1]; if(!el || !b || this.replay){ if(el) el.hidden = true; return }
    let y = null, w = 0, H = 0; try{ y = this.series.priceToCoordinate(b.close); w = this.chart.priceScale('right').width(); H = this.chart.panes()[0].getHeight() }catch(e){}
    if(y == null || !w || y < 0 || y > H - 8){ el.hidden = true; return }
    const S = LC.chartStyle.get(); if(!S.lastLabel){ el.hidden = true; return } el.hidden = false;
    el.style.background = b.close >= b.open ? S.borderUp : S.borderDown; el.style.width = w + 'px'; el.style.top = Math.round(y + 9) + 'px';
  }
  setLog(on){ this.log = on; this.chart.priceScale('right').applyOptions({ mode: on ? L.PriceScaleMode.Logarithmic : L.PriceScaleMode.Normal }) }
  setPercent(on){ this.chart.priceScale('right').applyOptions({ mode: on ? L.PriceScaleMode.Percentage : L.PriceScaleMode.Normal }) }
  snapCanvas(){
    const c = this.chart.takeScreenshot(); const ctx = c.getContext('2d');
    ctx.drawImage(this.drawings.cv, 0, 0, this.drawings.cv.width, this.drawings.cv.height, 0, 0, c.width, c.height);
    ctx.font = '600 14px  "Noto Sans KR", sans-serif'; ctx.fillStyle = '#e6e8ec'; ctx.fillText(this.q('.lg-t').textContent, 12, 22);
    return c;
  }
  screenshot(){
    const c = this.snapCanvas();
    const d = new Date(); LC.download(`${this.sym}_${this.tf}_${d.getFullYear()}${LC.pad(d.getMonth()+1)}${LC.pad(d.getDate())}_${LC.pad(d.getHours())}${LC.pad(d.getMinutes())}.png`, c.toDataURL('image/png'));
  }
}
LC.ChartView = ChartView;
})();

;
/* js/assets.js */
/* 종목 아이콘·이름·시가총액. 코인은 코인게코 상위 500개(12시간 보관), 주식은 공개 로고 주소, 그 밖엔 글자 동그라미 */
(() => {
const BAD = new Set();   /* 못 불러온 아이콘 주소 */
const { esc, store } = LC;
const KR = { SAMSUNG:['삼성전자','005930.KS'], SKHYNIX:['SK하이닉스','000660.KS'], HYUNDAI:['현대차','005380.KS'], SAMSUNGEM:['삼성전기','009150.KS'], HANMI:['한미반도체','042700.KS'],
  LGELECTRONICS:['LG전자','066570.KS'], NAVER:['네이버','035420.KS'], KODEX200:['KODEX 200','069500.KS'] };
const HK = { HK0700:['텐센트','0700.HK'], TENCENT:['텐센트','0700.HK'], HK1810:['샤오미','1810.HK'], BYD:['BYD','1211.HK'], MEITUAN:['메이퇀','3690.HK'], KUAISHOU:['콰이쇼우','1024.HK'],
  POPMART:['팝마트','9992.HK'], HK0992:['레노버','0992.HK'], HK0625:['','0625.HK'], MINIMAX:['MiniMax',''], ZHIPU:['Zhipu AI',''], GIGADEV:['GigaDevice',''], ZHONGJI:['중지쉬촹',''],
  CSOPSKHYNIX2L:['SK하이닉스 2배',''], CSOPSAMSUNG2L:['삼성전자 2배',''], CXMT:['CXMT',''], UNITREE:['유니트리',''] };
const CMD = { XAU:['금','#d4a72c'], XAG:['은','#aeb6c2'], XPT:['백금','#9fb3c8'], XPD:['팔라듐','#c0a88a'], COPPER:['구리','#c46a3a'], CL:['WTI 원유','#5a6270'], BZ:['브렌트유','#4d5866'],
  NATGAS:['천연가스','#3f8fd6'], USDBRL:['달러/헤알','#2f9e6b'] };
const US = { KORU:'한국 3배 ETF', SMH:'반도체 ETF', SOXX:'반도체 ETF', XLE:'에너지 ETF', GDX:'금광 ETF', IBIT:'비트코인 ETF', TLT:'미 장기채 ETF', UVXY:'VIX 1.5배', NVDL:'엔비디아 2배', TSLL:'테슬라 2배', SPY:'S&P 500 ETF', QQQ:'나스닥 100 ETF', IWM:'러셀 2000 ETF', EWY:'한국 ETF', EWJ:'일본 ETF', EWT:'대만 ETF', EWZ:'브라질 ETF', SOXL:'반도체 3배', SOXS:'반도체 -3배', TQQQ:'나스닥 3배', SQQQ:'나스닥 -3배',
  TSLA:'Tesla', NVDA:'NVIDIA', AAPL:'Apple', MSFT:'Microsoft', AMZN:'Amazon', GOOGL:'Alphabet', META:'Meta', AMD:'AMD', INTC:'Intel', MSTR:'Strategy', COIN:'Coinbase', HOOD:'Robinhood', PLTR:'Palantir',
  TSM:'TSMC', MU:'Micron', AVGO:'Broadcom', NFLX:'Netflix', ORCL:'Oracle', CRCL:'Circle', BABA:'Alibaba', QCOM:'Qualcomm', ASML:'ASML', ARM:'Arm', UBER:'Uber', DIS:'Disney', JPM:'JPMorgan', WMT:'Walmart', LLY:'Eli Lilly' };
/* 하이퍼리퀴드 이름 → 바이낸스 쪽 이름 (같은 종목 묶기) */
const ALIAS = { GOLD:'XAU', SILVER:'XAG', PLATINUM:'XPT', PALLADIUM:'XPD', WTI:'CL', OIL:'CL', USOIL:'CL', BRENTOIL:'BZ', GAS:'NATGAS', SMSN:'SAMSUNG', SKHX:'SKHYNIX', XIAOMI:'HK1810',
  USA500:'SP500', US500:'SP500', USA100:'XYZ100', USTECH:'XYZ100', JPN225:'JP225' };
const HL_CMD = new Set(['XAU','XAG','XPT','XPD','COPPER','CL','BZ','NATGAS','URANIUM','ALUMINIUM','CORN','WHEAT','SOY','TTF','HO','GOLDJM','SILVERJM','USENERGY','GLDMINE']);
const HL_FX = new Set(['JPY','EUR','GBP','KRW','DXY','USDBRL']);
const HL_IDX = new Set(['XYZ100','SP500','SMALL2000','JP225','NIFTY','IBOV','VIX','VOL','MAG7','SEMIS','SEMI','TOTAL2','OTHERS','BTCD','USBOND','10Y','2Y','30Y','ROBOT','INFOTECH','NUCLEAR','DEFENSE','ENERGY','BIOTECH']);
const ETF = new Set(['SPY','QQQ','IWM','DIA','SOXL','SOXS','TQQQ','SQQQ','KORU','NVDL','TSLL','AMDL','MSTU','TZA','TMF','TBT','UVXY','SMH','SOXX','XLE','XBI','GDX','URNM','IGV','EWY','EWJ','EWT','EWZ','EWZS','KWEB','ARTY','BITO','IBIT','MAGS','SKUU','SKDD','MUU','TLT','STXX','SNXX','CSOPSKHYNIX2L','CSOPSAMSUNG2L']);
const HL_KR = new Set(['SAMSUNG','SKHYNIX','HYUNDAI','KR200']);
const HL_ASIA = new Set(['HK1810','TENCENT','CATL','CXMT','UNITREE','MINIMAX','ZHIPU','GIGADEV','CAMBRICON','INNOLIGHT','AMEC','YMTC','SOFTBANK','KIOXIA','IBIDEN','RELIANCE','JIO','SHEIN','UMC']);
CMD.GOLD = CMD.XAU; Object.assign(CMD, { URANIUM:['우라늄','#7bb661'], ALUMINIUM:['알루미늄','#9aa4b2'], CORN:['옥수수','#e3b23c'], WHEAT:['밀','#d9a85b'], SOY:['대두','#b59a5a'], TTF:['유럽 가스','#3f8fd6'], HO:['난방유','#6b7280'],
  JPY:['엔/달러','#f0616d'], EUR:['유로/달러','#5b9cf6'], GBP:['파운드/달러','#c38bff'], KRW:['원/달러','#5b9cf6'], DXY:['달러 인덱스','#2f9e6b'] });
Object.assign(US, { SP500:'S&P 500 지수', XYZ100:'나스닥 100 지수', SMALL2000:'러셀 2000', JP225:'닛케이 225', NIFTY:'인도 니프티 50', IBOV:'브라질 보베스파', VIX:'VIX 변동성', KR200:'코스피 200' });
KR.KR200 = ['코스피 200','']; HK.SOFTBANK = ['소프트뱅크','9984.T']; HK.KIOXIA = ['키옥시아','285A.T']; HK.CATL = ['CATL','300750.SZ']; HK.RELIANCE = ['릴라이언스','RELIANCE.NS'];
const COL = ['#f0b90b','#5b9cf6','#26c6a0','#e05bd6','#ff9f43','#2ec4b6','#c38bff','#f0616d'];
const hash = s => { let h = 0; for(const ch of s) h = (h*31 + ch.charCodeAt(0)) | 0; return Math.abs(h) };

const A = LC.assets = {
  cg: store.get('cgMeta', null),
  base(sym){ return sym.includes(':') ? sym.split(':')[1] : sym.replace(/USDT$|USDC$|USD1$/, '') },
  /* 같은 종목끼리 묶는 열쇠 */
  key(sym){ const b = this.base(sym); return ALIAS[b] || b },
  coinBase(sym){ return this.base(sym).replace(/^1000000|^1000|^1M/, '') },
  kind(sym, market){ const i = LC.app && LC.app.info[market || 'futures'] && LC.app.info[market || 'futures'][sym]; return i && i.ut ? i.ut : 'COIN' },
  group(sym, market){
    if(market === 'hl'){ const k = this.key(sym); return HL_CMD.has(k) ? 'cmd' : HL_FX.has(k) ? 'fx' : (HL_IDX.has(k) || ETF.has(k)) ? 'idx' : HL_KR.has(k) ? 'kr' : HL_ASIA.has(k) || HK[k] ? 'hk' : 'us' }
    const k = market === 'spot' ? 'COIN' : this.kind(sym, 'futures');
    if(/EQUITY$/.test(k) && ETF.has(this.base(sym))) return 'idx';
    return k === 'EQUITY' || k === 'PREMARKET' ? 'us' : k === 'KR_EQUITY' ? 'kr' : (k === 'HK_EQUITY' || k === 'CN_EQUITY') ? 'hk' : k === 'COMMODITY' ? 'cmd' : k === 'FX' ? 'fx' : 'coin' },
  async load(){
    if(this.cg && Date.now() - this.cg.at < 12*36e5) return;
    try{ const pages = await Promise.all([1, 2].map(p => LC.getJSON(`https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=${p}`)));
      const m = {}; pages.flat().forEach(c => { const k = c.symbol.toUpperCase(); if(!m[k]) m[k] = [c.name, (c.image || '').replace('/large/', '/small/'), c.market_cap || 0] });
      this.cg = { at:Date.now(), m }; store.set('cgMeta', this.cg); LC.bus && LC.bus.emit('assets') }catch(e){}
  },
  /* [이름, 시총] */
  info(sym, market){ const g = this.group(sym, market), b = this.key(sym);
    if(g === 'kr') return [(KR[b] || [b])[0], null]; if(g === 'hk') return [(HK[b] || [b])[0] || b, null];
    if(g === 'cmd' || g === 'fx') return [(CMD[b] || [b])[0], null]; if(g === 'us' || g === 'idx') return [US[b] || b, null];
    const c = this.cg && this.cg.m[this.coinBase(sym)]; return c ? [c[0], c[2]] : [this.coinBase(sym), null] },
  icon(sym, market, size){ const g = this.group(sym, market), b = this.key(sym), cb = this.coinBase(sym), sz = size || 24;
    const letter = (t, col) => `<span class="aic" style="width:${sz}px;height:${sz}px;background:${col || COL[hash(b) % COL.length]};font-size:${Math.round(sz*.42)}px">${esc(t)}</span>`;
    let srcs = [];
    if(g === 'coin'){ const c = this.cg && this.cg.m[cb]; if(c && c[1]) srcs.push(c[1]); srcs.push(`https://static.okx.com/cdn/oksupport/asset/currency/icon/${cb.toLowerCase()}.png`) }
    else if(g === 'us' && !/^(XYZ100|SP500)$/.test(b)) srcs.push(`https://financialmodelingprep.com/image-stock/${b === 'BRKB' ? 'BRK-B' : b}.png`);
    else if(g === 'kr' && KR[b]) srcs.push(`https://financialmodelingprep.com/image-stock/${KR[b][1]}.png`);
    else if(g === 'hk' && HK[b] && HK[b][1]) srcs.push(`https://financialmodelingprep.com/image-stock/${HK[b][1]}.png`);
    const fb = g === 'cmd' || g === 'fx' ? letter((CMD[b] || [b])[0].slice(0, 1), (CMD[b] || [])[1]) : g === 'idx' ? letter('지', '#5b6b82') : letter((g === 'kr' ? (KR[b] || [b])[0] : b).slice(0, 1));
    srcs = srcs.filter(u => !BAD.has(u)); if(!srcs.length) return fb;
    return `<span class="aicw" style="width:${sz}px;height:${sz}px"><img class="aimg" src="${esc(srcs[0])}" data-alt="${esc(srcs.slice(1).join('|'))}" decoding="async" alt="" width="${sz}" height="${sz}">${fb.replace('class="aic"', 'class="aic bk"')}</span>` }
};
/* 그림이 안 열리면 다음 주소, 다 안 되면 뒤에 깔린 글자 동그라미가 보여요 */
document.addEventListener('error', e => { const i = e.target; if(!i.classList || !i.classList.contains('aimg')) return; BAD.add(i.getAttribute('src')); const alt = (i.dataset.alt || '').split('|').filter(u => u && !BAD.has(u));
  if(alt.length){ i.dataset.alt = alt.slice(1).join('|'); i.src = alt[0] } else i.remove() }, true);
A.load();
})();

;
/* js/session.js */
/* 주식·원자재 장 상태: 실제 거래소 시간 기준 (공휴일은 빼고 요일·시간만 봐요) */
(() => {
const ZONES = {
  us:{ tz:'America/New_York', name:'미국', open:[[570,960]], pre:[240,570], post:[960,1200] },
  kr:{ tz:'Asia/Seoul', name:'한국', open:[[540,930]] },
  hk:{ tz:'Asia/Hong_Kong', name:'홍콩', open:[[570,720],[780,960]] },
  cn:{ tz:'Asia/Shanghai', name:'중국', open:[[570,690],[780,900]] },
  jp:{ tz:'Asia/Tokyo', name:'일본', open:[[540,690],[750,930]] },
  in:{ tz:'Asia/Kolkata', name:'인도', open:[[555,930]] },
  br:{ tz:'America/Sao_Paulo', name:'브라질', open:[[600,1015]] }
};
/* 휴장일 (2026~2027년, 각 거래소 날짜) */
const HOL = { us:'2026-01-01 2026-01-19 2026-02-16 2026-04-03 2026-05-25 2026-06-19 2026-07-03 2026-09-07 2026-11-26 2026-12-25 2027-01-01 2027-01-18 2027-02-15 2027-03-26 2027-05-31 2027-06-18 2027-07-05 2027-09-06 2027-11-25 2027-12-24',
  kr:'2026-01-01 2026-02-16 2026-02-17 2026-02-18 2026-03-02 2026-05-01 2026-05-05 2026-05-25 2026-06-03 2026-08-17 2026-09-24 2026-09-25 2026-10-05 2026-10-09 2026-12-25 2026-12-31 2027-01-01 2027-02-08 2027-02-09 2027-03-01 2027-05-05 2027-05-13 2027-08-16 2027-09-14 2027-09-15 2027-09-16 2027-10-04 2027-10-11 2027-12-27 2027-12-31' };
const ymd = tz => new Intl.DateTimeFormat('en-CA', { timeZone:tz, year:'numeric', month:'2-digit', day:'2-digit' }).format(new Date());
const JP = new Set(['SOFTBANK','KIOXIA','IBIDEN','JP225','SONY']), CN = new Set(['CATL','CXMT','UNITREE','CAMBRICON','INNOLIGHT','AMEC','YMTC','ZHONGJI']), IN = new Set(['NIFTY','RELIANCE','JIO']);
const now = tz => { const p = new Intl.DateTimeFormat('en-US', { timeZone:tz, weekday:'short', hour:'2-digit', minute:'2-digit', hour12:false }).formatToParts(new Date());
  const g = t => (p.find(x => x.type === t) || {}).value; return { wd:g('weekday'), m:(+g('hour') % 24)*60 + +g('minute') } };
const zoneOf = (sym, market) => { const A = LC.assets, g = A.group(sym, market), k = A.key(sym);
  if(g === 'coin') return null; if(g === 'cmd' || g === 'fx') return g;
  if(JP.has(k)) return 'jp'; if(CN.has(k)) return 'cn'; if(IN.has(k)) return 'in'; if(k === 'IBOV') return 'br';
  if(g === 'kr') return 'kr'; if(g === 'hk') return 'hk'; return 'us' };
LC.session = {
  /* [글자, 종류(open/pre/closed), 설명] 또는 null(코인) */
  of(sym, market){ const z = zoneOf(sym, market); if(!z) return null;
    if(z === 'cmd' || z === 'fx'){ /* 선물·외환: 뉴욕 기준 일 18시 ~ 금 17시, 매일 17~18시 쉼 */
      const t = now('America/New_York'), wk = t.wd === 'Sat' || (t.wd === 'Sun' && t.m < 1080) || (t.wd === 'Fri' && t.m >= 1020);
      if(wk) return ['장 마감', 'closed', '주말 휴장 (뉴욕 일요일 18시 재개)']; if(t.m >= 1020 && t.m < 1080) return ['쉬는 시간', 'closed', '매일 뉴욕 17~18시는 쉬어요'];
      return ['장 중', 'open', z === 'fx' ? '외환 시장 거래 중' : '원자재 선물 거래 중'] }
    const Z = ZONES[z], t = now(Z.tz); if(t.wd === 'Sat' || t.wd === 'Sun') return ['장 마감', 'closed', `${Z.name} 주말 휴장`];
    if(HOL[z] && HOL[z].includes(ymd(Z.tz))) return ['휴장', 'closed', `${Z.name} 증시 휴일`];
    if(Z.open.some(([a, b]) => t.m >= a && t.m < b)) return ['장 중', 'open', `${Z.name} 정규장 거래 중`];
    if(Z.pre && t.m >= Z.pre[0] && t.m < Z.pre[1]) return ['프리마켓', 'pre', '미국 정규장 전 (뉴욕 4:00~9:30)'];
    if(Z.post && t.m >= Z.post[0] && t.m < Z.post[1]) return ['애프터마켓', 'pre', '미국 정규장 뒤 (뉴욕 16:00~20:00)'];
    if(Z.open.length > 1 && t.m >= Z.open[0][1] && t.m < Z.open[1][0]) return ['점심 휴장', 'closed', `${Z.name} 점심 쉬는 시간`];
    return ['장 마감', 'closed', `${Z.name} 정규장 밖 · 선물은 계속 거래돼서 실제 주가와 다를 수 있어요`] },
  badge(sym, market){ const s = this.of(sym, market); return s ? `<span class="mk-b ${s[1]}" title="${LC.esc(s[2])}"><i></i>${s[0]}</span>` : '' }
};
})();

;
/* js/panel-list.js */
/* 오른쪽 창: 종목 목록(즐겨찾기·전체) */
(() => {
const { esc, store } = LC;
const cap = v => { const f = (x, u) => (x >= 100 ? Math.round(x) : x >= 10 ? x.toFixed(1) : x.toFixed(2)) + u; return v >= 1e12 ? f(v/1e12, 'T') : v >= 1e9 ? f(v/1e9, 'B') : v >= 1e6 ? f(v/1e6, 'M') : v >= 1e3 ? f(v/1e3, 'K') : String(Math.round(v)) };
const P = {
  id:'list', label:'목록', tab:'fav', market:null, ws:null, sortKey:'q', sortDir:-1, col4:store.get('lsCol4', 'cap'), lastFl:{}, CH:60, nShow:60,
  mount(el, app){
    this.el = el; this.app = app; this.top = store.get('lsTop', 'fav'); this.cat = store.get('lsCat', 'coin'); this.sub = store.get('lsSub', {});
    Object.assign(this, { favKey:'', favDir:-1 }, store.get('lsFavSort', {}));
    if(store.get('lsSort2', null) == null){ this.sortKey = 'q'; this.sortDir = -1 } else Object.assign(this, store.get('lsSort2'));
    el.innerHTML = `<div class="ls-top"><div class="ls-tabs"><button data-top="fav">내 목록</button><button data-top="all">전체 종목</button></div><span class="ls-n num"></span></div>
      <div class="ls-cats"></div><div class="ls-subs"></div>
      <div class="search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/></svg><input id="q" placeholder="종목 찾기" autocomplete="off" aria-label="종목 찾기"></div>
      <div class="lhead"></div>
      <div class="list"></div><div class="lgrip" title="끌어서 높이 조절"></div><div class="detail"></div>`;
    const det = el.querySelector('.detail'), grip = el.querySelector('.lgrip'); det.style.height = store.get('detailH', 300) + 'px';
    grip.onmousedown = e => { e.preventDefault(); const y0 = e.clientY, h0 = det.offsetHeight; let h = h0;
      const mv = ev => { h = Math.max(120, Math.min(el.offsetHeight - 160, h0 + y0 - ev.clientY)); det.style.height = h + 'px' };
      const up = () => { store.set('detailH', h); document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up) };
      document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up) };
    setInterval(() => { if(!this.el.hidden) this.detail() }, 1000);
    setInterval(() => { if(!document.hidden) this.loadOI() }, 30000);
    this.list = el.querySelector('.list');
    el.querySelector('.ls-tabs').onclick = e => { const b = e.target.closest('[data-top]'); if(!b) return; this.top = b.dataset.top; store.set('lsTop', this.top); this.render() };
    el.querySelector('.ls-cats').onclick = e => { const b = e.target.closest('[data-cat]'); if(!b) return; this.cat = b.dataset.cat; store.set('lsCat', this.cat); this.fixMarket(); this.render() };
    el.querySelector('.ls-subs').onclick = e => { const b = e.target.closest('[data-sub]'); if(!b) return; this.sub[this.cat] = b.dataset.sub; store.set('lsSub', this.sub); this.fixMarket(); this.render() };
    el.querySelector('#q').oninput = () => this.render();
    el.querySelector('.lhead').onclick = e => { if(e.target.closest('[data-col4]')){ this.col4 = this.col4 === 'spark' ? 'cap' : 'spark'; store.set('lsCol4', this.col4); this.render(); return }
      const d = e.target.closest('[data-s]'); if(!d) return;
      const k = d.dataset.s, d0 = k === 's' ? 1 : -1;
      if(this.top === 'fav' && !(this.el.querySelector('#q').value || '').trim()){
        if(this.favKey !== k){ this.favKey = k; this.favDir = d0 } else if(this.favDir === d0) this.favDir = -d0; else this.favKey = '';
        store.set('lsFavSort', { favKey:this.favKey, favDir:this.favDir }); this.render(); return }
      if(this.sortKey === k) this.sortDir *= -1; else { this.sortKey = k; this.sortDir = d0 } store.set('lsSort2', { sortKey:this.sortKey, sortDir:this.sortDir }); this.render() };
    this.list.onclick = e => {
      if(e.target.closest('.ls-more')){ this.showThin = !this.showThin; this.render(); return }
      const st = e.target.closest('[data-star]');
      if(st){ const r = st.closest('.wrow'), m = r.dataset.m, sy = r.dataset.s, f = this.favs(m); store.set('favs_'+m, f.includes(sy) ? f.filter(x => x !== sy) : [...f, sy]);
        if(f.includes(sy)) ['futures','spot'].forEach(k => { const o = store.get('lsFavOrd_' + k, null); if(o && o.includes(m + '|' + sy)) store.set('lsFavOrd_' + k, o.filter(x => x !== m + '|' + sy)) }); this.render(); return }
      const r = e.target.closest('.wrow'); if(r) app.openSymbol(r.dataset.s, r.dataset.m);
    };
    this.dragInit();
    this.list.onscroll = () => { this.scrolled = Date.now(); const L = this.list, all = this.rowsAll || [];
      if(this.nShow < all.length && L.scrollTop + L.clientHeight > L.scrollHeight - 400){ const from = this.nShow; this.nShow = Math.min(all.length, from + this.CH);
        const html = all.slice(from, this.nShow).map(([x, m]) => this.row(x, m)).join(''), mb = L.querySelector('.ls-more');
        mb ? mb.insertAdjacentHTML('beforebegin', html) : L.insertAdjacentHTML('beforeend', html); if(this.col4 === 'spark') this.sparkWatch() } };
    LC.bus.on('assets', () => this.render()); LC.bus.on('info', () => this.render());
    LC.bus.on('netCool', ({ until }) => { if(!this.el.hidden) this.render(); clearTimeout(this._coolT); this._coolT = setTimeout(() => { if(!this.el.hidden) this.render() }, Math.max(1000, until - Date.now() + 1500)) });
    LC.bus.on('hlTick', () => { if(!this.el.hidden && (this.top === 'fav' || this.cat !== 'coin') && (!this.scrolled || Date.now() - this.scrolled > 1500)) this.render() });
  },
  CATS: [['coin','코인',[['futures','선물'],['spot','현물']]], ['stock','주식',[['us','미국'],['kr','한국'],['hk','아시아'],['idx','지수·ETF']]], ['cmd','원자재·외환',[['cmd','원자재'],['fx','외환']]]],
  THIN: 3e5,   /* 하루 거래대금이 이보다 적으면 접어 둬요 */
  subOf(c){ const C = this.CATS.find(x => x[0] === c); return this.sub[c] || C[2][0][0] },
  /* 주식·원자재는 바이낸스 선물에만 있어요 */
  fixMarket(){ if(this.top !== 'fav' && this.cat !== 'coin') LC.hlm.start(); if(this.top !== 'all') return; const want = this.cat === 'coin' ? this.subOf('coin') : 'futures'; if(want !== this.market) this.onMarket(want) },
  favs(m){ m = m || this.market; return store.get('favs_' + m, m === 'hl' ? [] : ['BTCUSDT','ETHUSDT','SOLUSDT','XRPUSDT','DOGEUSDT','BNBUSDT']) },
  onSymbol(v){ if(v.market !== this.market && v.market !== 'hl') this.onMarket(v.market); else this.markSel(); if(v.market === 'hl') LC.hlm.start(); this.oi = null; this.loadOI(); this.detail() },
  async loadOI(){ const v = this.app.v; if(!v || v.market !== 'futures' || this.el.hidden) return;
    try{ const d = await LC.getJSON(`${LC.EP.futures.rest}/openInterest?symbol=${v.sym}`); if(v.sym === d.symbol) this.oi = { sym:v.sym, q:+d.openInterest } }catch(e){} },
  /* 아래쪽 종목 상세 */
  detail(){
    const v = this.app.v, el = this.el.querySelector('.detail'); if(!v || !el) return;
    const t = (this.app.tickers[v.market] || {})[v.sym] || {}, last = v.last ? v.last.close : t.c, pr = v.prec, P = t.P || 0, cls = P >= 0 ? 'up' : 'down';
    const chg = last && t.P != null ? last - last/(1 + P/100) : null, f = this.app.fund && this.app.fund.sym === v.sym ? this.app.fund : null;
    const hl = LC.hl && LC.hl.ready ? LC.hl.positions(v.sym.replace(/USDT$/, '').replace(/^1000/, 'k')) : [], lv = hl.filter(p => p.szi > 0).reduce((s, p) => s + p.val, 0), sv = hl.filter(p => p.szi < 0).reduce((s, p) => s + p.val, 0);
    const kv = (k, val) => `<div class="dk"><span>${k}</span><b class="num">${val}</b></div>`;
    el.innerHTML = `<div class="d-h">${LC.assets.icon(v.sym, v.market, 26)}<b>${esc(LC.assets.base(v.sym))}</b><span class="dim">${esc(LC.assets.info(v.sym, v.market)[0])}</span><span class="dim" style="margin-left:auto;font-size:11px">${v.market === 'hl' ? '무기한 · 하이퍼리퀴드 ' + esc((v.sym.split(':')[0] || '').toUpperCase()) : v.market === 'futures' ? 'USDT 무기한 · 바이낸스' : 'USDT 현물 · 바이낸스'}</span></div>
      <div class="d-p"><span class="num big ${cls}">${last ? LC.fmtN(last, pr) : '-'}</span><span class="dim">USDT</span><span class="num ${cls}">${chg != null ? (chg >= 0 ? '+' : '') + LC.fmtN(chg, pr) : ''}</span><span class="num ${cls}">${t.P != null ? LC.fmtChg(P) : ''}</span></div>
      <div class="d-live"><i class="dotl"></i>${v.kws ? '실시간' : '연결 중'}</div>
      <div class="d-grid">${kv('24h 고가', t.h ? LC.fmtN(t.h, pr) : '-')}${kv('24h 저가', t.l ? LC.fmtN(t.l, pr) : '-')}${kv('24h 거래대금', t.q ? LC.fmtBig(t.q) : '-')}
        ${v.market === 'futures' ? kv('펀딩비', f ? `<span class="${f.rate >= 0 ? 'up' : 'down'}">${(f.rate*100).toFixed(4)}%</span>` : '-') + kv('다음 펀딩', f ? LC.fmtDur(Math.max(0, f.next - Date.now())) : '-')
          + kv('미결제약정', this.oi && this.oi.sym === v.sym && last ? '$' + LC.fmtBig(this.oi.q * last) : '-') + kv('마크 가격', f ? LC.fmtN(f.mark, pr) : '-') : ''}
        ${hl.length ? kv('HL 고래 롱', '<span class="up">$' + LC.fmtBig(lv) + '</span>') + kv('HL 고래 숏', '<span class="down">$' + LC.fmtBig(sv) + '</span>') : ''}</div>`;
  },
  async onMarket(m){
    if(this.market === m || m === 'hl') return; this.market = m; this.ws && this.ws.close();
    const T = this.app.tickers[m] = {};
    /* 실시간 연결(1초마다 바뀐 종목)을 먼저 열어서 값을 고쳐요. 처음 목록을 못 받았어도(거래소가 잠깐 막는 등) 여기서 종목을 채워서 "-"로 남지 않게 해요 */
    this.ws = LC.openWS(`${LC.EP[m].ws}/!miniTicker@arr`, arr => {
      if(!Array.isArray(arr) || this.market !== m) return; const ch = [], inf = m === 'futures' ? this.app.info.futures : null; let add = 0;
      arr.forEach(r => { let t = T[r.s]; const nc = +r.c, o = +r.o;
        if(!t){ if(!/USDT$/.test(r.s) || !(+r.q > 0) || (inf && !inf[r.s])) return; T[r.s] = { c:nc, P: o ? (nc-o)/o*100 : 0, q:+r.q, h:+r.h, l:+r.l }; add++; return }
        const dir = nc > t.c ? 1 : nc < t.c ? -1 : 0;
        Object.assign(t, { c:nc, P: o ? (nc-o)/o*100 : 0, q:+r.q, h:+r.h, l:+r.l }); if(dir) ch.push([r.s, dir]) });
      LC.bus && LC.bus.emit('tickers', {market:m, arr});
      if(add && !this._addT) this._addT = setTimeout(() => { this._addT = 0; if(this.market === m){ this.render(); this.app.updateHeader() } }, 800);
      this.patch(ch);
    });
    try{ const rows = await LC.getJSON(`${LC.EP[m].rest}/ticker/24hr`);
      rows.forEach(r => { if(r.symbol.endsWith('USDT') && +r.quoteVolume > 0) T[r.symbol] = { c:+r.lastPrice, P:+r.priceChangePercent, q:+r.quoteVolume, h:+r.highPrice, l:+r.lowPrice } }) }catch(e){}
    const fut = async () => { if(m !== 'futures') return; for(let i = 0; i < 20 && !this.app.info.futures && Object.keys(T).length && !LC.netCool(); i++) await new Promise(r => setTimeout(r, 300));
      const inf = this.app.info.futures; if(inf) Object.keys(T).forEach(k => { if(!inf[k]) delete T[k] }) };
    await fut(); this.render(); this.app.updateHeader();
  },
  /* 내 목록 줄: 기본은 담은 순서. 머리줄을 누르면 그 기준으로 정렬하고, 같은 칸을 세 번째 누르면 다시 내 순서로 (휴대폰 아래 줄 종목 넘기기도 이 순서를 써요) */
  favRows(mk){ mk = mk || this.market || 'futures';
    const L = this.favs(mk).map(s => [s, mk]).concat(mk === 'futures' ? this.favs('hl').map(s => [s, 'hl']) : []); if(this.favKey) return this.sortL(L, this.favKey, this.favDir);
    /* 꾹 눌러 옮긴 순서 (하이퍼리퀴드 종목과 섞인 순서까지). 새로 담은 종목은 맨 뒤에 붙어요 */
    const ord = store.get('lsFavOrd_' + mk, null); if(!ord || !ord.length) return L; const ix = new Map(ord.map((k, i) => [k, i]));
    return L.map((x, i) => [x, ix.has(x[1] + '|' + x[0]) ? ix.get(x[1] + '|' + x[0]) : 1e6 + i]).sort((a, b) => a[1] - b[1]).map(a => a[0]) },
  /* 보여 줄 줄: [종목, 시장] */
  syms(){
    const A = LC.assets, TK = this.app.tickers, q = (this.el.querySelector('#q').value || '').trim().toUpperCase(), mk = this.market;
    const T = TK[mk] || {}, H = TK.hl || {};
    let L; this.thinN = 0;
    /* 내 목록: 기본은 담은 순서. 머리줄을 누르면 그 기준으로 정렬하고, 같은 칸을 세 번째 누르면 다시 내 순서로 */
    if(this.top === 'fav' && !q) return this.favRows(mk);
    if(this.cat === 'coin' && !q) L = Object.keys(T).filter(k => A.group(k, mk) === 'coin').map(k => [k, mk]);
    else {
      /* 주식·원자재: 바이낸스 선물과 하이퍼리퀴드를 합치고, 같은 종목은 거래가 더 많은 곳 하나만 */
      const want = this.subOf(this.cat), best = {};
      const add = (k, m, t) => { if(!t || !t.c) return; const g = A.group(k, m); if(!q && g !== want) return; if(q && g === 'coin' && m === 'hl') return;
        const id = g + ':' + A.key(k); if(!best[id] || (t.q || 0) > best[id][2]) best[id] = [k, m, t.q || 0] };
      if(q){ Object.keys(T).forEach(k => { const nm = (A.info(k, mk)[0] || '').toUpperCase(); if(k.includes(q) || nm.includes(q)) add(k, mk, T[k]) }) }
      else Object.keys(TK.futures || {}).forEach(k => add(k, 'futures', TK.futures[k]));
      Object.keys(H).forEach(k => { if(q){ const nm = (A.info(k, 'hl')[0] || '').toUpperCase(); if(!k.toUpperCase().includes(q) && !nm.includes(q)) return } add(k, 'hl', H[k]) });
      L = Object.values(best).map(x => [x[0], x[1]]);
      if(!q && !this.showThin){ const n = L.length; L = L.filter(([k, m]) => ((TK[m][k] || {}).q || 0) >= this.THIN); this.thinN = n - L.length }
      if(this.sortKey === 'm' && this.cat !== 'coin'){ this.sortKey = 'q' }
    }
    return this.sortL(L, this.sortKey, this.sortDir).slice(0, 400);
  },
  sortL(L, k, d){
    const A = LC.assets, TK = this.app.tickers, mc = x => A.info(x[0], x[1])[1] || ((TK[x[1]] || {})[x[0]] || {}).q || 0, tv = x => ((TK[x[1]] || {})[x[0]] || {});
    return L.slice().sort((a, b) => k === 's' ? d*(A.base(a[0]).localeCompare(A.base(b[0]))) : k === 'm' ? d*(mc(a) - mc(b)) : d*((tv(a)[k] || 0) - (tv(b)[k] || 0)));
  },
  row(s, m){
    const t = (this.app.tickers[m] || {})[s] || {}, fav = this.favs(m).includes(s), cls = (t.P||0) >= 0 ? 'up' : 'down', A = LC.assets, [nm, mc] = A.info(s, m);
    const ex = m === 'hl' ? LC.hlm.label(s) : m === 'futures' ? 'BINANCE' : 'BINANCE 현물', g = A.group(s, m), main = g === 'kr' || g === 'cmd' || g === 'fx' ? nm : A.base(s), sub2 = g === 'kr' || g === 'cmd' || g === 'fx' ? A.base(s) : nm;
    return `<div class="wrow ${this.app.v && s === this.app.v.sym ? 'sel' : ''}" data-s="${esc(s)}" data-m="${m}"><button class="star ${fav?'on':''}" data-star="1" aria-label="즐겨찾기">${fav ? '★' : '☆'}</button>
      ${A.icon(s, m, 24)}<div class="nm"><b>${esc(main)}${m === 'hl' ? '<i class="xb hl">HL</i>' : m === 'spot' ? '<i class="xb">현물</i>' : ''}</b><small title="${esc(ex)}">${esc(sub2 && sub2 !== main ? sub2 : m === 'hl' ? ex : m === 'spot' ? 'USDT 현물' : 'USDT 무기한')}</small></div>
      <div class="px num">${t.c != null ? LC.fmtPx(t.c) : '-'}</div><div class="pc num ${cls}">${t.P != null ? LC.fmtChg(t.P) : '-'}</div>${this.col4 === 'spark' ? `<div class="mc sp" data-sp="${esc(s)}|${m}">${this.sparkSvg(s, m)}</div>` : `<div class="mc num">${mc ? cap(mc) : t.q ? cap(t.q) : '-'}</div>`}</div>`;
  },
  /* 24시간 흐름: 1시간봉 24개를 화면에 보이는 줄만 받아 와서 작은 선으로 그려요 (10분 보관) */
  sparkSvg(s, m){ const c = (this.spc || {})[s + '|' + m]; if(!c || !c.p.length) return '';
    const p = c.p, lo = Math.min(...p), hi = Math.max(...p), W = 46, H = 18, k = hi > lo ? H / (hi - lo) : 0;
    const pts = p.map((v, i) => `${(i * W / (p.length - 1)).toFixed(1)},${(H - (v - lo) * k + 1).toFixed(1)}`).join(' ');
    return `<svg viewBox="0 0 ${W} ${H+2}" width="${W}" height="${H+2}"><polyline points="${pts}" fill="none" stroke="var(--${p[p.length-1] >= p[0] ? 'up' : 'down'})" stroke-width="1.3" stroke-linejoin="round"/></svg>`;
  },
  sparkWatch(){
    this.spc = this.spc || {}; this.spq = this.spq || [];
    if(!this.spo) this.spo = new IntersectionObserver(es => es.forEach(e => { if(!e.isIntersecting) return; this.spo.unobserve(e.target); const k = e.target.dataset.sp;
      const c = this.spc[k]; if(c && Date.now() - c.t < 6e5) return; if(!this.spq.includes(k)) this.spq.push(k); this.sparkRun() }), { root:this.list });
    this.spo.disconnect(); this.list.querySelectorAll('.sp[data-sp]').forEach(el => this.spo.observe(el));
  },
  async sparkRun(){
    this.spn = this.spn || 0; if(this.spn >= 4) return;
    const k = this.spq.shift(); if(!k) return; this.spn++;
    try{ const [s, m] = k.split('|'); let p;
      if(m === 'hl') p = (await LC.hlm.klines(s, '1h')).slice(-24).map(b => b.close);
      else p = (await LC.getJSON(`${LC.EP[m].rest}/klines?symbol=${s}&interval=1h&limit=24`)).map(r => +r[4]).slice(-24);
      this.spc[k] = { t:Date.now(), p };
      this.list.querySelectorAll('.sp[data-sp]').forEach(el => { if(el.dataset.sp === k) el.innerHTML = this.sparkSvg(s, m) });
    }catch(e){ this.spc[k] = { t:Date.now() - 5e5, p:[] } }
    this.spn--; this.sparkRun();
  },
  render(){ if(!this.market) return; if(this.dragging){ this._rLater = true; return }
    const el = this.el, all = this.top === 'all';
    el.querySelectorAll('.ls-tabs [data-top]').forEach(b => b.classList.toggle('on', b.dataset.top === this.top));
    el.querySelector('.ls-cats').hidden = el.querySelector('.ls-subs').hidden = !all;
    if(all){ el.querySelector('.ls-cats').innerHTML = this.CATS.map(c => `<button data-cat="${c[0]}" class="${this.cat === c[0] ? 'on' : ''}">${c[1]}</button>`).join('');
      const C = this.CATS.find(x => x[0] === this.cat), cur = this.subOf(this.cat);
      el.querySelector('.ls-subs').innerHTML = C[2].map(([k, n]) => `<button data-sub="${k}" class="${cur === k ? 'on' : ''}">${n}</button>`).join('') }
    const s = this.syms(), favMode = this.top === 'fav' && !(el.querySelector('#q').value || '').trim(), sk = favMode ? this.favKey : this.sortKey, sd = favMode ? this.favDir : this.sortDir, ar = k => sk === k ? (sd > 0 ? ' ▲' : ' ▼') : '';
    const isCap = !all || this.cat === 'coin', mk = isCap && this.sortKey !== 'q' ? 'm' : 'q';
    el.querySelector('.lhead').innerHTML = `<div data-s="s" style="grid-column:1/3" title="${favMode ? '머리줄을 눌러 정렬 · 같은 칸을 세 번 누르면 내 순서로 · 종목을 꾹 눌러 끌면 순서를 바꿔요' : '이름순'}">종목${ar('s')}${favMode && !sk ? `<small class="dim"> · ${(store.get('lsFavOrd_' + this.market, null) || []).length ? '내 순서' : '담은 순서'}</small>` : ''}</div><div data-s="c">현재가${ar('c')}</div><div data-s="P">일봉${ar('P')}</div>${this.col4 === 'spark' ? `<div class="col4" data-col4="1" title="눌러서 ${isCap ? '시총' : '거래대금'} 보기로 바꾸기">24시간 ▾</div>` : `<div class="col4"><span data-s="${isCap ? 'm' : 'q'}" title="${isCap ? '시가총액 (없으면 하루 거래대금)' : '하루 거래대금'}">${isCap ? '시총' : '거래대금'}${ar(isCap ? 'm' : 'q')}</span><span class="c4b" data-col4="1" title="24시간 흐름 보기로 바꾸기">▾</span></div>`}`;
    el.querySelector('.ls-n').textContent = s.length + '개';
    /* 주식·원자재 칸이 저장돼 있어 바로 열려도 하이퍼리퀴드 시세를 받기 시작해요 (안 하면 '불러오는 중'에서 멈춰요) */
    if(all && this.cat !== 'coin') LC.hlm.start();
    const loading = all && this.cat !== 'coin' && !LC.hlm.ready ? '<div class="ls-note">하이퍼리퀴드 종목도 불러오는 중…</div>' : '';
    const cu = LC.netCool && LC.netCool(this.market === 'spot' ? 'api.binance.com' : 'fapi.binance.com'), cool = cu ? `<div class="ls-note">바이낸스가 요청이 많다고 ${LC.pad(new Date(cu).getHours())}:${LC.pad(new Date(cu).getMinutes())}까지 잠깐 막았어요. 가격·등락은 실시간 연결로 계속 채워요.</div>` : '';
    const more = this.thinN || this.showThin ? `<button class="ls-more">${this.showThin ? '거래 적은 종목 접기' : `하루 거래대금 $300K 안 되는 ${this.thinN}개 더 보기`}</button>` : '';
    const key = [this.top, this.cat, this.subOf ? this.subOf(this.cat) : '', this.market, (el.querySelector('#q') || {}).value, this.showThin].join('|');
    if(key !== this.lkey){ this.lkey = key; this.nShow = this.CH; this.list.scrollTop = 0 }
    this.rowsAll = s;
    this.list.innerHTML = cool + loading + (s.length ? s.slice(0, this.nShow).map(([x, m]) => this.row(x, m)).join('') : `<div class="empty">${this.top === 'fav' ? '전체 종목에서 ☆을 눌러 내 목록에 담아 보세요' : '종목이 없어요'}</div>`) + more;
    if(this.col4 === 'spark') this.sparkWatch() },
  /* 내 목록 순서 바꾸기: 종목 줄을 꾹 누르면(마우스 0.35초, 손가락 0.45초) 줄이 들려요. 그대로 끌어서 놓으면 그 자리로 옮기고 저장해요.
     누르자마자 움직이면 예전처럼 목록이 밀리고, 짧게 누르면 예전처럼 그 종목 차트가 열려요 */
  dragInit(){
    const L = this.list; let st = null;
    const can = () => this.top === 'fav' && !(this.el.querySelector('#q').value || '').trim();
    const stop = () => { if(!st) return; clearTimeout(st.t); clearInterval(st.auto); if(st.on){ st.row.classList.remove('lift'); L.classList.remove('dragging'); try{ L.releasePointerCapture(st.id) }catch(_){} } st = null; this.dragging = false };
    L.addEventListener('pointerdown', e => {
      if(st || e.button > 0 || !can() || e.target.closest('[data-star]')) return; const row = e.target.closest('.wrow'); if(!row) return;
      st = { row, id: e.pointerId, x: e.clientX, y: e.clientY, lastY: e.clientY, touch: e.pointerType !== 'mouse', on: false, from: [...L.querySelectorAll('.wrow')].indexOf(row) };
      st.t = setTimeout(() => { if(!st) return; st.on = true; this.dragging = true; row.classList.add('lift'); L.classList.add('dragging'); try{ L.setPointerCapture(st.id) }catch(_){}
        if(st.touch && navigator.vibrate) try{ navigator.vibrate(12) }catch(_){} }, st.touch ? 450 : 350) });
    L.addEventListener('pointermove', e => { if(!st || e.pointerId !== st.id) return;
      if(!st.on){ if(Math.abs(e.clientX - st.x) > 8 || Math.abs(e.clientY - st.y) > 8) stop(); return }
      e.preventDefault(); st.lastY = e.clientY;
      /* 목록 위·아래 끝에 가까이 가면 저절로 넘겨요 */
      const R = L.getBoundingClientRect(), E = 40; st.vel = e.clientY < R.top + E ? -Math.ceil((R.top + E - e.clientY) / 3) : e.clientY > R.bottom - E ? Math.ceil((e.clientY - R.bottom + E) / 3) : 0;
      if(st.vel && !st.auto){ const s0 = st; st.auto = setInterval(() => { if(st !== s0 || !st.vel){ clearInterval(s0.auto); s0.auto = 0; return } L.scrollTop += st.vel; this.dragPlace(st) }, 16) }
      this.dragPlace(st) });
    const end = (e, cancel) => { if(!st || (e && e.pointerId !== st.id)) return; const s0 = st, was = st.on; stop();
      if(!was) return; this._noClick = Date.now();
      const moved = [...L.querySelectorAll('.wrow')].indexOf(s0.row) !== s0.from;
      if(!cancel && moved) this.dragSave(); this._rLater = false; this.render() };
    L.addEventListener('pointerup', e => end(e, false)); L.addEventListener('pointercancel', e => end(e, true));
    L.addEventListener('lostpointercapture', e => { if(st && st.on && e.pointerId === st.id) end(e, false) });
    /* 손가락으로 끄는 동안에는 목록이 같이 밀리지 않게, 꾹 누를 때 뜨는 메뉴도 막아요 */
    L.addEventListener('touchmove', e => { if(st && st.on && e.cancelable) e.preventDefault() }, { passive: false });
    L.addEventListener('contextmenu', e => { if(st || (this._noClick && Date.now() - this._noClick < 600)) e.preventDefault() });
    /* 놓은 직후의 클릭은 차트를 열지 않아요 */
    L.addEventListener('click', e => { if(this._noClick && Date.now() - this._noClick < 350){ e.stopPropagation(); e.preventDefault(); this._noClick = 0 } }, true);
  },
  dragPlace(st){ const row = st.row, others = [...this.list.querySelectorAll('.wrow')].filter(r => r !== row); let k = 0;
    for(const r of others){ const b = r.getBoundingClientRect(); if(st.lastY > b.top + b.height / 2) k++; else break }
    const ref = others[k];
    if(ref){ if(row.nextElementSibling !== ref) ref.before(row) } else { const last = others[others.length - 1]; if(last && last.nextElementSibling !== row) last.after(row) } },
  /* 보이는 순서 그대로 저장해요. 머리줄로 정렬해 둔 상태였다면 그 정렬을 풀고 지금 순서가 내 순서가 돼요 */
  dragSave(){ const mk = this.market, shown = [...this.list.querySelectorAll('.wrow')].map(r => [r.dataset.s, r.dataset.m]), seen = new Set(shown.map(([s, m]) => m + '|' + s));
    const order = shown.concat((this.rowsAll || []).filter(([s, m]) => !seen.has(m + '|' + s)));
    [mk].concat(mk === 'futures' ? ['hl'] : []).forEach(m => { const cur = this.favs(m), mine = order.filter(x => x[1] === m).map(x => x[0]); store.set('favs_' + m, mine.concat(cur.filter(x => !mine.includes(x)))) });
    store.set('lsFavOrd_' + mk, order.map(([s, m]) => m + '|' + s));
    if(this.favKey){ this.favKey = ''; store.set('lsFavSort', { favKey:'', favDir:this.favDir }); LC.toast('옮긴 순서로 저장했어요. 머리줄 정렬은 풀었어요', 'ok') } },
  markSel(){ this.list.querySelectorAll('.wrow').forEach(r => r.classList.toggle('sel', !!this.app.v && r.dataset.s === this.app.v.sym)) },
  patch(ch){
    if(this.el.hidden) return;
    const map = {}; this.list.querySelectorAll('.wrow').forEach(r => { if(r.dataset.m === this.market) map[r.dataset.s] = r });
    const T = this.app.tickers[this.market];
    ch.forEach(([s, dir]) => { const r = map[s]; if(!r) return; const t = T[s], cls = t.P >= 0 ? 'up' : 'down';
      const px = r.querySelector('.px'), pc = r.querySelector('.pc');
      px.textContent = LC.fmtPx(t.c); pc.textContent = LC.fmtChg(t.P); pc.className = 'pc num ' + cls;
      const now = Date.now(), lf = this.lastFl[s] || 0; if(now - lf < 1000) return; this.lastFl[s] = now;
      px.classList.remove('fx-up','fx-dn'); void px.offsetWidth; px.classList.add(dir > 0 ? 'fx-up' : 'fx-dn') });
  },
  onShow(on){ if(on) this.render() }
};
LC.panels.push(P);

/* 아주 작은 이벤트 버스: 다른 창들이 시세 흐름을 함께 쓰도록 */
LC.bus = LC.bus || { h:{}, on(k, f){ (this.h[k] = this.h[k] || []).push(f) }, emit(k, d){ (this.h[k] || []).forEach(f => { try{ f(d) }catch(e){ console.error(e) } }) } };
})();

;
/* js/panel-flow.js */
/* 오른쪽 창: 체결·청산, 호가, 급등락 알림 + 차트 위 큰 체결 버블 */
(() => {
const { esc, store } = LC;
const AMTS = [[0,'전체'],[1e3,'$1K+'],[1e4,'$10K+'],[5e4,'$50K+'],[1e5,'$100K+'],[5e5,'$500K+']];

/* 차트 위 버블: 큰 시장가 체결을 가격·시간 위치에 원으로 */
class Bubbles {
  constructor(){ this.items = [] }
  add(b){ this.items.push(b); if(this.items.length > 400) this.items.shift() }
  draw(ctx, dr, A){
    const P = LC.panels.find(p => p.id === 'flow'); if(!P || !P.cfg.bubbles) return;
    const base = Math.max(P.cfg.bubbleMin, 1);
    for(const b of this.items){
      const x = dr.tToX(b.t), y = dr.pToY(b.p); if(x == null || y == null || x < -20 || x > A.w + 20) continue;
      const r = Math.min(28, 3 + Math.sqrt(b.usd / base) * 4);
      ctx.beginPath(); ctx.arc(x, y, r, 0, 7);
      ctx.fillStyle = b.liq ? 'rgba(240,185,11,.35)' : b.buy ? 'rgba(91,156,246,.28)' : 'rgba(240,97,109,.28)'; ctx.fill();
      ctx.lineWidth = 1; ctx.strokeStyle = b.liq ? '#f0b90b' : b.buy ? '#5b9cf6' : '#f0616d'; ctx.stroke();
      if(r > 12){ ctx.font = '10px  "Noto Sans KR", sans-serif'; ctx.fillStyle = '#e8eef6'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(LC.fmtBig(b.usd), x, y); ctx.textAlign = 'left' }
    }
  }
}

/* 체결·청산 */
const FLOW = {
  id:'flow', label:'체결·청산', tab:'trades',
  cfg: Object.assign({ tradeMin:1e4, liqMin:0, liqAll:true, sound:false, bubbles:false, bubbleMin:5e4 }, store.get('flowCfg', {}), store.get('bubOff1', false) ? {} : (store.set('bubOff1', true), { bubbles:false })),
  trades:[], liqs:[], liqMin:{},
  mount(el, app){
    this.el = el; this.app = app;
    const opt = (sel) => AMTS.map(([v,n]) => `<option value="${v}" ${+sel===v?'selected':''}>${n}</option>`).join('');
    el.innerHTML = `<div class="sub-tabs"><button data-t="trades" class="on">큰 체결</button><button data-t="liqs">청산</button></div>
      <div class="flow-ctl">
        <label>체결 <select data-c="tradeMin">${opt(this.cfg.tradeMin)}</select></label>
        <label>청산 <select data-c="liqMin">${opt(this.cfg.liqMin)}</select></label>
        <label class="chk"><input type="checkbox" data-c="liqAll" ${this.cfg.liqAll?'checked':''}>청산 모든 종목</label>
        <label class="chk"><input type="checkbox" data-c="bubbles" ${this.cfg.bubbles?'checked':''}>차트 버블</label>
        <label>버블 <select data-c="bubbleMin">${opt(this.cfg.bubbleMin)}</select></label>
        <label class="chk"><input type="checkbox" data-c="sound" ${this.cfg.sound?'checked':''}>소리</label>
      </div>
      <div class="liq-chart"><canvas></canvas><div class="liq-sum num"></div></div>
      <div class="feed-head"><span>가격</span><span>금액</span><span>시각</span></div>
      <div class="feed"></div>`;
    this.feed = el.querySelector('.feed'); this.cv = el.querySelector('.liq-chart canvas');
    el.querySelector('.sub-tabs').onclick = e => { const b = e.target.closest('button'); if(!b) return; this.tab = b.dataset.t;
      el.querySelectorAll('.sub-tabs button').forEach(x => x.classList.toggle('on', x === b)); this.renderFeed() };
    el.querySelector('.flow-ctl').onchange = e => { const k = e.target.dataset.c; if(!k) return;
      this.cfg[k] = e.target.type === 'checkbox' ? e.target.checked : +e.target.value; store.set('flowCfg', this.cfg); this.renderFeed() };
    this.feed.onclick = e => { const r = e.target.closest('[data-s]'); if(r && r.dataset.s !== (app.v && app.v.sym)) app.openSymbol(r.dataset.s, 'futures') };
    this.startLiq();
    setInterval(() => { if(document.hidden) return; this.drawLiqChart(); if(this.dirty && !this.el.hidden){ this.dirty = false; this.renderFeed() } }, 500);
  },
  onSymbol(v){
    if(this.sym === v.sym && this.market === v.market) return;
    this.sym = v.sym; this.market = v.market; this.trades = []; this.ws && this.ws.close(); this.bybit && this.bybit.close();
    this.app.views.forEach(x => { x.bubbles = x.bubbles || new Bubbles() });
    const s = v.sym.toLowerCase(), sym = v.sym, mkt = v.market;
    const onTrade = (T, p, q, buy) => { if(sym !== this.sym) return; const usd = p*q;
      if(usd >= this.cfg.bubbleMin) this.app.views.forEach(x => { if(x.sym === sym && x.market === mkt) x.bubbles.add({t:Math.floor(T/1000), p, usd, buy}) });
      if(usd < this.cfg.tradeMin) return;
      this.trades.unshift({T, p, usd, buy, s:sym}); if(this.trades.length > 300) this.trades.pop();
      if(this.cfg.sound && usd >= Math.max(this.cfg.tradeMin, 5e4)) LC.beep(buy ? 660 : 440, 0.05, 0.08);
      this.dirty = true };
    /* 하이퍼리퀴드 종목: 하이퍼리퀴드 실시간 체결 */
    if(mkt === 'hl'){ this.ws = LC.openWS('wss://api.hyperliquid.xyz/ws', m => { if(m.channel !== 'trades' || !Array.isArray(m.data)) return;
        m.data.forEach(t => { if(t.coin === sym) onTrade(+t.time, +t.px, +t.sz, t.side === 'B') }) }, null,
      ws => ws.send(JSON.stringify({ method:'subscribe', subscription:{ type:'trades', coin:sym } }))); this.ws.keepAlive({ method:'ping' }, 45000); return }
    this.ws = LC.tradeHub(mkt, s, m => {
      if(sym !== this.sym) return; const p = +m.p, q = +m.q, usd = p*q, buy = !m.m;
      if(usd >= this.cfg.bubbleMin) this.app.views.forEach(x => { if(x.sym === sym && x.market === mkt) x.bubbles.add({t:Math.floor(m.T/1000), p, usd, buy}) });
      if(usd < this.cfg.tradeMin) return;
      this.trades.unshift({T:m.T, p, usd, buy, s:sym}); if(this.trades.length > 300) this.trades.pop();
      if(this.cfg.sound && usd >= Math.max(this.cfg.tradeMin, 5e4)) LC.beep(buy ? 660 : 440, 0.05, 0.08);
      this.dirty = true;
    });
    if(mkt === 'futures'){
      this.bybit = LC.openWS('wss://stream.bybit.com/v5/public/linear', m => {
        if(!m.topic || !m.data) return; (Array.isArray(m.data) ? m.data : [m.data]).forEach(d => this.onLiq({ ex:'Bybit', s:d.s, long: d.S === 'Buy', p:+d.p, usd:+d.p * +d.v, T:+d.T }));
      }, null, ws => ws.send(JSON.stringify({op:'subscribe', args:[`allLiquidation.${sym}`]})));
      this.bybit.keepAlive({op:'ping'}, 20000);
    }
  },
  startLiq(){
    this.liqWS = LC.openWS(`${LC.EP.futures.ws}/!forceOrder@arr`, m => { const o = m.o; if(!o) return;
      this.onLiq({ ex:'Binance', s:o.s, long: o.S === 'SELL', p:+o.ap || +o.p, usd:(+o.ap || +o.p) * +(o.z || o.q), T:+o.T }) });
  },
  onLiq(l){
    if(!l.usd) return;
    this.liqs.unshift(l); if(this.liqs.length > 500) this.liqs.pop();
    const min = Math.floor(l.T / 6e4); const k = this.liqMin[min] = this.liqMin[min] || {long:0, short:0, sym:{}};
    k[l.long ? 'long' : 'short'] += l.usd;
    if(this.app.v && l.s === this.app.v.sym){
      this.app.views.forEach(x => { if(x.sym === l.s && x.market === 'futures' && x.bubbles) x.bubbles.add({t:Math.floor(l.T/1000), p:l.p, usd:l.usd, liq:true}) });
      if(this.cfg.sound && l.usd >= Math.max(this.cfg.liqMin, 1e4)) LC.beep(l.long ? 300 : 900, 0.12, 0.1);
    }
    this.dirty = true;
  },
  renderFeed(){
    if(this.el.hidden) return;
    const c = this.cfg, cur = this.app.v ? this.app.v.sym : '';
    let rows;
    if(this.tab === 'trades'){
      rows = this.trades.filter(t => t.usd >= c.tradeMin).slice(0, 120).map(t =>
        `<div class="frow ${t.usd >= 1e5 ? 'big' : ''}"><span class="num ${t.buy?'up':'down'}">${t.buy?'▲':'▼'} ${LC.fmtPx(t.p)}</span><span class="num">$${LC.fmtBig(t.usd)}</span><span class="num dim">${LC.fmtClock(t.T)}</span></div>`);
      if(this.market === 'spot' && !rows.length) rows = ['<div class="empty">현물 큰 체결을 기다리는 중이에요</div>'];
    } else {
      rows = this.liqs.filter(l => l.usd >= c.liqMin && (c.liqAll || l.s === cur)).slice(0, 150).map(l =>
        `<div class="frow liq ${l.usd >= 1e5 ? 'big' : ''}" data-s="${esc(l.s)}"><span><b class="${l.long?'down':'up'}">${l.long?'롱 청산':'숏 청산'}</b> ${esc(l.s.replace(/USDT$/,''))} <small class="dim">${l.ex}</small></span><span class="num">$${LC.fmtBig(l.usd)}</span><span class="num dim">${LC.fmtClock(l.T)}</span></div>`);
    }
    this.feed.innerHTML = rows.length ? rows.join('') : '<div class="empty">조건에 맞는 내역을 기다리는 중이에요</div>';
  },
  drawLiqChart(){
    if(this.el.hidden) return;
    const cv = this.cv, box = cv.parentElement, W = Math.max(40, box.clientWidth - 20), H = 70, dpr = window.devicePixelRatio || 1;
    if(cv.width !== W*dpr){ cv.width = W*dpr; cv.height = H*dpr; cv.style.width = W+'px'; cv.style.height = H+'px' }
    const ctx = cv.getContext('2d'); ctx.setTransform(dpr,0,0,dpr,0,0); ctx.clearRect(0,0,W,H);
    const now = Math.floor(Date.now()/6e4), mins = []; let max = 1, tl = 0, ts = 0;
    for(let i = 29; i >= 0; i--){ const k = this.liqMin[now - i] || {long:0, short:0}; mins.push(k); max = Math.max(max, k.long, k.short); tl += k.long; ts += k.short }
    const bw = W / 30, mid = H / 2;
    mins.forEach((k, i) => { const hl = k.long / max * (mid - 4), hs = k.short / max * (mid - 4);
      ctx.fillStyle = '#f0616d'; ctx.fillRect(i*bw + 1, mid, bw - 2, hl); ctx.fillStyle = '#5b9cf6'; ctx.fillRect(i*bw + 1, mid - hs, bw - 2, hs) });
    ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(0, mid, W, 1);
    this.el.querySelector('.liq-sum').innerHTML = tl + ts ? `30분 청산 · <span class="down">롱 $${LC.fmtBig(tl)}</span> · <span class="up">숏 $${LC.fmtBig(ts)}</span>` : '<span class="dim">최근 30분 동안 청산이 없어요</span>';
    Object.keys(this.liqMin).forEach(k => { if(k < now - 60) delete this.liqMin[k] });
  },
  onShow(on){ if(on){ this.renderFeed(); this.drawLiqChart() } }
};

/* 호가창 */
const BOOK = {
  id:'book', label:'호가', ex: store.get('bookEx', 'Binance'), group:0, bids:new Map(), asks:new Map(),
  mount(el, app){
    this.el = el; this.app = app;
    el.innerHTML = `<div class="book-ctl"><div class="seg" data-c="ex"><button data-v="Binance">Binance</button><button data-v="Bybit">Bybit</button></div><span class="book-src dim" hidden>Hyperliquid 호가</span>
      <label>묶음 <select data-c="group"></select></label></div>
      <div class="book-head"><span>가격</span><span>수량</span><span>누적(USDT)</span></div>
      <div class="book"><div class="asks"></div><div class="mid num"></div><div class="bids"></div></div>
      <div class="imb"><div class="imb-bar"><i></i></div><div class="imb-t num"></div></div>`;
    el.querySelector('[data-c=ex]').onclick = e => { const b = e.target.closest('button'); if(!b) return; this.ex = b.dataset.v; store.set('bookEx', this.ex); this.connect() };
    el.querySelector('[data-c=group]').onchange = e => { this.group = +e.target.value; this.render() };
    setInterval(() => { if(!document.hidden && this.vis()) this.render() }, 250);
    /* 호가는 초당 10번씩 들어와서, 패널이 보일 때만 연결하고 안 보인 지 20초가 지나면 끊어요 */
    setInterval(() => { const on = this.vis() && !document.hidden; if(on){ this.offAt = 0; if(!this.ws && this.sym) this.connect() } else if(this.ws){ this.offAt = this.offAt || Date.now(); if(Date.now() - this.offAt > 20000){ this.ws.close(); this.ws = null; this.offAt = 0 } } }, 2000);
  },
  vis(){ const pn = this.el && (this.el.closest('.pn') || this.el); return !!pn && !pn.hidden && !(this.app && this.app.asideHidden) },
  onShow(on){ if(on && !this.ws && this.sym) this.connect() },
  onSymbol(v){ if(this.sym === v.sym && this.market === v.market){ if(this.prec !== v.prec) this.setupGroups(v); return } this.sym = v.sym; this.market = v.market; this.setupGroups(v); if(this.vis()) this.connect(); else { this.ws && this.ws.close(); this.ws = null; this.bids = new Map(); this.asks = new Map() } },
  setupGroups(v){
    this.prec = v.prec; const tick = 1 / 10 ** v.prec; const g = [1, 2, 5, 10, 50, 100, 500].map(m => +(tick*m).toFixed(10));
    this.group = g[0];
    this.el.querySelector('[data-c=group]').innerHTML = g.map(x => `<option value="${x}">${x}</option>`).join('');
  },
  connect(){
    this.ws && this.ws.close(); this.bids = new Map(); this.asks = new Map();
    this.el.querySelectorAll('[data-c=ex] button').forEach(b => b.classList.toggle('on', b.dataset.v === this.ex));
    const s = this.sym, m = this.market;
    this.el.querySelector('[data-c=ex]').hidden = m === 'hl'; this.el.querySelector('.book-src').hidden = m !== 'hl';
    if(m === 'hl'){ this.ws = LC.openWS('wss://api.hyperliquid.xyz/ws', d => { if(d.channel !== 'l2Book' || !d.data || d.data.coin !== s) return; const [b, a] = d.data.levels;
        this.bids = new Map(b.map(x => [+x.px, +x.sz])); this.asks = new Map(a.map(x => [+x.px, +x.sz])) }, null,
      ws => ws.send(JSON.stringify({ method:'subscribe', subscription:{ type:'l2Book', coin:s } }))); this.ws.keepAlive({ method:'ping' }, 45000); return }
    if(this.ex === 'Binance'){
      this.ws = LC.openWS(`${LC.EP[m].wsPub}/${s.toLowerCase()}@depth20@100ms`, d => {
        const b = d.b || d.bids, a = d.a || d.asks; if(!b) return;
        this.bids = new Map(b.map(x => [+x[0], +x[1]])); this.asks = new Map(a.map(x => [+x[0], +x[1]])) });
    } else {
      const url = m === 'futures' ? 'wss://stream.bybit.com/v5/public/linear' : 'wss://stream.bybit.com/v5/public/spot';
      this.ws = LC.openWS(url, d => {
        if(!d.topic || !d.data) return;
        if(d.type === 'snapshot'){ this.bids = new Map(); this.asks = new Map() }
        d.data.b.forEach(([p, q]) => +q ? this.bids.set(+p, +q) : this.bids.delete(+p));
        d.data.a.forEach(([p, q]) => +q ? this.asks.set(+p, +q) : this.asks.delete(+p));
      }, null, ws => ws.send(JSON.stringify({op:'subscribe', args:[`orderbook.50.${s}`]})));
      this.ws.keepAlive({op:'ping'}, 20000);
    }
  },
  agg(map, side){
    const g = this.group || 0, out = new Map();
    map.forEach((q, p) => { const k = g ? (side === 'bid' ? Math.floor(p/g)*g : Math.ceil(p/g)*g) : p; out.set(+k.toFixed(10), (out.get(+k.toFixed(10)) || 0) + q) });
    return [...out.entries()].sort((a, b) => side === 'bid' ? b[0] - a[0] : a[0] - b[0]).slice(0, this.depth || 14);
  },
  render(){
    if(this.el.hidden || !this.sym) return;
    /* 패널 높이에 맞춰 호가 줄 수를 정해요 (한 줄 약 19px) */
    const bh = this.el.querySelector('.book').clientHeight; if(bh) this.depth = Math.max(6, Math.min(40, Math.floor((bh - 40) / 2 / 19)));
    const bids = this.agg(this.bids, 'bid'), asks = this.agg(this.asks, 'ask');
    if(!bids.length || !asks.length){ const sk = '<div class="skel-row"></div>'.repeat(this.depth || 10); this.el.querySelector('.asks').innerHTML = sk; this.el.querySelector('.bids').innerHTML = sk; this.el.querySelector('.mid').innerHTML = '<span class="dim">호가 기다리는 중</span>'; return }
    const v = this.app.v, pr = v ? Math.max(0, v.prec) : 2;
    const cum = arr => { let c = 0; return arr.map(([p, q]) => { c += p*q; return [p, q, c] }) };
    const B = cum(bids), A = cum(asks); const max = Math.max(B[B.length-1][2], A[A.length-1][2]);
    const row = ([p, q, c], side) => `<div class="brow ${side}"><i style="width:${(c/max*100).toFixed(1)}%"></i><span class="num">${LC.fmtN(p, pr)}</span><span class="num">${q >= 1000 ? LC.fmtBig(q) : q.toFixed(q < 10 ? 3 : 1)}</span><span class="num">${LC.fmtBig(c)}</span></div>`;
    this.el.querySelector('.asks').innerHTML = A.slice().reverse().map(r => row(r, 'ask')).join('');
    this.el.querySelector('.bids').innerHTML = B.map(r => row(r, 'bid')).join('');
    const bb = bids[0][0], ba = asks[0][0], spread = ba - bb;
    const last = v && v.last ? v.last.close : (bb + ba) / 2;
    this.el.querySelector('.mid').innerHTML = `<b class="${last >= (this.prevLast||last) ? 'up' : 'down'}">${LC.fmtN(last, pr)}</b> <small class="dim">스프레드 ${LC.fmtN(spread, pr)} (${(spread/ba*1e4).toFixed(2)}bp)</small>`;
    this.prevLast = last;
    const bs = B[B.length-1][2], as = A[A.length-1][2], r = bs / (bs + as) * 100;
    this.el.querySelector('.imb i').style.width = r.toFixed(1) + '%';
    this.el.querySelector('.imb-t').innerHTML = `<span class="up">매수 ${r.toFixed(1)}%</span><span class="down">매도 ${(100-r).toFixed(1)}%</span>`;
  }
};

/* 급등락 알림: 전체 종목 시세 흐름에서 1분·5분 사이 크게 움직인 종목 */
const MOVE = {
  id:'move', label:'급등락', events:[], hist:{}, last:{},
  cfg: Object.assign({ th1:1.5, th5:3, sound:true, toast:true }, store.get('moveCfg', {})),
  mount(el, app){
    this.el = el; this.app = app;
    el.innerHTML = `<div class="flow-ctl"><label>1분 <input type="number" step="0.1" min="0.2" data-c="th1" value="${this.cfg.th1}">%</label>
      <label>5분 <input type="number" step="0.1" min="0.5" data-c="th5" value="${this.cfg.th5}">%</label>
      <label class="chk"><input type="checkbox" data-c="sound" ${this.cfg.sound?'checked':''}>소리</label>
      <label class="chk"><input type="checkbox" data-c="toast" ${this.cfg.toast?'checked':''}>팝업</label><span class="qmark" title="지금 보고 있는 시장(선물/현물)의 모든 USDT 종목을 지켜보다가 1분·5분 사이 기준보다 크게 움직이면 알려 줘요. 같은 종목은 5분에 한 번만 알려요.">?</span></div>
      <div class="feed"></div>`;
    this.feed = el.querySelector('.feed');
    el.querySelector('.flow-ctl').onchange = e => { const k = e.target.dataset.c; if(!k) return;
      this.cfg[k] = e.target.type === 'checkbox' ? e.target.checked : Math.max(0.1, +e.target.value || this.cfg[k]); store.set('moveCfg', this.cfg) };
    this.feed.onclick = e => { const r = e.target.closest('[data-s]'); if(r) app.openSymbol(r.dataset.s, r.dataset.m) };
    LC.bus.on('tickers', d => this.onTickers(d));
    this.render();
  },
  onTickers({market, arr}){
    const now = Date.now(), sec = Math.floor(now / 5000);
    if(this.market !== market){ this.market = market; this.hist = {} }
    arr.forEach(r => {
      const s = r.s; if(!s.endsWith('USDT')) return; const c = +r.c; const h = this.hist[s] = this.hist[s] || [];
      if(!h.length || h[h.length-1][0] !== sec) h.push([sec, c]); else h[h.length-1][1] = c;
      while(h.length && h[0][0] < sec - 62) h.shift();
      if(+r.q < 5e5) return;
      const ref = (back) => { for(const x of h) if(x[0] >= sec - back) return x[1]; return null };
      const p1 = ref(12), p5 = ref(60);
      const c1 = p1 ? (c - p1) / p1 * 100 : 0, c5 = p5 ? (c - p5) / p5 * 100 : 0;
      let hit = null;
      if(Math.abs(c1) >= this.cfg.th1) hit = {w:'1분', ch:c1}; else if(Math.abs(c5) >= this.cfg.th5 && h[0][0] <= sec - 55) hit = {w:'5분', ch:c5};
      if(hit && (!this.last[s] || now - this.last[s] > 3e5)){
        this.last[s] = now; const ev = { s, m:market, ...hit, p:c, T:now };
        this.events.unshift(ev); if(this.events.length > 200) this.events.pop();
        if(this.cfg.sound) LC.beep(hit.ch > 0 ? 1046 : 330, 0.15, 0.12);
        if(this.cfg.toast) LC.toast(`${s.replace(/USDT$/,'')} ${hit.w} ${LC.fmtPct(hit.ch)} · ${LC.fmtPx(c)}`, hit.ch > 0 ? 'up' : 'down', 6000);
        this.render();
      }
    });
  },
  render(){
    this.feed.innerHTML = this.events.length ? this.events.map(e => `<div class="frow mv" data-s="${esc(e.s)}" data-m="${e.m}"><span><b>${esc(e.s.replace(/USDT$/,''))}</b> <small class="dim">${e.w}</small></span>
      <span class="num ${e.ch > 0 ? 'up' : 'down'}">${e.ch > 0 ? '급등' : '급락'} ${LC.fmtPct(e.ch)}</span><span class="num dim">${LC.fmtClock(e.T)}</span></div>`).join('')
      : '<div class="empty">아직 기준을 넘은 종목이 없어요. 켜 두면 여기 쌓여요.</div>';
  }
};

LC.panels.push(FLOW, BOOK, MOVE);
LC.Bubbles = Bubbles;
})();

;
/* js/market.js */
/* 시장 자료 창: 김치 프리미엄, 히트맵, 펀딩·OI 흐름, 시장 온도·공포 탐욕 지수 */
(() => {
const { $, esc, getJSON } = LC;
const TABS = [['kimp','김치 프리미엄'],['heat','히트맵'],['flow','펀딩·OI 흐름'],['temp','시장 온도·공포 탐욕']];
let timer = null;

const M = LC.market = {
  open(tab){
    LC.modal('시장 자료', `<div class="sub-tabs mk-tabs">${TABS.map(([k,n]) => `<button data-t="${k}">${n}</button>`).join('')}</div><div class="mk-body"></div>`, (mb, close) => {
      this.mb = mb; this.body = mb.querySelector('.mk-body');
      mb.querySelector('.mk-tabs').onclick = e => { const b = e.target.closest('button'); if(b) this.show(b.dataset.t) };
      this.show(tab || LC.store.get('mkTab', 'kimp'));
      const obs = new MutationObserver(() => { if(!document.body.contains(mb)){ clearInterval(timer); obs.disconnect() } });
      obs.observe(document.body, {childList:true});
    }, true);
  },
  show(t){
    clearInterval(timer); LC.store.set('mkTab', t); this.tab = t;
    this.mb.querySelectorAll('.mk-tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
    this.body.innerHTML = LC.skel(8);
    const run = () => this[t]().catch(e => { if(this.tab === t) this.body.innerHTML = `<div class="empty">자료를 못 불러왔어요 (${esc(e.message)}). 잠시 뒤 다시 열어 주세요.</div>` });
    run(); timer = setInterval(() => { if(!document.hidden) run() }, t === 'flow' ? 60000 : t === 'kimp' ? 15000 : 10000);
  },
  goto(sym){ LC.app.openSymbol(sym, 'futures'); document.querySelector('.modal-bg .x') && document.querySelector('.modal-bg .x').click() },

  /* 김치 프리미엄: 업비트·빗썸 원화 가격 ÷ (바이낸스 현물 USDT 가격 × 환율) − 1 */
  async kimp(){
    /* 업비트는 브라우저 요청을 10초에 한 번쯤만 받아 줘서, 원화 전체 시세를 한 번에 받고 실패하면 직전 값을 써요 */
    let up = this.upCache;
    try{ up = await getJSON('https://api.upbit.com/v1/ticker/all?quote_currencies=KRW'); this.upCache = up; this.upAt = Date.now() }catch(e){ if(!up) throw new Error('업비트 요청이 잠시 막혔어요') }
    if(!this.fx || Date.now() - this.fxAt > 6e5){ try{ const f = await getJSON('https://open.er-api.com/v6/latest/USD'); this.fx = f.rates.KRW; this.fxAt = Date.now() }catch(e){ this.fx = this.fx || 1400 } }
    const [bn, bt] = await Promise.all([getJSON(`${LC.EP.spot.rest}/ticker/price`), getJSON('https://api.bithumb.com/public/ticker/ALL_KRW').catch(() => ({data:{}}))]);
    const bnP = Object.fromEntries(bn.filter(x => x.symbol.endsWith('USDT')).map(x => [x.symbol.slice(0, -4), +x.price]));
    const usdt = (up.find(x => x.market === 'KRW-USDT') || {}).trade_price;
    const totalVol = up.reduce((s, x) => s + x.acc_trade_price_24h, 0);
    const rows = up.filter(x => bnP[x.market.slice(4)]).map(x => { const c = x.market.slice(4), b = bnP[c];
      const bth = bt.data && bt.data[c] ? +bt.data[c].closing_price : null;
      return { c, up:x.trade_price, ch:x.signed_change_rate*100, vol:x.acc_trade_price_24h, share:x.acc_trade_price_24h/totalVol*100, b, kp:(x.trade_price/(b*this.fx)-1)*100, tp: usdt ? (x.trade_price/(b*usdt)-1)*100 : null, bth, bkp: bth ? (bth/(b*this.fx)-1)*100 : null } })
      .sort((a, b) => b.vol - a.vol).slice(0, 60);
    if(this.tab !== 'kimp') return;
    const btc = rows.find(r => r.c === 'BTC') || {};
    /* 김프가 ±15%를 넘으면 같은 이름의 다른 코인일 가능성이 커서 평균에서 빼고 표시해요 */
    const ok = rows.filter(r => Math.abs(r.kp) < 15).slice(0, 20), avg = ok.reduce((s, r) => s + r.kp, 0) / (ok.length || 1);
    const pc = v => v == null ? '-' : `<span class="${v >= 0 ? 'up' : 'down'}">${LC.fmtPct(v)}</span>`;
    this.body.innerHTML = `<div class="kpis">
        <div><small>BTC 김프 (환율)</small><b class="num">${pc(btc.kp)}</b></div><div><small>BTC 김프 (업비트 테더)</small><b class="num">${pc(btc.tp)}</b></div>
        <div><small>거래 상위 20 평균 김프</small><b class="num">${pc(avg)}</b></div><div><small>원/달러 · 업비트 USDT</small><b class="num">${LC.fmtN(this.fx, 1)} · ${usdt ? LC.fmtN(usdt, 0) : '-'}</b></div></div>
      <p class="muted">김프 = 업비트 원화 가격 ÷ (바이낸스 현물 가격 × 원/달러 환율) − 1. 테더 김프는 환율 대신 업비트 USDT 원화 가격으로 나눠요. 업비트 거래대금 순, 15초마다 새로 고쳐요. 업비트 시세 기준 ${LC.fmtClock(this.upAt)}.</p>
      <div class="scroll"><table class="tbl"><thead><tr><th>코인</th><th>업비트 (원)</th><th>24h</th><th>바이낸스 ($)</th><th>김프</th><th>테더 김프</th><th>빗썸 김프</th><th>업비트 거래대금</th><th>점유율</th></tr></thead>
      <tbody>${rows.map(r => `<tr data-s="${esc(r.c)}USDT"><td><b>${esc(r.c)}</b>${Math.abs(r.kp) >= 15 ? ' <span class="tag" title="업비트와 바이낸스에서 같은 이름의 다른 코인일 수 있어요">이름 겹침?</span>' : ''}</td><td class="num">${LC.fmtN(r.up, r.up < 100 ? 2 : 0)}</td><td class="num">${pc(r.ch)}</td>
        <td class="num">${LC.fmtPx(r.b)}</td><td class="num">${pc(r.kp)}</td><td class="num">${pc(r.tp)}</td><td class="num">${pc(r.bkp)}</td><td class="num">${LC.fmtBig(r.vol)}</td><td class="num">${r.share.toFixed(1)}%</td></tr>`).join('')}</tbody></table></div>`;
    this.body.querySelector('tbody').onclick = e => { const tr = e.target.closest('tr'); if(tr) this.goto(tr.dataset.s) };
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
        const ch = k => n > k ? (cur / +oi[n-1-k].sumOpenInterestValue - 1) * 100 : null;
        return { s:x.symbol, p:+x.lastPrice, pc:+x.priceChangePercent, f:fund[x.symbol], oi:cur, oi1:ch(1), oi24:ch(24), ls: ls[0] ? +ls[0].longShortRatio : null };
      }));
      rows.push(...part); if(this.tab !== 'flow') return;
    }
    const tag = r => r.oi24 == null ? '' : r.pc >= 0 && r.oi24 >= 0 ? '<span class="tag up">롱 유입</span>' : r.pc < 0 && r.oi24 >= 0 ? '<span class="tag down">숏 유입</span>' : r.pc >= 0 ? '<span class="tag">숏 정리</span>' : '<span class="tag">롱 정리</span>';
    const pc = v => v == null ? '-' : `<span class="${v >= 0 ? 'up' : 'down'}">${LC.fmtPct(v)}</span>`;
    this.body.innerHTML = `<p class="muted">선물 거래대금 상위 30개. 가격과 미결제약정(OI)이 같이 오르면 새 롱 돈이, 가격이 내리는데 OI가 늘면 새 숏 돈이 들어온 걸로 봐요. 1분마다 새로 고쳐요.</p>
      <div class="scroll"><table class="tbl"><thead><tr><th>종목</th><th>가격</th><th>24h</th><th>펀딩비</th><th>OI</th><th>OI 1h</th><th>OI 24h</th><th>롱/숏 계정</th><th>해석</th></tr></thead>
      <tbody>${rows.map(r => `<tr data-s="${esc(r.s)}"><td><b>${esc(r.s.replace(/USDT$/,''))}</b></td><td class="num">${LC.fmtPx(r.p)}</td><td class="num">${pc(r.pc)}</td>
        <td class="num ${r.f > 0.01 ? 'up' : r.f < 0 ? 'down' : ''}">${r.f != null ? r.f.toFixed(4) + '%' : '-'}</td><td class="num">$${LC.fmtBig(r.oi)}</td><td class="num">${pc(r.oi1)}</td><td class="num">${pc(r.oi24)}</td>
        <td class="num">${r.ls != null ? r.ls.toFixed(2) : '-'}</td><td>${tag(r)}</td></tr>`).join('')}</tbody></table></div>`;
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
      <div class="card"><h4>공포·탐욕 지수</h4>${f ? `<div class="gauge"><b class="num" style="color:${+f.value < 25 ? 'var(--down)' : +f.value > 75 ? 'var(--up)' : 'var(--accent)'}">${f.value}</b><span>${KO[f.value_classification] || f.value_classification}</span></div>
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

;
/* js/paper.js */
/* 오른쪽 창: 가상 매매(모의 선물 거래)와 내 현물 포트폴리오 */
(() => {
const { esc, store } = LC;
const FEE = 0.0004, START = 10000;
const uid = () => Math.random().toString(36).slice(2, 9);
const prices = {};          // 종목별 최신가 (선물)
let pollT = 0;

function livePx(sym){
  const v = LC.app.views.find(x => x.sym === sym && x.market === 'futures' && x.last);
  if(v) return v.last.close;
  const t = LC.app.tickers.futures[sym]; if(t && t.c) return t.c;
  return prices[sym];
}

const PAPER = {
  id:'paper', label:'가상 매매',
  st: store.get('paper', { bal:START, pos:[], orders:[], hist:[] }),
  side:'long', type:'market',
  save(){ store.set('paper', this.st) },
  mount(el, app){
    this.el = el; this.app = app;
    el.innerHTML = `<div class="pp-scroll">
      <div class="pp-acc"><div><small>잔고</small><b class="num pp-bal"></b></div><div><small>평가 자산</small><b class="num pp-eq"></b></div><div><small>미실현 손익</small><b class="num pp-upnl"></b></div></div>
      <div class="pp-form">
        <div class="seg pp-side"><button data-s="long" class="on">롱</button><button data-s="short">숏</button></div>
        <div class="seg pp-type"><button data-t="market" class="on">시장가</button><button data-t="limit">지정가</button></div>
        <label class="pp-limit" hidden>주문 가격<input class="inp num" id="ppPrice" type="number" step="any"></label>
        <label>증거금 (USDT)<input class="inp num" id="ppAmt" type="number" step="any" min="1" value="100"></label>
        <div class="pp-pcts">${[10,25,50,100].map(p => `<button data-p="${p}">${p}%</button>`).join('')}</div>
        <label>레버리지 <b class="num" id="ppLevT">10x</b><input id="ppLev" type="range" min="1" max="100" value="10"></label>
        <div class="pp-two"><label>익절 가격<input class="inp num" id="ppTp" type="number" step="any" placeholder="선택"></label><label>손절 가격<input class="inp num" id="ppSl" type="number" step="any" placeholder="선택"></label></div>
        <div class="pp-info muted"></div>
        <button class="btn pri pp-go" id="ppGo">롱 주문</button>
        <p class="muted small">실제 돈은 오가지 않아요. 바이낸스 선물 실시간 가격으로 계산하고, 수수료 0.04%를 양쪽에 매겨요. 청산가는 대략 값이에요.</p>
      </div>
      <h5>포지션 <span class="dim pp-pn"></span></h5><div class="pp-pos"></div>
      <h5>대기 주문</h5><div class="pp-ord"></div>
      <h5>최근 거래 <button class="lnk" id="ppReset">처음부터 (잔고 ${START.toLocaleString()} USDT)</button></h5><div class="pp-hist"></div></div>`;
    const q = s => el.querySelector(s);
    q('.pp-side').onclick = e => { const b = e.target.closest('button'); if(!b) return; this.side = b.dataset.s; q('.pp-side').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); this.form() };
    q('.pp-type').onclick = e => { const b = e.target.closest('button'); if(!b) return; this.type = b.dataset.t; q('.pp-type').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
      q('.pp-limit').hidden = this.type !== 'limit'; if(this.type === 'limit' && !q('#ppPrice').value){ const p = livePx(this.sym); if(p) q('#ppPrice').value = p } this.form() };
    q('.pp-pcts').onclick = e => { const b = e.target.closest('button'); if(b){ q('#ppAmt').value = Math.floor(this.st.bal * b.dataset.p / 100 * 100) / 100; this.form() } };
    q('#ppLev').oninput = () => { q('#ppLevT').textContent = q('#ppLev').value + 'x'; this.form() };
    ['#ppAmt','#ppPrice','#ppTp','#ppSl'].forEach(s => q(s).oninput = () => this.form());
    q('#ppGo').onclick = () => this.submit();
    q('#ppReset').onclick = () => { this.st = { bal:START, pos:[], orders:[], hist:[] }; this.save(); this.render(); this.lines(); LC.toast('가상 매매를 처음부터 시작해요') };
    el.addEventListener('click', e => { const b = e.target.closest('[data-close],[data-cancel],[data-go]'); if(!b) return;
      if(b.dataset.close){ const p = this.st.pos.find(x => x.id === b.dataset.close); if(p) this.close(p, livePx(p.sym), '직접 종료') }
      if(b.dataset.cancel){ const o = this.st.orders.find(x => x.id === b.dataset.cancel); if(o){ this.st.bal += o.margin; this.st.orders = this.st.orders.filter(x => x !== o); this.save(); this.render(); this.lines() } }
      if(b.dataset.go) app.openSymbol(b.dataset.go, 'futures') });
    setInterval(() => this.tick(), 1000);
    this.render();
  },
  onSymbol(v){ this.sym = v.sym; this.form(); this.lines() },
  onShow(on){ if(on){ this.form(); this.render() } },
  form(){
    if(!this.el) return; const q = s => this.el.querySelector(s);
    const lev = +q('#ppLev').value, amt = +q('#ppAmt').value || 0, px = this.type === 'limit' ? +q('#ppPrice').value : livePx(this.sym);
    const long = this.side === 'long';
    q('#ppGo').textContent = `${esc(this.sym || '')} ${long ? '롱' : '숏'} ${this.type === 'limit' ? '지정가' : '시장가'} 주문`;
    q('#ppGo').className = 'btn pp-go ' + (long ? 'buy' : 'sell');
    if(!px){ q('.pp-info').textContent = this.app && this.app.v && this.app.v.market !== 'futures' ? '가상 매매는 선물 가격으로 해요. 선물로 바꾸면 바로 쓸 수 있어요.' : '가격을 기다리는 중…'; return }
    const size = amt * lev, liq = long ? px * (1 - 1/lev + 0.004) : px * (1 + 1/lev - 0.004);
    q('.pp-info').innerHTML = `포지션 크기 <b class="num">${LC.fmtN(size, 2)} USDT</b> · 수량 <b class="num">${(size/px).toPrecision(5)}</b><br>예상 청산가 <b class="num down">${LC.fmtPx(liq)}</b> · 수수료 약 <b class="num">${LC.fmtN(size*FEE, 2)}</b>`;
  },
  submit(){
    const q = s => this.el.querySelector(s), sym = this.sym;
    if(!sym || !this.app.v || this.app.v.market !== 'futures') return LC.toast('가상 매매는 선물 차트에서 할 수 있어요');
    const margin = +q('#ppAmt').value, lev = +q('#ppLev').value, tp = +q('#ppTp').value || null, sl = +q('#ppSl').value || null;
    const px = this.type === 'limit' ? +q('#ppPrice').value : livePx(sym);
    if(!(margin > 0) || !px) return LC.toast('증거금과 가격을 확인해 주세요');
    const fee = margin * lev * FEE;
    if(margin + fee > this.st.bal) return LC.toast('잔고가 모자라요');
    const long = this.side === 'long';
    if(tp && (long ? tp <= px : tp >= px)) return LC.toast('익절 가격이 진입가 반대쪽에 있어요');
    if(sl && (long ? sl >= px : sl <= px)) return LC.toast('손절 가격이 진입가 반대쪽에 있어요');
    if(this.type === 'limit'){
      this.st.bal -= margin; this.st.orders.push({ id:uid(), sym, side:this.side, price:px, margin, lev, tp, sl, t:Date.now(), above: px > livePx(sym) });
      LC.toast(`${sym} ${long ? '롱' : '숏'} 지정가 ${LC.fmtPx(px)} 주문을 걸었어요`);
    } else this.open({ sym, side:this.side, entry:px, margin, lev, tp, sl });
    this.save(); this.render(); this.lines();
  },
  open(o){
    const fee = o.margin * o.lev * FEE; this.st.bal -= o.margin + fee;
    this.st.pos.push({ id:uid(), sym:o.sym, side:o.side, entry:o.entry, margin:o.margin, lev:o.lev, qty:o.margin*o.lev/o.entry, tp:o.tp, sl:o.sl, t:Date.now() });
    LC.toast(`${o.sym} ${o.side === 'long' ? '롱' : '숏'} ${LC.fmtPx(o.entry)} 체결 · ${o.lev}x`, o.side === 'long' ? 'up' : 'down');
  },
  pnl(p, px){ return (p.side === 'long' ? px - p.entry : p.entry - px) * p.qty },
  liq(p){ return p.side === 'long' ? p.entry * (1 - 1/p.lev + 0.004) : p.entry * (1 + 1/p.lev - 0.004) },
  close(p, px, reason){
    if(!px) return; const pnl = this.pnl(p, px), fee = p.qty * px * FEE;
    const back = reason === '강제 청산' ? 0 : Math.max(0, p.margin + pnl - fee);
    this.st.bal += back; this.st.pos = this.st.pos.filter(x => x !== p);
    const real = back - p.margin;
    this.st.hist.unshift({ sym:p.sym, side:p.side, entry:p.entry, exit:px, lev:p.lev, pnl:real, roe:real/p.margin*100, reason, t:Date.now() }); this.st.hist = this.st.hist.slice(0, 50);
    LC.toast(`${p.sym} ${reason} · ${real >= 0 ? '+' : ''}${LC.fmtN(real, 2)} USDT`, real >= 0 ? 'up' : 'down', 7000); if(reason !== '직접 종료') LC.beep(real >= 0 ? 880 : 300, 0.2);
    this.save(); this.render(); this.lines();
  },
  async tick(){
    const syms = [...new Set([...this.st.pos.map(p => p.sym), ...this.st.orders.map(o => o.sym)])];
    if(syms.some(s => !livePx(s) || !LC.app.views.some(v => v.sym === s)) && Date.now() - pollT > 2000){
      pollT = Date.now(); try{ (await LC.getJSON(`${LC.EP.futures.rest}/ticker/price`)).forEach(x => prices[x.symbol] = +x.price) }catch(e){} }
    let changed = false;
    for(const o of [...this.st.orders]){ const px = livePx(o.sym); if(!px) continue;
      if(o.above ? px >= o.price : px <= o.price){ this.st.orders = this.st.orders.filter(x => x !== o); this.st.bal += o.margin; this.open({...o, entry:o.price}); changed = true } }
    for(const p of [...this.st.pos]){ const px = livePx(p.sym); if(!px) continue; const long = p.side === 'long';
      if(long ? px <= this.liq(p) : px >= this.liq(p)) this.close(p, px, '강제 청산');
      else if(p.tp && (long ? px >= p.tp : px <= p.tp)) this.close(p, p.tp, '익절');
      else if(p.sl && (long ? px <= p.sl : px >= p.sl)) this.close(p, p.sl, '손절') }
    if(changed){ this.save(); this.lines() }
    if(!this.el.hidden || changed) this.render();
  },
  render(){
    if(!this.el) return; const q = s => this.el.querySelector(s);
    let upnl = 0, used = 0;
    const pos = this.st.pos.map(p => { const px = livePx(p.sym), pnl = px ? this.pnl(p, px) : 0; upnl += pnl; used += p.margin;
      return `<div class="pp-row"><div class="pp-r1"><button class="lnk" data-go="${esc(p.sym)}"><b>${esc(p.sym.replace(/USDT$/,''))}</b></button> <span class="tag ${p.side === 'long' ? 'up' : 'down'}">${p.side === 'long' ? '롱' : '숏'} ${p.lev}x</span>
        <span class="num ${pnl >= 0 ? 'up' : 'down'}">${pnl >= 0 ? '+' : ''}${LC.fmtN(pnl, 2)} (${LC.fmtPct(pnl/p.margin*100)})</span><button class="btn sm" data-close="${p.id}">종료</button></div>
        <div class="pp-r2 num dim">진입 ${LC.fmtPx(p.entry)} · 지금 ${px ? LC.fmtPx(px) : '-'} · 청산 ${LC.fmtPx(this.liq(p))}${p.tp ? ' · 익절 ' + LC.fmtPx(p.tp) : ''}${p.sl ? ' · 손절 ' + LC.fmtPx(p.sl) : ''}</div></div>` }).join('');
    const ord = this.st.orders.map(o => `<div class="pp-row"><div class="pp-r1"><b>${esc(o.sym.replace(/USDT$/,''))}</b> <span class="tag ${o.side === 'long' ? 'up' : 'down'}">${o.side === 'long' ? '롱' : '숏'} ${o.lev}x</span><span class="num">${LC.fmtPx(o.price)} · ${LC.fmtN(o.margin, 2)} USDT</span><button class="btn sm" data-cancel="${o.id}">취소</button></div></div>`).join('');
    const hist = this.st.hist.slice(0, 20).map(h => `<div class="pp-row"><div class="pp-r1"><b>${esc(h.sym.replace(/USDT$/,''))}</b> <span class="tag">${h.side === 'long' ? '롱' : '숏'} ${h.lev}x · ${esc(h.reason)}</span><span class="num ${h.pnl >= 0 ? 'up' : 'down'}">${h.pnl >= 0 ? '+' : ''}${LC.fmtN(h.pnl, 2)} (${LC.fmtPct(h.roe)})</span></div>
      <div class="pp-r2 num dim">${LC.fmtPx(h.entry)} → ${LC.fmtPx(h.exit)} · ${new Date(h.t).toLocaleString('ko-KR', {month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit'})}</div></div>`).join('');
    q('.pp-bal').textContent = LC.fmtN(this.st.bal, 2);
    q('.pp-eq').textContent = LC.fmtN(this.st.bal + used + upnl + this.st.orders.reduce((s, o) => s + o.margin, 0), 2);
    q('.pp-upnl').innerHTML = `<span class="${upnl >= 0 ? 'up' : 'down'}">${upnl >= 0 ? '+' : ''}${LC.fmtN(upnl, 2)}</span>`;
    q('.pp-pn').textContent = this.st.pos.length ? this.st.pos.length + '개' : '';
    q('.pp-pos').innerHTML = pos || '<div class="empty sm">열린 포지션이 없어요</div>';
    q('.pp-ord').innerHTML = ord || '<div class="empty sm">대기 주문이 없어요</div>';
    q('.pp-hist').innerHTML = hist || '<div class="empty sm">아직 거래가 없어요</div>';
  },
  /* 차트에 진입·청산·익절·손절 가격선 */
  lines(){
    LC.app.views.forEach(v => {
      (v.paperLines || []).forEach(l => { try{ v.series.removePriceLine(l) }catch(e){} }); v.paperLines = [];
      if(v.market !== 'futures') return;
      this.st.pos.filter(p => p.sym === v.sym).forEach(p => {
        const add = (price, color, title, style = 0) => v.paperLines.push(v.series.createPriceLine({ price, color, title, lineWidth:1, lineStyle:style, axisLabelVisible:true }));
        add(p.entry, p.side === 'long' ? '#5b9cf6' : '#f0616d', `가상 ${p.side === 'long' ? '롱' : '숏'} ${p.lev}x`);
        add(this.liq(p), '#b38cff', '청산', 2); if(p.tp) add(p.tp, '#5b9cf6', '익절', 2); if(p.sl) add(p.sl, '#f0616d', '손절', 2) });
      this.st.orders.filter(o => o.sym === v.sym).forEach(o => v.paperLines.push(v.series.createPriceLine({ price:o.price, color:'#8a94a6', title:'가상 지정가', lineWidth:1, lineStyle:1, axisLabelVisible:true })));
    });
  }
};

/* 포트폴리오: 현물 보유 코인의 평단가·수량으로 손익 보기 */
const PF = {
  id:'pf', label:'포트폴리오',
  rows: store.get('pf', []), px:{},
  mount(el, app){
    this.el = el; this.app = app;
    el.innerHTML = `<div class="pp-scroll"><div class="pp-acc"><div><small>평가 금액</small><b class="num pf-val">-</b></div><div><small>매수 금액</small><b class="num pf-cost">-</b></div><div><small>손익</small><b class="num pf-pnl">-</b></div></div>
      <form class="pf-form"><input class="inp" id="pfCoin" placeholder="코인 (예: BTC)" autocomplete="off" aria-label="코인"><input class="inp num" id="pfQty" type="number" step="any" placeholder="수량" aria-label="수량">
        <input class="inp num" id="pfAvg" type="number" step="any" placeholder="평단가 (USDT)" aria-label="평단가"><button class="btn pri">추가</button></form>
      <p class="muted small pad">바이낸스 현물 가격으로 5초마다 계산해요. 같은 코인을 다시 넣으면 평단가를 합쳐 줘요. 이 브라우저에 저장되고, 서버 동기화를 켜 두면 다른 기기에도 같이 올라가요.</p>
      <div class="pf-list"></div></div>`;
    el.querySelector('.pf-form').onsubmit = e => { e.preventDefault();
      const c = el.querySelector('#pfCoin').value.trim().toUpperCase().replace(/USDT$/, ''), qn = +el.querySelector('#pfQty').value, a = +el.querySelector('#pfAvg').value;
      if(!/^[A-Z0-9]{1,15}$/.test(c) || !(qn > 0) || !(a > 0)) return LC.toast('코인, 수량, 평단가를 확인해 주세요');
      const ex = this.rows.find(r => r.c === c);
      if(ex){ const tq = ex.q + qn; ex.a = (ex.a*ex.q + a*qn) / tq; ex.q = tq } else this.rows.push({ c, q:qn, a });
      store.set('pf', this.rows); e.target.reset(); this.refresh() };
    el.querySelector('.pf-list').onclick = e => { const b = e.target.closest('[data-del]'); if(b){ this.rows = this.rows.filter(r => r.c !== b.dataset.del); store.set('pf', this.rows); this.render() }
      const g = e.target.closest('[data-go]'); if(g) app.openSymbol(g.dataset.go + 'USDT', 'spot') };
    setInterval(() => { if(!this.el.hidden) this.refresh() }, 5000);
  },
  onShow(on){ if(on) this.refresh() },
  async refresh(){
    if(this.rows.length){ try{ const syms = JSON.stringify(this.rows.map(r => r.c + 'USDT'));
      (await LC.getJSON(`${LC.EP.spot.rest}/ticker/price?symbols=${encodeURIComponent(syms)}`)).forEach(x => this.px[x.symbol.replace(/USDT$/, '')] = +x.price) }catch(e){
      try{ (await LC.getJSON(`${LC.EP.spot.rest}/ticker/price`)).forEach(x => { if(x.symbol.endsWith('USDT')) this.px[x.symbol.slice(0, -4)] = +x.price }) }catch(e2){} } }
    this.render();
  },
  render(){
    let val = 0, cost = 0;
    const list = this.rows.map(r => { const p = this.px[r.c], v = p ? p*r.q : null, c = r.a*r.q; if(v != null){ val += v; cost += c }
      const pnl = v != null ? v - c : null;
      return `<div class="pp-row"><div class="pp-r1"><button class="lnk" data-go="${esc(r.c)}"><b>${esc(r.c)}</b></button><span class="num">${v != null ? LC.fmtN(v, 2) + ' USDT' : '가격 없음'}</span>
        <span class="num ${pnl >= 0 ? 'up' : 'down'}">${pnl != null ? (pnl >= 0 ? '+' : '') + LC.fmtN(pnl, 2) + ' (' + LC.fmtPct(pnl/c*100) + ')' : '-'}</span><button class="btn sm" data-del="${esc(r.c)}" aria-label="${esc(r.c)} 빼기">빼기</button></div>
        <div class="pp-r2 num dim">${r.q} 개 · 평단 ${LC.fmtPx(r.a)} · 지금 ${p ? LC.fmtPx(p) : '-'}</div></div>` }).join('');
    this.el.querySelector('.pf-list').innerHTML = list || '<div class="empty sm">위에서 보유 코인을 넣어 보세요</div>';
    const pnl = val - cost;
    this.el.querySelector('.pf-val').textContent = this.rows.length ? LC.fmtN(val, 2) : '-';
    this.el.querySelector('.pf-cost').textContent = this.rows.length ? LC.fmtN(cost, 2) : '-';
    this.el.querySelector('.pf-pnl').innerHTML = this.rows.length ? `<span class="${pnl >= 0 ? 'up' : 'down'}">${pnl >= 0 ? '+' : ''}${LC.fmtN(pnl, 2)} (${LC.fmtPct(cost ? pnl/cost*100 : 0)})</span>` : '-';
  }
};
LC.panels.push(PAPER, PF);
LC.paper = PAPER;
})();

;
/* js/journal.js */
/* 매매 일지: 어떤 근거로 들어갔는지, 진입·손절·목표·청산을 기록하고 내 장단점을 숫자로 보여 줘요.
   기록은 이 브라우저에 저장되고, 동기화 코드를 켜 두면 서버에도 같이 올라가요. */
(() => {
const { esc, store } = LC;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const REASONS = ['지지/저항','추세선','돌파','되돌림','이평선','피보나치','다이버전스','거래량 급증','패턴','펀딩비','청산 몰림','호가/체결','뉴스','고래 포지션'];
const MISTAKES = ['손절 안 지킴','너무 일찍 청산','추격 진입','물타기','과한 레버리지','계획 없이 진입','복수 매매','손절 너무 짧음','목표 욕심'];
const MOODS = ['','차분','자신감','불안','욕심','두려움','조급함','지루함'];
const STATUS = [['plan','계획'],['open','진행 중'],['closed','종료'],['cancel','취소']];
const toLocal = ms => ms ? new Date(ms - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';
const fromLocal = s => s ? new Date(s).getTime() : null;
const kst = (ms, o) => new Date(ms).toLocaleString('ko-KR', { timeZone:'Asia/Seoul', hour12:false, ...o });
const fmtR = v => v == null || !isFinite(v) ? '-' : (v > 0 ? '+' : '') + v.toFixed(2) + 'R';
const fmtP = v => v == null || !isFinite(v) ? '-' : (v > 0 ? '+' : '') + v.toFixed(2) + '%';
const cls = v => v > 0 ? 'up' : v < 0 ? 'down' : '';
/* 위험 계산: 계좌 × 위험% 만큼만 잃도록 손절 폭에 맞춘 포지션 규모 */
const riskCfg = () => Object.assign({ acct:null, pct:1 }, store.get('riskCfg', {}));
const sugSize = (entry, stop) => { const c = riskCfg(); if(!c.acct || !c.pct || !entry || !stop || entry === stop) return null; return c.acct * c.pct / 100 / (Math.abs(entry - stop) / entry) };
LC.riskSize = sugSize;
/* 차트 그림: 작은 JPEG로 줄여서 IndexedDB에 따로 보관해요 (최근 기록 300개까지).
   IndexedDB를 못 쓰는 브라우저면 예전처럼 localStorage에 30개까지 둬요 */
const IMG_KEY = 'lc_jrImg'; let IMGS = {}, IMG_DB = true, IMG_MAX = 300;
const imgsAll = () => IMGS;
const imgsSave = o => { const order = (store.get('journal', []) || []).slice().sort((a, b) => (b.openAt || b.at) - (a.openAt || a.at)).map(r => r.id);
  Object.keys(o).forEach(k => { if(!order.includes(k)) delete o[k] });
  let keep = order.filter(k => o[k]); while(keep.length > IMG_MAX) delete o[keep.pop()]; IMGS = o;
  if(IMG_DB) return LC.idb.set('jrImg', o).catch(() => LC.toast('차트 그림을 저장하지 못했어요. 저장 공간을 확인해 주세요.', 'alert', 7000));
  for(let i = 0; i < 30; i++){ try{ localStorage.setItem(IMG_KEY, JSON.stringify(o)); break }catch(e){ keep = order.filter(k => o[k]); if(!keep.length) break; delete o[keep.pop()] } } };
const imgsLoad = () => LC.idb.get('jrImg').then(v => { IMGS = v || {}; const old = localStorage.getItem(IMG_KEY);
    if(old){ try{ IMGS = { ...JSON.parse(old), ...IMGS } }catch(e){} return LC.idb.set('jrImg', IMGS).then(() => localStorage.removeItem(IMG_KEY)) } })
  .catch(() => { IMG_DB = false; IMG_MAX = 30; try{ IMGS = JSON.parse(localStorage.getItem(IMG_KEY)) || {} }catch(e){ IMGS = {} } })
  .then(() => { try{ J.render() }catch(e){} });
const snap = sym => { const v = LC.app && (LC.app.views.find(x => x.sym === sym && x.candles && x.candles.length) || null); if(!v) return null;
  try{ const c = v.snapCanvas(), k = Math.min(1, 640 / c.width), t = document.createElement('canvas'); t.width = Math.round(c.width * k); t.height = Math.round(c.height * k);
    const g = t.getContext('2d'); g.fillStyle = '#0b0c0f'; g.fillRect(0, 0, t.width, t.height); g.drawImage(c, 0, 0, t.width, t.height); return t.toDataURL('image/jpeg', .62) }catch(e){ return null } };
const bigImg = (src, title) => LC.modal(title, `<img src="${src}" style="width:100%;border-radius:8px;display:block">`, null, 'wide');
const I = p => `<svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;

/* 한 기록의 결과 계산 */
const calc = r => {
  const d = r.side === 'short' ? -1 : 1, o = {};
  if(r.entry && r.stop) o.risk = Math.abs(r.entry - r.stop) / r.entry * 100;
  if(r.entry && r.stop && r.target) o.plan = Math.abs(r.target - r.entry) / (Math.abs(r.entry - r.stop) || 1e-12);
  if(r.status === 'closed' && r.entry && r.exit){
    o.pct = (r.exit - r.entry) / r.entry * d * 100;
    o.roe = o.pct * (r.lev || 1);
    if(r.stop && r.stop !== r.entry) o.R = (r.exit - r.entry) * d / Math.abs(r.entry - r.stop);
    if(r.size) o.usd = r.size * o.pct / 100;
  }
  return o;
};

/* 기록 하나를 안전한 모양으로: 숫자 칸은 숫자 아니면 비우고, 상태·방향·태그도 정해진 값만 */
const NUMK = ['entry', 'stop', 'target', 'exit', 'size', 'lev', 'rating', 'at', 'openAt', 'closeAt', 'upd', 'ruleN'];
const cleanRec = r => { const o = { ...r };
  NUMK.forEach(k => { if(o[k] == null || o[k] === '') { o[k] = null; return } const n = +o[k]; o[k] = isFinite(n) ? n : null });
  if(!o.at) o.at = o.openAt || o.upd || 0;
  o.side = o.side === 'short' ? 'short' : 'long'; if(!['plan', 'open', 'closed', 'cancel'].includes(o.status)) o.status = o.exit != null ? 'closed' : 'open';
  ['reasons', 'mistakes', 'inds', 'rules'].forEach(k => { o[k] = Array.isArray(o[k]) ? o[k].filter(x => typeof x === 'string').map(x => x.slice(0, 40)) : [] });
  o.sym = String(o.sym || '').slice(0, 40); o.note = typeof o.note === 'string' ? o.note.slice(0, 4000) : '';
  return o };
/* 진입 전 체크리스트: 내 매매 규칙을 적어 두고, 기록할 때 지킨 것만 체크해요 */
const DEF_RULES = ['추세 방향과 같은 쪽', '손절가를 먼저 정함', '손익비 1.5 이상', '위험 1% 이하', '큰 경제 일정 확인'];
const rules = () => { const L = store.get('jrRules', null); return Array.isArray(L) ? L.filter(x => typeof x === 'string' && x.trim()).slice(0, 12) : DEF_RULES };
/* 연속 손실 브레이크: 오늘(한국 시간) 연달아 n번 잃으면 정한 시간 동안 쉬어 가요 */
const brkCfg = () => Object.assign({ on:true, n:2, mins:60 }, store.get('jrBrk', {}));
const dayKST = ms => new Date(ms + 9 * 36e5).toISOString().slice(0, 10);
const brkState = list => { const c = brkCfg(); if(!c.on) return null;
  const today = dayKST(Date.now()), C = list.filter(r => r.status === 'closed' && r.entry && r.exit && r.closeAt && dayKST(r.closeAt) === today).sort((a, b) => b.closeAt - a.closeAt);
  let n = 0; for(const r of C){ if(calc(r).pct <= 0) n++; else break }
  if(n < c.n) return { n, need:c.n, active:false };
  const until = C[0].closeAt + c.mins * 6e4; return { n, need:c.n, until, active: Date.now() < until, left: until - Date.now() } };
const fmtLeft = ms => { const m = Math.max(1, Math.ceil(ms / 6e4)); return m >= 60 ? Math.floor(m / 60) + '시간' + (m % 60 ? ' ' + m % 60 + '분' : '') : m + '분' };
const J = {
  id:'journal', label:'매매 일지', tab:'list', filter:'all', onlySym:false, period:'all',
  get list(){ const L = store.get('journal', []); return Array.isArray(L) ? L.filter(r => r && typeof r === 'object' && r.id).map(cleanRec) : [] },
  set list(v){ store.set('journal', v); this.render(); LC.srv && LC.srv.pushAlerts && LC.srv.pushAlerts(); this.app && this.app.views.forEach(x => x.drawings && x.drawings.updateBar()) },
  icon:'<path d="M6 3h11a1 1 0 011 1v16a1 1 0 01-1 1H6z"/><path d="M6 3a2 2 0 00-2 2v14a2 2 0 002 2"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  mount(el, app){
    this.el = el; this.app = app; this.show = store.get('jrShow', true);
    el.innerHTML = `<div class="jr">
      <div class="jr-top"><div class="sub-tabs jr-tabs"><button data-t="list">기록</button><button data-t="stat">분석</button></div>
        <span class="jr-sp"></span><button class="btn pri sm" id="jrNew">+ 새 기록</button><button class="jr-more" title="더 보기">${I('<circle cx="4" cy="9" r="1" fill="currentColor"/><circle cx="9" cy="9" r="1" fill="currentColor"/><circle cx="14" cy="9" r="1" fill="currentColor"/>')}</button></div>
      <div class="jr-body"></div></div>`;
    el.querySelector('.jr-tabs').onclick = e => { const b = e.target.closest('[data-t]'); if(b){ this.tab = b.dataset.t; this.render() } };
    el.querySelector('#jrNew').onclick = () => this.edit(null);
    el.querySelector('.jr-more').onclick = e => { const r = e.currentTarget.getBoundingClientRect();
      LC.ctxMenu(r.right - 220, r.bottom + 4, [[(this.show ? '✓ ' : '　') + '차트에 진입·청산 표시', () => { this.show = !this.show; store.set('jrShow', this.show) }],
        [(store.get('jrTg', true) ? '✓ ' : '　') + '진행 중 손절·목표 텔레그램 알림', () => { store.set('jrTg', !store.get('jrTg', true)); LC.srv && LC.srv.pushAlerts && LC.srv.pushAlerts() }],
        '-', ['내 매매 규칙 고치기…', () => this.rulesModal()], ['연속 손실 브레이크 설정…', () => this.brkModal()], '-',
        ['가상 매매 기록 가져오기', () => this.importPaper()], ['CSV로 내보내기', () => this.csv()]]) };
    /* 쉬어 가기 남은 시간을 1분마다 고쳐 그려요 */
    setInterval(() => { if(!document.hidden && this.el && !this.el.hidden && this.tab === 'list' && (this._brk || {}).active) this.render() }, 60000);
    el.querySelector('.jr-body').addEventListener('click', e => this.onClick(e));
    el.querySelector('.jr-body').addEventListener('change', e => { const t = e.target;
      if(t.dataset.f){ this.filter = t.value; this.render() } if(t.id === 'jrOnly'){ this.onlySym = t.checked; this.render() } if(t.dataset.per){ this.period = t.value; this.render() } });
    LC.overlays = LC.overlays || []; LC.overlays.push({ draw:(ctx, d, A) => this.drawOn(ctx, d, A) });
    this.render();
  },
  onShow(on){ if(on) this.render() },
  onSymbol(){ if(this.onlySym) this.render() },

  render(){
    if(!this.el) return;
    this.el.querySelectorAll('.jr-tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === this.tab));
    const B = this.el.querySelector('.jr-body');
    B.innerHTML = this.tab === 'list' ? this.listHtml() : this.statHtml();
  },
  listHtml(){
    const v = this.app && this.app.v; let L = this.list.slice().sort((a, b) => (b.openAt || b.at) - (a.openAt || a.at));
    if(this.filter !== 'all') L = L.filter(r => r.status === this.filter);
    if(this.onlySym && v) L = L.filter(r => r.sym === v.sym);
    const bs = this._brk = brkState(this.list);
    const banner = bs && bs.active ? `<div class="jr-brk"><b>쉬어 가는 중 · ${fmtLeft(bs.left)} 남음</b><small>오늘 연속 ${bs.n}번 손실이에요. 다음 진입은 잠깐 쉬고, 규칙대로인지 다시 보고 들어가요.</small></div>`
      : bs && bs.n > 0 && bs.n === bs.need - 1 ? `<div class="jr-brk soft"><small>오늘 연속 ${bs.n}번 손실 · 한 번 더 잃으면 ${brkCfg().mins}분 쉬어 가요</small></div>` : '';
    const head = banner + `<div class="jr-f"><select data-f="1">${[['all','전체'], ...STATUS].map(([k, n]) => `<option value="${k}" ${this.filter === k ? 'selected' : ''}>${n}</option>`).join('')}</select>
      <label class="chk"><input type="checkbox" id="jrOnly" ${this.onlySym ? 'checked' : ''}>이 종목만</label><span class="dim jr-n">${L.length}개</span></div>`;
    if(!L.length) return head + `<div class="empty">아직 기록이 없어요.<br>차트에서 <b>롱/숏 포지션</b> 도구로 진입·손절·목표를 그린 뒤<br>위쪽 막대의 <b>일지</b>를 누르거나, <b>+ 새 기록</b>으로 적어 보세요.</div>`;
    const IM = imgsAll();
    return head + L.map(r => { const c = calc(r), st = (STATUS.find(s => s[0] === r.status) || [, ''])[1];
      const res = r.status === 'closed' ? `<b class="num ${cls(c.pct)}">${c.R != null ? fmtR(c.R) : fmtP(c.pct)}</b><small class="num ${cls(c.pct)}">${fmtP(c.pct)}${c.usd != null ? ` · ${c.usd >= 0 ? '+' : '-'}$${Math.abs(c.usd) >= 1000 ? LC.fmtBig(Math.abs(c.usd)) : Math.abs(c.usd).toFixed(1)}` : ''}</small>`
        : `<span class="jr-st ${r.status}">${st}</span>${c.plan ? `<small class="dim num">계획 1:${c.plan.toFixed(2)}</small>` : ''}`;
      return `<div class="jr-row" data-id="${r.id}"><div class="jr-l"><div><b>${esc((r.sym || '').replace(/USDT$/, ''))}</b><i class="jr-side ${r.side}">${r.side === 'short' ? '숏' : '롱'}${r.lev > 1 ? ' ' + r.lev + 'x' : ''}</i>${r.tf ? `<small class="dim">${esc(r.tf)}</small>` : ''}${IM[r.id] && IM[r.id].some(Boolean) ? `<span class="jr-cam" title="차트 그림 있음">${I('<rect x="2" y="5" width="14" height="10" rx="2"/><circle cx="9" cy="10" r="2.6"/><path d="M6.5 5l1-2h3l1 2"/>')}</span>` : ''}</div>
        <small class="dim">${r.openAt ? kst(r.openAt, { month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit' }) : ''}${(r.reasons || []).length ? ' · ' + esc(r.reasons.slice(0, 3).join(', ')) : ''}</small>
        ${(r.mistakes || []).length ? `<small class="jr-mk">${esc(r.mistakes.join(', '))}</small>` : ''}</div>
        <div class="jr-r">${res}</div><button class="jr-go" data-go="1" title="차트에서 보기">${I('<path d="M3 13l4-4 3 3 5-6"/><path d="M11 6h4v4"/>')}</button></div>` }).join('');
  },
  onClick(e){
    const row = e.target.closest('.jr-row'); if(row){ const r = this.list.find(x => x.id === row.dataset.id); if(!r) return;
      if(e.target.closest('[data-go]')) return this.goto(r); return this.edit(r) }
    const g = e.target.closest('[data-gk]'); if(g){ this.tab = 'list'; this.render() }
  },
  goto(r){ const app = this.app, v = app && app.v; if(!v) return;
    if(r.tf && r.tf !== v.tf) v.tf = r.tf;
    app.openSymbol(r.sym, r.m || 'futures');
    if(r.openAt){ const t0 = Math.floor(r.openAt / 1000), t1 = Math.floor((r.closeAt || r.openAt) / 1000);
      const tryGo = (n) => { if(v.loadedSym !== r.sym || !v.candles.length){ if(n < 20) setTimeout(() => tryGo(n + 1), 300); return }
        const d = v.drawings, a = d.tToL(t0), b = d.tToL(t1); if(a == null) return; const pad = Math.max(30, (b - a) * 0.6);
        v.chart.timeScale().setVisibleLogicalRange({ from:a - pad, to:b + pad }) };
      setTimeout(() => tryGo(0), 300) } },

  /* 기록 창 (새로 쓰기 · 고치기) */
  edit(r, pre){
    const v = this.app && this.app.v, isNew = !r;
    r = r ? JSON.parse(JSON.stringify(r)) : Object.assign({ id:uid(), at:Date.now(), sym: v ? v.sym : 'BTCUSDT', m: v ? v.market : 'futures', tf: v ? v.tf : '', side:'long', status:'open', lev:1,
      openAt:Date.now(), reasons:[], mistakes:[], inds: v ? v.inds.filter(i => !i.hidden).map(i => i.def.label) : [] }, pre || {});
    const custom = store.get('jrTags', []), chips = (all, sel, k) => all.map(t => `<button type="button" class="jr-chip ${sel.includes(t) ? 'on' : ''}" data-${k}="${esc(t)}">${esc(t)}</button>`).join('');
    const num = (id, val, ph) => `<input class="inp num" type="number" step="any" min="0" id="${id}" value="${val == null ? '' : val}" placeholder="${ph || ''}">`;
    const RU = rules(), bs = brkState(this.list);
    const html = `<div class="jf">
      ${isNew && bs && bs.active ? `<div class="jr-brk"><b>쉬어 가는 시간이에요 · ${fmtLeft(bs.left)} 남음</b><small>오늘 연속 ${bs.n}번 손실 뒤예요. 이 진입이 내 규칙에 맞는지 아래 체크리스트로 한 번 더 보세요.</small></div>` : ''}
      <div class="jf-g3"><label>종목<input class="inp" id="jfSym" value="${esc(r.sym)}" maxlength="30"></label>
        <label>방향<div class="seg jf-side"><button type="button" data-s="long" class="${r.side !== 'short' ? 'on' : ''}">롱</button><button type="button" data-s="short" class="${r.side === 'short' ? 'on' : ''}">숏</button></div></label>
        <label>상태<select class="inp" id="jfSt">${STATUS.map(([k, n]) => `<option value="${k}" ${r.status === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
      <div class="jf-g4"><label>진입가${num('jfE', r.entry)}</label><label>손절가${num('jfS', r.stop)}</label><label>목표가${num('jfT', r.target)}</label>
        <label>청산가<div class="jf-in">${num('jfX', r.exit)}<button type="button" class="jf-now" title="지금 가격으로 청산">지금</button></div></label></div>
      <div class="jf-g4"><label>규모 (USDT)${num('jfSz', r.size, '선택')}</label><label>레버리지${num('jfLv', r.lev, '1')}</label>
        <label>진입 시각<input class="inp" type="datetime-local" id="jfO" value="${toLocal(r.openAt)}"></label><label>청산 시각<input class="inp" type="datetime-local" id="jfC" value="${toLocal(r.closeAt)}"></label></div>
      <div class="jf-g4 jf-risk"><label>내 계좌 (USDT)${num('jfAc', riskCfg().acct, '위험 계산용')}</label><label>한 번에 잃어도 되는 %${num('jfRk', riskCfg().pct, '1')}</label>
        <div class="jf-sug" id="jfSug"></div></div>
      <div class="jf-calc" id="jfCalc"></div>
      <h6>진입 전 체크 <small class="dim">내 규칙 중 지킨 것만 체크해요 · 분석에서 지킨 매매와 못 지킨 매매를 비교해요</small><button type="button" class="jf-now" id="jfRuEd">규칙 고치기</button></h6>
      <div class="jf-rules" id="jfRu">${RU.map((t, i) => `<label class="chk"><input type="checkbox" data-ru="${i}" ${(r.rules || []).includes(t) ? 'checked' : ''}>${esc(t)}</label>`).join('')}<span class="jf-rs dim" id="jfRs"></span></div>
      <h6>차트 그림 <small class="dim">새 기록은 지금 차트를 자동으로 담고, 청산할 때 한 장 더 담아요 · 그림은 용량이 커서 이 기기에만 저장돼요</small></h6><div class="jf-imgs" id="jfImgs"></div>
      <h6>진입 근거 <small class="dim">무엇을 보고 들어갔나요</small></h6><div class="jf-chips" id="jfR">${chips([...REASONS, ...custom], r.reasons, 'r')}<input class="inp jf-add" id="jfAdd" placeholder="+ 직접 추가 (Enter)" maxlength="20"></div>
      <h6>아쉬운 점 <small class="dim">해당하면 골라 두면 분석에 쓰여요</small></h6><div class="jf-chips" id="jfM">${chips(MISTAKES, r.mistakes, 'k')}</div>
      <div class="jf-g3"><label>그때 마음<select class="inp" id="jfMd">${MOODS.map(m => `<option ${r.mood === m ? 'selected' : ''} value="${m}">${m || '고르기'}</option>`).join('')}</select></label>
        <label>시간 단위<input class="inp" id="jfTf" value="${esc(r.tf || '')}" maxlength="6"></label>
        <label>스스로 점수<select class="inp" id="jfRt">${['', '1', '2', '3', '4', '5'].map(x => `<option ${String(r.rating || '') === x ? 'selected' : ''} value="${x}">${x ? '★'.repeat(+x) : '고르기'}</option>`).join('')}</select></label></div>
      <label class="jf-full">메모<textarea class="inp" id="jfN" rows="3" maxlength="2000" placeholder="진입 이유, 시나리오, 끝나고 느낀 점">${esc(r.note || '')}</textarea></label>
      ${r.inds && r.inds.length ? `<p class="muted jf-inds">기록할 때 켜져 있던 지표: ${esc(r.inds.join(', '))}</p>` : ''}
      <div class="row-end">${isNew ? '' : '<button class="btn" id="jfDel">지우기</button>'}<span style="flex:1"></span><button class="btn" id="jfCancel">취소</button><button class="btn pri" id="jfOk">${isNew ? '기록하기' : '저장'}</button></div></div>`;
    const IMG = (imgsAll()[r.id] || [null, null]).slice(); let imgDirty = false;
    LC.modal(isNew ? '매매 기록' : '매매 기록 고치기', html, (mb, close) => {
      const q = s => mb.querySelector(s), val = id => { const x = parseFloat(q(id).value); return isFinite(x) && x > 0 ? x : null };
      const drawImgs = () => { q('#jfImgs').innerHTML = ['진입 때', '청산 때'].map((n, i) => IMG[i]
          ? `<div class="jf-im"><img src="${IMG[i]}" data-big="${i}" alt="${n} 차트"><span>${n}</span><button type="button" data-rm="${i}" title="빼기">✕</button></div>`
          : `<button type="button" class="jf-im empty" data-cap="${i}"><b>📷</b><span>${n} 차트 담기</span><small class="dim">지금 보고 있는 ${esc(r.sym)} 차트</small></button>`).join('') };
      q('#jfImgs').onclick = e => { const t = e.target, cap = t.closest('[data-cap]'), rm = t.closest('[data-rm]'), big = t.closest('[data-big]');
        if(cap){ const d = snap(q('#jfSym').value.trim().toUpperCase() || r.sym); if(d){ IMG[+cap.dataset.cap] = d; imgDirty = true; drawImgs() } else LC.toast('지금 열려 있는 차트에 이 종목이 없어요. 차트를 이 종목으로 바꾼 뒤 담아 주세요.', '', 4000) }
        if(rm){ IMG[+rm.dataset.rm] = null; imgDirty = true; drawImgs() }
        if(big) bigImg(big.src, ['진입 때', '청산 때'][+big.dataset.big] + ' · ' + r.sym) };
      drawImgs();
      const read = () => { r.sym = q('#jfSym').value.trim().toUpperCase() || r.sym; r.status = q('#jfSt').value;
        r.entry = val('#jfE'); r.stop = val('#jfS'); r.target = val('#jfT'); r.exit = val('#jfX'); r.size = val('#jfSz'); r.lev = val('#jfLv') || 1;
        r.openAt = fromLocal(q('#jfO').value); r.closeAt = fromLocal(q('#jfC').value); r.mood = q('#jfMd').value; r.tf = q('#jfTf').value.trim(); r.rating = +q('#jfRt').value || null; r.note = q('#jfN').value;
        r.rules = [...mb.querySelectorAll('#jfRu [data-ru]:checked')].map(x => RU[+x.dataset.ru]); r.ruleN = RU.length;
        q('#jfRs').innerHTML = RU.length ? `<b class="${r.rules.length === RU.length ? 'up' : r.rules.length < RU.length / 2 ? 'down' : ''}">${r.rules.length} / ${RU.length}</b> 지킴` : '';
        r.reasons = [...mb.querySelectorAll('#jfR .on')].map(b => b.dataset.r); r.mistakes = [...mb.querySelectorAll('#jfM .on')].map(b => b.dataset.k);
        if(r.exit && r.status === 'open') r.status = 'closed';
        const ac = val('#jfAc'), rk = val('#jfRk'); store.set('riskCfg', { acct:ac, pct:rk || 1 });
        const sz = sugSize(r.entry, r.stop);
        q('#jfSug').innerHTML = sz ? `<small>손절 나면 <b class="num">$${(ac * (rk || 1) / 100).toFixed(1)}</b> 잃는 규모</small><b class="num">$${sz >= 1e4 ? LC.fmtBig(sz) : sz.toFixed(0)}</b><small class="dim num">증거금 $${(sz / (r.lev || 1)).toFixed(0)} (${r.lev || 1}x)</small><button type="button" class="jf-now" id="jfUse">규모에 넣기</button>`
          : '<small class="dim">계좌와 위험 %를 넣으면 손절 폭에 맞는 진입 규모를 알려 줘요</small>';
        const use = q('#jfUse'); if(use) use.onclick = () => { q('#jfSz').value = Math.round(sz); read() };
        const c = calc(r), warn = r.entry && r.stop && ((r.side === 'long') !== (r.stop < r.entry)) ? '<span class="down">손절가가 진입가 반대쪽에 있어요</span>' : '';
        q('#jfCalc').innerHTML = [c.risk != null ? `손절까지 <b class="num">${c.risk.toFixed(2)}%</b>${r.lev > 1 ? ` <small class="dim">(증거금 ${(c.risk * r.lev).toFixed(1)}%)</small>` : ''}` : '',
          c.plan != null ? `계획 손익비 <b class="num">1 : ${c.plan.toFixed(2)}</b>` : '', c.pct != null ? `결과 <b class="num ${cls(c.pct)}">${c.R != null ? fmtR(c.R) + ' · ' : ''}${fmtP(c.pct)}</b>${c.usd != null ? ` <b class="num ${cls(c.usd)}">${c.usd >= 0 ? '+' : '-'}$${Math.abs(c.usd).toFixed(2)}</b>` : ''}` : '', warn].filter(Boolean).join('<i>·</i>') || '<span class="dim">진입가와 손절가를 넣으면 위험과 손익비를 계산해 줘요</span>' };
      mb.addEventListener('input', read); mb.addEventListener('change', read);
      q('.jf-side').onclick = e => { const b = e.target.closest('[data-s]'); if(!b) return; r.side = b.dataset.s; mb.querySelectorAll('.jf-side button').forEach(x => x.classList.toggle('on', x === b)); read() };
      mb.querySelectorAll('.jf-chips').forEach(c => c.onclick = e => { const b = e.target.closest('.jf-chip'); if(b){ b.classList.toggle('on'); read() } });
      q('#jfAdd').onkeydown = e => { if(e.key !== 'Enter') return; e.preventDefault(); const t = e.target.value.trim(); if(!t) return;
        const L = store.get('jrTags', []); if(!REASONS.includes(t) && !L.includes(t)){ L.push(t); store.set('jrTags', L.slice(-30)) }
        const ex = [...mb.querySelectorAll('#jfR .jf-chip')].find(b => b.dataset.r === t);
        if(ex) ex.classList.add('on'); else e.target.insertAdjacentHTML('beforebegin', `<button type="button" class="jr-chip jf-chip on" data-r="${esc(t)}">${esc(t)}</button>`);
        e.target.value = ''; read() };
      mb.querySelectorAll('.jr-chip').forEach(b => b.classList.add('jf-chip'));
      q('.jf-now').onclick = () => { const vv = this.app.views.find(x => x.sym === q('#jfSym').value.trim().toUpperCase() && x.last) || (this.app.v && this.app.v.sym === r.sym ? this.app.v : null);
        const px = vv && vv.last ? vv.last.close : ((this.app.tickers[r.m || 'futures'] || {})[r.sym] || {}).c; if(px){ q('#jfX').value = +(+px).toFixed(vv && vv.prec != null ? vv.prec : 6); q('#jfC').value = toLocal(Date.now()); q('#jfSt').value = 'closed'; read() } };
      if(!isNew) q('#jfDel').onclick = () => { this.list = this.list.filter(x => x.id !== r.id); const o = imgsAll(); delete o[r.id]; imgsSave(o); close() };
      q('#jfRuEd').onclick = () => this.rulesModal();
      q('#jfCancel').onclick = close;
      q('#jfOk').onclick = () => { read(); const L = this.list.filter(x => x.id !== r.id); r.upd = Date.now(); L.push(r);
        const wasClosed = !isNew && (this.list.find(x => x.id === r.id) || {}).status === 'closed';
        if(isNew && !IMG[0] && !pre?.noShot){ const d = snap(r.sym); if(d){ IMG[0] = d; imgDirty = true } }
        if(r.status === 'closed' && !wasClosed && !IMG[1] && (!isNew || IMG[0])){ const d = snap(r.sym); if(d && d !== IMG[0]){ IMG[1] = d; imgDirty = true } }
        const b0 = brkState(this.list);
        this.list = L; const b1 = brkState(this.list);
        if(b1 && b1.active && !(b0 && b0.active)) setTimeout(() => LC.toast(`오늘 연속 ${b1.n}번 손실이에요. ${brkCfg().mins}분 쉬어 가요. 차트에서 잠깐 떨어져 보세요.`, 'alert', 9000), 400);
        if(imgDirty){ const o = imgsAll(); if(IMG[0] || IMG[1]) o[r.id] = IMG; else delete o[r.id]; imgsSave(o) } close();
        LC.toast(isNew ? '매매 일지에 기록했어요' : '저장했어요', 'ok', 2500); if(isNew && this.app) this.app.showPanel && this.app.showPanel('journal') };
      read();
    }, 'wide');
  },
  rulesModal(){
    LC.modal('내 매매 규칙', `<p class="muted" style="margin:0 0 8px">한 줄에 하나씩, 진입 전에 꼭 확인할 것을 적어요 (12개까지). 기록 창에서 지킨 것만 체크하면 분석에서 지킨 매매와 못 지킨 매매를 비교해 줘요.</p>
      <textarea class="inp" id="ruTa" rows="8" maxlength="600">${esc(rules().join('\n'))}</textarea><div class="row-end"><button class="btn" id="ruDef">기본으로</button><span style="flex:1"></span><button class="btn pri" id="ruOk">저장</button></div>`, (mb, close) => {
      mb.querySelector('#ruDef').onclick = () => { mb.querySelector('#ruTa').value = DEF_RULES.join('\n') };
      mb.querySelector('#ruOk').onclick = () => { const L = [...new Set(mb.querySelector('#ruTa').value.split('\n').map(x => x.trim().slice(0, 40)).filter(Boolean))].slice(0, 12);
        store.set('jrRules', L); close(); LC.toast('규칙을 저장했어요. 새로 여는 기록 창부터 보여요', 'ok', 2500) } }, 'mid') },
  brkModal(){ const c = brkCfg();
    LC.modal('연속 손실 브레이크', `<p class="muted" style="margin:0 0 10px">오늘(한국 시간) 연달아 정한 횟수만큼 손실로 끝나면, 마지막 청산부터 정한 시간 동안 일지와 기록 창에 "쉬어 가기"를 띄워요. 감정 매매를 막는 장치예요.</p>
      <label class="chk"><input type="checkbox" id="bkOn" ${c.on ? 'checked' : ''}> 켜기</label>
      <div class="jf-g3" style="margin-top:10px"><label>연속 손실<select class="inp" id="bkN">${[2, 3, 4, 5].map(n => `<option ${c.n === n ? 'selected' : ''} value="${n}">${n}번</option>`).join('')}</select></label>
      <label>쉬는 시간<select class="inp" id="bkM">${[15, 30, 60, 120, 240].map(n => `<option ${c.mins === n ? 'selected' : ''} value="${n}">${n >= 60 ? n / 60 + '시간' : n + '분'}</option>`).join('')}</select></label></div>
      <div class="row-end"><span style="flex:1"></span><button class="btn pri" id="bkOk">저장</button></div>`, (mb, close) => {
      mb.querySelector('#bkOk').onclick = () => { store.set('jrBrk', { on: mb.querySelector('#bkOn').checked, n: +mb.querySelector('#bkN').value, mins: +mb.querySelector('#bkM').value }); close(); this.render() } }, 'mid') },
  /* 포지션 작도에서 바로 기록 */
  fromPos(it, v){
    const e = it.pts[0].p, s = it.pts[1].p, t = it.pts[2] ? it.pts[2].p : e + 2 * (e - s);
    const old = it.jid && this.list.find(x => x.id === it.jid);
    if(old) return this.edit(old);
    const id = uid(); it.jid = id; v.drawings.save();
    this.edit(null, { id, sym:v.sym, m:v.market, tf:v.tf, side: t > e ? 'long' : 'short', entry:+e.toFixed(v.prec), stop:+s.toFixed(v.prec), target:+t.toFixed(v.prec), openAt: it.pts[0].t * 1000, status:'open' });
  },
  importPaper(){
    const P = (store.get('paper', {}) || {}).hist || [], L = this.list, have = new Set(L.filter(x => x.src).map(x => x.src)); let n = 0;
    P.forEach(h => { const src = 'paper:' + h.t + ':' + h.sym; if(have.has(src)) return; n++;
      L.push({ id:uid(), src, at:Date.now(), sym:h.sym, m:'futures', side:h.side, lev:h.lev, entry:h.entry, exit:h.exit, status:'closed', closeAt:h.t, openAt:h.t, reasons:[], mistakes:[], note:'가상 매매에서 가져옴 (' + (h.reason || '') + ')' }) });
    this.list = L; LC.toast(n ? `가상 매매 기록 ${n}개를 가져왔어요` : '새로 가져올 가상 매매 기록이 없어요', 'ok', 3000);
  },
  csv(){
    const H = ['종목','방향','상태','진입가','손절가','목표가','청산가','규모','레버리지','진입 시각','청산 시각','R','손익%','손익USDT','진입 근거','아쉬운 점','마음','점수','메모'];
    const q = x => '"' + String(x == null ? '' : x).replace(/"/g, '""') + '"';
    const rows = this.list.map(r => { const c = calc(r); return [r.sym, r.side === 'short' ? '숏' : '롱', r.status, r.entry, r.stop, r.target, r.exit, r.size, r.lev, r.openAt ? kst(r.openAt) : '', r.closeAt ? kst(r.closeAt) : '',
      c.R != null ? c.R.toFixed(3) : '', c.pct != null ? c.pct.toFixed(3) : '', c.usd != null ? c.usd.toFixed(2) : '', (r.reasons || []).join('|'), (r.mistakes || []).join('|'), r.mood, r.rating, r.note].map(q).join(',') });
    const u = URL.createObjectURL(new Blob(['\ufeff' + [H.map(q).join(','), ...rows].join('\n')], { type:'text/csv' })); LC.download('매매일지.csv', u); setTimeout(() => URL.revokeObjectURL(u), 5000);
  },

  /* 분석 */
  statHtml(){
    const now = Date.now(), cut = { all:0, '90':90, '30':30, '7':7 }[this.period] || 0;
    const C = this.list.filter(r => r.status === 'closed' && r.entry && r.exit && (!cut || (r.closeAt || r.openAt || r.at) >= now - cut * 864e5))
      .sort((a, b) => (a.closeAt || a.openAt || a.at) - (b.closeAt || b.openAt || b.at)).map(r => ({ r, c:calc(r) }));
    const per = `<div class="jr-f"><select data-per="1">${[['all','전체 기간'],['90','최근 90일'],['30','최근 30일'],['7','최근 7일']].map(([k, n]) => `<option value="${k}" ${this.period === k ? 'selected' : ''}>${n}</option>`).join('')}</select><span class="dim jr-n">끝난 매매 ${C.length}개</span></div>`;
    if(!C.length) return per + '<div class="empty">끝난 매매(청산가가 적힌 기록)가 생기면 여기서 승률, 손익비, 잘 되는 근거와 반복되는 실수를 보여 줘요.</div>';
    const S = list => { const n = list.length, w = list.filter(x => x.c.pct > 0), l = list.filter(x => x.c.pct <= 0), Rs = list.filter(x => x.c.R != null);
      const avg = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
      return { n, win: w.length / n * 100, avgP: avg(list.map(x => x.c.pct)), avgR: Rs.length ? avg(Rs.map(x => x.c.R)) : null, rN: Rs.length,
        aw: avg(w.map(x => x.c.pct)), al: avg(l.map(x => x.c.pct)), usd: list.some(x => x.c.usd != null) ? list.reduce((s, x) => s + (x.c.usd || 0), 0) : null } };
    const T = S(C); let streak = 0, worst = 0; C.forEach(x => { streak = x.c.pct <= 0 ? streak + 1 : 0; worst = Math.max(worst, streak) });
    const kept = C.filter(x => !(x.r.mistakes || []).includes('손절 안 지킴')).length / C.length * 100;
    const plans = C.filter(x => x.c.plan != null), planAvg = plans.length ? plans.reduce((s, x) => s + x.c.plan, 0) / plans.length : null;
    const kpi = (n, v, c, sub) => `<div class="jk"><small>${n}</small><b class="num ${c || ''}">${v}</b>${sub ? `<small class="dim">${sub}</small>` : ''}</div>`;
    const kpis = `<div class="jks">${kpi('승률', T.win.toFixed(0) + '%', '', `${C.filter(x => x.c.pct > 0).length}승 ${C.filter(x => x.c.pct <= 0).length}패`)}
      ${kpi('평균 결과', T.avgR != null ? fmtR(T.avgR) : fmtP(T.avgP), cls(T.avgR != null ? T.avgR : T.avgP), T.avgR != null ? '한 번 매매당 (손절폭 = 1R)' : '한 번 매매당')}
      ${kpi('손익비', T.aw != null && T.al ? (T.aw / Math.abs(T.al)).toFixed(2) : '-', '', '평균 수익 ÷ 평균 손실')}
      ${kpi(T.usd != null ? '총 손익' : '총 손익 %', T.usd != null ? (T.usd >= 0 ? '+$' : '-$') + Math.abs(T.usd).toFixed(1) : fmtP(C.reduce((s, x) => s + x.c.pct, 0)), cls(T.usd != null ? T.usd : T.avgP))}
      ${kpi('최대 연속 손실', worst + '번')}${kpi('손절 지킨 비율', kept.toFixed(0) + '%', kept >= 90 ? 'up' : kept < 70 ? 'down' : '')}
      ${planAvg != null ? kpi('계획 손익비 평균', '1 : ' + planAvg.toFixed(2)) : ''}
      ${(() => { const W = C.filter(x => x.r.ruleN); if(!W.length) return ''; const f = W.filter(x => x.r.rules.length >= x.r.ruleN).length / W.length * 100; return kpi('규칙 모두 지킨 비율', f.toFixed(0) + '%', f >= 80 ? 'up' : f < 50 ? 'down' : '', `체크한 매매 ${W.length}개 중`) })()}</div>`;
    /* 누적 손익 곡선 */
    let acc = 0; const pts = [0, ...C.map(x => acc += (x.c.R != null && T.rN === C.length ? x.c.R : x.c.pct))], lo = Math.min(...pts), hi = Math.max(...pts), W = 300, H = 70;
    const xy = pts.map((p, i) => `${(i / (pts.length - 1 || 1) * W).toFixed(1)},${(H - (p - lo) / ((hi - lo) || 1) * (H - 6) - 3).toFixed(1)}`).join(' '), z = H - (0 - lo) / ((hi - lo) || 1) * (H - 6) - 3;
    const curve = `<h6>누적 결과 <small class="dim">${T.rN === C.length ? 'R 기준' : '% 기준'}</small></h6><svg class="jr-eq" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><line x1="0" x2="${W}" y1="${z}" y2="${z}" stroke="var(--line2)" stroke-dasharray="3 3"/><polyline points="${xy}" fill="none" stroke="var(--${acc >= 0 ? 'up' : 'down'})" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>`;
    /* 묶어 보기 */
    const grp = keyFn => { const m = new Map(); C.forEach(x => [].concat(keyFn(x.r) || []).forEach(k => { if(k === '' || k == null) return; if(!m.has(k)) m.set(k, []); m.get(k).push(x) }));
      return [...m.entries()].map(([k, l]) => ({ k, ...S(l) })).sort((a, b) => b.n - a.n) };
    const HOUR = r => { const h = +kst(r.openAt || r.closeAt || r.at, { hour:'2-digit' }).replace(/\D/g, '') % 24; return h < 6 ? '새벽 (0~6시)' : h < 12 ? '오전 (6~12시)' : h < 18 ? '오후 (12~18시)' : '저녁 (18~24시)' };
    const DAY = r => '일월화수목금토'[new Date(new Date(r.openAt || r.closeAt || r.at).toLocaleString('en-US', { timeZone:'Asia/Seoul' })).getDay()] + '요일';
    const G = { '진입 근거': grp(r => r.reasons), '아쉬운 점': grp(r => r.mistakes && r.mistakes.length ? r.mistakes : ['없음']), '방향': grp(r => r.side === 'short' ? '숏' : '롱'),
      '시간대': grp(HOUR), '요일': grp(DAY), '종목': grp(r => (r.sym || '').replace(/USDT$/, '')), '시간 단위': grp(r => r.tf), '그때 마음': grp(r => r.mood),
      '진입 전 체크': grp(r => !r.ruleN ? null : r.rules.length >= r.ruleN ? '규칙 모두 지킴' : '규칙 일부 못 지킴'),
      '빠뜨린 규칙': grp(r => !r.ruleN ? null : rules().filter(t => !r.rules.includes(t))) };
    const metric = g => g.avgR != null && g.rN === g.n ? g.avgR : g.avgP, mfmt = g => g.avgR != null && g.rN === g.n ? fmtR(g.avgR) : fmtP(g.avgP);
    const table = (name, rows) => rows.length ? `<h6>${name}</h6><div class="jt"><div class="jt-h"><span></span><span>횟수</span><span>승률</span><span>평균</span></div>${rows.slice(0, 8).map(g => `<div class="jt-r"><span>${esc(g.k)}</span><span class="num">${g.n}</span><span class="num">${g.win.toFixed(0)}%</span><span class="num ${cls(metric(g))}">${mfmt(g)}</span></div>`).join('')}</div>` : '';
    /* 장점 · 단점 짚어 주기 */
    const tips = [], cand = [];
    ['진입 근거','방향','시간대','요일','종목','시간 단위','그때 마음'].forEach(n => G[n].filter(g => g.n >= 3).forEach(g => cand.push({ ...g, gn:n, m:metric(g) })));
    const best = cand.filter(g => g.m > 0).sort((a, b) => b.m - a.m).slice(0, 2), worstG = cand.filter(g => g.m < 0).sort((a, b) => a.m - b.m).slice(0, 2);
    best.forEach(g => tips.push(`<li class="good"><b>키울 점</b> ${esc(g.gn)} '${esc(g.k)}' 매매가 잘 돼요. ${g.n}번 · 승률 ${g.win.toFixed(0)}% · 평균 ${mfmt(g)}</li>`));
    worstG.forEach(g => tips.push(`<li class="bad"><b>고칠 점</b> ${esc(g.gn)} '${esc(g.k)}' 매매에서 잃고 있어요. ${g.n}번 · 승률 ${g.win.toFixed(0)}% · 평균 ${mfmt(g)}</li>`));
    const mk = G['아쉬운 점'].filter(g => g.k !== '없음').sort((a, b) => b.n - a.n)[0], clean = G['아쉬운 점'].find(g => g.k === '없음');
    if(mk) tips.push(`<li class="bad"><b>반복되는 실수</b> '${esc(mk.k)}' ${mk.n}번, 그때 평균 ${mfmt(mk)}${clean ? `. 실수 없이 한 매매는 평균 ${mfmt(clean)}이에요` : ''}</li>`);
    if(T.aw != null && T.al && T.win < 50 && T.aw / Math.abs(T.al) < 1) tips.push('<li class="bad"><b>구조</b> 승률도 50%가 안 되고 손익비도 1보다 낮아요. 목표를 더 멀리 두거나 진입을 더 골라 보세요.</li>');
    if(planAvg != null && T.aw != null && T.al && T.aw / Math.abs(T.al) < planAvg * 0.6) tips.push(`<li class="bad"><b>계획과 실제</b> 계획 손익비는 1:${planAvg.toFixed(2)}인데 실제는 ${(T.aw / Math.abs(T.al)).toFixed(2)}이에요. 목표 전에 일찍 나오거나 손절을 늦게 하고 있을 수 있어요.</li>`);
    { const g = G['진입 전 체크'], ok = g.find(x => x.k === '규칙 모두 지킴'), no = g.find(x => x.k === '규칙 일부 못 지킴');
      if(ok && no && ok.n >= 3 && no.n >= 3) tips.push(`<li class="${metric(ok) > metric(no) ? 'good' : ''}"><b>규칙</b> 규칙을 다 지킨 매매는 평균 ${mfmt(ok)} (승률 ${ok.win.toFixed(0)}%), 못 지킨 매매는 평균 ${mfmt(no)} (승률 ${no.win.toFixed(0)}%)예요.${metric(ok) > metric(no) ? ' 규칙이 돈을 벌어 주고 있어요.' : ' 규칙 자체를 다시 볼 때일 수 있어요.'}</li>`);
      const miss = G['빠뜨린 규칙'].filter(x => x.n >= 3 && metric(x) < 0).sort((a, b) => metric(a) - metric(b))[0];
      if(miss) tips.push(`<li class="bad"><b>자주 빠뜨리는 규칙</b> '${esc(miss.k)}' 규칙을 빠뜨린 매매가 ${miss.n}번이고, 그때 평균 ${mfmt(miss)}예요.</li>`) }
    if(C.length < 10) tips.push(`<li><b>참고</b> 끝난 매매가 ${C.length}개예요. 10개, 30개가 넘을수록 분석이 믿을 만해져요. 같은 묶음이 3번 넘게 나와야 키울 점·고칠 점에 떠요.</li>`);
    return per + kpis + curve + (tips.length ? `<h6>짚어 주기</h6><ul class="jr-tips">${tips.join('')}</ul>` : '') + Object.entries(G).map(([n, rows]) => table(n, rows)).join('');
  },

  /* 차트 위에 진입(▲▼)과 청산(●)을 점선으로 이어 보여 줘요 */
  drawOn(ctx, d, A){
    if(!this.show || !d.v || d.v.replay) return;
    const L = this.list.filter(r => r.sym === d.v.sym && r.entry && r.openAt && r.status !== 'cancel'); if(!L.length) return;
    ctx.save(); ctx.setLineDash([]);
    L.forEach(r => { const x0 = d.tToX(r.openAt / 1000), y0 = d.pToY(r.entry); if(x0 == null || y0 == null) return;
      const long = r.side !== 'short', c = calc(r), col = r.status === 'closed' ? (c.pct > 0 ? '#5b9cf6' : '#f0616d') : '#f0b90b';
      if(r.status === 'closed' && r.exit && r.closeAt){ const x1 = d.tToX(r.closeAt / 1000), y1 = d.pToY(r.exit);
        if(x1 != null && y1 != null){ ctx.strokeStyle = col; ctx.globalAlpha = .8; ctx.setLineDash([4, 3]); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); ctx.setLineDash([]);
          ctx.globalAlpha = 1; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x1, y1, 4, 0, 7); ctx.fill();
          d.label(ctx, c.R != null ? fmtR(c.R) : fmtP(c.pct), x1 + 7, y1, col, '#0b0c0f') } }
      ctx.globalAlpha = 1; ctx.fillStyle = long ? '#5b9cf6' : '#f0616d'; ctx.beginPath();
      if(long){ ctx.moveTo(x0, y0 + 3); ctx.lineTo(x0 - 6, y0 + 12); ctx.lineTo(x0 + 6, y0 + 12) } else { ctx.moveTo(x0, y0 - 3); ctx.lineTo(x0 - 6, y0 - 12); ctx.lineTo(x0 + 6, y0 - 12) }
      ctx.closePath(); ctx.fill();
      if(r.status === 'open' && r.stop){ const ys = d.pToY(r.stop); if(ys != null){ ctx.strokeStyle = '#f0616d'; ctx.globalAlpha = .7; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(x0, ys); ctx.lineTo(A.w, ys); ctx.stroke(); ctx.setLineDash([]) } }
      if(r.status === 'open' && r.target){ const yt = d.pToY(r.target); if(yt != null){ ctx.strokeStyle = '#5b9cf6'; ctx.globalAlpha = .7; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(x0, yt); ctx.lineTo(A.w, yt); ctx.stroke(); ctx.setLineDash([]) } }
    });
    ctx.restore();
  }
};
LC.journal = J; imgsLoad();
LC.panels.push(J);
})();

;
/* js/backtest.js */
/* 간단 백테스트: 지금 차트에 불러온 봉으로 정해진 규칙을 돌려서 승률·손익·최대 낙폭을 보여 줘요.
   신호는 봉이 닫힐 때 보고, 진입은 다음 봉 시가로 해요. 손절·목표는 봉 안에서 닿으면 그 값으로 나가고,
   한 봉에서 둘 다 닿으면 손절로 쳐요 (보수적으로). 수수료는 진입·청산 때 한 번씩 빼요. */
(() => {
const { esc, store } = LC;
const sma = (v, p) => { const o = new Array(v.length).fill(null); let s = 0; for(let i = 0; i < v.length; i++){ s += v[i]; if(i >= p) s -= v[i - p]; if(i >= p - 1) o[i] = s / p } return o };
const ema = (v, p) => { const o = new Array(v.length).fill(null), k = 2 / (p + 1); let e = null; for(let i = 0; i < v.length; i++){ if(i < p - 1) continue; if(e == null){ let s = 0; for(let j = i - p + 1; j <= i; j++) s += v[j]; e = s / p } else e = v[i] * k + e * (1 - k); o[i] = e } return o };
const rsi = (v, p) => { const o = new Array(v.length).fill(null); let g = 0, l = 0;
  for(let i = 1; i < v.length; i++){ const d = v[i] - v[i - 1], up = Math.max(d, 0), dn = Math.max(-d, 0);
    if(i <= p){ g += up; l += dn; if(i === p){ g /= p; l /= p; o[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l) } }
    else { g = (g * (p - 1) + up) / p; l = (l * (p - 1) + dn) / p; o[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l) } } return o };
const sd = (v, p, m) => v.map((_, i) => { if(m[i] == null) return null; let s = 0; for(let j = i - p + 1; j <= i; j++) s += (v[j] - m[i]) ** 2; return Math.sqrt(s / p) });

/* 전략: 각 봉이 닫힐 때 +1(롱 신호) / -1(숏 신호) / 0 */
const STRATS = {
  ma:  { name:'이평선 교차', desc:'빠른 이평이 느린 이평을 위로 뚫으면 롱, 아래로 뚫으면 숏', params:[['fast','빠른 이평', 9], ['slow','느린 이평', 21], ['type','종류', 'EMA', ['EMA','SMA']]],
    sig(c, p){ const cl = c.map(b => b.close), f = p.type === 'SMA' ? sma(cl, +p.fast) : ema(cl, +p.fast), s = p.type === 'SMA' ? sma(cl, +p.slow) : ema(cl, +p.slow);
      return c.map((_, i) => i && f[i] != null && s[i] != null && f[i - 1] != null && s[i - 1] != null ? (f[i - 1] <= s[i - 1] && f[i] > s[i] ? 1 : f[i - 1] >= s[i - 1] && f[i] < s[i] ? -1 : 0) : 0) } },
  rsi: { name:'RSI 되돌림', desc:'RSI가 과매도 선을 아래에서 위로 넘으면 롱, 과매수 선을 위에서 아래로 넘으면 숏', params:[['len','기간', 14], ['lo','과매도', 30], ['hi','과매수', 70]],
    sig(c, p){ const r = rsi(c.map(b => b.close), +p.len); return c.map((_, i) => i && r[i] != null && r[i - 1] != null ? (r[i - 1] < +p.lo && r[i] >= +p.lo ? 1 : r[i - 1] > +p.hi && r[i] <= +p.hi ? -1 : 0) : 0) } },
  brk: { name:'N봉 돌파', desc:'종가가 앞선 N봉 최고가를 넘으면 롱, 최저가 아래로 내려가면 숏', params:[['n','봉 수', 20]],
    sig(c, p){ const n = +p.n; return c.map((b, i) => { if(i < n) return 0; let hi = -Infinity, lo = Infinity; for(let j = i - n; j < i; j++){ hi = Math.max(hi, c[j].high); lo = Math.min(lo, c[j].low) } return b.close > hi ? 1 : b.close < lo ? -1 : 0 }) } },
  bb:  { name:'볼린저 밴드 반등', desc:'종가가 아래 밴드 밖에서 안으로 들어오면 롱, 위 밴드 밖에서 안으로 들어오면 숏', params:[['len','기간', 20], ['k','폭 (표준편차)', 2]],
    sig(c, p){ const cl = c.map(b => b.close), m = sma(cl, +p.len), s = sd(cl, +p.len, m), k = +p.k;
      return c.map((b, i) => { if(!i || m[i] == null || m[i - 1] == null) return 0; const lo0 = m[i - 1] - k * s[i - 1], lo1 = m[i] - k * s[i], hi0 = m[i - 1] + k * s[i - 1], hi1 = m[i] + k * s[i];
        return cl[i - 1] < lo0 && cl[i] >= lo1 ? 1 : cl[i - 1] > hi0 && cl[i] <= hi1 ? -1 : 0 }) } },
};

/* 돌리기 */
function run(c, cfg){
  const S = STRATS[cfg.s], P = { ...Object.fromEntries(S.params.map(x => [x[0], x[2]])), ...(cfg.p || {}) }, sig = S.sig(c, P);
  const side = cfg.side || 'both', sl = +cfg.sl || 0, tp = +cfg.tp || 0, fee = Math.max(0, +cfg.fee || 0);
  const ok = d => side === 'both' || (side === 'long' ? d > 0 : d < 0);
  const T = []; let pos = null;
  const close = (j, px, why) => { const pct = ((px / pos.entry) - 1) * pos.d * 100 - 2 * fee; T.push({ ...pos, j, t1: c[j].time, exit: px, pct, why }); pos = null };
  const open = (j, d) => { const e = c[j].open; pos = { d, i: j, t0: c[j].time, entry: e, stop: sl ? e * (1 - d * sl / 100) : null, tgt: tp ? e * (1 + d * tp / 100) : null } };
  for(let i = 0; i < c.length; i++){
    const b = c[i];
    if(pos){ /* 봉 안에서 손절·목표 */
      if(pos.stop != null && (pos.d > 0 ? b.low <= pos.stop : b.high >= pos.stop)) close(i, pos.d > 0 ? Math.min(b.open, pos.stop) : Math.max(b.open, pos.stop), '손절');
      else if(pos.tgt != null && (pos.d > 0 ? b.high >= pos.tgt : b.low <= pos.tgt)) close(i, pos.d > 0 ? Math.max(b.open, pos.tgt) : Math.min(b.open, pos.tgt), '목표');
    }
    const s = sig[i]; if(!s || i + 1 >= c.length) continue;
    if(pos && pos.d !== s){ close(i + 1, c[i + 1].open, '반대 신호'); }
    if(!pos && ok(s)) open(i + 1, s);
  }
  let openT = null; if(pos){ const L = c[c.length - 1]; openT = { ...pos, t1: L.time, exit: L.close, pct: ((L.close / pos.entry) - 1) * pos.d * 100 - fee, open: true } }
  /* 통계 */
  let eq = 1, peak = 1, dd = 0; const curve = [0];
  T.forEach(t => { eq *= 1 + t.pct / 100; peak = Math.max(peak, eq); dd = Math.min(dd, eq / peak - 1); curve.push((eq - 1) * 100) });
  const W = T.filter(t => t.pct > 0), Lo = T.filter(t => t.pct <= 0), sum = a => a.reduce((s, t) => s + t.pct, 0);
  const bh = (c[c.length - 1].close / c[0].open - 1) * 100, sec = c.length > 1 ? c[1].time - c[0].time : 60;
  return { P, T, openT, n: T.length, win: T.length ? W.length / T.length * 100 : 0, total: (eq - 1) * 100, avg: T.length ? sum(T) / T.length : 0,
    pf: Lo.length ? sum(W) / Math.abs(sum(Lo)) : W.length ? Infinity : 0, dd: dd * 100, bh, curve, hold: T.length ? T.reduce((s, t) => s + (t.j - t.i), 0) / T.length : 0, sec,
    from: c[0].time, to: c[c.length - 1].time };
}

const fP = v => v == null || !isFinite(v) ? '-' : (v > 0 ? '+' : '') + v.toFixed(2) + '%';
const cls = v => v > 0 ? 'up' : v < 0 ? 'down' : '';
const kst = (s, o) => new Date(s * 1000).toLocaleString('ko-KR', { timeZone:'Asia/Seoul', hour12:false, ...o });
const dur = sec => sec >= 86400 ? (sec / 86400).toFixed(1).replace(/\.0$/, '') + '일' : sec >= 3600 ? (sec / 3600).toFixed(1).replace(/\.0$/, '') + '시간' : Math.round(sec / 60) + '분';

const BT = LC.bt = { run, STRATS,
  res: null, key: '',
  cfg(){ return Object.assign({ s:'ma', p:{}, side:'both', sl:0, tp:0, fee:0.05, show:true }, store.get('btCfg', {})) },
  open(){
    const v = LC.app && LC.app.v; if(!v || !v.candles || v.candles.length < 50) return LC.toast('차트 봉이 아직 다 안 불러와졌어요. 잠시 뒤 다시 눌러 주세요.', '', 3000);
    const c0 = this.cfg();
    LC.modal(`백테스트 · ${esc(v.sym)} ${esc((LC.TF.find(x => x[0] === v.tf) || [, v.tf])[1])}`, `<div class="bt">
      <div class="bt-f"><label>전략<select class="inp" id="btS">${Object.entries(STRATS).map(([k, s]) => `<option value="${k}" ${c0.s === k ? 'selected' : ''}>${s.name}</option>`).join('')}</select></label>
        <span id="btP" class="bt-p"></span>
        <label>방향<select class="inp" id="btSd">${[['both','롱·숏 모두'],['long','롱만'],['short','숏만']].map(([k, n]) => `<option value="${k}" ${c0.side === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <label>손절 %<input class="inp num" type="number" step="0.1" min="0" id="btSl" value="${c0.sl || ''}" placeholder="없음"></label>
        <label>목표 %<input class="inp num" type="number" step="0.1" min="0" id="btTp" value="${c0.tp || ''}" placeholder="없음"></label>
        <label title="진입·청산 때 각각 빠지는 수수료">수수료 %<input class="inp num" type="number" step="0.01" min="0" id="btFee" value="${c0.fee}"></label></div>
      <p class="dim bt-desc" id="btD"></p>
      <div id="btR"></div>
      <div class="row-end"><label class="chk"><input type="checkbox" id="btShow" ${c0.show ? 'checked' : ''}> 차트에 진입·청산 표시</label><span style="flex:1"></span><button class="btn" id="btCmp">전략 모두 한 번에 비교</button></div>
      <p class="muted bt-note">불러온 봉 ${v.candles.length.toLocaleString()}개로 계산해요 (차트를 왼쪽으로 넘기면 더 불러와져요). 레버리지와 미끄러짐은 빼고, 수수료만 넣었어요. 지난 결과가 앞으로도 같다는 뜻은 아니에요.</p></div>`, (mb, close) => {
      const q = s => mb.querySelector(s);
      const params = () => { const s = q('#btS').value, saved = (this.cfg().s === s ? this.cfg().p : {}) || {};
        q('#btP').innerHTML = STRATS[s].params.map(([k, n, d, opts]) => `<label>${n}${opts ? `<select class="inp" data-k="${k}">${opts.map(o => `<option ${(saved[k] ?? d) === o ? 'selected' : ''}>${o}</option>`).join('')}</select>`
          : `<input class="inp num" type="number" min="1" step="${k === 'k' ? 0.1 : 1}" data-k="${k}" value="${saved[k] ?? d}">`}</label>`).join('');
        q('#btD').textContent = STRATS[s].desc };
      const read = () => { const p = {}; mb.querySelectorAll('#btP [data-k]').forEach(x => { p[x.dataset.k] = x.tagName === 'SELECT' ? x.value : (+x.value || STRATS[q('#btS').value].params.find(y => y[0] === x.dataset.k)[2]) });
        const c = { s: q('#btS').value, p, side: q('#btSd').value, sl: +q('#btSl').value || 0, tp: +q('#btTp').value || 0, fee: Math.max(0, +q('#btFee').value || 0), show: q('#btShow').checked };
        store.set('btCfg', c); return c };
      const go = () => { const vv = LC.app.v, c = read(); if(c.s === 'ma' && +c.p.fast >= +c.p.slow){ q('#btR').innerHTML = '<div class="empty">빠른 이평 기간이 느린 이평보다 작아야 해요</div>'; return }
        this.res = run(vv.candles, c); this.key = vv.sym + '|' + vv.market + '|' + vv.tf; this.show = c.show; q('#btR').innerHTML = this.html(this.res) };
      let tm; const later = () => { clearTimeout(tm); tm = setTimeout(go, 150) };
      q('#btS').onchange = () => { params(); go() }; mb.addEventListener('input', e => { if(e.target.id !== 'btS') later() }); mb.addEventListener('change', e => { if(e.target.id !== 'btS') later() });
      q('#btCmp').onclick = () => { clearTimeout(tm); const vv = LC.app.v, c = read();
        const rows = Object.keys(STRATS).map(k => ({ k, r: run(vv.candles, { ...c, s: k, p: k === c.s ? c.p : {} }) })).sort((a, b) => b.r.total - a.r.total);
        q('#btR').innerHTML = `<h6>전략 비교 <small class="dim">각 전략 기본값 (고른 전략은 지금 값) · 같은 방향·손절·목표·수수료</small></h6><div class="jt bt-cmp"><div class="jt-h"><span>전략</span><span>횟수</span><span>승률</span><span>누적</span><span>최대 낙폭</span></div>
          ${rows.map(({ k, r }) => `<div class="jt-r" data-pick="${k}"><span>${STRATS[k].name}</span><span class="num">${r.n}</span><span class="num">${r.win.toFixed(0)}%</span><span class="num ${cls(r.total)}">${fP(r.total)}</span><span class="num down">${r.dd.toFixed(1)}%</span></div>`).join('')}</div>
          <p class="dim" style="margin:6px 0 0;font-size:12px">줄을 누르면 그 전략으로 자세히 봐요 · 그냥 들고 있었다면 ${fP(rows[0].r.bh)}</p>` };
      q('#btR').addEventListener('click', e => { const pk = e.target.closest('[data-pick]'); if(pk){ q('#btS').value = pk.dataset.pick; params(); go(); return }
        const tr = e.target.closest('[data-t0]'); if(tr) this.goto(+tr.dataset.t0, +tr.dataset.t1) });
      params(); go();
    }, 'wide');
  },
  html(r){
    if(!r.n && !r.openT) return '<div class="empty">이 기간에는 신호가 한 번도 안 나왔어요. 기간 값을 바꾸거나 다른 시간 단위로 봐 주세요.</div>';
    const k = (n, v, c, s) => `<div class="jk"><small>${n}</small><b class="num ${c || ''}">${v}</b>${s ? `<small class="dim">${s}</small>` : ''}</div>`;
    const W = 300, H = 70, lo = Math.min(0, ...r.curve), hi = Math.max(0, ...r.curve), y = p => (H - (p - lo) / ((hi - lo) || 1) * (H - 6) - 3).toFixed(1);
    const pts = r.curve.map((p, i) => `${(i / (r.curve.length - 1 || 1) * W).toFixed(1)},${y(p)}`).join(' ');
    const L = [...r.T, ...(r.openT ? [r.openT] : [])].slice(-40).reverse();
    return `<div class="jks">${k('누적 결과', fP(r.total), cls(r.total), `그냥 들고 있었다면 ${fP(r.bh)}`)}${k('매매 수', r.n + '번', '', r.openT ? '지금 진행 중 1개 따로' : '')}
        ${k('승률', r.win.toFixed(0) + '%', '', `평균 ${fP(r.avg)}`)}${k('수익 ÷ 손실', isFinite(r.pf) ? r.pf.toFixed(2) : '∞', r.pf >= 1.3 ? 'up' : r.pf < 1 ? 'down' : '', '1보다 크면 번 쪽이 많아요')}
        ${k('최대 낙폭', r.dd.toFixed(1) + '%', r.dd < -20 ? 'down' : '', '고점 대비 가장 많이 줄었을 때')}${k('평균 보유', dur(r.hold * r.sec), '', `${kst(r.from, { month:'numeric', day:'numeric' })} ~ ${kst(r.to, { month:'numeric', day:'numeric' })}`)}</div>
      <h6>누적 결과 <small class="dim">매매가 끝날 때마다 · 수수료 뺀 값</small></h6><svg class="jr-eq" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><line x1="0" x2="${W}" y1="${y(0)}" y2="${y(0)}" stroke="var(--line2)" stroke-dasharray="3 3"/><polyline points="${pts}" fill="none" stroke="var(--${r.total >= 0 ? 'up' : 'down'})" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>
      <h6>매매 목록 <small class="dim">최근 40개 · 누르면 차트에서 그 구간을 보여 줘요</small></h6>
      <div class="bt-list">${L.map(t => `<div class="bt-row" data-t0="${t.t0}" data-t1="${t.t1}"><i class="jr-side ${t.d > 0 ? 'long' : 'short'}">${t.d > 0 ? '롱' : '숏'}</i>
        <span class="num dim">${kst(t.t0, { month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit' })}</span><span class="num">${LC.fmtPx(t.entry)} → ${LC.fmtPx(t.exit)}</span>
        <small class="dim">${t.open ? '진행 중' : esc(t.why)}</small><b class="num ${cls(t.pct)}">${fP(t.pct)}</b></div>`).join('')}</div>`;
  },
  goto(t0, t1){ const v = LC.app.v; if(!v) return; const d = v.drawings, a = d.tToL(t0), b = d.tToL(t1); if(a == null) return; const pad = Math.max(20, (b - a) * 0.8);
    v.chart.timeScale().setVisibleLogicalRange({ from: a - pad, to: b + pad }) },
  /* 차트에 진입 ▲▼ · 청산 ● · 잇는 점선 */
  drawOn(ctx, d, A){
    const r = this.res, v = d.v; if(!r || !this.show || !v || v.replay || this.key !== v.sym + '|' + v.market + '|' + v.tf) return;
    const L = [...r.T, ...(r.openT ? [r.openT] : [])]; ctx.save();
    L.forEach(t => { const x0 = d.tToX(t.t0), y0 = d.pToY(t.entry), x1 = d.tToX(t.t1), y1 = d.pToY(t.exit); if(x0 == null || y0 == null || x1 == null || y1 == null) return;
      if(Math.max(x0, x1) < 0 || Math.min(x0, x1) > A.w) return;
      const col = t.open ? '#f0b90b' : t.pct > 0 ? '#5b9cf6' : '#f0616d';
      ctx.strokeStyle = col; ctx.globalAlpha = .7; ctx.setLineDash([3, 3]); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
      ctx.fillStyle = t.d > 0 ? '#26a69a' : '#ef5350'; ctx.beginPath();
      if(t.d > 0){ ctx.moveTo(x0, y0 + 2); ctx.lineTo(x0 - 5, y0 + 10); ctx.lineTo(x0 + 5, y0 + 10) } else { ctx.moveTo(x0, y0 - 2); ctx.lineTo(x0 - 5, y0 - 10); ctx.lineTo(x0 + 5, y0 - 10) } ctx.fill();
      if(!t.open){ ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x1, y1, 3.5, 0, 7); ctx.fill() } });
    ctx.restore();
  },
};
LC.overlays = LC.overlays || []; LC.overlays.push({ draw: (ctx, d, A) => BT.drawOn(ctx, d, A) });
})();

;
/* js/walls.js */
/* 호가 벽: 바이낸스·바이비트·OKX 호가를 10초마다 합쳐서, 지금가 근처에 유난히 두꺼운 가격대(벽)를 찾아요.
   두 번 넘게 연달아 보이면 벽으로 치고, 차트에 빗금 띠와 크기·버틴 시간·거리를 그려요.
   가격이 닿지 않았는데 사라지면 "빠짐"(✕), 가격이 지나가며 사라지면 "체결"로 남겨요. */
(() => {
const { store, esc } = LC;
const POLL = 10000, KEEP = 40;
const cfg = () => Object.assign({ on:true, alNear:true, alNew:false, alPull:true, nearPct:0.25, newPct:1, min:0 }, store.get('wallCfg', {}));
const fmtU = v => '$' + (v >= 1e9 ? (v / 1e9).toFixed(2) + 'B' : v >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : (v / 1e3).toFixed(0) + 'K');
const ago = ms => { const m = Math.floor(ms / 6e4); return m < 1 ? '방금' : m < 60 ? m + '분째' : Math.floor(m / 60) + '시간 ' + (m % 60) + '분째' };
const nice = x => { const e = 10 ** Math.floor(Math.log10(x)), f = x / e; return (f < 1.5 ? 1 : f < 3.5 ? 2.5 : f < 7.5 ? 5 : 10) * e };
const okxCt = {};

const W = LC.walls = {
  key: '', active: [], hist: {}, mid: 0, step: 0, src: [], err: '',
  cfg,
  /* 지금 보고 있는 차트 종목의 호가를 세 거래소에서 받아 합쳐요 */
  async books(sym, m){
    const fut = m === 'futures', base = sym.replace(/USDT$/, ''), out = [], jobs = [];
    jobs.push(LC.getJSON(`${LC.EP[m].rest}/depth?symbol=${sym}&limit=${fut ? 1000 : 1000}`).then(d => out.push({ ex:'Binance', b:d.bids, a:d.asks, k:1 })).catch(() => {}));
    jobs.push(LC.getJSON(`https://api.bybit.com/v5/market/orderbook?category=${fut ? 'linear' : 'spot'}&symbol=${sym}&limit=${fut ? 500 : 200}`)
      .then(d => d.result && d.result.b && out.push({ ex:'Bybit', b:d.result.b, a:d.result.a, k:1 })).catch(() => {}));
    if(!/^\d/.test(base)){ const id = fut ? `${base}-USDT-SWAP` : `${base}-USDT`;
      jobs.push((async () => { let k = 1;
        if(fut){ if(okxCt[id] == null){ const r = await LC.getJSON(`https://www.okx.com/api/v5/public/instruments?instType=SWAP&instId=${id}`); const cv = r.data && r.data[0] ? +r.data[0].ctVal * (+r.data[0].ctMult || 1) : 0; if(cv > 0) okxCt[id] = cv } k = okxCt[id] }
        if(!k) return; const d = await LC.getJSON(`https://www.okx.com/api/v5/market/books?instId=${id}&sz=400`); const x = d.data && d.data[0]; if(x) out.push({ ex:'OKX', b:x.bids, a:x.asks, k }) })().catch(() => {})) }
    await Promise.all(jobs); return out;
  },
  /* 호가를 가격 칸으로 묶고, 둘레보다 훨씬 두꺼운 칸을 벽 후보로 */
  find(books){
    const B = books.find(x => x.ex === 'Binance') || books[0]; if(!B || !B.b.length || !B.a.length) return null;
    const mid = (+B.b[0][0] + +B.a[0][0]) / 2, step = nice(mid * 0.0005), lim = mid * 0.03;
    const agg = { b:new Map(), a:new Map() };
    books.forEach(bk => ['b', 'a'].forEach(s => bk[s].forEach(r => { const p = +r[0], q = +r[1] * bk.k; if(!(p > 0 && q > 0) || Math.abs(p - mid) > lim) return;
      const c = Math.round(p / step) * step; agg[s].set(c, (agg[s].get(c) || 0) + p * q) })));
    const all = [...agg.b.values(), ...agg.a.values()].sort((x, y) => x - y), med = all.length ? all[Math.floor(all.length / 2)] : 0;
    const c = cfg(), thr = Math.max(c.min || 0, med * 6, 2e5), out = [];
    ['b', 'a'].forEach(s => [...agg[s].entries()].filter(([p, u]) => u >= thr && (s === 'b' ? p < mid : p > mid)).sort((x, y) => y[1] - x[1]).slice(0, 3)
      .forEach(([p, usd]) => out.push({ side: s === 'b' ? 'bid' : 'ask', p, usd })));
    return { mid, step, list: out, src: books.map(x => x.ex) };
  },
  async poll(){
    const app = LC.app, v = app && app.v; if(!v || !cfg().on || document.hidden && Date.now() - (this.at || 0) < 60000) return;
    if(v.market === 'hl' || (LC.assets && LC.assets.group(v.sym, v.market) !== 'coin')){ this.key = ''; this.active = []; return }
    const key = v.sym + '|' + v.market; if(this.busy) return; this.busy = true;
    try{ const r = this.find(await this.books(v.sym, v.market)); if(!r || (LC.app.v && LC.app.v.sym + '|' + LC.app.v.market) !== key) return;
      if(key !== this.key){ this.key = key; this.active = [] }
      this.at = Date.now(); this.mid = r.mid; this.step = r.step; this.src = r.src; this.track(r, v);
    }catch(e){} finally{ this.busy = false } },
  /* 앞선 결과와 이어 붙여서 버틴 시간을 재고, 사라진 벽은 빠짐/체결로 남겨요 */
  track(r, v){
    const now = Date.now(), seen = new Set(), C = cfg(), H = this.hist[this.key] = this.hist[this.key] || [];
    r.list.forEach(w => { const a = this.active.find(x => x.side === w.side && Math.abs(x.p - w.p) <= r.step * 1.01 && !seen.has(x));
      if(a){ seen.add(a); Object.assign(a, { p:w.p, usd:w.usd, seen:now, miss:0, n:a.n + 1, peak:Math.max(a.peak, w.usd) }) }
      else { const n = { id: Math.random().toString(36).slice(2, 8), side:w.side, p:w.p, usd:w.usd, peak:w.usd, t0:now, seen:now, n:1, miss:0 }; this.active.push(n); seen.add(n) } });
    this.active.forEach(a => { if(seen.has(a)) return; a.miss++ });
    const dist = a => (a.p / r.mid - 1) * 100;
    this.active.forEach(a => { if(a.n === 2 && !a.ok){ a.ok = true; if(C.alNew && Math.abs(dist(a)) <= C.newPct) this.alert(a, 'new', r) }
      if(a.ok && !a.nearDone && C.alNear && Math.abs(dist(a)) <= C.nearPct){ a.nearDone = true; this.alert(a, 'near', r) } });
    const gone = this.active.filter(a => a.miss >= 2); this.active = this.active.filter(a => a.miss < 2);
    gone.forEach(a => { if(!a.ok) return; const since = (v.candles || []).filter(b => b.time * 1000 >= a.t0 - 6e4);
      const hit = a.side === 'ask' ? since.some(b => b.high >= a.p - r.step / 2) : since.some(b => b.low <= a.p + r.step / 2);
      const h = { ...a, t1: a.seen, end: hit ? 'filled' : 'pulled' }; H.push(h); if(H.length > KEEP) H.shift();
      if(!hit && C.alPull && Math.abs(dist(a)) <= Math.max(C.nearPct * 3, 0.6)) this.alert(h, 'pull', r) });
  },
  alert(a, kind, r){
    const ask = a.side === 'ask', name = ask ? '매도벽' : '매수벽', d = (a.p / r.mid - 1) * 100;
    const title = kind === 'near' ? `${name} ${fmtU(a.usd)} 가까이` : kind === 'new' ? `${name} ${fmtU(a.usd)} 생김` : `${name} ${fmtU(a.peak)} 빠짐`;
    const sub = `${r.src.join('·')} 합산 · ${kind === 'pull' ? '가격이 닿기 전에 사라졌어요' : kind === 'new' ? '방금 생겼어요' : ago(Date.now() - a.t0) + ' 그대로'} · 지금가에서 ${d > 0 ? '+' : ''}${d.toFixed(2)}%`;
    LC.bigAlert({ tag:'호가 벽', title, sub, dir: ask ? 'down' : 'up', dirText: ask ? '▼ 하락 쪽' : '▲ 상승 쪽', tone: kind === 'pull' ? 'pull' : ask ? 'down' : 'up' });
  },
  /* 차트 그리기 */
  drawOn(ctx, d, A){
    const v = d.v; if(!cfg().on || !v || v.replay || this.key !== v.sym + '|' + v.market) return;
    const H = this.hist[this.key] || [], now = Date.now(), col = s => s === 'ask' ? '240,97,109' : '38,198,218';
    const X = ms => { const x = d.tToX(Math.floor(ms / 1000)); return x == null ? null : x };
    ctx.save(); ctx.font = '600 11px "Noto Sans KR",system-ui,sans-serif'; ctx.textBaseline = 'middle';
    /* 지난 벽: 체결은 옅은 빗금, 빠짐은 ✕ 줄 */
    H.forEach(h => { const y = d.pToY(h.p); let x0 = X(h.t0), x1 = X(h.t1); if(y == null || x0 == null || x1 == null) return; x0 = Math.max(0, x0); x1 = Math.min(A.w, Math.max(x1, x0 + 10)); if(x1 <= 0 || x0 >= A.w) return;
      if(h.end === 'pulled'){ ctx.strokeStyle = `rgba(${col(h.side)},.85)`; ctx.lineWidth = 1.2; for(let x = x0 + 4; x < x1; x += 9){ ctx.beginPath(); ctx.moveTo(x - 3, y - 3); ctx.lineTo(x + 3, y + 3); ctx.moveTo(x + 3, y - 3); ctx.lineTo(x - 3, y + 3); ctx.stroke() } }
      else this.hatch(ctx, x0, x1, y, col(h.side), .35) });
    /* 지금 벽: 빗금 띠 + 오른쪽 라벨 */
    this.active.filter(a => a.ok).forEach(a => { const y = d.pToY(a.p); if(y == null || y < -10 || y > A.h + 10) return; let x0 = X(a.t0); x0 = x0 == null ? 0 : Math.max(0, x0);
      this.hatch(ctx, x0, A.w, y, col(a.side), .9);
      ctx.strokeStyle = `rgba(${col(a.side)},.55)`; ctx.lineWidth = 1; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(x0, y); ctx.stroke(); ctx.setLineDash([]);
      const t = `${a.side === 'ask' ? '매도벽' : '매수벽'} ${fmtU(a.usd)} · ${ago(now - a.t0)} · ${a.p > this.mid ? '+' : ''}${((a.p / this.mid - 1) * 100).toFixed(2)}%`, w = ctx.measureText(t).width + 12, lx = A.w - w - 6, ly = y + (a.side === 'ask' ? -14 : 14);
      ctx.fillStyle = 'rgba(11,12,15,.82)'; ctx.strokeStyle = `rgba(${col(a.side)},.9)`; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(lx, ly - 9, w, 18, 4) : ctx.rect(lx, ly - 9, w, 18); ctx.fill(); ctx.stroke();
      ctx.fillStyle = `rgb(${col(a.side)})`; ctx.fillText(t, lx + 6, ly + .5) });
    ctx.restore();
  },
  hatch(ctx, x0, x1, y, rgb, alpha){ const h = 7; ctx.save(); ctx.beginPath(); ctx.rect(x0, y - h / 2, x1 - x0, h); ctx.clip();
    ctx.fillStyle = `rgba(${rgb},${alpha * .12})`; ctx.fillRect(x0, y - h / 2, x1 - x0, h);
    ctx.strokeStyle = `rgba(${rgb},${alpha})`; ctx.lineWidth = 1.4; ctx.beginPath(); for(let x = x0 - h; x < x1 + h; x += 6){ ctx.moveTo(x, y + h / 2); ctx.lineTo(x + h, y - h / 2) } ctx.stroke(); ctx.restore() },
  modal(){ const c = cfg();
    LC.modal('호가 벽', `<p class="muted" style="margin:0 0 10px">바이낸스·바이비트·OKX 호가를 10초마다 합쳐서, 지금가 ±3% 안에서 주변보다 6배 넘게 두꺼운 가격대를 벽으로 표시해요. 20초 넘게 버틴 것만 벽으로 쳐요.</p>
      <div class="wl-set">
        <label class="chk"><input type="checkbox" id="wlOn" ${c.on ? 'checked' : ''}> 차트에 호가 벽 표시</label>
        <label class="chk"><input type="checkbox" id="wlNear" ${c.alNear ? 'checked' : ''}> 가격이 벽에 가까워지면 알림 (<input class="inp num wl-n" type="number" step="0.05" min="0.05" id="wlNearP" value="${c.nearPct}">% 안)</label>
        <label class="chk"><input type="checkbox" id="wlPull" ${c.alPull ? 'checked' : ''}> 가까운 벽이 닿기 전에 빠지면 알림</label>
        <label class="chk"><input type="checkbox" id="wlNew" ${c.alNew ? 'checked' : ''}> 새 벽이 생기면 알림 (<input class="inp num wl-n" type="number" step="0.1" min="0.1" id="wlNewP" value="${c.newPct}">% 안)</label>
        <label>최소 크기 (USD, 0이면 자동)<input class="inp num" type="number" min="0" step="100000" id="wlMin" value="${c.min || 0}"></label>
      </div>
      <div class="row-end"><button class="btn" id="wlTest">알림 미리 보기</button><span style="flex:1"></span><button class="btn pri" id="wlOk">저장</button></div>`, (mb, close) => {
      const q = s => mb.querySelector(s);
      q('#wlTest').onclick = () => LC.bigAlert({ tag:'호가 벽', title:'매도벽 $12.20M 가까이', sub:'Binance·Bybit·OKX 합산 · 14분째 그대로 · 지금가에서 +0.19%', dir:'down', dirText:'▼ 하락 쪽', tone:'down' });
      q('#wlOk').onclick = () => { store.set('wallCfg', { on:q('#wlOn').checked, alNear:q('#wlNear').checked, alPull:q('#wlPull').checked, alNew:q('#wlNew').checked,
        nearPct: Math.max(0.05, +q('#wlNearP').value || 0.25), newPct: Math.max(0.1, +q('#wlNewP').value || 1), min: Math.max(0, +q('#wlMin').value || 0) }); close(); this.poll() } }, 'mid') },
};
LC.overlays = LC.overlays || []; LC.overlays.push({ draw: (ctx, d, A) => W.drawOn(ctx, d, A) });
const start = () => { if(!LC.app || !LC.app.v){ setTimeout(start, 1000); return } W.poll(); setInterval(() => W.poll(), POLL) };
setTimeout(start, 2500);
})();

;
/* js/mtf.js */
/* 여러 분봉 요약: 5분·15분·1시간·4시간·1일의 추세(VWT 방향)와 RSI를 차트 오른쪽 위에 한 줄로. 누르면 그 분봉으로 바뀌어요 */
(() => {
const TFS = [['5m','5분'],['15m','15분'],['1h','1시간'],['4h','4시간'],['1d','1일']];
const keyOf = v => v ? v.sym + '|' + v.market : '';
const calc = c => {
  const D = LC.IND.DEFS, V = D.VWT.calc(c, { period:100, mult:1.5, preset:'직접', theme:'네온' }, null)._vwt || [];
  const r = LC.IND.rsiCalc(c.map(b => b.close), 14), rsi = r[r.length - 1];
  return { tr: V.length ? V[V.length - 1].t : 0, rsi: rsi == null ? null : rsi };
};
const M = LC.mtf = {
  on: LC.store.get('mtfOn', true), data:{}, key:'', busy:false, at:0, el:null,
  init(){
    this.el = document.createElement('div'); this.el.className = 'mtf';
    this.el.onclick = e => { const b = e.target.closest('[data-tf]'); const v = LC.app && LC.app.v; if(b && v && v.tf !== b.dataset.tf){ v.setTf(b.dataset.tf); LC.app.syncHeader && LC.app.syncHeader() } };
    setInterval(() => this.place(), 1000);
  },
  toggle(){ this.on = !this.on; LC.store.set('mtfOn', this.on); if(this.on){ this.key = ''; this.place() } else if(this.el){ this.el.remove(); (LC.app.views || []).forEach(o => { const x = o.box.querySelector('.lg1'); if(x){ x.style.maxWidth = ''; x.parentElement.style.top = '' } }) }
    LC.toast(this.on ? '여러 분봉 요약을 켰어요' : '여러 분봉 요약을 껐어요', 'ok') },
  /* 1초마다: 자리 맞추기, 종목이 바뀌었거나 1분이 지났으면 새로 받기 */
  place(){
    const v = LC.app && LC.app.v; if(!this.on || !v || !this.el){ if(this.el) this.el.remove(); return }
    if(v.market === 'hl' || v.replay){ this.el.remove(); const x = v.box.querySelector('.lg1'); if(x){ x.style.maxWidth = ''; x.parentElement.style.top = '' } return }
    if(this.el.parentNode !== v.box) v.box.appendChild(this.el);
    let w = 60; try{ w = v.chart.priceScale('right').width() }catch(e){} this.el.style.right = (w + 8) + 'px';
    /* 시·고·저·종 줄이 이 띠 밑으로 들어가지 않게, 자리가 모자라면 그 줄을 띠 앞에서 꺾어요 (휴대폰은 띠가 아래에 있어서 해당 없음) */
    { const l1 = v.box.querySelector('.lg1'); (LC.app.views || []).forEach(o => { const x = o.box.querySelector('.lg1'); if(x && x !== l1){ x.style.maxWidth = ''; x.parentElement.style.top = '' } });
      if(l1){ const top = innerWidth > 760 && this.el.offsetWidth, lg = l1.parentElement, avail = top ? this.el.getBoundingClientRect().left - l1.getBoundingClientRect().left - 10 : 0;
        /* 자리가 넉넉하면 줄 폭만 줄이고, 좁으면 범례 전체를 띠 아래로 내려요 */
        l1.style.maxWidth = top && avail >= 420 ? avail + 'px' : ''; lg.style.top = top && avail < 420 ? (this.el.offsetHeight + 10) + 'px' : '' } }
    const k = keyOf(v); if(k !== this.key){ this.key = k; this.data = {}; this.render(); this.refresh() }
    else if(Date.now() - this.at > 60000 && !document.hidden) this.refresh();
    this.el.querySelectorAll('[data-tf]').forEach(b => b.classList.toggle('cur', b.dataset.tf === v.tf));
  },
  async refresh(){
    const v = LC.app && LC.app.v; if(!v || this.busy) return; const k = keyOf(v); this.busy = true; this.at = Date.now();
    try{ const out = {};
      await Promise.all(TFS.map(async ([tf]) => { try{
        const rows = await LC.getJSON(`${LC.EP[v.market].rest}/klines?symbol=${v.sym}&interval=${tf}&limit=300`, 8000);
        out[tf] = calc(rows.map(r => ({ time:Math.floor(r[0]/1000), open:+r[1], high:+r[2], low:+r[3], close:+r[4], volume:+r[5] }))) }catch(e){} }));
      if(k === keyOf(LC.app.v)){ this.data = out; this.render() }
    } finally { this.busy = false }
  },
  render(){
    if(!this.el) return; const v = LC.app && LC.app.v;
    this.el.innerHTML = TFS.map(([tf, n]) => { const d = this.data[tf];
      const cls = !d ? '' : d.tr > 0 ? 'up' : d.tr < 0 ? 'dn' : '', arrow = !d ? '·' : d.tr > 0 ? '▲' : d.tr < 0 ? '▼' : '–';
      const rs = d && d.rsi != null ? Math.round(d.rsi) : null, rc = rs == null ? '' : rs >= 70 ? 'hot' : rs <= 30 ? 'cold' : '';
      return `<button data-tf="${tf}" class="${cls} ${v && v.tf === tf ? 'cur' : ''}" title="${n}: VWT 추세 ${d ? (d.tr > 0 ? '상승' : '하락') : '불러오는 중'}${rs != null ? ' · RSI ' + rs : ''} (누르면 이 분봉으로)"><b>${n}</b><i>${arrow}</i><small class="${rc}">${rs == null ? '' : rs}</small></button>` }).join('');
    LC.app && LC.app.mTfMarks && LC.app.mTfMarks();
  }
};
M.init();
})();

;
/* js/brief.js */
/* 아침 브리핑: 밤사이 큰 움직임, 많이 오르고 내린 코인, 펀딩 쏠림, 지금 보는 코인의 호가 벽·고래, 오늘 경제 일정, 공포 탐욕을 한 화면에.
   하루 처음 열 때(오전 6시 이후) 한 번 저절로 떠요. 위젯 메뉴에서 언제든 다시 열 수 있어요 */
(() => {
const { esc, store, getJSON, fmtBig, fmtPct } = LC;
const kday = () => new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10);          /* 한국 날짜 */
const khour = () => new Date(Date.now() + 9 * 36e5).getUTCHours();
const pctCls = v => v >= 0 ? 'up' : 'down';
const B = LC.brief = {
  auto(){ /* 하루 한 번 자동으로 */
    if(!store.get('briefAuto', true) || !store.get('tourDone', false) || khour() < 6 || store.get('briefDay', '') === kday()) return;   /* 처음 온 사람은 안내가 먼저 */
    store.set('briefDay', kday()); setTimeout(() => this.open(), 2500);
  },
  async data(){
    const F = LC.EP.futures.rest, v = LC.app && LC.app.v;
    const [tk, pi, b12, e12, fng] = await Promise.all([
      getJSON(`${F}/ticker/24hr`).catch(() => []), getJSON(`${F}/premiumIndex`).catch(() => []),
      getJSON(`${F}/klines?symbol=BTCUSDT&interval=1h&limit=13`).catch(() => []), getJSON(`${F}/klines?symbol=ETHUSDT&interval=1h&limit=13`).catch(() => []),
      getJSON('https://api.alternative.me/fng/?limit=2').catch(() => null)]);
    const night = k => k.length > 1 ? { from:+k[0][1], to:+k[k.length-1][4], hi:Math.max(...k.map(x => +x[2])), lo:Math.min(...k.map(x => +x[3])) } : null;
    const T = tk.filter(x => x.symbol.endsWith('USDT') && +x.quoteVolume > 2e7).map(x => ({ s:x.symbol, p:+x.priceChangePercent, qv:+x.quoteVolume, last:+x.lastPrice }));
    const by = Object.fromEntries(T.map(x => [x.s, x]));
    const F2 = pi.filter(x => by[x.symbol]).map(x => ({ s:x.symbol, f:+x.lastFundingRate * 100 })).sort((a, b) => b.f - a.f);
    return { btc:by.BTCUSDT, eth:by.ETHUSDT, nb:night(b12), ne:night(e12),
      up:T.filter(x => x.p > 0).sort((a, b) => b.p - a.p).slice(0, 5), dn:T.filter(x => x.p < 0).sort((a, b) => a.p - b.p).slice(0, 5),
      fHi:F2.filter(x => x.f > 0.01).slice(0, 3), fLo:F2.filter(x => x.f < 0).slice(-3).reverse(), fng: fng && fng.data ? fng.data : null, v };
  },
  async open(){
    const close = LC.modal('아침 브리핑', '<div class="brf"><div class="dim">불러오는 중…</div></div>', null, true);
    let d; try{ d = await this.data() }catch(e){ d = null }
    const box = document.querySelector('.brf'); if(!box) return;
    if(!d || !d.btc){ box.innerHTML = '<div class="dim">거래소 자료를 못 받았어요. 잠시 뒤 다시 열어 주세요.</div>'; return }
    const coin = (x, n) => x ? `<div class="brf-c"><b>${n}</b><span class="num">${LC.fmtPx(x.last)}</span><span class="num ${pctCls(x.p)}">${fmtPct(x.p)}</span></div>` : '';
    const night = (x, n) => x ? `<li>${n}: 12시간 전 ${LC.fmtPx(x.from)} → 지금 ${LC.fmtPx(x.to)} <span class="num ${pctCls(x.to - x.from)}">(${fmtPct((x.to / x.from - 1) * 100)})</span> · 고 ${LC.fmtPx(x.hi)} / 저 ${LC.fmtPx(x.lo)}</li>` : '';
    const list = (a, f) => a.map(f).join('');
    const mv = x => `<li data-s="${esc(x.s)}"><b>${esc(x.s.replace(/USDT$/, ''))}</b><span class="num ${pctCls(x.p)}">${fmtPct(x.p)}</span><small class="dim">${fmtBig(x.qv)}</small></li>`;
    const fd = x => `<li data-s="${esc(x.s)}"><b>${esc(x.s.replace(/USDT$/, ''))}</b><span class="num ${x.f >= 0 ? 'down' : 'up'}">${x.f.toFixed(4)}%</span></li>`;
    /* 지금 보는 코인: 호가 벽, 고래 */
    const v = d.v, W = LC.walls, sym = v ? v.sym : 'BTCUSDT';
    const walls = W && W.active && W.key && W.key.startsWith(sym) ? W.active.filter(w => w.n >= 2).slice(0, 4) : [];
    let whale = ''; try{ if(LC.hl && LC.hl.ready){ const coin = sym.replace(/USDT$/, '').replace(/^1000/, 'k'), P = LC.hl.positions(coin);
      const L = P.filter(p => p.szi > 0).reduce((s, p) => s + p.val, 0), S = P.filter(p => p.szi < 0).reduce((s, p) => s + p.val, 0);
      if(L + S > 0) whale = `<li>하이퍼리퀴드 고래 ${P.length}건: 롱 $${fmtBig(L)} · 숏 $${fmtBig(S)} → <b class="${L >= S ? 'up' : 'down'}">${L >= S ? '롱' : '숏'} 쪽으로 ${Math.round(Math.max(L, S) / (L + S) * 100)}%</b></li>` } }catch(e){}
    /* 오늘 경제 일정 (한국 시간 오늘 6시 ~ 내일 6시) */
    let cal = []; try{ const L = LC.cal ? await LC.cal.load() : []; const s = Date.parse(kday() + 'T06:00:00+09:00'), e = s + 864e5; cal = L.filter(x => x.t >= s && x.t < e && x.imp >= 2) }catch(e){}
    const fg = d.fng && d.fng[0], fg1 = d.fng && d.fng[1];
    box.innerHTML = `
      <div class="brf-top">${coin(d.btc, 'BTC')}${coin(d.eth, 'ETH')}${fg ? `<div class="brf-c"><b>공포·탐욕</b><span class="num">${esc(fg.value)}</span><span class="dim">${fg1 ? (fg.value - fg1.value >= 0 ? '어제보다 +' : '어제보다 ') + (fg.value - fg1.value) : ''}</span></div>` : ''}</div>
      <section><h4>밤사이 (최근 12시간)</h4><ul>${night(d.nb, 'BTC')}${night(d.ne, 'ETH')}</ul></section>
      <div class="brf-2"><section><h4>많이 오른 코인 (24시간 · 거래대금 2천만$ 이상)</h4><ul class="brf-l">${list(d.up, mv)}</ul></section>
        <section><h4>많이 내린 코인</h4><ul class="brf-l">${list(d.dn, mv)}</ul></section></div>
      <div class="brf-2"><section><h4>펀딩비 높은 코인 (롱이 과열)</h4><ul class="brf-l">${list(d.fHi, fd) || '<li class="dim">기본(0.01%)보다 높은 코인이 없어요</li>'}</ul></section>
        <section><h4>펀딩비 낮은 코인 (숏이 과열)</h4><ul class="brf-l">${list(d.fLo, fd) || '<li class="dim">마이너스 펀딩 코인이 없어요</li>'}</ul></section></div>
      <section><h4>${esc(sym.replace(/USDT$/, ''))} 지금</h4><ul>${walls.length ? walls.map(w => `<li>${w.side === 'ask' ? '매도벽' : '매수벽'} $${fmtBig(w.usd)} · ${LC.fmtPx(w.p)} · ${Math.round((Date.now() - w.t0) / 6e4)}분째</li>`).join('') : '<li class="dim">지금 눈에 띄는 호가 벽은 없어요</li>'}${whale}</ul></section>
      <section><h4>오늘 경제 일정 (한국 시간)</h4><ul>${cal.length ? cal.map(x => `<li><span class="num">${LC.cal.kst(x.t, { hour:'2-digit', minute:'2-digit' })}</span> ${x.imp >= 3 ? '★★★' : '★★'} ${esc(x.ko)}${x.fc ? ` <small class="dim">예상 ${esc(x.fc)}</small>` : ''}</li>`).join('') : '<li class="dim">오늘은 큰 발표가 없어요 (또는 일정을 아직 못 받았어요)</li>'}</ul></section>
      <div class="row-end"><label class="dim" style="margin-right:auto"><input type="checkbox" id="brfAuto" ${store.get('briefAuto', true) ? 'checked' : ''}> 하루 처음 열 때 자동으로 보기</label></div>`;
    box.querySelector('#brfAuto').onchange = e => store.set('briefAuto', e.target.checked);
    box.onclick = e => { const li = e.target.closest('[data-s]'); if(li && LC.app){ LC.app.openSymbol(li.dataset.s, 'futures'); close && close() } };
  }
};
})();

;
/* js/hl.js */
/* 하이퍼리퀴드: 고래 포지션, 고래 움직임, 청산 감지, 청산 지도 */
(() => {
const { esc, store } = LC;
const API = 'https://api.hyperliquid.xyz/info';
const N_WHALES = 120, POLL_MS = 45000;
const post = body => LC.fetchT(API, { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify(body) }, 10000).then(r => { if(!r.ok) throw new Error(r.status); return r.json() });
const toCoin = sym => { const b = sym.replace(/USDT$/, ''); return /^1000/.test(b) ? 'k' + b.slice(4) : b };
const toSym = coin => (/^k[A-Z]/.test(coin) ? '1000' + coin.slice(1) : coin) + 'USDT';
const short = a => a.slice(0, 6) + '…' + a.slice(-4);
const sleep = ms => new Promise(r => setTimeout(r, ms));

const HL = LC.hl = {
  whales: [], pos: {}, marks: {}, moves: [], liqs: [], ready: false, lastPoll: 0,
  async start(){
    if(this.started) return; this.started = true;
    try{ await this.loadWhales() }catch(e){ this.err = '하이퍼리퀴드 순위표를 못 불러왔어요'; LC.bus.emit('hl', 'err'); return }
    this.loadMarks(); setInterval(() => { if(!document.hidden) this.loadMarks() }, 15000);
    /* 고래 패널을 보고 있을 때만 45초마다, 패널이 닫혔거나 탭을 안 볼 땐 6분에 한 번 (청산 지도·알림용) */
    this.poll(); setInterval(() => { const P = LC.panels && LC.panels.find(p => p.id === 'whale'), open = P && P.el && !P.el.hidden && !document.hidden;
      if(open || Date.now() - (this.lastPoll || 0) > 360000) this.poll() }, POLL_MS);
    /* 탭을 다시 보면 밀린 조회를 바로 해요 */
    document.addEventListener('visibilitychange', () => { if(!document.hidden){ this.loadMarks(); if(Date.now() - this.lastPoll > POLL_MS) this.poll() } });
  },
  /* 순위표에서 계좌 규모가 큰 활동 계정 120개를 골라요 (6시간마다 새로) */
  async loadWhales(){
    const c = store.get('hlWhales', null);
    if(c && Date.now() - c.t < 6*36e5 && c.list.length){ this.whales = c.list; return }
    const lb = await LC.getJSON('https://stats-data.hyperliquid.xyz/Mainnet/leaderboard');
    const perf = (r, w) => { const x = r.windowPerformances.find(p => p[0] === w); return x ? x[1] : {pnl:0, vlm:0} };
    this.whales = lb.leaderboardRows.filter(r => +r.accountValue > 1e6 && +perf(r, 'month').vlm > 0)
      .sort((a, b) => b.accountValue - a.accountValue).slice(0, N_WHALES)
      .map(r => ({ a:r.ethAddress, av:+r.accountValue, mp:+perf(r, 'month').pnl, name:r.displayName || '' }));
    store.set('hlWhales', { t:Date.now(), list:this.whales });
  },
  async loadMarks(){
    try{ const [meta, ctx] = await post({type:'metaAndAssetCtxs'}); meta.universe.forEach((u, i) => { this.marks[u.name] = +ctx[i].markPx }) }catch(e){}
  },
  async poll(){
    if(this.polling) return; this.polling = true;
    const list = [...this.whales]; let i = 0;
    /* 고래 창을 보고 있으면 4줄로 빨리, 아니면 2줄로 천천히 (뒤에서 도는 조회가 시세 연결을 방해하지 않게) */
    const P = LC.panels && LC.panels.find(p => p.id === 'whale'), open = P && P.el && !P.el.hidden, gap = open ? 120 : 400;
    const worker = async () => { while(i < list.length){ const w = list[i++]; try{ await this.check(w) }catch(e){} await sleep(gap) } };
    await Promise.all(open ? [worker(), worker(), worker(), worker()] : [worker(), worker()]);
    this.polling = false; this.ready = true; this.lastPoll = Date.now(); LC.bus.emit('hl', 'poll');
  },
  async check(w){
    const st = await post({ type:'clearinghouseState', user:w.a });
    const now = Date.now(), prev = this.pos[w.a];
    const cur = (st.assetPositions || []).map(x => { const p = x.position;
      return { coin:p.coin, szi:+p.szi, entry:+p.entryPx, val:+p.positionValue, upnl:+p.unrealizedPnl, liq: p.liquidationPx ? +p.liquidationPx : null, lev: p.leverage ? +p.leverage.value : null } });
    this.pos[w.a] = { t:now, list:cur, av:+(st.marginSummary || {}).accountValue || w.av };
    if(!prev) return;
    /* 이전과 비교해서 고래 움직임과 청산을 찾아요 */
    for(const p of prev.list){
      const n = cur.find(x => x.coin === p.coin && Math.sign(x.szi) === Math.sign(p.szi));
      const was = Math.abs(p.szi), now2 = n ? Math.abs(n.szi) : 0, mark = this.marks[p.coin] || p.entry;
      if(now2 < was * 0.7){
        const long = p.szi > 0, nearLiq = p.liq && (long ? mark <= p.liq * 1.02 : mark >= p.liq * 0.98);
        let liqFill = null;
        if(nearLiq){ try{ const f = await post({ type:'userFillsByTime', user:w.a, startTime:prev.t - 5000, endTime:now + 1000 }); liqFill = f.find(x => x.coin === p.coin && x.liquidation) }catch(e){} }
        const usd = (was - now2) * (liqFill ? +liqFill.px : mark);
        if(liqFill) this.addLiq({ coin:p.coin, a:w.a, long, usd, px:+liqFill.px, T:+liqFill.time });
        else if(usd >= 2e5) this.addMove({ kind: now2 ? '줄임' : '종료', coin:p.coin, a:w.a, long, usd, px:mark, T:now });
      }
    }
    for(const n of cur){
      const p = prev.list.find(x => x.coin === n.coin && Math.sign(x.szi) === Math.sign(n.szi));
      const add = (Math.abs(n.szi) - (p ? Math.abs(p.szi) : 0)) * (this.marks[n.coin] || n.entry);
      if(add >= 2e5) this.addMove({ kind: p ? '늘림' : '진입', coin:n.coin, a:w.a, long:n.szi > 0, usd:add, px:this.marks[n.coin] || n.entry, T:now });
    }
  },
  addMove(m){ this.moves.unshift(m); this.moves = this.moves.slice(0, 200); LC.bus.emit('hl', 'move');
    if(m.usd >= 1e6) LC.toast(`고래 ${m.long ? '롱' : '숏'} ${m.kind} · ${m.coin} $${LC.fmtBig(m.usd)}`, m.long ? 'up' : 'down', 6000) },
  addLiq(l){
    this.liqs.unshift(l); this.liqs = this.liqs.slice(0, 200); LC.bus.emit('hl', 'liq');
    const F = LC.panels.find(p => p.id === 'flow'); if(F && F.onLiq) F.onLiq({ ex:'Hyperliquid', s:toSym(l.coin), long:l.long, p:l.px, usd:l.usd, T:l.T });
    LC.toast(`하이퍼리퀴드 고래 ${l.long ? '롱' : '숏'} 청산 · ${l.coin} $${LC.fmtBig(l.usd)}`, 'alert', 8000); LC.beep(l.long ? 300 : 900, 0.2);
  },
  /* 한 코인의 고래 포지션 전체 */
  positions(coin){
    const out = [];
    Object.entries(this.pos).forEach(([a, s]) => s.list.forEach(p => { if(!coin || p.coin === coin) out.push({ ...p, a }) }));
    return out.sort((x, y) => y.val - x.val);
  }
};

/* 차트 위 청산 지도: 고래 포지션의 청산가를 가격대별로 모아 오른쪽에 막대로 */
const MAP = {
  draw(ctx, dr, A){
    const P = LC.panels.find(p => p.id === 'whale'); if(!P || !P.cfg.map) return;
    const v = dr.v; if(v.market !== 'futures') return;
    const list = HL.positions(toCoin(v.sym)).filter(p => p.liq); if(!list.length) return;
    const top = v.series.coordinateToPrice(0), bot = v.series.coordinateToPrice(A.h); if(top == null || bot == null) return;
    const bins = 60, step = (top - bot) / bins, buck = new Array(bins).fill(null).map(() => ({l:0, s:0}));
    list.forEach(p => { const i = Math.floor((top - p.liq) / step); if(i >= 0 && i < bins) buck[i][p.szi > 0 ? 'l' : 's'] += p.val });
    const max = Math.max(...buck.map(b => b.l + b.s)); if(!max) return;
    const long = /^(4h|6h|12h|1d|3d|1w)$/.test(v.tf), h = A.h / bins, W = long ? Math.min(70, A.w * 0.1) : Math.min(160, A.w * 0.25);
    const lblMin = long ? [...buck].map(b => b.l + b.s).sort((a, b) => b - a)[1] || max : max * 0.35;   /* 긴 봉에선 큰 것 두 개만 금액 표시 */
    buck.forEach((b, i) => { if(!b.l && !b.s) return; const y = i * h;
      const wl = b.l / max * W, ws = b.s / max * W;
      ctx.fillStyle = 'rgba(240,97,109,.55)'; ctx.fillRect(A.w - wl, y + 1, wl, h - 2);
      ctx.fillStyle = 'rgba(91,156,246,.55)'; ctx.fillRect(A.w - wl - ws, y + 1, ws, h - 2);
      if(b.l + b.s >= lblMin && b.l + b.s > 0){ ctx.font = '11px  "Noto Sans KR", sans-serif'; ctx.fillStyle = document.documentElement.dataset.theme === 'light' ? '#3a3f4a' : '#e8eef6'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
        ctx.fillText('$' + LC.fmtBig(b.l + b.s), A.w - wl - ws - 4, y + h/2); ctx.textAlign = 'left' } });
    if(P.cfg.entries) list.slice(0, 12).forEach(p => { const y = dr.pToY(p.entry); if(y == null) return;
      ctx.strokeStyle = p.szi > 0 ? 'rgba(91,156,246,.8)' : 'rgba(240,97,109,.8)'; ctx.setLineDash([2,3]); ctx.beginPath(); ctx.moveTo(A.w - 220, y); ctx.lineTo(A.w, y); ctx.stroke(); ctx.setLineDash([]);
      ctx.font = '10px  "Noto Sans KR", sans-serif'; ctx.fillStyle = ctx.strokeStyle; ctx.fillText(`${p.szi > 0 ? '롱' : '숏'} $${LC.fmtBig(p.val)}`, A.w - 218, y - 3) });
  }
};
LC.overlays = LC.overlays || []; LC.overlays.push(MAP);

/* 오른쪽 창: 고래 */
const W = {
  id:'whale', label:'고래', icon:'<path d="M3 13c2-4 7-6 11-5 3 .7 5 3 7 2-1 3-3 5-6 5H9l-3 3v-3c-2-.5-3-1-3-2z"/><circle cx="15" cy="11" r=".8"/>',
  tab:'coin', cfg: Object.assign({ map:true, entries:false }, store.get('whaleCfg', {})),
  mount(el, app){
    this.el = el; this.app = app;
    el.innerHTML = `<div class="sub-tabs"><button data-t="coin" class="on">이 종목</button><button data-t="all">전체</button><button data-t="moves">움직임</button><button data-t="liqs">청산</button></div>
      <div class="flow-ctl"><label class="chk"><input type="checkbox" data-c="map" ${this.cfg.map?'checked':''}>차트에 청산 지도</label>
        <label class="chk"><input type="checkbox" data-c="entries" ${this.cfg.entries?'checked':''}>고래 진입가</label><span class="dim wh-st"></span></div>
      <div class="wh-sum"></div><div class="feed wh-feed"></div>`;
    el.querySelector('.sub-tabs').onclick = e => { const b = e.target.closest('button'); if(!b) return; this.tab = b.dataset.t;
      el.querySelectorAll('.sub-tabs button').forEach(x => x.classList.toggle('on', x === b)); this.render() };
    el.querySelector('.flow-ctl').onchange = e => { const k = e.target.dataset.c; if(k){ this.cfg[k] = e.target.checked; store.set('whaleCfg', this.cfg); if(e.target.checked) HL.start() } };
    el.querySelector('.wh-feed').onclick = e => { const r = e.target.closest('[data-s]'); if(r && !e.target.closest('a')) app.openSymbol(r.dataset.s, 'futures') };
    LC.bus.on('hl', () => { if(!this.el.hidden) this.render() });
    /* 고래 조회(계정 120개)는 처음 열 때 바로 하지 않아요. 고래 창이나 위젯을 열면 그때 시작하고,
       차트 청산 지도가 켜져 있으면 차트가 다 뜬 뒤 40초쯤 지나서 천천히 시작해요 */
    setTimeout(() => { if(this.cfg.map || !this.el.hidden) HL.start() }, 40000);
    setInterval(() => { if(!this.el.hidden) this.status() }, 1000);
  },
  onSymbol(){ if(!this.el.hidden) this.render() },
  onShow(on){ if(on){ HL.start(); this.render() } },
  status(){ const s = this.el.querySelector('.wh-st');
    s.textContent = HL.err ? HL.err : !HL.ready ? `고래 ${HL.whales.length}명 불러오는 중…` : `고래 ${HL.whales.length}명 · ${Math.round((Date.now() - HL.lastPoll)/1000)}초 전` },
  row(p){ const long = p.szi > 0, mark = HL.marks[p.coin], dist = p.liq && mark ? (p.liq/mark - 1)*100 : null;
    return `<div class="frow wh" data-s="${esc(toSym(p.coin))}"><span><b class="${long?'up':'down'}">${long?'롱':'숏'}</b> ${this.tab === 'all' ? `<b>${esc(p.coin)}</b> ` : ''}<a class="dim" href="https://hypurrscan.io/address/${esc(p.a)}" target="_blank" rel="noopener">${short(p.a)}</a></span>
      <span class="num">$${LC.fmtBig(p.val)}${p.lev ? ` <small class="dim">${p.lev}x</small>` : ''}</span><span class="num ${p.upnl >= 0 ? 'up' : 'down'}">${p.upnl >= 0 ? '+' : ''}${LC.fmtBig(p.upnl)}</span>
      <small class="num dim wh-2">진입 ${LC.fmtPx(p.entry)} · 청산 ${p.liq ? LC.fmtPx(p.liq) + (dist != null ? ` (${LC.fmtPct(dist)})` : '') : '없음'}</small></div>` },
  render(){
    this.status();
    const sum = this.el.querySelector('.wh-sum'), feed = this.el.querySelector('.wh-feed'), v = this.app.v;
    if(!HL.ready){ sum.innerHTML = ''; feed.innerHTML = '<div class="empty">하이퍼리퀴드 큰 계정들의 포지션을 모으는 중이에요. 처음엔 1분쯤 걸려요.</div>'; return }
    if(this.tab === 'coin' || this.tab === 'all'){
      const coin = v ? toCoin(v.sym) : 'BTC', list = HL.positions(this.tab === 'coin' ? coin : null).slice(0, 80);
      const L = list.filter(p => p.szi > 0), S = list.filter(p => p.szi < 0), sv = a => a.reduce((s, p) => s + p.val, 0);
      const avg = a => { const q = a.reduce((s, p) => s + Math.abs(p.szi), 0); return q ? a.reduce((s, p) => s + p.entry*Math.abs(p.szi), 0) / q : null };
      const lv = sv(L), svv = sv(S), r = lv + svv ? lv / (lv + svv) * 100 : 50;
      sum.innerHTML = this.tab === 'coin' ? `<div class="wh-head"><b>${esc(coin)}</b> 고래 ${list.length}명 <span class="dim">(하이퍼리퀴드 계좌 상위 ${HL.whales.length}명 중)</span></div>
        <div class="imb"><div class="imb-bar"><i style="width:${r.toFixed(1)}%"></i></div><div class="imb-t num"><span class="up">롱 $${LC.fmtBig(lv)} · 평단 ${avg(L) ? LC.fmtPx(avg(L)) : '-'}</span><span class="down">숏 $${LC.fmtBig(svv)} · 평단 ${avg(S) ? LC.fmtPx(avg(S)) : '-'}</span></div></div>` : '<div class="wh-head">모든 코인에서 가장 큰 고래 포지션</div>';
      feed.innerHTML = list.length ? list.map(p => this.row(p)).join('') : '<div class="empty">이 코인에 포지션을 가진 고래가 없어요</div>';
    } else if(this.tab === 'moves'){
      sum.innerHTML = '<div class="wh-head">고래가 $20만 이상 들어가거나 줄이거나 끝낸 기록 <span class="dim">(45초마다 확인)</span></div>';
      feed.innerHTML = HL.moves.length ? HL.moves.map(m => `<div class="frow wh" data-s="${esc(toSym(m.coin))}"><span><b class="${m.long?'up':'down'}">${m.long?'롱':'숏'} ${m.kind}</b> <b>${esc(m.coin)}</b> <a class="dim" href="https://hypurrscan.io/address/${esc(m.a)}" target="_blank" rel="noopener">${short(m.a)}</a></span>
        <span class="num">$${LC.fmtBig(m.usd)}</span><span class="num dim">${LC.fmtClock(m.T)}</span></div>`).join('') : '<div class="empty">아직 기록이 없어요. 켜 두면 쌓여요.</div>';
    } else {
      sum.innerHTML = '<div class="wh-head">고래 계정의 실제 청산 <span class="dim">(포지션이 청산가 근처에서 사라지면 체결 기록으로 확인해요)</span></div>';
      feed.innerHTML = HL.liqs.length ? HL.liqs.map(l => `<div class="frow wh" data-s="${esc(toSym(l.coin))}"><span><b class="${l.long?'down':'up'}">${l.long?'롱 청산':'숏 청산'}</b> <b>${esc(l.coin)}</b> <a class="dim" href="https://hypurrscan.io/address/${esc(l.a)}" target="_blank" rel="noopener">${short(l.a)}</a></span>
        <span class="num">$${LC.fmtBig(l.usd)}</span><span class="num dim">${LC.fmtClock(l.T)}</span></div>`).join('') : '<div class="empty">아직 고래 청산이 없어요. 생기면 소리와 함께 여기와 체결·청산 탭에 떠요.</div>';
    }
  }
};
LC.panels.push(W);
})();

;
/* js/hlmarket.js */
/* 하이퍼리퀴드 주식·원자재 시장(HIP-3: xyz, flx, km 등) 시세와 봉. 차트에서 market 'hl', 종목 이름은 'xyz:NVDA' 꼴 */
(() => {
const API = 'https://api.hyperliquid.xyz/info', WS = 'wss://api.hyperliquid.xyz/ws';
const post = b => LC.fetchT(API, { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(b) }).then(r => { if(!r.ok) throw new Error(r.status); return r.json() });
const SKIP_DEX = new Set(['hyna']);   /* 코인만 있는 거래소 */
const H = LC.hlm = {
  dexes: {}, ready: false, at: 0,
  async load(){
    if(this.busy) return; this.busy = true;
    try{
      if(!this.dexList){ const d = await post({ type:'perpDexs' }); this.dexList = d.filter(Boolean).filter(x => !SKIP_DEX.has(x.name)); this.dexList.forEach(x => this.dexes[x.name] = x.fullName || x.name) }
      const T = LC.app.tickers.hl = LC.app.tickers.hl || {}, I = LC.app.info.hl = LC.app.info.hl || {};
      const coinSet = new Set(Object.values(LC.app.info.futures || {}).filter(x => x.ut === 'COIN').map(x => x.base));
      await Promise.all(this.dexList.map(async dx => { try{ const [m, c] = await post({ type:'metaAndAssetCtxs', dex:dx.name });
        m.universe.forEach((u, i) => { const x = c[i]; if(!x || u.isDelisted) return; const name = u.name.split(':')[1] || u.name;
          if(coinSet.has(name) || coinSet.has(name.replace(/^k/, ''))) return;
          const px = +(x.midPx || x.markPx), prev = +x.prevDayPx; if(!px) return;
          T[u.name] = { c:px, P: prev ? (px/prev - 1)*100 : 0, q:+x.dayNtlVlm || 0, h:null, l:null };
          if(!I[u.name]) I[u.name] = { prec: Math.max(0, Math.min(6 - u.szDecimals, LC.autoPrec(px) + 1)), base:name, dex:dx.name } }) }catch(e){} }));
      this.ready = true; this.at = Date.now(); LC.bus && LC.bus.emit('hlTick');
    }catch(e){} finally{ this.busy = false }
  },
  /* 하이퍼리퀴드 종목 시세는 쓰는 동안만 15초마다 받아요: 그 종목 차트를 보고 있거나, 목록·찾기 창이 최근 1분 안에 달라고 했거나, 즐겨찾기에 있을 때.
     아니면 5분에 한 번만 받아요 (바이낸스 차트만 볼 때 쓸데없는 요청을 줄이려고) */
  need(){ if(Date.now() - (this.needAt || 0) < 60000) return true; const A = LC.app; if(A && (A.views || []).some(v => v.market === 'hl')) return true;
    try{ const P = (LC.panels || []).find(p => p.id === 'list'); if(P && P.el && !P.el.hidden && !A.asideHidden && P.favs && P.favs('hl').length) return true }catch(e){} return false },
  start(){ this.needAt = Date.now(); if(this.timer){ if(Date.now() - (this.at || 0) > 15000) this.load(); return } this.load();
    this.timer = setInterval(() => { if(!document.hidden && (this.need() || Date.now() - (this.at || 0) > 3e5)) this.load() }, 15000);
    document.addEventListener('visibilitychange', () => { if(!document.hidden && this.need() && Date.now() - (this.at || 0) > 15000) this.load() }) },
  label(sym){ const d = sym.split(':')[0]; return 'HL·' + (d.length <= 4 ? d.toUpperCase() : d) },
  async klines(sym, tf, endMs){ const ms = LC.TFMS[tf] || 6e4, end = endMs || Date.now();
    const r = await post({ type:'candleSnapshot', req:{ coin:sym, interval:tf, startTime:end - 1000*ms, endTime:end } });
    return r.map(k => ({ time:Math.floor(k.t/1000), open:+k.o, high:+k.h, low:+k.l, close:+k.c, volume:+k.v, tbv:0 })) },
  stream(sym, tf, onBar, onState){
    const ws = LC.openWS(WS, m => { if(m.channel !== 'candle' || !m.data || m.data.s !== sym || m.data.i !== tf) return; const k = m.data;
      onBar({ time:Math.floor(k.t/1000), open:+k.o, high:+k.h, low:+k.l, close:+k.c, volume:+k.v, tbv:0 }) }, onState,
      w => w.send(JSON.stringify({ method:'subscribe', subscription:{ type:'candle', coin:sym, interval:tf } })));
    ws.keepAlive({ method:'ping' }, 45000); return ws }
};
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
const NEED_V = '1.5', oldV = i => !!(i && i.ok !== false && (parseFloat(i.v) || 0) < parseFloat(NEED_V));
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

  /* 알림 목록 창 */
  alerts(){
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
        $('#al-ps').innerHTML = k === 'price' ? `<input id="al-lv" type="number" step="any" value="${px ? +px.toPrecision(6) : ''}"> <span class="dim">지금 ${px ? LC.fmtN(px, v.prec) : '-'}</span>`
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
        <div class="row"><label><input type="checkbox" id="sv-tg" ${store.get('srvTg', false) ? 'checked' : ''}> 알림선을 서버로 보내기</label></div>
        <div class="row"><label><input type="checkbox" id="sv-up1"> 업비트 상장·유의 공지</label><label><input type="checkbox" id="sv-nw"> ★★★ 중요 뉴스</label><label title="매주 월요일 오전 9시, 지난 7일 매매 일지 요약"><input type="checkbox" id="sv-wk"> 주간 복기</label><label title="FOMC·CPI 같은 큰 발표 30분 전"><input type="checkbox" id="sv-cal"> 경제 발표 30분 전</label><label title="사이트를 닫아도 와요. 일봉 34코인에 추세 돌파 v4 규칙(기본값)을 돌려 매수 확정·1차 익절·손절·청산을 알려요. 서버 v1.4부터"><input type="checkbox" id="sv-tb"> 추세 돌파 신호 (일봉 34코인)</label><button class="btn" id="sv-al">알림 목록 열기</button></div>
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
          + (oldV(i) ? ` · ⚠ 서버 코드가 옛 버전이에요. GitHub의 worker/wuho-api.js(v${NEED_V})를 Cloudflare에 붙여넣으면 경제 일정·주간 복기·무료 번역·추세 돌파 텔레그램 알림이 켜져요` : ''), this.on && i && (!(i.kv && i.tg) || oldV(i)));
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
      const opt = () => this.code && this.api('/opt/' + this.code, { method: 'PUT', body: { upbit: $('#sv-up1').checked, news: $('#sv-nw').checked, weekly: $('#sv-wk').checked, cal: $('#sv-cal').checked, tb: $('#sv-tb').checked } }).catch(e => say('#sv-tgst', e.message, true));
      $('#sv-up1').onchange = $('#sv-nw').onchange = $('#sv-wk').onchange = $('#sv-cal').onchange = $('#sv-tb').onchange = opt;
      if(this.on && this.code) this.pull().then(d => { const o = (d && d.opt) || {}; $('#sv-up1').checked = o.upbit !== false; $('#sv-nw').checked = o.news !== false; $('#sv-wk').checked = o.weekly !== false; $('#sv-cal').checked = o.cal !== false; $('#sv-tb').checked = o.tb === true });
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
    setTimeout(() => LC.toast(`내 서버가 옛 버전(v${i.v || '?'})이에요. 새 서버 코드(v${NEED_V})를 Cloudflare에 붙여넣으면 경제 일정, 주간 복기, 추세 돌파 텔레그램 알림이 켜져요.`, 'alert', 12000), 3000) } }).catch(() => {}); S.autoPull(); if(LC.Drawings){ setTimeout(() => S.pull(), 4000); setInterval(() => S.pull(), 60000) } } else S.ready = true;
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
/* js/feeds.js */
/* 오른쪽 창: 지표 목록, 아비트라지, 뉴스, X 피드 */
(() => {
const { esc, store, getJSON } = LC;
const ago = t => { const s = Math.max(0, (Date.now() - t) / 1000); return s < 60 ? '방금' : s < 3600 ? Math.floor(s/60) + '분 전' : s < 86400 ? Math.floor(s/3600) + '시간 전' : Math.floor(s/86400) + '일 전' };
const strip = h => { const d = document.createElement('div'); d.innerHTML = String(h || '').replace(/<br\s*\/?>/gi, '\n'); return (d.textContent || '').replace(/\s+\n/g, '\n').trim() };
const RSS = u => `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(u)}`;
const pTime = s => { const t = Date.parse(String(s).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? '' : 'Z')); return isNaN(t) ? Date.now() : t };

/* ── 지금 차트에 들어간 지표 ── */
const IND = {
  id:'ind', label:'지표',
  mount(el, app){ this.el = el; this.app = app;
    el.innerHTML = `<div class="fd-head"><b>이 차트의 지표</b><button class="btn sm" id="indAdd">+ 지표 추가</button></div><div class="fd-list ind-list"></div>`;
    el.querySelector('#indAdd').onclick = () => app.indModal();
    el.querySelector('.ind-list').onclick = e => { const a = e.target.closest('[data-a]'), r = e.target.closest('[data-id]'); if(!r) return; const v = app.v, ind = v && v.inds.find(i => i.id === r.dataset.id); if(!ind) return;
      if(!a || a.dataset.a === 'set') return v.editInd(ind);
      v.onLegendClick({ target: v.q(`.lgr[data-id="${ind.id}"] [data-a="${a.dataset.a}"]`) }); this.render() };
    setInterval(() => { if(!el.hidden) this.render() }, 2000) },
  onSymbol(){ if(!this.el.hidden) this.render() }, onShow(on){ if(on) this.render() },
  render(){ const v = this.app.v, L = this.el.querySelector('.ind-list'); if(!v) return;
    const sig = v.inds.map(i => i.id + i.hidden + i.color + JSON.stringify(i.params)).join('|'); if(sig === this.sig) return; this.sig = sig;
    L.innerHTML = v.inds.length ? v.inds.map(i => `<div class="ind-row ${i.hidden ? 'off' : ''}" data-id="${i.id}"><i style="background:${LC.color.parseColor(i.color || '#888888').hex}"></i>
      <div><b>${esc(i.def.title ? i.def.title(i.params) : i.def.label)}</b><small class="dim">${esc(i.def.cat || '')} · ${i.def.overlay ? '차트 위' : '아래 칸'}</small></div>
      <span class="ix-act"><button data-a="eye" title="보이기/숨기기">${i.hidden ? '◌' : '◉'}</button><button data-a="set" title="설정">⚙</button><button data-a="del" title="지우기">✕</button></span></div>`).join('')
      : '<div class="empty">아직 지표가 없어요. 위의 "지표 추가"를 눌러 보세요.</div>' }
};

/* ── 아비트라지: 거래소 간 선물 가격·펀딩 차이 ── */
const EX = {
  Binance: async () => { const [p, f] = await Promise.all([getJSON(`${LC.EP.futures.rest}/ticker/price`), getJSON(`${LC.EP.futures.rest}/premiumIndex`)]);
    const o = {}; p.forEach(x => { if(x.symbol.endsWith('USDT')) o[x.symbol.slice(0, -4)] = { p:+x.price } }); f.forEach(x => { const b = x.symbol.slice(0, -4); if(o[b]) o[b].f = +x.lastFundingRate*100 }); return o },
  Bybit: async () => { const d = await getJSON('https://api.bybit.com/v5/market/tickers?category=linear'); const o = {};
    d.result.list.forEach(x => { if(x.symbol.endsWith('USDT') && +x.lastPrice) o[x.symbol.slice(0, -4)] = { p:+x.lastPrice, f: x.fundingRate === '' ? null : +x.fundingRate*100 } }); return o },
  OKX: async () => { const d = await getJSON('https://www.okx.com/api/v5/market/tickers?instType=SWAP'); const o = {};
    d.data.forEach(x => { if(x.instId.endsWith('-USDT-SWAP') && +x.last) o[x.instId.split('-')[0]] = { p:+x.last } }); return o },
  Bitget: async () => { const d = await getJSON('https://api.bitget.com/api/v2/mix/market/tickers?productType=USDT-FUTURES'); const o = {};
    d.data.forEach(x => { if(x.symbol.endsWith('USDT') && +x.lastPr) o[x.symbol.slice(0, -4)] = { p:+x.lastPr, f: x.fundingRate != null ? +x.fundingRate*100 : null } }); return o },
  Gate: async () => { const d = await getJSON('https://api.gateio.ws/api/v4/futures/usdt/tickers'); const o = {};
    d.forEach(x => { if(x.contract.endsWith('_USDT') && +x.last) o[x.contract.slice(0, -5)] = { p:+x.last, f: x.funding_rate != null ? +x.funding_rate*100 : null } }); return o }
};
const ARB = {
  id:'arb', label:'아비트라지', tab: store.get('arbTab', 'px'), data:{},
  mount(el, app){ this.el = el; this.app = app;
    el.innerHTML = `<div class="sub-tabs"><button data-t="px">가격 차이</button><button data-t="fd">펀딩 차이</button><button data-t="kp">김치 프리미엄</button></div>
      <div class="fd-sub dim"></div><div class="arb-head"></div><div class="fd-list arb-list"></div>`;
    el.querySelector('.sub-tabs').onclick = e => { const b = e.target.closest('button'); if(!b) return; this.tab = b.dataset.t; store.set('arbTab', this.tab); this.render(); if(this.tab === 'kp') this.loadKp() };
    el.querySelector('.arb-list').onclick = e => { const r = e.target.closest('[data-s]'); if(r) app.openSymbol(r.dataset.s, 'futures') };
    setInterval(() => { if(!el.hidden){ this.load(); if(this.tab === 'kp') this.loadKp() } }, 15000) },
  onShow(on){ if(on){ this.load(); if(this.tab === 'kp') this.loadKp() } },
  async load(){ if(this.busy) return; this.busy = true;
    const r = await Promise.allSettled(Object.entries(EX).map(async ([n, f]) => [n, await f()]));
    r.forEach(x => { if(x.status === 'fulfilled') this.data[x.value[0]] = x.value[1] }); this.at = Date.now(); this.busy = false; this.render() },
  async loadKp(){ try{ if(!this.kpAt || Date.now() - this.kpAt > 14000){ this.kpAt = Date.now();
      const [up, bn] = await Promise.all([getJSON('https://api.upbit.com/v1/ticker/all?quote_currencies=KRW'), getJSON(`${LC.EP.spot.rest}/ticker/price`)]);
      const P = Object.fromEntries(bn.filter(x => x.symbol.endsWith('USDT')).map(x => [x.symbol.slice(0, -4), +x.price])), usdt = (up.find(x => x.market === 'KRW-USDT') || {}).trade_price;
      this.kp = { usdt, rows: up.filter(x => P[x.market.slice(4)] && usdt).map(x => { const c = x.market.slice(4); return { c, krw:x.trade_price, kp:(x.trade_price/(P[c]*usdt) - 1)*100, vol:x.acc_trade_price_24h } }).sort((a, b) => b.vol - a.vol).slice(0, 60) } } }catch(e){} this.render() },
  render(){
    if(this.el.hidden) return; this.el.querySelectorAll('.sub-tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === this.tab));
    const L = this.el.querySelector('.arb-list'), H = this.el.querySelector('.arb-head'), sub = this.el.querySelector('.fd-sub'), names = Object.keys(this.data);
    if(this.tab === 'kp'){ sub.textContent = '업비트 원화 가격을 업비트 USDT 시세로 바꿔 바이낸스와 비교 (거래대금 순)';
      H.innerHTML = '<div class="arow h"><span>코인</span><span>업비트</span><span>김프</span></div>';
      L.innerHTML = this.kp ? this.kp.rows.map(r => `<div class="arow" data-s="${esc(r.c)}USDT"><b>${esc(r.c)}</b><span class="num">₩${LC.fmtPx(r.krw)}</span><span class="num ${r.kp >= 0 ? 'up' : 'down'}">${Math.abs(r.kp) >= 15 ? '⚠ ' : ''}${LC.fmtPct(r.kp)}</span></div>`).join('') : '<div class="empty">불러오는 중…</div>'; return }
    if(!names.length){ L.innerHTML = '<div class="empty">거래소 5곳 시세를 모으는 중…</div>'; return }
    const top = new Set(Object.entries((this.app.tickers.futures || {})).sort((a, b) => b[1].q - a[1].q).slice(0, 200).map(x => x[0].slice(0, -4)));
    const bases = Object.keys(this.data.Binance || {}).filter(b => !top.size || top.has(b));
    sub.textContent = `${names.join(' · ')} 무기한 선물 · ${this.at ? ago(this.at) : ''} 갱신 · 차이가 20% 넘으면 같은 이름 다른 코인일 수 있어 뺐어요`;
    if(this.tab === 'px'){
      const rows = bases.map(b => { const q = names.map(n => [n, (this.data[n][b] || {}).p]).filter(x => x[1]); if(q.length < 3) return null;
        q.sort((x, y) => x[1] - y[1]); const lo = q[0], hi = q[q.length-1], sp = (hi[1]/lo[1] - 1)*100; return sp > 20 ? null : { b, lo, hi, sp, n:q.length } }).filter(Boolean).sort((x, y) => y.sp - x.sp).slice(0, 60);
      H.innerHTML = '<div class="arow h"><span>코인</span><span>싸게 → 비싸게</span><span>차이</span></div>';
      L.innerHTML = rows.map(r => `<div class="arow" data-s="${esc(r.b)}USDT"><b>${esc(r.b)}<small class="dim">${r.n}곳</small></b><span class="num"><small>${r.lo[0]}</small> ${LC.fmtPx(r.lo[1])}<br><small>${r.hi[0]}</small> ${LC.fmtPx(r.hi[1])}</span><span class="num ${r.sp >= 0.3 ? 'up' : ''}">${r.sp.toFixed(3)}%</span></div>`).join('');
    } else {
      const rows = bases.map(b => { const q = names.map(n => [n, (this.data[n][b] || {}).f]).filter(x => x[1] != null && isFinite(x[1])); if(q.length < 2) return null;
        q.sort((x, y) => x[1] - y[1]); const lo = q[0], hi = q[q.length-1]; return { b, lo, hi, d:hi[1] - lo[1] } }).filter(Boolean).sort((x, y) => y.d - x.d).slice(0, 60);
      H.innerHTML = '<div class="arow h"><span>코인</span><span>낮은 곳 → 높은 곳</span><span>차이</span></div>';
      L.innerHTML = rows.map(r => `<div class="arow" data-s="${esc(r.b)}USDT"><b>${esc(r.b)}</b><span class="num"><small>${r.lo[0]}</small> <span class="${r.lo[1] >= 0 ? 'up' : 'down'}">${r.lo[1].toFixed(4)}%</span><br><small>${r.hi[0]}</small> <span class="${r.hi[1] >= 0 ? 'up' : 'down'}">${r.hi[1].toFixed(4)}%</span></span><span class="num">${r.d.toFixed(4)}%</span></div>`).join('');
    }
  }
};

/* ── 뉴스: newscore.js(LC.news)가 모으고 분류한 걸 중요도·시간 순으로 보여줘요 ── */
const NEWS = {
  id:'news', label:'뉴스', tab: store.get('newsTab2', 'all'),
  mount(el, app){ this.el = el; this.app = app;
    el.innerHTML = `<div class="fd-head"><b>암호화폐 뉴스</b><a class="btn sm" href="news.html" target="_blank" rel="noopener">크게 보기 ↗</a></div>
      <div class="sub-tabs"><button data-t="all">최신</button><button data-t="imp">중요도 순</button><button data-t="coin">이 종목</button><button data-t="ntc">거래소 공지</button></div><div class="fd-sub dim"></div><div class="fd-list news-list"></div>`;
    el.querySelector('.sub-tabs').onclick = e => { const b = e.target.closest('button'); if(!b) return; this.tab = b.dataset.t; store.set('newsTab2', this.tab); this.render(); if(this.tab === 'ntc' && !LC.news.notices.length) this.loadN() };
    setInterval(() => { if(!el.hidden) this.load() }, 300000); setInterval(() => { if(!el.hidden) this.render() }, 30000) },
  onShow(on){ if(on){ if(!LC.news.at || Date.now() - LC.news.at > 120000) this.load(); if(this.tab === 'ntc') this.loadN(); this.render() } }, onSymbol(){ if(!this.el.hidden && this.tab === 'coin') this.render() },
  async load(){ if(!this._tr){ this._tr = 1; LC.bus && LC.bus.on('newsTr', () => this.render()) } if(this.busy) return; this.busy = true; this.render(); try{ await LC.news.load() }catch(e){} LC.news.loadedOnce = true; this.busy = false; this.render() },
  async loadN(){ try{ await LC.news.loadNotices() }catch(e){} this.render() },
  render(){ if(this.el.hidden) return; const N = LC.news; this.el.querySelectorAll('.sub-tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === this.tab));
    const sub = this.el.querySelector('.fd-sub'), L = this.el.querySelector('.news-list');
    if(this.tab === 'ntc'){ sub.textContent = LC.srv && LC.srv.on ? '바이낸스 · 바이비트 · 비트겟 · 업비트 · OKX 공지' : '바이낸스 · 바이비트 · 비트겟 공지 (업비트·OKX는 내 서버를 연결하면 보여요)';
      L.innerHTML = N.notices.length ? N.notices.slice(0, 80).map(x => `<a class="nrow" href="${esc(x.link)}" target="_blank" rel="noopener"><div class="nmeta"><b>${esc(x.ex)}</b><span class="nk ${x.kind}">${N.NKIND[x.kind]}</span><span class="dim">${ago(x.t)}</span></div><div class="ntitle">${esc(x.title)}</div></a>`).join('') : '<div class="empty">공지를 불러오는 중…</div>'; return }
    const v = this.app.v, coin = v ? v.sym.replace(/USDT$/, '').replace(/^1000/, '') : 'BTC', NM = { BTC:'비트코인|bitcoin', ETH:'이더리움|ethereum|ether', SOL:'솔라나|solana', XRP:'리플|xrp|ripple', DOGE:'도지|dogecoin' };
    const re = new RegExp(`(\\b${coin}\\b|${NM[coin] || coin})`, 'i');
    let items = N.items.filter(x => !x.cl || x.cl === x);
    if(this.tab === 'coin') items = items.filter(x => re.test(x.title));
    if(this.tab === 'imp') items = items.filter(x => Date.now() - x.t < 864e5).sort((a, b) => b.stars - a.stars || b.srcN - a.srcN || b.t - a.t);
    sub.textContent = this.busy && !N.items.length ? '뉴스를 모으는 중…' : N.at ? `${N.ok}/${N.SOURCES.length}곳 · ${ago(N.at)} 갱신 · ★ 많을수록 시장 전체에 큰 뉴스` : '';
    L.innerHTML = items.length ? items.slice(0, 120).map(x => { const S = N.STATUS[x.status]; return `<a class="nrow" href="${esc(x.link)}" target="_blank" rel="noopener"><div class="nmeta"><span class="nst" style="--c:${S[2]}">${S[0]}</span><b class="${x.lang}">${esc(x.src)}</b>${x.srcN > 1 ? `<span class="dim">+${x.srcN - 1}곳</span>` : ''}<span class="stars s${x.stars}">${'★'.repeat(x.stars)}</span><span class="dim" style="margin-left:auto">${ago(x.t)}</span></div><div class="ntitle"${x.ko ? ` title="${esc(x.title)}"` : ''}>${esc(x.ko || x.title)}</div></a>` }).join('')
      : `<div class="empty">${this.busy ? LC.skel(7, 'tall') : this.tab === 'coin' ? `${esc(coin)} 관련 최근 뉴스가 없어요` : '뉴스를 못 받았어요. 잠시 뒤 다시 열어 주세요.'}</div>` }
};

/* ── X 피드: 공개 미러(니터) RSS로 계정들의 최근 글을 모아요 ── */
const X_DEF = ['WuBlockchain','tier10k','whale_alert','lookonchain','KobeissiLetter','zerohedge','BitcoinMagazine','DeItaone'];
const MIRRORS = ['https://nitter.net', 'https://xcancel.com', 'https://nitter.poast.org'];
const XF = {
  id:'x', label:'X 피드', items:[], accts: store.get('xAccts', X_DEF),
  mount(el, app){ this.el = el;
    el.innerHTML = `<div class="sub-tabs"><button data-t="feed" class="on">피드</button><button data-t="set">계정 설정</button></div><div class="fd-sub dim"></div><div class="fd-list x-list"></div>`;
    el.querySelector('.sub-tabs').onclick = e => { const b = e.target.closest('button'); if(!b) return; this.tab = b.dataset.t; el.querySelectorAll('.sub-tabs button').forEach(x => x.classList.toggle('on', x === b)); this.render() };
    el.querySelector('.x-list').addEventListener('click', e => { const d = e.target.closest('[data-del]'); if(d){ this.accts = this.accts.filter(a => a !== d.dataset.del); store.set('xAccts', this.accts); this.render() }
      if(e.target.id === 'xAdd'){ const v = (el.querySelector('#xIn').value || '').trim().replace(/^@/, '').replace(/^https?:\/\/(x|twitter)\.com\//, '').split(/[/?]/)[0];
        if(/^\w{1,15}$/.test(v) && !this.accts.includes(v)){ this.accts.push(v); store.set('xAccts', this.accts); this.render(); this.load() } }
      if(e.target.id === 'xReset'){ this.accts = [...X_DEF]; store.set('xAccts', this.accts); this.render(); this.load() } });
    this.tab = 'feed'; setInterval(() => { if(!el.hidden) this.load() }, 180000); setInterval(() => { if(!el.hidden && this.tab === 'feed') this.render() }, 30000) },
  onShow(on){ if(on){ if(!this.at || Date.now() - this.at > 90000) this.load(); this.render() } },
  async one(a){ for(const m of MIRRORS){ try{ const d = await getJSON(RSS(`${m}/${a}/rss`)); if(d.status === 'ok' && d.items.length) return d.items.map(i => {
      const rt = /^RT by/i.test(i.title); return { a, rt, text: strip(i.description) || strip(i.title), link: String(i.link).replace(/^https?:\/\/[^/]+/, 'https://x.com').replace(/#m$/, ''), t:pTime(i.pubDate) } }) }catch(e){} } throw 0 },
  async load(){ if(this.busy) return; this.busy = true; this.render();
    const r = await Promise.allSettled(this.accts.map(a => this.one(a))); const all = []; let ok = 0;
    r.forEach(x => { if(x.status === 'fulfilled'){ ok++; all.push(...x.value) } });
    this.items = all.sort((a, b) => b.t - a.t).slice(0, 150); this.ok = ok; this.at = Date.now(); this.busy = false; this.render() },
  render(){ if(this.el.hidden) return; const L = this.el.querySelector('.x-list'), sub = this.el.querySelector('.fd-sub');
    if(this.tab === 'set'){ sub.textContent = '글을 모을 X 계정 (아이디만, @ 없이)';
      L.innerHTML = `<div class="x-add"><input class="inp" id="xIn" placeholder="예: lookonchain"><button class="btn sm" id="xAdd">추가</button></div>`
        + this.accts.map(a => `<div class="arow"><b>@${esc(a)}</b><span></span><button class="hb" data-del="${esc(a)}" title="빼기">✕</button></div>`).join('') + '<div style="padding:10px"><button class="btn sm" id="xReset">기본 계정으로</button></div>'; return }
    sub.textContent = this.busy && !this.items.length ? `계정 ${this.accts.length}곳 글을 모으는 중…` : `${this.ok || 0}/${this.accts.length}개 계정 · ${this.at ? ago(this.at) : ''} 갱신 · 공개 미러라 가끔 늦거나 빠질 수 있어요`;
    L.innerHTML = this.items.length ? this.items.map(x => `<a class="xrow" href="${esc(x.link)}" target="_blank" rel="noopener"><div class="nmeta"><b>@${esc(x.a)}</b>${x.rt ? '<span class="tag">리포스트</span>' : ''}<span class="dim">${ago(x.t)}</span></div><div class="xtext">${esc(x.text.slice(0, 420))}</div></a>`).join('')
      : `<div class="empty">${this.busy ? LC.skel(7, 'tall') : '글을 못 받았어요. 공개 미러가 잠시 막혔을 수 있어요.'}</div>` }
};

LC.panels.push(IND, ARB, NEWS, XF);
})();

;
/* js/widgets.js */
/* 위젯 메뉴: 하이퍼리퀴드 고래 청산 차트·포지션 맵, 시장 자료 바로가기 */
(() => {
const { esc } = LC;
const toCoin = sym => { const b = sym.replace(/USDT$/, ''); return /^1000/.test(b) ? 'k' + b.slice(4) : b };
const I = p => `<svg viewBox="0 0 24 24">${p}</svg>`;
const ITEMS = [
  ['brief', '아침 브리핑', '밤사이 움직임·급등락·펀딩 쏠림·호가 벽·오늘 경제 일정', I('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4 12H2M22 12h-2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5"/>')],
  ['norm', '평소와 다른 점', '거래량·펀딩·미결제약정·롱숏을 최근 30일과 견줘요', I('<path d="M3 12h18"/><path d="M6 8v8M18 8v8"/><circle cx="14" cy="12" r="2.2"/>')],
  ['sim', '비슷한 상황 찾기', '지금 48시간과 닮은 과거, 그 뒤 1일·3일', I('<path d="M3 15l4-5 3 3 4-6"/><path d="M14 7l3 4 4-3" stroke-dasharray="2 2"/>')],
  ['radar', '레이더', '거래대금 큰 선물 40개 비교 · 이상 징후 · 방향 점수', I('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/><path d="M12 12l6-6"/>')],
  '-',
  ['liq', '청산 차트', '하이퍼리퀴드 고래들의 청산 가격이 어디에 몰려 있는지', I('<path d="M4 20V10M9 20V4M14 20v-8M19 20v-5"/>')],
  ['pos', '포지션 맵', '하이퍼리퀴드 고래들이 어디서 얼마나 크게 들어갔는지', I('<circle cx="7" cy="14" r="3"/><circle cx="15" cy="8" r="4"/><circle cx="17" cy="17" r="2"/>')],
  ['coins', '고래 쏠림', '코인별 고래 롱·숏 금액과 쏠림', I('<path d="M4 7h10M4 12h16M4 17h7"/>')],
  '-',
  ['m:heat', '히트맵', '거래대금 크기로 본 코인별 등락·펀딩', I('<rect x="3" y="3" width="10" height="10"/><rect x="15" y="3" width="6" height="6"/><rect x="15" y="11" width="6" height="10"/><rect x="3" y="15" width="10" height="6"/>')],
  ['m:flow', '펀딩·OI 흐름', '미결제약정 변화와 롱/숏 비율', I('<path d="M3 17l5-5 4 3 8-8"/>')],
  ['m:kimp', '김치 프리미엄', '업비트·빗썸과 바이낸스 가격 차이', I('<path d="M12 3v18M5 8h14M7 16h10"/>')],
  ['m:temp', '시장 온도·공포 탐욕', '지금 BTC가 평소보다 얼마나 뜨거운지', I('<path d="M12 3v11"/><circle cx="12" cy="17" r="3"/>')],
  ['scalp', '스캘핑 현황', '상위 종목 상대 강도 한눈에 (새 페이지)', I('<path d="M3 12h4l3-7 4 14 3-7h4"/>')]
];
const W = LC.widgets = {
  items: ITEMS,
  menu(btn){
    document.querySelectorAll('.ctxm').forEach(m => m.remove());
    const m = document.createElement('div'); m.className = 'ctxm wmenu';
    m.innerHTML = ITEMS.map(it => it === '-' ? '<hr>' : `<button data-w="${it[0]}">${it[3]}<span><b>${esc(it[1])}</b><small>${esc(it[2])}</small></span></button>`).join('');
    document.body.appendChild(m); const r = btn.getBoundingClientRect(), mw = m.offsetWidth, mh = m.offsetHeight;
    m.style.left = Math.max(8, Math.min(r.left, innerWidth - mw - 8)) + 'px'; m.style.top = Math.max(8, Math.min(r.bottom + 4, innerHeight - mh - 8)) + 'px';
    const off = e => { if(!m.contains(e.target) && e.target !== btn){ m.remove(); document.removeEventListener('mousedown', off, true) } };
    setTimeout(() => document.addEventListener('mousedown', off, true));
    m.onclick = e => { const b = e.target.closest('[data-w]'); if(!b) return; m.remove(); document.removeEventListener('mousedown', off, true); this.open(b.dataset.w) };
  },
  open(w){
    if(w === 'brief') return LC.brief.open();
    if(w === 'norm') return LC.norm.open(); if(w === 'sim') return LC.similar.open(); if(w === 'radar') return LC.radar.open();
    if(w.startsWith('m:')) return LC.market.open(w.slice(2));
    if(w === 'scalp') return location.href = 'scalp.html';
    LC.hl.start();
    const name = ITEMS.find(x => x[0] === w)[1];
    LC.modal(name + ' · 하이퍼리퀴드 고래', `<div class="wg-top"><span class="dim wg-st"></span><span style="flex:1"></span>${w === 'coins' ? '' : '<input class="inp sm wg-coin" style="width:110px" placeholder="코인 (예: ETH)">'}</div>
      <div class="wg-box"><canvas></canvas><div class="tip" hidden></div></div><div class="wg-foot"></div>`, (mb) => {
      const cv = mb.querySelector('canvas'), inp = mb.querySelector('.wg-coin'); let coin = toCoin(LC.app.v ? LC.app.v.sym : 'BTCUSDT');
      if(inp){ inp.value = coin; inp.onchange = () => { coin = inp.value.trim().toUpperCase() || 'BTC'; draw() } }
      const draw = () => { if(!document.body.contains(cv)) return clearInterval(t);
        const st = mb.querySelector('.wg-st'); st.textContent = LC.hl.ready ? `계좌 상위 ${LC.hl.whales.length}명 · ${Math.round((Date.now() - LC.hl.lastPoll)/1000)}초 전 갱신 · 45초마다 새로` : '고래 포지션을 모으는 중이에요 (처음엔 1분쯤)';
        try{ this[w](cv, coin, mb) }catch(e){ console.error(e) } };
      const t = setInterval(draw, 3000); setTimeout(draw, 50);
      LC.bus.on('hl', () => draw());
    }, true);
  },
  ctx(cv){ const r = cv.parentElement.getBoundingClientRect(), dpr = devicePixelRatio || 1; cv.width = r.width*dpr; cv.height = r.height*dpr; cv.style.width = r.width + 'px'; cv.style.height = r.height + 'px';
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, r.width, r.height); return [c, r.width, r.height] },
  css(k){ return getComputedStyle(document.documentElement).getPropertyValue(k).trim() },
  empty(c, W, H, t){ c.fillStyle = this.css('--dim'); c.font = '13px ' + LC.FONT; c.textAlign = 'center'; c.fillText(t, W/2, H/2); c.textAlign = 'left' },
  /* 청산 차트: 가격대별 고래 청산 금액 (롱은 아래, 숏은 위) + 누적선 */
  liq(cv, coin, mb){
    const [c, W, H] = this.ctx(cv), mark = LC.hl.marks[coin], L = LC.hl.positions(coin).filter(p => p.liq && p.liq > 0);
    if(!LC.hl.ready) return this.empty(c, W, H, '고래 포지션을 모으는 중이에요…');
    if(!L.length || !mark) return this.empty(c, W, H, `${coin}에 청산가가 있는 고래 포지션이 없어요`);
    const S = LC.chartStyle.get(), upC = S.borderUp, dnC = S.borderDown, dim = this.css('--dim'), line = this.css('--line'), ink = this.css('--ink');
    const near = L.filter(p => Math.abs(p.liq/mark - 1) < 0.35), lo = mark*0.7, hi = mark*1.3, bins = 70, step = (hi - lo)/bins, B = Array.from({length:bins}, () => ({l:0, s:0}));
    near.forEach(p => { const i = Math.floor((p.liq - lo)/step); if(i >= 0 && i < bins) B[i][p.szi > 0 ? 'l' : 's'] += p.val });
    const pad = {l:60, r:20, t:20, b:34}, X = v => pad.l + (v - lo)/(hi - lo)*(W - pad.l - pad.r), max = Math.max(...B.map(b => b.l + b.s), 1);
    let cumL = 0, cumS = 0; const cl = [], cs = []; for(let i = bins-1; i >= 0; i--){ cumL += B[i].l; cl[i] = cumL } for(let i = 0; i < bins; i++){ cumS += B[i].s; cs[i] = cumS }
    const cmax = Math.max(cumL, cumS, 1), Y = v => H - pad.b - v/max*(H - pad.t - pad.b)*0.92, YC = v => H - pad.b - v/cmax*(H - pad.t - pad.b)*0.92;
    c.font = '10px ' + LC.FONT; c.strokeStyle = line; c.fillStyle = dim;
    for(let k = 0; k <= 4; k++){ const y = H - pad.b - k/4*(H - pad.t - pad.b)*0.92; c.globalAlpha = .5; c.beginPath(); c.moveTo(pad.l, y); c.lineTo(W - pad.r, y); c.stroke(); c.globalAlpha = 1; c.fillText('$' + LC.fmtBig(max*k/4), 4, y + 3) }
    const bw = (W - pad.l - pad.r)/bins;
    B.forEach((b, i) => { const x = pad.l + i*bw; if(b.l){ c.fillStyle = LC.color.mkColor(LC.color.parseColor(dnC).hex, .75); c.fillRect(x + 1, Y(b.l), bw - 2, H - pad.b - Y(b.l)) }
      if(b.s){ c.fillStyle = LC.color.mkColor(LC.color.parseColor(upC).hex, .75); c.fillRect(x + 1, Y(b.l + b.s), bw - 2, Y(b.l) - Y(b.l + b.s)) } });
    c.lineWidth = 1.6; c.strokeStyle = dnC; c.beginPath(); cl.forEach((v, i) => { const x = pad.l + (i+.5)*bw; i ? c.lineTo(x, YC(v)) : c.moveTo(x, YC(v)) }); c.stroke();
    c.strokeStyle = upC; c.beginPath(); cs.forEach((v, i) => { const x = pad.l + (i+.5)*bw; i ? c.lineTo(x, YC(v)) : c.moveTo(x, YC(v)) }); c.stroke(); c.lineWidth = 1;
    const mx = X(mark); c.strokeStyle = '#f0b90b'; c.setLineDash([4,3]); c.beginPath(); c.moveTo(mx, pad.t); c.lineTo(mx, H - pad.b); c.stroke(); c.setLineDash([]);
    c.fillStyle = '#f0b90b'; c.textAlign = 'center'; c.fillText('지금 ' + LC.fmtPx(mark), mx, pad.t - 6);
    c.fillStyle = dim; [-30,-20,-10,0,10,20,30].forEach(d => c.fillText((d > 0 ? '+' : '') + d + '%', X(mark*(1 + d/100)), H - 18)); c.textAlign = 'left';
    const totL = near.filter(p => p.szi > 0).reduce((s, p) => s + p.val, 0), totS = near.filter(p => p.szi < 0).reduce((s, p) => s + p.val, 0);
    const big = B.map((b, i) => ({ px: lo + (i+.5)*step, v:b.l + b.s, l:b.l, s:b.s })).sort((a, b) => b.v - a.v).slice(0, 5);
    mb.querySelector('.wg-foot').innerHTML = `<div class="wg-legend"><span><i style="background:${dnC}"></i>롱 청산 (가격이 내려가면) $${LC.fmtBig(totL)}</span><span><i style="background:${upC}"></i>숏 청산 (가격이 올라가면) $${LC.fmtBig(totS)}</span><span class="dim">선은 지금 가격에서 그 가격까지 가면 쌓이는 누적 청산 금액</span></div>
      <div class="wg-tbl">${big.map(b => `<div><span class="num">${LC.fmtPx(b.px)}</span><span class="num dim">${LC.fmtPct((b.px/mark - 1)*100)}</span><b class="num">$${LC.fmtBig(b.v)}</b><span class="dim">${b.l > b.s ? '롱 청산 몰림' : '숏 청산 몰림'}</span></div>`).join('')}</div>`;
  },
  /* 포지션 맵: 가로 = 진입가, 세로 = 포지션 크기, 원 크기 = 레버리지 */
  pos(cv, coin, mb){
    const [c, W, H] = this.ctx(cv), mark = LC.hl.marks[coin], L = LC.hl.positions(coin);
    if(!LC.hl.ready) return this.empty(c, W, H, '고래 포지션을 모으는 중이에요…'); if(!L.length || !mark) return this.empty(c, W, H, `${coin}에 고래 포지션이 없어요`);
    const S = LC.chartStyle.get(), dim = this.css('--dim'), line = this.css('--line');
    const ent = L.map(p => p.entry).concat(mark), lo = Math.min(...ent)*0.98, hi = Math.max(...ent)*1.02, vmax = Math.max(...L.map(p => p.val));
    const pad = {l:60, r:24, t:20, b:34}, X = v => pad.l + (v - lo)/(hi - lo)*(W - pad.l - pad.r), Y = v => H - pad.b - Math.sqrt(v/vmax)*(H - pad.t - pad.b);
    c.font = '10px ' + LC.FONT; c.fillStyle = dim; c.strokeStyle = line;
    [0.05,0.25,0.5,1].forEach(k => { const y = Y(vmax*k); c.globalAlpha = .5; c.beginPath(); c.moveTo(pad.l, y); c.lineTo(W - pad.r, y); c.stroke(); c.globalAlpha = 1; c.fillText('$' + LC.fmtBig(vmax*k), 4, y + 3) });
    c.textAlign = 'center'; for(let k = 0; k <= 5; k++){ const v = lo + (hi - lo)*k/5; c.fillText(LC.fmtPx(v), X(v), H - 14) } c.textAlign = 'left';
    const pts = L.map(p => ({ p, x:X(p.entry), y:Y(p.val), r: 3 + Math.min(14, (p.lev || 5)/3) }));
    pts.forEach(q => { const col = LC.color.parseColor(q.p.szi > 0 ? S.borderUp : S.borderDown).hex; c.fillStyle = LC.color.mkColor(col, q.p.upnl >= 0 ? .55 : .3); c.strokeStyle = col;
      c.beginPath(); c.arc(q.x, q.y, q.r, 0, 7); c.fill(); c.stroke() });
    const mx = X(mark); c.strokeStyle = '#f0b90b'; c.setLineDash([4,3]); c.beginPath(); c.moveTo(mx, pad.t); c.lineTo(mx, H - pad.b); c.stroke(); c.setLineDash([]); c.fillStyle = '#f0b90b'; c.textAlign = 'center'; c.fillText('지금 ' + LC.fmtPx(mark), mx, pad.t - 6); c.textAlign = 'left';
    const tip = mb.querySelector('.tip'); cv.onmousemove = e => { const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; const q = pts.find(q => Math.hypot(q.x - x, q.y - y) <= q.r + 2);
      if(!q){ tip.hidden = true; return } const p = q.p; tip.hidden = false; tip.style.left = Math.min(x + 12, W - 220) + 'px'; tip.style.top = Math.max(0, y - 60) + 'px';
      tip.innerHTML = `<b class="${p.szi > 0 ? 'up' : 'down'}">${p.szi > 0 ? '롱' : '숏'}</b> $${LC.fmtBig(p.val)} · ${p.lev || '-'}x<br>진입 ${LC.fmtPx(p.entry)} · 청산 ${p.liq ? LC.fmtPx(p.liq) : '없음'}<br>손익 <span class="${p.upnl >= 0 ? 'up' : 'down'}">${p.upnl >= 0 ? '+' : ''}${LC.fmtBig(p.upnl)}</span> · ${esc(p.a.slice(0,6))}…${esc(p.a.slice(-4))}` };
    cv.onclick = e => { const r = cv.getBoundingClientRect(), q = pts.find(q => Math.hypot(q.x - (e.clientX - r.left), q.y - (e.clientY - r.top)) <= q.r + 2); if(q) window.open(`https://hypurrscan.io/address/${q.p.a}`, '_blank', 'noopener') };
    const inP = L.filter(p => p.upnl >= 0).length;
    mb.querySelector('.wg-foot').innerHTML = `<div class="wg-legend"><span><i style="background:${S.borderUp}"></i>롱</span><span><i style="background:${S.borderDown}"></i>숏</span><span class="dim">원이 클수록 레버리지가 높고, 진하면 수익 중이에요 · 고래 ${L.length}명 중 ${inP}명 수익 중 · 원을 누르면 지갑이 열려요</span></div>`;
  },
  /* 고래 쏠림: 코인별 롱·숏 금액 막대 */
  coins(cv, coin, mb){
    const [c, W, H] = this.ctx(cv); if(!LC.hl.ready) return this.empty(c, W, H, '고래 포지션을 모으는 중이에요…');
    const S = LC.chartStyle.get(), dim = this.css('--dim'), ink = this.css('--ink'), agg = {};
    LC.hl.positions(null).forEach(p => { const a = agg[p.coin] || (agg[p.coin] = {l:0, s:0, n:0}); a[p.szi > 0 ? 'l' : 's'] += p.val; a.n++ });
    const rows = Object.entries(agg).sort((a, b) => (b[1].l + b[1].s) - (a[1].l + a[1].s)).slice(0, Math.floor((H - 20)/22));
    const max = Math.max(...rows.map(r => Math.max(r[1].l, r[1].s)), 1), mid = W/2 + 30, half = W/2 - 110;
    c.font = '11px ' + LC.FONT; this.rows = rows;
    rows.forEach(([k, a], i) => { const y = 14 + i*22; c.fillStyle = ink; c.textAlign = 'right'; c.fillText(k, mid - half - 8, y + 10); c.textAlign = 'left';
      const wl = a.l/max*half, ws = a.s/max*half; c.fillStyle = LC.color.mkColor(LC.color.parseColor(S.borderUp).hex, .7); c.fillRect(mid - wl, y, wl, 14); c.fillStyle = LC.color.mkColor(LC.color.parseColor(S.borderDown).hex, .7); c.fillRect(mid + 2, y, ws, 14);
      c.fillStyle = dim; c.textAlign = 'right'; c.fillText('$' + LC.fmtBig(a.l), mid - wl - 4, y + 11); c.textAlign = 'left'; c.fillText('$' + LC.fmtBig(a.s) + `  · ${a.n}명 · 롱 ${(a.l/(a.l + a.s)*100).toFixed(0)}%`, mid + ws + 6, y + 11) });
    cv.onclick = e => { const r = cv.getBoundingClientRect(), i = Math.floor((e.clientY - r.top - 14)/22); const row = rows[i]; if(row){ LC.app.openSymbol((/^k[A-Z]/.test(row[0]) ? '1000' + row[0].slice(1) : row[0]) + 'USDT', 'futures'); document.querySelector('.modal-bg .x').click() } };
    mb.querySelector('.wg-foot').innerHTML = `<div class="wg-legend"><span><i style="background:${S.borderUp}"></i>롱 금액 (왼쪽)</span><span><i style="background:${S.borderDown}"></i>숏 금액 (오른쪽)</span><span class="dim">줄을 누르면 그 코인 차트로 가요</span></div>`;
  }
};
})();

;
/* js/indpick.js */
/* 지표 고르기 창: 왼쪽은 목록(전체·켠 것·★·묶음), 오른쪽은 고른 지표나 묶음의 미리보기·설명·버튼.
   검색은 이름뿐 아니라 뜻으로도 찾아요 (예: 청산, 고래, 과매수) */
(() => {
const { esc, store } = LC;
const ORDER = ['추세','모멘텀','변동성','거래량','선물 데이터','우호 전용'];
/* 뜻으로 찾기: 낱말 → 지표 */
const TAGS = {
  청산:['OI','LSR','TOPLSR','FUND','TAKER'], 고래:['TOPLSR','CVD','DELTA','VP','OI'], 세력:['TOPLSR','CVD','OBV','CMF','VP'],
  과매수:['RSI','STOCH','STOCHRSI','CCI','WR','MFI','BBP'], 과매도:['RSI','STOCH','STOCHRSI','CCI','WR','MFI','BBP'],
  횡보:['CHOP','ADX','BBW','DC'], 박스:['DC','CHOP','VP','BBW'], 지지:['PIVOT','VP','VWAP','DC','ICHI'], 저항:['PIVOT','VP','VWAP','DC','ICHI'],
  매물:['VP'], 돌파:['DC','BB','KC','ST','BBW'], 스퀴즈:['BBW','BB','KC'], 다이버전스:['RSI','MACD','OBV','CVD','MFI'],
  체결:['CVD','DELTA','TAKER'], 매수세:['CVD','DELTA','TAKER','OBV','CMF','MFI'], 매도세:['CVD','DELTA','TAKER','OBV','CMF','MFI'],
  펀딩:['FUND'], 미결제:['OI'], 롱숏:['LSR','TOPLSR'], 구름:['ICHI'], 파동:['EW'], 엘리어트:['EW'], 손절:['ATR','ST','PSAR','KC'],
  단타:['VWAP','MAS','RSI','DELTA','CVD'], 스윙:['ICHI','VWT','MACD','RIBBON'], 추세:['VWT','ST','ADX','RIBBON','MA','ICHI','PSAR'],
  반전:['PSAR','ST','RSI','STOCHRSI','EW'], 평균:['MA','MAS','RIBBON','VWAP'], 이평:['MA','MAS','RIBBON'], 거래량:['VOL','VOLMA','VP','OBV','CVD']
};
/* 보는 법 (오른쪽 설명 아래 한두 줄) */
const HELP = {
  VWT:'선 색이 초록이면 상승 추세, 빨강이면 하락 추세예요. 띠 밖으로 크게 벗어나면 과열, 색이 바뀌는 봉이 전환 신호예요.',
  ST:'선이 캔들 아래면 상승, 위면 하락이에요. 선을 종가로 뚫으면 방향이 바뀌고, 그 선을 손절 기준으로 많이 써요.',
  RSI:'70 위는 과매수, 30 아래는 과매도예요. 가격은 신고점인데 RSI는 낮아지면 힘이 빠지는 신호(다이버전스)예요.',
  MACD:'MACD선이 시그널선을 위로 뚫으면 상승, 아래로 뚫으면 하락 신호예요. 0선 위아래로 큰 추세를 봐요.',
  BB:'띠가 좁아지면 곧 크게 움직일 수 있어요. 띠 바깥 마감은 강한 움직임, 가운데선은 되돌림 목표로 써요.',
  ICHI:'가격이 구름 위면 상승, 아래면 하락 우위예요. 전환선이 기준선을 뚫는 지점과 구름 두께(지지 세기)를 봐요.',
  VWAP:'하루 평균 매수 단가예요. 가격이 위에 있으면 매수 쪽이 유리하고, 단타에서 지지·저항으로 자주 써요.',
  VP:'가로 막대가 긴 가격대는 거래가 많이 된 자리라 지지·저항이 되기 쉬워요. 노란 줄(POC)이 가장 많이 거래된 가격이에요.',
  EW:'고점·저점을 이어 1~5파와 a·b·c 조정파를 자동으로 붙여요. 3파는 보통 가장 길고, 4파는 1파 고점 아래로 잘 안 내려와요.',
  OI:'가격과 같이 오르면 새 돈이 들어오는 추세, 가격은 오르는데 줄면 숏 청산(숏 스퀴즈)일 때가 많아요.',
  FUND:'양수가 크면 롱이 몰린 상태라 롱 청산이 나오기 쉬워요. 음수가 크면 반대로 숏이 몰린 상태예요.',
  LSR:'1보다 크면 롱 계정이 더 많아요. 개미 쏠림을 보는 지표라 극단값에서는 반대로 움직이는 경우가 많아요.',
  TOPLSR:'큰손(상위 트레이더)의 롱/숏 비율이에요. 전체 롱숏과 방향이 다르면 큰손 쪽을 더 무게 있게 봐요.',
  TAKER:'1보다 크면 시장가 매수가 더 많아요. 급등·급락 직전 쏠림을 잡을 때 써요.',
  CVD:'체결된 매수에서 매도를 뺀 누적값이에요. 가격은 그대로인데 CVD만 오르면 누가 받아 모으는 중일 수 있어요.',
  DELTA:'봉마다 시장가 매수−매도예요. 큰 막대가 나오는데 가격이 안 움직이면 반대편 벽(흡수)이 있는 거예요.',
  ADX:'25 이상이면 추세장, 20 아래면 횡보장이에요. +DI가 -DI보다 위면 상승 쪽이 세요.',
  ATR:'봉 하나가 평균 얼마나 움직이는지예요. 손절폭을 ATR 1.5~2배로 잡으면 잔흔들림에 덜 털려요.',
  STOCHRSI:'RSI를 한 번 더 0~100으로 편 거라 빠르게 반응해요. 80 위·20 아래에서 %K가 %D를 뚫는 지점을 봐요.',
  PSAR:'점이 캔들 아래면 상승, 위면 하락이에요. 점이 반대편으로 넘어가면 추세 전환이에요.',
  MAS:'이동평균선을 최대 8개까지 한 번에 넣어요. 짧은 선이 긴 선 위로 정배열이면 상승 추세예요.',
  VOL:'거래량이 평소보다 크게 터진 봉은 그 자리가 중요한 가격대가 되기 쉬워요.',
  CHOP:'61.8 위면 횡보, 38.2 아래면 추세장이에요. 추세 매매를 쉴지 판단할 때 써요.',
  PIVOT:'전날 고·저·종으로 만든 오늘의 지지·저항이에요. P 위면 상승 우위, R1·S1이 1차 목표예요.'
};
/* 기본 묶음: 처음부터 들어 있는 묶음 (지우거나 덮어쓸 수 없어요) */
const PRESETS = [
  { name:'기본 단타', desc:'단타에서 가장 많이 보는 조합이에요. 거래량, 하루 평균가, 이동평균, RSI.', inds:['VOL','VWAP','MAS','RSI'] },
  { name:'추세 따라가기', desc:'추세 방향과 세기를 같이 봐요. 방향은 VWT·슈퍼트렌드, 세기는 ADX, 타이밍은 MACD.', inds:['VWT','ST','ADX','MACD'] },
  { name:'선물 흐름', desc:'돈이 어디로 쏠리는지 봐요. 미결제약정, 펀딩, 롱숏, 시장가 쏠림, 체결 누적. 선물 차트에서 써요.', inds:['VOL','OI','FUND','LSR','TAKER'] },
  { name:'지지·저항', desc:'가격이 멈출 만한 자리를 한눈에 봐요. 매물대, 피벗, 하루 평균가, 돈치안 채널.', inds:['VP','PIVOT','VWAP','DC'] },
  { name:'변동성·돌파', desc:'조용하다가 터지는 순간을 잡아요. 볼린저·켈트너 띠와 밴드 폭, ATR.', inds:['BB','KC','BBW','ATR'] },
  { name:'체결 흐름', desc:'실제로 누가 사고파는지 봐요. 봉별 델타와 누적 CVD, 거래량.', inds:['VOL','DELTA','CVD'] }
].map(p => ({ ...p, builtin:true, inds:p.inds.map(key => ({ key })) }));
const ICON = { over:'<svg viewBox="0 0 16 16"><path d="M1.5 12l4-5 3 3 6-7"/></svg>', pane:'<svg viewBox="0 0 16 16"><rect x="1.5" y="2.5" width="13" height="11" rx="1.5"/><path d="M1.5 9.5h13"/></svg>', set:'<svg viewBox="0 0 16 16"><rect x="1.5" y="2.5" width="13" height="4" rx="1"/><rect x="1.5" y="9.5" width="13" height="4" rx="1"/></svg>' };

/* 미리보기: 지금 차트 봉 120개에 지표를 그려요 (선·막대만) */
function preview(cv, v, keys){
  const D = LC.IND.DEFS, dpr = window.devicePixelRatio || 1, W = cv.clientWidth || 400, H = cv.clientHeight || 150;
  cv.width = W * dpr; cv.height = H * dpr; const g = cv.getContext('2d'); g.scale(dpr, dpr); g.clearRect(0, 0, W, H);
  const all = v.shown || [], c = all.slice(-120); if(c.length < 20){ g.fillStyle = '#888'; g.font = '12px sans-serif'; g.fillText('차트를 불러오면 미리보기가 보여요', 12, H/2); return }
  const t0 = c[0].time, n = c.length, bw = W / n, xi = i => i * bw + bw/2;
  const res = keys.map(k => { const d = D[k]; if(!d || d.async) return null; try{ return { d, r: d.calc(all, { ...d.params }, { opts:{} }) } }catch(e){ return null } }).filter(Boolean);
  const pane = res.find(x => !x.d.overlay), top = pane ? H * .64 : H, cs = getComputedStyle(document.documentElement);
  const upC = (cs.getPropertyValue('--up') || '#2ebd85').trim(), dnC = (cs.getPropertyValue('--down') || '#f0616d').trim();
  /* 가격 범위: 봉 + 차트 위 지표 선 */
  let lo = Infinity, hi = -Infinity; c.forEach(b => { lo = Math.min(lo, b.low); hi = Math.max(hi, b.high) });
  const inWin = arr => (arr || []).filter(p => p.time >= t0 && p.value != null && isFinite(p.value));
  res.filter(x => x.d.overlay).forEach(x => x.d.series.forEach(s => { if(s.type !== 'line') return; inWin(x.r[s.key]).forEach(p => { if(p.value > lo - (hi-lo) && p.value < hi + (hi-lo)){ lo = Math.min(lo, p.value); hi = Math.max(hi, p.value) } }) }));
  const pad = (hi - lo) * .06 || 1, y = p => 6 + (top - 12) * (1 - (p - lo + pad) / (hi - lo + 2*pad));
  const idx = new Map(c.map((b, i) => [b.time, i]));
  /* 봉 */
  c.forEach((b, i) => { const up = b.close >= b.open; g.strokeStyle = g.fillStyle = up ? upC : dnC; g.globalAlpha = .55;
    g.beginPath(); g.moveTo(xi(i), y(b.high)); g.lineTo(xi(i), y(b.low)); g.lineWidth = 1; g.stroke();
    const a = y(Math.max(b.open, b.close)), z = y(Math.min(b.open, b.close)); g.fillRect(xi(i) - bw*.32, a, Math.max(1, bw*.64), Math.max(1, z - a)) });
  g.globalAlpha = 1;
  const line = (arr, col, yf, w) => { g.lineWidth = w || 1.6; let prev = null;
    arr.forEach(p => { const i = idx.get(p.time); if(i == null) { prev = null; return } const X = xi(i), Y = yf(p.value);
      if(prev){ g.strokeStyle = p.color || col; g.beginPath(); g.moveTo(prev[0], prev[1]); g.lineTo(X, Y); g.stroke() } prev = [X, Y] }) };
  /* 상자·선·화살표로 그리는 지표 (ICT, 신호 지표) */
  res.filter(x => x.d.overlay && x.r._sh).forEach(x => { const S = x.r._sh, col = k => k === 'u' ? upC : k === 'd' ? dnC : k === 'n' ? '#8d95a5' : k, X = t => t == null ? W : idx.has(t) ? xi(idx.get(t)) : t < t0 ? 0 : null;
    (S.boxes || []).forEach(b => { const x1 = X(b.t1), x2 = X(b.t2); if(x1 == null || x2 == null || x2 <= 0) return; g.globalAlpha = Math.min(.3, (b.a ?? .14) * 1.4); g.fillStyle = col(b.col); g.fillRect(x1, y(b.hi), Math.max(2, x2 - x1), y(b.lo) - y(b.hi)) });
    g.globalAlpha = .85; g.lineWidth = 1; (S.lines || []).forEach(l => { const x1 = X(l.t1), x2 = X(l.t2); if(x1 == null || x2 == null || x2 <= 0) return; g.strokeStyle = col(l.col); g.setLineDash(l.dash ? [3, 3] : []); g.beginPath(); g.moveTo(x1, y(l.p)); g.lineTo(x2, y(l.p)); g.stroke() }); g.setLineDash([]);
    g.globalAlpha = 1; (S.marks || []).forEach(m => { if(!idx.has(m.time)) return; const x = xi(idx.get(m.time)), up = m.d > 0, yy = y(m.price) + (up ? 5 : -5); g.fillStyle = up ? upC : dnC; g.beginPath(); g.moveTo(x, yy); g.lineTo(x - 4, yy + (up ? 6 : -6)); g.lineTo(x + 4, yy + (up ? 6 : -6)); g.closePath(); g.fill() }) });
  g.globalAlpha = 1;
  res.forEach(x => { const { d, r } = x; const cols = d.colors || [];
    d.series.forEach((s, k) => { if(s.hide) return; const arr = inWin(r[s.key]); if(!arr.length) return; const col = cols[k] || cols[0] || '#f0b90b';
      if(d.overlay){
        if(s.type === 'line' || s.type === 'area') line(arr, col, y, s.w || 1.6);
        else if(s.type === 'hist'){ const m = Math.max(...arr.map(p => Math.abs(p.value))) || 1; arr.forEach(p => { const i = idx.get(p.time); if(i == null) return; const h = Math.abs(p.value) / m * top * .2; g.fillStyle = p.color || col; g.fillRect(xi(i) - bw*.35, top - h, Math.max(1, bw*.7), h) }) }
      } else if(x === pane){
        const vals = res.length && arr.map(p => p.value), mn = Math.min(...vals, ...(d.levels || [])), mx = Math.max(...vals, ...(d.levels || [])), py = val => top + 6 + (H - top - 10) * (1 - (val - mn) / ((mx - mn) || 1));
        if(k === 0){ g.strokeStyle = 'rgba(127,127,127,.25)'; g.beginPath(); g.moveTo(0, top + 1); g.lineTo(W, top + 1); g.stroke();
          (d.levels || []).forEach(L => { g.setLineDash([3, 3]); g.strokeStyle = 'rgba(127,127,127,.35)'; g.beginPath(); g.moveTo(0, py(L)); g.lineTo(W, py(L)); g.stroke(); g.setLineDash([]) }) }
        if(s.type === 'hist'){ const z = py(Math.max(mn, Math.min(mx, 0))); arr.forEach(p => { const i = idx.get(p.time); if(i == null) return; g.fillStyle = p.color || col; const Y = py(p.value); g.fillRect(xi(i) - bw*.35, Math.min(Y, z), Math.max(1, bw*.7), Math.max(1, Math.abs(z - Y))) }) }
        else line(arr, col, py, 1.4);
      } }) });
}

function open(app){
  const v = app.v; if(!v) return;
  const D = LC.IND.DEFS;
  let tab = store.get('indTab', '전체'); if(!['전체','켠 것','★','묶음'].includes(tab)) tab = '전체';
  let favs = store.get('indFav', []), selKey = store.get('indSel', 'RSI'), selSet = null, sel = 0, rows = [], showAllSets = false;
  const sets = () => [...PRESETS, ...store.get('indSets', []).map((s, i) => ({ ...s, ui:i }))];
  const count = k => v.inds.filter(i => i.key === k).length;
  const html = `<div class="ixn"><div class="ixn-l">
      <div class="ixn-q"><svg viewBox="0 0 16 16"><circle cx="7" cy="7" r="4.8"/><path d="M10.6 10.6L14 14"/></svg><input id="ixQ" placeholder="이름이나 뜻으로 찾기 · 예: 청산, 고래, 과매수" autocomplete="off"></div>
      <div class="ixn-tabs" id="ixT"></div><div class="ixn-list" id="ixL"></div></div>
    <div class="ixn-r" id="ixR"></div></div>
    <div class="ixn-foot"><span class="dim">↑↓로 고르고 Enter로 넣어요 · 범례에서 이름을 두 번 누르면 설정</span><span id="ixU"></span></div>`;
  LC.modal('지표', html, (mb) => {
    const q = mb.querySelector('#ixQ'), L = mb.querySelector('#ixL'), R = mb.querySelector('#ixR'), T = mb.querySelector('#ixT'), U = mb.querySelector('#ixU');
    const snap = () => v.inds.map(i => ({ key:i.key, params:{...i.params}, color:i.color, hidden:!!i.hidden, style:JSON.parse(JSON.stringify(i.style)) }));
    const apply = (s, replace) => { if(replace){ [...v.inds].forEach(i => i.series.forEach(se => v.chart.removeSeries(se))); v.inds = [] }
      s.inds.forEach(x => { const d = D[x.key]; if(!d) return; if(d.futuresOnly && v.market !== 'futures') return; v.addInd(x.key, x.params, x.color, x.hidden, true, x.style) });
      v.layoutPanes(); v.inds.forEach(i => { v.computeInd(i, true); if(i.def.async) v.fetchAsync(i) }); v.renderLegendInds(); app.save() };
    const remember = () => { app._indUndo = { inds:snap(), t:Date.now(), v } };
    app.indUndo = () => { const u = app._indUndo; if(!u || u.v !== v) return false; app._indUndo = null; apply(u, true); LC.toast('지표를 되돌렸어요', 'ok'); if(mb.isConnected) draw(); return true };
    const toggleKey = k => { const d = D[k]; remember();
      if(count(k)){ v.inds.filter(i => i.key === k).forEach(i => v.removeInd(i)); LC.toast(`${d.label} 껐어요`) }
      else { if(d.futuresOnly && v.market !== 'futures') return LC.toast('선물 차트에서만 쓸 수 있는 지표예요'); v.addInd(k); LC.toast(`${d.label} 넣었어요`) } draw() };
    const addKey = k => { const d = D[k]; if(d.futuresOnly && v.market !== 'futures') return LC.toast('선물 차트에서만 쓸 수 있는 지표예요'); remember(); v.addInd(k); LC.toast(`${d.label} 넣었어요`); draw() };
    const match = (k, words) => { const d = D[k], hay = (d.label + ' ' + k + ' ' + (d.desc || '') + ' ' + (d.cat || '')).toLowerCase();
      return words.every(w => hay.includes(w) || Object.keys(TAGS).some(t => (t.includes(w) || w.includes(t)) && TAGS[t].includes(k))) };
    const row = (k, i) => { const d = D[k], n = count(k);
      return `<div class="ixn-row ${i === sel ? 'on' : ''}" data-i="${i}" data-k="${k}"><i class="ixn-ic">${d.overlay ? ICON.over : ICON.pane}</i><b>${esc(d.label)}</b>
        ${d.futuresOnly ? '<span class="ixn-b">선물</span>' : ''}${d.cat === '우호 전용' ? '<span class="ixn-b acc">우호</span>' : ''}${n > 1 ? `<span class="ixn-b acc">${n}개</span>` : ''}
        <span class="sp"></span><button class="ixn-fav ${favs.includes(k) ? 'on' : ''}" data-fav="${k}" title="즐겨찾기">★</button><button class="ixn-sw ${n ? 'on' : ''}" data-sw="${k}" title="${n ? '끄기' : '켜기'}"><i></i></button></div>` };
    const setRow = (s, i) => { const on = s.inds.length && s.inds.every(x => count(x.key));
      return `<div class="ixn-row set ${i === sel ? 'on' : ''}" data-i="${i}" data-set="${esc(s.name)}"><i class="ixn-ic">${ICON.set}</i><b>${esc(s.name)}</b>${s.builtin ? '' : '<span class="ixn-b">내 묶음</span>'}${on ? '<span class="ixn-b acc">켜짐</span>' : ''}<span class="sp"></span><span class="dim">지표 ${s.inds.length}개</span></div>` };
    const draw = () => {
      favs = store.get('indFav', []);
      const S = sets();
      T.innerHTML = [['전체', ''], ['켠 것', v.inds.length], ['★', favs.length], ['묶음', S.length]].map(([t, n]) => `<button data-t="${t}" class="${t === tab ? 'on' : ''}">${t}${n !== '' ? ` <small>${n}</small>` : ''}</button>`).join('');
      const words = q.value.trim().toLowerCase().split(/\s+/).filter(Boolean); rows = []; let h = '';
      const sec = (title, right) => `<div class="ixn-sec"><span>${title}</span>${right ? `<span>${right}</span>` : ''}</div>`;
      if(words.length){
        const ks = Object.keys(D).filter(k => match(k, words)), ss = S.filter(s => words.every(w => (s.name + ' ' + (s.desc || '')).toLowerCase().includes(w)));
        if(ss.length){ h += sec('묶음'); ss.forEach(s => { h += setRow(s, rows.length); rows.push({ set:s }) }) }
        if(ks.length){ h += sec('지표', ks.length + '개'); ks.forEach(k => { h += row(k, rows.length); rows.push({ k }) }) }
        if(!rows.length) h = `<div class="empty">"${esc(q.value)}"에 맞는 지표가 없어요</div>`;
      } else if(tab === '켠 것'){
        h = v.inds.length ? sec('지금 차트', `${v.inds.length}개`) + v.inds.map((ind, i) => { rows.push({ k:ind.key, ind });
          return `<div class="ixn-row cur ${i === sel ? 'on' : ''}" data-i="${i}" data-id="${ind.id}"><span class="dotc" style="background:${LC.color.parseColor(ind.color || '#888888').hex}"></span><b>${esc(ind.def.title ? ind.def.title(ind.params) : ind.def.label)}</b><span class="dim">${esc(ind.def.cat || '')}</span><span class="sp"></span>
            <span class="ix-act"><button data-a="eye" title="보이기/숨기기">${ind.hidden ? '◌' : '◉'}</button><button data-a="set" title="설정">⚙</button><button data-a="del" title="지우기">✕</button></span></div>` }).join('')
          + `<button class="ixn-more" data-x="clear">지표 모두 끄기</button>` : '<div class="empty">아직 켠 지표가 없어요. 전체나 묶음에서 골라 보세요</div>';
      } else if(tab === '★'){
        h = favs.length ? sec('즐겨찾기', `${favs.length}개`) + favs.filter(k => D[k]).map(k => { const s = row(k, rows.length); rows.push({ k }); return s }).join('') : '<div class="empty">지표 옆 ★를 누르면 여기 모여요</div>';
      } else if(tab === '묶음'){
        h = `<div class="ixs-new"><input class="inp" id="ixsName" placeholder="지금 지표를 묶음으로 저장 · 이름" maxlength="30"><button class="btn pri sm" id="ixsSave" ${v.inds.length ? '' : 'disabled'}>저장</button></div>`;
        h += sec('기본 묶음', '한 번에 켜기'); S.filter(s => s.builtin).forEach(s => { h += setRow(s, rows.length); rows.push({ set:s }) });
        const mine = S.filter(s => !s.builtin); h += sec('내 묶음', mine.length + '개');
        h += mine.length ? mine.map(s => { const r = setRow(s, rows.length); rows.push({ set:s }); return r }).join('') : '<div class="empty sm">지표를 켠 뒤 위에서 이름을 붙여 저장하세요</div>';
      } else {
        const show = showAllSets ? S : S.slice(0, 4);
        h += sec('묶음', '한 번에 켜기'); show.forEach(s => { h += setRow(s, rows.length); rows.push({ set:s }) });
        if(S.length > 4 && !showAllSets) h += `<button class="ixn-more" data-x="sets">묶음 ${S.length}개 모두 보기 ›</button>`;
        ORDER.forEach(cat => { const ks = Object.keys(D).filter(k => D[k].cat === cat); if(!ks.length) return; h += sec(cat, ks.length);
          ks.forEach(k => { h += row(k, rows.length); rows.push({ k }) }) });
      }
      /* 오른쪽에 보이는 지표·묶음과 왼쪽 강조 줄을 맞춰요 */
      const at = rows.findIndex(r => selSet != null ? r.set && r.set.name === selSet : selKey && r.k === selKey);
      if(!words.length && at >= 0) sel = at; sel = Math.max(0, Math.min(sel, rows.length - 1));
      const cur = rows[sel]; if(cur && (words.length || !selSet && !selKey)) { if(cur.set){ selSet = cur.set.name; selKey = null } else { selKey = cur.k; selSet = null } }
      L.innerHTML = h.replace(/(class="ixn-row[^"]*?) on"/g, '$1"').replace(new RegExp(`(class="ixn-row[^"]*)" data-i="${sel}"`), '$1 on" data-i="' + sel + '"');
      detail(); U.innerHTML = app._indUndo && app._indUndo.v === v ? '<button class="btn sm" data-x="undo">↶ 방금 바꾼 것 되돌리기 <small class="dim">Ctrl+Z</small></button>' : '';
    };
    const detail = () => {
      const S = sets(), s = selSet != null ? S.find(x => x.name === selSet) : null;
      if(s){ const ks = s.inds.map(x => x.key).filter(k => D[k]), pn = ks.filter(k => !D[k].overlay).length, off = v.inds.filter(i => !ks.includes(i.key)), fut = ks.filter(k => D[k].futuresOnly);
        R.innerHTML = `<div class="ixp-cv"><canvas></canvas><span>켜면 이렇게 보여요</span></div>
          <h3>${esc(s.name)}</h3><div class="ixp-meta">${ICON.set} 지표 ${ks.length}개${pn ? ` · 아래 칸 ${pn}개` : ''}${s.builtin ? '' : ' · 내 묶음'}</div>
          ${s.desc ? `<p class="ixp-desc">${esc(s.desc)}</p>` : ''}
          <div class="ixp-lbl">들어가는 지표 · 밝은 건 이미 켜져 있어요</div>
          <div class="ixp-chips">${ks.map(k => `<button class="ixp-chip ${count(k) ? 'on' : ''}" data-go="${k}">${D[k].overlay ? ICON.over : ICON.pane}${esc(D[k].label)}</button>`).join('')}</div>
          ${fut.length && v.market !== 'futures' ? `<p class="ixp-note">선물 전용(${fut.map(k => esc(D[k].label)).join(', ')})은 현물 차트에서 빠져요</p>` : ''}
          <div class="sp"></div>
          ${off.length ? `<p class="ixp-note">바꾸면 지금 켠 ${off.slice(0, 3).map(i => esc(i.def.label)).join(', ')}${off.length > 3 ? ` 외 ${off.length - 3}개` : ''}은(는) 꺼져요 · Ctrl+Z로 한 번에 되돌려요</p>` : ''}
          <div class="ixp-btns"><button class="btn pri" data-sa="load">이 묶음으로 바꾸기</button><button class="btn" data-sa="add">지금 지표에 더하기</button>
          ${s.builtin ? '' : `<button class="btn" data-sa="over" title="지금 켠 지표로 이 묶음을 덮어써요">덮어쓰기</button><button class="btn" data-sa="del" title="묶음 지우기">✕</button>`}</div>`;
        preview(R.querySelector('canvas'), v, ks); return }
      const k = selKey && D[selKey] ? selKey : 'RSI', d = D[k], n = count(k), ps = Object.entries(d.params || {}).filter(([, x]) => typeof x !== 'object').slice(0, 5);
      R.innerHTML = `<div class="ixp-cv"><canvas></canvas><span>${d.async ? '실시간 자료라 켜면 바로 받아와요' : '켜면 이렇게 보여요'}</span></div>
        <h3>${esc(d.label)}</h3><div class="ixp-meta">${d.overlay ? ICON.over + ' 차트 위' : ICON.pane + ' 아래 칸'} · ${esc(d.cat || '')}${d.futuresOnly ? ' · 선물 전용' : ''}${d.alert ? ' · 🔔 알림 지원' : ''}</div>
        <p class="ixp-desc">${esc(d.desc || '')}</p>${HELP[k] || (LC.IND.GUIDE[k] || {}).sig ? `<div class="ixp-help"><b>보는 법</b>${esc(HELP[k] || LC.IND.GUIDE[k].sig)}</div>` : ''}${(LC.IND.GUIDE[k] || {}).tf ? `<div class="ixp-guide"><b>맞는 분봉</b>${esc(LC.IND.GUIDE[k].tf)}</div>` : ''}<div class="ixp-how"><button class="btn" data-ia="how">색 뜻과 신호 자세히 보기</button></div>
        ${ps.length ? `<div class="ixp-lbl">기본값 · 넣은 뒤 ⚙에서 바꿔요</div><div class="ixp-par">${ps.map(([p, x]) => `<span>${esc((d.labels && d.labels[p]) || LC.IND.PARAM_LABEL[p] || p)} <b>${esc(String(x))}</b></span>`).join('')}</div>` : ''}
        <div class="sp"></div>
        <div class="ixp-btns"><button class="btn pri" data-ia="add">${n ? '하나 더 넣기' : '차트에 넣기'}</button>${n ? `<button class="btn" data-ia="set">⚙ 설정</button><button class="btn" data-ia="off">끄기${n > 1 ? ` (${n}개)` : ''}</button>` : ''}
          <button class="btn ixp-fav ${favs.includes(k) ? 'on' : ''}" data-fav="${k}">★ ${favs.includes(k) ? '즐겨찾기됨' : '즐겨찾기'}</button></div>`;
      if(d.async){ const cv = R.querySelector('canvas'); preview(cv, v, []) } else preview(R.querySelector('canvas'), v, [k]);
    };
    const pick = i => { sel = i; const r = rows[i]; if(!r) return; if(r.set){ selSet = r.set.name; selKey = null } else { selKey = r.k; selSet = null; store.set('indSel', r.k) }
      L.querySelectorAll('.ixn-row').forEach(e => e.classList.toggle('on', +e.dataset.i === i)); detail() };
    T.onclick = e => { const b = e.target.closest('[data-t]'); if(!b) return; tab = b.dataset.t; store.set('indTab', tab); q.value = ''; sel = 0; selKey = selSet = null; showAllSets = false; draw() };
    q.oninput = () => { sel = 0; selKey = selSet = null; draw() };
    q.onkeydown = e => {
      if(e.key === 'ArrowDown' || e.key === 'ArrowUp'){ pick(Math.max(0, Math.min(rows.length - 1, sel + (e.key === 'ArrowDown' ? 1 : -1)))); L.querySelector('.ixn-row.on')?.scrollIntoView({ block:'nearest' }); e.preventDefault() }
      else if(e.key === 'Enter' && rows[sel]){ const r = rows[sel]; if(r.set){ remember(); apply(r.set, true); LC.toast(`"${r.set.name}"(으)로 바꿨어요`, 'ok'); draw() } else addKey(r.k) }
      else if((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !q.value && app.indUndo()) e.preventDefault() };
    mb.addEventListener('keydown', e => { if(e.target !== q && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && app.indUndo()) e.preventDefault() });
    L.onclick = e => {
      const x = e.target.closest('[data-x]'); if(x){ if(x.dataset.x === 'sets'){ showAllSets = true; draw() } else if(x.dataset.x === 'clear'){ remember(); apply({ inds:[] }, true); LC.toast('지표를 모두 껐어요 · Ctrl+Z로 되돌려요'); draw() } return }
      if(e.target.id === 'ixsSave'){ const nm = (L.querySelector('#ixsName').value || '').trim() || `묶음 ${store.get('indSets', []).length + 1}`, ss = store.get('indSets', []);
        if(PRESETS.some(p => p.name === nm)) return LC.toast('기본 묶음과 같은 이름은 쓸 수 없어요');
        const i = ss.findIndex(s => s.name === nm), item = { name:nm, inds:snap(), t:Date.now() }; if(i >= 0) ss[i] = item; else ss.push(item); store.set('indSets', ss); LC.toast(`"${nm}" 저장했어요`, 'ok'); selSet = nm; selKey = null; draw(); return }
      const f = e.target.closest('[data-fav]'); if(f){ const k = f.dataset.fav; favs = favs.includes(k) ? favs.filter(y => y !== k) : [...favs, k]; store.set('indFav', favs); draw(); return }
      const sw = e.target.closest('[data-sw]'); if(sw){ toggleKey(sw.dataset.sw); return }
      const cur = e.target.closest('.ixn-row.cur'), a = e.target.closest('[data-a]'); if(cur && a){ const ind = v.inds.find(i => i.id === cur.dataset.id); if(!ind) return;
        if(a.dataset.a === 'set') return v.editInd(ind); if(a.dataset.a === 'del'){ remember(); v.removeInd(ind) } else v.onLegendClick({ target:v.q(`.lgr[data-id="${ind.id}"] [data-a="eye"]`) }); draw(); return }
      const r = e.target.closest('.ixn-row'); if(r) pick(+r.dataset.i) };
    L.ondblclick = e => { const r = e.target.closest('.ixn-row[data-k]'); if(r && !e.target.closest('button')) addKey(r.dataset.k) };
    R.onclick = e => {
      const go = e.target.closest('[data-go]'); if(go){ selKey = go.dataset.go; selSet = null; detail(); return }
      const f = e.target.closest('[data-fav]'); if(f){ const k = f.dataset.fav; favs = favs.includes(k) ? favs.filter(y => y !== k) : [...favs, k]; store.set('indFav', favs); draw(); return }
      const ia = e.target.closest('[data-ia]'); if(ia){ const k = selKey && D[selKey] ? selKey : 'RSI'; if(ia.dataset.ia === 'how') return LC.indGuide(k, v.inds.find(i => i.key === k)); if(ia.dataset.ia === 'add') addKey(k);
        else if(ia.dataset.ia === 'set'){ const ind = v.inds.find(i => i.key === k); if(ind) v.editInd(ind) } else if(ia.dataset.ia === 'off') toggleKey(k); return }
      const sa = e.target.closest('[data-sa]'); if(!sa) return; const s = sets().find(x => x.name === selSet); if(!s) return;
      if(sa.dataset.sa === 'load'){ remember(); apply(s, true); LC.toast(`"${s.name}"(으)로 바꿨어요 · Ctrl+Z로 되돌려요`, 'ok') }
      else if(sa.dataset.sa === 'add'){ remember(); apply(s, false); LC.toast(`"${s.name}" 더했어요`, 'ok') }
      else if(!s.builtin){ const ss = store.get('indSets', []);
        if(sa.dataset.sa === 'over'){ ss[s.ui] = { ...ss[s.ui], inds:snap(), t:Date.now() }; LC.toast(`"${s.name}"를 지금 지표로 바꿨어요`, 'ok') }
        else if(sa.dataset.sa === 'del'){ ss.splice(s.ui, 1); selSet = null; LC.toast(`"${s.name}" 지웠어요`) } store.set('indSets', ss) }
      draw() };
    U.onclick = e => { if(e.target.closest('[data-x=undo]')) app.indUndo() };
    if(tab === '켠 것' && !v.inds.length) tab = '전체';
    draw(); q.focus();
  }, true);
}
LC.indPick = { open, PRESETS, TAGS, HELP };
})();

;
/* js/ind2.js */
/* 지표 2차: ICT·스마트머니, 단타용, 트레이딩뷰 커뮤니티에서 많이 쓰는 공개 지표.
   모두 널리 알려진 공개 계산식을 보고 새로 짠 것이고, 원작자는 "보는 법"에 적어 뒀어요.
   끝에 지표마다 "색 뜻 · 신호 · 맞는 분봉" 안내(GUIDE)와, 신호가 있는 지표를 백테스트 전략으로 올리는 부분이 있어요. */
(() => {
const { DEFS, PARAM_LABEL, sma, ema, rsiCalc } = LC.IND;
const U = a => { const S = LC.chartStyle ? LC.chartStyle.get() : null; return S ? LC.color.mkColor(LC.color.parseColor(S.borderVisible ? S.borderUp : S.upColor).hex, a) : `rgba(91,156,246,${a})` };
const D = a => { const S = LC.chartStyle ? LC.chartStyle.get() : null; return S ? LC.color.mkColor(LC.color.parseColor(S.borderVisible ? S.borderDown : S.downColor).hex, a) : `rgba(240,97,109,${a})` };
const rma = (vals, p) => { const out = new Array(vals.length).fill(null); let r = null, s = 0, n = 0;
  for(let i = 0; i < vals.length; i++){ const v = vals[i]; if(v == null) continue; if(r == null){ s += v; n++; if(n === p){ r = s / p; out[i] = r } } else { r = (r * (p - 1) + v) / p; out[i] = r } } return out };
const trueRange = c => c.map((b, i) => i === 0 ? b.high - b.low : Math.max(b.high - b.low, Math.abs(b.high - c[i - 1].close), Math.abs(b.low - c[i - 1].close)));
const atr = (c, p) => rma(trueRange(c), p);
const line = (c, vals, colFn) => { const o = []; for(let i = 0; i < c.length; i++) if(vals[i] != null && isFinite(vals[i])) o.push(colFn ? { time:c[i].time, value:vals[i], color:colFn(i) } : { time:c[i].time, value:vals[i] }); return o };
const hiN = (c, i, n, k = 'high') => { let m = -Infinity; for(let j = Math.max(0, i - n + 1); j <= i; j++) m = Math.max(m, c[j][k]); return m };
const loN = (c, i, n, k = 'low') => { let m = Infinity; for(let j = Math.max(0, i - n + 1); j <= i; j++) m = Math.min(m, c[j][k]); return m };
const zeros = n => new Array(n).fill(0);
/* 신호(+1 매수 / -1 매도) 자리에 화살표를 찍어요 */
const marksFrom = (c, sig, lim = 150, tu = '매수', td = '매도') => { const m = []; for(let i = 0; i < c.length; i++) if(sig[i]) m.push({ time:c[i].time, price: sig[i] > 0 ? c[i].low : c[i].high, d: sig[i], text: sig[i] > 0 ? tu : td }); return m.slice(-lim) };
/* 스윙 고점·저점: 앞뒤 n봉보다 높은(낮은) 봉. ci = 확정되는 봉 번호(뒤 n봉이 지나야 알 수 있어요. 그래서 과거 표시가 나중에 바뀌지 않아요) */
const pivots = (c, n) => { const P = [];
  for(let i = n; i < c.length - n; i++){ let hi = true, lo = true;
    for(let k = i - n; k <= i + n && (hi || lo); k++){ if(k === i) continue; if(k < i ? c[k].high >= c[i].high : c[k].high > c[i].high) hi = false; if(k < i ? c[k].low <= c[i].low : c[k].low < c[i].low) lo = false }
    if(hi) P.push({ i, ci: i + n, t: 1, p: c[i].high }); if(lo) P.push({ i, ci: i + n, t: -1, p: c[i].low }) }
  return P };
const DAILY = {};
const SH = (extra = {}) => ({ kind:'shapes', key:'_sh', color:U(1), color2:D(1), ...extra });

const NEW = {
  /* ───────── ICT · 스마트머니 (일반적인 정의) ───────── */
  SMC:{ label:'시장 구조 (BOS · CHoCH)', overlay:true, params:{len:5}, colors:['rgba(141,149,165,.7)'], series:[{key:'e', type:'line', name:'균형가 (50%)'}], width:1, fill:SH(), title:p => `시장 구조 ${p.len}`,
    calc:(c, p) => { const n = Math.max(2, Math.round(+p.len)), P = pivots(c, n), lines = [], sig = zeros(c.length), eq = new Array(c.length).fill(null); let pi = 0, H = null, L = null, trend = 0;
      for(let i = 0; i < c.length; i++){ while(pi < P.length && P[pi].ci <= i){ const x = P[pi++]; if(x.t > 0) H = { ...x }; else L = { ...x } }
        if(H && !H.used && c[i].close > H.p){ lines.push({ t1:c[H.i].time, t2:c[i].time, p:H.p, col:'u', label: trend < 0 ? 'CHoCH' : 'BOS', dash: trend < 0 }); if(trend < 0) sig[i] = 1; trend = 1; H.used = true }
        if(L && !L.used && c[i].close < L.p){ lines.push({ t1:c[L.i].time, t2:c[i].time, p:L.p, col:'d', label: trend > 0 ? 'CHoCH' : 'BOS', dash: trend > 0 }); if(trend > 0) sig[i] = -1; trend = -1; L.used = true }
        if(H && L) eq[i] = (H.p + L.p) / 2 }
      return { e: line(c, eq), _sh:{ lines: lines.slice(-70) }, _sig: sig } } },
  FVG:{ label:'공정가치 갭 (FVG)', overlay:true, params:{min:0.3}, colors:['rgba(0,0,0,0)'], series:[{key:'x', type:'line', name:''}], fill:SH(), title:() => 'FVG',
    calc:(c, p) => { const a = atr(c, 14), open = [], done = [], sig = zeros(c.length), min = Math.max(0, +p.min || 0);
      for(let i = 2; i < c.length; i++){ if(a[i] == null) continue;
        /* 열려 있는 갭이 메워졌는지 먼저 봐요 */
        for(let k = open.length - 1; k >= 0; k--){ const g = open[k]; if(g.col === 'u' ? c[i].low <= g.lo : c[i].high >= g.hi){ g.t2 = c[i].time; g.a = .06; g.label = ''; done.push(g); open.splice(k, 1) } }
        const up = c[i].low - c[i - 2].high, dn = c[i - 2].low - c[i].high;
        if(up > min * a[i]){ open.push({ t1:c[i - 1].time, t2:null, hi:c[i].low, lo:c[i - 2].high, col:'u', a:.18, label:'FVG' }); sig[i] = 1 }
        else if(dn > min * a[i]){ open.push({ t1:c[i - 1].time, t2:null, hi:c[i - 2].low, lo:c[i].high, col:'d', a:.18, label:'FVG' }); sig[i] = -1 } }
      return { x: [], _sh:{ boxes: [...done.slice(-14), ...open.filter(g => g.col === 'u').slice(-4), ...open.filter(g => g.col === 'd').slice(-4)] }, _sig: sig } } },
  OB:{ label:'오더블록', overlay:true, params:{len:5}, colors:['rgba(0,0,0,0)'], series:[{key:'x', type:'line', name:''}], fill:SH(), title:p => `오더블록 ${p.len}`,
    calc:(c, p) => { const n = Math.max(2, Math.round(+p.len)), P = pivots(c, n), open = [], done = []; let pi = 0, H = null, L = null;
      for(let i = 0; i < c.length; i++){ while(pi < P.length && P[pi].ci <= i){ const x = P[pi++]; if(x.t > 0) H = { ...x }; else L = { ...x } }
        for(let k = open.length - 1; k >= 0; k--){ const g = open[k]; if(g.col === 'u' ? c[i].close < g.lo : c[i].close > g.hi){ g.t2 = c[i].time; g.a = .05; g.label = ''; g.border = false; done.push(g); open.splice(k, 1) } }
        if(H && !H.used && c[i].close > H.p){ H.used = true; let k = i; for(let j = i; j >= Math.max(0, H.i); j--) if(c[j].low < c[k].low) k = j; open.push({ t1:c[k].time, t2:null, hi:c[k].high, lo:c[k].low, col:'u', a:.16, border:true, label:'매수 OB' }) }
        if(L && !L.used && c[i].close < L.p){ L.used = true; let k = i; for(let j = i; j >= Math.max(0, L.i); j--) if(c[j].high > c[k].high) k = j; open.push({ t1:c[k].time, t2:null, hi:c[k].high, lo:c[k].low, col:'d', a:.16, border:true, label:'매도 OB' }) } }
      return { x: [], _sh:{ boxes: [...done.slice(-6), ...open.filter(g => g.col === 'u').slice(-3), ...open.filter(g => g.col === 'd').slice(-3)] } } } },
  LIQ:{ label:'유동성 (같은 고점·저점, 스윕)', overlay:true, params:{len:5, tol:0.1}, colors:['rgba(0,0,0,0)'], series:[{key:'x', type:'line', name:''}], fill:SH(), title:p => `유동성 ${p.len}`,
    calc:(c, p) => { const n = Math.max(2, Math.round(+p.len)), P = pivots(c, n), a = atr(c, 14), lines = [], marks = [], sig = zeros(c.length), act = []; let pi = 0; const last = { 1:[], '-1':[] };
      for(let i = 0; i < c.length; i++){ while(pi < P.length && P[pi].ci <= i){ const x = { ...P[pi++] }; act.push(x);
          /* 같은 높이의 고점(저점)이 둘 이상이면 그 너머에 손절 주문이 몰려 있어요 */
          const prev = last[x.t][last[x.t].length - 1]; if(prev && a[i] != null && Math.abs(prev.p - x.p) <= (+p.tol || .1) * a[i]) lines.push({ t1:c[prev.i].time, t2:c[x.i].time, p: x.t > 0 ? Math.max(prev.p, x.p) : Math.min(prev.p, x.p), col: x.t > 0 ? 'd' : 'u', label: x.t > 0 ? '같은 고점' : '같은 저점', w:1.6 });
          last[x.t].push(x); if(last[x.t].length > 4) last[x.t].shift() }
        for(let k = act.length - 1; k >= 0; k--){ const x = act[k];
          if(x.t > 0 ? c[i].high > x.p : c[i].low < x.p){ const back = x.t > 0 ? c[i].close < x.p : c[i].close > x.p;
            if(back){ marks.push({ time:c[i].time, price: x.t > 0 ? c[i].high : c[i].low, d: -x.t, text:'스윕' }); sig[i] = -x.t; lines.push({ t1:c[x.i].time, t2:c[i].time, p:x.p, col: x.t > 0 ? 'd' : 'u', dash:true }) }
            act.splice(k, 1) } }
        if(act.length > 14) act.shift() }
      /* 아직 안 건드린 최근 고점·저점: 가격이 끌려가기 쉬운 자리 */
      act.filter(x => x.t > 0).slice(-3).forEach(x => lines.push({ t1:c[x.i].time, t2:null, p:x.p, col:'d', dash:true, label:'위 유동성', a:.55 }));
      act.filter(x => x.t < 0).slice(-3).forEach(x => lines.push({ t1:c[x.i].time, t2:null, p:x.p, col:'u', dash:true, label:'아래 유동성', a:.55 }));
      return { x: [], _sh:{ lines: lines.slice(-60), marks: marks.slice(-60) }, _sig: sig } } },
  KZ:{ label:'세션 · 킬존 (아시아·런던·뉴욕)', overlay:true, params:{days:5}, colors:['rgba(0,0,0,0)'], series:[{key:'x', type:'line', name:''}], fill:SH(), title:() => '세션 · 킬존',
    calc:(c, p) => { const boxes = []; if(c.length < 3 || c[1].time - c[0].time > 3600) return { x: [], _sh:{ boxes } };
      /* 뉴욕 시간 기준 (서머타임 자동). 아시아 20~24시, 런던 02~05시, 뉴욕 07~10시 */
      const offC = {}, off = t => { const d = Math.floor(t / 86400); if(offC[d] == null){ const h = +new Intl.DateTimeFormat('en-US', { timeZone:'America/New_York', hour:'numeric', hourCycle:'h23' }).format(new Date((d * 86400 + 43200) * 1000)); offC[d] = h - 12 } return offC[d] };
      const Z = [['아시아', 20, 24, '#b38cff'], ['런던', 2, 5, '#f0b90b'], ['뉴욕', 7, 10, '#2ec4b6']], from = c[c.length - 1].time - Math.max(1, +p.days || 5) * 86400; const cur = {};
      for(let i = 0; i < c.length; i++){ const b = c[i]; if(b.time < from) continue; const ny = b.time + off(b.time) * 3600, h = ((ny % 86400) + 86400) % 86400 / 3600, day = Math.floor(ny / 86400);
        Z.forEach(([nm, s, e, col]) => { const k = nm + day; if(h >= s && h < e){ let x = cur[k]; if(!x){ x = cur[k] = { t1:b.time, t2:b.time, hi:b.high, lo:b.low, col, a:.09, border:true, label:nm }; boxes.push(x) } x.t2 = b.time; x.hi = Math.max(x.hi, b.high); x.lo = Math.min(x.lo, b.low) } }) }
      return { x: [], _sh:{ boxes } } } },
  PDHL:{ label:'전일 · 전주 고가/저가', overlay:true, params:{}, colors:['rgba(0,0,0,0)'], series:[{key:'x', type:'line', name:''}], fill:SH(), title:() => '전일·전주 고저',
    calc:(c, p, st, v) => { const lines = []; if(c.length < 3 || c[1].time - c[0].time >= 86400) return { x: [], _sh:{ lines } };
      /* 일봉을 따로 받아 와서, 1분봉처럼 불러온 봉이 하루 치가 안 될 때도 선이 보여요 (10분마다 새로) */
      if(v && v.market !== 'hl' && v.rest){ const key = v.sym + '|' + v.market, d = DAILY[key];
        if(!d || (Date.now() - d.t > 6e5 && !d.busy)){ DAILY[key] = { t: Date.now(), rows: d ? d.rows : null, busy: true };
          LC.getJSON(`${v.rest}/klines?symbol=${v.sym}&interval=1d&limit=16`).then(r => { DAILY[key] = { t: Date.now(), rows: r.map(k => ({ t: Math.floor(k[0] / 1000), hi: +k[2], lo: +k[3] })) }; if(v.sym + '|' + v.market === key && !v.dead) v.updateInds(true) }).catch(() => { DAILY[key].busy = false }) }
        const R = DAILY[key] && DAILY[key].rows; if(R && R.length >= 2){ const a = R[R.length - 2], t = R[R.length - 1].t, wk = x => Math.floor((x / 86400 + 3) / 7), cw = wk(t), pw = R.filter(x => wk(x.t) === cw - 1);
          lines.push({ t1:t, t2:null, p:a.hi, col:'d', label:'전일 고가' }, { t1:t, t2:null, p:a.lo, col:'u', label:'전일 저가' });
          if(pw.length){ const ws = R.find(x => wk(x.t) === cw).t; lines.push({ t1:ws, t2:null, p:Math.max(...pw.map(x => x.hi)), col:'d', label:'전주 고가', w:1.8 }, { t1:ws, t2:null, p:Math.min(...pw.map(x => x.lo)), col:'u', label:'전주 저가', w:1.8 }) }
          /* 시작 시각의 봉이 화면 밖(안 불러온 옛날)이면 불러온 첫 봉부터 그어요 */
          lines.forEach(l => { if(l.t1 < c[0].time) l.t1 = c[0].time; else { let k = 0; while(k < c.length - 1 && c[k].time < l.t1) k++; l.t1 = c[k].time } });
          return { x: [], _sh:{ lines } } } }
      /* 하루의 시작은 UTC 0시(한국 오전 9시), 한 주의 시작은 월요일이에요 */
      const grp = f => { const G = []; let g = null; c.forEach(b => { const k = f(b.time); if(!g || g.k !== k){ g = { k, t:b.time, hi:-Infinity, lo:Infinity }; G.push(g) } g.hi = Math.max(g.hi, b.high); g.lo = Math.min(g.lo, b.low) }); return G };
      const Dd = grp(t => Math.floor(t / 86400)), Ww = grp(t => Math.floor((t / 86400 + 3) / 7)), int = c[1].time - c[0].time;
      const full = (G, span) => G.length >= 2 && (G.length >= 3 || G[G.length - 2].t - c[0].time >= 0 && (G[G.length - 1].t - G[G.length - 2].t) >= span - int * 2);
      if(full(Dd, 86400)){ const g = Dd[Dd.length - 2], t = Dd[Dd.length - 1].t; lines.push({ t1:t, t2:null, p:g.hi, col:'d', label:'전일 고가', lr:true }, { t1:t, t2:null, p:g.lo, col:'u', label:'전일 저가', lr:true }) }
      if(full(Ww, 604800)){ const g = Ww[Ww.length - 2], t = Ww[Ww.length - 1].t; lines.push({ t1:t, t2:null, p:g.hi, col:'d', label:'전주 고가', lr:true, w:1.8 }, { t1:t, t2:null, p:g.lo, col:'u', label:'전주 저가', lr:true, w:1.8 }) }
      return { x: [], _sh:{ lines } } } },

  /* ───────── 단타용 ───────── */
  VWAPB:{ label:'VWAP 밴드 (±1σ · ±2σ)', overlay:true, params:{}, colors:['#e05bd6','rgba(224,91,214,.55)','rgba(224,91,214,.55)','rgba(224,91,214,.3)','rgba(224,91,214,.3)'],
    series:[{key:'v', type:'line', name:'VWAP'}, {key:'u1', type:'line', name:'+1σ'}, {key:'l1', type:'line', name:'−1σ'}, {key:'u2', type:'line', name:'+2σ'}, {key:'l2', type:'line', name:'−2σ'}], width:1,
    fill:{ kind:'between', a:'u1', b:'l1', color:'rgba(224,91,214,.06)' }, title:() => 'VWAP 밴드',
    calc:c => { let day = -1, pv = 0, vv = 0, p2 = 0; const v = [], sd = [];
      c.forEach((b, i) => { const d = Math.floor(b.time / 86400); if(d !== day){ day = d; pv = vv = p2 = 0 } const tp = (b.high + b.low + b.close) / 3; pv += tp * b.volume; vv += b.volume; p2 += tp * tp * b.volume;
        v[i] = vv ? pv / vv : tp; sd[i] = vv ? Math.sqrt(Math.max(0, p2 / vv - v[i] * v[i])) : 0 });
      return { v: line(c, v), u1: line(c, v.map((x, i) => x + sd[i])), l1: line(c, v.map((x, i) => x - sd[i])), u2: line(c, v.map((x, i) => x + 2 * sd[i])), l2: line(c, v.map((x, i) => x - 2 * sd[i])) } } },
  ORB:{ label:'시가 범위 돌파 (ORB)', overlay:true, params:{min:30, hour:9}, colors:['rgba(0,0,0,0)'], series:[{key:'x', type:'line', name:''}], fill:SH(), title:p => `ORB ${p.min}분`,
    calc:(c, p) => { const boxes = [], lines = [], sig = zeros(c.length), marks = []; if(c.length < 3 || c[1].time - c[0].time > 1800) return { x: [], _sh:{ boxes, lines }, _sig: sig };
      const shift = ((+p.hour || 0) - 9) * 3600, len = Math.max(1, +p.min || 30) * 60; let day = -1, r = null; const from = c[c.length - 1].time - 6 * 86400;
      for(let i = 0; i < c.length; i++){ const b = c[i], t = b.time - shift, d = Math.floor(t / 86400), s = t - d * 86400;
        if(d !== day){ day = d; r = s < (c[1].time - c[0].time) ? { t1:b.time, t2:b.time, hi:b.high, lo:b.low, end:false, up:false, dn:false } : null; if(r && b.time >= from){ r.box = { t1:b.time, t2:b.time, hi:b.high, lo:b.low, col:'n', a:.12, border:true, label:'시가 범위' }; boxes.push(r.box) } }
        if(!r) continue;
        if(s < len){ r.hi = Math.max(r.hi, b.high); r.lo = Math.min(r.lo, b.low); r.t2 = b.time; if(r.box){ r.box.hi = r.hi; r.box.lo = r.lo; r.box.t2 = b.time } }
        else { if(!r.end){ r.end = true; if(r.box){ r.lh = { t1:r.t2, t2:b.time, p:r.hi, col:'u' }; r.ll = { t1:r.t2, t2:b.time, p:r.lo, col:'d' }; lines.push(r.lh, r.ll) } } if(r.lh){ r.lh.t2 = r.ll.t2 = b.time }
          if(!r.up && b.close > r.hi){ r.up = true; sig[i] = 1 } else if(!r.dn && b.close < r.lo){ r.dn = true; sig[i] = -1 } } }
      return { x: [], _sh:{ boxes, lines, marks: marksFrom(c, sig, 20, '돌파', '이탈') }, _sig: sig } } },
  RVOL:{ label:'상대 거래량 (RVOL)', overlay:false, params:{period:20}, colors:['#8d95a5'], series:[{key:'r', type:'hist'}], levels:[1, 2], title:p => `RVOL ${p.period}`,
    calc:(c, p) => { const v = c.map(b => b.volume), m = sma(v, +p.period); return { r: line(c, v.map((x, i) => m[i] ? x / m[i] : null), i => { const r = v[i] / m[i]; return r >= 2 ? '#8b9bff' : r >= 1 ? 'rgba(139,155,255,.5)' : 'rgba(141,149,165,.35)' }) } } },
  SCALP:{ label:'단타 신호 (EMA 교차 + VWAP + RSI)', overlay:true, params:{fast:9, slow:21, rsi:14}, colors:['#f0b90b', '#5b9cf6'], series:[{key:'f', type:'line', name:'빠른 EMA'}, {key:'s', type:'line', name:'느린 EMA'}], width:1, fill:SH(), title:p => `단타 ${p.fast}/${p.slow}`,
    calc:(c, p) => { const cl = c.map(b => b.close), f = ema(cl, +p.fast), s = ema(cl, +p.slow), r = rsiCalc(cl, +p.rsi), sig = zeros(c.length); let day = -1, pv = 0, vv = 0;
      for(let i = 0; i < c.length; i++){ const b = c[i], d = Math.floor(b.time / 86400); if(d !== day){ day = d; pv = vv = 0 } const tp = (b.high + b.low + b.close) / 3; pv += tp * b.volume; vv += b.volume; const vw = vv ? pv / vv : tp;
        if(!i || f[i] == null || s[i] == null || f[i - 1] == null || s[i - 1] == null || r[i] == null) continue;
        if(f[i - 1] <= s[i - 1] && f[i] > s[i] && b.close > vw && r[i] > 50) sig[i] = 1; else if(f[i - 1] >= s[i - 1] && f[i] < s[i] && b.close < vw && r[i] < 50) sig[i] = -1 }
      return { f: line(c, f), s: line(c, s), _sh:{ marks: marksFrom(c, sig) }, _sig: sig } } },
  /* 캔들 모양: 널리 알려진 정의대로 망치형·유성형·장악형·샛별형·저녁별형을 찾아 봉 위아래에 이름을 찍어요.
     앞 추세는 이동평균 위아래로 보고, 너무 작은 봉(ATR의 절반 미만)은 빼요 */
  CPAT:{ label:'캔들 모양 (망치형 · 장악형 · 샛별형)', overlay:true, params:{tr:20, ham:1, eng:1, star:1}, colors:['rgba(0,0,0,0)'], series:[{key:'x', type:'line', name:''}], fill:SH(), title:() => '캔들 모양', ui:{ bool:['ham', 'eng', 'star'] },
    calc:(c, p) => { const n = c.length, cl = c.map(b => b.close), m = sma(cl, Math.max(2, +p.tr)), a = atr(c, 14), sig = zeros(n), marks = [];
      const put = (i, d, text) => { if(sig[i]) return; sig[i] = d; marks.push({ time:c[i].time, price: d > 0 ? c[i].low : c[i].high, d, text }) };
      for(let i = 2; i < n; i++){ if(m[i] == null || a[i] == null) continue; const b = c[i], q = c[i - 1], r = c[i - 2], body = Math.abs(b.close - b.open), rng = b.high - b.low; if(rng <= 0) continue;
        const upS = b.high - Math.max(b.open, b.close), loS = Math.min(b.open, b.close) - b.low, dn = q.close < m[i - 1], up = q.close > m[i - 1], qb = Math.abs(q.close - q.open), rb = Math.abs(r.close - r.open);
        if(+p.star && rb >= a[i] * .6 && qb <= rb * .35 && body >= rb * .5){
          if(r.close < r.open && b.close > b.open && b.close > (r.open + r.close) / 2 && r.close < m[i - 2]) put(i, 1, '샛별');
          else if(r.close > r.open && b.close < b.open && b.close < (r.open + r.close) / 2 && r.close > m[i - 2]) put(i, -1, '저녁별') }
        if(+p.eng && body >= a[i] * .5 && body > qb){
          if(dn && q.close < q.open && b.close > b.open && b.open <= q.close && b.close >= q.open) put(i, 1, '장악');
          else if(up && q.close > q.open && b.close < b.open && b.open >= q.close && b.close <= q.open) put(i, -1, '장악') }
        if(+p.ham && rng >= a[i] * .5){
          if(dn && loS >= body * 2 && upS <= rng * .15 && b.low <= loN(c, i, 5)) put(i, 1, '망치');
          else if(up && upS >= body * 2 && loS <= rng * .15 && b.high >= hiN(c, i, 5)) put(i, -1, '유성') } }
      return { x: [], _sh:{ marks: marks.slice(-150) }, _sig: sig } } },

  /* ───────── 트레이딩뷰 커뮤니티 인기 지표 (공개 계산식) ───────── */
  UT:{ label:'UT 봇 (ATR 추적 손절)', overlay:true, params:{mult:1, period:10}, colors:[U(1)], series:[{key:'s', type:'line', name:'추적선'}], fill:SH(), title:p => `UT ${p.mult} ${p.period}`,
    calc:(c, p) => { const a = atr(c, +p.period), k = +p.mult, n = c.length, t = new Array(n).fill(null), sig = zeros(n);
      for(let i = 1; i < n; i++){ if(a[i] == null) continue; const nl = k * a[i], s = c[i].close, s1 = c[i - 1].close, pv = t[i - 1] ?? 0;
        t[i] = s > pv && s1 > pv ? Math.max(pv, s - nl) : s < pv && s1 < pv ? Math.min(pv, s + nl) : s > pv ? s - nl : s + nl;
        if(t[i - 1] != null){ if(s1 <= t[i - 1] && s > t[i]) sig[i] = 1; else if(s1 >= t[i - 1] && s < t[i]) sig[i] = -1 } }
      return { s: line(c, t, i => c[i].close > t[i] ? U(1) : D(1)), _sh:{ marks: marksFrom(c, sig) }, _sig: sig } } },
  HALF:{ label:'하프트렌드', overlay:true, params:{amp:2}, colors:[U(1)], series:[{key:'s', type:'line', name:'하프트렌드'}], width:2, fill:SH(), title:p => `하프트렌드 ${p.amp}`,
    calc:(c, p) => { const amp = Math.max(1, Math.round(+p.amp)), n = c.length, out = new Array(n).fill(null), dir = zeros(n), sig = zeros(n); if(n < 3) return { s: [], _sig: sig };
      let trend = 0, next = 0, maxLow = c[0].low, minHigh = c[0].high, up = null, down = null;
      for(let i = 1; i < n; i++){ const hiP = hiN(c, i, amp), loP = loN(c, i, amp); let hs = 0, ls = 0, m = 0; for(let j = Math.max(0, i - amp + 1); j <= i; j++){ hs += c[j].high; ls += c[j].low; m++ } const hma = hs / m, lma = ls / m, pt = trend;
        if(next === 1){ maxLow = Math.max(loP, maxLow); if(hma < maxLow && c[i].close < c[i - 1].low){ trend = 1; next = 0; minHigh = hiP } }
        else { minHigh = Math.min(hiP, minHigh); if(lma > minHigh && c[i].close > c[i - 1].high){ trend = 0; next = 1; maxLow = loP } }
        if(trend === 0){ up = pt !== 0 ? (down == null ? maxLow : down) : (up == null ? maxLow : Math.max(maxLow, up)) } else { down = pt !== 1 ? (up == null ? minHigh : up) : (down == null ? minHigh : Math.min(minHigh, down)) }
        out[i] = trend === 0 ? up : down; dir[i] = trend === 0 ? 1 : -1; if(pt !== trend && i > amp + 1) sig[i] = trend === 0 ? 1 : -1 }
      return { s: line(c, out, i => dir[i] > 0 ? U(1) : D(1)), _sh:{ marks: marksFrom(c, sig) }, _sig: sig } } },
  SSL:{ label:'SSL 채널', overlay:true, params:{period:10}, colors:[U(1), D(1)], series:[{key:'u', type:'line', name:'위 선'}, {key:'d', type:'line', name:'아래 선'}], fill:SH(), title:p => `SSL ${p.period}`,
    calc:(c, p) => { const sh = sma(c.map(b => b.high), +p.period), sl = sma(c.map(b => b.low), +p.period), n = c.length, up = new Array(n).fill(null), dn = new Array(n).fill(null), sig = zeros(n); let h = 0, ph = 0;
      for(let i = 0; i < n; i++){ if(sh[i] == null) continue; ph = h; h = c[i].close > sh[i] ? 1 : c[i].close < sl[i] ? -1 : h; up[i] = h < 0 ? sl[i] : sh[i]; dn[i] = h < 0 ? sh[i] : sl[i]; if(ph && h && ph !== h) sig[i] = h }
      return { u: line(c, up), d: line(c, dn), _sh:{ marks: marksFrom(c, sig) }, _sig: sig } } },
  CE:{ label:'샹들리에 엑시트', overlay:true, params:{period:22, mult:3}, colors:[U(1)], series:[{key:'s', type:'line', name:'손절선'}], fill:SH(), title:p => `CE ${p.period} ${p.mult}`,
    calc:(c, p) => { const L = Math.max(1, Math.round(+p.period)), a = atr(c, L), n = c.length, out = new Array(n).fill(null), dirA = zeros(n), sig = zeros(n); let ls = null, ss = null, dir = 1;
      for(let i = 0; i < n; i++){ if(a[i] == null) continue; let nl = hiN(c, i, L, 'close') - +p.mult * a[i], ns = loN(c, i, L, 'close') + +p.mult * a[i]; const pc = i ? c[i - 1].close : c[i].close, pl = ls ?? nl, ps = ss ?? ns;
        if(pc > pl) nl = Math.max(nl, pl); if(pc < ps) ns = Math.min(ns, ps); const pd = dir; dir = c[i].close > ps ? 1 : c[i].close < pl ? -1 : dir; ls = nl; ss = ns;
        out[i] = dir > 0 ? ls : ss; dirA[i] = dir; if(pd !== dir && ls != null) sig[i] = dir }
      return { s: line(c, out, i => dirA[i] > 0 ? U(1) : D(1)), _sh:{ marks: marksFrom(c, sig) }, _sig: sig } } },
  RF:{ label:'레인지 필터', overlay:true, params:{period:100, mult:3}, colors:[U(1)], series:[{key:'s', type:'line', name:'필터선'}], width:2, fill:SH(), title:p => `레인지 필터 ${p.period} ${p.mult}`,
    calc:(c, p) => { const per = Math.max(2, Math.round(+p.period)), n = c.length, cl = c.map(b => b.close), ad = cl.map((x, i) => i ? Math.abs(x - cl[i - 1]) : null), av = ema(ad.map(x => x == null ? 0 : x), per), sr = ema(av.map(x => x == null ? null : x), per * 2 - 1);
      const f = new Array(n).fill(null), sig = zeros(n), dirA = zeros(n); let up = 0, dn = 0, ini = 0;
      for(let i = 0; i < n; i++){ if(sr[i] == null) continue; const r = sr[i] * +p.mult, x = cl[i], pv = f[i - 1] ?? x; f[i] = x > pv ? (x - r < pv ? pv : x - r) : (x + r > pv ? pv : x + r);
        if(f[i] > pv){ up++; dn = 0 } else if(f[i] < pv){ dn++; up = 0 } dirA[i] = up > 0 ? 1 : dn > 0 ? -1 : 0;
        const lc = x > f[i] && up > 0, sc = x < f[i] && dn > 0; if(lc && ini === -1) sig[i] = 1; else if(sc && ini === 1) sig[i] = -1; ini = lc ? 1 : sc ? -1 : ini }
      return { s: line(c, f, i => dirA[i] > 0 ? U(1) : dirA[i] < 0 ? D(1) : '#8d95a5'), _sh:{ marks: marksFrom(c, sig) }, _sig: sig } } },
  HULL:{ label:'헐 스위트 (HMA)', overlay:true, params:{period:55}, colors:[U(1)], series:[{key:'s', type:'line', name:'HMA'}], width:2, title:p => `헐 ${p.period}`,
    calc:(c, p) => { const P = Math.max(2, Math.round(+p.period)), cl = c.map(b => b.close), wma = (v, q) => v.map((_, i) => { if(i < q - 1) return null; let s = 0, w = 0; for(let j = 0; j < q; j++){ const x = v[i - j]; if(x == null) return null; s += x * (q - j); w += q - j } return s / w });
      const a = wma(cl, Math.max(1, Math.round(P / 2))), b = wma(cl, P), h = wma(a.map((x, i) => x == null || b[i] == null ? null : 2 * x - b[i]), Math.max(1, Math.round(Math.sqrt(P)))), sig = zeros(c.length), up = i => h[i] != null && h[i - 2] != null ? h[i] > h[i - 2] : null;
      for(let i = 3; i < c.length; i++){ const x = up(i), y = up(i - 1); if(x != null && y != null && x !== y) sig[i] = x ? 1 : -1 }
      return { s: line(c, h, i => up(i) === false ? D(1) : U(1)), _sig: sig } } },
  ALPHA:{ label:'알파트렌드', overlay:true, params:{period:14, mult:1}, colors:[U(1), 'rgba(141,149,165,.8)'], series:[{key:'a', type:'line', name:'알파트렌드'}, {key:'b', type:'line', name:'2봉 전 값'}], width:2, fill:SH(), title:p => `알파트렌드 ${p.period}`,
    calc:(c, p) => { const P = Math.max(2, Math.round(+p.period)), n = c.length, tr = trueRange(c), A = sma(tr, P), tp = c.map(b => (b.high + b.low + b.close) / 3), at = new Array(n).fill(null), sig = zeros(n);
      for(let i = P; i < n; i++){ let pos = 0, neg = 0; for(let j = i - P + 1; j <= i; j++){ const d = tp[j] - tp[j - 1]; if(d > 0) pos += tp[j] * c[j].volume; else if(d < 0) neg += tp[j] * c[j].volume } const mfi = neg ? 100 - 100 / (1 + pos / neg) : 100;
        const upT = c[i].low - A[i] * +p.mult, dnT = c[i].high + A[i] * +p.mult, pv = at[i - 1] ?? (mfi >= 50 ? upT : dnT); at[i] = mfi >= 50 ? Math.max(upT, pv) : Math.min(dnT, pv);
        if(at[i - 3] != null){ const x = at[i] > at[i - 2], y = at[i - 1] > at[i - 3], xe = at[i] < at[i - 2], ye = at[i - 1] < at[i - 3]; if(x && !y) sig[i] = 1; else if(xe && !ye) sig[i] = -1 } }
      /* 같은 방향 신호가 연달아 나오면 첫 번째만 써요 */
      let lastS = 0; for(let i = 0; i < n; i++){ if(sig[i]){ if(sig[i] === lastS) sig[i] = 0; else lastS = sig[i] } }
      return { a: line(c, at, i => at[i - 2] != null && at[i] < at[i - 2] ? D(1) : U(1)), b: line(c, at.map((_, i) => at[i - 2] ?? null)), _sh:{ marks: marksFrom(c, sig) }, _sig: sig } } },
  SQZ:{ label:'스퀴즈 모멘텀', overlay:false, params:{period:20, mult:2, kmult:1.5}, colors:[U(1)], series:[{key:'h', type:'hist', name:'모멘텀'}], fill:SH(), title:p => `스퀴즈 ${p.period}`,
    calc:(c, p) => { const L = Math.max(2, Math.round(+p.period)), n = c.length, cl = c.map(b => b.close), m = sma(cl, L), tr = trueRange(c), rg = sma(tr, L), val = new Array(n).fill(null), on = new Array(n).fill(null), sig = zeros(n), d = new Array(n).fill(null);
      for(let i = L - 1; i < n; i++){ let s = 0; for(let j = i - L + 1; j <= i; j++) s += (cl[j] - m[i]) ** 2; const sd = Math.sqrt(s / L);
        on[i] = (m[i] - +p.mult * sd > m[i] - +p.kmult * rg[i]) && (m[i] + +p.mult * sd < m[i] + +p.kmult * rg[i]); d[i] = cl[i] - ((hiN(c, i, L) + loN(c, i, L)) / 2 + m[i]) / 2 }
      /* 선형회귀의 끝점 값 */
      for(let i = 2 * L - 2; i < n; i++){ let sx = 0, sy = 0, sxy = 0, sxx = 0; for(let k = 0; k < L; k++){ const y = d[i - L + 1 + k]; sx += k; sy += y; sxy += k * y; sxx += k * k } const b = (L * sxy - sx * sy) / (L * sxx - sx * sx), a = (sy - b * sx) / L; val[i] = a + b * (L - 1);
        if(on[i - 1] && on[i] === false && val[i] != null) sig[i] = val[i] > 0 ? 1 : -1 }
      return { h: line(c, val, i => { const up = val[i - 1] == null || val[i] > val[i - 1]; return val[i] >= 0 ? (up ? U(.95) : U(.4)) : (up ? D(.4) : D(.95)) }), _sh:{ dots: c.map((b, i) => on[i] == null ? null : { time:b.time, p:0, col: on[i] ? '#f0a33b' : 'rgba(141,149,165,.55)' }).filter(Boolean) }, _sig: sig } } },
  WT:{ label:'웨이브트렌드', overlay:false, params:{n1:10, n2:21}, colors:['#2ec4b6', '#f0616d'], series:[{key:'a', type:'line', name:'WT1'}, {key:'b', type:'line', name:'WT2'}], levels:[60, 53, 0, -53, -60], title:p => `WT ${p.n1} ${p.n2}`,
    calc:(c, p) => { const ap = c.map(b => (b.high + b.low + b.close) / 3), esa = ema(ap, +p.n1), dd = ema(ap.map((x, i) => esa[i] == null ? null : Math.abs(x - esa[i])), +p.n1), ci = ap.map((x, i) => dd[i] ? (x - esa[i]) / (0.015 * dd[i]) : null), w1 = ema(ci, +p.n2), n = c.length, w2 = new Array(n).fill(null), sig = zeros(n);
      for(let i = 3; i < n; i++){ if(w1[i - 3] == null) continue; w2[i] = (w1[i] + w1[i - 1] + w1[i - 2] + w1[i - 3]) / 4; if(w2[i - 1] == null) continue;
        if(w1[i - 1] <= w2[i - 1] && w1[i] > w2[i] && w1[i] < -53) sig[i] = 1; else if(w1[i - 1] >= w2[i - 1] && w1[i] < w2[i] && w1[i] > 53) sig[i] = -1 }
      return { a: line(c, w1), b: line(c, w2), _sig: sig } } },
};

const META2 = {
  SMC:['ICT·스마트머니', '스윙 고점·저점을 종가로 뚫은 자리를 BOS(추세 이어짐)와 CHoCH(추세 바뀜)로 표시'], FVG:['ICT·스마트머니', '세 봉 사이에 거래 없이 지나간 빈 구간. 메워지면 흐려져요'],
  OB:['ICT·스마트머니', '구조를 깬 움직임이 시작된 봉의 가격대. 되돌아올 때 반응하기 쉬운 자리'], LIQ:['ICT·스마트머니', '같은 고점·저점과 안 건드린 고저점(손절이 몰린 곳), 찍고 돌아온 스윕 표시'],
  KZ:['ICT·스마트머니', '아시아·런던·뉴욕 킬존 시간대와 그 구간의 고가·저가 (1시간봉 이하)'], PDHL:['ICT·스마트머니', '어제와 지난주의 고가·저가 선'],
  VWAPB:['단타', '하루 VWAP과 표준편차 띠. 띠 끝에서 되돌림, 가운데선에서 방향을 봐요'], ORB:['단타', '하루 첫 N분의 고가·저가 범위와 그 돌파 (30분봉 이하)'],
  RVOL:['단타', '지금 거래량 ÷ 평소 거래량. 2 이상이면 평소의 두 배'], SCALP:['단타', 'EMA 교차를 VWAP 위아래와 RSI 50으로 걸러 낸 매수·매도 화살표'], CPAT:['단타', '망치형·유성형·장악형·샛별형·저녁별형 캔들을 찾아 봉에 이름을 찍어요'],
  UT:['커뮤니티 인기', 'ATR만큼 떨어져 따라가는 손절선과 매수·매도 신호'], HALF:['커뮤니티 인기', '잔 흔들림을 걸러 낸 추세선과 전환 화살표'], SSL:['커뮤니티 인기', '고가 평균과 저가 평균 두 선이 자리를 바꾸면 추세 전환'],
  CE:['커뮤니티 인기', '최근 최고·최저에서 ATR 3배 떨어진 추적 손절선'], RF:['커뮤니티 인기', '작은 움직임을 걸러 내고 큰 방향만 따라가는 선'], HULL:['커뮤니티 인기', '반응이 빠른 헐 이동평균. 기울기에 따라 색이 바뀌어요'],
  ALPHA:['커뮤니티 인기', 'ATR 띠와 자금 흐름(MFI)을 합친 추세선'], SQZ:['커뮤니티 인기', '변동성이 눌렸다 풀리는 순간과 그 방향'], WT:['커뮤니티 인기', '과열·침체 구간에서 두 선이 엇갈리는 자리']
};
Object.assign(PARAM_LABEL, { tr:'앞 추세를 보는 이동평균 기간', ham:'망치형 · 유성형', eng:'장악형', star:'샛별형 · 저녁별형', len:'고점·저점 판단 봉 수', min:'최소 크기', tol:'같은 높이 허용 폭 (ATR 배)', days:'며칠 치', hour:'하루 시작 시각 (한국 시간)', amp:'민감도 (작을수록 빠름)', kmult:'켈트너 배수', n1:'채널 기간', n2:'평균 기간' });
Object.entries(NEW).forEach(([k, d]) => { DEFS[k] = d; d.cat = META2[k][0]; d.desc = META2[k][1]; LC.IND.META[k] = META2[k] });

/* ───────── 보는 법: 색 뜻 · 신호 · 맞는 분봉 ───────── */
const UP = 'u', DN = 'd';   /* 'u' = 내 차트의 오름 색, 'd' = 내림 색으로 보여 줘요 */
const GUIDE = {
  SMC:{ tf:'15분~4시간에서 가장 깔끔해요. 1~5분은 선이 너무 많이 생겨요. 큰 분봉에서 방향을 보고 작은 분봉에서 들어가는 식으로 써요.', col:[[UP, '실선 BOS: 오르는 추세가 고점을 또 넘었어요 (추세 이어짐)'], [DN, '실선 BOS: 내리는 추세가 저점을 또 깼어요'], ['#8d95a5', '점선 CHoCH: 추세가 반대로 바뀐 첫 신호 (색은 새 방향)'], ['#8d95a5', '회색 선: 최근 고점과 저점의 한가운데. 위는 비싼 쪽, 아래는 싼 쪽']], sig:'CHoCH가 나온 뒤 같은 방향 BOS가 이어지면 추세가 바뀐 것으로 봐요. CHoCH 하나만으로는 속임이 많아요.', by:'ICT(Inner Circle Trader)와 스마트머니 개념의 일반적인 정의' },
  FVG:{ tf:'5분~1시간. 큰 분봉의 갭일수록 잘 지켜져요. 1분봉은 갭이 너무 많아 최소 크기를 0.5 이상으로 올려 쓰세요.', col:[[UP, '상승 갭: 급하게 올라 비어 있는 구간. 되돌아오면 받쳐 주기 쉬워요'], [DN, '하락 갭: 급하게 내려 비어 있는 구간. 되돌아오면 눌리기 쉬워요'], ['#8d95a5', '흐린 상자: 이미 다 메워진 갭 (힘이 빠진 자리)']], sig:'추세 방향과 같은 색 갭으로 되돌아올 때가 진입 후보예요. 갭을 종가로 완전히 뚫으면 그 갭은 끝난 거예요.', by:'ICT의 Fair Value Gap' },
  OB:{ tf:'15분~4시간. 작은 분봉에서는 금방 깨져요.', col:[[UP, '매수 OB: 고점을 뚫는 상승이 시작된 봉. 다시 내려오면 지지 후보'], [DN, '매도 OB: 저점을 깨는 하락이 시작된 봉. 다시 올라오면 저항 후보'], ['#8d95a5', '흐린 상자: 종가로 뚫려서 무효가 된 블록']], sig:'상자에 처음 되돌아올 때가 가장 믿을 만하고, 여러 번 건드릴수록 약해져요. 손절은 상자 반대쪽 끝 바로 밖에 둬요.', by:'ICT의 Order Block' },
  LIQ:{ tf:'5분~1시간. 스윕은 런던·뉴욕 장 시작 무렵에 잘 나와요.', col:[[DN, '위 유동성 · 같은 고점: 그 위에 숏 손절과 돌파 매수가 몰려 있어요'], [UP, '아래 유동성 · 같은 저점: 그 아래에 롱 손절이 몰려 있어요'], ['#8d95a5', '"스윕" 화살표: 선을 찍고 종가는 다시 안쪽으로 돌아온 봉']], sig:'가격은 유동성 쪽으로 끌려가는 경향이 있어요. 위 유동성을 스윕한 뒤 내림 화살표가 나오면 숏, 아래를 스윕하면 롱 후보예요. 스윕 뒤 CHoCH까지 확인하면 더 안전해요.', by:'ICT의 Liquidity 개념' },
  KZ:{ tf:'1분~1시간에서만 보여요.', col:[['#b38cff', '아시아 (뉴욕 20~24시, 한국 오전 9시~오후 1시 무렵): 보통 좁게 움직여요'], ['#f0b90b', '런던 (뉴욕 02~05시, 한국 오후 3~7시 무렵): 아시아 고저를 자주 건드려요'], ['#2ec4b6', '뉴욕 (뉴욕 07~10시, 한국 밤 8시~새벽 0시 무렵): 하루 중 가장 크게 움직여요']], sig:'상자는 그 시간대의 고가와 저가예요. 런던이 아시아 상자의 한쪽을 스윕하고 반대로 가는 흐름이 흔해요. 서머타임에는 한국 시간이 1시간 당겨져요.', by:'ICT의 Kill Zone' },
  PDHL:{ tf:'일봉보다 작은 분봉이면 어디서나 보여요.', col:[[DN, '전일 · 전주 고가: 저항이자 위쪽 유동성'], [UP, '전일 · 전주 저가: 지지이자 아래쪽 유동성'], ['#8d95a5', '굵은 선이 전주, 가는 선이 전일이에요']], sig:'하루의 시작은 한국 시간 오전 9시예요. 이 선을 찍고 돌아오는지, 종가로 넘기는지를 봐요.', by:'널리 쓰는 기준선' },
  VWAPB:{ tf:'1분~15분 단타용. 하루마다 새로 시작해서 1시간봉 이상에서는 의미가 적어요.', col:[['#e05bd6', '진한 선: VWAP (오늘의 평균 매수 단가)'], ['rgba(224,91,214,.6)', '안쪽 띠 ±1σ: 보통의 움직임 범위'], ['rgba(224,91,214,.35)', '바깥 띠 ±2σ: 많이 벗어난 자리 (되돌림 후보)']], sig:'가격이 VWAP 위면 매수 쪽이 유리해요. 추세장에서는 ±1σ가 눌림 자리, 횡보장에서는 ±2σ가 되돌림 자리예요.', by:'VWAP 표준편차 밴드 (널리 쓰는 방식)' },
  ORB:{ tf:'1분~15분. 범위 시간은 기본 30분, 하루 시작은 한국 오전 9시예요 (설정에서 바꿔요).', col:[['#8d95a5', '회색 상자: 하루 첫 N분의 고가~저가 범위'], [UP, '범위 고가 선과 "돌파" 화살표'], [DN, '범위 저가 선과 "이탈" 화살표']], sig:'종가로 범위를 벗어난 첫 봉에 화살표가 찍혀요. 거래량이 같이 늘어야 믿을 만하고, 손절은 보통 범위 한가운데나 반대쪽 끝에 둬요.', by:'Opening Range Breakout (널리 쓰는 방식)' },
  RVOL:{ tf:'전 분봉. 단타에서는 1~5분봉으로 봐요.', col:[['#8b9bff', '진한 막대: 평소의 2배 이상 (큰 손이 들어온 봉)'], ['rgba(139,155,255,.5)', '연한 막대: 평소 이상'], ['rgba(141,149,165,.5)', '회색 막대: 평소보다 적음']], sig:'돌파가 진짜인지 볼 때 써요. 돌파 봉의 값이 2 이상이면 믿을 만하고, 1 아래면 속임일 때가 많아요.', by:'Relative Volume (널리 쓰는 방식)' },
  CPAT:{ tf:'15분 이상. 작은 분봉일수록 자주 뜨고 덜 믿을 만해요.', col:[[UP, '아래 화살표 "망치": 내리던 중 아래꼬리가 몸통의 2배 이상인 봉 (최근 5봉 저점)'], [DN, '위 화살표 "유성": 오르던 중 위꼬리가 몸통의 2배 이상인 봉 (최근 5봉 고점)'], [UP, '"장악": 앞 봉 몸통을 통째로 덮는 반대 색 봉'], [UP, '"샛별" · "저녁별": 큰 봉, 작은 봉, 반대 방향 큰 봉 세 개']], sig:'모양 하나만으로는 약해요. 지지·저항 자리나 큰 분봉 방향과 겹칠 때만 참고해요. 봉이 끝나기 전에는 표시가 생겼다 사라질 수 있어요.', by:'널리 알려진 캔들 패턴 정의 (우호 구현)' },
  SCALP:{ tf:'1분~5분. 횡보장에서는 신호가 잦고 잘 안 맞아요.', col:[['#f0b90b', '노란 선: 빠른 EMA'], ['#5b9cf6', '파란 선: 느린 EMA'], [UP, '"매수" 화살표: 빠른 선이 위로 교차 + 가격이 VWAP 위 + RSI 50 위'], [DN, '"매도" 화살표: 그 반대']], sig:'세 조건이 모두 맞을 때만 화살표가 떠요. 손절은 직전 저점(고점)이나 느린 EMA 밖에 둬요.', by:'우호 기본 조합 (일반적인 단타 필터)' },
  UT:{ tf:'15분~4시간. 작은 분봉에서는 배수를 2~3으로 올려 쓰는 사람이 많아요.', col:[[UP, '선이 가격 아래: 상승 중. 이 선이 추적 손절가'], [DN, '선이 가격 위: 하락 중'], ['#8d95a5', '화살표: 종가가 선을 넘어 방향이 바뀐 봉']], sig:'화살표 방향으로 들어가고 선을 손절로 써요. 횡보에서는 화살표가 연달아 나와 손실이 쌓여요.', by:'UT Bot Alerts (QuantNomad 공개 스크립트, 원안 HPotter)' },
  HALF:{ tf:'15분~4시간.', col:[[UP, '상승 추세 구간'], [DN, '하락 추세 구간'], ['#8d95a5', '화살표: 추세가 바뀐 봉']], sig:'색이 바뀌는 봉이 신호예요. 계단처럼 평평하게 가다가 바뀌어서 잔 흔들림에 덜 속아요.', by:'HalfTrend (everget 공개 스크립트)' },
  SSL:{ tf:'15분 이상.', col:[[UP, '위에 있는 선'], [DN, '아래에 있는 선'], ['#8d95a5', '화살표: 두 선이 자리를 바꾼 봉']], sig:'오름 색 선이 위로 올라오면 상승, 내림 색 선이 위로 올라오면 하락 전환이에요. 두 선 사이는 지지·저항 띠로 봐요.', by:'SSL Channel (ErwinBeckers 공개 스크립트)' },
  CE:{ tf:'1시간~일봉. 추세를 오래 들고 갈 때 써요.', col:[[UP, '롱 손절선 (가격 아래)'], [DN, '숏 손절선 (가격 위)'], ['#8d95a5', '화살표: 손절선이 반대로 넘어간 봉']], sig:'들고 있는 포지션을 언제 정리할지 정하는 선이에요. 종가가 선을 넘으면 정리하고 반대 방향을 봐요.', by:'Chandelier Exit (Chuck LeBeau 고안, everget 공개 스크립트)' },
  RF:{ tf:'5분~1시간. 원작 설정이 5분봉 기준이에요.', col:[[UP, '선이 오르는 중'], [DN, '선이 내리는 중'], ['#8d95a5', '회색: 방향 없음']], sig:'가격이 선 위에 있고 선이 오르면 매수, 반대면 매도 화살표가 떠요.', by:'Range Filter (guikroth 공개 스크립트, 원안 DonovanWall)' },
  HULL:{ tf:'15분 이상. 기간 55가 기본이고, 단타는 20 안팎으로 줄여 써요.', col:[[UP, '기울기 위쪽: 상승'], [DN, '기울기 아래쪽: 하락']], sig:'색이 바뀌는 자리가 전환 신호예요. 일반 이동평균보다 빨리 꺾이는 대신 속임도 조금 더 있어요.', by:'Hull Suite (InSilico 공개 스크립트, Alan Hull의 HMA)' },
  ALPHA:{ tf:'15분~4시간.', col:[[UP, '굵은 선이 오름 색: 상승'], [DN, '굵은 선이 내림 색: 하락'], ['#8d95a5', '가는 회색 선: 2봉 전 값 (교차 확인용)']], sig:'굵은 선이 회색 선을 위로 넘으면 매수, 아래로 넘으면 매도 화살표가 떠요. 횡보에서는 선이 평평해져서 신호가 줄어요.', by:'AlphaTrend (KivancOzbilgic 공개 스크립트)' },
  SQZ:{ tf:'15분~일봉. 스퀴즈가 길수록 풀릴 때 크게 움직여요.', col:[['#f0a33b', '가운데 주황 점: 스퀴즈 중 (변동성이 눌려 있음, 기다리는 구간)'], ['#8d95a5', '가운데 회색 점: 스퀴즈가 풀림'], [UP, '오름 색 막대: 위쪽 힘. 진하면 세지는 중, 연하면 약해지는 중'], [DN, '내림 색 막대: 아래쪽 힘. 진하면 세지는 중, 연하면 약해지는 중']], sig:'주황 점이 회색으로 바뀌는 첫 봉에서 막대 방향으로 들어가요. 막대 색이 연해지면 힘이 빠지는 것이라 정리를 생각해요.', by:'Squeeze Momentum (LazyBear 공개 스크립트, John Carter의 TTM Squeeze)' },
  WT:{ tf:'15분~4시간.', col:[['#2ec4b6', '청록 선 WT1: 빠른 선'], ['#f0616d', '빨간 선 WT2: 느린 선'], ['#8d95a5', '±53, ±60 선: 과열·침체 기준']], sig:'-53 아래에서 빠른 선이 느린 선을 위로 넘으면 매수, +53 위에서 아래로 넘으면 매도 후보예요. 가운데에서 엇갈리는 건 무시해요.', by:'WaveTrend Oscillator (LazyBear 공개 스크립트)' },
  /* 원래 있던 지표들 */
  VOL:{ tf:'전 분봉.', col:[[UP, '오른 봉의 거래량'], [DN, '내린 봉의 거래량']] }, VOLMA:{ tf:'전 분봉.' }, VWAP:{ tf:'1분~15분. 하루마다 새로 시작해요.' }, OBV:{ tf:'15분 이상.' }, CMF:{ tf:'15분 이상.' }, MFI:{ tf:'5분~4시간.' },
  MA:{ tf:'전 분봉. 기간이 길수록 큰 분봉에 맞아요.' }, MAS:{ tf:'전 분봉. 7·25·99가 기본이에요.' }, RIBBON:{ tf:'15분 이상.' },
  ST:{ tf:'15분~4시간. 1~5분은 자주 뒤집혀요.', col:[[UP, '선이 가격 아래: 상승 (선이 손절 기준)'], [DN, '선이 가격 위: 하락']] },
  VWT:{ tf:'5분~4시간.', col:[['#00ffbb', '초록: 상승 추세'], ['#ff1744', '빨강: 하락 추세'], ['#8d95a5', '띠: 평소 움직임 범위. 밖으로 나가면 과열']] },
  VP:{ tf:'전 분봉. 보이는 범위가 아니라 최근 N개 봉 기준이에요.', col:[['#ffd400', '노란 줄 POC: 가장 많이 거래된 가격'], ['#8d95a5', '진한 막대: 거래의 대부분이 일어난 가치 영역']] },
  ICHI:{ tf:'1시간~일봉. 원래 일봉용이에요.' }, EW:{ tf:'1시간~일봉. 작은 분봉은 파동이 자주 다시 그려져요.', col:[[UP, '상승 5파 (1~5)와 이어지는 조정 a·b·c'], [DN, '하락 5파'], ['#8d95a5', '회색 점선: 마지막 파동의 되돌림 자리 (0.5, 0.618 등)']] },
  PSAR:{ tf:'15분 이상.', col:[['#f0b90b', '점이 가격 아래: 상승, 위: 하락']] }, ADX:{ tf:'15분 이상.', col:[['#f0b90b', 'ADX: 추세의 세기 (25 위면 추세장)'], [UP, '+DI: 오르는 힘'], [DN, '−DI: 내리는 힘']] }, AROON:{ tf:'15분 이상.' }, PIVOT:{ tf:'1분~1시간. 하루마다 새로 계산해요.' },
  RSI:{ tf:'전 분봉. 5분~4시간에서 가장 많이 써요.' }, STOCH:{ tf:'5분~4시간.' }, STOCHRSI:{ tf:'5분~4시간. 민감해서 큰 분봉과 같이 봐요.' }, MACD:{ tf:'15분~일봉.' }, CCI:{ tf:'15분 이상.' }, WR:{ tf:'5분~4시간.' }, ROC:{ tf:'15분 이상.' }, MOM:{ tf:'15분 이상.' }, AO:{ tf:'15분 이상.' }, TRIX:{ tf:'1시간 이상.' },
  BB:{ tf:'전 분봉.' }, KC:{ tf:'전 분봉.' }, DC:{ tf:'15분 이상.' }, ENV:{ tf:'15분 이상.' }, ATR:{ tf:'전 분봉. 손절 폭을 정할 때 써요.' }, BBW:{ tf:'15분 이상.' }, BBP:{ tf:'5분 이상.' }, HV:{ tf:'1시간~일봉.' }, CHOP:{ tf:'15분 이상.' },
  CVD:{ tf:'1분~15분. 이 탭을 연 뒤의 체결만 쌓여요.' }, DELTA:{ tf:'1분~15분.' },
  OI:{ tf:'5분~4시간. 거래소가 5분 단위로 줘요.' }, LSR:{ tf:'5분~4시간.' }, TOPLSR:{ tf:'5분~4시간.' }, TAKER:{ tf:'5분~4시간.' }, FUND:{ tf:'1시간~일봉. 8시간마다 한 번 정해져요.' }
};
LC.IND.GUIDE = GUIDE;

/* 신호가 있는 지표는 백테스트 전략으로도 올려요 (내 차트 봉으로 직접 시험) */
if(LC.bt) Object.entries(NEW).forEach(([k, d]) => { if(!GUIDE[k] || !GUIDE[k].sig || ['SMC','FVG','LIQ','ORB','SCALP','UT','HALF','SSL','CE','RF','HULL','ALPHA','SQZ','WT'].indexOf(k) < 0) return;
  LC.bt.STRATS['i_' + k] = { name:'지표: ' + d.label, ind:k, desc: d.desc + ' · 신호가 난 다음 봉 시가에 들어가요.', params: Object.entries(d.params).filter(([, x]) => typeof x === 'number').map(([p, x]) => [p, PARAM_LABEL[p] || p, x]),
    sig:(c, p) => { const r = d.calc(c, { ...d.params, ...p }, {}); return r._sig || zeros(c.length) } } });

/* 신호가 있는 지표는 알림도 걸 수 있어요 (마감된 봉 기준). 지표 이름 옆 ⋯ → 알림 켜기 */
const AMSG = { SMC:['구조가 상승으로 바뀌었어요 (CHoCH)', '구조가 하락으로 바뀌었어요 (CHoCH)'], FVG:['상승 갭(FVG)이 생겼어요', '하락 갭(FVG)이 생겼어요'], LIQ:['아래 유동성을 스윕하고 돌아왔어요', '위 유동성을 스윕하고 돌아왔어요'], ORB:['시가 범위를 위로 돌파했어요', '시가 범위를 아래로 이탈했어요'], SQZ:['스퀴즈가 풀렸어요 · 위쪽 힘', '스퀴즈가 풀렸어요 · 아래쪽 힘'], WT:['침체 구간에서 위로 교차했어요', '과열 구간에서 아래로 교차했어요'], HULL:['헐 이동평균이 위로 꺾였어요', '헐 이동평균이 아래로 꺾였어요'] };
Object.entries(NEW).forEach(([k, d]) => { if(d.alert) return; const probe = (() => { try{ return '_sig' in d.calc([], d.params, {}) }catch(e){ return ['SMC','FVG','LIQ','ORB','SCALP','UT','HALF','SSL','CE','RF','HULL','ALPHA','SQZ','WT'].includes(k) } })(); if(!probe) return;
  d.alert = (r, p, c) => { const s = r._sig, i = c.length - 2; if(!s || i < 0 || !s[i]) return null; const up = s[i] > 0, m = AMSG[k]; return { t: c[i].time, up, msg: m ? m[up ? 0 : 1] : d.label + (up ? ' 매수 신호가 떴어요' : ' 매도 신호가 떴어요') } } });

/* 묶음과 뜻 검색 */
if(LC.indPick){ const P = (name, desc, ks) => LC.indPick.PRESETS.push({ name, desc, builtin:true, inds: ks.map(key => ({ key })) });
  P('ICT 기본', '구조(BOS·CHoCH), 갭, 오더블록, 유동성을 한 번에 봐요. 15분~1시간봉에 맞아요.', ['VOL', 'SMC', 'FVG', 'OB', 'LIQ']);
  P('ICT 시간대', '킬존 시간대와 전일·전주 고저, 유동성 스윕. 5~15분봉에 맞아요.', ['KZ', 'PDHL', 'LIQ']);
  P('단타 신호', 'VWAP 밴드와 단타 화살표, 상대 거래량. 1~5분봉에 맞아요.', ['VWAPB', 'SCALP', 'RVOL']);
  P('추세 추종 (커뮤니티)', 'UT 봇으로 방향과 손절, 스퀴즈로 터지는 순간을 봐요. 15분~4시간봉에 맞아요.', ['VOL', 'UT', 'SQZ']);
  Object.assign(LC.indPick.TAGS, { ict:['SMC','FVG','OB','LIQ','KZ','PDHL'], smc:['SMC','FVG','OB','LIQ'], '스마트머니':['SMC','FVG','OB','LIQ','KZ','PDHL'], '구조':['SMC'], '갭':['FVG'], '유동성':['LIQ','PDHL'], '스윕':['LIQ'], '세션':['KZ'], '킬존':['KZ'],
    '단타':['VWAPB','ORB','RVOL','SCALP','VWAP'], '스캘핑':['VWAPB','ORB','RVOL','SCALP'], '돌파':['ORB','DC','SQZ','RVOL'], '손절':['UT','CE','ST','ATR'], '신호':['SCALP','UT','HALF','SSL','RF','ALPHA','SQZ','WT'], '매수':['SCALP','UT','HALF','SSL','RF','ALPHA'], '커뮤니티':['UT','HALF','SSL','CE','RF','HULL','ALPHA','SQZ','WT'], '트뷰':['UT','HALF','SSL','CE','RF','HULL','ALPHA','SQZ','WT'], lazybear:['SQZ','WT'], '엘리어트':['EW'], '파동':['EW','WT'] }) }

/* 보는 법 창: 지표 창과 차트의 지표 이름 옆 ? 에서 열어요 */
LC.indGuide = (k, ind) => { const d = DEFS[k], g = GUIDE[k] || {}, e = LC.esc; if(!d) return;
  const sw = c => `<i style="background:${c === 'u' ? U(1) : c === 'd' ? D(1) : c}"></i>`;
  const auto = () => d.series.filter(s => s.name !== '').map((s, i) => [ind ? ind.style.plots[i].color : (d.colors || [])[i] || '#8d95a5', s.name || d.label]);
  const cols = g.col || (d.series.length > 1 ? auto() : null), bt = LC.bt && LC.bt.STRATS['i_' + k];
  LC.modal('보는 법 · ' + d.label, `<div class="ig"><p class="ig-d">${e(d.desc || '')}</p>
    ${cols ? `<h5>색과 선의 뜻</h5><ul class="ig-c">${cols.map(([c, t]) => `<li>${sw(c)}<span>${e(t)}</span></li>`).join('')}</ul>` : ''}
    ${g.sig || (LC.indPick && LC.indPick.HELP && LC.indPick.HELP[k]) ? `<h5>신호 읽는 법</h5><p>${e(g.sig || LC.indPick.HELP[k])}</p>` : ''}
    ${g.tf ? `<h5>맞는 분봉</h5><p>${e(g.tf)}</p>` : ''}
    <h5>알아 둘 점</h5><p>지표는 지난 가격으로 계산한 참고 자료예요. 한 가지만 보고 들어가기보다 방향(큰 분봉), 자리(지지·저항), 신호 세 가지가 겹칠 때가 더 좋아요.${bt ? ' 이 지표의 신호는 백테스트로 내 차트에서 바로 시험해 볼 수 있어요.' : ''}</p>
    ${g.by ? `<p class="ig-by">바탕: ${e(g.by)}. 공개된 계산 방법을 보고 우호에서 새로 만든 것이라 원작과 값이 조금 다를 수 있어요.</p>` : ''}
    ${bt ? `<div class="row-end"><button class="btn pri" id="igBt">이 신호 백테스트 해 보기</button></div>` : ''}</div>`, (mb, close) => { const b = mb.querySelector('#igBt'); if(b) b.onclick = () => { close && close(); document.querySelectorAll('.modal-bg').forEach(x => x.remove()); LC.store.set('btCfg', { ...LC.bt.cfg(), s:'i_' + k, p:{} }); LC.bt.open() } }, 'mid') };
})();

;
/* js/ind3.js */
/* 내 지표: 직접 만든 파인 스크립트 두 개를 규칙 그대로 옮긴 것.
   ① 엘리어트 페이드 v2.2 (1시간봉 전용, A 셋업)  ② 추세 돌파 v5 = 매매 관리 (일봉 · 12시간봉 전용)
   색은 원본과 같아요: 주황 = 진입, 초록 = 익절, 빨강 = 손절. 금액은 "위험 설정"(계좌 · 한 번에 잃을 %)을 써요. */
(() => {
const { DEFS, PARAM_LABEL, sma, ema, rsiCalc } = LC.IND, store = LC.store;
const OR = '#ff9800', GR = '#00e676', RD = '#ff5252', AQ = '#26c6da', WH = '#e9ecf2', GY = '#8d95a5';
const trueRange = c => c.map((b, i) => i === 0 ? b.high - b.low : Math.max(b.high - b.low, Math.abs(b.high - c[i - 1].close), Math.abs(b.low - c[i - 1].close)));
const R1 = () => { const r = store.get('riskCfg', {}); return r.acct && r.pct ? r.acct * r.pct / 100 : null };
const money = x => (x >= 0 ? '+' : '−') + '$' + (Math.abs(x) >= 100 ? Math.abs(x).toFixed(0) : Math.abs(x).toFixed(2));
const rTxt = x => (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(2) + 'R';
const amt = (r, R) => R ? money(r * R) : rTxt(r);
const px = (x, v) => LC.fmtN ? LC.fmtN(x, v && v.prec != null ? v.prec : LC.autoPrec(x)) : String(x);
/* BTC 봉 (선물)을 따로 받아 둬요: 페이드는 1시간봉 30일 수익률, 돌파는 일봉 100일 평균에 써요. 10분마다 새로 */
const BTC = {};
const btc = (tf, v) => { const d = BTC[tf]; if(!d || (Date.now() - d.t > 6e5 && !d.busy)){ BTC[tf] = { t: Date.now(), m: d ? d.m : null, rows: d ? d.rows : null, busy: true };
    BTC[tf].pr = LC.getJSON(`${LC.EP.futures.rest}/klines?symbol=BTCUSDT&interval=${tf}&limit=1500`).then(r => { const rows = r.map(k => [Math.floor(k[0] / 1000), +k[4]]); BTC[tf] = { t: Date.now(), rows, m: new Map(rows) }; if(v && !v.dead && v.updateInds) v.updateInds(true) }).catch(() => { BTC[tf].busy = false }) }
  return BTC[tf] && BTC[tf].rows ? BTC[tf] : null };
/* ATR 지그재그: 확정된 스윙만 기록해요 (미래를 보지 않아요) */
const zigzag = (c, atr, m) => { const ps = []; let d = 0, e = null, eb = 0;
  return { ps, step(i){ const b = c[i], th = atr[i] == null ? NaN : atr[i] * m; let np = false; if(e == null){ e = b.high; eb = i }
      if(d >= 0){ if(b.high >= e){ e = b.high; eb = i } else if(e - b.low > th){ ps.push({ p: e, b: eb, hi: true, cb: i }); np = true; d = -1; e = b.low; eb = i } }
      else { if(b.low <= e){ e = b.low; eb = i } else if(b.high - e > th){ ps.push({ p: e, b: eb, hi: false, cb: i }); np = true; d = 1; e = b.high; eb = i } }
      return np } } };
const zsc = (x, lo, hi, mu, sd) => x == null || !isFinite(x) ? 0 : (Math.max(lo, Math.min(hi, x)) - mu) / sd;
/* P(P0 이탈) 모델 계수 두 묶음: 0 = "2022까지 학습" (원본 기본값), 1 = "전 기간 학습" */
const COEF = [
  { z:[[0.23777, 0.98984, 0.65279, 0.19446], [0, 1, 0.60978, 0.48788], [3.29787, 16.97482, 7.46173, 2.84813], [0.30616, 6.66165, 1.47682, 1.15305], [41.31528, 85.45831, 65.24248, 8.73599], [45.86479, 76.95699, 60.65306, 6.2007], [-0.10035, 0.88426, 0.36132, 0.15952], [0.39456, 4.49558, 1.2181, 0.68993]],
    I:[0.1332, 0.1273, 0.0915, -0.08, 0.0058, -0.1145, 0.3128, -0.0496, -0.1115], A:[0.2442, -0.5662, 0.0172, -0.1689, -0.0519, -0.04, 0.1887, 0.0759, 0.027], F:[-0.3773, 0.439, -0.1087, 0.2489, 0.0461, 0.1545, -0.5015, -0.0263, 0.0846] },
  { z:[[0.2274, 0.98981, 0.65419, 0.19866], [0, 1, 0.60769, 0.4883], [3.28668, 17.20681, 7.38727, 2.84098], [0.30612, 6.69216, 1.46919, 1.14187], [41.60127, 85.8543, 65.22528, 8.84081], [44.88075, 77.05647, 60.51228, 6.43897], [-0.0938, 0.86512, 0.35901, 0.16404], [0.35768, 4.60231, 1.20988, 0.69604]],
    I:[0.096, 0.111, 0.0674, -0.1176, -0.0174, -0.0756, 0.3315, 0.0044, -0.1089], A:[0.2857, -0.5328, -0.0062, -0.0869, -0.0349, -0.0776, 0.1884, 0.0161, 0.0059], F:[-0.3817, 0.4218, -0.0612, 0.2045, 0.0523, 0.1533, -0.5199, -0.0205, 0.103] } ];
const pFail = (set, f) => { const K = COEF[set ? 1 : 0], z = f.map((x, i) => zsc(x, ...K.z[i])), lin = k => Math.exp(k[0] + z.reduce((s, x, i) => s + k[i + 1] * x, 0)), eI = lin(K.I), eA = lin(K.A), eF = lin(K.F); return 100 * eF / (eI + eA + eF) };
/* 한 분봉(1시간 또는 4시간)에서 "P2 확정 신호"를 봉마다 계산하는 틀. m = 지그재그 ATR 배수 */
const sigEngine = (c, m, set) => { const cl = c.map(b => b.close), atr = sma(trueRange(c), 14), vol = c.map(b => b.volume), av500 = sma(vol, 500), av50 = sma(vol, 50), rsi = rsiCalc(cl, 14);
  const e12 = ema(cl, 12), e26 = ema(cl, 26), mac = cl.map((_, i) => e12[i] == null || e26[i] == null ? null : e12[i] - e26[i]), sg = ema(mac, 9), mh = mac.map((x, i) => x == null || sg[i] == null ? null : x - sg[i]);
  const zA = zigzag(c, atr, m), zM = zigzag(c, atr, m * 2.5);
  return { atr, zA, step(i){ const nA = zA.step(i); zM.step(i); const ps = zA.ps; if(!(nA && ps.length >= 4)) return null;
      const qm = ps[ps.length - 4], q0 = ps[ps.length - 3], q1 = ps[ps.length - 2], q2 = ps[ps.length - 1], s = q2.hi ? -1 : 1, leg1 = (q1.p - q0.p) * s; if(!(leg1 > 0)) return null;
      const r2 = (q1.p - q2.p) * s / leg1; if(!(r2 < 1)) return null; const atr1 = atr[q1.b], prevL = (q0.p - qm.p) * -s; let m1 = -1e10, vs = 0, vn = 0, na = false; for(let k = q0.b; k <= q1.b; k++){ if(mh[k] == null) na = true; else m1 = Math.max(m1, mh[k] * s); vs += vol[k]; vn++ }
      const avg = av500[q1.b] ?? av50[q1.b], v1 = vn && avg ? vs / vn / avg : null, mp = zM.ps, mDir = mp.length ? (mp[mp.length - 1].hi ? -1 : 1) : 0, dv = r => r == null ? null : s > 0 ? r : 100 - r;
      const pf = pFail(set, [r2, s === mDir ? 1 : 0, atr1 ? leg1 / atr1 : null, prevL > 0 ? leg1 / prevL : null, dv(rsi[q1.b]), dv(rsi[i]), atr1 && !na ? m1 / atr1 : null, v1]);
      return { i, pf, P0: q0.p, P1: q1.p, P2: q2.p, D: -s, atr: atr[i], C: c[i].close, r2, b0: q0.b, b1: q1.b, b2: q2.b } } } };
/* 4시간봉: 차트의 1시간봉을 네 개씩 묶어 만들고, 그보다 앞쪽은 따로 받아 둔 4시간봉으로 채워요 (스윙이 자리 잡을 만큼 과거가 필요해서) */
const H4 = {};
const h4hist = v => { const ep = v && v.sym && LC.EP[v.market]; if(!ep || !ep.rest) return null; const k = v.market + '|' + v.sym, d = H4[k]; if(d) return d.rows || null; H4[k] = {};
  LC.getJSON(`${ep.rest}/klines?symbol=${v.sym}&interval=4h&limit=1500`).then(r => { H4[k] = { rows: r.map(x => ({ time: Math.floor(x[0] / 1000), open: +x[1], high: +x[2], low: +x[3], close: +x[4], volume: +x[5] })) }; if(!v.dead && v.updateInds) v.updateInds(true) }).catch(() => { H4[k] = { rows: [] } }); return null };
const build4h = (c, hist) => { const a = []; let g = null; for(const b of c){ const T = Math.floor(b.time / 14400) * 14400; if(!g || g.time !== T){ if(!g && b.time !== T) continue; g = { time: T, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume }; a.push(g) } else { g.high = Math.max(g.high, b.high); g.low = Math.min(g.low, b.low); g.close = b.close; g.volume += b.volume } }
  return hist && a.length ? [...hist.filter(x => x.time < a[0].time), ...a] : a };
const better = (a, b, d) => a == null ? b : b == null ? a : d > 0 ? Math.max(a, b) : Math.min(a, b);
const SH = { kind:'shapes', key:'_sh', color:GR, color2:RD };

/* ───────── ① 엘리어트 페이드 v2.2 ───────── */
function fade(c, p, st, v){
  const n = c.length, sig = new Array(n).fill(0); if(n < 3) return { x: [], _sh:{}, _sig: sig };
  if(c[1].time - c[0].time !== 3600) return { x: [], _sh:{ panel:[['엘리어트 페이드', '1시간봉 전용이에요', RD], ['할 일', '차트를 1시간(1H)으로 바꿔 주세요', WH]] }, _sig: sig };
  const th = +p.th, limK = +p.lim, wait = Math.round(+p.wait), f1 = +p.tp1 / 100, f2 = +p.tp2 / 100, f3 = Math.max(0, 1 - f1 - f2), useF = +p.filt !== 0, useA = +p.useA !== 0, useB = +p.useB !== 0, trail = +p.lastOpt !== 0, useHtf = +p.tpSrc !== 0, set = +p.coef !== 0 ? 1 : 0, trailK = +p.trailK;
  const E = sigEngine(c, 4, set), atr = E.atr, atrp = sma(c.map(b => (b.high - b.low) / b.close), 720).map(x => x == null ? null : x * 100);
  const B = btc('1h', v), bR = i => { if(!B) return 0; const a = B.m.get(c[i].time), b = i >= 720 ? B.m.get(c[i - 720].time) : null; return a && b ? (a / b - 1) * 100 : 0 };
  /* 4시간봉 쪽 (B 신호와 4H 스윙 목표): 봉마다 "그 봉이 마감한 뒤의 상태"를 적어 두고, 1시간봉에서는 마감한 4시간봉 것만 써요 */
  const need4 = useB || useHtf, h4 = need4 ? build4h(c, h4hist(v)) : [], sig4 = [], piv4 = []; let E4 = null;
  if(need4 && h4.length){ E4 = sigEngine(h4, 3, set); let cur = null; for(let j = 0; j < h4.length; j++){ const s = E4.step(j); if(s) cur = s; sig4.push(cur); piv4.push(E4.zA.ps.length) } }
  let jp = 0, last4 = -1, prevB; const hPiv = () => last4 < 0 ? [] : E4.zA.ps.slice(Math.max(0, piv4[last4] - 8), piv4[last4]).map(x => x.p);
  const tpLv = (p0, p1, d, a) => { const lg = Math.abs(p1 - p0); let x2 = null, x3 = null; if(useHtf){ const cs = hPiv().filter(x => (x - p0) * d > 0.5 * a).map(x => x * d).sort((x, y) => x - y); if(cs.length) x2 = cs[0] * d; if(cs.length > 1) x3 = cs[1] * d }
    const t2 = x2 != null ? x2 : p0 + (+p.ext2) * lg * d, t3 = useHtf ? (x3 != null ? x3 : t2 + Math.max(+p.ext3 - +p.ext2, 0.1) * lg * d) : p0 + (+p.ext3) * lg * d; return [t2, t3] };
  const zL = zigzag(c, atr, 3); let lastSH = null, lastSL = null, bw = null;   /* 1시간봉 작은 스윙 (B 스프링 판정용) */
  let pend = null, pos = null; const trades = [], ev = {}, marks = [], texts = [];
  /* 수수료: 진입 금액 기준 왕복 %를 R로 바꿔 거래마다 빼요 (원본 전략의 수수료 0.05% × 2와 같은 크기) */
  const feeP = Math.max(0, +p.fee || 0);
  const closeTr = (i, why) => { const fr = feeP / 100 * pos.ent / pos.risk, net = pos.real - fr; trades.push({ ...pos, i1: i, why, fee: fr, net }); texts.push({ time: c[i].time, price: pos.dir > 0 ? c[i].high : c[i].low, text: rTxt(net), col: net >= 0 ? GR : RD, up: pos.dir > 0 }); pos = null };
  const part = (x, f) => { pos.real += f * (x - pos.ent) * pos.dir / pos.risk; pos.rem -= f };
  for(let i = 0; i < n; i++){ const b = c[i];
    /* 1) 걸어 둔 주문과 보유 포지션을 이 봉에서 처리 (같은 봉에 손절과 익절이 모두 닿으면 손절 먼저로 봐요) */
    if(pos && i >= pos.bar){ const d = pos.dir, adv = d > 0 ? b.low : b.high, fav = d > 0 ? b.high : b.low;
      if((adv - pos.cur) * d <= 0){ const x = d > 0 ? Math.min(b.open, pos.cur) : Math.max(b.open, pos.cur); part(x, pos.rem); closeTr(i, pos.stage === 0 ? '손절' : pos.stage === 1 ? '본절' : trail ? '추적 손절' : 'TP1 손절') }
      else { if(pos.stage === 0 && (fav - pos.t1) * d >= 0){ part(pos.t1, f1); pos.stage = 1; ev[i] = { up: d > 0, msg: `TP1 익절 · 손절을 ${px(pos.ent, v)} (본절)로 옮기세요` } }
        if(pos.stage === 1 && (fav - pos.t2) * d >= 0){ part(pos.t2, f2); pos.stage = 2; ev[i] = { up: d > 0, msg: `TP2 익절 · 손절을 ${px(pos.t1, v)} (TP1)로 옮기세요${trail ? ' · 이후 ATR 추적' : ''}` } }
        if(pos.stage === 2 && !trail && (fav - pos.t3) * d >= 0){ part(pos.t3, pos.rem); closeTr(i, 'TP3') } } }
    else if(pend){ const d = pend.dir, adv = d > 0 ? b.low : b.high, fav = d > 0 ? b.high : b.low, ent = d > 0 ? Math.min(b.open, pend.lim) : Math.max(b.open, pend.lim);
      if((adv - pend.lim) * d <= 0 && (ent - pend.P1) * d <= 0) pend = null;   /* 갭으로 손절 너머에서 열리면 체결로 보지 않아요 */
      else if((adv - pend.lim) * d <= 0){ pos = { ...pend, kind: 'A', ent, risk: Math.abs(pend.lim - pend.P1), cur: pend.P1, stage: 0, rem: 1, real: 0, bar: i, best: null }; pend = null; sig[i] = d;
        marks.push({ time: b.time, price: d > 0 ? b.low : b.high, d, text: d > 0 ? '롱' : '숏' });
        if((adv - pos.cur) * d <= 0){ part(pos.cur, pos.rem); closeTr(i, '손절') } }
      else if(i >= pend.exp || (fav - pend.P0) * d >= 0) pend = null }
    const flat = !pos;   /* 원본의 flat: 이 봉 계산을 시작할 때 포지션이 없는지 */
    /* 2) 스윙·4시간봉 상태 갱신 */
    const pSH = lastSH, pSL = lastSL; if(zL.step(i)){ const lp = zL.ps[zL.ps.length - 1]; if(lp.hi) lastSH = lp.p; else lastSL = lp.p }
    let newB = null; if(E4){ const T = Math.floor(b.time / 14400) * 14400; while(jp < h4.length && h4[jp].time < T) jp++; last4 = jp - 1; const s4 = last4 >= 0 ? sig4[last4] : null; if(prevB !== undefined && s4 && s4 !== prevB) newB = s4; prevB = s4 }
    /* 3) A: 새 P2 확정 → 조건이 맞으면 지정가 */
    const g = E.step(i);
    if(g && useA && g.pf >= th && flat && !pend && atr[i] != null && (!useF || (bR(i) * g.D > -(+p.btc) && atrp[i] != null && atrp[i] > +p.vol && g.r2 <= +p.r2))){ const D = g.D, C = g.C, P0 = g.P0, P1 = g.P1, lim = C - limK * atr[i] * D;
      if((C - P1) * D > 0 && (P0 - C) * D > 0 && (P1 - lim) * D < 0){ const [t2, t3] = tpLv(P0, P1, D, atr[i]);
        ev[i] = { up: D > 0, msg: `${D > 0 ? '롱' : '숏'} 지정가 ${px(lim, v)} · 손절 ${px(P1, v)} · TP1 ${px(P0, v)} · ${wait}시간 안에 체결 안 되면 취소` };
        /* 신호 봉이 이미 P0에 닿았으면 원본처럼 바로 취소 */
        if(!(((D > 0 ? b.high : b.low) - P0) * D >= 0) && wait > 0) pend = { dir: D, lim, exp: i + wait, P0, P1, P2: g.P2, b0: g.b0, b1: g.b1, b2: g.b2, t1: P0, t2, t3, sigBar: i, pf: g.pf, trailW: trailK * atr[i], max: Math.round(+p.maxA) } } }
    /* 4) B: 4시간봉 P2 확정 뒤, 1시간봉에서 스윕 → 스프링이 나오면 종가 진입 */
    if(useB && newB && newB.pf >= +p.thB) bw = { end: i + Math.round(+p.sprWin), d: newB.D, Q0: newB.P0, Q1: newB.P1, Q2: newB.P2, A4: newB.atr, inn: false, swOn: false, swUsed: false, swJ: null, swX: null };
    if(bw){ const d = bw.d, adv = d > 0 ? b.low : b.high, fav = d > 0 ? b.high : b.low; let stop = false;
      if(i >= bw.end || (adv - bw.Q1) * d <= 0) stop = true;
      if(!stop && !bw.inn){ if((fav - bw.Q0) * d > 0) stop = true; else if((adv - bw.Q2) * d <= 0) bw.inn = true }
      if(!stop && bw.inn){ const ref = d < 0 ? pSH : pSL;
        if(!bw.swUsed && ref != null && (ref - bw.Q2) * d <= 0 && (ref - bw.Q1) * d > 0 && (adv - ref) * d < 0 && (b.close - ref) * d > 0){ bw.swUsed = true; bw.swOn = true; bw.swJ = i; bw.swX = adv }
        else if(bw.swOn){ if((adv - bw.swX) * d < 0) bw.swX = adv; const hiRef = d > 0 ? pSH : pSL;
          if(i > bw.swJ && hiRef != null && (b.close - hiRef) * d > 0){ const stp = bw.swX - 0.1 * atr[i] * d, ok = (b.close - stp) * d > 0 && (bw.Q0 - b.close) * d > 0 && i > 0 && atrp[i - 1] != null && atrp[i - 1] <= +p.volMaxB;
            if(ok && flat && !pend){ const [t2, t3] = tpLv(bw.Q0, bw.Q1, d, bw.A4);
              pos = { kind: 'B', dir: d, ent: b.close, risk: Math.abs(b.close - stp), P0: bw.Q0, P1: stp, cur: stp, t1: bw.Q0, t2, t3, stage: 0, rem: 1, real: 0, bar: i + 1, sigBar: i, best: null, trailW: trailK * bw.A4, max: Math.round(+p.maxB) }; sig[i] = d;
              marks.push({ time: b.time, price: d > 0 ? b.low : b.high, d, text: d > 0 ? 'B 롱' : 'B 숏' }); ev[i] = { up: d > 0, msg: `B 스프링 ${d > 0 ? '롱' : '숏'} 종가 진입 ${px(b.close, v)} · 손절 ${px(stp, v)} · TP1 ${px(bw.Q0, v)}` } }
            stop = true }
          else if(i - bw.swJ > Math.round(+p.sprWait)) stop = true } }
      if(stop) bw = null }
    /* 5) 봉 마감: 손절 옮기기, ATR 추적, 시간 청산 */
    if(pos && i >= pos.bar){ const d = pos.dir; if(pos.stage >= 1) pos.cur = better(pos.cur, pos.ent, d); if(pos.stage >= 2) pos.cur = better(pos.cur, pos.t1, d);
      if(pos.stage >= 2 && trail){ pos.best = better(pos.best, d > 0 ? b.high : b.low, d); pos.cur = better(pos.cur, pos.best - pos.trailW * d, d) }
      if(i - pos.bar >= pos.max){ part(b.close, pos.rem); closeTr(i, '시간 청산') } } }
  /* 6) 화면: 지금 대기·보유 중인 것만 박스와 가격표로, 지난 거래는 화살표와 결과(R)로 */
  const act = pos || pend, R = R1(), boxes = [], lines = [], segs = [], last = n - 1, volOk = atrp[last] != null && atrp[last] > +p.vol, br = bR(last), panel = [];
  const done = trades.length, win = trades.filter(t => t.net > 0).length, sum = trades.reduce((a, t) => a + t.net, 0);
  if(act){ const d = act.dir, eP = pos ? pos.ent : pend.lim, sP = pos ? pos.cur : pend.P1, risk = pos ? pos.risk : Math.abs(eP - act.P1), stage = pos ? pos.stage : 0, remF = stage === 0 ? 1 : stage === 1 ? 1 - f1 : f3, per = x => (x - eP) * d / risk, t0 = c[pos ? Math.min(pos.bar, last) : pend.sigBar].time, far = trail && stage >= 2 ? act.t2 : act.t3;
    boxes.push({ t1: t0, t2: null, hi: Math.max(eP, far), lo: Math.min(eP, far), col: GR, a: .12 }, { t1: t0, t2: null, hi: Math.max(eP, sP), lo: Math.min(eP, sP), col: (sP - eP) * d > 0 ? '#26a69a' : RD, a: .16 });
    /* 본절로 올린 뒤에는 진입가와 손절이 같은 줄이라 글자를 하나만 써요 */
    lines.push({ t1: t0, t2: null, p: eP, col: OR, w: 2.2, label: sP === eP ? '' : `${d > 0 ? '▲ 롱' : '▼ 숏'} ${pos ? '진입' : '대기'} ${px(eP, v)}` }, { t1: t0, t2: null, p: sP, col: RD, w: 2.2, label: `${stage === 0 ? '손절' : (sP - eP) * d > 0 ? (trail && stage >= 2 ? '추적 손절' : '손절 (이익 확정)') : '손절 = 진입가 (본절)'} ${px(sP, v)}  ${amt(per(sP) * remF, R)}` });
    if(stage < 1) lines.push({ t1: t0, t2: null, p: act.t1, col: GR, w: 2.2, label: `TP1 ${Math.round(f1 * 100)}% 익절 ${px(act.t1, v)}  ${amt(per(act.t1) * f1, R)}` });
    if(stage < 2) lines.push({ t1: t0, t2: null, p: act.t2, col: GR, w: 1.6, label: `TP2 ${Math.round(f2 * 100)}% 익절 ${px(act.t2, v)}  ${amt(per(act.t2) * f2, R)}` });
    if(!(trail && stage >= 2)) lines.push({ t1: t0, t2: null, p: act.t3, col: GR, w: 1.6, a: trail ? .45 : .85, label: trail ? `TP3 (참고) ${px(act.t3, v)}` : `TP3 나머지 ${Math.round(f3 * 100)}% ${px(act.t3, v)}  ${amt(per(act.t3) * f3, R)}` });
    if(act.b0 != null){ segs.push({ t1: c[act.b0].time, p1: act.P0, t2: c[act.b1].time, p2: act.P1, col: GY, w: 2 }, { t1: c[act.b1].time, p1: act.P1, t2: c[act.b2].time, p2: act.P2, col: GY, w: 2 });
      [['P0', act.b0, act.P0, d > 0], ['P1', act.b1, act.P1, d < 0], ['P2', act.b2, act.P2, d > 0]].forEach(([t, bi, pr, up]) => texts.push({ time: c[bi].time, price: pr, text: t, col: WH, up, bg: 'rgba(90,98,115,.9)' })) }
    const dirT = (act.kind === 'B' ? 'B ' : '') + (d > 0 ? '롱' : '숏'), todo = pos ? (stage === 0 ? `${dirT} 보유 중 · 손절·TP 주문 유지` : stage === 1 ? `TP1 익절 완료 · 손절을 ${px(sP, v)} (본절)로` : `TP2 익절 완료 · 손절을 ${px(sP, v)}${trail ? '로 따라가며 보유' : ' (TP1)로'}`) : `${dirT} 지정가 ${px(eP, v)}에 주문 걸기`;
    panel.push(['지금 할 일', todo, pos ? '#ffd54f' : OR], ['진입가', px(eP, v), OR], ['손절', `${px(sP, v)}  (${amt(per(sP) * remF, R)})`, RD], [`TP1 ${Math.round(f1 * 100)}%`, stage >= 1 ? '완료' : `${px(act.t1, v)}  (${amt(per(act.t1) * f1, R)})`, GR], [`TP2 ${Math.round(f2 * 100)}%`, stage >= 2 ? '완료' : `${px(act.t2, v)}  (${amt(per(act.t2) * f2, R)})`, GR],
      [trail ? `나머지 ${Math.round(f3 * 100)}%` : `TP3 ${Math.round(f3 * 100)}%`, trail ? `TP2 뒤 ATR×${trailK} 추적` : `${px(act.t3, v)}  (${amt(per(act.t3) * f3, R)})`, GR]);
    if(R) panel.push(['주문 수량', `${(R / risk).toPrecision(4)} 개  (위험 $${R.toFixed(2)})`, WH]) }
  else panel.push(['지금 할 일', useF && !volOk ? '진입 금지 · 코인이 너무 조용해요' : '할 일 없음 · 신호 대기', GY]);
  const why = !volOk ? ` (변동성 ${atrp[last] == null ? '봉 부족' : atrp[last].toFixed(2) + '%'})` : ` (BTC 30일 ${br.toFixed(1)}%)`, lOk = !useF || (br > -(+p.btc) && volOk), sOk = !useF || (br < +p.btc && volOk);
  if(useA) panel.push(['롱 신호', lOk ? '받음' : '안 받음' + why, lOk ? GR : RD], ['숏 신호', sOk ? '받음' : '안 받음' + why, sOk ? GR : RD]);
  if(useB) panel.push(['B 스프링', bw ? `${bw.d > 0 ? '롱' : '숏'} 감시 중 · ${!bw.inn ? 'P2 자리로 되돌아오길 기다림' : !bw.swOn ? '스윕 기다림' : '스프링(반대편 돌파 마감) 기다림'}` : '4시간봉 신호 기다림', bw ? '#ffd54f' : GY]);
  if(useHtf || trail) panel.push(['기준', `TP2·3 = ${useHtf ? '4H 스윙' : '파동 확장'} · 나머지 = ${trail ? 'ATR 추적' : 'TP3 익절'}`, AQ]);
  panel.push([`불러온 ${n.toLocaleString('en-US')}봉 기준`, done ? `${done}거래 · 이긴 거래 ${win} · 합계 ${rTxt(sum)}${feeP ? ' (수수료 뺌)' : ''}` : n < 760 ? '봉이 모자라요. 위의 "과거 더 보기"를 눌러 주세요' : '끝난 거래 없음', GY]);
  if(!R) panel.push(['금액으로 보기', 'Ctrl+K → 위험 설정에 계좌를 넣어요', GY]);
  if(+p.mini) panel.length = 1;
  const e = ev[n - 2], cl = c[last].close;
  /* 스캐너가 읽는 요약: 지금 대기·보유 중인 것과, 롱·숏을 받을 수 있는 상황인지 */
  const _st = { act: act ? { hold: !!pos, kind: act.kind || 'A', dir: act.dir, eP: pos ? pos.ent : pend.lim, sP: pos ? pos.cur : pend.P1, t1: act.t1, t2: act.t2, t3: act.t3, stage: pos ? pos.stage : 0, id: c[pos ? pos.sigBar ?? pos.bar : pend.sigBar].time,
      left: pend ? pend.exp - last : null, bars: pos ? last - pos.bar : 0, pnl: pos ? pos.real + pos.rem * (cl - pos.ent) * pos.dir / pos.risk : null, risk: pos ? pos.risk : Math.abs(pend.lim - pend.P1) } : null, lOk, sOk, volOk, bL: br > -(+p.btc), bS: br < +p.btc, br, atrp: atrp[last], close: cl, done, sum, watchB: !!bw };
  return { x: [], _sh:{ boxes, lines, segs, marks: marks.slice(-60), texts: texts.slice(-70), panel }, _sig: sig, _ev: e ? { t: c[n - 2].time, ...e } : null, _trades: trades, _st };
}

/* ───────── ② 추세 돌파 v5 · 매매 관리 (롱 전용) ─────────
   v5: 1차 익절 5R · 2차 목표 10R, 하락장에 나온 돌파는 아예 건너뛰고 계속 기다림, 손절 폭 등급, 눌림 진입 계획(선택) */
function trend(c, p, st, v){
  const n = c.length, sig = new Array(n).fill(0); if(n < 3) return { h: [], l: [], _sh:{}, _sig: sig }; const int = c[1].time - c[0].time;
  if(int !== 86400 && int !== 43200) return { h: [], l: [], _sh:{ panel:[['추세 돌파', '일봉 · 12시간봉 전용이에요', RD], ['할 일', '차트를 1D 또는 12H로 바꿔 주세요', WH]] }, _sig: sig };
  const N = Math.round(+p.n), X = Math.round(+p.x), K = +p.atrK, a = sma(trueRange(c), 20), tp1R = +p.tp1r, tp1P = +p.tp1p / 100, tp2R = +p.tp2r, tp2P = (+p.tp2p || 0) / 100, mv2 = +p.mv2 > 0, useReg = +p.reg !== 0, maN = Math.round(+p.maN), feeP = Math.max(0, +p.fee || 0);
  /* BTC가 100일 평균선 아래면 새 진입은 쉬어요 (일봉 기준) */
  const B = useReg ? btc('1d', v) : null, up = {}; if(B){ const cs = B.rows.map(r => r[1]); let s = 0; B.rows.forEach((r, i) => { s += cs[i]; if(i >= maN) s -= cs[i - maN]; if(i >= maN - 1) up[Math.floor(r[0] / 86400)] = cs[i] > s / maN }) }
  const mOk = i => { if(!useReg) return true; const x = up[Math.floor(c[i].time / 86400) - (int === 43200 && c[i].time % 86400 === 0 && i < n - 1 ? 1 : 0)]; return x == null ? true : x };
  const H = new Array(n).fill(null), L = new Array(n).fill(null); let S = 0, e = null, sp = null, rk = null, rem = 1, real = 0, tk = 0, eBar = 0; const skip = false, trades = [], marks = [], texts = [], segs = [], ev = {}, pbBoxes = [], pbLines = [];
  const showPb = +p.pb !== 0, pbK = +p.pbK || 1, pbDays = Math.max(1, Math.round(+p.pbDays || 7)), pbTpR = +p.pbTpR || 3, YL = '#ffd54f'; let pbE = null, pbS = null, pbT = null, pbBar = -1, pbFilled = false, pbDone = false, grade = '';
  const gradeOf = w => w < 8 ? '좁음 ★' : w < 12 ? '보통' : w < 16 ? '넓음' : '매우 넓음 (건너뛰기 고려)';
  for(let i = 0; i < n; i++){ const b = c[i]; if(i >= N){ let m = -Infinity; for(let k = i - N; k < i; k++) m = Math.max(m, c[k].high); H[i] = m } if(i >= X){ let m = Infinity; for(let k = i - X; k < i; k++) m = Math.min(m, c[k].low); L[i] = m }
    if(S === 1){ e = b.open; sp = e - rk; S = 2; rem = 1; real = 0; tk = 0; eBar = i; if(!skip){ sig[i - 1] = 1; marks.push({ time: b.time, price: b.low, d: 1, text: '진입' }) } }
    if(S === 2){ let ex = null, kind = 0;
      if(b.low <= sp){ ex = Math.min(sp, b.open); kind = 1 }
      else { if(tk === 0 && b.high >= e + tp1R * rk){ const p1 = Math.max(e + tp1R * rk, b.open), f = Math.min(tp1P, rem); real += f * (p1 - e) / rk; rem -= f; tk = 1; if(+p.be !== 0) sp = Math.max(sp, e); if(!skip){ ev[i] = { up: true, msg: `1차 익절 ${Math.round(tp1P * 100)}%${+p.be !== 0 ? ' · 손절을 본절로' : ''}` }; texts.push({ time: b.time, price: b.high, text: '1차 익절', col: AQ, up: true }) } }
        if(tk === 1 && b.high >= e + tp2R * rk){ const p2 = Math.max(e + tp2R * rk, b.open), f = Math.min(tp2P, rem); real += f * (p2 - e) / rk; rem -= f; tk = 2; if(mv2) sp = Math.max(sp, e + tp1R * rk);
          if(!skip){ ev[i] = { up: true, msg: `2차 목표 도달${tp2P > 0 ? ` · ${Math.round(tp2P * 100)}% 익절` : ''}${mv2 ? ' · 손절을 1차 익절가로' : ''}` }; texts.push({ time: b.time, price: b.high, text: tp2P > 0 ? '2차 익절' : '2차 목표', col: AQ, up: true }) } }
        if(rem <= 0.0001){ ex = b.close; kind = 3 } else if(L[i] != null && b.close < L[i]){ ex = b.close; kind = 2 } }
      if(kind){ real += rem * (ex - e) / rk; S = 0; if(!skip){ const net = real - feeP / 100 * e / rk; trades.push({ i0: eBar, i1: i, e, real, kind, net }); ev[i] = { up: false, msg: `${kind === 1 ? (net >= 0 ? '본절·이익 보전 정리' : '손절') : kind === 3 ? '익절로 전량 정리' : '추세 끝 청산'} · 보유 ${i - eBar + 1}봉${tk ? ` · 중간 익절 ${tk}회` : ''} · 최종 ${rTxt(net)}${feeP ? ' (수수료 뺌)' : ''}` };
          texts.push({ time: b.time, price: b.high, text: `${kind === 1 ? (net >= 0 ? '정리' : '손절') : kind === 3 ? '익절' : '청산'} ${rTxt(net)}`, col: net >= 0 ? GR : RD, up: true });
          segs.push({ t1: c[eBar].time, p1: e, t2: b.time, p2: e, col: WH, w: 1, a: .6 }) } } }
    else if(S === 0 && H[i] != null && b.close > H[i] && a[i] != null && mOk(i)){ S = 1; rk = K * a[i]; const wP = rk / b.close * 100; grade = gradeOf(wP);
      texts.push({ time: b.time, price: b.high, text: wP < 8 ? '돌파 ★' : wP >= 16 ? '돌파 (폭 넓음)' : '돌파', col: wP >= 16 ? GY : GR, up: true });
      ev[i] = { up: true, msg: `돌파 신호 · 다음 봉 시가에 매수 · 예상 손절 ${px(b.close - rk, v)} (−${wP.toFixed(1)}%) · 손절 폭 ${grade}` };
      if(showPb){ pbE = H[i]; pbS = pbE - pbK * rk / K; pbT = pbE + pbTpR * (pbE - pbS); pbBar = i; pbFilled = false; pbDone = false; const t1 = b.time + int, t2 = b.time + int * pbDays;
        pbBoxes.push({ t1, t2, hi: pbE, lo: pbS, col: RD, a: .16 }, { t1, t2, hi: pbT, lo: pbE, col: GR, a: .1 }); pbLines.push({ t1, t2, p: pbE, col: YL, w: 1.6, dash: 1, label: `눌림 계획 ${px(pbE, v)}` }) } }
    /* 눌림 진입 계획 추적 (선택): 돌파선까지 다시 내려오면 체결, 그 뒤 손절·목표 중 먼저 닿는 쪽 */
    if(showPb && pbBar >= 0 && i > pbBar){ if(!pbFilled && i <= pbBar + pbDays && b.low <= pbE){ pbFilled = true; texts.push({ time: b.time, price: b.low, text: '눌림 체결', col: YL, up: false }) }
      if(pbFilled && !pbDone){ if(b.low <= pbS){ pbDone = true; texts.push({ time: b.time, price: b.low, text: '눌림 손절 −1R', col: RD, up: false }) } else if(b.high >= pbT){ pbDone = true; texts.push({ time: b.time, price: b.high, text: `눌림 목표 +${pbTpR}R`, col: AQ, up: true }) } } } }
  const last = n - 1, R = R1(), lines = [], boxes = [], panel = [], hold = S === 2 && !skip, mk = mOk(last), b = c[last], pick = arr => { const o = []; for(let i = 0; i < n; i++) if(arr[i] != null) o.push({ time: c[i].time, value: arr[i] }); return o };
  if(hold){ const t0 = c[eBar].time, pnl = real + rem * (b.close - e) / rk; boxes.push({ t1: t0, t2: null, hi: Math.max(e, b.close), lo: Math.min(e, b.close), col: b.close >= e ? GR : RD, a: .1 });
    lines.push({ t1: t0, t2: null, p: e, col: WH, w: 1.2, label: `진입 ${px(e, v)}` }, { t1: t0, t2: null, p: sp, col: RD, w: 2, label: `손절선 ${px(sp, v)}` });
    if(tk < 1) lines.push({ t1: t0, t2: null, p: e + tp1R * rk, col: AQ, w: 2, label: `1차 익절 ${px(e + tp1R * rk, v)} (${Math.round(tp1P * 100)}% 팔기)` }); if(tk < 2) lines.push({ t1: t0, t2: null, p: e + tp2R * rk, col: AQ, w: 1.2, a: .6, label: `2차 ${tp2P > 0 ? '익절' : '목표'} ${px(e + tp2R * rk, v)}${tp2P > 0 ? ` (${Math.round(tp2P * 100)}% 팔기)` : ''}` });
    panel.push(['보유 중', tk === 0 ? `하늘색 선에 닿으면 ${Math.round(tp1P * 100)}% 익절 · 빨간 선에 닿으면 손절` : '남은 물량은 빨간 선에 닿거나 주황 선 아래로 마감하면 정리', '#64b5f6'], ['지금 손익', amt(pnl, R), pnl >= 0 ? GR : RD], ['손절가', px(sp, v), RD]) }
  else if(S === 1 && !skip) panel.push(['매수 신호', '다음 봉이 시작할 때 매수 (봉 마감 후 확정)', GR], ['예상 손절가', `${px(b.close - rk, v)} 근처 (−${(rk / b.close * 100).toFixed(1)}%)`, RD], ['손절 폭 등급', grade, grade.startsWith('매우') ? GY : WH], ...(showPb && pbBar === last ? [['눌림 계획', `${px(pbE, v)} 지정가 · 손절 ${px(pbS, v)} · 목표 ${px(pbT, v)}`, YL]] : []), ...(R ? [['살 수량', `${(R / rk).toPrecision(4)} 개 (약 $${(R / rk * b.close).toFixed(0)}어치)`, WH]] : []));
  else if(S !== 0 && skip) panel.push(['쉬는 중', '신호가 났을 때 하락장이어서 이번 거래는 건너뛰어요', GY]);
  else if(!mk) panel.push(['하락장: 쉬기', 'BTC가 평균선 위로 올 때까지 새 진입 없음', RD]);
  else panel.push(['기다림', '종가가 돌파선(초록) 위로 마감하면 신호', GY]);
  panel.push(['시장', mk ? `상승장 (BTC가 ${maN}일 평균 위)` : `하락장 (BTC가 ${maN}일 평균 아래)`, mk ? GR : RD], ['한 번 손절', R ? `−$${R.toFixed(2)} (이게 1R)` : '1R · Ctrl+K → 위험 설정에 계좌를 넣으면 금액으로', WH]);
  const done = trades.length, win = trades.filter(t => t.net > 0).length, sum = trades.reduce((s, t) => s + t.net, 0); panel.push([`불러온 ${n.toLocaleString('en-US')}봉 기준`, done ? `${done}거래 · 이긴 거래 ${win} · 합계 ${rTxt(sum)}${feeP ? ' (수수료 뺌)' : ''}` : '끝난 거래 없음', GY]);
  if(+p.mini) panel.length = 1;
  const x = ev[n - 2]; return { h: pick(H), l: pick(L), _pb: { n: pbBoxes.length / 2, e: pbE, s: pbS, t: pbT, bar: pbBar, filled: pbFilled, done: pbDone }, _sh:{ boxes: pbBoxes.slice(-24).concat(boxes), lines: pbLines.slice(-12).concat(lines), segs, marks: marks.slice(-60), texts: texts.slice(-80), panel }, _sig: sig, _ev: x ? { t: c[n - 2].time, ...x } : null, _trades: trades,
    _st: { S, skip, e, sp, rk, rem, real, tk, close: b.close, hi: H[last], lo: L[last], mk, bars: S === 2 ? last - eBar : 0 } };
}

LC.IND.btcReady = tf => { btc(tf); const d = BTC[tf]; return d && d.rows ? Promise.resolve() : (d && d.pr ? d.pr.then(() => {}, () => {}) : Promise.resolve()) };
/* 지표 이름 옆 작은 버튼: 분봉이 안 맞으면 바꾸기, 과거 봉 더 불러오기, 상태판 접기 */
const myChips = (tf, tfName, also = []) => (ind, v) => { if(v.tf !== tf && !also.includes(v.tf)) return [{ k:'tf:' + tf, label: tfName + '으로 바꾸기', tip:'이 지표는 ' + tfName + (also.length ? '·12시간봉' : '') + ' 전용이에요', hot: true }];
  return [{ k:'more', label:'과거 더 보기', tip:'과거 봉을 수천 개 더 불러와 지난 거래를 더 많이 봐요' }, { k:'mini', label: +ind.params.mini ? '상태판 펴기' : '상태판 접기', tip:'상태판을 "지금 할 일" 한 줄만 남기거나 다시 펴요' }] };
const myChip = async (k, ind, v) => { if(k.startsWith('tf:')){ v.setTf(k.slice(3)); v.app.syncHeader && v.app.syncHeader(); return }
  if(k === 'mini'){ ind.params.mini = +ind.params.mini ? 0 : 1; v.computeInd(ind, true); v.renderLegendInds(); v.app.save(); return }
  if(k === 'more'){ if(v._moreBusy) return; v._moreBusy = true; LC.toast && LC.toast('과거 봉을 더 불러오는 중이에요…', '', 2500); try{ for(let i = 0; i < 2 && !v.noMore; i++) await v.loadMore() }catch(e){} v._moreBusy = false; v.chart.timeScale().scrollToRealTime(); LC.toast && LC.toast(`지금 ${v.candles.length.toLocaleString('en-US')}봉으로 다시 계산했어요`, '', 3000) } };
const evAlert = r => r && r._ev ? { t: r._ev.t, up: r._ev.up, msg: r._ev.msg } : null;
DEFS.EFADE = { label:'엘리어트 페이드 v2.2 (1시간봉)', overlay:true, params:{ useA:1, th:50, lim:0.5, wait:24, maxA:300, filt:1, btc:10, vol:1.11, r2:0.9, tp1:50, tp2:25, lastOpt:0, tpSrc:0, ext2:0.618, ext3:1, trailK:2, coef:0, fee:0.1, useB:0, thB:50, volMaxB:1.54, sprWin:120, sprWait:48, maxB:480, mini:0 }, colors:['rgba(0,0,0,0)'], series:[{ key:'x', type:'line', name:'' }], fill:SH, title:() => '엘리어트 페이드', calc: fade, alert: evAlert, minAll: 0,
  ui:{ bool:['useA', 'filt', 'useB'], sel:{ lastOpt:[[0, 'TP3에서 전량 익절'], [1, 'TP2 뒤 ATR 추적 손절']], tpSrc:[[0, '파동 확장'], [1, '4H 스윙 (HTF)']], coef:[[0, '2022까지 학습 (검증용)'], [1, '전 기간 학습']] },
    groups:[['A. 1시간봉 P0 페이드', ['useA', 'th', 'lim', 'wait', 'maxA']], ['A 상황 필터', ['filt', 'btc', 'vol', 'r2'], '끄면 아래 세 값은 쓰지 않아요'], ['청산 (TP 단계)', ['tp1', 'tp2', 'lastOpt', 'tpSrc', 'ext2', 'ext3', 'trailK']], ['B. 4시간봉 → 1시간봉 스프링', ['useB', 'thB', 'volMaxB', 'sprWin', 'sprWait', 'maxB'], '표본이 적어서 원본도 기본은 꺼 둔 셋업이에요'], ['모델 · 수수료', ['coef', 'fee']]], hide:['mini'] }, chips: myChips('1h', '1시간봉'), chip: myChip };
DEFS.TBREAK = { label:'① 매매 관리 · 추세 돌파 v5 (일봉 · 12시간봉)', overlay:true, params:{ n:20, x:10, atrK:2, reg:1, maN:100, tp1r:5, tp1p:33, be:1, tp2r:10, tp2p:0, mv2:0, pb:1, pbK:1, pbDays:7, pbTpR:3, fee:0.12, mini:0, ver:5 }, colors:[GR, OR], series:[{ key:'h', type:'line', name:'돌파선' }, { key:'l', type:'line', name:'청산선' }], width:2, fill:SH, title:p => `추세 돌파 ${p.n}/${p.x}`, calc: trend, alert: evAlert, minAll: 0,
  ui:{ bool:['reg', 'be', 'mv2', 'pb'], groups:[['규칙', ['n', 'x', 'atrK', 'reg', 'maN']], ['익절', ['tp1r', 'tp1p', 'be', 'tp2r', 'tp2p', 'mv2']], ['눌림 진입 (선택)', ['pb', 'pbK', 'pbDays', 'pbTpR'], '돌파선까지 다시 내려오면 사는 지정가 계획을 그려요. 참고용이고 상태판 손익에는 들어가지 않아요'], ['수수료', ['fee']]], hide:['mini', 'ver'] }, chips: myChips('1d', '일봉', ['12h']), chip: myChip };
const M = { EFADE:['내 지표', '1시간봉 파동 세 점(P0·P1·P2)에서 P0 쪽으로 되돌아가는 자리를 지정가로 잡고, TP1·TP2·TP3로 나눠 익절'], TBREAK:['내 지표', '종가가 최근 20봉 고점 위로 마감하면 다음 봉 시가 매수. 손절은 2×ATR, 1차 익절 5R, 종가가 10봉 저점 아래로 마감하면 청산'] };
Object.entries(M).forEach(([k, m]) => { DEFS[k].cat = m[0]; DEFS[k].desc = m[1]; LC.IND.META[k] = m });
Object.assign(PARAM_LABEL, { fee:'왕복 수수료 + 슬리피지 % (지난 거래 결과에서 빼요)', useA:'A 셋업 쓰기', th:'A 진입 기준 P(P0 이탈) ≥ %', lim:'지정가 거리 (ATR 배수)', wait:'지정가 대기 봉 수', maxA:'A 최대 보유 봉 수', filt:'상황 필터 쓰기',
  lastOpt:'나머지 물량', tpSrc:'TP2·TP3 위치', trailK:'추적 손절 ATR 배수', coef:'모델 계수',
  useB:'B 스프링 쓰기', thB:'B 진입 기준 P(P0 이탈) ≥ %', volMaxB:'B 변동성 필터: 30일 평균 봉폭 ≤ %', sprWin:'B 4H P2 확정 뒤 감시 봉 수', sprWait:'B 스윕 뒤 스프링 대기 봉 수', maxB:'B 최대 보유 봉 수', btc:'BTC 30일 역방향 한도 %', vol:'최소 30일 평균 봉폭 %', r2:'최대 되돌림 (1파 대비)', tp1:'TP1에서 익절할 %', tp2:'TP2에서 익절할 %', ext2:'TP2 = P0 너머 1파의 몇 배', ext3:'TP3 = P0 너머 1파의 몇 배',
  pb:'눌림 진입 계획 보기', pbK:'눌림 진입 손절 거리 (ATR 배수)', pbDays:'눌림을 기다리는 봉 수', pbTpR:'눌림 진입 목표 (손절 폭의 몇 배)',
  n:'돌파 기준 봉 수', x:'청산 기준 봉 수', atrK:'손절 거리 (ATR 배수)', reg:'BTC 하락장에는 새 진입 쉬기', maN:'하락장 판단: BTC 평균선 (일)', tp2p:'2차 목표 때 파는 % (0이면 참고선만)', mv2:'2차 목표 뒤 손절을 1차 익절가로', tp1r:'1차 익절 (손절 폭의 몇 배)', tp1p:'1차 익절 때 파는 %', be:'1차 익절 뒤 손절을 본절(진입가)로', tp2r:'2차 목표 (손절 폭의 몇 배)' });
Object.assign(LC.IND.GUIDE, {
  EFADE:{ tf:'1시간봉 전용이에요. 다른 분봉에서는 안내만 뜨고 계산하지 않아요. 알트코인용이고, 30일 평균을 쓰기 때문에 봉이 760개쯤은 불러와져 있어야 해요.',
    col:[[OR, '주황 = 진입가 (지정가 대기 또는 체결)'], [GR, '초록 = 익절 구간. TP1(P0) → TP2 → TP3 순서로 나눠 익절'], [RD, '빨강 = 손절. TP1 뒤에는 본절로, TP2 뒤에는 TP1로 올라가요'], [GY, '회색 선과 P0·P1·P2 = 지금 보는 파동 세 점'], [WH, '화살표와 +0.8R 같은 글자 = 지난 거래의 진입과 결과']],
    sig:'왼쪽 위 상태판의 "지금 할 일"만 따라가면 돼요. 새 신호가 뜨면 지정가를 걸고, 24봉 안에 체결이 안 되거나 체결 전에 P0에 닿으면 취소해요. 손절은 P1, TP1은 P0예요. 같은 봉에 손절과 익절이 모두 닿으면 손절로 계산해요.',
    by:'직접 만든 Elliott Fade v2.2. ⚙ 설정에서 B 스프링(기본 꺼짐), TP2·TP3를 4H 스윙으로, 나머지 물량 ATR 추적, 모델 계수(2022까지 / 전 기간), 수수료를 고를 수 있어요. 지난 거래 결과는 왕복 수수료 0.1%를 뺀 값이에요' },
  TBREAK:{ tf:'일봉(1D)과 12시간봉(12H) 전용이에요. 다른 분봉에서는 안내만 떠요.',
    col:[[GR, '초록 선 = 돌파선. 종가가 이 위로 마감하면 매수 신호'], [OR, '주황 선 = 청산선. 종가가 이 아래로 마감하면 정리'], [RD, '빨간 선 = 손절선. 닿으면 남은 물량 전부 정리'], [WH, '흰 선 = 내 진입 가격'], [AQ, '하늘색 선 = 익절선. 닿으면 일부 팔고 손절을 올려요'], [GR, '옅은 초록·빨강 상자 = 보유 중이고 수익·손실'], ['#ffd54f', '노란 점선 = 눌림 진입 계획 (지정가). 아래 빨간 상자는 손절까지, 위 초록 상자는 목표까지']],
    sig:'신호가 난 봉이 마감하면 다음 봉 시가에 매수해요. BTC가 100일 평균선 아래에서 나온 돌파는 건너뛰고 계속 기다려요. 1차 익절은 손절 폭의 5배, 2차 목표는 10배예요. "돌파 ★"는 손절 폭이 가격의 8% 미만인 좁은 자리, "돌파 (폭 넓음)"은 16% 이상인 자리예요. 원본에 적힌 과거 평균은 좁음 +1.6R, 보통(8~12%) +0.7R, 넓음(12~16%) +0.3R, 매우 넓음 −0.2R이에요. 노란 점선과 상자는 눌림 진입 계획(선택)으로, 돌파선까지 다시 내려오면 사는 지정가와 그 손절·목표예요. 원본 검증으로는 처음 보는 14코인에서 신호당 +0.57R로 기본 방식(+0.63R)과 비슷했고, 4건 중 1건은 돌파선에 닿지 않았어요.',
    by:'직접 만든 ① 매매 관리 (추세 돌파 v5). 34개 코인을 한눈에 보는 표와 동시 보유 제한은 오른쪽 "돌파" 창(추세 돌파 스캐너)에 있어요' } });
if(LC.bt) ['EFADE', 'TBREAK'].forEach(k => { const d = DEFS[k]; LC.bt.STRATS['i_' + k] = { name:'내 지표: ' + d.label, ind:k, desc:'신호(체결) 자리만 가져와요. 청산은 백테스트 창의 손절·목표 값으로 계산돼서 원래 규칙의 분할 익절과는 달라요. 원래 규칙대로의 결과는 차트 상태판의 "불러온 봉 기준"을 보세요.', params: [], sig:(c) => d.calc(c, d.params, {})._sig } });
if(LC.indPick){ LC.indPick.PRESETS.push({ name:'내 지표 · 엘리어트 페이드', desc:'1시간봉에서 켜세요. 상태판의 "지금 할 일"을 따라가요.', builtin:true, inds:[{ key:'VOL' }, { key:'EFADE' }] }, { name:'내 지표 · 추세 돌파', desc:'일봉이나 12시간봉에서 켜세요.', builtin:true, inds:[{ key:'VOL' }, { key:'TBREAK' }] });
  Object.assign(LC.indPick.TAGS, { '내 지표':['EFADE', 'TBREAK'], '페이드':['EFADE'], '엘리어트':['EW', 'EFADE'], '돌파':['TBREAK', 'ORB', 'DC', 'SQZ', 'RVOL'], '추세 돌파':['TBREAK'], '터틀':['TBREAK'] }) }
})();

;
/* js/ind4.js */
/* 내 지표 2차: 직접 만든 파인 스크립트 두 개를 규칙 그대로 옮긴 것.
   ③ 엘리엇 타점 표시기 v2.0 (EWS)  ④ ② 시장 상황판 (MKTB: 장세 · 세션 · 스윕 · 레인지)
   봉마다 원본과 같은 순서로 계산해요. 미결제약정(OI) 설명 줄은 과거 기록을 받을 수 없어서 뺐어요.
   라벨에 적힌 "과거 평균 R · 도달률" 숫자는 원본 스크립트에 적힌 값을 그대로 옮긴 것이고, 이 사이트에서 다시 계산한 값이 아니에요. */
(() => {
const { DEFS, PARAM_LABEL, sma } = LC.IND;
const CL = '#089981', CS = '#f23645', CF = '#2962ff', GY = '#8d95a5', OR = '#ff9800', WH = '#e9ecf2', GR = '#00e676', RD = '#ff5252', YL = '#ffd54f';
const SH = { kind:'shapes', key:'_sh', color:CL, color2:CS };
const px = (x, v) => LC.fmtN ? LC.fmtN(x, v && v.prec != null ? v.prec : LC.autoPrec(x)) : String(x);
const trueRange = c => c.map((b, i) => i === 0 ? b.high - b.low : Math.max(b.high - b.low, Math.abs(b.high - c[i - 1].close), Math.abs(b.low - c[i - 1].close)));
/* 다른 종목·다른 분봉 봉을 따로 받아 둬요 (10분마다 새로). 받는 중이면 null */
const HIST = {};
const hist = (market, sym, tf, v, lim = 1000) => { const ep = LC.EP[market]; if(!ep || !ep.rest || !sym) return null; const k = market + '|' + sym + '|' + tf, d = HIST[k];
  if(!d || (Date.now() - d.t > 6e5 && !d.busy)){ HIST[k] = { t: Date.now(), rows: d ? d.rows : null, busy: true };
    HIST[k].pr = LC.getJSON(`${ep.rest}/klines?symbol=${sym}&interval=${tf}&limit=${lim}`).then(r => { HIST[k] = { t: Date.now(), rows: r.map(x => ({ time: Math.floor(x[0] / 1000), open: +x[1], high: +x[2], low: +x[3], close: +x[4], volume: +x[5] })) }; if(v && !v.dead && v.updateInds) v.updateInds(true) }).catch(() => { HIST[k] = { t: Date.now(), rows: d ? d.rows : [] } }) }
  return HIST[k] && HIST[k].rows ? HIST[k].rows : null };
/* 일봉 종가가 N일 평균 위인지: { 날짜 번호: true/false } */
const aboveMa = (rows, n) => { const o = {}; if(!rows) return o; let s = 0; rows.forEach((r, i) => { s += r.close; if(i >= n) s -= rows[i - n].close; if(i >= n - 1) o[Math.floor(r.time / 86400)] = r.close > s / n }); return o };
const dayOf = t => Math.floor(t / 86400);
/* 전일 확정 값 (원본의 close[1] + lookahead): 그 봉이 속한 날의 하루 전 값. 없으면 false (원본도 na면 false) */
const prevDay = (map, t) => map[dayOf(t) - 1] === true;

/* ───────── ③ 엘리엇 타점 표시기 v2.0 ───────── */
const ST = { 1:[0.74, 0.14, 0.00, -0.17], 2:[0.66, 0.81, 0.06, 0.12], 3:[-0.09, 0.16, 0.08, 0.10], 4:[-0.33, 0.13, 0.56, -0.04], 5:[0.08, -0.08, 0.21, -0.01] };
const RS = { 1:[0.65, 0.47, 0.27, 1.05, 2.29, 0.46, 0.30, 0.16, 0.48, 1.47, 0.38, 0.28, 0.15, 0.39, 1.34, 0.37, 0.19, 0.11, 0.39, 0.89],
  2:[0.31, 0.27, 0.21, 0.19, 0.19, 0.35, 0.29, 0.23, 0.23, 0.23, 0.26, 0.13, 0.07, 0.22, 0.22, 0.26, 0.15, 0.07, 0.21, 0.21],
  3:[0.49, 0.24, 0.06, 0.51, 1.09, 0.49, 0.24, 0.06, 0.51, 1.09, 0.49, 0.24, 0.06, 0.51, 1.09, 0.49, 0.24, 0.06, 0.51, 1.09],
  4:[0.10, 0.06, 0.02, 0.20, 0.20, 0.17, 0.11, 0.03, 0.16, 0.16, 0.20, 0.15, 0.08, 0.22, 0.22, 0.13, 0.08, 0.05, 0.18, 0.18],
  5:[0.55, 0.42, 0.34, 0.49, 1.50, 0.47, 0.28, 0.20, 0.44, 0.99, 0.68, 0.55, 0.41, 0.95, 2.34, 0.58, 0.36, 0.25, 0.54, 1.11] };
const REG = ['', '회복장', '상승장', '조정장', '하락장'], MARK = ['', '①', '②', '③', '④', '⑤'], TAG = ['', '돌파', '눌림', '이탈', '반등', '5파 끝'], NAME = ['', '얕은 2파 뒤 1파 고점 돌파', '큰 하락 뒤 첫 임펄스 눌림', '반등 뒤 1파 저점 이탈', '큰 하락 뒤 0.618 반등', '상승 5파 종료'];
const regOkOf = (code, rg) => code === 1 ? rg === 1 : code === 2 ? rg === 1 || rg === 2 : rg === 3;

/* 봉마다 원본 순서대로: 대기 주문 체결·취소 → 새 피벗이면 주문 준비 → 진행 상태 추적 → 새 타점 표시.
   fu(t), lu(t): 그 봉에서 BTC 일봉이 단기선·장기선 위인지 (전일 확정). 결과는 차트와 스캐너가 같이 써요 */
function ewCore(c, p, fu, lu, tick){
  const n = c.length, mult = +p.mult, useW3 = +p.w3 !== 0, shallowMax = +p.shallow, w3Expire = Math.round(+p.w3exp), usePB = +p.pb !== 0, pbRatio = +p.pbR, pbStopMode = +p.pbStop | 0, lbk = Math.round(+p.lbk), dropMin = +p.drop / 100, pbExpire = Math.round(+p.pbexp),
    useS3 = +p.s3 !== 0, s3Min = +p.s3min, s3Max = +p.s3max, useS4 = +p.s4 !== 0, s4MinAtr = +p.s4atr, s4Ratio = +p.s4R, s4StopMode = +p.s4Stop | 0, useS5 = +p.s5 !== 0, strict = +p.strict !== 0, minRR = +p.minRR;
  const atrA = sma(trueRange(c), 14), cum = new Array(n); { let s = 0; for(let i = 0; i < n; i++){ s += c[i].volume || 0; cum[i] = s } }
  const volMean = (a, b) => (cum[b] - cum[a]) / Math.max(1, b - a);
  let zdir = 0, ep = null, ei = 0, pA = null, pB = null, pC = null, iA = null, iB = null, iC = null, cIsHigh = false, lowCtx = false; const pv = [], pvI = [];
  const O = { 1:{ on:false }, 2:{ on:false }, 3:{ on:false }, 4:{ on:false } };   /* 대기 주문 ①②③④ */
  let T = null;                                                                    /* 가장 최근 타점의 진행 상태 */
  const sigs = [], track = [], regAt = new Array(n);
  for(let i = 0; i < n; i++){ const b = c[i], atrv = atrA[i], f = fu(b.time), l = lu(b.time), regime = f ? (l ? 2 : 1) : (l ? 3 : 4); regAt[i] = regime;
    let loN = null, hiN = null; if(i >= lbk - 1){ loN = Infinity; hiN = -Infinity; for(let k = i - lbk + 1; k <= i; k++){ if(c[k].low < loN) loN = c[k].low; if(c[k].high > hiN) hiN = c[k].high } }
    /* ATR 지그재그 */
    let newPivot = false;
    if(ep == null){ ep = b.high; ei = i }
    else { const th = atrv == null ? NaN : atrv * mult;
      if(zdir >= 0){ if(b.high >= ep){ ep = b.high; ei = i } else if(ep - b.low > th){ pA = pB; pB = pC; pC = ep; iA = iB; iB = iC; iC = ei; cIsHigh = true; newPivot = true; zdir = -1; ep = b.low; ei = i } }
      else { if(b.low <= ep){ ep = b.low; ei = i } else if(b.high - ep > th){ pA = pB; pB = pC; pC = ep; iA = iB; iB = iC; iC = ei; cIsHigh = false; newPivot = true; zdir = 1; ep = b.high; ei = i } } }
    /* 대기 주문 체결·취소 (새 피벗 처리보다 먼저) */
    const fired = [];
    { const o = O[1]; if(o.on){ if(b.low <= o.cancel || i - o.bar > w3Expire) o.on = false; else if(b.high > o.entry){ fired.push(1); o.on = false } } }
    { const o = O[2]; if(o.on){ if(b.low <= o.entry){ fired.push(2); o.on = false } else if(b.high > o.cancel || i - o.bar > pbExpire) o.on = false } }
    { const o = O[3]; if(o.on){ if(b.high >= o.cancel || i - o.bar > w3Expire) o.on = false; else if(b.low < o.entry){ fired.push(3); o.on = false } } }
    { const o = O[4]; if(o.on){ if(b.high >= o.entry){ fired.push(4); o.on = false } else if(b.low < o.cancel || i - o.bar > pbExpire) o.on = false } }
    let s5 = null;
    if(newPivot){ pv.push(pC); pvI.push(iC); if(pv.length > 6){ pv.shift(); pvI.shift() }
      const vBase = iB == null ? null : volMean(Math.max(0, iB - 100), iB), vLegBC = iB == null || !(vBase > 0) ? null : volMean(iB, iC) / vBase, vBaseA = iA == null ? null : volMean(Math.max(0, iA - 100), iA), vLegAB = iA == null || !(vBaseA > 0) ? null : volMean(iA, iB) / vBaseA,
        vAB = iA == null ? null : volMean(iA, iB), v21 = vAB == null || !(vAB > 0) ? null : volMean(iB, iC) / vAB;
      if(cIsHigh && useS5 && pv.length === 6){ const [q0, q1, q2, q3, q4, q5] = pv, v1 = q1 - q0, v3 = q3 - q2, v5 = q5 - q4;
        if(q2 > q0 && q4 > q2 && q3 > q1 && q5 > q3 && !(v3 < v1 && v3 < v5) && b.close > q4 * 1.003)
          s5 = { entry: b.close, stop: q5 + 0.1 * atrv, t1: q4, t2: q2, t3: q0, leg: v5, volOK: true, pts: pv.map((y, m) => ({ i: pvI[m], y })), info: `5파/1파 길이 ${(v5 / v1).toFixed(2)} · 3파/1파 ${(v3 / v1).toFixed(2)}` } }
      if(!cIsHigh){ lowCtx = loN != null && pC <= loN && (1 - pC / hiN) >= dropMin;
        if(useW3 && pA != null && pC > pA && pB > pA){ const leg = pB - pA, r2 = (pB - pC) / leg;
          if(r2 < shallowMax && b.close < pB) O[1] = { on:true, entry: pB, cancel: pC, stop: pC - 0.1 * atrv, t1: pC + leg, t2: pC + 1.618 * leg, t3: pC + 2.618 * leg, bar: i, leg, volOK: v21 == null || v21 >= 0.75, pts: [{ i: iA, y: pA }, { i: iB, y: pB }, { i: iC, y: pC }], nm: ['0', '1', '2'],
            info: `2파 되돌림 ${(r2 * 100).toFixed(0)}%${vLegAB != null ? ` · 1파 거래량 평소의 ${vLegAB.toFixed(2)}배` : ''}${v21 != null ? ` · 2파 거래량 1파의 ${v21.toFixed(2)}배` : ''}` } }
        if(useS4 && pB != null && pB > pC && (pB - pC) >= s4MinAtr * atrv){ const legS = pB - pC, eS = pC + s4Ratio * legS;
          if(b.close < eS) O[4] = { on:true, entry: eS, cancel: pC, stop: (s4StopMode === 0 && s4Ratio < 0.75 ? pC + 0.786 * legS : pB) + 0.1 * atrv, t1: pC - 0.236 * legS, t2: pC - 0.618 * legS, t3: pC - 1.236 * legS, bar: i, leg: legS, volOK: true, pts: [{ i: iB, y: pB }, { i: iC, y: pC }], nm: ['고점', '하락'],
            info: `하락 레그 ATR의 ${(legS / atrv).toFixed(1)}배 · ${(legS / pB * 100).toFixed(1)}%${vLegBC != null ? ` · 거래량 평소의 ${vLegBC.toFixed(2)}배` : ''}` };
          else O[4].on = false } }
      else {
        if(useS3 && pA != null && pC < pA && pB < pA){ const legD = pA - pB, rD = (pC - pB) / legD;
          if(rD >= s3Min && rD < s3Max && b.close > pB) O[3] = { on:true, entry: pB, cancel: pC, stop: pC + 0.1 * atrv, t1: pC - legD, t2: pC - 1.618 * legD, t3: pC - 2.618 * legD, bar: i, leg: legD, volOK: true, pts: [{ i: iA, y: pA }, { i: iB, y: pB }, { i: iC, y: pC }], nm: ['0', '1', '2'],
            info: `반등 되돌림 ${(rD * 100).toFixed(0)}%${vLegAB != null ? ` · 하락 1파 거래량 평소의 ${vLegAB.toFixed(2)}배` : ''}` } }
        if(usePB && lowCtx && pB != null && pC > pB){ const legU = pC - pB, eU = pC - pbRatio * legU;
          if(b.close > eU) O[2] = { on:true, entry: eU, cancel: pC, stop: pbStopMode === 0 ? Math.max(eU - 1.5 * atrv, pB - 0.1 * atrv) : pbStopMode === 1 && pbRatio < 0.75 ? pC - 0.786 * legU - 0.1 * atrv : pB - 0.1 * atrv, t1: pC + 0.236 * legU, t2: pC + 0.618 * legU, t3: pC + 1.236 * legU, bar: i, leg: legU,
            volOK: vLegBC == null || vLegBC >= 1.0, pts: [{ i: iB, y: pB }, { i: iC, y: pC }], nm: ['저점', '임펄스'], info: `임펄스 ATR의 ${(legU / atrv).toFixed(1)}배 · +${(legU / pB * 100).toFixed(1)}%${vLegBC != null ? ` · 거래량 평소의 ${vLegBC.toFixed(2)}배` : ''}` };
          else O[2].on = false } } }
    /* 가장 최근 타점의 진행 상태 (1/3씩 익절, 익절1 뒤 본절, 익절2 뒤 익절1로 손절 이동) */
    if(T){ const adv = T.dir > 0 ? b.low : b.high, fav = T.dir > 0 ? b.high : b.low;
      if((adv - T.stop) * T.dir <= 0){ track.push({ i, y: T.stop, dir: T.dir, text: T.stage === 0 ? '손절' : T.stage === 1 ? '본절 종료' : '익절1 가격에서 종료', col: T.stage === 0 ? CS : GY, end: true }); T.sig.res = T.stage === 0 ? 'stop' : T.stage === 1 ? 'be' : 'tp1'; T.sig.endI = i; T = null }
      else { if(T.stage === 0 && (fav - T.t1) * T.dir >= 0){ T.stage = 1; T.stop = T.entry; track.push({ i, y: T.t1, dir: -T.dir, text: '익절1 도달 · 손절을 진입가로', col: CL }) }
        if(T.stage === 1 && (fav - T.t2) * T.dir >= 0){ T.stage = 2; T.stop = T.t1; track.push({ i, y: T.t2, dir: -T.dir, text: '익절2 도달 · 손절을 익절1로', col: CL }) }
        if(T.stage === 2 && (fav - T.t3) * T.dir >= 0){ track.push({ i, y: T.t3, dir: -T.dir, text: '익절3 도달 · 종료', col: CL, end: true }); T.sig.res = 'tp3'; T.sig.endI = i; T = null }
        if(T) T.sig.stage = T.stage } }
    /* 새 타점 */
    let nT = null;
    const emit = (code, o) => { const isLong = code <= 2, fl = x => isLong ? x : Math.max(x, tick), t1 = code === 5 ? o.t1 : fl(o.t1), t2 = code === 5 ? o.t2 : fl(o.t2), t3 = code === 5 ? o.t3 : fl(o.t3);
      const risk = Math.max(Math.abs(o.entry - o.stop), tick), rr1 = Math.abs(t1 - o.entry) / risk, regOK = regOkOf(code, regime), aligned = regOK && o.volOK && rr1 >= minRR;
      if(!(aligned || !strict)) return;
      const s = { i, code, isLong, entry: o.entry, stop: o.stop, t1, t2, t3, risk, rr1, rr2: Math.abs(t2 - o.entry) / risk, rr3: Math.abs(t3 - o.entry) / risk, aligned, regOK, volOK: o.volOK, regime, leg: o.leg, pts: o.pts, nm: o.nm, info: o.info, stage: 0, res: null };
      sigs.push(s); nT = { sig: s, dir: isLong ? 1 : -1, entry: o.entry, stop: o.stop, t1: o.t1, t2: o.t2, t3: o.t3, stage: 0 } };
    for(const code of [1, 2, 3, 4]) if(fired.includes(code)) emit(code, O[code]);
    if(s5) emit(5, s5);
    if(nT){ T = nT; const nD = T.dir; if(((nD > 0 ? b.low : b.high) - T.stop) * nD <= 0 && (b.close - T.stop) * nD <= 0){ track.push({ i, y: T.stop, dir: nD, text: '진입 봉에서 손절', col: CS, end: true }); T.sig.res = 'stop0'; T.sig.endI = i; T = null } }
  }
  return { sigs, track, O, T, pv, pvI, cIsHigh, ep, regime: n ? regAt[n - 1] : 4, atr: n ? atrA[n - 1] : null };
}

function ewSetups(c, p, st, v){
  const n = c.length, sig = new Array(n).fill(0); if(n < 30) return { x: [], _sh:{}, _sig: sig };
  const int = c[1].time - c[0].time, simple = +p.view === 1, showStruct = +p.struct !== 0 && !simple, showForming = +p.forming !== 0 && !simple, showMap = +p.map !== 0 && !simple, showReach = +p.reach !== 0 && !simple, showTrack = +p.track !== 0, showLevels = +p.levels !== 0, lineBars = Math.max(5, Math.round(+p.bars || 60));
  /* 장세: BTC 현물 일봉의 50일·200일 평균 (전일 확정) */
  const B = v && v.market !== 'hl' ? hist('spot', 'BTCUSDT', '1d', v) : null, mF = aboveMa(B, Math.round(+p.fLen)), mL = aboveMa(B, Math.round(+p.fLong));
  const tick = Math.pow(10, -(v && v.prec != null ? v.prec : LC.autoPrec(c[n - 1].close)));
  const R = ewCore(c, p, t => prevDay(mF, t), t => prevDay(mL, t), tick), regime = R.regime, last = n - 1, T = i => c[Math.max(0, Math.min(last, i))].time, Tf = i => i <= last ? c[Math.max(0, i)].time : c[last].time + (i - last) * int;
  const boxes = [], lines = [], segs = [], marks = [], texts = [], panel = [], ev = {};
  const S = R.sigs, from = Math.max(0, S.length - 10);
  S.forEach((s, k) => { sig[s.i] = s.isLong ? 1 : -1; const col = !s.aligned ? GY : s.isLong ? CL : CS, b = c[s.i];
    texts.push({ time: b.time, price: s.isLong ? b.low : b.high, text: `${s.isLong ? '롱' : '숏'} ${MARK[s.code]} ${TAG[s.code]}`, col: WH, bg: col, up: !s.isLong });
    ev[s.i] = { up: s.isLong, msg: `${MARK[s.code]} ${NAME[s.code]} (${s.isLong ? '롱' : '숏'})${s.aligned ? ' · 엄선 통과' : ''} · 진입 ${px(s.entry, v)} · 손절 ${px(s.stop, v)} · 익절1 ${px(s.t1, v)} (손익비 ${s.rr1.toFixed(1)})` };
    if(k < from) return; const x2 = Tf(s.i + lineBars), rs = RS[s.code], kk = (s.regime - 1) * 5, a = s.aligned ? 1 : .45, newest = k >= S.length - 3;
    if(showLevels){ boxes.push({ t1: b.time, t2: x2, hi: Math.max(s.entry, s.stop), lo: Math.min(s.entry, s.stop), col: CS, a: .18 * a }, { t1: b.time, t2: x2, hi: Math.max(s.entry, s.t1), lo: Math.min(s.entry, s.t1), col: CL, a: .2 * a }, { t1: b.time, t2: x2, hi: Math.max(s.t1, s.t3), lo: Math.min(s.t1, s.t3), col: CL, a: .08 * a });
      const L = (pr, cl, w, dash, label) => lines.push({ t1: b.time, t2: x2, p: pr, col: cl, w, dash, a: .9 * a, label: newest ? label : null });
      L(s.entry, GY, 1, 0, `진입 ${px(s.entry, v)}`); L(s.stop, CS, 2, 0, `손절 ${px(s.stop, v)}  −${(s.risk / s.entry * 100).toFixed(1)}%`);
      L(s.t1, CL, 2, 0, `익절1 ${px(s.t1, v)}  손익비 ${s.rr1.toFixed(1)}  도달 ${(rs[kk] * 100).toFixed(0)}%`); L(s.t2, CL, 1, 1, `익절2 ${px(s.t2, v)}  손익비 ${s.rr2.toFixed(1)}  도달 ${(rs[kk + 1] * 100).toFixed(0)}%`); L(s.t3, CL, 1, 1, `익절3 ${px(s.t3, v)}  손익비 ${s.rr3.toFixed(1)}  도달 ${(rs[kk + 2] * 100).toFixed(0)}%`) }
    if(showReach && s.leg != null){ const r50 = Math.max(s.entry + (s.isLong ? 1 : -1) * rs[kk + 3] * s.leg, tick); lines.push({ t1: b.time, t2: x2, p: r50, col: OR, w: 1.6, dash: 1, label: newest ? '과거 절반은 여기까지' : null }) }
    if(showStruct && s.pts){ const cc = s.isLong ? CL : CS; s.pts.forEach((q, m) => { if(m) segs.push({ t1: T(s.pts[m - 1].i), p1: s.pts[m - 1].y, t2: T(q.i), p2: q.y, col: cc, w: 2 });
        const hiPt = m ? q.y > s.pts[m - 1].y : q.y > s.pts[1].y; texts.push({ time: T(q.i), price: q.y, text: s.nm ? s.nm[m] : String(m), col: cc, up: hiPt }) });
      const lp = s.pts[s.pts.length - 1]; segs.push({ t1: T(lp.i), p1: lp.y, t2: b.time, p2: b.close, col: cc, w: 1, a: .5 }) } });
  if(showTrack) R.track.slice(-40).forEach(t => texts.push({ time: c[t.i].time, price: t.y, text: t.text, col: WH, bg: t.col, up: t.dir < 0 }));
  /* 대기 주문선과 이름표 */
  const PN = { 1:['① 돌파 대기: 이 가격을 넘으면 롱', CL], 2:['② 눌림 대기: 이 가격까지 내려오면 롱', CL], 3:['③ 이탈 대기: 이 가격을 깨면 숏', CS], 4:['④ 반등 대기: 이 가격까지 올라오면 숏', CS] };
  [1, 2, 3, 4].forEach(k => { const o = R.O[k]; if(o.on) lines.push({ t1: c[o.bar].time, t2: null, p: o.entry, col: PN[k][1], w: 1.4, a: .7, label: `${PN[k][0]} ${px(o.entry, v)}` }) });
  /* 현재 파동 지도, 완성되어 가는 그림 (마지막 봉 기준) */
  let stHarm = '조건에 맞는 하모닉 없음', stWave = '5파 카운트 조건 아님'; const nP = R.pv.length, xr = Tf(last + 20), xr2 = Tf(last + 30), b = c[last], atrv = R.atr || 0;
  if(showMap && nP >= 2){ for(let m = 1; m < nP; m++) segs.push({ t1: T(R.pvI[m - 1]), p1: R.pv[m - 1], t2: T(R.pvI[m]), p2: R.pv[m], col: GY, w: 1, a: .7 });
    const mA = R.pv[nP - 2], mB = R.pv[nP - 1], mI = R.pvI[nP - 1], mLeg = mB - mA; segs.push({ t1: T(mI), p1: mB, t2: b.time, p2: b.close, col: GY, w: 1, a: .45 });
    texts.push({ time: T(mI), price: mB, text: `${R.cIsHigh ? '최근 고점' : '최근 저점'} ${px(mB, v)}`, col: GY, up: R.cIsHigh });
    [0.382, 0.5, 0.618, 0.786].forEach(fr => { const lv = mB - fr * mLeg; lines.push({ t1: T(mI), t2: xr, p: lv, col: GY, w: 1, dash: 1, a: .5, label: `${fr} 되돌림 ${px(lv, v)}` }) }) }
  let harm = null, wave5 = null;
  if(nP >= 4){ const hX = R.pv[nP - 4], hA = R.pv[nP - 3], hB = R.pv[nP - 2], hC = R.pv[nP - 1], bull = R.cIsHigh, sg = bull ? 1 : -1, xa = (hA - hX) * sg, ab = (hA - hB) * sg, bc = (hC - hB) * sg, xc = (hC - hX) * sg; let nm = null, hD = null, ratio = null;
    if(xa > 0 && ab > 0 && bc > 0 && ab < xa){ const rb = ab / xa, rc = bc / ab;
      if(rc >= 0.3 && rc <= 0.95){ if(rb >= 0.55 && rb <= 0.70){ nm = '가틀리'; ratio = 0.786 } else if(rb >= 0.33 && rb < 0.55){ nm = '뱃'; ratio = 0.886 } else if(rb > 0.70 && rb <= 0.90){ nm = '버터플라이'; ratio = 1.272 } if(ratio != null) hD = hA - sg * ratio * xa }
      else if(rb >= 0.33 && rb <= 0.65 && xc / xa >= 1.13 && xc / xa <= 1.45){ nm = '사이퍼'; ratio = 0.786; hD = hC - sg * 0.786 * xc } }
    if(hD != null){ const going = (b.close - hD) * sg > 0 && (R.ep - hD) * sg > 0; if(!going) stHarm = `${nm} D점 이미 통과`; else { stHarm = `${nm} 진행 중, D 예상 ${px(hD, v)}${bull ? ' (롱 후보)' : ' (숏 후보)'}`; harm = { nm, hD, bull, ratio, hX };
        if(showForming){ const I = k => T(R.pvI[nP - 4 + k]), Y = [hX, hA, hB, hC]; for(let k = 1; k < 4; k++) segs.push({ t1: I(k - 1), p1: Y[k - 1], t2: I(k), p2: Y[k], col: CF, w: 1 }); segs.push({ t1: I(0), p1: hX, t2: I(2), p2: hB, col: CF, w: 1, a: .4 }, { t1: I(3), p1: hC, t2: xr, p2: hD, col: CF, w: 1, a: .7 });
          ['X', 'A', 'B', 'C'].forEach((t, k) => texts.push({ time: I(k), price: Y[k], text: t, col: CF, up: (k % 2 === 0) !== bull }));
          boxes.push({ t1: b.time, t2: xr2, hi: hD + 0.3 * atrv, lo: hD - 0.3 * atrv, col: CF, a: .15, border: true, label: `${nm} D (${ratio}) ${px(hD, v)} · ${bull ? '롱' : '숏'} 후보 · 과거 D 도달 ${nm === '가틀리' ? '40%' : nm === '뱃' ? '16%' : nm === '버터플라이' ? '22%' : '25%'}` }) } } } }
  if(nP >= 5){ const e0 = R.pv[nP - 5], e1 = R.pv[nP - 4], e2 = R.pv[nP - 3], e3 = R.pv[nP - 2], e4 = R.pv[nP - 1], up = !R.cIsHigh, sg = up ? 1 : -1, w1 = (e1 - e0) * sg, w3 = (e3 - e2) * sg;
    if(w1 > 0 && w3 > 0 && (e2 - e0) * sg > 0 && (e3 - e1) * sg > 0 && (e4 - e2) * sg > 0 && w3 > 0.618 * w1){ const z1 = e4 + sg * 0.618 * w1, z2 = e4 + sg * w1, diag = (e4 - e1) * sg < 0, live = (z2 - b.close) * sg > 0;
      stWave = live ? `${up ? '상승' : '하락'} 5파 진행 중, 예상 종료 ${px(z1, v)} ~ ${px(z2, v)}` : `${up ? '상승' : '하락'} 5파가 예상 구간을 이미 넘음`; if(live) wave5 = { up, z1, z2, diag };
      if(live && showForming){ for(let m = 0; m < 5; m++){ const xm = T(R.pvI[nP - 5 + m]), ym = R.pv[nP - 5 + m]; texts.push({ time: xm, price: ym, text: `(${m})`, col: CF, up: (m % 2 === 0) !== up }); if(m) segs.push({ t1: T(R.pvI[nP - 6 + m]), p1: R.pv[nP - 6 + m], t2: xm, p2: ym, col: CF, w: 1, a: .7 }) }
        segs.push({ t1: T(R.pvI[nP - 1]), p1: e4, t2: xr, p2: z1, col: CF, w: 1, a: .7 });
        boxes.push({ t1: b.time, t2: xr2, hi: Math.max(z1, z2), lo: Math.min(z1, z2), col: CF, a: .12, border: true, label: `${up ? '상승' : '하락'} 5파 예상 종료 ${px(z1, v)} ~ ${px(z2, v)}${diag ? ' · 4파가 1파와 겹침' : ''}${up ? ' · 과거 0.618배 도달 76%, 1.0배 51%' : ' · 과거 0.618배 도달 61%, 1.0배 31%'}` }) } } }
  /* 상태판 */
  const regCol = regime === 1 ? CL : regime === 2 ? '#5fc2b0' : regime === 3 ? CS : GY, tfNote = int === 14400 ? '' : int === 3600 ? '  ※ 1시간봉: ①⑤만 검증 통과, ②④는 4시간봉에서' : '  ※ 수치는 4시간봉 기준';
  const plan = (regime === 1 ? '롱만 본다 (① 돌파, ② 눌림)' : regime === 2 ? '롱만 본다 (② 눌림)' : regime === 3 ? '숏만 본다 (④ 반등, ⑤ 5파 끝)' : '쉰다 (신호 없음)') + tfNote;
  const pend = [1, 2, 3, 4].filter(k => R.O[k].on).map(k => `${MARK[k]} ${TAG[k]} ${k <= 2 ? '롱' : '숏'} ${px(R.O[k].entry, v)}`).join('  ');
  panel.push(['장세', B ? REG[regime] : '장세 자료를 받는 중…', regCol]);
  if(!simple) panel.push(['근거', regime === 1 ? 'BTC가 200일선 아래, 50일선 위' : regime === 2 ? 'BTC가 200일선과 50일선 위' : regime === 3 ? 'BTC가 200일선 위, 50일선 아래' : 'BTC가 200일선과 50일선 아래', GY]);
  panel.push(['전략', plan, regCol], ['대기', pend || '대기 중인 타점 없음', pend ? WH : GY]);
  const ls = S[S.length - 1]; if(ls){ const age = last - ls.i, h = ST[ls.code][ls.regime - 1], state = ls.res === 'stop' || ls.res === 'stop0' ? '손절' : ls.res === 'be' ? '본절 종료' : ls.res === 'tp1' ? '익절1 가격에서 종료' : ls.res === 'tp3' ? '익절3 도달' : ls.stage === 1 ? '익절1 도달, 손절은 진입가' : ls.stage === 2 ? '익절2 도달, 손절은 익절1' : '진행 중';
    panel.push(['최근 타점', `${MARK[ls.code]} ${TAG[ls.code]} ${ls.isLong ? '롱' : '숏'} · ${age}봉 전 · ${state}${ls.aligned ? '' : ' · 엄선 탈락'}`, ls.aligned ? (ls.isLong ? CL : CS) : GY]);
    if(!simple) panel.push(['원본의 과거 평균', `${REG[ls.regime]}에서 ${h >= 0 ? '+' : '−'}${Math.abs(h).toFixed(2)}R · ${ls.info || ''}`, GY]) }
  if(!simple) panel.push(['하모닉', stHarm, CF], ['엘리엇', stWave, CF]);
  if(+p.mini) panel.length = 1;
  const x = ev[n - 2];
  return { x: [], _sh:{ boxes, lines, segs, marks, texts: texts.slice(-160), panel }, _sig: sig, _ev: x ? { t: c[n - 2].time, ...x } : null, _sigs: S,
    _st: { regime, pend: [1, 2, 3, 4].filter(k => R.O[k].on).map(k => ({ code: k, entry: R.O[k].entry, volOK: R.O[k].volOK })), last: ls ? { code: ls.code, age: last - ls.i, entry: ls.entry, stop: ls.stop, t1: ls.t1, aligned: ls.aligned, t: c[ls.i].time, res: ls.res, stage: ls.stage } : null, harm, wave5, n } };
}

/* ───────── ④ 시장 상황판 (장세 · 세션 · 스윕 · 레인지) ───────── */
const rmaAtr = (c, p) => { const tr = trueRange(c), o = new Array(c.length).fill(null); let r = null, s = 0; for(let i = 0; i < c.length; i++){ if(r == null){ s += tr[i]; if(i === p - 1){ r = s / p; o[i] = r } } else { r = (r * (p - 1) + tr[i]) / p; o[i] = r } } return o };
const nyOff = (() => { const C = {}; let F = null; return t => { const d = dayOf(t); if(C[d] == null){ F = F || new Intl.DateTimeFormat('en-US', { timeZone:'America/New_York', hour:'numeric', hourCycle:'h23' }); C[d] = +F.format(new Date((d * 86400 + 43200) * 1000)) - 12 } return C[d] } })();
/* 일봉 추세돌파에 쓰는 일별 값: 그날까지의 20일 고점, 10일 저점, ATR(20), 돌파 여부 */
const dailyPack = (rows, entN, exN) => { const m = {}; if(!rows) return m; const tr = rows.map((b, i) => i === 0 ? null : Math.max(b.high - b.low, Math.abs(b.high - rows[i - 1].close), Math.abs(b.low - rows[i - 1].close))), hh = [], ll = [], a = [], brk = [];
  rows.forEach((b, i) => { hh[i] = null; ll[i] = null; a[i] = null; if(i >= entN - 1){ let x = -Infinity; for(let k = i - entN + 1; k <= i; k++) x = Math.max(x, rows[k].high); hh[i] = x } if(i >= exN - 1){ let x = Infinity; for(let k = i - exN + 1; k <= i; k++) x = Math.min(x, rows[k].low); ll[i] = x }
    if(i >= 20){ let s = 0; for(let k = i - 19; k <= i; k++) s += tr[k]; a[i] = s / 20 } brk[i] = i > 0 && hh[i - 1] != null && b.close > hh[i - 1];
    m[dayOf(b.time)] = { i, close: b.close, hh: hh[i], ll: ll[i], atr: a[i], brk: brk[i], lvl: i > 0 ? hh[i - 1] : null } }); return m };

function board(c, p, st, v){
  const n = c.length, sig = new Array(n).fill(0); if(n < 30) return { h: [], l: [], _sh:{}, _sig: sig };
  const int = c[1].time - c[0].time, intr = int < 86400, drawSes = +p.ses !== 0 && int <= 3600, useSweep = +p.sweep !== 0, swingL = Math.max(2, Math.round(+p.swing)), dropN = Math.round(+p.dropN), dropAtr = +p.dropAtr, volX = +p.volX, arMax = Math.round(+p.arMax), wMin = +p.wMin, wMax = +p.wMax, lifeN = Math.round(+p.life), showRng = +p.rng !== 0,
    entN = Math.round(+p.n), exN = Math.round(+p.x), atrK = +p.atrK, tpR = +p.tpR, showLines = +p.lines !== 0, btcLen = Math.round(+p.btcLen), maLen = Math.round(+p.maLen);
  const ok = v && v.market !== 'hl' && v.sym, D = ok ? hist(v.market, v.sym, '1d', v) : null, Bd = ok ? hist('futures', 'BTCUSDT', '1d', v) : null, mCoin = aboveMa(D, maLen), mBtc = aboveMa(Bd, btcLen), DP = dailyPack(D, entN, exN);
  const atr = rmaAtr(c, 14), vAvg = sma(c.map(b => b.volume), 20), boxes = [], marks = [], texts = [], panel = [], ev = {}, H = [], L = [];
  const SES = [['아시아', 20, 24, p.colA || '#ff9800'], ['런던', 2, 5, p.colL || '#2196f3'], ['뉴욕', 7, 10, p.colN || '#9c27b0']].map(([nm, s, e, col]) => ({ nm, s, e, col, in: false, cH: null, cL: null, lH: null, lL: null, box: null }));
  let dayH = null, dayL = null, pdh = null, pdl = null, prevNyDay = null, prevUtcDay = null, swH = null, swL = null;
  let rSt = 0, rDir = 0, cBar = 0, cExt = null, arExt = null, cAtr = null, rLo = null, rHi = null, rBox = null; const sesBoxes = [];
  let coinUp = false, btcUp = false, bias = 0, sesTxt = '킬존 밖', lastSweep = null;
  const biasTxt = b => b === 1 ? '상승장 (추세돌파 진입 가능)' : b === -1 ? '하락장 (쉬기)' : '혼조 (크기 줄이기)';
  for(let i = 0; i < n; i++){ const b = c[i], relVol = vAvg[i] > 0 ? b.volume / vAvg[i] : 1;
    coinUp = prevDay(mCoin, b.time); btcUp = prevDay(mBtc, b.time); bias = coinUp && btcUp ? 1 : (!coinUp && !btcUp) ? -1 : 0;
    /* 세션 (뉴욕 시간). 봉의 시작 시각이 구간 안이면 그 세션 */
    const ny = b.time + nyOff(b.time) * 3600, hr = ((ny % 86400) + 86400) % 86400 / 3600, nyDay = dayOf(ny);
    SES.forEach(z => { const inS = intr && hr >= z.s && hr < z.e, started = inS && !z.in, ended = !inS && z.in;
      if(started){ z.cH = b.high; z.cL = b.low; if(drawSes){ z.box = { t1: b.time, t2: b.time, hi: b.high, lo: b.low, col: z.col, a: .07, border: true, label: z.nm }; sesBoxes.push(z.box) } }
      else if(inS){ z.cH = Math.max(z.cH, b.high); z.cL = Math.min(z.cL, b.low); if(drawSes && z.box){ z.box.t2 = b.time; z.box.hi = z.cH; z.box.lo = z.cL } }
      if(ended){ z.lH = z.cH; z.lL = z.cL } z.in = inS });
    const [A, Ln, N] = SES; sesTxt = A.in ? '아시아' : Ln.in ? '런던 킬존' : N.in ? '뉴욕 AM 킬존' : '킬존 밖';
    /* 전일 고·저점 (뉴욕 자정 기준) */
    if(prevNyDay != null && nyDay !== prevNyDay){ pdh = dayH; pdl = dayL; dayH = b.high; dayL = b.low } else { dayH = dayH == null ? b.high : Math.max(dayH, b.high); dayL = dayL == null ? b.low : Math.min(dayL, b.low) } prevNyDay = nyDay;
    /* 스윙 고·저점: 좌우 swingL봉보다 높은(낮은) 봉이 swingL봉 뒤에 확정 */
    if(i >= 2 * swingL){ const m = i - swingL; let isH = true, isL = true; for(let k = m - swingL; k <= i && (isH || isL); k++){ if(k === m) continue; if(k < m ? c[k].high > c[m].high : c[k].high >= c[m].high) isH = false; if(k < m ? c[k].low < c[m].low : c[k].low <= c[m].low) isL = false } if(isH) swH = c[m].high; if(isL) swL = c[m].low }
    /* 레인지: 큰 거래량과 함께 급락·급등이 멈춘 자리(SC·BC)와 그 뒤 첫 반등·반락(AR) 사이 */
    const atrPrev = i > 0 ? atr[i - 1] : null; let hhPrev = null, llPrev = null; if(i >= dropN){ hhPrev = -Infinity; llPrev = Infinity; for(let k = i - dropN; k < i; k++){ hhPrev = Math.max(hhPrev, c[k].high); llPrev = Math.min(llPrev, c[k].low) } }
    const clim = atrPrev != null && hhPrev != null && vAvg[i] != null && b.volume >= volX * vAvg[i], sellC = clim && (hhPrev - b.low) >= dropAtr * atrPrev && b.low <= llPrev, buyC = clim && (b.high - llPrev) >= dropAtr * atrPrev && b.high >= hhPrev;
    if(rSt === 0){ if(sellC){ rSt = 1; rDir = 1; cBar = i; cExt = b.low; arExt = b.high; cAtr = atrPrev } else if(buyC){ rSt = 1; rDir = -1; cBar = i; cExt = b.high; arExt = b.low; cAtr = atrPrev } }
    else if(rSt === 1){ const age = i - cBar;
      if(rDir === 1){ if(b.low < cExt){ if(age <= 3){ cExt = b.low; arExt = b.high } else rSt = 0 } else arExt = Math.max(arExt, b.high) }
      else { if(b.high > cExt){ if(age <= 3){ cExt = b.high; arExt = b.low } else rSt = 0 } else arExt = Math.min(arExt, b.low) }
      if(rSt === 1 && age >= arMax + 1){ const w0 = Math.abs(arExt - cExt);
        if(w0 >= wMin * cAtr && w0 <= wMax * cAtr){ rSt = 2; rLo = Math.min(cExt, arExt); rHi = Math.max(cExt, arExt);
          if(showRng){ rBox = { t1: c[cBar].time, t2: b.time, hi: rHi, lo: rLo, col: GY, a: .07, border: true, label: '레인지' }; boxes.push(rBox); const arT = c[Math.max(0, i - arMax)].time;
            if(rDir === 1) texts.push({ time: c[cBar].time, price: rLo, text: 'SC', col: WH, bg: '#00897b', up: false }, { time: arT, price: rHi, text: 'AR', col: WH, bg: '#6b7280', up: true });
            else texts.push({ time: c[cBar].time, price: rHi, text: 'BC', col: WH, bg: '#e53935', up: true }, { time: arT, price: rLo, text: 'AR', col: WH, bg: '#6b7280', up: false }) } }
        else rSt = 0 } }
    const rOn = rSt === 2, rW = rOn ? rHi - rLo : 0; if(rOn && rBox) rBox.t2 = b.time;
    const rngNow = rOn ? { lo: rLo, hi: rHi, pos: b.close < rLo ? '하단 아래' : b.close > rHi ? '상단 위' : '안' } : null;
    if(rOn && (b.close < rLo - 0.414 * rW || b.close > rHi + 0.414 * rW || i - cBar > lifeN)){ rSt = 0; rBox = null }
    /* 스윕: 저점(고점)을 찍고 종가는 다시 안쪽 (배경 정보, 타점 아님) */
    if(useSweep){ const dn = [], up = [], sl = (lv, t) => { if(lv != null && b.low < lv && b.close > lv) dn.push(`${t} ${px(lv, v)}`) }, sh = (lv, t) => { if(lv != null && b.high > lv && b.close < lv) up.push(`${t} ${px(lv, v)}`) };
      sl(swL, '직전 스윙 저점'); sl(pdl, '전일 저점'); if(!A.in) sl(A.lL, '아시아 저점'); if(!Ln.in) sl(Ln.lL, '런던 저점'); sh(swH, '직전 스윙 고점'); sh(pdh, '전일 고점'); if(!A.in) sh(A.lH, '아시아 고점'); if(!Ln.in) sh(Ln.lH, '런던 고점');
      const tail = `거래량 평균의 ${relVol.toFixed(1)}배 · 세션 ${sesTxt}${rngNow ? ` · 레인지 ${px(rngNow.lo, v)} ~ ${px(rngNow.hi, v)} (${rngNow.pos})` : ''} · 장세 ${biasTxt(bias)}`;
      if(dn.length){ marks.push({ time: b.time, price: b.low, d: 1, text: 's' }); lastSweep = { i, up: true, txt: `매도측 유동성 스윕: ${dn.join(', ')} 아래를 찍고 종가는 위 · ${tail}` }; ev[i] = { up: true, msg: lastSweep.txt + ' · 타점이 아니라 참고 정보' } }
      if(up.length){ marks.push({ time: b.time, price: b.high, d: -1, text: 's' }); lastSweep = { i, up: false, txt: `매수측 유동성 스윕: ${up.join(', ')} 위를 찍고 종가는 아래 · ${tail}` }; ev[i] = { up: false, msg: lastSweep.txt + ' · 타점이 아니라 참고 정보' } } }
    /* 일봉 추세돌파: 전일까지 확정된 일봉 값만 써요. 돌파 종가 다음 날 첫 봉에 표시 = 실제 진입 시점 */
    const ud = dayOf(b.time), d1 = DP[ud - 1], d2 = DP[ud - 2], newD = prevUtcDay != null && ud !== prevUtcDay; prevUtcDay = ud;
    if(showLines && d1){ if(d1.hh != null) H.push({ time: b.time, value: d1.hh }); if(d1.ll != null) L.push({ time: b.time, value: d1.ll }) }
    if(newD && d1 && d1.brk && !(d2 && d2.brk) && d1.atr != null){ const e0 = b.open, slp = e0 - atrK * d1.atr, tp = e0 + tpR * (e0 - slp), good = btcUp; sig[i] = good ? 1 : 0;
      texts.push({ time: b.time, price: b.low, text: good ? '추세돌파 ▲' : '돌파 (쉬기)', col: good ? '#0b0e14' : WH, bg: good ? GR : GY, up: false });
      ev[i] = { up: true, msg: `일봉 추세돌파 ${good ? '(진입 가능)' : '(BTC 하락장이라 쉬는 신호)'} · 어제 종가 ${px(d1.close, v)}가 최근 ${entN}일 고점 ${px(d1.lvl, v)} 위로 마감 · 진입 ${px(e0, v)} · 손절 ${px(slp, v)} · 1차 익절 ${px(tp, v)} (${tpR}R)` } } }
  const b = c[n - 1], [A, Ln, N] = SES; sesBoxes.slice(-45).forEach(x => boxes.push(x));
  panel.push(['큰 추세', D && Bd ? biasTxt(bias) : '일봉 자료를 받는 중…', bias === 1 ? CL : bias === -1 ? CS : GY], ['BTC / 이 코인', `${btcUp ? `BTC ${btcLen}일선 위` : `BTC ${btcLen}일선 아래`} / ${coinUp ? `${maLen}일선 위` : `${maLen}일선 아래`}`, WH], ['지금 세션', intr ? sesTxt : '일봉 이상에서는 세션을 보지 않아요', WH], ['레인지', rSt === 2 ? `${px(rLo, v)} ~ ${px(rHi, v)}` : rSt === 1 ? '확인 중' : '없음', WH]);
  if(lastSweep && n - 1 - lastSweep.i <= 20) panel.push(['최근 스윕', `${n - 1 - lastSweep.i}봉 전 · ${lastSweep.up ? '저점 쪽' : '고점 쪽'} (참고 정보)`, GY]);
  if(+p.mini) panel.length = 1;
  const x = ev[n - 2];
  return { h: H, l: L, _sh:{ boxes, marks: marks.slice(-120), texts: texts.slice(-80), panel }, _sig: sig, _ev: x ? { t: c[n - 2].time, ...x } : null,
    _st: { bias, coinUp, btcUp, ses: sesTxt, rSt, rLo, rHi, pdh, pdl, swH, swL, asia: [A.lH, A.lL], lon: [Ln.lH, Ln.lL], nSweep: marks.length, nSes: sesBoxes.length } };
}

const evAlert = r => r && r._ev ? { t: r._ev.t, up: r._ev.up, msg: r._ev.msg } : null;
const chips = (ind, v) => [{ k:'more', label:'과거 더 보기', tip:'과거 봉을 더 불러와 지난 타점을 더 많이 봐요' }, { k:'mini', label: +ind.params.mini ? '상태판 펴기' : '상태판 접기', tip:'상태판을 한 줄만 남기거나 다시 펴요' }];
const chip = async (k, ind, v) => { if(k === 'mini'){ ind.params.mini = +ind.params.mini ? 0 : 1; v.computeInd(ind, true); v.renderLegendInds(); v.app.save(); return }
  if(k === 'more'){ if(v._moreBusy) return; v._moreBusy = true; LC.toast && LC.toast('과거 봉을 더 불러오는 중이에요…', '', 2500); try{ for(let i = 0; i < 2 && !v.noMore; i++) await v.loadMore() }catch(e){} v._moreBusy = false; v.chart.timeScale().scrollToRealTime(); LC.toast && LC.toast(`지금 ${v.candles.length.toLocaleString('en-US')}봉으로 다시 계산했어요`, '', 3000) } };

DEFS.EWS = { label:'엘리엇 타점 표시기 v2.0', overlay:true, params:{ mult:3, w3:1, shallow:0.5, w3exp:150, pb:1, pbR:0.382, pbStop:0, lbk:300, drop:30, pbexp:100, s3:0, s3min:0.33, s3max:0.618, s4:1, s4atr:8, s4R:0.618, s4Stop:0, s5:1, fLen:50, fLong:200, strict:1, minRR:0.9,
    view:0, struct:1, forming:1, map:1, track:1, levels:1, reach:1, bars:60, mini:0 }, colors:['rgba(0,0,0,0)'], series:[{ key:'x', type:'line', name:'' }], fill:SH, title:() => '엘리엇 타점', calc: ewSetups, alert: evAlert, minAll: 0,
  ui:{ bool:['w3', 'pb', 's3', 's4', 's5', 'strict', 'struct', 'forming', 'map', 'track', 'levels', 'reach'], sel:{ pbStop:[[0, '진입 − 1.5 ATR'], [1, '0.786 되돌림'], [2, '임펄스 시작점']], s4Stop:[[0, '0.786 되돌림'], [1, '레그 시작 고점']], view:[[0, '전체 보기'], [1, '간단 보기']] },
    groups:[['지그재그', ['mult']], ['① 얕은 2파 뒤 1파 고점 돌파 롱', ['w3', 'shallow', 'w3exp']], ['② 큰 하락 뒤 첫 임펄스 눌림 롱', ['pb', 'pbR', 'pbStop', 'lbk', 'drop', 'pbexp']], ['③ 반등 뒤 1파 저점 이탈 숏', ['s3', 's3min', 's3max'], '어느 장세에서도 성과가 안정적이지 않아 원본도 기본은 꺼 둠'], ['④ 큰 하락 뒤 0.618 반등 숏', ['s4', 's4atr', 's4R', 's4Stop']], ['⑤ 상승 5파 종료 숏', ['s5']],
      ['장세 · 엄선', ['fLen', 'fLong', 'strict', 'minRR'], '장세는 BTC 현물 일봉(전일 확정) 기준이에요'], ['화면', ['view', 'struct', 'forming', 'map', 'track', 'levels', 'reach', 'bars'], '간단 보기는 타점, 손절·익절 상자, 진행 상태, 장세만 남겨요']], hide:['mini'] }, chips, chip };
DEFS.MKTB = { label:'② 시장 상황판 (장세 · 세션 · 스윕 · 레인지)', overlay:true, params:{ btcLen:100, maLen:50, n:20, x:10, atrK:2, tpR:5, lines:1, sweep:1, swing:5, dropN:20, dropAtr:6, volX:1.5, arMax:20, wMin:3, wMax:15, life:150, rng:1, ses:1, mini:0 },
  colors:['#00e676', '#ff9800'], series:[{ key:'h', type:'line', name:'돌파선 (일봉 고점)' }, { key:'l', type:'line', name:'청산선 (일봉 저점)' }], width:2, fill:SH, title:() => '시장 상황판', calc: board, alert: evAlert, minAll: 0,
  ui:{ bool:['lines', 'sweep', 'rng', 'ses'], groups:[['① 큰 추세 (상승장 / 하락장)', ['btcLen', 'maLen']], ['② 일봉 추세돌파 (타점)', ['n', 'x', 'atrK', 'tpR', 'lines']], ['스윕 (배경 정보)', ['sweep', 'swing']], ['③ 레인지 찾기', ['dropN', 'dropAtr', 'volX', 'arMax', 'wMin', 'wMax', 'life', 'rng']], ['④ 세션 (뉴욕 시간 기준)', ['ses'], '아시아 20~24시, 런던 02~05시, 뉴욕 07~10시 (1시간봉 이하에서 상자로)']], hide:['mini'] }, chips, chip };
const M = { EWS:['내 지표', 'ATR 지그재그로 파동을 세어 ① 돌파 롱 ② 눌림 롱 ④ 반등 숏 ⑤ 5파 끝 숏 자리를 손절·익절 구간과 함께 표시. 장세와 거래량 조건을 통과한 자리만 (엄선)'], MKTB:['내 지표', '장세(상승장·하락장), 세션 상자, 유동성 스윕, SC·AR 레인지를 배경 정보로 보여 주고, 타점은 일봉 추세돌파 하나만 표시'] };
Object.entries(M).forEach(([k, m]) => { DEFS[k].cat = m[0]; DEFS[k].desc = m[1]; LC.IND.META[k] = m });
Object.assign(PARAM_LABEL, { mult:'지그재그 ATR 배수', w3:'① 쓰기', shallow:'2파 되돌림 상한', w3exp:'돌파·이탈 대기 봉 수', pbR:'눌림 되돌림 비율', pbStop:'② 손절 위치', lbk:'저점 판정 구간 (봉)', drop:'직전 고점 대비 최소 하락폭 %', pbexp:'눌림·반등 대기 봉 수',
  s3:'③ 쓰기', s3min:'반등 되돌림 하한', s3max:'반등 되돌림 상한', s4:'④ 쓰기', s4atr:'하락 레그 최소 크기 (ATR 배수)', s4R:'반등 되돌림 비율', s4Stop:'④ 손절 위치', s5:'⑤ 쓰기', fLen:'단기 일봉 이동평균', fLong:'장기 일봉 이동평균', strict:'엄선 모드: 과거 성과가 확인된 자리만', minRR:'최소 익절1 손익비',
  view:'화면 보기 방식', struct:'파동 구조선과 번호', forming:'완성되어 가는 패턴 (하모닉 D점, 5파 종료 구간)', map:'현재 파동 지도 (되돌림 레벨)', track:'최근 타점의 진행 상태', levels:'진입·손절·목표 선과 도달 확률', reach:'과거 중간 도달선', bars:'선 길이 (봉)',
  btcLen:'BTC 일봉 평균선', maLen:'이 코인 일봉 평균선', tpR:'1차 익절 (손절 폭의 몇 배)', lines:'돌파선·청산선 보기', sweep:'유동성 스윕 표시', swing:'스윙 고·저점 기준 (좌우 봉 수)', dropN:'급락·급등을 재는 봉 수', dropAtr:'급락·급등 크기 (ATR 배수)', volX:'클라이맥스 거래량 (평균 대비)', arMax:'반등을 기다리는 봉 수', wMin:'레인지 최소 폭 (ATR 배수)', wMax:'레인지 최대 폭 (ATR 배수)', life:'레인지 유지 봉 수', rng:'레인지 상자와 SC·AR 표시', ses:'세션 상자 보기 (1시간봉 이하)' });
if(DEFS.TBREAK && PARAM_LABEL.pb) PARAM_LABEL.pb = '② 쓰기 / 눌림 진입 계획 보기';
Object.assign(LC.IND.GUIDE, {
  EWS:{ tf:'4시간봉에서 검증한 지표예요. 1시간봉은 ①⑤만 검증을 통과했고, 그 밖의 분봉은 숫자가 맞지 않을 수 있어요. 저점 판정에 300봉을 쓰니 봉이 넉넉히 불러와져 있어야 해요.',
    col:[[CL, '초록 = 롱 타점과 익절 구간'], [CS, '빨강 = 숏 타점과 손절 구간'], [GY, '회색 = 엄선에서 탈락한 타점(엄선 모드를 껐을 때), 현재 파동 지도와 되돌림 레벨'], [CF, '파랑 = 완성되어 가는 그림: 하모닉 D점 예상 구간, 5파 예상 종료 구간'], [OR, '주황 점선 = 같은 타점·같은 장세의 과거 사례 절반이 간 거리']],
    sig:'장세가 회복장이면 ① 돌파·② 눌림 롱, 상승장이면 ② 눌림 롱, 조정장이면 ④ 반등·⑤ 5파 끝 숏만 보고, 하락장은 쉬어요. 타점이 뜨면 손절(빨간 선)과 익절1·2·3(초록 선)이 같이 그려지고, 최근 타점은 익절1 도달 뒤 본절, 익절2 도달 뒤 익절1로 손절을 올리는 진행 상태가 표시돼요. 피벗은 확정된 뒤에만 써서 신호가 다시 그려지지 않아요.',
    by:'직접 만든 엘리엇 타점 표시기 v2.0. 선에 적힌 도달률과 상태판의 과거 평균 R은 원본에 적힌 코인 4시간봉 160여 종목(2018~2026) 백테스트 값을 그대로 옮긴 것이에요. 원본의 미결제약정 설명 줄은 과거 기록을 받을 수 없어 뺐어요' },
  MKTB:{ tf:'어느 분봉에서나 써요. 세션 상자는 1시간봉 이하에서만 보여요.',
    col:[['#00e676', '초록 선 = 돌파선 (어제까지의 20일 고점)'], [OR, '주황 선 = 청산선 (어제까지의 10일 저점)'], ['#00e676', '"추세돌파 ▲" = 어제 종가가 20일 고점 위로 마감. 오늘 시가가 진입 자리'], [GY, '"돌파 (쉬기)" = 돌파는 나왔지만 BTC가 100일선 아래'], [GY, '작은 "s" 화살표 = 유동성 스윕 (배경 정보)'], [GY, '회색 상자 = SC·AR 레인지'], ['#ff9800', '주황·파랑·보라 상자 = 아시아·런던·뉴욕 세션']],
    sig:'타점으로 표시하는 것은 일봉 추세돌파 하나뿐이에요. 나머지는 판단을 돕는 배경 정보예요. 원본에는 "스윕만 보고 매매하면 백테스트 평균 −0.25R", "추세돌파는 34코인 2021년부터 수수료 포함 상승장 신호 평균 +0.84R, 승률 약 34%"라고 적혀 있어요.',
    by:'직접 만든 ② 시장 상황판. 원본의 미결제약정 변화 줄은 과거 기록을 받을 수 없어 뺐어요. 스윙 고·저점에서 같은 값이 나란히 있을 때의 처리는 원본과 다를 수 있어요' } });
if(LC.bt) ['EWS', 'MKTB'].forEach(k => { const d = DEFS[k]; LC.bt.STRATS['i_' + k] = { name:'내 지표: ' + d.label, ind:k, desc:'신호 자리만 가져와요. 청산은 백테스트 창의 손절·목표 값으로 계산돼서 원래 규칙과는 달라요. 장세 자료 없이 계산하므로 차트의 표시와 다를 수 있어요.', params: [], sig:(c) => d.calc(c, k === 'EWS' ? { ...d.params, strict: 0 } : d.params, {})._sig } });
if(LC.indPick){ LC.indPick.PRESETS.push({ name:'내 지표 · 엘리엇 타점', desc:'4시간봉에서 켜세요. 장세에 맞는 타점만 떠요.', builtin:true, inds:[{ key:'VOL' }, { key:'EWS' }] }, { name:'내 지표 · 매매 관리 + 시장 상황판', desc:'일봉에서 켜세요. ① 매매 관리와 ② 시장 상황판을 같이 봐요.', builtin:true, inds:[{ key:'VOL' }, { key:'TBREAK' }, { key:'MKTB', params:{ lines:0 } }] });
  const TG = LC.indPick.TAGS; TG['내 지표'] = [...(TG['내 지표'] || []), 'EWS', 'MKTB']; TG['엘리어트'] = [...(TG['엘리어트'] || []), 'EWS']; TG['엘리엇'] = ['EWS', 'EW', 'EFADE']; TG['타점'] = ['EWS', 'MKTB', 'TBREAK']; TG['하모닉'] = ['EWS']; TG['상황판'] = ['MKTB']; TG['세션'] = [...(TG['세션'] || []), 'MKTB']; TG['스윕'] = [...(TG['스윕'] || []), 'MKTB']; TG['레인지'] = ['MKTB']; TG['장세'] = ['MKTB', 'EWS'] }
LC.IND.ewCore = ewCore; LC.IND.ewHist = hist; LC.IND.ewAbove = aboveMa; LC.IND.ewPrevDay = prevDay; LC.IND.EW = { MARK, TAG, REG, regOkOf };
})();

;
/* js/ind5.js */
/* 내 지표 3차: ③ ICT 스윕·CHoCH 타점 v4.3 (ICT3). 직접 만든 파인 스크립트를 규칙 그대로 옮긴 것.
   봉마다 원본과 같은 순서로 계산해요: 보유 → 지정가 대기 → CHoCH 뒤 FVG/OB → 스윕 뒤 CHoCH → 진입 계획 → 새 스윕 → 취소 → 종료.
   상위 프레임(방향 · 횡보 · POI · 일봉) 값은 원본의 lookahead + [1]처럼 "직전에 마감된 상위 봉" 값만 써요.
   상위 봉은 거래소에서 따로 받고(10분마다 새로), 차트에 있는 구간은 차트 봉을 묶어서 늘 최신으로 맞춰요.
   표의 "지난 신호 성과"는 이 사이트에서 불러온 봉으로 직접 계산한 값이에요 (원본도 같은 방식). */
(() => {
const { DEFS, PARAM_LABEL } = LC.IND;
const hist = (...a) => LC.IND.ewHist ? LC.IND.ewHist(...a) : null;
const GY = '#787b86', OR = '#ff9800', BL = '#2962ff', PU = '#9c27b0', FU = '#e040fb', WH = '#e9ecf2', MU = '#5d606b';
const SH = { kind:'shapes', key:'_sh', color:'#089981', color2:'#f23645', name:'롱 색 / 숏 색' };
const SEC = { '1m':60, '3m':180, '5m':300, '15m':900, '30m':1800, '1h':3600, '2h':7200, '4h':14400, '6h':21600, '8h':28800, '12h':43200, '1d':86400, '3d':259200, '1w':604800 };
const TFN = { '15m':'15분', '1h':'1H', '4h':'4H' };
const fin = x => x != null && isFinite(x);
const px = (x, v) => !fin(x) ? '-' : LC.fmtN ? LC.fmtN(x, v && v.prec != null ? v.prec : LC.autoPrec(x)) : String(x);
/* 파인의 str.tostring(x, "#.##")처럼 끝의 0은 빼요 */
const nf = (x, d) => { if(!fin(x)) return '-'; const s = String(+(+x).toFixed(d)); return s === '-0' ? '0' : s };
const pc = x => nf(x * 100, 2) + '%';
const dirT = d => d === 1 ? '상승' : d === -1 ? '하락' : '중립';
const nz = x => x == null ? NaN : x;

/* ta.atr: 첫 14봉 평균으로 시작하는 RMA */
const atrOf = (B, p = 14) => { const o = new Array(B.length).fill(null); let r = null, s = 0;
  for(let i = 0; i < B.length; i++){ const b = B[i], tr = i === 0 ? b.high - b.low : Math.max(b.high - b.low, Math.abs(b.high - B[i - 1].close), Math.abs(b.low - B[i - 1].close));
    if(r == null){ s += tr; if(i === p - 1){ r = s / p; o[i] = r } } else { r = (r * (p - 1) + tr) / p; o[i] = r } } return o };
/* ta.pivothigh/low(L, L): 봉 i에서 확인되는 i-L 봉. 왼쪽은 같은 값까지 허용, 오른쪽은 더 낮아야(높아야) 해요 */
const pivH = (B, i, L) => { const m = i - L; if(m - L < 0) return null; const x = B[m].high; for(let k = m - L; k <= i; k++){ if(k === m) continue; if(k < m ? B[k].high > x : B[k].high >= x) return null } return x };
const pivL = (B, i, L) => { const m = i - L; if(m - L < 0) return null; const x = B[m].low; for(let k = m - L; k <= i; k++){ if(k === m) continue; if(k < m ? B[k].low < x : B[k].low <= x) return null } return x };
/* ta.highest/lowest(n): 지금 봉 포함 n봉. 봉이 모자라면 null */
const hiN = (B, i, n) => { if(i < n - 1) return null; let x = -Infinity; for(let k = i - n + 1; k <= i; k++) if(B[k].high > x) x = B[k].high; return x };
const loN = (B, i, n) => { if(i < n - 1) return null; let x = Infinity; for(let k = i - n + 1; k <= i; k++) if(B[k].low < x) x = B[k].low; return x };

/* 상위 봉: 거래소에서 받은 봉 + 차트 봉을 묶은 최신 구간. 차트 분봉으로 나눠떨어지지 않으면 받은 봉만 써요 */
const htfBars = (c, tf, cSec, v, lim) => { const s = SEC[tf], can = s >= cSec && s % cSec === 0, net = !!(v && v.market !== 'hl' && v.sym && lim);
  const rows = net ? hist(v.market, v.sym, tf, v, lim) : null, wait = net && rows == null, agg = [];
  if(can){ let cur = null; for(const b of c){ const k = Math.floor(b.time / s) * s; if(!cur || cur.time !== k){ cur = { time:k, open:b.open, high:b.high, low:b.low, close:b.close, volume:+b.volume || 0 }; agg.push(cur) } else { if(b.high > cur.high) cur.high = b.high; if(b.low < cur.low) cur.low = b.low; cur.close = b.close; cur.volume += +b.volume || 0 } } }
  if(!rows || !rows.length) return { bars: agg, wait };
  if(!agg.length) return { bars: rows, wait };
  const t0 = c[0].time % s === 0 ? agg[0].time : (agg[1] ? agg[1].time : Infinity);
  return { bars: rows.filter(r => r.time < t0).concat(agg.filter(a => a.time >= t0)), wait } };
/* 차트 봉마다 "직전에 마감된 상위 봉" 번호 (lookahead + [1]) */
const prevIdx = (B, s, c) => { const o = new Int32Array(c.length); let j = 0;
  for(let i = 0; i < c.length; i++){ const t = c[i].time; while(j + 1 < B.length && B[j + 1].time <= t) j++; o[i] = !B.length || B[j].time > t ? -1 : B[j].time === Math.floor(t / s) * s ? j - 1 : j } return o };
/* 차트 봉이 마감될 때 이미 마감된 상위(또는 같은) 봉 번호 (lookahead 없음) */
const closedIdx = (B, s, c, cSec) => { const o = new Int32Array(c.length); let j = 0;
  for(let i = 0; i < c.length; i++){ const te = c[i].time + cSec; while(j < B.length && B[j].time + s <= te) j++; o[i] = j - 1 } return o };

/* f_struct: 외부 고·저점으로만 추세를 봐요 (내부 고·저점은 유동성) */
function fStruct(B, L){ const N = B.length, D = new Array(N), RH = new Array(N), RL = new Array(N);
  let d = 0, hL = null, lL = null, loH = null, hiL = null, extL = null, extH = null, legHi = null, legLo = null;
  for(let i = 0; i < N; i++){ const b = B[i], ph = pivH(B, i, L), pl = pivL(B, i, L), lowL = loN(B, i, L), highL = hiN(B, i, L);
    if(ph != null){ hL = ph; loH = lowL } else if(loH != null) loH = Math.min(loH, b.low);
    if(pl != null){ lL = pl; hiL = highL } else if(hiL != null) hiL = Math.max(hiL, b.high);
    legHi = legHi == null ? b.high : Math.max(legHi, b.high); legLo = legLo == null ? b.low : Math.min(legLo, b.low);
    if(d === 1 && extL != null && b.close < extL){ d = -1; extH = legHi; legLo = b.low; lL = null }
    else if(d === -1 && extH != null && b.close > extH){ d = 1; extL = legLo; legHi = b.high; hL = null }
    else { if(d >= 0 && hL != null && b.close > hL){ if(d === 0) legHi = b.high; d = 1; extL = loH; hL = null }
      if(d <= 0 && lL != null && b.close < lL){ if(d === 0) legLo = b.low; d = -1; extH = hiL; lL = null } }
    D[i] = d; RH[i] = d === 1 ? legHi : d === -1 ? extH : null; RL[i] = d === 1 ? extL : d === -1 ? legLo : null }
  return { D, RH, RL } }
/* f_htf: 방향, 레인지(외부 고·저점 사이, 없으면 최근 n봉), 최근 24봉 동안 방향이 뒤집힌 횟수. 봉마다의 값 (쓸 때는 직전 봉 것) */
function fHtf(B, L, n){ const S = fStruct(B, L), N = B.length, o = new Array(N), ch = new Array(N); let run = 0;
  for(let i = 0; i < N; i++){ ch[i] = i > 0 && S.D[i] !== S.D[i - 1] ? 1 : 0; run += ch[i]; if(i >= 24) run -= ch[i - 24];
    const okR = S.RH[i] != null && S.RL[i] != null && S.RH[i] > S.RL[i];
    o[i] = { d: S.D[i], hi: okR ? S.RH[i] : hiN(B, i, n), lo: okR ? S.RL[i] : loN(B, i, n), fl: i >= 23 ? run : null } }
  return o }
/* f_poiZ: 상위 FVG + 그 FVG를 만든 첫 봉(OB)까지를 한 구역으로 최대 10개. 몸통 마감으로 끝이 뚫리면 지우고, 처음 닿으면 OB 부분만 빼요.
   안 쓴 구역이 stack개 이상이면 가장 깊은 것, 아니면 지금가에 가장 가까운 것 */
function poiZ(B, maxZ, obOnce, stack){ const N = B.length, o = new Array(N), bz = [], sz = [];
  for(let i = 0; i < N; i++){ const b = B[i];
    for(let k = bz.length - 1; k >= 0; k--){ const z = bz[k]; if(b.close < z.b) bz.splice(k, 1); else if(b.low <= z.t){ if(z.u === 0 && obOnce) z.b = z.f; z.u++ } }
    for(let k = sz.length - 1; k >= 0; k--){ const z = sz[k]; if(b.close > z.t) sz.splice(k, 1); else if(b.high >= z.b){ if(z.u === 0 && obOnce) z.t = z.f; z.u++ } }
    if(i >= 2){ const b1 = B[i - 1], b2 = B[i - 2];
      if(b.low > b2.high && b1.close > b1.open){ bz.push({ t: b.low, f: b2.high, b: b2.low, u: 0 }); if(bz.length > maxZ) bz.shift() }
      if(b.high < b2.low && b1.close < b1.open){ sz.push({ t: b2.high, f: b2.low, b: b.high, u: 0 }); if(sz.length > maxZ) sz.shift() } }
    let nbT = null, nbB = null, dbT = null, dbB = null, nbU = 0, nsT = null, nsB = null, dsT = null, dsB = null, nsU = 0;
    for(const z of bz) if(z.b < b.close){ if(nbT == null || z.t > nbT){ nbT = z.t; nbB = z.b } if(z.u === 0){ nbU++; if(dbT == null || z.t < dbT){ dbT = z.t; dbB = z.b } } }
    for(const z of sz) if(z.t > b.close){ if(nsB == null || z.b < nsB){ nsB = z.b; nsT = z.t } if(z.u === 0){ nsU++; if(dsB == null || z.b > dsB){ dsB = z.b; dsT = z.t } } }
    const bS = nbU >= stack, sS = nsU >= stack;
    o[i] = { bT: bS ? dbT : nbT, bB: bS ? dbB : nbB, sT: sS ? dsT : nsT, sB: sS ? dsB : nsB } }
  return o }

/* CHoCH 다리 안에서 가장 최근 FVG / OB (지금 봉부터 거꾸로) */
const fvgUp = (c, i, nn, mz) => { if(mz == null) return null; for(let k = 0; k <= nn; k++){ const j = i - k; if(j - 2 < 0) continue; if(c[j].low > c[j - 2].high && c[j].low - c[j - 2].high >= mz) return { t: c[j].low, b: c[j - 2].high, o: c[j - 2].low } } return null };
const fvgDn = (c, i, nn, mz) => { if(mz == null) return null; for(let k = 0; k <= nn; k++){ const j = i - k; if(j - 2 < 0) continue; if(c[j].high < c[j - 2].low && c[j - 2].low - c[j].high >= mz) return { t: c[j - 2].low, b: c[j].high, o: c[j - 2].high } } return null };
const obUp = (c, i, nn) => { for(let k = 0; k <= nn + 3; k++){ const j = i - k; if(j < 0) break; if(c[j].close < c[j].open) return { t: c[j].high, b: c[j].low } } return null };
const obDn = (c, i, nn) => { for(let k = 0; k <= nn + 3; k++){ const j = i - k; if(j < 0) break; if(c[j].close > c[j].open) return { t: c[j].high, b: c[j].low } } return null };
/* 1차 목표: 진입 전 고점/저점 → 너무 가까우면 레인지 50% → 그것도 가까우면 2차 목표 하나로 */
const fTp1 = (d, e, lx, mid, opp, minD) => { const g = x => x == null ? NaN : d === 1 ? x - e : e - x, gL = g(lx), gM = g(mid), gO = g(opp); return gL >= minD && gL < gO ? lx : gM >= minD && gM < gO ? mid : opp };
const kstH = t => (((t + 32400) % 86400) + 86400) % 86400 / 3600;
const inSes = (h, s, e) => { s = +s; e = +e; return s === e ? false : s < e ? h >= s && h < e : h >= s || h < e };

function ict(c, p, st, v){
  const n = c.length, sig = new Array(n).fill(0), R = Math.round;
  const cSec = (v && SEC[v.tf]) || (n > 1 ? c[1].time - c[0].time : 300), tfOk = cSec <= 900;
  if(!tfOk) return { x: [], _sh:{ panel:[['안내', '1분~15분봉 차트에서 사용하세요 (5분봉 권장)', 'd']] }, _sig: sig, _st:{ tfOk: false } };
  if(n < 30) return { x: [], _sh:{ panel:[['안내', '봉이 모자라요', GY]] }, _sig: sig, _st:{ tfOk: true } };
  /* ── 입력 ── */
  const auto = +p.tfAuto !== 0, biasTf = auto ? (cSec <= 60 ? '1h' : '4h') : (+p.biasTf === 60 ? '1h' : '4h'), chopTf = auto ? (cSec <= 60 ? '15m' : '1h') : '1h',
    poiTf = auto ? (cSec <= 60 ? '15m' : cSec <= 300 ? '1h' : '4h') : (+p.poiTf === 15 ? '15m' : +p.poiTf === 240 ? '4h' : '1h'), fTxt = TFN[biasTf], cTxt = TFN[chopTf];
  const dirBoth = +p.dirM !== 0, hSw = Math.max(1, R(+p.hSw)), rngN = Math.max(5, R(+p.rngN)), usePD = +p.usePD !== 0, pdHigh = +p.pdSel === 1, chopN = Math.max(1, R(+p.chopN)), useBtc = +p.useBtc !== 0;
  const recl = Math.max(1, R(+p.recl)), chWave = +p.chM === 0, waveN = Math.max(2, R(+p.waveN)), sL = Math.max(1, R(+p.swL)), mssN = Math.max(3, R(+p.mssN)), pdTol = +p.pdTol, fvgMin = +p.fvgMin, entMid = +p.entM === 1, fillN = Math.max(1, R(+p.fillN)), usePdPool = +p.pdPool !== 0;
  const oppBlk = +p.oppBlk !== 0, oppN = Math.max(1, R(+p.oppN)), capTp = +p.capTp !== 0, stackN = Math.max(2, R(+p.stackN)), showPoi = +p.showPoi !== 0, modeSel = R(+p.modeSel), poiOne = +p.poiOne !== 0, maxRe = Math.max(1, R(+p.maxRe)),
    slowBe = +p.slowBe !== 0, slowN = Math.max(2, R(+p.slowN)), slowR = +p.slowR, useInv = +p.useInv !== 0, useTl = +p.useTl !== 0, useIdm = +p.useIdm !== 0, tgtN = Math.max(10, R(+p.tgtN));
  const slBuf = +p.slBuf, minMult = +p.minMult, minTp = +p.minTp, minRR = +p.minRR, tp1Pct = +p.tp1Pct, beMove = +p.beMove !== 0, feePct = +p.fee;
  const maxDay = Math.max(1, R(+p.maxDay)), timeEx = +p.timeEx !== 0, maxLoss = Math.max(1, R(+p.maxLoss)), pumpBlk = +p.pumpBlk !== 0;
  const showBg = +p.bg !== 0, showPools = +p.pools !== 0, showTbl = +p.tbl !== 0, showSkip = +p.skip !== 0, full = +p.tblM === 1, showZn = +p.zn !== 0, showStr = +p.str !== 0, showSwDot = +p.swDot !== 0;
  const MODE = ['둘 다 (킬존 스윕 + POI 안 스윕)', '아서 (POI 안 스윕만, 종일)', '세션 (킬존 스윕만)'][modeSel] || '';
  /* ── 상위 프레임 ── */
  let wait = false; const G = (tf, lim) => { const r = htfBars(c, tf, cSec, v, lim); if(r.wait) wait = true; return r.bars };
  const Bb = G(biasTf, 1000), Bc = chopTf === biasTf ? Bb : G(chopTf, 1000), Bp = poiTf === biasTf ? Bb : poiTf === chopTf ? Bc : G(poiTf, 1000), Bd = G('1d', 1000),
    B5 = 300 % cSec === 0 ? htfBars(c, '5m', cSec, null, 0).bars : G('5m', 300), Bh = biasTf === '1h' ? Bb : chopTf === '1h' ? Bc : poiTf === '1h' ? Bp : G('1h', 1000);
  const Hb = fHtf(Bb, hSw, rngN), Hc = Bc === Bb ? Hb : fHtf(Bc, hSw, rngN), PZ = poiZ(Bp, 10, poiOne, stackN), DA = atrOf(Bd, 14);
  const R5 = B5.map((b, k) => { if(k < 11) return null; let s = 0; for(let q = k - 11; q <= k; q++) s += (B5[q].high - B5[q].low) / B5[q].close; return s / 12 });
  const cv = [0]; Bh.forEach((b, k) => cv.push(cv[k] + (+b.volume || 0)));
  const HX = Bh.map((b, k) => { const s24 = k >= 23 ? cv[k + 1] - cv[k - 23] : null, s192 = k >= 191 ? cv[k + 1] - cv[k - 191] : null;
    return { chg: k >= 24 ? b.close / Bh[k - 24].close - 1 : null, vx: s24 != null && s192 != null && s192 - s24 > 0 ? s24 * 7 / (s192 - s24) : null } });
  const isBtc = !!(v && v.sym && /^BTC/.test(v.sym));
  let Ht = null, it = null; if(useBtc && !isBtc && v && v.market !== 'hl'){ const rows = hist('futures', 'BTCUSDT', biasTf, v, 1000); if(rows == null) wait = true; else if(rows.length){ Ht = fHtf(rows, hSw, rngN); it = prevIdx(rows, SEC[biasTf], c) } }
  const ib = prevIdx(Bb, SEC[biasTf], c), ic = prevIdx(Bc, SEC[chopTf], c), ip = prevIdx(Bp, SEC[poiTf], c), id = prevIdx(Bd, 86400, c), i5 = closedIdx(B5, 300, c, cSec), ih = closedIdx(Bh, 3600, c, cSec);
  const atr = atrOf(c, 14);
  /* ── 스윕 감지 (꼬리로 넘고 종가는 다시 안쪽). 레벨마다 상태를 따로 가져요 ── */
  const mkSw = lo => { let ext = null, b0 = null, used = false; return (i, b, lvl, act, nd) => { let hit = false, hx = null;
    if(nd){ ext = null; b0 = null; used = false }
    if(lvl != null && !used){ const over = lo ? b.low < lvl : b.high > lvl;
      if(!act){ if(over) used = true }
      else { if(over){ if(ext == null) b0 = i; ext = ext == null ? (lo ? b.low : b.high) : lo ? Math.min(ext, b.low) : Math.max(ext, b.high) }
        if(ext != null){ if(lo ? b.close > lvl : b.close < lvl){ hit = true; hx = ext; used = true; ext = null; b0 = null } else if(i - b0 >= recl - 1){ used = true; ext = null; b0 = null } } } }
    return [hit, hx] } };
  const swAL = mkSw(true), swAH = mkSw(false), swLL = mkSw(true), swLH = mkSw(false), swPL = mkSw(true), swPH = mkSw(false);
  /* ── 상태 ── */
  let asiaH = null, asiaL = null, lonH = null, lonL = null, asiaDone = false, lonDone = false;
  let upRun = 0, upRunHi = null, waveHi = null, dnRun = 0, dnRunLo = null, waveLo = null, lastPH = null, lastPL = null;
  let pl1 = null, pl2 = null, pl1B = null, pl2B = null, ph1 = null, ph2 = null, ph1B = null, ph2B = null, tlLoUsed = false, tlHiUsed = false, idLoUsed = false, idHiUsed = false;
  let stt = 0, dir = 0, ct = false, sName = '', sPool = 0, sEnt = 0, sPoi = false, sKz = false, sZone = null, lastZone = null, zoneCnt = 0, zOb = null, hBar = null, mfe = 0,
    sExt = null, tMid = NaN, tOpp = NaN, chLvl = null, chLim = null, legX = null, sBar = null, mBar = null, fBar = null, zTop = null, zBot = null, zKind = '',
    ent = null, sl = null, curSL = null, risk = null, tp1 = null, tp2 = null, mult = null, widened = false, tp1Hit = false, real = 0;
  const rejN = [], rejC = [], rej = k => { const x = rejN.indexOf(k); if(x < 0){ rejN.push(k); rejC.push(1) } else rejC[x]++ };
  let nSw = 0, nSet = 0, nFil = 0, nDay = 0, nDays = 0, dayLoss = 0, dayStop = false, nT = 0, nW = 0, sumR = 0, sumWin = 0, sumLoss = 0;
  const cN = new Array(13).fill(0), cW = new Array(13).fill(0), cR = new Array(13).fill(0), eN = [0, 0, 0, 0], eR = [0, 0, 0, 0];
  const boxes = [], lines = [], texts = [], marks = [], dots = [], ev = {}, bgs = [], segs = {}, poolLines = [];
  let pl = null, planTxt = '', bgCur = null;
  /* 유동성 선: 값이 이어지는 동안 한 줄 (파인의 plot.style_linebr) */
  const seg = (k, val, t, col, a) => { const s = segs[k]; if(val == null || !fin(val)){ segs[k] = null; return } if(s && s.p === val){ s.t2 = t; return } segs[k] = { t1: t, t2: t, p: val, col, a, w: 1, key: k }; poolLines.push(segs[k]) };
  let h4Dir = null, h1Dir = null, btcDir = null, biasDir = 0, chop = false, h4Mid = null, pdh = null, pdl = null, dAtr = null, avgR5 = null, chg24 = null, volX24 = null, pump = false, poiBT = null, poiBB = null, poiST = null, poiSB = null;
  const DBG = Array.isArray(p._dbg) ? p._dbg : null;   /* 교차 확인용 기록 (테스트에서만) */
  let inAsia = false, inLonW = false, inNyW = false, inSb = false, inLunch = false, inNyPm = false;
  for(let i = 0; i < n; i++){ const b = c[i], t = b.time, h = kstH(t), nd = i > 0 && Math.floor(t / 86400) !== Math.floor(c[i - 1].time / 86400);
    /* 상위 프레임 값 (직전 마감 봉) */
    const hb = ib[i] >= 0 ? Hb[ib[i]] : null, hc = ic[i] >= 0 ? Hc[ic[i]] : null; h4Dir = hb ? hb.d : null; h1Dir = hc ? hc.d : null;
    const h4Hi = hb ? hb.hi : null, h4Lo = hb ? hb.lo : null, h1Hi = hc ? hc.hi : null, h1Lo = hc ? hc.lo : null, h1Fl = hc ? hc.fl : null;
    const dd = id[i]; pdh = dd >= 0 ? Bd[dd].high : null; pdl = dd >= 0 ? Bd[dd].low : null; dAtr = dd >= 0 ? DA[dd] : null; const pdm = fin(pdh) && fin(pdl) ? (pdh + pdl) / 2 : null;
    avgR5 = i5[i] >= 0 ? R5[i5[i]] : null; const hx = ih[i] >= 0 ? HX[ih[i]] : null; chg24 = hx ? hx.chg : null; volX24 = hx ? hx.vx : null;
    h4Mid = pdHigh ? (fin(h4Hi) && fin(h4Lo) ? (h4Hi + h4Lo) / 2 : null) : (fin(h1Hi) && fin(h1Lo) ? (h1Hi + h1Lo) / 2 : null);
    const pz = ip[i] >= 0 ? PZ[ip[i]] : null; poiBT = pz ? pz.bT : null; poiBB = pz ? pz.bB : null; poiST = pz ? pz.sT : null; poiSB = pz ? pz.sB : null;
    pump = fin(chg24) && fin(volX24) && chg24 >= 0.05 && volX24 >= 3; chop = fin(h1Fl) && h1Fl >= chopN;
    btcDir = Ht && it[i] >= 0 ? Ht[it[i]].d : null; const btcOkL = isBtc || !useBtc || btcDir === 1, btcOkS = isBtc || !useBtc || btcDir === -1;
    biasDir = chop ? 0 : h4Dir === 1 && btcOkL ? 1 : h4Dir === -1 && btcOkS ? -1 : 0;
    /* 세션과 유동성 풀 (한국 시간). 하루 기준은 거래소 일봉 (UTC 0시 = 한국 9시) */
    inAsia = inSes(h, p.aS, p.aE); inLonW = inSes(h, p.lwS, p.lwE); const inLonR = inSes(h, p.lrS, p.lrE); inNyW = inSes(h, p.nwS, p.nwE); inSb = inSes(h, p.sbS, p.sbE); const inFlat = inSes(h, p.fS, p.fE); inLunch = inSes(h, 19, 21); inNyPm = inSes(h, 3.5, 6);
    if(nd){ asiaH = asiaL = lonH = lonL = null; asiaDone = lonDone = false }
    if(inAsia){ asiaH = asiaH == null ? b.high : Math.max(asiaH, b.high); asiaL = asiaL == null ? b.low : Math.min(asiaL, b.low) } else if(asiaH != null) asiaDone = true;
    if(inLonR){ lonH = lonH == null ? b.high : Math.max(lonH, b.high); lonL = lonL == null ? b.low : Math.min(lonL, b.low) } else if(lonH != null) lonDone = true;
    const asiaMid = asiaH != null ? (asiaH + asiaL) / 2 : null, lonMid = lonH != null ? (lonH + lonL) / 2 : null;
    /* CHoCH 기준선: 반대 색 캔들 waveN개 이상이 한 파동, 그 파동의 고점/저점 */
    if(b.close > b.open){ upRun++; upRunHi = upRun === 1 ? b.high : Math.max(upRunHi, b.high) } else { if(upRun >= waveN) waveHi = Math.max(upRunHi, b.high); upRun = 0 }
    if(b.close < b.open){ dnRun++; dnRunLo = dnRun === 1 ? b.low : Math.min(dnRunLo, b.low) } else { if(dnRun >= waveN) waveLo = Math.min(dnRunLo, b.low); dnRun = 0 }
    const pvH = pivH(c, i, sL), pvL = pivL(c, i, sL); if(pvH != null) lastPH = pvH; if(pvL != null) lastPL = pvL;
    /* 세션 풀 스윕 */
    const actLon = inLonW && asiaDone, actNy = inNyW && lonDone;
    const [bAsia, xAsiaL] = swAL(i, b, asiaDone ? asiaL : null, actLon, nd), [sAsia, xAsiaH] = swAH(i, b, asiaDone ? asiaH : null, actLon, nd),
      [bLon, xLonL] = swLL(i, b, lonDone ? lonL : null, actNy, nd), [sLon, xLonH] = swLH(i, b, lonDone ? lonH : null, actNy, nd),
      [bPd, xPdl] = swPL(i, b, pdl, actNy && usePdPool, nd), [sPd, xPdh] = swPH(i, b, pdh, actNy && usePdPool, nd);
    let swDir = 0, swExt = null, swLvl = null, swMid = null, swOpp = null, swName = '', swPool = 0;
    if(bPd){ swDir = 1; swExt = xPdl; swLvl = pdl; swMid = pdm; swOpp = pdh; swName = '전일 저점(PDL)'; swPool = 2 }
    else if(bLon){ swDir = 1; swExt = xLonL; swLvl = lonL; swMid = lonMid; swOpp = lonH; swName = '런던 저점'; swPool = 1 }
    else if(bAsia){ swDir = 1; swExt = xAsiaL; swLvl = asiaL; swMid = asiaMid; swOpp = asiaH; swName = '아시아 저점'; swPool = 0 }
    const anyBear = sPd || sLon || sAsia;
    if(anyBear && swDir === 1) swDir = 0;
    else if(sPd){ swDir = -1; swExt = xPdh; swLvl = pdh; swMid = pdm; swOpp = pdl; swName = '전일 고점(PDH)'; swPool = 2 }
    else if(sLon){ swDir = -1; swExt = xLonH; swLvl = lonH; swMid = lonMid; swOpp = lonL; swName = '런던 고점'; swPool = 1 }
    else if(sAsia){ swDir = -1; swExt = xAsiaH; swLvl = asiaH; swMid = asiaMid; swOpp = asiaL; swName = '아시아 고점'; swPool = 0 }
    /* 추가 스윕: 추세선 유동성, 내부 고·저 (세션 풀 스윕이 없는 봉에서만) */
    if(pvL != null){ pl2 = pl1; pl2B = pl1B; pl1 = pvL; pl1B = i - sL; tlLoUsed = false; idLoUsed = false }
    if(pvH != null){ ph2 = ph1; ph2B = ph1B; ph1 = pvH; ph1B = i - sL; tlHiUsed = false; idHiUsed = false }
    const tlLo = pl2 != null && pl1 > pl2 && pl1B !== pl2B ? pl1 + (pl1 - pl2) / (pl1B - pl2B) * (i - pl1B) : null;
    const tlHi = ph2 != null && ph1 < ph2 && ph1B !== ph2B ? ph1 + (ph1 - ph2) / (ph1B - ph2B) * (i - ph1B) : null;
    const kzNow = inLonW || inNyW, inBPoi = poiBT != null && b.low <= poiBT && b.close >= poiBB, inSPoi = poiSB != null && b.high >= poiSB && b.close <= poiST;
    const lwN = loN(c, i, oppN), hgN = hiN(c, i, oppN), nearBPoi = poiBT != null && lwN != null && lwN <= poiBT && b.close >= poiBB, nearSPoi = poiSB != null && hgN != null && hgN >= poiSB && b.close <= poiST;
    const actLo = modeSel === 2 ? kzNow : modeSel === 1 ? inBPoi : kzNow || inBPoi, actHi = modeSel === 2 ? kzNow : modeSel === 1 ? inSPoi : kzNow || inSPoi;
    const tlLoSw = useTl && actLo && !tlLoUsed && tlLo != null && b.low < tlLo && b.close > tlLo, tlHiSw = useTl && actHi && !tlHiUsed && tlHi != null && b.high > tlHi && b.close < tlHi;
    const idLoSw = useIdm && actLo && !idLoUsed && pl1 != null && b.low < pl1 && b.close > pl1, idHiSw = useIdm && actHi && !idHiUsed && ph1 != null && b.high > ph1 && b.close < ph1;
    const rngHi = hiN(c, i, tgtN), rngLo = loN(c, i, tgtN), sessAny = bPd || bLon || bAsia || anyBear, xBull = tlLoSw || idLoSw, xBear = tlHiSw || idHiSw;
    if(!sessAny && xBull && !xBear){ swDir = 1; swExt = b.low; swLvl = tlLoSw ? tlLo : pl1; swOpp = rngHi; swMid = rngHi != null ? (b.low + rngHi) / 2 : null; swName = tlLoSw ? '추세선 유동성' : '내부 저점(IDM)'; swPool = tlLoSw ? 3 : 4 }
    if(!sessAny && xBear && !xBull){ swDir = -1; swExt = b.high; swLvl = tlHiSw ? tlHi : ph1; swOpp = rngLo; swMid = rngLo != null ? (b.high + rngLo) / 2 : null; swName = tlHiSw ? '추세선 유동성' : '내부 고점(IDM)'; swPool = tlHiSw ? 3 : 4 }
    if(tlLoSw) tlLoUsed = true; if(tlHiSw) tlHiUsed = true; if(idLoSw) idLoUsed = true; if(idHiSw) idHiUsed = true;
    if(nd){ nDay = 0; nDays++; dayLoss = 0; dayStop = false }
    const legN = stt === 1 || stt === 2 ? Math.min(Math.max(i - sBar, 0), 60) : 0, mz = atr[i] != null ? fvgMin * atr[i] : null;
    let res = null, endWhy = '', endKind = 0, cancelWhy = '', planNow = false, mktNow = false, evSetup = false, evFill = false;
    const feeR = !fin(risk) || risk === 0 ? 0 : feePct / 100 * ent / risk, single = tp1 === tp2 || tp1Pct >= 100 || tp1Pct <= 0, w1 = single ? 1 : tp1Pct / 100;
    /* ── 4: 보유 중 ── */
    if(stt === 4){ mfe = Math.max(mfe, dir === 1 ? b.high - ent : ent - b.low);
      const hitSL = dir === 1 ? b.low <= curSL : b.high >= curSL, hitT1 = !tp1Hit && (dir === 1 ? b.high >= tp1 : b.low <= tp1), hitT2 = dir === 1 ? b.high >= tp2 : b.low <= tp2, r1 = Math.abs(tp1 - ent) / risk, r2 = Math.abs(tp2 - ent) / risk;
      if(hitSL){ const slR = (dir === 1 ? curSL - ent : ent - curSL) / risk; res = real + (1 - (tp1Hit ? w1 : 0)) * slR - feeR; endWhy = tp1Hit ? (slR >= 0 ? '1차 익절 후 본절 청산' : '1차 익절 후 손절') : '손절'; endKind = tp1Hit ? 1 : 0 }   /* 같은 봉에서 손절과 익절이 겹치면 손절 (보수적) */
      else { if(hitT1){ tp1Hit = true; if(single){ res = r1 - feeR; endWhy = '목표 도달'; endKind = 2 } else { real = w1 * r1; if(beMove){ curSL = ent; if(pl) pl.lS.p = ent } } }
        if(res == null && tp1Hit && hitT2){ res = real + (1 - w1) * r2 - feeR; endWhy = '2차 목표 도달'; endKind = 2 }
        if(res == null && inFlat && timeEx){ const cr = (dir === 1 ? b.close - ent : ent - b.close) / risk; res = real + (1 - (tp1Hit ? w1 : 0)) * cr - feeR; endWhy = '시간 청산'; endKind = 3 } } }
    /* 느린 진행 → 본절 (수익 중일 때만) */
    if(stt === 4 && res == null && slowBe && !tp1Hit && curSL !== ent && i - hBar >= slowN && mfe < slowR * risk && (dir === 1 ? b.close > ent : b.close < ent)){ curSL = ent; if(pl) pl.lS.p = ent; planTxt += '\n느린 진행 → 손절을 본절로 이동' }
    /* ── 3: 지정가 대기 ── */
    if(stt === 3){ const filled = dir === 1 ? b.low <= ent : b.high >= ent, missed = dir === 1 ? b.high >= tp2 : b.low <= tp2;
      if(filled){ stt = 4; evFill = true; tp1Hit = false; real = 0; curSL = sl; hBar = i; mfe = 0; if(dir === 1 ? b.low <= sl : b.high >= sl){ res = -1 - feeR; endWhy = '손절 (진입한 봉에서)' } }
      else if(missed) cancelWhy = '리테스트 없이 목표 도달 (놓침)';
      else if(i - fBar >= fillN) cancelWhy = '리테스트 시간 초과';
      else if(inFlat && timeEx) cancelWhy = '진입 시간 종료';
      else { legX = dir === 1 ? Math.max(legX, b.high) : Math.min(legX, b.low); tp1 = fTp1(dir, ent, legX, tMid, tp2, minTp / 100 * ent); if(pl) pl.l1.p = tp1 } }   /* 진입 전 고점/저점이 갱신되면 1차 목표도 따라가요 */
    /* ── 2: CHoCH 다음 봉에서 FVG 확인, 없으면 OB ── */
    if(stt === 2){ legX = dir === 1 ? Math.max(legX, b.high) : Math.min(legX, b.low);
      const F = dir === 1 ? fvgUp(c, i, legN, mz) : fvgDn(c, i, legN, mz), O = F ? null : dir === 1 ? obUp(c, i, legN) : obDn(c, i, legN);
      if(F){ zTop = F.t; zBot = F.b; zKind = 'FVG'; zOb = F.o; planNow = true } else if(O){ zTop = O.t; zBot = O.b; zKind = 'OB'; zOb = null; planNow = true } else cancelWhy = 'CHoCH 다리에 FVG/OB 없음' }
    /* ── 1: 스윕 후 CHoCH 대기 ── */
    if(stt === 1){ legX = dir === 1 ? Math.max(legX, b.high) : Math.min(legX, b.low);
      const backOut = dir === 1 ? b.close < sExt : b.close > sExt;   /* 스윕 끝(이전까지 가장 깊은 꼬리)을 몸통으로 넘어야 이탈 */
      if(dir === 1 && b.low < sExt) sExt = b.low; if(dir === -1 && b.high > sExt) sExt = b.high;
      const choch = dir === 1 ? b.close > chLvl : b.close < chLvl, inHalf = dir === 1 ? b.close <= chLim : b.close >= chLim;
      if(backOut) cancelWhy = '스윕 끝 밖에서 몸통 마감 (이탈)';
      else if(choch && !inHalf) cancelWhy = 'CHoCH가 50% 바깥 (손익비 나쁨)';
      else if(choch){ mBar = i; const F = dir === 1 ? fvgUp(c, i, legN, mz) : fvgDn(c, i, legN, mz); if(F){ zTop = F.t; zBot = F.b; zKind = 'FVG'; zOb = F.o; planNow = true } else stt = 2 }
      else { const IV = useInv && inHalf ? (dir === 1 ? fvgDn(c, i, 30, mz) : fvgUp(c, i, 30, mz)) : null;
        if(IV && (dir === 1 ? b.close > IV.t && c[i - 1].close <= IV.t && IV.b > sExt : b.close < IV.b && c[i - 1].close >= IV.b && IV.t < sExt)){ mBar = i; zTop = IV.t; zBot = IV.b; zKind = '역FVG'; zOb = null; mktNow = true; planNow = true }   /* 되돌림 중의 반대 FVG를 몸통으로 뚫고 마감 → 그 마감에 바로 진입 */
        else if(i - sBar >= mssN) cancelWhy = 'CHoCH 없음 (시간 초과)' } }
    /* ── 진입 계획 ── */
    if(planNow){ ent = mktNow ? b.close : entMid ? (zTop + zBot) / 2 : dir === 1 ? zTop : zBot;
      const entOk = mktNow || (dir === 1 ? ent < b.close : ent > b.close);
      /* FVG로 진입하면 FVG가 OB까지 다 채워질 수 있으므로 손절은 OB와 스윕 끝 중 더 바깥 */
      const slBase = mktNow ? sExt : dir === 1 ? Math.min(sExt, zOb != null ? zOb : zBot) : Math.max(sExt, zOb != null ? zOb : zTop), av = nz(atr[i]);
      const slRaw = dir === 1 ? slBase - slBuf * av : slBase + slBuf * av, minD = avgR5 == null ? 0 : minMult * avgR5 * ent, d0 = Math.abs(ent - slRaw);
      widened = d0 < minD; risk = Math.max(d0, minD); sl = dir === 1 ? ent - risk : ent + risk; mult = !fin(avgR5) || avgR5 === 0 ? null : risk / (avgR5 * ent);
      tp2 = ct ? tMid : tOpp;
      if(capTp && dir === -1 && poiBT != null && poiBT < ent && poiBT > tp2) tp2 = poiBT;
      if(capTp && dir === 1 && poiSB != null && poiSB > ent && poiSB < tp2) tp2 = poiSB;
      const g2 = dir === 1 ? tp2 - ent : ent - tp2; tp1 = fTp1(dir, ent, legX, tMid, tp2, minTp / 100 * ent);
      if(!entOk) cancelWhy = '가격이 이미 진입 자리 아래/위로 지나감';
      else if(!fin(g2) || !fin(risk) || risk <= 0) cancelWhy = '자료 부족 (상위 프레임·ATR 준비 중)';
      else if(g2 < minTp / 100 * ent) cancelWhy = `익절 폭 부족 (${nf(minTp, 4)}% 미만)`;
      else if(g2 / risk < minRR) cancelWhy = `손익비 부족 (${nf(g2 / risk, 1)}R)`;
      else { stt = mktNow ? 4 : 3; sEnt = mktNow ? 1 : 0; fBar = i; evSetup = true;
        if(mktNow){ evFill = true; tp1Hit = false; real = 0; curSL = sl; hBar = i; mfe = 0 }
        const rr1 = Math.abs(tp1 - ent) / risk, rr2 = g2 / risk, fR = feePct / 100 * ent / risk, L = dir === 1 ? '롱' : '숏';
        planTxt = `${L} 셋업 · ${sName} 스윕 → CHoCH → ${zKind}`;
        if(ct) planTxt += '\n역추세라 목표는 레인지 50%까지만';
        planTxt += `\n진입 ${px(ent, v)}${mktNow ? ' (시장가, 역FVG 몸통 관통)' : ` (지정가, ${zKind})`}`;
        planTxt += `\n손절 ${px(sl, v)} (${pc(risk / ent)}, 5분봉 평균 폭의 ${nf(mult, 1)}배)`;
        if(widened) planTxt += '\n  구조상 손절이 너무 좁아 최소 폭으로 넓혔습니다';
        if(tp1 !== tp2) planTxt += `\n1차 ${px(tp1, v)} (${nf(rr1, 1)}R) → 일부 익절 + 본절`;
        planTxt += `\n${tp1 !== tp2 ? '2차 ' : '목표 '}${px(tp2, v)} (${nf(rr2, 1)}R, ${pc(g2 / ent)})`;
        planTxt += `\n본전에 필요한 승률 ${nf((1 + fR) / (rr2 + 1) * 100, 0)}% (수수료 포함)`;
        planTxt += `\n${fTxt} ${dirT(h4Dir)} · ${cTxt} ${dirT(h1Dir)}${isBtc || !useBtc ? '' : ' · BTC ' + dirT(btcDir)}`;
        /* 차트를 가리지 않는 표시: 진입 봉부터 얇은 선, 옅은 구역 */
        const u = dir === 1 ? 'u' : 'd', t2 = c[Math.min(i + 1, n - 1)].time;
        pl = { zone: { t1: c[Math.max(0, i - 2)].time, t2, hi: Math.max(zTop, zBot), lo: Math.min(zTop, zBot), col: u, a: .06 },
          lE: { t1: t, t2, p: ent, col: u, a: .8, w: 1 }, lS: { t1: t, t2, p: sl, col: dir === 1 ? 'd' : 'u', a: .7, w: 1, dash: true },
          l1: { t1: t, t2, p: tp1, col: u, a: .6, w: 1, dot: true }, l2: { t1: t, t2, p: tp2, col: u, a: .7, w: 1, dash: true },
          bTP: showZn ? { t1: t, t2, hi: Math.max(tp2, ent), lo: Math.min(tp2, ent), col: 'u', a: .06 } : null, bSL: showZn ? { t1: t, t2, hi: Math.max(ent, sl), lo: Math.min(ent, sl), col: 'd', a: .06 } : null,
          info: { time: t, price: dir === 1 ? b.high : b.low, up: dir === 1, text: 'ⓘ', col: u, tip: planTxt, off: 2 } };
        boxes.push(pl.zone); if(pl.bTP) boxes.push(pl.bTP, pl.bSL); lines.push(pl.lE, pl.lS, pl.l1, pl.l2); texts.push(pl.info); nSet++;
        if(showStr){ texts.push({ time: c[sBar].time, price: dir === 1 ? c[sBar].low : c[sBar].high, up: dir !== 1, text: 's', col: GY, tip: sName + ' 스윕 (꼬리로 넘고 안쪽 마감)', off: 12 }); lines.push({ t1: c[sBar].time, t2: c[mBar].time, p: chLvl, col: u, a: .4, w: 1, dot: true }) } } }
    /* ── 새 스윕 → 셋업 시작 (세션 풀 스윕이 나오면 아직 진입 전인 추세선·내부 스윕 셋업은 양보) ── */
    if((stt === 1 || stt === 2) && swDir !== 0 && swPool <= 2 && sPool >= 3 && !cancelWhy && !planNow) stt = 0;
    const startOk = stt === 0 && swDir !== 0 && !cancelWhy && res == null && !dayStop && !(inFlat && timeEx);
    if(startOk && nDay >= maxDay) rej(`하루 최대 진입 ${maxDay}회 도달`);
    if(startOk && nDay < maxDay){ nSw++;
      const inPoi = swDir === 1 ? poiBT != null && swExt <= poiBT && b.close >= poiBB : poiSB != null && swExt >= poiSB && b.close <= poiST, okPoi = modeSel !== 1 || inPoi, zid = swDir === 1 ? poiBT : poiSB;
      const okOpp = !oppBlk || (swDir === 1 ? !nearSPoi : !nearBPoi), okRe = !inPoi || lastZone == null || zid !== lastZone || zoneCnt < maxRe;
      const okDir = dirBoth || swDir === biasDir, okPump = !(pumpBlk && pump && swDir === 1), okZone = !usePD || swDir !== biasDir || h4Mid == null || (swDir === 1 ? swExt < h4Mid : swExt > h4Mid);
      /* 50% 기준: 스윕 끝~반대편 유동성과 직전 다리(최근 tgtN봉의 고점 → 스윕 끝) 중 더 넓은 쪽 */
      const limS = swOpp == null ? NaN : swExt + pdTol / 100 * (swOpp - swExt), limL = swDir === 1 ? (rngHi == null ? null : swExt + pdTol / 100 * (rngHi - swExt)) : (rngLo == null ? null : swExt - pdTol / 100 * (swExt - rngLo));
      const lim = limL == null ? limS : swDir === 1 ? Math.max(limS, limL) : Math.min(limS, limL), cWv = swDir === 1 ? waveHi : waveLo, cP = swDir === 1 ? lastPH : lastPL;
      const wOk = chWave && cWv != null && (swDir === 1 ? cWv > b.close && cWv <= lim : cWv < b.close && cWv >= lim), pOk = cP != null && (swDir === 1 ? cP > b.close && cP <= lim : cP < b.close && cP >= lim);
      if(okDir && okPump && okZone && okPoi && okOpp && okRe && (wOk || pOk)){ stt = 1; dir = swDir; ct = swDir !== biasDir; sPoi = inPoi; sKz = kzNow; sZone = inPoi ? zid : null; sName = swName; sPool = swPool;
        sExt = swExt; tMid = nz(swMid); tOpp = nz(swOpp); chLvl = wOk ? cWv : cP; chLim = lim; legX = swDir === 1 ? b.high : b.low; sBar = i }
      else { const why = !okDir ? '상위 방향과 반대' : !okPump ? '급등 코인 롱 금지' : !okZone ? (swDir === 1 ? '디스카운트가 아님' : '프리미엄이 아님') : !okPoi ? '상위 POI 밖' : !okOpp ? (swDir === 1 ? '상위 저항 구역에서 롱' : '상위 지지 구역에서 숏') : !okRe ? `같은 POI 진입 ${maxRe}회 초과` : '50% 안쪽에 CHoCH 기준선 없음';
        rej(why); if(showSkip) texts.push({ time: t, price: swExt, up: swDir !== 1, text: '×', col: GY, tip: `${swName} 스윕, 건너뜀: ${why}` }) } }
    /* ── 취소 ── */
    if(cancelWhy){ rej(cancelWhy.split(' (')[0]);
      if(stt === 3 && pl){ [pl.zone, pl.bTP, pl.bSL, pl.lE, pl.lS, pl.l1, pl.l2].forEach(o => { if(o) o.del = true }); pl.info.text = '×'; pl.info.col = GY; pl.info.tip = planTxt + '\n\n취소: ' + cancelWhy }
      else if(showSkip) texts.push({ time: t, price: dir === 1 ? b.low : b.high, up: dir !== 1, text: '×', col: GY, tip: `${sName} 스윕 셋업 취소: ${cancelWhy}` });
      stt = 0 }
    /* ── 종료 ── */
    if(res != null){ nT++; sumR += res; if(res > 0){ nW++; sumWin += res; dayLoss = 0 } else { sumLoss += -res; dayLoss++ }
      if(dayLoss >= maxLoss) dayStop = true;
      [sPool, dir === 1 ? 5 : 6, 7 + sEnt, sPoi ? 9 : 10, sKz ? 11 : 12].forEach(k => { cN[k]++; cR[k] += res; if(res > 0) cW[k]++ });
      eN[endKind]++; eR[endKind] += res;
      const rTxt = (res > 0 ? '+' : '') + nf(res, 2) + 'R', tip = planTxt + '\n\n결과: ' + endWhy + ' ' + rTxt + ' (수수료 후)';
      texts.push({ time: t, price: dir === 1 ? b.high : b.low, up: dir === 1, text: rTxt, col: res > 0 ? 'u' : 'd', tip, off: evFill ? 14 : 0 });
      if(pl) pl.info.tip = tip + (dayStop ? '\n연속 손절 한도 도달: 오늘 신호 중단' : '');
      stt = 0 }
    if(evFill && sZone != null){ if(sZone === lastZone) zoneCnt++; else { lastZone = sZone; zoneCnt = 1 } }   /* 같은 POI 진입 횟수 (재진입 제한용) */
    if((stt === 3 || stt === 4) && pl){ pl.lE.t2 = pl.lS.t2 = pl.l1.t2 = pl.l2.t2 = t;
      if(pl.bTP){ pl.bTP.t2 = pl.bSL.t2 = t; if(stt === 4 && curSL === ent){ pl.bSL.hi = pl.bSL.lo = ent } }
      if(stt === 3) pl.zone.t2 = t }
    if(evFill){ nFil++; nDay++; if(pl){ pl.info.time = t; pl.info.price = dir === 1 ? b.high : b.low } }
    /* 타점 표시 (캔들 위·아래) */
    if(evFill){ marks.push({ time: t, price: dir === 1 ? b.low : b.high, d: dir }); sig[i] = dir }
    if(evSetup && !evFill) texts.push({ time: t, price: dir === 1 ? b.low : b.high, up: dir !== 1, text: '◆', col: dir === 1 ? 'u' : 'd' });
    if(showSwDot && swDir !== 0) dots.push({ time: t, price: swDir === 1 ? b.low : b.high, up: swDir !== 1, text: '•', col: MU, off: evFill || evSetup ? 14 : 0 });
    if(evSetup || evFill || res != null){ const sym = v && v.sym ? v.sym : '', L = dir === 1 ? '롱' : '숏', m = [];
      if(evSetup) m.push(`${L} 셋업 (${sym}): 진입 ${px(ent, v)} / 손절 ${px(sl, v)} / 목표 ${px(tp2, v)}`);
      if(evFill) m.push(`${L} 진입 체결 (${sym}): ${px(ent, v)}`);
      if(res != null) m.push(`매매 종료 (${sym}): ${endWhy} ${nf(res, 2)}R`);
      ev[i] = { up: dir === 1, msg: m.join(' · ') } }
    if(DBG) DBG.push([i, swDir, stt, evSetup ? 1 : 0, evFill ? 1 : 0, res == null ? null : +res.toFixed(6), cancelWhy, biasDir, poiBT, poiSB, nSw, nSet]);
    /* 킬존 배경 */
    const bk = !showBg ? null : inSb ? 'sb' : inNyW ? 'ny' : inLonW ? 'lon' : inAsia ? 'asia' : null;
    if(bgCur && bgCur.k !== bk){ bgCur.t2 = t; bgCur = null }
    if(bk && !bgCur){ bgCur = { k: bk, t1: t, t2: t, full: true, col: { sb: FU, ny: PU, lon: BL, asia: OR }[bk], a: bk === 'sb' ? .12 : .07 }; bgs.push(bgCur) } else if(bgCur) bgCur.t2 = t;
    /* 유동성 선 */
    if(showPools){ seg('aH', asiaDone ? asiaH : null, t, OR, .9); seg('aL', asiaDone ? asiaL : null, t, OR, .9); seg('lH', lonDone ? lonH : null, t, BL, .9); seg('lL', lonDone ? lonL : null, t, BL, .9);
      seg('pH', nd ? null : pdh, t, GY, .9); seg('pL', nd ? null : pdl, t, GY, .9); seg('pM', nd ? null : pdm, t, GY, .4) }
  }
  /* ── 화면 마무리 ── */
  const last = c[n - 1], lt = last.time, keep = o => !o.del;
  /* 진행 중인 매매: 선을 오른쪽 끝까지 늘리고 가격 꼬리표 */
  if((stt === 3 || stt === 4) && pl){ [pl.lE, pl.lS, pl.l1, pl.l2].forEach(l => { l.t2 = null });
    pl.lE.label = (stt === 3 ? '대기 ' : '') + '진입 ' + px(ent, v); pl.lS.p = curSL != null && stt === 4 ? curSL : sl; pl.lS.label = (stt === 4 && curSL === ent ? '본절 ' : '손절 ') + px(pl.lS.p, v);
    if(!tp1Hit && tp1 !== tp2) pl.l1.label = '1차 ' + px(tp1, v); pl.l2.label = '목표 ' + px(tp2, v) }
  const outBoxes = bgs.slice(-80).concat(boxes.filter(keep).slice(-150));
  if(showPoi){ const t1 = c[Math.max(0, n - 41)].time;
    if(poiBT != null && poiBB != null) outBoxes.push({ t1, t2: null, hi: poiBT, lo: poiBB, col: 'u', a: .05, border: true, label: '상위 매수 POI' });
    if(poiST != null && poiSB != null) outBoxes.push({ t1, t2: null, hi: poiST, lo: poiSB, col: 'd', a: .05, border: true, label: '상위 매도 POI' }) }
  const PN = { aH:'아시아 고', aL:'아시아 저', lH:'런던 고', lL:'런던 저', pH:'PDH', pL:'PDL' };
  poolLines.forEach(s => { if(segs[s.key] === s && s.t2 === lt){ s.t2 = null; if(PN[s.key]) s.label = PN[s.key] } });
  const outLines = poolLines.filter(s => s.t2 == null || s.t2 >= c[Math.max(0, n - 1500)].time).slice(-120).concat(lines.filter(keep).slice(-200));
  /* ── 방향성 표 ── */
  const panel = [], b = last, fg = WH;
  if(showTbl){
    const biasTxt = chop ? `횡보 (${cTxt} 방향이 자주 뒤집힘) → 쉬기` : biasDir === 1 ? '롱 우위' : biasDir === -1 ? '숏 우위' : h4Dir != null && h4Dir !== 0 ? 'BTC와 방향 불일치 → 관망 (역추세는 50%까지)' : '중립 → 관망';
    panel.push(['종합 방향', wait ? '상위 프레임 봉을 받는 중…' : biasTxt, wait ? GY : biasDir === 1 ? 'u' : biasDir === -1 ? 'd' : fg]);
    panel.push(['구조', `${fTxt} ${dirT(h4Dir)} · ${cTxt} ${dirT(h1Dir)}${isBtc || !useBtc ? '' : ' · BTC ' + dirT(btcDir)} · POI ${TFN[poiTf]}`, fg]);
    const disc = fin(h4Mid) && b.close < h4Mid, pzTxt = pdHigh ? fTxt : cTxt;
    let zTxt = disc ? `디스카운트 (${pzTxt} 50% 아래)` : `프리미엄 (${pzTxt} 50% 위)`; zTxt += biasDir === 1 ? (disc ? ' → 롱 자리' : ' → 눌림 대기') : biasDir === -1 ? (disc ? ' → 반등 대기' : ' → 숏 자리') : '';
    panel.push(['위치', fin(h4Mid) ? zTxt : '-', fg]);
    const pdX = fin(dAtr) && dAtr > 0 ? (pdh - pdl) / dAtr : null, pdTxt = pdX >= 1.3 ? '넓음 → 내부 50%·FVG 타겟 우선' : pdX != null && pdX <= 0.7 ? '좁음 → 한쪽 스윕 후 확장 가능성' : '보통';
    panel.push(['전일 레인지', pdX == null ? '일봉 자료를 받는 중…' : `${nf(pdX, 1)}배 (일봉 ATR 대비) · ${pdTxt}`, fg]);
    let aTxt = '아직 형성 전'; if(asiaH != null){ const aX = fin(dAtr) && dAtr > 0 ? (asiaH - asiaL) / dAtr : NaN; aTxt = (asiaDone ? '' : '형성 중 · ') + (aX <= 0.35 ? '박스권 → 한쪽 끝 스윕 후 반대 끝 타겟' : '추세 → 끝단 오버슈팅 반전 또는 50% 눌림 후 지속') }
    panel.push(['아시아', aTxt, fg]);
    let lTxt = '아직 형성 전'; if(lonH != null && asiaH != null){ const upB = lonH > asiaH, dnB = lonL < asiaL;
      lTxt = upB && dnB ? '아시아 양쪽 모두 건드림 → 뉴욕은 런던 고·저 스윕 감시' : upB ? '아시아 고점 위로 → 뉴욕에서 런던 고점 스윕 반전 또는 눌림 후 지속' : dnB ? '아시아 저점 아래로 → 뉴욕에서 런던 저점 스윕 반전 또는 눌림 후 지속' : '아시아 박스 안 → 뉴욕 오픈 대기' }
    panel.push(['런던', lTxt, fg]);
    panel.push(['지금', inAsia ? '아시아: 레인지 축적, 고·저 기록' : inLonW ? '런던: 아시아 고·저 스윕 → CHoCH 감시' : inLunch ? '런던 런치: 되돌림 구간, 신규 진입 쉬기' : inSb ? '실버 불릿: 스윕 뒤 FVG 타점' : inNyW ? '뉴욕 AM: 런던 고·저, PDH/PDL 스윕 감시' : inNyPm ? '뉴욕 PM: 익절 구간, 다음 날 고·저 체크' : '킬존 밖: 대기', fg]);
    const L = dir === 1 ? '롱' : '숏', sTxt = dayStop ? `연속 손절 ${maxLoss}회 → 오늘 매매 중단` : stt === 1 ? `${sName} 스윕 확인, CHoCH 대기` : stt === 2 ? 'CHoCH 확인, 진입 자리 계산 중' : stt === 3 ? `${L} 지정가 대기 ${px(ent, v)}` : stt === 4 ? `${L} 보유 중 · 손절 ${px(curSL, v)}` : '셋업 없음';
    panel.push(['셋업', sTxt, dayStop ? 'd' : stt >= 3 ? (dir === 1 ? 'u' : 'd') : fg]);
    panel.push(['손절 방식', minMult === 0 ? '구조 손절 (스윕 끝·OB 너머)' + (avgR5 == null ? '' : ' · 참고: 5분봉 평균 폭 ' + pc(avgR5)) : `최소 ${pc(minMult * nz(avgR5))} (5분봉 평균 폭의 ${nf(minMult, 2)}배)`, fg]);
    panel.push(['급등 상태', pump ? `예 (24h ${pc(chg24)}, 거래량 ${nf(volX24, 1)}배) → 추격 롱 금지` : '아니오', pump ? 'd' : fg]);
    panel.push(['지난 신호 성과', nT === 0 ? '신호 없음' : `${nT}건 · 승률 ${nf(nW * 100 / nT, 0)}% · 평균 ${nf(sumR / nT, 2)}R`, nT > 0 && sumR > 0 ? 'u' : nT > 0 ? 'd' : fg]);
    let beTxt = '-'; if(nW > 0 && nT > nW){ const aW = sumWin / nW, aL = sumLoss / (nT - nW); beTxt = `${nf(aL / (aW + aL) * 100, 0)}% (평균 익절 ${nf(aW, 1)}R, 평균 손절 ${nf(aL, 1)}R)` }
    panel.push(['본전 승률', beTxt, fg]);
    panel.push(['신호 흐름', `스윕 ${nSw} → 셋업 ${nSet} → 진입 ${nFil} · 하루 평균 ${nf(nFil / Math.max(nDays, 1), 1)}회`, fg]);
    const cc = rejC.slice(), cn = rejN.slice();
    for(let k = 0; k < 3; k++){ let tx = '-'; if(cc.length){ const mx = Math.max(...cc), ix = cc.indexOf(mx); tx = `${cn[ix]} · ${mx}회`; cc.splice(ix, 1); cn.splice(ix, 1) } panel.push([k === 0 ? '걸러진 이유' : '', tx, GY]) }
    if(full){ const cat = i => cN[i] === 0 ? '없음' : `${cN[i]}건 · 승률 ${nf(cW[i] * 100 / cN[i], 0)}% · 평균 ${nf(cR[i] / cN[i], 2)}R · 합계 ${nf(cR[i], 1)}R`, ccol = i => cN[i] === 0 ? fg : cR[i] > 0 ? 'u' : 'd', ex = i => eN[i] === 0 ? '없음' : `${eN[i]}건 · 합계 ${nf(eR[i], 1)}R`;
      ['아시아 스윕', '런던 스윕', 'PDH/PDL 스윕', '추세선 스윕', '내부(IDM) 스윕', '롱', '숏', '지정가 (FVG/OB)', '역FVG 즉시 진입', '상위 POI 안', '상위 POI 밖', '킬존 안', '킬존 밖'].forEach((nm, i) => panel.push(['└ ' + nm, cat(i), ccol(i)]));
      ['손절', '1차 후 본절', '목표 도달', '시간'].forEach((nm, i) => panel.push(['청산: ' + nm, ex(i), fg]));
      panel.push(['모드', MODE + (slowBe ? ' · 느린 진행 본절 켬' : ''), fg]) }
    panel.push(['주의', '수수료 반영, 차트에 불러온 기간만 집계. 검증 전 신호입니다', GY]);
    if(+p.mini) panel.splice(1, 6), panel.splice(2);
  }
  const x = ev[n - 2];
  return { x: [], _sh:{ boxes: outBoxes, lines: outLines, marks: marks.slice(-200), texts: texts.filter(keep).slice(-300).concat(dots.slice(-300)), panel }, _sig: sig,
    _ev: x ? { t: c[n - 2].time, ...x } : null,
    _st: { tfOk: true, wait, biasTf, chopTf, poiTf, h4Dir, h1Dir, biasDir, chop, h4Mid, pdh, pdl, poi: { bT: poiBT, bB: poiBB, sT: poiST, sB: poiSB }, asia: [asiaH, asiaL, asiaDone], lon: [lonH, lonL, lonDone],
      stt, dir, ent, sl: curSL != null && stt === 4 ? curSL : sl, tp1, tp2, nSw, nSet, nFil, nT, nW, sumR, rej: rejN.map((k, i) => [k, rejC[i]]), cats: cN.slice(), plan: planTxt } };
}

const evAlert = r => r && r._ev ? { t: r._ev.t, up: r._ev.up, msg: r._ev.msg } : null;
const chips = (ind, v) => { const s = v ? SEC[v.tf] : null; if(v && (!s || s > 900)) return [{ k:'tf:5m', label:'5분봉으로 바꾸기', tip:'이 지표는 1분~15분봉 전용이에요 (5분봉 권장)', hot: true }];
  return [{ k:'more', label:'과거 더 보기', tip:'과거 봉을 더 불러와 지난 신호 성과를 더 길게 봐요' }, { k:'mini', label: +ind.params.mini ? '표 펴기' : '표 접기', tip:'방향성 표를 "종합 방향 · 셋업" 두 줄만 남기거나 다시 펴요' }] };
const chip = async (k, ind, v) => { if(k.startsWith('tf:')){ v.setTf(k.slice(3)); v.app.syncHeader && v.app.syncHeader(); return }
  if(k === 'mini'){ ind.params.mini = +ind.params.mini ? 0 : 1; v.computeInd(ind, true); v.renderLegendInds(); v.app.save(); return }
  if(k === 'more'){ if(v._moreBusy) return; v._moreBusy = true; LC.toast && LC.toast('과거 봉을 더 불러오는 중이에요…', '', 2500); try{ for(let i = 0; i < 2 && !v.noMore; i++) await v.loadMore() }catch(e){} v._moreBusy = false; v.chart.timeScale().scrollToRealTime(); LC.toast && LC.toast(`지금 ${v.candles.length.toLocaleString('en-US')}봉으로 다시 계산했어요`, '', 3000) } };

const P = { aS:10, aE:14, lwS:14, lwE:19, lrS:14, lrE:21, nwS:21, nwE:1, sbS:0, sbE:1, fS:6, fE:9, bg:1,
  dirM:1, hSw:3, rngN:30, usePD:1, pdSel:0, chopN:3, useBtc:0,
  recl:3, chM:0, waveN:3, swL:3, mssN:24, pdTol:50, fvgMin:0.1, entM:0, fillN:24, pdPool:1,
  tfAuto:1, poiTf:60, biasTf:240, oppBlk:1, oppN:12, capTp:1, stackN:3, showPoi:1, modeSel:0, poiOne:1, maxRe:2, slowBe:0, slowN:6, slowR:0.5, useInv:1, useTl:1, useIdm:1, tgtN:48,
  slBuf:0.1, minMult:0, minTp:0.5, minRR:1.5, tp1Pct:40, beMove:1, fee:0.10,
  maxDay:2, timeEx:0, maxLoss:2, pumpBlk:1,
  pools:1, tbl:1, skip:0, tblM:0, zn:1, str:0, swDot:1, mini:0 };
const LB = { aS:'아시아 레인지 시작 (시)', aE:'아시아 레인지 끝 (시)', lwS:'런던 진입 구간 시작 (오픈 + 킬존)', lwE:'런던 진입 구간 끝', lrS:'런던 고·저 계산 시작', lrE:'런던 고·저 계산 끝', nwS:'뉴욕 진입 구간 시작 (AM 킬존 + 실버 불릿)', nwE:'뉴욕 진입 구간 끝', sbS:'실버 불릿 시작', sbE:'실버 불릿 끝', fS:'포지션 정리 구간 시작', fE:'포지션 정리 구간 끝', bg:'킬존 배경색 보기',
  dirM:'신호 방향', hSw:'상위 스윙 기준 (좌우 봉 수)', rngN:'상위 레인지 (봉 수) · 프리미엄/디스카운트 기준', usePD:'롱은 디스카운트, 숏은 프리미엄에서만', pdSel:'프리미엄/디스카운트 기준', chopN:'중간 프레임 방향이 하루에 이만큼 뒤집히면 횡보로 보고 쉼', useBtc:'알트는 BTC 상위 방향도 같아야 함',
  recl:'스윕 후 복귀(종가)를 기다리는 봉 수 (1 = 같은 봉 꼬리 마감만)', chM:'CHoCH 기준선', waveN:'한 파동 = 반대 색 캔들 몇 개', swL:'피벗 기준 (좌우 봉 수)', mssN:'스윕 후 CHoCH를 기다리는 봉 수', pdTol:'CHoCH 허용 위치 (스윕 끝에서 반대편까지의 %)', fvgMin:'최소 FVG 크기 (ATR 배수)', entM:'진입 가격', fillN:'리테스트를 기다리는 봉 수', pdPool:'뉴욕 구간에 PDH/PDL 스윕도 사용',
  tfAuto:'방향·POI 타임프레임을 차트 봉에 맞춰 자동 선택', poiTf:'수동일 때 POI 타임프레임', biasTf:'수동일 때 방향 타임프레임', oppBlk:'상위 지지 구역에서 숏, 저항 구역에서 롱 금지', oppN:'구역을 최근 몇 봉 안에 건드렸으면 적용', capTp:'목표가 반대편 상위 구역을 넘으면 구역 앞까지로', stackN:'겹친 구역 규칙: 안 쓴 구역이 이 개수 이상이면 가장 깊은 것만', showPoi:'상위 POI 박스 보기',
  modeSel:'매매 모드', poiOne:'OB는 1회성 (닿으면 OB 부분 제거, FVG는 계속 사용)', maxRe:'같은 POI에서 최대 진입 횟수', slowBe:'느리게 가면 본절 (변위 없이 작은 캔들로 진행 시)', slowN:'본절 판단: 진입 후 봉 수', slowR:'본절 판단: 그동안 최대 수익이 이 R 미만이면', useInv:'역FVG 몸통 관통 시 즉시(시장가) 진입', useTl:'추세선 유동성 스윕 사용', useIdm:'내부 고·저(IDM) 스윕 사용', tgtN:'추세선·내부 스윕의 목표: 최근 몇 봉의 고·저점',
  slBuf:'손절 여유 (ATR 배수, 꼬리 끝 바깥)', minMult:'최소 손절 폭 (5분봉 평균 폭의 배수, 0 = 구조 손절 그대로)', minTp:'최소 익절 폭 (%) · 수수료의 5배', minRR:'최소 손익비 (2차 목표 기준)', tp1Pct:'1차 익절 때 정리 비율 (%)', beMove:'1차 익절 후 손절을 본절로', fee:'왕복 수수료 (%)',
  maxDay:'하루 최대 진입 횟수', timeEx:'정리 구간(06~09시)에 남은 물량 청산', maxLoss:'하루 연속 손절 한도 (도달 시 그날 신호 중단)', pumpBlk:'급등 코인(24h +5%, 거래량 3배)은 롱 신호 끄기',
  pools:'유동성 선 보기 (아시아·런던·PDH/PDL)', tbl:'왼쪽 위 방향성 표 보기', skip:'조건 미달로 버린 셋업도 표시', tblM:'표 크기', zn:'목표·손절 구역을 옅은 박스로 보기', str:'스윕·CHoCH 위치 표시', swDot:'감지된 스윕을 회색 점으로 보기 (신호가 왜 안 나오는지 확인용)' };
DEFS.ICT3 = { label:'③ ICT 스윕·CHoCH 타점 v4.3', overlay:true, params: P, labels: LB, colors:['rgba(0,0,0,0)'], series:[{ key:'x', type:'line', name:'' }], fill: SH, title:() => 'ICT 타점', calc: ict, alert: evAlert, minAll: 0,
  ui:{ bool:['bg', 'usePD', 'useBtc', 'pdPool', 'tfAuto', 'oppBlk', 'capTp', 'showPoi', 'poiOne', 'slowBe', 'useInv', 'useTl', 'useIdm', 'beMove', 'timeEx', 'pumpBlk', 'pools', 'tbl', 'skip', 'zn', 'str', 'swDot'],
    sel:{ dirM:[[0, '상위 방향만'], [1, '양방향 (역추세는 50%까지만)']], pdSel:[[0, '중간 프레임 레인지 (5분봉이면 1H)'], [1, '방향 프레임 레인지 (5분봉이면 4H)']], chM:[[0, '아서식 (반대 캔들 3개 파동)'], [1, '피벗 (좌우 N봉)']], entM:[[0, 'FVG/OB 끝 (첫 터치)'], [1, 'FVG/OB 중간']],
      poiTf:[[15, '15분'], [60, '1시간'], [240, '4시간']], biasTf:[[60, '1시간'], [240, '4시간']], modeSel:[[0, '둘 다 (킬존 스윕 + POI 안 스윕)'], [1, '아서 (POI 안 스윕만, 종일)'], [2, '세션 (킬존 스윕만)']], tblM:[[0, '요약'], [1, '상세 (분류별 성과)']] },
    groups:[['① 세션 (한국 시간, 정시 단위)', ['aS', 'aE', 'lwS', 'lwE', 'lrS', 'lrE', 'nwS', 'nwE', 'sbS', 'sbE', 'fS', 'fE', 'bg'], '끝 시각이 시작보다 작으면 자정을 넘는 구간이에요 (뉴욕 21~1시). 하루 기준은 거래소 일봉(한국 오전 9시)이에요'],
      ['② 방향성 (상위 프레임)', ['dirM', 'hSw', 'rngN', 'usePD', 'pdSel', 'chopN', 'useBtc'], '아서의 1H→30m→5m 조합은 1H 레인지, 4H→15m→1m 조합은 4H 레인지 기준이에요'],
      ['③ 진입 (스윕 → CHoCH → FVG/OB)', ['recl', 'chM', 'waveN', 'swL', 'mssN', 'pdTol', 'fvgMin', 'entM', 'fillN', 'pdPool']],
      ['③-2 추가 기능 (켜고 끄며 표에서 성과 비교)', ['tfAuto', 'poiTf', 'biasTf', 'oppBlk', 'oppN', 'capTp', 'stackN', 'showPoi', 'modeSel', 'poiOne', 'maxRe', 'slowBe', 'slowN', 'slowR', 'useInv', 'useTl', 'useIdm', 'tgtN'], '자동: 1분봉 → 방향 1H · POI 15분 / 3~5분봉 → 방향 4H · POI 1H / 15분봉 → 방향 4H · POI 4H'],
      ['④ 손절 · 익절', ['slBuf', 'minMult', 'minTp', 'minRR', 'tp1Pct', 'beMove', 'fee']], ['⑤ 리스크 규칙', ['maxDay', 'timeEx', 'maxLoss', 'pumpBlk']],
      ['⑥ 화면', ['pools', 'tbl', 'tblM', 'skip', 'zn', 'str', 'swDot'], 'ⓘ, 결과 R, × 표시에 마우스를 올리면 진입 계획과 결과가 보여요']], hide:['mini'] }, chips, chip };
DEFS.ICT3.cat = '내 지표'; DEFS.ICT3.desc = '킬존에서 아시아·런던 고저, 전일 고저(PDH/PDL)를 꼬리로 스윕한 뒤 50% 안쪽 몸통 마감 CHoCH가 나오면 FVG(없으면 OB)에 지정가. 손절·익절 선과 지난 신호 성과 표까지 (1~15분봉)';
LC.IND.META.ICT3 = [DEFS.ICT3.cat, DEFS.ICT3.desc];
Object.assign(LC.IND.GUIDE, {
  ICT3:{ tf:'5분봉 권장, 1분~15분봉에서만 동작해요. 방향(4H·1H)과 POI 프레임은 차트 봉에 맞춰 자동으로 골라요. 세션 시간은 한국 시간이에요.',
    col:[['#089981', '초록 = 롱 진입·목표 구역, 숏의 손절선'], ['#f23645', '빨강 = 숏 진입·손절 구역, 롱의 손절선'], [OR, '주황 선 = 아시아 고·저 / 주황 배경 = 아시아 시간'], [BL, '파랑 선 = 런던 고·저 / 파랑 배경 = 런던 진입 구간'], [PU, '보라 배경 = 뉴욕 AM, 분홍 = 실버 불릿'], [GY, '회색 선 = 전일 고·저(PDH/PDL)와 50%, 회색 점 = 감지된 스윕']],
    sig:'① 상위 방향 확인 → ② 킬존에서 유동성(아시아/런던 고·저, PDH/PDL)을 꼬리로 스윕 → ③ 50% 안쪽에서 몸통 마감 CHoCH → ④ CHoCH 다리의 FVG(없으면 OB)에 지정가. ◆ = 지정가 대기, ▲▼ = 체결, ⓘ에 마우스를 올리면 진입·손절·1차·2차 목표와 필요한 승률이 보여요. 1차 목표에서 40% 익절하고 손절을 본절로 옮겨요. 원본에도 "아직 검증 전 신호"라고 적혀 있어요. 왼쪽 위 표의 "지난 신호 성과"로 직접 확인하세요.',
    by:'직접 만든 ③ ICT 스윕·CHoCH 타점 v4.3 (근거: 복기 노트, 아서라 채널 분석). 상위 프레임 봉은 거래소에서 따로 받아요. 세션 시간은 정시 단위로만 바꿀 수 있고, 피벗에서 같은 값이 나란히 있을 때의 처리는 원본과 다를 수 있어요' } });
if(LC.indPick){ LC.indPick.PRESETS.push({ name:'내 지표 · ICT 스윕 타점', desc:'5분봉에서 켜세요. 킬존 스윕 → CHoCH → FVG 지정가.', builtin:true, inds:[{ key:'VOL' }, { key:'ICT3' }] });
  const TG = LC.indPick.TAGS; TG['내 지표'] = [...(TG['내 지표'] || []), 'ICT3']; TG['ICT'] = [...(TG['ICT'] || []), 'ICT3']; TG['스윕'] = [...(TG['스윕'] || []), 'ICT3']; TG['타점'] = [...(TG['타점'] || []), 'ICT3']; TG['킬존'] = [...(TG['킬존'] || []), 'ICT3']; TG['CHoCH'] = [...(TG['CHoCH'] || []), 'ICT3'] }
LC.IND.ict3 = { fStruct, fHtf, poiZ, htfBars, prevIdx, fTp1 };
})();

;
/* js/ind6.js */
/* 내 지표 4차: 백원좌 파동 후보 v2.4 (BWJ). 직접 만든 파인 스크립트를 규칙 그대로 옮긴 것.
   봉마다 원본 순서대로: 피벗(하위·상위·세부 차수) → 보유 후보 관리 → 새 피벗에서 셋업 E·A·B·C·D 찾기 → 대기 신호(4파 끝 / D 지점 이탈) → 진입 → 0-2 추세선 · 4파 끝선.
   원본에 적힌 대로 자동 매매 신호가 아니라 "후보 자리" 표시예요. 가상 성과 통계는 이 사이트에서 불러온 봉으로 계산한 값이고 수수료는 빼지 않았어요. */
(() => {
const { DEFS, ema, rsiCalc } = LC.IND;
const X3 = LC.IND.ict3;
const GY = '#787b86', HC = '#5c6bc0', OR = '#ff9800', YL = '#ffeb3b', AQ = '#00bcd4', FU = '#e040fb', RD = '#f23645', MA = '#880e4f', PU = '#9c27b0', SV = '#b2b5be', WH = '#e9ecf2';
const SH = { kind:'shapes', key:'_sh', color:'#26a69a', color2:'#ef5350', name:'롱 색 / 숏 색' };
const SEC = { '1m':60, '3m':180, '5m':300, '15m':900, '30m':1800, '1h':3600, '2h':7200, '4h':14400, '6h':21600, '8h':28800, '12h':43200, '1d':86400, '3d':259200, '1w':604800 };
const fin = x => x != null && isFinite(x);
const px = (x, v) => !fin(x) ? '-' : LC.fmtN ? LC.fmtN(x, v && v.prec != null ? v.prec : LC.autoPrec(x)) : String(x);
const nf = (x, d) => { if(!fin(x)) return '-'; const s = String(+(+x).toFixed(d)); return s === '-0' ? '0' : s };
const nz = x => x == null ? NaN : x;
const atrOf = (B, p) => { const o = new Array(B.length).fill(null); let r = null, s = 0;
  for(let i = 0; i < B.length; i++){ const b = B[i], tr = i === 0 ? b.high - b.low : Math.max(b.high - b.low, Math.abs(b.high - B[i - 1].close), Math.abs(b.low - B[i - 1].close));
    if(r == null){ s += tr; if(i === p - 1){ r = s / p; o[i] = r } } else { r = (r * (p - 1) + tr) / p; o[i] = r } } return o };
/* ta.pivothigh/low(L, L): 왼쪽은 같은 값까지 허용, 오른쪽은 더 낮아야(높아야) 해요 (사이트의 다른 지표와 같은 규칙) */
const pivH = (B, i, L) => { const m = i - L; if(m - L < 0) return null; const x = B[m].high; for(let k = m - L; k <= i; k++){ if(k === m) continue; if(k < m ? B[k].high > x : B[k].high >= x) return null } return x };
const pivL = (B, i, L) => { const m = i - L; if(m - L < 0) return null; const x = B[m].low; for(let k = m - L; k <= i; k++){ if(k === m) continue; if(k < m ? B[k].low < x : B[k].low <= x) return null } return x };
const near = (x, a, b, c, d, tol) => fin(x) && (Math.abs(x - a) <= tol || Math.abs(x - b) <= tol || (c != null && Math.abs(x - c) <= tol) || (d != null && Math.abs(x - d) <= tol));
const fImp = (q0, q1, q2, q3, q4, q5, d) => { const w1 = (q1 - q0) * d, w3 = (q3 - q2) * d, w5 = (q5 - q4) * d;
  return w1 > 0 && w3 > 0 && w5 > 0 && (q2 - q0) * d > 0 && (q3 - q1) * d > 0 && (q5 - q3) * d > 0 && (q4 - q1) * d > 0 && !(w3 < w1 && w3 < w5) };
const fWhy = (dv, rt, tm, fb) => (dv ? '다이버✓ ' : '다이버✗ ') + (rt ? '비율✓ ' : '비율✗ ') + (tm ? '시간✓ ' : '시간✗ ') + (fb ? '피보✓' : '피보✗');
const fSc = (dv, rt, tm, fb) => (dv ? 1 : 0) + (rt ? 1 : 0) + (tm ? 1 : 0) + (fb ? 1 : 0);

function bwj(c, p, st, v){
  const n = c.length, R = Math.round, sig = new Array(n).fill(0);
  if(n < 40) return { x: [], _sh:{ panel:[['상태', '봉이 모자라요', GY]] }, _sig: sig };
  const pvLen = Math.max(2, R(+p.pvLen)), minDevAtr = +p.minDev, atrLen = Math.max(1, R(+p.atrLen)), showZZ = +p.showZZ !== 0, showHi = +p.showHi !== 0, hiLen = Math.max(5, R(+p.hiLen)), hiDevAtr = +p.hiDev;
  const useE = +p.useE !== 0, eSLq0 = +p.eSLq0 !== 0, useABC = +p.useABC !== 0, abcSub = +p.abcSub !== 0, abcMin = +p.abcMin, abcMax = +p.abcMax, useImp = +p.useImp !== 0, useTri = +p.useTri !== 0, useED = +p.useED !== 0, useDiv = +p.useDiv !== 0, rsiLen = Math.max(2, R(+p.rsiLen)), pendExp = Math.max(1, R(+p.pendExp));
  const abcT = [+p.abcT1, +p.abcT2, +p.abcT3], impT = [+p.impT1, +p.impT2, +p.impT3], triT = [+p.triT1, +p.triT2, +p.triT3], edT = [+p.edT1, +p.edT2, +p.edT3], tp1Pct = +p.tp1Pct, tp2Pct = +p.tp2Pct;
  const slBuf = +p.slBuf, beOnTp1 = +p.beOnTp1 !== 0, trailTp2 = +p.trailTp2 !== 0, minRR = +p.minRR, useTime = +p.useTime !== 0, maxLoss = Math.max(1, R(+p.maxLoss)), blockSame = +p.blockSame !== 0, dayTgtR = +p.dayTgtR, riskPct = +p.riskPct, maxLev = +p.maxLev;
  const htf = { 60:'1h', 240:'4h', 1440:'1d' }[R(+p.htfTf)] || '4h', htfLen = Math.max(2, R(+p.htfLen)), hideAgst = +p.hideAgst !== 0, minScore = R(+p.minScore), showStats = +p.showStats !== 0;
  const show02 = +p.show02 !== 0, showW4 = +p.showW4 !== 0, showPOC = +p.showPOC !== 0, vpLen = Math.min(500, Math.max(30, R(+p.vpLen))), vpBins = Math.min(60, Math.max(10, R(+p.vpBins))), showTable = +p.showTable !== 0, tblFull = +p.tblFull !== 0, showWave = +p.showWave !== 0;
  const tick = v && v.prec != null ? Math.pow(10, -v.prec) : 1e-8, DBG = Array.isArray(p._dbg) ? p._dbg : null;
  const atr = atrOf(c, atrLen), rsi = rsiCalc(c.map(b => b.close), rsiLen);
  /* 상위 봉 추세: 마감된 상위 봉의 종가가 EMA 위 + EMA 상승 = 1, 반대 = -1 */
  const cSec = (v && SEC[v.tf]) || c[1].time - c[0].time, HT = X3 ? X3.htfBars(c, htf, cSec, v, 1000) : { bars: [], wait: false }, HB = HT.bars, hE = ema(HB.map(b => b.close), htfLen), hI = X3 ? X3.prevIdx(HB, SEC[htf], c) : new Int32Array(n).fill(-1);
  const htfDirAt = i => { const j = hI[i]; if(j < 1) return 0; const hC = HB[j].close, e1 = hE[j], e2 = hE[j - 1]; if(e1 == null || e2 == null) return 0; return hC > e1 && e1 > e2 ? 1 : hC < e1 && e1 < e2 ? -1 : 0 };
  /* 피벗 (고점/저점이 번갈아 나오는 지그재그) */
  const pvP = [], pvB = [], pvT = [], pvR = [], zzL = [], hpP = [], hpB = [], hpT = [], hzL = [], spP = [], spB = [], spT = [];
  let zzLast = null, hzLast = null, hiStruct = '형성 중', hLbls = [];
  const fAdd = (t, pr, b, r, minDev) => { let res = 0; const m = pvP.length;
    if(m === 0){ pvP.push(pr); pvB.push(b); pvT.push(t); pvR.push(r); res = 2 }
    else { const lastT = pvT[m - 1], lastP = pvP[m - 1];
      if(lastT === t){ if((t === 1 && pr > lastP) || (t === -1 && pr < lastP)){ pvP[m - 1] = pr; pvB[m - 1] = b; pvR[m - 1] = r; res = 1 } }
      else if(Math.abs(pr - lastP) >= minDev){ pvP.push(pr); pvB.push(b); pvT.push(t); pvR.push(r); res = 2 } }
    if(pvP.length > 60){ pvP.shift(); pvB.shift(); pvT.shift(); pvR.shift() } return res };
  const fZz = (res, prev) => { let out = prev; const m = pvP.length;
    if(showZZ && m >= 2){ if(res === 2){ out = { b1: pvB[m - 2], p1: pvP[m - 2], b2: pvB[m - 1], p2: pvP[m - 1] }; zzL.push(out) } else if(res === 1 && prev){ prev.b2 = pvB[m - 1]; prev.p2 = pvP[m - 1] } } return out };
  const fp = k => pvP[pvP.length - 1 - k], ft = k => pvT[pvT.length - 1 - k], fr = k => pvR[pvR.length - 1 - k], fb = k => pvB[pvB.length - 1 - k];
  const fHadd = (t, pr, b, minDev) => { let res = 0; const m = hpP.length;
    if(m === 0){ hpP.push(pr); hpB.push(b); hpT.push(t); res = 2 }
    else if(hpT[m - 1] === t){ if((t === 1 && pr > hpP[m - 1]) || (t === -1 && pr < hpP[m - 1])){ hpP[m - 1] = pr; hpB[m - 1] = b; res = 1 } }
    else if(Math.abs(pr - hpP[m - 1]) >= minDev){ hpP.push(pr); hpB.push(b); hpT.push(t); res = 2 }
    if(hpP.length > 40){ hpP.shift(); hpB.shift(); hpT.shift() } return res };
  const fSadd = (t, pr, b) => { const m = spP.length;
    if(m === 0 || spT[m - 1] !== t){ spP.push(pr); spB.push(b); spT.push(t) } else if((t === 1 && pr > spP[m - 1]) || (t === -1 && pr < spP[m - 1])){ spP[m - 1] = pr; spB[m - 1] = b }
    if(spP.length > 200){ spP.shift(); spB.shift(); spT.shift() } };
  /* B(bB, pB) → C(bC, pC) 구간이 세부 차수(좌우 2봉) 5파인지. d: C 진행 방향 */
  const fSub5 = (bB, bC, pB, pC, d, a) => { const w = []; let bad = false, j = spP.length - 1;
    while(j >= 0 && w.length < 5 && !bad){ const bj = spB[j]; if(bj <= bB) break; if(bj <= bC){ w.unshift(spP[j]); if(spT[j] !== (w.length % 2 === 1 ? d : -d)) bad = true } j-- }
    if(w.length !== 5 || bad) return false; const [e1, e2, e3, e4, e5] = w, m1 = (e1 - pB) * d, m3 = (e3 - e2) * d, m5 = (e5 - e4) * d;
    return Math.abs(e5 - pC) <= 0.25 * a && m1 > 0 && m3 > 0 && m5 > 0 && (e3 - e1) * d > 0 && (e5 - e3) * d > 0 && (e4 - e1) * d > 0 && !(m3 < m1 && m3 < m5) && (e2 - pB) * d > 0 };
  const fStructTxt = () => { const m = pvP.length; if(m < 4) return '데이터 부족'; let hN = null, hP = null, lN = null, lP = null;
    for(let k = 0; k <= 3; k++){ const idx = m - 1 - k, q = pvP[idx]; if(pvT[idx] === 1){ if(hN == null) hN = q; else if(hP == null) hP = q } else { if(lN == null) lN = q; else if(lP == null) lP = q } }
    const up = hN > hP && lN > lP, dn = hN < hP && lN < lP; return up ? '상승 (고점↑ 저점↑)' : dn ? '하락 (고점↓ 저점↓)' : hN < hP && lN > lP ? '수렴 (삼각형 가능)' : '확산/혼조' };
  const lines = [], segs = [], texts = [], marks = [], waveT = [], ev = {};
  const waveLbl = (names, col) => { const nm = names.split(','), cnt = nm.length, m = pvP.length; if(!showWave || m < cnt) return;
    for(let k = 0; k < cnt; k++){ const idx = m - cnt + k; waveT.push({ time: c[pvB[idx]].time, price: pvP[idx], up: pvT[idx] === 1, text: nm[k], col }) } };
  /* 상태 */
  let tDir = 0, tKind = '', tEntry = null, tSL = null, tSL0 = null, tTP1 = null, tTP2 = null, tTP3 = null, tHit1 = false, tHit2 = false, tRemain = 1, tRealR = 0, tBar = null, tDL = null, tDLFull = false, tLev = null, lE = null, lS = null, l1 = null, l2 = null, l3 = null;
  let pDir = 0, pKind = '', pTrig = null, pSL = null, pT1 = null, pT2 = null, pT3 = null, pBar = null, pDLBars = null, pDLFull = false, lP = null, pScore = 0, pWhy = '';
  let nTrades = 0, nWin = 0, nBE = 0, nLoss = 0, nTimeOut = 0, sumR = 0, lossToday = 0, dayR = 0, lossDir = 0, lossStrk = 0;
  let tl02 = null, tlSlope = null, tlB0 = null, tlP0 = null, tlDir = 0, tlBroken = true, w4Line = null, w4Px = null, w4Dir = 0, w4Ovl = false, w4Lbl = null, htfDir = 0;
  for(let i = 0; i < n; i++){ const b = c[i], t = b.time, a = atr[i];
    htfDir = htfDirAt(i);
    /* 피벗 갱신 */
    const ph = pivH(c, i, pvLen), pl = pivL(c, i, pvLen); let evt = 0;
    if(ph != null){ const r1 = fAdd(1, ph, i - pvLen, rsi[i - pvLen], minDevAtr * nz(a)); zzLast = fZz(r1, zzLast); evt = Math.max(evt, r1) }
    if(pl != null){ const r2 = fAdd(-1, pl, i - pvLen, rsi[i - pvLen], minDevAtr * nz(a)); zzLast = fZz(r2, zzLast); evt = Math.max(evt, r2) }
    const np = pvP.length;
    /* 상위 차수 */
    const hph = pivH(c, i, hiLen), hpl = pivL(c, i, hiLen); let hEvt = 0;
    if(hph != null) hEvt = Math.max(hEvt, fHadd(1, hph, i - hiLen, hiDevAtr * nz(a)));
    if(hpl != null) hEvt = Math.max(hEvt, fHadd(-1, hpl, i - hiLen, hiDevAtr * nz(a)));
    const hn = hpP.length;
    if(showHi && hEvt > 0 && hn >= 2){ if(hEvt === 2 || !hzLast){ hzLast = { b1: hpB[hn - 2], p1: hpP[hn - 2], b2: hpB[hn - 1], p2: hpP[hn - 1] }; hzL.push(hzLast) } else { hzLast.b2 = hpB[hn - 1]; hzLast.p2 = hpP[hn - 1] } }
    /* 세부 차수 (C파 내부 5파 확인용) */
    const psh = pivH(c, i, 2), psl = pivL(c, i, 2); if(psh != null) fSadd(1, psh, i - 2); if(psl != null) fSadd(-1, psl, i - 2);
    if(showHi && hEvt > 0){ hLbls = []; hiStruct = '형성 중'; const hp = k => hpP[hn - 1 - k], lt = hpT[hn - 1], L = (k, tx) => { const idx = hn - 1 - k; hLbls.push({ time: c[hpB[idx]].time, price: hpP[idx], up: hpT[idx] === 1, text: tx, col: HC, big: true }) };
      if(hn >= 6 && fImp(hp(5), hp(4), hp(3), hp(2), hp(1), hp(0), lt)){ hiStruct = (lt === 1 ? '상승' : '하락') + ' 5파 완성 → 조정 대기'; L(4, '①'); L(3, '②'); L(2, '③'); L(1, '④'); L(0, '⑤') }
      else if(hn >= 4 && (hp(0) - hp(2)) * lt > 0 && (hp(1) - hp(3)) * lt > 0 && Math.abs(hp(0) - hp(1)) > Math.abs(hp(2) - hp(3))){ hiStruct = (lt === 1 ? '상승' : '하락') + ' ①②③ 진행 → ④⑤ 남음'; L(2, '①'); L(1, '②'); L(0, '③') }
      else if(hn >= 4 && (hp(0) - hp(2)) * lt > 0 && (hp(1) - hp(3)) * lt > 0){ hiStruct = (lt === 1 ? '상승' : '하락') + ' Ⓐ Ⓑ Ⓒ 조정 가능'; L(2, 'Ⓐ'); L(1, 'Ⓑ'); L(0, 'Ⓒ') } }
    if(i > 0 && Math.floor(t / 86400) !== Math.floor(c[i - 1].time / 86400)){ lossToday = 0; dayR = 0; lossStrk = 0 }
    let opened = 0, tradeClosed = false, tlBreak = false, w4Break = false, closedR = null, closedKind = '';
    /* 1) 보유 후보 관리 */
    if(tDir !== 0 && i > tBar){ const risk = Math.abs(tEntry - tSL0), fav = tDir === 1 ? b.high : b.low, adv = tDir === 1 ? b.low : b.high, u = tDir === 1 ? 'u' : 'd'; let closed = false;
      if((tSL - adv) * tDir >= 0){ tRealR += tRemain * (tSL - tEntry) * tDir / risk; tRemain = 0; closed = true; const why = tHit1 ? '잔량 청산' : Math.abs(tSL - tEntry) <= tick ? '본절' : '손절';
        texts.push({ time: t, price: tSL, mid: true, text: why === '손절' ? '✕' : why === '본절' ? 'BE' : '■', col: GY, tip: why }) }
      else { if(!tHit1 && (fav - tTP1) * tDir >= 0){ tHit1 = true; const q = Math.min(tp1Pct / 100, tRemain); tRealR += q * (tTP1 - tEntry) * tDir / risk; tRemain -= q; texts.push({ time: t, price: tTP1, mid: true, text: '½', col: u, tip: 'TP1 반익절, 손절 본절로' });
          if(beOnTp1){ tSL = tEntry; lS.t2 = t; lS = { t1: t, t2: t, p: tSL, col: GY, a: 1, w: 1, dash: true }; lines.push(lS) } }
        if(tHit1 && !tHit2 && (fav - tTP2) * tDir >= 0){ tHit2 = true; const q2 = Math.min(tp2Pct / 100, tRemain); tRealR += q2 * (tTP2 - tEntry) * tDir / risk; tRemain -= q2; texts.push({ time: t, price: tTP2, mid: true, text: '2', col: u, tip: 'TP2' });
          if(trailTp2){ tSL = tTP1; lS.t2 = t; lS = { t1: t, t2: t, p: tSL, col: GY, a: 1, w: 1, dash: true }; lines.push(lS) } }
        if(tHit2 && (fav - tTP3) * tDir >= 0){ tRealR += tRemain * (tTP3 - tEntry) * tDir / risk; tRemain = 0; closed = true; texts.push({ time: t, price: tTP3, mid: true, text: '3', col: u, tip: 'TP3 전량 청산' }) }
        /* 시간 청산: 시나리오대로 안 움직이면 정리 */
        if(!closed && useTime && tDL != null && i >= tDL && (!tHit1 || tDLFull)){ tRealR += tRemain * (b.close - tEntry) * tDir / risk; tRemain = 0; closed = true; nTimeOut++; texts.push({ time: t, price: b.close, mid: true, text: '⏱', col: OR, tip: '시간 청산: 기한 안에 TP1 미도달' }) } }
      [lE, lS, l1, l2, l3].forEach(l => { l.t2 = t });
      if(closed){ nTrades++; sumR += tRealR; dayR += tRealR;
        if(tRealR > 0.05){ nWin++; lossStrk = 0 } else if(tRealR < -0.05){ nLoss++; lossToday++; lossStrk = lossDir === tDir ? lossStrk + 1 : 1; lossDir = tDir } else nBE++;
        if(tDir !== lossDir) lossStrk = 0;
        closedR = tRealR; closedKind = tKind; tDir = 0; tradeClosed = true } }
    /* 2) 파동 패턴 (새 피벗이 확정된 봉에서만) */
    let sigDir = 0, sigKind = '', sigEntry = null, sigSL = null, sigT1 = null, sigT2 = null, sigT3 = null, sigWave = '', sigDL = null, sigFull = false, sigScore = 0, sigWhy = '';
    if(evt > 0 && tDir === 0){
      /* 셋업 E: 새 추세 임펄스 → 첫 되돌림 (off = 되돌림 피벗 수: 1 단일, 3 ABC) */
      if(useE) for(const off of [1, 3]){ if(sigDir === 0 && np >= 8 + off){ const d = ft(off), xP = fp(0), q0 = fp(off + 5), q5 = fp(off), imp = fImp(q0, fp(off + 4), fp(off + 3), fp(off + 2), fp(off + 1), q5, d);
        const abcOk = off === 1 || ((fp(2) - q5) * d < 0 && (fp(1) - q5) * d < 0 && (xP - fp(2)) * d < 0), len = Math.abs(q5 - q0), ret = len > 0 ? (q5 - xP) * d / len : NaN;
        const newT = (fp(off + 7) - q0) * d > 0 && len > Math.abs(fp(off + 6) - q0);
        if(ft(0) === -d && imp && abcOk && ret >= 0.236 && ret <= 0.786 && (xP - q0) * d > 0 && newT && (b.close - xP) * d > 0){
          sigDir = d; sigKind = off === 1 ? '임펄스 후 첫 되돌림' : '임펄스 후 ABC 되돌림'; sigEntry = b.close; sigSL = (eSLq0 ? q0 : xP) - d * slBuf * nz(a);
          sigT1 = q5; sigT2 = xP + d * len; sigT3 = xP + d * 1.618 * len; sigWave = off === 1 ? '0,1,2,3,4,5,되돌림' : '0,1,2,3,4,5,a,b,c'; sigDL = Math.max(fb(off) - fb(off + 5), 3); sigFull = false;
          const sR = near(ret, 0.382, 0.5, 0.618, null, 0.05), sT = fb(0) - fb(off) <= fb(off) - fb(off + 5), dv = d === 1 ? fr(0) > fr(2) : fr(0) < fr(2);
          sigScore = fSc(dv, sR, sT, true); sigWhy = fWhy(dv, sR, sT, true) } } }
      /* 셋업 A: ABC 조정 완료 */
      if(useABC && np >= 4 && sigDir === 0){ const lt = ft(0), pC = fp(0), pB = fp(1), pA = fp(2), pS = fp(3), lenA = Math.abs(pS - pA), lenC = Math.abs(pB - pC), bRet = lenA > 0 ? Math.abs(pB - pA) / lenA : NaN, rat = lenA > 0 ? lenC / lenA : NaN;
        const shape = lt === -1 ? (pB < pS && pC < pA) : (pB > pS && pC > pA), okR = rat >= abcMin && rat <= abcMax && bRet >= 0.236 && bRet <= 0.886, div = lt === -1 ? fr(0) > fr(2) : fr(0) < fr(2), sub5 = fSub5(fb(1), fb(0), pB, pC, lt, nz(a));
        if(shape && okR && (!useDiv || div) && (!abcSub || sub5)){ const d = -lt, rng = Math.abs(pS - pC);
          sigDir = d; sigKind = sub5 ? 'ABC 완료 · C내부 5파✓' : 'ABC 완료 · C내부 5파✗'; sigEntry = b.close; sigSL = pC - d * slBuf * nz(a);
          sigT1 = pC + d * abcT[0] * rng; sigT2 = pC + d * abcT[1] * rng; sigT3 = pC + d * abcT[2] * rng; sigWave = '0,A,B,C'; sigDL = Math.max(fb(0) - fb(1), 3); sigFull = false;
          const tA = fb(2) - fb(3), tC = fb(0) - fb(1), pri = np >= 5 ? Math.abs(pS - fp(4)) : NaN, sR = near(rat, 0.618, 1.0, 1.618, 2.618, 0.1), sT = tA > 0 && tC / tA >= 0.618 && tC / tA <= 1.618, sF = fin(pri) && pri > 0 && near(rng / pri, 0.382, 0.5, 0.618, 0.786, 0.05);
          sigScore = fSc(div, sR, sT, sF); sigWhy = fWhy(div, sR, sT, sF) } }
      /* 셋업 B: 5파 임펄스 완료 / 셋업 D: 엔딩 다이애고널 → 4파 끝 이탈 대기 */
      if((useImp || useED) && np >= 6){ const d = ft(0), q0 = fp(5), q1 = fp(4), q2 = fp(3), q3 = fp(2), q4 = fp(1), q5 = fp(0), w1 = (q1 - q0) * d, w3 = (q3 - q2) * d, w5 = (q5 - q4) * d;
        const base = w1 > 0 && w3 > 0 && w5 > 0 && (q2 - q0) * d > 0 && (q3 - q1) * d > 0 && (q5 - q3) * d > 0 && (q4 - q2) * d > 0, noOv = (q4 - q1) * d > 0, imp = base && noOv && !(w3 < w1 && w3 < w5);
        const contr = w3 < w1 && w5 < w3, expd = w3 > w1 && w5 > w3, ed = base && !noOv && (contr || expd), div = d === 1 ? fr(0) < fr(2) : fr(0) > fr(2), rng = Math.abs(q5 - q0), T = fb(0) - fb(5), t1b = fb(4) - fb(5), t5b = fb(0) - fb(1);
        const pri = np >= 7 ? Math.abs(q0 - fp(6)) : NaN, sR = near(w5 / w1, 0.618, 1.0, null, null, 0.12) || w3 / w1 >= 1.55, sT = t1b > 0 && t5b / t1b >= 0.5 && t5b / t1b <= 2, sF = fin(pri) && pri > 0 && near(rng / pri, 0.618, 1.0, 1.618, null, 0.08);
        if(useImp && imp && (!useDiv || div)){ pDir = -d; pKind = '5파 완료'; pTrig = q4; pSL = q5 + d * slBuf * nz(a); pT1 = q5 - d * impT[0] * rng; pT2 = q5 - d * impT[1] * rng; pT3 = q5 - d * impT[2] * rng; pBar = i; pDLBars = Math.max(T, 3); pDLFull = false;
          pScore = fSc(div, sR, sT, sF); pWhy = fWhy(div, sR, sT, sF); lP = { t1: c[i - pvLen].time, t2: t, p: pTrig, col: -d === 1 ? 'u' : 'd', a: 1, w: 1, dot: true }; waveLbl('0,1,2,3,4,5', d === 1 ? 'd' : 'u') }
        else if(useED && ed && (!useDiv || div)){ pDir = -d; pKind = contr ? '엔딩 다이애고널(수렴)' : '엔딩 다이애고널(확산)'; pTrig = q4; pSL = q5 + d * slBuf * nz(a); pT1 = q5 - d * edT[0] * rng; pT2 = q5 - d * edT[1] * rng; pT3 = q5 - d * edT[2] * rng; pBar = i;
          pDLBars = Math.max(R(T * 0.5) - (i - fb(0)), 2); pDLFull = true;   /* 형성 기간의 50% 안에 시작점까지 되돌려야 함 (기한은 5파 끝 기준) */
          pScore = fSc(div, sR, sT, sF); pWhy = fWhy(div, sR, sT, sF); lP = { t1: c[i - pvLen].time, t2: t, p: pTrig, col: -d === 1 ? 'u' : 'd', a: 1, w: 1, dot: true }; waveLbl('0,1,2,3,4,5', PU) } }
      /* 셋업 C: 삼각수렴 ABCDE → D 돌파 대기 */
      if(useTri && np >= 7){ const m = ft(0), e = fp(0), dd = fp(1), cc = fp(2), bb = fp(3), aa = fp(4), s0 = fp(5), pre = fp(6);
        const contr = (aa - cc) * m > 0 && (cc - e) * m > 0 && (bb - s0) * m > 0 && (dd - bb) * m > 0, trend = (pre - aa) * m > 0 && Math.abs(pre - s0) > Math.abs(aa - s0);
        if(contr && trend){ const d = -m, wA = Math.abs(aa - s0), wB = Math.abs(bb - aa), wC = Math.abs(cc - bb), wD = Math.abs(dd - cc), wE = Math.abs(e - dd), longest = Math.max(wA, wB, wC, wD, wE), running = wB > wA;   /* 불규칙(러닝) 삼각형: B가 A보다 김 → 분출 1.618 */
          const sR = near(wC / wA, 0.618, 0.786, null, null, 0.1) || near(wE / wC, 0.618, 0.786, null, null, 0.1), sF = wD / wC <= 0.886;
          pDir = d; pKind = running ? '불규칙 삼각수렴 돌파' : '삼각수렴 돌파'; pTrig = dd; pSL = e - d * slBuf * nz(a); pT1 = dd + d * triT[0] * longest; pT2 = dd + d * triT[1] * longest; pT3 = dd + d * (running ? Math.max(triT[2], 1.618) : triT[2]) * longest; pBar = i;
          pDLBars = Math.max(R((fb(0) - fb(5)) * 0.5), 3); pDLFull = false; pScore = fSc(false, sR, true, sF); pWhy = fWhy(false, sR, true, sF);
          lP = { t1: c[i - pvLen].time, t2: t, p: pTrig, col: d === 1 ? 'u' : 'd', a: 1, w: 1, dot: true }; waveLbl('시작,a,b,c,d,e', OR) } } }
    /* 3) 대기 신호 (4파 끝 / D 지점 이탈 확인) */
    if(pDir !== 0){ const advP = pDir === 1 ? b.low : b.high;
      if(tDir !== 0 || (pSL - advP) * pDir >= 0 || i - pBar > pendExp) pDir = 0;
      else { if(lP) lP.t2 = t;
        if(sigDir === 0 && (b.close - pTrig) * pDir > 0){ sigDir = pDir; sigKind = pKind; sigEntry = b.close; sigSL = pSL; sigT1 = pT1; sigT2 = pT2; sigT3 = pT3; sigDL = pDLFull ? Math.max(pDLBars - (i - pBar), 1) : pDLBars; sigFull = pDLFull; sigScore = pScore; sigWhy = pWhy; pDir = 0 } } }
    /* 4) 진입 */
    if(sigDir !== 0 && tDir === 0){ const risk = Math.abs(sigEntry - sigSL), slOk = (sigEntry - sigSL) * sigDir > 0, tpOk = (sigT1 - sigEntry) * sigDir > 0, rr = risk > 0 ? (sigT2 - sigEntry) * sigDir / risk : 0;
      const dayOk = lossToday < maxLoss && (dayTgtR <= 0 || dayR < dayTgtR), sameOk = !blockSame || !(lossDir === sigDir && lossStrk >= 2), htfOk = !hideAgst || htfDir !== -sigDir;
      if(slOk && tpOk && rr >= minRR && dayOk && sameOk && htfOk && sigScore >= minScore){ const u = sigDir === 1 ? 'u' : 'd', slPct = risk / sigEntry * 100;
        tDir = sigDir; tKind = sigKind; tEntry = sigEntry; tSL = sigSL; tSL0 = sigSL; tTP1 = sigT1; tTP2 = sigT2; tTP3 = sigT3; tHit1 = false; tHit2 = false; tRemain = 1; tRealR = 0; tBar = i; tDL = i + sigDL; tDLFull = sigFull; tLev = slPct > 0 ? Math.min(riskPct / slPct, maxLev) : null;
        lE = { t1: t, t2: t, p: tEntry, col: u, a: 1, w: 2 }; lS = { t1: t, t2: t, p: tSL, col: GY, a: 1, w: 2 }; l1 = { t1: t, t2: t, p: tTP1, col: u, a: .6, w: 1, dash: true }; l2 = { t1: t, t2: t, p: tTP2, col: u, a: .6, w: 1, dash: true }; l3 = { t1: t, t2: t, p: tTP3, col: u, a: .6, w: 1, dash: true }; lines.push(lE, lS, l1, l2, l3);
        const htxt = htfDir === sigDir ? '상위추세 같은 방향 ✓' : htfDir === -sigDir ? '상위추세 반대 ✗' : '상위추세 중립 –';
        const txt = `${sigDir === 1 ? '롱 후보 · ' : '숏 후보 · '}${sigKind}\n손익비 ${nf(rr, 2)} · 손절폭 ${nf(slPct, 2)}% · 권장 ${nf(tLev, 1)}배\n${htxt}\n근거 ${sigScore}/4 · ${sigWhy}\n확인: 내부 파동 · 시나리오 하나 · 상위 차수`;
        const tag = sigKind.includes('임펄스') ? 'E' : sigKind.includes('ABC') ? 'A' : sigKind.includes('삼각') ? 'C' : sigKind.includes('다이애고널') ? 'D' : 'B';
        marks.push({ time: t, price: sigDir === 1 ? b.low : b.high, d: sigDir, text: tag, tip: txt });
        if(sigWave) waveLbl(sigWave, u);
        opened = sigDir; sig[i] = sigDir;
        ev[i] = { up: sigDir === 1, msg: `${sigDir === 1 ? '롱 후보 ' : '숏 후보 '}${v && v.sym ? v.sym : ''} [${sigKind}] 진입 ${px(tEntry, v)} / 손절 ${px(tSL, v)} / TP1 ${px(tTP1, v)} / TP2 ${px(tTP2, v)} / TP3 ${px(tTP3, v)} / 권장 ${nf(tLev, 1)}배 / 근거 ${sigScore}/4 / 상위추세 ${htfDir === sigDir ? '같음' : htfDir === 0 ? '중립' : '반대'}` } } }
    if(tradeClosed && !ev[i]) ev[i] = { up: closedR > 0, msg: `백원좌 파동: 후보 시나리오 종료 (${closedKind}) ${closedR > 0 ? '+' : ''}${nf(closedR, 2)}R` };
    /* 4-2) 0-2 추세선: 마지막 피벗과 같은 쪽 직전 피벗을 이어요 (저점이 높아지면 상승선, 고점이 낮아지면 하락선) */
    if(show02 && evt > 0 && np >= 3){ const lt2 = ft(0), a0 = fp(2), a2 = fp(0), b0 = fb(2), b2 = fb(0), up2 = lt2 === -1 && a2 > a0, dn2 = lt2 === 1 && a2 < a0;
      if((up2 || dn2) && b2 > b0){ tlSlope = (a2 - a0) / (b2 - b0); tlB0 = b0; tlP0 = a0; tlDir = up2 ? 1 : -1; tlBroken = false; tl02 = { b1: b0, p1: a0, b2, p2: a2, col: up2 ? AQ : FU, ext: true } } }
    if(show02 && !tlBroken && tlDir !== 0){ const cur02 = tlP0 + tlSlope * (i - tlB0);
      if((b.close - cur02) * tlDir < 0){ tlBroken = true; tlBreak = true; tl02.ext = false; tl02.b2 = i; tl02.p2 = cur02; texts.push({ time: t, price: tlDir === 1 ? b.low : b.high, up: tlDir !== 1, text: '⌁', col: OR, tip: '0-2 추세선 이탈: 본절·재분석' }) } }
    /* 4파 끝선: 0-1-2-3-4 구조 (마지막 피벗이 4파 끝) */
    if(showW4 && evt > 0 && np >= 5){ const d4 = -ft(0), z0 = fp(4), z1 = fp(3), z2 = fp(2), z3 = fp(1), z4 = fp(0), st4 = (z1 - z0) * d4 > 0 && (z2 - z0) * d4 > 0 && (z3 - z1) * d4 > 0 && (z4 - z2) * d4 > 0;
      if(st4){ w4Px = z4; w4Dir = d4; w4Ovl = (z4 - z1) * d4 <= 0; w4Line = { t1: c[fb(0)].time, t2: t, p: z4, col: w4Ovl ? OR : RD, a: .7, w: 1, dot: true };
        w4Lbl = { time: c[fb(0)].time, price: z4, up: d4 !== 1, text: w4Ovl ? '4!' : '4', col: w4Ovl ? OR : RD, tip: w4Ovl ? '4파가 1파 영역 침범: 임펄스 아님 (조정·다이애고널)' : '4파 끝선' } } }
    if(showW4 && w4Dir !== 0){ w4Line.t2 = t;
      if((b.close - w4Px) * w4Dir < 0){ w4Break = true; texts.push({ time: t, price: w4Dir === 1 ? b.low : b.high, up: w4Dir !== 1, text: '⇄', col: MA, tip: '4파 끝 이탈: 5파 종료·전환 신호' }); w4Dir = 0 } }
    if(DBG) DBG.push([i, evt, tDir, opened, tradeClosed ? 1 : 0, closedR == null ? null : +closedR.toFixed(6), pDir, sigDir, tlBreak ? 1 : 0, w4Break ? 1 : 0, np ? +fp(0).toFixed(6) : null, hn, hiStruct]);
  }
  /* ── 화면 ── */
  const last = c[n - 1], T0 = c[Math.max(0, n - 3000)].time, tOf = k => c[Math.max(0, Math.min(n - 1, k))].time;
  const zzSeg = (L, col, a, w, dot) => L.filter(z => c[z.b2] && c[z.b2].time >= T0).slice(-400).map(z => ({ t1: tOf(z.b1), t2: tOf(z.b2), p1: z.p1, p2: z.p2, col, a, w, dot }));
  if(showZZ) segs.push(...zzSeg(zzL, GY, .55, 1, true));
  if(showHi) segs.push(...zzSeg(hzL, HC, .9, 3, false));
  if(tl02) segs.push({ t1: tOf(tl02.b1), t2: tOf(tl02.b2), p1: tl02.p1, p2: tl02.p2, col: tl02.col, a: .7, w: 1, dash: true, ext: tl02.ext });
  const outLines = lines.slice(-300); if(lP && pDir !== 0) outLines.push(lP); if(w4Line) outLines.push(w4Line);
  /* 진행 중인 후보: 선에 가격 꼬리표 */
  if(tDir !== 0){ [[lE, '진입 '], [lS, tHit1 ? '손절 (이동) ' : '손절 '], [l1, 'TP1 '], [l2, 'TP2 '], [l3, 'TP3 ']].forEach(([l, k]) => { l.t2 = null; l.label = k + px(l.p, v) }) }
  const boxes = []; let pocTop = null, pocBot = null;
  if(showPOC){ const vLen = Math.min(vpLen, n); let vHi = -Infinity, vLo = Infinity; for(let k = n - vLen; k < n; k++){ vHi = Math.max(vHi, c[k].high); vLo = Math.min(vLo, c[k].low) }
    const vStep = (vHi - vLo) / vpBins; if(vStep > 0){ const vols = new Array(vpBins).fill(0); for(let k = n - vLen; k < n; k++){ const hl3 = (c[k].high + c[k].low + c[k].close) / 3; const bi = Math.min(vpBins - 1, Math.max(0, Math.floor((hl3 - vLo) / vStep))); vols[bi] += +c[k].volume || 0 }
      const top = vols.indexOf(Math.max(...vols)); pocBot = vLo + top * vStep; pocTop = pocBot + vStep; boxes.push({ t1: c[n - vLen].time, t2: null, hi: pocTop, lo: pocBot, col: YL, a: .12, border: true, label: '매물대 (POC)' }) } }
  const outTexts = texts.slice(-250).concat(waveT.slice(-160), hLbls); if(w4Lbl) outTexts.push(w4Lbl);
  /* 상태표 */
  const panel = [];
  if(showTable){ const dayStop = lossToday >= maxLoss || (dayTgtR > 0 && dayR >= dayTgtR), HN = { '1h':'1H', '4h':'4H', '1d':'D' }[htf];
    panel.push(['상태', tDir === 1 ? '롱 후보 진행' : tDir === -1 ? '숏 후보 진행' : pDir !== 0 ? (pDir === 1 ? '롱 후보 대기' : '숏 후보 대기') : '관망', tDir === 1 || pDir === 1 ? 'u' : tDir === -1 || pDir === -1 ? 'd' : WH]);
    panel.push(['셋업', tDir !== 0 ? tKind : pDir !== 0 ? `${pKind} (트리거 ${px(pTrig, v)})` : '-', WH]);
    panel.push(['진입 / 손절', tDir !== 0 ? `${px(tEntry, v)} / ${px(tSL, v)}${tHit1 ? ' (이동)' : ''}` : pDir !== 0 ? `- / ${px(pSL, v)}` : '-', WH]);
    panel.push(['TP1 / 2 / 3', tDir !== 0 ? `${px(tTP1, v)} / ${px(tTP2, v)} / ${px(tTP3, v)}` : '-', WH]);
    panel.push(['상위 차수 (굵은 선)', showHi ? hiStruct : '-', HC]);
    panel.push(['하위 차수 (점선)', fStructTxt(), YL]);
    panel.push([`상위 추세 (${HN})`, HT.wait ? '상위 봉을 받는 중…' : htfDir === 1 ? '상승' : htfDir === -1 ? '하락' : '중립', htfDir === 1 ? 'u' : htfDir === -1 ? 'd' : WH]);
    if(tblFull){ panel.push(['남은 물량', tDir !== 0 ? nf(tRemain * 100, 0) + '%' : '-', WH], ['권장 배율', tDir !== 0 ? `${nf(tLev, 1)}배 (손절 시 -${nf(riskPct, 1)}%)` : '-', WH], ['시간 기한', tDir !== 0 && useTime && tDL != null ? `${Math.max(tDL - (n - 1), 0)}봉 남음` : '-', WH],
      ['오늘', `손절 ${lossToday}/${maxLoss} · ${nf(dayR, 2)}R${dayStop ? ' · 매매 중단' : ''}`, dayStop ? 'd' : WH], ['확인할 것', '내부 파동 셀 수 있나 · 시나리오 하나인가 · 상위 차수 위치', YL],
      ['0-2 추세선', !show02 ? '-' : tlDir === 0 ? '없음' : tlBroken ? '이탈 (본절·재분석)' : (tlDir === 1 ? '상승선 유효' : '하락선 유효'), tlBroken && tlDir !== 0 ? OR : WH],
      ['4파 끝선', !showW4 ? '-' : w4Dir === 0 ? '없음 또는 이탈' : px(w4Px, v) + (w4Ovl ? ' (1·4파 겹침)' : ''), w4Ovl && w4Dir !== 0 ? OR : WH], ['매물대 (POC)', showPOC && pocTop != null ? `${px(pocBot, v)} ~ ${px(pocTop, v)}` : '-', YL]) }
    if(showStats) panel.push(['가상 거래 (시간청산)', `${nTrades} (${nTimeOut})`, GY], ['수익 / 본절 / 손실', `${nWin} / ${nBE} / ${nLoss}`, GY], ['누적 R (수수료 전)', nf(sumR, 2) + 'R', sumR >= 0 ? 'u' : 'd'], ['평균 R', nTrades > 0 ? nf(sumR / nTrades, 2) + 'R' : '-', GY]);
    if(+p.mini) panel.splice(2) }
  const xe = ev[n - 2];
  return { x: [], _sh:{ boxes, lines: outLines, segs, marks: marks.slice(-200), texts: outTexts, panel }, _sig: sig, _ev: xe ? { t: c[n - 2].time, ...xe } : null,
    _st: { tDir, tKind, tEntry, tSL, tTP1, tTP2, tTP3, pDir, pKind, pTrig, hiStruct, low: fStructTxt(), htfDir, nTrades, nWin, nBE, nLoss, nTimeOut, sumR, nPiv: pvP.length, nHi: hpP.length, tlDir, tlBroken, w4Dir, poc: [pocBot, pocTop] } };
}

const evAlert = r => r && r._ev ? { t: r._ev.t, up: r._ev.up, msg: r._ev.msg } : null;
const chips = (ind) => [{ k:'more', label:'과거 더 보기', tip:'과거 봉을 더 불러와 가상 성과를 더 길게 봐요' }, { k:'mini', label: +ind.params.mini ? '표 펴기' : '표 접기', tip:'상태표를 "상태 · 셋업" 두 줄만 남기거나 다시 펴요' }];
const chip = async (k, ind, v) => { if(k === 'mini'){ ind.params.mini = +ind.params.mini ? 0 : 1; v.computeInd(ind, true); v.renderLegendInds(); v.app.save(); return }
  if(k === 'more'){ if(v._moreBusy) return; v._moreBusy = true; LC.toast && LC.toast('과거 봉을 더 불러오는 중이에요…', '', 2500); try{ for(let i = 0; i < 2 && !v.noMore; i++) await v.loadMore() }catch(e){} v._moreBusy = false; v.chart.timeScale().scrollToRealTime(); LC.toast && LC.toast(`지금 ${v.candles.length.toLocaleString('en-US')}봉으로 다시 계산했어요`, '', 3000) } };
const P = { pvLen:5, minDev:1.0, atrLen:14, showZZ:1, showHi:1, hiLen:15, hiDev:3.0,
  useE:1, eSLq0:0, useABC:1, abcSub:0, abcMin:0.618, abcMax:2.618, useImp:1, useTri:1, useED:1, useDiv:0, rsiLen:14, pendExp:30,
  abcT1:0.382, abcT2:0.5, abcT3:0.618, impT1:0.5, impT2:0.618, impT3:0.786, triT1:0.5, triT2:1.0, triT3:1.618, edT1:0.382, edT2:0.618, edT3:1.0, tp1Pct:50, tp2Pct:25,
  slBuf:0.2, beOnTp1:1, trailTp2:1, minRR:1.0, useTime:1, maxLoss:3, blockSame:1, dayTgtR:0, riskPct:5, maxLev:10,
  htfTf:240, htfLen:50, hideAgst:0, minScore:0, showStats:0, show02:1, showW4:1, showPOC:1, vpLen:200, vpBins:24, showTable:1, tblFull:0, showWave:1, mini:0 };
const LB = { pvLen:'피벗 좌우 봉 수 (클수록 큰 파동, 그만큼 늦게 확정)', minDev:'최소 스윙 크기 (ATR 배수)', atrLen:'ATR 길이', showZZ:'하위 차수 지그재그 (얇은 점선)', showHi:'상위 차수 지그재그 (굵은 선)', hiLen:'상위 차수 피벗 좌우 봉 수', hiDev:'상위 차수 최소 스윙 (ATR 배수)',
  useE:'E: 새 추세 임펄스 확인 → 첫 되돌림에서 추세 방향', eSLq0:'E 손절을 임펄스 시작점으로 (기본: 되돌림 끝)', useABC:'A: ABC 조정 완료 → 공통 구간 되돌림', abcSub:'A: C파 내부 5파 확인된 것만', abcMin:'C/A 길이 비율 최소', abcMax:'C/A 길이 비율 최대', useImp:'B: 5파 임펄스 완료 → 4파 끝 이탈 시 역방향', useTri:'C: 삼각수렴 ABCDE → D 돌파 시 추세 방향', useED:'D: 엔딩 다이애고널 → 4파 끝 이탈 시 역방향', useDiv:'A·B·D 셋업에 RSI 다이버전스 필수', rsiLen:'RSI 길이', pendExp:'B·C·D 대기 신호 유효 봉 수',
  abcT1:'A: TP1 (ABC 전체 되돌림)', abcT2:'A: TP2', abcT3:'A: TP3', impT1:'B: TP1 (임펄스 0→5 되돌림)', impT2:'B: TP2', impT3:'B: TP3', triT1:'C: TP1 (가장 긴 파동 배수, D 기준)', triT2:'C: TP2', triT3:'C: TP3', edT1:'D: TP1 (다이애고널 0→5 되돌림, 1 = 시작점)', edT2:'D: TP2', edT3:'D: TP3', tp1Pct:'TP1 청산 비중 %', tp2Pct:'TP2 청산 비중 %',
  slBuf:'손절 버퍼 (ATR 배수)', beOnTp1:'TP1 도달 시 손절가 → 진입가(본절)', trailTp2:'TP2 도달 시 손절가 → TP1', minRR:'최소 손익비 (TP2 기준)', useTime:'시간 청산 (기한 안에 TP1 미도달 시)', maxLoss:'하루 최대 손절 횟수', blockSame:'같은 방향 2연속 손절 시 그 방향 차단', dayTgtR:'하루 목표 R (0 = 끔)', riskPct:'포지션당 계좌 위험 %', maxLev:'권장 배율 상한',
  htfTf:'상위 추세 봉', htfLen:'상위 추세 EMA 길이', hideAgst:'상위 추세 반대 방향 후보 숨김', minScore:'근거 점수 최소 (0~4, 미만 숨김)', showStats:'가상 성과 통계 표시 (참고용, 수수료 미포함)',
  show02:'0-2 추세선과 이탈 경고', showW4:'4파 끝선과 이탈 경고', showPOC:'매물대(POC) 박스', vpLen:'매물대 계산 봉 수', vpBins:'가격 구간 수', showTable:'상태표 표시', tblFull:'상태표 전체 항목 (끄면 핵심만)', showWave:'신호 시 파동 번호 표시' };
DEFS.BWJ = { label:'백원좌 파동 후보 v2.4', overlay:true, params: P, labels: LB, colors:['rgba(0,0,0,0)'], series:[{ key:'x', type:'line', name:'' }], fill: SH, title:() => '파동 후보', calc: bwj, alert: evAlert, minAll: 0,
  ui:{ bool:['showZZ', 'showHi', 'useE', 'eSLq0', 'useABC', 'abcSub', 'useImp', 'useTri', 'useED', 'useDiv', 'beOnTp1', 'trailTp2', 'useTime', 'blockSame', 'hideAgst', 'showStats', 'show02', 'showW4', 'showPOC', 'showTable', 'tblFull', 'showWave'],
    sel:{ htfTf:[[60, '1시간'], [240, '4시간'], [1440, '일봉']] },
    groups:[['① 파동 추출 (지그재그)', ['pvLen', 'minDev', 'atrLen', 'showZZ', 'showHi', 'hiLen', 'hiDev'], '하위 차수 파동이 상위 파동 하나를 1-2-3-4-5 또는 a-b-c로 세분하는 구조로 보세요'],
      ['② 셋업', ['useE', 'eSLq0', 'useABC', 'abcSub', 'abcMin', 'abcMax', 'useImp', 'useTri', 'useED', 'useDiv', 'rsiLen', 'pendExp'], 'E는 "한 파동 보내주고 파동 마감 확인 후 진입". A의 C파 내부 5파 확인은 원본 백테스트에서 거래 수가 크게 줄고 거래당 성적은 소폭 나아졌다고 적혀 있어요'],
      ['③ 익절 (피보나치)', ['abcT1', 'abcT2', 'abcT3', 'impT1', 'impT2', 'impT3', 'triT1', 'triT2', 'triT3', 'edT1', 'edT2', 'edT3', 'tp1Pct', 'tp2Pct']],
      ['④ 손절 · 리스크', ['slBuf', 'beOnTp1', 'trailTp2', 'minRR', 'useTime', 'maxLoss', 'blockSame', 'dayTgtR', 'riskPct', 'maxLev'], '권장 배율 = 계좌 위험% ÷ 손절폭%. 시간 청산 기한: A = C파 형성 봉 수, B = 임펄스 형성 봉 수, C = 삼각형 형성의 절반, D = 다이애고널 형성의 50% 안에 시작점까지'],
      ['⑥ 확인 보조', ['htfTf', 'htfLen', 'hideAgst', 'minScore', 'showStats'], '15분·1시간 차트는 4시간, 4시간 차트는 일봉 권장. 근거 점수가 높다고 성적이 좋아지지는 않았다고 원본에 적혀 있어요'],
      ['⑦ 추세선 · 매물대', ['show02', 'showW4', 'showPOC', 'vpLen', 'vpBins']], ['⑤ 표시', ['showTable', 'tblFull', 'showWave'], '진입 표시(▲▼ 안의 E·A·B·C·D)와 ½ · 2 · 3 · ✕ · ⏱ · ⌁ · ⇄ · 4에 마우스를 올리면 설명이 보여요']], hide:['mini'] }, chips, chip };
DEFS.BWJ.cat = '내 지표'; DEFS.BWJ.desc = '지그재그로 파동을 세어 ABC 완료(A), 5파 완료(B), 삼각수렴(C), 엔딩 다이애고널(D), 새 추세 첫 되돌림(E) 후보 자리를 TP1·2·3, 손절, 근거 체크리스트와 함께 표시. 자동 매매 신호가 아니라 후보 알림용';
LC.IND.META.BWJ = [DEFS.BWJ.cat, DEFS.BWJ.desc];
Object.assign(LC.IND.GUIDE, {
  BWJ:{ tf:'15분·1시간·4시간봉. 상위 추세 봉은 15분·1시간 차트면 4시간, 4시간 차트면 일봉으로 바꿔 쓰세요. 피벗이 확정되려면 좌우 5봉이 필요해서 신호는 그만큼 늦게 떠요.',
    col:[['#26a69a', '초록 = 롱 후보와 목표선'], ['#ef5350', '빨강 = 숏 후보와 목표선'], [HC, '굵은 남색 선 = 상위 차수 지그재그와 ①~⑤ · Ⓐ~Ⓒ'], [GY, '얇은 회색 점선 = 하위 차수 지그재그, 회색 실선 = 손절선'], [AQ, '하늘색·분홍 점선 = 0-2 추세선 (이탈하면 ⌁)'], [RD, '빨간 점선 4 = 4파 끝선 (4! = 1파 영역 침범, 이탈하면 ⇄)'], [YL, '노란 상자 = 매물대(POC)']],
    sig:'▲▼ 안의 글자가 셋업이에요. E = 새 추세 임펄스 뒤 첫 되돌림, A = ABC 조정 완료, B = 5파 완료 뒤 4파 끝 이탈, C = 삼각수렴 D 돌파, D = 엔딩 다이애고널 4파 끝 이탈. 마우스를 올리면 손익비, 손절폭, 권장 배율, 근거 체크리스트가 보여요. TP1에서 반익절(½)하고 손절을 본절로, TP2에서 손절을 TP1로 올려요. 원본에 "v2 신호를 그대로 따르면 2023-04~2026-12 BTCUSDT 백테스트에서 손실"이라고 적혀 있어서, 진입은 내부 파동을 직접 세어 정하라는 지표예요.',
    by:'직접 만든 백원좌 파동 후보 v2.4 (채널 영상 복기를 규칙으로 옮긴 것). 진입 설명을 차트에 크게 쓰는 옵션은 빼고 마우스 오버 설명으로만 보여요. 피벗에서 같은 값이 나란히 있을 때의 처리는 원본과 다를 수 있어요' } });
if(LC.indPick){ LC.indPick.PRESETS.push({ name:'내 지표 · 백원좌 파동 후보', desc:'1시간봉에서 켜세요. 파동 후보 자리와 근거 체크리스트.', builtin:true, inds:[{ key:'VOL' }, { key:'BWJ' }] });
  const TG = LC.indPick.TAGS; TG['내 지표'] = [...(TG['내 지표'] || []), 'BWJ']; TG['엘리엇'] = [...(TG['엘리엇'] || []), 'BWJ']; TG['엘리어트'] = [...(TG['엘리어트'] || []), 'BWJ']; TG['파동'] = [...(TG['파동'] || []), 'BWJ']; TG['삼각수렴'] = ['BWJ']; TG['타점'] = [...(TG['타점'] || []), 'BWJ'] }
})();

;
/* js/ind7.js */
/* 내 지표 5차: 올인원 트레이딩 지표 v4 (근사판, AIO4). 올려 준 파인 스크립트를 규칙 그대로 옮긴 것.
   원본에도 "계산식·임계값은 공개되지 않아 정한 근사값"이라고 적혀 있어요. 이 사이트에서 받을 수 없는 자료(CME 선물 갭, USDT 도미넌스, 알트 시총)는 빠졌고,
   시장 국면은 BTC 일봉 추세만으로 판단해요 (원본은 세 가지 중 둘 이상이 같은 쪽일 때).
   봉마다 원본 순서대로: 공용 값 → 리본·101 EMA → 상위 봉 필터 → 시장 구조 → 반전 신호 → 4시간봉 패턴 → 스윕 피벗·다이버전스·추세선·매물대
   → 눌림 구간 → 돌파 점수 → 스윕·흡수 → 주요 가격 → 상위 이평선 → 10점 통합 진입. 상위 봉 값은 원본처럼 "직전에 마감된 상위 봉" 값만 써요. */
(() => {
const { DEFS, ema, rsiCalc } = LC.IND;
const hist = (...a) => LC.IND.ewHist ? LC.IND.ewHist(...a) : null;
const MI = '#00e5b0', PK = '#ff4d8d', YW = '#ffd166', SK = '#38bdf8', OG = '#fb923c', GT = '#8892a0', GY = '#787b86', SV = '#b2b5be', BK = '#000000';
const SH = { kind:'shapes', key:'_sh', color: MI, color2: PK, name:'롱 색 / 숏 색' };
const SEC = { '1m':60, '3m':180, '5m':300, '15m':900, '30m':1800, '1h':3600, '2h':7200, '4h':14400, '6h':21600, '8h':28800, '12h':43200, '1d':86400, '3d':259200, '1w':604800, '1M':2592000 };
const TFK = { 60:'1h', 240:'4h', 1440:'1d', 10080:'1w' };
const fin = x => x != null && isFinite(x);
const N0 = x => x == null ? NaN : x;
const px = (x, v) => !fin(x) ? '-' : LC.fmtN ? LC.fmtN(x, v && v.prec != null ? v.prec : LC.autoPrec(x)) : String(x);
const nf = (x, d) => { if(!fin(x)) return '-'; const s = String(+(+x).toFixed(d)); return s === '-0' ? '0' : s };

/* ta.atr(14): 첫 14봉 평균으로 시작하는 RMA */
const atrOf = (B, p) => { const o = new Array(B.length).fill(NaN); let r = null, s = 0;
  for(let i = 0; i < B.length; i++){ const b = B[i], tr = i === 0 ? b.high - b.low : Math.max(b.high - b.low, Math.abs(b.high - B[i - 1].close), Math.abs(b.low - B[i - 1].close));
    if(r == null){ s += tr; if(i === p - 1){ r = s / p; o[i] = r } } else { r = (r * (p - 1) + tr) / p; o[i] = r } } return o };
/* ta.pivothigh/low(L, L): 왼쪽은 같은 값까지 허용, 오른쪽은 더 낮아야(높아야) 해요 (사이트의 다른 지표와 같은 규칙) */
const pivH = (B, i, L) => { const m = i - L; if(m - L < 0) return null; const x = B[m].high; for(let k = m - L; k <= i; k++){ if(k === m) continue; if(k < m ? B[k].high > x : B[k].high >= x) return null } return x };
const pivL = (B, i, L) => { const m = i - L; if(m - L < 0) return null; const x = B[m].low; for(let k = m - L; k <= i; k++){ if(k === m) continue; if(k < m ? B[k].low < x : B[k].low <= x) return null } return x };
/* ta.highest/lowest(n): 지금 봉 포함 n봉, 모자라면 NaN */
const hiN = (B, i, n) => { if(i < n - 1) return NaN; let x = -Infinity; for(let k = i - n + 1; k <= i; k++) if(B[k].high > x) x = B[k].high; return x };
const loN = (B, i, n) => { if(i < n - 1) return NaN; let x = Infinity; for(let k = i - n + 1; k <= i; k++) if(B[k].low < x) x = B[k].low; return x };
/* ta.sma / ta.stdev (모집단): 창 안에 빈 값이 있으면 NaN */
const smaW = (a, p) => a.map((_, i) => { if(i < p - 1) return NaN; let s = 0; for(let k = i - p + 1; k <= i; k++){ if(!fin(a[k])) return NaN; s += a[k] } return s / p });
const stdW = (a, p, m) => a.map((_, i) => { if(!fin(m[i])) return NaN; let s = 0; for(let k = i - p + 1; k <= i; k++) s += (a[k] - m[i]) * (a[k] - m[i]); return Math.sqrt(s / p) });

/* 상위 봉 묶음 기준: 주봉은 월요일 0시(UTC), 월봉은 매월 1일 */
const WK0 = 345600;
const bucket = (t, tf) => tf === '1w' ? Math.floor((t - WK0) / 604800) * 604800 + WK0 : tf === '1M' ? (d => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / 1000)(new Date(t * 1000)) : Math.floor(t / SEC[tf]) * SEC[tf];
const canAgg = (tf, cSec) => tf === '1w' || tf === '1M' ? cSec <= 86400 && 86400 % cSec === 0 : SEC[tf] >= cSec && SEC[tf] % cSec === 0;
/* 상위 봉: 거래소에서 받은 봉 + 차트 봉을 묶은 최신 구간 (차트에 있는 구간은 늘 최신) */
const htfB = (c, tf, cSec, v, lim) => { const can = canAgg(tf, cSec), net = !!(v && v.market && v.market !== 'hl' && v.sym && lim);
  const rows = net ? hist(v.market, v.sym, tf, v, lim) : null, wait = net && rows == null, agg = [];
  if(can){ let cur = null; for(const b of c){ const k = bucket(b.time, tf); if(!cur || cur.time !== k){ cur = { time:k, open:b.open, high:b.high, low:b.low, close:b.close, volume:+b.volume || 0 }; agg.push(cur) } else { if(b.high > cur.high) cur.high = b.high; if(b.low < cur.low) cur.low = b.low; cur.close = b.close; cur.volume += +b.volume || 0 } } }
  if(!rows || !rows.length) return { B: agg, wait };
  if(!agg.length) return { B: rows, wait };
  const t0 = bucket(c[0].time, tf) === c[0].time ? agg[0].time : (agg[1] ? agg[1].time : Infinity);
  return { B: rows.filter(r => r.time < t0).concat(agg.filter(a => a.time >= t0)), wait } };
/* 차트 봉마다: cur = 그 봉이 속한 상위 봉, prv = 직전에 마감된 상위 봉 (원본의 lookahead + [1]) */
const mapIdx = (B, c, tf) => { const n = c.length, cur = new Int32Array(n).fill(-1), prv = new Int32Array(n).fill(-1); let j = 0;
  for(let i = 0; i < n; i++){ const t = c[i].time; while(j + 1 < B.length && B[j + 1].time <= t) j++;
    if(!B.length || B[j].time > t) continue; if(B[j].time === bucket(t, tf)){ cur[i] = j; prv[i] = j - 1 } else prv[i] = j } return { cur, prv } };
/* 여러 시간봉 추세 (원본 f_tr): 21·55 EMA로 ▲▲ ▲ – ▼ ▼▼ */
const fTr = (B, j) => { if(j < 0 || !B.length) return 0; const cl = B.map(b => b.close), a = N0(ema(cl, 21)[j]), b2 = N0(ema(cl, 55)[j]), x = cl[j];
  return x > a && a > b2 ? 2 : x > b2 ? 1 : x < a && a < b2 ? -2 : x < b2 ? -1 : 0 };
const ARW = v => v === 2 ? '▲▲' : v === 1 ? '▲' : v === -1 ? '▼' : v === -2 ? '▼▼' : '–';

function aio(c, p, st, v){
  const n = c.length, R = Math.round, I = k => R(+p[k]), F = k => +p[k], B1 = k => +p[k] !== 0;
  if(n < 30) return { x: [], e101: [], e200: [], _sh:{ panel:[['상태', '봉이 모자라요', GY]] } };
  const conf1 = B1('confirm'), allowShort = I('dirM') === 1, useHtf = B1('useHtf'), htfTf = TFK[I('htfTf')] || '4h';
  const showStruct = B1('showStruct'), showBos = B1('showBos'), structLen = Math.max(2, I('structLen'));
  const showEntry = B1('showEntry'), entryMin = I('entryMin'), entryCool = Math.max(0, I('entryCool')), slBuf = Math.max(0, F('slBuf')), tp1R = F('tp1R'), rrT = F('rrT');
  const showRib = B1('showRib'), showE101 = B1('showE101'), showE200 = B1('showE200'), showEBrk = B1('showEBrk'), flatLen = Math.max(1, I('flatLen')), flatThr = F('flatThr');
  const showSig = B1('showSig'), sig1m = B1('sig1m'), showDip = B1('showDip'), show4h = B1('show4h'), showDiv = B1('showDiv'), showClimax = B1('showClimax'), rsiLen = Math.max(2, I('rsiLen')), sigVol = F('sigVol');
  const showZone = B1('showZone'), showZHit = B1('showZHit'), bearOpt = I('bearOpt'), zPiv = Math.max(2, I('zPiv'));
  const showHw = B1('showHw'), vpLen = Math.min(400, Math.max(10, I('vpLen'))), vpBins = Math.min(60, Math.max(2, I('vpBins'))), hwThr = F('hwThr'), hwMin = Math.max(1, I('hwMin'));
  const showBrk = B1('showBrk'), showRt = B1('showRt'), showBrkLvl = B1('showBrkLvl'), brkLen = Math.max(2, I('brkLen')), brkMin = I('brkMin'), brkN = Math.max(1, I('brkN')), brkOk = F('brkOk');
  const showSwp = B1('showSwp'), showLiq = B1('showLiq'), showTl = B1('showTl'), showAbs = B1('showAbs'), swpLen = Math.max(2, I('swpLen')), swpRe = Math.max(1, I('swpRe')), absVol = F('absVol'), absBody = F('absBody');
  const showPd = B1('showPd'), showPw = B1('showPw'), showPm = B1('showPm'), showMon = B1('showMon'), showOpen = B1('showOpen');
  const showGhost = B1('showGhost'), g1Tf = TFK[I('g1Tf')] || '4h', g2Tf = TFK[I('g2Tf')] || '1d';
  const showDash = B1('showDash'), sprThr = I('sprThr'), showBurst = B1('showBurst'), alM = I('alM');
  const tick = v && v.prec != null ? Math.pow(10, -v.prec) : 1e-8, DBG = Array.isArray(p._dbg) ? p._dbg : null;
  const cSec = (v && SEC[v.tf]) || (c[1].time - c[0].time), is1m = cSec === 60, net = !!(v && v.market && v.sym), netK = net && v.market !== 'hl', waits = new Set();
  const T = c.map(b => b.time), O = c.map(b => b.open), H = c.map(b => b.high), L = c.map(b => b.low), C = c.map(b => b.close), V = c.map(b => +b.volume || 0);

  /* ── 2. 공용 계산 ── */
  const ATR = atrOf(c, 14), RSI = rsiCalc(C, rsiLen).map(N0), VS = smaW(V, 20), VR = V.map((x, i) => VS[i] > 0 ? x / VS[i] : 1);
  const BM = smaW(C, 20), SD = stdW(C, 20, BM), BU = BM.map((m, i) => m + 2 * SD[i]), BLo = BM.map((m, i) => m - 2 * SD[i]), BW = BM.map((m, i) => m > 0 ? (BU[i] - BLo[i]) / m * 100 : 0);
  const RG = c.map(b => b.high - b.low), LWk = c.map(b => Math.min(b.open, b.close) - b.low), UWk = c.map(b => b.high - Math.max(b.open, b.close)), BD = c.map(b => Math.abs(b.close - b.open)), BR = RG.map((r, i) => r > 0 ? BD[i] / r : 1);
  /* 힘 (Wave, 간이): MACD 폭 · 과열/침체 띠 · 띠 안에서 꺾임 */
  const M12 = ema(C, 12), M26 = ema(C, 26), WV = C.map((x, i) => M12[i] != null && M26[i] != null ? (M12[i] - M26[i]) / x * 1000 : NaN), WSD = stdW(WV, 100, smaW(WV, 100));
  const HOT = WV.map((w, i) => w > WSD[i] * 1.5), COLD = WV.map((w, i) => w < -WSD[i] * 1.5);
  const TU = WV.map((w, i) => i >= 2 && COLD[i - 1] && w > WV[i - 1] && WV[i - 1] <= WV[i - 2]), TD = WV.map((w, i) => i >= 2 && HOT[i - 1] && w < WV[i - 1] && WV[i - 1] >= WV[i - 2]);
  /* 압축 (Spring, 간이): 볼린저 폭이 최근 100봉 중 얼마나 좁은지 */
  const SPR = BW.map((w, i) => { let mn = NaN, mx = NaN; if(i >= 99){ mn = Infinity; mx = -Infinity; for(let k = i - 99; k <= i; k++){ if(BW[k] < mn) mn = BW[k]; if(BW[k] > mx) mx = BW[k] } }
    const raw = mx > mn ? (1 - (w - mn) / (mx - mn)) * 100 : 50; return R(Math.max(0, Math.min(100, raw))) });
  const TIGHT = SPR.map((_, i) => { if(i < 5) return false; let m = -Infinity; for(let k = i - 5; k <= i - 1; k++) if(SPR[k] > m) m = SPR[k]; return m >= sprThr });
  const BUP = C.map((x, i) => TIGHT[i] && RG[i] > ATR[i] * 1.5 && BR[i] >= .6 && x > O[i]), BDN = C.map((x, i) => TIGHT[i] && RG[i] > ATR[i] * 1.5 && BR[i] >= .6 && x < O[i]);
  /* ── 3. 6층 리본 · 101/200 EMA ── */
  const [E1, E2, E3, E4, E5, E6] = [8, 13, 21, 34, 55, 89].map(k => ema(C, k).map(N0)), E101 = ema(C, 101).map(N0), E200 = ema(C, 200).map(N0);
  const BELOW = C.map((_, i) => { if(i < 9) return NaN; let s = 0; for(let k = i - 9; k <= i; k++) if(C[k] < E101[k]) s++; return s });
  const CHI = c.map((_, i) => hiN(c, i, brkLen)), CLO = c.map((_, i) => loN(c, i, brkLen));
  /* ── B. 상위 봉 필터 (원본: 상위 봉 종가와 50·200 EMA, 직전에 마감된 봉) ── */
  const htfOk = SEC[htfTf] > cSec, HBIAS = new Int8Array(n), HACT = new Uint8Array(n);
  if(useHtf && htfOk){ const r = htfB(c, htfTf, cSec, v, 1000); if(r.wait) waits.add(htfTf); const B = r.B, cl = B.map(b => b.close), e50 = ema(cl, 50), e200 = ema(cl, 200), prv = mapIdx(B, c, htfTf).prv;
    for(let i = 0; i < n; i++){ const j = prv[i]; if(j < 0) continue; const hc = cl[j], a = N0(e50[j]), b2 = N0(e200[j]); if(!fin(b2)) continue; HACT[i] = 1; HBIAS[i] = hc > b2 && a > b2 ? 1 : hc < b2 && a < b2 ? -1 : 0 } }
  /* 시장 국면 (간이): BTC 현물 일봉의 종가와 50·200 EMA (직전에 마감된 일봉) */
  const RGM = new Int8Array(n); let rgB = null, rgWait = false;
  if(v && v.market === 'spot' && v.sym === 'BTCUSDT'){ const r = htfB(c, '1d', cSec, v, 1000); rgB = r.B; rgWait = r.wait }
  else if(net){ const rows = hist('spot', 'BTCUSDT', '1d', v, 1000); rgWait = rows == null; rgB = rows || [] }
  else if(p._rgSelf && cSec <= 86400) rgB = htfB(c, '1d', cSec, null, 0).B;
  if(rgB && rgB.length){ const cl = rgB.map(b => b.close), e50 = ema(cl, 50), e200 = ema(cl, 200), prv = mapIdx(rgB, c, '1d').prv;
    for(let i = 0; i < n; i++){ const j = prv[i]; if(j < 0) continue; const x = cl[j], a = N0(e50[j]), b2 = N0(e200[j]); RGM[i] = x > b2 && a > b2 ? 1 : x < b2 && a < b2 ? -1 : 0 } }
  if(rgWait) waits.add('BTC');
  /* ── 5. 4시간봉 (직전에 마감된 4시간봉과 그 앞 봉) ── */
  const tfOk4h = cSec <= 14400; let h4B = [], h4P = null, h4Cur = -1;
  if(tfOk4h){ const r = htfB(c, '4h', cSec, v, 1000); if(r.wait) waits.add('4h'); h4B = r.B; const m = mapIdx(h4B, c, '4h'); h4P = m.prv; h4Cur = m.cur[n - 1] }
  /* ── 10. 주요 가격: 전일·전주·전월 고저가와 시가 ── */
  const lvB = (tf, ok) => { if(!ok) return null; const r = htfB(c, tf, cSec, v, 1000); if(r.wait) waits.add(tf); return r.B.length ? { B: r.B, ...mapIdx(r.B, c, tf) } : null };
  const LD = lvB('1d', cSec <= 86400), LWb = lvB('1w', true), LMb = lvB('1M', true);
  const lvArr = (X, k, cur) => c.map((_, i) => { if(!X) return NaN; const j = cur ? X.cur[i] : X.prv[i]; return j >= 0 ? X.B[j][k] : NaN });
  const PDH = lvArr(LD, 'high'), PDL = lvArr(LD, 'low'), DOP = lvArr(LD, 'open', 1), PWH = lvArr(LWb, 'high'), PWL = lvArr(LWb, 'low'), WOP = lvArr(LWb, 'open', 1), PMH = lvArr(LMb, 'high'), PML = lvArr(LMb, 'low'), MOP = lvArr(LMb, 'open', 1);
  const monOk = cSec < 604800, ISMON = T.map(t => monOk && (Math.floor(t / 86400) + 4) % 7 === 1), MONH = new Array(n).fill(NaN), MONL = new Array(n).fill(NaN);
  /* ── 11. 상위 시간봉 101/200 EMA (직전에 마감된 봉) ── */
  const ghost = tf => { if(!(SEC[tf] > cSec)) return null; const r = htfB(c, tf, cSec, v, 1000); if(r.wait) waits.add(tf); if(!r.B.length) return null; const cl = r.B.map(b => b.close), a = ema(cl, 101), b2 = ema(cl, 200), prv = mapIdx(r.B, c, tf).prv;
    return { a: c.map((_, i) => prv[i] >= 0 ? N0(a[prv[i]]) : NaN), b: c.map((_, i) => prv[i] >= 0 ? N0(b2[prv[i]]) : NaN) } };
  const G1 = ghost(g1Tf), G2 = ghost(g2Tf), gOk1 = !!G1, gOk2 = !!G2;

  /* ── 봉마다 (원본 순서) ── */
  const texts = [], lns = [], boxes = [];
  const lbl = (i, price, text, o) => { if(!fin(price) || i < 0 || i >= n) return null; const t = { time: T[i], price, text, ...o }; texts.push(t); return t };
  const tAt = k => k >= n ? null : T[Math.max(0, k)];
  let stHi = null, stLo = null, stHiPrev = null, stLoPrev = null, stHiBar = null, stLoBar = null, stHiBroken = false, stLoBroken = false, stTrend = 0;
  let recPh = NaN, recPl = NaN, recPhBar = null, recPlBar = null, lowSweepCnt = 0, plBreakBar = null, phBreakBar = null, phSwept = false, plSwept = false;
  let prevPlPx = NaN, prevPlRsi = NaN, prevPhPx = NaN, prevPhRsi = NaN, lastBullDiv = null, lastBearDiv = null, lastTU = null, lastTD = null;
  let tlL1 = NaN, tlL2 = NaN, tlL1Bar = null, tlL2Bar = null, tlH1 = NaN, tlH2 = NaN, tlH1Bar = null, tlH2Bar = null, tlSupBroken = false, tlResBroken = false;
  let lsh = NaN, lsl = NaN, shBar = null, slBar = null, zDead = false, zTouched = false;
  const bsN = [0, 0, 0], bsOk = [0, 0, 0], bsFail = [0, 0, 0], band = s => s >= 8 ? 2 : s >= 5 ? 1 : 0;
  let bUpLvl = NaN, bUpTgt = NaN, bUpBar = null, bUpSc = 0, bUpRes = false, bUpLbl = null, bDnLvl = NaN, bDnTgt = NaN, bDnBar = null, bDnSc = 0, bDnRes = false, bDnLbl = null;
  let abBullBox = null, abBullLo = NaN, abBearBox = null, abBearHi = NaN, monHi = NaN, monLo = NaN, lastLRaw = null, lastSRaw = null;
  let vpArr = null, pocPx = NaN, hvnTop = NaN, hvnBot = NaN, vpReady = false, vpLo = NaN, vpStep = NaN;
  const FK = new Int8Array(n), SKk = new Int8Array(n), ev = [];
  let S = {};   /* 마지막 봉의 값 (대시보드용) */
  for(let i = 0; i < n; i++){
    const isConf = i < n - 1, confd = !conf1 || isConf, a = ATR[i], o = O[i], h = H[i], l = L[i], cl = C[i], vr = VR[i], lw = LWk[i], uw = UWk[i], body = BD[i], rng = RG[i];
    const e101 = E101[i], e200 = E200[i], e4 = E4[i], e6 = E6[i];
    /* 2. 압축 터짐 */
    if(showBurst && isConf){ if(BUP[i] && !(i > 0 && BUP[i - 1])) lbl(i, l - a * .6, '△ 터짐', { mid: true, col: OG, sz: 12, tip: '압축 구간을 큰 양봉으로 벗어남 (방향은 이 표시로 확인)' });
      if(BDN[i] && !(i > 0 && BDN[i - 1])) lbl(i, h + a * .6, '▽ 터짐', { mid: true, col: OG, sz: 12, tip: '압축 구간을 큰 음봉으로 벗어남 (방향은 이 표시로 확인)' }) }
    /* 3. 리본 색: 0 오름(롱 색) · 1 내림(흰색) · 2 애매(회색) */
    FK[i] = E1[i] > E2[i] && E2[i] > E3[i] ? 0 : E1[i] < E2[i] && E2[i] < E3[i] ? 1 : 2; SKk[i] = e4 > E5[i] && E5[i] > e6 ? 0 : e4 < E5[i] && E5[i] < e6 ? 1 : 2;
    /* 101 EMA 타점: 기울기는 ATR로 나눠 봐요 */
    const eOld = i >= flatLen ? E101[i - flatLen] : NaN, move = a > 0 ? Math.abs(e101 - eOld) / a : NaN, flat = move < flatThr, rNa = !(fin(e101) && fin(eOld)), rising = e101 > eOld, notRising = !rNa && !rising;
    const brk101 = cl > e101 && C[i - 1] <= E101[i - 1] && BELOW[i - 1] >= 5 && flat && cl > o;
    const sup101 = cl > e101 && C[i - 1] > E101[i - 1] && BELOW[i - 1] <= 2 && l <= e101 + a * .1 && (rising || flat) && (cl > o || lw > body);
    const rej101 = cl < e101 && C[i - 1] < E101[i - 1] && BELOW[i - 1] >= 8 && h >= e101 - a * .1 && (notRising || flat) && (cl < o || uw > body);
    if(showEBrk && confd){ if(brk101) lbl(i, l - a * .25, '▲ 101돌파', { col: BK, bgc: YW, tip: '101 EMA 기울기 완만화 후 상방 돌파' });
      if(sup101) lbl(i, l - a * .25, '▲ 101지지', { col: BK, bgc: YW, bga: .7, tip: '101 EMA 위에서 꼬리 터치 후 지지' });
      if(rej101 && allowShort) lbl(i, h + a * .25, '▼ 101저항', { up: true, col: BK, bgc: 'd', bga: .7, tip: '101 EMA 아래에서 꼬리 터치 후 저항' }) }
    const climax = (cl - E3[i]) > a * 3 && vr >= 2 && RSI[i] > 75, climaxPrev = i > 0 && (C[i - 1] - E3[i - 1]) > ATR[i - 1] * 3 && VR[i - 1] >= 2 && RSI[i - 1] > 75;
    if(showClimax && confd && climax && !climaxPrev) lbl(i, h + a, '🔥 클라이맥스', { mid: true, col: OG, sz: 12, tip: '포물선 움직임 + 거래량 폭발 = 클라이맥스 가능성. 보유 중이면 전량 익절 고려' });
    /* B. 상위 봉 · 국면 */
    const htfBias = HBIAS[i], htfActive = HACT[i] === 1, regime = RGM[i], bear = bearOpt === 1 || (bearOpt === 0 && regime === -1);
    /* A. 시장 구조 */
    const sph = pivH(c, i, structLen), spl = pivL(c, i, structLen);
    if(sph != null){ stHiPrev = stHi; stHi = sph; stHiBar = i - structLen; stHiBroken = false; if(showStruct) lbl(stHiBar, sph, stHiPrev == null ? 'H' : sph > stHiPrev ? 'HH' : 'LH', { up: true, col: 'd', a: .75 }) }
    if(spl != null){ stLoPrev = stLo; stLo = spl; stLoBar = i - structLen; stLoBroken = false; if(showStruct) lbl(stLoBar, spl, stLoPrev == null ? 'L' : spl > stLoPrev ? 'HL' : 'LL', { col: 'u', a: .75 }) }
    let bosUp = false, bosDn = false, chUp = false, chDn = false;
    if(isConf){
      if(stHi != null && !stHiBroken && cl > stHi){ stHiBroken = true; if(stTrend === -1) chUp = true; else bosUp = true; stTrend = 1;
        if(showBos){ lns.push({ k: 'l', t1: T[stHiBar], t2: T[i], p: stHi, col: 'u', a: .7, w: 1, dot: !chUp }); lbl(R((stHiBar + i) / 2), stHi, chUp ? 'CHoCH' : 'BOS', { up: true, col: 'u', tip: chUp ? '하락 구조에서 직전 고점 종가 돌파 = 상승 전환 첫 신호' : '상승 구조 지속 (직전 고점 종가 돌파)' }) } }
      if(stLo != null && !stLoBroken && cl < stLo){ stLoBroken = true; if(stTrend === 1) chDn = true; else bosDn = true; stTrend = -1;
        if(showBos){ lns.push({ k: 'l', t1: T[stLoBar], t2: T[i], p: stLo, col: 'd', a: .7, w: 1, dot: !chDn }); lbl(R((stLoBar + i) / 2), stLo, chDn ? 'CHoCH' : 'BOS', { col: 'd', tip: chDn ? '상승 구조에서 직전 저점 종가 이탈 = 하락 전환 첫 신호' : '하락 구조 지속 (직전 저점 종가 이탈)' }) } } }
    /* 4. 반전 신호 */
    const sigOk = !sig1m || is1m, rs = RSI[i];
    const vBot = sigOk && (rs < 33 || l <= BLo[i]) && (cl > o || lw > body * 1.2) && cl > l + rng * .35, strongB = vBot && vr >= sigVol, normalB = vBot && !strongB && vr >= 1.2;
    const topRev = sigOk && (rs > 68 || h >= BU[i]) && (cl < o || uw > body * 1.2) && cl < h - rng * .35, strongT = topRev && vr >= sigVol, normalT = topRev && !strongT && vr >= 1.2;
    const whaleL = vr >= sigVol * 1.3 && cl >= o && lw >= uw, whaleS = vr >= sigVol * 1.3 && cl < o && uw >= lw;
    const riskN = (stTrend === -1 ? 1 : 0) + (htfBias === -1 ? 1 : 0) + (cl < e200 ? 1 : 0), riskT = riskN >= 2 ? '높음' : riskN === 1 ? '보통' : '낮음';
    if(showSig && confd){
      if(strongB) lbl(i, l - a * .3, '⚡', { mid: true, col: SK, sz: 14, tip: `강한 바닥 반전 (거래량 동반)\n바닥 다시 깨질 위험: ${riskT}\n틀렸다고 볼 자리를 먼저 정하세요` });
      else if(normalB) lbl(i, l - a * .3, '⚡', { mid: true, col: YW, sz: 12, tip: `바닥 반전 (크게 밀린 뒤 V자 반등 시작)\n바닥 다시 깨질 위험: ${riskT}\n틀렸다고 볼 자리를 먼저 정하세요` });
      if(strongT || normalT) lbl(i, h + a * .3, '▼', { mid: true, col: 'd', sz: strongT ? 14 : 12, tip: strongT ? '강한 고점 반전 (거래량 동반)' : '고점 반전 (많이 오른 뒤 꺾이기 시작)' });
      if(whaleL) lbl(i, l - a * .75, '★', { mid: true, col: OG, sz: 12, tip: '큰손 (롱 쪽): 거래량으로만 추정해요. 원본도 현물 큰 체결·선물 포지션 자료 대신 거래량을 써요' });
      if(whaleS) lbl(i, h + a * .75, '★', { mid: true, col: 'd', sz: 12, tip: '큰손 (숏 쪽): 거래량으로만 추정해요' }) }
    /* 5. 4시간봉 패턴 */
    let h4o = NaN, h4h = NaN, h4l = NaN, h4c = NaN, h4o1 = NaN, h4c1 = NaN;
    if(h4P && h4P[i] >= 0){ const j = h4P[i], q = h4B[j]; h4o = q.open; h4h = q.high; h4l = q.low; h4c = q.close; if(j >= 1){ h4o1 = h4B[j - 1].open; h4c1 = h4B[j - 1].close } }
    const h4r = h4h - h4l, h4b = Math.abs(h4c - h4o), h4lw = Math.min(h4o, h4c) - h4l, h4tol = h4r * .05;
    const h4Ham = tfOk4h && h4r > 0 && h4lw >= h4b * 2 && (h4c - h4l) / h4r >= .65;
    const h4Bear = tfOk4h && h4c1 > h4o1 && h4c < h4o && h4o >= h4c1 - h4tol && h4c < h4o1, h4Bull = tfOk4h && h4c1 < h4o1 && h4c > h4o && h4o <= h4c1 + h4tol && h4c > h4o1;
    const h4New = i > 0 && tfOk4h && bucket(T[i], '4h') !== bucket(T[i - 1], '4h');
    if(show4h && tfOk4h && h4New){ if(h4Ham) lbl(i - 1, h4l - a * .5, '🔨 4H망치', { mid: true, col: 'u', tip: '직전 4시간봉 아래꼬리 망치형 마감' });
      if(h4Bull) lbl(i - 1, h4l - a * .5, '🟢 4H장악', { mid: true, col: 'u', tip: '직전 4시간봉 상승 장악형 마감' });
      if(h4Bear) lbl(i - 1, h4h + a * .5, '⚠️ 4H장악', { mid: true, col: 'd', tip: '직전 4시간봉 하락 장악형 마감 (조정/하락 주의)' }) }
    /* 6. 스윕용 피벗 · RSI 다이버전스 · 추세선 */
    const wph = pivH(c, i, swpLen), wpl = pivL(c, i, swpLen); let bullDiv = false, bearDiv = false;
    if(wph != null){ recPh = wph; recPhBar = i - swpLen; phBreakBar = null; phSwept = false; const rHi = RSI[i - swpLen];
      bearDiv = fin(prevPhPx) && wph > prevPhPx && rHi < prevPhRsi && rHi > 55; prevPhPx = wph; prevPhRsi = rHi; tlH2 = tlH1; tlH2Bar = tlH1Bar; tlH1 = wph; tlH1Bar = i - swpLen; tlResBroken = false }
    if(wpl != null){ recPl = wpl; recPlBar = i - swpLen; lowSweepCnt = 0; plBreakBar = null; plSwept = false; const rLo = RSI[i - swpLen];
      bullDiv = fin(prevPlPx) && wpl < prevPlPx && rLo > prevPlRsi && rLo < 45; prevPlPx = wpl; prevPlRsi = rLo; tlL2 = tlL1; tlL2Bar = tlL1Bar; tlL1 = wpl; tlL1Bar = i - swpLen; tlSupBroken = false }
    if(showDiv){ if(bullDiv) lbl(i - swpLen, wpl, 'D+', { col: SK, tip: 'RSI 상승 다이버전스 (가격 저점↓ · RSI 저점↑)' }); if(bearDiv) lbl(i - swpLen, wph, 'D-', { up: true, col: OG, tip: 'RSI 하락 다이버전스 (가격 고점↑ · RSI 고점↓)' }) }
    if(bullDiv) lastBullDiv = i; if(bearDiv) lastBearDiv = i; if(TU[i]) lastTU = i; if(TD[i]) lastTD = i;
    const bullDivRecent = lastBullDiv != null && i - lastBullDiv <= swpLen * 2, bearDivRecent = lastBearDiv != null && i - lastBearDiv <= swpLen * 2;
    const tuRecent = lastTU != null && i - lastTU <= 3, tdRecent = lastTD != null && i - lastTD <= 3;
    const tlSup = fin(tlL2) ? tlL1 + (tlL1 - tlL2) / (tlL1Bar - tlL2Bar) * (i - tlL1Bar) : NaN, tlRes = fin(tlH2) ? tlH1 + (tlH1 - tlH2) / (tlH1Bar - tlH2Bar) * (i - tlH1Bar) : NaN;
    let tlBrkUp = false, tlBrkDn = false;
    if(isConf){ if(fin(tlSup) && !tlSupBroken && cl < tlSup){ tlSupBroken = true; tlBrkDn = true } if(fin(tlRes) && !tlResBroken && cl > tlRes){ tlResBroken = true; tlBrkUp = true } }
    if(showTl){ if(tlBrkUp) lbl(i, h + a * .35, '▲ 추세선 돌파', { mid: true, col: 'u', tip: '저항선(고점끼리 이은 선) 위로 종가 마감' }); if(tlBrkDn) lbl(i, l - a * .35, '▼ 추세선 이탈', { mid: true, col: 'd', tip: '지지선(저점끼리 이은 선) 아래로 종가 마감' }) }
    /* 매물대: 최근 vpLen봉의 거래량을 가격 칸에 쌓아요 (원본처럼 최근 1500봉만) */
    pocPx = NaN; hvnTop = NaN; hvnBot = NaN; vpReady = false;
    const vHi = hiN(c, i, vpLen), vLo = loN(c, i, vpLen), vStep = (vHi - vLo) / vpBins;
    if(i >= vpLen && i >= n - 1 - 1500 && vStep > 0){ const vp = new Array(vpBins).fill(0);
      for(let k = 0; k < vpLen; k++){ const q = c[i - k], idx = Math.min(vpBins - 1, Math.max(0, Math.floor(((q.high + q.low + q.close) / 3 - vLo) / vStep))); vp[idx] += V[i - k] }
      let mx = -Infinity; for(const x of vp) if(x > mx) mx = x;
      if(mx > 0){ vpReady = true; const pi = vp.indexOf(mx); pocPx = vLo + vStep * (pi + .5); let lo = pi, hi = pi;
        while(lo > 0 && vp[lo - 1] >= mx * .6) lo--; while(hi < vpBins - 1 && vp[hi + 1] >= mx * .6) hi++;
        hvnBot = vLo + vStep * lo; hvnTop = vLo + vStep * (hi + 1) }
      if(i === n - 1){ vpArr = vp; vpLo = vLo; vpStep = vStep } }
    /* 7. 눌림 구간 (피보나치) */
    const lshPrev = lsh, lslPrev = lsl, zph = pivH(c, i, zPiv), zpl = pivL(c, i, zPiv);
    if(zph != null){ lsh = zph; shBar = i - zPiv } if(zpl != null){ lsl = zpl; slBar = i - zPiv }
    const ready = shBar != null && slBar != null, legUp = ready && shBar > slBar, legDn = ready && slBar > shBar;
    if(legUp && h > lsh){ lsh = h; shBar = i } if(legDn && l < lsl){ lsl = l; slBar = i }
    const zDir = legUp ? 1 : legDn ? -1 : 0, sRange = ready && lsh > lsl ? lsh - lsl : NaN, fib = f => zDir === 1 ? lsh - sRange * f : zDir === -1 ? lsl + sRange * f : NaN;
    const fTop = bear ? .5 : .382, fMid = bear ? .618 : .5, fBot = bear ? .786 : .618, fSl = bear ? .886 : .707;
    const zA = fib(fTop), zB = fib(fBot), zU = Math.max(zA, zB), zLo = Math.min(zA, zB), zT = fib(fMid), zSl = fib(fSl);
    if((lsh - lshPrev) !== 0 && fin(lsh - lshPrev) || (lsl - lslPrev) !== 0 && fin(lsl - lslPrev)){ zDead = false; zTouched = false }
    if(isConf && fin(zSl)){ if((zDir === 1 && cl < zSl) || (zDir === -1 && cl > zSl)) zDead = true }
    const zValid = zDir !== 0 && fin(sRange) && !zDead && (zDir === 1 || allowShort);
    const f382 = fib(.382), f500 = fib(.5), dip = zValid && zDir === 1 && e4 > e6 && l <= f500 && l > zSl && cl >= f382 && lw > body;
    if(showDip && dip && confd) lbl(i, l - a * .4, '⚡ 0.5푹찍', { col: BK, bgc: SK, tip: '상승 파동 0.5 피보나치 아래꼬리 푹찍 매수 타점' });
    const zHas = x => fin(x) && fin(zU) && fin(zLo) && x <= zU * 1.005 && x >= zLo * .995;
    const inEma = zHas(e101) || zHas(e200), inVp = fin(hvnTop) && fin(zU) && hvnBot <= zU && hvnTop >= zLo, inTl = zDir === 1 ? (!tlSupBroken && zHas(tlSup)) : (!tlResBroken && zHas(tlRes)), inBb = zDir === 1 ? zHas(BLo[i]) : zHas(BU[i]);
    const zScore = zValid ? (inEma ? 3 : 0) + (inVp ? 3 : 0) + (inTl ? 2 : 0) + (inBb ? 2 : 0) : 0;
    const inLong = zValid && zDir === 1 && l <= zU && cl >= zLo, inShort = zValid && zDir === -1 && h >= zLo && cl <= zU;
    const zEnter = isConf && !zTouched && (inLong || inShort);
    if(zEnter){ zTouched = true; if(showZHit) lbl(i, zDir === 1 ? l - a * .9 : h + a * .9, 'Z' + zScore, { mid: true, col: YW, tip: `눌림 구간 상자에 처음 들어온 봉 · 점수 ${zScore}/10\n구간도 깨질 수 있어요. 손절 기준: ${px(zSl, v)}` }) }
    /* 8. 돌파 점수 + ✓✕ 결과 + 성적표 + 리테스트 */
    const prevHi = i >= 1 ? CHI[i - 1] : NaN, prevLo = i >= 1 ? CLO[i - 1] : NaN, prevHi1 = i >= 2 ? CHI[i - 2] : NaN, prevLo1 = i >= 2 ? CLO[i - 2] : NaN;
    const brkUp = cl > prevHi && C[i - 1] <= prevHi1, brkDn = cl < prevLo && C[i - 1] >= prevLo1;
    const sVol = vr >= 2 ? 3 : vr >= 1.3 ? 2 : vr >= 1 ? 1 : 0, sBody = rng > 0 ? (BR[i] >= .7 ? 3 : BR[i] >= .45 ? 2 : 1) : 0;
    const sClose = brkUp ? ((cl - l) / Math.max(rng, tick) >= .75 ? 2 : 1) : ((h - cl) / Math.max(rng, tick) >= .75 ? 2 : 1), sMom = (brkUp && WV[i] > 0) || (brkDn && !(WV[i] > 0)) ? 2 : 0;
    const brkScore = Math.min(10, sVol + sBody + sClose + sMom);
    let retestL = false, retestS = false, fakeUp = false, fakeDn = false;
    if(isConf){
      if(fin(bUpLvl) && i > bUpBar){
        if(cl < bUpLvl){ if(!bUpRes){ fakeUp = bUpSc >= brkMin; bsFail[band(bUpSc)]++; if(bUpLbl){ bUpLbl.text += ' ✕'; bUpLbl.bgc = GY; bUpLbl.bga = .6 } } bUpLvl = NaN }
        else { if(!bUpRes && h >= bUpTgt){ bUpRes = true; bsOk[band(bUpSc)]++; if(bUpLbl) bUpLbl.text += ' ✓' }
          if(i - bUpBar >= 2 && l <= bUpLvl + a * .15 && cl > o){ retestL = bUpSc >= brkMin; bUpLvl = NaN } else if(i - bUpBar > brkN) bUpLvl = NaN } }
      if(fin(bDnLvl) && i > bDnBar){
        if(cl > bDnLvl){ if(!bDnRes){ fakeDn = bDnSc >= brkMin; bsFail[band(bDnSc)]++; if(bDnLbl){ bDnLbl.text += ' ✕'; bDnLbl.bgc = GY; bDnLbl.bga = .6 } } bDnLvl = NaN }
        else { if(!bDnRes && l <= bDnTgt){ bDnRes = true; bsOk[band(bDnSc)]++; if(bDnLbl) bDnLbl.text += ' ✓' }
          if(i - bDnBar >= 2 && h >= bDnLvl - a * .15 && cl < o){ retestS = bDnSc >= brkMin; bDnLvl = NaN } else if(i - bDnBar > brkN) bDnLvl = NaN } }
      const why = `거래량 ${sVol}/3 · 봉 크기 ${sBody}/3 · 마감 힘 ${sClose}/2 · 모멘텀 ${sMom}/2`;
      if(brkUp){ bUpLvl = prevHi; bUpTgt = prevHi + a * brkOk; bUpBar = i; bUpSc = brkScore; bUpRes = false; bUpLbl = null; bsN[band(brkScore)]++;
        if(showBrk && brkScore >= brkMin) bUpLbl = lbl(i, h + a * .2, `▲ 돌파 ${brkScore}/10`, { up: true, col: BK, bgc: brkScore >= 8 ? 'u' : YW, tip: why }) }
      if(brkDn){ bDnLvl = prevLo; bDnTgt = prevLo - a * brkOk; bDnBar = i; bDnSc = brkScore; bDnRes = false; bDnLbl = null; bsN[band(brkScore)]++;
        if(showBrk && brkScore >= brkMin) bDnLbl = lbl(i, l - a * .2, `▼ 이탈 ${brkScore}/10`, { col: BK, bgc: brkScore >= 8 ? 'd' : YW, tip: why }) } }
    if(showRt){ if(retestL) lbl(i, l - a * .2, '↺ 리테스트', { col: BK, bgc: 'u', tip: '돌파 레벨 되돌림 지지 확인' }); if(retestS && allowShort) lbl(i, h + a * .2, '↺ 리테스트', { up: true, col: BK, bgc: 'd', tip: '이탈 레벨 되돌림 저항 확인' }) }
    /* 9. 스윕 (손절 털고 되돌아온 봉) · 흡수 */
    const cp = i >= 1 ? C[i - 1] : NaN;
    const swLW = fin(recPl) && l < recPl && cl > recPl && cp >= recPl, swLR = fin(recPl) && plBreakBar != null && cl > recPl && i - plBreakBar <= swpRe;
    const swHW = fin(recPh) && h > recPh && cl < recPh && cp <= recPh, swHR = fin(recPh) && phBreakBar != null && cl < recPh && i - phBreakBar <= swpRe;
    const swLow = swLW || swLR, swHigh = swHW || swHR;
    if(isConf){
      if(swLR) plBreakBar = null; else if(plBreakBar == null && fin(recPl) && cl < recPl && cp >= recPl) plBreakBar = i; else if(plBreakBar != null && i - plBreakBar >= swpRe) plBreakBar = null;
      if(swHR) phBreakBar = null; else if(phBreakBar == null && fin(recPh) && cl > recPh && cp <= recPh) phBreakBar = i; else if(phBreakBar != null && i - phBreakBar >= swpRe) phBreakBar = null;
      if(swLow){ lowSweepCnt++; plSwept = true } if(swHigh) phSwept = true;
      if(fin(recPl) && cl < recPl) plSwept = true; if(fin(recPh) && cl > recPh) phSwept = true }
    const upSwL = swLow && e4 > e6, wSwL = swLow && lowSweepCnt >= 2, swLowZ = swLow && inLong, swHighZ = swHigh && inShort;
    if(showSwp && confd){
      if(swHigh) lbl(i, h + a * .15, swHighZ ? '● 스윕(구간)' : swHR ? '● 스윕(재이탈)' : '● 스윕', { mid: true, col: 'd', tip: '위쪽 스윕 · 고점 위 손절을 털고 내려옴' });
      if(swLow) lbl(i, l - a * .15, swLowZ ? '● 스윕(구간)' : wSwL ? '● W스윕' : upSwL ? '● 스윕(추세롱)' : swLR ? '● 스윕(재탈환)' : '● 스윕', { mid: true, col: 'u', tip: '아래쪽 스윕 · 저점 아래 손절을 털고 올라옴' + (swLowZ ? '\n눌림 구간 상자 안의 스윕 = 가장 의미가 큼' : '') }) }
    const isAbs = vr >= absVol && BR[i] <= absBody, absBull = isAbs && lw > uw, absBear = isAbs && uw > lw;
    if(isConf){
      if(fin(abBullLo)){ abBullBox.r = i + 1; if(cl < abBullLo){ abBullBox.col = GY; abBullBox.a = .07; abBullBox.ba = .3; abBullLo = NaN } }
      if(fin(abBearHi)){ abBearBox.r = i + 1; if(cl > abBearHi){ abBearBox.col = GY; abBearBox.a = .07; abBearBox.ba = .3; abBearHi = NaN } }
      if(showAbs && absBull){ lbl(i, l - a * .45, '◆', { mid: true, col: SK, tip: '매수 흡수: 거래량 폭발 + 작은 몸통 + 긴 아래꼬리. 저점 근처면 바닥을 받침' }); abBullBox = { t1: T[i], r: i + 1, hi: h, lo: l, col: SK, a: .1, border: true, ba: .4 }; boxes.push(abBullBox); abBullLo = l }
      if(showAbs && absBear){ lbl(i, h + a * .45, '◆', { mid: true, col: OG, tip: '매도 흡수: 거래량 폭발 + 작은 몸통 + 긴 윗꼬리. 고점 근처면 천장을 누름' }); abBearBox = { t1: T[i], r: i + 1, hi: h, lo: l, col: OG, a: .1, border: true, ba: .4 }; boxes.push(abBearBox); abBearHi = h } }
    /* 10. 주요 가격 · 월요일 범위 */
    const isMon = ISMON[i]; if(isMon && !(i > 0 && ISMON[i - 1])){ monHi = h; monLo = l } else if(isMon){ monHi = Math.max(fin(monHi) ? monHi : h, h); monLo = Math.min(fin(monLo) ? monLo : l, l) }
    MONH[i] = monHi; MONL[i] = monLo;
    const swpL = lv => fin(lv) && l < lv && cl > lv, swpH = lv => fin(lv) && h > lv && cl < lv;
    const lvlSwL = swpL(PDL[i]) || swpL(PWL[i]) || swpL(PML[i]) || (!isMon && swpL(monLo)), lvlSwH = swpH(PDH[i]) || swpH(PWH[i]) || swpH(PMH[i]) || (!isMon && swpH(monHi));
    /* 11. 상위 이평선 근처 지지·저항 */
    const gSup = (g, ok) => ok && fin(g) && l <= g + a * .2 && cl > g, gRes = (g, ok) => ok && fin(g) && h >= g - a * .2 && cl < g;
    const nearGS = (G1 && (gSup(G1.a[i], gOk1) || gSup(G1.b[i], gOk1))) || (G2 && (gSup(G2.a[i], gOk2) || gSup(G2.b[i], gOk2))) || false;
    const nearGR = (G1 && (gRes(G1.a[i], gOk1) || gRes(G1.b[i], gOk1))) || (G2 && (gRes(G2.a[i], gOk2) || gRes(G2.b[i], gOk2))) || false;
    /* C. 통합 진입 엔진 (10점) = 추세 3 + 위치 3 + 트리거 3 + 확인 1 */
    const nearES = (l <= e101 + a * .2 && cl > e101) || (l <= e200 + a * .2 && cl > e200), nearER = (h >= e101 - a * .2 && cl < e101) || (h >= e200 - a * .2 && cl < e200);
    const lHtf = htfActive ? htfBias === 1 : cl > e101, sHtf = htfActive ? htfBias === -1 : cl < e101;
    const lTrend = (stTrend === 1 ? 1 : 0) + (e4 > e6 && cl > e200 ? 1 : 0) + (lHtf ? 1 : 0);
    const lLoc = (inLong ? 1 : 0) + (inLong && zScore >= 5 ? 1 : 0) + (lvlSwL || nearES || nearGS ? 1 : 0);
    const lTrig = Math.min(3, (swLow ? 2 : 0) + (wSwL || swLowZ ? 1 : 0) + (strongB || normalB ? 1 : 0) + (dip ? 1 : 0) + (absBull ? 1 : 0) + (retestL || fakeDn ? 1 : 0) + (brk101 || sup101 ? 1 : 0) + (chUp || tlBrkUp ? 1 : 0));
    const lConf = (vr >= 1.3 && cl > o) || bullDivRecent || tuRecent || h4Ham || h4Bull ? 1 : 0, lScore = lTrend + lLoc + lTrig + lConf;
    const sTrend = (stTrend === -1 ? 1 : 0) + (e4 < e6 && cl < e200 ? 1 : 0) + (sHtf ? 1 : 0);
    const sLoc = (inShort ? 1 : 0) + (inShort && zScore >= 5 ? 1 : 0) + (lvlSwH || nearER || nearGR ? 1 : 0);
    const sTrig = Math.min(3, (swHigh ? 2 : 0) + (swHighZ ? 1 : 0) + (strongT || normalT ? 1 : 0) + (absBear ? 1 : 0) + (retestS || fakeUp ? 1 : 0) + (rej101 ? 1 : 0) + (chDn || tlBrkDn ? 1 : 0));
    const sConf = (vr >= 1.3 && cl < o) || bearDivRecent || tdRecent || h4Bear ? 1 : 0, sScore = sTrend + sLoc + sTrig + sConf;
    const longRaw = lTrig > 0 && lScore >= entryMin && htfBias !== -1 && isConf, shortRaw = allowShort && sTrig > 0 && sScore >= entryMin && htfBias !== 1 && isConf;
    const longSig = longRaw && (lastLRaw == null ? 1e5 : i - 1 - lastLRaw) >= entryCool, shortSig = shortRaw && (lastSRaw == null ? 1e5 : i - 1 - lastSRaw) >= entryCool;
    if(longRaw) lastLRaw = i; if(shortRaw) lastSRaw = i;
    const slL = loN(c, i, swpRe + 1) - a * slBuf, slS = hiN(c, i, swpRe + 1) + a * slBuf;
    const mgmt = '\n· 진입 뒤 바로 안 가면 손절선까지 기다리지 말고 정리\n· 1차 청산 뒤 손절을 본절로 올려 리스크 제거\n· 물타기·불타기 금지';
    if(showEntry && longSig){ const risk = Math.max(cl - slL, tick), t1 = cl + risk * tp1R, t2 = cl + risk * rrT;
      lbl(i, l - a * 1.3, `LONG ${lScore}/10`, { col: BK, bgc: 'u', sz: 12, tip: `추세 ${lTrend}/3 · 위치 ${lLoc}/3 · 트리거 ${lTrig}/3 · 확인 ${lConf}/1\n진입 ${px(cl, v)} / SL ${px(slL, v)}\n1차(${nf(tp1R, 2)}R) ${px(t1, v)} / 최종(${nf(rrT, 2)}R) ${px(t2, v)}${mgmt}` });
      lns.push({ k: 'l', t1: T[i], t2: tAt(i + 15), p: slL, col: 'd', a: 1, w: 1, dash: true }, { k: 'l', t1: T[i], t2: tAt(i + 15), p: t1, col: 'u', a: .6, w: 1, dot: true }, { k: 'l', t1: T[i], t2: tAt(i + 15), p: t2, col: 'u', a: 1, w: 1 }) }
    if(showEntry && shortSig){ const risk = Math.max(slS - cl, tick), t1 = cl - risk * tp1R, t2 = cl - risk * rrT;
      lbl(i, h + a * 1.3, `SHORT ${sScore}/10`, { up: true, col: BK, bgc: 'd', sz: 12, tip: `추세 ${sTrend}/3 · 위치 ${sLoc}/3 · 트리거 ${sTrig}/3 · 확인 ${sConf}/1\n진입 ${px(cl, v)} / SL ${px(slS, v)}\n1차(${nf(tp1R, 2)}R) ${px(t1, v)} / 최종(${nf(rrT, 2)}R) ${px(t2, v)}${mgmt}` });
      lns.push({ k: 'l', t1: T[i], t2: tAt(i + 15), p: slS, col: 'd', a: 1, w: 1, dash: true }, { k: 'l', t1: T[i], t2: tAt(i + 15), p: t1, col: 'u', a: .6, w: 1, dot: true }, { k: 'l', t1: T[i], t2: tAt(i + 15), p: t2, col: 'u', a: 1, w: 1 }) }
    /* 알림 (마감된 마지막 봉): 원본 알림 조건 */
    if(i === n - 2){ const E = (on, lvl, up, msg) => { if(on && alM >= lvl) ev.push({ up, msg }) };
      E(longSig, 0, true, `★ 통합 롱 진입 ${lScore}/10 · SL ${px(slL, v)}`); E(shortSig, 0, false, `★ 통합 숏 진입 ${sScore}/10 · SL ${px(slS, v)}`);
      E(zEnter, 1, zDir === 1, `눌림 구간 상자에 처음 들어왔어요 (${zScore}/10)`); E(swLowZ, 1, true, '눌림 구간 안에서 저점 손절을 털고 올라왔어요'); E(chUp, 1, true, 'CHoCH 상승 전환 (직전 스윙 고점 종가 돌파)'); E(chDn, 1, false, 'CHoCH 하락 전환 (직전 스윙 저점 종가 이탈)'); E(climax, 1, false, '클라이맥스 경고: 보유 중이면 익절을 고려하세요');
      E(strongB, 2, true, '강한 바닥 반전 (하늘색 번개)'); E(normalB, 2, true, '바닥 반전 (노란 번개)'); E(strongT || normalT, 2, false, '고점 반전 (분홍 삼각형)'); E(brk101, 2, true, '101 EMA 완만화 돌파'); E(sup101, 2, true, '101 EMA 지지');
      E(dip, 2, true, '상승장 0.5 피보나치 푹찍'); E(brkUp && brkScore >= 8, 2, true, `8점 이상 상방 돌파 (${brkScore}/10)`); E(fakeUp, 2, false, '가짜 돌파 (✕)'); E(retestL, 2, true, '돌파 레벨 리테스트 지지');
      E(tlBrkUp, 2, true, '저항선 위로 종가 마감'); E(tlBrkDn, 2, false, '지지선 아래로 종가 마감'); E(swLow, 2, true, '아래쪽 스윕'); E(swHigh, 2, false, '위쪽 스윕'); E(absBull, 2, true, '매수 흡수'); E(BUP[i] || BDN[i], 2, BUP[i], '압축 터짐') }
    if(i === n - 1) S = { zDir, zValid, zDead, zScore, inLong, inShort, inEma, inVp, inTl, inBb, zU, zLo, zT, zSl, bear, regime, htfBias, lScore, sScore, slL, slS, flat, h4Ham, h4Bull, h4Bear, tlSup, tlRes };
    if(DBG){ const r6 = x => fin(x) ? +x.toPrecision(10) : null, b = x => x ? 1 : 0;
      DBG.push([i, stTrend, b(bosUp) + 2 * b(bosDn) + 4 * b(chUp) + 8 * b(chDn), b(strongB) + 2 * b(normalB) + 4 * b(strongT) + 8 * b(normalT) + 16 * b(whaleL) + 32 * b(whaleS),
        b(h4Ham) + 2 * b(h4Bull) + 4 * b(h4Bear) + 8 * b(h4New), b(bullDiv) + 2 * b(bearDiv) + 4 * b(bullDivRecent) + 8 * b(bearDivRecent), b(tlBrkUp) + 2 * b(tlBrkDn) + 4 * b(tlSupBroken) + 8 * b(tlResBroken),
        zDir, b(zValid), zScore, b(inLong) + 2 * b(inShort) + 4 * b(zEnter) + 8 * b(dip) + 16 * b(zDead) + 32 * b(zTouched), b(brkUp) + 2 * b(brkDn) + 4 * b(fakeUp) + 8 * b(fakeDn) + 16 * b(retestL) + 32 * b(retestS), brkScore,
        bsN.concat(bsOk, bsFail).join(','), b(swLW) + 2 * b(swLR) + 4 * b(swHW) + 8 * b(swHR) + 16 * b(wSwL) + 32 * b(upSwL) + 64 * b(swLowZ) + 128 * b(swHighZ), lowSweepCnt, b(absBull) + 2 * b(absBear),
        b(lvlSwL) + 2 * b(lvlSwH) + 4 * b(isMon), lTrend * 1000 + lLoc * 100 + lTrig * 10 + lConf, sTrend * 1000 + sLoc * 100 + sTrig * 10 + sConf, b(longSig) + 2 * b(shortSig) + 4 * b(longRaw) + 8 * b(shortRaw),
        htfBias, regime, b(bear), b(brk101) + 2 * b(sup101) + 4 * b(rej101) + 8 * b(flat) + 16 * b(rising), b(climax) + 2 * b(BUP[i]) + 4 * b(BDN[i]) + 8 * b(TU[i]) + 16 * b(TD[i]) + 32 * b(HOT[i]) + 64 * b(COLD[i]), SPR[i],
        r6(pocPx), r6(hvnTop), r6(hvnBot), r6(zU), r6(zLo), r6(slL), r6(slS), r6(monHi), r6(monLo), r6(PDH[i]), r6(PDL[i]), r6(PWH[i]), r6(PML[i]), r6(tlSup), r6(tlRes),
        b(nearES) + 2 * b(nearER) + 4 * b(nearGS) + 8 * b(nearGR), G1 ? r6(G1.a[i]) : null, G2 ? r6(G2.b[i]) : null]) }
  }

  /* ── 마지막 봉에 그리는 것 ── */
  const li = n - 1, lc = C[li];
  if(showTl && fin(S.tlSup)) lns.push({ k: 's', t1: T[tlL2Bar], p1: tlL2, t2: T[li], p2: S.tlSup, col: 'u', a: tlSupBroken ? .3 : .8, w: 1, dot: tlSupBroken, ext: !tlSupBroken });
  if(showTl && fin(S.tlRes)) lns.push({ k: 's', t1: T[tlH2Bar], p1: tlH2, t2: T[li], p2: S.tlRes, col: 'd', a: tlResBroken ? .3 : .8, w: 1, dot: tlResBroken, ext: !tlResBroken });
  let hwIn = null;
  if(showHw && vpReady && vpArr){ const avg = vpArr.reduce((s, x) => s + x, 0) / vpBins; let run = null, nb = 0;
    for(let b = 0; b <= vpBins; b++){ const empty = b < vpBins && vpArr[b] < avg * hwThr; if(empty && run == null) run = b;
      if(!empty && run != null){ if(b - run >= hwMin && nb < 4){ const bb = vpLo + vpStep * run, bt = vpLo + vpStep * b, inside = lc <= bt && lc >= bb; if(inside) hwIn = [bt, bb];
          boxes.push({ t1: T[Math.max(0, li - vpLen)], t2: null, hi: bt, lo: bb, col: SK, a: inside ? .22 : .1, border: true, ba: .25, label: inside ? `빈 가격대 ${px(bt, v)} ~ ${px(bb, v)}` : '' }); nb++ } run = null } }
    lns.push({ k: 'l', t1: T[Math.max(0, li - vpLen)], t2: null, p: pocPx, col: YW, a: .7, w: 1, dot: true }) }
  const zCol = S.zDir === 1 ? YW : OG, why = (S.inEma ? '이평선 ' : '') + (S.inVp ? '매물대 ' : '') + (S.inTl ? '추세선 ' : '') + (S.inBb ? '볼밴' : '');
  if(showZone && S.zValid){ const zLeft = Math.max(S.zDir === 1 ? shBar : slBar, li - 300), za = S.zScore >= 8 ? .28 : S.zScore >= 5 ? .18 : .1;
    lns.push({ k: 's', t1: T[Math.max(slBar, li - 4000)], p1: lsl, t2: T[Math.max(shBar, li - 4000)], p2: lsh, col: 'w', a: .6, w: 1 });
    boxes.push({ t1: T[zLeft], t2: null, hi: S.zU, lo: S.zLo, col: zCol, a: za, border: true, ba: .9 });
    lns.push({ k: 'l', t1: T[zLeft], t2: null, p: S.zT, col: zCol, a: 1, w: 2, label: `눌림 구간 ${S.zDir === 1 ? '(롱 눌림)' : '(숏 되돌림)'}${S.bear ? ' · BEAR' : ''}: ${S.zScore}/10점 [${why.trim() || '피보나치 단독'}]` },
      { k: 'l', t1: T[zLeft], t2: null, p: S.zSl, col: 'd', a: 1, w: 1, dash: true, label: `SL ${px(S.zSl, v)}` }) }
  if(showBrkLvl){ lns.push({ k: 'l', t1: T[Math.max(0, li - brkLen)], t2: null, p: CHI[li], col: 'u', a: .45, w: 1, dot: true }, { k: 'l', t1: T[Math.max(0, li - brkLen)], t2: null, p: CLO[li], col: 'd', a: .45, w: 1, dot: true }) }
  if(showLiq && fin(recPh) && !phSwept) lns.push({ k: 'l', t1: T[recPhBar], t2: null, p: recPh, col: 'd', a: .35, w: 1, dash: true });
  if(showLiq && fin(recPl) && !plSwept) lns.push({ k: 'l', t1: T[recPlBar], t2: null, p: recPl, col: 'u', a: .35, w: 1, dash: true });
  /* 원본의 개수 한도 (라벨 500 · 선 200 · 상자 100): 오래된 것부터 지워져요 */
  const LL = lns.slice(-200), outLines = LL.filter(q => q.k === 'l' && fin(q.p)), outSegs = LL.filter(q => q.k === 's');
  const outBoxes = boxes.slice(-100).map(b => b.r != null ? { ...b, t2: tAt(b.r) } : b);
  /* 봉마다 값이 있는 선: 리본 · 주요 가격 · 상위 이평선 */
  const ribs = [], paths = [], RC1 = [['u', .18], ['w', .16], [GT, .15]], RC2 = [['u', .12], ['w', .1], [GT, .1]];
  if(showRib){ ribs.push({ a: E1, b: E3, k: FK, cols: RC1 }); if(!is1m) ribs.push({ a: E4, b: E6, k: SKk, cols: RC2 }) }
  if(showPd) paths.push({ v: PDH, col: 'd', a: .5, kind: 'dot' }, { v: PDL, col: 'u', a: .5, kind: 'dot' });
  if(showPw) paths.push({ v: PWH, col: 'd', a: .75, w: 1 }, { v: PWL, col: 'u', a: .75, w: 1 });
  if(showPm) paths.push({ v: PMH, col: 'd', a: .9, w: 2 }, { v: PML, col: 'u', a: .9, w: 2 });
  if(showMon && monOk) paths.push({ v: MONH, col: YW, a: .45, kind: 'cross' }, { v: MONL, col: YW, a: .45, kind: 'cross' });
  if(showOpen) paths.push({ v: DOP, col: GY, a: .6, kind: 'dot' }, { v: WOP, col: GY, a: .75, kind: 'dot' }, { v: MOP, col: GY, a: .9, kind: 'dot' });
  if(showGhost && G1) paths.push({ v: G1.a, col: YW, a: .45, w: 1, kind: 'step' }, { v: G1.b, col: 'w', a: .35, w: 1, kind: 'step' });
  if(showGhost && G2) paths.push({ v: G2.a, col: YW, a: .65, kind: 'dot' }, { v: G2.b, col: 'w', a: .55, kind: 'dot' });

  /* ── 12. 종합 대시보드 (마지막 봉) ── */
  const panel = []; let mtf = null, thesis = null;
  if(showDash){
    const wt = k => waits.has(k), mtfR = ['5m', '15m', '1h', '4h', '1d', '1w'].map(tf => { const s = SEC[tf];
      if(s === cSec) return fTr(c, li);
      if(s > cSec && canAgg(tf, cSec)){ const r = htfB(c, tf, cSec, v, tf === '5m' ? 300 : 1000); if(r.wait) waits.add('mtf'); const m = mapIdx(r.B, c, tf); return fTr(r.B, m.cur[li]) }
      if(!netK) return 0; const rows = hist(v.market, v.sym, tf, v, tf === '5m' ? 300 : 1000); if(rows == null){ waits.add('mtf'); return 0 }
      let j = rows.length - 1; while(j >= 0 && rows[j].time >= T[li] + cSec) j--; return fTr(rows, j) });
    const mSum = mtfR.reduce((s, x) => s + x, 0), aligned = mtfR.every(x => x > 0) || mtfR.every(x => x < 0); mtf = { v: mtfR, sum: mSum, aligned };
    const wUp = WV[li] > 0, wVol = VR[li] >= 1.1, rgS = RGM[li];
    thesis = R(Math.max(0, Math.min(10, 5 + 2.5 * (mSum / 12) + 1.5 * (rgS / 3) + (wUp ? 1 : -1) * (wVol ? 1 : .5))) * 10) / 10;
    const rgTxt = wt('BTC') ? 'BTC 일봉 받는 중…' : (S.regime === 1 ? '위험 선호' : S.regime === -1 ? '위험 회피' : '중립') + ' (BTC 일봉만)' + (S.bear ? ' · BEAR 켜짐' : '');
    panel.push(['시장 국면 (간이)', rgTxt, S.regime === 1 ? 'u' : S.regime === -1 ? 'd' : SV]);
    panel.push(['여러 시간봉 추세', waits.has('mtf') ? '시간봉 받는 중…' : `5m${ARW(mtfR[0])} 15m${ARW(mtfR[1])} 1h${ARW(mtfR[2])} 4h${ARW(mtfR[3])} D${ARW(mtfR[4])} W${ARW(mtfR[5])} = ${mSum}${aligned ? ' 정렬' : ''}`, mSum > 2 ? 'u' : mSum < -2 ? 'd' : SV]);
    panel.push(['시장 구조', stTrend === 1 ? '상승 구조 (HH·HL)' : stTrend === -1 ? '하락 구조 (LH·LL)' : '미정', stTrend === 1 ? 'u' : stTrend === -1 ? 'd' : SV]);
    panel.push(['101 EMA', (lc > E101[li] ? '위 (지지 기대)' : '아래 (저항 주의)') + (S.flat ? ' · 각도완만' : ''), lc > E101[li] ? 'u' : 'd']);
    const h4c0 = h4Cur >= 0 ? h4B[h4Cur] : null, h4Up = h4c0 && h4c0.close > h4c0.open;
    panel.push(['4시간봉 상태', !tfOk4h ? '해당 없음' : wt('4h') ? '4시간봉 받는 중…' : S.h4Ham ? '직전봉 망치형' : S.h4Bull ? '직전봉 상승장악' : S.h4Bear ? '직전봉 하락장악' : (h4Up ? '현재 4H 양봉 진행' : '현재 4H 음봉 진행'),
      !tfOk4h ? SV : S.h4Bear ? 'd' : (S.h4Ham || S.h4Bull || h4Up) ? 'u' : 'd']);
    panel.push(['힘 (파도, 간이)', (wUp ? '오르는 힘' : '내리는 힘') + (wVol ? ' · 돈도 같은 쪽' : ' · 돈 안 따라옴') + (HOT[li] ? ' · 과열' : COLD[li] ? ' · 침체' : '') + (lastTU != null && li - lastTU <= 3 ? ' · 꺾임↑' : lastTD != null && li - lastTD <= 3 ? ' · 꺾임↓' : ''), wUp ? 'u' : 'd']);
    panel.push(['압축 (간이)', `${SPR[li]}/100 ` + (SPR[li] >= sprThr ? '[임박 · 방향은 터짐 표시로]' : '[보통]'), SPR[li] >= sprThr ? OG : SV]);
    panel.push(['눌림 구간', S.zDir === 0 ? '파동 대기' : S.zDead ? '무효 (손절선 이탈)' : !S.zValid ? '숏 되돌림 (롱만 모드: 숨김)' : (S.zDir === 1 ? '롱 눌림 ' : '숏 되돌림 ') + S.zScore + '/10' + (S.inLong || S.inShort ? ' · 구간 진입' : ''), !S.zValid ? SV : zCol]);
    const bs = k => bsN[k] > 0 ? `${bsOk[k]}✓ ${bsFail[k]}✕ /${bsN[k]}` : '–';
    panel.push(['돌파 성적', `8+: ${bs(2)} | 5~7: ${bs(1)} | ~4: ${bs(0)}`, SV]);
    panel.push(['방향 점수 (간이)', `${nf(thesis, 1)} / 10 ` + (thesis >= 6.5 ? '(상승 쪽)' : thesis <= 3.5 ? '(하락 쪽)' : '(중립 부근)'), thesis >= 6.5 ? 'u' : thesis <= 3.5 ? 'd' : SV]);
    panel.push(['진입 점수', allowShort ? `롱 ${S.lScore} / 숏 ${S.sScore}  (기준 ${entryMin})` : `롱 ${S.lScore}  (기준 ${entryMin} · 롱만)`, S.lScore >= entryMin ? 'u' : allowShort && S.sScore >= entryMin ? 'd' : SV]);
    const gLong = !allowShort || S.lScore >= S.sScore, gSl = gLong ? S.slL : S.slS, gRisk = Math.max(Math.abs(lc - gSl), tick), g1 = gLong ? lc + gRisk * tp1R : lc - gRisk * tp1R, g2 = gLong ? lc + gRisk * rrT : lc - gRisk * rrT;
    panel.push(['손익비 가이드', `${gLong ? '롱' : '숏'} SL:${px(gSl, v)} | 1청:${px(g1, v)} | 최종:${px(g2, v)}`, SK]);
    if(hwIn) panel.push(['빈 가격대 안', `${px(hwIn[0], v)} ~ ${px(hwIn[1], v)} (반대편 끝이 다음 목표가 되기 쉬움)`, SK]);
    if(+p.mini) panel.splice(0, panel.length, panel[10], panel[11]) }
  if(Array.isArray(p._dbgT)) texts.forEach(t => p._dbgT.push([t.time, t.text, +t.price.toPrecision(10)]));
  const toS = A => { const o = []; for(let i = 0; i < n; i++) if(fin(A[i])) o.push({ time: T[i], value: A[i] }); return o };
  const xe = ev.length ? { t: T[n - 2], up: ev[0].up, msg: ev.map(e => e.msg).join(' / ') } : null;
  return { x: [], e101: showE101 ? toS(E101) : [], e200: showE200 ? toS(E200) : [],
    _sh:{ boxes: outBoxes, lines: outLines, segs: outSegs, texts: texts.slice(-500), panel, pl: { t: T, ribs, paths } }, _ev: xe,
    _st: { ...S, stTrend, mtf, thesis, spring: SPR[li], bs: [bsN, bsOk, bsFail], waits: [...waits], nTexts: texts.length, recPh, recPl, phSwept, plSwept } };
}

const evAlert = r => r && r._ev ? { t: r._ev.t, up: r._ev.up, msg: r._ev.msg } : null;
const chips = ind => [{ k:'dir', label: +ind.params.dirM ? '롱만으로' : '양방향으로', tip:'통합 진입 방향을 바꿔요 (원본 기본값은 롱만)' }, { k:'mini', label: +ind.params.mini ? '표 펴기' : '표 접기', tip:'대시보드를 "진입 점수 · 손익비" 두 줄만 남기거나 다시 펴요' }];
const chip = (k, ind, v) => { if(k === 'dir') ind.params.dirM = +ind.params.dirM ? 0 : 1; else if(k === 'mini') ind.params.mini = +ind.params.mini ? 0 : 1; else return;
  v.computeInd(ind, true); v.renderLegendInds(); v.app.save() };
const P = { confirm:1, dirM:0, useHtf:1, htfTf:240, alM:0,
  showStruct:0, showBos:1, structLen:5,
  showEntry:1, entryMin:6, entryCool:5, slBuf:0.2, tp1R:1.5, rrT:3.0,
  showRib:1, showE101:1, showE200:1, showEBrk:1, flatLen:5, flatThr:0.35,
  showSig:1, sig1m:1, showDip:1, show4h:1, showDiv:1, showClimax:1, rsiLen:14, sigVol:2.0,
  showZone:1, showZHit:1, bearOpt:0, zPiv:20,
  showHw:1, vpLen:150, vpBins:24, hwThr:0.25, hwMin:2,
  showBrk:1, showRt:1, showBrkLvl:1, brkLen:20, brkMin:5, brkN:30, brkOk:1.0,
  showSwp:1, showLiq:1, showTl:1, showAbs:1, swpLen:10, swpRe:3, absVol:2.2, absBody:0.35,
  showPd:1, showPw:1, showPm:1, showMon:1, showOpen:0,
  showGhost:1, g1Tf:240, g2Tf:1440,
  showDash:1, sprThr:75, showBurst:1, mini:0 };
const LB = { confirm:'봉 마감 확정 신호만 표시 (리페인팅 방지)', dirM:'통합 진입 방향', useHtf:'상위 타임프레임 추세 필터 사용', htfTf:'상위 타임프레임', alM:'알림 받을 신호 (🔔 켰을 때)',
  showStruct:'스윙 라벨 (HH/HL/LH/LL) 표시', showBos:'BOS / CHoCH 선 표시', structLen:'구조 피벗 길이',
  showEntry:'통합 진입 신호 + 손절/익절선 표시', entryMin:'진입 최소 점수 (0~10)', entryCool:'신호 재발생 대기 봉 수', slBuf:'손절 여유 (ATR 배수, 직전 저점보다 조금 더 아래)', tp1R:'1차 청산 위치 (R 배수)', rrT:'최종 목표 손익비 (R:R)',
  showRib:'6층 추세 리본 표시', showE101:'101 EMA 표시 (핵심 이평선)', showE200:'200 EMA 표시', showEBrk:'101 EMA 돌파 / 지지 / 저항 타점 표시', flatLen:'101 EMA 기울기 측정 봉 수', flatThr:'완만 판정 기준 (ATR 배수)',
  showSig:'반전 신호 (바닥⚡ / 고점▼ / 큰손★)', sig1m:'번개·삼각형은 1분봉에서만 (원본 기준)', showDip:"상승장 0.5 피보나치 '푹찍' 타점", show4h:'4시간봉 망치형 / 장악형 경고', showDiv:'RSI 다이버전스 표시', showClimax:'포물선·클라이맥스 경고 (전량 익절 고려)', rsiLen:'RSI 기간', sigVol:'강한 신호/큰손 거래량 배수',
  showZone:'눌림 구간 상자·노란 선·손절선·흰 선 표시', showZHit:'상자에 처음 들어온 봉 표시 (지난 자리)', bearOpt:'BEAR MARKET 모드', zPiv:'파동 피벗 길이',
  showHw:'빈 가격대 하늘색 띠 + 매물 최대 가격(노란 점선)', vpLen:'매물대 계산 기간 (봉)', vpBins:'매물대 칸 수', hwThr:'빈 칸 기준 (평균 매물 대비 비율)', hwMin:'빈 가격대 최소 두께 (칸)',
  showBrk:'종가 돌파 점수 라벨 + ✓✕ 결과', showRt:'돌파 후 리테스트 표시', showBrkLvl:'아직 안 뚫린 가까운 고점·저점 점선', brkLen:'고점·저점 찾기 기간', brkMin:'표시 최소 점수 (0~10)', brkN:'레벨 유효 기간 (봉)', brkOk:'✓ 판정: 레벨에서 더 간 거리 (ATR 배수)',
  showSwp:'스윕 (손절 털고 되돌아온 봉)', showLiq:'아직 안 털린 유동성 자리 점선', showTl:'추세선 (지지선·저항선 + 종가 돌파·이탈)', showAbs:'흡수 (거래량 큰 작은 몸통 봉)', swpLen:'스윕 고점·저점 찾기 (피벗 길이)', swpRe:'재탈환 인정 봉 수 (종가 이탈 후 복귀)', absVol:'흡수 거래량 기준 (배수)', absBody:'흡수 몸통 한도 (몸통/전체길이)',
  showPd:'전일 고가/저가', showPw:'전주 고가/저가', showPm:'전월 고가/저가', showMon:'월요일 범위', showOpen:'오늘·이번 주·이번 달 시가 (회색 점)',
  showGhost:'상위 시간봉 101/200 EMA 표시', g1Tf:'상위 시간봉 1 (계단선)', g2Tf:'상위 시간봉 2 (점)',
  showDash:'왼쪽 위 종합 대시보드 표시', sprThr:'압축 임박 기준', showBurst:'압축 터짐 표시 (압축을 큰 봉으로 벗어난 순간)' };
const GT4 = [[60, '1시간'], [240, '4시간'], [1440, '일봉'], [10080, '주봉']];
DEFS.AIO4 = { label:'올인원 트레이딩 지표 v4 (근사판)', overlay:true, params: P, labels: LB, colors:['rgba(0,0,0,0)', YW, SV],
  series:[{ key:'x', type:'line', name:'' }, { key:'e101', type:'line', name:'101 EMA', w:2 }, { key:'e200', type:'line', name:'200 EMA', w:2 }], fill: SH, title:() => '올인원 v4', calc: aio, alert: evAlert, minAll: 0,
  ui:{ bool:['confirm', 'useHtf', 'showStruct', 'showBos', 'showEntry', 'showRib', 'showE101', 'showE200', 'showEBrk', 'showSig', 'sig1m', 'showDip', 'show4h', 'showDiv', 'showClimax', 'showZone', 'showZHit', 'showHw', 'showBrk', 'showRt', 'showBrkLvl', 'showSwp', 'showLiq', 'showTl', 'showAbs', 'showPd', 'showPw', 'showPm', 'showMon', 'showOpen', 'showGhost', 'showDash', 'showBurst'],
    sel:{ dirM:[[0, '롱만 (원본 기본값)'], [1, '양방향']], htfTf:[[60, '1시간'], [240, '4시간'], [1440, '일봉']], bearOpt:[[0, '자동 (시장 국면 위험 회피 시)'], [1, '켜기'], [2, '끄기']], g1Tf: GT4, g2Tf: GT4,
      alM:[[0, '통합 진입 신호만'], [1, '진입 + 구간 진입·구간 안 스윕·CHoCH·클라이맥스'], [2, '원본 알림 조건 전부 (CME 갭·시간봉 정렬 제외)']] },
    groups:[['0. 공통 / 방향', ['confirm', 'dirM', 'useHtf', 'htfTf', 'alM'], '원본 기본값은 "롱만"이에요 (조정에 매수, 숏은 기본적으로 안 침)'],
      ['A. 시장 구조 (HH/HL/LH/LL · BOS · CHoCH)', ['showStruct', 'showBos', 'structLen']],
      ['C. 통합 진입 엔진 (10점 만점)', ['showEntry', 'entryMin', 'entryCool', 'slBuf', 'tp1R', 'rrT'], '추세 3 + 위치 3 + 트리거 3 + 확인 1. 상위 봉이 반대 방향이면 신호를 내지 않아요'],
      ['1. 추세 리본 & 101 EMA', ['showRib', 'showE101', 'showE200', 'showEBrk', 'flatLen', 'flatThr'], '리본 색: 오름 = 롱 색, 내림 = 흰색, 애매 = 회색. 1분봉에서는 가장 느린 층을 숨겨요'],
      ['2. 반전 신호 & 실전 패턴', ['showSig', 'sig1m', 'showDip', 'show4h', 'showDiv', 'showClimax', 'rsiLen', 'sigVol'], '번개가 꼭 오른다는 뜻은 아니에요. 큰손 별은 거래량으로만 추정해요'],
      ['3. 눌림 구간 (피보나치 눌림, 10점 만점)', ['showZone', 'showZHit', 'bearOpt', 'zPiv'], '근거 4가지: 이평선 3점 · 매물대 3점 · 추세선 2점 · 볼린저 밴드 2점. BEAR 모드면 0.5~0.786 구간, 손절 0.886'],
      ['3-2. 매물대 & 빈 가격대', ['showHw', 'vpLen', 'vpBins', 'hwThr', 'hwMin'], '빈 가격대 안에 둔 손절은 잘 안 지켜지고, 안에 들어오면 반대편 끝이 다음 목표가 되기 쉽다고 원본에 적혀 있어요'],
      ['4. 돌파 점수 (10점 만점)', ['showBrk', 'showRt', 'showBrkLvl', 'brkLen', 'brkMin', 'brkN', 'brkOk'], '되돌아오기 전에 더 가면 ✓, 먼저 레벨 안쪽으로 돌아오면 ✕(회색)'],
      ['5. 스윕 · 추세선 · 흡수', ['showSwp', 'showLiq', 'showTl', 'showAbs', 'swpLen', 'swpRe', 'absVol', 'absBody'], '흡수 상자는 종가로 깨지기 전까지 지지·저항, 깨지면 회색이 돼요'],
      ['6. 주요 가격', ['showPd', 'showPw', 'showPm', 'showMon', 'showOpen'], '원본의 CME 갭은 CME 선물 가격을 받을 수 없어서 빠졌어요. 주봉은 월요일 0시(UTC), 하루는 한국 오전 9시 기준이에요'],
      ['7. 상위 시간봉 이평선', ['showGhost', 'g1Tf', 'g2Tf'], '차트보다 큰 시간봉만 그려요 (직전에 마감된 봉 기준)'],
      ['8. 대시보드 / 압축', ['showDash', 'sprThr', 'showBurst']]], hide:['mini'] }, chips, chip };
DEFS.AIO4.cat = '내 지표'; DEFS.AIO4.desc = '6층 리본·101/200 EMA, 시장 구조(BOS·CHoCH), 피보나치 눌림 구간 점수, 돌파 점수와 ✓✕ 결과, 스윕·흡수·추세선, 전일·전주·전월 고저, 상위 시간봉 이평선, 10점 통합 진입 신호와 종합 대시보드를 한 번에. 원본에 적힌 대로 계산식은 근사값이에요';
LC.IND.META.AIO4 = [DEFS.AIO4.cat, DEFS.AIO4.desc];
Object.assign(LC.IND.GUIDE, {
  AIO4:{ tf:'15분·1시간·4시간봉. 원본 기본값이면 번개·삼각형은 1분봉에서만 떠요. 눌림 구간은 15분~1시간 = 작은 파동, 4시간 = 중간 파동, 일봉 이상 = 큰 조정으로 보라고 원본에 적혀 있어요.',
    col:[[MI, '민트 = 롱 쪽 (리본 오름, 지지, 아래쪽 스윕, LONG 신호)'], [PK, '분홍 = 숏 쪽 (손절선, 위쪽 스윕, 고점 반전)'], [YW, '노랑 = 101 EMA, 눌림 구간 상자와 목표선, Z 점수'], [SK, '하늘색 = 빈 가격대 띠, 강한 바닥 번개, 매수 흡수'], [OG, '주황 = 터짐, 클라이맥스, 큰손 별, 매도 흡수'], [GY, '회색 = 깨진 흡수 상자, 실패한 돌파(✕), 시가 점']],
    sig:'LONG n/10 = 추세(구조·리본·상위 봉) 3 + 위치(눌림 구간·구간 점수·주요 가격 스윕이나 이평선 근처) 3 + 트리거(스윕·반전·흡수·리테스트·101 EMA·CHoCH 등) 3 + 확인(거래량·다이버전스·힘 꺾임·4시간봉 패턴) 1이 기준 점수(기본 6) 이상일 때 떠요. 마우스를 올리면 점수 내역, 진입·손절·1차·최종 목표가 보여요. 원본의 관리 원칙: 바로 안 가면 손절선까지 기다리지 말고 정리, 1차 청산 뒤 손절을 본절로, 물타기·불타기 금지.',
    by:'올려 준 올인원 트레이딩 지표 v4 파인 스크립트를 옮긴 것. 원본에도 "계산식·임계값은 공개되지 않아 정한 근사값"이라고 적혀 있어요. 이 사이트에서 받을 수 없는 CME 선물 갭, USDT 도미넌스, 알트 시총(TOTAL3)은 빠졌고, 시장 국면은 BTC 일봉 추세만으로 판단해요(원본은 셋 중 둘 이상). 피벗에서 같은 값이 나란히 있을 때의 처리는 원본과 다를 수 있어요' } });
if(LC.indPick){ LC.indPick.PRESETS.push({ name:'내 지표 · 올인원 v4', desc:'1시간봉에서 켜세요. 리본·눌림 구간·돌파 점수·10점 진입 신호.', builtin:true, inds:[{ key:'VOL' }, { key:'AIO4' }] });
  const TG = LC.indPick.TAGS; ['내 지표', '올인원', '타점', '스윕', '피보나치', 'EMA', '매물대', '돌파', 'CHoCH'].forEach(k => { TG[k] = [...(TG[k] || []), 'AIO4'] }) }
})();

;
/* js/tbscan.js */
/* 오른쪽 창 "돌파": 추세 돌파 v5 규칙을 34개 코인에 한꺼번에 돌려 지금 신호·보유 상태를 보여요.
   원본의 "여러 코인 한눈에 보기" 표와 "동시에 보유할 최대 코인 수"를 옮긴 것. 창을 열었을 때만 봉을 받아요 (첫 화면 속도에 영향 없음). */
(() => {
const { $, esc, store } = LC;
const COINS = ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'BNB', '1000PEPE', 'NEAR', 'ENA', 'LINK', 'ADA', 'SUI', 'UNI', 'XMR', 'AVAX', 'AAVE', 'BCH', 'TAO', 'WLD', 'ZEC', 'LTC', 'TRX', 'XLM', 'ETC', 'DOT', 'FIL', 'HBAR', '1000SHIB', 'ICP', 'INJ', 'OP', 'APT', 'QNT', 'QTUM'];
const nm = s => s.replace(/^1000/, ''), TFN = { '1d':'일봉', '12h':'12시간봉' };
const P = {
  id:'tb', label:'추세 돌파 스캐너', icon:'<path d="M3 17h5l3-9 3 6h7"/><path d="M17 5h4v4"/><path d="M21 5l-6 6"/>',
  cfg: Object.assign({ tf:'1d', max:5, alert:false }, store.get('tbScan', {})), rows: null, at: 0, busy: false, seen: store.get('tbSeen', {}), mine: store.get('tbMine', {}), prev: store.get('tbPrev', {}),
  save(){ store.set('tbScan', this.cfg) },
  params(){ const v = this.app && this.app.v, i = v && v.inds.find(x => x.key === 'TBREAK'); return { ...LC.IND.DEFS.TBREAK.params, ...(i ? i.params : {}) } },
  mount(el, app){
    this.el = el; this.app = app;
    el.innerHTML = `<div class="flow-ctl tb-ctl"><span class="seg"><button data-tf="1d">일봉</button><button data-tf="12h">12시간봉</button></span>
        <label title="규칙대로라면 동시에 들고 있을 수 있는 코인 수. 꽉 차면 새 신호는 건너뛰어요">최대 보유 <input type="number" data-c="max" min="1" max="34" value="${+this.cfg.max || 5}" style="width:48px"></label>
        <label class="chk" title="사이트가 열려 있는 동안 15분마다 확인해서 알려요. 새 매수 신호 확정, 그리고 보유 중인 코인의 1차 익절·손절·청산선 이탈. 내 보유(★)를 표시해 두면 익절·손절·청산은 그 코인만 알려요"><input type="checkbox" data-c="alert" ${this.cfg.alert ? 'checked' : ''}>신호·청산 알림</label>
        <button class="hb" data-a="reload" title="지금 다시 받기">새로고침</button></div>
      <div class="tb-head"></div><div class="feed tb-feed"></div>
      <details class="tb-foot muted"><summary>이 표 읽는 법</summary>추세 돌파 v5 규칙(1차 익절 5R, 하락장 돌파는 건너뜀)을 각 코인에 그대로 돌린 결과예요. "보유 중"은 규칙대로 했다면의 상태이고, 실제 내 계좌와는 상관없어요. 실제로 산 코인은 줄 오른쪽의 ☆를 눌러 ★로 표시해 두세요. 하나라도 표시하면 "최대 보유"를 내 실제 보유 수로 세고, 익절·손절·청산 알림도 그 코인만 와요. 표시는 이 브라우저에만 저장되고 거래소 계좌는 보지 않아요. 마지막 봉은 아직 진행 중이라 마감 전까지 바뀔 수 있어요. 줄을 누르면 그 코인 차트가 열려요.</details>`;
    const seg = () => el.querySelectorAll('[data-tf]').forEach(b => b.classList.toggle('on', b.dataset.tf === this.cfg.tf)); seg();
    el.querySelector('.tb-ctl').onclick = e => { const b = e.target.closest('button'); if(!b) return; if(b.dataset.tf && b.dataset.tf !== this.cfg.tf){ this.cfg.tf = b.dataset.tf; this.save(); seg(); this.rows = null; this.load(true) } else if(b.dataset.a === 'reload') this.load(true) };
    /* 숫자는 치는 즉시 반영해요 (칸을 벗어날 때 표를 다시 그리면 그 순간 누른 줄이 눌리지 않아서) */
    el.querySelector('.tb-ctl').oninput = e => { if(e.target.dataset.c === 'max'){ this.cfg.max = Math.max(1, Math.min(34, Math.round(+e.target.value) || 5)); this.save(); this.render() } };
    el.querySelector('.tb-ctl').onchange = e => { const k = e.target.dataset.c; if(k === 'alert'){ this.cfg.alert = e.target.checked; this.save(); if(this.cfg.alert) this.load(false) } };
    el.querySelector('.tb-feed').onclick = e => { const m = e.target.closest('[data-m]'); if(m){ e.stopPropagation(); const s = m.dataset.m; if(this.mine[s]) delete this.mine[s]; else this.mine[s] = 1; store.set('tbMine', this.mine); this.render(); return } const r = e.target.closest('[data-s]'); if(r) this.open(r.dataset.s) };
    /* 창이 보이면 10분마다, 알림을 켰으면 창이 닫혀 있어도 15분마다 다시 확인 */
    setInterval(() => { if(document.hidden) return; const open = !this.el.hidden && !this.app.asideHidden, age = Date.now() - this.at; if((open && age > 6e5) || (this.cfg.alert && age > 9e5)) this.load(false) }, 60000);
    if(this.cfg.alert) setTimeout(() => this.load(false), 20000);
  },
  onShow(on){ if(on){ this.render(); if(!this.rows || Date.now() - this.at > 6e5) this.load(false) } },
  open(sym){ const v = this.app.active || this.app.v; if(!v) return; if(v.tf !== this.cfg.tf) v.tf = this.cfg.tf; this.app.openSymbol(sym, 'futures'); this.app.syncHeader && this.app.syncHeader();
    setTimeout(() => { const w = this.app.v; if(w && !w.inds.some(i => i.key === 'TBREAK')) w.addInd('TBREAK') }, 900) },
  async load(force){
    if(this.busy) return; if(!force && this.rows && Date.now() - this.at < 6e4) return; this.busy = true; const tf = this.cfg.tf, p = this.params(), D = LC.IND.DEFS.TBREAK, out = []; let done = 0; this.prog = `0 / ${COINS.length}`; this.render();
    try{ if(+p.reg !== 0){ await LC.IND.btcReady('1d') }
      const q = COINS.slice(), one = async () => { while(q.length){ const b = q.shift(), s = b + 'USDT'; let row = { b, s, err: true };
          try{ const r = await LC.getJSON(`${LC.EP.futures.rest}/klines?symbol=${s}&interval=${tf}&limit=400`), c = r.map(k => ({ time: Math.floor(k[0] / 1000), open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] }));
            if(c.length > 25){ const o = D.calc(c, p, {}, null); if(o._st){ const lt = (o._trades || []).slice(-1)[0]; row = { b, s, st: o._st, t: c[c.length - 1].time, n: c.length, lt: lt ? { t: c[lt.i1].time, kind: lt.kind, net: lt.net, e: lt.e } : null } } } }catch(e){}
          out.push(row); done++; this.prog = `${done} / ${COINS.length}`; if(done % 6 === 0) this.status() } };
      await Promise.all(Array.from({ length: 6 }, one));
      if(this.cfg.tf === tf){ this.rows = COINS.map(b => out.find(x => x.b === b)).filter(Boolean); this.at = Date.now(); this.p = p; this.notify() }
    }catch(e){} finally{ this.busy = false; this.prog = ''; this.render() }
  },
  /* 상태 풀이: sig = 오늘(마지막 봉) 신호, hold = 보유 중, rest = 하락장 신호라 건너뜀, wait = 기다림 */
  kind(r){ if(!r.st) return 'err'; const s = r.st; return s.S !== 0 && s.skip ? 'rest' : s.S === 1 ? 'sig' : s.S === 2 ? 'hold' : 'wait' },
  notify(){ if(!this.rows) return; if(!this.cfg.alert){ this.watch(); return } let ch = false;
    this.rows.forEach(r => { const k = this.kind(r); if(k !== 'hold' || r.st.bars !== 0) return; const id = this.cfg.tf + ':' + r.s; if(this.seen[id] === r.t) return; this.seen[id] = r.t; ch = true;
      LC.bigAlert({ tag:'돌파 알림', title:`${nm(r.b)} 추세 돌파 매수 신호 확정`, sub:`${TFN[this.cfg.tf]} · 이번 봉 시가 ${LC.fmtPx(r.st.e)}에 진입 · 손절 ${LC.fmtPx(r.st.sp)}`, dir:'up', dirText:'▲ 돌파', tone:'up', sym:r.s }) });
    if(ch) store.set('tbSeen', this.seen); this.watch() },
  /* 보유 중이던 코인의 변화: 지난번 확인 때의 상태와 견줘 1차 익절·손절·청산을 알려요. 내 보유(★)가 하나라도 있으면 그 코인만 */
  watch(){ if(!this.rows) return; const tf = this.cfg.tf, only = Object.keys(this.mine).length > 0, R = n => (n >= 0 ? '+' : '−') + Math.abs(n).toFixed(2) + 'R';
    this.rows.forEach(r => { if(!r.st) return; const id = tf + ':' + r.s, was = this.prev[id], s = r.st, hold = this.kind(r) === 'hold', say = this.cfg.alert && (!only || this.mine[r.s]);
      if(was && was.h && say){ const same = hold && Math.abs(s.e - was.e) < 1e-12 * Math.max(1, s.e), mineTxt = this.mine[r.s] ? '내 보유 · ' : '';
        if(same && s.tk >= 1 && !(was.tk >= 1)) LC.bigAlert({ tag:'돌파 알림', title:`${nm(r.b)} 1차 익절 자리 도달`, sub:`${mineTxt}${TFN[tf]} · 진입 ${LC.fmtPx(s.e)} · 지금 손절 ${LC.fmtPx(s.sp)}`, dir:'up', dirText:'▲ 익절', tone:'up', sym:r.s });
        else if(!same && r.lt && Math.abs(r.lt.e - was.e) < 1e-12 * Math.max(1, was.e)) LC.bigAlert({ tag:'돌파 알림', title:`${nm(r.b)} ${r.lt.kind === 1 ? (r.lt.net >= 0 ? '손절선에서 정리' : '손절') : '청산선 이탈'}`, sub:`${mineTxt}${TFN[tf]} · 규칙상 결과 ${R(r.lt.net)}${r.lt.kind === 1 ? '' : ' · 봉 마감 전이면 바뀔 수 있어요'}`, dir:'down', dirText: r.lt.kind === 1 ? '▼ 손절' : '▼ 청산', tone:'down', sym:r.s }) }
      this.prev[id] = hold ? { h: 1, e: s.e, tk: s.tk } : { h: 0 } });
    store.set('tbPrev', this.prev) },
  status(){ const h = this.el && this.el.querySelector('.tb-st'); if(h) h.textContent = this.busy ? `불러오는 중 ${this.prog || ''}` : this.at ? `${Math.max(0, Math.round((Date.now() - this.at) / 60000))}분 전 확인` : '' },
  render(){
    if(!this.el || this.el.hidden) return; const head = this.el.querySelector('.tb-head'), feed = this.el.querySelector('.tb-feed'), rc = store.get('riskCfg', {}), R = rc.acct && rc.pct ? rc.acct * rc.pct / 100 : null, max = +this.cfg.max || 5;
    const money = x => R ? (x >= 0 ? '+' : '−') + '$' + Math.abs(x * R).toFixed(Math.abs(x * R) >= 100 ? 0 : 2) : (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(2) + 'R';
    if(!this.rows){ head.innerHTML = `<div class="tb-sum"><b>34개 코인 현황</b> <span class="dim tb-st"></span></div>`; feed.innerHTML = `<div class="empty">${this.busy ? '34개 코인의 ' + TFN[this.cfg.tf] + '을 받는 중이에요…' : '아직 받지 않았어요. 새로고침을 눌러 주세요.'}</div>`; this.status(); return }
    const K = r => this.kind(r), rows = this.rows, ruleHeld = rows.filter(r => K(r) === 'hold').length, myN = COINS.filter(b => this.mine[b + 'USDT']).length, held = myN || ruleHeld, full = held >= max, mk = (rows.find(r => r.st) || { st:{ mk:true } }).st.mk, p = this.p || this.params();
    head.innerHTML = `<div class="tb-sum ${full ? 'full' : ''}"><b>34개 코인 현황: ${myN ? '내 보유' : '보유'} ${held} / 최대 ${max}</b>${myN ? ` <span class="dim">규칙상 ${ruleHeld}</span>` : ''}${full ? ' <span>꽉 참, 새 신호는 건너뛰기</span>' : ''} <span class="dim tb-st"></span></div>
      <div class="tb-mk"><span class="${mk ? 'up' : 'down'}">${+p.reg === 0 ? '하락장 쉬기 꺼짐' : mk ? `상승장 (BTC가 ${p.maN}일 평균 위)` : `하락장 (BTC가 ${p.maN}일 평균 아래) · 새 진입 쉬기`}</span><span class="dim">한 번 손절 ${R ? '$' + R.toFixed(2) : '1R'} · 돌파 ${p.n}봉 / 청산 ${p.x}봉</span></div>`;
    const ord = { sig:0, hold:1, rest:2, wait:3, err:4 }, dist = r => r.st && r.st.hi ? (r.st.hi / r.st.close - 1) * 100 : 999;
    const my = r => this.mine[r.s] ? 0 : 1, list = rows.slice().sort((a, b) => (K(a) === 'sig' ? -1 : my(a)) - (K(b) === 'sig' ? -1 : my(b)) || ord[K(a)] - ord[K(b)] || (K(a) === 'hold' ? a.st.bars - b.st.bars : dist(a) - dist(b)));
    feed.innerHTML = list.map(r => { const k = K(r), s = r.st; let tag, val, sub;
      if(k === 'err'){ tag = '<span class="dim">자료 없음</span>'; val = ''; sub = '이 코인의 봉을 받지 못했어요' }
      else if(k === 'sig'){ tag = `<b class="tb-t sig">오늘 신호</b>`; val = full ? '<span class="down">건너뛰기 (꽉 참)</span>' : '다음 봉 시가 매수'; sub = `예상 손절 ${LC.fmtPx(s.close - s.rk)} 근처${R ? ` · 살 수량 ${(R / s.rk).toPrecision(4)}개 (약 $${(R / s.rk * s.close).toFixed(0)})` : ''} · 봉 마감 후 확정` }
      else if(k === 'hold'){ const pnl = s.real + s.rem * (s.close - s.e) / s.rk; tag = `<b class="tb-t hold">보유 중</b>`; val = `<span class="${pnl >= 0 ? 'up' : 'down'}">${money(pnl)}</span>`;
        sub = `${s.bars === 0 ? '이번 봉 시가 진입' : s.bars + '봉째'} · 진입 ${LC.fmtPx(s.e)} · 손절 ${LC.fmtPx(s.sp)}${s.tk >= 1 ? ' · 1차 익절 완료' : ` · 1차 익절 ${LC.fmtPx(s.e + (+p.tp1r) * s.rk)}`}` }
      else if(k === 'rest'){ tag = `<span class="tb-t rest">쉬는 중</span>`; val = '<span class="dim">하락장 신호</span>'; sub = '신호가 났을 때 하락장이어서 이번 거래는 건너뛰어요' }
      else { const d = dist(r); tag = `<span class="tb-t wait">기다림</span>`; val = `<span class="dim">돌파선까지 ${d >= 0 ? '+' : ''}${d.toFixed(1)}%</span>`; sub = `돌파선 ${LC.fmtPx(s.hi)} · 지금 ${LC.fmtPx(s.close)}` }
      const mn = !!this.mine[r.s]; if(mn && k !== 'hold' && k !== 'err') sub = '내 보유로 표시했지만 규칙상으로는 보유가 아니에요 (청산됐거나 신호 전) · ' + sub;
      return `<div class="frow tb${mn ? ' mine' : ''}" data-s="${esc(r.s)}"><span><b>${esc(nm(r.b))}</b></span><span>${tag}</span><span class="num">${val}</span><button class="tb-my${mn ? ' on' : ''}" data-m="${esc(r.s)}" title="${mn ? '내 보유 표시 끄기' : '실제로 들고 있으면 눌러서 표시해요'}">${mn ? '★' : '☆'}</button><small class="dim tb-2">${sub}</small></div>` }).join('');
    this.status();
  }
};
P.COINS = COINS; LC.panels.push(P); LC.tbScan = P;
})();

;
/* js/fscan.js */
/* 오른쪽 창 "페이드": 엘리어트 페이드 v2.2 규칙을 알트코인 여러 개에 1시간봉으로 한꺼번에 돌려,
   지금 지정가를 걸어야 하는 코인과 보유 중인 코인을 보여요. 창을 열었을 때(또는 알림을 켰을 때)만 봉을 받아요. */
(() => {
const { esc, store } = LC;
const nm = s => s.replace(/^1000/, '').replace(/USDT$/, '');
const P = {
  id:'fs', label:'엘리어트 페이드 스캐너', icon:'<path d="M3 16l4-8 4 6 3-4 3 3 4-7"/><circle cx="14" cy="10" r="1.4"/>',
  cfg: Object.assign({ alert:false, src:'tb' }, store.get('fScan', {})), rows: null, at: 0, busy: false, seen: store.get('fSeen', {}),
  save(){ store.set('fScan', this.cfg) },
  /* 차트에 페이드 지표를 넣어 설정을 바꿨다면 그 설정으로 훑어요 */
  params(){ const v = this.app && this.app.v, i = v && v.inds.find(x => x.key === 'EFADE'); return { ...LC.IND.DEFS.EFADE.params, ...(i ? i.params : {}) } },
  coins(){ const base = (LC.tbScan ? LC.tbScan.COINS : ['ETH', 'SOL', 'XRP', 'DOGE']).filter(b => b !== 'BTC').map(b => b + 'USDT'); if(this.cfg.src !== 'my') return base;
    const L = LC.panels.find(x => x.id === 'list'), fav = (L && L.favs ? L.favs('futures') : store.get('favs_futures', [])).filter(s => s && /USDT$/.test(s) && s !== 'BTCUSDT' && !s.includes(':')); return fav.length ? [...new Set(fav)].slice(0, 40) : base },
  mount(el, app){
    this.el = el; this.app = app;
    el.innerHTML = `<div class="flow-ctl tb-ctl"><span class="seg"><button data-src="tb">주요 알트 33개</button><button data-src="my">내 목록</button></span>
        <label class="chk" title="사이트가 열려 있는 동안 10분마다 확인해서, 새로 지정가를 걸어야 하는 코인을 알려요"><input type="checkbox" data-c="alert" ${this.cfg.alert ? 'checked' : ''}>새 신호 알림</label>
        <button class="hb" data-a="reload" title="지금 다시 받기">새로고침</button></div>
      <div class="tb-head"></div><div class="feed tb-feed"></div>
      <details class="tb-foot muted"><summary>이 표 읽는 법</summary>엘리어트 페이드 v2.2 규칙을 각 코인의 1시간봉(최근 1,000봉)에 그대로 돌린 결과예요. "지정가 대기"는 지금 주문을 걸어 둘 자리이고, 남은 시간이 지나거나 먼저 P0에 닿으면 취소예요. "보유 중"은 규칙대로 했다면의 상태라 실제 내 계좌와는 상관없어요. 차트에 넣은 페이드 지표의 설정을 그대로 써요 (B 스프링과 4H 스윙은 1시간봉을 묶어 만든 4시간봉으로 계산). 줄을 누르면 그 코인 1시간봉이 열려요.</details>`;
    const seg = () => el.querySelectorAll('[data-src]').forEach(b => b.classList.toggle('on', b.dataset.src === this.cfg.src)); seg();
    el.querySelector('.tb-ctl').onclick = e => { const b = e.target.closest('button'); if(!b) return; if(b.dataset.src && b.dataset.src !== this.cfg.src){ this.cfg.src = b.dataset.src; this.save(); seg(); this.rows = null; this.load(true) } else if(b.dataset.a === 'reload') this.load(true) };
    el.querySelector('.tb-ctl').onchange = e => { if(e.target.dataset.c === 'alert'){ this.cfg.alert = e.target.checked; this.save(); if(this.cfg.alert) this.load(false) } };
    el.querySelector('.tb-feed').onclick = e => { const r = e.target.closest('[data-s]'); if(r) this.open(r.dataset.s) };
    setInterval(() => { if(document.hidden) return; const open = !this.el.hidden && !this.app.asideHidden, age = Date.now() - this.at; if((open && age > 3e5) || (this.cfg.alert && age > 6e5)) this.load(false) }, 60000);
    if(this.cfg.alert) setTimeout(() => this.load(false), 30000);
  },
  onShow(on){ if(on){ this.render(); if(!this.rows || Date.now() - this.at > 3e5) this.load(false) } },
  open(sym){ const v = this.app.active || this.app.v; if(!v) return; if(v.tf !== '1h') v.tf = '1h'; this.app.openSymbol(sym, 'futures'); this.app.syncHeader && this.app.syncHeader();
    setTimeout(() => { const w = this.app.v; if(w && !w.inds.some(i => i.key === 'EFADE')) w.addInd('EFADE') }, 900) },
  async load(force){
    if(this.busy) return; if(!force && this.rows && Date.now() - this.at < 6e4) return; this.busy = true; const src = this.cfg.src, p = this.params(), D = LC.IND.DEFS.EFADE, list = this.coins(), out = []; let done = 0; this.prog = `0 / ${list.length}`; this.render();
    try{ if(+p.filt !== 0) await LC.IND.btcReady('1h');
      const q = list.slice(), one = async () => { while(q.length){ const s = q.shift(); let row = { s, err: true };
          try{ const r = await LC.getJSON(`${LC.EP.futures.rest}/klines?symbol=${s}&interval=1h&limit=1000`), c = r.map(k => ({ time: Math.floor(k[0] / 1000), open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] }));
            if(c.length > 100){ const o = D.calc(c, p, {}, null); if(o._st) row = { s, st: o._st, n: c.length } } }catch(e){}
          out.push(row); done++; this.prog = `${done} / ${list.length}`; if(done % 5 === 0) this.status() } };
      await Promise.all(Array.from({ length: 5 }, one));
      if(this.cfg.src === src){ this.rows = list.map(s => out.find(x => x.s === s)).filter(Boolean); this.at = Date.now(); this.p = p; this.notify() }
    }catch(e){} finally{ this.busy = false; this.prog = ''; this.render() }
  },
  /* pend = 지정가 대기, hold = 보유 중, wait = 신호 기다림, quiet = 조용해서 진입 금지, short = 봉이 모자람 */
  kind(r){ if(!r.st) return 'err'; const s = r.st; return s.act ? (s.act.hold ? 'hold' : 'pend') : r.n < 760 ? 'short' : !s.volOk && +(this.p || this.params()).filt !== 0 ? 'quiet' : 'wait' },
  notify(){ if(!this.cfg.alert || !this.rows) return; let ch = false;
    this.rows.forEach(r => { if(this.kind(r) !== 'pend') return; const a = r.st.act; if(this.seen[r.s] === a.id) return; this.seen[r.s] = a.id; ch = true;
      LC.bigAlert({ tag:'페이드 알림', title:`${nm(r.s)} ${a.dir > 0 ? '롱' : '숏'} 지정가 ${LC.fmtPx(a.eP)}`, sub:`손절 ${LC.fmtPx(a.sP)} · TP1 ${LC.fmtPx(a.t1)} · ${a.left}시간 안에 체결 안 되면 취소`, dir: a.dir > 0 ? 'up' : 'down', dirText: a.dir > 0 ? '▲ 롱 대기' : '▼ 숏 대기', tone: a.dir > 0 ? 'up' : 'down', sym:r.s }) });
    if(ch) store.set('fSeen', this.seen) },
  status(){ const h = this.el && this.el.querySelector('.tb-st'); if(h) h.textContent = this.busy ? `불러오는 중 ${this.prog || ''}` : this.at ? `${Math.max(0, Math.round((Date.now() - this.at) / 60000))}분 전 확인` : '' },
  render(){
    if(!this.el || this.el.hidden) return; const head = this.el.querySelector('.tb-head'), feed = this.el.querySelector('.tb-feed'), rc = store.get('riskCfg', {}), R = rc.acct && rc.pct ? rc.acct * rc.pct / 100 : null;
    const money = x => R ? (x >= 0 ? '+' : '−') + '$' + Math.abs(x * R).toFixed(Math.abs(x * R) >= 100 ? 0 : 2) : (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(2) + 'R';
    if(!this.rows){ head.innerHTML = `<div class="tb-sum"><b>엘리어트 페이드 현황</b> <span class="dim tb-st"></span></div>`; feed.innerHTML = `<div class="empty">${this.busy ? '코인들의 1시간봉을 받는 중이에요…' : '아직 받지 않았어요. 새로고침을 눌러 주세요.'}</div>`; this.status(); return }
    const K = r => this.kind(r), rows = this.rows, cnt = k => rows.filter(r => K(r) === k).length, p = this.p || this.params(), any = rows.find(r => r.st), f = +p.filt !== 0;
    head.innerHTML = `<div class="tb-sum"><b>${rows.length}개 코인: 지정가 대기 ${cnt('pend')} · 보유 ${cnt('hold')}</b> <span class="dim tb-st"></span></div>
      <div class="tb-mk">${any && f ? `<span><span class="${any.st.bL ? 'up' : 'down'}">롱 ${any.st.bL ? '받음' : '안 받음'}</span> · <span class="${any.st.bS ? 'up' : 'down'}">숏 ${any.st.bS ? '받음' : '안 받음'}</span> <span class="dim">(BTC 30일 ${any.st.br >= 0 ? '+' : ''}${any.st.br.toFixed(1)}%)</span></span>` : '<span class="dim">상황 필터 꺼짐</span>'}<span class="dim">기준 ${p.th}% · 한 번 손절 ${R ? '$' + R.toFixed(2) : '1R'}${+p.useB ? ' · B 켜짐' : ''}</span></div>`;
    const ord = { pend:0, hold:1, wait:2, quiet:3, short:4, err:5 }, list = rows.slice().sort((a, b) => ord[K(a)] - ord[K(b)] || (K(a) === 'pend' ? b.st.act.id - a.st.act.id : K(a) === 'hold' ? a.st.act.bars - b.st.act.bars : (b.st ? b.st.atrp || 0 : 0) - (a.st ? a.st.atrp || 0 : 0)));
    feed.innerHTML = list.map(r => { const k = K(r), s = r.st, a = s && s.act; let tag, val, sub;
      if(k === 'err'){ tag = '<span class="dim">자료 없음</span>'; val = ''; sub = '이 코인의 봉을 받지 못했어요' }
      else if(k === 'pend'){ tag = `<b class="tb-t sig">지정가 대기</b>`; val = `<b class="${a.dir > 0 ? 'up' : 'down'}">${a.kind === 'B' ? 'B ' : ''}${a.dir > 0 ? '롱' : '숏'} ${LC.fmtPx(a.eP)}</b>`;
        sub = `손절 ${LC.fmtPx(a.sP)} · TP1 ${LC.fmtPx(a.t1)} (${money((a.t1 - a.eP) * a.dir / a.risk * (+p.tp1 / 100))}) · ${a.left}시간 남음${R ? ` · 수량 ${(R / a.risk).toPrecision(4)}개` : ''}` }
      else if(k === 'hold'){ tag = `<b class="tb-t hold">보유 중</b>`; val = `<span class="${a.pnl >= 0 ? 'up' : 'down'}">${a.dir > 0 ? '롱' : '숏'} ${money(a.pnl)}</span>`;
        sub = `${a.bars}시간째 · 진입 ${LC.fmtPx(a.eP)} · 손절 ${LC.fmtPx(a.sP)}${a.stage === 0 ? ` · TP1 ${LC.fmtPx(a.t1)}` : a.stage === 1 ? ` · TP1 완료, TP2 ${LC.fmtPx(a.t2)}` : ' · TP2 완료'}` }
      else if(k === 'short'){ tag = `<span class="tb-t wait">봉 부족</span>`; val = ''; sub = '상장한 지 얼마 안 돼 30일 평균을 낼 수 없어요' }
      else if(k === 'quiet'){ tag = `<span class="tb-t rest">진입 금지</span>`; val = `<span class="dim">봉폭 ${s.atrp != null ? s.atrp.toFixed(2) : '-'}%</span>`; sub = `너무 조용해요 (기준 ${p.vol}% 넘어야 함)` }
      else { tag = `<span class="tb-t wait">신호 대기</span>`; val = `<span class="dim">봉폭 ${s.atrp != null ? s.atrp.toFixed(2) : '-'}%</span>`; sub = `지금 ${LC.fmtPx(s.close)}${s.watchB ? ' · B 스프링 감시 중' : ''}${s.done ? ` · 최근 ${s.done}거래 ${(s.sum >= 0 ? '+' : '−') + Math.abs(s.sum).toFixed(2)}R` : ''}` }
      return `<div class="frow tb" data-s="${esc(r.s)}"><span><b>${esc(nm(r.s))}</b></span><span>${tag}</span><span class="num">${val}</span><small class="dim tb-2">${sub}</small></div>` }).join('');
    this.status();
  }
};
LC.panels.push(P); LC.fScan = P;
})();

;
/* js/ewscan.js */
/* 오른쪽 창 "타점": 엘리엇 타점 스캐너. "엘리엇 타점 표시기"의 엄선 규칙 ①②④⑤를 20개 코인 4시간봉에 한꺼번에 돌려
   지금 대기 중인 타점(장세에 맞는 것만)과 최근 신호(12봉 안)를 보여요. 원본 파인 "엘리엇 타점 스캐너"를 옮긴 것.
   창을 열었을 때(또는 알림을 켰을 때)만 봉을 받아요. */
(() => {
const { esc, store } = LC;
const COINS = ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'ADA', 'AVAX', 'LINK', 'BNB', 'LTC', 'SUI', 'NEAR', 'AAVE', 'UNI', 'TRX', 'BCH', 'ZEC', 'ENA', 'HYPE', 'INJ'].map(b => b + 'USDT');
const nm = s => s.replace(/^1000/, '').replace(/USDT$/, ''), CODE = { 1:'① 돌파 롱', 2:'② 눌림 롱', 4:'④ 반등 숏', 5:'⑤ 5파 끝 숏' };
const REGN = ['', '회복장: 롱 ①②', '상승장: 롱 ②', '조정장: 숏 ④⑤', '하락장: 쉰다'];
const P = {
  id:'ews', label:'엘리엇 타점 스캐너', icon:'<path d="M3 17l4-7 4 4 4-9 6 12"/><circle cx="15" cy="5" r="1.6"/>',
  cfg: Object.assign({ alert:false, src:'base', strict:true, recent:12 }, store.get('ewScan', {})), rows: null, at: 0, busy: false, seen: store.get('ewSeen', {}),
  save(){ store.set('ewScan', this.cfg) },
  params(){ const v = this.app && this.app.v, i = v && v.inds.find(x => x.key === 'EWS'); return { ...LC.IND.DEFS.EWS.params, ...(i ? i.params : {}), s3: 0 } },
  coins(){ if(this.cfg.src !== 'my') return COINS; const L = LC.panels.find(x => x.id === 'list'), fav = (L && L.favs ? L.favs('futures') : store.get('favs_futures', [])).filter(s => s && /USDT$/.test(s) && !s.includes(':')); return fav.length ? [...new Set(fav)].slice(0, 30) : COINS },
  mount(el, app){
    this.el = el; this.app = app;
    el.innerHTML = `<div class="flow-ctl tb-ctl"><span class="seg"><button data-src="base">주요 20개</button><button data-src="my">내 목록</button></span>
        <label class="chk" title="장세와 거래량 조건을 통과한 자리만 보여요 (원본 기본값)"><input type="checkbox" data-c="strict" ${this.cfg.strict ? 'checked' : ''}>엄선</label>
        <label class="chk" title="사이트가 열려 있는 동안 20분마다 확인해서, 새로 확정된 타점을 알려요"><input type="checkbox" data-c="alert" ${this.cfg.alert ? 'checked' : ''}>새 타점 알림</label>
        <button class="hb" data-a="reload" title="지금 다시 받기">새로고침</button></div>
      <div class="tb-head"></div><div class="feed tb-feed"></div>
      <details class="tb-foot muted"><summary>이 표 읽는 법</summary>엘리엇 타점 표시기의 ①②④⑤ 규칙을 각 코인의 4시간봉(최근 1,000봉)에 그대로 돌린 결과예요. 장세는 BTC 현물 일봉이 50일·200일 평균 위인지(전일 확정)로 정해요. 회복장은 ① 돌파·② 눌림 롱, 상승장은 ② 눌림 롱, 조정장은 ④ 반등·⑤ 5파 끝 숏만 보고, 하락장은 쉬어요. "대기 중"은 지금 장세에 맞는 지정가 자리이고, "최근 신호"는 12봉(이틀) 안에 체결된 타점이에요. ③ 이탈 숏은 원본 스캐너처럼 뺐어요. 줄을 누르면 그 코인 4시간봉 차트에 표시기가 켜져요.</details>`;
    const seg = () => el.querySelectorAll('[data-src]').forEach(b => b.classList.toggle('on', b.dataset.src === this.cfg.src)); seg();
    el.querySelector('.tb-ctl').onclick = e => { const b = e.target.closest('button'); if(!b) return; if(b.dataset.src && b.dataset.src !== this.cfg.src){ this.cfg.src = b.dataset.src; this.save(); seg(); this.rows = null; this.load(true) } else if(b.dataset.a === 'reload') this.load(true) };
    el.querySelector('.tb-ctl').onchange = e => { const k = e.target.dataset.c; if(k === 'alert' || k === 'strict'){ this.cfg[k] = e.target.checked; this.save(); if(k === 'strict') this.load(true); else if(this.cfg.alert) this.load(false) } };
    el.querySelector('.tb-feed').onclick = e => { const r = e.target.closest('[data-s]'); if(r) this.open(r.dataset.s) };
    setInterval(() => { if(document.hidden) return; const open = !this.el.hidden && !this.app.asideHidden, age = Date.now() - this.at; if((open && age > 6e5) || (this.cfg.alert && age > 12e5)) this.load(false) }, 60000);
    if(this.cfg.alert) setTimeout(() => this.load(false), 40000);
  },
  onShow(on){ if(on){ this.render(); if(!this.rows || Date.now() - this.at > 6e5) this.load(false) } },
  open(sym){ const v = this.app.active || this.app.v; if(!v) return; if(v.tf !== '4h') v.tf = '4h'; this.app.openSymbol(sym, 'futures'); this.app.syncHeader && this.app.syncHeader();
    setTimeout(() => { const w = this.app.v; if(w && !w.inds.some(i => i.key === 'EWS')) w.addInd('EWS') }, 900) },
  /* 장세: BTC 현물 일봉 (받아 둔 것을 차트 지표와 같이 써요) */
  async regimeMaps(p){ let rows = LC.IND.ewHist('spot', 'BTCUSDT', '1d', null); for(let k = 0; !rows && k < 30; k++){ await new Promise(r => setTimeout(r, 200)); rows = LC.IND.ewHist('spot', 'BTCUSDT', '1d', null) }
    return { f: LC.IND.ewAbove(rows, Math.round(+p.fLen)), l: LC.IND.ewAbove(rows, Math.round(+p.fLong)), ok: !!(rows && rows.length) } },
  async load(force){
    if(this.busy) return; if(!force && this.rows && Date.now() - this.at < 6e4) return; this.busy = true; const src = this.cfg.src, strict = this.cfg.strict, p = { ...this.params(), strict: strict ? 1 : 0 }, list = this.coins(), out = []; let done = 0; this.prog = `0 / ${list.length}`; this.render();
    try{ const M = await this.regimeMaps(p), fu = t => LC.IND.ewPrevDay(M.f, t), lu = t => LC.IND.ewPrevDay(M.l, t), now = Math.floor(Date.now() / 1000), rg = (fu(now) ? (lu(now) ? 2 : 1) : (lu(now) ? 3 : 4)); this.regime = M.ok ? rg : null;
      const q = list.slice(), one = async () => { while(q.length){ const s = q.shift(); let row = { s, err: true };
          try{ const r = await LC.getJSON(`${LC.EP.futures.rest}/klines?symbol=${s}&interval=4h&limit=1000`), c = r.map(k => ({ time: Math.floor(k[0] / 1000), open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] }));
            if(c.length > 60){ const R = LC.IND.ewCore(c, p, fu, lu, Math.pow(10, -LC.autoPrec(c[c.length - 1].close))), last = c.length - 1, reg = R.regime, ok = LC.IND.EW.regOkOf;
              const pend = [1, 2, 4].filter(k => R.O[k].on && (!strict || (ok(k, reg) && R.O[k].volOK))).map(k => ({ code: k, entry: R.O[k].entry }));
              const ls = R.sigs.filter(x => x.code !== 3).slice(-1)[0], recent = ls && last - ls.i <= this.cfg.recent ? { code: ls.code, age: last - ls.i, entry: ls.entry, stop: ls.stop, t1: ls.t1, t: c[ls.i].time, aligned: ls.aligned } : null;
              row = { s, pend, recent, close: c[last].close, n: c.length } } }catch(e){}
          out.push(row); done++; this.prog = `${done} / ${list.length}`; if(done % 5 === 0) this.status() } };
      await Promise.all(Array.from({ length: 5 }, one));
      if(this.cfg.src === src){ this.rows = list.map(s => out.find(x => x.s === s)).filter(Boolean); this.at = Date.now(); this.notify() }
    }catch(e){} finally{ this.busy = false; this.prog = ''; this.render() }
  },
  /* 새로 확정된 타점: 직전 봉 마감으로 체결된 것만 한 번씩 */
  notify(){ if(!this.cfg.alert || !this.rows) return; let ch = false;
    this.rows.forEach(r => { const x = r.recent; if(!x || x.age > 1) return; const id = r.s + ':' + x.t + ':' + x.code; if(this.seen[id]) return; this.seen[id] = 1; ch = true; const L = x.code <= 2;
      LC.bigAlert({ tag:'타점 알림', title:`${nm(r.s)} ${CODE[x.code]}`, sub:`4시간봉 · 진입 ${LC.fmtPx(x.entry)} · 손절 ${LC.fmtPx(x.stop)} · 익절1 ${LC.fmtPx(x.t1)}`, dir: L ? 'up' : 'down', dirText: L ? '▲ 롱' : '▼ 숏', tone: L ? 'up' : 'down', sym:r.s }) });
    if(ch){ const k = Object.keys(this.seen); if(k.length > 300) k.slice(0, k.length - 300).forEach(x => delete this.seen[x]); store.set('ewSeen', this.seen) } },
  status(){ const h = this.el && this.el.querySelector('.tb-st'); if(h) h.textContent = this.busy ? `불러오는 중 ${this.prog || ''}` : this.at ? `${Math.max(0, Math.round((Date.now() - this.at) / 60000))}분 전 확인` : '' },
  render(){
    if(!this.el || this.el.hidden) return; const head = this.el.querySelector('.tb-head'), feed = this.el.querySelector('.tb-feed');
    if(!this.rows){ head.innerHTML = `<div class="tb-sum"><b>엘리엇 타점 현황</b> <span class="dim tb-st"></span></div>`; feed.innerHTML = `<div class="empty">${this.busy ? '코인들의 4시간봉을 받는 중이에요…' : '아직 받지 않았어요. 새로고침을 눌러 주세요.'}</div>`; this.status(); return }
    const rows = this.rows, rg = this.regime, nP = rows.filter(r => r.pend && r.pend.length).length, nR = rows.filter(r => r.recent).length;
    head.innerHTML = `<div class="tb-sum"><b>${rows.length}개 코인: 대기 ${nP} · 최근 신호 ${nR}</b> <span class="dim tb-st"></span></div>
      <div class="tb-mk"><span class="${rg === 1 || rg === 2 ? 'up' : rg === 3 ? 'down' : 'dim'}">${rg ? REGN[rg] : '장세 자료를 못 받았어요'}</span><span class="dim">4시간봉 · ${this.cfg.strict ? '엄선' : '전부'}</span></div>`;
    const sc = r => r.err ? 9 : r.recent ? 0 : r.pend.length ? 1 : 2, list = rows.slice().sort((a, b) => sc(a) - sc(b) || (a.recent && b.recent ? a.recent.age - b.recent.age : 0));
    feed.innerHTML = list.map(r => { let tag, val, sub;
      if(r.err){ tag = '<span class="dim">자료 없음</span>'; val = ''; sub = '이 코인의 봉을 받지 못했어요' }
      else if(r.recent){ const x = r.recent, L = x.code <= 2; tag = `<b class="tb-t ${L ? 'sig' : 'rest'}">${CODE[x.code]}</b>`; val = `<span class="dim">${x.age}봉 전</span>`; sub = `진입 ${LC.fmtPx(x.entry)} · 손절 ${LC.fmtPx(x.stop)} · 익절1 ${LC.fmtPx(x.t1)}${x.aligned ? '' : ' · 엄선 탈락'}` }
      else if(r.pend.length){ tag = `<b class="tb-t hold">대기 중</b>`; val = `<span class="num">${LC.fmtPx(r.pend[0].entry)}</span>`; sub = r.pend.map(x => `${CODE[x.code].replace(/ (롱|숏)$/, '')} 대기 ${LC.fmtPx(x.entry)}`).join(' · ') + ` · 지금 ${LC.fmtPx(r.close)}` }
      else { tag = '<span class="tb-t wait">없음</span>'; val = ''; sub = `지금 ${LC.fmtPx(r.close)}` }
      return `<div class="frow tb" data-s="${esc(r.s)}"><span><b>${esc(nm(r.s))}</b></span><span>${tag}</span><span class="num">${val}</span><small class="dim tb-2">${sub}</small></div>` }).join('');
    this.status();
  }
};
LC.panels.push(P); LC.ewScan = P;
})();

;
/* js/watch.js */
/* 시장 알림: 사이트가 열려 있는 동안 급등락 · 큰 청산 · 김프 변화를 지켜보다가 알려요 (서버·텔레그램 없이도 돼요).
   설정은 알림 설정 창의 "시장 알림"에서 해요. */
(() => {
const { store } = LC;
const DEF = { move:true, movePct:5, moveScope:'all', liq:false, liqUsd:1e6, kimp:false, kimpPp:1.5 };
const W = LC.watch = {
  cfg(){ return Object.assign({}, DEF, store.get('watchCfg', {})) },
  set(k, v){ const c = this.cfg(); c[k] = v; store.set('watchCfg', c); this.apply() },
  hist: {}, cool: {}, liqWS: null, kpT: null, kp: [],
  usd: x => '$' + (x >= 1e6 ? (x / 1e6).toFixed(x >= 1e7 ? 0 : 1) + 'M' : (x / 1e3).toFixed(0) + 'K'),
  /* 급등락: 10초마다 가격을 적어 두고, 3분 전과 견줘요. 거래대금이 작은 종목(하루 $20M 아래)은 빼요. 같은 종목은 15분에 한 번만 */
  tickMove(){ const c = this.cfg(); if(!c.move || document.hidden) return; const T = (LC.app && LC.app.tickers.futures) || {}, now = Date.now();
    const favs = c.moveScope === 'fav' ? new Set(store.get('favs_futures', ['BTCUSDT','ETHUSDT','SOLUSDT','XRPUSDT','DOGEUSDT','BNBUSDT'])) : null;
    Object.keys(T).forEach(s => { const t = T[s]; if(!t || !t.c || (t.q || 0) < 2e7 || (favs && !favs.has(s))) return; const h = this.hist[s] = this.hist[s] || [];
      h.push([now, t.c]); while(h.length && now - h[0][0] > 185000) h.shift(); if(h.length < 6 || now - h[0][0] < 60000) return;
      const pct = (t.c / h[0][1] - 1) * 100; if(Math.abs(pct) < c.movePct || (this.cool[s] || 0) > now) return; this.cool[s] = now + 15 * 6e4; this.hist[s] = [];
      const up = pct > 0, mins = Math.max(1, Math.round((now - h[0][0]) / 6e4));
      LC.bigAlert({ tag:'급등락', title:`${LC.assets.base(s)} ${up ? '+' : ''}${pct.toFixed(1)}%`, sub:`${mins}분 만에 · 지금 ${LC.fmtPx(t.c)} · 눌러서 닫기`, dir: up ? 'up' : 'down', dirText: up ? '▲ 급등' : '▼ 급락', tone: up ? 'up' : 'down', sym:s }) }) },
  onLiq(m){ const o = m && m.o, c = this.cfg(); if(!o || !c.liq) return; const p = +o.ap || +o.p, usd = p * +(o.z || o.q); if(!(usd >= c.liqUsd)) return; const long = o.S === 'SELL';
    LC.bigAlert({ tag:'청산', title:`${LC.assets.base(o.s)} ${long ? '롱' : '숏'} 청산 ${this.usd(usd)}`, sub:`가격 ${LC.fmtPx(p)} · 바이낸스 선물`, dir: long ? 'down' : 'up', dirText: long ? '▼ 롱이 털렸어요' : '▲ 숏이 털렸어요', tone: long ? 'down' : 'up' }) },
  /* 김프: 5분마다 업비트 BTC 원화 가격 ÷ (바이낸스 BTC × 환율). 최근 1시간 평균에서 정한 폭 이상 벗어나면 알려요 */
  async tickKimp(){ const c = this.cfg(); if(!c.kimp || document.hidden || navigator.onLine === false) return;
    try{ if(!this.fx || Date.now() - this.fxAt > 6e5){ const f = await LC.getJSON('https://open.er-api.com/v6/latest/USD'); this.fx = f.rates.KRW; this.fxAt = Date.now() }
      const [u, b] = await Promise.all([LC.getJSON('https://api.upbit.com/v1/ticker?markets=KRW-BTC'), LC.getJSON(`${LC.EP.spot.rest}/ticker/price?symbol=BTCUSDT`)]);
      const kp = (u[0].trade_price / (+b.price * this.fx) - 1) * 100; if(!isFinite(kp)) return; const base = this.kp.length >= 3 ? this.kp.reduce((s, x) => s + x, 0) / this.kp.length : null;
      this.kp.push(kp); if(this.kp.length > 12) this.kp.shift(); this.kpNow = kp;
      if(base != null && Math.abs(kp - base) >= c.kimpPp && (this.cool._kp || 0) < Date.now()){ this.cool._kp = Date.now() + 30 * 6e4; const up = kp > base;
        LC.bigAlert({ tag:'김프', title:`BTC 김프 ${kp >= 0 ? '+' : ''}${kp.toFixed(2)}%`, sub:`최근 평균 ${base.toFixed(2)}%에서 ${up ? '+' : ''}${(kp - base).toFixed(2)}%p`, dir: up ? 'up' : 'down', dirText: up ? '▲ 김프 확대' : '▼ 김프 축소', tone:'alert' }) } }catch(e){} },
  apply(){ const c = this.cfg();
    if(c.liq && !this.liqWS) this.liqWS = LC.openWS(`${LC.EP.futures.ws}/!forceOrder@arr`, m => this.onLiq(m)); else if(!c.liq && this.liqWS){ try{ this.liqWS.close() }catch(e){} this.liqWS = null }
    clearInterval(this.kpT); this.kpT = null; if(c.kimp){ this.tickKimp(); this.kpT = setInterval(() => this.tickKimp(), 5 * 6e4) } else this.kp = [] },
  start(){ setInterval(() => this.tickMove(), 10000); this.apply() }
};
window.addEventListener('DOMContentLoaded', () => setTimeout(() => W.start(), 4000));
})();

;
/* js/norm.js */
/* 평소와 다른 점 · 비슷한 상황 찾기 · 알림 한 줄 띠
   - 평소와 다른 점: 지금 보는 종목의 거래량·움직임·펀딩·미결제약정·롱숏 비율을 최근 30일(자료가 짧은 건 약 20일)과 견줘요.
     30일 가운데 아래 5% 또는 위 5%에 들면 "평소와 다름"으로 세요.
   - 비슷한 상황 찾기: 지금 48시간(1시간봉 48개)과 닮은 과거 순간을 최근 2년에서 찾아, 그 뒤 1일·3일이 어땠는지 보여 줘요.
   지나간 기록을 세어 보여 줄 뿐이고 매매 신호가 아니에요. */
(() => {
const { esc, store, getJSON, fmtPct } = LC, $ = id => document.getElementById(id);
const H = 36e5, pctl = (arr, v) => { if(!arr.length) return null; let n = 0; for(const x of arr) n += x < v ? 1 : x === v ? 0.5 : 0; return n / arr.length * 100 };   /* 같은 값은 반만 세요 */
const quant = (s, q) => { if(!s.length) return null; const i = (s.length - 1) * q, a = Math.floor(i), b = Math.ceil(i); return s[a] + (s[b] - s[a]) * (i - a) };
const median = a => quant([...a].sort((x, y) => x - y), 0.5);
const fmtX = v => v.toFixed(2) + '배', fmtP = (v, d = 2) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(d) + '%';
const cur = () => { const v = LC.app && LC.app.v; return v && v.market !== 'hl' ? { sym: v.sym, market: v.market } : null };

/* ───────── 평소와 다른 점 ───────── */
const N = LC.norm = {
  cache: {}, LOW: 5, HIGH: 95,
  /* 한 항목: 지금 값 v 가 지난 값들 hist 안에서 어디쯤인지 */
  row(name, v, hist, fmt, hint){
    hist = hist.filter(Number.isFinite); if(!Number.isFinite(v) || hist.length < 30) return null;
    const s = [...hist].sort((a, b) => a - b), p = pctl(s, v);
    return { name, v, p, lo: quant(s, 0.05), hi: quant(s, 0.95), min: s[0], max: s[s.length - 1], off: p <= this.LOW ? -1 : p >= this.HIGH ? 1 : 0, fmt, hint, n: hist.length };
  },
  async data(sym, market){
    const key = market + ':' + sym, c = this.cache[key]; if(c && Date.now() - c.t < 6e5) return c;
    const fut = market === 'futures', F = LC.EP.futures;
    const [k, fr, oi, ls, pi] = await Promise.all([
      getJSON(`${LC.EP[market].rest}/klines?symbol=${sym}&interval=1h&limit=721`),
      fut ? getJSON(`${F.rest}/fundingRate?symbol=${sym}&limit=100`).catch(() => []) : [],
      fut ? getJSON(`${F.data}/openInterestHist?symbol=${sym}&period=1h&limit=500`).catch(() => []) : [],
      fut ? getJSON(`${F.data}/topLongShortPositionRatio?symbol=${sym}&period=1h&limit=500`).catch(() => []) : [],
      fut ? getJSON(`${F.rest}/premiumIndex?symbol=${sym}`).catch(() => null) : null]);
    const rows = [], push = r => { if(r) rows.push(r) };
    if(Array.isArray(k) && k.length > 60){
      const done = k.slice(0, -1), vol = done.map(x => +x[7]), hi = done.map(x => +x[2]), lo = done.map(x => +x[3]), cl = done.map(x => +x[4]), op = done.map(x => +x[1]);
      /* 24시간 거래대금: 1시간씩 밀면서 잰 지난 값들과 견줘요 */
      const v24 = [], r24 = []; for(let i = 24; i <= done.length; i++){ let s = 0, h = -Infinity, l = Infinity; for(let j = i - 24; j < i; j++){ s += vol[j]; if(hi[j] > h) h = hi[j]; if(lo[j] < l) l = lo[j] } v24.push(s); r24.push((h - l) / cl[i - 1] * 100) }
      push(this.row('24시간 거래대금', v24[v24.length - 1], v24.slice(0, -1), v => '$' + LC.fmtBig(v), '최근 24시간 거래대금을 지난 30일의 24시간 거래대금들과 견줘요'));
      push(this.row('24시간 고저 폭', r24[r24.length - 1], r24.slice(0, -1), v => v.toFixed(2) + '%', '최근 24시간 고가와 저가 사이 폭 (가격 대비)'));
      const m1 = cl.map((c, i) => (c / op[i] - 1) * 100);
      push(this.row('1시간 등락', m1[m1.length - 1], m1.slice(0, -1), v => fmtP(v), '바로 앞에 끝난 1시간봉의 등락'));
      const vh = vol; push(this.row('1시간 거래대금', vh[vh.length - 1], vh.slice(0, -1), v => '$' + LC.fmtBig(v), '바로 앞에 끝난 1시간봉의 거래대금'));
      const mx = Math.max(...hi), mn = Math.min(...lo), last = +k[k.length - 1][4];
      var pos = mx > mn ? (last - mn) / (mx - mn) * 100 : null;
    }
    if(Array.isArray(fr) && fr.length > 30){ const h = fr.map(x => +x.fundingRate * 100), now = pi && pi.lastFundingRate != null ? +pi.lastFundingRate * 100 : h[h.length - 1];
      push(this.row('펀딩비', now, h, v => v.toFixed(4) + '%', '지금 예정 펀딩비를 지난 약 한 달의 펀딩비와 견줘요')) }
    if(Array.isArray(oi) && oi.length > 60){ const o = oi.map(x => +x.sumOpenInterestValue), d1 = [], d24 = [];
      for(let i = 1; i < o.length; i++) d1.push((o[i] / o[i - 1] - 1) * 100); for(let i = 24; i < o.length; i++) d24.push((o[i] / o[i - 24] - 1) * 100);
      push(this.row('미결제약정 1시간 변화', d1[d1.length - 1], d1.slice(0, -1), v => fmtP(v), '선물에 걸린 돈(OI)이 1시간 사이 얼마나 늘거나 줄었는지'));
      push(this.row('미결제약정 24시간 변화', d24[d24.length - 1], d24.slice(0, -1), v => fmtP(v), '선물에 걸린 돈(OI)이 24시간 사이 얼마나 늘거나 줄었는지')) }
    if(Array.isArray(ls) && ls.length > 60){ const r = ls.map(x => +x.longShortRatio);
      push(this.row('상위 트레이더 롱/숏', r[r.length - 1], r.slice(0, -1), v => v.toFixed(2), '바이낸스 상위 계정의 롱 ÷ 숏 (포지션 기준). 1보다 크면 롱이 많아요')) }
    return this.cache[key] = { t: Date.now(), sym, market, rows, pos, off: rows.filter(r => r.off).length };
  },
  /* 아래 띠의 작은 표시: 종목이 바뀌고 조금 뒤, 그리고 10분마다 한 번 */
  async chip(){
    const el = $('hNorm'); if(!el) return; const c = cur();
    if(!c || !store.get('normChip', true)){ el.hidden = true; return } if(document.hidden) return;
    try{ const d = await this.data(c.sym, c.market), now = cur(); if(!now || now.sym !== d.sym || now.market !== d.market) return;
      el.hidden = false; el.classList.toggle('on', d.off > 0); el.innerHTML = d.off ? `평소와 다름 <b>${d.off}</b>` : '평소 범위';
      el.title = d.off ? d.rows.filter(r => r.off).map(r => `${r.name} ${r.fmt(r.v)} (${r.off > 0 ? '높음' : '낮음'})`).join(' · ') : '최근 30일과 견줘 벗어난 항목이 없어요';
    }catch(e){ el.hidden = true }
  },
  open(){
    const c = cur(); if(!c) return LC.toast && LC.toast('바이낸스 종목에서만 볼 수 있어요', 'alert');
    LC.modal(`평소와 다른 점 · ${c.sym}`, '<div class="nm" id="nmB"><div class="empty" style="border:0;justify-content:center">최근 30일 자료를 모으는 중이에요…</div></div>', async mb => {
      const B = mb.querySelector('#nmB');
      try{ const d = await this.data(c.sym, c.market); if(!document.body.contains(B)) return;
        const bar = r => { const span = (r.max - r.min) || 1, x = v => Math.max(0, Math.min(100, (v - r.min) / span * 100));
          return `<div class="nm-bar" title="옅은 띠가 평소 범위(가운데 90%)예요"><i style="left:${x(r.lo)}%;width:${Math.max(1, x(r.hi) - x(r.lo))}%"></i><u class="${r.off ? 'off' : ''}" style="left:${x(r.v)}%"></u></div>` };
        B.innerHTML = `<p class="nm-top">${d.off ? `<b class="nm-n">${d.off}가지</b>가 평소 범위를 벗어났어요.` : '지금은 평소 범위 안이에요.'} <span>최근 30일 가운데 아래 5% 또는 위 5%에 들면 "다름"으로 세요.</span></p>
          ${d.rows.map(r => `<div class="nm-r ${r.off ? 'off' : ''}" title="${esc(r.hint)}"><b>${r.name}</b><span class="num nm-v">${r.fmt(r.v)}</span>${bar(r)}<span class="num nm-rg">평소 ${r.fmt(r.lo)} ~ ${r.fmt(r.hi)}</span><em class="${r.off > 0 ? 'hi' : r.off < 0 ? 'lo' : ''}">${r.off > 0 ? '높음' : r.off < 0 ? '낮음' : '평소'}</em></div>`).join('') || '<div class="empty" style="border:0;justify-content:center">견줄 자료가 모자라요 (상장한 지 얼마 안 된 종목일 수 있어요)</div>'}
          ${d.pos != null ? `<p class="nm-pos">30일 고가와 저가 사이에서 지금 가격은 아래에서 <b class="num">${d.pos.toFixed(0)}%</b> 자리예요.</p>` : ''}
          ${c.market !== 'futures' ? '<p class="nm-note">현물은 펀딩비·미결제약정·롱숏 비율이 없어서 가격과 거래대금만 견줘요.</p>' : ''}
          <p class="nm-note">미결제약정과 롱숏 비율은 거래소가 주는 기록이 약 20일치예요. 평소와 다르다는 건 드물다는 뜻일 뿐, 오르거나 내린다는 뜻이 아니에요.</p>
          <div class="nm-foot"><label class="chk"><input type="checkbox" id="nmChip" ${store.get('normChip', true) ? 'checked' : ''}> 화면 아래 띠에 숫자로 띄우기</label><span style="flex:1"></span><button class="btn" id="nmSim">비슷한 상황 찾기</button></div>`;
        B.querySelector('#nmChip').onchange = e => { store.set('normChip', e.target.checked); this.chip() };
        B.querySelector('#nmSim').onclick = () => { mb.closest('.modal-bg').remove(); LC.similar.open() };
      }catch(e){ B.innerHTML = `<div class="empty" style="border:0;justify-content:center">자료를 못 불러왔어요. 잠시 뒤 다시 열어 주세요.</div>` }
    }, 'mid');
  }
};

/* ───────── 비슷한 상황 찾기 ───────── */
const W = 48, FWD = 72, GAP = 72, TOP = 20;
const S = LC.similar = {
  cache: {},
  async bars(sym, market, say){
    const key = market + ':' + sym, c = this.cache[key]; if(c && Date.now() - c.t < 30 * 6e4) return c.k;
    const lim = market === 'futures' ? 1500 : 1000, pages = Math.ceil(17520 / lim), end0 = Math.floor(Date.now() / H) * H + H - 1, out = new Map();
    for(let p = 0; p < pages; p += 4){ say && say(`1시간봉을 모으는 중이에요… ${Math.min(100, Math.round(p / pages * 100))}%`);
      const part = await Promise.all([0, 1, 2, 3].filter(i => p + i < pages).map(i => getJSON(`${LC.EP[market].rest}/klines?symbol=${sym}&interval=1h&limit=${lim}&endTime=${end0 - (p + i) * lim * H}`).catch(() => [])));
      let got = 0; part.forEach(a => Array.isArray(a) && a.forEach(x => { out.set(+x[0], [+x[0], +x[1], +x[2], +x[3], +x[4], +x[7]]); got++ })); if(!got) break }
    const k = [...out.values()].sort((a, b) => a[0] - b[0]); if(k.length && k[k.length - 1][0] + H > Date.now()) k.pop();   /* 아직 안 끝난 봉은 빼요 */
    this.cache[key] = { t: Date.now(), k }; return k;
  },
  /* 한 순간(i = 그 48시간의 마지막 봉)의 모양과 상태 */
  feat(k, i, pre){
    const c0 = k[i - W + 1][1], path = new Array(W); let m = 0; for(let j = 0; j < W; j++){ path[j] = Math.log(k[i - W + 1 + j][4] / c0); m += path[j] } m /= W;
    let sd = 0; for(let j = 0; j < W; j++){ path[j] -= m; sd += path[j] * path[j] } sd = Math.sqrt(sd / W) || 1e-9; for(let j = 0; j < W; j++) path[j] /= sd;
    const ret = Math.log(k[i][4] / c0), a = Math.max(0, i - 719), hi = pre.mx(a, i), lo = pre.mn(a, i);
    let v48 = 0, r48 = 0; for(let j = i - W + 1; j <= i; j++){ v48 += k[j][5]; r48 += (k[j][2] - k[j][3]) / k[j][4] }
    const vAll = (pre.vs[i + 1] - pre.vs[a]) / (i + 1 - a) * W, rAll = (pre.rs[i + 1] - pre.rs[a]) / (i + 1 - a) * W;
    return { path, st: [ret * 20, Math.log((r48 || 1e-9) / (rAll || 1e-9)), Math.log((v48 || 1e-9) / (vAll || 1e-9)), hi > lo ? (k[i][4] - lo) / (hi - lo) * 2 - 1 : 0], ret };
  },
  find(k){
    const n = k.length; if(n < W + FWD + 800) return null;
    /* 30일 고저·평균을 빨리 재려고 누적합과 덩어리별 고저를 미리 만들어 둬요 */
    const vs = new Float64Array(n + 1), rs = new Float64Array(n + 1); for(let i = 0; i < n; i++){ vs[i + 1] = vs[i] + k[i][5]; rs[i + 1] = rs[i] + (k[i][2] - k[i][3]) / k[i][4] }
    const BL = 24, bh = [], bl = []; for(let b = 0; b * BL < n; b++){ let h = -Infinity, l = Infinity; for(let j = b * BL; j < Math.min(n, (b + 1) * BL); j++){ if(k[j][2] > h) h = k[j][2]; if(k[j][3] < l) l = k[j][3] } bh.push(h); bl.push(l) }
    const rng = (a, i, hiQ) => { let r = hiQ ? -Infinity : Infinity; for(let j = a; j <= i;){ if(j % BL === 0 && j + BL - 1 <= i){ const b = j / BL; r = hiQ ? Math.max(r, bh[b]) : Math.min(r, bl[b]); j += BL } else { r = hiQ ? Math.max(r, k[j][2]) : Math.min(r, k[j][3]); j++ } } return r };
    const pre = { vs, rs, mx: (a, i) => rng(a, i, true), mn: (a, i) => rng(a, i, false) };
    const now = this.feat(k, n - 1, pre), all = [], f3 = [];
    for(let i = 720; i <= n - 1 - FWD; i++){ const f = this.feat(k, i, pre); let dot = 0; for(let j = 0; j < W; j++) dot += f.path[j] * now.path[j];
      const shape = (dot / W + 1) / 2; let d = 0; for(let j = 0; j < 4; j++){ const x = f.st[j] - now.st[j]; d += x * x } const state = Math.exp(-d / 4 * 2.5);
      const r1 = (k[i + 24][4] / k[i][4] - 1) * 100, r3 = (k[i + FWD][4] / k[i][4] - 1) * 100; f3.push(r3);
      all.push({ i, t: k[i][0], sc: shape * 0.6 + state * 0.4, shape, state, r1, r3 }) }
    const picks = []; [...all].sort((a, b) => b.sc - a.sc).some(c => { if(picks.every(p => Math.abs(p.i - c.i) >= GAP) && n - 1 - c.i >= GAP + FWD) picks.push(c); return picks.length >= TOP });
    const up = picks.filter(p => p.r3 > 0).length, baseUp = f3.filter(x => x > 0).length / f3.length;
    /* 아무 때나 20번 골랐을 때 흔히 나오는 "오른 횟수" 범위 (이항 분포 10% ~ 90%) */
    const nP = picks.length, pmf = []; let cmb = 1; for(let x = 0; x <= nP; x++){ pmf.push(cmb * Math.pow(baseUp, x) * Math.pow(1 - baseUp, nP - x)); cmb = cmb * (nP - x) / (x + 1) }
    let acc = 0, qLo = 0, qHi = nP; for(let x = 0; x <= nP; x++){ acc += pmf[x]; if(acc >= 0.1){ qLo = x; break } } acc = 0; for(let x = 0; x <= nP; x++){ acc += pmf[x]; if(acc >= 0.9){ qHi = x; break } }
    return { picks, up, down: nP - up, med3: nP ? median(picks.map(p => p.r3)) : 0, med1: nP ? median(picks.map(p => p.r1)) : 0, baseUp, baseMed: median(f3), qLo, qHi, n, from: k[0][0], k };
  },
  mini(cv, k, p){
    const dpr = window.devicePixelRatio || 1, w = cv.clientWidth || 300, h = cv.clientHeight || 70; cv.width = w * dpr; cv.height = h * dpr; const g = cv.getContext('2d'); g.scale(dpr, dpr);
    const css = getComputedStyle(document.documentElement), col = n => css.getPropertyValue(n).trim() || '#888';
    const a = p.i - W + 1, seg = k.slice(a, p.i + FWD + 1).map(x => x[4]), nowSeg = k.slice(k.length - W).map(x => x[4]);
    const base = seg[W - 1], ys = seg.map(v => v / base - 1), sdA = Math.sqrt(ys.slice(0, W).reduce((s, v) => s + v * v, 0) / W) || 1e-9, nb = nowSeg[W - 1], yn0 = nowSeg.map(v => v / nb - 1), sdN = Math.sqrt(yn0.reduce((s, v) => s + v * v, 0) / W) || 1e-9, yn = yn0.map(v => v * sdA / sdN);
    const mn = Math.min(...ys, ...yn), mx = Math.max(...ys, ...yn), X = i => 4 + i / (W + FWD - 1) * (w - 8), Y = v => 5 + (mx - v) / ((mx - mn) || 1) * (h - 10);
    g.fillStyle = 'rgba(128,128,128,.08)'; g.fillRect(X(W - 1), 0, w, h);
    g.strokeStyle = col('--dim'); g.globalAlpha = .45; g.lineWidth = 1; g.beginPath(); yn.forEach((v, i) => i ? g.lineTo(X(i), Y(v)) : g.moveTo(X(i), Y(v))); g.stroke(); g.globalAlpha = 1;
    g.strokeStyle = col('--ink'); g.lineWidth = 1.3; g.beginPath(); for(let i = 0; i < W; i++) i ? g.lineTo(X(i), Y(ys[i])) : g.moveTo(X(i), Y(ys[i])); g.stroke();
    g.strokeStyle = col(p.r3 >= 0 ? '--up' : '--down'); g.beginPath(); for(let i = W - 1; i < ys.length; i++) i > W - 1 ? g.lineTo(X(i), Y(ys[i])) : g.moveTo(X(i), Y(ys[i])); g.stroke();
  },
  async jump(t){
    const v = LC.app.v; if(!v) return; if((LC.TFMS[v.tf] || 0) < H){ v.setTf('1h'); LC.app.syncHeader && LC.app.syncHeader(); await new Promise(r => setTimeout(r, 1200)) }
    const ts = Math.floor(t / 1000);
    for(let i = 0; i < 14 && v.candles.length && v.candles[0].time > ts; i++){ const n0 = v.candles.length; try{ await v.loadMore() }catch(e){} await new Promise(r => setTimeout(r, 350)); if(v.candles.length === n0) break }
    const c = v.candles; if(!c.length || c[0].time > ts) return LC.toast && LC.toast('거기까지는 봉을 못 불러왔어요', 'alert');
    let i = c.findIndex(b => b.time >= ts); if(i < 0) i = c.length - 1; v.chart.timeScale().setVisibleLogicalRange({ from: i - 70, to: i + 90 });
  },
  open(){
    const c = cur(); if(!c) return LC.toast && LC.toast('바이낸스 종목에서만 볼 수 있어요', 'alert');
    const day = t => new Date(t + 9 * H).toISOString().slice(0, 16).replace('T', ' ');
    LC.modal(`비슷한 상황 찾기 · ${c.sym}`, '<div class="sm" id="smB"><div class="empty" style="border:0;justify-content:center" id="smS">1시간봉을 모으는 중이에요…</div></div>', async mb => {
      const B = mb.querySelector('#smB'), say = x => { const s = mb.querySelector('#smS'); if(s) s.textContent = x };
      try{ const k = await this.bars(c.sym, c.market, say); if(!document.body.contains(B)) return; say('닮은 순간을 찾는 중이에요…'); await new Promise(r => setTimeout(r, 30));
        const R = this.find(k); if(!R || !R.picks.length){ B.innerHTML = '<div class="empty" style="border:0;justify-content:center">과거 기록이 모자라요. 상장한 지 석 달쯤 지난 종목부터 볼 수 있어요.</div>'; return }
        const cls = v => v > 0 ? 'up' : v < 0 ? 'down' : '', yrs = (R.n / 8760).toFixed(1), nP = R.picks.length;
        B.innerHTML = `<p class="sm-top">지금 48시간과 닮은 과거 <b>${nP}번</b>을 최근 ${yrs}년 1시간봉에서 찾았어요.</p>
          <table class="sm-sum"><thead><tr><th></th><th>3일 뒤 오름</th><th>3일 뒤 내림</th><th>3일 가운데값</th><th>1일 가운데값</th></tr></thead><tbody>
            <tr><td>닮은 ${nP}번</td><td class="num up">${R.up}</td><td class="num down">${R.down}</td><td class="num ${cls(R.med3)}">${fmtP(R.med3, 1)}</td><td class="num ${cls(R.med1)}">${fmtP(R.med1, 1)}</td></tr>
            <tr class="dim"><td>아무 때나</td><td class="num">${(R.baseUp * 100).toFixed(0)}%</td><td class="num">${(100 - R.baseUp * 100).toFixed(0)}%</td><td class="num">${fmtP(R.baseMed, 1)}</td><td></td></tr></tbody></table>
          <p class="sm-note ${R.up < R.qLo || R.up > R.qHi ? 'hot' : ''}">아무 때나 ${nP}번을 골라도 오른 것이 ${R.qLo}~${R.qHi}번 나오는 건 흔해요. ${R.up < R.qLo || R.up > R.qHi ? `이번 ${R.up}번은 그 범위 밖이에요.` : `이번 ${R.up}번은 그 범위 안이라, 우연과 구별하기 어려워요.`}</p>
          <div class="sm-minis">${R.picks.slice(0, 3).map((p, i) => `<button class="sm-mini" data-t="${p.t}" title="누르면 차트가 그때로 가요"><span><b>${day(p.t)}</b><i>닮음 ${(p.sc * 100).toFixed(0)}%</i><em class="num ${cls(p.r3)}">3일 ${fmtP(p.r3, 1)}</em></span><canvas data-i="${i}"></canvas></button>`).join('')}</div>
          <p class="sm-leg"><i class="l1"></i>그때 앞 48시간 <i class="l2"></i>그 뒤 3일 <i class="l3"></i>지금 48시간 (흔들림 크기를 맞춰 겹침)</p>
          <div class="sm-tb"><table><thead><tr><th>날짜 (한국 시간)</th><th>닮음</th><th>모양</th><th>상태</th><th>1일 뒤</th><th>3일 뒤</th></tr></thead><tbody>
            ${R.picks.map(p => `<tr data-t="${p.t}" title="누르면 차트가 그때로 가요"><td>${day(p.t)}</td><td class="num">${(p.sc * 100).toFixed(0)}%</td><td class="num dim">${(p.shape * 100).toFixed(0)}</td><td class="num dim">${(p.state * 100).toFixed(0)}</td><td class="num ${cls(p.r1)}">${fmtP(p.r1, 1)}</td><td class="num ${cls(p.r3)}">${fmtP(p.r3, 1)}</td></tr>`).join('')}</tbody></table></div>
          <p class="sm-note">닮음 %는 가격 모양(48시간 종가 흐름의 상관, 60%)과 상태 네 가지(48시간 등락, 흔들림, 거래대금이 30일 평소의 몇 배인지, 30일 고저 안 자리, 40%)를 합친 점수예요. 서로 3일 넘게 떨어진 순간만 세요.</p>
          <p class="sm-note">지나간 결과를 센 것일 뿐이에요. 매매 신호가 아니고, 수수료와 미끄러짐도 들어 있지 않아요.</p>`;
        B.querySelectorAll('canvas').forEach(cv => this.mini(cv, R.k, R.picks[+cv.dataset.i]));
        B.onclick = e => { const r = e.target.closest('[data-t]'); if(!r) return; mb.closest('.modal-bg').remove(); this.jump(+r.dataset.t) };
      }catch(e){ console.error(e); B.innerHTML = '<div class="empty" style="border:0;justify-content:center">자료를 못 불러왔어요. 잠시 뒤 다시 열어 주세요.</div>' }
    }, 'mid');
  }
};

/* ───────── 알림 한 줄 띠: 방금 울린 알림을 차트 아래에 한 줄로 (10분 뒤 저절로 사라져요) ───────── */
const T = LC.alStrip = {
  KEEP: 10 * 6e4, timer: 0,
  draw(){
    const host = document.querySelector('.main'); if(!host) return; let el = $('alStrip');
    const L = store.get('alertLog', []), a = L[0], on = store.get('alStrip', true) && a && Date.now() - a.t < this.KEEP && a.t > +store.get('alStripHide', 0);
    if(!on){ if(el) el.remove(); return }
    if(!el){ el = document.createElement('div'); el.id = 'alStrip'; host.appendChild(el);
      el.onclick = e => { if(e.target.closest('.as-x')){ store.set('alStripHide', Date.now()); this.draw() } else LC.alertHub && LC.alertHub() } }
    const hm = new Date(a.t).toLocaleTimeString('ko-KR', { timeZone:'Asia/Seoul', hour:'2-digit', minute:'2-digit', hour12:false }), more = L.filter(x => Date.now() - x.t < this.KEEP).length - 1;
    el.innerHTML = `<time class="num">${hm}</time><em>${esc(a.tag)}</em><b>${esc(a.title)}</b><span>${esc(a.sub)}</span>${more > 0 ? `<i class="as-n">외 ${more}건</i>` : ''}<button class="as-x" aria-label="이 알림 줄 닫기" title="닫기">✕</button>`;
    el.title = '누르면 알림 설정과 기록이 열려요';
    clearTimeout(this.timer); this.timer = setTimeout(() => this.draw(), Math.max(1000, a.t + this.KEEP - Date.now() + 500));
  }
};
window.addEventListener('lc-alert', () => T.draw());

window.addEventListener('DOMContentLoaded', () => {
  const el = $('hNorm'); if(el) el.onclick = () => N.open();
  /* 종목이 바뀌면 4초 뒤 한 번, 그 뒤로는 10분마다. 탭이 가려져 있으면 쉬어요 */
  let last = '', due = 0; setInterval(() => { const c = cur(), key = c ? c.market + ':' + c.sym : '';
    if(key !== last){ last = key; due = Date.now() + 4000; if(el) el.hidden = true }
    if(due && Date.now() >= due && !document.hidden){ due = Date.now() + 6e5; N.chip() } }, 1000);
  setTimeout(() => T.draw(), 1500);
});
})();

;
/* js/radar.js */
/* 레이더: 거래대금 큰 선물 종목을 한 표로 견주고(레이더), 여러 가지가 한꺼번에 튄 종목을 카드로 묶고(이상 징후),
   지금 보는 종목의 방향을 0~10으로 요약해요(방향 점수). 창을 열 때만 자료를 받고 10분 동안 다시 받지 않아요.
   모두 지금 상태를 요약한 참고 자료예요. 매매 신호가 아니고, 검증된 승률도 없어요. */
(() => {
const { esc, store, getJSON } = LC;
const TOPN = 40, clip = (v, a = -1, b = 1) => Math.max(a, Math.min(b, v)), fp = (v, d = 1) => v == null || !isFinite(v) ? '-' : (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(d) + '%';
const cls = v => v > 0 ? 'up' : v < 0 ? 'down' : '', base = s => s.replace(/USDT$/, '');
const TABS = [['radar', '레이더'], ['odd', '이상 징후'], ['dir', '방향 점수']];
/* 이상 징후 기준. 한 종목에 1가지면 참고, 2가지면 주의, 3가지 이상이면 강함 */
const TH = { fund: 0.1, gap: 0.5, basis: 0.5, spot: 1, day: 25, oi1: 8, volX: 3, minVol: 5e6 };

const Rd = LC.radar = {
  cache: null, sort: ['vol', -1], TH,
  /* 가격과 미결제약정이 같이 움직인 방향으로 붙이는 꼬리표 */
  tag(p24, o24){ if(p24 == null || o24 == null || Math.abs(p24) < 1 || Math.abs(o24) < 3) return ''; return p24 > 0 ? (o24 > 0 ? '신규 롱' : '숏 정리') : (o24 > 0 ? '신규 숏' : '롱 정리') },
  detail(k, oi){
    const d = {}; if(Array.isArray(k) && k.length > 30){ const last = +k[k.length - 1][4], vol = k.map(x => +x[7]), n = k.length;
      d.c7 = (last / +k[0][1] - 1) * 100; const hi = Math.max(...k.map(x => +x[2])); d.dist = (last / hi - 1) * 100;
      if(n > 25) d.p24 = (last / +k[n - 25][4] - 1) * 100;
      if(n >= 96){ const v24 = vol.slice(-24).reduce((s, v) => s + v, 0), prev = vol.slice(0, -24), avg = prev.reduce((s, v) => s + v, 0) / prev.length * 24; d.volX = avg ? v24 / avg : null } }
    if(Array.isArray(oi) && oi.length > 2){ const o = oi.map(x => +x.sumOpenInterestValue), n = o.length; d.o1 = (o[n - 1] / o[n - 2] - 1) * 100; d.o24 = (o[n - 1] / o[0] - 1) * 100 }
    return d;
  },
  /* 한 종목에서 튄 것들 */
  odd(r){
    const s = [];
    if(r.f != null && Math.abs(r.f) >= TH.fund) s.push(`펀딩 ${fp(r.f, 2)}`);
    if(r.gap != null && Math.abs(r.gap) >= TH.gap) s.push(`시세·평가가 차이 ${fp(r.gap, 2)}`);
    if(r.basis != null && Math.abs(r.basis) >= TH.basis) s.push(`선물·지수 차이 ${fp(r.basis, 2)}`);
    if(r.sgap != null && Math.abs(r.sgap) >= TH.spot) s.push(`선물·현물 차이 ${fp(r.sgap, 2)}`);
    if(Math.abs(r.pc) >= TH.day) s.push(`24시간 ${fp(r.pc, 0)}`);
    if(r.o1 != null && Math.abs(r.o1) >= TH.oi1) s.push(`미결제약정 1시간 ${fp(r.o1, 0)}`);
    if(r.volX != null && r.volX >= TH.volX) s.push(`거래대금 평소의 ${r.volX.toFixed(1)}배`);
    return s;
  },
  async data(say, force){
    if(!force && this.cache && Date.now() - this.cache.t < 6e5) return this.cache;
    const F = LC.EP.futures, [tk, pi, sp] = await Promise.all([getJSON(`${F.rest}/ticker/24hr`), getJSON(`${F.rest}/premiumIndex`).catch(() => []), getJSON(`${LC.EP.spot.rest}/ticker/price`).catch(() => [])]);
    const P = {}, SP = {}; (Array.isArray(pi) ? pi : []).forEach(x => P[x.symbol] = x); (Array.isArray(sp) ? sp : []).forEach(x => SP[x.symbol] = +x.price);
    const rows = tk.filter(x => /USDT$/.test(x.symbol) && +x.quoteVolume > 0).map(x => { const m = P[x.symbol] || {}, last = +x.lastPrice, mark = +m.markPrice, idx = +m.indexPrice, s = SP[x.symbol];
      return { s: x.symbol, p: last, pc: +x.priceChangePercent, vol: +x.quoteVolume, f: m.lastFundingRate != null ? +m.lastFundingRate * 100 : null,
        gap: mark > 0 ? (last / mark - 1) * 100 : null, basis: mark > 0 && idx > 0 ? (mark / idx - 1) * 100 : null, sgap: s > 0 && Math.abs(last / s - 1) < 0.2 ? (last / s - 1) * 100 : null }   /* 20% 넘게 벌어진 건 현물이 거래 정지됐거나 다른 자산이라 빼요 */ }).sort((a, b) => b.vol - a.vol);
    const top = rows.slice(0, TOPN);
    for(let i = 0; i < top.length; i += 8){ say && say(`거래대금 큰 ${top.length}개를 자세히 보는 중이에요… ${Math.round(i / top.length * 100)}%`);
      await Promise.all(top.slice(i, i + 8).map(async r => { const [k, oi] = await Promise.all([getJSON(`${F.rest}/klines?symbol=${r.s}&interval=1h&limit=169`).catch(() => null), getJSON(`${F.data}/openInterestHist?symbol=${r.s}&period=1h&limit=25`).catch(() => null)]);
        Object.assign(r, this.detail(k, oi)); r.full = true })) }
    const btc = top.find(r => r.s === 'BTCUSDT'); top.forEach(r => { r.rel = r.c7 != null && btc && btc.c7 != null ? r.c7 - btc.c7 : null; r.tag = this.tag(r.p24, r.o24) });
    const odd = rows.filter(r => r.vol >= TH.minVol).map(r => ({ r, s: this.odd(r) })).filter(x => x.s.length).sort((a, b) => b.s.length - a.s.length || b.r.vol - a.r.vol);
    return this.cache = { t: Date.now(), top, odd, all: rows.length };
  },
  /* ── 방향 점수: 네 가지를 각각 −1 ~ +1로 재서 0 ~ 10으로 합쳐요 ── */
  trendOf(k){ if(!Array.isArray(k) || k.length < 60) return null; const c = k.map(x => +x[4]), e20 = LC.IND.ema(c, 20), e50 = LC.IND.ema(c, 50), n = c.length - 1; if(e50[n] == null) return null;
    return (c[n] > e50[n] ? .5 : -.5) + (e20[n] > e50[n] ? .5 : -.5) },
  score(parts){ let w = 0, s = 0, have = 0; parts.forEach(p => { if(p.v == null) return; w += p.w; s += p.w * p.v; have++ }); const sc = w ? 5 + 5 * s / w : null;
    return { sc, have, n: parts.length, label: sc == null ? '자료 없음' : sc >= 6.5 ? '오르는 쪽' : sc <= 3.5 ? '내리는 쪽' : '뚜렷하지 않음' } },
  async dir(sym, market){
    const E = LC.EP[market], F = LC.EP.futures, TF = [['15m', '15분'], ['1h', '1시간'], ['4h', '4시간'], ['1d', '1일']], isBtc = sym === 'BTCUSDT';
    const [ks, oi, b4, b1] = await Promise.all([Promise.all(TF.map(([tf]) => getJSON(`${E.rest}/klines?symbol=${sym}&interval=${tf}&limit=120`).catch(() => null))),
      getJSON(`${F.data}/openInterestHist?symbol=${sym}&period=1h&limit=25`).catch(() => null),
      isBtc ? null : getJSON(`${F.rest}/klines?symbol=BTCUSDT&interval=4h&limit=120`).catch(() => null), isBtc ? null : getJSON(`${F.rest}/klines?symbol=BTCUSDT&interval=1d&limit=120`).catch(() => null)]);
    const tr = ks.map(k => this.trendOf(k)), okT = tr.filter(v => v != null), h = ks[1], parts = [];
    parts.push({ name: '여러 분봉 추세', w: 4, v: okT.length ? okT.reduce((s, v) => s + v, 0) / okT.length : null,
      why: TF.map(([, n], i) => `${n} ${tr[i] == null ? '-' : tr[i] > 0 ? '위' : tr[i] < 0 ? '아래' : '섞임'}`).join(' · '), how: '분봉마다 종가가 EMA 50 위인지, EMA 20이 EMA 50 위인지 봐요' });
    let p24 = null, o24 = null, tk = null;
    if(Array.isArray(h) && h.length > 25){ const n = h.length; p24 = (+h[n - 1][4] / +h[n - 25][4] - 1) * 100; let q = 0, b = 0; for(let i = n - 24; i < n; i++){ q += +h[i][7]; b += +h[i][10] } tk = q ? b / q : null }
    if(Array.isArray(oi) && oi.length > 2){ const o = oi.map(x => +x.sumOpenInterestValue); o24 = (o[o.length - 1] / o[0] - 1) * 100 }
    const flow = p24 == null || o24 == null ? null : Math.abs(p24) < 0.5 || Math.abs(o24) < 1 ? 0 : p24 > 0 ? (o24 > 0 ? 1 : 0.3) : (o24 > 0 ? -1 : -0.3);
    parts.push({ name: '미결제약정 흐름', w: 2, v: flow, why: flow == null ? '선물 자료가 없어요' : `24시간 가격 ${fp(p24)} · 미결제약정 ${fp(o24)}${this.tag(p24, o24) ? ' · ' + this.tag(p24, o24) : ''}`, how: '가격과 걸린 돈이 같이 늘면 새로 들어온 쪽이 그 방향이에요. 걸린 돈이 줄면서 움직이면 약하게 쳐요' });
    parts.push({ name: '체결 쏠림', w: 2, v: tk == null ? null : clip((tk - 0.5) * 20), why: tk == null ? '자료가 없어요' : `24시간 시장가 매수 비중 ${(tk * 100).toFixed(1)}%`, how: '시장가로 산 금액이 절반을 넘으면 사는 쪽이 급했어요. 55% 이상이면 +1, 45% 이하면 −1' });
    const bt = isBtc ? null : [this.trendOf(b4), this.trendOf(b1)].filter(v => v != null);
    parts.push({ name: '시장 분위기 (BTC)', w: 2, v: bt && bt.length ? bt.reduce((s, v) => s + v, 0) / bt.length : null, why: isBtc ? 'BTC 자신이라 빼요' : bt && bt.length ? `BTC 4시간 · 1일 추세` : '자료가 없어요', how: 'BTC의 4시간봉과 1일봉 추세예요. 알트는 BTC 방향을 많이 따라가요' });
    return Object.assign(this.score(parts), { parts, sym });
  },

  open(tab){
    LC.modal('레이더', `<div class="sub-tabs rd-tabs">${TABS.map(([k, n]) => `<button data-t="${k}">${n}</button>`).join('')}</div><div class="rd" id="rdB"></div>`, mb => {
      this.B = mb.querySelector('#rdB'); this.mb = mb;
      mb.querySelector('.rd-tabs').onclick = e => { const b = e.target.closest('button'); if(b) this.show(b.dataset.t) };
      this.B.onclick = e => { const t = e.target.closest('[data-s],[data-k],#rdRe'); if(!t) return;
        if(t.id === 'rdRe') return this.show(this.tab, true);
        if(t.dataset.k){ const k = t.dataset.k; this.sort = [k, this.sort[0] === k ? -this.sort[1] : -1]; return this.show('radar') }
        mb.closest('.modal-bg').remove(); LC.app.openSymbol(t.dataset.s, 'futures') };
      this.show(tab || store.get('rdTab', 'radar'));
    }, true);
  },
  wait(t){ this.B.innerHTML = `<div class="empty" style="border:0;justify-content:center" id="rdS">${t}</div>` },
  async show(tab, force){
    this.tab = tab; store.set('rdTab', tab); this.mb.querySelectorAll('.rd-tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === tab));
    const B = this.B, say = x => { const s = B.querySelector('#rdS'); if(s) s.textContent = x }, alive = () => document.body.contains(B) && this.tab === tab;
    try{
      if(tab === 'dir'){ const v = LC.app.v; if(!v || v.market === 'hl') return this.wait('바이낸스 종목에서만 볼 수 있어요'); this.wait('여러 분봉과 선물 자료를 모으는 중이에요…');
        const d = await this.dir(v.sym, v.market); if(!alive()) return;
        const bar = x => x == null ? '<div class="rd-bar na"></div>' : `<div class="rd-bar"><i class="${cls(x)}" style="${x >= 0 ? 'left:50%' : 'right:50%'};width:${Math.abs(x) * 50}%"></i></div>`;
        B.innerHTML = `<div class="rd-dir"><div class="rd-sc"><b class="num ${d.sc >= 6.5 ? 'up' : d.sc <= 3.5 ? 'down' : ''}">${d.sc == null ? '-' : d.sc.toFixed(1)}</b><span>/ 10</span><em>${esc(base(d.sym))} · ${d.label}</em><small>자료 ${d.have}/${d.n}</small></div>
          <div class="rd-scale"><i style="left:${d.sc == null ? 50 : d.sc * 10}%"></i><span>0 내리는 쪽</span><span>5</span><span>오르는 쪽 10</span></div></div>
          ${d.parts.map(p => `<div class="rd-p" title="${esc(p.how)}"><b>${p.name}</b><span class="rd-w">비중 ${p.w * 10}%</span>${bar(p.v)}<span class="num rd-v ${cls(p.v)}">${p.v == null ? '빠짐' : (p.v >= 0 ? '+' : '−') + Math.abs(p.v).toFixed(2)}</span><small>${esc(p.why)}</small></div>`).join('')}
          <p class="rd-note">네 가지를 각각 −1 ~ +1로 재서 비중대로 합친 뒤 0 ~ 10으로 옮긴 값이에요. 3.5 이하면 내리는 쪽, 6.5 이상이면 오르는 쪽, 그 사이는 뚜렷하지 않다고 봐요. 빠진 항목은 빼고 계산해요.</p>
          <p class="rd-note">지금 상태를 한 줄로 요약한 것이지 매매 신호가 아니에요. 이 점수로 매매했을 때의 성적은 검증한 적이 없어요.</p>`;
        return }
      if(!this.cache || force || Date.now() - this.cache.t >= 6e5) this.wait('모든 선물 종목 시세를 받는 중이에요…');
      const d = await this.data(say, force); if(!alive()) return;
      const foot = `<div class="rd-foot"><span>${new Date(d.t).toLocaleTimeString('ko-KR', { timeZone:'Asia/Seoul', hour:'2-digit', minute:'2-digit', hour12:false })} 기준 · 10분 동안은 다시 받지 않아요</span><button class="btn" id="rdRe">지금 새로 받기</button></div>`;
      if(tab === 'radar'){ const [k, dir] = this.sort, rows = [...d.top].sort((a, b) => ((a[k] ?? -Infinity) - (b[k] ?? -Infinity)) * dir || b.vol - a.vol);
        const COLS = [['pc', '24시간'], ['c7', '7일'], ['rel', 'BTC 대비 (7일)'], ['volX', '거래대금 배수'], ['dist', '7일 고점 대비'], ['o24', '미결제약정 24시간'], ['f', '펀딩'], ['vol', '거래대금']];
        B.innerHTML = `<div class="rd-tb"><table><thead><tr><th>종목</th><th>가격</th>${COLS.map(([c, n]) => `<th data-k="${c}" class="${k === c ? 'on' : ''}" title="누르면 이 값으로 줄 세워요">${n}${k === c ? (dir < 0 ? ' ▾' : ' ▴') : ''}</th>`).join('')}<th>흐름</th></tr></thead><tbody>
          ${rows.map(r => `<tr data-s="${esc(r.s)}"><td><b>${esc(base(r.s))}</b></td><td class="num">${LC.fmtPx(r.p)}</td><td class="num ${cls(r.pc)}">${fp(r.pc)}</td><td class="num ${cls(r.c7)}">${fp(r.c7)}</td><td class="num ${cls(r.rel)}">${r.s === 'BTCUSDT' ? '-' : fp(r.rel)}</td>
            <td class="num ${r.volX >= 2 ? 'hot' : ''}">${r.volX != null ? r.volX.toFixed(2) + '배' : '-'}</td><td class="num">${fp(r.dist)}</td><td class="num ${cls(r.o24)}">${fp(r.o24)}</td><td class="num ${cls(r.f)}">${r.f != null ? r.f.toFixed(4) + '%' : '-'}</td><td class="num">$${LC.fmtBig(r.vol)}</td>
            <td>${r.tag ? `<i class="rd-tag ${r.tag === '신규 롱' || r.tag === '숏 정리' ? 'up' : 'down'}">${r.tag}</i>` : ''}</td></tr>`).join('')}</tbody></table></div>
          <p class="rd-note">거래대금 큰 선물 ${d.top.length}개예요. 거래대금 배수는 최근 24시간을 그 앞 6일 평균과 견준 값이에요. 흐름은 24시간 가격이 1% 넘게, 미결제약정이 3% 넘게 움직였을 때만 붙여요 (가격↑ 약정↑ 신규 롱, 가격↑ 약정↓ 숏 정리, 가격↓ 약정↑ 신규 숏, 가격↓ 약정↓ 롱 정리). 줄을 누르면 그 종목 차트로 가요.</p>${foot}`;
        return }
      const G = n => n >= 3 ? ['강함', 'g3'] : n === 2 ? ['주의', 'g2'] : ['참고', 'g1'];
      B.innerHTML = `${d.odd.length ? `<div class="rd-cards">${d.odd.slice(0, 60).map(({ r, s }) => { const [g, c] = G(s.length); return `<button class="rd-card ${c}" data-s="${esc(r.s)}"><span><b>${esc(base(r.s))}</b><em>${g}</em><i class="num ${cls(r.pc)}">${fp(r.pc)}</i></span><small>${s.map(esc).join(' · ')}</small></button>` }).join('')}</div>` : '<div class="empty" style="border:0;justify-content:center">지금은 기준을 넘은 종목이 없어요</div>'}
        <p class="rd-note">선물 ${d.all}개 가운데 24시간 거래대금 $${LC.fmtBig(TH.minVol)} 이상만 봐요. 기준: 펀딩 ±${TH.fund}% 이상, 시세와 평가가 차이 ±${TH.gap}% 이상, 선물과 지수 차이 ±${TH.basis}% 이상, 선물과 현물 차이 ±${TH.spot}% 이상 (20% 넘게 벌어진 건 현물 거래가 멈춘 것으로 보고 빼요), 24시간 ±${TH.day}% 이상, 미결제약정 1시간 ±${TH.oi1}% 이상, 거래대금 평소의 ${TH.volX}배 이상. 뒤의 두 가지는 거래대금 큰 ${TOPN}개만 재요.</p>
        <p class="rd-note">한 종목에 1가지면 참고, 2가지면 주의, 3가지 이상이면 강함이에요. 거래소 입출금 중단 여부는 여기서 알 수 없어요. 튄다는 건 위험하다는 뜻에 더 가까워요.</p>${foot}`;
    }catch(e){ console.error(e); if(alive()) B.innerHTML = '<div class="empty" style="border:0;justify-content:center">자료를 못 불러왔어요. 잠시 뒤 다시 열어 주세요.</div>' }
  }
};
})();

;
/* js/changelog.js */
/* 업데이트 내역: 맨 위가 가장 최근. 종류는 '새 기능' / '바뀜' / '고침' */
LC.CHANGELOG = [
  { d:'2026-12-07', t:'휴대폰 화면 다듬기: 위 메뉴 줄 없애고 차트를 더 크게', items:[
    ['바뀜', '휴대폰에서 맨 위 메뉴 줄을 없앴어요. 종목 이름과 가격은 차트 아래 줄 왼쪽에 있어요. 누르면 종목 찾기, 위로 밀면 내 목록의 다음 종목, 아래로 밀면 앞 종목으로 바뀌어요.'],
    ['바뀜', '휴대폰 범례는 종가와 등락만 보이고, 지표 이름은 처음에 접혀 있어요 (펼치면 이름만 짧게).'],
    ['고침', '휴대폰에서 알림 띠가 차트 한가운데 떠 있던 것을 아래쪽으로 내렸어요. 목록 화면의 "목록 ✕" 줄도 뺐어요.'],
    ['바뀜', '레이더 표를 옆으로 밀어도 종목 칸은 왼쪽에 붙어 있어요. 지표 찾기 창은 목록이 더 길게 보이고 ☆을 누르기 쉬워졌어요.'],
    ['새 기능', '휴대폰 브라우저로 두 번째 들어오면 "홈 화면에 추가" 안내가 한 번 떠요 (메뉴의 "앱으로 설치"에서 다시 볼 수 있어요). 노치가 있는 화면에서도 가장자리가 잘리지 않게 맞췄어요.'],
    ['바뀜', '컴퓨터 화면이 좁을 때 아래 줄에서 위 메뉴에도 있는 단추부터 숨기고, 고가·저가·대금·펀딩과 % · log 눈금 단추는 끝까지 남겨요.'],
    ['바뀜', '하이퍼리퀴드 고래 조회(계정 120개)를 사이트를 열자마자 하지 않고, 고래 창을 열 때나 40초 뒤에 천천히 해요. 처음 뜨는 속도가 빨라져요.'] ] },
  { d:'2026-12-07', t:'내 목록 순서를 꾹 눌러서 바꿔요', items:[
    ['새 기능', '내 목록에서 종목 줄을 꾹 누르면(마우스는 0.35초, 휴대폰은 0.45초) 줄이 들려요. 그대로 위아래로 끌어서 놓으면 그 자리로 옮겨지고 순서가 저장돼요. 목록 끝 가까이 끌면 저절로 넘어가요.'],
    ['바뀜', '머리줄로 정렬해 둔 상태에서 옮기면 지금 보이는 순서가 내 순서가 되고 정렬은 풀려요. 짧게 누르면 예전처럼 그 종목 차트가 열려요.'],
    ['바뀜', '휴대폰에서 목록이나 스캐너 창의 종목을 누르면 바로 차트 화면으로 돌아가요.'] ] },
  { d:'2026-12-07', t:'휴대폰 화면 구조를 바꿨어요: 차트를 크게, 버튼은 아래로', items:[
    ['바뀜', '휴대폰에서 차트가 화면 대부분을 써요. 늘 아래 절반을 차지하던 종목 목록은 맨 아래 "목록" 탭을 눌렀을 때만 차트 자리에 떠요. "차트" 탭이나 ✕를 누르면 다시 차트로 와요.'],
    ['새 기능', '차트 바로 아래에 시간 단위 줄이 생겼어요. 옆에는 그리기(연필)와 작도 되돌리기 단추가 있어요. 시간 단위 밑의 짧은 색 줄은 그 분봉의 추세 방향(여러 분봉 요약)이라서, 차트를 가리던 요약 띠는 휴대폰에서 뺐어요.'],
    ['새 기능', '맨 아래 탭: 목록 · 차트 · 지표 · 알림 · 메뉴. "메뉴"에는 체결·호가·스캐너 같은 창, 선물/현물, 차트 종류, % · log 눈금, 기간(1일~전체), 리플레이·백테스트·차트 설정, 위젯이 한 장에 모여 있어요.'],
    ['바뀜', '휴대폰에서도 지표 상태판(표)의 모든 줄이 보여요. 글자와 줄 간격을 줄였고, 지표 이름 줄의 "표 접기"로 줄일 수 있어요.'] ] },
  { d:'2026-12-06', t:'내 지표 3개 추가: ICT 스윕 타점 · 백원좌 파동 후보 · 올인원 v4', items:[
    ['새 기능', '"③ ICT 스윕·CHoCH 타점 v4.3"을 넣었어요 (1~15분봉, 5분봉 권장). 킬존에서 아시아·런던 고저나 전일 고저를 꼬리로 스윕한 뒤 50% 안쪽 몸통 마감 CHoCH가 나오면 FVG(없으면 OB)에 지정가를 걸어요. 방향·POI용 상위 봉은 거래소에서 따로 받고, 왼쪽 위 표에 지난 신호 성과와 걸러진 이유가 나와요.'],
    ['새 기능', '"백원좌 파동 후보 v2.4"를 넣었어요 (15분·1시간·4시간봉). 지그재그로 파동을 세어 ABC 완료(A) · 5파 완료(B) · 삼각수렴(C) · 엔딩 다이애고널(D) · 새 추세 첫 되돌림(E) 후보 자리를 TP1·2·3, 손절, 근거 체크리스트와 함께 보여 줘요. 자동 매매 신호가 아니라 후보 알림용이에요.'],
    ['새 기능', '"올인원 트레이딩 지표 v4 (근사판)"을 넣었어요. 6층 리본·101/200 EMA, 시장 구조(BOS·CHoCH), 피보나치 눌림 구간 점수, 돌파 점수와 ✓✕ 결과, 스윕·흡수·추세선, 전일·전주·전월 고저, 상위 시간봉 이평선, 10점 통합 진입 신호와 종합 대시보드가 한 번에 나와요. 원본에 적힌 대로 계산식은 근사값이고, CME 갭·USDT 도미넌스·알트 시총은 받을 수 없어 빠졌어요 (시장 국면은 BTC 일봉만으로 판단).'],
    ['새 기능', '세 지표 모두 원본 파인 스크립트와 같은 규칙으로 옮긴 뒤, 따로 옮긴 검산용 코드와 봉마다 값을 맞춰 봤어요. 차트의 ⓘ · 결과 R · ▲▼ · ✕ 같은 표시에 마우스를 올리면 설명 풍선이 떠요. 지표 설정 창의 항목 이름도 원본 이름 그대로예요.'] ] },
  { d:'2026-12-06', t:'차트 설정 창을 새로 만들었어요', items:[
    ['새 기능', '차트 설정 창 위에 "설정 찾기"가 생겼어요. "격자", "소리", "여백"처럼 치면 맞는 항목만 남아요. 왼쪽 목차(테마 · 화면 · 봉 모양 · 상태줄 · 눈금과 선 · 캔버스 · 알림)를 누르면 그 자리로 가고, 내리면 목차가 따라와요.'],
    ['새 기능', '테마: 차트 바탕 4가지(어두움 · 회색 · 밝음 · 종이), 색 묶음 9가지(우호 기본 · 초록·빨강 · 한국식 · 형광 · 바다 · 노을 · 파스텔 · 흑백 · 숲), 상승·하락 색 서로 바꾸기, "무작위"를 넣었어요. 아래쪽 "템플릿"으로 지금 설정을 이름 붙여 저장·불러오기·지우기 하고, "초기화"로 처음 값으로 돌려요 (취소하면 창을 열기 전으로 돌아가요).'],
    ['새 기능', '새 항목: 눈금 뒤집기, 눈금 방식(보통 · 로그 · 퍼센트 · 100 기준), 오른쪽 빈칸·위아래 여백, 십자선 굵기와 "시·고·저·종에 붙기"·숨기기, 시간 글자 오전·오후, 칸 나눔 선·눈금 테두리·워터마크 색, 범례 제목 모양(전체 · 짧게 · 종목만)과 거래량, 마우스 휠 확대 끄기, 놓으면 미끄러지듯 밀기, 꾹 눌러 보기 끄기.'],
    ['새 기능', '알림: 차트에 알림 선 보이기/숨기기, 새 알림 선 색, 울릴 때 소리 고르기와 "들어 보기", 소리 크기, 차트 위 큰 알림 끄기(끄면 작은 알림만), 가격 눈금 옆 + 단추(누르면 그 가격에 바로 알림 선)를 넣었어요.'] ] },
  { d:'2026-12-06', t:'오토 드로잉, 꾹 눌러 보기', items:[
    ['새 기능', '왼쪽 작도 도구 막대의 "오토 드로잉"(반짝이는 화살표)을 누르면 지금 보이는 구간을 규칙으로 읽어서 선을 대신 그려 줘요. 구간 최고점·최저점, 아직 안 깨진 직전 큰 고점·저점, 지지·저항(몇 번 돌아섰는지), 추세선(몇 번 닿았는지), 유동성 스윕, 매물대(천장·바닥을 다진 자리), 지금 호가의 매수벽·매도벽, 1~5파 번호, 피보나치 되돌림까지요. 작은 커서들이 하나씩 그리는 모습을 보여 주고, 끝나면 요약 카드가 떠요.'],
    ['새 기능', '요약 카드에서 "그대로 적용"을 누르면 전부, "골라서 적용"을 누르면 분류·줄마다 골라서 진짜 작도로 넣어요. 목록에 마우스를 올리면 그 줄만 진하게 보여요. 넣은 뒤 마음에 안 들면 Ctrl+Z 한 번에 다 빠져요. 적용하기 전에는 미리보기라 저장되지 않아요.'],
    ['새 기능', '차트를 마우스 왼쪽 버튼으로 꾹 누르고 있으면, 누른 가격이 지금 가격에서 몇 % 떨어져 있는지와 근처 봉에서 있었던 일(유동성 스윕, 거래량이 평소 몇 배, 20봉 고점 돌파·저점 이탈, 장악형, 망치·유성형, RSI 다이버전스)을 이름표로 보여 줘요. 누르는 동안은 차트가 안 밀리고, 짧게 끌면 예전처럼 밀려요.'],
    ['새 기능', '선·상자 작도에 "메모"를 달 수 있어요 (작도 설정 창). 오토 드로잉이 붙인 "저항 · 3번 돌아섬" 같은 글도 여기서 고치거나 지워요. 메모끼리 겹치면 위아래로 비켜서 보여요.'] ] },
  { d:'2026-12-06', t:'접속 점검, 바이낸스가 막아도 계속 보이게', items:[
    ['새 기능', '사이트를 열 때마다 "접속 점검"을 해요. 바이낸스 선물·현물, 실시간 시세, 바이비트(예비), 하이퍼리퀴드, 내 서버 버전, 컴퓨터 시계, 열린 탭 수, 저장 공간을 하나씩 보고, 안 되는 곳이 있으면 왼쪽 아래 카드로 이유와 할 일을 알려 줘요. 아래 상태줄을 누르면 전체 점검표와 다시 점검 단추가 있어요.'],
    ['고침', '바이낸스가 요청이 많다고 잠깐 막으면(418) 목록 현재가·일봉이 "-"로 남던 문제를 고쳤어요. 이제 실시간 연결로 가격·등락·24시간 고가·저가를 채워요.'],
    ['바뀜', '열린 우호 탭 전부가 바이낸스 요청 한도를 같이 나눠 써요. 1분 사용량이 차면 차례를 기다리고, 막히면 바이낸스가 알려 준 시각까지 모든 탭이 같이 쉬어요. 같은 요청은 한 번만 보내고, 전체 종목 시세처럼 큰 목록은 20초 동안 기억해 둬요.'],
    ['바뀜', '바이낸스가 막혀 있는 동안 차트는 바이비트의 같은 종목 봉으로 보여 주고, 풀리면 저절로 바이낸스 봉으로 돌아가요. 차트와 상태줄에 언제까지 쉬는지 시각이 나와요.'] ] },
  { d:'2026-12-06', t:'작도 여러 개 고르기, 복사·붙여넣기, 함께 바꾸기', items:[
    ['새 기능', '작도를 Ctrl(맥은 ⌘)이나 Shift를 누른 채 누르면 여러 개를 같이 골라요. 고른 것 하나를 끌면 묶음째 옮겨지고, Delete로 같이 지우고, 위 막대에서 색·굵기·선 모양도 한 번에 바꿔요. Ctrl+A는 이 차트 작도를 모두 골라요.'],
    ['새 기능', 'Ctrl+C·Ctrl+V로 작도를 복사해 붙여요 (Ctrl+X는 잘라내기). 같은 종목이면 5봉 옆에, 다른 종목이면 지금 가격 비율에 맞춰 붙고, 붙일 자리가 화면 밖이면 지금 보는 곳 가운데로 와요. 다른 칸·새로고침 뒤에도 돼요.'],
    ['새 기능', '작도 설정창에 "함께 바꾸기"가 생겼어요. 이것만 · 고른 것 · 이 종목의 같은 종류 모두 · 모든 종목의 같은 종류 모두 중에서 고르면, 이 창에서 바꾼 항목만 옮겨 가요 (예: 채우기만 바꾸면 박스마다 다른 색은 그대로). 고른 범위는 다음에도 기억해요.'],
    ['고침', '차트 탭을 오가며 분봉이 바뀔 때 "이 분봉에선 숨기기"로 둔 지표가 새 분봉에 맞게 숨거나 보이지 않던 문제를 고쳤어요.'],
    ['고침', '분봉이나 종목을 바꿔 새 봉을 받는 동안에는 작도를 잠깐 숨겨요. 예전 봉에 새 분봉 간격이 섞여서 오른쪽으로 뻗은 박스가 찌그러져 보이던 순간이 있었어요.'] ] },
  { d:'2026-12-03', t:'추세 돌파 v5, 시장 상황판, 엘리엇 타점, 새 설정 창', items:[
    ['바뀜', '추세 돌파를 원본 v5에 맞췄어요. 1차 익절 +5R, 2차 +10R, 하락장 돌파는 들어가지 않고, 돌파 폭에 따라 ★·보통·폭 넓음으로 나눠요. 눌림 매수 계획(노란 상자)과 진행 표시도 붙어요. 예전에 저장한 설정은 자동으로 새 값으로 바뀌어요.'],
    ['새 기능', '지표 "시장 상황판": 코인과 BTC 선물의 큰 흐름, 뉴욕 시간대 구간, 전날 고가·저가, 스윙 고점·저점, 박스권, 꼬리로 쓸고 돌아온 자리, 일봉 추세 돌파를 한 화면에 보여 줘요. 원본의 미결제약정 선은 빠져 있어요.'],
    ['새 기능', '지표 "엘리엇 타점 표시기"와 오른쪽 "타점" 스캐너: 4시간봉에서 ①②④⑤ 타점과 하모닉, 5파 진행을 찍고, 코인 20개를 훑어 최근 타점과 기다리는 자리를 보여 줘요. 상태판의 과거 평균 숫자는 원본에 적힌 값이에요.'],
    ['바뀜', '도구 막대와 오른쪽 아이콘 줄에 마우스를 올리면 이름이 바로 떠요. 설명이 있는 도구는 이름 아래 한 줄로 보여요.'],
    ['바뀜', '작도·지표 설정 창을 새로 다듬었어요. 밑줄 탭, 묶음 제목, 넉넉한 줄, 둥근 입력칸, 아래에 붙는 버튼 줄로 바뀌고, 뒤 차트가 덜 어두워져 바꾼 모양을 바로 볼 수 있어요. 고른 작도 막대에 도구 이름도 보여요.'] ] },
  { d:'2026-12-03', t:'레이더, 이상 징후, 방향 점수, 캔들 모양', items:[
    ['새 기능', '레이더: 거래대금 큰 선물 40개를 한 표로 견줘요. 24시간·7일 등락, BTC 대비, 거래대금 배수, 7일 고점 대비, 미결제약정 변화, 펀딩, 그리고 신규 롱·신규 숏·숏 정리·롱 정리 꼬리표가 붙어요. 제목을 누르면 그 값으로 줄 세워요. 위젯 메뉴에 있어요.'],
    ['새 기능', '이상 징후: 펀딩 쏠림, 시세와 평가가 차이, 선물과 현물 차이, 미결제약정 급변, 거래대금 폭증 등이 한 종목에 겹치면 참고·주의·강함 카드로 묶어 보여 줘요. 기준 숫자는 창 아래에 적혀 있어요.'],
    ['새 기능', '방향 점수: 지금 보는 종목의 여러 분봉 추세, 미결제약정 흐름, 체결 쏠림, BTC 분위기를 0~10 한 숫자로 요약해요. 항목별 값과 계산 방법이 같이 나와요. 요약일 뿐 매매 신호가 아니고, 검증된 성적도 없어요.'],
    ['새 기능', '지표 "캔들 모양": 망치형, 유성형, 장악형, 샛별형, 저녁별형을 찾아 봉 위아래에 이름을 찍어요. 지표 창의 단타 묶음에 있어요.'],
    ['바뀜', '레이더는 창을 열 때만 자료를 받고 10분 동안은 다시 받지 않아요.'] ] },
  { d:'2026-12-03', t:'평소와 다른 점, 비슷한 상황 찾기, 알림 한 줄 띠', items:[
    ['새 기능', '평소와 다른 점: 지금 보는 종목의 거래대금, 고저 폭, 펀딩비, 미결제약정 변화, 상위 트레이더 롱/숏을 최근 30일과 견줘요. 30일 가운데 아래 5%나 위 5%에 들면 "다름"으로 세고, 화면 아래 띠에 "평소와 다름 2"처럼 숫자로 떠요. 위젯 메뉴에서도 열어요.'],
    ['새 기능', '비슷한 상황 찾기: 지금 48시간과 닮은 과거 순간을 최근 2년 1시간봉에서 최대 20번 찾아, 그 뒤 1일·3일이 어땠는지 보여 줘요. 아무 때나 골랐을 때와 견줘서 우연과 구별되는지도 같이 알려 줘요. 줄을 누르면 차트가 그때로 가요. 지나간 결과일 뿐 매매 신호가 아니에요.'],
    ['새 기능', '알림 한 줄 띠: 방금 울린 알림이 차트 아래에 10분 동안 한 줄로 남아요. 팝업을 놓쳐도 볼 수 있고, 누르면 알림 기록이 열려요. 알림 설정에서 끌 수 있어요.'] ] },
  { d:'2026-12-03', t:'아이콘 이름, 숨은 버튼 모음, 더 빨라진 첫 화면', items:[
    ['바뀜', '오른쪽 아이콘 줄: 아이콘 밑에 짧은 이름이 붙어요. 화면 높이가 아주 모자라면 이름은 자동으로 접혀요.'],
    ['새 기능', '창이 좁아 숨긴 버튼(차트 종류, 캡처, 테마, 리플레이, 백테스트 등)은 위 메뉴 오른쪽 끝의 ⋯ 를 누르면 모두 나와요.'],
    ['바뀜', '왼쪽 그리기 도구를 줄였어요. XABCD 패턴과 가격 범위는 채널·피보나치 묶음으로, 확대는 재기 묶음으로 들어갔어요. 묶음 옆 작은 화살표를 누르면 나와요.'],
    ['바뀜', '사이트 스크립트 32개를 한 파일로 묶어서 첫 화면이 더 빨리 떠요.'],
    ['바뀜', '고래 창을 닫아 둔 동안에는 고래 120명의 포지션을 3분이 아니라 6분에 한 번 확인해요. 요청이 절반으로 줄어요. 차트의 청산 지도와 고래 알림은 그만큼(최대 6분) 늦게 바뀔 수 있어요. 고래 창을 열면 예전처럼 45초마다 확인해요.'],
    ['바뀜', '바이낸스 차트만 볼 때는 하이퍼리퀴드 종목 시세를 15초마다 받지 않고 5분에 한 번만 받아요. 그 종목을 보거나 목록·찾기 창에서 쓸 때는 예전처럼 바로바로 받아요.'] ] },
  { d:'2026-12-03', t:'겹침 정리와 글씨 크기 통일', items:[
    ['고침', '차트 위 여러 분봉 띠가 시·고·저·종 줄을 가리던 것을 고쳤어요. 자리가 모자라면 범례가 띠 아래로 내려가요.'],
    ['고침', '휴대폰에서 범례 글자가 봉과 섞여 안 읽히던 것, 연결 상태 글자가 다른 것과 겹치던 것, 밝은 화면에서 청산 금액 글자가 안 보이던 것, 체결·청산 창이 옆으로 넘치던 것을 고쳤어요.'],
    ['바뀜', '글씨 크기를 11·12·13·14·15 단계로 맞췄어요. 11px보다 작은 글씨는 없앴고, 가장 흐린 회색 글씨를 더 진하게 했어요.'],
    ['바뀜', '위 메뉴와 분봉 버튼, 아래 줄 버튼, 범례 버튼의 누르는 자리를 키웠어요. 알림 창의 "추가" 버튼 색을 다른 버튼과 맞췄어요.'] ] },
  { d:'2026-12-03', t:'과거 봉 불러오기 빨라짐', items:[
    ['바뀜', '차트를 왼쪽으로 넘길 때 과거 봉을 한 번에 1,000개씩, 그것도 맨 끝에 닿아야 받던 것을 바꿨어요. 이제 끝에 닿기 전에 미리, 선물은 3,000개(현물 2,000개)씩 받아요.'],
    ['새 기능', '받는 동안 차트 왼쪽 아래에 "과거 봉 불러오는 중…"이 떠요. 받다가 실패하면 조용히 멈추지 않고 두 번까지 다시 해 보고, 그래도 안 되면 알려 줘요.'] ] },
  { d:'2026-12-03', t:'사이트를 닫아도 오는 추세 돌파 알림 (서버 v1.4)', items:[
    ['새 기능', '서버 코드 v1.4: 일봉 34코인에 추세 돌파 v4 규칙(기본값)을 돌려서 매수 확정, 1차 익절, 손절, 청산을 텔레그램으로 보내요. 사이트를 닫아도 와요. 서버 설정 창의 "추세 돌파 신호"를 켜거나 텔레그램에서 /tb on 을 보내면 돼요. 기본은 꺼져 있어요.'],
    ['바뀜', '이 기능은 Cloudflare에 새 서버 코드(worker/wuho-api.js v1.4)를 붙여넣어야 켜져요. v1.4에는 경제 일정(v1.3)도 들어 있어요. 엘리어트 페이드는 계산이 무거워서 서버 알림에는 넣지 않았어요.'] ] },
  { d:'2026-12-03', t:'스캘핑·뉴스 페이지 모양 맞춤', items:[
    ['고침', '스캘핑과 뉴스 페이지의 스타일 한 줄이 닫히지 않아서 그 뒤의 꾸밈이 통째로 먹지 않던 것을 고쳤어요. 이제 차트 페이지와 같은 색, 같은 둥근 판 모양으로 보여요.'],
    ['고침', '휴대폰에서 스캘핑 페이지의 분할 버튼 줄 글자가 세로로 찌그러지던 것을 고쳤어요. 줄을 옆으로 밀어서 볼 수 있어요.'] ] },
  { d:'2026-12-03', t:'화면 링크에 지표·그림, 비교 종목 기억', items:[
    ['새 기능', '화면 링크(Ctrl+K → "링크 복사")에 종목·분봉뿐 아니라 지금 차트의 지표와 그림도 담겨요. 링크를 열면 먼저 물어보고, "적용"을 눌러야 지표가 바뀌고 그림이 더해져요. 알림은 담지 않아요.'],
    ['바뀜', '종목 비교로 겹친 종목을 기억해요. 새로고침해도 다시 겹쳐 보여요.'] ] },
  { d:'2026-12-03', t:'돌파 스캐너: 내 보유와 청산 알림', items:[
    ['새 기능', '추세 돌파 스캐너의 각 줄 오른쪽 ☆를 누르면 "실제로 들고 있는 코인"으로 표시돼요(★). 하나라도 표시하면 "최대 보유"를 규칙상 보유가 아니라 내 실제 보유 수로 세요. 표시는 이 브라우저에만 저장돼요.'],
    ['새 기능', '알림이 "신호·청산 알림"으로 넓어졌어요. 새 매수 신호뿐 아니라 보유 중인 코인의 1차 익절 도달, 손절, 청산선 이탈도 알려요. 내 보유(★)가 있으면 익절·손절·청산은 그 코인만 알려요.'],
    ['고침', '지표 이름 옆 버튼 글자가 세로로 쌓여 보이던 것을 고쳤어요.'] ] },
  { d:'2026-12-03', t:'내 지표: 버튼과 수수료', items:[
    ['새 기능', '엘리어트 페이드·추세 돌파 지표 이름 옆에 작은 버튼이 생겼어요. 분봉이 안 맞으면 "1시간봉으로 바꾸기"(돌파는 "일봉으로 바꾸기") 한 번으로 바뀌어요.'],
    ['새 기능', '"과거 더 보기": 과거 봉을 4,000개쯤 더 불러와 지난 거래를 더 많이 보여 줘요. 상태판 맨 아래 줄에 몇 봉 기준인지도 나와요.'],
    ['새 기능', '"상태판 접기": 왼쪽 위 상태판을 "지금 할 일" 한 줄만 남겨요. 다시 누르면 펴져요.'],
    ['바뀜', '지난 거래 결과(R)에서 수수료를 빼요. 기본값은 원본 전략과 같은 크기로 페이드 왕복 0.1%, 돌파 왕복 0.12%이고, ⚙ 설정의 수수료 칸에서 바꾸거나 0으로 끌 수 있어요.'] ] },
  { d:'2026-12-03', t:'엘리어트 페이드 스캐너', items:[
    ['새 기능', '오른쪽 "페이드" 창: 주요 알트 33개(또는 내 목록)를 1시간봉으로 훑어, 지금 지정가를 걸 코인과 보유 중인 코인을 보여요. 진입가·손절·TP1·남은 시간이 한 줄에 나오고, 줄을 누르면 그 코인 차트가 열려요.'],
    ['새 기능', '페이드 스캐너 "새 신호 알림": 사이트가 열려 있는 동안 10분마다 확인해서 새 지정가 자리를 알려요.'] ] },
  { d:'2026-12-03', t:'좁은 화면 잘림 정리', items:[
    ['고침', '아래 줄 오른쪽(시장 온도, 시계)이 잘리던 것과, 창이 좁을 때 위 메뉴의 지표·알림 버튼이 옆으로 밀려 가려지던 것을 고쳤어요. 자리가 모자라면 덜 중요한 것부터 숨기고, 숨긴 기능은 Ctrl+K에서 쓸 수 있어요.'],
    ['고침', '작은 창(가로 800 안팎)에서 오른쪽 아이콘 줄이 잘리고 화면 전체가 아래로 밀리던 것을 고쳤어요.'],
    ['바뀜', '추세 돌파 스캐너의 안내 글을 "이 표 읽는 법"으로 접어서 코인 줄이 더 많이 보여요.'] ] },
  { d:'2026-12-03', t:'지표 설정 창 고침', items:[
    ['고침', '지표 설정 창에서 값을 하나만 바꿔도 1보다 작은 다른 값들이 전부 1로 바뀌던 문제를 고쳤어요. 파라볼릭 SAR(0.02), FVG, 유동성, 엘리어트 페이드(지정가 0.5, TP2 0.618, 꺼 둔 스위치들)가 해당돼요. 이 지표들의 설정을 연 적이 있다면 "기본값으로"를 한 번 눌러 주세요.'],
    ['바뀜', '엘리어트 페이드와 추세 돌파 설정을 묶음(A, 필터, 청산, B, 모델)으로 나누고, 켜고 끄는 값은 체크 칸으로, 고르는 값은 목록으로 바꿨어요.'] ] },
  { d:'2026-12-03', t:'분할 화면에서 봉이 작아지던 문제', items:[
    ['고침', '분할 화면에서 한 칸을 12시간봉이나 일봉으로 두면 다른 칸(짧은 분봉)의 봉이 점처럼 작아지던 것을 고쳤어요. 이제 분봉이 다른 칸은 확대 정도를 그대로 두고 보는 시각만 맞춰요.'] ] },
  { d:'2026-12-03', t:'내 지표 나머지와 추세 돌파 스캐너', items:[
    ['새 기능', '추세 돌파 스캐너: 오른쪽 "돌파" 창에서 34개 코인의 신호·보유 상태를 한눈에 봐요. 동시 보유 최대 개수(기본 5)가 차면 새 신호는 건너뛰기로 표시해요. 줄을 누르면 그 코인 차트가 열려요.'],
    ['새 기능', '엘리어트 페이드: B 스프링 셋업, TP2·TP3를 4H 스윙으로, 나머지 물량 ATR 추적, "전 기간 학습" 계수를 ⚙ 설정에서 고를 수 있어요. 기본값은 원본과 같아요.'],
    ['새 기능', '추세 돌파: 2차 목표 때 파는 비율, 2차 목표 뒤 손절을 1차 익절가로 옮기기 설정을 넣었어요.'],
    ['고침', '내 지표를 넣은 뒤 스토캐스틱의 %K, 파라볼릭 SAR의 "최대" 설정 이름이 다른 글자로 보이던 것을 고쳤어요.'] ] },
  { d:'2026-12-03', t:'내 지표 두 개', items:[
    ['새 기능', '엘리어트 페이드 v2.2: 직접 만든 지표를 규칙 그대로 옮겼어요. 1시간봉 전용. 왼쪽 위 상태판에 지금 할 일, 진입가, 손절, TP1·TP2·TP3와 금액이 나와요.'],
    ['새 기능', '추세 돌파 v4: 일봉과 12시간봉 전용. 돌파선·청산선·손절선·익절선과 BTC 하락장 쉬기까지 그대로예요.'],
    ['새 기능', '두 지표 모두 지표 창의 "내 지표"에 있고, 보는 법(?)과 알림, 백테스트에 연결돼 있어요.'] ] },
  { d:'2026-12-03', t:'종목 비교와 목록 색 표시', items:[
    ['새 기능', '종목 비교: 다른 종목을 같은 차트에 선으로 겹쳐 누가 더 올랐는지 견줘요. Ctrl+K에서 "종목 비교", 또는 목록에서 오른쪽 클릭.'],
    ['새 기능', '목록 색 표시: 종목 줄을 오른쪽 클릭해 다섯 가지 색을 붙여요.'],
    ['새 기능', '화면 링크 복사: 종목과 분봉을 담은 주소를 복사해요. Ctrl+K에서 "링크".'] ] },
  { d:'2026-12-03', t:'시장 알림과 자동 백업', items:[
    ['새 기능', '시장 알림: 급등·급락, 큰 청산, 김프 변화를 사이트가 열려 있는 동안 지켜보다 알려요. 알림 설정 창에서 켜고 기준을 골라요.'],
    ['새 기능', '새 지표 14개에 알림을 걸 수 있어요. 지표 이름 옆 ⋯ 에서 "알림 켜기"를 누르세요.'],
    ['새 기능', '자동 백업: 하루 한 번 설정을 담아 두고, 최근 7일 중 원하는 날로 되돌려요. Ctrl+K에서 "자동 백업".'],
    ['바뀜', '전일·전주 고저가 1분봉에서도 바로 보여요.'],
    ['바뀜', '지표 창 미리보기에 상자와 화살표도 보여요. 스캘핑·뉴스 화면도 새 색으로 맞췄어요.'],
    ['고침', '휴대폰에서 여러 분봉 요약이 차트 제목과 겹치던 문제.'] ] },
  { d:'2026-12-03', t:'알림 설정과 편의 기능', items:[
    ['새 기능', '알림 설정 창: 가격·지표·호가 벽 알림을 한눈에 보고 종류별로 켜고 꺼요. 소리 크기, 팝업 자리, 바탕화면 알림도 여기서 정해요.'],
    ['새 기능', '잠깐 조용히: 30분, 1시간, 4시간 동안 소리와 팝업 없이 기록만 남겨요.'],
    ['새 기능', '최근 울린 알림 기록이 남고, 못 본 알림이 있으면 위쪽 알림 버튼에 빨간 점이 떠요.'],
    ['새 기능', '날짜로 이동: Ctrl+K에서 "날짜로 이동"을 찾아 그날 봉으로 바로 가요.'],
    ['바뀜', '오른쪽 창 경계를 두 번 누르면 처음 너비로 돌아가요.'],
    ['바뀜', '차트가 더 빨리 떠요. 페이지가 열리자마자 봉부터 받고, 자주 쓰는 다른 분봉은 미리 받아 둬서 바꿀 때 바로 보여요.'] ] },
  { d:'2026-12-02', t:'지표 19개와 보는 법 안내', items:[
    ['새 기능', 'ICT·스마트머니 지표 6개: 시장 구조(BOS·CHoCH), 공정가치 갭, 오더블록, 유동성·스윕, 세션·킬존, 전일·전주 고저.'],
    ['새 기능', '단타용 4개: VWAP 밴드, 시가 범위 돌파, 상대 거래량, 단타 신호.'],
    ['새 기능', '트레이딩뷰 커뮤니티 인기 지표 9개: UT 봇, 하프트렌드, SSL 채널, 샹들리에 엑시트, 레인지 필터, 헐 스위트, 알파트렌드, 스퀴즈 모멘텀, 웨이브트렌드.'],
    ['새 기능', '보는 법: 지표 이름 옆 ? 를 누르면 색과 선의 뜻, 신호 읽는 법, 맞는 분봉이 나와요.'],
    ['새 기능', '신호가 있는 지표는 백테스트 전략으로도 들어가서 내 차트 봉으로 바로 시험해 볼 수 있어요.'],
    ['새 기능', '1R을 금액으로: 계좌와 한 번에 잃을 %를 넣으면 손절·익절 도구에 "-1R = -$50"처럼 돈으로 보여요. Ctrl+K에서 "위험 설정"을 찾으세요.'] ] },
  { d:'2026-12-02', t:'새 화면과 편의 기능', items:[
    ['새 기능', '무엇이든 찾기: Ctrl+K를 누르면 기능, 종목, 지표, 설정을 한 곳에서 찾아 바로 실행해요.'],
    ['새 기능', '버튼에 마우스를 올리면 무슨 기능인지와 단축키가 바로 나와요.'],
    ['새 기능', '업데이트 내역 칸이 생겼어요. 아래 상태줄의 "업데이트"를 누르면 열려요.'],
    ['바뀜', '화면을 새로 정리했어요. 위쪽을 한 줄로 줄이고, 칸마다 살짝 띄워 구분선을 없앴어요. 글씨체는 그대로예요.'],
    ['바뀜', '오른쪽 줄은 아이콘만 보이고, 마우스를 올리면 이름이 나와요.'],
    ['바뀜', '차트 탭 줄은 탭이 2개 이상일 때만 보여요. 위쪽 "+ 탭"으로 담아요.'] ] },
  { d:'2026-12-02', t:'빠르게 뜨고, 끊겨도 버티게', items:[
    ['새 기능', '봉을 기기에 저장해 두었다가 다시 열 때 바로 보여 주고, 빠진 만큼만 받아와요.'],
    ['새 기능', '아래 상태줄에 연결 상태가 보여요. 누르면 어느 데이터가 느린지 나와요.'],
    ['새 기능', '손절·익절 도구: 손절, 목표, 진입가에 예전에 닿았던 봉까지 점선과 "N봉 전"을 보여 줘요.'],
    ['바뀜', '사이트 파일을 나눠 받고 브라우저에 저장해서 두 번째 방문부터 더 빨리 떠요.'] ] },
  { d:'2026-12-01', t:'지표 창 개편', items:[
    ['새 기능', '지표 창을 새로 만들었어요. 뜻으로 검색하고(예: 청산), 미리 보고, 묶음으로 한 번에 켜요.'],
    ['새 기능', '피보나치 확장 도구, 내 목록 정렬, 아이콘 크기 조절.'],
    ['바뀜', '스캘핑과 뉴스 화면을 오른쪽 줄로 옮겼어요.'],
    ['고침', '실시간 연결이 끊겼을 때 더 빨리 다시 붙어요.'],
    ['고침', '주식·원자재 목록이 "불러오는 중"에서 멈추던 문제.'] ] },
  { d:'2026-11-29', t:'알림과 요약', items:[
    ['새 기능', '지표 묶음 저장, 여러 분봉 요약, 파일 백업, 아침 브리핑.'],
    ['새 기능', '추세선과 지표(VWT, 슈퍼트렌드, RSI) 알림, 데이터 지연 표시.'],
    ['바뀜', '체결마다 마지막 봉을 바로 고쳐 그려서 움직임이 더 부드러워요.'] ] },
  { d:'2026-11-27', t:'매매 일지와 백테스트', items:[
    ['새 기능', '매매 일지: 포지션 도구에서 바로 기록하고, 승률과 R, 실수 태그로 돌아봐요.'],
    ['새 기능', '간단 백테스트, 경제 일정, 호가 벽 표시, 새 그리기 도구들.'] ] },
  { d:'2026-11-26', t:'처음 연 날', items:[
    ['새 기능', '코인·주식·원자재 차트, 종목 찾기, 분할 화면, 텔레그램 알림, 휴대폰 화면.'] ] }
];

;
/* js/netcheck.js */
/* 접속 점검: 사이트를 열 때마다(그리고 오래 쉬었다 돌아오거나 인터넷이 다시 붙으면) 시세·서버 연결을 하나씩 확인해서,
   안 되는 게 있으면 왼쪽 아래 카드로 바로 알려 줘요. 아래 상태줄을 누르면 언제든 다시 볼 수 있어요.
   상태: 0 정상 · 1 주의 · 2 안 됨 · -1 안 씀 */
(() => {
const { esc, store, EP } = LC;
const hm = t => { const d = new Date(t); return `${LC.pad(d.getHours())}:${LC.pad(d.getMinutes())}` };
const wait = ms => new Promise(r => setTimeout(r, ms));
const timed = async f => { const t0 = performance.now(), r = await f(); return { r, ms: Math.round(performance.now() - t0) } };
const BAN_HINT = '요청이 너무 많아서 바이낸스가 잠깐 막았어요. 그동안 차트는 바이비트 봉으로, 목록은 실시간 연결로 채워요. 우호 탭을 여러 개 열어 두었다면 하나만 남겨 주세요.';
const skew = {};
/* 다른 우호 탭 수: 같은 인터넷 주소라서 바이낸스 요청 한도를 나눠 써요 */
const me = Math.random().toString(36).slice(2); let tabBC = null, seen = new Map();
try{ tabBC = new BroadcastChannel('lcx-tabs'); tabBC.onmessage = e => { const d = e.data || {}; if(d.q === 'ping' && d.id !== me) tabBC.postMessage({ q:'pong', id:me, to:d.id }); else if(d.q === 'pong' && d.to === me) seen.set(d.id, 1) } }catch(e){}
const countTabs = async () => { if(!tabBC) return 1; seen = new Map(); tabBC.postMessage({ q:'ping', id:me }); await wait(450); return 1 + seen.size };
let lastTick = 0;
async function restCheck(host, url){
  const blocked = cu => ({ st:2, txt:`${hm(cu)}까지 막힘`, hint:BAN_HINT });
  let cu = LC.netCool(host); if(cu) return blocked(cu);
  try{ const a = Date.now(), { r, ms } = await timed(() => LC.getJSON(url, 6000, 1)), b = Date.now(); if(r && r.serverTime) skew[host] = r.serverTime - (a + b) / 2;
    return ms > 2500 ? { st:1, txt:`${ms}ms (느려요)`, hint:'응답이 느려서 차트가 늦게 뜰 수 있어요.' } : { st:0, txt:`${ms}ms` } }
  catch(e){ cu = LC.netCool(host); if(cu) return blocked(cu);
    return { st:2, txt:'응답 없음', hint:'바이낸스에 닿지 않아요. 인터넷이나 바이낸스 상태를 확인해 주세요. 그동안 차트는 바이비트 봉으로 보여 드려요.' } } }
async function liveCheck(){
  const V = () => ((LC.app && LC.app.views) || []).filter(v => v.market !== 'hl' && v._conn);
  for(let i = 0; i < 10 && !V().some(v => v._conn.ok) && Date.now() - lastTick > 5000; i++) await wait(800);
  const ok = V().some(v => v._conn.ok && v._conn.via !== 'bybit'), bk = V().some(v => v._conn.ok && v._conn.via === 'bybit'), tk = Date.now() - lastTick < 5000;
  if(ok) return { st:0, txt:'들어오는 중' + (tk ? ' · 목록도' : '') };
  if(bk) return { st:1, txt:'예비(바이비트)로 받는 중', hint:'바이낸스 실시간 연결이 끊겨서 바이비트 시세로 이어 보여 드려요. 다시 붙으면 저절로 돌아가요.' };
  if(tk) return { st:0, txt:'목록 시세 들어오는 중' };
  return { st:2, txt:'안 들어와요', hint:'실시간 연결(웹소켓)이 안 돼요. 회사·학교 인터넷이면 막혀 있을 수 있어요. 차트는 15초마다 새로 받아 와요.' } }
async function srvCheck(){ const S = LC.srv; if(!S || !S.on) return { st:-1, txt:'설정 안 함' };
  try{ const { r, ms } = await timed(() => S.check()), need = S.need || '1.5';
    if((parseFloat(r.v) || 0) < parseFloat(need)) return { st:1, txt:`v${r.v || '?'} · 새 코드는 v${need}`, hint:'Cloudflare에 새 서버 코드를 붙여 넣으면 새 기능이 다 켜져요.', act:['내 서버 열기', () => S.open()] };
    return { st:0, txt:`v${r.v} · ${ms}ms` } }
  catch(e){ return { st:2, txt:'응답 없음', hint:'서버 주소가 바뀌었거나 Cloudflare 쪽이 멈췄을 수 있어요. 뉴스 번역·텔레그램·동기화만 멈춰요.', act:['내 서버 열기', () => S.open()] } } }
function clockCheck(){ const s = skew['fapi.binance.com'] ?? skew['api.binance.com']; if(s == null) return { st:-1, txt:'확인 못 함 (바이낸스 응답 필요)' };
  const a = Math.abs(s); return a > 2000 ? { st:1, txt:`${(a / 1000).toFixed(1)}초 ${s > 0 ? '느려요' : '빨라요'}`, hint:'봉 마감 시계와 알림 시각이 어긋날 수 있어요. 윈도우 설정 → 시간 및 언어 → 지금 동기화를 눌러 주세요.' } : { st:0, txt:`${Math.round(a)}ms 차이` } }
const CHECKS = [
  ['net', '인터넷', async () => navigator.onLine === false ? { st:2, txt:'끊겼어요', hint:'와이파이나 랜선을 확인해 주세요. 다시 붙으면 저절로 다시 점검해요.' } : { st:0, txt:'연결됨' }],
  ['bnf', '바이낸스 선물 (봉·목록)', () => restCheck('fapi.binance.com', `${EP.futures.rest}/time`)],
  ['bns', '바이낸스 현물', () => restCheck('api.binance.com', `${EP.spot.rest}/time`)],
  ['live', '실시간 시세', liveCheck],
  ['bybit', '바이비트 (막혔을 때 예비)', async () => { try{ const { ms } = await timed(() => LC.getJSON('https://api.bybit.com/v5/market/time', 6000)); return { st: ms > 2500 ? 1 : 0, txt:`${ms}ms` } }
    catch(e){ return { st:1, txt:'안 돼요', hint:'바이낸스가 막혔을 때만 쓰는 예비 자료라서 지금은 괜찮아요.' } } }],
  ['hl', '하이퍼리퀴드 (고래·주식)', async () => { try{ const { ms } = await timed(async () => { const r = await LC.fetchT('https://api.hyperliquid.xyz/info', { method:'POST', headers:{ 'content-type':'application/json' }, body:'{"type":"perpDexs"}' }, 6000); if(!r.ok) throw new Error(r.status) }); return { st: ms > 2500 ? 1 : 0, txt:`${ms}ms` } }
    catch(e){ return { st:1, txt:'안 돼요', hint:'고래 포지션과 주식·원자재 시세만 비어 보여요. 코인 차트는 괜찮아요.' } } }],
  ['srv', '내 서버 (번역·텔레그램·동기화)', srvCheck],
  ['rl', '바이낸스 요청 사용량 (1분)', async () => { const u = LC.netUsed ? LC.netUsed('fapi.binance.com') : 0; return u > 1400 ? { st:1, txt:`${u} / 2400`, hint:'여러 탭이나 스캐너가 한꺼번에 받고 있어요. 넘치지 않게 저절로 차례를 기다려요.' } : { st:0, txt:`${u} / 2400` } }],
  ['tabs', '열린 우호 탭', async () => { const n = await countTabs(); return n >= 3 ? { st:1, txt:`${n}개`, hint:'탭마다 바이낸스에 따로 요청해서 한도를 나눠 써요. 안 보는 탭은 닫아 두면 막힐 일이 줄어요.' } : { st:0, txt:`${n}개` } }],
  ['store', '저장 공간', async () => { let n = 0; try{ for(let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); n += (k.length + (localStorage.getItem(k) || '').length) * 2 } }catch(e){}
    const mb = n / 1048576; return mb > 4.2 ? { st:1, txt:`${mb.toFixed(1)}MB / 약 5MB`, hint:'거의 찼어요. 안 쓰는 작도나 일지 그림을 지우면 저장이 안 되는 일을 막을 수 있어요.' } : { st:0, txt:`${mb.toFixed(1)}MB / 약 5MB` } }],
  ['clock', '컴퓨터 시계', async () => clockCheck()]
];
/* 열 때마다 카드를 띄울 만한 주의: 서버 버전, 시계, 탭 수 */
const LOUD = new Set(['srv', 'clock', 'tabs', 'live']);
const NC = LC.netCheck = {
  res: {}, at: 0, busy: null, shownSig: '',
  run(why = 'open'){
    if(this.busy) return this.busy;
    this.busy = (async () => { const res = {};
      await Promise.all(CHECKS.filter(c => c[0] !== 'clock').map(async ([k, , f]) => { try{ res[k] = await f() }catch(e){ res[k] = { st:2, txt:'점검하다 멈췄어요' } } }));
      try{ res.clock = clockCheck() }catch(e){ res.clock = { st:-1, txt:'확인 못 함' } }
      this.res = res; this.at = Date.now(); this.busy = null; LC.bus && LC.bus.emit('netCheck', res); this.show(why); return res })();
    return this.busy },
  list(st){ return CHECKS.filter(([k]) => this.res[k] && this.res[k].st === st) },
  bad(){ return this.list(2) },
  show(why){
    const bad = this.bad(), loud = this.list(1).filter(([k]) => LOUD.has(k)), rows = [...bad, ...loud];
    if(!rows.length){ this.hide(); if(why === 'open' && store.get('ncOkToast', true)) LC.toast(`접속 점검: ${CHECKS.filter(([k]) => this.res[k] && this.res[k].st === 0).length}곳 모두 정상이에요`, '', 2600); this.shownSig = ''; return }
    if(why !== 'manual' && store.get('ncCard', true) === false) return;
    const sig = rows.map(([k]) => k + ':' + this.res[k].txt).join('|'); if(why !== 'manual' && sig === this.shownSig && document.getElementById('ncCard')) return; this.shownSig = sig;
    this.hide(); const el = document.createElement('div'); el.id = 'ncCard'; el.className = 'nc-card' + (bad.length ? ' bad' : '');
    el.innerHTML = `<div class="nc-h"><b>접속 점검</b><span>${bad.length ? `안 되는 곳 ${bad.length}` : `살펴볼 것 ${rows.length}`}</span><button class="nc-x" title="닫기" aria-label="닫기">×</button></div>
      <div class="nc-l">${rows.map(([k, nm]) => this.row(k, nm)).join('')}</div>
      <div class="nc-f"><button class="btn sm" data-a="more">전체 점검표</button><button class="btn sm ghost" data-a="again">다시 점검</button></div>`;
    (document.querySelector('.main') || document.body).appendChild(el); this.bind(el);
    el.querySelector('.nc-x').onclick = () => this.hide();
    el.querySelector('[data-a="more"]').onclick = () => { this.hide(); const h = document.getElementById('hStat'); h && h.click() } },
  hide(){ const el = document.getElementById('ncCard'); el && el.remove() },
  row(k, nm){ const r = this.res[k] || { st:-1, txt:'점검 전' };
    return `<div class="nc-r nc-s${r.st < 0 ? 'x' : r.st}" data-k="${k}"><i></i><div class="nc-t"><b>${esc(nm)}</b><span>${esc(r.txt)}</span>${r.st > 0 && r.hint ? `<small>${esc(r.hint)}</small>` : ''}${r.act ? `<button class="btn sm ghost" data-act="${k}">${esc(r.act[0])}</button>` : ''}</div></div>` },
  /* 연결 상태 창 맨 위에 넣는 전체 점검표 */
  html(){ const t = this.at ? `${hm(this.at)} 점검` : '아직 점검 전';
    return `<div class="nc-box"><div class="nc-bh"><b>접속 점검</b><span class="dim">${t} · 열 때마다 저절로 해요</span><button class="btn sm ghost" data-a="again">다시 점검</button></div>
      <div class="nc-l">${CHECKS.map(([k, nm]) => this.row(k, nm)).join('')}</div>
      <label class="nc-opt"><input type="checkbox" data-a="card" ${store.get('ncCard', true) !== false ? 'checked' : ''}> 안 되는 곳이 있으면 왼쪽 아래 카드로 알려 주기</label>
      <label class="nc-opt"><input type="checkbox" data-a="okToast" ${store.get('ncOkToast', true) ? 'checked' : ''}> 모두 정상일 때도 잠깐 알려 주기</label></div>` },
  bind(root){
    root.querySelectorAll('[data-act]').forEach(b => b.onclick = () => { const r = this.res[b.dataset.act]; r && r.act && r.act[1]() });
    root.querySelectorAll('[data-a="again"]').forEach(b => b.onclick = async () => { b.disabled = true; b.textContent = '점검 중…'; await this.run('manual');
      const box = root.querySelector('.nc-box'); if(box){ box.outerHTML = this.html(); this.bind(root) } else if(root.isConnected){ b.disabled = false; b.textContent = '다시 점검' } });
    const ok = root.querySelector('[data-a="okToast"]'); if(ok) ok.onchange = () => store.set('ncOkToast', ok.checked);
    const cd = root.querySelector('[data-a="card"]'); if(cd) cd.onchange = () => store.set('ncCard', cd.checked) }
};
/* 언제 점검하나: 열고 2.5초 뒤, 인터넷이 다시 붙을 때, 10분 넘게 다른 데 있다 돌아올 때, 바이낸스가 막거나 풀릴 때 */
window.addEventListener('DOMContentLoaded', () => {
  LC.bus && LC.bus.on('tickers', () => { lastTick = Date.now() });
  LC.bus && LC.bus.on('netCool', ({ until }) => { setTimeout(() => NC.run('cool'), 300); clearTimeout(NC._endT); NC._endT = setTimeout(() => NC.run('cool-end'), Math.max(5000, until - Date.now() + 4000)) });
  setTimeout(() => NC.run('open'), 2500);
  window.addEventListener('online', () => setTimeout(() => NC.run('online'), 1500));
  window.addEventListener('offline', () => NC.run('offline'));
  let hidAt = 0; document.addEventListener('visibilitychange', () => { if(document.hidden){ hidAt = Date.now(); return } if(hidAt && Date.now() - hidAt > 10 * 6e4) NC.run('wake') });
});
})();

;
/* js/app.js */
/* 화면 전체: 헤더, 작도 도구 막대, 차트 칸 배치, 오른쪽 창 */
(() => {
const { $, esc, store } = LC;
const TOOLS = [
  ['cross','십자선 (Esc)','<path d="M12 3v18M3 12h18"/>'],
  ['trend','추세선 (Alt+T)','<path d="M4 19L20 5"/><circle cx="4" cy="19" r="1.6"/><circle cx="20" cy="5" r="1.6"/>'],
  ['ray','반직선','<path d="M4 18L21 6"/><circle cx="4" cy="18" r="1.6"/>'],
  ['ext','연장선','<path d="M2 20L22 4"/>'],
  ['hline','수평선 (Alt+H)','<path d="M2 12h20"/><circle cx="12" cy="12" r="1.6"/>'],
  ['hray','수평 반직선','<path d="M8 12h14"/><circle cx="8" cy="12" r="1.6"/>'],
  ['vline','수직선 (Alt+V)','<path d="M12 2v20"/>'],
  ['arrow','화살표','<path d="M4 20L19 5"/><path d="M11 5h8v8"/>'],
  ['channel','평행 채널 (점 두 개로 선, 세 번째로 폭)','<path d="M3 14L15 4M9 20L21 10"/><circle cx="3" cy="14" r="1.4"/><circle cx="21" cy="10" r="1.4"/>'],
  ['xabcd','XABCD 패턴 (다섯 점을 차례로)','<path d="M3 18l5-11 4 7 5-10 4 12"/>'],
  ['prange','가격 범위','<path d="M12 5v14M8.5 8.5L12 5l3.5 3.5M8.5 15.5L12 19l3.5-3.5M5 4h14M5 20h14"/>'],
  ['ellipse','원','<ellipse cx="12" cy="12" rx="8.5" ry="6.5"/>'],
  ['zoom','확대 (끌어서 고른 구간을 크게)','<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21M10.5 7.5v6M7.5 10.5h6"/>'],
  ['rect','사각형','<rect x="4" y="6" width="16" height="12" rx="1"/>'],
  ['fib','피보나치 되돌림 (Alt+F)','<path d="M3 5h18M3 9.5h18M3 14h18M3 19h18"/>'],
  ['fibext','피보나치 확장 (A → B → C 세 점을 차례로)','<path d="M3 20l5-9 4 5"/><path d="M12 6h9M12 10h9M12 14h9" stroke-dasharray="2 2"/><path d="M14 3h7"/>'],
  ['pos','롱/숏 포지션 (진입 → 손절 순서로 클릭)','<rect x="5" y="4" width="14" height="8" fill="rgba(91,156,246,.35)"/><rect x="5" y="12" width="14" height="7" fill="rgba(240,97,109,.35)"/>'],
  ['measure','재기 (가격·% ·봉 수)','<path d="M3 17L17 3l4 4L7 21z"/><path d="M7.5 12.5l2 2M10.5 9.5l2 2M13.5 6.5l2 2"/>'],
  ['text','글자','<path d="M5 6h14M12 6v13"/>'],
  ['alert','가격 알림선 (Alt+A)','<path d="M6 16V11a6 6 0 0112 0v5l2 2H4zM10 20a2 2 0 004 0"/>']
];
const EXTRA = [
  ['magnet','자석 (봉의 시가·고가·저가·종가에 붙임)','<path d="M6 4v8a6 6 0 0012 0V4h-4v8a2 2 0 01-4 0V4z"/>'],
  ['keepTool','그리기 유지 (도구가 계속 선택돼 있음)','<path d="M5 19l4-1 10-10-3-3L6 15z"/><path d="M14 5l3 3"/>'],
  ['drawLocked','모든 작도 잠그기','<rect x="5" y="11" width="14" height="9" rx="1"/><path d="M8 11V8a4 4 0 018 0v3"/>'],
  ['drawHidden','모든 작도 숨기기','<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'],
  ['hideInd','지표 모두 숨기기','<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><path d="M7.5 13l2.5-3 3 3.5 3-4"/>'],
  ['objList','작도 목록 (숨기기·잠그기·지우기·되돌리기)','<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 9h8M8 13h8M8 17h5"/>', 1]
];
const EXTRA2 = [
  ['memo','종목 메모','<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 12h7M9 16h5"/>', 1],
  ['clear','지우개 (누른 작도 지우기 · 오른쪽 클릭: 모두 지우기)','<path d="M15.5 4.5l4 4L10 18H6l-2-2z"/><path d="M10.5 9.5l4 4M6 18h14"/>', 1]
];
const CHART_TYPES = [['candle','캔들'],['hollow','속 빈 캔들'],['ha','하이킨 아시'],['bar','바'],['line','라인'],['area','영역']];
const LAYOUTS = [['1','1칸'],['2h','좌우 2칸'],['2v','위아래 2칸'],['4','4칸']];
const DEFAULT_SYMS = ['BTCUSDT','ETHUSDT','SOLUSDT','XRPUSDT'];
const RANGES = [['1일','1m'],['5일','5m'],['1개월','30m'],['3개월','1h'],['1년','1d'],['전체','1w']];
const RAIL = {
  list:['목록','<path d="M4 6h16M4 12h16M4 18h16"/>'],
  flow:['체결','<path d="M4 18l5-6 4 3 7-9"/><path d="M15 6h5v5"/>'],
  book:['호가','<path d="M4 5h9M4 9h12M4 13h7M4 17h14M4 21h5"/>'],
  move:['급변','<path d="M12 3l4 6h-3v6h-2V9H8zM5 21h14"/>'],
  journal:['일지','<path d="M6 3h11a1 1 0 011 1v16a1 1 0 01-1 1H6z"/><path d="M6 3a2 2 0 00-2 2v14a2 2 0 002 2"/><path d="M9 8h6M9 12h6M9 16h3"/>'],
  paper:['매매','<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M8 15l3-3 2 2 4-4"/>'],
  pf:['자산','<circle cx="12" cy="12" r="8"/><path d="M12 4v8l6 4"/>'],
  whale:['고래', null],
  ind:['지표','<path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/>'],
  tb:['돌파', null],
  fs:['페이드', null],
  ews:['타점', null],
  arb:['차익','<path d="M7 7h11l-3-3M17 17H6l3 3"/>'],
  news:['뉴스','<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 9h8M8 13h8M8 17h5"/>'],
  x:['X','<path d="M5 4l14 16M19 4L5 20"/>']
};
const ORDER = ['list','ind','tb','fs','ews','flow','book','move','journal','arb','news','x','whale','paper','pf'];

const app = LC.app = {
  views: [], active: null, tool: 'cross',
  magnet: store.get('magnet', false), keepTool: false, drawHidden: false, drawLocked: false,
  layout: store.get('layout', '1'), tickers: { futures:{}, spot:{}, hl:{} }, info: { futures:null, spot:null, hl:{} }, panels: LC.panels || [],

  init(){
    this.buildHeader(); this.buildTools(); this.buildMobileDraw();
    document.documentElement.dataset.theme = this.theme = store.get('theme', 'dark'); document.documentElement.dataset.ic = store.get('iconSize', 'l');
    const saved = store.get('views', null);
    const cfgs = saved && saved.length ? saved : [{ sym:store.get('sym','BTCUSDT'), market:store.get('market','futures'), tf:store.get('tf','1m') }];
    /* 주소로 차트 열기: ?s=BTCUSDT&m=futures · ?s=xyz:TSLA&m=hl (텔레그램 알림의 "차트 열기") */
    const Q = new URLSearchParams(location.search), qs = Q.get('s'), qm = ['futures','spot','hl'].includes(Q.get('m')) ? Q.get('m') : (qs && qs.includes(':') ? 'hl' : 'futures');
    if(qs && /^[A-Za-z0-9]{1,12}:?[A-Za-z0-9]{1,24}$/.test(qs)){ const qt = Q.get('t'); cfgs[0] = { ...cfgs[0], sym:qs, market:qm, ...(qt && LC.TF.some(x => x[0] === qt) ? { tf:qt } : {}) }; history.replaceState(null, '', location.pathname + location.hash) }
    this.applyLayout(this.layout, cfgs);
    this.buildAside(); this.buildPhone();
    { const qp = Q.get('panel'); if(qp && this.panels.some(p => p.id === qp)){ setTimeout(() => { if(this.isPhone) return this.mPanel(qp); this.toggleAside && this.asideHidden && this.toggleAside(false); this.showPanel(qp) }, 300); history.replaceState(null, '', location.pathname + location.hash) } }
    this.loadInfo('futures'); this.loadInfo('spot'); this.watchWake(); LC.brief && LC.brief.auto();
    setInterval(() => { this.views.forEach(v => v.tick()); this.updateHeader(); this.updateFunding() }, 1000);
    document.addEventListener('keydown', e => this.onKey(e));
    this.chartFocus = true; document.addEventListener('pointerdown', e => { this.chartFocus = !!(e.target && e.target.closest && e.target.closest('.cv')) }, true);
    if('Notification' in window && Notification.permission === 'default') document.addEventListener('click', () => { try{ Notification.requestPermission() }catch(e){} }, {once:true});
  },
  save(){ store.set('views', this.views.map(v => v.cfg())); store.set('layout', this.layout) },
  get v(){ return this.active },

  /* 칸 배치 */
  applyLayout(lay, cfgs){
    this.layout = lay; const n = lay === '1' ? 1 : lay === '4' ? 4 : 2;
    const host = $('views'); host.className = 'views l' + lay;
    cfgs = cfgs || this.views.map(v => v.cfg());
    while(this.views.length > n){ const v = this.views.pop(); v.destroy() }
    for(let i = 0; i < n; i++){
      if(this.views[i]) continue;
      const v0 = this.views[0]; const base = cfgs[i] || { sym: DEFAULT_SYMS.find(x => !this.views.some(v => v.sym === x)) || DEFAULT_SYMS[i], market: v0 ? v0.market : 'futures', tf: v0 ? v0.tf : '1m' };
      this.views.push(new LC.ChartView(this, host, base));
    }
    if(!this.views.includes(this.active)) this.setActive(this.views[0]);
    if(this.theme) this.setTheme(this.theme);
    host.classList.toggle('multi', n > 1); $('btnSync').hidden = n < 2; $('btnSymLink').hidden = n < 2;
    $('laySel').value = lay; this.save();
  },
  /* 분할 화면 연동: 십자선 시간, 보이는 시간 범위 */
  syncCross(src, p){
    if(!this.syncOn || this.views.length < 2 || this.syncing) return; this.syncing = true;
    try{ this.views.forEach(v => { if(v === src) return;
      if(!p.time || !p.point){ v.chart.clearCrosshairPosition(); return }
      const t = p.time, c = v.shown; if(!c.length) return; let lo = 0, hi = c.length - 1;
      while(lo < hi){ const m = (lo + hi + 1) >> 1; if(c[m].time <= t) lo = m; else hi = m - 1 }
      const b = c[lo]; if(b.time > t) return; v.chart.setCrosshairPosition(b.close, b.time, v.series) }) }catch(e){}
    this.syncing = false },
  syncRange(src, r){
    if(!this.syncOn || this.views.length < 2 || !r || this.syncingR || src !== this.active) return; this.syncingR = true;
    /* 같은 분봉끼리는 보이는 기간을 통째로 맞추고, 분봉이 다르면 확대 정도는 그대로 두고 오른쪽 끝 시각만 맞춰요.
       (예전에는 12시간봉의 두 달치 기간을 15분봉 칸에 그대로 넣어서 봉이 점처럼 작아졌어요) */
    try{ this.views.forEach(v => { if(v === src || !v.shown.length) return; const ts = v.chart.timeScale();
        if(v.tf === src.tf) return ts.setVisibleRange(r);
        const c = v.shown, cur = ts.getVisibleLogicalRange(); if(!cur || r.to < c[0].time) return; const sl = src.shown[src.shown.length - 1];
        if(sl && r.to >= sl.time) return ts.scrollToRealTime();   /* 기준 칸이 지금 봉을 보고 있으면 이쪽도 지금 봉으로 */
        let lo = 0, hi = c.length - 1; while(lo < hi){ const m = (lo + hi + 1) >> 1; if(c[m].time <= r.to) lo = m; else hi = m - 1 }
        const w = cur.to - cur.from; ts.setVisibleLogicalRange({ from: lo - w, to: lo }) }) }catch(e){}
    setTimeout(() => this.syncingR = false, 0) },
  setActive(v){
    if(this.active === v) return;
    this.active = v; this.views.forEach(o => o.box.classList.toggle('active', o === v));
    this.syncHeader(); if(this.asideReady) this.panels.forEach(p => p.onSymbol && p.onSymbol(v));
  },
  onViewLoaded(v){ if(v === this.active && this.asideReady){ this.syncHeader(); this.panels.forEach(p => p.onSymbol && p.onSymbol(v)) } this.loadFunding(); LC.paper && LC.paper.lines(); if(v === this.active && LC.walls) setTimeout(() => LC.walls.poll(), 300) },
  openSymbol(sym, market){
    const v = this.active; if(!v) return;
    if(market && market !== v.market) v.market = market;
    if(this.symLink && this.views.length > 1) this.views.forEach(o => { if(o === v) return; if(market) o.market = market; if(o.sym !== sym) o.set(sym) });
    v.set(sym); this.syncHeader(); this.panels.forEach(p => p.onSymbol && p.onSymbol(v));
    /* 휴대폰: 목록·스캐너 같은 창에서 종목을 고르면 바로 차트 화면으로 돌아가요 */
    if(this.isPhone && this.mPn) this.mPanel(false);
  },
  setConn(v, ok, via){ v._conn = { ok, via: ok ? via || '' : '' }; if(v === this.active){ const bk = ok && via === 'bybit'; $('dot').classList.toggle('ok', ok && !bk); $('dot').classList.toggle('bk', bk); $('connTxt').textContent = bk ? '예비' : ok ? '' : '재연결'; $('connTxt').parentNode.title = bk ? '바이낸스 연결이 끊겨 바이비트 시세로 잠시 이어 그리는 중이에요 (값이 조금 다를 수 있어요)' : ok ? '실시간 연결됨' : '연결이 끊겨 다시 잇는 중이에요' } },
  hint(t){ const h = $('hint'); h.textContent = t; h.classList.toggle('show', !!t) },

  applyInfo(m, map){ this.info[m] = map; this.views.forEach(v => { if(v.market === m){ const p = this.precOf(v.sym, m); if(p != null && p !== v.prec){ v.prec = p; v.applyPrec() } } }); if(LC.bus) LC.bus.emit('info', m) },
  /* 거래소 종목 정보 (가격 소수점) */
  async loadInfo(m){
    /* 하루 안에 받아 둔 게 있으면 그걸 써요 (현물 원본은 17MB가 넘어서 필요한 것만 받아요) */
    try{ const c = await LC.idb.get('info_' + m); if(c && c.map && Date.now() - c.t < 864e5){ this.applyInfo(m, c.map); if(Date.now() - c.t < 6 * 36e5) return } }catch(e){}   /* 6시간 지났으면 쓰면서 뒤에서 새로 받아요 */
    try{ const d = await LC.getJSON(`${LC.EP[m].rest}/exchangeInfo${m === 'spot' ? '?permissions=SPOT&symbolStatus=TRADING&showPermissionSets=false' : ''}`, 20000); const map = {};
      d.symbols.forEach(s => { if(m === 'futures' && (!/PERPETUAL$/.test(s.contractType) || s.status !== 'TRADING')) return; if(m === 'spot' && s.status !== 'TRADING') return;
        const f = (s.filters||[]).find(x => x.filterType === 'PRICE_FILTER'); const ts = f ? f.tickSize : '0.01';
        map[s.symbol] = { prec: Math.max(0, (ts.replace(/0+$/,'').split('.')[1]||'').length), base:s.baseAsset, ut:s.underlyingType || 'COIN' } });
      LC.idb.set('info_' + m, { t: Date.now(), map }).catch(() => {}); this.applyInfo(m, map);
    }catch(e){}
  },
  precOf(sym, m){ const i = this.info[m] && this.info[m][sym]; return i ? i.prec : null },

  tfPick(){ const fav = store.get('tfFav', ['1m','5m','15m','1h','4h','1d']);
    LC.modal('위에 보일 시간 단위', `<div class="tfp">${LC.TF.map(([k,n]) => `<label><input type="checkbox" value="${k}" ${fav.includes(k) ? 'checked' : ''}> ${n}</label>`).join('')}</div>`, mb => {
      mb.onchange = () => { store.set('tfFav', [...mb.querySelectorAll('input:checked')].map(i => i.value)); this.drawTfs() } }) },
  /* 헤더 */
  buildHeader(){
    /* 시간 단위: 자주 쓰는 것만 보이고 나머지는 ▾ 안에 */
    this.drawTfs = () => { const fav = store.get('tfFav', ['1m','5m','15m','1h','4h','1d']), cur = this.v && this.v.tf;
      const show = LC.TF.filter(([k]) => fav.includes(k) || k === cur);
      $('tfs').innerHTML = show.map(([k,n]) => `<button data-tf="${k}" class="${k === cur ? 'on' : ''}">${n}</button>`).join('') + '<button data-x="more" class="tf-more" title="다른 시간 단위">▾</button>'; this.mTfMarks && this.mTfMarks() };
    this.drawTfs();
    $('tfs').onclick = e => { const b = e.target.closest('button'); if(!b || !this.v) return;
      if(b.dataset.x === 'more'){ const r = b.getBoundingClientRect(), fav = store.get('tfFav', ['1m','5m','15m','1h','4h','1d']);
        return LC.ctxMenu(r.left, r.bottom + 4, [...LC.TF.map(([k,n]) => [(k === this.v.tf ? '✓ ' : '') + n, () => { this.v.setTf(k); this.syncHeader() }, fav.includes(k) ? '위에 보임' : '']), '-', ['위에 보일 단위 고르기…', () => this.tfPick()]]) }
      this.v.setTf(b.dataset.tf); this.syncHeader() };
    $('typeSel').innerHTML = CHART_TYPES.map(([k,n]) => `<option value="${k}">${n}</option>`).join('');
    $('typeSel').onchange = e => this.v && this.v.setType(e.target.value);
    $('laySel').innerHTML = LAYOUTS.map(([k,n]) => `<option value="${k}">${n}</option>`).join('');
    $('laySel').onchange = e => this.applyLayout(e.target.value);
    this.symLink = store.get('symLink', false); $('btnSymLink').classList.toggle('on', this.symLink);
    $('btnSymLink').onclick = () => { this.symLink = !this.symLink; store.set('symLink', this.symLink); $('btnSymLink').classList.toggle('on', this.symLink);
      LC.toast(this.symLink ? '한 칸에서 종목을 바꾸면 다른 칸도 같은 종목으로 바뀌어요 (시간 단위는 칸마다 그대로)' : '칸마다 따로 종목을 골라요', '', 3500); if(this.symLink && this.v) this.openSymbol(this.v.sym, this.v.market) };
    this.syncOn = store.get('syncOn', true); $('btnSync').classList.toggle('on', this.syncOn);
    $('btnSync').onclick = () => { this.syncOn = !this.syncOn; store.set('syncOn', this.syncOn); $('btnSync').classList.toggle('on', this.syncOn); LC.toast(this.syncOn ? '분할 화면 십자선·시간 범위를 같이 움직여요' : '분할 화면 연동을 껐어요') };
    $('mkt').onclick = e => { const b = e.target.closest('button'); if(!b || !this.v || b.dataset.m === this.v.market) return; if(this.v.market === 'hl') return LC.toast('하이퍼리퀴드 종목은 무기한 선물만 있어요');
      const m = b.dataset.m, sym = this.v.sym; this.v.market = m; this.v.set(sym, m); this.syncHeader(); this.panels.forEach(p => p.onMarket && p.onMarket(m)) };
    setInterval(() => { this.v && ($('hMk').innerHTML = LC.session.badge(this.v.sym, this.v.market)); this.views.forEach(v => { const e = v.q('.lg-mk'); if(e) e.innerHTML = LC.session.badge(v.sym, v.market) }) }, 30000);
    $('btnInd').onclick = () => this.indModal();
    $('btnWg').onclick = e => LC.widgets.menu(e.currentTarget);
    $('btnAl').onclick = () => { LC.store.set('alertUnseen', false); window.dispatchEvent(new Event('lc-alert')); LC.srv.alerts() };
    $('btnReplay').onclick = () => this.v && (this.v.replay ? this.v.replayExit() : this.v.replayBegin());
    $('btnLog').onclick = () => { if(!this.v) return; this.v.setLog(!this.v.log); $('btnLog').classList.toggle('on', this.v.log); $('btnPct').classList.remove('on') };
    $('btnPct').onclick = () => { if(!this.v) return; const on = !$('btnPct').classList.contains('on'); this.v.setPercent(on); this.v.log = false; $('btnPct').classList.toggle('on', on); $('btnLog').classList.remove('on') };
    $('btnShot').onclick = () => this.v && this.v.screenshot();
    $('btnSet').onclick = () => LC.chartStyle.modal();
    $('hTemp').onclick = () => LC.market.open('temp');
    $('btnTheme').onclick = () => this.setTheme(this.theme === 'light' ? 'dark' : 'light');
    $('btnFull').onclick = () => { try{ document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen() }catch(e){} };
    $('btnReplay2').onclick = $('btnReplay').onclick;
    $('btnBt').onclick = $('btnBt2').onclick = () => LC.bt && LC.bt.open();

    $('btnSym').onclick = () => this.symSearch();
    $('ranges').innerHTML = RANGES.map(([n,tf]) => `<button data-tf="${tf}" title="${n} 보기 (${tf} 봉)">${n}</button>`).join('');
    $('ranges').onclick = e => { const b = e.target.closest('button'); if(b && this.v){ this.v.setTf(b.dataset.tf); this.syncHeader() } };
    $('tabAdd2').onclick = () => $('ctabAdd').click();
    $('ctabAdd').onclick = () => { const v = this.v; if(!v) return; this.ctabs.push({ sym:v.sym, market:v.market, tf:v.tf }); this.ctabOn = this.ctabs.length - 1; this.saveTabs() };
    $('ctabs').onclick = e => { const t = e.target.closest('.ctab'); if(!t) return; const i = +t.dataset.i;
      if(e.target.closest('.x')){ if(this.ctabs.length < 2) return; this.ctabs.splice(i, 1); if(this.ctabOn >= this.ctabs.length) this.ctabOn = this.ctabs.length - 1; this.saveTabs(); this.goTab(this.ctabOn); return }
      this.goTab(i) };
    setTimeout(() => this.tour(), 1800);
    const clk = () => { $('clock').textContent = new Date().toLocaleTimeString('ko-KR', { timeZone:'Asia/Seoul', hour12:false }) + ' KST' }; clk(); setInterval(clk, 1000);
  },
  /* 위쪽 차트 탭: 종목·시장·봉 묶음을 저장해 두고 눌러서 바꿔요 */
  ctabs: store.get('ctabs', null) || [{ sym:'BTCUSDT', market:'futures', tf:'1m' }], ctabOn: store.get('ctabOn', 0),
  saveTabs(){ store.set('ctabs', this.ctabs); store.set('ctabOn', this.ctabOn); this.renderTabs() },
  renderTabs(){ const ap = document.querySelector('.app'), on = this.ctabs.length > 1; if(ap.classList.contains('tabs-on') !== on){ ap.classList.toggle('tabs-on', on); window.dispatchEvent(new Event('resize')) } $('ctabs').innerHTML = this.ctabs.map((t, i) => `<div class="ctab ${i === this.ctabOn ? 'on' : ''}" data-i="${i}"><b>${esc(LC.assets.base(t.sym))}</b><span class="dim">${t.market === 'futures' ? '선물' : t.market === 'hl' ? 'HL' : '현물'} · ${esc(t.tf)}</span>${this.ctabs.length > 1 ? '<span class="x" title="탭 닫기">✕</span>' : ''}</div>`).join('') },
  goTab(i){ const t = this.ctabs[i], v = this.v; if(!t || !v) return; this.ctabOn = i; this.saveTabs();
    if(v.tf !== t.tf){ v.tf = t.tf; v.inds.forEach(x => v.applyIndStyle(x)); v.renderLegendInds() } this.openSymbol(t.sym, t.market) },
  tabSync(){ const t = this.ctabs[this.ctabOn], v = this.v; if(!t || !v) return; if(t.sym !== v.sym || t.market !== v.market || t.tf !== v.tf){ Object.assign(t, { sym:v.sym, market:v.market, tf:v.tf }); this.saveTabs() } },
  /* 종목 찾기 창 */
  symSearch(){
    const v = this.v; if(!v) return; const A = LC.assets; LC.hlm.start();
    let cat = store.get('srCat', 'all');
    const CATS = [['all','전체'],['coin','코인 선물'],['spot','코인 현물'],['stock','주식·지수'],['cmd','원자재·외환']];
    const html = `<div class="sr-cats" id="srM">${CATS.map(c => `<button data-c="${c[0]}">${c[1]}</button>`).join('')}</div>
      <input class="sr-in" id="srQ" placeholder="종목 이름 (예: BTC, 삼성전자, 금, NVDA)" autocomplete="off"><div class="sr-list" id="srL"></div>`;
    LC.modal('종목 찾기', html, (mb, close) => {
      const q = mb.querySelector('#srQ'), L = mb.querySelector('#srL'); let sel = 0, rows = [];
      const loadSpot = async () => { if(Object.keys(this.tickers.spot || {}).length || this.spotBusy) return; this.spotBusy = true;
        try{ const r = await LC.getJSON(`${LC.EP.spot.rest}/ticker/24hr`); const T = this.tickers.spot = {}; r.forEach(x => { if(x.symbol.endsWith('USDT') && +x.quoteVolume > 0) T[x.symbol] = { c:+x.lastPrice, P:+x.priceChangePercent, q:+x.quoteVolume, h:+x.highPrice, l:+x.lowPrice } }) }catch(e){}
        this.spotBusy = false; if(document.body.contains(L)) draw() };
      const draw = () => { mb.querySelectorAll('#srM button').forEach(b => b.classList.toggle('on', b.dataset.c === cat));
        const k = q.value.trim().toUpperCase(), all = [];
        const push = (m, T) => Object.keys(T || {}).forEach(s => { const g = A.group(s, m), c = m === 'spot' ? 'spot' : g === 'coin' ? 'coin' : (g === 'cmd' || g === 'fx') ? 'cmd' : 'stock';
          if(cat !== 'all' && cat !== c) return; if(cat === 'all' && m === 'spot' && !k) return;
          const base = A.base(s).toUpperCase(), nm = (A.info(s, m)[0] || '').toUpperCase(), key = A.key(s).toUpperCase();
          let sc = 0; if(k){ if(base === k || key === k || nm === k) sc = 3; else if(base.startsWith(k) || nm.startsWith(k) || key.startsWith(k)) sc = 2; else if(base.includes(k) || nm.includes(k) || s.toUpperCase().includes(k)) sc = 1; else return }
          all.push({ s, m, sc, q:(T[s] || {}).q || 0 }) });
        push('futures', this.tickers.futures); push('hl', this.tickers.hl); push('spot', this.tickers.spot);
        rows = all.sort((x, y) => y.sc - x.sc || y.q - x.q).slice(0, 80);
        sel = Math.min(sel, Math.max(0, rows.length - 1));
        L.innerHTML = rows.map((r, i) => { const t = (this.tickers[r.m] || {})[r.s] || {}, [nm] = A.info(r.s, r.m), g = A.group(r.s, r.m);
          const ex = r.m === 'hl' ? LC.hlm.label(r.s) : r.m === 'spot' ? 'BINANCE 현물' : 'BINANCE 무기한';
          return `<div class="sr-row ${i === sel ? 'on' : ''}" data-i="${i}">${A.icon(r.s, r.m, 22)}<div class="sr-nm"><b>${esc(g === 'kr' || g === 'cmd' || g === 'fx' ? nm : A.base(r.s))}</b><small>${esc(g === 'kr' || g === 'cmd' || g === 'fx' ? A.base(r.s) : nm)} · ${ex}</small></div>
          <span class="num">${t.c ? LC.fmtPx(t.c) : '-'}</span><span class="num ${(t.P||0) >= 0 ? 'up' : 'down'}">${t.P != null ? LC.fmtChg(t.P) : ''}</span><span class="num dim">${t.q ? LC.fmtBig(t.q) : ''}</span></div>` }).join('')
          || (k ? '<div class="empty">찾는 종목이 없어요</div>' : LC.skel(8));
        const on = L.querySelector('.sr-row.on'); on && on.scrollIntoView({ block:'nearest' }) };
      const pick = r => { close(); this.openSymbol(r.s, r.m) };
      q.oninput = () => { sel = 0; draw() };
      q.onkeydown = e => { if(e.key === 'ArrowDown'){ sel = Math.min(sel + 1, rows.length - 1); draw(); e.preventDefault() } else if(e.key === 'ArrowUp'){ sel = Math.max(sel - 1, 0); draw(); e.preventDefault() } else if(e.key === 'Enter' && rows[sel]) pick(rows[sel]) };
      L.onclick = e => { const r = e.target.closest('[data-i]'); if(r) pick(rows[+r.dataset.i]) };
      mb.querySelector('#srM').onclick = e => { const b = e.target.closest('button'); if(b){ cat = b.dataset.c; store.set('srCat', cat); sel = 0; if(cat === 'spot') loadSpot(); draw(); q.focus() } };
      if(cat === 'spot') loadSpot();
      const tick = () => { if(!document.body.contains(L)) return LC.bus.h.hlTick = (LC.bus.h.hlTick || []).filter(f => f !== tick); draw() }; LC.bus.on('hlTick', tick);
      draw(); q.focus();
    }, 'mid');
  },
  setTheme(t){
    this.theme = t; store.set('theme', t); document.documentElement.dataset.theme = t;
    const light = t === 'light', grid = light ? 'rgba(0,0,0,.06)' : 'rgba(255,255,255,.045)', border = light ? '#d6dce4' : 'rgba(255,255,255,0.08)';
    LC.chartStyle.applyAll();
  },
  syncHeader(){
    this.syncTools && this.syncTools();
    const v = this.v; if(!v) return;
    $('hSym').textContent = v.market === 'hl' ? (v.sym.split(':')[1] || v.sym) + ' · ' + LC.hlm.label(v.sym) : v.sym + (v.market === 'futures' ? '.P' : '');
    if(v.market === 'hl') LC.hlm.start();
    $('hMk').innerHTML = LC.session.badge(v.sym, v.market);
    this.drawTfs();
    [...$('ranges').children].forEach(b => b.classList.toggle('on', b.dataset.tf === v.tf));
    this.tabSync();
    [...$('mkt').children].forEach(b => b.classList.toggle('on', b.dataset.m === v.market));
    $('typeSel').value = v.type; $('btnLog').classList.toggle('on', v.log);
    $('fundBox').style.display = v.market === 'futures' ? '' : 'none';
    this.updateHeader();
  },
  updateHeader(){
    const v = this.v; if(!v) return;
    const t = (this.tickers[v.market] || {})[v.sym], last = v.last, pr = v.prec;
    if(last && v.loadedSym === v.sym){ const hl = $('hLast'), nv = last.close; if(this._hlv != null && this._hlsym === v.sym && nv !== this._hlv && Date.now() - (this._hlT || 0) > 1000){ this._hlT = Date.now(); hl.classList.remove('fl-up','fl-dn'); void hl.offsetWidth; hl.classList.add(nv > this._hlv ? 'fl-up' : 'fl-dn') } this._hlv = nv; this._hlsym = v.sym; hl.textContent = LC.fmtN(nv, pr); document.title = `${v.sym} ${LC.fmtN(last.close, pr)} · 우호` }
    if(t && v.market === 'hl' && v.loadedSym === v.sym && last){ const d = v.candles.filter(b => b.time >= Date.now()/1000 - 86400); if(d.length){ t.h = Math.max(...d.map(b => b.high)); t.l = Math.min(...d.map(b => b.low)) } }
    if(t){ const cls = t.P >= 0 ? 'up' : 'down'; $('hLast').classList.remove('up','down'); $('hLast').classList.add('last','num',cls); $('hChg').textContent = LC.fmtChg(t.P); $('hChg').className = 'chg num ' + cls;
      $('sHigh').textContent = LC.fmtN(t.h, pr); $('sLow').textContent = LC.fmtN(t.l, pr); $('sVol').textContent = LC.fmtBig(t.q) + ' USDT' }
    this.mSymSync && this.mSymSync();
  },
  async loadFunding(){
    const v = this.v; if(!v || v.market !== 'futures') return;
    try{ const d = await LC.getJSON(`${LC.EP.futures.rest}/premiumIndex?symbol=${v.sym}`); this.fund = { sym:v.sym, rate:+d.lastFundingRate, next:+d.nextFundingTime, mark:+d.markPrice } }catch(e){}
  },
  updateFunding(){
    const f = this.fund, v = this.v; if(!f || !v || f.sym !== v.sym) return;
    const left = f.next - Date.now(); if(left <= 0){ this.fund = null; this.loadFunding(); return }
    $('sFund').innerHTML = `<span class="${f.rate>=0?'up':'down'}">${(f.rate*100).toFixed(4)}%</span> · ${LC.fmtDur(left)}`;
  },

  /* 작도 도구 막대: 트레이딩뷰처럼 묶음별로, 오른쪽 작은 화살표를 누르면 묶음 안 도구가 펼쳐져요 */
  buildTools(){
    const svg = p => `<svg viewBox="0 0 24 24">${p}</svg>`, T = Object.fromEntries(TOOLS.map(t => [t[0], t]));
    const GROUPS = [['cross',['cross']], ['line',['trend','ray','ext','arrow','hline','hray','vline']], ['chan',['channel','fib','fibext','xabcd','prange']],
      ['shape',['rect','ellipse']], ['text',['text']], ['pos',['pos']], ['measure',['measure','zoom']], ['zoomOut',[]], ['alert',['alert']]];
    this.groupPick = store.get('toolPick', {});
    const btn = ([g, list]) => { if(g === 'zoomOut') return `<button data-act="zoomOut" title="축소 (확대 전 화면으로)" aria-label="축소">${svg('<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21M7.5 10.5h6"/>')}</button>`; const k = this.groupPick[g] && list.includes(this.groupPick[g]) ? this.groupPick[g] : list[0], t = T[k];
      return `<div class="tg" data-g="${g}"><button data-tool="${k}" title="${t[1]}" aria-label="${t[1]}">${svg(t[2])}</button>${list.length > 1 ? `<button class="fly" data-fly="${g}" title="더 보기" aria-label="${t[1]} 묶음 펼치기"><svg viewBox="0 0 8 8"><path d="M2 1l3 3-3 3"/></svg></button>` : ''}</div>` };
    const AD_ICON = '<path d="M5 4l5.6 13.4 2-5.4 5.4-2z"/><path d="M17.5 2.5v4M15.5 4.5h4M19.5 14v3M18 15.5h3"/>';
    const draw = () => { $('tools').innerHTML = GROUPS.map(btn).join('')
      + `<button data-act="autoDraw" class="${LC.autoDraw && LC.autoDraw.st ? 'on' : ''}" title="오토 드로잉: 보이는 구간에 추세선·지지·저항·스윕·매물대 등을 대신 그려요 (골라서 넣을 수 있어요)" aria-label="오토 드로잉">${svg(AD_ICON)}</button>`
      + '<span class="tsep"></span>' + EXTRA.map(([k,t,p,act]) => `<button data-${act ? 'act' : 'x'}="${k}" title="${t}" aria-label="${t}">${svg(p)}</button>`).join('')
      + '<span class="tsep"></span>' + EXTRA2.map(([k,t,p]) => `<button data-act="${k}" title="${t}" aria-label="${t}">${svg(p)}</button>`).join(''); this.syncTools() };
    draw();
    $('tools').oncontextmenu = e => { const b = e.target.closest('[data-act="clear"]'); if(!b) return; e.preventDefault(); const r = b.getBoundingClientRect(); this.clearMenu(r.right + 6, r.top) };
    $('tools').onclick = e => { const f = e.target.closest('[data-fly]');
      if(f){ const g = f.dataset.fly, list = GROUPS.find(x => x[0] === g)[1], r = f.closest('.tg').getBoundingClientRect();
        document.querySelectorAll('.tfly').forEach(m => m.remove());
        const m = document.createElement('div'); m.className = 'tfly'; m.style.left = (r.right + 4) + 'px'; m.style.top = r.top + 'px';
        m.innerHTML = list.map(k => `<button data-k="${k}" class="${k === this.tool ? 'on' : ''}">${svg(T[k][2])}<span>${T[k][1]}</span></button>`).join('');
        document.body.appendChild(m);
        const off = ev => { if(!m.contains(ev.target)){ m.remove(); document.removeEventListener('mousedown', off, true) } }; setTimeout(() => document.addEventListener('mousedown', off, true));
        m.onclick = ev => { const b = ev.target.closest('[data-k]'); if(!b) return; this.groupPick[g] = b.dataset.k; store.set('toolPick', this.groupPick); m.remove(); draw(); this.setTool(b.dataset.k) };
        return }
      const b = e.target.closest('button'); if(!b) return;
      if(b.dataset.tool) return this.setTool(this.tool === b.dataset.tool && b.dataset.tool !== 'cross' ? 'cross' : b.dataset.tool);
      const act = b.dataset.act, D = this.v && this.v.drawings;
      if(act){ if(!D) return; const r = b.getBoundingClientRect();
        if(act === 'zoomOut') return D.zoomOut();
        if(act === 'autoDraw') return LC.autoDraw && (LC.autoDraw.st ? LC.autoDraw.close() : LC.autoDraw.run(this.v));
        if(act === 'objList') return D.listModal();
        if(act === 'memo') return this.memo();
        if(act === 'clear') return this.eraser(this.tool !== 'eraser');
        return }
      const x = b.dataset.x;
      this[x] = !this[x]; if(x === 'magnet') store.set('magnet', this.magnet);
      if(x === 'hideInd') this.views.forEach(v => v.setIndsHidden(this.hideInd));
      this.syncTools() };
  },
  /* 휴대폰: 차트 왼쪽 아래 연필 단추 → 도구 고르기 */
  buildMobileDraw(){
    const main = document.querySelector('.main'); if(!main || $('mDraw')) return;
    const svg = p => `<svg viewBox="0 0 24 24">${p}</svg>`, T = Object.fromEntries(TOOLS.map(t => [t[0], t]));
    const LIST = ['trend','ray','hline','vline','channel','fib','fibext','rect','ellipse','pos','measure','prange','text','alert','arrow'];
    const b = document.createElement('button'); b.id = 'mDraw'; b.setAttribute('aria-label', '그리기 도구'); main.appendChild(b);
    this.mDrawSync = () => { const on = this.tool && this.tool !== 'cross'; b.classList.toggle('on', on); if(!on && this._mOn) this.hint(''); this._mOn = on;
      b.innerHTML = on ? `${svg(T[this.tool] ? T[this.tool][2] : '')}<span>끝내기</span>` : `${svg('<path d="M4 20l1.2-4.6L16 4.6 19.4 8 8.6 18.8z"/><path d="M14 6.6l3.4 3.4"/>')}<span>그리기</span>` };
    b.onclick = () => {
      if(this.tool && this.tool !== 'cross'){ this.setTool('cross'); this.hint(''); return }
      const sh = document.createElement('div'); sh.className = 'msheet';
      sh.innerHTML = `<div class="ms-in"><div class="ms-h"><b>그리기</b><small class="dim">고른 뒤 차트를 눌러 점을 찍거나 끌어서 그려요</small></div>
        <div class="ms-g">${LIST.map(k => `<button data-k="${k}">${svg(T[k][2])}<span>${esc(T[k][1].replace(/ \(.*$/, ''))}</span></button>`).join('')}</div>
        <div class="ms-f"><button data-a="magnet" class="${this.magnet ? 'on' : ''}">자석 ${this.magnet ? '켬' : '끔'}</button><button data-a="erase">지우개</button><button data-a="undo">되돌리기</button><button data-a="list">작도 목록</button><button data-a="auto">오토 드로잉</button><button data-a="close">닫기</button></div></div>`;
      document.body.appendChild(sh);
      sh.onclick = e => { const k = e.target.closest('[data-k]'), a = e.target.closest('[data-a]');
        if(e.target === sh || (a && a.dataset.a === 'close')) return sh.remove();
        if(k){ sh.remove(); this.setTool(k.dataset.k); this.hint('차트를 눌러 점을 찍거나, 손가락으로 끌어서 그려요'); return }
        if(!a || !this.v) return; const D = this.v.drawings;
        if(a.dataset.a === 'magnet'){ this.magnet = !this.magnet; store.set('magnet', this.magnet); this.syncTools(); a.classList.toggle('on', this.magnet); a.textContent = '자석 ' + (this.magnet ? '켬' : '끔') }
        if(a.dataset.a === 'undo') D.undo();
        if(a.dataset.a === 'erase'){ sh.remove(); this.eraser(true); this.hint('지울 작도를 누르거나 손가락으로 지나가세요') }
        if(a.dataset.a === 'list'){ sh.remove(); D.listModal() }
        if(a.dataset.a === 'auto'){ sh.remove(); LC.autoDraw && LC.autoDraw.run(this.v) } };
    };
    this.mDrawSync();
  },
  syncTools(){
    this.mDrawSync && this.mDrawSync(); document.querySelectorAll('#tools [data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === this.tool));
    document.querySelectorAll('#tools [data-x]').forEach(b => b.classList.toggle('on', !!this[b.dataset.x]));
    const eb = document.querySelector('#tools [data-act="clear"]'); if(eb) eb.classList.toggle('on', this.tool === 'eraser');
    if(this.tool !== 'eraser' && this._erOn) this.hint(''); this._erOn = this.tool === 'eraser';
    const mb = document.querySelector('#tools [data-act="memo"]'); if(mb && this.v) mb.classList.toggle('has', !!store.get('memo_' + this.v.sym, '')) },
  /* 종목 메모: 종목마다 한 장씩, 적어 두면 버튼에 점이 생겨요 */
  memo(){ const v = this.v; if(!v) return; const k = 'memo_' + v.sym;
    LC.modal(`메모 · ${v.sym}`, `<textarea class="inp memo-ta" id="memoTa" maxlength="4000" placeholder="이 종목에 대한 생각, 진입 계획, 주의할 점…">${esc(store.get(k, ''))}</textarea><p class="muted" style="margin:6px 0 0">적는 대로 저장돼요. 동기화를 켜 두면 다른 기기에서도 보여요.</p>`, mb => {
      const ta = mb.querySelector('#memoTa'); ta.focus(); ta.oninput = () => { store.set(k, ta.value); this.syncTools() } }, 'mid') },
  /* 지우개: 켜면 누르는 작도가 지워져요. 다시 누르거나 Esc로 꺼요 */
  eraser(on){ this.setTool(on ? 'eraser' : 'cross'); if(on){ this.hint('지울 작도를 누르거나 끌어서 지나가세요 · 다 지우려면 지우개를 오른쪽 클릭 · Esc 끝') } else this.hint('') },
  clearMenu(x, y){ const D = this.v && this.v.drawings; if(!D) return;
    LC.ctxMenu(x, y, [[this.tool === 'eraser' ? '지우개 끄기' : '지우개 켜기', () => this.eraser(this.tool !== 'eraser'), '누른 작도만 지워요'], '-', ['이 종목 작도 모두 지우기', () => D.clear()],
      ['알림선은 남기고 지우기', () => { D.snapshot(); D.items = D.items.filter(i => i.type === 'alert'); D.sel = null; D.msel = null; D.save(); D.updateBar() }],
      ['되돌리기  Ctrl+Z', () => D.undo()]]) },
  setTool(t){
    const G = {trend:'line',ray:'line',ext:'line',arrow:'line',hline:'line',hray:'line',vline:'line',channel:'chan',fib:'chan',fibext:'chan',rect:'shape',ellipse:'shape'};
    if(G[t] && this.groupPick && this.groupPick[G[t]] !== t && document.querySelector(`#tools .tg[data-g="${G[t]}"]`)){ this.groupPick[G[t]] = t; store.set('toolPick', this.groupPick); this.buildTools() }
    this.tool = t; this.views.forEach(v => { v.drawings.draft = null; v.box.classList.toggle('tool-on', t !== 'cross') }); this.syncTools() },

  onKey(e){
    const tag = (e.target.tagName || '').toLowerCase(); if(tag === 'input' || tag === 'textarea' || tag === 'select') return;
    const v = this.v;
    if(e.key === 'Escape'){ this.setTool('cross'); this.hint(''); if(v){ v.replayPick = false; v.drawings.setSel([]) } }
    else if((e.key === 'Delete' || e.key === 'Backspace') && v && v.drawings.sels().length){ v.drawings.removeMany(v.drawings.sels()); e.preventDefault() }
    else if((e.ctrlKey || e.metaKey) && !e.altKey && v && /^Key[CVXA]$/.test(e.code || '') && this.drawKey(e.code.slice(3).toLowerCase(), v)) e.preventDefault();
    else if((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'z' || e.code === 'KeyZ') && v){ /* 방금(30초 안) 지표 묶음을 바꿨으면 그것부터 되돌려요 */ if(!(this._indUndo && Date.now() - this._indUndo.t < 3e4 && this.indUndo && this.indUndo())) v.drawings.undo(); e.preventDefault() }
    else if(e.altKey && !e.ctrlKey){ const m = {t:'trend', h:'hline', v:'vline', f:'fib', a:'alert', r:'rect'}[e.key.toLowerCase()]; if(m){ this.setTool(m); e.preventDefault() } }
    else if(e.shiftKey && e.key === 'ArrowRight' && v && v.replay){ v.replayStep(); e.preventDefault() }
    else if(e.key === '/' && !e.ctrlKey){ this.symSearch(); e.preventDefault() }
    else if(e.key === '?' && !e.ctrlKey && !document.querySelector('.modal-bg')){ this.keysHelp(); e.preventDefault() }
    else if(/^[1-9]$/.test(e.key) && !e.ctrlKey && !e.altKey && !e.metaKey && v && !document.querySelector('.modal-bg')){
      const f = store.get('tfFav', ['1m','5m','15m','1h','4h','1d']), tf = f[+e.key - 1]; if(tf){ v.setTf(tf); this.syncHeader(); e.preventDefault() } }
  },
  /* Ctrl+C·X: 고른 그림이 있고 글자를 고르지 않았을 때. Ctrl+V·A: 마지막으로 누른 곳이 차트일 때만 (다른 곳의 기본 동작은 그대로) */
  drawKey(k, v){ if(document.querySelector('.modal-bg,.pal-bg')) return false; const D = v.drawings, txtSel = window.getSelection ? String(window.getSelection()) : '';
    if(k === 'c' || k === 'x') return !txtSel && D.sels().length > 0 && D.copy(k === 'x');
    if(!this.chartFocus) return false;
    if(k === 'v') return D.paste() > 0;
    if(k === 'a') return D.selectAll();
    return false },
  keysHelp(){
    const K = [['Ctrl + K', '무엇이든 찾기 (기능·종목·지표·설정)'], ['/', '종목 찾기'], ['I', '지표 넣기·빼기'], ['?', '이 단축키 안내'], ['Esc', '그리기 취소 · 선택 풀기 · 창 닫기'], ['1 ~ 9', '위에 보이는 시간 단위 차례로 (1분, 5분…)'], ['Del', '고른 그림 지우기'], ['Ctrl + Z', '그리기 되돌리기'], ['Ctrl + 클릭', '그림 여러 개 고르기 (Shift + 클릭도 돼요)'], ['Ctrl + A', '이 차트 그림 모두 고르기'], ['Ctrl + C', '고른 그림 복사'], ['Ctrl + X', '고른 그림 잘라내기'], ['Ctrl + V', '붙여넣기 (다른 칸·다른 종목에도 돼요)'],
      ['Alt + T', '추세선'], ['Alt + H', '수평선'], ['Alt + V', '수직선'], ['Alt + R', '네모'], ['Alt + F', '피보나치'], ['Alt + A', '가격 알림선'],
      ['Shift + →', '리플레이에서 한 봉 앞으로'], ['마우스 휠', '차트 확대·축소'], ['왼쪽 버튼 꾹 누르기', '누른 가격까지 거리(%)와 근처 사건(스윕·거래량 몇 배·돌파·장악형·다이버전스) 이름표 보기'], ['오른쪽 클릭', '차트 설정']];
    LC.modal('단축키', `<div class="kh">${K.map(([k, d]) => `<div><span>${k.split(' + ').map(x => `<kbd>${esc(x)}</kbd>`).join(' + ')}</span><em>${d}</em></div>`).join('')}</div>`);
  },
  /* 처음 온 사람에게 3단계로 화면을 짚어 줘요 */
  tour(force){
    if(!force && store.get('tourDone', false)) return;
    const S = [['#tfs', '시간 단위', this.isPhone ? '자주 쓰는 시간 단위가 차트 바로 아래 줄에 있어요. 옆으로 밀면 더 있고, ▾를 누르면 즐겨찾기를 바꿔요. 지표는 맨 아래 지표 탭에서 넣어요.' : '자주 쓰는 시간 단위가 여기 있어요. ▾를 누르면 다른 단위를 고르고 즐겨찾기를 바꿀 수 있어요. 지표는 옆의 지표 버튼에서 넣어요.'],
      this.isPhone ? ['#mnav [data-n=list]', '종목 목록', '아래 목록 탭에서 종목을 눌러 차트를 바꿔요. ☆을 누르면 내 목록에 담겨요. 차트 탭을 누르면 다시 차트로 와요.'] : ['aside', '종목 목록', '오른쪽 목록에서 종목을 눌러 차트를 바꿔요. ☆을 누르면 내 목록에 담겨요. 키보드 / 를 눌러도 찾을 수 있어요.'],
      [this.isPhone ? '#mnav [data-n=al]' : '#btnAl', '알림', '가격선, 급등락, 펀딩비, 거래대금 알림을 한곳에서 관리해요. 텔레그램을 이어 두면 창을 닫아도 휴대폰으로 받아요.']];
    let i = 0; const ov = document.createElement('div'); ov.className = 'tour'; document.body.appendChild(ov);
    const end = () => { ov.remove(); store.set('tourDone', true); removeEventListener('resize', show) };
    const show = () => { const [sel, t, d] = S[i], el = document.querySelector(sel), r = el && el.offsetParent ? el.getBoundingClientRect() : null;
      const hole = r ? `left:${r.left-6}px;top:${r.top-6}px;width:${r.width+12}px;height:${r.height+12}px` : 'left:50%;top:40%;width:0;height:0';
      const bw = 300, bx = r ? Math.max(12, Math.min(innerWidth - bw - 12, r.left + r.width/2 - bw/2)) : innerWidth/2 - bw/2;
      const by = r ? (r.bottom + 180 < innerHeight ? r.bottom + 14 : Math.max(12, r.top - 170)) : innerHeight * .4;
      ov.innerHTML = `<div class="tour-hole" style="${hole}"></div><div class="tour-box" style="left:${bx}px;top:${by}px;width:${bw}px"><small>${i+1} / ${S.length}</small><b>${t}</b><p>${d}</p>
        <div class="tour-b"><button class="tour-skip">건너뛰기</button><button class="tour-next">${i < S.length-1 ? '다음' : '시작하기'}</button></div></div>`;
      ov.querySelector('.tour-skip').onclick = end; ov.querySelector('.tour-next').onclick = () => { if(++i >= S.length) end(); else show() } };
    addEventListener('resize', show); show();
  },

  /* 지표 고르기 */
  /* 지표 찾기 창: 검색, 분류, 즐겨찾기, 지금 차트에 있는 지표 */
  indModal(){ if(this.v) LC.indPick.open(this) },

  /* 오른쪽 창 */
  buildAside(){
    this.panels.sort((a, b) => { const i = ORDER.indexOf(a.id), j = ORDER.indexOf(b.id); return (i < 0 ? 99 : i) - (j < 0 ? 99 : j) });
    const body = $('asideBody'), rail = $('rail'), svg = p => `<svg viewBox="0 0 24 24">${p}</svg>`;
    this.railHide = store.get('railHide', ['paper','pf']);
    const GRP = { list:0, ind:0, tb:0, fs:0, ews:0, flow:1, book:1, move:1, journal:1, arb:2, news:2, x:2, whale:3, paper:3, pf:3 };
    const btn = p => { const r = RAIL[p.id] || [p.label, null]; return `<button data-p="${p.id}" title="${esc(p.label)}">${svg(p.icon || r[1] || '<circle cx="12" cy="12" r="6"/>')}<span>${esc(r[0])}</span></button>` };
    this.drawRail = () => { let g = -1, h = '';
      this.panels.filter(p => !this.railHide.includes(p.id)).forEach(p => { const k = GRP[p.id] ?? 4; if(g >= 0 && k !== g) h += '<span class="tsep"></span>'; g = k; h += btn(p) });
      rail.innerHTML = h + '<span class="tsep"></span><button data-x="more" title="더 보기 · 아이콘 고르기">' + svg('<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>') + '<span>더보기</span></button>'
        + '<button data-href="scalp.html" title="스캘핑 화면 (새 페이지)">' + svg('<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>') + '<span>스캘핑</span></button>'
        + '<button data-href="news.html" title="뉴스 화면 (새 페이지)">' + svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 8h10M7 12h10M7 16h6"/>') + '<span>뉴스판</span></button>'
        + '<button data-x="market" title="위젯 · 시장 자료">' + svg('<rect x="3" y="3" width="8" height="8"/><rect x="13" y="3" width="8" height="5"/><rect x="13" y="10" width="8" height="11"/><rect x="3" y="13" width="8" height="8"/>') + '<span>위젯</span></button>';
      rail.querySelectorAll('[data-p]').forEach(b => b.classList.toggle('on', b.dataset.p === this.panelId && !this.asideHidden));
      const mb = rail.querySelector('[data-x=more]'); mb.classList.toggle('on', this.railHide.includes(this.panelId) && !this.asideHidden); fitRail() };
    /* 화면이 낮아서 오른쪽 아이콘이 다 안 들어가면, 칸 높이를 줄이고 그래도 넘치면 글자를 숨겨요 (아래쪽 아이콘이 잘려 안 보이지 않게) */
    const fit1 = el => { if(!el) return; el.classList.remove('tight', 'tight2', 'tight3'); if(getComputedStyle(el).flexDirection === 'row' || el.offsetParent === null) return;
      if(el.scrollHeight <= el.clientHeight + 1) return; el.classList.add('tight');
      if(el.scrollHeight > el.clientHeight + 1){ el.classList.remove('tight'); el.classList.add('tight2') }
      if(el.scrollHeight > el.clientHeight + 1) el.classList.add('tight3') };
    const fitRail = () => { fit1(rail); fit1($('tools')) };
    window.addEventListener('resize', () => { clearTimeout(this._fitT); this._fitT = setTimeout(fitRail, 150) });
    this.drawRail(); setTimeout(fitRail, 600);
    const pickIcons = () => LC.modal('오른쪽 아이콘 고르기', `<p class="muted">줄에 늘 보일 칸을 골라요. 뺀 칸은 "더보기"에서 열 수 있어요.</p>${this.panels.map(p => `<label class="srow"><span><input type="checkbox" data-rp="${p.id}" ${this.railHide.includes(p.id) ? '' : 'checked'}> ${esc(p.label)}</span></label>`).join('')}`, mb => {
      mb.addEventListener('change', e => { const c = e.target.closest('[data-rp]'); if(!c) return; const id = c.dataset.rp;
        this.railHide = c.checked ? this.railHide.filter(x => x !== id) : [...this.railHide, id]; store.set('railHide', this.railHide); this.drawRail() }) });
    body.innerHTML = this.panels.map(p => `<div class="pn" data-p="${p.id}" hidden></div>`).join('');
    this.panels.forEach(p => p.mount(body.querySelector(`.pn[data-p="${p.id}"]`), this));
    rail.onclick = e => { const b = e.target.closest('button'); if(!b) return; if(b.dataset.href){ const v = this.v; location.href = b.dataset.href + (v ? '?s=' + encodeURIComponent(v.sym) : ''); return } if(b.dataset.x === 'market') return LC.widgets.menu(b);
      if(b.dataset.x === 'more'){ const r = b.getBoundingClientRect(), hid = this.panels.filter(p => this.railHide.includes(p.id));
        return LC.ctxMenu(r.left - 210, r.top, [...hid.map(p => [p.label, () => { this.toggleAside(false); this.showPanel(p.id) }]), ...(hid.length ? ['-'] : []), ['아이콘 고르기…', pickIcons], ['알림 목록…', () => LC.srv.alerts()], ['내 서버 · 텔레그램 · 동기화…', () => LC.srv.open()], ['아이콘 크기: ' + ({ m:'보통', l:'크게', xl:'아주 크게' })[store.get('iconSize', 'l')] + ' → ' + ({ m:'크게', l:'아주 크게', xl:'보통' })[store.get('iconSize', 'l')], () => { const n = ({ m:'l', l:'xl', xl:'m' })[store.get('iconSize', 'l')]; store.set('iconSize', n); document.documentElement.dataset.ic = n; this.drawRail(); LC.toast('아이콘 크기: ' + ({ m:'보통', l:'크게', xl:'아주 크게' })[n]) }], ['단축키 보기  ?', () => this.keysHelp()], ['처음 안내 다시 보기', () => this.tour(true)], [this.asideHidden ? '오른쪽 창 열기' : '오른쪽 창 닫기', () => this.toggleAside(!this.asideHidden)]]) }
      if(b.dataset.p === this.panelId && !this.asideHidden) return this.toggleAside(true); this.toggleAside(false); this.showPanel(b.dataset.p) };
    /* 왼쪽 가장자리를 끌어 너비 조절 */
    const app = document.querySelector('.app'), grip = $('asideGrip');
    const setW = w => { w = Math.max(260, Math.min(720, w)); app.style.setProperty('--asideW', w + 'px'); return w };
    setW(store.get('asideW', 340));
    grip.ondblclick = () => { setW(340); store.set('asideW', 340); window.dispatchEvent(new Event('resize')) }; grip.title = '끌어서 너비 조절 · 두 번 누르면 처음 너비';
    grip.onmousedown = e => { e.preventDefault(); grip.classList.add('on'); const x0 = e.clientX, w0 = $('asideBody').offsetWidth; let w = w0;
      const mv = ev => { w = setW(w0 + x0 - ev.clientX); this.views.forEach(v => v.resize && v.resize()) };
      const up = () => { grip.classList.remove('on'); store.set('asideW', w); document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); window.dispatchEvent(new Event('resize')) };
      document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up) };
    this.asideReady = true;
    this.showPanel(store.get('panel', this.panels[0] && this.panels[0].id));
    if(store.get('asideHidden', false)) this.toggleAside(true);
    if(this.v) this.panels.forEach(p => p.onSymbol && p.onSymbol(this.v));
    this.renderTabs();
  },
  /* 휴대폰 (760px 이하, 또는 가로로 눕힌 휴대폰): 차트 아래에 시간 단위·그리기·되돌리기 줄, 맨 아래에 목록 · 차트 · 지표 · 알림 · 메뉴 탭.
     위 메뉴의 시간 단위 칸과 그리기 단추를 옮겨 와서 같은 동작을 그대로 써요. 넓어지면 제자리로 돌려놔요 */
  buildPhone(){
    const mq = matchMedia('(max-width:760px), (max-height:500px) and (pointer:coarse)'), bar = $('mbar'), nav = $('mnav'), tfs = $('tfs'), md = $('mDraw');
    if(!bar || !nav || !tfs) return;
    const svg = p => `<svg viewBox="0 0 24 24">${p}</svg>`, home = document.createComment('tfs');
    tfs.parentNode.insertBefore(home, tfs);
    bar.innerHTML = '<button class="mb-sym" id="mSym" title="눌러서 종목 찾기 · 위아래로 밀면 내 목록의 다음/앞 종목"><b>-</b><span class="num"></span></button><span class="mb-sep"></span><button class="mb-b" data-m="undo" title="작도 되돌리기" aria-label="작도 되돌리기">' + svg('<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 010 11H11"/>') + '</button>';
    bar.onclick = e => { const b = e.target.closest('[data-m]'); if(!b || !this.v) return; if(b.dataset.m === 'undo') this.v.drawings.undo() };
    /* 아래 줄 왼쪽 종목: 누르면 종목 찾기, 위로 밀면 내 목록의 다음 종목, 아래로 밀면 앞 종목 */
    const ms = $('mSym'); let sy = null, sx = 0, moved = false;
    ms.addEventListener('pointerdown', e => { sy = e.clientY; sx = e.clientX; moved = false; try{ ms.setPointerCapture(e.pointerId) }catch(_){} });
    ms.addEventListener('pointermove', e => { if(sy != null && Math.abs(e.clientY - sy) > 10) moved = true });
    ms.addEventListener('pointerup', e => { if(sy == null) return; const dy = e.clientY - sy, dx = e.clientX - sx; sy = null;
      if(Math.abs(dy) > 24 && Math.abs(dy) > Math.abs(dx)) return this.mSymStep(dy < 0 ? 1 : -1);
      if(!moved) this.symSearch() });
    ms.addEventListener('pointercancel', () => { sy = null });
    const NAV = [['list', '목록', '<path d="M4 6h16M4 12h16M4 18h16"/>'],
      ['chart', '차트', '<path d="M8 3.5v3.5M8 17v3.5M16 3.5v2.5M16 16v4.5"/><rect x="5.5" y="7" width="5" height="10" rx="1"/><rect x="13.5" y="6" width="5" height="10" rx="1"/>'],
      ['ind', '지표', '<path d="M3 17l5-6 4 4 9-10"/><path d="M15 5h6v6"/>'],
      ['al', '알림', '<path d="M6 16v-5a6 6 0 0112 0v5l2 2H4z"/><path d="M10 20.5a2 2 0 004 0"/>'],
      ['menu', '메뉴', '<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>']];
    nav.innerHTML = NAV.map(([k, n, p]) => `<button data-n="${k}">${svg(p)}<span>${n}</span></button>`).join('');
    nav.onclick = e => { const b = e.target.closest('[data-n]'); if(!b) return; const k = b.dataset.n;
      document.querySelectorAll('.msheet').forEach(x => x.remove());
      if(k === 'chart') return this.mPanel(false);
      if(k === 'list') return this.mPn && this.panelId === 'list' ? this.mPanel(false) : this.mPanel('list');
      if(k === 'ind') return this.indModal();
      if(k === 'al') return $('btnAl').click();
      if(k === 'menu') return this.mMenu() };
    const dot = () => { const b = nav.querySelector('[data-n=al]'), d = b && b.querySelector('.al-dot'), on = store.get('alertUnseen', false); if(!b) return; if(on && !d) b.insertAdjacentHTML('beforeend', '<i class="al-dot"></i>'); else if(!on && d) d.remove() };
    window.addEventListener('lc-alert', dot); dot();
    const place = () => { const on = this.isPhone = mq.matches;
      if(on){ if(tfs.parentNode !== bar) bar.insertBefore(tfs, $('mSym').nextSibling); if(md && md.parentNode !== bar) bar.insertBefore(md, bar.querySelector('[data-m=undo]')) }
      else { if(tfs.parentNode === bar) home.parentNode.insertBefore(tfs, home.nextSibling); if(md && md.parentNode === bar) document.querySelector('.main').appendChild(md); if(this.mPn) this.mPanel(false) }
      this.mNavSync(); this.mTfMarks(); this.mSymSync() };
    mq.addEventListener ? mq.addEventListener('change', place) : mq.addListener(place);
    place();
    addEventListener('beforeinstallprompt', e => { e.preventDefault(); this._bip = e });
    store.set('visits', store.get('visits', 0) + 1); setTimeout(() => this.installHint(), 25000);
  },
  /* 휴대폰 아래 줄 종목 칸: 이름 · 지금 가격 · 오늘 등락 */
  mSymSync(){ const el = this.isPhone && $('mSym'), v = this.v; if(!el || !v) return;
    const nm = v.market === 'hl' ? (v.sym.split(':')[1] || v.sym) : LC.assets.base(v.sym), t = (this.tickers[v.market] || {})[v.sym], px = v.last && v.loadedSym === v.sym ? v.last.close : t && t.c;
    const b = el.firstChild, sp = el.lastChild, h = `${px ? LC.fmtN(px, v.prec) : '-'}${t && t.P != null ? `<i class="${t.P >= 0 ? 'up' : 'down'}">${LC.fmtChg(t.P)}</i>` : ''}`;
    if(b.textContent !== nm) b.textContent = nm; if(sp.innerHTML !== h) sp.innerHTML = h },
  /* 내 목록 순서대로 다음(1)·앞(-1) 종목 */
  mSymStep(d){ const P = this.panels.find(p => p.id === 'list'), v = this.v; if(!P || !P.favRows || !v) return;
    const R = P.favRows(v.market === 'hl' ? 'futures' : v.market); if(!R.length) return LC.toast('내 목록이 비어 있어요. 목록에서 ☆을 눌러 담아요');
    const i = R.findIndex(r => r[0] === v.sym && r[1] === v.market), n = R[((i < 0 ? (d > 0 ? -1 : 0) : i) + d + R.length) % R.length];
    const el = $('mSym'); if(el){ el.classList.remove('sw-up', 'sw-dn'); void el.offsetWidth; el.classList.add(d > 0 ? 'sw-up' : 'sw-dn') }
    this.openSymbol(n[0], n[1]); this.mSymSync() },
  /* 휴대폰 브라우저로 두 번째 이상 들어왔을 때 한 번만: 홈 화면에 추가하면 주소창 없이 전체 화면으로 써요 */
  installHint(force){
    const solo = matchMedia('(display-mode: standalone)').matches || navigator.standalone; if(solo){ if(force) LC.toast('이미 앱으로 열려 있어요'); return }
    if(!force && (!this.isPhone || store.get('instHint', 0) || (store.get('visits', 0) < 2) || document.querySelector('.tour,.modal-bg'))) return;
    document.querySelectorAll('.inst-h').forEach(x => x.remove()); store.set('instHint', Date.now());
    const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), bip = this._bip;
    const d = document.createElement('div'); d.className = 'inst-h';
    d.innerHTML = `<div><b>앱처럼 쓰기</b><p>${bip ? '홈 화면에 추가하면 주소창 없이 차트를 화면 가득 볼 수 있어요.' : ios ? 'Safari 아래 공유 단추(네모에 화살표)를 누르고 "홈 화면에 추가"를 고르면 주소창 없이 화면 가득 써요.' : '브라우저 메뉴(⋮)에서 "홈 화면에 추가" 또는 "앱 설치"를 고르면 주소창 없이 화면 가득 써요.'}</p>${bip ? '<button class="inst-go">홈 화면에 추가</button>' : ''}</div><button class="inst-x" aria-label="닫기">✕</button>`;
    document.body.appendChild(d);
    d.querySelector('.inst-x').onclick = () => d.remove();
    const go = d.querySelector('.inst-go'); if(go) go.onclick = async () => { d.remove(); try{ bip.prompt(); await bip.userChoice }catch(e){} this._bip = null };
    if(!force) setTimeout(() => d.remove(), 20000) },
  /* 휴대폰: 차트 위 '여러 분봉 요약' 띠 대신, 아래 시간 단위 칸 밑에 그 분봉 추세를 초록(위)·빨강(아래) 짧은 줄로 보여 줘요 */
  mTfMarks(){ const D = this.isPhone && LC.mtf && LC.mtf.on ? LC.mtf.data || {} : {};
    document.querySelectorAll('#tfs [data-tf]').forEach(b => { const d = D[b.dataset.tf], up = !!d && d.tr > 0, dn = !!d && d.tr < 0; b.classList.toggle('mt-up', up); b.classList.toggle('mt-dn', dn);
      if(up || dn) b.title = b.textContent + ' 추세: ' + (up ? '위 방향' : '아래 방향') + (d.rsi != null ? ' · RSI ' + Math.round(d.rsi) : ''); else b.removeAttribute('title') }) },
  mNavSync(){ const nav = $('mnav'); if(!nav) return; const k = !this.mPn ? 'chart' : this.panelId === 'list' ? 'list' : 'menu';
    nav.querySelectorAll('[data-n]').forEach(b => b.classList.toggle('on', b.dataset.n === k)) },
  /* 휴대폰에서 오른쪽 창은 차트 자리를 덮는 한 화면이에요 (닫으면 다시 차트) */
  mPanel(id){ this.mPn = !!id; document.querySelector('.app').classList.toggle('m-pn', this.mPn); if(id) this.showPanel(id); this.mNavSync(); window.dispatchEvent(new Event('resize')) },
  /* 휴대폰 메뉴: 위 메뉴·아래 줄·오른쪽 줄에 있던 나머지를 한 장에 모아요 */
  mMenu(){
    document.querySelectorAll('.msheet').forEach(x => x.remove());
    const svg = p => `<svg viewBox="0 0 24 24">${p}</svg>`, v = this.v, WI = ((LC.widgets && LC.widgets.items) || []).filter(x => x !== '-');
    const NM = { ind:'차트 지표', tb:'돌파 스캐너', fs:'페이드 스캐너', ews:'타점 스캐너', flow:'체결·청산', book:'호가', move:'급등락', journal:'매매 일지', arb:'차익', news:'뉴스', x:'X 피드', whale:'고래', paper:'가상 매매', pf:'포트폴리오' };
    const PN = this.panels.filter(p => p.id !== 'list'), pIc = p => p.icon || (RAIL[p.id] && RAIL[p.id][1]) || '<circle cx="12" cy="12" r="6"/>';
    const T = [['replay', v && v.replay ? '리플레이 끝' : '리플레이', '<path d="M11 6l-6 6 6 6zM19 6l-6 6 6 6z"/>'],
      ['bt', '백테스트', '<path d="M4 4v16h16"/><path d="M7 14l4-4 3 3 5-6"/>'],
      ['find', '무엇이든 찾기', '<circle cx="11" cy="11" r="6"/><path d="M16 16l4 4"/>'],
      ['set', '차트 설정', '<circle cx="12" cy="12" r="3"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8"/>'],
      ['shot', '그림 저장', '<rect x="3" y="7" width="18" height="13" rx="2.5"/><circle cx="12" cy="13.5" r="3.5"/><path d="M8.5 7l1.5-3h4l1.5 3"/>'],
      ['theme', this.theme === 'light' ? '어두운 화면' : '밝은 화면', '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 000 16z" fill="currentColor"/>'],
      ['cal', '경제 일정', '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'],
      ['srv', '텔레그램·서버', '<path d="M21 4L3 11l6 2.5M21 4l-4 16-8-6.5M21 4L9 13.5V19l3-3"/>'],
      ['stat', '연결 상태', '<path d="M2.5 9a14 14 0 0119 0M5.5 12.5a9.5 9.5 0 0113 0M8.5 16a5 5 0 017 0"/><circle cx="12" cy="19.3" r="1"/>'],
      ['log', '업데이트', '<path d="M12 3l2.2 5.5L20 9.3l-4.4 3.8L17 19l-5-3.2L7 19l1.4-5.9L4 9.3l5.8-.8z"/>'],
      ['scalp', '스캘핑 화면', '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>'],
      ['news', '뉴스판', '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 8h10M7 12h10M7 16h6"/>'],
      ['inst', '앱으로 설치', '<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M12 8v7M9 12l3 3 3-3"/>'],
      ['tour', '처음 안내', '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 114 2c-.9.6-1.5 1.1-1.5 2.2M12 17.2v.1"/>']];
    const pct = $('btnPct').classList.contains('on');
    const sh = document.createElement('div'); sh.className = 'msheet';
    sh.innerHTML = `<div class="ms-in mm"><div class="ms-h"><b>메뉴</b><small class="dim">${esc(v ? v.sym + ' · ' + (LC.TF.find(t => t[0] === v.tf) || [0, v.tf])[1] : '')}</small></div>
      <h6>창</h6><div class="ms-g">${PN.map(p => `<button data-p="${p.id}" class="${this.mPn && this.panelId === p.id ? 'on' : ''}">${svg(pIc(p))}<span>${esc(NM[p.id] || p.label)}</span></button>`).join('')}</div>
      <h6>차트</h6>
      <div class="mm-row"><button data-mk="futures" class="${v && v.market === 'futures' ? 'on' : ''}">선물</button><button data-mk="spot" class="${v && v.market === 'spot' ? 'on' : ''}">현물</button>
        <select data-a="type" aria-label="차트 종류">${CHART_TYPES.map(([k, n]) => `<option value="${k}"${v && v.type === k ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>
        <button data-a="pct" class="${pct ? 'on' : ''}" title="퍼센트 눈금">%</button><button data-a="logs" class="${v && v.log ? 'on' : ''}" title="로그 눈금">log</button></div>
      <div class="mm-row">${RANGES.map(([n, tf]) => `<button data-rg="${tf}" title="${esc(n)} 보기">${esc(n)}</button>`).join('')}</div>
      <div class="ms-g">${T.map(([k, n, p]) => `<button data-t="${k}">${svg(p)}<span>${esc(n)}</span></button>`).join('')}</div>
      ${WI.length ? `<h6>위젯 · 시장 자료</h6><div class="ms-g">${WI.map(x => `<button data-w="${esc(x[0])}">${x[3]}<span>${esc(x[1])}</span></button>`).join('')}</div>` : ''}
      <div class="ms-f"><button data-a="close">닫기</button></div></div>`;
    document.body.appendChild(sh);
    const go = f => { sh.remove(); f() };
    sh.onchange = e => { if(e.target.dataset.a === 'type' && this.v){ this.v.setType(e.target.value); $('typeSel').value = e.target.value } };
    sh.onclick = e => { if(e.target === sh) return sh.remove(); const b = e.target.closest('button'); if(!b) return; const d = b.dataset;
      if(d.a === 'close') return sh.remove();
      if(d.p) return go(() => this.mPanel(d.p));
      if(d.mk){ const t = $('mkt').querySelector(`[data-m="${d.mk}"]`); return go(() => t && t.click()) }
      if(d.a === 'pct'){ $('btnPct').click(); b.classList.toggle('on', $('btnPct').classList.contains('on')); sh.querySelector('[data-a=logs]').classList.toggle('on', !!(this.v && this.v.log)); return }
      if(d.a === 'logs'){ $('btnLog').click(); b.classList.toggle('on', !!(this.v && this.v.log)); sh.querySelector('[data-a=pct]').classList.toggle('on', $('btnPct').classList.contains('on')); return }
      if(d.rg) return go(() => { if(this.v){ this.v.setTf(d.rg); this.syncHeader() } });
      if(d.w) return go(() => LC.widgets.open(d.w));
      const sym = this.v ? '?s=' + encodeURIComponent(this.v.sym) : '';
      const A = { replay:() => $('btnReplay').click(), bt:() => LC.bt && LC.bt.open(), find:() => $('btnFind').click(), set:() => $('btnSet').click(), shot:() => $('btnShot').click(),
        theme:() => $('btnTheme').click(), cal:() => $('calChip').click(), srv:() => LC.srv && LC.srv.open(), stat:() => $('hStat').click(), log:() => $('btnLog2').click(),
        scalp:() => { location.href = 'scalp.html' + sym }, news:() => { location.href = 'news.html' + sym }, tour:() => this.tour(true), inst:() => this.installHint(true) };
      if(A[d.t]) go(A[d.t]) };
  },
  toggleAside(hide){ if(this.isPhone) return this.mPanel(hide ? false : (this.panelId || 'list')); this.asideHidden = hide; store.set('asideHidden', hide); document.querySelector('aside').style.display = hide ? 'none' : ''; document.querySelector('.app').classList.toggle('aside-off', hide);
    document.querySelector('.app').style.setProperty('--asideW', hide ? '0px' : store.get('asideW', 340) + 'px');
    this.drawRail && this.drawRail(); window.dispatchEvent(new Event('resize')) },
  /* 탭을 30초 넘게 안 봤다가 다시 보면, 그 사이 빠졌을 수 있는 봉을 채워요 */
  watchWake(){ let hidAt = 0; document.addEventListener('visibilitychange', () => { if(document.hidden){ hidAt = Date.now(); return } if(hidAt && Date.now() - hidAt > 30000) this.views.forEach(v => v.backfill()) });
    let tick = Date.now(); setInterval(() => { const now = Date.now(); if(now - tick > 60000) this.views.forEach(v => v.backfill());
      /* 실시간이 끊긴 동안에도 15초마다 봉을 받아와 차트가 멈춰 보이지 않게 해요 */
      else if(!document.hidden) this.views.forEach(v => { if(v._conn && !v._conn.ok && v.loadedSym) v.backfill() }); tick = now }, 15000);
    window.addEventListener('online', () => setTimeout(() => this.views.forEach(v => v.backfill()), 800));
    /* 봉을 기기에 저장: 3분마다, 그리고 탭을 떠날 때 */
    setInterval(() => { if(!document.hidden) this.views.forEach(v => v.saveDisk()) }, 18e4); window.addEventListener('pagehide', () => this.views.forEach(v => v.saveDisk()));
    this.healthBar() },
  /* 아래 상태줄: 실시간 연결과 바깥 데이터(거래소·뉴스 등)의 상태를 한 칸에 보여 주고, 누르면 어디가 느린지 나와요 */
  healthBar(){
    const el = $('hStat'); if(!el) return;
    const rows = () => Object.entries(LC.health).map(([host, h]) => ({ host, h, st: h.streak >= 2 ? 2 : h.streak === 1 || h.ms > 2500 ? 1 : 0 })).sort((a, b) => b.st - a.st || a.host.localeCompare(b.host));
    const draw = () => { const R = rows(), bad = R.filter(r => r.st === 2).length, slow = R.filter(r => r.st === 1).length, c = this.v && this.v._conn, live = !c || c.ok, off = navigator.onLine === false;
      const nb = LC.netCheck ? LC.netCheck.bad().length : 0, cu = LC.netCool && LC.netCool();
      el.className = 'hb hstat ' + (off || !live || bad || nb || cu ? 'bad' : slow ? 'slow' : 'ok');
      el.innerHTML = `<i></i>${off ? '인터넷 끊김' : cu ? `바이낸스 ${LC.pad(new Date(cu).getHours())}:${LC.pad(new Date(cu).getMinutes())}까지 쉬는 중` : nb ? `점검: 안 되는 곳 ${nb}` : !live ? '실시간 다시 연결 중' : bad ? `데이터 ${bad}곳 실패` : slow ? `데이터 ${slow}곳 느림` : '연결 정상'}` };
    LC.bus && LC.bus.on('netCheck', draw); LC.bus && LC.bus.on('netCool', draw);
    el.onclick = () => { const R = rows(), nm = ['정상', '느림', '실패'], c = this.v && this.v._conn;
      LC.modal('연결 상태', `${LC.netCheck ? LC.netCheck.html() : ''}<h4 class="hs-h">주소별 기록</h4><p class="muted">실시간 시세: <b>${!c || c.ok ? (c && c.via === 'bybit' ? '예비(바이비트)로 연결됨' : '연결됨') : '다시 연결 중'}</b>${this.v && this.v._lag != null ? ` · 지연 ${(this.v._lag / 1000).toFixed(2)}초` : ''}</p>
        <div class="hs-l">${R.map(r => `<div class="hs-r s${r.st}"><i></i><b>${esc(r.host)}</b><span class="num dim">${r.h.ms ? Math.round(r.h.ms) + 'ms' : '-'}</span><span class="dim">${r.h.n}번 중 ${r.h.fail}번 실패${r.st === 2 && r.h.err ? ' · ' + esc(r.h.err) : ''}</span><em>${nm[r.st]}</em></div>`).join('') || '<div class="empty">아직 기록이 없어요</div>'}</div>
        <p class="muted" style="margin-top:10px">이 탭을 연 뒤부터의 기록이에요. 한 곳이 실패해도 차트 시세는 따로 들어와요.</p>`, mb => { if(LC.netCheck){ LC.netCheck.hide(); LC.netCheck.bind(mb) } }) };
    draw(); setInterval(draw, 4000); window.addEventListener('online', draw); window.addEventListener('offline', draw) },
  showPanel(id){
    if(!this.panels.find(p => p.id === id)) id = this.panels[0].id;
    this.panelId = id; const P = this.panels.find(p => p.id === id); document.querySelector('.app').dataset.pn = id;
    $('asideHead').innerHTML = `<span>${esc(P.label)}</span><button class="hb" title="창 접기" id="asideClose">›</button>`;
    $('asideClose').onclick = () => this.toggleAside(true);
    this.drawRail && this.drawRail();
    document.querySelectorAll('#asideBody .pn').forEach(el => el.hidden = el.dataset.p !== id);
    this.panels.forEach(p => p.onShow && p.onShow(p.id === id)); store.set('panel', id); this.mNavSync && this.mNavSync();
  },
};
window.addEventListener('DOMContentLoaded', () => app.init());
})();

;
/* js/ux.js */
/* 편의 기능: ① 무엇이든 찾기(Ctrl+K) ② 마우스를 올리면 뜨는 설명 ③ 업데이트 내역 */
(() => {
const { esc, store } = LC, $ = id => document.getElementById(id);

/* ── ① 무엇이든 찾기 ── */
const palette = {
  items(){
    const app = LC.app, v = app.v, D = LC.IND.DEFS, out = [], add = (kind, name, run, hint, words) => out.push({ kind, name, run, hint: hint || '', key: (name + ' ' + (words || '')).toLowerCase() });
    /* 화면·기능 */
    app.panels.forEach(p => add('창', p.label + ' 열기', () => { app.toggleAside(false); app.showPanel(p.id) }, '오른쪽 창', p.id === 'journal' ? '일지 기록 매매일지' : ''));
    add('기능', '지표 넣기·빼기', () => app.indModal(), 'I', '지표 인디케이터');
    add('기능', '지금 차트를 탭으로 담기', () => $('ctabAdd').click(), '', '차트 탭 추가');
    add('기능', '종목 찾기', () => app.symSearch(), '/');
    add('설정', '알림 설정: 소리 · 팝업 위치 · 종류별 켜고 끄기 · 기록', () => LC.alertHub(), '', '알림 음량 조용히 방해 금지');
    add('기능', '종목 비교: 다른 종목을 같은 차트에 겹쳐 보기', () => LC.compare.open(), '', '비교 겹치기 상대 강도');
    add('기능', '지금 화면 링크 복사 (종목 · 분봉 · 지표 · 그림)', () => LC.shareLink(), '', '공유 주소');
    add('기능', '날짜로 이동', () => LC.gotoDate(), '', '과거 그날 봉으로 가기');
    add('기능', '평소와 다른 점: 최근 30일과 견주기', () => LC.norm.open(), '', '이상 평소 거래량 펀딩 미결제약정 롱숏');
    add('기능', '비슷한 상황 찾기: 지금과 닮은 과거', () => LC.similar.open(), '', '닮은 과거 패턴 유사');
    add('기능', '레이더: 거래대금 큰 선물 종목 비교표', () => LC.radar.open('radar'), '', '스캐너 순위 미결제약정 펀딩 상대 강도');
    add('기능', '이상 징후: 여러 가지가 한꺼번에 튄 종목', () => LC.radar.open('odd'), '', '펀딩 쏠림 괴리 급등 급락');
    add('기능', '방향 점수: 지금 종목을 0~10으로 요약', () => LC.radar.open('dir'), '', '추세 요약 롱 숏 관점');
    add('기능', '알림 목록', () => LC.srv.alerts(), '', '가격 알림 급등락 펀딩');
    add('기능', '오토 드로잉: 보이는 구간에 선 대신 그리기', () => LC.autoDraw && LC.autoDraw.run(v), '', '자동 작도 추세선 지지 저항 매물대 스윕 피보나치 파동 auto drawing');
    add('기능', '리플레이 (과거 봉 다시 보기)', () => $('btnReplay').click(), '', '복기');
    add('기능', '백테스트', () => LC.bt && LC.bt.open(), '', '전략 시험 승률');
    add('기능', '차트 그림 저장', () => v && v.screenshot(), '', '스크린샷 캡처');
    add('기능', '아침 브리핑 보기', () => LC.brief && LC.brief.open && LC.brief.open(), '', '요약');
    add('기능', '위젯 · 시장 자료', () => LC.widgets.menu($('btnWg')), '', '청산 히트맵 김치 프리미엄');
    add('기능', '경제 일정', () => $('calChip').click(), '', '달력 CPI FOMC');
    add('기능', '여러 분봉 요약 켜기/끄기', () => LC.mtf && LC.mtf.toggle && LC.mtf.toggle(), '', 'mtf 멀티 타임프레임');
    add('보기', '스캘핑 화면', () => { location.href = 'scalp.html' + (v ? '?s=' + encodeURIComponent(v.sym) : '') });
    add('보기', '뉴스 화면', () => { location.href = 'news.html' });
    add('보기', '밝은/어두운 화면 바꾸기', () => app.setTheme(app.theme === 'light' ? 'dark' : 'light'), '', '테마 다크 라이트');
    add('보기', '전체 화면', () => $('btnFull').click());
    add('보기', '오른쪽 창 접기/펴기', () => app.toggleAside(app.isPhone ? !!app.mPn : !app.asideHidden));
    add('설정', '차트 설정 (색·배경·격자)', () => LC.chartStyle.modal(), '오른쪽 클릭');
    add('설정', '내 서버 · 텔레그램 · 동기화 · 백업', () => LC.srv.open(), '', '파일 백업 복원 내보내기');
    add('설정', '위험 설정: 1R을 금액으로 (계좌 · 한 번에 잃을 %)', () => LC.riskModal(), '', '리스크 손절 금액 R 달러');
    add('설정', '자동 백업 · 예전 설정으로 되돌리기', () => LC.snap.open(), '', '복원 복구 실수 되돌리기');
    add('설정', '단축키 보기', () => app.keysHelp(), '?');
    add('설정', '업데이트 내역', () => changelog.open(), '', '새 기능 변경 버전');
    add('설정', '처음 안내 다시 보기', () => app.tour(true));
    ['m', 'l', 'xl'].forEach(s => add('설정', '아이콘 크기: ' + ({ m:'보통', l:'크게', xl:'아주 크게' })[s], () => { store.set('iconSize', s); document.documentElement.dataset.ic = s; app.drawRail && app.drawRail() }));
    /* 그리기 도구 */
    Object.entries(LC.DRAW_TOOLS.NAMES).forEach(([k, n]) => add('도구', n + ' 그리기', () => app.setTool(k), ({ trend:'Alt T', hline:'Alt H', vline:'Alt V', fib:'Alt F', alert:'Alt A', rect:'Alt R' })[k], k === 'pos' ? '손절 익절 롱 숏' : ''));
    /* 분봉 */
    LC.TF.forEach(([k, n]) => add('분봉', n + '봉으로', () => { v.setTf(k); app.syncHeader() }, '', k));
    /* 지표 묶음과 지표 */
    (LC.indPick ? LC.indPick.PRESETS : []).forEach(s => add('묶음', '지표 묶음: ' + s.name, () => { [...v.inds].forEach(i => v.removeInd(i)); s.inds.forEach(x => { const d = D[x.key]; if(d && !(d.futuresOnly && v.market !== 'futures')) v.addInd(x.key) }); LC.toast('"' + s.name + '" 묶음으로 바꿨어요', 'ok') }, '바꾸기'));
    Object.keys(D).forEach(k => add('지표', D[k].label + (v && v.inds.some(i => i.key === k) ? ' 끄기' : ' 켜기'), () => { const on = v.inds.filter(i => i.key === k); if(on.length) on.forEach(i => v.removeInd(i)); else if(D[k].futuresOnly && v.market !== 'futures') LC.toast('선물 차트에서만 쓸 수 있는 지표예요'); else v.addInd(k) }, D[k].cat, k + ' ' + (D[k].desc || '') + ' ' + ((LC.indPick && Object.keys(LC.indPick.TAGS).filter(t => LC.indPick.TAGS[t].includes(k)).join(' ')) || '')));
    /* 종목 */
    ['futures', 'spot', 'hl'].forEach(m => Object.keys(app.tickers[m] || {}).forEach(s => { const t = app.tickers[m][s], nm = LC.assets.info(s, m)[0] || '';
      out.push({ kind: m === 'spot' ? '현물' : m === 'hl' ? 'HL' : '선물', name: LC.assets.base(s) + (nm ? ' · ' + nm : ''), run: () => app.openSymbol(s, m), hint: t && t.c ? LC.fmtPx(t.c) : '', key: (s + ' ' + nm).toLowerCase(), q: (t && t.q) || 0, sym: true }) }));
    return out;
  },
  open(){
    if(document.querySelector('.pal-bg')) return; const all = this.items(), recent = store.get('palRecent', []);
    const bg = document.createElement('div'); bg.className = 'pal-bg';
    bg.innerHTML = `<div class="pal" role="dialog" aria-label="무엇이든 찾기"><div class="pal-q"><svg viewBox="0 0 18 18"><circle cx="8" cy="8" r="5"/><path d="M12 12l4 4"/></svg><input id="palQ" placeholder="기능, 종목, 지표, 설정 찾기 · 예: 일지, 피보나치, eth, 15분" autocomplete="off" spellcheck="false"></div><div class="pal-l" id="palL"></div><div class="pal-f"><span><kbd>↑</kbd><kbd>↓</kbd> 고르기</span><span><kbd>Enter</kbd> 실행</span><span><kbd>Esc</kbd> 닫기</span></div></div>`;
    document.body.appendChild(bg); const q = bg.querySelector('#palQ'), L = bg.querySelector('#palL'); let sel = 0, shown = [];
    const close = () => { bg.remove(); document.removeEventListener('keydown', onKey, true) };
    const score = (it, words) => { let s = 0; for(const w of words){ const i = it.key.indexOf(w); if(i < 0) return -1; s += i === 0 ? 30 : it.key[i - 1] === ' ' ? 20 : 8 } if(it.sym) s += Math.min(12, Math.log10((it.q || 1) + 1)); else s += 6; return s };
    const draw = () => { const words = q.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      if(!words.length){ const rc = recent.map(n => all.find(i => i.name === n)).filter(Boolean); shown = [...rc, ...all.filter(i => !i.sym && i.kind !== '지표' && i.kind !== '분봉' && !rc.includes(i))].slice(0, 40) }
      else shown = all.map(it => [score(it, words), it]).filter(x => x[0] >= 0).sort((a, b) => b[0] - a[0]).slice(0, 40).map(x => x[1]);
      sel = Math.max(0, Math.min(sel, shown.length - 1));
      L.innerHTML = shown.map((it, i) => `<div class="pal-i ${i === sel ? 'on' : ''}" data-i="${i}"><em>${esc(it.kind)}</em><span>${esc(it.name)}</span><small>${esc(it.hint)}</small></div>`).join('') || `<div class="empty">"${esc(q.value)}"에 맞는 것이 없어요</div>`;
      const on = L.querySelector('.on'); if(on) on.scrollIntoView({ block:'nearest' }) };
    const run = i => { const it = shown[i]; if(!it) return; close(); if(!it.sym) store.set('palRecent', [it.name, ...recent.filter(n => n !== it.name)].slice(0, 5)); try{ it.run() }catch(e){ console.error(e) } };
    const onKey = e => { if(e.key === 'Escape'){ close(); e.stopPropagation(); e.preventDefault() } else if(e.key === 'ArrowDown'){ sel++; draw(); e.preventDefault() } else if(e.key === 'ArrowUp'){ sel--; draw(); e.preventDefault() } else if(e.key === 'Enter'){ run(sel); e.preventDefault() } };
    document.addEventListener('keydown', onKey, true); q.oninput = () => { sel = 0; draw() };
    bg.addEventListener('mousedown', e => { if(e.target === bg) close() }); L.onclick = e => { const r = e.target.closest('.pal-i'); if(r) run(+r.dataset.i) };
    draw(); q.focus();
  }
};

/* ── ② 설명 풍선: title이 붙은 곳에 마우스를 올리면 0.35초 뒤 깔끔한 풍선으로 보여 줘요 (기본 브라우저 풍선은 느리고 작아요) ── */
const tip = (() => { let el, timer, cur, lastOff = 0;
  const BAR = '#tools,#rail,.sel-bar,.tfly,.tg,#mDraw';
  const hide = () => { clearTimeout(timer); if(el && el.classList.contains('on')){ el.classList.remove('on'); lastOff = Date.now() } cur = null };
  const show = t => { const txt = t.dataset.tip; if(!txt || !t.isConnected) return; el = el || document.body.appendChild(Object.assign(document.createElement('div'), { id:'tip' }));
    const m = txt.match(/^(.*?)\s*\(([^()]{1,14})\)\s*$/), key = m && /^(Alt|Ctrl|Shift|Esc|Del|[A-Z/?]|\d)/.test(m[2]) ? m[2] : '';
    /* "이름 (설명)" 꼴이면 이름은 굵게, 설명은 아래 작은 줄로 */
    const d = !key && t.closest(BAR) && txt.match(/^([^()]{1,24}?)\s*\((.+)\)\s*$/);
    el.className = d ? 'two' : ''; el.id = 'tip';
    el.innerHTML = d ? `<b>${esc(d[1])}</b><small>${esc(d[2])}</small>` : esc(key ? m[1] : txt) + (key ? `<kbd>${esc(key)}</kbd>` : ''); el.classList.add('on');
    const r = t.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight, W = innerWidth, H = innerHeight; let x, y;
    if(r.left < 70 && r.height < 80){ x = r.right + 8; y = r.top + r.height / 2 - h / 2 }                 /* 왼쪽 도구 줄: 오른쪽에 */
    else if(r.right > W - 70 && r.height < 80){ x = r.left - w - 8; y = r.top + r.height / 2 - h / 2 }     /* 오른쪽 아이콘 줄: 왼쪽에 */
    else { x = r.left + r.width / 2 - w / 2; y = r.bottom + 8; if(y + h > H - 4) y = r.top - h - 8 }
    el.style.left = Math.max(6, Math.min(W - w - 6, x)) + 'px'; el.style.top = Math.max(6, Math.min(H - h - 6, y)) + 'px' };
  document.addEventListener('mouseover', e => { const t = e.target.closest && e.target.closest('[title],[data-tip]'); if(!t){ if(cur) hide(); return } if(t === cur) return; hide();
    if(t.hasAttribute('title')){ const s = t.getAttribute('title'); if(!s) return; t.dataset.tip = s; t.removeAttribute('title'); if(!t.getAttribute('aria-label')) t.setAttribute('aria-label', s) }
    if(matchMedia('(hover:none)').matches) return; cur = t;
    /* 도구 막대·오른쪽 아이콘 줄은 바로, 풍선이 막 닫힌 뒤 옆 단추로 옮겨 가도 바로 보여요 */
    const now = t.closest(BAR) || Date.now() - lastOff < 600; if(now) show(t); else timer = setTimeout(() => show(t), 300) }, true);
  ['mousedown', 'wheel', 'keydown', 'scroll'].forEach(ev => document.addEventListener(ev, hide, true)); window.addEventListener('blur', hide);
  return { hide } })();

/* ── ③ 업데이트 내역 ── */
const changelog = {
  open(){ const L = LC.CHANGELOG || []; store.set('clSeen', L[0] ? L[0].d : '');
    const dot = document.querySelector('.cl-dot'); if(dot) dot.remove();
    LC.modal('업데이트 내역', `<div class="cl">${L.map(e => `<section><h4><b>${esc(e.d)}</b>${esc(e.t)}</h4><ul>${e.items.map(i => `<li>${i[0] ? `<em class="cl-${i[0] === '새 기능' ? 'n' : i[0] === '고침' ? 'f' : 'c'}">${esc(i[0])}</em>` : ''}${esc(i[1])}</li>`).join('')}</ul></section>`).join('')}</div>`, null, 'mid') },
  unseen(){ const L = LC.CHANGELOG || []; return !!L[0] && store.get('clSeen', '') !== L[0].d }
};

/* ── ④ 1R을 금액으로: R은 "손절에 걸렸을 때 잃는 돈"을 1로 본 단위예요 ── */
LC.riskModal = () => { const c = Object.assign({ acct:'', pct:1 }, store.get('riskCfg', {}));
  LC.modal('위험 설정 · 1R을 금액으로', `<div class="ig"><p class="ig-d">R은 한 번 매매에서 <b>손절에 걸리면 잃는 돈</b>을 1로 본 단위예요. 그래서 +2R은 그 돈의 2배를 번 것, -0.05R은 그 돈의 5%만 잃은 것(거의 본전)이에요.</p>
    <div class="jf-g4" style="margin-top:14px;display:grid;grid-template-columns:1fr 1fr;gap:10px"><label style="display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--dim)">내 계좌 (USDT)<input class="inp num" id="rkA" type="number" min="0" step="any" value="${c.acct || ''}" placeholder="예: 5000"></label>
    <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--dim)">한 번에 잃어도 되는 %<input class="inp num" id="rkP" type="number" min="0" step="0.1" value="${c.pct || 1}"></label></div>
    <div class="rk-out" id="rkO"></div>
    <p class="ig-by">여기서 정한 값은 손절·익절 도구의 이름표(-1R = -$50)와 매매 일지의 권장 진입 규모에 같이 쓰여요. 이 기기에만 저장돼요.</p></div>`, mb => { const q = s => mb.querySelector(s);
    const draw = () => { const a = +q('#rkA').value || 0, p = +q('#rkP').value || 0, r = a * p / 100, f = x => (x < 0 ? '-' : '+') + '$' + Math.abs(x).toLocaleString('en-US', { maximumFractionDigits: Math.abs(x) < 100 ? 2 : 0 });
      q('#rkO').innerHTML = r ? [['-1R (손절)', -r], ['+1R', r], ['+2R', 2 * r], ['-0.05R (거의 본전)', -.05 * r]].map(([n, x]) => `<span>${n}</span><b class="${x < 0 ? 'down' : 'up'}">${f(x)}</b>`).join('') : '<span>계좌 금액을 넣으면</span><b>R이 얼마인지 보여 줘요</b>';
      store.set('riskCfg', { acct: a || null, pct: p || 1 }) };
    q('#rkA').oninput = q('#rkP').oninput = draw; draw() }) };
/* ── ⑤ 알림 설정: 한눈에 보기 · 공통 설정 · 최근 기록 ── */
LC.alertHub = () => { const KIND = [['price', '가격 · 작도선 알림', () => { const n = LC.srv && LC.srv.lineAlerts ? LC.srv.lineAlerts().length : 0; return n ? `걸어 둔 것 ${n}개` : '걸어 둔 것 없음 · 차트에서 Alt+A로 선을 그어요' }],
    ['ind', '지표 알림', () => { const n = LC.app.views.reduce((s, v) => s + v.inds.filter(i => i.style.alert).length, 0); return n ? `켜 둔 지표 ${n}개` : '지표 ⚙ 설정에서 켜요 (VWT · 슈퍼트렌드 · RSI)' }],
    ['wall', '호가 벽 알림', () => '큰 매수벽 · 매도벽이 가까이 생기거나 사라질 때']];
  const POS = [['tc', '위 가운데'], ['tr', '오른쪽 위'], ['tl', '왼쪽 위'], ['br', '오른쪽 아래']], hm = t => new Date(t).toLocaleTimeString('ko-KR', { timeZone:'Asia/Seoul', hour:'2-digit', minute:'2-digit', hour12:false });
  LC.modal('알림 설정', '<div class="ah" id="ahB"></div>', mb => { const B = mb.querySelector('#ahB');
    const draw = () => { const mute = store.get('alertMute', {}), vol = +store.get('alertVol', 0.6), pos = store.get('alertPos', 'tc'), q = +store.get('alertQuiet', 0), quiet = q > Date.now(), log = store.get('alertLog', []), perm = 'Notification' in window ? Notification.permission : 'none';
      B.innerHTML = `<h5>한눈에 보기</h5>${KIND.map(([k, n, d]) => `<div class="ah-r"><b>${n}</b><span>${esc(d())}</span><button class="ah-sw ${mute[k] ? '' : 'on'}" data-mute="${k}" title="${mute[k] ? '꺼짐: 기록에만 남아요' : '켜짐'}" aria-label="${n} 켜고 끄기"></button></div>`).join('')}
        <div class="ah-r"><b>잠깐 조용히</b><span>${quiet ? hm(q) + '까지 소리와 팝업 없이 기록만 남겨요' : '집중할 때 잠시 꺼 둬요. 기록에는 남아요'}</span><div class="ah-seg">${[[0, '끔'], [30, '30분'], [60, '1시간'], [240, '4시간']].map(([m, n]) => `<button data-quiet="${m}" class="${(!quiet && !m) ? 'on' : ''}">${n}</button>`).join('')}</div></div>
        <h5>시장 알림 <small style="font-weight:400">사이트가 열려 있는 동안 지켜봐요</small></h5>
        ${(() => { const c = LC.watch.cfg(), seg = (k, opts) => `<div class="ah-seg">${opts.map(([v, n]) => `<button data-wk="${k}" data-wv="${v}" class="${String(c[k]) === String(v) ? 'on' : ''}">${n}</button>`).join('')}</div>`, sw = k => `<button class="ah-sw ${c[k] ? 'on' : ''}" data-wsw="${k}" aria-label="켜고 끄기"></button>`;
          return `<div class="ah-r"><b>급등 · 급락</b><span>3분 안에 이만큼 움직이면 (거래대금 큰 선물 종목)</span>${seg('movePct', [[3, '3%'], [5, '5%'], [10, '10%']])}${seg('moveScope', [['all', '전체'], ['fav', '내 목록']])}${sw('move')}</div>
            <div class="ah-r"><b>큰 청산</b><span>한 번에 이 금액 이상 청산되면</span>${seg('liqUsd', [[5e5, '$50만'], [1e6, '$100만'], [5e6, '$500만']])}${sw('liq')}</div>
            <div class="ah-r"><b>김프 변화</b><span>BTC 김프가 최근 평균에서 이만큼 벗어나면${LC.watch.kpNow != null ? ' · 지금 ' + LC.watch.kpNow.toFixed(2) + '%' : ''}</span>${seg('kimpPp', [[1, '1%p'], [1.5, '1.5%p'], [3, '3%p']])}${sw('kimp')}</div>` })()}
        <h5>공통 설정</h5>
        <div class="ah-r"><b>소리 크기</b><input type="range" min="0" max="1" step="0.05" value="${vol}" id="ahVol" aria-label="알림 소리 크기"><span style="flex:none;width:38px;text-align:right" id="ahVolN">${vol ? Math.round(vol * 100) + '%' : '끔'}</span><button class="btn" id="ahTest">들어 보기</button></div>
        <div class="ah-r"><b>팝업 자리</b><span>차트 위에 뜨는 알림의 위치</span><div class="ah-seg">${POS.map(([k, n]) => `<button data-pos="${k}" class="${pos === k ? 'on' : ''}">${n}</button>`).join('')}</div></div>
        <div class="ah-r"><b>알림 한 줄 띠</b><span>방금 울린 알림을 차트 아래에 10분 동안 한 줄로 보여 줘요</span><button class="ah-sw ${store.get('alStrip', true) ? 'on' : ''}" id="ahStrip" aria-label="알림 한 줄 띠 켜고 끄기"></button></div>
        <div class="ah-r"><b>바탕화면 알림</b><span>${perm === 'granted' ? '다른 탭이나 창을 볼 때 알려 줘요' : perm === 'denied' ? '브라우저에서 막혀 있어요. 주소창 왼쪽 자물쇠에서 알림을 허용해 주세요' : perm === 'none' ? '이 브라우저는 지원하지 않아요' : '허용하면 다른 창을 볼 때도 알려 줘요'}</span>${perm === 'default' ? '<button class="btn" id="ahPerm">허용하기</button>' : perm === 'granted' ? `<button class="ah-sw ${store.get('alertDesk', true) ? 'on' : ''}" id="ahDesk" aria-label="바탕화면 알림 켜고 끄기"></button>` : ''}</div>
        <div class="ah-r"><b>창을 닫아도 받기</b><span>${LC.srv && LC.srv.on && store.get('srvTg', false) ? '텔레그램 연결됨' : '텔레그램을 연결하면 사이트를 꺼 둬도 와요'}</span><button class="btn" id="ahTg">텔레그램 설정</button></div>
        <h5>최근 울린 알림 ${log.length ? `<button class="btn" id="ahClr" style="float:right;margin-top:-6px">기록 지우기</button>` : ''}</h5>
        <div class="ah-log">${log.length ? log.map(l => `<div><time>${hm(l.t)}</time><em>${esc(l.tag)}</em><b>${esc(l.title)}</b><span>${esc(l.sub)}</span></div>`).join('') : '<div class="empty" style="justify-content:center;border:0">아직 울린 알림이 없어요</div>'}</div>
        <div class="row-end" style="margin-top:14px"><button class="btn pri" id="ahList">알림 만들기 · 걸어 둔 목록</button></div>` };
    B.onclick = e => { const t = e.target.closest('button'); if(!t) return;
      if(t.dataset.wsw){ LC.watch.set(t.dataset.wsw, !LC.watch.cfg()[t.dataset.wsw]); draw() } else if(t.dataset.wk){ LC.watch.set(t.dataset.wk, isNaN(+t.dataset.wv) ? t.dataset.wv : +t.dataset.wv); draw() }
      else if(t.dataset.mute){ const m = store.get('alertMute', {}); m[t.dataset.mute] = !m[t.dataset.mute]; store.set('alertMute', m); draw() }
      else if(t.dataset.quiet != null){ store.set('alertQuiet', +t.dataset.quiet ? Date.now() + t.dataset.quiet * 6e4 : 0); draw() }
      else if(t.dataset.pos){ store.set('alertPos', t.dataset.pos); draw(); LC.bigAlert({ tag:'미리 보기', title:'알림이 여기에 떠요', sub:'누르면 닫혀요', ms:2500, _test:true }) }
      else if(t.id === 'ahStrip'){ store.set('alStrip', !store.get('alStrip', true)); store.set('alStripHide', 0); LC.alStrip && LC.alStrip.draw(); draw() } else if(t.id === 'ahTest') LC.chime('alert'); else if(t.id === 'ahDesk'){ store.set('alertDesk', !store.get('alertDesk', true)); draw() }
      else if(t.id === 'ahPerm'){ try{ Notification.requestPermission().then(draw) }catch(_){} } else if(t.id === 'ahTg') LC.srv.open(); else if(t.id === 'ahClr'){ store.set('alertLog', []); draw() } else if(t.id === 'ahList') LC.srv.alerts() };
    B.oninput = e => { if(e.target.id === 'ahVol'){ const v = +e.target.value; store.set('alertVol', v); B.querySelector('#ahVolN').textContent = v ? Math.round(v * 100) + '%' : '끔' } };
    store.set('alertUnseen', false); window.dispatchEvent(new Event('lc-alert')); draw() }, 'mid') };
const alDot = () => { const b = $('btnAl'); if(!b) return; const d = b.querySelector('.al-dot'), on = store.get('alertUnseen', false); if(on && !d) b.insertAdjacentHTML('beforeend', '<i class="al-dot"></i>'); else if(!on && d) d.remove() };
window.addEventListener('lc-alert', alDot); window.addEventListener('DOMContentLoaded', alDot);

/* ── ⑥ 날짜로 이동 ── */
LC.gotoDate = () => { const v = LC.app.v; if(!v || !v.candles.length) return; const pad = n => String(n).padStart(2, '0'), d0 = new Date(Date.now() + 9 * 36e5), first = v.candles[0].time;
  LC.modal('날짜로 이동', `<div class="ig"><p class="ig-d">보고 싶은 날짜와 시각(한국 시간)을 고르면 그 봉이 화면 가운데로 와요.</p>
    <div style="display:flex;gap:10px;margin-top:14px"><input class="inp" type="datetime-local" id="gdT" value="${d0.getUTCFullYear()}-${pad(d0.getUTCMonth() + 1)}-${pad(d0.getUTCDate())}T09:00" style="flex:1"><button class="btn pri" id="gdGo">이동</button></div>
    <p class="ig-by" id="gdS">지금 불러온 가장 오래된 봉: ${new Date(first * 1000).toLocaleString('ko-KR', { timeZone:'Asia/Seoul', hour12:false })}</p></div>`, (mb, close) => {
    const go = async () => { const s = mb.querySelector('#gdT').value; if(!s) return; const t = Math.floor(Date.parse(s + ':00+09:00') / 1000), say = x => { mb.querySelector('#gdS').textContent = x };
      /* 아직 안 불러온 옛날이면 닿을 때까지 더 불러와요 (최대 12번) */
      for(let i = 0; i < 12 && v.candles[0].time > t; i++){ say(`옛날 봉을 불러오는 중… (${i + 1})`); const n0 = v.candles.length; try{ await v.loadMore() }catch(e){} await new Promise(r => setTimeout(r, 350)); if(v.candles.length === n0) break }
      const c = v.candles; if(c[0].time > t){ say('거기까지는 봉이 없거나 너무 멀어요. 더 큰 분봉으로 바꿔서 다시 해 보세요.'); return }
      let k = c.findIndex(b => b.time >= t); if(k < 0) k = c.length - 1; const ts = v.chart.timeScale(), r = ts.getVisibleLogicalRange(), w = r ? Math.max(40, r.to - r.from) : 120;
      ts.setVisibleLogicalRange({ from: k - w / 2, to: k + w / 2 }); close && close() };
    mb.querySelector('#gdGo').onclick = go; mb.querySelector('#gdT').onkeydown = e => { if(e.key === 'Enter') go() } }) };
/* ── ⑦ 자동 백업: 하루에 한 번, 그날 처음 열 때의 설정을 이 기기에 따로 담아 둬요 (최근 7일). 실수로 지웠을 때 되돌려요 ── */
LC.snap = {
  skip: k => /^lc_(errLog|alertLog|alertUnseen|snapDay|palRecent|clSeen)$/.test(k),
  day(){ return new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10) },
  collect(){ const d = {}; for(let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if(k && k.startsWith('lc_') && !this.skip(k)) d[k] = localStorage.getItem(k) } return d },
  async run(force){ const day = this.day(); if(!force && store.get('snapDay', '') === day) return false; const data = this.collect(); if(Object.keys(data).length < 3) return false;
    try{ await LC.idb.set('snap:' + day, { t: Date.now(), data }); let ix = (await LC.idb.get('snapIdx')) || []; ix = ix.filter(x => x !== day); ix.push(day); while(ix.length > 7){ const old = ix.shift(); await LC.idb.set('snap:' + old, null) } await LC.idb.set('snapIdx', ix); store.set('snapDay', day); return true }catch(e){ return false } },
  async restore(day){ const s = await LC.idb.get('snap:' + day); if(!s || !s.data) return false; await this.run(true).catch(() => {});   /* 되돌리기 전의 지금 상태도 오늘 치로 담아 둬요 */
    Object.keys(localStorage).filter(k => k.startsWith('lc_') && !this.skip(k)).forEach(k => { if(!(k in s.data)) localStorage.removeItem(k) }); Object.entries(s.data).forEach(([k, v]) => localStorage.setItem(k, v)); return true },
  async open(){ const ix = ((await LC.idb.get('snapIdx').catch(() => [])) || []).slice().reverse(), rows = [];
    for(const d of ix){ const s = await LC.idb.get('snap:' + d).catch(() => null); if(s && s.data) rows.push([d, s]) }
    const info = s => { let v = [], dr = 0, j = 0; try{ v = JSON.parse(s.data.lc_views || '[]') }catch(e){} Object.keys(s.data).forEach(k => { if(k.startsWith('lc_draw')) dr++; if(k === 'lc_journal'){ try{ j = JSON.parse(s.data[k]).length }catch(e){} } });
      return `${v[0] ? v[0].sym + ' · 지표 ' + ((v[0].inds || []).length) + '개' : ''}${dr ? ' · 그림 저장 ' + dr + '곳' : ''}${j ? ' · 일지 ' + j + '건' : ''} · 항목 ${Object.keys(s.data).length}개` };
    LC.modal('자동 백업', `<div class="ah"><p class="muted" style="margin:0 0 12px">하루에 한 번, 그날 처음 사이트를 열 때의 설정(지표, 그림, 알림선, 목록, 일지)을 이 기기에 따로 담아 둬요. 최근 7일 치가 남아요. 브라우저 자료를 통째로 지우면 같이 사라지니, 오래 둘 것은 파일 백업도 해 두세요.</p>
      ${rows.length ? rows.map(([d, s]) => `<div class="ah-r"><b>${esc(d)}</b><span>${esc(info(s))}</span><button class="btn" data-rs="${esc(d)}">이날로 되돌리기</button></div>`).join('') : '<div class="empty">아직 담아 둔 백업이 없어요. 내일부터 하루 한 번씩 쌓여요.</div>'}
      <div class="row-end" style="margin-top:14px"><button class="btn" id="snNow">지금 상태 담아 두기</button><button class="btn" id="snFile">파일로 백업 · 불러오기</button></div></div>`, (mb, close) => {
      mb.onclick = async e => { const b = e.target.closest('button'); if(!b) return;
        if(b.dataset.rs){ if(b.dataset.sure !== '1'){ b.dataset.sure = '1'; b.textContent = '한 번 더 누르면 되돌려요'; b.classList.add('pri'); return } b.textContent = '되돌리는 중…'; if(await this.restore(b.dataset.rs)){ LC.toast('되돌렸어요. 화면을 새로 열게요', 'ok'); setTimeout(() => location.reload(), 700) } else LC.toast('그 백업을 못 읽었어요') }
        else if(b.id === 'snNow'){ LC.toast(await this.run(true) ? '지금 상태를 오늘 백업으로 담았어요' : '담지 못했어요', 'ok'); close && close(); this.open() } else if(b.id === 'snFile'){ close && close(); LC.srv.open() } } }, 'mid') }
};
window.addEventListener('DOMContentLoaded', () => setTimeout(() => LC.snap.run(), 9000));
/* ── ⑧ 종목 비교: 다른 종목을 선으로 겹치고, 눈금을 퍼센트로 바꿔 같은 출발점에서 견줘요 (이 탭을 닫으면 사라져요) ── */
LC.compare = { COLS: ['#f0b90b', '#e05bd6', '#2ec4b6', '#ff9f43'],
  list(v){ return v._cmp = v._cmp || [] },
  async fetch(v, sym, lim){ const rows = await LC.getJSON(`${LC.EP[v.market].rest}/klines?symbol=${sym}&interval=${v.tf}&limit=${lim || 1000}`); return rows.map(k => ({ time: Math.floor(k[0] / 1000), value: +k[4] })) },
  async add(sym, v0, quiet){ const v = v0 || LC.app.v; if(!v) return; const say = (...a) => { if(!quiet) LC.toast(...a) }; if(v.market === 'hl') return say('하이퍼리퀴드 종목 차트에서는 아직 비교를 못 해요'); sym = sym.toUpperCase(); const L = this.list(v);
    if(sym === v.sym || L.some(x => x.sym === sym)) return say('이미 보고 있는 종목이에요'); if(L.length >= 4) return say('비교는 4개까지 돼요');
    let data; try{ data = await this.fetch(v, sym) }catch(e){ return say(sym + ' 봉을 못 받아왔어요. 종목 이름을 확인해 주세요') }
    const have = new Set(v.candles.map(b => b.time)); data = data.filter(d => have.has(d.time)); if(data.length < 5) return say('겹치는 구간이 없어요'); if(L.some(x => x.sym === sym)) return;
    const color = this.COLS.find(c => !L.some(x => x.color === c)) || this.COLS[0];
    const se = v.chart.addSeries(LightweightCharts.LineSeries, { color, lineWidth: 2, priceLineVisible: false, lastValueVisible: true, crosshairMarkerVisible: false, priceFormat:{ type:'price', precision: LC.autoPrec(data[data.length - 1].value), minMove: 1 / 10 ** LC.autoPrec(data[data.length - 1].value) } }, 0);
    se.setData(data); L.push({ sym, color, se, ck: v._ck, last: data[data.length - 1].value, first: data[0].value }); if(!v._cmpPct){ v._cmpPct = true; v.setPercent(true) } this.legend(v); this.watch(); this.persist(); say(LC.assets.base(sym) + ' 겹쳤어요. 눈금이 퍼센트로 바뀌어요', 'ok') },
  /* 비교 종목은 칸마다 기억해 두었다가 새로고침 뒤에 다시 겹쳐요 */
  persist(){ if(this._restoring) return; store.set('cmp', (LC.app.views || []).map(v => this.list(v).map(x => x.sym))) },
  restore(){ const saved = store.get('cmp', []); if(!Array.isArray(saved) || !saved.some(a => a && a.length)) return; this._restoring = true; const done = new Set(); let n = 0;
    const t = setInterval(async () => { const V = (LC.app && LC.app.views) || []; if(++n > 40 || (V.length && V.every((v, i) => done.has(i) || !(saved[i] || []).length))){ clearInterval(t); this._restoring = false; return }
      V.forEach((v, i) => { if(done.has(i) || !(saved[i] || []).length || !v.loadedSym || !v.candles.length) return; done.add(i); (async () => { for(const s of saved[i].slice(0, 4)) if(typeof s === 'string' && /^[A-Z0-9]{2,24}$/.test(s)) await this.add(s, v, true) })() }) }, 500) },
  remove(v, sym){ const L = this.list(v), i = L.findIndex(x => x.sym === sym); if(i < 0) return; try{ v.chart.removeSeries(L[i].se) }catch(e){} L.splice(i, 1); if(!L.length && v._cmpPct){ v._cmpPct = false; v.setPercent(false) } this.legend(v); this.persist() },
  legend(v){ let el = v.box.querySelector('.cmp-lg'); const L = this.list(v); if(!L.length){ if(el) el.remove(); return } if(!el){ el = document.createElement('div'); el.className = 'cmp-lg'; v.box.appendChild(el); el.onclick = e => { const b = e.target.closest('[data-x]'); if(b) this.remove(v, b.dataset.x) } }
    el.innerHTML = L.map(x => { const p = (x.last / x.first - 1) * 100; return `<span><i style="background:${x.color}"></i>${esc(LC.assets.base(x.sym))} <b class="num ${p >= 0 ? 'up' : 'down'}">${p >= 0 ? '+' : ''}${p.toFixed(2)}%</b><button data-x="${esc(x.sym)}" title="비교에서 빼기" aria-label="빼기">✕</button></span>` }).join('') },
  /* 15초마다 마지막 값을 고치고, 종목이나 분봉이 바뀌면 새로 받아요 (종목을 바꾸면 비교는 지워요) */
  watch(){ if(this._t) return;
    /* 분봉이나 종목이 바뀌면 예전 시각의 선이 차트 간격을 흐트러뜨리지 않게 바로 비워요 */
    setInterval(() => (LC.app.views || []).forEach(v => this.list(v).forEach(x => { if(x.ck !== v._ck && !x.cleared && v.loadedSym){ x.cleared = true; try{ x.se.setData([]) }catch(e){} this.tick(v) } })), 400);
    this._t = setInterval(() => (LC.app.views || []).forEach(v => this.tick(v)), 15000) },
  async tick(v){ { const L = this.list(v); if(!L.length || document.hidden || !v.loadedSym) return;
      for(const x of [...L]){ if(x.busy) continue; x.busy = true; try{ if(x.sym === v.sym){ this.remove(v, x.sym); continue }
          if(x.ck !== v._ck){ const have = new Set(v.candles.map(b => b.time)), d = (await this.fetch(v, x.sym)).filter(q => have.has(q.time)); if(d.length){ x.se.setData(d); x.first = d[0].value; x.last = d[d.length - 1].value } x.ck = v._ck; x.cleared = false }
          else { const d = await this.fetch(v, x.sym, 2), have = v.candles[v.candles.length - 1].time; d.filter(q => q.time <= have).forEach(q => { try{ x.se.update(q); x.last = q.value }catch(e){} }) } }catch(e){} finally{ x.busy = false } }
      this.legend(v) } },
  open(){ const v = LC.app.v; if(!v) return; const T = LC.app.tickers[v.market] || {}, top = Object.keys(T).filter(s => s !== v.sym).sort((a, b) => (T[b].q || 0) - (T[a].q || 0)).slice(0, 10);
    LC.modal('종목 비교', `<div class="ig"><p class="ig-d">다른 종목의 종가를 선으로 겹쳐서, 같은 출발점에서 누가 더 올랐는지 견줘 봐요. 지금 차트와 같은 시장(${v.market === 'spot' ? '현물' : '선물'}), 같은 분봉으로 그려요. 4개까지 돼요.</p>
      <div class="cmp-add"><input class="inp" id="cmQ" placeholder="종목 이름 (예: ETH, SOLUSDT)" autocomplete="off" spellcheck="false"><button class="btn pri" id="cmGo">겹치기</button></div>
      <div class="cmp-sug">${top.map(s => `<button data-s="${esc(s)}">${esc(LC.assets.base(s))}</button>`).join('')}</div>
      <p class="ig-by">눈금이 퍼센트로 바뀌어요. 비교를 모두 빼면 원래 가격 눈금으로 돌아가요. 차트 왼쪽 아래 이름표의 ✕로 뺄 수 있어요.</p></div>`, (mb, close) => { const q = mb.querySelector('#cmQ');
      const go = s => { s = (s || '').trim().toUpperCase(); if(!s) return; if(!T[s] && T[s + 'USDT']) s += 'USDT'; close && close(); this.add(s) };
      mb.querySelector('#cmGo').onclick = () => go(q.value); q.onkeydown = e => { if(e.key === 'Enter') go(q.value) }; mb.querySelector('.cmp-sug').onclick = e => { const b = e.target.closest('[data-s]'); if(b) go(b.dataset.s) }; q.focus() }) } };

/* ── ⑨ 화면 링크: 종목 · 시장 · 분봉에 더해 지표와 그림도 주소의 # 뒤에 담아요 (# 뒤는 서버로 가지 않아요).
   링크로 들어온 내용은 남이 만든 자료라서, 아는 지표·아는 그림 종류·숫자·색만 골라 받고, 적용 전에 꼭 물어봐요 ── */
LC.share = {
  b64(u){ let s = ''; for(let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') },
  unb64(s){ const b = atob(s.replace(/-/g, '+').replace(/_/g, '/')), u = new Uint8Array(b.length); for(let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u },
  async enc(obj){ const raw = new TextEncoder().encode(JSON.stringify(obj));
    if(typeof CompressionStream === 'function'){ try{ return 'z' + this.b64(new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer())) }catch(e){} } return 'j' + this.b64(raw) },
  async dec(s){ if(typeof s !== 'string' || s.length < 2 || s.length > 24000 || !/^[zj][A-Za-z0-9_-]+$/.test(s)) return null;
    try{ let u = this.unb64(s.slice(1)); if(s[0] === 'z') u = new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
      if(u.length > 300000) return null; return this.clean(JSON.parse(new TextDecoder().decode(u))) }catch(e){ return null } },
  COL: /^(#[0-9a-fA-F]{3,8}|rgba?\([\d\s.,%]{5,40}\))$/,
  /* 받을 것만 골라 새로 만들어요: 모르는 키·글자·알람은 버려요 */
  clean(o){ if(!o || typeof o !== 'object') return null; const num = x => typeof x === 'number' && isFinite(x), inds = [], draws = [], KIND = (LC.DRAW_TOOLS && LC.DRAW_TOOLS.NAMES) || {};
    (Array.isArray(o.i) ? o.i : []).slice(0, 20).forEach(x => { const D = x && typeof x.k === 'string' && Object.prototype.hasOwnProperty.call(LC.IND.DEFS, x.k) ? LC.IND.DEFS[x.k] : null; if(!D) return; const p = {};
      Object.keys(D.params || {}).forEach(k => { const val = x.p && x.p[k]; if(num(val) && num(D.params[k])) p[k] = val }); inds.push({ key: x.k, params: p, color: typeof x.c === 'string' && this.COL.test(x.c) ? x.c : undefined, hidden: !!x.h }) });
    (Array.isArray(o.d) ? o.d : []).slice(0, 60).forEach(x => { if(!x || typeof x.type !== 'string' || !Object.prototype.hasOwnProperty.call(KIND, x.type) || ['zoom', 'measure', 'alert'].includes(x.type) || !Array.isArray(x.pts) || !x.pts.length || x.pts.length > 6) return;
      const pts = x.pts.map(q => q && num(q.t) && num(q.p) ? { t: q.t, p: q.p } : null); if(pts.some(q => !q)) return; const it = { type: x.type, pts };
      if(typeof x.color === 'string' && this.COL.test(x.color)) it.color = x.color; if(num(x.width)) it.width = Math.max(1, Math.min(8, Math.round(x.width))); if(num(x.dash)) it.dash = Math.max(0, Math.min(4, Math.round(x.dash)));
      if(typeof x.text === 'string') it.text = x.text.slice(0, 120); if(num(x.size)) it.size = Math.max(8, Math.min(40, Math.round(x.size))); if(x.noBg === true) it.noBg = true; draws.push(it) });
    return { inds, draws } },
  pack(v, draw){ return { i: v.inds.map(i => ({ k: i.key, p: i.params, c: i.color, h: i.hidden ? 1 : 0 })), d: draw ? v.drawings.items.filter(x => !['alert'].includes(x.type)).slice(0, 60).map(x => ({ type: x.type, pts: (x.pts || []).map(q => ({ t: q.t, p: q.p })), color: x.color, width: x.width, dash: +x.dash || 0, text: x.text, size: x.size, noBg: x.noBg })) : [] } },
  apply(v, got){ [...v.inds].forEach(i => v.removeInd(i)); got.inds.forEach(i => v.addInd(i.key, i.params, i.color, i.hidden));
    const sig = x => x.type + JSON.stringify((x.pts || []).map(q => [q.t, q.p])), have = new Set(v.drawings.items.map(sig)); let n = 0; got.draws.forEach(d => { if(have.has(sig(d))) return; v.drawings.add({ ...d }); n++ }); v.drawings.sel = null; v.drawings.updateBar && v.drawings.updateBar(); v.app.save(); return n },
  /* 주소에 #c= 가 있으면 차트가 뜬 뒤에 한 번 물어봐요 */
  async incoming(){ const m = /^#c=([A-Za-z0-9_-]+)$/.exec(location.hash || ''); if(!m) return; history.replaceState(null, '', location.pathname + location.search); const got = await this.dec(m[1]); if(!got || (!got.inds.length && !got.draws.length)) return;
    let n = 0; const t = setInterval(() => { const v = LC.app && LC.app.v; if(++n > 60) return clearInterval(t); if(!v || !v.loadedSym) return; clearInterval(t);
      const names = got.inds.map(i => LC.IND.DEFS[i.key].label.split(' (')[0]).join(', ');
      LC.modal('링크에 담긴 지표와 그림', `<div class="ig"><p class="ig-d">이 링크에는 지표 ${got.inds.length}개${names ? ' (' + esc(names) + ')' : ''}와 그림 ${got.draws.length}개가 들어 있어요.</p>
        <p class="ig-by">적용하면 지금 차트의 지표가 링크의 지표로 바뀌고, 그림은 ${esc(LC.assets.base(v.sym))} 차트에 더해져요. 내 알림과 다른 종목의 그림은 그대로예요.</p>
        <div class="cmp-add" style="justify-content:flex-end;gap:8px"><button class="btn" id="shNo">종목만 볼게요</button><button class="btn pri" id="shYes">지표·그림 적용</button></div></div>`, (mb, close) => {
        mb.querySelector('#shNo').onclick = () => close && close(); mb.querySelector('#shYes').onclick = () => { close && close(); const k = this.apply(v, got); LC.toast(`지표 ${got.inds.length}개와 그림 ${k}개를 적용했어요`, 'ok') } }) }, 500) } };
LC.shareLink = async () => { const v = LC.app.v; if(!v) return; const base = location.origin + location.pathname + '?s=' + encodeURIComponent(v.sym) + '&m=' + v.market + '&t=' + v.tf;
  let nd = v.drawings.items.filter(x => x.type !== 'alert').length, code = await LC.share.enc(LC.share.pack(v, true)), cut = false; if(code.length > 6000){ code = await LC.share.enc(LC.share.pack(v, false)); cut = nd > 0; nd = 0 }
  const u = base + (code.length <= 6000 ? '#c=' + code : ''), ni = code.length <= 6000 ? v.inds.length : 0; LC.share.last = u;
  const done = () => LC.toast('링크를 복사했어요. ' + LC.assets.base(v.sym) + ' ' + ((LC.TF.find(x => x[0] === v.tf) || [, v.tf])[1]) + '봉' + (ni ? `, 지표 ${ni}개` : '') + (nd ? `, 그림 ${Math.min(nd, 60)}개` : '') + '가 담겼어요' + (cut ? ' (그림은 너무 많아서 뺐어요)' : ''), 'ok');
  try{ navigator.clipboard.writeText(u).then(done, () => LC.modal('화면 링크', `<input class="inp" style="width:100%" value="${esc(u)}" readonly onfocus="this.select()">`)) }catch(e){ LC.modal('화면 링크', `<input class="inp" style="width:100%" value="${esc(u)}" readonly onfocus="this.select()">`) } };
setTimeout(() => { LC.share.incoming(); LC.compare.restore() }, 1200);

/* ── ⑩ 목록 색 표시: 종목 줄을 오른쪽 클릭해 색을 붙여요 (관심 · 보유 · 주의처럼 내 뜻대로) ── */
LC.flags = { COLS: [['#f0616d', '빨강'], ['#f0a33b', '주황'], ['#3ddc97', '초록'], ['#5b9cf6', '파랑'], ['#b38cff', '보라']],
  paint(){ const F = store.get('lsFlag', {}); let st = document.getElementById('flagCss'); if(!st){ st = document.createElement('style'); st.id = 'flagCss'; document.head.appendChild(st) }
    st.textContent = Object.entries(F).filter(([k, c]) => /^[A-Za-z0-9:]+\|[a-z]+$/.test(k) && /^#[0-9a-f]{6}$/i.test(c)).map(([k, c]) => { const [s, m] = k.split('|'); return `.wrow[data-s="${s}"][data-m="${m}"]{box-shadow:inset 4px 0 0 ${c}}` }).join('') },
  set(s, m, c){ const F = store.get('lsFlag', {}); if(c) F[s + '|' + m] = c; else delete F[s + '|' + m]; store.set('lsFlag', F); this.paint() } };
document.addEventListener('contextmenu', e => { const r = e.target.closest && e.target.closest('.wrow[data-s]'); if(!r) return; e.preventDefault(); const s = r.dataset.s, m = r.dataset.m, cur = store.get('lsFlag', {})[s + '|' + m];
  LC.ctxMenu(e.clientX, e.clientY, [...LC.flags.COLS.map(([c, n]) => [(cur === c ? '✓ ' : '') + n + ' 표시', () => LC.flags.set(s, m, c)]), ...(cur ? [['표시 지우기', () => LC.flags.set(s, m, null)]] : []), '-', ['이 종목 겹쳐 비교', () => LC.compare.add(s)], ['새 탭으로 담기', () => { LC.app.openSymbol(s, m); setTimeout(() => $('ctabAdd').click(), 600) }]]) });
window.addEventListener('DOMContentLoaded', () => LC.flags.paint());
LC.palette = palette; LC.changelog = changelog;
document.addEventListener('keydown', e => {
  if((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k'){ e.preventDefault(); palette.open(); return }
  const tag = (e.target.tagName || '').toLowerCase(); if(tag === 'input' || tag === 'textarea' || tag === 'select' || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.modal-bg,.pal-bg')) return;
  if(e.key === 'i' || e.key === 'I' || e.key === 'ㅑ'){ LC.app && LC.app.indModal(); e.preventDefault() }
});
window.addEventListener('DOMContentLoaded', () => { const b = $('btnFind'); if(b) b.onclick = () => palette.open(); const c = $('btnLog2'); if(c){ c.onclick = () => changelog.open(); if(changelog.unseen()) c.insertAdjacentHTML('beforeend', '<i class="cl-dot"></i>') } });

/* 위 메뉴와 아래 줄이 좁아서 넘치면, 덜 중요한 것부터 차례로 숨겨요 (옆으로 밀어야 보이는 일이 없게).
   숨긴 기능은 Ctrl+K "무엇이든 찾기"에서 그대로 쓸 수 있어요. 창 너비나 오른쪽 창 너비가 바뀔 때마다 다시 맞춰요. */
const FIT = [
  ['header', [['#btnFind', 'c'], '#tabAdd2', '#btnFull', '#btnShot', '#hMk', '#btnTheme', 'header > .sep', '#typeSel', '#laySel,#btnSync,#btnSymLink', ['#tfs button:not(.on):not(.tf-more)', 'x', 1], '#btnSet', '#mkt', ['#btnInd,#btnAl', 'i'], '#hChg', 'header .brand']],
  /* 아래 줄: 위 메뉴에도 있는 단추(리플레이·백테스트·업데이트)부터 숨기고, 가격 정보와 %·log 눈금 단추는 끝까지 남겨요 */
  ['#bbar', ['#btnLog2', '#btnReplay2', '#btnBt2', '#tz', '#hNorm', '#bbar > .sep', '#connTxt', '#calChip', '#hTemp', ['#ranges button:not(.on)', 'x', 1], '#clock', '#bbar .stat:not(#fundBox)', '#fundBox', '#btnPct,#btnLog']] ];
/* 표시는 data-fit 속성으로 해요 (class는 가격 색처럼 다른 코드가 통째로 바꾸는 곳이 있어서). 세 번째 값이 1이면 뒤에서부터 하나씩 숨겨요 */
const fitRow = (sel, order) => { const el = document.querySelector(sel); if(!el || el.offsetParent === null) return; const all = el.querySelectorAll('[data-fit]'); const over = () => el.scrollWidth > el.clientWidth + 1;
  if(!all.length && !over()) return; all.forEach(x => x.removeAttribute('data-fit'));
  for(const o of order){ if(!over()) break; const [q, cls, each] = Array.isArray(o) ? o : [o, 'x']; const list = [...document.querySelectorAll(q)];
    if(each){ for(let i = list.length - 1; i >= 0 && over(); i--) list[i].dataset.fit = cls } else list.forEach(x => { x.dataset.fit = cls }) }
  /* 뒤에 숨긴 것 때문에 자리가 남았으면, 앞에서 숨긴 것 중 다시 들어가는 건 되살려요 (나중 것부터) */
  for(const o of [...order].reverse()){ if(Array.isArray(o) && o[2]) continue; const [q] = Array.isArray(o) ? o : [o]; const list = [...el.querySelectorAll(q)].filter(x => x.dataset.fit); if(!list.length) continue;
    list.forEach(x => x.removeAttribute('data-fit')); if(over()) list.forEach(x => { x.dataset.fit = Array.isArray(o) ? o[1] : 'x' }) } };
/* 휴대폰에서는 Ctrl+K가 없으니 숨기지 않고 예전처럼 옆으로 밀어서 봐요 */
/* 숨긴 버튼은 위 메뉴 끝의 ⋯ 하나에 모아요 (Ctrl+K를 몰라도 찾을 수 있게) */
const hiddenCtl = () => [...document.querySelectorAll('header [data-fit="x"], #bbar [data-fit="x"]')].filter(e => (e.tagName === 'BUTTON' || e.tagName === 'SELECT') && !e.hidden && !e.closest('#tfs') && !e.closest('#ranges'));
const moreName = e => ((e.getAttribute('aria-label') || e.title || e.innerText || '').split(/[(:·]/)[0].trim() || e.innerText.trim() || e.id);
LC.fitBars = () => { const mb = document.getElementById('btnMore'); if(innerWidth <= 760 || (LC.app && LC.app.isPhone)){ document.querySelectorAll('header [data-fit], #bbar [data-fit]').forEach(x => x.removeAttribute('data-fit')); if(mb) mb.hidden = true; return }
  if(mb && mb.hidden && document.querySelector('header [data-fit], #bbar [data-fit]')){ mb.hidden = false; document.querySelectorAll('header [data-fit]').forEach(x => x.removeAttribute('data-fit')) }
  FIT.forEach(([s, o]) => { try{ fitRow(s, o) }catch(e){} }); if(mb){ const n = hiddenCtl().length; if(!n && !mb.hidden){ mb.hidden = true } else if(n && mb.hidden){ mb.hidden = false; try{ fitRow(FIT[0][0], FIT[0][1]) }catch(e){} } } };
document.addEventListener('click', e => { const mb = e.target.closest && e.target.closest('#btnMore'); if(!mb) return; e.stopPropagation(); const r = mb.getBoundingClientRect(), items = [];
  hiddenCtl().forEach(el => { if(el.tagName === 'SELECT'){ [...el.options].forEach(o => items.push([(el.value === o.value ? '✓ ' : '') + moreName(el) + ': ' + o.textContent, () => { el.value = o.value; el.dispatchEvent(new Event('change', { bubbles: true })) }])) } else items.push([moreName(el), () => el.click()]) });
  if(document.querySelector('#btnFind[data-fit]')) items.unshift(['무엇이든 찾기 (Ctrl K)', () => document.getElementById('btnFind').click()]);
  LC.ctxMenu(Math.max(8, r.right - 220), r.bottom + 4, items) });
{ let t; const run = () => { clearTimeout(t); t = setTimeout(LC.fitBars, 80) }; window.addEventListener('resize', run); document.addEventListener('DOMContentLoaded', () => setTimeout(LC.fitBars, 1200));
  if(window.ResizeObserver){ const ro = new ResizeObserver(run); setTimeout(() => ['header', '#bbar'].forEach(q => { const e = document.querySelector(q); if(e) ro.observe(e) }), 800) }
  if(window.MutationObserver) setTimeout(() => ['#tfs', '#ranges'].forEach(q => { const e = document.querySelector(q); if(e) new MutationObserver(run).observe(e, { childList: true }) }), 800);
  setInterval(() => { if(!document.hidden) LC.fitBars() }, 3000); setTimeout(LC.fitBars, 2500) }
})();
