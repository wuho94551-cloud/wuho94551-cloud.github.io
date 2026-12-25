/* 비교용: 업로드된 파인 스크립트 "상대강도 14종목 v1.0"을 사이트 코드(js/ind14.js)를 보지 않고 파인의 순서 그대로 한 봉씩 옮겨 적은 것이에요.
   종목마다 일봉을 처음부터 돌리며 weekOf()의 var 값을 이어 가고(request.security의 결과), 그다음 비트코인 일봉을 한 봉씩 넘기며 이번 주와 지난주 목록을 바꿔요.
   D = { 이름: 일봉 [{ time(초), open, high, low, close }] }, 돌려주는 것 = 마지막 봉에서 표에 보이는 값 */
module.exports = (coins, D, { nSide = 7, sidePct = 25, atrK = 3 } = {}) => {
  const DAY = 86400000, na = null, isNa = x => x == null || Number.isNaN(x), monday = ms => new Date(ms).getUTCDay() === 1;
  const nm = coins.toUpperCase().replace(/ /g, '').replace(/\n/g, '').split(',');

  /* weekOf()를 한 종목의 일봉에 돌려서 봉마다의 Week 값을 남겨요 */
  const week = bars => { const K = bars.slice(-400).map(b => ({ time: b.time * 1000, open: b.open, high: b.high, low: b.low, close: b.close })), out = [];
    const sma = (f, len, i) => { if(i - len + 1 < 0) return na; let s = 0; for(let k = i - len + 1; k <= i; k++) s += f(k); return s / len };
    const tr = i => i === 0 ? K[0].high - K[0].low : Math.max(K[i].high - K[i].low, Math.abs(K[i].high - K[i - 1].close), Math.abs(K[i].low - K[i - 1].close)), close = i => K[i].close;
    let wT = na, wS = na, wA = na, wO = na, wH = na, wL = na, wU = false;
    for(let n = 0; n < K.length; n++){
      const p50 = n > 0 ? sma(close, 49, n - 1) : na, p200 = n > 0 ? sma(close, 199, n - 1) : na;
      if(monday(K[n].time)){
        let top = na, cnt = 0;
        for(let i = 1; i <= 90; i++){
          if(n - i < 0) break;
          const a = K[n - i + 1], b = K[n - i];
          if(a.time - b.time > 7 * DAY || a.open > b.close * 3 || a.open < b.close / 3) break;
          top = isNa(top) ? b.close : Math.max(top, b.close); cnt = cnt + 1 }
        const atr1 = n > 0 ? sma(tr, 14, n - 1) : na, m50 = n > 0 ? sma(close, 50, n - 1) : na, m200 = n > 0 ? sma(close, 200, n - 1) : na;
        wT = K[n].time; wS = cnt >= 60 ? K[n - 1].close / top : na; wA = atr1; wO = K[n].open; wH = K[n].high; wL = K[n].low;
        wU = n > 0 && !isNa(m50) && !isNa(m200) && K[n - 1].close > m50 && K[n - 1].close > m200 }
      else { wH = isNa(wH) ? na : Math.max(wH, K[n].high); wL = isNa(wL) ? na : Math.min(wL, K[n].low) }
      out.push({ time: K[n].time, t: wT, s: wS, a: wA, o: wO, h: wH, l: wL, c: K[n].close, need: isNa(p50) || isNa(p200) ? na : Math.max(p50, p200), up: wU }) }
    return out };

  const W = nm.slice(0, 40).map(b => D[b] ? week(D[b]) : null), iBtc = nm.indexOf('BTC'), chart = W[iBtc], ptr = W.map(() => -1);
  let curL = [], curS = [], oldL = [], oldS = [], curT = na, curOn = false, oldOn = false, nRank = 0, ws = [], wt = na, need = na;
  for(let bar = Math.max(0, chart.length - 60); bar < chart.length; bar++){ const now = chart[bar].time, last = bar === chart.length - 1;
    ws = W.map((w, i) => { if(!w) return na; while(ptr[i] + 1 < w.length && w[ptr[i] + 1].time <= now) ptr[i]++; return ptr[i] >= 0 ? w[ptr[i]] : na });
    const b = ws[iBtc], up = b.up; wt = b.t; need = b.need;
    const turned = !isNa(wt) && (isNa(curT) || wt !== curT);
    if(turned){ oldOn = curOn; oldL = curL.slice(); oldS = curS.slice(); curT = wt }
    if(!isNa(wt) && (turned || last)){ const sv = [], ix = [];
      for(let i = 0; i < 40; i++){ const w = ws[i]; if(w && w.t === wt && !isNa(w.s) && w.a > w.o * 0.003){ sv.push(w.s - i * 0.000000001); ix.push(i) } }
      nRank = sv.length; curOn = up && nRank >= 3 * nSide; curL = []; curS = [];
      if(curOn){ const od = sv.map((_, k) => k).sort((x, y) => sv[x] - sv[y]); for(let k = 0; k < nSide; k++){ curL.push(ix[od[nRank - 1 - k]]); curS.push(ix[od[k]]) } } } }

  const stopOf = (i, dir) => ws[i].o - dir * atrK * ws[i].a, hitOf = (i, dir) => dir > 0 ? ws[i].l <= stopOf(i, dir) : ws[i].h >= stopOf(i, dir), retOf = (i, dir) => dir * ((hitOf(i, dir) ? stopOf(i, dir) : ws[i].c) / ws[i].o - 1) * 100;
  const avg = (a, dir) => a.reduce((s, i) => s + retOf(i, dir), 0) / a.length, one = (a, dir, old) => a.map(i => ({ b: nm[i], d: dir, nw: !old.includes(i), e: ws[i].o, sl: stopOf(i, dir), no: !(stopOf(i, dir) > 0), hit: hitOf(i, dir), r: retOf(i, dir) }));
  return { T: wt / 1000, on: curOn, up: ws[iBtc].up, oldOn, need, nRank, L: curL.map(i => nm[i]), S: curS.map(i => nm[i]), pos: [...one(curL, 1, oldL), ...one(curS, -1, oldS)],
    gone: [...oldL.filter(i => !curL.includes(i)).map(i => [nm[i], 1]), ...oldS.filter(i => !curS.includes(i)).map(i => [nm[i], -1])],
    acct: curOn ? { l: avg(curL, 1) * sidePct / 100, s: avg(curS, -1) * sidePct / 100 } : null };
};
