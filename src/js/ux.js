/* 편의 기능: ① 무엇이든 찾기(Ctrl+K) ② 마우스를 올리면 뜨는 설명 ③ 업데이트 내역 */
(() => {
const { esc, store } = LC, $ = id => document.getElementById(id);

/* ── ① 무엇이든 찾기 ── */
const palette = {
  items(){
    const app = LC.app, v = app.v, D = LC.IND.DEFS, out = [], add = (kind, name, run, hint, words) => out.push({ kind, name, run, hint: hint || '', key: (name + ' ' + (words || '')).toLowerCase() });
    /* 화면·기능 */
    app.panels.forEach(p => add('창', p.label + ' 열기', () => { app.toggleAside(false); app.showPanel(p.id) }, '오른쪽 창', p.id === 'journal' ? '일지 기록 매매일지' : ''));
    add('기능', '지표 넣기·빼기', () => app.indModal(), 'I', '지표 인디케이터');
    add('기능', '지금 차트를 탭으로 담기', () => $('ctabAdd').click(), '', '차트 탭 추가');
    add('기능', '종목 찾기', () => app.symSearch(), '/');
    add('기능', '알림 목록', () => LC.srv.alerts(), '', '가격 알림 급등락 펀딩');
    add('기능', '리플레이 (과거 봉 다시 보기)', () => $('btnReplay').click(), '', '복기');
    add('기능', '백테스트', () => LC.bt && LC.bt.open(), '', '전략 시험 승률');
    add('기능', '차트 그림 저장', () => v && v.screenshot(), '', '스크린샷 캡처');
    add('기능', '아침 브리핑 보기', () => LC.brief && LC.brief.open && LC.brief.open(), '', '요약');
    add('기능', '위젯 · 시장 자료', () => LC.widgets.menu($('btnWg')), '', '청산 히트맵 김치 프리미엄');
    add('기능', '경제 일정', () => $('calChip').click(), '', '달력 CPI FOMC');
    add('기능', '여러 분봉 요약 켜기/끄기', () => LC.mtf && LC.mtf.toggle && LC.mtf.toggle(), '', 'mtf 멀티 타임프레임');
    add('보기', '스캘핑 화면', () => { location.href = 'scalp.html' + (v ? '?s=' + encodeURIComponent(v.sym) : '') });
    add('보기', '뉴스 화면', () => { location.href = 'news.html' });
    add('보기', '밝은/어두운 화면 바꾸기', () => app.setTheme(app.theme === 'light' ? 'dark' : 'light'), '', '테마 다크 라이트');
    add('보기', '전체 화면', () => $('btnFull').click());
    add('보기', '오른쪽 창 접기/펴기', () => app.toggleAside(!app.asideHidden));
    add('설정', '차트 설정 (색·배경·격자)', () => LC.chartStyle.modal(), '오른쪽 클릭');
    add('설정', '내 서버 · 텔레그램 · 동기화 · 백업', () => LC.srv.open(), '', '파일 백업 복원 내보내기');
    add('설정', '위험 설정: 1R을 금액으로 (계좌 · 한 번에 잃을 %)', () => LC.riskModal(), '', '리스크 손절 금액 R 달러');
    add('설정', '단축키 보기', () => app.keysHelp(), '?');
    add('설정', '업데이트 내역', () => changelog.open(), '', '새 기능 변경 버전');
    add('설정', '처음 안내 다시 보기', () => app.tour(true));
    ['m', 'l', 'xl'].forEach(s => add('설정', '아이콘 크기: ' + ({ m:'보통', l:'크게', xl:'아주 크게' })[s], () => { store.set('iconSize', s); document.documentElement.dataset.ic = s; app.drawRail && app.drawRail() }));
    /* 그리기 도구 */
    Object.entries(LC.DRAW_TOOLS.NAMES).forEach(([k, n]) => add('도구', n + ' 그리기', () => app.setTool(k), ({ trend:'Alt T', hline:'Alt H', vline:'Alt V', fib:'Alt F', alert:'Alt A', rect:'Alt R' })[k], k === 'pos' ? '손절 익절 롱 숏' : ''));
    /* 분봉 */
    LC.TF.forEach(([k, n]) => add('분봉', n + '봉으로', () => { v.setTf(k); app.syncHeader() }, '', k));
    /* 지표 묶음과 지표 */
    (LC.indPick ? LC.indPick.PRESETS : []).forEach(s => add('묶음', '지표 묶음: ' + s.name, () => { [...v.inds].forEach(i => v.removeInd(i)); s.inds.forEach(x => { const d = D[x.key]; if(d && !(d.futuresOnly && v.market !== 'futures')) v.addInd(x.key) }); LC.toast('"' + s.name + '" 묶음으로 바꿨어요', 'ok') }, '바꾸기'));
    Object.keys(D).forEach(k => add('지표', D[k].label + (v && v.inds.some(i => i.key === k) ? ' 끄기' : ' 켜기'), () => { const on = v.inds.filter(i => i.key === k); if(on.length) on.forEach(i => v.removeInd(i)); else if(D[k].futuresOnly && v.market !== 'futures') LC.toast('선물 차트에서만 쓸 수 있는 지표예요'); else v.addInd(k) }, D[k].cat, k + ' ' + (D[k].desc || '') + ' ' + ((LC.indPick && Object.keys(LC.indPick.TAGS).filter(t => LC.indPick.TAGS[t].includes(k)).join(' ')) || '')));
    /* 종목 */
    ['futures', 'spot', 'hl'].forEach(m => Object.keys(app.tickers[m] || {}).forEach(s => { const t = app.tickers[m][s], nm = LC.assets.info(s, m)[0] || '';
      out.push({ kind: m === 'spot' ? '현물' : m === 'hl' ? 'HL' : '선물', name: LC.assets.base(s) + (nm ? ' · ' + nm : ''), run: () => app.openSymbol(s, m), hint: t && t.c ? LC.fmtPx(t.c) : '', key: (s + ' ' + nm).toLowerCase(), q: (t && t.q) || 0, sym: true }) }));
    return out;
  },
  open(){
    if(document.querySelector('.pal-bg')) return; const all = this.items(), recent = store.get('palRecent', []);
    const bg = document.createElement('div'); bg.className = 'pal-bg';
    bg.innerHTML = `<div class="pal" role="dialog" aria-label="무엇이든 찾기"><div class="pal-q"><svg viewBox="0 0 18 18"><circle cx="8" cy="8" r="5"/><path d="M12 12l4 4"/></svg><input id="palQ" placeholder="기능, 종목, 지표, 설정 찾기 · 예: 일지, 피보나치, eth, 15분" autocomplete="off" spellcheck="false"></div><div class="pal-l" id="palL"></div><div class="pal-f"><span><kbd>↑</kbd><kbd>↓</kbd> 고르기</span><span><kbd>Enter</kbd> 실행</span><span><kbd>Esc</kbd> 닫기</span></div></div>`;
    document.body.appendChild(bg); const q = bg.querySelector('#palQ'), L = bg.querySelector('#palL'); let sel = 0, shown = [];
    const close = () => { bg.remove(); document.removeEventListener('keydown', onKey, true) };
    const score = (it, words) => { let s = 0; for(const w of words){ const i = it.key.indexOf(w); if(i < 0) return -1; s += i === 0 ? 30 : it.key[i - 1] === ' ' ? 20 : 8 } if(it.sym) s += Math.min(12, Math.log10((it.q || 1) + 1)); else s += 6; return s };
    const draw = () => { const words = q.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      if(!words.length){ const rc = recent.map(n => all.find(i => i.name === n)).filter(Boolean); shown = [...rc, ...all.filter(i => !i.sym && i.kind !== '지표' && i.kind !== '분봉' && !rc.includes(i))].slice(0, 40) }
      else shown = all.map(it => [score(it, words), it]).filter(x => x[0] >= 0).sort((a, b) => b[0] - a[0]).slice(0, 40).map(x => x[1]);
      sel = Math.max(0, Math.min(sel, shown.length - 1));
      L.innerHTML = shown.map((it, i) => `<div class="pal-i ${i === sel ? 'on' : ''}" data-i="${i}"><em>${esc(it.kind)}</em><span>${esc(it.name)}</span><small>${esc(it.hint)}</small></div>`).join('') || `<div class="empty">"${esc(q.value)}"에 맞는 것이 없어요</div>`;
      const on = L.querySelector('.on'); if(on) on.scrollIntoView({ block:'nearest' }) };
    const run = i => { const it = shown[i]; if(!it) return; close(); if(!it.sym) store.set('palRecent', [it.name, ...recent.filter(n => n !== it.name)].slice(0, 5)); try{ it.run() }catch(e){ console.error(e) } };
    const onKey = e => { if(e.key === 'Escape'){ close(); e.stopPropagation(); e.preventDefault() } else if(e.key === 'ArrowDown'){ sel++; draw(); e.preventDefault() } else if(e.key === 'ArrowUp'){ sel--; draw(); e.preventDefault() } else if(e.key === 'Enter'){ run(sel); e.preventDefault() } };
    document.addEventListener('keydown', onKey, true); q.oninput = () => { sel = 0; draw() };
    bg.addEventListener('mousedown', e => { if(e.target === bg) close() }); L.onclick = e => { const r = e.target.closest('.pal-i'); if(r) run(+r.dataset.i) };
    draw(); q.focus();
  }
};

/* ── ② 설명 풍선: title이 붙은 곳에 마우스를 올리면 0.35초 뒤 깔끔한 풍선으로 보여 줘요 (기본 브라우저 풍선은 느리고 작아요) ── */
const tip = (() => { let el, timer, cur;
  const hide = () => { clearTimeout(timer); if(el) el.classList.remove('on'); cur = null };
  const show = t => { const txt = t.dataset.tip; if(!txt || !t.isConnected) return; el = el || document.body.appendChild(Object.assign(document.createElement('div'), { id:'tip' }));
    const m = txt.match(/^(.*?)\s*\(([^()]{1,14})\)\s*$/), key = m && /^(Alt|Ctrl|Shift|Esc|Del|[A-Z/?]|\d)/.test(m[2]) ? m[2] : '';
    el.innerHTML = esc(key ? m[1] : txt) + (key ? `<kbd>${esc(key)}</kbd>` : ''); el.classList.add('on');
    const r = t.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight, W = innerWidth, H = innerHeight; let x, y;
    if(r.left < 70 && r.height < 80){ x = r.right + 8; y = r.top + r.height / 2 - h / 2 }                 /* 왼쪽 도구 줄: 오른쪽에 */
    else if(r.right > W - 70 && r.height < 80){ x = r.left - w - 8; y = r.top + r.height / 2 - h / 2 }     /* 오른쪽 아이콘 줄: 왼쪽에 */
    else { x = r.left + r.width / 2 - w / 2; y = r.bottom + 8; if(y + h > H - 4) y = r.top - h - 8 }
    el.style.left = Math.max(6, Math.min(W - w - 6, x)) + 'px'; el.style.top = Math.max(6, Math.min(H - h - 6, y)) + 'px' };
  document.addEventListener('mouseover', e => { const t = e.target.closest && e.target.closest('[title],[data-tip]'); if(!t){ if(cur) hide(); return } if(t === cur) return; hide();
    if(t.hasAttribute('title')){ const s = t.getAttribute('title'); if(!s) return; t.dataset.tip = s; t.removeAttribute('title'); if(!t.getAttribute('aria-label')) t.setAttribute('aria-label', s) }
    if(matchMedia('(hover:none)').matches) return; cur = t; timer = setTimeout(() => show(t), 350) }, true);
  ['mousedown', 'wheel', 'keydown', 'scroll'].forEach(ev => document.addEventListener(ev, hide, true)); window.addEventListener('blur', hide);
  return { hide } })();

/* ── ③ 업데이트 내역 ── */
const changelog = {
  open(){ const L = LC.CHANGELOG || []; store.set('clSeen', L[0] ? L[0].d : '');
    const dot = document.querySelector('.cl-dot'); if(dot) dot.remove();
    LC.modal('업데이트 내역', `<div class="cl">${L.map(e => `<section><h4><b>${esc(e.d)}</b>${esc(e.t)}</h4><ul>${e.items.map(i => `<li>${i[0] ? `<em class="cl-${i[0] === '새 기능' ? 'n' : i[0] === '고침' ? 'f' : 'c'}">${esc(i[0])}</em>` : ''}${esc(i[1])}</li>`).join('')}</ul></section>`).join('')}</div>`, null, 'mid') },
  unseen(){ const L = LC.CHANGELOG || []; return !!L[0] && store.get('clSeen', '') !== L[0].d }
};

/* ── ④ 1R을 금액으로: R은 "손절에 걸렸을 때 잃는 돈"을 1로 본 단위예요 ── */
LC.riskModal = () => { const c = Object.assign({ acct:'', pct:1 }, store.get('riskCfg', {}));
  LC.modal('위험 설정 · 1R을 금액으로', `<div class="ig"><p class="ig-d">R은 한 번 매매에서 <b>손절에 걸리면 잃는 돈</b>을 1로 본 단위예요. 그래서 +2R은 그 돈의 2배를 번 것, -0.05R은 그 돈의 5%만 잃은 것(거의 본전)이에요.</p>
    <div class="jf-g4" style="margin-top:14px;display:grid;grid-template-columns:1fr 1fr;gap:10px"><label style="display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--dim)">내 계좌 (USDT)<input class="inp num" id="rkA" type="number" min="0" step="any" value="${c.acct || ''}" placeholder="예: 5000"></label>
    <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--dim)">한 번에 잃어도 되는 %<input class="inp num" id="rkP" type="number" min="0" step="0.1" value="${c.pct || 1}"></label></div>
    <div class="rk-out" id="rkO"></div>
    <p class="ig-by">여기서 정한 값은 손절·익절 도구의 이름표(-1R = -$50)와 매매 일지의 권장 진입 규모에 같이 쓰여요. 이 기기에만 저장돼요.</p></div>`, mb => { const q = s => mb.querySelector(s);
    const draw = () => { const a = +q('#rkA').value || 0, p = +q('#rkP').value || 0, r = a * p / 100, f = x => (x < 0 ? '-' : '+') + '$' + Math.abs(x).toLocaleString('en-US', { maximumFractionDigits: Math.abs(x) < 100 ? 2 : 0 });
      q('#rkO').innerHTML = r ? [['-1R (손절)', -r], ['+1R', r], ['+2R', 2 * r], ['-0.05R (거의 본전)', -.05 * r]].map(([n, x]) => `<span>${n}</span><b class="${x < 0 ? 'down' : 'up'}">${f(x)}</b>`).join('') : '<span>계좌 금액을 넣으면</span><b>R이 얼마인지 보여 줘요</b>';
      store.set('riskCfg', { acct: a || null, pct: p || 1 }) };
    q('#rkA').oninput = q('#rkP').oninput = draw; draw() }) };
LC.palette = palette; LC.changelog = changelog;
document.addEventListener('keydown', e => {
  if((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k'){ e.preventDefault(); palette.open(); return }
  const tag = (e.target.tagName || '').toLowerCase(); if(tag === 'input' || tag === 'textarea' || tag === 'select' || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.modal-bg,.pal-bg')) return;
  if(e.key === 'i' || e.key === 'I' || e.key === 'ㅑ'){ LC.app && LC.app.indModal(); e.preventDefault() }
});
window.addEventListener('DOMContentLoaded', () => { const b = $('btnFind'); if(b) b.onclick = () => palette.open(); const c = $('btnLog2'); if(c){ c.onclick = () => changelog.open(); if(changelog.unseen()) c.insertAdjacentHTML('beforeend', '<i class="cl-dot"></i>') } });
})();
