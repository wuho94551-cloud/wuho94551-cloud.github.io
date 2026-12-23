/* 오른쪽 창 "내 지표 스캐너"의 첫 탭 "지금": 스캐너 13개(내 지표 10 · 돌파 · 엘리엇 · 페이드)가 찾은 신호 가운데 아직 유효한 것만 코인별로 모아 보여 줘요.
   따로 계산하지 않고 각 스캐너가 만든 신호(item)를 그대로 써요. 열어 둔 동안만, 확인할 때가 된 스캐너부터 하나씩 차례로 받아요. */
(() => {
const { esc, store } = LC, SU = LC.scanUi, S = LC.sigScan;
const nm = s => s.replace(/^1000/, '').replace(/USDT$/, ''), TFN = { '5m':'5분봉', '15m':'15분봉', '1h':'1시간봉', '4h':'4시간봉', '1d':'일봉' };
/* fam = 같은 규칙을 쓰는 신호를 묶는 이름. 통합 타점의 추세돌파와 돌파 스캐너처럼 뿌리가 같은 신호를 두 가지 근거로 세지 않으려고 써요.
   ind = 그 신호를 차트에 그리는 지표(둘이면 [롱, 숏]), cand = 원본 설명이 "후보 · 복기용"인 지표, keep = 봉이 마감되지 않았어도 다시 확인하는 간격(ms), gate = 시장 투매가 아니면 받을 필요가 없는 탭 */
const FAM = { T:'trend', L:'sweep', S:'sweep', BW:'wave', EF:'fade', TD:'top' }, famOf = k => FAM[k] || (/^EW/.test(k) ? 'ew' : /^MG/.test(k) ? 'flush' : 'uni');
const SRC = [
  { id:'tb', n:'돌파', P: LC.tbScan, ind:'TBREAK', fam:'trend', keep: 9e5 },
  { id:'ews', n:'엘리엇', P: LC.ewScan, ind:'EWS', fam:'ew' },
  { id:'sc_u4', n:'통합4H', P: S.u4, ind:'UNI3' },
  { id:'sc_uni', n:'통합', P: S.uni, ind:'UNI3' },
  { id:'sc_bs4', n:'스윕4H', P: S.bs4, ind:['BSFL', 'BSFS'], fam:'sweep' },
  { id:'sc_bsl', n:'스윕롱', P: S.bsl, ind:'BSFL', fam:'sweep' },
  { id:'sc_bws', n:'스윙', P: S.bws, ind:'BWS', fam:'wave' },
  { id:'fs', n:'페이드', P: LC.fScan, ind:'EFADE', fam:'fade' },
  { id:'sc_bss', n:'스윕숏', P: S.bss, ind:'BSFS', fam:'sweep' },
  { id:'sc_bwj', n:'파동', P: S.bwj, ind:'BWJ', fam:'wave', cand: true },
  { id:'sc_wyk', n:'와이코프', P: S.wyk, ind:'WYK5', fam:'wyk', cand: true },
  { id:'sc_ict', n:'ICT', P: S.ict, ind:'ICT3', fam:'ict' },
  { id:'sc_osb', n:'과매도', P: S.osb, ind:'OSB2', fam:'flush', gate: true }];
const ago = s => { const m = Math.max(0, Math.round((Date.now() / 1000 - s) / 60)); return m < 1 ? '방금' : m < 60 ? `${m}분 전` : m < 2880 ? `${Math.round(m / 60)}시간 전` : `${Math.round(m / 1440)}일 전` }, held = s => { const t = ago(s); return t === '방금' ? '방금 진입' : t.replace(' 전', '째 보유') };
const SEC5 = ['여러 근거가 같은 방향', '방금 나온 신호', '대기 주문 · 마감 전', '오래 들고 있는 것', '방향이 엇갈림'];
const N = {
  id:'sc_now', rail:'지금', tip:'스캐너 13개가 찾은 신호 가운데 아직 유효한 것만 코인별로 모아 봐요',
  cfg: Object.assign({ alert:false, side:'all', both:false, pick:false, off:[] }, store.get('nowSig', {})), busy:false, at:0, cur:null, cards:[],
  save(){ store.set('nowSig', this.cfg) },
  def(){ return { label:'지금 신호' } },
  on(s){ return !this.cfg.off.includes(s.id) },
  vis(){ const W = this.W || (this.W = LC.panels.find(x => x.id === 'mysc')); return !!(this.el && !this.el.hidden && W.el && !W.el.hidden && !this.app.asideHidden && !document.hidden) },
  mount(el, app){ this.el = el; this.app = app; const c = this.cfg;
    el.innerHTML = `<div class="flow-ctl tb-ctl"><span class="seg"><button data-d="all">전체</button><button data-d="1">롱</button><button data-d="-1">숏</button></span><label class="chk" title="서로 다른 규칙 두 가지 이상이 같은 방향을 가리키는 코인만"><input type="checkbox" data-c="both" ${c.both ? 'checked' : ''}>겹침만</label><button class="hb nw-pk" data-a="pick" aria-expanded="${!!c.pick}" title="볼 스캐너 고르기와 스캐너마다 찾은 신호 수"></button>
        <button class="hb" data-a="reload" title="모든 스캐너를 지금 다시 확인해요">새로고침</button></div>
      <div class="nw-held" hidden></div><div class="nw-src"></div><div class="tb-head"></div><div class="feed tb-feed nw-feed"></div>
      <details class="tb-foot muted"><summary>이 표 읽는 법</summary>신호 옆의 📌를 눌러 "들어감"으로 표시하면 맨 위 "내가 든 것"에 올라가요. 지금 몇 R인지 보여 주고, 규칙대로라면 손절을 옮기거나 정리할 때 알려요(사이트가 열려 있는 동안. 서버를 켜 두면 지금 손절가와 목표가는 사이트를 닫아도 와요). 거래소 계좌는 보지 않으니, 정리했으면 "정리함"을 눌러 주세요. 결과가 매매 일지에 남아요. 그 아래는 스캐너 13개가 찾은 신호를 코인별로 모은 것이에요. 이미 손절이나 목표에 닿았거나 지표가 정리한 신호, 과매도 탭의 참고 신호는 빼요. "근거 2"는 서로 다른 규칙 두 가지가 같은 방향이라는 뜻이고, 뿌리가 같은 지표(통합 타점의 추세돌파와 돌파 스캐너, 스윕롱과 스윕4H, 파동과 스윙)는 하나로 세요. 통합 탭과 통합4H 탭에 똑같이 나온 신호는 통합4H 것만 보여요. "후보"는 원본 설명이 후보 · 복기용이라고 한 지표예요. "지금 +0.3R"은 진입가에서 손절 폭의 몇 배만큼 움직였는지예요. 1R에 가까우면 이미 많이 간 자리라 지금 따라 들어가면 손익비가 나빠져요. "1년 회당 +0.5R"은 그 스캐너의 지난 1년 신호를 모두 규칙대로 거래했다면 한 번에 평균 몇 R이었는지예요. 어느 신호를 먼저 볼지 고를 때 참고하고, 자세한 건 "성적" 탭에서 보세요. "스캐너" 단추를 누르면 스캐너를 빼거나 다시 넣을 수 있어요. 처음 열면 모두 확인하는 데 1~2분쯤 걸리고, 다음부터는 새로 마감된 봉만 받아서 빨라요. 근거가 겹친다고 성적이 더 좋다는 검증은 아직 없으니, 볼 코인을 고르는 용도로 쓰세요.</details>`;
    const seg = () => el.querySelectorAll('[data-d]').forEach(b => b.classList.toggle('on', b.dataset.d === String(this.cfg.side))); seg();
    el.querySelector('.tb-ctl').onclick = e => { const b = e.target.closest('button'); if(!b) return; if(b.dataset.d){ this.cfg.side = b.dataset.d; this.save(); seg(); this.render() } else if(b.dataset.a === 'pick'){ this.cfg.pick = !this.cfg.pick; b.setAttribute('aria-expanded', this.cfg.pick); this.save(); this.chips() } else if(b.dataset.a === 'reload'){ if(this.busy) LC.toast && LC.toast('지금 확인하는 중이에요. 끝나면 한 번 더 확인할게요', '', 3000); this.run(true) } };
    el.querySelector('.tb-ctl').onchange = e => { if(e.target.dataset.c === 'both'){ this.cfg.both = e.target.checked; this.save(); this.render() } };
    el.querySelector('.nw-held').onclick = e => LC.held.click(e); LC.held.start();
    el.querySelector('.nw-src').onclick = e => { const b = e.target.closest('[data-src]'); if(!b) return; const id = b.dataset.src, off = this.cfg.off; this.cfg.off = off.includes(id) ? off.filter(x => x !== id) : [...off, id]; this.save(); this.render(); if(!this.cfg.off.includes(id)) this.run(false) };
    el.querySelector('.nw-feed').onclick = e => { const g = e.target.closest('[data-go]'); if(g){ this.app.openSymbol(g.dataset.go, 'futures'); return } const l = e.target.closest('[data-l]'); if(!l) return; const [i, j] = l.dataset.l.split('.'), o = this.cards[i], x = o && o.L[j]; if(!x) return;
      const a = e.target.closest('[data-a]'); if(a){ e.stopPropagation(); SU.act(this.app, a.dataset.a, x, x.src.P.info()); return } this.app.openSig({ s: x.s, src: x.src.id, tf: x.tf, d: x.d, t: x.t }) };
    /* 열어 둔 동안: 20초마다 확인할 때가 된 스캐너를 보고, 3초마다 가격과 손익만 바꿔요 */
    setInterval(() => { if(this.vis()) this.run(false) }, 20000); setInterval(() => { if(this.vis()) this.live() }, 3000) },
  onShow(on){ if(on){ this.render(); this.run(false) } },
  /* 다시 확인할 때가 됐는지: 아직 안 받았거나, 봉이 새로 마감됐거나, 못 받은 코인이 있거나, 마지막 확인이 오래됐을 때 */
  stale(s){ const P = s.P, now = Date.now(); if(s.quiet) return Math.floor((now - 2e4) / 9e5) > Math.floor((s.qAt - 2e4) / 9e5); if(!P.rows || P.part || SU.retry.due(P)) return true; return !!(P.due && P.due()) || now - P.at > (s.keep || 6e5) },
  /* 하나씩 차례로 (한꺼번에 받으면 바이낸스 요청 한도에 걸릴 수 있어서). 창을 닫으면 지금 받던 스캐너까지만 받아요 */
  async run(force){
    if(this.busy){ if(force) this.again = true; return } const L = SRC.filter(s => this.on(s) && (force || this.stale(s))); if(!L.length){ if(SRC.some(s => this.on(s))) this.at = Date.now(); this.status(); return }
    this.busy = true; this.n = 0; this.tot = L.length; this.status(); const tm = setInterval(() => this.status(), 500);
    try{ for(const s of L){ if(!this.vis()) break; this.cur = s; this.chips(); this.status(); try{ await this.one(s, force) }catch(e){} this.n++; this.render() } if(this.n === L.length) this.at = Date.now() }
    finally{ clearInterval(tm); this.busy = false; this.cur = null; this.render(); if(this.again){ this.again = false; setTimeout(() => this.run(true), 50) } } },
  async one(s, force){ const P = s.P, idle = async () => { for(let k = 0; k < 1500 && P.busy; k++) await new Promise(r => setTimeout(r, 200)) }; await idle(); if(!force && !this.stale(s)) return;
    /* 과매도: 최근 신호로 보는 봉 안에 시장 투매가 없었으면 투매 반등도 없어요. 비트코인만 확인하고 넘어가요 */
    if(s.gate){ const g = await P.gateAgo(); s.quiet = g === null || g > P.rec + 1; if(s.quiet){ s.qAt = Date.now(); return } }
    await P.load(force ? true : P.rows && SU.retry.due(P) ? 'retry' : false); await idle() },
  /* 코인별로 모으기. g = 묶음 (0 겹침 · 1 새 신호 · 2 대기와 마감 전 · 3 오래된 보유 · 4 엇갈림), n = 같은 방향인 서로 다른 근거 수 */
  collect(){ const M = new Map(), cnt = {}, now = Date.now() / 1000; let gone = 0;
    SRC.forEach(s => { cnt[s.id] = 0; const P = s.P; if(!this.on(s) || s.quiet || !P.rows) return; const tf = P.info().tf;
      (P.nowItems ? P.nowItems() : P.rows.map(r => P.item(r))).forEach(x => { if(!x || x.ref) return; if(x.fin || this.past(x, this.px(x.s, x))){ gone++; return } cnt[s.id]++;
        const o = M.get(x.s) || { s: x.s, L: [] }; M.set(x.s, o); o.L.push({ ...x, src: s, tf, fam: x.ks && x.ks.length ? x.ks.map(famOf) : [s.fam || 'uni'], cand: !!(s.cand || x.weak || (s.gate && x.f === 'B')) }) }) });
    M.forEach(o => { o.L = o.L.filter(x => x.src.id !== 'sc_uni' || !o.L.some(y => y.src.id === 'sc_u4' && y.d === x.d && Math.abs(y.t - x.t) < 14400 && x.ks && x.ks.length && x.ks.every(k => (y.ks || []).includes(k))) || (cnt.sc_uni--, false)) });   /* 규칙이 같은 두 탭의 같은 신호는 하나만 */
    const L = [...M.values()].map(o => { const f = d => new Set(o.L.filter(x => x.d === d).flatMap(x => x.fam)).size, up = f(1), dn = f(-1); o.L.sort((a, b) => a.cand - b.cand || b.at - a.at); const at = Math.max(...o.L.map(x => x.at)), n = Math.max(up, dn), both = up > 0 && dn > 0;
      return { ...o, up, dn, at, n, d: both ? 0 : up ? 1 : -1, g: both ? 4 : n > 1 ? 0 : o.L.every(x => x.k === 'pend' || x.k === 'soon') ? 2 : o.L.every(x => x.k === 'hold' && now - x.at > 172800) ? 3 : 1 } });
    L.sort((a, b) => a.g - b.g || (a.g === 0 ? b.n - a.n : 0) || b.at - a.at || (a.s < b.s ? -1 : 1)); return { L, cnt, gone } },
  px(s, x){ const t = this.app && this.app.tickers && this.app.tickers.futures && this.app.tickers.futures[s]; return t && +t.c > 0 ? +t.c : x ? x.close : null },
  /* 지금 가격이 손절(-1)이나 목표(1)를 이미 지났는지 */
  past: (x, px) => x.k === 'pend' || x.k === 'soon' || !(px > 0) ? 0 : x.sl > 0 && (px - x.sl) * x.d <= 0 ? -1 : x.tp > 0 && (px - x.tp) * x.d >= 0 ? 1 : 0,
  /* 늦게 들어가도 되는 자리(x.lim)를 벗어났는지. lim = 숫자면 유리한 쪽 한도, [낮은 값, 높은 값]이면 그 사이에서만 */
  over: (x, px) => x.lim == null || !(px > 0) ? '' : Array.isArray(x.lim) ? (px < x.lim[0] || px > x.lim[1] ? '진입 범위 밖' : '') : (px - x.lim) * x.d > 0 ? '진입 한도 지남' : '',
  limT: x => x.lim == null ? '' : Array.isArray(x.lim) ? `${LC.fmtPx(x.lim[0])} ~ ${LC.fmtPx(x.lim[1])} 안이면 진입 가능` : `${LC.fmtPx(x.lim)} ${x.d > 0 ? '이하면' : '이상이면'} 진입 가능`,
  /* 지금 어디쯤인지: 들고 있으면 손절 폭의 몇 배, 대기 주문이면 지금가에서 몇 % */
  where(x, px){ if(!(px > 0)) return ['', '']; if(x.k === 'pend'){ const p = (x.e / px - 1) * 100; return [`지금가에서 ${p >= 0 ? '+' : '−'}${Math.abs(p).toFixed(1)}%`, 'dim'] } if(x.k === 'soon') return ['', ''];
    const z = this.past(x, px); if(z) return z < 0 ? ['손절가를 지났어요', 'down'] : ['목표가를 지났어요', 'up'];
    const rk = x.rk || Math.abs(x.e - x.sl), r = rk > 0 ? (px - x.e) * x.d / rk : NaN; const ov = this.over(x, px); return isFinite(r) ? [`지금 ${r >= 0 ? '+' : '−'}${Math.abs(r).toFixed(1)}R${ov ? ` · ${ov}` : ''}`, r >= 0 ? 'up' : 'down'] : ['', ''] },
  chips(cnt){ const el = this.el && this.el.querySelector('.nw-src'); if(!el) return; if(cnt) this.cnt = cnt; const C = this.cnt || {}, on = SRC.filter(s => this.on(s)).length; this.el.querySelector('.nw-pk').textContent = `스캐너 ${on === SRC.length ? on : `${on}/${SRC.length}`} ${this.cfg.pick ? '▴' : '▾'}`; el.hidden = !this.cfg.pick; if(el.hidden) return;
    el.innerHTML = SRC.map(s => { const P = s.P, on = this.on(s), ld = this.cur === s, miss = P.rows ? P.rows.filter(r => r.err && !r.why).length : 0, I = P.info();
      const t = !on ? '뺐어요. 누르면 다시 넣어요' : ld ? '확인하는 중' : s.quiet ? '시장 투매가 아니라 투매 반등이 없어요' : !P.rows ? '아직 확인 전' : `신호 ${C[s.id] || 0}개${miss ? ` · 못 받은 코인 ${miss}개` : ''}`;
      return `<button data-src="${s.id}" class="${on ? 'on' : ''}${ld ? ' ld' : ''}" aria-pressed="${on}" title="${esc(I.name)} · ${TFN[I.tf] || ''}\n${t}">${s.n}${on ? ` <b>${s.quiet ? 0 : P.rows ? C[s.id] || 0 : '·'}${miss && !ld ? '!' : ''}</b>` : ''}</button>` }).join('') },
  status(){ if(!this.el) return; SU.busyBtn(this); const h = this.el.querySelector('.tb-st'); if(h) h.textContent = this.busy ? `확인 중 ${this.n}/${this.tot}${this.cur ? ` · ${this.cur.n} ${this.cur.P.prog || ''}` : ''}` : this.at ? `${Math.max(0, Math.round((Date.now() - this.at) / 60000))}분 전 확인` : '' },
  live(){ if(!this.el) return; this.el.querySelectorAll('.nw-px').forEach(e => { const p = this.px(e.dataset.px); if(p) e.textContent = LC.fmtPx(p) }); this.el.querySelectorAll('[data-l]').forEach(e => { const [i, j] = e.dataset.l.split('.'), o = this.cards[i], x = o && o.L[j], r = e.querySelector('.nw-r'); if(!x || !r) return; const w = this.where(x, this.px(x.s, x)); if(r.textContent !== w[0]){ r.textContent = w[0]; r.className = 'nw-r ' + w[1] } }) },
  render(){
    if(!this.el || this.el.hidden) return; LC.held.paint(); const { L, cnt, gone } = this.collect(), c = this.cfg, head = this.el.querySelector('.tb-head'), feed = this.el.querySelector('.nw-feed'); this.chips(cnt);
    const V = L.filter(o => (c.side === 'all' || o.d === +c.side) && (!c.both || o.g === 0)), k = f => L.filter(f).length, tb = LC.tbScan.rows && LC.tbScan.rows.find(r => r.st && r.st.mode != null), m = tb && tb.st.mode, sg = x => (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(1) + '%'; this.cards = V;
    head.innerHTML = `<div class="tb-sum"><b>코인 ${L.length}개</b><span class="up">롱 ${k(o => o.d > 0)}</span><span class="down">숏 ${k(o => o.d < 0)}</span><span class="dim">엇갈림 ${k(o => !o.d)}</span><span class="dim tb-st"></span></div>
      ${tb ? `<div class="tb-mk"><span class="${m === 1 ? 'up' : 'down'}">${m === 1 ? '상승장' : m === -1 ? '큰 하락장' : '약한 하락장'} · BTC 100일 평균 ${sg(tb.st.ma)}</span><span class="dim">${gone ? `끝난 신호 ${gone}개 뺌` : ''}</span></div>` : ''}`;
    /* 그 스캐너가 최근 1년에 규칙대로 거래했다면 한 번에 평균 몇 R이었는지. 어느 신호를 먼저 볼지 고르기 쉽게 신호 옆에 적어요 */
    const rt = x => { const H = LC.sigHist, t = H && H.short(x.src.id); return t ? `<br><span class="nw-ru" title="${esc(x.src.P.info().name)}의 최근 1년 규칙 성적: ${H.long(x.src.id)} (성적 탭에서 자세히)">${t}</span>` : '' };
    const line = (x, ix) => { const w = this.where(x, this.px(x.s, x)), pr = [`${x.k === 'pend' ? '대기' : x.k === 'soon' ? '지금' : '진입'} ${LC.fmtPx(x.e)}`, ...(x.sl > 0 ? [`<span class="down">손절 ${LC.fmtPx(x.sl)}</span>`] : []), ...(x.tp > 0 ? [`<span class="up">${(x.tpN || '목표').replace(/가$/, '')} ${LC.fmtPx(x.tp)}</span>`] : []), ...(x.lim != null ? [this.limT(x)] : [])].join(' · ');
      const st = x.k === 'soon' ? '오늘 일봉이 이대로 마감되면 확정' : x.k === 'pend' ? `${x.stop ? '역지정가' : '지정가'} 대기 · ${ago(x.at)}부터` : x.k === 'hold' ? held(x.at) : ago(x.at), f = x.f ? ' ' + esc(x.f.replace(/ (롱|숏)( [AB]급)?$/, '$2')) : '';
      return `<div class="nw-l${x.cand ? ' cand' : ''}" data-l="${ix}" title="누르면 ${esc(x.src.P.info().name)} 지표를 켜고 ${TFN[x.tf] || ''} 차트를 열어요"><span class="nw-s">${x.src.n}</span><span class="nw-x"><b class="${x.d > 0 ? 'up' : 'down'}">${x.d > 0 ? '▲' : '▼'}${f || (x.d > 0 ? ' 롱' : ' 숏')}</b> ${st} <i class="nw-r ${w[1]}">${w[0]}</i></span><span class="nw-a">${SU.canHold(x) ? (on => `<button data-a="hd"${on ? ' class="on"' : ''} aria-pressed="${on}" title="${on ? '들고 있는 것으로 표시했어요. 누르면 정리하거나 표시를 지울 수 있어요' : '이 신호로 들어갔으면 누르세요. 지금 몇 R인지 보여 주고, 손절을 옮기거나 정리할 때 알려요'}" aria-label="${on ? '들고 있음' : '들어감으로 표시'}">📌</button>`)(SU.isHeld(x)) : ''}${x.k === 'soon' || !SU.lines(x).length ? '' : `<button data-a="al" title="${esc(SU.lines(x).map(q => q[1]).join(' · '))}에 알림선 걸기" aria-label="알림선 걸기">🔔</button>`}${x.k === 'soon' ? '' : '<button data-a="jr" title="진입 · 손절 · 목표를 채워서 매매 일지에 적기" aria-label="일지에 적기">📒</button>'}</span><small>${TFN[x.tf] || ''}${x.cand ? '<br>후보' : ''}${rt(x)}</small><small class="nw-p">${pr}</small></div>` };
    let g = -1; feed.innerHTML = V.length ? V.map((o, i) => { const sec = o.g !== g ? `<div class="nw-g">${SEC5[g = o.g]} <span>${V.filter(q => q.g === o.g).length}</span></div>` : '';
      return `${sec}<div class="nw-c"><button class="nw-h" data-go="${esc(o.s)}" title="차트만 열기"><b>${esc(nm(o.s))}</b><span class="${o.d > 0 ? 'up' : o.d < 0 ? 'down' : 'dim'}">${o.d ? `${o.d > 0 ? '▲ 롱' : '▼ 숏'}${o.n > 1 ? ` · 근거 ${o.n}` : ''}` : `▲ ${o.up} · ▼ ${o.dn}`}</span><span class="num nw-px" data-px="${esc(o.s)}">${LC.fmtPx(this.px(o.s, o.L[0]))}</span></button>${o.L.map((x, j) => line(x, i + '.' + j)).join('')}</div>` }).join('')
      : `<div class="empty">${this.busy ? '스캐너를 하나씩 확인하는 중이에요. 신호가 나오는 대로 여기에 보여요.' : !SRC.some(s => this.on(s)) ? '위에서 볼 스캐너를 하나 이상 켜 주세요.' : L.length ? '고른 조건에 맞는 신호가 없어요.' : '지금 유효한 신호가 없어요.'}</div>`;
    this.status() }
};
N.SRC = SRC; SU.tabs.unshift(N); LC.nowSig = N;
})();
