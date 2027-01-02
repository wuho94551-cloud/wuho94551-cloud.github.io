/* 즐겨찾기(내 목록) ☆: 차트 머리줄과 스캐너 · 레이더 줄에서 같이 쓰는 단추. 저장은 app.favToggle 한 곳에서 해요.
   별 모양은 스타일(.fv::before)이 그려요: 줄을 복사하거나 읽어 줄 때 코인 이름 앞에 별이 섞이지 않게요 */
(() => {
const { esc } = LC;
const tip = on => on ? '즐겨찾기에서 빼기' : '즐겨찾기(내 목록)에 넣기';
const F = LC.fav = {
  has: (s, m) => !!LC.app && LC.app.favOf(m).includes(s),
  btn(s, m = 'futures'){ const on = F.has(s, m); return `<button type="button" class="fv${on ? ' on' : ''}" data-fv="${esc(m + '|' + s)}" aria-pressed="${on}" aria-label="즐겨찾기" title="${tip(on)}"></button>` },
  /* 줄 맨 앞 칸: ☆ + 코인 이름 */
  name: (s, nm, m) => `<span class="fv-n">${F.btn(s, m)}<b>${esc(nm)}</b></span>`,
  paint(b, s, m){ const on = F.has(s, m); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); b.title = tip(on) },
  /* 어디서 바꿨든 화면에 있는 ☆를 모두 맞춰요 */
  sync(){ document.querySelectorAll('[data-fv]').forEach(b => { const k = b.dataset.fv, i = k.indexOf('|'); F.paint(b, k.slice(i + 1), k.slice(0, i)) }); F.head(); LC.app.views.forEach(F.view) },
  /* 차트 안 제목 옆 ☆ (휴대폰과 여러 칸일 때 보여요) */
  view(v){ const b = v.box && v.box.querySelector('.lg-fv'); if(b && LC.app) F.paint(b, v.sym, v.market) },
  head(){ const b = document.getElementById('btnFav'), v = LC.app && LC.app.v; if(b && v) F.paint(b, v.sym, v.market) }
};
/* ☆를 눌러도 그 줄의 차트가 열리지 않게 먼저 받아요 */
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-fv]'); if(!b || !LC.app) return; e.stopPropagation(); e.preventDefault(); const k = b.dataset.fv, i = k.indexOf('|'); LC.app.favToggle(k.slice(i + 1), k.slice(0, i)) }, true);
})();
