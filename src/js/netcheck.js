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
  ['rl', '바이낸스 요청 사용량 (1분)', async () => { const u = LC.netUsed ? LC.netUsed('fapi.binance.com') : 0; if(LC.netEase && LC.netEase('fapi.binance.com')) return { st:1, txt:`${u} / 2400 · 천천히`, hint:'조금 전 바이낸스가 요청이 많다고 했어요. 같은 인터넷을 쓰는 다른 기기나 브라우저도 요청을 쓰고 있을 수 있어서, 15분 동안 천천히 받아요.' }; return u > 1400 ? { st:1, txt:`${u} / 2400`, hint:'여러 탭이나 스캐너가 한꺼번에 받고 있어요. 넘치지 않게 저절로 차례를 기다려요.' } : { st:0, txt:`${u} / 2400` } }],
  ['tabs', '열린 우호 탭', async () => { const n = await countTabs(); return n >= 3 ? { st:1, txt:`${n}개`, hint:'탭마다 바이낸스에 따로 요청해서 한도를 나눠 써요. 안 보는 탭은 닫아 두면 막힐 일이 줄어요.' } : { st:0, txt:`${n}개` } }],
  ['store', '저장 공간', async () => { let n = 0; try{ for(let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); n += (k.length + (localStorage.getItem(k) || '').length) * 2 } }catch(e){}
    const mb = n / 1048576; return mb > 4.2 ? { st:1, txt:`${mb.toFixed(1)}MB / 약 5MB`, hint:'거의 찼어요. 안 쓰는 작도나 일지 그림을 지우면 저장이 안 되는 일을 막을 수 있어요.' } : { st:0, txt:`${mb.toFixed(1)}MB / 약 5MB` } }],
  ['clock', '컴퓨터 시계', async () => clockCheck()]
];
/* 열 때마다 카드를 띄울 만한 주의: 서버 버전, 시계, 탭 수 */
const LOUD = new Set(['srv', 'clock', 'tabs', 'live']);
/* 휴대폰은 '모두 정상' 알림이 차트 아래를 가려서 기본으로 안 띄워요 (연결 상태 창에서 켤 수 있어요) */
const PHONE = () => { try{ return LC.app && LC.app.isPhone != null ? !!LC.app.isPhone : matchMedia('(max-width:760px), (max-height:500px) and (pointer:coarse)').matches }catch(e){ return false } };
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
    if(!rows.length){ this.hide(); if(why === 'open' && store.get('ncOkToast', !PHONE())) LC.toast(`접속 점검: ${CHECKS.filter(([k]) => this.res[k] && this.res[k].st === 0).length}곳 모두 정상이에요`, '', 2600); this.shownSig = ''; return }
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
      <label class="nc-opt"><input type="checkbox" data-a="okToast" ${store.get('ncOkToast', !PHONE()) ? 'checked' : ''}> 모두 정상일 때도 잠깐 알려 주기</label></div>` },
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
