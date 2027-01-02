/* 위젯 메뉴: 하이퍼리퀴드 고래 청산 차트·포지션 맵, 시장 자료 바로가기 */
(() => {
const { esc } = LC;
const toCoin = sym => { const b = sym.replace(/USDT$/, ''); return /^1000/.test(b) ? 'k' + b.slice(4) : b };
const I = p => `<svg viewBox="0 0 24 24">${p}</svg>`;
const ITEMS = [
  ['brief', '브리핑', '최근 12시간 움직임·급등락·펀딩 쏠림·호가 벽·오늘 경제 일정', I('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4 12H2M22 12h-2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5"/>')],
  ['norm', '평소와 다른 점', '거래량·펀딩·미결제약정·롱숏을 최근 30일과 견줘요', I('<path d="M3 12h18"/><path d="M6 8v8M18 8v8"/><circle cx="14" cy="12" r="2.2"/>')],
  ['sim', '비슷한 상황 찾기', '지금 48시간과 닮은 과거, 그 뒤 1일·3일', I('<path d="M3 15l4-5 3 3 4-6"/><path d="M14 7l3 4 4-3" stroke-dasharray="2 2"/>')],
  ['drill', '가리고 연습하기', '코인과 날짜를 가린 지난 신호에서 롱·숏·패스 고르고 채점', I('<path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z"/><path d="M4 20L20 4"/>')],
  ['scout', '스카우트 (차트 자막)', '캔들 모양·패턴·돌파·스윕·거래량·다이버전스·호가 벽 이름표를 한 곳에서 켜고 끄기', I('<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5M8 11h6M11 8v6"/>')],
  ['clock', '마감 시계', '봉 마감·펀딩·미국장·옵션 만기·경제 발표까지 남은 시간, 미리 알림', I('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2.5h6"/>')],
  ['radar', '레이더', '거래대금 큰 선물 40개 비교 · 이상 징후 · 방향 점수', I('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/><path d="M12 12l6-6"/>')],
  '-',
  ['liq', '청산 차트', '하이퍼리퀴드 고래들의 청산 가격이 어디에 몰려 있는지', I('<path d="M4 20V10M9 20V4M14 20v-8M19 20v-5"/>')],
  ['pos', '포지션 맵', '하이퍼리퀴드 고래들이 어디서 얼마나 크게 들어갔는지', I('<circle cx="7" cy="14" r="3"/><circle cx="15" cy="8" r="4"/><circle cx="17" cy="17" r="2"/>')],
  ['coins', '고래 쏠림', '코인별 고래 롱·숏 금액과 쏠림', I('<path d="M4 7h10M4 12h16M4 17h7"/>')],
  '-',
  ['of:prem', '코인베이스 프리미엄', '미국 거래소 현물이 바이낸스보다 얼마나 비싼지 (BTC·ETH·SOL)', I('<path d="M4 16l5-5 4 3 7-8"/><path d="M4 20h16" stroke-dasharray="2 2"/>')],
  ['of:basis', '현물 대 선물', '베이시스 · 거래대금 비율 · 시장가 매수 비중 · 누적 매수−매도', I('<path d="M4 18V9M9 18V5M15 18v-6M20 18v-9"/>')],
  ['of:gex', '옵션 감마', '행사가별 감마 노출 · 감마 0 · 콜/풋 벽 · 맥스 페인', I('<path d="M3 12h18"/><path d="M6 12V7M9 12V4M12 12V8M15 12v5M18 12v7"/>')],
  ['of:info', '코인 정보', '설명 · 시가총액 · FDV · 유통량 · 링크', I('<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.1"/>')],
  '-',
  ['m:heat', '히트맵', '거래대금 크기로 본 코인별 등락·펀딩', I('<rect x="3" y="3" width="10" height="10"/><rect x="15" y="3" width="6" height="6"/><rect x="15" y="11" width="6" height="10"/><rect x="3" y="15" width="10" height="6"/>')],
  ['m:rsi', 'RSI 히트맵', '거래대금 상위 60개 코인의 RSI 한눈에 · 과매수·과매도', I('<circle cx="6" cy="8" r="1.6"/><circle cx="11" cy="15" r="1.6"/><circle cx="16" cy="6" r="1.6"/><circle cx="19" cy="17" r="1.6"/><path d="M3 4h18M3 20h18" stroke-dasharray="2 2"/>')],
  ['m:flow', '펀딩·OI 흐름', '미결제약정 변화와 롱/숏 비율', I('<path d="M3 17l5-5 4 3 8-8"/>')],
  ['m:kimp', '김치 프리미엄', '업비트·빗썸과 바이낸스 가격 차이', I('<path d="M12 3v18M5 8h14M7 16h10"/>')],
  ['m:temp', '시장 온도·공포 탐욕', '지금 BTC가 평소보다 얼마나 뜨거운지', I('<path d="M12 3v11"/><circle cx="12" cy="17" r="3"/>')],
  ['m:oish', '알트 미결제 비중', 'BTC · ETH · 알트 미결제약정 비중과 7일 변화', I('<path d="M4 20h16"/><rect x="5" y="11" width="4" height="9"/><rect x="10" y="6" width="4" height="14"/><rect x="15" y="14" width="4" height="6"/>')],
  ['m:stable', '스테이블코인', '발행량과 주간 순발행 (매수 여력)', I('<circle cx="12" cy="12" r="8"/><path d="M12 7v10M9.5 9.5h4a1.5 1.5 0 0 1 0 3h-3a1.5 1.5 0 0 0 0 3h4"/>')],
  ['m:halv', '반감기 주기', '다음 반감기까지 · 지난 주기와 지금 견주기', I('<circle cx="12" cy="12" r="8"/><path d="M12 4v16"/><path d="M12 12h8"/>')],
  ['m:season', '월별 수익률', '달마다 · 요일마다 얼마나 올랐는지 (BTC · ETH · 지금 종목)', I('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M8 4v16M13 4v16"/>')],
  ['m:poly', '폴리마켓', '예측 시장에서 매긴 크립토 확률', I('<path d="M4 18l5-6 4 3 7-9"/><circle cx="20" cy="6" r="1.5"/>')],
  ['scalp', '스캘핑 현황', '상위 종목 상대 강도 한눈에 (새 페이지)', I('<path d="M3 12h4l3-7 4 14 3-7h4"/>')]
];
const W = LC.widgets = {
  items: ITEMS,
  menu(btn){
    document.querySelectorAll('.ctxm').forEach(m => m.remove());
    const m = document.createElement('div'); m.className = 'ctxm wmenu';
    m.innerHTML = ITEMS.map(it => it === '-' ? '<hr>' : `<button data-w="${it[0]}">${it[3]}<span><b>${esc(it[1])}</b><small>${esc(it[2])}</small></span></button>`).join('');
    document.body.appendChild(m); const r = btn.getBoundingClientRect(), mw = m.offsetWidth, mh = m.offsetHeight;
    m.style.left = Math.max(8, Math.min(r.left, innerWidth - mw - 8)) + 'px'; m.style.top = Math.max(8, Math.min(r.bottom + 4, innerHeight - mh - 8)) + 'px';
    const off = e => { if(!m.contains(e.target) && e.target !== btn){ m.remove(); document.removeEventListener('mousedown', off, true) } };
    setTimeout(() => document.addEventListener('mousedown', off, true));
    m.onclick = e => { const b = e.target.closest('[data-w]'); if(!b) return; m.remove(); document.removeEventListener('mousedown', off, true); this.open(b.dataset.w) };
  },
  /* 창 바로 여는 링크: 창 위 🔗을 누르면 ?w=창 주소를 복사해요. 그 주소로 열면 그 창이 바로 떠요 (홈 화면 바로가기에 좋아요) */
  open(w){ const n = document.querySelectorAll('.modal-bg').length, r = this._open(w); setTimeout(() => this.linkBtn(w, n), 0); return r },
  linkBtn(w, n){ const all = document.querySelectorAll('.modal-bg'); if(all.length <= n) return; const bg = all[all.length - 1], mh = bg.querySelector('.mh'); if(!mh || mh.querySelector('.mh-lk')) return;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'mh-lk'; b.title = '링크 복사: 이 주소로 열면 이 창이 바로 떠요 (홈 화면에 두기 좋아요)'; b.setAttribute('aria-label', '링크 복사');
    b.innerHTML = '<svg viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>';
    b.onclick = () => this.copyLink(w); mh.insertBefore(b, mh.querySelector('.x')) },
  link(w){ const v = LC.app && LC.app.v, sym = ['norm', 'sim', 'of:info', 'of:basis'].includes(w) && v;   /* 종목마다 다른 창은 지금 종목도 같이 */
    return location.origin + location.pathname + '?w=' + encodeURIComponent(w) + (sym ? `&s=${encodeURIComponent(v.sym)}&m=${v.market}` : '') },
  copyLink(w){ const u = this.link(w), ok = () => LC.toast('링크를 복사했어요. 이 주소로 열면 이 창이 바로 떠요', 'ok', 3000);
    if(navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(u).then(ok, () => this.showLink(u)); else this.showLink(u) },
  showLink(u){ LC.modal('링크', `<p class="muted" style="margin:0 0 8px">길게 눌러 복사해 주세요.</p><input class="inp" readonly value="${esc(u)}" style="width:100%">`, mb => { const i = mb.querySelector('input'); i.focus(); i.select() }) },
  _open(w){
    if(w === 'brief') return LC.brief.open();
    if(w === 'norm') return LC.norm.open(); if(w === 'sim') return LC.similar.open(); if(w === 'drill') return LC.drill.open(); if(w === 'radar') return LC.radar.open(); if(w === 'clock') return LC.clock.open(); if(w === 'scout') return LC.scout.open(); if(w.startsWith('of:')) return LC.oflow.open(w.slice(3));
    if(w.startsWith('m:')) return LC.market.open(w.slice(2));
    if(w === 'scalp') return location.href = 'scalp.html';
    LC.hl.start();
    const name = ITEMS.find(x => x[0] === w)[1];
    LC.modal(name + ' · 하이퍼리퀴드 고래', `<div class="wg-top"><span class="dim wg-st"></span><span style="flex:1"></span>${w === 'coins' ? '' : '<input class="inp sm wg-coin" style="width:110px" placeholder="코인 (예: ETH)">'}</div>
      <div class="wg-box"><canvas></canvas><div class="tip" hidden></div></div><div class="wg-foot"></div>`, (mb) => {
      const cv = mb.querySelector('canvas'), inp = mb.querySelector('.wg-coin'); let coin = toCoin(LC.app.v ? LC.app.v.sym : 'BTCUSDT');
      if(inp){ inp.value = coin; inp.onchange = () => { coin = inp.value.trim().toUpperCase() || 'BTC'; draw() } }
      const draw = () => { if(!document.body.contains(cv)) return clearInterval(t);
        const st = mb.querySelector('.wg-st'); st.textContent = LC.hl.ready ? `큰 계좌 ${LC.hl.whales.length}개 · ${Math.round((Date.now() - LC.hl.lastPoll)/1000)}초 전 갱신 · 45초마다 새로` : '고래 포지션을 모으는 중이에요 (처음엔 1분쯤)';
        try{ this[w](cv, coin, mb) }catch(e){ console.error(e) } };
      const t = setInterval(draw, 3000); setTimeout(draw, 50);
      LC.bus.on('hl', () => draw());
    }, true);
  },
  ctx(cv){ const r = cv.parentElement.getBoundingClientRect(), dpr = devicePixelRatio || 1; cv.width = r.width*dpr; cv.height = r.height*dpr; cv.style.width = r.width + 'px'; cv.style.height = r.height + 'px';
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, r.width, r.height); return [c, r.width, r.height] },
  css(k){ return getComputedStyle(document.documentElement).getPropertyValue(k).trim() },
  empty(c, W, H, t){ c.fillStyle = this.css('--dim'); c.font = '13px ' + LC.FONT; c.textAlign = 'center'; c.fillText(t, W/2, H/2); c.textAlign = 'left' },
  /* 청산 차트: 가격대별 고래 청산 금액 (롱은 아래, 숏은 위) + 누적선 */
  liq(cv, coin, mb){
    const [c, W, H] = this.ctx(cv), mark = LC.hl.marks[coin], L = LC.hl.positions(coin).filter(p => p.liq && p.liq > 0);
    if(!LC.hl.ready) return this.empty(c, W, H, '고래 포지션을 모으는 중이에요…');
    if(!L.length || !mark) return this.empty(c, W, H, `${coin}에 청산가가 있는 고래 포지션이 없어요`);
    const S = LC.chartStyle.get(), upC = S.borderUp, dnC = S.borderDown, dim = this.css('--dim'), line = this.css('--line'), ink = this.css('--ink');
    const near = L.filter(p => Math.abs(p.liq/mark - 1) < 0.35), lo = mark*0.7, hi = mark*1.3, bins = 70, step = (hi - lo)/bins, B = Array.from({length:bins}, () => ({l:0, s:0}));
    near.forEach(p => { const i = Math.floor((p.liq - lo)/step); if(i >= 0 && i < bins) B[i][p.szi > 0 ? 'l' : 's'] += p.val });
    const pad = {l:60, r:20, t:20, b:34}, X = v => pad.l + (v - lo)/(hi - lo)*(W - pad.l - pad.r), max = Math.max(...B.map(b => b.l + b.s), 1);
    let cumL = 0, cumS = 0; const cl = [], cs = []; for(let i = bins-1; i >= 0; i--){ cumL += B[i].l; cl[i] = cumL } for(let i = 0; i < bins; i++){ cumS += B[i].s; cs[i] = cumS }
    const cmax = Math.max(cumL, cumS, 1), Y = v => H - pad.b - v/max*(H - pad.t - pad.b)*0.92, YC = v => H - pad.b - v/cmax*(H - pad.t - pad.b)*0.92;
    c.font = '10px ' + LC.FONT; c.strokeStyle = line; c.fillStyle = dim;
    for(let k = 0; k <= 4; k++){ const y = H - pad.b - k/4*(H - pad.t - pad.b)*0.92; c.globalAlpha = .5; c.beginPath(); c.moveTo(pad.l, y); c.lineTo(W - pad.r, y); c.stroke(); c.globalAlpha = 1; c.fillText('$' + LC.fmtBig(max*k/4), 4, y + 3) }
    const bw = (W - pad.l - pad.r)/bins;
    B.forEach((b, i) => { const x = pad.l + i*bw; if(b.l){ c.fillStyle = LC.color.mkColor(LC.color.parseColor(dnC).hex, .75); c.fillRect(x + 1, Y(b.l), bw - 2, H - pad.b - Y(b.l)) }
      if(b.s){ c.fillStyle = LC.color.mkColor(LC.color.parseColor(upC).hex, .75); c.fillRect(x + 1, Y(b.l + b.s), bw - 2, Y(b.l) - Y(b.l + b.s)) } });
    c.lineWidth = 1.6; c.strokeStyle = dnC; c.beginPath(); cl.forEach((v, i) => { const x = pad.l + (i+.5)*bw; i ? c.lineTo(x, YC(v)) : c.moveTo(x, YC(v)) }); c.stroke();
    c.strokeStyle = upC; c.beginPath(); cs.forEach((v, i) => { const x = pad.l + (i+.5)*bw; i ? c.lineTo(x, YC(v)) : c.moveTo(x, YC(v)) }); c.stroke(); c.lineWidth = 1;
    const mx = X(mark); c.strokeStyle = '#f0b90b'; c.setLineDash([4,3]); c.beginPath(); c.moveTo(mx, pad.t); c.lineTo(mx, H - pad.b); c.stroke(); c.setLineDash([]);
    c.fillStyle = '#f0b90b'; c.textAlign = 'center'; c.fillText('지금 ' + LC.fmtPx(mark), mx, pad.t - 6);
    c.fillStyle = dim; [-30,-20,-10,0,10,20,30].forEach(d => c.fillText((d > 0 ? '+' : '') + d + '%', X(mark*(1 + d/100)), H - 18)); c.textAlign = 'left';
    const totL = near.filter(p => p.szi > 0).reduce((s, p) => s + p.val, 0), totS = near.filter(p => p.szi < 0).reduce((s, p) => s + p.val, 0);
    const big = B.map((b, i) => ({ px: lo + (i+.5)*step, v:b.l + b.s, l:b.l, s:b.s })).sort((a, b) => b.v - a.v).slice(0, 5);
    mb.querySelector('.wg-foot').innerHTML = `<div class="wg-legend"><span><i style="background:${dnC}"></i>롱 청산 (가격이 내려가면) $${LC.fmtBig(totL)}</span><span><i style="background:${upC}"></i>숏 청산 (가격이 올라가면) $${LC.fmtBig(totS)}</span><span class="dim">선은 지금 가격에서 그 가격까지 가면 쌓이는 누적 청산 금액</span></div>
      <div class="wg-tbl">${big.map(b => `<div><span class="num">${LC.fmtPx(b.px)}</span><span class="num dim">${LC.fmtPct((b.px/mark - 1)*100)}</span><b class="num">$${LC.fmtBig(b.v)}</b><span class="dim">${b.l > b.s ? '롱 청산 몰림' : '숏 청산 몰림'}</span></div>`).join('')}</div>`;
  },
  /* 포지션 맵: 가로 = 진입가, 세로 = 포지션 크기, 원 크기 = 레버리지 */
  pos(cv, coin, mb){
    const [c, W, H] = this.ctx(cv), mark = LC.hl.marks[coin], L = LC.hl.positions(coin);
    if(!LC.hl.ready) return this.empty(c, W, H, '고래 포지션을 모으는 중이에요…'); if(!L.length || !mark) return this.empty(c, W, H, `${coin}에 고래 포지션이 없어요`);
    const S = LC.chartStyle.get(), dim = this.css('--dim'), line = this.css('--line');
    const ent = L.map(p => p.entry).concat(mark), lo = Math.min(...ent)*0.98, hi = Math.max(...ent)*1.02, vmax = Math.max(...L.map(p => p.val));
    const pad = {l:60, r:24, t:20, b:34}, X = v => pad.l + (v - lo)/(hi - lo)*(W - pad.l - pad.r), Y = v => H - pad.b - Math.sqrt(v/vmax)*(H - pad.t - pad.b);
    c.font = '10px ' + LC.FONT; c.fillStyle = dim; c.strokeStyle = line;
    [0.05,0.25,0.5,1].forEach(k => { const y = Y(vmax*k); c.globalAlpha = .5; c.beginPath(); c.moveTo(pad.l, y); c.lineTo(W - pad.r, y); c.stroke(); c.globalAlpha = 1; c.fillText('$' + LC.fmtBig(vmax*k), 4, y + 3) });
    c.textAlign = 'center'; for(let k = 0; k <= 5; k++){ const v = lo + (hi - lo)*k/5; c.fillText(LC.fmtPx(v), X(v), H - 14) } c.textAlign = 'left';
    const pts = L.map(p => ({ p, x:X(p.entry), y:Y(p.val), r: 3 + Math.min(14, (p.lev || 5)/3) }));
    pts.forEach(q => { const col = LC.color.parseColor(q.p.szi > 0 ? S.borderUp : S.borderDown).hex; c.fillStyle = LC.color.mkColor(col, q.p.upnl >= 0 ? .55 : .3); c.strokeStyle = col;
      c.beginPath(); c.arc(q.x, q.y, q.r, 0, 7); c.fill(); c.stroke() });
    const mx = X(mark); c.strokeStyle = '#f0b90b'; c.setLineDash([4,3]); c.beginPath(); c.moveTo(mx, pad.t); c.lineTo(mx, H - pad.b); c.stroke(); c.setLineDash([]); c.fillStyle = '#f0b90b'; c.textAlign = 'center'; c.fillText('지금 ' + LC.fmtPx(mark), mx, pad.t - 6); c.textAlign = 'left';
    const tip = mb.querySelector('.tip'); cv.onmousemove = e => { const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; const q = pts.find(q => Math.hypot(q.x - x, q.y - y) <= q.r + 2);
      if(!q){ tip.hidden = true; return } const p = q.p; tip.hidden = false; tip.style.left = Math.min(x + 12, W - 220) + 'px'; tip.style.top = Math.max(0, y - 60) + 'px';
      tip.innerHTML = `<b class="${p.szi > 0 ? 'up' : 'down'}">${p.szi > 0 ? '롱' : '숏'}</b> $${LC.fmtBig(p.val)} · ${p.lev || '-'}x<br>진입 ${LC.fmtPx(p.entry)} · 청산 ${p.liq ? LC.fmtPx(p.liq) : '없음'}<br>손익 <span class="${p.upnl >= 0 ? 'up' : 'down'}">${p.upnl >= 0 ? '+' : ''}${LC.fmtBig(p.upnl)}</span> · ${esc(p.a.slice(0,6))}…${esc(p.a.slice(-4))}` };
    cv.onclick = e => { const r = cv.getBoundingClientRect(), q = pts.find(q => Math.hypot(q.x - (e.clientX - r.left), q.y - (e.clientY - r.top)) <= q.r + 2); if(q) window.open(`https://hypurrscan.io/address/${q.p.a}`, '_blank', 'noopener') };
    const inP = L.filter(p => p.upnl >= 0).length;
    mb.querySelector('.wg-foot').innerHTML = `<div class="wg-legend"><span><i style="background:${S.borderUp}"></i>롱</span><span><i style="background:${S.borderDown}"></i>숏</span><span class="dim">원이 클수록 레버리지가 높고, 진하면 수익 중이에요 · 고래 ${L.length}명 중 ${inP}명 수익 중 · 원을 누르면 지갑이 열려요</span></div>`;
  },
  /* 고래 쏠림: 코인별 롱·숏 금액 막대 */
  coins(cv, coin, mb){
    const [c, W, H] = this.ctx(cv); if(!LC.hl.ready) return this.empty(c, W, H, '고래 포지션을 모으는 중이에요…');
    const S = LC.chartStyle.get(), dim = this.css('--dim'), ink = this.css('--ink'), agg = {};
    LC.hl.positions(null).forEach(p => { const a = agg[p.coin] || (agg[p.coin] = {l:0, s:0, n:0}); a[p.szi > 0 ? 'l' : 's'] += p.val; a.n++ });
    const rows = Object.entries(agg).sort((a, b) => (b[1].l + b[1].s) - (a[1].l + a[1].s)).slice(0, Math.floor((H - 20)/22));
    const max = Math.max(...rows.map(r => Math.max(r[1].l, r[1].s)), 1), mid = W/2 + 30, half = W/2 - 110;
    c.font = '11px ' + LC.FONT; this.rows = rows;
    rows.forEach(([k, a], i) => { const y = 14 + i*22; c.fillStyle = ink; c.textAlign = 'right'; c.fillText(k, mid - half - 8, y + 10); c.textAlign = 'left';
      const wl = a.l/max*half, ws = a.s/max*half; c.fillStyle = LC.color.mkColor(LC.color.parseColor(S.borderUp).hex, .7); c.fillRect(mid - wl, y, wl, 14); c.fillStyle = LC.color.mkColor(LC.color.parseColor(S.borderDown).hex, .7); c.fillRect(mid + 2, y, ws, 14);
      c.fillStyle = dim; c.textAlign = 'right'; c.fillText('$' + LC.fmtBig(a.l), mid - wl - 4, y + 11); c.textAlign = 'left'; c.fillText('$' + LC.fmtBig(a.s) + `  · ${a.n}명 · 롱 ${(a.l/(a.l + a.s)*100).toFixed(0)}%`, mid + ws + 6, y + 11) });
    cv.onclick = e => { const r = cv.getBoundingClientRect(), i = Math.floor((e.clientY - r.top - 14)/22); const row = rows[i]; if(row){ LC.app.openSymbol((/^k[A-Z]/.test(row[0]) ? '1000' + row[0].slice(1) : row[0]) + 'USDT', 'futures'); document.querySelector('.modal-bg .x').click() } };
    mb.querySelector('.wg-foot').innerHTML = `<div class="wg-legend"><span><i style="background:${S.borderUp}"></i>롱 금액 (왼쪽)</span><span><i style="background:${S.borderDown}"></i>숏 금액 (오른쪽)</span><span class="dim">줄을 누르면 그 코인 차트로 가요</span></div>`;
  }
};
})();
