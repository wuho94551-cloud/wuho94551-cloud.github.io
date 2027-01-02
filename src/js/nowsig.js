/* 오른쪽 창 "내 지표 스캐너"의 첫 탭 "지금": 스캐너들이 찾은 신호 가운데 아직 유효한 것만 코인별로 모아 보여 줘요.
   따로 계산하지 않고 각 스캐너가 만든 신호(item)를 그대로 써요. 열어 둔 동안에는 확인할 때가 된 스캐너부터 하나씩 차례로 받고, 신호 알림을 하나라도 켰으면 닫아 둔 동안에도 봉이 마감될 때마다 확인해요.
   마지막으로 찾은 신호는 브라우저 저장소에 적어 둬서, 사이트를 새로 열면 그것부터 바로 보여 주고 뒤에서 새로 확인해요. */
(() => {
const { esc, store } = LC, SU = LC.scanUi, S = LC.sigScan, EV = LC.evid;
const nm = s => s.replace(/^1000/, '').replace(/USDT$/, ''), TFN = { '5m':'5분봉', '15m':'15분봉', '1h':'1시간봉', '4h':'4시간봉', '1d':'일봉' };
/* ind = 그 신호를 차트에 그리는 지표(둘이면 [롱, 숏]), cand = 원본 설명이 "후보 · 복기용"인 지표, keep = 봉이 마감되지 않았어도 다시 확인하는 간격(ms), gate = 시장 투매가 아니면 받을 필요가 없는 탭.
   같은 규칙을 쓰는 신호를 하나로 세는 이름(fam)과 접어 둔 셋(OUT: 1년 성적이 손해)은 js/evid.js에 있어요 */
const SRC = [
  { id:'tb', n:'돌파', P: LC.tbScan, ind:'TBREAK', keep: 9e5 },
  { id:'ews', n:'엘리엇', P: LC.ewScan, ind:'EWS' },
  { id:'sc_u4', n:'통합', P: S.u4, ind:'UNI3' },
  { id:'sc_alz', n:'알짜', P: S.alz, ind:'ALZ' },
  { id:'sc_vws', n:'VWT', P: S.vws, ind:'VWS' },
  { id:'sc_bs4', n:'스윕4H', P: S.bs4, ind:['BSFL', 'BSFS'] },
  { id:'sc_bsl', n:'스윕롱', P: S.bsl, ind:'BSFL' },
  { id:'sc_bws', n:'스윙', P: S.bws, ind:'BWS' },
  { id:'fs', n:'페이드', P: LC.fScan, ind:'EFADE' },
  { id:'sc_bss', n:'스윕숏', P: S.bss, ind:'BSFS' },
  { id:'sc_osb', n:'과매도', P: S.osb, ind:'OSB2', gate: true },
  { id:'sc_bwj', n:'파동', P: S.bwj, ind:'BWJ', cand: true },
  { id:'sc_wyk', n:'와이코프', P: S.wyk, ind:'WYK5', cand: true },
  { id:'sc_ict', n:'ICT', P: S.ict, ind:'ICT3' }], RANK = new Map(SRC.map((s, i) => [s.id, i]));
/* 여기에 모으지 않고 근거로도 세지 않지만, 알림과 기록에서 차트를 열 수 있는 것: 급등 탭의 반등 숏 (원본이 아직 "후보"라고 적은 신호) */
const EXTRA = { sc_pmp: { id:'sc_pmp', n:'반등 숏', ind:'PBS', tf:'1h' } };
/* 스캐너 하나 (예전 기록에만 남은 스캐너면 이름만) */
const srcOf = id => SRC.find(x => x.id === id) || EXTRA[id] || { id, n: id === 'sc_uni' ? '통합(옛 탭)' : id };
const DAY = 86400, NEAR = .3;   /* NEAR = 진입가에서 1R의 몇 배까지를 "아직 진입가 근처"로 볼지 (1년 치에서 하루 안에 이만큼 안에서 늦게 들어가도 결과가 나빠지지 않았어요) */
const ago = s => { const m = Math.max(0, Math.round((Date.now() / 1000 - s) / 60)); return m < 1 ? '방금' : m < 60 ? `${m}분 전` : m < 2880 ? `${Math.round(m / 60)}시간 전` : `${Math.round(m / 1440)}일 전` }, held = s => { const t = ago(s); return t === '방금' ? '방금 진입' : t.replace(' 전', '째 보유') };
const SECN = ['오늘 볼 신호', '두 가지 이상이 같은 방향', '새 신호 (이틀 안)', '대기 주문 · 마감 전', '오래 들고 있는 것', '방향이 엇갈림'];
const rkOf = x => x.rk || Math.abs(x.e - x.sl), famsOf = (s, x) => x.ks && x.ks.length ? [...new Set(x.ks.map(k => EV.famOf(s.id, k)))] : [EV.famOf(s.id, '', x.f)];
/* 확정된 신호인지 (대기 주문과 마감 전 신호는 근거로 치지 않아요) */
const done = x => x.k === 'new' || x.k === 'hold', proof = x => done(x) && !x.weak0 && !EV.OUT.has(x.src.id);
const N = {
  id:'sc_now', rail:'지금', tip:'스캐너들이 찾은 신호 가운데 아직 유효한 것만 코인별로 모아 봐요',
  cfg: Object.assign({ alert:false, side:'all', both:false, pick:false, solo:false, off:[] }, store.get('nowSig', {})), busy:false, at:0, cur:null, cards:[], keep:null, act:'', seen: store.get('nowSeen', {}),
  save(){ store.set('nowSig', this.cfg) },
  def(){ return { label:'지금 신호' } },
  on(s){ return !this.cfg.off.includes(s.id) },
  vis(){ const W = this.W || (this.W = LC.panels.find(x => x.id === 'mysc')); return !!(this.el && !this.el.hidden && W.el && !W.el.hidden && !this.app.asideHidden && !document.hidden) },
  /* 창을 닫아 둔 동안에도 확인할지: "오늘 볼 신호" 알림이나 스캐너 알림을 하나라도 켰을 때 (알림에 근거를 적으려면 다른 스캐너도 최신이어야 해요) */
  bg(){ return this.cfg.alert || SRC.some(s => s.P.cfg.alert) },
  mount(el, app){ this.el = el; this.app = app; const c = this.cfg;
    el.innerHTML = `<div class="flow-ctl tb-ctl"><span class="seg"><button data-d="all">전체</button><button data-d="1">롱</button><button data-d="-1">숏</button></span><label class="chk" title="서로 다른 규칙 두 가지 이상이 같은 방향을 가리키는 코인만"><input type="checkbox" data-c="both" ${c.both ? 'checked' : ''}>겹침만</label><button class="hb nw-pk" data-a="pick" aria-expanded="${!!c.pick}" title="볼 스캐너 고르기와 스캐너마다 찾은 신호 수"></button>
<button class="hb nw-re" data-a="reload" data-ic title="모든 스캐너를 지금 다시 확인해요" aria-label="새로고침">↻</button></div>
      <button class="nw-risk" title="총 위험: 누르면 하나씩 보고 한도를 바꿔요"></button><div class="nw-held" hidden></div><div class="nw-src"></div><div class="tb-head"></div><div class="feed tb-feed nw-feed"></div>
      <details class="tb-foot muted"><summary>이 표 읽는 법</summary><b>오늘 볼 신호</b>는 새로 나온 신호에 다른 규칙 두 가지 이상이 14일 안에 같은 방향으로 나와 있고, 반대 방향 신호가 하나도 없는 코인이에요. 하루 동안 맨 위에 둬요. 뿌리가 같은 신호(통합의 추세돌파 · 엘리엇 · 파동 · 투매 반등과 돌파 · 엘리엇 · 스윙 · 과매도 스캐너, 알짜의 급락 반등과 투매 반등, 스윕숏 · 스윕롱과 스윕4H)는 한 가지로 세요. 지난 1년에 이 조건이 다른 신호보다 나았지만, 과거 성적이라 앞으로도 같다는 보장은 없어요. 자세한 숫자는 "성적" 탭 맨 위에 있어요.<br>신호 옆의 📌를 눌러 "들어감"으로 표시하면 맨 위 "내가 든 것"에 올라가요. 지금 몇 R인지 보여 주고, 규칙대로라면 손절을 옮기거나 정리할 때 알려요(사이트가 열려 있는 동안. 서버를 켜 두면 지금 손절가와 목표가는 사이트를 닫아도 와요). 거래소 계좌는 보지 않으니, 정리했으면 "정리함"을 눌러 주세요. 결과가 매매 일지에 남아요.<br>맨 위의 <b>모두 손절되면</b>은 "내가 든 것"이 전부 손절됐을 때 계좌가 얼마나 줄어드는지예요. 규모(USDT)를 적은 것은 그 규모로, 안 적은 것은 위험 설정의 "한 번에 잃어도 되는 %"로(돌파는 그 탭의 위험 단계로, 알짜 · VWT는 그 탭의 수량대로) 세고, 손절이 본전 위로 올라온 것은 0으로 봐요. 누르면 하나씩 보고 한도를 바꿀 수 있어요. 한도를 넘기는 새 신호에는 "한도 초과"가 붙어요. 📌로 표시하지 않은 것은 세지 못해요.<br>이미 손절이나 목표에 닿았거나 지표가 정리한 신호, 과매도 탭의 참고 신호는 빼요. 방향 · 진입가 · 손절가가 같은 신호는 같은 매매라서 한 줄로 합쳐요. 스윕숏은 혼자 나온 신호의 1년 성적이 본전이라 접어 두고, 다른 규칙과 겹칠 때만 보여요. 파동 · 와이코프 · ICT는 1년 성적이 손해라 빼 뒀어요. "스캐너" 단추에서 다시 넣을 수 있지만 근거로는 세지 않아요. "지금 +0.3R"은 진입가에서 손절 폭의 몇 배만큼 움직였는지예요. 1R에 가까우면 이미 많이 간 자리라 지금 따라 들어가면 손익비가 나빠져요. 코인 이름 옆의 "1년 회당 +0.5R"은 그 스캐너의 지난 1년 신호를 모두 규칙대로 거래했다면 한 번에 평균 몇 R이었는지예요. 켜자마자 보이는 것은 지난번에 찾은 신호이고, 뒤에서 새로 확인하는 대로 바뀌어요. 서로 다른 두 근거라도 같은 시세를 보고 만든 규칙이라, 셋이 겹친다고 세 배로 믿을 수 있는 것은 아니에요.</details>`;
    const seg = () => el.querySelectorAll('[data-d]').forEach(b => b.classList.toggle('on', b.dataset.d === String(this.cfg.side))); seg();
    el.querySelector('.tb-ctl').onclick = e => { const b = e.target.closest('button'); if(!b) return; if(b.dataset.d){ this.cfg.side = b.dataset.d; this.save(); seg(); this.render() } else if(b.dataset.a === 'pick'){ this.cfg.pick = !this.cfg.pick; b.setAttribute('aria-expanded', this.cfg.pick); this.save(); this.chips() } else if(b.dataset.a === 'reload'){ if(this.busy) LC.toast && LC.toast('지금 확인하는 중이에요. 끝나면 한 번 더 확인할게요', '', 3000); this.run(true) } };
    el.addEventListener('change', e => { const k = e.target.dataset.c, on = e.target.checked; if(k === 'both'){ this.cfg.both = on; this.save(); this.render() } else if(k === 'alert') this.setAlert(on) });
    el.querySelector('.nw-held').onclick = e => LC.held.click(e); el.querySelector('.nw-risk').onclick = () => LC.held.riskView(); LC.held.start();
    el.querySelector('.nw-src').onclick = e => { const b = e.target.closest('[data-src]'); if(!b) return; const id = b.dataset.src, off = this.cfg.off; this.cfg.off = off.includes(id) ? off.filter(x => x !== id) : [...off, id]; this.save(); this.render(); if(!this.cfg.off.includes(id)) this.run(false) };
    el.querySelector('.nw-feed').onclick = e => { if(e.target.closest('[data-a=solo]')){ this.cfg.solo = !this.cfg.solo; this.save(); this.render(); return } const g = e.target.closest('[data-go]'); if(g){ this.app.openSymbol(g.dataset.go, 'futures'); return } const l = e.target.closest('[data-l]'); if(!l) return; const [i, j] = l.dataset.l.split('.'), o = this.cards[i], x = o && o.L[j]; if(!x) return;
      const a = e.target.closest('[data-a]'); if(a){ e.stopPropagation(); if(a.dataset.a === 'more'){ const k = this.key(x); this.act = this.act === k ? '' : k; this.el.querySelectorAll('.nw-l').forEach(r => { const on = r === l && !!this.act; r.classList.toggle('act', on); const m = r.querySelector('.nw-m'); m && m.setAttribute('aria-expanded', on) }); return } SU.act(this.app, a.dataset.a, x, { ...x.src.P.info(), tf: x.tf }); return } this.app.openSig({ s: x.s, src: x.src.id, tf: x.tf, d: x.d, t: x.t }) };
    this.restore();
    /* 열어 둔 동안(또는 알림을 켰으면 닫아 둔 동안에도): 20초마다 확인할 때가 된 스캐너를 보고, 3초마다 가격과 손익만 바꿔요 */
    setInterval(() => { if(this.vis() || this.bg()) this.run(false) }, 20000); setInterval(() => { if(this.vis()) this.live() }, 3000) },
  setAlert(on){ this.cfg.alert = on; this.save(); if(!on) return; this.notify(true); LC.toast && LC.toast('"오늘 볼 신호" 알림을 켰어요. 사이트가 열려 있는 동안 스캐너를 뒤에서 확인하다가, 새로 생기면 알려요', 'ok'); if(window.Notification && Notification.permission === 'default') try{ Notification.requestPermission() }catch(_){} this.run(false) },
  onShow(on){ if(on){ this.render(); this.dot(); this.run(false) } },

  /* ── 적어 두기 ── 스캐너마다 마지막으로 찾은 신호와 근거 장부(js/evid.js)를 브라우저 저장소에 적어 두고, 다음에 열 때 그것부터 보여 줘요 (하루 안의 것만. v = 규칙이 크게 바뀌면 올려서 옛 규칙의 신호를 버려요) */
  async restore(){ let k = null; try{ k = await LC.idb.get('nowKeep') }catch(e){} if(!k || k.v !== 2 || Date.now() - k.t > DAY * 1000) return; EV.load(k.ev); this.keep = { ...k.by, ...this.keep }; if(!this.at) this.at = k.t; this.render(); this.dot() },
  note(s){ const P = s.P; if(!P.rows || P.part) return; (this.keep = this.keep || {})[s.id] = { at: P.at, tf: P.info().tf, q: !!s.quiet, L: s.quiet ? [] : this.raw(s).filter(x => x && !x.ref && !x.fin) } },
  store(){ try{ LC.idb.set('nowKeep', { v: 2, t: this.at || Date.now(), by: this.keep || {}, ev: EV.dump() }).catch(() => {}) }catch(e){} },
  raw(s){ const P = s.P; return P.nowItems ? P.nowItems() : P.rows.map(r => P.item(r)) },
  /* 한 스캐너의 신호: 이번에 받은 것. 아직 다 못 받았으면 지난번에 적어 둔 것 */
  items(s){ const P = s.P, k = this.keep && this.keep[s.id], old = k && Date.now() - k.at < DAY * 1000 ? k : null; if(P.rows && !(P.part && old)) return { tf: P.info().tf, L: s.quiet ? [] : this.raw(s) }; return old ? { tf: old.tf, L: old.L, old: true } : null },

  /* ── 확인 ── 다시 확인할 때가 됐는지: 아직 안 받았거나, 봉이 새로 마감됐거나, 못 받은 코인이 있거나, (창을 보고 있으면) 마지막 확인이 오래됐을 때 */
  stale(s){ const P = s.P, now = Date.now(); if(s.quiet) return Math.floor((now - 2e4) / 9e5) > Math.floor((s.qAt - 2e4) / 9e5); if(!P.rows || P.part || SU.retry.due(P)) return true; const sec = EV.SEC[P.info().tf] * 1000;
    return !!(P.due && P.due()) || Math.floor((now - 25e3) / sec) > Math.floor((P.at - 25e3) / sec) || (this.vis() && now - P.at > (s.keep || 6e5)) },
  /* 신호 알림을 켰으면 "스캐너" 단추에서 뺀 것도 근거를 세려고 확인해요 (접어 둔 셋은 넣었을 때만) */
  want(s){ return this.on(s) || (this.bg() && !EV.OUT.has(s.id)) },
  /* 하나씩 차례로 (한꺼번에 받으면 바이낸스 요청 한도에 걸릴 수 있어서). 창을 닫으면 지금 받던 스캐너까지만 받아요. all = 창을 안 보고 있어도 끝까지 (브리핑이 불러요) */
  async run(force, all){
    if(this.busy){ if(force) this.again = true; return } const L = SRC.filter(s => this.want(s) && (force || this.stale(s))); if(!L.length){ if(SRC.some(s => this.want(s))) this.at = Date.now(); this.status(); return }
    this.busy = true; this.n = 0; this.tot = L.length; this.render(); this.status(); const tm = setInterval(() => this.status(), 500);
    try{ for(const s of L){ if(!all && !this.vis() && !this.bg()) break; this.cur = s; this.chips(); this.status(); try{ await this.one(s, force); this.note(s) }catch(e){} this.n++; this.render() } if(this.n === L.length) this.at = Date.now() }
    finally{ clearInterval(tm); this.busy = false; this.cur = null; this.render(); if(this.n){ this.store(); this.dot(); this.notify() } if(this.again){ this.again = false; setTimeout(() => this.run(true), 50) } } },
  async one(s, force){ const P = s.P, idle = async () => { for(let k = 0; k < 1500 && P.busy; k++) await new Promise(r => setTimeout(r, 200)) }; await idle(); if(!force && !this.stale(s)) return;
    /* 과매도: 최근 신호로 보는 봉 안에 시장 투매가 없었으면 투매 반등도 없어요. 비트코인만 확인하고 넘어가요 */
    if(s.gate){ const g = await P.gateAgo(); s.quiet = g === null || g > P.rec + 1; if(s.quiet){ s.qAt = Date.now(); EV.touch(s.id); return } }
    await P.load(force ? true : P.rows && SU.retry.due(P) ? 'retry' : false); await idle() },

  /* ── 모으기 ── 코인마다 { s, L 신호 줄들, d 방향, n 같은 방향인 서로 다른 근거 수, g 묶음 (SECN), top "오늘 볼 신호"를 만든 새 신호 { at, line 그 신호가 있는 줄, same 같은 방향인 다른 근거 }, solo 혼자 나온 스윕숏 } */
  collect(){ const M = new Map(), cnt = {}, now = Date.now() / 1000; let gone = 0;
    SRC.forEach(s => { cnt[s.id] = 0; if(!this.on(s)) return; const K = this.items(s); if(!K) return;
      K.L.forEach(x => { if(!x || x.ref) return; if(x.fin || this.past(x, this.px(x.s, x))){ gone++; return } cnt[s.id]++;
        const o = M.get(x.s) || { s: x.s, L: [] }; M.set(x.s, o); o.L.push({ ...x, src: s, tf: x.tf || K.tf, fam: famsOf(s, x), weak0: !!(s.gate && x.f === 'B'), cand: !!(s.cand || (s.gate && x.f === 'B')) }) }) });
    M.forEach(o => { o.L = this.merge(o.L) });
    const L = [...M.values()].map(o => this.judge(o, now)); L.sort((a, b) => a.g - b.g || (a.g === 1 ? b.n - a.n : 0) || b.at - a.at || (a.s < b.s ? -1 : 1)); return { L, cnt, gone } },
  /* 방향 · 진입가 · 손절가가 같으면 같은 매매예요: 한 줄로 합치고 스캐너 이름을 같이 적어요 */
  merge(L){ const near = (a, b, e) => Math.abs(a - b) <= e * 5e-4, out = []; L.slice().sort((a, b) => RANK.get(a.src.id) - RANK.get(b.src.id)).forEach(x => { const o = out.find(y => y.d === x.d && y.sl > 0 && x.sl > 0 && (y.k === 'pend') === (x.k === 'pend') && (y.k === 'soon') === (x.k === 'soon') && near(y.e, x.e, x.e) && near(y.sl, x.sl, x.e));
      if(!o) out.push(x); else { (o.also = o.also || []).push(x); o.cand = o.cand && x.cand } }); return out },
  /* 근거 하나 { fam, d, at, x 신호 또는 q 장부의 거래 }를 부르는 이름 */
  nameOf(p){ return p.x ? p.x.src.n + this.fT(p.x) : EV.name(p.q) },
  judge(o, now){ const px = this.px(o.s, o.L[0]), flat = L => L.flatMap(x => x.also ? [x, ...x.also] : [x]), all = flat(o.L), has = q => all.some(x => x.src.id === q.src && x.d === q.d && (x.t === q.t || x.t === q.id)), day14 = x => now - x.at < EV.WIN;
    /* 근거 = 이 줄들 가운데 확정된 신호 + 장부에만 있는 거래 (스캐너의 "최근 신호"보다 오래됐지만 규칙대로라면 아직 들고 있는 것, 자리가 없어 건너뛴 돌파) */
    const book = EV.trades(o.s, px).filter(q => !has(q) && this.on(SRC[RANK.get(q.src)])), real = all.filter(proof), P = [...real.flatMap(x => x.fam.map(fam => ({ fam, d: x.d, at: x.at0 || x.at, x }))), ...book.map(q => ({ fam: q.fam, d: q.d, at: q.at, q }))];
    const top = P.reduce((a, p) => !a || p.at > a.at ? p : a, null), ev = top ? EV.count({ fam: top.x ? top.x.fam : top.fam, d: top.d, at: top.at }, P.filter(p => p !== top && !(top.x && p.x === top.x))) : null, fams = d => new Set(P.filter(p => p.d === d && day14(p)).map(p => p.fam)).size, dir = L => L.some(x => x.d > 0) - L.some(x => x.d < 0);
    const solid = [...real, ...book.filter(day14)], both = L => L.some(x => x.d > 0) && L.some(x => x.d < 0), mix = solid.length ? both(solid) : both(o.L), d = mix ? 0 : dir(solid.length ? solid : o.L), today = !!(top && ev.pick && !mix && now - top.at < DAY), n = today ? ev.same.length + (top.x ? top.x.fam.length : 1) : mix ? Math.max(fams(1), fams(-1)) : fams(d);
    /* 근거가 둘 이상이면 장부에만 있는 거래도 줄로 보여 줘요 */
    if(n > 1 || today) book.filter(q => today || day14(q)).forEach(q => { const s = SRC[RANK.get(q.src)]; o.L.push({ by: q.src, s: o.s, d: q.d, k: 'hold', t: q.src === 'fs' ? q.id : q.t, at: q.at, age: 1, rk: q.rk, px: q.e, e: q.e, sl: q.sl, tp: q.tp > 0 ? q.tp : NaN, tpN: '목표가', close: px, f: q.nm, ks: q.k ? [q.k] : undefined, src: s, tf: q.tf, fam: [q.fam], cand: false, seat: q.src === 'tb', q }) });
    const x1 = today ? o.L.find(x => top.x ? x === top.x || (x.also || []).includes(top.x) : x.q === top.q) : null, A = flat(o.L); o.L.sort((a, b) => (b === x1) - (a === x1) || a.cand - b.cand || b.at - a.at);
    return { ...o, d, n, up: fams(1) || +o.L.some(x => x.d > 0), dn: fams(-1) || +o.L.some(x => x.d < 0), at: Math.max(...A.map(x => x.at)), top: today ? { ...top, line: x1, same: ev.same.sort((a, b) => b.at - a.at) } : null, solo: n < 2 && o.L.every(x => x.src.id === 'sc_bss' && !x.also),
      g: today ? 0 : mix ? 5 : n > 1 ? 1 : o.L.every(x => x.k === 'pend' || x.k === 'soon') ? 3 : A.every(x => x.k === 'hold' && now - x.at > 2 * DAY) ? 4 : 2 } },
  px(s, x){ const t = this.app && this.app.tickers && this.app.tickers.futures && this.app.tickers.futures[s]; return t && +t.c > 0 ? +t.c : x ? x.close : null },
  key: x => [x.src.id, x.s, x.d, x.t].join('|'),
  /* 지금 가격이 손절(-1)이나 목표(1)를 이미 지났는지 */
  past: (x, px) => x.k === 'pend' || x.k === 'soon' || !(px > 0) ? 0 : x.sl > 0 && (px - x.sl) * x.d <= 0 ? -1 : x.tp > 0 && (px - x.tp) * x.d >= 0 ? 1 : 0,
  /* 늦게 들어가도 되는 자리(x.lim)를 벗어났는지. lim = 숫자면 유리한 쪽 한도, [낮은 값, 높은 값]이면 그 사이에서만 */
  over: (x, px) => x.lim == null || !(px > 0) ? '' : Array.isArray(x.lim) ? (px < x.lim[0] || px > x.lim[1] ? '진입 범위 밖' : '') : (px - x.lim) * x.d > 0 ? '진입 한도 지남' : '',
  limT: x => x.lim == null ? '' : Array.isArray(x.lim) ? `${LC.fmtPx(x.lim[0])} ~ ${LC.fmtPx(x.lim[1])} 안이면 ${x.e1 ? '한 번 더 얹기' : '진입 가능'}` : `${LC.fmtPx(x.lim)} ${x.d > 0 ? '이하면' : '이상이면'} 진입 가능`,
  /* 지금 몇 R 움직였는지 (손절 폭 기준, 한 번 더 얹은 물량이 있으면 둘을 더해서) */
  rNow(x, px){ const rk = rkOf(x), r = rk > 0 && px > 0 ? (px - x.e + (x.ad > 0 ? px - x.ad : 0)) * x.d / rk : NaN; return isFinite(r) ? r : null },
  /* 지금 어디쯤인지: 들고 있으면 손절 폭의 몇 배, 대기 주문이면 지금가에서 몇 % */
  where(x, px){ if(!(px > 0)) return ['', '']; if(x.k === 'pend'){ const p = (x.e / px - 1) * 100; return [`지금가에서 ${p >= 0 ? '+' : '−'}${Math.abs(p).toFixed(1)}%`, 'dim'] } if(x.k === 'soon') return ['', ''];
    const z = this.past(x, px); if(z) return z < 0 ? ['손절가를 지났어요', 'down'] : ['목표가를 지났어요', 'up'];
    const r = this.rNow(x, px), ov = this.over(x, px); return r != null ? [`지금 ${r >= 0 ? '+' : '−'}${Math.abs(r).toFixed(1)}R${ov ? ` · ${ov}` : ''}`, r >= 0 ? 'up' : 'down'] : ['', ''] },
  /* "오늘 볼 신호" 카드의 한 줄: 무엇이 언제 확정됐고, 아직 진입가 근처인지 */
  why(o){ const T = o.top; if(!T) return ''; const r = this.rNow(T.line, this.px(o.s, T.line)); return `${this.nameOf(T)} ${ago(T.at)} 확정 · ${r == null ? '' : Math.abs(r) <= NEAR ? '아직 진입가 근처예요' : r > 0 ? `진입가에서 ${r.toFixed(1)}R 멀어졌어요` : `진입가보다 ${Math.abs(r).toFixed(1)}R 불리한 쪽이에요`}` },
  fT: x => x.f ? ' ' + x.f.replace(/ (롱|숏)( [AB]급)?$/, '$2') : '',

  /* ── 알림 ── "오늘 볼 신호"가 새로 생기면 한 번. 같은 코인 · 같은 방향은 사흘에 한 번만. quiet = 울리지 않고 지금 있는 것을 본 것으로만 적어요 */
  notify(quiet){ if(!this.cfg.alert) return; const now = Date.now(); let ch = false; this.collect().L.filter(o => o.g === 0 && o.top).forEach(o => { const k = o.s + '|' + o.d, T = o.top, x = T.line, g = T.x || x; if(now - (this.seen[k] || 0) < EV.GAP * 1000) return; this.seen[k] = now; ch = true; if(quiet) return; const L = o.d > 0, r = this.rNow(x, this.px(o.s, x)), F = T.same.map(p => `${this.nameOf(p)}(${ago(p.at)})`);
      const pr = `진입 ${LC.fmtPx(x.e)} · 손절 ${LC.fmtPx(x.sl)}${x.tp > 0 ? ` · ${(x.tpN || '목표').replace(/가$/, '')} ${LC.fmtPx(x.tp)}` : ''}`, w = `${this.nameOf(T)} ${ago(T.at)} 확정${r != null && Math.abs(r) > NEAR ? ` · 진입가에서 ${r > 0 ? '+' : '−'}${Math.abs(r).toFixed(1)}R 움직임` : ''}`, sig = { src: g.src.id, tf: g.tf, d: g.d, t: g.t }, ttl = `${nm(o.s)} ${L ? '롱' : '숏'} · 근거 ${o.n}`;
      LC.bigAlert({ tag:'오늘 볼 신호 알림', title: ttl, sub: `${w} · ${pr}`, list: F.length ? [`같은 방향: ${F.join(' · ')}`] : [], dir: L ? 'up' : 'down', dirText: L ? '▲ 롱' : '▼ 숏', tone: L ? 'up' : 'down', sym: o.s, sig, ms: 12000 });
      if(LC.srv && LC.srv.pushSig) LC.srv.pushSig([{ sym: o.s, sig, q: x.sl > 0 ? [{ ...sig, s: o.s, at: T.at, e: x.e, sl: x.sl, ...(x.tp > 0 ? { tp: x.tp } : {}), nm: this.nameOf(T), n: o.n, p: 1 }] : [], text: `⭐ 오늘 볼 신호 · ${ttl}\n${w}\n${pr}${F.length ? `\n같은 방향: ${F.join(' · ')}` : ''}` }]) });
    if(ch){ Object.keys(this.seen).forEach(k => { if(now - this.seen[k] > 30 * DAY * 1000) delete this.seen[k] }); store.set('nowSeen', this.seen) } },
  /* 휴대폰 아래 "신호" 단추의 점: 오늘 볼 신호가 있고 아직 이 탭에서 못 봤을 때 */
  dot(){ const L = this.collect().L.filter(o => o.g === 0).map(o => o.s + '|' + o.d + '|' + (o.top ? o.top.at : 0)); if(this.vis()) store.set('nowDot', L); const was = store.get('nowDot', []); this.news = L.filter(k => !was.includes(k)).length; window.dispatchEvent(new Event('lc-now')) },

  /* ── 화면 ── */
  chips(cnt){ const el = this.el && this.el.querySelector('.nw-src'); if(!el) return; if(cnt) this.cnt = cnt; const C = this.cnt || {}, on = SRC.filter(s => this.on(s)).length; this.el.querySelector('.nw-pk').textContent = `스캐너 ${on === SRC.length ? on : `${on}/${SRC.length}`} ${this.cfg.pick ? '▴' : '▾'}`; el.hidden = !this.cfg.pick; if(el.hidden) return;
    el.innerHTML = SRC.map(s => { const P = s.P, on = this.on(s), ld = this.cur === s, K = this.items(s), miss = P.rows ? P.rows.filter(r => r.err && !r.why).length : 0, I = P.info();
      const t = !on ? (EV.OUT.has(s.id) ? '1년 성적이 손해라 빼 뒀어요. 누르면 넣어요 (근거로는 세지 않아요)' : '뺐어요. 누르면 다시 넣어요') : ld ? '확인하는 중' : s.quiet ? '시장 투매가 아니라 투매 반등이 없어요' : P.resting ? '지금은 이 타점이 나올 수 없는 때라 쉬는 중이에요' : !K ? '아직 확인 전' : `신호 ${C[s.id] || 0}개${K.old ? ' (지난번에 찾은 것)' : ''}${miss ? ` · 못 받은 코인 ${miss}개` : ''}`;
      return `<button data-src="${s.id}" class="${on ? 'on' : ''}${ld ? ' ld' : ''}" aria-pressed="${on}" title="${esc(I.name)} · ${TFN[I.tf] || ''}\n${t}">${s.n}${on ? ` <b>${s.quiet ? 0 : K ? C[s.id] || 0 : '·'}${miss && !ld ? '!' : ''}</b>` : ''}</button>` }).join('') },
  status(){ if(!this.el) return; SU.busyBtn(this); const h = this.el.querySelector('.tb-st'), t = this.at ? `${ago(this.at / 1000)} 확인` : ''; if(h) h.textContent = this.busy ? `확인 중 ${this.n}/${this.tot}${this.cur ? ` · ${this.cur.n} ${this.cur.P.prog || ''}` : ''}` : t },
  live(){ if(!this.el) return; const put = (e, t, c) => { if(e && e.textContent !== t){ e.textContent = t; if(c != null) e.className = c } }; this.el.querySelectorAll('.nw-px').forEach(e => { const p = this.px(e.dataset.px); if(p) e.textContent = LC.fmtPx(p) }); this.el.querySelectorAll('[data-l]').forEach(e => { const [i, j] = e.dataset.l.split('.'), o = this.cards[i], x = o && o.L[j]; if(!x) return; const w = this.where(x, this.px(x.s, x)); put(e.querySelector('.nw-r'), w[0], 'nw-r ' + w[1]) }); this.el.querySelectorAll('[data-why]').forEach(e => { const o = this.cards[+e.dataset.why]; if(o) put(e, this.why(o)) }) },
  render(){
    if(!this.el || this.el.hidden) return; LC.held.paint(); const { L, cnt, gone } = this.collect(), c = this.cfg, head = this.el.querySelector('.tb-head'), feed = this.el.querySelector('.nw-feed'); this.chips(cnt);
    const hide = o => o.solo && !c.solo, A = L.filter(o => !hide(o)), V = A.filter(o => (c.side === 'all' || o.d === +c.side) && (!c.both || o.g < 2)), solo = L.filter(o => o.solo && (c.side === 'all' || o.d === +c.side)).length, k = f => A.filter(f).length, tb = LC.tbScan.rows && LC.tbScan.rows.find(r => r.st && r.st.mode != null), m = tb && tb.st.mode, sg = x => (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(1) + '%', H = LC.sigHist, oldN = SRC.reduce((a, s) => { const K = this.on(s) && this.items(s); return K && K.old && K.L.length ? Math.min(a || Infinity, this.keep[s.id].at) : a }, 0); this.cards = V;
    head.innerHTML = `<div class="tb-sum"><b>코인 ${A.length}개</b><span class="up">롱 ${k(o => o.d > 0)}</span><span class="down">숏 ${k(o => o.d < 0)}</span><span class="dim">엇갈림 ${k(o => !o.d)}</span><span class="dim tb-st"></span></div>
      ${tb ? `<div class="tb-mk"><span class="${m === 1 ? 'up' : 'down'}">${m === 1 ? '상승장' : m === -1 ? '큰 하락장' : '약한 하락장'} · BTC 100일 평균 ${sg(tb.st.ma)}</span><span class="dim">${gone ? `끝난 신호 ${gone}개 뺌` : ''}</span></div>` : ''}${oldN ? `<div class="tb-mk"><span class="dim">${this.busy ? `${ago(oldN / 1000)}에 찾은 신호부터 보여 줘요. 새로 확인하는 대로 바뀌어요` : `${ago(oldN / 1000)}에 찾은 신호가 섞여 있어요`}</span></div>` : ''}`;
    /* 혼자 나온 신호는 그 스캐너가 최근 1년에 규칙대로 거래했다면 한 번에 평균 몇 R이었는지를 코인 이름 옆에 적어요. 어느 신호를 먼저 볼지 고르기 쉽게 */
    const rt = o => { const x = o.L[0], t = o.n < 2 && o.d && H && H.short(x.src.id); return t ? `<small class="nw-ru" title="${esc(x.src.P.info().name)}의 최근 1년 규칙 성적: ${H.long(x.src.id)} (성적 탭에서 자세히)">${t}</small>` : '' };
    const K = LC.held.risk(), line = (x, ix) => { const w = this.where(x, this.px(x.s, x)), pr = `<span>${x.k === 'pend' ? '대기' : x.k === 'soon' ? '지금' : '진입'} ${LC.fmtPx(x.e)}${x.ad > 0 ? ` + ${LC.fmtPx(x.ad)}` : ''}</span>${x.sl > 0 ? ` <span class="down">손절 ${LC.fmtPx(x.sl)}</span>` : ''}${x.tp > 0 ? ` <span class="up">${(x.tpN || '목표').replace(/가$/, '')} ${LC.fmtPx(x.tp)}</span>` : ''}${x.lim != null ? ` <span>${this.limT(x)}</span>` : ''}`;
      const st = x.k === 'soon' ? '오늘 일봉이 이대로 마감되면 확정' : x.k === 'pend' ? `${x.stop ? '역지정가' : '지정가'} 대기 · ${ago(x.at)}부터` : x.k === 'hold' ? held(x.at) + (x.seat ? ' (자리 밖)' : '') : ago(x.at), f = esc(this.fT(x)), also = x.also ? x.also.map(y => y.src.n) : [];
      const mine = SU.canHold(x) && SU.isHeld(x), ov = mine || (x.k === 'hold' && Date.now() / 1000 - x.at > 2 * DAY) ? '' : LC.held.over({ ...x, by: x.src.id }, K), key = this.key(x), bt = (a, ic, t, tip, on) => `<button data-a="${a}"${on == null ? '' : ` aria-pressed="${on}"${on ? ' class="on"' : ''}`} title="${esc(tip)}" aria-label="${t}">${ic}<em>${t}</em></button>`;
      const acts = [SU.canHold(x) ? bt('hd', '📌', mine ? '들고 있음' : '들어감', mine ? '들고 있는 것으로 표시했어요. 누르면 정리하거나 표시를 지울 수 있어요' : '이 신호로 들어갔으면 누르세요. 지금 몇 R인지 보여 주고, 손절을 옮기거나 정리할 때 알려요', mine) : '', x.k === 'soon' || !SU.lines(x).length ? '' : bt('al', '🔔', '알림선', `${SU.lines(x).map(q => q[1]).join(' · ')}에 알림선 걸기`), x.k === 'soon' ? '' : bt('jr', '📒', '일지', '진입 · 손절 · 목표를 채워서 매매 일지에 적기')].join('');
      return `<div class="nw-l${x.cand ? ' cand' : ''}${key === this.act ? ' act' : ''}" data-l="${ix}" title="누르면 ${esc(x.src.P.info().name)} 지표를 켜고 ${TFN[x.tf] || ''} 차트를 열어요"><span class="nw-s">${x.src.n}</span><span class="nw-x"><b class="${x.d > 0 ? 'up' : 'down'}">${x.d > 0 ? '▲' : '▼'}${f || (x.d > 0 ? ' 롱' : ' 숏')}</b> ${st} <i class="nw-r ${w[1]}">${w[0]}</i>${ov ? ` <i class="nw-cap" title="${esc(ov)}">한도 초과</i>` : ''}</span>${acts ? `<button class="nw-m" data-a="more" aria-expanded="${key === this.act}" aria-label="들어감 표시 · 알림선 · 일지">⋯</button>` : ''}<small class="nw-t">${also.length ? `<i title="방향 · 진입가 · 손절가가 같은 매매예요">+${also.join('+')}</i>` : `${TFN[x.tf] || ''}${x.cand ? ' 후보' : ''}`}${mine ? ' 📌' : ''}</small><small class="nw-p">${pr}</small>${acts ? `<span class="nw-a">${acts}</span>` : ''}</div>` };
    const g0 = n => `<div class="nw-g nw-g0"><b>${SECN[0]}</b> <span>${n}</span><label class="chk nw-al" title="사이트가 열려 있는 동안 스캐너를 뒤에서 확인하다가, 오늘 볼 신호가 새로 생기면 소리와 함께 알려요. 같은 코인 · 같은 방향은 사흘에 한 번만 울려요"><input type="checkbox" data-c="alert"${c.alert ? ' checked' : ''}>새로 생기면 알림</label></div>`;
    /* 오늘 볼 신호는 없을 때도 한 줄 적어요: 원래 드물어서, 비어 있는 게 고장이 아니라는 뜻. 얼마나 드문지는 1년 성적의 횟수로 (규칙이 바뀌면 같이 바뀌어요) */
    const yn = H && H.get('pick') ? H.get('pick').n : 0, often = yn ? `일주일에 ${Math.max(1, Math.round(yn / 52))}번쯤 나와요.` : '드물게 나와요.';
    const T = V.filter(o => o.g === 0).length, none = T || (c.side !== 'all' && L.some(o => o.g === 0)) || !SRC.some(s => this.items(s)) ? '' : `${g0(0)}<div class="tb-note">지금은 없어요. ${often}</div>`, yr = H && H.line('pick') || '', fold = solo ? `<button class="tb-fold nw-solo" data-a="solo">${c.solo ? '▾ 혼자 나온 스윕숏 접기' : `▸ 혼자 나온 스윕숏 ${solo}개는 접어 뒀어요 (1년 성적이 본전이에요)`}</button>` : '';
    let g = -1; const body = V.map((o, i) => { const nG = V.filter(q => q.g === o.g).length, sec = o.g === g ? '' : o.g ? `<div class="nw-g">${SECN[o.g]} <span>${nG}</span></div>` : g0(nG) + yr; g = o.g;
      return `${sec}<div class="nw-c${o.g ? '' : ' hot'}">${LC.fav.btn(o.s)}<button class="nw-h" data-go="${esc(o.s)}" title="차트만 열기"><b>${esc(nm(o.s))}</b><span class="${o.d > 0 ? 'up' : o.d < 0 ? 'down' : 'dim'}">${o.d ? `${o.d > 0 ? '▲ 롱' : '▼ 숏'}${o.n > 1 ? ` · 근거 ${o.n}` : ''}` : `▲ ${o.up} · ▼ ${o.dn}`}${rt(o)}</span><span class="num nw-px" data-px="${esc(o.s)}">${LC.fmtPx(this.px(o.s, o.L[0]))}</span></button>${o.g ? '' : `<div class="nw-w" data-why="${i}">${esc(this.why(o))}</div>`}${o.L.map((x, j) => line(x, i + '.' + j)).join('')}</div>` }).join('');
    feed.innerHTML = none + (none ? yr : '') + (V.length ? body : none && !this.busy && L.length ? '<div class="empty">고른 조건에 맞는 신호가 없어요.</div>' : `<div class="empty">${this.busy ? '스캐너를 하나씩 확인하는 중이에요. 신호가 나오는 대로 여기에 보여요.' : !SRC.some(s => this.on(s)) ? '위에서 볼 스캐너를 하나 이상 켜 주세요.' : L.length ? '고른 조건에 맞는 신호가 없어요.' : '지금 유효한 신호가 없어요.'}</div>`) + fold;
    this.status() }
};
/* 1년 성적이 손해인 셋은 처음 한 번만 빼 둬요 (그 뒤에 다시 넣으면 그대로 둬요) */
if(!N.cfg.v2){ N.cfg.off = [...new Set([...N.cfg.off, ...EV.OUT])]; N.cfg.v2 = 1; if(store.get('nowSig', null)) N.save() }
Object.assign(N, { SRC, srcOf, NEAR, ago }); SU.tabs.unshift(N); LC.nowSig = N;
})();
