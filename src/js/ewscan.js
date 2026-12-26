/* 오른쪽 창 "타점": 엘리엇 타점 스캐너 v3.4. "엘리엇 타점 표시기"의 엄선 규칙 ①②③④⑥⑦(⑤는 켰을 때)를 거래대금 상위 80개 코인 4시간봉에 한꺼번에 돌려
   지금 걸어 둘 주문(장세에 맞는 것만)과, 이미 체결됐거나 신호가 나왔지만 지금 들어가도 되는 자리(늦은 진입)를 보여요. ⑥은 걸어 둘 주문이 없고 봉이 끝날 때 나오는 신호예요. 롱(①②)에는 등급(A급/B급)이 붙어요. 원본 파인 "엘리엇 타점 스캐너"를 옮긴 것.
   알림은 두 때에 와요. 봉이 열리고 1분 뒤: 장세 · 알트 상태 변경, 하루 첫 봉(오전 9시)이면 걸어 둘 주문 · 뺄 주문 · 지금 들어가도 되는 자리 정리, 월요일이면 주간 상태도. 봉이 끝난 뒤: 체결 · ⑥ 신호 · 새 대기 주문 · 취소.
   창을 열었을 때(또는 알림을 켰을 때)만 봉을 받아요. */
(() => {
const { esc, store } = LC;
/* 바이낸스 선물 30일 거래대금 상위 80종목 (원본 스캐너의 네 묶음, 2026-12-20 기준, 금속 · 주식 연동 상품 제외) */
const COINS = 'BTC ETH ZEC SOL XRP HYPE EVAA NEAR BNB DOGE 1000PEPE BTW EDEN STRK ENA FIGHT RIVER SUI INIT ADA UNI TRUMP BLESS LINK POWER PIEVERSE MMT WLD TAO AAVE ZETA LTC AVAX BULLA WLFI XMR PUMP AKE AT FIL BCH INJ ALGO MEME LISTA VVV ARB IDOL PORTAL LIT BIGTIME XLM TRX FRAX CKB EUL ONDO IOTX DOT SKYAI ICNT FET ELSA ASTER QNT MANTRA XPL ZRO HBAR BARD ACE 1000SHIB APT ARIA OP MON SSV TIA PENGU VANA'.split(' ').map(b => b + 'USDT');
const nm = s => s.replace(/^1000/, '').replace(/USDT$/, ''), CODE = { 1:'① 돌파 롱', 2:'② 눌림 롱', 3:'③ 이탈 숏', 4:'④ 반등 숏', 5:'⑤ 5파 끝 숏', 6:'⑥ 낮은 고점 숏', 7:'⑦ ABC 끝 숏' }, NO = { 1:'①', 2:'②', 3:'③', 4:'④', 5:'⑤', 6:'⑥', 7:'⑦' };
const REG = ['', '회복장', '상승장', '조정장', '하락장'];
const gT = g => g === 1 ? ' A급' : g === 2 ? ' B급' : '', fmtP = x => (x >= 0 ? '+' : '') + x.toFixed(1) + '%', px = x => LC.fmtPx(x), num = (x, d) => x == null || x === '' || !isFinite(+x) ? d : +x, f2 = x => String(+x.toFixed(2));
const up = x => x.code <= 2, OLD = 18;   /* OLD = "지난 체결도"를 켰을 때 보여 줄 봉 수 (3일) */
/* 거는 방법 · 손절과 익절과 크기 · 늦은 진입 한도. w = 들어가는 가격 기준 손절폭(%), size = 포지션(계좌의 %) */
const HOW = { 1:'넘으면 진입', 2:'지정가', 3:'깨면 진입', 4:'지정가', 7:'지정가' };
const actT = q => q.code === 1 ? '넘으면 롱' : q.code === 3 ? '깨면 숏' : up(q) ? '지정가 롱' : '지정가 숏';   /* 131.40 지정가 롱 · 57,620 깨면 숏 */
const legs = (x, w = x.w, size = x.size) => `손절 ${px(x.stop)} (${w.toFixed(1)}%) · 익절1 ${px(x.t1)} · 익절3 ${px(x.t3)}${x.keep ? '까지 보유' : ''} · 위험 ${f2(size * w / 100)}%면 포지션은 계좌의 ${size.toFixed(1)}%${x.code === 3 && w > 25 ? ' ※ 손절폭이 넓은 자리(과거 평균 +0.4R)' : ''}`;
const limT = x => `${px(x.lim)} ${up(x) ? '이하면' : '이상이면'}`;
/* ⑤⑥은 걸어 둔 주문이 체결되는 것이 아니라 봉이 끝날 때 나오는 신호예요 (그 봉의 마감가에 진입) */
const sgn = x => x.code === 5 || x.code === 6, did = x => sgn(x) ? '신호' : '체결', inT = x => sgn(x) ? '이 봉 마감가' : '진입';
/* 이미 늦은 체결에 적을 까닭 (원본과 같은 순서로 봐요) */
const WHY = { hit:'손절이나 익절1에 이미 닿음', reg:'장세가 바뀜', old:'나온 지 오래됨', far:'늦음, 가격이 이미 많이 움직임', near:'늦음, 손절에 너무 가까움' };
/* 새 판의 기본값으로 한 번만 바꿔요. v3.2: 이미 늦은 체결은 숨김 (예전 기본값은 최근 신호 12봉). v3.3: 롱은 A급만 */
{ const c = store.get('ewScan', null); if(c && !(c.v32 && c.v33)){ if(!c.v32) c.recent = 0; c.aOnly = true; c.v32 = c.v33 = 1; store.set('ewScan', c) } }
const P = {
  id:'ews', label:'엘리엇 타점 스캐너', icon:'<path d="M3 17l4-7 4 4 4-9 6 12"/><circle cx="15" cy="5" r="1.6"/>',
  cfg: Object.assign({ alert:false, day:true, week:true, src:'80', strict:true, aOnly:true, all:false, recent:0, v32:1, v33:1 }, store.get('ewScan', {})), rows: null, at: 0, busy: false, fresh: true, seen: store.get('ewSeen', {}),
  num(){ return +this.cfg.src || 80 },   /* 예전 설정(주요 20개)은 80개로 */
  save(){ store.set('ewScan', this.cfg) },
  params(){ const v = this.app && this.app.v, i = v && v.inds.find(x => x.key === 'EWS' && !x._tmp); return { ...LC.IND.DEFS.EWS.params, ...(i ? i.params : {}), longGrade: this.cfg.aOnly ? 1 : 0 } },
  coins(){ const base = COINS.slice(0, this.num()); if(this.cfg.src !== 'my') return base; const L = LC.panels.find(x => x.id === 'list'), fav = (L && L.favs ? L.favs('futures') : store.get('favs_futures', [])).filter(s => s && /USDT$/.test(s) && !s.includes(':')); return fav.length ? [...new Set(fav)].slice(0, 30) : base },
  mount(el, app){
    this.el = el; this.app = app; const C = this.cfg, chk = (k, t, tip, on = C[k]) => `<label class="chk" title="${tip}"><input type="checkbox" data-c="${k}" ${on ? 'checked' : ''}>${t}</label>`;
    el.innerHTML = `<div class="flow-ctl tb-ctl"><span class="seg"><button data-src="20" title="바이낸스 선물 거래대금 상위 20개">상위 20</button><button data-src="40" title="바이낸스 선물 거래대금 상위 40개">40</button><button data-src="80" title="바이낸스 선물 거래대금 상위 80개. 원본은 넓게 볼수록 결과가 나았어요 (80개 연 +86%, 40개 +62%, 20개 +35%)">80</button><button data-src="my">내 목록</button></span>
        ${chk('strict', '엄선', '장세와 거래량 조건을 통과한 자리만 보여요 (원본 기본값)')}${chk('aOnly', 'A급만', '롱은 A급(알트가 BTC보다 뒤처진 구간)만 보여 주고 알려요. B급 롱은 2024년 이후 상위 80종목 평균이 -0.2R이었고, 0.5배로 넣어도 결과가 거의 같았어요 (연 +86% → +89%, 2024년 이후만 보면 같음). 끄면 B급도 나와요')}
        ${chk('old', '늦은 체결도', '이미 손절이나 익절1에 닿았거나 많이 움직여서 지금 들어가기엔 늦은 체결도 3일치를 보여요 (원본 기본값은 숨김)', C.recent > 0)}${chk('all', '전부 보기', '걸어 둘 주문이나 들어가도 되는 자리가 없는 코인도 표에 보여요')}
        ${chk('alert', '새 타점 알림', '사이트가 열려 있는 동안 4시간봉이 끝날 때마다, 그리고 20분마다 확인해서 체결 · ⑥ 신호 · 새 대기 주문 · 취소 · 장세 변경을 알려요')}${chk('day', '오전 9시 정리', '알림을 켰을 때, 하루가 바뀌는 오전 9시 직후에 걸어 둘 주문 · 빼야 할 주문 · 지금 들어가도 되는 자리를 한 번에 정리해서 알려요')}${chk('week', '월요일 상태', '알림을 켰을 때, 신호가 없어도 월요일 오전 9시 직후에 지금 장세와 BTC 일봉이 얼마에 마감하면 신호가 켜지는지를 알려요. 알림이 살아 있는지도 확인돼요')}
        <button class="hb" data-a="reload" title="지금 다시 받기">새로고침</button></div>
      <div class="tb-head"></div><div class="feed tb-feed"></div>
      <details class="tb-foot muted"><summary>이 표 읽는 법</summary>엘리엇 타점 표시기의 ①②③④⑥⑦(⑤는 켰을 때) 규칙을 각 코인의 4시간봉(최근 1,000봉)에 그대로 돌린 결과예요. "걸어 둘 주문"은 지금 장세에 맞는 대기 주문이에요. ①은 그 가격을 넘으면, ③은 깨면 들어가는 역지정가이고 나머지는 지정가예요. ⑥은 걸어 둘 주문이 없어요. 봉이 끝날 때 신호가 나오면 바로 시장가로 들어가요. "지금 들어가도 되는 자리"는 이미 체결됐거나 신호가 나왔는데 놓친 타점이에요. 나온 지 3일 안이고, 손절과 익절1에 닿기 전이고, 가격이 손절폭의 절반 넘게 달아나지 않았고, 장세가 그대로일 때만 나와요. 손절과 익절은 원래 가격 그대로 두고 포지션 크기만 지금 가격으로 다시 계산해요(처음 계획의 1.5배까지만). 원본에서는 오전 9시에 하루 한 번만 확인하면서 놓친 자리를 넘기면 연 +55%, 늦은 진입까지 챙기면 +89%로 알림에 바로 대응할 때(+86%)와 비슷했어요. 장세는 BTC 현물 일봉이 50일·200일 평균 위인지(전일 확정)로 정해요. 회복장과 상승장에서는 알트가 BTC보다 뒤처졌는지로 방향을 갈라요. 메이저 알트 12종의 30일 수익률이 BTC보다 4% 넘게 뒤처졌으면 롱 ① 돌파·② 눌림을 보고(A급, 거래량 조건 불문), 뒤처지지 않았으면 회복장은 쉬고 상승장은 ⑥ 낮은 고점 숏을 봐요(BTC, 최근 7일에 10% 넘게 빠진 코인, 익절1 손익비가 2보다 작은 자리는 제외). 조정장은 ④ 반등·⑦ ABC 끝 숏만 봐요. 하락장은 쉬다가 BTC가 전일 종가로 30일 신저가를 쓴 날만 ③ 이탈 숏(최근 7일 하락이 10% 안쪽인 코인)을 봐요. 알트가 뒤처지지 않은 구간의 롱은 B급(거래량 조건 통과)이고, 2024년 이후 평균이 마이너스라 기본으로 숨겨요. "바뀌는 가격"은 오늘 BTC 일봉이 얼마 위나 아래로 마감하면 내일 무엇이 켜지는지예요. 원본 검증(선물 674종목)은 회복장 ①과 ②의 A급 690건 평균 +2.5R(익절3까지 보유), 상승장 ① 593건 +0.4R, B급 478건 +0.1R, ③ 940건 +0.9R, ⑥ 1,696건 +0.7R이고, A급은 여러 종목에서 한꺼번에 나와서 스캐너로 넓게 보는 쪽이 유리했어요. 포지션 크기는 지표 설정의 기본 위험(계좌의 0.5%)에 롱 A급 2배(상승장의 ①은 1배) · B급 0.5배 · 숏 1배를 곱해 계산해요. 코인 목록은 2026년 12월 20일 기준이라 몇 달마다 바뀌어요. 줄을 누르면 그 코인 4시간봉 차트에 표시기가 켜져요.</details>`;
    const seg = () => el.querySelectorAll('[data-src]').forEach(b => b.classList.toggle('on', b.dataset.src === (this.cfg.src === 'my' ? 'my' : String(this.num())))); seg();
    el.querySelector('.tb-ctl').onclick = e => { const b = e.target.closest('button'); if(!b) return; if(b.dataset.src && b.dataset.src !== this.cfg.src){ this.cfg.src = b.dataset.src; this.save(); seg(); this.rows = null; this.load(true) } else if(b.dataset.a === 'reload'){ if(this.busy && LC.scanUi) LC.scanUi.busyMsg(this); this.load(true) } };
    el.querySelector('.tb-ctl').onchange = e => { const k = e.target.dataset.c, on = e.target.checked; if(!k) return; if(k === 'old') this.cfg.recent = on ? OLD : 0; else this.cfg[k] = on; this.save();
      if(k === 'all' || k === 'old') this.render(); else if(k === 'strict' || k === 'aOnly') this.load(true); else if(k === 'alert' && on) this.load(false) };
    el.querySelector('.tb-feed').onclick = e => { const a = e.target.closest('[data-a]'), r = e.target.closest('[data-s]'); if(!r) return; if(a){ e.stopPropagation(); return LC.scanUi.act(this.app, a.dataset.a, this.item((this.rows || []).find(x => x.s === r.dataset.s), r.dataset.k), this.info()) } this.open(r.dataset.s) };
    /* 알림을 켰으면 다른 탭을 보고 있어도 확인해요. 4시간봉이 새로 열리면 1분 뒤에 바로 */
    setInterval(() => { const open = !document.hidden && !this.el.hidden && !this.app.asideHidden, age = Date.now() - this.at; if((open && age > 6e5) || (this.cfg.alert && age > 12e5) || ((open || this.cfg.alert) && this.due())) this.load(false); else if((open || this.cfg.alert) && LC.scanUi.retry.due(this)) this.load('retry') }, 60000);
    if(this.cfg.alert) setTimeout(() => this.load(false), 40000);
  },
  onShow(on){ if(on){ this.render(); if(!this.rows || Date.now() - this.at > 6e5 || this.due()) this.load(false) } },
  /* 새 4시간봉이 열리고 1분이 지났는데 아직 그 봉에서 확인하지 않았는지. 날이 바뀌고 어제 일봉이 늦게 오면(fresh가 아니면) 1분마다 다시 봐요 */
  due(){ const now = Date.now() / 1000, at = this.at / 1000; return !!this.at && (Math.floor((now - 65) / 14400) > Math.floor((at - 60) / 14400) || (this.fresh === false && now % 14400 < 1800 && now - at > 45)) },
  info(){ return { name: '엘리엇', label: LC.IND.DEFS.EWS.label, tf: '4h' } },
  /* 줄을 공통 신호 모양으로 (🔔 · 📒 · "지금" 탭). 체결된 자리면 손절 · 익절, 대기 주문이면 걸어 둘 가격. k = 줄 이름: l0 · l1 … 들어가도 되는 자리, o0 … 늦은 체결, p 대기 주문 묶음 */
  itemF(r, x){ return { by: 'ews', s: r.s, d: up(x) ? 1 : -1, k: 'new', t: x.t, at: x.t + 14400, fin: x.fin || null, age: x.age, px: x.entry, e: x.entry, sl: x.stop, tp: x.keep ? x.t3 : x.t1, tpN: x.keep ? '익절3' : '익절1', close: r.close, f: CODE[x.code] + gT(x.g), lim: x.ok ? x.lim : undefined, memo: `엘리엇 ${CODE[x.code]}${gT(x.g)} · 4시간봉 신호 (진입 ${px(x.entry)}${x.ok ? `, 늦은 진입 한도 ${px(x.lim)}` : ''})` } },
  itemP(r, L){ const q = L[0]; return { s: r.s, d: up(q) ? 1 : -1, k: 'pend', stop: q.code === 1 || q.code === 3, t: q.t, at: q.t + 14400, age: 0, e: q.entry, sl: q.stop, tp: q.t1, tpN: '익절1', close: r.close, f: CODE[q.code] + gT(q.g), al: L.map(y => [y.entry, `${CODE[y.code]} 대기가`, `엘리엇 ${CODE[y.code]} 대기 가격`]), memo: `엘리엇 ${CODE[q.code]}${gT(q.g)} · 4시간봉 대기 주문 (${px(q.entry)})` } },
  item(r, k){ if(!r || r.err) return null; const L = r.late || [], O = r.old || [], Q = r.pend || [], m = /^([lo])(\d+)$/.exec(k || ''); if(m){ const x = (m[1] === 'l' ? L : O)[+m[2]]; return x ? this.itemF(r, x) : null } return k !== 'p' && L[0] ? this.itemF(r, L[0]) : Q.length ? this.itemP(r, Q) : null },
  nowItems(){ return (this.rows || []).filter(r => !r.err).flatMap(r => [...(r.late || []).map(x => this.itemF(r, x)), ...(r.pend || []).map(q => this.itemP(r, [q]))]) },
  open(sym){ this.app.openSig({ s: sym, src: 'ews', tf: '4h' }) },
  /* 장세: BTC 현물 일봉, 알트 상태: 알트 12종 현물 일봉 (받아 둔 것을 차트 지표와 같이 써요). 날이 바뀐 직후에는 어제 종가가 확정된 일봉이 올 때까지 잠깐 기다려요 (fresh = 다 왔는지) */
  async regimeMaps(p){ const alt = +p.useAlt !== 0, day0 = Math.floor(Date.now() / 864e5) * 86400, get = () => [LC.IND.ewHist('spot', 'BTCUSDT', '1d', null, 1000, day0), alt ? LC.IND.ewAlt.rows(null, day0) : []]; let [rows, A] = get();
    const fresh = () => !!rows && !!A && [rows, ...A].every(r => LC.IND.ewGot(r, day0));
    for(let k = 0; !fresh() && k < (rows && A ? 25 : 40); k++){ await new Promise(r => setTimeout(r, 200)); [rows, A] = get() }
    return { rows, f: LC.IND.ewAbove(rows, Math.round(+p.fLen)), l: LC.IND.ewAbove(rows, Math.round(+p.fLong)), ok: !!(rows && rows.length), fresh: fresh(), au: alt && rows && Array.isArray(A) ? LC.IND.ewAlt.fn(rows, A, Math.round(+p.altDays), +p.altLag) : null, bl: rows && rows.length ? LC.IND.EW.lowFn(rows, Math.round(+p.s3Low) || 30) : null } },
  /* 한 코인에서 볼 것: pend 걸어 둘 주문 · late 지금 들어가도 되는 자리 · old 이미 늦은 체결 { why } · out 빼야 할 주문 (여기까지는 서버와 같이 쓰는 계산, js/ind4.js의 ewPlan) ·
     fill 방금 체결된 타점 · chg 직전 봉이 끝나며 생긴 일(arm 새 주문 · gone 취소 · miss 조건을 벗어난 봉에 체결가를 지남) */
  scan(c, R, p){ const last = c.length - 1, T0 = c[last].time, max = Math.max(0, num(p.lateMax, .5)), at = e => c[e.i].time, { pend, late, out, plan } = LC.IND.ewPlan(c, R, p);
    const Z = late.map(({ i, ...x }) => ({ ...x, fin: x.why === 'hit' ? LC.scanUi.finOf(c, i, up(x) ? 1 : -1, { s: x.stop, t: x.t1 }) || 'end' : null }));
    const fill = R.sigs.filter(s => last - s.i <= 1 && !s.btc).map(s => ({ ...plan(s.code, s, s.isLong ? s.gr : 0, s.keep, s.bull), t2: s.t2, t: c[s.i].time, age: last - s.i, aligned: s.aligned, lim: s.entry + (s.isLong ? 1 : -1) * max * Math.abs(s.entry - s.stop), hit: !sgn(s) && (s.isLong ? c[s.i].low <= s.stop : c[s.i].high >= s.stop) }));
    const chg = R.evs.filter(e => e.k && e.i === last - 1 && (e.kind === 'gone' || e.kind === 'miss' || (e.kind === 'arm' && pend.some(q => q.code === e.k && q.t === at(e))))).map(e => ({ code: e.k, kind: e.kind, t: at(e), why: e.why, q: e.kind === 'arm' ? pend.find(q => q.code === e.k) : null }));
    return { pend, late: Z.filter(x => x.ok), old: Z.filter(x => !x.ok && x.age < OLD), fill, chg, out, t0: T0 } },
  async load(force){
    if(this.busy){ if(force) this.again = true; return } if(!force && this.rows && Date.now() - this.at < 4e4) return; this.busy = true; const src = this.cfg.src, strict = this.cfg.strict, p = { ...this.params(), strict: strict ? 1 : 0 }, list = this.coins(), out = [], old = force === 'retry' && this.rows ? new Map(this.rows.filter(r => !r.err).map(r => [r.s, r])) : new Map(); let done = 0; this.prog = `0 / ${list.length}`; this.render();
    try{ const M = await this.regimeMaps(p), fu = t => LC.IND.ewPrevDay(M.f, t), lu = t => LC.IND.ewPrevDay(M.l, t), now = Math.floor(Date.now() / 1000), rg = (fu(now) ? (lu(now) ? 2 : 1) : (lu(now) ? 3 : 4)); this.regime = M.ok ? rg : null; this.fresh = M.fresh; this.alt = M.au ? M.au(now) : null; this.gap = M.bl ? M.bl(now) : null; this.low = rg === 4 && +p.s3 !== 0 && this.gap != null && this.gap <= 0.0001; this.p = p;
      this.flip = M.ok ? LC.IND.ewFlip(M.rows, now, rg, { fLen: Math.round(+p.fLen), fLong: Math.round(+p.fLong), s3Low: Math.round(+p.s3Low) || 30, s3: +p.s3 !== 0, aOnly: this.aOnly(), A: this.alt, s6: +p.s6 !== 0 }) : null;
      const q = list.slice(), one = async () => { while(q.length){ const s = q.shift(); let row = old.get(s) || { s, err: true };
          if(row.err) try{ const c = await LC.scanKl(s, '4h', 1000);
            if(c.length > 60){ LC.sigLog && LC.sigLog.feed('ews', s, '4h', c); const R = LC.IND.ewCore(c, p, fu, lu, Math.pow(10, -LC.autoPrec(c[c.length - 1].close)), M.au, M.bl, s === 'BTCUSDT'); LC.evid.put('ews', s, '4h', LC.IND.ewOwn(c, R.sigs, p, 14400).filter(x => x.open)); row = { s, ...this.scan(c, R, p), close: c[c.length - 1].close, n: c.length } } }catch(e){}
          out.push(row); done++; this.prog = `${done} / ${list.length}`; if(done % 5 === 0) this.status() } };
      await Promise.all(Array.from({ length: 5 }, one));
      if(this.cfg.src === src){ this.rows = list.map(s => out.find(x => x.s === s)).filter(Boolean); this.at = Date.now(); LC.scanUi.retry.plan(this, this.rows.filter(r => r.err).length, Math.floor(Date.now() / 144e5)); this.notify() }
    }catch(e){} finally{ this.busy = false; this.prog = ''; this.render(); if(this.again){ this.again = false; setTimeout(() => this.load(true), 50) } }
  },
  /* 롱은 A급만 보는지 (알트 자료가 없으면 등급 없이 봐요) · 오늘 ⑥을 보는 날인지 · 오늘 볼 방향 (1 롱, -1 숏, 0 쉬는 날. ⑥ 숏과 B급 롱 ②를 같이 보는 날은 원본처럼 숏) · 오늘의 장세와 할 일 */
  aOnly(){ return !!this.alt && +(this.p || {}).longGrade === 1 },
  six(){ return this.regime === 2 && +(this.p || {}).s6 !== 0 && !!this.alt && !this.alt.lag },
  dirDay(){ const rg = this.regime; return rg === 3 || (rg === 4 && this.low) || this.six() ? -1 : (rg === 1 || rg === 2) && (!this.aOnly() || this.alt.lag) ? 1 : 0 },
  today(){ return this.regime ? LC.IND.ewToday(this.regime, this.alt, this.low, this.aOnly(), +(this.p || {}).s6 !== 0) : '장세 자료를 못 받았어요' },
  /* 주문 한 줄 (알림 · 정리용) */
  ordT: (s, q) => `${nm(s)} ${CODE[q.code]}${gT(q.g)} · ${px(q.entry)} ${HOW[q.code]} · ${legs(q)}`,
  ordS: (s, q) => `${nm(s)} ${NO[q.code]}${gT(q.g)} ${px(q.entry)} ${actT(q)} (손절 ${px(q.stop)}, 계좌의 ${q.size.toFixed(1)}%)`,
  lateS: (s, x) => `${nm(s)} ${NO[x.code]}${gT(x.g)} · ${x.age ? x.age + '봉 전' : '이번 봉'} ${px(x.entry)} ${did(x)} · ${limT(x)} 지금 들어가도 됨 (손절 ${px(x.stop)}, 계좌의 ${x.now.toFixed(1)}%)`,
  lateT: (s, x) => `${nm(s)} ${CODE[x.code]}${gT(x.g)} · ${x.age ? x.age + '봉 전' : '이번 봉'} ${px(x.entry)} ${did(x)} · ${limT(x)} 지금 들어가도 됨 · 지금 가격 ${px(x.x)} 기준 ${legs(x, x.gap, x.now)}`,
  notify(){
    const C = this.cfg, A = this.alt, rg = this.regime, rows = (this.rows || []).filter(r => !r.err), now = Date.now() / 1000, bar = Math.floor(now / 14400) * 14400, day = Math.floor(now / 86400), relay = [], n0 = Object.keys(this.seen).length;
    /* 서버가 직접 보내는 체결 알림(상위 30코인의 A급 롱과 숏)은 한 번 더 보내지 않아요. ⑥과 상승장 ①은 서버 v3.0부터 봐요 */
    const srv3 = !!(LC.srv && LC.srv.atLeast && LC.srv.atLeast(3)), sv = (s, x) => LC.scanSrv && LC.scanSrv.has('ews', { s, srv: x.aligned && (!up(x) || x.g === 1) && (srv3 || !(x.code === 6 || x.bull)) });
    const once = id => this.seen[id] ? false : (this.seen[id] = 1, true), say = o => LC.bigAlert({ tag:'타점 알림', ...(o.sig ? {} : { go: () => this.show() }), ...o }), dirOf = L => { const u = L.filter(up).length; return u === L.length ? { dir:'up', dirText:'▲ 롱', tone:'up' } : u ? { tone:'alert' } : { dir:'down', dirText:'▼ 숏', tone:'down' } };
    /* 봉이 열리고 1분 뒤, 어제 일봉까지 확정된 값으로: 장세 · 알트 상태 · ③ 구간. 모두 하루가 바뀔 때만 달라져요 */
    if(now - bar >= 60 && this.fresh !== false && rg){
      /* 장세와 알트 상태가 함께 볼 방향을 정해서 한 알림으로 보내요. 알트 상태는 회복장과 상승장에서만 방향과 등급을 바꾸니 그때만 알려요. rc 장세가 바뀜, ac 알트 상태가 바뀜, a0 · a1 = 롱 A급 구간이었는지 · 인지, zOn · zOff = 그 구간이 시작됨 · 끝남 */
      const r0 = store.get('ewRg', null), k = A ? (A.lag ? 1 : 0) : null, k0 = store.get('ewAltLag', null), rc = !!r0 && r0 !== rg, ac = k != null && k0 != null && k0 !== k && rg <= 2, a0 = k0 === 1 && r0 <= 2, a1 = k === 1 && rg <= 2, dd = this.dirDay(), zOn = !!r0 && k0 != null && a1 && !a0, zOff = !!r0 && k != null && a0 && !a1;
      if(C.alert && (rc || ac)) say({ tag:'장세 알림', title: rc ? `${REG[rg]}으로 바뀌었어요` : k ? '알트가 BTC보다 뒤처졌어요' : '알트가 더는 뒤처지지 않아요',
        sub: [rc ? `이전 ${REG[r0]}` : '', ac ? `메이저 알트 BTC 대비 ${fmtP(A.rel * 100)} (${Math.round(+this.p.altDays)}일)` : '', `이제 ${this.today()}`].filter(Boolean).join(' · '),
        list: [zOn ? '롱 A급 구간 시작: 지금부터 나오는 ①② 롱은 A급이에요. 이런 구간에서는 여러 코인에서 타점이 한꺼번에 나왔어요' : zOff ? `롱 A급 구간 끝: ${rg > 2 || this.aOnly() ? '걸어 둔 롱 대기 주문이 있으면 빼세요' : '이제 롱은 B급이에요. 걸어 둔 롱 대기 주문의 포지션 크기를 확인하세요'}` : '',
          rg === 4 && !this.low && +this.p.s3 !== 0 ? `BTC가 ${Math.round(+this.p.s3Low) || 30}일 신저가로 마감한 다음 날만 숏 ③을 봐요` : '', rc && !zOff ? '걸어 둔 대기 주문이 새 장세에 맞는지 확인하세요' : ''].filter(Boolean),
        ...(!dd ? { dirText:'쉬는 날', tone:'alert' } : dd > 0 ? { dir:'up', dirText:'▲ 롱만', tone:'up' } : { dir:'down', dirText: rg === 2 && !this.aOnly() ? '▼ 숏 ⑥ · 롱 ②' : '▼ 숏만', tone:'down' }) });
      store.set('ewRg', rg); if(k != null) store.set('ewAltLag', k);
      /* 하락장에서 BTC가 신저가를 쓴 날: ③ 구간이 시작됐다고 하루 한 번 */
      if(this.low && store.get('ewLowDay', 0) !== day){ store.set('ewLowDay', day); if(C.alert) say({ title:'하락장 이탈 숏(③) 구간', sub:'BTC가 전일 종가로 30일 신저가를 썼어요. 오늘은 1파 저점을 깨는 숏이 유효해요 (최근 7일 하락이 10% 안쪽인 코인만)', dir:'down', dirText:'▼ 숏 구간', tone:'down' }) }
      /* 월요일 오전 9시(한 주의 첫 봉): 신호가 없어도 지금 장세와 바뀌는 가격을 한 번 */
      if(C.alert && C.week !== false && bar % 86400 === 0 && (day + 3) % 7 === 0 && store.get('ewWeek', 0) !== day){ store.set('ewWeek', day); const L = LC.IND.ewWeek(this.today(), this.flip, A, Math.round(+this.p.altDays), f2(+this.p.altLag)).split('\n');
        say({ tag:'장세 알림', title: L[0], sub:'엘리엇 타점 · 무엇이 바뀌면 신호가 켜지는지', list: L.slice(1), go: () => this.show(), ms: 15000, tone:'alert' }); relay.push({ sym: 'BTCUSDT', k: 'ew7', text: `📋 엘리엇 ${L.join('\n')}` }) }
      /* 오전 9시 정리(하루 첫 봉): 걸어 둘 주문 모두와 뺄 주문, 지금 들어가도 되는 자리. 다른 봉에서는 봉이 바뀌며 달라진 주문만. 못 받은 코인이 있으면 다시 받아 본 뒤에 보내요 */
      const full = C.day !== false && bar % 86400 === 0, N = rows.filter(r => r.t0 === bar);
      if(C.alert && N.length && !(this.re && now - bar < 900) && !(full && store.get('ewDay', 0) === day)){ const O = [], X = [], L = [], Q = []; let rk = 0, sz = 0;
        N.forEach(r => { (r.pend || []).forEach(q => { const id = `${r.s}:${bar}:in${q.code}`, nw = q.into || (full && q.t >= bar - 86400); if(full) once(id); else if(!(q.into || q.gc) || !once(id)) return; rk += q.rk; sz += q.size; Q.push(q); O.push([nw ? 0 : q.gc ? 1 : 2, nw ? '[새로] ' : q.gc ? '[크기 변경] ' : '[유지] ', r.s, q]) });
          (r.out || []).forEach(q => { const id = `${r.s}:${bar}:out${q.code}`; if(full) once(id); else if(!q.now || !once(id)) return; X.push(`${nm(r.s)} ${NO[q.code]}`) });
          if(full){ (r.late || []).forEach(x => { Q.push(x); L.push([r.s, x]) }); (r.chg || []).forEach(g => once(`${r.s}:${g.t}:${g.kind}${g.code}`)) } });
        if(O.length + X.length + L.length){ if(full) store.set('ewDay', day); O.sort((a, b) => a[0] - b[0]);
          const mk = z => [...(full ? [O.length ? `■ 걸어 둘 주문 ${O.length}개. 모두 체결되면 위험 합계 ${f2(rk)}%, 포지션 합계는 계좌의 ${sz.toFixed(0)}% (여기 없는 대기 주문은 모두 빼세요)` : '■ 걸어 둘 주문 없음 (걸어 둔 대기 주문은 모두 빼세요)'] : []), ...O.map(o => o[1] + (z ? this.ordT : this.ordS)(o[2], o[3])), ...(L.length ? ['■ 지금 들어가도 되는 자리 (이미 체결됨. 잡지 못했을 때만)', ...L.map(q => (z ? this.lateT : this.lateS)(...q))] : []), ...(X.length ? ['■ 빼야 할 주문: ' + X.join(', ')] : [])], list = mk(true);
          say({ title: full ? '오전 9시 정리' : '봉이 바뀌면서 달라진 주문', sub: `${this.today()} · ${[full || O.length ? `걸어 둘 주문 ${O.length}` : '', L.length ? `지금 들어가도 되는 자리 ${L.length}` : '', X.length ? `빼야 할 주문 ${X.length}` : ''].filter(Boolean).join(' · ')}`, list: mk(false), full: list, go: () => this.show(), ms: 15000, ...(Q.length ? dirOf(Q) : { tone:'alert' }) });
          relay.push({ sym: 'BTCUSDT', ...(full ? { k:'ew9' } : {}), text: `📋 엘리엇 ${full ? '오전 9시 정리' : '봉이 바뀌면서 달라진 주문'} · ${this.today()}\n${list.join('\n')}` }) } }
    }
    if(C.alert){
      /* 체결 · 신호: 직전 봉이 끝나며(또는 지금 봉 안에서) 체결된 타점과 봉이 끝날 때 나온 ⑤⑥을 한 번씩. 세 개가 넘게 겹치면 한 알림에 모아요 */
      const F = rows.flatMap(r => (r.fill || []).filter(x => x.age <= 1 && once(r.s + ':' + x.t + ':' + x.code)).map(x => [r.s, x])), many = F.length > 3, lb = Math.round(+this.p.lateBars) || 18, lt = x => sgn(x) ? `지금 시장가로 진입 · 늦었어도 ${lb % 6 ? `${lb}봉` : `${lb / 6}일`} 안에 ${limT(x)} 들어가도 됨` : x.hit ? '이 봉에서 손절가까지 닿음' : `주문을 못 걸었으면 ${limT(x)} 지금 들어가도 됨`,
        sg = F.filter(q => sgn(q[1])).length, dd = !sg ? '체결' : sg === F.length ? '신호' : '체결 · 신호', gx = x => ({ src:'ews', tf:'4h', d: up(x) ? 1 : -1, t: x.t }), tg = ([s, x]) => LC.evid.tag(s, gx(x));   /* 근거: 하나씩 알릴 때는 한 줄로, 모아서 알릴 때는 줄 끝에 짧게 (js/evid.js) */
      F.forEach(([s, x]) => { const L = up(x), ev = many ? '' : LC.evid.line(s, gx(x)), more = [lt(x), ...(ev ? [ev] : [])], sub = `4시간봉 · ${inT(x)} ${px(x.entry)} · 손절 ${px(x.stop)} (${x.w.toFixed(1)}%) · 익절 ${px(x.t1)} / ${px(x.t2)} / ${px(x.t3)}${x.keep ? ' (익절3까지 보유)' : ''} · 위험 ${f2(x.rk)}%면 계좌의 ${x.size.toFixed(1)}%`;
        if(!many) say({ title:`${nm(s)} ${CODE[x.code]}${gT(x.g)}`, sub, list: more, ...dirOf([x]), sym: s, sig: gx(x) }); if(!many && !sv(s, x)) relay.push({ sym: s, sig: gx(x), text: `${nm(s)} ${CODE[x.code]}${gT(x.g)} ${did(x)} · 엘리엇 (4시간봉)\n${[sub.replace('4시간봉 · ', ''), ...more].join('\n')}` });
        LC.sigLog && LC.sigLog.add({ src:'ews', tf:'4h', s, d: L ? 1 : -1, e: x.entry, sl: x.stop, tp: x.keep ? x.t3 : x.t1, t: x.t, at: x.t + 14400, f: CODE[x.code] + gT(x.g) }) });
      if(many){ const L = F.map(q => q[1]), u = L.filter(up).length, full1 = ([s, x]) => `${nm(s)} ${CODE[x.code]}${gT(x.g)} · ${inT(x)} ${px(x.entry)} · ${legs(x)} · ${lt(x)}${tg([s, x])}`, list = F.map(full1), Z = F.filter(q => !sv(...q)), short = F.map(([s, x]) => `${nm(s)} ${NO[x.code]}${gT(x.g)} ${px(x.entry)} (손절 ${px(x.stop)}, 계좌의 ${x.size.toFixed(1)}%) · ${x.hit ? '손절가까지 닿음' : `${limT(x)} 지금 들어가도 됨`}${tg([s, x])}`); say({ title:`엘리엇 ${dd} ${F.length}개`, sub:`4시간봉${u ? ` · 롱 ${u}개` : ''}${u < F.length ? ` · 숏 ${F.length - u}개` : ''}`, list: short, full: list, go: () => this.show(), ms: 12000, ...dirOf(L) }); if(Z.length) relay.push({ sym: Z[0][0], sig: { src:'ews', tf:'4h', d: up(Z[0][1]) ? 1 : -1, t: Z.length > 1 ? 0 : Z[0][1].t }, gs: Z.map(([s, x]) => ({ s, ...gx(x) })), text: `엘리엇 ${dd} ${Z.length}개 (4시간봉)\n${Z.map(full1).join('\n')}` }) }
      /* 봉이 끝나며 새로 생기거나 취소된 대기 주문: 한 알림에 모아요 */
      const G = rows.flatMap(r => (r.chg || []).filter(g => once(`${r.s}:${g.t}:${g.kind}${g.code}`)).map(g => [r.s, g])), ar = G.filter(q => q[1].kind === 'arm'), rest = G.filter(q => q[1].kind !== 'arm');
      if(G.length){ const mk = z => [...ar.map(([s, g]) => '[새로] ' + (z ? this.ordT : this.ordS)(s, g.q)), ...rest.map(([s, g]) => g.kind === 'gone' ? `[취소] ${nm(s)} ${CODE[g.code]} · 걸어 둔 주문이 있으면 빼세요 (${g.why})` : `[확인] ${nm(s)} ${CODE[g.code]} · 조건에서 벗어난 봉에 진입 가격을 지났어요. 걸어 둔 주문이 체결됐는지 확인하세요`)], list = mk(true);
        say({ title: ar.length ? `새 대기 주문 ${ar.length}개` : `대기 주문 취소 ${rest.length}개`, sub: `엘리엇 · 4시간봉 마감${ar.length && rest.length ? ` · 취소 · 확인 ${rest.length}개` : ''}`, list: mk(false), full: list, go: () => this.show(), ms: 10000, ...(ar.length ? dirOf(ar.map(q => q[1])) : { tone:'pull' }) }); relay.push({ sym: G[0][0], sig: { src:'ews', tf:'4h', d: 1, t: 0 }, text: `엘리엇 대기 주문 (4시간봉 마감)\n${list.join('\n')}` }) }
      if(relay.length && LC.srv && LC.srv.pushSig) LC.srv.pushSig(relay);
    }
    const k = Object.keys(this.seen); if(k.length !== n0){ if(k.length > 900) k.slice(0, k.length - 900).forEach(x => delete this.seen[x]); store.set('ewSeen', this.seen) } },
  /* 알림을 누르면 이 창을 열어요 */
  show(){ const a = this.app; if(!a) return; if(a.isPhone) a.mPanel('ews'); else { if(a.toggleAside && a.asideHidden) a.toggleAside(false); a.showPanel('ews') } },
  status(){ if(!LC.scanUi) return; LC.scanUi.busyBtn(this); const h = this.el && this.el.querySelector('.tb-st'); if(h) h.textContent = LC.scanUi.stTxt(this) },
  render(){
    if(!this.el || this.el.hidden) return; const head = this.el.querySelector('.tb-head'), feed = this.el.querySelector('.tb-feed'), C = this.cfg;
    if(!this.rows){ head.innerHTML = `<div class="tb-sum"><b>엘리엇 타점 현황</b> <span class="dim tb-st"></span></div>`; feed.innerHTML = `<div class="empty">${this.busy ? '코인들의 4시간봉을 받는 중이에요…' : '아직 받지 않았어요. 새로고침을 눌러 주세요.'}</div>`; this.status(); return }
    const rows = this.rows, rg = this.regime, A = this.alt, Ls = rows.flatMap(r => (r.late || []).map((x, i) => [r, x, 'l' + i])).sort((a, b) => a[1].age - b[1].age), Ps = rows.filter(r => r.pend && r.pend.length), Os = C.recent > 0 ? rows.flatMap(r => (r.old || []).filter(x => x.age < C.recent).map(x => [r, x, 'o' + r.old.indexOf(x)])).sort((a, b) => a[1].age - b[1].age) : [], Q = Ps.flatMap(r => r.pend), X = rows.flatMap(r => (r.out || []).map(q => `${nm(r.s)} ${NO[q.code]}`)), er = rows.filter(r => r.err).length, sum = f => Q.reduce((a, q) => a + (q[f] || 0), 0);
    head.innerHTML = `<div class="tb-sum"><b>걸어 둘 주문 ${Q.length} · 지금 들어가도 되는 자리 ${Ls.length}</b> <span class="dim tb-st"></span></div>
      <div class="tb-mk"><span class="${['down', 'dim', 'up'][this.dirDay() + 1]}">${this.today()}</span><span class="dim">${A ? `알트 BTC 대비 ${fmtP(A.rel * 100)}${A.lag ? ' (뒤처짐)' : ''} · ` : ''}코인 ${rows.length}개${er ? ` (못 받음 ${er})` : ''} · ${C.strict ? '엄선' : '전부'}${C.aOnly ? ' · A급만' : ''}</span></div>
      ${this.flip ? `<div class="tb-mk"><span class="dim ew-flip" title="오늘 BTC 일봉(오전 9시 마감)이 이 가격 위나 아래로 끝나면 내일 무엇이 켜지는지예요. 괄호는 지금 값에서의 거리">바뀌는 가격: ${esc(LC.IND.ewFlipTxt(this.flip)).replace('\n', ' · ')}</span></div>` : ''}
      ${Q.length || X.length ? `<div class="tb-mk"><span class="dim">${Q.length ? `모두 체결되면 위험 합계 ${f2(sum('rk'))}% · 포지션 합계 계좌의 ${sum('size').toFixed(0)}%` : ''}</span>${X.length ? `<span class="dim" title="최근 하루 사이에 취소됐거나 조건에서 벗어난 대기 주문이에요">빼야 할 주문: ${X.slice(0, 12).join(', ')}${X.length > 12 ? ` 외 ${X.length - 12}개` : ''}</span>` : ''}</div>` : ''}${LC.sigHist ? LC.sigHist.line('ews') : ''}`;
    const sec = (t, n, tip) => `<div class="nw-g" title="${tip}">${t} <span>${n}</span></div>`, line = (r, k, tag, val, sub) => `<div class="frow tb ew-r" data-s="${esc(r.s)}" data-k="${k}"><span><b>${esc(nm(r.s))}</b></span><span>${tag}</span><span class="num">${val}</span><small class="dim tb-2">${sub}${k ? LC.scanUi.acts(this.item(r, k)) : ''}</small></div>`;
    const fillT = (r, x, k) => line(r, k, `<b class="tb-t ${x.ok && up(x) ? 'sig' : x.ok ? 'sgs' : 'rest'}">${CODE[x.code]}${gT(x.g)}</b>`, `<span class="dim">${x.age ? x.age + '봉 전' : '이번 봉'} ${did(x)}</span>`,
      (x.ok ? `<span class="ew-l"><b class="${up(x) ? 'up' : 'down'}">${limT(x)} 지금 들어가도 됨</b> · 지금 ${px(r.close)}</span>` : `<span class="ew-l"><b>${WHY[x.why] || ''}</b>${x.why === 'far' ? ` (한도 ${px(x.lim)})` : ''} · 지금 ${px(r.close)}</span>`) + `<span class="ew-l">진입 ${px(x.entry)} · 손절 ${px(x.stop)} (${x.w.toFixed(1)}%) · 익절1 ${px(x.t1)} · 익절3 ${px(x.t3)}${x.keep ? '까지 보유' : ''}${x.aligned ? '' : ' · 엄선 탈락'}</span>` + (x.ok ? `<span class="ew-l">지금 가격이면 손절폭 ${x.gap.toFixed(1)}% · 포지션은 계좌의 ${x.now.toFixed(1)}%</span>` : ''));
    const pendT = r => line(r, 'p', `<b class="tb-t hold">대기 ${r.pend.length}</b>`, `<span class="num">지금 ${px(r.close)}</span>`, r.pend.map(q => `<span class="ew-l" title="${esc(`${CODE[q.code]}${gT(q.g)} · ${px(q.entry)} ${HOW[q.code]} · ${legs(q)}`)}">${q.nw ? '<i class="ew-n">새로</i>' : ''}<b class="${up(q) ? 'up' : 'down'}">${NO[q.code]}${gT(q.g)} ${px(q.entry)}</b> ${actT(q)} (손절 ${px(q.stop)}, 계좌의 ${q.size.toFixed(1)}%)</span>`).join(''));
    let h = sec('지금 들어가도 되는 자리', Ls.length, '이미 체결됐거나 신호가 나왔지만 아직 손절과 익절1에 닿지 않았고, 손절폭의 절반 넘게 달아나지 않은 타점이에요. 주문을 걸지 못했거나 신호를 놓쳤을 때만 쓰세요. ⑥은 봉이 끝나는 대로 여기에 나와요') + (Ls.length ? Ls.map(q => fillT(...q)).join('') : '<div class="tb-note">없음</div>');
    h += sec('걸어 둘 주문', Q.length, '지금 장세에 맞는 대기 주문이에요. 여기 없는 대기 주문은 빼세요') + (Ps.length ? Ps.map(pendT).join('') : `<div class="tb-note">조건에 맞는 대기 주문 없음${rg === 4 && !this.low ? '. 하락장이라 쉬어요 (BTC가 30일 최저 종가를 새로 쓴 다음 날만 ③ 이탈 숏)' : this.six() ? '. ⑥은 미리 걸지 않고, 봉이 끝날 때 신호가 나오면 위의 "지금 들어가도 되는 자리"에 떠요' : rg && !this.dirDay() ? '. 알트가 BTC보다 뒤처지지 않아 쉬는 날이에요 (롱은 A급만 보는 중)' : ''}</div>`);
    if(C.recent > 0) h += sec('이미 늦은 체결', Os.length, '최근 3일 안에 체결됐거나 신호가 나왔지만 지금 들어가기에는 늦은 타점이에요') + (Os.length ? Os.map(q => fillT(...q)).join('') : '<div class="tb-note">없음</div>');
    if(C.all){ const Z = rows.filter(r => r.err || !((r.late || []).length || (r.pend || []).length)); h += sec('볼 것이 없는 코인', Z.length, '걸어 둘 주문이나 들어가도 되는 자리가 없는 코인이에요') + Z.map(r => r.err ? line(r, '', '<span class="dim">자료 없음</span>', '', '이 코인의 봉을 받지 못했어요') : line(r, '', '<span class="tb-t wait">없음</span>', `<span class="num">지금 ${px(r.close)}</span>`, '')).join('') }
    feed.innerHTML = h; this.status();
  }
};
LC.panels.push(P); LC.ewScan = P;
})();
