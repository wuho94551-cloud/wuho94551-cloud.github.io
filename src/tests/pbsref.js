/* 급등 뒤 반등 숏 v1 원본(파인 스크립트)을 위에서부터 한 줄씩 그대로 옮겨 적은 계산. 사이트의 계산(js/ind18.js)이 원본과 같은지 견주는 시험에만 써요.
   사이트 코드를 가져다 쓰지 않고, 원본과 나란히 읽히는 쪽으로 적었어요. C = 1시간봉 { time(초), open, high, low, close, volume }, 마지막 봉은 진행 중인 봉(barstate.isconfirmed = false). D = 상장일부터의 일봉 */
'use strict';
const na = x => x === null || x === undefined || Number.isNaN(x), NA = NaN, hlc3 = b => (b.high + b.low + b.close) / 3;
const median = a => { const s = [...a].sort((x, y) => x - y), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2 };
exports.run = (C, D, p) => {
  /* f_day(): m = ta.median(q, 30)[2], 그리고 [m[1], bar_index[1]]. lookahead_on이라 그날 봉의 값이 그날 첫 봉부터 보여요 */
  const q = D.map(b => b.volume * hlc3(b)), med = q.map((_, i) => i >= 29 ? median(q.slice(i - 29, i + 1)) : NA), m = med.map((_, i) => i >= 2 ? med[i - 2] : NA), dIx = new Map(D.map((b, i) => [b.time, i]));
  const tr = C.map((b, i) => i ? Math.max(b.high - b.low, Math.abs(b.high - C[i - 1].close), Math.abs(b.low - C[i - 1].close)) : b.high - b.low); let rma = NA;
  let act = false, L0 = NA, P = NA, pk = NA, ap = 0, av = 0, below = 0, used = false, vw = NA, sigBar = NA, sigHi = NA, sigAt = NA, sigPump = NA;
  let E = NA, S = NA, T1 = NA, T2 = NA, eBar = NA, open_ = false, half = false, nSig = 0, nWin = 0, nEnd = 0, r0 = NA; const R1 = p.exitM === 2 ? .5 : p.exitM === 3 ? 3 : 1, log = [], line = [];
  for(let bar_index = 0; bar_index < C.length; bar_index++){
    const { time, open, high, low, close, volume } = C[bar_index], confirmed = bar_index < C.length - 1, back = k => C[bar_index - k];
    rma = bar_index === 13 ? tr.slice(0, 14).reduce((a, b) => a + b, 0) / 14 : bar_index > 13 ? (rma * 13 + tr[bar_index]) / 14 : NA; const at = rma;
    const k0 = dIx.get(Math.floor(time / 86400) * 86400), medQ = k0 >= 1 ? m[k0 - 1] : NA, dBar = k0 >= 1 ? k0 - 1 : NA, listed = na(dBar) ? 0 : dBar + 1;
    if(confirmed && bar_index >= 80){
      let q24 = 0, lo72 = Infinity; for(let k = 0; k < 24; k++) q24 += back(k).volume * hlc3(back(k)); for(let k = 0; k < 72; k++) lo72 = Math.min(lo72, back(k).low);
      if(!act && close / lo72 - 1 >= 0.30 && medQ > 0 && q24 >= 5 * medQ){
        act = true; L0 = lo72; used = false; below = 0;
        let so = 71; for(let k = 71; k >= 0; k--) if(back(k).low < back(so).low) so = k;
        let po = so; for(let k = so; k >= 0; k--) if(back(k).high > back(po).high) po = k;
        pk = bar_index - po; P = back(po).high; ap = 0; av = 0;
        if(po > 0) for(let k = po; k >= 1; k--){ ap += hlc3(back(k)) * back(k).volume; av += back(k).volume } }
      if(act){
        if(high > P){ P = high; pk = bar_index; ap = hlc3(C[bar_index]) * volume; av = volume; below = 0 } else { ap += hlc3(C[bar_index]) * volume; av += volume }
        vw = av > 0 ? ap / av : NA;
        const hit = bar_index > pk + 3 && below >= p.belowN && high >= vw && close < vw && close < open;
        if(hit && !used){ let hb = high; for(let k = 0; k <= Math.min(11, bar_index - pk); k++) hb = Math.max(hb, back(k).high); used = true; sigBar = bar_index; sigHi = hb + 0.25 * at; sigAt = at; sigPump = P / L0 - 1 }
        below = close < vw ? below + 1 : 0;
        if(bar_index + 1 - pk > 336 || close < L0 * 0.95) act = false } }
    if(!na(sigBar) && sigBar === bar_index - 1){
      let s = sigHi; const d = s - open; let ok = d > 0; if(ok && d < sigAt) s = open + sigAt;
      ok = ok && (s - open) / open <= 0.5 && sigPump >= p.pump / 100 && listed >= p.age;
      if(ok){ E = open; S = s; r0 = s - open; T1 = E - R1 * r0; T2 = p.exitM === 1 ? E - 2 * r0 : NA; eBar = bar_index; open_ = true; half = false; nSig++; log.push(['진입', time, E, S, T1, T2, sigPump]) } }
    if(confirmed && open_){
      const first = !half;
      if(high >= S){ open_ = false; nEnd++; nWin += half ? 1 : 0; log.push([half ? '본전 정리' : '손절', time]) }
      else if(p.exitM === 1){ if(first && low <= T1){ half = true; S = E; log.push(['절반', time]) } else if(half && low <= T2){ open_ = false; nEnd++; nWin++; log.push(['익절', time]) } }
      else if(low <= T1){ open_ = false; nEnd++; nWin++; log.push(['익절', time]) }
      if(open_ && bar_index - eBar >= 167){ open_ = false; nEnd++; nWin += half || close < E ? 1 : 0; log.push(['7일', time]) } }
    line.push(act && P / L0 - 1 >= p.pump / 100 && confirmed ? vw : NA) }
  const big = act && P / L0 - 1 >= p.pump / 100;
  return { log, line, nSig, nEnd, nWin, pos: open_ ? [E, S, half] : null, act, used, below, big, vw, up: P / L0 - 1 } };
