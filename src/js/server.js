/* 내 도우미 서버(Cloudflare Workers) 연결: 텔레그램 가격 알림, 영어 뉴스 번역, 막힌 거래소 공지, 설정 창. 기기끼리 설정을 맞추는 규칙은 js/sync.js에 있어요 */
(() => {
const { store, esc } = LC;
LC.bus = LC.bus || { h:{}, on(k, f){ (this.h[k] = this.h[k] || []).push(f) }, emit(k, d){ (this.h[k] || []).forEach(f => { try{ f(d) }catch(e){ console.error(e) } }) } };
/* 사이트가 기대하는 서버 버전. 이보다 낮으면 새 서버 코드로 바꾸라고 알려요 (자동 업데이트를 켜 두면 GitHub의 "서버 코드 올리기" 작업이 대신 올려요: tools/worker-deploy.js) */
const REPO = 'https://github.com/wuho94551-cloud/wuho94551-cloud.github.io', SECRET = 'CLOUDFLARE_API_TOKEN', HOWUP = v => `내 서버 창에서 자동 업데이트를 켜거나 새 코드(v${v})를 복사해 Cloudflare에 붙여 넣으면`;
/* 이름과 권한(서버 코드 · 저장소 고치기, 계정 보기)을 미리 채운 Cloudflare 토큰 화면. 계정 보기가 있어서 계정 ID를 따로 안 넣어도 돼요 */
const TOKURL = 'https://dash.cloudflare.com/profile/api-tokens?permissionGroupKeys=' + encodeURIComponent(JSON.stringify([['workers_scripts', 'edit'], ['workers_kv_storage', 'edit'], ['account_settings', 'read']].map(([key, type]) => ({ key, type })))) + '&accountId=%2A&zoneId=all&name=wuho-auto-update';
/* 웹 푸시 키를 주고받는 base64url */
const b64u = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
const NEED_V = '3.1', oldV = i => !!(i && i.ok !== false && (parseFloat(i.v) || 0) < parseFloat(NEED_V));
/* 옛 서버에서 새 코드로 바꾸면 달라지는 것: v1.8 전이면 웹 푸시·X 피드, v2.0 전이면 스윕 롱·투매·엘리엇 알림, v2.0이면 하락장 숏 신호, v2.1이면 박스 스윕 숏 목표 4R · 엘리엇 오전 9시 정리, v2.2면 통합의 파동 · 누르면 그 신호의 차트로, v2.3이면 근거와 밤 신호, v2.5면 스윕 숏 얹기 · 손절 옮기기와 상대강도 목록, v2.6이면 지난 사본 · 연결 코드 바꾸기, v2.7이면 밤 9시 예약할 숏, v2.8이면 통합의 파동 새 규칙(통합 타점 v5.1부터), v2.9면 추세 돌파 A급(비트코인이 고점을 넘은 날) · 엘리엇 ⑥ 숏과 상승장의 ① 롱 */
const newIn = i => { const v = parseFloat(i && i.v) || 0; return v < 1.8 ? '텔레그램 없이 휴대폰·PC로 알림(웹 푸시)을 받고, X 피드도 최신 글을 받아요' : v < 2 ? '사이트를 닫아도 박스 스윕 · 시장 투매 · 투매 반등 A · 엘리엇 · 추세 돌파 숏 알림을 받을 수 있어요' : v < 2.1 ? '사이트를 닫아도 하락장 숏 신호(추세 돌파 · 박스 스윕 4시간봉 · 엘리엇)와 시장 바뀜 알림이 와요' : v >= 2.9 ? '사이트를 닫아도 오는 추세 돌파 알림이 새 규칙(A급 ★은 비트코인이 고점을 넘은 날)으로 바뀌고, 엘리엇 ⑥ 낮은 고점 숏과 상승장의 ① 롱도 와요' : v >= 2.8 ? '사이트를 닫아도 오는 통합의 파동 · 추세 돌파 · 엘리엇 알림이 지금 사이트와 같은 규칙으로 바뀌어요' : v >= 2.7 ? '사이트를 닫아 둬도 밤 9시에 자기 전 예약할 숏(스윕4H)을 휴대폰으로 받을 수 있어요' : v >= 2.6 ? '서버가 하루마다 설정 사본을 이레 치 남기고, 연결 코드를 바꾸거나 서버 자료를 지울 수 있어요' : v >= 2.4 ? '박스 스윕 숏(4시간봉)은 한 번 더 얹을 자리와 손절을 옮길 때도 알려 주고, 사이트를 닫아도 월요일 오전 9시에 상대강도 새 목록이 와요' : v >= 2.3 ? '신호 알림에 같은 방향인 다른 규칙과 반대 신호가 적히고, 밤에 난 신호를 모아 두었다가 아침에 한 번에 받을 수 있어요' : `${v < 2.2 ? '박스 스윕 숏 알림이 새 목표(4R)로 오고, 사이트를 닫아도 엘리엇 오전 9시 정리(걸어 둘 주문 · 빼야 할 주문)가 와요. 또 ' : ''}사이트를 닫아도 통합의 파동 신호를 받을 수 있고, 휴대폰 알림을 누르면 그 신호가 난 차트가 바로 열려요` };
const S = LC.srv = {
  need: NEED_V,
  get url(){ return (store.get('srvUrl', '') || '').replace(/\/+$/, '') },
  get code(){ return store.get('srvCode', '') },
  get on(){ return !!this.url },
  /* 이 코드가 서버에 더는 없어요: 다른 기기에서 코드를 바꿨거나 서버 자료를 지웠을 때 (js/sync.js가 알아채요) */
  get dead(){ return !!this.code && store.get('srvLost', '') === this.code },
  get autoOn(){ return this.on && !!this.code && !this.dead && store.get('srvAuto', true) !== false },
  /* 휴대폰 연결 링크: 사이트 주소#link=코드@서버 주소. #뒤라 어느 서버에도 보내지지 않아요. 코드처럼 비밀이에요 */
  linkOf(){ return location.origin + location.pathname.replace(/[^/]*$/, '') + '#link=' + this.code + '@' + this.url.replace(/^https:\/\//, '') },
  parseLink(t){ const m = String(t || '').trim().match(/(?:#link=|^)([A-Za-z2-9]{10})@([A-Za-z0-9.-]+\.[A-Za-z]{2,}(?::\d+)?(?:\/[\w./-]*)?)\s*$/); return m ? { c: m[1].toUpperCase(), u: 'https://' + m[2].replace(/\/+$/, '') } : null },
  /* 링크의 서버로 옮겨 가요. 안 되면 쓰던 서버로 돌아와요 */
  async linkUse(L){ const was = [store.get('srvUrl', ''), this.info]; store.set('srvUrl', L.u); this.info = this._far = null;
    try{ await this.check(); const n = await this.download(L.c); sessionStorage.srvLinked = n; return n }catch(e){ store.set('srvUrl', was[0]); this.info = was[1]; this._far = null; throw e } },
  /* 연결하기 전에 묻는 창. 연결하면 이 기기의 설정과 매매 일지가 링크에 적힌 서버로 올라가요. 그래서 서버 이름을 다 보여 주고, 이미 쓰던 기기면(다른 서버에 연결돼 있거나 일지 · 그림이 있으면) 내 서버가 맞다고 표시해야 이어요 */
  askLink(L){ const host = u => u.replace(/^https:\/\//, ''), other = this.on && this.url !== L.u, dr = LC.drawSyms ? LC.drawSyms().reduce((n, s) => n + LC.idList(localStorage.getItem('lc_dr_' + s)).length, 0) : 0, jr = LC.idList(localStorage.getItem('lc_journal')).length, mine = this.url === L.u, ask = !mine && (other || dr || jr);
    LC.modal('PC와 연결', `<div class="srv"><p>PC의 설정·지표·알림선을 이 기기로 가져오고, 같은 코드로 알림을 받아요. 연결한 뒤에는 이 기기의 설정 · 그림 · 매매 일지도 아래 서버로 올라가요.</p>
      <p>서버 <b class="lk-h">${esc(host(L.u))}</b><br><span class="dim">코드 ${esc(L.c.slice(0, 3))}•••••••</span></p>
      ${ask ? `<p class="lk-w">${other ? `지금은 ${esc(host(this.url))} 서버에 연결돼 있어요. 바꾸면 그 서버와는 더 맞추지 않아요. ` : ''}${dr || jr ? `이 기기에 있는 ${[dr ? `그림 ${dr}개` : '', jr ? `매매 일지 ${jr}건` : ''].filter(Boolean).join('와 ')}도 그 서버로 올라가요. ` : ''}남이 보낸 링크라면 닫아 주세요.</p><div class="row"><label><input type="checkbox" id="lk-own"> 위 서버는 내가 만든 서버예요</label></div>` : ''}
      <div class="row"><button class="btn pri" id="lk-go" ${ask ? 'disabled' : ''}>가져오기</button><span id="lk-st" class="st"></span></div></div>`, mb => { const go = mb.querySelector('#lk-go'), st = mb.querySelector('#lk-st'), own = mb.querySelector('#lk-own'); if(own) own.onchange = () => { go.disabled = !own.checked };
      go.onclick = async () => { if(own && !own.checked) return; go.disabled = true; st.classList.remove('bad'); st.textContent = '가져오는 중…';
        try{ const n = await this.linkUse(L); st.textContent = `설정 ${n}개를 가져왔어요. 새로 고칠게요`; setTimeout(() => location.reload(), 700) }catch(x){ st.textContent = x.message; st.classList.add('bad'); go.disabled = false } } }, 'mid') },
  info: store.get('srvInfo', null),
  async api(path, opt = {}){
    if(!this.on) throw new Error('서버 주소가 없어요');
    const r = await LC.fetchT(this.url + path, { ...opt, headers: { 'content-type': 'application/json', ...(opt.headers || {}) }, body: opt.body && typeof opt.body !== 'string' ? JSON.stringify(opt.body) : opt.body }, opt.ms || 20000);
    const d = await r.json().catch(() => ({})); if(!r.ok) throw Object.assign(new Error(d.error || ('서버 응답 ' + r.status)), { status: r.status }); return d;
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
  /* 서버 상태 보기. 이 기기의 시계가 2초 넘게 틀어져 있으면 그 차이를 적어 둬요 (LC.now) */
  async check(){ const a = Date.now(), d = await this.api('/health'), b = Date.now(); this.info = d; store.set('srvInfo', d);
    if(d.now > 0 && b - a < 5000){ const v = Math.round(d.now - (a + b) / 2); store.set('srvSkew', Math.abs(v) > 2000 ? v : 0) } return d },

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
  /* 이 기기의 구독 주소 (켜 두었을 때만) */
  async wpEnd(){ if(!store.get('srvWp', false) || !this.wpOk) return null; try{ const sub = await (await this.swReady()).pushManager.getSubscription(); return sub ? sub.endpoint : null }catch(e){ return null } },
  /* here: 서버에는 알리지 않고 이 기기만 꺼요 (서버의 것은 이미 지웠을 때) */
  async wpOff(here){ const was = store.get('srvWp', false); store.set('srvWp', false); let ep = null; if(here && !was) return;
    try{ const reg = await this.swReady(), sub = await reg.pushManager.getSubscription(); if(sub){ ep = sub.endpoint; await sub.unsubscribe() } }catch(e){}
    if(!here && this.on && this.code && ep) await this.api('/wp/' + this.code, { method: 'DELETE', body: { endpoint: ep } }).catch(() => {}) },
  /* 켜 둔 기기는 하루에 한 번 구독을 다시 올려요 (브라우저가 구독 주소를 바꿔도 이어지게) */
  wpKeep(){ if(!store.get('srvWp', false) || !this.wpOk || !this.on || !this.code || this.dead || Notification.permission !== 'granted' || Date.now() - store.get('srvWpAt', 0) < 864e5) return;
    this.wpSub().catch(e => console.warn('웹 푸시 다시 올리기 실패', e)) },

  /* 번역: 브라우저에 600개까지 기억해 두고, 새 제목만 서버에 물어봐요 */
  tr: store.get('trCache', {}),
  get trOn(){ return this.on && store.get('srvTr', true) && !!(this.info && this.info.ai) },
  async translate(items, done){
    if(!this.on || !store.get('srvTr', true)) return;
    if(!this.info) await this.check().catch(() => {});
    if(!this.trOn) return;
    items.forEach(x => { if(x.lang === 'en' && this.tr[x.title]) x.ko = this.tr[x.title] });
    if(this.atLeast(2.7) && !this.code) return done && done();   /* 서버 v2.7부터는 연결 코드가 있어야 번역해 줘요 */
    const need = [...new Set(items.filter(x => x.lang === 'en' && !x.ko).map(x => x.title))].slice(0, 80);
    for(let i = 0; i < need.length; i += 40){
      try{ const d = await this.api('/translate', { method: 'POST', body: { titles: need.slice(i, i + 40), code: this.code } }); Object.assign(this.tr, d.map || {}) }catch(e){ break }
    }
    const keys = Object.keys(this.tr); if(keys.length > 600) keys.slice(0, keys.length - 600).forEach(k => delete this.tr[k]);
    store.set('trCache', this.tr);
    items.forEach(x => { if(x.lang === 'en' && this.tr[x.title]) x.ko = this.tr[x.title] });
    done && done();
  },
  async notices(){ if(!this.on) return []; const d = await this.api('/notices?ex=upbit,okx'); return d.items || [] },

  /* 연결 코드(동기화 코드) 만들기 · 이 기기의 번호 */
  async newCode(){ const d = await this.api('/sync/new', { method: 'POST' }); store.set('srvCode', d.code); store.set('srvSyncAt', 0); this._far = null; return d.code },
  get dev(){ let d = store.get('srvDev', ''); if(!d){ d = this.newId(); store.set('srvDev', d) } return d },

  /* 텔레그램 알림: 차트에 그은 가격 알림선 + 알림 목록의 조건 알림을 모아 서버에 올려요 */
  newId(){ return Math.random().toString(36).slice(2, 10) },
  /* 바이낸스 주식·원자재는 하이퍼리퀴드 같은 종목을 대체 가격으로 붙여요 */
  altOf(sym, m){ if(m !== 'futures' || !LC.assets) return ''; const A = LC.assets; if(A.group(sym, 'futures') === 'coin') return '';
    const k = A.key(sym), hl = Object.keys(((LC.app && LC.app.tickers) || {}).hl || {}); return hl.find(h => A.key(h) === k) || '' },
  lineAlerts(){ const T = (LC.app && LC.app.tickers) || {}, out = [];
    LC.drawSyms().forEach(sym => { const m = sym.includes(':') ? 'hl' : 'futures', px = ((T[m] || {})[sym] || (T.spot || {})[sym] || {}).c;
      LC.idList(localStorage.getItem('lc_dr_' + sym)).forEach(it => { if(it.type !== 'alert' || !it.pts || !it.pts[0]) return;
        const lv = +it.pts[0].p; out.push({ id: it.id, sym, m, kind: 'price', lv, fired: !!it.fired, dir: it.dir || (px ? (px < lv ? 'up' : 'dn') : null), name: LC.assets ? LC.assets.base(sym) : sym, alt: this.altOf(sym, m), line: true, ...(it.note ? { note: String(it.note).slice(0, 80) } : {}) }) }) });
    return out },
  /* 다른 창(스캐너 등)에서 알림선 걸기: 그 종목 차트에 가로 알림선을 넣고 서버로 올려요. 같은 자리에 이미 있으면 false */
  addAlert(sym, m, lv, px, note){ if(!(lv > 0)) return false;
    const ok = LC.drawEdit(sym, L => { if(L.some(x => x.type === 'alert' && !x.fired && x.pts && x.pts[0] && Math.abs(x.pts[0].p - lv) <= lv * 1e-6)) return false;
      L.push({ type: 'alert', id: this.newId(), ...(px > 0 ? { dir: px < lv ? 'up' : 'dn' } : {}), pts: [{ t: Math.floor(Date.now() / 1000), p: lv }], color: '#ff9f1c', ...(note ? { note } : {}) }); return true });
    if(ok) this.pushAlerts(); return ok },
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
  /* 서버의 알림 목록은 통째로 바뀌어요. 다른 기기에서 건 알림이 빠지지 않게 먼저 그쪽 것을 받아서 합친 뒤에 올려요 */
  pushAlerts(){ if(!this.on || !this.code || this.dead || !(store.get('srvTg', false) || store.get('srvWp', false))) return; clearTimeout(this._at);
    this._at = setTimeout(async () => { if(this.autoOn && this.ready) await this.sync({ pull: true }).catch(() => {});
      this.api('/alerts/' + this.code, { method: 'PUT', body: { list: this.collectAlerts() } }).then(d => d.done && this.markFired(d.done)).catch(e => console.warn('알림 올리기 실패', e)) }, 1500) },
  /* 서버에서 울린 가격 알림을 차트의 선에도 반영해요 */
  markFired(ids){ if(!ids || !ids.length) return; const set = new Set(ids);
    LC.drawSyms().forEach(sym => LC.drawEdit(sym, L => L.forEach(it => { if(it.type === 'alert' && set.has(it.id) && !it.fired) it.fired = true }))) },
  async pull(){ if(!this.on || !this.code || this.dead) return null; try{ const d = await this.api('/alerts/' + this.code); this.markFired(d.done); store.set('srvHist', d.hist || []); this.remote = d; if(this.optDiff()) this.optSync(); LC.night && LC.night.sync(); return d }catch(e){ return null } },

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
        $('#al-list').innerHTML = rows.length ? rows.map(a => `<div class="al-r ${a.fired ? 'fired' : ''} ${a.on === false ? 'off' : ''}" data-id="${esc(a.id)}" data-s="${esc(a.sym)}" data-m="${esc(a.m)}">
            ${A.icon(a.sym, a.m, 20)}<b>${esc(A.base(a.sym))}</b><span class="kd">${KIND[a.kind]}</span><span class="ds">${esc(desc(a))}</span>
            <span class="sv">${a.fired ? '울림' : a.on === false ? '꺼짐' : onSrv.has(a.id) ? '📨 서버' : a.line ? '화면' : '대기'}</span>
            <button data-a="go" title="차트로">차트</button>${a.cond ? `<button data-a="tg" title="켜기/끄기">${a.on === false ? '켜기' : '끄기'}</button>` : a.fired ? '<button data-a="re" title="다시 걸기">다시</button>' : ''}<button data-a="del" title="지우기">✕</button></div>`).join('')
          : `<div class="empty">아직 알림이 없어요. ${app && app.isPhone ? '위에 가격을 적고 추가를 눌러 보세요' : '위에서 추가하거나 차트에서 Alt+A로 선을 그어 보세요'}</div>`;
        $('#al-hist').innerHTML = LC.alertBox();
      };
      const editLine = (sym, id, fn) => LC.drawEdit(sym, L => { fn(L, L.findIndex(x => x.id === id)) });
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
      <section><h4>설정 동기화</h4><p class="dim">이 코드를 다른 기기에 넣으면 즐겨찾기·지표·그림·일지·레이아웃이 그대로 옮겨져요. 여러 기기에서 바꾸면 항목마다 나중에 바꾼 것이 남아요. 코드는 비밀번호처럼 남에게 보이지 마세요.</p>
        <div class="row"><b class="num" id="sv-code">${esc(this.code || '아직 없음')}</b><button class="btn" id="sv-up" title="즐겨찾기 · 지표 같은 설정을 모두 이 기기 것으로 맞춰요. 그림과 일지는 양쪽 것을 합쳐요">이 기기 설정 올리기</button><button class="btn" id="sv-dn" title="설정을 모두 서버에 있는 것으로 바꿔요. 그림과 일지는 양쪽 것을 합쳐요">서버에서 가져오기</button></div>
        <div class="row"><input id="sv-in" placeholder="다른 기기의 코드 10자리나 연결 링크"><button class="btn" id="sv-use">이 코드로 가져오기</button></div>
        <div class="row"><label><input type="checkbox" id="sv-auto" ${store.get('srvAuto', true) ? 'checked' : ''}> 자동 동기화 (바꾸면 1분 안에 맞추고, 열 때와 열어 둔 동안 5분마다 다른 기기 것을 받아요)</label></div><div id="sv-sy" class="st"></div>
        <details id="sv-keep"><summary>지난 사본으로 되돌리기 · 연결 코드 바꾸기 · 서버 자료 지우기</summary>
          <p class="dim">서버는 하루가 바뀌면 전날의 마지막 설정을 이레 치 남겨 둬요. 되돌리면 설정은 그때 것으로 바뀌고, 그림과 일지는 그사이 없어진 것만 다시 들어와요.</p><div id="sv-days"></div>
          <p class="dim">코드를 남이 봤거나 휴대폰을 잃어버렸으면 연결 코드를 바꾸세요. 서버의 자료와 텔레그램 연결은 새 코드로 옮겨지고, 옛 코드를 쓰는 기기는 더 들어오지 못해요.</p>
          <div class="row"><button class="btn" id="sv-mv">연결 코드 바꾸기</button><button class="btn" id="sv-del">서버 자료 모두 지우기</button></div><div id="sv-kst" class="st"></div></details></section>
      <section><h4>휴대폰 연결</h4><p class="dim">PC에서 QR을 만들고 휴대폰 카메라로 찍으면, 서버 주소와 코드를 따로 넣지 않아도 설정·알림선을 가져오고 바로 알림을 켤 수 있어요. 아이폰은 홈 화면 앱에서 내 서버 → 위 칸에 이 링크를 붙여넣어요.</p>
        <div class="row"><button class="btn" id="sv-qr">📱 휴대폰 연결 QR 만들기</button><button class="btn" id="sv-lcp" hidden>링크 복사</button></div><div id="sv-qrbox" class="sv-qr" hidden></div><div id="sv-lkst" class="st"></div></section>
      <section><h4>파일로 백업</h4><p class="dim">서버 없이 이 기기의 즐겨찾기·지표·지표 묶음·그림·알림선·레이아웃·일지를 파일 하나로 내려받아요. 다른 브라우저에서 불러오면 그대로 옮겨져요. 서버 주소와 연결 코드는 파일에 넣지 않아요.</p>
        <div class="row"><button class="btn" id="bk-out">파일로 내보내기</button><label><input type="checkbox" id="bk-img" checked> 일지 차트 그림도 넣기</label></div>
        <div class="row"><button class="btn" id="bk-in">파일에서 불러오기…</button><input type="file" id="bk-file" accept=".json,application/json" hidden><span id="bk-st" class="st"></span></div></section>
      <section><h4>서버 알림 · 텔레그램 · 휴대폰·PC 알림</h4><p class="dim">차트에 그은 가격 알림선이 서버로 올라가서, 사이트를 꺼 둬도 1분마다 확인하고 텔레그램이나 이 기기 알림(웹 푸시)으로 알려 줘요.</p>
        <div class="row"><label><input type="checkbox" id="sv-tg" ${store.get('srvTg', false) ? 'checked' : ''}> 알림선을 서버로 보내기</label><label title="내 지표 스캐너에서 '새 타점 알림'을 켠 탭의 알림을 텔레그램으로도 보내요. 통합 탭과 엘리엇 타점 스캐너도 같아요. 스캐너 계산은 사이트에서 하니까 사이트가 열려 있어야 해요. 서버 v1.6부터"><input type="checkbox" id="sv-push" ${store.get('srvPush', false) ? 'checked' : ''}> 내 지표 스캐너 알림도 텔레그램·웹 푸시로</label></div>
        <div class="row"><label><input type="checkbox" id="sv-up1"> 업비트 상장·유의 공지</label><label><input type="checkbox" id="sv-nw"> ★★★ 중요 뉴스</label><label title="매주 월요일 오전 9시, 지난 7일 매매 일지 요약"><input type="checkbox" id="sv-wk"> 주간 복기</label><label title="FOMC·CPI 같은 큰 발표 30분 전"><input type="checkbox" id="sv-cal"> 경제 발표 30분 전</label><label title="사이트를 닫아도 와요. 일봉 34코인에 추세 돌파 v5 규칙(기본값)을 돌려 롱 확정·1차 익절·손절·청산을 알려요. A급 ★은 비트코인이 최근 20일 고점 위로 마감한 날에 나와요. 큰 하락장 숏과 시장 바뀜 알림, 돌파 탭의 &quot;자리&quot; 수만큼만 하나씩 알리고 나머지는 하나로 묶는 것은 서버 v2.1부터, 위험 단계(새로 담을 크기 · 단계가 바뀐 날)는 v2.6부터, 지금 A급 규칙은 v3.0부터"><input type="checkbox" id="sv-tb"> 추세 돌파 롱 · 숏 (일봉 34코인)</label><label title="사이트를 닫아도 와요. 15분봉 주요 20코인에 박스 스윕 실패 숏 기본값을 돌려, 봉이 마감될 때마다 새 숏 신호(진입·손절·목표)를 알려요. 서버 v1.6부터"><input type="checkbox" id="sv-bs"> 박스 스윕 실패 숏 (15분봉 20코인)</label><label title="사이트를 닫아도 와요. 4시간봉 주요 20코인에 박스 스윕 실패 롱 v2 기본값(4시간 EMA200 위에서만)을 돌려, 4시간봉이 마감될 때마다 새 롱 신호(진입·손절·목표)를 알려요. 서버 v2.0부터"><input type="checkbox" id="sv-bl"> 박스 스윕 실패 롱 (4시간봉 20코인)</label><label title="사이트를 닫아도 와요. 4시간봉 12코인에 박스 스윕 실패 숏 v5(4시간 EMA200 + 3% 아래에서만, 주말 신호는 건너뜀)를 돌려, 4시간봉이 마감될 때마다 새 숏 신호(진입·손절·목표)를 알려요. 한 번 더 얹을 자리와 손절을 옮길 때도 알리고, 시장 펀딩비가 0 이하면 새 숏을 쉬어요. 서버 v2.1부터, 목표 4R은 v2.2부터, 얹기 · 손절 옮기기 · 펀딩비는 v2.6부터"><input type="checkbox" id="sv-b4"> 박스 스윕 실패 숏 (4시간봉 12코인)</label><label title="사이트를 닫아도 와요. 밤 9시에 4시간봉이 마감되면, 새벽 1시 · 5시 마감을 못 보는 동안 걸어 둘 수 있는 박스 스윕 숏의 스톱 가격 · 손절 · 목표를 한 통으로 모아 보내요 (스윕4H 탭의 자기 전 예약과 같은 값). 예약할 것이 없는 날과 주말에는 오지 않고, 밤 신호 모아 두기를 켰어도 바로 와요. 서버 v2.8부터"><input type="checkbox" id="sv-bo"> 밤 9시에 예약할 숏 (박스 스윕 실패, 4시간봉)</label><label title="사이트를 닫아도 와요. 비트코인 선물로 시장 투매(24시간 -7% 이하 또는 4시간 RSI 25 이하)를 판단해 켜지면 알리고, 2시간 넘게 이어지면 거래대금 상위 120코인의 15분봉에서 투매 반등 A(롱)를 찾아 알려요 (과매도 반등 올인원 v3 기본값). 서버 v2.0부터"><input type="checkbox" id="sv-fl"> 시장 투매 · 투매 반등 A (15분봉 상위 120코인)</label><label title="사이트를 닫아도 와요. 거래대금 상위 30코인의 4시간봉에서 엘리엇 타점을 장세에 맞춰 찾아 알려요. 회복장·상승장이고 알트가 비트코인보다 뒤처진 날은 A급 롱(① 돌파 · ② 눌림), 상승장인데 알트가 뒤처지지 않은 날은 숏(⑥ 낮은 고점), 조정장은 숏(④ 반등 · ⑦ ABC 끝), 하락장은 비트코인이 30일 신저가로 마감한 다음 날만 숏(③ 이탈). 한 코인은 30분쯤에 한 번 봐요. 주문을 못 걸었을 때 늦게 들어가도 되는 가격을 같이 적고, 오전 9시 반쯤에는 걸어 둘 주문 · 지금 들어가도 되는 자리 · 빼야 할 주문을 한 통으로 정리해요(사이트가 먼저 보낸 날은 쉬어요). 월요일 오전 9시에는 신호가 없어도 지금 장세와 BTC가 얼마에 마감하면 신호가 켜지는지를 한 통 보내요. 서버 v2.0부터, 숏은 v2.1부터, 늦은 진입과 정리는 v2.2부터, 월요일 상태는 v2.5부터, ⑥ 숏과 상승장의 ①은 v3.0부터"><input type="checkbox" id="sv-ew"> 엘리엇 A급 롱 · 숏 · 오전 9시 정리 (4시간봉 상위 30코인)</label><label title="사이트를 닫아도 와요. 4시간봉 25코인(통합 탭의 25개 단추와 같은 목록)에 통합 타점 v5.2의 파동 규칙(기본값)을 돌려, 4시간봉이 마감될 때마다 새 진입 · 손절 이동 · 끝을 알려요. 켠 뒤에 새로 나온 것부터 따라가요. 통합의 추세돌파와 엘리엇은 다른 칸(추세 돌파 · 엘리엇 타점)에서 켜요. 서버 v2.3부터, 지금 규칙은 v2.9부터"><input type="checkbox" id="sv-u4"> 통합의 파동 (4시간봉 25코인)</label><label title="사이트를 닫아도 와요. 월요일 오전 9시에 주요 40종목을 줄 세워 새 롱 7 · 숏 7 목록과 진입가 · 손절가, 정리할 지난주 종목을 한 통으로 보내요. 비트코인 일봉이 50일선과 200일선 위에서 끝난 상승장에만 목록이 나오고, 쉬는 주가 시작되면 지난주 목록을 모두 정리하라고 알려요 (두 주 이어서 쉬면 안 와요). 종목 · 한쪽 종목 수 · 비중 · 손절 배수는 상대강도 탭의 설정을 그대로 써요. 서버 v2.6부터"><input type="checkbox" id="sv-rs"> 상대강도 14종목 (월요일 오전 9시 목록)</label><button class="btn" id="sv-al">알림 목록 열기</button></div>
        <p class="dim">🌙 ${(() => { const n = LC.night.cfg(); return n.on && n.a !== n.b ? `${n.a}시부터 ${n.b}시까지 난 신호는 모아 두었다가 ${n.b}시에 한 번에 보내요.` : '자는 동안 난 신호를 모아 두었다가 아침에 한 번에 받을 수도 있어요.' })()} <button class="tb-a" id="sv-night">알림 설정에서 바꾸기</button></p>
        <div class="row"><a class="btn" id="sv-link" target="_blank" rel="noopener">텔레그램 연결하기 ↗</a><button class="btn" id="sv-test">시험 알림</button><span id="sv-tgst" class="st"></span></div>
        <div class="row"><button class="btn" id="sv-wp">📱 이 기기로 알림 받기</button><button class="btn" id="sv-wpt">시험 푸시</button><span id="sv-wpst" class="st"></span></div>
        <p class="dim">📱 텔레그램 없이 이 기기 알림으로 와요 (서버 v1.8부터). 위에서 고른 공지·뉴스·신호도 같이 오고, 누르면 그 차트가 열려요. 아이폰은 Safari 공유 → "홈 화면에 추가"로 연 앱에서 켜요 (iOS 16.4 이상).</p></section>
      <section><h4>뉴스 번역</h4><div class="row"><label><input type="checkbox" id="sv-tr" ${store.get('srvTr', true) ? 'checked' : ''}> 영어 뉴스 제목을 한국어로 보기</label><span id="sv-trst" class="st"></span></div></section>
    </div>`, (mb) => {
      const $ = s => mb.querySelector(s), say = (id, t, bad) => { const e = $(id); e.textContent = t; e.classList.toggle('bad', !!bad) };
      /* 백업: lc_로 시작하는 저장값(서버 연결 · 잠깐 담아 둔 시세 · 오류 기록은 빼고) + 원하면 일지 그림 */
      $('#bk-out').onclick = async () => { const data = {};
        for(let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if(k.startsWith('lc_') && !LC.marks.junk.test(k)) data[k] = localStorage.getItem(k) }
        let imgs = null; if($('#bk-img').checked){ try{ imgs = await LC.idb.get('jrImg') }catch(e){} }
        const d = new Date(), name = `wuho-backup-${d.getFullYear()}${LC.pad(d.getMonth()+1)}${LC.pad(d.getDate())}.json`;
        const url = URL.createObjectURL(new Blob([JSON.stringify({ app:'wuho', v:1, t:Date.now(), data, imgs })], { type:'application/json' }));
        LC.download(name, url); setTimeout(() => URL.revokeObjectURL(url), 5000); say('#bk-st', `${Object.keys(data).length}개 항목${imgs ? ` · 그림 ${Object.keys(imgs).length}장` : ''} 내보냈어요`) };
      $('#bk-in').onclick = () => $('#bk-file').click();
      $('#bk-file').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if(!f) return;
        try{ let j = null; try{ j = JSON.parse(await f.text()) }catch(x){} if(!j || j.app !== 'wuho' || !j.data || typeof j.data !== 'object') throw new Error('우호 백업 파일이 아니에요');
          const n = Object.keys(j.data).filter(k => k.startsWith('lc_') && k !== 'lc_tomb' && !LC.marks.junk.test(k)).length;
          if(!confirm(`백업(${new Date(j.t).toLocaleString()})의 ${n}개 항목으로 지금 설정을 바꿀까요? 그림과 일지는 지금 없는 기록만 더하고, 이 파일에 없는 설정은 그대로 둬요. 바꾼 뒤 새로 고쳐요.`)) return;
          if(LC.snap) await LC.snap.keep('백업 파일을 불러오기 전').catch(() => {}); LC.sync.bring(j.data);
          /* 차트 그림은 이 사이트가 만드는 모양(그림 글자)만 받아요 */
          const pic = v => [].concat(v).every(x => x == null || (typeof x === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(x))), im = Object.entries(j.imgs && typeof j.imgs === 'object' ? j.imgs : {}).filter(([, v]) => pic(v));
          if(im.length) await LC.idb.change('jrImg', cur => ({ ...(cur || {}), ...Object.fromEntries(im) }));
          this.renew('불러왔어요. 새로 고칠게요'); say('#bk-st', '불러왔어요. 새로 고칠게요') }
        catch(err){ say('#bk-st', err.message, true) } };
      const paint = () => { const i = this.info; $('#sv-code').textContent = this.code || '아직 없음';
        say('#sv-st', !this.on ? '주소를 넣고 연결 확인을 눌러 주세요' : !i ? '확인 전' : `연결됨 · 서버 v${esc(String(i.v || '?'))} · 텔레그램 ${i.tg ? '✓' : '✗ (TG_TOKEN 없음)'} · 웹 푸시 ${i.wp ? '✓' : `✗ (v${NEED_V} 필요)`} · 번역 ${i.ai ? '✓' : '✗ (번역 연결 없음)'} · 저장소 ${i.kv ? '✓' : '✗'}`
          + (oldV(i) ? ` · ⚠ 서버 코드가 옛 버전이에요. 아래에서 자동 업데이트를 켜거나 새 코드(v${NEED_V})를 복사해 Cloudflare에 붙여 넣으면 ${newIn(i)}` : ''), this.on && i && (!(i.kv && i.tg) || oldV(i)));
        say('#sv-trst', this.info && this.info.ai && this.atLeast(2.7) && !this.code ? '연결 코드가 있어야 번역해요. 위의 “이 기기 설정 올리기”로 먼저 만들어 주세요' : this.info && !this.info.ai ? '서버에 번역이 아직 꺼져 있어요. Cloudflare 워커 설정 → 바인딩에서 Workers AI 를 이름 AI 로 넣으면 키 없이 무료로 켜져요' : this.info && this.info.aiKind === 'workers-ai' ? 'Cloudflare 무료 번역 모델을 쓰는 중이에요' : '');
        const a = $('#sv-link'); if(i && i.bot && this.code){ a.href = `https://t.me/${i.bot}?start=${this.code}`; a.classList.remove('off') } else { a.removeAttribute('href'); a.classList.add('off') } };
      const tgStatus = async () => { if(!this.on || !this.code) return say('#sv-tgst', '먼저 동기화 코드를 만들어 주세요(“이 기기 설정 올리기”)');
        try{ const d = await this.api('/tg/status/' + this.code); say('#sv-tgst', d.linked ? `연결됨 · 서버에 알림 ${d.alerts}개` : '아직 연결 안 됨: 위 버튼으로 봇을 열고 시작(Start)을 눌러 주세요') }catch(e){ say('#sv-tgst', e.message, true) } };
      const run = (id, fn) => async () => { say(id, '처리 중…'); try{ say(id, await fn()) }catch(e){ say(id, e.message, true) } paint() };
      /* 되돌릴 수 없는 단추는 6초 안에 두 번 눌러야 해요 */
      const twice = (b, again, fn) => { const t = b.textContent; let tm; b.onclick = () => { clearTimeout(tm); const on = b.dataset.sure === '1', off = () => { b.dataset.sure = ''; b.textContent = t; b.classList.remove('pri') }; off(); if(on) return fn(); b.dataset.sure = '1'; b.textContent = again; b.classList.add('pri'); tm = setTimeout(off, 6000) } };
      const hm = t => { const d = new Date(t), s = `${LC.pad(d.getHours())}:${LC.pad(d.getMinutes())}`; return d.toDateString() === new Date().toDateString() ? '오늘 ' + s : `${d.getMonth() + 1}월 ${d.getDate()}일 ${s}` };
      const syncSt = () => { if(!this.on || !this.code) return; const t = store.get('srvOkAt', 0);
        if(this.dead) say('#sv-sy', '이 코드는 서버에 더 없어요. 다른 기기에서 코드를 바꿨으면 그 기기의 새 연결 링크를 넣고, 아니면 “이 기기 설정 올리기”로 새 코드를 만들어 주세요', true);
        else if(this.err) say('#sv-sy', `${hm(this.err.t)}에 맞추지 못했어요. ${this.err.m}`, true); else if(t) say('#sv-sy', `마지막으로 맞춘 때: ${hm(t)}`) };
      $('#sv-chk').onclick = run('#sv-st', async () => { let u = $('#sv-url').value.trim(); if(u && !/^https:\/\//.test(u)) u = 'https://' + u; store.set('srvUrl', u); if(!u){ this.info = null; return '서버 연결을 껐어요' } await this.check(); setTimeout(tgStatus, 100); return '연결됐어요' });
      $('#sv-up').onclick = run('#sv-sy', async () => { const n = await this.upload(true); setTimeout(tgStatus, 50); this.pushAlerts(); return `설정 ${n}개를 올렸어요` });
      $('#sv-dn').onclick = run('#sv-sy', async () => { if(!this.code) throw new Error('아직 코드가 없어요'); const n = await this.download(); setTimeout(() => location.reload(), 900); return `설정 ${n}개를 가져왔어요. 새로 고칠게요` });
      $('#sv-use').onclick = run('#sv-sy', async () => { const L = this.parseLink($('#sv-in').value); if(L){ this.askLink(L); return '' } if(!this.on) throw new Error('먼저 서버 주소를 넣고 연결 확인을 눌러 주세요. 연결 링크를 넣으면 주소까지 한 번에 돼요');
        const c = $('#sv-in').value.trim().toUpperCase(); if(!/^[A-Z2-9]{10}$/.test(c)) throw new Error('코드는 10자리예요'); const n = await this.download(c); setTimeout(() => location.reload(), 900); return `설정 ${n}개를 가져왔어요. 새로 고칠게요` });
      /* 지난 사본: 이 칸을 펼 때 받아 와요 */
      const days = async () => { const box = $('#sv-days'); if(!this.on || !this.code || this.dead) return void (box.innerHTML = '<div class="st">연결 코드가 있어야 볼 수 있어요</div>'); if(!this.atLeast(2.7)) return void (box.innerHTML = `<div class="st">서버 v2.7부터 쓸 수 있어요. 지금 서버는 v${esc(String((this.info || {}).v || '?'))}이에요</div>`);
        box.innerHTML = '<div class="st">불러오는 중…</div>';
        try{ const L = (await this.days()).sort((a, b) => b.at - a.at); box.innerHTML = L.length ? L.map(x => `<div class="ah-r"><b>${esc(hm(x.at))}</b><span>${esc([x.nm, x.sum, x.id === 'b' ? '통째로 바꾸기 직전' : ''].filter(Boolean).join(' · '))}</span><button class="btn" data-day="${esc(x.id)}">이때로 되돌리기</button></div>`).join('') : '<div class="st">아직 남은 사본이 없어요. 하루가 바뀌고 처음 맞출 때 전날 것이 남아요</div>';
          box.querySelectorAll('[data-day]').forEach(b => twice(b, '한 번 더 누르면 되돌려요', run('#sv-kst', async () => { const r = await this.dayBack(b.dataset.day); this.renew('되돌렸어요. 새로 고칠게요'); return `설정 ${r.n}개를 그때 것으로 바꾸고, 없어졌던 그림과 일지 ${r.add}개를 다시 넣었어요` }))) }
        catch(e){ box.innerHTML = `<div class="st bad">${esc(e.message)}</div>` } };
      $('#sv-keep').ontoggle = e => { if(e.target.open) days() };
      const need27 = () => { if(!this.on || !this.code || this.dead) throw new Error('연결 코드가 없어요'); if(!this.atLeast(2.7)) throw new Error('서버 v2.7부터 할 수 있어요. 먼저 서버 코드를 업데이트해 주세요') };
      twice($('#sv-mv'), '한 번 더 누르면 바꿔요', run('#sv-kst', async () => { need27(); const d = await this.move(); $('#sv-qrbox').hidden = $('#sv-lcp').hidden = true; setTimeout(tgStatus, 50);
        return `새 코드로 바꿨어요. 다른 기기는 아래 “휴대폰 연결 QR”로 다시 이어 주세요${d.tg ? '. 텔레그램 연결은 그대로 옮겼어요. 내 텔레그램으로 온 안내가 없으면 “텔레그램 연결하기”를 다시 눌러 주세요' : ''}` }));
      twice($('#sv-del'), '정말 지울까요? 되돌릴 수 없어요', run('#sv-kst', async () => { need27(); await this.wipe(); $('#sv-tg').checked = $('#sv-push').checked = false; $('#sv-qrbox').hidden = $('#sv-lcp').hidden = true; wpPaint(); say('#sv-sy', ''); say('#sv-tgst', ''); $('#sv-days').innerHTML = '';
        return '서버에 있던 설정 · 일지 · 알림 · 텔레그램 연결 · 사본을 모두 지웠어요. 이 기기의 것은 그대로예요' }));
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
      let hello = '';   /* 막 연결한 휴대폰에 보여 줄 말. 서버 답이 늦게 와서 단추를 다시 그려도(wpPaint) 남아 있게 */
      if(sessionStorage.srvLinked){ const n = sessionStorage.srvLinked; delete sessionStorage.srvLinked; setTimeout(() => { say('#sv-wpst', hello = this.wpOk ? `PC 설정 ${n}개를 가져왔어요. 이제 위 버튼을 누르면 이 휴대폰으로도 알림이 와요` : this.iosHome ? `PC 설정 ${n}개를 가져왔어요. 아이폰은 Safari 공유 → "홈 화면에 추가"로 앱을 만들고, 그 앱의 내 서버에서 코드 칸에 연결 링크를 붙여넣은 뒤 알림을 켜 주세요` : `PC 설정 ${n}개를 가져왔어요`); const b = $('#sv-wp'); b.classList.add('pulse'); b.scrollIntoView({ block: 'center' }) }, 50) }
      $('#sv-tg').onchange = e => { store.set('srvTg', e.target.checked); if(e.target.checked) this.pushAlerts() };
      $('#sv-link').onclick = e => { if(!$('#sv-link').href){ e.preventDefault(); say('#sv-tgst', !this.code ? '먼저 “이 기기 설정 올리기”로 코드를 만들어 주세요' : '먼저 연결 확인을 눌러 주세요', true) } else { store.set('srvTg', true); $('#sv-tg').checked = true; this.pushAlerts(); let n = 0; const t = setInterval(async () => { if(!document.body.contains(mb) || ++n > 20) return clearInterval(t); await tgStatus(); if(/^연결됨/.test($('#sv-tgst').textContent)) clearInterval(t) }, 4000) } };
      $('#sv-auto').onchange = e => store.set('srvAuto', e.target.checked);
      $('#sv-al').onclick = () => { this.alerts() }; $('#sv-night').onclick = () => { mb.closest('.modal-bg')._close(); LC.alertHub() };
      const opt = () => this.code && this.api('/opt/' + this.code, { method: 'PUT', body: { upbit: $('#sv-up1').checked, news: $('#sv-nw').checked, weekly: $('#sv-wk').checked, cal: $('#sv-cal').checked, tb: $('#sv-tb').checked, bs: $('#sv-bs').checked, bl: $('#sv-bl').checked, b4: $('#sv-b4').checked, bo: $('#sv-bo').checked, fl: $('#sv-fl').checked, ew: $('#sv-ew').checked, u4: $('#sv-u4').checked, rs: $('#sv-rs').checked, ...this.tbOpt(), ...this.rsOpt() } }).catch(e => say('#sv-tgst', e.message, true));
      $('#sv-up1').onchange = $('#sv-nw').onchange = $('#sv-wk').onchange = $('#sv-cal').onchange = $('#sv-tb').onchange = opt; $('#sv-bs').onchange = () => { store.set('srvBs', $('#sv-bs').checked); opt() };
      $('#sv-bl').onchange = () => { store.set('srvBl', $('#sv-bl').checked); opt() }; $('#sv-b4').onchange = () => { store.set('srvB4', $('#sv-b4').checked); opt() }; $('#sv-fl').onchange = () => { store.set('srvFl', $('#sv-fl').checked); opt() }; $('#sv-ew').onchange = () => { store.set('srvEw', $('#sv-ew').checked); opt() };
      $('#sv-u4').onchange = () => { const c = $('#sv-u4'), i = this.info; if(c.checked && i && i.ok !== false && !this.atLeast(2.3)){ c.checked = false; return say('#sv-tgst', `통합의 파동 알림은 서버 v2.3부터예요. 지금 서버(v${i.v || '?'})를 새 코드로 바꾼 뒤에 켤 수 있어요`, true) } store.set('srvU4', c.checked); opt() };   /* 서버가 보내는 알림은 스캐너가 한 번 더 보내지 않게 */
      $('#sv-bo').onchange = () => { const c = $('#sv-bo'), i = this.info; if(c.checked && i && i.ok !== false && !this.atLeast(2.8)){ c.checked = false; return say('#sv-tgst', `밤 9시 예약 알림은 서버 v2.8부터예요. 지금 서버(v${i.v || '?'})를 새 코드로 바꾼 뒤에 켤 수 있어요`, true) } store.set('srvBo', c.checked); opt() };
      $('#sv-rs').onchange = () => { const c = $('#sv-rs'), i = this.info; if(c.checked && i && i.ok !== false && !this.atLeast(2.6)){ c.checked = false; return say('#sv-tgst', `상대강도 14종목 알림은 서버 v2.6부터예요. 지금 서버(v${i.v || '?'})를 새 코드로 바꾼 뒤에 켤 수 있어요`, true) } store.set('srvRs', c.checked); opt() };
      $('#sv-push').onchange = e => store.set('srvPush', e.target.checked);
      if(this.on && this.code) this.pull().then(d => { wpPaint(); const o = (d && d.opt) || {}; $('#sv-up1').checked = o.upbit !== false; $('#sv-nw').checked = o.news !== false; $('#sv-wk').checked = o.weekly !== false; $('#sv-cal').checked = o.cal !== false; $('#sv-tb').checked = o.tb === true; $('#sv-bs').checked = o.bs === true; store.set('srvBs', o.bs === true);
        $('#sv-bl').checked = o.bl === true; $('#sv-b4').checked = o.b4 === true; store.set('srvB4', o.b4 === true); $('#sv-bo').checked = o.bo === true; store.set('srvBo', o.bo === true); $('#sv-fl').checked = o.fl === true; $('#sv-ew').checked = o.ew === true; store.set('srvEw', o.ew === true); $('#sv-u4').checked = o.u4 === true; store.set('srvU4', o.u4 === true); $('#sv-rs').checked = o.rs === true; store.set('srvRs', o.rs === true); store.set('srvBl', o.bl === true); store.set('srvFl', o.fl === true) });
      else { $('#sv-up1').checked = $('#sv-nw').checked = $('#sv-wk').checked = $('#sv-cal').checked = true }
      $('#sv-test').onclick = run('#sv-tgst', async () => { await this.api('/tg/test', { method: 'POST', body: { code: this.code } }); return '보냈어요. 텔레그램을 확인해 보세요' });
      const wpPaint = () => { const on = store.get('srvWp', false), n = this.remote && this.remote.wp;
        $('#sv-wp').textContent = on ? '이 기기 알림 끄기' : '📱 이 기기로 알림 받기'; $('#sv-wpt').disabled = !on;
        say('#sv-wpst', hello && !on ? hello : !this.wpOk ? (this.iosHome ? '아이폰은 홈 화면에 추가한 앱에서 켤 수 있어요' : '이 브라우저는 웹 푸시를 못 받아요') : on ? `켜짐${n ? ` · 이 코드로 받는 기기 ${n}대` : ''}` : '') };
      $('#sv-wp').onclick = run('#sv-wpst', async () => { if(store.get('srvWp', false)){ await this.wpOff(); wpPaint(); return '이 기기 알림을 껐어요' }
        const d = await this.wpOn(); $('#sv-tg').checked = true; if(this.remote) this.remote.wp = d.n; wpPaint(); return `켰어요 · 받는 기기 ${d.n}대. 시험 푸시로 확인해 보세요` });
      $('#sv-wpt').onclick = run('#sv-wpst', async () => { const d = await this.api('/wp/' + this.code + '/test', { method: 'POST' }); return `보냈어요 (기기 ${d.sent}/${d.n}대). 안 오면 기기의 알림 설정을 확인해 주세요` });
      wpPaint(); syncSt();
      $('#sv-tr').onchange = e => { store.set('srvTr', e.target.checked); LC.news && LC.news.items.length && (e.target.checked ? this.translate(LC.news.items, () => LC.bus && LC.bus.emit && LC.bus.emit('newsTr')) : (LC.news.items.forEach(x => delete x.ko), LC.bus && LC.bus.emit && LC.bus.emit('newsTr'))) };
      paint(); if(this.on) this.check().then(paint, () => say('#sv-st', '서버에 닿지 않아요. 주소를 확인해 주세요', true)).then(tgStatus);
    }, 'mid');
  }
};
if(LC.Drawings){ const o = LC.Drawings.prototype.save; LC.Drawings.prototype.save = function(){ o.call(this); const has = this.items.some(x => x.type === 'alert' || (x.o && x.o.al)); if(has || this._hadAlert) S.pushAlerts(); this._hadAlert = has } }
/* 휴대폰 연결 링크로 열었을 때: 묻고 가져온 뒤 새로 고치고, 내 서버 창을 열어 알림 켜기 단추를 보여 줘요 */
{ const L = /^#link=/.test(location.hash) && S.parseLink(location.hash); if(L || /^#link=/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search);
  if(L) setTimeout(() => S.askLink(L), 1200);
  else if(sessionStorage.srvLinked) setTimeout(() => S.open(), 1500) }
if(S.on){ S.check().then(i => { if(oldV(i) && Date.now() - store.get('srvOldWarn', 0) > 864e5){ store.set('srvOldWarn', Date.now());
    setTimeout(() => LC.toast(`내 서버가 옛 버전(v${i.v || '?'})이에요. ${HOWUP(NEED_V)} ${newIn(i)}.`, 'alert', 12000), 3000) } }).catch(() => {}); setTimeout(() => S.wpKeep(), 8000); if(LC.Drawings){ setTimeout(() => S.pull(), 4000); setInterval(() => S.pull(), 60000) } }
/* 웹 푸시 알림을 누르면 서비스 워커가 열려 있는 창으로 주소를 보내요: 그 종목 차트(?s=, 스캐너 신호면 &sig=스캐너&t=시간봉&d=방향&at=신호 봉)나 패널(?panel=)을 열어요 */
if('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => { const d = e.data || {}, A = LC.app; if(d.type !== 'open' || !d.url || !A) return;
  try{ const u = new URL(d.url, location.href), q = u.searchParams, s = q.get('s'), pn = q.get('panel');
    if(s && /^[A-Za-z0-9]{1,12}:?[A-Za-z0-9]{1,24}$/.test(s)){ const g = A.sigOf(q); if(g) A.openSig(g); else A.openSymbol(s, ['futures', 'spot', 'hl'].includes(q.get('m')) ? q.get('m') : s.includes(':') ? 'hl' : 'futures') }
    else if(pn && A.hasPanel(pn)) A.openScan(pn) }catch(x){} });
})();
