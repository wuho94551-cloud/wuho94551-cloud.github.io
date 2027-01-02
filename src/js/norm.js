/* 평소와 다른 점 · 비슷한 상황 찾기 · 알림 한 줄 띠
   - 평소와 다른 점: 지금 보는 종목의 거래량·움직임·펀딩·미결제약정·롱숏 비율을 최근 30일(자료가 짧은 건 약 20일)과 견줘요.
     30일 가운데 아래 5% 또는 위 5%에 들면 "평소와 다름"으로 세요.
   - 비슷한 상황 찾기: 지금 48시간(1시간봉 48개)과 닮은 과거 순간을 최근 2년에서 찾아, 그 뒤 1일·3일이 어땠는지 보여 줘요.
   지나간 기록을 세어 보여 줄 뿐이고 매매 신호가 아니에요. */
(() => {
const { esc, store, getJSON, fmtPct } = LC, $ = id => document.getElementById(id);
const H = 36e5, pctl = (arr, v) => { if(!arr.length) return null; let n = 0; for(const x of arr) n += x < v ? 1 : x === v ? 0.5 : 0; return n / arr.length * 100 };   /* 같은 값은 반만 세요 */
const quant = (s, q) => { if(!s.length) return null; const i = (s.length - 1) * q, a = Math.floor(i), b = Math.ceil(i); return s[a] + (s[b] - s[a]) * (i - a) };
const median = a => quant([...a].sort((x, y) => x - y), 0.5);
const fmtX = v => v.toFixed(2) + '배', fmtP = (v, d = 2) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(d) + '%';
const cur = () => { const v = LC.app && LC.app.v; return v && v.market !== 'hl' ? { sym: v.sym, market: v.market } : null };

/* ───────── 평소와 다른 점 ───────── */
const N = LC.norm = {
  cache: {}, LOW: 5, HIGH: 95,
  /* 한 항목: 지금 값 v 가 지난 값들 hist 안에서 어디쯤인지 */
  row(name, v, hist, fmt, hint){
    hist = hist.filter(Number.isFinite); if(!Number.isFinite(v) || hist.length < 30) return null;
    const s = [...hist].sort((a, b) => a - b), p = pctl(s, v);
    return { name, v, p, lo: quant(s, 0.05), hi: quant(s, 0.95), min: s[0], max: s[s.length - 1], off: p <= this.LOW ? -1 : p >= this.HIGH ? 1 : 0, fmt, hint, n: hist.length };
  },
  async data(sym, market){
    const key = market + ':' + sym, c = this.cache[key]; if(c && Date.now() - c.t < 6e5) return c;
    const fut = market === 'futures', F = LC.EP.futures;
    const [k, fr, oi, ls, pi] = await Promise.all([
      getJSON(`${LC.EP[market].rest}/klines?symbol=${sym}&interval=1h&limit=721`),
      fut ? getJSON(`${F.rest}/fundingRate?symbol=${sym}&limit=100`).catch(() => []) : [],
      fut ? getJSON(`${F.data}/openInterestHist?symbol=${sym}&period=1h&limit=500`).catch(() => []) : [],
      fut ? getJSON(`${F.data}/topLongShortPositionRatio?symbol=${sym}&period=1h&limit=500`).catch(() => []) : [],
      fut ? getJSON(`${F.rest}/premiumIndex?symbol=${sym}`).catch(() => null) : null]);
    const rows = [], push = r => { if(r) rows.push(r) };
    if(Array.isArray(k) && k.length > 60){
      const done = k.slice(0, -1), vol = done.map(x => +x[7]), hi = done.map(x => +x[2]), lo = done.map(x => +x[3]), cl = done.map(x => +x[4]), op = done.map(x => +x[1]);
      /* 24시간 거래대금: 1시간씩 밀면서 잰 지난 값들과 견줘요 */
      const v24 = [], r24 = []; for(let i = 24; i <= done.length; i++){ let s = 0, h = -Infinity, l = Infinity; for(let j = i - 24; j < i; j++){ s += vol[j]; if(hi[j] > h) h = hi[j]; if(lo[j] < l) l = lo[j] } v24.push(s); r24.push((h - l) / cl[i - 1] * 100) }
      push(this.row('24시간 거래대금', v24[v24.length - 1], v24.slice(0, -1), v => '$' + LC.fmtBig(v), '최근 24시간 거래대금을 지난 30일의 24시간 거래대금들과 견줘요'));
      push(this.row('24시간 고저 폭', r24[r24.length - 1], r24.slice(0, -1), v => v.toFixed(2) + '%', '최근 24시간 고가와 저가 사이 폭 (가격 대비)'));
      const m1 = cl.map((c, i) => (c / op[i] - 1) * 100);
      push(this.row('1시간 등락', m1[m1.length - 1], m1.slice(0, -1), v => fmtP(v), '바로 앞에 끝난 1시간봉의 등락'));
      const vh = vol; push(this.row('1시간 거래대금', vh[vh.length - 1], vh.slice(0, -1), v => '$' + LC.fmtBig(v), '바로 앞에 끝난 1시간봉의 거래대금'));
      const mx = Math.max(...hi), mn = Math.min(...lo), last = +k[k.length - 1][4];
      var pos = mx > mn ? (last - mn) / (mx - mn) * 100 : null;
    }
    if(Array.isArray(fr) && fr.length > 30){ const h = fr.map(x => +x.fundingRate * 100), now = pi && pi.lastFundingRate != null ? +pi.lastFundingRate * 100 : h[h.length - 1];
      push(this.row('펀딩비', now, h, v => v.toFixed(4) + '%', '지금 예정 펀딩비를 지난 약 한 달의 펀딩비와 견줘요')) }
    if(Array.isArray(oi) && oi.length > 60){ const o = oi.map(x => +x.sumOpenInterest), d1 = [], d24 = [];
      for(let i = 1; i < o.length; i++) d1.push((o[i] / o[i - 1] - 1) * 100); for(let i = 24; i < o.length; i++) d24.push((o[i] / o[i - 24] - 1) * 100);
      push(this.row('미결제약정 1시간 변화', d1[d1.length - 1], d1.slice(0, -1), v => fmtP(v), '선물에 걸린 계약 수(OI)가 1시간 사이 얼마나 늘거나 줄었는지'));
      push(this.row('미결제약정 24시간 변화', d24[d24.length - 1], d24.slice(0, -1), v => fmtP(v), '선물에 걸린 계약 수(OI)가 24시간 사이 얼마나 늘거나 줄었는지')) }
    if(Array.isArray(ls) && ls.length > 60){ const r = ls.map(x => +x.longShortRatio);
      push(this.row('상위 트레이더 롱/숏', r[r.length - 1], r.slice(0, -1), v => v.toFixed(2), '바이낸스 상위 계정의 롱 ÷ 숏 (포지션 기준). 1보다 크면 롱이 많아요')) }
    return this.cache[key] = { t: Date.now(), sym, market, rows, pos, off: rows.filter(r => r.off).length };
  },
  /* 위 줄(PC)과 휴대폰 차트 이름 옆의 "평소와 다름 N": 벗어난 항목이 있을 때만 보여요. 누르면 자세히 */
  badge(d){ const n = d && d.off || 0, tip = n ? d.rows.filter(r => r.off).map(r => `${r.name} ${r.fmt(r.v)} (${r.off > 0 ? '높음' : '낮음'})`).join(' · ') + ' · 누르면 자세히 봐요' : '';
    const h = $('hOff'); if(h){ const was = h.hidden; h.hidden = !n; if(n){ h.innerHTML = `평소와 다름 <b>${n}</b>`; h.title = tip } if(was !== h.hidden && LC.fitBars) LC.fitBars() }
    const app = LC.app, av = app && app.v; (app && app.views || []).forEach(v => { const p = v.box && v.box.querySelector('.lg-off'); if(!p) return; const on = !!(n && v === av && app.isPhone);
      p.hidden = !on; if(on){ p.innerHTML = `평소와 다름 <b>${n}</b>`; p.title = tip } }) },
  /* 아래 띠의 작은 표시: 종목이 바뀌고 조금 뒤, 그리고 10분마다 한 번 */
  async chip(){
    const el = $('hNorm'); if(!el) return; const c = cur();
    if(!c || !store.get('normChip', true)){ el.hidden = true; this.badge(null); return } if(document.hidden) return;
    try{ const d = await this.data(c.sym, c.market), now = cur(); if(!now || now.sym !== d.sym || now.market !== d.market) return;
      el.hidden = false; el.classList.toggle('on', d.off > 0); el.innerHTML = d.off ? `평소와 다름 <b>${d.off}</b>` : '평소 범위';
      el.title = d.off ? d.rows.filter(r => r.off).map(r => `${r.name} ${r.fmt(r.v)} (${r.off > 0 ? '높음' : '낮음'})`).join(' · ') : '최근 30일과 견줘 벗어난 항목이 없어요';
      this.badge(d);
    }catch(e){ el.hidden = true; this.badge(null) }
  },
  open(){
    const c = cur(); if(!c) return LC.toast && LC.toast('바이낸스 종목에서만 볼 수 있어요', 'alert');
    LC.modal(`평소와 다른 점 · ${c.sym}`, '<div class="nm" id="nmB"><div class="empty" style="border:0;justify-content:center">최근 30일 자료를 모으는 중이에요…</div></div>', async mb => {
      const B = mb.querySelector('#nmB');
      try{ const d = await this.data(c.sym, c.market); if(!document.body.contains(B)) return;
        const bar = r => { const span = (r.max - r.min) || 1, x = v => Math.max(0, Math.min(100, (v - r.min) / span * 100));
          return `<div class="nm-bar" title="옅은 띠가 평소 범위(가운데 90%)예요"><i style="left:${x(r.lo)}%;width:${Math.max(1, x(r.hi) - x(r.lo))}%"></i><u class="${r.off ? 'off' : ''}" style="left:${x(r.v)}%"></u></div>` };
        B.innerHTML = `<p class="nm-top">${d.off ? `<b class="nm-n">${d.off}가지</b>가 평소 범위를 벗어났어요.` : '지금은 평소 범위 안이에요.'} <span>최근 30일 가운데 아래 5% 또는 위 5%에 들면 "다름"으로 세요.</span></p>
          ${d.rows.map(r => `<div class="nm-r ${r.off ? 'off' : ''}" title="${esc(r.hint)}"><b>${r.name}</b><span class="num nm-v">${r.fmt(r.v)}</span>${bar(r)}<span class="num nm-rg">평소 ${r.fmt(r.lo)} ~ ${r.fmt(r.hi)}</span><em class="${r.off > 0 ? 'hi' : r.off < 0 ? 'lo' : ''}">${r.off > 0 ? '높음' : r.off < 0 ? '낮음' : '평소'}</em></div>`).join('') || '<div class="empty" style="border:0;justify-content:center">견줄 자료가 모자라요 (상장한 지 얼마 안 된 종목일 수 있어요)</div>'}
          ${d.pos != null ? `<p class="nm-pos">30일 고가와 저가 사이에서 지금 가격은 아래에서 <b class="num">${d.pos.toFixed(0)}%</b> 자리예요.</p>` : ''}
          ${c.market !== 'futures' ? '<p class="nm-note">현물은 펀딩비·미결제약정·롱숏 비율이 없어서 가격과 거래대금만 견줘요.</p>' : ''}
          <p class="nm-note">미결제약정과 롱숏 비율은 거래소가 주는 기록이 약 20일치예요. 평소와 다르다는 건 드물다는 뜻일 뿐, 오르거나 내린다는 뜻이 아니에요.</p>
          <div class="nm-foot"><label class="chk"><input type="checkbox" id="nmChip" ${store.get('normChip', true) ? 'checked' : ''}> 위 줄 · 아래 띠에 숫자로 띄우기</label><span style="flex:1"></span><button class="btn" id="nmSim">비슷한 상황 찾기</button></div>`;
        B.querySelector('#nmChip').onchange = e => { store.set('normChip', e.target.checked); this.chip() };
        B.querySelector('#nmSim').onclick = () => { mb.closest('.modal-bg').remove(); LC.similar.open() };
      }catch(e){ B.innerHTML = `<div class="empty" style="border:0;justify-content:center">자료를 못 불러왔어요. 잠시 뒤 다시 열어 주세요.</div>` }
    }, 'mid');
  }
};

/* ───────── 비슷한 상황 찾기 ───────── */
const W = 48, FWD = 72, GAP = 72, TOP = 20;
const S = LC.similar = {
  cache: {},
  async bars(sym, market, say){
    const key = market + ':' + sym, c = this.cache[key]; if(c && Date.now() - c.t < 30 * 6e4) return c.k;
    const lim = market === 'futures' ? 1500 : 1000, pages = Math.ceil(17520 / lim), end0 = Math.floor(Date.now() / H) * H + H - 1, out = new Map();
    for(let p = 0; p < pages; p += 4){ say && say(`1시간봉을 모으는 중이에요… ${Math.min(100, Math.round(p / pages * 100))}%`);
      const part = await Promise.all([0, 1, 2, 3].filter(i => p + i < pages).map(i => getJSON(`${LC.EP[market].rest}/klines?symbol=${sym}&interval=1h&limit=${lim}&endTime=${end0 - (p + i) * lim * H}`).catch(() => [])));
      let got = 0; part.forEach(a => Array.isArray(a) && a.forEach(x => { out.set(+x[0], [+x[0], +x[1], +x[2], +x[3], +x[4], +x[7]]); got++ })); if(!got) break }
    const k = [...out.values()].sort((a, b) => a[0] - b[0]); if(k.length && k[k.length - 1][0] + H > Date.now()) k.pop();   /* 아직 안 끝난 봉은 빼요 */
    this.cache[key] = { t: Date.now(), k }; return k;
  },
  /* 한 순간(i = 그 48시간의 마지막 봉)의 모양과 상태 */
  feat(k, i, pre){
    const c0 = k[i - W + 1][1], path = new Array(W); let m = 0; for(let j = 0; j < W; j++){ path[j] = Math.log(k[i - W + 1 + j][4] / c0); m += path[j] } m /= W;
    let sd = 0; for(let j = 0; j < W; j++){ path[j] -= m; sd += path[j] * path[j] } sd = Math.sqrt(sd / W) || 1e-9; for(let j = 0; j < W; j++) path[j] /= sd;
    const ret = Math.log(k[i][4] / c0), a = Math.max(0, i - 719), hi = pre.mx(a, i), lo = pre.mn(a, i);
    let v48 = 0, r48 = 0; for(let j = i - W + 1; j <= i; j++){ v48 += k[j][5]; r48 += (k[j][2] - k[j][3]) / k[j][4] }
    const vAll = (pre.vs[i + 1] - pre.vs[a]) / (i + 1 - a) * W, rAll = (pre.rs[i + 1] - pre.rs[a]) / (i + 1 - a) * W;
    return { path, st: [ret * 20, Math.log((r48 || 1e-9) / (rAll || 1e-9)), Math.log((v48 || 1e-9) / (vAll || 1e-9)), hi > lo ? (k[i][4] - lo) / (hi - lo) * 2 - 1 : 0], ret };
  },
  find(k){
    const n = k.length; if(n < W + FWD + 800) return null;
    /* 30일 고저·평균을 빨리 재려고 누적합과 덩어리별 고저를 미리 만들어 둬요 */
    const vs = new Float64Array(n + 1), rs = new Float64Array(n + 1); for(let i = 0; i < n; i++){ vs[i + 1] = vs[i] + k[i][5]; rs[i + 1] = rs[i] + (k[i][2] - k[i][3]) / k[i][4] }
    const BL = 24, bh = [], bl = []; for(let b = 0; b * BL < n; b++){ let h = -Infinity, l = Infinity; for(let j = b * BL; j < Math.min(n, (b + 1) * BL); j++){ if(k[j][2] > h) h = k[j][2]; if(k[j][3] < l) l = k[j][3] } bh.push(h); bl.push(l) }
    const rng = (a, i, hiQ) => { let r = hiQ ? -Infinity : Infinity; for(let j = a; j <= i;){ if(j % BL === 0 && j + BL - 1 <= i){ const b = j / BL; r = hiQ ? Math.max(r, bh[b]) : Math.min(r, bl[b]); j += BL } else { r = hiQ ? Math.max(r, k[j][2]) : Math.min(r, k[j][3]); j++ } } return r };
    const pre = { vs, rs, mx: (a, i) => rng(a, i, true), mn: (a, i) => rng(a, i, false) };
    const now = this.feat(k, n - 1, pre), all = [], f3 = [];
    for(let i = 720; i <= n - 1 - FWD; i++){ const f = this.feat(k, i, pre); let dot = 0; for(let j = 0; j < W; j++) dot += f.path[j] * now.path[j];
      const shape = (dot / W + 1) / 2; let d = 0; for(let j = 0; j < 4; j++){ const x = f.st[j] - now.st[j]; d += x * x } const state = Math.exp(-d / 4 * 2.5);
      const r1 = (k[i + 24][4] / k[i][4] - 1) * 100, r3 = (k[i + FWD][4] / k[i][4] - 1) * 100; f3.push(r3);
      all.push({ i, t: k[i][0], sc: shape * 0.6 + state * 0.4, shape, state, r1, r3 }) }
    const picks = []; [...all].sort((a, b) => b.sc - a.sc).some(c => { if(picks.every(p => Math.abs(p.i - c.i) >= GAP) && n - 1 - c.i >= GAP + FWD) picks.push(c); return picks.length >= TOP });
    const up = picks.filter(p => p.r3 > 0).length, baseUp = f3.filter(x => x > 0).length / f3.length;
    /* 아무 때나 20번 골랐을 때 흔히 나오는 "오른 횟수" 범위 (이항 분포 10% ~ 90%) */
    const nP = picks.length, pmf = []; let cmb = 1; for(let x = 0; x <= nP; x++){ pmf.push(cmb * Math.pow(baseUp, x) * Math.pow(1 - baseUp, nP - x)); cmb = cmb * (nP - x) / (x + 1) }
    let acc = 0, qLo = 0, qHi = nP; for(let x = 0; x <= nP; x++){ acc += pmf[x]; if(acc >= 0.1){ qLo = x; break } } acc = 0; for(let x = 0; x <= nP; x++){ acc += pmf[x]; if(acc >= 0.9){ qHi = x; break } }
    return { picks, up, down: nP - up, med3: nP ? median(picks.map(p => p.r3)) : 0, med1: nP ? median(picks.map(p => p.r1)) : 0, baseUp, baseMed: median(f3), qLo, qHi, n, from: k[0][0], k };
  },
  mini(cv, k, p){
    const dpr = window.devicePixelRatio || 1, w = cv.clientWidth || 300, h = cv.clientHeight || 70; cv.width = w * dpr; cv.height = h * dpr; const g = cv.getContext('2d'); g.scale(dpr, dpr);
    const css = getComputedStyle(document.documentElement), col = n => css.getPropertyValue(n).trim() || '#888';
    const a = p.i - W + 1, seg = k.slice(a, p.i + FWD + 1).map(x => x[4]), nowSeg = k.slice(k.length - W).map(x => x[4]);
    const base = seg[W - 1], ys = seg.map(v => v / base - 1), sdA = Math.sqrt(ys.slice(0, W).reduce((s, v) => s + v * v, 0) / W) || 1e-9, nb = nowSeg[W - 1], yn0 = nowSeg.map(v => v / nb - 1), sdN = Math.sqrt(yn0.reduce((s, v) => s + v * v, 0) / W) || 1e-9, yn = yn0.map(v => v * sdA / sdN);
    const mn = Math.min(...ys, ...yn), mx = Math.max(...ys, ...yn), X = i => 4 + i / (W + FWD - 1) * (w - 8), Y = v => 5 + (mx - v) / ((mx - mn) || 1) * (h - 10);
    g.fillStyle = 'rgba(128,128,128,.08)'; g.fillRect(X(W - 1), 0, w, h);
    g.strokeStyle = col('--dim'); g.globalAlpha = .45; g.lineWidth = 1; g.beginPath(); yn.forEach((v, i) => i ? g.lineTo(X(i), Y(v)) : g.moveTo(X(i), Y(v))); g.stroke(); g.globalAlpha = 1;
    g.strokeStyle = col('--ink'); g.lineWidth = 1.3; g.beginPath(); for(let i = 0; i < W; i++) i ? g.lineTo(X(i), Y(ys[i])) : g.moveTo(X(i), Y(ys[i])); g.stroke();
    g.strokeStyle = col(p.r3 >= 0 ? '--up' : '--down'); g.beginPath(); for(let i = W - 1; i < ys.length; i++) i > W - 1 ? g.lineTo(X(i), Y(ys[i])) : g.moveTo(X(i), Y(ys[i])); g.stroke();
  },
  async jump(t){
    const v = LC.app.v; if(!v) return; if((LC.TFMS[v.tf] || 0) < H){ v.setTf('1h'); LC.app.syncHeader && LC.app.syncHeader(); await new Promise(r => setTimeout(r, 1200)) }
    const ts = Math.floor(t / 1000);
    for(let i = 0; i < 14 && v.candles.length && v.candles[0].time > ts; i++){ const n0 = v.candles.length; try{ await v.loadMore() }catch(e){} await new Promise(r => setTimeout(r, 350)); if(v.candles.length === n0) break }
    const c = v.candles; if(!c.length || c[0].time > ts) return LC.toast && LC.toast('거기까지는 봉을 못 불러왔어요', 'alert');
    let i = c.findIndex(b => b.time >= ts); if(i < 0) i = c.length - 1; v.chart.timeScale().setVisibleLogicalRange({ from: i - 70, to: i + 90 });
  },
  open(){
    const c = cur(); if(!c) return LC.toast && LC.toast('바이낸스 종목에서만 볼 수 있어요', 'alert');
    const day = t => new Date(t + 9 * H).toISOString().slice(0, 16).replace('T', ' ');
    LC.modal(`비슷한 상황 찾기 · ${c.sym}`, '<div class="sm" id="smB"><div class="empty" style="border:0;justify-content:center" id="smS">1시간봉을 모으는 중이에요…</div></div>', async mb => {
      const B = mb.querySelector('#smB'), say = x => { const s = mb.querySelector('#smS'); if(s) s.textContent = x };
      try{ const k = await this.bars(c.sym, c.market, say); if(!document.body.contains(B)) return; say('닮은 순간을 찾는 중이에요…'); await new Promise(r => setTimeout(r, 30));
        const R = this.find(k); if(!R || !R.picks.length){ B.innerHTML = '<div class="empty" style="border:0;justify-content:center">과거 기록이 모자라요. 상장한 지 석 달쯤 지난 종목부터 볼 수 있어요.</div>'; return }
        const cls = v => v > 0 ? 'up' : v < 0 ? 'down' : '', yrs = (R.n / 8760).toFixed(1), nP = R.picks.length;
        B.innerHTML = `<p class="sm-top">지금 48시간과 닮은 과거 <b>${nP}번</b>을 최근 ${yrs}년 1시간봉에서 찾았어요.</p>
          <table class="sm-sum"><thead><tr><th></th><th>3일 뒤 오름</th><th>3일 뒤 내림</th><th>3일 가운데값</th><th>1일 가운데값</th></tr></thead><tbody>
            <tr><td>닮은 ${nP}번</td><td class="num up">${R.up}</td><td class="num down">${R.down}</td><td class="num ${cls(R.med3)}">${fmtP(R.med3, 1)}</td><td class="num ${cls(R.med1)}">${fmtP(R.med1, 1)}</td></tr>
            <tr class="dim"><td>아무 때나</td><td class="num">${(R.baseUp * 100).toFixed(0)}%</td><td class="num">${(100 - R.baseUp * 100).toFixed(0)}%</td><td class="num">${fmtP(R.baseMed, 1)}</td><td></td></tr></tbody></table>
          <p class="sm-note ${R.up < R.qLo || R.up > R.qHi ? 'hot' : ''}">아무 때나 ${nP}번을 골라도 오른 것이 ${R.qLo}~${R.qHi}번 나오는 건 흔해요. ${R.up < R.qLo || R.up > R.qHi ? `이번 ${R.up}번은 그 범위 밖이에요.` : `이번 ${R.up}번은 그 범위 안이라, 우연과 구별하기 어려워요.`}</p>
          <div class="sm-minis">${R.picks.slice(0, 3).map((p, i) => `<button class="sm-mini" data-t="${p.t}" title="누르면 차트가 그때로 가요"><span><b>${day(p.t)}</b><i>닮음 ${(p.sc * 100).toFixed(0)}%</i><em class="num ${cls(p.r3)}">3일 ${fmtP(p.r3, 1)}</em></span><canvas data-i="${i}"></canvas></button>`).join('')}</div>
          <p class="sm-leg"><i class="l1"></i>그때 앞 48시간 <i class="l2"></i>그 뒤 3일 <i class="l3"></i>지금 48시간 (흔들림 크기를 맞춰 겹침)</p>
          <div class="sm-tb"><table><thead><tr><th>날짜 (한국 시간)</th><th>닮음</th><th>모양</th><th>상태</th><th>1일 뒤</th><th>3일 뒤</th></tr></thead><tbody>
            ${R.picks.map(p => `<tr data-t="${p.t}" title="누르면 차트가 그때로 가요"><td>${day(p.t)}</td><td class="num">${(p.sc * 100).toFixed(0)}%</td><td class="num dim">${(p.shape * 100).toFixed(0)}</td><td class="num dim">${(p.state * 100).toFixed(0)}</td><td class="num ${cls(p.r1)}">${fmtP(p.r1, 1)}</td><td class="num ${cls(p.r3)}">${fmtP(p.r3, 1)}</td></tr>`).join('')}</tbody></table></div>
          <p class="sm-note">닮음 %는 가격 모양(48시간 종가 흐름의 상관, 60%)과 상태 네 가지(48시간 등락, 흔들림, 거래대금이 30일 평소의 몇 배인지, 30일 고저 안 자리, 40%)를 합친 점수예요. 서로 3일 넘게 떨어진 순간만 세요.</p>
          <p class="sm-note">지나간 결과를 센 것일 뿐이에요. 매매 신호가 아니고, 수수료와 미끄러짐도 들어 있지 않아요.</p>`;
        B.querySelectorAll('canvas').forEach(cv => this.mini(cv, R.k, R.picks[+cv.dataset.i]));
        B.onclick = e => { const r = e.target.closest('[data-t]'); if(!r) return; mb.closest('.modal-bg').remove(); this.jump(+r.dataset.t) };
      }catch(e){ console.error(e); B.innerHTML = '<div class="empty" style="border:0;justify-content:center">자료를 못 불러왔어요. 잠시 뒤 다시 열어 주세요.</div>' }
    }, 'mid');
  }
};

/* ───────── 알림 한 줄 띠: 방금 울린 알림을 차트 아래에 한 줄로 (10분 뒤 저절로 사라져요) ───────── */
const T = LC.alStrip = {
  KEEP: 10 * 6e4, timer: 0,
  /* 날짜 눈금을 가리지 않게 눈금 바로 위에 띄워요 (눈금 자리는 화면 크기 · 글자 크기 · 분할에 따라 달라요) */
  place(){ const el = $('alStrip'), host = el && el.parentNode, v = LC.app && LC.app.v; if(!host || !v || !v.chart || !v.box) return;
    try{ const h = host.getBoundingClientRect(), r = v.chart.chartElement().getBoundingClientRect(), w = v.chart.timeScale().width(), S = { bottom: Math.max(8, Math.round(h.bottom - r.bottom + v.chart.timeScale().height() + 6)) + 'px', left: Math.round(r.left - h.left + w / 2) + 'px', maxWidth: Math.round(Math.min(680, w - 16)) + 'px' };
      Object.keys(S).forEach(k => { if(el.style[k] !== S[k]) el.style[k] = S[k] }) }catch(e){} },
  draw(){
    const host = document.querySelector('.main'); if(!host) return; let el = $('alStrip');
    const L = store.get('alertLog', []), a = L[0], on = store.get('alStrip', true) && a && Date.now() - a.t < this.KEEP && a.t > +store.get('alStripHide', 0);
    if(!on){ if(el) el.remove(); return }
    if(!el){ el = document.createElement('div'); el.id = 'alStrip'; host.appendChild(el);
      el.onclick = e => { if(e.target.closest('.as-x')){ store.set('alStripHide', Date.now()); this.draw() } else LC.srv && LC.srv.alerts ? LC.srv.alerts() : LC.alertHub && LC.alertHub() } }
    const hm = new Date(a.t).toLocaleTimeString('ko-KR', { timeZone:'Asia/Seoul', hour:'2-digit', minute:'2-digit', hour12:false }), more = L.filter(x => Date.now() - x.t < this.KEEP).length - 1;
    el.innerHTML = `<time class="num">${hm}</time><em>${esc(a.tag)}</em><b>${esc(a.title)}</b><span>${esc(a.sub)}</span>${more > 0 ? `<i class="as-n">외 ${more}건</i>` : ''}<button class="as-x" aria-label="이 알림 줄 닫기" title="닫기">✕</button>`;
    el.title = '누르면 울린 알림을 모두 볼 수 있어요'; this.place(); clearInterval(this.pt); this.pt = setInterval(() => { if($('alStrip')) this.place(); else clearInterval(this.pt) }, 1500);
    clearTimeout(this.timer); this.timer = setTimeout(() => this.draw(), Math.max(1000, a.t + this.KEEP - Date.now() + 500));
  }
};
window.addEventListener('lc-alert', () => T.draw());

window.addEventListener('DOMContentLoaded', () => {
  const el = $('hNorm'); if(el) el.onclick = () => N.open();
  const ho = $('hOff'); if(ho) ho.onclick = () => N.open();
  /* 종목이 바뀌면 4초 뒤 한 번, 그 뒤로는 10분마다. 탭이 가려져 있으면 쉬어요 */
  let last = '', due = 0; setInterval(() => { const c = cur(), key = c ? c.market + ':' + c.sym : '';
    if(key !== last){ last = key; due = Date.now() + 4000; if(el) el.hidden = true; N.badge(null) }
    if(due && Date.now() >= due && !document.hidden){ due = Date.now() + 6e5; N.chip() } }, 1000);
  setTimeout(() => T.draw(), 1500);
});
})();
