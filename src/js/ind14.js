/* 내 지표: 상대강도 14종목 (RS14). 업로드된 파인 스크립트 "상대강도 14종목 v1.0 (상승장 전용)"을 규칙 그대로 옮긴 것이에요. 한 주에 한 번, 월요일 오전 9시(UTC 0시)에 목록이 바뀌어요.
   1) 비트코인 일봉이 50일선과 200일선 위에서 끝난 다음 월요일에만 시작하고, 아니면 그 주는 쉬어요
   2) 40종목을 "일요일 종가 ÷ 최근 90일 최고 종가"로 줄 세워요 (1에 가까울수록 강한 코인)
   3) 가장 강한 7개는 롱, 가장 약한 7개는 숏. 코인마다 같은 금액
   4) 손절은 월요일 시가에서 일봉 ATR(14, 단순 평균)의 3배. 익절 없이 다음 월요일 오전 9시에 새 목록으로 바꿔요. 목록에 남은 코인은 들고 가되 손절만 새 가격으로 옮겨요
   순위에 쓰는 값은 모두 일요일까지 끝난 일봉으로만 계산해서 주중에 바뀌지 않아요.
   계산(LC.rs14)은 차트 지표와 스캐너의 "상대강도" 탭(js/rsscan.js)이 같이 쓰고, 사이트가 닫혀 있을 때의 월요일 알림은 서버(worker/wuho-api.js의 RS)가 같은 코드로 보내요. */
(() => {
const { DEFS } = LC.IND, { store } = LC, GY = '#787b86', WH = '#e9ecf2', OR = '#FF9800', RD = '#f23645';
/* ── 여기부터 "서버와 같은 곳 끝"까지는 worker/wuho-api.js의 RS와 글자까지 같아야 해요 (시험이 봐요). 고치면 서버에도 그대로 붙여 넣어 주세요 ── */
const DAY = 86400, WK = 7 * DAY, MON = 4 * DAY;   /* MON: 1970년 1월 5일이 월요일 */
/* 원본의 종목 40개: 바이낸스 선물 30일 거래대금 순서 (2026년 12월 23일 기준, 금과 주식 연동 상품 제외). 원본은 석 달에 한 번 새 순위로 바꾸라고 해요 */
const COINS = ['BTC', 'ETH', 'ZEC', 'SOL', 'HYPE', 'XRP', 'EVAA', 'NEAR', 'BNB', 'DOGE', 'BTW', '1000PEPE', 'EDEN', 'STRK', 'INIT', 'ENA', 'FIGHT', 'RIVER', 'SUI', 'ADA', 'POWER', 'TRUMP', 'LINK', 'UNI', 'WLD', 'MMT', 'BLESS', 'SKYAI', 'ZETA', 'TAO', 'AAVE', 'LTC', 'PIEVERSE', 'AVAX', 'WLFI', 'BULLA', 'AT', 'XMR', 'FIL', 'PUMP'];
/* 바꿀 수 있는 값: n 한쪽 종목 수, side 한쪽 합계(계좌의 %), atr 손절(ATR 배수), coins 직접 적은 종목(비우면 위의 40개) */
const DEF = { coins: '', n: 7, side: 25, atr: 3 };
/* 고정 값: 90일 최고 종가를 보고, 60일은 있어야 순위를 매겨요. 거래가 일주일 넘게 끊겼거나 밤사이 가격이 3배 넘게 달라진 곳(코인 교환 · 재상장)이 있으면 그 뒤만 세요. ATR이 시가의 0.3%도 안 되면 거래가 멈춘 코인으로 보고 빼요 */
const LIM = { max: 40, look: 90, min: 60, gap: 7 * DAY, jump: 3, atr: 14, dead: .003 };
const weekT = t => Math.floor((t - MON) / WK) * WK + MON;   /* 그 시각이 든 주의 월요일 0시(UTC, 초) */
/* 적어 둔 종목 읽기: 쉼표 · 띄어쓰기 · 줄바꿈으로 나누고 USDT는 떼요. 비트코인은 장세를 보는 데 꼭 필요해서 빠져 있으면 맨 앞에 넣어요. 40개까지 */
const parse = s => { const L = [...new Set(String(s || '').toUpperCase().split(/[\s,]+/).map(x => x.replace(/(USDT)?(\.P)?$/, '')).filter(x => /^[A-Z0-9]{1,15}$/.test(x)))]; return (L.length && !L.includes('BTC') ? ['BTC', ...L] : L).slice(0, LIM.max) };

/* 한 코인의 그 주 값. c = 일봉(오래된 것부터, 마지막은 진행 중), T = 월요일 0시. 그날 일봉이 없으면(거래 멈춤, 아직 안 옴) null
   s 강도(셀 날이 모자라면 null), a 일요일까지의 ATR, o 월요일 시가 = 진입가, h · l 월요일부터의 고가와 저가, c 지금 가격 (지난주를 볼 때는 그 주의 마지막 종가) */
const weekOf = (c, T) => { let m = c.length - 1; while(m > 0 && c[m].time > T) m--; if(m < 1 || c[m].time !== T) return null;
  let top = 0, n = 0; for(let i = m; i > 0 && n < LIM.look; i--){ const b = c[i - 1], x = c[i]; if(x.time - b.time > LIM.gap || x.open > b.close * LIM.jump || x.open < b.close / LIM.jump) break; top = Math.max(top, b.close); n++ }
  let a = null; if(m >= LIM.atr){ a = 0; for(let i = m - LIM.atr; i < m; i++){ const b = c[i], p = i ? c[i - 1].close : b.low; a += i ? Math.max(b.high - b.low, Math.abs(b.high - p), Math.abs(b.low - p)) : b.high - b.low } a /= LIM.atr }
  let h = -Infinity, l = Infinity, e = m; for(let i = m; i < c.length && c[i].time < T + WK; i++){ h = Math.max(h, c[i].high); l = Math.min(l, c[i].low); e = i }
  return { s: n >= LIM.min ? c[m - 1].close / top : null, a, o: c[m].open, h, l, c: c[e].close } };
/* 비트코인: up = 일요일 종가가 50일선과 200일선 위였는지, need = 오늘 일봉이 이 가격 위로 끝나면 두 선 위 (자료가 모자라면 null) */
const btcOf = (c, T) => { const avg = (k, end) => { if(end + 1 < k) return null; let s = 0; for(let i = end - k + 1; i <= end; i++) s += c[i].close; return s / k }, m = c.findIndex(b => b.time === T) - 1, y = c.length - 2, over = k => { const v = m < 0 ? null : avg(k, m); return v != null && c[m].close > v };
  const a = avg(49, y), b = avg(199, y); return { up: over(50) && over(200), need: a == null || b == null ? null : Math.max(a, b) } };
/* 그 주의 목록. names = 종목(거래대금 큰 순서), W = 이름 → weekOf 값. 강도가 같으면(함께 90일 신고가) 앞에 적힌 코인을 더 강한 것으로 봐요. rank = 강한 순서, on = 거래하는 주인지 (순위를 매긴 코인이 한쪽 종목 수의 세 배는 있어야 해요) */
const listOf = (names, W, up, n) => { const v = (b, i) => W.get(b).s - i * 1e-9, rank = names.map((b, i) => [b, i]).filter(([b]) => { const w = W.get(b); return w && w.s != null && w.a > w.o * LIM.dead }).sort((x, y) => v(...y) - v(...x)).map(x => x[0]), on = !!up && rank.length >= 3 * n;
  return { up: !!up, on, rank, L: on ? rank.slice(0, n) : [], S: on ? rank.slice(-n).reverse() : [] } };
/* 자리 하나 (d 1 롱 · -1 숏, k = ATR 배수): sl 손절가(0 이하면 no = 손절 없이 들고 감), hit 손절에 닿았는지, r 월요일 시가에 들어갔다고 볼 때의 손익 % (닿았으면 손절가 기준) */
const posOf = (w, d, k) => { const sl = w.o - d * k * w.a, hit = d > 0 ? w.l <= sl : w.h >= sl; return { d, e: w.o, sl, no: !(sl > 0), hit, px: w.c, r: d * ((hit ? sl : w.c) / w.o - 1) * 100 } };

/* 목록에서 꺼내기. V = { T 그 주 월요일, C { names, n, side, atr }, now 이번 주 · old 지난주 { W, need, listOf 값 }, miss 못 받은 코인 } */
const nm = b => b.replace(/^1000/, ''), sd = d => d > 0 ? '롱' : '숏', md = t => { const d = new Date((t + 32400) * 1000); return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일` };
const pos = (V, b) => { const d = V.now.L.includes(b) ? 1 : V.now.S.includes(b) ? -1 : 0; return d ? { b, nw: !(d > 0 ? V.old.L : V.old.S).includes(b), ...posOf(V.now.W.get(b), d, V.C.atr) } : null };
const all = V => [...V.now.L, ...V.now.S].map(b => pos(V, b));
/* 지난주에는 있었는데 이번 주 같은 방향 목록에는 없는 코인 [이름, 방향] */
const gone = V => [...V.old.L.filter(b => !V.now.L.includes(b)).map(b => [b, 1]), ...V.old.S.filter(b => !V.now.S.includes(b)).map(b => [b, -1])], goneT = V => gone(V).map(([b, d]) => `${nm(b)} ${sd(d)}`).join(', ');
const each = V => `${+(V.C.side / V.C.n).toFixed(1)}%`;
/* 쉬는 까닭 */
const restT = V => V.now.up ? `순위를 매길 종목이 모자라요 (${V.now.rank.length}개)` : V.now.need == null ? '비트코인 일봉이 모자라서 시작 조건을 볼 수 없어요' : `비트코인 일봉이 ${Math.round(V.now.need).toLocaleString('en-US')} 위로 끝나야 시작해요 (50일선과 200일선 위)`;
/* 월요일 알림 글을 줄마다 (px = 가격을 쓰는 법). 쉬는 주인데 지난주에도 쉬었으면 null */
const textOf = (V, px) => { if(!V.now.on) return V.old.on ? ['상대강도 · 이번 주는 쉬어요', '지난주 목록은 모두 정리하세요', restT(V)] : null;
  const P = all(V), g = goneT(V), line = p => `${p.nw ? '[새로]' : '[유지]'} ${nm(p.b)} ${px(p.e)} · 손절 ${p.no ? '없음' : px(p.sl)}`;
  return [`상대강도 목록 · ${md(V.T)}(월) 오전 9시`, `코인마다 계좌의 ${each(V)}, 다음 월요일 오전 9시에 교체`, '■ 롱 (강한 코인)', ...P.filter(p => p.d > 0).map(line), '■ 숏 (약한 코인)', ...P.filter(p => p.d < 0).map(line), ...(g ? [`■ 정리할 지난주 종목: ${g}`] : []), '[유지]는 들고 가되 손절만 새 가격으로 옮기세요. 지난주에 손절된 코인이면 다시 들어가요',
    ...(V.miss.length ? [`못 받아서 빼고 줄 세운 코인: ${V.miss.map(nm).join(', ')}`] : [])] };
/* ── 서버와 같은 곳 끝 ── */

const pc = (x, n = 1) => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(n) + '%', px = x => LC.fmtPx(x);
const R = LC.rs14 = { COINS, DEF, LIM, WK, weekT, parse, weekOf, btcOf, listOf, posOf, nm, md, pos, all, gone, goneT, each, restT, pc,
  V: null, B: new Map(), pr: null, bad: 0, prog: '',
  /* ── 설정 ── 목록은 어느 차트에서 봐도 하나라서 지표마다가 아니라 한 곳에 둬요 (상대강도 탭에서 바꿔요) */
  cfg(){ const s = store.get('rsCfg', {}) || {}, own = parse(s.coins), num = (v, d, lo, hi) => v === '' || v == null || !isFinite(+v) ? d : Math.max(lo, Math.min(hi, +v)); return { own: own.length > 0, names: own.length ? own : COINS, n: Math.round(num(s.n, DEF.n, 3, 10)), side: num(s.side, DEF.side, 1, 1000), atr: num(s.atr, DEF.atr, 1, 20) } },
  set(q){ store.set('rsCfg', { ...DEF, ...(store.get('rsCfg', {}) || {}), ...q }) },
  key(C = this.cfg()){ return [C.n, C.side, C.atr, ...C.names].join() },
  /* 일봉에서 이번 주(now)와 지난주(old) 목록. 주는 시계가 아니라 비트코인의 마지막 일봉으로 정해요 (오전 9시에 새 일봉이 온 다음부터 새 주) */
  build(B, C){ const bt = B.get('BTC'), T = bt && bt.length ? weekT(bt[bt.length - 1].time) : 0, at = t => { const W = new Map(C.names.map(b => [b, B.has(b) ? weekOf(B.get(b), t) : null])), q = T ? btcOf(bt, t) : {}; return { T: t, W, need: q.need, ...listOf(C.names, W, q.up, C.n) } };
    return { T, C, key: this.key(C), now: at(T), old: at(T - WK) } },
  /* 종목마다 일봉을 받아요 (처음 한 번만 길게, 다음부터는 새 봉만). none = 바이낸스 선물에 없는(아직 거래를 시작하지 않은) 이름, miss = 못 받은 코인(이번 주 일봉을 받아 둔 적이 있으면 그것으로 계산), late = 새 주의 첫 일봉이 아직 안 온 코인 */
  load(){ return this.pr || (this.pr = (async () => { const C = this.cfg(), q = C.names.slice(), B = new Map(), none = [], fail = []; let done = 0; this.prog = `0 / ${q.length}`;
      await Promise.all(Array.from({ length: 6 }, async () => { while(q.length){ const b = q.shift(); try{ const c = await LC.bars('futures', b + 'USDT', '1d', b === 'BTC' ? 230 : 120); if(c.length) B.set(b, c); else none.push(b) }catch(e){ (e && e.message === '400' ? none : fail).push(b) } this.prog = `${++done} / ${C.names.length}`; this.onProg && this.onProg() } }));
      const T = B.has('BTC') ? weekT(B.get('BTC').slice(-1)[0].time) : 0, miss = fail.filter(b => { const o = this.B.get(b); if(T && o && o.some(x => x.time === T)) B.set(b, o); return !B.has(b) });
      if(!T){ this.bad = Date.now(); throw new Error('비트코인 일봉을 못 받았어요') }
      const late = Date.now() / 1000 - T < 900 ? C.names.filter(b => B.has(b) && B.get(b).slice(-1)[0].time === T - DAY) : [];
      this.B = B; this.bad = miss.length ? Date.now() : 0; this.V = { ...this.build(B, C), none, miss, late, at: Date.now() }; return this.V })().finally(() => { this.pr = null; this.prog = '' })) },
  /* 지금 쓸 수 있는 목록 (설정이 바뀌었거나 새 주가 시작됐으면 옛것이라 null) */
  now(){ const V = this.V; return V && V.key === this.key() && V.T >= weekT(Date.now() / 1000 - 60) ? V : null },
  /* 설정만 바꿨으면 받아 둔 일봉으로 바로 다시 계산해요. 처음 보는 코인이 있으면 null (받아야 해요) */
  re(){ const C = this.cfg(), V = this.V, has = L => L.filter(b => C.names.includes(b)); if(!V || C.names.some(b => !this.B.has(b) && !V.none.includes(b) && !V.miss.includes(b))) return null; return this.V = { ...V, ...this.build(this.B, C), none: has(V.none), miss: has(V.miss), late: has(V.late) } },
  /* 기다릴 수 없는 곳(차트): 지금 아는 목록을 주고, 없거나 10분이 지났으면 뒤에서 받은 다음 그 차트를 다시 그려요. 못 받았으면 1분 뒤에 다시 해 봐요 */
  peek(v){ const V = this.now(), old = !V || Date.now() - V.at > 6e5, wait = old && Date.now() - this.bad > 6e4; if(wait && v && !v._rs){ v._rs = true; const end = () => { v._rs = false; if(!v.dead && v.updateInds) v.updateInds(true) }; this.load().then(end, end) } return { V, wait: !V && wait } },

  /* 이번 주 계좌 변화 % (수수료를 빼기 전): 한쪽 종목들의 평균 손익 × 한쪽 합계 */
  acct(V){ const P = all(V), one = d => { const A = P.filter(p => p.d === d); return A.length ? A.reduce((a, p) => a + p.r, 0) / A.length * V.C.side / 100 : 0 }, l = one(1), s = one(-1); return { l, s, t: l + s } },
  /* 바꾸는 날과 그다음 날까지만 정리할 종목을 보여 줘요 */
  early: V => Date.now() / 1000 < V.T + 2 * DAY,
  stopT: p => p.no ? '없음' : px(p.sl), text: V => textOf(V, px) };

/* ───────── 차트 지표 ───────── 이 차트의 코인이 이번 주 목록에 있으면 진입가와 손절 구간을 그리고, 상태판에는 목록과 손익을 보여 줘요 */
function rs14(c, p, st, v){
  const n = c.length, sh = { boxes: [], lines: [], marks: [], texts: [], panel: [] }, P = sh.panel, { V, wait } = R.peek(v), b = v && /USDT$/.test(v.sym || '') ? v.sym.slice(0, -4) : '', out = o => ({ x: [], _sh: sh, _st: { wait: wait ? 1 : 0, ...o } });
  if(!V){ P.push(['상대강도', wait || R.pr ? '40종목의 일봉을 받는 중이에요' : '일봉을 받지 못했어요. 1분 뒤에 다시 해 볼게요', GY]); return out({}) }
  const N = V.now, G = R.goneT(V), tidy = R.early(V) && V.old.on;
  if(!N.on){ P.push(['상대강도', '이번 주는 쉬어요', GY], [N.up ? '까닭' : '시작 조건', R.restT(V), WH]); if(tidy) P.push(['할 일', `지난주 목록은 모두 정리하세요: ${G}`, OR]); return out({ T: V.T, on: 0, need: N.need }) }
  const q = R.pos(V, b), rk = N.rank.indexOf(b) + 1;
  if(q && n){ /* 이 차트가 아는 봉으로도 손절에 닿았는지 봐요 (일봉은 10분마다 받아서) */
    for(let i = n - 1; i >= 0 && c[i].time >= V.T; i--) if(!q.no && (q.d > 0 ? c[i].low <= q.sl : c[i].high >= q.sl)){ q.hit = true; q.r = q.d * (q.sl / q.e - 1) * 100; break }
    if(!q.hit){ q.px = c[n - 1].close; q.r = q.d * (q.px / q.e - 1) * 100 }
    if(c[n - 1].time >= V.T){ let i = n - 1; while(i > 0 && c[i].time > V.T) i--; const t1 = c[i].time, t2 = V.T + WK, s = Math.max(q.sl, 0);
      sh.boxes.push({ t1, t2, hi: Math.max(q.e, s), lo: Math.min(q.e, s), col: RD, a: .13 });
      if(!q.no) sh.lines.push({ t1, t2, p: q.sl, col: RD, a: .7, w: 1, dash: true });
      sh.lines.push({ t1, t2, p: q.e, col: OR, a: 1, w: 2, end: true, label: `상대강도 ${sd(q.d)} ${px(q.e)}\n손절 ${R.stopT(q)}${q.hit ? ' (닿음)' : ''}` }) } }
  P.push(['이번 주 목록', `${md(V.T)}(월) 오전 9시 · 롱 ${N.L.length} · 숏 ${N.S.length}`, WH]);
  P.push(['이 코인', q ? `${sd(q.d)}${q.nw ? ' (새로)' : ''} · 진입 ${px(q.e)} · 손절 ${R.stopT(q)} · ${q.hit ? '손절에 닿음 ' : ''}${pc(q.r)}` : rk ? `목록에 없어요 · 강한 순서로 ${N.rank.length}개 가운데 ${rk}번째` : '순위를 매기는 종목이 아니에요', !q || q.hit ? GY : q.d > 0 ? 'u' : 'd']);
  const A = R.acct(V); P.push(['이번 주 계좌', `${pc(A.t)} (롱 ${pc(A.l)}, 숏 ${pc(A.s)}, 수수료 빼기 전)`, A.t >= 0 ? 'u' : 'd']);
  if(+p.list){ const row = d => R.all(V).filter(x => x.d === d).map(x => `${R.nm(x.b)} ${x.hit ? '손절 ' : ''}${pc(x.r)}`).join(' · '); P.push(['롱 (강한 코인)', row(1), 'u'], ['숏 (약한 코인)', row(-1), 'd']) }
  P.push(['다음 교체', `${md(V.T + WK)}(월) 오전 9시 · 코인마다 계좌의 ${R.each(V)}`, GY]);
  if(tidy && G) P.push(['정리할 지난주 종목', G, OR]);
  return out({ T: V.T, on: 1, d: q ? q.d : 0, e: q ? q.e : null, sl: q ? q.sl : null, hit: q && q.hit ? 1 : 0, r: q ? q.r : null });
}
DEFS.RS14 = { label:'상대강도 14종목 v1.0', overlay:true, params:{ list:1 }, labels:{ list:'상태판에 14종목의 손익 모두 보이기' }, colors:['rgba(0,0,0,0)'], series:[{ key:'x', type:'line', name:'' }], fill:{ kind:'shapes', key:'_sh', color:'#089981', color2:RD, name:'롱 색 / 숏 색' }, title:() => '상대강도 14', calc: rs14, minAll: 0,
  ui:{ bool:['list'], groups:[['표시', ['list'], '목록을 만드는 값(종목, 한쪽 종목 수, 비중, 손절 배수)과 월요일 알림은 내 지표 스캐너의 "상대강도" 탭에서 바꿔요. 어느 차트에서 켜도 같은 목록이에요']] },
  chips: () => [{ k:'tab', label:'목록 보기', tip:'스캐너의 상대강도 탭에서 14종목의 진입가 · 손절 · 손익과 바꿀 것을 봐요' }], chip: () => LC.app.openScan('sc_rs') };
DEFS.RS14.cat = '내 지표'; DEFS.RS14.desc = '상승장 전용 주간 목록: 주요 40종목 가운데 가장 강한 7개는 롱, 가장 약한 7개는 숏 (월요일 오전 9시에 교체). 이 코인이 목록에 있으면 진입가와 손절 구간을 그려요 (4시간봉 권장)';
LC.IND.META.RS14 = [DEFS.RS14.cat, DEFS.RS14.desc];
Object.assign(LC.IND.GUIDE, {
  RS14:{ tf:'4시간봉 권장 (다른 분봉에서도 목록과 값은 같아요). 14종목을 한눈에 보는 표와 월요일 오전 9시 알림은 내 지표 스캐너의 "상대강도" 탭에 있어요. 비트코인 일봉이 50일선과 200일선 위에 있는 상승장에만 써요.',
    col:[[OR, '주황 선 = 월요일 시가 (진입가)'], [RD, '붉은 구간 = 진입가부터 손절가까지, 다음 월요일 오전 9시까지'], [GY, '회색 글자 = 손절에 닿았거나 이번 주 목록에 없는 코인']],
    sig:'월요일 오전 9시에 40종목을 "일요일 종가 ÷ 최근 90일 최고 종가"로 줄 세워서 가장 강한 7개는 롱, 가장 약한 7개는 숏. 코인마다 같은 금액이고 손절은 월요일 시가에서 일봉 ATR(14)의 3배예요. 익절 없이 다음 월요일 오전 9시에 새 목록으로 바꾸고, 목록에 남은 코인은 들고 가되 손절만 새 가격으로 옮겨요. 상장한 지 60일이 안 된 코인과 거래가 멈춘 코인은 빼요.',
    by:'업로드한 파인 스크립트 "상대강도 14종목 v1.0"을 옮긴 것. 원본의 검증(바이낸스 선물 674종목, 상장폐지 포함, 2020년 1월 ~ 2026년 12월, 수수료와 펀딩비 반영)에서는 상승장 146주 평균 +4.3%(롱 합계와 숏 합계를 각각 계좌의 1배로 했을 때. 기본값인 25%면 그 4분의 1), 플러스인 주 74%, 최악의 주 −26%였어요. 원본은 기대를 +3.5% 쪽으로 낮춰 보라고 해요. 상승장이 아닐 때와 규칙을 고를 때 쓰지 않은 2018~2019년(21주 평균 −0.3%)에는 효과가 없었고, 실전 기록은 아직 없어요. 엘리엇 타점과 같은 코인에서 방향이 반대로 겹칠 때가 있어서(지난 거래 243건 가운데 22건), 둘 다 쓰려면 거래소를 헤지 모드로 두세요' } });
if(LC.indPick){ LC.indPick.PRESETS.push({ name:'내 지표 · 상대강도 14종목', desc:'4시간봉에서 켜세요. 이 코인이 이번 주 강한 7개나 약한 7개에 들면 진입가와 손절 구간을 그려요 (상승장 전용).', builtin:true, inds:[{ key:'VOL' }, { key:'RS14' }] });
  const TG = LC.indPick.TAGS; ['내 지표', '상대강도', '순위', '롱', '숏', '타점'].forEach(k => { TG[k] = [...(TG[k] || []), 'RS14'] }) }
})();
