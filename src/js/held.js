
/* 내가 든 것: 신호 줄의 📌 "들어감"으로 표시한 거래를 "지금" 탭 맨 위에서 지켜봐요. 지금 몇 R인지 보여 주고, 규칙대로라면 손절을 옮기거나 정리할 때만 알려요.
   기록은 매매 일지의 "진행 중" 기록 그대로예요. 일지에 직접 적은 진행 중 기록도 같이 보이고, 그건 적어 둔 손절가 · 목표가만 봐요.
   규칙의 지금 상태(손절 · 다음 목표 · 남은 물량)는 봉이 마감될 때마다 그 스캐너의 지표를 같은 설정으로 다시 돌려서 꺼내요 (지표마다 있는 _open(), 모양 설명은 js/ind10.js의 openOf). 봉 중간에는 가격이 손절이나 목표에 닿는지만 봐요.
   일지 기록에 덧붙이는 값: sig { src 스캐너, tf, t 신호 봉, d 방향, e 신호 진입가, k · f 신호 종류 } · did 1이면 들어갈 때 일부 익절까지 이미 한 것 · rem 남은 물량 · rem0, got0 들어갈 때 규칙에 남아 있던 물량과 이미 챙긴 R ·
     맨 위에는 총 위험(모두 손절되면 계좌의 몇 %가 줄어드는지)과 한도를 보여 줘요 (아래 "총 위험").
     add { e } 규칙을 따라 같은 물량을 한 번 더 얹은 가격 · ad0 1이면 얹으라고 이미 말했거나, 표시하기 전에 규칙이 이미 얹은 것 (스윕4H 숏) ·
     sl 알려 준 손절 · tg 다음 목표(없으면 null) · b0 표시할 때 진행 중이던 봉 [시각, 고가, 저가] · td 할 일 { k 'p' 일부 익절 · 's' 손절 이동 · 'a' 한 번 더 얹고 손절 이동, … } · x 끝남 { w 까닭 sl · tp · end · cl · sw 갈아탐 · ?, p 가격, R, t 시각(초) } · free 1이면 규칙을 그만 따름 · late 1이면 표시하기 전에 규칙으로는 끝난 신호라 적어 둔 손절 · 목표만 봄 */
(() => {
const { esc, store } = LC, SU = LC.scanUi, N = LC.nowSig, SRC = N.SRC;
const SEC = { '5m':300, '15m':900, '1h':3600, '4h':14400, '1d':86400 }, TFN = { '5m':'5분봉', '15m':'15분봉', '1h':'1시간봉', '4h':'4시간봉', '1d':'일봉' };
const nm = s => s.includes(':') ? s.split(':')[1] : s.replace(/^1000/, '').replace(/USDT$/, ''), px = x => LC.fmtPx(x), fin = x => typeof x === 'number' && isFinite(x), EPS = 1e-6;
const sN = (v, n) => { const t = Math.abs(v).toFixed(n); return (+t ? v > 0 ? '+' : '−' : '') + t }, sR = (r, n = 2) => sN(r, n) + 'R', sP = v => sN(v, Math.abs(v) < 10 ? 2 : 1) + '%', sD = v => (v >= 0 ? '+' : '−') + '$' + (Math.abs(v) >= 1e4 ? LC.fmtBig(Math.abs(v)) : Math.abs(v).toFixed(Math.abs(v) >= 100 ? 0 : 2)), cls = v => v >= 0 ? 'up' : 'down';
const hm = t => { const d = new Date(t * 1000 + 324e5), P = n => String(n).padStart(2, '0'); return `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${P(d.getUTCHours())}:${P(d.getUTCMinutes())}` };   /* 한국 시간 */
const held = ms => { const m = Math.max(0, Math.round((Date.now() - ms) / 6e4)); return m < 1 ? '방금' : m < 60 ? `${m}분째` : m < 2880 ? `${Math.round(m / 60)}시간째` : `${Math.round(m / 1440)}일째` };
/* 숫자 뒤 조사: 142.10으로 · 145.2로 */
const ro = p => p + (/[036]$/.test(p) ? '으로' : '로');
const PART = [[1 / 3, '1/3을'], [.5, '절반을'], [.25, '1/4을'], [2 / 3, '2/3를'], [.75, '3/4을'], [.2, '1/5을']], partT = f => { const q = PART.find(x => Math.abs(x[0] - f) < .004); return q ? q[1] : `${Math.round(f * 100)}%를` };
const sideT = r => r.side === 'short' ? '숏' : '롱', rT = R => Math.abs(R) < .05 ? '본전' : sR(R, 1);

/* ── 규칙 계산 ── */
const keyOf = (z, d) => Array.isArray(z.ind) ? z.ind[d < 0 ? 1 : 0] : z.ind;
/* 마지막 봉을 진행 중으로 보고 빼거나 미루는 지표. 마감된 봉 뒤에 방금 열린 봉을 하나 붙여야 마지막으로 마감된 봉까지 계산돼요. 나머지 지표는 마감된 봉만 주면 돼요 */
const TAIL = new Set(['UNI3', 'BSFS', 'BSFL', 'OSB2', 'ALZ', 'VWS']);
/* 받을 봉 수: 그 스캐너가 쓰는 만큼 (알짜 · VWT는 1,500봉이어야 스캐너와 같은 타점이 나와요) */
const deepOf = z => (z && z.P.deep) || 1000;
/* 그 스캐너의 설정으로 한 코인을 계산해서 { open 들고 있는 거래, hist 끝난 거래 }. 자료를 다 못 받았으면 null. g = 찾는 신호 (추세 돌파는 신호마다 진입가가 달라서, 그날 들어간 거래만 따라가요) */
const trades = async (z, s, tf, c, d, g) => { const P = z.P, id = z.id, key = keyOf(z, d), D = LC.IND.DEFS[key], split = R => { if(!R._own) return { open: R._open ? R._open() : [], hist: R._hist ? R._hist() : [] }; const L = R._own(); return { open: L.filter(x => x.open), hist: L.filter(x => !x.open) } };
  if(id === 'sc_bs4'){ try{ await LC.IND.fund.ready(c[0].time) }catch(e){ return null } return { open: LC.IND.BS4.open(c), hist: LC.IND.BS4.hist(c) } }   /* 숏은 시장 펀딩비가 있어야 해요 */
  const p = { ...P.params(), ...(id === 'ews' ? { strict: P.cfg.strict ? 1 : 0 } : id === 'sc_osb' ? { dash:0, surge:0 } : id === 'sc_alz' ? { useF:1 } : {}) };   /* 알짜는 스캐너에서 ◆를 꺼도 들고 있는 ◆는 따라가요 (★는 ◆를 켜든 끄든 같아요) */
  if(id === 'tb'){ const day = Math.floor(Date.now() / 864e5) * 86400; if(+p.reg !== 0 || +p.useShort !== 0 || +p.relMax > 0) await LC.IND.btcReady('1d', day - (1004 + Math.max(+p.maN || 100, +p.momN || 365)) * 86400, day); return split(D.calc(c, p, { one: g }, null)) }
  if(id === 'fs'){ if(+p.filt !== 0) await LC.IND.btcReady('1h'); return split(D.calc(c, p, {}, null)) }
  const v = { market:'futures', sym: s, tf, prec: LC.autoPrec(c[c.length - 1].close), candles: c, lite: id === 'sc_osb' && s !== 'BTCUSDT' }; let R = D.calc(c, p, {}, v);
  for(let g = 0; g < 6 && ((R._st && R._st.wait) || (g < 2 && LC.IND.histBusy && LC.IND.histBusy())); g++){ await LC.IND.histPending(); R = D.calc(c, p, {}, v) }
  await SU.tick(); return (R._st && (R._st.wait || R._st.bad)) || (LC.netCool && LC.netCool()) ? null : split(R) };
/* 표시한 신호와 같은 거래 고르기: 신호 봉과 방향이 같은 것 가운데 종류가 같고 진입가가 가장 가까운 것 */
const pick = (L, g) => L.filter(q => (q.t0 === g.t || q.id === g.t) && q.d === g.d).sort((a, b) => (g.k ? (a.k !== g.k) - (b.k !== g.k) : 0) || Math.abs(a.e - g.e) - Math.abs(b.e - g.e))[0] || null;
/* 끝난 거래가 끝난 때(초): 대개 그 봉이 마감된 때이고, 다르면 지표가 te로 알려 줘요 (새 날 시가에 정리하는 통합의 추세돌파) */
const endOf = (q, sec) => q.te || q.t + sec;
/* 목표에 닿아 일부를 정리한 뒤, 그 봉이 끝날 때까지의 상태 (pb). 그다음 목표(nx)는 진행 중인 봉까지 넣은 계산에서 가져와요 */
const after = (o, nx) => ({ ...o, got: o.got + o.f * (o.tp - o.e) * o.d / o.rk, rem: o.rem - o.f, sl: o.nw || o.ns == null ? o.sl : o.ns, tp: nx ? nx.tp : null, f: nx ? nx.f : 0, ns: nx ? nx.ns : null, st: (o.st || 0) + 1, pb: 1 });

/* 한 신호의 지금 상태: 마감된 봉까지의 계산 { o 들고 있는 거래 · x 끝난 거래 }. rem = 기록에 적힌 남은 물량 (표시한 뒤 처음 보는 거면 null).
   방금 열린 봉에서 들어간 거래는 마감된 봉에는 아직 없고, 일부 익절까지 한 봉이면 그다음 목표가 진행 중인 봉까지 넣어야 나와요.
   처음 볼 때 진행 중인 봉이 이미 손절이나 마지막 목표를 지났으면 over (표시하기 전에 끝난 신호), 앞 목표만 지났으면 그 익절은 지나간 것으로 봐요 */
const stateOf = async (g, s, c, rem) => { const L = c[c.length - 1], shut = c.slice(0, -1), hit = (p, up) => p > 0 && (up ? L.high >= p : L.low <= p); if(TAIL.has(keyOf(g.z, g.d))) shut.push({ time: L.time, open: L.open, high: L.open, low: L.open, close: L.open, volume: 0 });
  const q = await trades(g.z, s, g.tf, shut, g.d, g); if(!q) return null; let o = pick(q.open, g), x = o ? null : pick(q.hist, g), over = false, ahead = !!o && rem != null && rem < o.rem - EPS;
  if(o && rem == null){ const full = o.f >= o.rem - EPS, T = hit(o.tp, g.d > 0); if(hit(o.sl, g.d < 0) || (T && full)) over = true; else if(T) ahead = true }
  if(!over && (ahead || (!o && !x))){ const q2 = await trades(g.z, s, g.tf, c, g.d, g), y = q2 && pick(q2.open, g); if(ahead) o = after(o, y && y.rem < o.rem - EPS ? y : null); else { o = y || null; if(!o && rem == null && q2 && pick(q2.hist, g)) over = true } }
  return { bar: L.time, o, x, over, miss: !o && !x } };

/* ── 손익 ── u = 1R(진입가에서 처음 손절까지), o = 규칙의 지금 상태. 일부를 이미 정리했으면 챙긴 몫과 남은 몫을, 한 번 더 얹었으면 얹은 물량의 손익을 더해요. 규칙을 못 찾았으면 통째로 들고 있다고 봐요 */
const base = r => { const d = r.side === 'short' ? -1 : 1, E = r.entry, u = r.stop > 0 ? Math.abs(E - r.stop) : 0; return { d, E, u: u > E * 1e-7 ? u : null } };
/* 얹은 물량이 가격 p까지 움직인 폭 (얹지 않았으면 0) */
const more = (r, p) => r.add && r.add.e > 0 ? (p - r.add.e) * (r.side === 'short' ? -1 : 1) : 0;
const rNow = (r, o, p) => { const { d, E, u } = base(r); if(!u || !(p > 0)) return null; const A = more(r, p); if(!o) return ((p - E) * d + A) / u; const r0 = r.rem0 || 1, g0 = r.got0 || 0; return (((o.got - g0) * o.rk + (r0 - o.rem) * (o.e - E) * d) / r0 + o.rem / r0 * (p - E) * d + A) / u };
/* 처음 물량의 몇 %인지 (손절가를 안 적었으면 R 대신 이것만) */
const pcOf = (r, R, p) => { const { d, E, u } = base(r); return (R != null && u ? R * u : (p - E) * d + more(r, p)) / E * 100 };
/* 지표가 끝낸 거래(q)의 결과를 내 진입가와 내 1R로. 한 번 더 얹는 규칙은 결과(g)에 얹은 물량까지 들어 있어서, 끝난 가격(x)으로 내가 든 물량만 세요 */
const rEnd = (r, q) => { const { d, E, u } = base(r), r0 = r.rem0 || 1, g0 = r.got0 || 0; return !u ? null : q.x > 0 ? ((q.x - E) * d + more(r, q.x)) / u : ((q.g - g0) * q.rk + r0 * (q.e - E) * d) / r0 / u };
/* 지금 지켜야 할 손절: 내가 적은 손절과 규칙의 손절 가운데 더 가까운 쪽 */
const stopOf = (r, o) => { const own = r.stop > 0 ? r.stop : null, d = r.side === 'short' ? -1 : 1; return !o ? own : own != null && (own - o.sl) * d > 0 ? own : o.sl };

/* ── 총 위험 ── CAP = 한도를 정하지 않았을 때 (계좌의 %). 규모는 달러로 반올림해서 적으니, 화면에 보이는 자리까지 같으면 넘은 것으로 보지 않아요 */
const CAP = 10, pT = v => +v.toFixed(v < 1 ? 2 : 1) + '%', usdT = v => '$' + v.toLocaleString('en-US', { maximumFractionDigits: v < 100 ? 2 : 0 }), overCap = (v, cap) => v > cap + (cap < 1 ? .005 : .05);

const H = LC.held = {
  st: new Map(), busy: false, L: [], raw: null, tk: {}, pq: new Map(), tAt: 0, sAt: 0,   /* tk = 시장마다 실시간 시세가 마지막으로 들어온 때, pq = 따로 받은 가격 */
  get on(){ return !store.get('alertMute', {}).held },
  /* 들고 있는 기록 (일지가 그대로면 다시 읽지 않아요) */
  recs(){ let w = null; try{ w = localStorage.getItem('lc_journal') }catch(e){} if(w !== this.raw){ this.raw = w; this.L = LC.journal.list.filter(r => r.status === 'open' && r.entry > 0 && r.sym) } return this.L },
  get(id){ return this.recs().find(r => r.id === id) },
  /* 기록의 신호 (없거나 이상하면 null). z = 스캐너 */
  sig(r){ const g = r.sig; if(!g || typeof g !== 'object' || r.free) return null; const z = SRC.find(x => x.id === g.src); return z && SEC[g.tf] && g.t > 0 && (r.m || 'futures') === 'futures' ? { src: z.id, z, tf: g.tf, t: +g.t, d: r.side === 'short' ? -1 : 1, e: +g.e || r.entry, k: g.k } : null },
  /* 규칙대로 따라가는 기록이면 그 신호 (표시하기 전에 끝난 신호면 null) */
  rule(r){ return r.late ? null : this.sig(r) },
  /* 스캐너의 신호 하나가 이미 "들어감"으로 표시돼 있는지 */
  find(src, s, d, t){ return this.recs().find(r => { const g = r.sig; return g && g.src === src && r.sym === s && +g.t === t && (r.side === 'short') === (d < 0) }) },
  has(src, s, d, t){ return !!this.find(src, s, d, t) },
  /* 이 스캐너 · 코인 · 방향의 거래를 여기서 지켜보고 있는지 (그 스캐너의 손절 이동 · 종료 알림이 두 번 오지 않게) */
  follows(src, s, d, k){ return this.recs().some(r => { const g = r.sig; return g && !r.free && !r.late && g.src === src && r.sym === s && (r.side === 'short') === (d < 0) && (!k || !g.k || g.k === k) }) },
  save(id, o){ LC.journal.list = LC.journal.list.map(r => r.id === id ? { ...r, ...o, upd: LC.after(r.upd || r.closeAt || r.at) } : r); this.paint(); return this.get(id) },
  /* 지금 가격: 실시간 시세가 들어오는 시장이면 그 값, 멈춰 있으면(현물 차트를 보는 동안의 선물 시세 등) 따로 받은 값 */
  stale(m){ return m !== 'hl' && Date.now() - (this.tk[m] || 0) > 2e4 },
  px(r){ const m = r.m || 'futures', T = LC.app && LC.app.tickers[m], t = T && T[r.sym]; if(!this.stale(m)) return t && +t.c > 0 ? +t.c : null; const q = this.pq.get(m + r.sym); return q && Date.now() - q[1] < 9e4 ? q[0] : null },
  async poll(L){ const S = new Map(L.filter(r => LC.EP[r.m || 'futures'] && this.stale(r.m || 'futures')).map(r => [(r.m || 'futures') + r.sym, r])); await Promise.all([...S].slice(0, 12).map(async ([k, r]) => { try{ const j = await LC.getJSON(`${LC.EP[r.m || 'futures'].rest}/ticker/price?symbol=${encodeURIComponent(r.sym)}`); if(j && +j.price > 0) this.pq.set(k, [+j.price, Date.now()]) }catch(e){} })) },

  /* 다른 탭을 보는 동안에는 브라우저가 타이머를 1분에 한 번까지 늦추지만 실시간 시세는 제때 들어와서, 시세가 들어올 때도 불러요 */
  start(){ if(this.on_) return; this.on_ = 1; const now = Date.now(); this.tk = { futures: now, spot: now }; this.sAt = now; setInterval(() => this.tick(), 3000); setTimeout(() => this.sync(), 5000); setInterval(() => this.sync(), 10000);
    if(LC.bus) LC.bus.on('tickers', d => { const n = Date.now(); if(d && d.market) this.tk[d.market] = n; if(n - this.tAt > 2900) this.tick(); if(n - this.sAt > 11000) this.sync() }) },
  /* 3초마다: 지금 가격이 손절이나 목표에 닿았는지, 화면의 숫자 */
  tick(){ this.tAt = Date.now(); const L = this.recs(); if(!L.length) return; L.forEach(r => { if(!this.rule(r) || this.st.has(r.id)) this.judge(r.id) }); if(N.vis()) this.live() },
  /* 봉이 새로 마감됐으면 다시 계산하고, 아니면 1분마다 진행 중인 봉의 고가 · 저가만 새로 받아요. 하나씩 차례로 */
  async sync(){ this.sAt = Date.now(); if(this.busy || navigator.onLine === false || (LC.netCool && LC.netCool())) return; const L = this.recs(); for(const id of this.st.keys()) if(!L.some(r => r.id === id)) this.st.delete(id); if(!L.length) return; this.busy = true;
    try{ await this.poll(L); for(const r of L){ const g = this.rule(r); if(!g || r.x) continue; const s = this.st.get(r.id), now = Date.now(), sec = SEC[g.tf], cur = Math.floor(now / 1000 / sec) * sec;
        if(!s || (s.bar < cur && now - s.at > 4e3) || now - s.at > 6e4 || s.redo) await this.look(r.id).catch(() => {}) } }finally{ this.busy = false } },
  async look(id){ const r = this.get(id), g = r && this.rule(r); if(!g) return; const c = await LC.scanKl(r.sym, g.tf, deepOf(g.z)), L = c[c.length - 1], old = this.st.get(id); if(c.length < 30) return; let s = old;
    if(!s || s.bar !== L.time || s.redo || (s.miss && Date.now() - s.t0 > 9e4 && s.n < 4)){
      const q = await stateOf(g, r.sym, c, r.rem == null ? null : r.rem); if(!q){ if(old) old.at = Date.now(); return }
      s = { ...q, prev: old && old.bar < L.time ? old.o : old ? old.prev : null, t0: Date.now(), n: old && old.bar === L.time && old.miss ? old.n + 1 : 0 } }
    s.hi = L.high; s.lo = L.low; s.close = L.close; s.at = Date.now(); this.st.set(id, s); this.judge(id); this.paint() },

  /* ── 무슨 일이 생겼는지 ── 기록에 적힌 상태(지난번에 알려 준 것)와 견줘서, 달라졌을 때 한 번만 적고 알려요. 다른 탭이 먼저 적었으면 넘어가요 */
  judge(id){ const r = this.get(id); if(!r || r.x || r.free) return; const g = this.rule(r), s = this.st.get(id) || {}, { d } = base(r), live = this.px(r), p = live || s.close; if(!(p > 0)) return; const sec = g ? SEC[g.tf] : 0;
    if(g && !s.bar) return; let o = s.o || null;
    /* 표시하기 전에 이미 끝난 신호면 규칙은 빼고, 적어 둔 손절 · 목표만 봐요 */
    if(g && (s.over || (s.x && endOf(s.x, sec) * 1000 <= (r.openAt || 0)))){ this.st.delete(id); this.save(id, { late: 1, rem: 1, rem0: 1, got0: 0, sl: undefined, tg: undefined, td: null }); return this.judge(id) }
    if(g && r.rem == null){ const sl = stopOf(r, o); this.save(id, { rem: o ? o.rem : 1, rem0: o && !r.did ? o.rem : 1, got0: o && !r.did ? o.got : 0, ...(sl ? { sl } : {}), tg: o ? o.tp : r.target || null, ...(o && o.ad != null ? { ad0: 1 } : {}), b0: [s.bar, s.hi, s.lo] }); return this.judge(id) }
    /* 지표가 끝낸 거래 */
    if(s.x){ const q = s.x, v = s.prev, xp = q.x > 0 ? q.x : v ? v.e + d * v.rk * (q.g - v.got) / v.rem : null, near = a => a != null && Math.abs(xp - a) < a * 1e-5, R = rEnd(r, q), b = base(r);
      const w = !v ? '?' : q.sw ? 'sw' : near(v.sl) || (xp - v.sl) * d < 0 ? 'sl' : near(v.tp) || (v.tp != null && (xp - v.tp) * d > 0) ? 'tp' : v.end && endOf(q, sec) >= v.end - 1 ? 'end' : 'cl'; return this.done(r, { w, p: w === 'sl' || w === 'tp' ? xp : w === '?' ? q.x > 0 ? q.x : R != null ? b.E + b.d * R * b.u : p : p, R, t: endOf(q, sec) }) }
    if(o){ if(o.rem < r.rem - EPS) return this.part(r, r.rem - o.rem, r.tg, o.sl, o, o.st); const sl = stopOf(r, o);
      if(!(r.sl > 0) && sl > 0){ this.save(id, { sl }); return this.judge(id) }   /* 일지에서 손절을 고친 직후 */
      if(o.ad != null && !r.ad0) return this.addOn(r, sl, o, sec);
      if(!o.pb && r.sl > 0 && (sl - r.sl) * d >= .25 * o.rk - EPS * o.rk) return this.move(r, sl, o); if(!o.pb && (o.tp == null ? null : +o.tp) !== (r.tg == null ? null : +r.tg) && !(r.tg > 0 && o.tp > 0 && Math.abs(o.tp / r.tg - 1) < 1e-9)) this.save(id, { tg: o.tp }) }
    /* 지금 봉에서 닿았는지. 표시하기 전에 찍은 고가 · 저가와, 일부 익절 전에 찍은 고가 · 저가는 세지 않아요 */
    const b0 = r.b0 && r.b0[0] === s.bar ? r.b0 : null, ex = !!s.bar && !(o && o.pb), hi = Math.max(p, ex && !(b0 && s.hi <= b0[1]) ? s.hi : p), lo = Math.min(p, ex && !(b0 && s.lo >= b0[2]) ? s.lo : p);
    const sl = stopOf(r, o), tp = o ? o.tp : r.target, hitS = sl > 0 && (d > 0 ? lo <= sl : hi >= sl), hitT = tp > 0 && (d > 0 ? hi >= tp : lo <= tp);
    /* 규칙이 없는 기록은, 처음 봤을 때 이미 지나 있던 것은 알리지 않고 줄에만 적어요 */
    if(!o){ const k = this.st.get(id) || {}; if(!g) this.st.set(id, k); if(!(hitS || hitT)){ k.ok = 1; k.past = ''; return } if(!k.ok){ k.past = hitS ? 'sl' : 'tp'; return } }
    const now = Math.floor(Date.now() / 1000); if(hitS) return this.done(r, { w:'sl', p: sl, R: rNow(r, o, sl), t: now }); if(!hitT) return;
    if(!o || o.f >= o.rem - EPS) return this.done(r, { w:'tp', p: tp, R: rNow(r, o, tp), t: now });
    s.o = after(o, null); this.part(r, o.f, tp, o.ns == null ? stopOf(r, o) : stopOf(r, { ...o, sl: o.ns }), s.o, (o.st || 0) + 1, o.nw); s.redo = 1; setTimeout(() => this.sync(), 1500) },
  say(r, title, sub, o = {}){ if(!this.on) return; const L = r.side !== 'short', g = r.sig, m = r.m || 'futures', t = `${nm(r.sym)} ${sideT(r)} ${title}`, z = g && this.sig(r) ? { sig: { src: g.src, tf: g.tf, d: L ? 1 : -1, t: +g.t } } : {};
    LC.bigAlert({ tag:'내가 든 것', title: t, sub, dir: o.up == null ? '' : o.up === L ? 'up' : 'down', dirText: L ? '▲ 롱' : '▼ 숏', tone: o.tone || 'alert', sym: r.sym, m, ms: 12000, ...z });
    if(LC.srv && LC.srv.pushSig) LC.srv.pushSig([{ k:'held', sym: r.sym, ...z, text: `📌 ${t}\n${sub}` }]) },
  /* 일부 익절: f = 처음 물량 가운데 정리할 몫, tp = 닿은 목표, sl = 옮길 손절, nw = 손절은 봉이 끝난 뒤에 옮김 */
  part(r, f, tp, sl, o, n, nw){ const was = r.sl, mv = sl > 0 && Math.abs(sl - was) > sl * 1e-9, td = { k:'p', f: f / (r.rem0 || 1), p: tp || null, n: n || 1, ...(mv ? { sl, from: r.td && r.td.from > 0 ? r.td.from : was } : {}), ...(nw && mv ? { nw: 1 } : {}) };
    if(r.td && r.td.k === 'p') td.f += r.td.f; const q = this.save(r.id, { rem: o.rem, sl: sl || was, tg: o.tp == null ? null : o.tp, td }); if(q) this.say(q, `${td.n}차 목표에 닿음`, this.todo(q), { up: true, tone: 'up' }) },
  move(r, sl, o){ const td = r.td && r.td.k === 'p' ? { ...r.td, sl, nw: undefined } : { k:'s', sl, from: r.td && r.td.k === 's' ? r.td.from : r.sl }, q = this.save(r.id, { sl, tg: o.tp == null ? null : o.tp, td }); if(q) this.say(q, `손절 ${r.side === 'short' ? '내리기' : '올리기'}`, this.todo(q) + this.keepT(q, o, sl), { tone: 'pull' }) },
  /* 규칙이 방금 마감된 봉에서 같은 물량을 한 번 더 얹고 손절을 옮겼을 때. 얹었는지는 단추로 물어봐요 */
  addOn(r, sl, o, sec){ const B = LC.IND.BS4.LATE, w = B.r * o.rk, q = this.save(r.id, { sl, ad0: 1, tg: o.tp, td: { k:'a', p: o.ad, sl, lo: o.ad - w, hi: o.ad + w, end: o.mv + sec + B.h * 3600, from: r.sl } }); if(!q) return;
    const { d, u } = base(q), R = rNow(q, o, sl); this.say(q, '한 번 더 얹기', this.todo(q) + (R == null ? '' : ` · 손절에 닿으면 ${rT(R)}, 얹었으면 ${rT(R + (sl - o.ad) * d / u)}`), { tone: 'pull' }) },
  done(r, x){ const q = this.save(r.id, { x: { w: x.w, p: +(+x.p).toPrecision(9), R: x.R == null ? null : +x.R.toFixed(4), t: Math.round(x.t) }, td: null }); if(!q) return; const R = q.x.R, T = { sl: R > .05 ? '옮긴 손절가에 닿음' : R > -.05 ? '본전에서 정리' : '손절가에 닿음', tp: '목표에 닿음', end: '시간이 다 됨', cl: '추세 끝남', sw: '갈아탈 자리', '?': '규칙대로면 끝남' };
    this.say(q, R == null && x.w === 'sl' ? '손절가에 닿음' : T[x.w], this.todo(q), { up: R == null ? x.w === 'tp' : R > 0, tone: (R == null ? x.w === 'tp' : R > 0) ? 'up' : 'down' }) },
  /* 이 손절에 닿으면 몇 R인지 */
  keepT(r, o, sl){ const R = rNow(r, o, sl); return R == null ? '' : ` · 닿으면 ${rT(R)}` },
  /* 할 일을 글로 */
  todo(r){ const x = r.x, t = r.td, at = p => Math.abs(p / r.entry - 1) < 2e-4 ? ' (진입가)' : '';
    if(x){ const late = Date.now() / 1000 - x.t > 600 ? `${hm(x.t)}에 ` : '', res = x.R == null ? '' : ` 결과 ${sR(x.R)}`; return x.w === 'sl' ? `${late}손절가 ${px(x.p)}에 닿았어요.${res}` : x.w === 'tp' ? `${late}목표 ${px(x.p)}에 닿았어요. 모두 정리하면 돼요.${res}` : x.w === 'end' ? `${late}정한 기간이 다 됐어요. 지금 시장가로 정리하세요.${res}` : x.w === 'cl' ? `${late}봉 종가로 규칙이 끝났어요. 지금 시장가로 정리하세요.${res}` : x.w === 'sw' ? `${late}이 코인에서 더 강한 타점이 새로 나왔어요. 규칙은 이 거래를 시장가로 정리하고 새 타점으로 갈아타요.${res}` : `규칙대로면 ${hm(x.t)}에 끝난 거래예요.${res}` }
    if(!t) return ''; const dn = r.side === 'short';
    if(t.k === 'a') return `${px(t.p)}에 같은 물량을 한 번 더 얹고, 두 물량 모두 손절을 ${ro(px(t.sl))} ${dn ? '내리세요' : '올리세요'} · ${Date.now() / 1000 < t.end ? `${hm(t.end)}까지 ${px(t.lo)} ~ ${px(t.hi)} 사이면 늦게 얹어도 돼요. 안 얹어도 손절은 옮기세요` : '얹을 수 있는 시간은 지났어요. 안 얹었으면 손절만 옮기세요'}`;
    if(t.k === 's') return `손절을 ${ro(px(t.sl))} ${dn ? '내리세요' : '올리세요'}${at(t.sl)}${t.from > 0 ? ` · 전에는 ${px(t.from)}` : ''}`;
    return `${t.p ? `${t.n}차 목표 ${px(t.p)}에 닿았어요. ` : ''}처음 물량의 ${partT(t.f)} 정리하${t.sl ? `고 ${t.nw ? '이 봉이 끝나면 ' : ''}손절을 ${ro(px(t.sl))} 옮기세요${at(t.sl)}` : '세요'}` },

  /* ── 화면 ("지금" 탭 맨 위) ── */
  val(r){ const s = this.st.get(r.id), o = s && s.o, p = this.px(r) || (s && s.close), { u } = base(r); if(r.x && r.x.R != null) return { p, R: r.x.R, pc: u ? pcOf(r, r.x.R) : null }; if(!(p > 0) || (!o && this.rule(r) && !s && r.rem != null && r.rem < (r.rem0 || 1) - EPS)) return { p }; const R = rNow(r, r.free ? null : o, p); return { p, R, pc: pcOf(r, R, p) } },
  big: v => v.R != null ? sR(v.R) : v.pc != null ? sP(v.pc) : '…', sub(r, v){ return v.pc == null ? '' : [v.R != null ? sP(v.pc) : '', r.size > 0 ? sD(r.size * v.pc / 100) : ''].filter(Boolean).join(' · ') },
  sum(L){ const V = L.map(r => this.val(r).R).filter(fin); return V.length ? V.reduce((a, b) => a + b, 0) : null },
  row(r){ const v = this.val(r), g = this.sig(r), s = this.st.get(r.id) || {}, o = r.free ? null : s.o, L = r.side !== 'short', sl = r.x || r.free ? null : r.sl > 0 && o ? stopOf(r, o) : r.stop, tp = r.x || r.free ? null : o ? o.tp : r.sig && r.tg !== undefined ? r.tg : r.target, z = g && g.z, f = r.sig && r.sig.f ? ' ' + String(r.sig.f).slice(0, 24) : '';
    const what = z ? `${z.n}${f} · ${TFN[g.tf]}` : r.free ? '규칙 밖에서 들고 있음' : '일지에 적은 기록', at = p => { const R = rNow(r, o, p); return R == null ? '' : ` <i>(${rT(R)})</i>` }, td = this.todo(r), end = o && o.end, soon = end && end - Date.now() / 1000 < Math.max(86400, 3 * SEC[g.tf]);
    /* 손절 · 목표 옆 괄호는 그 가격에 닿으면 몇 R인지 */
    const lv = [sl > 0 ? `<span class="down">손절 ${px(sl)}</span>${at(sl)}` : '', tp > 0 ? `<span class="up">목표 ${px(tp)}</span>${at(tp)}` : ''].filter(Boolean).join(' · '), bt = `<span class="hd-b"><button class="tb-a${r.x ? ' pri' : ''}" data-a="close" title="정리한 가격을 적고 일지에 종료로 남겨요">정리함</button>${r.x ? '<button class="tb-a" data-a="keep" title="규칙과 달리 계속 들고 있어요. 이제부터는 몇 R인지만 보여 줘요">계속 들고 있음</button>' : ''}<button class="tb-a" data-a="edit" title="고치기: 진입가 · 손절가 · 규모를 일지에서 고쳐요" aria-label="고치기">✎</button></span>`;
    const nt = r.x || r.free ? '' : [o && o.cl != null ? `${g && g.src === 'sc_vws' ? '1시간봉' : '일봉'}이 ${px(o.cl)} ${L ? '아래로' : '위로'} 마감하면 정리` : '', soon ? `${hm(end)}까지 안 끝나면 정리` : '', r.late ? '표시하기 전에 규칙으로는 이미 끝난 신호라 손절 · 목표만 봐요' : g && s.miss ? (s.n < 3 ? '규칙 상태를 찾는 중' : '규칙에서 이 거래를 못 찾아 손절 · 목표만 봐요') : '', s.past ? (s.past === 'sl' ? '손절가를 이미 지났어요' : '목표가를 이미 지났어요') : ''].filter(Boolean).join(' · ');
    return `<div class="hd-c${td ? ' do' : ''}" data-h="${esc(r.id)}" title="누르면 이 신호의 차트를 열어요"><div class="hd-1"><b>${esc(nm(r.sym))}</b><span class="${L ? 'up' : 'down'}">${L ? '▲ 롱' : '▼ 숏'}</span><small>${esc(what)}</small><b class="num hd-r ${v.R != null || v.pc != null ? cls(v.R != null ? v.R : v.pc) : 'dim'}">${this.big(v)}</b></div>
      <div class="hd-2"><span>진입 ${px(r.entry)}${r.add ? ` + ${px(r.add.e)}` : ''} · 지금 <b class="hd-px">${v.p ? px(v.p) : '-'}</b> · ${held(r.openAt || r.at)}</span><span class="num hd-u">${this.sub(r, v)}</span></div>${lv ? `<div class="hd-2"><span>${lv}</span>${bt}</div>` : ''}${nt ? `<div class="hd-2 dim">${nt}</div>` : ''}
      ${td ? `<div class="hd-t"><span>${esc(td)}</span>${r.x ? '' : r.td.k === 'a' ? '<button class="tb-a pri" data-a="add" title="얹은 가격을 적으면 두 물량을 더해서 세요">얹었어요</button><button class="tb-a" data-a="ok">손절만 옮겼어요</button>' : `<button class="tb-a" data-a="ok">${r.td.k === 's' ? '옮겼어요' : '했어요'}</button>`}</div>` : ''}${lv ? '' : bt}</div>` },
  /* ── 총 위험 ── 들고 있는 것이 모두 손절되면 계좌의 몇 %가 줄어드는지예요. 하나하나는 작게 걸어도 여럿이 같은 날 손절될 수 있어서 합쳐서 봐요. 한도를 넘기는 새 신호에는 "지금" 탭에서 "한도 초과"를 붙여요 (막지는 않아요) */
  cap(){ const v = +store.get('riskCap', CAP); return v >= .1 && v <= 100 ? v : CAP },
  acct(){ const a = +(store.get('riskCfg', {}) || {}).acct; return a > 0 ? a : 0 },
  /* 규모를 모르는 거래 하나에 거는 위험 (계좌의 %). 돌파는 그 탭의 위험 단계로, 알짜 · VWT는 그 탭에 나온 수량대로, 나머지는 위험 설정의 "한 번에 잃어도 되는 %"로. w = 손절 폭 %, t = 신호 봉, k = 타점 번호 */
  unit(src, d, w, t, k){ if(src === 'tb' && LC.tbScan) try{ const p = LC.tbScan.stake({ d, w, t0: t }).pct; if(p > 0) return p }catch(e){} const z = SRC.find(q => q.id === src), own = z && z.P.risk ? z.P.risk(k) : 0; if(own > 0) return own; const p = +(store.get('riskCfg', {}) || {}).pct; return p > 0 ? p : 1 },
  /* 기록 하나 { pct 손절되면 잃는 계좌의 %, sl 그 손절가, est 규모를 몰라 어림한 것 }. 손절이 본전 위로 올라왔으면 0, 규칙으로 끝나 정리만 남았으면 0. 손절가가 없거나, 규칙을 접고 손절을 지난 채 들고 있으면 셀 수 없어서 null.
     손절을 옮기라고 알렸어도 "옮겼어요"를 누르기 전에는 옛 손절로 세요 */
  riskOf(r){ if(r.x) return { pct: 0 }; const { d, E, u } = base(r), s = this.st.get(r.id) || {}, o = r.free ? null : s.o || null, sl = r.free ? r.stop : r.td && r.td.from > 0 ? r.td.from : o ? stopOf(r, o) : r.sl > 0 ? r.sl : r.stop, p = r.free ? this.px(r) || s.close : 0; if(!u || !(sl > 0) || (p > 0 && (p - sl) * d <= 0)) return null;
    const R = rNow(r, o, sl) * (!o && r.rem > 0 && r.rem0 > 0 ? r.rem / r.rem0 : 1), A = this.acct(), z = r.size > 0 && A > 0, g = r.sig || {}; return { pct: Math.max(0, z ? -r.size * pcOf(r, R, sl) / A : -R * this.unit(r.free ? '' : g.src, d, u / E * 100, +g.t || 0, g.k)), sl, est: !z } },
  /* 모두 합친 것 { n 든 것, pct 합계, miss 셀 수 없는 것, est 어림한 것이 섞임, cap 한도, V 하나씩 [기록, riskOf] } */
  risk(){ const V = this.recs().map(r => [r, this.riskOf(r)]), K = V.filter(x => x[1]); return { n: V.length, pct: K.reduce((a, x) => a + x[1].pct, 0), miss: V.length - K.length, est: K.some(x => x[1].est && x[1].pct > 0), cap: this.cap(), V } },
  /* 이 신호로 새로 들어가면 한도를 넘는지. 넘으면 까닭, 아니면 '' (K = risk()의 답) */
  over(x, K = this.risk()){ if(!(x.sl > 0) || !(x.e > 0)) return ''; const w = (x.rk || Math.abs(x.e - x.sl)) / x.e * 100, a = this.unit(x.by, x.d, w, x.t, x.ks && x.ks[0]); return overCap(K.pct + a, K.cap) ? `지금 든 것이 모두 손절되면 계좌 −${pT(K.pct)}, 이 신호까지 들어가면 −${pT(K.pct + a)}라서 한도 ${pT(K.cap)}를 넘어요` : '' },
  paintRisk(){ const el = N.el && N.el.querySelector('.nw-risk'); if(!el) return; const K = this.risk(), A = this.acct(), ov = overCap(K.pct, K.cap), c = 'nw-risk' + (ov ? ' over' : K.pct > K.cap * .8 ? ' near' : '');
    const h = K.n ? `<span>모두 손절되면 계좌 <b class="num">${K.pct > 0 ? '−' : ''}${pT(K.pct)}</b>${A && K.pct > 0 ? ` <span class="num">(${usdT(A * K.pct / 100)})</span>` : ''}${K.miss ? ` · ${K.miss}개는 못 셈` : ''}</span><span>${ov ? '<b>한도 초과</b> ' : ''}한도 ${pT(K.cap)} ›</span><i class="rk-bar"><i style="width:${Math.min(100, K.pct / K.cap * 100).toFixed(1)}%"></i></i>` : `<span>들어간 신호의 📌를 누르면 총 위험을 세요</span><span>한도 ${pT(K.cap)} ›</span>`;
    if(el._w !== h || el.className !== c){ el._w = h; el.innerHTML = h; el.className = c } },
  /* 총 위험 창: 하나씩 보기와 한도 정하기 */
  riskView(){ const K = this.risk(), A = this.acct(), pc = this.unit(''), line = ([r, k]) => { const L = r.side !== 'short', t = !k ? r.free ? '손절을 지난 채 들고 있어서 못 세요' : '손절가가 없어서 못 세요' : r.x ? '규칙이 끝나서 정리만 남았어요' : `손절 ${px(k.sl)}${k.pct > 0 ? '' : ' · 닿아도 손해가 아니에요'}`; return `<div class="rk-l"><b>${esc(nm(r.sym))}</b><span class="${L ? 'up' : 'down'}">${L ? '▲ 롱' : '▼ 숏'}</span><small>${t}</small><b class="num">${!k ? '?' : (k.pct > 0 ? '−' : '') + pT(k.pct)}</b></div>` };
    LC.modal('총 위험', `<div class="hd-f"><p class="muted">들고 있는 것이 모두 손절되면 계좌가 얼마나 줄어드는지예요. 하나하나는 작게 걸어도, 여럿이 같은 날 손절되면 크게 줄어요.</p><div class="rk-t"><b class="num">${K.pct > 0 ? '−' : ''}${pT(K.pct)}</b><span>${A ? `${usdT(A * K.pct / 100)} · ` : ''}든 것 ${K.n}개</span></div>
      ${K.n ? `<div class="rk-ls">${K.V.slice().sort((a, b) => (b[1] ? b[1].pct : 1e9) - (a[1] ? a[1].pct : 1e9)).map(line).join('')}</div>` : ''}${K.est || !K.n ? `<p class="muted">규모(USDT)를 안 적은 것은 한 번에 ${pT(pc)}씩 건 것으로 세요${LC.tbScan ? ' (돌파는 그 탭의 위험 단계, 알짜 · VWT는 그 탭의 수량)' : ''}. 위험 설정에서 바꿀 수 있어요.</p>` : ''}
      <label>한도 (계좌의 %)<input class="inp num" type="number" step="any" min="0.1" max="100" inputmode="decimal" id="rkC" value="${K.cap}"></label><div class="hd-ch">${[6, 10, 15].map(v => `<button type="button" class="jr-chip" data-c="${v}">${v}%</button>`).join('')}</div><div class="hd-res" id="rkN"></div><div class="row-end"><button class="btn" id="rkS">위험 설정</button><button class="btn pri" id="rkY">닫기</button></div></div>`, (mb, close) => {
      const q = s => mb.querySelector(s), read = () => { const v = parseFloat(q('#rkC').value), good = v >= .1 && v <= 100, n = good ? Math.floor(v / pc + 1e-9) : 0; if(good && v !== this.cap()){ store.set('riskCap', v); try{ N.render() }catch(e){} } q('#rkN').innerHTML = !good ? '<span class="down">0.1에서 100 사이로 넣어 주세요</span>' : `한 번에 ${pT(pc)}씩이면 ${n ? `<b class="num">${n}개</b>까지예요` : '하나도 못 들어가요'}. 넘기는 새 신호에는 "한도 초과"가 붙어요. 주문을 막지는 않아요.` };
      mb.addEventListener('input', read); mb.addEventListener('click', e => { const b = e.target.closest('[data-c]'); if(b){ q('#rkC').value = b.dataset.c; read() } }); q('#rkY').onclick = close; q('#rkS').onclick = () => { close(); LC.riskModal() }; read() }) },
  paint(){ this.paintRisk(); const el = N.el && N.el.querySelector('.nw-held'); if(!el || N.el.hidden) return; const L = this.recs().slice().sort((a, b) => !!(b.x || b.td) - !!(a.x || a.td) || (b.openAt || b.at) - (a.openAt || a.at)); let h = '';
    if(L.length){ const S = this.sum(L), on = this.on; h = `<div class="nw-g hd-g"><b>내가 든 것</b> <span>${L.length}</span><i class="hd-s num ${S == null ? '' : cls(S)}">${S == null ? '' : '합 ' + sR(S, 1)}</i><button class="hb${on ? '' : ' dim'}" data-a="mute" title="손절을 옮기거나 정리할 때 알림${on ? '이 와요. 누르면 꺼요' : '이 꺼져 있어요. 누르면 켜요'}">${on ? '🔔 알림 켜짐' : '알림 꺼짐'}</button></div>${L.map(r => this.row(r)).join('')}` }
    if(this._h !== h || el._w !== h){ this._h = h; el._w = h; el.innerHTML = h; el.hidden = !h } },
  live(){ const el = N.el && N.el.querySelector('.nw-held'); if(!el || el.hidden) return; const L = this.recs(); el.querySelectorAll('[data-h]').forEach(e => { const r = L.find(x => x.id === e.dataset.h); if(!r) return; const v = this.val(r), q = e.querySelector('.hd-r'), t = this.big(v), P = e.querySelector('.hd-px'), U = e.querySelector('.hd-u'); if(q.textContent !== t){ q.textContent = t; q.className = 'num hd-r ' + (v.R != null || v.pc != null ? cls(v.R != null ? v.R : v.pc) : 'dim') } if(v.p && P.textContent !== px(v.p)) P.textContent = px(v.p); const w = this.sub(r, v); if(U.textContent !== w) U.textContent = w });
    const S = this.sum(L), s = el.querySelector('.hd-s'), t = S == null ? '' : '합 ' + sR(S, 1); if(s && s.textContent !== t){ s.textContent = t; s.className = 'hd-s num ' + (S == null ? '' : cls(S)) } },
  click(e){ const b = e.target.closest('[data-a]'), a = b && b.dataset.a, c = e.target.closest('[data-h]'), r = c && this.get(c.dataset.h);
    if(a === 'mute'){ const m = store.get('alertMute', {}); m.held = !m.held; store.set('alertMute', m); if(LC.srv && LC.srv.pushAlerts) LC.srv.pushAlerts(); LC.toast(m.held ? '내가 든 것 알림을 껐어요. 표에는 그대로 보여요' : '손절을 옮기거나 정리할 때 알려 드릴게요', 'ok', 3000); return this.paint() } if(!r) return;
    if(a === 'ok') return void this.save(r.id, { td: null }); if(a === 'add') return this.addForm(r); if(a === 'close') return this.closeForm(r); if(a === 'keep') return void this.save(r.id, { x: null, free: 1, sl: undefined, tg: undefined }); if(a === 'edit') return LC.journal.edit(r);
    const g = r.sig; g && SRC.some(z => z.id === g.src) ? LC.app.openSig({ s: r.sym, src: g.src, tf: g.tf, d: r.side === 'short' ? -1 : 1, t: +g.t }) : LC.journal.goto(r) },

  /* ── 신호 줄의 📌 ── x = 신호 하나(item), I = 그 스캐너의 { name, label, tf } */
  open(x, I){ const r = this.find(x.by, x.s, x.d, x.t); return r ? this.closeForm(r) : this.markForm(x, I) },
  markForm(x, I){ const app = LC.app, L = x.d > 0, z = SRC.find(q => q.id === x.by), pr = app.precOf ? app.precOf(x.s, 'futures') : null, rd = v => pr != null ? +(+v).toFixed(pr) : +(+v).toPrecision(6), now = this.px({ sym: x.s }) || x.close, e0 = rd(x.e), rk = x.rk || Math.abs(x.e - x.sl), e1 = x.e1 || x.e /* 처음 신호가 (한 번 더 얹는 자리에서는 x.e가 얹는 가격) */, first = E => Math.abs(E - e1) <= .5 * rk, safe = rk > 0 && (x.sl - e1) * x.d >= -rk * 1e-6 /* 규칙의 손절이 이미 진입가까지 옮겨진 신호 */, chip = (v, t) => `<button type="button" class="jr-chip" data-v="${v}">${t} ${px(v)}</button>`;
    LC.modal(`${nm(x.s)} ${L ? '롱' : '숏'} 들어감`, `<div class="hd-f"><p class="muted">${esc(z ? z.n : I.name)} · ${TFN[I.tf] || I.tf} 신호예요. 표시해 두면 "지금" 탭 맨 위에서 몇 R인지 보여 주고, 손절을 옮기거나 정리할 때 알려요.</p>
      <label>진입가<input class="inp num" type="number" step="any" min="0" inputmode="decimal" id="hdE" value="${e0}"></label><div class="hd-ch">${chip(e0, x.e1 ? '한 번 더 얹는 자리' : '신호')}${now > 0 ? chip(rd(now), '지금') : ''}${x.e1 ? chip(rd(e1), '처음 신호') : ''}</div>
      <label>손절가<input class="inp num" type="number" step="any" min="0" inputmode="decimal" id="hdS" value="${rd(x.sl)}"></label><label>규모 USDT (선택)<input class="inp num" type="number" step="any" min="0" inputmode="decimal" id="hdZ" placeholder="넣으면 손익 금액도 보여요"></label><div class="hd-ch" id="hdR"></div>
      <label class="chk" id="hdD" hidden><input type="checkbox"><span></span></label><p class="muted" id="hdO" hidden>규칙으로는 이미 끝난 신호예요. 표시하면 손절을 옮기라는 알림 없이, 적은 손절가 · 목표가에 닿을 때만 알려요.</p><div class="hd-res" id="hdQ"></div><div class="row-end"><button class="btn" id="hdN">취소</button><button class="btn pri" id="hdY">들어감으로 표시</button></div></div>`, (mb, close) => {
      let ask = '', ad = 0; const q = s => mb.querySelector(s), val = s => { const v = parseFloat(q(s).value); return v > 0 && isFinite(v) ? v : null };
      const read = () => { const E = val('#hdE'), S = val('#hdS'), bad = !E ? '진입가를 넣어 주세요' : S && (E - S) * x.d <= 0 && !(safe && first(E)) ? `손절가가 진입가 ${L ? '위' : '아래'}에 있어요` : ''; const Z = val('#hdZ'), A = this.acct(), w = S ? Math.abs(E - S) / E * 100 : 0, K = this.risk(), to = K.pct + (Z && A ? Z * w / A : this.unit(x.by, x.d, w, x.t, x.ks && x.ks[0])), kT = !S || (S - E) * x.d >= 0 ? '' : overCap(to, K.cap) ? `<br><span class="down">들어가면 모두 손절될 때 계좌 −${pT(to)}라서 한도 ${pT(K.cap)}를 넘어요</span>` : `<br><span class="dim">들어가면 모두 손절될 때 계좌 −${pT(to)} (한도 ${pT(K.cap)})</span>`; q('#hdQ').innerHTML = bad ? `<span class="down">${bad}</span>` : S ? `손절까지 <b class="num">${w.toFixed(2)}%</b>${kT}` : '<span class="dim">손절가가 없으면 R 대신 %로 보여요</span>'; q('#hdY').disabled = !!bad; if(ask) q('#hdD').hidden = ask === 'add' && !(E && first(E));
        const sz = E && S && LC.riskSize ? LC.riskSize(E, S) : null, rc = store.get('riskCfg', {}); q('#hdR').innerHTML = sz > 0 ? `<button type="button" class="jr-chip" data-z="${Math.round(sz)}" title="Ctrl+K의 위험 설정으로 계산한 규모">위험 ${+rc.pct}% = $${Math.round(sz).toLocaleString('en-US')}</button>` : '' };
      mb.addEventListener('input', read); read(); mb.addEventListener('click', e => { const b = e.target.closest('.jr-chip'); if(!b) return; if(b.dataset.v) q('#hdE').value = b.dataset.v; else q('#hdZ').value = b.dataset.z; read() }); q('#hdN').onclick = close;
      /* 규칙에서 이미 일부를 정리한 신호면 그 익절도 했는지, 한 번 더 얹은 신호면 그것도 했는지 물어보고, 이미 끝난 신호면 그렇다고 알려요 */
      const g = { t: x.t, d: x.d, e: e1, k: x.ks && x.ks.length === 1 ? x.ks[0] : undefined }; if(z) LC.scanKl(x.s, I.tf, deepOf(z)).then(c => c.length < 30 ? null : stateOf({ ...g, z, tf: I.tf }, x.s, c, null)).then(t => { if(!t || !mb.isConnected) return; const o = t.o; if(t.over || t.x) q('#hdO').hidden = false; else if(o && o.rem < 1 - EPS){ ask = 'did'; q('#hdD span').textContent = `규칙대로 ${partT(1 - o.rem).replace(/[을를]$/, '')} 익절까지 이미 했어요` } else if(o && o.ad != null){ ask = 'add'; ad = o.ad; q('#hdD span').textContent = `규칙대로 ${px(ad)}에 같은 물량을 한 번 더 얹었어요` } read() }).catch(() => {});
      q('#hdY').onclick = () => { const E = val('#hdE'), S = val('#hdS'); if(!E) return; const s0 = e1 - x.d * rk, moved = S && rk > 0 && Math.abs(S - s0) > rk * .02 && (S - s0) * x.d > 0 && first(E), yes = ask && !q('#hdD').hidden && q('#hdD input').checked, f = x.f && !(x.e1 && first(E)) ? String(x.f).replace(/ (롱|숏)( [AB]급)?$/, '$2') : '';   /* 이미 옮겨진 손절이면 1R은 처음 손절로 재요 */
        const r = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), at: Date.now(), upd: LC.now(), sym: x.s, m:'futures', tf: I.tf, side: L ? 'long' : 'short', status:'open', lev:1, entry: E, stop: moved ? rd(s0) : S, target: x.tp > 0 ? rd(x.tp) : null, size: val('#hdZ'), openAt: Date.now(), reasons:[], mistakes:[], inds:[I.label], note: x.memo || `${I.name} · ${TFN[I.tf]} ${L ? '롱' : '숏'} 신호 (${hm(x.t)})`,
          sig: { src: x.by, tf: I.tf, t: x.t, d: x.d, e: e1, ...(g.k ? { k: g.k } : {}), ...(f ? { f } : {}) }, ...(!yes ? {} : ask === 'add' ? { add: { e: ad } } : { did: 1 }) };
        if(x.by === 'tb' && LC.tbScan && !LC.tbScan.mine[x.s]){ LC.tbScan.star(x.s, true, x.t); r.star = 1 }   /* 돌파 탭의 내 보유(★)도 같이 표시해요 */
        close(); LC.journal.list = [...LC.journal.list, r]; this.fresh(x.by); const K = this.risk(), ov = overCap(K.pct, K.cap); LC.toast(`${nm(x.s)} ${L ? '롱' : '숏'}을 들고 있는 것으로 표시했어요. ${ov ? `모두 손절되면 계좌 −${pT(K.pct)}라서 한도 ${pT(K.cap)}를 넘었어요` : '누르면 "지금" 탭에서 볼 수 있어요'}`, ov ? 'alert' : 'ok', ov ? 8000 : 5000, () => this.show()); this.look(r.id).catch(() => {}) } }) },
  /* 얹었어요: 얹은 가격을 적으면 그때부터 두 물량을 더해서 세요 */
  addForm(r){ const t = r.td, app = LC.app, pr = app.precOf ? app.precOf(r.sym, r.m || 'futures') : null, rd = v => pr != null ? +(+v).toFixed(pr) : +(+v).toPrecision(6), now = this.px(r), chip = (v, n) => `<button type="button" class="jr-chip" data-v="${v}">${n} ${px(v)}</button>`; if(!t || t.k !== 'a') return;
    LC.modal(`${nm(r.sym)} ${sideT(r)} 한 번 더 얹음`, `<div class="hd-f"><p class="muted">처음과 같은 물량을 얹은 것으로 세요. 손절은 두 물량 모두 ${ro(px(t.sl))} 옮겨 주세요.</p><label>얹은 가격<input class="inp num" type="number" step="any" min="0" inputmode="decimal" id="hdA" value="${rd(t.p)}"></label><div class="hd-ch">${chip(rd(t.p), '규칙')}${now > 0 ? chip(rd(now), '지금') : ''}</div><div class="row-end"><button class="btn" id="hdN">취소</button><button class="btn pri" id="hdY">얹었어요</button></div></div>`, (mb, close) => {
      const q = s => mb.querySelector(s), val = () => { const v = parseFloat(q('#hdA').value); return v > 0 && isFinite(v) ? v : 0 }; mb.addEventListener('input', () => { q('#hdY').disabled = !val() }); mb.addEventListener('click', e => { const b = e.target.closest('.jr-chip'); if(b){ q('#hdA').value = b.dataset.v; q('#hdY').disabled = false } });
      q('#hdN').onclick = close; q('#hdY').onclick = () => { const e = val(); if(!e) return; close(); this.save(r.id, { td: null, add: { e } }) } }) },
  /* 정리함: 마지막으로 정리한 가격을 적으면, 앞서 나눠 정리한 몫과 얹은 물량까지 합친 결과를 일지에 종료로 남겨요 */
  closeForm(r){ const s = this.st.get(r.id), o = r.free ? null : s && s.o, now = this.px(r) || (s && s.close), x = r.x, pr = LC.app.precOf ? LC.app.precOf(r.sym, r.m || 'futures') : null, rd = v => pr != null ? +(+v).toFixed(pr) : +(+v).toPrecision(6), { u, E, d } = base(r), avg = x && x.w === '?', p0 = x ? x.p : now, chip = (v, t) => `<button type="button" class="jr-chip" data-v="${v}">${t} ${px(v)}</button>`, sl = r.sl || r.stop, tp = o ? o.tp : r.tg !== undefined ? r.tg : r.target;
    const part = o && !avg && o.rem < (r.rem0 || 1) - EPS, two = r.add && r.add.e > 0;
    LC.modal(`${nm(r.sym)} ${sideT(r)} 정리`, `<div class="hd-f">${x || r.td ? `<p class="hd-t"><span>${esc(this.todo(r))}</span></p>` : ''}<label>${part ? '남은 물량을 정리한 가격' : avg ? '정리한 가격 (나눠 정리했으면 평균)' : '정리한 가격'}<input class="inp num" type="number" step="any" min="0" inputmode="decimal" id="hdX" value="${p0 > 0 ? rd(p0) : ''}"></label>
      <div class="hd-ch">${now > 0 ? chip(rd(now), '지금') : ''}${sl > 0 ? chip(rd(sl), '손절가') : ''}${tp > 0 ? chip(rd(tp), '목표') : ''}</div><div class="hd-res" id="hdQ"></div><div class="row-end"><button class="btn" id="hdDel" title="실제로는 안 들어갔거나 잘못 누른 표시예요. 일지에서도 지워요">표시 지우기</button><span style="flex:1"></span><button class="btn" id="hdN">취소</button><button class="btn pri" id="hdY">정리함</button></div></div>`, (mb, close) => {
      const q = t => mb.querySelector(t), at = () => { const v = parseFloat(q('#hdX').value); return v > 0 && isFinite(v) ? v : null }, res = v => u ? rNow(r, avg ? null : o, v) : null;
      const read = () => { const v = at(), R = v && res(v), pc = !v ? null : pcOf(r, R, v); q('#hdY').disabled = !v; q('#hdQ').innerHTML = !v ? '<span class="dim">정리한 가격을 넣어 주세요</span>' : `결과 <b class="num ${cls(pc)}">${[u ? sR(R) : '', sP(pc), r.size > 0 ? sD(r.size * pc / 100) : ''].filter(Boolean).join(' · ')}</b> <span class="dim">수수료 빼기 전${part ? ' · 앞서 나눠 정리한 몫까지 합친 값' : two ? ' · 한 번 더 얹은 물량까지 합친 값' : ''}</span>` };
      mb.addEventListener('input', read); read(); mb.addEventListener('click', e => { const b = e.target.closest('.jr-chip'); if(b){ q('#hdX').value = b.dataset.v; read() } }); q('#hdN').onclick = close;
      const unstar = () => { if(r.star && LC.tbScan) LC.tbScan.star(r.sym, false) };
      q('#hdDel').onclick = () => { close(); unstar(); LC.journal.list = LC.journal.list.filter(y => y.id !== r.id); this.fresh(r.sig && r.sig.src); LC.toast('표시를 지웠어요', '', 2500) };
      q('#hdY').onclick = () => { const v = at(); if(!v) return; const R = res(v), pc = pcOf(r, R, v), exit = (part && u) || two ? +Math.max(E * (1 + d * pc / 100), E * .001).toPrecision(8) : v; close(); unstar();
        this.save(r.id, { status:'closed', exit, closeAt: Date.now(), td: null, ...(part || two ? { note: `${r.note ? r.note + '\n' : ''}${part ? `나눠 정리해서 청산가는 평균이에요 (마지막은 ${px(v)})` : `${px(r.add.e)}에 한 번 더 얹은 몫까지 넣어서 청산가는 계산한 값이에요 (실제로는 ${px(v)}에 정리)`}` } : {}) }); this.fresh(r.sig && r.sig.src); LC.toast(`${nm(r.sym)} ${sideT(r)}을 ${u ? sR(R) : sP(pc)}로 정리했다고 일지에 적었어요`, 'ok', 4000, () => LC.app.showPanel('journal')) } }) },
  /* 표시가 바뀌면 그 스캐너 줄의 📌 단추도 다시 그려요 */
  fresh(src){ const z = SRC.find(q => q.id === src); try{ if(z && z.P.el) z.P.render() }catch(e){} try{ N.render() }catch(e){} },
  show(){ LC.panels.find(x => x.id === 'mysc').open(N.id) },
  /* 서버에 걸어 둘 손절 · 목표 알림 (js/server.js의 journalAlerts). 사이트를 닫아 둔 동안 닿으면 무엇을 할지까지 적어요. 값이 바뀌면 새 알림이 되게 id에 가격을 넣어요 */
  alarms(r){ if(r.x || r.free || !this.on) return []; const s = this.st.get(r.id), o = s && s.o, sl = r.sl > 0 ? stopOf(r, { sl: r.sl }) : r.stop, tg = r.tg !== undefined ? r.tg : r.target, L = sideT(r), k = v => (+v).toPrecision(7), f = o && o.f < o.rem - EPS && Math.abs(o.tp / tg - 1) < 1e-6;
    return [...(sl > 0 ? [{ id: `j${r.id}s${k(sl)}`, lv: sl, up: 0, note: `📌 내가 든 ${L} 손절가. 정리하세요 (진입 ${px(r.entry)})` }] : []), ...(tg > 0 ? [{ id: `j${r.id}t${k(tg)}`, lv: tg, up: 1, note: f ? `📌 내가 든 ${L} 목표. ${partT(o.f / (r.rem0 || 1))} 정리${o.ns ? `, 손절은 ${ro(px(o.ns))}` : ''}` : `📌 내가 든 ${L} 목표 (진입 ${px(r.entry)})` }] : [])] }
};
LC.held_ = { trades, stateOf, pick, rNow };   /* 시험용 */
/* 다른 탭에서 표시하거나 정리하면 이 탭의 화면도 */
window.addEventListener('storage', e => { if(e.key === 'lc_journal') H.paint() });
})();
