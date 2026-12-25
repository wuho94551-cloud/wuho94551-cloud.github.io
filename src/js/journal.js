/* 매매 일지: 어떤 근거로 들어갔는지, 진입·손절·목표·청산을 기록하고 내 장단점을 숫자로 보여 줘요.
   기록은 이 브라우저에 저장되고, 동기화 코드를 켜 두면 서버에도 같이 올라가요. */
(() => {
const { esc, store } = LC;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const REASONS = ['지지/저항','추세선','돌파','되돌림','이평선','피보나치','다이버전스','거래량 급증','패턴','펀딩비','청산 몰림','호가/체결','뉴스','고래 포지션'];
const MISTAKES = ['손절 안 지킴','너무 일찍 청산','추격 진입','물타기','과한 레버리지','계획 없이 진입','복수 매매','손절 너무 짧음','목표 욕심'];
const MOODS = ['','차분','자신감','불안','욕심','두려움','조급함','지루함'];
const STATUS = [['plan','계획'],['open','진행 중'],['closed','종료'],['cancel','취소']];
const toLocal = ms => ms ? new Date(ms - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';
const fromLocal = s => s ? new Date(s).getTime() : null;
const kst = (ms, o) => new Date(ms).toLocaleString('ko-KR', { timeZone:'Asia/Seoul', hour12:false, ...o });
const fmtR = v => v == null || !isFinite(v) ? '-' : (v > 0 ? '+' : '') + v.toFixed(2) + 'R';
const fmtP = v => v == null || !isFinite(v) ? '-' : (v > 0 ? '+' : '') + v.toFixed(2) + '%';
const cls = v => v > 0 ? 'up' : v < 0 ? 'down' : '';
/* 위험 계산: 계좌 × 위험% 만큼만 잃도록 손절 폭에 맞춘 포지션 규모 */
const riskCfg = () => Object.assign({ acct:null, pct:1 }, store.get('riskCfg', {}));
const sugSize = (entry, stop) => { const c = riskCfg(); if(!c.acct || !c.pct || !entry || !stop || entry === stop) return null; return c.acct * c.pct / 100 / (Math.abs(entry - stop) / entry) };
LC.riskSize = sugSize;
/* 차트 그림: 작은 JPEG로 줄여서 IndexedDB에 따로 보관해요 (최근 기록 300개까지).
   IndexedDB를 못 쓰는 브라우저면 예전처럼 localStorage에 30개까지 둬요 */
const IMG_KEY = 'lc_jrImg'; let IMGS = {}, IMG_DB = true, IMG_MAX = 300;
const imgsAll = () => IMGS;
/* 새 기록의 그림부터 IMG_MAX개. 기록이 없어진 그림은 맨 뒤로 두고 자리가 모자랄 때만 지워요 (기록을 되돌리면 그림도 다시 보이게) */
const imgsTrim = o => { const at = new Map((store.get('journal', []) || []).map(r => [r.id, r.openAt || r.at || 1])), ids = Object.keys(o).sort((a, b) => (at.get(b) || 0) - (at.get(a) || 0)); while(ids.length > IMG_MAX) delete o[ids.pop()]; return ids };
/* 기록 하나의 그림을 넣거나(im) 지워요(null). 다른 창이 넣은 그림을 잃지 않게 저장된 것에 이 기록만 바꿔 넣어요 */
const imgsPut = (id, im) => { const put = o => { if(im) o[id] = im; else delete o[id]; return o };
  if(IMG_DB) return LC.idb.change('jrImg', cur => { const o = put({ ...(cur || {}) }); imgsTrim(o); return o }).then(o => { IMGS = o }).catch(() => LC.toast('차트 그림을 저장하지 못했어요. 저장 공간을 확인해 주세요.', 'alert', 7000));
  const ids = imgsTrim(put(IMGS)); for(;;){ try{ localStorage.setItem(IMG_KEY, JSON.stringify(IMGS)); return Promise.resolve() }catch(e){ if(!ids.length) return Promise.resolve(); delete IMGS[ids.pop()] } } };
const imgsLoad = () => LC.idb.get('jrImg').then(v => { IMGS = v || {}; const old = localStorage.getItem(IMG_KEY);
    if(old){ try{ IMGS = { ...JSON.parse(old), ...IMGS } }catch(e){} return LC.idb.set('jrImg', IMGS).then(() => localStorage.removeItem(IMG_KEY)) } })
  .catch(() => { IMG_DB = false; IMG_MAX = 30; try{ IMGS = JSON.parse(localStorage.getItem(IMG_KEY)) || {} }catch(e){ IMGS = {} } })
  .then(() => { try{ J.render() }catch(e){} });
const snap = sym => { const v = LC.app && (LC.app.views.find(x => x.sym === sym && x.candles && x.candles.length) || null); if(!v) return null;
  try{ const c = v.snapCanvas(), k = Math.min(1, 640 / c.width), t = document.createElement('canvas'); t.width = Math.round(c.width * k); t.height = Math.round(c.height * k);
    const g = t.getContext('2d'); g.fillStyle = '#0b0c0f'; g.fillRect(0, 0, t.width, t.height); g.drawImage(c, 0, 0, t.width, t.height); return t.toDataURL('image/jpeg', .62) }catch(e){ return null } };
const bigImg = (src, title) => LC.modal(title, `<img src="${esc(src)}" style="width:100%;border-radius:8px;display:block">`, null, 'wide');
const I = p => `<svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;

/* 한 기록의 결과 계산 */
/* fee = 왕복 수수료 % (기록마다, 없으면 일지 기본값 0.10%), need = 계획 익절·손절의 필요 승률 %, net = 수수료 뺀 손익 %, slx = 손절 폭 ÷ 5분봉 평균 폭 */
const feeOf = r => r.fee != null && isFinite(r.fee) ? +r.fee : +store.get('jrFee', LC.chk ? LC.chk.FEE : 0.1);
const calc = r => {
  const d = r.side === 'short' ? -1 : 1, o = {}; o.fee = feeOf(r);
  if(r.entry && r.stop) o.risk = Math.abs(r.entry - r.stop) / r.entry * 100;
  if(r.entry && r.stop && r.target) o.plan = Math.abs(r.target - r.entry) / (Math.abs(r.entry - r.stop) || 1e-12);
  if(o.risk != null && r.target && LC.chk) o.need = LC.chk.need(Math.abs(r.target - r.entry) / r.entry * 100, o.risk, o.fee);
  if(o.risk != null && r.r5 > 0) o.slx = o.risk / r.r5;
  if(r.status === 'closed' && r.entry && r.exit){
    o.pct = (r.exit - r.entry) / r.entry * d * 100; o.net = o.pct - o.fee;
    o.roe = o.pct * (r.lev || 1);
    if(r.stop && r.stop !== r.entry) o.R = (r.exit - r.entry) * d / Math.abs(r.entry - r.stop);
    if(r.size) o.usd = r.size * o.pct / 100;
  }
  return o;
};

/* 기록 하나를 안전한 모양으로: 숫자 칸은 숫자 아니면 비우고, 상태·방향·태그도 정해진 값만 */
const NUMK = ['entry', 'stop', 'target', 'exit', 'size', 'lev', 'rating', 'at', 'openAt', 'closeAt', 'upd', 'ruleN', 'r5', 'fee'];
const cleanRec = r => { const o = { ...r };
  NUMK.forEach(k => { if(o[k] == null || o[k] === '') { o[k] = null; return } const n = +o[k]; o[k] = isFinite(n) ? n : null });
  if(!o.at) o.at = o.openAt || o.upd || 0;
  o.side = o.side === 'short' ? 'short' : 'long'; if(!['plan', 'open', 'closed', 'cancel'].includes(o.status)) o.status = o.exit != null ? 'closed' : 'open';
  ['reasons', 'mistakes', 'inds', 'rules'].forEach(k => { o[k] = Array.isArray(o[k]) ? o[k].filter(x => typeof x === 'string').map(x => x.slice(0, 40)) : [] });
  o.sym = String(o.sym || '').slice(0, 40); o.note = typeof o.note === 'string' ? o.note.slice(0, 4000) : '';
  o.setup = typeof o.setup === 'string' ? o.setup.trim().slice(0, 30) : ''; o.surge = ['y', 'n'].includes(o.surge) ? o.surge : ''; o.kept = ['y', 'n'].includes(o.kept) ? o.kept : '';
  return o };
/* 진입 전 체크리스트: 내 매매 규칙을 적어 두고, 기록할 때 지킨 것만 체크해요 */
const DEF_RULES = ['추세 방향과 같은 쪽', '손절가를 먼저 정함', '손익비 1.5 이상', '위험 1% 이하', '큰 경제 일정 확인'];
/* 셋업 태그 후보: 체크리스트의 예시 넷 + 내가 써 본 것 */
const setups = () => [...new Set([...(LC.chk ? LC.chk.SETUPS : []), ...store.get('jrSetups', []).filter(x => typeof x === 'string')])].slice(0, 30);
const rules = () => { const L = store.get('jrRules', null); return Array.isArray(L) ? L.filter(x => typeof x === 'string' && x.trim()).slice(0, 12) : DEF_RULES };
/* 연속 손실 브레이크: 오늘(한국 시간) 연달아 n번 잃으면 정한 시간 동안 쉬어 가요 */
const brkCfg = () => Object.assign({ on:true, n:2, mins:60 }, store.get('jrBrk', {}));
const dayKST = ms => new Date(ms + 9 * 36e5).toISOString().slice(0, 10);
const brkState = list => { const c = brkCfg(); if(!c.on) return null;
  const today = dayKST(Date.now()), C = list.filter(r => r.status === 'closed' && r.entry && r.exit && r.closeAt && dayKST(r.closeAt) === today).sort((a, b) => b.closeAt - a.closeAt);
  let n = 0; for(const r of C){ if(calc(r).pct <= 0) n++; else break }
  if(n < c.n) return { n, need:c.n, active:false };
  const until = C[0].closeAt + c.mins * 6e4; return { n, need:c.n, until, active: Date.now() < until, left: until - Date.now() } };
const fmtLeft = ms => { const m = Math.max(1, Math.ceil(ms / 6e4)); return m >= 60 ? Math.floor(m / 60) + '시간' + (m % 60 ? ' ' + m % 60 + '분' : '') : m + '분' };
const J = {
  id:'journal', label:'매매 일지', tab:'list', filter:'all', onlySym:false, period:'all',
  get list(){ const L = store.get('journal', []); return Array.isArray(L) ? L.filter(r => r && typeof r === 'object' && r.id).map(cleanRec) : [] },
  set list(v){ store.set('journal', v); this.render(); LC.srv && LC.srv.pushAlerts && LC.srv.pushAlerts(); this.app && this.app.views.forEach(x => x.drawings && x.drawings.updateBar()) },
  icon:'<path d="M6 3h11a1 1 0 011 1v16a1 1 0 01-1 1H6z"/><path d="M6 3a2 2 0 00-2 2v14a2 2 0 002 2"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  mount(el, app){
    this.el = el; this.app = app; this.show = store.get('jrShow', true);
    el.innerHTML = `<div class="jr">
      <div class="jr-top"><div class="sub-tabs jr-tabs"><button data-t="list">기록</button><button data-t="stat">분석</button></div>
        <span class="jr-sp"></span><button class="btn pri sm" id="jrNew">+ 새 기록</button><button class="jr-more" title="더 보기">${I('<circle cx="4" cy="9" r="1" fill="currentColor"/><circle cx="9" cy="9" r="1" fill="currentColor"/><circle cx="14" cy="9" r="1" fill="currentColor"/>')}</button></div>
      <div class="jr-body"></div></div>`;
    el.querySelector('.jr-tabs').onclick = e => { const b = e.target.closest('[data-t]'); if(b){ this.tab = b.dataset.t; this.render() } };
    el.querySelector('#jrNew').onclick = () => this.edit(null);
    el.querySelector('.jr-more').onclick = e => { const r = e.currentTarget.getBoundingClientRect();
      LC.ctxMenu(r.right - 220, r.bottom + 4, [[(this.show ? '✓ ' : '　') + '차트에 진입·청산 표시', () => { this.show = !this.show; store.set('jrShow', this.show) }],
        [(store.get('jrTg', true) ? '✓ ' : '　') + '진행 중 손절·목표 텔레그램 알림', () => { store.set('jrTg', !store.get('jrTg', true)); LC.srv && LC.srv.pushAlerts && LC.srv.pushAlerts() }],
        '-', ['내 매매 규칙 고치기…', () => this.rulesModal()], ['연속 손실 브레이크 설정…', () => this.brkModal()], '-',
        ['가상 매매 기록 가져오기', () => this.importPaper()], ['CSV로 내보내기', () => this.csv()]]) };
    /* 쉬어 가기 남은 시간을 1분마다 고쳐 그려요 */
    setInterval(() => { if(!document.hidden && this.el && !this.el.hidden && this.tab === 'list' && (this._brk || {}).active) this.render() }, 60000);
    el.querySelector('.jr-body').addEventListener('click', e => this.onClick(e));
    el.querySelector('.jr-body').addEventListener('change', e => { const t = e.target;
      if(t.dataset.f){ this.filter = t.value; this.render() } if(t.id === 'jrOnly'){ this.onlySym = t.checked; this.render() } if(t.dataset.per){ this.period = t.value; this.render() } });
    LC.overlays = LC.overlays || []; LC.overlays.push({ draw:(ctx, d, A) => this.drawOn(ctx, d, A) });
    this.render();
  },
  onShow(on){ if(on) this.render() },
  onSymbol(){ if(this.onlySym) this.render() },

  render(){
    if(!this.el) return;
    this.el.querySelectorAll('.jr-tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === this.tab));
    const B = this.el.querySelector('.jr-body');
    B.innerHTML = this.tab === 'list' ? this.listHtml() : this.statHtml();
  },
  listHtml(){
    const v = this.app && this.app.v; let L = this.list.slice().sort((a, b) => (b.openAt || b.at) - (a.openAt || a.at));
    if(this.filter !== 'all') L = L.filter(r => r.status === this.filter);
    if(this.onlySym && v) L = L.filter(r => r.sym === v.sym);
    const bs = this._brk = brkState(this.list);
    const banner = bs && bs.active ? `<div class="jr-brk"><b>쉬어 가는 중 · ${fmtLeft(bs.left)} 남음</b><small>오늘 연속 ${bs.n}번 손실이에요. 다음 진입은 잠깐 쉬고, 규칙대로인지 다시 보고 들어가요.</small></div>`
      : bs && bs.n > 0 && bs.n === bs.need - 1 ? `<div class="jr-brk soft"><small>오늘 연속 ${bs.n}번 손실 · 한 번 더 잃으면 ${brkCfg().mins}분 쉬어 가요</small></div>` : '';
    const head = banner + `<div class="jr-f"><select data-f="1">${[['all','전체'], ...STATUS].map(([k, n]) => `<option value="${k}" ${this.filter === k ? 'selected' : ''}>${n}</option>`).join('')}</select>
      <label class="chk"><input type="checkbox" id="jrOnly" ${this.onlySym ? 'checked' : ''}>이 종목만</label><span class="dim jr-n">${L.length}개</span></div>`;
    if(!L.length) return head + `<div class="empty">아직 기록이 없어요.<br>차트에서 <b>롱/숏 포지션</b> 도구로 진입·손절·목표를 그린 뒤<br>위쪽 막대의 <b>일지</b>를 누르거나, <b>+ 새 기록</b>으로 적어 보세요.</div>`;
    const IM = imgsAll();
    return head + L.map(r => { const c = calc(r), st = (STATUS.find(s => s[0] === r.status) || [, ''])[1];
      const res = r.status === 'closed' ? `<b class="num ${cls(c.pct)}">${c.R != null ? fmtR(c.R) : fmtP(c.pct)}</b><small class="num ${cls(c.pct)}">${fmtP(c.pct)}${c.usd != null ? ` · ${c.usd >= 0 ? '+' : '-'}$${Math.abs(c.usd) >= 1000 ? LC.fmtBig(Math.abs(c.usd)) : Math.abs(c.usd).toFixed(1)}` : ''}</small>`
        : `<span class="jr-st ${esc(r.status)}">${st}</span>${c.plan ? `<small class="dim num">계획 1:${c.plan.toFixed(2)}</small>` : ''}`;
      return `<div class="jr-row" data-id="${esc(r.id)}"><div class="jr-l"><div><b>${esc((r.sym || '').replace(/USDT$/, ''))}</b><i class="jr-side ${r.side === 'short' ? 'short' : 'long'}">${r.side === 'short' ? '숏' : '롱'}${r.lev > 1 ? ' ' + +r.lev + 'x' : ''}</i>${r.tf ? `<small class="dim">${esc(r.tf)}</small>` : ''}${IM[r.id] && IM[r.id].some(Boolean) ? `<span class="jr-cam" title="차트 그림 있음">${I('<rect x="2" y="5" width="14" height="10" rx="2"/><circle cx="9" cy="10" r="2.6"/><path d="M6.5 5l1-2h3l1 2"/>')}</span>` : ''}</div>
        <small class="dim">${r.openAt ? kst(r.openAt, { month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit' }) : ''}${(r.reasons || []).length ? ' · ' + esc(r.reasons.slice(0, 3).join(', ')) : ''}</small>
        ${(r.mistakes || []).length ? `<small class="jr-mk">${esc(r.mistakes.join(', '))}</small>` : ''}</div>
        <div class="jr-r">${res}</div><button class="jr-go" data-go="1" title="차트에서 보기">${I('<path d="M3 13l4-4 3 3 5-6"/><path d="M11 6h4v4"/>')}</button></div>` }).join('');
  },
  onClick(e){
    const row = e.target.closest('.jr-row'); if(row){ const r = this.list.find(x => x.id === row.dataset.id); if(!r) return;
      if(e.target.closest('[data-go]')) return this.goto(r); return this.edit(r) }
    const g = e.target.closest('[data-gk]'); if(g){ this.tab = 'list'; this.render() }
  },
  goto(r){ const app = this.app, v = app && app.v; if(!v) return;
    if(r.tf && r.tf !== v.tf) v.tf = r.tf;
    app.openSymbol(r.sym, r.m || 'futures');
    if(r.openAt){ const t0 = Math.floor(r.openAt / 1000), t1 = Math.floor((r.closeAt || r.openAt) / 1000);
      const tryGo = (n) => { if(v.loadedSym !== r.sym || !v.candles.length){ if(n < 20) setTimeout(() => tryGo(n + 1), 300); return }
        const d = v.drawings, a = d.tToL(t0), b = d.tToL(t1); if(a == null) return; const pad = Math.max(30, (b - a) * 0.6);
        v.chart.timeScale().setVisibleLogicalRange({ from:a - pad, to:b + pad }) };
      setTimeout(() => tryGo(0), 300) } },

  /* 기록 창 (새로 쓰기 · 고치기) */
  edit(r, pre){
    const v = this.app && this.app.v, isNew = !r;
    r = r ? JSON.parse(JSON.stringify(r)) : Object.assign({ id:uid(), at:Date.now(), sym: v ? v.sym : 'BTCUSDT', m: v ? v.market : 'futures', tf: v ? v.tf : '', side:'long', status:'open', lev:1,
      openAt:Date.now(), reasons:[], mistakes:[], inds: v ? v.inds.filter(i => !i.hidden).map(i => i.def.label) : [] }, pre || {});
    const custom = store.get('jrTags', []), chips = (all, sel, k) => all.map(t => `<button type="button" class="jr-chip ${sel.includes(t) ? 'on' : ''}" data-${k}="${esc(t)}">${esc(t)}</button>`).join('');
    const num = (id, val, ph) => `<input class="inp num" type="number" step="any" min="0" id="${id}" value="${val == null ? '' : val}" placeholder="${ph || ''}">`;
    const RU = rules(), bs = brkState(this.list);
    const html = `<div class="jf">
      ${isNew && bs && bs.active ? `<div class="jr-brk"><b>쉬어 가는 시간이에요 · ${fmtLeft(bs.left)} 남음</b><small>오늘 연속 ${bs.n}번 손실 뒤예요. 이 진입이 내 규칙에 맞는지 아래 체크리스트로 한 번 더 보세요.</small></div>` : ''}
      <div class="jf-g3"><label>종목<input class="inp" id="jfSym" value="${esc(r.sym)}" maxlength="30"></label>
        <label>방향<div class="seg jf-side"><button type="button" data-s="long" class="${r.side !== 'short' ? 'on' : ''}">롱</button><button type="button" data-s="short" class="${r.side === 'short' ? 'on' : ''}">숏</button></div></label>
        <label>상태<select class="inp" id="jfSt">${STATUS.map(([k, n]) => `<option value="${k}" ${r.status === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
      <div class="jf-g4"><label>진입가${num('jfE', r.entry)}</label><label>손절가${num('jfS', r.stop)}</label><label>목표가${num('jfT', r.target)}</label>
        <label>청산가<div class="jf-in">${num('jfX', r.exit)}<button type="button" class="jf-now" title="지금 가격으로 청산">지금</button></div></label></div>
      <div class="jf-g4"><label>규모 (USDT)${num('jfSz', r.size, '선택')}</label><label>레버리지${num('jfLv', r.lev, '1')}</label>
        <label>진입 시각<input class="inp" type="datetime-local" id="jfO" value="${toLocal(r.openAt)}"></label><label>청산 시각<input class="inp" type="datetime-local" id="jfC" value="${toLocal(r.closeAt)}"></label></div>
      <div class="jf-g4 jf-risk"><label>내 계좌 (USDT)${num('jfAc', riskCfg().acct, '위험 계산용')}</label><label>한 번에 잃어도 되는 %${num('jfRk', riskCfg().pct, '1')}</label>
        <div class="jf-sug" id="jfSug"></div></div>
      <div class="jf-calc" id="jfCalc"></div>
      <h6>단타 체크 <small class="dim">검증 결과 기반 체크리스트 · 셋업별로 30건쯤 쌓이면 승률을 필요 승률과 비교해요</small></h6>
      <div class="jf-g4 jf-chk"><label>셋업 (진입 이유 하나)<input class="inp" id="jfSu" list="jfSuL" value="${esc(r.setup || '')}" maxlength="30" placeholder="예: 돌파 실패"><datalist id="jfSuL">${setups().map(x => `<option value="${esc(x)}">`).join('')}</datalist></label>
        <label>5분봉 평균 폭 %<div class="jf-in">${num('jfR5', r.r5, '진입 직전 1시간')}<button type="button" class="jf-now" id="jfR5a" title="진입 시각 직전 1시간 5분봉의 (고가 − 저가) ÷ 종가 평균과 급등 상태를 거래소 봉으로 다시 계산해요">자동</button></div></label>
        <label>급등 상태<select class="inp" id="jfSg"><option value="">모름</option><option value="y" ${r.surge === 'y' ? 'selected' : ''}>예 (24시간 +5%, 거래대금 3배)</option><option value="n" ${r.surge === 'n' ? 'selected' : ''}>아니오</option></select></label>
        <label>계획한 익절·손절<select class="inp" id="jfKp"><option value="">고르기</option><option value="y" ${r.kept === 'y' ? 'selected' : ''}>지킴</option><option value="n" ${r.kept === 'n' ? 'selected' : ''}>안 지킴 (아래 실수 태그도)</option></select></label>
        <label>왕복 수수료 %${num('jfFee', r.fee != null ? r.fee : feeOf(r), '0.1')}</label></div>
      <div class="jf-calc jf-chkc" id="jfChk"></div>
      <h6>진입 전 체크 <small class="dim">내 규칙 중 지킨 것만 체크해요 · 분석에서 지킨 매매와 못 지킨 매매를 비교해요</small><button type="button" class="jf-now" id="jfRuEd">규칙 고치기</button></h6>
      <div class="jf-rules" id="jfRu">${RU.map((t, i) => `<label class="chk"><input type="checkbox" data-ru="${i}" ${(r.rules || []).includes(t) ? 'checked' : ''}>${esc(t)}</label>`).join('')}<span class="jf-rs dim" id="jfRs"></span></div>
      <h6>차트 그림 <small class="dim">새 기록은 지금 차트를 자동으로 담고, 청산할 때 한 장 더 담아요 · 그림은 용량이 커서 이 기기에만 저장돼요</small></h6><div class="jf-imgs" id="jfImgs"></div>
      <h6>진입 근거 <small class="dim">무엇을 보고 들어갔나요</small></h6><div class="jf-chips" id="jfR">${chips([...REASONS, ...custom], r.reasons, 'r')}<input class="inp jf-add" id="jfAdd" placeholder="+ 직접 추가 (Enter)" maxlength="20"></div>
      <h6>아쉬운 점 <small class="dim">해당하면 골라 두면 분석에 쓰여요</small></h6><div class="jf-chips" id="jfM">${chips(MISTAKES, r.mistakes, 'k')}</div>
      <div class="jf-g3"><label>그때 마음<select class="inp" id="jfMd">${MOODS.map(m => `<option ${r.mood === m ? 'selected' : ''} value="${m}">${m || '고르기'}</option>`).join('')}</select></label>
        <label>시간 단위<input class="inp" id="jfTf" value="${esc(r.tf || '')}" maxlength="6"></label>
        <label>스스로 점수<select class="inp" id="jfRt">${['', '1', '2', '3', '4', '5'].map(x => `<option ${String(r.rating || '') === x ? 'selected' : ''} value="${x}">${x ? '★'.repeat(+x) : '고르기'}</option>`).join('')}</select></label></div>
      <label class="jf-full">메모<textarea class="inp" id="jfN" rows="3" maxlength="2000" placeholder="진입 이유, 시나리오, 끝나고 느낀 점">${esc(r.note || '')}</textarea></label>
      ${r.inds && r.inds.length ? `<p class="muted jf-inds">기록할 때 켜져 있던 지표: ${esc(r.inds.join(', '))}</p>` : ''}
      <div class="row-end">${isNew ? '' : '<button class="btn" id="jfDel">지우기</button>'}<span style="flex:1"></span><button class="btn" id="jfCancel">취소</button><button class="btn pri" id="jfOk">${isNew ? '기록하기' : '저장'}</button></div></div>`;
    const IMG = (imgsAll()[r.id] || [null, null]).slice(); let imgDirty = false;
    LC.modal(isNew ? '매매 기록' : '매매 기록 고치기', html, (mb, close) => {
      const q = s => mb.querySelector(s), val = id => { const x = parseFloat(q(id).value); return isFinite(x) && x > 0 ? x : null };
      const drawImgs = () => { q('#jfImgs').innerHTML = ['진입 때', '청산 때'].map((n, i) => IMG[i]
          ? `<div class="jf-im"><img src="${esc(IMG[i])}" data-big="${i}" alt="${n} 차트"><span>${n}</span><button type="button" data-rm="${i}" title="빼기">✕</button></div>`
          : `<button type="button" class="jf-im empty" data-cap="${i}"><b>📷</b><span>${n} 차트 담기</span><small class="dim">지금 보고 있는 ${esc(r.sym)} 차트</small></button>`).join('') };
      q('#jfImgs').onclick = e => { const t = e.target, cap = t.closest('[data-cap]'), rm = t.closest('[data-rm]'), big = t.closest('[data-big]');
        if(cap){ const d = snap(q('#jfSym').value.trim().toUpperCase() || r.sym); if(d){ IMG[+cap.dataset.cap] = d; imgDirty = true; drawImgs() } else LC.toast('지금 열려 있는 차트에 이 종목이 없어요. 차트를 이 종목으로 바꾼 뒤 담아 주세요.', '', 4000) }
        if(rm){ IMG[+rm.dataset.rm] = null; imgDirty = true; drawImgs() }
        if(big) bigImg(big.src, ['진입 때', '청산 때'][+big.dataset.big] + ' · ' + r.sym) };
      drawImgs();
      /* 단타 체크: 진입 시각 직전 1시간 5분봉 평균 폭 · 급등 상태를 거래소 봉으로 (새 기록은 저절로, 고칠 때는 "자동"으로) */
      const auto = force => { if(!LC.chk) return; const sym = q('#jfSym').value.trim().toUpperCase() || r.sym, at = fromLocal(q('#jfO').value) || Date.now(), m = r.m || 'futures';
        if(force || !q('#jfR5').value) LC.chk.range5(sym, m, at).then(x => { if(x != null && document.body.contains(mb)){ q('#jfR5').value = +x.toFixed(3); read() } }).catch(() => {});
        if(force || !q('#jfSg').value) LC.chk.surge(sym, m, at).then(x => { if(x && document.body.contains(mb)){ q('#jfSg').value = x.on ? 'y' : 'n'; read() } }).catch(() => {}) };
      q('#jfR5a').onclick = () => auto(true); if(isNew) auto(false);
      const read = () => { r.sym = q('#jfSym').value.trim().toUpperCase() || r.sym; r.status = q('#jfSt').value;
        r.entry = val('#jfE'); r.stop = val('#jfS'); r.target = val('#jfT'); r.exit = val('#jfX'); r.size = val('#jfSz'); r.lev = val('#jfLv') || 1;
        r.openAt = fromLocal(q('#jfO').value); r.closeAt = fromLocal(q('#jfC').value); r.mood = q('#jfMd').value; r.tf = q('#jfTf').value.trim(); r.rating = +q('#jfRt').value || null; r.note = q('#jfN').value;
        r.rules = [...mb.querySelectorAll('#jfRu [data-ru]:checked')].map(x => RU[+x.dataset.ru]); r.ruleN = RU.length;
        q('#jfRs').innerHTML = RU.length ? `<b class="${r.rules.length === RU.length ? 'up' : r.rules.length < RU.length / 2 ? 'down' : ''}">${r.rules.length} / ${RU.length}</b> 지킴` : '';
        r.reasons = [...mb.querySelectorAll('#jfR .on')].map(b => b.dataset.r); r.mistakes = [...mb.querySelectorAll('#jfM .on')].map(b => b.dataset.k);
        r.setup = q('#jfSu').value.trim(); r.r5 = val('#jfR5'); r.surge = q('#jfSg').value; r.kept = q('#jfKp').value; { const f = parseFloat(q('#jfFee').value); r.fee = isFinite(f) && f >= 0 ? f : null }
        { const k = calc(r), sh = k.slx != null && LC.chk ? LC.chk.shakeTxt(LC.chk.shake(k.slx)) : '';
          q('#jfChk').innerHTML = [k.need != null ? `필요 승률 <b class="num">${k.need.toFixed(0)}%</b> <small class="dim">(수수료 ${k.fee}% 포함 본전)</small>` : '<span class="dim">목표가를 넣으면 필요 승률이 나와요</span>',
            k.slx != null ? `손절 폭 = 5분봉 평균 폭의 <b class="num ${k.slx < 2 ? 'down' : ''}">${k.slx.toFixed(1)}배</b> <small class="dim">흔들림에 걸릴 확률 ${sh}</small>` : '',
            k.net != null ? `수수료 뺀 결과 <b class="num ${cls(k.net)}">${fmtP(k.net)}</b>` : '', r.surge === 'y' ? `<span class="down">급등 상태에서 ${r.side === 'short' ? '숏' : '롱'}</span>` : '',
            r.kept === 'n' && !(r.mistakes || []).length ? '<span class="down">안 지킨 것을 아래 "아쉬운 점"에서 골라 두세요</span>' : ''].filter(Boolean).join('<i>·</i>') }
        if(r.exit && r.status === 'open') r.status = 'closed';
        const ac = val('#jfAc'), rk = val('#jfRk'); store.set('riskCfg', { acct:ac, pct:rk || 1 });
        const sz = sugSize(r.entry, r.stop);
        q('#jfSug').innerHTML = sz ? `<small>손절 나면 <b class="num">$${(ac * (rk || 1) / 100).toFixed(1)}</b> 잃는 규모</small><b class="num">$${sz >= 1e4 ? LC.fmtBig(sz) : sz.toFixed(0)}</b><small class="dim num">증거금 $${(sz / (r.lev || 1)).toFixed(0)} (${r.lev || 1}x)</small><button type="button" class="jf-now" id="jfUse">규모에 넣기</button>`
          : '<small class="dim">계좌와 위험 %를 넣으면 손절 폭에 맞는 진입 규모를 알려 줘요</small>';
        const use = q('#jfUse'); if(use) use.onclick = () => { q('#jfSz').value = Math.round(sz); read() };
        const c = calc(r), warn = r.entry && r.stop && ((r.side === 'long') !== (r.stop < r.entry)) ? '<span class="down">손절가가 진입가 반대쪽에 있어요</span>' : '';
        q('#jfCalc').innerHTML = [c.risk != null ? `손절까지 <b class="num">${c.risk.toFixed(2)}%</b>${r.lev > 1 ? ` <small class="dim">(증거금 ${(c.risk * r.lev).toFixed(1)}%)</small>` : ''}` : '',
          c.plan != null ? `계획 손익비 <b class="num">1 : ${c.plan.toFixed(2)}</b>` : '', c.pct != null ? `결과 <b class="num ${cls(c.pct)}">${c.R != null ? fmtR(c.R) + ' · ' : ''}${fmtP(c.pct)}</b>${c.usd != null ? ` <b class="num ${cls(c.usd)}">${c.usd >= 0 ? '+' : '-'}$${Math.abs(c.usd).toFixed(2)}</b>` : ''}` : '', warn].filter(Boolean).join('<i>·</i>') || '<span class="dim">진입가와 손절가를 넣으면 위험과 손익비를 계산해 줘요</span>' };
      mb.addEventListener('input', read); mb.addEventListener('change', read);
      q('.jf-side').onclick = e => { const b = e.target.closest('[data-s]'); if(!b) return; r.side = b.dataset.s; mb.querySelectorAll('.jf-side button').forEach(x => x.classList.toggle('on', x === b)); read() };
      mb.querySelectorAll('.jf-chips').forEach(c => c.onclick = e => { const b = e.target.closest('.jf-chip'); if(b){ b.classList.toggle('on'); read() } });
      q('#jfAdd').onkeydown = e => { if(e.key !== 'Enter') return; e.preventDefault(); const t = e.target.value.trim(); if(!t) return;
        const L = store.get('jrTags', []); if(!REASONS.includes(t) && !L.includes(t)){ L.push(t); store.set('jrTags', L.slice(-30)) }
        const ex = [...mb.querySelectorAll('#jfR .jf-chip')].find(b => b.dataset.r === t);
        if(ex) ex.classList.add('on'); else e.target.insertAdjacentHTML('beforebegin', `<button type="button" class="jr-chip jf-chip on" data-r="${esc(t)}">${esc(t)}</button>`);
        e.target.value = ''; read() };
      mb.querySelectorAll('.jr-chip').forEach(b => b.classList.add('jf-chip'));
      q('.jf-now').onclick = () => { const vv = this.app.views.find(x => x.sym === q('#jfSym').value.trim().toUpperCase() && x.last) || (this.app.v && this.app.v.sym === r.sym ? this.app.v : null);
        const px = vv && vv.last ? vv.last.close : ((this.app.tickers[r.m || 'futures'] || {})[r.sym] || {}).c; if(px){ q('#jfX').value = +(+px).toFixed(vv && vv.prec != null ? vv.prec : 6); q('#jfC').value = toLocal(Date.now()); q('#jfSt').value = 'closed'; read() } };
      if(!isNew) q('#jfDel').onclick = () => { this.list = this.list.filter(x => x.id !== r.id); imgsPut(r.id, null); close() };
      q('#jfRuEd').onclick = () => this.rulesModal();
      q('#jfCancel').onclick = close;
      q('#jfOk').onclick = () => { read(); const L = this.list.filter(x => x.id !== r.id), z = this.list.find(x => x.id === r.id);
        /* "내가 든 것"이 적는 값은 창을 연 뒤에 바뀌었을 수 있어서 지금 것으로. 손절을 고쳤으면 그 손절부터 다시 봐요 */
        if(z && z.sig){ ['rem', 'rem0', 'got0', 'sl', 'tg', 'td', 'x', 'b0', 'late', 'free', 'add', 'ad0'].forEach(k => { if(k in z) r[k] = z[k]; else delete r[k] }); if(z.stop !== r.stop) delete r.sl }
        r.upd = LC.after((z || r).upd || (z || r).closeAt || (z || r).at); L.push(r);
        if(r.setup && !setups().includes(r.setup)) store.set('jrSetups', [...store.get('jrSetups', []), r.setup].slice(-20));
        const wasClosed = !isNew && (this.list.find(x => x.id === r.id) || {}).status === 'closed';
        if(isNew && !IMG[0] && !pre?.noShot){ const d = snap(r.sym); if(d){ IMG[0] = d; imgDirty = true } }
        if(r.status === 'closed' && !wasClosed && !IMG[1] && (!isNew || IMG[0])){ const d = snap(r.sym); if(d && d !== IMG[0]){ IMG[1] = d; imgDirty = true } }
        const b0 = brkState(this.list);
        this.list = L; const b1 = brkState(this.list);
        if(b1 && b1.active && !(b0 && b0.active)) setTimeout(() => LC.toast(`오늘 연속 ${b1.n}번 손실이에요. ${brkCfg().mins}분 쉬어 가요. 차트에서 잠깐 떨어져 보세요.`, 'alert', 9000), 400);
        if(imgDirty) imgsPut(r.id, IMG[0] || IMG[1] ? IMG : null).then(() => this.render()); close();
        LC.toast(isNew ? '매매 일지에 기록했어요' : '저장했어요', 'ok', 2500); if(isNew && this.app) this.app.showPanel && this.app.showPanel('journal') };
      read();
    }, 'wide');
  },
  rulesModal(){
    LC.modal('내 매매 규칙', `<p class="muted" style="margin:0 0 8px">한 줄에 하나씩, 진입 전에 꼭 확인할 것을 적어요 (12개까지). 기록 창에서 지킨 것만 체크하면 분석에서 지킨 매매와 못 지킨 매매를 비교해 줘요.</p>
      <textarea class="inp" id="ruTa" rows="8" maxlength="600">${esc(rules().join('\n'))}</textarea><div class="row-end"><button class="btn" id="ruDef">기본으로</button><span style="flex:1"></span><button class="btn pri" id="ruOk">저장</button></div>`, (mb, close) => {
      mb.querySelector('#ruDef').onclick = () => { mb.querySelector('#ruTa').value = DEF_RULES.join('\n') };
      mb.querySelector('#ruOk').onclick = () => { const L = [...new Set(mb.querySelector('#ruTa').value.split('\n').map(x => x.trim().slice(0, 40)).filter(Boolean))].slice(0, 12);
        store.set('jrRules', L); close(); LC.toast('규칙을 저장했어요. 새로 여는 기록 창부터 보여요', 'ok', 2500) } }, 'mid') },
  brkModal(){ const c = brkCfg();
    LC.modal('연속 손실 브레이크', `<p class="muted" style="margin:0 0 10px">오늘(한국 시간) 연달아 정한 횟수만큼 손실로 끝나면, 마지막 청산부터 정한 시간 동안 일지와 기록 창에 "쉬어 가기"를 띄워요. 감정 매매를 막는 장치예요.</p>
      <label class="chk"><input type="checkbox" id="bkOn" ${c.on ? 'checked' : ''}> 켜기</label>
      <div class="jf-g3" style="margin-top:10px"><label>연속 손실<select class="inp" id="bkN">${[2, 3, 4, 5].map(n => `<option ${c.n === n ? 'selected' : ''} value="${n}">${n}번</option>`).join('')}</select></label>
      <label>쉬는 시간<select class="inp" id="bkM">${[15, 30, 60, 120, 240].map(n => `<option ${c.mins === n ? 'selected' : ''} value="${n}">${n >= 60 ? n / 60 + '시간' : n + '분'}</option>`).join('')}</select></label></div>
      <div class="row-end"><span style="flex:1"></span><button class="btn pri" id="bkOk">저장</button></div>`, (mb, close) => {
      mb.querySelector('#bkOk').onclick = () => { store.set('jrBrk', { on: mb.querySelector('#bkOn').checked, n: +mb.querySelector('#bkN').value, mins: +mb.querySelector('#bkM').value }); close(); this.render() } }, 'mid') },
  /* 포지션 작도에서 바로 기록 */
  /* 진입 계획 카드용: 끝난 매매의 수수료 뺀 승률 (setup을 주면 그 셋업만) */
  winOf(setup){ const C = this.list.filter(x => x.status === 'closed' && x.entry && x.exit && (!setup || x.setup === setup)), w = C.filter(x => calc(x).net > 0).length; return { n: C.length, win: C.length ? w / C.length * 100 : null } },
  fromPos(it, v){
    const e = it.pts[0].p, s = it.pts[1].p, t = it.pts[2] ? it.pts[2].p : e + 2 * (e - s);
    const old = it.jid && this.list.find(x => x.id === it.jid);
    if(old) return this.edit(old);
    const id = uid(); it.jid = id; v.drawings.save();
    const K = LC.plan && LC.plan.kc && LC.plan.kc.k === v.market + '|' + v.sym ? LC.plan.kc : null, sg = K && K.sg;
    this.edit(null, { id, sym:v.sym, m:v.market, tf:v.tf, side: t > e ? 'long' : 'short', entry:+e.toFixed(v.prec), stop:+s.toFixed(v.prec), target:+t.toFixed(v.prec), openAt: it.pts[0].t * 1000, status:'open',
      ...(K && K.r5 > 0 ? { r5: +K.r5.toFixed(3) } : {}), ...(sg ? { surge: sg.on ? 'y' : 'n' } : {}), ...(K && K.fee != null ? { fee: +K.fee.toFixed(3) } : {}) });
  },
  importPaper(){
    const P = (store.get('paper', {}) || {}).hist || [], L = this.list, have = new Set(L.filter(x => x.src).map(x => x.src)); let n = 0;
    P.forEach(h => { const src = 'paper:' + h.t + ':' + h.sym; if(have.has(src)) return; n++;
      L.push({ id:uid(), src, at:Date.now(), sym:h.sym, m:'futures', side:h.side, lev:h.lev, entry:h.entry, exit:h.exit, status:'closed', closeAt:h.t, openAt:h.t, reasons:[], mistakes:[], note:'가상 매매에서 가져옴 (' + (h.reason || '') + ')' }) });
    this.list = L; LC.toast(n ? `가상 매매 기록 ${n}개를 가져왔어요` : '새로 가져올 가상 매매 기록이 없어요', 'ok', 3000);
  },
  csv(){
    const H = ['종목','방향','상태','진입가','손절가','목표가','청산가','규모','레버리지','진입 시각','청산 시각','R','손익%','손익USDT','진입 근거','아쉬운 점','마음','점수','메모','셋업','5분봉 평균 폭%','손절 배수','급등','계획 지킴','왕복 수수료%','수수료 뺀 손익%','필요 승률%'];
    const q = x => '"' + String(x == null ? '' : x).replace(/"/g, '""') + '"';
    const rows = this.list.map(r => { const c = calc(r); return [r.sym, r.side === 'short' ? '숏' : '롱', r.status, r.entry, r.stop, r.target, r.exit, r.size, r.lev, r.openAt ? kst(r.openAt) : '', r.closeAt ? kst(r.closeAt) : '',
      c.R != null ? c.R.toFixed(3) : '', c.pct != null ? c.pct.toFixed(3) : '', c.usd != null ? c.usd.toFixed(2) : '', (r.reasons || []).join('|'), (r.mistakes || []).join('|'), r.mood, r.rating, r.note,
      r.setup || '', r.r5 != null ? r.r5 : '', c.slx != null ? c.slx.toFixed(2) : '', r.surge === 'y' ? '예' : r.surge === 'n' ? '아니오' : '', r.kept === 'y' ? '지킴' : r.kept === 'n' ? '안 지킴' : '', c.fee, c.net != null ? c.net.toFixed(3) : '', c.need != null ? c.need.toFixed(1) : ''].map(q).join(',') });
    const u = URL.createObjectURL(new Blob(['\ufeff' + [H.map(q).join(','), ...rows].join('\n')], { type:'text/csv' })); LC.download('매매일지.csv', u); setTimeout(() => URL.revokeObjectURL(u), 5000);
  },

  /* 분석 */
  statHtml(){
    const now = Date.now(), cut = { all:0, '90':90, '30':30, '7':7 }[this.period] || 0;
    const C = this.list.filter(r => r.status === 'closed' && r.entry && r.exit && (!cut || (r.closeAt || r.openAt || r.at) >= now - cut * 864e5))
      .sort((a, b) => (a.closeAt || a.openAt || a.at) - (b.closeAt || b.openAt || b.at)).map(r => ({ r, c:calc(r) }));
    const per = `<div class="jr-f"><select data-per="1">${[['all','전체 기간'],['90','최근 90일'],['30','최근 30일'],['7','최근 7일']].map(([k, n]) => `<option value="${k}" ${this.period === k ? 'selected' : ''}>${n}</option>`).join('')}</select><span class="dim jr-n">끝난 매매 ${C.length}개</span></div>`;
    if(!C.length) return per + '<div class="empty">끝난 매매(청산가가 적힌 기록)가 생기면 여기서 승률, 손익비, 잘 되는 근거와 반복되는 실수를 보여 줘요.</div>';
    const S = list => { const n = list.length, w = list.filter(x => x.c.pct > 0), l = list.filter(x => x.c.pct <= 0), Rs = list.filter(x => x.c.R != null);
      const avg = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
      return { n, win: w.length / n * 100, avgP: avg(list.map(x => x.c.pct)), avgR: Rs.length ? avg(Rs.map(x => x.c.R)) : null, rN: Rs.length,
        aw: avg(w.map(x => x.c.pct)), al: avg(l.map(x => x.c.pct)), usd: list.some(x => x.c.usd != null) ? list.reduce((s, x) => s + (x.c.usd || 0), 0) : null } };
    const T = S(C); let streak = 0, worst = 0; C.forEach(x => { streak = x.c.pct <= 0 ? streak + 1 : 0; worst = Math.max(worst, streak) });
    const kept = C.filter(x => !(x.r.mistakes || []).includes('손절 안 지킴')).length / C.length * 100;
    const plans = C.filter(x => x.c.plan != null), planAvg = plans.length ? plans.reduce((s, x) => s + x.c.plan, 0) / plans.length : null;
    const kpi = (n, v, c, sub) => `<div class="jk"><small>${n}</small><b class="num ${c || ''}">${v}</b>${sub ? `<small class="dim">${sub}</small>` : ''}</div>`;
    const kpis = `<div class="jks">${kpi('승률', T.win.toFixed(0) + '%', '', `${C.filter(x => x.c.pct > 0).length}승 ${C.filter(x => x.c.pct <= 0).length}패`)}
      ${kpi('평균 결과', T.avgR != null ? fmtR(T.avgR) : fmtP(T.avgP), cls(T.avgR != null ? T.avgR : T.avgP), T.avgR != null ? '한 번 매매당 (손절폭 = 1R)' : '한 번 매매당')}
      ${kpi('손익비', T.aw != null && T.al ? (T.aw / Math.abs(T.al)).toFixed(2) : '-', '', '평균 수익 ÷ 평균 손실')}
      ${kpi(T.usd != null ? '총 손익' : '총 손익 %', T.usd != null ? (T.usd >= 0 ? '+$' : '-$') + Math.abs(T.usd).toFixed(1) : fmtP(C.reduce((s, x) => s + x.c.pct, 0)), cls(T.usd != null ? T.usd : T.avgP))}
      ${kpi('최대 연속 손실', worst + '번')}${kpi('손절 지킨 비율', kept.toFixed(0) + '%', kept >= 90 ? 'up' : kept < 70 ? 'down' : '')}
      ${planAvg != null ? kpi('계획 손익비 평균', '1 : ' + planAvg.toFixed(2)) : ''}
      ${(() => { const W = C.filter(x => x.r.ruleN); if(!W.length) return ''; const f = W.filter(x => x.r.rules.length >= x.r.ruleN).length / W.length * 100; return kpi('규칙 모두 지킨 비율', f.toFixed(0) + '%', f >= 80 ? 'up' : f < 50 ? 'down' : '', `체크한 매매 ${W.length}개 중`) })()}</div>`;
    /* 누적 손익 곡선 */
    let acc = 0; const pts = [0, ...C.map(x => acc += (x.c.R != null && T.rN === C.length ? x.c.R : x.c.pct))], lo = Math.min(...pts), hi = Math.max(...pts), W = 300, H = 70;
    const xy = pts.map((p, i) => `${(i / (pts.length - 1 || 1) * W).toFixed(1)},${(H - (p - lo) / ((hi - lo) || 1) * (H - 6) - 3).toFixed(1)}`).join(' '), z = H - (0 - lo) / ((hi - lo) || 1) * (H - 6) - 3;
    const curve = `<h6>누적 결과 <small class="dim">${T.rN === C.length ? 'R 기준' : '% 기준'}</small></h6><svg class="jr-eq" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><line x1="0" x2="${W}" y1="${z}" y2="${z}" stroke="var(--line2)" stroke-dasharray="3 3"/><polyline points="${xy}" fill="none" stroke="var(--${acc >= 0 ? 'up' : 'down'})" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>`;
    /* 묶어 보기 */
    const grp = keyFn => { const m = new Map(); C.forEach(x => [].concat(keyFn(x.r) || []).forEach(k => { if(k === '' || k == null) return; if(!m.has(k)) m.set(k, []); m.get(k).push(x) }));
      return [...m.entries()].map(([k, l]) => ({ k, ...S(l) })).sort((a, b) => b.n - a.n) };
    const HOUR = r => { const h = +kst(r.openAt || r.closeAt || r.at, { hour:'2-digit' }).replace(/\D/g, '') % 24; return h < 6 ? '새벽 (0~6시)' : h < 12 ? '오전 (6~12시)' : h < 18 ? '오후 (12~18시)' : '저녁 (18~24시)' };
    const DAY = r => '일월화수목금토'[new Date(new Date(r.openAt || r.closeAt || r.at).toLocaleString('en-US', { timeZone:'Asia/Seoul' })).getDay()] + '요일';
    const G = { '진입 근거': grp(r => r.reasons), '아쉬운 점': grp(r => r.mistakes && r.mistakes.length ? r.mistakes : ['없음']), '방향': grp(r => r.side === 'short' ? '숏' : '롱'),
      '시간대': grp(HOUR), '요일': grp(DAY), '종목': grp(r => (r.sym || '').replace(/USDT$/, '')), '시간 단위': grp(r => r.tf), '그때 마음': grp(r => r.mood),
      '진입 전 체크': grp(r => !r.ruleN ? null : r.rules.length >= r.ruleN ? '규칙 모두 지킴' : '규칙 일부 못 지킴'),
      '빠뜨린 규칙': grp(r => !r.ruleN ? null : rules().filter(t => !r.rules.includes(t))),
      '급등 상태': grp(r => r.surge === 'y' ? '급등 상태' : r.surge === 'n' ? '평소' : null), '계획한 익절·손절': grp(r => r.kept === 'y' ? '지킴' : r.kept === 'n' ? '안 지킴' : null),
      '손절 폭 (5분봉 평균 폭의 배수)': grp(r => { const k = calc(r).slx; return k == null ? null : k < 2 ? '2배 아래' : k < 3 ? '2~3배' : k < 4 ? '3~4배' : '4배 이상' }) };
    const metric = g => g.avgR != null && g.rN === g.n ? g.avgR : g.avgP, mfmt = g => g.avgR != null && g.rN === g.n ? fmtR(g.avgR) : fmtP(g.avgP);
    const table = (name, rows) => rows.length ? `<h6>${name}</h6><div class="jt"><div class="jt-h"><span></span><span>횟수</span><span>승률</span><span>평균</span></div>${rows.slice(0, 8).map(g => `<div class="jt-r"><span>${esc(g.k)}</span><span class="num">${g.n}</span><span class="num">${g.win.toFixed(0)}%</span><span class="num ${cls(metric(g))}">${mfmt(g)}</span></div>`).join('')}</div>` : '';
    /* 장점 · 단점 짚어 주기 */
    const tips = [], cand = [];
    ['진입 근거','방향','시간대','요일','종목','시간 단위','그때 마음'].forEach(n => G[n].filter(g => g.n >= 3).forEach(g => cand.push({ ...g, gn:n, m:metric(g) })));
    const best = cand.filter(g => g.m > 0).sort((a, b) => b.m - a.m).slice(0, 2), worstG = cand.filter(g => g.m < 0).sort((a, b) => a.m - b.m).slice(0, 2);
    best.forEach(g => tips.push(`<li class="good"><b>키울 점</b> ${esc(g.gn)} '${esc(g.k)}' 매매가 잘 돼요. ${g.n}번 · 승률 ${g.win.toFixed(0)}% · 평균 ${mfmt(g)}</li>`));
    worstG.forEach(g => tips.push(`<li class="bad"><b>고칠 점</b> ${esc(g.gn)} '${esc(g.k)}' 매매에서 잃고 있어요. ${g.n}번 · 승률 ${g.win.toFixed(0)}% · 평균 ${mfmt(g)}</li>`));
    const mk = G['아쉬운 점'].filter(g => g.k !== '없음').sort((a, b) => b.n - a.n)[0], clean = G['아쉬운 점'].find(g => g.k === '없음');
    if(mk) tips.push(`<li class="bad"><b>반복되는 실수</b> '${esc(mk.k)}' ${mk.n}번, 그때 평균 ${mfmt(mk)}${clean ? `. 실수 없이 한 매매는 평균 ${mfmt(clean)}이에요` : ''}</li>`);
    if(T.aw != null && T.al && T.win < 50 && T.aw / Math.abs(T.al) < 1) tips.push('<li class="bad"><b>구조</b> 승률도 50%가 안 되고 손익비도 1보다 낮아요. 목표를 더 멀리 두거나 진입을 더 골라 보세요.</li>');
    if(planAvg != null && T.aw != null && T.al && T.aw / Math.abs(T.al) < planAvg * 0.6) tips.push(`<li class="bad"><b>계획과 실제</b> 계획 손익비는 1:${planAvg.toFixed(2)}인데 실제는 ${(T.aw / Math.abs(T.al)).toFixed(2)}이에요. 목표 전에 일찍 나오거나 손절을 늦게 하고 있을 수 있어요.</li>`);
    { const g = G['진입 전 체크'], ok = g.find(x => x.k === '규칙 모두 지킴'), no = g.find(x => x.k === '규칙 일부 못 지킴');
      if(ok && no && ok.n >= 3 && no.n >= 3) tips.push(`<li class="${metric(ok) > metric(no) ? 'good' : ''}"><b>규칙</b> 규칙을 다 지킨 매매는 평균 ${mfmt(ok)} (승률 ${ok.win.toFixed(0)}%), 못 지킨 매매는 평균 ${mfmt(no)} (승률 ${no.win.toFixed(0)}%)예요.${metric(ok) > metric(no) ? ' 규칙이 돈을 벌어 주고 있어요.' : ' 규칙 자체를 다시 볼 때일 수 있어요.'}</li>`);
      const miss = G['빠뜨린 규칙'].filter(x => x.n >= 3 && metric(x) < 0).sort((a, b) => metric(a) - metric(b))[0];
      if(miss) tips.push(`<li class="bad"><b>자주 빠뜨리는 규칙</b> '${esc(miss.k)}' 규칙을 빠뜨린 매매가 ${miss.n}번이고, 그때 평균 ${mfmt(miss)}예요.</li>`) }
    /* 단타 체크: 셋업별 승률(수수료 뺀)을 그 셋업 매매들의 필요 승률 평균과 비교 (30건부터 판정) */
    const SU = (() => { const m = new Map(); C.forEach(x => { const k = x.r.setup; if(!k) return; if(!m.has(k)) m.set(k, []); m.get(k).push(x) });
      return [...m.entries()].map(([k, l]) => { const w = l.filter(x => x.c.net > 0).length, nd = l.filter(x => x.c.need != null); return { k, n: l.length, win: w / l.length * 100, need: nd.length ? nd.reduce((a, x) => a + x.c.need, 0) / nd.length : null } }).sort((a, b) => b.n - a.n) })();
    const suV = g => g.need == null ? ['dim', '목표가 없음'] : g.n < 30 ? ['dim', `${30 - g.n}건 더`] : g.win >= g.need ? ['up', '계속'] : ['down', '그만둘 셋업'];
    const suT = SU.length ? `<h6>셋업별 승률 대 필요 승률 <small class="dim">승률은 수수료 뺀 결과로, 필요 승률은 그 셋업 매매들의 계획 익절·손절로 · 30건부터 판정</small></h6><div class="jt jt5"><div class="jt-h"><span></span><span>횟수</span><span>승률</span><span>필요</span><span>판정</span></div>${SU.slice(0, 10).map(g => { const [c2, t] = suV(g); return `<div class="jt-r"><span>${esc(g.k)}</span><span class="num">${g.n}</span><span class="num ${g.need != null ? (g.win >= g.need ? 'up' : 'down') : ''}">${g.win.toFixed(0)}%</span><span class="num">${g.need != null ? g.need.toFixed(0) + '%' : '-'}</span><span class="${c2}">${t}</span></div>` }).join('')}</div>` : '';
    SU.filter(g => g.n >= 30 && g.need != null && g.win < g.need).forEach(g => tips.push(`<li class="bad"><b>그만둘 셋업</b> '${esc(g.k)}' ${g.n}번 · 수수료 뺀 승률 ${g.win.toFixed(0)}%가 필요 승률 ${g.need.toFixed(0)}%보다 낮아요. 할수록 손실인 셋업이에요.</li>`));
    if(C.length < 10) tips.push(`<li><b>참고</b> 끝난 매매가 ${C.length}개예요. 10개, 30개가 넘을수록 분석이 믿을 만해져요. 같은 묶음이 3번 넘게 나와야 키울 점·고칠 점에 떠요.</li>`);
    return per + kpis + curve + (tips.length ? `<h6>짚어 주기</h6><ul class="jr-tips">${tips.join('')}</ul>` : '') + suT + Object.entries(G).map(([n, rows]) => table(n, rows)).join('');
  },

  /* 차트 위에 진입(▲▼)과 청산(●)을 점선으로 이어 보여 줘요 */
  drawOn(ctx, d, A){
    if(!this.show || !d.v || d.v.replay) return;
    const L = this.list.filter(r => r.sym === d.v.sym && r.entry && r.openAt && r.status !== 'cancel'); if(!L.length) return;
    ctx.save(); ctx.setLineDash([]);
    L.forEach(r => { const x0 = d.tToX(r.openAt / 1000), y0 = d.pToY(r.entry); if(x0 == null || y0 == null) return;
      const long = r.side !== 'short', c = calc(r), col = r.status === 'closed' ? (c.pct > 0 ? '#5b9cf6' : '#f0616d') : '#f0b90b';
      if(r.status === 'closed' && r.exit && r.closeAt){ const x1 = d.tToX(r.closeAt / 1000), y1 = d.pToY(r.exit);
        if(x1 != null && y1 != null){ ctx.strokeStyle = col; ctx.globalAlpha = .8; ctx.setLineDash([4, 3]); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); ctx.setLineDash([]);
          ctx.globalAlpha = 1; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x1, y1, 4, 0, 7); ctx.fill();
          d.label(ctx, c.R != null ? fmtR(c.R) : fmtP(c.pct), x1 + 7, y1, col, '#0b0c0f') } }
      ctx.globalAlpha = 1; ctx.fillStyle = long ? '#5b9cf6' : '#f0616d'; ctx.beginPath();
      if(long){ ctx.moveTo(x0, y0 + 3); ctx.lineTo(x0 - 6, y0 + 12); ctx.lineTo(x0 + 6, y0 + 12) } else { ctx.moveTo(x0, y0 - 3); ctx.lineTo(x0 - 6, y0 - 12); ctx.lineTo(x0 + 6, y0 - 12) }
      ctx.closePath(); ctx.fill();
      const sl = r.sig && r.sl > 0 ? r.sl : r.stop, tg = r.sig && r.tg !== undefined ? r.tg : r.target;   /* "내가 든 것"이면 옮긴 손절과 다음 목표 */
      if(r.status === 'open' && sl){ const ys = d.pToY(sl); if(ys != null){ ctx.strokeStyle = '#f0616d'; ctx.globalAlpha = .7; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(x0, ys); ctx.lineTo(A.w, ys); ctx.stroke(); ctx.setLineDash([]) } }
      if(r.status === 'open' && tg){ const yt = d.pToY(tg); if(yt != null){ ctx.strokeStyle = '#5b9cf6'; ctx.globalAlpha = .7; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(x0, yt); ctx.lineTo(A.w, yt); ctx.stroke(); ctx.setLineDash([]) } }
    });
    ctx.restore();
  }
};
LC.journal = J; imgsLoad();
LC.onStore(/^journal$/, () => { imgsLoad(); J.app && J.app.views.forEach(x => x.drawings && x.drawings.updateBar()) });   /* 다른 창에서 적거나 고치면 여기 목록도 (imgsLoad가 다시 그려요) */
LC.panels.push(J);
})();
