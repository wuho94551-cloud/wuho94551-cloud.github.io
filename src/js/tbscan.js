/* 오른쪽 창 "돌파": 추세 돌파 v5 규칙(js/ind3.js의 TBREAK)을 34개 코인에 한꺼번에 돌려서, 하루 한 번(일봉이 마감되는 한국 시간 오전 9시) 할 일을 보여 줘요.
   원본 "① 매매 관리"의 "오늘 할 일" 표와 알림을 옮긴 것: 매매 시작일부터 먼저 들어간 순서로 자리 5개(그중 B급은 2개까지)를 채우고, 자리를 얻은 코인의 진입 · 익절 · 정리만 알려요.
   코인은 원본이 고른 그대로예요: 바이낸스 선물 상장 2년 이상, 최근 180일 하루 거래대금(중앙값) 상위 34개 (2026-12-20 기준, 해마다 1월에 다시 뽑아요). 서버(worker/wuho-api.js의 TB_COINS)와 순서까지 같아야 해요.
   창을 열었을 때만 봉을 받아요 (첫 화면 속도에 영향 없음). */
(() => {
const { esc, store } = LC, DAY = 86400;
const COINS = ['BTC', 'ETH', 'SOL', 'ZEC', 'XRP', 'DOGE', 'NEAR', 'BNB', '1000PEPE', 'ENA', 'ADA', 'SUI', 'WLD', 'UNI', 'LINK', 'AAVE', 'TAO', 'AVAX', 'BCH', 'FIL', 'ONDO', 'LTC', 'ARB', 'INJ', 'XLM', 'XMR', 'DOT', 'TRX', 'PENGU', 'FET', '1000SHIB', 'APT', 'HBAR', 'TIA'];
const DEF = { max: 5, maxB: 2, start: '2026-12-23', skip: '', alert: false, live: true, all: false };
const nm = s => s.replace(/^1000/, '').replace(/USDT$/, ''), sd = d => d > 0 ? '롱' : '숏', px = p => LC.fmtPx(p), sg = (v, n = 1) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(n), sR = v => sg(v, 2) + 'R';
/* 거래 하나 x: { s 코인, r 그 줄, d 1 롱 · -1 숏, t0 들어간 날, t1 끝난 날(보유 중이면 Infinity), w 신호 날 손절 폭 %, e 진입, rk 1R, g 챙긴 R, k 끝난 이유, x 끝난 가격, sp 손절선, tk 닿은 익절 수, stp 일부 익절 } */
const wOf = x => x.w == null ? 99 : x.w, isA = x => x.d > 0 && wOf(x) < 8, isB = x => x.d > 0 && wOf(x) >= 8, starT = x => isA(x) ? ' ★' : '', id = x => `${x.s}|${x.d}|${x.t0}`, byW = (a, b) => wOf(a) - wOf(b);
const byClose = x => x.k === 2 || x.k === 4;   /* 일봉이 마감돼야 정해지는 정리 (청산선 · 큰 하락장 끝). 1 손절선 · 3 익절로 전량은 장중에 끝나요 */
const kst = t => new Date((t + 32400) * 1000), md = t => { const d = kst(t), y = d.getUTCFullYear(); return `${y === kst(Date.now() / 1000).getUTCFullYear() ? '' : y + '년 '}${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일` };
const minUsd = s => s === 'BTCUSDT' ? 100 : s === 'ETHUSDT' ? 20 : 5;   /* 바이낸스 선물 최소 주문 금액 (원본과 같은 값) */
const P = {
  id:'tb', label:'추세 돌파 스캐너', icon:'<path d="M3 17h5l3-9 3 6h7"/><path d="M17 5h4v4"/><path d="M21 5l-6 6"/>',
  cfg: Object.assign({}, DEF, store.get('tbScan', {}), { tf:'1d' }),   /* 원본이 일봉 전용이에요 */ rows: null, at: 0, busy: false, seen: store.get('tbSeen', {}), mine: store.get('tbMine', {}), prev: store.get('tbPrev', {}),
  save(){ store.set('tbScan', this.cfg) },
  params(){ const v = this.app && this.app.v, i = v && v.inds.find(x => x.key === 'TBREAK' && !x._tmp); return { ...LC.IND.DEFS.TBREAK.params, ...(i ? i.params : {}) } },
  /* ── 설정 값 ── 자리 수, 그중 B급, 매매 시작일(이날 오전 9시부터 들어간 것만 내 자리), 담지 않을 코인 */
  max(){ return Math.max(1, Math.min(34, Math.round(+this.cfg.max) || DEF.max)) },
  maxB(){ const n = Math.round(+this.cfg.maxB); return n >= 0 ? Math.min(34, n) : DEF.maxB },
  startT(){ const t = Date.parse(this.cfg.start + 'T00:00:00Z') / 1000; return t > 0 ? t : 0 },
  skips(){ return new Set(String(this.cfg.skip || '').toUpperCase().split(/[\s,]+/).map(s => s.replace(/USDT(\.P)?$/, '')).map(b => COINS.includes('1000' + b) ? '1000' + b : b).filter(b => COINS.includes(b))) },
  mount(el, app){
    this.el = el; this.app = app; const C = this.cfg, on = k => C[k] ? 'checked' : '';
    el.innerHTML = `<div class="flow-ctl tb-ctl">
        <label title="동시에 들고 있을 코인 수. 먼저 들어간 코인이 자리를 차지하고, 꽉 찬 날의 신호는 건너뛰어요">자리 <input type="number" data-c="max" min="1" max="34" value="${this.max()}"></label>
        <label title="그중 B급 롱(손절 폭 8% 이상)은 이만큼만 담아요. B급이 자리를 다 차지하면 더 좋은 A급을 놓쳐요">B급 <input type="number" data-c="maxB" min="0" max="34" value="${this.maxB()}"></label>
        <label class="chk" title="사이트가 열려 있는 동안(다른 탭을 보고 있어도) 알려요. 일봉이 마감되면(오전 9시) 정리할 것과 새로 담을 것을 하나로, 장중에는 내 자리 코인이 1차 익절가나 손절선에 닿을 때, 그리고 시장이 바뀐 날(상승장 · 큰 하락장). 할 일이 없으면 울리지 않아요"><input type="checkbox" data-c="alert" ${on('alert')}>알림</label>
        <button class="tb-a" data-a="set" aria-expanded="false" title="매매 시작일 · 뺄 코인 · 장중 알림">설정</button>
        <button class="hb" data-a="reload" title="지금 다시 받기">새로고침</button></div>
      <div class="flow-ctl tb-opt" hidden><label title="이날 오전 9시부터 들어간 것만 내 자리로 세요">매매 시작일 <input type="date" data-c="start" value="${esc(C.start)}"></label><label title="쉼표로 나눠 적어요. 신호가 나와도 담지 않아요">뺄 코인 <input type="text" data-c="skip" placeholder="예: XMR, TRX" value="${esc(C.skip)}"></label><label class="chk" title="내 자리 코인이 1차 익절가나 손절선에 닿으면 바로 알려요. 끄면 하루 한 번만 알려요"><input type="checkbox" data-c="live" ${on('live')}>장중 알림</label></div>
      <div class="tb-head"></div><div class="feed tb-feed"></div>
      <details class="tb-foot muted"><summary>이 표 읽는 법</summary>하루 한 번, 일봉이 마감되는 오전 9시에 "지금 할 일"을 위에서부터 하면 돼요. 늦게 봤어도 그날 밤 12시 전에 들어가면 원본 검증에서 성적이 거의 같았어요 (손절가는 그대로 두고, 수량은 표의 숫자로). 들어갈 때 손절 주문과 1차 익절 주문을 같이 걸어 두세요.<br>
        <b>자리</b>는 매매 시작일부터 먼저 들어간 순서로 세고, 같은 날 신호가 겹치면 손절 폭이 좁은 것부터예요. 정리한 자리는 다음 날부터 비어요. 자리를 못 얻은 코인은 "나머지"에 접어 두고 따라 들어가지 않아요. 위험은 A급 ★(손절 폭 8% 미만인 롱) 2배, B급 1배, 숏은 시험 단계라 0.5배예요 (지표 설정에서 바꿔요).<br>
        <b>계좌</b>는 시작일부터 규칙대로 자리를 채웠을 때의 변화예요 (수수료 포함, 펀딩비 제외). 원본 검증에서는 10건 중 4건이 이익이었고 11번 연속 손실도 있었어요. 60건은 쌓여야 판단할 수 있어요.<br>
        실제로 든 코인이 표와 다르면 줄 오른쪽의 ☆를 눌러 ★로 표시하세요. 하나라도 표시하면 ★ 코인을 내 자리로 세고 알림도 그 코인만 와요. 표시는 이 브라우저에만 저장되고 거래소 계좌는 보지 않아요. 마지막 봉은 진행 중이라 마감 전까지 바뀔 수 있어요. 줄을 누르면 그 코인 차트가 열려요.</details>`;
    const opt = el.querySelector('.tb-opt');
    el.querySelector('.tb-ctl').onclick = e => { const b = e.target.closest('button'); if(!b) return; if(b.dataset.a === 'set'){ opt.hidden = !opt.hidden; b.setAttribute('aria-expanded', !opt.hidden); b.classList.toggle('on', !opt.hidden) } else if(b.dataset.a === 'reload'){ if(this.busy && LC.scanUi) LC.scanUi.busyMsg(this); this.load(true) } };
    /* 숫자는 치는 즉시 반영해요 (칸을 벗어날 때 표를 다시 그리면 그 순간 누른 줄이 눌리지 않아서). 서버의 추세 돌파 알림도 같은 자리를 세요 */
    const put = (k, v) => { this.cfg[k] = v; this.save(); this.render(); LC.srv && LC.srv.tbSync && LC.srv.tbSync() }, num = (v, d) => v === '' || !isFinite(+v) ? d : Math.max(0, Math.min(34, Math.round(+v)));
    el.oninput = e => { const k = e.target.dataset.c, v = e.target.value; if(k === 'max') put(k, num(v, DEF.max) || DEF.max); else if(k === 'maxB') put(k, num(v, DEF.maxB)); else if(k === 'skip') put(k, v.slice(0, 200)); else if(k === 'start' && /^\d{4}-\d\d-\d\d$/.test(v)) put(k, v) };
    el.onchange = e => { const k = e.target.dataset.c; if(k !== 'alert' && k !== 'live') return; C[k] = e.target.checked; this.save(); if(k === 'alert' && C.alert) this.load(false) };
    el.querySelector('.tb-feed').onclick = e => { const m = e.target.closest('[data-m]'); if(m){ e.stopPropagation(); return this.star(m.dataset.m, !this.mine[m.dataset.m]) } if(e.target.closest('[data-a=fold]')){ C.all = !C.all; this.save(); return this.render() }
      const a = e.target.closest('[data-a]'), r = e.target.closest('[data-s]'); if(!r) return; if(a){ e.stopPropagation(); return LC.scanUi.act(this.app, a.dataset.a, this.item((this.rows || []).find(x => x.s === r.dataset.s)), this.info()) } this.open(r.dataset.s) };
    /* 창이 보이면 10분마다, 알림을 켰으면 창이 닫혀 있거나 다른 탭을 보고 있어도 15분마다, 그리고 일봉이 마감되면(20초 뒤) 바로 다시 확인 */
    const dayN = t => Math.floor((t - 2e4) / 864e5);
    setInterval(() => { const open = !document.hidden && !this.el.hidden && !this.app.asideHidden, now = Date.now(), age = now - this.at; if((open && age > 6e5) || (this.cfg.alert && age > 9e5) || ((open || this.cfg.alert) && this.at && dayN(now) > dayN(this.at))) this.load(false); else if((open || this.cfg.alert) && LC.scanUi.retry.due(this)) this.load('retry') }, 60000);
    if(C.alert) setTimeout(() => this.load(false), 20000);
  },
  onShow(on){ if(on){ this.render(); if(!this.rows || Date.now() - this.at > 6e5) this.load(false) } },
  open(sym){ this.app.openSig({ s: sym, src: 'tb', tf: this.cfg.tf }) },
  async load(force){
    if(this.busy){ if(force) this.again = true; return } if(!force && this.rows && Date.now() - this.at < 6e4) return; this.busy = true; const tf = this.cfg.tf, p = this.params(), D = LC.IND.DEFS.TBREAK, out = [], day = Math.floor(Date.now() / 864e5) * DAY, useB = +p.reg !== 0 || +p.useShort !== 0 || +p.relMax > 0, good = r => !!r.st && r.t >= day,
      old = force === 'retry' && this.rows ? new Map(this.rows.filter(good).map(r => [r.s, r])) : new Map(); let done = 0; this.prog = `0 / ${COINS.length}`; this.render();
    try{ if(useB) await LC.IND.btcReady('1d', day - (1004 + Math.max(+p.maN || 100, +p.momN || 365)) * DAY, day);
      const q = COINS.slice(), one = async () => { while(q.length){ const b = q.shift(), s = b + 'USDT'; let row = old.get(s) || { b, s, err: true };
          /* 일봉 1,000개: 자리 성적을 세려면 지난 거래까지 있어야 해요 (처음만 다 받고 다음부터는 새 봉만). 비트코인 자료가 없으면 장세를 모르니 신호로 치지 않아요 */
          if(row.err) try{ const c = await LC.scanKl(s, tf, 1000); if(c.length > 25){ const o = D.calc(c, p, {}, null); if(o._st && !(useB && o._st.mode == null)){ LC.evid.put('tb', s, tf, o); row = this.rowOf(b, c, o) } } }catch(e){}
          out.push(row); done++; this.prog = `${done} / ${COINS.length}`; if(done % 6 === 0) this.status() } };
      await Promise.all(Array.from({ length: 6 }, one));
      this.rows = COINS.map(b => out.find(x => x.b === b)).filter(Boolean); this.at = Date.now(); this.p = p; const miss = this.rows.filter(r => !good(r)).length; LC.scanUi.retry.plan(this, miss, day);
      /* 새 날이 막 시작됐는데 아직 못 받은 코인이 있으면 자리를 잘못 셀 수 있어요. 10분까지는 다 모이기를 기다렸다가 알려요 */
      if(!miss || Date.now() - day * 1000 > 6e5) this.notify(); if(LC.sigLog) LC.sigLog.feedTb(this.rows)
    }catch(e){} finally{ this.busy = false; this.prog = ''; this.render(); if(this.again){ this.again = false; setTimeout(() => this.load(true), 50) } }
  },
  /* 한 코인의 줄: st 지금 상태, t 마지막(진행 중인) 일봉, c 봉, tr 끝난 거래, up · dn 들고 있는 롱 · 숏의 일부 익절 [날, 챙긴 R, 남은 물량] */
  rowOf(b, c, o){ const at = i => c[i].time, stp = L => (L || []).map(([i, g, m]) => [at(i), g, m]);
    return { b, s: b + 'USDT', st: o._st, t: at(c.length - 1), n: c.length, c, up: stp(o._st.stp), dn: stp(o._st.sh.stp), tr: (o._trades || []).map(x => ({ t0: at(x.i0), t1: at(x.i1), d: x.dir, net: x.net, w: x.w, k: x.kind, e: x.e, rk: x.rk, g: x.real, x: x.x, sp: x.sp, tk: x.tk, stp: stp(x.stp) })) } },
  /* 한 코인의 거래 모두 (끝난 것 + 지금 들고 있는 것) */
  trades(r){ const s = r.st, h = s.sh, now = (q, d, stp) => ({ s: r.s, r, d, t0: r.t - (q.bars || 0) * DAY, t1: Infinity, w: q.w, e: q.e, rk: q.rk, g: q.real, sp: q.sp, tk: q.tk, stp: stp || [] });
    return [...(r.tr || []).map(t => ({ stp: [], ...t, s: r.s, r })), ...(s.S === 2 ? [now(s, 1, r.up)] : []), ...(h && h.S === 2 ? [now(h, -1, r.dn)] : [])] },
  /* 상태 풀이: sig = 오늘(마지막 봉) 신호, hold = 보유 중, wait = 기다림. 숏(sigS · holdS)이 있으면 숏이 먼저 (원본 표와 같게) */
  kind(r){ if(!r.st) return 'err'; const s = r.st, h = s.sh; if(h && h.S) return h.S === 1 ? 'sigS' : 'holdS'; return s.S === 1 ? 'sig' : s.S === 2 ? 'hold' : 'wait' },
  info(){ return { name: '추세 돌파', label: LC.IND.DEFS.TBREAK.label, tf: this.cfg.tf } },
  /* 보유 중인 줄을 공통 신호 모양으로 (📌 · 🔔 · 📒). 1차 익절을 마쳤으면 목표는 없고 손절선만 */
  item(r){ const k = r ? this.kind(r) : ''; if(!/^hold/.test(k)) return null; const S = k === 'holdS', x = S ? r.st.sh : r.st, d = S ? -1 : 1, t = r.t - x.bars * DAY;
    return { by: 'tb', s: r.s, d, k: x.bars ? 'hold' : 'new', t, at: t, rk: x.rk, age: x.bars, px: x.e, e: x.e, sl: x.sp, tp: x.tk >= 1 ? NaN : this.tp1({ d, e: x.e, rk: x.rk }) || NaN, tpN: '1차 익절가', close: r.st.close, memo: `추세 돌파 · 일봉 ${sd(d)} (${md(t)} 시가 진입 신호, 위험 ${this.mul({ d, w: x.w })}배)` } },
  /* "지금" 탭에 보낼 신호: 오늘 일봉이 이대로 마감되면 담을 신호와, 내 자리의 보유 */
  nowItems(){ if(!this.rows) return []; const T = this.today(), M = new Set([...T.in, ...T.tp, ...T.hold].map(x => x.r));
    return [...T.sig.filter(q => q.ok).map(q => { const c = q.r.st.close; return { s: q.s, d: q.d, k: 'soon', t: q.r.t, at: q.r.t + DAY, e: c, sl: c - q.d * q.rk, tp: NaN, close: c } }), ...[...M].map(r => this.item(r)).filter(Boolean)] },
  /* 위험 배수: 숏 mulS, A급 롱 mulA, 그 밖 1 */
  mul(x){ const p = this.p || this.params(); return x.d < 0 ? +p.mulS || 1 : isA(x) ? +p.mulA || 1 : 1 },
  /* 1차 익절가. 손절 폭이 아주 넓은 숏은 0 아래가 될 수 있어서 그때는 없는 것으로 */
  tp1(x){ const p = this.p || this.params(), q = x.d < 0 ? +p.tp1Rs : +p.tp1r, t = x.e + x.d * q * x.rk; return q > 0 && t > 0 ? t : null },
  /* 그날(t)의 종가. 오늘이면 지금 가격 */
  closeAt(r, t){ const c = r.c; if(!c || t >= r.t) return r.st.close; let i = Math.max(0, Math.min(c.length - 1, Math.round((t - c[0].time) / DAY))); while(i > 0 && c[i].time > t) i--; while(i < c.length - 1 && c[i + 1].time <= t) i++; return c[i].close },
  /* 그날(t)까지의 손익 R. 원본 표와 같은 셈: 산 금액과 판 금액마다 수수료를 절반씩 빼요 */
  net(x, t = x.r.t){ const f = (+(this.p || this.params()).fee || 0) / 200; if(x.t1 <= t) return x.g - f * (2 * x.e + x.d * x.g * x.rk) / x.rk; let g = 0, m = 1; x.stp.forEach(([a, b, c]) => { if(a <= t){ g = b; m = c } }); return g + m * x.d * (this.closeAt(x.r, t) - x.e) / x.rk - f * ((2 - m) * x.e + x.d * g * x.rk) / x.rk },
  /* 자리 장부: 34개 코인의 거래를 날짜순으로 늘어놓고 먼저 들어간 순서로 자리를 줘요. 같은 날이면 손절 폭이 좁은 것부터, B급은 maxB개까지. 정리한 날의 자리는 다음 날 시가부터 비어요 (그날 장중이나 종가에 정리했으니까).
     from = 이날부터 들어간 거래만 (내 자리는 매매 시작일부터, 자리 성적은 받아 온 1,000일 전체). got = 자리를 얻은 거래, open = 그중 지금 보유. 성적의 R에는 위험 배수와 수수료가 들어 있어요 */
  ledger({ max = this.max(), maxB = this.maxB(), from = 0 } = {}){
    const no = this.skips(), L = (this.rows || []).filter(r => r.st && !no.has(r.b)).flatMap(r => this.trades(r)).filter(x => x.t0 >= from).sort((a, b) => a.t0 - b.t0 || byW(a, b)), yr = {}; let on = [], skip = 0, sum = 0, top = 0, dd = 0, win = 0;
    const got = L.filter(x => { on = on.filter(o => o.t1 >= x.t0); if(on.length >= max || (isB(x) && on.filter(isB).length >= maxB)){ skip++; return false } on.push(x); return true }), done = got.filter(x => x.t1 < Infinity).sort((a, b) => a.t1 - b.t1);
    done.forEach(x => { const v = x.net * this.mul(x), y = new Date(x.t1 * 1000).getUTCFullYear(); sum += v; top = Math.max(top, sum); dd = Math.max(dd, top - sum); if(v > 0) win++; yr[y] = (yr[y] || 0) + v });
    return { got, took: new Set(got.map(id)), open: got.filter(x => x.t1 === Infinity), skip, n: done.length, win, sum, dd, yr } },
  /* 매매 시작일부터의 계좌 (1에서 시작). 들어갈 때 그때까지 끝난 계좌의 위험 %만큼 싣고, 날마다 그날 가격으로 평가해요. stop = 원본 검증에서 거의 없던 만큼 줄어서 멈추고 점검할 때 */
  record(LG = this.ledger({ from: this.startT() })){ const k = this.risk().pct, end = Math.max(0, ...(this.rows || []).filter(r => r.st).map(r => r.t)), size = new Map(); let eq = 1, now = 1, peak = 1, dd = 0, dn = 0, n = 0, win = 0;
    if(LG.got.length) for(let t = LG.got[0].t0; t <= end; t += DAY){ let un = 0; LG.got.forEach(x => { if(x.t0 === t) size.set(x, eq * k / 100 * this.mul(x)) });
      LG.got.forEach(x => { if(x.t0 > t || x.t1 < t) return; const v = size.get(x) * this.net(x, t); if(x.t1 === t){ eq += v; n++; if(v > 0) win++ } else un += v }); now = eq + un; peak = Math.max(peak, now); dn = now / peak - 1; dd = Math.min(dd, dn) }
    const limD = 15 * k / .25, limS = 6 * k / .25; return { now, n, win, dd: dd * 100, dn: dn * 100, limD, limS, stop: dn * 100 <= -limD ? 'dd' : (now - 1) * 100 <= -limS ? 'start' : '' } },
  /* 한 번에 잃어도 되는 금액 (위험 설정에 계좌를 안 넣었으면 null이라 R로 보여요). pct = 계좌의 % (안 정했으면 원본 기본값) */
  risk(){ const c = store.get('riskCfg', {}), on = +c.acct > 0 && +c.pct > 0; return { pct: on ? +c.pct : .25, R: on ? c.acct * c.pct / 100 : null } },
  money(x, v){ const R = this.risk().R, u = R * this.mul(x) * v; return R ? `${u >= 0 ? '+$' : '−$'}${Math.abs(u).toFixed(Math.abs(u) >= 100 ? 0 : 2)}` : sR(v) },
  /* 수량: 손절까지의 거리(dist)와 들어갈 가격(at)으로. t 글자(위험 설정이 없으면 위험 배수만), small 바이낸스 최소 주문 금액보다 작음 */
  size(x, dist, at){ const R = this.risk().R, q = R ? R * this.mul(x) / dist : 0; return R ? { t: `${LC.scanUi.qty(q)}개 (약 $${Math.round(q * at).toLocaleString('en-US')})`, small: q * at < minUsd(x.s) } : { t: `위험 ${this.mul(x)}배`, small: false } },
  qty(x, dist, at){ const z = this.size(x, dist, at); return `${this.risk().R ? '수량 ' : ''}${z.t}${z.small ? `, 최소 주문 $${minUsd(x.s)}보다 작아요` : ''}` },
  /* ── 오늘 할 일 ── 원본 표와 같은 뜻과 순서로 나눠요. out 어제 마감에 정리 신호가 난 것, in 오늘 시가에 담는 것, tp 오늘 1차 익절가에 닿은 것, hold 그 밖의 내 자리, end 오늘 손절선에 닿았거나 이대로 마감하면 정리할 것,
     sig 오늘 나온 신호(ok 자리를 얻는지, why 건너뛰는 까닭), off 오늘 들어갔지만 자리가 없는 것, away 자리 밖 보유, near 신호 가격에 가까운 순서.
     내 보유(★)를 하나라도 표시했으면 규칙 장부 대신 ★ 코인을 내 자리로 세고, 남은 자리에만 새로 담아요 */
  today(){
    const C = this.cfg, has = s => !!this.mine[s], my = COINS.filter(b => has(b + 'USDT')).length, key = [C.max, C.maxB, C.start, C.skip, ...Object.keys(this.mine)].join('|'); if(this._t && this._t.rows === this.rows && this._t.key === key) return this._t;
    const p = this.p || this.params(), R = (this.rows || []).filter(r => r.st), no = this.skips(), from = this.startT(), max = this.max(), maxB = this.maxB(), LG = this.ledger({ from }), X = R.flatMap(r => this.trades(r)), op = X.filter(x => x.t1 === Infinity), isNow = x => x.t0 === x.r.t, tpNow = x => x.stp.length > 0 && x.stp[0][0] === x.r.t;
    const held = my ? op.filter(x => has(x.s)) : LG.open, fresh = op.filter(isNow).sort(byW); let room = max - (my || held.length), roomB = maxB - held.filter(isB).length;
    const take = x => { if(no.has(x.r.b) || room <= 0 || (isB(x) && roomB <= 0)) return false; room--; if(isB(x)) roomB--; return true }, add = my ? fresh.filter(x => x.t0 >= from && !has(x.s) && take(x)) : [], M = [...held, ...add], in0 = new Set(add.map(id)), mine = x => my ? has(x.s) || in0.has(id(x)) : LG.took.has(id(x));
    const sig = R.flatMap(r => { const s = r.st, h = s.sh; return h && h.S === 1 ? [{ s: r.s, r, d: -1, w: h.w, rk: h.rk }] : s.S === 1 ? [{ s: r.s, r, d: 1, w: s.w, rk: s.rk }] : [] }).sort(byW); sig.forEach(q => { q.ok = q.r.t + DAY >= from && !has(q.s) && take(q) });
    sig.forEach(q => { if(!q.ok) q.why = no.has(q.r.b) ? '설정에서 뺀 코인이에요' : has(q.s) ? '이미 내 보유(★)로 표시한 코인이에요' : q.r.t + DAY < from ? '매매 시작일 전이라 담지 않아요' : room > 0 ? `B급은 ${maxB}개까지만 담아요. 남은 자리는 A급(★)용이에요` : '빈자리가 없어요. 손절 폭이 더 좁은 신호가 먼저예요' });
    const near = R.filter(r => this.kind(r) === 'wait' && !no.has(r.b)).map(r => { const s = r.st; return s.mk && s.okW !== false && s.hi > 0 ? { s: r.s, r, d: 1, at: s.hi, k: (s.hi / s.close - 1) * 100 } : !s.mk && s.mode === -1 && +p.useShort !== 0 && s.lo20 > 0 ? { s: r.s, r, d: -1, at: s.lo20, k: (1 - s.lo20 / s.close) * 100 } : null }).filter(Boolean).sort((a, b) => a.k - b.k);
    const T = { rows: this.rows, key, LG, my, used: (my || held.length) + add.length, usedB: M.filter(isB).length, max, maxB, mine, out: X.filter(x => x.t1 === x.r.t - DAY && byClose(x) && mine(x)), in: M.filter(x => isNow(x) && !tpNow(x)).sort(byW), tp: M.filter(tpNow), hold: M.filter(x => !isNow(x) && !tpNow(x)).sort((a, b) => b.t0 - a.t0), end: X.filter(x => x.t1 === x.r.t && mine(x)), sig, off: fresh.filter(x => !mine(x) && !no.has(x.r.b) && x.t0 >= from), away: op.filter(x => !mine(x)).sort((a, b) => b.t0 - a.t0), near };
    T.todo = T.out.length + T.in.length + T.tp.length; return this._t = T },
  awayT(x){ return this.skips().has(x.r.b) ? '설정에서 뺀 코인이에요' : this.today().my ? '내 보유(★)로 표시하지 않은 거래예요' : x.t0 < this.startT() ? '매매 시작일 전에 들어간 거래예요' : '자리가 없어 건너뛴 거래예요' },
  /* 차트 상태판(js/ind3.js)이 물어봐요: 이 코인의 보유(held)나 오늘 신호가 내 자리인지. t = 차트의 마지막 봉. 아직 모르거나 다른 날의 표면 null */
  seatOf(s, d, held, t){ const r = (this.rows || []).find(x => x.s === s && x.st && x.t === t); if(!r) return null; const T = this.today(), x = held ? this.trades(r).find(q => q.t1 === Infinity && q.d === d) : T.sig.find(q => q.s === s && q.d === d); if(!x) return null;
    return held ? T.mine(x) ? { ok: true, why: '' } : { ok: false, why: `${this.awayT(x)}. 지금 따라 들어가지 않아요` } : { ok: x.ok, why: x.why || '' } },
  /* 시장이 바뀐 날: 상승장 1 · 큰 하락장 -1 · 약한 하락장 0. 진행 중인 일봉은 장중에 오락가락해서, 마감된 마지막 일봉(modeC)으로 봐요 */
  market(){ const m = (this.rows.find(r => r.st && r.st.modeC != null) || { st: {} }).st.modeC; if(m == null) return; const was = store.get('tbMode', null); if(was === m) return; store.set('tbMode', m); if(was == null || !this.cfg.alert) return;
    const p = this.p || this.params(), s = +p.useShort !== 0;
    LC.bigAlert({ tag:'돌파 알림', title: m === 1 ? '시장 바뀜: 상승장' : m ? '시장 바뀜: 큰 하락장' : '시장 바뀜: 약한 하락장', sub: m === 1 ? `BTC 일봉이 ${p.maN}일 평균 위에서 마감했어요. ${s ? '숏은 정리하고 ' : ''}이제 롱 신호를 봐요` : m ? `BTC 일봉이 ${p.maN}일 평균과 ${p.momN}일 전 가격보다 낮게 마감했어요. 롱은 쉬고 ${s ? '숏만 봐요 (시험 단계)' : '새 진입도 쉬어요'}` : `방향이 애매한 구간이에요. ${s ? '숏은 정리하고 ' : ''}새 진입은 쉬어요`, dir: m === 1 ? 'up' : 'down', dirText: m === 1 ? '▲ 상승장' : '▼ 하락장', tone: m === 1 ? 'up' : 'down', sym:'BTCUSDT', sig: { src:'tb', tf: this.cfg.tf } }) },
  /* ── 알림 ── 지난번 확인 때와 견줘서, 일봉이 마감되며 정해진 것(정리 · 새로 담기)은 하나로 모으고, 장중에 닿은 1차 익절과 손절은 바로 알려요. 내 자리 코인만이고, "내가 든 것"으로 표시한 거래는 거기서 알려요.
     청산선과 "큰 하락장 끝"은 마감돼야 정해지니까, 장중에는 알리지 않고 지난번 상태를 그대로 둬요 */
  notify(){ if(!this.rows) return; this.market(); const T = this.today(), C = this.cfg, out = [], mid = [], eq = (a, b) => Math.abs(a - b) < 1e-12 * Math.max(1, Math.abs(a)), own = x => T.mine(x) && !(LC.held && LC.held.on && LC.held.follows('tb', x.s, x.d));
    this.rows.forEach(r => { if(!r.st) return; const k = `${C.tf}:${r.s}`, was = this.prev[k], L = this.trades(r), now = L.filter(x => x.t1 === Infinity).sort((a, b) => a.d - b.d)[0], d = was && was.d < 0 ? -1 : 1;
      if(was && was.h && now && now.d === d && eq(now.e, was.e)){ if(now.tk >= 1 && !(was.tk >= 1) && own(now)) mid.push(now) }
      else if(was && was.h){ const x = L.filter(q => q.t1 < Infinity && q.d === d && eq(q.e, was.e)).pop(); if(x && byClose(x) && x.t1 === r.t) return; if(x && own(x)) (byClose(x) ? out : mid).push(x) }
      this.prev[k] = now ? { h: 1, e: now.e, tk: now.tk, ...(now.d < 0 ? { d: -1 } : {}) } : { h: 0 } }); store.set('tbPrev', this.prev); if(!C.alert) return;
    const fresh = T.in.filter(x => this.seen[`${C.tf}:${x.s}`] !== x.t0); fresh.forEach(x => { this.seen[`${C.tf}:${x.s}`] = x.t0; LC.sigLog && LC.sigLog.add({ src:'tb', tf:'1d', s: x.s, d: x.d, e: x.e, sl: x.e - x.d * x.rk, t: x.t0, at: x.t0 }) }); if(fresh.length) store.set('tbSeen', this.seen);
    if(C.live !== false) mid.forEach(x => this.sayMid(x)); if(out.length + fresh.length) this.sayDay(out, fresh, T) },
  /* 장중에 닿은 것 하나 */
  sayMid(x){ const p = this.p || this.params(), be = +p.be !== 0, L = x.d > 0, v = this.net(x), g = { tag:'돌파 알림', sym: x.s, sig: { src:'tb', tf: this.cfg.tf } }, t = `${nm(x.s)} ${sd(x.d)}`;
    if(x.t1 === Infinity) return LC.bigAlert({ ...g, title: `${t}: 1차 익절가에 닿았어요`, sub: `${px(this.tp1(x) || x.e)} · ${Math.round(+p.tp1p)}%를 정리${be ? `하고 손절을 진입가 ${px(x.e)}로 옮기세요` : '하세요'}`, dir: L ? 'up' : 'down', dirText: `${L ? '▲' : '▼'} 익절`, tone:'up' });
    LC.bigAlert({ ...g, title: `${t}: ${this.endT(x)}${x.t1 < x.r.t ? ` (${md(x.t1)})` : ''}`, sub: `${px(x.x || x.sp)} · 규칙상 결과 ${this.money(x, v)}${this.risk().R ? ` (${sR(v)})` : ''} · 자리 하나가 비었어요`, dir: L ? 'down' : 'up', dirText: `${L ? '▼' : '▲'} ${x.k === 3 ? '익절' : '손절'}`, tone:'down' }) },
  endT(x){ return x.k === 3 ? '익절로 전량 정리' : x.tk > 0 && +(this.p || this.params()).be !== 0 ? '본절선에 닿았어요' : '손절선에 닿았어요' },
  whyT(x){ const p = this.p || this.params(); return x.k === 4 ? '큰 하락장이 끝났어요' : `일봉 종가가 최근 ${isA(x) ? p.xA : p.x}봉 ${x.d > 0 ? '저점 아래' : '고점 위'}로 마감했어요` },
  lvT(x, sl = x.e - x.d * x.rk){ const t = x.tk >= 1 ? null : this.tp1(x); return `손절 ${px(sl)}${t ? ` · 1차 익절 ${px(t)}` : ''}` },
  /* 일봉이 마감된 뒤 할 일: 하나면 그 코인 이름으로, 여럿이면 "오늘 할 일 N개" 하나로 */
  sayDay(out, L, T){ const tf = this.cfg.tf, g = x => ({ src:'tb', tf, d: x.d, t: x.t0 }), x = L[0], y = out[0], late = q => q.t1 < q.r.t - DAY ? ` (${md(q.t1)} 마감)` : '', no = T.off.length ? [`자리가 없어 건너뜀: ${T.off.map(q => `${nm(q.s)} ${sd(q.d)}`).join(', ')}`] : [], one = out.length + L.length === 1, inT = q => `${this.lvT(q)} · ${this.qty(q, q.rk, q.e)}`;
    if(one && x){ const up = x.d > 0, list = [LC.evid.line(x.s, g(x)), ...no].filter(Boolean); return LC.bigAlert({ tag:'돌파 알림', title: up ? `${nm(x.s)} 추세 돌파 롱 신호 확정${starT(x)}` : `${nm(x.s)} 숏 신호 확정 (시험 단계)`, sub: `일봉 · 이번 봉 시가 ${px(x.e)}에 ${up ? '진입' : '숏'} · ${inT(x)} · 자리 ${T.used - T.in.length + T.in.indexOf(x) + 1}/${T.max}`, ...(list.length ? { list } : {}), dir: up ? 'up' : 'down', dirText: up ? '▲ 돌파' : '▼ 숏', tone: up ? 'up' : 'down', sym: x.s, sig: g(x) }) }
    if(one) return LC.bigAlert({ tag:'돌파 알림', title: `${nm(y.s)} ${sd(y.d)} 정리${late(y)}`, sub: `${this.whyT(y)}. 아직 들고 있으면 지금 전부 정리하세요 · 규칙상 결과 ${this.money(y, this.net(y))}`, dir: y.d > 0 ? 'down' : 'up', dirText: `${y.d > 0 ? '▼' : '▲'} 정리`, tone:'alert', sym: y.s, sig: { src:'tb', tf } });
    LC.bigAlert({ tag:'돌파 알림', title: `오늘 할 일 ${out.length + L.length}개`, sub: ['일봉 마감', out.length ? `정리 ${out.length}` : '', L.length ? `새로 담기 ${L.length}` : ''].filter(Boolean).join(' · '), list: [...out.map(q => `[정리] ${nm(q.s)} ${sd(q.d)} (${this.money(q, this.net(q))})${late(q)}`), ...L.map(q => `[담기] ${nm(q.s)} ${sd(q.d)}${starT(q)} · 시가 ${px(q.e)} · ${inT(q)}${LC.evid.tag(q.s, g(q))}`), ...no], tone:'alert', ms: 12000, go: () => this.app.openScan('tb') }) },
  /* 내 보유(★) 표시하기 · 지우기 ("내가 든 것"으로 표시하면 같이 켜져요) */
  star(s, on){ if(on) this.mine[s] = 1; else delete this.mine[s]; store.set('tbMine', this.mine); this.render() },
  status(){ if(!LC.scanUi) return; LC.scanUi.busyBtn(this); const h = this.el && this.el.querySelector('.tb-st'); if(h) h.textContent = LC.scanUi.stTxt(this) },
  render(){
    if(!this.el || this.el.hidden) return; const head = this.el.querySelector('.tb-head'), feed = this.el.querySelector('.tb-feed'), C = this.cfg;
    if(!this.rows){ head.innerHTML = '<div class="tb-sum"><b>오늘 할 일</b> <span class="dim tb-st"></span></div>'; feed.innerHTML = `<div class="empty">${this.busy ? `${COINS.length}개 코인의 일봉을 받는 중이에요…` : '아직 받지 않았어요. 새로고침을 눌러 주세요.'}</div>`; this.status(); return }
    const T = this.today(), p = this.p || this.params(), rk = this.risk(), from = this.startT(), be = +p.be !== 0, tpP = `${Math.round(+p.tp1p)}%`; this.head(head, T, p, rk, from);
    const row = (r, tag, val, L, x) => { const m = !!this.mine[r.s]; return `<div class="frow tb${m ? ' mine' : ''}" data-s="${esc(r.s)}"><span><b>${esc(nm(r.s))}</b></span><span>${tag}</span><span class="num">${val}</span><button class="tb-my${m ? ' on' : ''}" data-m="${esc(r.s)}" title="${m ? '내 보유 표시 끄기' : '실제로 들고 있으면 눌러서 표시해요'}">${m ? '★' : '☆'}</button><small class="dim tb-2">${[].concat(L).filter(Boolean).map(t => `<span class="ew-l">${t}</span>`).join('')}${x ? LC.scanUi.acts(this.item(r)) : ''}</small></div>` };
    const tag = (c, t) => `<b class="tb-t ${c}">${t}</b>`, dim = t => `<span class="dim">${t}</span>`, side = x => x.d > 0 ? 'sig' : 'sgs', val = x => { const v = this.net(x); return `<span class="${v >= 0 ? 'up' : 'down'}">${this.money(x, v)}</span>` };
    const pos = x => { const l = x.d > 0 ? x.r.st.lo : x.r.st.hx; return [`${Math.round((x.r.t - x.t0) / DAY) + 1}일째 · 진입 ${px(x.e)} · ${this.lvT(x, x.sp)}${x.tk >= 1 ? `${be ? ' (진입가)' : ''} · 1차 익절 끝` : ''}`, l == null ? '' : `종가가 ${px(l)} ${x.d > 0 ? '아래로' : '위로'} 마감하면 전부 정리`] };
    /* 늦게 들어갈 때의 수량: 손절가는 그대로 두고 지금 가격에서 손절까지로 다시 계산해요 (손절에 너무 붙어 있으면 1R의 절반까지만). 밤 12시(한국 시간)를 넘긴 진입은 원본이 검증하지 않았어요 */
    const past = kst(Date.now() / 1000).getUTCHours() < 9, rowIn = x => { const c = x.r.st.close, z = this.size(x, Math.max(Math.abs(c - x.sp), x.rk / 2), c); return row(x.r, tag(side(x), `오늘 ${sd(x.d)}${starT(x)}`), z.t, [`오늘 시가 ${px(x.e)}에 ${x.d > 0 ? '매수' : '숏'} · ${this.lvT(x, x.sp)}`, z.small ? `바이낸스 최소 주문 금액($${minUsd(x.s)})보다 작아서 주문이 안 들어가요` : ''], 1) };
    const tipIn = `<div class="tb-tip">담을 때 손절과 1차 익절 주문을 같이 걸어요. ${past ? '밤 12시가 지나서, 아직 안 들어갔으면 건너뛰는 편이 나아요' : '늦었어도 밤 12시 전이면 괜찮아요'}</div>`;
    const rowOut = x => row(x.r, tag('out', '오늘 정리'), val(x), `${this.whyT(x)}. 아직 들고 있으면 지금 전부 정리하세요`), rowTp = x => row(x.r, tag('hold', '1차 익절'), `${tpP} 정리`, `1차 익절가 ${px(this.tp1(x) || x.e)}에 닿았어요. ${tpP}를 정리${be ? `하고 손절을 진입가 ${px(x.e)}로 옮겨요` : '해요'}`, 1), rowHold = x => row(x.r, tag('hold', `${sd(x.d)} 보유${starT(x)}`), val(x), pos(x), 1);
    const rowEnd = x => row(x.r, tag('wait', byClose(x) ? '마감 때 정리' : '오늘 끝남'), val(x), byClose(x) ? `이대로 일봉이 마감되면 오전 9시에 전부 정리해요. ${x.k === 4 ? '큰 하락장이 끝나는 중이에요' : '종가가 청산선을 넘었어요'}` : `${px(x.x || x.sp)} · ${this.endT(x)}. 자리는 내일부터 비어요`);
    const rowSig = q => row(q.r, tag(side(q), `${sd(q.d)} 신호${starT(q)}`), q.ok ? `손절 폭 ${wOf(q).toFixed(1)}%` : '<span class="down">건너뛰기</span>', q.ok ? [`지금 가격으로 치면 ${this.lvT({ ...q, e: q.r.st.close })} · ${this.qty(q, q.rk, q.r.st.close)}`, '이대로 일봉이 마감되면 오전 9시에 확정돼요'] : q.why);
    const rowNear = q => row(q.r, tag('wait', `${sd(q.d)} 후보`), dim(`신호까지 ${q.d > 0 ? '+' : '−'}${Math.max(0, q.k).toFixed(1)}%`), `종가가 ${px(q.at)} ${q.d > 0 ? '위로' : '아래로'} 마감하면 신호 · 지금 ${px(q.r.st.close)}`), rowAway = x => row(x.r, tag('wait', `${sd(x.d)} (자리 밖)`), dim(sR(this.net(x))), `${this.awayT(x)} · ${pos(x)[0]}`);
    const rowStar = r => row(r, tag('wait', '규칙은 끝남'), '', '내 보유로 표시했지만 규칙으로는 보유가 아니에요 (정리됐거나 신호 전)'), rowErr = r => row(r, dim('자료 없음'), '', '이 코인의 봉을 받지 못했어요');
    const rowWait = r => { const q = T.near.find(x => x.r === r), s = r.st; return q ? rowNear(q) : row(r, tag('wait', '기다림'), '', this.skips().has(r.b) ? '설정에서 뺀 코인이에요' : s.mk && s.okW === false ? `손절 폭이 ${s.wNow.toFixed(1)}%로 넓어서, 지금 돌파해도 건너뛰어요` : '새 진입을 쉬는 장세예요') };
    const seen = new Set(), use = L => { L.forEach(x => seen.add(x.s)); return L }, sec = (t, L, f, tip = '') => L.length ? `<div class="nw-g"${tip ? ` title="${tip}"` : ''}>${t} <span>${L.length}</span></div>${use(L).map(f).join('')}` : '';
    const go = T.sig.filter(q => q.ok), no = T.sig.filter(q => !q.ok), lost = this.rows.filter(r => r.st && this.mine[r.s] && !this.trades(r).some(x => x.t1 === Infinity)), n0 = T.todo + T.hold.length + lost.length + T.end.length + go.length;
    let h = T.todo ? `<div class="nw-g" title="위에서부터 차례로 하면 돼요">지금 할 일 <span>${T.todo}</span></div>${use(T.out).map(rowOut).join('')}${T.in.length ? tipIn : ''}${use(T.in).map(rowIn).join('')}${use(T.tp).map(rowTp).join('')}` : '';
    h += T.hold.length + lost.length ? `<div class="nw-g">${T.my ? '내 보유 ★' : '들고 있는 내 자리'} <span>${T.hold.length + lost.length}</span></div>${use(T.hold).map(rowHold).join('')}${use(lost).map(rowStar).join('')}` : '';
    h += sec('오늘 끝나는 것', T.end, rowEnd) + sec('마감되면 담을 신호', go, rowSig, '손절 폭이 좁은 순서예요. 일봉이 마감돼야 확정돼요');
    if(!n0) h += `<div class="tb-note">${T.used ? '' : Date.now() / 1000 < from ? `${md(from)} 오전 9시부터 들어간 것만 내 자리로 세요. ` : '지금은 들고 있는 것도, 담을 것도 없어요. '}${no.length ? `오늘 신호 ${no.length}개는 건너뛰어요.` : '새 신호가 나오면 여기에 떠요.'}</div>`;
    const top = T.near.filter(x => !seen.has(x.s)).slice(0, 3); if(top.length) h += `<div class="nw-g" title="종가가 그 가격을 넘어 마감해야 신호가 돼요">다음 후보 <span>신호 가격에 가까운 순서</span></div>${use(top).map(rowNear).join('')}`;
    /* 나머지는 접어 둬요: 건너뛸 신호, 자리 밖 보유, 기다리는 코인 */
    const wait = this.rows.filter(r => r.st && !seen.has(r.s) && this.kind(r) === 'wait').sort((a, b) => { const k = r => (T.near.find(x => x.r === r) || { k: 999 }).k; return k(a) - k(b) }), er = this.rows.filter(r => !r.st), rest = [...no.map(rowSig), ...T.away.map(rowAway), ...wait.map(rowWait), ...er.map(rowErr)];
    if(rest.length) h += `<button class="tb-fold" data-a="fold" aria-expanded="${!!C.all}"><span>${C.all ? '▾' : '▸'} 나머지 ${rest.length}개</span><span class="dim">${[[no.length, '건너뛸 신호'], [T.away.length, '자리 밖 보유'], [wait.length, '기다림'], [er.length, '자료 없음']].filter(x => x[0]).map(x => `${x[1]} ${x[0]}`).join(' · ')}</span></button>${C.all ? rest.join('') : ''}`;
    feed.innerHTML = h; this.status();
  },
  /* 머리: 할 일과 자리, 시장, 한 번 손절, 시작일부터의 계좌, 자리 성적 */
  head(el, T, p, rk, from){
    const ST = (this.rows.find(r => r.st) || { st:{ mk: true, mode: null } }).st, useS = +p.useShort !== 0, usd = v => '$' + v.toFixed(2), Q = this.record(T.LG), LG = this.ledger(), R = rk.R;
    const mk = ST.mode == null ? (ST.mk ? '시장 자료 없음' : '하락장 · 새 진입 쉬기') : `${ST.mode === 1 ? '상승장: 롱' : ST.mode ? `큰 하락장: ${useS ? '숏만 (시험)' : '쉬기'}` : '약한 하락장: 새 진입 쉬기'} · BTC가 ${p.maN}일 평균보다 ${sg(ST.ma)}%${ST.old == null ? '' : `, ${p.momN}일 전보다 ${sg(ST.old)}%`}`;
    const rec = Q.stop ? `멈추고 점검: ${Q.stop === 'dd' ? `고점보다 ${sg(Q.dn)}` : `시작보다 ${sg((Q.now - 1) * 100)}`}%` : `${Q.n}건 끝남${Q.n ? `, ${Q.win}건 이익` : ''} · 최대 낙폭 ${Q.dd < -.005 ? sg(Q.dd, 2) : '0'}%`;
    el.innerHTML = `<div class="tb-sum${T.used >= T.max ? ' full' : ''}"><b>${T.todo ? `오늘 할 일 ${T.todo}개` : '오늘 할 일 없음'}</b> <span>${T.my ? '내 보유 ★' : '내 자리'} ${T.used}/${T.max}${T.maxB < T.max ? ` <span class="dim">B급 ${T.usedB}/${T.maxB}</span>` : ''}</span> <span class="dim tb-st"></span></div>
      <div class="tb-mk"><span class="${ST.mk ? 'up' : 'down'}">${+p.reg === 0 ? '하락장 쉬기 꺼짐 · ' : ''}${mk}</span><span class="dim">한 번 손절 ${R ? `A급 ${usd(R * p.mulA)} · B급 ${usd(R)}${useS ? ` · 숏 ${usd(R * p.mulS)}` : ''}` : `A급 ${+p.mulA}배 · B급 1R${useS ? ` · 숏 ${+p.mulS}배` : ''}`}</span></div>
      <div class="tb-mk" title="${md(from)}부터 규칙대로 자리를 채웠을 때 계좌가 얼마나 변했는지 (한 번에 계좌의 ${rk.pct}%, 수수료 포함, 펀딩비 제외). 시작보다 ${Q.limS.toFixed(1)}%, 또는 고점보다 ${Q.limD.toFixed(1)}% 넘게 줄면 원본 검증에서 거의 없던 일이라 새 진입을 멈추고 점검하세요"><span>${md(from)}부터 계좌 <b class="${Q.now >= 1 ? 'up' : 'down'}">${sg((Q.now - 1) * 100, 2)}%</b></span><span class="${Q.stop ? 'down' : 'dim'}">${rec}</span></div>
      ${LG.n ? `<div class="tb-mk" title="최근 1,000일 동안 같은 자리 규칙으로 거래했다면의 결과예요 (자리가 없어 건너뛴 신호 ${LG.skip}개). 위험 배수와 수수료가 들어 있어요. 지금 거래대금이 큰 코인으로 지난날을 본 것이라 실제보다 좋게 나올 수 있고, 앞으로도 같다는 보장은 없어요"><span class="dim">자리 성적 (1,000일) ${LG.n}회 · 승률 ${Math.round(LG.win / LG.n * 100)}% · 합 ${sg(LG.sum)}R</span><span class="dim">최대 낙폭 −${LG.dd.toFixed(1)}R · ${Object.keys(LG.yr).sort().map(y => `${y}년 ${sg(LG.yr[y])}`).join(' · ')}</span></div>` : ''}${LC.sigHist ? LC.sigHist.line('tb') : ''}`;
  }
};
P.COINS = COINS; LC.panels.push(P); LC.tbScan = P;
})();
