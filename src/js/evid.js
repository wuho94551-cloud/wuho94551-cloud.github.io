/* 근거: 한 코인에서 서로 다른 규칙이 같은 방향을 가리키는지 세요. "지금" 탭의 "오늘 볼 신호", 신호 알림에 붙는 근거 줄, 1년 성적(tools/rules.js)이 모두 이 파일의 count를 써요. 서버(worker/wuho-api.js)에도 같은 규칙이 있어요 (시험이 같은지 봐요).
   규칙 이름(fam) = 뿌리가 같은 신호를 묶는 이름. 통합의 추세돌파와 돌파 스캐너처럼 같은 규칙이면 스캐너가 둘이어도 하나로 세요.
   오늘 볼 신호 = 새로 확정된 신호 하나에, 14일 안에 확정돼 아직 끝나지 않은 다른 규칙의 신호가 같은 방향으로 둘 이상 있고, 반대 방향은 하나도 없을 때 */
(() => {
const DAY = 86400, SEC = { '5m':300, '15m':900, '30m':1800, '1h':3600, '4h':14400, '1d':DAY }, WIN = 14 * DAY, NEED = 2, KEEP = WIN + 2 * DAY;
/* 1년 성적이 손해라 접어 둔 셋. 근거로도 치지 않아요 */
const OUT = new Set(['sc_bwj', 'sc_wyk', 'sc_ict']);
const SF = { tb:'trend', ews:'ew', sc_bs4:'sweep', sc_bsl:'sweep', sc_bss:'sweep', sc_bws:'wave', sc_bwj:'wave', fs:'fade', sc_wyk:'wyk', sc_ict:'ict', sc_osb:'flush', sc_vws:'vwt', sc_pmp:'pump' };
const KF = { T:'trend', BW:'wave', MG:'flush' }, ofKey = k => KF[k] || (/^EW/.test(k) ? 'ew' : 'uni');
const ofName = n => /추세/.test(n) ? 'trend' : /파동/.test(n) ? 'wave' : /엘리엇/.test(n) ? 'ew' : /투매/.test(n) ? 'flush' : 'uni';
/* 통합만 신호마다 규칙이 달라요 (k = 규칙 기호, 없으면 이름으로). 투매 반등은 통합의 다른 신호와 달리 1시간봉이에요 */
const tfOf = (src, nm, tf) => src === 'sc_u4' && ofName(nm || '') === 'flush' ? '1h' : tf;
/* 알짜는 타점마다: ★ 급락 반등은 투매 반등과 뿌리가 같고(시장이 급락한 뒤의 되돌림), ◆ BTC 급등 따라 사기(5번)는 따로 */
const famOf = (src, k, nm) => src === 'sc_alz' ? (+k === 5 || /따라/.test(nm || '') ? 'lag' : 'flush') : SF[src] || (k ? ofKey(k) : ofName(nm || ''));
/* 신호가 확정된 때: 봉이 마감될 때. 추세 돌파는 새 날 시가에 들어가서 그 봉이 열릴 때 */
const atOf = (fam, tf, t0) => t0 + (fam === 'trend' ? 0 : SEC[tf] || 0);
/* x = 신호 { fam (여럿이면 배열), d, at }, L = 같은 코인의 거래들 { fam, d, at, end? 끝난 때 }. same = 그때 살아 있던 다른 규칙, opp = 반대 방향 (같은 규칙의 반대 신호도). 규칙마다 가장 새것 하나 */
const count = (x, L) => { const F = Array.isArray(x.fam) ? x.fam : [x.fam], same = new Map(), opp = new Map();
  L.forEach(y => { if(y === x || (F.includes(y.fam) && y.d === x.d) || !(y.at <= x.at) || x.at - y.at >= WIN || (y.end != null && y.end <= x.at)) return; const M = y.d === x.d ? same : opp, o = M.get(y.fam); if(!o || y.at > o.at) M.set(y.fam, y) });
  return { same: [...same.values()], opp: [...opp.values()], pick: same.size >= NEED && !opp.size } };

/* 거래 목록에서 "오늘 볼 신호"만: 확정된 순서로 보고, 같은 코인 · 같은 방향은 사흘에 한 번만 (알림도 이렇게 울려요). T = [{ s 코인, fam, d, at, end }] */
const GAP = 3 * DAY;
const picks = T => { const by = new Map(), last = new Map(); T.forEach(x => { const L = by.get(x.s); L ? L.push(x) : by.set(x.s, [x]) });
  return T.slice().sort((a, b) => a.at - b.at || (a.s < b.s ? -1 : a.s > b.s ? 1 : 0)).filter(x => { const k = x.s + '|' + x.d; if(x.at - (last.has(k) ? last.get(k) : -1e12) < GAP || !count(x, by.get(x.s)).pick) return false; last.set(k, x.at); return true }) };

/* ── 장부 ── 스캐너가 코인을 계산할 때마다 "규칙대로라면 지금 들고 있는 거래"를 적어 둬요. 코인 → 스캐너 → { t 적은 때(초), L 거래들 }. 저장은 "지금" 탭이 신호와 같이 해요 (js/nowsig.js) */
const B = new Map(), SEEN = new Map(), touch = src => SEEN.set(src, Date.now() / 1000);   /* SEEN = 스캐너마다 이 페이지에서 마지막으로 확인한 때 */
/* 근거로 치는 열한 스캐너를 모두 최근에 확인했는지. 아니면 "혼자 나온 신호"라고 말하지 않아요 (아직 모르는 것일 수 있어서) */
const ready = () => Object.keys(NM).every(k => { const t = SEEN.get(k); return t && Date.now() / 1000 - t < (k === 'tb' ? 30 : 9) * 3600 });
const openOf = R => Array.isArray(R) ? R : R && R._own ? R._own().filter(q => q.open) : R && R._open ? R._open() : [];
const put = (src, s, tf0, R) => { if(OUT.has(src)) return; touch(src); const now = Date.now() / 1000; let L; try{ L = openOf(R) }catch(e){ return }
  L = L.filter(q => q && q.t0 > 0 && q.e > 0 && (src !== 'sc_osb' || q.nm === 'A')).map(q => { const fam = famOf(src, q.k, q.nm), tf = q.tf || tf0; return { src, tf, fam, d: q.d > 0 ? 1 : -1, t: q.t0, id: q.id || q.t0, at: atOf(fam, tf, q.t0), e: q.e, rk: q.rk, sl: q.sl, tp: q.tp > 0 ? q.tp : null, k: q.k || '', nm: q.nm || '' } }).filter(q => now - q.at < KEEP);
  let M = B.get(s); if(!M) B.set(s, M = new Map()); M.set(src, { t: now, L }) };
/* 이 코인에서 아직 살아 있는 거래. 한참 확인하지 않은 스캐너의 것과, 지금 가격(px)이 손절을 지난 것은 빼요 */
const fresh = (r, tf) => Date.now() / 1000 - r.t < Math.max(9 * 3600, (SEC[tf] || 0) * 1.25);
const trades = (s, px) => { const M = B.get(s), o = []; if(M) M.forEach(r => { if(r.L.length && fresh(r, r.L[0].tf)) r.L.forEach(q => { if(!(px > 0 && q.sl > 0 && (px - q.sl) * q.d <= 0)) o.push(q) }) }); return o };
const NM = { tb:'돌파', ews:'엘리엇', sc_u4:'통합', sc_alz:'알짜', sc_vws:'VWT', sc_bs4:'스윕4H', sc_bsl:'스윕롱', sc_bws:'스윙', fs:'페이드', sc_bss:'스윕숏', sc_osb:'투매 반등' };
/* 거래 하나를 부르는 이름: 통합은 규칙 이름까지, 엘리엇은 타점 번호까지, 알짜는 타점 이름까지 */
const name = q => (NM[q.src] || q.src) + (q.src === 'sc_u4' && q.nm ? ' ' + q.nm.replace(/ ?[롱숏]$/, '') : (q.src === 'ews' || q.src === 'sc_alz') && q.nm ? ' ' + q.nm : '');
const ago = t => { const h = (Date.now() / 1000 - t) / 3600; return h < 1 ? '방금' : h < 48 ? `${Math.round(h)}시간 전` : `${Math.round(h / 24)}일 전` };
/* 신호 하나의 근거. g = 신호 { src, tf, d, t 신호 봉, k 규칙 기호, nm 규칙 이름 }. 규칙은 스캐너로 알고, 통합은 장부의 같은 거래에서 찾아요. { n 근거 수(이 신호까지), pick 오늘 볼 신호인지, same, opp } */
const pxOf = s => { const T = LC.app && LC.app.tickers && LC.app.tickers.futures, t = T && T[s]; return t && +t.c > 0 ? +t.c : 0 };
const of = (s, g) => { const L = trades(s, pxOf(s)), me = L.find(q => q.src === g.src && q.d === g.d && (q.t === g.t || q.id === g.t)), fam = me ? me.fam : famOf(g.src, g.k, g.nm), by = (a, b) => b.at - a.at, r = count({ fam, d: g.d, at: me ? me.at : atOf(fam, g.tf, g.t) }, L.filter(q => q !== me)); return { n: r.same.length + 1, pick: r.pick, same: r.same.sort(by), opp: r.opp.sort(by) } };
/* 알림에 붙일 한 줄 (모르거나, 근거로 치지 않는 스캐너면 빈 글) */
const line = (s, g) => { if(OUT.has(g.src)) return ''; const r = of(s, g), l = q => `${name(q)}(${ago(q.at)})`; return [r.same.length ? `${r.pick ? '⭐ ' : ''}근거 ${r.n}: ${r.same.map(l).join(' · ')}도 같은 방향` : '', r.opp.length ? `⚠ 반대 신호: ${r.opp.map(l).join(' · ')}` : ''].filter(Boolean).join(' / ') || (ready() ? '근거 1: 다른 규칙은 아직 신호가 없어요' : '') };
/* 여러 신호를 한 알림에 묶을 때 줄 끝에 붙일 짧은 표시 */
const tag = (s, g) => { if(OUT.has(g.src)) return ''; const r = of(s, g); return r.opp.length ? ' · 반대 신호 있음' : r.same.length ? ` · ${r.pick ? '⭐' : ''}근거 ${r.n}` : '' };
const dump = () => [...B].flatMap(([s, M]) => [...M].filter(([, r]) => r.L.length).map(([src, r]) => [s, src, Math.round(r.t), r.L])), load = A => (Array.isArray(A) ? A : []).forEach(([s, src, t, L]) => { let M = B.get(s); if(!M) B.set(s, M = new Map()); if(!M.has(src) && NM[src] && Array.isArray(L)) M.set(src, { t, L }) });
LC.evid = { WIN, NEED, GAP, OUT, SEC, famOf, tfOf, atOf, count, picks, openOf, put, touch, ready, trades, of, line, tag, name, dump, load, B };
})();
