/* 비교용: 업로드된 파인 스크립트 "통합 VWT 타점 v1 (1시간봉 차트용)"의 계산을 사이트 코드(js/ind16.js)를 보지 않고 위에서부터 한 줄씩 옮겨 적은 것이에요.
   사이트의 계산이 원본과 같은지 견주는 시험에만 써요. 봉의 time은 초, 파인의 na는 NaN으로 적어요 (NaN과 견주면 늘 거짓이라 원본과 같아요) */
(root => {
  const na = x => x == null || Number.isNaN(x), sum = a => { let s = 0; for(const x of a) s += x; return s };
  /* ta.atr(len): 첫 봉은 고가 − 저가, len봉이 모이면 그 평균에서 시작하는 RMA */
  const ta_atr = len => { let n = 0, s = 0, r = NaN, pc = NaN; return b => { const tr = na(pc) ? b.high - b.low : Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc)); pc = b.close; n++; if(n <= len){ s += tr; if(n === len) r = s / len } else r = (r * (len - 1) + tr) / len; return r } };
  /* f_vwt4(L, m): 1시간봉 넷이 다 있는 4시간 묶음만 4시간봉으로 쳐서 방향을 판정. 봉마다 한 번씩 불러요 (var 값은 안에 남아요) */
  const f_vwt4 = (L, m) => { const aPV = [], aV = []; let atr4 = NaN, trSum = 0, nTr = 0, pc4 = NaN, st = 0, blk = NaN, bh = NaN, bl = NaN, bv = 0, cnt = 0;
    return ({ time: sec, high, low, close, volume }) => { const time = sec * 1000, b = Math.floor(time / 14400000);
      if(na(blk) || b !== blk){ blk = b; bh = high; bl = low; bv = volume; cnt = 1 } else { bh = Math.max(bh, high); bl = Math.min(bl, low); bv += volume; cnt += 1 }
      if((time + 3600000) % 14400000 === 0 && cnt === 4){ const cl4 = close, tr = na(pc4) ? bh - bl : Math.max(bh - bl, Math.max(Math.abs(bh - pc4), Math.abs(bl - pc4))); nTr += 1;
        if(nTr <= L){ trSum += tr; if(nTr === L) atr4 = trSum / L } else atr4 = (atr4 * (L - 1) + tr) / L;
        aPV.push(cl4 * bv); aV.push(bv); if(aPV.length > L){ aPV.shift(); aV.shift() }
        if(aPV.length === L && !na(atr4)){ const sv = sum(aV); if(sv > 0){ const vw4 = sum(aPV) / sv; if(cl4 > vw4 + m * atr4) st = 1; else if(cl4 < vw4 - m * atr4) st = -1 } }
        pc4 = cl4 }
      return st } };
  /* C = 이 코인 1시간봉, B = BTC 1시간봉. 마지막 봉까지 모두 마감된 것으로 (live면 마지막 봉은 진행 중).
     x = { vLen, vMul, xSel 1 짧게 · 2 크게 · 3 나눠서 · 4 길게, feeP }. 봉마다의 VWT 선(vw 기준선 · up, dn 밴드)과 방향(st1 · c4 · b4), 신호, 끝난 거래, 알림이 나온 봉을 돌려줘요 */
  const scan = (C, B, x, live) => { const { vLen, vMul, xSel, feeP } = x, SL_K = 2, MAXB = 48, MAXB_V = 240, WARM = 600, LIVE_ATR = .0005, out = { trades: [], log: [], vw: [], up: [], dn: [], st1: [], c4: [], b4: [], sig: [], pos: null, next: false };
    /* request.security(btcSym, "60", f_vwt4(vLen, vMul)): 같은 시각의 BTC 1시간봉 값, 그 시각의 봉이 없으면 앞의 값 그대로 */
    const M = new Map(), fb = f_vwt4(vLen, vMul); for(const b of B) M.set(b.time, fb(b));
    const fc = f_vwt4(vLen, vMul), atrLf = ta_atr(vLen), atrVf = ta_atr(14); let b4 = NaN, st1 = 0, st1_1 = NaN;
    let pSig = false, pAtr = NaN, inPos = false, mode = 0, pe = NaN, ps = NaN, prk = NaN, pt1 = NaN, pt2 = NaN, pbar = NaN, pmax = 0, pst = 0, preal = 0, prem = 1;
    for(let bar_index = 0; bar_index < C.length; bar_index++){ const { time, open, high, low, close, volume } = C[bar_index], confirmed = !live || bar_index < C.length - 1;
      const c4 = fc(C[bar_index]); if(M.has(time)) b4 = M.get(time);
      /* ta.vwma(close, vLen) = 종가 × 거래량의 합 ÷ 거래량의 합 */
      let vw = NaN; if(bar_index >= vLen - 1){ let a = 0, v = 0; for(let k = 0; k < vLen; k++){ a += C[bar_index - k].close * C[bar_index - k].volume; v += C[bar_index - k].volume } vw = a / v }
      const atrL = atrLf(C[bar_index]), upB = vw + vMul * atrL, dnB = vw - vMul * atrL; st1_1 = bar_index ? st1 : NaN; if(!na(vw) && !na(atrL)){ if(close > upB) st1 = 1; else if(close < dnB) st1 = -1 }
      const flipDn = st1 === -1 && st1_1 === 1, atrV = atrVf(C[bar_index]), warm = bar_index >= WARM, alive = !na(atrV) && volume > 0 && bar_index > 0 && C[bar_index - 1].volume > 0 && atrV / close >= LIVE_ATR, armed = c4 === -1 && !na(b4) && b4 === 1, sigS = armed && warm && alive && flipDn;
      /* 1) 앞 봉 신호 → 이번 봉 시가에 숏 진입 */
      if(pSig){ pSig = false; inPos = true; mode = xSel; pe = open; prk = SL_K * pAtr; pmax = mode === 4 ? MAXB_V : MAXB; ps = pe + prk; pt1 = pe - prk; pt2 = pe - 2 * prk; pbar = bar_index; pst = 0; preal = 0; prem = 1; out.log.push(['in', bar_index, '']) }
      /* 2) 보유 중: 같은 봉에서는 손절 먼저 → 익절 → 기한 */
      if(inPos && bar_index >= pbar){ let r0 = NaN, xp = NaN, why = '';
        if(high >= ps){ xp = Math.max(ps, open); r0 = preal + prem * (pe - xp) / prk; why = pst === 1 ? 'be' : 'sl' }
        else { const h1 = low <= pt1, h2 = low <= pt2;
          if(mode === 1 && h1){ xp = pt1; r0 = 1; why = 'tp' } else if(mode === 2 && h2){ xp = pt2; r0 = 2; why = 'tp' }
          else if(mode === 3){ if(pst === 0 && h1){ preal = preal + .5; prem = .5; pst = 1; ps = pe; out.log.push(['tp', bar_index, '']) } if(pst === 1 && h2){ xp = pt2; r0 = preal + prem * 2; why = 'tp' } }
          if(na(r0) && confirmed){ if(mode === 4 && st1 === 1){ xp = close; r0 = (pe - close) / prk; why = 'vw' } else if(bar_index - pbar >= pmax){ xp = close; r0 = preal + prem * (pe - close) / prk; why = 'tm' } } }
        if(!na(r0)){ const R = r0 - feeP / 100 * pe / prk; out.trades.push({ i: pbar, j: bar_index, e: pe, rk: prk, xp, R, why, half: pst }); out.log.push(['end', bar_index, why]); inPos = false } }
      /* 3) 새 신호 (봉이 마감된 뒤에만, 들고 있는 것이 없을 때만) */
      if(sigS && !pSig && !inPos && confirmed){ pSig = true; pAtr = atrV }
      out.vw.push(vw); out.up.push(upB); out.dn.push(dnB); out.st1.push(st1); out.c4.push(c4); out.b4.push(b4); out.sig.push(sigS ? 1 : 0) }
    out.pos = inPos ? { i: pbar, e: pe, s: ps, rk: prk, half: pst } : null; out.next = pSig; return out };
  root.vwsref = { scan, f_vwt4, ta_atr };
})(typeof window !== 'undefined' ? window : module.exports);
