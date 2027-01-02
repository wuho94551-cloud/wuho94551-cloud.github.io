/* 편의 기능: ① 무엇이든 찾기(Ctrl+K) ② 마우스를 올리면 뜨는 설명 ③ 업데이트 내역 */
(() => {
const { esc, store } = LC, $ = id => document.getElementById(id);

/* ── ① 무엇이든 찾기 ── */
const palette = {
  items(){
    const app = LC.app, v = app.v, D = LC.IND.DEFS, out = [], add = (kind, name, run, hint, words) => out.push({ kind, name, run, hint: hint || '', key: (name + ' ' + (words || '')).toLowerCase() });
    /* 화면·기능 */
    LC.nowSig && add('창', '지금 신호 열기', () => LC.panels.find(x => x.id === 'mysc').open('sc_now'), '모든 스캐너의 신호를 한 화면에', '신호 타점 스캐너 모아 보기');
    LC.sigHist && add('창', '스캐너 규칙 성적 비교', () => LC.sigHist.show(), '스캐너 14개를 최근 30일 · 90일 · 1년으로', '성적 승률 비교 백테스트 지난 신호 낙폭 스캐너');
    LC.sigLog && add('창', '알림 성적표 열기', () => LC.sigLog.show(), '울린 알림이 익절됐는지 손절됐는지', '알림 성적 채점 승률 타점 결과');
    app.panels.forEach(p => add('창', p.label + ' 열기', () => { app.toggleAside(false); app.showPanel(p.id) }, '오른쪽 창', p.id === 'journal' ? '일지 기록 매매일지' : ''));
    add('기능', '지표 넣기·빼기', () => app.indModal(), 'I', '지표 인디케이터');
    add('기능', '지금 차트를 탭으로 담기', () => $('ctabAdd').click(), '', '차트 탭 추가');
    add('기능', '종목 찾기', () => app.symSearch(), '/', '코인 검색 심볼');
    add('기능', '종목 메모: 이 종목에 적어 두기', () => app.memo(), '', '메모 노트 기록 계획');
    [['1', '1칸'], ['2h', '좌우 2칸'], ['2v', '위아래 2칸'], ['4', '4칸']].forEach(([k, n]) => add('보기', '차트 나눠 보기: ' + n, () => { const s = $('laySel'); if(s){ s.value = k; s.dispatchEvent(new Event('change')) } }, '', '분할 레이아웃 여러 차트 화면 나누기 멀티'));
    add('기능', '연결 상태 자세히 보기', () => $('hStat') && $('hStat').click(), '', '연결 끊김 느림 점검 서버 인터넷');
    add('기능', '이 종목 작도 모두 지우기', () => v && v.drawings.clear(), '', '그림 선 지우기 삭제 전부 지우개');
    add('설정', '알림 설정: 소리 · 팝업 위치 · 종류별 켜고 끄기 · 기록', () => LC.alertHub(), '', '알림 음량 조용히 방해 금지 소리 크기 팝업 바탕화면');
    add('기능', '종목 비교: 다른 종목을 같은 차트에 겹쳐 보기', () => LC.compare.open(), '', '비교 겹치기 상대 강도');
    add('기능', '지금 화면 링크 복사 (종목 · 분봉 · 지표 · 그림)', () => LC.shareLink(), '', '공유 주소');
    add('기능', '자주 쓰는 도구 막대 켜기 · 끄기', () => LC.favBar.show(!LC.favBar.on()), '', '즐겨찾기 도구 모음 그리기 툴바 차트 위');
    add('기능', '자주 쓰는 도구 고르기', () => LC.favBar.pick(), '', '즐겨찾기 도구 모음 그리기 툴바 차트 위');
    add('기능', '날짜로 이동', () => LC.gotoDate(), '', '과거 그날 봉으로 가기 날짜 이동 시점 점프');
    add('기능', '평소와 다른 점: 최근 30일과 견주기', () => LC.norm.open(), '', '이상 평소 거래량 펀딩 미결제약정 롱숏');
    add('기능', '비슷한 상황 찾기: 지금과 닮은 과거', () => LC.similar.open(), '', '닮은 과거 패턴 유사');
    add('기능', '가리고 연습하기: 지난 신호로 롱 · 숏 고르기', () => LC.drill.open(), '', '연습 훈련 퀴즈 블라인드 트레이닝 복기 게임');
    add('기능', '레이더: 거래 몰림 · 가격 벌어짐 기록', () => LC.radar.open('log'), '', '거래량 급증 마크 가격 청산 기준 괴리');
    add('기능', '레이더: 거래대금 큰 선물 종목 비교표', () => LC.radar.open('radar'), '', '스캐너 순위 미결제약정 펀딩 상대 강도');
    add('기능', '이상 징후: 여러 가지가 한꺼번에 튄 종목', () => LC.radar.open('odd'), '', '펀딩 쏠림 괴리 급등 급락');
    add('기능', '방향 점수: 지금 종목을 0~10으로 요약', () => LC.radar.open('dir'), '', '추세 요약 롱 숏 관점');
    add('기능', '알림 목록', () => LC.srv.alerts(), '', '가격 알림 급등락 펀딩');
    add('기능', '오토 드로잉: 보이는 구간에 선 대신 그리기', () => LC.autoDraw && LC.autoDraw.run(v), '', '자동 작도 추세선 지지 저항 매물대 스윕 피보나치 파동 auto drawing');
    add('기능', '리플레이 (과거 봉 다시 보기)', () => $('btnReplay').click(), '', '복기');
    add('기능', '백테스트', () => LC.bt && LC.bt.open(), '', '전략 시험 승률');
    add('기능', '차트 그림 저장', () => v && v.screenshot(), '', '스크린샷 캡처');
    add('기능', '브리핑 보기', () => LC.brief && LC.brief.open && LC.brief.open(), '', '요약 아침 브리핑 밤사이');
    add('기능', '위젯 · 시장 자료 (모두 보기)', () => LC.widgets.menu($('btnWg')), '', '위젯 시장 자료');
    /* 위젯은 하나씩 따로 찾아요 (흔히 쓰는 줄임말도 같이) */
    const WA = { 'm:kimp':'김프 김치프리미엄 업비트 빗썸 원화', 'm:temp':'공포 탐욕 공탐 온도 심리 분위기', 'm:halv':'반감기 사이클 주기', 'm:season':'월별 요일별 계절 수익률 시즌', 'm:stable':'스테이블 테더 usdt usdc 발행',
      'm:oish':'알트 도미넌스 비중 미결제 oi', 'm:heat':'히트맵 등락 지도', 'm:rsi':'rsi 과매수 과매도', 'm:flow':'펀딩 oi 미결제 롱숏', 'm:poly':'폴리마켓 예측 확률 베팅', 'of:gex':'옵션 감마 gex 맥스페인 행사가',
      'of:prem':'코베 코인베이스 프리미엄 미국', 'of:basis':'베이시스 현선 현물 선물', 'of:info':'코인 정보 시총 fdv 유통량', liq:'청산 맵 청산가 히트맵 고래', pos:'포지션 고래 하이퍼리퀴드', coins:'고래 쏠림 롱숏',
      clock:'시계 마감 타이머 펀딩 시간 만기', brief:'브리핑 요약 아침', norm:'평소 이상', sim:'비슷한 유사 닮은', scout:'스카우트 자막 패턴 이름표', radar:'레이더 비교 순위', scalp:'스캘핑 상대 강도' };
    (LC.widgets ? LC.widgets.items : []).forEach(it => { if(it === '-') return; add('위젯', it[1], () => LC.widgets.open(it[0]), '', it[2] + ' ' + (WA[it[0]] || '')) });
    add('기능', '경제 일정', () => $('calChip').click(), '', '달력 CPI FOMC');
    add('기능', '여러 분봉 요약 켜기/끄기', () => LC.mtf && LC.mtf.toggle && LC.mtf.toggle(), '', 'mtf 멀티 타임프레임');
    add('보기', '스캘핑 화면', () => { location.href = 'scalp.html' + (v ? '?s=' + encodeURIComponent(v.sym) : '') });
    add('보기', '뉴스 화면', () => { location.href = 'news.html' });
    add('보기', '밝은/어두운 화면 바꾸기', () => app.setTheme(app.theme === 'light' ? 'dark' : 'light'), '', '테마 다크 라이트 색');
    add('보기', '전체 화면', () => $('btnFull').click());
    add('보기', '오른쪽 창 접기/펴기', () => app.toggleAside(app.isPhone ? !!app.mPn : !app.asideHidden));
    add('설정', '차트 설정 (색·배경·격자·글자 크기)', () => LC.chartStyle.modal(), '오른쪽 클릭', '글자 크기 폰트 눈금 캔들 색 소리 여백 템플릿');
    add('설정', '내 서버 · 텔레그램 · 동기화 · 백업', () => LC.srv.open(), '', '파일 백업 복원 내보내기 휴대폰 폰 연동 연결 qr 푸시 웹푸시 알림 받기 코드 기기');
    add('설정', '위험 설정: 1R을 금액으로 (계좌 · 한 번에 잃을 %)', () => LC.riskModal(), '', '리스크 손절 금액 R 달러 계산기 포지션 크기 수량');
    add('설정', '총 위험 한도: 든 것이 모두 손절되면 잃어도 되는 %', () => LC.held.riskView(), '', '리스크 합계 노출 한도 보유 손절 동시 전부');
    add('기능', '차트 저장 (지표 · 종목 · 칸 배치)', () => LC.undo.keep(), 'Ctrl S', '저장 세이브 save 레이아웃 지표');
    if(LC.undo.saved()) add('기능', '저장한 차트로 돌아가기', () => LC.undo.back(), '', '저장 불러오기 복원 레이아웃 지표');
    add('설정', '자동 백업 · 예전 설정으로 되돌리기', () => LC.snap.open(), '', '복원 복구 실수 되돌리기');
    add('설정', '단축키 보기', () => app.keysHelp(), '?', '단축키 키보드 도움말 사용법');
    add('설정', '업데이트 내역', () => changelog.open(), '', '새 기능 변경 버전 공지 소식');
    add('설정', '처음 안내 다시 보기', () => app.tour(true), '', '사용법 도움말 안내 튜토리얼 처음');
    ['m', 'l', 'xl'].forEach(s => add('설정', '아이콘 크기: ' + ({ m:'보통', l:'크게', xl:'아주 크게' })[s], () => { store.set('iconSize', s); document.documentElement.dataset.ic = s; app.drawRail && app.drawRail() }));
    /* 그리기 도구 */
    Object.entries(LC.DRAW_TOOLS.NAMES).forEach(([k, n]) => add('도구', n + ' 그리기', () => app.setTool(k), ({ trend:'Alt T', hline:'Alt H', vline:'Alt V', fib:'Alt F', alert:'Alt A', rect:'Alt R', pos:'Alt P', measure:'Alt M', avwap:'Alt W' })[k], k === 'pos' ? '손절 익절 롱 숏' : ''));
    /* 분봉 */
    LC.TF.forEach(([k, n]) => add('분봉', n + '봉으로', () => { v.setTf(k); app.syncHeader() }, '', k));
    /* 지표 묶음과 지표 */
    (LC.indPick ? LC.indPick.PRESETS : []).forEach(s => add('묶음', '지표 묶음: ' + s.name, () => { [...v.inds].forEach(i => v.removeInd(i)); s.inds.forEach(x => { const d = D[x.key]; if(d && !(d.futuresOnly && v.market !== 'futures')) v.addInd(x.key) }); LC.toast('"' + s.name + '" 묶음으로 바꿨어요', 'ok') }, '바꾸기'));
    const IA = { BB:'볼밴 bb 밴드', BBW:'볼밴 폭', BBP:'볼밴 %b', MA:'이평 이평선 sma', MAS:'이평 이평선', RIBBON:'이평 ema 리본', ICHI:'일목 구름', PSAR:'sar', ST:'슈트', VP:'매물대 볼륨 프로파일 vp', VPVR:'매물대 볼륨 프로파일 vpvr', OI:'미결제 oi 오픈 인터레스트', FUND:'펀비 펀딩', LSR:'롱숏', TOPLSR:'롱숏 탑트레이더', STOCHRSI:'스토캐 스토캐스틱', STOCH:'스토캐', VOL:'볼륨 거래량', OBV:'거래량', CVD:'체결 델타', DELTA:'체결 델타' };
    Object.keys(D).forEach(k => add('지표', D[k].label + (v && v.inds.some(i => i.key === k) ? ' 끄기' : ' 켜기'), () => { const on = v.inds.filter(i => i.key === k); if(on.length) on.forEach(i => v.removeInd(i)); else if(D[k].futuresOnly && v.market !== 'futures') LC.toast('선물 차트에서만 쓸 수 있는 지표예요'); else v.addInd(k) }, D[k].cat, k + ' ' + (IA[k] || '') + ' ' + (D[k].desc || '') + ' ' + ((LC.indPick && Object.keys(LC.indPick.TAGS).filter(t => LC.indPick.TAGS[t].includes(k)).join(' ')) || '')));
    /* 종목 */
    ['futures', 'spot', 'hl'].forEach(m => Object.keys(app.tickers[m] || {}).forEach(s => { const t = app.tickers[m][s], nm = LC.assets.info(s, m)[0] || '';
      out.push({ kind: m === 'spot' ? '현물' : m === 'hl' ? 'HL' : '선물', name: LC.assets.base(s) + (nm ? ' · ' + nm : ''), run: () => app.openSymbol(s, m), hint: t && t.c ? LC.fmtPx(t.c) : '', key: (s + ' ' + nm + ' ' + LC.assets.ko(s)).toLowerCase(), q: (t && t.q) || 0, sym: true, s, m }) }));
    return out;
  },
  open(){
    if(document.querySelector('.pal-bg')) return; const all = this.items(), recent = store.get('palRecent', []);
    const bg = document.createElement('div'); bg.className = 'pal-bg';
    bg.innerHTML = `<div class="pal" role="dialog" aria-label="무엇이든 찾기"><div class="pal-q"><svg viewBox="0 0 18 18"><circle cx="8" cy="8" r="5"/><path d="M12 12l4 4"/></svg><input id="palQ" placeholder="기능, 종목, 지표, 위젯 찾기 · 예: 김프, 피보나치, 이더리움, eth 15" autocomplete="off" spellcheck="false"></div><div class="pal-l" id="palL"></div><div class="pal-f"><span><kbd>↑</kbd><kbd>↓</kbd> 고르기</span><span><kbd>Enter</kbd> 실행</span><span><kbd>Esc</kbd> 닫기</span></div></div>`;
    document.body.appendChild(bg); const q = bg.querySelector('#palQ'), L = bg.querySelector('#palL'); let sel = 0, shown = [];
    const close = () => { bg.remove(); document.removeEventListener('keydown', onKey, true) };
    const score = (it, words) => { let s = 0; for(const w of words){ const i = it.key.indexOf(w); if(i < 0) return -1; s += i === 0 ? 30 : it.key[i - 1] === ' ' ? 20 : 8 } if(it.sym) s += Math.min(12, Math.log10((it.q || 1) + 1)); else s += 6; return s };
    const draw = () => { const words = q.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      if(!words.length){ const rc = recent.map(n => all.find(i => i.name === n)).filter(Boolean); shown = [...rc, ...all.filter(i => !i.sym && i.kind !== '지표' && i.kind !== '분봉' && i.kind !== '위젯' && !rc.includes(i))].slice(0, 40) }
      else { shown = all.map(it => [score(it, words), it]).filter(x => x[0] >= 0).sort((a, b) => b[0] - a[0]).slice(0, 40).map(x => x[1]);
        /* "eth 15", "btc 4시간"처럼 종목 뒤에 분봉을 붙이면: 그 종목을 그 분봉으로 여는 줄을 맨 위에 */
        const raw = q.value.trim().split(/\s+/), tf = raw.length > 1 && LC.parseTf(raw[raw.length - 1]);
        if(tf){ const sw = words.slice(0, -1), best = all.filter(it => it.sym).map(it => [score(it, sw), it]).filter(x => x[0] >= 0).sort((a, b) => b[0] - a[0])[0];
          if(best){ const it = best[1], tn = (LC.TF.find(x => x[0] === tf) || [, tf])[1];
            shown = [{ kind: it.kind, name: it.name + ' · ' + tn + '봉으로 열기', hint: it.hint, sym: true, s: it.s, m: it.m, run: () => LC.app.openSymTf(it.s, it.m, tf) }, ...shown.filter(x => x !== it)].slice(0, 40) } } }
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
const tip = (() => { let el, timer, cur, lastOff = 0;
  const BAR = '#tools,#rail,.sel-bar,.tfly,.tg,#mDraw';
  const hide = () => { clearTimeout(timer); if(el && el.classList.contains('on')){ el.classList.remove('on'); lastOff = Date.now() } cur = null };
  const show = t => { const txt = t.dataset.tip; if(!txt || !t.isConnected) return; el = el || document.body.appendChild(Object.assign(document.createElement('div'), { id:'tip' }));
    const m = txt.match(/^(.*?)\s*\(([^()]{1,14})\)\s*$/), key = m && /^(Alt|Ctrl|Shift|Esc|Del|[A-Z/?]|\d)/.test(m[2]) ? m[2] : '';
    /* "이름 (설명)" 꼴이면 이름은 굵게, 설명은 아래 작은 줄로 */
    const d = !key && t.closest(BAR) && txt.match(/^([^()]{1,24}?)\s*\((.+)\)\s*$/);
    el.className = d ? 'two' : ''; el.id = 'tip';
    el.innerHTML = d ? `<b>${esc(d[1])}</b><small>${esc(d[2])}</small>` : esc(key ? m[1] : txt) + (key ? `<kbd>${esc(key)}</kbd>` : ''); el.classList.add('on');
    const r = t.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight, W = innerWidth, H = innerHeight; let x, y;
    if(r.left < 70 && r.height < 80){ x = r.right + 8; y = r.top + r.height / 2 - h / 2 }                 /* 왼쪽 도구 줄: 오른쪽에 */
    else if(r.right > W - 70 && r.height < 80){ x = r.left - w - 8; y = r.top + r.height / 2 - h / 2 }     /* 오른쪽 아이콘 줄: 왼쪽에 */
    else { x = r.left + r.width / 2 - w / 2; y = r.bottom + 8; if(y + h > H - 4) y = r.top - h - 8 }
    el.style.left = Math.max(6, Math.min(W - w - 6, x)) + 'px'; el.style.top = Math.max(6, Math.min(H - h - 6, y)) + 'px' };
  document.addEventListener('mouseover', e => { const t = e.target.closest && e.target.closest('[title],[data-tip]'); if(!t){ if(cur) hide(); return } if(t === cur) return; hide();
    if(t.hasAttribute('title')){ const s = t.getAttribute('title'); if(!s) return; t.dataset.tip = s; t.removeAttribute('title'); if(!t.getAttribute('aria-label')) t.setAttribute('aria-label', s) }
    if(matchMedia('(hover:none)').matches) return; cur = t;
    /* 도구 막대·오른쪽 아이콘 줄은 바로, 풍선이 막 닫힌 뒤 옆 단추로 옮겨 가도 바로 보여요 */
    const now = t.closest(BAR) || Date.now() - lastOff < 600; if(now) show(t); else timer = setTimeout(() => show(t), 300) }, true);
  ['mousedown', 'wheel', 'keydown', 'scroll'].forEach(ev => document.addEventListener(ev, hide, true)); window.addEventListener('blur', hide);
  return { hide } })();

/* ── ③ 업데이트 내역 ── */
/* 업데이트 내역(js/changelog.js)은 첫 화면 묶음에서 빼 두고, 창을 열 때 불러와요. 새 소식 점은 빌드가 넣은 최신 날짜(LC_CL.d)로 띄워요 */
const loadJS = u => new Promise((ok, no) => { const s = document.createElement('script'); s.src = u; s.onload = ok; s.onerror = () => no(new Error('불러오기 실패')); document.head.appendChild(s) });
LC.loadJS = loadJS;
const CL = () => window.LC_CL && /^js\//.test(window.LC_CL.u || '') ? window.LC_CL : null;
const changelog = {
  open(){ if(!LC.CHANGELOG && CL() && !this._ld){ this._ld = true; return loadJS(CL().u).then(() => this.open(), () => { this._ld = false; LC.toast('업데이트 내역을 못 불러왔어요. 인터넷 연결을 확인해 주세요', 'alert') }) }
    const L = LC.CHANGELOG || []; store.set('clSeen', L[0] ? L[0].d : '');
    const dot = document.querySelector('.cl-dot'); if(dot) dot.remove();
    LC.modal('업데이트 내역', `<div class="cl">${L.map(e => `<section><h4><b>${esc(e.d)}</b>${esc(e.t)}</h4><ul>${e.items.map(i => `<li>${i[0] ? `<em class="cl-${i[0] === '새 기능' ? 'n' : i[0] === '고침' ? 'f' : 'c'}">${esc(i[0])}</em>` : ''}${esc(i[1])}</li>`).join('')}</ul></section>`).join('')}</div>`, null, 'mid') },
  unseen(){ const d = LC.CHANGELOG && LC.CHANGELOG[0] ? LC.CHANGELOG[0].d : CL() && /^\d{4}-/.test(CL().d) ? CL().d : ''; return !!d && store.get('clSeen', '') !== d }
};

/* ── ④ 1R을 금액으로: R은 "손절에 걸렸을 때 잃는 돈"을 1로 본 단위예요 ── */
LC.riskModal = () => { const c = Object.assign({ acct:'', pct:1 }, store.get('riskCfg', {}));
  LC.modal('위험 설정 · 1R을 금액으로', `<div class="ig"><p class="ig-d">R은 한 번 매매에서 <b>손절에 걸리면 잃는 돈</b>을 1로 본 단위예요. 그래서 +2R은 그 돈의 2배를 번 것, -0.05R은 그 돈의 5%만 잃은 것(거의 본전)이에요.</p>
    <div class="jf-g4" style="margin-top:14px;display:grid;grid-template-columns:1fr 1fr;gap:10px"><label style="display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--dim)">내 계좌 (USDT)<input class="inp num" id="rkA" type="number" min="0" step="any" value="${c.acct || ''}" placeholder="예: 5000"></label>
    <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--dim)">한 번에 잃어도 되는 %<input class="inp num" id="rkP" type="number" min="0" step="0.1" value="${c.pct || 1}"></label></div>
    <div class="rk-out" id="rkO"></div>
    <p class="ig-by">여기서 정한 값은 손절·익절 도구의 이름표(-1R = -$50)와 매매 일지의 권장 진입 규모에 같이 쓰여요. 이 기기에만 저장돼요. 돌파 탭의 수량은 그 탭의 설정에 적는 시작일의 계좌와 위험 단계로 따로 정해요.</p></div>`, mb => { const q = s => mb.querySelector(s);
    const draw = () => { const a = +q('#rkA').value || 0, p = +q('#rkP').value || 0, r = a * p / 100, f = x => (x < 0 ? '-' : '+') + '$' + Math.abs(x).toLocaleString('en-US', { maximumFractionDigits: Math.abs(x) < 100 ? 2 : 0 });
      q('#rkO').innerHTML = r ? [['-1R (손절)', -r], ['+1R', r], ['+2R', 2 * r], ['-0.05R (거의 본전)', -.05 * r]].map(([n, x]) => `<span>${n}</span><b class="${x < 0 ? 'down' : 'up'}">${f(x)}</b>`).join('') : '<span>계좌 금액을 넣으면</span><b>R이 얼마인지 보여 줘요</b>';
      store.set('riskCfg', { acct: a || null, pct: p || 1 }) };
    q('#rkA').oninput = q('#rkP').oninput = draw; draw() }) };
/* 울린 알림 줄: 날이 바뀌는 곳마다 작은 제목(오늘 · 어제 · 12월 20일)을 붙여요. 종목을 아는 줄은 누르면 그 차트로 가요 */
const K9 = 9 * 36e5, dayOf = t => Math.floor((t + K9) / 864e5), hmK = t => new Date(t + K9).toISOString().slice(11, 16);
const dayNm = t => { const k = dayOf(Date.now()) - dayOf(t), d = new Date(t + K9); return k <= 0 ? '오늘' : k === 1 ? '어제' : `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 (${'일월화수목금토'[d.getUTCDay()]})` };
LC.alertRows = L => { let day = ''; const base = l => { if(!l.s) return ''; const b = l.m === 'hl' ? l.s.split(':')[1] || l.s : LC.assets.base(l.s); return String(l.title).toUpperCase().includes(String(b).toUpperCase()) ? '' : b + ' ' };
  return L.map(l => { const d = dayNm(l.t), h = d !== day ? `<h6>${d}</h6>` : ''; day = d;
    const L2 = Array.isArray(l.list) && l.list.length ? l.list : null, cl = [l.s ? 'go' : '', L2 ? 'lst' : ''].filter(Boolean).join(' ');
    return h + `<div${cl ? ` class="${cl}"` : ''}${l.s ? ` data-s="${esc(l.s)}" data-m="${esc(l.m || 'futures')}"${l.g ? ` data-g="${esc(JSON.stringify(l.g))}" title="누르면 이 신호의 차트로 가요 (그 시간봉 · 지표로)"` : ' title="누르면 이 종목 차트로 가요"'}` : ''}><time>${hmK(l.t)}</time>${l.q ? '<i class="ah-q" title="밤이라 소리 없이 모아 둔 알림이에요">🌙</i>' : ''}<em>${esc(l.tag)}</em><b>${esc(base(l) + l.title)}</b><span>${esc(l.sub || '')}</span>${L2 ? (L2.length > 2 ? `<details><summary>자세히 ${L2.length}줄</summary>${L2.map(esc).join('<br>')}</details>` : `<p>${L2.map(esc).join('<br>')}</p>`) : ''}</div>` }).join('') };
/* 울린 알림 줄을 눌렀을 때: 스캐너 신호면 그 시간봉 · 지표로 연 차트, 아니면 그 종목 차트 */
LC.alertOpen = d => { let g = null; try{ g = d.g && JSON.parse(d.g) }catch(e){} if(g && g.src) LC.app.openSig({ ...g, s: d.s, m: d.m }); else LC.app.openSymbol(d.s, d.m) };
/* 이 사이트에서 울린 것과 서버가 텔레그램 · 웹 푸시로 보낸 것을 한 목록으로 (새 것부터). g = 보고 싶은 무리: all 전체 · ind 신호 · price 가격과 내가 든 것 · mk 시장(급등락 · 청산 · 김프 · 호가 벽) */
const alG = k => LC.alMk(k) ? 'mk' : k === 'ind' ? 'ind' : 'price', AL_G = [['all', '전체'], ['ind', '신호'], ['price', '가격'], ['mk', '시장']];
LC.alertHist = (g = 'all') => [...store.get('alertLog', []), ...store.get('srvHist', []).map(h => ({ t: h.t, k: 'price', tag: '서버', title: [h.name, h.text].filter(Boolean).join(' '), sub: h.info || '', s: h.sym, m: h.m }))].filter(l => g === 'all' || alG(l.k) === g).sort((a, b) => b.t - a.t).slice(0, 160);
/* 기록 위의 무리 고르기 단추와 목록 (알림 창 · 알림 설정이 같이 써요). 고른 무리는 기억해요 */
LC.alertBox = () => { const A = LC.alertHist(), g = store.get('alertG', 'all'), n = k => k === 'all' ? A.length : A.filter(l => alG(l.k) === k).length, L = g === 'all' ? A : A.filter(l => alG(l.k) === g);
  return `${A.length ? `<div class="ah-seg al-g">${AL_G.map(([k, t]) => `<button data-ag="${k}" class="${g === k ? 'on' : ''}"${k === 'mk' ? ' title="급등락 · 거래 몰림 · 가격 벌어짐 · 청산 · 김프 · 호가 벽"' : ''}>${t} <i class="num">${n(k)}</i></button>`).join('')}</div>` : ''}<div class="ah-log">${L.length ? LC.alertRows(L) : `<div class="empty" style="justify-content:center;border:0">${A.length ? '이 무리에서 울린 알림이 없어요' : '알림이 울리면 여기에 쌓여요'}</div>`}</div>` };
/* 새로 울린 알림: 신호 · 가격 · 내가 든 것부터 다섯 줄까지. 여섯 개가 넘으면 시장 알림은 종목별로 세어 한 줄로 묶어요 */
LC.alertNew = L => { if(L.length <= 5) return LC.alertRows(L); const M = L.filter(l => LC.alMk(l.k)), I = L.filter(l => !LC.alMk(l.k)), show = I.slice(0, 5), C = {}; if(show.length < 3) M.slice(0, 3 - show.length).forEach(l => show.push(l));
  M.forEach(l => { if(l.s) C[l.s] = (C[l.s] || 0) + 1 }); const T = Object.entries(C).sort((a, b) => b[1] - a[1]), rest = I.length - Math.min(5, I.length);
  return LC.alertRows(show.sort((a, b) => b.t - a.t)) + (M.length ? `<div class="al-mk"><em>시장 알림 ${M.length}개</em><span>${T.slice(0, 4).map(([s, n]) => `${esc(LC.assets.base(s))}${n > 1 ? ` ${n}번` : ''}`).join(' · ')}${T.length > 4 ? ` 외 ${T.length - 4}종목` : ''}</span></div>` : '') + (rest ? `<div class="al-mk"><span>신호 · 가격 알림 ${rest}개가 더 있어요. 아래 기록에서 볼 수 있어요</span></div>` : '') };
/* 지난번에 알림 창을 연 뒤로 울린 것. 부르면 본 것으로 적어 두고 빨간 점도 지워요 */
LC.alertFresh = () => { const seen = store.get('alertSeen', 0) || Date.now() - 36e5, L = store.get('alertLog', []).filter(l => l.t > seen); store.set('alertSeen', Date.now()); store.set('alertUnseen', false); window.dispatchEvent(new Event('lc-alert')); return L };
/* ── ⑤ 알림 설정: 한눈에 보기 · 공통 설정 · 최근 기록 ── */
LC.alertHub = () => { const KIND = [['price', '가격 · 작도선 알림', () => { const n = LC.srv && LC.srv.lineAlerts ? LC.srv.lineAlerts().length : 0; return n ? `걸어 둔 것 ${n}개` : LC.app && LC.app.isPhone ? '걸어 둔 것 없음 · 알림 탭에서 가격을 적어 추가해요' : '걸어 둔 것 없음 · 차트에서 Alt+A로 선을 그어요' }],
    ['ind', '지표 알림', () => { const n = LC.app.views.reduce((s, v) => s + v.inds.filter(i => i.style.alert).length, 0); const a = Object.values(LC.IND.DEFS).filter(d => d.alert && !d.noPick).length; return n ? `켜 둔 지표 ${n}개` : `차트에 넣은 지표의 ⚙ 설정에서 켜요 (알림이 되는 지표 ${a}개)` }],
    ['held', '내가 든 것 알림', () => { const n = LC.held ? LC.held.recs().length : 0; return n ? `지금 ${n}개 · 손절을 옮기거나 정리할 때` : '"지금" 탭에서 신호 옆의 📌를 누르면 손절을 옮기거나 정리할 때 알려요' }],
    ['wall', '호가 벽 알림', () => '큰 매수벽 · 매도벽이 가까이 생기거나 사라질 때']];
  const POS = [['tc', '위 가운데'], ['tr', '오른쪽 위'], ['tl', '왼쪽 위'], ['br', '오른쪽 아래']], hm = t => new Date(t).toLocaleTimeString('ko-KR', { timeZone:'Asia/Seoul', hour:'2-digit', minute:'2-digit', hour12:false });
  LC.modal('알림 설정', '<div class="ah" id="ahB"></div>', mb => { const B = mb.querySelector('#ahB');
    const draw = () => { const mute = store.get('alertMute', {}), vol = +store.get('alertVol', 0.6), pos = store.get('alertPos', 'tc'), q = +store.get('alertQuiet', 0), quiet = q > Date.now(), log = store.get('alertLog', []), perm = 'Notification' in window ? Notification.permission : 'none';
      B.innerHTML = `<h5>한눈에 보기</h5>${KIND.map(([k, n, d]) => `<div class="ah-r"><b>${n}</b><span>${esc(d())}</span><button class="ah-sw ${mute[k] ? '' : 'on'}" data-mute="${k}" title="${mute[k] ? '꺼짐: 기록에만 남아요' : '켜짐'}" aria-label="${n} 켜고 끄기"></button></div>`).join('')}
        <div class="ah-r"><b>잠깐 조용히</b><span>${quiet ? hm(q) + '까지 소리와 팝업 없이 기록만 남겨요' : '집중할 때 잠시 꺼 둬요. 기록에는 남아요'}</span><div class="ah-seg">${[[0, '끔'], [30, '30분'], [60, '1시간'], [240, '4시간']].map(([m, n]) => `<button data-quiet="${m}" class="${(!quiet && !m) ? 'on' : ''}">${n}</button>`).join('')}</div></div>
        ${(() => { const n = LC.night.cfg(), old = LC.srv && LC.srv.on && LC.srv.code && !LC.srv.atLeast(2.4), hr = (k, v, t) => `<select data-nh="${k}" aria-label="${t}">${Array.from({ length: 24 }, (_, h) => `<option value="${h}"${h === v ? ' selected' : ''}>${h}시</option>`).join('')}</select>`;
          return `<div class="ah-r"><b>밤 신호는 아침에</b><span title="이 시간에 난 스캐너 · 지표 신호는 소리 없이 기록에만 남기고, 끝나는 시각에 지금 들어갈 수 있는지와 함께 한 번에 알려요. 휴대폰 알림과 텔레그램도 같아요. 가격 알림 · 내가 든 것 · 시장 알림은 밤에도 그대로 울려요">${n.a === n.b ? '시작과 끝 시각을 다르게 골라 주세요' : n.on && old ? '이 사이트의 알림만 모아요. 휴대폰 알림은 서버 v2.4부터예요' : `신호만 모아 뒀다가 ${n.b}시에 한 번에 알려요${LC.app && LC.app.isPhone ? '. 가격 알림은 밤에도 바로 울려요' : ''}`}</span><div class="ah-seg ah-hr">${hr('a', n.a, '모으기 시작하는 시각')}<i>~</i>${hr('b', n.b, '한 번에 알려 줄 시각')}</div><button class="ah-sw ${n.on ? 'on' : ''}" data-nsw aria-label="밤 신호 모아 두기 켜고 끄기"></button></div>` })()}
        <h5>시장 알림 <small style="font-weight:400">사이트가 열려 있으면 다른 탭을 볼 때도 지켜봐요</small></h5>
        ${(() => { const c = LC.watch.cfg(), mv = (LC.panels || []).find(p => p.id === 'move'), seg = (k, opts) => `<div class="ah-seg">${opts.map(([v, n]) => `<button data-wk="${k}" data-wv="${v}" class="${String(c[k]) === String(v) ? 'on' : ''}">${n}</button>`).join('')}</div>`, sw = k => `<button class="ah-sw ${c[k] ? 'on' : ''}" data-wsw="${k}" aria-label="켜고 끄기"></button>`;
          return `<div class="ah-r"><b>급등 · 급락</b><span>3분 안에 이만큼 움직이면 (거래대금 큰 선물 종목)</span>${seg('movePct', [[3, '3%'], [5, '5%'], [10, '10%']])}${seg('moveScope', [['all', '전체'], ['fav', '내 목록']])}${sw('move')}</div>
            <div class="ah-r ah-sub ${c.move ? '' : 'off'}"><b>같은 종목이 또 움직이면</b><span title="앞서 알린 폭의 1.5배가 넘으면 4시간 안이라도 다시 알려요">4시간에 한 번만. 훨씬 크게 움직이면 바로</span>${seg('moveRep', [[4, '한 번만'], [0, '매번']])}</div>
            ${mv ? `<div class="ah-r ah-sub ${c.move ? '' : 'off'}"><b>작은 팝업도</b><span title="기준은 급등락 창에서 바꿔요">1분 ${mv.cfg.th1}% · 5분 ${mv.cfg.th5}%를 넘으면 구석에 작게</span><div class="ah-seg"><button data-mv="sound" class="${mv.cfg.sound ? 'on' : ''}">소리</button></div><button class="ah-sw ${mv.cfg.toast ? 'on' : ''}" data-mv="toast" aria-label="급등락 작은 팝업 켜고 끄기"></button></div>` : ''}
            <div class="ah-r"><b>거래 몰림</b><span title="하루 거래대금 $20M이 넘는 선물만 알리고, $5M까지는 레이더의 '몰림 · 벌어짐'에 기록만 남겨요. 같은 종목은 4시간에 한 번이에요">5분 안에 하루치 거래의 이만큼이 몰리면</span>${seg('volPct', [[5, '5%'], [10, '10%'], [20, '20%']])}${sw('vol')}</div>
            <div class="ah-r"><b>가격 벌어짐</b><span title="선물은 체결가가 아니라 마크 가격으로 청산돼요. 둘이 크게 벌어지면 한쪽 호가가 비었거나 급하게 밀린 거예요. 같은 종목은 한 시간에 한 번이에요">체결가가 청산 기준 가격에서 이만큼 벌어지면</span>${seg('gapPct', [[1, '1%'], [2, '2%'], [5, '5%']])}${sw('gap')}</div>
            <div class="ah-r"><b>큰 청산</b><span>한 번에 이 금액 이상 청산되면</span>${seg('liqUsd', [[5e5, '$50만'], [1e6, '$100만'], [5e6, '$500만']])}${sw('liq')}</div>
            <div class="ah-r"><b>김프 변화</b><span>BTC 김프가 최근 평균에서 이만큼 벗어나면${LC.watch.kpNow != null ? ' · 지금 ' + LC.watch.kpNow.toFixed(2) + '%' : ''}</span>${seg('kimpPp', [[1, '1%p'], [1.5, '1.5%p'], [3, '3%p']])}${sw('kimp')}</div>` })()}
        <h5>공통 설정</h5>
        <div class="ah-r"><b>소리 크기</b><input type="range" min="0" max="1" step="0.05" value="${vol}" id="ahVol" aria-label="알림 소리 크기"><span style="flex:none;width:38px;text-align:right" id="ahVolN">${vol ? Math.round(vol * 100) + '%' : '끔'}</span><button class="btn" id="ahTest">들어 보기</button></div>
        <div class="ah-r"><b>팝업 자리</b><span>차트 위에 뜨는 알림의 위치</span><div class="ah-seg">${POS.map(([k, n]) => `<button data-pos="${k}" class="${pos === k ? 'on' : ''}">${n}</button>`).join('')}</div></div>
        <div class="ah-r"><b>알림 한 줄 띠</b><span>방금 울린 알림을 차트 아래에 10분 동안 한 줄로 보여 줘요</span><button class="ah-sw ${store.get('alStrip', true) ? 'on' : ''}" id="ahStrip" aria-label="알림 한 줄 띠 켜고 끄기"></button></div>
        <div class="ah-r"><b>바탕화면 알림</b><span>${perm === 'granted' ? '다른 탭이나 창을 볼 때 알려 줘요' : perm === 'denied' ? '브라우저에서 막혀 있어요. 주소창 왼쪽 자물쇠에서 알림을 허용해 주세요' : perm === 'none' ? '이 브라우저는 지원하지 않아요' : '허용하면 다른 창을 볼 때도 알려 줘요'}</span>${perm === 'default' ? '<button class="btn" id="ahPerm">허용하기</button>' : perm === 'granted' ? `<button class="ah-sw ${store.get('alertDesk', true) ? 'on' : ''}" id="ahDesk" aria-label="바탕화면 알림 켜고 끄기"></button>` : ''}</div>
        <div class="ah-r"><b>창을 닫아도 받기</b><span>${(() => { const w = LC.srv && LC.srv.on ? [store.get('srvTg', false) ? '텔레그램' : '', store.get('srvWp', false) ? '휴대폰 · PC 알림' : ''].filter(Boolean) : []; return w.length ? w.join(' · ') + ' 켜 둠' : '휴대폰 · PC 알림이나 텔레그램을 켜면 사이트를 꺼 둬도 와요' })()}</span><button class="btn" id="ahTg">설정</button></div>
        <h5>최근 울린 알림 ${log.length ? `<button class="btn" id="ahClr" style="float:right;margin-top:-6px">기록 지우기</button>` : ''}</h5>
        ${LC.alertBox()}
        <div class="row-end" style="margin-top:14px"><button class="btn pri" id="ahList">알림 만들기 · 걸어 둔 목록</button></div>` };
    B.onclick = e => { const go = e.target.closest('.ah-log .go'); if(go){ document.querySelectorAll('.modal-bg').forEach(x => x._close && x._close()); LC.alertOpen(go.dataset); return }
      const t = e.target.closest('button'); if(!t) return;
      if(t.dataset.ag){ store.set('alertG', t.dataset.ag); draw() } else if(t.dataset.mv){ const M = LC.panels.find(p => p.id === 'move'); M.set(t.dataset.mv, !M.cfg[t.dataset.mv]); draw() } else if(t.dataset.wsw){ LC.watch.set(t.dataset.wsw, !LC.watch.cfg()[t.dataset.wsw]); draw() } else if(t.dataset.wk){ LC.watch.set(t.dataset.wk, isNaN(+t.dataset.wv) ? t.dataset.wv : +t.dataset.wv); draw() }
      else if(t.dataset.mute){ const m = store.get('alertMute', {}); m[t.dataset.mute] = !m[t.dataset.mute]; store.set('alertMute', m); if(t.dataset.mute === 'held'){ if(LC.srv && LC.srv.pushAlerts) LC.srv.pushAlerts(); if(LC.held) LC.held.paint() } draw() }
      else if(t.dataset.nsw != null){ LC.night.set({ on: !LC.night.cfg().on }); draw() } else if(t.dataset.quiet != null){ store.set('alertQuiet', +t.dataset.quiet ? Date.now() + t.dataset.quiet * 6e4 : 0); draw() }
      else if(t.dataset.pos){ store.set('alertPos', t.dataset.pos); draw(); LC.bigAlert({ tag:'미리 보기', title:'알림이 여기에 떠요', sub:'누르면 닫혀요', ms:2500, _test:true }) }
      else if(t.id === 'ahStrip'){ store.set('alStrip', !store.get('alStrip', true)); store.set('alStripHide', 0); LC.alStrip && LC.alStrip.draw(); draw() } else if(t.id === 'ahTest') LC.chime('alert'); else if(t.id === 'ahDesk'){ store.set('alertDesk', !store.get('alertDesk', true)); draw() }
      else if(t.id === 'ahPerm'){ try{ Notification.requestPermission().then(draw) }catch(_){} } else if(t.id === 'ahTg') LC.srv.open(); else if(t.id === 'ahClr'){ store.set('alertLog', []); draw() } else if(t.id === 'ahList') LC.srv.alerts() };
    B.onchange = e => { const k = e.target.dataset.nh; if(k){ LC.night.set({ [k]: +e.target.value }); draw() } };
    B.oninput = e => { if(e.target.id === 'ahVol'){ const v = +e.target.value; store.set('alertVol', v); B.querySelector('#ahVolN').textContent = v ? Math.round(v * 100) + '%' : '끔' } };
    LC.alertFresh(); draw() }, 'mid') };
const alDot = () => { const b = $('btnAl'); if(!b) return; const d = b.querySelector('.al-dot'), on = store.get('alertUnseen', false); if(on && !d) b.insertAdjacentHTML('beforeend', '<i class="al-dot"></i>'); else if(!on && d) d.remove() };
window.addEventListener('lc-alert', alDot); window.addEventListener('DOMContentLoaded', alDot);

/* ── ⑥ 날짜로 이동 ── */
LC.gotoDate = () => { const v = LC.app.v; if(!v || !v.candles.length) return; const pad = n => String(n).padStart(2, '0'), d0 = new Date(Date.now() + 9 * 36e5), first = v.candles[0].time;
  LC.modal('날짜로 이동', `<div class="ig"><p class="ig-d">보고 싶은 날짜와 시각(한국 시간)을 고르면 그 봉이 화면 가운데로 와요.</p>
    <div style="display:flex;gap:10px;margin-top:14px"><input class="inp" type="datetime-local" id="gdT" value="${d0.getUTCFullYear()}-${pad(d0.getUTCMonth() + 1)}-${pad(d0.getUTCDate())}T09:00" style="flex:1"><button class="btn pri" id="gdGo">이동</button></div>
    <p class="ig-by" id="gdS">지금 불러온 가장 오래된 봉: ${new Date(first * 1000).toLocaleString('ko-KR', { timeZone:'Asia/Seoul', hour12:false })}</p></div>`, (mb, close) => {
    const go = async () => { const s = mb.querySelector('#gdT').value; if(!s) return; const t = Math.floor(Date.parse(s + ':00+09:00') / 1000), say = x => { mb.querySelector('#gdS').textContent = x };
      /* 아직 안 불러온 옛날이면 닿을 때까지 더 불러와요 (최대 12번) */
      for(let i = 0; i < 12 && v.candles[0].time > t; i++){ say(`옛날 봉을 불러오는 중… (${i + 1})`); const n0 = v.candles.length; try{ await v.loadMore() }catch(e){} await new Promise(r => setTimeout(r, 350)); if(v.candles.length === n0) break }
      const c = v.candles; if(c[0].time > t){ say('거기까지는 봉이 없거나 너무 멀어요. 더 큰 분봉으로 바꿔서 다시 해 보세요.'); return }
      let k = c.findIndex(b => b.time >= t); if(k < 0) k = c.length - 1; const ts = v.chart.timeScale(), r = ts.getVisibleLogicalRange(), w = r ? Math.max(40, r.to - r.from) : 120;
      ts.setVisibleLogicalRange({ from: k - w / 2, to: k + w / 2 }); close && close() };
    mb.querySelector('#gdGo').onclick = go; mb.querySelector('#gdT').onkeydown = e => { if(e.key === 'Enter') go() } }) };
/* ── ⑦ 자동 백업: 하루에 한 번, 그날 처음 열 때의 설정을 이 기기에 따로 담아 둬요 (최근 7일). 실수로 지웠을 때 되돌려요.
   설정을 통째로 바꾸기 직전(되돌리기 · 서버에서 가져오기 · 백업 파일 불러오기)의 모습도 3개까지 따로 담아요 ── */
LC.snap = {
  /* 담지도 되돌리지도 않는 것: 서버 연결 · 잠깐 담아 둔 시세 · 알림 기록 · 성적 기록 */
  skip: k => LC.marks.junk.test(k) || /^lc_(alertLog|alertUnseen|palRecent|clSeen|sigLog\w*)$/.test(k),
  day(){ return new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10) },
  collect(){ const d = {}; for(let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if(k && k.startsWith('lc_') && !this.skip(k)) d[k] = localStorage.getItem(k) } return d },
  /* id: 하루 한 번 담는 것은 날짜, 직전 것은 날짜와 시각 */
  async put(id, why){ const data = this.collect(); if(Object.keys(data).length < 3) return false; await LC.idb.set('snap:' + id, { t: Date.now(), data, ...(why ? { why } : {}) }); let out = [];
    await LC.idb.change('snapIdx', cur => { const ix = (cur || []).filter(x => x !== id).concat(id).sort(); out = [...ix.filter(x => x.length === 10).slice(0, -7), ...ix.filter(x => x.length > 10).slice(0, -3)]; return ix.filter(x => !out.includes(x)) });
    for(const x of out) await LC.idb.del('snap:' + x); return true },
  async run(force){ const day = this.day(); if(!force && store.get('snapDay', '') === day) return false; try{ if(!(await this.put(day))) return false; store.set('snapDay', day); return true }catch(e){ return false } },
  keep(why){ const d = new Date(Date.now() + 9 * 36e5).toISOString(); return this.put(d.slice(0, 10) + ' ' + d.slice(11, 16), why) },
  async restore(id){ const s = await LC.idb.get('snap:' + id); if(!s || !s.data) return false; await this.keep('되돌리기 전').catch(() => {}); LC.sync.exact(s.data, this.skip); return true },
  /* 브라우저는 저장 공간이 모자라면 사이트 자료를 지울 수 있어요. 지우지 말아 달라고 부탁해 둬요 */
  async kept(ask){ const st = navigator.storage; if(!st || !st.persisted) return null; if(await st.persisted()) return true; return ask && st.persist ? !!(await st.persist()) : false },
  own(){ return LC.idList(localStorage.getItem('lc_journal')).length > 0 || LC.drawSyms().some(s => LC.idList(localStorage.getItem('lc_dr_' + s)).length > 0) },
  async open(){ const ix = ((await LC.idb.get('snapIdx').catch(() => [])) || []).slice().sort().reverse(), rows = [], safe = await this.kept().catch(() => null);
    for(const d of ix){ const s = await LC.idb.get('snap:' + d).catch(() => null); if(s && s.data) rows.push([d, s]) }
    const info = s => { let v = [], dr = 0, sy = 0, j = 0; try{ v = JSON.parse(s.data['lc_' + LC.viewsKey] || s.data.lc_views || '[]') }catch(e){} Object.keys(s.data).forEach(k => { if(k.startsWith('lc_dr_')){ const n = LC.idList(s.data[k]).length; if(n){ dr += n; sy++ } } else if(k === 'lc_journal') j = LC.idList(s.data[k]).length });
      return [s.why || '', v[0] ? v[0].sym + ' · 지표 ' + ((v[0].inds || []).length) + '개' : '', dr ? `그림 ${dr}개 (${sy}종목)` : '', j ? `일지 ${j}건` : '', `항목 ${Object.keys(s.data).length}개`].filter(Boolean).join(' · ') };
    LC.modal('자동 백업', `<div class="ah"><p class="muted" style="margin:0 0 12px">하루에 한 번, 그날 처음 사이트를 열 때의 설정(지표, 그림, 알림선, 목록, 일지)을 이 기기에 따로 담아 둬요. 최근 7일 치가 남아요. 설정을 통째로 바꾸기 직전의 모습도 3개까지 남아요. 브라우저 자료를 통째로 지우면 같이 사라지니, 오래 둘 것은 파일 백업도 해 두세요.</p>
      ${rows.length ? rows.map(([d, s]) => `<div class="ah-r"><b>${esc(d)}</b><span>${esc(info(s))}</span><button class="btn" data-rs="${esc(d)}">${d.length > 10 ? '이때로' : '이날로'} 되돌리기</button></div>`).join('') : '<div class="empty">아직 담아 둔 백업이 없어요. 내일부터 하루 한 번씩 쌓여요.</div>'}
      ${safe === null ? '' : `<p class="muted" id="snSafe" style="margin:12px 0 0">${safe ? '브라우저가 이 사이트의 자료를 마음대로 지우지 않게 해 뒀어요.' : '기기의 저장 공간이 모자라면 브라우저가 이 사이트의 자료를 지울 수 있어요. <button class="btn" id="snKeep">지우지 않게 하기</button>'}</p>`}
      <div class="row-end" style="margin-top:14px"><button class="btn" id="snNow">지금 상태 담아 두기</button><button class="btn" id="snFile">파일로 백업 · 불러오기</button></div></div>`, (mb, close) => {
      mb.onclick = async e => { const b = e.target.closest('button'); if(!b) return;
        if(b.dataset.rs){ const t = b.dataset.t = b.dataset.t || b.textContent; if(b.dataset.sure !== '1'){ b.dataset.sure = '1'; b.textContent = '한 번 더 누르면 되돌려요'; b.classList.add('pri'); return } b.textContent = '되돌리는 중…';
          try{ if(await this.restore(b.dataset.rs)) return LC.srv.renew('되돌렸어요. 화면을 새로 열게요'); LC.toast('그 백업을 못 읽었어요') }catch(x){ LC.toast(x.message, 'alert') } b.dataset.sure = ''; b.textContent = t; b.classList.remove('pri') }
        else if(b.id === 'snKeep'){ const ok = await this.kept(true).catch(() => false); mb.querySelector('#snSafe').textContent = ok ? '브라우저가 이 사이트의 자료를 마음대로 지우지 않게 해 뒀어요.' : '브라우저가 아직 받아 주지 않았어요. 사이트를 홈 화면이나 앱으로 추가하거나 알림을 허용하면 되는 일이 많아요.' }
        else if(b.id === 'snNow'){ LC.toast(await this.keep('직접 담음').catch(() => false) ? '지금 상태를 담았어요' : '담지 못했어요', 'ok'); close && close(); this.open() } else if(b.id === 'snFile'){ close && close(); LC.srv.open() } } }, 'mid') }
};
window.addEventListener('DOMContentLoaded', () => { setTimeout(() => LC.snap.run(), 9000);
  /* 그림이나 일지가 있으면 조용히 부탁해 둬요. 파이어폭스는 사용자에게 창을 띄워 물어서 자동 백업 창의 단추로만 해요 */
  if(!/Firefox/.test(navigator.userAgent)) setTimeout(() => { if(LC.snap.own()) LC.snap.kept(true).catch(() => {}) }, 12000) });
/* ── ⑧ 종목 비교: 다른 종목을 선으로 겹치고, 눈금을 퍼센트로 바꿔 같은 출발점에서 견줘요 (이 탭을 닫으면 사라져요) ── */
LC.compare = { COLS: ['#f0b90b', '#e05bd6', '#2ec4b6', '#ff9f43'],
  list(v){ return v._cmp = v._cmp || [] },
  async fetch(v, sym, lim){ if(LC.secs && LC.secs.is(v.tf)) return (await LC.secs.klines(v.market, sym, v.tf, { pages: 3 })).map(b => ({ time: b.time, value: b.close }));
    const rows = await LC.getJSON(`${LC.EP[v.market].rest}/klines?symbol=${sym}&interval=${v.tf}&limit=${lim || 1000}`); return rows.map(k => ({ time: Math.floor(k[0] / 1000), value: +k[4] })) },
  async add(sym, v0, quiet){ const v = v0 || LC.app.v; if(!v) return; const say = (...a) => { if(!quiet) LC.toast(...a) }; if(v.market === 'hl') return say('하이퍼리퀴드 종목 차트에서는 아직 비교를 못 해요'); sym = sym.toUpperCase(); const L = this.list(v);
    if(sym === v.sym || L.some(x => x.sym === sym)) return say('이미 보고 있는 종목이에요'); if(L.length >= 4) return say('비교는 4개까지 돼요');
    let data; try{ data = await this.fetch(v, sym) }catch(e){ return say(sym + ' 봉을 못 받아왔어요. 종목 이름을 확인해 주세요') }
    const have = new Set(v.candles.map(b => b.time)); data = data.filter(d => have.has(d.time)); if(data.length < 5) return say('겹치는 구간이 없어요'); if(L.some(x => x.sym === sym)) return;
    const color = this.COLS.find(c => !L.some(x => x.color === c)) || this.COLS[0];
    const se = v.chart.addSeries(LightweightCharts.LineSeries, { color, lineWidth: 2, priceLineVisible: false, lastValueVisible: true, crosshairMarkerVisible: false, priceFormat:{ type:'price', precision: LC.autoPrec(data[data.length - 1].value), minMove: 1 / 10 ** LC.autoPrec(data[data.length - 1].value) } }, 0);
    se.setData(data); L.push({ sym, color, se, ck: v._ck, last: data[data.length - 1].value, first: data[0].value }); if(!v._cmpPct){ v._cmpPct = true; v.setPercent(true) } this.legend(v); this.watch(); this.persist(); say(LC.assets.base(sym) + ' 겹쳤어요. 눈금이 퍼센트로 바뀌어요', 'ok') },
  /* 비교 종목은 칸마다 기억해 두었다가 새로고침 뒤에 다시 겹쳐요 */
  persist(){ if(this._restoring) return; store.set('cmp', (LC.app.views || []).map(v => this.list(v).map(x => x.sym))) },
  restore(){ const saved = store.get('cmp', []); if(!Array.isArray(saved) || !saved.some(a => a && a.length)) return; this._restoring = true; const done = new Set(); let n = 0;
    const t = setInterval(async () => { const V = (LC.app && LC.app.views) || []; if(++n > 40 || (V.length && V.every((v, i) => done.has(i) || !(saved[i] || []).length))){ clearInterval(t); this._restoring = false; return }
      V.forEach((v, i) => { if(done.has(i) || !(saved[i] || []).length || !v.loadedSym || !v.candles.length) return; done.add(i); (async () => { for(const s of saved[i].slice(0, 4)) if(typeof s === 'string' && /^[A-Z0-9]{2,24}$/.test(s)) await this.add(s, v, true) })() }) }, 500) },
  remove(v, sym){ const L = this.list(v), i = L.findIndex(x => x.sym === sym); if(i < 0) return; try{ v.chart.removeSeries(L[i].se) }catch(e){} L.splice(i, 1); if(!L.length && v._cmpPct){ v._cmpPct = false; v.setPercent(false) } this.legend(v); this.persist() },
  legend(v){ let el = v.box.querySelector('.cmp-lg'); const L = this.list(v); if(!L.length){ if(el) el.remove(); return } if(!el){ el = document.createElement('div'); el.className = 'cmp-lg'; v.box.appendChild(el); el.onclick = e => { const b = e.target.closest('[data-x]'); if(b) this.remove(v, b.dataset.x) } }
    el.innerHTML = L.map(x => { const p = (x.last / x.first - 1) * 100; return `<span><i style="background:${x.color}"></i>${esc(LC.assets.base(x.sym))} <b class="num ${p >= 0 ? 'up' : 'down'}">${p >= 0 ? '+' : ''}${p.toFixed(2)}%</b><button data-x="${esc(x.sym)}" title="비교에서 빼기" aria-label="빼기">✕</button></span>` }).join('') },
  /* 15초마다 마지막 값을 고치고, 종목이나 분봉이 바뀌면 새로 받아요 (종목을 바꾸면 비교는 지워요) */
  watch(){ if(this._t) return;
    /* 분봉이나 종목이 바뀌면 예전 시각의 선이 차트 간격을 흐트러뜨리지 않게 바로 비워요 */
    setInterval(() => (LC.app.views || []).forEach(v => this.list(v).forEach(x => { if(x.ck !== v._ck && !x.cleared && v.loadedSym){ x.cleared = true; try{ x.se.setData([]) }catch(e){} this.tick(v) } })), 400);
    this._t = setInterval(() => (LC.app.views || []).forEach(v => this.tick(v)), 15000) },
  async tick(v){ { const L = this.list(v); if(!L.length || document.hidden || !v.loadedSym) return;
      for(const x of [...L]){ if(x.busy) continue; x.busy = true; try{ if(x.sym === v.sym){ this.remove(v, x.sym); continue }
          if(x.ck !== v._ck){ const have = new Set(v.candles.map(b => b.time)), d = (await this.fetch(v, x.sym)).filter(q => have.has(q.time)); if(d.length){ x.se.setData(d); x.first = d[0].value; x.last = d[d.length - 1].value } x.ck = v._ck; x.cleared = false }
          else { const d = await this.fetch(v, x.sym, 2), have = v.candles[v.candles.length - 1].time; d.filter(q => q.time <= have).forEach(q => { try{ x.se.update(q); x.last = q.value }catch(e){} }) } }catch(e){} finally{ x.busy = false } }
      this.legend(v) } },
  open(){ const v = LC.app.v; if(!v) return; const T = LC.app.tickers[v.market] || {}, top = Object.keys(T).filter(s => s !== v.sym).sort((a, b) => (T[b].q || 0) - (T[a].q || 0)).slice(0, 10);
    LC.modal('종목 비교', `<div class="ig"><p class="ig-d">다른 종목의 종가를 선으로 겹쳐서, 같은 출발점에서 누가 더 올랐는지 견줘 봐요. 지금 차트와 같은 시장(${v.market === 'spot' ? '현물' : '선물'}), 같은 분봉으로 그려요. 4개까지 돼요.</p>
      <div class="cmp-add"><input class="inp" id="cmQ" placeholder="종목 이름 (예: ETH, SOLUSDT)" autocomplete="off" spellcheck="false"><button class="btn pri" id="cmGo">겹치기</button></div>
      <div class="cmp-sug">${top.map(s => `<button data-s="${esc(s)}">${esc(LC.assets.base(s))}</button>`).join('')}</div>
      <p class="ig-by">눈금이 퍼센트로 바뀌어요. 비교를 모두 빼면 원래 가격 눈금으로 돌아가요. 차트 왼쪽 아래 이름표의 ✕로 뺄 수 있어요.</p></div>`, (mb, close) => { const q = mb.querySelector('#cmQ');
      const go = s => { s = (s || '').trim().toUpperCase(); if(!s) return; if(!T[s] && T[s + 'USDT']) s += 'USDT'; close && close(); this.add(s) };
      mb.querySelector('#cmGo').onclick = () => go(q.value); q.onkeydown = e => { if(e.key === 'Enter') go(q.value) }; mb.querySelector('.cmp-sug').onclick = e => { const b = e.target.closest('[data-s]'); if(b) go(b.dataset.s) }; q.focus() }) } };

/* ── ⑨ 화면 링크: 종목 · 시장 · 분봉에 더해 지표와 그림도 주소의 # 뒤에 담아요 (# 뒤는 서버로 가지 않아요).
   링크로 들어온 내용은 남이 만든 자료라서, 아는 지표·아는 그림 종류·숫자·색만 골라 받고, 적용 전에 꼭 물어봐요 ── */
LC.share = {
  b64(u){ let s = ''; for(let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') },
  unb64(s){ const b = atob(s.replace(/-/g, '+').replace(/_/g, '/')), u = new Uint8Array(b.length); for(let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u },
  async enc(obj){ const raw = new TextEncoder().encode(JSON.stringify(obj));
    if(typeof CompressionStream === 'function'){ try{ return 'z' + this.b64(new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer())) }catch(e){} } return 'j' + this.b64(raw) },
  async dec(s){ if(typeof s !== 'string' || s.length < 2 || s.length > 24000 || !/^[zj][A-Za-z0-9_-]+$/.test(s)) return null;
    try{ let u = this.unb64(s.slice(1)); if(s[0] === 'z') u = new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
      if(u.length > 300000) return null; return this.clean(JSON.parse(new TextDecoder().decode(u))) }catch(e){ return null } },
  COL: /^(#[0-9a-fA-F]{3,8}|rgba?\([\d\s.,%]{5,40}\))$/,
  /* 받을 것만 골라 새로 만들어요: 모르는 키·글자·알람은 버려요 */
  clean(o){ if(!o || typeof o !== 'object') return null; const num = x => typeof x === 'number' && isFinite(x), inds = [], draws = [], KIND = (LC.DRAW_TOOLS && LC.DRAW_TOOLS.NAMES) || {};
    (Array.isArray(o.i) ? o.i : []).slice(0, 20).forEach(x => { const D = x && typeof x.k === 'string' && Object.prototype.hasOwnProperty.call(LC.IND.DEFS, x.k) ? LC.IND.DEFS[x.k] : null; if(!D) return; const p = {};
      Object.keys(D.params || {}).forEach(k => { const val = x.p && x.p[k]; if(num(val) && num(D.params[k])) p[k] = val }); inds.push({ key: x.k, params: p, color: typeof x.c === 'string' && this.COL.test(x.c) ? x.c : undefined, hidden: !!x.h }) });
    (Array.isArray(o.d) ? o.d : []).slice(0, 60).forEach(x => { if(!x || typeof x.type !== 'string' || !Object.prototype.hasOwnProperty.call(KIND, x.type) || ['zoom', 'measure', 'alert'].includes(x.type) || !Array.isArray(x.pts) || !x.pts.length || x.pts.length > 6) return;
      const pts = x.pts.map(q => q && num(q.t) && num(q.p) ? { t: q.t, p: q.p } : null); if(pts.some(q => !q)) return; const it = { type: x.type, pts };
      if(typeof x.color === 'string' && this.COL.test(x.color)) it.color = x.color; if(num(x.width)) it.width = Math.max(1, Math.min(8, Math.round(x.width))); if(num(x.dash)) it.dash = Math.max(0, Math.min(4, Math.round(x.dash)));
      if(typeof x.text === 'string') it.text = x.text.slice(0, 120); if(num(x.size)) it.size = Math.max(8, Math.min(40, Math.round(x.size))); if(x.noBg === true) it.noBg = true; if(x.type === 'fib' && x.o01 === true) it.o01 = true; if(x.type === 'ewchk' && LC.waveChk) it.o = LC.waveChk.cleanOpt(x.o); draws.push(it) });
    return { inds, draws } },
  pack(v, draw){ return { i: v.inds.map(i => ({ k: i.key, p: i.params, c: i.color, h: i.hidden ? 1 : 0 })), d: draw ? v.drawings.items.filter(x => !['alert'].includes(x.type)).slice(0, 60).map(x => ({ type: x.type, pts: (x.pts || []).map(q => ({ t: q.t, p: q.p })), color: x.color, width: x.width, dash: +x.dash || 0, text: x.text, size: x.size, noBg: x.noBg, ...(x.o01 ? { o01: true } : {}), ...(x.type === 'ewchk' && x.o ? { o: LC.waveChk.cleanOpt(x.o) } : {}) })) : [] } },
  apply(v, got){ [...v.inds].forEach(i => v.removeInd(i)); got.inds.forEach(i => v.addInd(i.key, i.params, i.color, i.hidden));
    const sig = x => x.type + JSON.stringify((x.pts || []).map(q => [q.t, q.p])), have = new Set(v.drawings.items.map(sig)); let n = 0; got.draws.forEach(d => { if(have.has(sig(d))) return; v.drawings.add({ ...d }); n++ }); v.drawings.sel = null; v.drawings.updateBar && v.drawings.updateBar(); v.app.save(); return n },
  /* 주소에 #c= 가 있으면 차트가 뜬 뒤에 한 번 물어봐요 */
  async incoming(){ const m = /^#c=([A-Za-z0-9_-]+)$/.exec(location.hash || ''); if(!m) return; history.replaceState(null, '', location.pathname + location.search); const got = await this.dec(m[1]); if(!got || (!got.inds.length && !got.draws.length)) return;
    let n = 0; const t = setInterval(() => { const v = LC.app && LC.app.v; if(++n > 60) return clearInterval(t); if(!v || !v.loadedSym) return; clearInterval(t);
      const names = got.inds.map(i => LC.IND.DEFS[i.key].label.split(' (')[0]).join(', ');
      LC.modal('링크에 담긴 지표와 그림', `<div class="ig"><p class="ig-d">이 링크에는 지표 ${got.inds.length}개${names ? ' (' + esc(names) + ')' : ''}와 그림 ${got.draws.length}개가 들어 있어요.</p>
        <p class="ig-by">적용하면 지금 차트의 지표가 링크의 지표로 바뀌고, 그림은 ${esc(LC.assets.base(v.sym))} 차트에 더해져요. 내 알림과 다른 종목의 그림은 그대로예요.</p>
        <div class="cmp-add" style="justify-content:flex-end;gap:8px"><button class="btn" id="shNo">종목만 볼게요</button><button class="btn pri" id="shYes">지표·그림 적용</button></div></div>`, (mb, close) => {
        mb.querySelector('#shNo').onclick = () => close && close(); mb.querySelector('#shYes').onclick = () => { close && close(); const k = this.apply(v, got); LC.toast(`지표 ${got.inds.length}개와 그림 ${k}개를 적용했어요`, 'ok') } }) }, 500) } };
LC.shareLink = async () => { const v = LC.app.v; if(!v) return; const base = location.origin + location.pathname + '?s=' + encodeURIComponent(v.sym) + '&m=' + v.market + '&t=' + v.tf;
  let nd = v.drawings.items.filter(x => x.type !== 'alert').length, code = await LC.share.enc(LC.share.pack(v, true)), cut = false; if(code.length > 6000){ code = await LC.share.enc(LC.share.pack(v, false)); cut = nd > 0; nd = 0 }
  const u = base + (code.length <= 6000 ? '#c=' + code : ''), ni = code.length <= 6000 ? v.inds.length : 0; LC.share.last = u;
  const show = () => LC.modal('화면 링크', `<input class="inp" style="width:100%" value="${esc(u)}" readonly>`, mb => { const i = mb.querySelector('input'); i.onfocus = () => i.select() });
  const done = () => LC.toast('링크를 복사했어요. ' + LC.assets.base(v.sym) + ' ' + ((LC.TF.find(x => x[0] === v.tf) || [, v.tf])[1]) + '봉' + (ni ? `, 지표 ${ni}개` : '') + (nd ? `, 그림 ${Math.min(nd, 60)}개` : '') + '가 담겼어요' + (cut ? ' (그림은 너무 많아서 뺐어요)' : ''), 'ok');
  try{ navigator.clipboard.writeText(u).then(done, show) }catch(e){ show() } };
setTimeout(() => { LC.share.incoming(); LC.compare.restore() }, 1200);

/* ── ⑩ 목록 색 표시: 종목 줄을 오른쪽 클릭해 색을 붙여요 (관심 · 보유 · 주의처럼 내 뜻대로) ── */
LC.flags = { COLS: [['#f0616d', '빨강'], ['#f0a33b', '주황'], ['#3ddc97', '초록'], ['#5b9cf6', '파랑'], ['#b38cff', '보라']],
  paint(){ const F = store.get('lsFlag', {}); let st = document.getElementById('flagCss'); if(!st){ st = document.createElement('style'); st.id = 'flagCss'; document.head.appendChild(st) }
    st.textContent = Object.entries(F).filter(([k, c]) => /^[A-Za-z0-9:]+\|[a-z]+$/.test(k) && /^#[0-9a-f]{6}$/i.test(c)).map(([k, c]) => { const [s, m] = k.split('|'); return `.wrow[data-s="${s}"][data-m="${m}"]{box-shadow:inset 4px 0 0 ${c}}` }).join('') },
  set(s, m, c){ const F = store.get('lsFlag', {}); if(c) F[s + '|' + m] = c; else delete F[s + '|' + m]; store.set('lsFlag', F); this.paint() } };
document.addEventListener('contextmenu', e => { const r = e.target.closest && e.target.closest('.wrow[data-s]'); if(!r) return; e.preventDefault(); const s = r.dataset.s, m = r.dataset.m, cur = store.get('lsFlag', {})[s + '|' + m];
  LC.ctxMenu(e.clientX, e.clientY, [...LC.flags.COLS.map(([c, n]) => [(cur === c ? '✓ ' : '') + n + ' 표시', () => LC.flags.set(s, m, c)]), ...(cur ? [['표시 지우기', () => LC.flags.set(s, m, null)]] : []), '-', ['이 종목 겹쳐 비교', () => LC.compare.add(s)], ['새 탭으로 담기', () => { LC.app.openSymbol(s, m); setTimeout(() => $('ctabAdd').click(), 600) }], ...(LC.listP && LC.listP.secCtx ? LC.listP.secCtx(s, m) : [])]) });
window.addEventListener('DOMContentLoaded', () => LC.flags.paint());
LC.palette = palette; LC.changelog = changelog;
document.addEventListener('keydown', e => {
  if((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k'){ e.preventDefault(); palette.open(); return }
  const tag = (e.target.tagName || '').toLowerCase(); if(tag === 'input' || tag === 'textarea' || tag === 'select' || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.modal-bg,.pal-bg')) return;
  if(e.key === 'i' || e.key === 'I' || e.key === 'ㅑ'){ LC.app && LC.app.indModal(); e.preventDefault() }
});
window.addEventListener('DOMContentLoaded', () => { const b = $('btnFind'); if(b) b.onclick = () => palette.open(); const c = $('btnLog2'); if(c){ c.onclick = () => changelog.open(); if(changelog.unseen()) c.insertAdjacentHTML('beforeend', '<i class="cl-dot"></i>') } });

/* 위 메뉴와 아래 줄이 좁아서 넘치면, 덜 중요한 것부터 차례로 숨겨요 (옆으로 밀어야 보이는 일이 없게).
   숨긴 기능은 Ctrl+K "무엇이든 찾기"에서 그대로 쓸 수 있어요. 창 너비나 오른쪽 창 너비가 바뀔 때마다 다시 맞춰요. */
const FIT = [
  ['header', [['#btnFind', 'c'], '#btnFull', '#btnShot', '#hMk', '#btnTheme', 'header > .sep', '#btnKeep', ['#favBar [data-k]', 'x', 1], ['#favBar', 'x', 1], '#btnRedo', '#btnUndo', '#tabAdd2', '#typeSel', '#hOff', '#laySel,#btnSync,#btnSymLink', ['#tfs button:not(.on):not(.tf-more)', 'x', 1], '#btnSet', '#mkt', ['#btnInd,#btnAl', 'i'], '#hChg', 'header .brand']],
  /* 아래 줄: 위 메뉴에도 있는 단추(리플레이·백테스트·업데이트)부터 숨기고, 가격 정보와 %·log 눈금 단추는 끝까지 남겨요 */
  ['#bbar', ['#btnLog2', '#btnReplay2', '#btnBt2', '#tz', '#hNorm', '#bbar > .sep', '#connTxt', '#calChip', '#hTemp', ['#ranges button:not(.on)', 'x', 1], '#clock', '#bbar .stat:not(#fundBox)', '#fundBox', '#btnPct,#btnLog']] ];
/* 표시는 data-fit 속성으로 해요 (class는 가격 색처럼 다른 코드가 통째로 바꾸는 곳이 있어서). 세 번째 값이 1이면 뒤에서부터 하나씩 숨겨요 */
const fitRow = (sel, order) => { const el = document.querySelector(sel); if(!el || el.offsetParent === null) return; const all = el.querySelectorAll('[data-fit]'); const over = () => el.scrollWidth > el.clientWidth + 1;
  if(!all.length && !over()) return; all.forEach(x => x.removeAttribute('data-fit'));
  for(const o of order){ if(!over()) break; const [q, cls, each] = Array.isArray(o) ? o : [o, 'x']; const list = [...document.querySelectorAll(q)];
    if(each){ for(let i = list.length - 1; i >= 0 && over(); i--) list[i].dataset.fit = cls } else list.forEach(x => { x.dataset.fit = cls }) }
  /* 뒤에 숨긴 것 때문에 자리가 남았으면, 앞에서 숨긴 것 중 다시 들어가는 건 되살려요 (나중 것부터) */
  for(const o of [...order].reverse()){ if(Array.isArray(o) && o[2]) continue; const [q] = Array.isArray(o) ? o : [o]; const list = [...el.querySelectorAll(q)].filter(x => x.dataset.fit); if(!list.length) continue;
    list.forEach(x => x.removeAttribute('data-fit')); if(over()) list.forEach(x => { x.dataset.fit = Array.isArray(o) ? o[1] : 'x' }) } };
/* 휴대폰에서는 Ctrl+K가 없으니 숨기지 않고 예전처럼 옆으로 밀어서 봐요 */
/* 숨긴 버튼은 위 메뉴 끝의 ⋯ 하나에 모아요 (Ctrl+K를 몰라도 찾을 수 있게) */
const hiddenCtl = () => [...document.querySelectorAll('header [data-fit="x"], #bbar [data-fit="x"]')].filter(e => (e.tagName === 'BUTTON' || e.tagName === 'SELECT') && !e.hidden && !e.closest('#tfs') && !e.closest('#ranges'));
const moreName = e => ((e.getAttribute('aria-label') || e.title || e.innerText || '').split(/[(:·]/)[0].trim() || e.innerText.trim() || e.id);
LC.fitBars = () => { const mb = document.getElementById('btnMore'); if(innerWidth <= 760 || (LC.app && LC.app.isPhone)){ document.querySelectorAll('header [data-fit], #bbar [data-fit]').forEach(x => x.removeAttribute('data-fit')); if(mb) mb.hidden = true; return }
  if(mb && mb.hidden && document.querySelector('header [data-fit], #bbar [data-fit]')){ mb.hidden = false; document.querySelectorAll('header [data-fit]').forEach(x => x.removeAttribute('data-fit')) }
  FIT.forEach(([s, o]) => { try{ fitRow(s, o) }catch(e){} }); if(mb){ const n = hiddenCtl().length; if(!n && !mb.hidden){ mb.hidden = true } else if(n && mb.hidden){ mb.hidden = false; try{ fitRow(FIT[0][0], FIT[0][1]) }catch(e){} } } };
document.addEventListener('click', e => { const mb = e.target.closest && e.target.closest('#btnMore'); if(!mb) return; e.stopPropagation(); const r = mb.getBoundingClientRect(), items = [];
  hiddenCtl().forEach(el => { if(el.tagName === 'SELECT'){ [...el.options].forEach(o => items.push([(el.value === o.value ? '✓ ' : '') + moreName(el) + ': ' + o.textContent, () => { el.value = o.value; el.dispatchEvent(new Event('change', { bubbles: true })) }])) } else items.push([moreName(el), () => el.click()]) });
  if(document.querySelector('#btnFind[data-fit]')) items.unshift(['무엇이든 찾기 (Ctrl K)', () => document.getElementById('btnFind').click()]);
  LC.ctxMenu(Math.max(8, r.right - 220), r.bottom + 4, items) });
{ let t; const run = () => { clearTimeout(t); t = setTimeout(LC.fitBars, 80) }; window.addEventListener('resize', run); document.addEventListener('DOMContentLoaded', () => setTimeout(LC.fitBars, 1200));
  if(window.ResizeObserver){ const ro = new ResizeObserver(run); setTimeout(() => ['header', '#bbar'].forEach(q => { const e = document.querySelector(q); if(e) ro.observe(e) }), 800) }
  if(window.MutationObserver) setTimeout(() => ['#tfs', '#ranges'].forEach(q => { const e = document.querySelector(q); if(e) new MutationObserver(run).observe(e, { childList: true }) }), 800);
  setInterval(() => { if(!document.hidden) LC.fitBars() }, 3000); setTimeout(LC.fitBars, 2500) }
/* 화면 아래 띠: 글 · 단추 하나 · 닫기. 같은 이름의 띠는 새 글로 바뀌고, 이름이 다르면 위아래로 쌓여요 */
LC.bar = (id, text, label, fn) => { LC.bar.off(id); let w = document.getElementById('lowBars'); if(!w){ w = document.createElement('div'); w.id = 'lowBars'; document.body.appendChild(w) }
  const b = document.createElement('div'); b.id = id; b.className = 'lowbar'; b.setAttribute('role', 'status'); b.innerHTML = `<span>${esc(text)}</span><button class="btn pri sm" data-v="go">${esc(label)}</button><button class="vb-x" data-v="x" aria-label="닫기">✕</button>`;
  b.onclick = e => { const t = e.target.closest('[data-v]'); if(!t) return; b.remove(); if(t.dataset.v === 'go') fn() }; w.appendChild(b) };
LC.bar.off = id => { const b = document.getElementById(id); if(b) b.remove() };
/* 새 버전 알림: 열어 둔 탭은 예전 코드가 계속 돌아요. 15분마다(그리고 다시 볼 때, 5분에 한 번까지) 사이트 첫 파일을 새로 받아
   스크립트 주소(?v=해시)가 바뀌었으면 아래에 "새로 고침" 띠를 띄워요 */
LC.ver = { at: Date.now(),
  mine(){ return [...document.scripts].map(x => x.getAttribute('src') || '').find(x => /^js\/[\w.-]+\.js\?v=[0-9a-f]+$/.test(x)) || null },
  newer(html){ const m = this.mine(); if(!m) return false; const f = m.split('?')[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), r = String(html || '').match(new RegExp('src="(' + f + '\\?v=[0-9a-f]+)"')); return !!(r && r[1] !== m) },
  async check(force){ if(this.shown || (!force && location.protocol !== 'https:')) return; const now = Date.now(); if(!force && now - this.at < 5 * 60e3) return; this.at = now;
    try{ const r = await fetch(location.pathname + '?vc=' + now, { cache: 'no-store' }); if(r.ok && this.newer(await r.text())) this.show() }catch(e){} },
  show(){ if(this.shown) return; this.shown = true; LC.bar('verBar', '새 버전이 올라왔어요. 새로 고치면 바뀐 기능이 들어와요.', '새로 고침', () => location.reload()) } };
setInterval(() => { if(!document.hidden) LC.ver.check() }, 15 * 60e3);
document.addEventListener('visibilitychange', () => { if(!document.hidden) LC.ver.check() });
})();
