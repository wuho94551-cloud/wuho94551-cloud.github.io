/* 기기끼리 맞추기 (설정 동기화): 내 서버를 사이에 두고 이 기기와 다른 기기의 저장값을 맞춰요. 서버 연결 · 알림 · 설정 창은 js/server.js에 있어요.
   - 그림과 매매 일지는 기록(번호) 하나씩 합쳐요. 같은 기록은 나중에 고친 것이 남고, 지운 기록(lc_tomb, 90일 보관)은 지운 뒤에 다시 고친 적이 없으면 빠져요
   - 나머지 설정은 항목마다 나중에 바꾼 것이 남아요. 바꾼 시각은 js/util.js가 lc_srvT에 적고, 서버에도 자료와 함께 올려요
   - 서버 것을 제대로 받았을 때만 올려요. 그 사이 다른 기기가 먼저 올렸으면(409) 다시 받아서 합쳐요 */
(() => {
const { store } = LC, S = LC.srv, M = LC.marks, MIN = 6e4, DAY = 864e5, has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const obj = s => { try{ const v = JSON.parse(s); return v && typeof v === 'object' && !Array.isArray(v) ? v : {} }catch(e){ return {} } };
const each = k => k === 'lc_journal' || k.startsWith('lc_dr_');   /* 기록 하나씩 합치는 것 */
/* 사람이 바꾼 설정이 아닌 것 (이미 알렸다는 표시, 한 번만 보여 주는 안내, 최근에 찾은 것 등). 이것만 바뀌었을 때는 올리지도, 화면을 새로 고치지도 않고 다른 것을 맞출 때 같이 가요 */
const QUIET = /^lc_(alert(Log|Seen|Unseen)|(ax|v|inst)Hint|bubOff1|briefDay|chartSave|clSeen|drawClip|drillLog|watchLog|ew(AltLag|Day|LowDay|Rg|Seen|Week)|fSeen|nc(Card|OkToast)|now(Dot|Seen)|palRecent|srRecent|recentColors|rsSeen|sc_\w+(Seen|Fin)|tb(Mode|Prev|Seen)|tourDone|uScanSeen|visits)$/;
/* 보던 화면의 모습 (열어 둔 칸, 폭, 고른 탭). 사이트를 새로 열 때는 받지만, 이미 열어 둔 화면에 바꾸겠냐고 묻지는 않아요 */
const LOOK = /^lc_(viewsM?|layout|panel|sym|market|tf|myscTab|myscFold|detailH|aside(W|Hidden)|m(Tab|kTab|kSsCoin|DataPer|Cum|TrMin|Unit|bdFold)|cbdFold|newsTab2|rdTab|indTab|indSel|ls(Cat|Sub|Sort2)|srCat|ofTab|arb(Tab|Sort)|kpSort|dsScope|selBarPos|plPos|railHide|alStripHide|toolPick|fav(Tools|BarOn)|bookMode|cmp|nw\w+)$/;
/* 쓸 때마다 저장값을 다시 읽는 것. 그림 · 일지처럼 화면을 새로 고치지 않고 바로 받아요 */
const LIVE = /^lc_(favs_\w+|memo_.+|condAlerts|paper|pf|tbMine|xAccts)$/;
/* 뉴스 페이지는 제가 쓰는 것만 받아요. 나머지는 차트 화면을 열 때 받아요 */
const mineViews = 'lc_' + LC.viewsKey, otherViews = 'lc_' + LC.viewsOther;   /* PC와 휴대폰은 켠 지표를 따로 적어요. 다른 쪽 것이 바뀌었다고 화면을 새로 고치거나 묻지 않아요 */
const mine = k => !!LC.app || /^lc_(theme|nw|xAccts)/.test(k);
/* 받아서 새로 고친 때 (1분 안에 또 새로 고치지 않게). 화면마다 따로 적어요: 뉴스 페이지가 방금 새로 고쳤어도 차트 화면은 제 것을 받아야 해요 */
const PULLED = 'srvPulled' + (/news\.html$/.test(location.pathname) ? 'News' : '');
const NAMES = [[/^lc_viewsM?$/, '차트에 켠 지표'], [/^lc_ls/, '종목 목록'], [/^lc_(ind|style|draw|chartStyle)/, '지표 묶음과 그리기 모양'], [/^lc_(alert|night)/, '알림 설정'], [/^lc_(jr|risk)/, '일지 · 위험 설정'], [/^lc_(tb|ew|uScan|fScan|rs|sc_|nowSig|scout)/, '스캐너 설정'], [/^lc_(theme|iconSize)/, '화면 모양']];
const nameOf = keys => { const L = [...new Set(keys.map(k => (NAMES.find(([re]) => re.test(k)) || [0, '그 밖의 설정'])[1]))]; return L.slice(0, 3).join(', ') + (L.length > 3 ? ' 등' : '') };
const inds = s => { try{ return JSON.stringify(JSON.parse(s).map(v => v.inds)) }catch(e){ return '' } };

const tsOf = x => +(x.upd || x.closeAt || x.at) || 0;
const prune = T => { const old = Date.now() - 90 * DAY; Object.keys(T).forEach(id => { if(!(T[id] > old)) delete T[id] }); return T };
/* 목록 둘을 기록 하나씩 합쳐요. 순서는 a를 따르고, b에만 있는 것은 뒤에 붙여요 */
function mergeList(a, b, tomb){ const B = new Map(b.map(x => [x.id, x])), seen = new Set(), out = [];
  const put = x => { if(seen.has(x.id)) return; seen.add(x.id); if(tomb[x.id] >= tsOf(x)) return; delete tomb[x.id]; out.push(x) };
  a.forEach(x => { const o = B.get(x.id); put(o && tsOf(o) > tsOf(x) ? o : x) }); b.forEach(put); return out }

/* 이 기기(L)와 서버(R)를 견줘요. 둘 다 { data: { 열쇠: 글 }, T: { 열쇠: 바꾼 시각 }, tomb, u: 시각을 모르는 항목에 쓸 시각 }.
   force: 설정을 한쪽 것으로 ('local' 이 기기 · 'remote' 서버. 그림과 일지는 언제나 합쳐요). 시각이 같으면 이 기기 것이 남아요.
   data · T · tomb = 맞춘 결과, down = 이 기기가 받을 열쇠, up = 서버가 받을 열쇠 */
function plan(L, R, force){
  const tomb = {}, data = {}, T = {}, down = [], up = [], now = LC.now();
  [L.tomb, R.tomb].forEach(o => Object.keys(o).forEach(id => { tomb[id] = Math.max(tomb[id] || 0, +o[id] || 0) })); prune(tomb);
  new Set([L.data, L.T, R.data, R.T].flatMap(o => Object.keys(o))).forEach(k => {
    if(!k.startsWith('lc_') || M.local.test(k) || k === 'lc_tomb') return;
    const a = L.data[k], b = R.data[k], ta = +L.T[k] || (a === undefined ? 0 : L.u), tb = +R.T[k] || (b === undefined ? 0 : R.u), t = Math.max(ta, tb);
    if(a === undefined && b === undefined){ if(t > now - 90 * DAY) T[k] = t; return }   /* 양쪽에서 지운 것은 지운 시각만 */
    if(each(k)){ const A = LC.idList(a), B = LC.idList(b), s = JSON.stringify(tb > ta ? mergeList(B, A, tomb) : mergeList(A, B, tomb)), go = s !== (b || '[]');
      if(s !== (a || '[]')) down.push(k); if(go) up.push(k); data[k] = s; T[k] = go ? Math.max(ta, tb + 1) : t; return }
    if(a === b){ data[k] = a; if(t) T[k] = t; return }
    const knowL = a !== undefined || has(L.T, k), knowR = b !== undefined || has(R.T, k);   /* 한쪽이 아예 모르는 항목은 아는 쪽 것으로 */
    const own = !knowL ? false : !knowR ? true : force ? force === 'local' : ta >= tb, v = own ? a : b;
    if(v !== undefined) data[k] = v; T[k] = own ? Math.max(force === 'local' ? now : ta, tb + 1) : tb; (own ? up : down).push(k) });
  return { data, T, tomb, down, up } }

/* 이 기기의 저장값과 바꾼 시각. 지문이 다르면 시각을 안 적고 바뀐 것이라 지금 바꾼 것으로 봐요 */
const here = () => { M.flush(); const data = {}, T = {}, W = M.read(), now = LC.now();
  for(let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if(k && k.startsWith('lc_') && !M.local.test(k) && k !== 'lc_tomb') data[k] = localStorage.getItem(k) }
  Object.keys(W).forEach(k => { const [at, fp] = W[k]; T[k] = !at || fp === M.print(k) ? at : now });
  return { data, T, tomb: obj(localStorage.getItem('lc_tomb')), u: +store.get('srvSyncAt', 0) || 0 } };
/* 맞춘 뒤의 시각 적기. 아직 안 받은 것(left)은 이 기기가 알던 시각으로 남겨서, 다음에도 서버 것이 새것으로 보이게 해요 */
const jot = (P, L, left) => { const W = {}; Object.keys(P.T).forEach(k => { W[k] = [left.includes(k) ? Math.max(1, +L.T[k] || (has(L.data, k) ? L.u : 0)) : P.T[k], M.print(k)] }); M.write(W) };
/* 서버의 지난 사본을 고를 때 보여 줄 한 줄 */
const sumOf = data => { let d = 0, j = 0; Object.keys(data).forEach(k => { if(each(k)){ const n = LC.idList(data[k]).length; k === 'lc_journal' ? j += n : d += n } }); return [d ? `그림 ${d}개` : '', j ? `일지 ${j}건` : ''].filter(Boolean).join(' · ') };

/* 일지와 그림을 저장할 때마다: 빠진 기록에는 지운 시각을 남기고, 되살아난 기록은 지금 고친 것으로 해요 (다른 기기에 남은 지운 표시보다 새것이 되게) */
function track(k, v){ if(!Array.isArray(v)) return; const T = store.get('tomb', {}) || {}, live = new Set(v.map(x => x && x.id).filter(Boolean)); let ch = false;
  LC.idList(localStorage.getItem('lc_' + k)).forEach(x => { if(!live.has(x.id)){ T[x.id] = LC.after(tsOf(x)); ch = true } });
  v.forEach(x => { if(x && x.id && T[x.id]){ x.upd = LC.after(tsOf(x), T[x.id]); delete T[x.id]; ch = true } });
  if(ch) try{ localStorage.setItem('lc_tomb', JSON.stringify(prune(T))) }catch(e){} }
let hold = false;   /* 곧 새로 고칠 화면이 옛 설정을 다시 적지 않게 */
{ const set0 = store.set.bind(store); store.set = (k, v) => { const n = 'lc_' + k; if(hold && !each(n) && !M.local.test(n)) return true; if(each(n)) track(k, v); return set0(k, v) } }

/* 백업 넣기. 설정은 백업의 값으로 바꾸고, 그림과 일지는 지금 없는 기록만 더해요 (지운 기록도 되살아나요. 그 뒤에 고친 기록은 그대로 둬요). 돌려줌: { n 바뀐 설정, add 더한 기록 } */
function bring(data){ const tomb = prune(obj(localStorage.getItem('lc_tomb'))), put = {}, R = { n: 0, add: 0 };
  Object.entries(data).forEach(([k, v]) => { if(!k.startsWith('lc_') || typeof v !== 'string' || M.junk.test(k) || k === 'lc_tomb') return;
    if(!each(k)){ if(localStorage.getItem(k) !== v){ put[k] = v; R.n++ } return }
    const L = LC.idList(localStorage.getItem(k)), at = new Map(L.map((x, i) => [x.id, i])), n = R.add; let ch = false;
    LC.idList(v).forEach(x => { const i = at.get(x.id); if(i === undefined){ if(tomb[x.id]){ x.upd = LC.after(tsOf(x), tomb[x.id]); delete tomb[x.id] } L.push(x); R.add++ } else if(tsOf(x) > tsOf(L[i])){ L[i] = x; ch = true } });
    if(ch || R.add > n) put[k] = JSON.stringify(L) });
  save(put, tomb); return R }
/* 그날의 모습 그대로 되돌리기: 그날 없던 설정과 기록은 지워요. skip: 되돌리지 않을 열쇠 */
function exact(data, skip){ const tomb = prune(obj(localStorage.getItem('lc_tomb'))), put = {}, keys = new Set(Object.keys(data)); for(let i = 0; i < localStorage.length; i++) keys.add(localStorage.key(i));
  keys.forEach(k => { if(!k || !k.startsWith('lc_') || skip(k) || k === 'lc_tomb') return; const a = localStorage.getItem(k), v = data[k]; if((a === null ? undefined : a) === v) return; if(!each(k)){ put[k] = v; return }
    const was = new Map(LC.idList(a).map(x => [x.id, x])), L = LC.idList(v); L.forEach(x => { const o = was.get(x.id); if(tomb[x.id] || (o && JSON.stringify(o) !== JSON.stringify(x))){ x.upd = LC.after(tsOf(x), o && tsOf(o), tomb[x.id]); delete tomb[x.id] } was.delete(x.id) });
    was.forEach((x, id) => { tomb[id] = LC.after(tsOf(x)) }); put[k] = v === undefined ? undefined : JSON.stringify(L) });
  save(put, tomb) }
/* 지운 표시를 먼저 적어요: 다른 창은 그림이 빠진 것을 보고 지운 것인지 이 표시로 가려요 (js/drawings.js의 follow) */
function save(put, tomb){ const was = localStorage.getItem('lc_tomb');
  if(!LC.putAll({ lc_tomb: JSON.stringify(tomb) }) || !LC.putAll(put)){ LC.putAll({ lc_tomb: was === null ? undefined : was }); throw new Error('저장 공간이 모자라서 넣지 못했어요. 지금 설정은 그대로예요') }
  M.acted = true; Object.keys(put).forEach(k => M.touch(k)); M.flush() }

LC.sync = { plan, mergeList, bring, exact, here, each, QUIET, LOOK, LIVE };
Object.assign(S, { ready: false, dirty: false, err: null, _n: 0, _fails: 0, _miss: 0, _chk: 0,
  /* 서버에 있는 것 받기. 지난번에 받은 그대로면 서버는 그렇다고만 답해요 (v2.7부터) */
  async far(code){ const had = this._far && this._far.code === code ? this._far : null, d = await this.api('/sync/' + code + (had ? '?since=' + had.at : ''));
    if(d && d.same && had && d.at === had.at) return had;
    if(!d || !(d.at > 0) || !d.data || typeof d.data !== 'object') throw new Error('서버에서 받은 설정을 읽지 못했어요');
    Object.keys(d.data).forEach(k => { if(typeof d.data[k] !== 'string') delete d.data[k] });
    return this._far = { code, at: d.at, nm: d.nm || '', data: d.data } },
  /* 한 번 맞추기 (이 기기의 창이 여럿이면 하나씩 차례로)
     open 사이트를 막 연 때 · take 열어 둔 화면에서 "받기"를 누른 때: 둘 다 새 설정까지 적어요. 그 뒤에는 화면을 새로 고쳐야 해요
     pull 받기만 하고 올리지 않기 · force 설정을 한쪽 것으로 · mark 올리기 전의 것을 서버에 사본으로 남기기 */
  sync(o = {}){ const go = () => this._sync(o); return this._run = (this._run || Promise.resolve()).catch(() => {}).then(() => navigator.locks ? navigator.locks.request('lc-sync', go) : go()) },
  async _sync({ open, take, pull, force, mark, code = this.code }){
    /* 이 기기에서 처음 맞출 때는 그 전 모습을 자동 백업에 담아 둬요 */
    if(LC.snap && !store.get('srvKept', 0)){ await LC.snap.keep('기기끼리 처음 맞추기 전').catch(() => {}); store.set('srvKept', 1) }
    for(let n = 0; ; n++){
      const d = await this.far(code), seq = this._n, L = here(), P = plan(L, { data: d.data, T: obj(d.data.lc_srvT), tomb: obj(d.data.lc_tomb), u: d.at }, force);
      /* 열어 둔 화면은 설정을 들고 있다가 다시 적어요. 그래서 바로 읽는 것만 받고, 나머지는 화면을 새로 고칠 때 받아요 */
      const all = !!(open || take || force === 'remote'), got = P.down.filter(k => each(k) || LIVE.test(k) || (all && mine(k))), left = P.down.filter(k => !got.includes(k)), put = { lc_tomb: JSON.stringify(P.tomb) };
      got.forEach(k => { put[k] = P.data[k] });
      if(!LC.putAll(put)) throw new Error('이 기기의 저장 공간이 모자라서 맞추지 못했어요');
      jot(P, L, left); if(got.length) this.refreshLocal(got);
      const r = { n: Object.keys(P.data).length, at: d.at, nm: d.nm, got, set: got.filter(k => !each(k) && !LIVE.test(k) && !QUIET.test(k) && k !== otherViews),
        ask: left.filter(k => !QUIET.test(k) && k !== otherViews && (k === mineViews ? inds(P.data[k]) !== inds(L.data[k]) : !LOOK.test(k))) };
      const send = force === 'local' || P.up.some(k => !QUIET.test(k)); store.set('srvSyncAt', d.at);
      if(!send || pull || (all && r.set.length)){ if(this._n === seq) this.dirty = send; return r }   /* 곧 화면을 새로 고치면 올리는 것은 그 뒤에 */
      const data = { ...P.data, lc_tomb: JSON.stringify(P.tomb), lc_srvT: JSON.stringify(P.T) }; let a;
      try{ a = await this.api('/sync/' + code, { method: 'PUT', ms: 30000, body: { data, dev: this.dev, nm: this.devName(), sum: sumOf(data), base: d.at, ...(mark ? { mark: 1 } : {}) } }) }
      catch(e){ if(e.status === 409 && n < 3){ this._far = null; continue } throw e }
      this._far = { code, at: a.at, nm: this.devName(), data }; store.set('srvSyncAt', a.at); if(!a.same){ const day = Math.floor(Date.now() / DAY); store.set('srvUpN', [day, this.upN() + 1]); store.set('srvUpAt', Date.now()) }
      if(this._n === seq) this.dirty = false; return { ...r, at: a.at, sent: true } } },
  /* 오늘 올린 횟수 (서버 저장소의 하루는 오전 9시에 바뀌어요) */
  upN(){ const [d, n] = store.get('srvUpN', [0, 0]) || [0, 0]; return d === Math.floor(Date.now() / DAY) ? n : 0 },

  /* 단추로 맞추기: 이 기기 설정 올리기(force) · 서버에서 가져오기 (가져온 뒤에는 화면을 새로 고쳐야 해요) */
  async upload(force){ if(!this.code || this.dead) await this.newCode(); const r = await this.sync(force ? { force: 'local', mark: 1 } : {}); this.fine(); return r.n },
  async download(code = this.code){ const d = await this.far(code), n = Object.keys(d.data).filter(k => k !== 'lc_tomb' && !M.local.test(k)).length; if(!n) throw new Error('이 코드에는 아직 올린 설정이 없어요');
    if(LC.snap) await LC.snap.keep('서버에서 가져오기 전').catch(() => {}); if(code !== this.code) store.set('srvSyncAt', 0);
    /* 휴대폰 지표가 아직 서버에 없으면 이 휴대폰의 것을 비워요. 그러면 다음에 열 때 PC의 지표로 시작해요 */
    if(LC.viewsKey === 'viewsM' && !d.data.lc_viewsM) localStorage.removeItem('lc_viewsM');
    await this.sync({ code, force: 'remote' }); store.set('srvCode', code); this.fine(); hold = true; sessionStorage[PULLED] = Date.now(); return n },

  /* 저절로 맞추기: 열 때, 바꾼 뒤, 화면을 닫거나 다른 앱으로 갈 때, 오래 비웠다가 돌아올 때, 열어 둔 동안 5분마다. 안 되면 1 · 2 · 4분…, 길게는 30분 뒤에 다시 해요 */
  async auto(o){ if(!this.autoOn) return null; clearTimeout(this._tm); this._tm = 0; this._chk = Date.now(); let r = null;
    try{ r = await this.sync(o); this.fine(); this.tell(r) }catch(e){ this.err = { t: Date.now(), m: e.message }; this._fails++; if(e.status !== 404) this._miss = 0; else if(++this._miss > 1) this.lost() }
    if(this.dirty) this.later(); return r },
  /* 바꾼 뒤에는 모아서 올려요. 많이 올린 날일수록 사이를 벌려요 (무료 저장소는 하루 1,000번까지 쓸 수 있고, 알림도 같이 써요) */
  later(){ if(this._tm || !this.ready || !this.autoOn) return; const n = this.upN(), gap = n < 60 ? MIN : n < 120 ? 3 * MIN : 10 * MIN, last = Math.min(Date.now(), +store.get('srvUpAt', 0) || 0);
    this._tm = setTimeout(() => { this._tm = 0; this.auto() }, Math.max(8000, last + gap - Date.now(), this._fails ? Math.min(30 * MIN, MIN * 2 ** (this._fails - 1)) : 0)) },
  fine(){ this.err = null; this._fails = this._miss = 0; store.set('srvOkAt', Date.now()) },
  async start(){ const again = Date.now() - (+sessionStorage[PULLED] || 0) < MIN, r = await this.auto({ open: !again });
    if(r && !again && r.set.length){ this.renew(`${r.nm || '다른 기기'}에서 바꾼 설정을 받아 왔어요. 새로 고칠게요`); return }
    this.ready = true; if(this.dirty) this.later() },
  renew(msg){ hold = true; sessionStorage[PULLED] = Date.now(); LC.toast(msg, '', 3000); setTimeout(() => location.reload(), 1200) },
  /* 열어 둔 화면: 다른 기기에서 바꾼 설정이 있으면 받을지 물어요 */
  tell(r){ if(!LC.bar) return; if(!r.ask.length){ LC.bar.off('syncBar'); return } if(this._told === r.at) return; this._told = r.at;
    LC.bar('syncBar', `${r.nm || '다른 기기'}에서 바꾼 설정이 있어요: ${nameOf(r.ask)}. 받으면 화면을 새로 고쳐요`, '받기', async () => { try{ await this.sync({ take: true }); this.renew('받아 왔어요. 새로 고칠게요') }catch(e){ LC.toast('받지 못했어요. ' + e.message, 'alert') } }) },
  /* 다른 기기에서 연결 코드를 바꿨거나 서버 자료를 지웠어요. 잠깐 안 보이는 것일 수도 있어서 두 번 이어서 없을 때만 */
  lost(){ if(!this.code || this.dead) return; store.set('srvLost', this.code); LC.bar && LC.bar('syncBar', '연결 코드가 바뀌었거나 서버 자료가 지워져서 기기끼리 맞추기를 멈췄어요. 이 기기의 설정은 그대로예요', '내 서버 열기', () => this.open()) },
  /* 맞춘 결과를 열려 있는 화면에 반영 */
  refreshLocal(keys){ const A = LC.app; if(!A) return;
    try{ if(keys.some(each)){ A.views.forEach(v => v.drawings && v.drawings.follow()); LC.journal && LC.journal.render() } if(keys.some(k => k.startsWith('lc_favs_'))){ const P = A.panels.find(p => p.id === 'list'); P && P.render && P.render(); LC.fav.sync() } }catch(e){ console.error(e) }
    if(keys.some(k => each(k) || k === 'lc_condAlerts')) this.pushAlerts() },

  /* 서버에 남은 지난 사본 (v2.7부터): 하루가 바뀌면 전날 마지막 것을, 통째로 올리기 전에는 그 직전 것을 남겨요 */
  async days(){ const d = await this.api(`/sync/${this.code}/days`); return d.list || [] },
  async dayBack(id){ const d = await this.api(`/sync/${this.code}/days/${id}`); if(!d || !d.data || typeof d.data !== 'object') throw new Error('그 사본을 읽지 못했어요');
    if(LC.snap) await LC.snap.keep('서버 사본으로 되돌리기 전').catch(() => {}); const r = bring(d.data); hold = true; await this.sync({ mark: 1 }); this.fine(); sessionStorage[PULLED] = Date.now(); return r },
  /* 연결 코드 바꾸기: 서버에 있는 것을 모두 새 코드로 옮기고 옛 코드는 못 쓰게 해요. 웹 푸시는 이 기기 것만 옮겨요 */
  async move(){ await this.sync(); const d = await this.api(`/sync/${this.code}/move`, { method: 'POST', body: { ep: await this.wpEnd() } }); if(!d.code) throw new Error('새 코드를 받지 못했어요'); store.set('srvCode', d.code); this.fine(); return d },
  /* 서버 자료 모두 지우기: 이 기기의 설정은 그대로 두고 연결 코드만 비워요 */
  async wipe(){ await this.api('/sync/' + this.code, { method: 'DELETE' }); await this.wpOff(true); ['srvTg', 'srvPush'].forEach(k => store.set(k, false)); store.set('srvCode', ''); store.set('srvSyncAt', 0); this._far = this.remote = null; this.dirty = false }
});
M.on = k => { if(QUIET.test(k)) return; S._n++; S.dirty = true; S.later() };
document.addEventListener('visibilitychange', () => { if(!S.ready) return; if(!document.hidden){ if(Date.now() - S._chk > 5 * MIN) S.auto() } else if(S.dirty && S.upN() < 120) S.auto() });
setInterval(() => { if(S.ready && !document.hidden && Date.now() - S._chk > 5 * MIN) S.auto() }, MIN);
S.start();
})();
