/* 지표 고르기 창: 왼쪽은 목록(전체·켠 것·★·묶음), 오른쪽은 고른 지표나 묶음의 미리보기·설명·버튼.
   검색은 이름뿐 아니라 뜻으로도 찾아요 (예: 청산, 고래, 과매수) */
(() => {
const { esc, store } = LC;
const ORDER = ['내 지표','추세','모멘텀','변동성','거래량','주문 흐름','선물 데이터','ICT·스마트머니','단타','커뮤니티 인기','우호 전용'];
/* 전체 탭에 보일 분류: ORDER 순서 뒤에, 거기 없는 새 분류도 빠지지 않게 이어 붙여요 */
const catsOf = D => [...ORDER, ...new Set(Object.values(D).filter(d => !d.noPick && d.cat && !ORDER.includes(d.cat)).map(d => d.cat))];
/* 뜻으로 찾기: 낱말 → 지표 */
const TAGS = {
  청산:['OI','LSR','TOPLSR','FUND','TAKER'], 고래:['TOPLSR','CVD','DELTA','VP','OI'], 세력:['TOPLSR','CVD','OBV','CMF','VP'],
  과매수:['RSI','STOCH','STOCHRSI','CCI','WR','MFI','BBP'], 과매도:['RSI','STOCH','STOCHRSI','CCI','WR','MFI','BBP'],
  횡보:['CHOP','ADX','BBW','DC'], 박스:['DC','CHOP','VP','BBW'], 지지:['PIVOT','VP','VWAP','DC','ICHI'], 저항:['PIVOT','VP','VWAP','DC','ICHI'],
  매물:['VP','VPVR'], 돌파:['DC','BB','KC','ST','BBW'], 스퀴즈:['BBW','BB','KC'], 다이버전스:['RSI','MACD','OBV','CVD','MFI'],
  체결:['CVD','DELTA','TAKER'], 매수세:['CVD','DELTA','TAKER','OBV','CMF','MFI'], 매도세:['CVD','DELTA','TAKER','OBV','CMF','MFI'],
  펀딩:['FUND'], 미결제:['OI'], 롱숏:['LSR','TOPLSR'], 구름:['ICHI'], 파동:['EW'], 엘리어트:['EW'], 손절:['ATR','ST','PSAR','KC'],
  단타:['VWAP','MAS','RSI','DELTA','CVD'], 스윙:['ICHI','VWT','MACD','RIBBON'], 추세:['VWT','ST','ADX','RIBBON','MA','ICHI','PSAR'],
  반전:['PSAR','ST','RSI','STOCHRSI','EW'], 평균:['MA','MAS','RIBBON','VWAP'], 이평:['MA','MAS','RIBBON'], 거래량:['VOL','VOLMA','VP','OBV','CVD']
};
/* 보는 법 (오른쪽 설명 아래 한두 줄) */
const HELP = {
  VWT:'선 색이 초록이면 상승 추세, 빨강이면 하락 추세예요. 띠 밖으로 크게 벗어나면 과열, 색이 바뀌는 봉이 전환 신호예요.',
  ST:'선이 캔들 아래면 상승, 위면 하락이에요. 선을 종가로 뚫으면 방향이 바뀌고, 그 선을 손절 기준으로 많이 써요.',
  RSI:'70 위는 과매수, 30 아래는 과매도예요. 가격은 신고점인데 RSI는 낮아지면 힘이 빠지는 신호(다이버전스)예요.',
  MACD:'MACD선이 시그널선을 위로 뚫으면 상승, 아래로 뚫으면 하락 신호예요. 0선 위아래로 큰 추세를 봐요.',
  BB:'띠가 좁아지면 곧 크게 움직일 수 있어요. 띠 바깥 마감은 강한 움직임, 가운데선은 되돌림 목표로 써요.',
  ICHI:'가격이 구름 위면 상승, 아래면 하락 우위예요. 전환선이 기준선을 뚫는 지점과 구름 두께(지지 세기)를 봐요.',
  VWAP:'하루 평균 매수 단가예요. 가격이 위에 있으면 매수 쪽이 유리하고, 단타에서 지지·저항으로 자주 써요.',
  VP:'가로 막대가 긴 가격대는 거래가 많이 된 자리라 지지·저항이 되기 쉬워요. 노란 줄(POC)이 가장 많이 거래된 가격이에요.',
  VPVR:'보이는 구간 매물대: 차트를 옮기거나 확대하면 지금 화면에 보이는 봉만으로 다시 쌓아요. 오른쪽에 붙은 막대가 긴 가격대가 거래가 몰린 자리예요.',
  EW:'고점·저점을 이어 1~5파와 a·b·c 조정파를 자동으로 붙여요. 3파는 보통 가장 길고, 4파는 1파 고점 아래로 잘 안 내려와요.',
  OI:'가격과 같이 오르면 새 돈이 들어오는 추세, 가격은 오르는데 줄면 숏 청산(숏 스퀴즈)일 때가 많아요.',
  FUND:'양수가 크면 롱이 몰린 상태라 롱 청산이 나오기 쉬워요. 음수가 크면 반대로 숏이 몰린 상태예요.',
  LSR:'1보다 크면 롱 계정이 더 많아요. 개미 쏠림을 보는 지표라 극단값에서는 반대로 움직이는 경우가 많아요.',
  TOPLSR:'큰손(상위 트레이더)의 롱/숏 비율이에요. 전체 롱숏과 방향이 다르면 큰손 쪽을 더 무게 있게 봐요.',
  TAKER:'1보다 크면 시장가 매수가 더 많아요. 급등·급락 직전 쏠림을 잡을 때 써요.',
  CVD:'체결된 매수에서 매도를 뺀 누적값이에요. 가격은 그대로인데 CVD만 오르면 누가 받아 모으는 중일 수 있어요.',
  DELTA:'봉마다 시장가 매수−매도예요. 큰 막대가 나오는데 가격이 안 움직이면 반대편 벽(흡수)이 있는 거예요.',
  ADX:'25 이상이면 추세장, 20 아래면 횡보장이에요. +DI가 -DI보다 위면 상승 쪽이 세요.',
  ATR:'봉 하나가 평균 얼마나 움직이는지예요. 손절폭을 ATR 1.5~2배로 잡으면 잔흔들림에 덜 털려요.',
  STOCHRSI:'RSI를 한 번 더 0~100으로 편 거라 빠르게 반응해요. 80 위·20 아래에서 %K가 %D를 뚫는 지점을 봐요.',
  PSAR:'점이 캔들 아래면 상승, 위면 하락이에요. 점이 반대편으로 넘어가면 추세 전환이에요.',
  MAS:'이동평균선을 최대 8개까지 한 번에 넣어요. 짧은 선이 긴 선 위로 정배열이면 상승 추세예요.',
  VOL:'거래량이 평소보다 크게 터진 봉은 그 자리가 중요한 가격대가 되기 쉬워요.',
  CHOP:'61.8 위면 횡보, 38.2 아래면 추세장이에요. 추세 매매를 쉴지 판단할 때 써요.',
  PIVOT:'전날 고·저·종으로 만든 오늘의 지지·저항이에요. P 위면 상승 우위, R1·S1이 1차 목표예요.'
};
/* 기본 묶음: 처음부터 들어 있는 묶음 (지우거나 덮어쓸 수 없어요) */
const PRESETS = [
  { name:'기본 단타', desc:'단타에서 가장 많이 보는 조합이에요. 거래량, 하루 평균가, 이동평균, RSI.', inds:['VOL','VWAP','MAS','RSI'] },
  { name:'추세 따라가기', desc:'추세 방향과 세기를 같이 봐요. 방향은 VWT·슈퍼트렌드, 세기는 ADX, 타이밍은 MACD.', inds:['VWT','ST','ADX','MACD'] },
  { name:'선물 흐름', desc:'돈이 어디로 쏠리는지 봐요. 미결제약정, 펀딩, 롱숏, 시장가 쏠림, 체결 누적. 선물 차트에서 써요.', inds:['VOL','OI','FUND','LSR','TAKER'] },
  { name:'지지·저항', desc:'가격이 멈출 만한 자리를 한눈에 봐요. 매물대, 피벗, 하루 평균가, 돈치안 채널.', inds:['VP','PIVOT','VWAP','DC'] },
  { name:'변동성·돌파', desc:'조용하다가 터지는 순간을 잡아요. 볼린저·켈트너 띠와 밴드 폭, ATR.', inds:['BB','KC','BBW','ATR'] },
  { name:'체결 흐름', desc:'실제로 누가 사고파는지 봐요. 봉별 델타와 누적 CVD, 거래량.', inds:['VOL','DELTA','CVD'] }
].map(p => ({ ...p, builtin:true, inds:p.inds.map(key => ({ key })) }));
const ICON = { pen:'<svg viewBox="0 0 16 16"><path d="M1.5 11.5l3-6 2.5 4 3-7 2 4"/><path d="M10 12l1.8 1.8L15 10"/></svg>', over:'<svg viewBox="0 0 16 16"><path d="M1.5 12l4-5 3 3 6-7"/></svg>', pane:'<svg viewBox="0 0 16 16"><rect x="1.5" y="2.5" width="13" height="11" rx="1.5"/><path d="M1.5 9.5h13"/></svg>', set:'<svg viewBox="0 0 16 16"><rect x="1.5" y="2.5" width="13" height="4" rx="1"/><rect x="1.5" y="9.5" width="13" height="4" rx="1"/></svg>' };

/* 미리보기: 지금 차트 봉 120개에 지표를 그려요 (선·막대만) */
function preview(cv, v, keys){
  const D = LC.IND.DEFS, dpr = window.devicePixelRatio || 1, W = cv.clientWidth || 400, H = cv.clientHeight || 150;
  cv.width = W * dpr; cv.height = H * dpr; const g = cv.getContext('2d'); g.scale(dpr, dpr); g.clearRect(0, 0, W, H);
  const all = v.shown || [], c = all.slice(-120); if(c.length < 20){ g.fillStyle = '#888'; g.font = '12px sans-serif'; g.fillText('차트를 불러오면 미리보기가 보여요', 12, H/2); return }
  const t0 = c[0].time, n = c.length, bw = W / n, xi = i => i * bw + bw/2;
  const res = keys.map(k => { const d = D[k]; if(!d || d.async) return null; try{ return { d, r: d.calc(all, { ...d.params }, { opts:{} }) } }catch(e){ return null } }).filter(Boolean);
  const pane = res.find(x => !x.d.overlay), top = pane ? H * .64 : H, cs = getComputedStyle(document.documentElement);
  const upC = (cs.getPropertyValue('--up') || '#2ebd85').trim(), dnC = (cs.getPropertyValue('--down') || '#f0616d').trim();
  /* 가격 범위: 봉 + 차트 위 지표 선 */
  let lo = Infinity, hi = -Infinity; c.forEach(b => { lo = Math.min(lo, b.low); hi = Math.max(hi, b.high) });
  const inWin = arr => (arr || []).filter(p => p.time >= t0 && p.value != null && isFinite(p.value));
  res.filter(x => x.d.overlay).forEach(x => x.d.series.forEach(s => { if(s.type !== 'line') return; inWin(x.r[s.key]).forEach(p => { if(p.value > lo - (hi-lo) && p.value < hi + (hi-lo)){ lo = Math.min(lo, p.value); hi = Math.max(hi, p.value) } }) }));
  const pad = (hi - lo) * .06 || 1, y = p => 6 + (top - 12) * (1 - (p - lo + pad) / (hi - lo + 2*pad));
  const idx = new Map(c.map((b, i) => [b.time, i]));
  /* 봉 */
  c.forEach((b, i) => { const up = b.close >= b.open; g.strokeStyle = g.fillStyle = up ? upC : dnC; g.globalAlpha = .55;
    g.beginPath(); g.moveTo(xi(i), y(b.high)); g.lineTo(xi(i), y(b.low)); g.lineWidth = 1; g.stroke();
    const a = y(Math.max(b.open, b.close)), z = y(Math.min(b.open, b.close)); g.fillRect(xi(i) - bw*.32, a, Math.max(1, bw*.64), Math.max(1, z - a)) });
  g.globalAlpha = 1;
  const line = (arr, col, yf, w) => { g.lineWidth = w || 1.6; let prev = null;
    arr.forEach(p => { const i = idx.get(p.time); if(i == null) { prev = null; return } const X = xi(i), Y = yf(p.value);
      if(prev){ g.strokeStyle = p.color || col; g.beginPath(); g.moveTo(prev[0], prev[1]); g.lineTo(X, Y); g.stroke() } prev = [X, Y] }) };
  /* 상자·선·화살표로 그리는 지표 (ICT, 신호 지표) */
  res.filter(x => x.d.overlay && x.r._sh).forEach(x => { const S = x.r._sh, col = k => k === 'u' ? upC : k === 'd' ? dnC : k === 'n' ? '#8d95a5' : k, X = t => t == null ? W : idx.has(t) ? xi(idx.get(t)) : t < t0 ? 0 : null;
    (S.boxes || []).forEach(b => { const x1 = X(b.t1), x2 = X(b.t2); if(x1 == null || x2 == null || x2 <= 0) return; g.globalAlpha = Math.min(.3, (b.a ?? .14) * 1.4); g.fillStyle = col(b.col); g.fillRect(x1, y(b.hi), Math.max(2, x2 - x1), y(b.lo) - y(b.hi)) });
    g.globalAlpha = .85; g.lineWidth = 1; (S.lines || []).forEach(l => { const x1 = X(l.t1), x2 = X(l.t2); if(x1 == null || x2 == null || x2 <= 0) return; g.strokeStyle = col(l.col); g.setLineDash(l.dash ? [3, 3] : []); g.beginPath(); g.moveTo(x1, y(l.p)); g.lineTo(x2, y(l.p)); g.stroke() }); g.setLineDash([]);
    g.globalAlpha = 1; (S.marks || []).forEach(m => { if(!idx.has(m.time)) return; const x = xi(idx.get(m.time)), up = m.d > 0, yy = y(m.price) + (up ? 5 : -5); g.fillStyle = up ? upC : dnC; g.beginPath(); g.moveTo(x, yy); g.lineTo(x - 4, yy + (up ? 6 : -6)); g.lineTo(x + 4, yy + (up ? 6 : -6)); g.closePath(); g.fill() }) });
  g.globalAlpha = 1;
  res.forEach(x => { const { d, r } = x; const cols = d.colors || [];
    d.series.forEach((s, k) => { if(s.hide) return; const arr = inWin(r[s.key]); if(!arr.length) return; const col = cols[k] || cols[0] || '#f0b90b';
      if(d.overlay){
        if(s.type === 'line' || s.type === 'area') line(arr, col, y, s.w || 1.6);
        else if(s.type === 'hist'){ const m = Math.max(...arr.map(p => Math.abs(p.value))) || 1; arr.forEach(p => { const i = idx.get(p.time); if(i == null) return; const h = Math.abs(p.value) / m * top * .2; g.fillStyle = p.color || col; g.fillRect(xi(i) - bw*.35, top - h, Math.max(1, bw*.7), h) }) }
      } else if(x === pane){
        const vals = res.length && arr.map(p => p.value), mn = Math.min(...vals, ...(d.levels || [])), mx = Math.max(...vals, ...(d.levels || [])), py = val => top + 6 + (H - top - 10) * (1 - (val - mn) / ((mx - mn) || 1));
        if(k === 0){ g.strokeStyle = 'rgba(127,127,127,.25)'; g.beginPath(); g.moveTo(0, top + 1); g.lineTo(W, top + 1); g.stroke();
          (d.levels || []).forEach(L => { g.setLineDash([3, 3]); g.strokeStyle = 'rgba(127,127,127,.35)'; g.beginPath(); g.moveTo(0, py(L)); g.lineTo(W, py(L)); g.stroke(); g.setLineDash([]) }) }
        if(s.type === 'hist'){ const z = py(Math.max(mn, Math.min(mx, 0))); arr.forEach(p => { const i = idx.get(p.time); if(i == null) return; g.fillStyle = p.color || col; const Y = py(p.value); g.fillRect(xi(i) - bw*.35, Math.min(Y, z), Math.max(1, bw*.7), Math.max(1, Math.abs(z - Y))) }) }
        else line(arr, col, py, 1.4);
      } }) });
}

function open(app){
  const v = app.v; if(!v) return;
  const D = LC.IND.DEFS;
  let tab = store.get('indTab', '전체'); if(!['전체','켠 것','★','묶음'].includes(tab)) tab = '전체';
  let favs = store.get('indFav', []), selKey = store.get('indSel', 'RSI'), selSet = null, selTool = null, sel = 0, rows = [], showAllSets = false;
  const sets = () => [...PRESETS, ...store.get('indSets', []).map((s, i) => ({ ...s, ui:i }))];
  const count = k => v.inds.filter(i => i.key === k).length;
  const TL = LC.waveChk ? [LC.waveChk.PICK] : [];   /* 켜고 끄는 지표가 아니라 차트에 점을 찍어 쓰는 도구 (파동 검산기) */
  const html = `<div class="ixn"><div class="ixn-l">
      <div class="ixn-q"><svg viewBox="0 0 16 16"><circle cx="7" cy="7" r="4.8"/><path d="M10.6 10.6L14 14"/></svg><input id="ixQ" placeholder="이름이나 뜻으로 찾기 · 예: 청산, 고래, 과매수" autocomplete="off"></div>
      <div class="ixn-tabs" id="ixT"></div><div class="ixn-list" id="ixL"></div></div>
    <div class="ixn-r" id="ixR"></div></div>
    <div class="ixn-foot"><span class="dim">↑↓로 고르고 Enter로 넣어요 · 범례에서 이름을 두 번 누르면 설정</span><span id="ixU"></span></div>`;
  LC.modal('지표', html, (mb, close) => {
    const q = mb.querySelector('#ixQ'), L = mb.querySelector('#ixL'), R = mb.querySelector('#ixR'), T = mb.querySelector('#ixT'), U = mb.querySelector('#ixU');
    /* 휴대폰: 아래 설명 칸은 접어 두고(자세히를 누르면 펴져요) 목록을 길게 보여요. 전체 탭 맨 위 묶음도 한 줄로 줄여요 */
    const narrow = matchMedia('(max-width:700px)').matches, X = mb.querySelector('.ixn'); let rc = narrow && store.get('ixRc', true); X.classList.toggle('rc', rc);
    const tg = () => narrow ? `<button class="ixr-tg" data-x="rc">${rc ? '자세히 ▴' : '접기 ▾'}</button>` : '';
    R.addEventListener('click', e => { if(!e.target.closest('[data-x=rc]')) return; rc = !rc; store.set('ixRc', rc); X.classList.toggle('rc', rc); detail() });
    const snap = () => v.inds.map(i => ({ key:i.key, params:{...i.params}, color:i.color, hidden:!!i.hidden, style:JSON.parse(JSON.stringify(i.style)) }));
    const apply = (s, replace) => { if(replace){ [...v.inds].forEach(i => i.series.forEach(se => v.chart.removeSeries(se))); v.inds = [] }
      s.inds.forEach(x => { const d = D[x.key]; if(!d) return; if(d.futuresOnly && v.market !== 'futures') return; v.addInd(x.key, x.params, x.color, x.hidden, true, x.style) });
      v.layoutPanes(); v.inds.forEach(i => { v.computeInd(i, true); if(i.def.async) v.fetchAsync(i) }); v.renderLegendInds(); app.save() };
    const remember = () => { app._indUndo = { inds:snap(), t:Date.now(), v } };
    app.indUndo = () => { const u = app._indUndo; if(!u || u.v !== v) return false; app._indUndo = null; apply(u, true); LC.toast('지표를 되돌렸어요', 'ok'); if(mb.isConnected) draw(); return true };
    const toggleKey = k => { const d = D[k]; remember();
      if(count(k)){ v.inds.filter(i => i.key === k).forEach(i => v.removeInd(i)); LC.toast(`${d.label} 껐어요`) }
      else { if(d.futuresOnly && v.market !== 'futures') return LC.toast('선물 차트에서만 쓸 수 있는 지표예요'); v.addInd(k); LC.toast(`${d.label} 넣었어요`) } draw() };
    const addKey = k => { const d = D[k]; if(d.futuresOnly && v.market !== 'futures') return LC.toast('선물 차트에서만 쓸 수 있는 지표예요'); remember(); v.addInd(k); LC.toast(`${d.label} 넣었어요`); draw() };
    const match = (k, words) => { const d = D[k], hay = (d.label + ' ' + k + ' ' + (d.desc || '') + ' ' + (d.cat || '')).toLowerCase();
      return words.every(w => hay.includes(w) || Object.keys(TAGS).some(t => (t.includes(w) || w.includes(t)) && TAGS[t].includes(k))) };
    const row = (k, i) => { const d = D[k], n = count(k);
      return `<div class="ixn-row ${i === sel ? 'on' : ''}" data-i="${i}" data-k="${k}"><i class="ixn-ic">${d.overlay ? ICON.over : ICON.pane}</i><b>${esc(d.label)}</b>
        ${d.futuresOnly ? '<span class="ixn-b">선물</span>' : ''}${d.cat === '우호 전용' ? '<span class="ixn-b acc">우호</span>' : ''}${n > 1 ? `<span class="ixn-b acc">${n}개</span>` : ''}
        <span class="sp"></span><button class="ixn-fav ${favs.includes(k) ? 'on' : ''}" data-fav="${k}" title="즐겨찾기">★</button><button class="ixn-sw ${n ? 'on' : ''}" data-sw="${k}" title="${n ? '끄기' : '켜기'}"><i></i></button></div>` };
    const toolRow = (t, i) => `<div class="ixn-row" data-i="${i}" data-tool="${t.k}"><i class="ixn-ic">${ICON.pen}</i><b>${esc(t.label)}</b><span class="sp"></span><button class="btn sm" data-tl="go">점 찍기</button></div>`;
    const startTool = t => { close(); app.setTool(t.k) };
    const setRow = (s, i) => { const on = s.inds.length && s.inds.every(x => count(x.key));
      return `<div class="ixn-row set ${i === sel ? 'on' : ''}" data-i="${i}" data-set="${esc(s.name)}"><i class="ixn-ic">${ICON.set}</i><b>${esc(s.name)}</b>${s.builtin ? '' : '<span class="ixn-b">내 묶음</span>'}${on ? '<span class="ixn-b acc">켜짐</span>' : ''}<span class="sp"></span><span class="dim">지표 ${s.inds.length}개</span></div>` };
    const draw = () => {
      favs = store.get('indFav', []);
      const S = sets();
      T.innerHTML = [['전체', ''], ['켠 것', v.inds.length], ['★', favs.length], ['묶음', S.length]].map(([t, n]) => `<button data-t="${t}" class="${t === tab ? 'on' : ''}">${t}${n !== '' ? ` <small>${n}</small>` : ''}</button>`).join('');
      const words = q.value.trim().toLowerCase().split(/\s+/).filter(Boolean); rows = []; let h = '';
      const sec = (title, right) => `<div class="ixn-sec"><span>${title}</span>${right ? `<span>${right}</span>` : ''}</div>`;
      if(words.length){
        const ks = Object.keys(D).filter(k => !D[k].noPick && match(k, words)), ss = S.filter(s => words.every(w => (s.name + ' ' + (s.desc || '')).toLowerCase().includes(w)));
        if(ss.length){ h += sec('묶음'); ss.forEach(s => { h += setRow(s, rows.length); rows.push({ set:s }) }) }
        const ts = TL.filter(t => words.every(w => `${t.label} ${t.cat} ${t.desc} ${t.tags}`.toLowerCase().includes(w))); if(ts.length){ h += sec('도구'); ts.forEach(t => { h += toolRow(t, rows.length); rows.push({ tool:t }) }) }
        if(ks.length){ h += sec('지표', ks.length + '개'); ks.forEach(k => { h += row(k, rows.length); rows.push({ k }) }) }
        if(!rows.length) h = `<div class="empty">"${esc(q.value)}"에 맞는 지표가 없어요</div>`;
      } else if(tab === '켠 것'){
        h = v.inds.length ? sec('지금 차트', `${v.inds.length}개`) + v.inds.map((ind, i) => { rows.push({ k:ind.key, ind });
          return `<div class="ixn-row cur ${i === sel ? 'on' : ''}" data-i="${i}" data-id="${ind.id}"><span class="dotc" style="background:${LC.color.parseColor(ind.color || '#888888').hex}"></span><b>${esc(ind.def.title ? ind.def.title(ind.params) : ind.def.label)}</b><span class="dim">${esc(ind.def.cat || '')}</span><span class="sp"></span>
            <span class="ix-act"><button data-a="eye" title="보이기/숨기기">${ind.hidden ? '◌' : '◉'}</button><button data-a="set" title="설정">⚙</button><button data-a="del" title="지우기">✕</button></span></div>` }).join('')
          + `<button class="ixn-more" data-x="clear">지표 모두 끄기</button>` : '<div class="empty">아직 켠 지표가 없어요. 전체나 묶음에서 골라 보세요</div>';
      } else if(tab === '★'){
        h = favs.length ? sec('즐겨찾기', `${favs.length}개`) + favs.filter(k => D[k] && !D[k].noPick).map(k => { const s = row(k, rows.length); rows.push({ k }); return s }).join('') : '<div class="empty">지표 옆 ★를 누르면 여기 모여요</div>';
      } else if(tab === '묶음'){
        h = `<div class="ixs-new"><input class="inp" id="ixsName" placeholder="지금 지표를 묶음으로 저장 · 이름" maxlength="30"><button class="btn pri sm" id="ixsSave" ${v.inds.length ? '' : 'disabled'}>저장</button></div>`;
        h += sec('기본 묶음', '한 번에 켜기'); S.filter(s => s.builtin).forEach(s => { h += setRow(s, rows.length); rows.push({ set:s }) });
        const mine = S.filter(s => !s.builtin); h += sec('내 묶음', mine.length + '개');
        h += mine.length ? mine.map(s => { const r = setRow(s, rows.length); rows.push({ set:s }); return r }).join('') : '<div class="empty sm">지표를 켠 뒤 위에서 이름을 붙여 저장하세요</div>';
      } else {
        const show = showAllSets ? S : S.slice(0, narrow ? 0 : 4);
        /* 내 지표가 맨 위 (최근에 넣은 것부터), 그다음 묶음, 그다음 나머지 분류 */
        const catSec = cat => { const ks = Object.keys(D).filter(k => D[k].cat === cat && !D[k].noPick); if(!ks.length) return; if(cat === '내 지표') ks.reverse(); const ts = TL.filter(t => t.cat === cat); h += sec(cat, ks.length + ts.length); ts.forEach(t => { h += toolRow(t, rows.length); rows.push({ tool:t }) });
          ks.forEach(k => { h += row(k, rows.length); rows.push({ k }) }) };
        catSec('내 지표');
        if(show.length) h += sec('묶음', '한 번에 켜기'); show.forEach(s => { h += setRow(s, rows.length); rows.push({ set:s }) });
        if(S.length > show.length && !showAllSets) h += `<button class="ixn-more" data-x="sets">묶음 ${S.length}개 ${narrow ? '보기' : '모두 보기'} ›</button>`;
        catsOf(D).filter(c => c !== '내 지표').forEach(catSec);
      }
      /* 오른쪽에 보이는 지표·묶음과 왼쪽 강조 줄을 맞춰요 */
      const at = rows.findIndex(r => selTool ? r.tool === selTool : selSet != null ? r.set && r.set.name === selSet : selKey && r.k === selKey);
      if(!words.length && at >= 0) sel = at; sel = Math.max(0, Math.min(sel, rows.length - 1));
      const cur = rows[sel]; if(cur && (words.length || !selSet && !selKey && !selTool)) { selTool = null; if(cur.tool){ selTool = cur.tool; selKey = selSet = null } else if(cur.set){ selSet = cur.set.name; selKey = null } else { selKey = cur.k; selSet = null } }
      L.innerHTML = h.replace(/(class="ixn-row[^"]*?) on"/g, '$1"').replace(new RegExp(`(class="ixn-row[^"]*)" data-i="${sel}"`), '$1 on" data-i="' + sel + '"');
      detail(); U.innerHTML = app._indUndo && app._indUndo.v === v ? '<button class="btn sm" data-x="undo">↶ 방금 바꾼 것 되돌리기 <small class="dim">Ctrl+Z</small></button>' : '';
    };
    const detail = () => {
      const S = sets(), s = selSet != null ? S.find(x => x.name === selSet) : null;
      if(selTool){ const t = selTool; R.innerHTML = `${tg()}<h3>${esc(t.label)}</h3><div class="ixp-meta">${ICON.pen} 차트에 찍는 도구 · ${esc(t.cat)} · 🔔 알림 지원</div><p class="ixp-desc">${esc(t.desc)}</p><div class="ixp-help"><b>쓰는 법</b>${esc(t.how)}</div>
          <div class="sp"></div><div class="ixp-btns"><button class="btn pri" data-tl="go">차트에 점 찍기 시작</button></div>`; return }
      if(s){ const ks = s.inds.map(x => x.key).filter(k => D[k]), pn = ks.filter(k => !D[k].overlay).length, off = v.inds.filter(i => !ks.includes(i.key)), fut = ks.filter(k => D[k].futuresOnly);
        R.innerHTML = `${tg()}<div class="ixp-cv"><canvas></canvas><span>켜면 이렇게 보여요</span></div>
          <h3>${esc(s.name)}</h3><div class="ixp-meta">${ICON.set} 지표 ${ks.length}개${pn ? ` · 아래 칸 ${pn}개` : ''}${s.builtin ? '' : ' · 내 묶음'}</div>
          ${s.desc ? `<p class="ixp-desc">${esc(s.desc)}</p>` : ''}
          <div class="ixp-lbl">들어가는 지표 · 밝은 건 이미 켜져 있어요</div>
          <div class="ixp-chips">${ks.map(k => `<button class="ixp-chip ${count(k) ? 'on' : ''}" data-go="${k}">${D[k].overlay ? ICON.over : ICON.pane}${esc(D[k].label)}</button>`).join('')}</div>
          ${fut.length && v.market !== 'futures' ? `<p class="ixp-note">선물 전용(${fut.map(k => esc(D[k].label)).join(', ')})은 현물 차트에서 빠져요</p>` : ''}
          <div class="sp"></div>
          ${off.length ? `<p class="ixp-note">바꾸면 지금 켠 ${off.slice(0, 3).map(i => esc(i.def.label)).join(', ')}${off.length > 3 ? ` 외 ${off.length - 3}개` : ''}은(는) 꺼져요 · Ctrl+Z로 한 번에 되돌려요</p>` : ''}
          <div class="ixp-btns"><button class="btn pri" data-sa="load">이 묶음으로 바꾸기</button><button class="btn" data-sa="add">지금 지표에 더하기</button>
          ${s.builtin ? '' : `<button class="btn" data-sa="over" title="지금 켠 지표로 이 묶음을 덮어써요">덮어쓰기</button><button class="btn" data-sa="del" title="묶음 지우기">✕</button>`}</div>`;
        preview(R.querySelector('canvas'), v, ks); return }
      const k = selKey && D[selKey] ? selKey : 'RSI', d = D[k], n = count(k), ps = Object.entries(d.params || {}).filter(([, x]) => typeof x !== 'object').slice(0, 5);
      R.innerHTML = `${tg()}<div class="ixp-cv"><canvas></canvas><span>${d.async ? '실시간 자료라 켜면 바로 받아와요' : '켜면 이렇게 보여요'}</span></div>
        <h3>${esc(d.label)}</h3><div class="ixp-meta">${d.overlay ? ICON.over + ' 차트 위' : ICON.pane + ' 아래 칸'} · ${esc(d.cat || '')}${d.futuresOnly ? ' · 선물 전용' : ''}${d.alert ? ' · 🔔 알림 지원' : ''}</div>
        <p class="ixp-desc">${esc(d.desc || '')}</p>${HELP[k] || (LC.IND.GUIDE[k] || {}).sig ? `<div class="ixp-help"><b>보는 법</b>${esc(HELP[k] || LC.IND.GUIDE[k].sig)}</div>` : ''}${(LC.IND.GUIDE[k] || {}).tf ? `<div class="ixp-guide"><b>맞는 분봉</b>${esc(LC.IND.GUIDE[k].tf)}</div>` : ''}<div class="ixp-how"><button class="btn" data-ia="how">색 뜻과 신호 자세히 보기</button></div>
        ${ps.length ? `<div class="ixp-lbl">기본값 · 넣은 뒤 ⚙에서 바꿔요</div><div class="ixp-par">${ps.map(([p, x]) => `<span>${esc((d.labels && d.labels[p]) || LC.IND.PARAM_LABEL[p] || p)} <b>${esc(String(x))}</b></span>`).join('')}</div>` : ''}
        <div class="sp"></div>
        <div class="ixp-btns"><button class="btn pri" data-ia="add">${n ? '하나 더 넣기' : '차트에 넣기'}</button>${n ? `<button class="btn" data-ia="set">⚙ 설정</button><button class="btn" data-ia="off">끄기${n > 1 ? ` (${n}개)` : ''}</button>` : ''}
          <button class="btn ixp-fav ${favs.includes(k) ? 'on' : ''}" data-fav="${k}">★ ${favs.includes(k) ? '즐겨찾기됨' : '즐겨찾기'}</button></div>`;
      if(d.async){ const cv = R.querySelector('canvas'); preview(cv, v, []) } else preview(R.querySelector('canvas'), v, [k]);
    };
    const pick = i => { sel = i; const r = rows[i]; if(!r) return; selTool = r.tool || null; if(r.tool){ selKey = selSet = null } else if(r.set){ selSet = r.set.name; selKey = null } else { selKey = r.k; selSet = null; store.set('indSel', r.k) }
      L.querySelectorAll('.ixn-row').forEach(e => e.classList.toggle('on', +e.dataset.i === i)); detail() };
    T.onclick = e => { const b = e.target.closest('[data-t]'); if(!b) return; tab = b.dataset.t; store.set('indTab', tab); q.value = ''; sel = 0; selKey = selSet = selTool = null; showAllSets = false; draw() };
    q.oninput = () => { sel = 0; selKey = selSet = selTool = null; draw() };
    q.onkeydown = e => {
      if(e.key === 'ArrowDown' || e.key === 'ArrowUp'){ pick(Math.max(0, Math.min(rows.length - 1, sel + (e.key === 'ArrowDown' ? 1 : -1)))); L.querySelector('.ixn-row.on')?.scrollIntoView({ block:'nearest' }); e.preventDefault() }
      else if(e.key === 'Enter' && rows[sel]){ const r = rows[sel]; if(r.tool) startTool(r.tool); else if(r.set){ remember(); apply(r.set, true); LC.toast(`"${r.set.name}"(으)로 바꿨어요`, 'ok'); draw() } else addKey(r.k) }
      else if((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !q.value && app.indUndo()) e.preventDefault() };
    mb.addEventListener('keydown', e => { if(e.target !== q && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && app.indUndo()) e.preventDefault() });
    L.onclick = e => {
      const tl = e.target.closest('[data-tl]'); if(tl) return startTool(TL.find(t => t.k === tl.closest('[data-tool]').dataset.tool));
      const x = e.target.closest('[data-x]'); if(x){ if(x.dataset.x === 'sets'){ if(narrow){ tab = '묶음'; store.set('indTab', tab); sel = 0; selKey = selSet = null } else showAllSets = true; draw() } else if(x.dataset.x === 'clear'){ remember(); apply({ inds:[] }, true); LC.toast('지표를 모두 껐어요 · Ctrl+Z로 되돌려요'); draw() } return }
      if(e.target.id === 'ixsSave'){ const nm = (L.querySelector('#ixsName').value || '').trim() || `묶음 ${store.get('indSets', []).length + 1}`, ss = store.get('indSets', []);
        if(PRESETS.some(p => p.name === nm)) return LC.toast('기본 묶음과 같은 이름은 쓸 수 없어요');
        const i = ss.findIndex(s => s.name === nm), item = { name:nm, inds:snap(), t:Date.now() }; if(i >= 0) ss[i] = item; else ss.push(item); store.set('indSets', ss); LC.toast(`"${nm}" 저장했어요`, 'ok'); selSet = nm; selKey = null; draw(); return }
      const f = e.target.closest('[data-fav]'); if(f){ const k = f.dataset.fav; favs = favs.includes(k) ? favs.filter(y => y !== k) : [...favs, k]; store.set('indFav', favs); draw(); return }
      const sw = e.target.closest('[data-sw]'); if(sw){ toggleKey(sw.dataset.sw); return }
      const cur = e.target.closest('.ixn-row.cur'), a = e.target.closest('[data-a]'); if(cur && a){ const ind = v.inds.find(i => i.id === cur.dataset.id); if(!ind) return;
        if(a.dataset.a === 'set') return v.editInd(ind); if(a.dataset.a === 'del'){ remember(); v.removeInd(ind) } else v.onLegendClick({ target:v.q(`.lgr[data-id="${ind.id}"] [data-a="eye"]`) }); draw(); return }
      const r = e.target.closest('.ixn-row'); if(r) pick(+r.dataset.i) };
    L.ondblclick = e => { if(e.target.closest('.ixn-row[data-tool]') && selTool) return startTool(selTool); const r = e.target.closest('.ixn-row[data-k]'); if(r && !e.target.closest('button')) addKey(r.dataset.k) };
    R.onclick = e => {
      if(selTool && e.target.closest('[data-tl=go]')) return startTool(selTool);
      const go = e.target.closest('[data-go]'); if(go){ selKey = go.dataset.go; selSet = null; detail(); return }
      const f = e.target.closest('[data-fav]'); if(f){ const k = f.dataset.fav; favs = favs.includes(k) ? favs.filter(y => y !== k) : [...favs, k]; store.set('indFav', favs); draw(); return }
      const ia = e.target.closest('[data-ia]'); if(ia){ const k = selKey && D[selKey] ? selKey : 'RSI'; if(ia.dataset.ia === 'how') return LC.indGuide(k, v.inds.find(i => i.key === k)); if(ia.dataset.ia === 'add') addKey(k);
        else if(ia.dataset.ia === 'set'){ const ind = v.inds.find(i => i.key === k); if(ind) v.editInd(ind) } else if(ia.dataset.ia === 'off') toggleKey(k); return }
      const sa = e.target.closest('[data-sa]'); if(!sa) return; const s = sets().find(x => x.name === selSet); if(!s) return;
      if(sa.dataset.sa === 'load'){ remember(); apply(s, true); LC.toast(`"${s.name}"(으)로 바꿨어요 · Ctrl+Z로 되돌려요`, 'ok') }
      else if(sa.dataset.sa === 'add'){ remember(); apply(s, false); LC.toast(`"${s.name}" 더했어요`, 'ok') }
      else if(!s.builtin){ const ss = store.get('indSets', []);
        if(sa.dataset.sa === 'over'){ ss[s.ui] = { ...ss[s.ui], inds:snap(), t:Date.now() }; LC.toast(`"${s.name}"를 지금 지표로 바꿨어요`, 'ok') }
        else if(sa.dataset.sa === 'del'){ ss.splice(s.ui, 1); selSet = null; LC.toast(`"${s.name}" 지웠어요`) } store.set('indSets', ss) }
      draw() };
    U.onclick = e => { if(e.target.closest('[data-x=undo]')) app.indUndo() };
    if(tab === '켠 것' && !v.inds.length) tab = '전체';
    draw(); if(!narrow) q.focus();   /* 휴대폰에서는 자판이 바로 올라와 목록을 가리지 않게 */
  }, true);
}
LC.indPick = { open, PRESETS, TAGS, HELP };
})();
