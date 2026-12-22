/* 차트 설정 창: 위에 찾기, 왼쪽 목차, 오른쪽은 한 장으로 죽 이어지는 항목들.
   바꾸면 바로 차트에 보이고, 취소(또는 Esc·바깥 누르기)하면 창을 열기 전으로 되돌려요. 모든 칸(분할 화면)에 같이 적용돼요.
   style.js 의 LC.chartStyle 값(바꾼 것만 저장)을 그대로 쓰고, 몇 가지는 원래 쓰던 저장 이름(peekOn·alertTone 등)에 둬요. */
(() => {
const { store, esc } = LC, CS = LC.chartStyle, { colorField, readColor } = LC.color;
const byId = id => document.getElementById(id);
const I = p => `<svg viewBox="0 0 24 24">${p}</svg>`;
/* 차트 바탕 4가지 (배경·격자·눈금 글자·십자선 색을 같이 바꿔요) */
const BGS = [
  ['dark', '어두움', { bgType:'solid', bg1:'#0b0c0f', bg2:'#14161b', vGridColor:'rgba(255,255,255,0.045)', hGridColor:'rgba(255,255,255,0.045)', textColor:'#8b8f98', crossColor:'#6b6f78' }],
  ['gray', '회색', { bgType:'solid', bg1:'#1d2027', bg2:'#252932', vGridColor:'rgba(255,255,255,0.06)', hGridColor:'rgba(255,255,255,0.06)', textColor:'#9ba1ab', crossColor:'#7c818b' }],
  ['light', '밝음', { bgType:'solid', bg1:'#ffffff', bg2:'#eef2f7', vGridColor:'rgba(0,0,0,0.06)', hGridColor:'rgba(0,0,0,0.06)', textColor:'#5f636b', crossColor:'#8a8e96' }],
  ['paper', '종이', { bgType:'solid', bg1:'#f5efe3', bg2:'#ece3d0', vGridColor:'rgba(70,50,20,0.08)', hGridColor:'rgba(70,50,20,0.08)', textColor:'#6d6150', crossColor:'#9a8d78' }] ];
/* 색 묶음 9가지: [이름, [상승, 하락]]. 우호 기본은 속이 빈 캔들이고, 배경 밝기에 맞춰 하락 색이 달라요 */
const PALS = [['wuho', '우호 기본', null], ['classic', '초록·빨강', ['#26a69a', '#ef5350']], ['kr', '한국식', ['#e8414e', '#2f6fe0']], ['neon', '형광', ['#00e5a0', '#ff2d6f']],
  ['sea', '바다', ['#29c5d6', '#6274d8']], ['dusk', '노을', ['#ffb547', '#e2626b']], ['pastel', '파스텔', ['#8fd3c8', '#f3a0bd']], ['mono', '흑백', ['#e3e5e8', '#7a7f88']], ['forest', '숲', ['#8cc152', '#b0876b']]];
const CANDLE = ['upColor', 'downColor', 'borderUp', 'borderDown', 'wickUp', 'wickDown', 'bodyVisible', 'borderVisible', 'wickVisible', 'lineColor'];
const lightOf = c => { try{ return CS.lumOf(c) > .55 }catch(e){ return false } };
const palVals = (id, light) => { if(id === 'wuho'){ const D = CS.DEF(light ? 'light' : 'dark'); return Object.fromEntries(CANDLE.map(k => [k, D[k]])) }
  const P = PALS.find(x => x[0] === id); if(!P) return {}; const [u, d] = P[2];
  return { upColor:u, downColor:d, borderUp:u, borderDown:d, wickUp:u, wickDown:d, bodyVisible:true, borderVisible:true, wickVisible:true, lineColor:u } };
const swapVals = S => ({ upColor:S.downColor, downColor:S.upColor, borderUp:S.borderDown, borderDown:S.borderUp, wickUp:S.wickDown, wickDown:S.wickUp });
/* 작은 캔들 그림 (카드 미리보기) */
const mini = (bg, up, dn, hollow) => { const K = [[8, 7, 25, 11, 19, 1], [18, 10, 26, 13, 21, 0], [28, 4, 21, 7, 15, 1], [38, 2, 18, 5, 12, 1], [48, 6, 23, 9, 17, 0]];
  return `<svg class="cs-mini" viewBox="0 0 56 30" preserveAspectRatio="xMidYMid meet" style="background:${esc(bg)}">${K.map(([x, hi, lo, t, b, u]) => { const c = esc(u ? up : dn);
    return `<line x1="${x}" y1="${hi}" x2="${x}" y2="${lo}" stroke="${c}" stroke-width="1.1"/><rect x="${x - 2.6}" y="${t}" width="5.2" height="${b - t}" rx=".6" fill="${hollow && u ? 'none' : c}" stroke="${c}" stroke-width="1"/>` }).join('')}</svg>` };
const lc = s => String(s || '').toLowerCase();
const SKEYS = ['peekOn', 'alertTone', 'alertBig', 'alertVol', 'drawDef'];
const TONE_OPTS = [['auto', '방향 따라 (오르면 높게 · 내리면 낮게)'], ['alert', '띵동 두 번'], ['up', '짧게 올라가는 소리'], ['pull', '톡톡톡 세 번'], ['off', '소리 끔']];

CS.modal = function(){
  const v0 = LC.app && LC.app.v, snap = JSON.stringify(this.user), snapS = Object.fromEntries(SKEYS.map(k => [k, JSON.stringify(store.get(k, null))]));
  const th0 = LC.app && LC.app.theme, type0 = v0 && v0.type; let mode0 = 0; try{ mode0 = v0 ? v0.chart.priceScale('right').options().mode : 0 }catch(e){}
  let ok = false, B = null, Q = '';
  const F = LC.panels && LC.panels.find(p => p.id === 'flow'), W = LC.panels && LC.panels.find(p => p.id === 'whale');
  const curMode = () => { const v = LC.app && LC.app.v; try{ return v ? v.chart.priceScale('right').options().mode : 0 }catch(e){ return 0 } };
  const setMode = m => { const v = LC.app && LC.app.v; if(!v) return; m = +m; v.log = m === 1; v.chart.priceScale('right').applyOptions({ mode: m });
    const bl = byId('btnLog'), bp = byId('btnPct'); bl && bl.classList.toggle('on', m === 1); bp && bp.classList.toggle('on', m === 2) };
  /* 항목 그리기 도우미: data-q 는 찾기에 쓰는 글자예요 */
  const row = (label, ctl, kw = '') => `<div class="cs-row" data-q="${esc(lc(label.replace(/<[^>]+>/g, '') + ' ' + kw))}"><span>${label}</span><span class="sctl">${ctl}</span></div>`;
  const note = t => `<p class="cs-note" data-q="${esc(lc(t))}">${t}</p>`;
  const grp = (title, items, kw = '') => `<div class="cs-g" data-q="${esc(lc(title + ' ' + kw))}"><h5>${title}</h5>${items.join('')}</div>`;
  const chk = (k, on) => `<input type="checkbox" data-sk="${k}" ${on ? 'checked' : ''}>`;
  const seg = (k, val, opts) => `<span class="cs-seg" data-seg="${k}">${opts.map(([v, n]) => `<button type="button" data-v="${v}" class="${String(val) === String(v) ? 'on' : ''}">${n}</button>`).join('')}</span>`;
  const sel = (k, val, opts) => `<select data-sk="${k}">${opts.map(([v, n]) => `<option value="${esc(v)}" ${String(val) === String(v) ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
  const num = (k, val, min, max) => `<input class="inp num cs-num" type="number" data-sk="${k}" data-num="1" min="${min}" max="${max}" step="1" value="${esc(val)}">`;
  const col = (k, val) => colorField(k, val);
  const SECS = () => { const S = CS.get(), light = lightOf(S.bg1), dd = (store.get('drawDef', {}) || {}).alert || {}, vol = +store.get('alertVol', 0.6);
    const W0 = palVals('wuho', light), prevCols = S.pal && S.pal !== 'wuho' ? palVals(S.pal, light) : W0, sw = o => S.swapUD ? { ...o, ...swapVals(o) } : o;
    const types = byId('typeSel') ? [...byId('typeSel').options].map(o => [o.value, o.textContent]) : [];
    const grid = S.vGrid && S.hGrid ? 'both' : S.vGrid ? 'v' : S.hGrid ? 'h' : 'none';
    return [
    ['테마', I('<circle cx="12" cy="12" r="8.5"/><circle cx="8.5" cy="10" r="1.2"/><circle cx="12" cy="7.5" r="1.2"/><circle cx="15.5" cy="10" r="1.2"/><path d="M12 20.5c-1.5 0-2-1-1.5-2.2.6-1.4-.4-2.3-1.8-2.3H7"/>'), '배경 색 묶음 팔레트 다크 라이트', [
      grp('차트 바탕', [`<div class="cs-cards" data-q="차트 바탕 배경 어두움 회색 밝음 종이">${BGS.map(([id, nm, b]) => { const c = sw(S.pal && S.pal !== 'wuho' ? palVals(S.pal, lightOf(b.bg1)) : palVals('wuho', lightOf(b.bg1)));
          return `<button type="button" class="cs-card ${S.bgPreset === id ? 'on' : ''}" data-act="bg:${id}">${mini(b.bg1, c.borderUp, c.borderDown, !c.bodyVisible)}<span>${nm}</span></button>` }).join('')}</div>`,
        note('차트 칸 배경만 바뀌어요. 사이트 전체 밝기는 아래 "화면"의 "사이트 밝기"나 위 메뉴의 해·달 단추로 바꿔요.')], '배경'),
      grp('색 묶음', [`<div class="cs-pals" data-q="색 묶음 팔레트 우호 기본 초록 빨강 한국식 형광 바다 노을 파스텔 흑백 숲">${PALS.map(([id, nm]) => { const c = palVals(id, light);
          return `<button type="button" class="cs-pal ${S.pal === id ? 'on' : ''}" data-act="pal:${id}"><span class="cs-dots"><i style="background:${esc(c.borderUp)}"></i><i style="background:${esc(c.borderDown)}"></i></span>${nm}</button>` }).join('')}</div>`,
        note('캔들 몸통·테두리·심지와 라인 차트 색을 한 번에 바꿔요. 거래량 막대처럼 캔들 색을 따르는 지표도 같이 바뀌어요.')], '팔레트 캔들 색'),
      grp('상승·하락 색', [`<div class="cs-sw" data-q="상승 하락 색 서로 바꾸기 반대">${[[0, '그대로', '상승 · 하락 색 그대로'], [1, '서로 바꾸기', '상승 칸에 하락 색, 하락 칸에 상승 색']].map(([k, nm, sub]) => { const c = k ? swapVals(prevCols) : prevCols;
          return `<button type="button" class="cs-card ${!!S.swapUD === !!k ? 'on' : ''}" data-act="swap:${k}">${mini(S.bg1, c.borderUp, c.borderDown, !prevCols.bodyVisible)}<span><b>${nm}</b><small>${sub}</small></span></button>` }).join('')}</div>`,
        note('작도와 지표가 따로 가진 색은 그대로예요. 캔들 색을 하나씩 고르려면 아래 "봉 모양"의 "캔들"에서 바꿔요.')], '반대 뒤집기') ], `<button type="button" class="cs-rnd" data-act="rnd" title="바탕과 색 묶음을 아무거나 골라 봐요 (마음에 안 들면 취소)">${I('<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1.2"/><circle cx="15" cy="15" r="1.2"/><circle cx="15" cy="9" r="1.2"/><circle cx="9" cy="15" r="1.2"/>')}무작위</button>`],
    ['화면', I('<rect x="3" y="4.5" width="18" height="12" rx="1.5"/><path d="M9 20h6M12 16.5V20"/>'), '밝기 글자 크기 마우스 여백', [
      grp('밝기와 글자', [row('사이트 밝기', seg('appTheme', LC.app ? LC.app.theme || 'dark' : 'dark', [['dark', '어둡게'], ['light', '밝게']]), '테마 다크 라이트'),
        row('차트 눈금 글자 크기', seg('fontSize', String(S.fontSize), [['10', '작게'], ['11', '보통'], ['13', '크게'], ['15', '아주 크게']]), '폰트'),
        note('사이트 밝기는 위 줄·목록·창까지 전체가 바뀌어요. 눈금 글자 크기는 가격·시간 눈금 글자예요.')]),
      grp('마우스', [row('마우스 휠로 확대·축소', chk('wheelZoom', S.wheelZoom !== false), '스크롤 줌'),
        row('끝까지 줄이거나 키우면 분봉 바꾸기', chk('tfZoom', S.tfZoom !== false), '무한 줌 끝없는 확대 축소 시간 단위 핀치 Shift 휠'),
        row('끌다가 놓으면 미끄러지듯 이어서 밀기', chk('kinetic', !!S.kinetic), '관성 스크롤'),
        row('왼쪽 버튼 꾹 누르면 가격 거리·사건 이름표 보기', chk('@peekOn', store.get('peekOn', true) !== false), '꾹 눌러 보기 스윕 거래량 롱프레스'),
        note('분봉 바꾸기를 켜 두면 봉이 가장 가늘 때 더 줄이면 위 줄의 다음 큰 분봉으로, 가장 굵을 때 더 키우면 다음 작은 분봉으로 넘어가요. 휴대폰은 두 손가락, PC는 휠이에요. PC에서 Shift를 누른 채 휠을 굴리면 바로 한 칸씩 넘어가요.'),
        note('꾹 눌러 보기를 켜 두면 차트를 0.35초 넘게 누르고 있을 때 누른 가격까지 몇 %인지와 근처 스윕·거래량 몇 배·돌파 같은 이름표가 떠요. 짧게 끌면 예전처럼 차트가 밀려요.')]),
      grp('여백', [row('오른쪽 빈칸 (봉 수)', num('rightOffset', S.rightOffset, 0, 60), '오른쪽 여백 마진'),
        row('위 여백 (%)', num('marginTop', S.marginTop, 0, 40), '마진'), row('아래 여백 (%)', num('marginBottom', S.marginBottom, 0, 40), '마진'),
        note('오른쪽 빈칸은 마지막 봉 오른쪽에 비워 둘 봉 개수예요. 위·아래 여백은 가격 칸 높이에서 비워 둘 비율이에요.')]) ]],
    ['봉 모양', I('<path d="M8 4v16M16 6v12"/><rect x="5.5" y="8" width="5" height="8" rx="1"/><rect x="13.5" y="9" width="5" height="6" rx="1"/>'), '캔들 종류 정밀도 시간', [
      grp('차트 종류', [row('지금 칸 차트 종류', sel('@type', v0 ? v0.type : 'candle', types), '캔들 바 라인 영역 하이킨아시')]),
      grp('캔들', [row('앞 봉 종가와 견줘 색 정하기', chk('prevClose', !!S.prevClose), '이전 종가 기준'),
        note('켜면 봉 색을 그 봉 시가 대신 바로 앞 봉 종가와 견줘 정해요 (앞 봉보다 높게 끝나면 상승 색).'),
        row('몸통 · 상승 · 하락', chk('bodyVisible', S.bodyVisible) + col('upColor', S.upColor) + col('downColor', S.downColor), '바디'),
        row('테두리 · 상승 · 하락', chk('borderVisible', S.borderVisible) + col('borderUp', S.borderUp) + col('borderDown', S.borderDown), '경계선'),
        row('심지 · 상승 · 하락', chk('wickVisible', S.wickVisible) + col('wickUp', S.wickUp) + col('wickDown', S.wickDown), '윅 꼬리'),
        row('빠르게 고르기', ['wuho', 'classic', 'kr'].map(id => `<button type="button" class="cs-chip" data-act="pal:${id}">${PALS.find(p => p[0] === id)[1]}</button>`).join(''), '프리셋')]),
      grp('라인·영역 차트', [row('선 색', col('lineColor', S.lineColor)), row('선 굵기', seg('lineWidth', String(S.lineWidth), [['1', '1'], ['2', '2'], ['3', '3'], ['4', '4']]))]),
      grp('숫자와 시간', [row('가격 소수 자리 (이 종목)', sel('precision', S.precision, [['auto', '기본 (거래소 호가 단위)'], ['0', '1'], ['1', '0.1'], ['2', '0.01'], ['3', '0.001'], ['4', '0.0001'], ['5', '0.00001'], ['6', '0.000001'], ['8', '0.00000001']]), '정밀도 소수점'),
        row('시간 글자', seg('time12', S.time12 ? '1' : '0', [['0', '24시간 (14:30)'], ['1', '오전·오후 (오후 2:30)']]), '시간 형식 12시간'),
        row('시간대', '<b class="cs-fix">한국 (UTC+9)</b>', '타임존'),
        note('소수 자리는 지금 보는 종목에만 저장돼요. 시간은 모두 한국 시간이에요.')]) ]],
    ['상태줄', I('<path d="M4 6h16M4 12h10M4 18h13"/>'), '범례 레전드 종목 이름 시고저종', [
      grp('종목', [row('종목 이름', chk('legendTitle', S.legendTitle) + sel('titleFmt', S.titleFmt, [['full', '전체 (BTCUSDT.P · 4시간 · BINANCE)'], ['short', '짧게 (BTC · 4시간)'], ['sym', '종목만 (BTCUSDT.P)']]), '제목'),
        row('시가·고가·저가·종가', chk('legendOHLC', S.legendOHLC), 'ohlc'), row('봉 변화량 (가격 · %)', chk('legendChange', S.legendChange)), row('거래량', chk('legendVol', !!S.legendVol), '볼륨')]),
      grp('지표', [row('지표 값', chk('legendVals', S.legendVals))]),
      grp('시간', [row('봉 마감까지 남은 시간 (가격 꼬리표 아래)', chk('countdown', S.countdown), '카운트다운')]) ]],
    ['눈금과 선', I('<path d="M5 4v16h15"/><path d="M9 14l3-3 3 2 4-5"/>'), '가격 눈금 로그 퍼센트 꼬리표 십자선', [
      grp('가격 눈금', [row('눈금 방식 (지금 칸)', seg('scaleMode', String(curMode()), [['0', '보통'], ['1', '로그'], ['2', '퍼센트'], ['3', '100 기준']]), '로그 퍼센트 인덱스'),
        row('눈금 뒤집기 (위아래 반대로)', chk('invert', !!S.invert), '반전 인버트'),
        note('퍼센트는 화면 맨 왼쪽 봉을 0%로, 100 기준은 그 봉을 100으로 놓고 보여 줘요. 아래 줄의 % · 로그 단추와 같은 설정이에요.')]),
      grp('꼬리표와 선', [row('현재가 꼬리표', chk('lastLabel', S.lastLabel), '라벨'), row('현재가 가로선', chk('lastLine', S.lastLine), '라인'), row('지표 값 꼬리표 (아래 칸 지표)', chk('indLabels', S.indLabels), '라벨')]),
      grp('십자선', [row('선 색 · 모양', col('crossColor', S.crossColor) + sel('crossStyle', String(S.crossStyle), [['0', '실선'], ['1', '점선'], ['2', '파선'], ['3', '긴 파선']])),
        row('굵기', seg('crossWidth', String(S.crossWidth || 1), [['1', '1px'], ['2', '2px'], ['3', '3px'], ['4', '4px']])),
        row('움직임', sel('crossMode', String(S.crossMode), [['0', '자유롭게'], ['1', '종가에 붙기'], ['3', '시·고·저·종에 붙기'], ['2', '숨기기']]), '자석 크로스헤어')], '크로스헤어') ]],
    ['캔버스', I('<rect x="3.5" y="4.5" width="17" height="15" rx="1.5"/><path d="M3.5 10h17M10 4.5v15"/>'), '배경 격자 워터마크 칸 나눔', [
      grp('배경', [row('배경 칠하기', sel('bgType', S.bgType, [['solid', '단색'], ['gradient', '위아래 그라데이션']]) + col('bg1', S.bg1) + (S.bgType === 'gradient' ? col('bg2', S.bg2) : ''), '그라데이션')]),
      grp('격자', [row('격자선', seg('grid', grid, [['both', '세로·가로'], ['v', '세로만'], ['h', '가로만'], ['none', '없음']]), '그리드'),
        row('세로 격자 색', col('vGridColor', S.vGridColor)), row('가로 격자 색', col('hGridColor', S.hGridColor))], '그리드'),
      grp('선과 글자', [row('칸 나눔 선', col('sepColor', S.sepColor || (light ? '#d6dce4' : '#24272e')), '구분선 패널'), row('눈금 테두리', col('scaleBorder', S.scaleBorder || (light ? '#d6dce4' : '#24272e')), '경계'),
        row('눈금 글자', col('textColor', S.textColor), '폰트 색')]),
      grp('워터마크', [row('가운데 종목 이름', chk('watermark', !!S.watermark) + col('wmColor', S.wmColor || (light ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.05)')))]),
      grp('차트 위 표시', [row('숨긴 지표의 신호 자리 남기기 (작은 삼각형)', chk('sigKeep', S.sigKeep !== false), '신호 점 시그널 화살표 숨김'),
        row('큰 체결·청산 동그라미', `<input type="checkbox" id="csBub" ${F && F.cfg.bubbles ? 'checked' : ''}>`, '버블'),
        row('하이퍼리퀴드 고래 청산 지도', `<input type="checkbox" id="csMap" ${W && W.cfg.map ? 'checked' : ''}>`, '고래')]) ]],
    ['알림', I('<path d="M6 16V11a6 6 0 0112 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 004 0"/>'), '가격 알림 소리 팝업', [
      grp('가격 알림', [row('차트에 알림 선 보이기', chk('alertLines', S.alertLines !== false)), row('새 알림 선 색', col('@alertColor', dd.color || '#ff9f1c')),
        row('가격 눈금 옆 + 단추 (누르면 그 가격에 알림)', chk('alertPlus', S.alertPlus !== false), '플러스 버튼'),
        note((LC.app && LC.app.isPhone ? '알림은 아래 알림 탭에서 가격을 적어 추가하거나, 그리기 도구의 종 모양으로 만들어요.' : '알림은 왼쪽 도구 막대의 종 모양, Alt+A, 가격 눈금 옆 + 단추로 만들어요.') + ' 알림 선을 끌면 가격이 옮겨지고, 두 번 누르면 고치거나 지울 수 있어요.')]),
      grp('울릴 때', [row('소리', sel('@alertTone', store.get('alertTone', 'auto'), TONE_OPTS) + '<button type="button" class="cs-chip" data-act="tone">▶ 들어 보기</button>', '사운드'),
        row('소리 크기', `<input type="range" min="0" max="1" step="0.05" data-sk="@alertVol" value="${vol}"><b class="num cs-vol">${vol ? Math.round(vol * 100) + '%' : '끔'}</b>`, '볼륨'),
        row('차트 위에 큰 알림 띄우기', chk('@alertBig', store.get('alertBig', true) !== false), '팝업'),
        note('큰 알림을 끄면 오른쪽 아래 작은 알림만 떠요. 이 탭이 열려 있을 때 울리고, 알림 기록·바탕화면 알림·텔레그램은 위 메뉴 "알림"에서 관리해요.')]) ]] ] };
  const html = () => SECS().map(([nm, , kw, groups, extra], i) => `<section class="cs-sec" data-s="${i}" data-q="${esc(lc(nm))}"><h4>${nm}${extra || ''}</h4>${groups.join('')}</section>`).join('')
    + '<div class="cs-empty" hidden></div>';
  const shell = `<label class="cs-find">${I('<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>')}<input id="csQ" type="search" placeholder="설정 찾기 (예: 격자, 소리, 여백, 로그)" autocomplete="off"></label>
    <div class="cs-mid"><nav class="cs-nav">${SECS().map(([nm, ic], i) => `<button type="button" data-s="${i}" class="${i ? '' : 'on'}">${ic}<span>${nm}</span></button>`).join('')}</nav><div class="cs-body">${html()}</div></div>
    <div class="row-end"><button class="btn" id="csTpl" title="지금 설정을 이름 붙여 저장하거나 불러와요">템플릿 ▾</button><button class="btn" id="csReset" title="차트 설정을 처음 값으로 (취소를 누르면 되돌아가요)">초기화</button><span class="sp"></span><button class="btn" id="csCancel">취소</button><button class="btn pri" id="csOk">확인</button></div>`;
  LC.modal('차트 설정', shell, (mb, close) => { mb.parentNode.classList.add('sdlg'); B = mb.querySelector('.cs-body'); const nav = mb.querySelector('.cs-nav'), qi = mb.querySelector('#csQ');
    const spy = () => { if(Q) return; let cur = 0; const st = B.scrollTop; B.querySelectorAll('.cs-sec').forEach(s => { if(s.offsetTop - 40 <= st) cur = +s.dataset.s });
      if(st + B.clientHeight >= B.scrollHeight - 4){ const L = [...B.querySelectorAll('.cs-sec')].pop(); if(L) cur = +L.dataset.s }
      nav.querySelectorAll('button').forEach(b => b.classList.toggle('on', +b.dataset.s === cur)) };
    const filter = () => { const q = lc(Q.trim()); let any = false;
      B.querySelectorAll('.cs-sec').forEach(sec => { const sm = !q || sec.dataset.q.includes(q); let sAny = false;
        sec.querySelectorAll('.cs-g').forEach(g => { const gm = sm || g.dataset.q.includes(q); let gAny = false;
          g.querySelectorAll('[data-q]').forEach(r => { const m = gm || r.dataset.q.includes(q); r.hidden = !m; if(m) gAny = true }); g.hidden = !gAny; if(gAny) sAny = true });
        sec.hidden = !sAny; if(sAny) any = true });
      const em = B.querySelector('.cs-empty'); em.hidden = any; em.textContent = any ? '' : `"${Q.trim()}"에 맞는 설정이 없어요. 다른 말로 찾아보세요 (예: 색, 눈금, 알림).`;
      nav.querySelectorAll('button').forEach(b => { const s = B.querySelector(`.cs-sec[data-s="${b.dataset.s}"]`); b.classList.toggle('dim', !!q && (!s || s.hidden)); if(q) b.classList.remove('on') });
      if(!q) spy() };
    const render = () => { const st = B.scrollTop; B.innerHTML = html(); filter(); B.scrollTop = st; spy() };
    B.addEventListener('scroll', spy, { passive: true });
    qi.oninput = () => { Q = qi.value; filter(); B.scrollTop = 0 };
    nav.onclick = e => { const b = e.target.closest('[data-s]'); if(!b) return; if(Q){ Q = ''; qi.value = ''; filter() } const s = B.querySelector(`.cs-sec[data-s="${b.dataset.s}"]`); if(s) B.scrollTo({ top: s.offsetTop - 4 }) };
    /* 값 바꾸기 */
    const setStore = (k, v) => { if(k === 'alertColor'){ const D = store.get('drawDef', {}) || {}; D.alert = { ...(D.alert || {}), color: v }; store.set('drawDef', D); return }
      store.set(k, v); if(k === 'alertVol'){ const b = B.querySelector('.cs-vol'); if(b) b.textContent = +v ? Math.round(v * 100) + '%' : '끔' } };
    const setKey = (k, v) => { if(k[0] === '@'){ k = k.slice(1); if(k === 'type'){ const vw = LC.app && LC.app.v; if(vw){ vw.setType(v); const ts = byId('typeSel'); if(ts) ts.value = v } return } return setStore(k, v) }
      if(CANDLE.includes(k)) CS.setMany({ [k]: v, pal: '' }); else if(k === 'bgType' || k === 'bg1'){ CS.setMany({ [k]: v, bgPreset: '' }); if(k === 'bgType') render() } else CS.set(k, v) };
    mb.addEventListener('input', e => { const t = e.target, ck = t.closest && t.closest('[data-ck]'); if(ck) return setKey(ck.dataset.ck, readColor(ck));
      const k = t.dataset && t.dataset.sk; if(!k) return; setKey(k, t.type === 'checkbox' ? t.checked : t.dataset.num || t.type === 'range' ? +t.value : t.value) });
    B.addEventListener('click', e => { const sg = e.target.closest('[data-seg] [data-v]'); if(sg){ const k = sg.closest('[data-seg]').dataset.seg, v = sg.dataset.v;
        sg.parentNode.querySelectorAll('[data-v]').forEach(x => x.classList.toggle('on', x === sg));
        if(k === 'grid') CS.setMany({ vGrid: v === 'both' || v === 'v', hGrid: v === 'both' || v === 'h' });
        else if(k === 'appTheme'){ LC.app && LC.app.setTheme(v); render() }
        else if(k === 'scaleMode') setMode(v);
        else if(k === 'time12') CS.set('time12', v === '1');
        else if(k === 'crossWidth') CS.set('crossWidth', +v);
        else CS.set(k, v);
        return }
      const a = e.target.closest('[data-act]'); if(!a) return; const [act, arg] = a.dataset.act.split(':'), S = CS.get();
      if(act === 'bg'){ const b = BGS.find(x => x[0] === arg)[2], o = { ...b, bgPreset: arg }, Wn = S.swapUD ? { ...palVals('wuho', lightOf(S.bg1)), ...swapVals(palVals('wuho', lightOf(S.bg1))) } : palVals('wuho', lightOf(S.bg1));
        /* 캔들이 우호 기본 색 그대로면 새 바탕 밝기에 맞는 기본 색으로 (밝은 바탕에 밝은 회색 캔들이 안 보이지 않게) */
        if(S.pal === 'wuho' && CANDLE.every(k => CS.user[k] === undefined || String(S[k]) === String(Wn[k]))){ const nw = palVals('wuho', lightOf(b.bg1)); Object.assign(o, nw, S.swapUD ? swapVals(nw) : {}) }
        CS.setMany(o); render() }
      else if(act === 'pal'){ const o = { ...palVals(arg, lightOf(S.bg1)), pal: arg }; if(S.swapUD) Object.assign(o, swapVals(o)); CS.setMany(o); render() }
      else if(act === 'swap'){ const want = arg === '1'; if(!!S.swapUD !== want) CS.setMany({ ...swapVals(S), swapUD: want }); render() }
      else if(act === 'rnd'){ const pick = (L, cur) => { const R = L.filter(x => x[0] !== cur); return R[Math.floor(Math.random() * R.length)] };
        const [bid, , b] = pick(BGS, S.bgPreset), [pid] = pick(PALS, S.pal); CS.setMany({ ...b, bgPreset: bid, ...palVals(pid, lightOf(b.bg1)), pal: pid, swapUD: false }); render() }
      else if(act === 'tone'){ const t = store.get('alertTone', 'auto'); if(t === 'off') LC.toast('소리를 꺼 두었어요. 위에서 다른 소리를 고르면 들려요.', '', 3000); else if(!(+store.get('alertVol', 0.6))) LC.toast('소리 크기가 0이에요', '', 2500); else LC.chime(t === 'auto' ? 'up' : t, true) } });
    mb.querySelector('#csBub').onchange = e => { if(!F) return; F.cfg.bubbles = e.target.checked; store.set('flowCfg', F.cfg); const c = F.el && F.el.querySelector('[data-c=bubbles]'); if(c) c.checked = e.target.checked };
    mb.querySelector('#csMap').onchange = e => { if(!W) return; W.cfg.map = e.target.checked; store.set('whaleCfg', W.cfg); const c = W.el && W.el.querySelector('[data-c=map]'); if(c) c.checked = e.target.checked };
    /* 템플릿: 지금 설정을 이름 붙여 저장 · 불러오기 · 지우기 */
    mb.querySelector('#csTpl').onclick = e => { const r = e.currentTarget.getBoundingClientRect(), T = store.get('styleTpl', {}) || {}, names = Object.keys(T);
      const save = () => { const n = (prompt('템플릿 이름 (같은 이름이면 덮어써요)') || '').trim(); if(!n) return; const T2 = store.get('styleTpl', {}) || {}; T2[n] = { ...CS.user }; store.set('styleTpl', T2); LC.toast(`템플릿 "${n}"을 저장했어요`, 'ok', 2500) };
      const load = n => { const t = (store.get('styleTpl', {}) || {})[n]; if(!t) return; CS.user = { ...t }; store.set('chartStyle', CS.user); CS.applyAll(); render(); LC.toast(`템플릿 "${n}"을 불러왔어요`, 'ok', 2000) };
      /* 메뉴는 단추 위로 펼쳐요 (창 아래쪽이라 아래로 펴면 잘려요) */
      const up = items => { LC.ctxMenu(r.left, r.bottom, items); const m = document.querySelector('.ctxm'); if(m) m.style.top = Math.max(6, r.top - m.getBoundingClientRect().height - 6) + 'px' };
      const del = () => up(names.map(n => [`"${n}" 지우기`, () => { const T2 = store.get('styleTpl', {}) || {}; delete T2[n]; store.set('styleTpl', T2); LC.toast(`템플릿 "${n}"을 지웠어요`, '', 2000) }]));
      up([['지금 설정을 템플릿으로 저장…', save], ...(names.length ? ['-', ...names.map(n => [n, () => load(n), '불러오기']), '-', ['템플릿 지우기…', del]] : [])]) };
    mb.querySelector('#csReset').onclick = () => { CS.reset(); ['peekOn', 'alertTone', 'alertBig'].forEach(k => store.set(k, k === 'alertTone' ? 'auto' : true));
      const D = store.get('drawDef', {}) || {}; if(D.alert){ delete D.alert.color; store.set('drawDef', D) } render(); LC.toast('차트 설정을 처음 값으로 돌렸어요. 취소를 누르면 되돌아가요.', '', 3500) };
    mb.querySelector('#csCancel').onclick = close;
    mb.querySelector('#csOk').onclick = () => { ok = true; close() };
    setTimeout(() => qi.focus({ preventScroll: true }), 30);
  }, 'csdlg', () => { document.querySelectorAll('.cpop,.ctxm').forEach(x => x.remove()); if(ok) return;
    CS.user = JSON.parse(snap); store.set('chartStyle', CS.user);
    SKEYS.forEach(k => { const o = JSON.parse(snapS[k]); if(o === null){ try{ localStorage.removeItem('lc_' + k) }catch(e){} } else store.set(k, o) });
    if(LC.app && th0 && LC.app.theme !== th0) LC.app.setTheme(th0);
    const v = LC.app && LC.app.v; if(v && v === v0){ if(type0 && v.type !== type0){ v.setType(type0); const ts = byId('typeSel'); if(ts) ts.value = type0 } if(curMode() !== mode0) setMode(mode0) }
    CS.applyAll() });
};
})();
