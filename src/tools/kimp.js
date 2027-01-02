/* 코인마다 김프의 "평소"를 재요: 업비트 원화 1시간봉 ÷ (바이낸스 현물 1시간봉 × 업비트 테더 1시간봉) − 1의 최근 이레 가운데값과 보통 범위(5~95%).
   환율 대신 업비트 테더로 나눠서 환율이 움직인 것은 빠져요. 업비트의 유의 · 주의 표시도 같이 적어요. 비밀 값은 쓰지 않아요.
   쓰는 법: node tools/kimp.js --out 폴더. 사이트는 결과 파일(kimp.json)을 읽어요 (js/kimpnorm.js) */
const fs = require('fs'), path = require('path');
const UP = 'https://api.upbit.com/v1', BN = 'https://data-api.binance.vision/api/v3', H = 36e5, HOURS = 168, MIN = 72;
const wait = ms => new Promise(r => setTimeout(r, ms));
async function get(u, tries = 4){ for(let i = 0; ; i++){ try{ const r = await fetch(u, { signal: AbortSignal.timeout(15000) }); if(r.ok) return await r.json(); if(r.status !== 429 && r.status < 500) throw Object.assign(new Error(`${r.status} ${u}`), { stop: true }); throw new Error(`${r.status} ${u}`) }catch(e){ if(e.stop || i >= tries - 1) throw e; await wait(1500 * (i + 1)) } } }
const q = (a, p) => { const x = (a.length - 1) * p, i = Math.floor(x); return a[i] + ((a[i + 1] ?? a[i]) - a[i]) * (x - i) }, r3 = v => Math.round(v * 1000) / 1000;
/* 봉 시작 시각 → 종가. 업비트는 거래가 없던 시간의 봉이 없어요 */
const upMap = L => new Map(L.map(x => [Date.parse(x.candle_date_time_utc + 'Z'), x.trade_price])), bnMap = L => new Map(L.map(x => [+x[0], +x[4]]));
/* 세 시세가 다 있는 시각만. 아직 안 끝난 봉(now가 들어 있는 시간)은 빼요 */
function norm(up, bn, usdt, now){ const from = now - HOURS * H, v = []; up.forEach((p, t) => { const b = bn.get(t), u = usdt.get(t); if(t >= from && t + H <= now && p > 0 && b > 0 && u > 0) v.push((p / (b * u) - 1) * 100) });
  if(v.length < MIN) return null; v.sort((a, b) => a - b); return [r3(q(v, .5)), r3(q(v, .05)), r3(q(v, .95)), v.length] }
/* 업비트 유의 · 주의: 유의는 거래 지원을 끝낼 수도 있다는 표시, 주의는 급등락 · 입금 몰림 같은 것 */
const CAUT = { PRICE_FLUCTUATIONS: '가격 급등락', TRADING_VOLUME_SOARING: '거래량 급등', DEPOSIT_AMOUNT_SOARING: '입금량 급등', GLOBAL_PRICE_DIFFERENCES: '국내외 가격 차이', CONCENTRATION_OF_SMALL_ACCOUNTS: '소수 계정 집중' };
function flags(M){ const o = {}; M.forEach(m => { const e = m.market_event, c = String(m.market).slice(4); if(!/^KRW-/.test(m.market) || !e) return; const L = Object.keys(CAUT).filter(k => e.caution && e.caution[k]); if(e.warning || L.length) o[c] = { w: e.warning ? 1 : 0, c: L } }); return o }
async function main(out){
  const now = Date.now(), M = await get(`${UP}/market/all?is_details=true`), have = new Set((await get(`${BN}/ticker/price`)).map(x => x.symbol));
  const C = M.filter(m => /^KRW-/.test(m.market)).map(m => m.market.slice(4)).filter(c => c !== 'USDT' && have.has(c + 'USDT')); await wait(150);
  const usdt = upMap(await get(`${UP}/candles/minutes/60?market=KRW-USDT&count=200`)), B = {}, res = {}; let bad = 0;
  const Q = C.slice(); await Promise.all(Array.from({ length: 8 }, async () => { for(let c; (c = Q.shift());) try{ B[c] = bnMap(await get(`${BN}/klines?symbol=${c}USDT&interval=1h&limit=200`)) }catch(e){ bad++ } }));
  for(const c of C){ await wait(140); if(!B[c]) continue; try{ const n = norm(upMap(await get(`${UP}/candles/minutes/60?market=KRW-${encodeURIComponent(c)}&count=200`)), B[c], usdt, now); if(n && Math.abs(n[0]) < 15) res[c] = n }catch(e){ bad++ } }
  const n = Object.keys(res).length; console.log(`코인 ${C.length}개 중 ${n}개, 못 받은 것 ${bad}개, 표시 ${Object.keys(flags(M)).length}개`); if(n < C.length * 0.6) throw new Error('받은 코인이 너무 적어서 안 올려요');
  fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, 'kimp.json'), JSON.stringify({ t: now, days: HOURS / 24, c: res, f: flags(M) })) }
module.exports = { norm, flags, upMap, bnMap, CAUT };
if(require.main === module){ const i = process.argv.indexOf('--out'); main(i > 0 ? process.argv[i + 1] : 'out').catch(e => { console.error(e.message); process.exit(1) }) }
