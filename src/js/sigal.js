/* 오른쪽 창 "내 지표 스캐너": 탭 하나에 지표 하나씩 (통합 · ICT · 와이코프 · 과매도 · 파동 · 스윕숏 · 스윕롱 · 스윙 · 스윕4H, 통합4H는 js/uscan.js). 페이드·타점 스캐너처럼
   그 지표를 여러 코인의 권장 시간봉(최근 1,000봉)에 한꺼번에 돌려 최근 타점을 보여 주고, "새 타점 알림"을 켜면
   그 시간봉의 봉이 마감될 때마다(마감 20초 뒤) 확인해서 방금 마감된 봉의 새 타점을 한 번씩 알려요.
   차트에 같은 지표를 켜 두었으면 그 설정을, 아니면 기본값을 써요. 사이트가 열려 있는 동안만 동작해요. */
(() => {
const { esc, store } = LC;
const COINS = ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'ADA', 'AVAX', 'LINK', 'BNB', 'LTC', 'SUI', 'NEAR', 'AAVE', 'UNI', 'TRX', 'BCH', 'ZEC', 'ENA', 'HYPE', 'INJ'].map(b => b + 'USDT');
const SEC = { '5m':300, '15m':900, '1h':3600, '4h':14400, '1d':86400 };
const TFN = { '5m':'5분봉', '15m':'15분봉', '1h':'1시간봉', '4h':'4시간봉', '1d':'일봉' };
const nm = s => s.replace(/^1000/, '').replace(/USDT$/, '');
/* 새로고침 단추: 받는 중이면 "받는 중…"으로 바뀌고, 그때 누르면 다 받은 뒤 한 번 더 확인한다고 알려요 (다른 스캐너 창도 같이 써요) */
const busyBtn = P => { const b = P.el && P.el.querySelector('[data-a=reload]'); if(!b) return; const t = P.busy ? '받는 중…' : '새로고침'; if(b.dataset.ic != null) b.setAttribute('aria-label', t); else if(b.textContent !== t) b.textContent = t; b.classList.toggle('dim', !!P.busy) };   /* data-ic = 글자 대신 그림만 있는 단추 */
const busyMsg = P => LC.toast && LC.toast(`지금 받는 중이에요${P.prog ? ` (${P.prog})` : ''}. 다 받으면 바로 한 번 더 확인할게요`, '', 3500);
/* 못 받은 코인만 다시 받기: 바이낸스가 쉬라고 한 시각이 지나면(아니면 20초 뒤) 시작하고, 같은 봉(key) 안에서 세 번까지 해 봐요.
   이게 없으면 그 코인은 다음 봉까지 확인하지 않아서, 그 봉의 새 타점 알림이 빠져요 */
const retry = {
  plan(P, miss, key){ const o = P.re && P.re.key === key ? P.re : { key, n: 0 }; P.re = miss > 0 && o.n < 3 ? { key, miss, n: o.n + 1, at: Math.max(Date.now() + 2e4, (LC.netCool ? LC.netCool() : 0) + 3e3) + Math.random() * 4e3 } : null },
  due: P => !!(P.re && !P.busy && Date.now() >= P.re.at),
  txt: P => P.re && !P.busy ? ` · 못 받은 ${P.re.miss}개는 곧 다시` : '' };
/* 창 아래쪽 "몇 분 전 확인" 줄 */
const stTxt = P => P.busy ? `불러오는 중 ${P.prog || ''}` : P.at ? `${Math.max(0, Math.round((Date.now() - P.at) / 60000))}분 전 확인${retry.txt(P)}` : '';
/* 신호 하나(x)를 어느 스캐너든 같은 모양으로 다뤄요 (줄의 🔔 · 📒 단추가 써요). 스캐너마다 item(줄)이 만들어 줘요
   { s 코인, d 1 롱 · -1 숏, k 'new' 방금 나온 타점 · 'hold' 보유 중 · 'pend' 대기 주문, t 신호 봉 시각, age 지난 봉 수, e 진입, sl 손절, tp 목표, tpN 목표 이름, close 지금 가격,
     at 신호가 확정된 시각, rk 1R 폭(손절이 옮겨졌을 때), ad 같은 물량을 한 번 더 얹은 가격, at0 · e1 한 번 더 얹는 자리면 처음 신호가 확정된 시각과 그 가격 (셋 다 스윕4H 숏), fin 이미 끝난 신호, ref 참고 신호, ks 통합 타점의 규칙 이름, weak 약한 타점, al [[가격, 이름, 메모]] 걸 알림선 (없으면 손절 · 목표), memo 일지 메모, by 스캐너 id } */
/* 📌 "들어감"을 붙일 수 있는 신호인지: 이미 들어간 것(대기 주문 · 마감 전 신호는 아님)이고 손절가가 있을 때 (js/held.js) */
const canHold = x => !!(LC.held && x && x.by && (x.k === 'new' || x.k === 'hold') && x.fin !== 'sl' && x.fin !== 'end' && x.sl > 0 && x.e > 0), isHeld = x => LC.held.has(x.by, x.s, x.d, x.t);
const linesOf = x => (x.al || [[x.sl, '손절가'], [x.tp, x.tpN || '목표가']]).filter(q => q[0] > 0 && isFinite(q[0]));
const acts = x => { if(!x) return ''; const L = linesOf(x), nmL = L.map(q => q[1]).join(' · ');
  return `<span class="tb-act">${canHold(x) ? (on => `<button class="tb-a${on ? ' on' : ''}" data-a="hd" title="${on ? '들고 있는 것으로 표시했어요. 누르면 정리하거나 표시를 지울 수 있어요' : '이 신호로 들어갔으면 누르세요. 지금 몇 R인지 보여 주고, 손절을 옮기거나 정리할 때 알려요'}">📌 ${on ? '들고 있음' : '들어감'}</button>`)(isHeld(x)) : ''}${L.length ? `<button class="tb-a" data-a="al" title="${esc(nmL)}에 알림선 걸기 (서버를 켜 두면 사이트를 닫아도 와요)">🔔 알림</button>` : ''}${x.k === 'pend' && !(x.sl > 0) ? '' : '<button class="tb-a" data-a="jr" title="진입·손절·목표를 채워서 매매 일지에 적기">📒 일지</button>'}</span>` };
/* 🔔 = 손절가 · 목표가(대기 주문이면 그 가격)에 알림선, 📒 = 진입 · 손절 · 목표를 채운 일지. I = { name 지표 이름, label 일지에 적을 지표, tf 시간봉 } */
const doAct = (app, a, x, I) => { if(!x) return; if(a === 'hd') return canHold(x) ? LC.held.open(x, I) : undefined; const s = x.s, L = x.d > 0, side = L ? '롱' : '숏', pr = app && app.precOf ? app.precOf(s, 'futures') : null, rd = v => v == null || !isFinite(v) ? undefined : pr != null ? +(+v).toFixed(pr) : +(+v).toPrecision(6);
  if(a === 'al'){ if(!LC.srv || !LC.srv.addAlert) return; const want = linesOf(x); if(!want.length) return;
    const n = want.filter(q => LC.srv.addAlert(s, 'futures', rd(q[0]), x.close, q[2] || `${I.name} ${side} ${q[1]}`)).length;
    LC.toast && LC.toast(n ? `${nm(s)} 알림선 ${n}개를 걸었어요 (${want.map(q => `${q[1].replace(/가$/, '')} ${LC.fmtPx(q[0])}`).join(' · ')}). ${LC.srv.on && (store.get('srvTg', false) || store.get('srvWp', false)) ? '사이트를 닫아도 서버가 알려 줘요' : '사이트가 열려 있을 때 울려요'}` : `${nm(s)} 같은 자리에 알림선이 이미 있어요`, 'ok'); return }
  if(a === 'jr' && LC.journal) LC.journal.edit(null, { sym: s, m: 'futures', tf: I.tf, side: L ? 'long' : 'short', entry: rd(x.e), stop: rd(x.sl), target: rd(x.tp), openAt: Date.now(), status: x.k === 'pend' ? 'plan' : 'open', inds: [I.label], note: x.memo || `${I.name} · ${TFN[I.tf]} ${side} 신호 (${hm(x.t)}, 그 봉 종가 ${LC.fmtPx(x.px)})` }) };
/* 신호 뒤로 손절과 목표 중 어디에 먼저 닿았는지 (같은 봉에 둘 다면 손절로 쳐요). 아직이면 null */
const finOf = (c, k, d, L) => { for(let j = k + 1; j < c.length; j++){ if(d > 0 ? c[j].low <= L.s : c[j].high >= L.s) return 'sl'; if(isFinite(L.t) && (d > 0 ? c[j].high >= L.t : c[j].low <= L.t)) return 'tp' } return null };
/* 수량 글자: 1,000개가 넘으면 정수로 (값싼 코인이 1.2e+4처럼 보이지 않게) */
const qtyT = q => !(q > 0) ? '-' : q >= 1000 ? Math.round(q).toLocaleString('en-US') : String(+q.toPrecision(4));
LC.scanUi = { busyBtn, busyMsg, retry, stTxt, acts, canHold, isHeld, act: doAct, lines: linesOf, finOf, qty: qtyT, COINS };
/* 선물 USDT 무기한 전체를 두 가지 순서로 (10분 보관, 모든 탭이 같이 씀). 탭에서 상위 몇 개를 쓸지 골라요
   list = 24시간 거래대금 순 · vol = 변동성 순 (24시간 고가·저가 폭 %, 거래대금 VOL_MIN 미만인 거의 안 거래되는 코인은 빼요) */
let TOP = { at: 0, list: null, vol: null, pr: null };
const VOL_MIN = 2e6;
const rangeOf = x => +x.lowPrice > 0 ? (+x.highPrice - +x.lowPrice) / +x.lowPrice * 100 : 0;
const topAll = async kind => { const pick = () => (kind === 'vol' ? TOP.vol : TOP.list) || COINS;
  if(TOP.list && Date.now() - TOP.at < 6e5) return pick();
  if(!TOP.pr) TOP.pr = LC.getJSON(`${LC.EP.futures.rest}/ticker/24hr`).then(r => { const R = r.filter(x => /USDT$/.test(x.symbol) && +x.quoteVolume > 0 && (!x.closeTime || Date.now() - x.closeTime < 36e5));
    const L = R.slice().sort((a, b) => b.quoteVolume - a.quoteVolume).map(x => x.symbol), V = R.filter(x => +x.quoteVolume >= VOL_MIN && rangeOf(x) > 0).sort((a, b) => rangeOf(b) - rangeOf(a)).map(x => x.symbol);
    if(L.length) TOP = { at: Date.now(), list: L, vol: V.length ? V : L, pr: null }; else TOP.pr = null }).catch(() => { TOP.pr = null });
  await TOP.pr; return pick() };
LC.scanTop = topAll;
/* 봉은 봉 창고(js/bars.js)에서: 처음 한 번만 want봉(1,000, 코인이 많으면 500)을 받고, 그다음부터는 새로 생긴 봉만 받아요. 모든 스캐너와 지표가 같이 써요 */
const kl = (s, tf, want = 1000) => LC.bars('futures', s, tf, want);
LC.scanKl = kl;
/* 화면이 멈추지 않게 코인마다 한 번 쉬어요. setTimeout은 숨은 탭에서 1초로 늘어나서 메시지로 쉬어요. 차트를 끄는 중이면 손을 멈출 때까지 쉬어요 (한 번에 3초까지) */
const tick = LC.scanUi.tick = () => LC.moving(300) ? LC.still(3000, null, 300) : new Promise(r => { const m = new MessageChannel(); m.port1.onmessage = () => { m.port1.close(); r() }; m.port2.postMessage(0) });
/* 서버(v2.0부터)가 사이트를 닫아도 직접 보내는 알림이면 스캐너가 텔레그램·웹 푸시로 한 번 더 보내지 않아요.
   SRV_BS = 서버가 보는 주요 20코인 (worker/wuho-api.js의 BS_COINS와 같아야 해요, 시험이 확인해요). 투매 반등 A는 거래대금 상위 120코인, 엘리엇(엄선 조건을 통과한 A급 롱과 숏 = r.srv)은 상위 30코인 */
const SRV_BS = ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'ADA', 'AVAX', 'LINK', 'BNB', 'LTC', 'SUI', 'NEAR', 'AAVE', 'UNI', 'TRX', 'BCH', 'ZEC', 'ENA', 'HYPE', 'INJ'].map(b => b + 'USDT');
const srvHas = (id, r) => id === 'sc_bss' ? store.get('srvBs', false) && SRV_BS.includes(r.s) : id === 'sc_bsl' ? store.get('srvBl', false) && SRV_BS.includes(r.s)
  : id === 'sc_bs4' ? store.get('srvB4', false) && r.d < 0 && BC.includes(r.s) : id === 'sc_osb' ? !!(store.get('srvFl', false) && r.ex && r.ex.f === 'A' && TOP.list && TOP.list.slice(0, 120).includes(r.s))
  : id === 'ews' ? !!(store.get('srvEw', false) && r.srv && TOP.list && TOP.list.slice(0, 30).includes(r.s)) : false;
/* 밤 9시의 "자기 전 예약할 숏"도 서버(v2.8부터)가 보내면 다시 보내지 않아요 */
const srvBo = () => { const S = LC.srv, o = S && S.remote && S.remote.opt; return !!(S && S.atLeast && S.atLeast(2.8)) && (o ? o.bo === true : store.get('srvBo', false)) };
LC.scanSrv = { list: SRV_BS, has: srvHas, get bo(){ return srvBo() }, get b4(){ return BC } };
const hm = t => new Date(t * 1000).toLocaleString('ko-KR', { timeZone:'Asia/Seoul', month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit', hour12:false });

/* tfs = 고를 수 있는 시간봉(없으면 tf 하나), recent = 최근으로 볼 봉 수(하나 또는 시간봉마다), lv(상태, 방향, 타점 봉) = 진입 · 손절 · 목표,
   src0 · topN0 = 이 탭의 기본 코인 목록, exOf(상태, 타점 봉) = 줄에 붙일 덧정보({ f: 꼬리표, g: 머리 줄 자료 }), head(줄들) = 머리에 덧붙일 줄,
   drop = 코인이 많을 때 계산을 마친 코인의 일봉 · 4시간봉을 치워요 (지표가 코인마다 따로 받는 탭), slim = 표에 안 쓰는 상태판 자료(주봉 · 일봉 · 1시간봉)는 받지 않는 설정,
   core = 그 지표에서 검증된 신호를 따로 고르는 탭 (과매도의 투매 반등). 검증된 신호를 위에 두고 나머지는 "참고 신호"로 접어 두고, 알림도 검증된 것만 보내요
          { name, pick(상태, 볼 수 있는 가장 옛 봉) = { k, lv } | null, say(알림 종류, 줄), alert 고를 수 있는 알림 종류, none(시장 자료) 없을 때 글, tip 참고 신호 설명 } */
const make = ({ id, key, rail, tf: tf0, tfs, recent, icon, note, lv, perf, src0, topN0, exOf, head: headOf, drop, slim, core }) => {
  const SK = 'sc_' + id, many = typeof recent === 'object';
  const P = {
    id, icon, rail, get tf_(){ return tfs && tfs.includes(this.cfg.tf) ? this.cfg.tf : tf0 }, get rec(){ return many ? recent[this.tf_] : this.cfg.recent },
    cfg: Object.assign({ alert:false, src: src0 || 'base', ...(many ? {} : { recent }), sort:'new', only:false, topN: topN0 || 100, ...(core ? { al: core.alert[0][0], ref: false } : {}) }, store.get(SK, {})), rows: null, at: 0, qAt: 0, busy: false, prog: '', seen: store.get(SK + 'Seen', {}),
    save(){ store.set(SK, this.cfg) },
    def(){ return LC.IND.DEFS[key] },
    params(){ const v = this.app && this.app.v, i = v && v.inds.find(x => x.key === key && !x._tmp); return { ...this.def().params, ...(i ? i.params : {}) } },
    async coins(){ if(this.cfg.src === 'top' || this.cfg.src === 'vol'){ const A = await topAll(this.cfg.src); return +this.cfg.topN > 0 ? A.slice(0, +this.cfg.topN) : A } if(this.cfg.src !== 'my') return COINS; const L = LC.panels.find(x => x.id === 'list'), fav = (L && L.favs ? L.favs('futures') : store.get('favs_futures', [])).filter(s => s && /USDT$/.test(s) && !s.includes(':')); return fav.length ? [...new Set(fav)].slice(0, 300) : COINS },
    mount(el, app){
      this.el = el; this.app = app; this.build();
      setInterval(() => { const open = this.vis(); if((open || this.cfg.alert) && this.due()) open ? this.load(false) : this.bg(); else if((open || this.cfg.alert) && retry.due(this)) this.load('retry'); else if(open && !document.hidden && Date.now() - this.at > 6e5) this.load(false) }, 30000);
      if(this.cfg.alert) setTimeout(() => this.vis() ? this.load(false) : this.bg(), 40000 + Math.random() * 20000);
    },
    /* 창 안쪽 (시간봉을 바꾸면 안내 문구까지 다시 그려요) */
    build(){ const el = this.el, tf = this.tf_;
      el.innerHTML = `<div class="flow-ctl tb-ctl"><span class="seg"><button data-src="base">주요 20개</button><button data-src="top" title="선물 24시간 거래대금이 큰 순">거래량 상위</button><button data-src="vol" title="24시간 고가·저가 폭(%)이 큰 순. 24시간 거래대금이 ${VOL_MIN / 1e4}만 USDT도 안 되는 코인은 빼요">변동성 상위</button><button data-src="my">내 목록</button></span><select data-c="topN" title="상위 몇 개를 볼지 (거래량 상위·변동성 상위)">${[[50, '50개'], [100, '100개'], [120, '120개'], [200, '200개'], [300, '300개'], [0, '전체']].map(([n, t]) => `<option value="${n}" ${+this.cfg.topN === n ? 'selected' : ''}>${t}</option>`).join('')}</select>${tfs ? `<span class="seg tb-tfs">${tfs.map(x => `<button data-tf="${x}" class="${x === tf ? 'on' : ''}" title="${TFN[x]}에서 나오는 타점만 봐요">${TFN[x]}</button>`).join('')}</span>` : ''}<span></span>
          <label class="chk" title="사이트가 열려 있는 동안 ${TFN[tf]}이 마감될 때마다 확인해서, 새로 나온 타점을 소리와 함께 알려요"><input type="checkbox" data-c="alert" ${this.cfg.alert ? 'checked' : ''}>새 타점 알림</label>${core ? `<select data-c="al" title="어떤 신호가 나왔을 때 알릴지. ${esc(core.tip)}">${core.alert.map(([k, t]) => `<option value="${k}" ${this.cfg.al === k ? 'selected' : ''}>${t}</option>`).join('')}</select>` : ''}
          <button class="hb" data-a="reload" title="지금 다시 받기">새로고침</button></div>
        <div class="flow-ctl tb-sort"><span class="dim">정렬</span><span class="seg"><button data-o="new" title="방금 나온 신호부터">최근</button><button data-o="long" title="롱 신호 먼저, 그 안에서 최근 순">롱</button><button data-o="short" title="숏 신호 먼저, 그 안에서 최근 순">숏</button><button data-o="vol" title="주요 20개·거래량 순위·변동성 순위·내 목록 순서 그대로">목록순</button></span><label class="chk"><input type="checkbox" data-c="only" ${this.cfg.only ? 'checked' : ''}>신호만</label></div><div class="tb-head"></div><div class="feed tb-feed"></div>
        <details class="tb-foot muted"><summary>이 표 읽는 법</summary>"${esc(this.def().label)}" 지표를 각 코인의 ${TFN[tf]}(최근 1,000봉, 코인이 120개를 넘으면 약 500봉)에 그대로 돌린 결과예요. 새로고침하면 새 봉이 마감된 코인만 다시 계산하고, 나머지는 가격만 바꿔요. "최근 타점"은 ${this.rec}봉 안에 나온 마지막 타점이고, 마지막 봉은 아직 진행 중이라 빼고 봐요. 줄에 "손절됨"이나 "목표 닿음"이 붙은 타점은 신호 뒤에 그 가격까지 이미 간 것이에요. ${note} 차트에 이 지표를 켜 두었으면 그 설정으로 계산해요. 줄을 누르면 그 코인 ${TFN[tf]} 차트에 지표가 켜져요.</details>`;
      const seg = () => { el.querySelectorAll('[data-src]').forEach(b => b.classList.toggle('on', b.dataset.src === this.cfg.src)); el.querySelector('[data-c=topN]').hidden = this.cfg.src !== 'top' && this.cfg.src !== 'vol'; el.querySelectorAll('[data-o]').forEach(b => b.classList.toggle('on', b.dataset.o === this.cfg.sort)) }; seg();
      el.querySelector('.tb-sort').onclick = e => { const b = e.target.closest('[data-o]'); if(!b) return; this.cfg.sort = b.dataset.o; this.save(); seg(); this.render() };
      el.querySelector('.tb-sort').onchange = e => { if(e.target.dataset.c === 'only'){ this.cfg.only = e.target.checked; this.save(); this.render() } };
      el.querySelector('.tb-ctl').onclick = e => { const b = e.target.closest('button'); if(!b) return; if(b.dataset.tf){ if(b.dataset.tf !== this.tf_){ this.cfg.tf = b.dataset.tf; this.save(); this.rows = null; this.build(); W.marks(); this.render(); this.load(true) } } else if(b.dataset.src && b.dataset.src !== this.cfg.src){ this.cfg.src = b.dataset.src; this.save(); seg(); this.rows = null; this.load(true) } else if(b.dataset.a === 'reload'){ if(this.busy) busyMsg(this); this.load('btn') } };
      el.querySelector('.tb-ctl').addEventListener('change', e => { if(e.target.dataset.c !== 'topN') return; this.cfg.topN = +e.target.value; this.save(); this.rows = null; this.load(true);
        if(!+this.cfg.topN || +this.cfg.topN > 120) LC.toast && LC.toast('코인이 많으면 처음 한 번은 1~3분쯤 걸려요. 받은 코인부터 바로 보이고, 다음부터는 새 봉만 받아서 빨라요', '', 5000) });
      el.querySelector('.tb-ctl').onchange = e => { if(core && e.target.dataset.c === 'al'){ this.cfg.al = e.target.value; this.save(); this.render(); return } if(e.target.dataset.c !== 'alert') return; this.cfg.alert = e.target.checked; this.save();
        if(this.cfg.alert){ LC.toast && LC.toast(`${this.def().label} 타점 알림을 켰어요${core ? ` (${this.alTxt()})` : ''}. 사이트가 열려 있는 동안 ${TFN[tf]}이 마감될 때마다 확인해요`, 'ok'); if(window.Notification && Notification.permission === 'default') try{ Notification.requestPermission() }catch(_){} this.load(false) } };
      el.querySelector('.tb-feed').onclick = e => { if(e.target.closest('[data-fold]')){ this.cfg.ref = !this.cfg.ref; this.save(); this.render(); return } const a = e.target.closest('[data-a]'), r = e.target.closest('[data-s]'); if(!r) return; if(a){ e.stopPropagation(); return this.act(a.dataset.a, r.dataset.s) } this.open(r.dataset.s) };
    },
    alTxt(){ return core ? (core.alert.find(x => x[0] === this.cfg.al) || core.alert[0])[1] : '' },
    vis(){ return !!(this.el && !this.el.hidden && W.el && !W.el.hidden && !this.app.asideHidden) },
    onShow(on){ if(on){ this.render(); if(!this.rows || Date.now() - this.at > 6e5) this.load(false) } },
    info(){ const l = this.def().label; return { name: l.replace(/\s*v[\d.]+.*$/, ''), label: l, tf: this.tf_ } },
    item(r){ return !r || r.err || !r.sig ? null : { by: id, s: r.s, d: r.sig.d, k: 'new', t: r.sig.t, at: r.sig.t + SEC[this.tf_], age: r.sig.age, px: r.sig.px, e: r.lv ? r.lv.e : r.sig.px, sl: r.lv ? r.lv.s : NaN, tp: r.lv ? r.lv.t : NaN, close: r.close, f: (r.ex && r.ex.f) || '', ks: r.ex && r.ex.ks, weak: !!(r.ex && r.ex.ks && r.ex.ks.length && r.ex.ks.every(LC.IND.UNI3_.isWeak)), ref: !!r.ref, fin: r.fin || null } },
    /* 신호 줄의 🔔(손절가·목표가에 알림선) · 📒(진입·손절·목표를 채운 일지) */
    act(a, s){ doAct(this.app, a, this.item((this.rows || []).find(x => x.s === s)), this.info()) },
    open(sym, tf = this.tf_){ this.app.openSig({ s: sym, src: id, tf }) },
    /* 시간봉이 새로 마감됐으면(마감 20초 뒤) 확인할 차례 */
    due(){ const s = SEC[this.tf_], now = Date.now() / 1000, last = Math.max(this.at, this.qAt) / 1000; return Math.floor((now - 20) / s) > Math.floor((last - 20) / s) },
    /* 시장 투매가 몇 봉 전까지 켜져 있었는지 (비트코인만 받아요). 0 = 지금, null = 최근 1,000봉에 없음, undefined = 모름 */
    async gateAgo(){ const D = this.def(), tf = this.tf_, p = { ...this.params(), ...slim }; try{ const c = await kl('BTCUSDT', tf, 1000), v = { market: 'futures', sym: 'BTCUSDT', tf, prec: 1, candles: c }; let R = D.calc(c, p, {}, v);
        for(let g = 0; g < 5 && LC.IND.histBusy && LC.IND.histBusy(); g++){ await LC.IND.histPending(); R = D.calc(c, p, {}, v) } const G = R._st && R._st.gate; return !G || G.ret == null || G.r4 == null ? undefined : G.ago }catch(e){ return undefined } },
    /* 창이 닫혀 있을 때의 알림 확인. 검증된 신호만 알리는 탭은 비트코인부터 봐요: 시장 투매가 아니면 투매 반등이 나올 수 없어서, 코인 120개를 받지 않고 끝내요 */
    async bg(){ if(!core || this.cfg.al === 'all' || this.busy) return this.load(false); this.busy = true; let ago; try{ ago = await this.gateAgo() }finally{ this.busy = false }
      if(ago === undefined || (ago !== null && ago <= 1)) return this.load(false); this.qAt = Date.now(); const f = this.again; this.again = false;
      if(f || (this.vis() && (!this.rows || Date.now() - this.at > 6e5))) this.load(f || false); else this.status() },   /* 확인하는 사이에 창을 열었으면 표를 채워요 */
    async load(force){
      if(this.busy){ if(force) this.again = force === 'btn' ? 'btn' : (this.again || true); return } if(!force && this.rows && Date.now() - this.at < 6e4) return; const D = this.def(); if(!D) return;
      this.busy = true; const src = this.cfg.src, tf = this.tf_, same = () => this.cfg.src === src && this.tf_ === tf, p = { ...this.params(), ...slim }; let list = COINS;   /* same: 받는 동안 목록이나 시간봉을 바꿨으면 그만두고 새로 시작해요 */ try{ list = await this.coins() }catch(_){}
      /* 같은 봉 안에서 다시 확인하면(새로 마감된 봉이 없으면) 지난 계산을 그대로 쓰고 가격만 바꿔요. 코인이 많으면 499봉: 요청 무게가 5에서 2로 줄어요 */
      const want = list.length > 120 ? 499 : 1000, out = [], q = list.slice(), sec = SEC[tf], cur = Math.floor(Date.now() / 1000 / sec) * sec, ps = JSON.stringify(p) + '|' + want,
        MEMO = this.memo || (this.memo = new Map()), TK = (this.app && this.app.tickers && this.app.tickers.futures) || {}; let done = 0, lr = 0, fresh = 0; this.bars = want; this.prog = `0 / ${list.length}`; this.render();
      try{ const one = async () => { while(q.length && same()){ const s = q.shift(), mk = s + '|' + tf; let row = { s, err: true }; const m0 = MEMO.get(mk);
            if(m0 && m0.lt === cur && m0.ps === ps){ const t = TK[s], y = m0.row; row = t && +t.c > 0 ? { ...y, close: +t.c, fin: y.fin || (y.lv ? finOf([0, { low: +t.c, high: +t.c }], 0, y.sig.d, y.lv) : null) } : y }
            else try{ let c = await kl(s, tf, want); if(c.length > want) c = c.slice(-want);
              if(c.length > 60){ const big = drop && list.length > 60, v = { market:'futures', sym: s, tf, prec: LC.autoPrec(c[c.length - 1].close), candles: c, lite: !!(big || slim) && s !== 'BTCUSDT' };
                /* 지표가 더 받는 중이면(다른 분봉 · BTC) 다 받은 뒤 다시 계산. 아직 모자란지 스스로 알려 주는 지표(_st.wait)는 다 찰 때까지 몇 번 더 */
                let R = D.calc(c, p, {}, v); const lack = g => R._st && R._st.wait != null ? R._st.wait : !g && LC.IND.histBusy && LC.IND.histBusy();
                for(let g = 0; g < 5 && lack(g); g++){ await LC.IND.histPending(); R = D.calc(c, p, {}, v) } await tick();
                if((big || (slim && list.length > 60)) && LC.IND.histDrop) LC.IND.histDrop('futures', s);
                if(R._st && R._st.bad){ row.why = R._st.bad; throw 0 }
                if(LC.netCool && LC.netCool()) throw 0;   /* 방금 한도에 걸렸으면 상위 봉이 빠진 계산일 수 있어서, 쉬는 시간이 끝나고 다시 해요 */
                const sg = R._sig || [], last = c.length - 1; let k = -1; for(let j = last - 1; j >= Math.max(0, last - 1 - this.rec); j--) if(sg[j]){ k = j; break }
                const a = D.alert ? D.alert(R, p, c) : null, ev = a && a.t === c[last - 1].time ? a : null;
                const S0 = R._st || {}, k0 = k, C0 = core ? core.pick(S0, Math.max(0, last - 1 - this.rec)) : null; if(C0) k = C0.k; const d0 = k >= 0 ? (sg[k] > 0 ? 1 : -1) : 0, at = j => ({ d: sg[j] > 0 ? 1 : -1, age: last - j, t: c[j].time, px: c[j].close }); let L0 = null, F0 = null, X0 = null; try{ L0 = C0 ? C0.lv : k >= 0 && lv ? lv(S0, d0, k) : null; F0 = perf ? perf(S0) : null; X0 = exOf ? exOf(S0, k) : null }catch(_){}
                if(L0 && !(isFinite(L0.e) && isFinite(L0.s))) L0 = null; LC.sigLog && LC.sigLog.feed(id, s, tf, c, R); LC.evid.put(id, s, tf, R); row = { s, close: c[last].close, sig: k >= 0 ? at(k) : null, ev, lv: L0, pf: F0 && F0.n > 0 ? F0 : null, ex: X0,
                  fin: k < 0 ? null : L0 ? finOf(c, k, d0, L0) : lv ? 'end' : null, ...(core && k >= 0 ? { ref: !C0, sig2: k0 > k ? at(k0) : null } : {}) };   /* fin: 손절 · 목표에 닿았는지, 지표가 이미 정리한 거래면 end. sig2: 검증된 신호 뒤에 나온 참고 신호 */ MEMO.set(mk, { lt: c[last].time, ps, row }); fresh++ } }catch(e){}
            out.push(row); done++; this.prog = `${done} / ${list.length}`; if(same() && (!this.rows || this.part)){ this.part = true; const nw = Date.now(); if(!this.rows || nw - lr > (list.length > 60 ? 900 : 300) || done === list.length){ lr = nw; const M = new Map(out.map(x => [x.s, x])); this.rows = list.map(x => M.get(x)).filter(Boolean); this.render() } } else if(done % 5 === 0) this.status() } };
        await Promise.all(Array.from({ length: list.length > 40 ? 8 : 5 }, one));
        if(same()){ this.part = false; const M = new Map(out.map(x => [x.s, x])); this.rows = list.map(s => M.get(s)).filter(Boolean); this.at = Date.now(); retry.plan(this, this.rows.filter(r => r.err && !r.why).length, cur); this.notify(); if(force === 'btn' && !fresh && list.length) LC.toast && LC.toast('방금 확인했어요. 새로 마감된 봉이 없어서 타점은 그대로예요 (가격만 새로)', '', 3000) }
      }catch(e){} finally{ this.busy = false; this.prog = ''; this.render(); if(this.again){ const f = this.again; this.again = false; setTimeout(() => this.load(f), 50) } }
    },
    /* 방금 마감된 봉의 타점만 한 번씩 */
    notify(){ if(!this.cfg.alert || !this.rows) return; let ch = false; const relay = [], tf = this.tf_;
      this.rows.flatMap(r => r.sig2 ? [r, { ...r, sig: r.sig2, lv: null, ex: null, ref: true }] : [r]).forEach(r => { const x = r.sig; if(!x || x.age > 1 || (core && !core.say(this.cfg.al, r))) return; const sid = r.s + ':' + x.t + ':' + x.d + (tfs ? ':' + tf : ''); if(this.seen[sid]) return; this.seen[sid] = 1; ch = true;   /* sid: 탭 id(id)를 가리지 않게 다른 이름 */ const L = x.d > 0;
        const lvT = r.lv ? `진입 ${LC.fmtPx(r.lv.e)} · 손절 ${LC.fmtPx(r.lv.s)}${isFinite(r.lv.t) ? ' · 목표 ' + LC.fmtPx(r.lv.t) : ''}` : '종가 ' + LC.fmtPx(x.px);
        /* 근거 줄: 참고 신호와 투매 반등 B는 근거를 세지 않아요 */
        const f = r.ex && r.ex.f, g = { src: id, tf, d: x.d, t: x.t }, ev = r.ref || (id === 'sc_osb' && f !== 'A') ? '' : LC.evid.line(r.s, { ...g, nm: f });
        LC.bigAlert && LC.bigAlert({ tag: rail + ' 타점 알림', title: `${nm(r.s)} ${L ? '롱' : '숏'}${f ? ' ' + f : ''} 타점${r.ref ? ' (참고)' : ''}`, sub: `${TFN[tf]} · ${lvT}`, ...(ev ? { list: [ev] } : {}), dir: L ? 'up' : 'down', dirText: L ? '▲ 롱' : '▼ 숏', tone: L ? 'up' : 'down', sym: r.s, sig: g });
        if(r.lv && LC.sigLog) LC.sigLog.add({ src: id, tf, s: r.s, d: x.d, e: r.lv.e, sl: r.lv.s, tp: r.lv.t, t: x.t, at: x.t + SEC[tf], f, ref: r.ref });
        if(!srvHas(id, r)) relay.push({ sym: r.s, sig: g, text: `${nm(r.s)} ${L ? '롱' : '숏'} 타점 · ${rail} (${TFN[tf]})\n${lvT}${ev ? '\n' + ev : ''}` }) });
      if(relay.length && LC.srv && LC.srv.pushSig) LC.srv.pushSig(relay);
      if(ch){ const k = Object.keys(this.seen); if(k.length > 300) k.slice(0, k.length - 300).forEach(x => delete this.seen[x]); store.set(SK + 'Seen', this.seen) } },
    status(){ busyBtn(this); const h = this.el && this.el.querySelector('.tb-st'); if(h) h.textContent = stTxt(this) },
    render(){
      if(!this.el || this.el.hidden) return; const tf = this.tf_, head = this.el.querySelector('.tb-head'), feed = this.el.querySelector('.tb-feed'), ttl = esc(this.def().label);
      if(!this.rows){ head.innerHTML = `<div class="tb-sum"><b>${ttl}</b> <span class="dim tb-st"></span></div>`; feed.innerHTML = `<div class="empty">${this.busy ? `코인들의 ${TFN[tf]}을 받는 중이에요…` : '아직 받지 않았어요. 새로고침을 눌러 주세요.'}</div>`; this.status(); return }
      const rows = this.rows, nS = rows.filter(r => r.sig && !r.ref).length, nRef = core ? rows.filter(r => r.sig && r.ref).length : 0;
      const pr = rows.filter(r => r.pf), pn = pr.reduce((a, r) => a + r.pf.n, 0), pw = pr.reduce((a, r) => a + (r.pf.w || 0), 0), ps = pr.reduce((a, r) => a + r.pf.r, 0), pu = pr[0] ? pr[0].pf.u : 'R', pp = pr.filter(r => r.pf.r > 0).length;
      const dy = LC.sigHist ? LC.sigHist.span(tf, this.bars < 1000 ? 500 : 1000) : '', perfH = pn ? `<div class="tb-mk" title="각 코인 최근 ${this.bars < 1000 ? '약 500' : '1,000'}봉(${dy})에서 이 지표 규칙대로 거래했다고 친 결과를 더한 값이에요 (지표 설정·수수료 그대로). 스캐너마다 기간이 달라서, 서로 견줄 때는 아래의 1년 성적을 보세요. 과거 성적이라 앞으로도 같다는 보장은 없어요"><span class="${ps > 0 ? 'up' : 'down'}">최근 ${dy} ${pn}회 · 승률 ${pn && pr.some(r => r.pf.w != null) ? Math.round(pw / pn * 100) + '%' : '-'} · ${pu === 'R' ? '합 ' + (ps >= 0 ? '+' : '') + ps.toFixed(1) + 'R' : '평균 ' + (ps / pn >= 0 ? '+' : '') + (ps / pn).toFixed(2) + '%'}</span><span class="dim">플러스 코인 ${pp}/${pr.length}</span></div>` : '', yrH = LC.sigHist ? LC.sigHist.line(id) : '';
      head.innerHTML = `<div class="tb-sum"><b>${rows.length}개 코인: ${core ? `${core.name} ${nS} · 참고 신호 ${nRef}` : `최근 타점 ${nS}`}</b> <span class="dim tb-st"></span></div>${perfH}${yrH}
        <div class="tb-mk"><span class="${this.cfg.alert ? 'up' : 'dim'}">${this.cfg.alert ? `🔔 새 타점 알림 켜짐${core ? ` (${this.alTxt()})` : ''}` : '알림 꺼짐'}</span><span class="dim">${ttl.replace(/\s*v[\d.]+.*$/, '')} · ${TFN[tf]} · ${this.rec}봉 안</span></div>${headOf ? headOf(rows) : ''}`;
      const o = this.cfg.sort, ix = new Map(rows.map((r, i) => [r.s, i])), dd = r => !r.sig ? 2 : o === 'long' ? (r.sig.d > 0 ? 0 : 1) : o === 'short' ? (r.sig.d < 0 ? 0 : 1) : 0,
        gr = r => core && r.sig && !r.ref && r.ex && r.ex.f === 'A' ? 0 : 1, sc = r => r.err ? 9 : r.sig ? (r.ref ? 1 : 0) : 2, age = r => r.sig ? r.sig.age : 1e9;
      let list = rows.slice().sort(o === 'vol' ? (a, b) => sc(a) - sc(b) || ix.get(a.s) - ix.get(b.s) : (a, b) => sc(a) - sc(b) || dd(a) - dd(b) || gr(a) - gr(b) || age(a) - age(b) || ix.get(a.s) - ix.get(b.s));
      if(this.cfg.only) list = list.filter(r => r.sig);
      if(!list.length){ feed.innerHTML = `<div class="empty">${this.busy ? '받는 중이에요…' : `${this.rec}봉 안에 나온 타점이 없어요.`}</div>`; this.status(); return }
      const fin = { sl:' · <span class="down">손절됨</span>', tp:' · <span class="up">목표 닿음</span>', end:' · 끝남' }, html = r => { let tag, val, sub;
        if(r.err){ tag = '<span class="dim">자료 없음</span>'; val = ''; sub = esc(r.why || '이 코인의 봉을 받지 못했어요') }
        else if(r.sig){ const x = r.sig, L = x.d > 0; tag = `<b class="tb-t ${L ? 'sig' : 'rest'}">${L ? '▲ 롱' : '▼ 숏'}${r.ex && r.ex.f ? ' ' + esc(r.ex.f) : ''}</b>`; val = `<span class="dim">${x.age}봉 전${fin[r.fin] || ''}</span>`; sub = r.lv ? `${hm(x.t)} · 진입 ${LC.fmtPx(r.lv.e)} · <span class="down">손절 ${LC.fmtPx(r.lv.s)}</span>${isFinite(r.lv.t) ? ` · <span class="up">목표 ${LC.fmtPx(r.lv.t)}</span>` : ''} · 지금 ${LC.fmtPx(r.close)}` : `${hm(x.t)} · 그 봉 종가 ${LC.fmtPx(x.px)} · 지금 ${LC.fmtPx(r.close)}` }
        else { tag = '<span class="tb-t wait">없음</span>'; val = ''; sub = `지금 ${LC.fmtPx(r.close)}` }
        if(r.pf) sub += ` · <span class="${r.pf.r > 0 ? 'up' : 'down'}">이 코인 ${r.pf.n}회 ${r.pf.u === 'R' ? (r.pf.r >= 0 ? '+' : '') + r.pf.r.toFixed(1) + 'R' : (r.pf.r / r.pf.n >= 0 ? '+' : '') + (r.pf.r / r.pf.n).toFixed(2) + '%'}</span>`;
        sub += acts(this.item(r));
        return `<div class="frow tb${r.ref ? ' ref' : ''}" data-s="${esc(r.s)}"><span><b>${esc(nm(r.s))}</b></span><span>${tag}</span><span class="num">${val}</span><small class="dim tb-2">${sub}</small></div>` };
      /* 검증된 신호가 따로 있는 탭: 그 신호만 펼쳐 두고, 나머지는 한 줄로 접어 둬요 */
      if(core){ const A = list.filter(r => r.sig && !r.ref), B = list.filter(r => r.sig && r.ref), Z = list.filter(r => !r.sig), g = (rows.find(r => r.ex && r.ex.g) || {}).ex;
        feed.innerHTML = (A.length ? A.map(html).join('') : `<div class="tb-note">${core.none(g && g.g)}</div>`) + (B.length ? `<button class="tb-fold" data-fold="1" aria-expanded="${!!this.cfg.ref}" title="${esc(core.tip)}"><b>${this.cfg.ref ? '▾' : '▸'} 참고 신호 ${B.length}개</b><span class="dim">${core.refT}</span></button>${this.cfg.ref ? B.map(html).join('') : ''}` : '') + Z.map(html).join('') }
      else feed.innerHTML = list.map(html).join('');
      this.status();
    }
  };
  Object.defineProperty(P, 'label', { enumerable: true, get(){ return rail + ' 스캐너' } });
  return P;
};
/* 탭 묶음 창 */
const W = { id: 'mysc', icon: '<path d="M4 5h16M4 12h16M4 19h10"/><circle cx="19" cy="19" r="2"/>', label: '내 지표 스캐너' };
const I = d => `<path d="${d}"/>`;
const SC = LC.sigScan = {
  uni: make({ id:'sc_uni', key:'UNI3', rail:'통합', tf:'1h', tfs:['1h', '4h'], recent:{ '1h':24, '4h':12 }, drop: true, icon: I('M12 3v6M5 21l7-12 7 12M8 15h8'), note:'타점 = 통합 타점 v4.3의 진입이에요. 1시간봉에서는 탑다운 · 스윕 숏 · 되돌림 · 추세돌파(일봉), 4시간봉에서는 탑다운 · 스윕 롱 · 엘리엇 · 파동 · 추세돌파가 나와요. 추세돌파 · 엘리엇 · 파동이 강한 타점이에요. BTC 하락장에서는 탑다운이 쉬고, 엘리엇은 BTC가 30일 신저가로 마감한 다음 날만 ③ 숏이 나와요. 투매 반등은 15분봉 타점이라 "과매도" 탭에서 보세요. 목표는 1차 익절가이고(엘리엇 ①② 롱은 전부 파는 마지막 익절가), 파동은 추적 손절로 끝나서 목표가 없어요. 합산 성적은 모든 타점을 합친 값(수수료 차감)이에요.',
    lv: (S, d, k) => { const x = (S.ents || []).filter(e => e.i === k && e.d === d).pop(); return x ? { e: x.e, s: x.s, t: x.t == null ? NaN : x.t } : null }, perf: S => ({ n: S.nT || 0, w: S.nW || 0, r: S.sumR || 0, u: 'R' }), exOf: (S, k) => { const ks = k >= 0 ? [...new Set((S.ents || []).filter(e => e.i === k).map(e => e.nm))] : []; return { f: [...new Set(ks.map(LC.IND.UNI3_.nmK))].join(' · '), ks } } }),
  ict: make({ id:'sc_ict', key:'ICT3', rail:'ICT', tf:'5m', recent:24, icon: I('M3 12h4l3-7 4 14 3-7h4'), note:'타점 = FVG/OB 지정가 체결. 킬존·상위 방향 조건은 지표 설정 그대로예요.', lv: (S, d) => S.dir === d && S.ent ? { e: S.ent, s: S.sl, t: S.tp1 } : null, perf: S => ({ n: S.nT || 0, w: S.nW || 0, r: S.sumR || 0, u: 'R' }) }),
  wyk: make({ id:'sc_wyk', key:'WYK5', rail:'와이코프', tf:'15m', recent:24, icon: I('M3 7h18M3 17h18M7 17l3-12 3 8 2-4'), note:'타점 = Spring·UTAD 뒤 SOS/SOW 봉 종가 진입 (v5.1 기본값, 지표 설정에서 되돌림 지정가로 바꿀 수 있어요). 4년 백테스트로 수수료 전 본전 수준이라 후보·복기용으로 보세요.', lv: (S, d) => S.pDir === d && S.pEnt ? { e: S.pEnt, s: S.pSl, t: S.pTp1 } : null, perf: S => S.cN ? ({ n: S.cN[0], w: S.cW[0], r: S.cR[0], u: 'R' }) : null }),
  osb: make({ id:'sc_osb', key:'OSB2', rail:'과매도', tf:'15m', recent:12, icon: I('M4 4v16h16M7 9l4 6 3-3 5 6'), note:'타점 = 투매 반등 A · B, 이중 과매도 반등(시장 투매 때만), BB 회귀, 스토퍼, 다이버전스 중 하나. 원본 7년 검증에서 효과가 보인 건 시장 투매 때의 투매 반등 A뿐이라, 투매 반등을 위에 두고 나머지는 "참고 신호"로 접어 두었어요. 알림도 기본은 A만 와요(위에서 바꿀 수 있어요). 드물게 나오고 여러 코인에서 한꺼번에 나오니 동시 보유 개수를 미리 정하세요. 합산 성적은 투매 반등 A 신호를 지표의 청산 시점(N봉 뒤)에 판 결과(%, 수수료 차감)예요.', lv: (S, d) => S.risk && S.risk.lv && (S.risk.isL ? 1 : -1) === d ? { e: S.risk.lv.ent, s: S.risk.lv.stp, t: S.risk.lv.tgt } : null, perf: S => S.stN ? ({ n: S.stN[12], w: S.stWin ? S.stWin[12] : null, r: S.stSum[12], u: '%' }) : null ,
    core: { name:'투매 반등', pick: (S, lo) => S.fl && S.fl.i >= lo ? { k: S.fl.i, lv: { e: S.fl.e, s: S.fl.s, t: S.fl.t } } : null, alert: [['A', '투매 반등 A만'], ['AB', 'A와 B'], ['all', '모든 신호']],
      say: (al, r) => al === 'all' || !!(r.ex && (r.ex.f === 'A' || (al === 'AB' && r.ex.f === 'B'))), refT: '볼린저 · 스토퍼 · 다이버전스', tip: '볼린저 회귀 · 스토퍼 · 다이버전스 같은 신호는 원본 7년 검증에서 무작위 진입과 비슷했어요. 효과가 보인 건 시장 투매 때의 투매 반등 A뿐이에요',
      none: g => g && g.on ? '시장 투매 중이에요. 깊이 빠진 코인에서 강한 반등 봉이 나오면 여기에 보여요.' : '지금은 투매 반등이 없어요. 비트코인이 크게 빠진 날에만 나오는 드문 자리예요 (원본에서 7년 동안 51일).' },
    src0: 'top', topN0: 120, slim: { dash: 0, surge: 0 }, exOf: (S, k) => ({ f: k >= 0 && S.fl && S.fl.i === k ? (S.fl.A ? 'A' : 'B') : '', g: S.gate && (S.gate.ret != null || S.gate.r4 != null) ? S.gate : null }),
    head: rows => { const g = (rows.find(r => r.ex && r.ex.g) || {}).ex, G = g && g.g, nA = rows.filter(r => r.ex && r.ex.f === 'A').length, nB = rows.filter(r => r.ex && r.ex.f === 'B').length;
      const pc = x => x == null || !isFinite(x) ? '-' : (x >= 0 ? '+' : '') + x.toFixed(1) + '%';
      return `<div class="tb-mk"><span class="${G && G.on ? 'down' : 'dim'}">${!G ? '시장 투매: 받는 중' : G.on ? `시장 투매 켜짐 · ${G.ageH != null ? G.ageH.toFixed(1) : '-'}시간째${G.old ? '' : ' (초입)'}` : '시장 투매 꺼짐 · 투매 반등 없음'}</span><span class="dim">${G ? `BTC 24시간 ${pc(G.ret)}${G.r4 != null ? ` · 4H RSI ${G.r4.toFixed(0)}` : ''}` : ''}</span></div>` +
        (nA + nB ? `<div class="tb-mk"><span class="up">투매 반등 A ${nA}개 · B ${nB}개 코인</span><span class="dim">원본은 동시 보유 3개 안쪽, 거래대금 큰 코인만</span></div>` : '') } }),
  bwj: make({ id:'sc_bwj', key:'BWJ', rail:'파동', tf:'1h', recent:12, icon: I('M3 16l4-8 4 5 4-9 6 10'), note:'타점 = 파동 후보 진입(E·A·B·C·D 셋업). 자동 매매 신호가 아니라 후보 자리예요.', lv: (S, d) => S.tDir === d && S.tEntry ? { e: S.tEntry, s: S.tSL, t: S.tTP1 } : null, perf: S => ({ n: S.nTrades || 0, w: S.nWin || 0, r: S.sumR || 0, u: 'R' }) }),
  bss: make({ id:'sc_bss', key:'BSFS', rail:'스윕숏', tf:'15m', recent:12, icon: I('M3 6h18M3 14h18M6 14l3 5 3-9 3 8 3-4'), note:'타점 = 박스 하단 스윕 뒤 복귀 실패 숏(봉 마감 진입, 주말 신호는 건너뜀). 하락장 데이터 위주로 검증된 설정이라 상승장에선 조심하세요.', lv: (S, d) => { const x = S.pos || S.last; return x && d < 0 ? { e: x.ent, s: x.stp, t: x.tgt } : null }, perf: S => ({ n: S.n || 0, w: S.w || 0, r: S.sumR || 0, u: 'R' }) }),
  bsl: make({ id:'sc_bsl', key:'BSFL', rail:'스윕롱', tf:'4h', recent:6, icon: I('M3 18h18M3 10h18M6 10l3-5 3 9 3-8 3 4'), note:'타점 = 박스 상단 스윕 뒤 하락 시도 실패 롱(봉 마감 진입, 4시간 EMA200 위에서만). 상승장용 4시간봉 전용이고, 원본 검증은 12개 코인 2024~2026년 거래당 평균 +0.43R이에요.', lv: (S, d) => { const x = S.pos || S.last; return x && d > 0 ? { e: x.ent, s: x.stp, t: x.tgt } : null }, perf: S => ({ n: S.n || 0, w: S.w || 0, r: S.sumR || 0, u: 'R' }) }),
  bws: make({ id:'sc_bws', key:'BWS', rail:'스윙', tf:'4h', recent:6, icon: I('M3 18c4-10 8-10 12 0s5-8 6-8'), note:'타점 = 파동 스윙 v4.2 진입 (A 후보 + 30일 추세 방향 + 주말 제외). 넓은 손절과 추적 손절을 쓰는 4시간봉 스윙이에요.', lv: (S, d) => S.tDir === d && S.tEntry ? { e: S.tEntry, s: S.tSL, t: S.tTP1 } : null, perf: S => ({ n: S.nTrades || 0, w: S.nWin || 0, r: S.sumR || 0, u: 'R' }) })
};
/* 스윕4H 탭: 업로드된 "박스 스윕 실패 스캐너 v6 (4시간봉)". 12코인의 4시간봉에 숏(목표 4R, 시장 펀딩비가 0보다 클 때만, 1.5R 벌면 한 번 더 얹기) · 롱(목표 2R)을 함께 돌려, 신호가 있는 코인 · 방향만 한 줄씩 보여요.
   늦게 봤을 때 아직 들어가도(한 번 더 얹어도) 되는지(신호 뒤 12시간 안 · 그 가격에서 0.3R 안)를 상태로 알려 주고, 준비 중인 숏은 자기 전에 걸어 둘 예약 주문 값까지 보여 줘요(v6). 창 · 새로고침 · 마감 확인 · 알림선 · 일지는 다른 탭과 같은 틀(make)을 쓰고, 표와 계산만 바꿔요 */
const BC = ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'BNB', 'ADA', 'LINK', 'AVAX', 'ZEC', '1000PEPE', 'SUI'].map(b => b + 'USDT');
SC.bs4 = make({ id:'sc_bs4', key:'BSFS', rail:'스윕4H', tf:'4h', recent:6, icon: I('M3 6h18M3 18h18M5 12l4 4 6-8 4 4'), note:'' });
/* 실전 기록: 규칙을 고정한 뒤(2026-12-25 5시, 한국)에 나온 신호 가운데 끝난 것만 모은 성적이에요 (왕복 수수료 0.11%를 뺀 R, 얹은 물량까지). 합계가 LIM 아래로 가면 "점검 필요"라고 알려요 */
const REC = { at: LC.IND.BS4.since, day: '2026-12-25', LIM: -15 }, NIGHT = 21;   /* NIGHT = 자기 전 예약을 알리는 마감 시각 (한국). 그 뒤로 두 번의 마감(1시 · 5시)이 새벽이에요 */
{ const coins0 = SC.bs4.coins, B4 = LC.IND.BS4, H = B4.LATE.h, late = z => { const P = z.pos, e = z.add ? P.ad : P.e, w = B4.LATE.r * P.rk; return [e - w, e + w] },   /* late = 늦게 들어가도(얹어도) 되는 가격 범위 */
  dm = t => { const d = new Date((t + 32400) * 1000); return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일` }, left = s => s <= 0 ? '지금' : s < 86400 ? `${Math.floor(s / 3600)}시간 뒤` : `${Math.floor(s / 86400)}일 뒤`,
  fR = r => Math.abs(r) < .05 ? '0.0R' : `${r > 0 ? '+' : '-'}${Math.abs(r).toFixed(1)}R`,
  /* 거래소에 그대로 넣을 값이라 그 코인의 가격 자릿수에 맞춰요 (아직 모르면 보통 쓰는 자릿수) */
  pxT = (s, v) => { const A = LC.app, n = A && A.precOf ? A.precOf(s, 'futures') : null; return n != null ? LC.fmtN(v, n) : LC.fmtPx(v) },
  /* 이 방향의 신호가 지금 나올 수 있는지 (그 방향 장세가 아니면 빈 글). 박스가 기준보다 넓으면 큰 봉이 8일 밖으로 빠질 때까지 나올 수 없어요 */
  canSay = (x, z) => !z.allow ? z.off && z.pr < 2 ? '시장 펀딩비가 0 이하라 쉬는 중' : '' : x.pct > z.cap ? `박스가 ${z.cap}%보다 넓어 신호는 빨라야 ${hm(z.soon)}` : z.d < 0 ? `${LC.fmtPx(x.lo)} 밑을 찍고 올라왔다가 다시 무너지면 신호` : `${LC.fmtPx(x.hi)} 위를 찍고 내려왔다가 다시 넘으면 신호`,
  sideSay = (x, z) => { const t = z.pr >= 2 ? '아래 표에 신호 있음' : canSay(x, z), n = z.d < 0 ? '숏' : '롱'; return !t || (!z.allow && !(z.off && z.pr < 2)) ? '' : z.allow && z.pr < 2 && x.pct > z.cap ? `${n} 장세, ${t}` : `${n}: ${t}` };
Object.assign(SC.bs4, {
  fin: (F => F.v === 5 ? F : { v: 5 })(store.get('sc_sc_bs4Fin', {})),   /* v = 스캐너 판. 옛 규칙으로 센 거래는 버리고, 받아 오는 봉에서 새 규칙으로 다시 세요 */
  def(){ return { label: '박스 스윕 실패 v6 (4시간봉)' } },
  /* k = 'S' 숏 · 'L' 롱 (없으면 우선순위가 높은 쪽). fin은 진행 중인 봉에서 손절이나 목표에 닿은 신호.
     한 번 더 얹을 수 있는 숏은 얹는 가격이 진입가(e)이고, 처음 신호가는 e1, 처음 신호가 확정된 때는 at0. 얹은 뒤 들고 있는 숏은 ad에 얹은 가격 */
  item(r, k){ if(!r || !r.x) return null; const z = k ? r.x[k] : this.side(r) > 0 ? r.x.L : r.x.S, P = z.pos, go = z.pr >= 6; if(!P) return null; const A = z.add, t = A ? P.mv : P.at, e = A ? P.ad : P.e;
    return { by: this.id, s: r.s, d: z.d, k: go ? 'new' : 'hold', t: P.at, at: t + 14400, age: Math.round((Math.floor(Date.now() / 144e5) * 14400 - t) / 14400), px: e, e, rk: P.rk, sl: P.s, tp: P.t, close: r.close, f: A ? '추가' : '', now: z.now, lim: go ? late(z) : undefined, fin: z.kind === 'stop' ? 'sl' : z.kind === 'tgt' ? 'tp' : null,
      ...(A ? { at0: P.at + 14400, e1: P.e, memo: `${this.info().name} · 4시간봉 숏에 한 번 더 얹기 (${hm(P.mv + 14400)} 마감, 종가 ${LC.fmtPx(P.ad)}. 처음 신호는 ${hm(P.at)} · ${LC.fmtPx(P.e)})` } : P.ad != null ? { ad: P.ad } : {}) } },
  nowItems(){ return (this.rows || []).flatMap(r => ['S', 'L'].map(k => this.item(r, k))).filter(Boolean) },
  /* 준비 줄의 단추가 쓰는 것: 신호가에 거는 알림선, 자기 전에 예약할 수 있는 숏이면 손절 · 목표까지 채운 일지(계획). 아직 신호가 아니라서 "지금" 탭에는 넘기지 않아요 */
  wait(r, k){ const z = r && r.x && k && r.x[k]; if(!z || z.kind !== 'ready' || z.brk) return null; const o = z.ord, L = z.d > 0; return { by: this.id, s: r.s, d: z.d, k: 'pend', t: r.x.t, at: r.x.t + 14400, age: 0, px: z.lv, e: z.lv, sl: o ? o.s : NaN, tp: o ? o.t : NaN, ...(o ? { rk: o.rk } : {}), close: r.close, f: '', fin: null, al: [[z.lv, '신호가', `스윕4H ${L ? '롱' : '숏'} 준비 · 4시간봉이 이 ${L ? '위' : '아래'}로 마감하면 신호`]],
    ...(o ? { memo: `${this.info().name} · 자기 전 예약 숏 (${pxT(r.s, o.e)}에 스톱 주문, ${H}시간 안에 안 걸리면 취소)` } : {}) } },
  act(a, s, k){ const r = (this.rows || []).find(x => x.s === s); doAct(this.app, a, this.item(r, k) || this.wait(r, k), this.info()) },
  async coins(){ return this.cfg.src === 'my' ? coins0.call(this) : BC },
  /* 실전 기록을 세기 시작하는 시각(초). 설정에서 날짜를 고르면 그날 0시(한국)부터예요 */
  recFrom(){ const t = Date.parse(`${this.cfg.rec || ''}T00:00:00+09:00`) / 1000; return t > 0 ? t : REC.at },
  /* 끝난 거래를 이 브라우저에 적어 둬요: 받아 오는 1,000봉(약 5개월 반) 밖으로 밀려난 거래도 계속 세려고요.
     적어 둔 것이 먼저예요. 받아 온 봉의 맨 앞쪽에서 다시 계산한 거래는 조금 다를 수 있어서, 적어 둔 거래와 시간이 겹치면 넣지 않아요 */
  keepFin(){ const from = this.recFrom(), L = this.fin; let ch = false;
    this.rows.forEach(r => r.x && [r.x.S, r.x.L].forEach(z => { const k = r.s + (z.d < 0 ? ':S' : ':L'), old = L[k] || [], add = z.fin.filter(q => q.t0 >= from && !old.some(o => q.t0 < o.t && o.t0 < q.t)); if(add.length){ L[k] = old.concat(add).sort((a, b) => a.t0 - b.t0); ch = true } }));
    if(ch) store.set('sc_sc_bs4Fin', L) },
  /* 실전 기록(n건 w승, 합계 s)과 가장 최근에 끝난 신호(last). 지금 목록에 있는 코인만 세요 */
  record(){ const from = this.recFrom(), o = { n: 0, w: 0, s: 0, last: null };
    this.rows.forEach(r => r.x && [r.x.S, r.x.L].forEach(z => { (this.fin[r.s + (z.d < 0 ? ':S' : ':L')] || []).forEach(q => { if(q.t0 >= from){ o.n++; o.w += q.r > 0 ? 1 : 0; o.s += q.r } }); const e = z.fin[z.fin.length - 1]; if(e && (!o.last || e.t > o.last.t)) o.last = { ...e, s: r.s, d: z.d } }));
    return o },
  /* 코인 상황 줄은 차트의 코인을 따라가요 (목록에 없으면 첫 코인) */
  onSymbol(){ if(this.rows && this.vis()) this.render() },
  build(){ const el = this.el; if(this.cfg.src !== 'my') this.cfg.src = 'base';
    el.innerHTML = `<div class="flow-ctl tb-ctl"><span class="seg"><button data-src="base" title="원본 스캐너의 12코인">12코인</button><button data-src="my">내 목록</button></span><label class="chk" title="신호가 없는 코인의 상태(대기 · 쉬는 중)와 코인마다의 최근 성적도 아래에 보여요"><input type="checkbox" data-c="all" ${this.cfg.all ? 'checked' : ''}>전부 보기</label><span></span>
        <label class="chk" title="사이트가 열려 있는 동안 4시간봉이 마감될 때마다 확인해서, 새 진입과 한 번 더 얹기 · 손절 옮기기를 소리와 함께 알려요. 밤 ${NIGHT}시에는 자기 전에 예약할 숏도 한 번에 알려요"><input type="checkbox" data-c="alert" ${this.cfg.alert ? 'checked' : ''}>새 진입 알림</label>
        <button class="hb" data-a="reload" title="지금 다시 받기">새로고침</button></div><div class="tb-head"></div>
      <div class="flow-ctl tb-opt" hidden><label title="이날 0시(한국)부터 나온 신호만 세요. 처음 값은 규칙을 고정한 2026년 12월 25일 오전 5시예요">실전 기록 시작일 <input type="date" data-c="rec" value="${esc(this.cfg.rec || REC.day)}"></label></div><div class="feed tb-feed"></div>
      <details class="tb-foot muted"><summary>이 표 읽는 법</summary>신호가 있는 코인만 보여요. R은 손절 폭이고, 숫자는 신호가 기준 지금 손익이에요(수수료 제외). "진입!"은 방금 마감된 4시간봉에서 나온 신호, "진입 가능"은 신호 뒤 ${H}시간 안이고 가격이 아직 신호가에서 0.3R 안에 있는 것, "이미 감"과 "밀림"은 ${H}시간 안이지만 0.3R 넘게 유리하게 가 버렸거나 불리하게 밀린 것이에요. "추가!"와 "추가 가능"은 잘 가고 있는 숏에 처음과 같은 수량을 한 번 더 얹고, 두 물량 모두 손절을 줄에 적힌 가격으로 옮기라는 뜻이에요(숫자는 두 물량을 더한 손익). "보유"는 ${H}시간이 지난 신호가 아직 손절 · 목표 · 시간 청산(24일)에 닿지 않은 것으로, 새로 들어가라는 뜻이 아니에요. "준비 ▼가격"은 4시간봉이 그 가격 아래로 마감하면 숏 신호, "▲가격"은 위로 마감하면 롱 신호예요. "돌파 중"은 지금 가격이 벌써 그 가격을 넘어선 것으로, 이대로 마감하면 신호가 돼요. "주말 건너뜀"은 토 · 일(UTC)에 나온 숏 신호라 진입하지 않는 것이고, 숏 장세 · 롱 장세는 그 방향이 허용된 코인 수예요(숏은 EMA200 + 3% 아래, 롱은 EMA200 위). 목표는 숏 4R · 롱 2R이에요.<br>
        <b>자기 전 예약</b>은 새벽 1시 · 5시 마감을 못 볼 때 쓰는 방법이에요. 준비 중인 숏의 가격에 스톱 숏 주문을 걸고, 줄에 적힌 손절 · 목표 · 수량을 같이 넣어 두세요. ${H}시간 안에 안 걸리면 취소하고, 체결됐으면 그 코인의 "진입!"은 건너뛰어요. 뒤에 "추가!"가 뜨면 그대로 하고, 아무 표시가 없으면 넣어 둔 손절 · 목표만 두고 24일 뒤에 정리해요. 원본의 과거 성적(12코인, 2020년 ~ 2026년 12월)은 새벽까지 다 보면 +298R, 자고 아침 9시에 확인하면 +268R, 숏 예약까지 걸면 +294R이었어요. 해마다 들쭉날쭉했고, 걸린 주문은 열에 일곱이 손해로 끝났어요. 롱은 예약보다 아침에 "진입 가능"을 보는 쪽이 나았어요. 사이트를 닫아 둬도 밤 9시에 예약할 숏을 휴대폰으로 받을 수 있어요 (내 서버 창에서 켜기, 서버 v2.8부터).<br>
        <b>시장 펀딩비</b>는 12개 코인의 최근 3일 평균 펀딩비 가운데 값이에요(바이낸스). 0 이하면 이미 숏이 몰린 시장이라 새 숏을 쉬고, 그때 나온 신호는 "펀딩비 건너뜀"으로 보여요. 이미 들고 있는 숏은 그대로 두고, 롱에는 쓰지 않아요. 원본은 트레이딩뷰의 펀딩비를 봐서, 0에 아주 가까울 때는 판단이 다를 수 있어요. 봉도 원본은 바이비트, 여기는 바이낸스 것이라 신호와 가격이 조금 다를 수 있어요.<br>
        <b>한 번 더 얹기</b>는 숏이 4시간봉 종가로 1.5R에서 2R을 벌고 있을 때 한 번만 해요. 손절을 +0.5R 자리로 옮기기 때문에, 얹은 뒤 손절이 나가도 손실은 1R을 넘지 않아요(급하게 움직여 체결가가 밀릴 때는 빼고요). 2R을 넘겨 마감했으면 더 얹지 않고 손절만 옮겨요. 옮긴 손절에는 "(옮김)"이 붙어요.<br>
        <b>정리 시한</b>은 신호 뒤 24일이에요. 그때까지 손절도 목표도 안 닿았으면 그 시각의 4시간봉 마감가에 정리해요. <b>박스</b>는 최근 48개 4시간봉(8일)의 고가와 저가이고, 차트에 띄운 코인을 보여 줘요(목록에 없으면 첫 코인). 숏은 박스 크기가 12% 이하, 롱은 15% 이하일 때만 신호가 나와요. <b>빨라야</b>는 큰 봉이 8일 밖으로 빠져서 새 신호가 나올 수 있는 가장 이른 마감 시각이에요. 지금 장세가 이어진다고 본 것이라, 새 고점이나 저점이 나오면 더 늦어져요.<br>
        <b>실전 기록</b>은 규칙을 고정한 뒤에 나온 신호 가운데 끝난 것만 모은 성적이에요(왕복 수수료 0.11%를 뺐고, 얹은 물량까지 더했어요). 합계가 ${REC.LIM}R 아래로 가면 "점검 필요"로 바뀌어요. 원본의 과거 성적대로라면 1년 안에 그럴 확률은 4%쯤이에요. 2026년 12월 25일에 숏 규칙이 바뀌어서 그때부터 새로 세요. <b>최근 60일</b>은 그 규칙을 지난 60일에 돌렸을 때 끝난 거래의 합계예요(수수료 뺌). 과거에는 이 값이 마이너스일 때 나온 신호도 나쁘지 않았으니, 이것만 보고 쉬거나 비중을 바꾸지 마세요.<br>
         수량은 Ctrl+K의 위험 설정으로, 진입 가능한 신호는 지금 가격, 나머지는 신호가 기준으로 계산하고 레버리지 5배를 넘지 않게 잘라요. 얹을 때도 처음과 같은 수량이라, 이미 얹은 숏은 "× 2"로 적어요. 마감된 4시간봉만 쓰기 때문에 한번 뜬 신호는 사라지지 않아요. 성적은 최근 1,000봉(약 5개월 반) 기준이고 수수료는 빼지 않았어요.</details>`;
    const seg = () => el.querySelectorAll('[data-src]').forEach(b => b.classList.toggle('on', b.dataset.src === this.cfg.src)); seg();
    /* 실전 기록 줄의 날짜를 누르면 시작일을 바꾸는 줄이 머리 아래에 펴져요 */
    const opt = el.querySelector('.tb-opt'); el.querySelector('.tb-head').onclick = e => { const b = e.target.closest('[data-a=rec]'); if(b){ opt.hidden = !opt.hidden; b.setAttribute('aria-expanded', !opt.hidden) } };
    opt.onchange = e => { const v = e.target.value; this.cfg.rec = /^\d{4}-\d\d-\d\d$/.test(v) && v !== REC.day ? v : ''; if(!v) e.target.value = REC.day; this.save(); if(this.rows) this.keepFin(); this.render() };
    el.querySelector('.tb-ctl').onclick = e => { const b = e.target.closest('button'); if(!b) return; if(b.dataset.src && b.dataset.src !== this.cfg.src){ this.cfg.src = b.dataset.src; this.save(); seg(); this.rows = null; this.load(true) } else if(b.dataset.a === 'reload'){ if(this.busy) busyMsg(this); this.load('btn') } };
    el.querySelector('.tb-ctl').onchange = e => { const k = e.target.dataset.c; if(k === 'all'){ this.cfg.all = e.target.checked; this.save(); this.render(); return } if(k !== 'alert') return; this.cfg.alert = e.target.checked; this.save();
      if(this.cfg.alert){ LC.toast && LC.toast(`박스 스윕 4시간봉 새 진입 · 추가 알림을 켰어요. 사이트가 열려 있는 동안 4시간봉이 마감될 때마다 확인하고, 밤 ${NIGHT}시에는 자기 전에 예약할 숏도 알려요`, 'ok'); if(window.Notification && Notification.permission === 'default') try{ Notification.requestPermission() }catch(_){} this.load(false) } };
    el.querySelector('.tb-feed').onclick = e => { const a = e.target.closest('[data-a]'), r = e.target.closest('[data-s]'); if(!r) return; if(a){ e.stopPropagation(); return this.act(a.dataset.a, r.dataset.s, r.dataset.k) } this.open(r.dataset.s, r.dataset.k) } },
  /* 줄을 누르면 그 코인 4시간봉에 그 방향 지표를 켜요 (숏은 4시간봉 규칙으로 계산돼요) */
  open(sym, k){ const r = (this.rows || []).find(x => x.s === sym); this.app.openSig({ s: sym, src: this.id, tf: '4h', d: (k ? k === 'L' : r && r.x && this.side(r) > 0) ? 1 : -1 }) },
  /* 한 코인에서 먼저 볼 쪽: 우선순위가 높은 쪽, 같으면 나중에 난 신호 */
  side(r){ const { S, L } = r.x; return L.pr > S.pr || (L.pr === S.pr && L.pos && S.pos && L.pos.at > S.pos.at) ? 1 : -1 },
  async load(force){
    if(this.busy){ if(force) this.again = true; return } if(!force && this.rows && Date.now() - this.at < 6e4) return; const src = this.cfg.src; this.busy = true; let list = BC; try{ list = await this.coins() }catch(_){}
    const out = [], q = list.slice(), old = force === 'retry' && this.rows ? new Map(this.rows.filter(r => !r.err).map(r => [r.s, r])) : new Map(); let done = 0; this.prog = `0 / ${list.length}`; this.render();
    /* 숏은 시장 펀딩비를 알아야 해서 같이 받아요. 못 받으면 쉬어야 할 신호를 새 진입으로 잘못 알릴 수 있어서, 그 줄들은 못 받은 것으로 두고 곧 다시 받아요 */
    const fund = B4.fund.ready((Math.floor(Date.now() / 144e5) - 1000) * 14400).then(() => true, () => false);
    try{ await Promise.all(Array.from({ length: 5 }, async () => { while(q.length && this.cfg.src === src){ const s = q.shift(); let row = old.get(s) || { s, err: true };
        if(row.err) try{ const c = await kl(s, '4h', 1000); if(!await fund) row = { s, err: true, fund: true }; else if(c.length > 60){ const x = B4.row4(c); LC.sigLog && LC.sigLog.feed('sc_bs4', s, '4h', c); LC.evid.put('sc_bs4', s, '4h', B4.open(c)); row = { s, x, close: x.close }; await tick() } }catch(e){}
        out.push(row); done++; this.prog = `${done} / ${list.length}`; this.status() } }));
      if(this.cfg.src === src){ this.rows = list.map(s => out.find(r => r.s === s)).filter(Boolean); this.at = Date.now(); this.keepFin(); retry.plan(this, this.rows.filter(r => r.err).length, Math.floor(Date.now() / 144e5)); this.notify(); }
    }catch(e){} finally{ this.busy = false; this.prog = ''; this.render(); if(this.again){ this.again = false; setTimeout(() => this.load(true), 50) } } },
  /* 방금 마감된 봉의 소식: 새 진입, 한 번 더 얹기, 손절만 옮기기. "내가 든 것"으로 표시한 숏의 뒤 두 가지는 거기서 알려요.
     밤 9시(한국) 마감 뒤에는 자는 동안 걸어 둘 수 있는 숏을 하나로 묶어서 한 번 */
  notify(){ if(!this.cfg.alert || !this.rows) return; const relay = [], p = LC.fmtPx; let ch = false;
    this.rows.forEach(r => { if(r.x) [r.x.S, r.x.L].forEach(z => { const P = z.pos, now = P && P.at === r.x.t; if(!P || (!now && P.mv !== r.x.t)) return; const id = `${r.s}:${r.x.t}:${z.d}${now ? '' : ':mv'}`; if(this.seen[id]) return; this.seen[id] = 1; ch = true; const mine = !now && LC.held && LC.held.on && LC.held.find('sc_bs4', r.s, z.d, P.at); if(mine && LC.held.rule(mine)) return;
      const L = z.d > 0, g = { src:'sc_bs4', tf:'4h', d: z.d, t: P.at }, ev = now ? LC.evid.line(r.s, g) : '', lt = P.mv && P.ad == null ? '' : late({ pos: P, add: !now }).map(p).join(' ~ '), what = now ? '타점' : P.ad != null ? '한 번 더 얹기' : '손절 옮기기',
        t = now ? `진입 ${p(P.e)} · 손절 ${p(P.s)} · 목표 ${p(P.t)} (${+(Math.abs(P.t - P.e) / P.rk).toFixed(1)}R)` : `${P.ad != null ? `추가 ${p(P.ad)} · ` : ''}손절 ${p(P.s)} (+${B4.F4.add.sl}R 자리) · 목표 ${p(P.t)}`,
        more = now ? [`${H}시간 안에 ${lt} 사이면 늦게 들어가도 돼요`, ...(ev ? [ev] : [])] : P.ad != null ? [`들고 있는 숏에 처음과 같은 수량을 한 번 더 얹고, 두 물량 모두 손절을 옮기세요`, `${H}시간 안에 ${lt} 사이면 늦게 얹어도 돼요. 얹지 않아도 손절은 옮기세요`] : [`들고 있는 숏이 ${B4.F4.add.max}R을 넘겨 마감해서, 더 얹지 않고 손절만 옮겨요`];
      LC.bigAlert && LC.bigAlert({ tag: '스윕4H 타점 알림', title: `${nm(r.s)} ${L ? '롱' : '숏'} ${what} (박스 스윕 실패)`, sub: `4시간봉 · ${t}`, list: more, dir: L ? 'up' : 'down', dirText: L ? '▲ 롱' : '▼ 숏', tone: L ? 'up' : 'down', sym: r.s, sig: g });
      if(now && LC.sigLog) LC.sigLog.add({ src:'sc_bs4', tf:'4h', s: r.s, d: z.d, e: P.e, sl: P.s, tp: P.t, t: P.at, at: P.at + 14400 });
      if(!srvHas(L ? 'sc_bsl' : 'sc_bs4', { s: r.s, d: z.d }) || !(now || LC.srv.atLeast(2.6))) relay.push({ sym: r.s, sig: g, text: `${nm(r.s)} ${L ? '롱' : '숏'} ${what} · 박스 스윕 실패 (4시간봉)\n${[t, ...more].join('\n')}` }) }) });
    const N = this.orders().filter(r => (r.x.t + 14400 + 32400) % 86400 === NIGHT * 3600), nid = N.length ? `ord:${N[0].x.t}` : ''; if(nid && !this.seen[nid]){ this.seen[nid] = 1; ch = true; const L = N.map(r => { const o = r.x.S.ord; return `${nm(r.s)} ${pxT(r.s, o.e)}에 스톱 숏 · 손절 ${pxT(r.s, o.s)} · 목표 ${pxT(r.s, o.t)}` }), end = `${H}시간 안에 안 걸리면 취소하세요`;
      LC.bigAlert && LC.bigAlert({ tag: '스윕4H 예약 알림', title: `자기 전 예약할 숏 ${N.length}개 (박스 스윕 실패)`, sub: '새벽 1시 · 5시 마감을 못 볼 때 걸어 두세요', list: [...L, end], dir: 'down', dirText: '▼ 숏', tone: 'alert', ms: 12000, go: () => LC.app.openScan('sc_bs4') });
      if(!srvBo()) relay.push({ sym: N[0].s, pn: 'sc_bs4', text: `자기 전 예약할 숏 ${N.length}개 · 박스 스윕 실패 (4시간봉)\n${[...L, end].join('\n')}` }) }
    if(relay.length && LC.srv && LC.srv.pushSig) LC.srv.pushSig(relay);
    if(ch){ const k = Object.keys(this.seen); if(k.length > 300) k.slice(0, k.length - 300).forEach(x => delete this.seen[x]); store.set('sc_sc_bs4Seen', this.seen) } },
  /* 자기 전에 예약 주문을 걸 수 있는 숏 (js/ind10.js의 ord) */
  orders(){ return (this.rows || []).filter(r => r.x && r.x.S.ord) },
  render(){
    if(!this.el || this.el.hidden) return; const head = this.el.querySelector('.tb-head'), feed = this.el.querySelector('.tb-feed'), rs = this.rows, C = this.cfg;
    if(!rs){ head.innerHTML = '<div class="tb-sum"><b>박스 스윕 실패 (4시간봉)</b> <span class="dim tb-st"></span></div>'; feed.innerHTML = `<div class="empty">${this.busy ? '코인들의 4시간봉을 받는 중이에요…' : '아직 받지 않았어요. 새로고침을 눌러 주세요.'}</div>`; this.status(); return }
    /* 코인 · 방향마다 한 줄. 원본처럼 우선순위가 높은 것부터, 같으면 코인 순서 */
    const ok = rs.filter(r => r.x), Z = rs.flatMap((r, i) => r.x ? ['S', 'L'].map((k, j) => ({ r, k, z: r.x[k], o: i * 2 + j })) : [{ r, z: { pr: 1 }, o: i * 2 }]).sort((a, b) => b.z.pr - a.z.pr || a.o - b.o), go = Z.filter(q => q.z.pr >= 6).length, sw = Z.filter(q => q.z.kind === 'sweep').map(q => nm(q.r.s) + (q.z.d < 0 ? '숏' : '롱')), al = k => ok.filter(r => r.x[k].allow).length,
      sum = k => ok.reduce((a, r) => [a[0] + r.x[k].n, a[1] + r.x[k].r], [0, 0]), sR = (n, r) => `${n}건 ${r >= 0 ? '+' : '-'}${Math.abs(r).toFixed(1)}R`, S = sum('S'), L = sum('L'), nx = (Math.floor(Date.now() / 144e5) + 1) * 14400, rc = store.get('riskCfg', {}), acct = +rc.acct, R = acct && +rc.pct ? acct * rc.pct / 100 : null, now = Date.now() / 1000;
    /* 다음 신호가 나올 수 있는 가장 이른 마감: 그 방향 장세이고 보유 중이 아닌 것들 가운데. 코인 상황은 차트의 코인(목록에 없으면 첫 코인) */
    const next = ok.flatMap(r => [r.x.S, r.x.L].filter(z => z.allow && (z.pr === 2 || !z.pos)).map(z => z.soon)), soon = next.length ? Math.min(...next) : null, close = Math.max(0, ...ok.map(r => r.x.t + 14400)), sym = nm((this.app && this.app.v && this.app.v.sym) || ''), at = ok.find(r => nm(r.s) === sym) || ok[0], rec = this.record(), bad = rec.s <= REC.LIM, fr = ok.find(r => r.x.f != null), od = this.orders(), wknd = [0, 6].includes(new Date().getUTCDay()), d60 = ok.flatMap(r => [r.x.S.d60, r.x.L.d60]).filter(Boolean).reduce((a, q) => [a[0] + q[0], a[1] + q[1]], [0, 0]);
    head.innerHTML = `<div class="tb-sum"><b class="${go ? 'up' : ''}">${go ? `지금 들어갈 수 있는 신호 ${go}개` : '지금 들어갈 신호 없음'}</b> <span class="dim tb-st"></span></div>
      <div class="tb-mk">${go || soon == null ? '' : `<span title="지금 장세가 이어진다고 볼 때 (보유 중인 신호가 있는 코인 · 방향은 빼고). 새 고점이나 저점이 나오면 더 늦어져요">${soon <= close + 14400 ? '새 신호: 다음 마감에 나올 수 있음' : `새 신호는 빨라야 ${hm(soon)}`}</span>`}<span class="dim">다음 4시간봉 마감 ${hm(nx).split(' ').pop()}</span></div>
      ${od.length ? `<div class="tb-mk b4-od" title="새벽 1시 · 5시 마감을 못 볼 때만 쓰세요. 아래 줄에 적힌 값으로 스톱 숏 주문을 걸고, ${H}시간 안에 안 걸리면 취소해요"><span>자기 전 예약할 숏 ${od.length}개: ${od.map(r => esc(nm(r.s))).join(', ')}</span></div>` : ''}
      <div class="tb-mk"><span title="그 방향 진입이 허용된 코인 수 (숏은 EMA200 + 3% 아래, 롱은 EMA200 위)">숏 장세 ${al('S')} · 롱 장세 ${al('L')}</span><span class="dim" title="박스를 벗어나서, 안으로 되돌아오는지 보는 중이에요">${sw.length ? '스윕 중: ' + sw.join(', ') : '스윕 중인 코인 없음'}</span></div>
      ${fr ? `<div class="tb-mk b4-fr" title="12개 코인의 최근 3일 평균 펀딩비 가운데 값이에요 (바이낸스, 마감된 4시간봉까지). 0 이하면 이미 숏이 몰린 시장이라 새 숏을 쉬어요. 들고 있는 숏은 그대로 둬요"><span${fr.x.foff ? ' class="warn"' : ''}>시장 펀딩비 ${B4.fP(fr.x.f)} · ${fr.x.foff ? '새 숏은 쉬는 중' : '숏 가능'}</span></div>` : ''}
      ${at ? `<div class="tb-mk b4-box" title="박스 = 최근 48개 4시간봉(8일)의 고가와 저가. 숏은 박스 크기가 12% 이하, 롱은 15% 이하일 때만 신호가 나와요. 차트에 띄운 코인이 목록에 있으면 그 코인을 보여 줘요"><span><b>${esc(nm(at.s))}</b> 최근 8일 박스 ${LC.fmtPx(at.x.lo)} ~ ${LC.fmtPx(at.x.hi)} (${at.x.pct.toFixed(1)}%)</span>${[at.x.S, at.x.L].map(z => sideSay(at.x, z)).filter(Boolean).map(t => `<span class="dim">${t}</span>`).join('')}</div>` : ''}
      <div class="tb-mk b4-rec" title="규칙을 고정한 뒤에 나온 신호 가운데 끝난 것만 모은 성적이에요 (왕복 수수료 0.11% 뺌). 합계가 ${REC.LIM}R 아래로 가면 규칙이 더는 안 통하는지 점검할 때예요. 날짜를 누르면 시작일을 바꿀 수 있어요"><span><span class="dim">실전 기록</span> <button class="b4-day" data-a="rec" aria-expanded="${!this.el.querySelector('.tb-opt').hidden}" title="시작일 바꾸기">${dm(this.recFrom())}부터</button> ${rec.n ? `<span class="${bad ? 'down' : rec.s >= 0 ? 'up' : 'warn'}">${rec.n}건 ${rec.w}승 ${rec.n - rec.w}패 ${fR(rec.s)}, ${bad ? '점검 필요' : '정상 범위'}</span>` : '아직 끝난 신호 없음'}</span>${rec.last ? `<span class="dim">최근 끝난 신호 ${esc(nm(rec.last.s))}${rec.last.d < 0 ? '숏' : '롱'} <span class="${rec.last.r > 0 ? 'up' : 'down'}">${fR(rec.last.r)}</span> (${dm(rec.last.t)})</span>` : ''}${d60[0] ? `<span class="dim" title="지금 규칙을 지난 60일에 돌렸을 때 끝난 거래의 합계예요 (수수료 뺌). 이것만 보고 쉬거나 비중을 바꾸지 마세요">최근 60일 ${d60[0]}건 <span class="${d60[1] >= 0 ? 'up' : 'down'}">${fR(d60[1])}</span></span>` : ''}</div>
      <div class="tb-mk" title="최근 1,000봉에서 규칙대로 거래했다고 친 결과 (수수료 안 뺌). 과거 성적이라 앞으로도 같다는 보장은 없어요"><span class="dim">최근 5개월 반</span><span><span class="${S[1] >= 0 ? 'up' : 'down'}">숏 ${sR(...S)}</span> · <span class="${L[1] >= 0 ? 'up' : 'down'}">롱 ${sR(...L)}</span></span></div>${LC.sigHist ? LC.sigHist.line('sc_bs4') : ''}`;
    const V = Z.filter(q => q.z.pr >= 1 || C.all), hAgo = t => { const h = Math.floor((now - t) / 3600); return h < 1 ? '방금' : `${h}시간 전` };
    feed.innerHTML = V.map(({ r, k, z }) => { if(!r.x) return `<div class="frow tb" data-s="${esc(r.s)}"><span><b>${esc(nm(r.s))}</b></span><span class="dim">자료 없음</span><span></span><small class="dim tb-2">${r.fund ? '시장 펀딩비를 받지 못했어요' : '이 코인의 봉을 받지 못했어요'}</small></div>`;
      const P = z.pos, up = z.d > 0, hot = z.pr >= 6, side = hot ? `<b class="tb-t ${up ? 'sig' : 'sgs'}">${up ? '▲ 롱' : '▼ 숏'}</b>` : `<b class="${z.pr ? up ? 'up' : 'down' : 'dim'}">${up ? '▲ 롱' : '▼ 숏'}</b>`, col = z.kind === 'stop' ? 'down' : z.kind === 'tgt' ? 'up' : z.kind === 'hold' ? (z.now >= 0 ? 'up' : 'down') : z.kind === 'gone' ? 'warn' : hot || z.kind === 'ready' ? '' : 'dim';
      const A = z.add, two = P && P.ad != null, t = P && (A ? P.mv : P.at) + 14400, live = hot && !A, O = z.ord, qp = O ? O.e : P ? live ? r.close : P.e : null, q = (P || O) && R ? Math.min(R / (O ? O.rk : live ? Math.abs(qp - P.s) : P.rk), acct * 5 / qp) : null, lv = z.kind === 'ready' ? pxT(r.s, z.lv) : '', st = lv ? `${z.brk ? '돌파 중' : '준비'} ${up ? '▲' : '▼'}${lv}` : z.txt, one = `최근 1,000봉 ${sR(z.n, z.r)}`;
      const sub = P ? `${hot ? `<span class="ew-l"><b>${late(z).map(LC.fmtPx).join(' ~ ')} 안이면 ${A ? '처음과 같은 수량을 한 번 더' : '진입 가능'}</b></span>` : ''}<span class="ew-l">신호가 ${LC.fmtPx(P.e)}${two ? ` · 추가 ${LC.fmtPx(P.ad)}` : ''} · <span class="down"${P.mv ? ' title="숏이 1.5R 넘게 벌어서 손절을 +0.5R 자리로 옮긴 값이에요. 물량이 둘이면 둘 다 이 값으로 옮기세요"' : ''}>손절 ${LC.fmtPx(P.s)}${P.mv ? ' (옮김)' : ''}</span> · <span class="up">목표 ${LC.fmtPx(P.t)}</span></span><span class="ew-l">${hm(t)}${z.pr === 7 || z.pr === 6 || z.pr === 4 ? ` (${hAgo(t)})` : ''} · 지금 ${LC.fmtPx(r.close)}${q ? ` · <span title="${live ? '지금 가격' : '신호가'}에 들어갈 때 Ctrl+K의 위험 설정으로 계산한 수량">수량 ${qtyT(q)}개${two && !A ? ' × 2' : ''}</span>` : ''}${C.all ? ` · ${one}` : ''}</span>${z.dl ? `<span class="ew-l${z.dl - now <= 172800 ? ' warn' : ''}" title="이때까지 손절도 목표도 안 닿았으면 그 시각의 4시간봉 마감가에 정리해요">정리 시한 ${hm(z.dl)} (${left(z.dl - now)})</span>` : ''}`
        : `<span class="ew-l">${lv ? z.brk ? `벌써 ${lv} ${up ? '위' : '아래'}예요. 이대로 마감하면 ${up ? '롱' : '숏'} 신호 · ` : `${lv} ${up ? '위' : '아래'}로 마감하면 ${up ? '롱' : '숏'} 신호 · ` : z.kind === 'wk' ? '토 · 일(UTC)에 나온 숏 신호라 진입하지 않아요 · ' : z.kind === 'fr' ? '시장 펀딩비가 0 이하일 때 나온 숏 신호라 진입하지 않아요 · ' : ''}지금 ${LC.fmtPx(r.close)}${C.all && r.x.dist != null ? ` · EMA200 대비 ${r.x.dist >= 0 ? '+' : '-'}${Math.abs(r.x.dist).toFixed(1)}%` : ''}${C.all ? ` · ${one}` : ''}</span>${O ? `<span class="ew-l" title="새벽 1시 · 5시 마감을 못 볼 때 이 값으로 스톱 숏 주문을 걸어 두세요. ${H}시간 안에 안 걸리면 취소하고, 체결됐으면 이 코인의 진입 신호는 건너뛰어요"><b>자기 전 예약</b> ${pxT(r.s, O.e)}에 스톱 숏 · <span class="down">손절 ${pxT(r.s, O.s)}</span> · <span class="up">목표 ${pxT(r.s, O.t)}</span></span><span class="ew-l">${q ? `<span title="신호가에 들어갈 때 Ctrl+K의 위험 설정으로 계산한 수량">수량 ${qtyT(q)}개</span> · ` : ''}${H}시간 안에 안 걸리면 취소</span>` : lv && !up && !z.brk && wknd ? '<span class="ew-l">토 · 일(UTC)에 마감되는 숏 신호는 건너뛰어요</span>' : ''}${z.pr === 0 && z.allow ? `<span class="ew-l">박스 ${r.x.pct.toFixed(1)}% · ${canSay(r.x, z).replace(/^박스가 /, '')}</span>` : ''}`;
      return `<div class="frow tb ew-r${hot ? ' b4-go' : ''}" data-s="${esc(r.s)}" data-k="${k}"><span><b>${esc(nm(r.s))}</b></span><span>${side}</span><span class="num"><b class="${col}">${st}</b></span><small class="dim tb-2">${sub}${P ? acts(this.item(r, k)) : acts(this.wait(r, k))}</small></div>` }).join('') || `<div class="empty">신호가 있는 코인이 없어요.${C.all ? '' : ' "전부 보기"를 켜면 나머지 코인의 상태도 보여요.'}</div>`;
    this.status() }
}) }
const LIST = LC.scanUi.tabs = Object.values(SC);   /* nowsig.js가 맨 앞에 "지금" 탭을 더해요 */
Object.assign(W, {
  tab(){ const t = store.get('myscTab', 'sc_now'); return LIST.find(x => x.id === t) ? t : 'sc_now' },
  /* 1년 성적이 손해라 접어 두는 탭 (js/evid.js의 OUT). 알림을 켰거나 지금 보고 있으면 그대로 보여요 */
  folds: x => LC.evid.OUT.has(x.id),
  mount(el, app){ this.el = el; this.app = app;
    el.innerHTML = `<div class="seg mysc-tabs">${[...LIST.filter(x => !this.folds(x)), null, ...LIST.filter(this.folds)].map(x => x ? `<button data-t="${x.id}" title="${esc(this.tip(x))}">${esc(x.rail)}${x.cfg.alert ? ' 🔔' : ''}</button>` : '<button class="mysc-more" data-a="fold"></button>').join('')}</div>${LIST.map(x => `<div class="mysc-b" data-b="${x.id}"></div>`).join('')}`;
    LIST.forEach(x => x.mount(el.querySelector(`[data-b="${x.id}"]`), app));
    el.querySelector('.mysc-tabs').onclick = e => { const b = e.target.closest('[data-t]'); if(b) return this.go(b.dataset.t); if(e.target.closest('[data-a=fold]')){ store.set('myscFold', !store.get('myscFold', false)); this.fold() } };
    this.go(this.tab(), true);
    el.addEventListener('change', e => { if(e.target.dataset.c === 'alert') this.marks() }) },
  marks(){ this.el.querySelectorAll('[data-t]').forEach(b => { const x = LIST.find(y => y.id === b.dataset.t); b.textContent = x.rail + (x.cfg.alert ? ' 🔔' : ''); b.title = this.tip(x) }); this.fold() },
  fold(){ const all = store.get('myscFold', false), cur = this.tab(), F = LIST.filter(this.folds), hid = F.filter(x => !all && !x.cfg.alert && x.id !== cur), m = this.el.querySelector('.mysc-more'); F.forEach(x => { this.el.querySelector(`[data-t="${x.id}"]`).hidden = hid.includes(x) });
    m.hidden = !F.length || (!all && !hid.length); m.textContent = all ? '접기' : `+${hid.length}`; m.setAttribute('aria-expanded', !!all); m.title = all ? '1년 성적이 손해인 스캐너를 다시 접어요' : `접어 둔 스캐너 보기: ${hid.map(x => x.rail).join(' · ')} (1년 성적이 손해예요)` },
  tip: x => x.tip || `${x.def() ? x.def().label : x.rail} · ${TFN[x.tf_]}`,
  go(id, quiet){ store.set('myscTab', id); this.el.querySelectorAll('[data-t]').forEach(b => b.classList.toggle('on', b.dataset.t === id)); this.fold(); { const b = this.el.querySelector(`[data-t="${id}"]`), r = b.parentNode; if(r.scrollWidth > r.clientWidth) r.scrollLeft = b.offsetLeft - (r.clientWidth - b.offsetWidth) / 2 }   /* 휴대폰은 탭이 한 줄이라 고른 탭이 보이게 */
    LIST.forEach(x => { x.el.hidden = x.id !== id }); if(!quiet || (!this.el.hidden && !this.app.asideHidden)) LIST.forEach(x => x.id === id && x.onShow(true)) },
  onShow(on){ if(on){ const x = LIST.find(y => y.id === this.tab()); x && x.onShow(true) } },
  onSymbol(){ const x = LIST.find(y => y.id === this.tab()); x && x.onSymbol && x.onSymbol() },
  open(id){ this.go(id); if(this.app){ this.app.isPhone ? this.app.mPanel('mysc') : (this.app.toggleAside && this.app.asideHidden && this.app.toggleAside(false), this.app.showPanel('mysc')) } }
});
/* 과매도 탭은 v3부터 기본 목록이 거래대금 상위 120 (원본 검증 범위). 예전 기본값(주요 20개)이 저장돼 있으면 한 번만 바꿔요 */
{ const c = store.get('sc_sc_osb', null); if(c && !c.v3){ if(c.src === 'base'){ c.src = 'top'; c.topN = 120; Object.assign(SC.osb.cfg, { src: 'top', topN: 120 }) } c.v3 = 1; SC.osb.cfg.v3 = 1; store.set('sc_sc_osb', c) } }
/* 예전 칸 이름으로 저장된 창은 묶음 창의 그 탭으로 */
{ const pid = store.get('panel', ''); if(/^sc_/.test(pid)){ store.set('myscTab', pid); store.set('panel', 'mysc') } }
LC.panels.push(W);
})();
