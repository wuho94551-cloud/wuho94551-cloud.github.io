/* 엘리엇 타점 실데이터 검증: 사이트 코드(dist) 그대로, 봉만 바이낸스 공개 자료(dl.py로 받은 것)로 바꿔 계산해요.
   node tools/ewval/val.js [코인,코인,...]  → EWVAL_RAW/../out.json, 이어서 node tools/ewval/agg.js 로 묶어 봐요.
   타점마다 따로(원본 표의 과거 평균 R과 같은 방식)와 코인마다 한 번에 한 포지션(원본 전략) 두 가지를 다 남겨요. */
const fs = require('fs'), path = require('path'), pw = require('playwright');
const ROOT = path.join(__dirname, '..', '..'), DIST = 'file://' + ROOT + '/dist/', RAW = process.env.EWVAL_RAW || '/tmp/ewval/raw', OUT = path.join(RAW, '..', 'out.json'), mock = require(ROOT + '/tests/mock.js');
const only = process.argv[2] ? process.argv[2].split(',') : null;
(async () => {
  const b = await pw.chromium.launch({ args:['--no-sandbox', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost'] });
  const p = await b.newPage({ viewport:{ width:1400, height:850 } }); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await mock(p);
  await p.addInitScript(() => { try{ localStorage.setItem('lc_tourDone', 'true'); localStorage.setItem('lc_ncCard', 'false') }catch(e){} });
  /* 현물 일봉: 받은 자료 전체 (사이트는 1000개를 받지만, 2020년 봉의 장세를 보려면 더 앞이 필요해요) */
  await p.route(/api\.binance\.com\/api\/v3\/klines\?symbol=(\w+)&interval=1d/, r => { const s = r.request().url().match(/symbol=(\w+)/)[1], f = `${RAW}/spot_1d_${s}.json`;
    const rows = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f)) : []; r.fulfill({ contentType:'application/json', headers:{ 'access-control-allow-origin':'*' }, body: JSON.stringify(rows.map(k => [k[0], String(k[1]), String(k[2]), String(k[3]), String(k[4]), String(k[5]), k[0] + 864e5 - 1, String(k[6])])) }) });
  await p.goto(DIST + 'index.html'); await p.waitForTimeout(3500);
  const files = fs.readdirSync(RAW).filter(f => /^futures_4h_/.test(f)).sort(), out = {};
  for(const f of files){ const sym = f.replace(/^futures_4h_|\.json$/g, ''); if(only && !only.includes(sym)) continue;
    const rows = JSON.parse(fs.readFileSync(path.join(RAW, f))); if(rows.length < 1000) continue;
    const t0 = Date.now(), r = await p.evaluate(async ({ sym, rows }) => { const I = LC.IND, D = I.DEFS.EWS, cc = rows.map(k => ({ time: Math.floor(k[0] / 1000), open: k[1], high: k[2], low: k[3], close: k[4], volume: k[5] }));
      const v = { market: 'futures', sym, prec: LC.autoPrec(cc[cc.length - 1].close), updateInds(){} }; D.calc(cc, D.params, {}, v); await I.histPending(); await new Promise(r => setTimeout(r, 30));
      const ch = D.calc(cc, D.params, {}, v), P = ch._perf, o = { riskPct: .5, mA: 2, mB: .5, mS: 1 };
      /* 타점 하나씩 따로 (원본 표의 "과거 평균 R"과 같은 방식: 다른 포지션과 상관없이) */
      const one = ch._sigs.filter(s => s.code !== 3).map(s => { const x = { ...s, tr: undefined, skip: undefined }, q = I.ewTrades(cc, [x], o), t = q.trades[0] || q.open;
        return { t: cc[s.i].time, code: s.code, L: s.isLong, g: s.grade, gr: s.gr, rg: s.regime, lag: !!s.lag, R: t ? t.R : null, why: t ? (t.why || 'open') : null, st: t && t.stage != null ? t.stage : null, rr1: s.rr1, risk: s.risk / s.entry * 100, inPos: !!s.skip } });
      return { n: cc.length, from: cc[0].time, to: cc[cc.length - 1].time, regime: ch._st.regime, perf: { n: P.n, win: P.win, avgR: P.avgR, sumR: P.sumR, ret: P.ret, mdd: P.mdd, skip: P.skip, open: P.open, A: P.A, B: P.B, S: P.S, code: P.code },
        trades: P.trades.map(t => ({ t: cc[t.i0].time, code: t.code, L: t.isLong, gr: t.gr, R: t.R, why: t.why, m: t.m })), one } }, { sym, rows });
    out[sym] = r; console.log(sym, r.n, 'bars', r.one.length, 'sigs', 'strategy', r.perf.n, r.perf.avgR == null ? '-' : r.perf.avgR.toFixed(2) + 'R', 'ret', r.perf.ret.toFixed(1) + '%', ((Date.now() - t0) / 1000).toFixed(1) + 's') }
  fs.writeFileSync(OUT, JSON.stringify(out)); if(errs.length) console.log('page errors', errs.slice(0, 5));
  await b.close();
})();
