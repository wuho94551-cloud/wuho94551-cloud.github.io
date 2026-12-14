/* 오른쪽 창 "돌파": 추세 돌파 v5 규칙을 34개 코인에 한꺼번에 돌려 지금 신호·보유 상태를 보여요.
   원본의 "여러 코인 한눈에 보기" 표와 "동시에 보유할 최대 코인 수"를 옮긴 것. 창을 열었을 때만 봉을 받아요 (첫 화면 속도에 영향 없음). */
(() => {
const { $, esc, store } = LC;
const COINS = ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'BNB', '1000PEPE', 'NEAR', 'ENA', 'LINK', 'ADA', 'SUI', 'UNI', 'XMR', 'AVAX', 'AAVE', 'BCH', 'TAO', 'WLD', 'ZEC', 'LTC', 'TRX', 'XLM', 'ETC', 'DOT', 'FIL', 'HBAR', '1000SHIB', 'ICP', 'INJ', 'OP', 'APT', 'QNT', 'QTUM'];
const nm = s => s.replace(/^1000/, ''), TFN = { '1d':'일봉', '12h':'12시간봉' };
const P = {
  id:'tb', label:'추세 돌파 스캐너', icon:'<path d="M3 17h5l3-9 3 6h7"/><path d="M17 5h4v4"/><path d="M21 5l-6 6"/>',
  cfg: Object.assign({ tf:'1d', max:5, alert:false }, store.get('tbScan', {}), { tf:'1d' }),   /* 원본 최신판이 일봉 전용이라 12시간봉은 뺐어요 */ rows: null, at: 0, busy: false, seen: store.get('tbSeen', {}), mine: store.get('tbMine', {}), prev: store.get('tbPrev', {}),
  save(){ store.set('tbScan', this.cfg) },
  params(){ const v = this.app && this.app.v, i = v && v.inds.find(x => x.key === 'TBREAK'); return { ...LC.IND.DEFS.TBREAK.params, ...(i ? i.params : {}) } },
  mount(el, app){
    this.el = el; this.app = app;
    el.innerHTML = `<div class="flow-ctl tb-ctl"><span class="seg"><button data-tf="1d" title="원본 최신판은 일봉 전용이에요 (손절 폭 등급을 일봉으로만 검증)">일봉</button></span>
        <label title="규칙대로라면 동시에 들고 있을 수 있는 코인 수. 꽉 차면 새 신호는 건너뛰어요">최대 보유 <input type="number" data-c="max" min="1" max="34" value="${+this.cfg.max || 5}" style="width:48px"></label>
        <label class="chk" title="사이트가 열려 있는 동안 15분마다 확인해서 알려요. 새 매수 신호 확정, 그리고 보유 중인 코인의 1차 익절·손절·청산선 이탈. 내 보유(★)를 표시해 두면 익절·손절·청산은 그 코인만 알려요"><input type="checkbox" data-c="alert" ${this.cfg.alert ? 'checked' : ''}>신호·청산 알림</label>
        <button class="hb" data-a="reload" title="지금 다시 받기">새로고침</button></div>
      <div class="tb-head"></div><div class="feed tb-feed"></div>
      <details class="tb-foot muted"><summary>이 표 읽는 법</summary>추세 돌파 v5 규칙(1차 익절 5R, 하락장 돌파는 건너뜀)을 각 코인에 그대로 돌린 결과예요. "보유 중"은 규칙대로 했다면의 상태이고, 실제 내 계좌와는 상관없어요. 실제로 산 코인은 줄 오른쪽의 ☆를 눌러 ★로 표시해 두세요. 하나라도 표시하면 "최대 보유"를 내 실제 보유 수로 세고, 익절·손절·청산 알림도 그 코인만 와요. 표시는 이 브라우저에만 저장되고 거래소 계좌는 보지 않아요. 마지막 봉은 아직 진행 중이라 마감 전까지 바뀔 수 있어요. 줄을 누르면 그 코인 차트가 열려요.</details>`;
    const seg = () => el.querySelectorAll('[data-tf]').forEach(b => b.classList.toggle('on', b.dataset.tf === this.cfg.tf)); seg();
    el.querySelector('.tb-ctl').onclick = e => { const b = e.target.closest('button'); if(!b) return; if(b.dataset.tf && b.dataset.tf !== this.cfg.tf){ this.cfg.tf = b.dataset.tf; this.save(); seg(); this.rows = null; this.load(true) } else if(b.dataset.a === 'reload'){ if(this.busy && LC.scanUi) LC.scanUi.busyMsg(this); this.load(true) } };
    /* 숫자는 치는 즉시 반영해요 (칸을 벗어날 때 표를 다시 그리면 그 순간 누른 줄이 눌리지 않아서) */
    el.querySelector('.tb-ctl').oninput = e => { if(e.target.dataset.c === 'max'){ this.cfg.max = Math.max(1, Math.min(34, Math.round(+e.target.value) || 5)); this.save(); this.render() } };
    el.querySelector('.tb-ctl').onchange = e => { const k = e.target.dataset.c; if(k === 'alert'){ this.cfg.alert = e.target.checked; this.save(); if(this.cfg.alert) this.load(false) } };
    el.querySelector('.tb-feed').onclick = e => { const m = e.target.closest('[data-m]'); if(m){ e.stopPropagation(); const s = m.dataset.m; if(this.mine[s]) delete this.mine[s]; else this.mine[s] = 1; store.set('tbMine', this.mine); this.render(); return } const r = e.target.closest('[data-s]'); if(r) this.open(r.dataset.s) };
    /* 창이 보이면 10분마다, 알림을 켰으면 창이 닫혀 있어도 15분마다 다시 확인 */
    setInterval(() => { if(document.hidden) return; const open = !this.el.hidden && !this.app.asideHidden, age = Date.now() - this.at; if((open && age > 6e5) || (this.cfg.alert && age > 9e5)) this.load(false) }, 60000);
    if(this.cfg.alert) setTimeout(() => this.load(false), 20000);
  },
  onShow(on){ if(on){ this.render(); if(!this.rows || Date.now() - this.at > 6e5) this.load(false) } },
  open(sym){ const v = this.app.active || this.app.v; if(!v) return; if(v.tf !== this.cfg.tf) v.tf = this.cfg.tf; this.app.openSymbol(sym, 'futures'); this.app.syncHeader && this.app.syncHeader();
    setTimeout(() => { const w = this.app.v; if(w && !w.inds.some(i => i.key === 'TBREAK')) w.addInd('TBREAK') }, 900) },
  async load(force){
    if(this.busy){ if(force) this.again = true; return } if(!force && this.rows && Date.now() - this.at < 6e4) return; this.busy = true; const tf = this.cfg.tf, p = this.params(), D = LC.IND.DEFS.TBREAK, out = []; let done = 0; this.prog = `0 / ${COINS.length}`; this.render();
    try{ if(+p.reg !== 0 || +p.relMax > 0){ await LC.IND.btcReady('1d') }
      const q = COINS.slice(), one = async () => { while(q.length){ const b = q.shift(), s = b + 'USDT'; let row = { b, s, err: true };
          try{ const r = await LC.getJSON(`${LC.EP.futures.rest}/klines?symbol=${s}&interval=${tf}&limit=400`), c = r.map(k => ({ time: Math.floor(k[0] / 1000), open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] }));
            if(c.length > 25){ const o = D.calc(c, p, {}, null); if(o._st){ const lt = (o._trades || []).slice(-1)[0]; row = { b, s, st: o._st, t: c[c.length - 1].time, n: c.length, lt: lt ? { t: c[lt.i1].time, kind: lt.kind, net: lt.net, e: lt.e } : null } } } }catch(e){}
          out.push(row); done++; this.prog = `${done} / ${COINS.length}`; if(done % 6 === 0) this.status() } };
      await Promise.all(Array.from({ length: 6 }, one));
      if(this.cfg.tf === tf){ this.rows = COINS.map(b => out.find(x => x.b === b)).filter(Boolean); this.at = Date.now(); this.p = p; this.notify() }
    }catch(e){} finally{ this.busy = false; this.prog = ''; this.render(); if(this.again){ this.again = false; setTimeout(() => this.load(true), 50) } }
  },
  /* 상태 풀이: sig = 오늘(마지막 봉) 신호, hold = 보유 중, rest = 하락장 신호라 건너뜀, wait = 기다림 */
  kind(r){ if(!r.st) return 'err'; const s = r.st; return s.S !== 0 && s.skip ? 'rest' : s.S === 1 ? 'sig' : s.S === 2 ? 'hold' : 'wait' },
  notify(){ if(!this.rows) return; if(!this.cfg.alert){ this.watch(); return } let ch = false;
    this.rows.forEach(r => { const k = this.kind(r); if(k !== 'hold' || r.st.bars !== 0) return; const id = this.cfg.tf + ':' + r.s; if(this.seen[id] === r.t) return; this.seen[id] = r.t; ch = true;
      LC.bigAlert({ tag:'돌파 알림', title:`${nm(r.b)} 추세 돌파 매수 신호 확정`, sub:`${TFN[this.cfg.tf]} · 이번 봉 시가 ${LC.fmtPx(r.st.e)}에 진입 · 손절 ${LC.fmtPx(r.st.sp)}`, dir:'up', dirText:'▲ 돌파', tone:'up', sym:r.s }) });
    if(ch) store.set('tbSeen', this.seen); this.watch() },
  /* 보유 중이던 코인의 변화: 지난번 확인 때의 상태와 견줘 1차 익절·손절·청산을 알려요. 내 보유(★)가 하나라도 있으면 그 코인만 */
  watch(){ if(!this.rows) return; const tf = this.cfg.tf, only = Object.keys(this.mine).length > 0, R = n => (n >= 0 ? '+' : '−') + Math.abs(n).toFixed(2) + 'R';
    this.rows.forEach(r => { if(!r.st) return; const id = tf + ':' + r.s, was = this.prev[id], s = r.st, hold = this.kind(r) === 'hold', say = this.cfg.alert && (!only || this.mine[r.s]);
      if(was && was.h && say){ const same = hold && Math.abs(s.e - was.e) < 1e-12 * Math.max(1, s.e), mineTxt = this.mine[r.s] ? '내 보유 · ' : '';
        if(same && s.tk >= 1 && !(was.tk >= 1)) LC.bigAlert({ tag:'돌파 알림', title:`${nm(r.b)} 1차 익절 자리 도달`, sub:`${mineTxt}${TFN[tf]} · 진입 ${LC.fmtPx(s.e)} · 지금 손절 ${LC.fmtPx(s.sp)}`, dir:'up', dirText:'▲ 익절', tone:'up', sym:r.s });
        else if(!same && r.lt && Math.abs(r.lt.e - was.e) < 1e-12 * Math.max(1, was.e)) LC.bigAlert({ tag:'돌파 알림', title:`${nm(r.b)} ${r.lt.kind === 1 ? (r.lt.net >= 0 ? '손절선에서 정리' : '손절') : '청산선 이탈'}`, sub:`${mineTxt}${TFN[tf]} · 규칙상 결과 ${R(r.lt.net)}${r.lt.kind === 1 ? '' : ' · 봉 마감 전이면 바뀔 수 있어요'}`, dir:'down', dirText: r.lt.kind === 1 ? '▼ 손절' : '▼ 청산', tone:'down', sym:r.s }) }
      this.prev[id] = hold ? { h: 1, e: s.e, tk: s.tk } : { h: 0 } });
    store.set('tbPrev', this.prev) },
  status(){ LC.scanUi && LC.scanUi.busyBtn(this); const h = this.el && this.el.querySelector('.tb-st'); if(h) h.textContent = this.busy ? `불러오는 중 ${this.prog || ''}` : this.at ? `${Math.max(0, Math.round((Date.now() - this.at) / 60000))}분 전 확인` : '' },
  render(){
    if(!this.el || this.el.hidden) return; const head = this.el.querySelector('.tb-head'), feed = this.el.querySelector('.tb-feed'), rc = store.get('riskCfg', {}), R = rc.acct && rc.pct ? rc.acct * rc.pct / 100 : null, max = +this.cfg.max || 5;
    const money = x => R ? (x >= 0 ? '+' : '−') + '$' + Math.abs(x * R).toFixed(Math.abs(x * R) >= 100 ? 0 : 2) : (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(2) + 'R';
    if(!this.rows){ head.innerHTML = `<div class="tb-sum"><b>34개 코인 현황</b> <span class="dim tb-st"></span></div>`; feed.innerHTML = `<div class="empty">${this.busy ? '34개 코인의 ' + TFN[this.cfg.tf] + '을 받는 중이에요…' : '아직 받지 않았어요. 새로고침을 눌러 주세요.'}</div>`; this.status(); return }
    const K = r => this.kind(r), rows = this.rows, ruleHeld = rows.filter(r => K(r) === 'hold').length, myN = COINS.filter(b => this.mine[b + 'USDT']).length, held = myN || ruleHeld, full = held >= max, mk = (rows.find(r => r.st) || { st:{ mk:true } }).st.mk, p = this.p || this.params();
    head.innerHTML = `<div class="tb-sum ${full ? 'full' : ''}"><b>34개 코인 현황: ${myN ? '내 보유' : '보유'} ${held} / 최대 ${max}</b>${myN ? ` <span class="dim">규칙상 ${ruleHeld}</span>` : ''}${full ? ' <span>꽉 참, 새 신호는 건너뛰기</span>' : ''} <span class="dim tb-st"></span></div>
      <div class="tb-mk"><span class="${mk ? 'up' : 'down'}">${+p.reg === 0 ? '하락장 쉬기 꺼짐' : mk ? `상승장 (BTC가 ${p.maN}일 평균 위)` : `하락장 (BTC가 ${p.maN}일 평균 아래) · 새 진입 쉬기`}</span><span class="dim">한 번 손절 ${R ? '$' + R.toFixed(2) : '1R'} · 돌파 ${p.n}봉 / 청산 ${p.x}봉</span></div>`;
    const ord = { sig:0, hold:1, rest:2, wait:3, err:4 }, dist = r => r.st && r.st.hi ? (r.st.hi / r.st.close - 1) * 100 : 999;
    const wd = r => r.st && r.st.rk ? r.st.rk / (+p.atrK || 2) * 2 / r.st.close * 100 : 99;   /* 오늘 신호가 겹치면 ★(손절 폭 좁은 것)부터 (원본 알림 안내) */
    const my = r => this.mine[r.s] ? 0 : 1, list = rows.slice().sort((a, b) => (K(a) === 'sig' ? -1 : my(a)) - (K(b) === 'sig' ? -1 : my(b)) || ord[K(a)] - ord[K(b)] || (K(a) === 'hold' ? a.st.bars - b.st.bars : K(a) === 'sig' ? wd(a) - wd(b) : dist(a) - dist(b)));
    feed.innerHTML = list.map(r => { const k = K(r), s = r.st; let tag, val, sub;
      if(k === 'err'){ tag = '<span class="dim">자료 없음</span>'; val = ''; sub = '이 코인의 봉을 받지 못했어요' }
      else if(k === 'sig'){ const wL = s.rk / (+p.atrK || 2) * 2 / s.close * 100; tag = `<b class="tb-t sig">오늘 신호${wL < 8 ? ' ★' : ''}</b>`; val = full ? '<span class="down">건너뛰기 (꽉 참)</span>' : `다음 봉 시가 매수 (손절 폭 ${wL.toFixed(1)}%)`; sub = `예상 손절 ${LC.fmtPx(s.close - s.rk)} 근처${R ? ` · 살 수량 ${(R / s.rk).toPrecision(4)}개 (약 $${(R / s.rk * s.close).toFixed(0)})` : ''} · 봉 마감 후 확정` }
      else if(k === 'hold'){ const pnl = s.real + s.rem * (s.close - s.e) / s.rk; tag = `<b class="tb-t hold">보유 중</b>`; val = `<span class="${pnl >= 0 ? 'up' : 'down'}">${money(pnl)}</span>`;
        sub = `${s.bars === 0 ? '이번 봉 시가 진입' : s.bars + '봉째'} · 진입 ${LC.fmtPx(s.e)} · 손절 ${LC.fmtPx(s.sp)}${s.tk >= 1 ? ' · 1차 익절 완료' : ` · 1차 익절 ${LC.fmtPx(s.e + (+p.tp1r) * s.rk)}`}` }
      else if(k === 'rest'){ tag = `<span class="tb-t rest">쉬는 중</span>`; val = '<span class="dim">하락장 신호</span>'; sub = '신호가 났을 때 하락장이어서 이번 거래는 건너뛰어요' }
      else { const d = dist(r); tag = `<span class="tb-t wait">기다림</span>`; val = `<span class="dim">돌파선까지 ${d >= 0 ? '+' : ''}${d.toFixed(1)}%</span>`; sub = `돌파선 ${LC.fmtPx(s.hi)} · 지금 ${LC.fmtPx(s.close)}` }
      const mn = !!this.mine[r.s]; if(mn && k !== 'hold' && k !== 'err') sub = '내 보유로 표시했지만 규칙상으로는 보유가 아니에요 (청산됐거나 신호 전) · ' + sub;
      return `<div class="frow tb${mn ? ' mine' : ''}" data-s="${esc(r.s)}"><span><b>${esc(nm(r.b))}</b></span><span>${tag}</span><span class="num">${val}</span><button class="tb-my${mn ? ' on' : ''}" data-m="${esc(r.s)}" title="${mn ? '내 보유 표시 끄기' : '실제로 들고 있으면 눌러서 표시해요'}">${mn ? '★' : '☆'}</button><small class="dim tb-2">${sub}</small></div>` }).join('');
    this.status();
  }
};
P.COINS = COINS; LC.panels.push(P); LC.tbScan = P;
})();
