/* 공용 도구: 저장소, 포맷, 거래소 주소, 웹소켓, 소리, 알림창 */
window.LC = window.LC || {};
LC.FONT = "-apple-system, BlinkMacSystemFont, 'Trebuchet MS', Roboto, Ubuntu, 'Noto Sans KR', 'Malgun Gothic', sans-serif";
LC.panels = LC.panels || [];
/* 다음 화면 차례에 한 번 불러요. 탭이 숨거나 창이 가려지면 화면 차례가 아예 오지 않아서, 그때는 ms 뒤에 타이머로 불러요.
   (화면 차례만 기다리면 탭을 옮기는 순간에 걸려 있던 일이 돌아올 때까지 멈춰서, 그동안 차트의 가격 · 지표 알림이 안 와요) */
LC.onFrame = (fn, ms = 1000) => { let raf = 0, tm = 0, done = false; const go = () => { if(done) return; done = true; clearTimeout(tm); if(raf) cancelAnimationFrame(raf); fn() };
  tm = setTimeout(go, document.hidden ? Math.min(ms, 250) : ms); if(!document.hidden) raf = requestAnimationFrame(go) };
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
/* 지금 차트를 끌거나 넘기는 중인지 (손가락을 대고 있는 동안, 손을 뗀 뒤 미끄러지는 동안까지). 지표 · 스캐너 계산이나 옛 봉 붙이기처럼 한 번에 오래 걸리는 일은
   이때를 피해서 해요. 느린 휴대폰에서는 그런 일 하나가 0.1~0.4초라, 끄는 중에 하면 차트가 뚝뚝 끊겨요 */
(() => {
  const M = { f: 0, fAt: -1e9, at: -1e9, use: -1e9 }, cap = { capture: true, passive: true }, on = (k, f) => document.addEventListener(k, f, cap), now = () => performance.now(), chart = e => e.target && e.target.closest && e.target.closest('.cv,.tv-lightweight-charts');
  /* f 차트에 댄 손가락 수, fAt 그 손가락이 마지막으로 움직인 때, at 차트가 마지막으로 움직인 때, use 사람이 마지막으로 차트를 만진 때.
     손을 떼는 신호를 못 받는 일이 있어도 6초 넘게 안 움직이면 뗀 것으로 봐요 */
  LC.moving = (rest = 160) => (M.f > 0 && now() - M.fAt < 6000) || now() - M.at < rest;
  /* 차트의 보이는 구간이 바뀔 때마다 불러요. 사람이 만진 지 3초 안에 바뀐 것만 끄는 중으로 봐요 (새 봉이나 단추로 옮겨 간 것은 빼요) */
  LC.moved = () => { if(now() - M.use < 3000) M.at = now() };
  /* rest(ms) 동안 안 움직일 때까지 기다려요. max(ms)가 지나거나 must()가 참이면 만지는 중이어도 이어서 해요 */
  LC.still = async (max, must, rest) => { const t = now(); while(LC.moving(rest) && now() - t < max && !(must && must())) await new Promise(r => setTimeout(r, 50)) };
  on('pointermove', e => { if(e.pointerType === 'mouse' && e.buttons && chart(e)) M.at = M.use = now() });
  on('wheel', e => { if(chart(e)) M.at = M.use = now() });
  /* 차트 라이브러리는 손을 댄 지 0.24초가 되면 "꾹 누르기"로 보고 십자선을 띄워요. 그런데 그 사이 화면이 멈춰 있었으면 밀려 있는 손가락 움직임보다 그 시계를 먼저 봐서,
     끌었는데도 십자선이 뜨고 한 번 톡 누를 때까지 끌어도 안 움직였어요. 그래서 시계가 늦게 울렸으면 밀린 움직임을 받을 틈을 한 번 주고, 그 사이 끌었거나 손을 뗐으면 없던 일로 해요 */
  let G = null, S0 = null; const LONG = 240, back = () => { if(S0){ window.setTimeout = S0; S0 = null } };
  on('touchstart', e => { back(); if(G) G.off = true; G = null; if(!chart(e)) return; M.f = e.touches.length; M.fAt = M.use = now(); if(M.f !== 1) return;
    const t = e.touches[0], g = G = { x: t.pageX, y: t.pageY, off: false }, t0 = now(), st = S0 = window.setTimeout;
    window.setTimeout = (f, ms, ...a) => { if(ms !== LONG) return st(f, ms, ...a); let due = t0 + LONG, k = 0;
      const go = () => { if(k && g.off) return; if(now() - due > 20 && k++ < 8){ due = now() + 60; st(go, 60) } else f(...a) }; return st(go, ms) }; st(back, 0) });
  document.addEventListener('touchstart', back, { passive: true });
  on('touchmove', e => { if(!M.f) return; M.fAt = now(); const t = e.touches[0]; if(G && t && Math.abs(t.pageX - G.x) + Math.abs(t.pageY - G.y) >= 5) G.off = true });
  ['touchend', 'touchcancel'].forEach(k => on(k, e => { if(G) G.off = true; if(M.f){ M.f = e.touches.length; M.at = M.use = now() } }));
})();
(() => {
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
/* 밖에서 받은 글(뉴스 제목 · X 글)을 보통 글자로 바꿔요. nl이면 <br>을 줄바꿈으로 남기고, 아니면 빈칸을 하나로 줄여요.
   이 페이지의 요소에 innerHTML로 넣어 읽으면, 화면에 붙이지 않아도 그림 태그의 onerror 같은 코드가 돌아요. 그래서 태그를 먼저 다 지우고, &amp; 같은 글자 표시만 따로 만든 문서에서 풀어요 */
const plain = (h, nl) => { let t = String(h == null ? '' : h);
  if(t.includes('<')) t = t.replace(/<br\s*\/?>/gi, nl ? '\n' : ' ').replace(/<(script|style|noscript|template)\b[\s\S]*?(?:<\/\1\s*>|$)/gi, '').replace(/<[a-z\/!?][^>]*(?:>|$)/gi, '');
  if(t.includes('&')) t = new DOMParser().parseFromString(t.replace(/</g, '&lt;'), 'text/html').documentElement.textContent || '';
  return (nl ? t.replace(/\s+\n/g, '\n') : t.replace(/\s+/g, ' ')).trim() };
/* 밖에서 받은 주소로 가는 <a>의 속성. http(s) 주소가 아니면(누르면 코드가 도는 javascript: 주소 등) 빈 글자라서 눌러도 아무 일이 없어요 */
const link = u => { const s = String(u == null ? '' : u).trim(); return /^https?:\/\/[^\s/]/i.test(s) ? ` href="${esc(s)}" target="_blank" rel="noopener"` : '' };
const store = {
  get(k, d){ try{ const v = localStorage.getItem('lc_'+k); return v ? JSON.parse(v) : d }catch(e){ return d } },
  set(k, v){ const n = 'lc_' + k; try{ const s = JSON.stringify(v); if(localStorage.getItem(n) === s) return true; localStorage.setItem(n, s) }catch(e){ storeFull(k); return false } marks.touch(n); return true }
};
/* 여러 항목을 한꺼번에 적어요: { 열쇠: 글 }, 지울 것은 undefined. 저장 공간이 모자라면 모두 처음대로 돌려놓고 false */
const putAll = o => { const E = Object.entries(o), was = E.map(([k]) => [k, localStorage.getItem(k)]);
  try{ E.forEach(([k, v]) => v === undefined && localStorage.removeItem(k)); E.forEach(([k, v]) => { if(v !== undefined && localStorage.getItem(k) !== v) localStorage.setItem(k, v) }); return true }
  catch(e){ was.forEach(([k]) => localStorage.removeItem(k)); was.forEach(([k, v]) => { try{ if(v !== null) localStorage.setItem(k, v) }catch(x){} }); return false } };
/* 차트 칸(종목 · 시간 단위 · 켠 지표)을 적는 이름. 휴대폰은 따로 적어요: 같은 이름을 쓰면 휴대폰에서 종목만 바꿔도 휴대폰의 지표가 PC의 지표를 덮어요 */
const VIEWS = ['views', 'viewsM'], phoneDev = matchMedia('(pointer:coarse)').matches && Math.min(screen.width, screen.height) < 600;
const viewsKey = VIEWS[+phoneDev], viewsOther = VIEWS[+!phoneDev];
/* 이 기기에만 두는 값. JUNK: 내 서버 연결(srv) · 잠깐 담아 둔 시세와 글 · 오류 기록처럼 다른 기기와 맞추지도, 백업 파일에 넣지도 않는 것. 성적 기록(sigLog)은 파일에는 넣고 맞추지만 않아요 */
const JUNK = 'srv|errLog|newsSeen|cgMeta|cgInfo_|trCache|calCache|hlWhales|jrImg|snapDay';
/* 항목마다 바꾼 시각: lc_srvT = { 열쇠: [시각, 그때 값의 지문] }. 다른 기기와 맞출 때 나중에 바꾼 것이 남게 하는 데 써요 (js/sync.js).
   지문이 지금 값과 다르면 시각을 안 적는 길(옛 화면 등)로 바뀐 것이에요. 그림과 일지는 기록마다 시각(upd)이 있어서 지문을 안 적어요.
   화면을 열고 아직 아무것도 누르지 않았으면 사용자가 바꾼 것이 아니에요 (새 판에 맞춰 고쳐 적은 것 등). 그때는 전에 적힌 시각을 그대로 둬요 */
const marks = { K: 'lc_srvT', junk: new RegExp('^lc_(' + JUNK + ')'), local: new RegExp('^lc_(' + JUNK + '|sigLog)'), wait: new Map(), acted: false, on: null,
  read(){ try{ const T = JSON.parse(localStorage.getItem(this.K)); return T && typeof T === 'object' && !Array.isArray(T) ? T : {} }catch(e){ return {} } },
  write(T){ try{ localStorage.setItem(this.K, JSON.stringify(T)) }catch(e){} },
  print(k){ if(/^lc_(journal$|dr_)/.test(k)) return 0; const v = localStorage.getItem(k); return v === null ? '' : hash(v) },
  touch(k){ if(this.local.test(k) || k === 'lc_tomb') return; this.wait.set(k, this.acted ? now() : 0); clearTimeout(this.tm); this.tm = setTimeout(() => this.flush(), 400); this.on && this.on(k) },
  flush(){ clearTimeout(this.tm); if(!this.wait.size) return; const T = this.read(); this.wait.forEach((t, k) => { T[k] = [Math.max(t, +(T[k] || [])[0] || 0), this.print(k)] }); this.wait.clear(); this.write(T) } };
['pointerdown', 'keydown', 'touchstart'].forEach(t => window.addEventListener(t, () => { marks.acted = true }, { capture: true, passive: true, once: true }));
window.addEventListener('pagehide', () => marks.flush()); document.addEventListener('visibilitychange', () => { if(document.hidden) marks.flush() });
/* 창을 여러 개 열어 두면 저장값을 다른 창이 바꿀 수 있어요.
   onStore: 다른 창이 바꾸면 불러요. re는 lc_를 뗀 이름에 맞춰 봐요
   live: 값을 들고 있다가 통째로 저장하는 곳에 써요. 쓰기 전에 다른 창이 바꿨으면 다시 읽어서, 옛 값으로 덮어쓰지 않아요 */
const onStore = (re, fn) => window.addEventListener('storage', e => { if(e.storageArea === localStorage && e.key && e.key.startsWith('lc_') && re.test(e.key.slice(3))) fn(e.key.slice(3)) });
const live = (k, first) => { let raw, v, read = false; const now = () => localStorage.getItem('lc_' + k);
  return { get(){ const r = now(); if(!read || r !== raw){ read = true; raw = r; v = store.get(k, null) || first() } return v }, set(x){ read = true; v = x; const ok = store.set(k, x); if(ok) raw = now(); return ok } } };
/* 글 → 짧은 지문: 같은 글이면 어느 기기에서나 같아요 (비밀을 지키는 용도가 아니에요) */
const hash = s => { let a = 0xdeadbeef, b = 0x41c6ce57; for(let i = 0; i < s.length; i++){ const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677) }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909); return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36) };
/* 저장된 목록(그림 · 일지)을 읽어요. 번호(id)가 없는 옛 기록에는 내용으로 정한 번호를 붙여요: 어느 창, 어느 기기에서 읽어도 같은 번호라야 서로 견줄 수 있어요 */
const idList = raw => { let L; try{ L = JSON.parse(raw) }catch(e){} L = (Array.isArray(L) ? L : []).filter(x => x && typeof x === 'object'); const had = new Set(L.map(x => x.id).filter(Boolean));
  L.forEach(x => { if(x.id) return; const h = 'h' + hash(JSON.stringify({ ...x, id: undefined })); let id = h, n = 1; while(had.has(id)) id = h + '_' + ++n; had.add(id); x.id = id }); return L };
/* 지금 시각(ms). 기기 시계가 틀어져 있으면 내 서버의 시각에 맞춰요 (어느 기기의 것이 새것인지 가릴 때 써요) */
const now = () => Date.now() + (+store.get('srvSkew', 0) || 0);
/* 고치거나 지운 시각: 지금. 다만 시계가 뒤로 맞춰졌어도 앞선 기록들(t)보다는 늦게 적어서, 나중에 한 일이 늘 새것이 되게 해요 */
const after = (...t) => Math.max(now(), ...t.map(x => (+x || 0) + 1));
/* 브라우저 저장 공간(약 5MB)이 차서 저장이 안 되면 30초에 한 번 알려요 */
let fullAt = 0;
function storeFull(k){ if(Date.now() - fullAt < 30000) return; fullAt = Date.now();
  setTimeout(() => LC.toast && LC.toast('저장 공간이 가득 차서 방금 바꾼 내용을 저장하지 못했어요 (' + k + '). 작도 목록이나 일지에서 안 쓰는 것을 지워 주세요.', 'alert', 9000)) }
/* 큰 자료(일지 차트 그림)는 IndexedDB에 둬요. 용량이 훨씬 커요 */
const idb = (() => { let p;
  const open = () => p || (p = new Promise((res, rej) => { if(!window.indexedDB) return rej(new Error('no idb')); const r = indexedDB.open('wuho', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error) }));
  const run = (mode, fn) => open().then(db => new Promise((res, rej) => { const t = db.transaction('kv', mode), q = fn(t.objectStore('kv')); t.oncomplete = () => res(q && q.result); t.onerror = t.onabort = () => rej(t.error) }));
  /* 읽고 고쳐서 넣기를 한 번에: 그 사이 다른 창이 넣은 것을 잃지 않아요. fn은 지금 값을 받아 새 값을 바로 돌려줘요 */
  const change = (k, fn) => open().then(db => new Promise((res, rej) => { const t = db.transaction('kv', 'readwrite'), s = t.objectStore('kv'), q = s.get(k); let v;
    q.onsuccess = () => { try{ v = fn(q.result); s.put(v, k) }catch(e){ rej(e); t.abort() } }; t.oncomplete = () => res(v); t.onerror = t.onabort = () => rej(t.error) }));
  return { get: k => run('readonly', s => s.get(k)), set: (k, v) => run('readwrite', s => s.put(v, k)), change, del: k => run('readwrite', s => s.delete(k)), keys: () => run('readonly', s => s.getAllKeys ? s.getAllKeys() : null) } })();
const TF = [['5s','5초'],['15s','15초'],['1m','1분'],['3m','3분'],['5m','5분'],['15m','15분'],['30m','30분'],['1h','1시간'],['2h','2시간'],['4h','4시간'],['6h','6시간'],['8h','8시간'],['12h','12시간'],['1d','1일'],['3d','3일'],['1w','1주'],['1M','1달']];
/* 1달은 날 수가 달마다 달라서 30일로 어림해요. 봉이 끝나는 시각은 tfEnd로 정확히 셈해요 */
const TFMS = {'5s':5e3,'15s':15e3,'1m':6e4,'3m':18e4,'5m':3e5,'15m':9e5,'30m':18e5,'1h':36e5,'2h':72e5,'4h':144e5,'6h':216e5,'8h':288e5,'12h':432e5,'1d':864e5,'3d':2592e5,'1w':6048e5,'1M':2592e6};
/* 봉 하나가 끝나는(다음 봉이 시작하는) 시각(ms). t = 그 봉의 시작 시각(초). 1달봉은 다음 달 1일 0시(UTC) */
const tfEnd = (tf, t) => { if(tf === '1M'){ const d = new Date(t * 1000); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) } return t * 1000 + (TFMS[tf] || 6e4) };
/* 거래소마다 없는 분봉: 하이퍼리퀴드는 6시간봉이 없어요 (바이비트 예비 시세는 8시간·3일봉이 없어서 그때는 예비 없이 바이낸스만 써요) */
/* 사람이 친 분봉 글자를 분봉 열쇠로: "15" → 15m, "60" → 1h, "240" → 4h, "4h" · "4시간" → 4h, "1d" · "d" · "일봉" → 1d, "1M" · "월봉" → 1M, "5s" · "5초" → 5s. 모르면 null */
const parseTf = raw => { let t = String(raw || '').trim().replace(/\s+/g, '').replace(/봉$/, ''); if(!t) return null;
  if(/^\d+$/.test(t)){ const n = +t, M = { 1:'1m', 3:'3m', 5:'5m', 15:'15m', 30:'30m', 60:'1h', 120:'2h', 240:'4h', 360:'6h', 480:'8h', 720:'12h', 1440:'1d' }; return M[n] || null }
  if(/^(1?M|월|1?달|1?개월)$/.test(t)) return '1M';
  const m = t.toLowerCase().match(/^(\d*)(s|초|m|min|분|h|시간|시|d|일|w|주)$/); if(!m) return null;
  const n = m[1] === '' ? 1 : +m[1], u = { s:'s', 초:'s', m:'m', min:'m', 분:'m', h:'h', 시간:'h', 시:'h', d:'d', 일:'d', w:'w', 주:'w' }[m[2]];
  const k = n + u, alt = u === 'm' && n % 60 === 0 ? (n / 60) + 'h' : u === 'h' && n === 24 ? '1d' : u === 'd' && n === 7 ? '1w' : k;
  return TFMS[k] ? k : TFMS[alt] ? alt : null };
const tfOk = (market, tf) => !(market === 'hl' && (tf === '6h' || tf === '5s' || tf === '15s'));
const EP = {
  futures:{ rest:'https://fapi.binance.com/fapi/v1', data:'https://fapi.binance.com/futures/data',
            ws:'wss://fstream.binance.com/market/ws', wsPub:'wss://fstream.binance.com/public/ws' },
  hl:{ rest:'', ws:'', wsPub:'' },
  spot:{ rest:'https://api.binance.com/api/v3', ws:'wss://stream.binance.com:9443/ws', wsPub:'wss://stream.binance.com:9443/ws' }
};
const autoPrec = v => { v = Math.abs(v); return v>=1000?1 : v>=100?2 : v>=1?3 : v>=0.01?5 : 7 };
/* 숫자 모양: 소수 자릿수마다 서식을 한 번만 만들어 다시 써요 (매번 새로 만들면 시세가 들어올 때 이 함수가 CPU를 가장 많이 썼어요) */
const NFC = new Map();
const fmtN = (v, d) => { if(v == null || isNaN(v)) return '-'; let f = NFC.get(d); if(!f){ f = new Intl.NumberFormat('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }); if(NFC.size < 40) NFC.set(d, f) } return f.format(Number(v)) };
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
   다른 브라우저나 휴대폰이 같은 인터넷으로 쓴 양은 여기서 보이지 않아요. 그런데도 429를 받았으면 남이 쓰고 있다는 뜻이라, 15분 동안 내 몫을 60%로 줄여요.
   같은 주소를 동시에 부르면 한 번만 보내고, 전체 종목 시세처럼 큰 목록은 20초 동안 기억해서 다른 탭과도 나눠 써요. */
const RL = { 'fapi.binance.com': [1400, 2000], 'api.binance.com': [3500, 5000] };
const lsJ = (k, d) => { try{ const v = localStorage.getItem(k); return v ? JSON.parse(v) : d }catch(e){ return d } };
const lsS = (k, v) => { try{ localStorage.setItem(k, JSON.stringify(v)) }catch(e){} };
const coolUntil = {}, coolMsg = {};
const easeOf = host => (+lsJ('lcx:ease:' + host, 0) || 0) > Date.now() ? .6 : 1;
/* 안내에 쓰는 이름: 주소 대신 거래소 · 자료 이름으로. 받침이 있으면 "이", 없으면 "가" */
const HOSTS = [[/binance/, '바이낸스'], [/upbit/, '업비트'], [/bithumb/, '빗썸'], [/bybit/, '바이비트'], [/okx/, 'OKX'], [/bitget/, '비트겟'], [/gate/, '게이트'], [/hyperliquid/, '하이퍼리퀴드'], [/coingecko/, '코인게코'], [/coinbase/, '코인베이스'], [/polymarket/, '폴리마켓'], [/llama/, '디파이라마'], [/mempool/, '멤풀'], [/etherscan/, '이더스캔'], [/deribit/, '데리비트']];
const hostNm = h => (HOSTS.find(([r]) => r.test(h)) || [0, h])[1], iga = w => { const c = w.charCodeAt(w.length - 1) - 0xAC00; return c >= 0 && c < 11172 && c % 28 ? '이' : '가' };
const coolOf = host => Math.max(coolUntil[host] || 0, +lsJ('lcx:cool:' + host, 0) || 0);
function setCool(host, until, why){ until = Math.min(until, Date.now() + 3 * 864e5); coolUntil[host] = Math.max(coolUntil[host] || 0, until);
  if(until > (+lsJ('lcx:cool:' + host, 0) || 0)) lsS('lcx:cool:' + host, until); lsS('lcx:ease:' + host, until + 15 * 6e4);
  const mk = 'lcx:coolMsg:' + host, last = Math.max(coolMsg[host] || 0, +lsJ(mk, 0) || 0);
  if(Date.now() - last > 5 * 6e4){ coolMsg[host] = Date.now(); lsS(mk, Date.now()); const d = new Date(until), hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`, who = hostNm(host);
    setTimeout(() => LC.toast && LC.toast(`${who}${iga(who)} ${why === 418 ? '요청이 너무 많다고 잠깐 막아서' : '요청이 많다고 해서'} ${hm}까지 새 요청을 쉬어요. ${who === '바이낸스' ? '가격은 실시간 연결로 계속 들어와요.' : '그동안 이곳 자료만 예전 값으로 보일 수 있어요.'}`, 'alert', 9000)) }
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
async function slot(host, w, pri){ const t0 = Date.now();
  for(;;){ if(coolOf(host) > Date.now()) throw coolErr(); const cap = RL[host][pri ? 1 : 0] * easeOf(host);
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
const netEase = (host = 'fapi.binance.com') => easeOf(host) < 1;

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
  /* 연결은 살아 있는데 한동안(기본 90초, 봉 스트림은 20초) 아무 소식이 없으면 멈춘 것으로 보고 다시 연결해요 (탭을 안 볼 땐 90초까지 기다려요) */
  const stale = opt.stale || 90000;
  const dog = setInterval(() => { if(closed){ clearInterval(dog); return } if(ws && ws.readyState === 1 && Date.now() - Math.max(last, visAt) > (document.hidden ? Math.max(stale, 90000) : stale)){ last = Date.now(); try{ ws.close() }catch(e){} } }, Math.min(15000, stale / 2));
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
function toast(msg, cls = '', ms = 5000, go){
  let box = $('toasts');
  if(!box){ box = document.createElement('div'); box.id = 'toasts'; document.body.appendChild(box) }
  const t = document.createElement('div'); t.className = 'toast ' + cls; t.textContent = msg;
  t.onclick = () => { t.remove(); if(go) go() };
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
/* 알림 설정의 "잠깐 조용히" 중인지. 목록에 쌓는 건 그대로 하고 팝업과 소리만 쉬어요 */
const alertHush = () => +store.get('alertQuiet', 0) > Date.now();
/* 짧은 한 번 소리도 알림 설정의 소리 크기 · 소리 끔 · "잠깐 조용히"를 따라요 (소리 크기 60%일 때 vol 그대로) */
function ping(freq, dur = .15, vol = .12){ const v = Math.max(0, Math.min(1, +store.get('alertVol', 0.6))); if(!v || alertHush() || store.get('alertTone', 'auto') === 'off') return; beep(freq, dur, vol * v / .6) }
let bigQ = [], bigOn = false;
/* 알림 종류: 가격·작도선 / 지표 / 내가 든 것 / 호가 벽. 종류별로 끄거나, 잠깐 조용히 해 둘 수 있고, 울린 건 기록에 남아요 */
const alKind = o => o.tag === '호가 벽' ? 'wall' : o.tag === '급등락' ? 'move' : o.tag === '거래 몰림' ? 'spike' : o.tag === '가격 벌어짐' ? 'gap' : o.tag === '청산' ? 'liq' : o.tag === '김프' ? 'kimp' : o.tag === '내가 든 것' ? 'held' : o.tag && !/^(추세선 )?알림$/.test(o.tag) && / 알림$/.test(o.tag) ? 'ind' : 'price';
/* 울린 기록은 두 무리로 나눠서 남겨요: 시장 알림(급등락 · 거래 몰림 · 가격 벌어짐 · 청산 · 김프 · 호가 벽)은 새것 40개, 나머지(신호 · 가격 · 내가 든 것)는 120개.
   함께 세면 급등락이 하루에 60개씩 쌓여서 신호와 가격 알림이 기록에서 밀려나요 */
const alMk = k => /^(move|spike|gap|liq|kimp|wall)$/.test(k || ''), alTrim = L => { let a = 0, b = 0; return L.filter(x => alMk(x.k) ? ++a <= 40 : ++b <= 120) };
/* 알림을 눌렀을 때 갈 곳: 정해 준 곳(go) → 스캐너 신호면 그 시간봉 · 지표로 연 차트(sig) → 그 코인 차트. 이미 그 차트를 보고 있으면 없음 */
function alGo(o){ const A = LC.app, v = A && A.v, m = o.m || 'futures'; if(o.go) return { t:'자세히 보기', tip:'누르면 그 창을 열어요', f: o.go }; if(!o.sym || !v) return null; const c = LC.assets ? LC.assets.base(o.sym) : o.sym;
  if(o.sig) return { t:`${c} 신호 차트 보기`, tip:'누르면 이 신호의 시간봉과 지표로 차트를 열어요', f: () => A.openSig({ ...o.sig, s: o.sym, m }) }; return v.sym === o.sym && v.market === m ? null : { t:`${c} 차트 보기`, tip:'누르면 이 코인 차트를 열어요', f: () => A.openSymbol(o.sym, m) } }
function bigAlert(o){
  const kind = alKind(o), mute = store.get('alertMute', {}), night = kind === 'ind' && !!LC.night && LC.night.is(), quiet = alertHush() || night;   /* 밤 신호 모아 두기를 켰으면 밤의 신호는 기록에만 남겨요 (js/night.js가 아침에 한 번에 알려요) */
  if(o._test){ bigQ.push(o); if(!bigOn) bigNext(); return }
  try{ const L = store.get('alertLog', []); L.unshift({ t: Date.now(), k: kind, tag: o.tag || '알림', title: o.title, sub: o.sub || '', ...(o.list && o.list.length ? { list: (o.full || o.list).slice(0, 60).map(x => String(x).slice(0, 240)) } : {}), ...(o.sym ? { s: o.sym, m: o.m || 'futures' } : {}), ...(o.sym && o.sig ? { g: o.sig } : {}), ...(night ? { q: 1 } : {}) }); store.set('alertLog', alTrim(L)); store.set('alertUnseen', true); window.dispatchEvent(new Event('lc-alert')) }catch(e){}
  if(mute[kind] || quiet) return;
  chime(o.tone || 'alert');
  try{ if(document.hidden && store.get('alertDesk', true) && 'Notification' in window && Notification.permission === 'granted'){ const n = new Notification(`${o.tag ? '[' + o.tag + '] ' : ''}${o.title}`, { body: `${o.dirText ? o.dirText + ' · ' : ''}${o.sub || ''}${o.list && o.list.length ? '\n' + o.list.slice(0, 6).join('\n') : ''}`, tag: 'wuho-' + (o.tag || 'a'), renotify: true });
    /* 바탕화면 알림을 누르면 이 탭으로 돌아와서 그 코인 차트(또는 그 창)를 열어요 */
    n.onclick = () => { try{ window.focus(); n.close(); const g = alGo(o); if(g) g.f() }catch(e){} } } }catch(e){}
  if(store.get('alertBig', true) === false){ toast(`${o.tag ? '[' + o.tag + '] ' : ''}${o.title}${o.sub ? ' · ' + o.sub : ''}`, o.dir === 'down' ? 'err' : 'ok', 5000, () => { const g = alGo(o); if(g) g.f() }); return }   /* 차트 위 큰 알림 끔 → 작은 알림만 */
  bigQ.push(o); if(!bigOn) bigNext() }
function bigNext(){
  const o = bigQ.shift(); document.body.classList.toggle('has-bigal', !!o); if(!o){ bigOn = false; return } bigOn = true; const g = o._test ? null : alGo(o);
  const host = document.querySelector('.main') || document.body, el = document.createElement('div'), wide = !!(o.list && o.list.length); el.className = 'bigal ' + (o.dir || '') + (wide ? ' wide' : '') + ' p-' + store.get('alertPos', 'tc');
  el.innerHTML = `${o.tag ? `<span class="ba-tag">${esc(o.tag)}</span>` : ''}<b class="ba-t">${esc(o.title)}</b><span class="ba-s">${o.dirText ? `<i class="ba-d">${esc(o.dirText)}</i>` : ''}${esc(o.sub || '')}</span>${o.list && o.list.length ? `<span class="ba-l">${o.list.slice(0, 10).map(esc).join('<br>')}${o.list.length > 10 ? `<br>외 ${o.list.length - 10}줄${o.go ? ' · 누르면 모두 볼 수 있어요' : ''}` : ''}</span>` : ''}${g ? `<span class="ba-g">${esc(g.t)} ›</span>` : ''}<button class="ba-x" aria-label="알림 닫기" title="닫기">✕</button>`;
  el.title = g ? g.tip : '누르면 닫혀요'; host.appendChild(el); requestAnimationFrame(() => el.classList.add('in'));
  const end = () => { if(!el.isConnected) return; el.classList.remove('in'); setTimeout(() => { el.remove(); bigNext() }, 250) };
  el.onclick = e => { end(); if(g && !e.target.closest('.ba-x')) try{ g.f() }catch(_){} };
  /* 마우스를 올려 두면 읽는 중이라고 보고 기다려요 */
  let tm = setTimeout(end, o.ms || 6500); el.onmouseenter = () => clearTimeout(tm); el.onmouseleave = () => { clearTimeout(tm); tm = setTimeout(end, 2500) } }
/* 브라우저는 사용자가 한 번 누른 뒤에야 소리를 허락해요. 첫 클릭 때 소리 장치를 깨워 두면, 다른 탭을 볼 때도 알림 소리가 나요.
   처음 켤 때 느린 휴대폰은 화면이 0.05초쯤 멈춰요. 그래서 손가락은 닿을 때가 아니라 톡 눌렀을 때, 끌기만 했으면 손을 떼고 잠깐 뒤에 켜요 */
const wake = () => { try{ actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if(actx.state === 'suspended') actx.resume() }catch(e){} }, WK = { capture:true, passive:true };
['click', 'keydown'].forEach(ev => document.addEventListener(ev, wake, WK)); document.addEventListener('pointerdown', e => { if(e.pointerType !== 'touch') wake() }, WK);
document.addEventListener('touchend', () => { if(!actx || actx.state === 'suspended') setTimeout(() => LC.still(5000).then(wake), 400) }, WK);
/* 글이 여러 줄이면 첫 줄 아래에 목록으로 보여 줘요 */
function notify(title, body, o = {}){
  const [sub, ...list] = String(body).split('\n');
  bigAlert({ tag: o.tag || '알림', title, sub, ...(list.length ? { list } : {}), dir: o.dir || '', dirText: o.dirText || '', tone: o.tone || 'alert', sym: o.sym, m: o.m });
}
/* 가격 눈금 숫자: 눈금끼리 필요한 만큼만 소수점을 써요 (58400.0 → 58400, 0.0012는 그대로). 한 눈금에 소수가 있으면 모두 같은 자리로 맞춰요 */
function tickFmt(ps){ let d = 0, mx = 0; for(const p of ps) if(isFinite(p)) mx = Math.max(mx, Math.abs(p));
  /* 천만이 넘는 눈금(미결제약정 · 누적 거래량 같은 지표)은 8000000000 대신 8B · 25M처럼 줄여 써요. 코인 가격은 이만큼 크지 않아요 */
  if(mx >= 1e7){ const u = mx >= 1e9 ? 1e9 : 1e6, sx = u === 1e9 ? 'B' : 'M'; for(const p of ps){ if(!isFinite(p)) continue; const q = p / u; let k = 0; while(k < 3 && Math.abs(Math.round(q * 10 ** k) / 10 ** k - q) > Math.max(1, Math.abs(q)) * 1e-9) k++; if(k > d) d = k }
    return ps.map(p => !isFinite(p) ? '' : p === 0 ? '0' : (p / u).toFixed(d) + sx) }
  for(const p of ps){ if(!isFinite(p)) continue; let k = 0; while(k < 10 && Math.abs(Math.round(p * 10 ** k) / 10 ** k - p) > Math.max(1, Math.abs(p)) * 1e-9) k++; if(k > d) d = k }
  return ps.map(p => isFinite(p) ? p.toFixed(d) : '') }
/* 공용 모달 */
function modal(title, html, onMount, wide, onClose){
  const bg = document.createElement('div'); bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal ${wide === true ? 'wide' : wide || ''}" role="dialog" aria-label="${esc(title)}"><div class="mh"><b>${esc(title)}</b><button class="x" aria-label="닫기">✕</button></div><div class="mb">${html}</div></div>`;
  let shut = false; const close = () => { if(shut) return; shut = true; bg.remove(); document.removeEventListener('keydown', onKey); onClose && onClose() };
  const onKey = e => { if(e.key === 'Escape') close() };
  bg.addEventListener('mousedown', e => { if(e.target === bg) close() });
  bg.querySelector('.x').onclick = close; bg._close = close;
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
Object.assign(LC, { alMk, alertHush, ping, tickFmt, health, hmark, clockSkew, tradeHub, tStr, tStrTxt, idb, fetchT, bigAlert, chime, skel, $, esc, plain, link, store, viewsKey, viewsOther, putAll, marks, onStore, live, hash, idList, now, after, TF, TFMS, tfEnd, tfOk, parseTf, EP, autoPrec, fmtN, fmtPx, fmtBig, fmtPct, fmtChg, pad, fmtClock, fmtDur, getJSON, netCool, netUsed, netEase, openWS, beep, toast, notify, modal, download });
})();
