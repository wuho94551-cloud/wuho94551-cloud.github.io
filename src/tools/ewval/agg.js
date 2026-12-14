/* val.js 결과 묶어 보기: 등급 · 타점별 평균 R, 익절1 도달률, 기간(2023년까지 / 2024년부터), 원본 표 값, 코인별 계좌 */
const fs = require('fs'), path = require('path'), DIR = path.join(process.env.EWVAL_RAW || '/tmp/ewval/raw', '..'), O = JSON.parse(fs.readFileSync(path.join(DIR, 'out.json'))), Y24 = Date.UTC(2024, 0, 1) / 1000;
const syms = Object.keys(O), all = []; syms.forEach(s => O[s].one.forEach(x => all.push({ ...x, s })));
const done = all.filter(x => x.why && x.why !== 'open');
const st = L => { const n = L.length; if(!n) return { n: 0 }; const R = L.map(x => x.R).sort((a, b) => a - b), sum = R.reduce((a, b) => a + b, 0);
  return { n, avg: +(sum / n).toFixed(2), med: +R[Math.floor(n / 2)].toFixed(2), win: Math.round(L.filter(x => x.R > 0).length / n * 100), tp1: Math.round(L.filter(x => x.st >= 1).length / n * 100), tp3: Math.round(L.filter(x => x.why === 'tp3').length / n * 100), stop: Math.round(L.filter(x => x.why === 'stop').length / n * 100), sum: +sum.toFixed(1),
    coins: new Set(L.map(x => x.s)).size, weeks: new Set(L.map(x => Math.floor(x.t / 604800))).size } };
const G = { 'A급 ①': x => x.L && x.g === 1 && x.code === 1, 'A급 ②': x => x.L && x.g === 1 && x.code === 2, 'B급 ①': x => x.L && x.g === 2 && x.code === 1, 'B급 ②': x => x.L && x.g === 2 && x.code === 2,
  '등급 없음 롱': x => x.L && x.g === 0, '④ 숏': x => !x.L && x.code === 4, '⑦ 숏': x => !x.L && x.code === 7 };
const ORIG = { 'A급 ①': [2.23, 101, 75], 'A급 ②': [1.85, 143, 38], 'B급 ①': [0.18, 83, 31], 'B급 ②': [0.37, 70, 17], '④ 숏': [0.69, 444, 18], '⑦ 숏': [0.53, 177, 29] };
const rows = Object.entries(G).map(([k, f]) => { const L = done.filter(f); return { k, all: st(L), p1: st(L.filter(x => x.t < Y24)), p2: st(L.filter(x => x.t >= Y24)), orig: ORIG[k] || null } });
console.log('coins', syms.length, 'signals', all.length, 'closed', done.length, 'open', all.length - done.length);
rows.forEach(r => console.log(r.k.padEnd(8), JSON.stringify(r.all), '| ~2023', JSON.stringify({ n: r.p1.n, avg: r.p1.avg, win: r.p1.win }), '| 2024~', JSON.stringify({ n: r.p2.n, avg: r.p2.avg, win: r.p2.win }), '| 원본', JSON.stringify(r.orig)));
/* 전략 방식 (코인마다 한 번에 한 포지션) */
const T = []; syms.forEach(s => O[s].trades.forEach(t => T.push({ ...t, s })));
const sg = { 'A급 롱': t => t.L && t.gr === 1, 'B급 롱': t => t.L && t.gr !== 1, '숏': t => !t.L };
Object.entries(sg).forEach(([k, f]) => { const L = T.filter(f); const n = L.length, sum = L.reduce((a, t) => a + t.R, 0); console.log('전략', k, n, n ? (sum / n).toFixed(2) + 'R' : '-', 'win', n ? Math.round(L.filter(t => t.R > 0).length / n * 100) : '-') });
const per = syms.map(s => ({ s, n: O[s].perf.n, ret: O[s].perf.ret, mdd: O[s].perf.mdd, avg: O[s].perf.avgR })).sort((a, b) => b.ret - a.ret);
console.log('코인별 계좌', per.map(x => `${x.s.replace('USDT', '')} ${x.n}건 ${x.ret.toFixed(1)}% (낙폭 ${x.mdd.toFixed(1)}%)`).join(' / '));
const rets = per.map(x => x.ret).sort((a, b) => a - b); console.log('플러스 코인', per.filter(x => x.ret > 0).length, '/', per.length, '중앙값', rets[Math.floor(rets.length / 2)].toFixed(1) + '%', '최대 낙폭 최악', Math.max(...per.map(x => x.mdd)).toFixed(1) + '%');
/* 연도별 (타점 하나씩) */
const yr = {}; done.forEach(x => { const y = new Date(x.t * 1000).getUTCFullYear(), k = (x.L ? (x.g === 1 ? 'A' : 'B') : 'S'); (yr[y] = yr[y] || { A: [], B: [], S: [] })[k].push(x.R) });
Object.entries(yr).forEach(([y, o]) => console.log(y, Object.entries(o).map(([k, L]) => `${k} ${L.length}건 ${L.length ? (L.reduce((a, b) => a + b, 0) / L.length).toFixed(2) : '-'}R`).join(' · ')));
fs.writeFileSync(path.join(DIR, 'agg.json'), JSON.stringify({ rows, per, yr: Object.fromEntries(Object.entries(yr).map(([y, o]) => [y, Object.fromEntries(Object.entries(o).map(([k, L]) => [k, { n: L.length, avg: L.length ? L.reduce((a, b) => a + b, 0) / L.length : null }]))])), strat: Object.fromEntries(Object.entries(sg).map(([k, f]) => { const L = T.filter(f); return [k, { n: L.length, avg: L.length ? L.reduce((a, t) => a + t.R, 0) / L.length : null, win: L.length ? L.filter(t => t.R > 0).length / L.length * 100 : null }] })), syms }));
