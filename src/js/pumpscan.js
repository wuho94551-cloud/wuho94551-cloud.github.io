/* 오른쪽 창 "내 지표 스캐너"의 "급등" 탭: 바이낸스 선물의 알트 전체에서 두 가지를 찾아요.
     급등 뒤 반등 숏 v1(1시간봉, js/ind18.js)  크게 오른 코인만 골라 지표를 그대로 돌려서, 방금 나온 숏 · 들고 있는 것 · 반등을 기다리는 코인 · 끝난 것을 보여 줘요
     급등 후보 점수 v1(일봉, js/ind19.js)      알트를 모두 점수순으로 줄 세워요. 지켜볼 코인을 고르는 점수이지 매수 신호가 아니에요
   요청을 아끼는 법:
     점수는 어제까지의 일봉으로 재서 하루에 한 번(오전 9시) 바뀌어요. 그래서 일봉은 코인마다 하루에 한 번만 받고, 결과(D)만 브라우저 저장소에 남겨요.
       처음에는 상장 나이를 알려고 998일까지 받고, 다음 날부터는 점수에 필요한 240일만 받아요 (나이는 적어 둔 봉의 번호로 이어서 세요)
     반등 숏은 기준(+150%)만큼 오른 적이 있어야 나와요. 일봉의 고가와 그 앞의 저가로 먼저 걸러서, 그만큼 오른 코인만 1시간봉을 받아요 (cand).
       상장한 지 240일이 안 된 코인은 지표가 숏을 내지 않으니 받지 않고 이름만 적어요 (young) */
(() => {
const { esc, store } = LC, SU = LC.scanUi, IND = LC.IND, S1 = IND.PSC_, px = x => LC.fmtPx(x), nm = s => s.replace(/^1000/, '').replace(/USDT$/, '');
const H = 3600, DAY = 86400, DEEP = 1500, KEY = 'pmpDay', SHORT = 240, LONG = 499, PAGE = 50, MORE = 3, RECENT = 7 * DAY, YOUNG = 240;   /* SHORT = 점수에 필요한 날(180일 고점 + 앞뒤 여유), LONG = 요청 무게가 2인 가장 긴 길이, YOUNG = 원본이 확인하지 못한 새 상장 코인 */
const HI_D = 31, LO_D = 64;   /* 거를 때 보는 날: 1시간봉 1,500개는 63일이고, 꼭대기가 31일보다 오래됐으면 그 급등은 끝난 지 이레가 넘었어요 (꼭대기 뒤 14일 + 보유 7일 + 끝난 것 7일) */
const fin = x => x != null && isFinite(x), sR = r => (r >= 0 ? '+' : '−') + Math.abs(r).toFixed(1) + 'R', pc = (x, d = 0) => fin(x) ? (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(d) + '%' : '-', pD = (a, b) => pc((a / b - 1) * 100, 1);
const kst = (t, o) => new Date(t * 1000).toLocaleString('ko-KR', { timeZone:'Asia/Seoul', hour:'2-digit', minute:'2-digit', hour12:false, ...o }), hm = t => kst(t, { month:'numeric', day:'numeric' });
const today = () => Math.floor((Date.now() / 1000 - 20) / DAY), hour = () => Math.floor(Date.now() / 1000 / H) * H;
const pull = async (s, n, end) => (await LC.getJSON(`${LC.EP.futures.rest}/klines?symbol=${s}&interval=1d&limit=${n}${end ? '&endTime=' + end : ''}`)).map(x => ({ time: x[0] / 1000, open: +x[1], high: +x[2], low: +x[3], close: +x[4], volume: +x[5] }));

/* 한 코인의 일봉. o = 적어 둔 것(kt 봉의 번호가 ki). 돌려주는 것 { R 일봉, base 그 앞에 더 있었던 일봉 수 } */
const daily = async (s, o) => { if(o && o.kt){ const R = await pull(s, SHORT); if(R.length < SHORT) return { R, base: 0 }; const i = R.findIndex(b => b.time === o.kt); if(i >= 0 && o.ki >= i) return { R, base: o.ki - i } }
  const R = await pull(s, LONG); return { R: R.length < LONG ? R : [...await pull(s, LONG, R[0].time * 1000 - 1), ...R], base: 0 } };
/* 일봉에서 남길 것. s 오늘 점수 · s1 어제 점수 · a 상장 나이 · m 이미 튀었는지 · f 재료에서 화면에 쓸 것 [고점 대비, 20일 폭, 30일 등락] · up 최근 가장 크게 오른 배수 · lo 그사이 가장 낮은 값 */
const digest = (R, B, base, d) => { const at = S1.scorer(R, B, base), r = at(d), n = R.length, lo = k => { let m = Infinity; for(let i = Math.max(0, k - LO_D); i <= k; i++) m = Math.min(m, R[i].low); return m }; let up = 0; for(let k = Math.max(0, n - HI_D - 1); k < n; k++) up = Math.max(up, R[k].high / lo(k));
  return { d, s: r.s, s1: at(d - 1).s, a: r.age, m: r.moved, f: r.f ? [r.f[1], r.f[2], Math.exp(r.f[6]) - 1] : null, up, lo: n ? lo(n - 1) : NaN, kt: n ? R[n - 1].time : 0, ki: base + n - 1 } };

const P = {
  id:'sc_pmp', rail:'급등', tf_:'1h', tip:'알트 전체를 급등 후보 점수순으로 보고, 급등 뒤 반등 숏도 같이 찾아요', cfg: { alert:false, move:true, hi:false, view:'all', ...store.get('sc_sc_pmp', {}) },
  rows: null, young: [], D: null, at: 0, busy: false, prog: '', shown: PAGE, openW: false, seen: store.get('sc_sc_pmpSeen', {}), list: [], hiDay: store.get('sc_sc_pmpHi', 0),
  save(){ store.set('sc_sc_pmp', this.cfg) }, def(){ return { label:'급등 후보 · 반등 숏' } }, info(){ return { name:'급등 뒤 반등 숏', label:'급등 뒤 반등 숏 v1', tf:'1h' } },
  /* 차트에 그 지표를 켜 두었으면 그 설정, 아니면 기본값 */
  params(key){ const v = this.app && this.app.v, i = v && v.inds.find(x => x.key === key && !x._tmp); return { ...IND.DEFS[key].params, ...(i ? i.params : {}), useAl:0 } },
  get th(){ const p = this.params('PSC'), t = +p.th; return p.th !== '' && fin(t) ? Math.max(5, t) : IND.DEFS.PSC.params.th },
  mount(el, app){ this.el = el; this.app = app; const C = this.cfg, chk = (k, t, tip) => `<label class="chk" title="${tip}"><input type="checkbox" data-c="${k}" ${C[k] ? 'checked' : ''}>${t}</label>`;
    el.innerHTML = `<div class="flow-ctl tb-ctl">${chk('alert', '새 숏 알림', '사이트가 열려 있는 동안 1시간봉이 마감될 때마다 확인해서, 새 반등 숏을 바로 알려요. 신호는 그 한 시간 동안만 유효해요. 대형 코인은 알리지 않아요')}${chk('move', '익절 · 종료도', '알린 숏의 절반 익절(손절을 진입가로 옮길 때)과 끝난 것도 알려요')}${chk('hi', '점수 알림', '매일 오전 9시에 점수가 새로 높아진 조용한 코인을 한 번에 알려요. 매수 신호가 아니에요')}
        <button class="hb nw-re" data-a="reload" data-ic title="지금 다시 받기" aria-label="새로고침">↻</button></div><div class="tb-head"></div><div class="feed tb-feed"></div><details class="tb-foot muted"><summary>이 표 읽는 법</summary>${NOTE}</details>`;
    el.querySelector('.tb-ctl').onclick = e => { if(e.target.closest('[data-a=reload]')){ if(this.busy) SU.busyMsg(this); this.load(true) } };
    el.querySelector('.tb-ctl').onchange = e => { const k = e.target.dataset.c; if(!k) return; C[k] = e.target.checked; this.save(); if(k === 'move') return; this.render(); if(!C[k]) return; if(k === 'hi') this.setHi(today());   /* 켠 날의 것은 이미 표에 보여요 */
      LC.toast && LC.toast(k === 'hi' ? '점수 알림을 켰어요. 사이트가 열려 있으면 매일 오전 9시에 새로 높아진 코인을 알려요' : '반등 숏 알림을 켰어요. 사이트가 열려 있는 동안 1시간봉이 마감될 때마다 확인해요', 'ok'); if(window.Notification && Notification.permission === 'default') try{ Notification.requestPermission() }catch(_){} this.load(false) };
    el.querySelector('.tb-feed').onclick = e => { const v = e.target.closest('[data-v]'), a = e.target.closest('[data-a]'), r = e.target.closest('[data-s]'); if(v){ C.view = v.dataset.v; this.shown = PAGE; this.save(); return this.render() }
      if(a && a.dataset.a === 'more'){ this.shown += PAGE; return this.render() } if(a && a.dataset.a === 'wait'){ this.openW = !this.openW; return this.render() } if(!r) return; const row = (this.rows || []).find(x => x.s === r.dataset.s);
      if(a){ e.stopPropagation(); return SU.act(this.app, a.dataset.a, this.item(row, r.dataset.k), this.info()) } if(r.dataset.k === 'z') return this.app.openSig({ s: r.dataset.s, tf:'1d', ind:'PSC' }); this.app.openSig({ s: r.dataset.s, src: this.id, tf:'1h', d: -1, t: r.dataset.k === 'p' && row && row.pos ? row.pos.t : 0 }) };
    setInterval(() => { const see = this.vis(), on = see || C.alert || C.hi; if(on && this.due()) this.load(false); else if(on && SU.retry.due(this)) this.load('retry'); else if(see && !document.hidden) this.status() }, 30000); setInterval(() => { if(this.vis() && !document.hidden) this.live() }, 3000);
    if(C.alert || C.hi) setTimeout(() => this.load(false), 55000 + Math.random() * 15000) },
  vis(){ const W = this.W || (this.W = LC.panels.find(x => x.id === 'mysc')); return !!(this.el && !this.el.hidden && W.el && !W.el.hidden && !this.app.asideHidden) },
  onShow(on){ if(on){ this.render(); if(!this.at || this.due()) this.load(false) } }, show(){ LC.panels.find(x => x.id === 'mysc').open(this.id) },
  /* 확인할 차례: 1시간봉이 새로 마감됐을 때 (20초 뒤). 점수 알림만 켰으면 날이 바뀌었을 때만 */
  due(){ const s = this.vis() || this.cfg.alert ? H : DAY, k = t => Math.floor((t / 1000 - 20) / s); return !!this.at && k(Date.now()) > k(this.at) },
  tk(s){ const T = this.app && this.app.tickers && this.app.tickers.futures; return T && T[s] }, px(r){ const t = this.tk(r.s); return t && +t.c > 0 ? +t.c : r.close },
  setHi(d){ this.hiDay = d; store.set('sc_sc_pmpHi', d) },

  /* ── 신호 하나를 공통 모양으로 (🔔 · 📒) ── */
  item(r, k){ if(!r || r.err) return null; const q = r.pos, g = r.g; if(k === 'p' && q){ const two = fin(q.t2); return { s: r.s, d: -1, tf:'1h', k: q.i === r.n ? 'new' : 'hold', t: q.t, at: q.t, age: r.n - q.i, px: q.e, e: q.e, sl: q.s, tp: two && q.took ? q.t2 : q.t1, tpN: two && !q.took ? '익절1 (절반)' : '익절(전부)', rk: q.rk, close: r.close, memo: `급등 뒤 반등 숏 v1 · 1시간봉 (진입 ${px(q.e)}, 손절 ${px(q.s)})` } }
    return k === 'w' && g ? { s: r.s, d: -1, tf:'1h', k:'pend', t: r.t0, at: r.t0, age: 0, e: g.vw, sl: NaN, tp: NaN, close: r.close, al: [[g.vw, '꼭대기 VWAP', '급등 뒤 반등 숏: 꼭대기 VWAP에 닿음']] } : null },

  /* ── 점수 ── */
  async restore(){ if(this.D) return; let k = null; try{ k = await LC.idb.get(KEY) }catch(e){} if(!this.D) this.D = k && k.v === 1 && k.by ? k : { v: 1, by: {} } },
  keep(){ try{ LC.idb.set(KEY, this.D).catch(() => {}) }catch(e){} },
  /* 오늘 점수를 아직 안 낸 코인만. 다른 창이 쓸 몫을 남기고 천천히 받아요 */
  async scores(d){ const by = this.D.by, q = this.list.filter(s => !by[s] || by[s].d !== d), all = this.list.length; if(!q.length) return 0; let miss = q.length, n = 0, lr = Date.now(); const B = await pull('BTCUSDT', LONG); if(!B.length || B[B.length - 1].time < (d - 1) * DAY) return miss;
    await Promise.all(Array.from({ length: 5 }, async () => { while(q.length && !LC.netCool()){ const s = q.shift(); while(LC.netUsed() > 1000 && !LC.netCool()) await new Promise(r => setTimeout(r, 700));
      try{ const { R, base } = await daily(s, by[s]); if(R.length){ by[s] = digest(R, B, base, d); miss-- } }catch(e){} await SU.tick(); this.prog = `점수 ${all - q.length} / ${all}`; if(++n % 100 === 0) this.keep(); if(Date.now() - lr > 1500){ lr = Date.now(); this.render() } else this.status() } }));
    const live = new Set(this.list); Object.keys(by).forEach(s => { if(!live.has(s) && by[s].d < d - 30) delete by[s] }); this.keep(); return miss },

  /* ── 반등 숏 ── 기준만큼 오른 적이 있는 코인. T = 코인 → [24시간 고가, 저가] (일봉을 받은 뒤에 급락했다가 튀거나 오른 것). 놓치지 않으려고 넉넉하게 걸러요 */
  cand(p, T){ const o = IND.PBS_.optOf(p), need = 1 + o.pump, by = this.D.by, L = this.list.filter(s => { const o = by[s], [h, l] = T.get(s) || [0, Infinity]; return o && Math.max(o.up, h / Math.min(o.lo, l)) >= need - 1e-9 }), kid = s => by[s].a + 1 < o.age; this.young = L.filter(kid); return L.filter(s => !kid(s)) },
  /* 한 코인: 지표를 그대로 계산해서 보여 줄 것만 꺼내요 */
  async calc(s, c, p){ const D = IND.DEFS.PBS, v = { market:'futures', sym: s, tf:'1h', prec: LC.autoPrec(c[c.length - 1].close), candles: c }; let R = D.calc(c, p, {}, v); for(let g = 0; g < 6 && R._st.wait; g++){ await IND.histPending(); R = D.calc(c, p, {}, v) } await SU.tick(); if(R._st.wait || LC.netCool()) return { s, err: true };
    const X = R._st.X, n = c.length - 1, t0 = c[n].time, o = IND.PBS_.optOf(p), g = X.g, z = X.done.filter(q => q.out.ev !== 5).pop();
    return { s, n, t0, close: c[n].close, late: t0 < hour(), big: R._st.big, pos: X.pos, evs: X.evs.filter(e => e.now ? e.i === n : e.i === n - 1), rec: z && !X.pos && t0 - c[z.out.i].time < RECENT ? { ...z, end: c[z.out.i].time + H } : null,
      g: g && !g.used && !X.pos && g.P / g.L0 - 1 >= o.pump ? { vw: g.vw, up: g.P / g.L0 - 1, pk: c[g.pk].time, below: g.below, need: o.belowN } : null } },
  async shorts(L, p, M, cur){ const q = L.filter(s => !M.has(s) || M.get(s).t0 < cur || M.get(s).err), all = q.length; await Promise.all(Array.from({ length: 5 }, async () => { while(q.length && !LC.netCool()){ const s = q.shift(); let row = { s, err: true }; try{ const c = await LC.scanKl(s, '1h', DEEP); if(c.length > 1) row = await this.calc(s, c, p) }catch(e){} M.set(s, row); this.prog = `반등 숏 ${all - q.length} / ${all}`; this.status() } })) },

  async load(force){
    if(this.busy){ if(force === true) this.again = true; return } if(!force && this.at && Date.now() - this.at < 3e4) return; this.busy = true; this.prog = ''; this.render(); const cur = hour(), d = today(), p = this.params('PBS'), key = JSON.stringify(p);
    try{ await this.restore(); const info = this.app.info; if(!info.futures) await this.app.loadInfo('futures');
      const T24 = await LC.getJSON(`${LC.EP.futures.rest}/ticker/24hr`), I = info.futures || {}, ok = T24.filter(x => /USDT$/.test(x.symbol) && x.symbol !== 'BTCUSDT' && +x.quoteVolume > 0 && (!x.closeTime || Date.now() - x.closeTime < 36e5) && I[x.symbol] && I[x.symbol].ut === 'COIN');   /* 주식 · 원자재 · 지수는 빼요 */
      if(!ok.length){ this.bad = true; SU.retry.plan(this, 1, cur); return } this.bad = false; this.list = ok.map(x => x.symbol); const T = new Map(ok.map(x => [x.symbol, [+x.highPrice, +x.lowPrice || Infinity]]));
      const M = this.key === key && this.rows ? new Map(this.rows.map(r => [r.s, r])) : new Map(), put = () => { const L = this.cand(p, T); this.rows = L.map(s => M.get(s)).filter(Boolean); this.key = key; return L };
      /* 숏 신호는 그 한 시간만 유효해서, 어제까지 아는 코인부터 먼저 확인하고 알려요. 점수는 그다음에 */
      if(Object.keys(this.D.by).length){ await this.shorts(this.cand(p, T), p, M, cur); put(); this.notify(); this.render() }
      const miss = await this.scores(d); await this.shorts(this.cand(p, T), p, M, cur); const L = put(), er = L.length - this.rows.length + this.rows.filter(r => r.err || r.late).length;
      this.at = Date.now(); SU.retry.plan(this, miss + er, cur); this.notify(); if(!miss) this.sayHi(d)
    }catch(e){ console.error(e); this.bad = !this.rows; SU.retry.plan(this, 1, cur) } finally{ this.busy = false; this.prog = ''; this.render(); if(this.again){ this.again = false; setTimeout(() => this.load(true), 50) } } },

  /* ── 알림 ── 새 숏은 봉이 열리자마자, 절반 익절과 종료는 알린 숏만. 한 번씩, 알림 하나에 모아서 */
  notify(){ if(!this.cfg.alert || !this.rows) return; const E = []; this.rows.forEach(r => { if(r.err || r.big) return; r.evs.forEach(e => { const q = e.q, id = `${r.s}:${e.a}|${q.t}`; if(this.seen[id]) return; if(e.a === 'in' ? r.t0 < hour() : !this.cfg.move || !this.seen[`${r.s}:in|${q.t}`]) return; this.seen[id] = 1; E.push({ r, e, q }) }) }); if(!E.length) return;
    const I = E.filter(x => x.e.a === 'in'), L = [...I, ...E.filter(x => x.e.a !== 'in')], one = L.length === 1, x0 = L[0], sig = x => ({ src: this.id, tf:'1h', d: -1, t: x.q.t }), tp = q => fin(q.t2) ? `익절 ${px(q.t1)} (절반) · ${px(q.t2)} (나머지)` : `익절 ${px(q.t1)} (전부)`;
    const say = ({ r, e, q }) => e.a === 'in' ? `${nm(r.s)} 반등 숏 진입 ${px(q.e)} · 손절 ${px(q.s0)} · ${tp(q)}` : e.a === 'tp' ? `${nm(r.s)} 절반 익절 ${px(q.t1)} · 남은 절반의 손절을 진입가 ${px(q.e)}로` : `${nm(r.s)} 종료 ${sR(q.out.R)} (${WHY[q.out.ev]})`, until = `${kst(x0.q.t + H)}까지만 유효해요. 늦게 봤으면 건너뛰세요`, full = [...L.map(say), ...(I.length ? [until] : [])];
    LC.bigAlert && LC.bigAlert({ tag:'반등 숏 알림', title: one ? `${nm(x0.r.s)} 급등 뒤 반등 숏${{ in:'', tp:' 절반 익절', end:' 종료' }[x0.e.a]}` : I.length ? `새 반등 숏 ${I.length}개` : `반등 숏 소식 ${L.length}개`, sub: one && I.length ? `1시간봉 마감 · 진입 ${px(x0.q.e)} · 손절 ${px(x0.q.s0)}` : one ? `1시간봉 마감 · ${say(x0).slice(nm(x0.r.s).length + 1)}` : '1시간봉 마감', list: one ? (I.length ? [tp(x0.q), until] : []) : full, full, ms: 15000, dir:'down', dirText:'▼ 숏', tone: I.length ? 'down' : 'alert', ...(one ? { sym: x0.r.s, sig: sig(x0) } : { go: () => this.show() }) });
    if(LC.sigLog) I.forEach(({ r, q }) => LC.sigLog.add({ src: this.id, tf:'1h', s: r.s, d: -1, e: q.e, sl: q.s0, tp: fin(q.t2) ? q.t2 : q.t1, ...(fin(q.t2) ? { h1: q.t1 } : {}), mx: 168, t: q.t, at: q.t }));
    if(LC.srv && LC.srv.pushSig) LC.srv.pushSig([{ sym: x0.r.s, sig: one ? sig(x0) : { ...sig(x0), t: 0 }, gs: I.map(x => ({ s: x.r.s, ...sig(x) })), text: `반등 숏 · 1시간봉 마감\n${full.join('\n')}` }]);
    const k = Object.keys(this.seen); if(k.length > 300) k.slice(0, k.length - 300).forEach(x => delete this.seen[x]); store.set('sc_sc_pmpSeen', this.seen) },
  /* 오전 9시: 점수가 새로 높아진 조용한 코인 */
  sayHi(d){ if(!this.cfg.hi || this.hiDay >= d) return; this.setHi(d); const N = this.rank().filter(x => x.nw && !x.m); if(!N.length) return;
    const T = N.map(x => `${nm(x.sym)} ${x.s.toFixed(0)}점`), note = '지켜볼 코인이에요. 매수 신호가 아니에요'; LC.bigAlert && LC.bigAlert({ tag:'급등 후보 알림', title: `점수가 새로 높아진 조용한 코인 ${N.length}개`, sub: note, list: [T.slice(0, 12).join(' · ') + (N.length > 12 ? ` 외 ${N.length - 12}개` : '')], tone:'alert', ms: 12000, go: () => this.show() });
    if(LC.srv && LC.srv.pushSig) LC.srv.pushSig([{ sym: N[0].sym, pn: this.id, text: `점수가 새로 높아진 조용한 코인 ${N.length}개\n${T.slice(0, 30).join(' · ')}\n${note}` }]) },
  /* 점수순. 오늘 것을 아직 못 받은 코인은 어제 점수로 두고 old로 표시해요 */
  rank(){ const by = this.D ? this.D.by : {}, th = this.th, d = today(); return this.list.map(s => by[s] && { sym: s, ...by[s] }).filter(x => x && fin(x.s) && x.d >= d - 1).map(x => ({ ...x, hi: x.s >= th, nw: x.s >= th && !(x.s1 >= th), old: x.d !== d })).sort((a, b) => b.s - a.s || (a.sym < b.sym ? -1 : 1)) },

  status(){ SU.busyBtn(this); const h = this.el && this.el.querySelector('.tb-st'); if(h) h.textContent = SU.stTxt(this) },
  rNow: (q, p) => (q.took ? .5 * (q.e - q.t1) / q.rk : 0) + (q.took ? .5 : 1) * (q.e - p) / q.rk,
  /* 3초마다 지금 가격과 손익만 */
  live(){ const G = new Map((this.rows || []).map(r => [r.s, r])); this.el.querySelectorAll('.tb-feed [data-now]').forEach(e => { const s = e.closest('[data-s]').dataset.s, r = G.get(s) || { s }, p = this.px(r); if(!fin(p)) return; const R = e.dataset.now === 'r' && r.pos ? this.rNow(r.pos, p) : null, t = R == null ? px(p) : '지금 ' + sR(R); if(e.textContent !== t){ e.textContent = t; if(R != null) e.className = R >= 0 ? 'up' : 'down' } }) },
  render(){ if(!this.el || this.el.hidden) return; const head = this.el.querySelector('.tb-head'), feed = this.el.querySelector('.tb-feed'), C = this.cfg, Z = this.rank(), G = (this.rows || []).filter(r => !r.err), er = (this.rows || []).filter(r => r.err);
    if(!Z.length && !this.rows){ head.innerHTML = '<div class="tb-sum"><b>급등 후보 · 반등 숏</b> <span class="dim tb-st"></span></div>'; feed.innerHTML = `<div class="empty">${this.busy ? '알트의 일봉을 받는 중이에요. 처음 한 번은 3분쯤 걸리고, 다음부터는 빨라요.' : this.bad ? '코인 목록을 받지 못했어요. 잠시 뒤 다시 받아요.' : '아직 받지 않았어요. 새로고침을 눌러 주세요.'}</div>`; return this.status() }
    const now = this.rows ? G.filter(r => r.pos && r.pos.i === r.n) : [], hold = G.filter(r => r.pos && r.pos.i !== r.n).sort((a, b) => b.pos.t - a.pos.t), W = G.filter(r => r.g), yg = this.young, X = G.filter(r => r.rec).sort((a, b) => b.rec.end - a.rec.end);
    const ready = r => r.g.below >= r.g.need, gap = r => r.g.vw / this.px(r) - 1; W.sort((a, b) => ready(b) - ready(a) || (ready(a) ? gap(a) - gap(b) : b.g.below - a.g.below || b.g.up - a.g.up));
    const qh = Z.filter(x => x.hi && !x.m).length, mh = Z.filter(x => x.hi && x.m).length;
    head.innerHTML = `<div class="tb-sum"><b>새 숏 ${now.length} · 보유 ${hold.length} · 반등 기다림 ${W.filter(ready).length}</b> <span class="dim tb-st"></span></div>
      <div class="tb-mk"><span class="${C.alert || C.hi ? 'up' : 'dim'}">${C.alert || C.hi ? `🔔 ${[C.alert && '새 숏', C.hi && '점수'].filter(Boolean).join(' · ')} 알림 켜짐` : '알림 꺼짐'}</span><span class="dim">다음 1시간봉 마감 ${kst(hour() + H)}</span></div>
      <div class="tb-mk"><span>점수 높음: <b class="pm-c q">조용한 ${qh}</b> · <b class="pm-c m">이미 튄 ${mh}</b></span><span class="dim">알트 ${Z.length}개 · 매일 오전 9시에 바뀜</span></div>`;
    const sec = (t, n, tip, body) => n ? `<div class="nw-g" title="${tip}">${t} <span>${n}</span></div>${body}` : '', big = r => r.big ? ' <span class="dim">참고만</span>' : '', nowP = s => `<span data-now="p">${px(this.px(s))}</span>`, tag = '<b class="tb-t sgs">▼ 반등 숏</b>';
    const line = (s, k, t, val, sub) => `<div class="frow tb ew-r${k === 'z' ? ' pm-z' : ''}" data-s="${esc(s)}" data-k="${k}"><span><b>${esc(nm(s))}</b></span><span>${t}</span><span class="num">${val}</span><small class="dim tb-2">${sub}</small></div>`;
    const pos = r => { const q = r.pos, R = this.rNow(q, this.px(r)), hot = q.i === r.n; return line(r.s, 'p', tag + big(r), `<span data-now="r" class="${R >= 0 ? 'up' : 'down'}">지금 ${sR(R)}</span>`, `<span class="ew-l">진입 ${px(q.e)} · <span class="down">손절 ${px(q.s)}${q.took ? ' (진입가)' : ` (${pD(q.s, q.e)})`}</span></span><span class="ew-l up">${!fin(q.t2) ? `익절 ${px(q.t1)} (전부)` : q.took ? `익절 ${px(q.t2)} (나머지)` : `익절 ${px(q.t1)} (절반) · ${px(q.t2)} (나머지)`}</span><span class="ew-l">${hm(q.t)} · 급등 ${pc(q.up * 100)} · 지금 ${nowP(r)}</span><span class="ew-l${hot ? ' warn' : ''}">${hot ? `${kst(q.t + H)}까지만 유효 · 늦게 봤으면 건너뛰기` : `새로 들어가기엔 늦은 자리 · ${hm(q.t + 168 * H)}에 기한 끝`}</span>${SU.acts(this.item(r, 'p'))}`) };
    const wt = r => { const g = r.g, on = ready(r); return line(r.s, 'w', `<span class="tb-t wait">${on ? '반등 기다림' : '꺾이는지 보는 중'}</span>${big(r)}`, `<span class="dim">급등 ${pc(g.up * 100)}</span>`, `<span class="ew-l">${on ? `<b>${px(g.vw)}</b>(${pD(g.vw, this.px(r))})에 닿고 그 아래 음봉으로 마감하면 숏` : `꼭대기 VWAP ${px(g.vw)} 아래에서 ${g.below}시간째 · ${g.need}시간을 채우면 반등을 기다려요`}</span><span class="ew-l">꼭대기 ${hm(g.pk)} · 지금 ${nowP(r)}</span>${on ? SU.acts(this.item(r, 'w')) : ''}`) };
    const rec = r => { const q = r.rec; return line(r.s, 'e', tag + big(r), `<span class="${q.out.R >= 0 ? 'up' : 'down'}">${sR(q.out.R)}로 끝남</span>`, `<span class="ew-l">${hm(q.t)} ${px(q.e)} 진입 · ${hm(q.end)}에 끝남 (${WHY[q.out.ev]}) · 지금 ${nowP(r)}</span>`) };
    const score = (x, i) => { const t = this.tk(x.sym), f = x.f || []; return line(x.sym, 'z', `${x.hi ? `<b class="tb-t pm-t ${x.m ? 'm' : 'q'}">${x.m ? '높음 · 이미 튐' : '높음 · 조용함'}</b>` : `<span class="dim">${x.m ? '이미 튐' : '조용함'}</span>`}${x.nw ? ' <i class="ew-n">새로</i>' : ''}`, `<b>${x.s.toFixed(1)}</b><span class="dim">점 · ${i + 1}위</span>`, `<span class="ew-l">고점에서 ${pc(f[0] * 100)} · 20일 폭 ${fin(f[1]) ? (f[1] * 100).toFixed(0) + '%' : '-'} · 30일 ${pc(f[2] * 100)}</span><span class="ew-l">상장 ${x.a >= S1.BACK ? S1.BACK + '일 넘음' : x.a + '일째'}${x.hi && !x.m && x.a < YOUNG ? ' <span class="warn">(새 상장이라 확인 안 된 점수)</span>' : ''}${t && +t.c > 0 ? ` · 지금 ${nowP({ s: x.sym })}` : ''}${x.old ? ' · 어제 점수' : ''}</span>`) };
    const V = C.view === 'q' ? Z.filter(x => !x.m) : C.view === 'm' ? Z.filter(x => x.m) : Z, none = this.list.length - Z.length, some = now.length + hold.length + W.length + X.length, WL = this.openW ? W : W.slice(0, MORE);
    feed.innerHTML = `<div class="nw-g pm-h"><b>급등 뒤 반등 숏</b> <span>1시간봉</span></div>` + (some ? sec('방금 나온 숏', now.length, '방금 마감된 봉에서 나와서 지금 봉의 시가에 들어가는 것', now.map(pos).join('')) + sec('들고 있는 것', hold.length, '신호대로 들어갔다면 아직 들고 있는 것', hold.map(pos).join('')) + sec('기다리는 코인', W.length, '크게 올랐고 아직 숏이 나오지 않은 코인. 급등 하나에 한 번만 나와요', WL.map(wt).join('') + (W.length > MORE ? `<button class="tb-fold" data-a="wait" aria-expanded="${this.openW}"><b>${this.openW ? '▴ 접기' : `▾ ${W.length - MORE}개 더 보기`}</b></button>` : '')) + sec('이레 안에 끝난 것', X.length, '손절이나 익절, 기한으로 끝난 숏', X.map(rec).join('')) : `<div class="tb-note">${this.rows && !this.busy ? '지금은 새 숏도, 기다리는 코인도 없어요.' : '크게 오른 코인의 1시간봉을 확인하는 중이에요…'}</div>`)
      + (yg.length ? `<div class="tb-note">최근 크게 올랐지만 상장한 지 얼마 안 돼서 숏을 내지 않는 코인 ${yg.length}개: ${yg.map(s => esc(nm(s))).join(' · ')}</div>` : '') + (er.length && !this.busy ? `<div class="tb-note">받지 못한 코인 ${er.length}개: ${er.map(r => esc(nm(r.s))).join(' · ')}</div>` : '')
      + `<div class="nw-g pm-h"><b>급등 후보 점수 순위</b> <span>매수 신호 아님</span></div><div class="pm-v"><span class="seg">${[['all', '전체', Z.length], ['q', '조용한 코인', Z.filter(x => !x.m).length], ['m', '이미 튄 코인', Z.filter(x => x.m).length]].map(([k, t, n]) => `<button data-v="${k}" class="${C.view === k ? 'on' : ''}">${t} ${n}</button>`).join('')}</span></div>`
      + V.slice(0, this.shown).map(score).join('') + (V.length > this.shown ? `<button class="tb-fold" data-a="more"><b>▾ ${Math.min(PAGE, V.length - this.shown)}개 더 보기</b><span class="dim">${this.shown} / ${V.length}</span></button>` : '') + (none > 0 && !this.busy ? `<div class="tb-note">점수가 없는 코인 ${none}개: 상장 45일이 안 됐거나 일봉을 받지 못했어요.</div>` : ''); this.status() }
};
const WHY = ['', '손절', '남은 절반은 본전', '익절', '7일이 지나 정리'];
const NOTE = `<b>급등 뒤 반등 숏</b>은 150% 넘게 오른 코인이 꺾인 뒤, 꼭대기부터 잰 VWAP까지 되올랐다가 막히면 숏이에요. 숏이 나오면 그 한 시간 안에만 들어가요. 기본은 +1R에서 절반을 정리하고 손절을 진입가로 옮긴 뒤 나머지를 +2R에서 정리하고, 7일 안에 안 끝나면 정리해요. 모든 알트를 합쳐도 6년 반 동안 197번뿐이라 비어 있는 날이 대부분이에요. 원본은 아직 "후보"로 적어 뒀어요: 2020년 ~ 2026년 6월 148번에 평균 +0.22R, 따로 빼 둔 2026년 7 ~ 12월 49번에 +0.38R. 거래대금이 큰 대형 코인은 "참고만"이고 알림도 보내지 않아요.
  <br><b>급등 후보 점수</b>는 14일 안에 +50% 넘게 튈 만한 상태인지를 일봉 13가지로 매긴 값이에요. 16점부터 "높음"이에요. 원본 기록(2022년 ~ 2026년 12월)에서 점수가 높은 조용한 코인은 100번 중 11번 튀었고(나머지 조용한 코인은 5번) 10번은 −30% 넘게 떨어졌어요. 이미 튄 코인은 급등 17번에 급락 23번이에요. 높은 코인을 그냥 사서 14일 들고 있으면 절반 넘게 손해였으니, 지켜볼 코인을 고를 때만 쓰세요.
  <br>숏 줄을 누르면 그 코인의 1시간봉에 반등 숏 지표를, 점수 줄을 누르면 일봉에 급등 후보 점수를 켜서 보여 줘요. 차트에 두 지표를 켜 두었으면 그 설정을 따라요. 과거 수치이며 투자 조언이 아니에요.`;
LC.sigScan.pmp = P; SU.tabs.splice(SU.tabs.indexOf(LC.sigScan.vws) + 1, 0, P); P.parts = { daily, digest };   /* parts = 시험이 써요 */
})();
