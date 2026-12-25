/* 오른쪽 창 "내 지표 스캐너"의 "상대강도" 탭: 업로드된 "상대강도 14종목 v1.0 (상승장 전용)"의 이번 주 목록이에요. 계산은 js/ind14.js(LC.rs14)가 하고, 여기는 표 · 설정 · 월요일 알림을 맡아요.
   일주일에 한 번 통째로 바뀌는 묶음이라, 신호를 하나씩 모으는 "지금" 탭과 근거 수 · 규칙 성적표에는 넣지 않아요.
   지난 주들의 성적은 보여 주지 않아요: 40종목은 지금 거래대금이 큰 코인이라, 그 코인들로 옛날 주를 계산하면 실제보다 좋게 나와요. 원본이 상장폐지된 코인까지 넣고 검증한 값만 적어요. */
(() => {
const { esc, store } = LC, SU = LC.scanUi, R = LC.rs14, DAY = 86400, px = x => LC.fmtPx(x), pc = R.pc, pn = x => `<span class="${x >= 0 ? 'up' : 'down'}">${pc(x)}</span>`;
const P = {
  id:'sc_rs', rail:'상대강도', tf_:'1d', cfg: Object.assign({ alert:false }, store.get('rsScan', {})), at: 0, tried: 0, busy: false, prog: '', seen: store.get('rsSeen', 0),   /* seen = 목록을 알린 월요일 */
  tip:'상대강도 14종목 v1.0 (상승장 전용: 가장 강한 7개 롱, 가장 약한 7개 숏) · 월요일 오전 9시에 교체',
  save(){ store.set('rsScan', this.cfg) },
  def(){ return { label:'상대강도 14종목 v1.0' } }, info(){ return { name:'상대강도 14종목', label:'상대강도 14종목 v1.0', tf:'1d' } },
  /* 계좌 크기(위험 설정에 적어 둔 것)가 있으면 코인 하나에 넣을 금액. 원본은 코인마다 같은 금액이에요 */
  usd(){ const a = +store.get('riskCfg', {}).acct, C = R.cfg(); return a > 0 ? a * C.side / 100 / C.n : null },
  mount(el, app){ this.el = el; this.app = app; const C = R.cfg();
    el.innerHTML = `<div class="flow-ctl tb-ctl"><label class="chk" title="월요일 오전 9시에 새 목록과 손절가, 정리할 종목을 알려요. 상승장이 끝난 월요일에는 지난주 목록을 모두 정리하라고 알리고, 쉬는 주에는 알리지 않아요. 사이트가 열려 있는 동안만 와요. 닫아도 받으려면 내 서버 창에서 상대강도 목록을 켜세요"><input type="checkbox" data-c="alert" ${this.cfg.alert ? 'checked' : ''}>월요일 알림</label>
        <button class="tb-a" data-a="set" aria-expanded="false" title="종목 · 한쪽 종목 수 · 비중 · 손절 배수">설정</button>
        <button class="hb" data-a="reload" title="지금 다시 받기">새로고침</button></div>
      <div class="flow-ctl tb-opt rs-opt" hidden><label title="7이면 롱 7개와 숏 7개. 원본 검증에서 5로 줄이면 평균은 비슷하지만 최악의 주가 −26%에서 −32%로 커졌어요">한쪽 종목 수 <input type="number" data-k="n" min="3" max="10" value="${C.n}"></label><label title="25면 롱 합계 25%, 숏 합계 25%. 코인 하나는 이 값 ÷ 종목 수예요">한쪽 합계 (계좌의 %) <input type="number" data-k="side" min="1" step="5" value="${C.side}"></label><label title="손절 = 월요일 시가에서 일봉 ATR(14)의 이 배수만큼">손절 (ATR 배수) <input type="number" data-k="atr" min="1" step="0.5" value="${C.atr}"></label>
        <label class="rs-co" title="바이낸스 선물 이름을 거래대금이 큰 순서로 적어요. 강도가 같으면 앞에 적힌 코인을 더 강한 것으로 봐요. 40개까지고 BTC는 꼭 들어가요">종목 <textarea class="inp" data-k="coins" rows="4" spellcheck="false" autocapitalize="characters">${esc(C.names.join(', '))}</textarea></label><span class="dim">2026년 12월 23일 기준 30일 거래대금 순서예요. 원본은 석 달에 한 번 새 순위로 바꾸라고 해요.</span><button class="tb-a" data-a="def">기본값으로</button></div>
      <div class="tb-head"></div><div class="feed tb-feed"></div>
      <details class="tb-foot muted"><summary>이 표 읽는 법</summary>일주일에 한 번, 월요일 오전 9시에 목록대로 바꾸면 돼요. 40종목을 "일요일 종가 ÷ 최근 90일 최고 종가"로 줄 세워서 가장 강한 7개는 롱, 가장 약한 7개는 숏으로, 코인마다 같은 금액을 넣어요. <b>새로</b>는 새로 들어가고, <b>유지</b>는 들고 가되 손절만 새 가격으로 옮기고, 목록에서 빠진 코인은 정리해요. 지난주에 손절된 코인이 다시 목록에 있으면 새로 들어가요. 익절은 없어요.
        <br>손절은 월요일 시가에서 일봉 ATR(14)의 3배예요. 손절에 닿으면 그 코인은 다음 월요일까지 쉬어요. 손절이 "없음"이면 하루 변동폭이 너무 커서 손절가가 0 아래로 나온 코인이에요. 손익은 월요일 시가에 들어갔다고 본 값이고 수수료와 펀딩비는 빼지 않았어요.
        <br><b>상승장 전용</b>이에요. 비트코인 일봉이 50일선과 200일선 위에서 끝난 다음 월요일에만 시작하고, 아니면 그 주는 쉬어요. 상장한 지 60일이 안 된 코인과 거래가 멈춘 코인은 순위에서 빼요.
        <br>원본 검증(바이낸스 선물 674종목, 상장폐지 포함, 2020년 1월 ~ 2026년 12월, 수수료와 펀딩비 반영): 상승장 146주 평균 +4.3%(롱 합계와 숏 합계를 각각 계좌의 1배로 했을 때. 25%씩이면 그 4분의 1), 플러스인 주 74%, 최악의 주 −26%. 원본은 기대를 +3.5% 쪽으로 낮춰 보라고 해요. 상승장이 아닐 때는 효과가 없었고(회복장 −0.5%, 조정장 +0.3%, 하락장 −1.8%), 규칙을 고를 때 쓰지 않은 2018~2019년 21주는 평균 −0.3%였어요. 실전 기록은 아직 없어요.
        <br>엘리엇 타점과 같은 코인에서 방향이 반대로 겹칠 때가 있어요(지난 거래 243건 가운데 22건). 거래소가 헤지 모드가 아니면 둘이 서로 지워지니 조심하세요.</details>`;
    const opt = el.querySelector('.tb-opt');
    el.querySelector('.tb-ctl').onclick = e => { const b = e.target.closest('button'); if(!b) return; if(b.dataset.a === 'set'){ opt.hidden = !opt.hidden; b.setAttribute('aria-expanded', !opt.hidden); b.classList.toggle('on', !opt.hidden) } else if(b.dataset.a === 'reload'){ if(this.busy) SU.busyMsg(this); this.load(true) } };
    /* 숫자는 치는 즉시, 종목은 다 적고 칸을 벗어날 때 반영해요 */
    opt.oninput = e => { const k = e.target.dataset.k; if(k && k !== 'coins'){ R.set({ [k]: e.target.value }); this.apply() } };
    opt.onchange = e => { const k = e.target.dataset.k; if(!k) return; if(k === 'coins'){ const L = R.parse(e.target.value); R.set({ coins: L.join() === R.COINS.join() ? '' : L.join(', ') }); this.apply() } this.fill() };
    opt.onclick = e => { if(!e.target.closest('[data-a=def]')) return; R.set(R.DEF); this.fill(); this.apply() };
    el.querySelector('[data-c=alert]').onchange = e => { this.cfg.alert = e.target.checked; this.save(); this.render(); if(!this.cfg.alert) return;
      LC.toast && LC.toast('월요일 알림을 켰어요. 사이트가 열려 있으면 월요일 오전 9시에 새 목록을 알려요', 'ok'); if(window.Notification && Notification.permission === 'default') try{ Notification.requestPermission() }catch(_){} this.load(false) };
    el.querySelector('.tb-head').onclick = e => { if(e.target.closest('[data-a=acct]')) LC.riskModal() };
    el.querySelector('.tb-feed').onclick = e => { const a = e.target.closest('[data-a]'), r = e.target.closest('[data-s]'); if(!r) return; if(a){ e.stopPropagation(); const V = R.now(), p = V && R.pos(V, r.dataset.s); return SU.act(this.app, a.dataset.a, p && this.item(V, p), this.info()) } this.open(r.dataset.s) };
    /* 보고 있으면 5분마다, 알림을 켰으면 창이 닫혀 있어도 새 주가 시작될 때(월요일 오전 9시 1분) 받아요. 못 받은 코인이 있으면 곧 다시, 그래도 안 되면 5분마다 */
    setInterval(() => { const open = this.vis(), on = open || this.cfg.alert, age = Date.now() - this.tried, V = R.now(); if(!on || this.busy) return;
      if(SU.retry.due(this)) this.load(false); else if(age > (V ? 3e5 : 6e4) && ((open && !document.hidden) || !V || (this.cfg.alert && this.seen !== V.T))) this.load(false) }, 20000);
    if(this.cfg.alert) setTimeout(() => this.load(false), 50000 + Math.random() * 15000) },
  vis(){ const W = this.W || (this.W = LC.panels.find(x => x.id === 'mysc')); return !!(this.el && !this.el.hidden && W.el && !W.el.hidden && !this.app.asideHidden) },
  onShow(on){ if(on){ this.render(); const V = R.now(); if(!V || Date.now() - V.at > 3e5) this.load(false) } },
  /* 코인 차트(4시간봉)를 이 지표를 켠 채로 */
  open(b){ this.app.openSig({ s: b + 'USDT', tf: '4h', ind: 'RS14' }) },
  show(){ LC.panels.find(x => x.id === 'mysc').open(this.id) },
  /* 설정 칸을 지금 값으로 */
  fill(){ const C = R.cfg(); this.el.querySelectorAll('.tb-opt [data-k]').forEach(i => { i.value = i.dataset.k === 'coins' ? C.names.join(', ') : C[i.dataset.k] }) },
  /* 설정이 바뀌면 받아 둔 일봉으로 다시 계산하고, 켜 둔 차트와 서버 알림도 맞춰요 */
  apply(){ if(!R.re()) this.load(true); this.render(); this.charts(); LC.srv && LC.srv.optSync && LC.srv.optSync() },
  charts(){ this.app.views.forEach(v => { if(!v.dead && v.inds.some(i => i.key === 'RS14')) v.updateInds(true) }) },
  /* 줄의 🔔(손절가 알림선) · 📒(일지) 단추가 쓰는 공통 모양 */
  item: (V, p) => ({ s: p.b + 'USDT', d: p.d, k:'hold', t: V.T, at: V.T, age: Math.floor((Date.now() / 1000 - V.T) / DAY), px: p.e, e: p.e, sl: p.no ? 0 : p.sl, tp: NaN, close: p.px, f:'상대강도', memo:`상대강도 14종목 · ${R.md(V.T)}(월) 목록의 ${p.d > 0 ? '롱 (강한 코인)' : '숏 (약한 코인)'}, 다음 월요일 오전 9시까지` }),
  async load(force){ if(this.busy){ if(force) this.again = true; return } this.busy = true; this.tried = Date.now(); R.onProg = () => { this.prog = R.prog; this.status() }; this.render();
    try{ const V = await R.load(); this.at = V.at; SU.retry.plan(this, V.miss.length + V.late.length, V.T); this.notify(V); this.charts() }catch(e){ SU.retry.plan(this, 1, 'btc') }
    finally{ this.busy = false; this.prog = ''; R.onProg = null; this.render(); if(this.again){ this.again = false; setTimeout(() => this.load(true), 50) } } },

  /* ── 월요일 알림 ── 한 주에 한 번. 하나라도 빠지면 순서가 달라져서, 못 받은 코인이 있으면 30분까지는 기다려요. 하루가 지나서 열었으면 알리지 않아요 */
  notify(V){ const late = Date.now() / 1000 - V.T; if(!this.cfg.alert || this.seen === V.T || (late < 1800 && V.miss.length + V.late.length)) return; this.seen = V.T; store.set('rsSeen', V.T); const T = late < DAY && R.text(V); if(!T) return;
    const N = V.now, row = d => R.all(V).filter(p => p.d === d).map(p => R.nm(p.b) + (p.nw ? '(새로)' : '')).join(' · '), g = R.goneT(V);
    LC.bigAlert({ tag:'상대강도 알림', title: N.on ? `이번 주 목록이 나왔어요 · 롱 ${N.L.length} · 숏 ${N.S.length}` : '이번 주는 쉬어요', sub: T[1], list: N.on ? [`롱: ${row(1)}`, `숏: ${row(-1)}`, ...(g ? [`정리할 지난주 종목: ${g}`] : [])] : T.slice(2), full: T.slice(N.on ? 2 : 1), ms: 15000, tone:'alert', go: () => this.show() });
    if(LC.srv && LC.srv.pushSig && !store.get('srvRs', false)) LC.srv.pushSig([{ sym:'BTCUSDT', pn: this.id, text: T.join('\n') }]) },   /* 내 서버가 직접 보내게 해 두었으면 한 번만 */

  status(){ SU.busyBtn(this); const h = this.el && this.el.querySelector('.tb-st'); if(h) h.textContent = SU.stTxt(this) },
  render(){
    if(!this.el || this.el.hidden) return; const head = this.el.querySelector('.tb-head'), feed = this.el.querySelector('.tb-feed'), V = R.now(), al = `<div class="tb-mk"><span class="${this.cfg.alert ? 'up' : 'dim'}">${this.cfg.alert ? '🔔 월요일 알림 켜짐' : '알림 꺼짐'}</span>`; if(V) this.at = V.at;
    if(!V){ head.innerHTML = '<div class="tb-sum"><b>상대강도 14종목</b> <span class="dim tb-st"></span></div>'; feed.innerHTML = `<div class="empty">${this.busy ? '40종목의 일봉을 받는 중이에요…' : '비트코인 일봉을 받지 못했어요. 새로고침을 눌러 주세요.'}</div>`; return this.status() }
    const N = V.now, bt = N.W.get('BTC'), G = R.early(V) ? R.gone(V) : [], line = (b, tag, val, sub) => `<div class="frow tb ew-r" data-s="${esc(b)}"><span><b>${esc(R.nm(b))}</b></span><span>${tag}</span><span class="num">${val}</span><small class="dim tb-2">${sub}</small></div>`,
      sec = (t, n, tip, body) => n ? `<div class="nw-g" title="${tip}">${t} <span>${n}</span></div>${body}` : '', tg = d => `<b class="tb-t ${d > 0 ? 'sig' : 'sgs'}">${d > 0 ? '▲ 롱' : '▼ 숏'}</b>`,
      out = sec(N.on ? '정리할 지난주 종목' : '지난주 목록 모두 정리', G.length, '지난주에는 있었는데 이번 주 같은 방향 목록에는 없는 코인이에요. 이미 손절됐으면 넘어가세요', G.map(([b, d]) => line(b, tg(d), '', '<span class="ew-l"><b>월요일 오전 9시에 시장가로 정리</b> (이미 손절됐으면 넘어가세요)</span>')).join('')),
      /* 순위에서 뺀 코인과 까닭 */
      drop = V.C.names.filter(b => !N.rank.includes(b)).map(b => { const w = N.W.get(b); return `${esc(R.nm(b))} (${V.none.includes(b) ? '바이낸스 선물에 없음' : V.miss.includes(b) ? '못 받음' : V.late.includes(b) ? '새 일봉을 기다리는 중' : !w ? '이번 주 일봉이 없음' : w.s == null ? '상장 60일 미만' : '가격이 거의 안 움직임'})` });
    if(!N.on){ const far = N.need && bt ? (bt.c / N.need - 1) * 100 : null;
      head.innerHTML = `<div class="tb-sum"><b>이번 주는 쉬어요</b> <span class="dim tb-st"></span></div>${al}<span class="dim">다음 확인 ${R.md(V.T + R.WK)}(월) 오전 9시</span></div>`;
      feed.innerHTML = `${out}<div class="tb-note">${esc(R.restT(V))}.${far == null || N.up ? '' : ` 지금은 ${px(bt.c)}로 그보다 ${Math.abs(far).toFixed(1)}% ${far > 0 ? '위' : '아래'}예요. 일요일 일봉이 두 선 위로 끝나면 월요일 오전 9시에 목록이 나와요.`}</div>`; return this.status() }
    const A = R.acct(V), u = this.usd(), Z = R.all(V), row = p => { const w = (p.sl / p.e - 1) * 100, q = u ? u / p.e : null;
      return line(p.b, `${tg(p.d)} ${p.nw ? '<i class="ew-n">새로</i>' : '<span class="dim">유지</span>'}`, p.hit ? `<span class="dim">손절 ${pc(p.r)}</span>` : pn(p.r), `<span class="ew-l">진입 ${px(p.e)} · <span class="down">손절 ${p.no ? '없음' : `${px(p.sl)} (${pc(w)})`}</span></span><span class="ew-l">지금 ${px(p.px)} · 강한 순서로 ${N.rank.indexOf(p.b) + 1}번째${q ? ` · 수량 약 ${SU.qty(q)}개` : ''}</span>${p.hit ? '<span class="ew-l">손절에 닿았어요. 다음 월요일까지 쉬어요</span>' : ''}${SU.acts(this.item(V, p))}`) };
    head.innerHTML = `<div class="tb-sum"><b>${R.md(V.T)}(월) 오전 9시 목록</b> <span class="dim tb-st"></span></div>
      <div class="tb-mk"><span title="월요일 시가에 들어갔다고 볼 때. 한쪽 종목들의 평균 손익 × 한쪽 합계">이번 주 계좌 ${pn(A.t)}</span><span class="dim">롱 ${pc(A.l)} · 숏 ${pc(A.s)} · 수수료 빼기 전</span></div>
      <div class="tb-mk"><span>코인마다 계좌의 ${R.each(V)}${u ? ` (약 $${Math.round(u).toLocaleString('en-US')})` : ''}</span>${u ? '' : '<button class="b4-day" data-a="acct">계좌 크기를 적으면 수량도 보여요</button>'}</div>
      ${al}<span class="dim">다음 교체 ${R.md(V.T + R.WK)}(월) 오전 9시</span></div>`;
    feed.innerHTML = out + sec('롱 (강한 코인)', N.L.length, '최근 90일 최고 종가에 가장 가까운 코인', Z.filter(p => p.d > 0).map(row).join('')) + sec('숏 (약한 코인)', N.S.length, '최근 90일 최고 종가에서 가장 멀리 떨어진 코인', Z.filter(p => p.d < 0).map(row).join(''))
      + `<div class="tb-note">${V.C.names.length}종목 가운데 ${N.rank.length}개로 순위를 매겼어요.${drop.length ? ` 뺀 코인: ${drop.join(' · ')}` : ''}</div>`; this.status() }
};
LC.sigScan.rs = P; SU.tabs.splice(SU.tabs.indexOf(LC.sigScan.u4) + 1, 0, P); LC.rsScan = P;
})();
