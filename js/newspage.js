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
