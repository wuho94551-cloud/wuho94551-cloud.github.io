/* 비교용: "박스 스윕 실패 스캐너 v6 (4시간봉)" 원본 파인 스크립트를 사이트 코드(js/ind10.js)를 보지 않고 줄 순서대로 따로 옮겨 적은 계산이에요 (v6의 매매 규칙은 v5와 같고, 예약 주문 값 · 돌파 중 · 최근 60일이 더해졌어요).
   사이트 · 서버의 계산이 원본과 같은지 견줄 때만 써요 (tests/run.js). 규칙이 바뀌면 원본을 보고 여기부터 고치세요.
   함수 하나라서 브라우저에도 그대로 넘길 수 있어요: await p.evaluate(BS5) 하면 window.__bs5 에 들어가요 */
module.exports = function BS5(){
  const BOX = 48, DEV = .5, RECL = 3, FAILN = 12, STOPATR = .25, HOLD = 144, SBUF = 3, CAPS = 12, CAPL = 15, FEE = .0011, ADDAT = 1.5, ADDMAX = 2, ADDSL = .5, H4 = 14400, lateH = 12, lateR = .3;
  const na = x => x == null || Number.isNaN(x), nz = (x, d = 0) => na(x) ? d : x;
  const wkend = t => [0, 6].includes(new Date(t * 1000).getUTCDay());

  /* marketF(): 코인마다 봉의 펀딩비(그 봉이 마감되기 전 마지막 정산값)의 18봉 단순 평균, 그 가운데 값.
     F = 코인마다 [[정산 시각(초), 펀딩비 × 1억 (정수)]], T = 봉이 열린 때(초)들. 봉이 이어지는지와 상관없이 4시간씩 거슬러 세요. 답은 % */
  const marketF = (T, F) => T.map(t => { const u = [];
    for(const f of F){ let sum = 0, bad = false;
      for(let k = 0; k < 18 && !bad; k++){ const close = t - k * H4 + H4; let a = 0, b = f.length; while(a < b){ const h = (a + b) >> 1; if(f[h][0] < close) a = h + 1; else b = h } if(!a) bad = true; else sum += f[a - 1][1] }   /* 마감 전 마지막 정산 */
      if(!bad) u.push(sum) }
    u.sort((a, b) => a - b); const m = u.length; return !m ? null : (m % 2 ? u[(m - 1) / 2] : (u[m / 2 - 1] + u[m / 2]) / 2) / 18 / 1e6 });

  /* sim(): 봉마다 돌려주는 값의 목록. noNew[i] = 그 봉에서 새 진입을 쉼 */
  const sim = (c, dir, maxH, rr, buf, skipW, add, noNew) => {
    const out = [], F = {}, log = []; let ema = null, es = 0, emaPrev = null, atr = null, as = 0;
    let phase = 0, aTop, aBot, ext, opp, aBar, rBar, inPos = false, ent, stp, tgt, rk, eBar, eT, cnt = 0, sumR = 0, moved = false, adE = null, adT = null; const sg = dir < 0 ? 1 : -1;
    for(let i = 0; i < c.length; i++){
      const b = c[i], open = b.open, high = b.high, low = b.low, close = b.close, timeClose = b.time + H4;
      emaPrev = ema; if(i < 200){ es += close; ema = i === 199 ? es / 200 : null } else ema = close * (2 / 201) + ema * (1 - 2 / 201);
      const tr = i ? Math.max(high - low, Math.abs(high - c[i - 1].close), Math.abs(low - c[i - 1].close)) : high - low; if(i < 14){ as += tr; atr = i === 13 ? as / 14 : null } else atr = (atr * 13 + tr) / 14;
      let hiN = NaN, loN = NaN; if(i >= BOX){ hiN = -Infinity; loN = Infinity; for(let k = i - BOX; k < i; k++){ hiN = Math.max(hiN, c[k].high); loN = Math.min(loN, c[k].low) } }
      const O = sg * open, H = dir < 0 ? high : -low, L = dir < 0 ? low : -high, C = sg * close, top = dir < 0 ? hiN : -loN, bot = dir < 0 ? loN : -hiN, bh = top - bot, hp = bh / loN * 100;
      let flat = !inPos, adNow = false, x = null;
      if(inPos){
        const hitS = H >= stp, hitT = L <= tgt, was = moved ? 'mv' : 'st';
        if(O >= stp || O <= tgt){ x = O; F[O >= stp ? was + 'Gap' : 'tpGap'] = 1 }
        else if(hitS && hitT){ x = H - O < O - L ? stp : tgt; F.both = 1 }
        else if(hitS){ x = stp; F[was] = 1 } else if(hitT){ x = tgt; F.tp = 1 }
        if(x != null) flat = true; else if(i - eBar >= HOLD){ x = C; F[adE != null ? 'time2' : 'time'] = 1 }
        if(x != null){ const r = (ent - x) / rk + (adE == null ? 0 : (adE - x) / rk); inPos = false; cnt++; sumR += r;
          log.push({ i: eBar, j: i, e: sg * ent, x: sg * x, rk, ad: adE == null ? null : sg * adE, r, lR: r - (Math.abs(ent) + Math.abs(nz(adE))) * FEE / rk, t0: eT, t: timeClose }) }
        else if(add && !moved && ent - C >= ADDAT * rk){ moved = true; stp = ent - ADDSL * rk; F.move = (F.move || 0) + 1; if(ent - C <= ADDMAX * rk){ adE = C; adT = timeClose; adNow = true; F.add = (F.add || 0) + 1 } }
      }
      let sig = false;
      if(flat){
        if(phase === 1){ ext = Math.min(ext, L); opp = Math.max(opp, H); if(ext < aBot - DEV * (aTop - aBot) || i - aBar >= RECL) phase = 0; else if(C > aBot){ phase = 2; rBar = i } }
        else if(phase === 2){ opp = Math.max(opp, H); if(C < ext){ sig = true; phase = 0 } else if(i - rBar > FAILN || C > aTop) phase = 0 }
        if(phase === 0 && !sig && hp >= 1 && hp <= maxH && L < bot && L >= bot - DEV * bh){ phase = 1; aTop = top; aBot = bot; ext = L; opp = H; aBar = i; if(C > bot){ phase = 2; rBar = i } }
      }
      let state = 0;
      if(sig){ const st = opp + STOPATR * atr, rk0 = st - C, regOK = !na(emaPrev) && (dir < 0 ? close < emaPrev * (1 + buf / 100) : close > emaPrev);
        if(rk0 > 0 && regOK){
          if(skipW && wkend(timeClose)){ state = 5; F.wk = 1 }
          else if(noNew && noNew[i]){ state = 7; F.fr = (F.fr || 0) + 1 }
          else { inPos = true; ent = C; stp = st; rk = rk0; tgt = C - rr * rk0; eBar = i; eT = timeClose; moved = false; adE = null; adT = null; state = 4 } } }
      if(state === 0) state = inPos ? (adNow ? 6 : 3) : phase;
      /* 준비 상태면 예약 주문 값(발동가 · 손절 · 목표)을 내보냄 */
      let oE = ent, oS = stp, oT = tgt; if(state === 2){ oE = ext; oS = opp + STOPATR * atr; oT = ext - rr * (oS - ext) }
      /* math.sum(…, 360): 이 봉까지 360봉 안에 끝난 거래의 건수와 수수료를 뺀 R */
      let s60 = 0, n60 = 0; for(let k = log.length - 1; k >= 0 && log[k].j > i - 360; k--){ s60 += log[k].lR; n60++ }
      out.push({ st: state, s60, n60, lv: sg * ext, en: sg * oE, sl: sg * oS, tp: sg * oT, tm: eT, cnt, sumR, ae: adE == null ? null : sg * adE, at: adT, rk, mv: moved, em: ema }) }
    return { out, F, log } };

  /* fitBars() · soonest(): 마지막 48봉에서 새 고점 · 저점이 없다고 칠 때 박스가 기준 안으로 줄어드는 데 걸리는 봉 수 */
  const fitBars = (c, end, cap) => { if(end < BOX - 1) return 0; let mh = c[end].high, ml = c[end].low; for(let i = 0; i < BOX; i++){ mh = Math.max(mh, c[end - i].high); ml = Math.min(ml, c[end - i].low); if((mh - ml) / ml * 100 > cap) return BOX - i } return 0 };

  /* scan(): 두 방향을 한 번에. mf = marketF의 답 (없으면 펀딩비 조건 없음) */
  const scan = (c, mf, add = true) => ({ S: sim(c, -1, CAPS, 4, SBUF, true, add, mf && mf.map(x => nz(x, 1) <= 0)), L: sim(c, 1, CAPL, 2, 0, false, false, null) });

  /* mkRow(): 마감된 봉(end)의 값에 지금 봉 k의 고가 · 저가 · 종가와 지금 시각(초)을 겹쳐서 상태 글과 우선순위 */
  const fmtR = r => Math.abs(r) < .05 ? '0.0R' : (r > 0 ? '+' : '') + r.toFixed(1) + 'R';
  const mkRow = (a, dir, k, now, mf) => { const w = { prio: 0, en: null, mv: false, two: false, dl: null, tm: null }, em = a.em, st = a.st, { en, sl, tp, tm, lv } = a, c = k.close, h = k.high, l = k.low, lim = dir < 0 ? em * (1 + SBUF / 100) : em, r1 = x => Math.round(Math.abs(x) * 10) / 10;
    w.foff = dir < 0 && nz(mf, 1) <= 0; w.allow = !na(em) && (dir < 0 ? c < lim : c > lim) && !w.foff; w.txt = w.allow ? '대기' : '쉬는 중';
    if(st === 3 || st === 4 || st === 6){ const hitS = dir < 0 ? h >= sl : l <= sl, hitT = dir < 0 ? l <= tp : h >= tp, ae = dir < 0 ? a.ae : null, at = dir < 0 ? a.at : null, rk = dir < 0 ? a.rk : en - sl, rA = ae == null ? 0 : (ae - c) / rk, rNow = (dir < 0 ? en - c : c - en) / rk + rA, fresh = now - tm <= lateH * 3600, freshA = ae != null && now - at <= lateH * 3600;
      w.mv = dir < 0 && a.mv; w.two = ae != null; w.en = en; w.sl = sl; w.tp = tp; w.tm = tm; w.r = rNow; w.dl = hitS || hitT ? null : tm + HOLD * H4;
      if(hitS || hitT){ w.txt = hitS && hitT ? '손절·목표 닿음' : hitS ? '손절 닿음' : '목표 닿음'; w.prio = 2 }
      else if(freshA && r1(rA) <= lateR){ w.txt = (st === 6 ? '추가! ' : '추가 가능 ') + fmtR(rNow); w.prio = st === 6 ? 7 : 6; w.en = ae; w.tm = at; w.two = false }
      else if(!w.mv && fresh && r1(rNow) <= lateR){ w.txt = (st === 4 ? '진입! ' : '진입 가능 ') + fmtR(rNow); w.prio = st === 4 ? 7 : 6 }
      else if(fresh && !w.mv){ w.txt = (rNow > 0 ? '이미 감 ' : '밀림 ') + fmtR(rNow); w.prio = 4 }
      else { w.txt = '보유 ' + fmtR(rNow); w.prio = 3 } }
    else if(st === 5 || st === 7){ w.txt = st === 5 ? '주말 건너뜀' : '펀딩비 건너뜀'; w.prio = 1 }
    else if(st === 2 && !w.foff && (dir < 0 ? lv < lim : lv > lim)){ w.brk = dir < 0 ? c < lv : c > lv; w.ord = dir < 0 && !wkend(now) && !w.brk; w.txt = w.brk ? '준비 (돌파 중)' : w.ord ? '준비 (예약 가능)' : '준비'; w.prio = 5; w.en = lv; if(w.ord){ w.sl = sl; w.tp = tp } }
    else if(st === 1 && w.allow) w.txt = '스윕';
    return w };
  const soonest = (close, dir, st, k) => { let t = close + (st === 1 || st === 2 ? 1 : k + 2) * H4; if(dir < 0) for(let i = 0; i < 12; i++) if(wkend(t)) t += H4; return t };

  /* boxSide(): 코인 상황 줄의 한 방향 글. fmtP · fmtT는 화면마다 달라서 밖에서 받아요 */
  const boxSide = (w, dir, pct, hi, lo, soon, fmtP, fmtT) => { const cap = dir < 0 ? CAPS : CAPL, nm = dir < 0 ? '숏' : '롱';
    return w.foff && w.prio < 2 ? '숏: 시장 펀딩비가 0 이하라 쉬는 중' : !w.allow ? '' : w.prio >= 2 ? nm + ': 아래 표에 신호 있음' : pct > cap ? `${nm} 장세, 박스가 ${cap}%보다 넓어 신호는 빨라야 ${fmtT(soon)}` : dir < 0 ? `${nm}: ${fmtP(lo)} 밑을 찍고 올라왔다가 다시 무너지면 신호` : `${nm}: ${fmtP(hi)} 위를 찍고 내려왔다가 다시 넘으면 신호` };

  const api = { marketF, sim, scan, mkRow, fitBars, soonest, boxSide, CAPS, CAPL };
  if(typeof window === 'object'){ window.__bs5 = api; return true }
  return api;
};
