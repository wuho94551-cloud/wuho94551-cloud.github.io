/* 오토 드로잉: 지금 보이는 구간을 규칙으로 읽어서 선을 대신 그려 줘요.
   추세선 · 지지·저항(돌아선 횟수) · 의미 있는 고점·저점 · 유동성 스윕 · 매물대 · 매수벽·매도벽 · 파동 · 피보나치.
   작은 커서들이 하나씩 그리는 모습을 보여 준 뒤, 요약 카드에서 "그대로 적용"이나 "골라서 적용"을 누르면 진짜 작도가 돼요 (Ctrl+Z 한 번에 되돌림).
   적용하기 전에는 미리보기라서 저장되지 않아요. 모두 이미 지나간 봉으로 정하고, 파동·피보나치는 지나고 보니 보이는 모양이에요. */
(() => {
const { esc } = LC;
const STEP = 170, DUR = 480, LANES = 3;
const css = k => (getComputedStyle(document.documentElement).getPropertyValue(k) || '').trim();
const COL = () => ({ up: css('--up') || '#26a69a', dn: css('--down') || '#ef5350', gray: '#9aa4b5', sweep: '#f2b54a', zone: '#9c7cf4', fib: '#d4a84b', wall: '#4dd0e1' });
const CATS = [['hl', '의미 있는 고점·저점'], ['sr', '지지·저항'], ['trend', '추세선'], ['sweep', '유동성 스윕'], ['zone', '매물대'], ['wall', '매수벽·매도벽'], ['wave', '파동', '지나고 보니 보이는 모양'], ['fib', '피보나치 되돌림', '지나고 보니 보이는 값']];
const catName = k => (CATS.find(c => c[0] === k) || [k, k])[1];
const uid = () => Math.random().toString(36).slice(2, 9);
function atrAt(c, i){ let s = 0, n = 0; for(let k = Math.max(1, i - 13); k <= i; k++){ const b = c[k], p = c[k - 1]; s += Math.max(b.high - b.low, Math.abs(b.high - p.close), Math.abs(b.low - p.close)); n++ } return n ? s / n : 0 }

/* ── 구간 읽기 ── */
function compute(v, walls){
  const c = v.shown || [], n = c.length; if(n < 60) return null;
  const vr = v.chart.timeScale().getVisibleLogicalRange();
  let i0 = vr ? Math.max(0, Math.floor(vr.from)) : Math.max(0, n - 300), i1 = vr ? Math.min(n - 1, Math.ceil(vr.to)) : n - 1;
  if(i1 < n - 1 && i1 < i0 + 30) i1 = n - 1; if(i1 - i0 < 120) i0 = Math.max(0, i1 - 120);
  const N = i1 - i0 + 1, last = c[n - 1].close, prec = v.prec != null ? v.prec : 2, C = COL(), atr = atrAt(c, i1) || last * .002;
  const sec = (LC.TFMS[v.tf] || 6e4) / 1000, tEnd = c[n - 1].time + sec * 5;
  const fmt = p => LC.fmtN(p, prec), pct = p => { const x = (p - last) / last * 100; return `${x >= 0 ? '+' : '−'}${Math.abs(x).toFixed(2)}%` };
  const k = Math.max(3, Math.min(12, Math.round(N / 50))), PH = [], PL = [];
  for(let j = i0 + k; j <= i1 - k; j++){ let ph = true, pl = true;
    for(let q = j - k; q <= j + k; q++){ if(q === j) continue; if(q < j ? c[q].high >= c[j].high : c[q].high > c[j].high) ph = false; if(q < j ? c[q].low <= c[j].low : c[q].low < c[j].low) pl = false }
    if(ph) PH.push(j); if(pl) PL.push(j) }
  const items = [], add = (cat, label, sub, draw) => items.push({ cat, label, sub, draw: { id: uid(), width: 1.2, dash: 0, ...draw } });
  /* 의미 있는 고점·저점 */
  let jH = i0, jL = i0; for(let q = i0; q <= i1; q++){ if(c[q].high > c[jH].high) jH = q; if(c[q].low < c[jL].low) jL = q }
  add('hl', '구간 최고점', fmt(c[jH].high), { type:'hray', pts:[{ t:c[jH].time, p:c[jH].high }], color:C.gray, width:1, dash:2, note:'구간 최고점' });
  add('hl', '구간 최저점', fmt(c[jL].low), { type:'hray', pts:[{ t:c[jL].time, p:c[jL].low }], color:C.gray, width:1, dash:2, note:'구간 최저점' });
  /* 지지·저항: 고점·저점이 비슷한 가격에 두 번 넘게 모인 자리. 지금 가격 위 두 줄은 저항, 아래 두 줄은 지지 */
  /* 한 줄로 묶는 폭: ATR의 0.35배 (보이는 폭의 1%~3% 사이로). 가장 많이 모인 자리부터 하나씩 떼어 내서, 한 줄이 끝없이 길게 이어 붙지 않게 해요 */
  const rng = c[jH].high - c[jL].low || atr, tol = Math.min(Math.max(atr * .35, rng * .01), rng * .03), lv = [];
  let pool = [...PH.map(j => ({ j, p: c[j].high })), ...PL.map(j => ({ j, p: c[j].low }))];
  while(pool.length >= 2){ let best = null;
    pool.forEach(q => { const m = pool.filter(o => Math.abs(o.p - q.p) <= tol); if(!best || m.length > best.length || (m.length === best.length && Math.max(...m.map(o => o.j)) > Math.max(...best.map(o => o.j)))) best = m });
    if(!best || best.length < 2) break; lv.push({ p: best.reduce((s, o) => s + o.p, 0) / best.length, n: best.length, j0: Math.min(...best.map(o => o.j)) }); pool = pool.filter(o => !best.includes(o)) }
  for(let a = lv.length - 1; a >= 0; a--) if(Math.abs(lv[a].p - c[jH].high) <= tol || Math.abs(lv[a].p - c[jL].low) <= tol) lv.splice(a, 1);
  /* 줄끼리 너무 붙으면 화면이 줄무늬가 돼요: 많이 돌아선 줄부터 고르고, 이미 고른 줄과 보이는 폭의 5%보다 가까우면 빼요 */
  const gap = Math.max(tol * 2, rng * .05), keep = [];
  lv.sort((a, b) => b.n - a.n || b.j0 - a.j0).forEach(L => { if(keep.every(K => Math.abs(K.p - L.p) >= gap)) keep.push(L) });
  const above = keep.filter(L => L.p > last).sort((a, b) => a.p - b.p).slice(0, 2), below = keep.filter(L => L.p <= last).sort((a, b) => b.p - a.p).slice(0, 2);
  above.forEach(L => add('sr', `저항 · ${L.n}번 돌아섬`, fmt(L.p), { type:'hray', pts:[{ t:c[L.j0].time, p:L.p }], color:C.dn, note:`저항 · ${L.n}번 돌아섬` }));
  below.forEach(L => add('sr', `지지 · ${L.n}번 돌아섬`, fmt(L.p), { type:'hray', pts:[{ t:c[L.j0].time, p:L.p }], color:C.up, note:`지지 · ${L.n}번 돌아섬` }));
  /* 큰 흐름: 보이는 폭의 5%나 ATR 2.5배보다 크게 꺾인 자리만 이은 지그재그 (작은 흔들림은 무시). 마지막 점은 아직 진행 중일 수 있어요 */
  const dev = Math.max(atr * 2.5, rng * .05), ZZ = []; { let dir = 0, hj = i0, lj = i0;
    for(let q = i0 + 1; q <= i1; q++){ const b = c[q];
      if(dir === 0){ if(b.high > c[hj].high) hj = q; if(b.low < c[lj].low) lj = q;
        if(c[hj].high - c[lj].low >= dev){ if(hj > lj){ ZZ.push({ j: lj, p: c[lj].low, h: 0 }); dir = 1 } else { ZZ.push({ j: hj, p: c[hj].high, h: 1 }); dir = -1 } } }
      else if(dir === 1){ if(b.high >= c[hj].high) hj = q; else if(c[hj].high - b.low >= dev){ ZZ.push({ j: hj, p: c[hj].high, h: 1 }); dir = -1; lj = q } }
      else { if(b.low <= c[lj].low) lj = q; else if(b.high - c[lj].low >= dev){ ZZ.push({ j: lj, p: c[lj].low, h: 0 }); dir = 1; hj = q } } }
    if(dir === 1) ZZ.push({ j: hj, p: c[hj].high, h: 1, open: 1 }); else if(dir === -1) ZZ.push({ j: lj, p: c[lj].low, h: 0, open: 1 }) }
  /* 추세선: 큰 흐름의 저점 두 개를 이은 오르는 선(고점이면 내리는 선). 그 뒤로 종가가 선을 크게 깬 적이 없는 것 중 많이 닿은 것, 같으면 최근 것 */
  const tline = low => { let best = null; const A = ZZ.filter(q => q.h === (low ? 0 : 1) && !q.open).slice(-5), T = low ? PL : PH;
    for(let a = 0; a < A.length; a++) for(let b = a + 1; b < A.length; b++){
      const ja = A[a].j, jb = A[b].j, pa = A[a].p, pb = A[b].p; if(low ? pb <= pa : pb >= pa) continue;
      if(jb - ja < k * 2 || Math.abs(pb - pa) < atr * .5) continue;   /* 너무 붙었거나 거의 평평하면 추세선이 아니라 가로줄이에요 */
      const sl = (pb - pa) / (jb - ja); let ok = true;
      for(let q = ja; q <= i1; q++){ const lp = pa + sl * (q - ja); if(low ? c[q].close < lp - atr * .25 : c[q].close > lp + atr * .25){ ok = false; break } }
      if(!ok) continue; const js = new Set([ja, jb]); T.forEach(j => { if(j <= ja) return; const lp = pa + sl * (j - ja), pj = low ? c[j].low : c[j].high; if(Math.abs(pj - lp) <= atr * .35) js.add(j) });
      const touch = js.size; if(!best || touch > best.touch || (touch === best.touch && jb > best.jb)) best = { ja, jb, pa, pb, touch } }
    return best };
  [true, false].forEach(low => { const T = tline(low); if(!T) return;
    add('trend', `${low ? '오르는' : '내리는'} 추세선 · ${T.touch}번 닿음`, `${fmt(T.pa)} → ${fmt(T.pb)}`, { type:'ray', pts:[{ t:c[T.ja].time, p:T.pa }, { t:c[T.jb].time, p:T.pb }], color: low ? C.up : C.dn, width:1.4, note:`추세선 · ${T.touch}번 닿음` }) });
  /* 직전 큰 고점·저점: 큰 흐름에서 아직 안 깨진 가장 최근 고점(저점). 이미 그린 줄과 겹치면 빼요 */
  const near = p => items.some(x => x.draw.type === 'hray' && Math.abs(x.draw.pts[0].p - p) <= tol);
  [[1, '직전 큰 고점'], [0, '직전 큰 저점']].forEach(([h, nm]) => { const L = ZZ.filter(q => q.h === h && !q.open && q.j !== jH && q.j !== jL);
    for(let a = L.length - 1; a >= 0; a--){ const { j, p } = L[a]; let broke = false; for(let q = j + 1; q < n; q++) if(h ? c[q].high > p : c[q].low < p){ broke = true; break }
      if(!broke){ if(!near(p)) add('hl', nm, fmt(p), { type:'hray', pts:[{ t:c[j].time, p }], color:C.gray, width:1, dash:1, note:nm }); break } } });
  /* 유동성 스윕: 보이는 구간의 마지막 두 개 (꾹 눌러 보기와 같은 규칙) */
  const E = LC.peek ? LC.peek.events(c, v) : [];
  E.filter(e => e.kind === 'sweep' && e.i >= i0 && e.i <= i1).slice(-2).forEach(e => { const b = c[e.i], lowSw = e.d > 0, top = lowSw ? Math.min(b.open, b.close) : b.high, bot = lowSw ? b.low : Math.max(b.open, b.close);
    const h = Math.max(top - bot, atr * .15), t1 = c[Math.max(0, e.i - 3)].time, t2 = e.i + 3 < n ? c[e.i + 3].time : c[n - 1].time + sec * 3;
    add('sweep', `${lowSw ? '저점' : '고점'} 스윕`, fmt(e.price), { type:'rect', pts:[{ t:t1, p: lowSw ? bot + h : top }, { t:t2, p: lowSw ? bot : top - h }], color:C.sweep, width:1, fill:.18, note:`${lowSw ? '저점' : '고점'} 스윕` }) });
  /* 매물대: 보이는 구간의 거래량을 가격 칸 36개에 나눠 담고, 많이 몰린 칸 둘레를 상자로. 고점이 모이면 천장, 저점이 모이면 바닥 */
  { const lo = c[jL].low, hi = c[jH].high, B = 36, h = (hi - lo) / B; if(h > 0){ const vol = new Array(B).fill(0);
      for(let q = i0; q <= i1; q++){ const b = c[q], a0 = Math.max(0, Math.floor((b.low - lo) / h)), a1 = Math.min(B - 1, Math.floor((b.high - lo) / h)), per = (b.volume || 0) / (a1 - a0 + 1); for(let z = a0; z <= a1; z++) vol[z] += per }
      const med = [...vol].sort((x, y) => x - y)[Math.floor(B / 2)] || 0, peaks = []; for(let z = 0; z < B; z++) if((z === 0 || vol[z] >= vol[z - 1]) && (z === B - 1 || vol[z] >= vol[z + 1])) peaks.push(z);
      peaks.sort((a, b) => vol[b] - vol[a]); const used = new Set(), zones = [];
      for(const z of peaks){ if(zones.length >= 2) break; if(used.has(z) || vol[z] < med * 1.3) continue; let a = z, b = z;
        while(a > 0 && vol[a - 1] >= vol[z] * .7 && !used.has(a - 1)) a--; while(b < B - 1 && vol[b + 1] >= vol[z] * .7 && !used.has(b + 1)) b++;
        for(let q = a - 1; q <= b + 1; q++) used.add(q); if(b - a + 1 <= B * .2) zones.push({ lo: lo + a * h, hi: lo + (b + 1) * h }) }
      zones.sort((a, b) => b.hi - a.hi).forEach(Z => { const tops = PH.filter(j => c[j].high >= Z.lo && c[j].high <= Z.hi).length, bots = PL.filter(j => c[j].low >= Z.lo && c[j].low <= Z.hi).length;
        const nm = tops >= 2 && tops > bots ? '천장을 다진 자리' : bots >= 2 && bots >= tops ? '바닥을 다진 자리' : '거래가 몰린 자리';
        let jz = i0; for(let q = i0; q <= i1; q++) if(c[q].low <= Z.hi && c[q].high >= Z.lo){ jz = q; break }
        add('zone', nm, `${fmt(Z.lo)}–${fmt(Z.hi)}`, { type:'rect', pts:[{ t:c[jz].time, p:Z.hi }, { t:tEnd, p:Z.lo }], color:C.zone, width:1, fill:.1, note:nm }) }) } }
  /* 매수벽·매도벽: 지금 호가에서 가장 두꺼운 매수벽(아래)·매도벽(위) 하나씩 */
  { const bid = (walls || []).filter(w => w.side === 'bid' && w.p < last).sort((a, b) => b.usd - a.usd)[0], ask = (walls || []).filter(w => w.side === 'ask' && w.p > last).sort((a, b) => b.usd - a.usd)[0], t0 = c[Math.max(i0, n - 30)].time;
    [[bid, '매수벽', C.up], [ask, '매도벽', C.dn]].forEach(([w, nm, col]) => { if(!w) return; const tag = `${nm} $${LC.fmtBig(w.usd)}`; add('wall', tag, fmt(w.p), { type:'hray', pts:[{ t:t0, p:w.p }], color:col, width:2, dash:3, note:tag }) }) }
  /* 파동: 고점·저점을 번갈아 이은 뒤, 마지막 6점이 1~5파 규칙(2파가 시작점 아래로 안 감 · 4파가 1파 꼭대기와 안 겹침 · 3파가 가장 짧지 않음)에 맞으면 번호를 붙여요 */
  const zz = ZZ;
  const ok5 = W => { const [p0, p1, p2, p3, p4, p5] = W.map(q => q.p), up = !W[0].h;
    if(up ? !(p1 > p0 && p2 > p0 && p3 > p1 && p4 > p1 && p5 > p3) : !(p1 < p0 && p2 < p0 && p3 < p1 && p4 < p1 && p5 < p3)) return false;
    const l1 = Math.abs(p1 - p0), l3 = Math.abs(p3 - p2), l5 = Math.abs(p5 - p4); return !(l3 < l1 && l3 < l5) };
  let WV = null; for(let e = zz.length; e >= 6 && e >= zz.length - 2; e--){ const w = zz.slice(e - 6, e); if(ok5(w)){ WV = w; break } }
  if(WV){ const up = !WV[0].h; WV.slice(1).forEach((q, k2) => { const top = q.h === 1; add('wave', `${k2 + 1}파`, fmt(q.p), { type:'text', pts:[{ t:c[q.j].time, p: q.p + (top ? Math.max(atr * .35, rng * .012) : -Math.max(atr * .9, rng * .035)) }], text:String(k2 + 1), color: up ? C.up : C.dn, size:13 }) }) }
  /* 피보나치 되돌림: 보이는 구간의 가장 큰 흐름(최저점↔최고점) 중 나중에 온 쪽을 끝으로 */
  if(jH !== jL){ const upLeg = jH > jL, A0 = upLeg ? { t:c[jL].time, p:c[jL].low } : { t:c[jH].time, p:c[jH].high }, A1 = upLeg ? { t:c[jH].time, p:c[jH].high } : { t:c[jL].time, p:c[jL].low };
    add('fib', `${upLeg ? '오른' : '내린'} 흐름 되돌림`, `${fmt(A0.p)} → ${fmt(A1.p)}`, { type:'fib', pts:[A0, A1], color:C.fib, width:1 }) }
  /* 요약 */
  /* 구조는 큰 흐름의 마지막 고점 둘·저점 둘로 봐요 (모자라면 작은 고점·저점으로) */
  const ch = (last - c[i0].open) / c[i0].open * 100, zh = ZZ.filter(q => q.h === 1).slice(-2), zl = ZZ.filter(q => q.h === 0).slice(-2);
  const H2 = zh.length === 2 && zl.length === 2 ? zh.map(q => q.p) : PH.slice(-2).map(j => c[j].high), L2 = zh.length === 2 && zl.length === 2 ? zl.map(q => q.p) : PL.slice(-2).map(j => c[j].low);
  let struct = '고점·저점이 아직 뚜렷하지 않아요';
  if(H2.length === 2 && L2.length === 2){ const hh = H2[1] > H2[0], hl = L2[1] > L2[0]; struct = hh && hl ? '고점과 저점을 같이 높이는 중이에요' : !hh && !hl ? '고점과 저점을 같이 낮추는 중이에요' : hh && !hl ? '위아래로 폭이 넓어지는 중이에요' : '폭이 좁아지며 모이는 중이에요' }
  const hz = items.filter(x => x.draw.type === 'hray').map(x => ({ p: x.draw.pts[0].p, nm: x.label.split(' · ')[0] })), R1 = hz.filter(x => x.p > last).sort((a, b) => a.p - b.p)[0], S1 = hz.filter(x => x.p < last).sort((a, b) => b.p - a.p)[0], rec = E.filter(e => e.i >= n - 6), has = (kd, d) => rec.some(e => e.kind === kd && (d == null || e.d === d)), vb = rec.filter(e => e.kind === 'vol').pop();
  const recent = has('sweep', 1) ? ' 방금 저점을 쓸고 다시 올라왔어요.' : has('sweep', -1) ? ' 방금 고점을 쓸고 다시 내려왔어요.' : has('brk', 1) ? ' 방금 20봉 고점을 넘었어요.' : has('brk', -1) ? ' 방금 20봉 저점을 깼어요.' : vb ? ` 방금 ${vb.text.replace('거래량 ', '거래량이 평소의 ')}로 늘었어요.` : '';
  const sum = `보이는 ${N}봉 동안 ${ch >= 0 ? '+' : '−'}${Math.abs(ch).toFixed(1)}%, ${struct}. ${R1 ? `바로 위는 ${R1.nm} ${fmt(R1.p)}(${pct(R1.p)})` : '위로는 그은 가로줄이 없어요'}, ${S1 ? `바로 아래는 ${S1.nm} ${fmt(S1.p)}(${pct(S1.p)})예요` : '아래로는 그은 가로줄이 없어요'}.${recent}`;
  const order = CATS.map(x => x[0]); items.sort((a, b) => order.indexOf(a.cat) - order.indexOf(b.cat));
  return { items, sum, N };
}

/* 미리보기: 왼쪽에서 오른쪽으로 닦아 내듯 드러나요. 커서는 닦는 끝을 따라 선 위를 움직여요 */
const ease = p => 1 - (1 - p) * (1 - p);
function wipe(dr, p, d, A){ const P = dr.pts.map(q => ({ x: d.tToX(q.t), y: d.pToY(q.p) })); if(P.some(q => q.x == null || q.y == null)) return null;
  const x0 = Math.max(0, Math.min(...P.map(q => q.x))), X = x0 + (A.w - x0) * ease(p), [a, b] = P; let y = a.y;
  if(b && (dr.type === 'ray' || dr.type === 'trend')){ const k = (b.y - a.y) / ((b.x - a.x) || 1e-9); y = a.y + k * (X - a.x) }
  else if(b && dr.type === 'rect') y = Math.min(a.y, b.y);
  else if(b && dr.type === 'fib') y = a.y + (b.y - a.y) * Math.min(1, Math.max(0, (X - a.x) / ((b.x - a.x) || 1e-9)));
  return { X, y } }
function cursor(ctx, x, y, col, label){ ctx.save(); ctx.translate(x, y); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 15); ctx.lineTo(4, 11.5); ctx.lineTo(7, 18); ctx.lineTo(9.5, 17); ctx.lineTo(6.5, 10.5); ctx.lineTo(11.5, 10.5); ctx.closePath();
  ctx.fillStyle = col; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.font = `600 11px ${LC.FONT}`; const w = ctx.measureText(label).width + 12; ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(12, 16, w, 18, 5) : ctx.rect(12, 16, w, 18); ctx.fill();
  ctx.fillStyle = '#0b0c0f'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillText(label, 18, 25.5); ctx.restore() }

const AD = LC.autoDraw = {
  st: null, compute,
  async run(v){
    v = v || (LC.app && LC.app.v); if(!v || !v.shown || v.shown.length < 60 || !v.loadedSym && !v.replay){ LC.toast('봉을 더 불러오면 그릴 수 있어요', '', 3000); return }
    this.close(); let walls = [];
    try{ const W = LC.walls, coin = !LC.assets || !LC.assets.group || LC.assets.group(v.sym, v.market) === 'coin'; if(W && v.market !== 'hl' && coin){ if(W.key === v.sym + '|' + v.market && W.active && W.active.some(a => a.ok)) walls = W.active.filter(a => a.ok);
        else { const bk = await Promise.race([W.books(v.sym, v.market), new Promise(r => setTimeout(() => r(null), 3500))]); const r = bk && W.find(bk); walls = r ? r.list : [] } } }catch(e){}
    let R = null; try{ R = compute(v, walls) }catch(e){ console.error(e) }
    if(!R || !R.items.length){ LC.toast('지금 보이는 구간에서는 그릴 만한 줄을 못 찾았어요. 화면을 조금 넓혀 보세요.', '', 4000); return }
    this.st = { v, sym: v.sym, tf: v.tf, ...R, t0: performance.now(), done: false, sel: new Set(R.items.map((_, i) => i)), hover: null };
    this.sync(); this.prog(); const loop = () => { const S = this.st; if(!S || S.done) return; const el = performance.now() - S.t0;
      if(el >= (S.items.length - 1) * STEP + DUR) this.finish(); else { this.prog(); requestAnimationFrame(loop) } }; requestAnimationFrame(loop) },
  prog(){ const S = this.st; if(!S) return; LC.drawPoke && LC.drawPoke(); let el = document.getElementById('adProg'); const host = S.v.box;
    if(!el){ el = document.createElement('div'); el.id = 'adProg'; el.className = 'ad-prog'; el.innerHTML = '<b>오토 드로잉</b><span class="num"></span><button class="btn sm" data-a="skip">건너뛰기</button>'; host.appendChild(el); el.querySelector('[data-a="skip"]').onclick = () => this.finish() }
    const k = Math.min(S.items.length, Math.floor((performance.now() - S.t0) / STEP) + 1); el.querySelector('span').textContent = `${k}/${S.items.length}` },
  finish(){ const S = this.st; if(!S || S.done) return; S.done = true; LC.drawPoke && LC.drawPoke(); const p = document.getElementById('adProg'); p && p.remove(); this.card() },
  close(){ this.st = null; LC.drawPoke && LC.drawPoke(); ['adProg', 'adCard'].forEach(id => { const el = document.getElementById(id); el && el.remove() }); this.sync() },
  sync(){ document.querySelectorAll('#tools [data-act="autoDraw"]').forEach(b => b.classList.toggle('on', !!this.st)) },
  card(){ const S = this.st; if(!S) return; const nc = document.getElementById('ncCard'); nc && nc.remove();
    const el = document.createElement('div'); el.id = 'adCard'; el.className = 'ad-card'; const v = S.v, tfn = (LC.TF.find(x => x[0] === v.tf) || [, v.tf])[1];
    el.innerHTML = `<div class="ad-h"><b>오토 드로잉</b><span>${esc(v.sym.replace(/USDT$/, ''))} · ${esc(tfn)}</span><button class="ad-x" title="닫기" aria-label="닫기">×</button></div>
      <p class="ad-sum">${esc(S.sum)}</p><p class="ad-note">규칙으로 그린 선이에요. 파동·피보나치는 지나고 보니 보이는 모양이라 매매 신호가 아니에요.</p>
      <div class="ad-list" hidden></div><div class="ad-f"></div>`;
    (document.querySelector('.main') || document.body).appendChild(el); el.querySelector('.ad-x').onclick = () => this.close(); this.foot(false) },
  foot(pick){ const S = this.st, el = document.getElementById('adCard'); if(!S || !el) return; const L = el.querySelector('.ad-list'), F = el.querySelector('.ad-f'); L.hidden = !pick;
    if(!pick){ F.innerHTML = `<button class="btn pri" data-a="all">그대로 적용 (${S.items.length}개)</button><button class="btn" data-a="pick">골라서 적용</button>`;
      F.querySelector('[data-a="all"]').onclick = () => this.apply(S.items.map((_, i) => i)); F.querySelector('[data-a="pick"]').onclick = () => this.foot(true); return }
    L.innerHTML = CATS.filter(([k]) => S.items.some(x => x.cat === k)).map(([k, nm, hint]) => { const ks = S.items.map((x, i) => [x, i]).filter(([x]) => x.cat === k);
      return `<div class="ad-cat"><label><input type="checkbox" data-cat="${k}" ${ks.every(([, i]) => S.sel.has(i)) ? 'checked' : ''}><b>${esc(nm)}</b><span class="dim">${ks.length}</span></label>${hint ? `<small>${esc(hint)}</small>` : ''}</div>`
        + ks.map(([x, i]) => `<label class="ad-it" data-k="${i}"><input type="checkbox" data-k="${i}" ${S.sel.has(i) ? 'checked' : ''}><span>${esc(x.label)}</span><em class="num">${esc(x.sub || '')}</em></label>`).join('') }).join('');
    const sync = () => { L.querySelectorAll('[data-cat]').forEach(cb => { const ks = S.items.map((x, i) => [x, i]).filter(([x]) => x.cat === cb.dataset.cat); cb.checked = ks.every(([, i]) => S.sel.has(i)); cb.indeterminate = !cb.checked && ks.some(([, i]) => S.sel.has(i)) });
      L.querySelectorAll('input[data-k]').forEach(cb => cb.checked = S.sel.has(+cb.dataset.k)); F.querySelector('[data-a="ok"]').textContent = `선택한 ${S.sel.size}개 적용`; F.querySelector('[data-a="ok"]').disabled = !S.sel.size };
    L.onchange = e => { const t = e.target; if(t.dataset.cat){ S.items.forEach((x, i) => { if(x.cat === t.dataset.cat){ t.checked ? S.sel.add(i) : S.sel.delete(i) } }) } else if(t.dataset.k != null){ t.checked ? S.sel.add(+t.dataset.k) : S.sel.delete(+t.dataset.k) } sync() };
    L.onmouseover = e => { const r = e.target.closest('[data-k]'); S.hover = r ? +r.dataset.k : null }; L.onmouseleave = () => { S.hover = null };
    F.innerHTML = '<button class="btn pri" data-a="ok"></button><button class="btn" data-a="no">취소</button>';
    F.querySelector('[data-a="ok"]').onclick = () => this.apply([...S.sel].sort((a, b) => a - b)); F.querySelector('[data-a="no"]').onclick = () => this.close(); sync() },
  apply(ks){ const S = this.st; if(!S || !ks.length) return; const d = S.v.drawings; if(!d) return;
    const list = ks.map(i => { const x = JSON.parse(JSON.stringify(S.items[i].draw)); x.id = uid(); x.auto = 1; return x });
    d.insert(list); this.close(); LC.toast(`작도 ${list.length}개를 넣었어요. 마음에 안 들면 Ctrl+Z 한 번에 되돌려요.`, '', 4500) },
  /* 그리기 층에서 매 프레임 불러요 */
  draw(ctx, d, A){ const S = this.st; if(!S || S.v !== d.v) return; if(S.v.sym !== S.sym || S.v.tf !== S.tf || !S.v.box.isConnected){ this.close(); return } const el = performance.now() - S.t0, C = COL(), pickMode = !!document.querySelector('#adCard .ad-list:not([hidden])');
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, A.w, A.h); ctx.clip();
    S.items.forEach((x, i) => { const p = S.done ? 1 : Math.max(0, Math.min(1, (el - i * STEP) / DUR)); if(p <= 0) return; if(pickMode && !S.sel.has(i) && S.hover !== i) return;
      ctx.save(); if(p < 1){ const w = wipe(x.draw, p, d, A); if(!w){ ctx.restore(); return } ctx.beginPath(); ctx.rect(0, 0, w.X, A.h); ctx.clip() }
      ctx.globalAlpha = S.hover != null && S.hover !== i ? .3 : .95; try{ d.drawItem(ctx, x.draw, A) }catch(e){} ctx.restore() });
    ctx.restore();
    if(!S.done){ const cur = {}; S.items.forEach((x, i) => { const p = (el - i * STEP) / DUR; if(p <= 0 || p >= 1) return; const lane = i % LANES; if(!cur[lane] || cur[lane].i < i) cur[lane] = { i, p } });
      Object.values(cur).forEach(({ i, p }) => { const x = S.items[i], w = wipe(x.draw, p, d, A); if(!w) return; cursor(ctx, Math.max(0, Math.min(A.w - 20, w.X)), Math.max(0, Math.min(A.h - 30, w.y)), x.draw.color || C.gray, catName(x.cat)) }) } }
};
LC.overlaysTop = LC.overlaysTop || []; LC.overlaysTop.push({ draw: (ctx, d, A) => AD.draw(ctx, d, A) });
/* 종목·분봉을 바꾸면 미리보기는 닫아요 (draw에서 확인). Esc로도 닫아요 */
document.addEventListener('keydown', e => { if(e.key === 'Escape' && AD.st && !document.querySelector('.modal-bg,.pal-bg')) AD.close() });
})();
