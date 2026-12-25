/* 오른쪽 창 "내 지표 스캐너"의 "알짜" 탭과 "VWT" 탭: 통합 알짜 타점 v1(15분봉, js/ind15.js)과 통합 VWT 타점 v1(1시간봉, js/ind16.js)을 여러 코인에서 한꺼번에 봐요.
   코인 하나에서는 한 해에 몇 번뿐인 타점들이라, 차트 하나를 켜 두는 것보다 여러 코인을 같이 보는 쪽이 맞아요. 계산은 지표를 그대로 돌려서, 차트에 뜨는 타점과 늘 같아요.
   두 타점 모두 비트코인 조건이 먼저예요. 그래서 비트코인부터 확인하고(gate), 요즘 타점이 나올 수 없었으면 다른 코인은 받지 않고 쉬어요.
   코인마다 1,500봉(DEEP)을 받아요: 4시간봉 VWT는 앞의 봉에 기대서, 지난 1년 시세로 재 보니 1,000봉이면 신호 184건 가운데 10건이, 1,500봉이면 1건이 더 긴 계산과 달랐어요 */
(() => {
const { esc, store } = LC, SU = LC.scanUi, IND = LC.IND, A = IND.ALZ_, V = IND.VWS_, px = x => LC.fmtPx(x), nm = s => s.replace(/^1000/, '').replace(/USDT$/, '');
const SEC = { '5m':300, '15m':900, '1h':3600 }, TFN = { '15m':'15분봉', '1h':'1시간봉' }, H = 3600, DAY = 86400, DEEP = 1500, RECENT = 3 * DAY;   /* RECENT = 끝난 타점을 보여 줄 기간. 비트코인 조건도 이만큼은 거슬러 봐요 */
const sR = r => (r >= 0 ? '+' : '−') + Math.abs(r).toFixed(1) + 'R', pc = (x, d = 1) => x == null || !isFinite(x) ? '-' : (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(d) + '%', pD = (a, b) => pc((a / b - 1) * 100), n0 = x => isFinite(x) ? Math.round(x) : '-';
const kst = (t, o) => new Date(t * 1000).toLocaleString('ko-KR', { timeZone:'Asia/Seoul', hour:'2-digit', minute:'2-digit', hour12:false, ...o }), hm = t => kst(t, { month:'numeric', day:'numeric' }), ago = t => { const m = Math.max(0, Math.round((Date.now() / 1000 - t) / 60)); return m < 1 ? '방금' : m < 60 ? m + '분째' : m < 2880 ? Math.round(m / 60) + '시간째' : Math.round(m / 1440) + '일째' }, left = s => s < H ? Math.max(1, Math.round(s / 60)) + '분' : s < 3 * DAY ? Math.round(s / H) + '시간' : Math.round(s / DAY) + '일';

/* 비트코인 봉 n개 (지금 봉까지). 지표가 물어보는 것과 같은 자료라서 여기서 받아 두면 코인마다 다시 받지 않아요. 못 받으면 null */
const btcBars = async (tf, n) => { const s = SEC[tf], now = Math.floor(Date.now() / 1000 / s) * s, get = () => IND.span('futures', 'BTCUSDT', tf, null, 1500, now - (n - 1) * s, now); let R = get();
  for(let g = 0; g < 6 && (!R || IND.histBusy()); g++){ await IND.histPending(); R = get() } return R && R.length > 300 ? R : null };
/* 거래 하나의 지금: 앞에 걸린 익절가 · 그 이름 · 남은 몫까지 더한 R */
const one = q => q.mode === 1 ? q.t1 : q.t2, half = q => q.mode === 3 && !q.st, rNow = (q, p) => q.got + q.rem * q.d * (p - q.e) / q.rk, hand = q => q.out.why === 'tm' || q.out.why === 'vw', swap = r => r.evs.some(e => e.now && e.a === 'end' && e.q.out.why === 'sw');   /* hand = 거래소 주문으로는 안 끝나서 직접 정리해야 하는 종료, swap = 들고 있던 ◆를 정리하고 ★로 갈아타는 봉 */

/* K = { id, rail, key 지표, tf, name, label, self 비트코인에서도 나오는지, warm 이보다 짧으면 계산하지 못하는 봉 수, late(타점 번호) 늦게 봐도 들어갈 만한 시간(초), risk(설정, 타점 번호) 한 번에 거는 위험(계좌의 %), cfg 처음 설정, look 타점의 이름, tip, note 읽는 법, chk 덧붙일 설정 칸,
     fix(cfg) 스캐너가 정하는 지표 설정, gate(설정) 비트코인 상태 { on 요즘 타점이 나올 수 있었는지, late 새 봉이 아직 없는지, … }, seen(_st) 비트코인 값까지 넣어 판정했는지,
     wait(_st, 봉, 설정) 조건이 맞아 기다리는 상태, head(비트코인 상태) 머리 줄, rest(비트코인 상태, 설정) 쉬는 까닭, wrow(줄) 기다리는 코인의 { tag, val, sub }, ord 기다리는 코인의 순서 } */
const make = K => { const { id, tf, key } = K, S = SEC[tf], SK = 'sc_' + id, bar = () => Math.floor(Date.now() / 1000 / S) * S;
  const P = {
    id, rail: K.rail, tf_: tf, tip: K.tip, deep: DEEP, cfg: { alert:false, move:true, src:'20', ...K.cfg, ...store.get(SK, {}) }, rows: null, at: 0, busy: false, prog: '', z: null, seen: store.get(SK + 'Seen', {}),
    save(){ store.set(SK, this.cfg) },
    def(){ return { label: K.label } }, info(){ return { name: K.name, label: K.label, tf } },
    /* 차트에 이 지표를 켜 두었으면 그 설정(계좌 크기 · 위험 · 익절 방식), 아니면 기본값 */
    params(){ const v = this.app && this.app.v, i = v && v.inds.find(x => x.key === key && !x._tmp); return { ...IND.DEFS[key].params, ...(i ? i.params : {}), showTbl:0, bg:0, useAl:0, ...K.fix(this.cfg) } },
    risk(k){ return +K.risk(this.params(), k) },   /* "지금" 탭의 총 위험이 써요 */
    async coins(){ const c = this.cfg.src, U = LC.sigScan.u4, L = LC.panels.find(x => x.id === 'list'), my = () => (L && L.favs ? L.favs('futures') : store.get('favs_futures', [])).filter(s => s && /USDT$/.test(s) && !s.includes(':')).slice(0, 100);
      const C = c === '50' ? [...U.coins1, ...U.coins2] : c === 'top' ? (await LC.scanTop('top')).slice(0, 100) : c === 'my' ? my() : []; return [...new Set(C.length ? C : SU.COINS)].filter(s => K.self || s !== 'BTCUSDT') },
    mount(el, app){ this.el = el; this.app = app; const C = this.cfg, chk = (k, t, tip) => `<label class="chk" title="${tip}"><input type="checkbox" data-c="${k}" ${C[k] ? 'checked' : ''}>${t}</label>`;
      el.innerHTML = `<div class="flow-ctl tb-ctl"><span class="seg"><button data-src="20" title="주요 코인 20개${K.self ? '' : ' 가운데 BTC를 뺀 19개'}. 성적 탭의 1년 성적도 이 코인들로 계산해요">20개</button><button data-src="50" title="통합 탭의 50개 코인">50개</button><button data-src="top" title="선물 24시간 거래대금이 큰 순서로 100개">거래량 100</button><button data-src="my">내 목록</button></span><span></span>
          ${K.chk.map(x => chk(...x)).join('')}${chk('alert', '새 타점 알림', `사이트가 열려 있는 동안 ${TFN[tf]}이 마감될 때마다 확인해서 새 타점을 알림 하나에 모아 알려요. 타점은 새 봉의 시가에 들어가는 규칙이라 봉이 마감되면 바로 알려요`)}${chk('move', '익절 · 종료도', '절반 익절(손절을 진입가로 옮길 때)과 끝난 것도 알려요. 기한이 지나 끝난 것은 거래소 주문으로는 정리되지 않아서, 켜 두는 쪽을 권해요')}
          <button class="hb" data-a="reload" title="지금 다시 받기">새로고침</button></div><div class="tb-head"></div><div class="feed tb-feed"></div><details class="tb-foot muted"><summary>이 표 읽는 법</summary>${K.note}</details>`;
      const seg = () => el.querySelectorAll('[data-src]').forEach(b => b.classList.toggle('on', b.dataset.src === this.cfg.src)); seg(); const ctl = el.querySelector('.tb-ctl');
      ctl.onclick = e => { const b = e.target.closest('button'); if(!b) return; if(b.dataset.src && b.dataset.src !== this.cfg.src){ this.cfg.src = b.dataset.src; this.save(); seg(); this.rows = null; this.load(true) } else if(b.dataset.a === 'reload'){ if(this.busy) SU.busyMsg(this); this.load(true) } };
      ctl.onchange = e => { const k = e.target.dataset.c; if(!k) return; this.cfg[k] = e.target.checked; this.save(); if(k === 'move') return; if(k !== 'alert'){ this.rows = null; return this.load(true) } this.render(); if(!e.target.checked) return;
        LC.toast && LC.toast(`${K.name} 알림을 켰어요. 사이트가 열려 있는 동안 ${TFN[tf]}이 마감될 때마다 확인해요`, 'ok'); if(window.Notification && Notification.permission === 'default') try{ Notification.requestPermission() }catch(_){} this.load(false) };
      el.querySelector('.tb-feed').onclick = e => { const a = e.target.closest('[data-a]'), r = e.target.closest('[data-s]'); if(!r) return; if(a){ e.stopPropagation(); return SU.act(this.app, a.dataset.a, this.item((this.rows || []).find(x => x.s === r.dataset.s), r.dataset.k), this.info()) } this.open(r.dataset.s) };
      setInterval(() => { const open = this.vis(), on = open || this.cfg.alert; if(on && this.due()) this.load(false); else if(on && SU.retry.due(this)) this.load('retry'); else if(open && !document.hidden && Date.now() - this.at > 6e5) this.load(false) }, 30000); setInterval(() => { if(this.vis() && !document.hidden) this.live() }, 3000);
      if(C.alert) setTimeout(() => this.load(false), 42000 + Math.random() * 15000) },
    vis(){ const W = this.W || (this.W = LC.panels.find(x => x.id === 'mysc')); return !!(this.el && !this.el.hidden && W.el && !W.el.hidden && !this.app.asideHidden) },
    onShow(on){ if(on){ this.render(); if(!this.rows || Date.now() - this.at > 6e5 || this.due()) this.load(false) } },
    /* 확인할 차례: 봉이 새로 마감됐을 때 (20초 뒤) */
    due(){ return !!this.at && Math.floor((Date.now() / 1000 - 20) / S) > Math.floor((this.at / 1000 - 20) / S) },
    open(sym){ this.app.openSig({ s: sym, src: id, tf }) }, show(){ LC.panels.find(x => x.id === 'mysc').open(id) },
    px(r){ const T = this.app && this.app.tickers && this.app.tickers.futures, t = T && T[r.s]; return t && +t.c > 0 ? +t.c : r.close },

    /* ── 신호 하나를 공통 모양으로 (📌 · 🔔 · 📒 · "지금" 탭) ── */
    itemP(r){ const q = r.pos; return { by: id, s: r.s, d: q.d, tf, k: q.i === r.n ? 'new' : 'hold', t: q.t, at: q.at, age: r.n - q.i, px: q.e, e: q.e, sl: q.s, tp: q.mode === 4 ? NaN : half(q) ? q.t1 : one(q), tpN: half(q) ? '익절1 (절반)' : '익절(전부)', rk: q.rk, close: r.close, f: K.look(q.k).nm, ks: [q.k], memo: `${K.name} ${K.look(q.k).full} · ${TFN[tf]} (진입 ${px(q.e)}, 손절 ${px(q.s)})` } },
    item(r, k){ return !r || r.err ? null : k === 'p' ? r.pos && this.itemP(r) : k === 'w' && r.w && r.w.al ? { s: r.s, d: r.w.d, tf, k:'pend', t: r.t0, at: r.t0, age: 0, e: r.w.al, sl: NaN, tp: NaN, close: r.close, f:'', al: [[r.w.al, r.w.alN, `${K.name} ${r.w.alN}`]] } : null },
    nowItems(){ return (this.rows || []).filter(r => !r.err && r.pos).map(r => this.itemP(r)) },

    /* 한 코인: 지표를 그대로 계산해서 들고 있는 것 · 방금 생긴 일 · 기다리는 상태만 꺼내요. 비트코인 값이 방금 마감된 봉까지 아직이면 다 받은 뒤에 다시 계산해요 */
    async calc(s, c, p){ const D = IND.DEFS[key], v = { market:'futures', sym: s, tf, prec: LC.autoPrec(c[c.length - 1].close), candles: c }, lack = R => R._st.wait || !K.seen(R._st); let R = D.calc(c, p, {}, v);
      for(let g = 0; g < 6 && lack(R); g++){ await IND.histPending(); R = D.calc(c, p, {}, v) } await SU.tick(); if(lack(R) || (LC.netCool && LC.netCool())) return { s, err: true };
      if(LC.sigLog) LC.sigLog.feed(id, s, tf, c, R); LC.evid.put(id, s, tf, R._open());
      const X = R._st, n = c.length - 1, at = q => ({ ...q, t: c[q.i - 1].time, at: c[q.i].time }), z = R._trades[R._trades.length - 1], t0 = c[n].time;
      return { s, close: c[n].close, t0, n, late: t0 === bar() - S, pos: X.pos && at(X.pos), qty: X.qty, evs: R._evs.map(e => ({ ...e, q: at(e.q) })), rec: z && !X.pos && t0 - z.t < RECENT ? z : null, w: K.wait(X, c, p) } },
    async load(force){
      if(this.busy){ if(force) this.again = true; return } if(!force && this.rows && Date.now() - this.at < 3e4) return; this.busy = true;
      const me = () => JSON.stringify([this.cfg.src, K.fix(this.cfg)]), me0 = me(), same = () => me() === me0, p = this.params(), cur = bar(), good = r => (!r.err || r.why) && !r.late, old = force === 'retry' && this.rows ? new Map(this.rows.filter(good).map(r => [r.s, r])) : new Map(), out = []; this.prog = 'BTC'; this.render();
      try{ const z = await K.gate(p); this.bad = !z; if(!z){ this.at = Date.now(); SU.retry.plan(this, 1, cur); return } this.z = z; this.p = p;
        /* 비트코인 조건이 요즘 한 번도 안 맞았으면 새 타점도, 들고 있는 것도 있을 수 없어요. 목표가 없이 적어 둔 알림이 남아 있으면 그 결과를 찾으려고 받아요 */
        const list = z.on || (LC.sigLog && LC.sigLog.open(id).some(x => !(x.tp > 0))) ? await this.coins() : [], q = list.slice(); let done = 0, lr = 0; if(!list.length) LC.evid.touch(id); this.prog = `0 / ${list.length}`; this.status();
        await Promise.all(Array.from({ length: 5 }, async () => { while(q.length && same()){ const s = q.shift(); let row = old.get(s) || { s, err: true };
          if(!old.has(s)) try{ const c = await LC.scanKl(s, tf, DEEP); if(c.length && c.length <= K.warm) row = { s, err: true, why: `${TFN[tf]} ${K.warm}개 미만` }; else if(c.length) row = await this.calc(s, c, p) }catch(e){}
          out.push(row); done++; this.prog = `${done} / ${list.length}`; if(same() && (!this.rows || this.part)){ this.part = true; const now = Date.now(); if(!this.rows || now - lr > 600 || done === list.length){ lr = now; const M = new Map(out.map(x => [x.s, x])); this.rows = list.map(x => M.get(x)).filter(Boolean); this.render() } } else this.status() } }));
        if(same()){ this.part = false; const M = new Map(out.map(x => [x.s, x])); this.rows = list.map(s => M.get(s)).filter(Boolean); this.at = Date.now(); SU.retry.plan(this, this.rows.filter(r => !good(r)).length + (z.late ? 1 : 0), cur); this.notify() }
      }catch(e){ console.error(e) } finally{ this.busy = false; this.prog = ''; this.render(); if(this.again){ this.again = false; setTimeout(() => this.load(true), 50) } } },
    /* 요즘 타점이 나올 수 없어서 쉬는 중이면 그 까닭 ("지금" 탭의 스캐너 단추도 써요) */
    get resting(){ return this.z && !this.z.on ? K.rest(this.z, this.p) : '' },

    /* ── 알림 ── 새 타점은 새 봉이 열리자마자, 절반 익절과 종료는 닿았거나 정해진 뒤 첫 확인 때 한 번씩. 알림 하나에 모아서 */
    notify(){ const C = this.cfg; if(!C.alert || !this.rows) return; const E = [];
      this.rows.forEach(r => { if(!r.err) r.evs.forEach(e => { const q = e.q, sid = `${r.s}:${e.id}`, isIn = e.a === 'in'; if(this.seen[sid]) return;
        /* 한 봉 늦게 봤어도 아직 손절 · 익절에 닿지 않았으면 알려요. 알린 적 없이 벌써 끝난 타점은 넘어가요 */
        if(isIn ? q.st || q.out : q.i >= r.n - 1 && !this.seen[`${r.s}:in|${q.at}`]) return; if(!isIn && (!C.move || (LC.held && LC.held.on && LC.held.follows(id, r.s, q.d, q.k) && LC.held.has(id, r.s, q.d, q.t)))) return;   /* "내가 든 것"으로 표시한 거래는 거기서 알려요 (바로 그 신호의 거래만) */
        this.seen[sid] = 1; E.push([r.s, e, r]) }) }); if(!E.length) return;
      const W = { in: 0, end: 1, tp: 2 }, L = E.map((x, i) => [x, i]).sort((a, b) => W[a[0][1].a] - W[b[0][1].a] || a[1] - b[1]).map(x => x[0]), I = L.filter(x => x[1].a === 'in'), cnt = a => L.filter(x => x[1].a === a).length, one1 = L.length === 1 || I.length === 1, [s0, e0] = L[0];
      const g = (s, e) => ({ src: id, tf, d: e.q.d, t: e.q.t, k: e.q.k }), ev = one1 && e0.a === 'in' ? LC.evid.line(s0, g(s0, e0)) : '', tg = ([s, e]) => !one1 && e.a === 'in' ? LC.evid.tag(s, g(s, e)) : '';
      const nmOf = (s, e) => `${nm(s)} ${K.look(e.q.k).full.slice(2)}`, short = ([s, e]) => { const q = e.q; return e.a === 'in' ? `${K.look(q.k).mk} ${nmOf(s, e)} ${px(q.e)} (손절 ${px(q.s0)})` : e.a === 'tp' ? `[절반 익절] ${nmOf(s, e)} · 손절을 진입가 ${px(q.e)}로` : `[종료] ${nmOf(s, e)} ${sR(q.out.R)}${hand(q) ? ' · 지금 시장가로 정리' : q.out.why === 'sw' ? ' · 시장가로 정리하고 ★로 갈아타기' : ''}` };
      const wait = I.length ? Math.floor((Date.now() / 1000 - Math.max(...I.map(x => x[1].q.at))) / 60) : 0, when = `${TFN[tf]} 마감${wait < 10 ? '' : ` (${wait < 90 ? wait + '분' : Math.round(wait / 60) + '시간'} 전)`}`, part = [['in', '새 타점'], ['end', '종료'], ['tp', '절반 익절']].map(([k, t]) => [cnt(k), t]).filter(x => x[0]).map(x => `${x[1]} ${x[0]}`).join(' · ');
      /* 하나면 글을 풀어서: 제목 · 진입과 손절 · 나머지는 짧은 줄로 묶어서 */
      const b = e0.msg.split(' · '), bits = e0.a === 'in' ? [`진입 ${b[1]} · ${b[2]}`, ...b.slice(3)] : [b.slice(1, 3).join(' · '), ...b.slice(3)], rest = bits.slice(1).reduce((Q, x) => { const y = Q[Q.length - 1]; y && (y + x).length < 38 ? Q[Q.length - 1] = y + ' · ' + x : Q.push(x); return Q }, []), dr = I.length && I.every(x => x[1].q.d === I[0][1].q.d) ? I[0][1].q.d : 0, full = L.map(x => `${nm(x[0])} ${x[1].msg}${tg(x)}`);
      LC.bigAlert && LC.bigAlert({ tag: `${K.name} 알림`, title: one1 ? `${K.look(e0.q.k).mk} ${nmOf(s0, e0)}${{ in:'', tp:' 절반 익절', end:' 종료' }[e0.a]}` : I.length ? `새 타점 ${I.length}개` : `바뀐 것 ${L.length}개`, sub: one1 ? `${when} · ${bits[0]}` : `${when} · ${part}`, list: [...(one1 ? rest : []), ...(ev ? [ev] : []), ...(one1 ? L.slice(1) : L).map(x => short(x) + tg(x))], full: ev ? [full[0], ev, ...full.slice(1)] : full, ms: 12000,
        ...(one1 ? { sym: s0, sig: g(s0, e0) } : { go: () => this.show() }), ...(dr ? { dir: dr > 0 ? 'up' : 'down', dirText: dr > 0 ? '▲ 롱' : '▼ 숏', tone: dr > 0 ? 'up' : 'down' } : { tone:'pull' }) });
      /* 성적표: 나눠 익절하는 타점은 첫 익절가(h1)도, 기한(mx봉)도 같이 적어요. 추세가 바뀔 때까지 드는 방식은 목표가 없어서 지표가 정리한 결과로 채점해요 */
      if(LC.sigLog) I.forEach(([s, { q }]) => LC.sigLog.add({ src: id, tf, s, d: q.d, e: q.e, sl: q.s0, ...(q.mode === 4 ? {} : { tp: one(q) }), ...(q.mode === 3 ? { h1: q.t1 } : {}), mx: q.max + 1, t: q.t, at: q.at, f: K.look(q.k).nm }));
      /* 휴대폰으로. 밤에는 새 타점과 나머지 소식을 따로 보내요 (아침 글이 새 타점은 지금 상태로 풀어 적게) */
      const isIn = x => x[1].a === 'in', other = L.filter(x => !isIn(x)), send = Q => { const F = Q.filter(isIn), h = g(Q[0][0], Q[0][1]); LC.srv.pushSig([{ sym: Q[0][0], sig: Q.length > 1 ? { ...h, t: 0 } : h, gs: F.map(([s, e]) => ({ s, ...g(s, e) })), text: `${K.name} · ${when}\n${Q.map(x => full[L.indexOf(x)] + (ev && x === L[0] ? '\n' + ev : '')).join('\n')}` }]) };
      if(LC.srv && LC.srv.pushSig) (LC.night.is() && I.length && other.length ? [I, other] : [L]).forEach(send);
      const k = Object.keys(this.seen); if(k.length > 400) k.slice(0, k.length - 400).forEach(x => delete this.seen[x]); store.set(SK + 'Seen', this.seen) },

    status(){ SU.busyBtn(this); const h = this.el && this.el.querySelector('.tb-st'); if(h) h.textContent = SU.stTxt(this) },
    /* 3초마다 지금 가격과 손익만 */
    live(){ const G = new Map((this.rows || []).map(r => [r.s, r])); this.el.querySelectorAll('.tb-feed [data-now]').forEach(e => { const r = G.get(e.closest('[data-s]').dataset.s); if(!r) return; const p = this.px(r), R = e.dataset.now === 'r' && r.pos ? rNow(r.pos, p) : null, t = R == null ? px(p) : '지금 ' + sR(R); if(e.textContent !== t){ e.textContent = t; if(R != null) e.className = R >= 0 ? 'up' : 'down' } }) },
    render(){
      if(!this.el || this.el.hidden) return; const head = this.el.querySelector('.tb-head'), feed = this.el.querySelector('.tb-feed'), C = this.cfg, z = this.z;
      if(!this.rows){ head.innerHTML = `<div class="tb-sum"><b>${K.name}</b> <span class="dim tb-st"></span></div>`; feed.innerHTML = `<div class="empty">${this.busy ? `비트코인부터 확인하는 중이에요…` : this.bad ? '비트코인 봉을 받지 못했어요. 잠시 뒤 다시 받아요.' : '아직 받지 않았어요. 새로고침을 눌러 주세요.'}</div>`; this.status(); return }
      const G = this.rows.filter(r => !r.err), hot = r => r.pos.i === r.n, N = G.filter(r => r.pos && hot(r)), O = G.filter(r => r.pos && !hot(r)).sort((a, b) => b.pos.at - a.pos.at), Z = G.filter(r => r.w && r.w.on).sort(K.ord), Q = G.flatMap(r => r.evs.filter(e => e.a === 'end' && !e.now && hand(e.q)).map(e => ({ r, q: e.q }))), X = G.filter(r => r.rec && !Q.some(x => x.r === r)).sort((a, b) => b.rec.t - a.rec.t), er = this.rows.filter(r => r.err), nx = bar() + S;
      head.innerHTML = `<div class="tb-sum"><b>새 타점 ${N.length} · 보유 ${O.length} · 기다림 ${Z.length}</b> <span class="dim tb-st"></span></div>
        <div class="tb-mk"><span class="${C.alert ? 'up' : 'dim'}">${C.alert ? '🔔 새 타점 알림 켜짐' : '알림 꺼짐'}</span><span class="dim">다음 ${TFN[tf]} 마감 ${kst(nx)}</span></div>${z ? K.head(z, this.p) : ''}${LC.sigHist ? LC.sigHist.line(id) + LC.sigHist.kinds(id) : ''}`;
      const line = (r, k, t, val, sub, it) => `<div class="frow tb ew-r" data-s="${esc(r.s)}"${k ? ` data-k="${k}"` : ''}><span><b>${esc(nm(r.s))}</b></span><span>${t}</span><span class="num">${val}</span><small class="dim tb-2">${sub}${it ? SU.acts(it) : ''}</small></div>`, tag = q => `<b class="tb-t ${q.d > 0 ? 'sig' : 'sgs'}">${esc(K.look(q.k).tag)}</b>`, live = r => `<span data-now="p">${px(this.px(r))}</span>`;
      const tps = q => q.mode === 4 ? '익절은 1시간봉 VWT가 상승으로 바뀔 때' : half(q) ? `익절 ${px(q.t1)} (절반) · ${px(q.t2)} (나머지)` : `익절 ${px(one(q))} (${q.st ? '나머지' : '한 번에 전부'})`, sec = (t, n, tip, body) => n ? `<div class="nw-g" title="${tip}">${t} <span>${n}</span></div>${body}` : '';
      /* 늦게 봤을 때: 아직 손절이나 첫 익절가에 닿지 않았고 정한 시간 안이면 들어가도 돼요. 수량은 지금 가격에서 손절까지로 다시 계산해요 */
      const pos = r => { const q = r.pos, p = this.px(r), R = rNow(q, p), end = q.at + (q.max + 1) * S, now = Date.now() / 1000, ok = !hot(r) && !q.st && now - q.at <= K.late(q.k) && (p - q.s) * q.d > 0 && R < 1, A2 = ok ? IND.ONE_.amount(r.qty.u, { rk: Math.abs(p - q.s), e: p }, this.p, r.s, 'futures') : hot(r) ? r.qty : null;
        return line(r, 'p', tag(q), `<span data-now="r" class="${R >= 0 ? 'up' : 'down'}">지금 ${sR(R)}</span>`, `<span class="ew-l">진입 ${px(q.e)} · <span class="down">손절 ${px(q.s)}${q.st ? ' (진입가)' : ` (${pD(q.s, q.e)})`}</span></span><span class="ew-l up">${tps(q)}</span><span class="ew-l">${hm(q.at)} · ${ago(q.at)} · 지금 ${live(r)}${ok ? ` · <b class="up">들어가도 됨</b> (${A2.t})` : A2 ? ` · ${A2.t}` : ''}</span><span class="ew-l${end - now < Math.max(H, 2 * S) ? ' warn' : ''}">${hm(end)}까지 안 끝나면 시장가로 정리 (${left(end - now)} 남음)</span>${swap(r) ? '<span class="ew-l warn">◆를 들고 있으면 먼저 시장가로 정리하고 갈아타요</span>' : ''}${A2 && A2.w ? `<span class="ew-l warn">${esc(A2.w.replace(/^[\s·]+/, ''))}</span>` : ''}`, this.itemP(r)) };
      const out = ({ r, q }) => line(r, '', tag(q), `<span class="${q.out.R >= 0 ? 'up' : 'down'}">${sR(q.out.R)}</span>`, `<span class="ew-l"><b>지금 시장가로 남은 물량 정리</b> · 지금 ${live(r)}</span><span class="ew-l">${q.out.why === 'tm' ? `기한 ${left(q.max * S)}이 지남` : '1시간봉 VWT가 상승으로 바뀜'}. 걸어 둔 주문은 취소하세요</span>`);
      const rec = r => { const x = r.rec; return line(r, '', `<b class="${x.d > 0 ? 'up' : 'down'}">${esc(K.look(x.nm).tag)}</b>`, `<span class="${x.R >= 0 ? 'up' : 'down'}">${sR(x.R)}로 끝남</span>`, `<span class="ew-l">${hm(x.at)} ${px(x.e)} 진입 · ${hm(x.t)}에 끝남 · 지금 ${live(r)}</span>`) }, wt = r => { const x = K.wrow(r, this.px(r), live(r)); return line(r, 'w', x.tag, x.val, x.sub, this.item(r, 'w')) };
      /* 한꺼번에 여럿이면: 모두 받았다가 다 손절될 때 잃는 돈 */
      const crowd = N.length > 2 ? `<div class="tb-note">한꺼번에 나온 타점은 같이 맞고 같이 틀려요. 지금 ${N.length}개를 모두 받았다가 다 손절되면 계좌의 ${+(N.reduce((a, r) => a + r.qty.u, 0) / +this.p.equity * 100).toFixed(2)}%를 잃어요.</div>` : '';
      const some = Q.length + N.length + O.length + Z.length + X.length, off = G.filter(r => r.w && !r.w.on).length, rest = this.resting;
      feed.innerHTML = (some ? sec('지금 정리할 것', Q.length, '규칙대로라면 방금 끝난 거래. 거래소 주문으로는 끝나지 않아서 직접 시장가로 정리해야 해요', Q.map(out).join('')) + sec('방금 나온 타점', N.length, '방금 마감된 봉에서 나와서 지금 봉의 시가에 들어가는 것', crowd + N.map(pos).join('')) + sec('들고 있는 것 (지금 손절)', O.length, '타점대로 들어갔다면 아직 들고 있는 것. &quot;들어가도 됨&quot;이 없으면 새로 들어가기엔 늦은 자리예요', O.map(pos).join('')) + sec('조건이 맞아 기다리는 코인', Z.length, K.waitTip, Z.map(wt).join('')) + sec('최근 3일 안에 끝난 것', X.length, '손절이나 익절, 기한으로 끝난 타점', X.map(rec).join('')) : rest ? '' : `<div class="empty">${this.busy ? '받는 중이에요…' : '지금은 새 타점도, 들고 있는 것도 없어요.'}</div>`)
        + (rest ? `<div class="tb-note">${rest}</div>` : '') + (off && K.offT ? `<div class="tb-note">${K.offT(off)}</div>` : '') + (er.length && !this.busy ? `<div class="tb-note">받지 못한 코인 ${er.length}개: ${er.map(r => esc(nm(r.s) + (r.why ? ` (${r.why})` : ''))).join(' · ')}</div>` : ''); this.status() }
  };
  Object.defineProperty(P, 'label', { enumerable: true, get(){ return K.label } }); return P };

/* ── 알짜: 15분봉 롱 둘 ── */
const GR = ['', '', 'A · B급', 'C급', 'D급'];
const alz = make({ id:'sc_alz', rail:'알짜', key:'ALZ', tf:'15m', name:'알짜 스캐너', label:'통합 알짜 타점 v1', self: true, warm: A.WARM, look: A.look, late: k => (k < 5 ? 2 : 1) * H, risk: (p, k) => k === 1 ? p.riskA : p.riskN, cfg: { lag:true }, fix: c => ({ useF: c.lag ? 1 : 0 }),
  tip:'알짜 스캐너 (통합 알짜 타점 v1: BTC 급락 뒤 반등 · BTC 급등 따라 사기) · 15분봉',
  chk: [['lag', '◆ 따라 사기도', '◆ BTC 급등 따라 사기도 찾아요. 끄면 ★ 급락 반등만 보고 알려요. 종류별 최근 1년 성적은 표 위에 있어요']],
  /* ★는 BTC 급락 구간에서만, ◆는 5분봉 하나에 크게 오른 15분봉에서만 나오고 길어야 이틀 들고 있어요 */
  async gate(p){ const B = await btcBars('15m', DEEP), F = !B ? null : +p.useF ? await btcBars('5m', (DEEP - A.WARM) * 3) : []; if(!F) return null; const M = A.btcOf(B), Q = A.by15(F), n = B.length - 1, need = +p.grade > 2 ? 1 : 2, on = i => A.gateOf(M.get(B[i].time)) >= need; let was = null, up = null, i0 = n;
    for(let i = n - 1; i > 0 && B[i].time >= B[n].time - RECENT; i--){ if(!was && on(i)) was = B[i].time; const a = Q.get(B[i].time), x = A.full(a) ? Math.max(...a) : 0; if(!up && x >= +p.fx) up = { t: B[i].time, r: x } } while(i0 > 1 && on(i0 - 1)) i0--;
    return { on: !!(was || up), late: B[n].time < Math.floor(Date.now() / 9e5) * 900, m: M.get(B[n - 1].time), g: A.gateOf(M.get(B[n - 1].time)), need, since: i0 < n ? B[i0].time : null, was, up, line: B[n - 96] ? B[n - 96].close * (need > 1 ? .93 : .95) : null, px: B[n].close } },
  seen: S => !!S.m,
  /* 이 코인의 급락 조건은 채웠고 양봉 반전만 남은 것. 앞 봉 RSI가 lim 이하여야 해요 */
  wait: (S, c, p) => { const z = S.z, q = S.pos; return z.can && z.can <= Math.max(2, +p.grade) && !(q && q.k < 5) ? { on: true, d: 1, can: z.can, r1: z.r1, r7: z.r7, r4: z.r4, r15: z.r15, hi: c[c.length - 2].high, lim: z.can === 4 ? 35 : 30 } : null },
  ord: (a, b) => a.w.can - b.w.can || a.w.r15 - b.w.r15, waitTip:'이 코인의 급락 조건은 채웠고, 15분봉이 양봉으로 돌아서기를 기다리는 것',
  wrow: (r, p, now) => { const w = r.w, ok = w.r15 <= w.lim; return { tag: `<span class="tb-t wait">★ ${GR[w.can]} 조건</span>`, val: `<span class="dim">15분 RSI ${n0(w.r15)}</span>`, sub: `<span class="ew-l">${ok ? `이번 15분봉이 <b>${px(w.hi)}</b> 위에서 양봉으로 마감하면 타점` : `15분 RSI가 ${w.lim} 아래로 내려온 뒤 양봉으로 돌아서면 타점`} · 지금 ${now}</span><span class="ew-l">24시간 ${pc(w.r1)} · 7일 ${pc(w.r7)} · 4시간 RSI ${n0(w.r4)}</span>` } },
  head: (z, p) => `<div class="tb-mk" title="★ 급락 반등은 BTC가 24시간에 5% 넘게 빠졌거나 4시간 RSI가 30 이하인 동안에만 나와요 (A · B급은 7%나 RSI 25)"><span class="${z.since ? 'warn' : 'dim'}">★ ${z.since ? `BTC ${z.g > 1 ? '강한 ' : ''}급락 구간 ${ago(z.since)}` : '쉬는 중 (BTC 급락이 아님)'}</span><span class="dim">BTC 24시간 ${pc(z.m.ret)} · 4시간 RSI ${n0(z.m.r4)}</span></div>${+p.useF ? `<div class="tb-mk" title="◆ 따라 사기는 BTC가 5분봉 하나에 ${p.fx}% 넘게 오른 15분봉에서, 아직 못 따라간 코인에만 나와요"><span class="${z.up ? '' : 'dim'}">◆ ${z.up ? `BTC 급등 ${hm(z.up.t)}` : '최근 3일에 BTC 급등 없음'}</span><span class="dim">${z.up ? `5분에 ${pc(z.up.r, 2)}` : `기준 5분에 +${p.fx}%`}</span></div>` : ''}`,
  rest: (z, p) => `지금은 나올 타점이 없어서 쉬는 중이에요. ★는 BTC가 급락한 동안에만 나와요. BTC가 ${px(z.line)}(지금 가격에서 ${pD(z.line, z.px)}) 아래로 내려오거나 4시간 RSI가 ${z.need > 1 ? 25 : 30} 이하가 되면 시작해요.${+p.useF ? ` ◆는 BTC가 5분에 ${p.fx}% 넘게 오른 봉에서만 나와요.` : ''} 지난 3일 동안 그런 때가 없었으니 다른 코인은 받지 않았어요. BTC는 이 창을 열어 두었거나 알림을 켜 두면 15분마다 확인해요.`,
  note: `통합 알짜 타점 v1을 각 코인의 15분봉에 그대로 돌린 결과예요. 둘 다 롱이에요. <b>★ 급락 반등</b>은 BTC가 급락한 구간에서 깊이 빠진 코인의 15분봉이 양봉으로 돌아서며 앞 봉 고가 위로 마감했을 때(A~D급), <b>◆ 따라 사기</b>는 BTC가 5분봉 하나에 1.2% 넘게 올랐는데 이 코인은 그 절반도 못 올랐을 때 나와요. 코인 하나에서는 한 해에 ★ 9번 · ◆ 3번쯤이에요. BTC가 조용하면 나올 수 없어서 이 창도 쉬어요. 최근 1년(2026년 12월 24일까지)에는 열흘에 엿새를 쉬었고, 가장 길게는 52일이었어요.
        <br>타점이 뜨면 새 봉의 시가에 들어가고 손절 · 익절 주문을 걸어요. 기본은 +1R에서 절반을 정리하고 손절을 진입가로 옮긴 뒤 나머지를 +2R에서 정리하는 방식이에요 (A급은 +2R에 한 번에). ★는 24시간, ◆는 48시간 안에 안 끝나면 시장가로 정리해요. ◆를 들고 있는데 ★가 나오면 갈아타요.
        <br><b>늦게 봤으면</b>: 원본에서 아직 손절이나 첫 익절가에 닿지 않은 ★는 2시간 늦게 들어가도 거래당 +0.14~0.18R, ◆는 1시간 늦으면 +0.12~0.14R이 남았어요. 그 안이면 "들어가도 됨"이 붙어요.
        <br><b>수량</b>: 한꺼번에 여러 코인에서 나오고 같이 틀려요. 원본이 코인 19개를 전부 받았을 때 가장 나쁜 날은 36건에 −34R이었어요. 그래서 A급은 계좌의 0.5%, 나머지는 0.1%가 기본이에요. 계좌 크기와 익절 방식은 차트에 켠 알짜 타점의 설정을 따라요. 통합 탭의 투매 반등과는 비슷한 자리라 두 번 들어가지 않게 조심하세요. 과거 성적이라 앞으로도 같다는 보장은 없어요.` });

/* ── VWT: 1시간봉 숏 하나 ── */
const keep = p => Math.max(RECENT, +p.exit === 4 ? V.MAXV * H : 0);
const vws = make({ id:'sc_vws', rail:'VWT', key:'VWS', tf:'1h', name:'VWT 스캐너', label:'통합 VWT 타점 v1', self: false, warm: V.WARM, look: V.look, late: () => 4 * H, risk: p => p.riskN, cfg: {}, fix: () => ({ useS: 1 }), chk: [],
  tip:'VWT 스캐너 (통합 VWT 타점 v1: BTC는 강한데 혼자 약한 코인의 숏) · 1시간봉',
  /* 숏은 BTC의 4시간봉 VWT가 상승일 때만 나오고 이틀("길게"는 열흘)까지 들고 있어요 */
  async gate(p){ const o = V.optOf(p), B = await btcBars('1h', DEEP + V.PRE); if(!B) return null; const G = V.big(B, o.len, o.mult, true), n = B.length - 1, d = G.d[n - 1]; let was = null, i0 = n - 1; for(let i = n - 1; i >= 0 && B[i].time >= B[n].time - keep(p); i--) if(G.d[i] === 1){ was = B[i].time; break } while(i0 > 0 && G.d[i0 - 1] === d) i0--;
    return { on: !!was, late: B[n].time < Math.floor(Date.now() / 36e5) * H, d, hi: G.hi, lo: G.lo, px: B[n].close, was, since: B[i0].time + H } },
  seen: S => S.g4 != null,
  /* 숏 구간(이 코인 4시간봉 하락 · BTC 4시간봉 상승)인데 1시간봉이 아직 상승이면, 아래 밴드 밑으로 마감할 때 타점이 나와요 */
  wait: S => !S.arm || S.pos ? null : S.d1 === 1 ? { on: true, d: -1, lo: S.lo, al: S.lo, alN:'1시간봉 VWT 하락 자리' } : { on: false },
  ord: (a, b) => (a.close - a.w.lo) / a.close - (b.close - b.w.lo) / b.close, waitTip:'BTC는 강한데 이 코인의 4시간봉은 약하고, 1시간봉만 아직 버티는 것. 1시간봉이 꺾이면 숏이에요', offT: n => `4시간봉 조건은 맞지만 1시간봉이 이미 하락인 코인이 ${n}개 있어요. 1시간봉이 상승으로 바뀌었다가 다시 꺾여야 타점이 나와요.`,
  wrow: (r, p, now) => ({ tag:'<span class="tb-t wait">숏 대기</span>', val: `<span class="dim">꺾이는 자리까지 ${pD(r.w.lo, p)}</span>`, sub: `<span class="ew-l">1시간봉이 약 <b>${px(r.w.lo)}</b> 아래로 마감하면 타점 · 지금 ${now}</span>` }),
  head: z => `<div class="tb-mk" title="약한 코인 숏은 BTC의 4시간봉 VWT가 상승일 때만 받아요 (하락일 때의 숏은 이득이 없었어요)"><span class="${z.d > 0 ? 'up' : 'dim'}">BTC 4시간봉 VWT ${z.d > 0 ? '상승 · 숏 받음' : '하락 · 새 타점 쉼'}</span><span class="dim">${ago(z.since)} · ${z.d > 0 ? `${px(z.lo)} 아래로 마감하면 하락` : `${px(z.hi)} 위로 마감하면 상승`} (${pD(z.d > 0 ? z.lo : z.hi, z.px)})</span></div>`,
  rest: z => `지금은 나올 타점이 없어서 쉬는 중이에요. 이 숏은 BTC의 4시간봉 VWT가 상승일 때만 받는데 ${ago(z.since)} 하락이에요. BTC 4시간봉이 ${px(z.hi)}(지금 가격에서 ${pD(z.hi, z.px)}) 위로 마감하면 다시 시작해요. 그때까지 다른 코인은 받지 않아요. BTC는 이 창을 열어 두었거나 알림을 켜 두면 한 시간마다 확인해요.`,
  note: `통합 VWT 타점 v1을 각 코인의 1시간봉에 그대로 돌린 결과예요. <b>▼ 약한 코인 숏</b> 하나예요: BTC의 4시간봉 VWT는 상승인데 이 코인의 4시간봉 VWT는 하락이고, 이 코인의 1시간봉 VWT가 상승에서 하락으로 바뀌는 봉이 마감되면 새 봉의 시가에 숏으로 들어가요. 손절은 ATR의 2배, 48시간 안에 안 끝나면 시장가로 정리해요. 코인 하나에서는 한 해에 6번쯤이에요. BTC가 약하면 나올 수 없어서 이 창도 쉬어요. 최근 1년(2026년 12월 24일까지)에는 절반쯤 쉬었고, 가장 길게는 58일이었어요.
        <br>기본 익절은 +1R에서 절반을 정리하고 손절을 진입가로 옮긴 뒤 나머지를 +2R에서 정리하는 "나눠서"예요. 익절 방식 · 계좌 크기 · VWT 기간은 차트에 켠 VWT 타점의 설정을 따라요. "길게"를 고르면 1시간봉 VWT가 다시 상승으로 바뀔 때까지(길어야 10일) 들고 있어요.
        <br><b>늦게 봤으면</b>: 원본에서 1~4시간 늦게 들어가도 결과가 비슷했어요. 4시간 안이고 손절이나 첫 익절가에 닿지 않았으면 "들어가도 됨"이 붙어요.
        <br>원본 백테스트(2020년 1월 ~ 2026년 11월, 수수료 뒤, "나눠서"): 주요 코인 18개 751건 승률 57%에 거래당 +0.12R. 이득이 작고 100가지쯤을 재 보고 고른 타점이라, 실전은 이보다 낮게 보세요. 주요 코인을 전부 받았을 때 가장 나쁜 날은 8건에 −6.3R, 가장 긴 연속 손실은 10번이었어요. 과거 성적이라 앞으로도 같다는 보장은 없어요.` });

LC.sigScan.alz = alz; LC.sigScan.vws = vws; SU.tabs.splice(SU.tabs.indexOf(LC.sigScan.u4) + 1, 0, alz, vws);
})();
