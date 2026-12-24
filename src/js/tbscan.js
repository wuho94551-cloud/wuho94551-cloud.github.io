/* 오른쪽 창 "돌파": 추세 돌파 v5 규칙을 34개 코인에 한꺼번에 돌려 지금 신호·보유 상태를 보여요.
   원본의 "여러 코인 한눈에 보기" 표와 "동시에 보유할 최대 코인 수(먼저 들어간 것까지만)"를 옮긴 것. 창을 열었을 때만 봉을 받아요 (첫 화면 속도에 영향 없음). */
(() => {
const { $, esc, store } = LC;
const COINS = ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'BNB', '1000PEPE', 'NEAR', 'ENA', 'LINK', 'ADA', 'SUI', 'UNI', 'XMR', 'AVAX', 'AAVE', 'BCH', 'TAO', 'WLD', 'ZEC', 'LTC', 'TRX', 'XLM', 'ETC', 'DOT', 'FIL', 'HBAR', '1000SHIB', 'ICP', 'INJ', 'OP', 'APT', 'QNT', 'QTUM'];
const nm = s => s.replace(/^1000/, ''), TFN = { '1d':'일봉', '12h':'12시간봉' };
const P = {
  id:'tb', label:'추세 돌파 스캐너', icon:'<path d="M3 17h5l3-9 3 6h7"/><path d="M17 5h4v4"/><path d="M21 5l-6 6"/>',
  cfg: Object.assign({ tf:'1d', max:5, alert:false }, store.get('tbScan', {}), { tf:'1d' }),   /* 원본 최신판이 일봉 전용이라 12시간봉은 뺐어요 */ rows: null, at: 0, busy: false, seen: store.get('tbSeen', {}), mine: store.get('tbMine', {}), prev: store.get('tbPrev', {}),
  save(){ store.set('tbScan', this.cfg) },
  params(){ const v = this.app && this.app.v, i = v && v.inds.find(x => x.key === 'TBREAK' && !x._tmp); return { ...LC.IND.DEFS.TBREAK.params, ...(i ? i.params : {}) } },
  mount(el, app){
    this.el = el; this.app = app;
    el.innerHTML = `<div class="flow-ctl tb-ctl"><span class="seg"><button data-tf="1d" title="원본 최신판은 일봉 전용이에요 (손절 폭 등급을 일봉으로만 검증)">일봉</button></span>
        <label title="규칙대로라면 동시에 들고 있을 수 있는 코인 수. 먼저 들어간 코인이 자리를 차지하고, 꽉 찬 날의 신호는 건너뛰어요">최대 보유 <input type="number" data-c="max" min="1" max="34" value="${+this.cfg.max || 5}" style="width:48px"></label>
        <label class="chk" title="사이트가 열려 있는 동안(다른 탭을 보고 있어도) 15분마다, 그리고 일봉이 마감되면 바로 확인해서 알려요. 새 롱·숏 신호 확정, 시장이 바뀐 날(상승장·큰 하락장), 그리고 보유 중인 코인의 1차 익절·손절·청산선 이탈. 자리가 없어서 건너뛸 신호는 하나로 묶어요. 익절·손절·청산은 자리를 얻은 코인만, 내 보유(★)를 표시해 두면 그 코인만 알려요"><input type="checkbox" data-c="alert" ${this.cfg.alert ? 'checked' : ''}>신호·청산 알림</label>
        <button class="hb" data-a="reload" title="지금 다시 받기">새로고침</button></div>
      <div class="tb-head"></div><div class="feed tb-feed"></div>
      <details class="tb-foot muted"><summary>이 표 읽는 법</summary>추세 돌파 v5 규칙(롱은 1차 익절 5R, 하락장 돌파는 건너뜀 · 숏은 큰 하락장에서만, 1차 익절 3R)을 각 코인에 그대로 돌린 결과예요. 신호가 겹치면 손절 폭이 좁은 것부터 위에 나와요. 최대 보유는 먼저 들어간 순서로 세요. 자리가 꽉 찬 날 나온 신호는 규칙에서도 건너뛴 것이라 "자리 밖"으로 아래에 따로 보여 주고, 위쪽 "자리 성적"은 이렇게 자리를 지켰을 때의 결과를 최근 약 1,000일에서 더한 값이에요(A급 · 숏 위험 배수와 수수료 포함). 위험은 A급 ★ 2배, B급 1배, 숏은 시험 단계라 0.5배로 잡아요(지표 설정에서 바꿀 수 있어요). "보유 중"은 규칙대로 했다면의 상태이고, 실제 내 계좌와는 상관없어요. 자리는 정리한 다음 날부터 비어요. 실제로 산 코인은 줄 오른쪽의 ☆를 눌러 ★로 표시해 두세요. 하나라도 표시하면 "최대 보유"를 내 실제 보유 수로 세고, 익절·손절·청산 알림도 그 코인만 와요. 표시는 이 브라우저에만 저장되고 거래소 계좌는 보지 않아요. 마지막 봉은 아직 진행 중이라 마감 전까지 바뀔 수 있어요. 줄을 누르면 그 코인 차트가 열려요.</details>`;
    const seg = () => el.querySelectorAll('[data-tf]').forEach(b => b.classList.toggle('on', b.dataset.tf === this.cfg.tf)); seg();
    el.querySelector('.tb-ctl').onclick = e => { const b = e.target.closest('button'); if(!b) return; if(b.dataset.tf && b.dataset.tf !== this.cfg.tf){ this.cfg.tf = b.dataset.tf; this.save(); seg(); this.rows = null; this.load(true) } else if(b.dataset.a === 'reload'){ if(this.busy && LC.scanUi) LC.scanUi.busyMsg(this); this.load(true) } };
    /* 숫자는 치는 즉시 반영해요 (칸을 벗어날 때 표를 다시 그리면 그 순간 누른 줄이 눌리지 않아서) */
    el.querySelector('.tb-ctl').oninput = e => { if(e.target.dataset.c === 'max'){ this.cfg.max = Math.max(1, Math.min(34, Math.round(+e.target.value) || 5)); this.save(); this.render(); LC.srv && LC.srv.tbMax && LC.srv.tbMax() } };
    el.querySelector('.tb-ctl').onchange = e => { const k = e.target.dataset.c; if(k === 'alert'){ this.cfg.alert = e.target.checked; this.save(); if(this.cfg.alert) this.load(false) } };
    el.querySelector('.tb-feed').onclick = e => { const m = e.target.closest('[data-m]'); if(m){ e.stopPropagation(); const s = m.dataset.m; if(this.mine[s]) delete this.mine[s]; else this.mine[s] = 1; store.set('tbMine', this.mine); this.render(); return } const a = e.target.closest('[data-a]'), r = e.target.closest('[data-s]'); if(!r) return; if(a){ e.stopPropagation(); return LC.scanUi.act(this.app, a.dataset.a, this.item((this.rows || []).find(x => x.s === r.dataset.s)), this.info()) } this.open(r.dataset.s) };
    /* 창이 보이면 10분마다, 알림을 켰으면 창이 닫혀 있거나 다른 탭을 보고 있어도 15분마다, 그리고 일봉이 마감되면(20초 뒤) 바로 다시 확인 */
    const dayN = t => Math.floor((t - 2e4) / 864e5);
    setInterval(() => { const open = !document.hidden && !this.el.hidden && !this.app.asideHidden, now = Date.now(), age = now - this.at; if((open && age > 6e5) || (this.cfg.alert && age > 9e5) || ((open || this.cfg.alert) && this.at && dayN(now) > dayN(this.at))) this.load(false); else if((open || this.cfg.alert) && LC.scanUi.retry.due(this)) this.load('retry') }, 60000);
    if(this.cfg.alert) setTimeout(() => this.load(false), 20000);
  },
  onShow(on){ if(on){ this.render(); if(!this.rows || Date.now() - this.at > 6e5) this.load(false) } },
  open(sym){ this.app.openSig({ s: sym, src: 'tb', tf: this.cfg.tf }) },
  async load(force){
    if(this.busy){ if(force) this.again = true; return } if(!force && this.rows && Date.now() - this.at < 6e4) return; this.busy = true; const tf = this.cfg.tf, p = this.params(), D = LC.IND.DEFS.TBREAK, out = [], day = Math.floor(Date.now() / 864e5) * 86400, useB = +p.reg !== 0 || +p.useShort !== 0 || +p.relMax > 0,
      old = force === 'retry' && this.rows ? new Map(this.rows.filter(r => r.st).map(r => [r.s, r])) : new Map(); let done = 0; this.prog = `0 / ${COINS.length}`; this.render();
    try{ if(useB) await LC.IND.btcReady('1d', day - (1004 + Math.max(+p.maN || 100, +p.momN || 365)) * 86400, day);
      const q = COINS.slice(), one = async () => { while(q.length){ const b = q.shift(), s = b + 'USDT'; let row = old.get(s) || { b, s, err: true };
          /* 일봉 1,000개: 어느 코인이 먼저 자리를 차지했는지 알려면 지난 거래까지 있어야 해요 (처음만 다 받고 다음부터는 새 봉만). 비트코인 자료가 없으면 장세를 모르니 신호로 치지 않아요 */
          if(row.err) try{ const c = await LC.scanKl(s, tf, 1000);
            if(c.length > 25){ const o = D.calc(c, p, {}, null), T = o._trades || []; if(o._st && !(useB && o._st.mode == null)){ LC.evid.put('tb', s, tf, o); const lt = T[T.length - 1]; row = { b, s, st: o._st, t: c[c.length - 1].time, n: c.length, tr: T.map(x => ({ t0: c[x.i0].time, t1: c[x.i1].time, d: x.dir, net: x.net, w: x.w, k: x.kind })), lt: lt ? { t: c[lt.i1].time, t0: c[lt.i0].time, kind: lt.kind, net: lt.net, e: lt.e, dir: lt.dir } : null } } } }catch(e){}
          out.push(row); done++; this.prog = `${done} / ${COINS.length}`; if(done % 6 === 0) this.status() } };
      await Promise.all(Array.from({ length: 6 }, one));
      if(this.cfg.tf === tf){ this.rows = COINS.map(b => out.find(x => x.b === b)).filter(Boolean); this.at = Date.now(); this.p = p; LC.scanUi.retry.plan(this, this.rows.filter(r => !r.st).length, day); this.notify(); if(LC.sigLog) LC.sigLog.feedTb(this.rows) }
    }catch(e){} finally{ this.busy = false; this.prog = ''; this.render(); if(this.again){ this.again = false; setTimeout(() => this.load(true), 50) } }
  },
  /* 상태 풀이: sig = 오늘(마지막 봉) 신호, hold = 보유 중, rest = 하락장 신호라 건너뜀, wait = 기다림. 숏(sigS · holdS)이 있으면 숏이 먼저 (원본 표와 같게) */
  kind(r){ if(!r.st) return 'err'; const s = r.st, h = s.sh; if(h && h.S) return h.S === 1 ? 'sigS' : 'holdS'; return s.S !== 0 && s.skip ? 'rest' : s.S === 1 ? 'sig' : s.S === 2 ? 'hold' : 'wait' },
  info(){ return { name: '추세 돌파', label: LC.IND.DEFS.TBREAK.label, tf: this.cfg.tf } },
  /* 보유 중인 줄을 공통 신호 모양으로 (🔔 · 📒). 1차 익절을 마쳤으면 목표는 없고 손절선만 */
  item(r){ const k = r ? this.kind(r) : ''; if(!/^hold/.test(k)) return null; const S = k === 'holdS', x = S ? r.st.sh : r.st, p = this.p || this.params(), q = S ? +p.tp1Rs : +p.tp1r, d = S ? -1 : 1, t = r.t - x.bars * 86400;
    return { by: 'tb', s: r.s, d, k: x.bars ? 'hold' : 'new', t, at: t, rk: x.rk, age: x.bars, px: x.e, e: x.e, sl: x.sp, tp: x.tk >= 1 || !(q > 0) ? NaN : x.e + d * q * x.rk, tpN: '1차 익절가', close: r.st.close, memo: `추세 돌파 · 일봉 ${S ? '숏' : '롱'} (${new Date(t * 1000).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric' })} 시가 진입 신호, 위험 ${this.mul(r)}배)` } },
  /* "지금" 탭에 보낼 신호: 자리를 얻은 보유(내 보유 ★ 포함)와, 오늘 일봉이 이대로 마감되면 확정될 신호(빈자리 수만큼, 손절 폭이 좁은 것부터) */
  nowItems(){ if(!this.rows) return []; const LG = this.ledger(), my = Object.keys(this.mine).length, free = (+this.cfg.max || 5) - (my || LG.open.size), rkOf = r => this.kind(r) === 'sigS' ? r.st.sh.rk : r.st.rk;
    const sig = this.rows.filter(r => /^sig/.test(this.kind(r))).sort((a, b) => rkOf(a) / a.st.close - rkOf(b) / b.st.close).slice(0, Math.max(0, free)).map(r => { const d = this.kind(r) === 'sigS' ? -1 : 1; return { s: r.s, d, k: 'soon', t: r.t, at: r.t + 86400, e: r.st.close, sl: r.st.close - d * rkOf(r), tp: NaN, close: r.st.close } });
    return [...sig, ...this.rows.filter(r => this.seated(r, LG) || this.mine[r.s]).map(r => this.item(r)).filter(Boolean)] },
  /* 위험 배수: 숏 mulS, A급(손절 폭 8% 미만) mulA, 그 밖 1 */
  mul(r){ const p = this.p || this.params(), sh = /S$/.test(this.kind(r)), w = sh ? null : r.st.w; return sh ? +p.mulS || 1 : w != null && w < 8 ? +p.mulA || 1 : 1 },
  /* 자리 장부: 원본의 "동시에 보유할 최대 코인 수 (먼저 들어간 것까지만)". 34개 코인의 지난 거래(tr)와 지금 보유를 날짜순으로 늘어놓고, 자리가 꽉 찬 날의 신호는 건너뛴 것으로 쳐요.
     같은 날 여러 신호면 손절 폭이 좁은 것부터. 정리한 날의 자리는 다음 날 시가부터 비어요 (그날 장중이나 종가에 정리했으니까). 롱과 숏은 따로 세요.
     open = 지금 자리를 차지한 포지션, took = 자리를 얻은 적 있는 거래, all = 자리와 상관없이 신호대로면 보유 수. 성적의 R에는 위험 배수(A급 · 숏)와 수수료가 들어 있어요 */
  ledger(max = +this.cfg.max || 5){
    const p = this.p || this.params(), mA = +p.mulA > 0 ? +p.mulA : 1, mS = +p.mulS > 0 ? +p.mulS : 1, wv = x => x.w == null ? 99 : x.w, L = []; let from = Infinity;
    (this.rows || []).forEach(r => { if(!r.st) return; const s = r.st, h = s.sh, at = b => r.t - (b || 0) * 86400; from = Math.min(from, at(r.n - 1)); (r.tr || []).forEach(t => L.push({ s: r.s, ...t }));
      if(s.S === 2 && !s.skip) L.push({ s: r.s, d: 1, t0: at(s.bars), t1: Infinity, w: s.w }); if(h && h.S === 2) L.push({ s: r.s, d: -1, t0: at(h.bars), t1: Infinity, w: h.w }) });
    L.sort((a, b) => a.t0 - b.t0 || wv(a) - wv(b));
    let on = [], skip = 0; const took = new Set(), done = [];
    L.forEach(x => { on = on.filter(o => o.t1 >= x.t0); if(on.length >= max){ skip++; return } on.push(x); took.add(x.s + '|' + x.d + '|' + x.t0); if(x.t1 < Infinity) done.push(x) });
    const open = new Set(on.filter(o => o.t1 === Infinity).map(o => o.s + '|' + o.d)), yr = {}; let sum = 0, top = 0, dd = 0, win = 0;
    done.sort((a, b) => a.t1 - b.t1).forEach(x => { const r = x.net * (x.d < 0 ? mS : x.w != null && x.w < 8 ? mA : 1), y = new Date(x.t1 * 1000).getUTCFullYear(); sum += r; top = Math.max(top, sum); dd = Math.max(dd, top - sum); if(r > 0) win++; yr[y] = (yr[y] || 0) + r });
    return { open, took, all: L.filter(x => x.t1 === Infinity).length, n: done.length, win, sum, dd, yr, skip, from } },
  /* 지금 보유 중인 줄이 자리를 얻은 것인지 */
  seated(r, LG){ const k = this.kind(r); return /^hold/.test(k) && LG.open.has(r.s + '|' + (k === 'holdS' ? -1 : 1)) },
  /* 시장이 바뀐 날: 상승장 1 · 큰 하락장 -1 · 약한 하락장 0. 진행 중인 일봉은 장중에 오락가락해서, 마감된 마지막 일봉(modeC)으로 봐요 */
  market(){ const m = (this.rows.find(r => r.st && r.st.modeC != null) || { st: {} }).st.modeC; if(m == null) return; const was = store.get('tbMode', null); if(was === m) return; store.set('tbMode', m); if(was == null || !this.cfg.alert) return;
    const p = this.p || this.params(), s = +p.useShort !== 0;
    LC.bigAlert({ tag:'돌파 알림', title: m === 1 ? '시장 바뀜: 상승장' : m ? '시장 바뀜: 큰 하락장' : '시장 바뀜: 약한 하락장', sub: m === 1 ? `BTC 일봉이 ${p.maN}일 평균 위에서 마감했어요. ${s ? '숏은 정리하고 ' : ''}이제 롱 신호를 봐요` : m ? `BTC 일봉이 ${p.maN}일 평균과 ${p.momN}일 전 가격보다 낮게 마감했어요. 롱은 쉬고 ${s ? '숏만 봐요 (시험 단계)' : '새 진입도 쉬어요'}` : `방향이 애매한 구간이에요. ${s ? '숏은 정리하고 ' : ''}새 진입은 쉬어요`, dir: m === 1 ? 'up' : 'down', dirText: m === 1 ? '▲ 상승장' : '▼ 하락장', tone: m === 1 ? 'up' : 'down', sym:'BTCUSDT', sig: { src:'tb', tf: this.cfg.tf } }) },
  notify(){ if(!this.rows) return; this.market(); if(!this.cfg.alert){ this.watch(); return } let ch = false; const max = +this.cfg.max || 5, LG = this.ledger(max), off = [], wOf = r => { const x = /S$/.test(this.kind(r)) ? r.st.sh : r.st; return x.w == null ? 99 : x.w };
    const fresh = this.rows.filter(r => { const k = this.kind(r); return (k === 'hold' && r.st.bars === 0) || (k === 'holdS' && r.st.sh.bars === 0) }).sort((a, b) => wOf(a) - wOf(b));
    /* 자리: 내 보유(★)를 표시해 두었으면 그 수로, 아니면 규칙 장부로 세요. 자리를 얻은 신호는 하나씩, 자리가 없는 신호는 하나로 묶어서 알려요 */
    const mineN = COINS.filter(b => this.mine[b + 'USDT'] && !fresh.some(r => r.b === b)).length, my = Object.keys(this.mine).length > 0, take = my ? fresh.slice(0, Math.max(0, max - mineN)) : fresh.filter(r => this.seated(r, LG)), n0 = my ? mineN : LG.open.size - take.length;
    fresh.forEach(r => { const id = this.cfg.tf + ':' + r.s; if(this.seen[id] === r.t) return; this.seen[id] = r.t; ch = true; const no = take.indexOf(r), tail = ` · 자리 ${n0 + no + 1}/${max}`; if(no < 0){ off.push(r); return }
      const g = { src:'tb', tf: this.cfg.tf, d: this.kind(r) === 'holdS' ? -1 : 1, t: r.t }, ev = LC.evid.line(r.s, g), more = ev ? { list: [ev] } : {};
      { const S = this.kind(r) === 'holdS', q = S ? r.st.sh : r.st; LC.sigLog && LC.sigLog.add({ src:'tb', tf:'1d', s: r.s, d: S ? -1 : 1, e: q.e, sl: q.sp, t: r.t, at: r.t }) }
      if(this.kind(r) === 'holdS'){ const h = r.st.sh; LC.bigAlert({ tag:'돌파 알림', title:`${nm(r.b)} 숏 신호 확정 (시험 단계)`, sub:`${TFN[this.cfg.tf]} · 이번 봉 시가 ${LC.fmtPx(h.e)}에 숏 · 손절 ${LC.fmtPx(h.sp)} · 위험 ${this.mul(r)}배${tail}`, ...more, dir:'down', dirText:'▼ 숏', tone:'down', sym:r.s, sig: g }); return }
      LC.bigAlert({ tag:'돌파 알림', title:`${nm(r.b)} 추세 돌파 롱 신호 확정${r.st.w != null && r.st.w < 8 ? ' ★' : ''}`, sub:`${TFN[this.cfg.tf]} · 이번 봉 시가 ${LC.fmtPx(r.st.e)}에 진입 · 손절 ${LC.fmtPx(r.st.sp)}${this.mul(r) !== 1 ? ` · 위험 ${this.mul(r)}배 (A급)` : ''}${tail}`, ...more, dir:'up', dirText:'▲ 돌파', tone:'up', sym:r.s, sig: g }) });
    if(off.length) LC.bigAlert({ tag:'돌파 알림', title:`자리가 없어 건너뛸 신호 ${off.length}개`, sub:`${off.slice(0, 8).map(r => nm(r.b) + (this.kind(r) === 'holdS' ? ' 숏' : ' 롱')).join(', ')}${off.length > 8 ? ` 외 ${off.length - 8}개` : ''} · ${my ? '내 보유가' : '규칙대로면'} 이미 ${max}자리가 찼어요`, dir:'', tone:'alert', go: () => this.app.openScan('tb') });
    if(ch) store.set('tbSeen', this.seen); this.watch() },
  /* 내 보유(★) 표시하기 · 지우기 ("내가 든 것"으로 표시하면 같이 켜져요) */
  star(s, on){ if(on) this.mine[s] = 1; else delete this.mine[s]; store.set('tbMine', this.mine); this.render() },
  /* 보유 중이던 코인의 변화: 지난번 확인 때의 상태와 견줘 1차 익절·손절·청산을 알려요. 내 보유(★)가 하나라도 있으면 그 코인만, 없으면 규칙에서 자리를 얻은 코인만 */
  watch(){ if(!this.rows) return; const LG = this.ledger(), tf = this.cfg.tf, only = Object.keys(this.mine).length > 0, R = n => (n >= 0 ? '+' : '−') + Math.abs(n).toFixed(2) + 'R';
    this.rows.forEach(r => { if(!r.st) return; const id = tf + ':' + r.s, was = this.prev[id], kd = this.kind(r), sh = kd === 'holdS', s = sh ? r.st.sh : r.st, hold = kd === 'hold' || sh, wasS = !!(was && was.d < 0), inS = hold ? this.seated(r, LG) : !r.lt || r.lt.t0 == null || LG.took.has(r.s + '|' + r.lt.dir + '|' + r.lt.t0), say = this.cfg.alert && (only ? this.mine[r.s] : inS) && !(LC.held && LC.held.on && LC.held.follows('tb', r.s, wasS ? -1 : 1));   /* "내가 든 것"으로 표시한 코인은 거기서 알려요 */
      if(was && was.h && say){ const same = hold && sh === wasS && Math.abs(s.e - was.e) < 1e-12 * Math.max(1, s.e), mineTxt = this.mine[r.s] ? '내 보유 · ' : '';
        if(same && s.tk >= 1 && !(was.tk >= 1)) LC.bigAlert({ tag:'돌파 알림', title:`${nm(r.b)} ${sh ? '숏 ' : ''}1차 익절 자리 도달`, sub:`${mineTxt}${TFN[tf]} · 진입 ${LC.fmtPx(s.e)} · 지금 손절 ${LC.fmtPx(s.sp)}`, dir: sh ? 'down' : 'up', dirText: sh ? '▼ 익절' : '▲ 익절', tone:'up', sym:r.s, sig: { src:'tb', tf } });
        else if(!same && r.lt && (r.lt.dir < 0) === wasS && Math.abs(r.lt.e - was.e) < 1e-12 * Math.max(1, was.e)) LC.bigAlert({ tag:'돌파 알림', title:`${nm(r.b)} ${wasS ? '숏 ' : ''}${r.lt.kind === 1 ? (r.lt.net >= 0 ? '손절선에서 정리' : '손절') : r.lt.kind === 4 ? '정리 (큰 하락장 끝)' : '청산선 이탈'}`, sub:`${mineTxt}${TFN[tf]} · 규칙상 결과 ${R(r.lt.net)}${r.lt.kind === 1 ? '' : ' · 봉 마감 전이면 바뀔 수 있어요'}`, dir: wasS ? 'up' : 'down', dirText: `${wasS ? '▲' : '▼'} ${r.lt.kind === 1 ? '손절' : '청산'}`, tone:'down', sym:r.s, sig: { src:'tb', tf } }) }
      this.prev[id] = hold ? { h: 1, e: s.e, tk: s.tk, ...(sh ? { d: -1 } : {}) } : { h: 0 } });
    store.set('tbPrev', this.prev) },
  status(){ if(!LC.scanUi) return; LC.scanUi.busyBtn(this); const h = this.el && this.el.querySelector('.tb-st'); if(h) h.textContent = LC.scanUi.stTxt(this) },
  render(){
    if(!this.el || this.el.hidden) return; const head = this.el.querySelector('.tb-head'), feed = this.el.querySelector('.tb-feed'), rc = store.get('riskCfg', {}), R = rc.acct && rc.pct ? rc.acct * rc.pct / 100 : null, max = +this.cfg.max || 5;
    const money = (x, R) => R ? (x >= 0 ? '+' : '−') + '$' + Math.abs(x * R).toFixed(Math.abs(x * R) >= 100 ? 0 : 2) : (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(2) + 'R';
    if(!this.rows){ head.innerHTML = `<div class="tb-sum"><b>34개 코인 현황</b> <span class="dim tb-st"></span></div>`; feed.innerHTML = `<div class="empty">${this.busy ? '34개 코인의 ' + TFN[this.cfg.tf] + '을 받는 중이에요…' : '아직 받지 않았어요. 새로고침을 눌러 주세요.'}</div>`; this.status(); return }
    const K = r => this.kind(r), rows = this.rows, LG = this.ledger(max), ruleHeld = LG.open.size, myN = COINS.filter(b => this.mine[b + 'USDT']).length, held = myN || ruleHeld, free = Math.max(0, max - held), full = !free, sg1 = x => (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(1), ST = (rows.find(r => r.st) || { st:{ mk:true, mode:null } }).st, mk = ST.mk, p = this.p || this.params(), useS = +p.useShort !== 0, pc = x => (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(1) + '%', bear = ST.mode === -1,
      mkT = ST.mode == null ? (mk ? '시장 자료 없음' : '하락장 · 새 진입 쉬기') : `${ST.mode === 1 ? '상승장: 롱' : bear ? `큰 하락장: ${useS ? '숏만 (시험)' : '쉬기'}` : '약한 하락장: 새 진입 쉬기'} · BTC가 ${p.maN}일 평균보다 ${pc(ST.ma)}${ST.old == null ? '' : `, ${p.momN}일 전보다 ${pc(ST.old)}`}`;
    head.innerHTML = `<div class="tb-sum ${full ? 'full' : ''}"><b>34개 코인 현황: ${myN ? '내 보유' : '규칙상 보유'} ${held} / 최대 ${max}</b>${myN ? ` <span class="dim">규칙상 ${ruleHeld}</span>` : ''} <span>${full ? '꽉 참, 새 신호는 건너뛰기' : `${free}자리 비어 있음`}</span> <span class="dim tb-st"></span></div>
      <div class="tb-mk"><span class="${mk ? 'up' : 'down'}">${+p.reg === 0 ? '하락장 쉬기 꺼짐 · ' : ''}${mkT}</span><span class="dim">한 번 손절 ${R ? `A급 $${(R * p.mulA).toFixed(2)} · B급 $${R.toFixed(2)}${useS ? ` · 숏 $${(R * p.mulS).toFixed(2)}` : ''}` : `A급 ${+p.mulA}배 · B급 1R${useS ? ` · 숏 ${+p.mulS}배` : ''}`} · 돌파 ${p.n}봉 / 청산 ${p.x}봉</span></div>
      ${LG.n ? `<div class="tb-mk" title="먼저 들어간 ${max}개까지만 들고 갔다면의 결과예요 (꽉 찬 날의 신호 ${LG.skip}개는 건너뜀). A급 · 숏 위험 배수와 수수료가 들어 있고, 과거 성적이라 앞으로도 같다는 보장은 없어요"><span class="${LG.sum > 0 ? 'up' : 'down'}">자리 ${max}개 성적: ${LG.n}회 · 승률 ${Math.round(LG.win / LG.n * 100)}% · 합 ${sg1(LG.sum)}R</span><span class="dim">최근 1,000일 · 최대 낙폭 −${LG.dd.toFixed(1)}R · ${Object.keys(LG.yr).sort().map(y => `${y}년 ${sg1(LG.yr[y])}`).join(' · ')}</span></div>` : ''}${LG.all > ruleHeld ? `<div class="tb-mk"><span class="dim">신호대로 다 잡으면 ${LG.all}개지만, 먼저 들어간 ${max}개까지만 잡는 규칙이에요. 나머지는 아래에 "자리 밖"으로 있어요</span></div>` : ''}${LC.sigHist ? LC.sigHist.line('tb') : ''}`;
    const ord = { sig:0, sigS:0, hold:1, holdS:1, rest:2, wait:3, err:9 }, out = r => /^hold/.test(K(r)) && !this.seated(r, LG), rk = r => out(r) ? 5 : ord[K(r)], shW = bear && useS, dist = r => shW ? (r.st && r.st.lo20 ? (1 - r.st.lo20 / r.st.close) * 100 : 999) : r.st && r.st.hi ? (r.st.hi / r.st.close - 1) * 100 : 999;
    const isSig = r => /^sig/.test(K(r)), barsOf = r => K(r) === 'holdS' ? r.st.sh.bars : r.st.bars;
    const wd = r => { const x = K(r) === 'sigS' ? r.st.sh : r.st; return x && x.rk ? x.rk / (+p.atrK || 2) * 2 / r.st.close * 100 : 99 };   /* 오늘 신호가 겹치면 손절 폭이 좁은 것부터 (원본 알림 안내) */
    const my = r => this.mine[r.s] ? 0 : 1, list = rows.slice().sort((a, b) => (isSig(a) ? -1 : my(a)) - (isSig(b) ? -1 : my(b)) || rk(a) - rk(b) || (/^hold/.test(K(a)) ? barsOf(a) - barsOf(b) : isSig(a) ? wd(a) - wd(b) : dist(a) - dist(b)));
    const seat = new Set(list.filter(isSig).slice(0, free).map(r => r.s)), noSeat = '<span class="down">건너뛰기 (자리 없음)</span>';   /* 신호가 자리보다 많으면 손절 폭이 좁은 것부터 */
    feed.innerHTML = list.map(r => { const k = K(r), s = r.st, RM = R && s ? R * this.mul(r) : null, of = out(r); let tag, val, sub;
      if(k === 'err'){ tag = '<span class="dim">자료 없음</span>'; val = ''; sub = '이 코인의 봉을 받지 못했어요' }
      else if(k === 'sigS'){ const h = s.sh, w = wd(r); tag = '<b class="tb-t rest">숏 신호 (시험)</b>'; val = !seat.has(r.s) ? noSeat : `다음 봉 시가 숏 (손절 폭 ${w.toFixed(1)}%)`; sub = `예상 손절 ${LC.fmtPx(s.close + h.rk)} 근처 · 위험 ${this.mul(r)}배${RM ? ` · 숏 수량 ${(RM / h.rk).toPrecision(4)}개 (약 $${(RM / h.rk * s.close).toFixed(0)})` : ''} · 봉 마감 후 확정` }
      else if(k === 'holdS'){ const h = s.sh, pnl = h.real + h.rem * (h.e - s.close) / h.rk; tag = of ? '<span class="tb-t wait">숏 (자리 밖)</span>' : '<b class="tb-t rest">숏 보유 중</b>'; val = `<span class="${of ? 'dim' : pnl >= 0 ? 'up' : 'down'}">${money(pnl, RM)}</span>`;
        sub = `${h.bars === 0 ? '이번 봉 시가 진입' : h.bars + '봉째'} · 진입 ${LC.fmtPx(h.e)} · 손절 ${LC.fmtPx(h.sp)}${h.tk >= 1 ? ' · 1차 익절 완료' : +p.tp1Rs > 0 ? ` · 1차 익절 ${LC.fmtPx(h.e - p.tp1Rs * h.rk)}` : ''}` }
      else if(k === 'sig'){ const wL = s.rk / (+p.atrK || 2) * 2 / s.close * 100; tag = `<b class="tb-t sig">롱 신호${wL < 8 ? ' ★' : ''}</b>`; val = !seat.has(r.s) ? noSeat : `다음 봉 시가 매수 (손절 폭 ${wL.toFixed(1)}%)`; sub = `예상 손절 ${LC.fmtPx(s.close - s.rk)} 근처${this.mul(r) !== 1 ? ` · 위험 ${this.mul(r)}배` : ''}${RM ? ` · 살 수량 ${(RM / s.rk).toPrecision(4)}개 (약 $${(RM / s.rk * s.close).toFixed(0)})` : ''} · 봉 마감 후 확정` }
      else if(k === 'hold'){ const pnl = s.real + s.rem * (s.close - s.e) / s.rk; tag = of ? '<span class="tb-t wait">롱 (자리 밖)</span>' : '<b class="tb-t hold">롱 보유 중</b>'; val = `<span class="${of ? 'dim' : pnl >= 0 ? 'up' : 'down'}">${money(pnl, RM)}</span>`;
        sub = `${s.bars === 0 ? '이번 봉 시가 진입' : s.bars + '봉째'} · 진입 ${LC.fmtPx(s.e)} · 손절 ${LC.fmtPx(s.sp)}${s.tk >= 1 ? ' · 1차 익절 완료' : ` · 1차 익절 ${LC.fmtPx(s.e + (+p.tp1r) * s.rk)}`}` }
      else if(k === 'rest'){ tag = `<span class="tb-t rest">쉬는 중</span>`; val = '<span class="dim">하락장 신호</span>'; sub = '신호가 났을 때 하락장이어서 이번 거래는 건너뛰어요' }
      else if(shW){ const d = dist(r); tag = '<span class="tb-t wait">기다림 (숏)</span>'; val = `<span class="dim">숏 돌파선까지 −${d.toFixed(1)}%</span>`; sub = `숏 돌파선 ${LC.fmtPx(s.lo20)} · 지금 ${LC.fmtPx(s.close)}` }
      else { const d = dist(r); tag = `<span class="tb-t wait">기다림</span>`; val = `<span class="dim">돌파선까지 ${d >= 0 ? '+' : ''}${d.toFixed(1)}%</span>`; sub = `돌파선 ${LC.fmtPx(s.hi)} · 지금 ${LC.fmtPx(s.close)}` }
      if(of) sub = `들어간 날 ${max}자리가 차 있어서 규칙에서는 건너뛴 신호예요 · ` + sub;
      const mn = !!this.mine[r.s]; if(mn && !/^hold/.test(k) && k !== 'err') sub = '내 보유로 표시했지만 규칙상으로는 보유가 아니에요 (청산됐거나 신호 전) · ' + sub;
      if(!of || mn) sub += LC.scanUi.acts(this.item(r));
      return `<div class="frow tb${mn ? ' mine' : ''}" data-s="${esc(r.s)}"><span><b>${esc(nm(r.b))}</b></span><span>${tag}</span><span class="num">${val}</span><button class="tb-my${mn ? ' on' : ''}" data-m="${esc(r.s)}" title="${mn ? '내 보유 표시 끄기' : '실제로 들고 있으면 눌러서 표시해요'}">${mn ? '★' : '☆'}</button><small class="dim tb-2">${sub}</small></div>` }).join('');
    this.status();
  }
};
P.COINS = COINS; LC.panels.push(P); LC.tbScan = P;
})();
