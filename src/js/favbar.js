/* 자주 쓰는 도구 막대: 고른 그리기 도구를 차트 위에 띄워 둬요 (PC · 태블릿). 1~9번째는 Alt + 숫자로도 골라요.
   점선 손잡이를 끌어 옮기고, 두 번 누르면 처음 자리로. 단추를 옆으로 끌면 순서가 바뀌어요. ☆는 왼쪽 도구 묶음과 + 목록에서 켜고 꺼요.
   휴대폰은 화면이 좁아서 막대 대신 "그리기" 목록 맨 앞에 모아요 */
(() => {
const { esc, store } = LC, DEF = ['trend', 'hline', 'rect', 'fib', 'pos', 'measure', 'eraser'], MAX = 12;
const ERASER = ['eraser', '지우개 (Alt+X · 누른 작도만 지워요)', '<path d="M15.5 4.5l4 4L10 18H6l-2-2z"/><path d="M10.5 9.5l4 4M6 18h14"/>'];
const svg = p => `<svg viewBox="0 0 24 24">${p}</svg>`, short = t => t.replace(/ \(.*$/, '');
const F = LC.favBar = {
  all: () => [...LC.TOOL_LIST.filter(t => t[0] !== 'cross'), ERASER],
  list(){ const ok = new Set(this.all().map(t => t[0])), L = store.get('favTools', null); return (Array.isArray(L) ? [...new Set(L)].filter(k => ok.has(k)) : DEF).slice(0, MAX) },
  has(k){ return this.list().includes(k) },
  hide(){ return !this.on() || !!this.app.isPhone },
  on: () => store.get('favBarOn', true) !== false,
  toggle(k){ const L = this.list(), i = L.indexOf(k); if(i < 0 && L.length >= MAX) return LC.toast(`막대에는 ${MAX}개까지 담을 수 있어요`); i < 0 ? L.push(k) : L.splice(i, 1); store.set('favTools', L); this.draw() },
  show(on){ store.set('favBarOn', on); this.draw(); if(!on) LC.toast('왼쪽 도구 줄의 ☆ 단추로 다시 켜요') },
  star(k){ const on = this.has(k); return `<i class="fb-star ${on ? 'on' : ''}" data-star="${k}" title="${on ? '차트 위 막대에서 빼기' : '차트 위 막대에 넣기'}"></i>` },
  use(k){ const A = LC.app; if(k === 'eraser') A.eraser(A.tool !== 'eraser'); else A.setTool(A.tool === k ? 'cross' : k) },
  /* Alt + 숫자: 막대를 숨겨 둬도 순서대로 돼요 */
  key(n){ const k = this.list()[n - 1]; if(!k) return false; this.use(k); return true },
  mount(app){ this.app = app; if(this.el) return; const el = this.el = document.createElement('div'); el.id = 'favBar'; el.setAttribute('role', 'toolbar'); el.setAttribute('aria-label', '자주 쓰는 도구'); document.querySelector('.main').appendChild(el);
    el.onpointerdown = e => this.down(e); el.oncontextmenu = e => { e.preventDefault(); this.pick() };
    el.ondblclick = e => { if(e.target.closest('.fb-grip')){ store.set('favBarPos', null); this.place() } };
    el.onclick = e => { const b = e.target.closest('button'); if(!b || this.moved) return; if(b.dataset.fb === 'pick') return this.pick(); this.use(b.dataset.k); b.blur() };
    new ResizeObserver(() => { if(el.hidden !== this.hide()) this.draw(); this.place() }).observe(el.parentNode); this.draw() },
  draw(){ const el = this.el; this.sync(this.app && this.app.tool); if(!el) return; el.hidden = this.hide(); if(el.hidden) return; const T = Object.fromEntries(this.all().map(t => [t[0], t]));
    el.innerHTML = `<span class="fb-grip" title="끌어서 옮겨요 · 두 번 누르면 처음 자리로"></span>${this.list().map((k, i) => `<button data-k="${k}" title="${esc(T[k][1])}${i < 9 ? ` · Alt+${i + 1}` : ''}" aria-label="${esc(short(T[k][1]))}">${svg(T[k][2])}${i < 9 ? `<i>${i + 1}</i>` : ''}</button>`).join('')}<button data-fb="pick" class="fb-add" title="막대에 담을 도구 고르기" aria-label="막대에 담을 도구 고르기">+</button>`;
    this.sync(this.app.tool); this.place() },
  sync(tool){ const t = document.querySelector('#tools [data-act="favBar"]'); if(t) t.classList.toggle('on', this.on()); if(this.el) this.el.querySelectorAll('[data-k]').forEach(b => { const on = b.dataset.k === tool; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on) }) },
  /* 자리는 차트 영역 안에서의 비율로 적어서 창 크기가 바뀌어도 비슷한 곳에. 처음 자리는 아래 가운데, 알림 한 줄 띠(js/norm.js의 alStrip) 바로 위 (차트 위쪽은 지표 이름 · 분봉 추세 · 고른 그림의 막대가 있어요) */
  place(){ const el = this.el; if(!el || el.hidden) return; const m = el.parentNode, W = m.clientWidth - el.offsetWidth, H = m.clientHeight - el.offsetHeight, p = store.get('favBarPos', null), ok = p && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;
    el.style.left = Math.max(0, Math.round(ok ? W * p.x : (W - 60) / 2)) + 'px'; el.style.top = Math.max(0, Math.round(ok ? H * p.y : H - 104)) + 'px' },
  down(e){ if(e.button) return; const el = this.el, grip = e.target.closest('.fb-grip'), b = e.target.closest('[data-k]'); this.moved = false; if(!grip && !b) return; e.stopPropagation(); if(grip) e.preventDefault();
    const m = el.parentNode.getBoundingClientRect(), r = el.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY; let hit = false;
    const mv = ev => { if(!hit && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return; hit = this.moved = true;
        if(grip){ const c = (v, d) => d > 0 ? Math.max(0, Math.min(1, v / d)) : 0; this.pos = { x: c(r.left - m.left + ev.clientX - x0, m.width - r.width), y: c(r.top - m.top + ev.clientY - y0, m.height - r.height) }; el.style.left = this.pos.x * (m.width - r.width) + 'px'; el.style.top = this.pos.y * (m.height - r.height) + 'px'; return }
        b.classList.add('drag'); const o = [...el.querySelectorAll('[data-k]')].find(x => { const q = x.getBoundingClientRect(); return x !== b && ev.clientX < q.left + q.width / 2 }) || el.querySelector('.fb-add'); if(o.previousElementSibling !== b) o.before(b) },
      up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); if(!hit) return; if(grip) store.set('favBarPos', this.pos); else { store.set('favTools', [...el.querySelectorAll('[data-k]')].map(x => x.dataset.k)); this.draw() } setTimeout(() => { this.moved = false }) };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up) },
  /* 담을 도구 고르기 */
  pick(){ LC.modal('자주 쓰는 도구', `<p class="muted" style="margin:0 0 8px">누르면 차트 위 막대에 들어가고, 다시 누르면 빠져요. 단추를 옆으로 끌면 순서가 바뀌어요. 앞에서 아홉 개는 Alt + 숫자로도 골라요.</p><div class="fb-list"></div>
      <div class="row-end" style="margin-top:12px"><button class="btn" data-a="def">처음대로</button><button class="btn" data-a="off">막대 숨기기</button></div>`, (mb, close) => {
      const L = mb.querySelector('.fb-list'), draw = () => { const on = this.list(); L.innerHTML = this.all().map(([k, t, p]) => { const i = on.indexOf(k); return `<button data-k="${k}" class="${i < 0 ? '' : 'on'}" aria-pressed="${i >= 0}" title="${esc(t)}">${svg(p)}<span>${esc(short(t))}</span><em>${i < 0 ? '☆' : '★'}</em></button>` }).join('') };
      draw(); L.onclick = e => { const b = e.target.closest('[data-k]'); if(b){ this.toggle(b.dataset.k); draw() } };
      mb.querySelector('[data-a=def]').onclick = () => { store.set('favTools', null); store.set('favBarPos', null); this.draw(); draw() }; mb.querySelector('[data-a=off]').onclick = () => { close(); this.show(false) } }, 'mid') }
};
})();
