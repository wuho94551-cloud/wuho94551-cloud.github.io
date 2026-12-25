/* 내 도우미 서버(Cloudflare Workers) 연결: 텔레그램 가격 알림, 영어 뉴스 번역, 설정 동기화, 막힌 거래소 공지 */
(() => {
const { store, esc } = LC;
LC.bus = LC.bus || { h:{}, on(k, f){ (this.h[k] = this.h[k] || []).push(f) }, emit(k, d){ (this.h[k] || []).forEach(f => { try{ f(d) }catch(e){ console.error(e) } }) } };
const NOSYNC = /^lc_(newsSeen|cgMeta|trCache|srv|jrImg|sigLog)/;   /* 일지 그림은 커서 이 기기에만 */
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
/* 사이트가 기대하는 서버 버전. 이보다 낮으면 새 서버 코드로 바꾸라고 알려요 (자동 업데이트를 켜 두면 GitHub의 "서버 코드 올리기" 작업이 대신 올려요: tools/worker-deploy.js) */
const REPO = 'https://github.com/wuho94551-cloud/wuho94551-cloud.github.io', SECRET = 'CLOUDFLARE_API_TOKEN', HOWUP = v => `내 서버 창에서 자동 업데이트를 켜거나 새 코드(v${v})를 복사해 Cloudflare에 붙여 넣으면`;
/* 이름과 권한(서버 코드 · 저장소 고치기, 계정 보기)을 미리 채운 Cloudflare 토큰 화면. 계정 보기가 있어서 계정 ID를 따로 안 넣어도 돼요 */
const TOKURL = 'https://dash.cloudflare.com/profile/api-tokens?permissionGroupKeys=' + encodeURIComponent(JSON.stringify([['workers_scripts', 'edit'], ['workers_kv_storage', 'edit'], ['account_settings', 'read']].map(([key, type]) => ({ key, type })))) + '&accountId=%2A&zoneId=all&name=wuho-auto-update';
/* 웹 푸시 키를 주고받는 base64url */
const b64u = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
const NEED_V = '2.6', oldV = i => !!(i && i.ok !== false && (parseFloat(i.v) || 0) < parseFloat(NEED_V));
/* 옛 서버에서 새 코드로 바꾸면 달라지는 것: v1.8 전이면 웹 푸시·X 피드, v2.0 전이면 스윕 롱·투매·엘리엇 알림, v2.0이면 하락장 숏 신호, v2.1이면 박스 스윕 숏 목표 4R · 엘리엇 오전 9시 정리, v2.2면 통합4H의 파동 · 누르면 그 신호의 차트로, v2.3이면 근거와 밤 신호, v2.5면 스윕 숏 얹기 · 손절 옮기기와 상대강도 목록 */
const newIn = i => { const v = parseFloat(i && i.v) || 0; return v < 1.8 ? '텔레그램 없이 휴대폰·PC로 알림(웹 푸시)을 받고, X 피드도 최신 글을 받아요' : v < 2 ? '사이트를 닫아도 박스 스윕 · 시장 투매 · 투매 반등 A · 엘리엇 · 추세 돌파 숏 알림을 받을 수 있어요' : v < 2.1 ? '사이트를 닫아도 하락장 숏 신호(추세 돌파 · 박스 스윕 4시간봉 · 엘리엇)와 시장 바뀜 알림이 와요' : v >= 2.4 ? '박스 스윕 숏(4시간봉)은 한 번 더 얹을 자리와 손절을 옮길 때도 알려 주고, 사이트를 닫아도 월요일 오전 9시에 상대강도 새 목록이 와요' : v >= 2.3 ? '신호 알림에 같은 방향인 다른 규칙과 반대 신호가 적히고, 밤에 난 신호를 모아 두었다가 아침에 한 번에 받을 수 있어요' : `${v < 2.2 ? '박스 스윕 숏 알림이 새 목표(4R)로 오고, 사이트를 닫아도 엘리엇 오전 9시 정리(걸어 둘 주문 · 빼야 할 주문)가 와요. 또 ' : ''}사이트를 닫아도 통합4H의 파동 신호를 받을 수 있고, 휴대폰 알림을 누르면 그 신호가 난 차트가 바로 열려요` };
const S = LC.srv = {
  need: NEED_V,
  get url(){ return (store.get('srvUrl', '') || '').replace(/\/+$/, '') },
  get code(){ return store.get('srvCode', '') },
  get on(){ return !!this.url },
  /* 휴대폰 연결 링크: 사이트 주소#link=코드@서버 주소. #뒤라 어느 서버에도 보내지지 않아요. 코드처럼 비밀이에요 */
  linkOf(){ return location.origin + location.pathname.replace(/[^/]*$/, '') + '#link=' + this.code + '@' + this.url.replace(/^https:\/\//, '') },
  parseLink(t){ const m = String(t || '').trim().match(/(?:#link=|^)([A-Za-z2-9]{10})@([A-Za-z0-9.-]+\.[A-Za-z]{2,}(?::\d+)?(?:\/[\w./-]*)?)\s*$/); return m ? { c: m[1].toUpperCase(), u: 'https://' + m[2].replace(/\/+$/, '') } : null },
  async linkUse(L){ store.set('srvUrl', L.u); this.info = null; await this.check(); const n = await this.download(L.c); sessionStorage.srvLinked = n; return n },
  info: store.get('srvInfo', null),
  async api(path, opt = {}){
    if(!this.on) throw new Error('서버 주소가 없어요');
    const r = await LC.fetchT(this.url + path, { ...opt, headers: { 'content-type': 'application/json', ...(opt.headers || {}) }, body: opt.body && typeof opt.body !== 'string' ? JSON.stringify(opt.body) : opt.body }, opt.ms || 20000);
    const d = await r.json().catch(() => ({})); if(!r.ok) throw new Error(d.error || ('서버 응답 ' + r.status)); return d;
  },
  /* 내 지표 스캐너 알림을 텔레그램으로 (사이트가 열려 있을 때) */
  /* 서버는 글 하나를 1,500자(v2.2 전에는 400자)에서 잘라요. 긴 글은 줄 단위로 나눠 보내요.
     서버 v2.4부터는 글에 담긴 새 신호의 진입 · 손절 · 목표(q)도 같이 보내요. 밤에 모아 두었다가 아침 글을 만들 때 써요. gs = 신호가 여럿인 글의 신호들 (하나면 sig에서) */
  pushSig(items){ if(!this.on || !this.code || !store.get('srvPush', false) || !items.length) return; const max = this.atLeast(2.2) ? 1500 : 390, nq = this.atLeast(2.4), L = items.flatMap(({ gs, q, ...x }) => { const o = []; if(nq && x.k !== 'held'){ const Q = q || LC.night.forSrv(gs || (x.sig && x.sig.t ? [{ s: x.sym, ...x.sig }] : [])); if(Q.length) x.q = Q } String(x.text).split('\n').forEach(l => { const k = o.length - 1; if(k >= 0 && o[k].length + 1 + l.length <= max) o[k] += '\n' + l; else o.push(l.slice(0, max)) }); return o.map(text => ({ ...x, text })) });
    this.api('/push/' + this.code, { method: 'POST', body: { items: L.slice(0, 10) } }).catch(() => {}) },
  /* 스캐너 탭에서 정하는 값: 서버도 같은 값으로 알려요. 탭에서 바꾸면 2초 뒤에 서버 설정에도 적어요 (그 서버 알림을 켜 둔 때만)
     돌파 탭의 자리 규칙: tbn 자리 수 · tbb 그중 B급 · tbs 매매 시작일 · tbx 뺄 코인 · tbk 첫 단계 위험 % · tbu 위험 단계 자동 · tbt 버틸 낙폭 % (계좌 금액은 보내지 않아요) / 상대강도 탭의 목록 규칙: rsn 한쪽 종목 수 · rsp 한쪽 합계 % · rsk 손절 ATR 배수 · rsc 직접 적은 종목 */
  tbOpt(){ const T = LC.tbScan; return { tbn: T.max(), tbb: T.maxB(), tbs: T.cfg.start, tbx: [...T.skips()].join(','), tbk: T.risk0(), tbu: T.cfg.step !== false, tbt: T.tol() } },
  rsOpt(){ const C = LC.rs14.cfg(); return { rsn: C.n, rsp: C.side, rsk: C.atr, rsc: C.own ? C.names.join(',') : '' } },
  optSync(){ clearTimeout(this._opm); this._opm = setTimeout(async () => { const q = this.optDiff(); if(!q || !this.code) return;
      try{ const d = await this.api('/opt/' + this.code, { method: 'PUT', body: { ...this.remote.opt, ...q } }); if(d && d.opt) this.remote.opt = d.opt }catch(e){} }, 2000) },
  /* 서버에 적힌 값이 탭과 다르면 보낼 값, 같으면 null (돌파는 서버 v2.1부터. v2.5 전에는 자리 수만, v2.6 전에는 위험 단계 없이 알아들어요) */
  optDiff(){ const o = this.remote && this.remote.opt, d = (q, K = Object.keys(q)) => K.some(k => String(o[k] == null ? '' : o[k]) !== String(q[k])) ? q : null; if(!o) return null;
    const a = o.tb === true && this.atLeast(2.1) ? d(this.tbOpt(), this.atLeast(2.6) ? undefined : this.atLeast(2.5) ? ['tbn', 'tbb', 'tbs', 'tbx'] : ['tbn']) : null, b = o.rs === true && this.atLeast(2.6) ? d(this.rsOpt()) : null; return a || b ? { ...a, ...b } : null },
  /* 서버가 v보다 낮지 않은지 (아직 확인 전이면 false) */
  atLeast(v){ return this.on && !!this.info && this.info.ok !== false && (parseFloat(this.info.v) || 0) >= v },
  async check(){ const d = await this.api('/health'); this.info = d; store.set('srvInfo', d); return d },

  /* 웹 푸시 (서버 v1.8): 텔레그램 없이 이 기기로 알림. 아이폰·아이패드는 홈 화면에 추가한 앱(iOS 16.4 이상)에서만 돼요 */
  get wpOk(){ return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && window.isSecureContext !== false },
  get iosHome(){ return /iP(hone|ad|od)/.test(navigator.userAgent) && !navigator.standalone && !matchMedia('(display-mode: standalone)').matches },
  devName(){ const u = navigator.userAgent, os = /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) ? 'iPad' : /Android/.test(u) ? 'Android' : /Mac/.test(u) ? 'Mac' : /Windows/.test(u) ? 'Windows' : 'PC';
    return os + ' ' + (/Edg\//.test(u) ? 'Edge' : /SamsungBrowser/.test(u) ? '삼성 인터넷' : /Firefox|FxiOS/.test(u) ? 'Firefox' : /CriOS|Chrome/.test(u) ? 'Chrome' : /Safari/.test(u) ? 'Safari' : '') },
  swReady(){ return Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(new Error('알림 도우미(서비스 워커)가 아직 준비되지 않았어요. 새로 고친 뒤 다시 눌러 주세요')), 8000))]) },
  /* 서버 공개키로 구독하고(키가 바뀌었으면 다시) 서버에 올려요 */
  async wpSub(){ const { key } = await this.api('/wp/key'), reg = await this.swReady();
    let sub = await reg.pushManager.getSubscription();
    if(sub && sub.options && sub.options.applicationServerKey && b64u(sub.options.applicationServerKey) !== key){ await sub.unsubscribe().catch(() => {}); sub = null }
    if(!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64u(key) });
    const j = sub.toJSON(), d = await this.api('/wp/' + this.code, { method: 'PUT', body: { sub: { endpoint: j.endpoint, keys: j.keys }, dev: this.devName(), key } });
    store.set('srvWpAt', Date.now()); return d },
  async wpOn(){
    if(!this.wpOk) throw new Error(this.iosHome ? '아이폰·아이패드는 Safari 공유 버튼 → "홈 화면에 추가"로 연 앱에서 켤 수 있어요 (iOS 16.4 이상)' : '이 브라우저는 웹 푸시를 받지 못해요');
    if(!this.on) throw new Error('먼저 서버 주소를 넣고 연결 확인을 눌러 주세요');
    const perm = await Notification.requestPermission();   /* 누른 바로 그때 물어야 아이폰에서도 떠요 */
    if(perm !== 'granted') throw new Error(perm === 'denied' ? '알림이 막혀 있어요. 브라우저의 사이트 설정에서 알림을 허용한 뒤 다시 눌러 주세요' : '알림 허용을 눌러 주세요');
    let i = this.info; if(!i || !i.wp) i = await this.check();
    if(!i.wp) throw new Error(`서버 코드가 옛 버전(v${i.v || '?'})이에요. ${HOWUP(NEED_V)} 켤 수 있어요`);
    if(!this.code) await this.newCode();
    const d = await this.wpSub(); store.set('srvWp', true); store.set('srvTg', true); this.pushAlerts(); return d },
  async wpOff(){ store.set('srvWp', false); let ep = null;
    try{ const reg = await this.swReady(), sub = await reg.pushManager.getSubscription(); if(sub){ ep = sub.endpoint; await sub.unsubscribe() } }catch(e){}
    if(this.on && this.code && ep) await this.api('/wp/' + this.code, { method: 'DELETE', body: { endpoint: ep } }).catch(() => {}) },
  /* 켜 둔 기기는 하루에 한 번 구독을 다시 올려요 (브라우저가 구독 주소를 바꿔도 이어지게) */
  wpKeep(){ if(!store.get('srvWp', false) || !this.wpOk || !this.on || !this.code || Notification.permission !== 'granted' || Date.now() - store.get('srvWpAt', 0) < 864e5) return;
    this.wpSub().catch(e => console.warn('웹 푸시 다시 올리기 실패', e)) },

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
        const lv = +it.pts[0].p; out.push({ id: it.id, sym, m, kind: 'price', lv, fired: !!it.fired, dir: it.dir || (px ? (px < lv ? 'up' : 'dn') : null), name: LC.assets ? LC.assets.base(sym) : sym, alt: this.altOf(sym, m), line: true, ...(it.note ? { note: String(it.note).slice(0, 80) } : {}) }) });
      if(dirty) localStorage.setItem(k, JSON.stringify(items)) }
    return out },
  /* 다른 창(스캐너 등)에서 알림선 걸기: 그 종목 차트에 가로 알림선을 넣고 서버로 올려요. 같은 자리에 이미 있으면 false */
  addAlert(sym, m, lv, px, note){ if(!(lv > 0)) return false; const k = 'dr_' + sym, items = store.get(k, []), app = LC.app;
    if(items.some(x => x.type === 'alert' && !x.fired && x.pts && x.pts[0] && Math.abs(x.pts[0].p - lv) <= lv * 1e-6)) return false;
    items.push({ type: 'alert', id: this.newId(), ...(px > 0 ? { dir: px < lv ? 'up' : 'dn' } : {}), pts: [{ t: Math.floor(Date.now() / 1000), p: lv }], color: '#ff9f1c', ...(note ? { note } : {}) });
    store.set(k, items); app && app.views && app.views.forEach(o => o.sym === sym && o.drawings && o.drawings.load()); this.pushAlerts(); return true },
  get conds(){ return store.get('condAlerts', []) },
  set conds(v){ store.set('condAlerts', v); this.pushAlerts() },
  /* 매매 일지에서 진행 중인 기록의 손절가·목표가도 서버 알림으로 */
  journalAlerts(){ if(!store.get('jrTg', true)) return [];
    return (store.get('journal', []) || []).filter(r => r.status === 'open' && r.entry && r.sym).flatMap(r => { const long = r.side !== 'short', m = r.m || 'futures', nm = LC.assets ? LC.assets.base(r.sym) : r.sym, o = [];
      if(r.sig && LC.held) return LC.held.alarms(r).map(q => ({ id: q.id, sym:r.sym, m, kind:'price', lv: q.lv, dir: long === !!q.up ? 'up' : 'dn', name:nm, alt:this.altOf(r.sym, m), note: q.note }));   /* "내가 든 것"으로 표시한 신호: 옮긴 손절과 다음 목표, 닿으면 할 일 */
      if(r.stop) o.push({ id:'j' + r.id + 's', sym:r.sym, m, kind:'price', lv:r.stop, dir: long ? 'dn' : 'up', name:nm, alt:this.altOf(r.sym, m), note:`📒 일지 ${long ? '롱' : '숏'} 손절가 도달 (진입 ${r.entry})` });
      if(r.target) o.push({ id:'j' + r.id + 't', sym:r.sym, m, kind:'price', lv:r.target, dir: long ? 'up' : 'dn', name:nm, alt:this.altOf(r.sym, m), note:`📒 일지 ${long ? '롱' : '숏'} 목표가 도달 (진입 ${r.entry})` });
      return o }) },
  collectAlerts(){ return [...this.lineAlerts().filter(a => !a.fired && a.dir), ...this.conds.filter(c => c.on !== false), ...this.journalAlerts(), ...(LC.waveChk ? LC.waveChk.srvAlerts() : [])].map(({ fired, line, on, ...a }) => a) },
  pushAlerts(){ if(!this.on || !this.code || !(store.get('srvTg', false) || store.get('srvWp', false))) return; clearTimeout(this._at);
    this._at = setTimeout(() => this.api('/alerts/' + this.code, { method: 'PUT', body: { list: this.collectAlerts() } }).then(d => d.done && this.markFired(d.done)).catch(e => console.warn('알림 올리기 실패', e)), 1500) },
  /* 서버에서 울린 가격 알림을 차트의 선에도 반영해요 */
  markFired(ids){ if(!ids || !ids.length) return; const set = new Set(ids), syms = [];
    for(let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if(!k.startsWith('lc_dr_')) continue; let items; try{ items = JSON.parse(localStorage.getItem(k)) || [] }catch(e){ continue }
      let ch = false; items.forEach(it => { if(it.type === 'alert' && it.id && set.has(it.id) && !it.fired){ it.fired = true; ch = true } }); if(ch){ localStorage.setItem(k, JSON.stringify(items)); syms.push(k.slice(6)) } }
    if(syms.length && LC.app) LC.app.views.forEach(v => syms.includes(v.sym) && v.drawings.load()) },
  async pull(){ if(!this.on || !this.code) return null; try{ const d = await this.api('/alerts/' + this.code); this.markFired(d.done); store.set('srvHist', d.hist || []); this.remote = d; if(this.optDiff()) this.optSync(); LC.night && LC.night.sync(); return d }catch(e){ return null } },

  /* 알림 목록 창. at: 가격 알림 칸에 미리 넣을 가격 (휴대폰 차트 옆 호가에서 줄을 누르면) */
  alerts(at){
    const A = LC.assets, app = LC.app, v = app && app.active;
    const KIND = { price: '가격', move: '변동률', fund: '펀딩비', vol: '거래대금 급증' };
    const desc = a => a.kind === 'move' ? `${a.win}분 ${a.dir === 'up' ? '+' : a.dir === 'dn' ? '-' : '±'}${a.pct}% 변동` : a.kind === 'fund' ? `펀딩비 ${a.dir === 'dn' ? '≤ -' : a.dir === 'up' ? '≥ ' : '절댓값 ≥ '}${a.lv}%` : a.kind === 'vol' ? `5분 거래대금 ${a.x}배 급증` : `${LC.fmtN(a.lv, app ? app.precOf(a.sym, a.m) : undefined)} ${a.dir === 'up' ? '위로 돌파' : a.dir === 'dn' ? '아래로 이탈' : ''}`;
    const fresh = LC.alertFresh ? LC.alertFresh() : [];   /* 지난번에 이 창을 연 뒤로 울린 것 (빨간 점의 까닭) */
    LC.modal('알림', `<div class="al">
      ${fresh.length ? `<div class="al-new"><div class="al-h"><b>새로 울린 알림 ${fresh.length}개</b></div><div class="ah-log">${LC.alertNew(fresh)}</div></div>` : ''}
      <div class="al-add"><div class="al-sym">${v ? A.icon(v.sym, v.market, 22) : ''}<b>${v ? esc(A.base(v.sym)) : '-'}</b><span class="dim">${v ? esc(A.info(v.sym, v.market)[0]) : ''}</span><span class="dim al-hint">다른 종목은 차트에서 바꾼 뒤 추가해요</span></div>
        <div class="al-f"><select id="al-k"><option value="price">가격 도달</option><option value="move">급등락 (변동률)</option><option value="fund">펀딩비</option><option value="vol">거래대금 급증</option></select>
          <span id="al-ps"></span><button class="btn pri" id="al-go">추가</button></div><div class="st" id="al-st"></div></div>
      <div class="al-h"><b>걸어 둔 알림</b><span class="dim" id="al-srv"></span><button class="btn" id="al-hub" style="margin-left:auto">소리 · 팝업 · 종류별 설정</button></div><div id="al-list"></div>
      <div class="al-h"><b>울린 기록</b><span class="dim">이 사이트에서 울린 것과 서버가 보낸 것</span>${LC.sigLog ? '<button class="btn" id="al-score" style="margin-left:auto" title="스캐너 알림이 손절과 목표 중 어디에 먼저 닿았는지 채점한 표">성적표</button>' : ''}</div><div id="al-hist"></div></div>`, (mb, close) => {
      const $ = s => mb.querySelector(s), say = (t, bad) => { $('#al-st').textContent = t; $('#al-st').classList.toggle('bad', !!bad) };
      $('#al-hub').onclick = () => LC.alertHub && LC.alertHub(); if($('#al-score')) $('#al-score').onclick = () => { close(); LC.sigLog.show() };
      const params = () => { const k = $('#al-k').value, px = v && v.last ? v.last.close : 0;
        $('#al-ps').innerHTML = k === 'price' ? `<input id="al-lv" type="number" step="any" value="${at > 0 ? at : px ? +px.toPrecision(6) : ''}"> <span class="dim">지금 ${px ? LC.fmtN(px, v.prec) : '-'}</span>`
          : k === 'move' ? `<select id="al-w"><option>5</option><option selected>15</option><option>60</option><option>240</option></select>분 동안 <select id="al-d"><option value="both">위아래</option><option value="up">상승</option><option value="dn">하락</option></select> <input id="al-p" type="number" step="0.1" value="3" style="width:64px">% 이상`
          : k === 'fund' ? `<select id="al-d"><option value="both">절댓값</option><option value="up">플러스</option><option value="dn">마이너스</option></select> <input id="al-p" type="number" step="0.01" value="0.1" style="width:72px">% 이상 <span class="dim">(8시간 기준)</span>`
          : `최근 1시간 평균보다 <input id="al-p" type="number" step="0.5" value="3" style="width:60px">배 이상`;
        const needSrv = k !== 'price' && !(this.on && this.code && (store.get('srvTg', false) || store.get('srvWp', false)));
        $('#al-go').disabled = needSrv; say(needSrv ? '이 알림은 서버가 1분마다 확인해요. 더보기 → 내 서버에서 텔레그램이나 휴대폰·PC 알림(웹 푸시)을 먼저 켜 주세요' : k === 'price' ? '차트에 알림선으로 그려지고, 서버가 연결돼 있으면 텔레그램·웹 푸시로도 와요' : '') };
      const render = () => {
        const rows = [...this.lineAlerts(), ...this.conds.map(c => ({ ...c, cond: true }))], srv = this.remote, onSrv = new Set(((srv && srv.list) || []).map(a => a.id));
        $('#al-srv').textContent = !this.on ? '서버 없음: 사이트가 열려 있을 때만 울려요' : !(store.get('srvTg', false) || store.get('srvWp', false)) ? '서버로 보내기가 꺼져 있어요' : srv && (srv.linked || srv.wp) ? `${[srv.linked ? '텔레그램' : '', srv.wp ? `웹 푸시 ${srv.wp}대` : ''].filter(Boolean).join(' · ')} 연결됨 · 서버 ${onSrv.size}개` : '텔레그램·웹 푸시 미연결';
        $('#al-list').innerHTML = rows.length ? rows.map(a => `<div class="al-r ${a.fired ? 'fired' : ''} ${a.on === false ? 'off' : ''}" data-id="${esc(a.id)}" data-s="${esc(a.sym)}" data-m="${a.m}">
            ${A.icon(a.sym, a.m, 20)}<b>${esc(A.base(a.sym))}</b><span class="kd">${KIND[a.kind]}</span><span class="ds">${esc(desc(a))}</span>
            <span class="sv">${a.fired ? '울림' : a.on === false ? '꺼짐' : onSrv.has(a.id) ? '📨 서버' : a.line ? '화면' : '대기'}</span>
            <button data-a="go" title="차트로">차트</button>${a.cond ? `<button data-a="tg" title="켜기/끄기">${a.on === false ? '켜기' : '끄기'}</button>` : a.fired ? '<button data-a="re" title="다시 걸기">다시</button>' : ''}<button data-a="del" title="지우기">✕</button></div>`).join('')
          : `<div class="empty">아직 알림이 없어요. ${app && app.isPhone ? '위에 가격을 적고 추가를 눌러 보세요' : '위에서 추가하거나 차트에서 Alt+A로 선을 그어 보세요'}</div>`;
        $('#al-hist').innerHTML = LC.alertBox();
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
      mb.addEventListener('click', e => { const k = e.target.closest('[data-ag]'); if(k){ store.set('alertG', k.dataset.ag); $('#al-hist').innerHTML = LC.alertBox(); return } const g = e.target.closest('.ah-log .go'); if(!g) return; close(); app && LC.alertOpen(g.dataset) });
      $('#al-list').onclick = e => { const b = e.target.closest('button'), r = e.target.closest('.al-r'); if(!b || !r) return; const { id, s: sym, m } = r.dataset, isCond = this.conds.some(c => c.id === id);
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
    LC.modal('내 서버 · 알림 · 동기화', `<div class="srv">
      <section><h4>서버 주소</h4><p class="dim">Cloudflare에 올린 도우미 서버 주소예요. 예: https://wuho-api.이름.workers.dev</p>
        <div class="row"><input id="sv-url" placeholder="https://…workers.dev" value="${esc(this.url)}"><button class="btn" id="sv-chk">연결 확인</button></div><div id="sv-st" class="st"></div></section>
      <section><h4>서버 코드 업데이트</h4><p class="dim">자동 업데이트를 한 번만 설정해 두면, 새 서버 코드가 나올 때마다 GitHub가 Cloudflare에 대신 올려요. 저장소 · 텔레그램 연결과 걸어 둔 알림은 그대로 두고, 새 코드가 이상하면 바로 전 코드로 되돌려요.</p>
        <details><summary>자동 업데이트 설정하는 법 (처음 한 번, 3분쯤)</summary><ol>
          <li>Cloudflare의 <a href="${esc(TOKURL)}" target="_blank" rel="noopener">토큰 만들기 화면 ↗</a>을 열어요. 이름과 권한은 미리 채워져 있어요. <b>Continue to summary</b>와 <b>Create token</b>을 차례로 누르고, 그다음 화면에 나오는 <code>cfut_</code>로 시작하는 한 줄을 복사해요. 만들기 전 화면에 보이는 JSON은 토큰이 아니에요.</li>
          <li>GitHub의 <a href="${REPO}/settings/secrets/actions/new" target="_blank" rel="noopener">비밀 값 만들기 ↗</a>를 열고, Name에 <code>${SECRET}</code> <button class="btn" id="sv-cn">이름 복사</button>, Secret에 그 한 줄을 넣어 저장해요. 전에 넣은 적이 있으면 <a href="${REPO}/settings/secrets/actions/${SECRET}" target="_blank" rel="noopener">값 바꾸기 ↗</a>를 열어 새 값만 넣어요.</li>
          <li>GitHub의 <a href="${REPO}/actions/workflows/worker.yml" target="_blank" rel="noopener">서버 코드 올리기 ↗</a>를 열고 <b>Run workflow</b>를 누른 뒤, 열린 상자의 초록 단추를 한 번 더 눌러요. 2분쯤 뒤 위의 "연결 확인"을 눌러 새 버전(v${NEED_V})이 보이면 끝이에요. 그다음부터는 저절로 올라가요. 안 됐으면 그 화면의 실행 기록에 까닭과 고치는 법이 적혀 있어요.</li></ol>
        <p class="dim">토큰은 GitHub의 비밀 값에만 넣고, 이 사이트나 채팅에는 적지 마세요. 서버 코드를 직접 고쳐 쓰고 있으면 덮어쓰지 않고 멈춘 뒤 알려 줘요.</p></details>
        <details><summary>직접 붙여 넣는 법 (새 코드가 나올 때마다)</summary><ol>
          <li><button class="btn" id="sv-cp">새 서버 코드 복사 (v${NEED_V})</button> <span id="sv-cpst" class="st"></span></li>
          <li>Cloudflare의 <a href="https://dash.cloudflare.com/?to=/:account/workers-and-pages" target="_blank" rel="noopener">Workers &amp; Pages ↗</a>에서 도우미 서버(wuho-api)를 열고 코드 편집 화면으로 들어가요.</li>
          <li>있던 코드를 모두 지우고 붙여 넣은 뒤 <b>Deploy</b>를 눌러요. 위의 "연결 확인"을 눌러 새 버전(v${NEED_V})이 보이면 끝이에요.</li></ol></details></section>
      <section><h4>설정 동기화</h4><p class="dim">이 코드를 다른 기기에 넣으면 즐겨찾기·지표·그림·레이아웃이 그대로 옮겨져요. 코드는 비밀번호처럼 남에게 보이지 마세요.</p>
        <div class="row"><b class="num" id="sv-code">${esc(this.code || '아직 없음')}</b><button class="btn" id="sv-up">이 기기 설정 올리기</button><button class="btn" id="sv-dn">서버에서 가져오기</button></div>
        <div class="row"><input id="sv-in" placeholder="다른 기기의 코드 10자리나 연결 링크"><button class="btn" id="sv-use">이 코드로 가져오기</button></div>
        <div class="row"><label><input type="checkbox" id="sv-auto" ${store.get('srvAuto', true) ? 'checked' : ''}> 자동 동기화 (바꾸면 1분 안에 올리고, 열 때 다른 기기 설정을 받아요)</label></div><div id="sv-sy" class="st"></div></section>
      <section><h4>휴대폰 연결</h4><p class="dim">PC에서 QR을 만들고 휴대폰 카메라로 찍으면, 서버 주소와 코드를 따로 넣지 않아도 설정·알림선을 가져오고 바로 알림을 켤 수 있어요. 아이폰은 홈 화면 앱에서 내 서버 → 위 칸에 이 링크를 붙여넣어요.</p>
        <div class="row"><button class="btn" id="sv-qr">📱 휴대폰 연결 QR 만들기</button><button class="btn" id="sv-lcp" hidden>링크 복사</button></div><div id="sv-qrbox" class="sv-qr" hidden></div><div id="sv-lkst" class="st"></div></section>
      <section><h4>파일로 백업</h4><p class="dim">서버 없이 이 기기의 즐겨찾기·지표·지표 묶음·그림·알림선·레이아웃·일지를 파일 하나로 내려받아요. 다른 브라우저에서 불러오면 그대로 옮겨져요.</p>
        <div class="row"><button class="btn" id="bk-out">파일로 내보내기</button><label><input type="checkbox" id="bk-img" checked> 일지 차트 그림도 넣기</label></div>
        <div class="row"><button class="btn" id="bk-in">파일에서 불러오기…</button><input type="file" id="bk-file" accept=".json,application/json" hidden><span id="bk-st" class="st"></span></div></section>
      <section><h4>서버 알림 · 텔레그램 · 휴대폰·PC 알림</h4><p class="dim">차트에 그은 가격 알림선이 서버로 올라가서, 사이트를 꺼 둬도 1분마다 확인하고 텔레그램이나 이 기기 알림(웹 푸시)으로 알려 줘요.</p>
        <div class="row"><label><input type="checkbox" id="sv-tg" ${store.get('srvTg', false) ? 'checked' : ''}> 알림선을 서버로 보내기</label><label title="내 지표 스캐너에서 '새 타점 알림'을 켠 탭의 알림을 텔레그램으로도 보내요. 통합4H 탭과 엘리엇 타점 스캐너도 같아요. 스캐너 계산은 사이트에서 하니까 사이트가 열려 있어야 해요. 서버 v1.6부터"><input type="checkbox" id="sv-push" ${store.get('srvPush', false) ? 'checked' : ''}> 내 지표 스캐너 알림도 텔레그램·웹 푸시로</label></div>
        <div class="row"><label><input type="checkbox" id="sv-up1"> 업비트 상장·유의 공지</label><label><input type="checkbox" id="sv-nw"> ★★★ 중요 뉴스</label><label title="매주 월요일 오전 9시, 지난 7일 매매 일지 요약"><input type="checkbox" id="sv-wk"> 주간 복기</label><label title="FOMC·CPI 같은 큰 발표 30분 전"><input type="checkbox" id="sv-cal"> 경제 발표 30분 전</label><label title="사이트를 닫아도 와요. 일봉 34코인에 추세 돌파 v5 규칙(기본값)을 돌려 롱 확정·1차 익절·손절·청산을 알려요. 큰 하락장 숏과 시장 바뀜 알림, 돌파 탭의 &quot;자리&quot; 수만큼만 하나씩 알리고 나머지는 하나로 묶는 것은 서버 v2.1부터, 위험 단계(새로 담을 크기 · 단계가 바뀐 날)는 v2.6부터"><input type="checkbox" id="sv-tb"> 추세 돌파 롱 · 숏 (일봉 34코인)</label><label title="사이트를 닫아도 와요. 15분봉 주요 20코인에 박스 스윕 실패 숏 기본값을 돌려, 봉이 마감될 때마다 새 숏 신호(진입·손절·목표)를 알려요. 서버 v1.6부터"><input type="checkbox" id="sv-bs"> 박스 스윕 실패 숏 (15분봉 20코인)</label><label title="사이트를 닫아도 와요. 4시간봉 주요 20코인에 박스 스윕 실패 롱 v2 기본값(4시간 EMA200 위에서만)을 돌려, 4시간봉이 마감될 때마다 새 롱 신호(진입·손절·목표)를 알려요. 서버 v2.0부터"><input type="checkbox" id="sv-bl"> 박스 스윕 실패 롱 (4시간봉 20코인)</label><label title="사이트를 닫아도 와요. 4시간봉 12코인에 박스 스윕 실패 숏 v5(4시간 EMA200 + 3% 아래에서만, 주말 신호는 건너뜀)를 돌려, 4시간봉이 마감될 때마다 새 숏 신호(진입·손절·목표)를 알려요. 한 번 더 얹을 자리와 손절을 옮길 때도 알리고, 시장 펀딩비가 0 이하면 새 숏을 쉬어요. 서버 v2.1부터, 목표 4R은 v2.2부터, 얹기 · 손절 옮기기 · 펀딩비는 v2.6부터"><input type="checkbox" id="sv-b4"> 박스 스윕 실패 숏 (4시간봉 12코인)</label><label title="사이트를 닫아도 와요. 비트코인 선물로 시장 투매(24시간 -7% 이하 또는 4시간 RSI 25 이하)를 판단해 켜지면 알리고, 2시간 넘게 이어지면 거래대금 상위 120코인의 15분봉에서 투매 반등 A(롱)를 찾아 알려요 (과매도 반등 올인원 v3 기본값). 서버 v2.0부터"><input type="checkbox" id="sv-fl"> 시장 투매 · 투매 반등 A (15분봉 상위 120코인)</label><label title="사이트를 닫아도 와요. 거래대금 상위 30코인의 4시간봉에서 엘리엇 타점을 장세에 맞춰 찾아 알려요. 회복장·상승장이고 알트가 비트코인보다 뒤처진 날은 A급 롱(① 돌파 · ② 눌림), 조정장은 숏(④ 반등 · ⑦ ABC 끝), 하락장은 비트코인이 30일 신저가로 마감한 다음 날만 숏(③ 이탈). 한 코인은 30분쯤에 한 번 봐요. 주문을 못 걸었을 때 늦게 들어가도 되는 가격을 같이 적고, 오전 9시 반쯤에는 걸어 둘 주문 · 지금 들어가도 되는 자리 · 빼야 할 주문을 한 통으로 정리해요(사이트가 먼저 보낸 날은 쉬어요). 월요일 오전 9시에는 신호가 없어도 지금 장세와 BTC가 얼마에 마감하면 신호가 켜지는지를 한 통 보내요. 서버 v2.0부터, 숏은 v2.1부터, 늦은 진입과 정리는 v2.2부터, 월요일 상태는 v2.5부터"><input type="checkbox" id="sv-ew"> 엘리엇 A급 롱 · 숏 · 오전 9시 정리 (4시간봉 상위 30코인)</label><label title="사이트를 닫아도 와요. 4시간봉 25코인(통합4H 탭의 25개 단추와 같은 목록)에 통합 타점 v4.3의 파동 규칙(기본값)을 돌려, 4시간봉이 마감될 때마다 새 진입 · 손절 이동 · 끝을 알려요. 켠 뒤에 새로 나온 것부터 따라가요. 통합4H의 추세돌파와 엘리엇은 다른 칸(추세 돌파 · 엘리엇 타점)에서 켜요. 서버 v2.3부터"><input type="checkbox" id="sv-u4"> 통합4H의 파동 (4시간봉 25코인)</label><label title="사이트를 닫아도 와요. 월요일 오전 9시에 주요 40종목을 줄 세워 새 롱 7 · 숏 7 목록과 진입가 · 손절가, 정리할 지난주 종목을 한 통으로 보내요. 비트코인 일봉이 50일선과 200일선 위에서 끝난 상승장에만 목록이 나오고, 쉬는 주가 시작되면 지난주 목록을 모두 정리하라고 알려요 (두 주 이어서 쉬면 안 와요). 종목 · 한쪽 종목 수 · 비중 · 손절 배수는 상대강도 탭의 설정을 그대로 써요. 서버 v2.6부터"><input type="checkbox" id="sv-rs"> 상대강도 14종목 (월요일 오전 9시 목록)</label><button class="btn" id="sv-al">알림 목록 열기</button></div>
        <p class="dim">🌙 ${(() => { const n = LC.night.cfg(); return n.on && n.a !== n.b ? `${n.a}시부터 ${n.b}시까지 난 신호는 모아 두었다가 ${n.b}시에 한 번에 보내요.` : '자는 동안 난 신호를 모아 두었다가 아침에 한 번에 받을 수도 있어요.' })()} <button class="tb-a" id="sv-night">알림 설정에서 바꾸기</button></p>
        <div class="row"><a class="btn" id="sv-link" target="_blank" rel="noopener">텔레그램 연결하기 ↗</a><button class="btn" id="sv-test">시험 알림</button><span id="sv-tgst" class="st"></span></div>
        <div class="row"><button class="btn" id="sv-wp">📱 이 기기로 알림 받기</button><button class="btn" id="sv-wpt">시험 푸시</button><span id="sv-wpst" class="st"></span></div>
        <p class="dim">📱 텔레그램 없이 이 기기 알림으로 와요 (서버 v1.8부터). 위에서 고른 공지·뉴스·신호도 같이 오고, 누르면 그 차트가 열려요. 아이폰은 Safari 공유 → "홈 화면에 추가"로 연 앱에서 켜요 (iOS 16.4 이상).</p></section>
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
        say('#sv-st', !this.on ? '주소를 넣고 연결 확인을 눌러 주세요' : !i ? '확인 전' : `연결됨 · 서버 v${esc(String(i.v || '?'))} · 텔레그램 ${i.tg ? '✓' : '✗ (TG_TOKEN 없음)'} · 웹 푸시 ${i.wp ? '✓' : `✗ (v${NEED_V} 필요)`} · 번역 ${i.ai ? '✓' : '✗ (번역 연결 없음)'} · 저장소 ${i.kv ? '✓' : '✗'}`
          + (oldV(i) ? ` · ⚠ 서버 코드가 옛 버전이에요. 아래에서 자동 업데이트를 켜거나 새 코드(v${NEED_V})를 복사해 Cloudflare에 붙여 넣으면 ${newIn(i)}` : ''), this.on && i && (!(i.kv && i.tg) || oldV(i)));
        say('#sv-trst', this.info && !this.info.ai ? '서버에 번역이 아직 꺼져 있어요. Cloudflare 워커 설정 → 바인딩에서 Workers AI 를 이름 AI 로 넣으면 키 없이 무료로 켜져요' : this.info && this.info.aiKind === 'workers-ai' ? 'Cloudflare 무료 번역 모델을 쓰는 중이에요' : '');
        const a = $('#sv-link'); if(i && i.bot && this.code){ a.href = `https://t.me/${i.bot}?start=${this.code}`; a.classList.remove('off') } else { a.removeAttribute('href'); a.classList.add('off') } };
      const tgStatus = async () => { if(!this.on || !this.code) return say('#sv-tgst', '먼저 동기화 코드를 만들어 주세요(“이 기기 설정 올리기”)');
        try{ const d = await this.api('/tg/status/' + this.code); say('#sv-tgst', d.linked ? `연결됨 · 서버에 알림 ${d.alerts}개` : '아직 연결 안 됨: 위 버튼으로 봇을 열고 시작(Start)을 눌러 주세요') }catch(e){ say('#sv-tgst', e.message, true) } };
      const run = (id, fn) => async () => { say(id, '처리 중…'); try{ say(id, await fn()) }catch(e){ say(id, e.message, true) } paint() };
      $('#sv-chk').onclick = run('#sv-st', async () => { let u = $('#sv-url').value.trim(); if(u && !/^https:\/\//.test(u)) u = 'https://' + u; store.set('srvUrl', u); if(!u){ this.info = null; return '서버 연결을 껐어요' } await this.check(); setTimeout(tgStatus, 100); return '연결됐어요' });
      $('#sv-up').onclick = run('#sv-sy', async () => { const n = await this.upload(); setTimeout(tgStatus, 50); this.pushAlerts(); return `설정 ${n}개를 올렸어요` });
      $('#sv-dn').onclick = run('#sv-sy', async () => { if(!this.code) throw new Error('아직 코드가 없어요'); const n = await this.download(); setTimeout(() => location.reload(), 900); return `설정 ${n}개를 가져왔어요. 새로 고칠게요` });
      $('#sv-use').onclick = run('#sv-sy', async () => { const L = this.parseLink($('#sv-in').value); if(L){ const n = await this.linkUse(L); setTimeout(() => location.reload(), 900); return `설정 ${n}개를 가져왔어요. 새로 고칠게요` }
        const c = $('#sv-in').value.trim().toUpperCase(); if(!/^[A-Z2-9]{10}$/.test(c)) throw new Error('코드는 10자리예요'); const n = await this.download(c); setTimeout(() => location.reload(), 900); return `설정 ${n}개를 가져왔어요. 새로 고칠게요` });
      const showLink = async () => { if(!this.on) throw new Error('먼저 서버 주소를 넣고 연결 확인을 눌러 주세요'); await this.upload(); store.set('srvTg', true); $('#sv-tg').checked = true; this.pushAlerts();   /* PC에서 그은 알림선도 서버가 지켜보다 휴대폰으로 보내게 */
        const link = this.linkOf(), box = $('#sv-qrbox'); $('#sv-lcp').hidden = false; $('#sv-lcp').dataset.link = link;
        try{ if(!window.qrcode) await LC.loadJS('lib/qrcode-2.0.4.js'); const q = qrcode(0, 'M'); q.addData(link); q.make(); box.innerHTML = q.createSvgTag({ cellSize: 4, margin: 3, scalable: true }) + `<code>${esc(link)}</code>` }
        catch(e){ box.innerHTML = `<code>${esc(link)}</code>` }
        box.hidden = false; return '휴대폰 카메라로 찍거나, 링크를 휴대폰으로 보내 열어 주세요. 코드처럼 남에게 보이지 마세요' };
      $('#sv-qr').onclick = run('#sv-lkst', showLink);
      $('#sv-cn').onclick = async e => { const b = e.currentTarget; try{ await navigator.clipboard.writeText(SECRET); b.textContent = '복사했어요' }catch(err){ b.textContent = '글자를 길게 눌러 복사해 주세요' } };
      /* 새 서버 코드 복사: 아이폰은 누른 그 순간에만 복사를 허락해서, 코드를 받는 약속째로 넘겨요 */
      $('#sv-cp').onclick = async () => { const T = fetch('worker/wuho-api.js', { cache: 'no-cache' }).then(r => { if(!r.ok) throw new Error('code'); return r.text() }); T.catch(() => {});
        try{ if(window.ClipboardItem) await navigator.clipboard.write([new ClipboardItem({ 'text/plain': T.then(t => new Blob([t], { type: 'text/plain' })) })]); else await navigator.clipboard.writeText(await T); say('#sv-cpst', `복사했어요 (${(await T).split('\n').length.toLocaleString()}줄)`) }
        catch(e){ const s = $('#sv-cpst'); s.className = 'st bad'; s.innerHTML = `복사하지 못했어요. <a href="${REPO}/blob/main/src/worker/wuho-api.js" target="_blank" rel="noopener">GitHub에서 코드 열기 ↗</a>의 복사 단추를 쓰세요` } };
      $('#sv-lcp').onclick = async () => { try{ await navigator.clipboard.writeText($('#sv-lcp').dataset.link); say('#sv-lkst', '복사했어요') }catch(e){ say('#sv-lkst', '복사가 막혀 있어요. 아래 글자를 길게 눌러 복사해 주세요', true) } };
      if(sessionStorage.srvLinked){ const n = sessionStorage.srvLinked; delete sessionStorage.srvLinked; setTimeout(() => { say('#sv-wpst', this.wpOk ? `PC 설정 ${n}개를 가져왔어요. 이제 위 버튼을 누르면 이 휴대폰으로도 알림이 와요` : this.iosHome ? `PC 설정 ${n}개를 가져왔어요. 아이폰은 Safari 공유 → "홈 화면에 추가"로 앱을 만들고, 그 앱의 내 서버에서 코드 칸에 연결 링크를 붙여넣은 뒤 알림을 켜 주세요` : `PC 설정 ${n}개를 가져왔어요`); const b = $('#sv-wp'); b.classList.add('pulse'); b.scrollIntoView({ block: 'center' }) }, 50) }
      $('#sv-tg').onchange = e => { store.set('srvTg', e.target.checked); if(e.target.checked) this.pushAlerts() };
      $('#sv-link').onclick = e => { if(!$('#sv-link').href){ e.preventDefault(); say('#sv-tgst', !this.code ? '먼저 “이 기기 설정 올리기”로 코드를 만들어 주세요' : '먼저 연결 확인을 눌러 주세요', true) } else { store.set('srvTg', true); $('#sv-tg').checked = true; this.pushAlerts(); let n = 0; const t = setInterval(async () => { if(!document.body.contains(mb) || ++n > 20) return clearInterval(t); await tgStatus(); if(/^연결됨/.test($('#sv-tgst').textContent)) clearInterval(t) }, 4000) } };
      $('#sv-auto').onchange = e => store.set('srvAuto', e.target.checked);
      $('#sv-al').onclick = () => { this.alerts() }; $('#sv-night').onclick = () => { mb.closest('.modal-bg')._close(); LC.alertHub() };
      const opt = () => this.code && this.api('/opt/' + this.code, { method: 'PUT', body: { upbit: $('#sv-up1').checked, news: $('#sv-nw').checked, weekly: $('#sv-wk').checked, cal: $('#sv-cal').checked, tb: $('#sv-tb').checked, bs: $('#sv-bs').checked, bl: $('#sv-bl').checked, b4: $('#sv-b4').checked, fl: $('#sv-fl').checked, ew: $('#sv-ew').checked, u4: $('#sv-u4').checked, rs: $('#sv-rs').checked, ...this.tbOpt(), ...this.rsOpt() } }).catch(e => say('#sv-tgst', e.message, true));
      $('#sv-up1').onchange = $('#sv-nw').onchange = $('#sv-wk').onchange = $('#sv-cal').onchange = $('#sv-tb').onchange = opt; $('#sv-bs').onchange = () => { store.set('srvBs', $('#sv-bs').checked); opt() };
      $('#sv-bl').onchange = () => { store.set('srvBl', $('#sv-bl').checked); opt() }; $('#sv-b4').onchange = () => { store.set('srvB4', $('#sv-b4').checked); opt() }; $('#sv-fl').onchange = () => { store.set('srvFl', $('#sv-fl').checked); opt() }; $('#sv-ew').onchange = () => { store.set('srvEw', $('#sv-ew').checked); opt() };
      $('#sv-u4').onchange = () => { const c = $('#sv-u4'), i = this.info; if(c.checked && i && i.ok !== false && !this.atLeast(2.3)){ c.checked = false; return say('#sv-tgst', `통합4H의 파동 알림은 서버 v2.3부터예요. 지금 서버(v${i.v || '?'})를 새 코드로 바꾼 뒤에 켤 수 있어요`, true) } store.set('srvU4', c.checked); opt() };   /* 서버가 보내는 알림은 스캐너가 한 번 더 보내지 않게 */
      $('#sv-rs').onchange = () => { const c = $('#sv-rs'), i = this.info; if(c.checked && i && i.ok !== false && !this.atLeast(2.6)){ c.checked = false; return say('#sv-tgst', `상대강도 14종목 알림은 서버 v2.6부터예요. 지금 서버(v${i.v || '?'})를 새 코드로 바꾼 뒤에 켤 수 있어요`, true) } store.set('srvRs', c.checked); opt() };
      $('#sv-push').onchange = e => store.set('srvPush', e.target.checked);
      if(this.on && this.code) this.pull().then(d => { wpPaint(); const o = (d && d.opt) || {}; $('#sv-up1').checked = o.upbit !== false; $('#sv-nw').checked = o.news !== false; $('#sv-wk').checked = o.weekly !== false; $('#sv-cal').checked = o.cal !== false; $('#sv-tb').checked = o.tb === true; $('#sv-bs').checked = o.bs === true; store.set('srvBs', o.bs === true);
        $('#sv-bl').checked = o.bl === true; $('#sv-b4').checked = o.b4 === true; store.set('srvB4', o.b4 === true); $('#sv-fl').checked = o.fl === true; $('#sv-ew').checked = o.ew === true; store.set('srvEw', o.ew === true); $('#sv-u4').checked = o.u4 === true; store.set('srvU4', o.u4 === true); $('#sv-rs').checked = o.rs === true; store.set('srvRs', o.rs === true); store.set('srvBl', o.bl === true); store.set('srvFl', o.fl === true) });
      else { $('#sv-up1').checked = $('#sv-nw').checked = $('#sv-wk').checked = $('#sv-cal').checked = true }
      $('#sv-test').onclick = run('#sv-tgst', async () => { await this.api('/tg/test', { method: 'POST', body: { code: this.code } }); return '보냈어요. 텔레그램을 확인해 보세요' });
      const wpPaint = () => { const on = store.get('srvWp', false), n = this.remote && this.remote.wp;
        $('#sv-wp').textContent = on ? '이 기기 알림 끄기' : '📱 이 기기로 알림 받기'; $('#sv-wpt').disabled = !on;
        say('#sv-wpst', !this.wpOk ? (this.iosHome ? '아이폰은 홈 화면에 추가한 앱에서 켤 수 있어요' : '이 브라우저는 웹 푸시를 못 받아요') : on ? `켜짐${n ? ` · 이 코드로 받는 기기 ${n}대` : ''}` : '') };
      $('#sv-wp').onclick = run('#sv-wpst', async () => { if(store.get('srvWp', false)){ await this.wpOff(); wpPaint(); return '이 기기 알림을 껐어요' }
        const d = await this.wpOn(); $('#sv-tg').checked = true; if(this.remote) this.remote.wp = d.n; wpPaint(); return `켰어요 · 받는 기기 ${d.n}대. 시험 푸시로 확인해 보세요` });
      $('#sv-wpt').onclick = run('#sv-wpst', async () => { const d = await this.api('/wp/' + this.code + '/test', { method: 'POST' }); return `보냈어요 (기기 ${d.sent}/${d.n}대). 안 오면 기기의 알림 설정을 확인해 주세요` });
      wpPaint();
      $('#sv-tr').onchange = e => { store.set('srvTr', e.target.checked); LC.news && LC.news.items.length && (e.target.checked ? this.translate(LC.news.items, () => LC.bus && LC.bus.emit && LC.bus.emit('newsTr')) : (LC.news.items.forEach(x => delete x.ko), LC.bus && LC.bus.emit && LC.bus.emit('newsTr'))) };
      paint(); if(this.on) this.check().then(paint, () => say('#sv-st', '서버에 닿지 않아요. 주소를 확인해 주세요', true)).then(tgStatus);
    }, 'mid');
  }
};
if(LC.Drawings){ const o = LC.Drawings.prototype.save; LC.Drawings.prototype.save = function(){ this.items.forEach(x => { if(x.type === 'alert' && !x.id) x.id = S.newId() }); o.call(this); const has = this.items.some(x => x.type === 'alert' || (x.o && x.o.al)); if(has || this._hadAlert) S.pushAlerts(); this._hadAlert = has } }
{ const set0 = store.set.bind(store); store.set = (k, v) => { if(k === 'journal' || k.startsWith('dr_')) tombTrack(k, v); const ok = set0(k, v); if(!/^(srv|newsSeen|cgMeta|trCache|sigLog)/.test(k)) S.autoQueue(k); return ok } }
S._merge = { mergeArr, applyRemote, tombTrack };
/* 휴대폰 연결 링크로 열었을 때: 묻고 가져온 뒤 새로 고치고, 내 서버 창을 열어 알림 켜기 단추를 보여 줘요 */
{ const L = /^#link=/.test(location.hash) && S.parseLink(location.hash); if(L || /^#link=/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search);
  if(L) setTimeout(() => LC.modal('PC와 연결', `<div class="srv"><p>PC의 설정·지표·알림선을 이 기기로 가져오고, 같은 코드로 알림을 받아요.</p><p class="dim">서버 ${esc(L.u.replace(/^https:\/\//, ''))} · 코드 ${esc(L.c.slice(0, 3))}•••••••</p><div class="row"><button class="btn pri" id="lk-go">가져오기</button><span id="lk-st" class="st"></span></div></div>`, (mb, close) => {
    mb.querySelector('#lk-go').onclick = async e => { const st = mb.querySelector('#lk-st'); e.target.disabled = true; st.textContent = '가져오는 중…';
      try{ const n = await S.linkUse(L); st.textContent = `설정 ${n}개를 가져왔어요. 새로 고칠게요`; setTimeout(() => location.reload(), 700) }catch(x){ st.textContent = x.message; st.classList.add('bad'); e.target.disabled = false } } }, 'mid'), 1200);
  else if(sessionStorage.srvLinked) setTimeout(() => S.open(), 1500) }
if(S.on){ S.check().then(i => { if(oldV(i) && Date.now() - store.get('srvOldWarn', 0) > 864e5){ store.set('srvOldWarn', Date.now());
    setTimeout(() => LC.toast(`내 서버가 옛 버전(v${i.v || '?'})이에요. ${HOWUP(NEED_V)} ${newIn(i)}.`, 'alert', 12000), 3000) } }).catch(() => {}); S.autoPull(); setTimeout(() => S.wpKeep(), 8000); if(LC.Drawings){ setTimeout(() => S.pull(), 4000); setInterval(() => S.pull(), 60000) } } else S.ready = true;
/* 웹 푸시 알림을 누르면 서비스 워커가 열려 있는 창으로 주소를 보내요: 그 종목 차트(?s=, 스캐너 신호면 &sig=스캐너&t=시간봉&d=방향&at=신호 봉)나 패널(?panel=)을 열어요 */
if('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => { const d = e.data || {}, A = LC.app; if(d.type !== 'open' || !d.url || !A) return;
  try{ const u = new URL(d.url, location.href), q = u.searchParams, s = q.get('s'), pn = q.get('panel');
    if(s && /^[A-Za-z0-9]{1,12}:?[A-Za-z0-9]{1,24}$/.test(s)){ const g = A.sigOf(q); if(g) A.openSig(g); else A.openSymbol(s, ['futures', 'spot', 'hl'].includes(q.get('m')) ? q.get('m') : s.includes(':') ? 'hl' : 'futures') }
    else if(pn && A.hasPanel(pn)) A.openScan(pn) }catch(x){} });
})();
