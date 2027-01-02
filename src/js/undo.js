/* 되돌리기 · 다시 하기 · 차트 저장.
   그림과 지표를 바꾼 순서대로 하나씩 되돌려요 (Ctrl+Z · 위 줄 ↶), 되돌린 것은 Ctrl+Y나 Ctrl+Shift+Z · ↷로 다시 해요. 칸마다 따로예요.
   그림의 기록은 js/drawings.js(undoStack · redoStack)에, 지표의 기록은 여기(v._ih)에 있어요. 둘 중 나중에 바꾼 것부터 되돌려요. */
(() => {
const { store } = LC, MAX = 50, $ = id => document.getElementById(id);
/* 지표 하나하나의 모습. 상태판 접기(mini)는 지표를 바꾼 것이 아니라서 견주지 않아요 */
const text = inds => JSON.stringify(inds, (k, x) => k === 'mini' ? undefined : x);
const H = v => v._ih || (v._ih = { undo: [], redo: [], now: null });
let n = 0;   /* 바꾼 순서 */

const U = LC.undo = {
  next: () => ++n,
  pick: null,   /* 열려 있는 지표 창 { el, undo }: 그 창이 떠 있으면 지표만 되돌려요 (js/indpick.js) */
  /* 저장할 때마다 불러요: 지표가 지난번과 달라졌으면 그 전 모습을 기록해요. 한 번에 여러 개를 바꾼 것은 한 걸음으로 */
  note(v, inds){ const h = H(v), was = h.now, now = JSON.stringify(inds); h.now = now;
    if(was === null || h.busy || was === now || text(JSON.parse(was)) === text(inds)) return;
    if(!h.step){ h.undo.push({ at: ++n, s: was }); if(h.undo.length > MAX) h.undo.shift(); h.step = true; setTimeout(() => { h.step = false }) }
    this.fresh(v); this.sync() },
  /* 새로 바꾸면 다시 할 것은 없어져요 */
  fresh(v){ H(v).redo = []; if(v.drawings) v.drawings.redoStack = [] },
  last: L => L.length ? L[L.length - 1].at : 0,
  can(v, redo){ if(!v || v.dead) return ''; const k = redo ? 'redo' : 'undo', i = v._rv ? 0 : this.last(H(v)[k]), d = v.drawings ? this.last(v.drawings[k + 'Stack']) : 0; return !i && !d ? '' : i > d ? 'ind' : 'draw' },
  ind(v, redo){ const h = H(v), from = redo ? h.redo : h.undo, to = redo ? h.undo : h.redo, x = from.pop(); if(!x) return false;
    to.push({ at: ++n, s: h.now }); h.busy = true; try{ v.putInds(JSON.parse(x.s), true) }finally{ h.busy = false } this.sync(); return true },
  go(redo){ const v = LC.app.v, k = this.can(v, redo), word = redo ? '다시 했어요' : '되돌렸어요';
    if(!k){ LC.toast(redo ? '다시 할 것이 없어요' : '되돌릴 것이 없어요'); return false }
    if(k === 'ind') this.ind(v, redo); else v.drawings[redo ? 'redo' : 'undo'](); LC.toast((k === 'ind' ? '지표를 ' : '그림을 ') + word, 'ok', 1500); this.sync(); return true },
  sync(){ const v = LC.app.v; [['btnUndo', false], ['btnRedo', true]].forEach(([id, r]) => { const b = $(id); if(b) b.disabled = !this.can(v, r) }) },

  /* 차트 저장 (Ctrl+S). 바꾼 것은 원래 바로바로 저장돼요. 여기서는 지금 모습을 따로 하나 담아 둬서 나중에 이대로 돌아올 수 있게 해요 */
  keep(){ const A = LC.app, v = A.v; if(!v) return; A.save();
    const ok = store.set('chartSave', { at: Date.now(), layout: A.layout, views: A.views.map(x => x.cfg()) }), tf = (LC.TF.find(x => x[0] === v.tf) || [0, v.tf])[1];
    LC.snap.kept(true).catch(() => {});
    if(ok) LC.toast(`차트를 저장했어요 (${LC.assets.base(v.sym)} ${tf} · 지표 ${v.cfg().inds.length}개). 껐다 켜도 이대로 떠요`, 'ok', 3500) },
  saved(){ const s = store.get('chartSave', null); return s && Array.isArray(s.views) && s.views.length ? s : null },
  /* 저장한 차트로 돌아가기: 지금 모습은 자동 백업에 남겨 둬요 */
  async back(){ const s = this.saved(), A = LC.app; if(!s) return LC.toast('아직 저장한 차트가 없어요. Ctrl+S로 저장해요');
    await LC.snap.keep('저장한 차트로 돌아가기 전').catch(() => {}); A.views.forEach(v => { if(v._rv) LC.review.drop(v); else if(v.replay) v.replayExit() });
    A.applyLayout(s.layout || '1', s.views); A.views.forEach((v, i) => { const c = s.views[i]; if(!c) return; v.putInds(c.inds || [], true); if(c.type && c.type !== v.type) v.setType(c.type);
      if(v.tf !== c.tf){ v.tf = c.tf; v.inds.forEach(x => v.applyIndStyle(x)) } v.set(c.sym, c.market) });
    A.syncHeader(); A.tabSync(); LC.toast('저장한 차트로 돌아왔어요', 'ok') },

  /* 글쇠. 입력 칸에 있어도 Ctrl+S가 웹페이지 저장 창을 띄우지 않게 먼저 봐요. 자판이 한글이어도 되게 글쇠 자리(code)로 봐요 */
  key(e, typing){ if(!(e.ctrlKey || e.metaKey) || e.altKey) return false; const c = e.code || '', is = k => c ? c === 'Key' + k : e.key.toUpperCase() === k;
    if(is('S') && !e.shiftKey){ e.preventDefault(); if(!e.repeat) this.keep(); return true }
    if(typing || e.defaultPrevented) return false; const z = is('Z'), redo = is('Y') && !e.shiftKey || z && e.shiftKey; if(!z && !redo) return false;
    e.preventDefault(); const v = LC.app.v, P = this.pick; if(P && P.el.isConnected) P.undo(redo); else if(v && !(document.querySelector('.modal-bg') && this.can(v, redo) === 'ind')) this.go(redo); return true }
};
window.addEventListener('DOMContentLoaded', () => { [['btnUndo', () => U.go()], ['btnRedo', () => U.go(true)], ['btnKeep', () => U.keep()]].forEach(([id, f]) => { const b = $(id); if(b) b.onclick = () => { f(); b.blur() } }) });
})();
