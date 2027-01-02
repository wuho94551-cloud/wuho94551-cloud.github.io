/* 자주 쓰는 도구 막대: 고른 그리기 도구를 위 줄의 "알림" 옆에 둬요 (PC · 태블릿). 1~9번째는 Alt + 숫자로도 골라요. 자리가 모자라면 뒤의 것부터 ⋯ 안으로 들어가요 (js/ux.js의 FIT).
   단추를 옆으로 끌면 순서가 바뀌어요. ☆는 왼쪽 도구 묶음과 + 목록에서 켜고 꺼요.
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
  star(k){ const on = this.has(k); return `<i class="fb-star ${on ? 'on' : ''}" data-star="${k}" title="${on ? '위 줄 막대에서 빼기' : '위 줄 막대에 넣기'}"></i>` },
  use(k){ const A = LC.app; if(k === 'eraser') A.eraser(A.tool !== 'eraser'); else A.setTool(A.tool === k ? 'cross' : k) },
  /* Alt + 숫자: 막대를 숨겨 둬도 순서대로 돼요 */
  key(n){ const k = this.list()[n - 1]; if(!k) return false; this.use(k); return true },
  mount(app){ this.app = app; if(this.el) return; const el = this.el = document.createElement('div'); el.id = 'favBar'; el.setAttribute('role', 'toolbar'); el.setAttribute('aria-label', '자주 쓰는 도구'); document.getElementById('btnAl').after(el);
    el.onpointerdown = e => this.down(e); el.oncontextmenu = e => { e.preventDefault(); this.pick() };
    el.onclick = e => { const b = e.target.closest('button'); if(!b || this.moved) return; if(b.dataset.fb === 'pick') return this.pick(); this.use(b.dataset.k); b.blur() };
    window.addEventListener('resize', () => { if(el.hidden !== this.hide()) this.draw() }); this.draw() },
  draw(){ const el = this.el; this.sync(this.app && this.app.tool); if(!el) return; el.hidden = this.hide(); if(el.hidden) return LC.fitBars && LC.fitBars(); const T = Object.fromEntries(this.all().map(t => [t[0], t]));
    el.innerHTML = `${this.list().map((k, i) => `<button data-k="${k}" title="${esc(T[k][1])}${i < 9 ? ` · Alt+${i + 1}` : ''}" aria-label="${esc(short(T[k][1]))}">${svg(T[k][2])}${i < 9 ? `<i>${i + 1}</i>` : ''}</button>`).join('')}<button data-fb="pick" class="fb-add" title="막대에 담을 도구 고르기" aria-label="막대에 담을 도구 고르기">+</button>`;
    this.sync(this.app.tool); LC.fitBars && LC.fitBars() },
  sync(tool){ const t = document.querySelector('#tools [data-act="favBar"]'); if(t) t.classList.toggle('on', this.on()); if(this.el) this.el.querySelectorAll('[data-k]').forEach(b => { const on = b.dataset.k === tool; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on) }) },
  /* 단추를 옆으로 끌어 순서 바꾸기 */
  down(e){ const el = this.el, b = e.target.closest('[data-k]'); this.moved = false; if(e.button || !b) return; const x0 = e.clientX; let hit = false;
    const mv = ev => { if(!hit && Math.abs(ev.clientX - x0) < 6) return; hit = this.moved = true; b.classList.add('drag');
        const o = [...el.querySelectorAll('[data-k]:not([data-fit])')].find(x => { const q = x.getBoundingClientRect(); return x !== b && ev.clientX < q.left + q.width / 2 }) || el.querySelector('[data-k][data-fit]') || el.querySelector('.fb-add'); if(o !== b && o.previousElementSibling !== b) o.before(b) },
      up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); if(!hit) return; store.set('favTools', [...el.querySelectorAll('[data-k]')].map(x => x.dataset.k)); this.draw(); setTimeout(() => { this.moved = false }) };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up) },
  /* 담을 도구 고르기 */
  pick(){ LC.modal('자주 쓰는 도구', `<p class="muted" style="margin:0 0 8px">누르면 위 줄 막대에 들어가고, 다시 누르면 빠져요. 단추를 옆으로 끌면 순서가 바뀌어요. 앞에서 아홉 개는 Alt + 숫자로도 골라요.</p><div class="fb-list"></div>
      <div class="row-end" style="margin-top:12px"><button class="btn" data-a="def">처음대로</button><button class="btn" data-a="off">막대 숨기기</button></div>`, (mb, close) => {
      const L = mb.querySelector('.fb-list'), draw = () => { const on = this.list(); L.innerHTML = this.all().map(([k, t, p]) => { const i = on.indexOf(k); return `<button data-k="${k}" class="${i < 0 ? '' : 'on'}" aria-pressed="${i >= 0}" title="${esc(t)}">${svg(p)}<span>${esc(short(t))}</span><em>${i < 0 ? '☆' : '★'}</em></button>` }).join('') };
      draw(); L.onclick = e => { const b = e.target.closest('[data-k]'); if(b){ this.toggle(b.dataset.k); draw() } };
      mb.querySelector('[data-a=def]').onclick = () => { store.set('favTools', null); this.draw(); draw() }; mb.querySelector('[data-a=off]').onclick = () => { close(); this.show(false) } }, 'mid') }
};
})();
