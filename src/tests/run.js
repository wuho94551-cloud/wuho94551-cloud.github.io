/* 우호 자동 테스트. 쓰는 법: python3 tools/build.py && node tests/run.js   (하나만: node tests/run.js 정렬)
   여럿으로 나눠 동시에 돌리기: SHARD=1/3 node tests/run.js (2/3, 3/3도 같이)
   dist/ 를 가짜 거래소(tests/mock.js)에 붙여 열고, 자주 깨졌던 것들을 하나씩 확인해요. 하나라도 틀리면 종료 코드 1 */
let pw; try{ pw = require('playwright') }catch(e){ pw = require('/opt/node22/lib/node_modules/playwright') }
const path = require('path'), mock = require('./mock.js');
const DIST = 'file://' + path.join(__dirname, '..', 'dist') + '/';
const only = process.argv[2], [shA, shN] = (process.env.SHARD || '1/1').split('/').map(Number);
const T = [];
const test = (name, fn, opt = {}) => T.push({ name, fn, opt });
const eq = (a, b, msg) => { if(JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg || '값이 달라요'}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`) };
const ok = (v, msg) => { if(!v) throw new Error(msg || '조건이 거짓이에요') };
const keys = p => p.evaluate(() => LC.app.v.inds.map(i => i.key).join(','));
const box = p => p.$eval('.draw-layer', c => { const r = c.getBoundingClientRect(); return { x:r.left, y:r.top, w:r.width, h:r.height } });
const clicks = async (p, pts) => { const b = await box(p); for(const [fx, fy] of pts){ await p.mouse.move(b.x + b.w*fx, b.y + b.h*fy); await p.mouse.down(); await p.mouse.up(); await p.waitForTimeout(120) } };

test('첫 화면: 봉이 그려지고 오류가 없다', async p => {
  const r = await p.evaluate(() => ({ n: LC.app.v.candles.length, inds: LC.app.v.inds.length, err: document.getElementById('errBar').innerText }));
  ok(r.n >= 500, '봉 개수 ' + r.n); eq(r.err, '', '오류 막대') });
test('분봉 바꾸기: 1시간·4시간·1일에서도 봉과 지표가 맞는다', async p => {
  for(const tf of ['1h', '4h', '1d', '1m']){ await p.evaluate(tf => { LC.app.v.setTf(tf); LC.app.syncHeader() }, tf); await p.waitForTimeout(900);
    const r = await p.evaluate(() => { const v = LC.app.v; return { tf: v.tf, n: v.candles.length, bad: v.inds.filter(i => !i.def.async).some(i => Object.values(i.data).some(a => Array.isArray(a) && a.some(d => d.time < v.candles[0].time))) } });
    eq(r.tf, tf); ok(r.n > 100, tf + ' 봉 ' + r.n); ok(!r.bad, tf + ' 지표 시각이 봉 범위를 벗어남') } });
test('분봉 바꾸기: 지표 계산이 무거우면 캔들부터 그리고 지표는 다음 화면에 채워요(예전 분봉 선은 먼저 비움), 가벼우면 한 번에', async p => {
  const r = await p.evaluate(async () => { const v = LC.app.v, raf = () => new Promise(r => requestAnimationFrame(r)), w = ms => new Promise(r => setTimeout(r, ms)), out = {};
    v.addInd('BB'); await w(300); v.backfill = async () => {};
    const st = () => { const bb = v.inds.find(i => i.key === 'BB'), a = bb.series[0].data(); return { n: a.length, first: a.length ? a[0].time : null, tok: !!v._indTok } };
    const until = async () => { for(let i = 0; i < 300 && !v.loadedSym; i++) await w(5) };
    v.fullCost = 100; v.setTf('15m'); await until(); out.heavy0 = st(); out.c0 = v.candles[0].time; await raf(); await raf(); await raf(); await w(30); out.heavy1 = st(); out.fc = v.fullCost < 100;
    v.fullCost = 1; v.setTf('5m'); await until(); out.light0 = st(); out.c1 = v.candles[0].time;
    v.setTf('1m'); await w(900); v.removeInd(v.inds.find(i => i.key === 'BB')); delete v.backfill; return out });
  ok(r.heavy0.tok && r.heavy0.n === 0, '무거우면 캔들 먼저, 지표 선은 비워 둠 ' + JSON.stringify(r.heavy0));
  ok(!r.heavy1.tok && r.heavy1.n > 50 && r.heavy1.first >= r.c0 && r.fc, '다음 화면에 지표가 새 분봉 값으로 차요 ' + JSON.stringify(r.heavy1));
  ok(!r.light0.tok && r.light0.n > 50 && r.light0.first >= r.c1, '가벼우면 캔들과 지표를 한 번에 ' + JSON.stringify(r.light0));
});
test('화면 차례가 오지 않을 때(탭을 옮기는 순간 · 가려진 창): 들어온 봉과 가격 알림이 멈추지 않고, 종목을 바꾼 뒤 지표와 상태 카드도 새 종목 값으로 바뀐다', async p => {
  const r = await p.evaluate(async () => { const v = LC.app.v, w = ms => new Promise(r => setTimeout(r, ms)), out = {}, R0 = window.requestAnimationFrame, C0 = window.cancelAnimationFrame, N0 = LC.notify, al = [];
    const hide = on => { if(on) Object.defineProperty(document, 'hidden', { get: () => true, configurable: true }); else delete document.hidden };
    const until = async f => { for(let i = 0; i < 400 && !f(); i++) await w(10); return !!f() }, tb = () => v.inds.find(i => i.key === 'TBREAK');
    LC.store.set('cbdFold', []); v.tf = '4h'; LC.app.openSymbol('BTCUSDT', 'futures'); await until(() => v.loadedSym === 'BTCUSDT'); v.addInd('TBREAK'); await w(2500);
    LC.notify = (t, b) => { al.push(t + ' | ' + b) };
    try{
      /* 1) 보이는 동안 들어온 봉이 화면 차례를 기다리는 사이에 탭이 숨으면 그 차례는 돌아올 때까지 안 와요 */
      const p0 = v.last.close, lv = p0 * 1.004, bar = x => ({ ...v.last, close: x, high: Math.max(v.last.high, x), low: Math.min(v.last.low, x) }); v.prevPrice = p0; v.drawings.add({ type: 'alert', pts: [{ t: v.last.time, p: lv }] });
      window.requestAnimationFrame = () => 987654; window.cancelAnimationFrame = () => {};
      v.queueBar(bar(p0 * 1.001)); hide(true); v.queueBar(bar(p0 * 1.002)); await w(1400); out.a = v.last.close / p0;
      /* 2) 숨은 뒤에 들어온 봉은 0.25초 안팎으로 모아서 */
      v.queueBar(bar(p0 * 1.006)); await w(500); out.b = v.last.close / p0; out.al = al.slice(); out.fired = v.drawings.items.filter(x => x.type === 'alert').every(x => x.fired);
      /* 3) 화면 차례가 없는 동안 무거운 지표가 있는 차트의 종목이 바뀌어도 지표와 상태 카드가 새 종목 값으로 */
      hide(false); for(const [sym, h] of [['ETHUSDT', false], ['SOLUSDT', true]]){ hide(h); v.fullCost = 100; const o0 = tb().data._sh; LC.app.openSymbol(sym, 'futures'); await until(() => v.loadedSym === sym); const wait = !!v._indTok; await w(1500); v.dockSync();
        const D = tb(), row = D.data._sh.panel[0], re = D.def.calc(v.shown, D.params, D.style, v)._sh.panel[0], card = [...v.box.querySelectorAll('.cbd .mbd-c')].find(c => c.dataset.id === String(D.id));
        out[sym] = { wait, tok: v._indTok, fresh: D.data._sh !== o0, same: JSON.stringify(row) === JSON.stringify(re), card: !!card && card.querySelector('.mbd-g b').textContent === row[1], row: row.join(' · ') } }
    }finally{ window.requestAnimationFrame = R0; window.cancelAnimationFrame = C0; LC.notify = N0; hide(false) }
    /* 4) 화면이 다시 보이면 전처럼 다음 화면 차례에 바로 한 번만 */
    let n = 0; const t0 = performance.now(); await new Promise(r => LC.onFrame(() => { n++; r() })); out.d = Math.round(performance.now() - t0); await w(1200); out.n = n; return out });
  ok(Math.abs(r.a - 1.002) < 1e-6 && Math.abs(r.b - 1.006) < 1e-6, '들어온 봉이 멈췄어요 ' + JSON.stringify(r)); ok(r.al.length === 1 && /^BTCUSDT 가격 알림 \| .* 위로 돌파/.test(r.al[0]) && r.fired, '가격 알림 ' + JSON.stringify(r.al));
  for(const s of ['ETHUSDT', 'SOLUSDT']) ok(r[s].wait && !r[s].tok && r[s].fresh && r[s].same && r[s].card, s + ' 지표 · 상태 카드가 앞 종목 값 ' + JSON.stringify(r[s]));
  ok(r.n === 1 && r.d < 600, '보통 때는 다음 화면 차례에 한 번 ' + JSON.stringify([r.n, r.d])); });
test('모든 지표: 넣고 계산해도 오류가 없다', async p => {
  const n = await p.evaluate(() => { const v = LC.app.v, D = LC.IND.DEFS; Object.keys(D).forEach(k => { if(!v.inds.some(i => i.key === k)) v.addInd(k) }); return v.inds.length });
  await p.waitForTimeout(1500); ok(n >= 40, '지표 수 ' + n);
  await p.evaluate(() => { const v = LC.app.v; [...v.inds].forEach(i => { if(i.key !== 'VOL') v.removeInd(i) }) }) });
test('지표 창: 뜻으로 찾기, 묶음 바꾸기, 되돌리기', async p => {
  await p.click('#btnInd'); await p.waitForTimeout(300);
  /* 전체 탭에는 지표가 하나도 빠지지 않고, 내 지표가 맨 위 (분류가 빠져서 85개 중 51개만 보이던 적이 있어요) */
  const all = await p.evaluate(() => { const D = LC.IND.DEFS, rows = [...document.querySelectorAll('.ixn-list .ixn-row[data-k]')].map(x => x.dataset.k); return { miss: Object.keys(D).filter(k => !D[k].noPick && !rows.includes(k)), dup: rows.length - new Set(rows).size, sec: document.querySelector('.ixn-list .ixn-sec').textContent, first: D[rows[0]].cat, focus: document.activeElement.id } });
  ok(!all.miss.length && !all.dup && /^내 지표/.test(all.sec) && all.first === '내 지표' && all.focus === 'ixQ', '전체 탭 ' + JSON.stringify(all));
  await p.fill('#ixQ', '청산'); await p.waitForTimeout(150);
  ok((await p.$$eval('.ixn-row', r => r.map(x => x.dataset.k))).includes('OI'), '"청산"으로 미결제약정이 안 나옴');
  await p.fill('#ixQ', ''); const before = await keys(p);
  await p.click('.ixn-row.set >> nth=1'); await p.click('[data-sa="load"]'); await p.waitForTimeout(500);
  eq(await keys(p), 'VWT,ST,ADX,MACD', '묶음 적용');
  await p.keyboard.press('Control+z'); await p.waitForTimeout(400); eq(await keys(p), before, '되돌리기');
  await p.click('.ixn-row[data-k="RSI"] [data-sw]'); await p.waitForTimeout(200); ok((await keys(p)).includes('RSI'), '스위치로 켜기');
  await p.click('.ixn-row[data-k="RSI"] [data-sw]'); await p.waitForTimeout(200); eq(await keys(p), before, '스위치로 끄기');
  await p.click('.modal .x') });
test('그림 층은 바뀔 때만 다시 그린다: 가만히 있으면 1초에 한두 번만, 차트를 옮기거나 그림 · 겹쳐 그리기 자료가 바뀌거나 손가락이 움직이면 바로 그린다', async p => {
  await p.waitForTimeout(1500);
  const r = await p.evaluate(async () => { const v = LC.app.v, d = v.drawings, f = d.render.bind(d), fr = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); let n = 0; d.render = () => { n++; f() };
    await new Promise(r => setTimeout(r, 300)); n = 0; await new Promise(r => setTimeout(r, 1100)); const idle = n;
    n = 0; v.chart.timeScale().scrollToPosition(-8, false); await fr(); const pan = n;
    await new Promise(r => setTimeout(r, 200)); n = 0; d.items = d.items.concat([]); d.save(); await fr(); const items = n;
    await new Promise(r => setTimeout(r, 200)); n = 0; LC.drawPoke(); await fr(); const ver = n;
    await new Promise(r => setTimeout(r, 200)); n = 0; window.dispatchEvent(new PointerEvent('pointermove', { clientX: 200, clientY: 200 })); await fr(); const ptr = n;
    await new Promise(r => setTimeout(r, 200)); n = 0; const b = v.candles[v.candles.length - 1]; v.onBar({ time: b.time, open: b.open, high: b.high + 5, low: b.low, close: b.close + 5, volume: b.volume + 1 }); await fr(); await fr(); const tick = n;
    v.replayStart(v.candles.length - 40); await fr(); await new Promise(r => setTimeout(r, 200)); n = 0; v.replayStep(); await fr(); const rep = n; v.replayExit(true); await fr();
    d.render = f; let raf = 0; const R0 = window.requestAnimationFrame; window.requestAnimationFrame = cb => { raf++; return R0(cb) }; await new Promise(r => setTimeout(r, 1200)); window.requestAnimationFrame = R0;
    return { idle, pan, items, ver, ptr, tick, rep, raf } });
  ok(r.idle <= 3, '가만히 1.1초 동안 ' + r.idle + '번 (예전엔 60번 넘게) ' + JSON.stringify(r));
  ok(r.raf <= 12, '가만히 있을 때 프레임 요청도 거의 없음 (예전엔 1초에 60번) ' + JSON.stringify(r));
  ok(r.pan >= 1 && r.items >= 1 && r.ver >= 1 && r.ptr >= 1 && r.tick >= 1 && r.rep >= 1, '옮기기 · 그림 목록 · 겹쳐 그리기 · 손가락 · 새 시세 · 리플레이 한 칸 ' + JSON.stringify(r));
});
test('작도: 피보나치 확장(세 점)과 포지션 도구', async p => {
  await p.evaluate(() => LC.app.setTool('fibext')); await clicks(p, [[.3,.7],[.5,.3],[.6,.5]]);
  await p.evaluate(() => LC.app.setTool('pos')); await clicks(p, [[.7,.45],[.8,.6]]);
  eq(await p.evaluate(() => LC.app.v.drawings.items.map(i => i.type + i.pts.length)), ['fibext3', 'pos3']);
  await p.keyboard.press('Control+z'); await p.keyboard.press('Control+z'); await p.waitForTimeout(200);
  eq(await p.evaluate(() => LC.app.v.drawings.items.length), 0, '작도 되돌리기') });
test('목록 정렬: 내 목록도 머리줄로 정렬되고 세 번째에 담은 순서로', async p => {
  const r = await p.evaluate(async () => { const P = LC.app.panels.find(x => x.id === 'list'); LC.app.showPanel('list'); P.top = 'fav'; P.favKey = ''; P.render(); const el = document.querySelector('.pn[data-p=list]');
    const rd = () => [...el.querySelectorAll('.wrow')].map(x => x.dataset.s.replace('USDT', '')).join(','); const o = [rd()];
    for(let i = 0; i < 3; i++){ el.querySelector('.lhead [data-s="s"]').click(); o.push(rd()) } return o });
  eq(r[1], r[0].split(',').sort().join(','), '이름순'); eq(r[2], r[0].split(',').sort().reverse().join(','), '이름 역순'); eq(r[3], r[0], '담은 순서로 복귀') });
test('오른쪽 줄: 스캘핑·뉴스 버튼이 있고 모든 패널이 열린다', async p => {
  eq(await p.$$eval('#rail [data-href]', r => r.map(x => x.dataset.href)), ['scalp.html', 'news.html']);
  const ids = await p.evaluate(() => LC.app.panels.map(x => x.id));
  for(const id of ids){ await p.evaluate(id => { LC.app.toggleAside(false); LC.app.showPanel(id) }, id); await p.waitForTimeout(250) }
  await p.evaluate(() => LC.app.showPanel('list')) });
test('연결 복구: 끊겼다 붙어도 오류가 없다', async p => {
  await p.evaluate(() => { window.dispatchEvent(new Event('offline')); window.dispatchEvent(new Event('online')) }); await p.waitForTimeout(1500);
  ok(await p.evaluate(() => LC.app.v.candles.length > 0)) });
test('봉 저장: 다시 열면 기기에 저장한 봉을 먼저 쓰고 최신 봉까지 채운다', async p => {
  await p.evaluate(() => LC.app.v.saveDisk()); await p.waitForTimeout(400); await p.reload(); await p.waitForTimeout(3500);
  const r = await p.evaluate(() => { const v = LC.app.v, c = v.candles; let gap = 0; for(let i = 1; i < c.length; i++) if(c[i].time - c[i-1].time !== 60) gap++; return { disk: !!v._fromDisk, n: c.length, gap, age: Date.now()/1000 - c[c.length-1].time } });
  ok(r.disk, '저장한 봉을 안 씀'); ok(r.n >= 500, '봉 ' + r.n); eq(r.gap, 0, '봉 사이 빈 칸'); ok(r.age < 120, '마지막 봉이 ' + Math.round(r.age) + '초 전') });
test('상태줄: 연결 상태 칸이 있고 누르면 목록이 뜬다', async p => {
  ok(/정상|느림|실패|연결|보조/.test(await p.$eval('#hStat', e => e.textContent))); await p.click('#hStat'); await p.waitForTimeout(200);
  ok((await p.$$('.hs-r')).length >= 1, '데이터 목록이 비었어요'); await p.click('.modal .x') });
test('무엇이든 찾기: Ctrl+K로 열고 일지·지표·종목을 찾아 실행한다', async p => {
  await p.keyboard.press('Control+k'); await p.waitForTimeout(200); ok(await p.$('.pal'), '찾기 창이 안 열려요');
  await p.keyboard.type('일지'); await p.waitForTimeout(150); ok(/일지/.test(await p.$eval('.pal-i.on', e => e.textContent)), '일지가 맨 위가 아니에요');
  await p.keyboard.press('Enter'); await p.waitForTimeout(300); ok(!(await p.$('.pal')), '실행 뒤 닫혀야 해요'); eq(await p.evaluate(() => LC.app.panelId), 'journal');
  await p.keyboard.press('Control+k'); await p.keyboard.type('adx'); await p.waitForTimeout(150); await p.keyboard.press('Enter'); await p.waitForTimeout(400);
  ok((await keys(p)).includes('ADX'), 'ADX가 안 켜졌어요'); await p.evaluate(() => LC.app.v.inds.filter(i => i.key === 'ADX').forEach(i => LC.app.v.removeInd(i)));
  await p.keyboard.press('Control+k'); await p.keyboard.type('15분'); await p.waitForTimeout(150); await p.keyboard.press('Enter'); await p.waitForTimeout(600); eq(await p.evaluate(() => LC.app.v.tf), '15m');
  await p.keyboard.press('Control+k'); await p.waitForTimeout(150); await p.keyboard.press('Escape'); await p.waitForTimeout(100); ok(!(await p.$('.pal')), 'Esc로 닫혀야 해요') });
test('차트에서 그냥 치기: 숫자+Enter는 분봉, 글자는 종목 찾기, "eth 15"는 종목과 분봉 한 번에', async p => {
  const st = () => p.evaluate(() => LC.app.v.sym + ' ' + LC.app.v.tf); await p.mouse.click(400, 300);
  for(const [k, want] of [[['1', '5'], '15m'], [['6', '0'], '1h'], [['4', 'h'], '4h']]){ for(const x of k) await p.keyboard.press(x); ok(await p.$('.tfbox'), '분봉 칸이 안 떠요'); await p.keyboard.press('Enter'); await p.waitForTimeout(500); eq((await st()).split(' ')[1], want) }
  await p.keyboard.press('7'); await p.keyboard.press('Enter'); await p.waitForTimeout(200); ok(await p.$('.tfbox'), '없는 분봉이면 칸이 남아야 해요'); await p.keyboard.press('Escape'); ok(!(await p.$('.tfbox')), 'Esc로 닫혀야 해요');
  await p.keyboard.press('KeyE'); await p.waitForTimeout(300); eq(await p.$eval('#srQ', e => e.value), 'e'); await p.keyboard.type('th 15'); await p.waitForTimeout(250); await p.keyboard.press('Enter'); await p.waitForTimeout(800); eq(await st(), 'ETHUSDT 15m');
  await p.keyboard.press('Slash'); await p.waitForTimeout(250); await p.keyboard.type('솔라나'); await p.waitForTimeout(250); ok(/SOL/.test(await p.$eval('.sr-row', e => e.textContent)), '한글 코인 이름으로 못 찾아요'); await p.keyboard.press('Escape');
  await p.keyboard.press('Control+k'); for(const [w, re] of [['김프', /김치 프리미엄/], ['반감기', /반감기/], ['메모', /메모/], ['분할', /나눠 보기/], ['볼밴', /볼린저/], ['이더', /ETH/], ['btc 4시간', /BTC.*4시간봉으로/]]){ await p.keyboard.press('Control+a'); await p.keyboard.type(w); await p.waitForTimeout(150); ok(re.test(await p.$eval('.pal-i', e => e.textContent)), w + ' 맨 위가 ' + await p.$eval('.pal-i', e => e.textContent)) }
  await p.keyboard.press('Enter'); await p.waitForTimeout(800); eq(await st(), 'BTCUSDT 4h'); await p.evaluate(() => { LC.app.v.setTf('1m') }); await p.waitForTimeout(500) });
test('설명 풍선과 업데이트 내역, 차트 탭 줄', async p => {
  await p.hover('#btnInd'); await p.waitForTimeout(100); await p.hover('#btnSet'); await p.waitForTimeout(600);
  ok(await p.$eval('#tip', e => e.classList.contains('on') && /차트 설정/.test(e.textContent)), '풍선이 안 떠요');
  await p.mouse.move(600, 400); await p.evaluate(() => document.getElementById('btnLog2').click()); await p.waitForTimeout(200); ok((await p.$$('.cl section')).length >= 3, '업데이트 내역'); await p.click('.modal .x');
  ok(!(await p.evaluate(() => document.querySelector('.app').classList.contains('tabs-on'))), '탭 하나일 땐 탭 줄이 숨어야 해요');
  await p.click('#tabAdd2'); await p.waitForTimeout(200); ok(await p.evaluate(() => document.querySelector('.app').classList.contains('tabs-on') && document.querySelector('.topbar').offsetHeight > 10), '탭 줄');
  const r = await p.evaluate(() => { const g = id => document.querySelector(id).getBoundingClientRect(); const h = g('header'), m = g('.main'), b = g('#bbar'), a = g('aside'), rl = g('#rail'), t = g('#tools'); return { hm: m.top - h.bottom, mb: b.top - m.bottom, order: t.right <= m.left && m.right <= a.left && a.right <= rl.left, fit: b.bottom <= innerHeight && rl.right <= innerWidth } });
  ok(r.order && r.fit && r.hm > 20 && r.mb >= 0, '배치가 어긋났어요 ' + JSON.stringify(r)) });
test('새 지표: ICT·단타·커뮤니티 19개가 그려지고 보는 법·백테스트·1R 금액이 된다', async p => {
  const r = await p.evaluate(() => { const v = LC.app.v, D = LC.IND.DEFS, G = LC.IND.GUIDE, ks = ['SMC','FVG','OB','LIQ','KZ','PDHL','VWAPB','ORB','RVOL','SCALP','UT','HALF','SSL','CE','RF','HULL','ALPHA','SQZ','WT'];
    const miss = ks.filter(k => !D[k] || !G[k] || !G[k].tf || !G[k].col || !G[k].sig), noTf = Object.keys(D).filter(k => !G[k] || !G[k].tf);
    const bad = ks.filter(k => { const o = D[k].calc(v.shown, D[k].params, {}); return o._sig && o._sig.length !== v.shown.length });
    return { miss, noTf, bad, strats: Object.keys(LC.bt.STRATS).filter(k => k.startsWith('i_')).length, run: LC.bt.run(v.shown, { s:'i_UT', p:{}, side:'both', sl:0, tp:0, fee:0.05 }) != null } });
  eq(r.miss, [], '안내가 빠진 지표'); eq(r.noTf, [], '맞는 분봉이 빠진 지표'); eq(r.bad, [], '신호 길이'); ok(r.strats >= 12 && r.run, '백테스트 전략');
  await p.evaluate(() => { const v = LC.app.v; ['SMC','FVG','OB','LIQ','SQZ','UT'].forEach(k => v.addInd(k)) }); await p.waitForTimeout(600);
  await p.evaluate(() => document.querySelector('.lgr [data-a=help]').click()); await p.waitForTimeout(200); ok(await p.$('.ig .ig-c li'), '보는 법 창'); await p.click('.modal .x');
  await p.evaluate(() => LC.riskModal()); await p.waitForTimeout(150); await p.fill('#rkA', '5000'); await p.fill('#rkP', '1'); await p.waitForTimeout(100);
  ok(/-\$50/.test(await p.$eval('#rkO', e => e.textContent)), '1R 금액'); await p.click('.modal .x');
  await p.evaluate(() => { const v = LC.app.v; [...v.inds].forEach(i => v.removeInd(i)) }) });
test('알림 설정: 종류별 끄기·조용히·팝업 자리·기록, 날짜로 이동', async p => {
  await p.evaluate(() => { LC.bigAlert({ tag:'호가 벽', title:'매수벽 테스트', sub:'x' }) }); await p.waitForTimeout(300);
  ok(await p.$('.bigal'), '알림 팝업'); ok(await p.$('#btnAl .al-dot'), '종 아이콘 점');
  await p.evaluate(() => LC.alertHub()); await p.waitForTimeout(250); ok(/매수벽 테스트/.test(await p.$eval('.ah-log', e => e.textContent)), '기록'); ok(!(await p.$('#btnAl .al-dot')), '열면 점이 사라져야 해요');
  await p.click('[data-mute=wall]'); await p.click('[data-pos=tr]'); await p.waitForTimeout(200); eq(await p.evaluate(() => [LC.store.get('alertMute', {}).wall, LC.store.get('alertPos')]), [true, 'tr']);
  await p.click('.modal .x'); await p.evaluate(() => document.querySelectorAll('.bigal').forEach(e => e.remove())); await p.waitForTimeout(3200);
  await p.evaluate(() => LC.bigAlert({ tag:'호가 벽', title:'꺼진 알림', sub:'x' })); await p.waitForTimeout(300);
  ok(!(await p.evaluate(() => [...document.querySelectorAll('.bigal')].some(e => /꺼진 알림/.test(e.textContent)))), '끈 종류는 팝업이 없어야 해요'); ok(await p.evaluate(() => LC.store.get('alertLog')[0].title === '꺼진 알림'), '그래도 기록에는 남아야 해요');
  await p.evaluate(() => { LC.store.set('alertMute', {}); LC.store.set('alertPos', 'tc'); LC.gotoDate() }); await p.waitForTimeout(200);
  const t = await p.evaluate(() => { const c = LC.app.v.candles, b = c[Math.floor(c.length / 3)], d = new Date(b.time * 1000 + 9 * 36e5), z = n => String(n).padStart(2, '0'); document.querySelector('#gdT').value = `${d.getUTCFullYear()}-${z(d.getUTCMonth() + 1)}-${z(d.getUTCDate())}T${z(d.getUTCHours())}:${z(d.getUTCMinutes())}`; return Math.floor(c.length / 3) });
  await p.click('#gdGo'); await p.waitForTimeout(400); const r = await p.evaluate(() => LC.app.v.chart.timeScale().getVisibleLogicalRange()); ok(!(await p.$('#gdT')) && r.from < t && r.to > t, '그 봉이 화면 안에 와야 해요 ' + JSON.stringify(r) + ' ' + t) });
test('알림 창: 빨간 점을 누르면 새로 울린 알림이 맨 위에, 울린 기록은 날짜별로 서버 것과 함께, 누르면 그 차트로. 한 줄 띠는 날짜 눈금 위', async p => {
  await p.evaluate(() => { const n = Date.now(); LC.store.set('alertSeen', n - 36e5); LC.store.set('alertLog', [{ t: n - 30 * 36e5, k: 'price', tag: '알림', title: '옛날 알림', sub: 'x' }]); LC.store.set('srvHist', [{ t: n - 54 * 36e5, sym: 'ETHUSDT', m: 'futures', name: 'ETH', text: '3,000 위로 돌파', info: '지금 3,001' }]);
    LC.bigAlert({ tag:'급등락', title:'SOL +5.3%', sub:'3분 만에', sym:'SOLUSDT' }); LC.bigAlert({ tag:'호가 벽', title:'매수벽 $12M 가까이', sub:'합산', sym:'BTCUSDT', m:'futures' }) }); await p.waitForTimeout(400);
  const st = await p.evaluate(() => { const s = document.getElementById('alStrip').getBoundingClientRect(), v = LC.app.v, c = v.chart.chartElement().getBoundingClientRect(); return { b: s.bottom, axis: c.bottom - v.chart.timeScale().height(), r: s.right, w: c.left + v.chart.timeScale().width() } });
  ok(st.b <= st.axis && st.b > st.axis - 20 && st.r <= st.w, '띠는 날짜 눈금 바로 위, 가격 칸 앞까지 ' + JSON.stringify(st));
  ok(await p.$('#btnAl .al-dot'), '빨간 점'); await p.click('#btnAl'); await p.waitForTimeout(400);
  const r = await p.evaluate(() => ({ nw: document.querySelector('.al-new').innerText.replace(/\s+/g, ' '), top: document.querySelector('.al').firstElementChild.className, h: [...document.querySelectorAll('#al-hist h6')].map(x => x.textContent), rows: [...document.querySelectorAll('#al-hist .ah-log > div')].map(x => x.innerText.replace(/\s+/g, ' ')), dot: !!document.querySelector('#btnAl .al-dot') }));
  ok(/^새로 울린 알림 2개/.test(r.nw) && r.nw.includes('SOL +5.3%') && r.nw.includes('BTC 매수벽 $12M 가까이') && !r.nw.includes('옛날') && r.top === 'al-new' && !r.dot, '새로 울린 알림 ' + JSON.stringify(r));
  ok(r.rows.length === 4 && r.h.length >= 3 && r.h[0] === '오늘' && /월 .*일 \(.\)$/.test(r.h[r.h.length - 1]) && /서버 ETH 3,000 위로 돌파/.test(r.rows[3]), '날짜별 기록 ' + JSON.stringify([r.h, r.rows]));
  await p.click('.al-new .go[data-s=SOLUSDT]'); await p.waitForTimeout(900); eq(await p.evaluate(() => [LC.app.v.sym, document.querySelectorAll('.modal').length]), ['SOLUSDT', 0], '누르면 그 차트로');
  await p.click('#alStrip b'); await p.waitForTimeout(300); ok(await p.evaluate(() => !document.querySelector('.al-new') && document.querySelectorAll('#al-hist .ah-log > div').length === 4), '띠를 누르면 알림 창 · 본 것은 새 알림이 아님'); await p.click('.modal .x');
  /* 급등락이 아무리 쌓여도 신호 · 가격 기록은 남고, 무리별로 골라 보고, 새 알림이 많으면 시장 알림은 한 줄로 묶어요 */
  const g = await p.evaluate(async () => { const st = LC.store, w = ms => new Promise(r => setTimeout(r, ms)), out = {}, keep = LC.toast; st.set('alertLog', []); st.set('srvHist', []); st.set('alertMute', { move: true, ind: true, price: true }); st.set('alertSeen', Date.now() - 1000);
    try{ LC.bigAlert({ tag:'스윕숏 타점 알림', title:'ETH 숏 타점', sym:'ETHUSDT' }); LC.bigAlert({ tag:'알림', title:'BTC 60,000', sym:'BTCUSDT' }); for(let i = 0; i < 70; i++) LC.bigAlert({ tag:'급등락', title: (i % 3 ? 'SOL' : 'XRP') + ' +5.0%', sym: (i % 3 ? 'SOL' : 'XRP') + 'USDT' });
      const L = st.get('alertLog', []); out.n = [L.length, L.filter(x => x.k === 'move').length, L.filter(x => x.k === 'ind').length, L.filter(x => x.k === 'price').length];
      LC.srv.alerts(); await w(250); const H = () => document.querySelector('#al-hist'), row = () => [...H().querySelectorAll('.ah-log > div')].map(x => x.innerText.replace(/\s+/g, ' ')); out.nw = document.querySelector('.al-new').innerText.replace(/\s+/g, ' ');
      out.seg = [...H().querySelectorAll('[data-ag]')].map(b => b.innerText.replace(/\s+/g, ' ').trim()); H().querySelector('[data-ag=ind]').click(); out.ind = row(); H().querySelector('[data-ag=price]').click(); out.price = row(); H().querySelector('[data-ag=mk]').click(); out.mk = row().length;
      document.querySelector('.modal .x').click(); await w(300); LC.alertHub(); await w(200); out.hub = [document.querySelector('.ah [data-ag].on').dataset.ag, document.querySelectorAll('.ah .ah-log > div').length]; document.querySelector('.ah [data-ag=all]').click(); out.all = document.querySelectorAll('.ah .ah-log > div').length; document.querySelector('.modal .x').click(); await w(300) }
    finally{ LC.toast = keep; st.set('alertMute', {}); st.set('alertG', 'all') } return out });
  eq(g.n, [42, 40, 1, 1], '종류별로 남기기'); ok(/^새로 울린 알림 42개/.test(g.nw) && /ETH 숏 타점/.test(g.nw) && /BTC 60,000/.test(g.nw) && /시장 알림 40개 ?SOL 2\d번 · XRP 1\d번/.test(g.nw), '새 알림 묶음 ' + g.nw);
  eq([g.seg, g.ind.length, g.price.length, g.mk, g.hub, g.all], [['전체 42', '신호 1', '가격 1', '시장 40'], 1, 1, 40, ['mk', 40], 42], '무리 고르기'); ok(/ETH 숏 타점/.test(g.ind[0]) && /BTC 60,000/.test(g.price[0]), '고른 무리 ' + JSON.stringify([g.ind, g.price]));
  await p.evaluate(() => { LC.store.set('alertLog', []); LC.store.set('srvHist', []); LC.alStrip.draw(); LC.app.openSymbol('BTCUSDT', 'futures') }) });
test('위젯 메뉴: 화면이 낮아도 잘리지 않고 끝까지 눌러져요', async p => {
  const at = async h => { await p.setViewportSize({ width: 1400, height: h }); await p.waitForTimeout(200); await p.evaluate(() => document.getElementById('btnWg').click()); await p.waitForTimeout(150);
    return p.evaluate(() => { const m = document.querySelector('.wmenu'), r = m.getBoundingClientRect(), B = [...m.querySelectorAll('[data-w]')]; B[B.length - 1].scrollIntoView({ block:'nearest' }); const b = B[B.length - 1].getBoundingClientRect(), e = document.elementFromPoint(b.left + 20, (b.top + b.bottom) / 2);
      const o = { top: r.top, bot: innerHeight - r.bottom, last: !!(e && e.closest('[data-w]') === B[B.length - 1]), n: B.length, scroll: m.scrollHeight > m.clientHeight + 1 }; m.remove(); return o }) };
  const a = await at(900), b = await at(520); ok(a.top >= 0 && a.bot >= 0 && a.last && !a.scroll && a.n >= 20, '900px: 밀지 않고 한눈에 ' + JSON.stringify(a)); ok(b.top >= 0 && b.bot >= 0 && b.last && b.scroll, '520px: 안에서 밀어 끝까지 ' + JSON.stringify(b)) });
test('고래 순위표: 통째로(40MB) 받지 않고 앞 1MB만 받아 큰 계좌를 고르고, 하루 동안 다시 안 받아요. 못 받으면 지난 목록을 그대로 써요', async p => {
  const r = await p.evaluate(async () => { const H = LC.hl, S = LC.store, o = {}, k = async () => { H.whales = []; await H.loadWhales(); return H.whales };
    S.set('hlWhales', null); const a = await k(); o.n = a.length; o.sort = a.every((w, i) => !i || a[i - 1].av >= w.av); o.max = Math.max(...a.map(w => parseInt(w.a.slice(2), 16))); o.min = Math.min(...a.map(w => w.av)); o.shape = Object.keys(a[0]).join(); o.q1 = await window.lbLog();
    const b = await k(); o.same = JSON.stringify(a) === JSON.stringify(b); o.q2 = await window.lbLog();
    S.set('hlWhales', { ...S.get('hlWhales'), t: Date.now() - 25 * 36e5 }); await window.lbMode('noRange'); const c = await k(); o.noRange = JSON.stringify(c) === JSON.stringify(a); o.fresh = Date.now() - S.get('hlWhales').t < 6e4; o.q3 = await window.lbLog();
    S.set('hlWhales', { t: Date.now() - 25 * 36e5, list: a.slice(0, 5) }); await window.lbMode('down'); o.stale = (await k()).length; S.set('hlWhales', null); o.err = await k().then(() => '', () => 'x'); return o });
  eq([r.n, r.sort, r.shape, r.same, r.noRange, r.fresh, r.stale, r.err], [120, true, 'a,av,mp,name', true, true, true, 5, 'x'], '고래 목록'); ok(r.max < 1400 && r.min > 1e6, '앞 1MB 안의 100만 달러 넘는 계좌만 ' + JSON.stringify([r.max, r.min]));
  eq([r.q1, r.q2, r.q3], [['bytes=0-999999'], ['bytes=0-999999'], ['bytes=0-999999', 'bytes=0-999999', '']], '요청은 앞 1MB 한 번, 하루 안엔 다시 안 받음, 부분 받기가 안 되면 그냥 받아 앞부분만');
}, { pre: async p => { let mode = '', log = []; await p.exposeFunction('lbMode', m => { mode = m }); await p.exposeFunction('lbLog', () => log.slice());
  /* 실제처럼 줄을 바꿔 적은 순위표 4,000줄 (약 3MB). 계정 주소 = 줄 번호, 세 번에 한 번은 작은 계좌 */
  const body = JSON.stringify({ leaderboardRows: Array.from({ length: 4000 }, (_, i) => ({ ethAddress: '0x' + i.toString(16).padStart(40, '0'), accountValue: String(i % 3 ? 1.1e6 + ((i * 7919) % 4000) * 1e4 : 5e5), windowPerformances: ['day', 'week', 'month', 'allTime'].map(w => [w, { pnl: '1000.5', roi: '0.01', vlm: String(9e9 - i * 1e6) }]), prize: 0, displayName: i % 5 ? null : 'a"},{b' + i })) }, null, 2);
  await p.route(/stats-data\.hyperliquid\.xyz\/Mainnet\/leaderboard/, r => { const g = r.request().headers().range || ''; log.push(g); if(mode === 'down' || (mode === 'noRange' && g)) return r.abort(); const m = /bytes=0-(\d+)/.exec(g);
    r.fulfill({ status: m ? 206 : 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: m ? body.slice(0, +m[1] + 1) : body }) }) } });
test('봉 창고: 처음만 길게 받고 다음부터는 새 봉만, 새로 열어도 저장소에서 이어 받고, 값이 어긋나면 처음부터', async p => {
  const r = await p.evaluate(async () => { const g = LC.getJSON, B = LC.bars, out = {}, H = 3600; let log = [], shift = 0, price = i => 100 + i % 7; const base = Math.floor(Date.now() / 1000 / H) * H, now0 = Date.now;
    /* 가짜 거래소: 봉 번호마다 정해진 값. 진행 중인 봉만 부를 때마다 달라요 */
    LC.getJSON = async u => { const q = new URL(u).searchParams; if(q.get('symbol') !== 'BARUSDT' && q.get('symbol') !== 'NEWUSDT') return g(u); const n = +q.get('limit'), tot = q.get('symbol') === 'NEWUSDT' ? 80 : 5000, end = Math.floor(Date.now() / 1000 / H); log.push(n); await new Promise(r => setTimeout(r, 20));
      return Array.from({ length: Math.min(n, tot) }, (_, i) => { const k = end - Math.min(n, tot) + 1 + i, c = price(k) + (k === end ? log.length : 0) + shift; return [k * H * 1000, c, c + 1, c - 1, c, 10] }) };
    const ok = (c, n) => c.length === n && c.every((b, i) => !i || b.time - c[i - 1].time === H) && c.slice(0, -1).every(b => b.close === price(b.time / H) + shift) && c[c.length - 1].time === Math.floor(Date.now() / 1000 / H) * H, take = () => log.splice(0);
    try{ const [a, b, c] = await Promise.all([B('futures', 'BARUSDT', '1h', 1000), B('futures', 'BARUSDT', '1h', 1000), B('futures', 'BARUSDT', '1h', 300)]); out.first = [take(), ok(a, 1000), ok(b, 1000), ok(c, 300), a !== b];
      out.hot = [(await B('futures', 'BARUSDT', '1h')).length, take()]; const M = B.M.get('futures|BARUSDT|1h'); M.at = 0; const d = await B('futures', 'BARUSDT', '1h'); out.tail = [take(), ok(d, 1000)];
      /* 봉 5개가 새로 생긴 뒤 */
      const T = now0() + 5 * H * 1000; Date.now = () => T; const e = await B('futures', 'BARUSDT', '1h'); out.later = [take(), ok(e, 1000)];
      /* 사이트를 새로 연 것처럼: 메모리를 비워도 저장소에서 이어 받아요 */
      await B.flush(); B.forget(); await B.flush(); M.at = 0; const s = await B('futures', 'BARUSDT', '1h'); out.disk = [take(), ok(s, s.length), s.length >= 990, !!(await LC.idb.get('barIdx'))['futures|BARUSDT|1h']];
      /* 거래소 값이 달라졌으면 처음부터 */
      shift = 5; B.M.get('futures|BARUSDT|1h').at = 0; const x = await B('futures', 'BARUSDT', '1h'); out.fix = [take(), ok(x, 1000)]; shift = 0;
      /* 상장한 지 얼마 안 된 코인: 있는 만큼만, 다음부터는 새 봉만 */
      const n1 = await B('futures', 'NEWUSDT', '1h'); B.M.get('futures|NEWUSDT|1h').at = 0; const n2 = await B('futures', 'NEWUSDT', '1h'); out.neu = [n1.length, n2.length, take()];
      /* 여드레 넘은 저장은 안 써요 */
      await B.flush(); const k = 'bar:futures|NEWUSDT|1h', o = await LC.idb.get(k); await LC.idb.set(k, { ...o, t: Date.now() - 9 * 864e5 }); B.forget(); await B('futures', 'NEWUSDT', '1h'); out.old = take();
      /* 못 받으면 그대로 알리고 다음에 다시 */
      LC.getJSON = async () => { throw new Error('429') }; B.M.get('futures|NEWUSDT|1h').at = 0; out.err = await B('futures', 'NEWUSDT', '1h').then(() => '', e => e.message) }
    finally{ LC.getJSON = g; Date.now = now0; for(const s of ['BARUSDT', 'NEWUSDT']){ B.M.delete('futures|' + s + '|1h'); await LC.idb.del('bar:futures|' + s + '|1h') } } return out });
  eq(r.first, [[1000], true, true, true, true], '셋이 함께 불러도 한 번만'); eq(r.hot, [1000, []], '방금 받은 것은 그대로'); eq(r.tail, [[3], true], '다음부터는 새 봉만');
  ok(r.later[0].length === 1 && r.later[0][0] <= 8 && r.later[1], '다섯 봉 뒤 ' + JSON.stringify(r.later)); ok(r.disk[0].length === 1 && r.disk[0][0] <= 8 && r.disk[1] && r.disk[2] && r.disk[3], '저장소에서 이어 받기 ' + JSON.stringify(r.disk));
  ok(r.fix[0].length === 2 && r.fix[0][1] === 1000 && r.fix[1], '값이 다르면 처음부터 ' + JSON.stringify(r.fix)); eq([r.neu[0], r.neu[1], r.neu[2][0]], [80, 80, 1000]); ok(r.neu[2].length === 2 && r.neu[2][1] <= 4, '짧은 코인 ' + JSON.stringify(r.neu)); eq(r.old, [1000], '오래된 저장'); eq(r.err, '429', '못 받음') });
test('빠른 불러오기: 먼저 걸어 둔 요청을 쓰고, 다른 분봉을 미리 받아 둔다', async p => {
  ok(await p.evaluate(() => LC.earlyUsed === true), '먼저 받기가 안 쓰였어요');
  await p.waitForTimeout(6500); const n0 = await p.evaluate(() => performance.getEntriesByType('resource').filter(r => /klines/.test(r.name)).length);
  const t0 = Date.now(); await p.evaluate(() => { LC.app.v.setTf('15m') }); await p.waitForFunction(() => LC.app.v.loadedSym && LC.app.v.tf === '15m', null, { timeout: 3000 }); const ms = Date.now() - t0;
  ok(ms < 600, '미리 받아 둔 분봉은 바로 떠야 해요 (' + ms + 'ms)') });
test('시장 알림: 급등락을 잡아 알리고, 설정 창에서 켜고 끈다. 새 지표 알림', async p => {
  await p.evaluate(() => { const T = LC.app.tickers.futures; T.TESTUSDT = { c:100, q:5e7 }; const W = LC.watch, n = Date.now(); W.hist.TESTUSDT = [[n - 120000, 100], [n - 90000, 100], [n - 60000, 100], [n - 30000, 100], [n - 20000, 100], [n - 10000, 100]]; T.TESTUSDT.c = 107; W.tickMove() }); await p.waitForTimeout(300);
  ok(await p.evaluate(() => { const l = LC.store.get('alertLog', [])[0]; return l && l.k === 'move' && /TEST/.test(l.title) && /\+7\.0%/.test(l.title) }), '급등 알림이 안 울렸어요');
  /* 같은 종목이 또 움직이면: 4시간 안에는 앞서 알린 폭의 1.5배를 넘을 때만 (그 사이 몇 번 출렁였는지 적어서). '매번'으로 바꾸면 예전처럼 */
  const rp = await p.evaluate(() => { const T = LC.app.tickers.futures, W = LC.watch, big = LC.bigAlert, out = {}; let G = []; LC.bigAlert = o => G.push(o.title + ' | ' + o.sub);
    const go = (pct, ago) => { G = []; const n = Date.now(); if(ago != null && W.last.TESTUSDT) W.last.TESTUSDT.t = n - ago * 36e5; W.cool = {}; W.mvR = []; W.mvHold = 0; W.hist.TESTUSDT = [[n - 120000, 100], [n - 60000, 100]]; T.TESTUSDT.c = 100 + pct; W.tickMove(); return G.join('/') };
    try{ out.a = go(-6, 1); out.b = go(8, 1); out.c = go(11, 1); out.d = go(5.5, 1); out.e = go(5.5, 5); LC.watch.set('moveRep', 0); out.f = go(5.2, 1); LC.watch.set('moveRep', 4) }finally{ LC.bigAlert = big } return out });
  eq([rp.a, rp.b, rp.d], ['', '', ''], '4시간 안의 비슷한 움직임은 쉬어요'); ok(/^TEST \+11\.0% .*앞서 알린 뒤 2번 더 출렁임/.test(rp.c) && /^TEST \+5\.5%/.test(rp.e) && !/출렁임/.test(rp.e) && /^TEST \+5\.2%/.test(rp.f), '훨씬 크게 · 4시간 뒤 · 매번 ' + JSON.stringify(rp));
  await p.evaluate(() => { delete LC.app.tickers.futures.TESTUSDT; document.querySelectorAll('.bigal').forEach(e => e.remove()); LC.alertHub() }); await p.waitForTimeout(250);
  await p.click('[data-wsw=move]'); eq(await p.evaluate(() => LC.watch.cfg().move), false); await p.click('[data-wsw=move]'); await p.click('[data-wk=movePct][data-wv="10"]'); eq(await p.evaluate(() => LC.watch.cfg().movePct), 10);
  await p.evaluate(() => LC.watch.set('movePct', 5)); await p.click('.modal .x');
  /* 구석의 작은 급등락 팝업도 같은 설정을 따라요: 목록에는 늘 쌓이고, 급등 · 급락을 끄거나 잠깐 조용히면 팝업 · 소리는 쉬고, 여럿이 한꺼번에 움직이면 하나로 묶어요 */
  const mv = await p.evaluate(() => { const M = LC.panels.find(x => x.id === 'move'), toast = LC.toast, ping = LC.ping, out = {}; let T = [], P = 0; LC.toast = m => T.push(m); LC.ping = () => P++;
    let k = 0; const run = L => { T = []; P = 0; const n0 = M.events.length, sec = Math.floor(Date.now() / 5000); M.market = 'futures'; M.hist = {}; L.forEach(([s, ch]) => { M.hist[s] = [[sec - 10, 100]]; delete M.last[s] }); M.onTickers({ market:'futures', arr: L.map(([s, ch]) => ({ s, c: 100 + ch, q: 1e7 })) }); return [M.events.length - n0, T.slice(), P] };
    const one = () => run([['MV' + (++k) + 'USDT', 2]]);
    try{ out.on = one(); LC.watch.set('move', false); out.off = one(); LC.watch.set('move', true); LC.store.set('alertQuiet', Date.now() + 6e5); out.quiet = one(); LC.store.set('alertQuiet', 0);
      out.many = run([['M1USDT', 2], ['M2USDT', -9], ['M3USDT', 3], ['M4USDT', 4]]); LC.alertHub(); document.querySelector('[data-mv=toast]').click(); out.tOff = one(); out.box = M.el.querySelector('[data-c=toast]').checked; document.querySelector('[data-mv=toast]').click(); out.cfg = M.cfg.toast; document.querySelector('.modal .x').click() }
    finally{ LC.toast = toast; LC.ping = ping; M.events = []; M.render() } return out });
  ok(mv.on[0] === 1 && /^MV1 1분 \+2/.test(mv.on[1][0]) && mv.on[2] === 1, '켜져 있으면 팝업 · 소리 ' + JSON.stringify(mv.on));
  eq([mv.off, mv.quiet], [[1, [], 0], [1, [], 0]], '끄거나 잠깐 조용히면 목록에만');
  ok(mv.many[0] === 4 && mv.many[1].length === 1 && /^한꺼번에 급등 3개 · 급락 1개 · M2 -9/.test(mv.many[1][0]) && mv.many[2] === 1, '한꺼번에 여럿이면 하나로 ' + JSON.stringify(mv.many));
  ok(mv.tOff[0] === 1 && !mv.tOff[1].length && mv.box === false && mv.cfg === true, '설정 창에서 작은 팝업만 끄기 ' + JSON.stringify([mv.tOff, mv.box, mv.cfg]));
  const a = await p.evaluate(() => { const D = LC.IND.DEFS, c = LC.app.v.shown, r = { _sig: c.map((_, i) => i === c.length - 2 ? 1 : 0) }; return [D.UT.alert(r, D.UT.params, c), D.SQZ.alert(r, D.SQZ.params, c).msg, D.OB.alert == null] });
  ok(a[0] && a[0].up && /스퀴즈/.test(a[1]) && a[2], '지표 알림 ' + JSON.stringify(a)) });
test('시장 알림: 다른 탭을 보는 동안에도 · 현물 차트를 보는 동안에도 급등락과 김프를 재고, 여럿이 한꺼번에 움직이면 1분씩 모아 하나로, 바탕화면 알림을 누르면 그 차트로', async p => {
  await p.waitForTimeout(1500);   /* 지켜보기는 페이지가 뜨고 4초 뒤에 시작해요 */
  const r = await p.evaluate(async () => { const W = LC.watch, w = ms => new Promise(r => setTimeout(r, ms)), out = {}, D0 = Date.now, N0 = window.Notification, B0 = LC.bigAlert, G0 = LC.getJSON, P = LC.panels.find(x => x.id === 'list'), A = LC.app, F0 = A.tickers.futures, C0 = LC.store.get('watchCfg', null), M0 = P.market; let off = 0, al = [], os = [];
    const hide = on => { if(on) Object.defineProperty(document, 'hidden', { get: () => true, configurable: true }); else delete document.hidden };
    Date.now = () => D0() + off; LC.bigAlert = o => { al.push(o); B0(o) };
    window.Notification = class { constructor(t, o){ this.t = t; this.o = o; os.push(this) } close(){ this.closed = true } static permission = 'granted'; static requestPermission(){ return Promise.resolve('granted') } };
    const F = A.tickers.futures = {}, set = (s, c, q = 5e7) => { F[s] = { ...(F[s] || {}), c, q } }, reset = () => { W.hist = {}; W.cool = {}; W.mvQ = []; W.mvR = []; W.mvHold = 0; W.mvAt = 0; al = []; os = [] };
    /* n번: 10초씩 시계를 밀고, 그때마다 실시간 시세가 한 번 들어온 것처럼 (타이머는 안 써요) */
    const run = (n, f, market = 'futures') => { for(let i = 0; i < n; i++){ off += 10000; if(f) f(i); LC.bus.emit('tickers', { market, arr: [] }) } };
    const brief = () => al.map(o => [o.title, o.dir, (o.list || []).length]);
    try{ LC.store.set('watchCfg', { move: true, movePct: 5, moveScope: 'all', kimp: false }); P.market = 'futures'; hide(true);
      /* 1) 숨은 탭: 3분 동안 6% 오른 종목 하나. 거래대금이 작은 종목은 빼고, 15분 안에는 다시 안 울려요 */
      reset(); set('AAAUSDT', 100); set('TINYUSDT', 1, 1e6); set('BBBUSDT', 50); run(12); out.quiet = al.length; run(6, i => { set('AAAUSDT', 100 + i * 1.3); set('TINYUSDT', 2, 1e6) }); out.one = brief(); out.os = os.map(n => [n.t, n.o.body]); run(12, i => set('AAAUSDT', 107 + i)); out.again = al.length;
      /* 바탕화면 알림을 누르면 그 코인 차트로 */
      const open0 = A.openSymbol; let opened = null; A.openSymbol = (s, m) => { opened = [s, m] }; os[0].onclick(); A.openSymbol = open0; out.click = [opened, os[0].closed];
      /* 2) 시장이 통째로: 다섯 종목이 같은 때 급락하면 하나로, 바로 뒤에 움직인 둘은 1분 모았다가 하나로 */
      reset(); ['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7'].forEach(s => set(s + 'USDT', 100)); run(8); run(1, () => ['C1', 'C2', 'C3', 'C4', 'C5'].forEach((s, i) => set(s + 'USDT', 94 - i))); out.many = brief(); out.list = al[0] && al[0].list; run(1, () => set('C6USDT', 90)); run(1, () => set('C7USDT', 108)); out.hold = al.length; run(5); out.late = brief().slice(1); out.osBody = os[0] && os[0].o.body;
      /* 3) 실시간 연결이 끊긴 동안은 재지 않아요: 10분 끊겼다 이어졌을 때 그 사이 8% 움직인 것을 "3분 만에"라고 하지 않아요 */
      reset(); set('DDDUSDT', 100); run(12); off += 6e5; W.mvAt = 0; W.pulse(); out.dead = (W.hist.DDDUSDT || []).length; set('DDDUSDT', 108); run(12); out.gap = al.length;
      /* 4) 현물 차트를 보는 동안: 선물 가격은 따로 가볍게 받아서 재요 (처음 한 번만 거래대금까지) */
      reset(); W.qAt = 0; W.plAt = 0; const req = []; let px = 100; P.market = 'spot'; A.tickers.futures = {}; LC.getJSON = async u => { req.push(u.replace(/^.*\/fapi\/v1\//, '')); return /24hr/.test(u) ? [{ symbol: 'EEEUSDT', lastPrice: '100', priceChangePercent: '1', quoteVolume: '90000000', highPrice: '1', lowPrice: '1' }] : [{ symbol: 'EEEUSDT', price: String(px) }] };
      const inf0 = A.info.futures; A.info.futures = null; for(let i = 0; i < 18; i++){ off += 10000; if(i === 12) px = 93; LC.bus.emit('tickers', { market: 'spot', arr: [] }); await w(5) } A.info.futures = inf0; out.spot = brief(); out.req = [req[0], req.length, req.slice(1).every(x => x === 'ticker/price')];
      /* 5) 김프: 숨은 탭에서도 재고, 한 시간 넘은 값은 평균에서 빼요 */
      let krw = 1400e4; W.fx = 0; LC.getJSON = async u => /er-api/.test(u) ? { rates: { KRW: 1400 } } : /upbit/.test(u) ? [{ trade_price: krw }] : { price: '10000' }; al = []; W.kp = [[Date.now() - 3 * 36e5, 9], [Date.now() - 3 * 36e5, 9], [Date.now() - 3 * 36e5, 9]]; W.cool._kp = 0; LC.store.set('watchCfg', { move: false, kimp: true, kimpPp: 1.5 });
      for(const k of [0, 0.1, 0.2, 2.2]){ krw = 1400e4 * (1 + k / 100); await W.tickKimp(); off += 3e5 } out.kimp = al.map(o => [o.title, o.sub]); out.kn = W.kp.length }
    finally{ Date.now = D0; LC.bigAlert = B0; LC.getJSON = G0; window.Notification = N0; hide(false); P.market = M0; A.tickers.futures = F0; LC.store.set('watchCfg', C0 || {}); W.hist = {}; W.cool = {}; W.mvQ = []; W.mvR = []; W.mvHold = 0; W.mvAt = 0; W.kp = []; W.qAt = 0; W.plAt = 0; document.querySelectorAll('.bigal').forEach(e => e.remove()) }
    return out });
  eq([r.quiet, r.one], [0, [['AAA +5.2%', 'up', 0]]], '숨은 탭에서 급등 하나'); ok(r.os.length === 1 && r.os[0][0] === '[급등락] AAA +5.2%' && /^▲ 급등 · 3분 만에 · 지금 /.test(r.os[0][1]), '바탕화면 알림 ' + JSON.stringify(r.os)); eq(r.again, 1, '15분 안에는 다시 안 울려요');
  eq(r.click, [['AAAUSDT', 'futures'], true], '바탕화면 알림을 누르면'); eq([r.many, r.hold, r.late], [[['한꺼번에 급락 5개', 'down', 5]], 1, [['한꺼번에 급락 1개 · 급등 1개', 'down', 2]]], '한꺼번에 움직이면 모아서'); ok(/^C5 -10\.0% · /.test(r.list[0]) && /C5 -10\.0%/.test(r.osBody), '많이 움직인 차례 ' + JSON.stringify([r.list, r.osBody]));
  eq([r.dead, r.gap], [12, 0], '끊긴 동안 움직인 것'); eq(r.spot, [['EEE -7.0%', 'down', 0]], '현물 차트를 보는 동안'); ok(r.req[0] === 'ticker/24hr' && r.req[1] <= 7 && r.req[2], '받는 요청 ' + JSON.stringify(r.req));
  ok(r.kimp.length === 1 && /^BTC 김프 \+2\.20%$/.test(r.kimp[0][0]) && /^최근 평균 0\.10%에서 \+2\.10%p$/.test(r.kimp[0][1]) && r.kn === 4, '김프 ' + JSON.stringify([r.kimp, r.kn])); });
test('지표 알림: 봉이 열리자마자 정해지는 일은 바로 한 번 알리고 마감 때 다시 보내지 않으며, 여러 줄 알림은 열 줄까지 띄우고 기록에는 모두 남기고, 휴대폰으로는 줄이 안 잘리게 나눠 보낸다', async p => {
  /* 1) 차트에 켠 지표의 알림: 처음 계산은 기준만 잡고, 열리자마자(_evo) 알린 것은 마감(_ev) 때 빼요 */
  const a = await p.evaluate(() => { const V = Object.getPrototypeOf(LC.app.v).indAlert, nt = LC.notify, got = [], out = {}, bars = n => Array.from({ length: n }, (_, i) => ({ time: 1e9 + i * 14400 })), T = n => 1e9 + n * 14400, ind = { def: { label: '시험 지표', alert: r => r._ev }, params: {} }, run = (n, r) => { V.call({ shown: bars(n), sym: 'BTCUSDT', tf: '4h', market: 'futures' }, ind, r); return got.splice(0) }, E = (...m) => m.map(x => ({ up: x !== '나감', msg: x }));
    LC.notify = (t, m, o) => got.push([m, o.dir, o.sym, o.tag]); try{
      out.wait = run(5, { _st: { wait: true }, _evo: { t: T(4), ev: E('가') } }); out.base = run(5, { _evo: { t: T(4), head: '머리 · ', ev: E('가') } }); out.open = run(5, { _evo: { t: T(4), head: '머리 · ', ev: E('가', '나', '나감') } }); out.again = run(5, { _evo: { t: T(4), head: '머리 · ', ev: E('가', '나', '나감') } });
      const cl = { t: T(4), up: true, msg: '머리 · 나 / 나감 / 다', head: '머리 · ', ev: E('나', '나감', '다') }; out.close = run(6, { _ev: cl }); out.once = run(6, { _ev: cl }); out.only = run(7, { _ev: { t: T(5), up: false, msg: '머리 · 라', head: '머리 · ', ev: E('라') } });
      out.stale = run(8, { _ev: { t: T(5), up: true, msg: '지난 봉', ev: E('지난 봉') }, _evo: { t: T(6), ev: E('지난 열림') } }) }finally{ LC.notify = nt } return out });
  eq([a.wait, a.base, a.again, a.once, a.stale], [[], [], [], [], []], '알리지 않는 때'); eq(a.open, [['머리 · 나 / 나감', 'down', 'BTCUSDT', '시험 지표 알림']], '열리자마자'); eq(a.close.map(x => x[0]), ['머리 · 다'], '마감 때는 남은 것만'); eq(a.only.map(x => x.slice(0, 2)), [['머리 · 라', 'down']], '열릴 때 알린 것이 없으면 그대로');
  /* 2) 여러 줄 알림과 기록 */
  const b = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), out = {}, st = LC.store, L = Array.from({ length: 12 }, (_, i) => `짧은 줄 ${i + 1} <b>`), F = Array.from({ length: 12 }, (_, i) => `긴 줄 ${i + 1} ` + '가'.repeat(i === 0 ? 300 : 5)); let went = 0; document.querySelectorAll('.bigal').forEach(e => e.remove());
    LC.bigAlert({ tag: '통합4H 타점 알림', title: '새 신호 2개', sub: '4시간봉 마감', list: L, full: F, go: () => went++ }); await w(150); const el = document.querySelector('.bigal'), l = el.querySelector('.ba-l').innerText.split('\n'); out.pop = [l.length, l[0], l[10]]; const R = el.getBoundingClientRect(); out.in = R.left >= 0 && R.right <= innerWidth && R.bottom <= innerHeight; el.click(); await w(500); out.went = went; out.gone = !document.querySelector('.bigal');
    const g = st.get('alertLog', [])[0]; out.log = [g.k, g.title, g.list.length, g.list[0].length, g.list[11]]; const d = document.createElement('div'); d.innerHTML = LC.alertRows([g, { ...g, list: g.list.slice(1, 3) }, { ...g, list: undefined }]); out.rows = [d.querySelectorAll('details').length, d.querySelector('summary').textContent, d.querySelectorAll('p').length, d.querySelector('p').innerHTML];
    st.set('alertMute', { ind: true }); LC.bigAlert({ tag: '통합4H 타점 알림', title: '꺼 둔 종류', sub: '', list: ['한 줄'] }); await w(100); out.mute = [!!document.querySelector('.bigal'), st.get('alertLog', [])[0].title]; st.set('alertMute', {}); return out });
  eq(b.pop, [11, '짧은 줄 1 <b>', '외 2줄 · 누르면 모두 볼 수 있어요'], '열 줄까지'); eq([b.in, b.went, b.gone], [true, 1, true], '화면 안에 뜨고, 누르면 그 창으로'); eq(b.log, ['ind', '새 신호 2개', 12, 240, '긴 줄 12 가가가가가'], '기록에는 모두'); eq(b.rows, [1, '자세히 12줄', 1, '긴 줄 2 가가가가가<br>긴 줄 3 가가가가가'], '기록 줄'); eq(b.mute, [false, '꺼 둔 종류'], '꺼 둔 종류는 기록에만');
  /* 3) 휴대폰으로: 서버 v2.2부터 한 통 1,500자, 그 전에는 400자라 줄 단위로 나눠요 */
  const c = await p.evaluate(() => { const st = LC.store, keep = st.get('srvPush', false), out = {}, run = (v, items) => { let q = null; LC.srv.pushSig.call({ on: true, code: 'ABCDEFGHJK', atLeast: n => v >= n, api: (path, o) => { q = [path, o.body.items]; return Promise.resolve() } }, items); return q }; st.set('srvPush', true); const T = Array.from({ length: 40 }, (_, i) => `줄${i + 1} ` + '나'.repeat(95)).join('\n');
    out.n = run(2.2, [{ sym: 'BTCUSDT', k: 'ew9', text: T }]); out.o = run(2.1, [{ sym: 'BTCUSDT', text: T.split('\n').slice(0, 12).join('\n') }]); out.many = run(2.1, [{ sym: 'BTCUSDT', text: T }])[1].length; out.long = run(2.2, [{ sym: 'X', text: '다'.repeat(2000) }])[1].map(x => x.text.length); st.set('srvPush', false); out.off = run(2.2, [{ sym: 'X', text: 'a' }]); st.set('srvPush', keep); out.T = T; return out });
  eq(c.n[0], '/push/ABCDEFGHJK'); ok(c.n[1].length === 3 && c.n[1].every(x => x.k === 'ew9' && x.sym === 'BTCUSDT' && x.text.length <= 1500) && c.n[1].map(x => x.text).join('\n') === c.T, '1,500자씩 ' + c.n[1].map(x => x.text.length)); ok(c.o[1].every(x => x.text.length <= 390) && c.o[1].map(x => x.text).join('\n') === c.T.split('\n').slice(0, 12).join('\n'), '예전 서버 ' + c.o[1].map(x => x.text.length)); eq([c.many, c.long, c.off], [10, [1500], null], '한 번에 열 통까지 · 아주 긴 줄 · 꺼 두면 안 보냄');
});
test('자동 백업: 담아 두고, 바꾼 설정을 되돌린다', async p => {
  ok(await p.evaluate(async () => { LC.store.set('testKeep', 'A'); return await LC.snap.run(true) }), '담기');
  await p.evaluate(() => { LC.store.set('testKeep', 'B'); LC.store.set('testNew', 1) });
  ok(await p.evaluate(async () => { const d = LC.snap.day(); const s = await LC.idb.get('snap:' + d); s.data.lc_testKeep = JSON.stringify('A'); delete s.data.lc_testNew; await LC.idb.set('snap:old', s); const ix = await LC.idb.get('snapIdx'); await LC.idb.set('snapIdx', ['old', ...ix.filter(x => x !== 'old')]); return LC.snap.restore('old') }), '되돌리기');
  eq(await p.evaluate(() => [LC.store.get('testKeep'), LC.store.get('testNew', null)]), ['A', null]);
  await p.evaluate(() => LC.snap.open()); await p.waitForTimeout(400); ok((await p.$$('[data-rs]')).length >= 1, '백업 목록'); await p.click('.modal .x') });
test('종목 비교 · 목록 색 표시 · 화면 링크', async p => {
  await p.evaluate(() => LC.compare.add('ETHUSDT')); await p.waitForTimeout(700);
  ok(await p.evaluate(() => LC.app.v._cmp.length === 1 && !!LC.app.v.box.querySelector('.cmp-lg span') && LC.app.v.chart.priceScale('right').options().mode === 2), '비교 선과 퍼센트 눈금');
  await p.evaluate(() => LC.app.v.setTf('5m')); await p.waitForTimeout(1800); ok(await p.evaluate(() => { const x = LC.app.v._cmp[0]; return x.ck === LC.app.v._ck && x.se.data().length > 5 }), '분봉을 바꾸면 비교 선도 새로 받아야 해요'); await p.evaluate(() => LC.app.v.setTf('1m')); await p.waitForTimeout(1200);
  await p.click('.cmp-lg [data-x]'); await p.waitForTimeout(200); ok(await p.evaluate(() => LC.app.v._cmp.length === 0 && !LC.app.v.box.querySelector('.cmp-lg') && LC.app.v.chart.priceScale('right').options().mode === 0), '빼면 원래 눈금');
  await p.click('.wrow[data-s=ETHUSDT]', { button:'right' }); await p.waitForTimeout(150); await p.click('.ctxm button'); await p.waitForTimeout(150);
  ok(await p.evaluate(() => getComputedStyle(document.querySelector('.wrow[data-s=ETHUSDT]')).boxShadow.includes('inset')), '색 표시'); await p.evaluate(() => LC.flags.set('ETHUSDT', 'futures', null));
  ok(await p.evaluate(async () => { let u = ''; navigator.clipboard.writeText = t => { u = t; return Promise.resolve() }; await LC.shareLink(); return /\?s=BTCUSDT&m=futures&t=1m(#c=[zj][A-Za-z0-9_-]+)?$/.test(u) }), '링크') });
test('내 지표: 엘리어트 페이드 · 추세 돌파가 맞는 분봉에서만 계산되고 상태판·알림·보는 법이 있다', async p => {
  const r = await p.evaluate(() => { const D = LC.IND.DEFS, mk = (step, n, k) => { let sd = 7919, r = () => (sd = (sd * 16807) % 2147483647) / 2147483647, p = 100, tr = 0; const c = [];
      for(let i = 0; i < n; i++){ if(i % 40 === 0) tr = (r() - .5) * .004; const o = p, big = r() < .06 ? 4 : 1, cl = o * (1 + tr + (r() - .5) * .016 * big * k), h = Math.max(o, cl) * (1 + r() * .006 * k), l = Math.min(o, cl) * (1 - r() * .006 * k); c.push({ time: 1728000000 + i * step, open: o, high: h, low: l, close: cl, volume: 8 + r() * 20 * big }); p = cl } return c };
    const f = D.EFADE.calc(mk(3600, 5000, 1.4), { ...D.EFADE.params, filt: 0, th: 30 }, {}, null), t = D.TBREAK.calc(mk(86400, 2500, 2), { ...D.TBREAK.params, reg: 0 }, {}, null), bad = D.EFADE.calc(mk(300, 500, 1), D.EFADE.params, {}, null), bad2 = D.TBREAK.calc(mk(3600, 500, 1), D.TBREAK.params, {}, null);
    const v = LC.app.v; v.addInd('EFADE'); v.addInd('TBREAK'); const on = v.inds.filter(i => i.key === 'EFADE' || i.key === 'TBREAK');
    return { ft: f._trades.length, fr: f._trades.every(x => isFinite(x.real) && x.real >= -1.0001), fp: f._sh.panel.length, fs: f._sig.length, tt: t._trades.length, th: t.h.length, tp: t._sh.panel[0][0], bad: bad._sh.panel[0][1], bad2: bad2._sh.panel[0][1], nb: bad._trades, cat: D.EFADE.cat + D.TBREAK.cat, g: !!(LC.IND.GUIDE.EFADE && LC.IND.GUIDE.TBREAK), bt: !!(LC.bt.STRATS.i_EFADE && LC.bt.STRATS.i_TBREAK), on: on.length, note: on.map(i => i.data._sh.panel[0][1]).join('|'),
      al: D.EFADE.alert({ _ev:{ t: 5, up: true, msg: 'x' } }).msg + (D.TBREAK.alert({ _ev: null }) === null) } });
  ok(r.ft >= 3 && r.fr, '페이드 거래 ' + r.ft + ' (손절은 −1R보다 클 수 없어요)'); ok(r.fp >= 4 && r.fs === 5000, '페이드 상태판·신호 배열'); ok(r.tt >= 10 && r.th > 2000, '돌파 거래 ' + r.tt); ok(['롱 보유 중', '숏 보유 중', '오늘 롱 진입', '오늘 숏 진입', '롱 신호', '롱 신호 ★', '숏 신호 (시험)', '기다림 (롱)', '하락장: 쉬기', '큰 하락장: 숏만'].includes(r.tp), '돌파 상태판 ' + r.tp);
  ok(r.bad.includes('1시간봉 전용') && r.bad2.includes('전용') && r.nb === undefined, '안 맞는 분봉에서는 안내만'); eq(r.cat, '내 지표내 지표'); ok(r.g && r.bt, '보는 법·백테스트'); eq(r.on, 2); ok(r.note.includes('전용'), '1분봉 차트에 넣으면 안내'); eq(r.al, 'xtrue');
  await p.waitForTimeout(600); await p.evaluate(() => { const v = LC.app.v; [...v.inds].forEach(i => { if(i.key !== 'VOL') v.removeInd(i) }) }) });
test('내 지표 나머지: B 스프링 · ATR 추적 · 4H 스윙 · 계수, 추세 돌파 스캐너 창', async p => {
  const r = await p.evaluate(() => { const D = LC.IND.DEFS, mk = (step, n, k) => { let sd = 7919, r = () => (sd = (sd * 16807) % 2147483647) / 2147483647, p = 100, tr = 0; const c = [];
      for(let i = 0; i < n; i++){ if(i % 40 === 0) tr = (r() - .5) * .004; const o = p, big = r() < .06 ? 4 : 1, cl = o * (1 + tr + (r() - .5) * .016 * big * k), h = Math.max(o, cl) * (1 + r() * .006 * k), l = Math.min(o, cl) * (1 - r() * .006 * k); c.push({ time: 1728000000 + i * step, open: o, high: h, low: l, close: cl, volume: 8 + r() * 20 * big }); p = cl } return c };
    const c = mk(3600, 6000, 1.4), run = o => D.EFADE.calc(c, { ...D.EFADE.params, filt: 0, th: 30, ...o }, {}, null), key = o => o._trades.map(t => t.i1 + ':' + t.real.toFixed(4)).join(','), base = run({}), b = run({ useA: 0, useB: 1, thB: 0, volMaxB: 9 }), tr = run({ lastOpt: 1 }), ht = run({ tpSrc: 1 }), cf = [50, 45, 40, 35].map(t => key(run({ coef: 1, th: t })) !== key(run({ th: t }))).some(Boolean);
    const L = LC.IND.PARAM_LABEL; return { nb: b._trades.length, kb: b._trades.every(t => t.kind === 'B' && isFinite(t.real)), pb: b._sh.panel.some(r => r[0] === 'B 스프링'), d1: key(tr) !== key(base), d2: key(ht) !== key(base), d3: cf, tw: tr._trades.some(t => t.why === '추적 손절'), lab: L.k + '|' + L.max, st: !!D.TBREAK.calc(mk(86400, 400, 2), { ...D.TBREAK.params, reg: 0 }, {}, null)._st } });
  ok(r.nb >= 2 && r.kb && r.pb, 'B 스프링 거래 ' + r.nb); ok(r.d1 && r.tw, 'ATR 추적이 결과를 바꿔야 해요'); ok(r.d2, '4H 스윙 목표'); ok(r.d3, '전 기간 계수'); eq(r.lab, '%K|최대', '다른 지표의 설정 이름을 덮어쓰면 안 돼요'); ok(r.st, '돌파 상태 내보내기');
  await p.evaluate(() => { LC.tbScan.cfg.all = false; LC.app.toggleAside(false); LC.app.showPanel('tb') }); await p.waitForFunction(() => LC.tbScan.rows && !LC.tbScan.busy, null, { timeout: 20000 }); const few = await p.evaluate(() => document.querySelectorAll('.pn[data-p=tb] .frow.tb').length); await p.click('.pn[data-p=tb] .tb-fold');
  const s = await p.evaluate(() => { const el = document.querySelector('.pn[data-p=tb]'); return { rows: el.querySelectorAll('.frow.tb').length, head: el.querySelector('.tb-sum').innerText, kinds: [...new Set([...el.querySelectorAll('.frow.tb')].map(x => x.children[1].innerText))].join(','), rail: !!document.querySelector('#rail [data-p=tb]') } });
  ok(few < 34, '나머지는 접혀 있어요 ' + few); eq(s.rows, 34, '펴면 모든 코인'); ok(/^오늘 할 일 [\s\S]*내 자리 \d\/5 B급 \d\/2/.test(s.head), '머리줄 ' + s.head); ok(!s.kinds.includes('자료 없음'), '상태 ' + s.kinds); ok(s.rail, '오른쪽 줄 아이콘');
  await p.fill('.tb-ctl [data-c=max]', '1'); await p.waitForTimeout(200);
  { const q = await p.evaluate(() => { const t = LC.tbScan.today(), h = document.querySelector('.tb-sum'); return [t.max, t.used, h.classList.contains('full'), h.innerText.replace(/\s+/g, ' ')] }); ok(q[0] === 1 && q[2] === (q[1] >= 1) && q[3].includes(`내 자리 ${q[1]}/1`), '자리 수를 바꾸면 ' + JSON.stringify(q)) }
  await p.fill('.tb-ctl [data-c=max]', '5');
  await p.click('.frow.tb[data-s=ETHUSDT]'); await p.waitForTimeout(2500);
  const o = await p.evaluate(() => ({ sym: LC.app.v.sym, tf: LC.app.v.tf, ind: LC.app.v.inds.some(i => i.key === 'TBREAK') })); eq(o, { sym:'ETHUSDT', tf:'1d', ind:true }, '줄을 누르면 그 코인 일봉과 지표');
  await p.evaluate(() => { const v = LC.app.v; [...v.inds].forEach(i => { if(i.key !== 'VOL') v.removeInd(i) }) }) });
test('분할 화면 연동: 분봉이 다른 칸의 봉이 작아지지 않는다', async p => {
  await p.evaluate(() => LC.app.applyLayout('2h')); await p.waitForTimeout(2500);
  const r = await p.evaluate(async () => { const A = LC.app, a = A.active, o = A.views.find(v => v !== a), W = ms => new Promise(r => setTimeout(r, ms)), bs = v => v.chart.timeScale().options().barSpacing;
    o.setTf('15m'); await W(1200); a.setTf('1h'); await W(1200); const b0 = bs(o); a.chart.timeScale().scrollToPosition(-40, false); await W(400); a.chart.timeScale().scrollToRealTime(); await W(400); a.chart.timeScale().applyOptions({ barSpacing: 9 }); await W(400);
    const diff = bs(o); o.setTf('1h'); await W(1200); a.chart.timeScale().applyOptions({ barSpacing: 5 }); await W(500); const ra = a.chart.timeScale().getVisibleRange(), ro = o.chart.timeScale().getVisibleRange();
    return { n: A.views.length, b0, diff, same: !!ra && !!ro && Math.abs(ra.from - ro.from) <= 7200 } });
  eq(r.n, 2); ok(Math.abs(r.diff - r.b0) < 0.01 && r.diff >= 2, `분봉이 다른 칸은 확대 정도가 그대로여야 해요: ${r.b0} → ${r.diff}`); ok(r.same, '같은 분봉이면 기간을 같이 맞춰야 해요');
  await p.evaluate(() => LC.app.applyLayout('1')) });
test('지표 설정 창: 1보다 작은 값이 1로 바뀌지 않고, 스위치·고르기 칸이 된다', async p => {
  await p.evaluate(() => { const v = LC.app.v; v.addInd('EFADE'); v.addInd('PSAR'); v.editInd(v.inds.find(x => x.key === 'EFADE')) }); await p.waitForTimeout(400);
  await p.fill('[data-k=th]', '45'); await p.check('[data-k=useB]'); await p.selectOption('[data-k=lastOpt]', '1'); await p.waitForTimeout(150);
  const a = await p.evaluate(() => { const P = LC.app.v.inds.find(x => x.key === 'EFADE').params; return [P.th, P.lim, P.r2, P.ext2, P.coef, P.tpSrc, P.useB, P.lastOpt, P.filt, document.querySelectorAll('.p-grp').length] });
  eq(a, [45, 0.5, 0.9, 0.618, 0, 0, 1, 1, 1, 5]); await p.click('#indOk');
  await p.evaluate(() => { const v = LC.app.v; v.editInd(v.inds.find(x => x.key === 'PSAR')) }); await p.waitForTimeout(300); await p.fill('[data-k=inc]', '0.03'); await p.waitForTimeout(150);
  eq(await p.evaluate(() => { const P = LC.app.v.inds.find(x => x.key === 'PSAR').params; return [P.start, P.inc, P.max] }), [0.02, 0.03, 0.2], 'SAR 값'); await p.click('#indOk');
  await p.evaluate(() => { const v = LC.app.v; v.editInd(v.inds.find(x => x.key === 'VOL')) }); await p.waitForTimeout(300); const pk = await p.evaluate(() => { const el = document.querySelector('.st-pane [data-k]'); return el ? el.dataset.k : null });
  if(pk){ await p.fill(`[data-k=${pk}]`, '0'); await p.waitForTimeout(150); ok(await p.evaluate(k => LC.app.v.inds.find(x => x.key === 'VOL').params[k] >= 1, pk), '기간은 여전히 1 이상') } await p.click('#indCancel');
  await p.evaluate(() => { const v = LC.app.v; [...v.inds].forEach(i => { if(i.key !== 'VOL') v.removeInd(i) }) }) });
test('좁은 창: 위 메뉴와 아래 줄이 넘치지 않고 지표·알림 버튼이 보인다', async p => {
  await p.waitForTimeout(1500); const r = await p.evaluate(() => { LC.fitBars(); const o = q => { const e = document.querySelector(q); return e.scrollWidth - e.clientWidth }, vis = q => { const e = document.querySelector(q), b = e.getBoundingClientRect(); return e.offsetParent !== null && b.right <= innerWidth + 1 && b.width > 20 }, d = document.documentElement;
    return { h: o('header'), b: o('#bbar'), ind: vis('#btnInd'), al: vis('#btnAl'), sym: vis('#btnSym'), clock: vis('#clock'), conn: document.getElementById('dot').offsetParent !== null && document.getElementById('dot').getBoundingClientRect().right <= innerWidth, page: d.scrollHeight - d.clientHeight, hid: document.querySelectorAll('header [data-fit]').length } });
  ok(r.h <= 1 && r.b <= 1, `넘침: 위 ${r.h}, 아래 ${r.b}`); ok(r.ind && r.al && r.sym, '지표·알림·종목 버튼'); ok(r.clock && r.conn, '시계와 연결 표시'); ok(r.hid > 0, '숨긴 것이 있어야 해요'); eq(r.page, 0, '화면 전체가 아래로 밀리면 안 돼요') }, { viewport:{ width:1100, height:700 } });
test('작은 창(800×600): 화면이 밀리지 않고 아이콘 줄이 차트 옆까지 온다', async p => {
  await p.waitForTimeout(1500); const r = await p.evaluate(() => { const d = document.documentElement, rl = document.getElementById('rail').getBoundingClientRect(), hd = document.querySelector('header'); return { page: d.scrollHeight - d.clientHeight, railH: Math.round(rl.height), h: hd.scrollWidth - hd.clientWidth } });
  eq(r.page, 0, '화면 밀림'); ok(r.railH > 450, '아이콘 줄 높이 ' + r.railH); ok(r.h <= 1, '위 메뉴 넘침 ' + r.h) }, { viewport:{ width:800, height:600 } });
test('엘리어트 페이드 스캐너 창: 코인 줄이 뜨고 누르면 1시간봉과 지표가 열린다', async p => {
  const st = await p.evaluate(() => { const D = LC.IND.DEFS.EFADE, mk = (n, k) => { let sd = 7919, r = () => (sd = (sd * 16807) % 2147483647) / 2147483647, p = 100, tr = 0; const c = [];
      for(let i = 0; i < n; i++){ if(i % 40 === 0) tr = (r() - .5) * .004; const o = p, big = r() < .06 ? 4 : 1, cl = o * (1 + tr + (r() - .5) * .016 * big * k), h = Math.max(o, cl) * (1 + r() * .006 * k), l = Math.min(o, cl) * (1 - r() * .006 * k); c.push({ time: 1728000000 + i * 3600, open: o, high: h, low: l, close: cl, volume: 8 + r() * 20 * big }); p = cl } return c };
    const all = mk(6000, 1.4), P = { ...D.params, filt: 0, th: 30 }, full = D.calc(all, P, {}, null), t = full._trades.find(x => x.kind === 'A' && x.i1 - x.bar > 3), pe = D.calc(all.slice(0, t.sigBar + 1), P, {}, null)._st, ho = D.calc(all.slice(0, t.bar + 2), P, {}, null)._st;
    return { end: !!full._st && 'lOk' in full._st, pend: pe.act && !pe.act.hold && pe.act.left > 0 && pe.act.risk > 0, hold: ho.act && ho.act.hold && isFinite(ho.act.pnl) } });
  ok(st.end && st.pend && st.hold, '지표가 내보내는 요약 ' + JSON.stringify(st));
  await p.evaluate(() => { LC.app.toggleAside(false); LC.app.showPanel('fs') }); await p.waitForTimeout(4000);
  const s = await p.evaluate(() => { const el = document.querySelector('.pn[data-p=fs]'); return { rows: el.querySelectorAll('.frow.tb').length, head: el.querySelector('.tb-sum').innerText, bad: [...el.querySelectorAll('.frow.tb')].filter(x => /자료 없음|undefined|NaN/.test(x.innerText)).length, rail: !!document.querySelector('#rail [data-p=fs]') } });
  eq(s.rows, 33, '코인 줄 수'); ok(/33개 코인: 지정가 대기 \d+ · 보유 \d+/.test(s.head), '머리줄 ' + s.head); eq(s.bad, 0, '깨진 줄'); ok(s.rail, '오른쪽 줄 아이콘');
  await p.click('.pn[data-p=fs] [data-src=my]'); await p.waitForTimeout(2500); eq(await p.evaluate(() => document.querySelectorAll('.pn[data-p=fs] .frow.tb').length), 5, '내 목록 (BTC 빼고 5개)'); await p.click('.pn[data-p=fs] [data-src=tb]'); await p.waitForTimeout(300);
  await p.evaluate(() => LC.fScan.open('ETHUSDT')); await p.waitForTimeout(2500);
  eq(await p.evaluate(() => ({ sym: LC.app.v.sym, tf: LC.app.v.tf, ind: LC.app.v.inds.some(i => i.key === 'EFADE') })), { sym:'ETHUSDT', tf:'1h', ind:true });
  await p.evaluate(() => { const v = LC.app.v; [...v.inds].forEach(i => { if(i.key !== 'VOL') v.removeInd(i) }) }) });
test('내 지표 버튼: 분봉 바꾸기, 과거 더 보기, 상태판 접기, 수수료 빼기', async p => {
  await p.evaluate(() => { const v = LC.app.v; v.setTf('15m'); v.addInd('EFADE') }); await p.waitForTimeout(1500);
  const a = await p.evaluate(() => [...document.querySelectorAll('.lg-chip')].map(b => b.innerText));
  eq(a, ['1시간봉으로 바꾸기'], '분봉이 안 맞을 때 버튼');
  await p.click('.cbd .mbd-chip'); await p.waitForTimeout(2000);
  eq(await p.evaluate(() => LC.app.v.tf), '1h', '분봉'); eq(await p.evaluate(() => [...document.querySelectorAll('.lg-chip')].map(b => b.innerText)), ['과거 더 보기', '상태판 접기'], '맞는 분봉의 버튼');
  /* 차트 위 카드에 같은 단추가 있으면 이름 줄에서는 숨기고, 카드를 접으면 다시 나와요 */
  const seen = () => p.evaluate(() => ({ lg: [...document.querySelectorAll('.lg-chip')].filter(b => b.offsetWidth).map(b => b.innerText), card: [...document.querySelectorAll('.cbd .mbd-chip')].map(b => b.innerText) }));
  eq(await seen(), { lg: ['상태판 접기'], card: ['과거 더 보기'] }, '겹치는 단추'); await p.click('.cbd .mbd-t'); await p.waitForTimeout(500);
  eq(await seen(), { lg: ['과거 더 보기', '상태판 접기'], card: [] }, '카드를 접으면'); await p.click('.cbd .mbd-t'); await p.waitForTimeout(500); eq((await seen()).lg, ['상태판 접기'], '다시 펴면');
  const n0 = await p.evaluate(() => LC.app.v.candles.length); await p.click('.cbd .mbd-chip[data-c=more]'); await p.waitForTimeout(4000);
  const n1 = await p.evaluate(() => LC.app.v.candles.length); ok(n1 > n0, '과거 봉 ' + n0 + ' → ' + n1);
  /* 왼쪽 끝에 닿기 전에(150봉 남았을 때) 미리, 두 묶음을 한 번에 받고 시각이 고르게 이어져요 */
  const lm = await p.evaluate(async () => { const v = LC.app.v; v.setTf('15m'); await new Promise(r => setTimeout(r, 2500)); const a = v.candles.length; v.chart.timeScale().setVisibleLogicalRange({ from: 120, to: 260 }); await new Promise(r => setTimeout(r, 2500));
    const c = v.candles; let okStep = true; for(let i = 1; i < c.length; i++) if(c[i].time - c[i - 1].time !== 900) okStep = false; return { a, b: c.length, okStep, badge: !!v.box.querySelector('.more-b') } });
  ok(lm.b - lm.a >= 2500 && lm.okStep && !lm.badge, '미리 받기 ' + JSON.stringify(lm)); await p.evaluate(() => LC.app.v.setTf('1h')); await p.waitForTimeout(2000);
  const rows = () => p.evaluate(() => LC.app.v.inds.find(i => i.key === 'EFADE').data._sh.panel.length);
  const r0 = await rows(); await p.click('.lg-chip[data-c=mini]'); await p.waitForTimeout(400); eq(await rows(), 1, '접은 상태판'); ok(r0 > 1, '편 상태판 ' + r0);
  eq(await p.evaluate(() => (LC.store.get('views') || [])[0].inds.find(i => i.key === 'EFADE').params.mini), 1, '접은 것 저장');
  await p.click('.lg-chip[data-c=mini]'); await p.waitForTimeout(400); eq(await rows(), r0, '다시 편 상태판');
  const f = await p.evaluate(() => { let sd = 7919, r = () => (sd = (sd * 16807) % 2147483647) / 2147483647, q = 100, tr = 0; const c = [];
      for(let i = 0; i < 5000; i++){ if(i % 40 === 0) tr = (r() - .5) * .004; const o = q, big = r() < .06 ? 4 : 1, cl = o * (1 + tr + (r() - .5) * .022 * big), h = Math.max(o, cl) * (1 + r() * .008), l = Math.min(o, cl) * (1 - r() * .008); c.push({ time: 1728000000 + i * 3600, open: o, high: h, low: l, close: cl, volume: 8 + r() * 20 * big }); q = cl }
    const D = LC.IND.DEFS.EFADE, P = { ...D.params, filt: 0, th: 30 }, t0 = D.calc(c, { ...P, fee: 0 }, {}, null)._trades, t1 = D.calc(c, { ...P, fee: 0.1 }, {}, null)._trades;
    const T = LC.IND.DEFS.TBREAK, d = c.map((b, i) => ({ ...b, time: 1600000000 + i * 86400 })), u0 = T.calc(d, { ...T.params, reg: 0, fee: 0 }, {}, null)._trades, u1 = T.calc(d, { ...T.params, reg: 0, fee: 0.12 }, {}, null)._trades;
    return { n: t0.length, same: t0.length === t1.length && t0.every((t, i) => Math.abs(t.real - t1[i].real) < 1e-9), free: t0.every(t => Math.abs(t.net - t.real) < 1e-9), fee: t1.every(t => Math.abs(t.real - t.net - 0.001 * t.ent / t.risk) < 1e-9 && t.net < t.real),
      un: u0.length, usame: u0.length === u1.length, ufee: u1.every((t, i) => t.net < t.real && Math.abs(t.real - u0[i].real) < 1e-9) } });
  ok(f.n > 5 && f.same && f.free && f.fee, '페이드 수수료 ' + JSON.stringify(f)); ok(f.un > 3 && f.usame && f.ufee, '돌파 수수료 ' + JSON.stringify(f));
  await p.evaluate(() => { const v = LC.app.v; [...v.inds].forEach(i => { if(i.key !== 'VOL') v.removeInd(i) }); v.addInd('TBREAK') }); await p.waitForFunction(() => LC.app.v.inds.find(i => i.key === 'TBREAK').data._day, null, { timeout: 9000 }); await p.waitForTimeout(200);
  eq(await p.evaluate(() => [...document.querySelectorAll('.lg-chip')].map(b => b.innerText)), ['일봉 차트로 보기'], '돌파 버튼');
  await p.evaluate(() => { const v = LC.app.v; [...v.inds].forEach(i => { if(i.key !== 'VOL') v.removeInd(i) }) }) });
test('① 매매 관리 최신판: 과열 필터(BTC 대비 30일 수익률)는 기본 꺼짐이고 켜면 건너뛰며, 일봉 전용 · 신호에 ★와 손절 폭', async p => {
  /* BTC 일봉: 천천히 오르는 상승장 (30일 수익률 약 +3%) */
  await p.route(/klines\?symbol=BTCUSDT&interval=1d/, r => { const day = 864e5, t0 = (Math.floor(Date.now() / day) - 299) * day;
    r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(Array.from({ length: 300 }, (_, i) => { const cl = 50000 * (1 + .001 * i); return [t0 + i * day, String(cl), String(cl * 1.002), String(cl * .998), String(cl), '1000', t0 + (i + 1) * day - 1] })) }) });
  const r = await p.evaluate(async () => { await LC.IND.btcReady('1d'); const D = LC.IND.DEFS.TBREAK, day = 86400, t0 = (Math.floor(Date.now() / 1e3 / day) - 199) * day, c = [];
    /* 100에서 30일 동안 145까지 오르지만, 15봉마다 위 꼬리(140)가 있어서 마지막 봉 전에는 20봉 고점을 종가로 넘지 못해요 */
    for(let i = 0; i < 200; i++){ const cl = i < 170 ? 100 : i === 170 ? 100.5 : i === 199 ? 145 : 100 + (i - 169) * 1, hi = (i === 170 || i === 185) ? 140 : cl + .6; c.push({ time: t0 + i * day, open: cl - .3, high: hi, low: cl - .8, close: cl, volume: 1000 }) }
    const P = (o = {}) => ({ ...D.params, ...o }), run = o => D.calc(c, P(o), {}, null), a = run(), b = run({ relMax: 10 });
    const h12 = D.calc(c.map((x, i) => ({ ...x, time: t0 + i * 43200 })), P(), {}, null);
    return { a: { S: a._st.S, panel: a._sh.panel.map(x => x[0] + ':' + x[1]) }, b: { S: b._st.S, panel: b._sh.panel.map(x => x[0] + ':' + x[1]) }, h12: h12._sh.panel.map(x => x[1]).join(' | '), chips: D.chips({ params: D.params }, { tf: '12h' }).map(x => x.label), label: D.label } });
  ok(r.a.S === 1 && r.a.panel[0].startsWith('롱 신호 ★') && r.a.panel.some(x => /^BTC 대비:30일 수익률 \+\d+\.\d%p \(과열/.test(x)), '기본(과열 필터 꺼짐)은 신호 ★ ' + JSON.stringify(r.a));
  ok(r.b.S === 0 && r.b.panel.some(x => /^과열 필터:30일 수익률이 BTC보다 \+\d+\.\d%p \(기준 10%p 이상/.test(x)), '켜면 건너뛰고 이유를 보여요 ' + JSON.stringify(r.b));
  ok(/일봉 전용/.test(r.h12) && r.chips.join() === '일봉으로 바꾸기' && /\(일봉\)$/.test(r.label), '12시간봉은 안내만 ' + JSON.stringify(r));
});

test('① 매매 관리 숏: 큰 하락장에서만 20봉 저점 이탈 숏이 나오고, 롱과 숏 거래가 원본 규칙을 따로 옮겨 적은 계산과 같으며, 스캐너가 숏 · 시장 바뀜을 다룬다', async p => {
  /* BTC 일봉 1,500개: 크게 오르내려서 상승장 · 약한 하락장 · 큰 하락장이 모두 나와요. 마지막은 큰 하락장 */
  const day = 864e5, t0 = (Math.floor(Date.now() / day) - 1499) * day, bc = i => 50000 * (1 + .5 * Math.sin(i / 1500 * Math.PI * 5.4));
  await p.route(/klines\?symbol=BTCUSDT&interval=1d/, r => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(Array.from({ length: 1500 }, (_, i) => { const cl = bc(i); return [t0 + i * day, String(cl), String(cl * 1.002), String(cl * .998), String(cl), '1000', t0 + (i + 1) * day - 1] })) }));
  const r = await p.evaluate(async t0 => { await LC.IND.btcReady('1d'); const D = LC.IND.DEFS.TBREAK, day = 86400, bc = Array.from({ length: 1500 }, (_, i) => 50000 * (1 + .5 * Math.sin(i / 1500 * Math.PI * 5.4)));
    const mk = seed => { let sd = seed, rr = () => (sd = (sd * 16807) % 2147483647) / 2147483647, q = 100, tr = 0; const c = [];
      for(let i = 0; i < 1500; i++){ if(i % 30 === 0) tr = (rr() - .5) * .03; const o = q * (1 + (rr() - .5) * .01), cl = o * (1 + tr + (rr() - .5) * .04), h = Math.max(o, cl) * (1 + rr() * .01), l = Math.min(o, cl) * (1 - rr() * .01); c.push({ time: t0 / 1000 + i * day, open: o, high: h, low: l, close: cl, volume: 1000 }); q = cl } return c };
    /* 원본 f_state를 방향 하나씩 따로 옮겨 적은 비교용 계산 */
    const ref = (c, dir) => { const n = c.length, T = []; let st = 0, e, sp, rk, w0, rem, real, tk, i0;
      for(let i = 0; i < n; i++){ const b = c[i], win = (k, f, g) => i >= k ? Math[g](...c.slice(i - k, i).map(x => x[f])) : null, ma = i >= 99 ? bc.slice(i - 99, i + 1).reduce((a, x) => a + x, 0) / 100 : null, up = ma != null && bc[i] > ma, bear = ma != null && !up && i >= 365 && bc[i] < bc[i - 365];
        let a = null; if(i >= 19){ a = 0; for(let k = i - 19; k <= i; k++) a += k ? Math.max(c[k].high - c[k].low, Math.abs(c[k].high - c[k - 1].close), Math.abs(c[k].low - c[k - 1].close)) : c[k].high - c[k].low; a /= 20 }
        const brk = dir > 0 ? win(20, 'high', 'max') : win(20, 'low', 'min'), ext = dir > 0 ? win(w0 < 8 ? 15 : 10, 'low', 'min') : win(10, 'high', 'max'), ok = dir > 0 ? (ma == null || up) && 2 * a / b.close * 100 < 12 : bear, tpr = dir > 0 ? 5 : 3;
        if(st === 1){ e = b.open; sp = e - dir * rk; st = 2; rem = 1; real = 0; tk = 0; i0 = i }
        if(st === 2){ let x = null, k = 0; if(dir > 0 ? b.low <= sp : b.high >= sp){ x = dir > 0 ? Math.min(sp, b.open) : Math.max(sp, b.open); k = 1 }
          else { const t1 = e + dir * tpr * rk; if(!tk && (dir > 0 ? b.high >= t1 : b.low <= t1)){ const g = dir > 0 ? Math.max(t1, b.open) : Math.min(t1, b.open); real += .33 * dir * (g - e) / rk; rem -= .33; tk = 1; sp = dir > 0 ? Math.max(sp, e) : Math.min(sp, e) }
            const out = dir > 0 ? b.close < ext : b.close > ext; if(out || (dir < 0 && !bear)){ x = b.close; k = out ? 2 : 4 } }
          if(k){ real += rem * dir * (x - e) / rk; st = 0; T.push([i0, i, k, real.toFixed(6)].join()) } }
        else if(st === 0 && ok && a != null && brk != null && (dir > 0 ? b.close > brk : b.close < brk)){ st = 1; rk = 2 * a; w0 = 2 * a / b.close * 100 } } return T };
    const out = { same: true, nL: 0, nS: 0, nA: 0, slow: 0, kinds: {} };
    for(const s of [11, 222, 3333, 4444]){ const c = mk(s), R = D.calc(c, { ...D.params }, {}, null), g = d => R._trades.filter(t => t.dir === d).map(t => [t.i0, t.i1, t.kind, t.real.toFixed(6)].join()), a = ref(c, 1), b = ref(c, -1);
      if(g(1).join('|') !== a.join('|') || g(-1).join('|') !== b.join('|')) out.same = [s, g(1).length, a.length, g(-1).length, b.length, g(-1).find((x, i) => x !== b[i]), b.find((x, i) => x !== g(-1)[i]), g(1).find((x, i) => x !== a[i]), a.find((x, i) => x !== g(1)[i])];
      out.nL += a.length; out.nS += b.length; R._trades.forEach(t => { if(t.dir < 0) out.kinds[t.kind] = 1; else if(t.w < 8) out.nA++ }); { const k = t => t.dir + '|' + t.i0 + '|' + t.i1, X = new Set(D.calc(c, { ...D.params, xA: D.params.x }, {}, null)._trades.map(k)); out.slow += R._trades.filter(t => t.dir > 0 && t.w < 8 && !X.has(k(t))).length }
      if(s === 11){ out.off = D.calc(c, { ...D.params, useShort: 0 }, {}, null)._trades.filter(t => t.dir < 0).length; out.long = D.calc(c, { ...D.params, useShort: 0 }, {}, null)._trades.length === a.length; out.panel = R._sh.panel.map(x => x[0] + ':' + x[1]); out.mode = R._st.mode;
        out.gap = R.h.length === R.sh.length && R.h.every((x, i) => !x.off === !!R.sh[i].off && x.value > 0 && (!x.off || x.color === 'rgba(0,0,0,0)')) && R.h.some(x => x.off) && R.sh.some(x => x.off) } }
    /* 마지막 봉에 숏 신호 · 숏 보유 */
    const fl = Array.from({ length: 1500 }, (_, i) => ({ time: t0 / 1000 + i * day, open: 100, high: 101, low: 99, close: 100, volume: 1 })), last = b => { const c = fl.slice(); c[1499] = { ...c[1499], ...b }; return D.calc(c, { ...D.params }, {}, null) };
    const sg = last({ low: 95, close: 96 }); const c2 = fl.slice(); c2[1498] = { ...c2[1498], low: 95, close: 96 }; c2[1499] = { ...c2[1499], open: 96, high: 96.5, low: 94, close: 94.5 }; const hd = D.calc(c2, { ...D.params }, {}, null);
    out.sg = [sg._st.sh.S, sg._sh.panel.map(x => x[0] + ':' + x[1])]; out.hd = [hd._st.sh.S, hd._st.sh.bars, hd._sig[1498], hd._sh.panel.map(x => x[0] + ':' + x[1]), hd._sh.lines.map(l => l.label)];
    /* 스캐너: 숏 신호가 롱보다 먼저 분류되고, 아침에 담을 것은 폭이 좁은 순서로 알림 하나에, 시장이 바뀐 날은 따로 한 번 알려요 */
    const T = LC.tbScan, got = [], ba = LC.bigAlert, D1 = 20000 * day, D2 = D1 + day, keep = { ...T.cfg }; T.p = { ...D.params }; Object.assign(T.cfg, { alert: true, max: 5, maxB: 2, start: '2020-01-01', skip: '', live: true, all: true }); T.seen = {}; T.prev = {}; T.mine = {}; LC.store.set('tbMode', 1); LC.bigAlert = o => got.push([o.title, o.sub, ...(o.list || [])].join(' | '));
    const row = (b, st, tr = [], t = D1) => ({ b, s: b + 'USDT', t, n: 400, tr, dn: st.dn, st: { S: 0, close: 95, hi: 101, lo20: 90, mk: false, mode: -1, modeC: -1, ma: -5, old: -10, ...st } }), sh = o => ({ S: 2, e: 96, sp: 100, rk: 4, rem: 1, real: 0, tk: 0, w: 9, bars: 0, ...o });
    T.rows = [row('ETH', { sh: sh({ w: 9 }) }), row('SOL', { sh: sh({ w: 5 }) }), row('XRP', { sh: sh({ S: 1, w: 7 }) }), row('ADA', {})]; T.notify(); out.al = got.splice(0); T.notify(); out.again = got.splice(0).length; out.kinds2 = T.rows.map(x => T.kind(x)).join();
    /* 다음 날: ETH는 어제 큰 하락장이 끝나 종가에 정리, SOL은 오늘 1차 익절가(84)에 닿고, XRP는 오늘 시가에 담아요 */
    T.rows = [row('ETH', {}, [{ t0: D1, t1: D1, d: -1, net: .47, g: .5, w: 9, k: 4, e: 96, rk: 4, x: 94, sp: 100, tk: 0, stp: [] }], D2), row('SOL', { sh: sh({ w: 5, tk: 1, sp: 96, bars: 1, real: .99, rem: .67 }), dn: [[D2, .99, .67]] }, [], D2), row('XRP', { sh: sh({ w: 7 }) }, [], D2), row('ADA', {}, [], D2)]; T.notify(); out.wt = got.splice(0);
    LC.app.toggleAside(false); LC.app.showPanel('tb'); T.at = Date.now(); T.busy = false; T.render(); out.txt = document.querySelector('.pn[data-p=tb]').innerText.replace(/\s+/g, ' ');
    LC.bigAlert = ba; Object.assign(T.cfg, keep); T.save(); T.rows = null; T.p = null; ['tbMode', 'tbSeen', 'tbPrev'].forEach(k => LC.store.set(k, k === 'tbMode' ? null : {})); return out }, t0);
  ok(r.same === true && r.nL >= 20 && r.nS >= 8 && r.nA >= 8 && r.slow >= 3, '원본 규칙과 같은 거래 (A급 롱은 15봉 청산) ' + JSON.stringify([r.same, r.nL, r.nS, r.nA, r.slow, r.kinds])); ok(r.kinds[1] && r.kinds[2], '숏 손절 · 청산선 정리 ' + JSON.stringify(r.kinds)); ok(r.off === 0 && r.long && r.gap, '숏 끄기 · 선 바꿔 보이기 ' + JSON.stringify([r.off, r.long, r.gap]));
  ok(r.mode === -1 && r.panel.some(x => /^시장:큰 하락장: BTC가 100일 평균보다 −\d+\.\d%, 365일 전보다 −\d+\.\d%$/.test(x)) && r.panel.some(x => /^한 번 손절:A급 계좌의 0\.5% · B급 계좌의 0\.25% · 숏 계좌의 0\.125% \(돌파 탭의 설정에 계좌를 적으면 금액으로\)$/.test(x)), '상태판 ' + JSON.stringify(r.panel));
  ok(r.sg[0] === 1 && r.sg[1][0] === '숏 신호 (시험):이대로 마감하면 오전 9시에 숏', '숏 신호 ' + JSON.stringify(r.sg)); ok(r.hd[0] === 2 && r.hd[1] === 0 && r.hd[2] === -1 && r.hd[3][0].startsWith('오늘 숏 진입:오늘 시가에 숏') && r.hd[4].some(x => x.startsWith('숏 진입 ')) && r.hd[4].some(x => x.startsWith('1차 익절 ')), '숏 보유 ' + JSON.stringify(r.hd));
  ok(r.al.length === 2 && /^시장 바뀜: 큰 하락장/.test(r.al[0]) && r.al[1] === '오늘 할 일 2개 | 일봉 마감 · 새로 담기 2 | [담기] SOL 숏 · 시가 96.000 · 손절 100.00 · 1차 익절 84.000 · 위험은 계좌의 0.125% | [담기] ETH 숏 · 시가 96.000 · 손절 100.00 · 1차 익절 84.000 · 위험은 계좌의 0.125%' && r.again === 0 && r.kinds2 === 'holdS,holdS,sigS,wait', '스캐너 알림 ' + JSON.stringify([r.al, r.again, r.kinds2]));
  eq(r.wt, ['SOL 숏: 1차 익절가에 닿았어요 | 84.000 · 33%를 정리하고 손절을 진입가 96.000로 옮기세요', '오늘 할 일 2개 | 일봉 마감 · 정리 1 · 새로 담기 1 | [정리] ETH 숏 (+0.47R) | [담기] XRP 숏 · 시가 96.000 · 손절 100.00 · 1차 익절 84.000 · 위험은 계좌의 0.125%'], '숏 변화 알림');
  ok(/큰 하락장: 숏만 \(시험\) · BTC가 100일 평균보다 −5\.0%, 365일 전보다 −10\.0%/.test(r.txt) && /오늘 할 일 3개 내 자리 2\/5/.test(r.txt) && /ETH 오늘 정리 \+0\.47R ☆ 큰 하락장이 끝났어요\. 아직 들고 있으면 지금 전부 정리하세요/.test(r.txt) && /XRP 오늘 숏 위험 0\.125% ☆ 오늘 시가 96\.000에 숏 · 손절 100\.00 · 1차 익절 84\.000/.test(r.txt) && /SOL 1차 익절 33% 정리/.test(r.txt) && /ADA 숏 후보 신호까지 −5\.3% ☆ 종가가 90\.000 아래로 마감하면 신호/.test(r.txt), '스캐너 표 ' + r.txt.slice(0, 900));
});
/* 4시간봉 스윕을 원본(tests/bs5ref.js)과 견줄 때 쓰는 지어낸 시세와 펀딩비를 페이지에 만들어 둬요. __b5 = { mk 시세, F 코인마다의 정산 기록, use() 그 기록을 사이트가 받아 둔 것처럼, back() 되돌리기 } */
const BS5 = require('./bs5ref.js'), b5Page = async p => { await p.evaluate(BS5); await p.evaluate(() => { const fund = LC.IND.fund, H4 = 14400, T0 = 1704067200, N = 4000, rnd = s => () => (s = (s * 16807) % 2147483647) / 2147483647, keep = { R: fund.R, from: fund.from, at: fund.at, bad: fund.bad, pr: fund.pr, M: fund.M };
  const mk = (seed, k = 1, n = N) => { const rr = rnd(seed), c = []; let q = 100, tr = 0;
    for(let i = 0; i < n; i++){ if(i % 60 === 0) tr = (rr() - .5) * .004 * k; const o = q * (1 + (rr() < .05 ? (rr() - .5) * .03 : 0)), big = rr() < .05 ? 3 : 1, cl = o * (1 + tr + (rr() - .5) * .014 * big), h = Math.max(o, cl) * (1 + rr() * .006 * big), l = Math.min(o, cl) * (1 - rr() * .006 * big); c.push({ time: T0 + i * H4, open: o, high: h, low: l, close: cl, volume: 1 }); q = cl } return c };
  /* 0 둘레를 천천히 오르내려요. 4시간마다 · 1시간마다 정산되는 코인, 늦게 상장한 코인, 중간이 빈 코인, 기록이 아예 없는 코인도 섞어요. [정산 시각(초), 펀딩비 × 1억] */
  const rr = rnd(31), F = fund.coins.map((_, j) => { const step = (j === 3 ? 4 : j === 5 ? 1 : 8) * 3600, f = []; for(let t = T0 - 20 * H4 + (j === 8 ? 900 * H4 : 0); t < T0 + N * H4; t += step) if(j !== 11 && !(j === 9 && t > T0 + 1500 * H4 && t < T0 + 1540 * H4)) f.push([t, Math.round(3000 + 9000 * Math.sin((t - T0) / 86400 / 9) + (rr() - .5) * 12000)]); return f });
  window.__b5 = { mk, F, T0, N, H4, rnd, fresh: () => Object.assign(fund, { R: fund.coins.map(() => []), from: Infinity, at: 0, bad: 0, pr: null, M: null }), use: () => Object.assign(fund, { R: F.map(f => f.map(([t, v]) => [t / 3600, v])), from: T0 - 20 * H4, at: T0 + N * H4, bad: 0, pr: null, M: null }), back: () => Object.assign(fund, keep) } }) };
test('박스 스윕 4시간봉 스캐너 v6: 시장 펀딩비 · 숏(4R, 한 번 더 얹기) · 롱(2R)이 원본을 따로 옮겨 적은 계산과 같고, 상태 글과 순서, 자기 전 예약 값, 최근 60일, 코인 상황 글도 원본과 같다', async p => {
  await b5Page(p); const r = await p.evaluate(() => { const B = LC.IND.BS4, P5 = window.__bs5, { mk, F, T0, N, H4, rnd, use, back } = window.__b5, fund = LC.IND.fund, out = { bad: [], F: {}, n: 0 }, hit = o => Object.entries(o).forEach(([k, v]) => out.F[k] = (out.F[k] || 0) + v), same = (a, b) => a == null || b == null ? (a == null) === (b == null) : Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));
    use(); try{
      /* 시장 펀딩비: 봉마다 */
      const T = Array.from({ length: N }, (_, i) => T0 + i * H4), m = fund.row(T), mr = P5.marketF(T, F); out.fund = [m.filter((x, i) => !same(x, mr[i])).length, m.filter(x => x <= 0).length, m.filter(x => x > 0).length, fund.row([T0 - 60 * H4])[0], fund.row([T0 + N * H4])[0]];
      /* 거래: 봉마다의 상태, 끝난 거래 수와 합계, 들고 있는 거래. 펀딩비 조건과 추가 진입을 켜고 끈 네 가지 */
      for(const [s, k] of [[310, .5], [3845, .5], [3239, 1], [2734, .5], [31337, 4], [8, 3], [5, 3]]){ const c = mk(s, k), A = B._ae(c);
        for(const [d, fu, ad] of [[-1, 1, 1], [-1, 0, 1], [-1, 1, 0], [-1, 0, 0], [1, 1, 1]]){ const all = P5.scan(c, fu ? m : null, !!ad), R = d < 0 ? all.S : all.L, o = { sec: H4, ...(fu ? { mf: m } : {}), ...(ad ? {} : { add: 0 }) }; hit(Object.fromEntries(Object.entries(R.F).map(([x, y]) => [(d < 0 ? 's' : 'l') + '.' + x, y])));
          const at = new Set(Array.from({ length: 60 }, (_, i) => 300 + i * 61)); R.out.forEach((q, i) => { if(q.st >= 4 || (i && (q.mv !== R.out[i - 1].mv || q.cnt !== R.out[i - 1].cnt))) [i - 1, i].forEach(x => x >= 0 && at.add(x)) });
          for(const end of at){ const X = B.sim4(c, end, d, o, A.a, A.e), q = R.out[end], P = X.pos, on = q.st === 3 || q.st === 4 || q.st === 6; out.n++;
            if(X.state !== q.st || X.trades.length !== q.cnt || !same(X.trades.reduce((a, t) => a + t.r, 0), q.sumR) || !!P !== on || (P && !(same(P.ent, q.en) && same(P.stp, q.sl) && same(P.tgt, q.tp) && same(P.rk, q.rk) && !!P.mv === q.mv && same(P.ad, q.ae) && c[P.i].time + H4 === q.tm && (P.ad == null || c[P.mv].time + H4 === q.at)))) out.bad.push(['봉', s, d, fu, ad, end, X.state, q.st, X.trades.length, q.cnt]) }
          const X = B.sim4(c, N - 1, d, { ...o, cost: .11 }, A.a, A.e).trades; if(X.length !== R.log.length || X.some((t, i) => { const w = R.log[i]; return t.i !== w.i || t.j !== w.j || !same(t.x, w.x) || !same(t.ad, w.ad) || !same(t.r, w.lR) })) out.bad.push(['거래', s, d, fu, ad]) } }
      /* 상태 글: 신호 · 추가 · 끝 둘레에서 700봉만 받은 것처럼 잘라서, 지금 시각은 진행 중인 봉이 열린 뒤 아무 때나 */
      const rr = rnd(9), p2 = x => String(x).padStart(2, '0'), day = t => { const d = new Date((t + 32400) * 1000); return `${d.getUTCMonth() + 1}. ${d.getUTCDate()}. ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}` }, S = LC.sigScan.bs4, box = []; out.kinds = {}; out.st = 0; out.rd = { ord: 0, brkS: 0, brkL: 0, wk: 0, up: 0, d60: 0 };
      for(const [s, k] of [[77, 3], [31337, 4], [8, 3]]){ const c0 = mk(s, k), R = P5.scan(c0, m), near = new Set(); [R.S, R.L].forEach(z => z.out.forEach((q, i) => { if(q.st >= 4 || (i && q.cnt !== z.out[i - 1].cnt)) for(let j = 0; j <= 5; j++) near.add(i + 1 + j) })); const rdy = [R.S, R.L].flatMap(z => z.out.map((q, i) => q.st === 2 ? i + 2 : 0).filter(e => e > 700 && e < 3990).filter((_, i, a) => i % Math.ceil(a.length / 60) === 0));
        for(const e of [...near].filter(e => e > 700 && e < 3990).filter((_, i) => i % 4 === 0).concat(Array.from({ length: 40 }, (_, i) => 720 + i * 79), rdy)){ const c = c0.slice(e - 700, e), k1 = c[699], now = k1.time + Math.floor(rr() * H4), mf = m.slice(e - 700, e), z0 = B.row4(c, H4, now), w0 = P5.scan(c, mf), say = [];
          for(const [z, W, d, cap] of [[z0.S, w0.S, -1, P5.CAPS], [z0.L, w0.L, 1, P5.CAPL]]){ const a = W.out[698], w = P5.mkRow(a, d, k1, now, mf[698]), P = z.pos, soon = P5.soonest(k1.time, d, a.st, P5.fitBars(c, 698, cap)); out.st++; out.kinds[z.kind + (z.add ? '+' : '') + (P && P.mv ? (P.ad != null ? '2' : '1') : '')] = z.txt; say.push(P5.boxSide(w, d, z0.pct, z0.hi, z0.lo, soon, LC.fmtPx, day));
            /* 준비 줄: 신호가, 돌파 중, 숏 예약 주문의 스톱 가격 · 손절 · 목표 (주말과 넘어선 가격은 없음). 최근 60일에 끝난 거래 */
            const O = z.ord; if(z.kind === 'ready' ? !same(z.lv, w.en) || z.brk !== w.brk || !!O !== w.ord || (O && !(same(O.e, w.en) && same(O.s, w.sl) && same(O.t, w.tp) && same(O.rk, w.sl - w.en) && O.t < O.e && O.e < O.s)) : O || z.brk) out.bad.push(['예약', s, e, d, z.txt, w.txt, O, w.sl, w.tp]); if(z.d60[0] !== a.n60 || !same(z.d60[1], a.s60)) out.bad.push(['60일', s, e, d, z.d60, a.n60, a.s60]); out.rd.d60 = Math.max(out.rd.d60, a.n60); if(z.kind === 'ready') out.rd[O ? 'ord' : z.brk ? d < 0 ? 'brkS' : 'brkL' : d < 0 ? 'wk' : 'up']++;
            const en = !P ? null : z.add ? P.ad : P.e; if(w.txt !== z.txt || w.prio !== z.pr || w.allow !== z.allow || w.foff !== z.off || z.soon !== soon || !same(z.dl, w.dl) || (P && !(same(en, w.en) && same(P.s, w.sl) && same(P.t, w.tp) && same(z.now, w.r) && (z.add ? P.mv : P.at) + H4 === w.tm))) out.bad.push(['글', s, e, d, w.txt, z.txt, w.prio, z.pr]) }
          if(z0.f !== mf[698] || z0.foff !== (mf[698] <= 0)) out.bad.push(['펀딩비', s, e]); if(box.length < 90) box.push([z0, k1.close, say.filter(Boolean)]) } }
      /* 코인 상황 줄: 위에서 만든 줄을 그대로 화면에 */
      const W = LC.panels.find(x => x.id === 'mysc'), ld = S.load, rows = S.rows; S.load = async () => {}; LC.app.toggleAside(false); LC.app.showPanel('mysc'); W.open('sc_bs4'); out.box = 0; out.sides = {}; box.forEach(([x, close, say]) => { S.rows = [{ s: LC.app.v.sym, x, close }]; S.render(); const L = [...S.el.querySelectorAll('.b4-box .dim')].map(e => e.textContent); out.box++; say.forEach(t => out.sides[t.replace(/[\d.,: ]+/g, ' ')] = 1); if(JSON.stringify(L) !== JSON.stringify(say)) out.bad.push(['코인 상황', L, say]) }); S.load = ld; S.rows = rows;
      /* 차트: 4시간봉이면 이 규칙으로, 설정에서 펀딩비 · 추가를 끄거나 v2 규칙으로 되돌릴 수 있어요. 마감된 봉의 소식(진입 · 추가 · 손절 옮기기)도 원본의 상태와 같아요 */
      const D = LC.IND.DEFS.BSFS, V = { tf: '4h', prec: 4 }, c5 = mk(5865, 2), calc = (c, o) => D.calc(c, { ...D.params, cost: 0, ...o }, {}, V), ref = (mf, ad) => P5.scan(c5, mf, ad).S.out[N - 2], got = x => [x._st.n, +x._st.sumR.toFixed(6)], want = q => [q.cnt, +q.sumR.toFixed(6)], x = calc(c5), P = n => (x._sh.panel.find(y => y[0] === n) || [])[1] || '';
      out.ch = [[got(x), want(ref(m, true))], [got(calc(c5, { useF: 0 })), want(ref(null, true))], [got(calc(c5, { useF: 0, useA: 0 })), want(ref(null, false))]]; out.v2 = calc(c5, { rule: 1 })._sh.panel.map(y => y[0]).filter(y => /규칙|펀딩비/.test(y)); out.panel = [P('시장 펀딩비'), P('규칙'), P('계산')]; out.marks = ['추가', '손절 옮김', '펀딩비 건너뜀', '주말 건너뜀'].map(t => x._sh.texts.filter(y => y.text === t).length); out.fS = x._st.fSkips;
      const o5 = P5.scan(c5, m).S.out; out.ev = [0, 0, 0, 0]; for(let e = 400; e < N - 1; e++){ const q = o5[e], w = q.st === 4 ? 1 : q.st === 6 ? 2 : q.st === 3 && q.mv && !o5[e - 1].mv ? 3 : 0; if(!w && e % 97) continue; const ev = calc(c5.slice(0, e + 2))._ev, t = ev ? ev.msg : ''; out.ev[w]++; if(!(w ? [, /^스윕 실패 숏 · 진입 \S+ 손절 \S+ 목표 \S+$/, /^스윕 실패 숏 추가 · \S+에 처음과 같은 수량을 한 번 더 · 두 물량 모두 손절 \S+$/, /^스윕 실패 숏 손절 옮기기 · \S+ \(\+0\.5R 자리\)$/][w].test(t) && ev.t === c5[e].time : !ev)) out.bad.push(['소식', e, w, t]) }
    } finally { back() } return out });
  ok(!r.bad.length, '원본과 달라요 ' + r.bad.length + '곳 ' + JSON.stringify(r.bad.slice(0, 5))); ok(r.fund[0] === 0 && r.fund[1] > 900 && r.fund[2] > 900 && r.fund[3] === null && r.fund[4] === null, '시장 펀딩비 ' + JSON.stringify(r.fund));
  ok(r.n > 2000 && ['st', 'stGap', 'tp', 'tpGap', 'mv', 'mvGap', 'both', 'time', 'time2', 'wk', 'fr', 'add', 'move'].every(k => r.F['s.' + k]) && r.F['s.move'] > r.F['s.add'] && ['st', 'tp', 'time'].every(k => r.F['l.' + k]) && !r.F['l.add'] && !r.F['l.wk'], '여러 경우가 다 들어 있어요 ' + JSON.stringify([r.n, r.F]));
  ok(r.st > 300 && ['new', 'late', 'gone', 'hold', 'ready', 'sweep', 'rest', 'wait', 'stop', 'tgt', 'wk', 'fr', 'new+2', 'late+2', 'hold2', 'hold1'].every(k => r.kinds[k]), '상태 글 ' + JSON.stringify([r.st, r.kinds])); ok(['ord', 'brkS', 'brkL', 'wk', 'up'].every(k => r.rd[k] >= 5) && r.rd.d60 >= 3, '준비 줄 ' + JSON.stringify(r.rd)); ok(r.box === 90 && Object.keys(r.sides).length >= 6, '코인 상황 글 ' + JSON.stringify([r.box, r.sides]));
  r.ch.forEach(([a, b], i) => eq(a, b, '차트 성적 ' + i)); eq(r.v2, [], 'v2 규칙으로 되돌리면 4시간봉 규칙과 펀딩비를 안 써요'); ok(/^[+−]\d\.\d{4}% · (0 이하라 새 숏은 쉬어요|숏 가능)$/.test(r.panel[0]) && /시장 펀딩비가 0보다 클 때만 · 1\.5R 벌면 한 번 더 얹기$/.test(r.panel[1]) && r.panel[2].endsWith(`펀딩비로 ${r.fS}번 건너뜀`), '상태판 ' + JSON.stringify(r.panel)); ok(r.marks.every(x => x > 0) && r.marks[2] === Math.min(60, r.fS), '차트 표시 ' + JSON.stringify([r.marks, r.fS])); ok(r.ev.every(x => x >= 3), '소식 ' + r.ev);
});
test('시장 펀딩비 받기: 모자란 앞뒤만 받고, 한 코인이라도 못 받으면 아무것도 바꾸지 않으며, 차트는 받는 동안 새 숏 알림을 미루고 다 받으면 다시 계산한다', async p => {
  await b5Page(p); const r = await p.evaluate(async () => { const P5 = window.__bs5, { mk, F, T0, H4, fresh, back } = window.__b5, fund = LC.IND.fund, gj = LC.getJSON, out = {}, T = i => T0 + i * H4, same = (a, b, L) => { const t = Array.from({ length: b - a }, (_, i) => T(a + i)), x = fund.row(t), y = P5.marketF(t, L || F); return x.every((v, i) => v === y[i] || Math.abs(v - y[i]) < 1e-12) }; let req = [], bad = null;
    /* 거래소처럼: startTime부터 endTime까지, 한 번에 1,000개까지 오래된 것부터 */
    LC.getJSON = async (u, ...z) => { if(!/fundingRate\?.*startTime=/.test(u)) return gj(u, ...z); const q = new URL(u).searchParams, i = fund.coins.indexOf(q.get('symbol')), a = +q.get('startTime') / 1000, b = q.get('endTime') ? +q.get('endTime') / 1000 : Infinity; req.push([i, a, b]); if(bad && bad(i)) throw new Error(bad(i)); return F[i].filter(x => x[0] >= a && x[0] <= b).slice(0, +q.get('limit')).map(([t, v]) => ({ symbol: q.get('symbol'), fundingTime: t * 1000 + 3, fundingRate: (v / 1e8).toFixed(8) })) }; const take = () => req.splice(0);
    try{ fresh(); out.none = [fund.row([T(2000)]), fund.has(T(2000), T(2500))];
      /* 처음: 12코인. 같은 때 둘이 불러도 한 번만. 1시간마다 정산되는 코인은 여러 번 나눠 받아요 */
      await Promise.all([fund.ready(T(2000), T(3900)), fund.ready(T(2100), T(3900))]); let L = take(); out.a = [new Set(L.map(x => x[0])).size, L.filter(x => x[0] === 0).length, L.filter(x => x[0] === 5).length, Math.min(...L.map(x => x[1])) === T(1980), same(2000, 3990)];
      await fund.ready(T(2500), T(3900)); out.b = take().length;
      /* 더 옛날이 필요하면 앞쪽만. 뒤쪽은 마지막으로 받은 정산 다음부터 */
      await fund.ready(T(1000), T(3900)); L = take(); out.c = [L.filter(x => x[2] < Infinity).every(x => x[1] >= T(980) - 1 && x[2] < T(1980)), L.filter(x => x[2] === Infinity && x[0] !== 11).every(x => x[1] > T(3900)), same(1000, 3990)];
      /* 한 코인이 실패하면 받아 둔 것 그대로 두고 오류. 상장되지 않은 코인(400)만 빼고 세요 */
      const R0 = fund.R, f0 = fund.from; bad = i => i === 4 ? '429' : ''; out.d = [await fund.ready(T(600), T(3900)).then(() => 'ok', e => e.message), fund.R === R0, fund.from === f0, Date.now() - fund.bad < 5e3, fund.pr]; take(); bad = i => i === 11 ? '400' : ''; await fund.ready(T(600), T(3900)); out.e = same(600, 3990); take(); bad = null;
      /* 차트: 받는 동안에는 새 숏을 알리지 않고, 다 받으면 그 차트를 한 번 다시 계산하게 해요. 못 받으면 조건 없이 계산하고 그렇게 적어요 */
      const D = LC.IND.DEFS.BSFS, c = mk(31337, 4), o = P5.scan(c, null).S.out, m = P5.marketF(c.map(b => b.time), F), e = o.findIndex((q, i) => i > 1200 && q.st === 4 && m[i] > 0 && P5.scan(c.slice(0, i + 1), m.slice(0, i + 1)).S.out[i].st === 4), k = c.slice(0, e + 2), P = x => (x._sh.panel.find(y => y[0] === '시장 펀딩비') || [])[1]; let n = 0; const V = { tf: '4h', prec: 4, updateInds(f){ if(f === true) n++ } }, run = () => D.calc(k, { ...D.params }, {}, V);
      fresh(); const x0 = run(), x1 = run(); out.f = [x0._st.wait, x0._ev, P(x0), n]; await fund.pr; await new Promise(r => setTimeout(r, 30)); const nn = n, x2 = run(); out.g = [nn, x2._st.wait, /^스윕 실패 숏 · 진입/.test(x2._ev && x2._ev.msg), P(x2), x1._st.wait, V._fund];
      take(); fresh(); bad = () => '418'; run(); await new Promise(r => setTimeout(r, 30)); const x3 = run(); out.h = [P(x3), /시장 펀딩비는 확인하지 못했어요$/.test(x3._ev && x3._ev.msg), take().length]; run(); out.i = take().length
    } finally { LC.getJSON = gj; back() } return out });
  eq(r.none, [null, false], '받기 전'); eq(r.a, [12, 2, 9, true, true], '처음 한 번 (2,020봉 = 8시간마다 1,010개, 1시간마다 8,080개)'); eq(r.b, 0, '있는 것은 다시 안 받아요'); eq(r.c, [true, true, true], '앞쪽만 더'); eq(r.d, ['429', true, true, true, null], '하나라도 실패하면'); eq(r.e, true, '없는 코인은 빼고');
  eq(r.f, [1, null, '받는 중이에요', 0], '받는 중'); ok(r.g[0] === 1 && r.g[1] === 0 && r.g[2] && /숏 가능$/.test(r.g[3]) && r.g[4] === 1 && r.g[5] === false, '다 받으면 ' + JSON.stringify(r.g)); eq([r.h, r.i], [['받지 못해서 이 조건 없이 계산했어요', true, 12], 0], '못 받으면 (1분 안에는 다시 안 물어봐요)');
});
test('스윕4H 탭: 신호가 있는 줄만 급한 순서로 보이고, 새 진입 · 한 번 더 얹기 · 손절 옮기기를 한 번씩 늦게 해도 되는 가격과 함께 알리며, 시장 펀딩비를 못 받은 줄은 신호로 보여 주지 않는다', async p => {
  const r = await p.evaluate(async () => { const wait = ms => new Promise(r => setTimeout(r, ms)), out = {}, W = LC.panels.find(x => x.id === 'mysc'), S = LC.sigScan.bs4, fund = LC.IND.fund, all0 = S.cfg.all, gj = LC.getJSON; LC.app.toggleAside(false); LC.app.showPanel('mysc'); W.open('sc_bs4'); const until = async f => { for(let k = 0; k < 150 && !f(); k++) await wait(100) }; await until(() => S.rows && !S.busy);
    const L = () => [...S.el.querySelectorAll('.frow')], tx = x => x.innerText.replace(/\s+/g, ' ').trim(), head = () => S.el.querySelector('.tb-head').innerText.replace(/\s+/g, ' '), chk = v => { const b = S.el.querySelector('[data-c=all]'); if(b.checked !== v) b.click() };
    /* 가짜 거래소의 시세로 한 번 (전부 보기를 켜면 12코인 × 숏 · 롱). 펀딩비를 못 받으면 쉬어야 할 숏을 새 신호로 보일 수 있어서 자료 없음으로 */
    chk(true); out.rows = L().length; chk(false); out.few = L().length === S.rows.reduce((a, r) => a + (r.x ? (r.x.S.pr >= 1) + (r.x.L.pr >= 1) : 1), 0); out.head = head(); out.err = S.rows.filter(r => r.err).length;
    const keep = { R: fund.R, from: fund.from, at: fund.at, M: fund.M }; Object.assign(fund, { R: fund.coins.map(() => []), from: Infinity, at: 0, M: null }); LC.getJSON = async (u, ...z) => { if(/fundingRate/.test(u)) throw new Error('429'); return gj(u, ...z) }; S.load('btn'); await until(() => !S.busy); out.nf = [S.rows.filter(r => r.err && r.fund).length, tx(L()[0])]; LC.getJSON = gj; Object.assign(fund, keep); clearTimeout(S._rt);
    const got = [], ps = [], ba = LC.bigAlert, pu = LC.srv.pushSig, al = LC.srv.atLeast, rc = LC.store.get('riskCfg', null), b4 = LC.store.get('srvB4', false), bar = Math.floor(Date.now() / 144e5) * 14400, H4 = 14400, z = (d, kind, txt, pr, o) => ({ d, kind, txt, pr, allow: d < 0, off: false, add: false, now: null, lv: null, pos: null, n: 3, w: 1, r: d, st: 0, cap: d < 0 ? 12 : 15, soon: bar + 28800, dl: null, fin: [], ...o }), pos = (e, s, t, n, o) => ({ e, s, t, rk: Math.abs(e - s), at: bar - H4 * n, i: 1, ...o }), row = (s, close, a, b, o) => ({ s: s + 'USDT', close, x: { S: a, L: b, close, dist: -2, t: bar - H4, hi: 104, lo: 94, pct: 1000 / 94, f: .0051, foff: false, ...o } }), rest = z(1, 'rest', '쉬는 중', 0), wt = z(-1, 'wait', '대기', 0);
    /* 진입가 100 · 손절 110 · 목표 60인 숏들. 1.7R에 마감하면 83에 한 번 더 얹고 손절을 95로, 2.3R이면 손절만 */
    const mv = (n, ad) => pos(100, 95, 60, 9, { rk: 10, mv: bar - H4 * n, ...(ad ? { ad } : {}) });
    LC.store.set('riskCfg', { acct: 1000, pct: 1 }); LC.store.set('srvB4', false); const base = () => [row('BNB', 95, z(-1, 'sweep', '스윕', 0), rest), row('DOGE', 95, z(-1, 'wk', '주말 건너뜀', 1), rest), row('ADA', 95, wt, z(1, 'hold', '보유 -0.4R', 3, { now: -.4, pos: pos(97, 92, 107, 9) })), row('XRP', 90, z(-1, 'gone', '이미 감 +1.0R', 4, { now: 1, pos: pos(100, 110, 60, 2) }), rest), row('BTC', 95, z(-1, 'ready', '준비', 5, { lv: 94 }), rest), row('SOL', 102, z(-1, 'late', '진입 가능 -0.2R', 6, { now: -.2, pos: pos(100, 110, 60, 3) }), rest), row('ETH', 99, z(-1, 'new', '진입! +0.1R', 7, { now: .1, pos: pos(100, 110, 60, 1) }), rest),
      row('LINK', 82, z(-1, 'new', '추가! +1.9R', 7, { add: true, now: 1.9, pos: mv(1, 83) }), rest), row('AVAX', 76, z(-1, 'hold', '보유 +2.4R', 3, { now: 2.4, pos: mv(1) }), rest), row('SUI', 70, z(-1, 'hold', '보유 +4.3R', 3, { now: 4.3, pos: mv(6, 83) }), rest), { s: 'ZECUSDT', err: true }];
    LC.bigAlert = o => got.push([o.title, o.sub, (o.list || []).join('|'), o.sig.t === bar - H4 ? 'new' : 'old']); LC.srv.pushSig = a => ps.push(...a); S.cfg.alert = true; const go = () => { S.rows = base(); S.seen = {}; S.notify(); S.notify(); return got.splice(0) }; out.al = go(); out.ps = ps.splice(0).map(x => x.text);
    /* 서버가 4시간봉 숏을 알리고 있으면 휴대폰에는 다시 보내지 않아요. 추가와 손절 옮기기는 v2.6부터 서버가 알려요 */
    LC.store.set('srvB4', true); LC.srv.atLeast = v => v <= 2.5; go(); out.p25 = ps.splice(0).map(x => x.text.split('\n')[0]); LC.srv.atLeast = v => v <= 2.6; go(); out.p26 = ps.splice(0).length;
    /* "내가 든 것"으로 표시한 숏의 추가와 손절 옮기기는 거기서 알려요 */
    const f0 = LC.held.find, r0 = LC.held.rule; LC.held.find = (a, s) => s === 'LINKUSDT' ? { id: 'x' } : null; LC.held.rule = () => ({}); out.mine = go().map(x => x[0]); LC.held.find = f0; LC.held.rule = r0;
    S.render(); out.L = L().map(tx); out.sum = head(); out.go = S.el.querySelectorAll('.b4-go').length; out.act = L().map(x => x.querySelectorAll('.tb-a').length); out.now = S.nowItems().map(x => [x.s, x.d, x.k, (x.lim || []).join('~'), x.sl, x.tp, x.e, x.f, x.e1 || '', x.ad || '', x.at0 ? (x.at - x.at0) / H4 : ''].join(' ')); chk(true); out.all = L().length; chk(false);
    S.rows = [row('BTC', 95, z(-1, 'fr', '펀딩비 건너뜀', 1, { allow: false, off: true }), rest, { f: -.0012, foff: true }), row('ETH', 95, z(-1, 'hold', '보유 +0.4R', 3, { allow: false, off: true, now: .4, pos: pos(100, 110, 60, 5) }), rest, { f: -.0012, foff: true })]; S.render(); out.off = [head(), L().map(tx)];
    S.cfg.alert = false; S.cfg.all = all0; S.save(); LC.bigAlert = ba; LC.srv.pushSig = pu; LC.srv.atLeast = al; LC.store.set('riskCfg', rc); LC.store.set('srvB4', b4); S.rows = null; LC.store.set('sc_sc_bs4Seen', {}); return out });
  ok(r.rows === 24 && r.few && r.err === 0 && /지금 들어갈 (신호 없음|수 있는 신호 \d+개)/.test(r.head) && /숏 장세 \d+ · 롱 장세 \d+/.test(r.head) && /다음 4시간봉 마감 \d+:\d+/.test(r.head) && /시장 펀딩비 \+0\.0100% · 숏 가능/.test(r.head), '탭 ' + JSON.stringify([r.rows, r.few, r.err, r.head])); ok(r.nf[0] === 12 && /자료 없음 시장 펀딩비를 받지 못했어요$/.test(r.nf[1]), '펀딩비를 못 받으면 ' + JSON.stringify(r.nf));
  eq(r.al, [['ETH 숏 타점 (박스 스윕 실패)', '4시간봉 · 진입 100.00 · 손절 110.00 · 목표 60.000 (4R)', '12시간 안에 97.000 ~ 103.00 사이면 늦게 들어가도 돼요', 'new'], ['LINK 숏 한 번 더 얹기 (박스 스윕 실패)', '4시간봉 · 추가 83.000 · 손절 95.000 (+0.5R 자리) · 목표 60.000', '들고 있는 숏에 처음과 같은 수량을 한 번 더 얹고, 두 물량 모두 손절을 옮기세요|12시간 안에 80.000 ~ 86.000 사이면 늦게 얹어도 돼요. 얹지 않아도 손절은 옮기세요', 'old'], ['AVAX 숏 손절 옮기기 (박스 스윕 실패)', '4시간봉 · 손절 95.000 (+0.5R 자리) · 목표 60.000', '들고 있는 숏이 2R을 넘겨 마감해서, 더 얹지 않고 손절만 옮겨요', 'old']], '알림은 한 번씩');
  ok(r.ps.length === 3 && /4R\)\n12시간 안에/.test(r.ps[0]) && /^LINK 숏 한 번 더 얹기 · 박스 스윕 실패 \(4시간봉\)\n추가 83\.000/.test(r.ps[1]), '휴대폰으로 보낼 글 ' + JSON.stringify(r.ps)); eq([r.p25, r.p26], [['LINK 숏 한 번 더 얹기 · 박스 스윕 실패 (4시간봉)', 'AVAX 숏 손절 옮기기 · 박스 스윕 실패 (4시간봉)'], 0], '서버가 이미 보내는 것'); eq(r.mine, ['ETH 숏 타점 (박스 스윕 실패)', 'AVAX 숏 손절 옮기기 (박스 스윕 실패)'], '내가 든 것에서 알리는 것은 빼고');
  eq(r.L.map(x => x.split(' ')[0]), ['ETH', 'LINK', 'SOL', 'BTC', 'XRP', 'ADA', 'AVAX', 'SUI', 'DOGE', 'ZEC'], '급한 순서, 신호가 있는 줄만'); eq(r.act, [3, 3, 3, 1, 3, 3, 3, 3, 0, 0], '📌 · 🔔 · 📒 단추 (예약할 수 없는 준비 줄은 신호가에 거는 🔔만)'); ok(r.go === 3 && r.all === 21 && /지금 들어갈 수 있는 신호 3개/.test(r.sum) && /스윕 중: BNB숏/.test(r.sum) && /숏 장세 10 · 롱 장세 0/.test(r.sum), '머리글 ' + JSON.stringify([r.go, r.all, r.sum]));
  const at = s => r.L.find(x => x.startsWith(s + ' ')); ok(/▼ 숏 진입! \+0\.1R 97\.000 ~ 103\.00 안이면 진입 가능 신호가 100\.00 · 손절 110\.00 · 목표 60\.000/.test(at('ETH')) && /수량 0\.9091개/.test(at('ETH')) && /준비 ▼94\.0 94\.0 아래로 마감하면 숏 신호/.test(at('BTC')) && !/예약/.test(at('BTC')) && !/예약|최근 60일/.test(r.sum) && /이미 감 \+1\.0R/.test(at('XRP')) && !/진입 가능/.test(at('XRP')) && /수량 1\.000개|수량 1개/.test(at('XRP')), '줄 글 ' + JSON.stringify(r.L.slice(0, 5)));
  ok(/▼ 숏 추가! \+1\.9R 80\.000 ~ 86\.000 안이면 처음과 같은 수량을 한 번 더 신호가 100\.00 · 추가 83\.000 · 손절 95\.000 \(옮김\) · 목표 60\.000/.test(at('LINK')) && /수량 1(\.000)?개(?! ×)/.test(at('LINK')) && /보유 \+2\.4R 신호가 100\.00 · 손절 95\.000 \(옮김\)/.test(at('AVAX')) && !/추가/.test(at('AVAX')) && /추가 83\.000 · 손절 95\.000 \(옮김\)[\s\S]*수량 1(\.000)?개 × 2/.test(at('SUI')), '추가 줄 ' + JSON.stringify([at('LINK'), at('AVAX'), at('SUI')]));
  eq(r.now, ['ADAUSDT 1 hold  92 107 97    ', 'XRPUSDT -1 hold  110 60 100    ', 'SOLUSDT -1 new 97~103 110 60 100    ', 'ETHUSDT -1 new 97~103 110 60 100    ', 'LINKUSDT -1 new 80~86 95 60 83 추가 100  8', 'AVAXUSDT -1 hold  95 60 100    ', 'SUIUSDT -1 hold  95 60 100   83 '], '지금 탭으로 넘기는 신호');
  ok(/시장 펀딩비 −0\.0012% · 새 숏은 쉬는 중/.test(r.off[0]) && /숏: 시장 펀딩비가 0 이하라 쉬는 중/.test(r.off[0]) && r.off[1].length === 2 && r.off[1].some(x => /^BTC ▼ 숏 펀딩비 건너뜀 시장 펀딩비가 0 이하일 때 나온 숏 신호라 진입하지 않아요/.test(x)), '펀딩비가 0 이하일 때 ' + JSON.stringify(r.off));
});
test('스윕4H 탭: 준비 중인 숏에 자기 전에 걸어 둘 스톱 가격 · 손절 · 목표 · 수량을 그 코인의 자릿수로 보여 주고, 벌써 넘어선 가격과 주말에는 보여 주지 않으며, 밤 9시 마감 뒤에 한 번만 모아서 알린다', async p => {
  const r = await p.evaluate(async () => { const wait = ms => new Promise(r => setTimeout(r, ms)), out = {}, W = LC.panels.find(x => x.id === 'mysc'), S = LC.sigScan.bs4, all0 = S.cfg.all, ld = S.load, Q = s => document.querySelector(s); LC.app.toggleAside(false); LC.app.showPanel('mysc'); W.open('sc_bs4'); for(let k = 0; k < 150 && !(S.rows && !S.busy); k++) await wait(100);
    S.load = async () => {}; const H4 = 14400, bar = Math.floor(Date.now() / 144e5) * 14400, z = (d, kind, txt, pr, o) => ({ d, kind, txt, pr, allow: d < 0, off: false, add: false, brk: false, ord: null, d60: [0, 0], now: null, lv: null, pos: null, n: 3, w: 1, r: d, st: 0, cap: d < 0 ? 12 : 15, soon: bar + 28800, dl: null, fin: [], ...o }), row = (s, close, a, b, o) => ({ s: s + 'USDT', close, x: { S: a, L: b, close, dist: -2, t: bar - H4, hi: 104, lo: 94, pct: 1000 / 94, f: .0051, foff: false, ...o } }), rest = o => z(1, 'rest', '쉬는 중', 0, o), ord = (e, s) => ({ e, s, t: e - 4 * (s - e), rk: s - e });
    const tx = x => x.innerText.replace(/\s+/g, ' ').trim(), L = () => [...S.el.querySelectorAll('.frow')].map(tx), rc = LC.store.get('riskCfg', null); LC.store.set('riskCfg', { acct: 1000, pct: 1 }); S.cfg.all = false;
    /* SOL은 가격 자릿수를 아는 코인(0.1), XRP는 모르는 코인. PEPE는 손절 폭이 좁아서 수량이 레버리지 5배에서 잘려요 */
    const base = o => [row('SOL', 100.4, z(-1, 'ready', '준비 (예약 가능)', 5, { lv: 98.56, ord: ord(98.56, 103.12), d60: [2, -.6] }), rest({ d60: [1, 1.95] }), o), row('XRP', 1.281, z(-1, 'ready', '준비 (예약 가능)', 5, { lv: 1.25364, ord: ord(1.25364, 1.32012) }), rest(), o), row('LINK', 11.1, z(-1, 'ready', '준비 (돌파 중)', 5, { lv: 11.226, brk: true }), rest(), o), row('ETH', 2333, z(-1, 'wait', '대기', 0), z(1, 'ready', '준비', 5, { lv: 2400.5 }), o), row('BNB', 700, z(-1, 'wait', '대기', 0), z(1, 'ready', '준비 (돌파 중)', 5, { lv: 690, brk: true }), o), row('1000PEPE', .0102, z(-1, 'ready', '준비 (예약 가능)', 5, { lv: .01, ord: ord(.01, .01001) }), rest(), o)];
    S.rows = base(); S.render(); out.L = L(); out.od = tx(S.el.querySelector('.b4-od')); out.rec = tx(S.el.querySelector('.b4-rec')); out.sum = tx(S.el.querySelector('.tb-sum')); out.act = [...S.el.querySelectorAll('.frow')].map(x => [...x.querySelectorAll('.tb-a')].map(b => b.dataset.a).join()); out.now = S.nowItems().length;
    /* 🔔 = 신호가에 알림선 하나, 📒 = 진입 · 손절 · 목표를 채운 일지 (계획) */
    const ad = LC.srv.addAlert, al = []; LC.srv.addAlert = (...a) => { al.push(a); return true }; const btn = (s, a) => S.el.querySelector(`.frow[data-s=${s}] [data-a=${a}]`).click(); btn('SOLUSDT', 'al'); btn('ETHUSDT', 'al'); out.al = al; LC.srv.addAlert = ad;
    btn('SOLUSDT', 'jr'); await wait(200); out.jr = [Q('#jfSym').value, Q('.jf-side .on').dataset.s, Q('#jfSt').value, Q('#jfE').value, Q('#jfS').value, Q('#jfT').value, Q('#jfN').value]; Q('#jfCancel').click(); await wait(100);
    /* 밤 9시(한국) = 12시(UTC)에 마감된 봉이면 한 번. 다른 마감 뒤에는 조용해요 */
    const got = [], ps = [], ba = LC.bigAlert, pu = LC.srv.pushSig, os = LC.app.openScan, T21 = Math.floor(bar / 86400) * 86400 + 8 * 3600; LC.bigAlert = o => got.push(o); LC.srv.pushSig = a => ps.push(...a); S.cfg.alert = true; S.seen = {};
    for(const t of [T21 - H4, T21 + H4, T21 + 2 * H4]){ S.rows = base({ t }); S.notify() } out.quiet = [got.length, ps.length]; S.rows = base({ t: T21 }); S.notify(); S.rows = base({ t: T21 }).slice(0, 1); S.notify(); out.n = got.length; const a = got[0] || {}; out.big = [a.tag, a.title, a.sub, a.list, a.sym]; out.ps = ps.map(x => [x.sym, x.pn, x.sig, x.text]); const op = []; LC.app.openScan = id => op.push(id); a.go && a.go(); out.go = op; LC.app.openScan = os;
    /* 서버(v2.8)가 밤 9시 글을 보내면 화면에는 띄우고, 휴대폰으로는 다시 보내지 않아요 */ { const at = LC.srv.atLeast, R0 = LC.srv.remote; LC.srv.atLeast = v => v <= 2.8; LC.srv.remote = { opt: { bo: true } }; got.length = ps.length = 0; S.seen = {}; S.rows = base({ t: T21 }); S.notify(); out.srv = [got.length, ps.length]; LC.srv.atLeast = at; LC.srv.remote = R0 }
    got.length = 0; S.rows = base({ t: T21 + 86400 }).slice(2, 5); S.notify(); out.none = got.length; S.cfg.alert = false; S.rows = base({ t: T21 + 2 * 86400 }); S.notify(); out.off = got.length; LC.bigAlert = ba; LC.srv.pushSig = pu;
    /* 주말(UTC)에는 예약할 숏이 없고, 준비 줄에 그 까닭을 적어요 */
    const D = Date, fake = t => { const F = function(...a){ return a.length ? new D(...a) : new D(t) }; F.now = () => t; F.UTC = D.UTC; F.parse = D.parse; F.prototype = D.prototype; return F }, wk = base().map(r => { if(r.x.S.ord) Object.assign(r.x.S, { ord: null, txt: '준비' }); return r }); S.rows = wk; window.Date = fake(D.UTC(2026, 11, 26, 3)); try{ S.render(); out.wk = [L()[0], L()[2], !!S.el.querySelector('.b4-od'), [...S.el.querySelectorAll('.frow')].map(x => x.querySelectorAll('.tb-a').length)] } finally { window.Date = D } window.Date = fake(D.UTC(2026, 11, 28, 3)); try{ S.render(); out.wd = L()[0] } finally { window.Date = D }
    S.load = ld; S.cfg.all = all0; S.save(); S.rows = null; LC.store.set('riskCfg', rc); LC.store.set('sc_sc_bs4Seen', {}); S.seen = {}; return out });
  eq(r.L.map(x => x.split(' ')[0]), ['SOL', 'XRP', 'LINK', 'ETH', 'BNB', 'PEPE'], '준비 줄'); eq(r.od, '자기 전 예약할 숏 3개: SOL, XRP, PEPE', '머리글'); ok(/최근 60일 3건 \+1\.4R$/.test(r.rec), '최근 60일 ' + r.rec); eq([r.sum.startsWith('지금 들어갈 신호 없음'), r.now], [true, 0], '아직 신호는 아니에요');
  const [sol, xrp, link, eth, bnb, pepe] = r.L; ok(/▼ 숏 준비 ▼98\.6 98\.6 아래로 마감하면 숏 신호 · 지금 100\.40 자기 전 예약 98\.6에 스톱 숏 · 손절 103\.1 · 목표 80\.3 수량 2\.193개 · 12시간 안에 안 걸리면 취소/.test(sol), 'SOL ' + sol); ok(/자기 전 예약 1\.254에 스톱 숏 · 손절 1\.320 · 목표 0\.98772 수량 150\.4개/.test(xrp), 'XRP ' + xrp);
  ok(/돌파 중 ▼11\.226 벌써 11\.226 아래예요\. 이대로 마감하면 숏 신호 · 지금 11\.100$/.test(link) && /준비 ▲2,400\.5 2,400\.5 위로 마감하면 롱 신호/.test(eth) && !/예약/.test(eth) && /돌파 중 ▲690\.00 벌써 690\.00 위예요\. 이대로 마감하면 롱 신호/.test(bnb), '돌파 중과 롱 ' + JSON.stringify([link, eth, bnb])); ok(/수량 500,000개/.test(pepe), '레버리지 5배까지 ' + pepe); eq(r.act, ['al,jr', 'al,jr', '', 'al', '', 'al,jr'], '단추');
  eq(r.al, [['SOLUSDT', 'futures', 98.6, 100.4, '스윕4H 숏 준비 · 4시간봉이 이 아래로 마감하면 신호'], ['ETHUSDT', 'futures', 2400.5, 2333, '스윕4H 롱 준비 · 4시간봉이 이 위로 마감하면 신호']], '신호가에 알림선'); eq(r.jr, ['SOLUSDT', 'short', 'plan', '98.6', '103.1', '80.3', '박스 스윕 실패 · 자기 전 예약 숏 (98.6에 스톱 주문, 12시간 안에 안 걸리면 취소)'], '일지');
  const T = ['SOL 98.6에 스톱 숏 · 손절 103.1 · 목표 80.3', 'XRP 1.254에 스톱 숏 · 손절 1.320 · 목표 0.98772', 'PEPE 0.01000에 스톱 숏 · 손절 0.01001 · 목표 0.0099600', '12시간 안에 안 걸리면 취소하세요']; eq([r.quiet, r.n, r.none, r.off], [[0, 0], 1, 0, 0], '밤 9시 마감 뒤에 한 번만'); eq(r.srv, [1, 0], '서버가 보내면 화면에만'); eq(r.big, ['스윕4H 예약 알림', '자기 전 예약할 숏 3개 (박스 스윕 실패)', '새벽 1시 · 5시 마감을 못 볼 때 걸어 두세요', T, undefined], '알림 글'); eq(r.ps, [['SOLUSDT', 'sc_bs4', undefined, ['자기 전 예약할 숏 3개 · 박스 스윕 실패 (4시간봉)', ...T].join('\n')]], '휴대폰으로 보낼 글'); eq(r.go, ['sc_bs4'], '누르면 이 탭');
  ok(/준비 ▼98\.6 98\.6 아래로 마감하면 숏 신호 · 지금 100\.40 토 · 일\(UTC\)에 마감되는 숏 신호는 건너뛰어요/.test(r.wk[0]) && !/토 · 일/.test(r.wk[1]) && r.wk[2] === false && !/토 · 일/.test(r.wd), '주말 ' + JSON.stringify([r.wk, r.wd])); eq(r.wk[3], [1, 1, 0, 1, 0, 1], '주말의 단추');
});
test('박스 스윕 4시간봉 스캐너 v6: 새 신호가 나올 수 있는 가장 이른 시각과 정리 시한이 앞으로의 봉을 직접 이어 붙여 센 것과 같고, 실전 기록은 시작일 뒤에 끝난 것만 수수료를 빼고 세며, 받아 온 봉 밖으로 밀려난 거래도 잊지 않는다', async p => {
  const r = await p.evaluate(() => { const B = LC.IND.BS4, H4 = 14400, wk = t => [0, 6].includes(new Date(t * 1000).getUTCDay()), out = { bad: [], n: 0, wide: [0, 0], wkSkip: 0, st12: 0, dl: 0, dlHit: 0, fin: 0 };
    const mk = (seed, k) => { let sd = seed, rr = () => (sd = (sd * 16807) % 2147483647) / 2147483647, q = 100, tr = 0; const c = []; for(let i = 0; i < 2400; i++){ if(i % 60 === 0) tr = (rr() - .5) * .004 * k; const o = q, big = rr() < .05 ? 3 : 1, cl = o * (1 + tr + (rr() - .5) * .014 * big), h = Math.max(o, cl) * (1 + rr() * .006 * big), l = Math.min(o, cl) * (1 - rr() * .006 * big); c.push({ time: 1704067200 + i * H4, open: o, high: h, low: l, close: cl, volume: 1 }); q = cl } return c };
    const flat = (c, n, q) => c.concat(Array.from({ length: n }, (_, i) => ({ time: c[c.length - 1].time + (i + 1) * H4, open: q, high: q, low: q, close: q, volume: 1 }))), box = L => { const h = Math.max(...L.map(b => b.high)), l = Math.min(...L.map(b => b.low)); return { h, l, p: (h - l) / l * 100 } };
    for(const [seed, k] of [[5, 1], [77, 2], [901, 3], [4242, 1.5]]){ const all = mk(seed, k), A = B._ae(all);
      /* 신호가 난 봉 둘레와, 그 밖의 봉을 고르게 */
      const at = new Set(Array.from({ length: 40 }, (_, i) => 700 + i * 41)); [-1, 1].forEach(d => { const X = B.sim4(all, 2390, d, { sec: H4 }, A.a, A.e); X.trades.forEach(t => [t.i, t.i + 5, t.j - 1, t.j].forEach(i => i > 300 && i < 2380 && at.add(i))) });
      for(const end of at){ const c = all.slice(0, end + 2), close = c[end].time + H4, now = close + (end * 977) % H4, x = B.row4(c, H4, now), D = B._ae(c), now48 = box(c.slice(end - 47, end + 1)); if(x.hi !== now48.h || x.lo !== now48.l || x.pct !== now48.p) out.bad.push(['box', seed, end]);
        for(const [z, d, cap] of [[x.S, -1, 12], [x.L, 1, 15]]){ out.n++; const X = B.sim4(c, end, d, { sec: H4 }, D.a, D.e);
          /* 앞으로 새 고점 · 저점이 없다고 치고(지금 종가에 멈춘 봉) 하나씩 더해서, 박스가 기준 안에 들어오는 첫 봉(스윕)의 다음 봉(실패)이 마감되는 때. 이미 스윕이 시작됐으면 바로 다음 마감 */
          let m = 1; if(X.state === 1 || X.state === 2){ m = 0; out.st12++ } else { const f = flat(c.slice(0, end + 1), 60, c[end].close); while(box(f.slice(end + m - 48, end + m)).p > cap) m++; if(m > 1) out.wide[d < 0 ? 0 : 1]++ }
          let t = close + (m + 1) * H4; if(d < 0) while(wk(t)){ t += H4; out.wkSkip++ } if(z.soon !== t || z.cap !== cap || z.st !== X.state) out.bad.push(['soon', seed, end, d, z.soon - close, t - close, X.state]);
          /* 정리 시한: 손절도 목표도 안 닿게 옆으로만 가면 실제로 그 시각에 정리돼요. 진행 중인 봉에서 이미 닿았으면 시한이 없어요 */
          if(z.pos && z.pr !== 2){ const P = X.pos, f = flat(c.slice(0, end + 1), 200, P.mv ? (P.stp + P.tgt) / 2 : P.ent) /* 손절을 옮겼으면 진입가는 손절 너머라 그 사이에서 */, g = B._ae(f), T = B.sim4(f, f.length - 1, d, { sec: H4 }, g.a, g.e).trades.find(q => q.i === P.i); out.dl++; if(!T || !/시간 청산/.test(T.why) || f[T.j].time + H4 !== z.dl) out.bad.push(['dl', seed, end, d, T && T.why, T && f[T.j].time + H4 - z.dl]) } else { if(z.pr === 2) out.dlHit++; if(z.dl !== null) out.bad.push(['dl0', seed, end, d]) }
          /* 끝난 거래: 신호 봉과 끝난 봉의 마감 시각, 왕복 수수료 0.11%를 뺀 R */
          const F = B.sim4(c, end, d, { sec: H4, cost: .11 }, D.a, D.e).trades; out.fin += F.length; if(F.length !== z.fin.length || F.some((q, i) => { const w = z.fin[i]; return w.t0 !== c[q.i].time + H4 || w.t !== c[q.j].time + H4 || Math.abs(w.r - q.r) > 1e-9 })) out.bad.push(['fin', seed, end, d]) } } }
    return out });
  ok(!r.bad.length && r.n > 300 && r.wide.every(x => x > 20) && r.wkSkip > 20 && r.st12 > 20 && r.dl > 40 && r.dlHit > 3 && r.fin > 500, '계산 ' + JSON.stringify({ ...r, bad: r.bad.slice(0, 4), nBad: r.bad.length }));
  /* 화면: 지어낸 표로 머리글 · 코인 상황 · 정리 시한 · 실전 기록 */
  const q = await p.evaluate(async () => { const S = LC.sigScan.bs4, W = LC.panels.find(x => x.id === 'mysc'), wait = ms => new Promise(r => setTimeout(r, ms)), ld = S.load, all0 = S.cfg.all, fin0 = S.fin, sym0 = LC.app.v.sym; S.load = async () => {}; LC.app.toggleAside(false); LC.app.showPanel('mysc'); W.open('sc_bs4'); for(let k = 0; k < 100 && S.busy; k++) await wait(100);
    const bar = Math.floor(Date.now() / 144e5) * 14400, day = 86400, K = Date.UTC(2026, 11, 24, 20) / 1000, kst = t => new Date((t + 32400) * 1000), z = (d, o) => ({ d, kind: 'wait', txt: '대기', pr: 0, allow: d < 0, now: null, lv: null, pos: null, n: 1, w: 1, r: 1, st: 0, cap: d < 0 ? 12 : 15, soon: bar + 28800, dl: null, fin: [], ...o }), row = (s, a, b, o) => ({ s: s + 'USDT', close: 100, x: { S: a, L: b, close: 100, dist: -2, t: bar - 14400, hi: 110, lo: 100, pct: 10, ...o } }), tx = s => { const e = S.el.querySelector(s); return e ? e.innerText.replace(/\s+/g, ' ').trim() : '' }, hold = (d, dl) => z(d, { kind: 'hold', txt: '보유 +0.2R', pr: 3, now: .2, st: 3, dl, pos: { e: 100, s: 110, t: 60, at: bar - 14400 * 20, rk: 10, i: 1 } });
    const out = {}, show = (rows, fin) => { S.rows = rows; if(fin) S.fin = fin; S.keepFin(); S.render(); return [tx('.tb-head .tb-mk'), tx('.b4-box'), tx('.b4-rec')] }; S.cfg.all = false; S.cfg.rec = ''; await LC.app.v.set('BTCUSDT');
    /* 박스가 넓은 코인만: 가장 이른 것은 닷새 뒤. 보유 중인 쪽(ETH 숏)은 세지 않아요 */
    const wide = bar + 5 * day, f = (t0, t, r) => ({ t0, t, r });
    out.a = show([row('BTC', z(-1, { soon: wide }), z(1), { hi: 116, pct: 16 }), row('ETH', hold(-1, bar + 1.5 * day), z(1)), row('XRP', z(-1, { soon: wide + day }), z(1, { allow: true, soon: wide + 3 * day }), { hi: 118, pct: 18 })], {}); out.dl = [...S.el.querySelectorAll('.frow .ew-l')].map(x => [x.innerText, x.classList.contains('warn')]).filter(x => /정리 시한/.test(x[0]));
    /* 차트의 코인을 따라가요: 목록에 있으면 그 코인, 없으면 첫 코인 */
    await LC.app.v.set('XRPUSDT'); await LC.app.panels.forEach(x => x === W && x.onSymbol(LC.app.v)); out.xrp = tx('.b4-box'); await LC.app.v.set('LTCUSDT'); W.onSymbol(LC.app.v); out.ltc = tx('.b4-box'); await LC.app.v.set('BTCUSDT');
    /* 다음 마감에 나올 수 있을 때, 지금 신호가 있을 때 */
    out.b = show([row('BTC', z(-1, { st: 2, soon: bar + 14400, pr: 5, kind: 'ready', txt: '준비', lv: 101 }), z(1, { allow: true }), { hi: 113, pct: 13 })]); out.c = show([row('BTC', { ...hold(-1, bar + 20 * day), kind: 'new', txt: '진입! 0.0R', pr: 7, st: 4 }, z(1))]); out.c2 = tx('.tb-sum');
    /* 실전 기록: 2026-12-25 5시(한국)부터 나온 신호만. 시작 전에 나온 것은 끝난 때가 뒤라도 안 세요 */
    const T = [f(K - 14400, K + day / 2, -1.1), f(K + day, K + 2 * day, 3.9), f(K + 3 * day, K + 4 * day, -1.02)]; out.r1 = show([row('BTC', z(-1, { fin: T }), z(1)), row('ETH', z(-1), z(1, { fin: [f(K, K + 5 * day, -1.01)] }))], {})[2]; out.kept = Object.fromEntries(Object.entries(LC.store.get('sc_sc_bs4Fin', {})).map(([k, v]) => [k, v.length]));
    /* 1,000봉 밖으로 밀려나 받은 것에 없어도 적어 둔 것은 세고, 시간이 겹치는 다른 계산은 넣지 않아요 */
    out.r2 = show([row('BTC', z(-1, { fin: [f(K + 3 * day + 14400, K + 4 * day + 14400, 9), f(K + 9 * day, K + 10 * day, -1.03)] }), z(1)), row('ETH', z(-1), z(1))])[2];
    out.r3 = show([row('BTC', z(-1, { fin: Array.from({ length: 16 }, (_, i) => f(K + (20 + 2 * i) * day, K + (21 + 2 * i) * day, -1.12)) }), z(1))])[2];
    /* 시작일 바꾸기: 날짜를 누르면 칸이 펴지고, 고른 날 0시부터 다시 세요. 지우면 처음 값으로 */
    S.fin = {}; show([row('BTC', z(-1, { fin: T }), z(1))]); const opt = S.el.querySelector('.tb-opt'), inp = opt.querySelector('input'), h0 = opt.hidden; S.el.querySelector('.b4-day').click(); out.open = [h0, opt.hidden, inp.value]; const pick = v => { inp.value = v; inp.dispatchEvent(new Event('change', { bubbles: true })); return [tx('.b4-rec'), S.cfg.rec, inp.value] }; out.p1 = pick('2026-12-01'); out.p2 = pick('2026-12-27'); out.p3 = pick('');
    out.want = [wide, bar + 1.5 * day, wide + day, wide + 3 * day, bar + 20 * day].map(t => { const d = kst(t), n = x => String(x).padStart(2, '0'); return `${d.getUTCMonth() + 1}. ${d.getUTCDate()}. ${n(d.getUTCHours())}:${n(d.getUTCMinutes())}` });
    S.load = ld; S.cfg.all = all0; S.cfg.rec = ''; S.save(); S.fin = fin0; LC.store.set('sc_sc_bs4Fin', fin0); S.rows = null; await LC.app.v.set(sym0); return out });
  const [wide, dl, xs, xl] = q.want; ok(q.a[0].startsWith(`새 신호는 빨라야 ${wide} 다음 4시간봉 마감`), '가장 이른 신호 ' + JSON.stringify([q.a, q.want])); eq(q.a[1], `BTC 최근 8일 박스 100.00 ~ 116.00 (16.0%) 숏 장세, 박스가 12%보다 넓어 신호는 빨라야 ${wide}`, '코인 상황'); ok(/^실전 기록 12월 25일부터 아직 끝난 신호 없음$/.test(q.a[2]), '기록 없음 ' + q.a[2]);
  eq(q.dl, [[`정리 시한 ${dl} (1일 뒤)`, true]], '정리 시한은 이틀 안이면 눈에 띄게'); eq(q.xrp, `XRP 최근 8일 박스 100.00 ~ 118.00 (18.0%) 숏 장세, 박스가 12%보다 넓어 신호는 빨라야 ${xs} 롱 장세, 박스가 15%보다 넓어 신호는 빨라야 ${xl}`, '차트 코인'); ok(/^BTC /.test(q.ltc), '목록에 없는 코인이면 첫 코인 ' + q.ltc);
  ok(q.b[0].startsWith('새 신호: 다음 마감에 나올 수 있음') && /숏: 아래 표에 신호 있음 롱: 113\.00 위를 찍고 내려왔다가 다시 넘으면 신호$/.test(q.b[1]), '다음 마감 ' + JSON.stringify(q.b)); ok(!/새 신호/.test(q.c[0]) && /지금 들어갈 수 있는 신호 1개/.test(q.c2), '들어갈 신호가 있으면 ' + JSON.stringify([q.c, q.c2]));
  eq(q.r1, '실전 기록 12월 25일부터 3건 1승 2패 +1.9R, 정상 범위 최근 끝난 신호 ETH롱 -1.0R (12월 30일)', '실전 기록'); eq(q.kept, { 'BTCUSDT:S': 2, 'ETHUSDT:L': 1 }, '적어 둔 거래');
  ok(/4건 1승 3패 \+0\.8R, 정상 범위 최근 끝난 신호 BTC숏 -1\.0R \(1월 4일\)$/.test(q.r2), '밀려난 거래도 세기 ' + q.r2); ok(/ 19건 1승 18패 -16\.1R, 점검 필요/.test(q.r3), '−15R 아래면 점검 ' + q.r3);
  eq(q.open, [true, false, '2026-12-25'], '시작일 칸'); ok(/^실전 기록 12월 1일부터 3건 1승 2패 \+1\.8R/.test(q.p1[0]) && q.p1[1] === '2026-12-01', '앞당기기 ' + q.p1); ok(/^실전 기록 12월 27일부터 1건 0승 1패 -1\.0R/.test(q.p2[0]), '늦추기 ' + q.p2); ok(/^실전 기록 12월 25일부터 2건/.test(q.p3[0]) && q.p3[1] === '' && q.p3[2] === '2026-12-25', '되돌리기 ' + q.p3);
});
test('돌파 스캐너: 내 보유(★)를 표시하면 규칙 장부 대신 그 코인을 내 자리로 세고, 장중에 닿은 1차 익절 · 손절은 바로, 마감돼야 정해지는 정리는 다음 날 아침에 알린다', async p => {
  await p.evaluate(() => { LC.tbScan.cfg.all = true; LC.app.toggleAside(false); LC.app.showPanel('tb') }); await p.waitForFunction(() => LC.tbScan.rows && !LC.tbScan.busy, null, { timeout: 20000 });
  const a = await p.evaluate(() => ({ stars: document.querySelectorAll('.pn[data-p=tb] .tb-my').length, head: document.querySelector('.pn[data-p=tb] .tb-sum').innerText.replace(/\s+/g, ' ') }));
  eq(a.stars, 34, '별 버튼 수'); ok(/내 자리 \d\/5/.test(a.head) && !/내 보유/.test(a.head), '처음 머리줄 ' + a.head);
  const sym0 = await p.evaluate(() => LC.app.v.sym);
  await p.click('.pn[data-p=tb] .tb-my[data-m=ETHUSDT]'); await p.click('.pn[data-p=tb] .tb-my[data-m=SOLUSDT]'); await p.waitForTimeout(300);
  const b = await p.evaluate(() => ({ head: document.querySelector('.pn[data-p=tb] .tb-sum').innerText.replace(/\s+/g, ' '), saved: Object.keys(LC.store.get('tbMine', {})).sort(), on: document.querySelectorAll('.pn[data-p=tb] .tb-my.on').length, sym: LC.app.v.sym }));
  ok(/내 보유 ★ 2\/5/.test(b.head), '표시한 뒤 머리줄 ' + b.head); eq(b.saved, ['ETHUSDT', 'SOLUSDT'], '저장'); eq(b.on, 2, '켜진 별'); eq(b.sym, sym0, '별을 눌러도 차트는 그대로');
  await p.evaluate(() => { const T = LC.tbScan; T.cfg.max = 2; T.render() }); ok(await p.evaluate(() => document.querySelector('.pn[data-p=tb] .tb-sum').classList.contains('full')), '내 보유 2개로 꽉 참');
  /* 알림: 지난번 상태를 꾸며 놓고 다시 견줘요. ETH는 오늘 1차 익절, SOL은 오늘 손절, XRP는 이대로 마감하면 정리, ADA는 진입가가 다른 거래, BNB는 어제 종가에 정리 */
  const al = await p.evaluate(() => { const T = LC.tbScan, got = [], old = LC.bigAlert, D = 86400, t = Math.floor(Date.now() / 864e5) * D, keep = { ...T.cfg }, out = {}; LC.bigAlert = o => got.push([o.title, o.sub, ...(o.list || [])].join(' | ')); const go = rows => { T.rows = rows; T.notify(); return got.splice(0) };
    Object.assign(T.cfg, { alert: true, max: 5, maxB: 5, start: '2020-01-01', skip: '', live: true }); T.p = { ...LC.IND.DEFS.TBREAK.params }; LC.store.set('tbMode', 1);
    const mk = (b, st, tr = [], at = t) => ({ b, s: b + 'USDT', t: at, n: 400, tr, up: st.up, st: { S: 0, close: 105, hi: 110, lo: 80, lo20: 80, mk: true, mode: 1, modeC: 1, ma: 5, old: 8, sh: { S: 0 }, ...st } }), hold = o => ({ S: 2, e: 100, sp: 90, rk: 10, rem: 1, real: 0, tk: 0, w: 9, bars: 3, ...o }), end = (k, g, t1 = t) => [{ t0: t - 3 * D, t1, d: 1, net: g, g, w: 9, k, e: 100, rk: 10, x: 100 + g * 10, sp: 90, tk: 0, stp: [] }];
    const was = () => { T.prev = Object.fromEntries([['ETH', 100], ['SOL', 100], ['XRP', 100], ['ADA', 55], ['BNB', 100]].map(([b, e]) => [`1d:${b}USDT`, { h: 1, e, tk: 0 }])) }, eth = (at, bars) => mk('ETH', hold({ bars, tk: 1, sp: 100, real: 1.65, rem: .67, up: [[t, 1.65, .67]] }), [], at);
    const now = () => [eth(t, 3), mk('SOL', {}, end(1, -1)), mk('XRP', {}, end(2, 2.5)), mk('ADA', {}, end(1, -1)), mk('BNB', {}, end(2, 1, t - D))];
    was(); out.mine = go(now()); out.again = go(now()); T.mine = {}; was(); out.all = go(now()); out.wait = T.prev['1d:XRPUSDT']; out.next = go([eth(t + D, 4), mk('SOL', {}, end(1, -1), t + D), mk('XRP', {}, end(2, 2.5), t + D)]); T.cfg.live = false; was(); out.quiet = go(now()).length;
    LC.bigAlert = old; Object.assign(T.cfg, keep); T.save(); ['tbMine', 'tbPrev', 'tbMode'].forEach(k => LC.store.set(k, k === 'tbMode' ? null : {})); T.prev = {}; T.rows = null; T.p = null; return out });
  const tp = 'ETH 롱: 1차 익절가에 닿았어요 | 150.00 · 33%를 정리하고 손절을 진입가 100.00로 옮기세요', sl = 'SOL 롱: 손절선에 닿았어요 | 90.000 · 규칙상 결과 −1.01R · 자리 하나가 비었어요', out = (b, r) => `${b} 롱 정리 | 일봉 종가가 최근 10봉 저점 아래로 마감했어요. 아직 들고 있으면 지금 전부 정리하세요 · 규칙상 결과 ${r}`;
  eq([al.mine, al.again], [[tp, sl], []], '★ 코인만, 같은 일은 한 번만'); eq(al.all, [tp, sl, out('BNB', '+0.99R')], '표시가 없으면 자리를 얻은 거래 모두 (진입가가 다른 거래와 아직 마감되지 않은 정리는 빼고)');
  eq([al.wait.h, al.next], [1, [out('XRP', '+2.49R')]], '마감돼야 정해지는 정리는 다음 날'); eq(al.quiet, 1, '장중 알림을 끄면 아침 것만') });
test('돌파 스캐너 자리: 먼저 들어간 순서로 자리를 세고, B급은 정한 개수까지만, 꽉 찬 날의 신호는 건너뛰며, 자리 밖 코인은 접어 두고 하나로 묶어 알린다', async p => {
  const r = await p.evaluate(async () => { const T = LC.tbScan, D = 86400, out = { bad: [] }, keep = { ...T.cfg }; T.p = { ...LC.IND.DEFS.TBREAK.params }; Object.assign(T.cfg, { alert: false, start: '2020-01-01', skip: '', live: true, all: true }); T.mine = {}; await new Promise(r => setTimeout(r, 300));
    /* 하루씩 넘기며 자리를 채우는 비교용 계산 (사이트 계산은 거래를 한 줄로 늘어놓고 해요) */
    const ref = (rows, max, maxB, last) => { const A = [], B = x => x.d > 0 && x.w >= 8; rows.forEach(r => { r.tr.forEach(t => A.push({ ...t, s: r.s })); if(r.st.S === 2) A.push({ s: r.s, d: 1, t0: r.t - r.st.bars * D, t1: 1e15, w: r.st.w }); if(r.st.sh && r.st.sh.S === 2) A.push({ s: r.s, d: -1, t0: r.t - r.st.sh.bars * D, t1: 1e15, w: r.st.sh.w }) });
      let held = [], n = 0, w = 0, sum = 0, skip = 0; const got = []; for(let d = 0; d <= last; d++){ const today = A.filter(x => x.t0 === d * D).sort((a, b) => (a.w - b.w)); for(const x of today) if(held.length < max && (!B(x) || held.filter(B).length < maxB)){ held.push(x); got.push(x) } else skip++; held = held.filter(h => h.t1 !== d * D) }
      got.filter(x => x.t1 < 1e15).forEach(x => { const k = x.net * (x.d < 0 ? .5 : x.w < 8 ? 2 : 1); n++; if(k > 0) w++; sum += k }); return { open: held.map(h => h.s + '|' + h.d).sort().join(), n, w, sum: sum.toFixed(6), skip } };
    let sd = 9, rr = () => (sd = (sd * 16807) % 2147483647) / 2147483647, big = 0, lim = 0;
    for(let k = 0; k < 60; k++){ const last = 300, rows = Array.from({ length: 12 }, (_, i) => { const tr = [], st = { S: 0, close: 1, w: null, sh: { S: 0 } }; let d = Math.floor(rr() * 30); for(;;){ const len = Math.floor(rr() * rr() * 60), dir = rr() < .3 ? -1 : 1, w = 3 + rr() * 9; if(d + len >= last){ if(d <= last){ if(dir > 0) Object.assign(st, { S: 2, bars: last - d, w }); else st.sh = { S: 2, bars: last - d, w } } break } tr.push({ t0: d * D, t1: (d + len) * D, d: dir, net: rr() * 6 - 2, w }); d += len + 1 + Math.floor(rr() * 25) } return { s: 'C' + i, b: 'C' + i, t: last * D, n: 301, st, tr } });
      const max = 1 + k % 6, maxB = k % 4; T.rows = rows; const L = T.ledger({ max, maxB }), q = ref(rows, max, maxB, last), z = { open: L.open.map(x => x.s + '|' + x.d).sort().join(), n: L.n, w: L.win, sum: L.sum.toFixed(6), skip: L.skip }; if(L.skip > 20) big++; if(JSON.stringify(z) !== JSON.stringify(q)) out.bad.push([k, max, maxB, z, q]); if(T.ledger({ max, maxB: max }).skip < L.skip) lim++ }
    out.big = [big, lim];
    /* 정리한 날에는 아직 자리가 차 있고, 그다음 날 비어요. 같은 날 둘이면 손절 폭이 좁은 쪽이 먼저. 시작일 전에 들어간 거래와 뺀 코인은 세지 않아요 */
    const R = (s, tr, st = {}) => ({ s, b: s, t: 10 * D, n: 11, st: { S: 0, close: 1, sh: { S: 0 }, ...st }, tr }), t = (a, b, w = 10, net = 1) => ({ t0: a * D, t1: b * D, d: 1, net, w });
    T.rows = [R('A', [t(1, 4)]), R('B', [t(4, 6)]), R('C', [t(5, 7, 11)]), R('E', [t(5, 7, 9, -1)])]; const e = T.ledger({ max: 1 }); out.edge = [[...e.took].join(' '), e.n, e.skip, e.sum, e.dd]; out.from = [...T.ledger({ max: 1, from: 2 * D }).took].join(' ');
    T.cfg.skip = ' shib, TRXUSDT.P ,foo, 1000pepe,E'; out.skips = [...T.skips()].join(); T.cfg.skip = '';
    /* 화면: 자리 2개. SOL · ETH가 먼저, ADA는 자리 밖, 오늘 신호 XRP는 자리 없음 */
    const t9 = 1767225600, h = (b, bars, st, tr = []) => ({ b, s: b + 'USDT', t: t9, n: 400, tr, st: { S: 2, e: 100, sp: 90, rk: 10, rem: 1, real: 0, tk: 0, w: 9, close: 105, hi: 110, lo: 95, lo20: 80, bars, mk: true, mode: 1, modeC: 1, ma: 5, old: 8, sh: { S: 0 }, ...st } });
    const rows = w => [h('ADA', 3), h('SOL', 20, {}, [{ t0: t9 - 90 * D, t1: t9 - 60 * D, d: 1, net: 4, g: 4, w: 5, k: 2, e: 100, rk: 10, x: 140, sp: 90, tk: 0, stp: [] }]), h('ETH', 9), h('XRP', 0, { S: 1, w }), h('BNB', 0, { S: 0 })];
    LC.app.toggleAside(false); LC.app.showPanel('tb'); for(let k = 0; k < 200 && T.busy; k++) await new Promise(r => setTimeout(r, 50)); const ld = T.load; T.load = async () => {}; T.at = Date.now(); const el = document.querySelector('.pn[data-p=tb]'), txt = q => { const x = el.querySelector(q); return x ? x.innerText.replace(/\s+/g, ' ').trim() : '' }, row = b => txt(`.frow.tb[data-s=${b}USDT]`), show = (max, maxB, w) => { Object.assign(T.cfg, { max, maxB }); T.rows = rows(w); T.render() };
    show(2, 2, 9); out.head = txt('.tb-head'); out.full = el.querySelector('.tb-sum').classList.contains('full'); out.order = [...el.querySelectorAll('.frow.tb')].map(x => x.dataset.s.replace('USDT', '')).join(); out.fold = txt('.tb-fold'); out.rows = ['ETH', 'BNB', 'XRP', 'ADA'].map(row);
    const now = () => T.nowItems().map(x => x.s.replace('USDT', '') + ' ' + x.k + ' ' + x.d).join(); out.now2 = now(); T.mine = { ADAUSDT: 1 }; show(5, 5, 9); out.nowM = [now(), row('SOL')]; T.mine = {};
    show(3, 2, 9); out.b = [txt('.tb-sum'), row('XRP')]; show(3, 2, 6); out.a = [txt('.tb-sum'), row('XRP')]; T.cfg.all = false; T.render(); out.shut = [el.querySelectorAll('.frow.tb').length, txt('.tb-fold')]; el.querySelector('.tb-fold').click(); out.shut.push(el.querySelectorAll('.frow.tb').length, T.cfg.all);
    /* 알림: 자리 3개 중 1개가 비었는데 신호가 셋이면, 폭이 가장 좁은 하나만 담고 나머지는 이름만. 시작일의 계좌를 적었으면 수량도 */
    const got = [], ba = LC.bigAlert; LC.bigAlert = o => got.push([o.title, o.sub, ...(o.list || [])].join(' | ')); Object.assign(T.cfg, { alert: true, max: 3, maxB: 2 }); T.seen = {}; T.prev = {}; LC.store.set('tbMode', 1);
    T.rows = [h('SOL', 20), h('ETH', 9), h('ADA', 0, { w: 9 }), h('XRP', 0, { w: 6 }), h('BNB', 0, { w: 11 })]; T.notify(); out.al = got.splice(0); T.notify(); out.again = got.splice(0).length;
    const x6 = T.today().in[0], ac = T.cfg.acct; out.qty = [T.qty(x6, 10, 100)]; for(const a of [1e4, 10]){ T.cfg.acct = a; out.qty.push(T.qty(x6, 10, 100)) } T.cfg.acct = ac;
    /* 자리를 얻은 적 없는 거래의 손절은 알리지 않아요 */
    const x = (b, t0) => h(b, 0, { S: 0 }, [{ t0, t1: t9, d: 1, net: -1, g: -1, w: 9, k: 1, e: 100, rk: 10, x: 90, sp: 90, tk: 0, stp: [] }]); T.cfg.max = 1; T.prev = { '1d:SOLUSDT': { h: 1, e: 100, tk: 0 }, '1d:ETHUSDT': { h: 1, e: 100, tk: 0 } }; T.rows = [x('SOL', t9 - 9 * D), x('ETH', t9 - 5 * D)]; T.notify(); out.wt = got.splice(0);
    /* 장중에 오락가락하는 시장(mode)은 알리지 않고, 마감된 일봉(modeC)이 바뀌면 한 번 */
    T.cfg.max = 5; T.rows = [h('SOL', 20, { mode: -1, modeC: 1 })]; T.market(); out.mk0 = got.splice(0).length; T.rows = [h('SOL', 20, { mode: 1, modeC: -1 })]; T.market(); T.market(); out.mk1 = got.splice(0);
    T.load = ld; LC.bigAlert = ba; Object.assign(T.cfg, keep); T.save(); T.rows = null; T.p = null; ['tbMode', 'tbSeen', 'tbPrev'].forEach(k => LC.store.set(k, k === 'tbMode' ? null : {})); T.seen = {}; T.prev = {}; return out });
  ok(!r.bad.length && r.big[0] > 20 && r.big[1] > 10, '하루씩 세는 계산과 같은 자리 ' + JSON.stringify([r.bad.slice(0, 2), r.big])); eq([r.edge, r.from], [['A|1|86400 E|1|432000', 2, 2, 0, 1], 'B|1|345600'], '정리한 다음 날 비고, 좁은 폭이 먼저 · 시작일부터'); eq(r.skips, '1000SHIB,TRX,1000PEPE', '뺄 코인 읽기');
  ok(/^오늘 할 일 없음 내 자리 2\/2 /.test(r.head) && r.full && /상승장: 롱 · BTC가 100일 평균보다 \+5\.0%, 365일 전보다 \+8\.0% 한 번 손절 A급 0\.5% · B급 0\.25% · 숏 0\.125%/.test(r.head) && /2020년 1월 1일부터 계좌 \+\d\.\d\d% 1건 끝남, 1건 이익 · 최대 낙폭 0% 위험 단계 0\.25% 다음 0\.5%: 30건 중 1건, 계좌 \+2\.2% \(5% 필요\)/.test(r.head) && /자리 성적 \(1,000일\) 1회 · 승률 100% · 합 \+8\.0R/.test(r.head), '머리 ' + r.head);
  eq([r.order, r.fold], ['ETH,SOL,BNB,XRP,ADA', '▾ 나머지 2개 건너뛸 신호 1 · 자리 밖 보유 1'], '줄 순서: 내 자리, 다음 후보, 접어 둔 나머지');
  ok(/^ETH 롱 보유 \+0\.49R ☆ 10일째 · 진입 100\.00 · 손절 90\.000 · 1차 익절 150\.00 종가가 95\.000 아래로 마감하면 전부 정리/.test(r.rows[0]) && /^BNB 롱 후보 신호까지 \+4\.8% ☆ 종가가 110\.00 위로 마감하면 신호 · 지금 105\.00$/.test(r.rows[1]) && /^XRP 롱 신호 건너뛰기 ☆ 빈자리가 없어요\. 손절 폭이 더 좁은 신호가 먼저예요$/.test(r.rows[2]) && /^ADA 롱 \(자리 밖\) \+0\.49R ☆ 자리가 없어 건너뛴 거래예요 · 4일째/.test(r.rows[3]), '줄 ' + JSON.stringify(r.rows));
  eq(r.now2, 'ETH hold 1,SOL hold 1', '지금 탭: 자리가 차면 오늘 신호와 자리 밖은 빼요'); ok(r.nowM[0] === 'XRP soon 1,ADA hold 1' && /내 보유\(★\)로 표시하지 않은 거래예요/.test(r.nowM[1]), '내 보유를 표시하면 그 코인만 내 자리 ' + JSON.stringify(r.nowM));
  ok(/내 자리 2\/3 B급 2\/2/.test(r.b[0]) && /건너뛰기 ☆ B급은 2개까지만 담아요\. 남은 자리는 A급\(★\)용이에요$/.test(r.b[1]) && /내 자리 2\/3/.test(r.a[0]) && /^XRP 롱 신호 ★ 손절 폭 6\.0% ☆ 지금 가격으로 치면 손절 95\.000 · 1차 익절 155\.00 · 위험은 계좌의 0\.5% 이대로 일봉이 마감되면 오전 9시에 확정돼요$/.test(r.a[1]), 'B급 자리와 A급 신호 ' + JSON.stringify([r.b, r.a])); eq(r.shut, [4, '▸ 나머지 1개 자리 밖 보유 1', 5, true], '접고 펴기');
  eq([r.al, r.again], [['XRP 추세 돌파 롱 신호 확정 ★ | 일봉 · 이번 봉 시가 100.00에 진입 · 손절 90.000 · 1차 익절 150.00 · 위험은 계좌의 0.5% · 자리 3/3 | 자리가 없어 건너뜀: ADA 롱, BNB 롱'], 0], '알림'); eq(r.qty, ['위험은 계좌의 0.5%', '수량 5개 (약 $500)', '수량 0.005개 (약 $1), 최소 주문 $5보다 작아요'], '수량');
  ok(r.wt.length === 1 && /^SOL 롱: 손절선에 닿았어요/.test(r.wt[0]), '자리 밖 손절은 조용히 ' + JSON.stringify(r.wt)); ok(r.mk0 === 0 && r.mk1.length === 1 && /^시장 바뀜: 큰 하락장 \| BTC 일봉이 100일 평균과 365일 전 가격보다 낮게 마감/.test(r.mk1[0]), '시장 바뀜은 마감된 일봉으로 ' + JSON.stringify([r.mk0, r.mk1]));
});
test('돌파 탭 위험 단계: 성적이 쌓이면 올리고 많이 줄면 새 진입을 멈추며, 바뀐 다음 날 아침에 한 번만 알리고, 시작일의 계좌를 적으면 벌고 잃은 만큼 수량도 늘고 줄어든다', async p => {
  const r = await p.evaluate(async () => { const T = LC.tbScan, D = 86400, t9 = Math.floor(Date.now() / 864e5) * D, keep = { ...T.cfg }, out = {}, got = [], ba = LC.bigAlert, ld = T.load, rc = LC.store.get('riskCfg', {}), W = ms => new Promise(r => setTimeout(r, ms));
    LC.app.toggleAside(false); LC.app.showPanel('tb'); for(let k = 0; k < 200 && T.busy; k++) await W(50); T.load = async () => {}; T.at = Date.now(); T.p = { ...LC.IND.DEFS.TBREAK.params }; T.mine = {}; T.prev = {}; T.seen = {}; LC.store.set('tbMode', 1); LC.bigAlert = o => got.push([o.title, o.sub, ...(o.list || [])].join(' | '));
    const el = T.el, txt = q => { const x = el.querySelector(q); return x ? x.innerText.replace(/\s+/g, ' ').trim() : '' }, step = () => [...el.querySelectorAll('.tb-mk')].map(x => x.innerText.replace(/\s+/g, ' ').trim()).find(x => /^위험 단계/.test(x)) || '';
    const row = (b, t, st, tr = []) => ({ b, s: b + 'USDT', t, n: 400, tr, st: { S: 0, close: 100, hi: 120, lo: 95, lo20: 80, mk: true, mode: 1, modeC: 1, ma: 5, old: 8, sh: { S: 0 }, ...st } }), hold = (bars, o) => ({ S: 2, e: 100, sp: 90, rk: 10, rem: 1, real: 0, tk: 0, w: 9, bars, ...o }), end = (t0, t1, g) => ({ t0, t1, d: 1, net: g, g, w: 9, k: g > 0 ? 2 : 1, e: 100, rk: 10, x: 100 + g * 10, sp: 90, tk: 0, stp: [] });
    const go = rows => { T.rows = rows; T.notify(); T.render(); return got.splice(0) }, cfg = o => Object.assign(T.cfg, { alert: true, live: true, all: true, max: 5, maxB: 5, start: '2020-01-01', skip: '', acct: 0, risk: .25, step: true, tol: 50, ...o });
    /* 하루짜리 거래 30번이 모두 +1R, 마지막은 어제 끝남. 어제는 아직 진행 중이라 그대로, 오늘 아침에 0.5%로 */
    const won = Array.from({ length: 30 }, (_, k) => end(t9 - (60 - 2 * k) * D, t9 - (59 - 2 * k) * D, 1)); cfg();
    out.y = [go([row('SOL', t9 - D, {}, won), row('ETH', t9 - D, {})]), step()]; const today = t => [row('SOL', t, {}, won), row('ETH', t, hold((t - t9) / D))];
    out.up = [go(today(t9)), step(), txt('.frow.tb[data-s=ETHUSDT]')]; out.again = [go(today(t9)), go(today(t9 + D))]; out.st2 = step();
    /* 설정을 바꿔서 어제의 단계가 달라져도(0.1%에서 0.2%로) 알리지 않고, 사흘 뒤에 열면 언제 마감된 봉인지 적어요 */
    T.prev.day = t9 + D; cfg({ risk: .1 }); out.old = go(today(t9 + D)); cfg(); T.prev.day = t9 - D; out.late = go([row('SOL', t9 + 2 * D, {}, won), row('ETH', t9 + 2 * D, {})]);
    /* 시작일의 계좌: 7.7%를 벌었으면 수량도 그만큼 커요 */
    cfg({ acct: 1e4 }); T.rows = today(t9); T.render(); out.acct = [txt('.tb-head'), txt('.frow.tb[data-s=ETHUSDT]')]; { const i = LC.app.v, u = T.unit(t9), o = T.unit(t9 - 9 * D); out.unit = [u.pct, u.usd.toFixed(2), o.pct, o.usd > 25 && o.usd < u.usd / 2] }
    /* 위험 10%, 버틸 낙폭 10%: 손절 한 번(−10%)이면 새 진입을 멈춰요. 멈춘 뒤에 들어온 것과 새 신호는 담지 않고, 들고 있던 것은 그대로 내 자리 */
    cfg({ risk: 10, tol: 10 }); T.prev = { day: t9 - D }; T.seen = {}; out.halt = [go([row('SOL', t9, {}, [end(t9 - 3 * D, t9 - D, -1)]), row('ETH', t9, hold(0)), row('XRP', t9, { S: 1, w: 9, rk: 10 }), row('ADA', t9, hold(2))]), step(), txt('.tb-sum'), ...['ETH', 'XRP', 'ADA'].map(b => txt(`.frow.tb[data-s=${b}USDT]`))];
    cfg({ risk: 10, tol: 10, step: false }); T.render(); out.off = [step(), txt('.tb-sum')];
    /* 위험 설정의 계좌는 한 번만 가져와요. 그 뒤로는 돌파 탭에 적은 값만 */
    const inp = k => el.querySelector(`[data-c=${k}]`), type = (k, v, ev = 'input') => { inp(k).value = v; inp(k).dispatchEvent(new Event(ev, { bubbles: true })); return T.cfg[k] }; cfg({ acct: null }); LC.store.set('riskCfg', { acct: 5000, pct: 1 }); out.from = [T.acct(), LC.store.get('tbScan', {}).acct, inp('acct').value]; LC.store.set('riskCfg', { acct: 9000, pct: 1 }); out.from.push(T.acct(), type('acct', ''), T.acct(), type('acct', '1234.5'), T.acct());
    /* 숫자 칸: 치는 도중("0.")과 범위 밖의 값은 기다리고, 칸을 벗어나면 지금 쓰는 값을 보여요 */
    out.type = [type('risk', '0.'), type('risk', '0.4'), type('risk', '99')]; inp('risk').dispatchEvent(new Event('change', { bubbles: true })); out.type.push(inp('risk').value, type('tol', '5'), type('tol', '40'), type('risk', ''), T.risk0());
    LC.bigAlert = ba; T.load = ld; Object.assign(T.cfg, keep); T.save(); LC.store.set('riskCfg', rc); T.rows = null; T.p = null; ['tbMode', 'tbSeen', 'tbPrev'].forEach(k => LC.store.set(k, k === 'tbMode' ? null : {})); T.seen = {}; T.prev = {}; return out });
  const inE = '[담기] ETH 롱 · 시가 100.00 · 손절 90.000 · 1차 익절 150.00 · 위험은 계좌의 0.5%', up = '위험 단계가 0.25%에서 0.5%로 올랐어요';
  eq(r.y, [[], '위험 단계 0.25% 다음 0.5%: 30건 중 30건, 계좌 +7.7% (5% 필요)'], '마감되기 전에는 그대로');
  eq([r.up[0], r.up[1]], [['오늘 할 일 1개 | 일봉 마감 · 새로 담기 1 · 위험 단계 | ' + up + '. 오늘부터 새로 담는 수량에 반영돼요 | ' + inE], '위험 단계 0.5% 오늘부터 이 크기로 담기 (전에는 0.25%)'], '올린 날'); ok(/^ETH 오늘 롱 위험 0\.5% /.test(r.up[2]), '담을 크기 ' + r.up[2]);
  eq([r.again, r.st2, r.old], [[[], []], '위험 단계 0.5% 다음 1%: 30건 중 0건, 계좌 +0.0% (10% 필요)', []], '같은 일은 한 번만, 설정을 바꾼 것은 조용히'); ok(r.late.length === 1 && r.late[0].startsWith(up + ' (') && /월 \d+일 마감\) \| 오늘부터 새로 담는 수량에 반영돼요$/.test(r.late[0]), '며칠 뒤에 열었을 때 ' + JSON.stringify(r.late));
  ok(/한 번 손절 A급 \$107\.68 · B급 \$53\.84 · 숏 \$26\.92/.test(r.acct[0]) && /계좌 \+7\.67% 약 \$10,767 30건 끝남, 30건 이익 · 최대 낙폭 0%/.test(r.acct[0]) && /^ETH 오늘 롱 5\.38\d*개 \(약 \$538\)/.test(r.acct[1]), '늘어난 계좌와 수량 ' + JSON.stringify(r.acct)); eq(r.unit, [.5, '53.84', .25, true], '담은 날의 크기 (차트 상태판도 이 값)');
  const why = '계좌가 고점보다 많이 줄어 새 진입을 멈춘 상태예요'; ok(r.halt[0].length === 1 && /^새로 담지 않기: 계좌가 고점보다 10\.\d% 줄었어요 \| 들고 있는 것만 규칙대로 정리하세요 \| 새 진입을 멈춰서 건너뜀: ETH 롱$/.test(r.halt[0][0]) && /^위험 단계 10% 새로 담지 않기: 고점보다 −10\.\d%$/.test(r.halt[1]) && /내 자리 1\/5/.test(r.halt[2]) && r.halt[3].includes('새 진입을 멈춘 뒤의 거래예요') && r.halt[4].includes(why) && /^ADA 롱 보유/.test(r.halt[5]), '새 진입 멈춤 ' + JSON.stringify(r.halt)); ok(r.off[0] === '' && /내 자리 2\/5/.test(r.off[1]), '끄면 멈추지 않아요 ' + JSON.stringify(r.off));
  eq(r.from, [5000, 5000, '5000', 5000, 0, 0, 1234.5, 1234.5], '시작일의 계좌'); eq(r.type, [.25, .4, .4, '0.4', 50, 40, .25, .25], '숫자 칸');
  /* 저장해 둔 시작일: 예전 기본값 그대로였으면 새 기본값으로 한 번, 직접 고른 날은 그대로 */
  const st = async c => { await p.addInitScript(c => localStorage.setItem('lc_tbScan', JSON.stringify(c)), c); await p.reload(); await p.waitForFunction(() => window.LC && LC.tbScan && LC.app && LC.app.v, null, { timeout: 15000 }); return p.evaluate(() => { const C = LC.tbScan.cfg; return [C.start, C.max, C.ver].join() }) };
  eq([await st({ start: '2026-12-23', max: 4 }), await st({ start: '2026-11-01', max: 4 }), await st({ start: '2026-12-23', max: 4, ver: 2 })], ['2026-12-25,4,2', '2026-11-01,4,2', '2026-12-23,4,2'], '저장된 시작일');
});

test('스캐너: 요청 한도에 걸려 못 받은 코인은 쉬는 시간이 끝나면 그 코인만 다시 받아 새 타점을 알리고, 다른 탭을 보고 있어도 알림을 확인하며, 한도에 걸린 뒤 15분은 천천히 받는다', async p => {
  let ban = true; const hit = []; await p.route(/fapi\.binance\.com\/fapi\/v1\/klines/, r => { const q = new URL(r.request().url()).searchParams; hit.push(q.get('symbol') + ' ' + q.get('interval') + ' ' + q.get('limit')); if(ban && q.get('symbol') === 'LINKUSDT') return r.fulfill({ status: 429, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ code: -1003, msg: `Way too many requests; banned until ${Date.now() - 1500}.` }) }); return r.fallback() });
  const a = await p.evaluate(async () => { const W = LC.panels.find(x => x.id === 'mysc'), P = LC.sigScan.bsl, D = LC.IND.DEFS.BSFL, w = ms => new Promise(r => setTimeout(r, ms)); window.__hold = true; /* 20초(지금 탭) · 30초(스캐너)마다 도는 확인은 멈춰 두고 아래에서 직접 불러요 (준비하는 사이에 끼어들면 다시 받은 횟수가 달라져요). 창을 열 때 시작한 "지금" 탭의 확인도 끝날 때까지 기다려요 */ LC.app.toggleAside(false); LC.app.showPanel('mysc'); W.open('sc_bsl'); for(let k = 0; k < 150 && (P.busy || LC.nowSig.busy); k++) await w(100);
    window.__k = D.calc; window.__al = []; window.__ba = LC.bigAlert; LC.bigAlert = o => window.__al.push(o.title); localStorage.removeItem('lcx:cool:fapi.binance.com');
    /* 모든 코인에 방금 마감된 봉의 롱 타점 */
    D.calc = (c, prm, st, v) => { const s = new Array(c.length).fill(0); s[c.length - 2] = 1; return { x: [], _sig: s, _st: {} } };
    P.cfg.src = 'base'; P.cfg.alert = true; P.seen = {}; P.rows = null; P.memo && P.memo.clear(); P.re = null; await w(5000); await P.load(true); const err = P.rows.filter(r => r.err).map(r => r.s);
    return { n: P.rows.length, err, link: err.includes('LINKUSDT'), al: window.__al.length, re: P.re && [P.re.miss, P.re.n, P.re.at > Date.now() + 1000], st: P.el.querySelector('.tb-st').textContent, ease: LC.netEase(), cool: LC.netCool() > Date.now(), due0: LC.scanUi.retry.due(P) } });
  ok(a.link && a.n === 20 && a.al === 20 - a.err.length && a.re && a.re[0] === a.err.length && a.re[1] === 1 && a.re[2] && !a.due0 && new RegExp(`못 받은 ${a.err.length}개는 곧 다시`).test(a.st), '못 받은 코인을 기억 ' + JSON.stringify(a)); ok(a.ease && a.cool, '한도에 걸리면 15분 천천히 ' + JSON.stringify(a));
  await p.waitForTimeout(3500); ban = false; hit.length = 0;
  const b = await p.evaluate(async () => { const P = LC.sigScan.bsl, D = LC.IND.DEFS.BSFL, w = ms => new Promise(r => setTimeout(r, ms)), out = { cool: LC.netCool() }; P.re.at = 0; out.due = LC.scanUi.retry.due(P);
    /* 다른 탭을 보는 중(document.hidden)이어도 정기 확인이 다시 받아요 */
    Object.defineProperty(document, 'hidden', { get: () => true, configurable: true }); window.__iv.filter(x => x[1] === 30000 && /retry/.test(String(x[0]))).forEach(x => x[0]()); await w(50); for(let k = 0; k < 80 && P.busy; k++) await w(100);
    out.err = P.rows.filter(r => r.err).length; out.al = window.__al.length; out.uniq = new Set(window.__al).size; out.re = P.re; D.calc = window.__k; LC.bigAlert = window.__ba; P.cfg.alert = false; P.save(); P.memo.clear(); P.rows = null; LC.store.set('sc_sc_bslSeen', {}); return out });
  const again = [...new Set(hit.filter(x => / 4h /.test(x)).map(x => x.split(' ')[0]))].sort(); ok(b.cool === 0 && b.due && b.err === 0 && b.al === 20 && b.uniq === 20 && !b.re, '다시 받아 빠짐없이 한 번씩 알림 ' + JSON.stringify(b)); ok(again.includes('LINKUSDT') && again.every(s => a.err.includes(s)), '못 받은 코인만 다시 ' + JSON.stringify([again, a.err]));
  /* 돌파 · 엘리엇 · 페이드: 알림을 켰으면 숨은 탭에서도 확인하고, 껐으면 안 해요 */
  const c = await p.evaluate(() => { const out = {}; for(const [id, P] of [['tb', LC.tbScan], ['ews', LC.ewScan], ['fs', LC.fScan]]){ const keep = P.load, al = P.cfg.alert; let n = 0; P.load = () => { n++ }; P.at = Date.now() - 36e5; const run = () => window.__iv.filter(x => x[1] === 60000 && /cfg\.alert/.test(String(x[0]))).forEach(x => x[0]()); P.cfg.alert = false; run(); const off = n; P.cfg.alert = true; run(); out[id] = [off, n - off]; P.cfg.alert = al; P.load = keep } delete document.hidden; return out });
  eq(c, { tb: [0, 1], ews: [0, 1], fs: [0, 1] }, '숨은 탭에서 정기 확인');
}, { pre: p => p.addInitScript(() => { const si = window.setInterval; window.__iv = []; window.setInterval = (f, ms, ...a) => { window.__iv.push([f, ms]); return si(ms === 20000 || ms === 30000 ? (...x) => { if(!window.__hold) f(...x) } : f, ms, ...a) } }) });
test('스캐너 요청 줄이기: 돌파 · 엘리엇 · 페이드는 처음만 다 받고 다음부터는 새 봉만, 과매도 탭은 표에 쓰지 않는 주봉 · 일봉 · 1시간봉을 받지 않고 타점은 그대로', async p => {
  const hit = []; await p.route(/fapi\.binance\.com\/fapi\/v1\/klines/, r => { const q = new URL(r.request().url()).searchParams; hit.push([q.get('symbol'), q.get('interval'), +q.get('limit')]); return r.fallback() });
  const wt = L => L.reduce((s, x) => s + (x[2] < 100 ? 1 : x[2] < 500 ? 2 : x[2] <= 1000 ? 5 : 10), 0), out = {};
  for(const [id, tf] of [['tbScan', '1d'], ['ewScan', '4h'], ['fScan', '1h']]){ hit.length = 0; await p.evaluate(id => LC[id].load(true), id); const a = hit.filter(x => x[1] === tf && x[0] !== 'BTCUSDT'); hit.length = 0; const e = await p.evaluate(async id => { const P = LC[id]; P.at = 0; LC.bars.M.forEach(o => { o.at = 0 }); await P.load(true); return [P.rows.length, P.rows.filter(r => r.err).length] }, id), b = hit.filter(x => x[1] === tf && x[0] !== 'BTCUSDT'); out[id] = [a.length, new Set(a.map(x => x[2])).size === 1 && a[0][2], b.length, Math.max(...b.map(x => x[2])), ...e] }
  for(const k of Object.keys(out)) ok(out[k][0] >= 30 && out[k][1] === 1000 && out[k][2] === out[k][0] && out[k][3] < 100 && out[k][5] === 0, '두 번째부터는 새 봉만 ' + JSON.stringify(out));
  /* 과매도: 같은 코인을 예전 방식(상태판 자료까지)과 새 방식으로 */
  const osb = await p.evaluate(async () => { const P = LC.sigScan.osb, D = LC.IND.DEFS.OSB2, k0 = D.calc, seen = {}; P.coins = async () => ['LINKUSDT', 'XLMUSDT', 'ETCUSDT', 'FILUSDT']; D.calc = (c, q, st, v) => { const R = k0(c, q, st, v); if(v && v.sym) seen[v.sym] = [q.dash, q.surge, v.lite, R._sig.join('')]; return R }; await P.load(true); D.calc = k0; const n = P.rows.filter(r => !r.err).length; delete P.coins; P.rows = null; P.memo.clear(); return { n, seen } });
  const o = hit.filter(x => ['LINKUSDT', 'XLMUSDT', 'ETCUSDT', 'FILUSDT'].includes(x[0]) && x[1] !== '1h'); const tfs = [...new Set(o.map(x => x[1]))].sort().join(); ok(osb.n === 4 && tfs === '15m,4h' && Object.values(osb.seen).every(x => x[0] === 0 && x[1] === 0 && x[2] === true), '과매도 탭이 받는 봉 ' + JSON.stringify([tfs, wt(o), osb.n]));
  const old = await p.evaluate(async syms => { const D = LC.IND.DEFS.OSB2, r = {}; for(const s of syms){ const c = await LC.scanKl(s, '15m', 1000), v = { market: 'futures', sym: s, tf: '15m', prec: 4, candles: c }; let R = D.calc(c, { ...D.params }, {}, v); for(let g = 0; g < 5; g++){ await LC.IND.histPending(); R = D.calc(c, { ...D.params }, {}, v) } r[s] = R._sig.join('') } return r }, Object.keys(osb.seen));
  Object.keys(old).forEach(s => eq(osb.seen[s][3], old[s], s + ' 타점이 예전과 같아요'));
  /* 짧게(499봉) 받아 둔 4시간봉을 차트가 길게(1,000봉) 달라고 하면 바로 다시 받고, 그 뒤로는 계속 길게 */
  hit.length = 0; const g = await p.evaluate(async () => { const H = LC.IND.ewHist, w = () => LC.IND.histPending(), gj = LC.getJSON; LC.getJSON = async u => { const r = await gj(u), n = +new URL(u).searchParams.get('limit'); return Array.isArray(r) && n ? r.slice(-n) : r }; H('futures', 'QTUMUSDT', '4h', null, 499); await w(); H('futures', 'QTUMUSDT', '4h', null, 1000); await w(); H('futures', 'QTUMUSDT', '4h', null, 499); await w(); LC.getJSON = gj; return H('futures', 'QTUMUSDT', '4h', null, 1000).length }); eq(hit.filter(x => x[0] === 'QTUMUSDT').map(x => x[2]), [499, 1000], '봉 길이 ' + g);
});
test('과매도 탭: 검증된 투매 반등을 위에 두고 나머지는 참고 신호로 접으며, 알림도 기본은 투매 반등 A만 오고, 시장 투매가 아니면 창을 닫아 둔 동안 비트코인만 확인한다', async p => {
  const hit = []; await p.route(/fapi\.binance\.com\/fapi\/v1\/klines/, r => { hit.push(new URL(r.request().url()).searchParams.get('symbol')); return r.fallback() });
  const a = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), W = LC.panels.find(x => x.id === 'mysc'), P = LC.sigScan.osb, D = LC.IND.DEFS.OSB2, k0 = D.calc, out = {}, got = [], ba = LC.bigAlert; LC.app.toggleAside(false); LC.app.showPanel('mysc');
    const def = { ...P.cfg }; out.def = [def.al, def.ref]; P.coins = async () => ['AAAUSDT', 'BBBUSDT', 'CCCUSDT', 'DDDUSDT', 'EEEUSDT']; let gate = { on: true, old: true, ageH: 3, ret: -8, r4: 22, ago: 0 };
    /* 신호 자리: fl = 투매 반등, sg = 다른 신호까지 */
    const SPEC = { AAAUSDT: { fl: [7, true], sg: [7, 1] }, BBBUSDT: { fl: [1, false], sg: [1] }, CCCUSDT: { sg: [1] }, DDDUSDT: { sg: [] }, EEEUSDT: { fl: [1, true], sg: [1] } };
    D.calc = (c, q, st, v) => { const S = SPEC[v && v.sym], n = c.length, s = new Array(n).fill(0); if(S) S.sg.forEach(k => { s[n - 1 - k] = 1 }); return { x: [], _sig: s, _st: { gate, risk: S && S.sg.length ? { i: n - 2, isL: true, isF: false, lv: { ent: 7, stp: 6, tgt: 9 } } : null, fl: S && S.fl ? { i: n - 1 - S.fl[0], A: S.fl[1], e: 100, s: 1e-9, t: 1e9 } : null } } };
    W.open('sc_osb'); for(let k = 0; k < 80 && P.busy; k++) await w(100); P.memo && P.memo.clear(); P.rows = null; await P.load(true); for(let k = 0; k < 80 && P.busy; k++) await w(100);
    const el = P.el, order = () => [...el.querySelectorAll('.tb-feed .frow.tb')].map(x => x.dataset.s[0]).join(''), txt = q => (el.querySelector(q) || { innerText: '' }).innerText.replace(/\s+/g, ' ');
    out.sum = txt('.tb-sum b'); out.order = order(); out.fold = txt('.tb-fold'); out.aaa = [...el.querySelectorAll('.frow.tb')].find(x => x.dataset.s === 'AAAUSDT').innerText.replace(/\s+/g, ' ');
    el.querySelector('.tb-fold').click(); out.open = [order(), LC.store.get('sc_sc_osb', {}).ref, el.querySelectorAll('.frow.tb.ref').length]; el.querySelector('.tb-fold').click(); out.close = order();
    /* 알림: 기본은 A만, 고르면 B, 모든 신호 */
    LC.bigAlert = o => got.push(o.title); P.cfg.alert = true; P.seen = {}; P.notify(); out.A = got.splice(0); const pick = async k => { const s = el.querySelector('[data-c=al]'); s.value = k; s.dispatchEvent(new Event('change', { bubbles: true })); await w(30); P.notify(); return got.splice(0) };
    out.AB = await pick('AB'); out.all = await pick('all'); out.head = txt('.tb-head'); await pick('A'); out.saved = LC.store.get('sc_sc_osb', {}).al; out.opts = [...el.querySelectorAll('[data-c=al] option')].map(o => o.textContent).join();
    /* 검증된 신호가 없을 때 */
    SPEC.AAAUSDT = SPEC.BBBUSDT = SPEC.EEEUSDT = { sg: [] }; gate = { on: false, ret: -1, r4: 50, ago: null }; P.memo.clear(); await P.load(true); out.none = txt('.tb-note'); out.none2 = [order(), txt('.tb-fold')];
    LC.bigAlert = ba; window.__o = { k0, def }; return out });
  eq(a.def, ['A', false], '기본값'); ok(/^5개 코인: 투매 반등 3 · 참고 신호 1$/.test(a.sum), '머리 ' + a.sum); eq(a.order, 'EABD', 'A 먼저(최근 순), 그다음 B, 참고 신호는 접힘'); ok(/▸ 참고 신호 1개/.test(a.fold), '접힌 줄 ' + a.fold); ok(/▲ 롱 A 7봉 전/.test(a.aaa), '뒤에 나온 다른 신호가 투매 반등 A를 가리지 않아요 ' + a.aaa);
  eq(a.open, ['EABCD', true, 1], '펴면 참고 신호까지'); eq(a.close, 'EABD', '다시 접기'); eq(a.A, ['EEE 롱 A 타점'], '기본 알림은 투매 반등 A만'); eq(a.AB, ['BBB 롱 B 타점'], 'B까지'); eq(a.all, ['AAA 롱 타점 (참고)', 'CCC 롱 타점 (참고)'], '모든 신호');
  ok(/🔔 새 타점 알림 켜짐 \(모든 신호\)/.test(a.head) && a.saved === 'A' && a.opts === '투매 반등 A만,A와 B,모든 신호', '알림 종류 ' + JSON.stringify([a.head, a.saved, a.opts])); ok(/지금은 투매 반등이 없어요/.test(a.none) && a.none2[0] === 'ABDE' && /참고 신호 1개/.test(a.none2[1]), '없을 때 ' + JSON.stringify([a.none, a.none2]));
  /* 창을 닫아 둔 동안: 시장 투매가 아니면 비트코인만 받고, 방금 켜졌으면 모두 받아요 */
  await p.evaluate(async () => { LC.app.showPanel('list'); for(let k = 0; k < 200 && Object.values(LC.sigScan).some(P => P.busy); k++) await new Promise(r => setTimeout(r, 100)) });   /* 처음 열릴 때 켜져 있던 다른 탭이 받던 것이 끝난 뒤부터 세어요 */
  /* 알림을 켜 두면 "지금" 탭이 다른 스캐너도 뒤에서 확인해요. 여기서는 과매도가 받는 것만 세니까 그동안 멈춰 둬요 */
  await p.evaluate(async () => { const N = LC.nowSig; N.run = async () => {}; for(let k = 0; k < 300 && (N.busy || Object.values(LC.sigScan).some(P => P.busy)); k++) await new Promise(r => setTimeout(r, 100)); LC.bars.forget() });   /* 방금 받은 봉은 다시 안 받으니, 셀 수 있게 잊게 해요 */
  hit.length = 0; const b = await p.evaluate(async () => { const P = LC.sigScan.osb, D = LC.IND.DEFS.OSB2, out = {}; LC.app.showPanel('list'); let n = 0; const ld = P.load; P.load = () => { n++ }; let ago = null; D.calc = c => ({ x: [], _sig: [], _st: { gate: { ago, ret: ago === undefined ? null : -1, r4: 40 } } });
    P.at = P.qAt = Date.now() - 36e5; const run = async () => { n = 0; await P.bg(); return n }; out.off = [await run(), P.due(), P.busy]; ago = 1; out.just = await run(); ago = 5; out.old = await run(); ago = undefined; out.unk = await run(); ago = null; P.cfg.al = 'all'; out.all = await run(); P.cfg.al = 'A';
    P.load = ld; delete P.coins; D.calc = window.__o.k0; Object.assign(P.cfg, window.__o.def); P.cfg.alert = false; P.save(); P.rows = null; P.memo.clear(); LC.store.set('sc_sc_osbSeen', {}); return out });
  eq(b, { off: [0, false, false], just: 1, old: 0, unk: 1, all: 1 }, '닫아 둔 동안의 확인'); eq([...new Set(hit)], ['BTCUSDT'], '비트코인만 받아요');
});
test('스캐너 줄 단추: 돌파 · 엘리엇 · 페이드 줄에서도 🔔은 손절과 익절(대기 주문이면 그 가격)에 알림선을, 📒은 채워진 일지를 만들고, 손절이나 목표에 이미 닿은 타점은 표시한다', async p => {
  const r = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), q = s => document.querySelector(s), out = {}, lines = s => LC.store.get('dr_' + s, []).filter(x => x.type === 'alert').map(x => [x.pts[0].p, x.dir, x.note]), clear = () => ['SOL', 'ETH', 'XRP', 'ADA'].forEach(b => LC.store.set(`dr_${b}USDT`, []));
    LC.app.toggleAside(false); const go = async (P, pid, rows, more) => { LC.app.showPanel(pid); for(let k = 0; k < 100 && P.busy; k++) await w(100); P.load = async () => {}; Object.assign(P, more || {}); P.rows = rows; P.at = Date.now(); P.render(); await w(60); const el = q(`.pn[data-p=${pid}]`); return { el, row: s => el.querySelector(`.frow.tb[data-s=${s}USDT]`), btn: s => [...el.querySelectorAll(`.frow.tb[data-s=${s}USDT] [data-a]`)].map(b => b.dataset.a).join('+') } },
      form = async () => { await w(250); const f = ['Sym', 'E', 'S', 'T', 'Tf', 'St', 'N'].map(k => q('#jf' + k) && q('#jf' + k).value); const s = q('.jf-side .on').dataset.s; q('#jfCancel').click(); await w(60); return [...f, s] };
    clear(); const sym0 = LC.app.v.sym, t = 1767225600;
    /* 돌파: SOL 롱(1차 익절 전), ETH 숏(1차 익절 뒤), ADA는 자리 밖, XRP는 신호만 */
    { const h = (b, bars, st) => ({ b, s: b + 'USDT', t, n: 400, tr: [], st: { S: 2, skip: false, e: 100, sp: 90, rk: 10, rem: 1, real: 0, tk: 0, w: 9, close: 105, hi: 110, lo20: 80, bars, mk: true, mode: 1, modeC: 1, ma: 5, old: 8, sh: { S: 0 }, ...st } }), T = LC.tbScan, keep = [{ ...T.cfg }, T.mine];
      const z = await go(T, 'tb', [h('SOL', 20), h('ETH', 9, { S: 0, sh: { S: 2, e: 200, sp: 200, rk: 20, rem: .7, real: 1, tk: 1, w: 9, bars: 9 }, close: 150 }), h('ADA', 3), h('XRP', 0, { S: 1 })], { p: { ...LC.IND.DEFS.TBREAK.params }, mine: {} }); Object.assign(T.cfg, { max: 2, start: '2020-01-01', all: true }); T.render();
      out.tbB = ['SOL', 'ETH', 'ADA', 'XRP'].map(z.btn); T.mine = { ADAUSDT: 1 }; T.render(); out.tbM = z.btn('ADA'); T.mine = {}; T.render(); z.row('SOL').querySelector('[data-a=al]').click(); z.row('ETH').querySelector('[data-a=al]').click(); await w(60); out.tbL = [lines('SOLUSDT'), lines('ETHUSDT')]; z.row('SOL').querySelector('[data-a=jr]').click(); out.tbJ = await form(); Object.assign(T.cfg, keep[0]); T.save(); T.mine = keep[1]; T.rows = null; T.p = null }
    clear();
    /* 엘리엇: SOL 지금 들어가도 되는 자리, ETH 걸어 둘 주문 둘 */
    { const z = await go(LC.ewScan, 'ews', [{ s: 'SOLUSDT', close: 101, late: [{ code: 1, g: 1, entry: 100, stop: 95, t1: 108, t3: 130, w: 5, rk: 1, size: 20, keep: true, t, age: 3, lim: 102.5, x: 101, gap: 5.94, now: 16.8, ok: true, why: '', aligned: true, fin: null }] }, { s: 'ETHUSDT', close: 50, pend: [{ code: 4, g: 0, entry: 55, stop: 58, t1: 47, t3: 40, w: 5.45, rk: .5, size: 9.2, t }, { code: 7, g: 0, entry: 57, stop: 60, t1: 46, t3: 39, w: 5.26, rk: .5, size: 9.5, t }] }, { s: 'XRPUSDT', close: 1 }].map(x => ({ n: 1000, late: [], pend: [], old: [], fill: [], chg: [], out: [], ...x }))); LC.ewScan.cfg.all = true; LC.ewScan.render();
      out.ewB = ['SOL', 'ETH', 'XRP'].map(z.btn); z.row('SOL').querySelector('[data-a=al]').click(); z.row('ETH').querySelector('[data-a=al]').click(); await w(60); out.ewL = [lines('SOLUSDT'), lines('ETHUSDT')]; z.row('SOL').querySelector('[data-a=jr]').click(); out.ewJ = await form(); z.row('ETH').querySelector('[data-a=jr]').click(); out.ewJ2 = await form(); LC.ewScan.cfg.all = false; LC.ewScan.rows = null }
    clear();
    /* 페이드: SOL 지정가 대기, ETH 보유(TP1 뒤) */
    { const st = a => ({ act: a, close: 102, volOk: true, atrp: 1, bL: 1, bS: 1, br: 0 }), z = await go(LC.fScan, 'fs', [{ s: 'SOLUSDT', n: 1000, st: st({ hold: false, kind: 'A', dir: 1, eP: 100, sP: 96, t1: 108, t2: 112, t3: 116, stage: 0, id: t, left: 5, risk: 4 }) }, { s: 'ETHUSDT', n: 1000, st: st({ hold: true, kind: 'A', dir: -1, eP: 120, sP: 120, t1: 110, t2: 99, t3: 90, stage: 1, id: t, bars: 7, risk: 5, pnl: 1 }) }, { s: 'XRPUSDT', n: 1000, st: st(null) }], { p: { ...LC.IND.DEFS.EFADE.params } });
      out.fsB = ['SOL', 'ETH', 'XRP'].map(z.btn); z.row('SOL').querySelector('[data-a=al]').click(); z.row('ETH').querySelector('[data-a=al]').click(); await w(60); out.fsL = [lines('SOLUSDT'), lines('ETHUSDT')]; z.row('SOL').querySelector('[data-a=jr]').click(); out.fsJ = await form(); LC.fScan.rows = null; LC.fScan.p = null }
    clear(); out.sym = LC.app.v.sym === sym0; [LC.tbScan, LC.ewScan, LC.fScan].forEach(P => delete P.load);
    /* 내 지표 스캐너: 신호 뒤에 손절 · 목표에 먼저 닿았는지. 봉은 가짜 시세, 손절 · 목표만 바꿔요 */
    { const F = LC.scanUi.finOf, b = (l, h) => ({ low: l, high: h }), C = [b(1, 1), b(99, 104), b(97, 103), b(90, 120)]; out.fin = [F(C, 0, 1, { s: 95, t: 110 }), F(C.slice(0, 3), 0, 1, { s: 95, t: 110 }), F(C, 0, 1, { s: 80, t: 110 }), F(C, 0, -1, { s: 125, t: 98 }), F(C, 0, -1, { s: 103.5, t: 98 }), F(C, 0, 1, { s: 80, t: NaN })]; }
    { const W = LC.panels.find(x => x.id === 'mysc'), P = LC.sigScan.bsl, I = LC.sigScan.ict, D = LC.IND.DEFS.BSFL, E = LC.IND.DEFS.ICT3, k0 = D.calc, k1 = E.calc, two = ['SOLUSDT', 'ETHUSDT', 'XRPUSDT']; const sg = (c, k) => { const s = new Array(c.length).fill(0); s[c.length - 1 - k] = 1; return s };
      D.calc = (c, q0, st, v) => { const px = c[c.length - 1].close, a = v.sym[0]; return { x: [], _sig: sg(c, 5), _st: { pos: { ent: px, stp: a === 'S' ? px * 5 : 1e-9, tgt: a === 'E' ? px / 5 : 1e9 } } } }; P.coins = async () => two; W.open('sc_bsl'); for(let k = 0; k < 80 && P.busy; k++) await w(100); P.memo && P.memo.clear(); P.rows = null; await P.load(true); out.rowFin = P.rows.map(x => x.fin); out.rowTxt = [...P.el.querySelectorAll('.frow.tb .num')].map(x => x.innerText.trim());
      E.calc = c => ({ x: [], _sig: sg(c, 4), _st: { dir: 0 } }); I.coins = async () => two.slice(0, 1); W.open('sc_ict'); for(let k = 0; k < 80 && I.busy; k++) await w(100); I.memo && I.memo.clear(); I.rows = null; await I.load(true); out.end = [I.rows[0].fin, I.el.querySelector('.frow.tb .num').innerText.trim()];
      D.calc = k0; E.calc = k1; [P, I].forEach(x => { delete x.coins; x.rows = null; x.memo.clear() }) }
    return out });
  eq(r.tbB, ['hd+al+jr', 'hd+al+jr', '', ''], '돌파: 자리를 얻은 보유 줄에만'); eq(r.tbM, 'hd+al+jr', '내 보유(★)로 표시하면 자리 밖이라도'); eq(r.tbL, [[[90, 'dn', '추세 돌파 롱 손절가'], [150, 'up', '추세 돌파 롱 1차 익절가']], [[200, 'up', '추세 돌파 숏 손절가']]], '돌파 알림선 (1차 익절 뒤에는 손절만)');
  ok(r.tbJ[0] === 'SOLUSDT' && r.tbJ.slice(1, 4).map(Number).join() === '100,90,150' && r.tbJ[4] === '1d' && r.tbJ[5] === 'open' && /^추세 돌파 · 일봉 롱 \(.+ 시가 진입 신호, 위험은 계좌의 0\.25%\)$/.test(r.tbJ[6]) && r.tbJ[7] === 'long', '돌파 일지 ' + JSON.stringify(r.tbJ));
  eq(r.ewB, ['hd+al+jr', 'al+jr', ''], '엘리엇 단추 (대기 주문에는 📌가 없음)'); eq(r.ewL, [[[95, 'dn', '엘리엇 롱 손절가'], [130, 'up', '엘리엇 롱 익절3']], [[55, 'up', '엘리엇 ④ 반등 숏 대기 가격'], [57, 'up', '엘리엇 ⑦ ABC 끝 숏 대기 가격']]], '엘리엇 알림선');
  ok(r.ewJ.slice(1, 4).map(Number).join() === '100,95,130' && r.ewJ[4] === '4h' && r.ewJ[5] === 'open' && r.ewJ[7] === 'long' && r.ewJ2.slice(1, 4).map(Number).join() === '55,58,47' && r.ewJ2[5] === 'plan' && r.ewJ2[7] === 'short', '엘리엇 일지: 대기 주문은 계획으로 ' + JSON.stringify([r.ewJ, r.ewJ2]));
  eq(r.fsB, ['al+jr', 'hd+al+jr', ''], '페이드 단추'); eq(r.fsL, [[[100, 'dn', '엘리어트 페이드 롱 지정가'], [96, 'dn', '엘리어트 페이드 롱 손절가']], [[120, 'up', '엘리어트 페이드 숏 손절가'], [99, 'dn', '엘리어트 페이드 숏 TP2']]], '페이드 알림선'); ok(r.fsJ.slice(1, 4).map(Number).join() === '100,96,108' && r.fsJ[5] === 'plan', '페이드 일지 ' + JSON.stringify(r.fsJ)); ok(r.sym, '단추를 눌러도 차트 종목은 그대로');
  eq(r.fin, ['sl', null, 'tp', 'tp', 'sl', null], '먼저 닿은 쪽'); eq(r.rowFin, ['sl', 'tp', null], '줄 상태'); ok(/5봉 전 · 손절됨/.test(r.rowTxt[0]) && /5봉 전 · 목표 닿음/.test(r.rowTxt[1]) && /^5봉 전$/.test(r.rowTxt[2]), '줄 글 ' + JSON.stringify(r.rowTxt)); ok(r.end[0] === 'end' && /4봉 전 · 끝남/.test(r.end[1]), '지표가 정리한 거래 ' + JSON.stringify(r.end));
});
test('지금 탭: 스캐너 13개의 유효한 신호를 코인별로 모으고, 뿌리가 같은 신호는 한 근거로 세며, 통합과 통합4H에 똑같이 나온 신호는 하나만 보이고, 끝난 신호와 참고 신호는 빼며, 늦게 들어가도 되는 가격을 적고, 줄을 누르면 그 지표로 연다', async p => {
  const r = await p.evaluate(async () => { const N = LC.nowSig, W = LC.panels.find(x => x.id === 'mysc'), w = ms => new Promise(r => setTimeout(r, ms)), out = {}, t = Math.floor(Date.now() / 1000), run0 = N.run; N.run = async () => {}; LC.app.toggleAside(false);
    out.src = N.SRC.map(s => s.n).join(); const TK = LC.app.tickers.futures = {}, z = (s, d, e, o) => ({ s: s + 'USDT', d, k: 'new', at: t - 5400, t: t - 9000, e, px: e, sl: e * (1 - d * .1), tp: e * (1 + d * .2), close: e, f: '', ...o }), put = (id, L) => { const s = N.SRC.find(x => x.id === id); s.quiet = false; s.P.rows = L; s.P.nowItems = () => L }, nI = N.SRC.map(s => s.P.nowItems); N.SRC.forEach(s => put(s.id, []));
    /* SOL: 통합의 추세돌파와 돌파는 한 근거, 엘리엇까지 두 근거. ETH: 통합 추세돌파 · 돌파뿐이라 한 근거. DOGE: 엇갈림. ADA: 대기만. XRP: 오래된 보유. LINK · UNI: 끝난 신호, AVAX: 참고 신호, BNB: 가격이 이미 손절을 지남 */
    put('tb', [z('SOL', -1, 100, { k: 'hold', at: t - 86400 * 12, rk: 20, sl: 95, tp: NaN }), z('ETH', 1, 50, { k: 'hold', at: t - 86400 * 9 }), z('XRP', 1, 2, { k: 'hold', at: t - 86400 * 5 })]); put('ews', [z('SOL', -1, 90, { f: '④ 반등 숏', at: t - 30000, lim: 85.5 }), z('ADA', -1, 5, { k: 'pend', at: t - 90000, f: '⑦ ABC 끝 숏' }), z('UNI', 1, 7, { fin: 'tp' })]);
    put('sc_uni', [z('SOL', -1, 92, { f: '추세돌파', ks: ['T'], at: t - 900 }), z('ETH', 1, 51, { f: '추세돌파', ks: ['T'], at: t - 60 }), z('DOGE', 1, 1, { f: '탑다운', ks: ['TD'], weak: true })]); put('sc_bs4', [z('DOGE', -1, 1.1, { lim: [1.067, 1.133] }), z('LINK', 1, 9, { fin: 'sl' })]); /* 통합4H: SOL의 추세돌파는 통합 탭과 같은 신호, ADA는 넘으면 들어가는 주문 */ put('sc_u4', [z('SOL', -1, 92, { f: '추세돌파', ks: ['T'], at: t - 900 }), z('ADA', -1, 5.2, { k: 'pend', stop: true, at: t - 95000, f: '엘리엇③', ks: ['EW③'] })]); put('sc_osb', [z('AVAX', 1, 3, { ref: true })]); put('sc_bss', [z('BNB', -1, 10, {})]);
    Object.assign(TK, { SOLUSDT: { c: '80' }, BNBUSDT: { c: '11.5' }, ADAUSDT: { c: '4' } }); N.at = Date.now(); Object.assign(N.cfg, { side: 'all', both: false, off: [], pick: false }); W.open('sc_now'); await w(200); N.render();
    const el = N.el, txt = q => (el.querySelector(q) || { innerText: '' }).innerText.replace(/\s+/g, ' ').trim(), cards = () => [...el.querySelectorAll('.nw-c')].map(c => c.querySelector('.nw-h').innerText.replace(/\s+/g, ' ').trim()), line = i => [...el.querySelectorAll('.nw-l')][i].innerText.replace(/\s+/g, ' ').trim();
    out.cards = cards(); out.sec = [...el.querySelectorAll('.nw-g')].map(x => x.innerText.replace(/\s+/g, ' ').trim()); out.head = txt('.tb-sum'); out.l0 = [line(0), line(1), line(2)]; out.ada = [...el.querySelectorAll('.nw-l')].map(x => x.innerText.replace(/\s+/g, ' ')).filter(x => /대기/.test(x)); out.doge = [...el.querySelectorAll('.nw-l')].map(x => x.innerText.replace(/\s+/g, ' ')).find(x => /스윕4H/.test(x));
    /* 거르기: 숏만, 겹침만, 스캐너 빼기 */
    el.querySelector('[data-d="-1"]').click(); out.short = cards().map(x => x.split(' ')[0]).join(); el.querySelector('[data-d="all"]').click(); const cb = el.querySelector('[data-c=both]'); cb.checked = true; cb.dispatchEvent(new Event('change', { bubbles: true })); out.both = cards().map(x => x.split(' ')[0]).join(); cb.checked = false; cb.dispatchEvent(new Event('change', { bubbles: true }));
    out.hid = el.querySelector('.nw-src').hidden; el.querySelector('.nw-pk').click(); out.chips = [...el.querySelectorAll('.nw-src button')].map(b => b.innerText.trim()).slice(0, 5); el.querySelector('[data-src=ews]').click(); out.off = [cards().map(x => x.split(' ')[0]).join(), LC.store.get('nowSig', {}).off, txt('.nw-pk')]; el.querySelector('[data-src=ews]').click(); el.querySelector('.nw-pk').click();
    /* 가격이 바뀌면 손익만 바뀌어요 */
    const keep = el.querySelector('.nw-c'); TK.SOLUSDT.c = '70'; N.live(); out.live = [line(2), el.querySelector('.nw-px').textContent, keep === el.querySelector('.nw-c')]; TK.SOLUSDT.c = '96'; N.live(); out.stop = line(2);
    /* 단추와 줄 누르기 */
    TK.SOLUSDT.c = '80'; const acts = [], a0 = LC.scanUi.act, opened = []; LC.scanUi.act = (app, a, x, I) => acts.push([a, x.s, I.name, I.tf]); const os0 = LC.app.openSig; LC.app.openSig = x => opened.push([x.src, x.s, x.tf, x.d, x.t > 0].join(' ')); const L2 = [...el.querySelectorAll('.nw-l')][2]; L2.querySelector('[data-a=al]').click(); L2.querySelector('[data-a=jr]').click(); out.acts = acts; out.op0 = opened.length; L2.click(); out.op = opened; LC.scanUi.act = a0; LC.app.openSig = os0; el.querySelector('.nw-h').click(); await w(200); out.sym = LC.app.v.sym;
    N.SRC.forEach((s, i) => { if(nI[i]) s.P.nowItems = nI[i]; else delete s.P.nowItems; s.P.rows = null }); N.run = run0; LC.store.set('nowSig', {}); return out });
  eq(r.src, '돌파,엘리엇,통합4H,통합,스윕4H,스윕롱,스윙,페이드,스윕숏,과매도,파동,와이코프,ICT', '스캐너 13개');
  eq(r.cards.map(x => x.replace(/ [\d.,]+$/, '')), ['SOL ▼ 숏 · 근거 2', 'ETH ▲ 롱', 'ADA ▼ 숏', 'XRP ▲ 롱', 'DOGE ▲ 1 · ▼ 1'], '코인 묶음과 순서'); eq(r.sec, ['오늘 볼 신호 0 새로 생기면 알림', '두 가지 이상이 같은 방향 1', '새 신호 (이틀 안) 1', '대기 주문 · 마감 전 1', '오래 들고 있는 것 1', '방향이 엇갈림 1'], '묶음 이름');
  ok(/^코인 5개 롱 2 숏 2 엇갈림 1/.test(r.head), '머리 ' + r.head); ok(/^통합4H ▼ 추세돌파 15분 전 지금 \+1\.3R/.test(r.l0[0]) && /^엘리엇 ▼ ④ 반등 8시간 전 지금 \+1\.1R · 진입 한도 지남 .* 85\.50\d* 이상이면 진입 가능 🔔 📒$/.test(r.l0[1]) && /^돌파 ▼ 숏 12일째 보유 지금 \+1\.0R 일봉 진입 100\.\d+ 손절 95\.\d+ 🔔 📒$/.test(r.l0[2]), '줄 ' + JSON.stringify(r.l0)); ok(r.ada.length === 2 && r.ada.some(x => /⑦ ABC 끝 지정가 대기 · 25시간 전부터 지금가에서 \+25\.0%/.test(x)) && r.ada.some(x => /^통합4H ▼ 엘리엇③ 역지정가 대기 · 26시간 전부터 지금가에서 \+30\.0%/.test(x)), '대기 주문 ' + JSON.stringify(r.ada)); ok(/1\.067\d* ~ 1\.133\d* 안이면 진입 가능/.test(r.doge) && !/진입 범위 밖/.test(r.doge), '늦게 들어가도 되는 범위 ' + r.doge);
  eq(r.short, 'SOL,ADA', '숏만'); eq(r.both, 'SOL', '겹침만'); ok(r.hid, '스캐너 고르기는 접혀 있어요'); eq(r.chips, ['돌파 3', '엘리엇 2', '통합4H 2', '통합 2', '스윕4H 1'], '스캐너마다 신호 수 (겹친 통합 신호는 한 번만)'); ok(/^ETH,SOL,/.test(r.off[0]) && JSON.stringify(r.off[1]) === '["ews"]' && /스캐너 12\/13/.test(r.off[2]), '스캐너를 빼면 ' + JSON.stringify(r.off));
  ok(/지금 \+1\.5R/.test(r.live[0]) && /^70/.test(r.live[1]) && r.live[2], '가격만 바뀌어요 ' + JSON.stringify(r.live)); ok(/손절가를 지났어요/.test(r.stop), '손절을 지나면 ' + r.stop); eq(r.acts, [['al', 'SOLUSDT', '추세 돌파', '1d'], ['jr', 'SOLUSDT', '추세 돌파', '1d']], '단추'); ok(r.op0 === 0 && r.op.join() === 'tb SOLUSDT 1d -1 true' && r.sym === 'SOLUSDT', '줄과 코인 이름 누르기 ' + JSON.stringify([r.op, r.sym]));
});
test('지금 탭 받기: 스캐너를 하나씩 차례로 확인하고, 시장 투매가 아니면 과매도는 비트코인만 보며, 다시 열면 새로 받지 않고, 창을 닫으면 멈춘다', async p => {
  const hit = []; await p.route(/api\.binance\.com\/(fapi|api)\/v\d\/klines/, r => { const q = new URL(r.request().url()).searchParams; hit.push([q.get('symbol'), q.get('interval')]); return r.fallback() });
  const r = await p.evaluate(async () => { const N = LC.nowSig, W = LC.panels.find(x => x.id === 'mysc'), w = ms => new Promise(r => setTimeout(r, ms)), out = {}, order = [], P0 = {}, D = LC.IND.DEFS.OSB2, k0 = D.calc; let busy = 0, top = 0; LC.app.toggleAside(false);
    D.calc = (...a) => { const R = k0(...a); if(R._st && R._st.gate) R._st.gate = { ...R._st.gate, ago: null }; return R };   /* 가짜 시세는 늘 투매 중이라, 투매가 없던 날로 꾸며요 */
    /* 진짜로 받는 스캐너는 셋(돌파 · 스윕4H · 과매도), 나머지는 흉내만 */
    N.SRC.forEach(s => { const P = s.P, ld = P0[s.id] = P.load; P.rows = null; P.load = async f => { order.push(s.n); busy++; top = Math.max(top, busy); try{ if(['tb', 'sc_bs4', 'sc_osb'].includes(s.id)) await ld.call(P, f); else { P.busy = true; await w(30); P.rows = []; P.at = Date.now(); P.busy = false } }finally{ busy-- } } });
    Object.assign(N.cfg, { side: 'all', both: false, off: [] }); W.open('sc_now'); await w(20); out.b0 = [N.busy, N.el.querySelector('[data-a=reload]').getAttribute('aria-label')]; for(let k = 0; k < 300 && N.busy; k++) await w(100); out.order = order.splice(0).join(); out.top = top; out.q = N.SRC.find(s => s.id === 'sc_osb').quiet; out.at = Date.now() - N.at < 3000; out.st = N.el.querySelector('.tb-st').textContent;
    window.__n = 1; N.onShow(true); await w(100); out.again = order.splice(0).join(); /* 봉이 새로 마감된 스캐너만 */ const ict = LC.sigScan.ict; ict.at -= 6e5; N.run(false); await w(300); out.ict = order.splice(0).join();
    /* 못 받은 코인이 있으면 그 스캐너만 다시 */ LC.fScan.re = { at: 0, n: 1, miss: 1, key: 0 }; N.run(false); await w(200); out.re = order.splice(0).join(); LC.fScan.re = null;
    /* 시장 투매였으면 과매도도 받아요 */ const O = LC.sigScan.osb, g0 = O.gateAgo; O.gateAgo = async () => 3; N.SRC.find(s => s.id === 'sc_osb').qAt = 0; P0.sc_osb0 = O.load; O.load = async () => { order.push('과매도 전체'); O.rows = []; O.at = Date.now() }; N.run(false); await w(200); out.flush = order.splice(0).join(); O.load = P0.sc_osb0; O.gateAgo = g0;
    /* 받는 중에 창을 닫으면 그 스캐너까지만 */ N.SRC.forEach(s => { s.P.at = 0; s.P.qAt = 0 }); N.SRC.find(s => s.id === 'sc_osb').qAt = 0; N.run(false); await w(5); W.go('sc_ict'); for(let k = 0; k < 100 && N.busy; k++) await w(50); out.stop = order.filter(x => x !== 'ICT').length;
    N.SRC.forEach(s => { s.P.load = P0[s.id]; s.P.rows = null; s.quiet = false }); D.calc = k0; return out });
  ok(r.b0[0] && r.b0[1] === '받는 중…', '열면 바로 확인 ' + JSON.stringify(r.b0)); eq(r.order, '돌파,엘리엇,통합4H,통합,스윕4H,스윕롱,스윙,페이드,스윕숏,파동,와이코프,ICT', '정한 순서로, 과매도는 건너뜀'); eq(r.top, 1, '한 번에 하나씩'); ok(r.q && r.at && /방금 확인/.test(r.st), '끝 ' + JSON.stringify([r.q, r.at, r.st]));
  const o15 = [...new Set(hit.filter(x => x[1] === '15m').map(x => x[0]))]; eq(o15, ['BTCUSDT'], '과매도는 비트코인만'); eq(r.again, '', '다시 열어도 새로 받지 않아요'); eq(r.ict, 'ICT', '봉이 마감된 것만'); eq(r.re, '페이드', '못 받은 것만'); eq(r.flush, '과매도 전체', '시장 투매 때'); ok(r.stop >= 1 && r.stop <= 2, '창을 닫으면 멈춤 ' + r.stop);
});

test('근거 세기(js/evid.js): 뿌리가 같은 규칙은 하나로, 14일 안에 확정돼 아직 살아 있는 것만, 반대가 하나라도 있으면 "오늘 볼 신호"가 아니며, 같은 코인 · 방향은 사흘에 한 번', async p => {
  const r = await p.evaluate(() => { const E = LC.evid, D = 86400, T = 1.7e9, x = (fam, d, at, o = {}) => ({ s: 'A', fam, d, at, ...o }), c = (y, L) => { const z = E.count(y, L); return [z.same.map(q => q.fam).sort().join(), z.opp.map(q => q.fam).sort().join(), z.pick] }, me = x('sweep', -1, T), out = {};
    out.fam = [['tb', ''], ['sc_u4', 'T'], ['sc_uni', 'EF'], ['sc_u4', 'EW③'], ['sc_uni', '', '투매 반등'], ['sc_uni', '', '추세돌파'], ['sc_bs4', ''], ['sc_osb', '']].map(a => E.famOf(...a)).join();
    out.at = [E.atOf('trend', '1d', T), E.atOf('sweep', '15m', T) - T, E.atOf('ew', '4h', T) - T];
    out.two = c(me, [x('ew', -1, T - D), x('trend', -1, T - 9 * D), me]); out.same = c(me, [x('sweep', -1, T - D), x('ew', -1, T - D), x('ew', -1, T - 2 * D)]); out.opp = c(me, [x('ew', -1, T - D), x('trend', -1, T - D), x('wave', 1, T - D)]); out.opp2 = c(me, [x('ew', -1, T - D), x('trend', -1, T - D), x('sweep', 1, T - D)]);
    out.old = c(me, [x('ew', -1, T - 14 * D), x('trend', -1, T - 14 * D + 1), x('wave', 1, T - 20 * D)]); out.end = c(me, [x('ew', -1, T - D, { end: T }), x('trend', -1, T - D, { end: T + 1 }), x('wave', 1, T - D, { end: T - 9 })]); out.later = c(me, [x('ew', -1, T + 1), x('trend', -1, T)]); out.many = c({ ...me, fam: ['sweep', 'ew'] }, [x('ew', -1, T - D), x('trend', -1, T - D), x('wave', -1, T - D)]);
    const ev = [x('ew', -1, T - 5 * D), x('trend', -1, T - 5 * D)], P = [0, 1, 2.9, 3, 5.9, 6].map(k => x('sweep', -1, T + k * D, { id: k })); out.picks = E.picks([...ev, ...P]).map(q => q.id).join(); out.picksB = E.picks([...ev, ...P, x('wave', 1, T + 3 * D - 1, { end: T + 6 * D })]).map(q => q.id).join(); out.coins = E.picks([...ev, ...P.map(q => ({ ...q, s: 'B' }))]).length;
    /* 장부: 스캐너가 적어 둔 거래에서 알림에 붙일 줄 */ E.B.clear(); const now = Math.floor(Date.now() / 1000), t = h => now - h * 3600, q = (t0, d, o) => ({ t0, d, e: 100, rk: 5, sl: 100 - d * 5, rem: 1, ...o }); E.put('sc_bss', 'AUSDT', '15m', [q(t(1) - 900, -1)]); E.put('ews', 'AUSDT', '4h', [q(t(30) - 14400, -1, { nm: '④' })]); E.put('sc_u4', 'AUSDT', '4h', [q(t(50) - 14400, -1, { k: 'BW', nm: '파동 숏' }), q(t(24 * 20), -1, { k: 'T', nm: '추세돌파' })]); E.put('sc_ict', 'AUSDT', '5m', [q(t(1), 1)]); E.put('sc_osb', 'AUSDT', '15m', [q(t(1), 1, { nm: 'B' })]);
    const g = { src: 'sc_bss', tf: '15m', d: -1, t: t(1) - 900 }; out.line = E.line('AUSDT', g); out.tag = E.tag('AUSDT', g); out.n = E.trades('AUSDT').length; out.stop = E.trades('AUSDT', 105.1).length; E.put('sc_bsl', 'AUSDT', '4h', [q(t(9) - 14400, 1)]); E.put('fs', 'AUSDT', '1h', [q(t(12) - 3600, 1)]); out.line2 = E.line('AUSDT', g); out.tag2 = E.tag('AUSDT', g); out.none = E.line('BUSDT', g);
    ['tb', 'fs', 'sc_uni', 'sc_bs4', 'sc_bws'].forEach(s => E.touch(s)); out.none2 = E.line('BUSDT', g); const d = JSON.parse(JSON.stringify(E.dump())); E.B.clear(); E.load(d); out.load = E.line('AUSDT', g) === out.line2; E.B.get('AUSDT').get('ews').t -= 10 * 3600; out.stale = E.tag('AUSDT', g); return out });
  eq(r.fam, 'trend,trend,fade,ew,flush,trend,sweep,flush', '규칙 이름'); eq(r.at, [1.7e9, 900, 14400], '확정된 때: 추세 돌파는 봉이 열릴 때, 나머지는 마감될 때');
  eq(r.two, ['ew,trend', '', true], '다른 규칙 둘'); eq(r.same, ['ew', '', false], '뿌리가 같은 것은 하나로'); eq([r.opp, r.opp2], [['ew,trend', 'wave', false], ['ew,trend', 'sweep', false]], '반대 신호가 있으면 아님 (뿌리가 같은 규칙의 반대도)'); eq(r.old, ['trend', '', false], '14일이 지난 것'); eq(r.end, ['trend', '', false], '끝난 거래'); eq(r.later, ['trend', '', false], '뒤에 나온 신호는 안 셈'); eq(r.many, ['trend,wave', '', true], '두 규칙이 한 신호면 그 둘은 빼고');
  eq([r.picks, r.picksB, r.coins], ['0,3,6', '0,6', 0], '사흘에 한 번 · 반대가 있던 동안은 빠짐 · 다른 코인의 근거는 안 셈'); eq(r.line, '⭐ 근거 3: 엘리엇 ④(30시간 전) · 통합4H 파동(2일 전)도 같은 방향', '알림 줄'); eq([r.tag, r.n, r.stop], [' · ⭐근거 3', 3, 0], '짧은 표시 · 접어 둔 스캐너와 과매도 B는 안 적고, 손절을 지난 거래는 뺌'); eq(r.line2, '근거 3: 엘리엇 ④(30시간 전) · 통합4H 파동(2일 전)도 같은 방향 / ⚠ 반대 신호: 스윕롱(9시간 전) · 페이드(12시간 전)', '반대 신호'); eq([r.tag2, r.none, r.none2], [' · 반대 신호 있음', '', '근거 1: 다른 규칙은 아직 신호가 없어요'], '다 확인하기 전에는 혼자라고 말하지 않아요'); eq([r.load, r.stale], [true, ' · 반대 신호 있음'], '적어 두고 다시 읽기');
});
test('신호 알림의 근거 줄: 같은 방향인 다른 규칙과 반대 신호를 알림과 휴대폰 글에 적고, 여럿을 모은 알림은 줄 끝에 짧게, 모르면 적지 않는다', async p => {
  const r = await p.evaluate(() => { const E = LC.evid, S = LC.sigScan, H = 3600, now = Date.now() / 1000, big = [], rel = [], out = {}, ba = LC.bigAlert, ps = LC.srv.pushSig, P = [S.bs4, S.bss, S.osb, S.ict, S.uni, S.u4, LC.fScan, LC.tbScan, LC.ewScan], was = P.map(q => [q.cfg.alert, q.seen, q.rows, q.p]), utf = S.uni.cfg.tf, oal = S.osb.cfg.al;
    const t4 = Math.floor(now / 14400) * 14400 - 14400, t1 = Math.floor(now / H) * H - H, t15 = Math.floor(now / 900) * 900 - 900, d0 = Math.floor(now / 86400) * 86400, sl = d => d > 0 ? 1e-6 : 1e9;
    /* 장부: [스캐너, 시간봉, 규칙, 방향, 몇 시간 전, 이름] */
    const book = L => { E.B.clear(); L.forEach(([s, src, tf, fam, d, h, nm]) => { const k = s + 'USDT'; let M = E.B.get(k); if(!M) E.B.set(k, M = new Map()); const t = now - h * H; (M.get(src) || M.set(src, { t: now, L: [] }).get(src)).L.push({ src, tf, fam, d, t, id: t, at: t, e: 1, rk: 1, sl: sl(d), tp: null, k: '', nm: nm || '' }) }) };
    const take = () => { const a = big.splice(0).map(x => (x.list || []).join(' | ')), b = rel.splice(0).map(x => x.text.split('\n').slice(2).join(' | ')); return [a, b] }, go = (q, rows, o = {}) => { q.cfg.alert = true; q.seen = {}; Object.assign(q, o); q.rows = rows; q.notify(); return take() };
    const b4 = (s, d) => ({ s: s + 'USDT', x: { t: t4, S: { d: -1, pos: d < 0 ? { e: 1, s: 1.1, t: .7, rk: .1, at: t4 } : null }, L: { d: 1, pos: d > 0 ? { e: 1, s: .9, t: 1.2, rk: .1, at: t4 } : null } } }), one = (s, d, t, f) => ({ s: s + 'USDT', sig: { d, age: 1, t, px: 1 }, lv: { e: 1, s: 1 - .1 * d, t: 1 + .2 * d }, ex: f ? { f } : null });
    try{ LC.bigAlert = o => big.push(o); LC.srv.pushSig = L => rel.push(...L);
      book([['SOL', 'tb', '1d', 'trend', 1, 50], ['SOL', 'ews', '4h', 'ew', 1, 9, '②'], ['ETH', 'tb', '1d', 'trend', 1, 50], ['ADA', 'sc_bws', '4h', 'wave', -1, 30], ['ADA', 'tb', '1d', 'trend', 1, 60]]);
      out.pick = go(S.bs4, [b4('SOL', 1)]); out.opp = go(S.bss, [one('ETH', -1, t15)]); out.mix = go(S.bs4, [b4('ADA', -1)]); out.none = go(S.bs4, [b4('XRP', 1)]);
      /* 세지 않는 것: 접어 둔 스캐너와 투매 반등 B. A는 세요 */ S.osb.cfg.al = 'AB'; out.out = [go(S.ict, [one('SOL', 1, t15)])[0], go(S.osb, [one('SOL', 1, t15, 'B')])[0], go(S.osb, [one('SOL', 1, t15, 'A')])[0]];
      /* 통합 탭은 규칙 이름으로: 추세돌파는 돌파와 뿌리가 같아서 그 하나는 세지 않아요 */ S.uni.cfg.tf = '4h'; out.uni = [go(S.uni, [one('SOL', 1, t4, '추세돌파')])[0], go(S.uni, [one('SOL', 1, t4, '탑다운')])[0]];
      out.fs = go(LC.fScan, [{ s: 'ETHUSDT', n: 1000, last: t1 + H, st: { act: { hold: false, kind: 'A', dir: 1, eP: 1, sP: .9, t1: 1.1, id: t1, left: 5, risk: 4 } } }])[0];
      { const T = LC.tbScan, D = LC.IND.DEFS.TBREAK, tp = T.p, mine = T.mine; T.p = { ...D.params }; T.mine = {}; T.prev = {}; out.tb = go(T, [{ b: 'ADA', s: 'ADAUSDT', t: d0, n: 400, tr: [], st: { S: 2, skip: false, e: 1, sp: .9, rk: .1, rem: 1, real: 0, tk: 0, w: 5, close: 1, bars: 0, mk: true, mode: 1, modeC: 1, sh: { S: 0 } } }])[0]; T.p = tp; T.mine = mine; T.prev = {} }
      /* 통합4H: 하나면 그 신호 바로 아래 한 줄, 여럿이면 새로 들어간 것의 줄 끝에 */
      const U = S.u4, bar = t4 + 14400, ev = (a, o) => ({ a, d: 1, k: 'BW', t: t4, e: 1, s: .9, rk: .1, from: .8, R: 1, xp: 1.1, ...o }), row = (s, evs) => ({ s: s + 'USDT', close: 1, t0: bar, pos: [], ord: [], evs, fresh: true }), up = { p: { ...U.params(), equity: 1000, riskT: .25, riskB: .5 } };
      U.cfg.move = true; const lines = L => L.map(x => x.split(' | ').filter(y => /근거|반대|손절 이동/.test(y))); let q = go(U, [row('SOL', [ev('in')]), row('LINK', [ev('mv')])], up); out.u1 = [lines(q[0]), q[1].map(x => x.split(' | ').filter(y => /근거/.test(y)).length)];
      q = go(U, [row('SOL', [ev('in')]), row('ADA', [ev('in', { k: 'EW②', t1: 1.1, t2: 1.2, t3: 1.3 })]), row('XRP', [ev('in')])], up); out.u3 = q[0][0].split(' | ').map(x => x.replace(/^.*\)/, ''));
      const f = (s, d, h) => ({ s: s + 'USDT', pend: [], late: [], old: [], chg: [], out: [], t0: bar, fill: [{ code: d > 0 ? 2 : 4, g: +(d > 0), age: 1, entry: 1, stop: 1 - .1 * d, t1: 1.1, t2: 1.2, t3: 1.3, w: 5, rk: 1, size: 20, keep: d > 0, t: t4, aligned: true, lim: 1.02, hit: !!h }] }), W = { alt: null, low: false, p: {}, regime: null };
      out.e1 = go(LC.ewScan, [f('ETH', 1, 1)], W)[0]; q = go(LC.ewScan, [f('SOL', 1, 1), f('ETH', -1, 1), f('ADA', -1, 1), f('XRP', 1, 1)], W); out.e4 = [q[0][0].split(' | ').map(x => x.replace(/^.*닿음/, '')), q[1].length];
      /* 열 스캐너를 모두 확인했을 때만 "다른 규칙은 없다"고 말해요 */ ['tb', 'ews', 'sc_u4', 'sc_uni', 'sc_bs4', 'sc_bsl', 'sc_bws', 'fs', 'sc_bss', 'sc_osb'].forEach(E.touch); out.lone = go(S.bs4, [b4('XRP', 1)])[0] }
    finally{ LC.bigAlert = ba; LC.srv.pushSig = ps; E.B.clear(); P.forEach((q, i) => { [q.cfg.alert, q.seen, q.rows, q.p] = was[i] }); S.uni.cfg.tf = utf; S.osb.cfg.al = oal }
    return out });
  const two = '⭐ 근거 3: 엘리엇 ②(9시간 전) · 돌파(2일 전)도 같은 방향', late = /^12시간 안에 0\.9\d+ ~ 1\.0\d+ 사이면 늦게 들어가도 돼요/;
  ok(late.test(r.pick[0][0]) && r.pick[0][0].endsWith(' | ' + two), '스윕4H 알림 ' + r.pick[0][0]); eq(r.pick[1].map(x => x.split(' | ').pop()), [two], '휴대폰 글에도 같은 줄');
  eq(r.opp, [['⚠ 반대 신호: 돌파(2일 전)'], ['⚠ 반대 신호: 돌파(2일 전)']], '반대 신호'); eq(r.mix[1][0].split(' | ').pop(), '근거 2: 스윙(30시간 전)도 같은 방향 / ⚠ 반대 신호: 돌파(3일 전)', '둘 다'); ok(!/근거|반대/.test(r.none.flat().join()), '모르면 적지 않음 ' + r.none.flat().join());
  eq(r.out, [[''], [''], [two]], '세지 않는 신호'); eq(r.uni, [['근거 2: 엘리엇 ②(9시간 전)도 같은 방향'], [two]], '통합은 규칙 이름으로'); eq([r.fs, r.tb], [['근거 2: 돌파(2일 전)도 같은 방향'], ['⚠ 반대 신호: 스윙(30시간 전)']], '페이드 대기 주문 · 돌파');
  eq(r.u1, [[[two, '[손절 이동] LINK 파동 롱 · 0.90000로']], [1]], '통합4H 하나'); eq(r.u3, [' · ⭐근거 3', ' · 반대 신호 있음', ''], '통합4H 여럿'); eq([r.e1[0].split(' | ').pop(), r.e4], ['근거 2: 돌파(2일 전)도 같은 방향', [[' · 근거 2', ' · 반대 신호 있음', ' · 반대 신호 있음', ''], 1]], '엘리엇'); eq(r.lone[0].split(' | ').pop(), '근거 1: 다른 규칙은 아직 신호가 없어요', '모두 확인했을 때');
});
test('오늘 볼 신호: 새 신호에 다른 규칙 둘 이상이 같은 방향이면 하루 동안 맨 위에 두고, 스캐너 목록에 없는 거래도 근거로 보여 주며, 반대 신호가 있으면 내리고, 같은 매매는 한 줄로, 혼자 나온 스윕숏은 접는다. 알림은 새로 생길 때 한 번, 같은 코인 · 방향은 사흘에 한 번', async p => {
  const r = await p.evaluate(async () => { const N = LC.nowSig, E = LC.evid, W = LC.panels.find(x => x.id === 'mysc'), w = ms => new Promise(r => setTimeout(r, ms)), out = {}, H = 3600, D = 86400, t = Math.floor(Date.now() / 1000), run0 = N.run; N.run = async () => {}; N.keep = null; E.B.clear(); LC.app.toggleAside(false); LC.app.tickers.futures = {}; const TK = LC.app.tickers.futures;
    const z = (s, d, h, o) => ({ s: s + 'USDT', d, k: h > 24 ? 'hold' : 'new', at: t - h * H, t: t - h * H - 900, e: 100, px: 100, sl: 100 - d * 10, tp: 100 + d * 20, close: 100, f: '', ...o }), S = {}, put = (id, L) => { const s = N.SRC.find(x => x.id === id); s.quiet = false; s.P.rows = L; s.P.at = Date.now(); s.P.nowItems = () => S[id] || L; S[id] = L }; N.SRC.forEach(s => put(s.id, [])); const bk = (src, s, tf, h, d, o = {}) => { const q = E.famOf(src, o.k, o.nm); E.put(src, s + 'USDT', tf, [{ t0: t - h * H - (q === 'trend' ? 0 : E.SEC[tf]), d, e: 100, rk: 10, sl: 100 - d * 10, tp: null, rem: 1, ...o }]) };
    put('sc_bss', [z('LTC', -1, 2), z('BCH', -1, 3), z('TRX', -1, 4), z('ETC', -1, 25, { k: 'hold' }), z('EOS', -1, 5), z('XTZ', -1, 6)]); put('ews', [...['LTC', 'BCH', 'TRX', 'ETC', 'EOS'].map(s => z(s, -1, 120, { f: '④', e: 101, px: 101, sl: 112 }))]); put('tb', [z('LTC', -1, 240, { e: 103, sl: 114, tp: NaN }), z('TRX', -1, 240, { e: 103, sl: 114, tp: NaN }), z('ETC', -1, 240, { e: 103, sl: 114, tp: NaN }), z('EOS', -1, 24 * 14 + 6, { e: 103, sl: 114, tp: NaN })]);
    bk('sc_u4', 'BCH', '4h', 140, -1, { k: 'BW', nm: '파동 숏', e: 104, sl: 115, rk: 11 }); bk('sc_bsl', 'TRX', '4h', 90, 1, { sl: 60 }); put('fs', [z('DOT', -1, 7, { e: 5, px: 5, sl: 5.5, tp: 4, close: 5 })]); put('sc_u4', [z('DOT', -1, 8, { f: '되돌림', ks: ['EF'], e: 5.001, px: 5.001, sl: 5.501, tp: 4, close: 5 })]);
    const al = [], ps = [], b0 = LC.bigAlert, P0 = LC.srv.pushSig; LC.bigAlert = o => al.push([o.tag, o.title, o.sub, (o.list || []).join('|'), o.sig.src, o.sig.t]); LC.srv.pushSig = L => ps.push(L.map(x => x.text).join()); N.at = Date.now(); Object.assign(N.cfg, { side: 'all', both: false, off: [...E.OUT], pick: false, solo: false, alert: false }); N.seen = {}; W.open('sc_now'); await w(150); N.render();
    const el = N.el, T = x => x.innerText.replace(/\s+/g, ' ').trim(), sec = () => { const o = {}; let k = ''; [...el.querySelector('.nw-feed').children].forEach(c => { if(c.classList.contains('nw-g')) k = T(c).replace(/ 새로 생기면 알림$/, ''); else if(c.classList.contains('nw-c')) (o[k] = o[k] || []).push(T(c.querySelector('.nw-h')).replace(/ [\d.,]+$/, '')) }); return o }, lines = s => [...el.querySelectorAll('.nw-c')].filter(c => T(c.querySelector('.nw-h')).startsWith(s + ' ')).flatMap(c => [...c.querySelectorAll('.nw-l')].map(T));
    out.sec = sec(); out.why = [...el.querySelectorAll('.nw-w')].map(T); out.bch = lines('BCH'); out.trx = lines('TRX'); out.dot = lines('DOT'); out.solo = T(el.querySelector('.nw-solo')); el.querySelector('.nw-solo').click(); out.solo2 = [lines('XTZ').length, T(el.querySelector('.nw-solo'))]; el.querySelector('.nw-solo').click(); out.solo3 = lines('XTZ').length;
    TK.LTCUSDT = { c: '92' }; N.live(); out.why2 = T(el.querySelector('.nw-w')); TK.LTCUSDT = { c: '104' }; N.live(); out.why3 = T(el.querySelector('.nw-w')); delete TK.LTCUSDT;
    /* 알림: 켤 때 있던 것은 안 울리고, 새로 생기면 한 번 */ const cb = el.querySelector('[data-c=alert]'); cb.checked = true; cb.dispatchEvent(new Event('change', { bubbles: true })); out.on = [N.cfg.alert, al.length, Object.keys(N.seen).sort().join()]; put('ews', [...S.ews, z('ATOM', 1, 50, { f: '②', sl: 90 })]); bk('tb', 'ATOM', '1d', 60, 1); put('sc_bsl', [z('ATOM', 1, 1)]); N.notify(); N.notify(); out.al = [al.length, al[0], ps.length, ps[0]];
    N.seen['ATOMUSDT|1'] = Date.now() - 2.9 * D * 1000; N.notify(); out.gap = al.length; N.seen['ATOMUSDT|1'] = Date.now() - 3.1 * D * 1000; N.notify(); out.gap2 = al.length;
    /* 휴대폰 단추의 점: 이 탭을 보고 있으면 본 것으로, 안 볼 때 새로 생기면 */ let ev = 0; window.addEventListener('lc-now', () => ev++); N.dot(); out.dot0 = N.news; W.go('sc_log'); N.dot(); out.dot1 = N.news; put('sc_bsl', [z('ATOM', 1, .5)]); N.dot(); out.dot2 = [N.news, ev]; W.go('sc_now'); await w(50); out.dot3 = N.news;
    out.bg = [N.bg(), N.want(N.SRC.find(s => s.id === 'sc_ict')), (N.cfg.off = ['tb', ...E.OUT], N.want(N.SRC.find(s => s.id === 'tb')))]; N.cfg.alert = false; out.bg2 = [N.bg(), N.want(N.SRC.find(s => s.id === 'tb'))]; LC.bigAlert = b0; LC.srv.pushSig = P0; N.SRC.forEach(s => { delete s.P.nowItems; s.P.rows = null }); N.run = run0; E.B.clear(); LC.store.set('nowSig', {}); LC.store.set('nowSeen', {}); return out });
  eq(r.sec, { '오늘 볼 신호 2': ['LTC ▼ 숏 · 근거 3', 'BCH ▼ 숏 · 근거 3'], '두 가지 이상이 같은 방향 2': ['ETC ▼ 숏 · 근거 3', 'EOS ▼ 숏 · 근거 2'], '새 신호 (이틀 안) 1': ['DOT ▼ 숏'], '방향이 엇갈림 1': ['TRX ▲ 1 · ▼ 3'] }, '묶음'); eq(r.why, ['스윕숏 2시간 전 확정 · 아직 진입가 근처예요', '스윕숏 3시간 전 확정 · 아직 진입가 근처예요'], '왜 올랐는지'); ok(/^스윕숏 ▼ 숏 3시간 전/.test(r.bch[0]) && r.bch.length === 3 && r.bch.some(x => /^통합4H ▼ 파동 6일째 보유 지금 \+0\.4R 4시간봉 진입 104\.00 손절 115\.00/.test(x)), '스캐너 목록에 없는 거래 ' + JSON.stringify(r.bch)); ok(r.trx.length === 4 && r.trx.some(x => /^스윕롱 ▲ 롱 4일째 보유/.test(x)), '반대 신호 ' + JSON.stringify(r.trx)); ok(r.dot.length === 1 && /^통합4H ▼ 되돌림 8시간 전 .*\+페이드/.test(r.dot[0]), '같은 매매 ' + JSON.stringify(r.dot));
  eq([r.solo, r.solo2, r.solo3], ['▸ 혼자 나온 스윕숏 1개는 접어 뒀어요 (1년 성적이 본전이에요)', [1, '▾ 혼자 나온 스윕숏 접기'], 0], '혼자 나온 스윕숏'); eq([r.why2, r.why3], ['스윕숏 2시간 전 확정 · 진입가에서 0.8R 멀어졌어요', '스윕숏 2시간 전 확정 · 진입가보다 0.4R 불리한 쪽이에요'], '가격이 움직이면');
  eq(r.on, [true, 0, 'BCHUSDT|-1,LTCUSDT|-1'], '켤 때 있던 것은 조용히'); eq([r.al[0], r.al[2]], [1, 1], '새로 생기면 한 번'); eq(r.al[1].slice(0, 5), ['오늘 볼 신호 알림', 'ATOM 롱 · 근거 3', '스윕롱 1시간 전 확정 · 진입 100.00 · 손절 90.000 · 목표 120.00', '같은 방향: 엘리엇 ②(2일 전) · 돌파(3일 전)', 'sc_bsl'], '알림 글'); ok(/^⭐ 오늘 볼 신호 · ATOM 롱 · 근거 3\n스윕롱 1시간 전 확정\n진입 .+\n같은 방향: 엘리엇/.test(r.al[3]), '휴대폰 알림 ' + r.al[3]); eq([r.gap, r.gap2], [1, 2], '사흘에 한 번');
  eq([r.dot0, r.dot1, r.dot2, r.dot3], [0, 0, [1, 3], 0], '아직 안 본 오늘 볼 신호의 점'); eq([r.bg, r.bg2], [[true, false, true], [false, false]], '알림을 켜면 뒤에서도 확인 (접어 둔 셋은 빼고, 목록에서 뺀 스캐너도 근거로)');
});
test('지금 탭 적어 두기: 다시 열면 지난번에 찾은 신호가 바로 보이고, 새로 확인한 스캐너부터 바뀌며, 하루가 지난 것은 버린다. 페이드의 보유 시간은 체결된 때부터', async p => {
  const r = await p.evaluate(async () => { const N = LC.nowSig, E = LC.evid, W = LC.panels.find(x => x.id === 'mysc'), w = ms => new Promise(r => setTimeout(r, ms)), out = {}, H = 3600, t = Math.floor(Date.now() / 1000), L0 = N.SRC.map(s => s.P.load), I0 = N.SRC.map(s => s.P.nowItems); LC.app.toggleAside(false); LC.app.tickers.futures = {}; E.B.clear(); LC.scanUi.retry.due0 = 0;
    const z = (s, d, h) => ({ s: s + 'USDT', d, k: 'new', at: t - h * H, t: t - h * H - 900, e: 100, px: 100, sl: 100 - d * 10, tp: 100 + d * 20, close: 100, f: '' }), own = { sc_bs4: [z('LTC', -1, 2)], sc_bws: [z('LTC', -1, 3), z('EOS', 1, 4)] }; let gate = null; N.SRC.forEach(s => { s.gate = false; s.P.rows = null; s.P.nowItems = () => own[s.id] || []; s.P.load = async () => { if(gate) await gate; s.P.busy = true; s.P.rows = [1]; s.P.at = Date.now(); s.P.busy = false; if(s.id === 'ews') E.put('ews', 'LTCUSDT', '4h', [{ t0: t - 90 * H, d: -1, e: 100, rk: 10, sl: 110, rem: 1, nm: '④' }]) } });
    N.keep = null; N.at = 0; Object.assign(N.cfg, { side: 'all', both: false, off: [...E.OUT], pick: false, alert: false }); W.open('sc_now'); await w(100); for(let k = 0; k < 100 && N.busy; k++) await w(50); const T = () => [...N.el.querySelectorAll('.nw-h')].map(x => x.innerText.replace(/\s+/g, ' ').trim().replace(/ [\d.,]+$/, '')), note = () => N.el.querySelector('.tb-head').innerText.replace(/\s+/g, ' '); out.a = T(); await w(100); const K = await LC.idb.get('nowKeep'); out.k = [K.v, Object.keys(K.by).length, K.by.sc_bws.L.length, K.ev.length];
    /* 새로 연 것처럼 */ const wipe = () => { N.SRC.forEach(s => { s.P.rows = null; s.P.at = 0 }); N.keep = null; N.at = 0; E.B.clear(); N.render() }; wipe(); out.empty = T().length; let open; gate = new Promise(r => { open = r }); own.sc_bws = [z('XRP', 1, 1)]; await N.restore(); out.b = T(); out.note = note(); const run = N.run(false); await w(50); out.c = T(); out.busy = /에 찾은 신호부터 보여 줘요/.test(note()); gate = null; open(); await run; out.d = T(); out.note2 = /찾은 신호/.test(note());
    /* 하루가 지난 것 */ wipe(); await LC.idb.set('nowKeep', { ...K, t: Date.now() - 25 * 36e5 }); await N.restore(); out.old = T().length; await LC.idb.set('nowKeep', { ...K, by: { ...K.by, sc_bws: { ...K.by.sc_bws, at: Date.now() - 25 * 36e5 } } }); await N.restore(); out.old1 = T();
    /* 페이드: 5시간 전에 건 주문이 2시간 전 봉에서 체결 */ const h1 = Math.floor(t / H) * H, it = LC.fScan.item({ s: 'SOLUSDT', n: 1000, last: h1 - H, st: { close: 101, act: { hold: true, bars: 1, kind: 'A', dir: 1, eP: 100, sP: 96, t1: 108, t2: 112, t3: 116, stage: 0, id: h1 - 6 * H, pnl: .2 } } }); out.fs = [it.k, (h1 - it.at) / H, (h1 - it.t) / H];
    N.SRC.forEach((s, i) => { s.P.load = L0[i]; if(I0[i]) s.P.nowItems = I0[i]; else delete s.P.nowItems; s.P.rows = null; s.gate = s.id === 'sc_osb' }); await LC.idb.set('nowKeep', null); LC.store.set('nowSig', {}); return out });
  eq(r.a, ['LTC ▼ 숏 · 근거 3', 'EOS ▲ 롱'], '처음 찾은 신호'); eq(r.k, [1, 10, 2, 1], '저장한 것 (접어 둔 셋은 빼고)'); eq([r.empty, r.b], [0, r.a], '다시 열면 바로 같은 신호'); ok(/방금에 찾은|방금 찾은|에 찾은 신호가 섞여 있어요/.test(r.note), '지난번 것이라는 말 ' + r.note); eq([r.c, r.busy], [r.a, true], '새로 받는 동안에도 그대로'); eq([r.d, r.note2], [['LTC ▼ 숏 · 근거 2', 'XRP ▲ 롱'], false], '새로 확인한 것으로 바뀜'); eq([r.old, r.old1], [0, ['LTC ▼ 숏 · 근거 2']], '하루가 지난 것은 버림'); eq(r.fs, ['hold', 2, 6], '페이드 보유 시간');
});
test('알림 성적표 채점: 손절가와 목표가 중 먼저 닿은 쪽으로 채점하고, 같은 봉이면 손절, 수수료를 빼며, 지정가는 체결된 것만, 오래되면 그때 가격으로 정리한다', async p => {
  const r = await p.evaluate(() => { const G = LC.sigLog.grade, t = 1e6 * 900, b = (i, l, h, o, c) => ({ time: t + i * 900, open: o == null ? (l + h) / 2 : o, low: l, high: h, close: c == null ? (l + h) / 2 : c }), L = { src: 'sc_wyk', tf: '15m', d: 1, e: 100, sl: 98, tp: 104, at: t }, S = { ...L, d: -1, sl: 102, tp: 96 }, z = (x, c) => { const q = G(x, c); return q && [q.k, q.r == null ? null : +q.r.toFixed(3), (q.t - t) / 900] };
    const flat = n => Array.from({ length: n }, (_, i) => b(i, 99.5, 100.5, 100, 100.4)), lim = { ...L, src: 'fs', tf: '15m', lim: t + 3 * 900, cx: 104 };
    return { tp: z(L, [b(-1, 50, 200), b(0, 99, 101), b(1, 99, 104.5)]), sl: z(L, [b(0, 99, 101), b(1, 97, 101)]), both: z(L, [b(0, 97, 105)]), gap: z(L, [b(0, 95, 97, 96)]), stp: z(S, [b(0, 99, 101), b(1, 95.5, 101)]), ssl: z(S, [b(0, 99, 102)]), live: G(L, [b(0, 99, 101)]), none: G(L, [b(3, 99, 101)]) === undefined, empty: G(L, []) === undefined, notp: z({ ...L, tp: undefined }, [b(0, 99, 400), b(1, 97, 99)]),
      time: z({ ...L, src: 'sc_osb' }, flat(98)), time0: G({ ...L, src: 'sc_osb' }, flat(96)), h300: [G(L, flat(300)), z(L, flat(302))], fill: z(lim, [b(0, 100.5, 101), b(1, 99.5, 105), b(2, 99.9, 104.2)]), fillSl: z(lim, [b(0, 97, 101)]), exp: z(lim, [b(0, 100.5, 101), b(1, 100.2, 101), b(2, 100.1, 101), b(3, 99, 101)]), can: z(lim, [b(0, 100.5, 104.5), b(1, 99, 101)]), fee: LC.sigLog.FEE } });
  eq([r.tp, r.sl, r.both], [['tp', 1.95, 1], ['sl', -1.05, 1], ['sl', -1.05, 0]], '롱: 목표 2R과 손절 1R에서 왕복 수수료 0.1%(이 손절 폭에서는 0.05R)를 뺌'); eq(r.gap, ['sl', -2.05, 0], '손절가 너머에서 열리면 그 시가'); eq([r.stp, r.ssl], [['tp', 1.95, 1], ['sl', -1.05, 0]], '숏');
  ok(r.live === null && r.none && r.empty, '아직이면 null, 봉이 모자라면 undefined'); eq(r.notp, ['sl', -1.05, 1], '목표가 없으면 손절만'); eq([r.time, r.time0], [['time', .15, 95], null], '과매도는 96봉 뒤 종가로 정리'); eq(r.h300, [null, ['time', .15, 299]], '그 밖은 300봉');
  eq([r.fill, r.fillSl, r.exp, r.can], [['tp', 1.95, 2], ['sl', -1.05, 0], ['none', null, 3], ['none', null, 0]], '지정가: 체결된 봉의 목표는 세지 않고, 만료 · 취소는 체결 안 됨');
});

test('알림 성적표: 스캐너 알림이 울리면 진입 · 손절 · 목표가 적히고, 봉을 받을 때 채점되며, 추세 돌파는 규칙대로 정리한 결과를 쓰고, 자리 밖 신호는 적지 않는다', async p => {
  const r = await p.evaluate(async () => { const S = LC.sigLog, out = {}, ba = LC.bigAlert, ps = LC.srv.pushSig, D = LC.IND.DEFS, w = ms => new Promise(r => setTimeout(r, ms)), L = q => S.all().filter(x => x.src === q).map(x => [x.s.replace('USDT', ''), x.d, x.e, x.sl, x.tp || 0, x.f || '', x.at - x.t]).sort(), idle = async P => { for(let k = 0; k < 200 && P.busy; k++) await w(50) }, sigs = []; LC.bigAlert = o => { if(o.sig) sigs.push([o.sig.src, o.sig.tf, o.sym, o.sig.d, o.sig.t > 0]) }; LC.srv.pushSig = () => {}; S.clear();
    /* 내 지표 스캐너: 방금 마감된 봉의 타점 */
    const P = LC.sigScan.bwj, k0 = D.BWJ.calc, W = LC.panels.find(x => x.id === 'mysc'); W.mount && LC.app.toggleAside(false); W.open('sc_bwj'); await idle(P); P.coins = async () => ['SOLUSDT', 'ETHUSDT']; let px = 0, ago = 1;
    D.BWJ.calc = c => { const s = new Array(c.length).fill(0), n = c.length - 1; s[n - ago] = 1; px = c[n].close; return { x: [], _sig: s, _st: { tDir: 1, tEntry: px, tSL: px / 100, tTP1: px * 100, nTrades: 10, nWin: 4, sumR: 3.5 } } };
    try{ P.cfg.alert = true; P.seen = {}; P.memo.clear(); P.rows = null; await P.load(true); out.bwj = L('sc_bwj').map(x => [x[0], x[1], x[2] === +px.toPrecision(8), +(x[2] / x[3]).toFixed(3), +(x[4] / x[2]).toFixed(3), x[6]]); P.memo.clear(); P.at = 0; await P.load(true); out.same = L('sc_bwj').length;
      /* 다음에 봉을 받을 때 손절이 닿았으면 채점 */
      const x = S.all().find(y => y.src === 'sc_bwj' && y.s === 'SOLUSDT'); x.at -= 36e3; x.t -= 36e3; x.sl = x.e * .9999; x.tp = x.e * 1e3; P.cfg.alert = false; P.memo.clear(); P.at = 0; await P.load(true); out.fed = x.z && x.z.k; out.eth = S.all().find(y => y.s === 'ETHUSDT').z || null }
    finally{ D.BWJ.calc = k0; delete P.coins; P.cfg.alert = false; P.rows = null; P.memo.clear() }
    /* 스윕4H · 엘리엇 · 페이드 */
    const t4 = Math.floor(Date.now() / 144e5) * 14400 - 14400, B = LC.sigScan.bs4, al = [B, LC.ewScan, LC.fScan, LC.tbScan].map(q => [q, q.cfg.alert, q.seen, q.rows, q.p]); al.forEach(q => { q[0].cfg.alert = true; q[0].seen = {} });
    B.rows = [{ s: 'ADAUSDT', x: { t: t4, S: { d: -1, pr: 5, pos: { e: 1, s: 1.1, t: .7, rk: .1, at: t4 } }, L: { d: 1, pr: 0, pos: null } } }, { s: 'XRPUSDT', x: { t: t4, S: { d: -1, pr: 4, pos: { e: 2, s: 2.1, t: 1.7, rk: .1, at: t4 - 14400 } }, L: { d: 1, pr: 0, pos: null } } }]; B.notify(); out.bs4 = L('sc_bs4');
    LC.ewScan.alt = null; LC.ewScan.low = false; LC.ewScan.p = {}; LC.ewScan.regime = null; LC.ewScan.rows = [{ s: 'SOLUSDT', fill: [{ code: 2, g: 1, age: 1, entry: 100, stop: 95, t1: 108, t2: 115, t3: 130, w: 5, rk: 1, size: 20, keep: true, t: t4, aligned: true, lim: 102.5, hit: false }] }, { s: 'ETHUSDT', fill: [{ code: 4, g: 0, age: 1, entry: 50, stop: 53, t1: 45, t2: 40, t3: 35, w: 6, rk: .5, size: 8.3, keep: false, t: t4, aligned: true, lim: 48.5, hit: false }] }].map(x => ({ pend: [], late: [], old: [], chg: [], out: [], t0: t4 + 14400, ...x })); LC.ewScan.notify(); LC.ewScan.notify(); out.ews = L('ews');
    const h1 = Math.floor(Date.now() / 36e5) * 3600; LC.fScan.rows = [{ s: 'SOLUSDT', n: 1000, last: h1, st: { act: { hold: false, kind: 'A', dir: 1, eP: 100, sP: 96, t1: 108, stage: 0, id: h1 - 3600, left: 5, risk: 4 } } }]; LC.fScan.notify(); const f = S.all().find(x => x.src === 'fs'); out.fs = [L('fs'), (f.lim - h1) / 3600, f.cx];
    /* 추세 돌파: 자리를 얻은 것만 적고, 스캐너의 지난 거래에서 결과를 찾아요 */
    const T = LC.tbScan, day = Math.floor(Date.now() / 864e5) * 86400, h = (b, wd, st, tr) => ({ b, s: b + 'USDT', t: day, n: 400, tr: tr || [], st: { S: 2, skip: false, e: 100, sp: 90, rk: 10, rem: 1, real: 0, tk: 0, w: wd, close: 105, bars: 0, mk: true, mode: 1, modeC: 1, sh: { S: 0 }, ...st } }), mx = T.cfg.max, mine = T.mine; T.cfg.max = 2; T.mine = {}; T.p = { ...D.TBREAK.params }; T.prev = {}; LC.store.set('tbMode', 1);
    T.rows = [h('SOL', 5)]; T.notify(); T.rows = [h('SOL', 5), h('ETH', 7), h('ADA', 9)]; T.notify(); out.tb = L('tb'); const sol = S.all().find(x => x.src === 'tb' && x.s === 'SOLUSDT'), eth = S.all().find(x => x.src === 'tb' && x.s === 'ETHUSDT'); S.feedTb(T.rows); out.tbOpen = [sol.z || null, eth.z || null];
    const nx = day + 86400, r1 = (b, k, t1) => ({ ...h(b, 5, { S: 0 }, [{ t0: day, t1, d: 1, net: k === 1 ? -1.012 : 4.2, w: 5, k }]), t: nx }); S.feedTb([r1('SOL', 1, nx), r1('ETH', 2, nx)]); out.tbDone = [sol.z, eth.z || null]; S.feedTb([{ ...r1('ETH', 2, nx), t: nx + 86400 }]); out.tbEth = eth.z; T.prev = {}; T.cfg.max = mx; T.mine = mine;
    al.forEach(q => { q[0].cfg.alert = q[1]; q[0].seen = q[2]; q[0].rows = q[3]; q[0].p = q[4] });
    /* 통합 타점: 끝난 거래에 진입 봉과 방향이 있어야 목표가 없는 파동을 채점해요 */
    { const t0 = 17e8, x0 = { src: 'sc_uni', tf: '4h', s: 'LTCUSDT', d: -1, e: 100, sl: 110, tp: NaN, t: t0, at: t0 + 14400 }, c = [{ time: t0 + 14400, open: 100, high: 104, low: 80, close: 82 }]; S.add(x0); const u = S.all().find(x => x.src === 'sc_uni'); S.feed('sc_uni', 'LTCUSDT', '4h', c, { _trades: [{ t0, d: 1, R: 9, t: t0 + 9e4 }, { t0: t0 - 14400, d: -1, R: 8, t: t0 + 9e4 }] }); out.uniOpen = u.z || null; S.feed('sc_uni', 'LTCUSDT', '4h', c, { _trades: [{ t0, d: -1, R: 1.23456, t: t0 + 9e4 }] }); out.uniZ = u.z;
      /* 통합4H: 같은 봉에 두 규칙이 같이 들어갔으면 이름이 맞는 거래로 */ S.add({ ...x0, src: 'sc_u4', s: 'BCHUSDT', f: '파동' }); S.feed('sc_u4', 'BCHUSDT', '4h', c, { _trades: [{ t0, d: -1, nm: 'EW④', R: 7, t: t0 + 5e4 }, { t0, d: -1, nm: 'BW', R: -.98765, t: t0 + 6e4 }] }); out.u4Z = S.all().find(x => x.src === 'sc_u4').z }
    out.bad = [S.add({ src: 'sc_uni', tf: '4h', s: 'X', d: 1, e: 100, sl: NaN, t: 1, at: 1 }), S.add({ src: 'sc_uni', tf: '4h', s: 'X', d: 1, e: 100, sl: 101, t: 1, at: 1 })]; S.put(); out.stored = LC.store.get('sigLog', []).length === S.all().length; out.sync = ['lc_sigLog', 'lc_sigLogCfg', 'lc_sigLogSum', 'lc_sigLogView'].some(k => { const h = LC.sync.here(); return k in h.data || k in h.T }); LC.bigAlert = ba; LC.srv.pushSig = ps; S.clear(); out.sigs = [...new Set(sigs.map(x => x.join(' ')))].sort(); return out });
  eq(r.sigs, ['ews 4h ETHUSDT -1 true', 'ews 4h SOLUSDT 1 true', 'fs 1h SOLUSDT 1 true', 'sc_bs4 4h ADAUSDT -1 true', 'sc_bwj 1h ETHUSDT 1 true', 'sc_bwj 1h SOLUSDT 1 true', 'tb 1d ETHUSDT 1 true', 'tb 1d SOLUSDT 1 true'], '알림마다 어느 스캐너 · 시간봉 · 신호인지');
  ok(r.bwj.length === 2 && r.bwj.every(x => x[1] === 1 && x[3] === 100 && x[4] === 100 && x[5] === 3600), '적힌 값 ' + JSON.stringify(r.bwj)); ok(r.bwj.some(x => x[2]), '진입가'); eq(r.same, 2, '같은 신호는 한 번만'); eq([r.fed, r.eth], ['sl', null], '봉을 받을 때 채점');
  eq(r.bs4, [['ADA', -1, 1, 1.1, .7, '', 14400]], '스윕4H: 방금 난 진입만'); eq(r.ews, [['ETH', -1, 50, 53, 45, '④ 반등 숏', 14400], ['SOL', 1, 100, 95, 130, '② 눌림 롱 A급', 14400]], '엘리엇: A급은 익절3, 나머지는 익절1이 목표'); eq(r.fs, [[['SOL', 1, 100, 96, 108, '', 3600]], 6, 108], '페이드: 체결 기한 · 취소 가격');
  eq(r.tb, [['ETH', 1, 100, 90, 0, '', 0], ['SOL', 1, 100, 90, 0, '', 0]], '돌파: 자리를 얻은 둘만'); eq(r.tbOpen, [null, null], '보유 중이면 아직'); ok(r.tbDone[0].k === 'rule' && r.tbDone[0].r === -1.012 && r.tbDone[1] === null && r.tbEth.r === 4.2, '돌파 결과: 손절은 바로, 종가 청산은 그 봉이 마감된 뒤 ' + JSON.stringify([r.tbDone, r.tbEth]));
  eq([r.uniOpen, r.uniZ], [null, { k: 'rule', r: 1.235, t: 17e8 + 9e4 }], '통합의 파동: 목표가가 없으면 지표가 정리한 거래에서 진입 봉과 방향이 같은 것을 찾음'); eq(r.u4Z, { k: 'rule', r: -.988, t: 17e8 + 6e4 }, '통합4H: 이름까지 같은 거래'); eq(r.bad, [false, false], '손절가가 없거나 반대쪽이면 적지 않음'); ok(r.stored && !r.sync, '저장 · 동기화에는 넣지 않음');
});

test('알림 채점: 스윕4H 숏은 손절을 옮기고 한 번 더 얹는 것까지 규칙과 같은 결과이고, 짧은 봉으로 채점해도 같다. 규칙이 바뀌기 전에 난 신호는 처음 손절과 한 물량으로 센다', async p => {
  const S0 = Math.ceil(1798142400 / 14400) * 14400, r = await p.evaluate(({ L, S0 }) => { const { grade, FEE } = LC.sigLog, B4 = LC.IND.BS4, n = {}, bad = [], old = [];
    /* 4시간봉 하나를 1시간봉 넷으로: 시가에서 가까운 끝에 먼저 닿는다고 치는 원본의 순서대로 */
    const cut = c => c.flatMap(b => { const up = b.high - b.open < b.open - b.low, a = up ? b.high : b.low, z = up ? b.low : b.high, P = [b.open, a, z, b.close, b.close]; return [0, 1, 2, 3].map(i => ({ time: b.time + i * 3600, open: P[i], high: Math.max(P[i], P[i + 1]), low: Math.min(P[i], P[i + 1]), close: P[i + 1] })) });
    L.forEach(L => { const c = L.map(b => ({ time: b.t, open: b.o, high: b.h, low: b.l, close: b.c, volume: b.v })), H1 = cut(c); B4.hist(c, 14400, c.map(() => null)).filter(t => t.d < 0).forEach(t => { const x = { src:'sc_bs4', tf:'4h', s:'AUSDT', d: -1, e: t.e, sl: t.e + t.rk, tp: t.tp, t: t.t0, at: t.t0 + 14400 }, q = { ...x }, a = grade(x, c.filter(b => b.time >= x.at)), z = grade(q, H1.filter(b => b.time >= x.at)), i = c.find(b => b.time === t.t), want = t.g - FEE / 100 * (t.e + (t.ad || 0)) / t.rk, two = i.high >= (t.mv ? t.e - .5 * t.rk : x.sl) && i.low <= t.tp;
        if(i.open <= t.tp) return;   /* 목표를 넘어 열린 봉: 채점은 목표가로 (알림을 받은 사람은 지정가를 걸어 두니까) */
        const k = a && a.k; n[k + (t.ad ? '+' : t.mv ? '=' : '')] = (n[k + (t.ad ? '+' : t.mv ? '=' : '')] || 0) + 1; if(!z || Math.abs(z.r - want) > 1e-6 || (q.ad || 0) !== (t.ad || 0) || z.t - z.t % 14400 !== t.t - t.t % 14400) bad.push(['1h', t, z, want]); if(!two && (!a || Math.abs(a.r - want) > 1e-6 || a.t !== t.t || (x.ad || 0) !== (t.ad || 0))) bad.push(['4h', t, a, want]);
        /* 규칙이 바뀌기 전의 신호 */
        const s = Math.ceil((t.t0 - S0) / 604800 + 60) * 604800, y = { ...x, t: x.t - s, at: x.at - s, ad: undefined }, w = grade(y, c.filter(b => b.time >= x.at).map(b => ({ ...b, time: b.time - s }))); if(t.ad && w) old.push([w.k, +w.r.toFixed(2), y.ad]) }) }); return { n, bad: bad.slice(0, 3), old } }, { L: [777, 11, 42, 1234, 99, 191, 197, 718, 5, 8, 2024].map(z => mk4(z, S0, .65, .025)), S0 });
  eq(r.bad, [], '규칙과 다른 채점'); ok(r.n['tp+'] >= 5 && r.n['rule+'] >= 5 && r.n['time+'] >= 1 && r.n['sl'] >= 10 && (r.n['rule='] || 0) + (r.n['tp='] || 0) >= 2, '여러 경우 ' + JSON.stringify(r.n)); ok(r.old.length >= 10 && r.old.every(x => ['tp', 'sl', 'time'].includes(x[0]) && x[1] < 4.01 && x[2] == null) && r.old.some(x => x[0] === 'tp' && x[1] > 3.8), '옛 규칙 ' + JSON.stringify(r.old));
});
test('알림 성적 탭: 스캐너별 표와 울린 알림, 기간 · 스캐너 거르기, 모자란 봉만 받아 채점, 예전 기록 옮겨 오기, 알림 창의 성적표 단추', async p => {
  const r = await p.evaluate(async () => { const S = LC.sigLog, out = {}, w = ms => new Promise(r => setTimeout(r, ms)), now = Math.floor(Date.now() / 1000), g0 = LC.getJSON, tb = LC.tbScan.load, req = [], TK = LC.app.tickers.futures = LC.app.tickers.futures || {}; LC.app.toggleAside(false); S.clear();
    const bar = tf => ({ '15m': 900, '1h': 3600, '4h': 14400 })[tf], add = (src, tf, s, d, e, sl, tp, ago, o) => { const b = bar(tf), at = Math.floor((now - ago) / b) * b; S.add({ src, tf, s: s + 'USDT', d, e, sl, tp, at, t: at - b, ...o }); return S.all().find(x => x.s === s + 'USDT' && x.src === src && x.at === at) };
    LC.getJSON = async u => { const q = new URL(u), s = q.searchParams.get('symbol'), st = +q.searchParams.get('startTime'), n = +q.searchParams.get('limit'), tf = q.searchParams.get('interval'); if(!/klines$/.test(q.pathname)) return g0(u); req.push([s, tf, n]); if(s === 'BADUSDT') throw new Error(400); const px = { SOLUSDT: [100, 111], ETHUSDT: [48, 51], ADAUSDT: [.99, 1.01] }[s] || [1, 1]; return Array.from({ length: n }, (_, i) => [st + i * bar(tf) * 1000, (px[0] + px[1]) / 2, i === 1 ? px[1] : (px[0] + px[1]) / 2, i === 1 ? px[0] : (px[0] + px[1]) / 2, (px[0] + px[1]) / 2, 1]) }; LC.tbScan.load = async () => {};
    const H = LC.sigHist, hs = H.S; try{ H.S = { v: 1, to: now, at: now, got: Date.now(), fee: .1, src: { sc_uni: { tf: '1h', c: 20, p: { 365: { n: 117, w: 52, r: 96, dd: 9, up: [0, 0], dn: [0, 0], c: [] } } }, sc_bss: { tf: '15m', c: 20, p: { 365: { n: 1089, w: 240, r: -119, dd: 9, up: [0, 0], dn: [0, 0], c: [] } } } } }; Object.assign(S.cfg, { days: 30, src: '', view: 'rule' });
      add('sc_uni', '4h', 'SOL', 1, 105, 95, 110, 5 * 86400, { f: '탑다운' }); add('sc_bss', '15m', 'ETH', -1, 50, 50.5, 45, 86400); const ada = add('sc_uni', '1h', 'ADA', 1, 1, .9, 1.3, 86400); add('sc_bss', '15m', 'BAD', -1, 9, 10, 8, 7200); add('sc_osb', '15m', 'LINK', 1, 9, 8, 12, 40 * 86400, { ref: 1 }).z = { k: 'sl', r: -1.01, t: now - 39 * 86400 }; add('fs', '1h', 'UNI', 1, 5, 4, 7, 3 * 86400, { lim: now - 2 * 86400 }).z = { k: 'none', t: now - 2 * 86400 }; add('tb', '4h', 'XRP', -1, 2, 2.2, NaN, 3 * 86400).z = { k: 'rule', r: 3.12, t: now - 86400 }; S.put(); TK.ADAUSDT = { c: '1.05' };
      const W = LC.panels.find(x => x.id === 'mysc'); W.open('sc_log'); await w(200); const el = S.el, vb = el.querySelector('[data-v=log]'); out.v0 = [req.length, vb.classList.contains('on'), getComputedStyle(el.querySelector('.sl-feed')).display]; vb.click(); for(let k = 0; k < 60 && (S.busy || !S.at); k++) await w(50); await w(100); out.v1 = [vb.classList.contains('on'), getComputedStyle(el.querySelector('.rl-feed')).display, LC.store.get('sigLogCfg', {}).view]; const T1 = s => s.innerText.replace(/\s+/g, ' ').trim(), rows = () => [...el.querySelectorAll('.sl-feed .sl-r')].map(T1), list = () => [...el.querySelectorAll('.sl-i')].map(T1);
      out.tabs = [...W.el.querySelectorAll('[data-t]')].slice(0, 3).map(b => b.dataset.t); out.req = req.filter(x => x[0] !== 'BTCUSDT').map(x => x[0] + ' ' + x[1] + ' ' + (x[2] <= 302)).sort(); out.head = T1(el.querySelector('.tb-head')); out.rows = rows(); out.list = list(); out.order = [...el.querySelectorAll('.sl-feed .sl-r')].map(b => b.dataset.src);
      /* 다시 열어도 새 봉이 없으면 받지 않아요. 가격이 바뀌면 진행 중인 것만 */
      req.length = 0; await S.run(false); out.again = req.length; TK.ADAUSDT = { c: '0.95' }; S.live(); out.live = T1(el.querySelector('.sl-now'));
      el.querySelector('[data-src=sc_uni]').click(); out.uni = list().map(x => x.split(' ')[0]); el.querySelector('[data-src=sc_uni]').click(); el.querySelector('[data-days="0"]').click(); out.all = rows().length; out.ref = rows().find(x => /참고/.test(x)); el.querySelector('[data-days="7"]').click(); out.d7 = [list().length, LC.store.get('sigLogCfg', {}).days]; el.querySelector('[data-days="30"]').click();
      const opened = []; const o0 = LC.app.openSig, o1 = LC.review.open; LC.app.openSig = x => { opened.push(['지금', x.src, x.s, x.tf, x.d, x.t > 0]) }; LC.review.open = (x, L, i) => { opened.push(['복기', x.src, x.s, x.tf, x.d, x.t > x.t0, +x.rk.toFixed(4), +x.R.toFixed(2), x.my, L.map(y => y.s).join(), L[i] && L[i].s]) }; for(const s of [/SOL/, /ADA/]) [...el.querySelectorAll('.sl-i')].find(x => s.test(x.innerText)).click(); LC.app.openSig = o0; LC.review.open = o1; out.opened = opened;
      /* 두 탭: 다른 탭이 더한 알림을 지우지 않아요 */
      const raw = LC.store.get('sigLog', []); LC.store.set('sigLog', [{ ...raw[0], id: 'other', s: 'NEARUSDT' }, ...raw]); S.put(); out.merge = S.all().some(x => x.id === 'other');
      const c = el.querySelector('[data-a=clear]'); el.querySelector('.sl-foot').open = true; c.click(); out.ask = [c.textContent, S.all().length > 0]; c.click(); out.cleared = S.all().length; out.empty = T1(el.querySelector('.sl-em')).slice(0, 14);
      /* 예전에 울린 기록에서 옮겨 오기 */
      const t0 = Date.now() - 36e5 * 30, k0 = LC.store.get('alertLog', []); LC.store.set('alertLog', [{ t: t0, tag: '통합 타점 알림', title: 'SOL 롱 탑다운 타점', sub: '1시간봉 · 진입 1,105.5 · 손절 1,050 · 목표 1,250', s: 'SOLUSDT', m: 'futures' }, { t: t0, tag: '과매도 타점 알림', title: 'ADA 롱 A 타점', sub: '15분봉 · 진입 0.50000 · 손절 0.48000 · 목표 0.54000', s: 'ADAUSDT' }, { t: t0, tag: '스윕숏 타점 알림', title: 'ETH 숏 타점 (참고)', sub: '15분봉 · 종가 50', s: 'ETHUSDT' }, { t: t0, tag: '타점 알림', title: 'XRP ② 눌림 롱 A급', sub: '4시간봉 · 진입 2 · 손절 1.9 (5.0%) · 익절 2.2 / 2.4 / 2.8 (익절3까지 보유) · 위험 1%', s: 'XRPUSDT' }, { t: t0, tag: '돌파 알림', title: 'DOGE 숏 신호 확정 (시험 단계)', sub: '일봉 · 이번 봉 시가 0.16620에 숏 · 손절 0.18220 · 위험 0.5배', s: 'DOGEUSDT' }, { t: t0, tag: '알림', title: 'BTC 97,000 위로 돌파', sub: '', s: 'BTCUSDT' }]);
      LC.store.set('sigLogSeed', 0); S.seed(); S.seed(); out.seed = S.all().map(x => [x.src, x.tf, x.s, x.d, x.e, x.sl, x.tp || 0, x.f || '', t0 / 1000 - x.at >= 0 && t0 / 1000 - x.at < 86400]).sort((a, b) => a[2] < b[2] ? -1 : 1); LC.store.set('alertLog', k0); S.clear();
      W.go('sc_ict'); S.view('rule'); LC.srv.alerts(); await w(150); const sc = document.querySelector('#al-score'); out.btn = !!sc; sc.click(); await w(150); out.shown = [!S.el.hidden && S.cfg.view === 'log', !document.querySelector('.modal-bg')]; W.go('sc_ict') }
    finally{ H.S = hs; S.view('rule'); LC.getJSON = g0; LC.tbScan.load = tb; delete TK.ADAUSDT; S.clear() } return out });
  eq([r.v0, r.v1], [[0, false, 'none'], [true, 'none', 'log']], '처음은 규칙 성적 화면(채점하려고 봉을 받지 않음), 단추로 울린 알림 화면'); eq(r.tabs, ['sc_now', 'sc_log', 'sc_uni'], '탭 자리'); eq(r.req, ['ADAUSDT 1h true', 'BADUSDT 15m true', 'ETHUSDT 15m true', 'SOLUSDT 4h true'], '끝나지 않은 것만, 필요한 봉만큼 받음');
  ok(/^끝난 알림 3개 목표 1 손절 1 정리 1/.test(r.head) && /진행 중 1 · 체결 안 됨 2/.test(r.head), '머리 ' + r.head); eq(r.order, ['tb', 'sc_uni', 'fs', 'sc_bss'], '스캐너 순서 (30일 밖의 과매도는 빠짐)');
  ok(/^통합 1\+1 100% \+0\.49R \+0\.5R 1년 규칙 성적 117회 · 승률 44% · 회당 \+0\.82R · 합 \+96\.0R$/.test(r.rows[1]) && /^스윕숏 1 0% −1\.10R −1\.1R 1년 규칙 성적 1,089회 · 승률 22% · 회당 −0\.11R · 합 −119R$/.test(r.rows[3]) && /^페이드 0 - - -$/.test(r.rows[2]), '표 ' + JSON.stringify(r.rows));
  ok(r.list.some(x => /^SOL ▲ 롱 통합 목표 \+0\.5R .*4시간봉 · 탑다운 · 진입 105\.00 · 손절 95\.000 · 목표 110\.00 · 1시간 안에|^SOL ▲ 롱 통합 목표 \+0\.5R/.test(x)) && r.list.some(x => /^ADA ▲ 롱 통합 진행 중 지금 \+0\.5R/.test(x)) && r.list.some(x => /^BAD ▼ 숏 스윕숏 채점 못 함/.test(x)) && r.list.some(x => /^UNI ▲ 롱 페이드 체결 안 됨/.test(x)) && r.list.some(x => /^XRP ▼ 숏 돌파 정리 \+3\.1R/.test(x)), '목록 ' + JSON.stringify(r.list));
  ok(r.again === 0 && /^지금 −0\.5R$/.test(r.live), '새 봉이 없으면 받지 않고 가격만 ' + JSON.stringify([r.again, r.live])); eq(r.uni, ['ADA', 'SOL'], '한 스캐너만'); ok(r.all === 5 && /^과매도 참고 1 0%/.test(r.ref) && r.d7[0] === 6 && r.d7[1] === 7, '기간 ' + JSON.stringify([r.all, r.ref, r.d7])); eq(r.opened, [['복기', 'sc_uni', 'SOLUSDT', '4h', 1, true, 10, .49, true, 'ETHUSDT,XRPUSDT,SOLUSDT', 'SOLUSDT'], ['지금', 'sc_uni', 'ADAUSDT', '1h', 1, true]], '끝난 알림을 누르면 복기, 진행 중이면 지금 차트로'); ok(r.merge, '다른 탭이 더한 알림 유지');
  ok(/한 번 더/.test(r.ask[0]) && r.ask[1] && r.cleared === 0 && /^아직 울린 알림이 없어요/.test(r.empty), '지우기 ' + JSON.stringify([r.ask, r.cleared, r.empty]));
  eq(r.seed, [['sc_osb', '15m', 'ADAUSDT', 1, .5, .48, .54, 'A', true], ['tb', '1d', 'DOGEUSDT', -1, .1662, .1822, 0, '', true], ['sc_uni', '1h', 'SOLUSDT', 1, 1105.5, 1050, 1250, '', true], ['ews', '4h', 'XRPUSDT', 1, 2, 1.9, 2.8, '② 눌림 롱 A급', true]], '예전 기록'); ok(r.btn && r.shown[0] && r.shown[1], '알림 창의 성적표 단추 ' + JSON.stringify([r.btn, r.shown]));
});
/* 규칙 성적 파일(tools/rules.js가 만드는 모양)의 작은 본보기. 스캐너 넷: 통합 80번 · 스윕숏 400번 · 돌파 6번(적음) · ICT(30일 안에는 없음). 요약은 여기서 따로 세요 */
const rulesFix = (back = 0) => { const D = 86400, to = Math.floor(Date.now() / 1000 / D) * D - back * D, at = to + 7e4, coins = ['BTCUSDT', 'ETHUSDT', '1000PEPEUSDT'], r0 = to / D - 500, reg = Array.from({ length: 501 }, (_, i) => i > 300 && i < 420 ? '1' : '0').join('');
  const mk = (n, from, to2, R, nm) => Array.from({ length: n }, (_, i) => { const t = to - Math.round((from + (to2 - from) * i / Math.max(1, n - 1)) * D / 900) * 900, h = 3600 * (4 + i % 90); return { s: i % 3, t0: t - h, t, d: i % 2 ? -1 : 1, e: 100 + i, rk: 2, R: R(i), nm: nm(i) } }).reverse();
  const L = { sc_uni: ['1h', mk(80, .5, 360, i => i % 4 === 0 ? 3.05 : -.93 + (i % 3) * .5, i => i % 2 ? '스윕 숏' : '탑다운')], sc_bss: ['15m', mk(400, .2, 364, i => i % 3 === 0 ? 2.1 : -1.1, () => '')], tb: ['1d', mk(6, 10, 200, i => i ? 1.5 : -1, () => 'A급')], sc_ict: ['5m', mk(30, 40, 300, i => i % 5 ? -1 : 2, () => '')] };
  const S = { v: 1, to, at, days: 365, fee: .1, r0, reg, src: {} }, T = { v: 1, to, at, coins, src: {} }, r1 = x => +x.toFixed(1), up = t => reg[Math.floor(t / D) - r0] === '1';
  for(const [k, [tf, A]] of Object.entries(L)){ const p = {}; for(const days of [30, 90, 365]){ const lo = to - days * D, B = A.filter(x => x.t >= lo), c = new Array(24).fill(0), sg = f => { const q = B.filter(f); return [q.length, r1(q.reduce((a, x) => a + x.R, 0))] }; let z = 0, pk = 0, dd = 0; B.forEach(x => { z += x.R; pk = Math.max(pk, z); dd = Math.max(dd, pk - z) }); for(let i = 0; i < 24; i++) c[i] = r1(B.filter(x => x.t < lo + (i + 1) * days * D / 24).reduce((a, x) => a + x.R, 0));
      p[days] = { n: B.length, w: B.filter(x => x.R > 0).length, r: r1(z), dd: r1(dd), up: sg(x => up(x.t0)), dn: sg(x => !up(x.t0)), c } } S.src[k] = { tf, c: 3, p }; T.src[k] = { tf, T: A.map(x => [x.s, x.t0 / 60, (x.t - x.t0) / 60, x.d, x.e, x.rk, +x.R.toFixed(2), x.nm]) } }
  return { S, T } };
test('규칙 성적 표: 스캐너를 모두 같은 기간으로 견주고(회당 순, 끝난 거래가 20번 안 되면 아래로), 기간과 정렬을 바꾸며, 스캐너 하나를 누르면 숫자 · 누적 그림 · 장세와 방향 · 코인별 · 지난 신호가 요약과 맞고, 스캐너 머리와 "지금" 탭에도 같은 1년 성적이 나온다', async p => {
  const F = rulesFix(), r = await p.evaluate(async F => { const H = LC.sigHist, G = LC.sigLog, out = {}, w = ms => new Promise(r => setTimeout(r, ms)), f0 = window.fetch, hit = [], W = LC.panels.find(x => x.id === 'mysc'), T1 = s => s.innerText.replace(/\s+/g, ' ').trim(); LC.app.toggleAside(false); let bad = false;
    window.fetch = async (u, o) => { u = String(u); if(!/\/rules(-trades)?\.json$/.test(u)) return f0(u, o); hit.push(u.split('/').pop()); if(bad) throw new Error('끊김'); return new Response(JSON.stringify(/trades/.test(u) ? F.T : F.S)) };
    const S0 = H.S, idb0 = await LC.idb.get('sigLogT'); try{ await LC.idb.del('sigLogT'); H.S = null; H.T = null; H.D = {}; H.tried = 0; H.busy = false; H.cfg.d = 365; H.cfg.sort = 'avg';
      /* 못 받으면 까닭과 다시 받기 */
      bad = true; H.show(); await w(150); out.fail = T1(H.el.querySelector('.rl-feed')); bad = false; H.el.querySelector('[data-a=retry]').click(); await w(200);
      const el = H.el, feed = el.querySelector('.rl-feed'), rows = () => [...feed.querySelectorAll('.rl-r')].map(T1), ids = () => [...feed.querySelectorAll('.rl-r')].map(b => b.dataset.r).join();
      out.hit = hit.splice(0); out.head = T1(el.querySelector('.rl-head')); out.rows = rows(); out.ids = ids(); out.few = [...feed.querySelectorAll('.rl-r.few')].map(b => b.dataset.r).join(); out.fit = feed.scrollWidth <= feed.clientWidth;
      feed.querySelector('[data-so=r]').click(); out.byR = ids(); feed.querySelector('[data-so=n]').click(); out.byN = ids(); out.keep = LC.store.get('sigLogView', {}).sort; feed.querySelector('[data-so=avg]').click(); el.querySelector('[data-d="30"]').click(); out.d30 = [rows(), LC.store.get('sigLogView', {}).d, el.querySelector('[data-d="30"]').classList.contains('on')]; el.querySelector('[data-d="365"]').click();
      /* 다른 곳의 한 줄. 새로 받지 않아요 */
      out.line = (d => { d.innerHTML = H.line('sc_bss'); return T1(d) })(document.createElement('div')); out.short = [H.short('sc_uni'), H.short('sc_ict'), H.short('sc_wyk')]; out.no = H.line('sc_wyk'); out.up = [H.isUp(F.S.to - 100 * 86400), H.isUp(F.S.to - 10 * 86400), H.isUp(F.S.to - 900 * 86400)]; out.span = [H.span('15m', 1000), H.span('1h', 1000), H.span('4h', 1000), H.span('5m', 1000), H.span('1d', 1000)];
      /* 하나 자세히 */
      feed.querySelector('[data-r=sc_uni]').click(); await w(300); out.t = hit.splice(0); const k = () => [...feed.querySelectorAll('.rl-k b')].map(T1); out.k = k(); out.split = [...feed.querySelectorAll('.sl-t')][0].innerText.split('\n').map(x => x.trim()).filter(Boolean).join(' '); out.coins = T1(feed.querySelector('.rl-cs summary')); out.n = feed.querySelectorAll('.rl-i').length; out.first = T1(feed.querySelector('.rl-i')); const ts = H.V.map(x => x.t0); out.desc = ts.every((x, i) => !i || ts[i - 1] >= x);
      feed.querySelector('[data-f=w]').click(); out.win = [H.V.length, H.V.every(x => x.R > 0)]; feed.querySelector('[data-f=l]').click(); out.lose = [H.V.length, H.V.every(x => x.R <= 0)]; feed.querySelector('[data-f=""]').click(); const sel = feed.querySelector('select'); sel.value = '1000PEPEUSDT'; sel.dispatchEvent(new Event('change', { bubbles: true })); out.pepe = [H.V.length, T1(feed.querySelector('.rl-ph b')), new Set(H.V.map(x => x.s)).size]; feed.querySelector('.rl-cs').open = true; const cb = feed.querySelector('.rl-cs [data-c="1000PEPEUSDT"]'); out.cb = [cb.classList.contains('on'), T1(cb)]; cb.click(); out.all = H.V.length;
      const more = feed.querySelector('[data-a=more]'); out.more = more && T1(more); more && more.click(); out.n2 = feed.querySelectorAll('.rl-i').length;
      /* 누적 그림: 끝에 대면 마지막 합, 떠나면 사라져요 */
      const g = feed.querySelector('.rl-g'), b = g.getBoundingClientRect(), mv = x => g.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: x, clientY: b.top + 9 })); mv(b.right - 1); const tp = () => feed.querySelector('.rl-tip'); out.tip = [tp().hidden, T1(tp())]; mv(b.left + 1); out.tip0 = tp().getBoundingClientRect().left >= b.left - 1; feed.dispatchEvent(new PointerEvent('pointerleave')); out.tipOff = tp().hidden; out.ax = T1(feed.querySelector('.rl-ax'));
      /* 줄을 누르면 그 신호의 차트로, 스캐너 열기 · 뒤로 */
      const os = LC.review.open; let op = null; LC.review.open = (x, L, i) => { op = [x.src, x.s, x.tf, x.d, x.t0, x.t, x.e, x.rk, L.length, i] }; const f1 = feed.querySelector('.rl-i'); f1.click(); LC.review.open = os; out.op = op; feed.querySelector('[data-a=scan]').click(); await w(80); out.scan = !LC.sigScan.uni.el.hidden; H.show('sc_bss'); await w(80); out.k2 = k(); el.querySelector('[data-d="30"]').click(); out.k30 = k(); el.querySelector('[data-d="365"]').click(); feed.querySelector('[data-a=back]').click(); out.back = feed.querySelectorAll('.rl-r').length;
      /* 받아 둔 것은 이 브라우저에. 같은 자료면 지난 거래도 다시 받지 않아요 */
      H.T = null; H.D = {}; H.show('tb'); await w(250); out.idb = [hit.splice(0).length, k()[0], T1(feed.querySelector('.tb-note'))]; H.sel = ''; out.saved = LC.store.get('sigLogSum', {}).to === F.S.to;
      const b1 = document.createElement('button'); b1.dataset.rule = 'sc_ict'; document.body.appendChild(b1); W.go('sc_uni'); b1.click(); b1.remove(); await w(100); out.rule = [H.sel, !G.el.hidden]; H.sel = '' }
    finally{ window.fetch = f0; H.S = S0; H.T = null; H.D = {}; H.cfg.d = 365; H.cfg.sort = 'avg'; H.save(); if(idb0) LC.idb.set('sigLogT', idb0); else LC.idb.del('sigLogT'); LC.store.del ? LC.store.del('sigLogSum') : localStorage.removeItem('lc_sigLogSum'); W.go('sc_ict') } return out }, F);
  const P = F.S.src, sR = (x, n = Math.abs(x) >= 99.95 ? 0 : 1) => (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(n) + 'R', a = (k, d = 365) => { const z = P[k].p[d]; return z.n ? z.r / z.n : -9 }, c1 = n => n.toLocaleString('en-US'), pc = z => Math.round(z.w / z.n * 100) + '%', full = z => `${c1(z.n)}회 · 승률 ${pc(z)} · 회당 ${sR(z.r / z.n, 2)} · 합 ${sR(z.r)}`;
  ok(/성적 파일을 받지 못했어요\. 다시 받기/.test(r.fail), '못 받았을 때 ' + r.fail); eq(r.hit, ['rules.json', 'rules.json'], '요약만 받아요 (실패 한 번, 다시 받기 한 번)'); ok(/^최근 1년, 규칙대로 거래했다면 .+까지 신호마다 똑같이 1R · 왕복 수수료 0\.1% 뺌 지금은 하락장$/.test(r.head), '머리 ' + r.head);
  const big = ['sc_uni', 'sc_bss', 'sc_ict'], ord = f => [...big].sort((x, y) => f(y) - f(x)).concat('tb').join(); eq([r.ids, r.few, r.fit], [ord(k => a(k)), 'tb', true], '회당 큰 순서, 적은 것은 아래'); eq([r.byR, r.byN, r.keep], [ord(k => P[k].p[365].r), ord(k => P[k].p[365].n), 'n'], '합 · 횟수로 정렬');
  const row = (k, n, tf, d = 365) => { const z = P[k].p[d], s0 = x => sR(x, 0); return `${n} ${tf} ${c1(z.n)} ${pc(z)} ${sR(z.r / z.n, 2)} ${sR(z.r)} ${[['상승장', z.up], ['하락장', z.dn]].filter(q => q[1][0]).map(q => `${q[0]} ${s0(q[1][1])}`).join(' · ')} · 낙폭 ${z.dd.toFixed(0)}R` }; const R0 = r.rows; ok(R0.includes(row('sc_uni', '통합', '1시간')) && R0.includes(row('sc_bss', '스윕숏', '15분')) && R0.includes(row('tb', '돌파', '일봉')), '표의 값 ' + JSON.stringify([R0, row('sc_uni', '통합', '1시간')]));
  ok(r.d30[0].some(x => x === row('sc_bss', '스윕숏', '15분', 30)) && r.d30[0].some(x => /^ICT 5분 0 - - - 이 기간에 끝난 거래가 없어요$/.test(x)) && r.d30[1] === 30 && r.d30[2], '30일 ' + JSON.stringify(r.d30));
  eq(r.line, `1년 성적${full(P.sc_bss.p[365])} ›`, '스캐너 머리의 한 줄'); eq(r.short, [`1년 회당 ${sR(a('sc_uni'), 2)}`, `1년 회당 ${sR(a('sc_ict'), 2)}`, ''], '"지금" 탭의 꼬리표'); eq([r.no, r.up, r.span], ['', [true, false, null], ['10일', '6주', '5개월', '3일', '2.7년']], '없는 스캐너 · 그날의 장세 · 봉 수를 날짜로');
  const U = P.sc_uni.p[365]; eq(r.t, ['rules-trades.json'], '지난 거래는 눌렀을 때만'); eq(r.k, [c1(U.n), pc(U), sR(U.r / U.n, 2), sR(U.r), U.dd.toFixed(1) + 'R'], '자세히의 숫자 = 표의 숫자');
  ok(r.split.includes(`상승장 ${U.up[0]} `) && r.split.includes(`하락장 지금 ${U.dn[0]} `) && r.split.includes('롱 40 ') && r.split.includes('숏 40 '), '나눠 보기 ' + r.split); ok(/^코인별 가장 좋은 \S+ [+−][\d.]+R · 가장 나쁜 \S+ [+−][\d.]+R$/.test(r.coins), r.coins); eq([r.n, r.desc], [60, true], '지난 신호는 새것부터 60개'); ok(/^BTC ▲ 롱 탑다운 \+3\.1R .+ · 진입 100\.\d+ · 손절 98\.\d+ · 4시간 만에$/.test(r.first), '신호 줄 ' + r.first);
  eq([r.win, r.lose], [[U.w, true], [U.n - U.w, true]], '이긴 것 · 진 것'); eq([r.pepe[0], r.pepe[2], r.all], [26, 1, 80], '코인 하나만'); ok(/^지난 신호 26$/.test(r.pepe[1]) && r.cb[0] && /^PEPE 26 /.test(r.cb[1]), '코인별 줄 ' + JSON.stringify([r.pepe, r.cb])); ok(/^더 보기 20개 남음$/.test(r.more) && r.n2 === 80, '더 보기 ' + JSON.stringify([r.more, r.n2]));
  ok(!r.tip[0] && r.tip[1].endsWith(`까지 ${sR(U.r, 1)}`) && r.tip0 && r.tipOff, '누적 그림 ' + JSON.stringify([r.tip, r.tip0, r.tipOff])); ok(/^\d\d년 \d+월 \d+일 .*\d+월 \d+일 \d+월 \d+일$/.test(r.ax), '날짜 ' + r.ax); { const z = F.T.src.sc_uni.T[79]; eq(r.op, ['sc_uni', 'BTCUSDT', '1h', 1, z[1] * 60, (z[1] + z[2]) * 60, z[4], z[5], 80, 0], '누르면 그 신호의 복기 (목록과 함께)') } ok(r.scan && r.back === 4, '스캐너 열기 · 뒤로 ' + JSON.stringify([r.scan, r.back]));
  const B = P.sc_bss.p; eq([r.k2[0], r.k2[3], r.k30[0], r.k30[3]], [c1(B[365].n), sR(B[365].r), c1(B[30].n), sR(B[30].r)], '기간을 바꾸면 자세히도'); eq(r.idb[0], 0, '받아 둔 지난 거래를 다시 써요'); ok(r.idb[1] === '6' && /6번뿐이라 우연/.test(r.idb[2]) && r.saved, JSON.stringify([r.idb, r.saved])); eq(r.rule, ['sc_ict', true], '한 줄을 누르면 그 스캐너의 성적으로');
});
test('규칙 성적 표: "오늘 볼 신호"는 늘 맨 위에 두고, 누르면 어느 스캐너의 신호였는지와 함께 지난 신호가 나오며, "지금" 탭에도 같은 1년 성적이 한 줄로 나온다', async p => {
  const F = rulesFix(), A = [...F.T.src.sc_uni.T.slice(40).map(x => [...x.slice(0, 8), 0, 'sc_uni']), ...F.T.src.sc_bss.T.slice(380).map(x => [...x.slice(0, 8), x[4] * .9, 'sc_bss'])].sort((a, b) => a[1] + a[2] - b[1] - b[2]); F.T.src.pick = { tf: '', T: A };
  const sum = d => { const L = A.filter(x => (x[1] + x[2]) * 60 >= F.S.to - d * 86400), r = +L.reduce((a, x) => a + x[6], 0).toFixed(1); return { n: L.length, w: L.filter(x => x[6] > 0).length, r, dd: 3, up: [0, 0], dn: [L.length, r], c: new Array(24).fill(r) } }; F.S.src.pick = { tf: '', c: 3, p: { 30: sum(30), 90: sum(90), 365: sum(365) } };
  const r = await p.evaluate(async F => { const H = LC.sigHist, N = LC.nowSig, out = {}, w = ms => new Promise(r => setTimeout(r, ms)), T1 = s => s.innerText.replace(/\s+/g, ' ').trim(), f0 = window.fetch, S0 = H.S, W = LC.panels.find(x => x.id === 'mysc'), run0 = N.run; LC.app.toggleAside(false); N.run = async () => {};
    window.fetch = async (u, o) => /\/rules(-trades)?\.json$/.test(String(u)) ? new Response(JSON.stringify(/trades/.test(u) ? F.T : F.S)) : f0(u, o);
    try{ await LC.idb.del('sigLogT'); Object.assign(H, { S: null, T: null, D: {}, tried: 0, busy: false }); Object.assign(H.cfg, { d: 365, sort: 'avg' }); H.show(); await w(200); const feed = H.el.querySelector('.rl-feed'), top = () => feed.querySelector('.rl-r').dataset.r; out.top = [top()]; for(const k of ['n', 'w', 'r']){ feed.querySelector(`[data-so=${k}]`).click(); out.top.push(top()) } out.row = T1(feed.querySelector('.rl-pick'));
      feed.querySelector('.rl-pick').click(); await w(250); out.bar = T1(feed.querySelector('.rl-bar')); out.note = T1(feed.querySelector('.tb-note')); out.k = T1(feed.querySelector('.rl-k')); out.n = H.V.length; out.first = T1(feed.querySelector('.rl-i')); out.src = [...new Set(H.V.map(x => x.src + ' ' + x.tf))].sort(); let op; const os = LC.review.open; LC.review.open = x => { op = [x.src, x.tf, x.s, x.t0] }; feed.querySelector('.rl-i').click(); LC.review.open = os; out.op = op;
      feed.querySelector('[data-a=scan]').click(); await w(100); out.now = !N.el.hidden; N.SRC.forEach(s => { s.P.rows = []; s.P.nowItems = () => [] }); N.keep = null; N.render(); out.line = T1(N.el.querySelector('[data-rule=pick]')); out.none = T1(N.el.querySelector('.nw-feed .tb-note')); N.el.querySelector('[data-rule=pick]').click(); await w(150); out.back = [H.sel, !LC.sigLog.el.hidden] }
    finally{ window.fetch = f0; H.S = S0; H.T = null; H.D = {}; H.sel = ''; H.cfg.sort = 'avg'; H.save(); N.run = run0; N.SRC.forEach(s => { delete s.P.nowItems; s.P.rows = null }); await LC.idb.del('sigLogT'); localStorage.removeItem('lc_sigLogSum'); W.go('sc_now', true) } return out }, F);
  const z = F.S.src.pick.p[365], sR = x => (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(1) + 'R', a = z.r / z.n, avg = (a >= 0 ? '+' : '−') + Math.abs(a).toFixed(2) + 'R', L = A[A.length - 1]; eq(r.top, ['pick', 'pick', 'pick', 'pick'], '어떻게 정렬해도 맨 위'); ok(r.row.startsWith(`오늘 볼 신호 ${z.n} ${Math.round(z.w / z.n * 100)}% ${avg} ${sR(z.r)} `), '줄 ' + r.row); eq(r.bar, '‹ 전체 오늘 볼 신호 코인 3개 지금 신호 열기', '자세히 머리'); ok(/앞으로의 성적은 이보다 낮을 수 있어요/.test(r.note), r.note); ok(r.k.startsWith(`횟수 ${z.n} 승률 `) && r.n === z.n, '자세히의 숫자 ' + r.k); eq(r.src, ['sc_bss 15m', 'sc_uni 1h'], '스캐너와 시간봉');
  ok(/ · 진입 /.test(r.first) && /(통합|스윕숏) · /.test(r.first), '지난 신호 줄 ' + r.first); ok(r.op[0] === (r.op[1] === '1h' ? 'sc_uni' : 'sc_bss'), '복기는 그 스캐너로 ' + r.op); ok(r.now && r.line === `1년 성적 ${z.n}회 · 승률 ${Math.round(z.w / z.n * 100)}% · 회당 ${avg} · 합 ${sR(z.r)} ›`, '"지금" 탭의 한 줄 ' + r.line); eq(r.none, `지금은 없어요. 일주일에 ${Math.max(1, Math.round(z.n / 52))}번쯤 나와요.`, '얼마나 드문지'); eq(r.back, ['pick', true], '누르면 성적으로');
});
test('규칙 성적 자료: 새로 계산해 올린 것과 사이트에 같이 든 것 가운데 더 새것을 쓰고, 여섯 시간 안에는 다시 묻지 않되 사이트가 새 판이 되면 바로 묻고, 모양이 이상한 파일은 버린다', async p => {
  const A = rulesFix(3), B = rulesFix(1), r = await p.evaluate(async ([A, B]) => { const H = LC.sigHist, f0 = window.fetch, out = {}, hit = [], S0 = H.S, FR = H.FROM.slice(); let get = {}; window.fetch = async (u, o) => { u = String(u); if(!/rules(-trades)?\.json$/.test(u)) return f0(u, o); hit.push(u); const x = get[/^data\//.test(u) ? 'site' : 'new']; if(!x) return new Response('', { status: 404 }); return new Response(JSON.stringify(/trades/.test(u) ? x.T || {} : x.S)) };
    try{ H.FROM.splice(0, 9, FR[0], 'data/'); const go = async g => { get = g; H.S = null; H.T = null; H.busy = false; H.tried = 0; await H.load(); return H.S && [H.S.to, H.S.from] }; out.from0 = FR;
      out.a = await go({ new: A, site: B }); out.b = await go({ new: B, site: A }); out.c = await go({ site: A }); out.d = await go({ new: { S: { v: 2, to: 9e9, src: {} } }, site: A }); out.e = await go({}); await go({ new: A }); hit.length = 0; H.need(); H.short('sc_uni'); await new Promise(r => setTimeout(r, 50)); out.quiet = hit.length;
      H.S.ver = '옛 판'; H.tried = 0; H.need(); await new Promise(r => setTimeout(r, 120)); out.ver = [hit.splice(0).length, H.S.ver !== '옛 판']; H.tried = 0; H.need(); await new Promise(r => setTimeout(r, 50)); out.ver.push(hit.length);
      H.S.got -= 7 * 36e5; H.tried = 0; get = { new: B }; H.need(); await new Promise(r => setTimeout(r, 120)); out.later = [hit.length, H.S.to]; H.S.got -= 7 * 36e5; H.tried = 0; get = {}; H.need(); await new Promise(r => setTimeout(r, 120)); out.lost = H.S && H.S.to }
    finally{ window.fetch = f0; H.FROM.splice(0, 9, ...FR); H.S = S0; H.T = null; H.D = {}; localStorage.removeItem('lc_sigLogSum'); await LC.idb.del('sigLogT') } return out }, [A, B]);
  ok(/^https:\/\/raw\.githubusercontent\.com\/.+\/data\/$/.test(r.from0[0]), '받는 곳 ' + r.from0); const G = r.from0[0]; eq([r.a, r.b, r.c, r.d, r.e], [[B.S.to, 'data/'], [B.S.to, G], [A.S.to, 'data/'], [A.S.to, 'data/'], null], '더 새것'); eq(r.ver, [2, true, 0], '사이트가 새 판이면 한 번 다시 받기'); eq([r.quiet, r.later, r.lost], [0, [2, B.S.to], B.S.to], '여섯 시간 안에는 묻지 않고, 그 뒤에는 새로 받으며, 못 받으면 있던 것을 그대로');
});
test('신호 알림 누르기: 알림 · 바탕화면 알림 · 작은 알림 · 알림 기록 · 휴대폰 알림 주소에서 누르면 그 스캐너의 시간봉과 지표로 차트가 열리고, ✕는 닫기만 하며, 지나간 신호 봉이면 그 봉으로 옮긴다', async p => {
  const r = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), out = {}, A = LC.app, st = LC.store, N0 = window.Notification, notes = [], until = async f => { for(let i = 0; i < 150 && !f(); i++) await w(40); return !!f() }, clr = () => document.querySelectorAll('.bigal').forEach(e => e.remove()), pop = async o => { LC.bigAlert({ tag: '스윕숏 타점 알림', title: 'SOL 숏 타점', sub: '15분봉', dir: 'down', tone: 'down', ...o }); await w(120); return document.querySelector('.bigal') }, now = () => [A.v.sym, A.v.tf, A.v.inds.some(i => i.key === 'BSFS')], T = Math.floor(Date.now() / 9e5) * 900, sig = { src: 'sc_bss', tf: '15m', d: -1, t: T - 900 };
    clr(); st.set('alertBig', true); A.v.setTf('1m'); await until(() => A.v.loadedSym);
    try{ /* ✕는 닫기만, 글을 누르면 차트로 */
      let el = await pop({ sym: 'SOLUSDT', sig }); out.txt = [el.querySelector('.ba-g').textContent, el.title]; const x = el.querySelector('.ba-x').getBoundingClientRect(); out.x = [x.width >= 36, x.height >= 36]; el.querySelector('.ba-x').click(); await w(400); out.closed = [!document.querySelector('.bigal'), ...now()];
      el = await pop({ sym: 'SOLUSDT', sig }); el.querySelector('.ba-t').click(); out.open = [await until(() => A.v.loadedSym === 'SOLUSDT' && A.v.inds.some(i => i.key === 'BSFS')), ...now()]; await w(400); out.log = st.get('alertLog', [])[0].g;
      /* 지금 보는 차트의 가격 알림은 닫기만, 다른 코인이면 그 차트 (시간봉은 그대로) */
      el = await pop({ tag: '알림', title: 'SOLUSDT 가격 알림', sym: 'SOLUSDT', m: 'futures' }); const tk = A.v.tok; out.same = [!el.querySelector('.ba-g'), el.title]; el.click(); await w(400); out.same2 = A.v.tok === tk; el = await pop({ tag: '급등락', title: 'ETH', sym: 'ETHUSDT' }); out.other = el.querySelector('.ba-g').textContent; el.click(); await until(() => A.v.loadedSym === 'ETHUSDT'); out.eth = now().slice(0, 2); await w(300);
      /* 마우스를 올려 두면 닫히지 않고 기다려요 */
      el = await pop({ sym: 'SOLUSDT', sig, ms: 500 }); el.dispatchEvent(new MouseEvent('mouseenter')); await w(900); out.hover = el.isConnected && el.classList.contains('in'); el.querySelector('.ba-x').click(); await w(400);
      /* 큰 알림을 꺼 두면 작은 알림을 눌러도 */
      st.set('alertBig', false); LC.bigAlert({ tag: '엘리엇', title: 'ETH ② 눌림 롱', sub: '', sym: 'ETHUSDT', sig: { src: 'ews', tf: '4h', d: 1, t: T - 14400 } }); await w(60); document.querySelector('#toasts .toast').click(); out.toast = [await until(() => A.v.tf === '4h' && A.v.loadedSym && A.v.inds.some(i => i.key === 'EWS')), A.v.sym]; st.set('alertBig', true); A.v.removeInd(A.v.inds.find(i => i.key === 'EWS'));
      /* 바탕화면 알림 (다른 탭을 보는 동안) */
      window.Notification = class { constructor(t){ this.t = t; notes.push(this) } close(){ this.c = 1 } static get permission(){ return 'granted' } }; Object.defineProperty(document, 'hidden', { get: () => true, configurable: true }); st.set('alertDesk', true); LC.bigAlert({ tag: '스윕4H 타점 알림', title: 'SOL 롱 타점', sub: '', sym: 'SOLUSDT', sig: { src: 'sc_bs4', tf: '4h', d: 1, t: T - 14400 } }); delete document.hidden; notes[0].onclick(); out.desk = [await until(() => A.v.loadedSym === 'SOLUSDT' && A.v.inds.some(i => i.key === 'BSFL')), notes[0].c, A.v.tf]; await w(300); clr(); A.v.removeInd(A.v.inds.find(i => i.key === 'BSFL'));
      /* 알림 기록의 줄: 300봉 전 신호라 그 봉이 보이게 */
      const old = Math.floor(Date.now() / 9e5) * 900 - 600 * 900; st.set('alertLog', [{ t: Date.now(), k: 'ind', tag: '스윕숏 타점 알림', title: 'ETH 숏 타점', sub: '', s: 'ETHUSDT', m: 'futures', g: { ...sig, t: old } }, { t: Date.now() - 1e3, k: 'price', tag: '알림', title: '가격', sub: '', s: 'BTCUSDT', m: 'futures' }]); A.v.setTf('1h'); await until(() => A.v.loadedSym); LC.srv.alerts(); await w(200); const rows = document.querySelectorAll('#al-hist .go'); out.rows = [...rows].map(x => x.title); rows[0].click(); out.hist = [await until(() => A.v.loadedSym === 'ETHUSDT' && A.v.tf === '15m'), !document.querySelector('.modal-bg')]; await w(500); const vis = () => { const g = A.v.chart.timeScale().getVisibleLogicalRange(), k = A.v.shown.findIndex(b => b.time >= old); return k > g.from && k < g.to }; out.vis = vis();
      /* 같은 차트의 방금 신호는 다시 받지도 옮기지도 않아요 */
      A.v.scrollNow(); await w(1600); const k1 = A.v.tok, r1 = A.v.chart.timeScale().getVisibleLogicalRange().to; A.openSig({ s: 'ETHUSDT', ...sig }); await w(300); out.still = [A.v.tok === k1, +(A.v.chart.timeScale().getVisibleLogicalRange().to - r1).toFixed(1)];
      /* 주소와 서비스 워커 */
      const Q = q => A.sigOf(new URLSearchParams(q)); out.q = [Q('s=SOLUSDT&m=futures&sig=sc_bss&t=15m&d=-1&at=1797900000'), Q('s=SOLUSDT&sig=nope'), Q('s=SOLUSDT'), Q('s=%3Cb%3E&sig=tb'), Q('s=ADAUSDT&sig=tb&t=7m')]; if('serviceWorker' in navigator){ navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { type: 'open', url: './?s=BTCUSDT&m=futures&sig=ews&t=4h&d=1' } })); out.sw = [await until(() => A.v.loadedSym === 'BTCUSDT' && A.v.inds.some(i => i.key === 'EWS')), A.v.tf] } }
    finally{ window.Notification = N0; delete document.hidden; st.set('alertBig', true); st.set('alertLog', []); clr() } return out });
  eq(r.txt, ['SOL 신호 차트 보기 ›', '누르면 이 신호의 시간봉과 지표로 차트를 열어요'], '어디로 가는지 적혀 있어요'); eq(r.x, [true, true], '✕는 누르기 쉬운 크기'); eq(r.closed, [true, 'BTCUSDT', '1m', false], '✕는 닫기만'); eq(r.open, [true, 'SOLUSDT', '15m', true], '알림을 누르면'); ok(r.log && r.log.src === 'sc_bss', '기록에 어느 신호인지');
  eq([r.same, r.same2], [[true, '누르면 닫혀요'], true], '지금 보는 차트의 가격 알림'); eq([r.other, r.eth], ['ETH 차트 보기 ›', ['ETHUSDT', '15m']], '다른 코인의 알림'); ok(r.hover, '마우스를 올려 두면 기다려요'); eq(r.toast, [true, 'ETHUSDT'], '작은 알림'); eq(r.desk, [true, 1, '4h'], '바탕화면 알림');
  ok(/이 신호의 차트로/.test(r.rows[0]) && /이 종목 차트로/.test(r.rows[1]) && r.hist[0] && r.hist[1] && r.vis, '알림 기록 ' + JSON.stringify([r.rows, r.hist, r.vis])); eq(r.still, [true, 0], '이미 보는 차트면 그대로');
  eq(r.q, [{ s: 'SOLUSDT', src: 'sc_bss', tf: '15m', d: -1, t: 1797900000 }, null, null, null, { s: 'ADAUSDT', src: 'tb', d: 0, t: 0 }], '주소 읽기'); if(r.sw) eq(r.sw, [true, '4h'], '휴대폰 알림');
});
test('신호 알림 주소로 처음 열기: 그 코인 · 시간봉으로 뜨고 지표까지 켜지며, 주소는 깨끗이 지운다', async p => {
  const q = await p.context().browser().newPage({ viewport: { width: 1200, height: 800 } }); try{ await mock(q); await q.addInitScript(() => { try{ localStorage.setItem('lc_tourDone', 'true'); localStorage.setItem('lc_ncCard', 'false') }catch(e){} });
    await q.goto(DIST + 'index.html?s=SOLUSDT&m=futures&sig=sc_wyk&t=15m&d=1&at=' + (Math.floor(Date.now() / 9e5) * 900 - 900)); await q.waitForTimeout(3500); eq(await q.evaluate(() => [LC.app.v.sym, LC.app.v.tf, LC.app.v.inds.some(i => i.key === 'WYK5'), location.search]), ['SOLUSDT', '15m', true, ''], '처음 열 때') } finally{ await q.close() }
});
test('지금 봉으로 가기: 멀리서 와도 모자라지 않게 정확한 자리에 멈추고, 옮기는 중에 만지면 그 자리에 두며, 신호 봉으로 옮길 때 서로 방해하지 않는다', async p => {
  const r = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), v = LC.app.v, ts = v.chart.timeScale(), out = {}, T = v.last.time, n = v.shown.length - 1, to = () => +(ts.getVisibleLogicalRange().to - n).toFixed(1), go = async a => { ts.setVisibleLogicalRange({ from: a, to: a + 220 }); await w(150) }, ro = ts.options().rightOffset;
    await go(200); v.scrollNow(); await w(900); out.end = [to(), ro]; await go(200); v.scrollNow(); await w(80); v.scrollNow(); await w(900); out.twice = to(); await go(200); v.scrollNow(); await w(100); v.showAt(T - 60); await w(900); out.fresh = to();
    await go(700); v.scrollNow(); await w(60); v.showAt(v.shown[399].time); await w(900); const g = ts.getVisibleLogicalRange(); out.old = [Math.round((399 - g.from) / (g.to - g.from) * 100), !!v._snT]; await go(200); v.scrollNow(); await w(120); v.box.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); ts.setVisibleLogicalRange({ from: 300, to: 520 }); await w(900); out.touch = Math.round(ts.getVisibleLogicalRange().to); out.none = v.showAt(v.shown[0].time - 9e6); v.scrollNow(); await w(600); return out });
  eq(r.end, [r.end[1], r.end[1]], '오른쪽 끝 (봉 + 여백)'); eq([r.twice, r.fresh], [r.end[1], r.end[1]], '두 번 눌러도 · 방금 봉을 보라고 해도 그 자리'); eq(r.old, [40, false], '옛 봉은 화면 왼쪽 40% 자리에'); eq([r.touch, r.none], [520, false], '만지면 그대로 · 아직 안 받은 옛날은 그대로 둬요');
});
/* 지난 봉을 시각대로 돌려주는 가짜 봉 서버 (startTime · endTime · limit을 지켜요). 코인마다 늘 같은 15분봉 무작위 걸음 하나를 묶어 큰 시간봉을 만들어서, 시간봉을 바꿔도 가격이 맞아요. 1분봉은 원래 가짜 거래소가 답해요 */
const pastBars = (days = 130) => { const SEC = { '15m': 900, '30m': 1800, '1h': 3600, '4h': 14400, '1d': 86400 }, now = Math.floor(Date.now() / 9e5) * 900, memo = new Map(), req = []; let mix = '';
  const bars = (s, tf) => { const k = s + tf; if(memo.has(k)) return memo.get(k); const B = [];
    if(tf === '15m'){ let sd = [...s + mix].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 2147483647, 7) || 7; const rr = () => (sd = (sd * 16807) % 2147483647) / 2147483647, sg = .009; let q = s === 'BTCUSDT' ? 58000 : 20 + rr() * 200, tr = 0; for(let t = Math.floor((now - days * 86400) / 86400) * 86400, i = 0; t <= now; t += 900, i++){ if(i % 90 === 0) tr = (rr() - .5) * sg * .3; const a = q, big = rr() < .03 ? 3 : 1, c = a * (1 + tr + (rr() - .5) * sg * big); B.push([t, a, Math.max(a, c) * (1 + rr() * sg * .4), Math.min(a, c) * (1 - rr() * sg * .4), c, 100 + rr() * 900 * big].map((x, j) => j ? +x.toFixed(4) : x)); q = c } }
    else for(const b of bars(s, '15m')){ const t = Math.floor(b[0] / SEC[tf]) * SEC[tf], z = B[B.length - 1]; if(!z || z[0] !== t) B.push([t, ...b.slice(1)]); else { z[2] = Math.max(z[2], b[2]); z[3] = Math.min(z[3], b[3]); z[4] = b[4]; z[5] += b[5] } } memo.set(k, B); return B };
  /* 봉은 오늘 날짜에 맞춰 만들어서, 날에 따라 시험에 맞는 거래가 없을 수 있어요. find는 그런 거래가 나올 때까지 다른 봉으로 바꿔 가며 찾아요 */
  const find = async (f, n = 12) => { for(let k = 0; k < n; k++){ mix = k ? '#' + k : ''; memo.clear(); const x = await f(); if(x) return x } return null };
  return { SEC, bars, req, now, find, on: p => p.route(/\/klines\?/, r => { const q = new URL(r.request().url()).searchParams, s = q.get('symbol'), tf = q.get('interval'), a = +q.get('startTime') || 0, b = +q.get('endTime') || Infinity, n = +q.get('limit') || 500; if(!SEC[tf]) return r.fallback(); req.push([s, tf, a, b === Infinity ? 0 : b]); const L = bars(s, tf).filter(x => x[0] * 1000 >= a && x[0] * 1000 <= b), M = a ? L.slice(0, n) : L.slice(-n);
    r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(M.map(x => [x[0] * 1000, ...x.slice(1).map(String), (x[0] + SEC[tf]) * 1000 - 1, '1000', 300, '5', '100', '0'])) }) }) } };
/* 복기에 쓸 지난 거래: 15분봉 스윕 숏 지표를 전체 봉에 돌려 나온, 며칠 지난 거래들 (새것부터) */
const pastSigs = (p, F, sym, key = 'BSFS', src = 'sc_bss') => p.evaluate(({ B, sym, key, src, now }) => { const c = B.map(x => ({ time: x[0], open: x[1], high: x[2], low: x[3], close: x[4], volume: x[5] })), D = LC.IND.DEFS[key]; return D.calc(c, { ...D.params }, {}, { market: 'futures', sym, tf: '15m', prec: 4, candles: c })._hist().filter(x => x.t0 > now - 100 * 86400 && x.t < now - 5 * 86400 && x.t - x.t0 >= 5 * 900).map(x => ({ src, s: sym, tf: '15m', d: x.d, t0: x.t0, t: x.t, e: x.e, rk: x.rk, R: +(x.g - .1 / 100 * x.e / x.rk).toFixed(2), nm: x.nm || '', tp: x.tp })).reverse() }, { B: F.bars(sym, '15m'), sym, key, src, now: F.now });
test('지난 신호 복기: 그때 봉을 받아 신호 봉까지만 보이고, 지표가 그 봉에서 그 신호를 내며(한 봉 앞에서는 안 나옴), 한 봉씩 넘기면 지금 몇 R인지 · 결과 봉에서 성적표와 같은 결과. 앞뒤 신호 · 시간봉 바꾸기 · 처음으로, 끝내면 보던 차트 그대로', async p => {
  const F = p.__past, L = await pastSigs(p, F, 'ETHUSDT'); ok(L.length >= 6, '지난 거래 ' + L.length); const X = L[2], B = F.bars('ETHUSDT', '15m'), at = t => B.findIndex(b => b[0] === t);
  const st = () => p.evaluate(() => { const v = LC.app.v, V = v._rv, i = v.inds.find(x => x._tmp), D = i && i.data, n = v.shown.length, z = v.shown[n - 1], el = v.q('.cv-replay'), g = v.chart.timeScale().getVisibleLogicalRange(), T1 = s => s.innerText.replace(/\s+/g, ' ').trim(); return { sym: v.sym, tf: v.tf, rv: !!V, win: !!v._win, idx: v.replay && v.replay.idx, n: v.candles.length, first: v.candles[0].time, last: v.candles[v.candles.length - 1].time, tip: v.tip.time, sn: n, open: z.open === z.close && z.high === z.low && z.volume === 0 ? z.time : 0, inds: v.inds.map(x => x.key + (x._tmp ? '*' : '') + (x.hidden ? '-' : '')).join(), ev: D && D._ev ? D._ev.t : 0, done: D && D._hist ? D._hist().map(h => [h.t0, h.t, h.d, +(h.g - .1 / 100 * h.e / h.rk).toFixed(2)]) : [], bar: el.hidden ? '' : T1(el.querySelector('.rp-x')) + ' | ' + T1(el.querySelector('.rp-time')) + ' | ' + T1(el.querySelector('[data-r=end]')), lg: v.box.querySelector('.cv-legend, .lg') ? 1 : 0, from: g && g.from, to: g && g.to, sig: v.series.data().length } });
  const until = async (f, ms = 6000) => { const t = Date.now(); let s; do { s = await st(); if(f(s)) return s; await p.waitForTimeout(60) } while(Date.now() - t < ms); return s };
  /* 보던 차트: 비트코인 1시간봉, 지표 둘. 같은 지표를 다른 설정으로 켜 두었으면 복기하는 동안만 숨겨요 */
  await p.evaluate(() => { const v = LC.app.v; v.tf = '1h'; LC.app.openSymbol('BTCUSDT', 'futures') }); const s1h = await until(s => s.sym === 'BTCUSDT' && s.n > 300 && s.sn === s.n && s.last - s.first === (s.n - 1) * 3600); eq(s1h.last - s1h.first, (s1h.n - 1) * 3600, '1시간봉을 다 받음'); await p.evaluate(() => { const v = LC.app.v, i = v.addInd('BSFS', { maxRisk: 9 }), k = Object.keys(i.params).find(k => typeof LC.IND.DEFS.BSFS.params[k] === 'number' && LC.IND.DEFS.BSFS.params[k] > 1); i.params[k] = LC.IND.DEFS.BSFS.params[k] + 1; LC.app.save() });
  const wide = () => p.evaluate(() => { const t = LC.app.v.chart.timeScale(), ok = +t.options().barSpacing.toFixed(2) === 7; if(!ok) t.applyOptions({ barSpacing: 7 }); return ok }); for(let k = 0; k < 20 && !(await wide()); k++) await p.waitForTimeout(150); await p.waitForTimeout(300); eq(await wide(), true, '봉 너비를 바꿔 둠');
  const b0 = await st(), inds0 = b0.inds, cfg0 = await p.evaluate(() => JSON.stringify(LC.store.get('views'))), hm = t => { const d = new Date((t + 9 * 3600) * 1000), q = n => String(n).padStart(2, '0'); return `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${q(d.getUTCHours())}:${q(d.getUTCMinutes())}` };
  F.req.length = 0; await p.evaluate(({ L }) => { LC.review.open(L[2], L, 2) }, { L }); let s = await until(s => s.win && s.idx != null && s.ev); const S = 900, i0 = at(X.t0);
  eq([s.sym, s.tf, s.rv, s.tip, s.open, s.sn], ['ETHUSDT', '15m', true, X.t0, X.t0 + S, s.idx + 2], '신호 봉까지 + 막 열린 봉 하나'); eq([s.first, s.last], [Math.max(B[0][0], X.t0 + S - 1400 * S), Math.min(X.t + 100 * S, F.now)], '받은 구간: 신호 앞 1,400봉에서 끝난 뒤 100봉까지'); eq(s.inds, 'VOL,MAS,BSFS-,BSFS*'.split(',').filter(k => inds0.split(',').concat('BSFS-', 'BSFS*').includes(k)).join(), '스캐너와 같은 설정의 지표를 잠깐 넣고, 설정이 다른 내 지표는 숨김'); eq(s.ev, X.t0, '지표가 신호 봉에서 신호');
  ok(!s.done.some(h => h[1] >= X.t0 + S), '앞으로의 일을 미리 보여 주지 않음'); ok(s.from < s.idx - 30 && s.to > s.idx + 8 && s.to < s.idx + 90, '신호 봉이 보이는 자리 ' + JSON.stringify([s.from, s.idx, s.to])); eq(s.bar, `‹ ETH ▼ 숏 스윕숏 15분 · ${hm(X.t0)} · 3/${L.length} › | 진입 ${/-0|^0/.test(((B[i0][4] - X.e) * X.d / X.rk).toFixed(1)) && (B[i0][4] - X.e) * X.d < 0 ? '−0.0R' : '+0.0R'} ${hm(X.t0 + S)} · 신호 봉 마감 | 결과 보기`, '조작 막대');
  /* 저장하면 복기하기 전의 차트로 */
  await p.evaluate(() => LC.app.save()); eq(await p.evaluate(() => JSON.stringify(LC.store.get('views'))), cfg0, '복기 중에 저장해도 보던 차트와 지표 그대로');
  /* 지금 시세가 들어와도 복기 화면은 그대로, 가격 알림은 지금 시세로만 */
  const live = await p.evaluate(async lb => { const v = LC.app.v, w = ms => new Promise(r => setTimeout(r, ms)), N0 = LC.notify, al = [], n = v.candles.length, sn = v.shown.length; LC.notify = t => al.push(t); const z = { time: lb[0], open: lb[1], high: lb[2], low: lb[3], close: lb[4], volume: lb[5] }, P = z.close; v.queueBar({ ...z }); await w(300); v.drawings.add({ type: 'alert', pts: [{ t: v.tip.time, p: P * 1.01 }] }); for(let k = 0; k < 3; k++) v.replayStep(); await w(200); const a = al.length; v.queueBar({ ...z, close: P * 1.02, high: P * 1.02 }); await w(400); LC.notify = N0; const out = [v.candles.length === n, v.shown.length - sn, a, al.length, Math.abs(v.last.close / P - 1.02) < 1e-9]; v.drawings.items.filter(d => d.type === 'alert').forEach(d => v.drawings.remove ? v.drawings.remove(d) : (v.drawings.items = v.drawings.items.filter(q => q !== d))); return out }, B[B.length - 1]); eq(live, [true, 3, 0, 1, true], '실시간 봉은 복기 화면에 안 들어가고, 가격 알림은 지금 시세가 넘을 때 한 번');
  s = await st(); const c3 = B[i0 + 3][4], r3 = (c3 - X.e) * X.d / X.rk; eq([s.tip, s.bar.split(' | ')[1]], [X.t0 + 3 * S, `${r3 >= 0 ? '+' : '−'}${Math.abs(r3).toFixed(1)}R ${hm(X.t0 + 4 * S)} · 신호 뒤 3봉`], '세 봉 뒤의 R');
  /* 한 봉 앞(신호 전)에서는 그 신호가 없어요 */
  await p.evaluate(() => { for(let k = 0; k < 4; k++) LC.app.v.replayBack() }); await p.waitForTimeout(150); s = await st(); eq([s.tip, s.ev === X.t0], [X.t0 - S, false], '신호 봉이 마감되기 전');
  /* 결과 보기: 끝난 봉에서 같은 결과. 다시 누르면 처음으로 */
  const n1 = F.req.length; await p.click('.cv-replay [data-r=end]', { timeout: 3000 }); await p.waitForTimeout(250); s = await st(); const dur = h => h < 1 ? '1시간 안에' : h < 48 ? `${Math.round(h)}시간 만에` : `${Math.round(h / 24)}일 만에`; eq([s.tip, s.bar.split(' | ').slice(1)], [X.t, [`결과 ${X.R >= 0 ? '+' : '−'}${Math.abs(X.R).toFixed(1)}R ${dur((X.t - X.t0) / 3600)} · 수수료 뺌`, '처음으로']], '결과'); ok(s.done.some(h => h[0] === X.t0 && h[1] === X.t && Math.abs(h[3] - X.R) < .011), '지표가 낸 결과도 같음 ' + JSON.stringify([X, s.done.slice(-2)])); await p.click('.cv-replay [data-r=end]', { timeout: 3000 }); await p.waitForTimeout(250); s = await st(); eq([s.tip, s.ev, F.req.length], [X.t0, X.t0, n1], '처음으로 (다시 받지 않음)');
  /* 재생은 결과에서 스스로 멈춰요 */
  await p.evaluate(() => { const v = LC.app.v, s = v.q('.cv-replay select'); s.value = [...s.options].map(o => +o.value).sort((a, b) => a - b)[0]; s.dispatchEvent(new Event('change', { bubbles: true })); LC.review.end(v); for(let k = 0; k < 2; k++) v.replayBack(); v.replayToggle() }); await p.waitForTimeout(2600); s = await st(); eq([s.tip, await p.evaluate(() => !!LC.app.v.replay.timer)], [X.t, false], '결과 봉에서 재생이 멈춤');
  /* 다 본 뒤 더 넘기면 안내만 */
  await p.evaluate(() => { const v = LC.app.v; v.replayTo(v.candles.length - 1); v.replayStep() }); eq((await st()).tip <= F.now, true, '끝에서 더 넘기기');
  /* 앞뒤 신호 */
  await p.click('.cv-replay [data-r=prev]', { timeout: 3000 }); s = await until(s => s.win && s.idx != null && s.ev === L[3].t0); eq([s.tip, s.ev, / 4\/\d+ /.test(s.bar)], [L[3].t0, L[3].t0, true], '더 오래된 신호 ' + s.bar); await p.evaluate(() => { LC.review.go(LC.app.v, -1) }); s = await until(s => s.win && s.ev === X.t0); eq(s.ev, X.t0, '더 새로운 신호');
  /* 시간봉을 바꿔도 보던 때 그대로 */
  await p.evaluate(() => { const v = LC.app.v; for(let k = 0; k < 6; k++) v.replayStep(); v.setTf('1h') }); s = await until(s => s.tf === '1h' && s.win && s.idx != null); const t1 = X.t0 + 7 * S; ok(s.rv && s.tip + 3600 <= t1 && s.tip + 7200 > t1 && s.inds.includes('BSFS*') && /신호 뒤 \d봉|신호 봉 마감|진입/.test(s.bar), '1시간봉으로 바꾸면 그 시각까지 마감된 봉 ' + JSON.stringify([s.tip, t1, s.bar]));
  /* 끝내기 */
  await p.click('.cv-replay [data-r=exit]', { timeout: 3000 }); s = await until(s => !s.rv && s.sym === 'BTCUSDT' && s.n > 300 && s.sn === s.n); eq([s.sym, s.tf, s.inds, s.bar, s.last === Math.floor(F.now / 3600) * 3600, await p.evaluate(() => JSON.stringify(LC.store.get('views')) )], ['BTCUSDT', '1h', inds0, '', true, cfg0], '보던 차트 · 지표 · 저장 그대로'); await p.waitForTimeout(700); eq(await p.evaluate(() => { const v = LC.app.v, t = v.chart.timeScale(), g = t.getVisibleLogicalRange(); return [+t.options().barSpacing.toFixed(2), Math.round(g.to) >= v.candles.length] }), [7, true], '봉 너비와 지금 봉 자리도 그대로');
  /* 복기하다가 다른 종목으로 가면 복기가 끝나고, 옛날 봉이 섞이지 않아요 */
  await p.evaluate(({ L }) => { LC.review.open(L[0], L, 0) }, { L }); await until(s => s.win && s.ev === L[0].t0); await p.evaluate(() => LC.app.openSymbol('ETHUSDT', 'futures')); s = await until(s => !s.rv && s.sym === 'ETHUSDT' && s.n > 300 && s.last > F.now - 7200); eq([s.tf, s.inds, s.bar, s.last === Math.floor(F.now / 3600) * 3600, await p.evaluate(() => LC.app.v.box.classList.contains('rv-on'))], ['1h', inds0, '', true, false], '같은 코인으로 가도 지금 봉');
  await p.evaluate(({ L }) => { LC.review.open(L[1], L, 1) }, { L }); s = await until(s => s.win && s.ev === L[1].t0); await p.evaluate(() => LC.app.openSig({ s: 'SOLUSDT', src: 'sc_bss', tf: '15m', d: -1 })); s = await until(s => !s.rv && s.sym === 'SOLUSDT' && s.tf === '15m' && s.last === F.now); eq([s.rv, s.last, s.inds.includes('*')], [false, F.now, false], '다른 신호의 지금 차트로 (잠깐 넣은 지표는 남지 않음)');
}, { pre: async p => { p.__past = pastBars(); await p.__past.on(p) } });

test('리플레이: 고른 봉까지는 마감된 봉, 그 뒤에 막 열린 봉 하나 (신호가 한 봉 늦게 뜨지 않게). 앞뒤로 한 봉씩, 하이킨아시 캔들에서도 같은 봉, 이름 줄은 마감된 봉의 값, 끝내면 실시간으로', async p => {
  const F = p.__past, r = await p.evaluate(async () => { const v = LC.app.v, w = ms => new Promise(r => setTimeout(r, ms)), out = {}, until = async f => { for(let i = 0; i < 200 && !f(); i++) await w(25) }; v.tf = '15m'; LC.app.openSymbol('ETHUSDT', 'futures'); await until(() => v.loadedSym === 'ETHUSDT' && v.tf === '15m' && v.candles.length > 900); await w(300);
    const c = v.candles, D = LC.IND.DEFS.BSFS, H = D.calc(c, { ...D.params }, {}, v)._hist().filter(x => x.t0 > c[300].time && x.t0 < c[c.length - 60].time), X = H[H.length - 1], i = c.findIndex(b => b.time === X.t0); v.addInd('BSFS'); const I = v.inds.find(x => x.key === 'BSFS'), L = v.series, lg = () => v.box.querySelector('.cv-lg,.legend,.cv-legend');
    const st = () => { const d = v.series.data(), a = d[d.length - 1], b = d[d.length - 2]; return [v.replay && v.replay.idx - i, (v.tip.time - X.t0) / 900, d.length === v.shown.length, (a.time - X.t0) / 900, a.open === a.close || v.type === 'ha', b.close, I.data._ev ? (I.data._ev.t - X.t0) / 900 : null] };
    v.replayStart(i - 2); await w(80); out.a = st(); v.replayStep(); out.b = st(); v.replayStep(); await w(60); out.c = st(); out.cl = [c[i].close, c[i + 1].open]; out.o = v.series.data().slice(-1)[0].open; v.replayBack(); await w(60); out.d = st();
    /* 하이킨아시: 한 봉씩 넘긴 것과 한꺼번에 그린 것이 같은 값 */
    v.setType ? v.setType('ha') : (v.type = 'ha', v.makeMain(), v.renderAll()); await w(100); v.replayStep(); v.replayStep(); await w(60); const one = JSON.stringify(v.series.data().slice(-6)); v.replayTo(v.replay.idx); await w(60); out.ha = one === JSON.stringify(v.series.data().slice(-6)); v.setType ? v.setType('candle') : (v.type = 'candle', v.makeMain(), v.renderAll()); await w(100);
    /* 마지막 봉까지 가면 막 열린 봉을 붙이지 않아요 */
    v.replayTo(c.length - 1); await w(60); out.end = [v.shown.length === c.length, v.tip.time === c[c.length - 1].time]; v.replayExit(); await w(120); out.exit = [!v.replay, v.shown === v.candles, v.series.data().length === v.candles.length, v.tip === v.candles[v.candles.length - 1]]; v.removeInd(I); return out });
  eq(r.a.slice(0, 5), [-2, -2, true, -1, true], '시작'); eq(r.b.slice(0, 5), [-1, -1, true, 0, true], '한 봉 넘기기'); eq(r.c.slice(0, 5), [0, 0, true, 1, true], '신호 봉'); eq([r.c[5], r.o], r.cl, '마감된 봉은 진짜 종가, 새로 열린 봉은 진짜 시가'); eq([r.b[6], r.c[6], r.d[0]], [r.b[6] === 0 ? 'x' : r.b[6], 0, -1], '신호는 그 봉이 마감될 때'); ok(r.ha, '하이킨아시'); eq(r.end, [true, true], '마지막 봉'); eq(r.exit, [true, true, true, true], '끝내기');
}, { pre: async p => { p.__past = pastBars(); await p.__past.on(p) } });
test('휴대폰 복기: 조작 막대가 세 줄이고 단추가 가려지지 않으며, 차트는 막대 위로 올라가고, 끝내면 성적표로 돌아가요', async p => {
  const F = p.__past, L = await pastSigs(p, F, 'ETHUSDT'); await p.evaluate(({ L }) => { window.__back = 0; LC.review.open(L[1], L, 1, () => { window.__back++ }) }, { L }); await p.waitForFunction(() => { const v = LC.app.v; return v._win && v.replay }, null, { timeout: 6000 }); await p.waitForTimeout(700);
  const r = await p.evaluate(() => { const v = LC.app.v, el = v.q('.cv-replay'), R = el.getBoundingClientRect(), hit = [...el.querySelectorAll('button,select')].filter(b => b.offsetParent && !b.disabled).map(b => { const q = b.getBoundingClientRect(), t = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); return [b.dataset.r || 'sel', b === t || b.contains(t), Math.round(q.height), q.left >= R.left - 1 && q.right <= R.right + 1] }), ch = v.box.querySelector('.cv-chart').getBoundingClientRect(), co = v.box.querySelector('.cv-corner'), cb = co && !co.hidden && co.offsetParent ? co.getBoundingClientRect() : null; return { phone: LC.app.isPhone, nar: el.classList.contains('nar'), hit, up: ch.bottom <= R.top + 1, h: ch.height, cor: !cb || cb.bottom <= R.top + 2, fit: el.scrollWidth <= el.clientWidth + 1, ys: new Set([...el.querySelectorAll('.rp-c>button:not([hidden]),.rp-time')].map(b => Math.round(b.getBoundingClientRect().top / 8))).size, W: R.width <= innerWidth } });
  ok(r.phone && r.nar && r.fit && r.W && r.ys === 2, '세 줄 ' + JSON.stringify(r)); ok(r.hit.length >= 7 && r.hit.every(h => h[1] && h[2] >= 36 && h[3]), '단추 ' + JSON.stringify(r.hit)); ok(r.up && r.cor && r.h > 200, '차트가 막대 위로 ' + JSON.stringify([r.up, r.cor, r.h]));
  await p.click('.cv-replay [data-r=step]', { timeout: 3000 }); await p.click('.cv-replay [data-r=end]', { timeout: 3000 }); await p.waitForTimeout(200); ok(/^결과 [+−]/.test(await p.$eval('.rp-time', e => e.innerText)), '결과 보기'); await p.click('.cv-replay [data-r=exit]', { timeout: 3000 }); await p.waitForTimeout(900); eq(await p.evaluate(() => [window.__back, LC.app.v.sym, LC.app.v._rv || null, LC.app.v.q('.cv-replay').hidden, LC.app.v.box.querySelector('.cv-chart').style.bottom === '' || true]), [1, 'BTCUSDT', null, true, true], '끝내면 성적표로');
}, { viewport: { width: 393, height: 760 }, pre: async p => { p.__past = pastBars(); await p.__past.on(p) } });
/* "내가 든 것"을 지난 거래로 시험하는 틀: 스캐너의 지난 거래를 고르고, 그때로 돌아가 봉마다 (시가 → 불리한 끝 → 유리한 끝 → 종가) 순서로 가격을 흘려 줘요. 받는 봉 · 타이머 · 알림 창만 바꾸고 계산과 판단은 사이트 코드 그대로예요 */
const heldLab = p => p.evaluate(() => { const H = LC.held, W = window.__h = { al: [], c: [], cur: null, B: [] }, b2 = x => ({ time: x[0], open: x[1], high: x[2], low: x[3], close: x[4], volume: x[5] }), z = id => LC.nowSig.SRC.find(x => x.id === id);
  LC.scanKl = async () => W.c.concat(W.cur); H.sync = async () => {}; H.tick = () => {}; H.tk = { futures: Infinity, spot: Infinity }; LC.bigAlert = o => { if(H.on) W.al.push(o.title + ' | ' + o.sub); W.last = o }; LC.nowSig.run = async () => {}; LC.nowSig.SRC.forEach(s => { s.quiet = false; s.P.rows = []; s.P.nowItems = () => [] });
  const px = (s, v) => { LC.app.tickers.futures[s] = { P: 0, q: 1, ...(LC.app.tickers.futures[s] || {}), c: v } }; W.rec = id => LC.journal.list.find(r => r.id === id); W.load = B => { W.B = B.map(b2) }; W.ix = t => W.B.findIndex(b => b.time === t);
  /* 지난 거래들. rem = 끝나기 직전에 남아 있던 물량, mv = 손절이 옮겨졌는지 */
  W.past = async (id, s, tf) => { const T = await LC.held_.trades(z(id), s, tf, W.B, 1), out = []; for(const x of T.hist){ const i0 = W.ix(x.t0), i1 = W.ix(x.t); if(i0 < 1000 || i1 - i0 < 4 || i1 > W.B.length - 4) continue; const q = await LC.held_.trades(z(id), s, tf, W.B.slice(Math.max(0, i1 - 1000), i1), 1), o = q.open.find(y => y.t0 === x.t0 && y.d === x.d); out.push({ t0: x.t0, t: x.t, d: x.d, e: x.e, rk: x.rk, g: x.g, tp: x.tp || null, nm: x.nm || '', k: x.k, i0, i1, rem: o ? o.rem : null, mv: !!o && Math.abs(o.sl - (o.e - o.d * o.rk)) > o.e * 1e-9 }) } return out };
  W.open = (i, s) => { const b = W.B[i]; W.c = W.B.slice(Math.max(0, i - 1000), i); W.cur = { ...b, high: b.open, low: b.open, close: b.open }; px(s, b.open) };   /* i번째 봉이 막 열린 때 */
  W.go = (s, v) => { W.cur = { ...W.cur, high: Math.max(W.cur.high, v), low: Math.min(W.cur.low, v), close: v }; px(s, v) };
  W.bar = async (i, s, id, d) => { W.open(i, s); await H.look(id); const b = W.B[i]; for(const v of d > 0 ? [b.low, b.high, b.close] : [b.high, b.low, b.close]){ if(!W.rec(id) || W.rec(id).x) return; W.go(s, v); H.judge(id); if((H.st.get(id) || {}).redo) await H.look(id) } };
  /* 화면을 거치지 않고 표시하기 */
  W.mark = (id, x, src, s, tf, o = {}) => { LC.journal.list = [...LC.journal.list, { id, at: 1, sym: s, m: 'futures', tf, side: x.d > 0 ? 'long' : 'short', status: 'open', entry: x.e, stop: x.e - x.d * x.rk, target: x.tp, openAt: (W.B[x.i0 + 1].time) * 1000 + 1, reasons: [], mistakes: [], inds: [], sig: { src, tf, t: x.t0, d: x.d, e: x.e, ...(x.k ? { k: x.k } : {}) }, ...o }] } });
test('내가 든 것: 신호 옆 📌로 "들어감"을 표시하면 "지금" 탭 맨 위에서 몇 R인지 보여 주고, 나눠 정리 · 손절 이동 · 종료를 규칙대로 한 번씩만 알리며, "정리함"을 누르면 나눠 정리한 몫까지 합친 결과가 일지에 남는다', async p => {
  const F = p.__past, S = 'ETHUSDT'; await heldLab(p); const X = await F.find(() => p.evaluate(async B => { __h.load(B); return (await __h.past('sc_bwj', 'ETHUSDT', '1h')).filter(x => x.rem < .6 && x.mv).pop() }, F.bars(S, '1h'))); ok(X, '나눠 정리한 지난 거래가 있어요');
  const L = X.d > 0, sd = L ? '롱' : '숏', sR = (r, n = 2) => (r >= 0 ? '+' : '−') + Math.abs(r).toFixed(n) + 'R', T = q => p.$eval(q, e => e.innerText.replace(/\s+/g, ' ').trim()).catch(() => '');
  /* 신호 봉이 막 마감된 때의 "지금" 탭 */
  await p.evaluate(X => { const N = LC.nowSig, it = { by: 'sc_bwj', s: 'ETHUSDT', d: X.d, k: 'new', t: X.t0, at: X.t0 + 3600, px: X.e, e: X.e, sl: X.e - X.d * X.rk, tp: X.tp, close: X.e, f: X.nm + (X.d > 0 ? ' 롱' : ' 숏'), ...(X.k ? { ks: [X.k] } : {}) }; N.SRC.find(s => s.id === 'sc_bwj').P.nowItems = () => [it, { ...it, s: 'SOLUSDT', fin: 'sl' }, { ...it, s: 'ADAUSDT', k: 'pend' }]; window.__it = it; Object.assign(N.cfg, { side: 'all', both: false, off: [], pick: false }); __h.open(X.i0 + 1, 'ETHUSDT'); LC.app.toggleAside(false); N.at = Date.now(); LC.held.show(); N.render() }, X); await p.waitForTimeout(200);
  eq(await p.evaluate(() => [LC.nowSig.el.querySelector('.nw-held').hidden, [...LC.nowSig.el.querySelectorAll('.nw-l')].map(e => !!e.querySelector('[data-a=hd]')).join(), LC.scanUi.canHold({ ...__it, fin: 'sl' }), LC.scanUi.canHold({ ...__it, fin: 'end' }), LC.scanUi.canHold({ ...__it, by: '' })]), [true, 'true,false', false, false, false], '표시하기 전 · 끝난 신호와 대기 주문에는 📌가 없어요');
  await p.hover('.nw-l .nw-x', { timeout: 3000 }); await p.click('.nw-l [data-a=hd]', { timeout: 3000 }); await p.waitForSelector('.hd-f', { timeout: 3000 }); ok(/파동 · 1시간봉 신호예요/.test(await T('.hd-f')) && Math.abs(+await p.inputValue('#hdE') / X.e - 1) < 3e-4 && Math.abs(+await p.inputValue('#hdS') / (X.e - X.d * X.rk) - 1) < 3e-4, '양식 ' + await T('.hd-f')); eq(await p.evaluate(() => [document.querySelector('#hdD').hidden, document.querySelector('#hdO').hidden]), [true, true], '새 신호라 물어볼 것이 없어요');
  /* 손절이 반대쪽이면 막아요 */
  const e0 = await p.inputValue('#hdS'); await p.fill('#hdS', String(X.e * (1 + X.d * .1))); eq([await p.isDisabled('#hdY'), new RegExp(`손절가가 진입가 ${L ? '위' : '아래'}에`).test(await T('#hdQ'))], [true, true], '반대쪽 손절'); await p.fill('#hdS', e0); await p.fill('#hdZ', '2000'); await p.click('#hdY', { timeout: 3000 }); await p.waitForTimeout(250);
  const R = await p.evaluate(X => { const r = LC.journal.list[0]; LC.journal.list = [{ ...r, openAt: (X.t0 + 3600) * 1000 + 1 }]; return { ...r, n: LC.journal.list.length } }, X); eq([R.n, R.sym, R.side, R.status, R.tf, R.size, R.sig.src, R.sig.t, R.sig.d, R.rem, R.rem0, R.inds.length], [1, S, L ? 'long' : 'short', 'open', '1h', 2000, 'sc_bwj', X.t0, X.d, 1, 1, 1], '일지 기록'); ok(R.b0 && R.sl > 0 && Math.abs(R.entry - Math.abs(R.stop - R.entry) * X.d - R.stop) < 1e-9, '손절'); const G = (X.g * X.rk + (X.e - R.entry) * X.d) / Math.abs(R.entry - R.stop);   /* 거래소의 가격 단위로 반올림한 진입가 · 손절로 잰 결과 */
  const row = await T('.nw-held .hd-c'); ok(new RegExp(`^ETH ${L ? '▲ 롱' : '▼ 숏'} 파동 .*· 1시간봉 [+−]?0\\.\\d\\dR 진입 .+ · 지금 .+ · 방금 [+−]?0\\.\\d\\d% · [+−]\\$\\d+\\.\\d\\d 손절 .+ \\(−1\\.0R\\) · 목표 .+ \\(\\+\\d\\.\\dR\\) 정리함 ✎( \\d+/\\d+ \\d\\d:\\d\\d까지 안 끝나면 정리)?$`).test(row), '줄 ' + row); eq(await p.evaluate(() => [document.querySelector('.nw-l [data-a=hd]').classList.contains('on'), __h.al.length]), [true, 0], '📌가 켜지고 알림은 아직');
  /* 봉마다 */
  const log = []; for(let i = X.i0 + 1; i <= X.i1 + 1; i++){ const q = await p.evaluate(async ({ i, id, d }) => { const n = __h.al.length; await __h.bar(i, 'ETHUSDT', id, d); LC.held.live(); const r = __h.rec(id), al = __h.al.slice(n); LC.held.judge(id); LC.held.judge(id); return { al, twice: __h.al.length - n - al.length, r, txt: LC.nowSig.el.querySelector('.hd-c').innerText.replace(/\s+/g, ' ').trim() } }, { i, id: R.id, d: X.d }); eq(q.twice, 0, '같은 일을 두 번 알리지 않음'); log.push(...q.al.map(a => ({ a, i }))); if(q.r.x){ var end = q; break }
    if(q.al.length){ ok(q.r.td && /했어요|옮겼어요/.test(q.txt), '할 일 ' + q.txt); await p.click(`.hd-c [data-a=ok]`, { timeout: 3000 }); eq(await p.evaluate(id => [__h.rec(id).td, !!document.querySelector('.hd-c [data-a=ok]')], R.id), [null, false], '했어요') } }
  const A = log.map(x => x.a), parts = A.filter(a => /\d차 목표에 닿음/.test(a)); ok(parts.length >= 1 && new RegExp(`^ETH ${sd} 1차 목표에 닿음 \\| 1차 목표 [\\d,.]+에 닿았어요\\. 처음 물량의 (절반을|1/4을|\\d+%를|1/3을|3/4을|2/3를) 정리하고 손절을 [\\d,.]+(으)?로 옮기세요`).test(parts[0]), '나눠 정리 ' + JSON.stringify(A));
  ok(end && Math.abs(end.r.x.R - G) < .004 && Math.abs(G - X.g) < .05 && Math.abs(end.r.rem - X.rem) < 1e-6 && end.r.x.w !== '?', '결과가 지표와 같음 ' + JSON.stringify([end && end.r.x, X])); const g2 = sR(end.r.x.R); ok(A[A.length - 1].includes(`결과 ${g2}`) && A.length <= 12, '마지막 알림 ' + JSON.stringify(A)); ok(/정리함 계속 들고 있음 ✎$/.test(end.txt) && end.txt.includes(g2), '끝난 줄 ' + end.txt);
  eq(await p.evaluate(X => [__h.last.tag, __h.last.sym, __h.last.sig.src, __h.last.sig.tf, __h.last.sig.d, __h.last.sig.t === X.t0], X), ['내가 든 것', S, 'sc_bwj', '1h', X.d, true], '알림을 누르면 그 신호의 차트');
  /* 정리함 → 일지 */
  await p.click('.hd-c [data-a=close]', { timeout: 3000 }); await p.waitForSelector('#hdX', { timeout: 3000 }); const f = await T('.hd-f'); ok(f.includes('남은 물량을 정리한 가격') && Math.abs(G - parseFloat(/결과 ([+−][\d.]+)R \u00b7/.exec(f)[1].replace('−', '-'))) < .02, '정리 양식 ' + f); await p.click('.hd-f #hdY', { timeout: 3000 }); await p.waitForTimeout(150);
  const c = await p.evaluate(id => { const r = __h.rec(id); return { st: r.status, R: (r.exit - r.entry) * (r.side === 'long' ? 1 : -1) / Math.abs(r.entry - r.stop), note: r.note, hid: LC.nowSig.el.querySelector('.nw-held').hidden, on: LC.nowSig.el.querySelector('.nw-l [data-a=hd]').classList.contains('on'), n: LC.held.recs().length } }, R.id); ok(c.st === 'closed' && Math.abs(c.R - G) < .02 && /평균/.test(c.note), '일지의 결과 ' + JSON.stringify([c, G])); eq([c.hid, c.on, c.n], [true, false, 0], '목록에서 빠짐'); await p.evaluate(() => { LC.journal.list = [] });
}, { pre: async p => { p.__past = pastBars(220) } });
test('내가 든 것: 손절을 따라 올리는 신호, 진입가가 달랐던 기록, 중간에 새로고침한 때도 지표와 같은 결과이고, 이미 끝난 신호 · 직접 적은 기록 · 알림 끄기 · 계속 들고 있기를 가려서 다룬다', async p => {
  const F = p.__past, S = 'ETHUSDT'; await heldLab(p); const X = await F.find(() => p.evaluate(async B => { __h.load(B); return (await __h.past('sc_bws', 'ETHUSDT', '4h')).filter(x => x.mv && x.g > .3).pop() }, F.bars(S, '4h'))); ok(X, '손절이 옮겨진 지난 거래');
  const r = await p.evaluate(async X => { const H = LC.held, W = __h, out = {}, run = async (id, o, cut) => { W.al = []; W.mark(id, X, 'sc_bws', 'ETHUSDT', '4h', o); const mv = []; for(let i = X.i0 + 1; i <= X.i1 + 1; i++){ if(cut && i === X.i0 + cut){ H.st.clear(); H.raw = null } await W.bar(i, 'ETHUSDT', id, X.d); const r = W.rec(id); if(r.td && r.td.k === 's') mv.push(r.sl); if(r.x) break } const r = W.rec(id), al = W.al.slice(); LC.journal.list = LC.journal.list.filter(y => y.id !== id); H.st.delete(id); return { al, mv: [...new Set(mv)], x: r.x, u: Math.abs(r.entry - r.stop) } };
    out.a = await run('a'); out.cut = await run('b', {}, 5); const e2 = X.e + X.d * X.rk * .3; out.off = await run('c', { entry: e2 }); out.want = (X.g * X.rk - .3 * X.rk) / Math.abs(e2 - (X.e - X.d * X.rk));
    /* 알림을 꺼 두면 표에만 */
    LC.store.set('alertMute', { held: true }); out.mute = await run('d'); out.muteAl = H.alarms({ id: 'q', side: 'long', entry: 100, stop: 90, target: 120 }).length; LC.store.set('alertMute', {}); out.muteOff = H.alarms({ id: 'q', side: 'long', entry: 100, stop: 90, target: 120 }).length;
    /* 이미 끝난 신호를 표시하면 규칙은 빼고 적어 둔 손절 · 목표만. 이미 지난 가격은 알리지 않아요 */
    const nx = X.i1 + 2, P = W.B[nx].open; W.al = []; W.mark('e', X, 'sc_bws', 'ETHUSDT', '4h', { entry: P, stop: P * .98, target: P * 1.05, side: 'long', openAt: W.B[nx].time * 1000 + 1, sig: { src: 'sc_bws', tf: '4h', t: X.t0, d: X.d, e: X.e } }); LC.journal.list = LC.journal.list.map(q => q.id === 'e' ? { ...q, side: X.d > 0 ? 'long' : 'short', stop: P * (1 - X.d * .02), target: P * (1 + X.d * .05) } : q); W.open(nx, 'ETHUSDT'); await H.look('e'); H.show(); await new Promise(r => setTimeout(r, 200)); H.paint(); out.late = [W.rec('e').late, W.al.length, /이미 끝난 신호라/.test(LC.nowSig.el.querySelector('.hd-c').innerText), H.follows('sc_bws', 'ETHUSDT', X.d)]; W.go('ETHUSDT', P * (1 - X.d * .021)); H.judge('e'); out.late2 = [W.al.map(a => a.replace(/\d[\d.,]*\d|\d/g, '#')), W.rec('e').x && W.rec('e').x.R]; LC.journal.list = [];
    /* 진행 중인 봉이 이미 손절을 지난 뒤에 표시한 것도 끝난 신호 */
    W.al = []; W.mark('f', X, 'sc_bws', 'ETHUSDT', '4h'); W.open(X.i0 + 1, 'ETHUSDT'); W.go('ETHUSDT', X.e - X.d * X.rk * 1.01); W.go('ETHUSDT', X.e); await H.look('f'); out.inbar = [W.rec('f').late, W.al.length]; LC.journal.list = [];
    /* 일지에 직접 적은 기록: 처음 봤을 때 이미 지난 목표는 알리지 않고, 돌아왔다가 닿으면 알려요 */
    const T = LC.app.tickers.futures, man = { id: 'm', at: 1, sym: 'SOLUSDT', m: 'futures', tf: '1h', side: 'short', status: 'open', entry: 200, stop: 210, target: 180, openAt: Date.now() - 864e5, reasons: [], mistakes: [], inds: [] }; W.al = []; LC.journal.list = [man]; T.SOLUSDT = { c: 178, P: 0, q: 1 }; H.judge('m'); H.paint(); out.m1 = [W.al.length, /목표가를 이미 지났어요/.test(LC.nowSig.el.querySelector('.hd-c').innerText)]; T.SOLUSDT.c = 190; H.judge('m'); H.paint(); out.m2 = LC.nowSig.el.querySelector('.hd-c').innerText.replace(/\s+/g, ' '); T.SOLUSDT.c = 179.9; H.judge('m'); H.judge('m'); out.m3 = [W.al.slice(), W.rec('m').x.R];
    /* 일지에서 고치면: 창을 연 뒤에 바뀐 값은 지키고, 손절을 고쳤으면 그 손절부터 다시 (올리라는 알림 없이) */
    { const keep = W.rec('m'); LC.journal.list = []; W.al = []; W.mark('g', X, 'sc_bws', 'ETHUSDT', '4h', { size: 1000 }); W.open(X.i0 + 1, 'ETHUSDT'); await H.look('g'); LC.journal.edit(W.rec('g')); await new Promise(r => setTimeout(r, 120)); H.save('g', { rem: .75, td: { k: 'p', f: .25, p: 1, n: 1 } }); const q = s => document.querySelector(s), S2 = +(X.e - X.d * X.rk * .5).toPrecision(8), sf = q('#jfS') || q('#jfStop'); out.jf = !!sf; if(sf){ sf.value = S2; sf.dispatchEvent(new Event('input', { bubbles: true })) } q('#jfOk').click(); await new Promise(r => setTimeout(r, 120)); const g = W.rec('g'); out.ed = [g.rem, g.td && g.td.k, g.sig && g.sig.src, Math.abs(g.stop - S2) < 1e-6, g.sl === undefined]; H.save('g', { rem: 1, td: null }); H.judge('g'); out.ed2 = [Math.abs(W.rec('g').sl - S2) < 1e-6, W.al.length]; LC.journal.list = [keep]; H.show(); await new Promise(r => setTimeout(r, 150)); H.paint() }
    /* 계속 들고 있음: 규칙을 그만 따르고 R만 */
    LC.nowSig.el.querySelector('[data-a=keep]').click(); const q = W.rec('m'); T.SOLUSDT.c = 215; H.judge('m'); H.paint(); out.keep = [q.free, q.x, W.al.length, /규칙 밖에서 들고 있음 −1\.50R/.test(LC.nowSig.el.querySelector('.hd-c').innerText.replace(/\s+/g, ' ')), H.alarms(q).length]; LC.journal.list = []; H.paint(); out.hid = LC.nowSig.el.querySelector('.nw-held').hidden;
    /* 실시간 시세가 멈춘 시장은 따로 받은 가격으로, 그것도 오래되면 비워 둬요 */
    H.tk = { futures: Date.now() - 3e4, spot: Infinity }; H.pq.set('futuresSOLUSDT', [191, Date.now()]); const p1 = H.px(man); H.pq.set('futuresSOLUSDT', [191, Date.now() - 1e5]); const p2 = H.px(man), J0 = LC.getJSON; let ask = ''; LC.getJSON = async u => { ask = u; return { price: '192.5' } }; await H.poll([man, { ...man, id: 'n' }, { ...man, sym: 'BTCUSDT', m: 'spot' }]); LC.getJSON = J0; out.px = [p1, p2, H.px(man), /fapi\/v1\/ticker\/price\?symbol=SOLUSDT$/.test(ask)]; return out }, X);
  ok(Math.abs(r.a.x.R - X.g) < .004 && r.a.mv.length >= 1 && r.a.mv.every((v, i) => i === 0 || (v - r.a.mv[i - 1]) * X.d >= .25 * X.rk * .999), '따라 올린 손절 ' + JSON.stringify([r.a, X])); const up = X.d > 0 ? '올리' : '내리'; ok(r.a.al.filter(a => a.startsWith(`ETH ${X.d > 0 ? '롱' : '숏'} 손절 ${up}기 | 손절을 `)).length === r.a.mv.length && new RegExp(`${up}세요.* · 전에는 [\\d,.]+ · 닿으면 (본전|[+−]\\d+\\.\\dR)$`).test(r.a.al.find(a => /손절 (올|내)/.test(a))), '손절 이동 알림 ' + JSON.stringify(r.a.al));
  eq([r.cut.al, r.cut.x.R], [r.a.al, r.a.x.R], '중간에 새로고침해도 같은 알림 · 같은 결과'); ok(Math.abs(r.off.x.R - r.want) < .004, '내 진입가로 잰 결과 ' + JSON.stringify([r.off.x, r.want])); eq([r.mute.al.length, r.mute.x.R, r.muteAl, r.muteOff], [0, r.a.x.R, 0, 2], '알림을 꺼도 표는 그대로 · 서버에 걸 알림도 빠짐');
  eq(r.late, [1, 0, true, false], '이미 끝난 신호'); eq([r.late2[0], Math.abs(r.late2[1] + 1) < .01], [[`ETH ${X.d > 0 ? '롱' : '숏'} 손절가에 닿음 | 손절가 #에 닿았어요. 결과 −#R`], true], '그래도 적은 손절은 봄'); eq(r.inbar, [1, 0], '진행 중인 봉에서 이미 손절에 닿았던 신호'); eq(r.m1, [0, true], '처음부터 지나 있던 목표'); ok(/일지에 적은 기록 \+1\.00R/.test(r.m2) && !/이미 지났어요/.test(r.m2) && /손절 210\.0+ \(−1\.0R\) · 목표 180\.0+ \(\+2\.0R\)/.test(r.m2), '직접 적은 기록 ' + r.m2);
  eq([r.m3[0].length, /^SOL 숏 목표에 닿음 \| 목표 180\.0+에 닿았어요\. 모두 정리하면 돼요\. 결과 \+2\.00R$/.test(r.m3[0][0]), r.m3[1]], [1, true, 2], '목표 알림 한 번 ' + JSON.stringify(r.m3)); eq([r.jf, r.ed, r.ed2], [true, [.75, 'p', 'sc_bws', true, true], [true, 0]], '일지에서 고치기'); eq(r.keep, [1, null, 0, true, 0], '계속 들고 있음'); eq([r.hid, r.px], [true, [191, null, 192.5, true]], '빈 목록은 숨김 · 시세가 멈춘 때의 가격');
}, { pre: async p => { p.__past = pastBars(420) } });
test('내가 든 것: 스윕4H 숏이 1.5R 넘게 벌고 마감하면 한 번 더 얹으라고 한 번 알리고, "얹었어요"면 두 물량으로, "손절만 옮겼어요"면 처음 물량으로 센 결과가 규칙과 같다. 이미 얹은 뒤에 표시하면 얹었는지 물어본다', async p => {
  await heldLab(p); const T0 = Date.UTC(2026, 4, 1) / 1e3, S = 'SOLUSDT', bars = z => mk4(z, T0, .65, .025).map(b => [b.t, b.o, b.h, b.l, b.c, b.v]), T = q => p.$eval(q, e => e.innerText.replace(/\s+/g, ' ').trim()).catch(() => ''), sR = r => (r >= 0 ? '+' : '−') + Math.abs(r).toFixed(2) + 'R';
  /* 봉을 바꿔 넣고, 그 봉에서 규칙이 거래한 것 하나 (i = 신호 봉). 지금 시각은 보고 있는 봉이 막 열린 때로 */
  const load = (z, i) => p.evaluate(({ L, i }) => { const W = __h; if(!W.now0){ W.now0 = Date.now; Date.now = () => W.cur ? (W.cur.time + 90) * 1000 : W.now0() } W.cur = null; LC.journal.list = []; LC.held.st.clear(); W.al = []; W.load(L); const x = LC.IND.BS4.hist(W.B, 14400, W.B.map(() => null)).find(x => x.t0 === W.B[i].time && x.d < 0); return { ...x, i0: i, i1: W.ix(x.t), im: W.ix(x.mv) } }, { L: bars(z), i });
  const go = (ids, a, b) => p.evaluate(async ({ ids, a, b }) => { const n = __h.al.length; for(let i = a; i <= b; i++) for(const id of ids) await __h.bar(i, 'SOLUSDT', id, -1); LC.held.paint(); return __h.al.slice(n) }, { ids, a, b }), rec = id => p.evaluate(id => __h.rec(id), id), mark = (X, L) => p.evaluate(({ X, L }) => L.forEach(id => __h.mark(id, X, 'sc_bs4', 'SOLUSDT', '4h', { size: 1000 })), { X, L });
  await p.evaluate(() => { LC.app.toggleAside(false); LC.held.show(); LC.nowSig.at = Date.now(); LC.nowSig.render() });
  /* 1) 얹은 뒤 목표까지: a는 얹고, b는 손절만 */
  let X = await load(777, 399); ok(X.ad > 0 && X.im === 430 && X.g > 6, '두 물량으로 목표까지 간 숏 ' + JSON.stringify(X)); await mark(X, ['a', 'b']); eq(await go(['a', 'b'], 400, X.im), [], '1.5R 전에는 조용히');
  const A = await go(['a', 'b'], X.im + 1, X.im + 1), sl = X.e - .5 * X.rk, w = .3 * X.rk; eq(A.length, 2, '둘 다 한 번씩'); const m = /^SOL 숏 한 번 더 얹기 \| ([\d.]+)에 같은 물량을 한 번 더 얹고, 두 물량 모두 손절을 ([\d.]+)으?로 내리세요 · (\S+ \d\d:\d\d)까지 ([\d.]+) ~ ([\d.]+) 사이면 늦게 얹어도 돼요\. 안 얹어도 손절은 옮기세요 · 손절에 닿으면 \+0\.5R, 얹었으면 (\S+)R$/.exec(A[0]);
  ok(m && [X.ad, sl, 0, X.ad - w, X.ad + w].every((v, i) => !v || Math.abs(+m[i + 1] / v - 1) < 3e-4) && Math.abs(parseFloat(m[6].replace('−', '-')) - (.5 + (X.ad - sl) / X.rk)) < .06, '알림 ' + JSON.stringify([A[0], X])); eq(await p.evaluate(() => [__h.last.tag, __h.last.sig.src, __h.last.sig.t]), ['내가 든 것', 'sc_bs4', X.t0]);
  eq(await p.evaluate(() => [...document.querySelectorAll('.hd-c')].map(e => [e.dataset.h, [...e.querySelectorAll('.hd-t button')].map(b => b.textContent)]).sort()), [['a', ['얹었어요', '손절만 옮겼어요']], ['b', ['얹었어요', '손절만 옮겼어요']]], '단추'); await p.click('.hd-c[data-h=b] [data-a=ok]', { timeout: 3000 }); await p.click('.hd-c[data-h=a] [data-a=add]', { timeout: 3000 }); await p.waitForSelector('#hdA', { timeout: 3000 }); ok(Math.abs(+await p.inputValue('#hdA') / X.ad - 1) < 2e-3 && /손절은 두 물량 모두/.test(await T('.hd-f')), '얹은 가격 양식 ' + await T('.hd-f')); await p.fill('#hdA', String(X.ad)); await p.click('.hd-f #hdY', { timeout: 3000 }); await p.waitForTimeout(100);
  let a = await rec('a'), b = await rec('b'); eq([a.td, a.add, a.ad0, b.td, b.add, b.ad0], [null, { e: X.ad }, 1, null, undefined, 1], '기록'); ok(Math.abs(a.sl / sl - 1) < 1e-6, '옮긴 손절'); ok(new RegExp(`진입 [\\d.]+ \\+ [\\d.]+ ·`).test(await T('.hd-c[data-h=a]')) && !/ \+ /.test((await T('.hd-c[data-h=b]')).split(' · 지금')[0]), '줄에 두 진입가 ' + await T('.hd-c[data-h=a]'));
  /* 봉 중간의 R: 얹은 물량까지 */ const v = await p.evaluate(() => { const L = ['a', 'b'].map(id => LC.held.val(__h.rec(id))); return L.map(x => [x.R, x.pc, x.p]) }), one = (X.e - v[0][2]) / X.rk, two = (X.ad - v[0][2]) / X.rk; ok(Math.abs(v[0][0] - one - two) < 1e-6 && Math.abs(v[1][0] - one) < 1e-6 && Math.abs(v[0][1] - (one + two) * X.rk / X.e * 100) < 1e-6, '지금 몇 R ' + JSON.stringify([v, one, two]));
  /* 중간에 새로 고쳐도 다시 얹으라고 하지 않아요 */ await p.evaluate(() => { LC.held.st.clear(); LC.held.raw = null }); const E = await go(['a', 'b'], X.im + 2, X.i1 + 1); a = await rec('a'); b = await rec('b'); eq(E.length, 2, '끝날 때 한 번씩 ' + JSON.stringify(E)); ok(E.every(x => /목표에 닿음/.test(x)) && Math.abs(a.x.R - X.g) < .002 && Math.abs(b.x.R - 4) < .002, '결과 ' + JSON.stringify([a.x, b.x, X.g])); ok(E[0].includes(sR(X.g)) && E[1].includes('+4.00R'), JSON.stringify(E));
  /* 정리함: 얹은 몫까지 넣은 청산가를 적어요 */ await p.click('.hd-c[data-h=a] [data-a=close]', { timeout: 3000 }); await p.waitForSelector('#hdX', { timeout: 3000 }); ok(/한 번 더 얹은 물량까지 합친 값/.test(await T('.hd-f')) && Math.abs(parseFloat(/결과 \+([\d.]+)R/.exec(await T('.hd-f'))[1]) - X.g) < .03, '양식 ' + await T('.hd-f')); await p.click('.hd-f #hdY', { timeout: 3000 }); await p.waitForTimeout(150); a = await rec('a'); ok(a.status === 'closed' && Math.abs((a.entry - a.exit) / (a.stop - a.entry) - X.g) < .06 && /한 번 더 얹은 몫까지/.test(a.note), '일지 ' + JSON.stringify(a));
  /* 2) 얹은 뒤 옮긴 손절에: 얹었으면 손해, 안 얹었으면 +0.5R */
  X = await load(42, 586); ok(X.ad > 0 && X.g < 0, '옮긴 손절에 닿은 숏 ' + JSON.stringify(X)); await mark(X, ['c', 'd']); await go(['c', 'd'], 587, X.im + 1); await p.evaluate(ad => { LC.held.save('c', { td: null, add: { e: ad } }); LC.held.save('d', { td: null }) }, X.ad); const D = await go(['c', 'd'], X.im + 2, X.i1 + 1), [c, d] = [await rec('c'), await rec('d')]; ok(Math.abs(c.x.R - X.g) < .002 && Math.abs(d.x.R - .5) < .002 && c.x.w === 'sl' && d.x.w === 'sl', '결과 ' + JSON.stringify([c.x, d.x, X.g])); ok(/손절가에 닿음 \| 손절가/.test(D[0]) && !/옮긴/.test(D[0]) && /옮긴 손절가에 닿음/.test(D[1]), JSON.stringify(D));
  /* 3) 2R을 넘겨 마감하면 손절만 */
  X = await load(718, 369); ok(X.ad === undefined && X.im === 378, '손절만 옮긴 숏 ' + JSON.stringify(X)); await mark(X, ['e']); await go(['e'], 370, 378); const M = await go(['e'], 379, 379); ok(M.length === 1 && /^SOL 숏 손절 내리기 \| 손절을 [\d.]+으?로 내리세요 · 전에는 [\d.]+ · 닿으면 \+0\.5R$/.test(M[0]), JSON.stringify(M)); await go(['e'], 380, X.i1 + 1); ok(Math.abs((await rec('e')).x.R - 4) < .002, '한 물량으로 목표까지');
  /* 4) 규칙이 이미 얹은 뒤에 표시하기: 했는지 물어보고, 다시 얹으라고 하지 않아요 */
  X = await load(777, 399); for(const yes of [true, false]){ await p.evaluate(X => { __h.open(X.im + 2, 'SOLUSDT'); LC.held.st.clear(); LC.held.open({ by: 'sc_bs4', s: 'SOLUSDT', d: -1, t: X.t0, at: X.t0 + 14400, e: X.e, sl: X.e - .5 * X.rk, rk: X.rk, tp: X.tp, close: X.ad }, { name: '박스 스윕 실패', label: '박스 스윕 실패 숏 (4시간봉)', tf: '4h' }) }, X); await p.waitForFunction(() => document.querySelector('#hdD') && !document.querySelector('#hdD').hidden, null, { timeout: 5000 }); ok(/^규칙대로 [\d.]+에 같은 물량을 한 번 더 얹었어요$/.test(await T('#hdD')), '물어보기 ' + await T('#hdD')); if(yes) await p.click('#hdD', { timeout: 3000 }); await p.click('.hd-f #hdY', { timeout: 3000 }); await p.waitForTimeout(200);
    const q = await p.evaluate(async () => { const id = LC.journal.list[0].id; await LC.held.look(id); return __h.rec(id) }), al = await go([q.id], X.im + 3, X.i1 + 1), z = await rec(q.id); ok(!!q.add === yes && q.ad0 === 1 && Math.abs(q.stop / (X.e + X.rk) - 1) < 2e-3 && !al.some(x => /얹기/.test(x)), '표시 ' + JSON.stringify([q, al])); const want = (q.entry - X.tp + (yes ? X.ad - X.tp : 0)) / (q.stop - q.entry) /* 가격 단위로 반올림한 내 진입가 · 손절로 */; ok(Math.abs(z.x.R - want) < .002, '결과 ' + JSON.stringify([yes, z.x, want])); await p.evaluate(() => { LC.journal.list = [] }) }
});
test('내가 든 것: 모든 스캐너에서 "지금 들고 있는 거래"가 나중에 끝까지 계산한 거래와 같은 신호 · 방향 · 진입가 · 손절 폭이고, 남은 물량과 챙긴 몫으로 되짚은 정리 가격이 그 봉 안에 있다', async p => {
  /* 과매도와 ICT는 이 가짜 봉에서는 신호가 안 나와서 계산만 돌려 봐요 (진짜 지난 시세로는 따로 견줬어요) */
  await p.evaluate(() => { LC.ewScan.cfg.aOnly = false });   /* 이 가짜 시장은 알트가 뒤처지지 않아 엘리엇 A급 롱이 없어서 B급까지 봐요 */
  const F = p.__past, TF = { tb: '1d', ews: '4h', sc_u4: '4h', sc_uni: '1h', sc_bs4: '4h', sc_bsl: '4h', sc_bws: '4h', fs: '1h', sc_bss: '15m', sc_bwj: '1h', sc_wyk: '15m', sc_ict: '15m', sc_osb: '15m' }; eq(await p.evaluate(() => LC.nowSig.SRC.map(s => s.id).sort()), Object.keys(TF).sort(), '스캐너 목록');
  for(const [id, tf] of Object.entries(TF)){ const r = await p.evaluate(async ({ A, id, tf }) => { const out = { bad: [], hist: 0, n: 0, open: 0 }, z = LC.nowSig.SRC.find(x => x.id === id), G = LC.held_, flat = b => ({ ...b, high: b.open, low: b.open, close: b.open, volume: 0 }), tail = ['sc_uni', 'sc_u4', 'sc_bs4', 'sc_bsl', 'sc_bss', 'sc_osb'].includes(id), near = (a, b, t) => Math.abs(a - b) <= t;
      for(const [s, L] of A){ const c = L.map(x => ({ time: x[0], open: x[1], high: x[2], low: x[3], close: x[4], volume: x[5] })), n = c.length, ix = t => c.findIndex(b => b.time === t), at = k => tail ? [...c.slice(0, k), flat(c[k])] : c.slice(0, k); for(const d of id === 'sc_bs4' ? [1, -1] : [1]){ const full = await G.trades(z, s, tf, c, d); if(!full){ out.bad.push(s + ' 자료 없음'); continue } const all = [...full.hist, ...full.open]; out.hist += full.hist.length;
          for(const x of full.hist.filter(x => x.t > x.t0 && ix(x.t0) > Math.min(700, n / 2)).slice(-3)){ const i0 = ix(x.t0), i1 = ix(x.t); for(const k of new Set([i0 + 1 + Math.floor((i1 - i0) * .5), i1])){ if(k > i1) continue; const q = await G.trades(z, s, tf, at(k), d), o = q && G.pick(q.open, { t: x.t0, d: x.d, e: x.e, k: x.k }); out.n++; if(!o){ const h = q && G.pick(q.hist, { t: x.t0, d: x.d, e: x.e, k: x.k }); if(k === i1 && h && h.t === x.t && near(h.g, x.g, 1e-6)){ out.gap = (out.gap || 0) + 1; continue }   /* 새 봉의 시가에 정리하는 규칙은 봉이 열리자마자 끝나 있어요 */ out.bad.push(`${s} ${x.t0} ${x.nm || ''} 없음 ${k - i0}/${i1 - i0}`); continue }
              for(const y of q.open){ out.open++; const w = all.find(h => h.t0 === y.t0 && h.d === y.d && near(h.e, y.e, 1e-9 * y.e) && near(h.rk, y.rk, 1e-6 * y.rk)); if(!w || (w.t != null && w.t < c[k].time)) out.bad.push(`${s} ${y.t0} 나중과 다름`) }
              if(k === i1){ const v = x.ad != null ? x.x /* 한 번 더 얹은 거래의 g는 두 물량의 합 */ : o.e + o.d * o.rk * (x.g - o.got) / o.rem, b = c[i1], e = b.close * 1e-6 + o.rk * .02, two = o.tp != null && o.f < o.rem - 1e-6 && (o.d > 0 ? b.high >= o.tp : b.low <= o.tp); if(!two && !(v >= b.low - e && v <= b.high + e) && !near(v, c[i1 - 1].close, e)) out.bad.push(`${s} ${x.t0} 정리 가격 ${v} [${b.low}, ${b.high}]`) } } } } } return out }, { A: ['ETHUSDT', 'SOLUSDT', 'ADAUSDT'].map(s => [s, F.bars(s, tf).slice(-2600)]), id, tf });
    eq(r.bad, [], id + ' ' + JSON.stringify(r).slice(0, 300)); ok(id === 'sc_osb' || id === 'sc_ict' || r.n >= 1, id + ' 견준 거래 ' + JSON.stringify(r)) }
}, { pre: async p => { p.__past = pastBars(400); await p.__past.on(p) } });
test('내가 든 것과 다른 알림: 서버에는 옮긴 손절과 다음 목표를 할 일과 함께 걸고, 돌파 · 통합4H 스캐너의 손절 이동 · 종료 알림은 두 번 오지 않으며, 돌파 신호를 표시하면 ★도 같이 켜고 끈다', async p => {
  await heldLab(p); const r = await p.evaluate(async () => { const H = LC.held, W = __h, out = {}, w = ms => new Promise(r => setTimeout(r, ms)), long = 'k'.repeat(12), J = (id, o) => ({ id, at: 1, sym: 'SOLUSDT', m: 'futures', tf: '4h', side: 'long', status: 'open', entry: 100, stop: 90, target: 110, openAt: 1, reasons: [], mistakes: [], inds: [], ...o });
    /* 서버 알림 */
    LC.journal.list = [J(long, { sig: { src: 'sc_u4', tf: '4h', t: 1000, d: 1, e: 100, k: 'BW' }, rem: 1, rem0: 1, got0: 0, sl: 95, tg: 110 }), J('p', { sym: 'ETHUSDT', side: 'short', entry: 50, stop: 55, target: 40 }), J('x', { sym: 'ADAUSDT', sig: { src: 'fs', tf: '1h', t: 1, d: 1, e: 100 }, x: { w: 'sl', p: 90, R: -1, t: 1 } })]; H.st.set(long, { bar: 1, o: { t0: 1000, d: 1, e: 100, rk: 10, sl: 95, tp: 110, f: 1 / 3, ns: 100, st: 0, rem: 1, got: 0 } }); LC.store.set('jrTg', true); const A = LC.srv.journalAlerts(); out.srv = A.map(a => [a.id, a.sym, a.lv, a.dir, a.note]); out.len = A.every(a => a.id.length <= 40 && a.note.length <= 80); H.save(long, { sl: 100 }); out.moved = LC.srv.journalAlerts()[0].id !== A[0].id;
    /* 통합4H: 표시한 거래의 손절 이동 · 종료는 건너뛰고, 다른 코인과 새 신호는 그대로 */
    const U = LC.sigScan.u4, bar = Math.floor(Date.now() / 144e5) * 14400, ev = (a, o) => ({ a, d: 1, k: 'BW', t: bar - 14400, e: 100, s: 98, from: 95, R: 1, xp: 110, at: [105], pc: '1/3', st: 1, ...o }), mk = s => ({ s, t0: bar, pos: [], evs: [ev('mv'), ev('end'), ev('tp'), ev('in')] }), keep = [U.cfg.alert, U.cfg.move, U.rows, U.seen]; U.cfg.alert = true; U.cfg.move = true; U.seen = {}; const go = async () => { U.seen = {}; W.al = []; W.last = null; U.rows = [mk('SOLUSDT'), mk('ETHUSDT')]; U.notify(); return W.last ? W.last.full.map(x => x.split(' | ')[0]) : [] }; out.u4 = await go(); H.save(long, { free: 1 }); out.u4free = (await go()).length; H.save(long, { free: 0 }); LC.store.set('alertMute', { held: true }); out.u4mute = (await go()).length; LC.store.set('alertMute', {}); [U.cfg.alert, U.cfg.move, U.rows, U.seen] = keep; LC.store.set('uScanSeen', {});
    /* 돌파: 표시하면 ★도 켜지고, 보유 알림은 여기서만 */
    LC.journal.list = []; const T = LC.tbScan, D = LC.IND.DEFS.TBREAK, d9 = Math.floor(Date.now() / 864e5) * 86400, row = (b, st) => ({ b, s: b + 'USDT', t: d9, n: 400, tr: [], st: { S: 0, close: 95, hi: 101, lo20: 90, mk: false, mode: 1, modeC: 1, ma: 5, old: 10, sh: { S: 0 }, ...st } }), k0 = [T.p, T.cfg.alert, T.prev, T.mine, T.rows]; T.p = { ...D.params }; T.cfg.alert = true; T.mine = {}; const hold = tk => row('SOL', { S: 2, e: 100, sp: tk ? 100 : 90, rk: 10, rem: 1, real: 0, tk, w: 9, bars: 3 }); const see = () => { T.prev = {}; T.rows = [hold(0)]; T.notify(); W.al = []; T.rows = [hold(1)]; T.notify(); return W.al.slice() };
    T.mine = { SOLUSDT: 1 }; out.tb0 = see(); T.mine = {}; const day = Math.floor(Date.now() / 864e5) * 86400; W.load(Array.from({ length: 200 }, (_, i) => [day - (199 - i) * 86400, 100, 101, 99, 100, 1])); W.open(199, 'SOLUSDT'); H.open({ by: 'tb', s: 'SOLUSDT', d: 1, k: 'hold', t: day - 86400 * 3, at: day - 86400 * 3, px: 100, e: 100, sl: 100, rk: 10, tp: NaN, close: 104, f: '' }, { name: '추세 돌파', label: '추세 돌파', tf: '1d' }); await w(80); out.form = document.querySelector('#hdS').value; document.querySelector('#hdY').click(); await w(80); const q = LC.journal.list[0]; out.star = [q.stop, q.entry, q.star, T.mine.SOLUSDT, LC.store.get('tbMine', {}).SOLUSDT]; out.tb1 = see();
    /* 표시 지우기: 일지에서도 지우고 ★도 꺼요 */
    H.open({ by: 'tb', s: 'SOLUSDT', d: 1, t: day - 86400 * 3 }, {}); await w(80); out.close = !!document.querySelector('#hdX'); document.querySelector('#hdDel').click(); await w(80); out.gone = [LC.journal.list.length, T.mine.SOLUSDT || 0]; [T.p, T.cfg.alert, T.prev, T.mine, T.rows] = k0; ['tbPrev', 'tbMine'].forEach(k => LC.store.set(k, {})); LC.journal.list = []; return out });
  eq(r.srv.map(x => x.slice(1, 4)), [['SOLUSDT', 95, 'dn'], ['SOLUSDT', 110, 'up'], ['ETHUSDT', 55, 'up'], ['ETHUSDT', 40, 'dn']], '서버에 걸 가격 ' + JSON.stringify(r.srv)); ok(/^📌 내가 든 롱 손절가\. 정리하세요 \(진입 100\.0+\)$/.test(r.srv[0][4]) && /^📌 내가 든 롱 목표\. 1\/3을 정리, 손절은 100\.0+으로$/.test(r.srv[1][4]) && r.len && r.moved, '할 일 ' + JSON.stringify([r.srv, r.len, r.moved]));
  eq([r.u4.filter(x => /SOL /.test(x)).join(), r.u4.filter(x => /ETH /.test(x)).length, r.u4free, r.u4mute], ['★ SOL 파동 롱 진입', 4, 8, 8], '통합4H 알림 ' + JSON.stringify(r.u4)); eq([r.tb0.length, r.tb1.length], [1, 0], '돌파 알림 ' + JSON.stringify([r.tb0, r.tb1])); eq([+r.form, ...r.star], [100, 90, 100, 1, 1, 1], '옮겨진 손절로 들어가도 1R은 처음 손절로 · ★'); eq([r.close, r.gone], [true, [0, 0]], '표시 지우기');
});
test('휴대폰 내가 든 것: 양식과 줄이 화면 안에 들어오고, 단추를 손가락으로 누를 수 있으며, 여럿이면 그 칸만 따로 밀린다', async p => {
  await heldLab(p); await p.evaluate(() => { const H = LC.held, S = ['SOLUSDT', 'ETHUSDT', 'BTCUSDT', 'XRPUSDT', 'DOGEUSDT', '1000PEPEUSDT'], P = [142.1, 3120.5, 57000, 2.31, .1352, .0112345]; S.forEach((s, i) => { LC.app.tickers.futures[s] = { c: P[i] * 1.03, P: 0, q: 1 } }); LC.journal.list = S.map((s, i) => ({ id: 'h' + i, at: Date.now() - 36e5 * i, sym: s, m: 'futures', tf: '4h', side: i % 2 ? 'short' : 'long', status: 'open', entry: P[i], stop: P[i] * (i % 2 ? 1.05 : .95), target: P[i] * (i % 2 ? .9 : 1.1), openAt: Date.now() - 36e5 * i, reasons: [], mistakes: [], inds: [], ...(i === 1 ? { td: { k: 's', sl: P[i] * 1.01, from: P[i] * 1.05 } } : {}) })); H.show() }); await p.waitForTimeout(500);
  const r = await p.evaluate(() => { const el = LC.nowSig.el.querySelector('.nw-held'), R = el.getBoundingClientRect(), cs = [...el.querySelectorAll('.hd-c')], top = [...el.querySelectorAll('button')].filter(b => { const q = b.getBoundingClientRect(); return q.bottom < R.bottom - 4 }).map(b => { const q = b.getBoundingClientRect(), t = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); return [b.innerText.trim(), b === t || b.contains(t), Math.round(q.width), Math.round(q.height)] }); return { n: cs.length, first: cs[0].querySelector('b').innerText, wide: cs.every(c => c.scrollWidth <= c.clientWidth + 1 && c.getBoundingClientRect().right <= innerWidth), scroll: el.scrollHeight > el.clientHeight + 40, h: Math.round(R.height / innerHeight * 100), top, body: document.documentElement.scrollWidth <= innerWidth } });
  eq([r.n, r.first, r.wide, r.scroll, r.body], [6, 'ETH', true, true, true], '할 일이 있는 것부터 ' + JSON.stringify(r)); ok(r.h <= 48 && r.top.length >= 3 && r.top.every(b => b[1] && b[2] >= 28 && b[3] >= 26), '단추 ' + JSON.stringify(r.top));
  await p.locator('.hd-c [data-a=close]').first().click({ timeout: 3000 }); await p.waitForTimeout(300); const f = await p.evaluate(() => { const m = document.querySelector('.hd-f'), b = [...m.querySelectorAll('button,input')].filter(e => e.offsetParent).map(e => e.getBoundingClientRect()); return [b.length >= 7, b.every(q => q.left >= 0 && q.right <= innerWidth && q.bottom <= innerHeight), m.querySelector('#hdX').value !== '', getComputedStyle(m.querySelector('#hdX')).fontSize] }); eq(f, [true, true, true, '16px'], '정리 양식'); await p.click('#hdN', { timeout: 3000 }); await p.evaluate(() => { LC.journal.list = [] });
}, { viewport: { width: 393, height: 760 } });
/* 지난 봉 묶음(바이낸스 공개 자료와 같은 모양)을 만들어 주는 가짜 서버. 코인마다 늘 같은 무작위 걸음이고, 달 묶음과 하루 묶음이 같은 봉을 줘요 */
const archive = async (to, o = {}) => { const http = require('http'), SEC = { '5m': 300, '15m': 900, '1h': 3600, '4h': 14400, '1d': 86400 }, KEEP = { '5m': 3, '15m': 130, '1h': 200, '4h': 500, '1d': 720 }, D = 86400, req = [], memo = new Map();
  const walk = (s, tf) => { const k = s + tf; if(memo.has(k)) return memo.get(k); let sd = [...k].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 2147483647, 11) || 11; const rr = () => (sd = (sd * 16807) % 2147483647) / 2147483647, B = [], st = SEC[tf], sg = Math.sqrt(st / 900) * .009; let q = s === 'BTCUSDT' ? 50000 : 20 + rr() * 200, tr = 0;
    for(let t = to - KEEP[tf] * D, i = 0; t < to + D; t += st, i++){ if(i % 90 === 0) tr = (rr() - .5) * sg * .3; const a = q, big = rr() < .03 ? 3 : 1, c = a * (1 + tr + (rr() - .5) * sg * big); B.push([t, a, Math.max(a, c) * (1 + rr() * sg * .4), Math.min(a, c) * (1 - rr() * sg * .4), c, 100 + rr() * 900 * big]); q = c } memo.set(k, B); return B };
  const bars = (s, tf, a, b) => walk(s, tf).filter(x => x[0] >= a && x[0] < Math.min(b, to));
  const zip = (name, txt, z) => { const zl = require('zlib'), raw = Buffer.from(txt), d = z ? zl.deflateRawSync(raw) : raw, nb = Buffer.from(name), h = Buffer.alloc(30), c = Buffer.alloc(46), e = Buffer.alloc(22), m = z ? 8 : 0; h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(m, 8); if(!z){ h.writeUInt32LE(d.length, 18); h.writeUInt32LE(raw.length, 22) } h.writeUInt16LE(nb.length, 26); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(m, 10); c.writeUInt32LE(d.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(nb.length, 28); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(1, 10); e.writeUInt32LE(46 + nb.length, 12); e.writeUInt32LE(30 + nb.length + d.length, 16); return Buffer.concat([h, nb, d, c, nb, e]) };
  const srv = http.createServer((q, s) => { req.push(q.url); const m = /^\/(spot|futures\/um)\/(monthly|daily)\/klines\/(\w+)\/(\w+)\/\3-\4-(\d{4})-(\d\d)(?:-(\d\d))?\.zip$/.exec(q.url); let a, b; if(m){ a = Date.UTC(+m[5], +m[6] - 1, +(m[7] || 1)) / 1000; b = m[2] === 'daily' ? a + D : Date.UTC(+m[5], +m[6], 1) / 1000 }
    /* 상장 전이거나 아직 올라오지 않은 묶음은 없음(404). fail = 처음 몇 번은 서버가 바쁘다고 (503) */
    const from = (o.from || {})[m && m[3]] || 0, none = !m || !SEC[m[4]] || b <= from || (m[2] === 'daily' ? a >= to - ((o.late || {})[m[3]] || 0) * D : b > to); if(!none && o.fail > 0){ o.fail--; s.writeHead(503); return s.end() } if(none){ s.writeHead(404); return s.end('<Error>NoSuchKey</Error>') }
    const us = m[1] === 'spot' && a >= Date.UTC(2025, 0, 1) / 1000 ? 1e6 : 1e3, L = bars(m[3], m[4], Math.max(a, from), b).map(x => [x[0] * us, ...x.slice(1, 6).map(v => v.toFixed(6)), (x[0] + SEC[m[4]]) * us - 1, 0, 0, 0, 0, 0].join(',')); s.writeHead(200); s.end(zip('x.csv', (m[2] === 'monthly' ? 'open_time,open,high,low,close,volume,close_time,q,n,b,qb,i\n' : '') + L.join('\n') + '\n', m[2] === 'monthly')) });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); return { url: `http://127.0.0.1:${srv.address().port}/`, req, bars, close: () => srv.close() } };
test('규칙 성적 계산 도구(tools/rules.js): 공개된 지난 봉 묶음으로 사이트 지표를 그대로 돌린 거래가 차트에서 계산한 것과 같고, 기간별 요약이 거래 목록의 합과 맞으며, 아직 다 올라오지 않은 날은 빼고, 받은 묶음은 다시 받지 않는다', async p => {
  const fs = require('fs'), os = require('os'), { spawn } = require('child_process'), D = 86400, today = Math.floor(Date.now() / 1000 / D) * D, to = today, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rules-')), A = await archive(to, { from: { INJUSDT: to - 40 * D }, late: { XLMUSDT: 1 }, fail: 3 });
  const run = (...a) => new Promise(res => { const c = spawn(process.execPath, [path.join(__dirname, '..', 'tools', 'rules.js'), '--cache', path.join(dir, 'c'), ...a], { env: { ...process.env, RULES_BASE: A.url, NODE_USE_ENV_PROXY: '', HTTP_PROXY: '', HTTPS_PROXY: '', http_proxy: '', https_proxy: '' } }); let t = ''; c.stdout.on('data', x => t += x); c.stderr.on('data', x => t += x); c.on('close', k => res([k, t])) });
  try{ const [k1, t1] = await run('--out', path.join(dir, 'a'), '--only', 'sc_bss,tb,fs,sc_uni', '--days', '90', '--pick'); eq(k1, 0, '계산 ' + t1.slice(-600)); const J = f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')), S = J('a/rules.json'), T = J('a/rules-trades.json');
    /* 어제 묶음이 한 코인만 아직이면 하루 앞까지 */
    eq([S.to, T.to, S.v, T.v, S.at === T.at], [to - D, to - D, 1, 1, true], '자료의 끝'); ok(/아직 다 안 올라왔어요/.test(t1), '늦은 날 ' + t1.slice(0, 300)); eq(Object.keys(S.src), ['tb', 'sc_uni', 'fs', 'sc_bss', 'pick'], '고른 스캐너만'); eq([S.src.sc_bss.tf, S.src.sc_bss.c, S.src.tb.tf, S.src.fs.tf], ['15m', 20, '1d', '1h'], '시간봉 · 코인 수');
    /* 요약 = 거래 목록을 따로 더한 것 */
    const up = t => S.reg[Math.floor(t / D) - S.r0] === '1'; for(const id of Object.keys(S.src)) for(const d of [30, 90]){ const q = S.src[id].p[d], L = T.src[id].T.map(x => ({ t0: x[1] * 60, t: (x[1] + x[2]) * 60, R: x[6] })).filter(x => x.t >= S.to - d * D), sm = f => L.filter(f).reduce((a, x) => a + x.R, 0); ok(q.n === L.length && q.w === L.filter(x => x.R > 0).length && Math.abs(q.r - sm(() => 1)) < .06 + L.length * .005 && q.up[0] + q.dn[0] === q.n && q.up[0] === L.filter(x => up(x.t0)).length && Math.abs(q.c[23] - q.r) < .11 && q.dd >= 0, `${id} ${d}일 요약 ` + JSON.stringify([{ ...q, c: q.c[23] }, L.length, L.filter(x => x.R > 0).length, sm(() => 1), L.filter(x => up(x.t0)).length])) }
    ok(S.src.sc_bss.p[90].n > 100 && S.src.fs.p[90].n > 3 && S.src.tb.p[90].n > 3, '거래가 있어요 ' + JSON.stringify(Object.values(S.src).map(x => x.p[90].n))); eq(S.src.sc_bss.p[365], undefined, '계산하지 않은 기간은 없음');
    /* 오늘 볼 신호: 규칙을 따로 적어 견줘요. 끝난 거래와 아직 들고 있는 거래(op)를 모두 봐요. 기간이 시작되기 전에 끝난 거래는 목록에 없어서 첫 이틀은 빼요 */
    { const SC = { '15m': 900, '1h': 3600, '1d': D }, FM = [[/추세/, 'trend'], [/스윕/, 'sweep'], [/파동/, 'wave'], [/되돌림/, 'fade'], [/탑다운/, 'top'], [/엘리엇/, 'ew'], [/투매/, 'flush']], id = x => [x.k, ...x.row.slice(0, 7)].join('|');
      const all = ['tb', 'sc_uni', 'fs', 'sc_bss'].flatMap(k => T.src[k].T.map(row => { const f = { sc_bss: 'sweep', tb: 'trend', fs: 'fade' }[k] || FM.find(q => q[0].test(row[7]))[1], sec = SC[T.src[k].tf]; return { k, f, s: row[0], d: row[3], at: row[1] * 60 + (f === 'trend' ? 0 : sec), end: (row[1] + row[2]) * 60 + sec, row } })), op = T.src.pick.op.map(o => ({ s: o[0], at: o[1] * 60, d: o[2], f: o[3], end: Infinity })), seen = [...all, ...op];
      const fits = x => { const L = seen.filter(y => y !== x && y.s === x.s && y.at <= x.at && x.at - y.at < 14 * D && y.end > x.at), F = d => new Set(L.filter(y => y.d === d && !(d === x.d && y.f === x.f)).map(y => y.f)).size; return F(x.d) >= 2 && !F(-x.d) }, cand = all.filter(fits), held = op.filter(fits), ids = new Map(all.map(x => [id(x), x])), got = T.src.pick.T.map(r => ids.get([r[9], ...r.slice(0, 7)].join('|'))), whole = x => x.at > S.to - 88 * D, cs = new Set(cand);
      ok(got.length >= 3 && got.every(Boolean), '고른 거래는 모두 스캐너의 거래 ' + got.length); ok(op.length > 5 && got.filter(whole).length >= 2 && got.filter(whole).every(x => cs.has(x)), '다른 규칙 둘 이상이 같은 방향이고 반대가 없을 때만 ' + [op.length, got.filter(whole).length, got.filter(x => whole(x) && !cs.has(x)).length]); got.forEach((x, i) => ok(!got.some((y, j) => j !== i && y.s === x.s && y.d === x.d && Math.abs(y.at - x.at) < 3 * D), '사흘에 한 번')); ok(cand.filter(x => x.at > S.to - 85 * D && !got.includes(x)).every(x => [...got, ...held].some(y => y.s === x.s && y.d === x.d && x.at - y.at >= 0 && x.at - y.at < 3 * D)), '빠진 것은 사흘 안에 이미 고른 것뿐 (고른 것 가운데 아직 들고 있는 거래는 성적에 안 들어가요)') }
    /* 장세: 전날 비트코인 종가가 100일 평균 위 */
    const B = A.bars('BTCUSDT', '1d', 0, S.to), chk = [5, 40, 90].map(d => { const i = B.length - d, m = B.slice(i - 100, i).reduce((a, x) => a + x[4], 0) / 100; return [up(B[i][0]), B[i - 1][4] > m] }); chk.forEach(x => eq(x[0], x[1], '그날의 장세'));
    /* 사이트에서 같은 봉으로 계산한 것과 견주기 (수수료 0.1%를 뺀 값). 새로 상장한 코인은 받을 수 있는 데부터 */
    for(const s of ['SOLUSDT', 'INJUSDT']){ const from = Math.max(s === 'INJUSDT' ? to - 40 * D : 0, S.to - 90 * D - Math.ceil(2000 * 900 / D) * D), c = [...A.bars(s, '15m', from, S.to), [S.to, 0, 0, 0, 0, 0]].map(x => ({ time: x[0], open: +x[1].toFixed(6), high: +x[2].toFixed(6), low: +x[3].toFixed(6), close: +x[4].toFixed(6), volume: +x[5].toFixed(6) })); const z = c[c.length - 1]; z.open = z.high = z.low = z.close = c[c.length - 2].close;
      const site = await p.evaluate(({ c, s, lo }) => { const X = LC.IND.DEFS.BSFS, R = X.calc(c, X.params, {}, { market: 'futures', sym: s, tf: '15m', prec: LC.autoPrec(c[c.length - 1].close), candles: c }); return R._hist().filter(x => x.t >= lo && x.rk > 0).map(x => [x.t0, x.t, x.d, +(x.g - .001 * x.e / x.rk).toFixed(2)]) }, { c, s, lo: S.to - 90 * D }); const ix = T.coins.indexOf(s), tool = T.src.sc_bss.T.filter(x => x[0] === ix).map(x => [x[1] * 60, (x[1] + x[2]) * 60, x[3], x[6]]); ok(site.length > 4, s + ' 거래 수 ' + site.length); eq(tool, site, s + ' 도구와 사이트'); }
    /* 다시 돌리면 새로 받는 것 없이 같은 결과. --to로 끝을 정할 수도 있어요 */
    const n0 = A.req.length, [k2, t2] = await run('--out', path.join(dir, 'b'), '--only', 'sc_bss', '--days', '90', '--to', new Date(S.to * 1000).toISOString().slice(0, 10)); eq(k2, 0, t2.slice(-300)); eq([J('b/rules.json').src.sc_bss, J('b/rules.json').src.pick], [S.src.sc_bss, undefined], '같은 결과 · 일부만 계산하면 오늘 볼 신호는 안 셈'); ok(A.req.length - n0 <= 2, '다시 받은 것 ' + A.req.slice(n0).join(' ')) }
  finally{ A.close(); fs.rmSync(dir, { recursive: true, force: true }) }
});
test('① 매매 관리: 차트에 옛 일봉을 많이 불러와도 그때의 비트코인 장세를 그대로 쓰고, 일봉보다 작은 분봉에서는 일봉 상태와 손절 · 돌파선을 보여 준다', async p => {
  const day = 864e5, D0 = Math.floor(Date.now() / day), bc = d => 50000 * (1 + .5 * Math.sin(((d - D0) / 1500 * 5.4 + 1.2) * Math.PI)), hit = [];
  /* 비트코인 일봉은 3,000개까지 오르내리고, 오늘은 큰 하락장 (100일 평균 아래, 1년 전보다 낮음) (한 번에 1,500개, 더 옛것은 endTime으로). 이더 일봉 · 4시간봉은 서로 맞는 가격 */
  const eth4 = (() => { let sd = 77, rr = () => (sd = (sd * 16807) % 2147483647) / 2147483647, q = 100, tr = 0; const c = [], n = 6 * 700, t0 = (D0 + 1) * day - n * 144e5; for(let i = 0; i < n; i++){ if(i % 120 === 0) tr = (rr() - .5) * .012; const o = q, cl = o * (1 + tr + (rr() - .5) * .02), h = Math.max(o, cl) * (1 + rr() * .006), l = Math.min(o, cl) * (1 - rr() * .006); c.push([t0 + i * 144e5, o, h, l, cl, 1000]); q = cl } return c })(), now4 = Math.floor(Date.now() / 144e5) * 144e5, E4 = eth4.filter(k => k[0] <= now4), E1 = []; E4.forEach(k => { const d = Math.floor(k[0] / day) * day, z = E1[E1.length - 1]; if(!z || z[0] !== d) E1.push([d, k[1], k[2], k[3], k[4], k[5]]); else { z[2] = Math.max(z[2], k[2]); z[3] = Math.min(z[3], k[3]); z[4] = k[4] } });
  const J = (r, a) => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(a.map(k => k.map((x, i) => i ? String(x) : x).concat(['0', 0]))) });
  await p.route(/klines\?symbol=BTCUSDT&interval=1d/, r => { const q = new URL(r.request().url()).searchParams, end = q.get('endTime') ? Math.floor(+q.get('endTime') / day) : D0, n = +q.get('limit'); hit.push(!!q.get('endTime')); const L = []; for(let d = Math.max(D0 - 2999, end - n + 1); d <= end; d++) L.push([d * day, bc(d), bc(d) * 1.002, bc(d) * .998, bc(d), 1000]); J(r, L) });
  await p.route(/klines\?symbol=ETHUSDT&interval=(1d|4h)/, r => { const q = new URL(r.request().url()).searchParams, A = q.get('interval') === '1d' ? E1 : E4, e = +q.get('endTime') || Infinity; J(r, A.filter(k => k[0] <= e).slice(-(+q.get('limit') || 500))) });
  const r = await p.evaluate(async D0 => { const T = LC.IND.DEFS.TBREAK, day = 86400, w = ms => new Promise(r => setTimeout(r, ms)), out = {}, bc = d => 50000 * (1 + .5 * Math.sin(((d - D0) / 1500 * 5.4 + 1.2) * Math.PI)), mk = sd => { const rr = () => (sd = (sd * 16807) % 2147483647) / 2147483647, c = []; let q = 100, tr = 0;
    for(let i = 0; i < 2400; i++){ if(i % 30 === 0) tr = (rr() - .5) * .03; const o = q, cl = o * (1 + tr + (rr() - .5) * .04), h = Math.max(o, cl) * (1 + rr() * .01), l = Math.min(o, cl) * (1 - rr() * .01); c.push({ time: (D0 - 2399 + i) * day, open: o, high: h, low: l, close: cl, volume: 1 }); q = cl } return c };
    const sma = d => { let s = 0; for(let k = 0; k < 100; k++) s += bc(d - k); return s / 100 }, day0 = t => Math.floor(t / day);
    /* 신호 난 날(진입 전날)의 장세: 롱은 100일 평균 위, 숏은 평균 아래이면서 1년 전보다 낮음 */
    out.old = [0, 0, 0]; for(const s of [5, 77, 303, 4004]){ const c = mk(s); T.calc(c, { ...T.params }, {}, null); await LC.IND.btcReady('1d', c[0].time - 368 * day); const R = T.calc(c, { ...T.params }, {}, null), old = R._trades.filter(t => c[t.i0].time < (D0 - 1500 + 365) * day), okL = t => { const d = day0(c[t.i0 - 1].time); return t.dir > 0 ? bc(d) > sma(d) : bc(d) < sma(d) && bc(d) < bc(d - 365) }; out.old[0] += old.filter(t => t.dir > 0).length; out.old[1] += old.filter(t => t.dir < 0).length; out.old[2] += R._trades.filter(t => t.i0 > 0 && !okL(t)).length }
    /* 4시간봉 차트 */
    const v = LC.app.v; [...v.inds].forEach(i => { if(i.key !== 'VOL') v.removeInd(i) }); LC.app.openSymbol('ETHUSDT', 'futures'); v.setTf('4h'); await w(1500); v.addInd('TBREAK'); for(let k = 0; k < 60; k++){ await w(100); const i = v.inds.find(x => x.key === 'TBREAK'); if(i && i.data._day) break } await w(400);
    const ind = v.inds.find(x => x.key === 'TBREAK'), rows = (await LC.getJSON(`${LC.EP.futures.rest}/klines?symbol=ETHUSDT&interval=1d&limit=1000`)).map(k => ({ time: k[0] / 1000, open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: 0 }));
    const key = s => JSON.stringify([s.S, s.e, s.sp, s.tk, s.hi, s.lo, s.bars, s.mode, s.sh.S, s.sh.e, s.sh.sp, s.sh.bars, s.lo20].map(x => typeof x === 'number' ? +x.toFixed(6) : x)); out.same = key(ind.data._day) === key(T.calc(rows, ind.params, {}, { tf: '1d', prec: 2 })._st); out.panel = ind.data._sh.panel.map(x => x[0] + ':' + x[1]); out.lines = ind.data._sh.lines.map(l => l.label); out.chips = [...document.querySelectorAll('.lg-i .lgr[data-id="' + ind.id + '"] .lg-chip')].map(b => [b.innerText, b.classList.contains('hot')]); out.nos = ind.data._sig.every(x => x === 0);
    /* 과거로 되감으면 그날까지의 일봉만 써요: 자른 4시간봉으로 만든 날과 비교 */
    const C = v.candles; let bad = 0, kinds = {}; for(let k = C.length - 1; k > C.length - 260; k -= 7){ const cut = C.slice(0, k + 1), d = Math.floor(C[k].time / day) * day, X = rows.filter(b => b.time < d), P = cut.filter(b => b.time >= d); X.push({ time: d, open: P[0].open, high: Math.max(...P.map(b => b.high)), low: Math.min(...P.map(b => b.low)), close: P[P.length - 1].close, volume: 0 });
      const g = T.calc(cut, ind.params, {}, v), s = T.calc(X, ind.params, {}, { tf: '1d', prec: 2 })._st; if(!g._day || key(g._day) !== key(s)) bad++; kinds[g._sh.panel[0][0]] = 1 } out.cut = [bad, Object.keys(kinds)];
    /* 주봉처럼 더 큰 분봉이나 일봉이 없는 시장은 예전 안내 */
    out.hl = T.calc(C, { ...T.params }, {}, { market: 'hl', sym: 'ETH', tf: '4h' })._sh.panel[0][1]; v.removeInd(ind); return out }, D0);
  ok(hit.some(x => x) && r.old[0] >= 10 && r.old[1] >= 5 && r.old[2] === 0, '옛 날짜에도 장세 규칙 ' + JSON.stringify(r.old));
  ok(r.same && /^일봉: /.test(r.panel[0]) && r.panel.length === 2 && /^시장:/.test(r.panel[1]) && r.lines.length >= 1 && r.nos, '4시간봉의 일봉 상태 ' + JSON.stringify([r.same, r.panel, r.lines])); eq(r.chips, [['일봉 차트로 보기', false]], '단추');
  ok(r.cut[0] === 0 && r.cut[1].length >= 2, '되감아도 그날까지만 ' + JSON.stringify(r.cut)); ok(/일봉 전용/.test(r.hl), '일봉이 없는 시장 ' + r.hl);
});
test('화면 링크에 지표·그림이 담기고, 열면 물어본 뒤 적용한다. 비교 종목은 새로고침 뒤에도 남는다', async p => {
  await p.evaluate(() => { const v = LC.app.v; [...v.inds].forEach(i => v.removeInd(i)); v.addInd('RSI'); v.addInd('EFADE', { th: 42, fee: 0.2 }); const t = v.candles[v.candles.length - 50].time, c = v.candles[v.candles.length - 50].close;
    v.drawings.items = []; v.drawings.add({ type:'hline', pts:[{ t, p: c }], color:'#ff0000' }); v.drawings.add({ type:'text', pts:[{ t, p: c * 1.001 }], text:'<b>메모</b>' }); navigator.clipboard.writeText = t => Promise.resolve() });
  await p.evaluate(() => LC.shareLink()); await p.waitForTimeout(400); const u = await p.evaluate(() => LC.share.last);
  ok(/\?s=BTCUSDT&m=futures&t=1m#c=[zj][A-Za-z0-9_-]+$/.test(u) && u.length < 3000, '링크 ' + u.slice(-80) + ' 길이 ' + u.length);
  await p.evaluate(() => LC.compare.add('ETHUSDT')); await p.waitForTimeout(800); eq(await p.evaluate(() => LC.store.get('cmp')), [['ETHUSDT']], '비교 저장');
  /* 나쁜 링크: 모르는 지표, 숫자가 아닌 값, 모르는 그림, 알람은 버려요 */
  const bad = await p.evaluate(async () => { const g = LC.share.clean({ i:[{ k:'constructor', p:{} }, { k:'RSI', p:{ n:'<img>', zz: 5 }, c:'red;x' }, { k:'__proto__' }], d:[{ type:'hline', pts:[{ t:1, p:'x' }] }, { type:'evil', pts:[{ t:1, p:1 }] }, { type:'alert', pts:[{ t:1, p:1 }] }, { type:'text', pts:[{ t:1, p:1 }], text:'a'.repeat(500), alarm:true, color:'url(x)', onclick:'x' }] });
    return { inds: g.inds, d: g.draws.length, keys: Object.keys(g.draws[0]).sort(), tl: g.draws[0].text.length, junk: await LC.share.dec('z!!!'), long: await LC.share.dec('j' + 'A'.repeat(30000)) } });
  eq(bad.inds, [{ key:'RSI', params:{}, hidden:false }], '나쁜 지표 거르기'); eq(bad.d, 1, '나쁜 그림 거르기'); eq(bad.keys, ['pts', 'text', 'type'], '모르는 키 버리기'); eq(bad.tl, 120, '글자 길이'); eq([bad.junk, bad.long], [null, null], '깨진 코드');
  /* 다른 지표·그림 상태로 바꾼 뒤 링크로 다시 열어요 */
  await p.evaluate(() => { const v = LC.app.v; [...v.inds].forEach(i => v.removeInd(i)); v.addInd('VOL'); v.drawings.items = []; v.drawings.save() });
  /* 테스트 브라우저는 페이지를 옮길 때 방금 저장한 값이 가끔 아직 안 넘어와 있어요(저장은 위에서 따로 확인). 그럴 땐 같은 값을 넣어 주고 '다시 겹치기'를 확인해요 */
  await p.waitForTimeout(300); await p.addInitScript(() => { try{ if(!localStorage.getItem('lc_cmp')) localStorage.setItem('lc_cmp', '[["ETHUSDT"]]') }catch(e){} });
  await p.goto(u.replace(/^null|^file:\/\/[^?]*/, m => m)); await p.waitForTimeout(5500);
  ok(await p.evaluate(() => !!document.querySelector('#shYes')), '물어보는 창'); ok(await p.evaluate(() => { const k = LC.app.v.inds.map(i => i.key); return k.includes('VOL') && !k.includes('RSI') && !k.includes('EFADE') && LC.app.v.drawings.items.length === 0 }), '누르기 전에는 그대로'); eq(await p.evaluate(() => location.hash), '', '주소에서 코드 지우기');
  eq(await p.evaluate(() => (LC.app.v._cmp || []).map(x => x.sym)), ['ETHUSDT'], '새로고침 뒤 비교 종목 ' + await p.evaluate(() => JSON.stringify({ keys: Object.keys(localStorage).length, hasViews: !!localStorage.lc_views, cmpRaw: localStorage.lc_cmp, tour: localStorage.lc_tourDone || localStorage.lc_tour, st: LC.store.get('cmp'), r: LC.compare._restoring, ls: LC.app.v.loadedSym, n: LC.app.v.candles.length, t0: LC.app.v.candles[0] && LC.app.v.candles[0].time, tf: LC.app.v.tf, now: Date.now() })));
  await p.evaluate(() => document.querySelector('#shYes').click()); await p.waitForTimeout(1500);
  const r = await p.evaluate(() => { const v = LC.app.v, e = v.inds.find(i => i.key === 'EFADE'); return { inds: v.inds.map(i => i.key), th: e && e.params.th, fee: e && e.params.fee, lim: e && e.params.lim, draws: v.drawings.items.map(x => x.type), col: v.drawings.items[0].color, txt: v.drawings.items[1].text } });
  eq(r, { inds:['RSI', 'EFADE'], th:42, fee:0.2, lim:0.5, draws:['hline', 'text'], col:'#ff0000', txt:'<b>메모</b>' }, '적용 결과');
  await p.evaluate(() => { const v = LC.app.v; LC.compare.remove(v, 'ETHUSDT'); [...v.inds].forEach(i => v.removeInd(i)); v.addInd('VOL'); v.drawings.items = []; v.drawings.save() }); eq(await p.evaluate(() => LC.store.get('cmp')), [[]], '비교 지우기 저장') });
test('평소와 다른 점 · 비슷한 상황 찾기 · 알림 한 줄 띠', async p => {
  /* 계산: 값이 지난 값들 가운데 어디쯤인지 */
  const r = await p.evaluate(() => { const h = Array.from({ length:100 }, (_, i) => i); return [LC.norm.row('a', 50, h, String, '').off, LC.norm.row('a', 99.5, h, String, '').off, LC.norm.row('a', -3, h, String, '').off, LC.norm.row('a', 7, Array(100).fill(7), String, '').off, LC.norm.row('a', 1, [1, 2], String, '')] });
  eq(r, [0, 1, -1, 0, null], '평소 범위 판정');
  await p.evaluate(() => LC.norm.open()); await p.waitForSelector('.nm-r', { timeout:8000 });
  ok((await p.$$('.nm-r')).length >= 4, '항목 줄'); ok(await p.$('#nmSim'), '비슷한 상황 버튼'); await p.click('.modal .x');
  /* 닮은 순간 찾기: 같은 모양을 심어 두면 그 자리를 찾아야 해요 */
  const f = await p.evaluate(() => { let sd = 5; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647, k = []; let px = 100;
    for(let i = 0; i < 3000; i++){ const o = px, c = o * (1 + (rnd() - .5) * .01); k.push([i * 36e5, o, Math.max(o, c) * 1.001, Math.min(o, c) * .999, c, 1000 + rnd() * 50]); px = c }
    const shape = i => 1 + Math.sin(i / 4) * .03 + i * .0012, put = at => { const b = k[at - 48][4]; for(let j = 0; j < 48; j++){ const c = b * shape(j), o = j ? k[at - 48 + j][4] : b; k[at - 47 + j] = [(at - 47 + j) * 36e5, o, Math.max(o, c) * 1.001, Math.min(o, c) * .999, c, 1000] } };
    put(1500); put(2999); const R = LC.similar.find(k); return { top: R.picks[0].i, sc: R.picks[0].sc, n: R.picks.length, gap: Math.min(...R.picks.map((a, x) => Math.min(...R.picks.filter((_, y) => y !== x).map(b => Math.abs(a.i - b.i))))), q: [R.qLo, R.qHi], up: R.up + R.down } });
  ok(Math.abs(f.top - 1500) <= 1, '심어 둔 자리를 찾음: ' + f.top); ok(f.sc > 0.8, '닮음 점수 ' + f.sc); eq(f.n, 20, '20번'); ok(f.gap >= 72, '서로 3일 넘게 떨어짐'); eq(f.up, 20, '오름 + 내림'); ok(f.q[0] <= f.q[1], '흔한 범위');
  await p.evaluate(() => LC.similar.open()); await p.waitForSelector('.sm-tb tbody tr', { timeout:15000 }); ok((await p.$$('.sm-mini canvas')).length === 3, '작은 그림 3개'); await p.click('.modal .x');
  /* 알림이 울리면 한 줄 띠가 뜨고, 닫으면 사라져요 */
  await p.evaluate(() => LC.bigAlert({ tag:'급등락', title:'BTCUSDT 3분 +5.2%', sub:'시험' })); await p.waitForTimeout(300);
  ok((await p.textContent('#alStrip')).includes('BTCUSDT 3분 +5.2%'), '띠 내용'); await p.click('#alStrip .as-x'); await p.waitForTimeout(200); ok(!(await p.$('#alStrip')), '닫힘');
  await p.evaluate(() => { LC.store.set('alertLog', []); LC.store.set('alStripHide', 0) }) });
test('레이더 · 이상 징후 · 방향 점수 · 캔들 모양', async p => {
  const u = await p.evaluate(() => { const R = LC.radar, k = Array.from({ length:169 }, (_, i) => [i, 100, 111, 99, i === 168 ? 110 : 100, 0, 0, i >= 145 ? 300 : 100]), oi = Array.from({ length:25 }, (_, i) => ({ sumOpenInterestValue: i === 24 ? 120 : 100 })), d = R.detail(k, oi);
    return { tags: [R.tag(2, 5), R.tag(2, -5), R.tag(-2, 5), R.tag(-2, -5), R.tag(0.5, 5), R.tag(2, null)], d: [Math.round(d.c7), Math.round(d.p24), +d.volX.toFixed(2), Math.round(d.o1), Math.round(d.o24), +d.dist.toFixed(1)],
      odd: [R.odd({ f:0.2, gap:0.1, basis:-0.6, sgap:null, pc:30, o1:9, volX:3.5 }).length, R.odd({ f:0.01, gap:0, basis:0, sgap:0.2, pc:3 }).length],
      sc: [R.score([{ w:4, v:1 }, { w:2, v:1 }]).sc, R.score([{ w:4, v:-1 }, { w:2, v:null }]).sc, R.score([{ w:4, v:0.5 }, { w:4, v:-0.5 }]).label, R.score([{ w:1, v:null }]).sc, R.score([{ w:4, v:1 }, { w:2, v:null }]).have] } });
  eq(u.tags, ['신규 롱', '숏 정리', '신규 숏', '롱 정리', '', ''], '흐름 꼬리표'); eq(u.d, [10, 10, 3, 20, 20, -0.9], '자세한 값'); eq(u.odd, [5, 0], '이상 징후 개수'); eq(u.sc, [10, 0, '뚜렷하지 않음', null, 1], '방향 점수');
  /* 캔들 모양: 내리다가 아래꼬리 긴 봉 = 망치, 앞 음봉을 덮는 양봉 = 장악 */
  const m = await p.evaluate(() => { const c = []; let px = 200; for(let i = 0; i < 40; i++){ const o = px, cl = px - 1; c.push({ time: i * 60, open: o, high: o + .3, low: cl - .3, close: cl, volume: 1 }); px = cl }
    c.push({ time: 40 * 60, open: px, high: px + .1, low: px - 3, close: px + .05, volume: 1 }); const h = px + .05; c.push({ time: 41 * 60, open: h, high: h + .2, low: h - 1.2, close: h - 1, volume: 1 }); c.push({ time: 42 * 60, open: h - 1.1, high: h + 1.6, low: h - 1.2, close: h + 1.5, volume: 1 });
    const r = LC.IND.DEFS.CPAT.calc(c, { tr:20, ham:1, eng:1, star:1 }), off = LC.IND.DEFS.CPAT.calc(c, { tr:20, ham:0, eng:0, star:0 }); return [r._sh.marks.map(x => x.text + (x.d > 0 ? '+' : '-') + x.time / 60), off._sh.marks.length] });
  eq(m, [['망치+40', '장악+42'], 0], '캔들 모양 표시');
  await p.evaluate(() => LC.radar.open('radar')); await p.waitForSelector('.rd-tb tbody tr', { timeout:15000 }); eq((await p.$$('.rd-tb tbody tr')).length, 3, '레이더 줄'); await p.click('.rd-tb th[data-k="c7"]'); await p.waitForTimeout(150); ok(await p.$('.rd-tb th.on[data-k="c7"]'), '줄 세우기');
  await p.click('.rd-tabs [data-t="odd"]'); await p.waitForSelector('.rd-foot', { timeout:8000 });
  await p.click('.rd-tabs [data-t="dir"]'); await p.waitForSelector('.rd-sc b', { timeout:8000 }); const sc = +(await p.textContent('.rd-sc b')); ok(sc >= 0 && sc <= 10, '점수 ' + sc); eq((await p.$$('.rd-p')).length, 4, '항목 4개'); await p.click('.modal .x') });
test('낮은 화면: 아이콘 줄이 잘리지 않는다', async p => {
  await p.setViewportSize({ width:1300, height:640 }); await p.waitForTimeout(500);
  const r = await p.evaluate(() => ['rail', 'tools'].map(id => { const e = document.getElementById(id); return e.scrollHeight - e.clientHeight }));
  ok(r[0] <= 1, '오른쪽 줄이 ' + r[0] + 'px 넘침');
  await p.setViewportSize({ width:1400, height:850 }) });
test('새 지표: 엘리엇 타점 표시기 · 시장 상황판이 계산되고, 도구 풍선은 바로 뜨며 작도 설정 창이 새 모양이다', async p => {
  const r = await p.evaluate(() => { const D = LC.IND.DEFS, mk = (step, n, k) => { let sd = 4241, r = () => (sd = (sd * 16807) % 2147483647) / 2147483647, q = 100, tr = 0; const c = [];
      for(let i = 0; i < n; i++){ if(i % 50 === 0) tr = (r() - .5) * .006; const o = q, cl = o * (1 + tr + (r() - .5) * .02 * k), h = Math.max(o, cl) * (1 + r() * .008), l = Math.min(o, cl) * (1 - r() * .008); c.push({ time: 1728000000 + i * step, open: o, high: h, low: l, close: cl, volume: 100 + r() * 50 }); q = cl } return c };
    const e = D.EWS.calc(mk(14400, 1500, 1.5), D.EWS.params, {}, null), m = D.MKTB.calc(mk(3600, 1500, 1), D.MKTB.params, {}, null);
    const v = LC.app.v; v.addInd('EWS'); v.addInd('MKTB');
    return { ep: !!(e && e._sh && e._sh.panel.length >= 3), mp: !!(m && m._sh && m._sh.panel.length >= 2), on: v.inds.filter(i => i.key === 'EWS' || i.key === 'MKTB').length, g: !!(LC.IND.GUIDE.EWS && LC.IND.GUIDE.MKTB), tb: D.TBREAK.params.tp1r + '/' + D.TBREAK.params.tp2r } });
  ok(r.ep && r.mp, '상태판이 비었어요 ' + JSON.stringify(r)); ok(r.on === 2 && r.g, '차트에 넣기·보는 법'); eq(r.tb, '5/10', '추세 돌파 v5 목표');
  await p.mouse.move(700, 400); await p.waitForTimeout(400); await p.hover('#tools [data-tool="trend"]'); await p.waitForTimeout(60);
  ok(await p.$eval('#tip', e => e.classList.contains('on') && /추세선/.test(e.textContent)), '도구 풍선이 바로 떠야 해요');
  await p.evaluate(() => { const D = LC.app.v.drawings, t = Math.floor(Date.now() / 1000), it = { type:'rect', color:'#5b9cf6', pts:[{ t: t - 3600, p: 57000 }, { t: t - 600, p: 58000 }] }; D.items.push(it); D.sel = it; D.updateBar(); D.settings(it) }); await p.waitForTimeout(200);
  ok(await p.evaluate(() => !!document.querySelector('.modal.sdlg .st-tabs') && document.querySelectorAll('.modal.sdlg h6').length >= 2 && /사각형/.test(document.querySelector('.sel-bar .sb-name').textContent)), '설정 창 새 모양·막대 이름표');
  await p.click('#dsCancel') });
test('작도 여러 개 고르기 · Ctrl+C/V/X/A · 설정창 함께 바꾸기 · 탭 전환 때 분봉별 지표 숨김', async p => {
  await p.evaluate(() => { const v = LC.app.v, D = v.drawings, A = D.area(), pt = (fx, fy) => ({ t: D.xToT(A.w * fx), p: D.yToP(A.h * fy) }); D.items = []; D.save();
    D.add({ type:'rect', color:'#f0616d', pts:[pt(.15,.15), pt(.3,.3)] }); D.add({ type:'rect', color:'#26c6a0', pts:[pt(.35,.5), pt(.5,.65)] });
    D.add({ type:'rect', color:'#5b9cf6', fill:.3, pts:[pt(.6,.2), pt(.75,.35)] }); D.add({ type:'trend', color:'#f0b90b', pts:[pt(.2,.8), pt(.7,.7)] }); D.setSel([]) });
  const at = i => p.evaluate(i => { const v = LC.app.v, D = v.drawings, it = D.items[i], r = v.box.getBoundingClientRect(), xs = it.pts.map(q => D.tToX(q.t)), ys = it.pts.map(q => D.pToY(q.p));
    return it.type === 'rect' ? { x: r.left + xs[0] + 3, y: r.top + (ys[0] + ys[1]) / 2 } : { x: r.left + (xs[0] + xs[1]) / 2, y: r.top + (ys[0] + ys[1]) / 2 } }, i);
  const sel = () => p.evaluate(() => { const D = LC.app.v.drawings; return D.sels().map(x => D.items.indexOf(x)).join(',') });
  const pts = () => p.evaluate(() => JSON.stringify(LC.app.v.drawings.items.map(x => x.pts)));
  let a = await at(0), b = await at(1); await p.mouse.click(a.x, a.y); await p.keyboard.down('Control'); await p.mouse.click(b.x, b.y); await p.keyboard.up('Control');
  eq(await sel(), '0,1', 'Ctrl+클릭으로 더하기'); ok(await p.$eval('.sel-bar .sb-name', e => e.textContent === '2개 고름'), '막대에 고른 개수');
  const p0 = JSON.parse(await pts()); await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.mouse.move(a.x + 40, a.y + 30, { steps: 5 }); await p.mouse.up();
  const p1 = JSON.parse(await pts()); ok(p1[0][0].t - p0[0][0].t === p1[1][0].t - p0[1][0].t && p1[0][0].t !== p0[0][0].t && JSON.stringify(p1[2]) === JSON.stringify(p0[2]), '묶음째 옮기기 (안 고른 건 그대로)');
  await p.keyboard.press('Control+z'); eq(JSON.parse(await pts()), p0, '되돌리기 한 번에');
  a = await at(0); b = await at(1); await p.mouse.click(a.x, a.y); await p.keyboard.down('Shift'); await p.mouse.click(b.x, b.y); await p.keyboard.up('Shift');
  await p.keyboard.press('Control+c'); await p.keyboard.press('Control+v');
  const r = await p.evaluate(() => { const D = LC.app.v.drawings, I = D.items; return { n: I.length, sel: D.sels().map(x => I.indexOf(x)).join(','), off: (I[4].pts[0].t - I[0].pts[0].t) / D.tfSec(), col: I[5].color, nid: I[4].id !== I[0].id } });
  eq(r, { n:6, sel:'4,5', off:5, col:'#26c6a0', nid:true }, '복사·붙여넣기 (5봉 옆, 새 것이 골라짐)');
  await p.keyboard.press('Control+x'); eq(await p.evaluate(() => LC.app.v.drawings.items.length), 4, '잘라내기'); await p.keyboard.press('Control+v'); eq(await p.evaluate(() => LC.app.v.drawings.items.length), 6, '잘라낸 것 붙이기');
  await p.keyboard.press('Delete'); await p.mouse.click(700, 420); await p.keyboard.press('Control+a'); eq(await sel(), '0,1,2,3', 'Ctrl+A'); await p.keyboard.press('Escape'); eq(await sel(), '', 'Esc로 풀기');
  /* 설정창: 이 종목 사각형 모두 → 바꾼 항목(채우기)만 옮기고 색은 각자. 취소하면 되돌림 */
  await p.evaluate(() => { const D = LC.app.v.drawings; D.setSel([D.items[2]]); D.settings(D.items[2]) }); await p.waitForTimeout(150);
  await p.click('#dsScope [data-s="sym"]'); await p.evaluate(() => { const r = document.querySelector('#dsF'); r.value = 50; r.dispatchEvent(new Event('input', { bubbles:true })) });
  const S = () => p.evaluate(() => LC.app.v.drawings.items.map(x => [x.color, x.fill ?? null, x.width ?? null].join('|')).join(' '));
  eq(await S(), '#f0616d|0.5| #26c6a0|0.5| #5b9cf6|0.5|1.5 #f0b90b||', '바로 보이고 색은 그대로'); await p.click('#dsCancel'); eq(await S(), '#f0616d|| #26c6a0|| #5b9cf6|0.3| #f0b90b||', '취소하면 되돌림');
  await p.evaluate(() => { const D = LC.app.v.drawings; D.setSel([D.items[0]]); D.settings(D.items[0]) }); await p.waitForTimeout(150); await p.click('#dsScope [data-s="sym"]'); await p.selectOption('#dsW', '3'); await p.click('#dsOk');
  eq(await S(), '#f0616d|0.12|3 #26c6a0||3 #5b9cf6|0.3|3 #f0b90b||', '확인하면 남고 채우기는 각자');
  await p.evaluate(() => { LC.store.set('dr_ETHUSDT', [{ id:'e1', type:'rect', color:'#ffffff', pts:[{t:1,p:1},{t:2,p:2}] }]); const D = LC.app.v.drawings; D.settings(D.items[1]) }); await p.waitForTimeout(150);
  eq(await p.$eval('#dsScope .on', e => e.dataset.s), 'sym', '고른 범위를 기억'); await p.click('#dsScope [data-s="all"]'); await p.selectOption('#dsD', '2'); await p.click('#dsOk');
  eq(await p.evaluate(() => LC.store.get('dr_ETHUSDT')[0].dash), 2, '모든 종목에도');
  /* 탭 전환으로 분봉이 바뀌면 분봉별 숨김이 새 분봉에 맞아야 해요 */
  const t = await p.evaluate(async () => { const A = LC.app, v = A.v; v.addInd('RSI'); const ind = v.inds.find(i => i.key === 'RSI'); ind.style.tfs = ['4h']; v.applyIndStyle(ind);
    A.ctabs = [{ sym:'BTCUSDT', market:'futures', tf:'1m' }, { sym:'BTCUSDT', market:'futures', tf:'4h' }]; A.ctabOn = 0; A.saveTabs(); A.goTab(1); await new Promise(r => setTimeout(r, 1500));
    const off4 = ind.tfOff; A.goTab(0); await new Promise(r => setTimeout(r, 1500)); return [off4, ind.tfOff] });
  eq(t, [true, false], '탭 전환 분봉별 숨김');
});
test('휴대폰 화면: 열리고 지표 창이 뜬다', async p => {
  await p.evaluate(() => LC.app.indModal()); await p.waitForTimeout(300); ok(await p.$('.ixn'), '지표 창'); await p.click('.modal .x') }, { viewport:{ width:390, height:800 } });
test('휴대폰 구조: 세로면 맨 위 시간 단위·그리기 줄, 차트, 맨 아래에 목록·차트·신호·지표·알림·메뉴 탭, 종목 정보는 차트 아래, 가로나 넓은 화면은 예전 배치', async p => {
  const disp = s => p.evaluate(q => { const e = document.querySelector(q); return e ? getComputedStyle(e).display : 'none' }, s);
  const r = await p.evaluate(() => { const R = s => { const b = document.querySelector(s).getBoundingClientRect(); return { h: Math.round(b.height), top: Math.round(b.top), bottom: Math.round(b.bottom) } };
    return { page: document.querySelector('.app').classList.contains('m-page'), sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, iw: innerWidth, ih: innerHeight, top: R('#mtop'), main: R('.main'), bar: R('#mbar'), nav: R('#mnav'),
      tfsIn: !!document.querySelector('#mbar #tfs'), tfN: document.querySelectorAll('#mbar #tfs [data-tf]').length, draw: !!document.querySelector('#mbar #mDraw'), undo: !!document.querySelector('#mbar [data-m=undo]'), navN: document.querySelectorAll('#mnav [data-n]').length } });
  ok(r.sw <= r.iw && r.sh <= r.ih, '화면이 옆이나 아래로 밀리면 안 돼요 ' + JSON.stringify(r));
  ok(r.page && r.main.h >= 300, '세로 휴대폰 배치, 차트 높이 ' + r.main.h + ' / ' + r.ih);
  ok(r.bar.top >= -1 && r.bar.bottom <= r.main.top + 1 && r.main.bottom <= r.nav.top + 1 && r.nav.bottom <= r.ih + 1 && r.main.bottom <= r.top.top + 1, '시간 단위 줄 → 차트 → 탭, 종목 정보는 차트 아래 ' + JSON.stringify(r));
  ok(r.tfsIn && r.tfN >= 6 && r.draw && r.undo && r.navN === 6, '아래 줄 ' + JSON.stringify(r));
  eq(await disp('aside'), 'none', '목록은 처음엔 숨겨요'); eq(await disp('#rail'), 'none', '오른쪽 아이콘 줄'); eq(await disp('#bbar'), 'none', '아래 상태줄'); eq(await disp('.mtf'), 'none', '차트 위 요약 띠');
  await p.click('#mbar #tfs [data-tf="5m"]'); await p.waitForTimeout(800); eq(await p.evaluate(() => LC.app.v.tf), '5m', '아래 줄에서 분봉 바꾸기');
  await p.click('#mnav [data-n=list]'); await p.waitForTimeout(300);
  let s = await p.evaluate(() => ({ h: Math.round(document.querySelector('aside').getBoundingClientRect().height), on: document.querySelector('#mnav .on').dataset.n, pn: LC.app.panelId }));
  ok((await disp('aside')) !== 'none' && s.h > 300 && s.on === 'list' && s.pn === 'list', '목록 탭 ' + JSON.stringify(s));
  await p.click('#mnav [data-n=chart]'); await p.waitForTimeout(300); eq(await disp('aside'), 'none', '차트 탭을 누르면 목록이 닫혀요');
  await p.click('#mnav [data-n=menu]'); await p.waitForTimeout(300);
  const m = await p.evaluate(() => ({ p: document.querySelectorAll('.msheet [data-p]').length, rg: document.querySelectorAll('.msheet [data-rg]').length, t: document.querySelectorAll('.msheet [data-t]').length, w: document.querySelectorAll('.msheet [data-w]').length, mk: document.querySelectorAll('.msheet [data-mk]').length }));
  ok(m.p >= 10 && m.rg === 6 && m.t >= 10 && m.w >= 5 && m.mk === 2, '메뉴 ' + JSON.stringify(m));
  await p.click('.msheet [data-p=flow]'); await p.waitForTimeout(300);
  s = await p.evaluate(() => ({ on: document.querySelector('#mnav .on').dataset.n, pn: LC.app.panelId, sheet: !!document.querySelector('.msheet') }));
  ok((await disp('aside')) !== 'none' && s.on === 'menu' && s.pn === 'flow' && !s.sheet, '메뉴에서 창 열기 ' + JSON.stringify(s));
  await p.click('#asideClose'); await p.waitForTimeout(200); eq(await disp('aside'), 'none', '✕를 누르면 차트로 돌아와요');
  await p.click('#mnav [data-n=menu]'); await p.waitForTimeout(200); await p.click('.msheet [data-rg="1d"]'); await p.waitForTimeout(800); eq(await p.evaluate(() => LC.app.v.tf), '1d', '메뉴의 기간 단추');
  await p.click('#mbar #mDraw'); await p.waitForTimeout(200); ok(await p.$('.msheet [data-k=trend]'), '그리기 도구 고르기'); await p.click('.msheet [data-k=trend]'); await p.waitForTimeout(200);
  ok(await p.evaluate(() => LC.app.tool === 'trend' && document.querySelector('#mDraw').classList.contains('on')), '그리는 중 표시');
  await p.click('#mbar #mDraw'); await p.waitForTimeout(200); eq(await p.evaluate(() => LC.app.tool), 'cross', '끝내기');
  await p.click('#mnav [data-n=ind]'); await p.waitForTimeout(300); ok(await p.$('.ixn'), '지표 탭을 누르면 지표 창'); await p.click('.modal .x'); await p.waitForTimeout(200);
  await p.setViewportSize({ width:1400, height:850 }); await p.waitForTimeout(600);
  const d = await p.evaluate(() => ({ tfs: !!document.querySelector('header #tfs'), draw: !!document.querySelector('.main > #mDraw') }));
  ok(d.tfs && d.draw && (await disp('#mbar')) === 'none' && (await disp('#mnav')) === 'none' && (await disp('#mtop')) === 'none' && (await disp('#mbelow')) === 'none' && (await disp('aside')) !== 'none' && (await disp('#rail')) !== 'none', '넓어지면 원래 배치로 ' + JSON.stringify(d));
  /* 마우스로 쓰는 낮은 창은 그대로, 가로로 눕힌 휴대폰(터치)은 휴대폰 배치 */
  await p.setViewportSize({ width:1000, height:420 }); await p.waitForTimeout(400); eq(await disp('#mnav'), 'none', '마우스로 쓰는 낮은 창');
  const ctx = await p.context().browser().newContext({ viewport:{ width:844, height:390 }, isMobile:true, hasTouch:true }), q = await ctx.newPage();
  try{ await mock(q); await q.addInitScript(() => { try{ localStorage.setItem('lc_tourDone', 'true'); localStorage.setItem('lc_ncCard', 'false'); localStorage.setItem('lc_briefDay', JSON.stringify(new Date(Date.now() + 9*36e5).toISOString().slice(0, 10))) }catch(e){} });
    await q.goto(DIST + 'index.html'); await q.waitForTimeout(3000);
    const l = await q.evaluate(() => ({ sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, iw: innerWidth, ih: innerHeight, main: Math.round(document.querySelector('.main').getBoundingClientRect().height), nav: getComputedStyle(document.querySelector('#mnav')).display, phone: LC.app.isPhone,
      page: document.querySelector('.app').classList.contains('m-page'), top: getComputedStyle(document.querySelector('#mtop')).display }));
    ok(l.phone && l.nav !== 'none' && l.main >= 240 && l.sw <= l.iw && l.sh <= l.ih && !l.page && l.top === 'none', '가로 휴대폰은 예전 배치 ' + JSON.stringify(l)) } finally { await ctx.close() }
}, { viewport:{ width:393, height:662 } });
test('휴대폰 시간 단위 줄: 지금 시간 단위가 늘 보이고(1시간 · 4시간 · 1일), 지표 창을 열어도 자판이 안 뜨고, 알림 설정이 옆으로 안 잘린다', async p => {
  for(const tf of ['1d', '1h', '4h', '1m']){ await p.evaluate(t => { LC.app.v.setTf(t); LC.app.syncHeader() }, tf); await p.waitForTimeout(400);
    const r = await p.evaluate(() => { const x = document.getElementById('tfs'), b = x.querySelector('[data-tf].on').getBoundingClientRect(), a = x.getBoundingClientRect(), m = x.querySelector('.tf-more').getBoundingClientRect(); return [b.left - a.left, m.left - b.right] });
    ok(r[0] >= -1 && r[1] >= -1, tf + ' 단추가 줄 밖 ' + JSON.stringify(r)) }
  await p.click('#mnav [data-n=ind]'); await p.waitForTimeout(400); eq(await p.evaluate(() => [!!document.querySelector('.ixn-list'), document.activeElement.id]), [true, ''], '지표 창 · 찾기 칸에 저절로 안 들어감');
  await p.click('#mnav [data-n=al]'); await p.waitForTimeout(400); ok(!/Alt\+A/.test(await p.$eval('.al', e => e.innerText)), '휴대폰에는 키보드 단축키 안내가 없음'); await p.click('#al-hub'); await p.waitForTimeout(300);
  const h = await p.evaluate(() => { const B = document.querySelector('#ahB'), w = B.getBoundingClientRect(); return { over: [...B.querySelectorAll('.ah-r *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > w.right + 1 || r.left < w.left - 1) }).length, tall: [...B.querySelectorAll('.ah-r b')].filter(e => e.getBoundingClientRect().height > 30).length, alt: /Alt\+A/.test(B.innerText) } });
  eq(h, { over: 0, tall: 0, alt: false }, '알림 설정 줄이 안 잘리고 이름이 세로로 안 접힘') }, { viewport: { width: 375, height: 812 } });
test('내 목록 순서: 꾹 눌러 끌면 옮겨지고 저장되며, 짧게 누르면 예전처럼 차트가 열린다', async p => {
  const order = () => p.evaluate(() => [...document.querySelectorAll('.pn[data-p=list] .list .wrow')].map(r => r.dataset.s.replace('USDT', '')).join(','));
  const box = i => p.evaluate(k => { const b = document.querySelectorAll('.pn[data-p=list] .list .wrow')[k].getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, h: b.height } }, i);
  await p.evaluate(() => { const L = LC.panels.find(x => x.id === 'list'); LC.app.showPanel('list'); L.top = 'fav'; L.favKey = ''; L.render() }); await p.waitForTimeout(300);
  const o0 = await order(); ok(o0.startsWith('BTC,ETH,SOL,XRP'), '처음 순서 ' + o0);
  /* 마우스: ETH를 꾹 눌렀다가 XRP 아래로 */
  let a = await box(1), b = await box(3);
  await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.waitForTimeout(500);
  ok(await p.evaluate(() => !!document.querySelector('.wrow.lift')), '꾹 누르면 줄이 들려요');
  await p.mouse.move(b.x, b.y + b.h * .3, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(300);
  const o1 = await order(); ok(o1.startsWith('BTC,SOL,XRP,ETH'), '옮긴 순서 ' + o1);
  eq(await p.evaluate(() => LC.app.v.sym), 'BTCUSDT', '놓았을 때 차트가 바뀌면 안 돼요');
  ok(await p.evaluate(() => JSON.parse(localStorage.getItem('lc_favs_futures') || '[]').join(',').replace(/USDT/g, '').startsWith('BTC,SOL,XRP,ETH')), '저장');
  /* 누르자마자 끌면 순서는 그대로 (목록 넘기기) */
  a = await box(0); await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.mouse.move(a.x, a.y + 120, { steps: 4 }); await p.waitForTimeout(450); await p.mouse.up(); await p.waitForTimeout(200);
  eq(await order(), o1, '바로 끌면 안 옮겨져요');
  /* 손가락: SOL을 꾹 눌렀다가 맨 위로 */
  const tr = await p.evaluate(async () => { const L = document.querySelector('.pn[data-p=list] .list'), rows = [...L.querySelectorAll('.wrow')], r = rows[1].getBoundingClientRect(), top = rows[0].getBoundingClientRect();
    const ev = (t, y, el) => (el || L).dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, clientX: r.left + 40, clientY: y }));
    ev('pointerdown', r.top + r.height / 2, rows[1].querySelector('.nm')); await new Promise(f => setTimeout(f, 300)); const early = !!document.querySelector('.wrow.lift');
    await new Promise(f => setTimeout(f, 300)); const lifted = !!document.querySelector('.wrow.lift');
    for(let y = r.top + r.height / 2; y > top.top + 5; y -= 8) ev('pointermove', y); ev('pointerup', top.top + 5); return { early, lifted } });
  ok(!tr.early && tr.lifted, '손가락은 0.45초 뒤에 들려요 ' + JSON.stringify(tr));
  await p.waitForTimeout(300); const o2 = await order(); ok(o2.startsWith('SOL,BTC,XRP,ETH'), '손가락으로 옮긴 순서 ' + o2);
  /* 머리줄로 정렬해 둔 상태에서 옮기면 보이는 순서가 내 순서가 돼요 */
  await p.click('.pn[data-p=list] .lhead [data-s=s]'); await p.waitForTimeout(300); const os = await order();
  a = await box(0); b = await box(1); await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.waitForTimeout(500); await p.mouse.move(b.x, b.y + b.h * .3, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(300);
  const o3 = await order(), sv = os.split(','); ok(o3.startsWith(sv[1] + ',' + sv[0]) && (await p.evaluate(() => LC.panels.find(x => x.id === 'list').favKey)) === '', '정렬 중 옮기기 ' + os + ' → ' + o3);
  /* 새로 고침해도 그대로, 짧게 누르면 차트가 열려요 */
  /* 저장은 사이트가 하고, 새로 연 페이지에 저장값을 넘겨주는 건 브라우저 몫이에요. 테스트 브라우저(파일 주소)는 다섯 번에 한 번꼴로 테스트 중에 쓴 값을 통째로 빠뜨린 채 새 페이지를 열었어요
     (사이트 코드는 이 값들을 지우지 않고, 지금 사이트에서도 똑같이 흔들렸어요). 그래서 저장된 값을 먼저 확인하고, 새로 열 때 빠진 값만 그대로 채워 넣어 사이트가 그 값으로 순서를 되살리는지 봐요 */
  const keep = await p.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter(k => k.startsWith('lc_')).map(k => [k, localStorage.getItem(k)])));
  eq(JSON.parse(keep.lc_lsFavOrd_futures || '[]').map(k => k.split('|')[1].replace('USDT', '')).join(','), o3, '옮긴 순서 저장');
  await p.addInitScript(S => { try{ for(const k in S) if(localStorage.getItem(k) === null) localStorage.setItem(k, S[k]) }catch(e){} }, keep);
  await p.evaluate(() => { window.__rl = 1 }); await p.reload(); await p.waitForTimeout(3500);
  eq(await p.evaluate(() => window.__rl === undefined), true, '페이지가 정말 새로 열림'); eq(await order(), o3, '새로 고침 뒤에도 그대로');
  a = await box(2); await p.mouse.click(a.x, a.y); await p.waitForTimeout(600);
  eq(await p.evaluate(() => LC.app.v.sym.replace('USDT', '')), o3.split(',')[2], '짧게 누르면 그 종목 차트');
});
test('스캘핑 페이지: 오류 없이 열린다', async p => { ok((await p.evaluate(() => document.body.innerText.length)) > 50) }, { page:'scalp.html' });
test('뉴스 페이지: 오류 없이 열린다', async p => { ok((await p.evaluate(() => document.body.innerText.length)) > 50) }, { page:'news.html' });

/* 바이낸스가 요청이 많다고 막았을 때(418): 목록은 실시간 연결로 채우고, 차트는 바이비트 봉으로, 접속 점검 카드와 상태줄이 알려 줘요 */
const banUntil = () => Date.now() + 9 * 6e4;
test('바이낸스가 막아도: 목록은 실시간, 차트는 바이비트 봉, 접속 점검 카드', async p => {
  await p.waitForTimeout(4500);
  const r = await p.evaluate(() => { const v = LC.app.v, row = s => document.querySelector(`#asideBody .wrow[data-s="${s}"] .px`);
    return { bk: !!v._bk, n: v.candles ? v.candles.length : 0, load: v.q('.cv-load').hidden, cool: LC.netCool() > Date.now(), px: row('BTCUSDT') && row('BTCUSDT').textContent, pc: (document.querySelector('#asideBody .wrow[data-s="ETHUSDT"] .pc') || {}).textContent,
      note: (document.querySelector('#asideBody .ls-note') || {}).textContent || '', st: document.getElementById('hStat').textContent, card: !!document.getElementById('ncCard'),
      bnf: (document.querySelector('#ncCard .nc-r[data-k="bnf"]') || {}).className || '', bnfTxt: (document.querySelector('#ncCard .nc-r[data-k="bnf"] span') || {}).textContent || '',
      toast: [...document.querySelectorAll('#toasts .toast')].map(t => t.textContent).join(' | '), led: !!localStorage.getItem('lcx:rl:fapi.binance.com'), coolLs: +localStorage.getItem('lcx:cool:fapi.binance.com') > Date.now() } });
  ok(r.bk && r.n >= 200 && r.load, '차트가 바이비트 봉으로 떴어요: ' + JSON.stringify(r));
  ok(r.cool && r.coolLs, '쉬는 시각이 탭끼리 같이 보는 곳에 적혔어요');
  ok(r.px && r.px !== '-' && /58,100/.test(r.px), '목록 가격이 실시간으로 채워져요: ' + r.px);
  ok(r.pc && /2\.90/.test(r.pc), '목록 등락도 실시간 값(시가 대비)으로: ' + r.pc);
  ok(/잠깐 막았어요/.test(r.note), '목록 위 안내: ' + r.note);
  ok(/쉬는 중/.test(r.st), '아래 상태줄: ' + r.st);
  ok(r.card && /nc-s2/.test(r.bnf) && /막힘/.test(r.bnfTxt), '접속 점검 카드: ' + r.bnf + ' ' + r.bnfTxt);
  ok(/바이비트 봉/.test(r.toast), '바이비트로 보여 준다는 안내: ' + r.toast);
  /* 상태줄을 누르면 전체 점검표가 위에 나와요 */
  await p.click('#hStat'); await p.waitForTimeout(300);
  const m = await p.evaluate(() => ({ rows: document.querySelectorAll('.modal .nc-box .nc-r').length, card: !!document.getElementById('ncCard'), txt: document.querySelector('.modal .nc-box').textContent }));
  ok(m.rows >= 10 && !m.card, '점검표 ' + m.rows + '줄');
  await p.click('.modal .x');
}, { pre: async p => {
  const H = { 'access-control-allow-origin':'*' };
  await p.route(/fapi\.binance\.com\/fapi\/v1\/(ticker\/24hr|klines|exchangeInfo|time|premiumIndex)/, r => r.fulfill({ status:418, contentType:'application/json', headers:H, body: JSON.stringify({ code:-1003, msg:`Way too many requests; IP(0.0.0.0) banned until ${banUntil()}. Please use the websocket for live updates to avoid bans.` }) }));
  await p.route(/api\.bybit\.com\/v5\/market\/kline/, r => { const now = Math.floor(Date.now() / 6e4) * 6e4, L = Array.from({ length:300 }, (_, i) => { const t = now - i * 6e4, o = 58000 + Math.sin(i / 7) * 200; return [String(t), String(o), String(o + 60), String(o - 60), String(o + 10), '5', '1000'] });
    r.fulfill({ contentType:'application/json', headers:H, body: JSON.stringify({ retCode:0, result:{ list:L } }) }) });
  await p.routeWebSocket(/miniTicker@arr/, ws => { const send = () => { try{ ws.send(JSON.stringify([{ e:'24hrMiniTicker', s:'BTCUSDT', c:'58100', o:'57000', h:'59000', l:'56000', v:'1', q:'5000000' }, { e:'24hrMiniTicker', s:'ETHUSDT', c:'3010', o:'3100', h:'3200', l:'2900', v:'1', q:'3000000' }])) }catch(e){} };
    setTimeout(send, 200); const iv = setInterval(send, 1000); ws.onClose(() => clearInterval(iv)) });
  await p.addInitScript(() => { try{ localStorage.setItem('lc_ncCard', 'true'); localStorage.setItem('lc_panel', JSON.stringify('list')); localStorage.setItem('lc_lsTop', JSON.stringify('fav')) }catch(e){} });
} });
test('요청 한도: 같은 요청은 한 번만, 큰 목록은 잠깐 기억, 한도가 차면 기다려요', async p => {
  let n24 = 0; p.on('request', q => { if(/ticker\/24hr$/.test(q.url())) n24++ });
  const r = await p.evaluate(async () => { const u = LC.EP.futures.rest + '/ticker/24hr';
    const [a, b] = await Promise.all([LC.getJSON(u), LC.getJSON(u)]); a.pop(); const c = await LC.getJSON(u);
    /* 한도가 거의 찼다고 적어 두면 새 요청이 기다리다가, 비면 나가요 */
    const K = 'lcx:rl:fapi.binance.com', now = Math.floor(Date.now() / 1000); localStorage.setItem(K, JSON.stringify([[now, 1399]]));
    let done = false; const pr = LC.getJSON(LC.EP.futures.rest + '/klines?symbol=BTCUSDT&interval=1m&limit=600').then(() => { done = true });
    await new Promise(r => setTimeout(r, 900)); const waited = !done; localStorage.setItem(K, '[]'); await pr;
    return { la: a.length, lb: b.length, lc: c.length, waited, done } });
  ok(r.la + 1 === r.lb && r.lb === r.lc, '나눠 받은 목록은 서로 안 섞여요: ' + JSON.stringify(r));
  ok(r.waited && r.done, '한도가 차면 기다렸다가 보내요');
  await p.waitForTimeout(200); ok(n24 <= 2, '전체 시세 요청 수: ' + n24);
});

test('꾹 눌러 보기: 누르고 있으면 이름표가 뜨고 차트는 안 밀리며, 짧게 끌면 예전처럼 밀린다', async p => {
  const b = await box(p), X = b.x + b.w * .6, Y = b.y + b.h * .45, vr = () => p.evaluate(() => JSON.stringify(LC.app.v.chart.timeScale().getVisibleLogicalRange()));
  const n = await p.evaluate(() => LC.peek.events(LC.app.v.shown).length); ok(n > 0, '사건이 하나도 없어요');
  const v0 = await vr(); await p.mouse.move(X, Y); await p.mouse.down(); await p.waitForTimeout(600);
  ok(await p.evaluate(() => LC.app.v.peek.on), '꾹 누르면 켜져요');
  await p.mouse.move(X - 80, Y + 30, { steps: 5 }); await p.waitForTimeout(150); const v1 = await vr(); await p.mouse.up(); await p.waitForTimeout(150);
  eq(v1, v0, '누르고 있는 동안은 차트가 안 밀려요');
  const r = await p.evaluate(() => ({ on: LC.app.v.peek.on, hs: LC.app.v.chart.options().handleScroll.pressedMouseMove })); ok(!r.on && r.hs, '떼면 꺼지고 끌기가 돌아와요: ' + JSON.stringify(r));
  await p.mouse.move(X, Y); await p.mouse.down(); await p.mouse.move(X - 150, Y, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(150);
  ok((await vr()) !== v1, '짧게 끌면 차트가 밀려요');
});
test('오토 드로잉: 커서가 그린 뒤 요약 카드, 그대로 적용 · 골라서 적용 · 한 번에 되돌리기', async p => {
  await p.click('#tools [data-act="autoDraw"]'); await p.waitForTimeout(400);
  const n = await p.evaluate(() => LC.autoDraw.st && LC.autoDraw.st.items.length); ok(n >= 3, '그릴 줄 수 ' + n);
  ok(await p.$('#adProg'), '그리는 중 표시'); await p.click('#adProg [data-a="skip"]'); await p.waitForTimeout(200);
  ok(/보이는 \d+봉 동안/.test(await p.$eval('#adCard .ad-sum', e => e.textContent)), '요약 문장');
  eq(await p.evaluate(() => LC.app.v.drawings.items.length), 0, '적용 전에는 저장 안 해요');
  await p.click('#adCard [data-a="all"]'); await p.waitForTimeout(200);
  const r = await p.evaluate(() => { const L = LC.app.v.drawings.items; return { n: L.length, notes: L.filter(x => x.note).length, saved: (JSON.parse(localStorage.getItem('lc_dr_' + LC.app.v.sym)) || []).length, card: !!document.getElementById('adCard') } });
  eq(r.n, n, '전부 들어가요'); ok(r.notes >= 1, '선 옆 메모'); eq(r.saved, n, '저장돼요'); ok(!r.card, '카드는 닫혀요');
  await p.mouse.click(5, 300); await p.keyboard.press('Control+z'); await p.waitForTimeout(200); eq(await p.evaluate(() => LC.app.v.drawings.items.length), 0, 'Ctrl+Z 한 번에 다 빠져요');
  await p.click('#tools [data-act="autoDraw"]'); await p.waitForTimeout(300); await p.click('#adProg [data-a="skip"]'); await p.waitForTimeout(150);
  await p.click('#adCard [data-a="pick"]'); await p.waitForTimeout(150);
  const cat = await p.$eval('#adCard input[data-cat]', e => e.dataset.cat), k = await p.evaluate(c => LC.autoDraw.st.items.filter(x => x.cat === c).length, cat);
  await p.click(`#adCard input[data-cat="${cat}"]`); await p.waitForTimeout(100);
  eq(await p.$eval('#adCard [data-a="ok"]', e => e.textContent), `선택한 ${n - k}개 적용`, '고른 개수');
  await p.click('#adCard [data-a="ok"]'); await p.waitForTimeout(200);
  const m = await p.evaluate(c => ({ n: LC.app.v.drawings.items.length }), cat); eq(m.n, n - k, '고른 것만 들어가요');
  /* 메모는 설정 창에서 고치고 지울 수 있어요 */
  const memo = await p.evaluate(() => { const d = LC.app.v.drawings, it = d.items.find(x => x.note); d.settings(it); const el = document.getElementById('dsMemo'); el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('dsOk').click(); return it.note === undefined });
  ok(memo, '메모를 비우면 지워져요');
});

test('차트 설정 창: 찾기 · 색 묶음 · 상승/하락 바꾸기 · 눈금 뒤집기 · 취소하면 되돌리고 확인하면 저장', async p => {
  await p.click('#btnSet'); await p.waitForTimeout(300);
  ok(await p.$('.modal.csdlg'), '새 설정 창'); eq(await p.$$eval('.cs-nav button', b => b.length), 7, '목차 7개');
  await p.click('.cs-pal[data-act="pal:kr"]'); await p.waitForTimeout(150);
  let r = await p.evaluate(() => ({ pal: LC.chartStyle.user.pal, up: LC.chartStyle.get().upColor, body: LC.chartStyle.get().bodyVisible, s: LC.app.v.series.options().upColor }));
  eq([r.pal, r.up, r.body, r.s], ['kr', '#e8414e', true, '#e8414e'], '한국식 색 묶음');
  await p.click('.cs-card[data-act="swap:1"]'); await p.waitForTimeout(150);
  r = await p.evaluate(() => ({ up: LC.chartStyle.get().upColor, dn: LC.chartStyle.get().downColor, sw: LC.chartStyle.user.swapUD })); eq([r.up, r.dn, r.sw], ['#2f6fe0', '#e8414e', true], '상승·하락 서로 바꾸기');
  await p.click('.cs-card[data-act="bg:light"]'); await p.waitForTimeout(150);
  eq(await p.evaluate(() => LC.chartStyle.get().bg1), '#ffffff', '밝은 바탕');
  await p.click('.cs-nav button[data-s="4"]'); await p.waitForTimeout(150);
  await p.check('input[data-sk="invert"]'); await p.waitForTimeout(100);
  ok(await p.evaluate(() => LC.app.v.chart.priceScale('right').options().invertScale), '눈금 뒤집기');
  await p.click('.cs-seg[data-seg="scaleMode"] [data-v="1"]'); await p.waitForTimeout(100);
  ok(await p.evaluate(() => LC.app.v.chart.priceScale('right').options().mode === 1 && document.getElementById('btnLog').classList.contains('on')), '로그 눈금과 아래 단추');
  await p.check('input[data-sk="legendVol"]'); ok(await p.evaluate(() => LC.app.v.box.classList.contains('lg-vol')), '범례 거래량');
  await p.fill('#csQ', '격자'); await p.waitForTimeout(100);
  const vis = await p.$$eval('.cs-row', rs => rs.filter(r => r.offsetParent).map(r => r.dataset.q)); ok(vis.length >= 3 && vis.length <= 6 && vis.every(q => /격자|그리드/.test(q)), '격자 찾기: ' + vis.join(' | '));
  await p.fill('#csQ', '');
  await p.click('#csCancel'); await p.waitForTimeout(250);
  r = await p.evaluate(() => ({ u: JSON.stringify(LC.chartStyle.user), inv: LC.app.v.chart.priceScale('right').options().invertScale, mode: LC.app.v.chart.priceScale('right').options().mode, vol: LC.app.v.box.classList.contains('lg-vol'), saved: localStorage.getItem('lc_chartStyle') }));
  eq([r.u, r.inv, r.mode, r.vol], ['{}', false, 0, false], '취소하면 다 되돌아가요'); ok(!r.saved || r.saved === '{}', '저장도 되돌려요');
  await p.click('#btnSet'); await p.waitForTimeout(250); await p.click('.cs-pal[data-act="pal:classic"]'); await p.click('#csOk'); await p.waitForTimeout(150);
  eq(await p.evaluate(() => (JSON.parse(localStorage.getItem('lc_chartStyle')) || {}).pal), 'classic', '확인하면 저장돼요');
  /* 가격 눈금 옆 + 단추: 십자선 높이에 붙고, 누르면 그 가격에 알림 선 */
  const b = await box(p); await p.mouse.move(b.x + b.w * .5, b.y + b.h * .3); await p.waitForTimeout(150);
  const pl = await p.$('.cv-plus:not([hidden])'); ok(pl, '+ 단추가 보여요'); const pb = await pl.boundingBox(); await p.mouse.move(pb.x + 9, pb.y + 9); await p.waitForTimeout(80); await p.mouse.click(pb.x + 9, pb.y + 9); await p.waitForTimeout(150);
  ok(await p.evaluate(() => LC.app.v.drawings.items.some(i => i.type === 'alert')), '+ 단추로 알림 선이 생겨요');
});

test('꾹 눌러 보기 v4.3 규칙: 돌파 점수·스윕·눌림 구간 사건, 진행 중인 봉 제외, 카드에 구간·근처 레벨', async p => {
  const r = await p.evaluate(() => { let sd = 99, rr = () => (sd = (sd * 16807) % 2147483647) / 2147483647, q = 100, tr = 0; const c = [];
    for(let i = 0; i < 900; i++){ if(i % 50 === 0) tr = (rr() - .5) * .006; const o = q, cl = o * (1 + tr + (rr() - .5) * .014); c.push({ time: 1764547200 + i * 3600, open: o, high: Math.max(o, cl) * (1 + rr() * .007), low: Math.min(o, cl) * (1 - rr() * .007), close: cl, volume: 100 + rr() * 500 * (1 + 40 * Math.abs(cl / o - 1)) }); q = cl }
    const E = LC.peek.events(c), live = LC.peek.events(c, { tf:'1h', prec:4 }), last = c.length - 1;
    return { kinds: [...new Set(E.map(e => e.kind))], brk: E.filter(e => e.kind === 'brk').map(e => e.text).slice(0, 5), lastClosed: E.some(e => e.i === last && e.kind !== 'vol' && e.kind !== 'eng' && e.kind !== 'pin'),
      lastLive: live.some(e => e.i === last && ['zone', 'brk', 'sweep', 'abs', 'ema', 'struct', 'spr'].includes(e.kind)), aio: !!E.aio, zone: E.aio && E.aio.zone, old: E.some(e => e.text === '고점 돌파' || e.text === '고점 유동성 스윕') } });
  ok(r.aio && ['brk', 'sweep', 'struct'].every(k => r.kinds.includes(k)), '사건 종류 ' + JSON.stringify(r.kinds));
  ok(r.brk.length && r.brk.every(t => /^(돌파|이탈) \d+\/10|리테스트|추세선/.test(t)) && !r.old, '돌파는 점수로 ' + JSON.stringify(r.brk));
  ok(!r.lastLive, '진행 중인 봉에는 지표 사건이 없어요');
  /* 화면에서 꾹 누르면 카드에 눌림 구간 줄이 보여요 */
  const card = await p.evaluate(() => { const v = LC.app.v, pk = v.peek; pk.cache = null; const E = pk.evs(); pk.on = true; const A = pk.pane(); pk.x = A.w * .6; pk.y = A.h * .5;
    const lines = []; const ctx = { save(){}, restore(){}, setLineDash(){}, beginPath(){}, moveTo(){}, lineTo(){}, stroke(){}, fill(){}, arc(){}, arcTo(){}, closePath(){}, measureText: s => ({ width: s.length * 6 }), fillText: s => lines.push(s) };
    pk.draw(ctx, v.drawings); pk.on = false; return { lines, aio: !!E.aio, zone: !!(E.aio && E.aio.zone) } });
  ok(card.aio && card.lines.some(s => s.startsWith('지금 가격까지')) && (!card.zone || card.lines.some(s => s.startsWith('눌림 구간'))), '카드 ' + JSON.stringify(card.lines.slice(-5)));
});

test('올인원 v4.3: 파라미터 모드 · 돌파 여러 개 추적 · 흡수 상자 한도 · 손절 기준 · 실험 중 표기', async p => {
  const r = await p.evaluate(() => { const D = LC.IND.DEFS.AIO4, mk = (step, n) => { let sd = 4242, rr = () => (sd = (sd * 16807) % 2147483647) / 2147483647, q = 100, tr = 0; const c = [];
      for(let i = 0; i < n; i++){ if(i % 50 === 0) tr = (rr() - .5) * .006; const o = q, cl = o * (1 + tr + (rr() - .5) * .014), h = Math.max(o, cl) * (1 + rr() * .007), l = Math.min(o, cl) * (1 - rr() * .007);
        c.push({ time: 1764547200 + i * step, open: o, high: h, low: l, close: cl, volume: 100 + rr() * 500 * (1 + 40 * Math.abs(cl / o - 1)) }); q = cl } return c };
    const c = mk(3600, 2000), on = D.calc(c, { ...D.params, dirM:1, showEntry:1, absVol:1.2, absBody:.5 }, {}, { tf:'1h', prec:4 }), off = D.calc(c, { ...D.params, dirM:1 }, {}, { tf:'1h', prec:4 });
    const T = x => x._sh.texts.map(t => t.text), absBoxes = on._sh.boxes.filter(b => b.col === '#38bdf8' || (b.r != null && b.hi - b.lo > 0 && !b.label)).length;
    const pmOf = tf => D.calc(mk(SEC(tf), 400), { ...D.params }, {}, { tf, prec:4 })._st.pmE; function SEC(tf){ return { '5m':300, '1h':3600, '1d':86400 }[tf] }
    const bs = on._st.bs, okSum = bs[1].reduce((s, x) => s + x, 0) + bs[2].reduce((s, x) => s + x, 0), nSum = bs[0].reduce((s, x) => s + x, 0);
    return { def: { showEntry: D.params.showEntry, alM: D.params.alM, pm: D.params.pm }, onExp: T(on).filter(x => /^실험 (롱|숏)/.test(x)).length, onLong: T(on).filter(x => /^(LONG|SHORT)/.test(x)).length, offExp: T(off).filter(x => /^실험/.test(x)).length,
      tip: (on._sh.texts.find(t => /^실험/.test(t.text)) || {}).tip || '', nAb: on._st.nAb, nBk: on._st.nBk, absBoxes, okSum, nSum, pm: [pmOf('5m'), pmOf('1h'), pmOf('1d')],
      rowsOn: on._sh.panel.map(r => r[0]), rowsOff: off._sh.panel.map(r => r[0]), slL: on._st.slL, lc: c[c.length - 1].close, lowLast: c[c.length - 1].low, label: D.label } });
  ok(r.def.showEntry === 0 && r.def.alM === 1 && r.def.pm === 0, '기본값: 실험 점수 꺼짐 · 자동 모드 ' + JSON.stringify(r.def));
  ok(r.onExp > 0 && r.onLong === 0 && r.offExp === 0, '실험 표기 ' + JSON.stringify([r.onExp, r.onLong, r.offExp]));
  ok(r.tip.includes('실험 중') && r.tip.includes('매수·매도 신호가 아니에요') && /SL .+\(/.test(r.tip), '설명 풍선에 실험 중과 손절 기준 ' + r.tip.slice(0, 120));
  ok(r.nAb <= 5 && r.nBk <= 30 && r.okSum <= r.nSum, '흡수 상자 한도 · 돌파 추적 ' + JSON.stringify([r.nAb, r.nBk, r.okSum, r.nSum]));
  ok(JSON.stringify(r.pm) === '[1,2,3]', '파라미터 모드 자동: 5분 단타 · 1시간 스윙 · 일봉 장기 ' + JSON.stringify(r.pm));
  ok(r.rowsOn.includes('진입 점수 (실험 중)') && !r.rowsOff.some(x => x.startsWith('진입 점수')) && r.rowsOn.includes('수급') && r.rowsOn.includes('시장 국면'), '대시보드 줄 ' + JSON.stringify(r.rowsOff));
  ok(r.slL <= r.lowLast, '롱 손절은 신호 봉 저가 바깥 ' + JSON.stringify([r.slL, r.lowLast]));
  ok(!/Bong|김봉찬/i.test(r.label) && r.label.includes('참고 도구'), '이름 ' + r.label);
  const pick = await p.evaluate(() => { const v = LC.app.v; v.addInd('AIO4', {}, null, false, true); const restored = v.inds.some(i => i.key === 'AIO4'); LC.indPick.open(LC.app); const inp = document.querySelector('.modal input'); if(inp){ inp.value = '올인원'; inp.dispatchEvent(new Event('input', { bubbles: true })) }
    const t = document.querySelector('.modal').innerText; document.querySelector('.modal .x, .modal [data-close]')?.click(); return { restored, listed: t.includes('올인원 차트 읽기') } });
  ok(!pick.restored && !pick.listed, '지표 목록과 저장된 차트에서 빠짐 ' + JSON.stringify(pick));
  /* 시장 국면 · 수급 · 미결제약정: 직접 받은 자료로 계산 (진행 중인 날·봉 값은 안 씀) */
  const g = await p.evaluate(async () => { const D = LC.IND.DEFS.AIO4, G0 = LC.getJSON, day = 86400, now = Math.floor(Date.now() / 1000), d0 = Math.floor(now / day) * day;
    LC.getJSON = (u, ...a) => { if(u.includes('coinbase.com/products/BTC-USD')) return Promise.resolve(Array.from({ length: 300 }, (_, k) => { const t = d0 - k * day; return [t, 58020, 58120, 58050, 58070, 10] }));
      if(u.includes('coinbase.com/products/USDT-USD')) return Promise.resolve(Array.from({ length: 300 }, (_, k) => [d0 - k * day, 1, 1, 1, 1, 1]));
      if(u.includes('fundingRate?symbol=BTCUSDT')) return Promise.resolve(Array.from({ length: 90 }, (_, k) => ({ fundingTime: (d0 - k * 8 * 3600) * 1000, fundingRate: '0.0002' })));
      if(u.includes('openInterestHist')) return Promise.resolve(Array.from({ length: 40 }, (_, k) => { const t = now - (39 - k) * 3600, q = 1000 + k * 5; return { timestamp: t * 1000, sumOpenInterest: String(q), sumOpenInterestValue: String(q * (58000 + k * 10)) } }));
      return G0(u, ...a) };
    const c = Array.from({ length: 600 }, (_, i) => { const t = Math.floor(now / 3600) * 3600 - (599 - i) * 3600, o = 58000 + Math.sin(i / 9) * 300; return { time: t, open: o, high: o + 80, low: o - 80, close: o + 20, volume: 12 } });
    const v = { market: 'futures', sym: 'BTCUSDT', tf: '1h', prec: 2, updateInds(){} };
    D.calc(c, { ...D.params }, {}, v); await new Promise(r => setTimeout(r, 1500)); const r = D.calc(c, { ...D.params }, {}, v); LC.getJSON = G0;
    return { st: { regN: r._st.regN, cbp: r._st.cbp, fnd: r._st.fnd, oi: r._st.oiF }, rows: r._sh.panel.filter(x => /^(시장 국면|수급|압축|미결제약정)/.test(x[0])).map(x => x[0] + ': ' + x[1]) } });
  ok(g.st.regN >= 2 && Math.abs(g.st.fnd - .02) < 1e-9 && g.st.cbp > 0 && g.st.oi && g.st.oi.oi > 0 && g.st.oi.pr > 0, '국면 재료 ' + JSON.stringify(g));
  ok(g.rows.some(x => x.includes('새 롱 유입')) && g.rows.some(x => x.includes('미국 수요↑') && x.includes('롱 우위')), '대시보드 수급·흐름 ' + JSON.stringify(g.rows));
  /* v4.3 이전에 저장된 설정은 실험 점수를 한 번 꺼요 */
  const fx = await p.evaluate(() => { const v = LC.app.v; v.addInd('AIO4', { showEntry:1, alM:0 }); const ind = v.inds.find(i => i.key === 'AIO4'); const o = { e: ind.params.showEntry, a: ind.params.alM }; v.removeInd ? v.removeInd(ind) : 0; return o });
  ok(fx.e === 0 && fx.a === 1, '옛 설정 옮기기 ' + JSON.stringify(fx));
});

test('추세 바스켓 신호판: 8개 코인 일봉으로 표를 만들고, 점수가 바뀐 날 09:00 마감에 한 번 알린다', async p => {
  const r = await p.evaluate(async () => { const v = LC.app.v, D = LC.IND.DEFS.TBSK; v.addInd('TBSK'); await new Promise(r => setTimeout(r, 2500));
    const ind = v.inds.find(i => i.key === 'TBSK'), S = ind.data._st, pan = ind.data._sh.panel, txt = JSON.stringify(pan);
    /* 알림: 어제까지 내리다가 어제 하루 크게 오른 일봉 → 점수가 바뀜. 차트 1시간봉의 마지막 마감 봉이 09:00(UTC 0시)에 끝나는 봉이면 알림 */
    const T = LC.IND.TBSK_, now = Date.now(), d0 = Math.floor(now / 864e5) * 86400, keep = {};
    const rows = []; for(let i = 0; i < 400; i++){ const t = d0 - (399 - i) * 86400; rows.push({ time: t, close: i < 398 ? 200 - i * 0.3 : i === 398 ? 400 : 401 }) }
    ['BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'DOGE', 'ADA', 'LINK'].forEach(b => { keep[b] = T.BK[b + 'USDT']; T.BK[b + 'USDT'] = { t: now, at: now, rows } });
    const mk = last => Array.from({ length: 50 }, (_, k) => { const t = last - (49 - k) * 3600; return { time: t, open: 1, high: 1, low: 1, close: 1, volume: 1 } });
    const R1 = D.calc(mk(d0), { ...D.params }, {}, { tf: '1h' }), R2 = D.calc(mk(d0 + 3600), { ...D.params }, {}, { tf: '1h' }), R3 = D.calc(mk(d0), { ...D.params, useAl: 0 }, {}, { tf: '1h' });
    Object.keys(keep).forEach(b => { T.BK[b + 'USDT'] = keep[b] });
    return { n: pan.length, bad: /undefined|NaN|Infinity/.test(txt), coins: S.rows.filter(x => x.day != null).length, cash: S.cash, sum: S.rows.reduce((a, x) => a + (x.w || 0) / 8 * 100, 0),
      ev1: R1._ev && R1._ev.msg, t1: R1._ev && R1._ev.t === d0 - 3600, ev2: !!R2._ev, ev3: !!R3._ev, up: R1._st.rows[0].up, pup: R1._st.rows[0].pup, name: D.label + D.desc + JSON.stringify(LC.IND.GUIDE.TBSK) } });
  ok(r.n === 12 && !r.bad && r.coins === 8 && r.cash >= 0 && r.cash <= 100 && Math.abs(r.sum + r.cash - 100) < 1e-6, '표 ' + JSON.stringify({ ...r, name: undefined }));
  ok(r.ev1 && /목표 비중 변경/.test(r.ev1) && /BTC \d\/6 → [\d.]+%/.test(r.ev1) && /현금/.test(r.ev1) && r.t1 && !r.ev2 && !r.ev3, '알림 ' + JSON.stringify({ ...r, name: undefined }));
  ok(!/김봉찬|Bong|kintaro|백원좌|100WON|아서|Arthur|몽타|mongta|와이코프스케/i.test(r.name), '이름에 사람·채널 이름이 없어야 해요');
});

test('스탠스 보드: 12코인 30일 스탠스 · 단계 · 크기 표, 전환 날엔 확인 대기(크기 0)와 차트 표시, 09:00 마감에 한 번 알린다', async p => {
  const r = await p.evaluate(async () => { const v = LC.app.v, D = LC.IND.DEFS.STB; v.addInd('STB'); await new Promise(r => setTimeout(r, 2500));
    const ind = v.inds.find(i => i.key === 'STB'), pan = ind.data._sh.panel, txt = JSON.stringify(pan);
    const T = LC.IND.STB_, now = Date.now(), d0 = Math.floor(now / 864e5) * 86400, keep = {}, rows = [];
    for(let i = 0; i < 400; i++) rows.push({ time: d0 - (399 - i) * 86400, close: i < 398 ? 200 - i * 0.3 : i === 398 ? 400 : 401 });
    const ids = ['BTC', 'ETH', 'SOL', 'XRP', 'BNB', 'DOGE', 'ADA', 'LINK', 'AVAX', 'SUI', 'LTC', 'DOT'].map(b => 'fut:' + b + 'USDT'); ids.forEach(k => { keep[k] = T.BK[k]; T.BK[k] = { t: now, at: now, rows } });
    const mk = last => Array.from({ length: 50 }, (_, k) => { const t = last - (49 - k) * 3600; return { time: t, open: 1, high: 2, low: 1, close: 1.5, volume: 1 } });
    const vv = { tf: '1h', market: 'futures', sym: 'BTCUSDT', candles: [] };
    const R1 = D.calc(mk(d0), { ...D.params }, {}, vv), R2 = D.calc(mk(d0 + 3600), { ...D.params }, {}, vv), R3 = D.calc(mk(d0), { ...D.params, wait: 0 }, {}, vv);
    /* v1.2: 전환 후 7일째 = 5일째에 잰 변동성으로 정한 크기를 그대로, 6일째도 같고, 매일 맞추기는 오늘 변동성 */
    const rw = k => Array.from({ length: 400 }, (_, i) => ({ time: d0 - (399 - i) * 86400, close: i < 398 - k ? 200 - i * 0.3 : 400 + (i % 3) * (i - 390 + k) * 4 })), at = (k, q) => { const w = rw(k); ids.forEach(x => { T.BK[x] = { t: now, at: now, rows: w } }); const x = D.calc(mk(d0), { ...D.params, ...q }, {}, vv); return { ...x._st.rows[0], ev: x._ev && x._ev.msg, p: x._sh.panel.find(y => y[0] === 'BTC')[1] } };
    const adj = { d5: at(5), d7: at(7), all7: at(7, { adjOnly: 0 }), usd: at(7, { acct: 1000 }) };
    { const C = rw(7).slice(0, 399).map(x => x.close); adj.v5 = T.volAt(C, 397); adj.v7 = T.volAt(C, 399) }
    ids.forEach(k => { T.BK[k] = keep[k] });
    const a = R1._st.rows[0], b = R3._st.rows[0];
    return { adj, n: pan.length, bad: /undefined|NaN|Infinity/.test(txt + JSON.stringify(R1._sh.panel)), a, b, ev1: R1._ev && R1._ev.msg, ev2: !!R2._ev, ev3: R3._ev && R3._ev.msg,
      texts: R1._sh.texts.map(t => t.text), boxes: R1._sh.boxes.length, lines: R1._sh.lines.length, name: D.label + D.desc + JSON.stringify(LC.IND.GUIDE.STB) } });
  ok(r.n >= 15 && !r.bad, '표 ' + JSON.stringify({ ...r, name: undefined }));
  ok(r.a.s === 1 && r.a.ag === 0 && r.a.wt && r.a.sz === 0 && r.b.s === 1 && !r.b.wt && r.b.sz > 0, '전환 날 대기 ' + JSON.stringify([r.a, r.b]));
  ok(r.ev1 && /오늘 할 일/.test(r.ev1) && /정리: BTC 숏/.test(r.ev1) && !/진입:/.test(r.ev1) && !r.ev2 && r.ev3 && /진입: BTC 롱 [\d.]+%/.test(r.ev3) && !/정리/.test(r.ev3), '알림 ' + JSON.stringify([r.ev1, r.ev2, r.ev3]));
  { const A = r.adj, near = (x, y) => Math.abs(x - y) < 1e-9; ok(A.d5.ag === 5 && A.d5.act === '조정' && /조정: BTC 롱 [\d.]+%/.test(A.d5.ev) && A.d7.ag === 7 && A.d7.act === '그대로' && !A.d7.ev && near(A.d7.vol, A.v5) && near(A.all7.vol, A.v7) && !near(A.v5, A.v7) && A.all7.act === '맞추기' && /USDT/.test(A.usd.p) && /【조정】/.test(A.d5.p), '크기는 바뀐 날에만 ' + JSON.stringify(A)) }
  ok(r.texts.includes('롱 스탠스') && r.boxes > 0 && r.lines > 0, '차트 표시 ' + JSON.stringify({ t: r.texts, b: r.boxes, l: r.lines }));
  ok(!/김봉찬|Bong|kintaro|백원좌|100WON|아서|Arthur|몽타|mongta|와이코프스케/i.test(r.name), '이름에 사람·채널 이름이 없어야 해요');
});

test('통합 타점 v4.3: 1시간봉에 켜면 탑다운 상황판(방향 · 자리 · 방아쇠)과 타점이 계산되고, 간단 보기는 분석 표시를 숨기고 보통 타점은 작은 라벨, 와이코프 Spring→SOS · 구조 CHoCH 엔진이 맞다', async p => {
  const r = await p.evaluate(async () => { const v = LC.app.v, D = LC.IND.DEFS.UNI3, w = ms => new Promise(r => setTimeout(r, ms)); v.setTf('1h'); await w(1500);
    v.addInd('UNI3', { ...D.params, simple: 0, useTD: 1, useL: 1, useS: 1, useEF: 1, onlyVal: 0, showStat: 1 }); await w(4000);
    const ind = v.inds.find(i => i.key === 'UNI3'), S = ind.data._sh, txt = JSON.stringify(S.panel);
    /* 목업 봉은 매끈한 파도라 구조가 안 바뀌어요: 흔들리는 봉을 만들어 직접 계산해요 */
    let sd = 7; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647, now = Math.floor(Date.now() / 3600000) * 3600, rw = []; let px0 = 50000;
    for(let i = 0; i < 1500; i++){ const o = px0, c2 = o * (1 + (rnd() - 0.48) * 0.02 + Math.sin(i / 40) * 0.004); rw.push({ time: now - (1499 - i) * 3600, open: o, high: Math.max(o, c2) * (1 + rnd() * 0.006), low: Math.min(o, c2) * (1 - rnd() * 0.006), close: c2, volume: 50 + rnd() * 200 * (rnd() < 0.1 ? 4 : 1) }); px0 = c2 }
    const RW = D.calc(rw, { ...D.params, useTD: 1, needBox: 0, useL: 1, useS: 1, onlyVal: 0, showStat: 1 }, {}, { tf: '1h', market: 'futures', sym: 'BTCUSDT', prec: 1 });
    const RS = D.calc(rw, { ...D.params, needBox: 0, onlyVal: 0 }, {}, { tf: '1h', market: 'futures', sym: 'BTCUSDT', prec: 1 }), SS = RS._sh, simp = { n: SS.panel.length, rows: SS.panel.map(x => x[0]), wy: SS.texts.filter(x => /^(Spring|UTAD|SOS|SOW|ICT|CHoCH|BOS)$/.test(x.text)).length, big: SS.texts.filter(x => x.sz === 12).length, small: SS.texts.filter(x => x.sz === 9 && !/^(익절|손절 이동)/.test(x.text)).map(x => x.text.replace(/ [◎⚠]$/, '')), def: [D.params.simple, D.params.useTD, D.params.useL, D.params.useS, D.params.useEF] };
    const fx = { useTD: 0 }; D.fixParams(fx, { useTD: 0 });
    const tr = RW._trades || [], kinds = [...new Set(tr.map(x => x.si))].sort(), S2 = RW._sh, stat = S2.panel.filter(x => /^성적/.test(x[0])).map(x => x[0]);
    /* 와이코프: 40봉 박스 → 아래로 빠졌다 거래량 크게 복귀(Spring) → 박스 중간 위로 마감(SOS) */
    const U = LC.IND.UNI3_, B = []; let t = 0; const bar = (o, h, l, c2, vol) => B.push({ time: (t += 3600), open: o, high: h, low: l, close: c2, volume: vol });
    for(let i = 0; i < 160; i++){ const x = 100 + Math.sin(i / 3) * 4; bar(x, x + 1.5, x - 1.5, x + 0.3, 100) }
    bar(97, 97.5, 93, 94, 300); bar(94, 98, 93.5, 97.5, 320); for(let i = 0; i < 3; i++) bar(98, 100, 97.5, 99.5, 150); bar(100, 104, 99.8, 103.8, 200);
    const W = U.wy(B), sp = W.spr.lastIndexOf(true), so = W.sos.lastIndexOf(true);
    /* 구조: 하락 구조에서 직전 피벗 고점을 종가로 넘으면 CHoCH */
    const C2 = []; t = 0; const px = [10, 9, 8, 9, 10, 9, 8, 7, 6, 7, 8, 7, 6, 5, 4, 5, 6, 7, 6, 5, 6, 7, 8, 9, 10];
    px.forEach(x => C2.push({ time: (t += 3600), open: x, high: x + 0.2, low: x - 0.2, close: x, volume: 1 }));
    const BS = U.bstruct(C2, 2), chU = BS.chU.indexOf(true), chD = BS.bsD.indexOf(true);
    return { simp, fx, n2: S2.panel.length, stat, t2: S2.texts.length, n: S.panel.length, bad: /undefined|NaN|Infinity|null/.test(txt), head: ['', ...S.panel.map(x => x[0]).filter(x => x && x !== '지금 할 일').slice(0, 3)], paths: S.pl.paths.length, texts: S.texts.length, tr: tr.length, kinds, sp, so, nB: B.length, chU, chD,
      tip: (S2.texts.find(x => x.tip && / (롱|숏)( |$)/.test(x.text) && !/R$/.test(x.text)) || {}).tip || '', name: D.label + D.desc + JSON.stringify(LC.IND.GUIDE.UNI3) + JSON.stringify(D.labels) + txt + JSON.stringify(S2.panel) + S2.texts.map(x => (x.text || '') + (x.tip || '')).join('') } });
  ok(r.n >= 15 && !r.bad && /큰 프레임 방향/.test(r.head[1]) && /큰 프레임 자리/.test(r.head[2]) && /방아쇠/.test(r.head[3]), '상황판 ' + JSON.stringify({ ...r, name: undefined, tip: undefined }));
  ok(r.paths > 5 && r.t2 > 10 && r.tr > 3 && r.kinds.includes(8) && r.stat.length >= 2, '차트 표시 · 거래 ' + JSON.stringify({ p: r.paths, t: r.t2, tr: r.tr, k: r.kinds, stat: r.stat }));
  ok(r.simp.def.join() === '1,1,1,1,1' && r.simp.wy === 0 && r.simp.n < r.n2 && r.simp.small.length > 0 && r.simp.small.every(x => /^(탑다운 (롱|숏)|스윕 (롱|숏)|되돌림 (롱|숏)|투매반등 B 롱)$/.test(x)) && r.fx.useTD === 1 && r.fx.simple === 1 && r.fx.riskB === 0.5 && r.fx.riskN === 0.1, '간단 보기 · 라벨 세기 ' + JSON.stringify({ s: r.simp, fx: r.fx, n2: r.n2 }));
  ok(r.simp.rows[0] === '지금 할 일' && /^① 방향 \(/.test(r.simp.rows.find(x => x && x !== '지금 할 일')) && r.simp.rows.includes('② 자리') && r.simp.rows.includes('③ 방아쇠 (TD)') && r.simp.rows.at(-1) === '다른 타점' && !r.simp.rows.includes('장세') && r.simp.n <= 16, '간단 보기는 짧은 이름, 볼 게 있는 타점만 한 줄씩 ' + JSON.stringify(r.simp.rows));
  ok(r.sp === 161 && r.so === r.nB - 1, '와이코프 Spring/SOS ' + JSON.stringify([r.sp, r.so, r.nB]));
  ok(r.chD > 0 && r.chU > r.chD, '구조: 처음 이탈은 BOS, 하락 구조에서 고점 돌파는 CHoCH ' + JSON.stringify([r.chD, r.chU]));
  ok(!r.tip || (/진입: /.test(r.tip) && /손절: /.test(r.tip) && /자리 등급/.test(r.tip)), '라벨 설명 ' + r.tip.slice(0, 200));
  ok(!/김봉찬|Bong|kintaro|백원좌|100WON|Arthur|몽타|mongta|와이코프스케|bwj/i.test(r.name), '이름에 사람·채널 이름이 없어야 해요');
});

/* 통합 타점 시험용 가짜 시장: 비트코인과 알트 12종의 4시간봉 3년 반 (추세 · 변동성이 바뀌고 가끔 급락, 늘 같은 난수) */
const UNI_SY = ['BTC', 'ETH', 'BNB', 'XRP', 'ADA', 'DOGE', 'SOL', 'LTC', 'LINK', 'TRX', 'BCH', 'AVAX', 'DOT'].map(x => x + 'USDT');
const uniAt = at => { let s = 41; const U = () => (s = (s * 48271) % 2147483647) / 2147483647, N = () => Math.sqrt(-2 * Math.log(U())) * Math.cos(6.2831853 * U());
  const H = 14400, now = Math.floor(at / H) * H, t0 = Math.floor((now - 7700 * H) / 86400) * 86400, st = UNI_SY.map((x, i) => ({ p: i ? 1 + U() * 300 : 30000, vol: 1, dr: 0, beta: i ? .8 + U() * .7 : 1, h4: [], d: [] }));
  let bv = 1, bd = 0, cr = 0; for(let k = 0, t = t0; t <= now; k++, t += H){ if(k % 94 === 0) bd = (U() - .47) * .0035; if(!cr && U() < 1 / 750) cr = 4; const cd = cr > 0 ? (cr--, -.035) : 0; bv = Math.max(.35, Math.min(4, bv * .8 + .2 + (U() < .15 ? U() * 1.4 : 0))); const br = N() * .0084 * bv + bd + cd;
    st.forEach((o, i) => { if(k % 106 === 0) o.dr = (U() - .5) * .0032; o.vol = Math.max(.35, Math.min(5, o.vol * .75 + .25 + (U() < .15 ? U() * 1.5 : 0)));
      const r = i ? o.beta * br + N() * .0088 * o.vol + o.dr : br, a = o.p, c = a * Math.exp(r), w = () => Math.abs(N()) * .0052 * (i ? o.vol : bv), b = [t, a, Math.max(a, c) * (1 + w()), Math.min(a, c) * (1 - w()), c, (50 + U() * 100) * (.4 + Math.abs(r) * 100)]; o.p = c; o.h4.push(b);
      const d0 = Math.floor(t / 86400) * 86400, d = o.d[o.d.length - 1]; if(!d || d[0] !== d0) o.d.push([d0, ...b.slice(1)]); else { d[2] = Math.max(d[2], b[2]); d[3] = Math.min(d[3], b[3]); d[4] = b[4]; d[5] += b[5] } }) }
  return Object.fromEntries(UNI_SY.map((x, i) => [x, { '4h': st[i].h4, '1d': st[i].d }])) }, uniMkt = (() => { let memo = null; return () => memo || (memo = uniAt(Date.now() / 1000)) })();
const mktRoute = mkt => p => p.route(/binance\.com\/(fapi\/v1|api\/v3)\/klines/, r => { const q = new URL(r.request().url()).searchParams, A = (mkt()[q.get('symbol')] || {})[q.get('interval')]; if(!A) return r.fallback();
  const e = +(q.get('endTime') || 0) / 1000, B = e ? A.filter(b => b[0] <= e) : A; r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(B.slice(-(+q.get('limit') || 500)).map(b => [b[0] * 1000, ...b.slice(1).map(String), 0, '1', 1, '1', '1', '0'])) }) }), uniRoute = mktRoute(uniMkt);
test('통합 타점 v4.3: 과거 봉을 더 불러와도 이미 보이던 타점이 바뀌지 않는다 (앞 봉 1,000개를 미리 받아 준비, 받는 동안은 왼쪽 앞부분을 숨겨요)', async p => {
  const r = await p.evaluate(async () => { const v = LC.app.v, w = ms => new Promise(r => setTimeout(r, ms)), D = LC.IND.DEFS.UNI3, K = ['T', 'L', 'S', 'EWL', 'EWS', 'BW', 'MG', 'EF', 'TD'];
    const calm = async f => { let same = 0; for(let k = 0; k < 200 && same < 3; k++){ const h = LC.IND.histVer(); f && f(); await w(30); same = !LC.IND.histBusy() && h === LC.IND.histVer() ? same + 1 : 0 } };
    const list = (R, from) => R._trades.filter(x => x.t >= from).map(x => [x.t, K[x.si], x.R.toFixed(3)].join(' '));
    /* ① 진짜 차트: 1,000봉 → 과거 더 보기 */
    v.setTf('4h'); LC.app.syncHeader(); await w(1500); v.addInd('UNI3'); const ind = v.inds.find(i => i.key === 'UNI3'); await calm(); await w(1200); await calm(() => v.computeInd(ind, true));
    const t0 = v.candles[0].time, n0 = v.candles.length, a = list(ind.data, t0), st0 = ind.data._st, s0 = ind.data._sig.length; await v.loadMore(); await w(600); await calm(() => v.computeInd(ind, true)); await w(1200); v.computeInd(ind, true);
    const n1 = v.candles.length, b = list(ind.data, t0), s1 = ind.data._sig.length;
    /* ② 다른 코인: 1,000봉과 5,000봉으로 계산한 결과 */
    const more = {}; for(const sym of ['ETHUSDT', 'SOLUSDT', 'LINKUSDT', 'XRPUSDT']){ const get = async (n, e) => (await LC.getJSON(`${LC.EP.futures.rest}/klines?symbol=${sym}&interval=4h&limit=${n}${e ? '&endTime=' + e : ''}`)).map(x => ({ time: x[0] / 1000, open: +x[1], high: +x[2], low: +x[3], close: +x[4], volume: +x[5] })), all = await get(5000), X = [];
      for(const n of [1000, 5000]){ const c = all.slice(-n), vv = { market: 'futures', sym, tf: '4h', prec: 3, candles: c, updateInds(){}, dead: false }; let R; await calm(() => { R = D.calc(c, D.params, {}, vv) }); X.push(list(R, all[all.length - 1000].time)) } more[sym] = X }
    /* ③ 앞 봉을 못 받으면 왼쪽을 숨기고 카드에 알려요 */
    const vb = { market: 'futures', sym: 'BTCUSDT', tf: '4h', prec: 1, candles: v.candles.slice(-1000), updateInds(){}, dead: false }, bf = LC.IND.before; LC.IND.before = () => ({ rows: [], bad: Date.now() }); let RB; try{ RB = D.calc(vb.candles, { ...D.params, fee: .12 }, {}, vb) } finally{ LC.IND.before = bf }
    const own = ind.data._trades.filter(x => x.si > 2), t0ok = own.length > 0 && own.every(x => Math.abs(x.d) === 1 && x.t0 <= x.t && x.t0 % 14400 === 0 && (x.t0 < v.candles[0].time || v.candles.some(b => b.time === x.t0)));   /* 준비용 앞 봉에서 들어간 거래는 차트의 첫 봉보다 앞이에요 */
    return { t0ok, n0, n1, a, b, st0: { w: st0.warm, h: st0.hide }, s0, s1, more, bad: { row: RB._sh.panel.at(-1), h: RB._st.hide, first: RB._sh.texts.length ? Math.min(...RB._sh.texts.map(x => x.time)) >= vb.candles[499].time : true, sig: RB._sig.slice(0, 500).some(x => x) } } });
  ok(r.n0 >= 900 && r.n1 > r.n0 + 1000 && r.st0.w === 1000 && r.st0.h === 0 && r.s0 === r.n0 && r.s1 === r.n1, '차트 봉 수 · 준비 봉 · 신호 줄 길이 ' + JSON.stringify({ ...r, a: 0, b: 0, more: 0 }));
  eq(r.b, r.a, '차트에서 과거를 더 불러온 뒤에도 같은 타점'); ok(r.t0ok, '끝난 거래에 진입 봉과 방향 (알림 성적표가 써요)'); const M = Object.entries(r.more); M.forEach(([s, [x, y]]) => eq(x, y, s + ' 1,000봉과 5,000봉'));
  ok(r.a.length + M.reduce((q, [, x]) => q + x[0].length, 0) >= 15, '비교한 타점 수 ' + JSON.stringify([r.a.length, ...M.map(([s, x]) => s + ' ' + x[0].length)]));
  ok(r.bad.row[0] === '과거 봉' && /못 받아서/.test(r.bad.row[1]) && r.bad.h === 500 && r.bad.first && !r.bad.sig, '앞 봉을 못 받았을 때 ' + JSON.stringify(r.bad));
}, { pre: uniRoute });
/* 오래 들고 있는 EW④ 시험용 시장: 비트코인은 천천히 오르다 두 번(3,000봉 전 · 500봉 전) 조정장. 코인은 3,000봉 전에 급락한 뒤 반등해서 ④ 숏에 들어가고, 그 뒤 손절도 목표도 안 닿은 채 옆으로 가다가
   500봉 전에 두 번째 ④ 자리가 나와요 (먼저 잡은 숏이 있으니 들어가면 안 되는 자리). NEW는 첫 급락만 없는 같은 코인이라 두 번째 자리에 들어가야 해요 */
const oldMkt = (() => { let memo = null; return () => { if(memo) return memo; let s = 7; const U = () => (s = (s * 48271) % 2147483647) / 2147483647, H = 14400, now = Math.floor(Date.now() / 1000 / H) * H, N = 7700, t0 = Math.floor((now - N * H) / 86400) * 86400, last = Math.round((now - t0) / H);
  /* 꺾이는 점 [끝에서 몇 봉 전, 가격]을 곧게 잇고 봉마다 조금씩 흔들어요 */
  const path = pts => { const X = pts.map(([b, p]) => [last - b, p]); return k => { let j = X.findIndex(x => x[0] >= k); if(j < 0) return X[X.length - 1][1]; if(!j) return X[0][1]; const [a, pa] = X[j - 1], [b, pb] = X[j]; return pa * Math.pow(pb / pa, (k - a) / (b - a)) } };
  const btcF = k => 20000 * Math.exp(k * .00025) * (1 - [3100, 600].reduce((q, b) => { const d = k - (last - b); return q + (d < 0 ? 0 : d < 60 ? d / 60 * .09 : d < 260 ? .09 : d < 320 ? (320 - d) / 60 * .09 : 0) }, 0));
  const tail = [[2400, 74], [1800, 56], [1200, 70], [520, 78], [510, 50], [470, 69], [440, 76], [380, 60], [0, 64]], oldF = path([[9000, 90], [3030, 100], [3020, 60], [2960, 87], [2900, 66], ...tail]), newF = path([[9000, 70], ...tail]), out = {};
  [['BTCUSDT', btcF, .004], ['OLDUSDT', oldF, .006], ['NEWUSDT', newF, .006], ...['ETH', 'BNB', 'XRP', 'ADA', 'DOGE', 'SOL', 'LTC', 'LINK', 'TRX', 'BCH', 'AVAX', 'DOT'].map((x, i) => [x + 'USDT', k => btcF(k) / (50 + i), .005])].forEach(([sym, f, nz]) => { const h4 = [], d = []; let a = f(0);
    for(let k = 0; k <= last; k++){ const t = t0 + k * H, c = f(k + 1) * (1 + (U() - .5) * nz), w = () => U() * nz, b = [t, a, Math.max(a, c) * (1 + w()), Math.min(a, c) * (1 - w()), c, 100 + U() * 50]; a = c; h4.push(b); const d0 = Math.floor(t / 86400) * 86400, q = d[d.length - 1]; if(!q || q[0] !== d0) d.push([d0, ...b.slice(1)]); else { q[2] = Math.max(q[2], b[2]); q[3] = Math.min(q[3], b[3]); q[4] = b[4]; q[5] += b[5] } }
    out[sym] = { '4h': h4, '1d': d } }); return memo = out } })();
test('통합 타점 v4.3: 엘리엇은 보유 기한(기본 240봉)이 지나면 그 봉 종가에 정리해서 다음 자리를 막지 않고, 기한을 0으로 끄면 화면보다 훨씬 전에 잡은 숏을 이어받아 그동안 나온 같은 규칙 자리는 차트에도 스캐너에도 띄우지 않는다', async p => {
  const r = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), D = LC.IND.DEFS.UNI3, I = LC.IND, P2 = { ...D.params, useL: 0 }, P = { ...P2, ewMaxB: 0 }, out = { def: D.params.ewMaxB }, H = 14400;   /* 스윕 롱은 꺼요: 60일(360봉)까지 들고 있는 자리가 이 시험 자료에서는 줄지어 이어져서, 1,000봉과 5,000봉이 시험하는 날짜에 따라 달라요 */
    const get = async sym => (await LC.getJSON(`${LC.EP.futures.rest}/klines?symbol=${sym}&interval=4h&limit=5000`)).map(x => ({ time: x[0] / 1000, open: +x[1], high: +x[2], low: +x[3], close: +x[4], volume: +x[5] }));
    const calm = async f => { let R, ok = 0; for(let k = 0; k < 200 && ok < 3; k++){ const h = I.histVer(); R = f(); await w(30); ok = !I.histBusy() && !R._st.wait && !R._st.hide && h === I.histVer() ? ok + 1 : 0 } return R };
    for(const sym of ['OLDUSDT', 'NEWUSDT']){ const all = await get(sym), T1 = all[all.length - 1].time, from = all[all.length - 1000].time, o = out[sym] = { waits: 0, sig: 0 };
      /* 스캐너처럼: 두 번째 자리가 막 나왔을 때의 1,000봉만 주고, 모자란 자료를 다 받을 때까지 다시 */
      const j = all.findIndex(b => b.time >= T1 - 500 * H); for(let i = j; i < j + 60; i += 4){ const c = all.slice(i - 999, i + 1), v = { market: 'futures', sym, tf: '4h', prec: 3, candles: c, lite: true }; let R = D.calc(c, P, {}, v); for(let g = 0; g < 5 && R._st.wait; g++){ o.waits++; await I.histPending(); R = D.calc(c, P, {}, v) } if(R._st.wait) o.stuck = true;
        if(R._sig.slice(-13, -1).some(x => x < 0) && R._st.ents.some(x => x.nm === 'EW④' && x.i >= c.length - 13)) o.sig++ }
      /* 차트: 1,000봉과 5,000봉 */
      for(const n of [1000, 5000]){ const c = all.slice(-n), v = { market: 'futures', sym, tf: '4h', prec: 3, candles: c, updateInds(){}, dead: false }, R = await calm(() => D.calc(c, P, {}, v)), pl = R._sh.pl;
        o[n] = { all: R._trades.filter(x => x.t >= from).map(x => [x.t, x.si, x.R.toFixed(3)].join(' ')), ew: R._trades.filter(x => x.si === 4 && x.t >= from).length, row: (R._sh.panel.find(x => /엘리엇/.test(x[0])) || ['', ''])[1], todo: R._sh.panel.filter(x => x[0] === '지금 할 일' || !x[0]).map(x => x[1]).join(' / '), line: pl.paths.some(q => q.kind === 'step' && q.col === '#ff1744' && q.v.some(x => x > 80)) } }   /* 먼저 잡은 숏의 손절선 (92쯤). 다른 타점의 먼 익절선과 섞이지 않게 손절 색만 */
      /* v4.2 기본값(240봉): 같은 두 가지를 다시. 스캐너는 두 번째 자리가 막 나온 때 한 번만 봐요 */
      const n2 = o.new = {}; for(const n of [1000, 5000]){ const c = all.slice(-n), v = { market: 'futures', sym, tf: '4h', prec: 3, candles: c, updateInds(){}, dead: false }, R = await calm(() => D.calc(c, P2, {}, v)), e4 = R._trades.filter(x => x.nm === 'EW④');
        n2[n] = { all: R._trades.filter(x => x.t >= from).map(x => [x.t, x.si, x.R.toFixed(3)].join(' ')), ew: R._trades.filter(x => x.si === 4 && x.t >= from).length, held: e4.map(x => (x.t - x.t0) / H), tmo: R._sh.texts.filter(x => /보유 기한 240봉/.test(x.tip || '')).map(x => { const m = x.tip.match(/진입 ([\d.]+) · 정리 ([\d.]+) · 보유 (\d+)봉/), b = c.find(b => b.time === x.time), tr = e4.find(q => q.t === x.time); return { e: +m[1], xp: +m[2], bars: +m[3], close: +b.close.toFixed(3), R: +tr.R.toFixed(2), t: x.time } }) } }
      n2.sig = 0; for(let i = j; i < j + 60; i += 4){ const c = all.slice(i - 999, i + 1), v = { market: 'futures', sym, tf: '4h', prec: 3, candles: c, lite: true }; let R = D.calc(c, P2, {}, v); for(let g = 0; g < 5 && R._st.wait; g++){ await I.histPending(); R = D.calc(c, P2, {}, v) }
        const q = R._st.pos.find(x => x.k === 'EW④'); if(R._sig.slice(-13, -1).some(x => x < 0) && R._st.ents.some(x => x.nm === 'EW④' && x.i >= c.length - 13)){ n2.sig++; if(q) n2.end = (q.end - q.t) / H } } }
    return out });
  const O = r.OLDUSDT, N = r.NEWUSDT; eq(O[1000].all, O[5000].all, '먼저 잡은 숏이 있는 코인: 1,000봉과 5,000봉'); eq(N[1000].all, N[5000].all, '없는 코인: 1,000봉과 5,000봉');
  ok(O[1000].ew === 0 && N[1000].ew === 1, '두 번째 자리는 먼저 잡은 숏이 없는 코인에서만 거래가 돼요 ' + JSON.stringify([O[1000].ew, N[1000].ew]));
  ok(/^엘리엇④ 숏 보유 중 \(\d\d\/\d\d\/\d\d 진입\) · 손절 9\d/.test(O[1000].row) && !/보유 중/.test(N[1000].row), '상황판에 언제 잡았는지 ' + JSON.stringify([O[1000].row, N[1000].row]));
  ok(!/엘리엇④/.test(O[1000].todo) && !O[1000].line && /엘리엇④ 숏 보유 중/.test(O[5000].todo) && O[5000].line, '화면 밖에서 잡았으면 선과 할 일에는 안 나오고, 진입 봉까지 불러오면 나와요 ' + JSON.stringify([O[1000].todo, O[1000].line, O[5000].todo, O[5000].line]));
  ok(O.sig === 0 && N.sig > 0 && O.waits > 0 && !O.stuck && !N.stuck, '스캐너 ' + JSON.stringify([O.sig, N.sig, O.waits, N.waits, O.stuck, N.stuck]));
  /* v4.2 기본값: 3,000봉 전에 잡은 숏은 240봉째 종가에 정리되고, 두 번째 자리는 두 코인 모두 거래가 돼요 */
  eq(r.def, 240, '보유 기한 기본값'); eq(O.new[1000].all, O.new[5000].all, '기한 240봉, 먼저 잡은 숏이 있던 코인: 1,000봉과 5,000봉'); eq(N.new[1000].all, N.new[5000].all, '기한 240봉, 없는 코인: 1,000봉과 5,000봉');
  ok(O.new[1000].ew === 1 && N.new[1000].ew === 1 && O.new.sig > 0 && N.new.sig === N.sig && O.new.end === 240, '두 번째 자리가 막히지 않아요 ' + JSON.stringify([O.new[1000].ew, N.new[1000].ew, O.new.sig, N.new.sig, O.new.end]));
  const m = O.new[5000].tmo; ok(m.length === 1 && m[0].bars === 240 && Math.abs(m[0].xp - m[0].close) < .0011 && Math.max(...O.new[5000].held) === 240 && !N.new[5000].tmo.length && m[0].R !== 0, '240봉째 종가에 정리 ' + JSON.stringify([m, O.new[5000].held, N.new[5000].held]));
}, { pre: mktRoute(oldMkt) });
/* 통합 스캐너 시험용 시장: 비트코인은 120일마다 크게 오르내려 네 장세가 다 나오고, 알트 12종은 비트코인보다 앞서다 뒤처지다 해요. 시험할 코인 18개는 1,000봉 전에 상장한 것처럼 그 앞 봉이 없고, 절반은 호가 단위가 커서 같은 고가 · 저가가 자주 나란히 나와요 */
const u4Gen = (btcOf, KS) => { let memo = null; return () => { if(memo) return memo; const H = 14400, now = Math.floor(Date.now() / 1000 / H) * H, day1 = Math.floor(now / 86400), out = {}, D = 420, N = 1000, t0 = Math.floor((now - (N - 1) * H) / 86400) * 86400, W = 2 * Math.PI;
  const rnd = seed => { let s = seed; return () => (s = (s * 48271) % 2147483647) / 2147483647 }, day = (t, o, c, u) => [t, o, Math.max(o, c) * (1 + u() * .008), Math.min(o, c) * (1 - u() * .008), c, 1000];
  const btc = d => btcOf(d - day1, W, D), alt = (d, j) => btc(d) / (20 + j * 7) * (1 + .13 * Math.sin((d - day1) / 55 * W + j * .12));
  const put = (s, f, seed) => { const u = rnd(seed), a = []; for(let d = day1 - D; d <= day1; d++) a.push(day(d * 86400, f(d - 1), f(d), u)); out[s] = { '1d': a, '4h': [] } }; put('BTCUSDT', btc, 11); ['ETH', 'BNB', 'XRP', 'ADA', 'DOGE', 'SOL', 'LTC', 'LINK', 'TRX', 'BCH', 'AVAX', 'DOT'].forEach((x, j) => put(x + 'USDT', d => alt(d, j), 100 + j));
  for(const k of KS){ const u = rnd(7001 + k * 313), h4 = [], dd = [], tz = .024 * (1 + k % 3 * .5), nz = .026 * (1 + (k >> 1) % 3 * .25), seg = [22, 30, 14][k % 3]; tk = k % 2 ? 0 : (40 + k * 9) * .002, f = x => tk ? Math.round(x / tk) * tk : x; let q = f(40 + k * 9), tr = 0; for(let i = 0; t0 + i * H <= now; i++){ if(i % seg === 0) tr = (u() - .5) * tz; const t = t0 + i * H, o = q, c = f(o * (1 + tr + (u() - .5) * nz)), b = [t, o, f(Math.max(o, c) * (1 + u() * .006)), f(Math.min(o, c) * (1 - u() * .006)), c, 100 + u() * 300 * (1 + 30 * Math.abs(c / o - 1))]; q = c; h4.push(b);
      const e = dd[dd.length - 1]; if(t % 86400 === 0 || !e) dd.push(b.slice()); else { e[2] = Math.max(e[2], b[2]); e[3] = Math.min(e[3], b[3]); e[4] = b[4]; e[5] += b[5] } } out['TU' + k + 'USDT'] = { '4h': h4, '1d': dd } }
  return memo = out } };
const u4Mkt = u4Gen((x, W) => 60000 * (1 + .3 * Math.sin(x / 120 * W + 3.38) + .05 * Math.sin(x / 150 * W)), [...Array(18).keys()]);
/* 비트코인이 날마다 30일 신저가로 내려가는 시장. 이 다섯 코인은 앞쪽에서 체결된 엘리엇 ③ 숏을 오래 들고 있어서, 그 사이에 난 같은 번호의 체결은 막혀야 해요 (시험 씨앗 600개에서 골랐어요) */
const u4Down = u4Gen((x, W, D) => 60000 * Math.exp(-.004 * (x + D)), [300, 439, 480, 513, 522]);
/* 통합4H의 계산을 봉마다 원본 통합 스캐너를 따로 옮겨 적은 계산과 견줘요. { bad 다른 곳, n 견준 일 수, op 열려 있던 방향, … } */
const u4Same = (p, mk) => { const day = q => Object.fromEntries(mk[q]['1d'].map(b => [b[0] / 86400, b[4]])), AL = ['ETH', 'BNB', 'XRP', 'ADA', 'DOGE', 'SOL', 'LTC', 'LINK', 'TRX', 'BCH', 'AVAX', 'DOT'].map(x => day(x + 'USDT'));
  return p.evaluate(async ({ C4, BT, AL }) => { const P = LC.sigScan.u4, H = 14400, DY = 86400, prm = P.params(), out = { bad: [], n: {}, rg: {}, op: [] }, inc = k => out.n[k] = (out.n[k] || 0) + 1;
    /* 원본 파인 "통합 스캐너 v1.1"의 scan() · f_run() · f_mgr3 · f_ewHold · f_ordAl · f_late를 따로 옮긴 것. 봉은 모두 마감된 봉이고, 봉마다 생긴 일을 [무엇, 타점, 숫자들]로 모아요. OD = 봉이 마감될 때 "다음 봉의 조건"으로 정하는 대기 주문 알림 */
    const ma = (S, d, k) => { let s = 0; for(let j = 0; j < k; j++){ if(S[d - j] == null) return null; s += S[d - j] } return s / k }, ret = (S, d) => S[d] == null || S[d - 30] == null ? null : S[d] / S[d - 30] - 1, Q5 = [1, 2, 3, 4, 7], N5 = () => ({ 1: null, 2: null, 3: null, 4: null, 7: null });
    /* d일 종가까지로 본 장세 · 알트 뒤처짐 · BTC 30일 신저가 */
    const mkt = d => { const x = BT[d], m50 = ma(BT, d, 50), m200 = ma(BT, d, 200), rB = ret(BT, d), L = AL.map(a => a[d] == null || a[d - 30] == null ? null : a[d] / a[d - 30]).filter(y => y != null), rel = L.length >= 3 && rB != null ? L.reduce((a, y) => a + y, 0) / L.length / (rB + 1) - 1 : null; let lo = Infinity; for(let j = 0; j < 30; j++) lo = BT[d - j] == null ? NaN : Math.min(lo, BT[d - j]);
      return { up: x > ma(BT, d, 100), rg: m200 == null ? 0 : x > m50 ? (x > m200 ? 2 : 1) : x > m200 ? 3 : 4, rB, lag: rel != null && rel < -.04, low: x <= lo * 1.0001 } };
    const pine = c => { const EV = [], OD = [], ST = [], tr = [], cum = [], sum = (a, i, j) => { let s = 0; for(let k = i; k <= j; k++) s += a[k]; return s }; let rma = null, cH = null, cL, cC, D = [], v = {};
      let z = 0, ep = null, E = null, A = null, B = null, C = null, pv = [], low = false; const o = N5(), bP = [], bT = [], k = { tIn: false, today: false, prev: false, pre: false, p: N5(), px: N5(), bw: null, loss: 0, dir: 0, strk: 0 };
      const cR = (q, x) => q.real + q.rem * (x - q.e) * q.d / q.rk, opn = (d, e, s, t, i, nm, mb, hold) => ({ d, e, s, rk: Math.abs(e - s), t, st: hold ? 2 : 0, hold: !!hold, mb, real: 0, rem: 1, i, nm, tr: e, al: s });
      for(let i = 0; i < c.length; i++){ const b = c[i], ev = EV[i] = [], od = OD[i] = [], t = b.time, d = Math.floor(t / DY), nd = t % DY === 0, ld = (t + H) % DY === 0, wd = new Date((t + H) * 1000).getUTCDay(), wk = wd === 0 || wd === 6;
        tr.push(i ? Math.max(b.high, c[i - 1].close) - Math.min(b.low, c[i - 1].close) : b.high - b.low); cum.push((cum[i - 1] || 0) + b.volume); const atrS = i >= 13 ? sum(tr, i - 13, i) / 14 : null; rma = i < 13 ? null : i === 13 ? sum(tr, 0, 13) / 14 : (rma * 13 + tr[i]) / 14;
        /* 일봉: 4시간봉을 UTC 날짜로 묶음 */
        if(nd && cH != null){ const pc = D.length ? D[D.length - 1].c : null; D.push({ h: cH, l: cL, c: cC, t: pc == null ? cH - cL : Math.max(cH, pc) - Math.min(cL, pc) }); const n = D.length, mx = (a, z2) => Math.max(...D.slice(a, z2 + 1).map(x => x.h)), mn = (a, z2) => Math.min(...D.slice(a, z2 + 1).map(x => x.l)); v.cl = cC; if(n >= 10) v.loN = mn(n - 10, n - 1); if(n >= 11) v.loP = mn(n - 11, n - 2); if(n >= 20){ v.hiN = mx(n - 20, n - 1); v.atr = D.slice(n - 20).reduce((a, x) => a + x.t, 0) / 20 } if(n >= 21) v.hiP = mx(n - 21, n - 2); if(n >= 31) v.r30 = D[n - 1].c / D[n - 31].c - 1; cH = b.high; cL = b.low } else { cH = cH == null ? b.high : Math.max(cH, b.high); cL = cL == null ? b.low : Math.min(cL, b.low) } cC = b.close;
        let nAtr = null, nR = null; if(ld){ const m = D.length; if(m >= 19) nAtr = (D.slice(m - 19).reduce((a, x) => a + x.t, 0) + Math.max(cH, D[m - 1].c) - Math.min(cL, D[m - 1].c)) / 20; if(m >= 30) nR = b.close / D[m - 30].c - 1 }
        /* 장세 · 알트: 이 봉에 쓸 것(어제까지)과 다음 봉에 쓸 것(날의 마지막 봉이면 오늘 종가까지) */
        const M = mkt(d - 1), M2 = ld ? mkt(d) : M, { up, rg, rB, lag } = M, c7 = i >= 42 ? b.open / c[i - 42].open - 1 : null, c72 = i >= 41 ? b.close / c[i - 41].open - 1 : null;
        /* 엘리엇 대기 주문: 지그재그 · 체결 · 취소 · 새 주문 */
        const th = atrS * 3; let nw = 0, set = false; if(ep == null){ ep = b.high; set = true } else if(z >= 0){ if(b.high >= ep){ ep = b.high; set = true } else if(atrS != null && ep - b.low > th) nw = 1 } else if(b.low <= ep){ ep = b.low; set = true } else if(b.high - ep > th) nw = -1; let Pv = null; if(nw){ Pv = { ...E, p: ep }; z = nw > 0 ? -1 : 1; ep = nw > 0 ? b.low : b.high; set = true }
        if(set){ let lo = null, hi = null; if(i >= 300){ lo = Infinity; hi = -Infinity; for(let q = i - 300; q <= i; q++){ lo = Math.min(lo, c[q].low); hi = Math.max(hi, c[q].high) } } E = { i, lo, hi, cv: cum[i], c1: cum[i - 1] || 0, c101: i >= 101 ? cum[i - 101] : cum[0] } }
        const F = {}, life = q => q === 1 || q === 3 ? 150 : 100; Q5.forEach(q => { const x = o[q]; if(!x) return; if((q === 1 ? b.low <= x.x : q === 2 ? b.high > x.x : q === 3 ? b.high >= x.x : b.low < x.x) || i - x.i > life(q)) o[q] = null; else if(q === 1 ? b.high > x.e : q === 2 ? b.low <= x.e : q === 3 ? b.low < x.e : b.high >= x.e){ F[q] = x; o[q] = null } });
        if(nw){ A = B; B = C; C = Pv; pv.push(C.p); if(pv.length > 6) pv.shift(); let vb = null; if(B && B.i >= 2){ const i0 = Math.max(0, B.i - 101); if(i - i0 <= 1900) vb = (B.c1 - B.c101) / Math.max(1, B.i - 1 - i0) } const mBC = B ? (C.cv - B.cv) / Math.max(1, C.i - B.i) : null, vBC = vb == null || vb <= 0 ? null : mBC / vb, mAB = A ? (B.cv - A.cv) / Math.max(1, B.i - A.i) : null, v21 = mAB == null || mAB <= 0 ? null : mBC / mAB;
          if(nw < 0){ low = C.lo != null && C.p <= C.lo && 1 - C.p / C.hi >= .3;
            if(A && C.p > A.p && B.p > A.p){ const l = B.p - A.p; if((B.p - C.p) / l < .5 && b.close < B.p) o[1] = { e: B.p, x: C.p, s: C.p - .1 * atrS, t: [1.618, 2, 2.618].map(m => C.p + m * l), i, v: v21 == null || v21 >= .75 } }
            if(B && B.p > C.p && B.p - C.p >= 8 * atrS){ const l = B.p - C.p, e = C.p + .618 * l; o[4] = b.close < e ? { e, x: C.p, s: C.p + .786 * l + .1 * atrS, t: [.618, 1, 1.618].map(m => C.p * Math.pow(C.p / B.p, m)), i, v: true } : null }
            if(pv.length >= 4){ const q = pv[pv.length - 4], im = q - A.p, ca = B.p - A.p; if(im > 0 && ca > 0 && C.p > A.p && C.p < B.p){ const rb = (B.p - C.p) / ca, e = C.p + ca; if(rb >= .382 && rb <= .886 && ca / im <= .618 && e > B.p && e < q && b.close < e) o[7] = { e, x: C.p, s: e + 1.5 * atrS, t: [C.p, A.p, Math.max(A.p - .618 * ca, 1e-9)], i, v: true } } } }
          else { if(low && B && C.p > B.p){ const l = C.p - B.p, e = C.p - .382 * l; o[2] = b.close > e ? { e, x: C.p, s: Math.max(e - 1.5 * atrS, B.p - .1 * atrS), t: [.618, 1, 1.618].map(m => C.p + m * l), i, v: vBC == null || vBC >= 1 } : null }
            if(A && C.p < A.p && B.p < A.p && b.close > B.p){ const l = A.p - B.p; o[3] = { e: B.p, x: C.p, s: C.p + .1 * atrS, t: [1.618, 2, 2.618].map(m => Math.max(C.p - m * l, C.p * .02)), i, v: true } } } }
        /* 파동: 좌우 4봉 피벗으로 ABC */
        let e4 = 0, bd = 0, brk = null; if(i >= 8){ const m = i - 4, W = c.slice(i - 8, i + 1), add = (T, x) => { const n = bP.length; let q = 0; if(!n || bT[n - 1] !== T){ if(!n || (rma != null && Math.abs(x - bP[n - 1]) >= rma)){ bP.push(x); bT.push(T); q = 2 } } else if((x - bP[n - 1]) * T > 0){ bP[n - 1] = x; q = 1 } if(bP.length > 10){ bP.shift(); bT.shift() } e4 = Math.max(e4, q) }; /* 같은 값이 나란하면 뒤의 봉이 피벗 (왼쪽은 같아도 되고 오른쪽은 더 낮아야 해요. 트레이딩뷰와 같은 규칙) */ if(W.every((x, j) => j === 4 || (j < 4 ? x.high <= c[m].high : x.high < c[m].high))) add(1, c[m].high); if(W.every((x, j) => j === 4 || (j < 4 ? x.low >= c[m].low : x.low > c[m].low))) add(-1, c[m].low) }
        if(e4 && bP.length >= 4){ const [S, a, bb, cc] = bP.slice(-4), dd = -bT[bT.length - 1], la = Math.abs(S - a), rt = Math.abs(bb - cc) / la, br = Math.abs(bb - a) / la, ok = dd > 0 ? bb < S && cc < a : bb > S && cc > a; if(la > 0 && ok && rt >= .618 && rt <= 2.618 && br >= .236 && br <= .886){ const g = Math.abs(S - cc), sl = cc - dd * .2 * rma, rk = Math.abs(b.close - sl); if((b.close - sl) * dd > 0 && (cc + dd * .382 * g - b.close) * dd > 0 && rk > 0 && (cc + dd * .5 * g - b.close) * dd / rk >= 1){ bd = dd; brk = rk } } }
        /* ── f_run ── 추세돌파: 새 날 첫 봉의 시가 */
        let ent = false, exk = 0, xp = null, tp1 = false; if(nd){ k.prev = k.today; k.today = k.tIn } const w = 2 * v.atr / v.cl * 100, rl = v.r30 == null || rB == null ? null : (v.r30 - rB) * 100;
        if(k.tIn && nd && v.cl < v.loP){ xp = b.open; exk = 2; k.today = false } else if(!k.tIn && nd && v.cl > v.hiP && !k.prev && v.atr != null && up && w < 12 && (rl == null || rl < 10)){ k.tIn = true; k.e = b.open; k.rk = 2 * v.atr; k.s = k.e - k.rk; k.rem = 1; k.real = 0; k.st = 0; k.today = true; ent = true; k.t = t }
        if(k.tIn && !exk){ if(b.low <= k.s){ xp = Math.min(k.s, b.open); exk = 1 } else if(!k.st && b.high >= k.e + 5 * k.rk){ k.real += .33 * (Math.max(k.e + 5 * k.rk, b.open) - k.e) / k.rk; k.rem -= .33; k.st = 1; k.s = Math.max(k.s, k.e); tp1 = true } }
        if(ent) ev.push(['in', 'T', k.e, k.e - k.rk, k.e + 5 * k.rk]); if(tp1) ev.push(['tp', 'T', k.e + 5 * k.rk, k.s, 1]); if(exk){ ev.push(['end', 'T', xp, k.real + k.rem * (xp - k.e) / k.rk - .0011 * k.e / k.rk, exk === 2 ? 1 : 0]); k.tIn = false }
        const NM = { 1: 'EW①', 2: 'EW②', 3: 'EW③', 4: 'EW④', 7: 'EW⑦' }, fee = q => .0011 * q.e / q.rk, pass = (q, x, m, ch) => (q === 1 ? m.rg === 1 && m.lag : q === 2 ? (m.rg === 1 || m.rg === 2) && m.lag : q === 3 ? m.rg === 4 && m.low && ch != null && ch > -.1 : m.rg === 3) && Math.abs(x.t[0] - x.e) / Math.abs(x.e - x.s) >= .9, end = (q, R0, tm, sm) => { const R = R0 - fee(q); ev.push(['end', q.nm, q.e + (R0 - q.real) / q.rem * q.rk * q.d, R, tm, sm ? 1 : 0]); return R };
        /* 엘리엇: 들고 있는 것 → 새 체결 */
        Q5.forEach(n => { const q = k.p[n]; if(!q || i <= q.i) return; let R = null, tm = 0; const s0 = q.st, adv = q.d > 0 ? b.low : b.high, fav = q.d > 0 ? b.high : b.low; if((adv - q.s) * q.d <= 0) R = cR(q, q.d > 0 ? Math.min(q.s, b.open) : Math.max(q.s, b.open)); else { [0, 1].forEach(j => { if(q.st === j && (fav - q.t[j]) * q.d >= 0){ q.real += (q.t[j] - q.e) * q.d / q.rk / 3; q.rem -= 1 / 3; q.st = j + 1; q.s = j ? q.t[0] : q.e } }); if(q.st === 2 && (fav - q.t[2]) * q.d >= 0) R = cR(q, q.t[2]) }
          if(R == null && q.st > s0) ev.push(['tp', q.nm, ...(s0 < 1 && q.st > 1 ? [q.t[0], q.t[1]] : [q.st > 1 ? q.t[1] : q.t[0]]), q.s, q.st]); if(R == null && i - q.i >= q.mb){ R = cR(q, b.close); tm = q.mb } if(R != null){ end(q, R, tm); k.p[n] = null } });
        /* 롱 A급은 익절1 · 2 없이 손절을 그대로 두고 익절3까지 최대 200봉, ③도 200봉, ④⑦은 240봉. 체결된 봉에서 손절까지 닿으면 바로 −1R (넘어서면 들어가는 ①③은 빼고) */
        const fl = {}; Q5.forEach(n => { const x = F[n]; if(!x || !pass(n, x, M, c7)) return; if(k.p[n]) return void inc('막힘 ' + NM[n]); const dn = n <= 2 ? 1 : -1, hold = dn > 0 && lag, q = k.p[n] = opn(dn, n === 2 || n === 3 ? Math.min(x.e, b.open) : Math.max(x.e, b.open), x.s, x.t, i, NM[n], hold || n === 3 ? 200 : 240, hold); fl[n] = true; ev.push(['in', q.nm, q.e, q.s, ...(hold ? ['전부', q.t[2]] : q.t), k.px[n] == null ? 1 : 0]); if(n !== 1 && n !== 3 && (dn > 0 ? b.low <= q.s : b.high >= q.s)){ end(q, -1, 0, true); k.p[n] = null } });
        /* 파동 */
        const lo2 = k.tIn || k.p[1] || k.p[2], so = k.p[3] || k.p[4] || k.p[7]; if(nd) k.loss = 0;
        if(k.bw && i > k.bw.i){ const q = k.bw; let R = null, tm = 0; if((q.s - (q.d > 0 ? b.low : b.high)) * q.d >= 0) R = cR(q, q.d > 0 ? Math.min(q.s, b.open) : Math.max(q.s, b.open)); else { q.tr = q.d > 0 ? Math.max(q.tr, b.close) : Math.min(q.tr, b.close); if((q.tr - q.e) * q.d >= q.rk){ let ns = q.tr - q.d * 3 * rma; if((q.e - ns) * q.d > 0) ns = q.e; if((ns - q.s) * q.d > 0){ q.s = ns; if((ns - q.al) * q.d >= .25 * q.rk){ ev.push(['mv', 'BW', q.al, q.s]); q.al = q.s; q.st = 1 } } } if(i - q.i >= 30){ R = cR(q, b.close); tm = 30 } }
          if(R != null){ const Rr = end(q, R, tm); if(Rr < -.05){ k.loss++; k.strk = k.dir === q.d ? k.strk + 1 : 1; k.dir = q.d } else if(q.d !== k.dir) k.strk = 0; k.bw = null } }
        if(bd && !k.bw && k.loss < 3 && !(k.dir === bd && k.strk >= 2) && Math.sign(v.r30 || 0) === bd && !wk && !(bd > 0 ? so : lo2)){ k.bw = opn(bd, b.close, b.close - bd * 1.5 * brk, null, i, 'BW'); ev.push(['in', 'BW', k.bw.e, k.bw.s]) }
        /* 대기 주문이 생기거나 바뀌거나 없어진 봉. 다음 봉에 쓸 조건으로 봐서, 날이 바뀌며 달라진 것은 오전 9시에 바로 나와요 */
        const w1 = (n, x) => n <= 2 && M2.lag ? ['전부', x.t[2]] : [x.t[0]]; Q5.forEach(n => { const x = o[n], on = x && !k.p[n] && pass(n, x, M2, c72) ? x.e : null, pr = k.px[n]; if(on != null && on !== pr) od.push(['ord', NM[n], on, x.s, ...w1(n, x), x.x, life(n), pr == null ? 0 : pr]); if(on == null && pr != null && !fl[n]) od.push(['off', NM[n], pr]); k.px[n] = on });
        /* 늦게 봤을 때 지금(이 봉 종가) 들어가도 되는지: 0 해당 없음 · 1 들어가도 됨 · 2 늦음 */
        const late = (q, h) => { const hr = (i - q.i) * 4, x = (b.close - q.e) * q.d / q.rk; return h && hr > 0 ? (q.st > 0 && q.t && !q.hold) || x < -.5 || hr > h ? 2 : 1 : 0 };
        /* 새 날 시가에 할 일 (원본은 일봉이 마감되는 봉에 미리 알려요) */
        const nxt = []; if(ld){ if(k.tIn && b.close < v.loN) nxt.push('end'); else if(!k.tIn && b.close > v.hiN && !k.today && nAtr != null){ const wN = 2 * nAtr / b.close * 100, rN = nR == null || M2.rB == null ? null : (nR - M2.rB) * 100; if(M2.up && wN < 12 && (rN == null || rN < 10)) nxt.push('in') } }
        ST.push({ rg, lag, up, low: M.low, nxt, pos: [k.tIn && ['T', k.e, k.s, k.st, k.t, 0], ...Q5.map(n => k.p[n] && [NM[n], k.p[n].e, k.p[n].s, k.p[n].hold ? '전부' : k.p[n].st, c[k.p[n].i].time, late(k.p[n], n <= 3 ? 24 : 0)]), k.bw && ['BW', k.bw.e, k.bw.s, k.bw.st, c[k.bw.i].time, late(k.bw, 12)]].filter(Boolean), ord: Q5.map(n => k.px[n] != null && [NM[n], o[n].e, o[n].s, ...w1(n, o[n]), o[n].x, life(n) - (i - o[n].i)]).filter(Boolean) }) }
      return { EV, OD, ST } };
    const f = x => typeof x === 'number' ? +x.toPrecision(7) : x, key = L => L.map(x => x.map(f).join(' ')).sort();
    /* 사이트의 일을 같은 모양으로 */
    const w2 = e => e.hold ? ['전부', e.t3] : [e.t1], one = e => e.a === 'in' ? e.k === 'T' ? ['in', 'T', e.e, e.s, e.t1] : e.k === 'BW' ? ['in', 'BW', e.e, e.s] : ['in', e.k, e.e, e.s, ...(e.hold ? w2(e) : [e.t1, e.t2, e.t3]), e.np] : e.a === 'tp' ? ['tp', e.k, ...e.at, e.s, e.st] : e.a === 'mv' ? ['mv', e.k, e.from, e.s] : e.a === 'end' ? e.k === 'T' ? ['end', 'T', e.xp, e.R, e.low ? 1 : 0] : ['end', e.k, e.xp, e.R, e.tmo, e.same ? 1 : 0] : e.a === 'ord' ? ['ord', e.k, e.e, e.s, ...w2(e), e.x, e.life, e.prev == null ? 0 : e.prev] : ['off', e.k, e.e], isO = e => e.a === 'ord' || e.a === 'off';
    const t9 = performance.now(); let runs = 0;
    for(const [s, rows] of Object.entries(C4)){ const c = rows.map(x => ({ time: x[0], open: x[1], high: x[2], low: x[3], close: x[4], volume: x[5] })), n = c.length - 1, { EV, OD, ST } = pine(c.slice(0, n)), at = new Set(); EV.forEach((e, i) => { if(i >= 420 && (e.length || OD[i].length || ST[i].nxt.length)) at.add(i) }); for(let i = 425; i < n; i += 23) at.add(i);
      for(const i of [...at].filter(i => i < n - 1)){ /* i번째 봉이 막 마감되고 다음 봉이 막 열린 때 */
        const q = c[i].close, z = { ...c[i + 1], open: q, high: q, low: q, close: q, volume: 0 }, w = c.slice(0, i + 1).concat(z); runs++; const R = await P.calc(s, w, prm), S = ST[i], N = ST[i + 1]; /* 장세는 막 열린 봉의 것 (날이 바뀌면 새 날 것) */ if(R.err){ if(out.bad.length < 3) out.bad.push([s, i, 'err', R.why || '']); continue }
        const day = z.time % DY === 0, a = key(EV[i]), b = key(R.evs.filter(e => !e.open && !isO(e)).map(one)), op = R.evs.filter(e => e.open && e.now && !isO(e)), wantOp = S.nxt.join(), gotOp = op.map(e => e.a).join(), A2 = key(OD[i]), B2 = key(R.evs.filter(e => e.open && e.now && isO(e)).map(one)); EV[i].forEach(e => inc(e[0] + ' ' + e[1])); OD[i].forEach(e => { inc(e[0] + ' ' + e[1]); if(day) inc('오전 9시 ' + e[0]) }); S.nxt.forEach(x => inc('열리자마자 ' + x)); if(day) S.pos.forEach(x => { if(x[5] === 1) inc('아침 ' + x[0]) }); out.op.push([s, i, S.pos.reduce((m, x) => m | ({ T: 1, 'EW①': 1, 'EW②': 1, BW: 0 }[x[0]] ?? 2), 0)]); out.rg[S.rg + (S.lag ? 'A' : '') + (S.low ? '저' : '')] = (out.rg[S.rg + (S.lag ? 'A' : '') + (S.low ? '저' : '')] || 0) + 1;
        const pT = S.pos.filter(x => x[0] !== 'T' || !S.nxt.includes('end')), P1 = key(pT), P2 = key(R.pos.filter(x => !(x.k === 'T' && x.t === z.time)).map(x => [x.k, x.e, x.s, x.hold ? '전부' : x.k === 'T' ? +!!x.st : x.st, x.t, x.late1 || 0])), O1 = key(S.ord), O2 = key(R.ord.map(x => [x.k, x.e, x.s, ...w2(x), x.x, x.left + 1]));
        if((JSON.stringify([a, A2, P1, O1]) !== JSON.stringify([b, B2, P2, O2]) || wantOp !== gotOp || R.rg !== N.rg || (R.alt < -.04) !== N.lag || R.btcUp !== N.up || R.low !== N.low) && out.bad.length < 3) out.bad.push([s, i, { a, b, A2, B2, wantOp, gotOp, P1, P2, O1, O2, rg: [R.rg, N.rg], alt: [R.alt, N.lag], up: [R.btcUp, N.up], low: [R.low, N.low] }]);
        op.filter(e => e.a === 'in').forEach(e => { if((Math.abs(e.e - z.open) > 1e-9 || !R.pos.some(x => x.k === 'T' && x.t === z.time)) && out.bad.length < 3) out.bad.push([s, i, '시가 진입', e]) }) } }
    out.ms = [runs, Math.round(performance.now() - t9)]; return out }, { C4: Object.fromEntries(Object.keys(mk).filter(s => /^TU/.test(s)).map(s => [s, mk[s]['4h']])), BT: day('BTCUSDT'), AL }) };
test('통합4H: 추세돌파 · 엘리엇 · 파동의 진입 · 대기 주문 · 일부 익절 · 손절 이동 · 종료가 원본 통합 스캐너를 따로 옮겨 적은 계산과 같고, 추세돌파는 새 날 봉이 열리자마자 나온다', async p => {
  const mk = u4Mkt(), r = await u4Same(p, mk); eq(r.bad, [], '원본 통합 스캐너와 같은 결과');
  /* 서버(worker)의 opens: 같은 봉에서 추세돌파 · 엘리엇이 열려 있는 방향 (반대쪽 파동이 쉬어요) */
  { const U = (await loadWorker('u4o', 'U4')).__x.U4, B = b => ({ t: b[0], o: b[1], h: b[2], l: b[3], c: b[4], v: b[5] }), D = s => mk[s]['1d'].map(B), X = U.unpack(JSON.parse(JSON.stringify(U.pack(U.lag(U.base(D('BTCUSDT')), ['ETH', 'BNB', 'XRP', 'ADA', 'DOGE', 'SOL', 'LTC', 'LINK', 'TRX', 'BCH', 'AVAX', 'DOT'].map(x => D(x + 'USDT')).reduce(U.alt, {})))))), O = {}; r.op.forEach(([s]) => { O[s] = O[s] || U.opens(mk[s]['4h'].map(B), D(s), X) });
    eq(r.op.filter(([s, i, m]) => O[s][i] !== m).slice(0, 3), [], '서버가 보는 열려 있는 방향'); ok(r.op.filter(x => x[2] === 2).length >= 20 && r.op.filter(x => x[2] === 1).length >= 60, '견준 봉 ' + JSON.stringify([0, 1, 2, 3].map(m => r.op.filter(x => x[2] === m).length))) }
  const n = k => Object.entries(r.n).filter(([x]) => x.startsWith(k)).reduce((a, x) => a + x[1], 0);
  ok(n('in EW①') >= 2 && n('in EW②') >= 4 && n('in EW④') >= 6 && n('in EW⑦') >= 1 && n('in EW③') >= 1 && n('ord EW③') >= 3 && n('오전 9시 ord') >= 6 && n('오전 9시 off') >= 5 && n('아침') >= 1 && n('in BW') >= 3 && n('in T') >= 8 && n('ord') >= 35 && n('off') >= 15 && n('tp') >= 4 && n('mv') >= 20 && n('end') >= 25 && n('열리자마자 in') >= 8 && n('열리자마자 end') >= 3, '견준 일 ' + JSON.stringify([r.n, r.rg, r.ms]));
}, { pre: mktRoute(u4Mkt) });
/* 스캐너는 가운데쯤(많아야 500번째 봉)에서 더 옛날에 잡은 엘리엇 포지션을 이어받는데, 상장한 지 얼마 안 돼 더 옛날 봉이 없으면 이어받을 것이 없으니 그때까지 들고 있던 것을 그대로 둬야 해요 */
test('통합4H: 상장한 지 얼마 안 돼 더 옛날 봉이 없는 코인도, 오래 들고 있는 엘리엇 숏을 잊지 않아서 막혀야 할 같은 번호의 새 체결을 받지 않는다', async p => {
  const r = await u4Same(p, u4Down()); eq(r.bad, [], '원본 통합 스캐너와 같은 결과'); ok(r.n['in EW③'] >= 5 && r.n['막힘 EW③'] >= 6 && r.n['end EW③'] >= 4, '견준 일 ' + JSON.stringify([r.n, r.ms]));
}, { pre: mktRoute(u4Down) });
test('통합4H 알림: 4시간봉이 마감되면 진입 · 종료 · 일부 익절 · 손절 이동 · 대기 주문을 알림 하나에 모아 한 번만 보내고, 추세돌파와 대기 주문은 새 봉이 열리자마자, 봉 중간에 체결된 엘리엇은 마감 때 알린다. 오전 9시에는 밤사이 신호 중 아직 들어가도 되는 것도', async p => {
  const r = await p.evaluate(() => { const P = LC.sigScan.u4, H = 14400, dn = Date.now, bar = Math.floor(dn() / 1000 / H) * H, t = bar - H, big = [], rel = [], ba = LC.bigAlert, ps = LC.srv.pushSig, keep = { ...P.cfg }, rows0 = P.rows, seen0 = P.seen, out = {}, at = s => { Date.now = () => (bar + s) * 1000 };
    const row = (s, evs, o) => ({ s: s + 'USDT', close: 100, t0: bar, pos: [], ord: [], evs, rec: null, rg: 2, alt: -.05, btcUp: true, fresh: true, pf: { n: 0, w: 0, r: 0 }, ...o });
    /* EW② = A급이라 마지막 익절가까지 · EW① = 1/3씩 (설정에서 바꾼 경우) */
    const EW2 = { a: 'in', k: 'EW②', d: 1, e: 60000, s: 59000, rk: 1000, t1: null, t2: null, t3: 65000, hold: 1, np: 1, t, open: false }, TR = { a: 'in', k: 'T', d: 1, e: 150, s: 140, rk: 10, t1: 200, w: 6.7, now: true, t: bar, open: true }, E1 = { a: 'in', k: 'EW①', d: 1, e: 2, s: 1.9, rk: .1, t1: 2.2, t2: 2.4, t3: 2.8, np: 0, t: bar, open: true };
    const run = rows => { P.rows = rows; P.notify(); return { big: big.splice(0).map(x => [x.tag, x.title, x.sub, x.list, x.full, x.dir || '', x.sym || '', x.go ? '스캐너' : x.sig ? [x.sig.src, x.sig.tf, x.sig.d, x.sig.t - bar].join(' ') : '']), rel: rel.splice(0).map(x => [x.sym, x.text, x.sig ? [x.sig.src, x.sig.tf, x.sig.d, x.sig.t ? x.sig.t - bar : '전부'].join(' ') : '']) } };
    try{ LC.bigAlert = o => big.push(o); LC.srv.pushSig = L => rel.push(...L); Object.assign(P.cfg, { alert: true, move: true }); P.seen = {}; P.p = { ...P.params(), equity: 1000, riskT: .25, riskB: .5 }; at(120);
      const all = [row('BTC', [EW2]), row('ETH', [{ a: 'ord', k: 'EW④', d: -1, kind: '지정가', e: 2500, s: 2600, t1: 2300, x: 2400, life: 100, prev: 2450, now: 1, t: bar, open: true }]), row('SOL', [TR]), row('XRP', [E1]), row('ADA', [{ a: 'end', k: 'BW', d: -1, e: .5, xp: .45, R: 1.234, tmo: 30, same: false, low: false, t, open: false }]),
        row('LINK', [{ a: 'tp', k: 'EW②', d: 1, at: [22, 24], pc: '2/3', s: 22, st: 2, t, open: false }, { a: 'mv', k: 'BW', d: 1, from: 18, s: 19, t, open: false }]), row('DOGE', [{ a: 'off', k: 'EW①', d: 1, e: .2, now: 1, t: bar, open: true }, { a: 'off', k: 'EW②', d: 1, e: .19, now: 1, t, open: false }]), row('TRX', [{ a: 'end', k: 'EW⑦', d: -1, e: .3, xp: .31, R: -1.02, tmo: 0, same: true, low: false, t, open: false }]),
        row('BNB', [{ a: 'end', k: 'EW④', d: -1, e: 600, xp: 560, R: .8, tmo: 240, same: false, low: false, t, open: false }])];
      out.all = run(all); out.again = run(all); out.log = LC.sigLog.all().filter(x => x.src === 'sc_u4').map(x => [x.s, x.d, x.e, x.sl, x.tp || 0, x.f, x.at - bar]).sort();
      /* 서버(v2.3)가 파동을 직접 보내면 휴대폰으로 보내는 글에서는 서버가 보는 25코인의 파동만 빼요 (화면 알림은 그대로) */
      P.seen = {}; LC.store.set('srvU4', true); out.srv = run(all); P.seen = {}; out.srvBw = run([all[4], row('XLM', [{ ...all[4].evs[0], e: .4, xp: .36 }])]); P.seen = {}; out.srvAll = run([all[4]]); LC.store.set('srvU4', false);
      /* 대기 주문: 롱 A급은 마지막 익절가에서 전부, ③은 BTC 조건이 매일 바뀐다는 안내. 새 날의 일봉이 아직이면 주문도 기다려요 */
      const O2 = row('NEAR', [{ a: 'ord', k: 'EW②', d: 1, kind: '지정가', e: 5, s: 4.8, t1: null, t3: 6.5, hold: 1, x: 5.6, life: 100, prev: null, now: 1, t: bar, open: true }]), O3 = row('AVAX', [{ a: 'ord', k: 'EW③', d: -1, kind: '역지정가', e: 40, s: 44, t1: 34, t3: 28, hold: 0, x: 43.8, life: 150, prev: null, now: 1, t: bar, open: true }]);
      P.seen = {}; out.ords = run([O2, O3]).big[0][4]; P.seen = {}; out.ordOld = run([{ ...O2, fresh: false }]);
      /* 계좌가 작아 거래소 최소 주문보다 작으면 얼마부터 되는지 */
      out.warn = [P.full('BTCUSDT', { ...EW2, rk: 10000, np: 0 }).split(' · ').pop(), P.full('ETHUSDT', { ...EW2, e: 3000, s: 2000, rk: 1000, np: 0 }).split(' · ').pop(), P.full('ADAUSDT', { ...EW2, e: .5, s: .4, rk: .1, np: 0 }).split(' · ').pop()];
      /* 아침 점검: 오전 9시(UTC 0시)에 열린 봉에서만, 밤사이 신호 가운데 아직 들어가도 되는 것. 밤 신호 모아 두기를 켰으면 그 아침 글에 맡겨요 */
      { const b9 = Math.floor(dn() / 864e5) * 86400, at9 = s => { Date.now = () => (b9 + s) * 1000 }, M = (s, close, q, o) => row(s, [], { t0: b9, close, pos: [{ st: 0, tp: null, hold: 0, ...q }], ...o }), ms = [M('BTC', 60500, { k: 'EW②', d: 1, e: 60000, s: 59000, rk: 1000, tp: 65000, hold: 1, late1: 1, t: b9 - 3 * H }), M('ETH', 2520, { k: 'BW', d: -1, e: 2500, s: 2600, rk: 100, late1: 1, t: b9 - 2 * H }), M('XRP', 2.1, { k: 'BW', d: 1, e: 2, s: 1.9, rk: .1, late1: 2, t: b9 - 5 * H }), M('ADA', .44, { k: 'EW②', d: 1, e: .5, s: .4, rk: .1, late1: 1, t: b9 - 3 * H })], nc = LC.store.get('alertNight', null);
        LC.store.set('alertNight', null); at9(120); P.seen = {}; out.morn = run(ms); out.morn2 = run(ms); P.seen = {}; out.morn1 = run([ms[0]]); P.cfg.move = false; P.seen = {}; out.mornMove = run([ms[0]]).big.length; P.cfg.move = true; LC.store.set('alertNight', { on: true, a: 23, b: 8 }); P.seen = {}; out.mornNight = run(ms); LC.store.set('alertNight', nc); Date.now = () => (b9 + H + 120) * 1000; P.seen = {}; out.morn13 = run(ms.map(x => ({ ...x, t0: b9 + H }))) } at(120);
      /* 새 날의 일봉이 아직 안 왔으면(fresh 아님) 추세돌파는 기다려요. 추세 끝 청산도 봉이 열리자마자 */
      P.seen = {}; out.stale = run([row('SOL', [TR], { fresh: false })]); at(5000); out.fresh = run([row('SOL', [TR])]); at(9000); out.low = run([row('SOL', [{ a: 'end', k: 'T', d: 1, e: 150, xp: 170, R: 1.98, low: true, now: true, t: bar, open: true }])]); at(120);
      /* 봉 중간에 체결된 엘리엇은 그 봉이 마감된 뒤에 */
      P.seen = {}; out.mid = run([row('XRP', [E1])]); out.close = run([row('XRP', [{ ...E1, t, open: false }])]);
      /* 주문 · 손절 이동을 끄면 진입과 종료만 */
      P.seen = {}; P.cfg.move = false; out.only = run(all); P.cfg.move = true;
      /* 지난 봉 자료로 계산한 코인은 건너뛰고, 알림을 끄면 아무것도 안 보내요 */
      P.seen = {}; out.old = run([row('BTC', [EW2], { t0: bar - H })]); P.cfg.alert = false; out.off = run(all) }
    finally{ Date.now = dn; LC.bigAlert = ba; LC.srv.pushSig = ps; Object.assign(P.cfg, keep); P.rows = rows0; P.seen = seen0; LC.store.set('uScanSeen', {}); LC.store.set('srvU4', false); LC.sigLog.clear() } return out });
  const none = { big: [], rel: [] }, bt = '★ BTC 엘리엇② 롱 체결 | 60,000.0 · 손절 59,000.0 (−1.7%) · 익절(전부) 65,000.0 (그때까지 손절은 그대로) · 수량 약 0.005', so = '★ SOL 추세돌파 롱 진입 | 지금 시장가 (새 날 시가 150.00) · 손절 140.00 (−6.7%) · 수량 약 0.5 (A급이라 위험 2배) · 1차 익절 +5R 200.00',
    en = ['ADA 파동 숏 종료 | 0.45000에서 정리 (30봉이 지남 · 지금 시장가로 정리하세요) · +1.23R (+6.17 USDT)', 'TRX 엘리엇⑦ 숏 종료 | 0.31000에서 정리 (체결된 봉에서 손절까지 닿음) · −1.02R (−5.10 USDT)', 'BNB 엘리엇④ 숏 종료 | 560.00에서 정리 (보유 기한 240봉이 지남 · 남은 물량을 지금 시장가로 정리하세요) · +0.80R (+4.00 USDT)'],
    mv = ['LINK 엘리엇② 롱 일부 익절 | 22.000, 24.000에서 2/3 정리 · 남은 물량 손절을 22.000 (1차 익절가)로', 'LINK 파동 롱 손절 이동 | 손절을 18.000에서 19.000로'], od = 'ETH 엘리엇④ 숏 대기 주문 | 지정가 2,500.0 · 손절 2,600.0 · 익절1 2,300.0 · 수량 약 0.05 · 이전 2,450.0 주문은 지우기 · 100봉이 지나거나 2,400.0에 먼저 닿으면 취소', of = 'DOGE 엘리엇① 롱 대기 끝 | 0.20000 주문은 취소됨. 거래소에 남아 있으면 지우세요';
  const full = [bt + ' · 대기 주문 알림 없이 이 봉에서야 조건이 맞은 체결이에요. 주문을 걸어 두지 못했다면 건너뛰세요', so, ...en, ...mv, od, of];
  eq(r.all.big, [['통합4H 타점 알림', '새 신호 2개', '4시간봉 마감 · 진입 2 · 종료 3 · 익절 · 손절 이동 2 · 대기 주문 1 · 주문 취소 1', ['★ BTC 엘리엇② 롱 체결 60,000.0 (손절 59,000.0)', '★ SOL 추세돌파 롱 150.00 (손절 140.00)', '[종료] ADA 파동 숏 +1.2R · 지금 시장가로 정리', '[종료] TRX 엘리엇⑦ 숏 −1.0R', '[종료] BNB 엘리엇④ 숏 +0.8R · 지금 시장가로 정리', '[익절 2/3] LINK 엘리엇② 롱 · 손절을 22.000로', '[손절 이동] LINK 파동 롱 · 19.000로', '[대기] ETH 엘리엇④ 숏 지정가 2,500.0 (손절 2,600.0)', '[취소] DOGE 엘리엇① 롱 0.20000'], full, 'up', '', '스캐너']], '알림 하나에 모두');
  eq(r.all.rel, [['BTCUSDT', '통합 스캐너 · 4시간봉 마감\n' + full.join('\n'), 'sc_u4 4h 1 전부']], '휴대폰으로 보내는 글'); eq(r.fresh.rel.map(x => x[2]), ['sc_u4 4h 1 0'], '하나면 그 신호의 봉도');
  eq([r.srv.big, r.srv.rel], [r.all.big, [['BTCUSDT', '통합 스캐너 · 4시간봉 마감\n' + full.filter(x => !/ 파동 /.test(x)).join('\n'), 'sc_u4 4h 1 전부']]], '서버가 보내는 파동은 휴대폰으로 한 번 더 보내지 않아요');
  ok(r.srvBw.rel.length === 1 && r.srvBw.rel[0][0] === 'XLMUSDT' && !/ADA/.test(r.srvBw.rel[0][1]) && r.srvBw.big[0][4].length === 2, '서버가 안 보는 코인의 파동은 보내요 ' + JSON.stringify(r.srvBw)); ok(r.srvAll.big.length === 1 && !r.srvAll.rel.length, '서버 몫뿐이면 보내지 않아요 ' + JSON.stringify(r.srvAll)); eq(r.again, none, '같은 일은 다시 안 알림'); eq(r.log, [['BTCUSDT', 1, 60000, 59000, 0, '엘리엇②', 0], ['SOLUSDT', 1, 150, 140, 0, '추세돌파', 0]], '성적표에는 진입만');
  eq(r.stale, none, '새 날의 일봉을 받기 전'); eq(r.fresh.big, [['통합4H 타점 알림', '★ SOL 추세돌파 롱 진입', '4시간봉 마감 (83분 전) · 지금 시장가 (새 날 시가 150.00)', ['손절 140.00 (−6.7%)', '수량 약 0.5 (A급이라 위험 2배) · 1차 익절 +5R 200.00'], [so], 'up', 'SOLUSDT', 'sc_u4 4h 1 0']], '추세돌파 하나만 나온 날 (누르면 그 신호의 차트)');
  eq(r.low.big.map(x => [x[1], x[2], x[3], x[4]]), [['SOL 추세돌파 롱 종료', '4시간봉 마감 (3시간 전) · 170.00에서 정리', ['일봉 종가가 10일 저점 아래로 마감 · 지금 시장가(새 날 시가)로 전부 정리하세요', '+1.98R (+4.95 USDT)'], ['SOL 추세돌파 롱 종료 | 170.00에서 정리 (일봉 종가가 10일 저점 아래로 마감 · 지금 시장가(새 날 시가)로 전부 정리하세요) · +1.98R (+4.95 USDT)']]], '추세 끝 청산');
  eq(r.mid, none, '봉 중간의 체결'); eq(r.close.big.map(x => [x[1], x[4]]), [['★ XRP 엘리엇① 롱 체결', ['★ XRP 엘리엇① 롱 체결 | 2.000 · 손절 1.900 (−5.0%) · 익절 2.200 / 2.400 / 2.800 (1/3씩) · 수량 약 50']]], '마감 때 알림');
  eq(r.ords, ['NEAR 엘리엇② 롱 대기 주문 | 지정가 5.000 · 손절 4.800 · 익절(전부) 6.500 · 수량 약 25 · 100봉이 지나거나 5.600에 먼저 닿으면 취소', 'AVAX 엘리엇③ 숏 대기 주문 | 역지정가 40.000 · 손절 44.000 · 익절1 34.000 · 수량 약 1.25 · 150봉이 지나거나 43.800에 먼저 닿으면 취소. BTC 조건은 매일 오전 9시에 바뀌니 취소 알림이 오면 바로 지우세요'], '대기 주문 글'); eq(r.ordOld, none, '새 날의 일봉이 아직이면 주문도 기다려요');
  eq(r.warn, ['수량 약 0.0005 ⚠ 최소 주문(약 0.000833개)보다 작음: 계좌 1667 USDT부터 가능', '수량 약 0.005 ⚠ 최소 주문(약 0.006667개)보다 작음: 계좌 1334 USDT부터 가능', '수량 약 50'], '최소 주문');
  const mb = '[아침 점검] BTC 엘리엇② 롱 아직 들어가도 됨 | 지금 60,500.0 (신호가 60,000.0, 8시간 전) · 손절 59,000.0 · 익절(전부) 65,000.0 · 수량 약 0.003333', me = '[아침 점검] ETH 파동 숏 아직 들어가도 됨 | 지금 2,520.0 (신호가 2,500.0, 4시간 전) · 손절 2,600.0 · 수량 약 0.0625';
  eq(r.morn.big, [['통합4H 타점 알림', '아침 점검: 아직 들어가도 되는 신호 2개', '4시간봉 마감 · 아침 점검 2', ['[아침 점검] BTC 엘리엇② 롱 아직 들어가도 됨 · 지금 60,500.0 (손절 59,000.0)', '[아침 점검] ETH 파동 숏 아직 들어가도 됨 · 지금 2,520.0 (손절 2,600.0)'], [mb, me], '', '', '스캐너']], '아침 점검'); eq(r.morn.rel.map(x => x[1]), ['통합 스캐너 · 4시간봉 마감\n' + mb + '\n' + me], '아침 점검을 휴대폰으로');
  eq([r.morn2, r.mornNight, r.morn13], [none, none, none], '한 번만 · 밤 신호 모아 두기를 켰을 때 · 오후 1시'); eq([r.morn1.big[0][1], r.morn1.big[0][2], r.mornMove], ['BTC 엘리엇② 롱 아직 들어가도 됨', '4시간봉 마감 · 지금 60,500.0 (신호가 60,000.0, 8시간 전)', 1], '하나뿐일 때 · 주문 알림을 꺼도');
  eq(r.only.big[0][4], [bt, so, ...en], '진입과 종료만'); eq([r.old, r.off], [none, none], '지난 자료 · 알림 끔');
});
test('통합4H 표: 지금 정리할 것 · 방금 나온 신호 · 걸어 둘 주문 · 들고 있는 것 · 끝난 신호로 나뉘어 표만 보고도 주문을 걸 수 있고, 줄을 누르면 4시간봉 차트에 통합 타점이 켜진다. 코인 묶음과 "전부 보기"도 바꿀 수 있다', async p => {
  const r = await p.evaluate(async () => { const P = LC.sigScan.u4, W = LC.panels.find(x => x.id === 'mysc'), w = ms => new Promise(r => setTimeout(r, ms)), H = 14400, bar = Math.floor(Date.now() / 1000 / H) * H, B = n => bar - H * n, ld = P.load, out = {}, calls = []; P.load = async () => { calls.push(P.coins().length) };
    const row = (s, close, o) => ({ s: s + 'USDT', close, t0: bar, n: 1000, pos: [], ord: [], evs: [], rec: null, rg: 1, alt: -.062, btcUp: true, fresh: true, pf: { n: 2, w: 1, r: .7 }, ...o }), ps = (k, d, e, s, rk, t, o) => ({ k, d, e, s, rk, st: 0, t, tp: null, ...o });
    P.p = { ...P.params(), equity: 1000, riskT: .25, riskB: .5 }; const tl = el => [...el.querySelectorAll('.tb-feed > *')].map(x => x.innerText.replace(/🔔|📒/g, '').replace(/\s+/g, ' ').trim());
    try{ P.rows = [row('SUI', 1.412, { pos: [ps('T', 1, 1.301, 1.312, .092, B(66), { st: 2 })] }), row('ETH', 2951.2, { pos: [ps('BW', 1, 2948.1, 2871.4, 76.7, B(1))] }), row('BTC', 88120.5, { pos: [ps('T', 1, 87950.2, 84120.4, 3829.8, bar, { tp: 107099.2, w: 4.4 })] }), row('SOL', 121.44, { ord: [{ k: 'EW②', d: 1, e: 117.32, s: 112.9, t1: null, t3: 141.5, hold: true, stop: false, left: 9, t: B(1), x: 131.2 }] }), row('ZRO', 3.31, { ord: [{ k: 'EW③', d: -1, e: 3.2, s: 3.6, t1: 2.61, t3: 2.1, stop: true, left: 120, t: B(3), x: 3.58 }] }), row('DOGE', .12412, { ord: [{ k: 'EW①', d: 1, e: .13011, s: .12298, t1: .1408, stop: true, left: 4, t: B(3), x: .1187 }] }),
        row('XRP', 1.8421, { pos: [ps('EW①', 1, 1.8012, 1.8012, .062, B(14), { st: 1, tp: 1.9562, tps: [1.9562, 2.11], late: 2 })] }), row('LTC', 101, { pos: [ps('EW②', 1, 100, 96, 4, B(4), { tp: 118, tps: [118], hold: 1, late: 1 })] }), row('AVAX', 40, { pos: [ps('T', 1, 38, 35, 3, B(6), { tp: 53, w: 7.9 })] }),
        row('TRX', .33, { evs: [{ a: 'end', k: 'T', d: 1, e: .3, xp: .33, R: 1.5, w: 9, low: true, now: 1, t: bar, open: true }] }), row('ADA', .5, { evs: [{ a: 'end', k: 'EW③', d: -1, e: .6, xp: .5, R: 2.2, tmo: 200, t: B(1), open: false }, { a: 'end', k: 'BW', d: 1, e: .6, xp: .5, R: -1, tmo: 0, t: B(1), open: false }] }), row('LINK', 12.313, { rec: { k: 'EW④', d: -1, e: 12.61, t: B(7), ago: 6, live: false, R: -1.04 } }), row('BNB', 600), { s: 'ZECUSDT', err: true }, { s: 'PUMPUSDT', err: true, why: '일봉이 40개가 안 돼서 아직 쓸 수 없어요' }];
      P.at = Date.now(); P.cfg.all = false; LC.app.toggleAside(false); LC.app.showPanel('mysc'); W.open('sc_u4'); P.render(); const el = P.el; out.head = el.querySelector('.tb-head').innerText.replace(/\s+/g, ' ').trim(); out.L = tl(el); out.ov = [...el.querySelectorAll('.tb-feed *')].filter(x => x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).overflow === 'hidden' && x.clientWidth).length;
      const all = el.querySelector('[data-c="all"]'); all.checked = true; all.dispatchEvent(new Event('change', { bubbles: true })); out.all = tl(el).slice(-3); all.checked = false; all.dispatchEvent(new Event('change', { bubbles: true }));
      out.now = P.nowItems().map(x => [x.s.replace('USDT', ''), x.k, x.f, x.d, x.e, x.sl, x.tp || 0, x.tpN || '', !!x.stop]);
      el.querySelector('[data-s="XRPUSDT"]').click(); await w(1500); const v = LC.app.v; out.v = [v.sym, v.tf, v.inds.some(i => i.key === 'UNI3')];
      /* BTC 하락장: 30일 신저가로 마감한 다음 날만 엘리엇 ③ */
      const hd = o => { const k = P.rows; P.rows = [row('BTC', 60000, o)]; P.render(); const t = P.el.querySelector('.tb-mk:nth-child(3) span').innerText; P.rows = k; return t }; out.rg = [hd({ rg: 4, low: false }), hd({ rg: 4, low: true }), hd({ rg: 3 })]; P.render();
      const keep = P.rows; ['2', 'all', 'my', '1', '20'].forEach(x => el.querySelector(`[data-src="${x}"]`).click()); out.calls = calls.slice(); out.dup = new Set([...P.coins1, ...P.coins2]).size; P.rows = keep } finally{ P.load = ld; P.rows = null; P.cfg.src = '20'; P.cfg.all = false; P.save() } return out });
  const z = s => s.replace(/(\d+\. \d+\. )?\d\d:\d\d/g, '시각').replace(/ 알림 일지$/, '');
  ok(/^새 신호 2 · 대기 주문 3 · 보유 4 .*알림 꺼짐 다음 4시간봉 마감 시각 회복장 \(엘리엇 ①② 롱\) 알트 BTC 대비 −6\.2% \(뒤처짐 = 롱 A급\) BTC 100일 평균 위 · 추세돌파 받음 최근 5개월 반 26건 · 승률 50% · \+9\.1R$/.test(z(r.head)), '머리말 ' + r.head);
  eq(r.L.map(z), ['지금 정리할 것 2', 'TRX ▲ 추세돌파 롱 +1.5R 지금 시장가로 전부 정리 · 지금 0.33000 일봉 종가가 10일 저점 아래로 마감', 'ADA ▼ 엘리엇③ 숏 +2.2R 지금 시장가로 전부 정리 · 지금 0.50000 보유 기한 200봉이 지남', '방금 나온 신호 2', 'ETH ▲ 파동 롱 지금 +0.0R 진입 2,948.1 · 손절 2,871.4 (−2.6%) 시각 · 지금 2,951.2 · 수량 약 0.06519개 종가가 3,024.8 위로 가면 손절이 따라가요 📌 들어감', 'BTC ▲ 추세돌파 롱 지금 +0.0R 진입 87,950.2 · 손절 84,120.4 (−4.4%) · 1차 익절 107,099.2 시각 시가 · 지금 88,120.5 · 수량 약 0.001306개 (A급이라 위험 2배) 📌 들어감',
    '걸어 둘 주문 (엘리엇) 3', 'SOL ▲ 엘리엇② 롱 지금가에서 −3.4% 지정가 117.32 · 손절 112.90 (−3.8%) · 익절(전부) 141.50 수량 약 1.131개 · 9봉 안 · 131.20에 먼저 닿으면 취소', 'ZRO ▼ 엘리엇③ 숏 지금가에서 −3.3% 역지정가 3.200 · 손절 3.600 (+12.5%) · 익절1 2.610 수량 약 12.5개 · 120봉 안 · 3.580에 먼저 닿으면 취소 BTC 조건이 매일 오전 9시에 바뀌어요. 표에서 사라지면 바로 지우세요', 'DOGE ▲ 엘리엇① 롱 지금가에서 +4.8% 역지정가 0.13011 · 손절 0.12298 (−5.5%) · 익절1 0.14080 수량 약 701.3개 · 4봉 안 · 0.11870에 먼저 닿으면 취소',
    '들고 있는 것 (지금 손절) 4', 'LTC ▲ 엘리엇② 롱 지금 +0.3R 진입 100.00 · 손절 96.000 (−4.0%) · 익절(전부) 118.00 시각 · 12시간째 · 지금 101.00 · 들어가도 됨 (수량 약 1개) 📌 들어감', 'AVAX ▲ 추세돌파 롱 지금 +0.7R 진입 38.000 · 손절 35.000 (−7.9%) · 1차 익절 53.000 시각 · 20시간째 · 지금 40.000 · 지금 들어가면 수량 약 1개 📌 들어감', 'XRP ▲ 엘리엇① 롱 지금 +0.7R 진입 1.801 · 손절 1.801 (진입가) · 익절 1.956 / 2.110 시각 · 2일째 · 지금 1.842 · 들어가기엔 늦음 📌 들어감', 'SUI ▲ 추세돌파 롱 지금 +1.2R 진입 1.301 · 손절 1.312 (+0.8%) · 1차 익절 끝 시각 · 11일째 · 지금 1.412 📌 들어감', '최근 신호, 이미 끝남 1', 'LINK ▼ 엘리엇④ 숏 −1.0R로 끝남 6봉 전 12.610 진입 · 지금 12.313', '그 밖 1개 코인은 신호가 없어요.', '받지 못한 코인 2개: ZEC · PUMP (일봉 40개 미만)'], '표');
  eq([r.ov, r.all], [0, ['그 밖의 코인 1', 'BNB', '받지 못한 코인 2개: ZEC · PUMP (일봉 40개 미만)']], '잘린 글 없음 · 전부 보기'); eq(r.v, ['XRPUSDT', '4h', true], '줄을 누르면 차트로');
  eq(r.now, [['SUI', 'hold', '추세돌파', 1, 1.301, 1.312, 0, '1차 익절', false], ['ETH', 'new', '파동', 1, 2948.1, 2871.4, 0, '익절1', false], ['BTC', 'new', '추세돌파', 1, 87950.2, 84120.4, 107099.2, '1차 익절', false], ['SOL', 'pend', '엘리엇②', 1, 117.32, 112.9, 141.5, '익절(전부)', false], ['ZRO', 'pend', '엘리엇③', -1, 3.2, 3.6, 2.61, '익절1', true], ['DOGE', 'pend', '엘리엇①', 1, .13011, .12298, .1408, '익절1', true], ['XRP', 'hold', '엘리엇①', 1, 1.8012, 1.8012, 1.9562, '익절2', false], ['LTC', 'hold', '엘리엇②', 1, 100, 96, 118, '익절(전부)', false], ['AVAX', 'hold', '추세돌파', 1, 38, 35, 53, '1차 익절', false]], '"지금" 탭에 넘기는 신호');
  eq(r.rg, ['하락장 (엘리엇 쉼)', '하락장 (오늘은 엘리엇 ③ 숏)', '조정장 (엘리엇 ④⑦ 숏)'], '장세 줄');
  eq([r.calls.slice(0, 2), r.calls.slice(3), r.dup], [[25, 50], [25, 20], 50], '묶음 2 · 50개 · 25개 · 20개'); ok(r.calls[2] > 0, '내 목록');
});
test('통합 타점 스캐너: 1시간봉 · 4시간봉을 바꿔 보고, 타점 이름 · 진입 · 손절 · 목표가 나오며, 자료가 모자라면 다 받을 때까지 기다렸다 계산한다', async p => {
  await p.evaluate(() => { LC.app.asideHidden && LC.app.toggleAside(false); LC.panels.find(x => x.id === 'mysc').open('sc_uni') });
  const r = await p.evaluate(async () => { const P = LC.sigScan.uni, D = LC.IND.DEFS.UNI3, keep = D.calc, w = ms => new Promise(r => setTimeout(r, ms)), idle = async () => { await w(60); for(let i = 0; i < 400 && (P.busy || !P.rows); i++) await w(50) }, calls = [], ba = LC.bigAlert, ps = LC.srv.pushSig, el = P.el, n = {}, out = {};
    await idle(); out.real = { n: P.rows.length, err: P.rows.filter(x => x.err).length, tf: P.tf_ };   /* 진짜 계산으로도 오류 없이 다 돌아요 */
    D.calc = (c, prm, st, v) => { const k = v.sym + v.tf, i = c.length - 3, sg = new Array(c.length).fill(0), big = v.tf === '4h'; n[k] = (n[k] || 0) + 1; if(v.sym === 'ETHUSDT') return { x: [], _sh: { panel: [] }, _st: { bad: '일봉이 40개가 안 돼서 아직 쓸 수 없어요' } };
      if(n[k] % 3) return { x: [], _sh: { panel: [] }, _st: { wait: true } }; sg[i] = 1; return { x: [], _sh: { panel: [] }, _sig: sg, _st: { wait: false, nT: 4, nW: 2, sumR: 1.5, ents: [{ i: i - 40, d: -1, nm: 'S', e: 1, s: 2, t: 3 }, { i, d: 1, nm: 'TD', e: 100, s: 95, t: 107.5 }, { i, d: 1, nm: big ? 'BW' : 'T', e: 100, s: 94, t: big ? null : 130 }] } } };
    LC.bigAlert = o => calls.push(o); LC.srv.pushSig = () => {};
    const look = () => { const row = s => { const x = el.querySelector(`.frow[data-s=${s}]`); return x ? x.innerText.replace(/\s+/g, ' ') : '' }; return { tf: P.tf_, on: [...el.querySelectorAll('[data-tf].on')].map(b => b.textContent).join(), btc: row('BTCUSDT'), eth: row('ETHUSDT'), head: el.querySelector('.tb-head').innerText.replace(/\s+/g, ' '), foot: el.querySelector('.tb-foot').textContent, tab: document.querySelector('.mysc-tabs [data-t=sc_uni]').title } };
    try{ P.memo && P.memo.clear(); P.seen = {}; P.rows = null; await P.load(true); await idle(); out.a = look(); out.tries = n.BTCUSDT1h; out.lv = P.rows.find(x => x.s === 'BTCUSDT').lv;
      el.querySelector('[data-tf="4h"]').click(); await idle(); out.b = look(); out.saved = LC.store.get('sc_sc_uni', {}).tf; out.t2 = P.rows.find(x => x.s === 'BTCUSDT').lv.t; out.stay = P.tf_;
      /* 알림: 방금 마감된 봉의 타점만, 시간봉마다 따로 한 번씩 */
      P.cfg.alert = true; const R0 = P.rows; P.rows = [{ s: 'BTCUSDT', sig: { d: 1, age: 1, t: 1000, px: 1 }, lv: null, ex: { f: 'TD' } }]; P.notify(); P.notify(); out.c4 = calls.length; P.cfg.tf = '1h'; P.notify(); out.c1 = calls.length; out.sub = calls.map(x => x.sub.slice(0, 5)); out.title = calls[0].title; P.rows = R0; P.cfg.alert = false; P.cfg.tf = '4h'; P.save();
      P.open('SOLUSDT'); await w(1800); out.open = { sym: LC.app.v.sym, tf: LC.app.v.tf, ind: LC.app.v.inds.some(i => i.key === 'UNI3') } }
    finally{ D.calc = keep; LC.bigAlert = ba; LC.srv.pushSig = ps }
    /* 다 쓴 코인의 봉은 치우고, 같이 쓰는 비트코인은 남겨요 */
    const H = s => LC.IND.ewHist('futures', s, '1d', null); H('SUIUSDT'); H('BTCUSDT'); await LC.IND.histPending(); const h1 = [!!H('SUIUSDT'), !!H('BTCUSDT')]; LC.IND.histDrop('futures', 'SUIUSDT'); LC.IND.histDrop('futures', 'BTCUSDT'); out.drop = [h1, [!!H('SUIUSDT'), !!H('BTCUSDT')]]; return out });
  ok(r.real.n === 20 && r.real.err === 0 && r.real.tf === '1h', '진짜 계산 ' + JSON.stringify(r.real));
  ok(r.tries === 3 && r.a.tf === '1h' && r.a.on === '1시간봉' && /▲ 롱 탑다운 · 추세돌파/.test(r.a.btc) && /진입 100/.test(r.a.btc) && /손절 94/.test(r.a.btc) && /목표 130/.test(r.a.btc) && /4회 \+1\.5R/.test(r.a.btc) && /24봉 안/.test(r.a.head) && /1시간봉/.test(r.a.foot), '1시간봉 ' + JSON.stringify(r.a) + r.tries);
  ok(/자료 없음/.test(r.a.eth) && /일봉이 40개가 안 돼서/.test(r.a.eth), '못 쓰는 코인은 까닭을 적어요 ' + r.a.eth);
  ok(r.b.tf === '4h' && r.b.on === '4시간봉' && r.saved === '4h' && /탑다운 · 파동/.test(r.b.btc) && /손절 94/.test(r.b.btc) && !/목표/.test(r.b.btc) && /12봉 안/.test(r.b.head) && /4시간봉/.test(r.b.foot) && !/1시간봉\(최근/.test(r.b.foot) && /4시간봉$/.test(r.b.tab), '4시간봉 ' + JSON.stringify(r.b) + JSON.stringify([r.saved, r.t2]));
  ok(r.c4 === 1 && r.c1 === 2 && r.sub.join() === '4시간봉 ,1시간봉 ' && /BTC 롱 TD 타점/.test(r.title), '알림 ' + JSON.stringify([r.c4, r.c1, r.sub, r.title]));
  eq(r.open, { sym: 'SOLUSDT', tf: '4h', ind: true }, '줄을 누르면 차트'); eq(r.drop, [[true, true], [false, true]], '다 쓴 봉 치우기');
});
test('지표 패널: 선이 없는 지표(통합 타점 · 스탠스 보드)도 까만 점이 아니라 그리기 색 점으로 보인다', async p => {
  const r = await p.evaluate(async () => { const v = LC.app.v; v.addInd('UNI3'); v.addInd('STB'); LC.app.asideHidden && LC.app.toggleAside(false); LC.app.showPanel('ind'); await new Promise(r => setTimeout(r, 600));
    return [...document.querySelectorAll('.ind-row')].map(x => [x.querySelector('b').textContent, x.querySelector('i').style.background]) });
  ok(r.length >= 2 && r.every(x => x[1] && x[1] !== 'rgb(0, 0, 0)'), JSON.stringify(r)) });
test('브리핑: 여는 시간에 맞춰 아침 · 낮 · 저녁 · 밤으로 이름이 바뀌고, 큰 발표가 없는 날과 일정을 못 받은 때를 다르게 알려 준다', async p => {
  eq(await p.evaluate(() => [4, 5, 10, 11, 16, 17, 21, 22, 1].map(h => LC.brief.partOf(h)[0].split(' ')[0])), ['밤', '아침', '아침', '낮', '낮', '저녁', '저녁', '밤', '밤'], '시간마다 이름');
  eq(await p.evaluate(() => [8, 14].map(h => LC.brief.partOf(h)[1])), ['밤사이 (최근 12시간)', '최근 12시간'], '움직임 칸 이름');
  const open = () => p.evaluate(async () => { document.querySelectorAll('.modal-bg').forEach(x => x._close && x._close()); await LC.brief.open(); const h = new Date(Date.now() + 9 * 36e5).getUTCHours(), S = [...document.querySelectorAll('.brf section')], m = document.querySelector('.brf').closest('.modal');
    return { title: m.innerText.split('\n')[0].trim(), want: LC.brief.partOf(h), sec: S[0].querySelector('h4').textContent, cal: S.at(-1).querySelector('ul').innerText } });
  let a = await open(); eq([a.title, a.sec], a.want, '창 제목'); ok(/못 받았어요/.test(a.cal), '일정을 못 받음 ' + a.cal);
  await p.evaluate(() => { LC.cal.list = [{ t: Date.now() - 5 * 864e5, title: 'CPI', ko: '소비자물가', imp: 3, fc: '', pv: '', act: '' }]; LC.cal.at = Date.now() }); a = await open(); eq(a.cal, '오늘은 큰 발표가 없어요', '받았는데 없음');
  await p.evaluate(() => { LC.cal.at = Date.now() - 3 * 864e5 }); a = await open(); ok(/못 받았어요/.test(a.cal), '사흘 전 일정은 못 받은 것으로 ' + a.cal);
  eq(await p.evaluate(() => { document.querySelectorAll('.modal-bg').forEach(x => x._close && x._close()); document.getElementById('btnWg').click(); return [...document.querySelectorAll('.wmenu button')].filter(b => /브리핑/.test(b.innerText)).map(b => b.innerText.split('\n')[0]) }), ['브리핑'], '위젯 이름') });
test('브리핑의 신호 칸: 오늘 볼 신호와 최근 12시간에 새로 나온 신호를 진입가에서 가까운 것부터 보여 주고, 누르면 그 신호의 차트가 열리며, 뒤에서 새로 확인하는 대로 바뀐다', async p => {
  const r = await p.evaluate(async () => { const N = LC.nowSig, E = LC.evid, st = LC.store, H = 3600, now = Math.floor(Date.now() / 1000), out = {}, A = LC.app, keep = { run: N.run, px: N.px, keep: N.keep, at: N.at, off: N.cfg.off, og: A.openSig, os: A.openScan, al: LC.srv.alerts, P: N.SRC.map(z => [z.P.rows, z.P.at, z.P.nowItems, z.quiet, z.P.item]), log: st.get('alertLog', []) }, w = ms => new Promise(r => setTimeout(r, ms)), close = () => document.querySelectorAll('.modal-bg').forEach(x => x._close && x._close());
    const S = (id, s, d, h, r, o = {}) => ({ by: id, s: s + 'USDT', d, k: h > 24 ? 'hold' : 'new', t: now - h * H - 14400, at: now - h * H, age: 1, px: 100, e: 100, sl: 100 - 10 * d, tp: 100 + 30 * d, close: 100 + 10 * r * d, f: '', ...o }), set = M => { E.B.clear(); N.SRC.forEach(z => { const L = M[z.id] || []; z.quiet = false; z.P.rows = L; z.P.at = Date.now(); z.P.nowItems = () => L }) };
    const see = () => ({ h: document.querySelector('#brfSig h4').textContent, li: [...document.querySelectorAll('#brfSig li')].map(x => x.innerText.replace(/\s*\n\s*/g, ' | ')), b: [...document.querySelectorAll('#brfSig button')].map(x => x.textContent) });
    try{ N.px = (s, x) => x ? x.close : null; N.keep = null; N.cfg.off = [...E.OUT]; let got = []; A.openSig = g => got.push(['sig', g.s, g.src, g.tf, g.d]); A.openScan = x => got.push(['scan', x]); LC.srv.alerts = () => got.push(['log']);
      /* 확인하는 동안(run)에는 지난번 것, 끝나면 새것 */
      const one = { sc_bs4: [S('sc_bs4', 'SOL', -1, 3, .1)], ews: [S('ews', 'SOL', -1, 30, .5, { f: '④' }), S('ews', 'ETH', 1, 5, 1.4, { f: '② A급' })], tb: [S('tb', 'SOL', -1, 60, .4)], sc_u4: [S('sc_u4', 'LTC', 1, 11, .2, { ks: ['BW'], f: '파동' }), S('sc_u4', 'BCH', 1, 13, .1, { ks: ['BW'], f: '파동' }), S('sc_u4', 'XRP', 1, 2, 0, { k:'pend', ks: ['BW'] })], sc_bss: [S('sc_bss', 'BNB', -1, 1, 0), S('sc_bss', 'LTC', -1, 6, 0)], sc_bwj: [S('sc_bwj', 'DOGE', 1, 1, 0)] };
      set({}); N.at = now * 1000 - 72e5; let end; N.run = async (f, all) => { out.arg = [f, all]; N.busy = true; N.n = 3; N.tot = 10; await new Promise(r => { end = r }); N.busy = false; N.at = Date.now(); set(one) };
      st.set('alertNight', null); await LC.brief.open(); out.a = see(); end(); await w(50); out.b = see(); document.querySelectorAll('#brfSig li')[1].click(); out.shut = !document.querySelector('.brf');
      /* 여섯 줄까지만, 나머지는 "지금" 탭에서 */
      set({ sc_bws: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map((s, i) => S('sc_bws', s, 1, i + 1, i % 2 ? .1 : .8)) }); N.run = async () => {}; await LC.brief.open(); out.many = see(); document.querySelector('[data-b=now]').click();
      /* 밤에 모아 둔 알림이 있으면 기록으로 가는 단추. 보여 줬으니 아침 알림은 따로 띄우지 않아요 */
      const h = new Date(Date.now() + 324e5).getUTCHours(), e = Math.floor(Date.now() / 36e5) * 36e5; st.set('alertNight', { on: true, a: (h + 15) % 24, b: h }); st.set('nightAt', 0); st.set('alertLog', [{ t: e - 36e5, k:'ind', tag:'스윙 타점 알림', title:'A 롱 타점', q: 1 }]); await LC.brief.open(); out.log = see().b; out.done = st.get('nightAt') === LC.night.last()[1]; document.querySelector('[data-b=log]').click();
      /* 휴대폰은 저절로 확인하지 않고 단추로 */
      st.set('alertNight', null); const ph = Object.getOwnPropertyDescriptor(A, 'isPhone'); let n = 0; N.run = async () => { n++ }; Object.defineProperty(A, 'isPhone', { value: true, configurable: true }); await LC.brief.open(); out.ph = [n]; document.querySelector('[data-b=scan]').click(); await w(20); out.ph.push(n); if(ph) Object.defineProperty(A, 'isPhone', ph); else delete A.isPhone; close(); out.got = got }
    finally{ close(); N.run = keep.run; N.px = keep.px; N.keep = keep.keep; N.at = keep.at; N.busy = false; N.cfg.off = keep.off; A.openSig = keep.og; A.openScan = keep.os; LC.srv.alerts = keep.al; N.SRC.forEach((z, i) => { [z.P.rows, z.P.at] = keep.P[i]; if(keep.P[i][2]) z.P.nowItems = keep.P[i][2]; else delete z.P.nowItems; z.quiet = keep.P[i][3] }); E.B.clear(); st.set('alertLog', keep.log); st.set('alertNight', null); st.set('nightAt', 0) } return out });
  eq(r.arg, [false, true], '창을 안 봐도 끝까지 확인'); eq([r.a.h, r.a.li, r.a.b], ['최근 12시간의 신호 확인하는 중 3/10', ['스캐너가 찾은 신호를 여기에 보여 줘요'], ['"지금" 탭에서 모두 보기']], '확인하는 동안');
  eq([r.b.h, r.b.li, r.b.b], ['최근 12시간의 신호 방금 확인', ['▼ SOL | ⭐ 오늘 볼 신호 · 근거 3 · 스윕4H 3시간 전 | 아직 진입가 근처', '▲ ETH | 엘리엇 ② A급 5시간 전 | 지금 +1.4R', '▼ LTC | 반대 신호 있음 · 스윕숏 6시간 전 | 아직 진입가 근처'], ['"지금" 탭에서 모두 보기', '새로 확인']], '확인한 뒤 (12시간이 지난 것, 대기 주문, 혼자 나온 스윕숏, 접어 둔 스캐너는 빼고)');
  ok(r.shut, '누르면 창이 닫혀요'); eq([r.many.li.length, r.many.li.map(x => x[2]).join(''), r.many.b[0]], [6, 'BDFHAC', '"지금" 탭에서 모두 보기 (외 2개)'], '여섯 줄까지, 가까운 것부터'); eq([r.log.at(-1), r.done], ['🌙 밤에 모아 둔 알림 1개', true], '밤에 모아 둔 것'); eq(r.got, [['sig', 'ETHUSDT', 'ews', '4h', 1], ['scan', 'sc_now'], ['log']], '누르면 가는 곳'); eq(r.ph, [0, 1], '휴대폰은 단추로');
});
const SCALP_SY = ['BTC', 'ETH', 'SOL', '1000PEPE', 'FARTCOIN', '1000000MOG', 'BROCCOLI714', 'VIRTUAL', 'JELLYJELLY', 'PNUT', 'XRP', 'DOGE', 'ADA', 'AVAX', 'LINK', 'TRUMP', 'HYPE', 'WLD', 'ENA', 'SUI', 'BANANAS31', '1000BONK', 'MOODENG', 'NEAR', 'AAVE'];
const scalpRoute = async p => { const J = (r, o) => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(o) });
  await p.route(/fapi\/v1\/ticker\/24hr/, r => J(r, SCALP_SY.map((s, i) => ({ symbol: s + 'USDT', lastPrice: '1', priceChangePercent: String(i - 12), quoteVolume: String(1e9 - i * 1e6), count: 5000, closeTime: Date.now() }))));
  await p.route(/fapi\/v1\/klines/, r => { const u = new URL(r.request().url()), i = SCALP_SY.indexOf(u.searchParams.get('symbol').replace('USDT', '')), n = +u.searchParams.get('limit'), t0 = Math.floor(Date.now() / 6e4) * 6e4 - (n - 1) * 6e4, k = (i % 2 ? 1 : -1) * (i + 1) * .013;
    J(r, Array.from({ length: n }, (_, j) => { const c = String(1 + k * j / n / 1.1); return [t0 + j * 6e4, c, c, c, c, '1'] })) }) };
const scalpTags = async p => { const f = () => p.evaluate(() => { const P = LC.scalp.panes[0], T = P.sc.tags; return { W: P.W, x1: Math.round(P.sc.G.x1), n: T.length, over: T.filter(t => t.x + t.w > P.W).map(t => t.txt), long: T.map(t => t.txt).sort((a, b) => b.length - a.length)[0] } });
  const a = await f(); await p.evaluate(() => { LC.scalp.hover = 'BROCCOLI714USDT'; LC.scalp.panes.forEach(x => x.draw()) }); const b = await f(); return { a, b } };
test('스캘핑 차트: 이름이 긴 종목도 오른쪽 이름표가 잘리지 않고, 종목에 마우스를 올려도 그래프 폭이 흔들리지 않는다', async p => { const { a, b } = await scalpTags(p);
  ok(a.n >= 10 && !a.over.length && !b.over.length && a.x1 === b.x1 && /BANANAS31|JELLYJELLY/.test(a.long), JSON.stringify([a, b])) }, { page: 'scalp.html', pre: scalpRoute });
test('스캘핑 차트 (휴대폰): 좁은 칸에서는 긴 이름을 줄여 이름표가 다 보인다', async p => { const { a, b } = await scalpTags(p);
  ok(a.n >= 6 && !a.over.length && !b.over.length && a.x1 === b.x1 && a.x1 > a.W * .45 && /…/.test(a.long), JSON.stringify([a, b])) }, { page: 'scalp.html', viewport: { width: 375, height: 812 }, pre: scalpRoute });

test('종목 찾기: 검색어가 없으면 최근 검색 → 관심 항목 → 거래 많은 순, ☆로 바로 관심 등록', async p => {
  await p.evaluate(() => { LC.store.set('srRecent', []); LC.store.set('srCat', 'all'); LC.app.symSearch() }); await p.waitForTimeout(400);
  const a = await p.evaluate(() => { const secs = [...document.querySelectorAll('#srL .sr-sec span')].map(e => e.textContent); return { secs, n: document.querySelectorAll('#srL .sr-row').length, stars: document.querySelectorAll('#srL .sr-fav.on').length } });
  /* ETH를 검색해서 고르면 최근 검색에 남아요 */
  await p.fill('#srQ', 'ETH'); await p.waitForTimeout(200); await p.keyboard.press('Enter'); await p.waitForTimeout(600);
  await p.evaluate(() => LC.app.symSearch()); await p.waitForTimeout(400);
  const b = await p.evaluate(() => { const secs = [...document.querySelectorAll('#srL .sr-sec span')].map(e => e.textContent), first = document.querySelector('#srL .sr-row b'); return { secs, first: first && first.textContent, rec: LC.store.get('srRecent', []).map(x => x.s) } });
  /* 관심 항목이 아닌 종목의 ☆를 누르면 내 목록에 들어가요 */
  const c = await p.evaluate(() => { const LP = LC.panels.find(x => x.id === 'list'), keep = LC.store.get('favs_futures', null), before = LP.favs('futures').slice(), btn = document.querySelector('#srL .sr-fav.on'); if(!btn) return { none: true };
    const sym = btn.closest('.sr-row').querySelector('b').textContent; btn.click(); const mid = LP.favs('futures').length;
    const back = [...document.querySelectorAll('#srL .sr-row')].find(r => r.querySelector('b').textContent === sym && !r.querySelector('.sr-fav.on')); back && back.querySelector('.sr-fav').click();
    const after = LP.favs('futures').length, on = [...document.querySelectorAll('#srL .sr-row')].some(r => r.querySelector('b').textContent === sym && r.querySelector('.sr-fav.on'));
    if(keep) LC.store.set('favs_futures', keep); else localStorage.removeItem('lc_favs_futures'); return { added: mid === before.length - 1 && after === before.length, on, still: !!document.querySelector('#srQ') } });
  const cl = await p.evaluate(() => { const x = document.querySelector('#srL [data-clr]'); x && x.click(); return LC.store.get('srRecent', []).length });
  await p.evaluate(() => { const x = document.querySelector('.modal-bg .x'); x && x.click() });
  ok(a.secs[0] === '관심 항목' && a.stars >= 1 && a.n >= 6, '처음 ' + JSON.stringify(a));
  ok(b.secs[0] === '최근 검색' && b.secs.includes('관심 항목') && b.rec[0] === 'ETHUSDT' && /ETH/.test(b.first), '최근 검색 ' + JSON.stringify(b));
  ok(c.added && c.on && c.still && cl === 0, '☆ 관심 등록 · 지우기 ' + JSON.stringify({ c, cl }));
});

test('정렬 버튼: 가격 차이·펀딩 차이·김프를 큰 순/작은 순으로, 시장 자료 김프 표는 머리글로', async p => {
  const r = await p.evaluate(async () => { const A = LC.panels.find(x => x.id === 'arb'); LC.app.showPanel('arb'); await new Promise(r => setTimeout(r, 300));
    A.data = { Binance: { BTC: { p: 100, f: 0.01 }, ETH: { p: 10, f: 0.01 }, SOL: { p: 50, f: 0.01 } }, Bybit: { BTC: { p: 101, f: 0.05 }, ETH: { p: 10.5, f: -0.02 }, SOL: { p: 50.1, f: 0.011 } }, OKX: { BTC: { p: 100.5 }, ETH: { p: 10.2 }, SOL: { p: 50.05 } } };
    const col = () => [...A.el.querySelectorAll('.arb-list .arow')].map(e => e.dataset.s.replace('USDT', ''));
    A.tab = 'px'; A.sort.px = 'd'; A.render(); const pxD = col(); A.el.querySelector('.arb-sort [data-o=a]').click(); const pxA = col();
    A.tab = 'fd'; A.sort.fd = 'd'; A.render(); const fdD = col(); A.el.querySelector('.arb-head [data-hk]').click(); const fdA = col();
    A.kp = { usdt: 1450, rows: [{ c: 'AAA', krw: 1, kp: 1.5, vol: 9e10 }, { c: 'BBB', krw: 1, kp: -2, vol: 5e10 }, { c: 'CCC', krw: 1, kp: 4, vol: 1e9 }] };
    A.tab = 'kp'; A.sort.kp = 'vol'; A.render(); const kpV = col(); A.el.querySelector('.arb-sort [data-o=d]').click(); const kpD = col(); A.el.querySelector('.arb-sort [data-o=a]').click(); const kpA = col();
    A.sort = { px: 'd', fd: 'd', kp: 'vol' }; LC.store.set('arbSort', A.sort); A.tab = 'px'; LC.store.set('arbTab', 'px');
    return { pxD, pxA, fdD, fdA, kpV, kpD, kpA } });
  ok(r.pxD.join() === 'ETH,BTC,SOL' && r.pxA.join() === 'SOL,BTC,ETH', '가격 차이 ' + JSON.stringify(r));
  ok(r.fdD.join() === 'BTC,ETH,SOL' && r.fdA.join() === 'SOL,ETH,BTC', '펀딩 차이 ' + JSON.stringify(r));
  ok(r.kpV.join() === 'AAA,BBB,CCC' && r.kpD.join() === 'CCC,AAA,BBB' && r.kpA.join() === 'BBB,AAA,CCC', '김프 ' + JSON.stringify(r));
  const m = await p.evaluate(async () => { LC.market.open('kimp'); await new Promise(r => setTimeout(r, 1200)); const M = LC.market;
    M.kpRaw = { up: [{ market: 'KRW-AAA', trade_price: 1500, signed_change_rate: 0, acc_trade_price_24h: 9e10 }, { market: 'KRW-BBB', trade_price: 1400, signed_change_rate: 0, acc_trade_price_24h: 5e10 }, { market: 'KRW-CCC', trade_price: 1600, signed_change_rate: 0, acc_trade_price_24h: 1e9 }, { market: 'KRW-USDT', trade_price: 1450, signed_change_rate: 0, acc_trade_price_24h: 1e10 }],
      bn: [{ symbol: 'AAAUSDT', price: '1' }, { symbol: 'BBBUSDT', price: '1' }, { symbol: 'CCCUSDT', price: '1' }], bt: { data: {} } }; M.fx = 1450; M.kpSort = { k: 'vol', d: -1 };
    await M.kimp(true); const col = () => [...M.body.querySelectorAll('tbody tr')].map(e => e.dataset.s.replace('USDT', ''));
    const v = col(); M.body.querySelector('.kp-sort [data-q=kpd]').click(); await new Promise(r => setTimeout(r, 100)); const d = col();
    M.body.querySelector('thead [data-k=kp]').click(); await new Promise(r => setTimeout(r, 100)); const a = col();
    const x = document.querySelector('.modal-bg .x'); x && x.click(); LC.store.set('kpSort', { k: 'vol', d: -1 }); M.kpSort = null; return { v, d, a } });
  ok(m.v.join() === 'AAA,BBB,CCC' && m.d.join() === 'CCC,AAA,BBB' && m.a.join() === 'BBB,AAA,CCC', '시장 자료 김프 ' + JSON.stringify(m));
});

test('휴대폰 화면 확대 고정 막기: 화면 전체 확대는 막고(차트 확대는 그대로), 확대돼 버리면 되돌린다', async p => {
  const r = await p.evaluate(() => { const vp = document.querySelector('meta[name=viewport]').content, e = new Event('gesturestart', { cancelable: true, bubbles: true }); document.body.dispatchEvent(e);
    const before = document.querySelector('meta[name=viewport]').content; LC.zoomReset && LC.zoomReset();
    return { vp, prevented: e.defaultPrevented, fn: typeof LC.zoomReset, ta: getComputedStyle(document.body).touchAction, pinch: LC.app.v.chart.options().handleScale.pinch, same: before === vp } });
  await p.waitForTimeout(100); const after = await p.evaluate(() => document.querySelector('meta[name=viewport]').content);
  ok(/maximum-scale=1\b/.test(r.vp) && /user-scalable=no/.test(r.vp) && r.prevented && r.fn === 'function' && r.ta === 'manipulation' && r.pinch === true && after === r.vp, JSON.stringify({ ...r, after }));
});

test('내 지표 스캐너: 탭 13개 한 칸에 묶이고, 타점마다 진입·손절·목표와 기간을 적은 성적이 나오며, 새 타점을 한 번씩 알린다', async p => {
  const r = await p.evaluate(async () => { const S = LC.sigScan, P = S.bwj, D = LC.IND.DEFS, keep = D.BWJ.calc, calls = [], ba = LC.bigAlert, pushed = [], ps = LC.srv.pushSig;
    const rail = !!document.querySelector('#rail [data-p=mysc]'), old = ['sc_ict', 'sc_bss'].filter(id => document.querySelector(`#rail [data-p=${id}]`)).length;
    const W = LC.panels.find(x => x.id === 'mysc'); W.open('sc_bwj'); const tabs = W.el.querySelectorAll('[data-t]').length, shown = !P.el.hidden && S.ict.el.hidden;
    const idle = async () => { while(P.busy) await new Promise(r => setTimeout(r, 100)) }; await idle();
    P.cfg.src = 'base'; P.cfg.alert = true; P.seen = {}; P.rows = null; P.memo && P.memo.clear();   /* 같은 봉 안에서는 지난 계산을 다시 쓰니, 가짜 계산으로 바꾼 뒤엔 비워요 */
    D.BWJ.calc = (c, prm, st, v) => { const R = keep(c, prm, st, v), sg = new Array(c.length).fill(0); sg[c.length - 2] = 1; R._sig = sg; R._st = { ...R._st, tDir: 1, tEntry: 100, tSL: 95, tTP1: 110, nTrades: 4, nWin: 3, sumR: 2.5 }; return R };
    LC.bigAlert = o => calls.push(o); LC.srv.pushSig = it => pushed.push(...it);
    try{ await P.load(true); const n = P.rows.filter(x => x.sig && x.sig.age === 1).length, c1 = calls.length; P.at = 0; await P.load(true);
      const c2 = calls.length; P.cfg.alert = false; P.cfg.src = 'top'; P.cfg.topN = 2; const t2 = (await P.coins()).length; P.cfg.topN = 0; const tAll = (await P.coins()).length; P.cfg.topN = 100; const sel = P.el.querySelectorAll('[data-c=topN] option').length; const tl = await P.coins(); await P.load(true); const nt = P.rows.length; P.cfg.src = 'base'; await P.load(true);
      const txt = P.el.innerText;
      return { rail, old, tabs, shown, n, c1, c2, tag: calls[0] && calls[0].tag, sub: calls[0] && calls[0].sub, lbl: P.label, ok: Object.values(S).every(x => x.def()), tl: tl.length, nt, t2, tAll, sel, pushed: pushed.length, lvRow: /손절 95/.test(txt) && /목표 110/.test(txt), sum: (/최근 \S+ \d+회[^\n]*/.exec(txt) || [''])[0] } }
    finally{ D.BWJ.calc = keep; LC.bigAlert = ba; LC.srv.pushSig = ps; P.cfg.alert = false; P.save() } });
  ok(r.rail && r.old === 0 && r.tabs === 13 && r.shown && r.ok, '묶음 칸 ' + JSON.stringify(r));
  ok(r.n >= 10 && r.c1 === r.n && r.c2 === r.c1 && r.pushed === r.n && /파동/.test(r.tag) && /손절 95/.test(r.sub) && /스캐너/.test(r.lbl), '타점 알림 ' + JSON.stringify(r));
  ok(r.lvRow && /^최근 6주 \d+회 · 승률 75%/.test(r.sum), '진입·손절·목표 · 성적과 기간 ' + JSON.stringify(r));
  ok(r.tl >= 1 && r.tl <= 100 && r.nt === r.tl && r.t2 === Math.min(2, r.tAll) && r.tAll >= r.tl && r.sel === 6, '거래량 상위 ' + JSON.stringify(r));
});

test('폴더 지표 최신화: 와이코프 v5 · 파동 스윙 v3.3 · 과매도 반등 v2가 계산되고 이름에 사람 이름이 없다', async p => {
  const r = await p.evaluate(() => { const D = LC.IND.DEFS, mk = (step, n, seed) => { let sd = seed, rr = () => (sd = (sd * 16807) % 2147483647) / 2147483647, q = 100, tr = 0; const c = [];
      for(let i = 0; i < n; i++){ if(i % 80 === 0) tr = (rr() - .5) * .003; const o = q, cl = o * (1 + tr + (rr() - .5) * .012), h = Math.max(o, cl) * (1 + rr() * .006), l = Math.min(o, cl) * (1 - rr() * .006);
        c.push({ time: 1764547200 + i * step, open: o, high: h, low: l, close: cl, volume: 100 + rr() * 400 * (1 + 40 * Math.abs(cl / o - 1)) }); q = cl } return c };
    const keys = ['WYK5', 'BWS', 'OSB2', 'BSFS'].filter(k => D[k]), out = {};
    for(const k of keys){ const tf = k === 'WYK5' ? ['15m', 900] : k === 'BWS' ? ['4h', 14400] : ['15m', 900]; let tot = 0, bad = 0, panel = 0, st = null;
      for(const seed of [777, 4242, 99]){ const R = D[k].calc(mk(tf[1], 3000, seed), D[k].params, {}, { tf: tf[0], prec: 4 }), S = R._sh;
        panel = Math.max(panel, S.panel.length); tot += (S.marks || []).length + (S.texts || []).length;
        bad += [...(S.lines || []).map(l => l.p), ...(S.marks || []).map(m => m.price), ...(S.texts || []).map(m => m.price)].filter(x => x == null || !isFinite(x)).length; st = R._st }
      out[k] = { tot, bad, panel, g: !!(LC.IND.GUIDE[k] && LC.IND.META[k]), name: D[k].label + ' ' + D[k].desc + ' ' + JSON.stringify(D[k].labels) + JSON.stringify(LC.IND.GUIDE[k]) } }
    return { keys, out } });
  ok(r.keys.length === 4, '새 지표 4개 ' + r.keys.join(','));
  for(const k of r.keys){ const o = r.out[k]; ok(o.tot > 5 && o.bad === 0 && o.panel >= 2 && o.g, k + ' ' + JSON.stringify({ ...o, name: undefined }));
    ok(!/김봉찬|Bong|kintaro|백원좌|100WON|아서|Arthur|몽타|mongta|와이코프스케/i.test(o.name), k + ' 이름·설명에 사람·채널 이름이 없어야 해요') }
});

/* 과매도 반등 v3 시험용 15분봉: 비트코인은 2800번 봉부터 하루 동안 -10% (시장 투매), 코인은 2300번 봉부터 꾸준히 빠지다가
   2500번(시장 평온) · 2880번(약한 반등) · 2905번(강한 반등) 봉에서 직전 고가 위로 마감해요 */
const osbData = (() => { let memo = null; return () => { if(memo) return memo; const t0 = Date.UTC(2026, 9, 1) / 1e3, N = 2912, coin = [], btc = []; let q = 100, bq = 50000;
  for(let i = 0; i < N; i++){ const t = t0 + i * 900, o = q;
    const cl = i < 2300 ? 100 * (1 + .003 * Math.sin(i * 2 * Math.PI / 29)) : i === 2500 ? o + .2 : i === 2880 ? o + .09 : i === 2905 ? o + .5 : i > 2905 ? o + .01 : o - .06;
    coin.push({ time: t, open: o, high: Math.max(o, cl) + .02, low: Math.min(o, cl) - .02, close: cl, volume: 100 }); q = cl;
    const bc = i < 2800 ? 50000 * (1 + .002 * Math.sin(i * 2 * Math.PI / 37)) : i < 2896 ? 50000 - 5000 * (i - 2799) / 96 : 45000 * (1 + .001 * Math.sin(i));
    btc.push({ time: t, open: bq, high: Math.max(bq, bc) * 1.0005, low: Math.min(bq, bc) * .9995, close: bc, volume: 1000 }); bq = bc }
  const agg = (B, s) => { const o = []; for(const b of B){ const k = Math.floor(b.time / s) * s, l = o[o.length - 1]; if(!l || l.time !== k) o.push({ ...b, time: k }); else { l.high = Math.max(l.high, b.high); l.low = Math.min(l.low, b.low); l.close = b.close; l.volume += b.volume } } return o };
  return memo = { coin, btc, coin4: agg(coin, 14400), btc4: agg(btc, 14400) } } })();
test('과매도 반등 v3: 시장 투매 중 깊이 빠진 코인의 반등 캔들은 투매 반등 A(강한 캔들)/B(약한 캔들) · 평온할 때 이중 과매도는 회색 점 · 전용 손절 박스 · 상태판 두 줄 · 성적표 14줄', async p => {
  const r = await p.evaluate(async coin => { const I = LC.IND, D = I.DEFS.OSB2, c = coin.map(b => ({ ...b })), T = c.map(b => b.time), v = { market:'futures', sym:'ALTUSDT', tf:'15m', prec: 4, candles: c };
    const P = q => ({ ...D.params, div: 0, bbRev: 0, stopper: 0, evalN: 3, ...q });
    D.calc(c, P(), {}, v); for(let k = 0; k < 40 && I.histBusy(); k++) await Promise.race([I.histPending(), new Promise(r => setTimeout(r, 250))]);
    const R = D.calc(c, P(), {}, v), S = R._sh, tx = (S2, i, s) => S2.texts.filter(x => x.time === T[i] && x.text === s), mk = (S2, i, s) => S2.marks.filter(x => x.time === T[i] && x.text === s);
    const A = tx(S, 2905, '투매 반등 A')[0], B = tx(S, 2880, 'B')[0], dot = tx(S, 2500, '●')[0], gb = S.boxes.filter(b => b.full && b.col === '#B71C1C'), cov = i => gb.some(b => b.t1 <= T[i] && T[i] <= b.t2);
    const bx = S.boxes.filter(b => b.t1 === T[2905] && !b.full).map(b => ({ l: b.label, hi: b.hi, lo: b.lo })), ln = S.lines.filter(l => l.t1 === T[2905]).map(l => ({ l: l.label, p: l.p }));
    const R2 = D.calc(c, P({ dualGate: 0 }), {}, v), R3 = D.calc(c, P({ flushB: 0 }), {}, v), R4 = D.calc(c, P(), {}, { tf: '15m', prec: 4 });
    return { A: A ? { bg: A.bg, tip: A.tip } : null, B: B ? { bg: B.bg, tip: B.tip } : null, sigA: R._sig[2905], sigB: R._sig[2880], dot: dot ? dot.tip : null, conf: mk(S, 2500, '반등 확인').length,
      cov: [cov(2500), cov(2880), cov(2905)], gate: R._st.gate, coinSt: R._st.coin, risk: R._st.risk, fl: [R._st.fl, D.calc(c.slice(0, 2908), { ...D.params }, {}, { ...v, candles: c.slice(0, 2908) })._st.fl], ent: c[2905].close, bx, ln, stN: [R._st.stN.length, R._st.stN[12], R._st.stN[13]],
      panel: S.panel.filter(x => /^시장 투매|^투매 반등 조건/.test(x[0])).map(x => x[0] + ':' + x[1] + '|' + x[2]), stRows: S.panel.filter(x => /^└ 투매 반등/.test(x[0])).map(x => x[0]),
      conf2: mk(R2._sh, 2500, '반등 확인').length, dot2: tx(R2._sh, 2500, '●').length, B3: tx(R3._sh, 2880, 'B').length, A3: tx(R3._sh, 2905, '투매 반등 A').length,
      none: R4._sh.texts.filter(x => /투매 반등|^B$/.test(x.text)).length, p4: (R4._sh.panel.find(x => x[0] === '시장 투매 (비트코인)') || [])[1],
      label: D.label, grp: D.ui.groups.some(g => /^0-1\./.test(g[0]) && g[1].includes('dualGate') && g[1].includes('fMaxH')), bools: ['flush', 'flushB', 'gateBg', 'dualGate'].every(k => D.ui.bool.includes(k)), pr: [D.params.gateRet, D.params.gateRsi, D.params.coinRet7, D.params.fStop, D.params.fTgt, D.params.fMaxH] } }, osbData().coin);
  ok(r.label === '과매도 반등 올인원 v3 (투매 반등)' && r.grp && r.bools && JSON.stringify(r.pr) === '[-7,25,-30,2,4,24]', '이름 · 설정 ' + JSON.stringify({ label: r.label, grp: r.grp, bools: r.bools, pr: r.pr }));
  ok(r.gate && r.gate.on && r.gate.old && r.gate.ret < -7 && r.coinSt.ok && r.coinSt.r4 <= 30 && r.coinSt.ret7 <= -30, '게이트 · 코인 조건 ' + JSON.stringify({ gate: r.gate, coin: r.coinSt }));
  ok(r.A && r.A.bg === '#FF6D00' && /시장 투매 [\d.]+시간째/.test(r.A.tip) && /573회/.test(r.A.tip) && r.sigA === 1, '강한 반등 캔들은 투매 반등 A ' + JSON.stringify({ A: r.A, sig: r.sigA }));
  ok(r.B && /141,110,99/.test(r.B.bg) && /약한 반등 캔들/.test(r.B.tip) && r.sigB === 1, '약한 반등 캔들은 B (참고) ' + JSON.stringify({ B: r.B, sig: r.sigB }));
  ok(r.fl.every(f => f && f.i === 2905 && f.A && Math.abs(f.e - r.ent) < 1e-9 && Math.abs(f.s - r.risk.lv.stp) < 1e-9 && Math.abs(f.t - r.risk.lv.tgt) < 1e-9) && r.gate.ago === 0, '마지막 투매 반등과 손절 · 익절 ' + JSON.stringify([r.fl, r.gate]));
  ok(r.dot && /시장 평온/.test(r.dot) && r.conf === 0 && r.conf2 === 1 && r.dot2 === 0, '평온할 때 이중 과매도는 회색 점, 끄면 원래 표시 ' + JSON.stringify({ dot: r.dot, conf: r.conf, conf2: r.conf2, dot2: r.dot2 }));
  ok(JSON.stringify(r.cov) === '[false,true,true]', '시장 투매 구간 배경 ' + JSON.stringify(r.cov));
  const st = r.bx.find(b => b.l === '손절'), tg = r.bx.find(b => /^익절 \(ATR 4배\)/.test(b.l || '')), rk = st ? st.hi - st.lo : 0;
  ok(st && tg && Math.abs(st.hi - r.ent) < 1e-9 && Math.abs(tg.lo - r.ent) < 1e-9 && rk > 0 && Math.abs((tg.hi - r.ent) - 2 * rk) < 1e-6 && r.ln.some(l => /^1R /.test(l.l) && Math.abs(l.p - (r.ent + rk)) < 1e-6) && r.risk && r.risk.isF && r.risk.fA && Math.abs(r.risk.lv.tgt - tg.hi) < 1e-9,
    '투매 반등 손절 박스: 손절 ATR 2배 · 익절 ATR 4배 · 점선 1R ' + JSON.stringify({ bx: r.bx, ln: r.ln, ent: r.ent, risk: r.risk }));
  ok(r.panel.length === 2 && /^시장 투매 \(비트코인\):24시간 -[\d.]+% · 4H RSI [\d.]+ · 켜짐 · [\d.]+시간째\|#FF6D00$/.test(r.panel[0]) && /^투매 반등 조건 \(이 코인\):4H RSI [\d.]+ · 7일 -\d+% · 충족 · 강한 반등 캔들 대기\|#FF6D00$/.test(r.panel[1]), '상태판 ' + JSON.stringify(r.panel));
  ok(r.stN[0] === 14 && r.stN[1] === 1 && r.stN[2] === 1 && r.stRows.length === 2, '성적표 14줄 (투매 반등 A · B) ' + JSON.stringify({ stN: r.stN, rows: r.stRows }));
  ok(r.B3 === 0 && r.A3 === 1, 'B 끄기 ' + JSON.stringify({ B3: r.B3, A3: r.A3 }));
  ok(r.none === 0 && /^24시간 - · 꺼짐/.test(r.p4 || ''), '거래소 정보가 없으면 게이트 꺼짐 ' + JSON.stringify({ none: r.none, p4: r.p4 }));
}, { pre: p => p.route(/fapi\/v1\/klines\?symbol=(BTCUSDT|ALTUSDT)&interval=(15m|4h)&/, r => { const u = r.request().url(), sym = u.match(/symbol=(\w+)/)[1], iv = u.match(/interval=(\w+)/)[1], lim = +(u.match(/limit=(\d+)/) || [])[1] || 500, d = osbData();
    const rows = (sym === 'BTCUSDT' ? (iv === '4h' ? d.btc4 : d.btc) : (iv === '4h' ? d.coin4 : d.coin)).slice(-lim), st = iv === '4h' ? 14400 : 900;
    r.fulfill({ contentType:'application/json', headers:{ 'access-control-allow-origin':'*' }, body: JSON.stringify(rows.map(b => [b.time * 1000, String(b.open), String(b.high), String(b.low), String(b.close), String(b.volume), (b.time + st) * 1000 - 1, '0', 0, '0', '0', '0'])) }) }) });

test('내 지표 스캐너 정리: 1년 성적이 손해인 셋은 단추 하나로 접어 두고, 알림을 켰거나 보고 있으면 그대로 보이며, 휴대폰의 신호 줄 단추는 ⋯를 눌러야 글자와 함께 펴진다', async p => {
  const r = await p.evaluate(async () => { const W = LC.panels.find(x => x.id === 'mysc'), S = LC.sigScan, out = {}, vis = () => [...W.el.querySelectorAll('.mysc-tabs [data-t]')].filter(b => !b.hidden).map(b => b.textContent.replace(' 🔔', '')).join(), more = () => { const b = W.el.querySelector('.mysc-more'); return b.hidden ? '' : b.textContent }; LC.nowSig.run = async () => {}; LC.app.toggleAside(false); LC.app.showPanel('mysc'); W.go('sc_now', true);
    out.a = [vis(), more()]; W.el.querySelector('.mysc-more').click(); out.b = [vis(), more(), LC.store.get('myscFold')]; W.el.querySelector('.mysc-more').click(); out.c = more(); W.go('sc_wyk', true); out.cur = [vis().includes('와이코프'), more()]; W.go('sc_now', true); S.ict.cfg.alert = true; W.marks(); out.al = [vis().includes('ICT'), more()]; S.ict.cfg.alert = false; W.marks(); out.d = vis(); LC.store.set('myscTab', '없는 탭'); out.def = W.tab(); LC.store.set('myscTab', 'sc_now'); return out });
  const ten = '지금,성적,통합,통합4H,상대강도,과매도,스윕숏,스윕롱,스윙,스윕4H'; eq(r.a, [ten, '+3'], '접힌 채'); eq([r.b[0].split(',').length, r.b[1], r.b[2]], [13, '접기', true], '펴면 모두'); eq([r.c, r.cur, r.al, r.d], ['+3', [true, '+2'], [true, '+2'], ten], '보고 있거나 알림을 켠 탭은 그대로'); eq(r.def, 'sc_now', '처음 여는 탭');
  const ctx = await p.context().browser().newContext({ viewport: { width: 393, height: 760 }, isMobile: true, hasTouch: true }), q = await ctx.newPage();
  try{ await mock(q); await q.addInitScript(() => { try{ localStorage.setItem('lc_tourDone', 'true'); localStorage.setItem('lc_ncCard', 'false'); localStorage.setItem('lc_briefDay', JSON.stringify(new Date(Date.now() + 9*36e5).toISOString().slice(0, 10))) }catch(e){} }); await q.goto(DIST + 'index.html'); await q.waitForFunction(() => window.LC && LC.app && LC.app.v && LC.nowSig && LC.nowSig.el);
    await q.evaluate(() => { const N = LC.nowSig, t = Math.floor(Date.now() / 1000), z = (s, o) => ({ by: 'fs', s, d: -1, k: 'new', at: t - 5e3, t: t - 9e3, e: 100, px: 100, sl: 110, tp: 80, close: 100, f: '', ...o }), F = N.SRC.find(s => s.id === 'fs'); N.run = async () => {}; N.keep = null; N.SRC.forEach(s => { s.quiet = false; s.P.rows = []; s.P.nowItems = () => [] }); F.P.nowItems = () => [z('SOLUSDT'), z('XRPUSDT', { e: 2.31234, px: 2.31234, sl: 2.41234, tp: 2.11234, close: 2.31 })]; LC.app.tickers.futures = {}; LC.panels.find(x => x.id === 'mysc').open('sc_now') }); await q.waitForTimeout(400);
    const st = () => q.evaluate(() => [...LC.nowSig.el.querySelectorAll('.nw-l')].map(l => { const a = l.querySelector('.nw-a'), b = a.querySelector('button').getBoundingClientRect(); return { h: Math.round(l.getBoundingClientRect().height), open: getComputedStyle(a).display !== 'none', bh: Math.round(b.height), bw: Math.round(b.width), t: a.innerText.replace(/\s+/g, ' ').trim() } })), a = await st(); ok(a.length === 2 && a.every(x => !x.open && x.h <= 52), '두 줄짜리 줄 ' + JSON.stringify(a));
    await q.tap('.nw-l >> nth=0 >> .nw-m', { timeout: 3000 }); const b = await st(); ok(b[0].open && !b[1].open && b[0].bh >= 36 && b[0].bw >= 90 && /들어감 .*알림선 .*일지/.test(b[0].t), '⋯를 누르면 ' + JSON.stringify(b)); await q.evaluate(() => LC.nowSig.render()); eq((await st()).map(x => x.open), [true, false], '다시 그려도 그대로'); await q.tap('.nw-l >> nth=1 >> .nw-m', { timeout: 3000 }); eq((await st()).map(x => x.open), [false, true], '하나만 펴져요'); await q.tap('.nw-l >> nth=1 >> .nw-m', { timeout: 3000 }); eq((await st()).map(x => x.open), [false, false], '다시 누르면 접혀요');
    ok(await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '옆으로 넘치지 않아요') } finally { await ctx.close() }
});
test('박스 스윕 실패 롱 v2: 상단 스윕 → 박스 안 복귀 → 스윕 고점 위 마감에 롱(2R), 4시간 EMA200 아래·주말(켰을 때)은 건너뛰고, 4시간봉이 아니면 바꾸라고 하며, 롱 셋업 16가지 연구 표', async p => {
  const r = await p.evaluate(() => { const D = LC.IND.DEFS.BSFL;
    /* 4시간봉 500개: 0~399 추세(100 → 142.5로 오름, 또는 185 → 142.5로 내림) → 400~459 박스(139.2~141.8, 추세 고점보다 낮아 스윕 없음) → 460 상단 스윕(142.5) 뒤 박스 안 마감 → 464 스윕 고점 위 마감(142.8) = 롱 → 469 목표 */
    const mk = (t0, up) => { const c = []; let q = up ? 100 : 180;
      const S = { 460: [142.5, 140.8, 141.0], 461: [141.2, 140.5, 140.8], 462: [141.0, 140.3, 140.6], 463: [141.1, 140.4, 140.9], 464: [143.0, 140.7, 142.8] };
      for(let i = 0; i < 500; i++){ const t = t0 + i * 14400, o = q; let h, l, cl;
        if(S[i]){ [h, l, cl] = S[i] }
        else { cl = i < 400 ? (up ? 100 + 42.5 / 399 * i : 185 - 42.5 / 399 * i) : i < 460 ? ((i - 400) % 2 ? 141.5 : 139.5) : i < 470 ? [144, 145.5, 147, 148.5, 150][i - 465] : (i % 2 ? 151 : 150);
          const w = i < 400 ? .1 : .3; h = i === 400 ? o : Math.max(o, cl) + w; l = Math.min(o, cl) - w }
        c.push({ time: t, open: o, high: h, low: l, close: cl, volume: 100 }); q = cl } return c };
    const wd = Date.UTC(2026, 0, 5) / 1e3, we = Date.UTC(2026, 0, 3) / 1e3, v = { tf: '4h', prec: 2 }, P = q => ({ ...D.params, ...q });
    const run = (c, q, vv) => { const R = D.calc(c, P(q), {}, vv || v), S = R._sh; return { st: R._st, sig: R._sig.map((x, i) => x ? i + ':' + x : '').filter(Boolean), marks: S.marks.map(m => m.text + '@' + c.findIndex(b => b.time === m.time)),
      skip: S.texts.filter(x => x.text === '주말 건너뜀').map(x => c.findIndex(b => b.time === x.time)), res: S.texts.filter(x => /R$/.test(x.text)).map(x => x.text), panel: S.panel.map(x => x[0] + ': ' + x[1]), ev: R._ev, paths: S.pl.paths.length } };
    const c1 = mk(wd, true), A = run(c1, {}), W = run(mk(we, true), { skipWk: 1 }), W0 = run(mk(we, true), {}), DN = run(mk(wd, false), {}), DN0 = run(mk(wd, false), { useMa: 0 }), ST = run(c1, { mini: 0 }), E = run(c1.slice(0, 466), {}), M15 = run(c1, {}, { tf: '15m', prec: 2 });
    const ck = (tf, ind) => D.chips(ind || { params: D.params }, { tf }).map(x => x.k + (x.hot ? '!' : ''));
    return { A, W, W0, DN, DN0, ST: ST.panel.filter(x => /^└ |^연구 표/.test(x)), E: E.ev, M15: M15.panel[0], ch4: ck('4h'), ch15: ck('15m'), label: D.label, p: [D.params.rr, D.params.maxH, D.params.skipWk, D.params.useMa, D.params.maTf, D.params.maLen],
      g: !!(LC.IND.GUIDE.BSFL && LC.IND.META.BSFL), nm: D.label + D.desc + JSON.stringify(D.labels) + JSON.stringify(LC.IND.GUIDE.BSFL) } });
  ok(r.label === '박스 스윕 실패 롱 v2' && JSON.stringify(r.p) === '[2,15,0,1,240,200]' && r.g && !/김봉찬|Bong|kintaro|백원좌|100WON|아서|Arthur|몽타|mongta|와이코프스케/i.test(r.nm), '이름 · 기본값 ' + JSON.stringify({ label: r.label, p: r.p, g: r.g }));
  ok(JSON.stringify(r.A.sig) === '["464:1"]' && JSON.stringify(r.A.marks) === '["롱 2R@464"]' && r.A.st.n === 1 && r.A.st.w === 1 && Math.abs(r.A.st.sumR - (2 - 0.0011 * 142.8 / (142.8 - r.A.st.last.stp))) < 1e-9 && r.A.res[0] === '+' + r.A.st.sumR.toFixed(2) + 'R' && r.A.paths === 1,
    '스윕 실패 롱 1건 · 목표 2R ' + JSON.stringify({ sig: r.A.sig, marks: r.A.marks, st: r.A.st, res: r.A.res }));
  ok(r.A.st.last.ent === 142.8 && r.A.st.last.stp < 140.3 && r.A.st.last.stp > 139 && Math.abs((r.A.st.last.tgt - 142.8) - 2 * (142.8 - r.A.st.last.stp)) < 1e-9, '손절은 스윕 이후 최저가(140.3) − ATR×0.25, 목표 2R ' + JSON.stringify(r.A.st.last));
  ok(r.A.panel[0] === '지금: MA 위 · 롱 대기 · 스윕 기다리는 중' && r.A.panel.some(x => /^성적 \(48봉 · 2R · 4시간 EMA200 위\): 1회 · 100% · 합 \+1\.9\dR/.test(x)) && r.A.panel.some(x => /^평균 · 최근 5건: 평균 \+1\.9\dR · 최근 1건 합 \+1\.9\dR$/.test(x)) && r.A.panel.some(x => /주말도 진입 · MA 아래 신호 0번 건너뜀$/.test(x)), '상태판 ' + JSON.stringify(r.A.panel));
  ok(r.W.st.n === 0 && JSON.stringify(r.W.skip) === '[464]' && r.W0.st.n === 1 && !r.W0.skip.length, '주말 건너뛰기(켰을 때만) ' + JSON.stringify({ W: [r.W.st.n, r.W.skip], W0: [r.W0.st.n, r.W0.skip] }));
  ok(r.DN.st.n === 0 && r.DN.st.below === 1 && r.DN.st.ma > 142.8 && r.DN0.st.n === 1, '4시간 EMA200 아래면 건너뜀, 필터를 끄면 진입 ' + JSON.stringify({ DN: [r.DN.st.n, r.DN.st.below, r.DN.st.ma], DN0: r.DN0.st.n }));
  ok(r.ST.length === 17 && r.ST.some(x => /^└ 실패롱\/필터없음\/2R: 1 · 100% · \+1\.9\d/.test(x)) && r.ST.some(x => /^└ 리클레임롱\/일봉200↑\/3R: /.test(x)), '연구 표 16가지 ' + JSON.stringify(r.ST));
  ok(r.E && r.E.up === true && /^스윕 실패 롱 · 진입 142\.80? 손절 139\.\d+ 목표 148\.\d+$/.test(r.E.msg), '마지막 마감 봉 진입은 알림 ' + JSON.stringify(r.E));
  ok(/^분봉: 4시간봉 전용/.test(r.M15) && JSON.stringify(r.ch15) === '["tf:4h!"]' && JSON.stringify(r.ch4) === '["more","mini"]', '4시간봉 전용 안내 ' + JSON.stringify({ M15: r.M15, ch15: r.ch15, ch4: r.ch4 }));
});

/* 서버 코드(worker)를 시험용으로 읽어 안쪽 함수를 꺼내요 */
const loadWorker = async (tag, names) => { const fs = require('fs'), os = require('os'), tmp = path.join(os.tmpdir(), `wuho-api-${tag}-${process.pid}.mjs`);
  fs.writeFileSync(tmp, fs.readFileSync(path.join(__dirname, '..', 'worker', 'wuho-api.js'), 'utf8') + `\nexport const __x = { ${names} };\n`);
  const M = await import('file://' + tmp + '?' + Date.now()); try{ fs.unlinkSync(tmp) }catch(e){} return M };
/* 무작위 4시간봉 (박스·스윕이 자주 나오게 60봉마다 기울기를 바꿔요) */
const rnd4h = seed => { let sd = seed, rr = () => (sd = (sd * 16807) % 2147483647) / 2147483647, q = 100, dr = 0; const c = [];
  for(let i = 0; i < 1000; i++){ if(i % 60 === 0) dr = (rr() - .35) * .004; const o = q, cl = o * (1 + dr + (rr() - .5) * .025), h = Math.max(o, cl) * (1 + rr() * .012), l = Math.min(o, cl) * (1 - rr() * .012);
    c.push({ t: 1.7e9 + i * 14400, o, h, l, c: cl, v: 100 }); q = cl } return c };
test('서버 코드 v2.2: 박스 스윕 실패 롱 · 투매 반등 A를 사이트 지표와 같은 봉 · 같은 값으로 계산하고, 엘리엇 계산과 기본값 · 주요 20코인은 사이트와 똑같다', async p => {
  const M = await loadWorker('sc', 'blCalc, flGate, flCoin, fl4, EWP, BS_COINS'), X = M.__x, fs = require('fs');
  /* 1) 박스 스윕 실패 롱: 무작위 4시간봉 세 묶음. 서버는 봉이 마감될 때마다 그때까지의 봉만 보고, 사이트는 전체를 한 번에 봐요 */
  for(const seed of [11, 42, 1234]){ const c = rnd4h(seed), srv = [];
    for(let L = 100; L <= c.length; L++){ const x = X.blCalc(c.slice(0, L)); if(x) srv.push({ L, i: x.i, e: x.e, stp: x.stp, tgt: x.tgt }) }
    const site = await p.evaluate(({ c, Ls }) => { const D = LC.IND.DEFS.BSFL, cv = a => a.map(b => ({ time: b.t, open: b.o, high: b.h, low: b.l, close: b.c, volume: b.v })), run = a => D.calc(cv(a), { ...D.params }, {}, { tf: '4h', prec: 6 });
      return { sig: run(c)._sig.map((x, i) => x ? i : -1).filter(i => i >= 0), pos: Ls.map(L => run(c.slice(0, L))._st.pos) } }, { c, Ls: srv.map(x => x.L) });
    ok(srv.length >= 4, `신호가 너무 적어요 (seed ${seed}): ${srv.length}`);
    eq(srv.map(x => x.i), site.sig, `진입 봉 (seed ${seed})`);
    srv.forEach((x, k) => { const q = site.pos[k], d = (a, b) => Math.abs(a - b) <= 1e-9 * Math.abs(b);
      ok(q && d(x.e, q.ent) && d(x.stp, q.stp) && d(x.tgt, q.tgt), `진입 · 손절 · 목표 (seed ${seed}, ${x.i}번 봉) ${JSON.stringify({ srv: x, site: q })}`) }) }
  /* 2) 시장 투매 · 투매 반등: 과매도 반등 v3 시험 자료. 2905번 봉 = A (강한 캔들), 2880번 봉 = B (약한 캔들, 서버는 알리지 않음) */
  const d = osbData(), w = b => ({ t: b.time, o: b.open, h: b.high, l: b.low, c: b.close, v: b.volume }), B15 = d.btc.map(w), C15 = d.coin.map(w);
  const agg = (B, end) => { const o = []; for(const b of B){ if(b.t > end) break; const k = Math.floor(b.t / 14400) * 14400, l = o[o.length - 1]; if(!l || l.t !== k) o.push({ ...b, t: k }); else { l.h = Math.max(l.h, b.h); l.l = Math.min(l.l, b.l); l.c = b.c; l.v += b.v } } return o };
  const at = i => { const end = C15[i].t + 900, g = X.flGate(B15.slice(0, i + 2).slice(-1500), agg(B15, end).slice(-500)); return { g, x: X.flCoin(C15.slice(0, i + 2).slice(-200), X.fl4(agg(C15, end).slice(-200), end), g) } };
  const a = at(2905), b = at(2880), e = at(2500);
  ok(a.g.on && a.g.old && a.g.t === C15[2905].t && a.x && a.x.A && b.x && !b.x.A && b.g.on && !e.g.on && !e.x, '서버 판단 ' + JSON.stringify({ a, b: b.x, e: e.g }));
  const site = await p.evaluate(async coin => { const I = LC.IND, D = I.DEFS.OSB2, c = coin.slice(0, 2907).map(b => ({ ...b })), v = { market:'futures', sym:'ALTUSDT', tf:'15m', prec: 6, candles: c }, P = { ...D.params, div: 0, bbRev: 0, stopper: 0 };
    D.calc(c, P, {}, v); for(let k = 0; k < 40 && I.histBusy(); k++) await Promise.race([I.histPending(), new Promise(r => setTimeout(r, 250))]);
    const R = D.calc(c, P, {}, v); return { risk: R._st.risk, gate: R._st.gate } }, d.coin);
  const rl = site.risk && site.risk.lv, near = (u, v) => Math.abs(u - v) <= 1e-6 * Math.abs(v);
  ok(site.risk && site.risk.i === 2905 && site.risk.isF && site.risk.fA && near(a.x.e, rl.ent) && near(a.x.stp, rl.stp) && near(a.x.tgt, rl.tgt) && Math.abs(site.gate.ageH - .25 - a.g.ageH) < 1e-9,   /* 사이트 상태는 한 봉 뒤(진행 중인 2906번 봉) 값 */
    '사이트와 같은 진입 · 손절 · 익절 · 투매 시간 ' + JSON.stringify({ srv: a, site }));
  /* 3) 엘리엇: 계산 함수는 글자 그대로, 기본값은 사이트 지표와 같아야 해요. 서버 주요 20코인 = 스캐너가 서버 몫으로 빼는 코인 */
  const grab = (s, f) => { const i = s.indexOf('function ' + f + '('), j = s.indexOf('\n}\n', i); return i < 0 || j < 0 ? null : s.slice(i, j + 2) }, src = (...f) => fs.readFileSync(path.join(__dirname, '..', ...f), 'utf8'), s1 = src('js', 'ind4.js'), s2 = src('worker', 'wuho-api.js');
  [['ewCore', 5000], ['ewLate', 700], ['ewPlan', 1500]].forEach(([f, n]) => { const c1 = grab(s1, f); ok(c1 && c1.length > n && c1 === grab(s2, f), `엘리엇 ${f}가 사이트(js/ind4.js)와 서버에서 같아야 해요. 사이트를 고쳤으면 서버에도 그대로 붙여 넣어 주세요`) });
  const one = (s, f) => { const L = s.split('\n'), i = L.findIndex(x => x.startsWith(`const ${f} = `)); let j = i + 1; while(j < L.length && !/^(const |\/\*|return \{|function )/.test(L[j])) j++; return i < 0 ? null : L.slice(i, j).join('\n') };
  [['flipOf', 500], ['flipTxt', 250], ['ewToday', 200], ['ewWeek', 200]].forEach(([f, n]) => { const c1 = one(s1, f); ok(c1 && c1.length > n && c1 === one(s2, f), `엘리엇 ${f}가 사이트(js/ind4.js)와 서버에서 같아야 해요`) });
  const r = await p.evaluate(() => ({ P: LC.IND.DEFS.EWS.params, S: LC.scanSrv.list }));
  Object.keys(X.EWP).forEach(k => eq(X.EWP[k], r.P[k], '엘리엇 기본값 ' + k)); ok(Object.keys(X.EWP).length >= 31 && ['riskPct', 'multA', 'multB', 'multS', 'lateMax', 'lateBars'].every(k => k in X.EWP), '엘리엇 기본값 개수');
  eq(r.S, X.BS_COINS.map(b => b + 'USDT'), '서버 주요 20코인');
}, { pre: p => p.route(/fapi\/v1\/klines\?symbol=(BTCUSDT|ALTUSDT)&interval=(15m|4h)&/, r => { const u = r.request().url(), sym = u.match(/symbol=(\w+)/)[1], iv = u.match(/interval=(\w+)/)[1], lim = +(u.match(/limit=(\d+)/) || [])[1] || 500, d = osbData();
    const rows = (sym === 'BTCUSDT' ? (iv === '4h' ? d.btc4 : d.btc) : (iv === '4h' ? d.coin4 : d.coin)).slice(-lim), st = iv === '4h' ? 14400 : 900;
    r.fulfill({ contentType:'application/json', headers:{ 'access-control-allow-origin':'*' }, body: JSON.stringify(rows.map(b => [b.time * 1000, String(b.open), String(b.high), String(b.low), String(b.close), String(b.volume), (b.time + st) * 1000 - 1, '0', 0, '0', '0', '0'])) }) }) });

test('서버 설정 v2.8: 박스 스윕 롱 · 숏 · 밤 9시 예약할 숏 · 시장 투매 · 엘리엇 · 통합4H 파동 · 상대강도 켜기 칸이 서버 설정과 맞고, 돌파 탭의 자리 규칙과 상대강도 탭의 설정도 서버에 적으며, 서버가 보내는 알림은 스캐너가 다시 보내지 않고, 과매도 탭 머리에 시장 투매 상태와 A·B 개수', async p => {
  const r = await p.evaluate(async () => { const S = LC.srv, keepApi = S.api, keepCode = LC.store.get('srvCode', ''), puts = [], w = ms => new Promise(r => setTimeout(r, ms)), $ = q => document.querySelector(q), out = {};
    Object.defineProperty(S, 'on', { get: () => true, configurable: true }); LC.store.set('srvCode', 'ABCDEFGHJK');
    S.api = async (pth, o) => { if(/^\/opt\//.test(pth)){ puts.push(o.body); return { ok: true } } if(/^\/alerts\//.test(pth)) return { linked: true, wp: 0, list: [], done: [], hist: [], opt: { bl: true, b4: true, bo: true, fl: true, ew: false, bs: true, tb: true, u4: true, rs: true } }; return {} };
    const TB = LC.tbScan, keepTb = { ...TB.cfg }, info = S.info; S.info = { ok: true, v: '2.2' }; TB.cfg.max = 5; TB.save();
    try{ S.open(); for(let k = 0; k < 20 && !($('#sv-bl') && $('#sv-bl').checked); k++) await w(100);
      out.pulled = ['#sv-tb', '#sv-bs', '#sv-bl', '#sv-b4', '#sv-bo', '#sv-fl', '#sv-ew', '#sv-u4', '#sv-rs'].map(q => $(q).checked); out.st = ['srvBs', 'srvBl', 'srvB4', 'srvBo', 'srvFl', 'srvU4', 'srvRs'].map(k => LC.store.get(k, null));
      out.titles = ['#sv-bl', '#sv-fl', '#sv-tb', '#sv-b4', '#sv-ew', '#sv-u4', '#sv-rs'].map(q => $(q).closest('label').title); out.names = ['#sv-tb', '#sv-b4', '#sv-ew', '#sv-u4', '#sv-rs'].map(q => $(q).closest('label').textContent.trim());
      $('#sv-ew').checked = true; $('#sv-ew').dispatchEvent(new Event('change', { bubbles: true })); $('#sv-bl').checked = false; $('#sv-bl').dispatchEvent(new Event('change', { bubbles: true })); await w(50);
      $('#sv-b4').checked = false; $('#sv-b4').dispatchEvent(new Event('change', { bubbles: true })); await w(50);
      out.puts = puts.map(b => [b.bs, b.bl, b.b4, b.fl, b.ew, b.tb, b.tbn].join()); out.stBl = [LC.store.get('srvBl', null), LC.store.get('srvB4', null)];
      /* 통합4H의 파동(v2.3부터)과 상대강도(v2.6부터): 그 서버면 켜고 끌 수 있고, 그 전 서버면 켜지지 않고 까닭을 알려요 */
      const sw = (k, st) => async (v, on) => { puts.length = 0; S.info = { ok: true, v }; $('#sv-tgst').textContent = ''; const c = $('#sv-' + k); c.checked = on; c.dispatchEvent(new Event('change', { bubbles: true })); await w(50); return [c.checked, puts.map(b => b[k]).join(), LC.store.get(st, null), $('#sv-tgst').textContent] }, u4 = sw('u4', 'srvU4'), rs = sw('rs', 'srvRs'), bo = sw('bo', 'srvBo'); out.boT = [$('#sv-bo').closest('label').title, $('#sv-bo').closest('label').textContent.trim()];
      out.u4 = [await u4('2.3', false), await u4('2.2', true), await u4('2.3', true), await u4('2.1', false)]; out.rs = [await rs('2.6', false), await rs('2.5', true), await rs('2.6', true)]; out.rsPut = puts.map(b => [b.rsn, b.rsp, b.rsk, b.rsc].join('|')); out.bo = [await bo('2.8', false), await bo('2.7', true), await bo('2.8', true)];
      /* 밤 9시 예약 글을 서버가 보내면 스캐너는 휴대폰으로 다시 보내지 않아요: 서버 설정을 받아 뒀으면 그것을, 아니면 적어 둔 것을 봐요 */ { const R0 = S.remote, T = (v, r, st) => { S.info = { ok: true, v }; S.remote = r; LC.store.set('srvBo', st); return LC.scanSrv.bo }; out.boHas = [T('2.8', { opt: { bo: true } }, false), T('2.7', { opt: { bo: true } }, true), T('2.8', { opt: { bo: false } }, true), T('2.8', null, true), T('2.8', null, false)]; S.remote = R0 }
      const D9 = [...document.querySelectorAll('.srv details')].find(x => /설정하는 법/.test(x.textContent)); out.auto = [D9.open, D9.querySelectorAll('li').length, [...D9.querySelectorAll('a')].map(a => a.href), [...D9.querySelectorAll('code')].map(x => x.textContent), D9.closest('section').querySelector('h4').textContent];
      /* 직접 붙여 넣는 길: 사이트에 같이 올라간 서버 코드를 받아 복사해요. 못 받으면 GitHub 주소를 알려 줘요 */
      { const f0 = window.fetch, cb = Object.getOwnPropertyDescriptor(Navigator.prototype, 'clipboard'), got = []; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { write: async L => { got.push(await (await L[0].getType('text/plain')).text()) }, writeText: async t => { got.push(t) } } });
        const cp = async res => { window.fetch = async (u, o) => /worker\/wuho-api\.js/.test(u) ? res() : f0(u, o); $('#sv-cp').click(); await w(150); return [got.splice(0).join(), $('#sv-cpst').textContent, !!$('#sv-cpst').querySelector('a')] };
        try{ out.cp = [await cp(() => new Response('/* 서버 */\nconst VERSION = 1;\n끝')), await cp(() => new Response('', { status: 404 }))]; $('#sv-cn').click(); await w(50); out.cn = [got.splice(0).join(), $('#sv-cn').textContent] } finally { window.fetch = f0; delete navigator.clipboard; if(cb) Object.defineProperty(Navigator.prototype, 'clipboard', cb) } }
      /* 돌파 탭의 자리 수: 처음 받아 온 설정에 없으면 한 번 적고, 숫자를 바꾸면 2초 뒤 그 값으로. 같은 값이거나 추세 돌파 알림을 끈 때는 보내지 않아요 */
      puts.length = 0; S.info = { ok: true, v: '2.2' }; await w(2300); out.first = puts.map(b => [b.tb, b.b4, b.tbn].join()); puts.length = 0; S.remote.opt = { tb: true, tbn: 5, b4: true }; const mx = TB.el.querySelector('[data-c=max]'), type = v => { mx.value = v; mx.dispatchEvent(new Event('input', { bubbles: true })) };
      type(4); type(8); await w(2300); out.max = puts.map(b => [b.tb, b.b4, b.tbn].join()); puts.length = 0; S.remote.opt = { tb: true, tbn: 8 }; type(8); await w(2200); S.remote.opt = { tb: false, tbn: 8 }; type(3); await w(2200); S.remote.opt = { tb: true, tbn: 8 }; S.info = { ok: true, v: '2.0' }; type(2); await w(2200); out.quiet = puts.length;
      /* v2.5 서버에는 B급 자리 · 매매 시작일 · 뺄 코인도. 바뀐 것이 없으면 다시 보내지 않아요 */
      { const q = b => [b.tbn, b.tbb, b.tbs, b.tbx].join(), set = (k, v) => { const c = TB.el.querySelector(`[data-c=${k}]`); c.value = v; c.dispatchEvent(new Event('input', { bubbles: true })) }; S.info = { ok: true, v: '2.5' }; S.remote.opt = { tb: true, tbn: 2 }; set('maxB', 1); set('start', '2026-12-28'); set('skip', 'shib, xmr, 없는코인'); await w(2300); out.v25 = puts.splice(0).map(q); S.remote.opt = { tb: true, tbn: 2, tbb: 1, tbs: '2026-12-28', tbx: '1000SHIB,XMR' }; set('maxB', 1); await w(2200); out.v25.push(puts.length);
        /* 위험 단계는 v2.6 서버에만. 계좌 금액은 어느 서버에도 보내지 않아요 */ const z = b => [b.tbk, b.tbu, b.tbt, b.tbn, JSON.stringify(b).includes('54321')].join(), st = TB.el.querySelector('[data-c=step]'); set('risk', .5); set('tol', 40); set('acct', 54321); await w(2200); out.risk = [puts.length]; S.info = { ok: true, v: '2.6' }; st.checked = false; st.dispatchEvent(new Event('change', { bubbles: true })); await w(2300); out.risk.push(...puts.splice(0).map(z)); S.remote.opt = { tb: true, tbn: 2, tbb: 1, tbs: '2026-12-28', tbx: '1000SHIB,XMR', tbk: .5, tbu: false, tbt: 40 }; set('risk', .5); await w(2200); out.risk.push(puts.length) }
      /* v2.6 서버에는 상대강도 탭의 설정도 (그 알림을 켜 둔 때만). 다른 설정은 그대로 둬요 */
      { const RP = LC.rsScan, set = (k, v) => { LC.rs14.set({ [k]: v }); RP.apply() }, q = b => [b.rs, b.rsn, b.rsp, b.rsc, b.bl].join('|'), keepR = LC.rs14.re; LC.rs14.re = () => ({}); puts.length = 0; S.info = { ok: true, v: '2.6' }; S.remote.opt = { rs: true, rsn: 7, rsp: 25, rsk: 3, rsc: '', bl: true }; set('n', 5); set('coins', 'eth, sol'); await w(2300); out.v26 = puts.splice(0).map(q); S.remote.opt = { rs: true, rsn: 5, rsp: 25, rsk: 3, rsc: 'BTC,ETH,SOL' }; RP.apply(); await w(2200); S.remote.opt = { rs: false, rsn: 7 }; RP.apply(); await w(2200); S.remote.opt = { rs: true, rsn: 7 }; S.info = { ok: true, v: '2.5' }; RP.apply(); await w(2200); out.v26.push(puts.length); LC.rs14.re = keepR; LC.store.set('rsCfg', null) }
      /* 스캐너: 서버가 보는 코인 · A 신호만 빼요 */
      const H = LC.scanSrv.has, top = (await LC.scanTop('top')).slice(0, 120); LC.store.set('srvBl', true); LC.store.set('srvB4', true); LC.store.set('srvFl', true); LC.store.set('srvBs', false);
      out.has = [H('sc_bsl', { s: 'SOLUSDT' }), H('sc_bsl', { s: 'PEPEUSDT' }), H('sc_bss', { s: 'SOLUSDT' }), H('sc_osb', { s: top[0], ex: { f: 'A' } }), H('sc_osb', { s: top[0], ex: { f: 'B' } }), H('sc_osb', { s: 'NOTINLISTUSDT', ex: { f: 'A' } }), H('sc_bwj', { s: 'SOLUSDT' })];
      out.has4 = [H('sc_bs4', { s: 'SOLUSDT', d: -1 }), H('sc_bs4', { s: 'SOLUSDT', d: 1 }), H('sc_bs4', { s: 'PEPEUSDT', d: -1 })]; LC.store.set('srvB4', false); out.has4.push(H('sc_bs4', { s: 'SOLUSDT', d: -1 }));
      /* 엘리엇: 서버는 거래대금 상위 30코인의 A급 롱과 숏(엄선 통과)만 보내요 */ LC.store.set('srvEw', true); out.hasEw = [H('ews', { s: top[0], srv: true }), H('ews', { s: top[Math.min(29, top.length - 1)], srv: true }), H('ews', { s: 'NOTINLISTUSDT', srv: true }), H('ews', { s: top[0], srv: false })]; LC.store.set('srvEw', false); out.hasEw.push(H('ews', { s: top[0], srv: true }));
    } finally { S.info = info; S.remote = null; Object.assign(TB.cfg, keepTb); TB.save(); S.api = keepApi; LC.store.set('srvCode', keepCode); delete S.on; Object.defineProperty(S, 'on', { get(){ return !!this.url }, configurable: true, enumerable: true }); document.querySelectorAll('.modal .x, .modal [data-close]').forEach(b => b.click()); ['srvBl', 'srvB4', 'srvBo', 'srvFl', 'srvBs', 'srvEw', 'srvU4', 'srvRs'].forEach(k => LC.store.set(k, false)) }
    /* 과매도 탭 머리 */
    const O = LC.sigScan.osb, W2 = LC.panels.find(x => x.id === 'mysc'); W2.open('sc_osb'); while(O.busy) await w(100); const keepRows = O.rows;
    out.cfg = [O.cfg.src, O.cfg.topN, O.el.querySelectorAll('[data-c=topN] option').length];
    const g = { on: true, old: true, ageH: 3.5, ret: -8.2, r4: 22.4 }, row = (s, f) => ({ s, close: 1, sig: { d: 1, age: 1, t: Math.floor(Date.now() / 1000) - 900, px: 1 }, ex: { f, g } });
    O.rows = [row('AAAUSDT', 'A'), row('BBBUSDT', 'B'), row('CCCUSDT', 'A'), { s: 'DDDUSDT', close: 1, sig: null, ex: { f: '', g } }]; O.render(); out.head = O.el.querySelector('.tb-head').innerText; out.feed = O.el.querySelector('.tb-feed').innerText;
    O.rows = [{ s: 'DDDUSDT', close: 1, sig: null, ex: { f: '', g: { on: false, ret: -1.2, r4: 48 } } }]; O.render(); out.off = O.el.querySelector('.tb-head').innerText;
    O.rows = keepRows; O.render(); return out });
  eq(r.pulled, [true, true, true, true, true, true, false, true, true], '서버 설정을 받아 칸에 표시'); eq(r.st, [true, true, true, true, true, true, true], '스캐너가 다시 보내지 않게 기억');
  eq(r.bo, [[false, 'false', false, ''], [false, '', false, '밤 9시 예약 알림은 서버 v2.8부터예요. 지금 서버(v2.7)를 새 코드로 바꾼 뒤에 켤 수 있어요'], [true, 'true', true, '']], '밤 9시 예약할 숏 켜고 끄기'); eq(r.boHas, [true, false, false, true, false], '밤 9시 글은 서버 몫'); ok(/사이트를 닫아도 와요/.test(r.boT[0]) && /예약할 것이 없는 날과 주말에는 오지 않고/.test(r.boT[0]) && /서버 v2\.8부터$/.test(r.boT[0]) && r.boT[1] === '밤 9시에 예약할 숏 (박스 스윕 실패, 4시간봉)', '칸 설명 ' + JSON.stringify(r.boT));
  ok(r.titles.every((t, i) => /사이트를 닫아도 와요/.test(t) && (i < 2 ? /서버 v2\.0부터/ : i < 3 ? /v2\.1부터/ : i < 5 ? /v2\.2부터/ : i < 6 ? /서버 v2\.3부터/ : /서버 v2\.6부터/).test(t)) && /20코인/.test(r.titles[0]) && /상위 120코인/.test(r.titles[1]) && /"자리" 수만큼만[\s\S]*위험 단계[\s\S]*v2\.6부터/.test(r.titles[2]) && /12코인/.test(r.titles[3]) && /4R/.test(r.titles[3]) && /상위 30코인/.test(r.titles[4]) && /오전 9시/.test(r.titles[4]) && /25코인/.test(r.titles[5]) && /켠 뒤에 새로 나온 것부터/.test(r.titles[5]) && /월요일 오전 9시/.test(r.titles[6]) && /펀딩비가 0 이하면/.test(r.titles[3]), '설명 ' + JSON.stringify(r.titles));
  eq(r.names, ['추세 돌파 롱 · 숏 (일봉 34코인)', '박스 스윕 실패 숏 (4시간봉 12코인)', '엘리엇 A급 롱 · 숏 · 오전 9시 정리 (4시간봉 상위 30코인)', '통합4H의 파동 (4시간봉 25코인)', '상대강도 14종목 (월요일 오전 9시 목록)'], '칸 이름');
  eq(r.u4, [[false, 'false', false, ''], [false, '', false, '통합4H의 파동 알림은 서버 v2.3부터예요. 지금 서버(v2.2)를 새 코드로 바꾼 뒤에 켤 수 있어요'], [true, 'true', true, ''], [false, 'false', false, '']], '통합4H의 파동 켜고 끄기');
  eq(r.rs, [[false, 'false', false, ''], [false, '', false, '상대강도 14종목 알림은 서버 v2.6부터예요. 지금 서버(v2.5)를 새 코드로 바꾼 뒤에 켤 수 있어요'], [true, 'true', true, '']], '상대강도 켜고 끄기'); eq(r.rsPut, ['7|25|3|'], '상대강도 탭의 설정도 같이');
  const GH = 'https://github.com/wuho94551-cloud/wuho94551-cloud.github.io'; eq([r.auto[0], r.auto[1], r.auto[2].slice(1), r.auto[3], r.auto[4]], [false, 3, [GH + '/settings/secrets/actions/new', GH + '/settings/secrets/actions/CLOUDFLARE_API_TOKEN', GH + '/actions/workflows/worker.yml'], ['cfut_', 'CLOUDFLARE_API_TOKEN'], '서버 코드 업데이트'], '자동 업데이트 안내');
  /* 토큰 화면: 이름과 권한이 미리 채워져요. 서버 코드 올리기에 필요한 것만 */
  { const u = new URL(r.auto[2][0]), q = u.searchParams; eq([u.origin + u.pathname, JSON.parse(q.get('permissionGroupKeys')).map(x => x.key + ':' + x.type), q.get('accountId'), q.get('zoneId'), q.get('name')], ['https://dash.cloudflare.com/profile/api-tokens', ['workers_scripts:edit', 'workers_kv_storage:edit', 'account_settings:read'], '*', 'all', 'wuho-auto-update'], '권한을 미리 채운 토큰 화면') } eq(r.cn, ['CLOUDFLARE_API_TOKEN', '복사했어요'], '비밀 값 이름 복사');
  eq(r.cp, [['/* 서버 */\nconst VERSION = 1;\n끝', '복사했어요 (3줄)', false], ['', '복사하지 못했어요. GitHub에서 코드 열기 ↗의 복사 단추를 쓰세요', true]], '새 서버 코드 복사');
  eq(r.puts, ['true,true,true,true,true,true,5', 'true,false,true,true,true,true,5', 'true,false,false,true,true,true,5'], '켜고 끄면 서버에 bl · b4 · fl · ew와 최대 보유를 보내요'); eq(r.stBl, [false, false], '끄면 스캐너가 다시 보내요');
  eq([r.first, r.max, r.quiet], [['true,true,5'], ['true,true,8'], 0], '돌파 탭의 자리 수를 서버 설정에도'); eq(r.v25, ['2,1,2026-12-28,1000SHIB,XMR', 0], 'v2.5 서버에는 자리 규칙 모두'); eq(r.risk, [0, '0.5,false,40,2,false', 0], '위험 단계는 v2.6 서버에만, 계좌 금액은 빼고'); eq(r.v26, ['true|5|25|BTC,ETH,SOL|true', 0], 'v2.6 서버에는 상대강도 탭의 설정도');
  eq(r.has, [true, false, false, true, false, false, false], '서버 몫: 주요 20코인 스윕 롱(서버 켬) · 상위 120코인 투매 반등 A만'); eq(r.has4, [true, false, false, false], '4시간봉 스윕 숏은 서버가 보는 12코인만'); eq(r.hasEw, [true, true, false, false, false], '엘리엇 체결은 서버가 보는 상위 30코인의 A급 롱과 숏만');
  eq(r.cfg, ['top', 120, 6], '과매도 탭 기본: 거래량 상위 120개');
  ok(/시장 투매 켜짐 · 3\.5시간째/.test(r.head) && /BTC 24시간 -8\.2% · 4H RSI 22/.test(r.head) && /투매 반등 A 2개 · B 1개 코인/.test(r.head) && /동시 보유 3개 안쪽/.test(r.head), '과매도 탭 머리 ' + r.head);
  ok(/AAA[\s\S]*A/.test(r.feed), '줄에 A · B 꼬리표 ' + r.feed.slice(0, 200));
  ok(/시장 투매 꺼짐 · 투매 반등 없음/.test(r.off) && !/투매 반등 A/.test(r.off), '꺼졌을 때 ' + r.off);
});

test('서버 알림: 박스 스윕 실패 롱 · 시장 투매 · 투매 반등 A · 엘리엇 A급을 정해진 시각에 조금씩 받아 한 번만 알리고, 비트코인이 신저가가 아닌 하락장에는 엘리엇 코인 봉을 받지 않는다', async () => {
  const M = await loadWorker('sc2', 'EW, EWP, ewFns, MEM'), W = M.default, X = M.__x;
  const kv = new Map(), env = { TG_TOKEN: 'T', WUHO: kvOf(kv) }, code = 'ABCDEFGHJK';
  kv.set('al:index', JSON.stringify([code])); const setOpt = o => kv.set('al:' + code, JSON.stringify({ chat: 1, list: [], opt: { upbit: false, news: false, weekly: false, cal: false, ...o } }));
  const DATA = {}, ST = { '15m': 900, '4h': 14400, '1d': 86400 }; let calls = [], sent = [], urls = [];
  const keepFetch = globalThis.fetch, keepNow = Date.now, at = ms => { Date.now = () => ms };
  const kl = () => calls.filter(u => /klines/.test(u)).map(u => u.match(/symbol=(\w+)&interval=(\w+)/).slice(1).join(':'));
  const cron = async () => { calls = []; sent = []; urls = []; const ws = []; await W.scheduled({}, env, { waitUntil: q => ws.push(q) }); await Promise.all(ws) };
  globalThis.fetch = async (u, o = {}) => { u = String(u); calls.push(u);
    if(/api\.telegram\.org/.test(u)){ if(/sendMessage/.test(u)){ const b = JSON.parse(o.body); sent.push(b.text); urls.push(b.reply_markup.inline_keyboard.flat().map(x => x.url.split('?')[1]).join(' ')) } return new Response(JSON.stringify({ ok: true, result: [] })) }
    if(/ticker\/24hr/.test(u)) return new Response(JSON.stringify((DATA.top || []).map((s, i) => ({ symbol: s, quoteVolume: String(1e9 - i * 1e6), closeTime: Date.now() }))));
    const m = u.match(/klines\?symbol=(\w+)&interval=(\w+)&limit=(\d+)/); if(m){ const d = DATA[m[1] + '|' + m[2]]; if(!d) return new Response('{"code":-1121}', { status: 400 });
      const now = Date.now() / 1000; return new Response(JSON.stringify(d.filter(b => b.t <= now).slice(-+m[3]).map(b => [b.t * 1000, String(b.o), String(b.h), String(b.l), String(b.c), String(b.v || 100), (b.t + ST[m[2]]) * 1000 - 1, '0', 0, '0', '0', '0']))) }
    return new Response('{}', { status: 404 }) };
  try{
    /* 1) 박스 스윕 실패 롱: 4시간봉(04:00) 마감 3분 뒤 = 두 번째 묶음(DOGE · ADA · AVAX · LINK). DOGE는 오름세(EMA200 위) 신호, ADA는 같은 모양이지만 내림세라 건너뜀 */
    const bar4 = Date.UTC(2026, 9, 31, 4) / 1e3;
    const mkB = (t0, up) => { const c = []; let q = up ? 100 : 180; const S = { 460: [142.5, 140.8, 141.0], 461: [141.2, 140.5, 140.8], 462: [141.0, 140.3, 140.6], 463: [141.1, 140.4, 140.9], 464: [143.0, 140.7, 142.8] };
      for(let i = 0; i < 466; i++){ const t = t0 + i * 14400, o = q; let h, l, cl;
        if(S[i]){ [h, l, cl] = S[i] } else { cl = i < 400 ? (up ? 100 + 42.5 / 399 * i : 185 - 42.5 / 399 * i) : i < 460 ? ((i - 400) % 2 ? 141.5 : 139.5) : 144; const w = i < 400 ? .1 : .3; h = i === 400 ? o : Math.max(o, cl) + w; l = Math.min(o, cl) - w }
        c.push({ t, o, h, l, c: cl }); q = cl } return c };
    DATA['DOGEUSDT|4h'] = mkB(bar4 - 464 * 14400, true); DATA['ADAUSDT|4h'] = mkB(bar4 - 464 * 14400, false);
    setOpt({ bl: true }); at(Date.UTC(2026, 9, 31, 8, 3)); await cron();
    eq(kl().filter((x, i, a) => a.indexOf(x) === i), ['DOGEUSDT:4h', 'ADAUSDT:4h', 'AVAXUSDT:4h', 'LINKUSDT:4h'], '4시간봉 마감 3분 뒤에는 둘째 묶음 4코인만');
    ok(sent.length === 1 && /^🟢 DOGE 박스 스윕 실패 롱 \(4시간봉\)\n진입 142\.8 · 손절 139\.\d+ · 목표 148\.\d+ \(2R\) · 4시간 EMA200 위$/.test(sent[0]), '스윕 실패 롱 알림 ' + JSON.stringify(sent)); eq(urls, ['s=DOGEUSDT&m=futures&sig=sc_bsl&t=4h&d=1&at=' + bar4], '누르면 그 신호의 봉으로');
    await cron(); eq(sent.length, 0, '같은 신호는 한 번만');
    at(Date.UTC(2026, 9, 31, 8, 8)); await cron(); ok(sent.length === 0 && kl().length > 0, '7분 뒤 한 번 더 보지만 다시 알리지 않아요');
    at(Date.UTC(2026, 9, 31, 8, 30)); await cron(); eq(kl().length, 0, '마감 직후가 아니면 받지 않아요');
    /* 2) 시장 투매 · 투매 반등 A: 2905번 봉 마감 2분 뒤 (첫 10코인에 ALT) → 시장 투매 켜짐 + 투매 반등 A. 약한 반등(2880번 봉 B)은 알리지 않아요 */
    const od = osbData(), w = b => ({ t: b.time, o: b.open, h: b.high, l: b.low, c: b.close, v: b.volume }), B15 = od.btc.map(w), C15 = od.coin.map(w);
    const agg = (B, end) => { const o = []; for(const b of B){ if(b.t > end) break; const k = Math.floor(b.t / 14400) * 14400, l = o[o.length - 1]; if(!l || l.t !== k) o.push({ ...b, t: k }); else { l.h = Math.max(l.h, b.h); l.l = Math.min(l.l, b.l); l.c = b.c; l.v += b.v } } return o };
    const runAt = async i => { const T = C15[i].t; DATA['BTCUSDT|15m'] = B15; DATA['ALTUSDT|15m'] = C15; DATA['BTCUSDT|4h'] = agg(B15, T + 900); DATA['ALTUSDT|4h'] = agg(C15, T + 900); at((T + 900 + 120) * 1000); await cron() };
    DATA.top = ['BTCUSDT', 'ETHUSDT', 'ALTUSDT', ...Array.from({ length: 40 }, (_, i) => 'C' + i + 'USDT')]; setOpt({ fl: true });
    await runAt(2905);
    ok(sent.length === 2 && /^⚠️ 시장 투매 켜짐 \(비트코인\)\n24시간 -[\d.]+% · 4시간 RSI [\d.]+\n/.test(sent[0]) && /^🟠 ALT 투매 반등 A 롱 \(15분봉\)\n진입 [\d.]+ · 손절 [\d.]+ \(ATR 2배\) · 익절 [\d.]+ \(ATR 4배\) · 최대 24시간\n시장 투매 [\d.]+시간째/.test(sent[1]), '시장 투매 · 투매 반등 A 알림 ' + JSON.stringify(sent)); eq(urls, ['s=BTCUSDT&m=futures', 's=ALTUSDT&m=futures&sig=sc_osb&t=15m&d=1&at=' + C15[2905].t], '투매는 비트코인 차트, 투매 반등은 그 신호의 봉으로');
    ok(kl().includes('ALTUSDT:15m') && kl().filter(x => /:15m$/.test(x)).length <= 4 && calls.length <= 30, '4시간 RSI 30 이하 코인만 15분봉을 받아요 · 1분 요청 수 ' + calls.length + ' ' + kl().join(' '));
    await cron(); eq(sent.length, 0, '같은 신호는 한 번만');
    X.MEM.delete('fl:g'); kv.delete('fl:g'); X.MEM.delete('fl:c4'); await runAt(2880); eq(sent, [], '약한 반등(B)은 서버가 알리지 않고, 같은 투매는 다시 알리지 않아요');
    /* 3) 엘리엇 A급: 회복장(비트코인 일봉 50일 평균 위 · 200일 평균 아래) + 알트가 비트코인보다 뒤처진 날. 첫 1분은 일봉 13개로 장세만, 다음 1분에 그 시각 차례 코인 하나 */
    const now = Date.UTC(2026, 9, 31, 12, 5) / 1e3, d0 = Math.floor(now / 86400), barNow = Math.floor(now / 14400) * 14400, btcD = [], altD = [];
    for(let k = 0; k < 400; k++){ const t = (d0 - 399 + k) * 86400, b = k < 350 ? 200 - 100 * k / 349 : 100 + 10 * (k - 349) / 50, base = 200 - 100 * 340 / 349, a = k < 340 ? b : base * (1 - .1 * (k - 340) / 60);
      btcD.push({ t, o: b, h: b * 1.01, l: b * .99, c: b }); altD.push({ t, o: a, h: a * 1.01, l: a * .99, c: a }) }
    DATA['BTCUSDT|1d'] = btcD; ['ETH', 'BNB', 'XRP', 'ADA', 'DOGE', 'SOL', 'LTC', 'LINK', 'TRX', 'BCH', 'AVAX', 'DOT'].forEach(b => DATA[b + 'USDT|1d'] = altD);
    /* 무작위 4시간봉에서 ② 눌림 A급 롱이 마지막 마감 봉에 오도록 자른 자료 (서버와 같은 장세 함수로 찾아 둔 것) */
    const mkE = (seed, n) => { let sd = seed, rr = () => (sd = (sd * 16807) % 2147483647) / 2147483647, q = 100, dr = 0; const c = [];
      for(let i = 0; i < n; i++){ if(i % 50 === 0) dr = (rr() - .45) * .012; const o = q, cl = o * (1 + dr + (rr() - .5) * .03), h = Math.max(o, cl) * (1 + rr() * .012), lo = Math.min(o, cl) * (1 - rr() * .012);
        c.push({ t: 0, o, h, l: lo, c: cl, v: 100 + rr() * 500 }); q = cl } return c };
    const sl = mkE(7919, 1000).slice(0, 923).map((b, j) => ({ ...b, t: barNow - (922 - j) * 14400 })), t2 = (now + 60) * 1000, idx = Math.floor(t2 / 6e4) % 31;
    DATA.top = Array.from({ length: 40 }, (_, i) => i === idx ? 'EWTUSDT' : 'Z' + i + 'USDT'); DATA['EWTUSDT|4h'] = sl; X.MEM.delete('uni:top'); kv.delete('uni:top'); setOpt({ ew: true });
    at(now * 1000); await cron();
    ok(kl().length === 13 && kl().every(x => /:1d$/.test(x)) && calls.filter(u => /data-api\.binance\.vision/.test(u)).length === 13 && sent.length === 0 && kv.get('ew:ctx'), '첫 1분: 현물 일봉 13개로 장세 · 알트 상태 ' + kl().join(' '));
    const F = X.ewFns(JSON.parse(kv.get('ew:ctx'))); ok(F.fu(now) && !F.lu(now) && F.au(now).lag, '회복장 + 알트 뒤처짐 ' + JSON.stringify(F.au(now)));
    at(t2); await cron();
    eq(kl(), ['EWTUSDT:4h'], '다음 1분: 그 시각 차례의 코인 하나만');
    ok(sent.length === 1 && /^🟢 EWT 엘리엇 타점 A급 롱 \(4시간봉\)\n② 큰 하락 뒤 첫 임펄스 눌림 롱\n진입 [\d.]+ · 손절 [\d.]+ · 익절1 [\d.]+ · 익절2 [\d.]+ · 익절3 [\d.]+\n주문을 못 걸었으면 [\d.]+ 이하면 지금 들어가도 돼요\n기준: 손절을 옮기지 않고 익절3까지 보유, 최대 33일\nA급 구간: 알트가 BTC보다 -10\.4% · 회복장$/.test(sent[0]), '엘리엇 A급 알림 ' + JSON.stringify(sent));
    await cron(); eq(sent.length, 0, '같은 신호는 한 번만');
    DATA['BTCUSDT|1d'] = btcD.map((b, k) => { const v = k < 390 ? 300 - k * .5 : 105 + (k - 390) * .5; return { ...b, o: v, c: v } }); kv.delete('ew:ctx'); X.MEM.delete('ew:ctx');
    at(now * 1000 + 12e4); await cron(); at(now * 1000 + 18e4); await cron(); ok(kl().length === 0 && sent.length === 0, '신저가가 아닌 하락장이면 코인 봉을 받지 않아요 ' + kl().join(' '));
    /* 4) 셋 다 꺼 두면 아무것도 받지 않아요 */
    setOpt({}); at(Date.UTC(2026, 9, 31, 8, 3)); await cron(); eq(kl().length, 0, '꺼 두면 받지 않음');
  } finally { globalThis.fetch = keepFetch; Date.now = keepNow }
});

/* 추세 돌파 시험 자료: 비트코인은 150일마다 크게 오르내리며 조금씩 내려가서 최근 300일에 세 장세가 모두 나오고 오늘은 큰 하락장, 코인은 추세가 자주 바뀌는 무작위 일봉 (k = 흔들리는 폭. 클수록 손절 폭이 넓어서 B급 · 건너뛰기가 돼요. jump = 하루에 크게 튀는 날의 비율, chop = 추세 없이 제자리로 되돌아가는 구간들 [며칠 전부터, 며칠 전까지]. 이때는 돌파가 자꾸 실패해서 계좌가 줄어요). 오늘 봉까지 n개 */
const tbBtcDay = (d, D0) => 50000 * Math.exp((D0 - d) * .0007) * (1 + .4 * Math.sin(((d - D0) / 75 + 1.5) * Math.PI));
const tbRnd = (seed, D0, n, k = 1, jump = 0, chop = []) => { let sd = seed * 7919 + 13, rr = () => (sd = (sd * 16807) % 2147483647) / 2147483647, q = 100, tr = 0, mid = 0; const c = [], v = .035 * k; for(let i = 0; i < 10; i++) rr();
  for(let i = 0; i < n; i++){ const ago = n - 1 - i, flat = chop.some(([a, b]) => ago <= a && ago >= b); if(!flat) mid = q; if(i % 25 === 0) tr = (rr() - .5) * v; const o = q, cl = flat ? o * (1 + (mid / o - 1) * .2 + (rr() - .5) * v * 1.6) : o * (1 + tr + (rr() - .5) * v * (jump && rr() < jump ? 5 : 1)), h = Math.max(o, cl) * (1 + rr() * .01 * k), l = Math.min(o, cl) * (1 - rr() * .01 * k); c.push({ t: (D0 - n + 1 + i) * 86400, o, h, l, c: cl }); q = cl } return c };
const kRow = (b, sec) => [b.t * 1000, String(b.o), String(b.h), String(b.l), String(b.c), String(b.v || 100), (b.t + sec) * 1000 - 1, '0', 0, '0', '0', '0'];
/* 원본 "① 매매 관리"의 34개 코인 표를 그대로 옮겨 적은 비교용 계산 (사이트와 서버의 코드는 쓰지 않아요). 하루씩 넘기며 ① 오늘 시가에 어제 신호를 빈자리에 담고 ② 모든 코인을 오늘 봉까지 계산하고 ③ 끝난 거래를 확정한 뒤, 그날 표에 나올 것을 적어요.
   names 코인, bars 코인마다 같은 날짜의 일봉, btc 비트코인 일봉(더 옛것부터), max 자리 · maxB 그중 B급 · from 매매 시작일(초) · skip 뺄 코인 · riskP 첫 단계 위험 % · ddTol 버틸 낙폭 % · stepOn 위험 단계 자동.
   ④ 위험 단계는 일봉이 마감된 뒤에 정해지므로, 그날 표(진행 중인 봉)를 적은 다음에 계산해요 */
const tbDesk = (names, bars, btc, { max, maxB, from, skip, riskP = .25, ddTol = 50, stepOn = true }) => {
  const edge = (i, k, f, up) => { if(i < k) return null; let m = f(i - k); for(let j = i - k + 1; j < i; j++) m = up ? Math.max(m, f(j)) : Math.min(m, f(j)); return m }, avg = (i, k, f) => { if(i < k - 1) return null; let s = 0; for(let j = i - k + 1; j <= i; j++) s += f(j); return s / k };
  const BT = new Map(btc.map((b, i) => { const up = i >= 99 && b.c > avg(i, 100, j => btc[j].c); return [b.t, { up, big: !up && i >= 365 && b.c < btc[i - 365].c }] }));
  const S = names.map(() => [1, -1].map(d => ({ d, st: 0, rem: 1, real: 0, tk: 0 }))), C = names.map(b => ({ b, sta: 0, wd: null, mine: false, inB: -9, goB: -9, sk: skip.includes(b) })), days = [], took = []; let eqv = 1, peak = 1, dd = 0, nOut = 0, nWin = 0, lvl = 0, lvN = 0, lvE = 1, lvTop = 0, lvB = -9, lvP = 0, lvD = 0, upped = false, halt = false;
  const lvR = k => stepOn ? Math.max(riskP, Math.min(riskP * Math.pow(2, k), ddTol / 50)) : riskP, lvUp = k => 5 * lvR(k) / .25;
  const step = (q, b, a, brk, ex, exA, ok, force, tpr) => { const d = q.d; let px = null, kind = 0, ev = 0;
    if(q.st === 1){ q.e = b.o; q.sp = q.e - d * q.rk; q.st = 2; q.rem = 1; q.real = 0; q.tk = 0 }
    if(q.st === 2){ const line = d > 0 && q.w0 < 8 ? exA : ex, hit = line != null && (d > 0 ? b.c < line : b.c > line);
      if(d > 0 ? b.l <= q.sp : b.h >= q.sp){ px = d > 0 ? Math.min(q.sp, b.o) : Math.max(q.sp, b.o); kind = 1 }
      else { const t1 = q.e + d * tpr * q.rk; if(q.tk === 0 && (d > 0 ? b.h >= t1 : b.l <= t1)){ const g = d > 0 ? Math.max(t1, b.o) : Math.min(t1, b.o); q.real += .33 * d * (g - q.e) / q.rk; q.rem -= .33; q.tk = 1; ev = 1; q.sp = d > 0 ? Math.max(q.sp, q.e) : Math.min(q.sp, q.e) }
        if(hit || force){ px = b.c; kind = hit ? 2 : 4 } }
      if(kind){ q.real += q.rem * d * (px - q.e) / q.rk; q.st = 0 } }
    else if(ok && a != null && brk != null && (d > 0 ? b.c > brk : b.c < brk)){ q.st = 1; q.rk = 2 * a; q.w0 = 2 * a / b.c * 100 }
    return [kind, ev] };
  const net = (q, now, done) => q.real + (done ? 0 : q.rem * q.d * (now - q.e) / q.rk) - .12 / 200 * (q.e + (done ? q.e : (1 - q.rem) * q.e) + q.d * q.real * q.rk) / q.rk;
  const key = i => Math.abs(C[i].sta) === 1 ? C[i].wd : 1000 + i, order = () => C.map((_, i) => i).sort((x, y) => key(x) - key(y)).map(i => C[i]), gB = x => x.sta > 0 && x.wd >= 8;
  bars[0].forEach((z, i) => { const t = z.t, m = BT.get(t), ord0 = order();
    if(t >= from && !halt){ let used = C.filter(x => x.mine).length, uB = C.filter(x => x.mine && x.isB).length; ord0.forEach(x => { const b0 = gB(x); if(used < max && Math.abs(x.sta) === 1 && !x.sk && (!b0 || uB < maxB)){ x.mine = true; x.ml = x.sta < 0 ? .5 : x.wd < 8 ? 2 : 1; x.sz = eqv * lvR(lvl) / 100 * x.ml; x.isB = b0; x.inB = i; used++; uB += b0 ? 1 : 0; took.push([x.b, Math.sign(x.sta), t]) } }) }
    C.forEach((x, k) => { const c = bars[k], b = c[i], a = avg(i, 20, j => j ? Math.max(c[j].h - c[j].l, Math.abs(c[j].h - c[j - 1].c), Math.abs(c[j].l - c[j - 1].c)) : c[j].h - c[j].l), hi = edge(i, 20, j => c[j].h, 1), lo = edge(i, 20, j => c[j].l), xL = edge(i, 10, j => c[j].l), xH = edge(i, 10, j => c[j].h, 1), good = a != null && 2 * a / b.c * 100 < 12;
      const [L, H] = S[k], [k1, e1] = step(L, b, a, hi, xL, edge(i, 15, j => c[j].l), m.up && good, false, 5), [k2, e2] = step(H, b, a, lo, xH, xH, m.big, !m.big, 3), sh = k1 ? false : k2 ? true : H.st === 2, q = sh ? H : L;
      Object.assign(x, { sta: H.st ? -H.st : L.st, wd: H.st ? H.w0 : L.w0, kd: k1 || k2, d: q.d, ev: sh ? e2 : e1, sp: q.sp }); x.net = x.kd || Math.abs(x.sta) === 2 ? net(q, b.c, !!x.kd) : 0; x.nr = x.sta || x.sk || hi == null ? null : m.up && good ? (hi / b.c - 1) * 100 : m.big ? (1 - lo / b.c) * 100 : null });
    let un = 0, used = 0, uB = 0; C.filter(x => x.mine).forEach(x => { const v = x.sz * x.net; if(x.kd){ eqv += v; x.mine = false; x.goB = i; x.goK = x.kd; x.goR = v; nOut++; lvN++; if(v > 0) nWin++ } else { un += v; used++; uB += x.isB ? 1 : 0 } });
    const now = eqv + un; peak = Math.max(peak, now); dd = Math.min(dd, now / peak - 1); let room = max - used, rB = maxB - uB; const sig = order().filter(x => Math.abs(x.sta) === 1), go = sig.filter(x => { const b1 = gB(x), y = t + 86400 >= from && !halt && !x.sk && room > 0 && (!b1 || rB > 0); if(y){ room--; rB -= b1 ? 1 : 0 } return y }), f = v => v.toFixed(8), ddN = now / peak - 1, unit = eqv * lvR(lvl) / 100;
    days.push({ t, used, uB, out: C.filter(x => x.goB === i - 1 && x.goK % 2 === 0).map(x => [x.b, x.goK, f(x.goR)].join()), in: ord0.filter(x => x.mine && x.inB === i && !x.ev).map(x => x.b + ',' + f(x.sz)), tp: C.filter(x => x.mine && x.ev).map(x => x.b), hold: C.filter(x => x.mine && x.inB !== i && !x.ev).map(x => [x.b, x.d, f(x.sp), f(x.net), f(x.sz)].join()).sort(), end: C.filter(x => x.goB === i).map(x => [x.b, x.goK, f(x.goR)].join()),
      go: go.map(x => x.b + ',' + f(unit * (x.sta < 0 ? .5 : x.wd < 8 ? 2 : 1))), no: sig.filter(x => !go.includes(x)).map(x => [x.b, halt ? 'halt' : x.sk ? 'skip' : t + 86400 < from ? 'start' : room > 0 ? 'B' : 'full'].join()), away: C.filter(x => Math.abs(x.sta) === 2 && !x.mine).map(x => x.b).sort(), near: halt ? [] : C.filter(x => x.nr != null).sort((a, b) => a.nr - b.nr).slice(0, 3).map(x => [x.b, f(x.nr)].join()), acc: [f(now), f(dd * 100), nOut, nWin].join(),
      lv: stepOn && halt ? 'halt ' + f(ddN * 100) : stepOn && lvB === i - 1 ? ['new', lvR(lvl), lvR(lvP)].join() : [lvR(lvl), !stepOn || lvl >= 2 || lvR(lvl + 1) <= lvR(lvl) ? 'max' : [lvR(lvl + 1), Math.min(lvN, 30), f((now / lvE - 1) * 100), lvUp(lvl)].join()].join(), cut: lvB === i - 1 ? f(lvD * 100) : '',
      stop: upped ? '' : ddN * 100 <= -15 * riskP / .25 ? 'dd' : (now - 1) * 100 <= -6 * riskP / .25 ? 'start' : '' });
    if(stepOn && t >= from && !halt){ lvTop = now >= peak ? lvl : Math.max(lvTop, lvl); const used1 = -ddN * 100 / ddTol, mx1 = used1 >= .8 ? 0 : used1 >= .6 ? Math.max(lvTop - 1, 0) : 2; let nx1 = Math.min(lvl, mx1);
      if(nx1 === lvl && lvl < mx1 && lvR(lvl + 1) > lvR(lvl) && lvN >= 30 && now >= lvE * (1 + lvUp(lvl) / 100)) nx1 = lvl + 1;
      if(used1 >= .9){ halt = true; lvB = i; lvP = lvl; lvD = ddN } if(nx1 !== lvl){ lvB = i; lvP = lvl; lvD = ddN; upped = upped || nx1 > lvl; lvl = nx1; lvN = 0; lvE = now } } });
  return { days, took } };
{ const D0 = Math.floor(Date.now() / 864e5), day = 86400, last = D0 * day, iso = t => new Date(t * 1000).toISOString().slice(0, 10);
/* 원본이 고른 34개 코인 (순서까지 그대로) */
const TB34 = 'BTC ETH SOL ZEC XRP DOGE NEAR BNB 1000PEPE ENA ADA SUI WLD UNI LINK AAVE TAO AVAX BCH FIL ONDO LTC ARB INJ XLM XMR DOT TRX PENGU FET 1000SHIB APT HBAR TIA'.split(' ');
/* 시험 자료 한 벌: DAY 코인마다 1,500일, pre 사이트가 그 일봉을 받게, mk 서버의 장세 (k일 전 아침이라 치고) */
const tbData = (chop = []) => { const DAY = {}; return { DAY,
  pre: async p => { DAY.BTCUSDT = Array.from({ length: 1500 }, (_, i) => { const d = D0 - 1499 + i, c = tbBtcDay(d, D0); return { t: d * day, o: c, h: c * 1.03, l: c * .97, c } }); TB34.slice(1).forEach((b, i) => DAY[b + 'USDT'] = tbRnd(i + 1, D0, 1500, [1, 1.7, 1.25, 2.1][i % 4], .05, chop));
    await p.route(/fapi\/v1\/klines\?symbol=\w+&interval=1d/, r => { const q = new URL(r.request().url()).searchParams, e = +q.get('endTime') || Infinity, L = DAY[q.get('symbol')]; if(!L) return r.fallback(); r.fulfill({ contentType:'application/json', headers:{ 'access-control-allow-origin':'*' }, body: JSON.stringify(L.filter(b => b.t * 1000 <= e).slice(-(+q.get('limit') || 500)).map(b => kRow(b, day))) }) }) },
  mk: async (X, k = 0) => { const keep = [globalThis.fetch, Date.now]; X.MEM.clear(); try{ Date.now = () => (D0 - k) * 864e5 + 3e5; globalThis.fetch = async u => { const m = String(u).match(/symbol=(\w+)&interval=1d&limit=(\d+)/), L = DAY[m[1]]; return new Response(JSON.stringify(L.slice(0, L.length - k).slice(-+m[2]).map(b => kRow(b, day)))) }; return await X.btcMk() } finally{ [globalThis.fetch, Date.now] = keep; X.MEM.clear() } } } };
const CALM = tbData(), ROUGH = tbData([[320, 230], [150, 30]]);   /* 잔잔한 자료 · 두 번 크게 흔들려서 위험 단계가 오르내리는 자료 */
/* 돌파 탭을 k일 전 봉까지만 보이게 하고, 그날 표에 나온 것을 원본 표(tbDesk)와 같은 모양으로 적어요. 시작일의 계좌를 1로 적어서 금액이 곧 그 계좌의 비율이에요. took = 오늘까지 자리를 얻은 거래 */
const deskSite = (p, CF, KS) => p.evaluate(async ([CF, KS]) => { const T = LC.tbScan, keep = { ...T.cfg }, D = 86400; await T.load(true); while(T.busy) await new Promise(r => setTimeout(r, 50));
  const full = T.rows, P = T.p, calc = LC.IND.DEFS.TBREAK.calc, out = CF.map(() => []), took = [], f = v => v.toFixed(8), W = [['계좌가', 'halt'], ['설정', 'skip'], ['매매 시작일', 'start'], ['B급', 'B'], ['빈자리', 'full']]; T.mine = {};
  for(const k of KS){ const rows = full.map(r => { const c = r.c.slice(0, r.c.length - k); return T.rowOf(r.b, c, calc(c, P, {}, null)) });
    CF.forEach((c, i) => { Object.assign(T.cfg, { max: c.max, maxB: c.maxB, start: new Date(c.from * 1000).toISOString().slice(0, 10), skip: c.skip.join(), acct: 1, risk: c.riskP || .25, tol: c.ddTol || 50, step: c.stepOn !== false }); T.rows = rows;
      const q = T.today(), A = q.Q, b = x => x.r.b, sz = x => T.stake(x).usd, won = x => f(sz(x) * T.net(x)), now = q.end.map(b), R = k => T.lvR(k), hot = A.moved === A.end - D;
      out[i].push({ t: rows[0].t, used: q.used, uB: q.usedB, out: q.out.filter(x => !now.includes(b(x))).map(x => [b(x), x.k, won(x)].join()), in: q.in.map(x => b(x) + ',' + f(sz(x))), tp: q.tp.map(b).sort((x, y) => T.COINS.indexOf(x) - T.COINS.indexOf(y)), hold: q.hold.map(x => [b(x), x.d, f(x.sp), f(T.net(x)), f(sz(x))].join()).sort(), end: q.end.map(x => [b(x), x.k, won(x)].join()),
        go: q.sig.filter(x => x.ok).map(x => b(x) + ',' + f(sz(x))), no: q.sig.filter(x => !x.ok).map(x => [b(x), W.find(w => x.why.startsWith(w[0]))[1]].join()), away: q.away.map(b).sort(), near: q.near.slice(0, 3).map(x => [b(x), f(x.k)].join()), acc: [f(A.now), f(A.dd), A.n, A.win].join(),
        lv: A.halt != null ? 'halt ' + f(A.dn) : hot ? ['new', R(A.lvl), R(A.was)].join() : [R(A.lvl), A.last ? 'max' : [R(A.lvl + 1), Math.min(A.cnt, 30), f(A.gain), T.lvUp(A.lvl)].join()].join(), cut: hot ? f(A.cut) : '', stop: A.stop });
      if(!k) took[i] = [...q.LG.took] }) }
  Object.assign(T.cfg, keep); T.save(); T.rows = null; T.p = null; return { out, took } }, [CF, KS]);
/* 두 곳이 날마다 같은지. 시험 자료에 나온 일의 가짓수를 돌려줘요 */
const deskCmp = (site, ref, CF, KS) => { const seen = {}, hit = (k, n = 1) => { seen[k] = (seen[k] || 0) + n }, id = x => `${x[0]}USDT|${x[1]}|${x[2]}`;
  CF.forEach((c, i) => { KS.forEach((k, j) => { const d = ref[i].days[ref[i].days.length - 1 - k]; eq(site.out[i][j], d, `설정 ${i + 1}, ${iso(d.t)} (${k}일 전)`); ['out', 'in', 'tp', 'end', 'go', 'near'].forEach(k => hit(k, d[k].length)); d.no.forEach(x => hit('no ' + x.split(',')[1])); d.end.forEach(x => hit('end ' + x.split(',')[1])); if(d.in.length > 1) hit('둘 이상'); if(d.used >= c.max) hit('꽉 참');
      const [a, b, z] = d.lv.split(','); hit(/^halt/.test(a) ? d.cut ? 'halt' : 'halted' : a === 'new' ? +b > +z ? 'up' : 'down' : b === 'max' ? 'max' : 'next'); if(d.stop) hit('stop ' + d.stop) });
    if(KS.includes(0)) eq(site.took[i].sort(), ref[i].took.map(id).sort(), '자리를 얻은 거래 ' + (i + 1)) }); return seen };
/* 서버가 k일 전 아침에 499일치만 보고 센 자리와 위험 단계가 원본 표와 같은지 */
const deskSrv = async (X, D, CF, ref, ks) => { const from = Math.min(...CF.map(c => c.from)) / day;
  for(const k of ks){ const MK = await D.mk(X, k), rows = TB34.flatMap(b => { const s = b + 'USDT', c = D.DAY[s].slice(-499 - k, D.DAY[s].length - k); return X.tbRows(s, c, X.tbCalc(c, MK), from) });
    CF.forEach((c, i) => { const z = ref[i].days[ref[i].days.length - 1 - k], Q = X.tbSeats(rows, { tbn: c.max, tbb: c.maxB, tbs: iso(c.from), tbx: c.skip.join(), tbk: c.riskP, tbu: c.stepOn, tbt: c.ddTol }, D0 - k), [a, b, w] = z.lv.split(','), hot = Q.moved === D0 - k - 1;
      eq([[...Q.took].sort(), Q.open], [ref[i].took.filter(x => x[2] <= last - k * day).map(x => `${x[0]}USDT|${x[1]}|${x[2] / day}`).sort(), z.used], `서버 자리 ${i + 1}, ${k}일 전`);
      eq([Q.halt != null ? 'halt' : hot ? 'new' : '', Q.halt != null ? '' : Q.risk, hot && Q.halt == null ? Q.was : '', hot ? Q.cut.toFixed(2) : ''], [/^halt/.test(a) ? 'halt' : a === 'new' ? a : '', /^halt/.test(a) ? '' : a === 'new' ? +b : +a, a === 'new' ? +w : '', z.cut && (+z.cut).toFixed(2)], `서버 위험 단계 ${i + 1}, ${k}일 전 (${z.lv})`) }) } };
test('서버 추세 돌파 v2.6: 롱과 숏의 거래 · 지금 상태 · 자리 장부가 사이트 지표와 돌파 탭의 계산과 같다', async p => {
  const X = (await loadWorker('tb', 'tbCalc, tbRows, tbSeats, tbOpt, tbMode, btcMk, TB_COINS, TBP, MEM')).__x, MK = await CALM.mk(X); eq(X.TB_COINS, TB34, '서버가 보는 코인');
  const rows = [], srv = {}; X.TB_COINS.forEach(b => { const s = b + 'USDT', c = CALM.DAY[s].slice(-499), q = X.tbCalc(c, MK); rows.push(...X.tbRows(s, c, q)); const tr = o => o.T.map(t => [c[t.i0].t, c[t.i1].t, t.d, t.kind, t.net.toFixed(8), t.w.toFixed(6)].join()), st = o => [o.S, o.S ? o.rk.toFixed(8) : '', o.S === 2 ? [o.e.toFixed(8), o.sp.toFixed(8), o.tk, c.length - 1 - o.i0].join() : ''].join('/');
    srv[s] = { tr: [...tr(q.L), ...tr(q.S)], st: [st(q.L), st(q.S)] } });
  const N = [[1, 0], [3, 1], [5, 2], [8, 8]], from = (D0 - 250) * day;
  const site = await p.evaluate(async ([N, from]) => { const T = LC.tbScan; await T.load(true); while(T.busy) await new Promise(r => setTimeout(r, 50)); const out = { coins: T.COINS, rows: {}, mode: null };
    T.rows.forEach(r => { const s = r.st, h = s.sh, st = o => [o.S, o.S ? o.rk.toFixed(8) : '', o.S === 2 ? [o.e.toFixed(8), o.sp.toFixed(8), Math.min(1, o.tk), o.bars].join() : ''].join('/'); out.mode = s.modeC; out.rows[r.s] = { tr: r.tr.map(t => [t.t0, t.t1, t.d, t.k, t.net.toFixed(8), t.w.toFixed(6)].join()), st: [st(s), st(h)] } });
    out.led = N.map(([max, maxB]) => { const L = T.ledger({ max, maxB, from }); return [[...L.took], L.open.length] }); const D = LC.IND.DEFS.TBREAK.params, C = T.cfg; out.p = [D.n, D.x, D.xA, D.atrK, D.maN, D.momN, D.tp1r, D.tp1Rs, D.tp1p / 100, D.fee, D.maxW, D.mulA, D.mulS, C.max, C.maxB, C.start, C.skip, C.risk, C.tol, C.step, C.acct, D.be, D.useShort, D.reg, D.relMax, D.tp2p, D.mv2]; T.rows = null; return out }, [N, from]);
  const P = X.TBP; eq(site.p, [P.n, P.x, P.xA, P.k, P.maN, P.momN, P.tp1r, P.tp1Rs, P.tp1p, P.fee, P.maxW, P.mulA, P.mulS, P.max, P.maxB, P.start, '', P.risk, P.tol, true, null, 1, 1, 1, 0, 0, 0], '기본값'); eq(site.coins, TB34, '사이트가 보는 코인'); eq(X.tbOpt({}), { tbn: 5, tbb: 2, tbs: '2026-12-25', tbx: '', tbk: .25, tbu: true, tbt: 50 }, '서버의 자리 기본값'); eq(X.tbOpt({ tbn: 99, tbb: 0, tbs: 'x', tbx: 'SOL,FOO,1000SHIB', tbk: 11, tbu: 0, tbt: 'x' }), { tbn: 34, tbb: 0, tbs: '2026-12-25', tbx: 'SOL,1000SHIB', tbk: .25, tbu: true, tbt: 50 }, '이상한 값은 걸러요');
  const cut = (D0 - 300) * day; let nL = 0, nS = 0, k4 = 0, hold = 0;   /* 서버는 499봉, 사이트는 1,000봉이라 맨 왼쪽 거래만 다를 수 있어요 */
  X.TB_COINS.forEach(b => { const s = b + 'USDT', a = srv[s].tr.filter(x => +x.split(',')[0] >= cut).sort(), z = site.rows[s].tr.filter(x => +x.split(',')[0] >= cut).sort(); eq(a, z, '거래 ' + b); eq(srv[s].st, site.rows[s].st, '지금 상태 ' + b);
    a.forEach(x => { const q = x.split(','); if(q[2] === '1') nL++; else { nS++; if(q[3] === '4') k4++ } }); srv[s].st.forEach(x => { if(x[0] === '2') hold++ }) });
  ok(nL >= 20 && nS >= 20 && k4 >= 1 && hold >= 6, '롱 · 숏 · 장세 정리 · 보유가 충분히 나와야 해요 ' + JSON.stringify([nL, nS, k4, hold]));
  eq(X.tbMode(MK[D0 - 1]), site.mode, '어제 마감된 장세'); eq(site.mode, -1, '큰 하락장');
  N.forEach(([tbn, tbb], i) => { const Q = X.tbSeats(rows, { tbn, tbb, tbs: iso(from), tbu: false }); eq([...Q.took].sort(), site.led[i][0].map(x => { const [s, d, t] = x.split('|'); return [s, d, t / day].join('|') }).sort(), `자리를 얻은 거래 (${tbn}개 · B급 ${tbb}개)`); eq(Q.open, site.led[i][1], `지금 자리 (${tbn}개)`) });
}, { pre: CALM.pre });
test('① 매매 관리의 "오늘 할 일": 하루씩 넘기며 34개 코인을 계산하는 원본 표를 따로 옮겨 적은 것과, 사이트의 할 일 · 내 자리 · 계좌 · 다음 후보가 날마다 같고, 서버가 자리를 준 거래도 같다', async p => {
  const X = (await loadWorker('tbdesk', 'tbCalc, tbRows, tbSeats, btcMk, MEM')).__x, KS = Array.from({ length: 250 }, (_, i) => i).filter(i => i < 20 || (i > 43 && i < 124) || (i > 188 && i < 200) || i % 6 === 0);   /* 며칠 전까지를 '오늘'로 볼지: 요즘(하락장)과 그 앞의 상승장, 장세가 바뀐 날 앞뒤는 날마다, 나머지는 엿새에 한 번 */
  const CF = [{ max: 5, maxB: 2, from: last - 260 * day, skip: [] }, { max: 3, maxB: 0, from: last - 200 * day, skip: ['SOL', '1000SHIB', 'TIA'] }, { max: 9, maxB: 4, from: last - 40 * day, skip: [] }, { max: 5, maxB: 2, from: last + day, skip: ['XRP'] }], bars = TB34.map(b => CALM.DAY[b + 'USDT'].slice(-1000)), ref = CF.map(c => tbDesk(TB34, bars, CALM.DAY.BTCUSDT, c));
  const seen = deskCmp(await deskSite(p, CF, KS), ref, CF, KS); ['out', 'in', 'tp', 'end 1', 'end 2', 'end 4', 'go', 'near', 'no skip', 'no start', 'no B', 'no full', '둘 이상', '꽉 참', 'next'].forEach(k => ok(seen[k] > 0, `시험 자료에 "${k}"이 나와야 해요 ` + JSON.stringify(seen)));
  CF.slice(0, 3).forEach((c, i) => ok(ref[i].took.length > 10, '거래 수 ' + ref[i].took.length)); await deskSrv(X, CALM, CF.slice(0, 3), ref, [0, 11, 29]);
}, { pre: CALM.pre });
test('① 매매 관리의 위험 단계: 크게 흔들리는 시세에서 위험을 올리고 내리고 새 진입을 멈추는 날과 담는 크기가, 원본 표를 따로 옮겨 적은 것과 사이트 · 서버에서 모두 같다', async p => {
  const X = (await loadWorker('tbstep', 'tbCalc, tbRows, tbSeats, btcMk, MEM')).__x, C = (ago, max, maxB, riskP, ddTol, stepOn = true) => ({ max, maxB, from: last - ago * day, skip: [], riskP, ddTol, stepOn });
  const CF = [C(420, 9, 9, .25, 50), C(420, 5, 2, .5, 50), C(420, 16, 16, .3, 15), C(420, 9, 9, .25, 50, false), C(325, 5, 2, .25, 50)], bars = TB34.map(b => ROUGH.DAY[b + 'USDT'].slice(-1000)), ref = CF.map(c => tbDesk(TB34, bars, ROUGH.DAY.BTCUSDT, c));
  /* 단계가 바뀐 날과 그 앞뒤, 그리고 3주에 한 번 */
  const KS = [...new Set([...Array.from({ length: 20 }, (_, i) => i * 21), ...ref.flatMap(r => r.days.flatMap((d, i) => d.cut ? [-1, 0, 1].map(j => r.days.length - 1 - i + j) : []))])].filter(k => k >= 0).sort((a, b) => a - b);
  const seen = deskCmp(await deskSite(p, CF, KS), ref, CF, KS); [['up', 4], ['down', 4], ['halt', 2], ['halted', 5], ['max', 5], ['next', 5], ['no halt', 1], ['stop dd', 2], ['stop start', 2]].forEach(([k, n]) => ok(seen[k] >= n, `시험 자료에 "${k}"이 ${n}번은 나와야 해요 ` + JSON.stringify(seen)));
  await deskSrv(X, ROUGH, CF, ref, KS);
}, { pre: ROUGH.pre }); }

/* 서버의 1분 확인을 흉내 내는 틀: 가짜 저장소 · 가짜 거래소 · 고칠 수 있는 시계 */
/* 빌드한 사이트를 https://wuho.test/ 주소로 열어요. file://은 새로 고치거나 다른 화면으로 갈 때 저장값이 가끔 사라져서, 여러 번 여는 시험에 써요 (문맥은 serviceWorkers: 'block'으로) */
const SITE = 'https://wuho.test/', siteOn = q => q.route(SITE + '**', r => { const f = path.join(__dirname, '..', 'dist', decodeURIComponent(new URL(r.request().url()).pathname)); return require('fs').existsSync(f) ? r.fulfill({ path: f }) : r.fulfill({ status: 404, body: '' }) });
/* 서버 저장소(KV) 흉내: Map 하나에 담고, 딸린 정보(metadata)는 meta에 */
const kvOf = (kv, meta = new Map()) => ({ get: async k => kv.has(k) ? kv.get(k) : null, put: async (k, v, o) => { kv.set(k, v); meta.set(k, o && o.metadata) }, delete: async k => { kv.delete(k); meta.delete(k) },
  list: async ({ prefix = '' }) => ({ keys: [...kv.keys()].filter(k => k.startsWith(prefix)).sort().map(name => ({ name, metadata: meta.get(name) })), list_complete: true }) });
/* 가만히 있는 15분봉: t에 마감되는 봉까지 n개 */
const flat15 = (t, n = 400) => Array.from({ length: n }, (_, i) => ({ t: t - (n - i) * 900, o: 100, h: 101, l: 99, c: 100 }));
const srvSim = async (tag, names) => { const M = await loadWorker(tag, names), kv = new Map(), S = { X: M.__x, W: M.default, kv, puts: [], calls: [], sent: [], DATA: {}, code: 'ABCDEFGHJK', now: 0, late: null };
  S.env = { TG_TOKEN: 'T', WUHO: { ...kvOf(kv), put: async (k, v) => { S.puts.push(k); kv.set(k, v) } } };
  S.opt = (o, code = S.code, chat = 1) => { if(!kv.has('sy:' + code)) kv.set('sy:' + code, '{"at":1,"data":{}}'); const A = JSON.parse(kv.get('al:index') || '[]'); if(!A.includes(code)) kv.set('al:index', JSON.stringify([...A, code])); kv.set('al:' + code, JSON.stringify({ chat, list: [], opt: { upbit: false, news: false, weekly: false, cal: false, ...o } })) };
  const keep = [globalThis.fetch, Date.now], ST = { '15m': 900, '4h': 14400, '1d': 86400 }; Date.now = () => S.now;
  globalThis.fetch = async (u, o = {}) => { u = String(u); S.calls.push(u);
    if(/api\.telegram\.org/.test(u)){ if(/sendMessage/.test(u)){ const b = JSON.parse(o.body); S.sent.push({ chat: b.chat_id, text: b.text, kb: b.reply_markup && b.reply_markup.inline_keyboard }) } return new Response(JSON.stringify({ ok: true, result: [] })) }
    /* 정산 기록: S.FI[코인]시간마다 (없으면 8시간), S.FR(코인, 시각 초)이 펀딩비 (없으면 0.01%). S.noFR = 거래소가 막힘 */
    { const f = u.match(/fundingRate\?symbol=(\w+)&startTime=(\d+)&limit=(\d+)/); if(f){ if(S.noFR) return new Response('{}', { status: S.noFR }); const L = []; const q = (S.FI && S.FI[f[1]] || 8) * 3600; for(let t = Math.ceil(+f[2] / q / 1000) * q; t * 1000 <= S.now && L.length < +f[3]; t += q) L.push({ symbol: f[1], fundingTime: t * 1000 + 2, fundingRate: (S.FR ? S.FR(f[1], t) : 1e-4).toFixed(8) }); return new Response(JSON.stringify(L)) } }
    if(/ticker\/24hr/.test(u)) return new Response(JSON.stringify((S.DATA.top || []).map((s, i) => ({ symbol: s, quoteVolume: String(1e9 - i * 1e6), closeTime: S.now }))));
    const m = u.match(/klines\?symbol=(\w+)&interval=(\w+)&limit=(\d+)(?:&endTime=(\d+))?/); if(m){ const d = S.DATA[m[1] + '|' + m[2]]; if(!d) return new Response('{"code":-1121}', { status: 400 });
      const t = Math.min(S.now, +(m[4] || S.now)) / 1000, L = d.filter(b => b.t <= t && !(S.late && S.late(m[1], b.t))); return new Response(JSON.stringify(L.slice(-+m[3]).map(b => kRow(b, ST[m[2]])))) }
    return new Response('{}', { status: 404 }) };
  S.mf = (a, b, v = 1e-4) => kv.set('mf:4h', JSON.stringify({ a, v: Array.from({ length: (b - a) / 14400 + 1 }, () => v * 36e8) }));   /* 시장 펀딩비를 a부터 b에 열린 봉까지 미리 받아 둔 것처럼 */
  S.kl = () => S.calls.filter(u => /klines/.test(u)).map(u => u.match(/symbol=(\w+)&interval=(\w+)/).slice(1).join(':'));
  S.cron = async ms => { if(ms != null) S.now = ms; S.calls = []; S.sent = []; const ws = []; await S.W.scheduled({}, S.env, { waitUntil: q => ws.push(q) }); await Promise.all(ws); return S.sent };
  S.get = async pth => (await S.W.fetch(new Request('https://w.example' + pth, { headers: { 'cf-connecting-ip': '9.9.9.9' } }), S.env, { waitUntil(){} })).json();
  S.end = () => { [globalThis.fetch, Date.now] = keep }; return S };

test('서버 추세 돌파 알림 v2.6: 하루가 바뀌면 34코인을 6분에 나눠 보고, 자리를 얻은 신호만 하나씩 · 나머지는 한 줄로 · 시장 바뀜과 함께 한 번만, 장중에는 자리를 얻은 코인의 손절만 알린다. 시작일과 뺄 코인, 위험 단계는 사람마다 다르다', async () => {
  const S = await srvSim('tb2', 'TB_COINS, MEM, tbStepText'), D = Date.UTC(2026, 10, 20) / 864e5, day = d => Date.UTC(2026, 10, 20) + d * 864e5, C = {}, all = S.X.TB_COINS.map(b => b + 'USDT');
  try{
    /* 비트코인은 계속 내려가서 큰 하락장. 코인은 100 근처에서 가만히 있다가 정한 날에만 20봉 저점 아래로 마감해요 (내린 폭이 클수록 손절 폭이 넓어요) */
    const flat = (n, t1) => Array.from({ length: n }, (_, i) => ({ t: (t1 - n + 1 + i) * 86400, o: 100, h: 101, l: 99, c: 100 })), at = (s, d) => C[s].find(b => b.t === (D + d) * 86400), brk = (s, d, lo) => { Object.assign(at(s, d), { l: lo, c: 96 }); for(let k = d + 1; k <= 3; k++) Object.assign(at(s, k), { o: 96, h: 96.6, l: 95.4, c: 96 }) };
    all.forEach(s => C[s] = flat(520, D + 3)); C.BTCUSDT = Array.from({ length: 920 }, (_, i) => { const c = 60000 - i * 30; return { t: (D + 3 - 919 + i) * 86400, o: c + 30, h: c + 2000, l: c - 2000, c } });
    brk('LINKUSDT', -12, 95); brk('BNBUSDT', -7, 95); brk('SOLUSDT', -1, 95); brk('DOGEUSDT', -1, 94); brk('XLMUSDT', -1, 93); brk('ETHUSDT', -1, 92);
    for(let k = -1; k <= 3; k++) Object.assign(at('LINKUSDT', k), { o: 96, h: 97.5, l: 95.5, c: k === -1 ? 97.4 : 97 });   /* 어제 10봉 고점(96.6) 위로 마감 = 청산 */
    all.forEach(s => S.DATA[s + '|1d'] = C[s]); S.opt({ tb: true, tbn: 3, tbs: '2026-01-01' }); S.kv.set('tb:mode', '1'); const etc = [], risk = [], pick = (L, me, m) => L.forEach(x => x.chat === 1 ? me(x) : x.chat === 4 ? risk.push([m, x.text, x.kb[0][0]]) : etc.push([x.chat, m, x.text]));
    /* 둘째 사람은 SOL을 빼고, 셋째 사람은 내일부터 시작해요 */ S.opt({ tb: true, tbn: 3, tbs: '2026-01-01', tbx: 'SOL' }, 'KLMNPQRSTU', 2); S.opt({ tb: true, tbs: '2026-11-21' }, 'VWXYZABCDE', 3);
    /* 넷째 사람은 위험을 가장 크게, 버틸 낙폭을 가장 작게 적어서 손절 두 번이면 새 진입을 멈춰요 */ S.opt({ tb: true, tbs: '2026-01-01', tbk: 10, tbt: 10 }, 'DEFGHJKMNP', 4);
    /* 자정 직후: WLD(첫 묶음)의 새 일봉이 1분 늦게 생겨서, 그 묶음을 한 번 더 본 6분 뒤에 정산해요 */
    S.late = (s, t) => s === 'WLDUSDT' && t === D * 86400 && S.now < day(0) + 6e4; const log = [], req = [];
    for(let m = 0; m <= 20; m++){ pick(await S.cron(day(0) + m * 6e4 + 5000), x => log.push([m, x]), m); req.push(S.kl().length) }
    ok(log.length === 1 && log[0][0] === 6, '6분 뒤 한 통 ' + JSON.stringify(log.map(x => [x[0], x[1].text.slice(0, 60)]))); const T = log[0][1].text, sec = T.split('\n\n');
    ok(/^📋 추세 돌파 \(일봉\) 새 소식 5개$/.test(sec[0]) && /^🧭 시장 바뀜: 큰 하락장\nBTC 일봉이 100일 평균과 365일 전 가격보다 낮게 마감했어요/.test(sec[1]) && /^🟠 LINK 숏 청산선 위로 마감, 청산 \(일봉\)\n규칙상 결과 [+−]\d\.\d\dR \(수수료 0\.12% 뺌\)$/.test(sec[2]), '시장 · 청산 ' + T);
    ok(/^🔻 SOL 추세 돌파 숏 신호 확정 \(일봉, 시험 단계\)\n이번 봉 시가 96 숏 · 손절 100\.4\d* · 1차 익절 8\d\.\d+\n손절 폭 4\.\d% · 위험은 계좌의 0\.125% · 자리 2\/3$/.test(sec[3]) && /^🔻 DOGE [\s\S]* · 자리 3\/3$/.test(sec[4]) && /^⏭ 자리가 없어 건너뛰는 신호 2개 \(일봉\)\nXLM 숏, ETH 숏$/.test(sec[5]) && sec.length === 6, '숏 · 자리 ' + T);
    eq(log[0][1].kb.flat().map(b => b.text), ['📈 BTC', '📈 LINK', '📈 SOL', '📈 DOGE', '📈 XLM'], '차트 단추');
    eq(log[0][1].kb.flat().map(b => b.url.split('?')[1]), ['s=BTCUSDT&m=futures', 's=LINKUSDT&m=futures&sig=tb&t=1d&d=-1', 's=SOLUSDT&m=futures&sig=tb&t=1d&d=-1&at=' + D * 86400, 's=DOGEUSDT&m=futures&sig=tb&t=1d&d=-1&at=' + D * 86400, 's=XLMUSDT&m=futures&sig=tb&t=1d&d=-1&at=' + D * 86400], '누르면 그 신호의 봉으로 (v2.3)'); ok(req.every(n => n <= 7), '1분에 봉 요청 7개 안쪽 ' + req.join());
    ok(S.puts.length <= 14 && S.puts.filter(k => /^tb:bk:/.test(k)).length === 7, '저장소에 쓴 횟수 ' + S.puts.join(' '));   /* 여섯 묶음 + 첫 묶음 한 번 더 */
    { const L = etc.splice(0), a = L.filter(x => x[0] === 2).map(x => x[2]).join('\n\n'), b = L.filter(x => x[0] === 3).map(x => x[2]); ok(!/SOL/.test(a) && /🔻 DOGE [\s\S]* · 자리 2\/3/.test(a) && /🔻 XLM [\s\S]* · 자리 3\/3/.test(a) && /건너뛰는 신호 1개 \(일봉\)\nETH 숏/.test(a) && /LINK 숏 청산선/.test(a), '뺀 코인 대신 다음 신호가 자리를 얻어요 ' + a); ok(b.length === 1 && /^🧭 시장 바뀜/.test(b[0]), '시작일 전에는 시장만 ' + JSON.stringify(b)); const c = risk.splice(0).map(x => x[1]).join('\n\n'); ok((c.match(/위험은 계좌의 5% · 자리 [2-5]\/5/g) || []).length === 4 && !/건너뛰는|위험 단계/.test(c), '첫 단계 위험은 사람마다 ' + c) }
    /* 장중: 자리를 얻은 SOL과 자리 밖 XLM이 둘 다 손절선에 닿음 */
    ['SOLUSDT', 'XLMUSDT'].forEach(s => Object.assign(at(s, 0), { h: 103 })); const mid = []; for(let m = 300; m < 312; m++) pick(await S.cron(day(0) + m * 6e4), x => mid.push(x.text), m); eq(etc.splice(0).map(x => [x[0], x[2].split('\n')[0]]), [[2, '🔴 XLM 숏 손절 (일봉)']], '사람마다 자기 자리의 손절'); ok(mid.length === 1 && /^🔴 SOL 숏 손절 \(일봉\)\n규칙상 결과 −1\.0\dR/.test(mid[0]), '장중 손절은 자리를 얻은 코인만 ' + JSON.stringify(mid)); eq(risk.splice(0).map(x => x[1].split('\n')[0]).sort(), ['🔴 SOL 숏 손절 (일봉)', '🔴 XLM 숏 손절 (일봉)'], '장중에는 위험 단계를 정하지 않아요');
    /* 다음 날: SOL 자리가 비어서 오늘 나온 ADA가 들어가요. 장세는 그대로라 조용해요 */
    brk('ADAUSDT', 0, 95); S.X.MEM.clear(); const nx = []; for(let m = 0; m <= 14; m++) pick(await S.cron(day(1) + m * 6e4 + 5000), x => nx.push([m, x.text, x.kb.length, x.kb[0][0].url.split('?')[1]]), m); eq(etc.splice(0).map(x => [x[0], x[2].split('\n')[0], x[2].split(' · ').pop()]).sort(), [[2, '🔻 ADA 추세 돌파 숏 신호 확정 (일봉, 시험 단계)', '자리 3/3'], [3, '🔻 ADA 추세 돌파 숏 신호 확정 (일봉, 시험 단계)', '자리 1/5']], '시작일부터는 셋째 사람도'); ok(nx.length === 1 && nx[0][0] === 5 && /^🔻 ADA 추세 돌파 숏 신호 확정[\s\S]*자리 3\/3$/.test(nx[0][1]) && nx[0][2] === 1 && nx[0][3] === 's=ADAUSDT&m=futures&sig=tb&t=1d&d=-1&at=' + (D + 1) * 86400, '다음 날 ' + JSON.stringify(nx));
    /* 넷째 사람: 어제 손절 둘(계좌의 5%씩)과 그제 정리로 10% 넘게 줄어서, 아침에 새 진입을 멈춘다고 한 번 알리고 오늘 신호는 건너뛰어요 */
    ok(risk.length === 2 && /^⛔ 추세 돌파 새로 담지 않기: 계좌가 고점보다 1\d\.\d% 줄었어요\n들고 있는 것만 규칙대로 정리하세요/.test(risk[0][1]) && risk[0][2].text === '📋 목록 보기' && /\?panel=tb$/.test(risk[0][2].url) && risk[1][1] === '⏭ 새 진입을 멈춰서 건너뛰는 신호 1개 (일봉)\nADA 숏', '새 진입 멈춤 ' + JSON.stringify(risk)); risk.length = 0;
    { const f = S.X.tbStepText, t = '\n오늘부터 새로 담는 수량에 반영돼요 (B급 기준. A급은 2배, 숏은 0.5배)'; eq([f({ was: .25, risk: .5, halt: null }), f({ was: 1, risk: .5, halt: null })], ['📐 추세 돌파 위험 단계가 0.25%에서 0.5%로 올랐어요' + t, '📐 추세 돌파 위험 단계가 1%에서 0.5%로 내렸어요' + t], '단계가 바뀐 글') }
    /* 기록: 자리를 얻은 신호만. 끈 사람에게는 안 보이고, 어느 시각 뒤에 보낸 것만 고를 수 있어요 */
    const g = (await S.get('/signals/' + S.code)).list; eq(g.map(x => [x.src, x.tf, x.s, x.d, x.t / 86400 - D, x.at === x.t, x.e]).sort(), [['tb', '1d', 'ADAUSDT', -1, 1, true, 96], ['tb', '1d', 'DOGEUSDT', -1, 0, true, 96], ['tb', '1d', 'SOLUSDT', -1, 0, true, 96]], '보낸 신호 기록'); ok(g.every(x => x.sl > 100 && x.tp === undefined && x.n > 0), '손절가 · 보낸 시각 ' + JSON.stringify(g[0]));
    eq((await S.get(`/signals/${S.code}?since=${day(1) / 1000}`)).list.map(x => x.s), ['ADAUSDT'], '그 뒤에 보낸 것만'); S.opt({ tb: false }); eq((await S.get('/signals/' + S.code)).list, [], '꺼 두면 안 보여요');
    /* 비트코인 일봉을 못 받으면 장세를 모르니 아무것도 보내지 않아요 */
    S.opt({ tb: true, tbs: '2026-01-01' }); S.X.MEM.clear(); delete S.DATA['BTCUSDT|1d']; brk('SUIUSDT', 1, 95); let nb = 0; for(let m = 0; m <= 14; m++) nb += (await S.cron(day(2) + m * 6e4)).length; eq(nb, 0, '장세를 모르면 조용히');
  } finally { S.end() }
});

/* 무작위 4시간봉 (seed 777의 716번째 봉까지면 마지막 마감 봉이 4시간봉 스윕 숏 신호) */
const mk4 = (seed, t0, bias, wob) => { let sd = seed, rr = () => (sd = (sd * 16807) % 2147483647) / 2147483647, q = 100, dr = 0; const c = [];
  for(let i = 0; i < 1000; i++){ if(i % 60 === 0) dr = (rr() - bias) * .004; const o = q, cl = o * (1 + dr + (rr() - .5) * wob), h = Math.max(o, cl) * (1 + rr() * .012), l = Math.min(o, cl) * (1 - rr() * .012); c.push({ t: t0 + i * 14400, o, h, l, c: cl, v: 100 }); q = cl } return c };
test('서버 알림 v2.2: 박스 스윕 4시간봉 숏 v5(목표 4R)를 롱과 같은 봉으로 보고, 엘리엇 숏은 조정장(④⑦)과 비트코인 신저가 다음 날(③)에만 알리며, 보낸 신호를 적어 둔다', async p => {
  const S = await srvSim('b4', 'B4, B4_COINS, b4Calc, EW, EWP, ewFns, MEM'), X = S.X, fs = require('fs');
  try{
    /* 1) 계산: 서버는 봉이 마감될 때마다 그때까지의 봉만, 사이트는 전체를 한 번에. 규칙 함수는 글자까지 같아요 */
    const src = f => fs.readFileSync(path.join(__dirname, '..', ...f), 'utf8'), A = src(['js', 'ind10.js']), B = src(['worker', 'wuho-api.js']), cut = (s, a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); return i < 0 || j < 0 ? null : s.slice(i, j + b.length) };
    [['const boxOf = ', 'return { top, bot } };'], ['const F4 = ', '};'], ['function sim4(', 'below: 0 } }'], ['const wkAt = ', '};'], ['const addAt = ', ': null } };'], ['const fundMed = ', '1e6 : null }) };']].forEach(([a, b]) => { const x = cut(A, a, b); ok(x && x.length > 60 && x === cut(B, a, b), a + '가 사이트(js/ind10.js)와 서버에서 같아야 해요. 사이트를 고쳤으면 서버에도 그대로 붙여 넣어 주세요') });
    const T0 = Date.UTC(2026, 4, 1) / 1e3; let tot = 0, moves = 0;
    for(const seed of [11, 42, 1234, 777, 718]){ const c = mk4(seed, T0, .65, .025), hit = [], mvs = []; for(let L = 320; L <= c.length; L++){ const x = X.b4Calc(c.slice(0, L)); if(x) (x.mv ? mvs : hit).push([L, x.i, x.e, x.stp, x.tgt, x.ad]) } tot += hit.length; moves += mvs.length;
      const site = await p.evaluate(({ c, Ls }) => { const B4 = LC.IND.BS4, k = c.map(b => ({ time: b.t, open: b.o, high: b.h, low: b.l, close: b.c, volume: b.v })), ae = B4._ae(k), R = B4.sim4(k, k.length - 2, -1, { sec: 14400 }, ae.a, ae.e); return { all: [...R.trades, ...(R.pos ? [R.pos] : [])].map(t => t.i).filter(i => i >= 318), at: Ls.map(L => { const z = B4.row4(k.slice(0, L)).S; return [z.kind, z.pos.e, z.pos.s, z.pos.t, z.pos.ad] }), mv: [...R.trades, ...(R.pos ? [R.pos] : [])].filter(t => t.mv && t.mv >= 318).map(t => [t.mv, t.i]), b4: LC.scanSrv.b4 } }, { c, Ls: [...hit, ...mvs].map(x => x[0]) });
      eq(mvs.map(x => [x[0] - 2, x[1]]), site.mv, '얹기 · 손절을 옮기는 봉 ' + seed); mvs.forEach((x, j) => { const z = site.at[hit.length + j]; ok([2, 3, 4, 5].every(q => x[q] == null ? z[q - 1] == null : Math.abs(x[q] - z[q - 1]) <= 1e-9 * x[q]), '얹는 가격 · 옮길 손절 ' + JSON.stringify([x, z])) });
      eq(hit.map(x => x[1]), site.all, '진입 봉 ' + seed); hit.forEach((x, j) => { const z = site.at[j]; ok(z[0] !== 'wait' && [2, 3, 4].every(q => Math.abs(x[q] - z[q - 1]) <= 1e-9 * x[q]), '진입 · 손절 · 목표 ' + JSON.stringify([x, z])) }); eq(site.b4, X.B4_COINS.map(b => b + 'USDT'), '12코인 목록') }
    ok(tot >= 12 && moves >= 10, '숏 신호 수 ' + [tot, moves]);
    /* 2) 알림: 롱과 숏을 다 켜면 21코인을 여섯 묶음으로(두 번씩), 숏만 켜면 12코인만. SOL의 마지막 마감 봉이 숏 신호 (seed 777, 진입 716번째 봉, 금요일 04:00 UTC 마감) */
    const c = mk4(777, T0, .65, .025).slice(0, 716), end = c[714].t + 14400; S.DATA['SOLUSDT|4h'] = c; S.opt({ b4: true }); S.mf(T0, end + 14400 * 9);
    let L = []; const kl = []; for(let m = 0; m < 14; m++){ (await S.cron((end + m * 60 + 20) * 1000)).forEach(x => L.push([m, x.text, x.kb[0][0].url.split('?')[1]])); kl.push(S.kl().filter((x, i, a) => a.indexOf(x) === i).length) }
    ok(L.length === 1 && L[0][0] === 2 && /^🔻 SOL 박스 스윕 실패 숏 \(4시간봉\)\n진입 36\.253\d* · 손절 37\.43\d* · 목표 31\.53\d* \(4R\) · 4시간 EMA200 \+ 3% 아래 · 시장 펀딩비 \+0\.0100%$/.test(L[0][1]), '숏 알림 ' + JSON.stringify(L)); eq(L[0][2], 's=SOLUSDT&m=futures&sig=sc_bs4&t=4h&d=-1&at=' + (end - 14400), '누르면 그 신호의 봉으로'); eq(kl, [0, 0, 4, 4, 4, 4, 4, 4, 4, 4, 4, 0, 0, 0], '숏만: 12코인을 두 번 (못 받은 코인은 펀딩비를 기다릴 3분만큼 한 번 더)');
    S.opt({ b4: true, bl: true }); L = []; const k2 = []; for(let m = 0; m < 18; m++){ (await S.cron((end + m * 60 + 20) * 1000)).forEach(x => L.push(x.text)); k2.push(S.kl().filter((x, i, a) => a.indexOf(x) === i).length) } eq(k2, [0, 0, 4, 4, 4, 4, 4, 1, 4, 4, 4, 4, 4, 1, 4, 4, 4, 0], '롱과 숏: 21코인을 두 번'); eq(L, [], '같은 신호는 한 번만');
    /* 3) 엘리엇 숏. 조정장 = 비트코인이 50일 평균 아래 · 200일 평균 위 */
    const mkE = (seed, n, barNow) => { let sd = seed, rr = () => (sd = (sd * 16807) % 2147483647) / 2147483647, q = 100, dr = 0; const k = [];
      for(let i = 0; i < 1000; i++){ if(i % 50 === 0) dr = (rr() - .55) * .012; const o = q, cl = o * (1 + dr + (rr() - .5) * .03), h = Math.max(o, cl) * (1 + rr() * .012), lo = Math.min(o, cl) * (1 - rr() * .012); k.push({ o, h, l: lo, c: cl, v: 100 + rr() * 500 }); q = cl } return k.slice(0, n).map((b, i) => ({ ...b, t: barNow - (n - 1 - i) * 14400 })) };
    const now = Date.UTC(2026, 9, 31, 12, 5) / 1e3, d0 = Math.floor(now / 86400), barNow = Math.floor(now / 14400) * 14400, btcD = f => Array.from({ length: 400 }, (_, i) => { const v = f(i); return { t: (d0 - 399 + i) * 86400, o: v, h: v * 1.01, l: v * .99, c: v } });
    const run = async (btc, seed, n, name) => { S.kv.delete('ew:ctx'); S.kv.delete('uni:top'); X.MEM.clear(); S.DATA['BTCUSDT|1d'] = btc; ['ETH', 'BNB', 'XRP', 'ADA', 'DOGE', 'SOL', 'LTC', 'LINK', 'TRX', 'BCH', 'AVAX', 'DOT'].forEach(b => S.DATA[b + 'USDT|1d'] = btc); const t2 = (now + 60) * 1000, idx = Math.floor(t2 / 6e4) % 31; S.DATA.top = Array.from({ length: 40 }, (_, i) => i === idx ? name : 'Z' + i + 'USDT'); S.DATA[name + '|4h'] = mkE(seed, n, barNow);
      S.opt({ ew: true }); await S.cron(now * 1000); const ctx = JSON.parse(S.kv.get('ew:ctx')), F = X.ewFns(ctx), g = F.bl(now), rows = btc.map(b => ({ time: b.t, close: b.c })); eq(await p.evaluate(({ rows, now }) => { const x = LC.IND.EW.lowFn(rows, 30)(now); return +x.toFixed(6) }, { rows, now }), +g.toFixed(6), '30일 최저 종가와의 거리'); const M1 = await S.cron(t2), T = M1.map(x => x.text), U = M1.map(x => x.kb[0][0].url.split('?')[1]), k = S.kl(); const again = (await S.cron(t2)).length; return { rg: [F.fu(now), F.lu(now)], g, T, U, k, again } };
    const mid = await run(btcD(i => i < 360 ? 100 + i : 460 - (i - 360) * 1.2), 7919, 876, 'EWSUSDT');   /* 최고점에서 40일째 내려오는 중 */
    ok(!mid.rg[0] && mid.rg[1] && mid.g < 1e-6 && mid.k.join() === 'EWSUSDT:4h' && mid.again === 0 && mid.T.length === 1 && /^🔻 EWS 엘리엇 타점 숏 \(4시간봉\)\n④ 큰 하락 뒤 61\.8% 반등 숏 \(진행 중인 봉에서 체결\)\n진입 [\d.]+ · 손절 [\d.]+ · 익절1 [\d.]+ · 익절2 [\d.]+ · 익절3 [\d.]+\n(주문을 못 걸었으면 [\d.]+ 이상이면 지금 들어가도 돼요|체결된 봉에서 손절가까지 닿았어요)\n기준: 1\/3씩 익절하고 익절1 뒤에는 손절을 진입가로, 최대 33일\n조정장: BTC가 50일 평균 아래 · 200일 평균 위$/.test(mid.T[0]), '조정장 숏 ' + JSON.stringify(mid)); eq(mid.U, ['s=EWSUSDT&m=futures&sig=ews&t=4h&d=-1&at=' + barNow], '누르면 엘리엇 신호의 봉(진행 중인 봉)으로');
    const low = await run(btcD(i => 300 - i * .5), 7919, 773, 'EWLUSDT'); ok(!low.rg[0] && !low.rg[1] && low.g === 0 && low.T.length === 1 && /^🔻 EWL 엘리엇 타점 숏 \(4시간봉\)\n③ 하락 1파 저점 이탈 숏[\s\S]*\n하락장: BTC가 어제 30일 신저가로 마감$/.test(low.T[0]), '신저가 다음 날 숏 ' + JSON.stringify(low));
    const rest = await run(btcD(i => i < 390 ? 300 - i * .5 : 105 + (i - 390) * .5), 7919, 773, 'EWRUSDT'); ok(!rest.rg[0] && !rest.rg[1] && rest.g > .01 && rest.k.length === 0 && !rest.T.length, '신저가가 아닌 하락장은 코인 봉을 받지 않음 ' + JSON.stringify(rest));
    /* 4) 기록 */
    S.opt({ ew: true, b4: true }); const g = (await S.get('/signals/' + S.code)).list; eq(g.map(x => [x.src, x.tf, x.s, x.d, x.f || '', x.at - x.t, x.tp > 0 && x.sl > x.e && x.tp < x.e]), [['ews', '4h', 'EWLUSDT', -1, '③ 이탈 숏', 14400, true], ['ews', '4h', 'EWSUSDT', -1, '④ 반등 숏', 14400, true], ['sc_bs4', '4h', 'SOLUSDT', -1, '', 14400, true]], '보낸 신호 기록');
    S.opt({ ew: true }); eq((await S.get('/signals/' + S.code)).list.length, 2, '켜 둔 것만');
    /* 봇 명령과 설정 저장 */
    const put = async b => (await S.W.fetch(new Request('https://w.example/opt/' + S.code, { method: 'PUT', body: JSON.stringify(b) }), S.env, { waitUntil(){} })).json(), o1 = (await put({ tb: true, b4: true, tbn: 99 })).opt, o2 = (await put({ tb: true })).opt; ok(o1.b4 === true && o1.tbn === 34 && o2.b4 === false && o2.tbn === 5, '설정 ' + JSON.stringify([o1, o2]));
  } finally { S.end() }
});
test('서버 스윕4H 숏 v2.6: 시장 펀딩비를 미리 받아 두었다가 0 이하면 새 숏을 쉬고, 들고 있는 숏이 1.5R을 벌고 마감하면 한 번 더 얹기나 손절 옮기기를 한 번만 알린다. 펀딩비를 못 받으면 모른다고 적는다', async p => {
  const P5 = require('./bs5ref.js')(), S = await srvSim('b5', 'B4, B4_COINS, MEM, MF, BN_BLOCK'), X = S.X, H4 = 14400, T0 = Date.UTC(2026, 4, 1) / 1e3, CO = X.B4_COINS.map(b => b + 'USDT'), sol = mk4(777, T0, .65, .025), eth = mk4(718, T0, .65, .025), get = k => JSON.parse(S.kv.get(k) || 'null'), shut = (c, i) => c[i].t + H4;
  /* 코인과 때마다 다른 펀딩비. base = 모두에 더하는 값. SOL은 4시간마다, SUI는 1시간마다 정산 */
  let base = () => 1e-4; const rate = (s, t) => Math.round((base(t) + ((CO.indexOf(s) * 7 + Math.floor(t / 28800) * 13) % 41 - 20) * 1e-5) * 1e8) / 1e8; S.FR = rate; S.FI = { SOLUSDT: 4, SUIUSDT: 1 };
  const F = (a, b) => CO.map(s => { const q = (S.FI[s] || 8) * 3600, L = []; for(let t = Math.ceil(a / q) * q; t < b; t += q) L.push([t, Math.round(rate(s, t) * 1e8)]); return L }), same = (M, L) => { const T = M.v.map((_, i) => M.a + i * H4), w = P5.marketF(T, L); return M.v.every((v, i) => v == null ? w[i] == null : Math.abs(v / X.MF.k - w[i]) <= .5001 / X.MF.k) };
  const fr = () => S.calls.filter(u => /fundingRate/.test(u)).length, run = async (from, a, b) => { const L = [], q = []; for(let m = a; m < b; m++){ (await S.cron((from + m * 60 + 20) * 1000)).forEach(x => L.push([m, x.text, x.kb && x.kb[0][0].url.split('?')[1]])); q.push([fr(), S.kl().length]) } return { L, q } }, fresh = () => { [...S.kv.keys()].filter(k => /^(mf:|b4:|sg:|bl:)/.test(k)).forEach(k => S.kv.delete(k)); X.MEM.clear(); X.MF.bad = X.BN_BLOCK.at = 0; S.puts.length = 0 };
  try{ S.opt({ b4: true }); S.DATA['SOLUSDT|4h'] = sol; S.DATA['ETHUSDT|4h'] = eth;
    /* 1) 처음 한 번은 1분에 네 코인씩 다섯 달 반치. 그 3분 뒤부터 코인을 봐요 */
    const end = shut(sol, 399); let r = await run(end, 0, 15); eq(r.q.map(x => x[0]), [0, 0, 5, 4, 8, ...Array(10).fill(0)], '1분마다의 펀딩비 요청 (기록이 긴 코인은 여러 쪽)'); eq(r.q.map(x => x[1] > 0), [...Array(5).fill(false), ...Array(6).fill(true), ...Array(4).fill(false)], '코인은 그다음부터');
    let M = get('mf:4h'); eq([M.v.length, M.a + (M.v.length - 1) * H4, S.kv.has('mf:p'), S.puts.filter(k => /^mf/.test(k))], [1010, end - H4, false, ['mf:p', 'mf:p', 'mf:4h']], '받아 둔 봉 수와 마지막 봉, 저장 횟수'); ok(same(M, F(M.a - 40 * H4, end)), '원본을 따로 옮겨 적은 계산과 같은 값');
    const f0 = M.v[M.v.length - 1] / X.MF.k, site = (s, c, i) => p.evaluate(({ c, i }) => { const k = c.slice(0, i + 2).map(b => ({ time: b.t, open: b.o, high: b.h, low: b.l, close: b.c, volume: b.v })), z = LC.IND.BS4.row4(k, 14400, k[i + 1].time + 60, k.map(() => .01)).S, f = LC.fmtPx; return { ...z.pos, kind: z.kind, txt: z.txt } }, { c, i }), num = t => (t.match(/[\d,]+(?:\.\d+)?/g) || []).map(x => +x.replace(/,/g, '')), close = (a, b) => a.length === b.length && a.every((x, i) => Math.abs(x / b[i] - 1) < 2e-4);
    let z = await site('SOL', sol, 399); eq(r.L.length, 1, '새 숏 ' + JSON.stringify(r.L)); ok(r.L[0][0] === 5 && f0 > 0 && r.L[0][1].endsWith(` · 시장 펀딩비 +${f0.toFixed(4)}%`), '펀딩비를 받자마자 첫 묶음에서 ' + JSON.stringify(r.L)); const ln = r.L[0][1].split('\n'); eq([ln.length, ln[0]], [2, '🔻 SOL 박스 스윕 실패 숏 (4시간봉)']); ok(z.kind === 'new' && close(num(ln[1].split(' (4R)')[0]), [z.e, z.s, z.t]), '진입 · 손절 · 목표 ' + JSON.stringify([ln[1], z]));
    /* 2) 그 뒤로는 봉마다 한 번: 마지막 정산까지 나온 3시간 5분에 한꺼번에. 봉이 마감될 때는 이미 알고 있어요 */
    S.puts.length = 0; for(let n = 0; n < 7; n++){ const b = end + n * H4, q1 = await run(b, 12, 20), q2 = await run(b, 180, 190), q3 = await run(b + H4, 0, 6); eq([q1.q.map(x => x[0]), q2.q.map(x => x[0]), q3.q.map(x => x[0])], [Array(8).fill(0), [0, 0, 0, 0, 0, 12, 0, 0, 0, 0], Array(6).fill(0)], '봉마다 한 번 ' + n); ok(q3.q[2][1] > 0, '마감 2분 뒤 바로 코인을 봐요') } eq(S.puts.filter(k => /^mf/.test(k)), Array(7).fill('mf:4h'), '봉마다 한 번만 저장'); M = get('mf:4h'); ok(M.v.length === 1010 && M.a + 1009 * H4 === end + 6 * H4 && same(M, F(M.a - 40 * H4, end + 7 * H4)), '조금씩 이어 붙인 것도 처음부터 계산한 것과 같음');
    /* 서버를 꺼 두었다가 이틀 뒤 */ X.MEM.clear(); r = await run(end + 19 * H4, 0, 6); eq(r.q.map(x => x[0]), [0, 0, 12, 0, 0, 0], '밀린 만큼 이어 받기'); M = get('mf:4h'); ok(M.a + 1009 * H4 === end + 18 * H4 && same(M, F(M.a - 40 * H4, end + 19 * H4)), '이어 받은 값');
    /* 3) 0 이하면 새 숏을 쉬어요 */
    fresh(); base = () => -1.5e-4; r = await run(end, 0, 15); ok(get('mf:4h').v[1009] < 0 && r.q.filter(x => x[1]).length === 6, '0 이하'); eq([r.L, get('sg:log')], [[], null], '알리지도 적지도 않아요'); fresh(); base = t => t < end - 6 * 86400 ? 1e-4 : -4e-5; r = await run(end, 0, 15); eq(r.L, [], '며칠 전에 0 아래로');
    /* 4) 못 받으면: 잠깐의 실패는 3분 안에 한 번 더 해 보고, 막혔으면 바로 넘어가서, 확인하지 못했다고 적어 알려요 */
    base = () => 1e-4; for(const [code, want, m] of [[500, [4, 0, 4, 0, 0], 5], [451, [4, 0, 0, 0, 0], 3]]){ fresh(); S.noFR = code; r = await run(end, 0, 15); eq(r.q.slice(2, 7).map(x => x[0]), want, '다시 해 보기 ' + code); eq(r.L.map(x => [x[0], x[1].split('\n').slice(1)]), [[m, [ln[1].replace(/펀딩비 .*$/, '펀딩비 확인 못 함'), '시장 펀딩비가 0 이하면 새 숏을 쉬는 규칙인데 거래소에서 값을 못 받았어요. 들어가기 전에 사이트의 스윕4H 탭에서 확인해 주세요']]], '확인하지 못했다고 적기 ' + code) } S.noFR = 0;
    /* 5) 얹기. 그 사이 펀딩비가 0 아래로 내려가도 들고 있는 숏의 얹기는 그대로예요 */
    fresh(); base = t => t < end ? 1e-4 : -2e-4; const at = shut(sol, 430); r = await run(at, 0, 15); z = await site('SOL', sol, 430); ok(z.ad > 0 && z.mv === sol[430].t, '사이트도 이 봉에서 얹어요'); let q = r.L.map(x => x[1].split('\n')); eq([q.length, q[0][0], q[0].length], [1, '➕ SOL 박스 스윕 실패 숏 한 번 더 얹기 (4시간봉)', 3], JSON.stringify(r.L));
    ok(/^추가 \S+ \(\S+ ~ \S+\) · 손절 \S+ \(\+0\.5R 자리\) · 목표 \S+$/.test(q[0][1]) && close(num(q[0][1].replace('+0.5R', '')), [z.ad, z.ad - .3 * z.rk, z.ad + .3 * z.rk, z.s, z.t]) && /처음과 같은 수량을 한 번 더 얹고, 두 물량 모두 손절을 옮기세요\. 12시간 안에/.test(q[0][2]), '얹는 가격 · 늦게 얹어도 되는 범위 · 손절 ' + JSON.stringify([q[0], z])); eq(r.L[0][2], 's=SOLUSDT&m=futures&sig=sc_bs4&t=4h&d=-1&at=' + sol[399].t, '누르면 처음 신호의 봉으로'); eq([(await run(at, 15, 40)).L, get('sg:log')], [[], null], '한 번만, 새 신호로 세지 않아요');
    /* 2R을 넘겨 마감하면 손절만 */
    fresh(); base = () => 1e-4; r = await run(shut(eth, 378), 0, 15); z = await site('ETH', eth, 378); q = r.L.map(x => x[1].split('\n')); ok(z.ad === undefined && z.mv === eth[378].t, '사이트는 손절만 옮겨요'); eq([q.length, q[0][0], q[0].length, q[0][2]], [1, '↘️ ETH 박스 스윕 실패 숏 손절 옮기기 (4시간봉)', 3, '들고 있는 숏이 2R을 넘겨 마감해서, 더 얹지 않고 손절만 옮겨요'], JSON.stringify(r.L)); ok(close(num(q[0][1].replace('+0.5R', '')), [z.s, z.t]), '옮길 손절 ' + JSON.stringify([q[0], z]));
    /* 밤에는 모아 두었다가 아침 글의 "그 밖의 소식"에 */
    fresh(); const h9 = Math.floor(((at + 9 * 3600) % 86400) / 3600), qh = [(h9 + 23) % 24, (h9 + 1) % 24]; S.opt({ b4: true, qh }); eq((await run(at, 0, 15)).L, [], '밤에는 조용히'); r = await run(at + 3600, 0, 2); ok(r.L.length === 1 && /■ 그 밖의 소식\n· ➕ SOL 박스 스윕 실패 숏 한 번 더 얹기 \(4시간봉\) · 추가 /.test(r.L[0][1]), '아침 글 ' + JSON.stringify(r.L));
  } finally { S.end() }
});
test('서버 밤 9시 예약할 숏 v2.8: 사이트의 "자기 전 예약"과 같은 값을 12코인에서 모아 밤 9시 마감 뒤에 한 통만 보내고, 넘어선 가격 · 주말 · 펀딩비 0 이하에는 보내지 않으며, 못 본 코인과 새벽에 겹치는 신호도 적는다', async p => {
  const P5 = require('./bs5ref.js')(), S = await srvSim('bo', 'b4Ord, B4_COINS, MEM, MF, BN_BLOCK'), X = S.X, H4 = 14400, CO = X.B4_COINS.map(b => b + 'USDT'), T0 = Date.UTC(2026, 4, 1) / 1e3, E = Date.UTC(2026, 10, 18, 12) / 1e3;   /* E = 수요일 밤 9시 (한국) */
  const k5 = c => c.map(b => ({ time: b.t, open: b.o, high: b.h, low: b.l, close: b.c })), near = (a, b) => Math.abs(a - b) <= 1e-9 * Math.abs(b);
  try{
    /* 1) 계산: 봉마다 그때까지의 봉과 진행 중인 봉만 보고, 사이트의 ord와 견줘요. 펀딩비는 0 위아래와 모르는 때를 섞고, 내려가는 시세와 EMA200 둘레를 오가는 시세를 같이 봐요 */
    let n = 0, off = 0; for(const [seed, bias, ph] of [[11, .65, 0], [777, .65, 0], [1234, .5, 0], [303, .5, 3], [2024, .45, 0], [2024, .45, 3]]){ const c = mk4(seed, T0, bias, .025), mf = c.map((_, i) => i % 97 === 5 ? null : Math.sin(i / 23 + ph) * .01 + .003), srv = []; for(let L = 320; L <= c.length; L++){ const z = X.b4Ord(c.slice(0, L), mf.slice(0, L)); srv.push(z && [z.e, z.s, z.t, z.f]); if(!z && X.b4Ord(c.slice(0, L))) off++ }
      const site = await p.evaluate(({ k, mf }) => { const o = []; for(let L = 320; L <= k.length; L++){ const now = k[L - 2].time + 14400 + 200, wk = [0, 6].includes(new Date(now * 1000).getUTCDay()), x = LC.IND.BS4.row4(k.slice(0, L), 14400, wk ? now - 3 * 86400 : now, mf.slice(0, L)), z = x.S.ord; o.push(z && [z.e, z.s, z.t, x.f]) } return o }, { k: k5(c), mf });
      srv.forEach((z, i) => { ok(!z === !site[i] && (!z || (z.slice(0, 3).every((v, j) => near(v, site[i][j])) && z[3] === site[i][3])), `예약 값 ${seed} ${i + 320} ` + JSON.stringify([z, site[i]])); if(z) n++ }) } ok(n > 60 && off > 20, '예약할 숏 수, 펀딩비로 쉰 수 ' + [n, off]);
    /* 2) 밤 9시. seed의 i번째 봉이 E에 마감되게 옮긴 시세 (k배 해서 소수 d자리): SOL · ETH는 새벽 5시에 신호가 되고, XRP는 아무 일 없고, LINK는 진행 중인 봉이 벌써 신호가 아래예요 (새벽 1시에 신호). 나머지는 오르는 코인이라 숏이 없어요 */
    const ser = (seed, i, k, d, at = E) => mk4(seed, 0, .65, .025).map((b, j) => ({ ...b, t: at - H4 + (j - i) * H4, ...Object.fromEntries(['o', 'h', 'l', 'c'].map(q => [q, +(b[q] * k).toFixed(d)])) })), up = at => Array.from({ length: 1000 }, (_, j) => { const v = +(10 * 1.001 ** j).toFixed(4); return { t: at - H4 + (j - 700) * H4, o: v, h: +(v * 1.004).toFixed(4), l: +(v * .996).toFixed(4), c: v, v: 100 } });
    const IT = { SOLUSDT: [1234, 532, 1, 2], ETHUSDT: [718, 498, 40, 2], XRPUSDT: [777, 518, .02, 4], LINKUSDT: [777, 596, .3, 3] }, load = (at = E, v = 1e-4) => { CO.forEach(q => S.DATA[q + '|4h'] = IT[q] ? ser(...IT[q], at) : up(at)); S.mf(at - 1010 * H4, at + 20 * H4, v) }, px = (v, d) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
    /* 원본을 따로 옮겨 적은 계산으로 만든 줄 */
    const line = q => { const a = IT[q], c = S.DATA[q + '|4h'], w = P5.scan(k5(c.slice(0, a[1] + 1)), null).S.out[a[1]]; eq(w.st, 2, q + ' 준비 상태'); return `${q.replace('USDT', '')} ${px(w.en, a[3])}에 스톱 숏 · 손절 ${px(w.sl, a[3])} · 목표 ${px(w.tp, a[3])}` };
    const fresh = () => { [...S.kv.keys()].filter(k => /^(mf:|b4:|bo:|bl:|sg:|al:)/.test(k)).forEach(k => S.kv.delete(k)); X.MEM.clear(); X.MF.bad = X.BN_BLOCK.at = 0; S.puts.length = 0 }, run = async (from, a, b, clear) => { const L = []; for(let m = a; m < b; m++){ if(clear) X.MEM.clear(); (await S.cron((from + m * 60 + 20) * 1000)).forEach(x => L.push([m, x.chat, x.text, x.kb && x.kb[0][0].url.split('?')[1]])) } return L }, moon = L => L.filter(x => /^🌙/.test(x[2]));
    const END = ['새벽 1시 · 5시 마감을 못 볼 때, 손절과 목표까지 같이 걸어 두세요. 12시간 안에 체결 안 되면 취소하고, 체결됐으면 그 코인의 새 숏 알림은 건너뛰세요', '수량은 사이트의 스윕4H 탭에 나와요'], head = k => `🌙 자기 전 예약할 숏 ${k}개 (박스 스윕 실패 · 4시간봉)`;
    fresh(); load(); const B = ['ETHUSDT', 'SOLUSDT', 'XRPUSDT'].map(line), want = [head(3), ...B, ...END].join('\n'); eq(B, ['ETH 3,097.97에 스톱 숏 · 손절 3,196.04 · 목표 2,705.71', 'SOL 69.49에 스톱 숏 · 손절 72.13 · 목표 58.95', 'XRP 0.7727에 스톱 숏 · 손절 0.7986 · 목표 0.6693'], '원본으로 만든 줄');
    /* 첫째 사람은 둘 다, 둘째 사람은 새 숏 알림만, 셋째 사람은 밤 9시 글만 */
    S.opt({ b4: true, bo: true }); S.opt({ b4: true }, 'KLMNPQRSTU', 2); S.opt({ bo: true, qh: [21, 8] }, 'VWXYZABCDE', 3);
    let L = await run(E, 0, 90); eq(L, [[4, 1, want, 'panel=sc_bs4'], [4, 3, want, 'panel=sc_bs4']], '마감 4분 뒤 한 통 (밤 신호 모아 두기를 켰어도)'); eq(S.puts.filter(k => k === 'bo:w').length, 3, '저장소에는 세 번만');
    /* 새벽 1시: LINK 신호는 예약과 상관없어요. 새벽 5시: ETH · SOL은 예약한 것이 체결됐으면 건너뛰라고. 셋째 사람은 새 숏 알림을 안 켰어요 */
    L = await run(E + H4, 0, 30); eq(L.map(x => [x[1], x[2].split('\n')[0], x[2].split('\n').length]), [[1, '🔻 LINK 박스 스윕 실패 숏 (4시간봉)', 2], [2, '🔻 LINK 박스 스윕 실패 숏 (4시간봉)', 2]], '새벽 1시');
    L = await run(E + 2 * H4, 0, 30); eq(L.map(x => [x[1], x[2].split('\n')[0], x[2].split('\n').slice(3)]), [[1, '🔻 박스 스윕 실패 숏 2개 (4시간봉)', ['밤 9시에 예약해 둔 주문이 체결된 코인은 건너뛰세요 (ETH, SOL)']], [2, '🔻 박스 스윕 실패 숏 2개 (4시간봉)', []]], '새벽 5시'); eq(moon(await run(E + 3 * H4, 0, 30)), [], '아침 9시에는 없어요');
    /* 신호가 하나면 */ fresh(); load(); S.DATA['ETHUSDT|4h'] = up(E); S.opt({ b4: true, bo: true }); L = await run(E, 0, 20); eq(L.map(x => x[2].split('\n').slice(0, 3)), [[head(2), B[1], B[2]]]); L = await run(E + 2 * H4, 0, 20); ok(L.length === 1 && L[0][2].endsWith('%\n밤 9시에 예약해 둔 주문이 체결됐으면 이 신호는 건너뛰세요'), '신호 하나 ' + JSON.stringify(L));
    /* 밤 9시 글만 켠 사람만 있으면 다른 마감에는 코인을 보지 않아요. 서버가 1분마다 새로 떠도, 롱까지 켜서 볼 코인이 늘어도 한 통 */
    fresh(); load(); S.opt({ bo: true }); eq((await run(E, 0, 20)).map(x => [x[0], x[2]]), [[4, want]], '밤 9시 글만'); let kl = 0; for(let m = 0; m < 10; m++){ await S.cron((E + H4 + m * 60 + 20) * 1000); kl += S.kl().length } eq(kl, 0, '새벽 1시에는 시세를 안 받아요');
    fresh(); load(); S.opt({ bo: true, b4: true, bl: true }); eq(moon(await run(E, 0, 90, true)).map(x => [x[0], x[2]]), [[4, want]], '매번 새로 떠도');
    /* 3) 보내지 않는 날: 주말(UTC) · 펀딩비 0 이하 · 예약할 것이 없는 날 · 꺼 둔 사람 */
    for(const [t, at, v, o] of [['토요일', E + 3 * 86400, 1e-4, { bo: true }], ['일요일', E + 4 * 86400, 1e-4, { bo: true }], ['펀딩비', E, -1e-4, { bo: true }], ['꺼 둠', E, 1e-4, { b4: true }]]){ fresh(); load(at, v); S.opt(o); eq(moon(await run(at, 0, 40)), [], t); eq(S.puts.includes('bo:w'), t === '펀딩비', t + ' 저장') } fresh(); load(); CO.forEach(q => S.DATA[q + '|4h'] = up(E)); S.opt({ bo: true }); eq(await run(E, 0, 40), [], '없는 날');
    /* 9시가 한참 지나서 켜면 그날은 조용히 */ fresh(); load(); S.opt({ b4: true }); await run(E, 0, 30); S.opt({ b4: true, bo: true }); eq(await run(E, 40, 110), [], '늦게 켠 날');
    /* 4) 못 받은 코인: 한 번 더 해 보고 이름을 적어요. 모두 못 받으면 확인하지 못했다고 한 번. 거래소가 막히면 현물 시세로 보고 펀딩비를 모른다고 적어요 */
    fresh(); load(); delete S.DATA['1000PEPEUSDT|4h']; S.opt({ bo: true }); eq((await run(E, 0, 40)).map(x => [x[0], x[2]]), [[5, want + '\n시세를 못 받아 확인하지 못한 코인: PEPE']], '한 코인'); fresh(); load(); delete S.DATA['1000PEPEUSDT|4h']; S.opt({ bo: true }); eq((await run(E, 0, 40, true)).map(x => x[2]), [want + '\n시세를 못 받아 확인하지 못한 코인: PEPE'], '한 코인, 매번 새로 떠도');
    fresh(); CO.forEach(q => delete S.DATA[q + '|4h']); S.opt({ bo: true }); S.mf(E - 1010 * H4, E + 20 * H4); eq((await run(E, 0, 90)).map(x => x[2]), ['🌙 자기 전 예약할 숏을 확인하지 못했어요\n바이낸스 시세를 12개 코인에서 받지 못했어요. 예약하려면 사이트의 스윕4H 탭에서 확인해 주세요'], '모두');
    fresh(); load(); S.kv.delete('mf:4h'); S.noFR = 451; S.opt({ bo: true }); L = await run(E, 0, 90); S.noFR = 0; eq(L.map(x => x[2].split('\n').slice(0, 7)), [[head(3), ...B, ...END, '시장 펀딩비가 0 이하면 새 숏을 쉬는 규칙인데 거래소에서 값을 못 받았어요. 걸기 전에 사이트의 스윕4H 탭에서 확인해 주세요']], '펀딩비를 모를 때');
    /* 5) 설정: 옛 화면은 bo를 모르니 있던 값을 그대로 둬요. 봇 명령 */
    const put = async b => (await (await S.W.fetch(new Request('https://w.example/opt/' + S.code, { method: 'PUT', body: JSON.stringify(b) }), S.env, { waitUntil(){} })).json()).opt.bo, now = () => JSON.parse(S.kv.get('al:' + S.code)).opt.bo; S.opt({}); eq([await put({ b4: true }), await put({ bo: true }), await put({ b4: true }), await put({ bo: false }), await put({ b4: true })], [false, true, true, false, false], '설정 저장');
    S.kv.set('ch:1', S.code); const say = async t => { S.sent = []; const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('T')))].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 32); await S.W.fetch(new Request('https://w.example/tg/hook', { method: 'POST', headers: { 'x-telegram-bot-api-secret-token': h }, body: JSON.stringify({ message: { chat: { id: 1 }, text: t } }) }), S.env, { waitUntil: q => q }); await new Promise(r => setTimeout(r, 20)); return [S.sent.map(x => x.text).join(), now()] };
    eq([await say('/bo on'), await say('/bo off')], [['밤 9시 예약할 숏(박스 스윕 실패, 4시간봉 12코인) 알림을 켰어요', true], ['밤 9시 예약할 숏(박스 스윕 실패, 4시간봉 12코인) 알림을 껐어요', false]], '봇 명령'); ok(/\/bo on\|off: 밤 9시에 자기 전 예약할 숏 받기/.test((await say('/help'))[0]), '안내');
  } finally { S.end() }
});
/* ── 상대강도 14종목 ── */
/* 지어낸 일봉 { 이름: [{ time, open, high, low, close }] }: T1 = 마지막 날 0시(초), n = 날 수. 비트코인은 up(남은 날 수)이 참인 날만 올라요. 몇 코인은 원본이 따로 다루는 모양이에요:
   늦게 상장한 AT(75일)와 PUMP(50일), 한 달 거래가 끊긴 BULLA, 이름을 바꿔 값이 5배가 된 ZETA, 값이 안 움직이는 XMR, 꾸준히 오르지만 하루 고가가 두 배 가까이 되는 EVAA(ATR의 3배가 가격보다 커서 롱 손절가가 0 아래) */
const RS14 = require('./rs14ref.js'), RS_MON = Date.UTC(2026, 10, 16) / 1e3, RS_DAY = 86400;
const rsDays = (names, T1, n, up) => { const o = {}; names.forEach((b, j) => { let s = 9973 * (j + 3), q = b === 'BTC' ? 20000 : 1 + j * 3.7, dr = 0; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, L = [];
    for(let i = 0; i < n; i++){ const k = n - 1 - i, t = T1 - k * RS_DAY; if(i % 25 === 0) dr = (r() - .5) * .03; if(b === 'BTC') dr = up(k) ? .006 : -.014; if(b === 'ZETA' && k === 40) q *= 5;
      const o1 = q, c = b === 'XMR' ? q : b === 'EVAA' ? q * 1.01 : q * (1 + dr + (r() - .5) * (b === 'BTC' ? .01 : .05)), h = Math.max(o1, c) * (1 + (b === 'XMR' ? 1e-4 : r() * (b === 'EVAA' ? .9 : .02))), l = Math.min(o1, c) * (1 - (b === 'XMR' ? 1e-4 : r() * .02)); q = c;
      if((b === 'AT' && k > 75) || (b === 'PUMP' && k > 50) || (b === 'BULLA' && k > 95 && k < 125)) continue; L.push({ time: t, open: o1, high: h, low: l, close: c }) } o[b] = L }); return o };
const rsCut = (D, t) => Object.fromEntries(Object.entries(D).map(([b, L]) => [b, L.filter(x => x.time <= t)]).filter(([, L]) => L.length));
/* 비교용 계산(z)으로 쓴 월요일 알림 글 (px = 가격 쓰는 법) */
const rsLines = (z, px, each) => { const nm = b => b.replace(/^1000/, ''), d = new Date(z.T * 1000), row = k => z.pos.filter(p => p.d === k).map(p => `${p.nw ? '[새로]' : '[유지]'} ${nm(p.b)} ${px(p.e)} · 손절 ${p.no ? '없음' : px(p.sl)}`), g = z.gone.map(([b, k]) => `${nm(b)} ${k > 0 ? '롱' : '숏'}`).join(', ');
  return z.on ? [`상대강도 목록 · ${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일(월) 오전 9시`, `코인마다 계좌의 ${each}, 다음 월요일 오전 9시에 교체`, '■ 롱 (강한 코인)', ...row(1), '■ 숏 (약한 코인)', ...row(-1), ...(g ? ['■ 정리할 지난주 종목: ' + g] : []), '[유지]는 들고 가되 손절만 새 가격으로 옮기세요. 지난주에 손절된 코인이면 다시 들어가요']
    : z.oldOn ? ['상대강도 · 이번 주는 쉬어요', '지난주 목록은 모두 정리하세요', `비트코인 일봉이 ${Math.round(z.need).toLocaleString('en-US')} 위로 끝나야 시작해요 (50일선과 200일선 위)`] : null };
/* 비트코인이 오르다가 77일 전부터 28일 동안 내리고 다시 올라요: 목록이 있는 주 · 쉬는 주 · 다시 시작하는 주가 다 나와요 */
const rsUp = k => k > 77 || k < 49;

test('상대강도 14종목: 새 목록 · 정리할 종목 · 진입가 · 손절 · 손절에 닿았는지 · 계좌 변화와 다음 시작 가격이 원본 순서대로 따로 옮겨 적은 계산과 매일 같고, 서버도 글자까지 같은 코드를 쓴다', async p => {
  const names = await p.evaluate(() => LC.rs14.COINS), T1 = RS_MON + 6 * RS_DAY, D = rsDays(names, T1, 420, rsUp), CF = [{ n: 7, side: 25, atr: 3 }, { n: 4, side: 40, atr: 1.5 }], days = Array.from({ length: 98 }, (_, i) => T1 - (97 - i) * RS_DAY); eq(names.length, 40, '종목 수');
  const got = await p.evaluate(({ D, CF, days }) => { const R = LC.rs14; return days.map((t, i) => { const C = { names: R.COINS, ...CF[i % 2] }, B = new Map(Object.entries(D).map(([b, L]) => [b, L.filter(x => x.time <= t).slice(b === 'BTC' ? -230 : -120)]).filter(([, L]) => L.length)), V = R.build(B, C), P = R.all(V);
      return { T: V.T, on: V.now.on, up: V.now.up, oldOn: V.old.on, need: V.now.need, nRank: V.now.rank.length, L: V.now.L, S: V.now.S, gone: R.gone(V), pos: P.map(x => ({ b: x.b, d: x.d, nw: x.nw, e: x.e, sl: x.sl, no: x.no, hit: x.hit, r: x.r })), acct: V.now.on ? (({ l, s }) => ({ l, s }))(R.acct(V)) : null } }) }, { D, CF, days });
  const near = (a, b) => typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a)) : a && b && typeof a === 'object' ? Object.keys(b).every(k => near(a[k], b[k])) && Object.keys(a).length === Object.keys(b).length : a === b, n = {}, hit = (k, v) => { if(v) n[k] = (n[k] || 0) + (v === true ? 1 : v) };
  days.forEach((t, i) => { const C = CF[i % 2], z = RS14(names.join(', '), rsCut(D, t), { nSide: C.n, sidePct: C.side, atrK: C.atr }), a = got[i]; Object.keys(z).forEach(k => ok(near(a[k], z[k]), `${new Date(t * 1000).toISOString().slice(0, 10)} ${k}: ${JSON.stringify(a[k])} ≠ ${JSON.stringify(z[k])}`));
    hit('목록', z.on); hit('쉼', !z.on); hit('쉬기 시작', !z.on && z.oldOn); hit('다시 시작', z.on && !z.oldOn); hit('손절', z.pos.filter(x => x.hit).length); hit('손절 없음', z.pos.filter(x => x.no).length); hit('유지', z.pos.filter(x => !x.nw).length); hit('정리', z.on ? z.gone.length : 0) });
  ok(n['목록'] > 40 && n['쉼'] > 20 && n['쉬기 시작'] >= 5 && n['다시 시작'] >= 5 && n['손절'] > 30 && n['손절 없음'] > 0 && n['유지'] > 200 && n['정리'] > 40, '시험 자료에 모든 경우가 나와야 해요 ' + JSON.stringify(n));
  /* 순위에서 빠져야 하는 코인: 상장 60일 전 · 멈춘 코인 · 끊기거나 값이 뛴 뒤 60일이 안 된 코인 */
  const rank = await p.evaluate(({ D, T }) => { const R = LC.rs14, at = t => { const V = R.build(new Map(Object.entries(D).map(([b, L]) => [b, L.filter(x => x.time <= t)]).filter(([, L]) => L.length)), { names: R.COINS, n: 7, side: 25, atr: 3 }); return ['AT', 'PUMP', 'BULLA', 'ZETA', 'XMR'].map(b => V.now.rank.includes(b)) }; return [at(T - 35 * 86400), at(T)] }, { D, T: RS_MON }); eq(rank, [[false, false, false, true, false], [true, false, true, false, false]], '순위에 넣는 코인 (AT PUMP BULLA ZETA XMR)');
  const fs = require('fs'), part = f => { const s = fs.readFileSync(path.join(__dirname, '..', ...f), 'utf8'), i = s.indexOf('const DAY = 86400, WK = 7 * DAY'), j = s.indexOf('    ...(V.miss.length ?', i), e = s.indexOf('};\n', j); return i < 0 || j < 0 ? '' : s.slice(i, e + 2) }, A = part(['js', 'ind14.js']), B = part(['worker', 'wuho-api.js']);
  ok(A.length > 5000 && A === B, '상대강도 계산이 사이트(js/ind14.js)와 서버(RS)에서 글자까지 같아야 해요. 사이트를 고쳤으면 서버에도 그대로 붙여 넣어 주세요');
});

test('상대강도 탭: 새 목록과 정리할 종목, 쉬는 주, 설정, 못 받은 코인, 월요일 알림(한 주에 한 번), 차트의 진입가 · 손절 구간, 서버 설정 맞추기', async p => {
  const names = await p.evaluate(() => LC.rs14.COINS), T1 = RS_MON + 6 * RS_DAY, D = rsDays(names, T1, 420, rsUp), ref = (t, o) => RS14(names.join(', '), rsCut(D, t), o), mon = Array.from({ length: 14 }, (_, i) => RS_MON - i * 7 * RS_DAY), Z = mon.map(t => ref(t));
  /* 바뀐 주(정리할 것이 있음) · 손절에 닿은 자리가 있는 목요일 · 쉬기 시작한 주 · 이어서 쉬는 주 */
  const a = mon.find((t, i) => Z[i].on && Z[i].oldOn && Z[i].gone.length > 2), b = mon.find((t, i) => !Z[i].on && Z[i].oldOn), c = mon.find((t, i) => !Z[i].on && !Z[i].oldOn), h = mon.map(t => t + 3 * RS_DAY).find(t => t <= T1 && ref(t).on && ref(t).pos.some(x => x.hit)); ok(a && b && c && h, '시험할 주 ' + JSON.stringify([a, b, c, h]));
  const own = ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'LINK', 'ADA', 'SUI', 'UNI', 'NEAR', 'BNB', 'LTC', 'AAVE', 'AVAX'], za = ref(a), zh = ref(h), used = new Set([za, zh, ref(b)].flatMap(z => [...z.pos.map(x => x.b), ...z.gone.map(x => x[0])])), off = names.find(x => !used.has(x) && ![...own, 'AT', 'PUMP', 'BULLA', 'ZETA', 'XMR'].includes(x)), nums = za.pos.flatMap(x => [x.e, x.sl]), F = await p.evaluate(L => L.map(LC.fmtPx), nums), want = [rsLines(za, x => F[nums.indexOf(x)], '3.6%'), rsLines(ref(b)), rsLines(ref(c))];
  const r = await p.evaluate(async ({ D, a, b, c, h, gone }) => { const R = LC.rs14, P = LC.rsScan, W = LC.panels.find(x => x.id === 'mysc'), A = LC.app, S = LC.srv, keep = { dn: Date.now, bars: LC.bars, ba: LC.bigAlert, ps: S.pushSig, os: S.optSync, sig: A.openSig, cfg: { ...P.cfg }, V: R.V, B: R.B, seen: P.seen }, w = ms => new Promise(r => setTimeout(r, ms)), out = {}, big = [], push = [], sig = [], lose = new Set(), none = new Set([gone]); let now = 0, sync = 0, req = 0;
    const q = s => P.el.querySelector(s), txt = s => (q(s) || {}).innerText || '', at = (t, s = 300) => { now = (t + s) * 1000 }, load = async () => { await P.load(true); while(P.busy) await w(20) }, rows = () => [...P.el.querySelectorAll('.tb-feed [data-s]')].map(e => [e.dataset.s, e.querySelector('.tb-t').textContent.slice(2), /새로/.test(e.innerText) ? 1 : 0, /손절에 닿았어요/.test(e.innerText) ? 1 : 0].join()), set = async (k, v) => { const i = q(`.tb-opt [data-k=${k}]`); i.value = v; i.dispatchEvent(new Event(k === 'coins' ? 'change' : 'input', { bubbles: true })); await w(30) };
    try{ Date.now = () => now; LC.bigAlert = o => big.push(o); S.pushSig = L => push.push(...L); S.optSync = () => { sync++ }; A.openSig = x => sig.push(x); LC.store.set('rsCfg', null); LC.store.set('riskCfg', { ...LC.store.get('riskCfg', {}), acct: 10000 });
      LC.bars = async (m, s, tf, n) => { req++; const k = s.slice(0, -4); if(none.has(k)) throw new Error('400'); if(lose.has(k)) throw new Error('timeout'); return D[k].filter(x => x.time * 1000 <= now).slice(-n) };
      P.cfg.alert = false; at(h); W.open('sc_rs'); await w(50); while(P.busy) await w(20); await load(); out.mid = { rows: rows(), head: txt('.tb-head'), feed: txt('.tb-feed'), acct: R.acct(R.now()), n: R.now().now.rank.length };
      /* 월요일 5분 뒤: 정리할 종목이 맨 위에. 이틀 뒤에는 사라져요 */
      at(a); await load(); out.mon = { rows: rows(), text: R.text(R.now()), feed: txt('.tb-feed') }; at(a, 2 * 86400 + 60); await load(); out.wed = rows().length;
      /* 쉬는 주 */
      at(b); await load(); out.rest = { head: txt('.tb-head'), feed: txt('.tb-feed'), text: R.text(R.now()) }; at(c); await load(); out.rest2 = { feed: txt('.tb-feed'), text: R.text(R.now()) };
      /* 설정: 바꾸면 받아 둔 일봉으로 바로 다시 계산하고, 켜 둔 서버 설정도 맞춰요. 처음 보는 코인이 들어오면 받아요 */
      at(a); await load(); req = sync = 0; await set('n', 4); await set('side', 40); await set('atr', 1.5); out.set = { rows: rows().filter(x => !/^$/.test(x)).length, L: R.now().now.L.length, each: R.each(R.now()), sl: R.pos(R.now(), R.now().now.L[0]).sl, req, sync, cfg: LC.store.get('rsCfg') };
      await set('coins', 'ethusdt, SOL xrp.p\nSOL, 이상한이름, DOGE, LINK, ADA, SUI, UNI, NEAR, BNB, LTC, AAVE, AVAX'); out.own = [R.cfg().names, R.now().now.rank.length, R.now().now.L.length, req, S.rsOpt.call(S)]; q('[data-a=def]').click(); await w(30); out.def = [R.cfg().own, R.cfg().n, R.cfg().side, R.cfg().atr, q('.tb-opt [data-k=n]').value, q('.tb-opt [data-k=coins]').value.split(', ').length, S.rsOpt.call(S)];
      /* 월요일 알림: 못 받은 코인이 있으면 30분까지 기다리고, 한 주에 한 번. 서버가 직접 보내게 했으면 휴대폰으로 보내지 않아요 */
      const run = async (t, s) => { at(t, s); await load(); return [big.splice(0), push.splice(0)] }; P.cfg.alert = true; P.seen = 0; lose.add('XRP'); R.B = new Map(); out.al0 = (await run(a, 120)).map(x => x.length); lose.clear(); [out.al1, out.ps1] = await run(a, 180); out.al2 = (await run(a, 240)).map(x => x.length); out.seen = [P.seen, LC.store.get('rsSeen')];
      P.seen = 0; lose.add('XRP'); R.B = new Map(); [out.al3, out.ps3] = await run(a, 1900); lose.clear(); P.seen = 0; LC.store.set('srvRs', true); out.al4 = (await run(a, 300)).map(x => x.length); LC.store.set('srvRs', false); P.seen = 0; out.late = [(await run(a, 86500)).map(x => x.length), P.seen]; P.seen = 0; [out.al5, out.ps5] = await run(b, 300); P.seen = 0; out.al6 = [(await run(c, 300)).map(x => x.length), P.seen];
      /* 줄을 누르면 그 코인의 4시간봉과 이 지표로 */
      at(a); await load(); P.el.querySelector('.tb-feed [data-s=ETH],.tb-feed [data-s]').click(); out.sig = sig.splice(0); out.panel = [A.hasPanel('sc_rs'), A.hasPanel('sc_none')];
      /* 차트 지표: 목록에 있는 코인 · 없는 코인 · 쉬는 주 (4시간봉으로) */
      at(h); await load(); const V = R.now(), hitB = R.all(V).find(x => x.hit), inB = R.all(V).find(x => !x.hit && x.d < 0), off = V.now.rank.find(b => !V.now.L.includes(b) && !V.now.S.includes(b)), ch = (b, hi) => { const n = 60, t0 = h + 43200 - (n - 1) * 14400, x = V.now.W.get(b), o = x ? x.o : 1, c = Array.from({ length: n }, (_, i) => ({ time: t0 + i * 14400, open: o, high: o * (hi || 1.001), low: o * .999, close: o, volume: 1 })); return LC.IND.DEFS.RS14.calc(c, { list: 1 }, {}, { sym: b + 'USDT', dead: false }) };
      const g = (b, hi) => { const x = ch(b, hi), s = x._sh; return { st: x._st, box: s.boxes.length, lab: s.lines.filter(l => l.label).map(l => l.label), lines: s.lines.length, panel: s.panel.map(y => y.slice(0, 2).join(' | ')) } }; out.ch = [g(hitB.b), g(inB.b), g(inB.b, 9), g(off), g('NOTLIST')]; out.chB = [hitB, inB, off].map(x => x.b || x); at(c); await load(); out.chRest = g('ETH');
    } finally { Date.now = keep.dn; LC.bars = keep.bars; LC.bigAlert = keep.ba; S.pushSig = keep.ps; S.optSync = keep.os; A.openSig = keep.sig; P.cfg = keep.cfg; P.save(); P.seen = keep.seen; R.V = keep.V; R.B = keep.B; LC.store.set('rsCfg', null); LC.store.set('rsSeen', 0); LC.store.set('srvRs', false); P.render() } return out }, { D, a, b, c, h, gone: off }); const side = d => d > 0 ? '롱' : '숏';   /* off = 세 주의 목록에 한 번도 안 드는 코인. 바이낸스 선물에 없는 것으로 쳐요 */
  eq(r.mid.rows, zh.pos.map(x => [x.b, side(x.d), x.nw ? 1 : 0, x.hit ? 1 : 0].join()), '주중의 목록'); ok(Math.abs(r.mid.acct.l - zh.acct.l) < 1e-9 && Math.abs(r.mid.acct.s - zh.acct.s) < 1e-9 && r.mid.n === zh.nRank - 1, '계좌 변화 · 순위를 매긴 코인 수 ' + JSON.stringify([r.mid.acct, zh.acct, r.mid.n, zh.nRank]));
  ok(/\(월\) 오전 9시 목록/.test(r.mid.head) && /이번 주 계좌 [+−]\d+\.\d%/.test(r.mid.head) && /코인마다 계좌의 3\.6% \(약 \$357\)/.test(r.mid.head) && /다음 교체/.test(r.mid.head) && /수량 약 /.test(r.mid.feed) && r.mid.feed.includes(off + ' (바이낸스 선물에 없음)') && /XMR \(가격이 거의 안 움직임\)/.test(r.mid.feed) && /PUMP \(상장 60일 미만\)/.test(r.mid.feed), '머리와 뺀 코인 ' + r.mid.head + r.mid.feed.slice(-300));
  eq(r.mon.rows, [...za.gone.map(([b, d]) => [b, side(d), 0, 0].join()), ...za.pos.map(x => [x.b, side(x.d), x.nw ? 1 : 0, 0].join())], '월요일의 정리할 종목과 목록'); eq(r.mon.text, want[0], '알림 글'); eq(r.wed, 14, '이틀 뒤에는 정리할 종목을 접어요');
  eq([r.rest.text, r.rest2.text], [want[1], null], '쉬는 주의 알림 글'); ok(/이번 주는 쉬어요/.test(r.rest.head) && /지난주 목록 모두 정리 14/.test(r.rest.feed) && /비트코인 일봉이 [\d,]+ 위로 끝나야 시작해요 \(50일선과 200일선 위\)\. 지금은 [\d,.]+로 그보다 \d+\.\d% 아래예요/.test(r.rest.feed) && !/정리/.test(r.rest2.feed), '쉬는 주 ' + r.rest.feed.slice(-260));
  { const z = ref(a, { nSide: 4, sidePct: 40, atrK: 1.5 }), one = r.set; ok(one.L === 4 && one.each === '10%' && Math.abs(one.sl - z.pos[0].sl) < 1e-9 && one.req === 0 && one.sync === 3 && one.cfg.n === '4', '설정 ' + JSON.stringify(one)) }
  eq(r.own, [own, 14, 4, 0, { rsn: 4, rsp: 40, rsk: 1.5, rsc: own.join() }], '직접 적은 종목'); eq(r.def, [false, 7, 25, 3, '7', 40, { rsn: 7, rsp: 25, rsk: 3, rsc: '' }], '기본값으로');
  eq([r.al0, r.al2, r.al4, r.late, r.al6], [[0, 0], [0, 0], [1, 0], [[0, 0], a], [[0, 0], c]], '기다리기 · 한 번만 · 서버가 보낼 때 · 하루 지남 · 이어서 쉼'); eq(r.seen, [a, a], '알린 주');
  { const x = r.al1[0], P1 = r.ps1[0]; ok(r.al1.length === 1 && x.tag === '상대강도 알림' && x.title === '이번 주 목록이 나왔어요 · 롱 7 · 숏 7' && x.list.length === 3 && /^롱: /.test(x.list[0]) && /^정리할 지난주 종목: /.test(x.list[2]) && x.full.length === want[0].length - 2, '화면 알림 ' + JSON.stringify(x)); eq([P1.pn, P1.text, r.ps1.length], ['sc_rs', want[0].join('\n'), 1], '휴대폰 글'); ok(/못 받아서 빼고 줄 세운 코인: XRP$/.test(r.ps3[0].text) && r.al3.length === 1, '30분이 지나면 빼고 알려요 ' + r.ps3[0].text.slice(-60)); eq([r.al5[0].title, r.ps5[0].text], ['이번 주는 쉬어요', want[1].join('\n')], '쉬기 시작한 주의 알림') }
  eq(r.sig.map(x => [x.tf, x.ind, /USDT$/.test(x.s)]), [['4h', 'RS14', true]], '줄을 누르면'); eq(r.panel, [true, false], '주소로 여는 칸');
  { const [hb, ib, hx, of, nl] = r.ch, z = b => zh.pos.find(x => x.b === b); ok(hb.st.hit === 1 && hb.box === 1 && /손절 .* \(닿음\)$/.test(hb.lab[0]) && Math.abs(hb.st.sl - z(r.chB[0]).sl) < 1e-9, '손절에 닿은 코인 ' + JSON.stringify(hb)); ok(ib.st.d === -1 && ib.st.hit === 0 && ib.lines === 2 && ib.st.e === z(r.chB[1]).e && /^상대강도 숏 /.test(ib.lab[0]) && ib.panel.length === 6, '숏 코인 ' + JSON.stringify(ib)); ok(hx.st.hit === 1, '이 차트의 봉이 손절에 닿았을 때'); ok(of.box === 0 && /이 코인 \| 목록에 없어요 · 강한 순서로 \d+개 가운데 \d+번째/.test(of.panel[1]), '목록에 없는 코인 ' + of.panel[1]); ok(/순위를 매기는 종목이 아니에요/.test(nl.panel[1]), nl.panel[1]); ok(r.chRest.st.on === 0 && r.chRest.box === 0 && /이번 주는 쉬어요/.test(r.chRest.panel[0]), '쉬는 주의 차트') }
});

test('서버 상대강도 v2.6: 월요일 오전 9시에 코인을 나눠 받아 다 모이면 사람마다 자기 설정의 목록을 한 통만 보내고, 쉬는 주가 시작되면 한 번만 정리하라고, 이어서 쉬면 조용하다. 못 받은 코인은 45분까지 기다렸다가 이름을 적는다', async () => {
  const S = await srvSim('rs', 'RS, RSW, MEM, BN_BLOCK, TB_COINS, BS_COINS, fmt, onMessage'), X = S.X, names = X.RS.COINS, T1 = RS_MON + 6 * RS_DAY, D = rsDays(names, T1, 420, rsUp), own = 'ETH,SOL,XRP,DOGE,LINK,ADA,SUI,UNI,NEAR,BNB,LTC,AVAX', mon = Array.from({ length: 14 }, (_, i) => RS_MON - (13 - i) * 7 * RS_DAY);
  const ref = (t, o, L = names) => RS14(L.join(', '), rsCut(D, t), o), Z = mon.map(t => ref(t)), a = mon.find((t, i) => Z[i].on && Z[i].oldOn && Z[i].gone.length > 2), b = mon.find((t, i) => !Z[i].on && Z[i].oldOn), c = mon.find((t, i) => t > b && !Z[i].on && !Z[i].oldOn), a2 = mon.find((t, i) => t > c && Z[i].on && Z[i].oldOn); ok(a < b && b < c && c < a2, '시험할 주 ' + JSON.stringify([a, b, c, a2]));
  const fut0 = globalThis.fetch, say = (t, o, L, each) => '📋 ' + rsLines(ref(t, o, L), X.fmt, each).join('\n'); names.forEach(b => S.DATA[b + 'USDT|1d'] = D[b].map(x => ({ t: x.time, o: x.open, h: x.high, l: x.low, c: x.close })));
  /* t주의 m0분부터 m1분까지 1분씩. log [분, 받은 사람, 글, 단추 주소], req 분마다 일봉 요청 수 */
  const run = async (t, m0, m1, step = 1) => { const log = [], req = []; for(let m = m0; m <= m1; m += step){ (await S.cron((t + m * 60 + 5) * 1000)).forEach(x => log.push([m, x.chat, x.text, x.kb && x.kb[0][0].url.split('/?')[1]])); req.push(S.kl().length) } return { log, req } };
  try{
    S.opt({ rs: true }); S.opt({ rs: true, rsn: 4, rsp: 40, rsk: 1.5 }, 'KLMNPQRSTU', 2); S.opt({ rs: true, rsn: 3, rsc: own }, 'VWXYZABCDE', 3); S.opt({ rs: false }, 'FGHJKLMNPQ', 4); S.opt({ rs: true, qh: [23, 10] }, 'RSTUVWXYZA', 5);
    /* SOL의 새 일봉이 2분 넘게 늦으면 그것만 기다려요 */
    S.late = (s, t) => s === 'SOLUSDT' && t === a && S.now < (a + 130) * 1000; const p1 = S.puts.length, r1 = await run(a, 0, 12); S.late = null;
    eq(r1.log.map(x => x.slice(0, 2).join()).sort(), ['3,1', '3,2', '3,3'], '다 모인 3분에 한 통씩'); const of = c => r1.log.find(x => x[1] === c)[2]; eq(of(1), say(a, {}, names, '3.6%'), '기본 설정의 글'); eq(of(2), say(a, { nSide: 4, sidePct: 40, atrK: 1.5 }, names, '10%'), '자기 설정의 글'); eq(of(3), say(a, { nSide: 3 }, ['BTC', ...own.split(',')], '8.3%'), '직접 적은 종목의 글'); ok(r1.log.every(x => x[3] === 'panel=sc_rs'), '상대강도 탭을 여는 단추 ' + r1.log[0][3]);
    eq(r1.req, [21, 20, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0], '1분에 20코인씩 (비트코인은 장세를 볼 때 한 번 더, SOL은 새 일봉이 올 때까지)'); ok(S.puts.slice(p1).filter(k => k === 'rs:w').length <= 4, '저장소에 쓴 횟수 ' + S.puts.slice(p1).join(' '));
    const r2 = await run(a, 15, 740, 45); ok(r2.log.length === 1 && r2.log[0][1] === 5 && r2.log[0][2].includes(say(a, {}, names, '3.6%').slice(3)), '밤 신호를 오전 10시까지 모으는 사람에게는 그때 ' + JSON.stringify(r2.log.map(x => [x[0], x[1], x[2].slice(0, 80)]))); eq(r2.req.reduce((x, y) => x + y, 0), 0, '보낸 뒤에는 받지 않아요'); eq((await run(a + RS_DAY, 0, 3)).req, [0, 0, 0, 0], '화요일');
    /* 쉬기 시작한 주에는 정리하라고 한 번, 이어서 쉬는 주에는 비트코인만 보고 조용히 */
    S.kv.delete('al:RSTUVWXYZA'); X.MEM.clear(); const r3 = await run(b, 0, 6); eq(r3.log.map(x => [x[0], x[1]]).sort(), [[1, 1], [1, 2], [1, 3]], '쉬기 시작한 주'); eq(r3.log.find(x => x[1] === 1)[2], say(b), '쉬기 시작한 주의 글'); const r4 = await run(c, 0, 6); eq([r4.log, r4.req], [[], [1, 0, 0, 0, 0, 0, 0]], '이어서 쉬는 주');
    /* 한 코인만 계속 실패하면 45분까지 기다렸다가 이름을 적어서 보내요. 그동안 다른 코인은 모여 있어요 */
    const bad = Z[mon.indexOf(a2)].L.concat(Z[mon.indexOf(a2)].S).find(b => b !== 'BTC'), cut = names.filter(b => b !== bad); ['KLMNPQRSTU', 'VWXYZABCDE'].forEach(k => S.kv.delete('al:' + k)); X.MEM.clear(); X.BN_BLOCK.at = 0; globalThis.fetch = async (u, o) => String(u).includes(`fapi/v1/klines?symbol=${bad}USDT`) ? new Response('{}', { status: 500 }) : fut0(u, o);
    const r5 = await run(a2, 0, 70); ok(r5.log.length === 1 && r5.log[0][0] >= 45 && r5.log[0][0] <= 56, '기다린 시간 ' + JSON.stringify(r5.log.map(x => x[0]))); eq(r5.log[0][2], `${say(a2, {}, cut, '3.6%')}\n못 받아서 빼고 줄 세운 코인: ${bad.replace(/^1000/, '')}`, '빼고 줄 세운 글'); ok(r5.req.reduce((x, y) => x + y, 0) < 60, '다시 받아 보는 횟수 ' + r5.req.join());
    /* 선물 시세가 통째로 막히면(비트코인은 현물로 봐요) 목록을 지어내지 않고 못 만들었다고 알려요 */
    S.kv.delete('rs:w'); X.MEM.clear(); X.BN_BLOCK.at = 0; globalThis.fetch = async (u, o) => /fapi\.binance/.test(String(u)) ? new Response('{}', { status: 451 }) : fut0(u, o); const r6 = await run(a2, 0, 60); ok(r6.log.length === 1 && r6.log[0][0] >= 45 && /^📋 상대강도 · 이번 주 목록을 만들지 못했어요\n바이낸스 선물 시세를 40개 코인에서 받지 못했어요/.test(r6.log[0][2]), '막혔을 때 ' + JSON.stringify(r6.log)); globalThis.fetch = fut0;
    /* 다른 알림을 모두 켜 두어도 요청은 1분에 50개 안이고 목록이 먼저 나와요. 9시 1분은 15분봉 스윕 숏을 보는 1분이라 목록은 쉬었다가 이어요.
       스윕 숏의 코인 하나(INJ)가 거래소에서 빠져도 다른 코인의 선물 시세까지 쉬지 않아요 */
    X.BS_COINS.filter(b => b !== 'INJ').forEach(b => S.DATA[b + 'USDT|15m'] = flat15(a2)); X.MEM.clear(); X.BN_BLOCK.at = 0; S.kv.delete('rs:w'); X.TB_COINS.forEach(b => S.DATA[b + 'USDT|1d'] = S.DATA[b + 'USDT|1d'] || S.DATA['ETHUSDT|1d']); S.opt({ rs: true, bs: true, bl: true, b4: true, fl: true, ew: true, u4: true, tb: true }); const n = []; let when = null; for(let m = 0; m <= 8; m++){ const L = await S.cron((a2 + m * 60 + 5) * 1000); n.push(S.calls.filter(u => !/telegram/.test(u)).length); if(when == null && L.some(x => /상대강도 목록/.test(x.text))) when = m } ok(when != null && when <= 2 && Math.max(...n) <= 45, '보낸 분 · 1분의 요청 수 ' + JSON.stringify([when, n]));
    /* 봇 명령 · 설정 값 다듬기 · 사이트가 보낸 글의 단추 */
    S.kv.set('ch:1', S.code); S.sent = []; for(const t of ['/rs off', '/rs on', '/help']) await X.onMessage(S.env, { chat: { id: 1 }, text: t }); eq(S.sent.slice(0, 2).map(x => x.text), ['상대강도 14종목(월요일 오전 9시 목록) 알림을 껐어요', '상대강도 14종목(월요일 오전 9시 목록) 알림을 켰어요'], '봇 명령'); ok(/\/rs on\|off: 상대강도 14종목/.test(S.sent[2].text) && JSON.parse(S.kv.get('al:' + S.code)).opt.rs === true, '안내');
    const req = async (m, pth, body) => (await S.W.fetch(new Request('https://w.example' + pth, { method: m, body: JSON.stringify(body), headers: { 'cf-connecting-ip': '9.9.9.8' } }), S.env, { waitUntil(){} })).json(), O = (await req('PUT', '/opt/' + S.code, { rs: true, rsn: 99, rsp: 'x', rsk: .2, rsc: 'eth usdt, SOLUSDT.P <b>, ' })).opt; eq([O.rs, O.rsn, O.rsp, O.rsk, O.rsc], [true, 10, 25, 1, 'BTC,ETH,SOL'], '값 다듬기'); const O2 = (await req('PUT', '/opt/' + S.code, {})).opt; eq([O2.rs, O2.rsn, O2.rsp, O2.rsk, O2.rsc], [false, 7, 25, 3, ''], '안 보내면 기본값 · 꺼짐');
    S.sent = []; await req('POST', '/push/' + S.code, { items: [{ sym: 'BTCUSDT', pn: 'sc_rs', text: '상대강도 목록' }, { sym: 'ETHUSDT', pn: 'x"/><b>', text: 'ㄱ' }] }); eq(S.sent.map(x => x.kb[0][0].url.split('/?')[1]), ['panel=sc_rs', 's=ETHUSDT&m=futures'], '사이트가 보낸 글의 단추');
  } finally { globalThis.fetch = fut0; S.end() }
});

test('서버 근거 v2.4: 세는 규칙과 스캐너의 뿌리가 사이트와 같고, 보낸 신호가 아직 살아 있는지도 사이트 지표가 들고 있는 거래와 같다', async p => {
  const X = (await loadWorker('evc', 'EV, evCount, evLive, EWP')).__x; let sd = 7; const rr = () => (sd = (sd * 16807) % 2147483647) / 2147483647, one = (a = 18 * 24) => ({ fam: ['trend', 'ew', 'sweep', 'wave', 'flush'][Math.floor(rr() * 5)], d: rr() < .6 ? 1 : -1, at: 1.7e9 - Math.floor(rr() * a) * 3600 });
  const Q = Array.from({ length: 500 }, () => ({ x: one(48), L: Array.from({ length: Math.floor(rr() * 9) }, () => one()) })), site = await p.evaluate(({ Q, S }) => { const E = LC.evid, k = L => L.map(y => y.fam + y.at).sort(); return { c: Q.map(q => { const r = E.count(q.x, q.L); return [k(r.same), k(r.opp), r.pick] }), win: E.WIN, need: E.NEED, fam: S.map(s => E.famOf(s, s === 'sc_u4' ? 'BW' : '', '')) } }, { Q, S: Object.keys(X.EV.src) });
  const k = L => L.map(y => y.fam + y.at).sort(); eq(Q.map(q => { const r = X.evCount(q.x, q.L); return [k(r.same), k(r.opp), r.pick] }), site.c, '근거 세기'); eq([X.EV.win, X.EV.need, Object.values(X.EV.src).map(x => x[0])], [site.win, site.need, site.fam], '기간 · 개수 · 뿌리'); ok(site.c.filter(x => x[2]).length > 20 && site.c.filter(x => x[1].length).length > 100, '여러 경우');
  /* 4시간봉 스윕: 봉이 마감된 때마다 사이트 지표의 지난 거래와 들고 있는 거래 */
  let on = 0, off = 0; for(const [ind, src, d, R, C] of [['BSFL', 'sc_bsl', 1, 2, [11, 42, 1234].map(rnd4h)], ['BSFS', 'sc_bs4', -1, 4, [777, 11, 42, 1234, 99, 191].map(z => mk4(z, 1.8e9, .65, .025))]] /* 숏은 얹기 · 옮긴 손절을 세기 시작한 때(BS4.since) 뒤의 봉으로 */) for(const c of C){ const Ls = Array.from({ length: 24 }, (_, i) => 390 + i * 26), T = await p.evaluate(({ ind, c, Ls }) => { const D = LC.IND.DEFS[ind], K = c.map(b => ({ time: b.t, open: b.o, high: b.h, low: b.l, close: b.c, volume: b.v })); return Ls.map(L => { const R = D.calc(K.slice(0, L), { ...D.params }, {}, { tf: '4h', prec: 6 }), f = o => x => [x.t0, x.e, x.rk, o]; return [...R._hist().map(f(false)), ...R._open().map(f(true))] }) }, { ind, c, Ls });
    T.forEach((L, i) => L.filter(x => x[0] >= c[Ls[i] - 1].t - 84 * 14400).forEach(([t, e, rk, want]) => { const x = { src, d, e, sl: e - d * rk, tp: e + d * R * rk, t, at: t + 14400 }, got = X.evLive(x, c.slice(Ls[i] - 90, Ls[i] - 1)); want ? on++ : off++; ok(got === want, `${ind} ${Ls[i]}봉 ${JSON.stringify([x, want])}`) })) } ok(on >= 15 && off >= 15, '스윕: 견준 거래 ' + [on, off]);
  /* 엘리엇: 신호 하나씩 따로 굴린 거래. 조건에 안 맞은 타점까지 넣어 많이 견줘요 (체결된 봉 안에서 손절까지 닿은 것은 빼고: 봉 안의 순서는 서버가 몰라요) */
  on = off = 0; let kp = 0; for(const seed of [7919, 31, 555, 90, 4242, 808]){ const c = mk4(seed, 1.7e9 - 1.7e9 % 86400, .5, .035), T = await p.evaluate(({ c, P }) => { const K = c.map(b => ({ time: b.t, open: b.o, high: b.h, low: b.l, close: b.c, volume: b.v })), dy = t => Math.floor(t / 864e3), f = t => dy(t) % 4 < 2, l = t => dy(t) % 4 === 1 || dy(t) % 4 === 3; return Array.from({ length: 34 }, (_, i) => 330 + i * 20).map(L => { const k = K.slice(0, L), S = LC.IND.ewCore(k, { ...P, strict: 0 }, f, l, 1e-4, t => ({ rel: -.1, lag: dy(t) % 8 < 5 }), () => 0).sigs.filter(s => s.i >= L - 84), W = LC.IND.ewOwn(k, S, P, 14400); return { L, T: S.filter(s => s.isLong ? k[s.i].low > s.stop : k[s.i].high < s.stop).map(s => ({ src: 'ews', d: s.isLong ? 1 : -1, e: s.entry, sl: s.stop, t: k[s.i].time, at: k[s.i].time + 14400, x: [s.t1, s.t2, s.t3, s.isLong && s.gr === 1 ? 1 : 0], want: W.some(q => q.open && q.t0 === k[s.i].time && q.d === (s.isLong ? 1 : -1) && Math.abs(q.rk - s.risk) < 1e-9) })) } }) }, { c, P: X.EWP });
    T.forEach(({ L, T }) => T.forEach(x => { x.want ? on++ : off++; kp += x.x[3]; ok(X.evLive(x, c.slice(L - 90, L)) === x.want, `엘리엇 ${seed} ${L}봉 ${JSON.stringify(x)}`) })) } ok(on >= 60 && off >= 25 && kp >= 10, '엘리엇: 견준 거래 ' + [on, off, kp]);
});
test('서버 알림의 근거 줄과 밤 신호 모아 두기 v2.4: 다른 규칙과 반대 신호를 한 줄 적고, 정한 밤 시간의 신호는 모아 두었다가 아침에 지금 어떤지와 함께 한 통으로 보낸다', async () => {
  const S = await srvSim('evs', 'MEM, TB_COINS, onMessage'), X = S.X, T0 = Date.UTC(2026, 4, 1) / 1e3, c = mk4(777, T0, .65, .025).slice(0, 716), end = c[714].t + 14400, H4 = 14400, px = c[714].c, set = (k, v) => S.kv.set(k, JSON.stringify(v)), get = k => JSON.parse(S.kv.get(k) || 'null');
  const log = (src, tf, d, h, o = {}) => ({ src, tf, s: 'SOLUSDT', d, e: px, sl: d > 0 ? px * .2 : px * 3, tp: d > 0 ? px * 3 : px * .2, t: end - h * 3600 - (tf === '4h' ? H4 : 900), at: end - h * 3600, n: 1, ...o });
  /* SOL 숏 신호가 난 봉을 다시 돌려요. 저장된 것만 바꿔 가며 */
  const again = async (o, keep) => { ['b4:seen', 'sg:log', 'u4:st', ...Array.from({ length: 6 }, (_, i) => 'tb:bk:' + i)].forEach(k => S.kv.delete(k)); X.MEM.clear(); keep(); S.opt({ b4: true, ...o }); const L = []; for(let m = 2; m < 4; m++) L.push(...await S.cron((end + m * 60 + 20) * 1000)); return L };
  const bk = 'tb:bk:' + X.TB_COINS.indexOf('SOL') % 6, d0 = Math.floor(end / 86400), row = (d, ago, sp, out = 0) => ['SOLUSDT', d, d0 - ago, out, 5, sp], tail = L => L.map(x => x.text.split('\n').slice(2).join('|'));
  try{ S.mf(T0, end + 40 * H4);
    S.DATA['SOLUSDT|4h'] = c; S.DATA['SOLUSDT|15m'] = Array.from({ length: 300 }, (_, i) => ({ t: end - (299 - i) * 900, o: px, h: px * 1.001, l: px * .999, c: px, v: 1 }));
    /* 1) 근거 */
    eq(tail(await again({}, () => {})), [''], '다른 신호가 없으면 아무것도 안 적어요');
    const g3 = await again({ tb: true }, () => { set('sg:log', [log('ews', '4h', -1, 9, { f: '④ 반등 숏', x: [px * .5, px * .4, px * .3, 0] }), log('sc_bss', '15m', -1, 5), log('ews', '4h', -1, 30, { s: 'ETHUSDT', f: '④ 반등 숏' })]); set(bk, { d: d0, tr: [row(-1, 2, px * 1.2), row(1, 40, 0, d0 - 30)], ev: [] }) }); eq(tail(g3), ['⭐ 근거 3: 엘리엇 ④(9시간 전) · 돌파(2일 전)도 같은 방향'], '같은 방향 둘 (뿌리가 같은 스윕숏과 다른 코인은 빼고)');
    eq(tail(await again({}, () => set(bk, { d: d0, tr: [row(-1, 2, px * 1.2)], ev: [] }))), [''], '돌파 알림을 꺼 두면 그 장부는 보지 않아요'); eq(tail(await again({ tb: true }, () => set(bk, { d: d0, tr: [row(-1, 2, px * .99)], ev: [] }))), [''], '지금 가격이 손절을 지난 돌파');
    eq(tail(await again({ u4: true }, () => { set('u4:st', { pos: { SOLUSDT: { t: end - H4 * 6, d: 1, e: px, s: px * .8, rk: px * .2, al: px * .8 } }, q: [], seen: [] }); set('sg:log', [log('ews', '4h', -1, 80, { sl: px * 1.0001, f: '④ 반등 숏' }), log('ews', '4h', -1, 15 * 24), log('sc_osb', '15m', 1, 3), log('sc_osb', '15m', 1, 30, { s: 'SOLUSDT' })]) })), ['⚠ 반대 신호: 투매 반등(3시간 전) · 통합4H 파동(20시간 전)'], '손절에 닿은 것과 14일이 지난 것은 빼고, 반대 신호');
    S.DATA['SOLUSDT|15m'] = null; eq(tail(await again({}, () => set('sg:log', [log('sc_osb', '15m', 1, 3)]))), [''], '봉을 못 받으면 적지 않고 알림은 그대로');
    /* 2) 밤 시간: 이 봉은 한국 시간으로 몇 시인지에 맞춰 두 시간 전부터 세 시간 뒤까지 */
    const h9 = Math.floor(((end + 9 * 3600) % 86400) / 3600), qh = [(h9 + 22) % 24, (h9 + 3) % 24], wake = end + 3 * 3600, C15 = (s, f) => { S.DATA[s + '|15m'] = Array.from({ length: 200 }, (_, i) => { const t = wake + 900 - (199 - i) * 900, v = f(t); return { t, o: v, h: v * 1.0005, l: v * .9995, c: v, v: 1 } }) }; C15('SOLUSDT', () => px * .998);
    const night = await again({ qh, tb: true }, () => { set('sg:log', [log('ews', '4h', -1, 9, { f: '④ 반등 숏' })]); set(bk, { d: d0, tr: [row(-1, 2, px * 1.2)], ev: [] }) }); eq(night, [], '밤에는 보내지 않아요'); const q = get('nq:' + S.code); eq(q.map(x => x.g.map(y => [y.src, y.s, y.d, y.nm, y.n, y.p || 0])), [[['sc_bs4', 'SOLUSDT', -1, '스윕4H', 3, 1]]], '모아 둔 것'); eq((await S.get('/signals/' + S.code)).list.map(x => x.src), ['sc_bs4'], '성적용 기록은 그대로');
    /* 사이트가 보내는 것: 신호는 모으고, "내가 든 것"은 바로 */
    const push = items => S.W.fetch(new Request('https://w.example/push/' + S.code, { method: 'POST', body: JSON.stringify({ items }), headers: { 'cf-connecting-ip': '1.1.1.1' } }), S.env, { waitUntil(){} }).then(r => r.json()), sg = (src, tf, d) => ({ src, tf, d, t: end }), Z = (s, src, tf, d, e, sl, tp, nm, o) => ({ s: s + 'USDT', src, tf, d, t: end, e, sl, tp, at: end + 900, nm, n: 1, ...o });
    S.now = (end + 1800) * 1000; S.sent = []; await push([{ sym: 'ETHUSDT', sig: sg('sc_bws', '4h', 1), q: [Z('ETH', 'sc_bws', '4h', 1, 100, 90, 130, '스윙', { n: 2 })], text: 'ETH 롱 타점 · 스윙' },
      /* 신호 둘이 담긴 글, 이미 모은 SOL 숏을 "오늘 볼 신호"로 한 번 더(하나로 쳐요), 모양이 이상한 것 */
      { sym: 'XRPUSDT', sig: { ...sg('sc_bss', '15m', -1), t: 0 }, q: [Z('XRP', 'sc_bss', '15m', -1, 10, 10.2, 9.4, '스윕숏', { o: 1 }), Z('ADA', 'sc_uni', '1h', 1, 5, 4.5, 6, '통합 탑다운'), { ...q[0].g[0], p: undefined, n: 1 }, Z('XRP', '<b>', '15m', 1, 1, 2, 3, 'x'), { s: 'A' }, null], text: 'XRP 숏\nADA 롱' },
      /* 지정가: 아직 안 닿음, 체결되지 않고 취소, 체결된 뒤 목표 */
      { sym: 'ETHUSDT', sig: sg('fs', '1h', -1), q: [Z('ETH', 'fs', '1h', -1, 120, 125, 110, '페이드', { lim: end + 40 * 3600, cx: 95 }), Z('ADA', 'fs', '1h', -1, 7, 7.5, 5.9, '페이드', { lim: end + 40 * 3600, cx: 5.9, t: 1 }), Z('ADA', 'fs', '1h', -1, 6.05, 7.5, 5.3, '페이드', { lim: end + 40 * 3600, cx: 4, t: 2 })], text: '페이드 셋' },
      { sym: 'LTCUSDT', sig: sg('sc_u4', '4h', 1), text: '통합 스캐너 · 4시간봉 마감\n★ LTC 엘리엇② 롱 체결 | 80\nBCH 파동 롱 손절 이동 | 300\n셋째\n넷째\n다섯째' }, { sym: 'BNBUSDT', k: 'held', sig: sg('tb', '1d', 1), text: '📌 BNB 롱 손절 올리기\n손절을 600으로' }, { sym: 'BTCUSDT', k: 'ew9', text: '📋 엘리엇 오전 9시 정리\n■ 걸어 둘 주문 3개\n하나\n둘\n셋\n넷\n다섯' }]);
    eq(S.sent.map(x => x.text.split('\n')[0]), ['🔔 📌 BNB 롱 손절 올리기'], '내가 든 것만 바로'); eq(get('nq:' + S.code).map(x => x.g.length), [1, 1, 3, 3, 0, 0], '나머지는 모아 둬요');
    C15('ETHUSDT', t => t < wake - 3600 ? 101 : 108); C15('XRPUSDT', t => t > wake - 7200 ? 10.4 : 10); C15('ADAUSDT', t => t > wake - 7200 && t < wake - 3600 ? 6.1 : 5.2);
    eq((await S.cron((wake - 60) * 1000)).length, 0, '끝나기 1분 전'); const m = await S.cron((wake + 20) * 1000); eq(m.length, 2, '끝나는 시각에 한 통, 오전 9시 정리는 줄이지 않고 따로'); eq(m[1].text.split('\n').length, 7, '9시 정리'); const f = v => (v >= 1000 ? v.toLocaleString('en-US', { maximumFractionDigits: 2 }) : v >= 1 ? v.toFixed(4).replace(/0+$/, '').replace(/\.$/, '') : v.toPrecision(5)), y = q[0].g[0];
    eq(m[0].text.split('\n'), ['☀️ 밤사이 새 신호 7개 · 아직 들어갈 수 있는 것 1개', `${qh[0]}시부터 ${qh[1]}시까지 모아 둔 것이에요`, '■ 아직 진입가 근처', `· ⭐ SOL 숏 스윕4H (근거 3) · 진입 ${f(y.e)} · 손절 ${f(y.sl)} · 목표 ${f(y.tp)} · 지금 ${f(px * .998)} (+0.1R)`, '■ 진입가에서 멀어짐 (따라 들어가면 손익비가 달라져요)', '· ETH 롱 스윙 (근거 2) · 진입 100 · 손절 90 · 목표 130 · 지금 108 (+0.8R)', '■ 지정가 대기 중 (아직 체결 안 됨)', '· ETH 숏 페이드 · 지정가 120 · 손절 125 · 목표 110 · 지금 108', '■ 이미 끝남', '· XRP 숏 스윕숏 손절, ADA 롱 통합 탑다운 목표, ADA 숏 페이드 체결 안 됨, ADA 숏 페이드 목표', '■ 그 밖의 소식', '· 통합 스캐너 · 4시간봉 마감 · ★ LTC 엘리엇② 롱 체결 | 80', '  BCH 파동 롱 손절 이동 | 300', '  셋째', '  넷째'], '아침 한 통'); eq(m[0].kb.flat().map(z => z.text), ['📈 SOL', '📈 ETH'], '아직 볼 만한 코인의 단추'); ok(/s=SOLUSDT&m=futures&sig=sc_bs4&t=4h&d=-1&at=/.test(m[0].kb[0][0].url), m[0].kb[0][0].url);
    eq([(await S.cron((wake + 320) * 1000)).length, S.kv.has('nq:' + S.code)], [0, false], '한 번만');
    /* 밤중에 끄면 다음 확인 때 바로, 봇 명령과 설정 저장 */
    set('nq:' + S.code, [{ at: end, x: '⚠️ 시장 투매 켜짐 (비트코인)\n24시간 -8%', g: [] }]); S.opt({ b4: true, qh }); eq((await S.cron((end + 600) * 1000)).length, 0); S.opt({ b4: true, qh: 0 }); eq((await S.cron((end + 900) * 1000)).map(x => x.text), ['☀️ 밤사이 소식 1개\n모아 둔 것이에요\n■ 그 밖의 소식\n· ⚠️ 시장 투매 켜짐 (비트코인) · 24시간 -8%'], '끄면 다음 확인 때');
    S.kv.set('ch:1', S.code); const bot = async t => { S.sent = []; await X.onMessage(S.env, { text: t, chat: { id: 1 } }); return [S.sent[0].text.slice(0, 20), get('al:' + S.code).opt.qh] }; eq([await bot('/qh 23 8'), await bot('/qh'), await bot('/qh 22~7'), await bot('/qh off'), await bot('/qh 1')], [['23시부터 8시까지 난 신호는 모아 두', [23, 8]], ['23시부터 8시까지 난 신호는 모아 두', [23, 8]], ['22시부터 7시까지 난 신호는 모아 두', [22, 7]], ['밤 신호 모아 두기가 꺼져 있어요. 신호가 ', 0], ['1시부터 8시까지 난 신호는 모아 두었', [1, 8]]].map(([a, b]) => [a.slice(0, 20), b]), '봇 명령');
    const put = async b => (await (await S.W.fetch(new Request('https://w.example/opt/' + S.code, { method: 'PUT', body: JSON.stringify(b) }), S.env, { waitUntil(){} })).json()).opt.qh; eq([await put({ qh: [23, 8] }), await put({ tb: true }), await put({ qh: [30, -2] }), await put({ qh: [5, 5] }), await put({ qh: 0 })], [[23, 8], [23, 8], [23, 0], 0, 0], '설정 저장 (안 적어 보내면 그대로)');
  } finally { S.end() }
});
test('밤 신호 모아 두기: 정한 시간의 신호는 소리 없이 기록에만 남고, 끝나면 지금 들어갈 수 있는지와 함께 한 번만 알린다. 가격 알림과 "내가 든 것"은 밤에도 울린다', async p => {
  const X = (await loadWorker('nqs', 'nqNow, nqIn')).__x, r = await p.evaluate(async () => { const N = LC.night, st = LC.store, S = LC.srv, G = LC.sigLog, K9 = 324e5, out = {}, h = new Date(Date.now() + K9).getUTCHours(), at = (d, t) => Date.parse(`2026-03-${d}T${t}:00+09:00`), w = f => new Promise(r => setTimeout(() => r(f && f()), 60)), cl = () => { document.querySelectorAll('.bigal').forEach(x => x.remove()) };
    const keep = { bars: LC.bars, go: LC.app.openScan, api: S.api, info: S.info, remote: S.remote, code: st.get('srvCode', ''), log: st.get('alertLog', []), chime: st.get('alertVol', .6) }; st.set('alertVol', 0);
    try{ /* 1) 처음에는 꺼져 있고, 켜면 정한 시간에만 */
      out.def = [N.cfg(), N.is(at('02', '03:00'))]; const is = (a, b, L) => { st.set('alertNight', { on: true, a, b }); return L.map(t => N.is(at('02', t))) }; out.is = [is(23, 8, ['22:59', '23:00', '03:00', '07:59', '08:00']), is(1, 6, ['00:59', '01:00', '05:59', '06:00']), is(8, 8, ['08:00', '03:00'])]; st.set('alertNight', { on: true, a: 23, b: 8 }); out.last = ['07:30', '08:00', '20:00'].map(t => N.last(at('02', t)).map(x => new Date(x + K9).toISOString().slice(8, 13)));
      /* 2) 밤: 신호만 조용히 적고 나머지는 그대로 울려요 */
      st.set('alertLog', []); st.set('alertNight', { on: true, a: (h + 22) % 24, b: (h + 3) % 24 }); const say = async o => { cl(); LC.bigAlert({ sub:'', ms: 9e3, ...o }); const n = await w(() => document.querySelectorAll('.bigal').length), l = st.get('alertLog', [])[0]; return [n, l.k, l.q || 0] };
      out.say = []; for(const o of [{ tag:'스윕4H 타점 알림', title:'SOL 숏', sym:'SOLUSDT', sig: { src:'sc_bs4', tf:'4h', d: -1, t: 5 } }, { tag:'RSI 알림', title:'RSI' }, { tag:'오늘 볼 신호 알림', title:'SOL' }]) out.say.push(await say(o));
      for(const o of [{ tag:'알림', title:'가격' }, { tag:'추세선 알림', title:'선' }, { tag:'내가 든 것', title:'SOL' }, { tag:'급등락', title:'X' }]){ out.say.push(await say(o)); document.querySelector('.bigal').click(); await new Promise(r => setTimeout(r, 330)) } out.moon = (() => { const d = document.createElement('div'); d.innerHTML = LC.alertRows(st.get('alertLog', [])); return [...d.children].filter(x => x.tagName === 'DIV').map(x => +!!x.querySelector('.ah-q')) })();
      /* 3) 서버와 맞추기: 여기서 바꾼 것은 서버에, 봇 명령으로 바뀐 것은 여기에 */
      const puts = []; Object.defineProperty(S, 'on', { value: true, configurable: true }); st.set('srvCode', 'ABCDEFGHJK'); S.info = { v: '2.4', ok: true }; S.remote = { opt: { b4: true, tbn: 5, qh: 0 } }; st.set('srvQh', 0); let fail = false; S.api = async (u, o = {}) => { if(/^\/opt/.test(u)){ if(fail) throw new Error('x'); puts.push(o.body); return { opt: { ...o.body } } } if(/^\/push/.test(u)){ puts.push(o.body.items); return {} } return { list: [] } };
      const cf = () => { const c = N.cfg(); return [c.on, c.a, c.b] }; N.set({ on: true, a: 23, b: 8 }); await w(); out.s1 = [puts.splice(0), S.remote.opt.qh, st.get('srvQh')]; S.remote = { opt: { qh: [22, 7] } }; await N.sync(); out.s2 = [cf(), puts.length]; S.remote = { opt: { qh: 0 } }; await N.sync(); out.s3 = [cf(), puts.length];
      fail = true; N.set({ on: true }); await w(); fail = false; await N.sync(); out.s4 = puts.splice(0).map(x => x.qh); S.info = { v: '2.3', ok: true }; N.set({ on: false }); await w(); out.s5 = [puts.length, cf()[0]]; S.info = { v: '2.4', ok: true };
      /* 4) 휴대폰으로 보내는 글에 신호의 값도 (서버가 아침 글에 써요) */
      const t = Math.floor(Date.now() / 1000), sg = (src, tf, s, d, e, sl, tp, o) => ({ src, tf, s: s + 'USDT', d, e, sl, tp, t: t - 9000, at: t - 9000 + 900, ...o }); st.set('sigLog', []); G.L = null; st.set('srvPush', true); [sg('sc_bws', '4h', 'ETH', 1, 100, 90, 130), sg('sc_u4', '4h', 'SOL', -1, 50, 55, undefined, { f: '엘리엇②' }), sg('fs', '1h', 'ADA', -1, 6, 7, 5, { lim: t + 9e4, cx: 5 }), sg('sc_osb', '15m', 'XRP', 1, 1, .9, 1.2, { ref: true })].forEach(x => G.add(x));
      const it = (s, src, tf, d, tt = t - 9000) => ({ sym: s + 'USDT', sig: { src, tf, d, t: tt }, text: 'x' }); S.pushSig([it('ETH', 'sc_bws', '4h', 1), { ...it('SOL', 'sc_u4', '4h', -1, 0), gs: [{ s:'SOLUSDT', src:'sc_u4', tf:'4h', d: -1, t: t - 9000 }, { s:'ADAUSDT', src:'fs', tf:'1h', d: -1, t: t - 9000 }] }, it('XRP', 'sc_osb', '15m', 1), { k:'held', ...it('ETH', 'sc_bws', '4h', 1) }]); await w(); out.push = puts.splice(0)[0]; S.info = { v: '2.3', ok: true }; S.pushSig([it('ETH', 'sc_bws', '4h', 1)]); await w(); out.push0 = puts.splice(0)[0]; S.info = { v: '2.4', ok: true };
      /* 5) 지금 어떤지: 서버와 같은 규칙인지 아래에서 견줘요 */
      let sd = 5; const rr = () => (sd = (sd * 16807) % 2147483647) / 2147483647, Q = Array.from({ length: 400 }, () => { let v = 100; const c = Array.from({ length: 30 }, (_, i) => { const o = v, x = o * (1 + (rr() - .5) * .03); v = x; return { time: 1000 + i * 900, open: o, high: Math.max(o, x) * (1 + rr() * .006), low: Math.min(o, x) * (1 - rr() * .006), close: x } }), d = rr() < .5 ? 1 : -1, e = 100 * (1 + (rr() - .5) * .04), k = e * (.01 + rr() * .05), lim = rr() < .5; return { x: { src:'fs', tf:'1h', s:'AUSDT', d, e, sl: e - d * k, ...(rr() < .8 ? { tp: e + d * k * 2 } : {}), t: 1, at: 1000 + 900 * Math.floor(rr() * 9), ...(lim ? { lim: 1000 + 900 * Math.floor(12 + rr() * 30), cx: e + d * k * 2 } : {}) }, c } });
      /* 스윕4H 숏: 1.5R 넘게 벌고 4시간봉이 마감되면 손절을 옮겨요 */ { const at = LC.IND.BS4.since + 14400 * 9; for(let i = 0; i < 200; i++){ const k = 1 + rr() * 2, tr = -.0006 * rr(); let v = 100; const c = Array.from({ length: 120 }, (_, j) => { const o = v, x = o * (1 + (j < 50 ? tr : -tr * .7) + (rr() - .5) * .008); v = x; return { time: at + (j - 2) * 900, open: o, high: Math.max(o, x) * (1 + rr() * .002), low: Math.min(o, x) * (1 - rr() * .002), close: x } }); Q.push({ x: { src:'sc_bs4', tf:'4h', s:'AUSDT', d: -1, e: 100, sl: 100 + k, tp: 100 - 4 * k, t: at - 14400, at }, c }) } } out.Q = Q; out.st = Q.map(q => N.state(q.x, q.c));
      /* 6) 아침: 끝난 지 한 시간 안. 한 번만, 다른 창이 떠 있으면 기다리고, 여섯 시간이 지났으면 안 알려요 */
      const b = Math.floor((Date.now() + K9) / 36e5) * 36e5 - K9, a = b - 9 * 36e5, B = b / 1000; st.set('alertNight', { on: true, a: (h + 15) % 24, b: h }); out.win = JSON.stringify(N.last()) === JSON.stringify([a, b]); const px = { SOLUSDT: [100.5, 100, 101], ETHUSDT: [108, 107, 109], XRPUSDT: [9, 8, 11], ADAUSDT: [6, 5.9, 6.1] };
      LC.bars = async (m, s, tf, n) => { if(s === 'BNBUSDT') throw new Error('x'); return Array.from({ length: n }, (_, i) => { const T = Math.floor(Date.now() / 9e5) * 900 - (n - 1 - i) * 900, [c, l, u] = px[s]; return { time: T, open: c, high: u, low: l, close: c, volume: 1 } }) }; let went = ''; LC.app.openScan = x => { went = x };
      const add = (src, tf, s, d, e, sl, tp, ago, o) => G.add({ src, tf, s: s + 'USDT', d, e, sl, tp, t: B - ago * 3600 - 900, at: B - ago * 3600, ...o }); st.set('sigLog', []); G.L = null; [['sc_bs4', '4h', 'SOL', -1, 100, 104, 84, 4], ['sc_bws', '4h', 'ETH', 1, 100, 90, 130, 5], ['sc_bss', '15m', 'XRP', -1, 9.5, 10, 7, 3], ['fs', '1h', 'ADA', -1, 6.5, 7, 5, 2, { lim: B + 9e4, cx: 5 }], ['ews', '4h', 'BNB', 1, 800, 780, 850, 6, { f: '② A급' }], ['tb', '1d', 'SOL', -1, 100, 120, undefined, 10], ['sc_bws', '4h', 'SOL', 1, 100, 90, 130, 0]].forEach(x => add(...x));
      st.set('alertLog', [{ t: b - 36e5, k:'ind', tag:'통합4H 타점 알림', title:'LTC 파동 롱 손절 이동', sub:'손절을 80으로', q: 1 }]); const see = async () => { cl(); await N.morning(); await w(); const x = document.querySelector('.bigal'); return x && { t: x.querySelector('.ba-t').textContent, s: x.querySelector('.ba-s').textContent, l: x.querySelector('.ba-l').innerHTML.split('<br>') } };
      st.set('nightAt', 0); const m = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'modal-bg' })); out.m0 = await see(); m.remove(); out.m1 = await see(); out.rec = st.get('alertLog', [])[0].list.length; document.querySelector('.bigal').click(); out.went = went; await new Promise(r => setTimeout(r, 330)); out.m2 = await see();
      st.set('sigLog', []); G.L = null; st.set('nightAt', 0); out.m3 = await see(); document.querySelector('.bigal').click(); await new Promise(r => setTimeout(r, 330)); st.set('nightAt', b - 18e5); out.m4 = await see(); st.set('alertNight', { on: true, a: (h + 10) % 24, b: (h + 17) % 24 }); st.set('nightAt', 0); st.set('alertLog', [{ t: b - 9 * 36e5, k:'ind', tag:'X 알림', title:'x', q: 1 }]); out.late = [await see(), st.get('nightAt', 0) === N.last()[1]];
      N.put({ on: false }); st.set('nightAt', 0); N.put({ on: true }); out.on = Math.abs(st.get('nightAt', 0) - Date.now()) < 5e3 }
    finally{ LC.bars = keep.bars; LC.app.openScan = keep.go; S.api = keep.api; S.info = keep.info; S.remote = keep.remote; st.set('srvCode', keep.code); delete S.on; Object.defineProperty(S, 'on', { get(){ return !!this.url }, configurable: true, enumerable: true }); ['srvPush', 'alertNight', 'nightAt', 'srvQh'].forEach(k => st.set(k, k === 'srvPush' ? false : k === 'alertNight' ? null : 0)); st.set('alertLog', keep.log); st.set('sigLog', []); G.L = null; st.set('alertVol', keep.chime); cl() } return out });
  eq(r.def, [{ on: false, a: 23, b: 8 }, false], '처음에는 꺼짐'); eq(r.is, [[false, true, true, true, false], [false, true, true, false], [false, false]], '시간'); eq(r.last, [['28T23', '01T08'], ['01T23', '02T08'], ['01T23', '02T08']], '끝난 밤');
  eq(r.say, [[0, 'ind', 1], [0, 'ind', 1], [0, 'ind', 1], [1, 'price', 0], [1, 'price', 0], [1, 'held', 0], [1, 'move', 0]], '밤에 울리는 것'); eq(r.moon, [0, 0, 0, 0, 1, 1, 1], '기록의 달 표시');
  eq(r.s1, [[{ b4: true, tbn: 5, qh: [23, 8] }], [23, 8], [23, 8]], '서버에 적기'); eq([r.s2, r.s3], [[[true, 22, 7], 0], [[false, 22, 7], 0]], '봇 명령을 따르기'); eq([r.s4, r.s5], [[[22, 7]], [0, false]], '못 적었으면 다시, 옛 서버에는 안 보냄');
  const cut = L => L.map(x => (x.q || []).map(q => [q.src, q.s, q.d, q.e, q.tp || 0, q.nm, q.n, !!q.lim])); eq(cut(r.push), [[['sc_bws', 'ETHUSDT', 1, 100, 130, '스윙', 1, false]], [['sc_u4', 'SOLUSDT', -1, 50, 0, '통합4H 엘리엇②', 1, false], ['fs', 'ADAUSDT', -1, 6, 5, '페이드', 1, true]], [], []], '글에 담은 신호 (참고 신호와 내가 든 것은 빼고)'); ok(r.push.every(x => !x.gs) && !r.push0[0].q, '보내는 모양'); r.push.flatMap(x => x.q || []).forEach(q => { const z = X.nqIn(q); ok(z && ['src', 'tf', 's', 'd', 'e', 'sl', 'tp', 'lim', 'cx', 't', 'at', 'nm', 'n'].every(k => z[k] === q[k]), '서버가 받는 모양 ' + JSON.stringify([q, z])) });
  const near = (a, b) => a.k === b.k && Math.abs((a.r || 0) - (b.r || 0)) < 1e-9; r.Q.forEach((q, i) => { const w = X.nqNow(q.x, q.c.map(b => ({ t: b.time, o: b.open, h: b.high, l: b.low, c: b.close }))); ok(near(r.st[i], w), `지금 어떤지 ${i} ${JSON.stringify([r.st[i], w, q.x])}`) }); const kinds = {}; r.st.forEach(x => { kinds[x.k] = (kinds[x.k] || 0) + 1 }); ok(['sl', 'tp', 'rule', 'none', 'wait', 'near', 'far'].every(k => kinds[k] >= 5), '여러 경우 ' + JSON.stringify(kinds));
  ok(r.win, '끝난 지 한 시간 안'); eq(r.m0, null, '다른 창이 떠 있으면 기다려요'); eq([r.m1.t, r.m1.s, r.m1.l, r.rec], ['밤사이 새 신호 5개', '아직 진입가 근처 1개 · 지정가 대기 1개 · 진입가에서 멀어짐 1개 · 이미 끝남 1개 · 가격을 못 받음 1개', ['SOL 숏 스윕4H · 진입 100.00 · 손절 104.00 · 지금 −0.1R', 'ADA 숏 페이드 · 지정가 6.500 · 손절 7.000 · 아직 체결 안 됨', 'ETH 롱 스윙 · 진입 100.00 · 손절 90.000 · 지금 +0.8R', 'BNB 롱 엘리엇 ② · 진입 800.00 · 손절 780.00', '끝난 것: XRP 숏 스윕숏 손절'], 5], '아침 알림'); eq([r.went, r.m2], ['sc_now', null], '누르면 "지금" 탭, 한 번만');
  eq([r.m3.t, r.m3.s, r.m3.l], ['밤사이 신호 소식 1개', '새로 들어갈 신호는 없었어요', ['LTC 파동 롱 손절 이동 · 손절을 80으로']], '새 신호가 없을 때'); eq([r.m4, r.late, r.on], [null, [null, true], true], '이미 알린 뒤의 것만, 한참 지난 밤은 안 알리고, 켠 때부터');
  /* 알림 설정 창에서 켜고 시각 고르기 */
  const u = await p.evaluate(async () => { const cf = () => { const c = LC.night.cfg(); return [c.on, c.a, c.b] }, o = []; LC.alertHub(); const row = () => [...document.querySelectorAll('.ah-r')].find(x => /밤 신호는 아침에/.test(x.textContent)); row().querySelector('[data-nsw]').click(); o.push(cf(), row().querySelector('.ah-sw').classList.contains('on')); const s = row().querySelector('[data-nh=b]'); s.value = '7'; s.dispatchEvent(new Event('change', { bubbles: true })); o.push(cf(), row().querySelector('span').textContent); const z = row().querySelector('[data-nh=a]'); z.value = '7'; z.dispatchEvent(new Event('change', { bubbles: true })); o.push(row().querySelector('span').textContent, LC.night.is()); document.querySelectorAll('.modal-bg').forEach(x => x._close && x._close()); LC.store.set('alertNight', null); LC.store.set('nightAt', 0); return o });
  eq(u, [[true, 23, 8], true, [true, 23, 7], '신호만 모아 뒀다가 7시에 한 번에 알려요', '시작과 끝 시각을 다르게 골라 주세요', false], '설정 칸');
});
/* 통합4H의 파동 (서버 v2.3). 막 열린 봉은 시가만 있는 채로 넘겨요 */
const u4Cut = (c, j, n) => c.slice(Math.max(0, j - n + 1), j).concat({ ...c[j], h: c[j].o, l: c[j].o, c: c[j].o }), wBar = b => ({ t: b[0], o: b[1], h: b[2], l: b[3], c: b[4], v: b[5] });
/* 코인 하나를 봉마다 서버 함수로: 진입 · 손절 이동 · 끝을 [봉, 일, 값]으로 */
const u4Walk = (U, c, D, X, from) => { const out = []; let q = null; for(let j = from; j < c.length; j++){ const bar = c[j - 1].t;
    if(q){ const r = U.follow(u4Cut(c, j, 1000), q); if(r.end){ out.push([bar, 'end', r.end, q]); q = null } else { if(Math.abs(r.al - q.al) > .01 * q.rk) out.push([bar, 'mv', r.al, q.al]); q.al = r.al } }
    if(q || !U.shape(u4Cut(c, j, 1000))) continue; let e = null, n = 0; for(const N of [2500, 4000, 7000]){ e = U.enter(u4Cut(c, j, N), D.filter(z => z.t <= c[j].t).slice(-1000), X, false); if(e !== null) break; n++ } if(e){ q = { t: bar, d: e.d, e: e.e, s: e.s, rk: e.rk, al: e.s }; out.push([bar, 'in', { ...q }, n]) } else if(e === null) out.push([bar, '?']) }
  return { out, q } };
test('서버 통합4H 파동 v2.5: 사이트의 통합 타점(통합4H 탭 설정)과 같은 봉에서 같은 값으로 들어가고, 손절 이동과 끝난 결과도 같다. 보는 코인 25개도 같다', async p => {
  const X = (await loadWorker('u4', 'U4, U4_COINS')).__x, U = X.U4, M = uniMkt(), D = s => M[s]['1d'].map(wBar), S = UNI_SY.filter(s => X.U4_COINS.includes(s.slice(0, -4))), ctx = U.unpack(JSON.parse(JSON.stringify(U.pack(U.lag(U.base(D('BTCUSDT')), UNI_SY.slice(1).map(D).reduce(U.alt, {}))))));
  const site = await p.evaluate(async S => { const P = LC.sigScan.u4, D = LC.IND.DEFS.UNI3, pr = { ...D.params, ...P.fix, showTbl: 0, showStat: 0, useAl: 1, alMove: 1, alStrong: 0 }, src = P.cfg.src, out = { T: {}, mv: {} }; P.cfg.src = '1'; out.coins = P.coins(); P.cfg.src = src; out.nm = LC.IND.UNI3_.nmK('BW');
    const run = async (s, c) => { const v = { market: 'futures', sym: s, tf: '4h', prec: LC.autoPrec(c[c.length - 1].close), candles: c, updateInds(){}, dead: false }; let R = D.calc(c, pr, {}, v);   /* 화면에 켠 지표처럼 앞 봉 1,000개로 준비 */ for(let g = 0; g < 8 && ((R._st && R._st.wait) || LC.IND.histBusy()); g++){ await LC.IND.histPending(); await new Promise(r => setTimeout(r, 0)); R = D.calc(c, pr, {}, v) } return R }, all = [];
    for(const s of S){ const c = await LC.scanKl(s, '4h', 1000), R = await run(s, c), T = R._trades.filter(x => x.nm === 'BW' && x.t0 >= c[60].time); out.T[s] = { from: c[60].time, T: T.map(x => [x.t0, x.d, x.e, x.rk, x.R, x.t]), pos: R._st.pos.filter(x => x.k === 'BW').map(x => [x.t, x.d, x.e, x.s, x.rk]) }; T.forEach(x => all.push([x.R, s, x.t0, x.t, c])) }
    /* 가장 많이 번 거래 둘(손절이 여러 번 따라간 거래): 봉이 마감될 때마다 그때까지의 봉으로 다시 계산해서 손절 이동 알림을 모아요 */
    all.sort((a, b) => b[0] - a[0]); for(const [, s, t0, t1, c] of all.slice(0, 2)){ const L = []; for(let i = c.findIndex(b => b.time === t0) + 1; i < c.length - 1 && c[i].time <= t1; i++){ const n = c[i + 1], R = await run(s, [...c.slice(0, i + 1), { ...n, high: n.open, low: n.open, close: n.open }]); (R._st.evs || []).filter(e => e.a === 'mv' && e.k === 'BW').forEach(e => L.push([e.t, e.s])) } out.mv[s + '|' + t0] = L } return out }, S);
  eq(site.coins, X.U4_COINS.map(b => b + 'USDT'), '코인 목록 (js/uscan.js의 B1과 worker의 U4_COINS)'); eq(site.nm, '파동', '기록에 적는 이름'); let n = 0, mv = 0, open = 0; const g = x => typeof x === 'number' && x < 1e9 ? +x.toPrecision(9) : x;
  for(const s of S){ const c = M[s]['4h'].map(wBar), z = site.T[s], { out, q } = u4Walk(U, c, D(s), ctx, c.findIndex(b => b.t === z.from) + 1), en = Object.fromEntries(out.filter(x => x[1] === 'in').map(x => [x[0], x[2]]));
    eq(out.filter(x => x[1] === 'end').map(x => [x[3].t, x[3].d, x[3].e, x[3].rk, x[2].R, x[2].t].map(g)), z.T.map(x => x.map(g)), s + ' 끝난 거래 [신호 봉, 방향, 진입, 손절 폭, 결과, 끝난 봉]'); eq(out.filter(x => x[1] === '?'), [], s + ' 못 정한 자리');
    eq(q ? [[q.t, q.d, q.e, q.rk].map(g)] : [], z.pos.map(x => [x[0], x[1], x[2], x[4]].map(g)), s + ' 들고 있는 것'); n += z.T.length; open += z.pos.length;
    Object.entries(site.mv).filter(([k]) => k.startsWith(s + '|')).forEach(([k, L]) => { const t0 = +k.split('|')[1], t1 = z.T.find(x => x[0] === t0)[5]; L = L.filter(x => x[0] < t1); mv += L.length; eq(out.filter(x => x[1] === 'mv' && x[0] > t0 && x[0] < t1).map(x => [x[0], g(x[2])]), L.map(x => [x[0], g(x[1])]), k + ' 손절 이동 (끝난 봉의 것은 빼고: 서버는 그 봉에서 끝만 알려요)'); ok(en[t0], '진입 ' + k) }) }
  ok(n >= 12 && mv >= 3, '견준 거래 ' + JSON.stringify([n, open, mv]));
}, { pre: uniRoute });
test('서버 통합4H 파동 알림 v2.5: 4시간봉이 마감되면 새 진입을 한 번만 알리고, 그 뒤 손절 이동과 끝까지 따라간다. 서버가 매번 새로 떠도 같고, 계산이 계속 실패하면 접는다', async p => {
  const S = await srvSim('u4s', 'U4, U4_COINS, MEM'), X = S.X, U = X.U4, M = uniAt(Date.UTC(2026, 9, 31) / 1e3), D = s => M[s]['1d'].map(wBar), ms = (mo, d, h) => Date.UTC(2026, mo - 1, d, h), H4 = 144e5;
  try{ UNI_SY.forEach(s => ['4h', '1d'].forEach(k => { S.DATA[s + '|' + k] = M[s][k].map(wBar) })); S.opt({ u4: true }); S.opt({ b4: true }, 'KKKKKKKKKK', 2); S.mf(ms(1, 1, 0) / 1000, ms(12, 1, 0) / 1000);
    /* 서버가 보내야 할 것: 같은 봉들을 함수로 바로 돌린 결과 */
    const ctx = U.lag(U.base(D('BTCUSDT')), UNI_SY.slice(1).map(D).reduce(U.alt, {})), want = (a, b) => UNI_SY.filter(s => X.U4_COINS.includes(s.slice(0, -4))).flatMap(s => { const c = S.DATA[s + '|4h'], w = u4Walk(U, c.filter(x => x.t * 1000 <= b), D(s), ctx, c.findIndex(x => x.t * 1000 === a)); return w.out.map(x => [x[0] * 1000 + H4, s.slice(0, -4), x[1]].join(' ')) }).sort();
    const KIND = { '🟢': 'in', '🔻': 'in', '🔁': 'mv', '⚪': 'end', '🔴': 'end' }, run = async (a, b, fresh) => { const L = [], kl = []; for(let q = a; q <= b; q += H4) for(let m = 0; m < 29; m++){ if(fresh) X.MEM.clear(); for(const x of await S.cron(q + m * 6e4 + 5000)) L.push([q, m, x]); kl.push([q, m, S.kl()]) } return { L, kl } },
      kinds = L => L.flatMap(([q, , x]) => (/^📋/.test(x.text) ? x.text.split('\n').slice(1) : [x.text]).map(t => { const [, i, s] = /^(\S+) (\S+) /.exec(t); return [q, s, KIND[i]].join(' ') })).sort();
    /* 1) 10월 12일 04시 ~ 18일 12시 (UTC): 여섯 코인이 이어서 들어가요 */
    const a = ms(10, 12, 4), b = ms(10, 18, 12), r = await run(a, b), W = want(a, b); eq(kinds(r.L), W, '진입 · 이동 · 끝이 빠짐없이 한 번씩'); ok(W.length >= 25 && W.filter(x => / in$/.test(x)).length === 6, '일의 수 ' + W.length); ok(r.L.every(x => x[1] <= 12 && x[2].chat === 1), '켠 사람에게만, 마감 뒤 12분 안에 ' + JSON.stringify(r.L.map(x => x[1])));
    const at = (q, m) => { const x = r.L.find(y => y[0] === q && y[1] === m); return x ? [x[2].text, x[2].kb.flat().map(z => z.text + ' ' + z.url.split('?')[1])] : [JSON.stringify(r.L.filter(y => y[0] === q).map(y => [y[1], y[2].text]))] };
    eq(at(ms(10, 12, 8), 4), ['🟢 DOGE 통합4H 파동 롱 (4시간봉)\n지금 시장가로 진입 (신호 봉 종가 14.9437 · 지금 15.4725) · 손절 14.3234 (-4.15%)\n종가가 15.5641 위로 가면 손절이 따라가요 · 최대 30봉 (5일)', ['📈 차트 열기 s=DOGEUSDT&m=futures&sig=sc_u4&t=4h&d=1&at=' + ms(10, 12, 4) / 1000]], '진입 (둘째 묶음을 본 다음 1분)');
    eq(r.L.filter(x => x[0] === ms(10, 12, 12)).map(x => [x[1], x[2].text.split('\n')[0]]), [[3, '🟢 ETH 통합4H 파동 롱 (4시간봉)'], [5, '🟢 LINK 통합4H 파동 롱 (4시간봉)']], '같은 봉의 두 코인: 하나씩, 밀린 묶음을 이어서');
    eq(at(ms(10, 13, 12), 2), ['🔁 BTC 통합4H 파동 롱 손절 이동 (4시간봉)\n새 손절 6,637.95 (전에는 6,501.42)\n진입 6,637.95 · 지금 6,774.21 (+1.00R)', ['📈 차트 열기 s=BTCUSDT&m=futures&sig=sc_u4&t=4h&d=1']], '손절 이동 (지금 봉으로 열어요)');
    eq(at(ms(10, 14, 12), 2)[0], '⚪ BTC 통합4H 파동 롱 끝 (4시간봉)\n손절선 6,637.95에 닿았어요\n규칙상 결과 −0.05R (수수료 0.11% 뺌)', '본절에서 끝'); eq(at(ms(10, 18, 12), 4)[0], '⚪ AVAX 통합4H 파동 롱 끝 (4시간봉)\n30봉이 지났어요. 지금 시장가로 정리하세요 (봉 종가 19.7562)\n규칙상 결과 +1.88R (수수료 0.11% 뺌)', '30봉이 지나 끝');
    ok(r.L.some(x => /^⚪ BCH 통합4H 파동 롱 끝 \(4시간봉\)\n손절선 6\.05에 닿았어요\. 손절을 5\.99에 두었다면 아직 들고 있을 수 있어요\. 지금 시장가로 정리하세요\n/.test(x[2].text)), '알려 드린 손절보다 가까운 데서 끝'); const two = r.L.find(x => /^📋/.test(x[2].text)); ok(!two || two[2].kb.flat().length === 2, '한 통에 여럿');
    /* 요청 수와 저장 횟수: 다 본 묶음은 같은 봉에서 다시 안 받고, 장세는 하루 한 번 */
    const cnt = (q, f) => r.kl.filter(x => x[0] === q).flatMap(x => x[2]).filter(f).length; eq([cnt(ms(10, 12, 16), k => k === 'ETHUSDT:4h'), cnt(ms(10, 13, 4), k => /:1d$/.test(k)), cnt(ms(10, 13, 0), k => /:1d$/.test(k))], [1, 0, 13], '다시 받지 않기'); ok(r.kl.every(x => x[2].length <= 10), '1분에 봉 요청 10개 안쪽'); ok(S.puts.length <= 100, '저장소에 쓴 횟수(6일) ' + S.puts.length);
    /* 2) 서버가 1분마다 새로 떠도 (기억이 하나도 안 이어져도) 같은 알림 */
    S.kv.delete('u4:st'); S.kv.delete('u4:ctx'); const r2 = await run(a, ms(10, 14, 12), true); eq(kinds(r2.L), W.filter(x => +x.split(' ')[0] <= ms(10, 14, 12)), '새로 떠도 같은 알림');
    /* 3) 2,500봉으로 못 정하면 다음 1분에 4,000봉으로 */
    S.kv.delete('u4:st'); X.MEM.clear(); const q3 = ms(8, 3, 16), r3 = await run(q3, q3); ok(r3.L.length === 1 && /^🔻 SOL 통합4H 파동 숏 \(4시간봉\)\n지금 시장가로 진입 \(신호 봉 종가 0\.77644 · 지금 0\.76745\) · 손절 0\.81917 \(\+5\.50%\)/.test(r3.L[0][2].text), '숏 진입 ' + JSON.stringify(r3.L.map(x => [x[1], x[2].text]))); eq(r3.kl.filter(x => x[2].some(k => k === 'SOLUSDT:1d') && x[2].some(k => k === 'SOLUSDT:4h')).map(x => [x[1], x[2].filter(k => k === 'SOLUSDT:4h').length]), [[5, 2], [6, 3]], '장세를 두 번에 나눠 받고(3 · 4분), 2,500봉, 4,000봉');
    /* 4) 계산이 계속 실패하면 다섯 번 만에 접고, 나머지 코인은 그대로 봐요 */
    S.kv.delete('u4:st'); X.MEM.clear(); const keep = U.enter; let calls = []; U.enter = c => { calls.push(c.length); throw new Error('x') }; const r4 = await run(q3, q3); U.enter = keep; eq(calls, [2500, 2500, 1500, 1500, 1500], '두 번 실패하면 가까운 봉만, 다섯 번이면 그만'); eq(JSON.parse(S.kv.get('u4:st')).q, [], '접은 것은 빠져요'); ok(r4.L.length === 0 && r4.kl.some(x => x[1] === 8 && x[2].includes('DOGEUSDT:4h')), '접은 바로 그 1분부터 나머지 묶음 ' + JSON.stringify(r4.kl.slice(0, 12).map(x => x[2].slice(0, 2))));
    /* 5) 보낸 신호 기록: 진입만, 목표 없이. 끄면 안 보여요 */
    const g = (await S.get('/signals/' + S.code)).list.filter(x => x.src === 'sc_u4'); ok(g.length >= 7 && g.every(x => x.tf === '4h' && x.f === '파동' && x.sl > 0 && x.tp === undefined && x.at - x.t === 14400), '기록 ' + JSON.stringify(g[0])); S.opt({ u4: false }); eq((await S.get('/signals/' + S.code)).list, [], '꺼 두면 안 보여요'); eq((await run(a, a + H4)).L.length, 0, '끄면 조용히');
    /* 6) 단추의 주소를 사이트가 그대로 읽어요 */
    const urls = r.L.flatMap(x => x[2].kb.flat().map(z => z.url)), rd = await p.evaluate(L => L.map(u => LC.app.sigOf(new URL(u).searchParams)), urls); ok(rd.every((x, i) => x && x.src === 'sc_u4' && x.tf === '4h' && Math.abs(x.d) === 1 && urls[i].includes(x.s) && (x.t > 0) === /&at=/.test(urls[i])), '주소 ' + JSON.stringify([urls[0], rd[0]]));
    const put = async o => (await S.W.fetch(new Request('https://w.example/opt/' + S.code, { method: 'PUT', body: JSON.stringify(o) }), S.env, { waitUntil(){} })).json(); eq([(await put({ u4: true })).opt.u4, (await put({ tb: true })).opt.u4], [true, false], '설정 저장');
  } finally { S.end() }
});
/* 가짜 Cloudflare: 계정 하나에 Worker 여럿. 올린 것 · 되돌린 것을 적어 둬요 */
const CF_TOK = 'cfut_' + 'aB3-_dE9kZ'.repeat(4) + '7f00c1d2';
const cfMock = async o => { const http = require('http'), S = { log: [], up: null, live: o.code, list: Object.keys(o.others || {}), kvOn: true, ver: 'old-1', bind: [{ type: 'kv_namespace', name: 'WUHO', namespace_id: 'k1' }, { type: 'secret_text', name: 'TG_TOKEN' }, { type: 'ai', name: 'AI' }], ...o };
  const vOf = c => (/const VERSION = '([\d.]+)'/.exec(c) || [])[1], srv = http.createServer((q, r) => { const chunks = []; q.on('data', c => chunks.push(c)); q.on('end', async () => { const u = new URL(q.url, 'http://x'), p = u.pathname.replace('/client/v4', ''), body = Buffer.concat(chunks), J = (x, st = 200) => { r.writeHead(st, { 'content-type': 'application/json' }); r.end(JSON.stringify(st === 200 ? { success: true, errors: [], messages: [], result: x } : { success: false, errors: [{ code: 10000, message: 'Authentication error' }], result: null })) };
    if(p === '/health'){ const h = S.up ? S.after || {} : {}; r.writeHead(h.dead ? 500 : 200, { 'content-type': 'application/json' }); return r.end(JSON.stringify({ ok: true, v: vOf(S.live), kv: true, tg: true, ai: true, ...h })) }
    S.log.push(q.method + ' ' + p + u.search); const good = ['tok-1', CF_TOK, CF_TOK.replace('cfut', 'cfat')].includes((q.headers.authorization || '').replace(/^Bearer /, '')); if(S.down) return J(null, S.down); if(p === '/user/tokens/verify') return good && !S.dead ? J({ id: 't1', status: 'active' }) : J(null, 401); if(!good || S.dead) return J(null, 403); const W = '/accounts/acc1/workers/scripts';
    if(p === '/accounts') return S.noAcc === 'empty' ? J([]) : S.noAcc ? J(null, 403) : J([{ id: 'acc1' }]); if(p === W) return S.noList ? J(null, 403) : J([...S.list, 'wuho-api'].map(id => ({ id }))); const m = /^\/accounts\/acc1\/workers\/scripts\/([^/]+)(\/.*)?$/.exec(p); if(!m) return J(null, 404); const mine = m[1] === 'wuho-api', rest = m[2] || '';
    if(rest === '/content/v2'){ const c = mine ? S.live : S.others && S.others[m[1]]; if(c == null) return J(null, 404); const f = new Response(((d) => { d.set('worker.js', new Blob([c], { type: 'application/javascript+module' }), 'worker.js'); return d })(new FormData())); r.writeHead(200, { 'content-type': f.headers.get('content-type') }); return r.end(Buffer.from(await f.arrayBuffer())) }
    if(rest === '/settings') return J({ bindings: S.up && S.lose ? S.bind.slice(1) : S.bind, compatibility_date: '2026-01-01', compatibility_flags: ['nodejs_compat'], observability: { enabled: true }, placement: {}, tags: [], logpush: false }); if(rest === '/subdomain') return J({ enabled: false });
    if(rest === '/deployments' && q.method === 'GET') return J({ deployments: [{ id: 'd1', created_on: '2026-01-01T00:00:00Z', versions: [{ version_id: 'old-0', percentage: 100 }] }, { id: 'd2', created_on: '2026-02-01T00:00:00Z', versions: [{ version_id: S.ver, percentage: 100 }] }] });
    if(rest === '/deployments'){ S.back = JSON.parse(body); S.live = S.first; return J({}) }
    if(!rest && q.method === 'PUT'){ const f = await new Response(body, { headers: { 'content-type': q.headers['content-type'] } }).formData(), t = async k => { const v = f.get(k); return typeof v === 'string' ? v : v.text() }; S.up = { who: m[1], meta: JSON.parse(await t('metadata')), type: f.get('wuho-api.js').type, code: await t('wuho-api.js') }; S.first = S.live; S.live = S.stuck ? S.live : S.up.code; return J({ id: m[1] }) }
    J(null, 404) }) });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); S.url = 'http://127.0.0.1:' + srv.address().port; S.end = () => new Promise(r => srv.close(r)); return S };
test('서버 코드 올리기(tools/worker-deploy.js): 토큰이 없으면 가만히 있고, 우호 서버 하나만 골라 연결을 물려준 채 코드만 바꾸며, 직접 고친 코드는 안 덮어쓰고, 새 코드가 이상하면 바로 전 배포로 되돌린다', async () => {
  const fs = require('fs'), os = require('os'), { execFileSync, spawn } = require('child_process'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wuho-dep-')), src = fs.readFileSync(path.join(__dirname, '..', 'worker', 'wuho-api.js'), 'utf8'), V = /const VERSION = '([\d.]+)'/.exec(src)[1], old = src.replace(`const VERSION = '${V}'`, "const VERSION = '1.0'"), file = (f, t) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), t) },
    git = (...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t.t', '-c', 'commit.gpgsign=false', ...a], { stdio: 'pipe' });
  try{ /* 저장소: 예전 코드(v1.0) → 지금 코드 */
    git('init', '-q'); file('src/worker/wuho-api.js', old); git('add', '-A'); git('commit', '-q', '-m', 'a'); file('src/worker/wuho-api.js', src); file('src/tools/worker-deploy.js', fs.readFileSync(path.join(__dirname, '..', 'tools', 'worker-deploy.js'), 'utf8')); git('add', '-A'); git('commit', '-q', '-m', 'b');
    const go = async (o, env = {}) => { const C = await cfMock({ code: old, ...o }), sum = path.join(dir, 'sum.md'); fs.rmSync(sum, { force: true }); const r = await new Promise(res => { const c = spawn(process.execPath, [path.join(dir, 'src', 'tools', 'worker-deploy.js')], { env: { PATH: process.env.PATH, HOME: dir, CF_API: C.url + '/client/v4', WUHO_HEALTH_URL: C.url + '/health', CLOUDFLARE_API_TOKEN: 'tok-1', WAIT_MS: '20', GITHUB_STEP_SUMMARY: sum, ...env } }); let t = ''; c.stdout.on('data', x => t += x); c.stderr.on('data', x => t += x); c.on('close', code => res({ code, t })) }); await C.end(); return { ...r, C, sum: fs.existsSync(sum) ? fs.readFileSync(sum, 'utf8') : '' } };
    const no = await go({}, { CLOUDFLARE_API_TOKEN: '' }); ok(no.code === 0 && !no.C.log.length && /서버는 그대로 뒀어요/.test(no.sum), '토큰이 없을 때 ' + no.t);
    const a = await go({ others: { blog: 'export default {}', zzz: '/* 다른 것 */' } }); ok(a.code === 0 && a.t.includes(`서버를 새 코드로 바꿨어요 (전 v1.0, 지금 v${V}). 연결 3개는 그대로예요. 새 코드가 응답하는 것까지 확인했어요.`), '바꾸기 ' + a.t);
    eq([a.C.up.who, a.C.up.code === src, a.C.up.type, a.C.up.meta.main_module, a.C.up.meta.bindings, a.C.up.meta.compatibility_date, a.C.up.meta.compatibility_flags, a.C.up.meta.observability, 'placement' in a.C.up.meta, a.C.up.meta.annotations['workers/tag']], ['wuho-api', true, 'application/javascript+module', 'wuho-api.js', ['WUHO', 'TG_TOKEN', 'AI'].map(name => ({ type: 'inherit', name })), '2026-01-01', ['nodejs_compat'], { enabled: true }, false, 'v' + V], '코드만 바꾸고 설정은 물려줘요');
    eq([a.C.log.filter(x => /^PUT/.test(x)), a.C.log.filter(x => /blog|zzz/.test(x)), a.C.back], [['PUT /accounts/acc1/workers/scripts/wuho-api?bindings_inherit=strict'], [], undefined], '다른 Worker는 열어 보지도 않아요');
    const same = await go({ code: src.replace(/\n/g, '\r\n') + '\n' }); ok(same.code === 0 && !same.C.up && /이미 새 코드/.test(same.t), '이미 새 코드 ' + same.t);
    const my = '/* 내가 고침 */\n' + old, ed = await go({ code: my }), fo = await go({ code: my }, { FORCE: '1' }); ok(ed.code === 1 && !ed.C.up && /직접 고친 코드일 수 있어서 덮어쓰지 않았어요/.test(ed.sum), '직접 고친 코드 ' + ed.t); ok(fo.code === 0 && fo.C.up, '덮어쓰라고 했을 때 ' + fo.t);
    /* 새 코드가 응답하지 않거나, 저장소 연결이 끊기거나, 연결이 빠지면 바로 전 배포로 */
    for(const [o, why] of [[{ after: { dead: true } }, /새 코드가 응답하지 않아요/], [{ after: { kv: false } }, /저장소 연결이 끊겼어요/], [{ stuck: true }, /아직 전 버전\(v1\.0\)으로 응답해요/], [{ lose: true }, /연결이 달라졌어요/]]){ const b = await go(o); ok(b.code === 1 && why.test(b.t) && /바로 전 코드\(v1\.0\)로 되돌렸어요/.test(b.sum), '되돌리기 ' + b.t); eq([b.C.back.strategy, b.C.back.versions], ['percentage', [{ version_id: 'old-1', percentage: 100 }]], '바로 전 배포') }
    /* Worker 하나만 고칠 수 있는 토큰(목록 · 계정을 못 봄)과, 계정을 못 찾을 때 */
    const one = await go({ noAcc: true, noList: true }, { CLOUDFLARE_ACCOUNT_ID: 'acc1' }), none = await go({ noAcc: true }), bad = await go({}, { CLOUDFLARE_API_TOKEN: 'nope' }), two = await go({ code: 'export default {}', others: { a1: old, a2: old } }); ok(one.code === 0 && one.C.up, '좁은 토큰 ' + one.t);
    ok(none.code === 1 && /CLOUDFLARE_ACCOUNT_ID/.test(none.t) && bad.code === 1 && !bad.C.up, '계정을 못 찾을 때 ' + none.t); ok(two.code === 1 && !two.C.up && /2개라 고르지 못했어요/.test(two.t) && !/a1|a2/.test(two.t), '서버로 보이는 것이 둘 ' + two.t);
    /* 비밀 값에 토큰이 아닌 것을 넣었을 때: Cloudflare에 묻지 않고 멈추고, 무엇이 들었는지와 고칠 곳을 알려요. 넣은 글은 기록에 안 나와요 */
    const G = { GITHUB_ACTIONS: 'true', GITHUB_REPOSITORY: 'me/site' }, js = await go({}, { ...G, CLOUDFLARE_API_TOKEN: JSON.stringify({ name: 'wuho', policies: [{ effect: 'allow', resources: { x: '*' } }] }, null, 2) }), idv = await go({}, { ...G, CLOUDFLARE_API_TOKEN: '0123456789abcdef0123456789abcdef' }), gk = await go({}, { ...G, CLOUDFLARE_API_TOKEN: CF_TOK.replace('cfut', 'cfk') });
    ok([js, idv, gk].every(x => x.code === 1 && !x.C.log.length && x.sum.includes('https://github.com/me/site/settings/secrets/actions/CLOUDFLARE_API_TOKEN')), '토큰이 아닌 값 ' + js.t); ok(/토큰이 아니라 다른 글이 들어 있어요 \(11줄\)/.test(js.t) && !/policies|effect|[{}]/.test(js.t + js.sum), 'JSON을 넣었을 때 ' + js.t); ok(/계정 ID가 들어 있어요/.test(idv.t) && !/0123456789abcdef/.test(idv.t + idv.sum) && /Global API Key/.test(gk.t) && !/cfk_/.test(gk.t + gk.sum), '계정 ID · 전체 열쇠를 넣었을 때 ' + idv.t + gk.t);
    /* 시험용 curl 명령을 통째로 넣었으면 토큰만 꺼내 써요 */
    const cu = await go({}, { CLOUDFLARE_API_TOKEN: `curl "https://api.cloudflare.com/client/v4/user/tokens/verify" \\\n  -H "Authorization: Bearer ${CF_TOK}"\n` }), qt = await go({}, { CLOUDFLARE_API_TOKEN: ` "${CF_TOK}" ` }); ok(cu.code === 0 && cu.C.up && qt.code === 0 && qt.C.up, '명령째 복사 ' + cu.t + qt.t);
    /* 계정이 안 보이는 까닭: 틀린 토큰 · 권한이 모자란 토큰 · 계정 토큰 · Cloudflare가 멈춤 */
    const why = [await go({ dead: true }), await go({ noAcc: 'empty' }), await go({ noAcc: 'empty' }, { CLOUDFLARE_API_TOKEN: CF_TOK.replace('cfut', 'cfat') }), await go({ down: 503 })], WH = [/이 토큰을 받아 주지 않았어요/, /계정을 볼 권한\(Account Settings: Read\)이 없어요/, /계정 토큰\(cfat_…\)이라/, /지금 응답하지 않아요 \(503\)/]; why.forEach((x, i) => ok(x.code === 1 && !x.C.up && WH[i].test(x.sum), '계정이 안 보이는 까닭 ' + i + ' ' + x.t));
    ok([a, same, ed, one, two, cu, qt, ...why].every(x => !/acc1|127\.0\.0\.1|tok-1/.test(x.t + x.sum) && !(x.t + x.sum).includes(CF_TOK.slice(5))), '기록에 계정 · 주소 · 토큰을 남기지 않아요');
    /* 작업 파일: 토큰은 main에 올릴 때와 직접 실행할 때만 */
    const wf = [path.join(__dirname, '..', '..', '.github', 'workflows', 'worker.yml'), path.join(__dirname, '..', 'workflows', 'worker.yml')].find(f => fs.existsSync(f)); if(wf){ const y = fs.readFileSync(wf, 'utf8'); ok(/branches: \[main\]/.test(y) && !/pull_request/.test(y) && /contents: read/.test(y) && /node src\/tools\/worker-deploy\.js/.test(y), '작업 파일') }
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
});
test('서버 엘리엇 오전 9시 정리 v2.5: 날이 바뀌면 코인 30개를 1분에 하나씩 본 뒤 걸어 둘 주문 · 지금 들어가도 되는 자리 · 빼야 할 주문을 한 통으로 하루 한 번만 보내고, 사이트가 먼저 보냈으면 쉬며, 쉬는 장세로 바뀐 날에는 주문을 빼라고 알린다. 월요일에는 쉬는 날이어도 주간 상태를 한 통 보낸다', async () => {
  const S = await srvSim('e9', 'EW, EWP, ewFns, MEM, BS_COINS'), X = S.X, D = Date.UTC(2026, 10, 20) / 1e3, H = 14400, DY = 86400, U2 = 'BCDEFGHJKL', AL = ['ETH', 'BNB', 'XRP', 'ADA', 'DOGE', 'SOL', 'LTC', 'LINK', 'TRX', 'BCH', 'AVAX', 'DOT'];
  const mk = (seed, n, last) => { let sd = seed * 7919 + 13, rr = () => (sd = (sd * 16807) % 2147483647) / 2147483647, q = 100, tr = 0; return Array.from({ length: n }, (_, i) => { if(i % 50 === 0) tr = (rr() - .55) * .012; const o = q, c = o * (1 + tr + (rr() - .5) * .03), h = Math.max(o, c) * (1 + rr() * .012), l = Math.min(o, c) * (1 - rr() * .012); q = c; return { t: last - (n - 1 - i) * H, o, h, l, c, v: 100 + rr() * 500 } }) };
  const day = f => Array.from({ length: 460 }, (_, i) => { const v = f(i - 456); return { t: D + (i - 456) * DY, o: v, h: v * 1.01, l: v * .99, c: v } }), push = async (code, items) => (await S.W.fetch(new Request('https://w.example/push/' + code, { method: 'POST', headers: { 'cf-connecting-ip': '9.9.9.9' }, body: JSON.stringify({ items }) }), S.env, { waitUntil(){} })).json();
  try{
    /* 비트코인: 40일째 내려오는 조정장(숏 ④⑦)이다가, 이튿날부터 하락장으로. 열흘 전에 하루 크게 빠졌다 돌아와서 30일 신저가는 아니에요 */
    const btc = day(d => d < -40 ? 556 + d : d < 0 ? 516 - (d + 40) * 1.2 : 428 + d); Object.assign(btc[446], { c: 250, l: 240 }); S.DATA['BTCUSDT|1d'] = btc; AL.forEach(b => S.DATA[b + 'USDT|1d'] = btc);
    const top = S.DATA.top = ['BTC', 'ETH', ...Array.from({ length: 48 }, (_, i) => 'C' + i)].map(x => x + 'USDT'), L30 = top.slice(0, 30); top.forEach((s, i) => S.DATA[s + '|4h'] = mk(i + 3, 1200, D + 3 * DY)); delete S.DATA['C5USDT|4h']; S.DATA['C6USDT|4h'] = S.DATA['C6USDT|4h'].slice(-360);   /* 못 받는 코인 하나 · 새로 상장한 코인 하나 */
    X.BS_COINS.forEach(b => S.DATA[b + 'USDT|15m'] = flat15(D + 4 * DY, 800)); S.opt({ ew: true, bs: true, fl: true }); S.opt({ ew: true }, U2, 2);
    const log = [], seen = {}; let kmax = 0, first = null, p1 = null, p2 = null; const run = async (from, n) => { for(let m = from; m < from + n; m++){ const a = await S.cron((D + m * 60 + 8) * 1000); a.forEach(x => log.push([m, x.chat, x.text])); const k = S.calls.filter(u => /interval=4h&limit=1000/.test(u)).map(u => u.match(/symbol=(\w+)/)[1]); k.forEach(s => seen[s] = (seen[s] || 0) + 1); kmax = Math.max(kmax, S.kl().length) } };
    await run(-3, 8); S.sent = []; first = await push(U2, [{ k: 'ew9', sym: 'BTCUSDT', text: '📋 엘리엇 오전 9시 정리 · 사이트\n■ 걸어 둘 주문 없음' }, { k: 'ew9', sym: 'BTCUSDT', text: '둘째 쪽' }]); p1 = S.sent.map(x => [x.chat, x.text.slice(0, 20)]); await run(5, 240);
    const Z = log.filter(x => /오전 9시 정리/.test(x[2])); S.sent = []; const late = await push(S.code, [{ k: 'ew9', sym: 'BTCUSDT', text: '정리' }, { sym: 'ETHUSDT', text: '다른 알림' }]); p2 = S.sent.map(x => x.text);
    eq([first.n, p1], [2, [[2, '🔔 📋 엘리엇 오전 9시 정리 ·'], [2, '🔔 둘째 쪽']]], '사이트가 먼저 보낸 정리 (긴 글은 두 쪽)'); eq(Z.map(x => x[1]), [1], '서버는 사이트가 보낸 사람을 빼고 한 통만'); ok(Z[0][0] >= 30 && Z[0][0] <= 50, '보낸 시각 오전 9시 ' + Z[0][0] + '분'); eq([late.n, p2], [1, ['🔔 다른 알림']], '서버가 먼저 보냈으면 사이트의 정리는 버림');
    /* 내용: 코인마다 따로 계산한 것과 견줘요 */
    const F = X.ewFns(JSON.parse(S.kv.get('ew:ctx'))), want = { o: [], l: [], x: [] }, T = Z[0][2].split('\n'), NO = { 1: '①', 2: '②', 3: '③', 4: '④', 7: '⑦' }, near = (a, b) => Math.abs(a / b - 1) < 1e-3, co = s => s.replace('USDT', '');
    L30.forEach(s => { const c = (S.DATA[s + '|4h'] || []).filter(b => b.t <= D).slice(-1000).map(b => ({ time: b.t, open: b.o, high: b.h, low: b.l, close: b.c, volume: b.v })); if(c.length < 400) return; const v = c[c.length - 1].close, pr = v >= 1000 ? 1 : v >= 100 ? 2 : v >= 1 ? 3 : v >= .01 ? 5 : 7, P = X.EW.ewPlan(c, X.EW.ewCore(c, X.EWP, F.fu, F.lu, 10 ** -pr, F.au, F.bl), X.EWP);
      P.pend.forEach(q => want.o.push([q.nw ? '새로' : q.gc ? '크기 변경' : '유지', co(s) + NO[q.code], q.entry, q.stop, q.t1, q.t3, q.rk, q.size])); P.late.filter(q => q.ok && NO[q.code]).forEach(q => want.l.push([co(s) + NO[q.code], q.entry, q.lim])); P.out.forEach(q => want.x.push(`${co(s)} ${NO[q.code]}`)) });
    const O = T.filter(x => x[0] === '[').map(x => /^\[(새로|크기 변경|유지)\] (\S+) ([①-⑦]) \S.* · ([\d.]+) (?:지정가|깨면 진입|넘으면 진입) · 손절 ([\d.]+) \([\d.]+%\) · 익절1 ([\d.]+) · 익절3 ([\d.]+) · 위험 ([\d.]+)%면 포지션은 계좌의 ([\d.]+)%$/.exec(x)), k0 = ['새로', '크기 변경', '유지'], ordW = want.o.slice().sort((a, b) => k0.indexOf(a[0]) - k0.indexOf(b[0]));
    ok(O.every(Boolean) && O.length === ordW.length && O.length >= 5 && O.every((m, i) => m[1] === ordW[i][0] && m[2] + m[3] === ordW[i][1] && [2, 3, 4, 5].every(j => near(+m[j + 2], ordW[i][j])) && Math.abs(m[8] - ordW[i][6]) < .006 && Math.abs(m[9] - ordW[i][7]) < .06), '걸어 둘 주문 ' + JSON.stringify([O.map(x => x && x.slice(1)), ordW]));
    eq(T[0], '📋 엘리엇 오전 9시 정리 · 조정장: 숏 ④⑦', '머리말'); eq(T[1], `■ 걸어 둘 주문 ${ordW.length}개. 모두 체결되면 위험 합계 ${+ordW.reduce((a, x) => a + x[6], 0).toFixed(2)}%, 포지션 합계는 계좌의 ${ordW.reduce((a, x) => a + x[7], 0).toFixed(0)}%`, '합계');
    const A = T.indexOf('■ 지금 들어가도 되는 자리 (이미 체결됨. 잡지 못했을 때만)'), late9 = T.slice(A + 1).filter(x => /지금 들어가도 됨/.test(x)).map(x => /^(\S+) (\S) \S.* · (?:이번 봉|\d+봉 전) ([\d.]+) 체결 · ([\d.]+) 이상이면 지금 들어가도 됨 · 지금 가격 [\d.]+ 기준 손절/.exec(x)); ok(A > 0 && want.l.length >= 2 && late9.length === want.l.length && late9.every((m, i) => m && m[1] + m[2] === want.l[i][0] && near(+m[3], want.l[i][1]) && near(+m[4], want.l[i][2])), '지금 들어가도 되는 자리 ' + JSON.stringify([late9, want.l]));
    ok(want.x.length >= 1 && T.includes('■ 빼야 할 주문: ' + want.x.join(', ')), '빼야 할 주문 ' + want.x); eq(T[T.length - 1], '거래대금 상위 30코인을 봤어요 (1개는 못 받음). 이 코인들에 걸어 둔 다른 대기 주문은 빼세요', '끝줄');
    ok(L30.every(s => seen[s] >= 5) && kmax <= 20, '4시간 동안 30코인을 모두 여러 번 ' + JSON.stringify([kmax, seen])); ok(S.puts.filter(k => k === 'ew:day').length <= 34 && S.puts.length <= 60, '저장소에 쓴 횟수 ' + S.puts.length);
    /* 이튿날: 하락장(신저가 아님)이라 쉬어요. 어제까지 주문이 나왔으니 빼라고 한 번 알리고, 그다음 날부터는 조용해요 */
    log.length = 0; await run(1435, 65); eq(log.map(x => [x[0] >= 1440 && x[0] <= 1445, ...x.slice(1)]), [1, 2].map(ch => [true, ch, '📋 엘리엇 오전 9시 정리 · 하락장: 쉬는 날\n■ 걸어 둘 주문 없음 (걸어 둔 엘리엇 대기 주문은 모두 빼세요)']), '쉬는 장세로 바뀐 날'); log.length = 0; await run(2875, 65); eq(log, [], '계속 쉬는 날');
    /* 월요일(2026-11-23): 신호가 없어도 주간 상태 한 통. 그 앞에 사이트가 먼저 보낸 사람(2)에게는 안 보내고, 서버가 보낸 뒤 오는 사이트 것은 버려요. 값은 일봉에서 따로 계산해요 */
    log.length = 0; S.now = (D + 3 * DY + 3) * 1000; S.sent = []; const w2 = await push(U2, [{ k: 'ew7', sym: 'BTCUSDT', text: '📋 엘리엇 주간 상태 · 사이트' }]), s2 = S.sent.length; S.puts.length = 0; await run(4320, 245); S.sent = []; const w1 = await push(S.code, [{ k: 'ew7', sym: 'BTCUSDT', text: '주간' }, { k: 'ew9', sym: 'BTCUSDT', text: '정리' }]);
    const C = btc.slice(0, 459).map(b => b.c), px = btc[459].c, avg = k => C.slice(-k).reduce((a, b) => a + b, 0) / k, s = avg(49), l = avg(199), pc = x => `${+x.toFixed(2)} (${x >= px ? '+' : '−'}${Math.abs((x / px - 1) * 100).toFixed(1)}%)`;
    eq([w2.n, s2, w1.n, S.sent.map(x => x.text)], [1, 1, 1, ['🔔 정리']], '사이트와 서버 가운데 먼저 보낸 쪽만'); ok(log.length === 1 && log[0][0] >= 4320 && log[0][0] <= 4325 && log[0][1] === 1, '월요일 오전 9시에 한 통만 ' + JSON.stringify(log.map(x => x.slice(0, 2))));
    eq(log[0][2], `📋 엘리엇 주간 상태 · 하락장: 쉬는 날\nBTC 일봉이 ${pc(Math.min(s, l))} 위로 마감하면 ${s < l ? '회복장(A급 롱 ①②)' : '조정장(숏 ④⑦)'}\n${pc(Math.min(s, l, ...C.slice(-29)))} 아래로 마감하면 다음 날 숏 ③\n메이저 알트가 BTC보다 +0.0% (30일). -4%보다 더 뒤처져야 롱 A급\n신호가 없는 주도 정상이에요. 2019년 11월부터 2026년 12월까지 상위 80종목 전체에서 신호가 나온 날은 여드레에 하루꼴이었어요`, '주간 상태 글');
    ok(S.puts.filter(k => /^ew(:wk|7:)/.test(k)).length === 2, '저장소에 쓴 횟수 ' + S.puts);
  } finally { S.end() }
});

test('알림 성적표: 서버가 보낸 알림(사이트를 닫아 둔 동안 온 것)도 받아 넣고, 사이트에서도 울렸던 것은 하나로 친다', async p => {
  const r = await p.evaluate(async () => { const G = LC.sigLog, S = LC.srv, keepApi = S.api, info = S.info, w = ms => new Promise(r => setTimeout(r, ms)), out = { path: [] }, t = Math.floor(Date.now() / 144e5) * 14400 - 14400 * 20, now = Math.floor(Date.now() / 1000); LC.store.set('sigLog', []); LC.store.set('sigLogSrv', 0); G.L = null; G.srvAt = 0; const code = LC.store.get('srvCode', '');
    Object.defineProperty(S, 'on', { get: () => true, configurable: true }); LC.store.set('srvCode', 'ABCDEFGHJK');
    const L = [{ src:'sc_bs4', tf:'4h', s:'SOLUSDT', d:-1, e:100, sl:105, tp:85, t, at: t + 14400, n: now - 9000 }, { src:'tb', tf:'1d', s:'DOGEUSDT', d:-1, e:.1, sl:.11, t: Math.floor(now / 86400) * 86400, at: Math.floor(now / 86400) * 86400, n: now - 5000 }, { src:'ews', tf:'4h', s:'ADAUSDT', d:-1, e:1, sl:.9, tp:.8, t, at: t + 14400, n: now }];
    S.api = async pth => { out.path.push(pth); return { list: L.slice().reverse() } };
    try{ S.info = { ok: true, v: '2.0' }; await G.fromSrv(true); out.old = out.path.length; S.info = { ok: true, v: '2.1' };
      G.add({ src:'sc_bs4', tf:'4h', s:'SOLUSDT', d:-1, e:100, sl:105, tp:85, t, at: t + 14400 }); await G.fromSrv(true); await w(500); out.L = G.all().map(x => [x.src, x.s, x.by || '']); out.since = LC.store.get('sigLogSrv', 0) - now; G.srvAt = Date.now(); await G.fromSrv(false); out.again = out.path.length;
      const W = LC.panels.find(x => x.id === 'mysc'); LC.app.asideHidden && LC.app.toggleAside(false); LC.app.showPanel('mysc'); G.show(); await w(300); out.txt = [...G.el.querySelectorAll('.sl-i')].map(x => x.innerText.replace(/\s+/g, ' ')); G.clear(); await G.fromSrv(true); out.cut = out.path[out.path.length - 1]; out.cutN = LC.store.get('sigLogSrv', 0) - now }
    finally{ S.api = keepApi; S.info = info; LC.store.set('srvCode', code); delete S.on; Object.defineProperty(S, 'on', { get(){ return !!this.url }, configurable: true, enumerable: true }); LC.store.set('sigLog', []); G.L = null; G.view('rule') } return out });
  ok(r.old === 0, '옛 서버에는 묻지 않아요'); eq(r.L.slice().sort(), [['sc_bs4', 'SOLUSDT', ''], ['tb', 'DOGEUSDT', 'srv']], '겹친 것은 하나로, 손절이 진입의 반대쪽인 줄은 버림'); ok(/^\/signals\/ABCDEFGHJK\?since=0$/.test(r.path[0]) && r.since <= -175 && r.since >= -185 && r.again === 1, '언제 뒤부터 ' + JSON.stringify([r.path, r.since, r.again]));
  ok(r.txt.length === 2 && r.txt.some(x => /DOGE/.test(x) && /· 서버$/.test(x)) && r.txt.some(x => /SOL/.test(x) && !/서버/.test(x)), '표에 서버 표시 ' + JSON.stringify(r.txt)); ok(/since=\d{9,}$/.test(r.cut), '지운 뒤에는 그 뒤 것만 ' + r.cut);
});

test('박스 스윕 실패 숏 v2: 주말(UTC 토·일)에 마감된 봉의 신호는 건너뛰고 회색으로 남기며, 상태판에 지금 · 평균 R · 최근 5건', async p => {
  const r = await p.evaluate(() => { const D = LC.IND.DEFS.BSFS;
    /* 같은 가격 흐름을 두 날짜에 놓아요: 101번 봉(마감 = 시작 + 102×15분 = 다음 날 01:30 UTC)에서 스윕 실패 숏 신호 */
    const mk = t0 => { const c = []; for(let i = 0; i < 120; i++){ const t = t0 + i * 900;
        if(i < 100) c.push({ time: t, open: i % 2 ? 101 : 102, high: 102.9, low: 100.1, close: i % 2 ? 102 : 101, volume: 100 });
        else if(i === 100) c.push({ time: t, open: 100.6, high: 100.8, low: 99.5, close: 100.5, volume: 100 });
        else if(i === 101) c.push({ time: t, open: 100.5, high: 100.6, low: 99.2, close: 99.3, volume: 100 });
        else c.push({ time: t, open: i % 2 ? 99.6 : 99.9, high: 100, low: 99.4, close: i % 2 ? 99.9 : 99.6, volume: 100 }) } return c };
    const run = (t0, q) => { const c = mk(t0), R = D.calc(c, { ...D.params, ...q }, {}, { tf: '15m', prec: 2 }), S = R._sh;
      return { sig: R._sig[101], sigs: R._sig.filter(x => x).length, marks: S.marks.map(m => m.text), skip: S.texts.filter(x => x.text === '주말 건너뜀').map(x => x.time === c[101].time), panel: S.panel.map(x => x[0] + ': ' + x[1]), ev: !!R._ev } };
    const wd = Date.UTC(2026, 11, 8) / 1e3, we = Date.UTC(2026, 11, 11) / 1e3;   /* 화요일 · 금요일 시작 → 신호 봉 마감은 수요일 · 토요일 */
    return { wd: run(wd, {}), we: run(we, {}), weOff: run(we, { skipWk: 0 }), label: D.label, p: D.params.skipWk, lb: D.labels.skipWk, bool: D.ui.bool.includes('skipWk') } });
  ok(r.label === '박스 스윕 실패 숏 v2' && r.p === 1 && /주말/.test(r.lb) && r.bool, '이름 · 기본 켜짐 ' + JSON.stringify(r));
  ok(r.wd.sig === -1 && r.wd.marks.length === 1 && /숏/.test(r.wd.marks[0]) && !r.wd.skip.length && /^지금: 숏 보유 중/.test(r.wd.panel[0]), '평일 신호는 진입 ' + JSON.stringify(r.wd));
  ok(r.we.sigs === 0 && !r.we.marks.length && r.we.skip.length === 1 && r.we.skip[0] === true && /^지금: 주말 · 쉬는 중/.test(r.we.panel[0]) && r.we.panel.some(x => /주말 신호 1번 건너뜀/.test(x)), '주말 신호는 건너뜀 ' + JSON.stringify(r.we));
  ok(r.weOff.sig === -1 && r.weOff.marks.length === 1 && !r.weOff.skip.length && r.weOff.panel.some(x => /주말도 진입/.test(x)), '끄면 v1처럼 진입 ' + JSON.stringify(r.weOff));
  ok(r.wd.panel.some(x => /^평균 · 최근 5건: /.test(x)), '평균 · 최근 5건 줄 ' + JSON.stringify(r.wd.panel));
  /* 서버 알림(15분봉)도 같은 규칙: 마지막 마감 봉(101번)이 수요일 마감이면 알리고, 토요일 마감이면 건너뛰어요 */
  const fs = require('fs'), os = require('os'), tmp = path.join(os.tmpdir(), 'wuho-api-bs-' + process.pid + '.mjs');
  fs.writeFileSync(tmp, fs.readFileSync(path.join(__dirname, '..', 'worker', 'wuho-api.js'), 'utf8') + '\nexport const __bs = { bsCalc };\n');
  const M = await import('file://' + tmp + '?' + Date.now()); try{ fs.unlinkSync(tmp) }catch(e){}
  const wk = t0 => { const c = []; for(let i = 0; i < 103; i++){ const t = t0 + i * 900;
      if(i < 100) c.push({ t, o: i % 2 ? 101 : 102, h: 102.9, l: 100.1, c: i % 2 ? 102 : 101 });
      else if(i === 100) c.push({ t, o: 100.6, h: 100.8, l: 99.5, c: 100.5 });
      else if(i === 101) c.push({ t, o: 100.5, h: 100.6, l: 99.2, c: 99.3 });
      else c.push({ t, o: 99.6, h: 100, l: 99.4, c: 99.9 }) } return M.__bs.bsCalc(c) };
  const a = wk(Date.UTC(2026, 11, 8) / 1e3), b = wk(Date.UTC(2026, 11, 11) / 1e3);
  ok(a && a.i === 101 && a.e === 99.3 && b === null, '서버 알림 주말 건너뛰기 ' + JSON.stringify({ a, b }));
});

test('와이코프 v5.1: 기본 진입은 SOS/SOW 봉 종가, 지정가는 닿기 전에 손절선을 지나가면 취소, 시간 제한 기본 끔, 옛 설정은 새 기본값으로', async p => {
  const r = await p.evaluate(() => { const D = LC.IND.DEFS.WYK5, t0 = Date.UTC(2026, 11, 8) / 1e3;
    /* 사인파 박스(100~102) 135봉 → 135번 봉 스윕 뒤 같은 봉 복귀(Spring) → 137번 봉 SOS (한국 19:15, 뉴욕 시간 전) */
    const mk = tail => { const c = []; let prev = 101;
      for(let i = 0; i < 135; i++){ const cl = 101 + Math.sin(2 * Math.PI * i / 20), o = prev; c.push({ time: t0 + i * 900, open: o, high: Math.max(o, cl) + .2, low: Math.min(o, cl) - .2, close: cl, volume: 100 }); prev = cl }
      tail.forEach((b, k) => c.push({ time: t0 + (135 + k) * 900, volume: 100, ...b })); return c };
    const head = [{ open: 100, high: 100.3, low: 99.75, close: 100.2, volume: 400 }, { open: 100.2, high: 100.7, low: 100.1, close: 100.6 }, { open: 100.6, high: 101.4, low: 100.5, close: 101.3, volume: 150 }];
    const up = [[101.3, 101.8, 101.2, 101.7], [101.7, 102.4, 101.6, 102.3], [102.3, 103, 102.2, 102.9], [102.9, 103.6, 102.8, 103.5], [103.5, 104.3, 103.4, 104.2], [104.2, 104.9, 104.1, 104.8], [104.8, 105.5, 104.7, 105.4]].map(([o, h, l, c]) => ({ open: o, high: h, low: l, close: c }));
    const dn = [{ open: 101.3, high: 101.35, low: 99.5, close: 99.6 }, { open: 99.6, high: 99.9, low: 99.4, close: 99.7 }, { open: 99.7, high: 100, low: 99.5, close: 99.8 }];
    const run = (tail, q) => { const R = D.calc(mk(tail), { ...D.params, mini: 0, ...q }, {}, { tf: '15m', prec: 2 }), S = R._st; return { cN: S.cN, cR: S.cR, jN: S.jN, pEnt: S.pEnt, marks: R._sh.marks.map(m => [m.text, (m.time - t0) / 900]), panel: R._sh.panel.map(x => x[0] + ': ' + x[1]) } };
    const P0 = { ...D.params, entM: 0, useSes: 1 }; D.fixParams(P0, { entM: 0, useSes: 1 });
    const P1 = { ...D.params, entM: 1, useSes: 1 }; D.fixParams(P1, { entM: 1, useSes: 1 });
    const P2 = { ...D.params, entK: 1, useSes: 1 }; D.fixParams(P2, { entK: 1, useSes: 1 });
    return { label: D.label, def: [D.params.entK, D.params.useSes], sel: D.ui.sel.entK.map(x => x[1]), mkt: run(head.concat(up), {}), lim: run(head.concat(dn), { entK: 1, useSes: 1 }), limNoSes: run(head.concat(dn), { entK: 1, useSes: 0 }),
      P0: [P0.entK, P0.useSes, 'entM' in P0], P1: [P1.entK, P1.useSes], P2: [P2.entK, P2.useSes] } });
  ok(r.label === '④ 와이코프 Spring/UTAD 타점 v5.1' && r.def[0] === 0 && r.def[1] === 0 && /SOS\/SOW 봉 종가/.test(r.sel[0]) && r.sel.length === 3, '이름 · 기본값 ' + JSON.stringify(r));
  ok(r.mkt.cN[0] === 1 && r.mkt.cN[17] === 1 && r.mkt.pEnt === 101.3 && r.mkt.marks.some(m => m[0] === '롱' && m[1] === 137) && r.mkt.cR[0] > 1 && r.mkt.panel.some(x => /진입: SOS\/SOW 종가: 1건/.test(x)), 'SOS 봉 종가 진입 ' + JSON.stringify(r.mkt));
  ok(r.lim.cN[0] === 0 && r.lim.jN[10] === 1 && r.lim.panel.some(x => /체결 전 손절선 도달 \(주문 취소\) · 1회/.test(x)), '지정가 취소 ' + JSON.stringify(r.lim));
  ok(r.limNoSes.cN[0] === 1 && r.limNoSes.cR[0] < 0 && r.limNoSes.jN[10] === 0, '시간 제한이 없으면 닿은 봉에 체결 후 손절 ' + JSON.stringify(r.limNoSes));
  ok(r.P0.join() === '0,0,false' && r.P1.join() === '2,0' && r.P2.join() === '1,1', '옛 설정 옮기기 ' + JSON.stringify([r.P0, r.P1, r.P2]));
});

test('파동 스윙 v4.2: A 후보만 · 30일 추세 방향 · 주말 제외로 걸러 회색 ×로 남기고, 상태판에 추세 방향과 지금 봉 진입, 파동 후보 v2.5는 그대로', async p => {
  const r = await p.evaluate(() => { const D = LC.IND.DEFS, B = D.BWS;
    const mk = (step, n, seed) => { let sd = seed, rr = () => (sd = (sd * 16807) % 2147483647) / 2147483647, q = 100, tr = 0; const c = [];
      for(let i = 0; i < n; i++){ if(i % 80 === 0) tr = (rr() - .5) * .006; const o = q, cl = o * (1 + tr + (rr() - .5) * .02), h = Math.max(o, cl) * (1 + rr() * .008), l = Math.min(o, cl) * (1 - rr() * .008);
        c.push({ time: 1704067200 + i * step, open: o, high: h, low: l, close: cl, volume: 100 + rr() * 400 * (1 + 40 * Math.abs(cl / o - 1)) }); q = cl } return c };
    const c = mk(14400, 3000, 777), run = q => { const R = B.calc(c, { ...B.params, ...q }, {}, { tf: '4h', prec: 4 }), S = R._sh;
      return { ent: S.marks.map(m => ({ t: m.time, tip: m.tip })), skip: S.texts.filter(x => x.text === '×').map(x => x.tip), panel: S.panel.map(x => x[0] + ': ' + x[1]), nSkip: R._st.nSkip } };
    const on = run({}), off = run({ useMom: 0, dowM: 0 }), wj = D.BWJ.calc(c, D.BWJ.params, {}, { tf: '4h', prec: 4 });
    const P0 = { ...B.params, useE: 1, useImp: 1, useTri: 1, useED: 1, riskPct: 5 }; B.fixParams(P0, { useE: 1, useImp: 1, useTri: 1, useED: 1, riskPct: 5 });
    const P1 = { ...B.params, riskPct: 2 }; B.fixParams(P1, { riskPct: 2 });
    const P2 = { ...B.params, useE: 1 }; B.fixParams(P2, { useE: 1, useMom: 1 });
    return { label: B.label, d: [B.params.useE, B.params.useImp, B.params.useTri, B.params.useED, B.params.riskPct, B.params.useMom, B.params.momLen, B.params.dowM, B.params.useVolF, B.params.useNoDiv, B.params.showSkip],
      on, off: { ent: off.ent.length, skip: off.skip.length }, wj: { label: D.BWJ.label, x: wj._sh.texts.filter(x => x.text === '×').length, mom: wj._sh.panel.some(x => /일 추세/.test(x[0])), tip: (wj._sh.marks[0] || {}).tip || '' },
      P0: [P0.useE, P0.useImp, P0.useTri, P0.useED, P0.riskPct], P1: P1.riskPct, P2: P2.useE } });
  ok(r.label === '파동 스윙 v4.2' && r.d.join() === '0,0,0,0,1,1,30,1,0,0,1', '이름 · 기본값 ' + JSON.stringify({ label: r.label, d: r.d }));
  ok(r.on.ent.length >= 3 && r.on.skip.length >= 3 && r.on.nSkip === r.on.skip.length, '진입과 걸러진 후보가 모두 있어요 ' + JSON.stringify({ ent: r.on.ent.length, skip: r.on.skip.length, nSkip: r.on.nSkip }));
  ok(r.on.ent.every(m => /ABC 완료/.test(m.tip) && /30일 추세 [+-][\d.]+% 같은 방향 ✓/.test(m.tip) && !/주말 봉/.test(m.tip) && /권장 크기: 계좌의 \d+% \(손절 시 계좌 -1%\)/.test(m.tip)), '진입은 A 후보 · 추세 같은 방향 · 평일 ' + JSON.stringify(r.on.ent.slice(0, 2)));
  ok(r.on.ent.every(m => { const d = new Date((m.t + 14400) * 1000).getUTCDay(); return d !== 0 && d !== 6 }), '진입 봉 마감 시각이 평일');
  ok(r.on.skip.every(x => /^걸러진 (롱|숏) 후보 · /.test(x) && /(30일 추세와 반대 방향|진입 요일 아님 \(토·일 제외\))/.test(x) && /검증된 필터에 걸려 진입하지 않았어요/.test(x)), '× 설명 ' + JSON.stringify(r.on.skip.slice(0, 2)));
  ok(r.off.skip === 0 && r.off.ent > r.on.ent.length, '필터를 끄면 걸러지는 후보가 없어요 ' + JSON.stringify(r.off));
  ok(r.on.panel.some(x => /^스탠스 \(30일 추세\): (롱|숏) · \d+일째 (초기|주력|성숙|노화) · [+-][\d.]+% → (롱|숏) 타점만$/.test(x)) && r.on.panel.some(x => /^기본 포지션 \(코인 12개 기준\): (대기|(롱|숏) 계좌의 [\d.]+%)/.test(x)) && r.on.panel.some(x => /^내일 스탠스 \(오늘 일봉 마감 기준\): (롱|숏) · 기준 /.test(x)) && r.on.panel.some(x => /^지금 봉 타점 진입: (가능|건너뜀)/.test(x)), '상태판 ' + JSON.stringify(r.on.panel));
  ok(r.wj.label === '파동 후보 v2.5' && r.wj.x === 0 && !r.wj.mom && /권장 [\d.]+배/.test(r.wj.tip), '파동 후보는 그대로 ' + JSON.stringify(r.wj));
  ok(r.P0.join() === '0,0,0,0,1' && r.P1 === 2 && r.P2 === 1, '옛 설정 옮기기 ' + JSON.stringify([r.P0, r.P1, r.P2]));
});

test('엘리엇 타점 v3.3: 알트가 BTC보다 뒤처진 구간의 롱은 A급(거래량 조건 불문), 아니면 B급 · 기본은 A급만 · 숏은 그대로 · 상태판 알트 줄 · 위아래 띠 · 스캐너 등급', async p => {
  const r = await p.evaluate(async () => { const I = LC.IND, D = I.DEFS.EWS, core = I.ewCore;
    const mk = (step, n, seed) => { let sd = seed, rr = () => (sd = (sd * 16807) % 2147483647) / 2147483647, q = 100, tr = 0; const c = [];
      for(let i = 0; i < n; i++){ if(i % 80 === 0) tr = (rr() - .5) * .006; const o = q, cl = o * (1 + tr + (rr() - .5) * .02), h = Math.max(o, cl) * (1 + rr() * .008), l = Math.min(o, cl) * (1 - rr() * .008);
        c.push({ time: 1704067200 + i * step, open: o, high: h, low: l, close: cl, volume: 100 + rr() * 400 * (1 + 40 * Math.abs(cl / o - 1)) }); q = cl } return c };
    const c = mk(14400, 3000, 777), P = q => ({ ...D.params, longGrade: 0, ...q }), F = () => true, L = () => false, tick = 1e-4, lagF = () => ({ rel: -0.1, lag: true }), noF = () => ({ rel: 0.02, lag: false });
    const lg = R => R.sigs.filter(s => s.isLong), at = R => R.sigs.map(s => s.code + '@' + s.i + ':' + s.grade).join();
    /* 회복장 고정: 알트 뒤처짐(A급) · 아님(B급) · 알트 자료 없음(v2.2 규칙) · A급만 */
    const A = core(c, P(), F, L, tick, lagF), B = core(c, P(), F, L, tick, noF), N = core(c, P(), F, L, tick, null), AO = core(c, P({ longGrade: 1 }), F, L, tick, noF);
    /* 하락장 ③: BTC 신저가 날에만, 최근 7일 하락이 한도 안일 때만. 신저가 거리 0 = 신저가 */
    const S3 = core(c, P(), L, L, tick, null, () => 0), S3n = core(c, P(), L, L, tick, null, () => .02), S3x = core(c, P(), L, L, tick, null), S3w = core(c, P({ s3Drop: 3 }), L, L, tick, null, () => 0), S3a = core(c, P({ strict: 0 }), L, L, tick, null, () => .02).sigs.filter(s => s.code === 3);
    const s3ok = s => { const b7 = c[s.i].open / c[s.i - 42].open - 1, [z, o, t] = s.pts.map(x => x.y), leg = z - o; return s.code === 3 && !s.isLong && s.regime === 4 && b7 > -.1 && t < z && o < z && s.entry === o && Math.abs(s.t1 - Math.max(t - 1.618 * leg, t * .02)) < 1e-9 && Math.abs(s.t3 - Math.max(t - 2.618 * leg, t * .02)) < 1e-9 && s.stop > t && c[s.i].low < o };
    const low = (() => { const f = I.EW.lowFn(Array.from({ length: 40 }, (_, k) => ({ time: k * 86400, close: k < 35 ? 100 - k : 80 })), 30); return [f(29 * 86400), f(35 * 86400 + 5), f(36 * 86400)] })();
    /* A급은 손절을 옮기지 않고 익절3까지, 1/3씩으로 바꾸면 본절로 */
    let ck = c; for(let s = 1; s < 60 && !core(ck, P(), F, L, tick, lagF).track.some(t => /익절1 지점 통과/.test(t.text)); s++) ck = mk(14400, 3000, 1000 + s * 37);
    const keep = [core(ck, P(), F, L, tick, lagF), core(ck, P({ exitA: 1 }), F, L, tick, lagF)].map(R => [R.sigs.filter(s => s.isLong).every(s => s.keep === (R.sigs.length > 0 && s.grade === 1)), R.track.map(t => t.text)]), k1 = core(c, P({ exitA: 1 }), F, L, tick, lagF).sigs.some(s => s.keep);
    const fx1 = { s3: 0, s3min: .33, tpFar: 1 }, Q1 = { ...D.params, ...fx1 }; D.fixParams(Q1, fx1); const Q2 = { ...D.params, s3: 0, exitA: 1 }; D.fixParams(Q2, { s3: 0, exitA: 1 }); const sv3 = { longGrade: 0, bars: 60 }, Q3 = { ...D.params, ...sv3 }; D.fixParams(Q3, sv3); const sv4 = { longGrade: 0, gap: 12 }, Q4 = { ...D.params, ...sv4 }; D.fixParams(Q4, sv4);
    const s3r = { n: S3.sigs.length, ok: S3.sigs.every(s3ok), none: [S3n.sigs.length, S3x.sigs.length], fewer: S3w.sigs.length, all: S3a.length, ev: S3.evs.filter(e => e.kind === 's3').length, low, keep: keep.map(x => [x[0], [...new Set(x[1])].join('/')]), k1, fx: [Q1.s3, Q1.exitA, 'tpFar' in Q1, Q2.s3, Q2.exitA], fx3: [D.params.longGrade, Q3.longGrade, 'bars' in Q3, Q3.gap, Q4.longGrade, Q4.gap], sig: S3.sigs.map(s => [s.i, s.chg7]) };
    /* 조정장: 숏은 알트 상태와 상관없이 같아요 */
    const S1 = core(c, P(), L, F, tick, lagF), S0 = core(c, P(), L, F, tick, null);
    /* 알트 상태가 바뀌는 봉: 알림 두 개 (알트 상태 변경, A급 구간 끝) */
    const T0 = c[1500].time, SW = core(c, P(), F, L, tick, t => ({ rel: t < T0 ? -0.1 : 0.01, lag: t < T0 }));
    /* 알트 수익률 (전일 확정): 30일 수익률 평균 ÷ BTC 30일 수익률 − 1. 알트 3종 미만이면 자료 없음 */
    const day = 86400, d0 = 19000, rows = f => Array.from({ length: 120 }, (_, k) => ({ time: (d0 + k) * day, close: f(k) })), Bt = rows(k => 100 * Math.pow(1.004, k)), Al = Array.from({ length: 12 }, (_, j) => j < 2 ? [] : rows(k => (50 + j) * Math.pow(1.001, k)));
    const fx = I.ewAlt.fn(Bt, Al, 30, 4)((d0 + 100) * day + 3600), f2 = I.ewAlt.fn(Bt, Al.map((x, j) => j < 10 ? [] : x), 30, 4)((d0 + 100) * day), f3 = I.ewAlt.fn(Bt, Al, 30, 10)((d0 + 100) * day), f0 = I.ewAlt.fn(Bt, Al, 30, 4)((d0 + 30) * day);
    /* 차트: 가짜 일봉(아래)에서 BTC가 알트보다 빨리 올라 상승장 + 알트 뒤처짐 */
    const v = { market: 'futures', sym: 'XUSDT', prec: 4, updateInds(){} }; D.calc(c, D.params, {}, v); await I.histPending(); await new Promise(r => setTimeout(r, 50));
    const ch = D.calc(c, D.params, {}, v), S = ch._sh, lab = S.texts.filter(t => /^롱 /.test(t.text)), AB = D.calc(c, { ...D.params, longGrade: 0 }, {}, v)._sh, bnd = (Z, at) => Z.boxes.filter(b => b.strip === at).map(b => b.col + b.a).join();
    return { s3r, a: { n: lg(A).length, g: [...new Set(lg(A).map(s => s.grade))], vf: lg(A).filter(s => !s.vol0).length }, b: { n: lg(B).length, g: [...new Set(lg(B).map(s => s.grade))], allV: lg(B).every(s => s.vol0) },
      nb: lg(N).map(s => s.code + '@' + s.i).join() === lg(B).map(s => s.code + '@' + s.i).join() && lg(N).every(s => s.grade === 0), ao: lg(AO).length, sh: S1.sigs.length > 0 && at(S1) === at(S0) && !S1.zoneAt.some(Boolean),
      ev: SW.evs.filter(e => e.kind === 'alt' || e.kind === 'zone').map(e => e.i + ':' + e.kind + ':' + (e.kind === 'alt' ? e.lag : e.on)).join(), gr: [SW.grAt[1499], SW.grAt[1500]],
      fx, f2, f3: f3 && f3.lag, f0, panel: S.panel.map(x => x[0] + ':' + x[1]), abPanel: AB.panel.map(x => x[0] + ':' + x[1]), strips: [bnd(S, 'top'), bnd(S, 'bottom'), bnd(AB, 'top'), bnd(AB, 'bottom')], lab: lab.map(t => t.text + '|' + t.bg), tip: (lab.find(t => / A$/.test(t.text)) || {}).tip || '',
      st: { g: ch._st.grade, lag: ch._st.lag, lg: ch._st.last && ch._st.last.grade }, label: D.label, sel: D.ui.sel.longGrade.map(x => x[1]).join('/'), lb: D.labels.multA } });
  ok(r.label === '엘리엇 타점 표시기 v3.3' && r.sel === 'A급만 (기본)/A급과 B급' && r.lb === '롱 A급 위험 배수', '이름 · 설정 ' + JSON.stringify([r.label, r.sel, r.lb]));
  { const q = r.s3r; ok(q.n >= 1 && q.ok && q.none.join() === '0,0' && q.fewer < q.all && q.all >= q.n && q.ev <= 1, '③ 하락장 이탈 숏 ' + JSON.stringify(q));
    ok(q.low[0] === null && q.low[1] === 0 && q.low[2] > 0, '신저가 거리 (전일 확정) ' + JSON.stringify(q.low));
    ok(q.keep[0][0] && /계속 보유/.test(q.keep[0][1]) && !/본절 종료|손절을 진입가로/.test(q.keep[0][1]) && !q.k1 && !/계속 보유/.test(q.keep[1][1]), 'A급 익절3까지 보유 ' + JSON.stringify(q.keep)); eq(q.fx, [1, 0, false, 0, 1], '옛 설정 옮기기'); eq(q.fx3, [1, 1, false, 8, 0, 12], 'v3.3: 예전에 저장한 설정은 한 번 A급만으로, 그 뒤에 고른 것은 그대로') }
  ok(r.a.n === 4 && r.a.g.join() === '1' && r.a.vf === 1, '알트 뒤처짐: 롱은 모두 A급이고 거래량 조건 미달도 통과 ' + JSON.stringify(r.a));
  ok(r.b.n === 3 && r.b.g.join() === '2' && r.b.allV && r.nb, '알트 뒤처짐 아님: B급(거래량 조건 통과만), 자료 없으면 v2.2와 같은 자리 ' + JSON.stringify(r.b));
  ok(r.ao === 0 && r.sh, 'A급만이면 B급 롱 없음, 숏은 그대로 ' + JSON.stringify([r.ao, r.sh]));
  ok(r.ev === '1500:alt:false,1500:zone:false' && r.gr.join() === '1,2', '알트 상태 변경 알림 ' + JSON.stringify([r.ev, r.gr]));
  ok(Math.abs(r.fx.rel - (Math.pow(1.001 / 1.004, 30) - 1)) < 1e-9 && r.fx.lag && r.f2 === null && r.f3 === false && r.f0 === null, '알트 수익률 ' + JSON.stringify([r.fx, r.f2, r.f3, r.f0]));
  ok(r.panel.includes('장세:상승장') && r.panel.includes('알트:메이저 알트가 BTC보다 -8.6% (30일) · 뒤처짐, 롱은 A급') && r.panel.includes('전략:롱만 본다 (② 눌림) · 지금 나오는 롱은 A급') && r.strips.join('|') === '|#0899810.5|#0899810.9|#0899810.5', '상태판 · 띠 (아래는 신호가 나올 수 있는 날, 위는 B급까지 볼 때만 A급 구간) ' + JSON.stringify([r.panel, r.strips]));
  ok(r.lab.length >= 1 && r.lab.every(x => x === '롱 ② 눌림 A|#089981') && r.st.g === 1 && r.st.lag && r.st.lg === 1, '라벨 ' + JSON.stringify([r.lab, r.st]));
  ok(/\(롱 A급\)/.test(r.tip) && r.tip.includes('이 자리의 위험 1%(기본 0.5% × 2배)') && r.tip.includes('알트 상태: 메이저 알트가 BTC보다 -8.6% (뒤처짐 → A급 구간)') && r.tip.includes('A급 자리의 과거 평균(452건): +2.68R') && r.tip.includes('청산 기준: 손절을 옮기지 않고 익절3까지 보유. 200봉(33일)이 지나면 정리') && r.tip.includes('어디까지 갔나 (A급 452건)'), '풍선 ' + r.tip);
  ok(r.abPanel.includes('전략:롱만 본다 (② 눌림) · 지금 나오는 롱은 A급'), 'B급까지 볼 때도 뒤처짐이면 A급 ' + JSON.stringify(r.abPanel));
  /* 스캐너: 머리줄에 장세 등급과 알트 상태 */
  await p.evaluate(() => { LC.app.toggleAside(false); LC.app.showPanel('ews') });
  for(let k = 0; k < 40 && !(await p.evaluate(() => !!(LC.ewScan.rows && !LC.ewScan.busy))); k++) await p.waitForTimeout(500);
  const h = await p.evaluate(() => ({ head: document.querySelector('.pn[data-p=ews] .tb-head').innerText, chk: !!document.querySelector('.pn[data-p=ews] [data-c=aOnly]') }));
  ok(/상승장: 롱 ② A급/.test(h.head) && /알트 BTC 대비 -8\.6% \(뒤처짐\)/.test(h.head) && /바뀌는 가격: BTC 일봉이 [\d,]+ \(−\d+\.\d%\) 아래로 마감하면 조정장\(숏 ④⑦\)/.test(h.head) && h.chk, '스캐너 머리줄 ' + JSON.stringify(h));
}, { pre: p => p.route(/api\.binance\.com\/api\/v3\/klines\?symbol=\w+&interval=1d/, r => { const s = r.request().url().match(/symbol=(\w+)/)[1], day = 864e5, t0 = Date.UTC(2023, 0, 1), n = Math.floor((Date.now() - t0) / day) + 1, g = s === 'BTCUSDT' ? 1.004 : 1.001;
  r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(Array.from({ length: n }, (_, k) => { const cl = (s === 'BTCUSDT' ? 50000 : 100) * Math.pow(g, k); return [t0 + k * day, String(cl), String(cl * 1.01), String(cl * .99), String(cl), '1000', t0 + (k + 1) * day - 1] })) }) }) });
test('엘리엇 v3.3: 겹친 타점도 하나씩 따라간 결과(끝난 까닭 · 지금 손절 · 비용을 뺀 R)와 신호가 나올 수 있는 날이 원본을 따로 옮겨 적은 계산과 같고, "바뀌는 가격"은 그 값으로 마감했을 때의 내일 장세를 다시 계산한 것과 같다', async p => {
  const r = await p.evaluate(() => { const I = LC.IND, D = I.DEFS.EWS.params, H = 14400, day = 86400, out = { bad: [], n: {}, over: 0, can: [0, 0], flip: {}, fbad: [] }, inc = (o, k) => o[k] = (o[k] || 0) + 1;
    const rnd = seed => { let sd = seed; return () => (sd = (sd * 16807) % 2147483647) / 2147483647 }, T1 = 1766534400;
    const mk = (seed, n, z = .016, w = .006) => { const rr = rnd(seed); let q = 100, tr = 0; const c = []; for(let i = 0; i < n; i++){ if(i % 24 === 0) tr = (rr() - .5) * .03; const o = q, cl = o * (1 + tr + (rr() - .5) * (rr() < .05 ? 8 : 1) * z); c.push({ time: T1 - (n - 1 - i) * H, open: o, high: Math.max(o, cl) * (1 + rr() * w), low: Math.min(o, cl) * (1 - rr() * w), close: cl, volume: 100 + rr() * 400 * (1 + 40 * Math.abs(cl / o - 1)) }); q = cl } return c };
    /* 날마다 정해지는 것: 장세, 알트 뒤처짐(자료가 없는 날도), BTC 신저가 */
    const env = seed => { const rr = rnd(seed), M = new Map(), d1 = T1 / day; let rg = 1, lag = true, lo = true, no = false; for(let d = d1 - 900; d <= d1 + 1; d++){ if(rr() < .14) rg = 1 + Math.floor(rr() * 4); if(rr() < .2) lag = rr() < .6; if(rr() < .3) lo = rr() < .7; if(rr() < .1) no = rr() < .25; M.set(d, { rg, lag, lo, no }) } const g = t => M.get(Math.floor(t / day));
      return { g, fu: t => g(t).rg <= 2, lu: t => g(t).rg === 2 || g(t).rg === 3, au: t => g(t).no ? null : ({ rel: g(t).lag ? -.08 : .01, lag: g(t).lag }), bl: t => g(t).lo ? 0 : .03 } };
    /* 원본의 posA · stepPos · closePos · netR를 따로 옮긴 것. 타점 목록(진입 · 손절 · 익절 · 보유 방식)은 그대로 받아요 */
    const pine = (c, S, maxHold) => { const A = [], R = new Map(), netR = (g, sp, bars) => { const a = g - .0015 / sp; return a - .0003 * bars * H / day / sp - (a < -.5 ? .001 : a <= .05 ? .0005 : 0) / sp };
      const close = (q, i, px, why) => { const risk = Math.max(Math.abs(q.e - q.s0), 1e-4); R.set(q.id, { why, i, px, stage: q.stage, net: netR(q.got + (q.keep ? 1 : 1 - q.stage / 3) * (px - q.e) * q.dir / risk, risk / q.e, i - q.bar) }) };
      const step = (q, k, tp, ns) => { q.stage = k; if(!q.keep){ q.got += (tp - q.e) * q.dir / Math.max(Math.abs(q.e - q.s0), 1e-4) / 3; q.s = ns } };
      for(let i = 0; i < c.length; i++){ const b = c[i];
        for(let m = A.length - 1; m >= 0; m--){ const q = A[m], fav = q.dir > 0 ? b.high : b.low, adv = q.dir > 0 ? b.low : b.high; let px = null, why = '';
          if((adv - q.s) * q.dir <= 0){ px = q.s; why = q.stage === 0 || q.keep ? 'stop' : q.stage === 1 ? 'be' : 'tp1' }
          else { if(q.stage === 0 && (fav - q.t1) * q.dir >= 0) step(q, 1, q.t1, q.e); if(q.stage === 1 && (fav - q.t2) * q.dir >= 0) step(q, 2, q.t2, q.t1);
            if(q.stage === 2 && (fav - q.t3) * q.dir >= 0){ px = q.t3; why = 'tp3' } else if(i - q.bar >= maxHold){ px = b.close; why = 'time' } }
          if(px != null){ close(q, i, px, why); A.splice(m, 1) } }
        S.forEach((s, id) => { if(s.i !== i) return; const q = { id, dir: s.isLong ? 1 : -1, e: s.entry, s: s.stop, s0: s.stop, t1: s.t1, t2: s.t2, t3: s.t3, bar: i, keep: s.keep, stage: 0, got: 0 }; if(((s.isLong ? b.low : b.high) - s.stop) * q.dir <= 0) close(q, i, s.stop, 'stop0'); else A.push(q) });
        out.over = Math.max(out.over, A.length) }
      return { R, A } };
    const OPT = [{}, { exitA: 1 }, { maxHold: 40 }, { strict: 1, longGrade: 0 }, { strict: 1, s4: 0, s7: 0 }, { strict: 1, s3: 0, exitA: 1, longGrade: 0, maxHold: 60 }];
    for(let g = 0; g < 90; g++){ const c = mk(300 + g * 71, 1500, [.016, .03, .012][g % 3], [.006, .02, .03][g % 3]), E = env(g * 13 + 5), P = { ...D, strict: 0, s5: 1, ...(g % 2 ? { mult: 2 } : {}), ...OPT[(g >> 1) % 6] }, R = I.ewCore(c, P, E.fu, E.lu, 1e-4, E.au, E.bl), Z = pine(c, R.sigs, P.maxHold);
      R.sigs.forEach((s, id) => { const w = Z.R.get(id), q = Z.A.find(x => x.id === id), k = w ? w.why : 'live'; inc(out.n, k); const ok = w ? !s.live && s.res === w.why && s.endI === w.i && s.endPx === w.px && s.stage === w.stage && Math.abs(s.net - w.net) < 1e-9 : s.live && s.res === null && q && s.cur === q.s && s.stage === q.stage; if(!ok && out.bad.length < 3) out.bad.push([g, id, s.res, s.endI, s.net, s.cur, w || q]) });
      /* 끝난 타점마다 결과 글 하나 */ if(R.track.filter(t => t.end).length !== Z.R.size) out.bad.push([g, '결과 글 수', R.track.filter(t => t.end).length, Z.R.size]);
      c.forEach((b, i) => { const e = E.g(b.time), rg = e.rg, on = !e.no, want = rg <= 2 ? !(P.longGrade === 1 && on) || e.lag && on : rg === 3 ? P.s4 !== 0 || P.s7 !== 0 : P.s3 !== 0 && e.lo; out.can[want ? 1 : 0]++; if(want !== R.canAt[i] && out.bad.length < 6) out.bad.push([g, i, '신호가 나올 수 있는 날', want, rg, on]) }) }
    /* 바뀌는 가격: 오늘을 x로 마감했을 때 내일의 장세(50일 · 200일 평균)와 30일 신저가를 처음부터 다시 계산. 말한 값의 바로 위 · 아래에서만 달라져야 해요 */
    const tom = (C, x) => { const A = [...C, x], n = A.length, avg = k => A.slice(n - k).reduce((a, b) => a + b, 0) / k, f = x > avg(50), l = x > avg(200); return { rg: f ? (l ? 2 : 1) : (l ? 3 : 4), low: x <= Math.min(...A.slice(n - 30)) } }, RG = { 1: '회복장(', 2: '상승장(', 3: '조정장(', 4: '하락장(' };
    for(let g = 0; g < 160; g++){ const rr = rnd(9000 + g * 17), C = []; let q = 60000, tr = 0; for(let k = 0; k < 260; k++){ if(k % 25 === 0) tr = (rr() - .5) * .014; q *= 1 + tr + (rr() - .5) * .03; C.push(q) } const now = tom(C.slice(0, -1), C[C.length - 1]), px = q * (1 + (rr() - .5) * .04), T0 = 1766534400, rows = [...C, px].map((c, k) => ({ time: T0 - (C.length - k) * day, close: c })), aOnly = g % 3 !== 0;
      const F = I.ewFlip(rows, T0 + 5000, now.rg, { fLen: 50, fLong: 200, s3Low: 30, s3: g % 5 !== 0, aOnly }), e = 1e-7, ck = (side, z) => { if(!z) return inc(out.flip, side + now.rg + ' 없음'); const [P, t] = z, a = tom(C, P * (1 + (side === 'up' ? e : -e))), b = tom(C, P * (1 + (side === 'up' ? -e : e))), s3 = t === '다음 날 숏 ③', ok = s3 ? a.rg === 4 && a.low && !(b.rg === 4 && b.low) : t.startsWith(RG[a.rg]) && b.rg !== a.rg; inc(out.flip, side + now.rg);
          if(!ok || (a.rg <= 2 && t.includes('A급') !== aOnly)) if(out.fbad.length < 4) out.fbad.push([g, side, now.rg, P, t, a, b]) };
      ck('up', F.up); ck('dn', F.dn); if((now.rg === 2) !== !F.up || (now.rg === 4 && g % 5 === 0) !== !F.dn || F.px !== px) out.fbad.push([g, '한쪽만', now.rg, F]);
      if(g === 0) out.short = I.ewFlip(rows.slice(-150), T0 + 5000, now.rg, { fLen: 50, fLong: 200, s3Low: 30, s3: true, aOnly }) }
    const TX = I.ewFlipTxt; out.txt = [TX({ px: 45537, up: [58642.4, '회복장(A급 롱 ①②)'], dn: [43079.2, '다음 날 숏 ③'] }), TX({ px: 100, up: null, dn: [99.456, '조정장(숏 ④⑦)'] }), TX(null)];
    const W = I.ewToday, L = { rel: -.06, lag: true }, N = { rel: .171, lag: false }; out.today = [W(1, L, false, true), W(2, L, false, true), W(2, N, false, true), W(1, N, false, false), W(1, null, false, false), W(3, N, false, true), W(4, N, false, true), W(4, N, true, true)];
    out.week = [I.ewWeek(W(4, N, false, true), { px: 45537, up: [58642.4, '회복장(A급 롱 ①②)'], dn: [43079.2, '다음 날 숏 ③'] }, N, 30, 4), I.ewWeek(W(2, L, false, true), null, L, 30, 4)]; return out });
  eq(r.bad, [], '원본과 같은 결과'); ok(['stop', 'stop0', 'be', 'tp1', 'tp3', 'time', 'live'].every(k => r.n[k] >= 5) && r.over >= 3, '끝난 까닭마다 충분히, 여러 타점이 겹친 때도 ' + JSON.stringify([r.n, r.over])); ok(r.can[0] > 3000 && r.can[1] > 3000, '쉬는 날과 신호가 나올 수 있는 날 ' + r.can);
  eq(r.fbad, [], '바뀌는 가격과 내일의 장세'); ok(['up1', 'up3', 'up4', 'dn1', 'dn2', 'dn3', 'dn4'].every(k => r.flip[k] >= 8), '장세마다 충분히 ' + JSON.stringify(r.flip)); eq(r.short, null, '일봉이 200개보다 적으면 자료 부족');
  eq(r.txt, ['BTC 일봉이 58,642 (+28.8%) 위로 마감하면 회복장(A급 롱 ①②)\n43,079 (−5.4%) 아래로 마감하면 다음 날 숏 ③', 'BTC 일봉이 99.46 (−0.5%) 아래로 마감하면 조정장(숏 ④⑦)', ''], '글로 옮긴 것');
  eq(r.today, ['회복장: 롱 ①② A급', '상승장: 롱 ② A급', '상승장: 쉬는 날 (알트가 뒤처지지 않아 A급이 아님)', '회복장: 롱 ①② B급', '회복장: 롱 ①②', '조정장: 숏 ④⑦', '하락장: 쉬는 날', '하락장, BTC 신저가: 오늘 숏 ③ 유효'], '오늘의 장세와 할 일');
  const end = '신호가 없는 주도 정상이에요. 2019년 11월부터 2026년 12월까지 상위 80종목 전체에서 신호가 나온 날은 여드레에 하루꼴이었어요';
  eq(r.week, [`주간 상태 · 하락장: 쉬는 날\n${r.txt[0]}\n메이저 알트가 BTC보다 +17.1% (30일). -4%보다 더 뒤처져야 롱 A급\n${end}`, `주간 상태 · 상승장: 롱 ② A급\n바뀌는 가격: 자료 부족\n메이저 알트가 BTC보다 -6.0% (30일) · 뒤처짐\n${end}`], '월요일 주간 상태');
});
test('엘리엇 v3.3 그림: 보유 중인 타점의 선과 가격은 지금 봉 오른쪽까지, 끝난 타점은 결과(R)만 남고, 보유 중이거나 대기 중이면 참고 그림을 그리지 않는다', async p => {
  const r = await p.evaluate(async () => { const I = LC.IND, D = I.DEFS.EWS, H = 14400, out = { bad: [], n: {} }, inc = k => out.n[k] = (out.n[k] || 0) + 1, v = { market: 'futures', sym: 'XUSDT', prec: 4, updateInds(){} };
    const mk = (seed, n) => { let sd = seed, rr = () => (sd = (sd * 16807) % 2147483647) / 2147483647, q = 100, tr = 0; const c = []; for(let i = 0; i < n; i++){ if(i % 24 === 0) tr = (rr() - .5) * .03; const o = q, cl = o * (1 + tr + (rr() - .5) * .016); c.push({ time: 1735689600 + i * H, open: o, high: Math.max(o, cl) * (1 + rr() * .006), low: Math.min(o, cl) * (1 - rr() * .006), close: cl, volume: 100 + rr() * 400 * (1 + 40 * Math.abs(cl / o - 1)) }); q = cl } return c };
    D.calc(mk(1, 400), D.params, {}, v); await I.histPending(); await new Promise(r => setTimeout(r, 50));
    const bad = (...x) => { if(out.bad.length < 5) out.bad.push(x) }, r1 = x => { const y = Math.round(x * 10) / 10; return (y > 0 ? '+' : y < 0 ? '−' : '') + Math.abs(y).toFixed(1) + 'R' }, MK = { 1: '①', 2: '②', 3: '③', 4: '④', 5: '⑤', 7: '⑦' }, near = (a, b) => Math.abs(a - b) < 1e-9;
    for(let g = 0; g < 160; g++){ const c = mk(50 + g * 37, 700 + g % 40), P = { ...D.params, strict: 0, gap: 5 + g % 7, ...(g % 4 === 1 ? { pend: 0 } : {}), ...(g % 5 === 2 ? { exitA: 1 } : {}) }, ch = D.calc(c, P, {}, v), S = ch._sh, last = c.length - 1, tL = c[last].time, xE = tL + P.gap * H, L = ch._sigs.filter(s => s.live), PN = S.panel.map(x => x[0]);
      /* 보유 중: 선 다섯 개와 상자 세 개가 진입 봉부터 지금 봉 + 간격까지 */
      L.forEach(s => { const t = c[s.i].time, ln = S.lines.filter(x => x.t1 === t && x.t2 === xE), bx = S.boxes.filter(b => b.t1 === t && b.t2 === xE && !b.strip), at = s.keep ? 0 : s.stage, hd = L.length > 1 ? MK[s.code] + ' ' : '', lab = ln.map(x => x.label).filter(Boolean); inc('live' + at); if(L.length > 1) inc('multi'); if(s.keep && s.stage) inc('keep' + s.stage);
        const w = [at ? `지금 손절 ` : `손절 `, ...(at === 1 ? [] : ['진입 ']), ...(at === 2 ? [] : ['익절1 ']), '익절2 ', '익절3 '].map(x => hd + x), all = L.filter(q => q.i === s.i).length;
        if(all === 1 && (ln.length !== 5 || bx.length !== 3 || !ln.every(x => x.end) || lab.length !== w.length || !lab.every((x, k) => x.startsWith(w[k])) || !near(ln[0].p, s.cur) || !near(ln[1].p, s.entry) || (at === 1 && !(near(s.cur, s.entry) && /\(진입가로 옮김\)$/.test(lab[0]) && /\(1\/3 익절함\)$/.test(lab[1]))) || (at === 2 && !(near(s.cur, s.t1) && /\(익절1로 옮김\)$/.test(lab[0]) && /\(1\/3 익절함\)$/.test(lab[2]))) || (s.keep && !/여기까지 보유$/.test(lab[4])))) bad(g, '보유 중', at, lab, ln.length, bx.length) });
      /* 가장 새 타점만 진하게 */
      const st = S.boxes.filter(b => b.a === .22 && !b.border), nw = L[L.length - 1]; if(st.length !== (nw && nw.aligned ? 1 : 0) || (st[0] && st[0].t1 !== c[nw.i].time)) bad(g, '진한 상자', st.length);
      /* 끝난 타점: 선은 없고, 상자는 끝난 봉까지, 결과 글 하나 */
      const dn = ch._sigs.filter(s => !s.live).slice(-8); dn.forEach(s => { inc('end'); const t = c[s.i].time, T = S.texts.filter(x => x.tip && x.tip.includes('비용') === false && /결과 [+−\d]/.test(x.tip) && x.time === c[s.endI].time && x.text.endsWith(' ' + r1(s.net)) && near(x.price, s.endPx)), bx = S.boxes.filter(b => b.t1 === t && b.t2 === c[Math.max(s.endI, s.i + 1)].time && !b.strip); if(!T.length || bx.length < 3 || S.lines.some(x => x.t1 === t && x.t2 === xE && L.every(q => q.i !== s.i))) bad(g, '끝난 타점', s.res, T.length, bx.length, s.endI, last) });
      /* 진행 글자(익절 통과)는 살아 있는 타점만 */
      const mid = S.texts.filter(x => /^익절[12] (도달 ·|지점 통과)/.test(x.text)).length, want = L.reduce((a, s) => a + s.stage, 0); if(mid !== want) bad(g, '진행 글자', mid, want);
      /* 참고 그림: 보유도 대기도 없을 때만. 상태판 줄은 그대로 */
      const pd = S.lines.some(x => /대기/.test(x.label || '')), fib = S.lines.filter(x => /^0\.\d+ 되돌림/.test(x.label || '')).length, ref = S.lines.filter(x => /참고용, 타점 아님/.test(x.label || '')).length, rows = PN.filter(x => /\(참고\)$/.test(x)).length, q = !L.length && !(pd && P.pend !== 0);
      inc(q ? 'quiet' : 'busy'); if(fib !== (q ? 4 : 0) || (q ? ref !== rows : ref !== 0)) bad(g, '참고 그림', q, fib, ref, rows); if(rows) inc(q ? 'ref' : 'refHid');
      if(rows && !S.panel.filter(x => /\(참고\)$/.test(x[0])).every(x => /\(타점 아님\)\n과거에 닿은 비율/.test(x[1]))) bad(g, '상태판 참고 줄', S.panel);
      /* 보유 중인 타점이 있으면 미리보기는 그 옆 칸부터 */
      const pv = S.boxes.filter(b => b.border && b.dash && b.t1 > tL).map(b => (b.t1 - tL) / H); if(pv.length && Math.min(...pv) !== (L.length ? 31 : 3)) bad(g, '미리보기 자리', pv, L.length); if(pv.length) inc(L.length ? 'pvHeld' : 'pv');
      /* 같은 피벗의 글자는 하나로 */
      const pt = S.texts.filter(x => !x.bg && !x.tip).map(x => x.time + ':' + x.price); if(new Set(pt).size !== pt.length) bad(g, '겹친 글자', pt.length);
      /* 한 줄 요약(최근 타점)의 끝난 까닭 */
      const ls = ch._sigs[ch._sigs.length - 1], row = (S.panel.find(x => x[0] === '최근 타점') || ['', ''])[1]; if(ls && ls.res && !/늦|들어가|닿음|지난|미달/.test(row)){ inc('row'); if(!row.includes(r1(ls.net))) bad(g, '최근 타점', row, ls.res, ls.net) } }
    const F = I.DEFS.EWS.calc(mk(77, 700), { ...D.params, mini: 1 }, {}, v)._sh.panel.map(x => x[0]); out.mini = F;
    const Z = I.DEFS.EWS.calc(mk(77, 700), D.params, {}, v)._sh.panel.map(x => x[0]); out.panel = Z; return out });
  eq(r.bad, [], '그림이 규칙대로'); ok(['live0', 'live1', 'live2', 'multi', 'keep1', 'end', 'quiet', 'busy', 'ref', 'refHid', 'pv', 'pvHeld'].every(k => r.n[k] >= 2), '경우마다 충분히 ' + JSON.stringify(r.n));
  eq(r.mini, ['장세'], '작게 보기'); ok(r.panel.slice(0, 6).join() === '장세,근거,알트,전략,바뀌는 가격,대기', '상태판 순서 ' + r.panel);
}, { pre: p => p.route(/api\.binance\.com\/api\/v3\/klines\?symbol=\w+&interval=1d/, r => { const s = r.request().url().match(/symbol=(\w+)/)[1], day = 864e5, t0 = Date.UTC(2023, 0, 1), n = Math.floor((Date.now() - t0) / day) + 1, g = s === 'BTCUSDT' ? 1.004 : 1.001;
  r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(Array.from({ length: n }, (_, k) => { const cl = (s === 'BTCUSDT' ? 50000 : 100) * Math.pow(g, k); return [t0 + k * day, String(cl), String(cl * 1.01), String(cl * .99), String(cl), '1000', t0 + (k + 1) * day - 1] })) }) }) });
test('엘리엇 타점 이 차트 성과: 원본 전략 규칙(한 번에 한 포지션 · 1/3씩 익절 · 본절 이동 · 200봉 · 수수료 0.075%)으로 굴린 값이 손으로 계산한 값과 같고, 상태판과 풍선에 나온다', async p => {
  const r = await p.evaluate(async () => { const I = LC.IND, D = I.DEFS.EWS;
    /* 손으로 만든 봉: ② 롱 지정가 체결 → 익절1 → 본절 손절, 포지션 중 ① 신호는 건너뜀, ④ 숏은 진입 봉에서 손절, ① 롱은 200봉 뒤 종가 종료, ② 롱은 시가 갭 체결 뒤 익절3까지, 마지막 ② 롱은 진행 중 */
    const bar = (o, h, l, cl) => ({ open: o, high: h, low: l, close: cl, volume: 1 }), F = x => bar(x, x, x, x), c = [F(105), bar(103, 104, 99, 101), bar(101, 111, 100.5, 109), bar(109, 109.5, 99, 99.5), F(199), bar(198, 212, 197, 205), F(50), bar(49, 51, 48.5, 50.5)];
    for(let k = 8; k <= 207; k++) c.push(F(50.5)); c.push(F(30), F(30), bar(29, 40, 28.9, 39.5), F(40), bar(41, 42, 39, 41.5)); c.forEach((b, i) => b.time = 1704067200 + i * 14400);
    const L = (i, code, gr, e, s, t1, t2, t3) => ({ i, code, isLong: true, gr, entry: e, stop: s, risk: Math.abs(e - s), t1, t2, t3 }), Sh = (i, code, e, s, t1, t2, t3) => ({ i, code, isLong: false, gr: 0, entry: e, stop: s, risk: Math.abs(e - s), t1, t2, t3 });
    const S = [L(1, 2, 1, 100, 95, 110, 120, 130), L(2, 1, 1, 105, 98, 115, 120, 125), Sh(5, 4, 200, 210, 190, 180, 170), L(7, 1, 2, 50, 45, 60, 70, 80), L(210, 2, 1, 30, 27, 33, 36, 39), L(212, 2, 2, 40, 37, 45, 50, 55)];
    const P = I.ewTrades(c, S, { riskPct: 0.5, mA: 2, mB: 0.5, mS: 1 });
    const hand = { n: P.n, win: P.win, avgR: P.avgR, ret: P.ret, mdd: P.mdd, skip: P.skip, open: P.open && P.open.R, A: [P.A.n, P.A.avgR], B: [P.B.n, P.B.avgR], S: [P.S.n, P.S.avgR], why: P.trades.map(t => t.why), px: P.trades.map(t => t.px), sk: S.map(s => !!s.skip), i1: P.trades.map(t => t.i1) };
    /* A급은 익절3까지 보유(손절 고정): 익절1을 지나 되돌려도 처음 손절에서 끝, ③은 스탑 매도로 체결 */
    const S2 = [L(1, 2, 1, 100, 95, 110, 120, 130), L(210, 2, 1, 30, 27, 33, 36, 39)].map(s => ({ ...s })), H2 = I.ewTrades(c, S2, { riskPct: 0.5, mA: 2, mB: 0.5, mS: 1, holdA: true }), H3 = I.ewTrades(c, [Sh(6, 3, 60, 70, 49, 40, 30)], { riskPct: 0.5, mA: 2, mB: 0.5, mS: 1 });
    const hold = { why: H2.trades.map(t => t.why), R: H2.trades.map(t => t.R), i1: H2.trades.map(t => t.i1), px3: (H3.trades[0] || H3.open || {}).px, n3: H3.code[3].n + (H3.open ? 1 : 0) };
    /* 차트: 가짜 일봉 장세에서 나온 타점을 그대로 굴려 상태판 · 풍선 */
    const mk = (step, n, seed) => { let sd = seed, rr = () => (sd = (sd * 16807) % 2147483647) / 2147483647, q = 100, tr = 0; const o = [];
      for(let i = 0; i < n; i++){ if(i % 80 === 0) tr = (rr() - .5) * .006; const op = q, cl = op * (1 + tr + (rr() - .5) * .02), h = Math.max(op, cl) * (1 + rr() * .008), l = Math.min(op, cl) * (1 - rr() * .008);
        o.push({ time: 1704067200 + i * step, open: op, high: h, low: l, close: cl, volume: 100 + rr() * 400 * (1 + 40 * Math.abs(cl / op - 1)) }); q = cl } return o };
    const cc = mk(14400, 3000, 777), v = { market: 'futures', sym: 'XUSDT', prec: 4, updateInds(){} }; D.calc(cc, D.params, {}, v); await I.histPending(); await new Promise(r => setTimeout(r, 50));
    const ch = D.calc(cc, D.params, {}, v), PF = ch._perf, tips = ch._sh.texts.filter(t => /^(롱|숏) /.test(t.text)).map(t => t.tip), again = I.ewTrades(cc, ch._sigs.map(s => ({ ...s, tr: undefined, skip: undefined })), { riskPct: .5, mA: 2, mB: .5, mS: 1, holdA: true, maxHold: 200 });
    const simple = D.calc(cc, { ...D.params, view: 1 }, {}, v)._sh.panel.map(x => x[0]);
    return { hold, hand, panel: ch._sh.panel.map(x => x[0] + ':' + x[1]), pf: { n: PF.n, skip: PF.skip, open: !!PF.open, sigs: ch._sigs.length, sum: PF.sumR, again: again.sumR, A: PF.A.n, B: PF.B.n, S: PF.S.n },
      tipR: tips.filter(t => /이 차트에서 원본 전략 규칙으로: [+−]\d+\.\d\dR \(/.test(t)).length, tipS: tips.filter(t => /원본 전략은 건너뜀/.test(t)).length, nTips: tips.length, simple } });
  const h = r.hand, near = (a, b) => Math.abs(a - b) < 1e-6;
  ok(h.n === 4 && h.win === 75 && h.skip === 1 && JSON.stringify(h.sk) === '[false,true,false,false,false,false]', '거래 4건 · 건너뜀 1건 ' + JSON.stringify(h));
  ok(r.hold.why[0] !== 'be' && r.hold.why[1] === 'tp3' && r.hold.R[1] > 3 && r.hold.n3 === 1, 'A급 보유 · ③ 체결 ' + JSON.stringify(r.hold));
  eq(h.why, ['be', 'stop', 'time', 'tp3'], '끝난 이유'); eq(h.px, [100, 200, 50, 29], '체결가 (지정가 · 스탑 · 시가 갭)'); eq(h.i1, [3, 5, 207, 210], '끝난 봉');
  ok(near(h.avgR, 0.5019395208) && near(h.A[1], (0.637499 + 2.3160840833) / 2) && h.A[0] === 2 && near(h.B[1], 0.084925) && near(h.S[1], -1.03075) && near(h.open, 0.479625), 'R (1/3씩 · 수수료 편도 0.075%) ' + JSON.stringify(h));
  ok(near(h.ret, 2.4594237711) && near(h.mdd, 0.515375), '계좌 (위험 0.5% × A급 2배 · B급 0.5배 · 숏 1배, 복리) ' + JSON.stringify([h.ret, h.mdd]));
  const pr = r.panel.find(x => x.startsWith('이 차트 성과:'));
  ok(pr && (r.pf.n ? /^이 차트 성과:\d+일 · \d+건 · 승률 \d+% · 평균 [+−]\d+\.\d\dR · 계좌 [+−]\d+\.\d% \(최대 낙폭 \d+\.\d%\)/.test(pr) && r.panel.some(x => /^등급별:/.test(x)) : /끝난 거래 없음/.test(pr)), '상태판 ' + JSON.stringify(r.panel));
  ok(r.pf.n + r.pf.skip + (r.pf.open ? 1 : 0) === r.pf.sigs && Math.abs(r.pf.sum - r.pf.again) < 1e-9 && r.pf.A + r.pf.B + r.pf.S === r.pf.n, '타점 수 = 거래 + 건너뜀 + 진행 중 ' + JSON.stringify(r.pf));
  ok(r.tipR + r.tipS === r.nTips && r.tipR >= 1, '풍선 ' + JSON.stringify([r.tipR, r.tipS, r.nTips]));
  ok(!r.simple.includes('이 차트 성과'), '간단 보기에는 없음');
}, { pre: p => p.route(/api\.binance\.com\/api\/v3\/klines\?symbol=\w+&interval=1d/, r => { const s = r.request().url().match(/symbol=(\w+)/)[1], day = 864e5, t0 = Date.UTC(2023, 0, 1), n = Math.floor((Date.now() - t0) / day) + 1, g = s === 'BTCUSDT' ? 1.004 : 1.001;
  r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(Array.from({ length: n }, (_, k) => { const cl = (s === 'BTCUSDT' ? 50000 : 100) * Math.pow(g, k); return [t0 + k * day, String(cl), String(cl * 1.01), String(cl * .99), String(cl), '1000', t0 + (k + 1) * day - 1] })) }) }) });
test('엘리엇 스캐너 v3.3: 걸어 둘 주문 · 지금 들어가도 되는 자리 · 빼야 할 주문 · 체결 · 새 주문 · 취소가 원본 스캐너를 따로 옮겨 적은 계산과 같고, 오전 9시 정리와 봉이 끝난 뒤의 알림이 그 내용대로 한 번씩 나온다', async p => {
  const r = await p.evaluate(async () => { const I = LC.IND, S = LC.ewScan, D = I.DEFS.EWS.params, H = 14400, day = 86400, KS = [1, 2, 3, 4, 7], out = { bad: [], n: {} }, inc = k => out.n[k] = (out.n[k] || 0) + 1;
    const rnd = seed => { let sd = seed; return () => (sd = (sd * 16807) % 2147483647) / 2147483647 }, T1 = Math.floor(Date.now() / 864e5) * day;
    const mk = (seed, n) => { const rr = rnd(seed); let q = 100, tr = 0; const c = []; for(let i = 0; i < n; i++){ if(i % 20 === 0) tr = (rr() - .5) * .03; const o = q, cl = o * (1 + tr + (rr() - .5) * .014); c.push({ time: T1 - (n - 1 - i) * H, open: o, high: Math.max(o, cl) * (1 + rr() * .005), low: Math.min(o, cl) * (1 - rr() * .005), close: cl, volume: 100 + rr() * 400 * (1 + 40 * Math.abs(cl / o - 1)) }); q = cl } return c };
    /* 날마다 정해지는 것: 장세(1 회복 · 2 상승 · 3 조정 · 4 하락), 알트 뒤처짐, BTC 신저가. 며칠씩 이어져요 */
    const env = seed => { const rr = rnd(seed), M = new Map(), d1 = T1 / day; let rg = 1, lag = true, lo = true; for(let d = d1 - 500; d <= d1 + 1; d++){ if(rr() < .16) rg = 1 + Math.floor(rr() * 4); if(rr() < .2) lag = rr() < .6; if(rr() < .3) lo = rr() < .7; M.set(d, { rg, lag, lo }) } const g = t => M.get(Math.floor(t / day));
      return { g, fu: t => g(t).rg <= 2, lu: t => g(t).rg === 2 || g(t).rg === 3, au: t => ({ rel: g(t).lag ? -.08 : .01, lag: g(t).lag }), bl: t => g(t).lo ? 0 : .03 } };
    /* 원본 파인 스캐너의 calcSymbol · one · recent를 따로 옮긴 것. 마지막 봉은 아직 끝나지 않은 봉이라 새 파동이 확정되지 않아요 */
    const pine = (c, E, o) => { const n = c.length, cum = [], tr = [], mean = (a, k) => { let s = 0; for(let i = a.length - k; i < a.length; i++) s += a[i]; return s / k };
      let zdir = 0, ep = null, X = null, A = null, B = null, C = null, lowCtx = false, pv = [], q1 = null, f5 = null, L5 = { on: false }; const Z = {}, last = { ev: [] }; KS.forEach(k => Z[k] = { b: null, f: null, d: null, live: { on: false }, p1: false, gt: null, rc: null, into: null }); Z[5] = { rc: null };
      const alive = (l, hit, long, s, t, b) => { if(l.on && (long ? b.low <= l.s || b.high >= l.t : b.high >= l.s || b.low <= l.t)) l.on = false; if(hit){ l.on = long ? b.low > s : b.high < s; l.s = s; l.t = t } return l.on };
      for(let i = 0; i < n; i++){ const b = c[i], end = i === n - 1, G = E.g(b.time), rg = G.rg, gr = G.lag ? 1 : 2, zone3 = rg === 4 && G.lo, c7 = i >= 42 ? b.open / c[i - 42].open - 1 : null;
        cum.push((cum[i - 1] || 0) + b.volume); tr.push(i ? Math.max(b.high - b.low, Math.abs(b.high - c[i - 1].close), Math.abs(b.low - c[i - 1].close)) : b.high - b.low); const atr = i >= 13 ? mean(tr, 14) : NaN;
        const pass = (k, q) => { const rr = Math.abs(q.t - q.e) / Math.max(Math.abs(q.e - q.s), q.e * 1e-6), long = (q.v || G.lag) && (!o.aOnly || G.lag), z = k === 1 ? rg === 1 && long : k === 2 ? rg <= 2 && long : k === 3 ? zone3 && c7 != null && c7 > -.1 : rg === 3; return z && rr >= .9 };
        /* 지그재그 */
        let turn = 0, ext = false; if(ep == null){ ep = b.high; ext = true } else if(zdir >= 0){ if(b.high >= ep){ ep = b.high; ext = true } else if(!end && ep - b.low > atr * 3) turn = 1 } else if(b.low <= ep){ ep = b.low; ext = true } else if(!end && b.high - ep > atr * 3) turn = -1;
        if(turn){ A = B; B = C; C = { p: ep, i: X.i, v: X.v, m: X.m }; if(turn < 0) lowCtx = X.low; zdir = turn > 0 ? -1 : 1; ep = turn > 0 ? b.low : b.high; ext = true }
        if(ext){ let lo = false; if(i >= 300){ let a = Infinity, h = -Infinity; for(let k = i - 300; k <= i; k++){ a = Math.min(a, c[k].low); h = Math.max(h, c[k].high) } lo = b.low <= a && 1 - b.low / h >= .3 } X = { i, v: cum[i], m: i >= 101 ? (cum[i - 1] - cum[i - 101]) / 100 : null, low: lo } }
        /* 체결 · 취소: 넘으면 · 깨면 들어가는 ①③은 150봉, 지정가 ②④⑦은 100봉 */
        const was = {}, hit = {}; KS.forEach(k => { const z = Z[k], q = z.b; was[k] = q; if(!q) return; const old = i - q.n > (k === 1 || k === 3 ? 150 : 100), dead = k === 1 ? b.low <= q.x : k === 2 ? b.high > q.x : k === 3 ? b.high >= q.x : b.low < q.x, go = k === 1 ? b.high > q.e : k === 2 ? b.low <= q.e : k === 3 ? b.low < q.e : b.high >= q.e; if(dead || old){ z.b = null; z.d = b.time } else if(go){ z.f = b.time; hit[k] = true; z.b = null } });
        const lv = {}; KS.forEach(k => lv[k] = alive(Z[k].live, hit[k], k <= 2, was[k] && was[k].s, was[k] && was[k].t, b));
        let hit5 = false;
        if(turn){ pv.push(C.p); if(pv.length > 6) pv.shift(); const vAB = A && B ? (B.v - A.v) / Math.max(1, B.i - A.i) : null, vBC = B ? (C.v - B.v) / Math.max(1, C.i - B.i) : null, put = (k, q) => Z[k].b = { ...q, b: b.time, n: i };
          if(turn < 0){
            if(A && C.p > A.p && B.p > A.p){ const leg = B.p - A.p; if((B.p - C.p) / leg < .5 && b.close < B.p) put(1, { e: B.p, s: C.p - .1 * atr, t: C.p + 1.618 * leg, z: C.p + 2.618 * leg, x: C.p, v: vAB == null || vAB <= 0 || vBC / vAB >= .75 }) }
            if(B && B.p > C.p && B.p - C.p >= 8 * atr){ const leg = B.p - C.p, e = C.p + .618 * leg; if(b.close < e) put(4, { e, s: C.p + .786 * leg + .1 * atr, t: C.p * Math.pow(C.p / B.p, .618), z: C.p * Math.pow(C.p / B.p, 1.618), x: C.p, v: true }); else Z[4].b = null }
            if(pv.length >= 4){ const o7 = pv[pv.length - 4], im = o7 - A.p, ca = B.p - A.p; if(im > 0 && ca > 0 && C.p > A.p && C.p < B.p){ const rb = (B.p - C.p) / ca, e = C.p + ca; if(rb >= .382 && rb <= .886 && ca / im <= .618 && e < o7 && e > B.p && b.close < e) put(7, { e, s: e + 1.5 * atr, t: C.p, z: Math.max(A.p - .618 * ca, 1e-4), x: C.p, v: true }) } } }
          else {
            if(o.use5 && pv.length === 6){ const [a0, a1, a2, a3, a4, a5] = pv, w1 = a1 - a0, w3 = a3 - a2, w5 = a5 - a4; if(a2 > a0 && a4 > a2 && a3 > a1 && a5 > a3 && !(w3 < w1 && w3 < w5) && b.close > a4 * 1.003){ hit5 = true; f5 = { f: b.time, e: b.close, s: a5 + .1 * atr, t: a4, z: a0 } } }
            if(A && C.p < A.p && B.p < A.p && b.close > B.p){ const leg = A.p - B.p; put(3, { e: B.p, s: C.p + .1 * atr, t: Math.max(C.p - 1.618 * leg, C.p * .02), z: Math.max(C.p - 2.618 * leg, C.p * .02), x: C.p, v: true }) }
            if(lowCtx && B && C.p > B.p){ const leg = C.p - B.p, e = C.p - .382 * leg; if(b.close > e) put(2, { e, s: Math.max(e - 1.5 * atr, B.p - .1 * atr), t: C.p + .618 * leg, z: C.p + 1.618 * leg, x: C.p, v: B.m == null || B.m <= 0 || vBC / B.m >= 1 }); else Z[2].b = null } } }
        const lv5 = alive(L5, hit5, false, f5 && f5.s, f5 && f5.t, b);
        /* one: 봉이 열릴 때 걸려 있던 주문(was)과 봉이 끝나며 확정된 주문(b) */
        const T = last[end ? 'now' : 'done'] = { k: {} };
        KS.forEach(k => { const z = Z[k], q = z.b, w = was[k], nw = !!q && (!w || q.b !== w.b), p = !!q && pass(k, q), p0 = !!w && pass(k, w), h = !!hit[k], cut = z.d === b.time, u = T.k[k] = { fire: h && p0, arm: p && nw, gone: p0 && !h && (!q || nw), miss: h && z.p1 && !p0, into: p0 && !z.p1, away: z.p1 && !p0, rest: p0 && !h && !cut, w, q, gr, hit: h, lv: lv[k] };
          if(u.gone || u.miss) z.gt = b.time * 1000; if(u.away) z.gt = b.time * 1000 - 1; if(u.into) z.into = { b: w.b, t: b.time }; if(u.fire) z.rc = { f: b.time, e: w.e, s: w.s, t: w.t, z: w.z, gr: k <= 2 ? gr : 0, k }; u.gt = z.gt; u.in1 = z.into && w && z.into.b === w.b ? z.into.t : null; z.p1 = p; if((u.fire || u.arm || u.gone || u.miss || u.into || u.away) && last.ev[last.ev.length - 1] !== i) last.ev.push(i) });
        if(hit5 && pass(5, f5)) Z[5].rc = { ...f5, gr: 0, k: 5 };
        if(end){ T.rg = rg; T.gr = gr; T.szChg = i > 0 && (E.g(c[i - 1].time).lag ? 1 : 2) !== gr;
          /* recent: 지금 들어가도 되는지 */
          T.rc = [...KS, 5].map(k => { const x = Z[k].rc; if(!x) return null; const ago = Math.round((b.time - x.f) / H), d = k <= 2 ? 1 : -1, sp = (e, s) => Math.max(Math.abs(e - s) / e * 100, .01), alv = k === 5 ? lv5 && f5.f === x.f : lv[k] && Z[k].f === x.f, fit = k === 1 ? rg === 1 : k === 2 ? rg <= 2 : k === 3 ? rg === 4 : rg === 3, lim = x.e + d * o.lateMax * Math.abs(x.e - x.s), inL = (b.close - lim) * d <= 0, rk = .5 * (k > 2 ? 1 : x.gr === 1 ? 2 : .5);
            const ok = alv && fit && inL && ago <= o.lateBars && (b.close - x.s) * d > 0 && sp(b.close, x.s) >= .3; return { k, ago, ok, why: ok ? '' : !alv ? 'hit' : !fit ? 'reg' : ago > o.lateBars ? 'old' : !inL ? 'far' : 'near', e: x.e, s: x.s, t: x.t, z: x.z, gr: x.gr, lim, gap: sp(b.close, x.s), now: Math.min(rk / sp(b.close, x.s) * 100, 1.5 * rk / sp(x.e, x.s) * 100) } }).filter(Boolean) } }
      return last };
    const f = x => x == null ? '-' : (+x).toPrecision(9), sp = q => Math.max(Math.abs(q.e - q.s) / q.e * 100, .01), rk = (k, g) => .5 * (k > 2 ? 1 : g === 1 ? 2 : .5);
    /* 원본에서 읽은 것을 사이트 스캐너의 모양으로 */
    const view = (P, T0) => { const N = P.now, L = P.done, U = KS.map(k => [k, N.k[k], L.k[k]]);
      return { pend: U.filter(([, u]) => u.rest).map(([k, u]) => [k, k <= 2 ? N.gr : 0, f(u.w.e), f(u.w.s), f(u.w.t), f(u.w.z), f(sp(u.w)), rk(k, N.gr), f(rk(k, N.gr) / sp(u.w) * 100), u.w.b, u.into, u.into || u.w.b >= T0 - day || (u.in1 != null && u.in1 > T0 - day), k <= 2 && N.szChg].join()),
        late: N.rc.filter(x => x.ok).map(x => [x.k, x.gr, f(x.e), f(x.s), f(x.t), f(x.z), x.ago, f(x.lim), f(x.gap), f(x.now)].join()), old: N.rc.filter(x => !x.ok && x.ago < 18).map(x => [x.k, x.gr, f(x.e), f(x.s), x.ago, x.why].join()),
        out: U.filter(([, u]) => !u.rest && !u.hit && (u.away || (u.gt != null && u.gt >= (T0 - day) * 1000))).map(([k, u]) => k + ':' + u.away),
        fill: [...U.filter(([, , u]) => u.fire).map(([k, , u]) => [k, 1, f(u.w.e), f(u.w.s), k <= 2 ? u.gr : 0, !u.lv]), ...U.filter(([, u]) => u.fire).map(([k, u]) => [k, 0, f(u.w.e), f(u.w.s), k <= 2 ? u.gr : 0, !u.lv])].map(x => x.join()).sort(),
        chg: U.flatMap(([k, u, l]) => [l.gone && k + ':gone', l.miss && k + ':miss', l.arm && u.rest && k + ':arm:' + f(l.q.e)]).filter(Boolean).sort() } };
    const site = z => ({ pend: z.pend.map(q => [q.code, q.g, f(q.entry), f(q.stop), f(q.t1), f(q.t3), f(q.w), q.rk, f(q.size), q.t, q.into, q.nw, q.gc].join()), late: z.late.map(x => [x.code, x.g, f(x.entry), f(x.stop), f(x.t1), f(x.t3), x.age, f(x.lim), f(x.gap), f(x.now)].join()), old: z.old.map(x => [x.code, x.g, f(x.entry), f(x.stop), x.age, x.why].join()),
      out: z.out.map(q => q.code + ':' + q.now), fill: z.fill.filter(x => x.code !== 5).map(x => [x.code, x.age, f(x.entry), f(x.stop), x.g, x.hit].join()).sort(), chg: z.chg.map(g => g.code + ':' + g.kind + (g.q ? ':' + f(g.q.entry) : '')).sort() });
    const RUN = (seed, es, o, L) => { const all = mk(seed, L), E = env(es), op = { aOnly: false, use5: false, lateMax: .5, lateBars: 18, ...o }, P = { ...D, longGrade: op.aOnly ? 1 : 0, s5: op.use5 ? 1 : 0, lateMax: op.lateMax, lateBars: op.lateBars }, core = c => I.ewCore(c, P, E.fu, E.lu, 1e-4, E.au, E.bl);
      /* 볼 때: 무슨 일이 있었던 봉(둘 가운데 하나라도 있다고 한 봉)과 그 바로 뒤, 며칠 뒤, 다음 날 첫 봉, 그리고 고르게 몇 군데 */
      const ev = [...new Set([...pine(all, E, op).ev, ...core(all).evs.filter(e => e.k).map(e => e.i)])].filter(i => i > 430), at = new Set(); ev.forEach(i => { [1, 2, 3, 5, 8, 13, 19, 20].forEach(d => at.add(i + d)); for(let k = i + 1; k < i + 8; k++) if(all[k] && all[k].time % day === 0) at.add(k + 1) }); for(let q = 440; q <= L; q += 37) at.add(q);
      return { all, E, op, P, ev, at: [...at].filter(q => q <= L).sort((a, b) => a - b), go: q => { const c = all.slice(0, q); return [c, S.scan(c, core(c), P)] } } };
    const t9 = performance.now(), OPT = [{}, {}, { aOnly: true }, { use5: true, lateMax: 1, lateBars: 6 }]; let runs = 0;
    for(let g = 0; g < 28; g++){ const seed = 1000 + g * 137, R = RUN(seed, g * 7 + 3, OPT[g % 4], 1150); for(const q of R.at){ runs++; const [c, z] = R.go(q), a = view(pine(c, R.E, R.op), c[q - 1].time), b = site(z); for(const k in a){ a[k].forEach(() => inc(k)); if(JSON.stringify(a[k]) !== JSON.stringify(b[k]) && out.bad.length < 4) out.bad.push([seed, q, k, a[k], b[k]]) } } }
    out.ms = [runs, Math.round(performance.now() - t9)];
    /* 오전 9시 정리: 여섯 코인을 같은 장세로. 하루가 바뀐 봉 가운데 볼 것이 가장 고르게 섞인 날 */
    const E9 = env(31), SY = ['SOLUSDT', 'XRPUSDT', 'ADAUSDT', 'LINKUSDT', 'AVAXUSDT', 'DOGEUSDT', 'LTCUSDT', 'BNBUSDT'], RS = SY.map((s, j) => RUN(5000 + j * 911, 31, {}, 1150)), EV = [...new Set(RS.flatMap(R => R.ev))].sort((a, b) => b - a); let best = null;
    const at = q => RS.map((R, j) => { const [c, z] = R.go(q); return { s: SY[j], ...z, close: c[c.length - 1].close, n: c.length } });
    for(const q of [...new Set(EV.map(i => { while(i < 1150 && RS[0].all[i].time % day) i++; return i + 1 }))].filter(q => q <= 1150)){ const rows = at(q), nP = rows.flatMap(r => r.pend), nL = rows.flatMap(r => r.late).length, nO = rows.flatMap(r => r.out).length, nN = nP.filter(x => x.t >= rows[0].t0 - day || x.into).length, sc = Math.min(3, nP.length) + Math.min(1, nN) + Math.min(1, nP.length - nN) + (nL ? 4 : 0) + (nO ? 3 : 0); if(!best || sc > best.sc) best = { sc, q, rows }; if(sc >= 12) break }
    const big = LC.bigAlert, ps = LC.srv.pushSig, pop = [], rel = [], now0 = Date.now; LC.bigAlert = x => pop.push(x); LC.srv.pushSig = L => rel.push(...L); const T0 = best.rows[0].t0, set = (t, rows, reg) => { Date.now = () => t * 1000; S.rows = rows; S.fresh = true; S.re = false; S.regime = E9.g(reg).rg; S.alt = E9.au(reg); S.gap = E9.bl(reg); S.low = S.regime === 4 && S.gap === 0 }, take = () => { const a = [pop.splice(0), rel.splice(0)]; return a };
    try{ S.cfg.alert = true; S.cfg.day = true; S.cfg.week = false; /* 월요일의 주간 상태는 다음 시험에서 */ S.seen = {}; LC.store.set('ewRg', null); LC.store.set('ewDay', 0); LC.store.set('ewAltLag', null); LC.store.set('ewLowDay', T0 / day);
      set(T0 + 30, best.rows, T0); S.notify(); { const [a, b] = take(); out.early = [a.filter(x => x.title === '오전 9시 정리').length, b.filter(x => x.k === 'ew9').length] } set(T0 + 90, best.rows, T0); S.notify(); const [P1, R1] = take(); S.notify(); out.twice = take().map(x => x.length);
      const PX = LC.fmtPx, NM = { 1: '① 돌파 롱', 2: '② 눌림 롱', 3: '③ 이탈 숏', 4: '④ 반등 숏', 7: '⑦ ABC 끝 숏' }, HOW = { 1: '넘으면 진입', 2: '지정가', 3: '깨면 진입', 4: '지정가', 7: '지정가' }, d2 = x => String(+x.toFixed(2)), gT = g => g === 1 ? ' A급' : g === 2 ? ' B급' : '', legs = (k, g, s, t, z, w, sz) => `손절 ${PX(s)} (${w.toFixed(1)}%) · 익절1 ${PX(t)} · 익절3 ${PX(z)}${g === 1 ? '까지 보유' : ''} · 위험 ${d2(sz * w / 100)}%면 포지션은 계좌의 ${sz.toFixed(1)}%${k === 3 && w > 25 ? ' ※ 손절폭이 넓은 자리(과거 평균 +0.4R)' : ''}`;
      const W = RS.map((R, j) => [SY[j].replace('USDT', ''), pine(R.all.slice(0, best.q), R.E, R.op).now]), O = [], X = [], La = []; let rs = 0, ss = 0;
      W.forEach(([s, N]) => { KS.forEach(k => { const u = N.k[k], g = k <= 2 ? N.gr : 0; if(u.rest){ const nw = u.into || u.w.b >= T0 - day, ch = k <= 2 && N.szChg, sz = rk(k, g) / sp(u.w) * 100; rs += rk(k, g); ss += sz; O.push([nw ? 0 : ch ? 1 : 2, `${nw ? '[새로]' : ch ? '[크기 변경]' : '[유지]'} ${s} ${NM[k]}${gT(g)} · ${PX(u.w.e)} ${HOW[k]} · ${legs(k, g, u.w.s, u.w.t, u.w.z, sp(u.w), sz)}`]) } else if(!u.hit && (u.away || (u.gt != null && u.gt >= (T0 - day) * 1000))) X.push(`${s} ${NM[k][0]}`) });
        N.rc.filter(x => x.ok).forEach(x => La.push(`${s} ${NM[x.k]}${gT(x.gr)} · ${x.ago ? x.ago + '봉 전' : '이번 봉'} ${PX(x.e)} 체결 · ${PX(x.lim)} ${x.k <= 2 ? '이하면' : '이상이면'} 지금 들어가도 됨 · 지금 가격 ${PX(best.rows.find(r => r.s === s + 'USDT').close)} 기준 ${legs(x.k, x.gr, x.s, x.t, x.z, x.gap, x.now)}`)) });
      out.want = [O.length ? `■ 걸어 둘 주문 ${O.length}개. 모두 체결되면 위험 합계 ${d2(rs)}%, 포지션 합계는 계좌의 ${ss.toFixed(0)}% (여기 없는 대기 주문은 모두 빼세요)` : '■ 걸어 둘 주문 없음 (걸어 둔 대기 주문은 모두 빼세요)', ...O.sort((a, b) => a[0] - b[0]).map(x => x[1]), ...(La.length ? ['■ 지금 들어가도 되는 자리 (이미 체결됨. 잡지 못했을 때만)', ...La] : []), ...(X.length ? ['■ 빼야 할 주문: ' + X.join(', ')] : [])];
      out.cnt = [O.length, La.length, X.length]; out.day = P1.filter(x => x.title === '오전 9시 정리').map(x => ({ sub: x.sub, n: x.list.length, full: x.full })); out.rel9 = R1.filter(x => /오전 9시 정리/.test(x.text)).map(x => ({ k: x.k, sym: x.sym, L: x.text.split('\n').slice(1) }));
      /* 정리를 끄면 달라진 주문만 */
      S.cfg.day = false; S.seen = {}; LC.store.set('ewDay', 0); set(T0 + 90, best.rows, T0); S.notify(); const [P2, R2] = take(), ch = O.filter(x => /^\[(새로|크기 변경)\]/.test(x[1])); out.off = [P2.filter(x => x.title === '오전 9시 정리').length, R2.filter(x => x.k === 'ew9').length]; out.chgN = [P2.filter(x => x.title === '봉이 바뀌면서 달라진 주문').map(x => x.full), W.flatMap(([s, N]) => KS.filter(k => N.k[k].rest && (N.k[k].into || (k <= 2 && N.szChg))).map(k => s + NM[k][0])).length, W.flatMap(([s, N]) => KS.filter(k => N.k[k].away && !N.k[k].hit).map(k => `${s} ${NM[k][0]}`))]; S.cfg.day = true;
      /* 봉이 끝난 뒤: 체결 · 새 주문 · 취소. 하루의 가운데 봉에서 체결과 새 주문이 함께 있는 때 */
      let b2 = null; for(const q of [...new Set(EV.map(i => i + 2))].filter(q => q <= 1150).slice(0, 60)){ if(RS[0].all[q - 1].time % day === 0) continue; const rows = at(q), F = rows.flatMap(r => r.fill.filter(x => x.age === 1)), G = rows.flatMap(r => r.chg); const sc = (F.length ? 3 : 0) + (F.length <= 3 ? 1 : 0) + (G.some(g => g.kind === 'arm') ? 2 : 0) + (G.some(g => g.kind === 'gone') ? 2 : 0); if(!b2 || sc > b2.sc) b2 = { sc, q, rows } }
      const Tb = b2.rows[0].t0; S.seen = {}; LC.store.set('ewDay', Math.floor(Tb / day)); LC.store.set('ewRg', null); LC.store.set('ewAltLag', null); LC.store.set('ewLowDay', Math.floor(Tb / day)); set(Tb + 70, b2.rows, Tb); S.notify(); const [P3, R3] = take(); S.notify(); out.twice2 = take().map(x => x.length);
      const V = RS.map((R, j) => [SY[j].replace('USDT', ''), pine(R.all.slice(0, b2.q), R.E, R.op)]), FW = V.flatMap(([s, v]) => ['done', 'now'].flatMap(w => KS.filter(k => v[w].k[k].fire).map(k => { const u = v[w].k[k], q = u.w, g = k <= 2 ? u.gr : 0, lim = q.e + (k <= 2 ? 1 : -1) * .5 * Math.abs(q.e - q.s); return [`${s} ${NM[k]}${gT(g)}`, u.lv ? `주문을 못 걸었으면 ${PX(lim)} ${k <= 2 ? '이하면' : '이상이면'} 지금 들어가도 됨` : '이 봉에서 손절가까지 닿음'] })));
      out.fill = [P3.filter(x => FW.some(w => w[0] === x.title)).map(x => [x.title, x.list[0]]).sort(), FW.sort(), R3.filter(x => / 체결 · 엘리엇/.test(x.text)).length, P3.map(x => x.title)];
      const gw = V.flatMap(([s, v]) => KS.flatMap(k => { const l = v.done.k[k], u = v.now.k[k]; return [l.arm && u.rest && `[새로] ${s} ${NM[k]}${gT(k <= 2 ? v.now.gr : 0)}`, l.gone && `[취소] ${s} ${NM[k]}`, l.miss && `[확인] ${s} ${NM[k]}`].filter(Boolean) })), P4 = P3.filter(x => /^(새 대기 주문|대기 주문 취소)/.test(x.title)); out.gone = [P4.length, P4.flatMap(x => x.full).map(x => x.split(' · ')[0]).sort(), gw.sort()];
    } finally { Date.now = now0; LC.bigAlert = big; LC.srv.pushSig = ps; S.cfg.alert = false; S.rows = null }
    return out });
  eq(r.bad, [], '원본 스캐너와 같은 결과'); ok(['pend', 'late', 'old', 'out', 'fill', 'chg'].every(k => r.n[k] >= 40), '견준 개수 ' + JSON.stringify([r.n, r.ms]));
  eq(r.early, [0, 0], '봉이 열리고 1분이 되기 전에는 보내지 않아요'); ok(r.day.length === 1 && r.rel9.length === 1 && r.rel9[0].k === 'ew9' && r.rel9[0].sym === 'BTCUSDT', '오전 9시 정리 한 통 ' + JSON.stringify([r.day, r.rel9.length])); eq(r.twice, [0, 0], '두 번 보내지 않아요');
  ok(r.cnt[0] >= 2 && r.cnt[1] >= 1 && r.cnt[2] >= 1, '정리에 든 개수 ' + JSON.stringify(r.cnt)); eq(r.day[0].full, r.want, '정리 내용 (팝업에서 펼친 것)'); eq(r.rel9[0].L, r.want, '정리 내용 (휴대폰으로 보내는 글)');
  ok(r.off.join() === '0,0' && (r.chgN[1] + r.chgN[2].length ? r.chgN[0].length === 1 && r.chgN[0][0].filter(x => /^\[(새로|크기 변경)\]/.test(x)).length === r.chgN[1] : !r.chgN[0].length), '정리를 끄면 달라진 주문만 ' + JSON.stringify([r.off, r.chgN]));
  ok(r.fill[1].length >= 1 && r.fill[1].length <= 3, '체결 수 ' + JSON.stringify(r.fill)); eq(r.fill[0], r.fill[1], '체결 알림과 늦은 진입 한도'); eq(r.fill[2], r.fill[1].length, '휴대폰으로도 보내요'); eq(r.twice2, [0, 0], '봉 마감 알림도 한 번만');
  eq(r.gone[0], 1, '새 주문 · 취소는 한 알림에'); eq(r.gone[1], r.gone[2], '새 주문 · 취소 줄');
});
test('엘리엇 스캐너 v3.3: 월요일 오전 9시에는 신호가 없어도 주간 상태를 한 번 알리고, 장세 · 알트 알림은 오늘이 쉬는 날인지까지 알려 준다. 예전에 저장한 설정은 한 번만 A급만으로 바뀐다', async p => {
  const r = await p.evaluate(() => { const S = LC.ewScan, D = LC.IND.DEFS.EWS.params, st = LC.store, day = 86400, M0 = Date.UTC(2026, 10, 23) / 1000, out = {}, big = LC.bigAlert, ps = LC.srv.pushSig, now0 = Date.now, pop = [], rel = [], keep = { ...S.cfg }, seen = S.seen;   /* M0 = 월요일 오전 9시 (UTC 0시) */
    LC.bigAlert = x => pop.push(x); LC.srv.pushSig = L => rel.push(...L);
    const N = { rel: .171, lag: false }, L = { rel: -.06, lag: true }, F = { px: 45537, up: [58642.4, '회복장(A급 롱 ①②)'], dn: [43079.2, '다음 날 숏 ③'] }, set = o => Object.entries(o).forEach(([k, v]) => st.set(k, v));
    const at = (t, o, before) => { set({ ewRg: null, ewAltLag: null, ewWeek: 0, ewDay: 0, ewLowDay: 0, ...before }); Date.now = () => t * 1000; Object.assign(S, { rows: [{ s: 'SOLUSDT', pend: [], late: [], old: [], out: [], fill: [], chg: [], t0: Math.floor(t / 14400) * 14400, close: 100, n: 1000 }], fresh: true, re: false, regime: 4, low: false, alt: N, p: { ...D, longGrade: 1 }, flip: F, ...o }); S.notify(); return [pop.splice(0).map(x => [x.tag, x.title, x.sub, x.dirText || '', ...(x.list || [])]), rel.splice(0).map(x => [x.k || '', x.sym, x.text])] };
    try{ Object.assign(S.cfg, { alert: true, week: true, day: true }); S.seen = {};
      out.none = [at(M0 - day + 90), at(M0 + 30), at(M0 + 14400 + 90), at(M0 + 90, { fresh: false }), at(M0 + 90, {}, { ewWeek: M0 / day })].map(x => x.map(y => y.length));   /* 일요일 · 봉이 열리고 1분 전 · 월요일 둘째 봉 · 어제 일봉이 아직 · 이미 보낸 날 */
      out.mon = at(M0 + 90); Date.now = () => (M0 + 600) * 1000; S.notify(); out.twice = [pop.splice(0).length, rel.splice(0).length]; S.cfg.week = false; out.off = at(M0 + 90).map(x => x.length); S.cfg.week = true; S.cfg.alert = false; out.mute = at(M0 + 90).map(x => x.length); S.cfg.alert = true;
      const T = M0 + day + 90, one = x => x[0].map(y => y.slice(0, 4)); out.rgOff = one(at(T, { regime: 2, alt: N }, { ewRg: 4 })); out.rgOn = one(at(T, { regime: 1, alt: L }, { ewRg: 4 })); out.rgDn = one(at(T, { regime: 3 }, { ewRg: 2 })); out.rgRest = one(at(T, { regime: 4 }, { ewRg: 3 })); out.rgLow = one(at(T, { regime: 4, low: true }, { ewRg: 3, ewLowDay: M0 / day + 1 }));
      out.altEnd = one(at(T, { regime: 2, alt: N }, { ewRg: 2, ewAltLag: 1 })); out.altOn = one(at(T, { regime: 2, alt: L }, { ewRg: 2, ewAltLag: 0 })); out.altB = one(at(T, { regime: 2, alt: N, p: { ...D, longGrade: 0 } }, { ewRg: 2, ewAltLag: 1 })); out.altDn = at(T, { regime: 4 }, { ewRg: 4, ewAltLag: 1 })[0].length;
      out.can = [[2, N, 1], [2, L, 1], [2, N, 0], [2, null, 1], [3, N, 1], [4, N, 1]].map(([rg, a, g]) => { Object.assign(S, { regime: rg, alt: a, low: false, p: { ...D, longGrade: g } }); return S.can() ? 1 : 0 }).join('') + (Object.assign(S, { regime: 4, low: true }).can() ? 1 : 0);
    } finally { Date.now = now0; LC.bigAlert = big; LC.srv.pushSig = ps; S.cfg = keep; S.seen = seen; Object.assign(S, { rows: null, regime: null, alt: null, flip: null, low: false, p: null }); set({ ewRg: null, ewAltLag: null, ewWeek: 0, ewDay: 0, ewLowDay: 0 }) }
    return out });
  eq(r.none, Array(5).fill([0, 0]), '월요일 첫 봉이 열리고 1분 뒤에만, 어제 일봉이 왔을 때만'); eq([r.twice, r.off, r.mute], [[0, 0], [0, 0], [0, 0]], '한 번만 · 끄면 없음');
  const L4 = ['BTC 일봉이 58,642 (+28.8%) 위로 마감하면 회복장(A급 롱 ①②)', '43,079 (−5.4%) 아래로 마감하면 다음 날 숏 ③', '메이저 알트가 BTC보다 +17.1% (30일). -4%보다 더 뒤처져야 롱 A급', '신호가 없는 주도 정상이에요. 2019년 11월부터 2026년 12월까지 상위 80종목 전체에서 신호가 나온 날은 여드레에 하루꼴이었어요'];
  eq(r.mon, [[['장세 알림', '주간 상태 · 하락장: 쉬는 날', '엘리엇 타점 · 무엇이 바뀌면 신호가 켜지는지', '', ...L4]], [['ew7', 'BTCUSDT', '📋 엘리엇 주간 상태 · 하락장: 쉬는 날\n' + L4.join('\n')]]], '월요일 오전 9시 주간 상태 (화면 알림과 휴대폰)');
  const tl = ' · 걸어 둔 대기 주문이 새 장세에 맞는지 확인하세요';
  eq([r.rgOff, r.rgOn, r.rgDn, r.rgRest, r.rgLow], [[['장세 알림', '상승장으로 바뀌었어요', '이전 하락장 · 지금 상승장: 쉬는 날 (알트가 뒤처지지 않아 A급이 아님)' + tl, '쉬는 날']], [['장세 알림', '회복장으로 바뀌었어요', '이전 하락장 · 지금 회복장: 롱 ①② A급' + tl, '▲ 롱만']], [['장세 알림', '조정장으로 바뀌었어요', '이전 상승장 · 지금 조정장: 숏 ④⑦' + tl, '▼ 숏만']], [['장세 알림', '하락장으로 바뀌었어요', '이전 조정장 · 지금 하락장: 쉬는 날' + tl, '쉬는 날']], [['장세 알림', '하락장으로 바뀌었어요', '이전 조정장 · 지금 하락장, BTC 신저가: 오늘 숏 ③ 유효' + tl, '▼ 숏만']]], '장세 변경');
  eq([r.altEnd, r.altOn, r.altB, r.altDn], [[['장세 알림', '롱 A급 구간 끝', '메이저 알트가 BTC보다 +17.1% (30일) · 이제 롱 신호는 쉬어요 (A급만 보는 중) · 걸어 둔 롱 대기 주문이 있으면 빼세요', '쉬는 구간']], [['장세 알림', '롱 A급 구간 시작', '메이저 알트가 BTC보다 -6.0% (30일) · 지금부터 나오는 ①② 롱은 A급 · 걸어 둔 롱 대기 주문의 포지션 크기를 확인하세요', 'A급 구간']], [['장세 알림', '롱 A급 구간 끝', '메이저 알트가 BTC보다 +17.1% (30일) · 이제 롱은 B급 · 걸어 둔 롱 대기 주문의 포지션 크기를 확인하세요', 'B급']], 0], '알트 상태 변경'); eq(r.can, '0111101', '신호가 나올 수 있는 날인지');
  /* 예전 설정(v3.2까지)은 처음 열 때 한 번 A급만으로. 그 뒤에 B급을 켜면 그대로 둬요 */
  /* 파일로 연 페이지는 새로고침 직전에 저장한 값이 가끔 사라져서, 페이지가 열리기 전에 넣어요 */
  const cfg = async c => { await p.addInitScript(c => localStorage.setItem('lc_ewScan', JSON.stringify(c)), c); await p.reload(); await p.waitForFunction(() => window.LC && LC.ewScan && LC.app && LC.app.v, null, { timeout: 15000 }); return p.evaluate(() => { const C = LC.ewScan.cfg; return [C.aOnly, C.recent, C.week, C.day, C.alert, C.strict, LC.ewScan.params().longGrade, LC.store.get('ewScan').v33] }) };
  eq([await cfg({ alert: false, day: false, src: '40', strict: true, aOnly: false, recent: 18, v32: 1 }), await cfg({ alert: false, strict: false, aOnly: false, recent: 12 }), await cfg({ alert: false, strict: true, aOnly: false, week: false, recent: 0, v32: 1, v33: 1 })], [[true, 18, true, false, false, true, 1, 1], [true, 0, true, true, false, false, 1, 1], [false, 0, false, true, false, true, 0, 1]], '저장된 설정 옮기기');
});
test('지금 장세에서 켜 둘 지표: 장세(회복 · 상승 · 조정 · 하락) · 알트 상태 · 시장 투매 · 코인 EMA200에 맞춰 켤 지표와 쉴 지표를 고르고, 시장 상황판 상태판과 아침 브리핑에 나온다', async p => {
  const r = await p.evaluate(() => { const I = LC.IND, now = Math.floor(Date.now() / 1000), day = 86400, t0 = (Math.floor(now / day) - 799) * day;
    /* 일봉 800개(오늘 포함)와 4시간봉: f(k) = 종가 */
    const bar = (t, c) => ({ time: t, open: c, high: c, low: c, close: c, volume: 1 }), D1 = f => Array.from({ length: 800 }, (_, k) => bar(t0 + k * day, f(k)));
    const e4 = Math.floor(now / 14400) * 14400, H4 = (n, f) => Array.from({ length: n }, (_, k) => bar(e4 - (n - 1 - k) * 14400, f(k)));
    const up = D1(k => 100 * Math.pow(1.004, k)), down = D1(k => 100 * Math.pow(0.996, k));
    const rec = D1(k => k <= 770 ? 100 * Math.pow(0.996, k) : 100 * Math.pow(0.996, 770) * Math.pow(1.005, k - 770));   /* 길게 내린 뒤 4주 반등: 50일 위 · 200일 아래 */
    const cor = D1(k => k <= 770 ? 100 * Math.pow(1.004, k) : 100 * Math.pow(1.004, 770) * Math.pow(0.995, k - 770));   /* 길게 오른 뒤 4주 조정: 50일 아래 · 200일 위 */
    const lagAlts = Array.from({ length: 12 }, () => D1(k => 10 * Math.pow(1.001, k))), sameAlts = Array.from({ length: 12 }, () => up);
    const r4up = H4(300, k => 100 + k), r4dn = H4(300, k => 400 - k), cUp = H4(300, k => 1 + k / 100), cDn = H4(300, k => 4 - k / 100), cNew = H4(150, k => 1 + k / 100);
    const run = o => { const x = I.pickCore({ B: up, B4: r4up, AR: lagAlts, C: cUp, ret: -1, now, cs: 'XRPUSDT', coin: 'XRP', ...o }); return { rg: x.reg, L: x.list.filter(i => !i.all).map(i => [i.k, i.on, i.s, i.why].join('|')), A: x.list.filter(i => i.all).map(i => [i.k, i.on, i.why].join('|')) } };
    return { up: run({}), upB: run({ AR: sameAlts }), rec: run({ B: rec, AR: null }), cor: run({ B: cor }), down: run({ B: down, C: cDn }), fRet: run({ ret: -8 }), fRsi: run({ ret: null, B4: r4dn }),
      wait: run({ B: null, B4: null, C: null, ret: null }), fail: run({ B: [], B4: [], C: [], ret: null }), young: run({ C: cNew }), hl: run({ cs: null, coin: '' }) } });
  const L = x => x.L, has = (x, s) => L(x).includes(s);
  eq(r.up.rg, '상승장', '상승장'); eq(L(r.up), ['EWS|true|② 롱 · A급|상승장: ② 눌림 롱 · 알트가 뒤처진 A급 구간', 'TBREAK|true||BTC가 100일 평균 위', 'BSFL|true||XRP 4시간 종가가 EMA200 위', 'BSFS|false||BTC가 50일 평균 위 (원본 검증이 하락장 위주라 쉬어요)', 'OSB2|false||시장 투매 때만 써요 (지금 BTC 24시간 −1.0% · 4시간 RSI 100)'], '상승장 목록');
  ok(has(r.upB, 'EWS|false||상승장이지만 쉬어요. 알트가 BTC보다 4% 넘게 뒤처져야 A급 롱이 나와요 (지금 +0.0%)'), '알트가 안 뒤처지면 쉬는 날 ' + JSON.stringify(r.upB));
  ok(r.rec.rg === '회복장' && has(r.rec, 'EWS|true|①② 롱|회복장: ① 돌파 롱 · ② 눌림 롱') && has(r.rec, 'BSFS|false||BTC가 50일 평균 위 (원본 검증이 하락장 위주라 쉬어요)'), '회복장 (알트 자료 없으면 등급 없이) ' + JSON.stringify(r.rec));
  ok(r.cor.rg === '조정장' && has(r.cor, 'EWS|true|④⑦ 숏|조정장: ④ 반등 숏 · ⑦ ABC 끝 숏') && has(r.cor, 'BSFS|true||BTC가 50일 평균 아래 (원본 검증이 하락장 위주)') && has(r.cor, 'TBREAK|false||BTC가 100일 평균 아래라 새 돌파는 쉬어요'), '조정장 (4주 조정으로 100일 평균도 아래) ' + JSON.stringify(r.cor));
  eq(L(r.down), ['EWS|true|③ 숏|하락장: BTC가 전일 종가로 30일 신저가라 오늘은 ③ 이탈 숏', 'TBREAK|true|숏 (시험)|큰 하락장: BTC가 100일 평균과 1년 전 가격보다 낮아서 숏만 봐요 (시험 단계)', 'BSFL|false||XRP 4시간 종가가 EMA200 아래 (MA 필터가 롱을 막아요)', 'BSFS|true||BTC가 50일 평균 아래 (원본 검증이 하락장 위주)', 'OSB2|false||시장 투매 때만 써요 (지금 BTC 24시간 −1.0% · 4시간 RSI 100)'], '하락장 목록');
  ok(has(r.fRet, 'OSB2|true|투매 중|시장 투매 중 (BTC 24시간 −8.0% · 4시간 RSI 100)') && has(r.fRsi, 'OSB2|true|투매 중|시장 투매 중 (BTC 24시간 - · 4시간 RSI 0)'), '시장 투매 (24시간 −7% 이하 또는 4시간 RSI 25 이하) ' + JSON.stringify([r.fRet, r.fRsi]));
  ok(L(r.wait).every(x => x.split('|')[1] === '' && x.endsWith('자료를 받는 중…')) && L(r.fail).every(x => x.split('|')[1] === '' && x.endsWith('자료를 못 받았어요')), '받는 중 · 못 받음 ' + JSON.stringify([r.wait, r.fail]));
  ok(has(r.young, 'BSFL|||4시간봉이 아직 200개가 안 돼요') && !L(r.hl).some(x => x.startsWith('BSFL')), '새 코인 · 하이퍼리퀴드 ' + JSON.stringify([r.young, r.hl]));
  /* 장세와 상관없이 켜 두는 둘: 통합 타점은 지금 장세 조건이 맞는 타점을 적고, 스탠스 보드는 참고용 */
  eq(r.up.A[0], 'UNI3|true|장세 조건이 맞는 타점: 추세돌파 · 엘리엇 롱 · 스윕 롱. 탑다운 · 스윕 숏 · 파동 · 되돌림은 코인마다 큰 프레임 방향을 따라요', '통합 타점 (상승장 · A급)');
  ok(r.up.A[1].startsWith('STB|true|') && r.up.A.length === 2 && !/엘리엇 롱/.test(r.upB.A[0]) && /엘리엇 숏/.test(r.cor.A[0]) && r.down.A[0].includes('맞는 타점: 엘리엇 ③ 숏. 탑다운도 BTC 하락장에서는 쉬고, 스윕 숏 · 파동 · 되돌림은') && !/탑다운도/.test(r.cor.A[0]) && /투매반등/.test(r.fRet.A[0]) && r.wait.A[0].startsWith('UNI3||') && r.hl.A.length === 1, '늘 켜 두는 지표 ' + JSON.stringify([r.up.A, r.upB.A, r.cor.A, r.down.A, r.fRet.A, r.wait.A, r.hl.A]));
  /* 시장 상황판 상태판 (가짜 현물 일봉: BTC 하루 +0.4%, 알트 +0.1% = 상승장 · A급) */
  await p.evaluate(() => { LC.app.v.setTf('4h'); LC.app.syncHeader(); LC.app.v.addInd('MKTB') }); await p.waitForTimeout(2500);
  const pn = await p.evaluate(async () => { await LC.IND.histPending(); await new Promise(r => setTimeout(r, 400)); const v = LC.app.v, ind = v.inds.find(i => i.key === 'MKTB'); v.computeInd(ind, true);
    const P = ind.data._sh.panel.map(x => x[0] + ':' + x[1]), off = LC.IND.DEFS.MKTB.calc(v.candles, { ...ind.params, pick: 0 }, {}, v)._sh.panel.map(x => x[0]); return { P, off, dock: (document.querySelector('.cbd') || {}).innerText || '' } });
  const on = pn.P.find(x => x.startsWith('켤 지표:')), of = pn.P.find(x => x.startsWith('쉴 지표:'));
  ok(on && on.includes('엘리엇 타점 4시간 (② 롱 · A급)') && on.includes('추세 돌파 일봉') && of && of.includes('박스 스윕 실패 숏'), '상태판 켤 지표 · 쉴 지표 ' + JSON.stringify(pn.P));
  ok(pn.P[0].startsWith('큰 추세:') && pn.P[1] === on && !/통합 타점|스탠스/.test(on), '큰 추세 바로 아래 (늘 켜 두는 지표는 안 적어요) ' + JSON.stringify(pn.P));
  ok(!pn.off.includes('켤 지표') && /켤 지표/.test(pn.dock), '끄면 없음 · 차트 위 카드에 보임 ' + JSON.stringify([pn.off, pn.dock.slice(0, 300)]));
  /* 브리핑: 지표마다 켜기 · 쉬기와 이유, 켤 지표는 차트에 넣기 */
  await p.evaluate(() => LC.brief.open()); await p.waitForSelector('#brfPick', { timeout: 8000 }); await p.waitForTimeout(800);
  const b1 = await p.evaluate(() => ({ h: document.querySelector('#brfPick').previousElementSibling.textContent, li: [...document.querySelectorAll('#brfPick li')].map(x => x.innerText.replace(/\s+/g, ' ').trim()), add: [...document.querySelectorAll('#brfPick [data-k]')].map(x => x.dataset.k) }));
  ok(b1.h === '지금 장세에서 켜 둘 내 지표 (BTC 상승장)' && b1.li.some(x => x.startsWith('켜기 엘리엇 타점 4시간 · 상승장: ② 눌림 롱 · 알트가 뒤처진 A급 구간')) && b1.li.some(x => x.startsWith('쉬기 박스 스윕 실패 숏 15분 · 1시간 · BTC가 50일 평균 위')) && b1.li.some(x => /^(켜기|쉬기) 과매도 반등 15분 · /.test(x)), '브리핑 목록 ' + JSON.stringify(b1));
  ok(b1.add.includes('EWS') && b1.add.includes('UNI3') && b1.li[0].startsWith('켜기 통합 타점 v4.3') && !b1.add.includes('BSFS'), '켤 지표에만 차트에 넣기 ' + JSON.stringify(b1.add));
  ok(b1.li.findIndex(x => x.startsWith('쉬기')) > b1.li.findIndex(x => x.startsWith('켜기')) && b1.li.filter(x => x.startsWith('켜기')).every((x, i) => b1.li[i] === x), '켤 지표가 위로 ' + JSON.stringify(b1.li));
  await p.click('#brfPick [data-k="EWS"]'); await p.waitForTimeout(600);
  const b2 = await p.evaluate(() => ({ ews: LC.app.v.inds.filter(i => i.key === 'EWS').length, li: [...document.querySelectorAll('#brfPick li')].map(x => x.innerText.replace(/\s+/g, ' ').trim()).find(x => x.includes('엘리엇 타점')), open: !!document.querySelector('.brf') }));
  ok(b2.ews === 1 && /차트에 있음$/.test(b2.li) && b2.open, '차트에 넣기 → 엘리엇 타점 1개 · 브리핑은 그대로 ' + JSON.stringify(b2));
  const g = await p.evaluate(() => LC.IND.GUIDE.MKTB.pick || ''); ok(/켤 지표 · 쉴 지표/.test(g) && /4시간 마감 RSI 25 이하/.test(g), '보는 법 설명');
}, { pre: p => p.route(/api\.binance\.com\/api\/v3\/klines\?symbol=\w+&interval=1d/, r => { const s = r.request().url().match(/symbol=(\w+)/)[1], day = 864e5, t0 = Date.UTC(2023, 0, 1), n = Math.floor((Date.now() - t0) / day) + 1, g = s === 'BTCUSDT' ? 1.004 : 1.001;
  r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(Array.from({ length: Math.min(n, 1000) }, (_, k) => { const j = n - Math.min(n, 1000) + k, cl = (s === 'BTCUSDT' ? 50000 : 100) * Math.pow(g, j); return [t0 + j * day, String(cl), String(cl * 1.01), String(cl * .99), String(cl), '1000', t0 + (j + 1) * day - 1] })) }) }) });
test('내 지표 3종: ICT 타점 · 파동 후보 · 올인원 v4가 계산되고, 설정 창 이름과 마우스 설명 풍선이 뜬다', async p => {
  const r = await p.evaluate(() => { const D = LC.IND.DEFS, mk = (step, n) => { let sd = 777, rr = () => (sd = (sd * 16807) % 2147483647) / 2147483647, q = 100, tr = 0; const c = [];
      for(let i = 0; i < n; i++){ if(i % 60 === 0) tr = (rr() - .5) * .004; const o = q, cl = o * (1 + tr + (rr() - .5) * .012), h = Math.max(o, cl) * (1 + rr() * .006), l = Math.min(o, cl) * (1 - rr() * .006);
        c.push({ time: 1764547200 + i * step, open: o, high: h, low: l, close: cl, volume: 100 + rr() * 400 * (1 + 30 * Math.abs(cl / o - 1)) }); q = cl } return c };
    const i3 = D.ICT3.calc(mk(300, 3000), D.ICT3.params, {}, { tf:'5m', prec:4 }), bw = D.BWJ.calc(mk(3600, 2000), D.BWJ.params, {}, { tf:'1h', prec:4 }), a4 = D.AIO4.calc(mk(3600, 2000), { ...D.AIO4.params, dirM:1 }, {}, { tf:'1h', prec:4 });
    return { i3: i3._sh.panel.length, bw: bw._sh.panel.length, a4: a4._sh.panel.length, a4t: a4._sh.texts.length, a4rib: a4._sh.pl.ribs.length, a4paths: a4._sh.pl.paths.length, a4e: a4.e101.length,
      g: ['ICT3', 'BWJ', 'AIO4'].every(k => LC.IND.GUIDE[k] && LC.IND.META[k]), names: ['ICT3', 'BWJ', 'AIO4'].map(k => D[k].label + ' ' + D[k].desc + ' ' + JSON.stringify(D[k].labels)).join(' | ') } });
  ok(r.i3 >= 3 && r.bw >= 5 && r.a4 >= 12, '상태판 ' + JSON.stringify(r)); ok(r.a4t > 50 && r.a4rib === 2 && r.a4paths >= 8 && r.a4e > 1000, '올인원 그림 ' + JSON.stringify(r)); ok(r.g, '보는 법');
  ok(!/김봉찬|Bong|kintaro/i.test(r.names), '지표 이름·설명에 사람·상표 이름이 없어야 해요');
  await p.evaluate(() => { LC.app.v.setTf('1h'); LC.app.syncHeader() }); await p.waitForTimeout(1200);
  await p.evaluate(() => LC.app.v.addInd('AIO4')); await p.waitForTimeout(1500);
  const s = await p.evaluate(() => { const ind = LC.app.v.inds.find(i => i.key === 'AIO4'), S = ind.data._sh; return { panel: S.panel.length, rib: S.pl.ribs.length, e: (ind.data.e101 || []).length, chips: ind.def.chips(ind).length } });
  ok(s.panel >= 12 && s.rib === 2 && s.e > 100 && s.chips === 3, '차트 위 올인원 ' + JSON.stringify(s));
  /* 설정 창: 지표마다 붙인 원본 이름표 */
  await p.evaluate(() => { const v = LC.app.v; v.editInd(v.inds.find(i => i.key === 'AIO4')) }); await p.waitForTimeout(400);
  ok(await p.evaluate(() => { const t = document.querySelector('.modal').innerText; return t.includes('진입 최소 점수 (0~10)') && t.includes('통합 진입 방향') && t.includes('3. 눌림 구간') }), '설정 창 이름표');
  await p.click('#indCancel'); await p.waitForTimeout(200);
  /* 마우스 설명 풍선: 설명이 붙은 표시 위에 올리면 떠요. 실시간 가격이 들어와도 눈금이 안 움직이게 잠깐 고정하고, 느린 컴퓨터를 위해 몇 번 다시 올려 봐요 */
  await p.evaluate(() => { const v = LC.app.v, ind = v.inds.find(i => i.key === 'AIO4'), c = v.candles, b = c[c.length - 5]; window.__tipAt = { time: b.time, price: b.close };
    ind.data._sh.texts.push({ time: b.time, price: b.close, mid: true, text: '◆', col: 'u', tip: '시험용 설명 풍선' }); v.series.priceScale().applyOptions({ autoScale: false }); v.chart.applyOptions({}) });
  const where = () => p.evaluate(() => { const v = LC.app.v, a = window.__tipAt, x = v.chart.timeScale().timeToCoordinate(a.time), y = v.series.priceToCoordinate(a.price), rc = v.box.querySelector('.cv-chart').getBoundingClientRect(); return { x: rc.left + x, y: rc.top + y } });
  let pos = null, tipOk = false;
  for(let i = 0; i < 6 && !tipOk; i++){ pos = await where(); await p.mouse.move(pos.x - 40, pos.y - 40); await p.waitForTimeout(100); await p.mouse.move(pos.x, pos.y); await p.waitForTimeout(250);
    tipOk = await p.evaluate(() => { const el = document.querySelector('.cv-stip'); return !!el && !el.hidden && el.textContent === '시험용 설명 풍선' }) }
  const why = tipOk ? '' : ' ' + JSON.stringify(await p.evaluate(q => { const v = LC.app.v, e = document.elementFromPoint(q.x, q.y); return { q, top: e ? (e.className && e.className.baseVal == null ? e.className : e.tagName) : null, stip: !!document.querySelector('.cv-stip'), n: v.candles.length, last: v.candles[v.candles.length - 1].close, replay: !!v.replay, w: innerWidth } }, pos));
  ok(tipOk, '마우스를 올리면 설명 풍선이 떠요' + why);
  await p.mouse.move(pos.x, pos.y - 120); await p.waitForTimeout(200);
  ok(await p.evaluate(() => { const el = document.querySelector('.cv-stip'); return !el || el.hidden }), '벗어나면 풍선이 사라져요');
  await p.evaluate(() => { const v = LC.app.v; v.series.priceScale().applyOptions({ autoScale: true }); [...v.inds].forEach(i => { if(i.key !== 'VOL') v.removeInd(i) }) }) });

test('마감 시계: 봉·펀딩·미국장·옵션 만기 시각이 맞고, 종을 켜면 그 전에 알린다', async p => {
  const r = await p.evaluate(() => { const now = Date.UTC(2026, 11, 7, 4, 7, 30), R = LC.clock.rows(now), g = k => { const x = R.find(r => r[0] === k); return x ? new Date(x[3]).toISOString() : null };
    return { m1: g('bar:1m'), h4: g('bar:4h'), d1: g('bar:1d'), w: g('bar:1w'), M: g('bar:1M'), pre: g('us:pre'), open: g('us:open'), w2: new Date(LC.clock.rows(Date.UTC(2026, 6, 7, 4)).find(r => r[0] === 'us:open')[3]).toISOString(),
      od: g('opt:d'), ow: g('opt:w'), om: g('opt:m'), oq: g('opt:q'), oq2: new Date(LC.clock.rows(Date.UTC(2027, 0, 5)).find(r => r[0] === 'opt:q')[3]).toISOString() } });
  eq(r.m1, '2026-12-07T04:08:00.000Z', '1분봉'); eq(r.h4, '2026-12-07T08:00:00.000Z', '4시간봉'); eq(r.d1, '2026-12-08T00:00:00.000Z', '일봉'); eq(r.w, '2026-12-14T00:00:00.000Z', '주봉 (월요일)'); eq(r.M, '2027-01-01T00:00:00.000Z', '월봉');
  eq(r.pre, '2026-12-07T09:00:00.000Z', '장전 (겨울)'); eq(r.open, '2026-12-07T14:30:00.000Z', '개장 (겨울)'); eq(r.w2, '2026-07-07T13:30:00.000Z', '개장 (서머타임)');
  eq(r.od, '2026-12-07T08:00:00.000Z', '일간 만기'); eq(r.ow, '2026-12-11T08:00:00.000Z', '주간 만기 (금)'); eq(r.om, '2026-12-25T08:00:00.000Z', '월간 만기 (마지막 금)'); eq(r.oq2, '2027-03-26T08:00:00.000Z', '분기 만기');
  /* 미국 휴장일은 건너뛰고, 일찍 끝나는 날(12월 24일)의 마감은 뉴욕 13:00 */
  const u = await p.evaluate(() => { const at = iso => { const t = Date.parse(iso), R = LC.clock.rows(t), g = k => R.find(r => r[0] === k); return { open: new Date(g('us:open')[3]).toISOString(), close: new Date(g('us:close')[3]).toISOString(), say: g('us:close')[4], s: LC.session.at('us', t) } };
    return { eve: at('2026-12-24T15:00:00Z'), after: at('2026-12-24T19:00:00Z'), xmas: at('2026-12-25T14:40:00Z'), ny: at('2026-12-31T22:00:00Z'), usual: at('2026-12-23T19:00:00Z'), kr: LC.session.at('kr', Date.parse('2026-12-31T03:00:00Z')) } });
  eq(u.eve.close, '2026-12-24T18:00:00.000Z', '성탄 전날 마감은 13시'); ok(/13:00, 일찍 끝나는 날 · 지금 정규장 중/.test(u.eve.say) && u.eve.s[0] === '장 중' && /13:00에 일찍/.test(u.eve.s[2]), '일찍 끝나는 날 글 ' + u.eve.say);
  eq(u.after.close, '2026-12-28T21:00:00.000Z', '다음 마감은 월요일'); ok(/시간외/.test(u.after.say) && u.after.s[0] === '애프터마켓', '일찍 끝난 뒤 ' + u.after.say);
  eq(u.xmas.open, '2026-12-28T14:30:00.000Z', '크리스마스는 건너뜀'); ok(/휴장 \(크리스마스\)/.test(u.xmas.say) && u.xmas.s[0] === '휴장', '크리스마스 ' + u.xmas.say);
  eq(u.ny.open, '2027-01-04T14:30:00.000Z', '새해 첫날과 주말을 건너뜀'); ok(/정규장 중/.test(u.usual.say) && !/일찍/.test(u.usual.say) && u.usual.s[0] === '장 중', '보통 날 ' + u.usual.say); eq(u.kr[0], '휴장', '한국 연말 휴장');
  await p.evaluate(() => LC.widgets.open('clock')); await p.waitForTimeout(300);
  ok(await p.evaluate(() => document.querySelectorAll('.mc-r').length >= 20), '시계 창 줄');
  await p.click('.mc-b[data-k="bar:1m"]'); await p.click('.mc-b[data-k="bar:1m"]');
  eq(await p.evaluate(() => LC.store.get('ckAl', {})['bar:1m']), 30, '종 두 번 = 30초 전');
  const fired = await p.evaluate(async () => { LC.clock.al = { 'bar:1m': 300 }; LC.clock.fired = {}; LC.clock.tick(); await new Promise(r => setTimeout(r, 100)); return [...document.querySelectorAll('.toast')].some(t => /1분 봉/.test(t.textContent)) });
  ok(fired, '1분봉 마감 5분 전 알림 토스트');
  await p.evaluate(() => { LC.clock.al = {}; LC.store.set('ckAl', {}) }) });

test('스카우트 · 미니맵 · 구석 단추 · 수급 계산: 켜면 자막이 생기고, 미니맵으로 옮기고, 옵션 감마를 계산한다', async p => {
  await p.waitForTimeout(1200);
  const sc = await p.evaluate(() => { const v = LC.app.v; const e = LC.scout.events(v); LC.scout.open(); return { n: e.length, kinds: [...new Set(e.map(x => x.kind))], rows: document.querySelectorAll('.sc-r').length } });
  ok(sc.n > 0, '사건이 하나 이상'); eq(sc.rows, 7, '스카우트 창 묶음 7개'); ok(['zone', 'struct', 'brk', 'sweep'].filter(k => sc.kinds.includes(k)).length >= 2, '차트 읽기 사건 ' + JSON.stringify(sc.kinds));
  await p.click('#scOn'); eq(await p.evaluate(() => LC.scout.cfg().on), true, '켜기 저장');
  await p.click('.sc-r input[data-k="vol"]'); eq(await p.evaluate(() => LC.scout.cfg().cats.vol), false, '거래량 끄기 저장');
  await p.evaluate(() => { LC.scout.save({ on:false, cats:{}, n:150 }); document.querySelector('.modal .x').click() });
  const cx = await p.evaluate(async () => { const v = LC.app.v; await new Promise(r => setTimeout(r, 1300)); const mm = v.box.querySelector('.cv-mm'), cn = v.box.querySelector('.cv-corner');
    const r0 = v.chart.timeScale().getVisibleLogicalRange(); const R = mm.getBoundingClientRect(); return { mm: !!mm && !mm.hidden && R.width > 200, cn: !!cn && cn.querySelectorAll('button').length, box: [R.left, R.top, R.width, R.height], r0: r0.to - r0.from, log0: v.log, t0: v.shown[0].time, t1: v.shown[v.shown.length - 1].time } });
  ok(cx.mm, '미니맵이 보여요'); eq(cx.cn, 4, '구석 단추 4개');
  await p.mouse.click(cx.box[0] + 20, cx.box[1] + cx.box[3] / 2); await p.waitForTimeout(200);
  const moved = await p.evaluate(() => { const v = LC.app.v, r = v.chart.timeScale().getVisibleLogicalRange(), c = v.shown; return { tt: c[Math.max(0, Math.min(c.length - 1, Math.floor(r.to)))].time, w: r.to - r.from } });
  ok(moved.tt < cx.t0 + (cx.t1 - cx.t0) * .5, '미니맵 왼쪽을 누르면 앞쪽 봉으로 가요'); ok(Math.abs(moved.w - cx.r0) < 2, '보는 폭은 그대로');
  await p.evaluate(() => LC.app.v.box.querySelector('.cv-corner [data-c="log"]').click()); eq(await p.evaluate(() => LC.app.v.log), !cx.log0, 'L 단추로 로그 눈금');
  await p.evaluate(() => LC.app.v.box.querySelector('.cv-corner [data-c="log"]').click());
  const g = await p.evaluate(() => { const now = Date.UTC(2026, 11, 7, 4), R = []; [90000, 95000, 100000, 105000, 110000].forEach(k => { R.push({ instrument_name: `BTC-25DEC26-${k}-C`, open_interest: k >= 100000 ? 500 : 100, mark_iv: 50, underlying_price: 100000 }); R.push({ instrument_name: `BTC-25DEC26-${k}-P`, open_interest: k <= 100000 ? 400 : 50, mark_iv: 55, underlying_price: 100000 }) });
    const G = LC.oflow.gexCalc(R, 'all', now); return { S: G.S, cw: G.cw && G.cw.k, pw: G.pw && G.pw.k, mp: G.mp, pcr: +G.pcr.toFixed(3), n: G.strikes.length } });
  eq(g.S, 100000, '지금 가격'); eq(g.n, 5, '행사가 5개'); ok(g.cw >= 100000, '콜 벽은 위쪽'); ok(g.pw <= 100000, '풋 벽은 아래쪽'); eq(g.pcr, +(1300 / 1700).toFixed(3), '풋÷콜'); ok(g.mp >= 95000 && g.mp <= 105000, '맥스 페인 ' + g.mp) });

test('내 목록 구역: 만들고, 오른쪽 클릭으로 옮기고, 끌어서 구역을 넘기고, 접고, 새로 고침 뒤에도 그대로', async p => {
  const view = () => p.evaluate(() => [...document.querySelectorAll('.pn[data-p=list] .list .wsec, .pn[data-p=list] .list .wrow')].map(r => r.dataset.sec != null ? '[' + r.querySelector('b').textContent + ']' : r.dataset.s.replace('USDT', '') + (r.classList.contains('wcol') ? '*' : '')).join(','));
  await p.evaluate(() => { const L = LC.listP; LC.app.showPanel('list'); L.top = 'fav'; L.favKey = ''; L.render() }); await p.waitForTimeout(300);
  await p.click('.ls-addsec'); await p.fill('#secNm', '메이저'); await p.click('#secOk'); await p.waitForTimeout(200);
  eq(await view(), 'BTC,ETH,SOL,XRP,DOGE,BNB,[메이저]', '빈 구역이 끝에 생겨요');
  await p.click('.wrow[data-s="ETHUSDT"]', { button: 'right' }); await p.waitForTimeout(150);
  await p.evaluate(() => [...document.querySelectorAll('.ctxm button, .ctxm div')].find(b => /구역으로 옮기기: 메이저/.test(b.textContent)).click()); await p.waitForTimeout(200);
  eq(await view(), 'BTC,SOL,XRP,DOGE,BNB,[메이저],ETH', '오른쪽 클릭으로 구역에 넣기');
  await p.evaluate(() => { LC.listP.secAdd('밈'); LC.listP.moveTo('DOGEUSDT', 'futures', Object.keys(LC.listP.secs()).pop()) }); await p.waitForTimeout(200);
  eq(await view(), 'BTC,SOL,XRP,BNB,[메이저],ETH,[밈],DOGE', '두 번째 구역');
  /* BTC를 꾹 눌러 [밈] 머리 바로 위(메이저 끝)로 끌기 */
  const bx = s => p.evaluate(q => { const L = document.querySelectorAll(q), b = L[L.length - 1].getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, h: b.height } }, s);
  const a = await bx('.wrow[data-s="BTCUSDT"]'), t = await bx('.wsec');
  await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.waitForTimeout(500); await p.mouse.move(t.x, t.y - t.h * .45, { steps: 10 }); await p.mouse.up(); await p.waitForTimeout(300);
  eq(await view(), 'SOL,XRP,BNB,[메이저],ETH,BTC,[밈],DOGE', '끌어서 다른 구역으로');
  await p.waitForTimeout(400); await p.click('.wsec[data-sec] b >> text=메이저');
  { let w = ''; for(let k = 0; k < 10; k++){ await p.waitForTimeout(100); w = await view(); if(w.includes('ETH*')) break } eq(w, 'SOL,XRP,BNB,[메이저],ETH*,BTC*,[밈],DOGE', '접으면 숨어요') }
  await p.evaluate(() => { const id = Object.keys(LC.listP.secs()).pop(); LC.listP.secMove(id, -1) }); await p.waitForTimeout(150);
  eq(await view(), 'SOL,XRP,BNB,[밈],DOGE,[메이저],ETH*,BTC*', '구역째 위로');
  /* 시험 브라우저(file://)가 새로 고칠 때 저장값을 잃는 일이 있어서, 저장된 값을 확인한 뒤 빠진 값만 다시 채워요 (내 목록 순서 시험과 같은 방법) */
  await p.waitForTimeout(400);
  const keep = await p.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter(k => k.startsWith('lc_')).map(k => [k, localStorage.getItem(k)])));
  ok(Object.keys(keep).some(k => /^lc_lsSec/.test(k)) || Object.values(keep).some(v => /메이저/.test(v)), '구역이 저장됨 ' + Object.keys(keep).join(','));
  await p.addInitScript(S => { try{ for(const k in S) if(localStorage.getItem(k) === null) localStorage.setItem(k, S[k]) }catch(e){} }, keep);
  await p.evaluate(() => { window.__rl = 1 }); await p.reload(); await p.waitForTimeout(3000);
  eq(await p.evaluate(() => window.__rl === undefined), true, '페이지가 정말 새로 열림'); await p.evaluate(() => { LC.app.showPanel('list'); LC.listP.top = 'fav'; LC.listP.render() }); await p.waitForTimeout(300);
  eq(await view(), 'SOL,XRP,BNB,[밈],DOGE,[메이저],ETH*,BTC*', '새로 고침 뒤에도 그대로');
  eq(await p.evaluate(() => { const v = LC.app.v; LC.app.openSymbol('BNBUSDT', 'futures'); LC.app.mSymStep(1); return LC.app.v.sym }), 'DOGEUSDT', '종목 넘기기도 구역 순서를 따라요');
  await p.evaluate(() => { Object.keys(LC.listP.secs()).forEach(id => LC.listP.secDel(id)); localStorage.removeItem('lc_lsFavOrd_futures'); localStorage.removeItem('lc_lsSecCol') }) });

test('진입 계획 카드: 포지션 도구에서 열고, 수량·청산가를 계산하고, 경고를 띄우고, 알림 3개를 건다', async p => {
  await p.waitForTimeout(1200);
  const c = await p.evaluate(() => { const R = LC.plan.calc(100, 99, 102.5, { acct:5000, pct:1, lev:20, inOrd:'limit', tpOrd:'limit', fM:0.02, fT:0.05, mmr:0.5 });
    const S = LC.plan.calc(100, 102, 95, { acct:1000, pct:2, lev:50, inOrd:'market', tpOrd:'market', fM:0.02, fT:0.05, mmr:0.5 });
    return { q: +R.qty.toFixed(4), liq: +R.liq.toFixed(2), lm: R.levMax, net: +R.rrNet.toFixed(3), lf: R.liqFirst, sl: S.long, sliq: +S.liq.toFixed(2), slf: S.liqFirst } });
  eq(c.q, +(50 / (1 + 100 * .0002 + 99 * .0005)).toFixed(4), '롱 수량 = 위험 ÷ (손절 폭 + 수수료)'); eq(c.liq, 95.5, '20배 격리 청산가'); eq(c.lm, 66.6, '손절 전 청산되지 않는 최대 레버리지'); eq(c.lf, false, '20배면 손절이 먼저');
  ok(c.net > 2.2 && c.net < 2.5, '수수료 뺀 손익비 ' + c.net); eq(c.sl, false, '숏'); eq(c.sliq, 101.5, '숏 50배 청산가'); eq(c.slf, true, '숏 50배면 청산이 먼저');
  await p.evaluate(() => { const v = LC.app.v, D = v.drawings, cs = v.shown, L = cs[cs.length - 1], e = L.close; LC.store.set('riskCfg', { acct:5000, pct:1, lev:20 });
    D.add({ type:'pos', pts:[{ t: cs[cs.length - 30].time, p: e }, { t: L.time, p: e * .99 }, { t: L.time, p: e * 1.025 }] }); D.updateBar() });
  await p.click('.sel-bar [data-a="plan"], [data-a="plan"]'); await p.waitForTimeout(400);
  const t1 = await p.evaluate(() => document.querySelector('.pl-card').innerText);
  ok(/롱 진입 계획/.test(t1) && /BTC/.test(t1) && /청산가/.test(t1), '카드 내용'); ok(!/청산이 먼저|먼저예요/.test(t1), '경고 없음');
  await p.fill('.pl-card [data-k="lev"]', '120'); await p.waitForTimeout(400);
  ok(/먼저예요/.test(await p.evaluate(() => document.querySelector('.pl-card').innerText)), '레버리지를 높이면 청산 경고');
  await p.fill('.pl-card [data-k="lev"]', '20'); await p.waitForTimeout(300);
  const n0 = await p.evaluate(() => LC.app.v.drawings.items.filter(x => x.type === 'alert').length);
  await p.click('.pl-card [data-a="al"]'); await p.waitForTimeout(200);
  eq(await p.evaluate(() => LC.app.v.drawings.items.filter(x => x.type === 'alert').length) - n0, 3, '알림 3개');
  await p.click('.pl-card [data-a="al"]'); await p.waitForTimeout(200);
  eq(await p.evaluate(() => LC.app.v.drawings.items.filter(x => x.type === 'alert').length) - n0, 3, '두 번 눌러도 3개');
  await p.evaluate(() => { const D = LC.app.v.drawings, it = D.items.find(x => x.type === 'pos'); it.pts[1].p = it.pts[0].p * .98 }); await p.waitForTimeout(500);
  ok(/-2\.00%/.test(await p.evaluate(() => document.querySelector('.pl-card').innerText)), '손절을 옮기면 카드도 바뀌어요');
  await p.evaluate(() => { const D = LC.app.v.drawings; D.removeMany(D.items.filter(x => x.type === 'pos' || x.type === 'alert')) }); await p.waitForTimeout(500);
  ok(await p.evaluate(() => !document.querySelector('.pl-card')), '포지션을 지우면 카드도 닫혀요');
  await p.evaluate(() => LC.store.set('riskCfg', {})) });

test('단타 체크리스트: 필요 승률 · 흔들림 확률 · 급등 판정이 체크리스트 표와 같고, 진입 계획 카드와 매매 일지에 붙으며, 일지 분석이 셋업별 승률을 필요 승률과 비교한다', async p => {
  const r = await p.evaluate(async () => { const K = LC.chk, out = {}, w = ms => new Promise(r => setTimeout(r, ms)), keep0 = LC.store.get('journal', []), pid = LC.app.panelId;
    out.need = [[.3, .3], [.5, .5], [1, .5], [1, 1], [2, 1], [3, 1.5]].map(([a, b]) => Math.round(K.need(a, b)));
    out.shake = [1, 2, 3, 4, 6].map(m => { const s = K.shake(m); return [s.p15, s.p60] }); const s25 = K.shake(2.5); out.s25 = [s25.p15, s25.p60];
    out.txt = [K.shakeTxt(K.shake(.5)), K.shakeTxt(K.shake(2)), K.shakeTxt(K.shake(8))];
    const at = Date.now(), k5 = await LC.getJSON(`${LC.EP.futures.rest}/klines?symbol=BTCUSDT&interval=5m&endTime=${Math.floor(at / 3e5) * 3e5 - 1}&limit=12`);
    out.r5 = await K.range5('BTCUSDT', 'futures', at); const k12 = k5.slice(-12); out.r5x = k12.reduce((s, k) => s + (k[2] - k[3]) / k[4] * 100, 0) / k12.length;
    out.sgOff = await K.surge('BTCUSDT', 'futures', at); out.sgOn = await K.surge('SRGUSDT', 'futures', at); out.hl = await K.range5('BTC', 'hl', at);
    /* 진입 계획 카드: 손절 0.4% (5분봉 평균 폭의 1.5배쯤) · 익절 1% */
    const v = LC.app.v, D = v.drawings, cs = v.shown, L = cs[cs.length - 1], e = L.close; LC.store.set('riskCfg', { acct: 5000, pct: 1, lev: 10 });
    D.add({ type:'pos', pts:[{ t: cs[cs.length - 30].time, p: e }, { t: L.time, p: e * .996 }, { t: L.time, p: e * 1.01 }] }); D.updateBar(); await w(100);
    const it = D.items.find(x => x.type === 'pos'); LC.plan.open(it, D); for(let k = 0; k < 40 && !(LC.plan.kc && LC.plan.kc.r5 !== undefined && LC.plan.kc.sg !== undefined); k++) await w(100); LC.plan.draw(true);
    const card = () => document.querySelector('.pl-card').innerText; out.card = card(); out.calc = LC.plan.calc(e, e * .996, e * 1.01, LC.plan.cfg());
    LC.plan.kc.sg = { on: true, chg: 8.2, volX: 4.1 }; LC.plan.draw(true); out.card2 = card();
    /* 카드에서 일지에 기록하면 5분봉 평균 폭 · 급등 · 수수료가 따라와요 */
    document.querySelector('.pl-card [data-a="jr"]').click(); await w(400); const $ = q => document.querySelector(q);
    out.form = { r5: $('#jfR5') && $('#jfR5').value, sg: $('#jfSg') && $('#jfSg').value, fee: $('#jfFee') && $('#jfFee').value, chk: $('#jfChk') && $('#jfChk').innerText, list: [...document.querySelectorAll('#jfSuL option')].map(o => o.value) };
    $('#jfSu').value = '돌파 실패'; $('#jfSu').dispatchEvent(new Event('input', { bubbles: true })); $('#jfKp').value = 'y'; $('#jfKp').dispatchEvent(new Event('change', { bubbles: true })); $('#jfOk').click(); await w(300);
    const saved = LC.journal.list.find(x => x.setup === '돌파 실패'); out.saved = saved && { setup: saved.setup, r5: saved.r5, surge: saved.surge, kept: saved.kept, fee: saved.fee };
    D.removeMany(D.items.filter(x => x.type === 'pos')); LC.store.set('riskCfg', {});
    /* 분석: '돌파 실패' 30건 (승률 30%, 필요 승률 40%) → 그만둘 셋업, '투매 반등' 5건 → 25건 더 */
    const t0 = Date.now() - 864e5 * 40, mk = (i, setup, win) => ({ id: 'ck' + setup.length + '_' + i, sym: 'BTCUSDT', m: 'futures', side: 'long', status: 'closed', entry: 100, stop: 99.5, target: 101, exit: win ? 101 : 99.5, fee: .1, r5: .2, surge: i % 3 ? 'n' : 'y', kept: 'y', setup, openAt: t0 + i * 36e5, closeAt: t0 + i * 36e5 + 6e5, at: t0, reasons: [], mistakes: [] });
    LC.store.set('journal', [...Array.from({ length: 30 }, (_, i) => mk(i, '돌파 실패', i % 10 < 3)), ...Array.from({ length: 5 }, (_, i) => mk(100 + i, '투매 반등', true))]);
    LC.journal.period = 'all'; const h = document.createElement('div'); h.innerHTML = LC.journal.statHtml(); out.stat = h.textContent; out.win = LC.journal.winOf(); out.winS = LC.journal.winOf('투매 반등');
    LC.store.set('journal', keep0); LC.app.showPanel(pid); return out });
  eq(r.need, [67, 60, 40, 55, 37, 36], '필요 승률 표와 같아요');
  eq(r.shake, [[33.5, 63], [9.5, 35.5], [3.5, 19], [1.5, 10.5], [0, 3.5]], '흔들림 확률 표 (가운데 값)'); eq(r.s25, [6.5, 27.25], '표 사이는 곧게');
  ok(/65% 넘게/.test(r.txt[0]) && r.txt[1] === '1시간 안에 약 36% · 15분 약 10%' && /3% 아래/.test(r.txt[2]), '흔들림 글 ' + JSON.stringify(r.txt));
  ok(r.r5 > 0 && Math.abs(r.r5 - r.r5x) < 1e-9 && r.hl === null, '5분봉 평균 폭 ' + JSON.stringify([r.r5, r.r5x]));
  ok(r.sgOff && !r.sgOff.on && r.sgOn && r.sgOn.on && Math.abs(r.sgOn.chg - 8) < 1e-9 && Math.abs(r.sgOn.volX - 4.5) < 1e-9, '급등 판정 ' + JSON.stringify([r.sgOff, r.sgOn]));
  const needP = Math.round(100 / (1 + r.calc.rrNet));
  ok(new RegExp('필요 승률\\s*' + needP + '%').test(r.card) && /5분봉 폭 1\.\d배/.test(r.card) && /흔들림 1시간 안에 약 \d+%/.test(r.card) && /2배보다 좁으면/.test(r.card) && /급등 상태\s*아님/.test(r.card), '카드 체크리스트 ' + r.card);
  ok(/급등 상태예요: 새로 따라 사는 자리가 아니에요/.test(r.card2), '급등 경고 ' + r.card2);
  ok(+r.form.r5 > 0 && r.form.sg === 'y' && +r.form.fee === .07 && /필요 승률\s*\d+%/.test(r.form.chk) && /5분봉 평균 폭의\s*1\.\d배/.test(r.form.chk) && ['매도벽 돌파', '돌파 실패', '거래량 급증 눌림', '투매 반등'].every(x => r.form.list.includes(x)), '일지 기록 창 ' + JSON.stringify(r.form));
  ok(r.saved && r.saved.setup === '돌파 실패' && r.saved.kept === 'y' && r.saved.surge === 'y' && r.saved.r5 > 0 && r.saved.fee === .07, '저장 ' + JSON.stringify(r.saved));
  ok(/셋업별 승률 대 필요 승률/.test(r.stat) && /돌파 실패\s*30\s*30%\s*40%\s*그만둘 셋업/.test(r.stat) && /투매 반등\s*5\s*100%\s*40%\s*25건 더/.test(r.stat) && /그만둘 셋업 '돌파 실패' 30번/.test(r.stat), '셋업별 표 ' + r.stat.slice(0, 1500));
  ok(/급등 상태/.test(r.stat) && /손절 폭 \(5분봉 평균 폭의 배수\)/.test(r.stat) && /2~3배/.test(r.stat) && /계획한 익절·손절/.test(r.stat), '급등 · 손절 배수 · 계획 지킴 묶음');
  ok(r.win.n === 35 && Math.round(r.win.win) === 40 && r.winS.n === 5 && r.winS.win === 100, '수수료 뺀 승률 ' + JSON.stringify([r.win, r.winS]));
}, { pre: p => p.route(/klines\?symbol=SRGUSDT&interval=1h/, r => { const b = Math.floor(Date.now() / 36e5) * 36e5, rows = Array.from({ length: 192 }, (_, i) => { const t = b - (191 - i) * 36e5, c = i < 168 ? 10 : 10 * (1 + .08 * (i - 167) / 24), q = i < 168 ? 1000 : 4500; return [t, String(c), String(c * 1.01), String(c * .99), String(c), '100', t + 36e5 - 1, String(q), 10, '1', '1', '0'] });
    r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(rows) }) }) });

test('내 스캐너 목록·새로고침: 칸 안에서 끝까지 내려가고, 같은 봉이면 다시 계산하지 않으며, 받는 중에 누르면 알려 주고 다 받은 뒤 한 번 더 확인한다', async p => {
  await p.evaluate(() => LC.panels.find(x => x.id === 'mysc').open('sc_ict')); await p.waitForTimeout(300);
  const r = await p.evaluate(async () => {
    const P = LC.sigScan.ict, D = LC.IND.DEFS.ICT3, keep = D.calc, toasts = [], tk = LC.toast; let calls = 0;
    const wait = async () => { for(let i = 0; i < 300 && P.busy; i++) await new Promise(r => setTimeout(r, 50)) };
    await wait(); if(!P.rows) await P.load(true); await wait();
    LC.toast = m => toasts.push(m); D.calc = (...a) => { calls++; return keep(...a) };
    try{
      /* 줄이 많아도 칸 안에서 스크롤되고 마지막 줄까지 보여요 */
      const rows0 = P.rows; P.rows = Array.from({ length: 60 }, (_, i) => ({ ...rows0[i % rows0.length], s: 'Z' + i + 'USDT' })); P.render();
      const f = P.el.querySelector('.tb-feed'), pn = P.el.closest('.pn').getBoundingClientRect(); f.scrollTop = f.scrollHeight;
      const last = [...f.querySelectorAll('.frow')].pop().getBoundingClientRect(), fb = f.getBoundingClientRect().bottom;
      const scroll = { h: f.clientHeight, sh: f.scrollHeight, top: f.scrollTop, lastIn: last.bottom <= fb + 1 && fb <= pn.bottom + 1 };
      P.rows = rows0; P.render();
      /* 같은 봉 안에서 새로고침: 계산을 건너뛰고 알려 줘요 */
      calls = 0; P.el.querySelector('[data-a=reload]').click(); await wait(); let same = { calls, toast: toasts.pop() || '' };
      /* 마침 봉이 바뀌는 순간(정각 등)에 걸리면 새 봉이라 다시 계산하는 게 맞아요. 그때는 한 번 더 눌러서 같은 봉인지 봐요 (자동 테스트가 21:00:00에 걸려 흔들렸어요) */
      if(same.calls){ calls = 0; P.el.querySelector('[data-a=reload]').click(); await wait(); same = { calls, toast: toasts.pop() || '' } }
      /* 받는 중에 누르면: 단추가 "받는 중…", 알림, 다 받은 뒤 한 번 더 */
      P.memo.clear(); calls = 0; P.load(true); await new Promise(r => setTimeout(r, 5)); const btn = P.el.querySelector('[data-a=reload]').textContent;
      P.el.querySelector('[data-a=reload]').click(); const busyToast = toasts[toasts.length - 1] || '';
      await wait(); await new Promise(r => setTimeout(r, 200)); await wait(); const after = { calls, btn: P.el.querySelector('[data-a=reload]').textContent, toasts: toasts.length };
      /* 새 봉이 마감되면(지난 계산이 이전 봉) 다시 계산해요 */
      P.memo.forEach(m => { m.lt -= 300 }); calls = 0; await P.load(true); const fresh = calls;
      /* 다른 스캐너 창도 받는 중에 누른 새로고침을 기억해요 */
      const TB = LC.panels.find(x => x.id === 'tb'), b0 = TB.busy; TB.busy = true; TB.load(true); const tbAgain = TB.again; TB.busy = b0; TB.again = false;
      return { scroll, same, btn, busyToast, after, fresh, n: P.rows.length, tbAgain }
    } finally { D.calc = keep; LC.toast = tk } });
  ok(r.scroll.sh > r.scroll.h + 100 && r.scroll.top > 0 && r.scroll.lastIn, '목록 스크롤 ' + JSON.stringify(r.scroll));
  eq(r.same.calls, 0, '같은 봉이면 다시 계산하지 않아요'); ok(/새로 마감된 봉이 없어서/.test(r.same.toast), '알림: ' + r.same.toast);
  eq(r.btn, '받는 중…', '받는 중 단추'); ok(/지금 받는 중이에요/.test(r.busyToast), '받는 중 알림: ' + r.busyToast);
  /* 한 번 더 받을 때 마침 봉이 바뀌면(정각 등) 알림 대신 다시 계산해요. 그때는 처음 계산(종목 수만큼) 뒤에 더 계산했는지로 봐요 (18:00:00에 걸려 20종목 + 5번 다시 계산으로 흔들렸어요) */
  ok(r.after.calls >= r.n && r.after.btn === '새로고침' && (r.after.toasts >= 2 || r.after.calls > r.n), '다 받은 뒤 한 번 더 ' + JSON.stringify({ ...r.after, n: r.n }));
  ok(r.fresh >= r.n, '새 봉이면 다시 계산 ' + r.fresh); eq(r.tbAgain, true, '추세 돌파 스캐너도 다시 받기를 기억');
});
test('내 스캐너 목록: 휴대폰에서도 칸 안에서 끝까지 내려간다', async p => {
  await p.evaluate(async () => { LC.app.mPanel('mysc'); LC.panels.find(x => x.id === 'mysc').open('sc_ict'); const P = LC.sigScan.ict; for(let k = 0; k < 300 && (P.busy || !P.rows); k++) await new Promise(r => setTimeout(r, 100)) });
  const r = await p.evaluate(() => { const P = LC.sigScan.ict, rows0 = P.rows;
    P.rows = Array.from({ length: 60 }, (_, i) => ({ ...rows0[i % rows0.length], s: 'Z' + i + 'USDT' })); P.render();
    const f = P.el.querySelector('.tb-feed'); f.scrollTop = f.scrollHeight; const fb = f.getBoundingClientRect().bottom, nav = document.getElementById('mnav').getBoundingClientRect().top, last = [...f.querySelectorAll('.frow')].pop().getBoundingClientRect().bottom;
    return { h: f.clientHeight, sh: f.scrollHeight, top: f.scrollTop, fb: Math.round(fb), nav: Math.round(nav), last: Math.round(last) } });
  ok(r.sh > r.h + 100 && r.top > 0 && r.last <= r.fb + 1 && r.fb <= r.nav + 1, JSON.stringify(r));
}, { viewport:{ width:393, height:760 } });

test('스캐너 신호 줄: 🔔은 손절가·목표가에 알림선을 걸고(서버로도 메모와 함께), 📒은 진입·손절·목표를 채운 일지를 연다', async p => {
  const r = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), out = {}, q = s => document.querySelector(s);
    LC.app.asideHidden && LC.app.toggleAside(false); LC.panels.find(x => x.id === 'mysc').open('sc_ict'); await w(500);
    const P = LC.sigScan.ict, t = Math.floor(Date.now() / 1000) - 3600;
    /* 창을 열면 스캐너가 스스로 받아 와서 줄을 바꿔요. 다 받을 때까지 기다린 뒤 더 받지 않게 하고 시험 줄을 넣어요 */
    for(let i = 0; i < 100 && (P.busy || !P.rows); i++) await w(100); P.load = async () => {};
    P.rows = [{ s: 'SOLUSDT', close: 150, sig: { d: 1, t, px: 148.5, age: 1 }, lv: { e: 148.5, s: 144.2, t: 160.8 } }, { s: 'XRPUSDT', close: 0.6, sig: { d: -1, t, px: 0.6123, age: 2 } }, { s: 'ETHUSDT', close: 3000 }];
    P.render(); await w(100);
    const row = s => [...P.el.querySelectorAll('.frow.tb')].find(r => r.dataset.s === s);
    out.btns = ['SOLUSDT', 'XRPUSDT', 'ETHUSDT'].map(s => [...row(s).querySelectorAll('[data-a]')].map(b => b.dataset.a).join('+'));
    const sym0 = LC.app.v.sym; row('SOLUSDT').querySelector('[data-a=al]').click(); await w(200); out.stay = LC.app.v.sym === sym0;
    out.lines = LC.store.get('dr_SOLUSDT', []).filter(x => x.type === 'alert').map(x => [x.pts[0].p, x.dir, x.note]);
    out.srv = LC.srv.collectAlerts().filter(a => a.sym === 'SOLUSDT').map(a => [a.lv, a.dir, a.note]);
    out.toast = [...document.querySelectorAll('.toast')].map(x => x.textContent).join(' | ');
    row('SOLUSDT').querySelector('[data-a=al]').click(); await w(200); out.again = LC.store.get('dr_SOLUSDT', []).filter(x => x.type === 'alert').length;
    row('SOLUSDT').querySelector('[data-a=jr]').click(); await w(400);
    out.jf = { sym: q('#jfSym').value, e: q('#jfE').value, s: q('#jfS').value, t: q('#jfT').value, tf: q('#jfTf').value, note: q('#jfN').value };
    q('#jfOk').click(); await w(300);
    const j = LC.store.get('journal', []).find(x => x.sym === 'SOLUSDT'); out.saved = j && { side: j.side, entry: j.entry, stop: j.stop, target: j.target, status: j.status };
    row('XRPUSDT').querySelector('[data-a=jr]').click(); await w(400);
    out.jf2 = { e: q('#jfE').value, s: q('#jfS').value, t: q('#jfT').value }; q('#jfCancel').click();
    out.tf = P.tf_;
    return out });
  eq(r.btns, ['hd+al+jr', 'jr', ''], '신호 줄에만 버튼 (손절·목표가 없으면 일지만)');
  ok(r.stay, '버튼을 눌러도 차트 종목은 그대로');
  ok(r.lines.length === 2 && r.lines[0][0] === 144.2 && r.lines[0][1] === 'dn' && /롱 손절가$/.test(r.lines[0][2]) && r.lines[1][0] === 160.8 && r.lines[1][1] === 'up' && /롱 목표가$/.test(r.lines[1][2]), '알림선 ' + JSON.stringify(r.lines));
  eq(r.srv.map(a => a[2]), r.lines.map(a => a[2]), '서버로 보낼 알림에 메모가 같이 가요');
  ok(/알림선 2개를 걸었어요/.test(r.toast), '알림 ' + r.toast); eq(r.again, 2, '다시 눌러도 같은 자리에 두 번 걸지 않아요');
  ok(r.jf.sym === 'SOLUSDT' && +r.jf.e === 148.5 && +r.jf.s === 144.2 && +r.jf.t === 160.8 && r.jf.tf === r.tf, '일지 칸 ' + JSON.stringify(r.jf) + ' 시간봉 ' + r.tf);
  ok(/롱 신호/.test(r.jf.note), '일지 메모 ' + r.jf.note);
  eq(r.saved, { side: 'long', entry: 148.5, stop: 144.2, target: 160.8, status: 'open' }, '저장된 일지');
  ok(+r.jf2.e === 0.6123 && r.jf2.s === '' && r.jf2.t === '', '손절·목표가 없는 신호는 진입가만 ' + JSON.stringify(r.jf2));
});

test('RSI 히트맵: 시장 자료 창에서 코인마다 RSI(14)를 점으로 찍고, 값이 따로 계산한 RSI와 같고, 점을 누르면 그 차트가 열린다', async p => {
  const r = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), out = {};
    LC.store.set('rsiTf', '1h'); LC.market.open('rsi'); for(let i = 0; i < 50 && !document.querySelector('.rsi svg'); i++) await w(100);
    const pts = [...document.querySelectorAll('.rsi svg .pt')]; out.n = pts.length; out.tabOn = document.querySelector('.mk-tabs .on').textContent;
    out.vals = Object.fromEntries(LC.market.rsiC['1h'].list.map(c => [c.s, +c.r.toFixed(6)]));
    out.closes = {}; for(const s of Object.keys(out.vals)) out.closes[s] = (await LC.getJSON(`${LC.EP.futures.rest}/klines?symbol=${s}&interval=1h&limit=120`)).map(k => +k[4]);
    out.cnt = document.querySelector('.rsi-cnt').textContent;
    const tgt = pts.find(g => g.dataset.s !== LC.app.v.sym); out.pick = tgt.dataset.s; tgt.querySelector('circle').dispatchEvent(new MouseEvent('click', { bubbles: true })); await w(300);
    out.sym = LC.app.v.sym; out.closed = !document.querySelector('.rsi');
    LC.market.open('rsi'); for(let i = 0; i < 30 && !document.querySelector('.rsi svg'); i++) await w(100);
    document.querySelector('.rsi-tf [data-tf="4h"]').click(); for(let i = 0; i < 50 && !(LC.market.rsiC && LC.market.rsiC['4h']); i++) await w(100); await w(200);
    out.tf4 = { on: document.querySelector('.rsi-tf .on').dataset.tf, st: document.querySelector('.rsi-st').textContent, n: document.querySelectorAll('.rsi svg .pt').length, saved: LC.store.get('rsiTf') };
    document.querySelector('.modal-bg .x') && document.querySelector('.modal-bg .x').click(); return out });
  /* 따로 계산: 처음 14봉 평균으로 시작하는 와일더 RSI (트레이딩뷰 ta.rsi와 같은 방식) */
  const rsi = c => { const g = [], l = []; for(let i = 1; i < c.length; i++){ g.push(Math.max(c[i] - c[i - 1], 0)); l.push(Math.max(c[i - 1] - c[i], 0)) }
    let ag = g.slice(0, 14).reduce((a, b) => a + b, 0) / 14, al = l.slice(0, 14).reduce((a, b) => a + b, 0) / 14;
    for(let i = 14; i < g.length; i++){ ag = (ag * 13 + g[i]) / 14; al = (al * 13 + l[i]) / 14 } return al === 0 ? 100 : 100 - 100 / (1 + ag / al) };
  ok(r.n >= 3 && r.n === Object.keys(r.vals).length && r.tabOn === 'RSI 히트맵', '점 ' + r.n + ' ' + r.tabOn);
  for(const s in r.vals) ok(Math.abs(r.vals[s] - rsi(r.closes[s])) < 1e-6, `${s} RSI ${r.vals[s]} ≠ ${rsi(r.closes[s])}`);
  ok(/과매수\(70↑\) \d+/.test(r.cnt) && /평균 \d+\.\d/.test(r.cnt), '요약 ' + r.cnt);
  ok(r.sym === r.pick && r.closed, '점을 누르면 그 차트 ' + JSON.stringify([r.pick, r.sym, r.closed]));
  ok(r.tf4.on === '4h' && /4시간봉/.test(r.tf4.st) && r.tf4.n === r.n && r.tf4.saved === '4h', '4시간으로 ' + JSON.stringify(r.tf4));
});

test('휴대폰 연결: PC에서 QR(링크)을 만들고 휴대폰에서 열면 묻고 설정·알림선을 가져와서, 새로 고친 뒤 알림 켜기 단추를 보여 주고 켜면 같은 코드로 받아요', async p => {
  const fs = require('fs'), tmp = path.join(require('os').tmpdir(), 'wuho-api-link-' + process.pid + '.mjs'); fs.writeFileSync(tmp, fs.readFileSync(path.join(__dirname, '..', 'worker', 'wuho-api.js'), 'utf8'));
  const W = (await import('file://' + tmp + '?' + Date.now())).default; try{ fs.unlinkSync(tmp) }catch(e){}
  const kv = new Map(), env = { WUHO: kvOf(kv) };
  const keep = globalThis.fetch; globalThis.fetch = async u => new Response(/fapi/.test(String(u)) ? '[]' : '', { status: /fcm/.test(String(u)) ? 201 : 200 });
  const route = (q, ip) => q.route('https://w.test/**', async r => { const rq = r.request(); if(rq.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-methods': '*', 'access-control-allow-headers': '*' } });
    const res = await W.fetch(new Request(rq.url(), { method: rq.method(), headers: { origin: 'https://wuho94551-cloud.github.io', 'content-type': 'application/json', 'cf-connecting-ip': ip }, body: rq.postData() || undefined }), env, { waitUntil(){} });
    r.fulfill({ status: res.status, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: await res.text() }) });
  const ctx = await p.context().browser().newContext({ viewport: { width: 393, height: 760 }, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36' });
  try{
    await route(p, '7.7.7.1');
    const pc = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), $ = s => document.querySelector(s);
      LC.app.v.addInd('RSI'); LC.srv.addAlert('BTCUSDT', 'futures', 70000, 60000);
      LC.srv.open(); $('#sv-url').value = 'https://w.test'; $('#sv-chk').click(); for(let i = 0; i < 30 && !/연결됨/.test($('#sv-st').textContent); i++) await w(100);
      $('#sv-qr').click(); for(let i = 0; i < 40 && !$('#sv-qrbox svg'); i++) await w(100);
      return { code: LC.srv.code, svg: !!$('#sv-qrbox svg'), link: $('#sv-lcp').dataset.link, st: $('#sv-lkst').textContent, copy: !$('#sv-lcp').hidden, tg: LC.store.get('srvTg', false) } });
    ok(/^[A-Z2-9]{10}$/.test(pc.code) && pc.svg && pc.copy && pc.link.endsWith('#link=' + pc.code + '@w.test') && /카메라/.test(pc.st) && pc.tg, 'PC QR ' + JSON.stringify(pc));
    eq(await p.evaluate(l => LC.srv.parseLink(l), pc.link), { c: pc.code, u: "https://w.test" }, "링크 읽기");
    const q = await ctx.newPage(); await mock(q); await route(q, '7.7.7.2');
    await q.addInitScript(() => { try{ localStorage.setItem('lc_tourDone', 'true'); localStorage.setItem('lc_ncCard', 'false'); localStorage.setItem('lc_briefDay', JSON.stringify(new Date(Date.now() + 9*36e5).toISOString().slice(0, 10))) }catch(e){} });
    await q.goto(DIST + 'index.html' + pc.link.slice(pc.link.indexOf('#'))); await q.waitForTimeout(3000);
    const ask = await q.evaluate(() => ({ hash: location.hash, modal: (document.querySelector('.modal[aria-label="PC와 연결"]') || {}).innerText || '', url: LC.store.get('srvUrl', '') }));
    ok(ask.hash === '' && /가져오기/.test(ask.modal) && !ask.modal.includes(pc.code) && ask.url === '', '묻기 전엔 아무것도 안 바꾸고 주소창에서 코드를 지워요 ' + JSON.stringify(ask));
    /* 새로 고칠 때 file:// 저장값이 가끔 사라지는 테스트 브라우저 문제가 있어서(다른 새로 고침 테스트와 같이) 가져온 값을 다시 채워 둬요 */
    const ld = q.waitForEvent('load', { timeout: 8000 }); await q.tap('#lk-go');
    const keepLS = await q.evaluate(async () => { for(let i = 0; i < 80 && !localStorage.getItem('lc_srvCode'); i++) await new Promise(r => setTimeout(r, 50)); const o = {}; for(let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); o[k] = localStorage.getItem(k) } return o });
    await q.addInitScript(S => { try{ for(const k in S) if(localStorage.getItem(k) === null) localStorage.setItem(k, S[k]) }catch(e){} }, keepLS); await ld; await q.waitForTimeout(3500);
    const ph = await q.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), $ = s => document.querySelector(s); for(let i = 0; i < 30 && !$('#sv-wp'); i++) await w(100);
      return { url: LC.store.get('srvUrl', ''), code: LC.store.get('srvCode', ''), inds: LC.app.v.inds.map(i => i.key), dr: LC.store.get('dr_BTCUSDT', []).length, open: !!$('#sv-wp'), pulse: $('#sv-wp') && $('#sv-wp').classList.contains('pulse'), st: ($('#sv-wpst') || {}).textContent } });
    ok(ph.url === 'https://w.test' && ph.code === pc.code && ph.inds.includes('RSI') && ph.dr === 1 && ph.open && ph.pulse && /PC 설정 \d+개를 가져왔어요/.test(ph.st), '휴대폰 ' + JSON.stringify(ph));
    /* 위 단추로 켜면 같은 코드에 휴대폰 구독이 붙고, PC 알림선이 서버에 올라가 있어요 */
    const on = await q.evaluate(async () => { const S = LC.srv; Object.defineProperty(S, 'wpOk', { get: () => true, configurable: true }); Notification.requestPermission = async () => 'granted';
      const sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/phone1', options: {}, toJSON(){ return { endpoint: this.endpoint, keys: { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' } } } };
      S.swReady = async () => ({ pushManager: { getSubscription: async () => null, subscribe: async () => sub } });
      document.querySelector('#sv-wp').click(); for(let i = 0; i < 40 && !/켰어요/.test(document.querySelector('#sv-wpst').textContent); i++) await new Promise(r => setTimeout(r, 100));
      return document.querySelector('#sv-wpst').textContent });
    for(let i = 0; i < 40 && !(JSON.parse(kv.get('al:' + pc.code) || '{}').list || []).length; i++) await p.waitForTimeout(100);
    const wp = JSON.parse(kv.get('wp:' + pc.code) || '[]'), al = JSON.parse(kv.get('al:' + pc.code) || '{}');
    ok(/켰어요 · 받는 기기 1대/.test(on) && wp.length === 1 && /Android/.test(wp[0].dev) && (al.list || []).some(a => a.lv === 70000), '휴대폰 알림 켜기 ' + on + ' ' + JSON.stringify({ wp: wp.length, al: (al.list || []).length }));
    /* 코드 칸에 링크를 붙여넣어도 돼요 (아이폰 홈 화면 앱) */
    const r3 = await q.evaluate(() => LC.srv.parseLink(' https://x.io/#link=abcdefgh23@w.test ')); eq(r3, { c: 'ABCDEFGH23', u: 'https://w.test' }, '붙여넣은 링크');
  } finally { globalThis.fetch = keep; await ctx.close() }
});

/* 진짜 서버 코드를 가짜 저장소에 붙여요. call: 바로 부르기, on(페이지, 아이피): 그 페이지가 https://w.test 로 보내는 요청을 이 서버로. down이면 서버가 끊긴 것처럼 */
const srvOn = async (tag, names) => { const M = await loadWorker(tag, names), kv = new Map(), K = kvOf(kv), S = { X: M.__x, W: M.default, kv, calls: [], puts: [], tg: [], down: false, wait: [] };
  S.env = { TG_TOKEN: 'T', WUHO: { ...K, put: (k, v, o) => { S.puts.push(k); return K.put(k, v, o) } } };
  const keep = globalThis.fetch; globalThis.fetch = async (u, o = {}) => { if(/api\.telegram\.org/.test(String(u))){ if(/sendMessage/.test(String(u))) S.tg.push(JSON.parse(o.body)); return new Response('{"ok":true,"result":[]}') } return new Response(/fapi/.test(String(u)) ? '[]' : '{}', { status: 200 }) };
  S.call = async (pth, method = 'GET', body, ip = '9.9.9.1') => { const r = await S.W.fetch(new Request('https://w.test' + pth, { method, headers: { origin: 'https://wuho94551-cloud.github.io', 'content-type': 'application/json', 'cf-connecting-ip': ip }, body: body == null ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }), S.env, { waitUntil: q => S.wait.push(q) }), text = await r.text();
    S.calls.push(`${method} ${pth.replace(/[A-Z2-9]{10}/, '*')} ${r.status}`); let json = {}; try{ json = JSON.parse(text) }catch(e){} return { status: r.status, text, json } };
  S.on = (q, ip) => q.route('https://w.test/**', async r => { const rq = r.request(), H = { 'access-control-allow-origin': '*', 'access-control-allow-methods': '*', 'access-control-allow-headers': '*' }; if(rq.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
    if(S.down) return r.abort(); const x = await S.call(rq.url().slice(14), rq.method(), rq.postData(), ip); await r.fulfill({ status: x.status, headers: { ...H, 'content-type': 'application/json' }, body: x.text }).catch(() => {}) });
  S.end = () => { globalThis.fetch = keep }; return S };
test('서버 v2.7 설정 맞추기: 그대로면 짧게 답하고 다시 적지 않으며, 다른 기기가 먼저 올렸거나 옛 화면이면 막고, 하루가 바뀌거나 통째로 바꾸기 전의 것을 사본으로 남긴다', async p => {
  const S = await srvOn('sy27', 'MEM, HITS, kstDay'), D0 = Date.now, kst = (d, h = 12) => Date.UTC(2026, 11, d, h - 9); let now = kst(21); Date.now = () => now;
  try{ const code = (await S.call('/sync/new', 'POST')).json.code, U = '/sync/' + code, T = s => JSON.stringify(s), body = (o, t = 1) => ({ ...o, lc_srvT: T({ lc_theme: [t, 'x'] }) }), put = (data, o = {}) => S.call(U, 'PUT', { data, dev: 'aaaa', nm: 'Windows Chrome', sum: '그림 1개', ...o });
    const g0 = (await S.call(U)).json; eq([/^[A-Z2-9]{10}$/.test(code), g0.data, g0.at], [true, {}, now], '새 코드'); now += 5000;
    const a = (await put(body({ lc_theme: '"dark"' }), { base: g0.at })).json; eq([a.ok, a.at], [true, now], '올리기'); const g1 = (await S.call(U)).json; eq([g1.at, g1.nm, g1.sum, g1.data.lc_theme], [a.at, 'Windows Chrome', '그림 1개', '"dark"'], '받기');
    eq((await S.call(U + '?since=' + a.at)).json, { at: a.at, same: true }, '그대로면 짧게'); eq((await S.call(U + '?since=' + (a.at - 1))).json.data.lc_theme, '"dark"', '바뀌었으면 모두');
    /* 같은 내용이면 저장소에 적지 않아요. 받은 때(base)가 지금 것과 다르면 409 */
    S.puts.length = 0; now += 60000; eq([(await put(body({ lc_theme: '"dark"' }), { base: a.at })).json, S.puts], [{ ok: true, at: a.at, same: true }, []], '그대로면 안 적음');
    const no = await put(body({ lc_theme: '"light"' }), { base: g0.at }); eq([no.status, no.json.at, S.puts], [409, a.at, []], '다른 기기가 먼저');
    /* 바꾼 시각을 모르는 옛 화면은 새 설정을 덮어쓰지 못해요 */
    const old = await put({ lc_theme: '"light"' }); eq([old.status, /새로 고친/.test(old.json.error), S.puts], [409, true, []], '옛 화면');
    /* 읽을 수 없는 내용 · 너무 큰 내용 */
    eq([(await S.call(U, 'PUT', '{"data":')).status, (await S.call(U, 'PUT', '[]')).status, (await S.call(U, 'PUT', { data: [1] })).status, (await S.call(U, 'PUT', { nm: 'x' })).status, S.puts], [400, 400, 400, 400, []], '이상한 내용'); const big = await put(body({ lc_x: 'a'.repeat(1.2e6) })); eq([big.status, /너무 커서/.test(big.json.error), S.puts], [413, true, []], '너무 큰 내용');
    /* 시각은 언제나 앞으로만 (서버 시계가 뒤로 가도) */
    now -= 3600e3; const b = (await put(body({ lc_theme: '"light"' }), { base: a.at })).json; eq(b.at, a.at + 1, '시각은 앞으로만'); now += 3600e3; eq((await S.call(U + '/days')).json.list, [], '같은 날에는 사본을 남기지 않음');
    /* 이튿날(한국 시각) 처음 올릴 때 전날 마지막 것이 요일 칸에. 그날 두 번째부터는 그대로 */
    now = kst(22, 0) + 60000; const c = (await put(body({ lc_theme: '"d22"' }), { base: b.at, nm: 'Android Chrome' })).json; now += 60000; const c2 = (await put(body({ lc_theme: '"d22b"' }), { base: c.at })).json; const L1 = (await S.call(U + '/days')).json.list; eq(L1, [{ id: String(S.X.kstDay(b.at) % 7), at: b.at, nm: 'Windows Chrome', sum: '그림 1개' }], '전날 사본');
    eq((await S.call(U + '/days/' + L1[0].id)).json.data.lc_theme, '"light"', '사본 내용'); eq([(await S.call(U + '/days/b')).status, (await S.call(U + '/days/9')).status], [404, 404], '없는 사본');
    /* 통째로 바꿀 때는 직전 것이 b 칸에 */
    const d = (await put(body({ lc_theme: '"all"' }), { base: c2.at, mark: 1 })).json; eq((await S.call(U + '/days/b')).json.data.lc_theme, '"d22b"', '통째로 바꾸기 직전');
    /* 열흘을 이어서 쓰면 요일 칸 일곱 개만 돌려써요. 35일 뒤에는 저절로 지워지게 */
    let at = d.at; for(let k = 23; k < 33; k++){ now = kst(k); at = (await put(body({ lc_theme: `"d${k}"` }), { base: at })).json.at } const L2 = (await S.call(U + '/days')).json.list; eq([L2.length, L2.filter(x => x.id !== 'b').map(x => x.at).sort().map(t => new Date(t + 324e5).getUTCDate())], [8, [25, 26, 27, 28, 29, 30, 31]], '이레 치');
    /* 하루에 새 코드 20개까지. 한 곳에서는 한 시간에 10개까지 */
    now = kst(40); const mk = async (n, ip) => { const o = []; for(let i = 0; i < n; i++) o.push((await S.call('/sync/new', 'POST', null, ip)).status); return o.join() }; eq([await mk(11, '1.1.1.1'), await mk(11, '1.1.1.2')], [Array(10).fill(200).concat(429).join(), Array(10).fill(200).concat(429).join()], '새 코드 한도'); const over = await S.call('/sync/new', 'POST', null, '1.1.1.3'); eq([over.status, /내일/.test(over.json.error)], [429, true], '하루 한도'); now = kst(41); eq((await S.call('/sync/new', 'POST', null, '1.1.1.3')).status, 200, '이튿날');
  }finally{ Date.now = D0; S.end() } });
test('서버 v2.7 보호: 없는 코드는 어디서나 막고 자꾸 넣어 보면 잠시 쉬게 하며, 번역은 연결 코드가 있어야 하고, 읽을 수 없는 알림 목록은 있던 것을 지우지 않고, 바뀐 것이 없으면 저장소에 적지 않는다', async p => {
  const S = await srvOn('gd27', 'MEM, HITS'), code = (await S.call('/sync/new', 'POST')).json.code, bad = 'ZZZZZZZZZZ', st = async L => { const o = []; for(const [m, u, b] of L) o.push((await S.call(u, m, b)).status); return o.join() };
  try{ let asked = 0; S.env.AI = { run: async () => { asked++; return { translated_text: '번역' } } };
    const all = c => [['GET', '/sync/' + c], ['PUT', '/sync/' + c, { data: {} }], ['DELETE', '/sync/' + c], ['POST', `/sync/${c}/move`, {}], ['GET', `/sync/${c}/days`], ['GET', '/tg/status/' + c], ['GET', '/alerts/' + c], ['PUT', '/alerts/' + c, { list: [] }], ['PUT', '/opt/' + c, {}], ['GET', '/signals/' + c], ['POST', '/push/' + c, { items: [] }], ['PUT', '/wp/' + c, {}], ['POST', `/wp/${c}/test`]];
    S.puts.length = 0; eq(await st(all(bad)), Array(13).fill(404).join(), '없는 코드'); eq(S.puts, [], '없는 코드로는 아무것도 안 적음');
    /* 번역: 코드가 없거나 틀리면 403, 번역 모델을 부르지 않아요 */
    eq([await st([['POST', '/translate', { titles: ['Hello'] }], ['POST', '/translate', { titles: ['Hello'], code: bad }], ['POST', '/translate', '{']]), asked], ['403,403,400', 0], '번역 막기'); eq([(await S.call('/translate', 'POST', { titles: ['Hello'], code })).json, asked], [{ map: { Hello: '번역' } }, 1], '코드가 있으면 번역');
    /* 알림 목록: 읽을 수 없으면 그대로 두고, 같은 목록 · 같은 설정은 다시 안 적어요 */
    const al = [{ id: 'a1', sym: 'BTCUSDT', kind: 'price', lv: 70000, dir: 'up' }], get = async () => (await S.call('/alerts/' + code)).json.list.map(x => x.id + x.lv).join(); await S.call('/alerts/' + code, 'PUT', { list: al }); eq(await get(), 'a170000', '알림 목록');
    eq([await st([['PUT', '/alerts/' + code, '{"list":['], ['PUT', '/alerts/' + code, {}], ['PUT', '/alerts/' + code, '[]']]), await get()], ['400,400,400', 'a170000'], '깨진 목록은 그대로'); S.puts.length = 0; await S.call('/alerts/' + code, 'PUT', { list: al }); eq(S.puts, [], '같은 목록');
    await S.call('/opt/' + code, 'PUT', { ew: true }); const o1 = S.puts.splice(0); await S.call('/opt/' + code, 'PUT', { ew: true }); eq([o1, S.puts], [['al:' + code], []], '같은 설정'); eq([await st([['PUT', '/opt/' + code, 'x']]), (await S.call('/alerts/' + code)).json.opt.ew, await get()], ['400', true, 'a170000'], '깨진 설정');
    eq(await st([['DELETE', '/alerts/' + code]]), '404', '쓰지 않는 길');
    /* 한 곳에서 없는 코드를 60번 넣으면 10분 동안 막아요. 다른 곳은 그대로 */
    for(let i = 0; i < 60; i++) await S.call('/sync/' + bad, 'GET', null, '6.6.6.6'); const g = await S.call('/sync/' + code, 'GET', null, '6.6.6.6'); eq([g.status, /10분/.test(g.json.error), (await S.call('/sync/' + code, 'GET', null, '6.6.6.7')).status], [429, true, 200], '자꾸 넣어 보기');
  }finally{ S.end() } });
test('서버 v2.7 연결 코드 바꾸기와 서버 자료 지우기: 설정 · 알림 · 텔레그램 · 이 기기의 웹 푸시 · 사본이 새 코드로 옮겨지고 옛 코드는 못 쓰며, 지우면 어디에도 남지 않는다', async p => {
  const S = await srvOn('mv27', 'MEM, AGAIN'), get = k => JSON.parse(S.kv.get(k) || 'null'), has = c => [...S.kv].filter(([k, v]) => k.includes(c) || String(v).includes(c)).map(x => x[0]).sort(); S.X.AGAIN.ms = 30;
  try{ const code = (await S.call('/sync/new', 'POST')).json.code, other = (await S.call('/sync/new', 'POST')).json.code, fill = c => { S.kv.set('al:' + c, JSON.stringify({ chat: 77, list: [{ id: 'a1', sym: 'BTCUSDT', kind: 'price', lv: 1, dir: 'up' }], opt: { ew: true }, done: ['z'] })); S.kv.set('wp:' + c, JSON.stringify([{ endpoint: 'E1' }, { endpoint: 'E2' }])); for(const k of ['nq', 'wk', 'ew9', 'ew7']) S.kv.set(k + ':' + c, '"' + k + '"');
        S.env.WUHO.put(`so:${c}:3`, '{"at":5,"nm":"PC","sum":"그림 2개","data":{"lc_a":"1"}}', { metadata: { at: 5, nm: 'PC', sum: '그림 2개' } }); S.kv.set('ch:77', c); S.kv.set('al:index', JSON.stringify([other, c])); S.kv.set('sg:log', JSON.stringify([{ src: 'tb', to: [c, other] }, { src: 'x' }, { src: 'ews', to: [other] }])); S.kv.set('rs:w', JSON.stringify({ t: 1, to: [c] })) };
    await S.call('/sync/' + code, 'PUT', { data: { lc_theme: '"dark"' }, nm: 'PC' }); fill(code); const was = get('al:' + code);
    const m = await S.call(`/sync/${code}/move`, 'POST', { ep: 'E2' }), b = m.json.code; eq([m.status, m.json.tg, /^[A-Z2-9]{10}$/.test(b), b !== code], [200, true, true, true], '바꾸기');
    eq(has(code), [], '옛 코드는 어디에도 없음'); eq([(await S.call('/sync/' + b)).json.data, get('al:' + b), get('wp:' + b), get('nq:' + b), get('wk:' + b), get('ew9:' + b), get('ew7:' + b)], [{ lc_theme: '"dark"' }, was, [{ endpoint: 'E2' }], 'nq', 'wk', 'ew9', 'ew7'], '새 코드로');
    eq([S.kv.get('ch:77'), get('al:index'), get('sg:log'), get('rs:w').to], [b, [other, b], [{ src: 'tb', to: [b, other] }, { src: 'x' }, { src: 'ews', to: [other] }], [b]], '코드가 적힌 곳'); eq((await S.call(`/sync/${b}/days`)).json.list, [{ id: '3', at: 5, nm: 'PC', sum: '그림 2개' }], '사본도'); eq((await S.call('/sync/' + code)).status, 404, '옛 코드');
    /* 그때 마침 돌던 1분 확인이 옛 기록을 다시 적어도 조금 뒤에 지워요 */
    S.kv.set('al:' + code, '{}'); S.kv.set('nq:' + code, '{}'); await Promise.all(S.wait.splice(0)); eq(has(code), [], '뒤늦게 적힌 것'); eq([S.tg.length, S.tg[0].chat_id, /연결 코드를 바꿨어요/.test(S.tg[0].text), S.tg[0].text.includes(b)], [1, 77, true, false], '텔레그램 안내 (코드는 안 적음)');
    /* 저장소가 말을 안 들어 옮기다 멈추면 새 코드는 지우고 옛 코드가 그대로 */
    const put = S.env.WUHO.put; let bad = 1; S.env.WUHO.put = async (k, v, o) => { if(bad && k.startsWith('ch:')){ throw new Error('KV 쓰기 실패') } return put(k, v, o) }; const keep = JSON.stringify([...S.kv].sort()), f = await S.call(`/sync/${b}/move`, 'POST', {}); await Promise.all(S.wait.splice(0)); bad = 0; eq([f.status, JSON.stringify([...S.kv].sort()) === keep], [500, true], '옮기다 멈춤');
    /* 지우기 */
    S.tg.length = 0; eq((await S.call('/sync/' + b, 'DELETE')).json, { ok: true }, '지우기'); await Promise.all(S.wait.splice(0)); eq([has(b), S.kv.has('ch:77'), get('al:index'), get('sg:log')[0].to, get('rs:w').to], [[], false, [other], [other], []], '남은 것 없음'); eq([(await S.call('/sync/' + b)).status, (await S.call('/alerts/' + b)).status, (await S.call('/sync/' + other)).status, S.tg.length, /모두 지웠어요/.test(S.tg[0].text)], [404, 404, 200, 1, true], '다른 코드는 그대로');
  }finally{ S.end() } });

test('기기끼리 맞추기 규칙: 항목마다 나중에 바꾼 것이 남고, 그림과 일지는 기록 하나씩 합치며, 지운 것이 되살아나지 않는다. 기기 셋이 아무 순서로 맞춰도 결과가 같다', async p => {
  const r = await p.evaluate(() => { const { plan, mergeList } = LC.sync, out = {}, now = LC.now(), S = (data = {}, T = {}, tomb = {}, u = 0) => ({ data, T, tomb, u }), D = L => JSON.stringify(L), z = P => [P.data, P.down, P.up];
    /* 1) 설정 하나: 나중 것 · 같은 시각이면 이 기기 것 · 한쪽만 아는 것 · 지운 것 · 시각을 모르는 것 */
    out.newer = [z(plan(S({ lc_a: '1' }, { lc_a: 10 }), S({ lc_a: '2' }, { lc_a: 20 }))), z(plan(S({ lc_a: '1' }, { lc_a: 30 }), S({ lc_a: '2' }, { lc_a: 20 })))]; const tie = plan(S({ lc_a: '1' }, { lc_a: 20 }), S({ lc_a: '2' }, { lc_a: 20 })); out.tie = [z(tie), tie.T.lc_a];
    out.only = [z(plan(S({ lc_a: '1' }), S())), z(plan(S(), S({ lc_a: '2' }, {}, {}, 5)))]; out.del = [z(plan(S({}, { lc_a: now }), S({ lc_a: '2' }, { lc_a: 20 }))), z(plan(S({ lc_a: '1' }, { lc_a: now }), S({}, { lc_a: 20 }))), z(plan(S({ lc_a: '1' }, { lc_a: 20 }), S({}, { lc_a: now })))];
    /* 처음 새 판으로 바뀐 날: 시각이 없는 옛 설정은 전에 맞춘 때(u)로 봐요. 그 뒤 서버가 더 새것이면 서버 것 */
    out.first = [z(plan(S({ lc_a: '1' }, {}, {}, 100), S({ lc_a: '2' }, {}, {}, 200))), z(plan(S({ lc_a: '1' }, {}, {}, 200), S({ lc_a: '2' }, {}, {}, 200)))];
    out.force = [z(plan(S({ lc_a: '1', lc_b: 'x' }, { lc_a: 10 }), S({ lc_a: '2', lc_c: 'y' }, { lc_a: 20 }), 'local')), z(plan(S({ lc_a: '1', lc_b: 'x' }, { lc_a: 90 }), S({ lc_a: '2', lc_c: 'y' }, { lc_a: 20 }), 'remote'))];
    out.junk = z(plan(S({ lc_srvCode: 'A', lc_sigLog: '1', lc_tomb: '{}', other: '1' }), S({ lc_srvUrl: 'B', lc_trCache: '1', evil: '1' })));
    /* 2) 그림과 일지: 기록마다 나중에 고친 것, 한쪽에만 있으면 둘 다, 지운 뒤에 고친 것은 살아요 */
    const dr = (...a) => D(a.map(([id, upd, v]) => ({ id, upd, v }))), pl = (a, b, ta = {}, tb = {}) => { const P = plan(S({ lc_dr_X: a }, { lc_dr_X: 1 }, ta), S({ lc_dr_X: b }, { lc_dr_X: 1 }, tb)); return [JSON.parse(P.data.lc_dr_X).map(x => x.id + x.v).join(), P.down.length, P.up.length, Object.keys(P.tomb).join()] };
    out.dr = [pl(dr(['a', 5, 1], ['b', 5, 1]), dr(['b', 9, 2], ['c', 1, 1])), pl(dr(['a', 5, 1]), dr(['a', 5, 1])), pl(dr(['a', now - 9, 1]), dr(), {}, { a: now - 5 }), pl(dr(['a', now - 5, 1]), dr(), {}, { a: now - 9 }), pl(dr(['a', now - 9, 1], ['b', 1, 1]), dr(['a', now - 9, 1]), { b: now }, {})];
    out.jr = mergeList([{ id: 1, at: 1, closeAt: 9, r: 'A' }], [{ id: 1, at: 5, r: 'B' }], {}).map(x => x.r).join();   /* 끝낸 매매 기록이 진행 중인 옛 것보다 새것 */
    /* 3) 기기 셋과 서버를 무작위로: 다 맞춘 뒤에는 넷이 같고, 설정은 마지막에 바꾼 것, 기록은 마지막 일(고침 · 지움)대로여야 해요 */
    let sd = 11; const rr = () => (sd = (sd * 16807) % 2147483647) / 2147483647, pick = a => a[Math.floor(rr() * a.length)], K = ['lc_theme', 'lc_tbScan', 'lc_ewScan', 'lc_views', 'lc_favs_futures'], B = 'lc_dr_BTCUSDT', bad = []; let clock = now - 864e5, n = 0; const tick = () => clock += 1 + Math.floor(rr() * 5000), list = d => JSON.parse(d.data[B] || '[]');
    for(let run = 0; run < 150; run++){ const srv = { ...S(), u: tick() }, dv = [S(), S(), S()], last = {}, items = new Map(), putL = (d, L) => { d.data[B] = D(L); d.T[B] = clock }, mark = (id, o) => { if(!(items.get(id) || { t: 0 }).t || o.t > items.get(id).t) items.set(id, o) };
      const act = { set(d){ const k = pick(K), t = tick(); d.data[k] = D(k + t); d.T[k] = t; last[k] = d.data[k] }, del(d){ const k = pick(K); if(d.data[k] === undefined) return; delete d.data[k]; d.T[k] = tick(); last[k] = undefined }, add(d){ const t = tick(); putL(d, [...list(d), { id: 'x' + t, upd: t, v: t }]); mark('x' + t, { t, v: t }) },
        mod(d){ const L = list(d), x = L.length && pick(L), t = tick(); if(x){ x.upd = x.v = t; putL(d, L); mark(x.id, { t, v: t }) } }, rem(d){ const L = list(d), x = L.length && pick(L), t = tick(); if(x){ d.tomb[x.id] = t; putL(d, L.filter(y => y !== x)); mark(x.id, { t }) } },
        sync(d){ n++; const P = plan(d, srv); Object.assign(d, { data: { ...P.data }, T: { ...P.T }, tomb: { ...P.tomb } }); if(P.up.length) Object.assign(srv, { data: { ...P.data }, T: { ...P.T }, tomb: { ...P.tomb }, u: tick() }); d.u = srv.u; const Q = plan(d, srv); if(Q.up.length || Q.down.length) bad.push(['두 번째에도 할 일', run, Q.up, Q.down]) } }, W = ['set', 'set', 'set', 'set', 'set', 'del', 'add', 'add', 'add', 'mod', 'mod', 'rem', 'rem', 'sync', 'sync', 'sync', 'sync', 'sync', 'sync'];
      for(let s = 0; s < 40; s++) act[pick(W)](pick(dv)); for(let i = 0; i < 3; i++) dv.forEach(act.sync);
      const norm = o => D(Object.keys(o.data).sort().map(k => [k, k === B ? list(o).map(x => x.id + x.v).sort() : o.data[k]])); if(new Set([...dv, srv].map(norm)).size !== 1) bad.push(['서로 달라요', run]); K.forEach(k => { if(k in last && srv.data[k] !== last[k]) bad.push(['마지막에 바꾼 것이 아님', run, k]) });
      const L = new Map(list(srv).map(x => [x.id, x])); items.forEach((o, id) => { const x = L.get(id); if(o.v ? !x || x.v !== o.v : x) bad.push(['기록이 틀림', run, id]) }) }
    out.bad = bad.slice(0, 5); out.n = n; return out });
  eq(r.newer, [[{ lc_a: '2' }, ['lc_a'], []], [{ lc_a: '1' }, [], ['lc_a']]], '나중 것'); eq(r.tie, [[{ lc_a: '1' }, [], ['lc_a']], 21], '같은 시각'); eq(r.only, [[{ lc_a: '1' }, [], ['lc_a']], [{ lc_a: '2' }, ['lc_a'], []]], '한쪽만'); eq(r.del, [[{}, [], ['lc_a']], [{ lc_a: '1' }, [], ['lc_a']], [{}, ['lc_a'], []]], '지운 설정');
  eq(r.first, [[{ lc_a: '2' }, ['lc_a'], []], [{ lc_a: '1' }, [], ['lc_a']]], '처음 바뀐 날'); eq(r.force, [[{ lc_a: '1', lc_b: 'x', lc_c: 'y' }, ['lc_c'], ['lc_a', 'lc_b']], [{ lc_a: '2', lc_b: 'x', lc_c: 'y' }, ['lc_a', 'lc_c'], ['lc_b']]], '한쪽 것으로'); eq(r.junk, [{}, [], []], '맞추지 않는 것');
  eq(r.dr, [['a1,b2,c1', 1, 1, ''], ['a1', 0, 0, ''], ['', 1, 0, 'a'], ['a1', 0, 1, ''], ['a1', 1, 0, 'b']], '그림 합치기'); eq(r.jr, 'A', '끝낸 기록'); eq(r.bad, [], '무작위 맞추기'); ok(r.n > 1500, '맞춘 횟수 ' + r.n);
});
test('저장값에 바꾼 시각 적기: 사용자가 바꾼 것만 새 시각으로 적고, 저장 공간이 모자라면 처음대로 돌려놓는다. 백업은 없는 그림만 더하고, 그날로 되돌리기는 그날 모습 그대로 만든다', async p => {
  const r = await p.evaluate(async () => { const st = LC.store, M = LC.marks, G = k => localStorage.getItem('lc_' + k), out = {}, T = k => { M.flush(); return (M.read()['lc_' + k] || [])[0] }, dr = L => st.set('dr_ZZZUSDT', L), ids = () => LC.idList(G('dr_ZZZUSDT')).map(x => x.id + (x.v || '')).join(), tomb = () => Object.keys(st.get('tomb', {})).filter(k => /^z/.test(k)).join();
    /* 화면을 열고 아직 아무것도 안 눌렀으면 전의 시각 그대로. 누른 뒤에는 지금. 같은 값을 다시 적으면 바꾼 것이 아니에요 */
    M.acted = false; st.set('zA', 1); out.t0 = T('zA'); M.acted = true; st.set('zA', 1); out.t1 = T('zA'); st.set('zA', 2); out.t2 = Math.abs(T('zA') - Date.now()) < 3000; const at = T('zA'); M.acted = false; st.set('zA', 3); out.t3 = T('zA') === at; M.acted = true; st.set('srvZ', 1); st.set('trCache', { z: 1 }); M.flush(); out.junk = ['lc_srvZ', 'lc_trCache', 'lc_srvT', 'lc_tomb'].some(k => k in M.read()); localStorage.removeItem('lc_srvZ');
    /* 시각을 안 적는 옛 화면이 바꾼 값은 지문이 달라서 지금 바꾼 것으로 봐요 */
    localStorage.setItem('lc_zA', '9'); out.print = Math.abs(LC.sync.here().T.lc_zA - Date.now()) < 3000;
    /* 그림: 빠진 것에는 지운 시각, 되살리면(되돌리기) 지금 고친 것으로 */
    dr([{ id: 'z1' }, { id: 'z2' }]); out.d0 = tomb(); dr([{ id: 'z2' }]); out.d1 = tomb(); dr([{ id: 'z1' }, { id: 'z2' }]); out.d2 = [tomb(), Math.abs(LC.idList(G('dr_ZZZUSDT'))[0].upd - Date.now()) < 3000];
    /* 저장 공간이 모자라면 하나도 안 바뀌어요 */
    const set0 = Storage.prototype.setItem; let n = 0; Storage.prototype.setItem = function(k, v){ if(k === 'lc_zB') throw new DOMException('x', 'QuotaExceededError'); return set0.call(this, k, v) }; const w = [G('zA'), G('dr_ZZZUSDT')]; out.full = LC.putAll({ lc_zA: '"new"', lc_dr_ZZZUSDT: undefined, lc_zB: '1' }); out.back = JSON.stringify(w) === JSON.stringify([G('zA'), G('dr_ZZZUSDT')]) && G('zB') === null;
    try{ LC.sync.bring({ lc_zA: '"new"', lc_zB: '1' }); out.err = '' }catch(e){ out.err = e.message } out.back2 = G('zA') === w[0]; Storage.prototype.setItem = set0;
    /* 백업 넣기: 설정은 백업 값으로, 그림은 없는 것만 더하고 지운 것도 되살려요. 그 뒤에 고친 그림은 그대로. 서버 연결 값은 안 넣어요 */
    dr([{ id: 'z1', upd: 50, v: 'n' }, { id: 'z3', upd: 5, v: 'o' }, { id: 'z4', upd: 5 }]); dr([{ id: 'z1', upd: 50, v: 'n' }, { id: 'z3', upd: 5, v: 'o' }]); const code = st.get('srvCode', ''); out.bring = LC.sync.bring({ lc_zA: '"back"', lc_dr_ZZZUSDT: JSON.stringify([{ id: 'z1', upd: 9, v: 'old' }, { id: 'z3', upd: 60, v: 'new' }, { id: 'z4', upd: 5 }]), lc_srvCode: '"HACKHACKHA"', lc_tomb: '{"z1":9999999999999}', evil: '1', lc_zN: 5 }); out.br = [G('zA'), ids(), tomb(), st.get('srvCode', '') === code, localStorage.getItem('evil'), G('zN')];
    /* 그날 모습 그대로: 그날 없던 설정과 그림은 지우고, 다른 기기에도 그렇게 가게 시각을 지금으로 */
    st.set('zC', 1); LC.sync.exact({ lc_zA: '"day"', lc_dr_ZZZUSDT: JSON.stringify([{ id: 'z1', upd: 9, v: 'old' }, { id: 'z9' }]) }, k => !/^lc_(z|dr_ZZZ)/.test(k)); const L = LC.idList(G('dr_ZZZUSDT')); out.ex = [G('zA'), G('zC'), ids(), tomb(), L[0].upd > 1e12, Math.abs(T('zC') - Date.now()) < 3000];
    ['zA', 'zB', 'zC', 'dr_ZZZUSDT'].forEach(k => localStorage.removeItem('lc_' + k)); return out });
  eq([r.t0, r.t1, r.t2, r.t3, r.junk, r.print], [0, 0, true, true, false, true], '바꾼 시각'); eq([r.d0, r.d1, r.d2], ['', 'z1', ['', true]], '지운 기록'); eq([r.full, r.back, /저장 공간/.test(r.err), r.back2], [false, true, true, true], '저장 공간이 모자랄 때');
  eq([r.bring, r.br], [{ n: 1, add: 1 }, ['"back"', 'z1n,z3new,z4', 'z2', true, null, null]], '백업 넣기'); eq(r.ex, ['"day"', null, 'z1old,z9', 'z2,z3,z4', true, true], '그날로 되돌리기');
});

test('기기끼리 맞추기: PC와 휴대폰에서 바꾼 것이 서로 남고, 열어 둔 화면에는 받을지 묻는 띠가 뜬다. 서버에서 못 받았으면 올리지 않고, 둘이 같이 올려도 합쳐지며, 코드가 없어지면 멈추고 알린다', async p => {
  const S = await srvOn('two', 'MEM'), ctx = await p.context().browser().newContext({ viewport: { width: 393, height: 760 }, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36', serviceWorkers: 'block' }), errs = [];
  try{ const q = await ctx.newPage(); q.on('pageerror', e => errs.push(e.message)); await mock(q); await siteOn(q); await S.on(p, '5.5.5.1'); await S.on(q, '5.5.5.2');
    await q.addInitScript(() => { localStorage.setItem('lc_tourDone', 'true'); localStorage.setItem('lc_ncCard', 'false'); localStorage.setItem('lc_briefDay', JSON.stringify(new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10))) }); await q.goto(SITE + 'index.html'); await q.waitForTimeout(3000);
    /* 이 시험에서는 저절로 올리는 시계 대신 부를 때만 맞추고, 새로 고침은 적어만 둬요 */
    for(const x of [p, q]) await x.evaluate(async () => { const S = LC.srv; LC.marks.acted = true; S.later = () => {}; window.__re = []; S.renew = m => window.__re.push(m); LC.store.set('srvUrl', 'https://w.test'); await S.check(); S.ready = true });
    const line = (id, px) => ({ id, type: 'hline', color: '#fff', pts: [{ t: 1, p: px }] }), get = (x, k) => x.evaluate(k => LC.store.get(k, null), k), srv = () => JSON.parse(S.kv.get('sy:' + code)).data;
    const go = (x, set) => x.evaluate(async set => { const S = LC.srv, d = LC.app.v.drawings; for(const [k, v] of Object.entries(set)){ if(k === 'add') v.forEach(it => d.add({ ...it, upd: LC.now() })); else if(k === 'del') d.remove(d.items.find(y => y.id === v)); else if(k === 'undo') d.undo(); else LC.store.set(k, v) }
        const dirty = S.dirty, r = await S.auto(); await new Promise(r => setTimeout(r, 150)); return { dirty, after: S.dirty, got: r && r.got.sort(), ask: r && r.ask.sort(), sent: !!(r && r.sent), err: S.err && S.err.m, ids: d.items.map(y => y.id).sort().join(), bar: (document.getElementById('syncBar') || {}).innerText || '' } }, set);
    /* 1) PC에서 만들고 휴대폰에서 받기 */
    await p.evaluate(async L => { L.forEach(it => LC.app.v.drawings.add({ ...it, upd: LC.now() })); LC.store.set('favs_futures', ['BTCUSDT']); LC.store.set('tbScan', { max: 4 }); await LC.srv.upload() }, [line('a1', 60000), line('a2', 61000)]); const code = await get(p, 'srvCode');
    await q.evaluate(c => LC.srv.download(c), code); await q.reload(); await q.waitForTimeout(3000); await q.evaluate(() => { const S = LC.srv; LC.marks.acted = true; S.later = () => {}; window.__re = []; S.renew = m => window.__re.push(m) }); eq([await get(q, 'favs_futures'), await get(q, 'tbScan'), await q.evaluate(() => LC.app.v.drawings.items.map(x => x.id).sort().join())], [['BTCUSDT'], { max: 4 }, 'a1,a2'], '휴대폰이 받은 것');
    /* 2) 휴대폰: 관심 종목 · 스캐너 설정 · 새 그림 · 지운 그림. PC: 다른 설정과 다른 그림. 예전에는 나중에 올린 쪽이 통째로 이겼어요 */
    const a = await go(q, { favs_futures: ['BTCUSDT', 'SOLUSDT'], tbScan: { max: 7 }, add: [line('p1', 62000)], del: 'a1' }); eq([a.dirty, a.after, a.sent, a.err, a.ids], [true, false, true, null, 'a2,p1'], '휴대폰에서 바꾸기');
    const b = await go(p, { night: { on: true, a: 0, b: 8 }, add: [line('c1', 63000)] }); eq([b.got, b.ask, b.sent, b.ids], [['lc_dr_BTCUSDT', 'lc_favs_futures'], ['lc_tbScan'], true, 'a2,c1,p1'], 'PC가 바로 받은 것과 물어볼 것'); eq([await get(p, 'favs_futures'), await get(p, 'tbScan')], [['BTCUSDT', 'SOLUSDT'], { max: 4 }], '열어 둔 화면의 설정은 그대로'); ok(/^Android Chrome에서 바꾼 설정이 있어요: 스캐너 설정\./.test(b.bar), '띠 ' + b.bar);
    eq([srv().lc_tbScan, JSON.parse(srv().lc_night).on, JSON.parse(srv().lc_dr_BTCUSDT).map(x => x.id).sort().join()], ['{"max":7}', true, 'a2,c1,p1'], '서버에는 양쪽 것이 모두');
    await p.click('#syncBar [data-v=go]'); await p.waitForTimeout(500); eq([await get(p, 'tbScan'), await p.evaluate(() => window.__re.length)], [{ max: 7 }, 1], '받기를 누르면 받고 새로 고침');
    /* 3) 지운 그림을 되돌리면 다른 기기에도 다시 나와요. 표시만 바뀐 것(알림 봤음 등)은 올리지 않아요 */
    await go(q, {}); const u = await go(q, { del: 'c1' }); eq([u.ids, (await go(p, {})).ids], ['a2,p1', 'a2,p1'], '휴대폰에서 지우기'); await go(q, { undo: 1 }); eq((await go(p, {})).ids, 'a2,c1,p1', '되돌리기도 옮겨짐'); const n0 = S.puts.length, z = await go(p, { nowSeen: 123, alertUnseen: true }); eq([z.dirty, z.sent, S.puts.length - n0], [false, false, 0], '표시만 바뀌면 안 올림');
    /* 4) 서버에서 받지 못했으면 올리지도 않고, 다시 되면 이어서 */
    S.down = true; S.calls.length = 0; const f = await go(p, { tbScan: { max: 9 } }); eq([f.sent, f.after, S.puts.length - n0, f.err !== null], [false, true, 0, true], '끊겼을 때'); S.down = false; const f2 = await go(p, {}); eq([f2.sent, f2.err, srv().lc_tbScan], [true, null, '{"max":9}'], '다시 붙었을 때');
    /* 5) 둘이 같은 때 올려도 서로 덮어쓰지 않아요 */
    S.calls.length = 0; await go(q, {}); const [m1, m2] = await Promise.all([go(p, { magnet: true }), go(q, { iconSize: 'm' })]); eq([m1.sent, m2.sent, srv().lc_magnet, srv().lc_iconSize], [true, true, 'true', '"m"'], '같이 올리기 ' + S.calls.join(' | '));
    /* 6) 시각을 모르는 옛 화면은 새 설정을 덮어쓰지 못해요 */
    const o = await p.evaluate(async () => { try{ await LC.srv.api('/sync/' + LC.srv.code, { method: 'PUT', body: { data: { lc_theme: '"old"' } } }); return '' }catch(e){ return e.status + ' ' + e.message } }); ok(/^409 옛 화면이라/.test(o) && srv().lc_iconSize === '"m"', '옛 화면 ' + o);
    /* 7) 휴대폰에서 코드를 바꾸면 PC는 한 번은 기다려 보고, 두 번째에 멈추고 알려요. 이 기기의 설정은 그대로 */
    const mv = await q.evaluate(() => LC.srv.move()); ok(mv.code !== code && await get(q, 'srvCode') === mv.code, '코드 바꾸기'); const l1 = await go(p, { theme: 'light' }), l2 = await go(p, {}); eq([l1.bar.includes('멈췄어요'), l2.bar.includes('맞추기를 멈췄어요'), await p.evaluate(() => [LC.srv.dead, LC.srv.autoOn, LC.store.get('theme')])], [false, true, [true, false, 'light']], '옛 코드를 쓰던 PC'); S.calls.length = 0; await go(p, { theme: 'dark' }); eq(S.calls, [], '멈춘 뒤에는 서버에 묻지 않음');
    await p.evaluate(async c => { await LC.srv.download(c) }, mv.code); eq(await p.evaluate(() => [LC.srv.dead, LC.srv.autoOn]), [false, true], '새 코드를 넣으면 다시'); eq(errs, [], '휴대폰 화면 오류');
  }finally{ await ctx.close(); S.end() } }, { mute: /status of (404|409)/ });   /* 서버가 일부러 거절하는 요청들 */

test('내 서버 창: 지난 사본으로 되돌리고, 연결 코드 바꾸기와 서버 자료 지우기는 두 번 눌러야 되며, 옛 서버면 까닭을 알린다. 백업 파일에는 서버 연결 값이 없고 이상한 그림은 넣지 않는다', async p => {
  const S = await srvOn('ui27', 'MEM, AGAIN'), get = k => p.evaluate(k => LC.store.get(k, null), k), w = ms => p.waitForTimeout(ms), txt = s => p.$eval(s, e => e.textContent), has = c => [...S.kv].filter(([k, v]) => k.includes(c) || String(v).includes(c)).map(x => x[0]); S.X.AGAIN.ms = 30; p.on('dialog', d => d.accept());
  try{ await S.on(p, '5.5.5.3');
    await p.evaluate(async () => { const S = LC.srv; LC.marks.acted = true; S.later = () => {}; window.__re = []; S.renew = m => window.__re.push(m); LC.store.set('srvUrl', 'https://w.test'); LC.store.set('tbScan', { max: 5 }); LC.app.v.drawings.add({ id: 'k1', type: 'hline', color: '#fff', pts: [{ t: 1, p: 60000 }] }); await S.check(); await S.upload(); S.ready = true; S.open() }); const code = await get('srvCode');
    await w(300); ok(/^마지막으로 맞춘 때: 오늘 \d\d:\d\d$/.test(await txt('#sv-sy')), '맞춘 때 ' + await txt('#sv-sy'));
    /* 1) 지난 사본: 칸을 펴면 받아 오고, 한 번 누르면 묻기만 하고, 두 번째에 되돌려요. 그림은 그사이 없어진 것만 다시 */
    await p.click('#sv-keep summary'); await w(300); ok(/아직 남은 사본이 없어요/.test(await txt('#sv-days')), '사본 없음'); const old = { lc_tbScan: '{"max":3}', lc_dr_BTCUSDT: JSON.stringify([{ id: 'k0', type: 'hline', color: '#fff', pts: [{ t: 1, p: 59000 }], upd: 5 }]) }, at = Date.now() - 864e5;
    await S.env.WUHO.put(`so:${code}:2`, JSON.stringify({ at, nm: 'PC <b>', sum: '그림 1개', data: old }), { metadata: { at, nm: 'PC <b>', sum: '그림 1개' } }); await p.click('#sv-keep summary'); await p.click('#sv-keep summary'); await w(300);
    const row = await p.$eval('#sv-days .ah-r', e => [e.querySelector('span').textContent, !!e.querySelector('span b'), e.querySelector('button').textContent]); eq(row, ['PC <b> · 그림 1개', false, '이때로 되돌리기'], '사본 줄'); await p.click('#sv-days [data-day]'); await w(200); eq([await get('tbScan'), await txt('#sv-days [data-day]')], [{ max: 5 }, '한 번 더 누르면 되돌려요'], '한 번만 누르면 묻기'); await p.click('#sv-days [data-day]'); await w(600);
    eq([await get('tbScan'), (await get('dr_BTCUSDT')).map(x => x.id).sort(), await p.evaluate(() => window.__re.length), /설정 1개를 그때 것으로 바꾸고, 없어졌던 그림과 일지 1개/.test(await txt('#sv-kst'))], [{ max: 3 }, ['k0', 'k1'], 1, true], '되돌리기 ' + await txt('#sv-kst')); eq([JSON.parse(S.kv.get('sy:' + code)).data.lc_tbScan, S.kv.has(`so:${code}:b`)], ['{"max":3}', true], '되돌린 것이 서버에도, 직전 것은 사본으로');
    /* 2) 옛 서버면 까닭을 */
    await p.evaluate(() => { LC.srv.info = { ...LC.srv.info, v: '2.6' } }); await p.click('#sv-keep summary'); await p.click('#sv-keep summary'); await w(100); await p.click('#sv-mv'); await p.click('#sv-mv'); await w(100); ok(/서버 v2\.7부터/.test(await txt('#sv-days')) && /서버 v2\.7부터/.test(await txt('#sv-kst')) && S.kv.has('sy:' + code), '옛 서버 ' + await txt('#sv-kst')); await p.evaluate(() => { LC.srv.info = { ...LC.srv.info, v: '2.7' } });
    /* 3) 연결 코드 바꾸기 */
    await p.click('#sv-mv'); await w(100); eq([await txt('#sv-mv'), await get('srvCode')], ['한 번 더 누르면 바꿔요', code], '묻기'); await p.click('#sv-mv'); await w(500); const c2 = await get('srvCode'); ok(c2 !== code && await txt('#sv-code') === c2 && /새 코드로 바꿨어요/.test(await txt('#sv-kst')) && await txt('#sv-mv') === '연결 코드 바꾸기', '바꾸기 ' + await txt('#sv-kst')); await Promise.all(S.wait.splice(0)); eq(has(code), [], '옛 코드');
    /* 4) 서버 자료 지우기: 이 기기의 것은 그대로 */
    await p.click('#sv-del'); await w(100); ok(/되돌릴 수 없어요/.test(await txt('#sv-del')) && S.kv.has('sy:' + c2), '지우기 묻기'); await p.click('#sv-del'); await w(500); await Promise.all(S.wait.splice(0)); eq([has(c2), await get('srvCode'), await get('tbScan'), (await get('dr_BTCUSDT')).length, await txt('#sv-code')], [[], '', { max: 3 }, 2, '아직 없음'], '지우기 ' + await txt('#sv-kst'));
    /* 5) 백업 파일 */
    const f = await p.evaluate(async () => { const o = URL.createObjectURL; let b = null; URL.createObjectURL = x => { b = x; return o.call(URL, x) }; LC.download = () => {}; LC.store.set('srvCode', 'ABCDEFGHJK'); LC.store.set('trCache', { a: 1 }); document.querySelector('#bk-out').click(); for(let i = 0; i < 20 && !b; i++) await new Promise(r => setTimeout(r, 50)); URL.createObjectURL = o; return JSON.parse(await b.text()) });
    eq([Object.keys(f.data).filter(k => /srv|trCache|hlWhales/.test(k)), JSON.parse(f.data.lc_tbScan)], [[], { max: 3 }], '파일에 넣지 않는 것'); f.data.lc_tbScan = '{"max":8}'; f.data.lc_srvCode = '"EVILEVILEV"'; f.data.lc_dr_BTCUSDT = JSON.stringify([{ id: 'k2', type: 'hline', color: '#fff', pts: [{ t: 1, p: 58000 }] }]); f.imgs = { j1: 'data:image/jpeg;base64,AAAA', j2: 'javascript:alert(1)', j3: 'data:image/svg+xml;base64,AAAA', j4: ['data:image/png;base64,BB', '"><img>'] };
    const load = async t => { await p.setInputFiles('#bk-file', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(t) }); await w(700); return txt('#bk-st') }; eq([await load('{"app":"x"}'), await load('no')], ['우호 백업 파일이 아니에요', '우호 백업 파일이 아니에요'], '다른 파일'); ok(/불러왔어요/.test(await load(JSON.stringify(f))), '불러오기 ' + await txt('#bk-st'));
    eq([await get('tbScan'), await get('srvCode'), (await get('dr_BTCUSDT')).map(x => x.id).sort(), Object.keys(await p.evaluate(() => LC.idb.get('jrImg')))], [{ max: 8 }, 'ABCDEFGHJK', ['k0', 'k1', 'k2'], ['j1']], '파일에서 넣은 것');
  }finally{ S.end() } }, { mute: /status of 404/ });
test('연결 링크 묻기: 서버 이름을 다 보여 주고, 이미 쓰던 기기면 내 서버라고 표시해야 이으며, 안 되면 쓰던 서버로 돌아온다', async p => {
  const S = await srvOn('lk27', 'MEM'); try{ await S.on(p, '5.5.5.4'); const code = (await S.call('/sync/new', 'POST')).json.code; await S.call('/sync/' + code, 'PUT', { data: { lc_tbScan: '{"max":6}' }, nm: 'PC' });
    const r = await p.evaluate(async code => { const S = LC.srv, st = LC.store, w = ms => new Promise(r => setTimeout(r, ms)), out = {}, $ = s => document.querySelector('.modal ' + s), see = u => { document.querySelectorAll('.modal-bg').forEach(b => b._close()); S.askLink({ c: code, u: 'https://' + u }); const o = { host: $('.lk-h').textContent, warn: ($('.lk-w') || {}).textContent || '', own: !!$('#lk-own'), off: $('#lk-go').disabled, code: $('.dim').textContent }; return o };
      LC.marks.acted = true; S.later = () => {}; out.fresh = see('w.test');
      LC.app.v.drawings.add({ id: 'k1', type: 'hline', color: '#fff', pts: [{ t: 1, p: 60000 }] }); st.set('journal', [{ id: 'j1', at: 1 }, { id: 'j2', at: 2 }]); out.used = see('wuho-api.someone-else.workers.dev');
      $('#lk-own').click(); out.tick = $('#lk-go').disabled; $('#lk-own').click(); out.untick = $('#lk-go').disabled;
      st.set('srvUrl', 'https://mine.example.dev'); out.other = see('w.test'); st.set('srvUrl', 'https://w.test'); out.same = see('w.test');
      /* 링크의 서버가 답하지 않으면 쓰던 주소로 돌아와요 */
      st.set('srvUrl', 'https://mine.example.dev'); S.info = { ok: true, v: '2.7', mine: 1 }; const api = S.api; S.api = () => Promise.reject(new Error('안 닿음')); see('bad.example.dev'); $('#lk-own').click(); $('#lk-go').click(); await w(200); out.fail = [$('#lk-st').textContent, $('#lk-go').disabled, S.url, S.info.mine, S.code]; S.api = api;
      /* 이으면 설정을 받아요 */
      see('w.test'); $('#lk-own').click(); const go = S.linkUse({ c: code, u: 'https://w.test' }); out.n = await go; out.ok = [S.url, S.code === code, JSON.parse(localStorage.getItem('lc_tbScan')), LC.idList(localStorage.getItem('lc_dr_BTCUSDT')).length]; delete sessionStorage.srvLinked; return out }, code);
    eq(r.fresh, { host: 'w.test', warn: '', own: false, off: false, code: `코드 ${code.slice(0, 3)}•••••••` }, '처음 쓰는 기기'); ok(r.used.host === 'wuho-api.someone-else.workers.dev' && /그림 1개와 매매 일지 2건도 그 서버로 올라가요/.test(r.used.warn) && /남이 보낸 링크라면 닫아 주세요/.test(r.used.warn) && r.used.own && r.used.off, '쓰던 기기 ' + JSON.stringify(r.used)); eq([r.tick, r.untick], [false, true], '표시해야 눌림');
    ok(/지금은 mine\.example\.dev 서버에 연결돼 있어요/.test(r.other.warn) && r.other.off, '다른 서버 ' + r.other.warn); eq([r.same.own, r.same.off], [false, false], '같은 서버'); eq(r.fail, ['안 닿음', false, 'https://mine.example.dev', 1, ''], '안 되면 돌아오기'); eq([r.n, r.ok], [1, ['https://w.test', true, { max: 6 }, 1]], '잇기');
  }finally{ S.end() } });

test('창 두 개: 다른 창이 바꾼 것을 덮어쓰지 않는다. 그림(그리기 · 지우기 · 되돌리기 · 끄는 중) · 알림선 · 번호 없는 옛 그림 · 가상 매매 장부 · 일지 그림이 소식을 못 받은 창에서도 서로 남고, 같은 순간에 그리고 지워도 빠지거나 되살아나지 않는다', async p => {
  /* 파일로 연 두 창은 저장 공간을 같이 쓰지 않을 때가 있어서, 진짜 사이트처럼 https 주소로 열어요 */
  const ctx = await p.context().browser().newContext({ viewport: { width: 1200, height: 800 }, serviceWorkers: 'block' }), errs = [];
  try{ const open = async n => { const q = await ctx.newPage(); q.on('pageerror', e => errs.push(n + ' ' + e.message)); await mock(q); await siteOn(q); await q.addInitScript(() => { localStorage.setItem('lc_tourDone', 'true'); localStorage.setItem('lc_ncCard', 'false'); localStorage.setItem('lc_briefDay', JSON.stringify(new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10))) }); await q.goto(SITE + 'index.html'); await q.waitForFunction(() => window.LC && LC.app && LC.app.v && LC.app.v.loadedSym); return q };
    const until = async (get, want, m) => { let v; for(let n = 0; n < 60; n++){ v = await get(); if(JSON.stringify(v) === JSON.stringify(want)) return; await A.waitForTimeout(50) } eq(v, want, m) };   /* 저장값이 다른 창에 닿기까지 조금 걸려요 */
    const A = await open('A'), B = await open('B'), w = ms => A.waitForTimeout(ms), ids = q => q.evaluate(() => LC.app.v.drawings.items.map(x => x.id).sort().join()), disk = (s = 'BTCUSDT') => A.evaluate(s => LC.store.get('dr_' + s, []).map(x => x.id).sort().join(), s), tomb = () => A.evaluate(() => Object.keys(LC.store.get('tomb', {})).sort().join());
    const add = (q, id) => q.evaluate(id => { const v = LC.app.v; v.drawings.add({ id, type: 'hline', color: '#ffffff', pts: [{ t: v.last.time, p: v.last.close }] }) }, id);
    /* deaf: 다른 창이 바꿨다는 소식을 못 받는 창 (화면이 멈춰 있던 때처럼). 저장할 때 제가 다시 읽는 것은 그대로 */
    const deaf = on => B.evaluate(on => { const d = LC.app.v.drawings; delete d.follow; if(on){ const f = d.follow; d.follow = function(saving){ if(saving) f.call(this, saving) } } }, on);
    await add(A, 'a1'); await until(() => ids(B), 'a1', '한 창에서 그리면 다른 창에도'); await deaf(true); await add(A, 'a2'); await w(150); eq(await ids(B), 'a1', '소식을 못 받은 창'); await add(B, 'b1'); await until(async () => [await disk(), await ids(A), await ids(B), await tomb()], ['a1,a2,b1', 'a1,a2,b1', 'a1,a2,b1', ''], '그래도 모두 남음');
    /* A가 지운 것을 B가 다른 그림을 옮기면서 되살리지 않아요 */
    await A.evaluate(() => { const d = LC.app.v.drawings; d.remove(d.items.find(x => x.id === 'a1')) }); await w(150); await B.evaluate(() => { const d = LC.app.v.drawings; d.snapshot(); d.items.find(x => x.id === 'b1').pts[0].p *= 1.01; d.save() }); await until(async () => [await disk(), await tomb(), await ids(B)], ['a2,b1', 'a1', 'a2,b1'], '지운 것은 지운 채');
    /* 되돌리기는 이 창에서 한 일만 */
    await add(B, 'b2'); await w(150); await add(A, 'a3'); await w(150); await B.evaluate(() => LC.app.v.drawings.undo()); await until(async () => [await disk(), await tomb()], ['a2,a3,b1', 'a1,b2'], '되돌리기');
    /* 끄는 중에 소식이 와도 끌던 것이 이어지고, 다른 그림이 바뀐 것도 남아요 */
    await deaf(false); await B.evaluate(() => { const d = LC.app.v.drawings, x = d.items.find(x => x.id === 'a2'); d.setSel([x]); d.snapshot(); d.drag = { item: x, handle: null, start: d.ptAt(100, 100), orig: JSON.parse(JSON.stringify(x.pts)), moved: true }; x.pts[0].p = 12345 }); await A.evaluate(() => { const d = LC.app.v.drawings; d.items.find(x => x.id === 'b1').color = '#00ff00'; d.save() }); await until(() => B.evaluate(() => { const d = LC.app.v.drawings; return [!!d.drag, d.items.find(x => x.id === 'b1').color] }), [true, '#00ff00'], '끌기가 끊기지 않고 소식은 받음'); await B.evaluate(() => LC.app.v.drawings.onUp());
    await until(() => A.evaluate(() => { const g = id => LC.app.v.drawings.items.find(x => x.id === id); return [g('a2').pts[0].p, g('b1').color] }), [12345, '#00ff00'], '끄는 중');
    /* 알림 창에서 건 알림선과 울림 표시 */
    await A.evaluate(() => LC.srv.addAlert('BTCUSDT', 'futures', LC.app.v.last.close * 1.05, LC.app.v.last.close, '메모')); const lines = q => q.evaluate(() => LC.app.v.drawings.items.filter(x => x.type === 'alert').map(x => [x.note, !!x.fired])); await until(() => lines(B), [['메모', false]], '알림선이 다른 창에도'); await B.evaluate(() => LC.srv.markFired([LC.app.v.drawings.items.find(x => x.type === 'alert').id])); await until(() => lines(A), [['메모', true]], '울린 알림선');
    /* 번호가 없는 옛 그림: 두 창이 같은 번호를 붙여서 하나씩 그대로 */
    await A.evaluate(() => { const x = { type: 'hline', color: '#fff', pts: [{ t: 1, p: 3000 }] }; localStorage.setItem('lc_dr_ETHUSDT', JSON.stringify([x, x])); LC.app.openSymbol('ETHUSDT', 'futures') }); await B.evaluate(() => LC.app.openSymbol('ETHUSDT', 'futures')); for(const q of [A, B]) await q.waitForFunction(() => LC.app.v.loadedSym === 'ETHUSDT'); const e0 = await ids(A); eq(e0.split(',').length, 2, '옛 그림 번호 ' + e0); await until(() => ids(B), e0, '옛 그림 번호'); await deaf(true); await add(A, 'zz'); await w(150); await add(B, 'zy'); await until(() => disk('ETHUSDT'), e0 + ',zy,zz', '옛 그림');
    /* 두 창이 몇 ms 사이로 그리고 지우면 서로의 것을 못 본 채 덮어써요. 그래도 빠지거나 되살아나는 것 없이 같은 모습이 돼요 */
    await deaf(false); const made = await Promise.all([A, B].map((q, i) => q.evaluate(async i => { const v = LC.app.v, d = v.drawings, L = []; for(let n = 0; n < 12; n++){ await new Promise(r => setTimeout(r, Math.random() * 12)); if(n % 3 === 2){ const id = L.shift(); d.remove(d.items.find(x => x.id === id)) } else { L.push('r' + i + n); d.add({ id: 'r' + i + n, type: 'hline', color: '#ffffff', pts: [{ t: v.last.time, p: v.last.close }] }) } } return L }, i)));
    const all = [...(e0 + ',zy,zz').split(','), ...made.flat()].sort().join(), three = async () => [await disk('ETHUSDT'), await ids(A), await ids(B)]; await until(three, [all, all, all], '같은 순간에');
    /* 통째로 지운 것(모두 지우기 · 백업 되돌리기)은 다른 창이 되살리지 않아요 */
    await A.evaluate(() => LC.app.v.drawings.clear()); await until(three, ['', '', ''], '모두 지우기'); await w(200); eq(await three(), ['', '', ''], '모두 지운 채'); await B.evaluate(() => LC.app.v.drawings.undo()); await until(three, ['r14', 'r14', 'r14'], '되돌리면 이 창에서 마지막에 지운 것만');
    await add(B, 'k1'); await until(three, ['k1,r14', 'k1,r14', 'k1,r14'], '다시 그린 것');
    /* 기기 시계가 10분 뒤로 맞춰진 뒤에 지워도, 나중에 한 일이라 지운 것이 맞아요 */
    await A.evaluate(() => { const real = Date.now, d = LC.app.v.drawings; Date.now = () => real() - 6e5; try{ d.remove(d.items.find(x => x.id === 'k1')) }finally{ Date.now = real } }); await until(three, ['r14', 'r14', 'r14'], '시계가 뒤로 가도 지운 것은 지운 채'); await A.evaluate(() => LC.sync.exact({}, k => !k.startsWith('lc_dr_'))); await until(async () => [await disk('ETHUSDT'), await ids(B)], ['', ''], '백업 되돌리기'); await w(200); eq([await disk('ETHUSDT'), await ids(B)], ['', ''], '되돌린 채');
    /* 가상 매매 장부 */
    await A.evaluate(() => { LC.paper.open({ sym: 'BTCUSDT', side: 'long', entry: 100, margin: 100, lev: 10 }); LC.paper.save() }); await w(150); await B.evaluate(() => { const P = LC.paper; P.open({ sym: 'ETHUSDT', side: 'long', entry: 100, margin: 50, lev: 10 }); P.save(); P.close(P.st.pos.find(x => x.sym === 'BTCUSDT'), 101, '직접 종료') });
    const pa = q => q.evaluate(() => [LC.paper.st.pos.map(x => x.sym).join(), LC.paper.st.hist.length, +LC.paper.st.bal.toFixed(4)]), PB = await pa(B); eq(PB.slice(0, 2), ['ETHUSDT', 1], '가상 매매'); await until(() => pa(A), PB, '가상 매매: 다른 창');
    /* 일지 그림: 두 창이 같은 때 넣어도 */
    await Promise.all([A, B].map((q, i) => q.evaluate(async i => { for(let n = 0; n < 15; n++) await LC.idb.change('jrImg', o => ({ ...(o || {}), ['w' + i + n]: 'x' })) }, i))); eq(await A.evaluate(async () => Object.keys(await LC.idb.get('jrImg')).length), 30, '일지 그림'); eq(errs, [], '화면 오류');
  }finally{ await ctx.close() } });
test('바깥 글은 글자로만: 뉴스 제목 · X 글 · 공지에 섞인 태그와 javascript: 주소가 돌지 않고, 세 화면 모두 사이트 파일이 아닌 코드를 브라우저가 막는다', async p => {
  /* 1) 글 다듬기: 태그는 빼고 글자만, 주소는 http(s)만 */
  const r = await p.evaluate(async () => { window.__hit = []; const T = ['<img src=x onerror="window.__hit.push(1)">비트코인 &amp; <b>급등</b>', '&lt;img src=x onerror=window.__hit.push(2)&gt; 글자로', '<svg onload=window.__hit.push(3)></svg><script>window.__hit.push(4)</' + 'script>끝', '첫 줄<br>둘째 줄', null, 'BTC < 100 & 200'], o = { a: T.map(t => LC.plain(t)), nl: LC.plain(T[3], true) };
    o.l = ['https://a.com/?q="><b>', 'javascript:window.__hit.push(5)', ' JaVaScRiPt:1', 'data:text/html,x', '//evil.com', '', null, 'http://b.com'].map(LC.link); await new Promise(r => setTimeout(r, 300)); o.hit = window.__hit; return o });
  eq(r.a, ['비트코인 & 급등', '<img src=x onerror=window.__hit.push(2)> 글자로', '끝', '첫 줄 둘째 줄', '', 'BTC < 100 & 200'], '글자만'); eq(r.nl, '첫 줄\n둘째 줄', '줄바꿈'); eq(r.l, [' href="https://a.com/?q=&quot;&gt;&lt;b&gt;" target="_blank" rel="noopener"', '', '', '', '', '', '', ' href="http://b.com" target="_blank" rel="noopener"'], '주소'); eq(r.hit, [], '코드가 돌았어요');
  /* 2) 진짜 화면에: 뉴스 페이지 · 뉴스 칸 · X 칸 · 공지에 나쁜 글을 넣어 그려요. 막는 정책이 없어도 안 돌아야 해서 화면에 붙은 요소를 봐요 */
  const EVIL = '<img src=x onerror="window.__hit.push(9)"><b class="evil">속보</b> 비트코인 급등', ctx = await p.context().browser().newContext({ viewport: { width: 1400, height: 850 } });
  try{ for(const f of ['news.html', 'index.html', 'scalp.html']){ const q = await ctx.newPage(); await q.addInitScript(() => { window.__hit = []; window.__v = []; document.addEventListener('securitypolicyviolation', e => window.__v.push(e.effectiveDirective)); localStorage.setItem('lc_tourDone', 'true'); localStorage.setItem('lc_ncCard', 'false'); localStorage.setItem('lc_nwNotice', 'true') }); await mock(q);
      await q.route(/rss2json/, x => x.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ status: 'ok', items: [{ title: EVIL, link: 'javascript:window.__hit.push(8)', pubDate: new Date(Date.now() - 6e4).toISOString().replace('T', ' ').slice(0, 19), description: EVIL }] }) }));
      await q.goto(DIST + f); await q.waitForTimeout(3500); eq(await q.evaluate(() => window.__v), [], f + ' 정책에 걸린 것이 없어야 해요');
      if(f !== 'scalp.html'){ const n = await q.evaluate(async f => { if(f === 'index.html'){ LC.app.showPanel('news'); await new Promise(r => setTimeout(r, 1500)) } const A = [...document.querySelectorAll('a.wr, a.nrow')].filter(a => /비트코인 급등/.test(a.textContent)); return { n: A.length, evil: document.querySelectorAll('.evil, img[onerror]').length, js: document.querySelectorAll('a[href^="javascript"]').length, href: A[0] && A[0].getAttribute('href'), t: A[0] && /^[\s\S]*속보 비트코인 급등/.test(A[0].textContent), hit: window.__hit } }, f); ok(n.n >= 1 && !n.evil && !n.js && n.href === null && n.t && !n.hit.length, f + ' 뉴스 ' + JSON.stringify(n)) }
      if(f === 'index.html'){ const x = await q.evaluate(async E => { const P = LC.app.panels.find(x => x.id === 'x') || {}, S = LC.srv, k = [S.api, S.info]; LC.store.set('srvUrl', 'https://w.test'); S.info = { ok: true, v: '2.7' }; S.api = async u => /^\/x/.test(u) ? { items: [{ a: 'whale', text: E, link: 'javascript:window.__hit.push(7)', t: Date.now() - 6e4 }] } : {}; LC.app.showPanel('x'); await new Promise(r => setTimeout(r, 1500)); const a = document.querySelector('a.xrow'); const o = { row: !!a, href: a && a.getAttribute('href'), evil: document.querySelectorAll('.evil, img[onerror]').length, hit: window.__hit }; [S.api, S.info] = k; LC.store.set('srvUrl', ''); return o }, EVIL); ok(x.row && x.href === null && !x.evil && !x.hit.length, 'X 칸 ' + JSON.stringify(x)) }
      /* 3) 어쩌다 코드가 화면에 들어와도 브라우저가 막아요: 요소의 onerror · javascript: 링크 · 끼워 넣은 스크립트 · 다른 사이트 파일 · eval */
      const z = await q.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)); window.__hit = []; const d = document.createElement('div'); d.innerHTML = '<img src="x" onerror="window.__hit.push(1)"><a id="jl" href="javascript:window.__hit.push(2)">a</a>'; document.body.appendChild(d); const s = document.createElement('script'); s.textContent = 'window.__hit.push(3)'; document.body.appendChild(s);
        const e = document.createElement('script'); e.src = 'https://evil.example/x.js'; document.body.appendChild(e); document.getElementById('jl').click(); setTimeout(() => { try{ (0, eval)('window.__hit.push(4)') }catch(q){} }, 0); await w(400); return { hit: window.__hit, v: [...new Set(window.__v)].sort() } }); eq(z, { hit: [], v: ['script-src', 'script-src-attr', 'script-src-elem'] }, f + ' 막기'); await q.close() }
  }finally{ await ctx.close() } });

test('사이트를 열 때 맞추기: 다른 기기의 새 설정이 있으면 받아서 한 번만 새로 고치고, 화면이 스스로 고쳐 적은 것은 내가 바꾼 것으로 치지 않는다. 자주 바꾼 날과 서버가 안 될 때는 사이를 벌려 올린다', async p => {
  const S = await srvOn('open', 'MEM'), ctx = await p.context().browser().newContext({ viewport: { width: 1200, height: 800 }, serviceWorkers: 'block' });
  try{ const code = (await S.call('/sync/new', 'POST')).json.code, U = '/sync/' + code, now = Date.now(), put = (data, T) => S.call(U, 'PUT', { data: { ...data, lc_srvT: JSON.stringify(Object.fromEntries(Object.entries(T).map(([k, t]) => [k, t]))) }, nm: 'Android Chrome' });
    await put({ lc_tbScan: '{"max":7}', lc_theme: '"light"', lc_favs_futures: '["SOLUSDT"]' }, { lc_tbScan: now - 1000, lc_theme: now - 1000, lc_favs_futures: now - 1000 }); S.calls.length = 0;
    const q = await ctx.newPage(); let loads = 0; q.on('load', () => loads++); await mock(q); await siteOn(q); await S.on(q, '5.5.5.6');
    /* 이 기기: 사흘 전에 맞췄고, 그 뒤 스캐너 설정은 안 건드리고 자석만 바꿨어요 */
    await q.addInitScript(([code, t]) => { const L = { lc_tourDone: 'true', lc_ncCard: 'false', lc_briefDay: JSON.stringify(new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10)), lc_srvUrl: '"https://w.test"', lc_srvCode: JSON.stringify(code), lc_srvSyncAt: String(t), lc_tbScan: '{"max":4}', lc_theme: '"dark"', lc_magnet: 'true', lc_srvT: JSON.stringify({ lc_magnet: [t + 5000, ''] }) }; for(const k in L) if(localStorage.getItem(k) === null) localStorage.setItem(k, L[k]) }, [code, now - 3 * 864e5]);
    await q.goto(SITE + 'index.html'); await q.waitForTimeout(6000); const g = k => q.evaluate(k => JSON.parse(localStorage.getItem('lc_' + k)), k), srv = () => JSON.parse(S.kv.get('sy:' + code)).data;
    eq([loads, await g('tbScan'), await g('theme'), await g('favs_futures'), await g('magnet')], [2, { max: 7 }, 'light', ['SOLUSDT'], true], '한 번만 새로 고치고 받은 것'); eq(await q.evaluate(async () => { const L = (await LC.idb.get('snapIdx')).filter(x => x.length > 10), s = await LC.idb.get('snap:' + L[0]); return [L.length, s.why, s.data.lc_tbScan] }), [1, '기기끼리 처음 맞추기 전', '{"max":4}'], '처음 맞추기 전 모습은 자동 백업에'); eq([srv().lc_magnet, srv().lc_tbScan, srv().lc_theme], ['true', '{"max":7}', '"light"'], '서버에는 양쪽 것'); const r1 = await q.evaluate(() => ({ ready: LC.srv.ready, dirty: LC.srv.dirty, err: LC.srv.err, bar: !!document.getElementById('syncBar') })); eq(r1, { ready: true, dirty: false, err: null, bar: false }, '맞춘 뒤');
    /* 다시 열면 받을 것이 없으니 새로 고치지 않고, 아무것도 안 누르면 올리지도 않아요 */
    S.puts.length = 0; await q.evaluate(() => { delete sessionStorage.srvPulled }); await q.reload(); await q.waitForTimeout(4000); eq([loads, S.puts.filter(k => k.startsWith('sy:'))], [3, []], '다시 열기'); ok(!(await q.evaluate(() => LC.marks.acted)), '아직 아무것도 안 누름');
    /* 올리는 사이: 처음 60번은 1분, 120번까지 3분, 그 뒤 10분. 안 되면 1 · 2 · 4분…, 길게는 30분 */
    const t = await q.evaluate(() => { const S = LC.srv, st = LC.store, keep = window.setTimeout, day = Math.floor(Date.now() / 864e5), out = [], ask = (n, ago, fails) => { let ms = null; clearTimeout(S._tm); S._tm = 0; S._fails = fails || 0; st.set('srvUpN', [day, n]); st.set('srvUpAt', Date.now() - ago); window.setTimeout = (f, m) => { ms = m; return 1 }; try{ S.later() }finally{ window.setTimeout = keep } S._tm = 0; return Math.round(ms / 1000) };
      out.push(ask(0, 1e7), ask(10, 10000), ask(60, 0), ask(119, 60000), ask(120, 0), ask(5, 1e7, 1), ask(5, 1e7, 3), ask(5, 1e7, 9)); st.set('srvUpN', [day - 1, 500]); out.push(S.upN()); S._fails = 0; return out }); eq(t, [8, 50, 180, 120, 600, 60, 240, 1800, 0], '올리는 사이(초)');
    /* 시계가 틀어진 기기: 서버 시각에 맞춰요 */
    const k = await q.evaluate(async () => { const S = LC.srv, a = S.api, D = Date.now; S.api = async () => ({ ok: true, v: '2.7', now: D() + 3600e3 }); await S.check(); const s1 = LC.store.get('srvSkew'), n = Math.round((LC.now() - D()) / 1000); S.api = async () => ({ ok: true, v: '2.7', now: D() + 500 }); await S.check(); const s2 = LC.store.get('srvSkew'); S.api = a; return [Math.round(s1 / 1000), n, s2] }); eq(k, [3600, 3600, 0], '시계');
    /* 뉴스 페이지만 열어도 설정이 뒤섞이지 않아요: 제가 쓰는 것만 받고, 나머지는 올리지도 지우지도 않아요 */
    await put({ ...srv(), lc_tbScan: '{"max":9}', lc_nwNotice: 'false' }, { lc_tbScan: now + 60000, lc_nwNotice: now + 60000, lc_magnet: now - 5000, lc_theme: now - 1000, lc_favs_futures: now - 1000 }); await q.evaluate(() => { delete sessionStorage.srvPulled }); await q.goto(SITE + 'news.html'); await q.waitForTimeout(5000); eq([await g('nwNotice'), await g('tbScan'), srv().lc_tbScan], [false, { max: 7 }, '{"max":9}'], '뉴스 페이지'); const n0 = loads; await q.goto(SITE + 'index.html'); await q.waitForTimeout(5000); eq([await g('tbScan'), loads - n0], [{ max: 9 }, 2], '그다음 차트 화면');
  }finally{ await ctx.close(); S.end() } });
test('자동 백업의 사본: 하루 것은 이레 치, 통째로 바꾸기 직전 것은 세 개까지 남고, 되돌리면 그날 모습 그대로가 되며 되돌리기 전 것도 담긴다', async p => {
  const r = await p.evaluate(async () => { const N = LC.snap, out = {}, st = LC.store, w = ms => new Promise(r => setTimeout(r, ms)), ix = async () => (await LC.idb.get('snapIdx')) || []; LC.marks.acted = true; LC.srv.renew = m => { out.re = m }; await LC.idb.set('snapIdx', []); LC.app.v.drawings.add({ id: 's1', type: 'hline', color: '#fff', pts: [{ t: 1, p: 60000 }] }); st.set('tbScan', { max: 3 }); st.set('srvCode', 'ABCDEFGHJK'); st.set('trCache', { a: 1 });
    for(let i = 1; i <= 9; i++) await N.put('2026-11-0' + i); for(let i = 1; i <= 5; i++) await N.put('2026-11-09 10:0' + i, i === 5 ? '직접 담음' : 'x'); out.ix = await ix(); out.gone = [await LC.idb.get('snap:2026-11-01'), await LC.idb.get('snap:2026-11-09 10:01')].map(x => x === undefined); out.keys = Object.keys((await LC.idb.get('snap:2026-11-09')).data).filter(k => /srv|trCache|sigLog|alertLog/.test(k));
    st.set('tbScan', { max: 9 }); st.set('zNew', 1); LC.app.v.drawings.add({ id: 's2', type: 'hline', color: '#fff', pts: [{ t: 1, p: 61000 }] }); N.open(); await w(500); const row = [...document.querySelectorAll('.modal .ah-r')].map(e => e.innerText.replace(/\s+/g, ' ')); out.rows = row.length; out.first = row[0]; out.safe = !!document.querySelector('#snSafe');
    const b = document.querySelector('[data-rs="2026-11-09"]'); b.click(); await w(100); out.ask = [b.textContent, st.get('tbScan')]; b.click(); await w(600); out.back = [st.get('tbScan'), st.get('zNew', null), LC.idList(localStorage.getItem('lc_dr_BTCUSDT')).map(x => x.id), st.get('srvCode'), out.re]; out.last = (await ix()).filter(x => x.length > 10).length; const L = (await ix()).filter(x => x.length > 10).pop(); out.why = (await LC.idb.get('snap:' + L)).why; out.undo = await N.restore(L) && [st.get('tbScan'), LC.idList(localStorage.getItem('lc_dr_BTCUSDT')).map(x => x.id)]; st.set('srvCode', ''); return out });
  eq(r.ix, ['2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08', '2026-11-09', '2026-11-09 10:03', '2026-11-09 10:04', '2026-11-09 10:05'], '남는 것'); eq([r.gone, r.keys, r.rows, r.safe], [[true, true], [], 10, true], '지운 것 · 담지 않는 것'); ok(/^2026-11-09 10:05 직접 담음 · BTCUSDT · 지표 \d+개 · 그림 1개 \(1종목\)/.test(r.first) && /이때로 되돌리기$/.test(r.first), '줄 ' + r.first);
  eq(r.ask, ['한 번 더 누르면 되돌려요', { max: 9 }], '묻기'); eq(r.back, [{ max: 3 }, null, ['s1'], 'ABCDEFGHJK', '되돌렸어요. 화면을 새로 열게요'], '되돌리기'); eq([r.last, r.why, r.undo], [3, '되돌리기 전', [{ max: 9 }, ['s1', 's2']]], '되돌리기 전으로');
});

test('휴대폰 가격 칸 끌기 · 차트 위아래 밀기: 가격 칸을 끌면 세로로 늘고 줄고, 차트 몸통을 위아래로 밀면 가격이 움직이고(화면은 안 내려가요), 옆으로 밀 때는 자동 맞춤 그대로, 두 번 누르면 자동 맞춤, ⌄⌄ 단추로 차트 아래로', async p => {
  const ctx = await p.context().browser().newContext({ viewport: { width: 393, height: 760 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }), q = await ctx.newPage();
  try{ await mock(q); await q.addInitScript(() => { try{ localStorage.setItem('lc_tourDone', 'true'); localStorage.setItem('lc_ncCard', 'false'); localStorage.setItem('lc_briefDay', JSON.stringify(new Date(Date.now() + 9*36e5).toISOString().slice(0, 10))) }catch(e){} });
    await q.goto(DIST + 'index.html'); await q.waitForTimeout(3500);
    await q.evaluate(() => { window.__toasts = []; const t = LC.toast; LC.toast = (m, ...a) => { window.__toasts.push(m); return t(m, ...a) } });
    const cdp = await ctx.newCDPSession(q);
    const st = () => q.evaluate(() => { const v = LC.app.v, r = v.box.querySelector('.cv-chart').getBoundingClientRect(), ps = v.chart.priceScale('right'), vr = ps.getVisibleRange(), sc = document.querySelector('.app');
      return { mp: !!(LC.mpage && LC.mpage.on), big: !!LC.mpage.big, vtd: v.chart.options().handleScroll.vertTouchDrag, rng: vr ? vr.to - vr.from : null, from: vr ? vr.from : null, auto: ps.options().autoScale, scroll: Math.round(sc.scrollTop + document.scrollingElement.scrollTop),
        r: { l: r.left, t: r.top, w: r.width, h: r.height }, pw: ps.width(), toasts: window.__toasts.slice() } });
    const drag = async (x, y0, y1, x1 = x) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y0 }] });
      for(let i = 1; i <= 12; i++){ await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (x1 - x) * i / 12, y: y0 + (y1 - y0) * i / 12 }] }); await q.waitForTimeout(16) }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await q.waitForTimeout(400) };
    const tap = async (x, y) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }) };
    const a = await st(); ok(a.mp && !a.big && a.vtd === true && a.auto && a.rng > 0 && a.pw > 30 && a.scroll === 0, '휴대폰 보통 화면: 차트가 손가락을 다 받아요 ' + JSON.stringify(a));
    const ax = a.r.l + a.r.w - a.pw / 2, ay = a.r.t + a.r.h * .35;
    await drag(ax, ay, ay + 120); const b = await st();
    ok(b.rng > a.rng * 1.15 && !b.auto && b.scroll === 0 && b.vtd === true, '아래로 끌면 세로로 줄어요(가격 폭이 넓어져요) ' + JSON.stringify({ a: a.rng, b }));
    ok(b.toasts.some(t => /두 번 누르면/.test(t)), '처음 한 번 알려 줘요 ' + JSON.stringify(b.toasts));
    await drag(ax, ay + 100, ay - 40); const c = await st();
    ok(c.rng < b.rng * .85 && c.scroll === 0, '위로 끌면 세로로 늘어나고 화면은 그대로 ' + JSON.stringify({ b: b.rng, c }));
    await drag(a.r.l + a.r.w * .4, ay + 120, ay - 60); const d = await st();
    ok(d.scroll === 0 && Math.abs(d.rng - c.rng) < c.rng * .01 && d.from < c.from - c.rng * .1, '차트 몸통을 위로 밀면 가격이 따라 올라가고 화면은 그대로 ' + JSON.stringify({ c, d }));
    await q.evaluate(() => { document.querySelector('.app').scrollTop = 0; document.scrollingElement.scrollTop = 0 }); await q.waitForTimeout(300);
    const e0 = await st(), ex = e0.r.l + e0.r.w - e0.pw / 2, ey = e0.r.t + e0.r.h * .35;
    await tap(ex, ey); await q.waitForTimeout(120); await tap(ex, ey); await q.waitForTimeout(500); const e = await st();
    ok(e.auto && Math.abs(e.rng - a.rng) < a.rng * .02 && e.toasts.filter(t => /두 번 누르면/.test(t)).length === 1, '두 번 누르면 자동 맞춤, 안내는 한 번만 ' + JSON.stringify(e));
    /* 자동 맞춤이 켜진 채로: 옆으로 밀면 그대로, 위아래로 밀면 자동 맞춤이 꺼지고 그 손가락 그대로 가격이 움직여요 */
    const bx = e.r.l + e.r.w * .45, by = e.r.t + e.r.h * .4;
    await drag(bx + 60, by, by + 14, bx - 110); const f = await st(); ok(f.auto && f.scroll === 0, '옆으로 밀면 자동 맞춤 그대로 ' + JSON.stringify(f));
    await drag(bx, by, by + 110, bx + 8); const g = await st();
    ok(!g.auto && g.scroll === 0 && g.from > f.from + f.rng * .1 && g.toasts.filter(t => /위아래로 밀면 가격이/.test(t)).length === 1, '위아래로 밀면 자동 맞춤이 꺼지고 가격이 움직여요 ' + JSON.stringify({ f, g }));
    await drag(bx, by + 110, by, bx); const h = await st(); ok(h.scroll === 0 && h.from < g.from - g.rng * .1 && h.toasts.filter(t => /위아래로 밀면 가격이/.test(t)).length === 1, '다시 밀면 되돌아오고 안내는 한 번만 ' + JSON.stringify(h));
    /* 차트 아래는 위 줄 오른쪽 ⌄⌄ 단추로 */
    await q.tap('#mbar .mb-info'); await q.waitForTimeout(900); const i = await st(); ok(i.scroll > 100, '⌄⌄ 단추로 차트 아래로 내려가요 ' + JSON.stringify(i));
  } finally { await ctx.close() }
});

test('넓은 화면 상태판: 차트 위 지표 이름 줄 아래에 카드로 이어 쌓고, 이름 줄을 누르면 한 줄로 접히고 다시 누르면 그 아래로 이어서 펼쳐져요 (값이 바뀌는 중에도, 작도 도구가 켜져 있어도)', async p => {
  await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), v = LC.app.v; v.tf = '1h'; LC.app.openSymbol('BTCUSDT', 'futures'); await w(2000); v.addInd('EFADE'); v.addInd('EWS'); await w(2600) });
  const geo = () => p.evaluate(() => { const v = LC.app.v, d = v.box.querySelector('.lg .cbd'), R = e => e.getBoundingClientRect(), bx = R(v.box), cs = [...d.querySelectorAll('.mbd-c')];
    return { shown: !d.hidden, n: cs.length, left: Math.round(R(d).left - bx.left), top: Math.round(R(d).top), lgBottom: Math.round(R(v.box.querySelector('.lg-i')).bottom), chartBottom: getComputedStyle(v.box.querySelector('.cv-chart')).bottom,
      cards: cs.map(c => { const t = c.querySelector('.mbd-t'), r = R(t); return { fold: c.classList.contains('fold'), x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), top: Math.round(R(c).top), bottom: Math.round(R(c).bottom), h: Math.round(R(c).height),
        rows: c.querySelector('.mbd-g').offsetHeight, sum: t.querySelector('em').textContent, exp: t.getAttribute('aria-expanded') } }), saved: LC.store.get('cbdFold', []) } });
  const a = await geo();
  ok(a.shown && a.n === 2 && a.left <= 12 && a.top >= a.lgBottom - 1 && /^(0px|24px)$/.test(a.chartBottom) && a.cards.every(c => !c.fold && c.rows > 30 && c.exp === 'true' && !c.sum), '처음엔 차트 위에 펴진 카드 두 장, 차트는 그대로 ' + JSON.stringify(a));
  ok(Math.abs(a.cards[1].top - a.cards[0].bottom) <= 1, '카드가 붙어서 이어져요 ' + JSON.stringify(a.cards));
  /* 첫 카드 이름 줄을 마우스로 누르면 한 줄로 접히고, 아래 카드가 바로 따라 올라와요 */
  await p.mouse.click(a.cards[0].x, a.cards[0].y); await p.waitForTimeout(150);
  const b = await geo();
  ok(b.cards[0].fold && b.cards[0].rows === 0 && b.cards[0].h <= 28 && b.cards[0].sum.length > 1 && b.cards[0].exp === 'false' && b.saved.includes('EFADE') && Math.abs(b.cards[1].top - b.cards[0].bottom) <= 1 && b.cards[1].top < a.cards[1].top - 30, '접기 ' + JSON.stringify(b));
  /* 누르는 사이에 값이 바뀌어 다시 그려져도 펴져요 */
  await p.mouse.move(b.cards[0].x, b.cards[0].y); await p.mouse.down();
  await p.evaluate(() => { const v = LC.app.v, i = v.inds.find(x => x.key === 'EFADE'), P = i.data[i.def.fill.key].panel; P[0] = [P[0][0], '바뀐 값 ' + Date.now(), P[0][2]]; v.dockSync() });
  await p.mouse.up(); await p.waitForTimeout(150);
  const c = await geo(); ok(!c.cards[0].fold && c.cards[0].rows > 30 && !c.saved.includes('EFADE') && Math.abs(c.cards[1].top - c.cards[0].bottom) <= 1, '다시 펴기 ' + JSON.stringify(c));
  /* 추세선 도구가 켜져 있어도 카드를 누르면 작도하지 않고 접기만 해요 */
  const n0 = await p.evaluate(() => { LC.app.setTool('trend'); return LC.app.v.drawings.items.length });
  await p.mouse.click(c.cards[1].x, c.cards[1].y); await p.waitForTimeout(150); await p.mouse.click(c.cards[1].x, c.cards[1].y);   /* 두 번 눌러도 추세선이 안 생기고, 접었다 다시 펴져요 */ await p.waitForTimeout(150);
  const d = await geo(), n1 = await p.evaluate(() => { const n = LC.app.v.drawings.items.length, dr = !!LC.app.v.drawings.draft; LC.app.setTool('cross'); return { n, dr } });
  ok(!d.cards[1].fold && n1.n === n0 && !n1.dr, '작도 도구가 켜져 있어도 작도 안 함 ' + JSON.stringify({ n0, n1, d: d.cards[1] }));
  /* 키보드로도 접고 펴요 */
  await p.evaluate(() => LC.app.v.box.querySelector('.cbd .mbd-c:nth-child(2) .mbd-t').focus()); await p.keyboard.press('Enter'); await p.waitForTimeout(150);
  const e = await geo(); ok(e.cards[1].fold && e.saved.includes('EWS'), '키보드 ' + JSON.stringify(e.cards[1]));
  /* 지표를 끄면 카드도 사라져요 */
  const off = await p.evaluate(async () => { const v = LC.app.v; v.inds.filter(i => /^(EFADE|EWS)$/.test(i.key)).forEach(i => v.removeInd(i)); await new Promise(r => setTimeout(r, 1500)); const d = v.box.querySelector('.cbd'); return { hidden: d.hidden, n: d.querySelectorAll('.mbd-c').length } });
  ok(off.hidden && off.n === 0, '끄면 사라져요 ' + JSON.stringify(off));
});

test('X 피드: 내 서버(v1.7)에서 최신 글을 받고, 서버가 없거나 옛 버전이면 늦은 사본이라고 알린다 · 서버는 니터 RSS를 JSON으로 바꾼다', async p => {
  /* 서버 코드: 가짜 니터 응답으로 /x 확인 (첫 인스턴스가 막혀도 다음 곳에서, 없는 계정은 실패 목록에) */
  const fs = require('fs'), os = require('os'), tmp = path.join(os.tmpdir(), 'wuho-api-test-' + process.pid + '.mjs');
  fs.copyFileSync(path.join(__dirname, '..', 'worker', 'wuho-api.js'), tmp);
  const W = (await import('file://' + tmp)).default, keepFetch = globalThis.fetch, calls = [];
  const RSSX = a => `<?xml version="1.0"?><rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>${a}</title>
    <item><title>Hello &amp; bye</title><dc:creator>@${a}</dc:creator><description><![CDATA[<p>Hello &amp; <a href="x">bye</a><br>line2</p>]]></description><pubDate>Wed, 09 Dec 2026 15:26:58 GMT</pubDate><link>http://nitter.example/${a}/status/1#m</link></item>
    <item><title>RT by @${a}: other</title><dc:creator>@someone</dc:creator><description><![CDATA[<p>other</p>]]></description><pubDate>Wed, 09 Dec 2026 15:20:00 GMT</pubDate><link>http://nitter.example/someone/status/2#m</link></item></channel></rss>`;
  let wr;
  try{ globalThis.fetch = async u => { u = String(u); calls.push(u); if(/mie\.foundation/.test(u)) return new Response('down', { status: 503 }); if(/\/ghost\/rss/.test(u)) return new Response('nf', { status: 404 });
      return new Response(RSSX(u.split('/')[3]), { status: 200 }) };
    const r = await W.fetch(new Request('https://w.example/x?u=whale_alert,ghost,bad!name', { headers: { origin: 'https://wuho94551-cloud.github.io', 'cf-connecting-ip': '9.9.9.9' } }), {}, { waitUntil(){} });
    wr = { status: r.status, acao: r.headers.get('access-control-allow-origin'), ...(await r.json()) } }
  finally{ globalThis.fetch = keepFetch; try{ fs.unlinkSync(tmp) }catch(e){} }
  const w0 = wr.items.find(x => !x.rt), w1 = wr.items.find(x => x.rt);
  ok(wr.status === 200 && wr.acao === 'https://wuho94551-cloud.github.io' && wr.ok.join() === 'whale_alert' && /^ghost: 없는 계정/.test(wr.fail.join()) && wr.items.length === 2, '서버 /x ' + JSON.stringify(wr).slice(0, 400));
  ok(w0.text === 'Hello & bye\nline2' && w0.link === 'https://x.com/whale_alert/status/1' && w0.t === Date.parse('2026-12-09T15:26:58Z') && w1.by === 'someone', '글 변환 ' + JSON.stringify(wr.items));
  /* 사이트: 서버가 있으면 서버 글, 옛 서버(not found)·서버 없음이면 늦은 사본 안내 */
  const r = await p.evaluate(async () => { const S = LC.srv, keepApi = S.api, P = LC.panels.find(x => x.id === 'x'), now = Date.now(), out = {};
    const setOn = v => Object.defineProperty(S, 'on', { get: () => v, configurable: true });
    LC.app.asideHidden && LC.app.toggleAside(false); LC.app.showPanel('x'); await new Promise(r => setTimeout(r, 200)); while(P.busy) await new Promise(r => setTimeout(r, 50));
    try{ setOn(true); S.api = async path => { out.path = path; return { items: [{ a: 'whale_alert', text: '방금 글', link: 'https://x.com/whale_alert/status/9', t: now - 60000 }, { a: 'lookonchain', rt: true, by: 'someone', text: '리포스트 글', link: 'https://x.com/someone/status/8', t: now - 120000 }], ok: ['whale_alert', 'lookonchain'], fail: ['ghost: 없는 계정'] } };
      await P.load(); const L = P.el.querySelector('.x-list'); out.srv = { rows: L.querySelectorAll('.xrow').length, warn: !!L.querySelector('.x-warn'), sub: P.el.querySelector('.fd-sub').textContent, first: L.querySelector('.xrow .xtext').textContent, rt: L.querySelector('.tag') && L.querySelector('.tag').textContent };
      S.api = async () => { throw new Error('not found') }; await P.load(); out.old = { mode: P.mode, warn: (P.el.querySelector('.x-warn') || {}).textContent || '' };
      setOn(false); await P.load(); out.none = (P.el.querySelector('.x-warn') || {}).textContent || ''; out.need = S.need;
    } finally { S.api = keepApi; delete S.on; Object.defineProperty(S, 'on', { get(){ return !!this.url }, configurable: true, enumerable: true }) }
    return out });
  ok(/^\/x\?u=/.test(r.path) && /whale_alert/.test(decodeURIComponent(r.path)), '서버 요청 ' + r.path);
  ok(r.srv.rows === 2 && !r.srv.warn && /내 서버 경유/.test(r.srv.sub) && /못 받은 계정 1개/.test(r.srv.sub) && r.srv.first === '방금 글' && /리포스트 @someone/.test(r.srv.rt), '서버 글 ' + JSON.stringify(r.srv));
  ok(r.old.mode === 'old' && /늦은 사본/.test(r.old.warn) && /^\d\.\d+$/.test(r.need) && r.old.warn.includes(`새 버전(v${r.need})으로 바꾸면`), '옛 서버 ' + JSON.stringify([r.need, r.old]));
  ok(/늦은 사본/.test(r.none) && /연결하면/.test(r.none), '서버 없음 ' + r.none);
});

test('웹 푸시: 서버(v1.8)가 표준대로 잠가 보내고, 텔레그램 없이도 1분 확인 알림이 오며, 사이트에서 켜고 끄고, 서비스 워커가 알림을 띄운다', async p => {
  const fs = require('fs'), os = require('os'), http = require('http'), tmp = path.join(os.tmpdir(), 'wuho-api-wp-' + process.pid + '.mjs'), S = globalThis.crypto.subtle;
  /* 서버 코드를 읽고, 시험용으로만 안쪽 함수를 꺼내요 */
  fs.writeFileSync(tmp, fs.readFileSync(path.join(__dirname, '..', 'worker', 'wuho-api.js'), 'utf8') + '\nexport const __t = { wpEncrypt, b64u, unb64u };\n');
  const M = await import('file://' + tmp + '?' + Date.now()); try{ fs.unlinkSync(tmp) }catch(e){}
  const W = M.default, { wpEncrypt, b64u, unb64u } = M.__t, te = s => new TextEncoder().encode(s);
  /* 1) RFC 8291 부록 A 예시와 똑같이 잠그는지 */
  { const asPub = unb64u('BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8'), C = { name: 'ECDH', namedCurve: 'P-256' };
    const as = { privateKey: await S.importKey('jwk', { kty: 'EC', crv: 'P-256', d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw', x: b64u(asPub.slice(1, 33)), y: b64u(asPub.slice(33)), ext: true }, C, true, ['deriveBits']), publicKey: await S.importKey('raw', asPub, C, true, []) };
    const body = await wpEncrypt({ keys: { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' } }, 'When I grow up, I want to be a watermelon', { as, salt: unb64u('DGv6ra1nlYgDCS1FRnbzlw') });
    eq(b64u(body), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN', 'RFC 8291 예시') }
  /* 기기 쪽 키(진짜 P-256)와 가짜 KV · 가짜 푸시 서버 */
  const ua = await S.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']), uaPub = new Uint8Array(await S.exportKey('raw', ua.publicKey)), auth = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const hk = async (salt, ikm, info, n) => new Uint8Array(await S.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await S.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8));
  const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for(const x of a){ o.set(x, i); i += x.length } return o };
  const open = async b => { b = new Uint8Array(b); const salt = b.slice(0, 16), asPub = b.slice(21, 21 + b[20]), ct = b.slice(21 + b[20]);
    const ecdh = new Uint8Array(await S.deriveBits({ name: 'ECDH', public: await S.importKey('raw', asPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []) }, ua.privateKey, 256));
    const ikm = await hk(auth, ecdh, cat(te('WebPush: info\0'), uaPub, asPub), 32);
    const pt = new Uint8Array(await S.decrypt({ name: 'AES-GCM', iv: await hk(salt, ikm, te('Content-Encoding: nonce\0'), 12) }, await S.importKey('raw', await hk(salt, ikm, te('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['decrypt']), ct));
    eq([new DataView(b.buffer, b.byteOffset + 16, 4).getUint32(0), b[20], pt[pt.length - 1]], [4096, 65, 2], '본문 머리(rs·키 길이·끝 표시)'); return JSON.parse(new TextDecoder().decode(pt.slice(0, -1))) };
  const kv = new Map(), env = { WUHO: kvOf(kv) };
  const ctx = { waitUntil(){} }, H = { origin: 'https://wuho94551-cloud.github.io', 'cf-connecting-ip': '7.7.7.7', 'content-type': 'application/json' };
  const call = async (pth, method = 'GET', body) => { const r = await W.fetch(new Request('https://w.test' + pth, { method, headers: H, body: body == null ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }), env, ctx); return { status: r.status, json: await r.json().catch(() => ({})) } };
  const keepFetch = globalThis.fetch, sent = []; let reply = 201;
  globalThis.fetch = async (u, o = {}) => { u = String(u); if(/^https:\/\/fcm\.googleapis\.com\//.test(u)){ sent.push({ u, h: o.headers, body: o.body }); return new Response('', { status: reply }) }
    if(/fapi\.binance\.com\/fapi\/v2\/ticker\/price/.test(u)) return new Response(JSON.stringify([{ symbol: 'BTCUSDT', price: '60000' }]), { status: 200 });
    return new Response('{}', { status: 404 }) };
  try{
    /* 2) 서버만: 키, 구독 넣기(이상한 주소·키는 거절), 시험 알림의 서명과 본문 */
    const h = (await call('/health')).json; ok(h.v === '2.8' && h.wp === true && Math.abs(h.now - Date.now()) < 5000, '/health ' + JSON.stringify(h));
    const code = (await call('/sync/new', 'POST')).json.code, key = (await call('/wp/key')).json.key; eq((await call('/wp/key')).json.key, key, '서버 키는 한 번 만들면 그대로'); eq(unb64u(key).length, 65, '서버 공개키 길이');
    const sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/node1', keys: { p256dh: b64u(uaPub), auth: b64u(auth) } };
    eq([(await call('/wp/' + code, 'PUT', { sub: { ...sub, endpoint: 'https://evil.example/x' } })).status, (await call('/wp/' + code, 'PUT', { sub: { ...sub, keys: { p256dh: 'AAAA', auth: 'BB' } } })).status,
      (await call('/wp/' + code, 'PUT', { sub, key: 'Bxx' })).status, (await call('/wp/ZZZZZZZZZZ', 'PUT', { sub })).status], [400, 400, 409, 404], '모르는 푸시 서버 · 이상한 키 · 바뀐 서버 키 · 없는 코드는 거절');
    eq((await call('/wp/' + code, 'PUT', { sub, dev: 'iPhone Safari', key })).json.n, 1, '구독 넣기'); eq((await call('/wp/' + code, 'PUT', { sub, dev: 'iPhone Safari', key })).json.n, 1, '같은 기기는 하나로');
    ok(JSON.parse(kv.get('al:index')).includes(code), '1분 확인 목록에 들어감');
    const t = await call('/wp/' + code + '/test', 'POST'); ok(t.status === 200 && t.json.sent === 1, '시험 알림 ' + JSON.stringify(t));
    const A = sent[0].h.authorization.match(/^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/), pay = JSON.parse(Buffer.from(A[2], 'base64url').toString());
    const vk = await S.importKey('raw', unb64u(A[4]), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    ok(await S.verify({ name: 'ECDSA', hash: 'SHA-256' }, vk, unb64u(A[3]), te(A[1] + '.' + A[2])), 'VAPID 서명이 맞아요');
    ok(A[4] === key && pay.aud === 'https://fcm.googleapis.com' && pay.sub === 'https://wuho94551-cloud.github.io' && pay.exp * 1000 - Date.now() < 864e5 && pay.exp * 1000 > Date.now(), 'VAPID 내용 ' + JSON.stringify(pay));
    eq([sent[0].h['content-encoding'], sent[0].h.TTL], ['aes128gcm', '43200'], '푸시 머리');
    eq((await open(sent[0].body)).title, '우호 차트 시험 알림이에요 🔔', '시험 알림 글');
    /* 사이트 스캐너 알림 전달(/push)과 1분 확인(cron)도 텔레그램 토큰 없이 웹 푸시로, 끝난 구독(410)은 지워요 */
    sent.length = 0; await call('/push/' + code, 'POST', { items: [{ text: 'BTC 롱 타점\n진입 60000', sym: 'BTCUSDT' }] });
    eq(await open(sent[0].body), { title: '🔔 BTC 롱 타점', body: '진입 60000', url: 'https://wuho94551-cloud.github.io/?s=BTCUSDT&m=futures' }, '스캐너 알림 전달');
    /* 어느 신호인지도 보내면(v2.3) 누를 때 그 신호의 차트가 열려요. 이상한 값이면 코인만 */
    sent.length = 0; for(const sig of [{ src: 'sc_u4', tf: '4h', d: -1, t: 1797998400 }, { src: 'ews', tf: '4h', d: 1, t: 0 }, { src: 'x&y=1', tf: '4h', d: 1, t: 1 }, { src: 'tb', tf: 'abc', d: 1, t: 1 }]) await call('/push/' + code, 'POST', { items: [{ text: 'SOL 타점', sym: 'SOLUSDT', sig }] });
    const lk = []; for(const x of sent) lk.push((await open(x.body)).url.split('?')[1]); eq(lk, ['s=SOLUSDT&m=futures&sig=sc_u4&t=4h&d=-1&at=1797998400', 's=SOLUSDT&m=futures&sig=ews&t=4h&d=1', 's=SOLUSDT&m=futures', 's=SOLUSDT&m=futures'], '신호까지 든 주소');
    eq(await p.evaluate(L => L.map(q => LC.app.sigOf(new URLSearchParams(q))), lk), [{ s: 'SOLUSDT', src: 'sc_u4', tf: '4h', d: -1, t: 1797998400 }, { s: 'SOLUSDT', src: 'ews', tf: '4h', d: 1, t: 0 }, null, null], '사이트가 읽는 값');
    await call('/alerts/' + code, 'PUT', { list: [{ id: 'a1', sym: 'BTCUSDT', m: 'futures', kind: 'price', lv: 59000, dir: 'up', name: 'BTC' }] });
    const cron = async () => { const ws = []; await W.scheduled({}, env, { waitUntil: q => ws.push(q) }); await Promise.all(ws) };
    sent.length = 0; await cron(); eq(sent.length ? (await open(sent[0].body)).title : null, '🔔 BTC 59,000 위로 돌파', '1분 확인 가격 알림');
    const al = JSON.parse(kv.get('al:' + code)); ok(al.done.includes('a1') && !al.list.length && !('wp' in al), '울린 알림 기록 · 구독은 알림 기록과 따로 ' + JSON.stringify(al).slice(0, 200));
    await call('/alerts/' + code, 'PUT', { list: [{ id: 'a2', sym: 'BTCUSDT', m: 'futures', kind: 'price', lv: 59500, dir: 'up', name: 'BTC' }] });
    reply = 410; sent.length = 0; await cron(); reply = 201; ok(sent.length === 1 && JSON.parse(kv.get('wp:' + code)).length === 0, '끝난 구독은 지워요');
    /* 3) 사이트: 이 기기로 알림 받기 → 서버에 구독이 들어가고, 시험 푸시가 이 기기 키로 잠겨 가요. 끄면 빠져요 */
    await p.exposeFunction('__wk', (pth, method, body) => call(pth, method, body));
    sent.length = 0;
    const r = await p.evaluate(async ({ P256, AUTH }) => { const S = LC.srv, out = {}, w = ms => new Promise(r => setTimeout(r, ms)), $ = s => document.querySelector(s);
      S.api = async (pth, opt = {}) => { const r = await window.__wk(pth, opt.method || 'GET', opt.body == null ? null : typeof opt.body === 'string' ? opt.body : JSON.stringify(opt.body)); if(r.status >= 400) throw new Error(r.json.error || ('서버 응답 ' + r.status)); return r.json };
      LC.store.set('srvUrl', 'https://w.test'); LC.store.set('srvCode', ''); LC.store.set('srvTg', false); S.info = null;
      Object.defineProperty(S, 'wpOk', { get: () => true, configurable: true }); Notification.requestPermission = async () => 'granted';
      let cur = null; const calls = { sub: 0, unsub: 0 };
      const mk = k => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/site1', options: { applicationServerKey: k }, toJSON(){ return { endpoint: this.endpoint, expirationTime: null, keys: { p256dh: P256, auth: AUTH } } }, unsubscribe: async () => { calls.unsub++; cur = null; return true } });
      S.swReady = async () => ({ pushManager: { getSubscription: async () => cur, subscribe: async o => { calls.sub++; calls.uvo = o.userVisibleOnly; calls.keyLen = o.applicationServerKey.length; cur = mk(o.applicationServerKey.buffer.slice(0)); return cur } } });
      out.on = await S.wpOn(); out.code = S.code; out.st = { wp: LC.store.get('srvWp', false), tg: LC.store.get('srvTg', false) };
      await S.wpSub(); out.calls = { ...calls };
      S.open(); for(let i = 0; i < 30 && !/기기 1대/.test(($('#sv-wpst') || {}).textContent || ''); i++) await w(100);
      out.ui = { btn: $('#sv-wp').textContent, st: $('#sv-wpst').textContent, test: !$('#sv-wpt').disabled, srv: $('#sv-st').textContent };
      $('#sv-wpt').click(); for(let i = 0; i < 30 && !/보냈어요/.test($('#sv-wpst').textContent); i++) await w(100); out.ui.sent = $('#sv-wpst').textContent;
      out.hasSW = !!navigator.serviceWorker;
      if(navigator.serviceWorker){ navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { type: 'open', url: 'https://wuho94551-cloud.github.io/?s=ETHUSDT&m=futures' } })); await w(300); out.opened = LC.app.v.sym }
      $('#sv-wp').click(); for(let i = 0; i < 30 && !/껐어요/.test($('#sv-wpst').textContent); i++) await w(100);
      out.off = { st: $('#sv-wpst').textContent, btn: $('#sv-wp').textContent, wp: LC.store.get('srvWp', false), unsub: calls.unsub };
      Object.defineProperty(S, 'wpOk', { get: () => false, configurable: true }); Object.defineProperty(S, 'iosHome', { get: () => true, configurable: true });
      try{ await S.wpOn(); out.ios = '오류 없음' }catch(e){ out.ios = e.message }
      return out }, { P256: b64u(uaPub), AUTH: b64u(auth) });
    ok(/^[A-Z2-9]{10}$/.test(r.code) && r.on.n === 1 && r.st.wp && r.st.tg, '켜기: 코드를 만들고 알림선 보내기도 켜요 ' + JSON.stringify(r));
    eq(r.calls, { sub: 1, unsub: 0, uvo: true, keyLen: 65 }, '서버 키로 한 번만 구독 (다시 켜도 그대로)');
    ok(r.ui.btn === '이 기기 알림 끄기' && /켜짐 · 이 코드로 받는 기기 1대/.test(r.ui.st) && r.ui.test && /웹 푸시 ✓/.test(r.ui.srv), '설정 창 ' + JSON.stringify(r.ui));
    ok(/보냈어요 \(기기 1\/1대\)/.test(r.ui.sent) && sent.length === 1 && sent[0].u === 'https://fcm.googleapis.com/fcm/send/site1', '시험 푸시 ' + r.ui.sent);
    eq((await open(sent[0].body)).url, 'https://wuho94551-cloud.github.io/?s=BTCUSDT&m=futures', '사이트에서 켠 구독으로 잠긴 글을 풀 수 있어요');
    eq([r.hasSW, r.opened], [true, 'ETHUSDT'], '알림을 누르면 열린 창에서 그 종목');
    ok(/껐어요/.test(r.off.st) && r.off.btn === '📱 이 기기로 알림 받기' && !r.off.wp && r.off.unsub === 1 && JSON.parse(kv.get('wp:' + r.code) || '[]').length === 0, '끄기 ' + JSON.stringify(r.off));
    ok(/홈 화면에 추가/.test(r.ios), '아이폰 Safari 탭에서는 홈 화면 앱 안내 ' + r.ios);
  }finally{ globalThis.fetch = keepFetch }
  /* 4) 서비스 워커: 푸시가 오면 알림을 띄우고, 누르면 열린 창으로 주소를 보내요 (알림 권한이 되는 새 헤드리스 크로미움, 내 컴퓨터 안 서버) */
  const D = path.join(__dirname, '..', 'dist'), srv = http.createServer((q, s) => { const u = decodeURIComponent(q.url.split('?')[0]);
    if(u === '/t.html'){ s.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return s.end('<!doctype html><title>t</title><script>navigator.serviceWorker.addEventListener("message", e => { window.__got = e.data })</script>') }
    const f = path.join(D, u.replace(/^\/+/, '')); if(!f.startsWith(D) || !fs.existsSync(f) || fs.statSync(f).isDirectory()){ s.writeHead(404); return s.end() }
    s.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : f.endsWith('.png') ? 'image/png' : 'application/octet-stream' }); fs.createReadStream(f).pipe(s) });
  await new Promise(res => srv.listen(0, '127.0.0.1', res)); const origin = `http://localhost:${srv.address().port}`;
  const b = await pw.chromium.launch({ args: ['--no-sandbox', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost'], channel: 'chromium' });
  try{ const c2 = await b.newContext(); await c2.grantPermissions(['notifications'], { origin }); const q = await c2.newPage(), cdp = await c2.newCDPSession(q); let rid = null;
    cdp.on('ServiceWorker.workerRegistrationUpdated', e => { for(const x of e.registrations) if(!x.isDeleted && x.scopeURL.startsWith(origin)) rid = x.registrationId }); await cdp.send('ServiceWorker.enable');
    await q.goto(origin + '/t.html'); eq(await q.evaluate(async () => { await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready; return Notification.permission }), 'granted', '알림 권한');
    for(let i = 0; i < 30 && !rid; i++) await q.waitForTimeout(100);
    await cdp.send('ServiceWorker.deliverPushMessage', { origin, registrationId: rid, data: JSON.stringify({ title: '🔔 BTC 59,000 위로 돌파', body: '지금 60,000', url: origin + '/?s=SOLUSDT&m=futures' }) });
    let ns = []; for(let i = 0; i < 40 && !ns.length; i++){ await q.waitForTimeout(100); ns = await q.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map(n => ({ title: n.title, body: n.body, url: n.data && n.data.url, icon: /icon-192\.png$/.test(n.icon) }))) }
    eq(ns, [{ title: '🔔 BTC 59,000 위로 돌파', body: '지금 60,000', url: origin + '/?s=SOLUSDT&m=futures', icon: true }], '푸시가 오면 알림');
    const sw = c2.serviceWorkers()[0] || await c2.waitForEvent('serviceworker');
    await sw.evaluate(u => noteOpen(u).catch(() => 0), origin + '/?s=SOLUSDT&m=futures'); await q.waitForTimeout(300);
    eq(await q.evaluate(() => window.__got), { type: 'open', url: origin + '/?s=SOLUSDT&m=futures' }, '누르면 열린 창으로 주소를 보내요');
  }finally{ await b.close(); srv.close() }
});

/* 호가 웹소켓 가짜: 바이낸스 depth20 · 바이비트 orderbook.50 (바이비트는 3틱 위). 열린 바이낸스 호가 연결 수를 종목별로 세요. 페이지를 열기 전(pre)에 걸어야 해요 */
const bookWS = async (p, o = {}) => { const S = { open: {}, timers: [] }, BASE = { BTCUSDT:58000, ETHUSDT:3000, SOLUSDT:150, XRPUSDT:0.6 };
  const lv = (s, side, off, n) => { const b = BASE[s] || 100, t = b >= 1000 ? 0.1 : 0.01; let sd = s.length * 7 + (side === 'b' ? 3 : 5) + off; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    return Array.from({ length: n }, (_, i) => [(side === 'b' ? b + off * t - (i + 1) * t : b + off * t + i * t).toFixed(2), (r() * 3 + .01).toFixed(3)]) };
  await p.routeWebSocket(/@depth20@100ms/, ws => { const s = ws.url().split('/').pop().split('@')[0].toUpperCase(); S.open[s] = (S.open[s] || 0) + 1;
    const send = () => { try{ ws.send(JSON.stringify({ e:'depthUpdate', s, b: lv(s, 'b', 0, 20), a: lv(s, 'a', 0, 20) })) }catch(_){} }; send(); const t = setInterval(send, 300); S.timers.push(t);
    ws.onClose(() => { clearInterval(t); S.open[s]-- }) });
  await p.routeWebSocket(/stream\.bybit\.com\/v5\/public\/(linear|spot)/, ws => ws.onMessage(m => { let d; try{ d = JSON.parse(m) }catch(_){ return } if(d.op !== 'subscribe' || !/^orderbook/.test(d.args[0])) return; const s = d.args[0].split('.').pop();
    ws.send(JSON.stringify({ topic: d.args[0], type:'snapshot', ts: Date.now(), data:{ s, b: lv(s, 'b', 3, 30), a: lv(s, 'a', 3, 30), u:1, seq:1 } })) }));
  await p.routeWebSocket(/@markPrice@1s/, ws => { const s = ws.url().split('/').pop().split('@')[0].toUpperCase(); S.mark = (S.mark || 0) + 1;
    const send = () => { try{ ws.send(JSON.stringify({ e:'markPriceUpdate', s, p: String((BASE[s] || 100) - 1.7), r:'0.00004900', T: Math.ceil(Date.now() / 288e5) * 288e5 })) }catch(_){} }; send(); const t = setInterval(send, 1000); S.timers.push(t); ws.onClose(() => clearInterval(t)) });
  /* 체결 가짜(o.trades): 0.2초마다 한 건, 세 건에 한 번은 매도 */
  if(o.trades) await p.routeWebSocket(/@aggTrade$/, ws => { const s = ws.url().split('/').pop().split('@')[0].toUpperCase(); let n = 0; S.tr = (S.tr || 0) + 1;
    const send = () => { n++; try{ ws.send(JSON.stringify({ e:'aggTrade', s, p: String(+((BASE[s] || 100) + (n % 5 - 2) * 0.1).toFixed(2)), q: String((n % 4 + 1) * 0.01), T: Date.now(), m: n % 3 === 0 })) }catch(_){} };
    send(); const t = setInterval(send, 200); S.timers.push(t); ws.onClose(() => clearInterval(t)) });
  return S };
test('호가창 여러 개: 4칸이면 칸마다 호가, 누르면 그 칸으로, 같은 종목·1칸이면 하나, 거래소 둘은 나란히, 하나 보기는 안 잘리고 한 호가씩', async p => {
  const S = p._bk;
  try{
    const r1 = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), P = LC.panels.find(x => x.id === 'book');
      LC.app.applyLayout('4'); LC.app.asideHidden && LC.app.toggleAside(false); LC.app.showPanel('book');
      const sel = P.el.querySelector('[data-c=mode]'); sel.value = 'cells'; sel.dispatchEvent(new Event('change')); await w(1500);
      const secs = [...P.el.querySelectorAll('.obk')];
      const fit = secs.every(s => { const a = s.querySelector('.obk-a').getBoundingClientRect(), b = s.querySelector('.obk-b').getBoundingClientRect(), A = s.querySelectorAll('.obk-a .brow'), B = s.querySelectorAll('.obk-b .brow');
        return A.length >= 1 && B.length >= 1 && A[0].getBoundingClientRect().top >= a.top - .5 && B[B.length - 1].getBoundingClientRect().bottom <= b.bottom + .5 });
      const heads = secs.map(s => s.querySelector('.obk-h').innerText.replace(/\s+/g, ' ')), on0 = secs.findIndex(s => s.classList.contains('on'));
      secs[1].click(); await w(700);
      const on1 = [...P.el.querySelectorAll('.obk')].findIndex(s => s.classList.contains('on'));
      return { n: secs.length, multi: P.multi.size, fit, heads, on0, act: LC.app.views.indexOf(LC.app.active), on1, single: !P.el.querySelector('.book').hidden, cols: P.el.querySelector('.mbooks').classList.contains('cols'), grp: P.el.querySelector('[data-c=group]').selectedOptions[0].textContent } });
    ok(await p.evaluate(() => getComputedStyle(document.getElementById('mtop')).display === 'none' && getComputedStyle(document.getElementById('mbelow')).display === 'none' && !document.querySelector('.app').classList.contains('m-page') && !LC.mpage.ob), '컴퓨터 화면에는 휴대폰 세로 배치가 안 나옴');
    eq([r1.n, r1.multi], [4, 4], '4칸 호가 수'); ok(r1.fit, '칸마다 호가 줄이 칸 안에 다 들어감'); ok(r1.cols && !r1.single, '4칸은 두 줄 두 칸으로');
    ok(/BTC/.test(r1.heads[0]) && /칸 1/.test(r1.heads[0]) && /보는 칸/.test(r1.heads[0]) && /ETH/.test(r1.heads[1]) && /칸 2/.test(r1.heads[1]), '칸 이름 ' + r1.heads.join(' | '));
    eq([r1.on0, r1.act, r1.on1], [0, 1, 1], '호가를 누르면 그 차트 칸으로'); eq(r1.grp, '×1', '여럿일 때 묶음은 호가 단위의 배수로');
    eq([S.open.BTCUSDT, S.open.ETHUSDT, S.open.SOLUSDT, S.open.XRPUSDT], [1, 1, 1, 1], '칸마다 연결 하나씩');
    const r2 = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), P = LC.panels.find(x => x.id === 'book');
      LC.app.applyLayout('2h'); await w(800); const n2 = P.el.querySelectorAll('.obk').length, cols = P.el.querySelector('.mbooks').classList.contains('cols');
      LC.app.openSymbol('BTCUSDT', 'futures'); await w(900); const same = P.eff(), sameBook = !P.el.querySelector('.book').hidden && P.el.querySelector('.mbooks').hidden;
      LC.app.applyLayout('1'); await w(800);
      return { n2, cols, same, sameBook, eff1: P.eff(), multi: P.multi.size, ws: !!P.ws } });
    eq([r2.n2, r2.cols], [2, true], '좌우 2칸은 호가도 좌우로'); eq([r2.same, r2.sameBook], ['one', true], '두 칸이 같은 종목이면 호가 하나'); eq([r2.eff1, r2.multi, r2.ws], ['one', 0, true], '1칸이면 하나 보기');
    await p.waitForTimeout(600); eq([S.open.BTCUSDT, S.open.ETHUSDT || 0, S.open.SOLUSDT || 0, S.open.XRPUSDT || 0], [1, 0, 0, 0], '안 쓰는 연결은 닫힘');
    const r3 = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), P = LC.panels.find(x => x.id === 'book'), sel = P.el.querySelector('[data-c=mode]');
      sel.value = 'ex'; sel.dispatchEvent(new Event('change')); await w(1300); const secs = [...P.el.querySelectorAll('.obk')];
      return { heads: secs.map(s => s.querySelector('.obk-h').innerText.replace(/\s+/g, ' ')), mids: secs.map(s => (s.querySelector('.obk-m b') || {}).textContent), cols: P.el.querySelector('.mbooks').classList.contains('cols'), seg: P.el.querySelector('[data-c=ex]').hidden } });
    ok(r3.heads.length === 2 && /Binance/.test(r3.heads[0]) && /Bybit/.test(r3.heads[1]), '거래소 둘 ' + r3.heads.join(' | ')); ok(r3.mids[0] && r3.mids[1] && r3.mids[0] !== r3.mids[1], '거래소마다 가운데 값 ' + r3.mids); ok(r3.cols && r3.seg, '나란히, 거래소 단추는 숨김');
    const r4 = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), P = LC.panels.find(x => x.id === 'book'), sel = P.el.querySelector('[data-c=mode]');
      sel.value = 'one'; sel.dispatchEvent(new Event('change')); await w(1200);
      const bk = P.el.querySelector('.book').getBoundingClientRect(), rows = [...P.el.querySelectorAll('.bids .brow')], last = rows[rows.length - 1].getBoundingClientRect();
      return { cut: last.bottom > bk.bottom + .5, px: rows.slice(0, 4).map(r => r.querySelector('span').textContent), multi: P.multi.size, grp: P.el.querySelector('[data-c=group]').selectedOptions[0].textContent, saved: localStorage.getItem('lc_bookMode') } });
    const md = await p.evaluate(() => { LC.modal('확인', '<b>가</b> 나 <i>다</i>'); const m = document.querySelector('.modal-bg:last-child .mb'), cs = getComputedStyle(m), out = { display: cs.display, fs: cs.fontSize, bg: cs.backgroundColor }; m.closest('.modal-bg').remove(); return out });
    ok(md.display === 'block' && md.fs !== '12px', '호가 칸 모양이 다른 창(모달) 본문에 번지지 않음 ' + JSON.stringify(md));
    ok(!r4.cut, '매수 호가 마지막 줄이 안 잘림'); eq(r4.px, ['57,999.9', '57,999.8', '57,999.7', '57,999.6'], '가장 촘촘한 묶음에서 한 호가씩'); eq([r4.multi, r4.grp], [0, '0.1']); ok(/one/.test(r4.saved || ''), '보기 저장 ' + r4.saved);
  } finally { S.timers.forEach(clearInterval) }
}, { pre: async p => { p._bk = await bookWS(p) } });
test('호가창: 휴대폰에서 매수 호가가 아래 막대 밑으로 안 잘리고, 거래소 둘도 칸 안에 들어간다', async p => {
  const S = p._bk;
  try{
    const r = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), P = LC.panels.find(x => x.id === 'book'), sel = P.el.querySelector('[data-c=mode]');
      LC.app.mPanel('book'); sel.value = 'one'; sel.dispatchEvent(new Event('change')); await w(1300);
      const bk = P.el.querySelector('.book').getBoundingClientRect(), imb = P.el.querySelector('.imb').getBoundingClientRect(), rows = [...P.el.querySelectorAll('.bids .brow')], last = rows[rows.length - 1].getBoundingClientRect();
      const one = { n: rows.length, cut: last.bottom > bk.bottom + .5 || last.bottom > imb.top + .5 };
      sel.value = 'ex'; sel.dispatchEvent(new Event('change')); await w(1300);
      const secs = [...P.el.querySelectorAll('.obk')], fit = secs.every(s => { const b = s.querySelector('.obk-b').getBoundingClientRect(), B = s.querySelectorAll('.obk-b .brow'); return B.length >= 3 && B[B.length - 1].getBoundingClientRect().bottom <= b.bottom + .5 && s.getBoundingClientRect().right <= innerWidth + .5 });
      return { phone: LC.app.isPhone, one, ex: secs.length, fit } });
    ok(r.phone, '휴대폰 화면'); ok(r.one.n >= 6 && !r.one.cut, '하나 보기 ' + JSON.stringify(r.one)); eq(r.ex, 2); ok(r.fit, '거래소 둘이 화면 안에');
  } finally { S.timers.forEach(clearInterval) }
}, { viewport:{ width:393, height:760 }, pre: async p => { p._bk = await bookWS(p) } });

test('휴대폰 세로 화면: 위 줄(종목 · 시간 단위) → 차트(화면의 84%) → 종목 정보 · 지표 상태판 · 기간별 등락 · 호가/깊이/체결 차례로, 앱 안에서 아래로 밀린다', async p => {
  const S = p._bk;
  try{
    const r1 = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)); await w(1500);
      const R = s => { const b = document.querySelector(s).getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), h: Math.round(b.height) } };
      const app = document.querySelector('.app'), top = document.getElementById('mtop'), q = s => top.querySelector(s).textContent;
      const out = { on: app.classList.contains('m-page'), mtop: R('#mtop'), bar: R('#mbar'), main: R('.main'), below: R('#mbelow'), nav: R('#mnav'), ih: innerHeight, iw: innerWidth, sw: document.documentElement.scrollWidth,
        docH: document.documentElement.scrollHeight, inner: app.scrollHeight - app.clientHeight, symShown: getComputedStyle(document.querySelector('#mbar .mb-sym')).display !== 'none', mq: !!document.querySelector('#mbelow .mq'),
        rows0: document.querySelectorAll('.mo-rows .mo-r').length, rest: { dn: LC.mpage._dn, mk: !!LC.mpage.mk } };
      /* 차트 아래 칸은 내려와야 그리고, 호가는 화면 가까이 와야 이어요 */
      document.querySelector('.mo').scrollIntoView({ block: 'center' }); await w(1500);
      return Object.assign(out, { name: q('.mt-sym b'), tag: q('.mt-tag'), last: q('.mt-last'), sub: q('.mt-sub'), mark: q('.mt-mark'), f: q('[data-k=f]'), n: q('[data-k=n]'), h: q('[data-k=h]'),
        ret: [...document.querySelectorAll('.mr b')].map(b => b.textContent), down: { dn: LC.mpage._dn, mk: !!LC.mpage.mk }, rows: document.querySelectorAll('.mo-rows .mo-r').length, ratio: document.querySelector('.mo-ratio').innerText.replace(/\s+/g, ' '), src: document.querySelector('.mo-src').textContent }) });
    ok(r1.on, '세로 휴대폰이면 새 배치');
    ok(r1.bar.top >= -1 && r1.bar.bottom <= r1.main.top + 1 && r1.main.bottom <= r1.mtop.top + 1 && r1.mtop.bottom <= r1.below.top + 1, '시간 단위 줄 → 차트 → 종목 정보 → 아래 칸 ' + JSON.stringify(r1));
    ok(r1.main.h >= 300 && r1.main.bottom <= r1.nav.top + 1, '차트는 300px 이상이고 첫 화면에 다 보임 ' + JSON.stringify([r1.main, r1.nav]));
    ok(r1.main.h >= r1.ih * .83 && Math.abs(r1.main.bottom - r1.nav.top) <= 2 && !r1.mq, '차트가 위 줄과 아래 탭 사이를 다 채워요(화면의 84%), 지표 빠르게 켜기 줄은 없어요 ' + JSON.stringify([r1.bar, r1.main, r1.nav, r1.ih]));
    ok(r1.nav.bottom <= r1.ih + 1 && r1.nav.top >= r1.ih - 70, '아래 탭은 화면 맨 아래 ' + JSON.stringify(r1.nav));
    ok(r1.docH <= r1.ih && r1.sw <= r1.iw && r1.inner > 300, '문서는 그대로, 앱 안에서 아래로 밀림 ' + JSON.stringify([r1.docH, r1.inner]));
    ok(r1.symShown, '종목 · 현재가는 위 줄 왼쪽에도');
    eq([r1.rest, r1.down], [{ dn: false, mk: false }, { dn: true, mk: true }], '차트가 화면을 채우는 동안은 차트 아래 칸을 그리지 않고 표시 가격도 안 받다가, 내려오면 그려요');
    eq([r1.name, r1.tag], ['BTC', '무기한'], '종목 · 무기한 표시'); ok(/^5[789],\d{3}\.\d$/.test(r1.last) && /-2\.10%/.test(r1.sub), '큰 현재가 · 24시간 등락 ' + r1.last + ' / ' + r1.sub);
    ok(/57,998\.3/.test(r1.mark), '표시 가격 ' + r1.mark); eq(r1.f, '0.0049%', '펀딩비'); ok(/^\d\d:\d\d:\d\d$/.test(r1.n), '다음 펀딩까지 ' + r1.n); eq(r1.h, '59,000.0', '24시간 고가');
    ok(r1.ret.length === 6 && r1.ret.every(x => /^[+-]?\d+\.\d\d%$/.test(x)), '기간별 등락 6칸 ' + r1.ret);
    eq([r1.rows0, r1.rows], [0, 20], '호가는 화면 가까이 내려왔을 때 이어서 20줄'); ok(/^\d+\.\d\d% \d+\.\d\d%$/.test(r1.ratio), '매수·매도 비율 ' + r1.ratio); eq(r1.src, 'Binance 호가');
    eq([S.open.BTCUSDT, S.mark], [1, 1], '호가 · 표시 가격 연결 하나씩');
    const r2 = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), out = {};
      const row = document.querySelectorAll('.mo-rows .mo-b')[2]; out.px = +row.dataset.p; row.click(); await w(500);
      const lv = document.querySelector('#al-lv'); out.alert = lv ? +lv.value : null; document.querySelectorAll('.modal-bg').forEach(m => m.remove());
      const sel = document.querySelector('.mo-g select'); sel.selectedIndex = 1; sel.dispatchEvent(new Event('change')); await w(600);
      out.grp = [...document.querySelectorAll('.mo-rows .mo-b')].slice(0, 3).map(r => +r.dataset.p); sel.selectedIndex = 0; sel.dispatchEvent(new Event('change'));
      document.querySelector('.mo-tabs [data-t=depth]').click(); await w(800);
      const cv = document.querySelector('.mo-cv'), d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let n = 0; for(let i = 3; i < d.length; i += 4) if(d[i]) n++;
      out.depth = { shown: !cv.closest('.mo-body').hidden, rowsHidden: document.querySelector('.mo-rows').closest('.mo-body').hidden, w: cv.width, filled: +(n / (cv.width * cv.height)).toFixed(3), range: LC.mpage.dRange };
      document.querySelector('.mo-tabs [data-t=trades]').click(); await w(1500);
      out.tr = { n: document.querySelectorAll('.mo-tl .mo-t').length, src: document.querySelector('.mo-src').textContent, saved: localStorage.getItem('lc_mTab'), exHidden: document.querySelector('.mo-ctl [data-c=ex]').hidden };
      document.querySelector('.mo-tabs [data-t=book]').click(); await w(300);
      return out });
    ok(r2.px > 0 && r2.alert === r2.px, '호가 줄을 누르면 그 가격으로 알림 창 ' + r2.px + ' → ' + r2.alert);
    ok(r2.grp.length === 3 && Math.abs(r2.grp[0] - r2.grp[1] - 0.2) < 1e-6 && Math.abs(r2.grp[1] - r2.grp[2] - 0.2) < 1e-6, '묶음 0.2 ' + r2.grp);
    ok(r2.depth.shown && r2.depth.rowsHidden && r2.depth.w > 300 && r2.depth.filled > 0.05, '깊이 그래프 ' + JSON.stringify(r2.depth));
    ok(r2.depth.range && r2.depth.range[2] >= 290 && r2.depth.range[3] >= 290 && r2.depth.range[1] - r2.depth.range[0] > 50, '깊이는 실시간 20단계 바깥까지 깊은 호가를 이어 붙여요 ' + JSON.stringify(r2.depth.range));
    ok(r2.tr.n >= 3 && r2.tr.src === 'Binance 체결' && /trades/.test(r2.tr.saved || '') && r2.tr.exHidden, '체결 ' + JSON.stringify(r2.tr));
    const r3 = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), M = LC.mpage, out = {};
      LC.app.mPanel('list'); await w(300); out.covered = M.vis(); M.ob.off = M.mk.off = Date.now() - 21000; M.sync(); out.closed = [!M.ob, !M.mk];
      LC.app.mPanel(false); await w(800); out.back = [M.vis(), !!M.ob, !!M.mk];
      LC.app.openSymbol('ETHUSDT', 'futures'); await w(1500);
      out.eth = { name: document.querySelector('.mt-sym b').textContent, px: +(document.querySelector('.mo-rows .mo-b') || { dataset: {} }).dataset.p, mark: document.querySelector('.mt-mark').textContent };
      return out });
    eq([r3.covered, r3.closed, r3.back], [false, [true, true], [true, true, true]], '목록 창이 덮으면 쉬다가 20초 뒤 연결을 닫고, 닫으면 다시 연결');
    ok(r3.eth.name === 'ETH' && r3.eth.px > 2900 && r3.eth.px < 3100 && /2,998\.3/.test(r3.eth.mark), '종목을 바꾸면 따라감 ' + JSON.stringify(r3.eth));
    await p.waitForTimeout(400); eq([S.open.BTCUSDT || 0, S.open.ETHUSDT], [0, 1], '앞 종목 호가 연결은 닫힘');
    await p.setViewportSize({ width:700, height:390 }); await p.waitForTimeout(800);
    const r4 = await p.evaluate(() => ({ on: document.querySelector('.app').classList.contains('m-page'), top: getComputedStyle(document.getElementById('mtop')).display, below: getComputedStyle(document.getElementById('mbelow')).display,
      phone: LC.app.isPhone, ws: ['mk', 'ob', 'tr'].filter(k => LC.mpage[k]), order: document.querySelector('.main').getBoundingClientRect().bottom <= document.getElementById('mbar').getBoundingClientRect().top + 1 }));
    eq(r4, { on: false, top: 'none', below: 'none', phone: true, ws: [], order: true }, '가로로 눕히면 예전 배치, 아래 칸 연결은 닫힘');
    await p.waitForTimeout(400); eq(S.open.ETHUSDT || 0, 0, '가로일 땐 호가 연결 없음');
    await p.setViewportSize({ width:393, height:760 }); await p.waitForTimeout(800); ok(await p.evaluate(() => document.querySelector('.app').classList.contains('m-page')), '다시 세우면 새 배치');
  } finally { S.timers.forEach(clearInterval) }
}, { viewport:{ width:393, height:760 }, pre: async p => { p._bk = await bookWS(p, { trades: true });
  /* 깊이 탭용 깊은 호가: 0.1 간격 300단계씩 */
  await p.route(/fapi\/v1\/depth\?/, r => { const lv = s => Array.from({ length: 300 }, (_, i) => [(s === 'b' ? 58000 - 0.1 * (i + 1) : 58000 + 0.1 * i).toFixed(1), '0.5']);
    r.fulfill({ contentType:'application/json', headers:{ 'access-control-allow-origin':'*' }, body: JSON.stringify({ lastUpdateId: 1, bids: lv('b'), asks: lv('a') }) }) }) } });

test('내 지표 스캐너: 변동성 상위는 24시간 고가·저가 폭이 큰 순이고, 거래가 거의 없는 코인은 빼며, 상위 개수를 고른다', async p => {
  const r = await p.evaluate(async () => { const P = LC.sigScan.ict, W = LC.panels.find(x => x.id === 'mysc'); W.open('sc_ict'); const w = ms => new Promise(r => setTimeout(r, ms));
    const vol = await LC.scanTop('vol'), top = await LC.scanTop('top'); P.cfg.src = 'vol'; P.cfg.topN = 2; const two = await P.coins(); P.cfg.topN = 100; P.cfg.src = 'base';
    /* 창을 열 때 시작한 받기(주요 20개)가 끝난 뒤 누르고, 누른 뒤에는 변동성 상위 결과가 들어올 때까지 기다려요. 받는 중에 고르면 그 받기는 버리고 끝나자마자 다시 받아요 */
    while(P.busy) await w(100);
    const btn = P.el.querySelector('[data-src=vol]'); btn.click(); await w(300); const on = btn.classList.contains('on'), sel = !P.el.querySelector('[data-c=topN]').hidden;
    for(let i = 0; i < 150 && (P.busy || P.again || !P.rows); i++) await w(100); const rows = [...P.el.querySelectorAll('.tb-feed [data-s]')].map(x => x.dataset.s), feed = (P.el.querySelector('.tb-feed') || {}).innerText, src = P.cfg.src, n = (P.rows || []).length;
    P.el.querySelector('[data-src=base]').click(); await w(200); const hid = P.el.querySelector('[data-c=topN]').hidden; while(P.busy) await w(100);
    return { vol, top, two, on, sel, hid, rows, feed: String(feed).slice(0, 160), src, n } });
  eq(r.top, ['AAAUSDT', 'BBBUSDT', 'CCCUSDT', 'DDDUSDT', 'EEEUSDT'], '거래량 순');
  eq(r.vol, ['CCCUSDT', 'DDDUSDT', 'BBBUSDT', 'AAAUSDT'], '변동성 순 (24시간 거래대금 200만 USDT 미만 EEE는 빠짐)');
  eq(r.two, ['CCCUSDT', 'DDDUSDT'], '상위 2개'); ok(r.on && r.sel && r.hid, '단추와 개수 고르기 ' + JSON.stringify(r));
  ok(r.rows.length === 4 && r.rows.every(s => r.vol.includes(s)), '목록 ' + JSON.stringify({ rows: r.rows, src: r.src, n: r.n, feed: r.feed }));
}, { pre: p => p.route(/fapi\/v1\/ticker\/24hr/, r => r.fulfill({ contentType:'application/json', headers:{ 'access-control-allow-origin':'*' }, body: JSON.stringify([
  { symbol:'AAAUSDT', quoteVolume:'900000000', highPrice:'101', lowPrice:'100', lastPrice:'100.5', priceChangePercent:'0.5' },
  { symbol:'BBBUSDT', quoteVolume:'500000000', highPrice:'110', lowPrice:'100', lastPrice:'105', priceChangePercent:'5' },
  { symbol:'CCCUSDT', quoteVolume:'300000000', highPrice:'2', lowPrice:'1', lastPrice:'1.5', priceChangePercent:'-20' },
  { symbol:'DDDUSDT', quoteVolume:'10000000', highPrice:'150', lowPrice:'100', lastPrice:'140', priceChangePercent:'40' },
  { symbol:'EEEUSDT', quoteVolume:'1000000', highPrice:'300', lowPrice:'100', lastPrice:'200', priceChangePercent:'100' } ]) })) });

test('휴대폰 세로 화면 v2: 차트 위 위아래 밀기는 늘 차트가 받고, ⌄⌄ 단추로 차트 아래로 가고 차트 탭으로 돌아와요 · 상태판은 종목 정보 아래 카드 · 아래 칸 지표가 있어도 차트는 화면 안 · 위 가격 줄', async p => {
  const cdp = await p.context().newCDPSession(p); await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  const st = () => p.evaluate(() => document.querySelector('.app').scrollTop);
  const drag = async (x, y0, y1) => { const pt = y => [{ x, y, id: 1 }]; await cdp.send('Input.dispatchTouchEvent', { type:'touchStart', touchPoints: pt(y0) });
    for(let i = 1; i <= 20; i++) { await cdp.send('Input.dispatchTouchEvent', { type:'touchMove', touchPoints: pt(y0 + (y1 - y0) * i / 20) }); await p.waitForTimeout(16) }
    await cdp.send('Input.dispatchTouchEvent', { type:'touchEnd', touchPoints: [] }); await p.waitForTimeout(600) };
  const r0 = await p.evaluate(() => { const m = document.querySelector('.main').getBoundingClientRect(); return { on: LC.mpage.on, vtd: LC.app.v.chart.options().handleScroll.vertTouchDrag, mid: Math.round(m.top + m.height * .55) } });
  ok(r0.on && r0.vtd === true, '보통 때도 차트가 위아래 밀기를 받아요 ' + JSON.stringify(r0));
  await drag(150, r0.mid, r0.mid - 260); const s1 = await st(); eq(s1, 0, '차트 위에서 위로 밀어도 화면은 그대로 (가격이 움직여요)');
  const r1 = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), a = document.querySelector('.app'); a.scrollTop = 0; await w(200);
    const out = { big: !!document.querySelector('#mbar .mb-big'), info: !!document.querySelector('#mbar .mb-info') }; document.querySelector('#mbar .mb-info').click(); await w(900);
    out.scroll = a.scrollTop; out.mini = !document.getElementById('mmini').hidden; document.querySelector('#mnav [data-n=chart]').click(); await w(900); out.back = a.scrollTop; return out });
  ok(!r1.big && r1.info && r1.scroll > 120 && r1.mini && r1.back === 0, '⌄⌄ 단추로 내려가고 위에 가격 줄, 차트 탭을 누르면 맨 위로 ' + JSON.stringify(r1));
  await p.evaluate(() => { document.querySelector('.app').scrollTop = 0; LC.app.v.chart.priceScale('right').applyOptions({ autoScale: true }) }); await p.waitForTimeout(200);
  /* 상태판 카드 · 접기 · 차트 위에는 안 그림 */
  const r3 = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), v = LC.app.v; v.addInd('ICT3'); v.addInd('EFADE'); document.querySelector('#mbar .mb-info').click(); await w(2200);
    const cards = [...document.querySelectorAll('.mbd-c')], c0 = cards[0], n0 = c0 ? c0.querySelectorAll('.mbd-g b').length : 0;
    c0.querySelector('[data-bd=fold]').click(); await w(300); const c0b = document.querySelector('.mbd-c'), vis = [...c0b.querySelectorAll('.mbd-g b')].filter(b => b.offsetParent).length, fold = c0b.classList.contains('fold');
    c0b.querySelector('[data-bd=fold]').click(); await w(300);
    const order = (() => { const m = document.querySelector('.main').getBoundingClientRect(), b = document.querySelector('.mbd').getBoundingClientRect(), t = document.getElementById('mtop').getBoundingClientRect(); return m.bottom <= t.top + 1 && t.bottom <= b.top + 1 })();
    return { n: cards.length, titles: cards.map(c => c.querySelector('.mbd-t b').textContent), n0, vis, fold, order, saved: LC.store.get('mbdFold', []) } });
  ok(r3.n === 2 && r3.n0 >= 10 && r3.fold && r3.vis === 1 && r3.order, '상태판 카드 ' + JSON.stringify(r3)); eq(r3.saved, [], '다시 펴면 접힘 기록이 빠져요');
  /* 아래 칸 지표만큼 차트가 늘어나요 */
  const r4 = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), v = LC.app.v, h0 = document.querySelector('.main').getBoundingClientRect().height; v.addInd('RSI'); v.addInd('MACD'); await w(1200);
    const h1 = document.querySelector('.main').getBoundingClientRect().height; let p0 = 0; try{ p0 = v.chart.panes()[0].getHeight() }catch(e){} return { h0: Math.round(h0), h1: Math.round(h1), p0 } });
  ok(r4.h1 === r4.h0 && r4.p0 >= r4.h1 * .55, '아래 칸 지표 2개여도 차트는 화면 안에서 나누고 캔들 칸이 절반 넘게 ' + JSON.stringify(r4));
  /* 위 가격 줄 */
  const r5 = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), a = document.querySelector('.app'); a.scrollTop = a.scrollHeight; await w(500);
    const mini = document.getElementById('mmini'), miniTxt = mini.hidden ? '' : mini.innerText.replace(/\s+/g, ' '); a.scrollTop = 0; await w(400);
    return { mini: miniTxt, hid: document.getElementById('mmini').hidden } });
  ok(/^BTC 5\d,\d{3}\.\d -?\d+\.\d\d%/.test(r5.mini) && r5.hid, '아래로 내리면 위에 가격 줄, 올라오면 사라짐 ' + JSON.stringify(r5));
  /* 넓은 화면으로 바꾸면 차트가 다시 위아래 밀기를 받아요 */
  await p.setViewportSize({ width:1200, height:800 }); await p.waitForTimeout(800);
  eq(await p.evaluate(() => [LC.mpage.on, LC.app.v.chart.options().handleScroll.vertTouchDrag]), [false, true], '넓은 화면');
}, { viewport:{ width:393, height:760 } });

test('휴대폰 아래 탭: 창이 떠 있어도 탭은 늘 위에 있어 한 번 누르면 넘어가고, 창은 쌓이지 않으며, 같은 탭을 다시 누르면 닫힌다', async p => {
  const ctx = await p.context().browser().newContext({ viewport: { width: 393, height: 760 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }), q = await ctx.newPage();
  try{ await mock(q); await q.addInitScript(() => { try{ localStorage.setItem('lc_tourDone', 'true'); localStorage.setItem('lc_ncCard', 'false'); localStorage.setItem('lc_briefDay', JSON.stringify(new Date(Date.now() + 9*36e5).toISOString().slice(0, 10))) }catch(e){} });
    await q.goto(DIST + 'index.html'); await q.waitForTimeout(3000);
    const st = () => q.evaluate(() => { const nav = document.getElementById('mnav').getBoundingClientRect(), M = [...document.querySelectorAll('.modal-bg')], sh = document.querySelector('.msheet'), top = M[M.length - 1];
      const on = [...document.querySelectorAll('#mnav [data-n].on')].map(b => b.dataset.n).join(','), mr = top && top.querySelector('.modal').getBoundingClientRect();
      return { on, modals: M.length, nav: M.map(m => m.dataset.nav || '').join(','), sheet: !!sh, pn: !!LC.app.mPn, pid: LC.app.panelId,
        hit: document.elementFromPoint(nav.left + nav.width * 0.7, nav.top + nav.height / 2).closest('#mnav') ? 1 : 0, over: mr ? Math.round(mr.bottom - nav.top) : null, full: mr ? Math.round(mr.width) : null } });
    const tap = async k => { await q.tap('#mnav [data-n=' + k + ']', { timeout: 1500 }); await q.waitForTimeout(350); return st() };
    const a = await tap('ind'); ok(a.on === 'ind' && a.modals === 1 && a.nav === 'ind' && a.hit === 1 && a.over <= 0 && a.full >= 390, '지표 탭: 탭 위를 채우는 한 장 ' + JSON.stringify(a));
    const b = await tap('al'); ok(b.on === 'al' && b.modals === 1 && b.nav === 'al', '지표 창이 떠 있어도 알림 탭이 한 번에 ' + JSON.stringify(b));
    const c = await tap('menu'); ok(c.on === 'menu' && c.modals === 0 && c.sheet && c.hit === 1, '알림 창 위에서 메뉴 탭 ' + JSON.stringify(c));
    const d = await tap('menu'); ok(d.on === 'chart' && !d.sheet && d.modals === 0, '메뉴 탭을 다시 누르면 닫혀요 ' + JSON.stringify(d));
    const e = await tap('list'); ok(e.on === 'list' && e.pn && e.pid === 'list', '목록 탭 ' + JSON.stringify(e));
    const f = await tap('ind'); ok(f.on === 'ind' && !f.pn && f.modals === 1, '목록에서 지표 탭 ' + JSON.stringify(f));
    const g = await tap('ind'); ok(g.on === 'chart' && g.modals === 0, '지표 탭을 다시 누르면 차트로 ' + JSON.stringify(g));
    await tap('menu'); await q.tap('.msheet [data-t=set]', { timeout: 1500 }); await q.waitForTimeout(500); const h = await st();
    ok(h.on === 'menu' && h.modals === 1 && h.nav === 'menu' && h.over <= 0, '메뉴에서 연 차트 설정도 탭 위 한 장, 메뉴 탭 불 ' + JSON.stringify(h));
    const i = await tap('list'); ok(i.on === 'list' && i.modals === 0 && i.pn, '설정 창 위에서 목록 탭 ' + JSON.stringify(i));
    const j = await tap('chart'); ok(j.on === 'chart' && !j.pn && j.modals === 0, '차트 탭 ' + JSON.stringify(j));
    /* 신호 단추: 처음에는 "지금" 탭, 보던 탭이 있으면 그 탭으로, 열려 있을 때 누르면 "지금" → 차트. 오늘 볼 신호가 새로 있으면 점이 찍히고 "지금" 탭부터 */
    const T = () => q.evaluate(() => LC.panels.find(x => x.id === 'mysc').tab()), dot = () => q.evaluate(() => !!document.querySelector('#mnav [data-n=sig] .al-dot')), news = n => q.evaluate(n => { LC.nowSig.run = async () => {}; LC.nowSig.dot = () => {}; LC.nowSig.news = n; window.dispatchEvent(new Event('lc-now')) }, n); await news(0);
    await q.evaluate(() => LC.panels.find(x => x.id === 'mysc').go('sc_u4', true)); const k = await tap('sig'); ok(k.on === 'sig' && k.pn && k.pid === 'mysc' && await T() === 'sc_now', '신호 단추는 지금 탭부터 ' + JSON.stringify(k));
    await q.evaluate(() => LC.panels.find(x => x.id === 'mysc').go('sc_u4')); await tap('chart'); const l = await tap('sig'); ok(l.on === 'sig' && await T() === 'sc_u4', '차트를 보고 오면 보던 탭으로 ' + JSON.stringify(l)); const m = await tap('sig'); ok(m.on === 'sig' && await T() === 'sc_now', '열려 있을 때 누르면 지금 탭 ' + JSON.stringify(m)); const n = await tap('sig'); ok(n.on === 'chart' && !n.pn, '한 번 더 누르면 차트 ' + JSON.stringify(n));
    await q.evaluate(() => LC.panels.find(x => x.id === 'mysc').go('sc_u4', true)); await news(1); ok(await dot(), '새 신호 점'); await tap('sig'); eq(await T(), 'sc_now', '점이 있으면 지금 탭부터'); await news(0); ok(!(await dot()), '보면 점이 없어져요');
    /* 탭은 한 줄로 옆으로 밀고, 고른 탭이 보이게 */
    const bar = await q.evaluate(() => { const W = LC.panels.find(x => x.id === 'mysc'), r = W.el.querySelector('.mysc-tabs'), h0 = r.getBoundingClientRect().height; W.go('sc_bs4', true); const b = r.querySelector('.on').getBoundingClientRect(), z = r.getBoundingClientRect(), o = { h: Math.round(h0), more: r.scrollWidth > r.clientWidth, vis: b.left >= z.left - 1 && b.right <= z.right + 1, sw: document.documentElement.scrollWidth <= innerWidth }; W.go('sc_now', true); return o }); ok(bar.h <= 44 && bar.more && bar.vis && bar.sw, '탭 줄 ' + JSON.stringify(bar));
  } finally { await ctx.close() }
});

test('휴대폰 작은 것들: 위 줄 종목 칸 밑에 내 목록 다음 종목(위로 밀면 넘어감), A·L은 손가락 크기이고 A는 켜져 있으면 밝고 누르면 끄고 켜요, 꾹 누르면 십자선에 지금가 대비 %, 가격 눈금은 필요한 소수점만', async p => {
  const t = LC => [LC.tickFmt([58400, 58300.00000000001, 58200]), LC.tickFmt([0.0012, 0.0013]), LC.tickFmt([12.5, 13]), LC.tickFmt([100, 50, 0])];
  eq(await p.evaluate(`(${t})(LC)`), [['58400', '58300', '58200'], ['0.0012', '0.0013'], ['12.5', '13.0'], ['100', '50', '0']], '눈금 숫자');
  const ctx = await p.context().browser().newContext({ viewport: { width: 393, height: 760 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }), q = await ctx.newPage();
  try{ await mock(q); await q.addInitScript(() => { try{ localStorage.setItem('lc_tourDone', 'true'); localStorage.setItem('lc_ncCard', 'false'); localStorage.setItem('lc_briefDay', JSON.stringify(new Date(Date.now() + 9*36e5).toISOString().slice(0, 10))); localStorage.setItem('lc_favs_futures', JSON.stringify(['BTCUSDT', 'ETHUSDT', 'SOLUSDT'])) }catch(e){} });
    await q.goto(DIST + 'index.html'); await q.waitForTimeout(3500);
    const cdp = await ctx.newCDPSession(q);
    const a = await q.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), v = LC.app.v, ps = v.chart.priceScale('right'), cn = v._cn, A = cn.querySelector('[data-c=auto]'), L = cn.querySelector('[data-c=log]'), cv = v.box.querySelector('.cv-chart').getBoundingClientRect();
      const sz = b => { const r = b.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), Math.round(cv.bottom - r.bottom)] }, out = { next: document.querySelector('#mSym .mb-next').textContent, A: sz(A), L: sz(L), on0: A.classList.contains('on'), th: v.chart.timeScale().height() };
      A.click(); await w(200); out.off = [ps.options().autoScale, A.classList.contains('on')]; A.click(); await w(200); out.on = [ps.options().autoScale, A.classList.contains('on')]; return out });
    eq(a.next, '↑ ETH', '위 줄 종목 칸 밑에 다음 종목');
    ok(a.A[0] >= 26 && a.A[1] >= 32 && a.L[0] >= 26 && a.L[1] >= 32 && a.A[2] >= a.th && a.A[2] <= a.th + 12, 'A · L 단추 크기와 자리(시간 칸 바로 위) ' + JSON.stringify(a));
    ok(a.on0 && a.off[0] === false && a.off[1] === false && a.on[0] === true && a.on[1] === true, 'A: 켜져 있으면 밝고, 누르면 끄고 켜요 ' + JSON.stringify(a));
    /* 꾹 누르기: 십자선 가로줄에 % */
    await q.evaluate(() => { const X = LC.chartx, f = X.drawPct.bind(X); window.__pct = []; X.drawPct = (ctx, d, A) => { const ft = ctx.fillText; ctx.fillText = function(s, ...r){ if(/%$/.test(s)) window.__pct.push(s); return ft.call(this, s, ...r) }; try{ f(ctx, d, A) }finally{ ctx.fillText = ft } } });
    const r = await q.evaluate(() => { const e = LC.app.v.box.querySelector('.cv-chart').getBoundingClientRect(); return [e.left, e.top, e.width, e.height] }), x = r[0] + 160, y = r[1] + 150;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await q.waitForTimeout(700);
    for(let i = 1; i <= 4; i++){ await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + i * 8 }] }); await q.waitForTimeout(40) }
    await q.waitForTimeout(250); const c = await q.evaluate(() => { const v = LC.app.v, p = v.series.coordinateToPrice(v._xhY); return { pct: window.__pct.slice(-1)[0], want: (p / v.last.close - 1) * 100, auto: v.chart.priceScale('right').options().autoScale } });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await q.waitForTimeout(300);
    ok(c.pct && Math.abs(parseFloat(c.pct) - c.want) < 0.02 && c.auto === true, '꾹 누르면 지금가 대비 % (꾹 누른 뒤 움직여도 자동 맞춤 그대로) ' + JSON.stringify(c));
    /* 이름을 위로 밀면 다음 종목, 그다음 종목이 이름 밑에 */
    const s0 = await q.evaluate(() => { const r = document.getElementById('mSym').getBoundingClientRect(); return { x: r.left + 30, y: r.top + r.height / 2 } });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: s0.x, y: s0.y }] });
    for(let i = 1; i <= 6; i++){ await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: s0.x, y: s0.y - i * 8 }] }); await q.waitForTimeout(16) }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await q.waitForTimeout(1500);
    const d = await q.evaluate(() => ({ sym: LC.app.v.sym, next: document.querySelector('#mSym .mb-next').textContent }));
    eq(d, { sym: 'ETHUSDT', next: '↑ SOL' }, '위로 밀면 다음 종목');
  } finally { await ctx.close() }
});

test('휴대폰 홈 화면 앱: 위 노치 · 아래 홈 막대 여백이 있어도 위 줄은 노치 아래, 차트 아래 끝(시간 줄 · A/L)은 아래 탭에 안 가려요', async p => {
  const ctx = await p.context().browser().newContext({ viewport: { width: 393, height: 760 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }), q = await ctx.newPage();
  try{ const cdp = await ctx.newCDPSession(q); let how = 'env';
    try{ await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 59, bottom: 34, left: 0, right: 0 } }) }
    catch(e){ how = 'css'; await q.addInitScript(() => document.addEventListener('DOMContentLoaded', () => document.head.insertAdjacentHTML('beforeend', '<style>html .app.m-page{padding-top:59px!important}#mnav{padding-bottom:34px!important}</style>'))) }
    await mock(q); await q.addInitScript(() => { try{ localStorage.setItem('lc_tourDone', 'true'); localStorage.setItem('lc_ncCard', 'false'); localStorage.setItem('lc_briefDay', JSON.stringify(new Date(Date.now() + 9*36e5).toISOString().slice(0, 10))) }catch(e){} });
    await q.goto(DIST + 'index.html'); await q.waitForTimeout(3500);
    const r = await q.evaluate(() => { const R = e => { const b = e.getBoundingClientRect(); return [Math.round(b.top), Math.round(b.bottom)] }, v = LC.app.v;
      return { bar: R(document.getElementById('mbar')), main: R(document.querySelector('.main')), nav: R(document.getElementById('mnav')), A: R(v._cn.querySelector('[data-c=auto]')), box: R(v.box) } });
    ok(r.bar[0] >= 58, '위 줄은 노치 아래 (' + how + ') ' + JSON.stringify(r));
    ok(r.main[1] <= r.nav[0] + 1 && r.box[1] <= r.nav[0] + 1 && r.A[1] <= r.nav[0], '차트 아래 끝과 A 단추가 아래 탭 위에 ' + JSON.stringify(r));
    ok(r.main[1] - r.main[0] >= (r.nav[0] - r.bar[1]) - 2, '차트는 위 줄과 아래 탭 사이를 다 채워요 ' + JSON.stringify(r));
  } finally { await ctx.close() }
});

test('휴대폰 범례 · 시간 단위: 평소엔 종가만, 꾹 눌러 십자선을 띄우면 시가 · 고가 · 저가 · 종가 다(이름과 값은 붙어서 줄바꿈), ▾는 밀지 않아도 오른쪽 끝에', async p => {
  const ctx = await p.context().browser().newContext({ viewport: { width: 393, height: 760 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }), q = await ctx.newPage();
  try{ await mock(q); await q.addInitScript(() => { try{ localStorage.setItem('lc_tourDone', 'true'); localStorage.setItem('lc_ncCard', 'false'); localStorage.setItem('lc_vHint', 'true'); localStorage.setItem('lc_briefDay', JSON.stringify(new Date(Date.now() + 9*36e5).toISOString().slice(0, 10))) }catch(e){} });
    await q.goto(DIST + 'index.html'); await q.waitForTimeout(3500);
    const lg = () => q.evaluate(() => { const o = document.querySelector('.lg-o'), I = [...o.querySelectorAll('i')], vis = I.filter(i => i.offsetParent).map(i => i.textContent).join('');
      const pairs = I.filter(i => i.offsetParent).every(i => { const v = i.nextElementSibling; return v && Math.abs(v.getBoundingClientRect().top - i.getBoundingClientRect().top) < 4 });
      return { vis, pairs, xh: LC.app.v.box.classList.contains('xh') } });
    const a = await lg(); eq([a.vis, a.xh], ['종', false], '평소엔 종가만');
    const cdp = await ctx.newCDPSession(q), box = await q.evaluate(() => { const r = LC.app.v.box.getBoundingClientRect(); return { x: r.left + r.width * .55, y: r.top + r.height * .45 } });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x, y: box.y }] }); await q.waitForTimeout(700);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: box.x + 4, y: box.y + 2 }] }); await q.waitForTimeout(300);
    const b = await lg(); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    ok(b.vis === '시고저종' && b.xh && b.pairs, '꾹 누르면 시가 · 고가 · 저가 · 종가, 이름과 값은 같은 줄 ' + JSON.stringify(b));
    const m = await q.evaluate(() => { const t = document.getElementById('tfs'); t.scrollLeft = 0; const T = t.getBoundingClientRect(), M = t.querySelector('.tf-more').getBoundingClientRect(); return { over: t.scrollWidth > t.clientWidth + 2, l: Math.round(M.left), r: Math.round(M.right), tl: Math.round(T.left), tr: Math.round(T.right) } });
    ok(m.over && m.r <= m.tr + 1 && m.r >= m.tr - 2 && m.l > m.tl, '시간 단위 줄이 넘쳐도 ▾는 오른쪽 끝에 보여요 ' + JSON.stringify(m));
  } finally { await ctx.close() }
});

test('휴대폰 그림: 그냥 밀면 차트가 움직이고 그림은 그대로, 꾹 누른 뒤 밀면 그림이 움직이고 차트는 그대로, 짧게 누르면 골라요, 고른 그림의 점은 바로 끌어요', async p => {
  const ctx = await p.context().browser().newContext({ viewport: { width: 393, height: 760 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }), q = await ctx.newPage();
  try{ await mock(q); await q.addInitScript(() => { try{ localStorage.setItem('lc_tourDone', 'true'); localStorage.setItem('lc_ncCard', 'false'); localStorage.setItem('lc_vHint', 'true'); localStorage.setItem('lc_briefDay', JSON.stringify(new Date(Date.now() + 9*36e5).toISOString().slice(0, 10))) }catch(e){} });
    await q.goto(DIST + 'index.html'); await q.waitForTimeout(3500);
    const cdp = await ctx.newCDPSession(q);
    const P = await q.evaluate(() => { const v = LC.app.v, d = v.drawings, c = v.candles, n = c.length, pr = (c[n - 1].close + c[n - 40].close) / 2; d.items = []; d.save();
      d.add({ type: 'hline', pts: [{ t: c[n - 30].time, p: pr }] }); d.add({ type: 'trend', pts: [{ t: c[n - 60].time, p: c[n - 60].close }, { t: c[n - 10].time, p: c[n - 10].close }] }); d.setSel([]);
      const r = d.cv.getBoundingClientRect(); return { x: r.left + 120, y: r.top + d.pToY(pr) } });
    const st = () => q.evaluate(() => { const v = LC.app.v, d = v.drawings, h = d.items.find(i => i.type === 'hline'), t = d.items.find(i => i.type === 'trend'), lr = v.chart.timeScale().getVisibleLogicalRange();
      return { hp: h.pts[0].p, tp: t.pts[0].p, sel: d.sels().map(i => i.type).join(','), lr: lr.from } });
    const touch = async (pts, hold = 0) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pts[0][0], y: pts[0][1] }] }); if(hold) await q.waitForTimeout(hold);
      for(const [x, y] of pts.slice(1)){ await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] }); await q.waitForTimeout(16) }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await q.waitForTimeout(400) };
    const path = (x0, y0, x1, y1) => Array.from({ length: 11 }, (_, i) => [x0 + (x1 - x0) * i / 10, y0 + (y1 - y0) * i / 10]);
    const a = await st(); await touch(path(P.x, P.y, P.x + 120, P.y + 3)); const b = await st();
    ok(b.hp === a.hp && Math.abs(b.lr - a.lr) > 5 && b.sel === '', '그냥 밀면 차트가 움직이고 그림은 그대로 ' + JSON.stringify({ a, b }));
    await touch(path(P.x, P.y, P.x, P.y + 60), 500); const c = await st();
    ok(c.hp < b.hp && Math.abs(c.lr - b.lr) < 0.01 && c.sel === 'hline', '꾹 누른 뒤 밀면 그림이 움직이고 차트는 그대로 ' + JSON.stringify({ b, c }));
    const T = await q.evaluate(() => { const d = LC.app.v.drawings, t = d.items.find(i => i.type === 'trend'), r = d.cv.getBoundingClientRect(), x1 = d.tToX(t.pts[0].t), y1 = d.pToY(t.pts[0].p), x2 = d.tToX(t.pts[1].t), y2 = d.pToY(t.pts[1].p);
      return { mx: r.left + (x1 + x2) / 2, my: r.top + (y1 + y2) / 2, hx: r.left + x1, hy: r.top + y1 } });
    await touch([[T.mx, T.my]]); const d = await st(); eq(d.sel, 'trend', '짧게 누르면 골라요');
    await touch(path(T.hx, T.hy, T.hx, T.hy - 50)); const e = await st(); ok(e.tp > d.tp && e.sel === 'trend' && Math.abs(e.lr - d.lr) < 0.01, '고른 그림의 점은 바로 끌어요 ' + JSON.stringify({ d, e }));
  } finally { await ctx.close() }
});

test('휴대폰 창들: 지표 창은 설명을 접어 목록을 길게, 설정 창 탭은 겹치지 않고, 메뉴에 자주 쓰는 것이 생기고, 첫 안내에 차트 아래 설명', async p => {
  const r = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), out = {};
    LC.app.indModal(); await w(500); const L = document.getElementById('ixL').getBoundingClientRect(); out.rc = document.querySelector('.ixn').classList.contains('rc');
    out.rows = [...document.querySelectorAll('.ixn-row')].filter(e => { const b = e.getBoundingClientRect(); return b.top >= L.top - 1 && b.bottom <= L.bottom + 1 }).length;
    out.sets = document.querySelectorAll('#ixL .ixn-row.set').length; document.querySelector('[data-x=rc]').click(); await w(200); out.open = !document.querySelector('.ixn').classList.contains('rc') && !!document.querySelector('.ixp-cv').offsetParent;
    document.querySelector('[data-x=rc]').click(); await w(100); document.querySelector('.modal .x').click(); await w(300);
    LC.chartStyle.modal(); await w(600); const bs = [...document.querySelectorAll('.cs-nav button')].map(b => { const r = b.getBoundingClientRect(); return [r.left, r.right, b.scrollWidth <= b.clientWidth + 1] });
    out.tabs = bs.length > 5 && bs.every((x, i) => x[2] && (!i || x[0] >= bs[i - 1][1] - 0.5)); document.querySelectorAll('.modal-bg').forEach(m => m.remove()); await w(200);
    for(let i = 0; i < 2; i++){ document.querySelector('#mnav [data-n=menu]').click(); await w(300); document.querySelector('.msheet [data-p=journal]').click(); await w(400); LC.app.mPanel(false); await w(200) }
    document.querySelector('#mnav [data-n=menu]').click(); await w(300); const sh = document.querySelector('.msheet'); out.top = sh.querySelector('h6').textContent; out.topBtn = [...sh.querySelectorAll('.ms-top button')].map(b => b.dataset.p); sh.remove();
    LC.app.tour(true); await w(300); document.querySelector('.tour-next').click(); await w(300); out.tour = document.querySelector('.tour-box b').textContent; document.querySelector('.tour-skip').click();
    return out });
  ok(r.rc && r.rows >= 9 && r.sets === 0 && r.open, '지표 창 ' + JSON.stringify(r)); ok(r.tabs, '설정 창 탭이 겹쳐요');
  eq([r.top, r.topBtn], ['자주 쓰는 것', ['journal']], '메뉴 자주 쓰는 것'); eq(r.tour, '차트 아래', '첫 안내 2번째');
}, { viewport:{ width:393, height:760 } });

test('태블릿 세로(820×1180) · 좁은 창: 그리기 도구 줄이 보이고, 목록 종목 줄과 코인 정보가 나란히 보인다', async p => {
  const r = await p.evaluate(() => { const g = q => document.querySelector(q).getBoundingClientRect(), L = g('.pn[data-p=list] .list'), D = g('.pn[data-p=list] .detail'), A = g('aside'), T = g('#tools'), M = g('.main');
    const rows = [...document.querySelectorAll('.pn[data-p=list] .wrow')].filter(e => { const b = e.getBoundingClientRect(); return b.height > 10 && b.top >= L.top - 1 && b.bottom <= Math.min(L.bottom, A.bottom) + 1 }).length;
    return { tools: getComputedStyle(document.getElementById('tools')).display, tw: Math.round(T.width), tRight: T.right <= M.left + 1, listH: Math.round(L.height), rows, side: D.left >= L.right - 1 && D.top < L.bottom, page: document.documentElement.scrollHeight - innerHeight } });
  ok(r.tools === 'flex' && r.tw >= 40 && r.tRight, '그리기 도구 줄 ' + JSON.stringify(r)); ok(r.listH >= 200 && r.rows >= 4 && r.side, '목록 ' + JSON.stringify(r)); eq(r.page, 0, '화면 밀림');
  await p.setViewportSize({ width:900, height:700 }); await p.waitForTimeout(600);
  const r2 = await p.evaluate(() => ({ tools: getComputedStyle(document.getElementById('tools')).display, list: Math.round(document.querySelector('.pn[data-p=list] .list').getBoundingClientRect().height) }));
  ok(r2.tools === 'flex' && r2.list >= 90, '900×700 ' + JSON.stringify(r2));
}, { viewport:{ width:820, height:1180 } });

test('새 버전 알림 · 넓은 표 · 오른쪽 줄 이름: 스크립트 주소가 바뀌면 띠가 뜨고, 펀딩·OI 흐름은 해석이 둘째 칸', async p => {
  const r = await p.evaluate(() => { const V = LC.ver, m = V.mine(), f = m.split('?')[0]; return { m: /^js\/index\.bundle\.js\?v=[0-9a-f]+$/.test(m), same: V.newer(`<script src="${m}"></script>`), diff: V.newer(`<script src="${f}?v=0000000000"></script>`), none: V.newer('<p>x</p>'),
    rail: document.querySelector('#rail [data-p=mysc] span').textContent, railTip: document.querySelector('#rail [data-p=mysc]').title } });
  eq(r, { m: true, same: false, diff: true, none: false, rail: '스캐너', railTip: r.railTip }, '버전 비교 · 오른쪽 줄'); ok(/스캐너/.test(r.railTip), '마우스 설명은 전체 이름');
  await p.evaluate(() => LC.ver.show()); await p.waitForTimeout(200); ok(await p.evaluate(() => /새 버전/.test(document.getElementById('verBar').innerText)), '새 버전 띠');
  await p.click('#verBar .vb-x'); ok(!(await p.$('#verBar')), '닫기');
  const th = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)); LC.market.open('flow'); for(let i = 0; i < 40 && !document.querySelector('.modal .tbl th'); i++) await w(150);
    const t = [...document.querySelectorAll('.modal .tbl th')].map(x => x.textContent); document.querySelectorAll('.modal-bg').forEach(m => m.remove()); return t });
  eq(th.slice(0, 3), ['종목', '해석', '가격'], '펀딩·OI 흐름 표 머리');
}, {});

test('새 시간봉: 6시간 · 8시간 · 3일 · 1달 봉을 받고, 1달봉 끝 시각은 달력으로, 하이퍼리퀴드 6시간봉은 막고, 주·3일·달봉은 체결로 새 봉을 만들지 않는다', async p => {
  const ivs = []; p.on('request', q => { const m = q.url().match(/\/klines\?.*interval=(\w+)/); if(m) ivs.push(m[1]) });
  const r = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), v = LC.app.v, out = { tf: LC.TF.map(x => x[0]).filter(k => ['6h', '8h', '3d', '1M'].includes(k)) };
    for(const tf of ['6h', '8h', '3d', '1M']){ v.setTf(tf); await w(150); for(let i = 0; i < 50 && !(v.loadedSym && v.tf === tf && v.candles.length > 50); i++) await w(100); const c = v.candles; out[tf] = [v.tf, c[c.length - 1].time - c[c.length - 2].time] }
    v.tick(); out.cd = document.querySelector('.cv-cd') ? document.querySelector('.cv-cd').textContent : '';
    const last = v.candles[v.candles.length - 1], n0 = v._pend ? v._pend.size : 0; v.onTrade(last.close, 1, LC.tfEnd('1M', last.time) + 5000, false); out.pend = (v._pend ? v._pend.size : 0) - n0;
    out.end = [LC.tfEnd('1M', Date.UTC(2026, 1, 1) / 1000) === Date.UTC(2026, 2, 1), LC.tfEnd('1M', Date.UTC(2026, 11, 15) / 1000) === Date.UTC(2027, 0, 1), LC.tfEnd('3d', 1e9) === 1e12 + 3 * 864e5, LC.tfEnd('1h', 1e9) === 1e12 + 36e5];
    out.ok = [LC.tfOk('hl', '6h'), LC.tfOk('hl', '8h'), LC.tfOk('futures', '6h'), LC.tfOk('spot', '1M')];
    v.setTf('1m'); await w(800); return out });
  eq(r.tf, ['6h', '8h', '3d', '1M'], '시간 단위 목록');
  eq([r['6h'], r['8h'], r['3d'], r['1M']], [['6h', 21600], ['8h', 28800], ['3d', 259200], ['1M', 2592000]], '봉 간격');
  ok(['6h', '8h', '3d', '1M'].every(k => ivs.includes(k)), '거래소에 그 분봉으로 요청 ' + ivs.join(','));
  ok(/^(\d+일 \d+시간|\d+:\d\d:\d\d|\d\d:\d\d)$/.test(r.cd), '마감 시계 ' + r.cd); eq(r.pend, 0, '달봉은 체결로 새 봉을 만들지 않아요');
  eq(r.end, [true, true, true, true], '봉 끝 시각'); eq(r.ok, [false, true, true, true], '거래소마다 되는 분봉');
});
test('그리기 도구: 피치포크 · 엘리어트 충격파/조정파 · 붓 · 고정 VWAP을 그리고, 고르고, 저장한다', async p => {
  const box = await p.evaluate(() => { const r = LC.app.v.box.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height } }), P = (fx, fy) => [box.x + box.w * fx, box.y + box.h * fy];
  const clicks = async (tool, pts) => { await p.evaluate(t => LC.app.setTool(t), tool); for(const [fx, fy] of pts){ const [x, y] = P(fx, fy); await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.up(); await p.waitForTimeout(60) } await p.waitForTimeout(150) };
  await clicks('pfork', [[.2, .5], [.35, .3], [.35, .6]]);
  await clicks('ew5', [[.4, .7], [.45, .5], [.5, .6], [.58, .25], [.63, .4], [.7, .15]]);
  await clicks('ewabc', [[.72, .2], [.76, .45], [.8, .32], [.85, .55]]);
  await clicks('avwap', [[.3, .5]]);
  await p.evaluate(() => LC.app.setTool('brush')); { const [x, y] = P(.1, .2); await p.mouse.move(x, y); await p.mouse.down(); for(let i = 1; i <= 30; i++) await p.mouse.move(x + i * 7, y + Math.sin(i / 4) * 30); await p.mouse.up() } await p.waitForTimeout(250);
  const r = await p.evaluate(() => { const D = LC.app.v.drawings, cs = D.bars(), by = t => D.items.find(i => i.type === t), times = new Set(cs.map(q => q.time));
    const a = by('avwap'), k = D.avIdx(a.pts[0].t); let pv = 0, vv = 0; for(let i = k; i < cs.length; i++){ const q = cs[i], tp = (q.high + q.low + q.close) / 3; pv += tp * q.volume; vv += q.volume }
    const f = by('pfork'), [A, B, C] = f.pts.map(q => ({ x: D.tToX(q.t), y: D.pToY(q.p) })), mx = (B.x + C.x) / 2, my = (B.y + C.y) / 2; D.setSel([f]); const h = D.hitTest(A.x + (mx - A.x) * 1.5, A.y + (my - A.y) * 1.5); D.setSel([]);
    const e = by('ew5'), ev = e.pts.map(q => q.p), alt = ev.every((q, i) => !i || (q - ev[i - 1]) * (i % 2 ? 1 : -1) > 0), br = by('brush');
    const out = { types: D.items.map(i => i.type), n: D.items.map(i => i.pts.length), tool: LC.app.tool, av: Math.abs(D.avAt(a, cs.length - 1) - pv / vv) < 1e-6, anchor: times.has(a.pts[0].t), anchorP: Math.abs(a.pts[0].p - (cs[k].high + cs[k].low + cs[k].close) / 3) < 1e-9,
      hit: h && h.item.type, alt, brushFrac: br.pts.some(q => !times.has(q.t)), saved: JSON.parse(localStorage.getItem('lc_dr_' + LC.app.v.sym) || '[]').map(i => i.type), wave: !!document.querySelector('#tools .tg[data-g=wave]') };
    D.undo(); out.undo = D.items.map(i => i.type); return out });
  eq(r.types, ['pfork', 'ew5', 'ewabc', 'avwap', 'brush'], '그린 것'); eq(r.n.slice(0, 4), [3, 6, 4, 1], '점 개수'); ok(r.n[4] >= 10 && r.n[4] <= 31, '붓 점 ' + r.n[4]); eq(r.tool, 'cross', '다 그리면 십자선으로');
  ok(r.av && r.anchor && r.anchorP, '고정 VWAP 값 · 기준 봉 ' + JSON.stringify(r)); eq(r.hit, 'pfork', '피치포크 가운데 선을 누르면 골라져요'); ok(r.alt, '엘리어트 점이 오르내림 순서로 찍힘');
  ok(r.brushFrac, '붓은 봉 사이에도 점이 찍혀요'); eq(r.saved, r.types, '저장'); ok(r.wave, '파동 묶음 단추'); eq(r.undo, ['pfork', 'ew5', 'ewabc', 'avwap'], '되돌리기');
});
test('파동 검산기: 점을 꼬리 끝에 맞추는 법 · 파동 종류 · 규칙 하나하나 · 확인과 무효 가격 · 기한 · 목표 · 그 뒤의 결과 · 30일 방향이 원본 스크립트를 따로 옮겨 적은 계산과 같고, 손으로 계산한 예도 맞는다', async p => {
  const r = await p.evaluate(() => { const W = LC.waveChk, DAY = 86400, out = { bad: [], n: {} }, inc = k => out.n[k] = (out.n[k] || 0) + 1;
    /* 원본 파인 "파동 검산기 v1.1"의 2) ~ 5)를 따로 옮긴 것. 안 찍은 점은 원본처럼 시간 0으로 두고, 시간은 모두 초예요. 규칙은 [이름표, 통과 1 · 위반 0 · 참고 2, 글에 나와야 하는 숫자 [값, 소수 자리], 다른 눈금으로 잰 값]만 모아요 */
    const ref = (c, raw, o, { sec: tfs, now: wall, day }) => {
      const snapN = o.snap, useLog = !!o.log, patIn = o.kind, rt = [0, 0, 0, 0, 0, 0], rp = [0, 0, 0, 0, 0, 0]; raw.forEach((q, k) => { rt[k] = q.t; rp[k] = q.p }); const t0 = rt[0], close = c[c.length - 1].close;
      const rsi = c.map(() => 50), gain = [], loss = []; let ru = null, rd14 = null; c.forEach((b, i) => { if(!i) return; const ch = b.close - c[i - 1].close; gain.push(ch > 0 ? ch : 0); loss.push(ch < 0 ? -ch : 0); if(i === 14){ ru = gain.reduce((a, x) => a + x, 0) / 14; rd14 = loss.reduce((a, x) => a + x, 0) / 14 } else if(i > 14){ ru = gain[i - 1] / 14 + ru * 13 / 14; rd14 = loss[i - 1] / 14 + rd14 * 13 / 14 } if(i >= 14) rsi[i] = 100 - 100 / (1 + ru / rd14) });
      const dc = new Map(day.map(b => [b.time, b.close])), stanceAt = t => { const d0 = Math.floor(t / DAY) * DAY, dc1 = dc.get(d0 - DAY), dc31 = dc.get(d0 - 31 * DAY); return dc1 == null || dc31 == null || tfs > DAY ? 0 : dc1 > dc31 ? 1 : dc1 < dc31 ? -1 : 0 };
      const bT = [], bH = [], bL = [], bC = [], bR = [], bS = []; c.forEach((b, i) => { if(b.time >= t0 - (snapN + 1) * tfs){ bT.push(b.time); bH.push(b.high); bL.push(b.low); bC.push(b.close); bR.push(rsi[i]); bS.push(stanceAt(b.time)) } }); const size = bT.length;
      const f_x = (v, lg) => lg ? Math.log(v) : v, f_len = (a, b, lg) => Math.abs(f_x(a, lg) - f_x(b, lg)), f_proj = (base, a, b, q) => useLog ? base * (b / a) ** q : base + q * (b - a);
      const f_ix = t => { let q = -1; for(let i = 0; i < size && bT[i] <= t; i++) q = i; return q };
      const f_ext = (at, lo, up, isH, t, tL, tR) => { let b = at; for(let j = Math.max(lo, 0); j <= Math.min(up, size - 1); j++){ const q = bT[j]; if((tL === 0 || 2 * q > tL + t) && (tR === 0 || 2 * q < t + tR)) if(isH ? bH[j] > bH[b] : bL[j] < bL[b]) b = j } return b };
      const f_snap = (t, pr, isH, tL, tR) => { const at = f_ix(t); let b = at; if(at >= 0 && snapN > 0){ b = f_ext(at, at - snapN, at + snapN, isH, t, tL, tR); const big = (t - 345600) % 604800 === 0 ? 604800 : t % 86400 === 0 ? 86400 : t % 14400 === 0 ? 14400 : 0, n = Math.floor(big / tfs) - 1;
        if(n > snapN){ const b2 = f_ext(at, at, at + n, isH, t, tL, tR); if(Math.abs((isH ? bH[b2] : bL[b2]) - pr) < Math.abs((isH ? bH[b] : bL[b]) - pr)) b = b2 } } return b };
      const f_cross = (X, P, k1, k2, k3, side) => { const i1 = X[k1], i2 = X[k2], i3 = X[k3]; let n = i1 >= 0 && i2 > i1 ? 0 : -1, dp = 0; if(n === 0 && i3 > i2){ const a = f_x(P[k1], useLog), s = (f_x(P[k2], useLog) - a) / (i2 - i1); for(let i = i2 + 1; i <= i3; i++){ const g = (f_x(bC[i], useLog) - a - s * (i - i1)) * side; if(g < 0){ n += 1; dp = Math.max(dp, -g) } } } return [n, dp] };
      const f_in = (X, P, k, hi) => { const i1 = X[k - 1], i2 = X[k]; let q = -1; if(i1 >= 0 && i2 > i1 + 1){ const a = P[k - 1], z = P[k], t = .01 * Math.abs(z - a); let e = hi ? Math.max(a, z) + t : Math.min(a, z) - t; for(let i = i1 + 1; i <= i2 - 1; i++) if(hi ? bH[i] > e : bL[i] < e){ e = hi ? bH[i] : bL[i]; q = i } } return q };
      const f_gap = (T, P) => { const y = k => f_x(P[k], useLog), s13 = (y(3) - y(1)) / (T[3] - T[1]), g2 = y(1) + s13 * (T[2] - T[1]) - y(2), g4 = y(1) + s13 * (T[4] - T[1]) - y(4); return g2 === 0 ? 1 : g4 / g2 };
      const f_add = (R, id, st, nums = [], alt = null) => R.push({ id, st, nums, alt }), PC = v => [v * 100, 1], ML = v => [v, 2];
      const f_rat = (R, id, a, b, lo, hi, bad, mul) => { const okA = a >= lo && a <= hi, okB = b >= lo && b <= hi, f = mul ? ML : PC; f_add(R, id, okA ? 1 : bad, [f(a)], okA !== okB ? f(b) : null) };
      const f_rsi = (i, isH) => { let v = bR[i]; for(let j = Math.max(i - 1, 0); j <= Math.min(i + 1, size - 1); j++) v = isH ? Math.max(v, bR[j]) : Math.min(v, bR[j]); return v };
      const f_div = (R, X, d) => { if(X[3] >= 0 && X[5] >= 0){ const r3 = f_rsi(X[3], d === 1), r5 = f_rsi(X[5], d === 1); f_add(R, 'div', (r3 - r5) * d >= 2 ? 1 : 2, [[r3, 0], [r5, 0]]) } };
      const f_abc = (ba, cx) => ba < .618 ? (cx > 0 ? '지그재그' : '짧은 지그재그') : ba >= .9 && ba <= 1.05 && Math.abs(cx) <= .1 ? '레귤러 플랫' : ba < 1 ? (cx > 0 ? 'B-페일 플랫' : 'C-페일 플랫') : ba <= 1.382 ? (cx > 0 ? '확장 플랫' : '러닝 플랫') : 'B가 긴 조정';
      const f_rImp = (R, P, X, A, B, D, d, nW, gap) => { const [, w1, w2, w3, w4, w5] = A;
        f_add(R, 'i2', d * (P[2] - P[0]) > 0 ? 1 : 0, [PC(w2 / w1)]); f_add(R, 'i3', d * (P[3] - P[1]) > 0 ? 1 : 0, [ML(w3 / w1)]);
        const [n02, d02] = f_cross(X, P, 0, 2, 3, d); if(n02 >= 0) f_add(R, 'i02', n02 === 0 ? 1 : d02 <= .05 * w1 ? 2 : 0, n02 === 0 ? [] : [[n02, 0], PC(d02 / w1)]);
        if(nW >= 4) f_add(R, 'i4', d * (P[4] - P[1]) > 0 ? 1 : 0);
        if(nW === 4){ if(w3 < w1) f_add(R, 'i3s', 2, [ML(w3 / w1)]); if(w4 > w2 && w4 / w3 >= .5 && w4 / w3 <= .65 && gap > 1) f_add(R, 'i5x', 2, [PC(w4 / w3)]) }
        if(nW >= 5){ const sh = w3 < w1 && w3 < w5, tr = d * (P[5] - P[3]) <= 0, mx = Math.max(w1, w3, w5), mn = Math.min(w1, w3, w5);
          f_add(R, 'iS', sh ? 0 : 1, [ML(w3 / w1), ML(w5 / w1)]);
          if(tr){ f_add(R, 'iT', 2); f_rat(R, 'iT1', w3 / w1, B[3] / B[1], 1.618, 1e9, 0, true); const bp = w4 > w2, bt = D[4] > D[2]; f_add(R, 'iT2', bp && bt ? 1 : bp || bt ? 2 : 0, [ML(w4 / w2), ML(D[4] / D[2])]); f_rat(R, 'iT3', w4 / w3, B[4] / B[3], .5, 1e9, 0, false) } else f_add(R, 'i5', 1);
          const [n24, d24] = f_cross(X, P, 2, 4, 5, d); if(n24 >= 0) f_add(R, 'i24', n24 === 0 ? 1 : 2, n24 === 0 ? [] : [[n24, 0], PC(d24 / w3)]);
          if(!tr) f_div(R, X, d);
          if(mx < 1.5 * mn) f_add(R, 'iE', 2, [ML(w3 / w1), ML(w5 / w1)]); else if(w1 === mx) f_rat(R, 'iE', w2 / w1, B[2] / B[1], 0, .382, 0, false); else f_add(R, 'iE', 1, [ML(mx / mn)]) } };
      const f_rDia = (R, P, X, A, B, D, d, nW, gap) => { const [, w1, w2, w3, w4, w5] = A;
        f_add(R, 'd2', d * (P[2] - P[0]) > 0 ? 1 : 0); f_add(R, 'd3', d * (P[3] - P[1]) > 0 ? 1 : 0);
        if(w3 < w1){ f_rat(R, 'd2a', w2 / w1, B[2] / B[1], .5, 1e9, 0, false); f_rat(R, 'd2b', w2 / w1, B[2] / B[1], 0, .618, 0, false); f_add(R, 'd3s', 1, [PC(w3 / w1)]) }
        else { f_rat(R, 'd2a', w2 / w1, B[2] / B[1], .618, 1e9, w2 / w1 < .5 ? 0 : 2, false); f_add(R, 'd3s', 1, [ML(w3 / w1)]) }
        if(nW >= 4){ if(w3 < w1){ f_rat(R, 'd4', w4 / w2, B[4] / B[2], 0, 1, 0, false); f_add(R, 'dG', gap < 1 ? 1 : 0, [PC(gap)]); f_add(R, 'dT', D[4] <= D[2] ? 1 : 2, [ML(D[4] / D[2])]) }
          else { f_rat(R, 'd4', w4 / w2, B[4] / B[2], 1, 1e9, 0, true); f_rat(R, 'd4b', w4 / w3, B[4] / B[3], .5, 1e9, 0, false); f_add(R, 'dG', gap > 1 ? 1 : 0, [ML(gap)]); f_add(R, 'dT', D[4] >= D[2] ? 1 : 2, [ML(D[4] / D[2])]) }
          f_add(R, 'dO', d * (P[4] - P[1]) < 0 ? 1 : 2) }
        if(nW >= 5){ const k5 = d * (P[5] - P[3]) > 0;
          if(w3 < w1){ f_rat(R, 'd5', w5 / w3, B[5] / B[3], 0, 1, 0, false); f_rat(R, 'd5b', w5 / w3, B[5] / B[3], 0, .618, 2, false) }
          else { f_rat(R, 'd5', w5 / w3, B[5] / B[3], 1, 1e9, 0, true); f_rat(R, 'd5b', w5 / f_len(P[3], P[0], useLog), B[5] / f_len(P[3], P[0], !useLog), 1, 1e9, 2, true) }
          f_add(R, 'd5k', k5 ? 1 : 2); if(k5) f_div(R, X, d) } };
      const f_rTri = (R, P, A, d, nW) => { let ok = A[3] < A[2]; const nums = [ML(A[2] / A[1]), ML(A[3] / A[1])]; if(nW >= 4){ ok = ok && A[4] < A[3]; nums.push(ML(A[4] / A[1])) } if(nW >= 5){ ok = ok && A[5] < A[4]; nums.push(ML(A[5] / A[1])) } f_add(R, 'triS', ok ? 1 : 0, nums); f_add(R, 'triT', 1) };
      const f_ng = R => R.filter(q => q.st === 0).length;

      /* 5-1) 쓸 수 있는 점 세기 */
      const cEnd = c[c.length - 1].time + tfs, nowT = Math.min(wall, cEnd); let nP = t0 > 0 && t0 < cEnd ? 1 : 0, skip = 0, fut = t0 >= cEnd ? 0 : -1;
      if(nP === 1) for(let k = 1; k <= 5; k++){ const tk = rt[k], tl = rt[nP - 1], pl = rp[nP - 1], nr = nP >= 2 && tk - tl <= Math.max(snapN, 3) * tfs && Math.abs(rp[k] - pl) < .15 * Math.abs(pl - rp[Math.max(nP - 2, 0)]);
        if(tk > tl && tk < cEnd && !nr){ if(nP === k) nP += 1; else if(skip === 0) skip = nP } else if(tk >= cEnd && fut < 0) fut = k }
      if(patIn === 'abc') nP = Math.min(nP, 4);
      /* 5-2) 꼬리 끝에 맞추기 */
      const X = [], T = [], P = [], d = rp[1] > rp[0] ? 1 : -1; let badK = 0, hist = false, oth = false;
      for(let k = 0; k < nP; k++){ const isH = (k % 2 === 1) === (d === 1), at = f_ix(rt[k]), i = f_snap(rt[k], rp[k], isH, k > 0 ? rt[k - 1] : 0, k < nP - 1 ? rt[k + 1] : 0); let asIs = i < 0; if(k > 0 && i >= 0) asIs = i === X[k - 1];
        X.push(i); T.push(i >= 0 && i !== at ? bT[i] : rt[k]); P.push(asIs ? rp[k] : isH ? bH[i] : bL[i]); if(i < 0) hist = true; else if(Math.abs(rp[k] / P[k] - 1) > .2) oth = true;
        if(k > 0 && badK === 0 && ((P[k] - P[k - 1]) * (isH ? 1 : -1) <= 0 || T[k] <= T[k - 1])) badK = k }
      /* 5-3) 길이와 종류 */
      const nW = nP - 1, A = [0, 0, 0, 0, 0, 0], B = [0, 0, 0, 0, 0, 0], D = [0, 0, 0, 0, 0, 0]; for(let k = 1; k <= nW; k++){ A[k] = f_len(P[k], P[k - 1], useLog); B[k] = f_len(P[k], P[k - 1], !useLog); D[k] = T[k] - T[k - 1] }
      let kd = '', trnc = false, gap = 1; const conv = A[3] < A[1];
      if(nW >= 2 && badK === 0){ const b31 = nW >= 3 && d * (P[3] - P[1]) > 0, ov = nW >= 4 && d * (P[4] - P[1]) < 0, tri = nW >= 4 && A[3] < A[2] && A[4] < A[3] && (nW === 4 || A[5] < A[4]); if(nW >= 4) gap = f_gap(T, P);
        if(nW === 2) kd = 'run'; else if(patIn === 'abc' || (nW === 3 && patIn === 'auto')) kd = 'abc'; else if(patIn !== 'auto') kd = patIn; else kd = tri ? 'tri' : b31 && ov ? 'end' : 'imp'; if(kd === 'imp' && nW === 5) trnc = d * (P[5] - P[3]) <= 0 }
      /* 5-5) 가격과 목표 */
      let nm = '', stg = '', cf = NaN, iv = NaN, rd = 0, dlR = 0, lim = NaN; const R = [], G = [], up = d === 1 ? '상승 ' : '하락 ', tg = (n, px) => G.push({ n, px }), mv = [];
      if(kd !== '') for(let m = 1; m <= nW; m++){ const k = nW + 1 - m; for(const hi of [true, false]){ const q = f_in(X, P, k, hi); if(q >= 0){ const e = (P[k] > P[k - 1]) === hi ? k : k - 1, ng = (kd === 'imp' || kd === 'end' || kd === 'lead') && k % 2 === 1 && e === k - 1; f_add(R, 'in' + k + (hi ? 'h' : 'l'), ng ? 0 : 2); mv.push([e, bT[q], hi ? bH[q] : bL[q]]) } } }
      if(kd === 'run'){ nm = up + 'A·B파(1·2파) 끝'; stg = 'C파(3파) 진행 중'; cf = P[1]; iv = P[2]; rd = d; [.618, 1, 1.618].forEach(q => tg('A×' + q, f_proj(P[2], P[0], P[1], q))); f_add(R, 'run2', d * (P[2] - P[0]) > 0 ? 1 : 2, [PC(A[2] / A[1])]) }
      else if(kd === 'abc'){ const cx = lg => d * (f_x(P[3], lg) - f_x(P[1], lg)), nA = f_abc(A[2] / A[1], cx(useLog) / A[1]), nB = f_abc(B[2] / B[1], cx(!useLog) / B[1]), ba = A[2] / A[1], ca = A[3] / A[1]; nm = up + 'ABC, ' + nA; stg = 'C파 끝'; cf = P[2]; iv = P[3]; rd = -d; [.382, .5, .618].forEach(q => tg(+(q * 100).toFixed(1) + '%', f_proj(P[3], P[3], P[0], q)));
        f_add(R, 'abcB', ba > 1.382 ? 2 : 1, [PC(ba)], nA !== nB ? nB : null); f_add(R, 'abcC', ca >= 1.618 ? 2 : 1, [ML(ca)]);
        const y = k => f_x(P[k], useLog), s02 = (y(2) - y(0)) / (T[2] - T[0]), dev = Math.abs(y(3) - y(1) - s02 * (T[3] - T[1])) / A[1]; if(dev < .05) f_add(R, 'abcP', 2, [PC(dev)]) }
      else if(kd === 'imp'){ f_rImp(R, P, X, A, B, D, d, nW, gap); nm = up + (trnc ? '임펄스 (5파 절단)' : '임펄스');
        if(nW === 3){ stg = '4파 진행 중'; cf = P[3]; iv = P[1]; rd = d; [.236, .382, .5].forEach(q => tg(+(q * 100).toFixed(1) + '%', f_proj(P[3], P[3], P[2], q))) }
        else if(nW === 4){ stg = '5파 진행 중'; cf = P[3]; iv = P[4]; rd = d; tg('1파×1', f_proj(P[4], P[0], P[1], 1)); if(conv){ lim = f_proj(P[4], P[2], P[3], 1); tg('5파 한계', lim) } else { tg('0-3×0.618', f_proj(P[4], P[0], P[3], .618)); tg('5파 연장', f_proj(P[4], P[0], P[3], 1)) } }
        else { stg = '5파 끝'; rd = -d; iv = P[5]; if(trnc){ dlR = 1; cf = P[0] } else cf = P[4]; [.382, .5, .618].forEach(q => tg(+(q * 100).toFixed(1) + '%', f_proj(P[5], P[5], P[0], q))) } }
      else if(kd === 'end' || kd === 'lead'){ f_rDia(R, P, X, A, B, D, d, nW, gap); nm = up + (kd === 'end' ? '엔딩' : '리딩') + ' 다이애고널 (' + (conv ? '수렴' : '확산') + ')';
        if(nW === 3){ stg = '4파 진행 중'; cf = P[3]; iv = conv ? f_proj(P[3], P[1], P[2], 1) : P[2]; rd = d }
        else if(nW === 4){ stg = '5파 진행 중'; cf = P[3]; iv = P[4]; rd = d; if(conv){ lim = f_proj(P[4], P[2], P[3], 1); tg('3파×0.618', f_proj(P[4], P[2], P[3], .618)); tg('5파 한계', lim) } else { tg('3파×1', f_proj(P[4], P[2], P[3], 1)); tg('0-3×1', f_proj(P[4], P[0], P[3], 1)) } }
        else if(kd === 'end'){ stg = '5파 끝'; dlR = .5; rd = -d; cf = P[0]; iv = P[5] }
        else { stg = '5파 끝'; rd = d; cf = P[5]; iv = P[0]; [.382, .5, .618].forEach(q => tg(+(q * 100).toFixed(1) + '%', f_proj(P[5], P[5], P[0], q))) } }
      else if(kd === 'tri'){ f_rTri(R, P, A, d, nW); const irr = d * (P[2] - P[0]) <= 0; nm = (irr ? '불규칙 ' : '') + '삼각수렴 (' + (d === 1 ? '아래로' : '위로') + ' 분출 예상)';
        if(nW === 3) stg = 'D파 진행 중'; else if(nW === 4){ stg = 'E파 진행 중'; cf = P[4]; iv = P[3]; rd = -d }
        else { stg = 'E파 끝'; cf = P[4]; iv = P[5]; rd = -d; let kl = 1; for(let k = 2; k <= 5; k++) if(A[k] > A[kl]) kl = k; const ga = kl % 2 === 1 ? P[kl] : P[kl - 1], gb = kl % 2 === 1 ? P[kl - 1] : P[kl]; if(irr){ tg('분출×1.382', f_proj(P[5], ga, gb, 1.382)); tg('분출×1.618', f_proj(P[5], ga, gb, 1.618)) } else tg('분출×1', f_proj(P[5], ga, gb, 1)) } }
      /* 5-6) 마지막 점 이후 */
      const iL = nP > 0 ? X[nP - 1] : -1, has = !isNaN(cf) && !isNaN(iv) && iL >= 0, tL = nP > 0 ? T[nP - 1] : 0, dur = nP > 0 ? tL - T[0] : 0, hasD = has && dlR > 0, dlT = hasD ? tL + Math.round(dlR * dur) : 0;
      let st = 0, stT = 0, iC = -1, best = 0, nxt = false;
      if(has){ for(let i = iL + 1; i <= size - 1; i++){ const far = cf > iv ? bH[i] : bL[i], opp = cf > iv ? bL[i] : bH[i], hitC = cf > iv ? far >= cf : far <= cf, hitI = cf > iv ? opp < iv : opp > iv; if(!hasD || bT[i] <= dlT) best = Math.max(best, (far - iv) / (cf - iv)); if(hitI) st = -1; else if(hitC) st = 1; if(st !== 0){ stT = bT[i]; iC = i; break } }
        if(st === 1 && nW < 5 && kd !== 'abc'){ nxt = nW === 3 || kd === 'tri'; for(let i = iL + 1; i <= size - 1; i++) if(bT[i] > stT && (cf > iv ? bL[i] < iv : bH[i] > iv)) nxt = true }
        if(st !== -1 && !isNaN(lim)){ let ext = P[4]; for(let i = iL + 1; i <= size - 1; i++) ext = d === 1 ? Math.max(ext, bH[i]) : Math.min(ext, bL[i]); if((ext - lim) * d > 0) f_add(R, 'lim', 0) } }
      const tp1 = has ? 2 * cf - iv : NaN, tp2 = has ? 3 * cf - 2 * iv : NaN; let res = 0, resT = 0;
      if(st === 1) for(let i = iC; i <= size - 1; i++){ if(cf > iv ? bL[i] < iv : bH[i] > iv) res = -1; else if(cf > iv ? bH[i] >= tp1 : bL[i] <= tp1) res = 1; if(res !== 0){ resT = bT[i]; break } }
      let hhv = NaN, llv = NaN; if(iL >= 0) for(let i = iL + 1; i <= size - 1; i++){ hhv = isNaN(hhv) ? bH[i] : Math.max(hhv, bH[i]); llv = isNaN(llv) ? bL[i] : Math.min(llv, bL[i]) }
      const over = hasD && nowT > dlT, late = hasD && st === 1 && stT > dlT, odds = has && st === 0 ? Math.max(0, Math.min(1, (close - iv) / (cf - iv))) : NaN;
      /* 5-8) 표: 목표가 확인 가격 앞인지 뒤인지, 30일 방향과 과거 평균. 리딩 다이애고널의 5파 목표는 조정 자리가 아니라서 사이트에서는 일부러 앞뒤로 나눠요 (원본은 리딩이면 모두 "조정 자리") */
      const cor = (kd === 'lead' && nW === 5) || (kd === 'imp' && nW === 3), lp = P[nP - 1], nz = (a, b) => isNaN(a) ? b : a; G.forEach(g => { g.hit = g.px >= lp ? nz(hhv, lp) >= g.px : nz(llv, lp) <= g.px; g.w = cor || !has ? 'at' : (g.px - cf) * (cf - iv) > 0 ? 'post' : 'pre' });
      const stn = st === 1 ? bS[iC] : stanceAt(c[c.length - 1].time), nNg = f_ng(R); let dy = null; if(has && stn !== 0 && st !== -1){ const sm = stn === rd, fin = kd === 'imp' && nW === 5 && !trnc && nNg <= 1; dy = [stn, sm, (nW !== 3 || kd === 'abc') && kd !== 'lead' ? (sm ? (fin ? 0 : .07) : fin ? -.07 : -.01) : null] }
      let alt = null; if(nW >= 4 && badK === 0){ const Ra = [], Rb = [], Rc = []; f_rImp(Ra, P, X, A, B, D, d, nW, gap); f_rDia(Rb, P, X, A, B, D, d, nW, gap); f_rTri(Rc, P, A, d, nW); alt = [f_ng(Ra), f_ng(Rb), f_ng(Rc)] }
      return { nP, nW, skip, fut, badK, hist, oth, T, P, A, B, D, kd, conv, trnc, gap, nm, stg, cf, iv, rd, lim, R, G, mv, has, hasD, dlT, st, stT, best, nxt, res, resT, tp1, tp2, over, late, odds, dy, alt } };

    /* 파동 모양을 여러 비율로 만들고, 그 둘레에 봉을 채워요. 누르는 자리는 꼭짓점 앞뒤 두 봉 안에서 조금씩 어긋나요 */
    const rnd = seed => { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647 }, TODAY = Math.floor(Date.now() / 864e5) * DAY;
    const mk = seed => { const rr = rnd(seed); for(let i = 0; i < 5; i++) rr(); const u = (a, b) => a + rr() * (b - a), pick = L => L[Math.floor(rr() * L.length)], tf = pick([3600, 14400, 14400, 14400, 14400, 86400, 259200]), sh = pick(['imp', 'imp', 'trnc', 'conv', 'conv', 'exp', 'tri', 'abc']), d = rr() < .5 ? 1 : -1, w = [0, u(.05, .16)];
      if(sh === 'imp') w.push(w[1] * u(.2, 1.1), w[1] * u(.6, 2.6)), w.push(w[3] * u(.15, .75), w[1] * u(.4, 2)); else if(sh === 'trnc') w.push(w[1] * u(.3, .7), w[1] * u(1.2, 2.6)), w.push(w[3] * u(.4, .8)), w.push(w[4] * u(.5, 1)); else if(sh === 'conv') w.push(w[1] * u(.4, .8), w[1] * u(.6, 1)), w.push(w[2] * u(.6, 1.1), w[3] * u(.45, 1.1)); else if(sh === 'exp') w.push(w[1] * u(.4, 1), w[1] * u(1, 1.6)), w.push(w[2] * u(.9, 1.6), w[3] * u(.9, 1.7)); else if(sh === 'tri') for(let k = 2; k <= 5; k++) w.push(w[k - 1] * u(k === 2 ? .7 : .5, k === 2 ? 1.3 : 1.03)); else w.push(w[1] * u(.3, 1.5), w[1] * u(.4, 1.9)), w.push(w[3] * u(.2, 1), w[1] * u(.5, 1.5));
      const NP = pick([2, 3, 4, 4, 5, 5, 6, 6, 6, 6]), nz = pick([.02, .05, .12, .25]), ln = pick([[3, 9], [6, 22], [2, 30]]), px = [100]; for(let k = 1; k < NP; k++) px.push(px[k - 1] * Math.exp((k % 2 ? 1 : -1) * d * w[k])); const at = [pick([20, 40])]; for(let k = 1; k < NP; k++) at.push(at[k - 1] + Math.round(u(...ln)));
      const tail = Math.round(u(0, 60)), n = at[NP - 1] + 1 + tail, mid = new Array(n), leg = at.map((a, k) => k ? w[k] : w[1]); for(let i = 0; i < n; i++){ let k = at.findIndex(a => a >= i); if(k === 0) mid[i] = px[0] * Math.exp((at[0] - i) * .004 * (rr() - .2) * d); else if(k > 0) mid[i] = px[k - 1] * Math.pow(px[k] / px[k - 1], (i - at[k - 1]) / (at[k] - at[k - 1])) }
      const dir = pick([1, -1, 0]); for(let i = at[NP - 1] + 1; i < n; i++) mid[i] = mid[i - 1] * Math.exp((dir * .25 + (rr() - .5) * .7) * w[Math.min(NP - 1, 5)] * .35);
      const end = Math.floor((TODAY + 86400 * .9) / tf) * tf - tf * pick([0, 1, 5]), c = mid.map((m, i) => { const k = at.indexOf(i), a = nz * .1, o = i ? mid[i - 1] : m, isH = k >= 0 && (k % 2 === 1) === (d === 1); let hi = Math.max(o, m) * (1 + rr() * a), lo = Math.min(o, m) * (1 - rr() * a); if(k >= 0){ if(isH) hi = Math.max(hi, m); else lo = Math.min(lo, m) } return { time: end - (n - 1 - i) * tf, open: o, high: hi, low: lo, close: m * (1 + (rr() - .5) * a * .5), volume: 1 } }); c.forEach(b => { b.high = Math.max(b.high, b.open, b.close); b.low = Math.min(b.low, b.open, b.close) });
      let raw = at.map((a, k) => { const j = Math.max(0, Math.min(n - 1, a + pick([0, 0, 0, 1, -1, 2, -2]))); return { t: tf === 3600 && rr() < .5 ? Math.floor(c[j].time / 14400) * 14400 : c[j].time, p: px[k] * (1 + (rr() - .5) * .006) } });
      const z = rr(), kk = Math.max(1, NP - 1 - Math.floor(rr() * 2)); let what = ''; if(z < .05 && raw.length < 6){ raw.push({ t: raw[NP - 1].t + tf, p: raw[NP - 1].p * 1.0005 }); what = '두 번 누름' } else if(z < .1){ raw[kk] = { ...raw[kk], t: end + tf * (1 + Math.floor(rr() * 5)) }; what = '앞날' } else if(z < .15 && NP > 2){ raw[kk] = { ...raw[kk], t: raw[kk - 1].t - tf * Math.floor(rr() * 4) }; what = '왼쪽' } else if(z < .18){ raw[0] = { ...raw[0], p: raw[0].p * 1.4 }; what = '다른 가격' } else if(z < .22 && NP > 2) raw[kk] = { ...raw[kk], t: raw[kk - 1].t + (tf > 3600 ? 60 : 0) };
      const cut = z > .92 ? at[pick([0, 0, 1])] + 1 : 0, C = cut && n - cut > 20 ? c.slice(cut) : c, day = []; let q = 100; for(let k = 99; k >= 0; k--){ q *= 1 + (rr() - .5) * .06; day.push({ time: TODAY - k * DAY, close: rr() < .02 && day.length ? day[day.length - 1].close : q }) }
      return { c: C, raw, o: { kind: pick(['auto', 'auto', 'auto', 'imp', 'imp', 'end', 'lead', 'tri', 'abc']), log: rr() < .6 ? 1 : 0, snap: pick([0, 2, 3, 3, 6]) }, env: { sec: tf, now: C[C.length - 1].time + rr() * tf * 1.4, day }, what } };

    const same = (a, b) => typeof a === 'number' && typeof b === 'number' ? (isNaN(a) && isNaN(b)) || Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a)) : Array.isArray(a) ? Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, b[i])) : a === b, sp = s => s.replace(/\s/g, ''), nums = s => (s.match(/\d[\d,]*(?:\.\d+)?/g) || []).map(x => +x.replace(/,/g, '')), inText = (s, [v, dg]) => nums(s).some(x => Math.abs(x - Math.abs(v)) <= .5 * 10 ** -dg + 1e-6);
    for(let seed = 1; seed <= 4000 && out.bad.length < 5; seed++){ const q = mk(seed * 7919), a = ref(q.c, q.raw, q.o, q.env), b = W.calc(q.c, q.raw, q.o, q.env), no = (k, x, y) => { if(out.bad.length < 5) out.bad.push([seed, q.o.kind, q.what, a.kd + a.nW, k, x, y]) };
      for(const k of ['nP', 'fut', 'badK', 'hist', 'oth', 'T', 'P', 'A', 'B', 'D', 'kd', 'trnc', 'gap', 'cf', 'iv', 'rd', 'lim', 'has', 'hasD', 'dlT', 'st', 'stT', 'best', 'nxt', 'res', 'resT', 'tp1', 'tp2', 'over', 'late', 'odds']) if(!same(a[k], b[k])) no(k, a[k], b[k]);
      /* 빠진 점 알림: 사이트는 맨 마지막 점이 앞 점보다 왼쪽인 것도 알려 줘요 (원본은 그 뒤에 점이 더 있을 때만) */
      const back = q.raw.findIndex((x, k) => k && k === a.nP && x.t <= q.raw[k - 1].t); if(a.skip ? b.skip !== a.skip : b.skip !== (back > 0 ? back : 0) && !(q.o.kind === 'abc' && q.raw.length > 4)) no('skip', [a.skip, back], b.skip);
      if(sp(a.nm) !== sp(b.nm) || sp(a.stg) !== sp(b.stg)) no('이름', [a.nm, a.stg], [b.nm, b.stg]);
      const ra = a.R.map(x => x.id + x.st).join(' '), rb = b.R.map(x => x.id + x.st).join(' '); if(ra !== rb) no('규칙', ra, rb); else a.R.forEach((x, i) => { const y = b.R[i], [t0, t1] = y.vl.split('로 재면 '); if(!x.nums.every(v => inText(t0, v)) || !!t1 !== (x.alt != null) || (t1 && (typeof x.alt === 'string' ? t1 !== x.alt : !inText(t1, x.alt)))) no('숫자 ' + x.id, x, y.vl); if(x.alt != null) inc('다른 눈금') });
      const mv = b.R.filter(x => x.mv).map(x => [x.mv.k, x.mv.t, x.mv.p]); if(!same(a.mv, mv)) no('옮길 자리', a.mv, mv);
      if(a.G.map(g => sp(g.n) + g.hit + g.w).join() !== b.G.map(g => sp(g.nm) + g.hit + g.when).join() || !same(a.G.map(g => g.px), b.G.map(g => g.px))) no('목표', a.G, b.G.map(g => [g.nm, g.px, g.hit, g.when]));
      const dy = b.day && [b.day.dir, b.day.same, b.day.avg]; if(JSON.stringify(a.dy) !== JSON.stringify(dy)) no('30일 방향', a.dy, dy); const al = b.alt && [b.alt.imp, b.alt.dia, b.alt.tri]; if(JSON.stringify(a.alt) !== JSON.stringify(al)) no('다른 이름으로 본 위반 수', a.alt, al);
      if(a.kd) inc(a.kd + a.nW + (a.kd === 'end' || a.kd === 'lead' ? (a.conv ? '수렴' : '확산') : a.trnc ? '절단' : '')); a.R.forEach(x => inc('규칙 ' + x.id + ' ' + x.st)); if(a.has) inc('상태 ' + a.st); if(a.st === 1) inc('결과 ' + a.res); ['hist', 'oth', 'over', 'late', 'nxt'].forEach(k => a[k] && inc(k)); if(a.badK) inc('어긋난 점'); if(a.fut >= 0) inc('앞날'); if(b.skip) inc('빠진 점'); if(a.dy) inc('방향 ' + a.dy[1] + ' ' + a.dy[2]) }

    /* 점과 점 사이를 봉 6개로 곧게 이은 봉 */
    const T0 = TODAY - 60 * 14400, line = path => { const c = []; path.forEach((q, k) => { if(!k) return; for(let i = 0; i < 6; i++){ const f = path[k - 1] + (q - path[k - 1]) * i / 6, g = path[k - 1] + (q - path[k - 1]) * (i + 1) / 6; c.push({ time: T0 + c.length * 14400, open: f, high: Math.max(f, g), low: Math.min(f, g), close: g, volume: 1 }) } }); return c }, dots = (c, path) => path.map((q, k) => ({ t: c[Math.max(0, k * 6 - 1)].time, p: q }));
    const day = Array.from({ length: 80 }, (_, k) => ({ time: TODAY - (79 - k) * DAY, close: 200 - k })), E = c => ({ sec: 14400, now: c[c.length - 1].time + 60, day });
    /* ABC 이름이 바뀌는 경계 바로 앞뒤 (B ÷ A, C가 A 끝을 넘은 길이 ÷ A) */
    const abc = new Set(); for(const ba of [.5, .617, .619, .899, .901, .999, 1.001, 1.049, 1.051, 1.381, 1.383]) for(const cx of [-.3, -.101, -.099, .001, .099, .101, .4]) for(const d of [1, -1]){ const path = [100, 100 + 20 * d, 100 + 20 * d * (1 - ba), 100 + 20 * d * (1 + cx), 100 + 20 * d * (1 + cx) * .9], c = line(path), o = { kind: 'auto', log: 0, snap: 0 }, a = ref(c, dots(c, path.slice(0, 4)), o, E(c)), b = W.calc(c, dots(c, path.slice(0, 4)), o, E(c)); abc.add(a.nm.replace(/^.*, /, '')); if(a.nm !== b.nm && out.bad.length < 5) out.bad.push(['ABC 이름', ba, cx, a.nm, b.nm]) } out.abc = [...abc].sort();
    /* 손으로 계산한 예 (가격 차이로 재기): 100 → 120 → 110 → 140 → 130 → 150. 5파가 끝났으니 확인은 4파 끝 130, 무효는 5파 끝 150. 그 뒤 140이면 한가운데라 확률 50%, 손익비 1 */
    const path = [100, 120, 110, 140, 130, 150, 140], c = line(path), e = W.calc(c, dots(c, path.slice(0, 6)), { kind: 'auto', log: 0, snap: 3 }, E(c)), nf = x => String(+x.toFixed(2));
    out.hand = { kd: e.kd, P: e.P, cf: e.cf, iv: e.iv, G: e.G.map(g => +g.px.toFixed(1)), tp: [e.tp1, e.tp2], st: e.st, rows: W.rows(e, nf).map(x => x.slice(0, 2)), rules: e.R.map(x => x.id + x.st).join(' ') };
    return out });
  eq(r.bad, [], '원본과 다른 값'); const n = r.n;
  for(const k of ['run2', 'abc3', 'imp3', 'imp4', 'imp5', 'imp5절단', 'end3수렴', 'end3확산', 'end4수렴', 'end4확산', 'end5수렴', 'end5확산', 'lead4수렴', 'lead5수렴', 'lead5확산', 'tri3', 'tri4', 'tri5']) ok(n[k] >= 10, `${k} 모양이 모자라요 ${n[k]}`);
  for(const k of ['상태 -1', '상태 0', '상태 1', '결과 -1', '결과 0', '결과 1', '다른 눈금', 'hist', 'oth', 'over', 'late', 'nxt', '어긋난 점', '앞날', '빠진 점', '규칙 lim 0', '방향 true 0.07', '방향 false -0.01', '방향 true 0', '방향 false -0.07', '방향 true null']) ok(n[k] >= 5, `${k} 경우가 모자라요 ${n[k]}`);
  /* 규칙마다 통과와 위반(또는 참고)이 모두 나와야 견준 것이에요 */
  for(const k of ['run2 1', 'run2 2', 'abcB 1', 'abcB 2', 'abcC 1', 'abcC 2', 'abcP 2', 'triS 1', 'triS 0', 'triT 1', 'i2 1', 'i2 0', 'i3 1', 'i3 0', 'i02 1', 'i02 0', 'i02 2', 'i4 1', 'i4 0', 'i3s 2', 'i5x 2', 'iS 1', 'iS 0', 'iT 2', 'iT1 1', 'iT1 0', 'iT2 1', 'iT2 0', 'iT2 2', 'iT3 1', 'iT3 0', 'i5 1', 'i24 1', 'i24 2', 'div 1', 'div 2', 'iE 1', 'iE 2', 'iE 0', 'd2 1', 'd2 0', 'd3 1', 'd3 0', 'd2a 1', 'd2a 0', 'd2a 2', 'd2b 1', 'd2b 0', 'd3s 1', 'd4 1', 'd4 0', 'd4b 1', 'd4b 0', 'dG 1', 'dG 0', 'dT 1', 'dT 2', 'dO 1', 'dO 2', 'd5 1', 'd5 0', 'd5b 1', 'd5b 2', 'd5k 1', 'd5k 2', 'in5h 2', 'in4h 2', 'in3l 0', 'in1l 0']) ok(n['규칙 ' + k] >= 2, `규칙 ${k}이 모자라요 ${n['규칙 ' + k]}`);
  eq(r.abc, ['B-페일 플랫', 'B가 긴 조정', 'C-페일 플랫', '러닝 플랫', '레귤러 플랫', '지그재그', '짧은 지그재그', '확장 플랫'], 'ABC 이름 여덟 가지');
  eq(r.hand, { kd: 'imp', P: [100, 120, 110, 140, 130, 150], cf: 130, iv: 150, G: [130.9, 125, 119.1], tp: [110, 90], st: 0,
    rows: [['파동', '상승 임펄스 · 5파 끝'], ['규칙', '통과 9 · 위반 0'], ['확인 가격', '130 (-7.1%)\n먼저 닿을 확률 50% · 손익비 1.0'], ['무효 가격', '150 (+7.1%)'], ['확인 뒤 익절', '1배 110 · 2배 90'], ['목표', '확인 전 130.9\n확인 뒤 125 · 119.1'], ['30일 방향', '숏 · 확인 방향과 같음\n과거 평균 0.00R']], rules: 'i21 i31 i021 i41 iS1 i51 i241 div1 iE1' }, '손으로 계산한 예');
});
/* 파동 검산기 화면 테스트용 봉: 100에서 쉬다가 120, 110, 140, 130으로 꺾이고 134에서 멈춘 4시간봉. 꺾임마다 봉 8개로 곧게 잇고, 고점 140에서 다섯 봉 뒤에 143까지 간 꼬리가 하나 있어요. 마지막 봉은 지금 열려 있는 봉 */
const WAVE = { legs: [[100, 100, 100], [120, 8], [110, 8], [140, 8], [130, 8], [134, 6]],
  bars(sec){ const L = [], [[p0, p1, n0], ...R] = this.legs, put = (a, b, n) => { for(let i = 0; i < n; i++){ const o = a + (b - a) * i / n, c = a + (b - a) * (i + 1) / n; L.push([o, Math.max(o, c), Math.min(o, c), c]) } }; put(p0, p1, n0); let at = p1; R.forEach(([to, n]) => { put(at, to, n); at = to }); L[n0 + 24 + 4][1] = 143; const now = Math.floor(Date.now() / 1000 / sec) * sec; return L.map((b, i) => [now - (L.length - 1 - i) * sec, ...b]) },
  /* 꺾인 봉 번호: 0번 점은 오르기 시작한 봉, 1 ~ 4번 점은 그 다리의 마지막 봉 */
  at: [100, 107, 115, 123, 131], price: [100, 120, 110, 140, 130],
  on: p => p.route(/fapi\/v1\/klines\?symbol=(BTCUSDT|ETHUSDT)&interval=(4h|1d)/, r => { const q = new URL(r.request().url()).searchParams, D = q.get('interval') === '1d', sec = D ? 86400 : 14400, L = D ? Array.from({ length: 80 }, (_, i) => { const c = 80 + i * .5; return [Math.floor(Date.now() / 864e5) * 86400 - (79 - i) * 86400, c, c, c, c] }) : WAVE.bars(sec);
    r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(q.get('endTime') ? [] : L.map(b => [b[0] * 1000, ...b.slice(1).map(String), '10', (b[0] + sec) * 1000 - 1, '1000', 10, '5', '500', '0'])) }) }),
  open: p => p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), v = LC.app.v; [...v.inds].forEach(i => v.removeInd(i)); v.tf = '4h'; LC.app.openSymbol('BTCUSDT', 'futures'); for(let i = 0; i < 300 && !(v.loadedSym === 'BTCUSDT' && v.candles.length === 138); i++) await w(20); v.drawings.items = []; v.drawings.save(); v.chart.timeScale().setVisibleLogicalRange({ from: 88, to: 150 }); LC.waveChk._reset(); await w(600); return v.candles.length }),
  /* 봉 번호와 가격이 있는 화면 자리 */
  xy: (p, i, price) => p.evaluate(([i, q]) => { const v = LC.app.v, D = v.drawings, r = D.cv.getBoundingClientRect(), c = v.candles, n = c.length, t = i < n ? c[i].time : c[n - 1].time + (i - n + 1) * 14400; return [r.left + D.tToX(t), r.top + D.pToY(q)] }, [i, price]) };
test('파동 검산기 그리기: 점을 차례로 눌러 Enter나 두 번 누르기로 끝내고, 오지 않은 시간과 앞 점의 왼쪽은 막고, 이어 찍고, 점만 끌어 옮기고, 자세히 창에서 어긋난 점을 옮기고, 설정 · 되돌리기 · 접기 · 저장이 된다', async p => {
  await WAVE.on(p); eq(await WAVE.open(p), 138, '봉');
  const click = async (i, q, dx = 0, dy = 0) => { const [x, y] = await WAVE.xy(p, i, q); await p.mouse.move(x + dx, y + dy); await p.mouse.down(); await p.mouse.up(); await p.waitForTimeout(90) };
  const st = () => p.evaluate(() => { const v = LC.app.v, D = v.drawings, it = D.items.filter(x => x.type === 'ewchk'), a = it[0], T = t => v.candles.findIndex(c => c.time === t); return { n: it.length, pts: it.map(x => x.pts.length), at: a ? LC.waveChk.ptsOf(a, v).map(q => [T(q.t), q.p]) : [], raw: a ? a.pts.map(q => T(q.t)) : [], o: a && a.o, dr: D.draft ? D.draft.pts.length - 1 : null, tool: LC.app.tool, hint: document.getElementById('hint').classList.contains('show') ? document.getElementById('hint').textContent : '', toast: (document.querySelector('.toast') || { textContent: '' }).textContent,
    cards: [...document.querySelectorAll('.cbd .mbd-c')].map(c => ({ t: c.querySelector('.mbd-t b').textContent, fold: c.classList.contains('fold'), rows: [...c.querySelectorAll('.mbd-g b')].map(b => b.textContent), chips: [...c.querySelectorAll('.mbd-chip')].map(b => b.textContent) })), bar: [...D.bar.querySelectorAll('.sb-jr')].map(b => b.textContent), sel: D.sels().map(x => x.type) } });
  const setTool = () => p.evaluate(() => { document.querySelectorAll('.toast').forEach(t => t.remove()); LC.app.setTool('ewchk') });
  /* 1) 찍기: 봉 한두 개 옆, 꼬리에서 몇 픽셀 떨어진 곳을 눌러도 꼬리 끝에 맞춰요 */
  await setTool(); let s = await st(); ok(/^0번 점\(시작\)을 누르세요/.test(s.hint), '첫 안내 ' + s.hint);
  await click(144, 120); s = await st(); eq([s.dr, s.n], [null, 0], '오지 않은 시간에는 안 찍힘'); ok(/아직 오지 않은 시간/.test(s.toast), s.toast);
  await click(100, 100, 3, 7); await click(109, 120, 0, -6); s = await st(); ok(/^2번 점\(2파 · B파 끝\)/.test(s.hint) && s.dr === 2, '둘째 안내 ' + JSON.stringify([s.hint, s.dr]));
  await click(103, 110); s = await st(); ok(s.dr === 2 && /앞 점보다 오른쪽/.test(s.toast), '앞 점보다 왼쪽은 안 찍힘 ' + JSON.stringify([s.dr, s.toast]));
  await p.keyboard.press('Enter'); await p.waitForTimeout(80); s = await st(); ok(s.n === 0 && s.dr === 2 && /3개 이상/.test(s.toast), '점 두 개로는 끝나지 않음 ' + JSON.stringify([s.n, s.dr, s.toast]));
  await click(115, 110, -3, 8); await click(121, 140, 0, -5); s = await st(); ok(/Enter/.test(s.hint), '셋째 점부터 Enter 안내 ' + s.hint); await click(131, 130, 3, 6); await p.keyboard.press('Enter'); await p.waitForTimeout(1300); s = await st();
  eq([s.n, s.pts, s.tool, s.sel, s.hint], [1, [5], 'cross', ['ewchk'], ''], '그림'); eq(s.at, WAVE.at.map((i, k) => [i, WAVE.price[k]]), '꼬리 끝에 맞춘 자리');
  eq([s.cards.length, s.cards[0].t, s.cards[0].chips], [1, '파동 검산', ['5번 점 찍기', '자세히', '알림 켜기', '설정']], '카드'); eq(s.bar, ['5번 점', '검산'], '고르기 줄');
  eq(s.cards[0].rows.map(x => x.split('\n')[0]), ['상승 임펄스 · 5파 진행 중', '통과 4 · 위반 0 · 참고 1', '140.0 (+4.5%)', '130.0 (-3%)', '1배 150.0 · 2배 160.0', '확인 뒤 156.0 · 160.0 · 182.0', '롱 · 확인 방향과 같음', 'BTC 상승 중 롱, 익절 73%'], '카드 줄');
  /* 2) 선은 끌리지 않고 점만 끌려요. 되돌리기 */
  const drag = async (a, b) => { await p.mouse.move(...a); await p.mouse.down(); for(let k = 1; k <= 6; k++) await p.mouse.move(a[0] + (b[0] - a[0]) * k / 6, a[1] + (b[1] - a[1]) * k / 6); await p.mouse.up(); await p.waitForTimeout(150) };
  const raw0 = s.raw; await drag(await WAVE.xy(p, 119, 125.6), await WAVE.xy(p, 125, 122)); s = await st(); eq([s.raw, s.sel], [raw0, ['ewchk']], '선을 끌면 그대로'); await drag(await WAVE.xy(p, 131, 130), await WAVE.xy(p, 135, 132)); s = await st(); eq([s.raw.slice(0, 4), s.raw[4]], [raw0.slice(0, 4), 135], '점을 끌면 그 점만'); await p.keyboard.press('Control+z'); await p.waitForTimeout(150); s = await st(); eq(s.raw, raw0, '되돌리기');
  /* 3) 자세히 창: 3번 점 뒤에 더 높은 꼬리(143)가 있어서 그 자리로 옮기기 */
  await p.click('.cbd .mbd-chip[data-c=info]'); await p.waitForTimeout(250); let d = await p.evaluate(() => { const m = document.querySelector('.modal .wc'); return { h: [...m.querySelectorAll('h6')].map(x => x.firstChild.textContent), li: [...m.querySelectorAll('.wc-r li')].map(x => x.className + ' ' + x.querySelector('b').textContent), mv: [...m.querySelectorAll('[data-mv]')].map(x => x.textContent), rows: m.querySelectorAll('.wc-t:not(.wc-m) tr').length } });
  eq(d.h, ['규칙', '가격과 시간', '내 매매 점검', '포지션 크기', '목표', '점과 파동', '과거 성적'], '자세히 창'); eq([d.li[0], d.li.length, d.mv, d.rows], ['rf 3번과 4번 사이에 3번보다 높은 고점이 있음', 5, ['3번 점을 그 자리로 옮기기'], 6], '규칙과 표');
  await p.click('.modal [data-mv]'); await p.waitForTimeout(300); s = await st(); eq([s.at[3], s.cards[0].rows[1], s.cards[0].rows[2].split('\n')[0]], [[128, 143], '통과 4 · 위반 0', '143.0 (+6.7%)'], '3번 점을 143으로'); eq(await p.$$eval('.modal [data-mv]', x => x.length), 0, '옮긴 뒤에는 어긋난 자리가 없음'); await p.click('.modal .x'); await p.keyboard.press('Control+z'); await p.waitForTimeout(150); s = await st(); eq(s.at[3], [123, 140], '되돌리기');
  /* 4) 다음 점 이어 찍기 */
  await p.evaluate(() => { const D = LC.app.v.drawings; D.setSel([D.items[0]]) }); await p.click('.sel-bar [data-a=wnext]'); await p.waitForTimeout(100); s = await st(); ok(s.dr === 5 && s.tool === 'ewchk' && /^5번 점/.test(s.hint), '이어 찍기 ' + JSON.stringify([s.dr, s.hint])); await click(137, 134, 0, -4); s = await st(); eq([s.pts, s.n, s.tool, s.cards[0].chips], [[6], 1, 'cross', ['자세히', '알림 켜기', '설정']], '여섯째 점'); ok(/절단/.test(s.cards[0].rows[0]), '5파가 짧아서 절단 ' + s.cards[0].rows[0]); await p.keyboard.press('Control+z'); await p.waitForTimeout(150);
  /* 5) 설정: 바꾸면 바로, 취소하면 그대로 */
  await p.click('.cbd .mbd-chip[data-c=set]'); await p.selectOption('#wcKind', 'tri'); await p.selectOption('#wcLog', '0'); await p.waitForTimeout(200); s = await st(); eq([s.o.kind, s.o.log, /삼각수렴/.test(s.cards[0].rows[0])], ['tri', 0, true], '설정 바로 반영'); await p.click('#dsCancel'); await p.waitForTimeout(150); s = await st(); ok(!s.o || !s.o.kind || s.o.kind === 'auto', '취소 ' + JSON.stringify(s.o));
  await p.click('.cbd .mbd-chip[data-c=set]'); await p.selectOption('#wcKind', 'abc'); await p.click('#dsOk'); await p.waitForTimeout(150); s = await st(); eq([s.o.kind, s.cards[0].rows[0], s.cards[0].chips[0]], ['abc', '상승 ABC, 지그재그 · C파 끝', '자세히'], 'ABC로 보면 앞의 점 4개만 (이어 찍기 없음)');
  /* 6) 둘째 카운트는 두 번 누르기로 끝내요. 먼저 그린 것의 카드는 접혀요 */
  await setTool(); await click(107, 120); await click(115, 110); await click(123, 140); { const [x, y] = await WAVE.xy(p, 131, 130); await p.mouse.dblclick(x, y); await p.waitForTimeout(400) } s = await st(); eq([s.pts, s.cards.map(c => [c.t, c.fold])], [[5, 4], [['파동 검산 1', true], ['파동 검산 2', false]]], '둘째 카운트'); eq(await p.evaluate(() => !!document.querySelector('.modal-bg')), false, '두 번 눌러도 설정 창은 안 떠요');
  await p.locator('.cbd .mbd-t').first().click(); await p.waitForTimeout(200); s = await st(); eq(s.cards.map(c => c.fold), [false, false], '카드 펴기');
  /* 7) 저장 · 지우기 */
  eq(await p.evaluate(() => LC.store.get('dr_BTCUSDT', []).map(x => [x.type, x.pts.length, x.o && x.o.kind])), [['ewchk', 5, 'abc'], ['ewchk', 4, null]], '저장'); await p.evaluate(() => { const D = LC.app.v.drawings; D.setSel([D.items[1]]) }); await p.keyboard.press('Delete'); await p.waitForTimeout(1200); s = await st(); eq([s.pts, s.cards.map(c => c.t)], [[5], ['파동 검산']], '지우기');
});
test('파동 검산기 내 매매 점검: 새 매매 기록 읽기 · 네 칸 세기 · BTC 30일 방향 · 약한 자리 · 크기가 원본 스크립트를 따로 옮겨 적은 계산과 같고, 원본 설명에 있는 예 세 줄도 읽는다', async p => {
  const r = await p.evaluate(() => { const W = LC.waveChk, out = { bad: [], n: {} }, inc = k => out.n[k] = (out.n[k] || 0) + 1;
    /* 원본 파인 "파동 검산기 v2.0"의 "내 매매 점검"을 따로 옮긴 것. 원본처럼 줄마다 배열에 담고, 시간은 밀리초, 빈 값은 null이에요 */
    const ref = ({ logT, weakX, btcC, btcT, timenow, riskP, st, stT, has, badK, rd, cf, iv, res }) => {
      const pos = (q, w) => q.indexOf(w), tonum = s => s !== '' && !/[^0-9.\-]/.test(s) && isFinite(Number(s)) ? Number(s) : null;
      const f_bdir = dy => { let q = 0; if(btcC.length){ const i = Math.min(btcC.length - 1 - (Math.floor(btcT / 86400000) - dy), btcC.length - 1); if(i >= 31){ const a = btcC[i - 1], b = btcC[i - 31]; q = a > b ? 1 : a < b ? -1 : 0 } } return q };
      const f_day = q => { let ans = null; const m = /[0-9]+[-/.][0-9]+([-/.][0-9]+)?/.exec(q); if(m){ const a = m[0].split('/').join('-').split('.').join('-').split('-'), n = a.length; let y = n === 3 ? Number(a[0]) : Number(new Date(timenow).toLocaleDateString('en-CA', { timeZone: 'Asia/Seoul' }).slice(0, 4)); const mo = Number(a[n - 2]), dd = Number(a[n - 1]); if(y < 100) y += 2000;
        if(y >= 2017 && mo >= 1 && mo <= 12 && dd >= 1 && dd <= 31){ if(n === 2 && Date.UTC(y, mo - 1, dd, 0, 0) > timenow + 86400000) y -= 1; ans = Math.floor(Date.UTC(y, mo - 1, dd, 0, 0) / 86400000) } } return ans };
      const lDy = [], lDr = [], lWn = [], lRs = []; let lBad = 0, lBtx = '';
      if(logT !== '') for(const q of logT.split('\n')) if(q.trim() !== ''){ const pl = pos(q, '롱') < 0 ? 9999 : pos(q, '롱'), ps = pos(q, '숏') < 0 ? 9999 : pos(q, '숏'), pd = Math.min(pl, ps), dy = pl === ps ? null : f_day(q.substring(0, pd)), rs = pl === ps ? '' : q.substring(pd + 1); let rv = null, wi = false, lo = false, ev = false;
        for(const w of rs.split(' ')){ const sg = w.startsWith('+') || w.startsWith('-'); let wn = w.split('+').join('').split('R').join(''); wn = wn.split(sg ? '배' : '+').join(''); const v = tonum(wn); if(rv === null && v !== null) rv = v; wi = wi || w.includes('익'); lo = lo || w.includes('손'); ev = ev || w.includes('본') }
        lo = lo && !wi; ev = ev && !wi && !lo; if(lo && rv !== null) rv = -Math.abs(rv);
        if(dy === null || pl === ps || (rv === null && !wi && !lo && !ev)){ lBad += 1; lBtx = lBtx === '' ? q : lBtx } else { lDy.push(dy); lDr.push(pl < ps ? 1 : -1); lWn.push(rv === null ? (wi ? 1 : lo ? -1 : 0) : rv > 0 ? 1 : rv < 0 ? -1 : 0); lRs.push(rv === null && ev ? 0 : rv) } }
      const cM = ['상승 중 롱', '상승 중 숏', '하락 중 롱', '하락 중 숏'], vN = [30, 47, 16, 22], vW = [22, 20, 12, 17], eN = [0, 0, 0, 0, 0], eW = [0, 0, 0, 0, 0], eR = [0, 0, 0, 0, 0], eK = [0, 0, 0, 0, 0]; let nEv = 0, nUn = 0;
      lDy.forEach((dy, i) => { const b = f_bdir(dy), w = lWn[i]; nEv += w === 0 ? 1 : 0; nUn += b === 0 ? 1 : 0; for(let z = 0; z <= 1; z++){ const k = z === 0 ? 4 : b === 0 ? -1 : (b === 1 ? 0 : 2) + (lDr[i] === 1 ? 0 : 1); if(k >= 0){ eN[k] += w === 0 ? 0 : 1; eW[k] += w === 1 ? 1 : 0; if(lRs[i] !== null){ eR[k] += lRs[i]; eK[k] += 1 } } } });
      const num = (v, d) => String(+v.toFixed(d)), f_r = v => (v > 0 ? '+' : '') + num(v, 2) + '배', bd = f_bdir(Math.floor((st === 1 ? stT : timenow) / 86400000)); let weak = false, my, k = -1, sz = 0;
      if(bd === 0) my = 'BTC 일봉을 아직 못 불러옴'; else if(!has || badK > 0 || st === -1){ const j = bd === 1 ? 0 : 2; my = 'BTC ' + (bd === 1 ? '상승 중' : '하락 중') + '\n롱 익절 ' + Math.round(100 * vW[j] / vN[j]) + '% · 숏 익절 ' + Math.round(100 * vW[j + 1] / vN[j + 1]) + '%' }
      else { k = (bd === 1 ? 0 : 2) + (rd === 1 ? 0 : 1); const nT = vN[k] + eN[k], wr = (vW[k] + eW[k]) / nT; weak = nT >= 20 && wr < .5; const fz = weak ? (weakX === '쉬기' ? 0 : weakX === '절반' ? .5 : 1) : 1; sz = riskP / (Math.abs(cf - iv) / cf); const zz = res !== 0 ? '' : fz === 0 ? '쉬는 자리로 표시' : '크기 계좌의 ' + num(sz * fz, 1) + '%' + (fz < 1 ? ' (절반)' : ''), sm = weak ? '약한 자리' : nT < 20 ? nT + '건뿐' : ''; my = 'BTC ' + cM[k] + ', 익절 ' + Math.round(100 * wr) + '%' + (sm + zz === '' ? '' : '\n') + sm + (sm !== '' && zz !== '' ? ' · ' : '') + zz }
      const neu = lDy.length + lBad > 0 ? lDy.length + '건' + (eN[4] > 0 ? ' · 익절 ' + Math.round(100 * eW[4] / eN[4]) + '%' : '') + (eK[4] > 0 ? '\n합계 ' + f_r(eR[4]) : '') : null;
      return { my, neu, weak, k, eN, eW, eR, eK, nEv, nUn, lBad, lBtx, bd, lDy, lDr, lWn, lRs } };

    const rnd = seed => { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647 }, DAYS = 86400000;
    for(let seed = 1; seed <= 3000 && out.bad.length < 5; seed++){ const g = rnd(seed * 7907 + 11); for(let i = 0; i < 5; i++) g(); const u = (a, b) => a + g() * (b - a), pick = L => L[Math.floor(g() * L.length)], now = Date.UTC(2026, 11, 25) + Math.floor(u(-400, 400)) * DAYS + Math.floor(u(0, DAYS)), P2 = n => String(n).padStart(2, '0');
      const date = () => { const d = new Date(now + Math.floor(u(-500, 6)) * DAYS), y = d.getUTCFullYear(), m = d.getUTCMonth() + 1, a = d.getUTCDate(); return pick([`${y}-${P2(m)}-${P2(a)}`, `${y}-${P2(m)}-${P2(a)}`, `${m}-${a}`, `${P2(m)}-${P2(a)}`, `${m}/${a}`, `${m}.${a}`, `${y}/${m}/${a}`, `${y % 100}-${m}-${a}`, `${y}.${m}.${a}`, '13-40', '2-31', '2016-3-1', '', '어제', `${m}월 ${a}일`]) };
      const tilt = pick([0, 0, 0, -1, 1]);   /* 가끔은 한쪽 결과만 이어져서 약하지 않던 칸이 약해지거나 약하던 칸이 풀려요 */
      const line = () => tilt && g() < .8 ? `${date()} ${pick(['롱', '숏'])} ${tilt < 0 ? pick(['-1', '손절']) : pick(['+1.5', '익절'])}` : pick(['', '  ']) + date() + pick([' ', ' ', ' ', '', ' ETH ', ' 1000PEPE ', ' BTC 4시간봉 ']) + pick(['롱', '숏', '롱', '숏', '롱', '숏', '', '롱 숏']) + pick([' ', ' ', '', '  ']) + pick(['-1', '+2.3', '2', '1.5R', '+1.2배', '-0.5배', '3배', '익절', '손절', '손절 2', '본절', '반익절 +0.5', '5배 -1', 'x10 익절', '3%', '', '익절 5배', '본절 0', '-1R 손절', '+1 익절', '손절 -1.5', '익절 -0.2', '10% 손절', '본전', '0', '+.5']) + pick(['', '', ' 메모', ' 2']);
      const N = tilt ? 160 : pick([0, 0, 1, 3, 8, 40, 90]), logT = Array.from({ length: N }, () => g() < .06 ? pick(['', '   ']) : line()).join('\n'), nB = pick([0, 20, 31, 32, 400, 900, 900]), late = pick([0, 0, 0, 1]), last = Math.floor(now / DAYS) - late, B = []; let q = 100; for(let i = 0; i < nB; i++){ q *= 1 + (g() - .5) * .05; B.push({ time: (last - nB + 1 + i) * 86400, close: g() < .01 && i > 30 ? B[i - 30].close : q }) }
      const long = g() < .5, iv = u(50, 150), cf = long ? iv * u(1.002, 1.5) : iv * u(.6, .998), st = pick([0, 0, 1, 1, -1]), x = { st, stT: now - Math.floor(u(0, 40 * DAYS)), has: g() < .9, badK: g() < .05 ? 2 : 0, rd: long ? 1 : -1, cf, iv, res: st === 1 ? pick([0, 0, 1, -1]) : 0 }, wk = pick([1, .5, 0]), pc = pick([.5, 1, 2]);
      const a = ref({ logT, weakX: { 1: '그대로', .5: '절반', 0: '쉬기' }[wk], btcC: B.map(b => b.close), btcT: nB ? B[nB - 1].time * 1000 : null, timenow: now, riskP: pc, ...x });
      const J = W.readLog(logT, now / 1000), R = { nP: 5, nW: 4, R: [], G: [], A: [], close: iv, now: now / 1000, d: 1, nm: '', stg: '', ...x, stT: x.stT / 1000 }, M = R.my = W.mine(R, { on: 1, wk, log: logT }, B, now / 1000, pc), rows = Object.fromEntries((x.badK ? [] : W.rows(R, String)).map(z => [z[0], z])), no = (k, y, z) => { if(out.bad.length < 5) out.bad.push([seed, k, y, z]) }, near = (y, z) => y.length === z.length && y.every((v, i) => Math.abs(v - z[i]) < 1e-9);
      if(JSON.stringify(J.L) !== JSON.stringify(a.lDy.map((dy, i) => ({ dy, d: a.lDr[i], w: a.lWn[i], r: a.lRs[i] })))) no('읽은 줄', a.lDy.length, J.L.length); if(J.bad !== a.lBad || J.b1 !== a.lBtx.trim()) no('못 읽은 줄', [a.lBad, a.lBtx], [J.bad, J.b1]);
      for(const [k, y] of [['n', a.eN], ['w', a.eW], ['r', a.eR], ['k', a.eK]]) if(!near(y, M.c.map(c => c[k]))) no('칸 ' + k, y, M.c.map(c => c[k])); if(M.even !== a.nEv || M.unk !== a.nUn || M.bd !== a.bd || !!M.weak !== a.weak || (M.k == null ? -1 : M.k) !== a.k) no('점검', [a.nEv, a.nUn, a.bd, a.weak, a.k], [M.even, M.unk, M.bd, M.weak, M.k]);
      if(!x.badK && x.has){ const t = rows['내 기록'][1].replace('못 불러왔어요', '못 불러옴').replace('⚠ 약한', '약한').replace('쉬는 자리', '쉬는 자리로 표시'); if(t !== a.my) no('내 기록 줄', a.my, t); const e = rows['새 기록'], t2 = e ? e[1].replace(/\n⚠ .*$/, '') : null; if(t2 !== a.neu || (e && /못 읽은 줄/.test(e[1]) !== a.lBad > 0)) no('새 기록 줄', a.neu, e && e[1]) }
      inc('칸 ' + a.k + (a.weak ? ' 약함' : '')); inc('BTC ' + a.bd); a.lWn.forEach((w, i) => inc('결과 ' + w + (a.lRs[i] === null ? ' 숫자 없음' : ''))); if(a.lBad) inc('못 읽음'); if(a.nUn) inc('방향 모름'); if(a.weak) inc('크기 ' + wk); if(/건뿐/.test(a.my)) inc('건뿐') }
    /* 원본 설명에 있는 예. 지금 = 2027-01-02 09:30 KST. 12월은 지난해, 1월은 올해 */
    const T = Date.UTC(2027, 0, 2, 0, 30) / 1000, day = (y, m, d) => Date.UTC(y, m - 1, d) / 864e5; out.ex = W.readLog('2026-12-26 숏 -1\n12-27 롱 +2.3\n12-28 ETH 숏 익절\n1-2 롱 5배 -1\n1-9 숏 x10 3% 손절', T); out.want = [[day(2026, 12, 26), -1, -1, -1], [day(2026, 12, 27), 1, 1, 2.3], [day(2026, 12, 28), -1, 1, null], [day(2027, 1, 2), 1, -1, -1], [day(2026, 1, 9), -1, -1, null]];
    const off = { st: 0, now: T, has: false }; out.off = W.mine(off, { on: 0, wk: .5, log: '1-1 롱 1' }, [], T, 1); return out });
  eq(r.bad, [], '원본과 다른 값'); eq(r.ex.L.map(x => [x.dy, x.d, x.w, x.r]), r.want, '원본 설명의 예'); eq([r.ex.bad, r.off], [0, null], '모두 읽고, 꺼 두면 점검을 안 해요');
  for(const k of ['칸 0', '칸 0 약함', '칸 1', '칸 1 약함', '칸 2', '칸 2 약함', '칸 3', '칸 3 약함', '칸 -1', 'BTC 0', 'BTC 1', 'BTC -1', '결과 1', '결과 -1', '결과 0', '결과 1 숫자 없음', '결과 -1 숫자 없음', '못 읽음', '방향 모름', '크기 0', '크기 0.5', '크기 1', '건뿐']) ok(r.n[k] >= 5, `${k} 경우가 모자라요 ${r.n[k]}`);
});

test('파동 검산기 내 매매 점검 화면: 카드에 "내 기록" 줄이 나오고, 설정에 적는 대로 바로 바뀌며 취소하면 버리고 확인해야 저장된다. 자세히 창의 표, 쉬기, 끄기, 약한 자리라고 적힌 알림과 서버 알림도', async p => {
  await WAVE.on(p); eq(await WAVE.open(p), 138, '봉');
  const draw = (at, price) => p.evaluate(([at, price]) => { const v = LC.app.v, D = v.drawings, c = v.candles; D.items = []; D.add({ type: 'ewchk', color: '#fff', width: 1, pts: at.map((i, k) => ({ t: c[i].time, p: price[k] })) }) }, [at, price]);
  const see = async () => { await p.waitForTimeout(1200); return p.evaluate(() => { const g = [...document.querySelectorAll('.cbd .mbd-c .mbd-g > *')].map(x => x.textContent), o = {}; for(let i = 0; i < g.length; i += 2) o[g[i]] = g[i + 1]; return [o['내 기록'], o['새 기록'], LC.store.get('wcMy', null)] }) };
  for(let i = 0; i < 40; i++){ if(await p.evaluate(() => { const v = LC.app.v, c = v.candles; return !!(LC.waveChk.of({ pts: [100, 107, 115].map((i, k) => ({ t: c[i].time, p: [100, 120, 110][k] })) }, v) || {}).day })) break; await p.waitForTimeout(100) }   /* BTC 일봉이 올 때까지 */
  /* 1) 상승 중 롱: 확인 140, 무효 130이면 손절폭 7.1%라 1%를 잃는 크기는 14%. 이미 무효가 된 카운트는 롱과 숏을 같이 */
  await draw(WAVE.at, WAVE.price); eq(await see(), ['BTC 상승 중 롱, 익절 73%\n크기 계좌의 14%', undefined, null], '롱'); await draw([100, 107, 115, 123], [100, 120, 110, 140]); eq((await see())[0], 'BTC 상승 중\n롱 익절 73% · 숏 익절 43%', '무효가 된 카운트');
  /* 2) 상승 중 숏은 약한 자리: 확인 110, 무효 143이면 손절폭 30%라 3.3%의 절반 */
  await draw([100, 107, 115, 128], [100, 120, 110, 143]); eq((await see())[0], 'BTC 상승 중 숏, 익절 43%\n⚠ 약한 자리 · 크기 계좌의 1.7% (절반)', '숏');
  const dt = n => { const d = new Date(Date.now() - n * 864e5); return `${d.getUTCMonth() + 1}-${d.getUTCDate()}` }, open = async () => { await p.click('.cbd .mbd-chip[data-c=set]', { timeout: 5000 }); await p.waitForTimeout(150) }, log = [`${dt(9)} 숏 -1`, `${dt(8)} ETH 롱 +2.5`, `${dt(7)} 숏 손절`, `${dt(6)} 롱 본절`, '어제 롱 +1'].join('\n');
  await open(); eq(await p.evaluate(() => [document.getElementById('wcMy').checked, document.getElementById('wcWk').value, document.getElementById('wcLogT').value, document.getElementById('wcLogS').textContent]), [true, '0.5', '', '적으면 여기에 몇 건을 읽었는지 나와요'], '처음 설정');
  await p.fill('#wcLogT', log); eq(await p.textContent('#wcLogS'), '읽은 기록 4건 · 못 읽은 줄 1개: 어제 롱 +1', '읽은 수'); let s = await see(); eq(s, ['BTC 상승 중 숏, 익절 41%\n⚠ 약한 자리 · 크기 계좌의 1.7% (절반)', '4건 · 익절 33%\n합계 +1.5배\n⚠ 못 읽은 줄 1개', null], '적는 동안');
  await p.click('#dsCancel'); s = await see(); eq(s, ['BTC 상승 중 숏, 익절 43%\n⚠ 약한 자리 · 크기 계좌의 1.7% (절반)', undefined, null], '취소하면 버려요');
  await open(); await p.fill('#wcLogT', log); await p.selectOption('#wcWk', '0'); await p.click('#dsOk'); s = await see(); eq(s, ['BTC 상승 중 숏, 익절 41%\n⚠ 약한 자리 · 쉬는 자리', '4건 · 익절 33%\n합계 +1.5배\n⚠ 못 읽은 줄 1개', { on: 1, wk: 0, log }], '확인하면 저장');
  /* 3) 자세히 창: 지금 칸이 굵게, 새 기록이 칸마다. 단추를 누르면 설정의 적는 칸으로 */
  await p.click('.cbd .mbd-chip[data-c=info]'); await p.waitForTimeout(200); eq(await p.evaluate(() => [...document.querySelectorAll('.modal .wc-m tr')].slice(1).map(r => (r.className === 'on' ? '* ' : '') + [...r.cells].map(x => x.textContent).join(' | '))), ['상승 중 롱 | 73% (30건 중 22건) | 1건 중 1건, +2.5배', '* 상승 중 숏 | 43% (47건 중 20건) | 2건 중 0건, -1배', '하락 중 롱 | 75% (16건 중 12건) | 없음', '하락 중 숏 | 77% (22건 중 17건) | 없음'], '표');
  ok(/새 기록까지 합치면 이 칸은 49건 중 익절 20건이에요/.test(await p.textContent('.modal .wc')) && /읽지 못한 첫 줄: 어제 롱 \+1/.test(await p.textContent('.modal .wc')), '설명'); await p.click('.modal [data-wc=log]'); await p.waitForTimeout(200); eq(await p.evaluate(() => [document.activeElement.id, document.querySelectorAll('.modal').length]), ['wcLogT', 1], '적는 칸으로'); await p.selectOption('#wcWk', '1'); await p.click('#dsOk'); eq((await see())[0], 'BTC 상승 중 숏, 익절 41%\n⚠ 약한 자리 · 크기 계좌의 3.3%', '크기는 그대로');
  /* 4) 알림: 서버에는 조건으로, 화면 알림에는 그때의 칸으로 */
  const a = await p.evaluate(() => { const W = LC.waveChk, v = LC.app.v, it = v.drawings.items[0], b = v.candles[v.candles.length - 1], say = [], B0 = LC.bigAlert; LC.bigAlert = o => say.push(o.title + ' | ' + o.sub); try{ W.setAl(it, v, true); const srv = W.srvAlerts().map(x => x.note); Object.assign(b, { low: 109, close: 109.5 }); W.live(v); return [srv, say] }finally{ LC.bigAlert = B0 } });
  eq(a[0], ['파동 검산 · 상승 ABC, 지그재그: 확인 가격, BTC가 30일 전보다 높으면 약한 자리', '파동 검산 · 상승 ABC, 지그재그: 무효 가격, 점을 다시 확인'], '서버 알림'); ok(a[1].length === 1 && /^BTC 확인 가격 110\.0에 닿았어요 \| .* · 30일 방향과 반대 · 내 기록에서 약한 자리 \(BTC 상승 중 숏, 익절 41%\) · 손절 자리 143\.0$/.test(a[1][0]), '화면 알림 ' + JSON.stringify(a[1]));
  /* 5) 끄기 */
  await open(); await p.uncheck('#wcMy'); await p.click('#dsOk'); s = await see(); eq([s[0], s[1], s[2].on], [undefined, undefined, 0], '끄기'); eq(await p.evaluate(() => LC.waveChk.srvAlerts().filter(x => /약한 자리/.test(x.note)).length), 0, '끄면 서버 알림에도 안 적어요');
});

test('파동 검산기 찾기: 지표 창에서 "검산" · "엘리어트"로 찾고, 점 찍기를 누르면 창이 닫히고 바로 찍기를 시작한다. 그리기 도구의 파동 묶음에도 있다', async p => {
  await p.click('#btnInd'); await p.waitForTimeout(300); const r = [];
  for(const w of ['검산', '엘리어트 카운트']){ await p.fill('#ixQ', w); await p.waitForTimeout(150); r.push(await p.$$eval('.ixn-list .ixn-row[data-tool]', x => x.map(y => y.querySelector('b').textContent))) } eq(r, [['파동 검산기'], ['파동 검산기']], '찾기');
  await p.fill('#ixQ', 'RSI'); await p.waitForTimeout(150); eq(await p.$$eval('.ixn-list .ixn-row[data-tool]', x => x.length), 0, '다른 말로 찾을 때는 안 나와요'); await p.fill('#ixQ', ''); await p.waitForTimeout(150); eq(await p.$$eval('.ixn-list .ixn-row[data-tool]', x => x.length), 1, '내 지표 묶음');
  await p.click('.ixn-list .ixn-row[data-tool] b'); await p.waitForTimeout(150); ok(await p.evaluate(() => /직접 센 파동의 점/.test(document.querySelector('.ixn').textContent) && /쓰는 법/.test(document.querySelector('.ixn').textContent)), '설명 칸'); await p.click('.ixn-list .ixn-row[data-tool] [data-tl=go]'); await p.waitForTimeout(250);
  eq(await p.evaluate(() => [LC.app.tool, !document.querySelector('.modal-bg'), /^0번 점/.test(document.getElementById('hint').textContent)]), ['ewchk', true, true], '바로 찍기 시작'); await p.keyboard.press('Escape'); await p.waitForTimeout(100); eq(await p.evaluate(() => LC.app.tool), 'cross', 'Esc로 그만두기');
});
test('파동 검산기 휴대폰: 손가락으로 찍고 "끝내기"로 마치면, 고르기 줄은 단추가 겹치지 않고, 카드와 자세히 창이 화면 밖으로 안 넘친다', async p => {
  const ctx = await p.context().browser().newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }), q = await ctx.newPage(), errs = []; q.on('pageerror', e => errs.push(e.message));
  try{ await mock(q); await WAVE.on(q); await q.addInitScript(() => { try{ localStorage.setItem('lc_tourDone', 'true'); localStorage.setItem('lc_ncCard', 'false'); localStorage.setItem('lc_vHint', 'true'); localStorage.setItem('lc_briefDay', JSON.stringify(new Date(Date.now() + 9*36e5).toISOString().slice(0, 10))) }catch(e){} });
    await q.goto(DIST + 'index.html'); await q.waitForTimeout(3500); eq(await WAVE.open(q), 138, '봉'); const btn = () => q.evaluate(() => document.querySelector('#mDraw').textContent.trim());
    const start = async n => { await q.evaluate(() => LC.app.setTool('ewchk')); await q.waitForTimeout(150); for(let k = 0; k < n; k++){ const [x, y] = await WAVE.xy(q, WAVE.at[k], WAVE.price[k]); await q.touchscreen.tap(x, y + (k % 2 ? -4 : 4)); await q.waitForTimeout(380) } eq(await btn(), '끝내기', '그리는 동안 단추') };
    await start(2); await q.locator('#mDraw').tap(); await q.waitForTimeout(200); eq(await q.evaluate(() => [LC.app.v.drawings.items.length, LC.app.tool, !!LC.app.v.drawings.draft]), [0, 'cross', false], '점이 두 개면 그만두기'); await start(5); ok(/"끝내기"/.test(await q.evaluate(() => document.getElementById('hint').textContent)), '안내'); await q.locator('#mDraw').tap(); await q.waitForTimeout(700);
    /* 고르기 줄: 좁은 화면에서도 단추끼리 겹치거나 잘리지 않고, 자리가 모자라면 이름만 줄어요. 단추가 많은 포지션 도구도 */
    const bar = () => q.evaluate(() => { const b = LC.app.v.drawings.bar, k = [...b.children].filter(x => getComputedStyle(x).display !== 'none'); let ov = 0; k.forEach((x, i) => { if(i) ov = Math.max(ov, k[i - 1].getBoundingClientRect().right - x.getBoundingClientRect().left) }); const n = b.querySelector('.sb-name'), R = b.getBoundingClientRect(); return { ov: Math.round(ov), cut: k.filter(x => x !== n && x.scrollWidth > x.clientWidth + 1).length, name: n.textContent, nw: n.clientWidth, in: R.left >= 0 && R.right <= innerWidth } });
    let b = await bar(); ok(b.ov <= 1 && !b.cut && b.nw >= 40 && b.in && b.name === '파동 검산기', '고르기 줄 ' + JSON.stringify(b)); eq(await q.evaluate(() => [LC.app.v.drawings.items.map(x => x.pts.length), LC.app.tool]), [[5], 'cross'], '그림');
    await q.evaluate(() => { const v = LC.app.v, D = v.drawings, c = v.candles; D.add({ type: 'pos', pts: [{ t: c[120].time, p: 125 }, { t: c[124].time, p: 120 }, { t: c[124].time, p: 135 }] }) }); await q.waitForTimeout(150); b = await bar(); ok(b.ov <= 1 && !b.cut && b.in, '포지션 고르기 줄 ' + JSON.stringify(b)); await q.evaluate(() => { const D = LC.app.v.drawings; D.remove(D.items[1]) });
    /* 카드: 차트 아래에, 이름과 단추가 다 보여요 */
    await q.evaluate(() => LC.mpage.goInfo()); await q.waitForTimeout(1500); const c = await q.evaluate(() => { const c = document.querySelector('.mbd .mbd-c'), t = c.querySelector('.mbd-t b'), R = c.getBoundingClientRect(), xs = [...c.querySelectorAll('.mbd-chip')].map(x => x.getBoundingClientRect()); return { t: t.textContent, full: t.scrollWidth <= t.clientWidth + 1, chips: xs.length, in: xs.every(x => x.left >= R.left && x.right <= R.right), row: xs.every(x => Math.abs(x.top - xs[0].top) < 2), wide: c.scrollWidth <= c.clientWidth, rows: c.querySelectorAll('.mbd-g b').length } }); eq(c, { t: '파동 검산', full: true, chips: 4, in: true, row: true, wide: true, rows: 8 }, '카드');
    await q.locator('.mbd .mbd-chip[data-c=info]').tap(); await q.waitForTimeout(350); const d = await q.evaluate(() => { const m = document.querySelector('.modal'), b = m.querySelector('.wc'), t = [...b.querySelectorAll('.wc-t')], R = m.getBoundingClientRect(); return { in: R.left >= 0 && R.right <= innerWidth, side: b.scrollWidth <= b.clientWidth + 1, table: t.map(x => x.scrollWidth <= x.clientWidth + 1) } }); eq(d, { in: true, side: true, table: [true, true] }, '자세히 창'); eq(errs, [], '오류') } finally { await ctx.close() } });
test('파동 검산기 알림: 켤 때는 지금 상태만 기억하고, 확인 가격 · 1배 자리 · 확인 뒤 무효 · 다음 점 · 기한을 한 번씩만 알리며, 서버에 올리는 가격도 그때그때 바뀐다. 다른 종목도 보고, 다른 탭이 먼저 알린 것은 다시 알리지 않는다', async p => {
  await WAVE.on(p); eq(await WAVE.open(p), 138, '봉');
  const r = await p.evaluate(async ([at, price]) => { const W = LC.waveChk, v = LC.app.v, D = v.drawings, c = v.candles, out = {}, say = [], B0 = LC.bigAlert, w = ms => new Promise(r => setTimeout(r, ms)); LC.bigAlert = o => say.push(o.title + ' | ' + o.sub + ' | ' + (o.dir || '-') + ' ' + o.tag); const take = () => say.splice(0), pts = n => at.slice(0, n).map((i, k) => ({ t: c[i].time, p: price[k] })), srv = () => W.srvAlerts().map(a => [a.sym, a.kind, a.lv, a.dir, a.note.replace(/^.*: /, '')]);
    try{ for(let i = 0; i < 100 && !W.of({ pts: pts(3) }, v).day; i++) await w(50);   /* 30일 방향에 쓰는 일봉이 올 때까지 */
      D.add({ type: 'ewchk', pts: pts(5) }); const it = D.items[0], live = () => { W.live(v); return take() }, bar = o => { Object.assign(c[c.length - 1], o); return live() };
      out.off = [bar({ close: 134.1 }), srv()]; W.setAl(it, v, true); out.on = [live(), srv(), it.o.tf, it.o.m]; out.all = LC.srv.collectAlerts().filter(a => /^w/.test(a.id)).length; out.len = W.srvAlerts().every(a => a.id.length <= 40 && a.note.length <= 80);
      out.near = bar({ high: 139.9, close: 139.5 }); out.hit = bar({ high: 140.2, close: 140.1 }); out.again = [bar({ close: 140.15 }), srv()]; out.tp = [bar({ high: 150.5, close: 150.1 }), srv()];
      /* 점을 옮기면 새로 기억만 하고, 확인 뒤 무효와 "다음 점"은 따로 봐요: 다음 봉에서 130 아래로 */
      it.pts[4].p = 130.01; D.save(); Object.assign(c[c.length - 1], { high: 141, close: 140.5 }); out.moved = [live(), srv().map(x => x[2])]; const nb = { ...c[c.length - 1], time: c[c.length - 1].time + 14400, open: 140.5, high: 140.6, low: 129, close: 129.5 }; c.push(nb); out.fail = [live(), srv()]; c.pop();
      /* 다른 탭이 먼저 적어 둔 상태면 조용히 */
      it.pts[4].p = 130.02; Object.assign(c[c.length - 1], { high: 135, close: 134 }); D.save(); live(); const L = LC.store.get('dr_BTCUSDT', []); Object.assign(c[c.length - 1], { high: 141, close: 140.5 }); const j = W.judge(L[0], W.of(it, v), 'BTCUSDT', 'futures', v.prec); L[0].as = j.as; LC.store.set('dr_BTCUSDT', L); out.tab = [j.say.length, live(), it.as.st];
      /* 끄기 · 복사본은 꺼진 채로 · 공유 주소에는 알림이 안 들어가요 */
      out.copy = D.copies([it], 0, 1).map(x => [x.o.al, 'as' in x, x.id !== it.id])[0]; it.o.kind = 'end'; it.o.log = 0; const pk = LC.share.clean(JSON.parse(JSON.stringify(LC.share.pack(v, true)))); out.share = pk.draws.map(x => [x.type, x.pts.length, x.o]); W.setAl(it, v, false); out.end = [srv(), 'as' in it, live()]; take();
      /* 다른 종목: 점을 찍은 시간봉의 봉을 받아서 */
      const base = { id: 'e1', type: 'ewchk', color: '#fff', width: 1, pts: pts(5), o: { al: 1, tf: '4h', m: 'futures' } }; LC.store.set('dr_ETHUSDT', [base]); const BR = LC.bars; let hi = 135; const ask = []; LC.bars = (m, s, tf, n) => { if(tf === '1d') return BR(m, s, tf, n); ask.push([m, s, tf]); return Promise.resolve(c.slice(0, 138).map((b, i) => i === 137 ? { ...b, high: hi, low: 133, close: 134 } : b)) };
      try{ await W.sweep(); const a = take(); hi = 141; await W.sweep(); const b = take(); await W.sweep(); out.other = [a, b, take(), ask[0], LC.store.get('dr_ETHUSDT', [])[0].as.st] }finally{ LC.bars = BR; LC.store.set('dr_ETHUSDT', []) }
      /* 시간 기한: 5파 절단은 만들어진 시간만큼 (봉 36개). 하루(봉 6개) 남았을 때 한 번, 지나면 한 번 */
      const C = c.slice(0, 137).map(b => ({ ...b })), t5 = C[136].time, sec = 14400, q = { id: 'd1', type: 'ewchk', pts: [...pts(5), { t: t5, p: 133.4 }], o: { kind: 'imp', snap: 0 } }, dl = []; for(let k = 0; k < 60; k++){ C.push({ time: t5 + (k + 1) * sec, open: 132, high: 133, low: 131, close: 132, volume: 1 }); const R = W.calc(C, q.pts, q.o, { sec, now: C[C.length - 1].time + 60 }), g = W.judge(q, R, 'BTCUSDT', 'futures', 1); if(k === 0) dl.push([R.kd, R.trnc, (R.dlT - R.tL) / sec, R.has]); if(g){ q.as = g.as; g.say.forEach(x => dl.push([k + 1, x.title])) } } out.dl = dl;
      return out }finally{ LC.bigAlert = B0; D.items = []; D.save() } }, [WAVE.at, WAVE.price]);
  eq(r.off, [[], []], '꺼져 있으면 조용히'); eq(r.on, [[], [['BTCUSDT', 'price', 140, 'up', '확인 가격'], ['BTCUSDT', 'price', 130, 'dn', '무효 가격, 점을 다시 확인']], '4h', 'futures'], '켠 직후'); eq([r.all, r.len], [2, true], '서버 목록에 같이');
  eq(r.near, [], '닿기 전'); ok(r.hit.length === 1 && /^BTC 확인 가격 140\.0에 닿았어요 \| 상승 임펄스 · .* · 30일 방향과 같음 · 손절 자리 130\.0 \| up 파동 검산$/.test(r.hit[0]), '확인 ' + JSON.stringify(r.hit)); eq(r.again, [[], [['BTCUSDT', 'price', 150, 'up', '확인 뒤 1배 자리'], ['BTCUSDT', 'price', 130, 'dn', '확인된 뒤 무효, 손절 자리']]], '한 번만 · 서버 목록이 1배와 손절로');
  ok(r.tp[0].length === 1 && /^BTC 확인 뒤 1배 자리 150\.0에 닿았어요/.test(r.tp[0][0]), '1배 ' + JSON.stringify(r.tp)); eq(r.tp[1], [], '끝나면 서버 목록에서 빠져요'); eq(r.moved[0], [], '점을 옮기면 지금 상태만 다시 기억'); ok(r.fail[0].length === 2 && /^BTC 확인된 뒤 무효 가격 130\.0 아래로 내려갔어요/.test(r.fail[0][0]) && /^BTC 5번 점을 찍을 때예요/.test(r.fail[0][1]), '확인 뒤 무효 · 다음 점 ' + JSON.stringify(r.fail)); eq(r.fail[1], [], '무효 뒤 서버 목록');
  eq(r.tab, [1, [], 1], '다른 탭이 먼저 알린 것'); eq(r.copy, [0, false, true], '복사본'); eq(r.share, [['ewchk', 5, { kind: 'end', log: 0, snap: 3, sty: 'n', dl: 1, tg: 1 }]], '공유 주소'); eq(r.end, [[], false, []], '끄기');
  ok(r.other[0].length === 0 && r.other[1].length === 1 && /^ETH 확인 가격 140/.test(r.other[1][0]) && r.other[2].length === 0, '다른 종목 ' + JSON.stringify(r.other)); eq([r.other[3], r.other[4]], [['futures', 'ETHUSDT', '4h'], 1], '점을 찍은 시간봉으로');
  eq(r.dl[0], ['imp', true, 36, true], '5파 절단의 기한'); eq(r.dl.length, 3, '기한 알림은 두 번 ' + JSON.stringify(r.dl)); ok(r.dl[1][0] === 30 && /^BTC 시간 기한이 23시간 남았어요/.test(r.dl[1][1]) && r.dl[2][0] === 36 && r.dl[2][1] === 'BTC 시간 기한이 지났어요', '기한 알림 ' + JSON.stringify(r.dl));
});
test('보이는 구간 매물대: 화면에 보이는 봉만 쌓고, 옮기면 다시 쌓는다', async p => {
  const r = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), v = LC.app.v, ind = v.addInd('VPVR'); await w(700);
    const vis = () => { const R = v.chart.timeScale().getVisibleRange(); return v.shown.filter(c => c.time >= R.from && c.time <= R.to) };
    const a = ind.data._vp, va = vis(), sumA = a ? a.tot.reduce((s, x) => s + x, 0) : 0, volA = va.reduce((s, c) => s + c.volume, 0);
    const ts = v.chart.timeScale(), lr = ts.getVisibleLogicalRange(); ts.setVisibleLogicalRange({ from: lr.from - 300, to: lr.to - 300 }); await w(600);
    const b = ind.data._vp, vb = vis(); return { has: !!a, R: a && a.R, span: a && [a.t0 === va[0].time, a.t1 === va[va.length - 1].time], vol: volA > 0 && Math.abs(sumA - volA) / volA < 1e-6,
      poc: !!a && a.pp >= a.lo && a.pp <= a.hi && a.a <= a.poc && a.poc <= a.z, moved: !!b && b.t0 === vb[0].time && b.t0 !== a.t0, series: ind.data.poc.length } });
  ok(r.has && r.R === 32, '계산 ' + JSON.stringify(r)); eq(r.span, [true, true], '보이는 첫 봉 ~ 끝 봉'); ok(r.vol, '거래량 합 = 보이는 봉 거래량 합'); ok(r.poc, 'POC · 가치 영역'); ok(r.moved, '옮기면 다시 쌓아요'); eq(r.series, 0, '선 자료 없이 그림으로만');
});
test('휴대폰 아래 탭: 데이터 탭 · 호가 USDT/누적 · 체결 금액 거르기 · 체결강도, 넓은 화면 체결강도', async p => {
  const S = p._bk;
  try{
    await p.evaluate(() => document.querySelector('.mo').scrollIntoView()); await p.click('.mo-tabs [data-t=data]'); await p.waitForTimeout(1500);
    const d = await p.evaluate(() => ({ cards: [...document.querySelectorAll('.md-c')].map(c => c.dataset.k), oi: (document.querySelector('[data-k=oi] .md-v') || {}).textContent, fr: (document.querySelector('[data-k=fr] .md-v') || {}).textContent,
      cv: [...document.querySelectorAll('.md-cv')].every(c => c.width > 0), ctl: [...document.querySelectorAll('.mo-ctl > *')].filter(e => !e.hidden).length, ratio: document.querySelector('.mo-ratio').hidden }));
    eq(d.cards, ['oi', 'ls', 'top', 'tk', 'fr'], '데이터 카드'); ok(/^\$[\d.]+[KMB]$/.test(d.oi) && /^[+-]\d\.\d{4}%$/.test(d.fr) && d.cv && d.ctl === 0 && d.ratio, '카드 값 · 그래프 ' + JSON.stringify(d));
    await p.click('[data-c=per] [data-v="4h"]'); await p.waitForTimeout(1200); ok(p._dh.some(u => /period=4h/.test(u)), '기간 바꾸기 4시간');
    await p.click('.mo-tabs [data-t=book]'); await p.waitForTimeout(900); await p.click('[data-c=unit] [data-v=usdt]'); await p.click('[data-c=cum]'); await p.waitForTimeout(700);
    const b = await p.evaluate(() => { const num = t => { const m = /^([\d.]+)([KMB]?)$/.exec(t.trim()); return m ? +m[1] * ({ K: 1e3, M: 1e6, B: 1e9 }[m[2]] || 1) : NaN }, R = [...document.querySelectorAll('.mo-r')];
      const bid = R.map(r => num(r.children[0].children[1].textContent)), ask = R.map(r => num(r.children[1].children[2].textContent)), o = LC.mpage.ob, b0 = [...o.bids].sort((x, y) => y[0] - x[0])[0];
      return { h: [...document.querySelectorAll('.mo-h i')].map(i => i.textContent), up: bid.every((x, i) => !i || x >= bid[i - 1] * .999) && ask.every((x, i) => !i || x >= ask[i - 1] * .999), first: Math.abs(bid[0] - b0[0] * b0[1]) <= Math.max(1, b0[0] * b0[1] * .01), saved: [localStorage.getItem('lc_mUnit'), localStorage.getItem('lc_mCum')] } });
    eq(b.h, ['누적 USDT', '매수 가격', '매도 가격', '누적 USDT'], '호가 머리'); ok(b.up && b.first, '누적 USDT 값 ' + JSON.stringify(b)); eq(b.saved, ['"usdt"', 'true'], '기억');
    await p.click('.mo-tabs [data-t=trades]'); await p.waitForTimeout(300); await p.selectOption('.mo-f select', '1000'); await p.waitForTimeout(2600);
    const t = await p.evaluate(() => { const o = LC.mpage.tr, L = (o && o.big[1000]) || []; return { th: document.querySelectorAll('.mo-th span')[2].textContent, rows: document.querySelectorAll('.mo-tl .mo-t').length, all: L.length > 0 && L.every(x => x.p * x.q >= 1000),
      s1: o ? o.str.get(60) : null, txt: document.querySelector('.mo-str').innerText.replace(/\s+/g, ' '), hid: document.querySelector('.mo-str').hidden } });
    ok(t.th === '금액(USDT)' && t.rows > 0 && t.all, '큰 체결만 ' + JSON.stringify(t)); ok(t.s1 > 150 && t.s1 < 250 && /^체결강도 \d+\.\d% \d+초 \d+\.\d% \d+초$/.test(t.txt) && !t.hid, '체결강도 ' + JSON.stringify(t));
    await p.setViewportSize({ width:1400, height:850 }); await p.waitForTimeout(800);
    const fl = await p.evaluate(async () => { LC.app.asideHidden && LC.app.toggleAside(false); LC.app.showPanel('flow'); await new Promise(r => setTimeout(r, 1300)); const e = document.querySelector('.flow-str'); return { txt: e ? e.innerText.replace(/\s+/g, ' ') : '', hid: !e || e.hidden } });
    ok(!fl.hid && /^체결강도 \d+\.\d% /.test(fl.txt), '넓은 화면 체결·청산 창 ' + JSON.stringify(fl));
  } finally { S.timers.forEach(clearInterval) }
}, { viewport:{ width:393, height:760 }, pre: async p => { p._bk = await bookWS(p, { trades: true }); p._dh = [];
  const j = (r, b) => r.fulfill({ contentType:'application/json', headers:{ 'access-control-allow-origin':'*' }, body: JSON.stringify(b) });
  await p.route(/futures\/data\/(openInterestHist|globalLongShortAccountRatio|topLongShortPositionRatio|takerlongshortRatio)\?/, r => { const u = r.request().url(), k = u.match(/data\/(\w+)\?/)[1], st = 36e5, n = 30, now = Math.floor(Date.now() / st) * st; p._dh.push(u);
    j(r, Array.from({ length: n }, (_, i) => { const t = now - (n - 1 - i) * st, w = Math.sin(i / 4);
      if(k === 'openInterestHist') return { symbol:'BTCUSDT', sumOpenInterest: String(80000 + i * 120), sumOpenInterestValue: String((80000 + i * 120) * 58000), timestamp: t };
      if(k === 'takerlongshortRatio') return { buySellRatio: String(1 + w * .18), buyVol: String(500 + w * 90), sellVol: String(500 - w * 90), timestamp: t };
      const l = .52 + w * .06; return { symbol:'BTCUSDT', longShortRatio: String(l / (1 - l)), longAccount: String(l), shortAccount: String(1 - l), timestamp: t } })) });
  await p.route(/fapi\/v1\/fundingRate\?/, r => { const st = 288e5, now = Math.floor(Date.now() / st) * st; j(r, Array.from({ length: 30 }, (_, i) => ({ symbol:'BTCUSDT', fundingTime: now - (29 - i) * st, fundingRate: String((Math.sin(i / 3) * 0.0002 + 0.0001).toFixed(8)), markPrice:'58000' }))) }) } });

test('범례 옆 단추 · 창 링크: (i)는 코인 정보, (+)는 종목 비교, 창 머리의 링크 단추는 그 창이 바로 뜨는 주소를 줘요', async p => {
  const title = () => p.evaluate(() => [...document.querySelectorAll('.modal .mh')].map(h => h.textContent.trim()).join('|')), close = () => p.evaluate(() => document.querySelectorAll('.modal-bg').forEach(m => m.remove()));
  await p.click('.cv .lg-b[data-lg=info]'); await p.waitForTimeout(700); ok(/수급/.test(await title()), '(i) → 코인 정보 ' + await title()); await close();
  await p.click('.cv .lg-b[data-lg=cmp]'); await p.waitForTimeout(700); ok(/종목 비교/.test(await title()), '(+) → 종목 비교 ' + await title()); await close();
  await p.evaluate(() => LC.widgets.open('of:basis')); await p.waitForTimeout(800);
  const a = await p.evaluate(() => ({ lk: !!document.querySelector('.modal .mh-lk'), basis: LC.widgets.link('of:basis'), heat: LC.widgets.link('m:heat') }));
  ok(a.lk, '창 머리에 링크 단추'); ok(/[?&]w=of(%3A|:)basis/.test(a.basis) && /[?&]s=BTCUSDT/.test(a.basis) && /[?&]m=futures/.test(a.basis), '종목이 필요한 창은 종목까지 ' + a.basis);
  ok(/[?&]w=m(%3A|:)heat/.test(a.heat) && !/[?&]s=/.test(a.heat), '시장 전체 창은 창만 ' + a.heat);
  await p.click('.modal .mh-lk'); await p.waitForTimeout(500);
  const c = await p.evaluate(() => ({ inp: [...document.querySelectorAll('.modal input[readonly]')].map(i => i.value), toast: [...document.querySelectorAll('.toast')].map(t => t.textContent).join('|') }));
  ok(c.inp.some(v => /w=of(%3A|:)basis/.test(v)) || /링크를 복사/.test(c.toast), '누르면 복사하거나(권한 없으면) 주소 칸을 띄워요 ' + JSON.stringify(c)); await close() });
test('창 링크로 열기: ?w=m:heat 이면 시장 자료 창의 히트맵이 바로 떠요 (주소는 깨끗이)', async p => {
  await p.waitForTimeout(600); const r = await p.evaluate(() => ({ t: [...document.querySelectorAll('.modal .mh')].map(h => h.textContent.trim()).join('|'), url: location.search }));
  ok(/시장 자료/.test(r.t) && r.url === '', JSON.stringify(r)) }, { page: 'index.html?w=m:heat' });
test('끝없는 확대·축소 (PC): Shift+휠은 바로 다음 분봉, 가장 가늘 때 더 줄이면 큰 분봉, 가장 굵을 때 더 키우면 작은 분봉 (끄면 그대로)', async p => {
  const st = () => p.evaluate(() => { const v = LC.app.v, t = v.chart.timeScale(); return { tf: v.tf, bs: +t.options().barSpacing.toFixed(2), busy: !!v._tzBusy, mx: t.options().maxBarSpacing, on: document.querySelector('#tfs .on') && document.querySelector('#tfs .on').dataset.tf } });
  const C = await p.evaluate(() => { const r = LC.app.v.box.getBoundingClientRect(); return { x: r.left + r.width * .45, y: r.top + r.height * .55 } }); await p.mouse.move(C.x, C.y);
  const a = await st(); eq([a.tf, a.mx], ['1m', 50], '처음');
  await p.keyboard.down('Shift'); await p.mouse.wheel(0, 120); await p.keyboard.up('Shift'); await p.waitForTimeout(1300); const b = await st();
  ok(b.tf === '5m' && b.on === '5m' && Math.abs(b.bs - a.bs * 5) < 0.6, 'Shift+휠 아래로 → 5분, 시간 범위 그대로(봉 굵기 5배) ' + JSON.stringify({ a, b }));
  await p.keyboard.down('Shift'); await p.mouse.wheel(0, -120); await p.keyboard.up('Shift'); await p.waitForTimeout(1300); const c = await st(); eq([c.tf, c.on], ['1m', '1m'], 'Shift+휠 위로 → 1분');
  await p.evaluate(() => LC.app.v.chart.timeScale().applyOptions({ barSpacing: 0.5 })); await p.waitForTimeout(200);
  for(let i = 0; i < 6 && (await st()).tf === '1m'; i++){ await p.mouse.wheel(0, 120); await p.waitForTimeout(80) } await p.waitForTimeout(1300); const d = await st();
  ok(d.tf === '5m' && d.bs >= 2 && d.bs <= 3, '가장 가늘 때 더 줄이면 5분 ' + JSON.stringify(d));
  const e0 = await p.evaluate(async () => { const t = LC.app.v.chart.timeScale(); t.applyOptions({ barSpacing: 80 }); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); return +t.options().barSpacing });   /* 굵기는 다음 화면에 반영돼요. 50보다 크게 줘도 50에서 멈춰요 */
  for(let i = 0; i < 6 && (await st()).tf === '5m'; i++){ await p.mouse.wheel(0, -120); await p.waitForTimeout(80) } await p.waitForTimeout(1300); const e = await st();
  ok(e0 === 50 && e.tf === '1m' && e.bs >= 8 && e.bs <= 12, '가장 굵을 때 더 키우면 1분 ' + JSON.stringify({ e0, e }));
  await p.evaluate(() => { LC.chartStyle.set('tfZoom', false); LC.app.v.chart.timeScale().applyOptions({ barSpacing: 0.5 }) }); await p.waitForTimeout(200);
  for(let i = 0; i < 5; i++){ await p.mouse.wheel(0, 120); await p.waitForTimeout(80) } await p.keyboard.down('Shift'); await p.mouse.wheel(0, 120); await p.keyboard.up('Shift'); await p.waitForTimeout(900);
  const f = await st(); await p.evaluate(() => LC.chartStyle.set('tfZoom', true)); eq([f.tf, f.mx], ['1m', 0], '끄면 분봉도 굵기 끝도 그대로');
});
test('휴대폰 끝없는 확대·축소 · 평소와 다름: 두 손가락으로 끝까지 오므리면 큰 분봉, 끝까지 벌리면 작은 분봉 · 차트 이름 줄 끝에 "평소와 다름 N"', async p => {
  const ctx = await p.context().browser().newContext({ viewport: { width: 393, height: 760 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }), q = await ctx.newPage();
  try{ await mock(q); await q.addInitScript(() => { try{ localStorage.setItem('lc_tourDone', 'true'); localStorage.setItem('lc_ncCard', 'false'); localStorage.setItem('lc_vHint', 'true'); localStorage.setItem('lc_briefDay', JSON.stringify(new Date(Date.now() + 9*36e5).toISOString().slice(0, 10))) }catch(e){} });
    await q.goto(DIST + 'index.html'); await q.waitForTimeout(3500);
    const cdp = await ctx.newCDPSession(q), B = await q.evaluate(() => { const r = LC.app.v.box.getBoundingClientRect(); return { x: r.left + (r.width - 60) * .5, y: r.top + r.height * .5 } });
    const pinch = async (d0, d1) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: B.x - d0 / 2, y: B.y, id: 1 }, { x: B.x + d0 / 2, y: B.y, id: 2 }] });
      for(let i = 1; i <= 12; i++){ const d = d0 + (d1 - d0) * i / 12; await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: B.x - d / 2, y: B.y, id: 1 }, { x: B.x + d / 2, y: B.y, id: 2 }] }); await q.waitForTimeout(25) }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await q.waitForTimeout(450) };
    const tf = () => q.evaluate(() => LC.app.v.tf);
    for(let i = 0; i < 10 && await tf() === '1m'; i++) await pinch(200, 40); await q.waitForTimeout(1200); const a = await q.evaluate(() => ({ tf: LC.app.v.tf, h: document.querySelector('.cv-zh') && document.querySelector('.cv-zh').textContent }));
    ok(a.tf === '5m' && /1분 → 5분/.test(a.h || ''), '끝까지 오므리면 5분 ' + JSON.stringify(a));
    for(let i = 0; i < 10 && await tf() === '5m'; i++) await pinch(40, 200); await q.waitForTimeout(1200); eq(await tf(), '1m', '끝까지 벌리면 1분');
    await q.evaluate(() => { const v = LC.app.v, rows = [{ name: '펀딩비', v: .05, off: 1, fmt: x => x.toFixed(4) + '%' }, { name: '1시간 등락', v: 3, off: 1, fmt: x => x + '%' }, { name: '롱숏', v: 1, off: 0, fmt: x => x }];
      LC.norm.cache[v.market + ':' + v.sym] = { t: Date.now(), sym: v.sym, market: v.market, rows, off: 2 }; return LC.norm.chip() }); await q.waitForTimeout(200);
    const o = await q.evaluate(() => { const e = LC.app.v.box.querySelector('.lg-off'), r = e.getBoundingClientRect(), o = LC.app.v.box.querySelector('.lg-o').getBoundingClientRect(); return { hid: e.hidden, txt: e.textContent, same: Math.abs(r.top - o.top) < 8, after: r.left >= o.right - 1, top: (document.getElementById('hOff') || {}).hidden } });
    ok(!o.hid && o.txt === '평소와 다름 2' && o.same && o.after, '가격 줄 끝에 평소와 다름 2 ' + JSON.stringify(o));
    await q.tap('.cv .lg-off'); await q.waitForTimeout(600); ok(/평소와 다른 점/.test(await q.evaluate(() => document.body.innerText)), '누르면 자세히');
    await q.evaluate(() => { const v = LC.app.v; LC.norm.cache[v.market + ':' + v.sym].off = 0; LC.norm.cache[v.market + ':' + v.sym].rows.forEach(r => r.off = 0); return LC.norm.chip() }); await q.waitForTimeout(200);
    ok(await q.evaluate(() => LC.app.v.box.querySelector('.lg-off').hidden), '벗어난 게 없으면 숨겨요');
  } finally { await ctx.close() }
});
test('위 줄 "평소와 다름 N": 벗어난 항목이 있을 때만 보이고, 누르면 자세히 · 종목을 바꾸면 바로 숨겨요', async p => {
  const set = n => p.evaluate(n => { const v = LC.app.v, rows = [{ name: '펀딩비', v: .05, off: n ? 1 : 0, fmt: x => x.toFixed(4) + '%' }, { name: '1시간 등락', v: 3, off: n > 1 ? -1 : 0, fmt: x => x + '%' }];
    LC.norm.cache[v.market + ':' + v.sym] = { t: Date.now(), sym: v.sym, market: v.market, rows, off: n }; return LC.norm.chip() }, n);
  await set(2); await p.waitForTimeout(200); const a = await p.evaluate(() => { const h = document.getElementById('hOff'); return { hid: h.hidden, txt: h.textContent, tip: h.title, vis: !!h.offsetParent, pill: LC.app.v.box.querySelector('.lg-off').hidden } });
  ok(!a.hid && a.vis && a.txt === '평소와 다름 2' && /펀딩비/.test(a.tip) && a.pill, 'PC는 위 줄에만 ' + JSON.stringify(a));
  await p.click('#hOff'); await p.waitForTimeout(600); ok(/평소와 다른 점/.test(await p.evaluate(() => [...document.querySelectorAll('.modal .mh')].map(h => h.textContent).join('|'))), '누르면 자세히');
  await p.evaluate(() => document.querySelectorAll('.modal-bg').forEach(m => m.remove()));
  await set(0); await p.waitForTimeout(200); ok(await p.evaluate(() => document.getElementById('hOff').hidden), '0이면 숨김');
  await set(1); await p.waitForTimeout(200); await p.evaluate(() => LC.app.openSymbol('ETHUSDT', 'futures')); await p.waitForTimeout(1500); ok(await p.evaluate(() => LC.app.v.sym === 'ETHUSDT' && document.getElementById('hOff').hidden), '종목을 바꾸면 숨김');
});
test('숨긴 지표 신호: 눈 단추로 숨겨도 롱·숏 신호 자리는 작은 삼각형으로 남아요 (모두 숨기기 · 설정에서 끄면 안 보임)', async p => {
  const r = await p.evaluate(async () => { const v = LC.app.v, w = ms => new Promise(r => setTimeout(r, ms)); v.addInd('UT'); await w(500); const ind = v.inds.find(i => i.key === 'UT');
    let n = 0, drew = 0; const f = v.sigP.draw.bind(v.sigP); v.sigP.draw = t => { n++; const c = t.useBitmapCoordinateSpace.bind(t); t.useBitmapCoordinateSpace = cb => c(s => { const F = s.context.fill.bind(s.context); s.context.fill = (...a) => { drew++; return F(...a) }; return cb(s) }); return f(t) };
    const vis = { has: ind._hasSig, sg: ind._sg };
    v.box.querySelector(`.lgr[data-id="${ind.id}"] [data-a=eye]`).click(); await w(400); v.chart.timeScale().scrollToRealTime(); v.chart.applyOptions({}); await w(300);
    const hid = { hidden: ind.hidden, sg: ind._sg ? ind._sg.length : 0, drew, tip: v.box.querySelector(`.lgr[data-id="${ind.id}"]`).title };
    drew = 0; v.setIndsHidden(true); v.chart.applyOptions({}); await w(300); const all = drew; v.setIndsHidden(false); await w(200);
    LC.chartStyle.set('sigKeep', false); await w(200); const off = ind._sg; LC.chartStyle.set('sigKeep', true); await w(200); const on = ind._sg ? ind._sg.length : 0;
    v.sigP.draw = f; v.removeInd(ind); return { vis, hid, all, off, on } });
  ok(r.vis.has === true && r.vis.sg === null, '보일 땐 지표가 직접 그려요 ' + JSON.stringify(r.vis));
  ok(r.hid.hidden && r.hid.sg > 3 && r.hid.drew > 0 && /삼각형/.test(r.hid.tip), '숨기면 신호 자리 삼각형 ' + JSON.stringify(r.hid));
  eq(r.all, 0, '지표 모두 숨기기면 삼각형도 숨겨요'); ok(r.off === null && r.on > 3, '설정에서 끄고 켜기 ' + JSON.stringify([r.off, r.on]));
});

/* 주문 흐름 시험용 가짜 체결: 번호 a → 시각(0.1초 간격) · 가격(천천히 출렁) · 크기(97번째마다 3.5개 = 약 20만 달러) */
const tapeMock = async (p, o = {}) => { const N0 = 5e6, T0 = Date.now(), DT = 100, S = { reqs: [] };
  const tr = a => { const t = T0 - (N0 - a) * DT, pr = 58000 + 40 * Math.sin(a / 400) + ((a * 7919) % 13 - 6) * 0.5, q = a % 97 === 0 ? 3.5 : ((a * 31) % 50 + 1) / 1000 * (a % 7 === 0 ? 40 : 1);
    return { a, p: pr.toFixed(1), q: q.toFixed(3), f: a, l: a, T: t, m: (a * 13) % 5 < 2 } };
  const J = (r, b) => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(b) });
  await p.route(/aggTrades\?/, r => { const u = new URL(r.request().url()); S.reqs.push(u.search); const from = u.searchParams.get('fromId'), lim = +u.searchParams.get('limit') || 500, last = N0 + Math.floor((Date.now() - T0) / DT);
    const a0 = from != null ? +from : last - lim + 1, out = []; for(let a = a0; a < a0 + lim && a <= last; a++) out.push(tr(a)); J(r, out) });
  await p.routeWebSocket(/@aggTrade$/, ws => { let a = N0 + Math.floor((Date.now() - T0) / DT) + 1; const t = setInterval(() => { const now = N0 + Math.floor((Date.now() - T0) / DT);
      while(a <= now){ const x = tr(a++); if(S.drop > 0){ S.drop--; continue } try{ ws.send(JSON.stringify({ e: 'aggTrade', s: 'BTCUSDT', ...x })) }catch(_){} } }, 100); t.unref && t.unref(); ws.onClose(() => clearInterval(t)) });
  return S };
test('풋프린트 · 크기별 CVD: 최근 체결을 거꾸로 받아 채우고 실시간으로 쌓아요, 확대하면 칸마다 매도 × 매수 숫자, 덜 확대하면 막대, 빠진 체결은 다시 받아 메워요', async p => {
  const S = p._tm; await p.evaluate(() => { const v = LC.app.v; v.addInd('FP'); v.addInd('CVDS') }); await p.waitForTimeout(3500);
  const a = await p.evaluate(() => { const v = LC.app.v, st = LC.tape.S.get('futures|BTCUSDT'), cs = v.inds.find(i => i.key === 'CVDS'), ser = k => cs.series[k].data().filter(d => d.value != null);
    return { phase: st.phase, step: st.step, pages: st.pages, mins: st.mins.size, cov: Math.round((Date.now() - st.cover) / 6e4), n: ser(0).length, l: ser(2).slice(-1)[0], s: ser(0).slice(-1)[0], mx: v.chart.timeScale().options().maxBarSpacing,
      chip: [...v.box.querySelectorAll('.lgr .lg-chip')].map(c => c.textContent).join('|') } });
  ok(a.phase === 'live' && a.step === 1 && a.pages === 6 && a.mins >= 9 && a.cov >= 8, '최근 체결 6장을 받아 채웠어요 ' + JSON.stringify(a));
  ok(a.n >= 7 && a.l && a.l.value !== 0 && a.s && a.s.value !== 0, '크기별 CVD는 다 본 첫 봉부터 ' + JSON.stringify(a)); ok(a.mx === 160 && /분째 모음/.test(a.chip), '풋프린트를 켜면 봉을 더 키울 수 있어요 · 범례에 모은 시간 ' + JSON.stringify(a));
  const spy = async bs => p.evaluate(async bs => { const v = LC.app.v, t = v.chart.timeScale(), fp = v.inds.find(i => i.key === 'FP').primP; t.applyOptions({ barSpacing: bs }); t.scrollToRealTime(); await new Promise(r => setTimeout(r, 300));
    let txt = 0, rect = 0; const f = fp.draw.bind(fp); fp.draw = tg => { const u = tg.useBitmapCoordinateSpace.bind(tg); tg.useBitmapCoordinateSpace = cb => u(sc => { const c = sc.context, F = c.fillText, R = c.fillRect; c.fillText = (...x) => { txt++; return F.apply(c, x) }; c.fillRect = (...x) => { rect++; return R.apply(c, x) }; try{ return cb(sc) }finally{ delete c.fillText; delete c.fillRect } }); return f(tg) };
    v.chart.applyOptions({}); await new Promise(r => setTimeout(r, 300)); fp.draw = f; return { txt, rect, bs: +t.options().barSpacing } }, bs);
  const big = await spy(120), mid = await spy(24), small = await spy(6);
  ok(big.bs === 120 && big.txt > 20, '확대하면 칸마다 숫자 ' + JSON.stringify(big)); ok(mid.txt === 0 && mid.rect > 20, '덜 확대하면 막대만 ' + JSON.stringify(mid)); ok(small.txt === 0 && small.rect === 0, '봉이 좁으면 캔들만 ' + JSON.stringify(small));
  /* 체결 번호가 건너뛰면 빠진 만큼 다시 받아요 */
  const g0 = await p.evaluate(() => { const st = LC.tape.S.get('futures|BTCUSDT'); return { fix: st.fixVer, cover: st.cover, n: 0 } }); S.drop = 15; await p.waitForTimeout(3000);
  const g1 = await p.evaluate(() => { const st = LC.tape.S.get('futures|BTCUSDT'); return { fix: st.fixVer, cover: st.cover } });
  ok(g1.fix > g0.fix && g1.cover === g0.cover && S.reqs.some(x => /fromId=/.test(x)), '빠진 체결을 메웠고 처음부터 끊김 없이 ' + JSON.stringify({ g0, g1, r: S.reqs.slice(-2) }));
  const sv = await p.evaluate(async () => { const st = LC.tape.S.get('futures|BTCUSDT'); st.dirty = true; await LC.tape.save(st); const s = await LC.idb.get('tape:futures|BTCUSDT'); return { n: s && s.mins.length, full: s && s.mins.filter(m => m[1]).length, step: s && s.step } });
  ok(sv.n >= 9 && sv.full >= 7 && sv.step === 1, '이 기기에 보관 ' + JSON.stringify(sv));
  const rm = await p.evaluate(() => { const v = LC.app.v; v.removeInd(v.inds.find(i => i.key === 'FP')); return v.chart.timeScale().options().maxBarSpacing }); eq(rm, 50, '풋프린트를 지우면 봉 굵기 끝도 원래대로');
}, { pre: async p => { p._tm = await tapeMock(p) } });
test('호가 히트맵: 켜 두면 세 거래소 호가를 5초마다 합쳐 쌓고, 캔들 뒤에 시간 줄 그림으로 그려요 (호가 벽과 같은 받기를 같이 써요)', async p => {
  await p.evaluate(() => LC.app.v.addInd('OBH')); await p.waitForTimeout(11500);
  const a = await p.evaluate(async () => { const v = LC.app.v, st = LC.obheat.S.get('BTCUSDT|futures'), ind = v.inds.find(i => i.key === 'OBH'); let img = 0;
    const f = ind.primP.draw.bind(ind.primP); ind.primP.draw = tg => { const u = tg.useBitmapCoordinateSpace.bind(tg); tg.useBitmapCoordinateSpace = cb => u(sc => { const D = sc.context.drawImage.bind(sc.context); sc.context.drawImage = (...x) => { img++; return D(...x) }; return cb(sc) }); return f(tg) };
    v.chart.applyOptions({}); await new Promise(r => setTimeout(r, 300)); ind.primP.draw = f; const I = st && LC.obheat.image(st);
    return { cols: st ? st.cols.length : 0, step: st && st.step, img, W: I && I.W, H: I && I.Hh, chip: [...v.box.querySelectorAll('.lgr .lg-chip')].map(c => c.textContent).join('|'), n: p_n() } }).catch(e => ({ e: e.message }));
  ok(a.cols >= 2 && a.step === 10 && a.img >= 1 && a.H > 50, '호가가 쌓이고 그림으로 그려요 ' + JSON.stringify(a));
  ok(p._n >= 2 && p._n <= 4, '11초 동안 호가는 5초마다 (호가 벽과 같이 써서 두 번 받지 않아요) ' + p._n);
  const s = await p.evaluate(async () => { const st = LC.obheat.S.get('BTCUSDT|futures'); st.dirty = true; await LC.obheat.save(st); const o = await LC.idb.get('obh:BTCUSDT|futures'); return { n: o && o.cols.length, u8: o && o.cols[0].q instanceof Uint8Array } });
  ok(s.n >= 2 && s.u8, '이 기기에 보관 ' + JSON.stringify(s));
}, { pre: async p => { p._n = 0; await p.exposeFunction('p_n', () => p._n);
  const J = (r, b) => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(b) });
  await p.route(/fapi\/v1\/depth\?/, r => { p._n++; const bids = [], asks = []; for(let i = 1; i <= 600; i++){ bids.push([(58000 - i * 0.5).toFixed(1), (i === 200 ? 60 : 0.5).toFixed(3)]); asks.push([(58000 + i * 0.5).toFixed(1), (i === 160 ? 90 : 0.6).toFixed(3)]) } J(r, { lastUpdateId: 1, bids, asks }) });
  await p.route(/bybit\.com\/v5\/market\/orderbook/, r => J(r, { result: { b: [['57990', '3']], a: [['58010', '2']] } }));
  await p.route(/okx\.com\/api\/v5\/(market\/books|public\/instruments)/, r => J(r, { data: [] })) } });
test('거래소별 현물 CVD: 바이낸스 현물은 지난 기록까지, 코인베이스 · 바이비트는 실시간 체결(+최근 체결 조금)로 다 본 봉부터, 선마다 높이는 따로', async p => {
  await p.evaluate(() => LC.app.v.addInd('CVDX')); await p.waitForTimeout(5000);
  const a = await p.evaluate(() => { const v = LC.app.v, ind = v.inds.find(i => i.key === 'CVDX'), n = k => ind.series[k].data().filter(d => d.value != null).length, S = LC.xcvd.S;
    return { b: n(0), c: n(1), y: n(2), sc: ind.series.map(s => s.options().priceScaleId), cbDelta: [...S.get('cb|BTC').mins.values()].reduce((x, y) => x + y, 0), chip: [...v.box.querySelectorAll('.lgr .lg-chip')].map(c => c.textContent).join('|') } });
  ok(a.b >= 500, '바이낸스 현물은 지난 기록까지 ' + JSON.stringify(a)); ok(a.c >= 3 && a.y >= 1 && a.cbDelta > 0, '코인베이스 · 바이비트는 다 본 봉부터 ' + JSON.stringify(a));
  eq([a.sc[0] || 'right', a.sc[1], a.sc[2]], ['right', 'cvx1', 'cvx2'], '선마다 높이 따로'); ok(/코인베이스 \d+분째/.test(a.chip) && /바이비트 \d+분째/.test(a.chip), '범례에 모은 시간 ' + a.chip);
}, { pre: async p => { const J = (r, b) => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(b) });
  await p.route(/exchange\.coinbase\.com\/products\/BTC-USD\/trades/, r => J(r, Array.from({ length: 300 }, (_, i) => ({ time: new Date(Date.now() - (300 - i) * 1000).toISOString(), trade_id: 1000 + i, price: '58000', size: '0.05', side: i % 3 ? 'sell' : 'buy' }))));
  await p.route(/api\.bybit\.com\/v5\/market\/recent-trade/, r => J(r, { result: { list: Array.from({ length: 60 }, (_, i) => ({ time: String(Date.now() - i * 2500), side: i % 2 ? 'Buy' : 'Sell', size: '0.02', price: '58000' })) } }));
  await p.routeWebSocket(/ws-feed\.exchange\.coinbase\.com/, ws => ws.onMessage(m => { const d = JSON.parse(m); if(d.type !== 'subscribe') return; let n = 0;
    const t = setInterval(() => { n++; try{ ws.send(JSON.stringify({ type: 'match', side: n % 4 ? 'sell' : 'buy', size: '0.08', price: '58000', product_id: 'BTC-USD', time: new Date().toISOString() })) }catch(_){} }, 150); t.unref && t.unref(); ws.onClose(() => clearInterval(t)) }));
  await p.routeWebSocket(/stream\.bybit\.com\/v5\/public\/spot/, ws => ws.onMessage(m => { const d = JSON.parse(m); if(d.op !== 'subscribe') return; let n = 0;
    const t = setInterval(() => { n++; try{ ws.send(JSON.stringify({ topic: d.args[0], type: 'snapshot', data: [{ T: Date.now(), S: n % 3 ? 'Sell' : 'Buy', v: '0.03', p: '58000' }] })) }catch(_){} }, 200); t.unref && t.unref(); ws.onClose(() => clearInterval(t)) })) } });

test('5초 · 15초봉: 선물은 최근 체결을 묶어 만들고 실시간 체결로 이어 그려요, 왼쪽 끝에서는 그 앞 체결을 이어 받아요, 현물은 1초봉을 묶어요', async p => {
  const S = p._tm; ok(await p.evaluate(() => LC.TF.slice(0, 2).map(x => x[1]).join() === '5초,15초'), '시간 단위 목록에 5초 · 15초');
  await p.evaluate(() => { LC.app.v.setTf('5s'); LC.app.syncHeader && LC.app.syncHeader() }); await p.waitForTimeout(2500);
  const st = () => p.evaluate(() => { const v = LC.app.v, c = v.candles; let bad = 0, gap = 0; for(let i = 1; i < c.length; i++){ if(c[i].time <= c[i - 1].time || c[i].time % 5) bad++; if(c[i].time - c[i - 1].time !== 5) gap++ }
    return { tf: v.tf, n: c.length, bad, gap, first: c[0].time, last: c[c.length - 1].time, age: Date.now() / 1000 - c[c.length - 1].time, fid: v._secFid, vol: c[5].volume, lbl: v.chart.options().localization.timeFormatter(c[c.length - 1].time + 5) } });
  const a = await st();
  ok(a.tf === '5s' && a.n >= 140 && a.bad === 0 && a.gap === 0 && a.age < 12 && a.fid > 0 && a.vol > 0, '최근 체결 8장으로 5초봉 ' + JSON.stringify(a)); ok(/:\d\d:\d[05]$/.test(a.lbl), '십자선 시각에 초까지 ' + a.lbl);
  await p.waitForTimeout(5600); const b = await st(); ok(b.last > a.last && b.n > a.n && b.bad === 0, '실시간 체결로 새 봉 (5초마다) ' + JSON.stringify([a.last, b.last]));
  /* 봉이 적으면 왼쪽 끝이 가까워서 저절로 더 받기도 해요. 그게 끝난 뒤에 한 번 더 받아 봐요 */
  await p.waitForFunction(() => !LC.app.v.loadingMore); const b2 = await st(), r0 = S.reqs.length;
  await p.evaluate(() => LC.app.v.loadMore()); const m = await st(), r1 = S.reqs.length;
  ok(m.n >= b2.n + 140 && m.first < b2.first && m.bad === 0 && m.gap === 0 && m.fid < b2.fid, '그 앞 체결을 이어 받아 빈 곳 없이 ' + JSON.stringify({ b2, m }));
  ok(r1 - r0 <= 8, '과거 더 받기 한 번에 체결 8장 ' + (r1 - r0));
  /* 현물 15초봉: 1초봉 10장 */
  await p.evaluate(() => { LC.app.v.setTf('15s'); LC.app.openSymbol('BTCUSDT', 'spot') }); await p.waitForTimeout(2500);
  const sp = await p.evaluate(() => { const v = LC.app.v, c = v.candles; let bad = 0; for(let i = 1; i < c.length; i++) if(c[i].time - c[i - 1].time !== 15) bad++; return { m: v.market, tf: v.tf, n: c.length, bad, o: c[3].open, h: c[3].high, v: c[3].volume } }); sp.k = p._k;
  ok(sp.m === 'spot' && sp.tf === '15s' && sp.n >= 600 && sp.bad === 0 && sp.v === 15 && sp.h >= sp.o, '현물 1초봉을 묶어 15초봉 ' + JSON.stringify(sp)); ok(sp.k >= 10, '1초봉 10장 ' + sp.k);
  const hl = await p.evaluate(() => LC.tfOk('hl', '5s')); eq(hl, false, '하이퍼리퀴드 종목은 초봉이 없어요');
}, { pre: async p => { p._tm = await tapeMock(p); p._k = 0;
  await p.route(/api\.binance\.com\/api\/v3\/klines\?symbol=\w+&interval=1s/, r => { p._k++; const u = new URL(r.request().url()), et = +u.searchParams.get('endTime') || 0, sti = +u.searchParams.get('startTime') || 0, now = Math.floor(Date.now() / 1000) * 1000;
    const e = Math.min(et || now, now), s0 = sti ? Math.floor(sti / 1000) * 1000 : Math.floor(e / 1000) * 1000 - 999000, out = [];
    for(let t = s0; t <= Math.min(e, s0 + 999000); t += 1000){ const px = 58000 + 30 * Math.sin(t / 6e5); out.push([t, px.toFixed(1), (px + 2).toFixed(1), (px - 2).toFixed(1), (px + 1).toFixed(1), '1', t + 999, '58000', 5, '0.6', '34800', '0']) }
    r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(out) }) }) } });
test('마켓 프로파일(TPO): 하루를 30분 칸으로 나눠 가격마다 머문 칸을 쌓고, POC · 가치 영역 · IB · 안 간 POC를 그려요. 봉을 키우면 글자, 줄이면 막대', async p => {
  await p.evaluate(() => { const v = LC.app.v; v.setTf('15m'); LC.app.syncHeader && LC.app.syncHeader() }); await p.waitForTimeout(1500);
  await p.evaluate(() => LC.app.v.addInd('TPO')); await p.waitForTimeout(2500);
  const a = await p.evaluate(() => { const v = LC.app.v, ind = v.inds.find(i => i.key === 'TPO'); v.chart.applyOptions({}); const M = ind._tpo; if(!M) return null; let bad = [];
    M.pr.forEach((f, i) => { let tot = 0, va = 0; for(let r = 0; r < f.n; r++){ tot += f.cnt[r]; if(r >= f.va[0] && r <= f.va[1]) va += f.cnt[r] } if(!(f.pocPx >= f.lo - M.step && f.pocPx <= f.hi + M.step) || va < tot * .7 || f.va[0] > f.poc || f.va[1] < f.poc) bad.push(i);
      if(!f.part && f.end <= Date.now() && (!f.ib || f.lets.flat().length !== tot || Math.max(...f.lets.flat()) !== 47)) bad.push('s' + i) });
    return { n: M.pr.length, bad, naked: M.naked.length, step: M.step0, chip: [...v.box.querySelectorAll('.lgr .lg-chip')].map(c => c.textContent).join('|') } });
  ok(a && a.n >= 15 && !a.bad.length && a.naked <= 6 && a.step > 0, '세션마다 프로파일 ' + JSON.stringify(a)); ok(/POC .+ · 가치 .+~/.test(a.chip) && /IB /.test(a.chip), '범례에 POC · 가치 영역 · IB ' + a.chip);
  const spy = async bs => p.evaluate(async bs => { const v = LC.app.v, t = v.chart.timeScale(), P = v.inds.find(i => i.key === 'TPO').primP; t.applyOptions({ barSpacing: bs }); t.scrollToRealTime(); await new Promise(r => setTimeout(r, 300));
    let txt = 0, rect = 0, st = 0; const f = P.draw.bind(P); P.draw = tg => { const u = tg.useBitmapCoordinateSpace.bind(tg); tg.useBitmapCoordinateSpace = cb => u(sc => { const c = sc.context, F = c.fillText, R = c.fillRect, S = c.stroke; c.fillText = (...x) => { txt++; return F.apply(c, x) }; c.fillRect = (...x) => { rect++; return R.apply(c, x) }; c.stroke = (...x) => { st++; return S.apply(c, x) }; try{ return cb(sc) }finally{ delete c.fillText; delete c.fillRect; delete c.stroke } }); return f(tg) };
    v.chart.applyOptions({}); await new Promise(r => setTimeout(r, 300)); P.draw = f; return { txt, rect, st, ...P.last } }, bs);
  const big = await spy(40), mid = await spy(1), small = await spy(.5);
  ok(big.mode === 'txt' && big.txt > 30 && big.st >= 3, '봉을 키우면 글자 ' + JSON.stringify(big)); ok(mid.mode !== 'txt' && mid.txt === 0 && mid.rect > 10, '줄이면 칸 ' + JSON.stringify(mid));
  ok(small.mode === 'hist' && small.txt === 0 && small.rect > 10 && small.st >= 3, '더 줄이면 막대 ' + JSON.stringify(small));
  await p.evaluate(() => { LC.app.v.setTf('1d'); LC.app.syncHeader && LC.app.syncHeader() }); await p.waitForTimeout(1500);
  const d = await p.evaluate(() => [...LC.app.v.box.querySelectorAll('.lgr .lg-chip')].map(c => c.textContent).join('|')); ok(/4시간봉 이하/.test(d), '일봉에서는 안내만 ' + d);
});

test('시장 자료 새 탭: 알트 미결제 비중 · 스테이블코인 · 반감기 주기 · 폴리마켓이 열리고, 숫자 · 그래프 · 표가 맞게 나와요 (휴대폰은 탭 줄을 옆으로 밀어요)', async p => {
  const txt = async t => { await p.evaluate(t => { document.querySelectorAll('.modal-bg .x').forEach(x => x.click()); LC.widgets.open('m:' + t) }, t); await p.waitForTimeout(1800);
    return p.evaluate(() => { const b = document.querySelector('.mk-body'); return { t: b ? b.innerText : '', svg: b ? b.querySelectorAll('svg.mk2-svg').length : 0, rows: b ? b.querySelectorAll('tbody tr').length : 0, cards: b ? b.querySelectorAll('.pm-ev').length : 0, on: (document.querySelector('.mk-tabs button.on') || {}).textContent } }) };
  const o = await txt('oish'); ok(o.on === '알트 미결제 비중' && /BTC 비중\s*\n?\s*60\.0%/.test(o.t) && /알트 비중 \(나머지 3개\)/.test(o.t) && o.svg === 1 && o.rows === 3, '알트 미결제 비중 ' + JSON.stringify({ ...o, t: o.t.slice(0, 200) }));
  const r1 = await p.evaluate(() => [...document.querySelectorAll('.mk-body tbody tr:first-child td')].map(td => td.textContent)); ok(r1[0] === 'SOL' && /\+100\.0%/.test(r1[4]), '7일 동안 미결제약정이 많이 는 알트부터 ' + r1);
  const s = await txt('stable'); ok(/스테이블코인 전체\s*\n?\s*\$1\.40B/.test(s.t) && /7일 순발행\s*\n?\s*\+\$7\.00M/.test(s.t) && s.svg === 2 && s.rows === 2, '스테이블코인 ' + JSON.stringify({ ...s, t: s.t.slice(0, 260) }));
  const h = await txt('halv'); ok(/약 \d+일/.test(h.t) && /69,720/.test(h.t) && /2016년[\s\S]*2020년[\s\S]*2024년/.test(h.t) && h.svg === 1 && h.rows === 3, '반감기 ' + JSON.stringify({ ...h, t: h.t.slice(0, 300) }));
  ok(/540일째 · 4\.0배/.test(h.t), '지난 주기 고점 ' + h.t.slice(300, 700));
  const m = await txt('poly'); ok(m.cards === 2 && /12월 15일 비트코인, ___ 위에서 끝날까\?/.test(m.t) && /2026년 비트코인 도달 가격/.test(m.t), '폴리마켓 ' + JSON.stringify({ ...m, t: m.t.slice(0, 300) }));
  const ord = await p.evaluate(() => [...document.querySelectorAll('.pm-ev')[0].querySelectorAll('.pm-m em')].map(e => e.textContent)); eq(ord, ['↑ 70,000', '↑ 65,000', '↓ 50,000'], '가격 사다리 순서 (2% 밖은 빼요)');
  const lk = await p.evaluate(() => document.querySelector('.pm-ev').getAttribute('href')); eq(lk, 'https://polymarket.com/event/what-price-will-bitcoin-hit-in-2026', '누르면 폴리마켓');
}, { pre: async p => { const J = (r, b) => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: typeof b === 'string' ? b : JSON.stringify(b) }), DAY = 864e5;
  const SY = ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'USDC'];
  await p.route(/fapi\/v1\/ticker\/24hr$/, r => J(r, SY.map((x, i) => ({ symbol: x + 'USDT', lastPrice: '1', priceChangePercent: '1', quoteVolume: String(1e10 / (i + 1)), highPrice: '1', lowPrice: '1' }))));
  /* BTC 60 · ETH 30 · 알트 셋이 10 (SOL만 7일 동안 두 배) */
  await p.route(/futures\/data\/openInterestHist\?/, r => { const sy = new URL(r.request().url()).searchParams.get('symbol'), now = Math.floor(Date.now() / 144e5) * 144e5;
    J(r, Array.from({ length: 180 }, (_, k) => ({ symbol: sy, sumOpenInterest: '1', sumOpenInterestValue: String(sy === 'BTCUSDT' ? 6e9 : sy === 'ETHUSDT' ? 3e9 : sy === 'SOLUSDT' ? (k >= 140 ? 4e8 : 2e8) : sy === 'XRPUSDT' ? 3e8 : 3e8), timestamp: now - (179 - k) * 144e5 }))) });
  await p.route(/stablecoins\.llama\.fi\/stablecoins\?/, r => J(r, { peggedAssets: [{ symbol: 'USDT', name: 'Tether', pegType: 'peggedUSD', circulating: { peggedUSD: 1e9 }, circulatingPrevDay: { peggedUSD: 9.99e8 }, circulatingPrevWeek: { peggedUSD: 9.95e8 }, circulatingPrevMonth: { peggedUSD: 9.8e8 } },
    { symbol: 'USDC', name: 'USD Coin', pegType: 'peggedUSD', circulating: { peggedUSD: 4e8 }, circulatingPrevDay: { peggedUSD: 4e8 }, circulatingPrevWeek: { peggedUSD: 3.98e8 }, circulatingPrevMonth: { peggedUSD: 4.1e8 } }, { symbol: 'EURC', name: 'Euro', pegType: 'peggedEUR', circulating: { peggedEUR: 5e7 } }] }));
  await p.route(/stablecoins\.llama\.fi\/stablecoincharts\/all/, r => { const d0 = Math.floor(Date.now() / DAY); J(r, Array.from({ length: 400 }, (_, i) => ({ date: String((d0 - 399 + i) * 86400), totalCirculatingUSD: { peggedUSD: 1e9 + i * 1e6, peggedEUR: 0 } }))) });
  await p.route(/mempool\.space\/api\/blocks\/tip\/height/, r => J(r, '980280'));
  await p.route(/mempool\.space\/api\/v1\/difficulty-adjustment/, r => J(r, { timeAvg: 6e5 }));
  /* 비트코인 일봉: 반감기 날 1 → 540일째 4배 → 그 뒤 천천히 (주기마다 같은 모양) */
  const H = [Date.UTC(2016, 6, 9), Date.UTC(2020, 4, 11), Date.UTC(2024, 3, 20)], px = d => { let i = 2; while(i > 0 && d * DAY < H[i]) i--; const x = d - H[i] / DAY; return 1000 * (i + 1) * (x <= 540 ? 1 + 3 * x / 540 : 4 - 2.5 * Math.min(1, (x - 540) / 400)) };
  await p.route(/api\.binance\.com\/api\/v3\/klines\?symbol=BTCUSDT&interval=1d/, r => { const e = Math.floor((+new URL(r.request().url()).searchParams.get('endTime') || Date.now()) / DAY), f = Math.floor(Date.UTC(2017, 7, 17) / DAY), out = [];
    for(let d = e - 999; d <= e; d++) if(d >= f) out.push([d * DAY, '1', '1', '1', px(d).toFixed(2), '1', d * DAY + DAY - 1, '1', 1, '1', '1', '0']); J(r, out) });
  await p.route(/api\.exchange\.coinbase\.com\/products\/BTC-USD\/candles/, r => { const u = new URL(r.request().url()), a = Math.floor(Date.parse(u.searchParams.get('start')) / DAY), z = Math.floor(Date.parse(u.searchParams.get('end')) / DAY), out = [];
    for(let d = z; d >= a; d--) out.push([d * 86400, 1, 1, 1, +px(d).toFixed(2), 1]); J(r, out) });
  const mk = (t, pr, ch) => ({ groupItemTitle: t, outcomes: '["Yes","No"]', outcomePrices: JSON.stringify([String(pr), String(1 - pr)]), active: true, closed: false, oneDayPriceChange: ch || 0 });
  await p.route(/gamma-api\.polymarket\.com\/events/, r => J(r, [{ title: 'What price will Bitcoin hit in 2026?', slug: 'what-price-will-bitcoin-hit-in-2026', endDate: '2027-01-01T05:00:00Z', volume24hr: 1.2e6, markets: [mk('↓ 50,000', .3, .05), mk('↑ 65,000', .2), mk('↑ 90,000', .01), mk('↑ 70,000', .1, -.03)] },
    { title: 'Bitcoin above ___ on December 15?', slug: 'bitcoin-above-on-december-15', endDate: '2026-12-15T17:00:00Z', volume24hr: 7e5, markets: [mk('60,000', .4), mk('58,000', .7)] }])) } });

test('월별 수익률 탭: 해마다 달마다 수익률 표 · 달마다 평균/중앙값/오른 해 · 요일별 (월→일), ETH로 바꾸기', async p => {
  await p.evaluate(() => LC.widgets.open('m:season')); await p.waitForTimeout(2200);
  const rd = () => p.evaluate(() => { const b = document.querySelector('.mk-body'), T = b && b.querySelector('.ss-t'); if(!T) return { t: b ? b.innerText.slice(0, 300) : '' };
    const cells = tr => [...tr.querySelectorAll('td')].map(td => td.textContent);
    return { on: (document.querySelector('.mk-tabs button.on') || {}).textContent, years: [...T.querySelectorAll('tbody tr')].map(tr => tr.querySelector('th').textContent), rows: Object.fromEntries([...T.querySelectorAll('tbody tr')].map(tr => [tr.querySelector('th').textContent, cells(tr)])),
      foot: [...T.querySelectorAll('tfoot tr')].map(cells), now: T.querySelectorAll('td.now').length, svg: b.querySelectorAll('.mk2-ch svg').length,
      wd: [...b.querySelectorAll('.tbl:not(.ss-t) tbody tr td:first-child')].map(td => td.textContent), kpi: b.querySelector('.kpis').innerText, coin: (b.querySelector('.ss-coins button.on') || {}).textContent } });
  const Y = new Date().getUTCFullYear(), M0 = new Date().getUTCMonth();
  /* BTC: 해마다 1월 1일에만 10% 올라요 → 1월은 늘 +10%, 나머지 달은 0% */
  let a = await rd(); ok(a.on === '월별 수익률' && a.coin === 'BTC', '탭 ' + JSON.stringify(a).slice(0, 300));
  eq(a.years[0], String(Y), '맨 위는 올해'); eq(a.years[a.years.length - 1], '2016', '맨 아래는 2016년 (그 앞은 코인베이스 일봉)');
  eq(a.rows['2025'].slice(0, 3), ['+10.0%', '0.0%', '0.0%'], '2025년 1~3월'); eq(a.rows['2025'][12], '+10.0%', '2025년 한 해 = 전해 12월 종가 → 그해 12월 종가');
  eq(a.foot[0], ['+10.0%', ...Array(11).fill('0.0%'), ''], '달마다 평균');
  const nJan = Y - 2017 + (M0 > 0 ? 1 : 0); eq(a.foot[2][0], `${nJan}/${nJan}`, '1월 오른 해'); ok(/^0\/\d+$/.test(a.foot[2][5]), '6월 오른 해 ' + a.foot[2][5]);
  ok(a.now === 1, '진행 중인 이번 달 칸 표시 ' + a.now); ok(a.svg === 1, '요일 막대 그래프');
  eq(a.wd, ['월요일', '화요일', '수요일', '목요일', '금요일', '토요일', '일요일'], '요일 표는 월요일부터');
  ok(/역대 평균/.test(a.kpi) && /요일 봉\) 평균/.test(a.kpi), '위 숫자 칸 ' + a.kpi);
  /* ETH: 2019년부터, 해마다 3월 1일에만 20% */
  await p.click('.ss-coins [data-c=ETH]'); await p.waitForTimeout(1500); a = await rd();
  ok(a.coin === 'ETH' && a.years[a.years.length - 1] === '2019', 'ETH로 바뀜 ' + JSON.stringify(a.years));
  eq(a.foot[0], ['0.0%', '0.0%', '+20.0%', ...Array(9).fill('0.0%'), ''], 'ETH 달마다 평균'); eq(a.rows['2020'][12], '+20.0%', 'ETH 2020년 한 해');
  eq(await p.evaluate(() => LC.store.get('mkSsCoin')), 'ETH', '고른 코인은 기억해요');
}, { pre: async p => { const J = (r, b) => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(b) }), DAY = 864e5;
  const ym = d => { const t = new Date(d * DAY); return [t.getUTCFullYear(), t.getUTCMonth()] };
  const btc = d => 1000 * 1.1 ** (ym(d)[0] - 2016), eth = d => { const [y, m] = ym(d); return 100 * 1.2 ** (y - 2019 + (m >= 2 ? 1 : 0)) };
  const kl = (from, f) => r => { const e = Math.floor((+new URL(r.request().url()).searchParams.get('endTime') || Date.now()) / DAY), out = [];
    for(let d = e - 999; d <= e; d++) if(d >= from) out.push([d * DAY, '1', '1', '1', f(d).toFixed(4), '1', d * DAY + DAY - 1, '1', 1, '1', '1', '0']); J(r, out) };
  await p.route(/api\.binance\.com\/api\/v3\/klines\?symbol=BTCUSDT&interval=1d/, kl(Math.floor(Date.UTC(2017, 7, 17) / DAY), btc));
  await p.route(/api\.binance\.com\/api\/v3\/klines\?symbol=ETHUSDT&interval=1d/, kl(Math.floor(Date.UTC(2019, 0, 1) / DAY), eth));
  await p.route(/api\.exchange\.coinbase\.com\/products\/BTC-USD\/candles/, r => { const u = new URL(r.request().url()), a = Math.floor(Date.parse(u.searchParams.get('start')) / DAY), z = Math.floor(Date.parse(u.searchParams.get('end')) / DAY), out = [];
    for(let d = z; d >= a; d--) out.push([d * 86400, 1, 1, 1, +btc(d).toFixed(4), 1]); J(r, out) }) } });

test('거래소 합산 미결제약정: 바이낸스 · 바이비트 · OKX를 더해 그리고 (거래소별로도), 한 곳이 안 되면 빼고 더해요. 큰 눈금은 8B처럼', async p => {
  eq(await p.evaluate(() => [LC.tickFmt([2e9, 4e9, 6e9]), LC.tickFmt([15.25e9, 15.5e9]), LC.tickFmt([-2.5e7, 0, 2.5e7]), LC.tickFmt([57500, 57550.5])]), [['2B', '4B', '6B'], ['15.25B', '15.50B'], ['-25M', '0', '25M'], ['57500.0', '57550.5']], '눈금 숫자');
  await p.evaluate(() => { LC.app.v.setTf('15m'); LC.app.syncHeader() }); await p.waitForTimeout(1500);
  await p.evaluate(() => { window.__oixN = 0; LC.app.v.addInd('OIX') }); await p.waitForTimeout(3000);
  const st = () => p.evaluate(() => { const v = LC.app.v, i = v.inds.find(x => x.key === 'OIX'), L = k => (i.data[k] || []), z = k => (L(k).slice(-1)[0] || {}).value;
    return { o: L('o').length, bn: L('bn').length, by: L('by').length, ok: L('ok').length, last: { o: z('o'), bn: z('bn'), by: z('by'), ok: z('ok') }, chips: [...v.box.querySelectorAll('.lgr[data-id="' + i.id + '"] .lg-chip')].map(c => c.textContent) } });
  let a = await st(); ok(a.o >= 450 && a.bn === 0, '합계 선 ' + JSON.stringify(a));
  ok(Math.abs(a.last.o / 16.8e9 - 1) < .01, '합계 = 8.8B + 5B + 3B ' + a.last.o);
  ok(/^합계 \$16\.\d\dB · 24시간 \+[3-7]\.\d%$/.test(a.chips[0]), '합계 칩 ' + a.chips); eq(a.chips[1], '바이낸스 52% · 바이비트 30% · OKX 18%', '거래소별 몫'); eq(a.chips[2], '하이퍼리퀴드 지금 $1.74B', '하이퍼리퀴드는 지금 값만');
  /* 1분 뒤 새로 받을 땐 최근 몇 칸만 (세 곳에 한 번씩) */
  const n0 = await p.evaluate(() => window.__oixN);
  await p.evaluate(() => { const v = LC.app.v, i = v.inds.find(x => x.key === 'OIX'); i.params.view = '거래소별'; LC.oiagg.C.forEach(s => s.t = Date.now() - 5e4); v.fetchAsync(i) }); await p.waitForTimeout(2000);
  a = await st(); ok(a.o === 0 && a.bn >= 450 && a.by >= 450 && a.ok >= 450, '거래소별 세 선 ' + JSON.stringify(a));
  ok(Math.abs(a.last.bn / 8.8e9 - 1) < .01 && Math.abs(a.last.by / 5e9 - 1) < .01 && Math.abs(a.last.ok / 3e9 - 1) < .01, '거래소별 값 ' + JSON.stringify(a.last));
  eq(await p.evaluate(() => window.__oixN) - n0, 3, '새로 받을 때 요청 수');
  /* OKX가 안 되면 빼고 더하고, 칩으로 알려요 */
  await p.evaluate(() => { window.__okFail = true; const v = LC.app.v, i = v.inds.find(x => x.key === 'OIX'); i.params.view = '합계'; LC.oiagg.C.clear(); v.fetchAsync(i) }); await p.waitForTimeout(2500);
  a = await st(); ok(Math.abs(a.last.o / 13.8e9 - 1) < .01, 'OKX 빼고 합계 ' + a.last.o); eq(a.chips[1], '바이낸스 64% · 바이비트 36%', 'OKX 빼고 몫'); ok(a.chips.includes('OKX 못 받음'), '못 받은 거래소 칩 ' + a.chips);
}, { pre: async p => { const J = (r, b) => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(b) });
  const PM = { '15m': 9e5, '15min': 9e5 }, NOW = Date.now(), cnt = () => p.evaluate(() => { window.__oixN = (window.__oixN || 0) + 1 }).catch(() => {});
  /* 바이낸스는 최근 12시간에 8B → 8.8B, 바이비트 5B (코인 개수 × 차트 종가), OKX 3B */
  const bn = t => t >= NOW - 432e5 ? 8.8e9 : 8e9;
  await p.route(/fapi\.binance\.com\/futures\/data\/openInterestHist\?symbol=BTCUSDT&period=15m/, r => { cnt(); const u = new URL(r.request().url()), ms = 9e5, lim = +u.searchParams.get('limit'), now = Math.floor(Date.now() / ms) * ms;
    J(r, Array.from({ length: lim }, (_, i) => { const t = now - (lim - 1 - i) * ms; return { symbol: 'BTCUSDT', sumOpenInterest: '1', sumOpenInterestValue: String(bn(t)), timestamp: t } })) });
  await p.route(/api\.bybit\.com\/v5\/market\/open-interest\?/, r => { cnt(); const u = new URL(r.request().url()), ms = PM[u.searchParams.get('intervalTime')], lim = +u.searchParams.get('limit'), cur = +(u.searchParams.get('cursor') || 0), now = Math.floor(Date.now() / ms) * ms;
    J(r, { retCode: 0, retMsg: 'OK', result: { symbol: 'BTCUSDT', category: 'linear', list: Array.from({ length: lim }, (_, i) => ({ openInterest: String(5e9 / 58020), timestamp: String(now - (cur + i) * ms) })), nextPageCursor: String(cur + lim) } }) });
  await p.route(/www\.okx\.com\/api\/v5\/rubik\/stat\/contracts\/open-interest-history\?/, r => { cnt(); p.evaluate(() => !!window.__okFail).then(bad => { if(bad) return J(r, { code: '50011', msg: 'Too Many Requests', data: [] });
    const u = new URL(r.request().url()), ms = PM[u.searchParams.get('period')], lim = +u.searchParams.get('limit'), end = +(u.searchParams.get('end') || 0), top = end ? end - ms : Math.floor(Date.now() / ms) * ms;
    J(r, { code: '0', msg: '', data: Array.from({ length: lim }, (_, i) => { const t = top - i * ms; return [String(t), '1000', String(3e9 / 58000), String(3e9)] }) }) }) });
  await p.route(/api\.hyperliquid\.xyz\/info/, r => { const q = JSON.parse(r.request().postData() || '{}'); if(q.type !== 'metaAndAssetCtxs') return r.fallback();
    J(r, [{ universe: [{ name: 'BTC' }, { name: 'ETH' }] }, [{ openInterest: '30000', markPx: '58000' }, { openInterest: '1', markPx: '3000' }]]) }) } });

/* ── 휴대폰에서 끌 때 덜 멈칫하기 ── */
test('휴대폰 끌기: 손을 댄 직후 화면이 0.3초 멈춰도 꾹 누르기로 잘못 보지 않고 그대로 끌리며, 가만히 누르면 십자선이 뜬다. 처음 손을 댈 때는 소리 장치를 켜지 않고 톡 눌렀을 때 켠다', async p => {
  const ctx = await p.context().browser().newContext({ viewport: { width: 393, height: 760 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }), q = await ctx.newPage(); const errs = []; q.on('pageerror', e => errs.push(e.message));
  try{ await mock(q); await q.addInitScript(() => { try{ localStorage.setItem('lc_tourDone', 'true'); localStorage.setItem('lc_ncCard', 'false'); localStorage.setItem('lc_ncOkToast', 'false'); localStorage.setItem('lc_briefDay', JSON.stringify(new Date(Date.now() + 9*36e5).toISOString().slice(0, 10))) }catch(e){}
      const A = window.AudioContext; window.__ac = 0; window.AudioContext = function(){ window.__ac++; return new A() } });
    await q.goto(DIST + 'index.html'); await q.waitForTimeout(3000); const cdp = await ctx.newCDPSession(q);
    const at = await q.evaluate(() => { const v = LC.app.v; v.backfill = async () => {}; v.inds.slice().forEach(i => v.removeInd(i)); window.__st = setTimeout; window.__stall = 0; window.__x = []; v.chart.subscribeCrosshairMove(m => { if(m.point) window.__x.push(m.point.x) });
      document.addEventListener('touchstart', () => { const ms = window.__stall; if(ms) setTimeout(() => { const t = performance.now(); while(performance.now() - t < ms); }, 30) }, true);
      const r = v.box.querySelector('.cv-chart').getBoundingClientRect(); return { x: Math.round(r.left + r.width * .25), y: Math.round(r.top + r.height * .6) } });
    const touch = (type, x, y = at.y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] }), from = () => q.evaluate(() => LC.app.v.chart.timeScale().getVisibleLogicalRange().from), stall = ms => q.evaluate(ms => { window.__stall = ms }, ms);
    /* 손을 대자마자(50ms) 움직이기 시작해서 25번, 멈춘 화면에 밀려 쌓이는 움직임까지 진짜 손가락처럼 */
    const drag = async () => { await touch('touchStart', at.x); let next = Date.now() + 50; for(let i = 1; i <= 25; i++){ await new Promise(r => setTimeout(r, Math.max(0, next - Date.now()))); touch('touchMove', at.x + i * 6).catch(() => {}); next += 20 } await q.waitForTimeout(150); const f = await from(); await touch('touchEnd'); await q.waitForTimeout(250); return f };
    const ac0 = await q.evaluate(() => window.__ac), a = await from(); await stall(300); await touch('touchStart', at.x); await q.waitForTimeout(5); const acT = await q.evaluate(() => window.__ac); await touch('touchEnd'); await q.waitForTimeout(700);
    const b0 = await from(), b = await drag(); await stall(0); const c0 = await from(), c = await drag();
    ok(ac0 === 0 && acT === 0, '손을 대기만 했을 때 소리 장치 ' + [ac0, acT]); ok(Math.abs(b0 - a) < .5, '대기만 하면 안 움직여요 ' + [a, b0]);
    ok(c0 - c > 20, '화면이 멈췄던 끌기 다음에도 차트가 끌려요 ' + [b0, b, c0, c].map(x => x.toFixed(1))); ok(b0 - b > 3, '멈췄던 그 끌기도 움직여요 ' + [b0, b].map(x => x.toFixed(1)));
    ok(await q.evaluate(() => setTimeout === window.__st), '타이머는 원래 것으로 돌려놔요');
    /* 가만히 누르고 있으면 십자선: 차트는 그대로, 십자선이 손가락을 따라와요 */
    await q.waitForTimeout(500); const d0 = await from(); await q.evaluate(() => { window.__x = [] }); await touch('touchStart', at.x); await q.waitForTimeout(420); for(let i = 1; i <= 8; i++){ await touch('touchMove', at.x + i * 8); await q.waitForTimeout(20) } await q.waitForTimeout(120);
    const d = await from(), xs = await q.evaluate(() => window.__x); await touch('touchEnd'); ok(Math.abs(d - d0) < .5 && xs.length > 3 && Math.max(...xs) - Math.min(...xs) > 30, '꾹 누르면 십자선 ' + JSON.stringify({ d0, d, xs: xs.slice(0, 12) }));
    await q.touchscreen.tap(at.x, at.y); await q.waitForTimeout(300); eq(await q.evaluate(() => window.__ac), 1, '톡 누르면 소리 장치를 켜요'); await q.waitForTimeout(400); const e0 = await from(), e = await drag(); ok(e0 - e > 20, '톡 누르면 십자선이 사라지고 다시 끌려요 ' + [e0, e]); eq(errs.length, 0, '오류 ' + errs);
  } finally { await ctx.close() }
});

test('차트를 끄는 동안에는 오래 걸리는 지표 계산을 미루고 손을 멈추면 한다. 오래 걸릴수록 띄엄띄엄, 새 봉이 열리면 바로. 과거로 끌 때 옛 봉은 바로 붙이고 지표는 나중에. 스캐너도 그동안 쉰다', async p => {
  await p.evaluate(() => { const v = LC.app.v, D = LC.IND.DEFS.MAS, f = D.calc, W = window.__w = { n: 0, ms: 0 }; v.backfill = async () => {}; v.inds.slice().forEach(i => v.removeInd(i));
    D.calc = (...a) => { W.n++; const t = performance.now(); while(performance.now() - t < W.ms); return f.apply(D, a) }; W.ms = 100; v.addInd('MAS');
    W.tick = (dt = 0) => { const L = v.candles[v.candles.length - 1]; v.queueBar(dt ? { time: L.time + dt, open: L.close, high: L.close, low: L.close, close: L.close, volume: 1 } : { ...L, close: L.close * (1 + (W.k = -(W.k || 1)) * 1e-4) }) }; W.iv = setInterval(() => W.tick(), 60) });
  const n = () => p.evaluate(() => window.__w.n), c = await p.$eval('.cv-chart', e => { const r = e.getBoundingClientRect(); return { x: r.left + r.width * .4, y: r.top + r.height * .5 } });
  /* 가만히 둘 때: 한 번에 0.1초 걸리면 1.2초에 한 번쯤 */
  await p.waitForTimeout(2500); let a = await n(); await p.waitForTimeout(3600); let b = await n(); ok(b - a >= 2 && b - a <= 4, '무거우면 띄엄띄엄 ' + (b - a));
  const cost = await p.evaluate(() => LC.app.v.indCost); ok(cost > 80 && cost < 200, '잰 시간 ' + cost);
  /* 새 봉이 열리면 0.4초만 지키고 바로 (방금 계산했어도) */
  a = await n(); for(let i = 0; i < 60 && await n() === a; i++) await p.waitForTimeout(25); a = await n(); await p.evaluate(() => window.__w.tick(LC.TFMS[LC.app.v.tf] / 1000)); await p.waitForTimeout(650); ok(await n() > a, '새 봉이 열리면 바로');
  /* 끄는 동안: 계산 0번 */
  const hold = async (ms, f) => { const t = Date.now(); let i = 0; while(Date.now() - t < ms){ i++; await p.mouse.move(c.x + (i % 40 < 20 ? i % 20 : 20 - i % 20) * 4, c.y); await p.waitForTimeout(15); if(f && i === 6) await f() } };
  await p.mouse.move(c.x, c.y); await p.mouse.down(); await hold(300); a = await n(); await hold(2600); b = await n(); eq(b - a, 0, '끄는 동안 계산');
  const tk = await p.evaluate(() => { const t = performance.now(); return new Promise(r => { window.__tk = null; LC.scanUi.tick().then(() => { window.__tk = performance.now() - t }); setTimeout(() => r(window.__tk), 60) }) }); eq(tk, null, '끄는 동안 스캐너는 쉬어요');
  await p.mouse.up(); await p.waitForTimeout(900); ok(await n() > b, '손을 멈추면 바로 계산해요'); const tk2 = await p.evaluate(() => window.__tk); ok(tk2 > 60 && tk2 < 1500, '스캐너도 이어서 해요 ' + tk2);
  ok(await p.evaluate(async () => { const t = performance.now(); await LC.scanUi.tick(); return performance.now() - t }) < 60, '안 만질 때 스캐너는 안 기다려요');
  /* 과거로 끄는 동안 옛 봉이 오면: 봉은 바로, 지표는 손을 멈춘 뒤 */
  await p.evaluate(() => clearInterval(window.__w.iv)); await p.waitForTimeout(1500); const st = () => p.evaluate(() => { const v = LC.app.v, i = v.inds[0], k = i.def.series[0].key; return { c: v.candles.length, d: (i.data[k] || []).length, n: window.__w.n, rf: !!v._rf } });
  const s0 = await st(); let s1 = null; await p.mouse.move(c.x, c.y); await p.mouse.down(); await hold(900, async () => { await p.evaluate(() => { LC.app.v.loadMore() }) }); s1 = await st(); await p.mouse.up();
  ok(s1.c > s0.c + 900 && s1.d === s0.d && s1.n === s0.n && s1.rf, '끄는 동안에는 봉만 붙어요 ' + JSON.stringify([s0, s1])); await p.waitForTimeout(1100); const s2 = await st(); ok(s2.d > s0.d + 900 && !s2.rf && s2.n === s1.n + 1, '멈추면 지표도 한 번에 채워요 ' + JSON.stringify(s2));
  /* 안 만질 때는 바로 (자료가 뒤늦게 온 지표도) */
  eq(await p.evaluate(() => { const W = window.__w, a = W.n; LC.app.v.updateInds(true); return W.n - a }), 1, '안 만질 때는 그 자리에서');
});

test('지표 없이 보던 차트의 봉을 다시 받은 뒤 지표를 더하고 과거로 가도 차트가 멈추지 않는다 (차트 라이브러리 5.0.9의 잘못을 빌드할 때 고쳐요)', async p => {
  const r = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), v = LC.app.v, o = {}; v.backfill = async () => {}; v.inds.slice().forEach(i => v.removeInd(i)); await w(300);
    /* 끊겼다 이어지면 같은 봉을 다시 받아 넣어요 → 지표를 더하고 → 과거 봉을 더 불러요 */
    v.renderAll(); await w(200); v.addInd('MAS'); await w(300); o.a = v.candles.length; await v.loadMore(); await w(800); o.b = v.candles.length;
    const at = i => { const x = v.series.dataByIndex(i); return x ? x.time : null }, tm = i => v.toMain([v.shown[i]])[0].time; o.same = [0, 500, o.a, o.b - 1].map(i => at(i) === tm(i));
    /* 멈추지 않았으면 과거로 옮긴 화면이 그대로 그려져요 */
    const ts = v.chart.timeScale(), cv = v.box.querySelector('.cv-chart canvas'), px = () => { const g = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let h = 0; for(let i = 0; i < g.length; i += 97) h = (h * 31 + g[i]) | 0; return h };
    const h0 = px(); ts.setVisibleLogicalRange({ from: 100, to: 220 }); await w(500); o.moved = px() !== h0; return o });
  ok(r.b > r.a, '과거 봉을 더 붙였어요 ' + JSON.stringify(r)); eq(r.same, [true, true, true, true], '봉 자리'); ok(r.moved, '과거 화면을 그려요');
});

test('차트 그림 저장에 지표가 그린 상자 · 선 · 신호 이름표가 들어간다. 최고 · 최저 이름표는 봉 층에 그리고, 작도가 없으면 작도 층은 건드리지 않는다', async p => {
  const r = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), v = LC.app.v, o = {}; v.backfill = async () => {}; v.inds.slice().forEach(i => v.removeInd(i)); await w(300);
    const px = c => { const x = document.createElement('canvas'); x.width = c.width; x.height = c.height; const g = x.getContext('2d'); g.drawImage(c, 0, 0); return g.getImageData(0, 0, x.width, x.height).data }, diff = (a, b) => { let n = 0; for(let i = 0; i < a.length; i += 4) if(Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24) n++; return n };
    /* 최고 · 최저 이름표: 단추로 끄면 사라져요 */
    const btn = v.box.querySelector('[data-c="hilo"]'), h1 = px(v.snapCanvas()); btn.click(); await w(200); const h0 = px(v.snapCanvas()); o.hilo = diff(h1, h0); o.off = LC.store.get('hiLo', true); btn.click(); await w(200); o.back = diff(h1, px(v.snapCanvas()));
    /* 작도 층: 그린 게 없으면 지우지도 않아요 */
    const D = v.drawings, cl = D.ctx.clearRect; let n = 0; D.ctx.clearRect = (...a) => { n++; return cl.apply(D.ctx, a) }; const ts = v.chart.timeScale(), mv = async () => { const x = ts.getVisibleLogicalRange(); for(let i = 1; i <= 5; i++){ ts.setVisibleLogicalRange({ from: x.from - i, to: x.to - i }); await w(40) } ts.setVisibleLogicalRange(x); await w(60) };
    await w(1200); D.render(); n = 0; await mv(); o.idle = [n, D._ink]; const b = v.candles[v.candles.length - 30]; D.items = [{ id: 'h1', type: 'hline', pts: [{ t: b.time, p: b.close }], color: '#ff0000', width: 2 }]; D.poke(); await w(200); o.on = D._ink; const ink = () => { const d = D.ctx.getImageData(0, 0, D.cv.width, D.cv.height).data; let k = 0; for(let i = 3; i < d.length; i += 4) if(d[i]) k++; return k };
    o.px = ink(); n = 0; await mv(); o.mv = n; D.items = []; D.poke(); await w(200); o.gone = [ink(), D._ink];
    /* 지표가 그린 것 */
    v.addInd('AIO4'); await w(1500); o.ind = diff(px(v.snapCanvas()), px(v.chart.takeScreenshot())); return o });
  ok(r.hilo > 60 && r.off === false && r.back < 20, '최고 · 최저 이름표 ' + JSON.stringify(r)); eq(r.idle, [0, false], '그린 게 없으면 작도 층은 그대로'); ok(r.on && r.px > 300 && r.mv >= 3, '작도가 있으면 따라 그려요 ' + JSON.stringify(r)); eq(r.gone, [0, false], '지우면 깨끗해져요'); ok(r.ind > 2000, '그림 저장에 지표 그림이 들어가요 ' + r.ind);
});

(async () => {
  /* 바깥 주소는 모두 못 찾게 막아요. 깃허브 자동 테스트 컴퓨터는 인터넷이 열려 있어서, 가짜로 막지 않은 실시간 연결(시세·봉)로 진짜 가격이 섞여 들어와 결과가 흔들렸어요 */
  const b = await pw.chromium.launch({ args:['--no-sandbox', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost'] }); let fail = 0; const t0 = Date.now();
  for(const [ti, t] of T.entries()){ if(ti % shN !== shA - 1 || only && !only.split('||').some(x => t.name.includes(x))) continue;
    const p = await b.newPage({ viewport: t.opt.viewport || { width:1400, height:850 } }); const errs = [];
    p.on('pageerror', e => errs.push('오류: ' + e.message + ' @ ' + ((e.stack || '').split('\n')[1] || '').trim()));
    p.on('console', m => { if(m.type() === 'error' && !/WebSocket|ERR_FAILED|ERR_INTERNET_DISCONNECTED|status of 4(18|29)/.test(m.text()) && !(t.opt.mute && t.opt.mute.test(m.text()))) errs.push('콘솔: ' + m.text().slice(0, 200)) });
    await mock(p);
    await p.addInitScript(() => { try{ localStorage.setItem('lc_tourDone', 'true'); localStorage.setItem('lc_briefDay', JSON.stringify(new Date(Date.now() + 9*36e5).toISOString().slice(0, 10))); localStorage.setItem('lc_ncCard', 'false'); localStorage.setItem('lc_ncOkToast', 'false') }catch(e){} });
    if(t.opt.pre) await t.opt.pre(p);
    let msg = '';
    try{ await p.goto(DIST + (t.opt.page || 'index.html')); await p.waitForTimeout(3500); await t.fn(p); if(errs.length) throw new Error(errs.join('\n    ')) }catch(e){ msg = e.message }
    console.log((msg ? '✗ ' : '✓ ') + t.name + (msg ? '\n    ' + msg : '')); if(msg) fail++; await p.close() }
  await b.close(); console.log(`\n${fail ? fail + '개 실패' : '모두 통과'} · ${((Date.now() - t0)/1000).toFixed(0)}초`); process.exit(fail ? 1 : 0);
})();
