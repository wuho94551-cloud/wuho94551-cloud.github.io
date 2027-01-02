#!/usr/bin/env node
/* 스캐너 성적표 만들기: 스캐너 14개의 규칙을 모두 같은 기간(최근 30일 · 90일 · 1년)에 돌려서, 지난 거래를 하나씩 뽑아 파일 두 개로 적어요.
     rules.json        스캐너마다 기간별 횟수 · 이긴 횟수 · 합계 (사이트 곳곳의 "규칙 성적" 한 줄이 써요, 몇 KB). pick = "오늘 볼 신호"만 거래했을 때 (js/evid.js의 규칙)
     rules-trades.json 지난 거래 목록 (성적 탭의 자세히 보기와 지난 신호 복기가 써요)
   계산은 사이트의 지표 파일(js/ind*.js)을 그대로 불러서 해요. 그래서 차트에 뜨는 타점과 같은 규칙이고, 설정은 기본값이에요.
   시세는 바이낸스가 누구나 받게 공개해 둔 지난 봉 묶음(data.binance.vision의 S3)이에요. 하루치 묶음은 다음 날 저녁(한국 시간 7시쯤)에 올라와서, 성적은 늘 어제나 그제까지예요.
   쓰는 법: node tools/rules.js [--out 폴더] [--cache 폴더] [--to 2026-12-22] [--only sc_bss,tb] [--days 365]
     --since 1798761600 을 붙이면 그 시각(지난번 rules.json의 to)보다 새 시세가 있을 때만 계산해요. 없으면 파일을 만들지 않고 끝내요
     --only로 일부만 계산하면 "오늘 볼 신호"는 세지 않아요 (--pick을 붙이면 고른 것만으로 세요)
   한 번 받은 묶음은 cache 폴더에 두고 다시 써요. */
const fs = require('fs'), path = require('path'), vm = require('vm'), zlib = require('zlib');
const ROOT = path.join(__dirname, '..'), arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d };
const OUT = path.resolve(arg('out', path.join(ROOT, 'data'))), CACHE = path.resolve(arg('cache', '/tmp/rules-cache')), DAYS = +arg('days', 365), ONLY = arg('only', '').split(',').filter(Boolean);
const BASE = process.env.RULES_BASE || 'https://s3-ap-northeast-1.amazonaws.com/data.binance.vision/data/', DAY = 86400, FEE = .1;   /* FEE = 왕복 수수료 % (모든 스캐너에 똑같이. 한 번 더 얹은 거래는 두 물량 모두) */
const SEC = { '5m':300, '15m':900, '1h':3600, '4h':14400, '1d':DAY, '1w':7 * DAY }, sleep = ms => new Promise(r => setTimeout(r, ms)), iso = t => new Date(t * 1000).toISOString().slice(0, 10);
const log = (...a) => console.log(...a);

/* ── 지난 봉 묶음 ── 달이 끝난 것은 한 달치 묶음, 이번 달은 하루치 묶음을 이어 붙여요. 없는 묶음(상장 전)은 빈 목록 */
const unzip = b => { if(b.readUInt32LE(0) !== 0x04034b50) throw new Error('zip이 아니에요'); const m = b.readUInt16LE(8), at = 30 + b.readUInt16LE(26) + b.readUInt16LE(28); let e = b.length - 22; while(e > 0 && b.readUInt32LE(e) !== 0x06054b50) e--;   /* 크기는 끝의 목록에서 읽어요 (앞머리에는 0으로 적힌 묶음도 있어서) */
  const c = b.readUInt32LE(e + 16), n = b.readUInt32LE(c + 20), d = b.subarray(at, at + n); return m === 0 ? d : zlib.inflateRawSync(d) };
const rowsOf = b => { const o = []; for(const l of unzip(b).toString('latin1').split('\n')){ if(!(l.charCodeAt(0) >= 48 && l.charCodeAt(0) <= 57)) continue; const f = l.split(','); let t = +f[0]; if(t > 1e14) t = Math.floor(t / 1000);   /* 현물은 2025년부터 백만분의 1초로 적혀 있어요 */
  o.push([t, f[1], f[2], f[3], f[4], f[5], +f[6], f[7], +f[8], f[9], f[10], '0']) } return o };
let nGet = 0, nHit = 0, nMiss = 0, act = 0; const wait = [], MAXC = 40;
const lock = async () => { if(act >= MAXC) await new Promise(r => wait.push(r)); act++ }, free = () => { act--; const f = wait.shift(); f && f() };
const file = async (rel, late) => { const p = path.join(CACHE, rel), no = p + '.none';
  if(fs.existsSync(p)){ nHit++; return fs.readFileSync(p) } if(fs.existsSync(no)){ nHit++; return null }
  await lock(); try{ for(let k = 0; ; k++){ let r = null, b = null; try{ r = await fetch(BASE + rel); if(r.status === 404){ nMiss++; if(!late){ fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(no, '') } return null }
        if(r.ok) b = Buffer.from(await r.arrayBuffer()) }catch(e){} if(b && b.length > 22){ nGet++; fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p + '.tmp', b); fs.renameSync(p + '.tmp', p); return b }
      if(k >= 5) throw new Error('받지 못했어요: ' + rel + (r ? ' ' + r.status : '')); await sleep(500 * 2 ** k) } } finally{ free() } };
let NOW = 0, TO = 0;   /* TO = 자료의 끝(그날 자정, UTC). 이 시각을 "지금"으로 쳐요 */
const kind = m => m === 'spot' ? 'spot' : 'futures/um';
const month = (m, s, tf, y, mo) => { const ym = `${y}-${String(mo).padStart(2, '0')}`, end = Date.UTC(y, mo, 1) / 1000; return { rel: `${kind(m)}/monthly/klines/${s}/${tf}/${s}-${tf}-${ym}.zip`, from: Date.UTC(y, mo - 1, 1) / 1000, end } };
const day = (m, s, tf, t) => file(`${kind(m)}/daily/klines/${s}/${tf}/${s}-${tf}-${iso(t)}.zip`, t > TO - 4 * DAY);
const BK = new Map(), barsRaw = async (m, s, tf, from) => { const out = [], d0 = new Date(from * 1000), P = []; let y = d0.getUTCFullYear(), mo = d0.getUTCMonth() + 1;
  for(;;){ const M = month(m, s, tf, y, mo); if(M.from >= TO) break; P.push((async () => { if(M.end <= TO){ const b = await file(M.rel, M.end > TO - 12 * DAY); if(b) return rowsOf(b); if(M.end < TO - 12 * DAY) return [] }   /* 지난달 묶음이 아직이면 하루치로 */
      const D = []; for(let t = M.from; t < Math.min(M.end, TO); t += DAY) D.push(day(m, s, tf, t)); return (await Promise.all(D)).flatMap(b => b ? rowsOf(b) : []) })()); if(++mo > 12){ mo = 1; y++ } }
  for(const r of await Promise.all(P)) for(const x of r) if(x[0] >= from * 1000 && x[0] < TO * 1000 && (!out.length || x[0] > out[out.length - 1][0])) out.push(x); return out };
/* 봉 묶음을 한 번만 풀어서 같이 써요. 끝에 "지금 막 열린 봉"을 하나 붙여요 (지표는 마지막 봉을 아직 진행 중이라고 보고 빼니까) */
const bars = async (m, s, tf, from) => { const k = m + '|' + s + '|' + tf, o = BK.get(k); if(o && o.from <= from) return o.pr;
  const pr = barsRaw(m, s, tf, from).then(R => { if(R.length && SEC[tf] <= DAY && R[R.length - 1][0] >= (TO - SEC[tf] * 3) * 1000){ const p = R[R.length - 1][4]; R.push([TO * 1000, p, p, p, p, '0', (TO + SEC[tf]) * 1000 - 1, '0', 0, '0', '0', '0']) } return R }); BK.set(k, { from, pr }); return pr };
/* ── 펀딩비 (스윕4H 숏) ── 정산 기록은 달이 끝나야 한 달치 묶음으로 올라와서, 이번 달은 날마다 올라오는 프리미엄 지수 5분봉으로 계산해요 (바이낸스가 정산하는 식 그대로: 정산 사이 5분봉들을 뒤로 갈수록 무겁게 평균 낸 P에, 0.01% − P를 ±0.05% 안으로 자른 값을 더함).
   2026년 11월 정산 89번을 실제 값과 견줬을 때 코인마다 평균 0.001~0.004% 차이였어요. 정산 간격은 마지막 묶음에 적힌 것을 써요 */
const FK = new Map(), fundRows = s => { if(!FK.has(s)) FK.set(s, (async () => { const from = TO - (DAYS + 200) * DAY, d0 = new Date(from * 1000), P = [], o = []; let y = d0.getUTCFullYear(), mo = d0.getUTCMonth(), h = 8, done = Date.UTC(y, mo, 1) / 1000;
    for(let t = done; t < TO; t = Date.UTC(y, ++mo, 1) / 1000){ const ym = iso(t).slice(0, 7), end = Date.UTC(y, mo + 1, 1) / 1000; P.push([end, file(`futures/um/monthly/fundingRate/${s}/${s}-fundingRate-${ym}.zip`, end > TO - 12 * DAY)]) }
    for(const [end, p] of P){ const b = await p; if(!b) continue; for(const l of unzip(b).toString('latin1').split('\n')){ const f = l.split(','); if(!(+f[0] > 0)) continue; o.push([+f[0], f[2].trim()]); h = +f[1] || h } if(end <= TO) done = end }
    const B = (await Promise.all(Array.from({ length: Math.round((TO - done) / DAY) }, (_, i) => file(`futures/um/daily/premiumIndexKlines/${s}/5m/${s}-5m-${iso(done + i * DAY)}.zip`, done + i * DAY > TO - 4 * DAY)))).flatMap(b => b ? rowsOf(b) : []), G = new Map(), n = h * 3600;
    B.forEach(x => { const k = Math.floor(x[0] / 1000 / n); G.has(k) ? G.get(k).push((+x[1] + +x[4]) / 2) : G.set(k, [(+x[1] + +x[4]) / 2]) });
    [...G].sort((a, b) => a[0] - b[0]).forEach(([k, L]) => { if(L.length < n / 300 * .9) return; let a = 0, w = 0; L.forEach((x, i) => { a += x * (i + 1); w += i + 1 }); const p = a / w; o.push([(k + 1) * n * 1000, String((p + Math.max(-.0005, Math.min(.0005, .0001 - p))) * h / 8)]) }); return o })()); return FK.get(s) };
/* 바이낸스 정산 기록 요청과 같은 모양으로 답해요 (startTime부터 limit개) */
const funding = async u => { const p = new URL(u).searchParams, st = +p.get('startTime') || 0, en = +p.get('endTime') || Infinity, R = await fundRows(p.get('symbol')); return R.filter(x => x[0] >= st && x[0] <= Math.min(en, TO * 1000)).slice(0, +p.get('limit') || 100).map(x => ({ symbol: p.get('symbol'), fundingTime: x[0], fundingRate: x[1] })) };
const toBar = x => ({ time: x[0] / 1000, open: +x[1], high: +x[2], low: +x[3], close: +x[4], volume: +x[5] });

/* ── 사이트의 지표 파일을 불러오기 ── 화면이 없는 곳이라 시세 요청(LC.getJSON)만 위 묶음으로 바꿔 끼워요 */
const load = () => { const RD = Date, D2 = class extends RD { constructor(...a){ a.length ? super(...a) : super(NOW) } static now(){ return NOW } };
  const g = { console, setTimeout, clearTimeout, setInterval: () => 0, clearInterval(){}, URL, URLSearchParams, Intl, performance, Date: D2, MessageChannel, AbortController, Event: class {}, navigator: { userAgent: 'node' }, location: { href: 'https://localhost/', host: 'localhost', search: '', hash: '' } }; g.window = g.self = g.globalThis = g;
  const LS = new Map(); g.localStorage = { getItem: k => LS.has(k) ? LS.get(k) : null, setItem: (k, v) => LS.set(k, String(v)), removeItem: k => LS.delete(k) };
  const el = () => new Proxy(function(){}, { get: (t, k) => k === Symbol.toPrimitive ? () => '' : k === 'style' || k === 'dataset' ? {} : k === 'querySelectorAll' ? () => [] : k === 'querySelector' ? () => null : k === 'length' ? 0 : el(), set: () => true, apply: () => el() });
  g.document = { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: el, addEventListener(){}, removeEventListener(){}, body: el(), documentElement: el(), head: el(), hidden: false, visibilityState: 'visible' };
  g.addEventListener = g.removeEventListener = () => {}; g.requestAnimationFrame = f => setTimeout(f, 0); g.cancelAnimationFrame = clearTimeout; g.matchMedia = () => ({ matches: false, addEventListener(){} });
  const ctx = vm.createContext(g), html = fs.readFileSync(path.join(ROOT, 'index.src.html'), 'utf8'), run = f => vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', f), 'utf8'), ctx, { filename: f });
  run('util.js'); const LC = g.LC; LC.getJSON = u => /\/fundingRate\?/.test(u) ? funding(u) : klines(u); LC.toast = () => {};
  [...html.matchAll(/<script src="js\/(ind(?:icators|\d+)?)\.js"><\/script>/g)].forEach(m => run(m[1] + '.js')); run('evid.js'); return LC };
/* 바이낸스 봉 요청과 같은 모양으로 답해요 (startTime · endTime · limit). 지표가 "지금까지의 1,000봉"을 달라고 하는 큰 시간봉 · 비트코인 자료는 개수를 무시하고 기간 처음보다 200일 앞부터 다 줘요.
   안 그러면 1시간봉은 최근 41일, 4시간봉은 최근 166일만 있어서, 그보다 오래된 신호는 큰 흐름을 모른 채로 세게 돼요 (사이트 차트와 다르게 나와요) */
const klines = async u => { const q = new URL(u), p = q.searchParams, m = q.host === 'api.binance.com' ? 'spot' : 'futures', s = p.get('symbol'), tf = p.get('interval'), lim = +p.get('limit') || 500, sec = SEC[tf]; if(!/klines$/.test(q.pathname) || !s || !sec) throw new Error('404');
  const en = p.has('endTime') ? +p.get('endTime') : Infinity, st = p.has('startTime') ? +p.get('startTime') : null, t1 = Math.min(TO + sec, en / 1000), live = st == null && en === Infinity, far = TO - (DAYS + 200) * DAY, R = await bars(m, s, tf, live ? Math.min(far, Math.floor((t1 - (lim + 3) * sec) / DAY - 31) * DAY) : st != null ? Math.floor(st / 1000) : Math.floor((t1 - (lim + 3) * sec) / DAY - 31) * DAY); if(!R.length) throw new Error('400');
  const L = R.filter(x => x[0] <= en && (st == null || x[0] >= st)); return (st != null ? L.slice(0, lim) : live && L.length > lim ? L.filter((x, i) => i >= L.length - lim || x[0] >= far * 1000) : L.slice(-lim)).map(x => x.slice()) };

/* ── 스캐너마다 ── tf 시간봉, warm 앞에 더 받는 봉 수(지표가 자리를 잡는 구간), coins 스캐너의 기본 코인 목록, run(봉, 코인) = 지표를 돌려 지난 거래 목록 [{ t0 신호 봉, t 끝난 봉, d, e 진입, rk 1R 폭, g 수수료 전 R, tp?, nm?, tf? 스캐너와 다른 시간봉의 신호면, te? 끝난 때가 그 봉의 마감이 아니면 }], kind(거래) 요약에서 따로 셀 종류 (많이 나온 종류부터 적어요) */
const pull = (f, re) => { const m = re.exec(fs.readFileSync(path.join(ROOT, 'js', f), 'utf8')); if(!m) throw new Error(f + '에서 코인 목록을 못 찾았어요'); return m[1] }, listOf = (f, re) => pull(f, re).replace(/['",]/g, ' ').trim().split(/\s+/).map(b => b + 'USDT');
const COINS = { main: listOf('sigal.js', /const COINS = \[([^\]]+)\]/), bs4: listOf('sigal.js', /const BC = \[([^\]]+)\]/), tb: listOf('tbscan.js', /const COINS = \[([^\]]+)\]/), fs: listOf('fscan.js', /const COINS = '([^']+)'/), ew: listOf('ewscan.js', /const COINS = '([^']+)'/), u4: listOf('uscan.js', /B1 = mk\('([^']+)'\)/).slice(0, +pull('uscan.js', /BIG = (\d+)/)) };
const SRC = LC => { const D = LC.IND.DEFS, V = (c, s, tf) => ({ market:'futures', sym: s, tf, prec: LC.autoPrec(c[c.length - 1].close), candles: c }), P = (k, o) => ({ ...D[k].params, ...o });
  /* 지표가 더 받는 중이면(다른 시간봉 · 비트코인) 다 받은 뒤에 다시 계산해요. 스캐너와 같은 방법 */
  const calc = async (key, p, c, v) => { let R = D[key].calc(c, p, {}, v); for(let g = 0; g < 12 && ((R._st && R._st.wait) || LC.IND.histBusy()); g++){ await LC.IND.histPending(); await sleep(0); R = D[key].calc(c, p, {}, v) } if(R._st && R._st.wait) throw new Error('자료가 모자라요'); return R };
  /* 끝난 거래 목록에, 아직 들고 있는 거래(op)를 붙여서. op는 "오늘 볼 신호"의 근거를 셀 때만 써요 */
  const past = (R, f) => { let op = []; try{ op = LC.evid.openOf(R) }catch(e){} return Object.assign(f ? R._hist().filter(f) : R._hist(), { op: f ? op.filter(f) : op }) };
  /* 통합은 4시간봉 신호와 1시간봉 신호(투매 반등)를 따로 돌려서 합쳐요 (js/uscan.js와 같게) */
  const uni = async (c, s) => { const off = { showTbl:0, showZn:0, useAl:0, dep:0 }, A = await ind('UNI3', '4h', { ...off, useMG:0 })(c, s), H = (await bars('futures', s, '1h', TO - (DAYS + 30) * DAY)).map(toBar), M = H.length > 600 ? await ind('UNI3', '1h', { ...off, useT:0, useE:0, useE3:0, useBW:0 })(H, s) : Object.assign([], { op: [] }); return Object.assign([...A, ...M], { op: [...A.op, ...M.op] }) };
  const ind = (key, tf, o) => async (c, s) => past(await calc(key, P(key, o), c, V(c, s, tf))), T = tf => t => LC.IND.btcReady(tf, t, 0);
  return [
    { id:'tb', n:'돌파', tf:'1d', coins: COINS.tb, warm: 520, prep: T('1d'), run: async c => past(D.TBREAK.calc(c, P('TBREAK'), {}, null)) },
    { id:'ews', n:'엘리엇', tf:'4h', coins: COINS.ew, warm: 1500, run: ind('EWS', '4h') },
    { id:'sc_u4', n:'통합', tf:'4h', coins: COINS.u4, warm: 2000, run: uni },
    { id:'sc_alz', n:'알짜', tf:'15m', coins: COINS.main, warm: 3000, kind: x => LC.evid.famOf('sc_alz', '', x.nm) === 'lag' ? '◆' : '★', run: ind('ALZ', '15m', { showTbl:0, bg:0, useAl:0 }) },
    { id:'sc_vws', n:'VWT', tf:'1h', coins: COINS.main.filter(s => s !== 'BTCUSDT'), warm: 3000, run: ind('VWS', '1h', { showTbl:0, bg:0, useAl:0 }) },
    { id:'sc_bs4', n:'스윕4H', tf:'4h', coins: COINS.bs4, warm: 1000, prep: t => LC.IND.fund.ready(t), run: async c => Object.assign(LC.IND.BS4.hist(c, 14400), { op: LC.IND.BS4.open(c, 14400) }) },
    { id:'sc_bsl', n:'스윕롱', tf:'4h', coins: COINS.main, warm: 1000, run: ind('BSFL', '4h') },
    { id:'sc_bws', n:'스윙', tf:'4h', coins: COINS.main, warm: 1500, run: ind('BWS', '4h') },
    { id:'fs', n:'페이드', tf:'1h', coins: COINS.fs, warm: 1500, prep: T('1h'), run: async c => past(D.EFADE.calc(c, P('EFADE'), {}, null)) },
    { id:'sc_bss', n:'스윕숏', tf:'15m', coins: COINS.main, warm: 2000, run: ind('BSFS', '15m') },
    { id:'sc_bwj', n:'파동', tf:'1h', coins: COINS.main, warm: 2000, run: ind('BWJ', '1h') },
    { id:'sc_wyk', n:'와이코프', tf:'15m', coins: COINS.main, warm: 3000, run: ind('WYK5', '15m') },
    { id:'sc_ict', n:'ICT', tf:'5m', coins: COINS.main, warm: 3000, run: ind('ICT3', '5m') },
    { id:'sc_osb', n:'과매도', tf:'15m', coins: COINS.main, warm: 3000, run: async (c, s, btc) => past(await calc('OSB2', P('OSB2', { dash:0, surge:0 }), c, { ...V(c, s, '15m'), btc, lite: s !== 'BTCUSDT' }), x => x.nm === 'A') }] };

const r = (x, n) => +x.toFixed(n), p8 = x => +(+x).toPrecision(7);
/* 기간마다 묶어 세기. n 횟수, w 이긴 횟수, r 합, dd 가장 깊은 낙폭(R), up · dn 상승장 · 하락장에 나온 신호의 [횟수, 합], c 기간을 24칸으로 나눠 칸마다 그때까지의 합 (작은 그림용) */
const NC = 24, sum = (T, to, days, isUp) => { const lo = to - days * DAY, L = T.filter(x => x.t >= lo).sort((a, b) => a.t - b.t), c = new Array(NC).fill(null), up = [0, 0], dn = [0, 0]; let s = 0, pk = 0, dd = 0, w = 0;
  L.forEach(x => { s += x.R; if(x.R > 0) w++; pk = Math.max(pk, s); dd = Math.max(dd, pk - s); const b = isUp(x.t0); if(b !== undefined){ const m = b ? up : dn; m[0]++; m[1] += x.R } c[Math.min(NC - 1, Math.floor((x.t - lo) / (days * DAY / NC)))] = s });
  for(let i = 0, v = 0; i < NC; i++) c[i] = r(v = c[i] == null ? v : c[i], 1);
  return { n: L.length, w, r: r(s, 1), dd: r(dd, 1), up: [up[0], r(up[1], 1)], dn: [dn[0], r(dn[1], 1)], c } };

(async () => { const t0 = Date.now(), real = Math.floor(Date.now() / 1000);
  /* 자료의 끝: 비트코인 하루치 묶음이 올라와 있는 마지막 날까지 (--to로 정할 수도 있어요) */
  const need = [['5m', COINS.main], ['15m', COINS.main], ['1h', [...COINS.main, ...COINS.fs, ...COINS.u4]], ['4h', [...COINS.ew, ...COINS.u4]], ['1d', COINS.tb]].flatMap(([tf, L]) => [...new Set(L)].map(s => [s, tf])), has = (s, tf, t) => file(`futures/um/daily/klines/${s}/${tf}/${s}-${tf}-${iso(t)}.zip`, true).then(b => !!b);
  if(arg('to')) TO = Date.parse(arg('to') + 'T00:00:00Z') / 1000; else { TO = Math.floor(real / DAY) * DAY + DAY; for(let k = 0; k < 6; k++){ TO -= DAY; if(!await has('BTCUSDT', '5m', TO - DAY)) continue;   /* 올라오는 중이라 아직 없는 코인이 있으면 하루 앞까지만 써요 (그 전날도 없으면 거래가 끝난 코인) */
      const miss = await Promise.all(need.map(async ([s, tf]) => !await has(s, tf, TO - DAY) && await has(s, tf, TO - 2 * DAY))), n = miss.filter(Boolean).length; if(!n) break; log(`${iso(TO - DAY)} 묶음이 아직 다 안 올라왔어요 (${n}개)`) } }
  if(+arg('since', 0) >= TO){ log(`새 시세가 없어요 (지난번 계산도 ${iso(TO)} 0시까지). 이번은 건너뛰어요`); return }
  NOW = TO * 1000 + 6e4; const LC = load(), S = SRC(LC).filter(x => !ONLY.length || ONLY.includes(x.id)), out = { v: 1, to: TO, at: real, days: DAYS, fee: FEE, r0: 0, reg: '', src: {} }, all = { v: 1, to: TO, at: real, coins: [], src: {} }, ci = new Map(), cix = s => { if(!ci.has(s)){ ci.set(s, all.coins.length); all.coins.push(s) } return ci.get(s) };
  /* 날마다의 장세: 전날 비트코인 일봉 종가가 100일 평균 위면 상승장 (추세 돌파 · "지금" 탭과 같은 기준). reg = r0번째 날(1970년부터 센 날)부터 하루에 한 글자씩. 기간 전에 들어간 거래도 있어서 앞을 넉넉히 적어요 */
  const BD = (await bars('futures', 'BTCUSDT', '1d', TO - (DAYS + 420) * DAY)).map(toBar), UP = new Map(); for(let i = 100; i < BD.length; i++){ let a = 0; for(let j = i - 100; j < i; j++) a += BD[j].close; UP.set(BD[i].time / DAY, BD[i - 1].close > a / 100) }
  const isUp = t => UP.get(Math.floor(t / DAY)); out.r0 = Math.min(...UP.keys()); for(let d = out.r0; d <= TO / DAY; d++) out.reg += UP.get(d) ? '1' : '0';
  log(`자료: ${iso(TO - DAY)}까지 · 최근 ${DAYS}일 · 상승장 ${[...out.reg.slice(-DAYS - 1, -1)].filter(x => x === '1').length}일`);
  const net = x => r(x.g - FEE / 100 * (x.e + (x.ad || 0)) / x.rk, 2), row = x => [cix(x.s), x.t0 / 60, (x.t - x.t0) / 60, x.d, p8(x.e), p8(x.rk), r(x.R, 2), x.nm || '', ...(x.tp > 0 ? [p8(x.tp)] : [])];
  const EV = [];   /* "오늘 볼 신호"를 셀 거래들 (끝난 것과 아직 들고 있는 것) */
  for(const D of S){ const t1 = Date.now(), from = Math.floor((TO - DAYS * DAY - D.warm * SEC[D.tf]) / DAY) * DAY, T = []; let bad = [], nc = 0; if(D.prep) await D.prep(from); const btc = D.id === 'sc_osb' ? (await bars('futures', 'BTCUSDT', D.tf, from)).map(toBar) : null; let ms = 0;
    const B = D.coins.map(s => bars('futures', s, D.tf, from).catch(e => { log(s, e.message); return [] }));   /* 받기는 한꺼번에, 계산은 하나씩 */
    for(let i = 0; i < D.coins.length; i++){ const s = D.coins[i], c = (await B[i]).map(toBar); if(c.length < 100){ bad.push(s); continue } if(c[c.length - 1].time < TO - 3 * SEC[D.tf]){ bad.push(s); continue }
      const a = Date.now(); try{ const L = await D.run(c, s, btc); nc++;
        if(!LC.evid.OUT.has(D.id)) [...L, ...(L.op || [])].forEach(x => { if(!(x.e > 0) || !(x.rk > 0) || !(x.t0 > 0) || (x.t != null && x.t < TO - (DAYS + 20) * DAY)) return; const fam = LC.evid.famOf(D.id, '', x.nm), tf = x.tf || D.tf, hist = x.t != null && !x.open && isFinite(x.g); EV.push({ s, src: D.id, fam, d: x.d, at: LC.evid.atOf(fam, tf, x.t0), end: hist ? x.te || x.t + SEC[tf] : null, t0: x.t0, t: hist ? x.t : null, e: x.e, rk: x.rk, nm: x.nm, tp: x.tp, R: hist ? net(x) : null }) });
        L.forEach(x => { if(!(x.t >= TO - DAYS * DAY) || !(x.rk > 0) || !(x.e > 0) || !isFinite(x.g)) return; T.push({ s, ...x, R: net(x) }) }) }catch(e){ bad.push(s); log(D.id, s, e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e) } ms += Date.now() - a }
    T.sort((a, b) => a.t - b.t || (a.s < b.s ? -1 : 1));
    const PDS = [30, 90, 365].filter(d => d <= DAYS); out.src[D.id] = { tf: D.tf, c: nc, p: Object.fromEntries(PDS.map(d => [d, sum(T, TO, d, isUp)])) };
    if(D.kind) out.src[D.id].k = Object.fromEntries([...new Set(T.map(D.kind))].sort((a, b) => T.filter(x => D.kind(x) === b).length - T.filter(x => D.kind(x) === a).length).map(k => [k, Object.fromEntries(PDS.map(d => { const L = T.filter(x => D.kind(x) === k && x.t >= TO - d * DAY); return [d, [L.length, L.filter(x => x.R > 0).length, r(L.reduce((a, x) => a + x.R, 0), 1)]] }))]));
    all.src[D.id] = { tf: D.tf, T: T.map(row) };
    const q = out.src[D.id].p; log(`${D.n.padEnd(5)} ${D.tf.padEnd(3)} 코인 ${nc}/${D.coins.length} · ` + Object.entries(q).map(([d, z]) => `${d}일 ${z.n}회 ${z.n ? Math.round(z.w / z.n * 100) + '%' : '-'} ${z.r >= 0 ? '+' : ''}${z.r}R`).join(' · ') + ` · 계산 ${(ms / 1000).toFixed(1)}초, 모두 ${((Date.now() - t1) / 1000).toFixed(1)}초${bad.length ? ' · 빠짐 ' + bad.join(' ') : ''}`);
    for(const k of [...BK.keys()]) if(!/BTCUSDT/.test(k)) BK.delete(k) }
  if(!ONLY.length || process.argv.includes('--pick')){ const Q = LC.evid.picks(EV).filter(x => x.t != null && x.t >= TO - DAYS * DAY); out.src.pick = { tf: '', c: new Set(Q.map(x => x.s)).size, p: Object.fromEntries([30, 90, 365].filter(d => d <= DAYS).map(d => [d, sum(Q, TO, d, isUp)])) };
    /* 거래 목록은 다른 스캐너와 같은 모양에, 어느 스캐너의 신호였는지를 열 번째 칸에. op = 고를 때 같이 본 "아직 들고 있는 거래" [코인, 확정된 때(분), 방향, 규칙] (위의 거래 목록들에는 끝난 거래만 있어서) */
    all.src.pick = { tf: '', T: Q.sort((a, b) => a.t - b.t || (a.s < b.s ? -1 : 1)).map(x => { const o = row(x); if(o.length < 9) o.push(0); return [...o, x.src] }), op: EV.filter(x => x.end == null).map(x => [cix(x.s), x.at / 60, x.d, x.fam]) };
    log('오늘 볼 신호 · ' + Object.entries(out.src.pick.p).map(([d, z]) => `${d}일 ${z.n}회 ${z.n ? Math.round(z.w / z.n * 100) + '%' : '-'} ${z.r >= 0 ? '+' : ''}${z.r}R`).join(' · ')) }
  fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, 'rules.json'), JSON.stringify(out)); fs.writeFileSync(path.join(OUT, 'rules-trades.json'), JSON.stringify(all));
  log(`끝: ${((Date.now() - t0) / 1000).toFixed(0)}초 · 새로 받음 ${nGet} · 받아 둔 것 ${nHit} · 없는 묶음 ${nMiss} · ${fs.statSync(path.join(OUT, 'rules.json')).size} / ${fs.statSync(path.join(OUT, 'rules-trades.json')).size} 바이트`) })().catch(e => { console.error(e); process.exit(1) });
