/* 오른쪽 창 "내 지표 스캐너"의 둘째 탭 "성적". 화면이 둘이에요: "규칙 성적"(모든 스캐너를 같은 기간에 규칙대로 거래했다면, js/sighist.js)과 "울린 알림"(이 파일).
   울린 알림: 스캐너가 울린 알림을 적어 두고, 그 뒤 봉으로 손절가와 목표가 중 어디에 먼저 닿았는지 채점해요. 스캐너가 봉을 받을 때 그 봉으로 같이 채점하고(요청이 늘지 않아요), 이 탭을 열면 아직 채점 못 한 알림의 봉만 받아요. 기록은 이 브라우저에만 있어요.
   알림 하나(x) = { id, src 스캐너, tf 시간봉, s 코인, d 1 롱 · -1 숏, e 진입, sl 손절, tp 목표(없으면 지표가 정리한 결과로 채점), t 신호 봉, at 확정된 시각(여기부터 채점),
     h1 나눠 익절하면 절반을 정리하는 가격(닿으면 손절을 진입가로), mx 이만큼 봉이 지나면 그때 가격으로 정리 (둘 다 알짜 · VWT), f 꼬리표, ref 참고 신호, ad 규칙이 같은 물량을 한 번 더 얹은 가격(스윕4H 숏. 채점하면서 적어요), lim 지정가 만료 시각, cx 체결 전에 닿으면 취소되는 가격, by 'srv' 서버가 보낸 것, z 결과 { k, r, t } } */
(() => {
const { esc, store } = LC, SU = LC.scanUi, { SRC, srcOf } = LC.nowSig;
const SEC = { '5m':300, '15m':900, '1h':3600, '4h':14400, '1d':86400 }, TFN = { '5m':'5분봉', '15m':'15분봉', '1h':'1시간봉', '4h':'4시간봉', '1d':'일봉' };
const nm = s => s.replace(/^1000/, '').replace(/USDT$/, '');
const hm = t => new Date(t * 1000).toLocaleString('ko-KR', { timeZone:'Asia/Seoul', month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit', hour12:false });
/* FEE = 왕복 수수료 % (시장가 0.05% × 2). HOLD = 이만큼 봉이 지나도 손절 · 목표에 안 닿으면 그때 가격으로 정리 (원본에 시간 청산이 있으면 그 봉 수, 없으면 300봉. 통합의 1시간봉 신호는 투매 반등이에요) */
const FEE = .1, MAX = 500, HOLD = { sc_bss: 144, sc_bsl: 144, sc_bs4: 144, sc_osb: 96, ews: 200, 'sc_u4 1h': 24 }, holdOf = x => x.mx || HOLD[x.src] || HOLD[x.src + ' ' + x.tf] || 300;
const key = x => [x.src, x.tf, x.s, x.d, x.t].join('|'), ok = v => v > 0 && isFinite(v), r8 = v => ok(+v) ? +(+v).toPrecision(8) : undefined;
const rOf = (x, p) => ((p - x.e + (x.ad ? p - x.ad : 0)) * x.d - FEE / 100 * (x.e + (x.ad || 0))) / Math.abs(x.e - x.sl);
/* 절반을 h1에서 이미 정리했으면(hf) 두 몫의 평균 */
const rAt = (x, p) => x.hf ? (rOf(x, x.h1) + rOf(x, p)) / 2 : rOf(x, p);
const sR = (r, n = 1) => (r >= 0 ? '+' : '−') + Math.abs(r).toFixed(n) + 'R';
/* 봉(c)으로 채점해요. 끝났으면 { k, r, t }, 아직이면 null, 확정된 때부터의 봉이 없으면 undefined. 같은 봉에서 손절과 목표에 둘 다 닿았으면 손절로 쳐요
   k = tp 목표 · sl 손절 · time 오래 지나 그때 가격으로 정리 · rule 지표가 규칙대로 정리 · none 지정가가 체결되지 않음
   h1이 있으면 거기서 절반을 정리하고 손절을 진입가로 옮긴 것으로 쳐요 (같은 봉의 남은 움직임으로는 옮긴 손절을 보지 않아요. js/ind15.js의 run과 같아요). 그 뒤 진입가에서 끝나면 rule
   스윕4H 숏은 4시간봉이 1.5R을 벌고 마감하면 손절을 옮기고 한 번 더 얹어요 (스캐너 v5부터, js/ind10.js의 addAt). 그 뒤로는 옮긴 손절(닿으면 rule)과 두 물량으로 세요. c는 더 짧은 봉이어도 돼요 */
const grade = (x, c) => { if(!c.length || c[0].time > x.at) return undefined; const up = x.d > 0, H = holdOf(x), S = SEC[x.tf], bs = c.length > 1 ? c[1].time - c[0].time : S, add = x.src === 'sc_bs4' && !up && x.at >= LC.IND.BS4.since; let on = !x.lim, n = 0, sl = x.sl, mv = false; if(add) delete x.ad; delete x.hf;
  for(let j = c.findIndex(b => b.time >= x.at); j >= 0 && j < c.length; j++){ const b = c[j], fill = !on;
    if(!on){ if(b.time >= x.lim) return { k:'none', t: b.time }; on = up ? b.low <= x.e : b.high >= x.e; if(!on){ if(x.cx > 0 && (up ? b.high >= x.cx : b.low <= x.cx)) return { k:'none', t: b.time }; continue } }
    if(up ? b.low <= sl : b.high >= sl) return { k: mv || x.hf ? 'rule' : 'sl', r: rAt(x, up ? Math.min(b.open, sl) : Math.max(b.open, sl)), t: b.time };
    if(x.h1 > 0 && !x.hf && (up ? b.high >= x.h1 : b.low <= x.h1)){ x.hf = 1; sl = x.e }
    if(x.tp > 0 && !fill && (up ? b.high >= x.tp : b.low <= x.tp)) return { k:'tp', r: rAt(x, x.tp), t: b.time };
    if((n += bs / S) >= H - 1e-9 && j < c.length - 1) return { k:'time', r: rAt(x, b.close), t: b.time };
    if(add && !mv && j < c.length - 1 && (b.time + bs) % S === 0){ const q = LC.IND.BS4.addAt(x.e, Math.abs(x.e - x.sl), b.close); if(q){ mv = true; sl = q.sl; if(q.ad != null) x.ad = q.ad } } }
  return null };
const T = {
  id:'sc_log', rail:'성적', tip:'모든 스캐너의 규칙 성적을 같은 기간으로 견주고, 울린 알림이 맞았는지 채점해요', FEE, grade, rOf,
  cfg: Object.assign({ alert:false, view: 'rule', days: 30, src: '' }, store.get('sigLogCfg', {})), busy:false, at:0, L:null, prog:'',
  save(){ store.set('sigLogCfg', this.cfg) }, def(){ return { label:'알림 성적표' } },
  /* ── 기록 ── 다른 탭이 고쳤으면 다시 읽고, 저장할 때는 그 사이 다른 탭이 더한 알림도 합쳐요 */
  all(){ if(!this.L){ this.L = store.get('sigLog', []); if(!Array.isArray(this.L)) this.L = [] } return this.L },
  open(src, s, tf){ return this.all().filter(x => !x.z && (!src || x.src === src) && (!s || x.s === s) && (!tf || x.tf === tf)) },
  put(){ clearTimeout(this._w); this._w = 0; const M = new Map((store.get('sigLog', []) || []).map(x => [x.id, x])); this.all().forEach(x => { const o = M.get(x.id); M.set(x.id, o && o.z && !x.z ? o : x) });
    this.L = [...M.values()].sort((a, b) => b.at - a.at).slice(0, MAX); store.set('sigLog', this.L) },
  dirty(){ if(!this._w) this._w = setTimeout(() => { this.put(); this.render() }, 400) },
  add(o){ const e = r8(o.e), sl = r8(o.sl); if(!e || !sl || !o.s || !SEC[o.tf] || !(Math.abs(e - sl) > 0) || (e - sl) * o.d <= 0) return false;   /* 손절가가 없는 신호는 채점할 수 없어요 */
    const x = { src: o.src, tf: o.tf, s: o.s, d: o.d > 0 ? 1 : -1, e, sl, tp: r8(o.tp), h1: r8(o.h1), mx: o.mx || undefined, t: o.t, at: o.at, f: o.f || undefined, ref: o.ref ? 1 : undefined, lim: o.lim, cx: r8(o.cx), by: o.by }; x.id = key(x);
    if(this.all().some(y => y.id === x.id)) return false; this.L.unshift(x); this.dirty(); return true },
  mark(x, z){ if(x.z || z === undefined) return; if(z === null){ x.ck = Math.floor(Date.now() / 1000); return } x.z = { k: z.k, r: z.r == null ? undefined : +z.r.toFixed(3), t: z.t }; delete x.ck; this.dirty() },
  clear(){ clearTimeout(this._w); this._w = 0; this.L = []; store.set('sigLog', []); store.set('sigLogSrv', Math.floor(Date.now() / 1000)); this.render() },
  /* 스캐너가 그 코인의 봉을 받았을 때. 목표가 없는 알림(통합의 추세돌파 · 엘리엇 · 파동, VWT의 "길게")은 지표가 정리한 거래(R._trades)에서 결과를 찾아요.
     알짜의 ◆를 들고 있다가 ★로 갈아탄 것(why가 sw)은 봉만 봐서는 알 수 없어서, 목표가 있어도 지표의 결과를 써요 */
  feed(src, s, tf, c, R){ const one = src === 'sc_alz' || src === 'sc_vws', T = (R && R._trades) || []; this.open(src, s, tf).forEach(x => {
      const q = T.find(y => y.t0 === x.t && y.d === x.d && (one ? !x.tp || y.why === 'sw' : !x.tp && (!y.nm || !x.f || x.f.includes(LC.IND.UNI3_.nmK(y.nm))))), g = grade(x, c);
      this.mark(x, q && !(x.tp && g && g.t < q.t) ? { k: (one && { sl:'sl', tm:'time' }[q.why]) || 'rule', r: q.R, t: q.t } : g) }) },
  /* 추세 돌파는 목표가가 따로 없어서(5R에 일부 익절 뒤 청산선까지) 스캐너가 규칙대로 정리한 결과를 써요. 봉 마감으로 정리되는 것은 그 일봉이 마감된 뒤에 */
  feedTb(rows){ this.open('tb').forEach(x => { const r = (rows || []).find(y => y.s === x.s && y.st); if(!r) return; const q = LC.tbScan.tradeAt(r, x.d, x.t);
      if(q && q.t1 < Infinity){ if(q.t1 < r.t || q.k === 1) this.mark(x, { k:'rule', r: q.net, t: q.t1 }) } else if(!q && r.t > x.t + 86400) this.mark(x, { k:'none' }); else this.mark(x, null) }) },
  /* ── 서버가 보낸 알림 (사이트를 닫아 둔 동안 온 것도) ── 서버 v2.1이 적어 둔 신호를 받아서 같은 표에 넣고 채점해요. 사이트에서도 울렸던 알림이면 하나로 쳐요 */
  async fromSrv(force){ const S = LC.srv; if(!S || !S.code || !S.atLeast(2.1) || (!force && Date.now() - (this.srvAt || 0) < 3e5)) return; this.srvAt = Date.now();
    try{ const now = Math.floor(Date.now() / 1000), d = await S.api(`/signals/${S.code}?since=${store.get('sigLogSrv', 0)}`); (d.list || []).slice().reverse().forEach(x => this.add({ ...x, by:'srv' })); store.set('sigLogSrv', now - 180) }catch(e){} },   /* 서버 저장소는 1분쯤 늦게 보일 수 있어서 3분 겹쳐 받아요 */
  /* ── 예전에 울린 기록에서 한 번 옮겨 오기 ── 알림 글에 적힌 진입 · 손절 · 목표를 읽어요 */
  seed(){ if(store.get('sigLogSeed', 0)) return; store.set('sigLogSeed', 1); const RAIL = { ...Object.fromEntries(Object.values(LC.sigScan).map(P => [P.rail, P.id])), 통합:'sc_uni' /* 합치기 전의 "통합" 탭 */ }, TK = Object.fromEntries(Object.entries(TFN).map(([k, v]) => [v, k]));
    (store.get('alertLog', []) || []).slice().reverse().forEach(l => { try{ const sub = String(l.sub || ''), ttl = String(l.title || ''), g = k => { const q = new RegExp(k + ' ([\\d,.]*\\d)').exec(sub); return q ? +q[1].replace(/,/g, '') : NaN }; if(!l.s || !l.t) return;
        const m = /^(.+) 타점 알림$/.exec(l.tag), d = /숏/.test(ttl) ? -1 : /롱/.test(ttl) ? 1 : 0, at = tf => Math.floor(l.t / 1000 / SEC[tf]) * SEC[tf]; let o = null; if(!d) return;
        if(m && RAIL[m[1]]){ const tf = TK[(/^(\S+봉)/.exec(sub) || [])[1]], fx = /(?:롱|숏) (A|B) 타점/.exec(ttl); if(tf) o = { src: RAIL[m[1]], tf, e: g('진입'), sl: g('손절'), tp: g('목표'), f: fx ? fx[1] : '', ref: /\(참고\)/.test(ttl) } }
        else if(l.tag === '타점 알림' && /^4시간봉/.test(sub)){ const q = /익절 ([\d,.]+) \/ ([\d,.]+) \/ ([\d,.]+)/.exec(sub), keep = /익절3까지/.test(sub); o = { src:'ews', tf:'4h', e: g('진입'), sl: g('손절'), tp: q ? +q[keep ? 3 : 1].replace(/,/g, '') : NaN, f: ttl.split(' ').slice(1).join(' ') } }
        else if(l.tag === '돌파 알림' && /신호 확정/.test(ttl)) o = { src:'tb', tf:'1d', e: g('시가'), sl: g('손절') };
        if(!o) return; const a = at(o.tf); this.add({ ...o, s: l.s, d, at: a, t: o.src === 'tb' ? a : a - SEC[o.tf] }) }catch(e){} }) },
  /* ── 화면 ── */
  vis(){ const W = this.W || (this.W = LC.panels.find(x => x.id === 'mysc')); return !!(this.cfg.view === 'log' && this.el && !this.el.hidden && W.el && !W.el.hidden && !this.app.asideHidden && !document.hidden) },
  /* 규칙 성적(rule) · 울린 알림(log) 바꾸기 */
  view(v){ if(this.cfg.view !== v){ this.cfg.view = v; this.save() } if(this.el){ this.tabs(); this.render(); this.run(false) } },
  tabs(){ const v = this.cfg.view, c = LC.sigHist.cfg; this.el.dataset.v = v; const on = (q, f) => this.el.querySelectorAll(q).forEach(b => b.classList.toggle('on', f(b))); on('[data-v]', b => b.dataset.v === v); on('[data-days]', b => +b.dataset.days === +this.cfg.days); on('[data-d]', b => +b.dataset.d === +c.d) },
  mount(el, app){ this.el = el; this.app = app; this.seed();
    el.innerHTML = `<div class="flow-ctl tb-ctl"><span class="seg sl-v"><button data-v="rule" title="모든 스캐너를 같은 기간에 규칙대로 거래했다고 친 성적">규칙 성적</button><button data-v="log" title="실제로 울린 알림이 맞았는지">울린 알림</button></span><span class="seg v-rule">${Object.entries(LC.sigHist.PD).map(([n, t]) => `<button data-d="${n}">${t}</button>`).join('')}</span><span class="seg v-log">${[[7, '7일'], [30, '30일'], [0, '전체']].map(([n, t]) => `<button data-days="${n}">${t}</button>`).join('')}</span><button class="hb v-rule" data-drill title="코인과 날짜를 가린 지난 신호에서 롱 · 숏 · 패스를 골라 봐요">가리고 연습</button><button class="hb v-log" data-a="reload" title="아직 끝나지 않은 알림을 지금 다시 채점해요">새로고침</button></div>
      <div class="rl-head v-rule"></div><div class="feed tb-feed rl-feed v-rule"></div>
      <details class="tb-foot muted v-rule"><summary>이 표 읽는 법</summary>스캐너마다 지난 신호를 모두 규칙대로 거래했다고 친 결과예요. 신호마다 똑같이 1R(손절까지의 폭)을 걸고, 왕복 수수료를 똑같이 뺐어요. 펀딩비와 미끄러짐은 넣지 않았어요. 기간은 거래가 끝난 날로 세고, 지표는 기본 설정을 써요. 추세 돌파도 자리 제한 없이 모든 신호를 세서, 돌파 창의 "자리 성적"과는 달라요. 과매도는 원본에서 검증된 투매 반등 A만, 주요 20개 코인에서만 세요(스캐너는 거래대금 상위 120개를 봐요). "회당"은 거래 한 번에 평균 몇 R을 벌었는지, "낙폭"은 가장 높았던 합계에서 가장 깊이 내려간 폭이에요. 상승장은 전날 비트코인 종가가 100일 평균보다 위인 날이에요. 끝난 거래가 20번이 안 되면 우연일 수 있어서 흐리게 아래에 둬요. 코인은 지금 스캐너가 보는 목록이라 그동안 살아남아 인기 있는 코인들이고, 그래서 실제보다 좋게 나올 수 있어요. 과거 성적이라 앞으로도 같다는 보장은 없어요. 매일 저녁 9시 20분쯤 다시 계산해요. 시세는 바이낸스가 공개하는 지난 봉이고 하루치가 다음 날 저녁에 올라와서, 성적은 하루이틀 늦어요.</details>
      <div class="tb-head v-log"></div><div class="feed tb-feed sl-feed v-log"></div>
      <details class="tb-foot muted sl-foot v-log"><summary>채점하는 법</summary>스캐너의 "새 타점 알림"이 울리면 여기에 저절로 적혀요. 알림에 적힌 손절가와 목표가 중 먼저 닿은 쪽이 결과이고, 한 봉에서 둘 다 닿았으면 손절로 쳐요. 1R은 손절까지의 폭이고, 왕복 수수료 ${FEE}%를 뺐어요. 원본에 시간 청산이 있으면 그때, 없으면 300봉이 지났을 때 그 가격으로 정리해요. 나눠 익절하거나 손절이 따라가는 추세 돌파와 통합은 지표가 규칙대로 정리한 결과를 쓰고, 스윕4H 숏은 손절을 옮기고 한 번 더 얹는 것까지, 알짜와 VWT는 절반을 먼저 익절하고 손절을 진입가로 옮기는 것까지 세고, 페이드 지정가는 체결된 것만 세요. "규칙 성적"은 같은 스캐너의 최근 1년 결과예요. 끝난 알림이 10개가 안 되면 우연이 커서 흐리게 보여요. 기록은 이 브라우저에 최근 ${MAX}개까지 남아요. <button class="tb-a" data-a="clear">기록 지우기</button></details>`;
    el.querySelector('[data-drill]').onclick = () => LC.drill.open();
    LC.sigHist.mount(el); this.tabs();
    el.querySelector('.tb-ctl').onclick = e => { const b = e.target.closest('button'); if(!b) return; if(b.dataset.v) this.view(b.dataset.v); else if(b.dataset.d){ LC.sigHist.cfg.d = +b.dataset.d; LC.sigHist.save(); this.tabs(); this.render() } else if(b.dataset.days != null){ this.cfg.days = +b.dataset.days; this.save(); this.tabs(); this.render() } else if(b.dataset.a === 'reload'){ if(this.busy) SU.busyMsg(this); this.run(true) } };
    el.querySelector('.sl-foot').onclick = e => { const b = e.target.closest('[data-a=clear]'); if(!b) return; e.preventDefault(); if(b.dataset.sure){ this.clear(); b.textContent = '기록 지우기'; delete b.dataset.sure; LC.toast && LC.toast('알림 성적 기록을 지웠어요', 'ok') } else { b.dataset.sure = 1; b.textContent = '한 번 더 누르면 지워요'; setTimeout(() => { if(b.dataset.sure){ delete b.dataset.sure; b.textContent = '기록 지우기' } }, 4000) } };
    el.querySelector('.sl-feed').onclick = e => { const g = e.target.closest('[data-src]'); if(g){ this.cfg.src = this.cfg.src === g.dataset.src ? '' : g.dataset.src; this.save(); this.render(); return } const r = e.target.closest('[data-i]'), x = r && this.all().find(y => y.id === r.dataset.i); if(x) this.go(x) };
    window.addEventListener('storage', e => { if(e.key === 'lc_sigLog'){ this.L = null; this.render() } });
    setInterval(() => { if(this.vis()) this.run(false) }, 60000); setInterval(() => { if(this.vis()) this.live() }, 3000) },
  /* 끝난 알림은 그때로 돌아가 복기하고(js/review.js), 아직 진행 중이면 지금 차트를 열어요 */
  go(x){ const fin = y => y.z && y.z.k !== 'none' && y.t > 0 && y.z.t > 0, of = y => ({ src: y.src, s: y.s, tf: y.tf, d: y.d, t0: y.t, t: y.z.t, e: y.e, rk: Math.abs(y.e - y.sl), R: y.z.r, nm: y.f || (y.ad ? '추가' : ''), tp: y.tp > 0 ? y.tp : NaN, my: true }); if(!fin(x)) return this.app.openSig(x);
    const sel = this.cfg.src, L = this.rows().filter(y => fin(y) && (!sel || y.src + (y.ref ? ':ref' : '') === sel)), i = L.indexOf(x); LC.review.open(of(x), i < 0 ? [of(x)] : L.map(of), Math.max(0, i), () => LC.panels.find(p => p.id === 'mysc').open('sc_log')) },
  onShow(on){ if(on){ this.render(); this.run(false) } },
  show(){ this.view('log'); LC.panels.find(x => x.id === 'mysc').open('sc_log') },
  px(s){ const t = this.app && this.app.tickers && this.app.tickers.futures && this.app.tickers.futures[s]; return t && +t.c > 0 ? +t.c : null },
  /* 진행 중인 알림이 지금 몇 R인지 */
  nowR(x){ const p = this.px(x.s); if(!p || x.lim) return null; if(x.src === 'tb'){ const r = ((LC.tbScan && LC.tbScan.rows) || []).find(y => y.s === x.s && y.st), q = r && LC.tbScan.tradeAt(r, x.d, x.t); if(q && q.t1 === Infinity) return q.g + q.rem * (p - q.e) * x.d / q.rk } return rAt(x, p) },
  /* 채점할 봉이 새로 마감됐는지. 목표가 없는 알림은 스캐너가 확인할 때 채점돼요 */
  due(x, now){ return now >= x.at + 30 && (!x.ck || Math.floor(now / SEC[x.tf]) > Math.floor(x.ck / SEC[x.tf])) },
  async run(force){ if(this.cfg.view !== 'log') return; if(this.busy){ if(force) this.again = true; return } if(!force && !this.vis()) return; this.busy = true; await this.fromSrv(force); this.busy = false; const now = Date.now() / 1000, O = this.open(), L = O.filter(x => x.src !== 'tb' && (x.tp > 0 || !SRC.includes(srcOf(x.src))) && (force || this.due(x, now))), TB = LC.tbScan, tb = O.some(x => x.src === 'tb') && TB && (force || !TB.rows || Date.now() - TB.at > 9e5), own = force ? [LC.sigScan.u4, LC.sigScan.vws].filter(P => O.some(x => x.src === P.id && !x.tp)) : [];   /* 없어진 스캐너의 알림은 목표가 없어도 봉으로 채점해요. own = 목표가 없는 알림이 남아 있어 다시 계산해야 하는 스캐너 */
    if(!L.length && !tb && !own.length){ this.at = Date.now(); this.status(); if(this.again){ this.again = false; return this.run(true) } return } this.busy = true; let n = 0; const tot = L.length + (tb ? 1 : 0) + own.length, step = () => { this.prog = `${n} / ${tot}`; this.status() }; step();
    try{ const q = L.slice(), one = async () => { while(q.length && (force || this.vis())){ const x = q.shift(), sec = SEC[x.tf]; try{
            const lim = Math.max(2, Math.min(holdOf(x) + (x.lim ? Math.ceil((x.lim - x.at) / sec) : 0) + 2, Math.ceil((Date.now() / 1000 - x.at) / sec) + 1)), r = await LC.getJSON(`${LC.EP.futures.rest}/klines?symbol=${x.s}&interval=${x.tf}&startTime=${x.at * 1000}&limit=${lim}`);
            this.mark(x, grade(x, r.map(k => ({ time: Math.floor(k[0] / 1000), open: +k[1], high: +k[2], low: +k[3], close: +k[4] })))) }catch(e){ if(/^4\d\d$/.test(e && e.message)) this.mark(x, { k:'none' }) } n++; step() } };   /* 상장 폐지처럼 그 코인의 봉이 아예 없으면 채점하지 않아요 */
      await Promise.all([one(), one(), one(), one()]);
      if(tb){ await TB.load(false); for(let k = 0; k < 600 && TB.busy; k++) await new Promise(r => setTimeout(r, 200)); this.feedTb(TB.rows); n++; step() }
      for(const P of own){ await P.load(true); for(let j = 0; j < 600 && P.busy; j++) await new Promise(r => setTimeout(r, 200)); n++; step() }
      this.at = Date.now() }catch(e){} finally{ this.busy = false; this.prog = ''; if(this._w) this.put(); this.render(); if(this.again){ this.again = false; setTimeout(() => this.run(true), 50) } } },
  /* 묶어 세기: n 끝난 수, w 이긴 수, r 합, live 진행 중, none 체결 안 됨 */
  sum(L){ const E = L.filter(x => x.z && x.z.k !== 'none'), o = { n: E.length, w: 0, tp: 0, sl: 0, r: 0, live: 0, none: 0, all: L.length }; E.forEach(x => { o.r += x.z.r; if(x.z.r > 0) o.w++; if(x.z.k === 'tp') o.tp++; if(x.z.k === 'sl') o.sl++ }); L.forEach(x => { if(!x.z) o.live++; else if(x.z.k === 'none') o.none++ }); return o },
  rows(){ const lo = +this.cfg.days > 0 ? Date.now() / 1000 - this.cfg.days * 86400 : 0; return this.all().filter(x => x.at >= lo) },
  status(){ if(!this.el) return; SU.busyBtn(this); const h = this.el.querySelector('.tb-st'); if(h) h.textContent = this.busy ? `채점하는 중 ${this.prog}` : this.at ? `${Math.max(0, Math.round((Date.now() - this.at) / 60000))}분 전 채점` : '' },
  live(){ if(this.el) this.el.querySelectorAll('.sl-now').forEach(e => { const x = this.all().find(y => y.id === e.closest('[data-i]').dataset.i), r = x && this.nowR(x); if(r == null) return; const t = `지금 ${sR(r)}`; if(e.textContent !== t){ e.textContent = t; e.className = 'sl-now ' + (r >= 0 ? 'up' : 'down') } }) },
  res(x){ const z = x.z, c = z && z.r >= 0 ? 'up' : 'down'; if(!z){ const r = this.nowR(x); return x.lim ? '<span class="dim">지정가 대기 · 보유</span>' : `<span class="dim">진행 중</span> <span class="sl-now ${r == null ? 'dim' : r >= 0 ? 'up' : 'down'}">${r == null ? '' : `지금 ${sR(r)}`}</span>` }
    return z.k === 'none' ? `<span class="dim">${x.lim ? '체결 안 됨' : '채점 못 함'}</span>` : `<span class="${c}">${{ tp:'목표', sl:'손절', time:'기한 끝', rule:'정리' }[z.k]} <b>${sR(z.r)}</b></span>` },
  render(){ if(!this.el || this.el.hidden) return; if(this.cfg.view !== 'log') return LC.sigHist.render(); const head = this.el.querySelector('.tb-head'), feed = this.el.querySelector('.sl-feed'), A = this.rows(), S = this.sum(A), first = this.all().length ? this.all()[this.all().length - 1].at : 0, pc = o => o.n ? Math.round(o.w / o.n * 100) + '%' : '-';
    head.innerHTML = `<div class="tb-sum"><b>끝난 알림 ${S.n}개</b><span class="up">목표 ${S.tp}</span><span class="down">손절 ${S.sl}</span>${S.n - S.tp - S.sl ? `<span class="dim">정리 ${S.n - S.tp - S.sl}</span>` : ''}<span class="dim tb-st"></span></div>
      <div class="tb-mk"><span class="${!S.n ? 'dim' : S.r >= 0 ? 'up' : 'down'}">${S.n ? `합 ${sR(S.r)} · 평균 ${sR(S.r / S.n, 2)} · 승률 ${pc(S)}` : '아직 끝난 알림이 없어요'}</span><span class="dim">진행 중 ${S.live}${S.none ? ` · 체결 안 됨 ${S.none}` : ''}${first ? ` · ${new Date(first * 1000).toLocaleDateString('ko-KR', { timeZone:'Asia/Seoul', month:'long', day:'numeric' })}부터` : ''}</span></div>`;
    const G = new Map(); A.forEach(x => { const k = x.src + (x.ref ? ':ref' : ''); G.has(k) ? G.get(k).push(x) : G.set(k, [x]) });
    const ord = k => (SRC.indexOf(srcOf(k.split(':')[0])) + 1 || 99) + (/:ref$/.test(k) ? .5 : 0), sel = G.has(this.cfg.src) ? this.cfg.src : '', name = k => srcOf(k.split(':')[0]).n + (/:ref$/.test(k) ? ' 참고' : '');
    if(!A.length){ const on = SRC.filter(s => s.P.cfg.alert).map(s => s.n); feed.innerHTML = `<div class="empty sl-em">${this.all().length ? '이 기간에 울린 알림이 없어요. 위에서 기간을 늘려 보세요.' : on.length ? `알림을 켜 둔 스캐너: ${on.join(' · ')}. 알림이 울리면 여기에 적고 저절로 채점해요.` : '아직 울린 알림이 없어요. 옆 탭의 스캐너에서 "새 타점 알림"을 켜 두면, 울린 알림을 여기에 적고 저절로 채점해요.'}</div>`; this.status(); return }
    const col = v => v >= 0 ? 'up' : 'down', tr = [...G.keys()].sort((a, b) => ord(a) - ord(b)).map(k => { const o = this.sum(G.get(k)), rt = /:ref$/.test(k) ? '' : LC.sigHist.long(k);
      return `<button class="sl-r${sel === k ? ' on' : ''}${o.n < 10 ? ' few' : ''}" data-src="${k}" aria-pressed="${sel === k}" title="${sel === k ? '모든 알림 보기' : '이 스캐너의 알림만 보기'}"><b>${esc(name(k))}</b><span>${o.n}${o.live ? `<i>+${o.live}</i>` : ''}</span><span>${pc(o)}</span><span class="${o.n ? col(o.r) : 'dim'}">${o.n ? sR(o.r / o.n, 2) : '-'}</span><span class="${o.n ? col(o.r) : 'dim'}">${o.n ? sR(o.r) : '-'}</span>${rt ? `<small>1년 규칙 성적 ${rt}</small>` : ''}</button>` }).join('');
    const V = A.filter(x => !sel || x.src + (x.ref ? ':ref' : '') === sel), dur = x => { const h = Math.max(0, (x.z.t - x.at) / 3600); return h < 1 ? '1시간 안에' : h < 48 ? `${Math.round(h)}시간 만에` : `${Math.round(h / 24)}일 만에` };
    feed.innerHTML = `<div class="sl-t" role="group" aria-label="스캐너별 성적"><div class="sl-h"><span>스캐너</span><span title="채점이 끝난 알림 수. 작은 숫자는 진행 중">알림</span><span>승률</span><span>평균</span><span>합</span></div>${tr}</div>
      <div class="nw-g">${sel ? esc(name(sel)) + ' 알림' : '울린 알림'} <span>${V.length}</span>${V.length > 100 ? '<span> · 최근 100개만 보여요</span>' : ''}</div>` + V.slice(0, 100).map(x => { const L = x.d > 0;
        return `<div class="frow tb sl-i${x.ref ? ' ref' : ''}" data-i="${esc(x.id)}" title="${x.z && x.z.k !== 'none' ? '누르면 이 알림이 울린 때로 돌아가 한 봉씩 따라가 볼 수 있어요' : '누르면 이 지표를 켜고 차트를 열어요'}">${LC.fav.name(x.s, nm(x.s))}<span class="${L ? 'up' : 'down'}">${L ? '▲ 롱' : '▼ 숏'} <i>${esc(srcOf(x.src).n)}</i></span><span class="num">${this.res(x)}</span><small class="dim tb-2">${hm(x.at)} · ${TFN[x.tf]}${x.f ? ` · ${esc(x.f)}` : ''} · 진입 ${LC.fmtPx(x.e)}${x.ad ? ` · 추가 ${LC.fmtPx(x.ad)}` : ''} · 손절 ${LC.fmtPx(x.sl)}${x.h1 ? ` · 절반 익절 ${LC.fmtPx(x.h1)}` : ''}${x.tp ? ` · 목표 ${LC.fmtPx(x.tp)}` : ''}${x.z && x.z.k !== 'none' ? ` · ${dur(x)}` : ''}${x.by === 'srv' ? ' · 서버' : ''}</small></div>` }).join('');
    this.status() }
};
SU.tabs.splice(1, 0, T); LC.sigLog = T;
})();
