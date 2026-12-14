/* 지표 2차: ICT·스마트머니, 단타용, 트레이딩뷰 커뮤니티에서 많이 쓰는 공개 지표.
   모두 널리 알려진 공개 계산식을 보고 새로 짠 것이고, 원작자는 "보는 법"에 적어 뒀어요.
   끝에 지표마다 "색 뜻 · 신호 · 맞는 분봉" 안내(GUIDE)와, 신호가 있는 지표를 백테스트 전략으로 올리는 부분이 있어요. */
(() => {
const { DEFS, PARAM_LABEL, sma, ema, rsiCalc } = LC.IND;
const U = a => { const S = LC.chartStyle ? LC.chartStyle.get() : null; return S ? LC.color.mkColor(LC.color.parseColor(S.borderVisible ? S.borderUp : S.upColor).hex, a) : `rgba(91,156,246,${a})` };
const D = a => { const S = LC.chartStyle ? LC.chartStyle.get() : null; return S ? LC.color.mkColor(LC.color.parseColor(S.borderVisible ? S.borderDown : S.downColor).hex, a) : `rgba(240,97,109,${a})` };
const rma = (vals, p) => { const out = new Array(vals.length).fill(null); let r = null, s = 0, n = 0;
  for(let i = 0; i < vals.length; i++){ const v = vals[i]; if(v == null) continue; if(r == null){ s += v; n++; if(n === p){ r = s / p; out[i] = r } } else { r = (r * (p - 1) + v) / p; out[i] = r } } return out };
const trueRange = c => c.map((b, i) => i === 0 ? b.high - b.low : Math.max(b.high - b.low, Math.abs(b.high - c[i - 1].close), Math.abs(b.low - c[i - 1].close)));
const atr = (c, p) => rma(trueRange(c), p);
const line = (c, vals, colFn) => { const o = []; for(let i = 0; i < c.length; i++) if(vals[i] != null && isFinite(vals[i])) o.push(colFn ? { time:c[i].time, value:vals[i], color:colFn(i) } : { time:c[i].time, value:vals[i] }); return o };
const hiN = (c, i, n, k = 'high') => { let m = -Infinity; for(let j = Math.max(0, i - n + 1); j <= i; j++) m = Math.max(m, c[j][k]); return m };
const loN = (c, i, n, k = 'low') => { let m = Infinity; for(let j = Math.max(0, i - n + 1); j <= i; j++) m = Math.min(m, c[j][k]); return m };
const zeros = n => new Array(n).fill(0);
/* 신호(+1 매수 / -1 매도) 자리에 화살표를 찍어요 */
const marksFrom = (c, sig, lim = 150, tu = '매수', td = '매도') => { const m = []; for(let i = 0; i < c.length; i++) if(sig[i]) m.push({ time:c[i].time, price: sig[i] > 0 ? c[i].low : c[i].high, d: sig[i], text: sig[i] > 0 ? tu : td }); return m.slice(-lim) };
/* 스윙 고점·저점: 앞뒤 n봉보다 높은(낮은) 봉. ci = 확정되는 봉 번호(뒤 n봉이 지나야 알 수 있어요. 그래서 과거 표시가 나중에 바뀌지 않아요) */
const pivots = (c, n) => { const P = [];
  for(let i = n; i < c.length - n; i++){ let hi = true, lo = true;
    for(let k = i - n; k <= i + n && (hi || lo); k++){ if(k === i) continue; if(k < i ? c[k].high >= c[i].high : c[k].high > c[i].high) hi = false; if(k < i ? c[k].low <= c[i].low : c[k].low < c[i].low) lo = false }
    if(hi) P.push({ i, ci: i + n, t: 1, p: c[i].high }); if(lo) P.push({ i, ci: i + n, t: -1, p: c[i].low }) }
  return P };
const DAILY = {};
const SH = (extra = {}) => ({ kind:'shapes', key:'_sh', color:U(1), color2:D(1), ...extra });

const NEW = {
  /* ───────── ICT · 스마트머니 (일반적인 정의) ───────── */
  SMC:{ label:'시장 구조 (BOS · CHoCH)', overlay:true, params:{len:5}, colors:['rgba(141,149,165,.7)'], series:[{key:'e', type:'line', name:'균형가 (50%)'}], width:1, fill:SH(), title:p => `시장 구조 ${p.len}`,
    calc:(c, p) => { const n = Math.max(2, Math.round(+p.len)), P = pivots(c, n), lines = [], sig = zeros(c.length), eq = new Array(c.length).fill(null); let pi = 0, H = null, L = null, trend = 0;
      for(let i = 0; i < c.length; i++){ while(pi < P.length && P[pi].ci <= i){ const x = P[pi++]; if(x.t > 0) H = { ...x }; else L = { ...x } }
        if(H && !H.used && c[i].close > H.p){ lines.push({ t1:c[H.i].time, t2:c[i].time, p:H.p, col:'u', label: trend < 0 ? 'CHoCH' : 'BOS', dash: trend < 0 }); if(trend < 0) sig[i] = 1; trend = 1; H.used = true }
        if(L && !L.used && c[i].close < L.p){ lines.push({ t1:c[L.i].time, t2:c[i].time, p:L.p, col:'d', label: trend > 0 ? 'CHoCH' : 'BOS', dash: trend > 0 }); if(trend > 0) sig[i] = -1; trend = -1; L.used = true }
        if(H && L) eq[i] = (H.p + L.p) / 2 }
      return { e: line(c, eq), _sh:{ lines: lines.slice(-70) }, _sig: sig } } },
  FVG:{ label:'공정가치 갭 (FVG)', overlay:true, params:{min:0.3}, colors:['rgba(0,0,0,0)'], series:[{key:'x', type:'line', name:''}], fill:SH(), title:() => 'FVG',
    calc:(c, p) => { const a = atr(c, 14), open = [], done = [], sig = zeros(c.length), min = Math.max(0, +p.min || 0);
      for(let i = 2; i < c.length; i++){ if(a[i] == null) continue;
        /* 열려 있는 갭이 메워졌는지 먼저 봐요 */
        for(let k = open.length - 1; k >= 0; k--){ const g = open[k]; if(g.col === 'u' ? c[i].low <= g.lo : c[i].high >= g.hi){ g.t2 = c[i].time; g.a = .06; g.label = ''; done.push(g); open.splice(k, 1) } }
        const up = c[i].low - c[i - 2].high, dn = c[i - 2].low - c[i].high;
        if(up > min * a[i]){ open.push({ t1:c[i - 1].time, t2:null, hi:c[i].low, lo:c[i - 2].high, col:'u', a:.18, label:'FVG' }); sig[i] = 1 }
        else if(dn > min * a[i]){ open.push({ t1:c[i - 1].time, t2:null, hi:c[i - 2].low, lo:c[i].high, col:'d', a:.18, label:'FVG' }); sig[i] = -1 } }
      return { x: [], _sh:{ boxes: [...done.slice(-14), ...open.filter(g => g.col === 'u').slice(-4), ...open.filter(g => g.col === 'd').slice(-4)] }, _sig: sig } } },
  OB:{ label:'오더블록', overlay:true, params:{len:5}, colors:['rgba(0,0,0,0)'], series:[{key:'x', type:'line', name:''}], fill:SH(), title:p => `오더블록 ${p.len}`,
    calc:(c, p) => { const n = Math.max(2, Math.round(+p.len)), P = pivots(c, n), open = [], done = []; let pi = 0, H = null, L = null;
      for(let i = 0; i < c.length; i++){ while(pi < P.length && P[pi].ci <= i){ const x = P[pi++]; if(x.t > 0) H = { ...x }; else L = { ...x } }
        for(let k = open.length - 1; k >= 0; k--){ const g = open[k]; if(g.col === 'u' ? c[i].close < g.lo : c[i].close > g.hi){ g.t2 = c[i].time; g.a = .05; g.label = ''; g.border = false; done.push(g); open.splice(k, 1) } }
        if(H && !H.used && c[i].close > H.p){ H.used = true; let k = i; for(let j = i; j >= Math.max(0, H.i); j--) if(c[j].low < c[k].low) k = j; open.push({ t1:c[k].time, t2:null, hi:c[k].high, lo:c[k].low, col:'u', a:.16, border:true, label:'매수 OB' }) }
        if(L && !L.used && c[i].close < L.p){ L.used = true; let k = i; for(let j = i; j >= Math.max(0, L.i); j--) if(c[j].high > c[k].high) k = j; open.push({ t1:c[k].time, t2:null, hi:c[k].high, lo:c[k].low, col:'d', a:.16, border:true, label:'매도 OB' }) } }
      return { x: [], _sh:{ boxes: [...done.slice(-6), ...open.filter(g => g.col === 'u').slice(-3), ...open.filter(g => g.col === 'd').slice(-3)] } } } },
  LIQ:{ label:'유동성 (같은 고점·저점, 스윕)', overlay:true, params:{len:5, tol:0.1}, colors:['rgba(0,0,0,0)'], series:[{key:'x', type:'line', name:''}], fill:SH(), title:p => `유동성 ${p.len}`,
    calc:(c, p) => { const n = Math.max(2, Math.round(+p.len)), P = pivots(c, n), a = atr(c, 14), lines = [], marks = [], sig = zeros(c.length), act = []; let pi = 0; const last = { 1:[], '-1':[] };
      for(let i = 0; i < c.length; i++){ while(pi < P.length && P[pi].ci <= i){ const x = { ...P[pi++] }; act.push(x);
          /* 같은 높이의 고점(저점)이 둘 이상이면 그 너머에 손절 주문이 몰려 있어요 */
          const prev = last[x.t][last[x.t].length - 1]; if(prev && a[i] != null && Math.abs(prev.p - x.p) <= (+p.tol || .1) * a[i]) lines.push({ t1:c[prev.i].time, t2:c[x.i].time, p: x.t > 0 ? Math.max(prev.p, x.p) : Math.min(prev.p, x.p), col: x.t > 0 ? 'd' : 'u', label: x.t > 0 ? '같은 고점' : '같은 저점', w:1.6 });
          last[x.t].push(x); if(last[x.t].length > 4) last[x.t].shift() }
        for(let k = act.length - 1; k >= 0; k--){ const x = act[k];
          if(x.t > 0 ? c[i].high > x.p : c[i].low < x.p){ const back = x.t > 0 ? c[i].close < x.p : c[i].close > x.p;
            if(back){ marks.push({ time:c[i].time, price: x.t > 0 ? c[i].high : c[i].low, d: -x.t, text:'스윕' }); sig[i] = -x.t; lines.push({ t1:c[x.i].time, t2:c[i].time, p:x.p, col: x.t > 0 ? 'd' : 'u', dash:true }) }
            act.splice(k, 1) } }
        if(act.length > 14) act.shift() }
      /* 아직 안 건드린 최근 고점·저점: 가격이 끌려가기 쉬운 자리 */
      act.filter(x => x.t > 0).slice(-3).forEach(x => lines.push({ t1:c[x.i].time, t2:null, p:x.p, col:'d', dash:true, label:'위 유동성', a:.55 }));
      act.filter(x => x.t < 0).slice(-3).forEach(x => lines.push({ t1:c[x.i].time, t2:null, p:x.p, col:'u', dash:true, label:'아래 유동성', a:.55 }));
      return { x: [], _sh:{ lines: lines.slice(-60), marks: marks.slice(-60) }, _sig: sig } } },
  KZ:{ label:'세션 · 킬존 (아시아·런던·뉴욕)', overlay:true, params:{days:5}, colors:['rgba(0,0,0,0)'], series:[{key:'x', type:'line', name:''}], fill:SH(), title:() => '세션 · 킬존',
    calc:(c, p) => { const boxes = []; if(c.length < 3 || c[1].time - c[0].time > 3600) return { x: [], _sh:{ boxes } };
      /* 뉴욕 시간 기준 (서머타임 자동). 아시아 20~24시, 런던 02~05시, 뉴욕 07~10시 */
      const offC = {}, off = t => { const d = Math.floor(t / 86400); if(offC[d] == null){ const h = +new Intl.DateTimeFormat('en-US', { timeZone:'America/New_York', hour:'numeric', hourCycle:'h23' }).format(new Date((d * 86400 + 43200) * 1000)); offC[d] = h - 12 } return offC[d] };
      const Z = [['아시아', 20, 24, '#b38cff'], ['런던', 2, 5, '#f0b90b'], ['뉴욕', 7, 10, '#2ec4b6']], from = c[c.length - 1].time - Math.max(1, +p.days || 5) * 86400; const cur = {};
      for(let i = 0; i < c.length; i++){ const b = c[i]; if(b.time < from) continue; const ny = b.time + off(b.time) * 3600, h = ((ny % 86400) + 86400) % 86400 / 3600, day = Math.floor(ny / 86400);
        Z.forEach(([nm, s, e, col]) => { const k = nm + day; if(h >= s && h < e){ let x = cur[k]; if(!x){ x = cur[k] = { t1:b.time, t2:b.time, hi:b.high, lo:b.low, col, a:.09, border:true, label:nm }; boxes.push(x) } x.t2 = b.time; x.hi = Math.max(x.hi, b.high); x.lo = Math.min(x.lo, b.low) } }) }
      return { x: [], _sh:{ boxes } } } },
  PDHL:{ label:'전일 · 전주 고가/저가', overlay:true, params:{}, colors:['rgba(0,0,0,0)'], series:[{key:'x', type:'line', name:''}], fill:SH(), title:() => '전일·전주 고저',
    calc:(c, p, st, v) => { const lines = []; if(c.length < 3 || c[1].time - c[0].time >= 86400) return { x: [], _sh:{ lines } };
      /* 일봉을 따로 받아 와서, 1분봉처럼 불러온 봉이 하루 치가 안 될 때도 선이 보여요 (10분마다 새로) */
      if(v && v.market !== 'hl' && v.rest){ const key = v.sym + '|' + v.market, d = DAILY[key];
        if(!d || (Date.now() - d.t > 6e5 && !d.busy)){ DAILY[key] = { t: Date.now(), rows: d ? d.rows : null, busy: true };
          LC.getJSON(`${v.rest}/klines?symbol=${v.sym}&interval=1d&limit=16`).then(r => { DAILY[key] = { t: Date.now(), rows: r.map(k => ({ t: Math.floor(k[0] / 1000), hi: +k[2], lo: +k[3] })) }; if(v.sym + '|' + v.market === key && !v.dead) v.updateInds(true) }).catch(() => { DAILY[key].busy = false }) }
        const R = DAILY[key] && DAILY[key].rows; if(R && R.length >= 2){ const a = R[R.length - 2], t = R[R.length - 1].t, wk = x => Math.floor((x / 86400 + 3) / 7), cw = wk(t), pw = R.filter(x => wk(x.t) === cw - 1);
          lines.push({ t1:t, t2:null, p:a.hi, col:'d', label:'전일 고가' }, { t1:t, t2:null, p:a.lo, col:'u', label:'전일 저가' });
          if(pw.length){ const ws = R.find(x => wk(x.t) === cw).t; lines.push({ t1:ws, t2:null, p:Math.max(...pw.map(x => x.hi)), col:'d', label:'전주 고가', w:1.8 }, { t1:ws, t2:null, p:Math.min(...pw.map(x => x.lo)), col:'u', label:'전주 저가', w:1.8 }) }
          /* 시작 시각의 봉이 화면 밖(안 불러온 옛날)이면 불러온 첫 봉부터 그어요 */
          lines.forEach(l => { if(l.t1 < c[0].time) l.t1 = c[0].time; else { let k = 0; while(k < c.length - 1 && c[k].time < l.t1) k++; l.t1 = c[k].time } });
          return { x: [], _sh:{ lines } } } }
      /* 하루의 시작은 UTC 0시(한국 오전 9시), 한 주의 시작은 월요일이에요 */
      const grp = f => { const G = []; let g = null; c.forEach(b => { const k = f(b.time); if(!g || g.k !== k){ g = { k, t:b.time, hi:-Infinity, lo:Infinity }; G.push(g) } g.hi = Math.max(g.hi, b.high); g.lo = Math.min(g.lo, b.low) }); return G };
      const Dd = grp(t => Math.floor(t / 86400)), Ww = grp(t => Math.floor((t / 86400 + 3) / 7)), int = c[1].time - c[0].time;
      const full = (G, span) => G.length >= 2 && (G.length >= 3 || G[G.length - 2].t - c[0].time >= 0 && (G[G.length - 1].t - G[G.length - 2].t) >= span - int * 2);
      if(full(Dd, 86400)){ const g = Dd[Dd.length - 2], t = Dd[Dd.length - 1].t; lines.push({ t1:t, t2:null, p:g.hi, col:'d', label:'전일 고가', lr:true }, { t1:t, t2:null, p:g.lo, col:'u', label:'전일 저가', lr:true }) }
      if(full(Ww, 604800)){ const g = Ww[Ww.length - 2], t = Ww[Ww.length - 1].t; lines.push({ t1:t, t2:null, p:g.hi, col:'d', label:'전주 고가', lr:true, w:1.8 }, { t1:t, t2:null, p:g.lo, col:'u', label:'전주 저가', lr:true, w:1.8 }) }
      return { x: [], _sh:{ lines } } } },

  /* ───────── 단타용 ───────── */
  VWAPB:{ label:'VWAP 밴드 (±1σ · ±2σ)', overlay:true, params:{}, colors:['#e05bd6','rgba(224,91,214,.55)','rgba(224,91,214,.55)','rgba(224,91,214,.3)','rgba(224,91,214,.3)'],
    series:[{key:'v', type:'line', name:'VWAP'}, {key:'u1', type:'line', name:'+1σ'}, {key:'l1', type:'line', name:'−1σ'}, {key:'u2', type:'line', name:'+2σ'}, {key:'l2', type:'line', name:'−2σ'}], width:1,
    fill:{ kind:'between', a:'u1', b:'l1', color:'rgba(224,91,214,.06)' }, title:() => 'VWAP 밴드',
    calc:c => { let day = -1, pv = 0, vv = 0, p2 = 0; const v = [], sd = [];
      c.forEach((b, i) => { const d = Math.floor(b.time / 86400); if(d !== day){ day = d; pv = vv = p2 = 0 } const tp = (b.high + b.low + b.close) / 3; pv += tp * b.volume; vv += b.volume; p2 += tp * tp * b.volume;
        v[i] = vv ? pv / vv : tp; sd[i] = vv ? Math.sqrt(Math.max(0, p2 / vv - v[i] * v[i])) : 0 });
      return { v: line(c, v), u1: line(c, v.map((x, i) => x + sd[i])), l1: line(c, v.map((x, i) => x - sd[i])), u2: line(c, v.map((x, i) => x + 2 * sd[i])), l2: line(c, v.map((x, i) => x - 2 * sd[i])) } } },
  ORB:{ label:'시가 범위 돌파 (ORB)', overlay:true, params:{min:30, hour:9}, colors:['rgba(0,0,0,0)'], series:[{key:'x', type:'line', name:''}], fill:SH(), title:p => `ORB ${p.min}분`,
    calc:(c, p) => { const boxes = [], lines = [], sig = zeros(c.length), marks = []; if(c.length < 3 || c[1].time - c[0].time > 1800) return { x: [], _sh:{ boxes, lines }, _sig: sig };
      const shift = ((+p.hour || 0) - 9) * 3600, len = Math.max(1, +p.min || 30) * 60; let day = -1, r = null; const from = c[c.length - 1].time - 6 * 86400;
      for(let i = 0; i < c.length; i++){ const b = c[i], t = b.time - shift, d = Math.floor(t / 86400), s = t - d * 86400;
        if(d !== day){ day = d; r = s < (c[1].time - c[0].time) ? { t1:b.time, t2:b.time, hi:b.high, lo:b.low, end:false, up:false, dn:false } : null; if(r && b.time >= from){ r.box = { t1:b.time, t2:b.time, hi:b.high, lo:b.low, col:'n', a:.12, border:true, label:'시가 범위' }; boxes.push(r.box) } }
        if(!r) continue;
        if(s < len){ r.hi = Math.max(r.hi, b.high); r.lo = Math.min(r.lo, b.low); r.t2 = b.time; if(r.box){ r.box.hi = r.hi; r.box.lo = r.lo; r.box.t2 = b.time } }
        else { if(!r.end){ r.end = true; if(r.box){ r.lh = { t1:r.t2, t2:b.time, p:r.hi, col:'u' }; r.ll = { t1:r.t2, t2:b.time, p:r.lo, col:'d' }; lines.push(r.lh, r.ll) } } if(r.lh){ r.lh.t2 = r.ll.t2 = b.time }
          if(!r.up && b.close > r.hi){ r.up = true; sig[i] = 1 } else if(!r.dn && b.close < r.lo){ r.dn = true; sig[i] = -1 } } }
      return { x: [], _sh:{ boxes, lines, marks: marksFrom(c, sig, 20, '돌파', '이탈') }, _sig: sig } } },
  RVOL:{ label:'상대 거래량 (RVOL)', overlay:false, params:{period:20}, colors:['#8d95a5'], series:[{key:'r', type:'hist'}], levels:[1, 2], title:p => `RVOL ${p.period}`,
    calc:(c, p) => { const v = c.map(b => b.volume), m = sma(v, +p.period); return { r: line(c, v.map((x, i) => m[i] ? x / m[i] : null), i => { const r = v[i] / m[i]; return r >= 2 ? '#8b9bff' : r >= 1 ? 'rgba(139,155,255,.5)' : 'rgba(141,149,165,.35)' }) } } },
  SCALP:{ label:'단타 신호 (EMA 교차 + VWAP + RSI)', overlay:true, params:{fast:9, slow:21, rsi:14}, colors:['#f0b90b', '#5b9cf6'], series:[{key:'f', type:'line', name:'빠른 EMA'}, {key:'s', type:'line', name:'느린 EMA'}], width:1, fill:SH(), title:p => `단타 ${p.fast}/${p.slow}`,
    calc:(c, p) => { const cl = c.map(b => b.close), f = ema(cl, +p.fast), s = ema(cl, +p.slow), r = rsiCalc(cl, +p.rsi), sig = zeros(c.length); let day = -1, pv = 0, vv = 0;
      for(let i = 0; i < c.length; i++){ const b = c[i], d = Math.floor(b.time / 86400); if(d !== day){ day = d; pv = vv = 0 } const tp = (b.high + b.low + b.close) / 3; pv += tp * b.volume; vv += b.volume; const vw = vv ? pv / vv : tp;
        if(!i || f[i] == null || s[i] == null || f[i - 1] == null || s[i - 1] == null || r[i] == null) continue;
        if(f[i - 1] <= s[i - 1] && f[i] > s[i] && b.close > vw && r[i] > 50) sig[i] = 1; else if(f[i - 1] >= s[i - 1] && f[i] < s[i] && b.close < vw && r[i] < 50) sig[i] = -1 }
      return { f: line(c, f), s: line(c, s), _sh:{ marks: marksFrom(c, sig) }, _sig: sig } } },
  /* 캔들 모양: 널리 알려진 정의대로 망치형·유성형·장악형·샛별형·저녁별형을 찾아 봉 위아래에 이름을 찍어요.
     앞 추세는 이동평균 위아래로 보고, 너무 작은 봉(ATR의 절반 미만)은 빼요 */
  CPAT:{ label:'캔들 모양 (망치형 · 장악형 · 샛별형)', overlay:true, params:{tr:20, ham:1, eng:1, star:1}, colors:['rgba(0,0,0,0)'], series:[{key:'x', type:'line', name:''}], fill:SH(), title:() => '캔들 모양', ui:{ bool:['ham', 'eng', 'star'] },
    calc:(c, p) => { const n = c.length, cl = c.map(b => b.close), m = sma(cl, Math.max(2, +p.tr)), a = atr(c, 14), sig = zeros(n), marks = [];
      const put = (i, d, text) => { if(sig[i]) return; sig[i] = d; marks.push({ time:c[i].time, price: d > 0 ? c[i].low : c[i].high, d, text }) };
      for(let i = 2; i < n; i++){ if(m[i] == null || a[i] == null) continue; const b = c[i], q = c[i - 1], r = c[i - 2], body = Math.abs(b.close - b.open), rng = b.high - b.low; if(rng <= 0) continue;
        const upS = b.high - Math.max(b.open, b.close), loS = Math.min(b.open, b.close) - b.low, dn = q.close < m[i - 1], up = q.close > m[i - 1], qb = Math.abs(q.close - q.open), rb = Math.abs(r.close - r.open);
        if(+p.star && rb >= a[i] * .6 && qb <= rb * .35 && body >= rb * .5){
          if(r.close < r.open && b.close > b.open && b.close > (r.open + r.close) / 2 && r.close < m[i - 2]) put(i, 1, '샛별');
          else if(r.close > r.open && b.close < b.open && b.close < (r.open + r.close) / 2 && r.close > m[i - 2]) put(i, -1, '저녁별') }
        if(+p.eng && body >= a[i] * .5 && body > qb){
          if(dn && q.close < q.open && b.close > b.open && b.open <= q.close && b.close >= q.open) put(i, 1, '장악');
          else if(up && q.close > q.open && b.close < b.open && b.open >= q.close && b.close <= q.open) put(i, -1, '장악') }
        if(+p.ham && rng >= a[i] * .5){
          if(dn && loS >= body * 2 && upS <= rng * .15 && b.low <= loN(c, i, 5)) put(i, 1, '망치');
          else if(up && upS >= body * 2 && loS <= rng * .15 && b.high >= hiN(c, i, 5)) put(i, -1, '유성') } }
      return { x: [], _sh:{ marks: marks.slice(-150) }, _sig: sig } } },

  /* ───────── 트레이딩뷰 커뮤니티 인기 지표 (공개 계산식) ───────── */
  UT:{ label:'UT 봇 (ATR 추적 손절)', overlay:true, params:{mult:1, period:10}, colors:[U(1)], series:[{key:'s', type:'line', name:'추적선'}], fill:SH(), title:p => `UT ${p.mult} ${p.period}`,
    calc:(c, p) => { const a = atr(c, +p.period), k = +p.mult, n = c.length, t = new Array(n).fill(null), sig = zeros(n);
      for(let i = 1; i < n; i++){ if(a[i] == null) continue; const nl = k * a[i], s = c[i].close, s1 = c[i - 1].close, pv = t[i - 1] ?? 0;
        t[i] = s > pv && s1 > pv ? Math.max(pv, s - nl) : s < pv && s1 < pv ? Math.min(pv, s + nl) : s > pv ? s - nl : s + nl;
        if(t[i - 1] != null){ if(s1 <= t[i - 1] && s > t[i]) sig[i] = 1; else if(s1 >= t[i - 1] && s < t[i]) sig[i] = -1 } }
      return { s: line(c, t, i => c[i].close > t[i] ? U(1) : D(1)), _sh:{ marks: marksFrom(c, sig) }, _sig: sig } } },
  HALF:{ label:'하프트렌드', overlay:true, params:{amp:2}, colors:[U(1)], series:[{key:'s', type:'line', name:'하프트렌드'}], width:2, fill:SH(), title:p => `하프트렌드 ${p.amp}`,
    calc:(c, p) => { const amp = Math.max(1, Math.round(+p.amp)), n = c.length, out = new Array(n).fill(null), dir = zeros(n), sig = zeros(n); if(n < 3) return { s: [], _sig: sig };
      let trend = 0, next = 0, maxLow = c[0].low, minHigh = c[0].high, up = null, down = null;
      for(let i = 1; i < n; i++){ const hiP = hiN(c, i, amp), loP = loN(c, i, amp); let hs = 0, ls = 0, m = 0; for(let j = Math.max(0, i - amp + 1); j <= i; j++){ hs += c[j].high; ls += c[j].low; m++ } const hma = hs / m, lma = ls / m, pt = trend;
        if(next === 1){ maxLow = Math.max(loP, maxLow); if(hma < maxLow && c[i].close < c[i - 1].low){ trend = 1; next = 0; minHigh = hiP } }
        else { minHigh = Math.min(hiP, minHigh); if(lma > minHigh && c[i].close > c[i - 1].high){ trend = 0; next = 1; maxLow = loP } }
        if(trend === 0){ up = pt !== 0 ? (down == null ? maxLow : down) : (up == null ? maxLow : Math.max(maxLow, up)) } else { down = pt !== 1 ? (up == null ? minHigh : up) : (down == null ? minHigh : Math.min(minHigh, down)) }
        out[i] = trend === 0 ? up : down; dir[i] = trend === 0 ? 1 : -1; if(pt !== trend && i > amp + 1) sig[i] = trend === 0 ? 1 : -1 }
      return { s: line(c, out, i => dir[i] > 0 ? U(1) : D(1)), _sh:{ marks: marksFrom(c, sig) }, _sig: sig } } },
  SSL:{ label:'SSL 채널', overlay:true, params:{period:10}, colors:[U(1), D(1)], series:[{key:'u', type:'line', name:'위 선'}, {key:'d', type:'line', name:'아래 선'}], fill:SH(), title:p => `SSL ${p.period}`,
    calc:(c, p) => { const sh = sma(c.map(b => b.high), +p.period), sl = sma(c.map(b => b.low), +p.period), n = c.length, up = new Array(n).fill(null), dn = new Array(n).fill(null), sig = zeros(n); let h = 0, ph = 0;
      for(let i = 0; i < n; i++){ if(sh[i] == null) continue; ph = h; h = c[i].close > sh[i] ? 1 : c[i].close < sl[i] ? -1 : h; up[i] = h < 0 ? sl[i] : sh[i]; dn[i] = h < 0 ? sh[i] : sl[i]; if(ph && h && ph !== h) sig[i] = h }
      return { u: line(c, up), d: line(c, dn), _sh:{ marks: marksFrom(c, sig) }, _sig: sig } } },
  CE:{ label:'샹들리에 엑시트', overlay:true, params:{period:22, mult:3}, colors:[U(1)], series:[{key:'s', type:'line', name:'손절선'}], fill:SH(), title:p => `CE ${p.period} ${p.mult}`,
    calc:(c, p) => { const L = Math.max(1, Math.round(+p.period)), a = atr(c, L), n = c.length, out = new Array(n).fill(null), dirA = zeros(n), sig = zeros(n); let ls = null, ss = null, dir = 1;
      for(let i = 0; i < n; i++){ if(a[i] == null) continue; let nl = hiN(c, i, L, 'close') - +p.mult * a[i], ns = loN(c, i, L, 'close') + +p.mult * a[i]; const pc = i ? c[i - 1].close : c[i].close, pl = ls ?? nl, ps = ss ?? ns;
        if(pc > pl) nl = Math.max(nl, pl); if(pc < ps) ns = Math.min(ns, ps); const pd = dir; dir = c[i].close > ps ? 1 : c[i].close < pl ? -1 : dir; ls = nl; ss = ns;
        out[i] = dir > 0 ? ls : ss; dirA[i] = dir; if(pd !== dir && ls != null) sig[i] = dir }
      return { s: line(c, out, i => dirA[i] > 0 ? U(1) : D(1)), _sh:{ marks: marksFrom(c, sig) }, _sig: sig } } },
  RF:{ label:'레인지 필터', overlay:true, params:{period:100, mult:3}, colors:[U(1)], series:[{key:'s', type:'line', name:'필터선'}], width:2, fill:SH(), title:p => `레인지 필터 ${p.period} ${p.mult}`,
    calc:(c, p) => { const per = Math.max(2, Math.round(+p.period)), n = c.length, cl = c.map(b => b.close), ad = cl.map((x, i) => i ? Math.abs(x - cl[i - 1]) : null), av = ema(ad.map(x => x == null ? 0 : x), per), sr = ema(av.map(x => x == null ? null : x), per * 2 - 1);
      const f = new Array(n).fill(null), sig = zeros(n), dirA = zeros(n); let up = 0, dn = 0, ini = 0;
      for(let i = 0; i < n; i++){ if(sr[i] == null) continue; const r = sr[i] * +p.mult, x = cl[i], pv = f[i - 1] ?? x; f[i] = x > pv ? (x - r < pv ? pv : x - r) : (x + r > pv ? pv : x + r);
        if(f[i] > pv){ up++; dn = 0 } else if(f[i] < pv){ dn++; up = 0 } dirA[i] = up > 0 ? 1 : dn > 0 ? -1 : 0;
        const lc = x > f[i] && up > 0, sc = x < f[i] && dn > 0; if(lc && ini === -1) sig[i] = 1; else if(sc && ini === 1) sig[i] = -1; ini = lc ? 1 : sc ? -1 : ini }
      return { s: line(c, f, i => dirA[i] > 0 ? U(1) : dirA[i] < 0 ? D(1) : '#8d95a5'), _sh:{ marks: marksFrom(c, sig) }, _sig: sig } } },
  HULL:{ label:'헐 스위트 (HMA)', overlay:true, params:{period:55}, colors:[U(1)], series:[{key:'s', type:'line', name:'HMA'}], width:2, title:p => `헐 ${p.period}`,
    calc:(c, p) => { const P = Math.max(2, Math.round(+p.period)), cl = c.map(b => b.close), wma = (v, q) => v.map((_, i) => { if(i < q - 1) return null; let s = 0, w = 0; for(let j = 0; j < q; j++){ const x = v[i - j]; if(x == null) return null; s += x * (q - j); w += q - j } return s / w });
      const a = wma(cl, Math.max(1, Math.round(P / 2))), b = wma(cl, P), h = wma(a.map((x, i) => x == null || b[i] == null ? null : 2 * x - b[i]), Math.max(1, Math.round(Math.sqrt(P)))), sig = zeros(c.length), up = i => h[i] != null && h[i - 2] != null ? h[i] > h[i - 2] : null;
      for(let i = 3; i < c.length; i++){ const x = up(i), y = up(i - 1); if(x != null && y != null && x !== y) sig[i] = x ? 1 : -1 }
      return { s: line(c, h, i => up(i) === false ? D(1) : U(1)), _sig: sig } } },
  ALPHA:{ label:'알파트렌드', overlay:true, params:{period:14, mult:1}, colors:[U(1), 'rgba(141,149,165,.8)'], series:[{key:'a', type:'line', name:'알파트렌드'}, {key:'b', type:'line', name:'2봉 전 값'}], width:2, fill:SH(), title:p => `알파트렌드 ${p.period}`,
    calc:(c, p) => { const P = Math.max(2, Math.round(+p.period)), n = c.length, tr = trueRange(c), A = sma(tr, P), tp = c.map(b => (b.high + b.low + b.close) / 3), at = new Array(n).fill(null), sig = zeros(n);
      for(let i = P; i < n; i++){ let pos = 0, neg = 0; for(let j = i - P + 1; j <= i; j++){ const d = tp[j] - tp[j - 1]; if(d > 0) pos += tp[j] * c[j].volume; else if(d < 0) neg += tp[j] * c[j].volume } const mfi = neg ? 100 - 100 / (1 + pos / neg) : 100;
        const upT = c[i].low - A[i] * +p.mult, dnT = c[i].high + A[i] * +p.mult, pv = at[i - 1] ?? (mfi >= 50 ? upT : dnT); at[i] = mfi >= 50 ? Math.max(upT, pv) : Math.min(dnT, pv);
        if(at[i - 3] != null){ const x = at[i] > at[i - 2], y = at[i - 1] > at[i - 3], xe = at[i] < at[i - 2], ye = at[i - 1] < at[i - 3]; if(x && !y) sig[i] = 1; else if(xe && !ye) sig[i] = -1 } }
      /* 같은 방향 신호가 연달아 나오면 첫 번째만 써요 */
      let lastS = 0; for(let i = 0; i < n; i++){ if(sig[i]){ if(sig[i] === lastS) sig[i] = 0; else lastS = sig[i] } }
      return { a: line(c, at, i => at[i - 2] != null && at[i] < at[i - 2] ? D(1) : U(1)), b: line(c, at.map((_, i) => at[i - 2] ?? null)), _sh:{ marks: marksFrom(c, sig) }, _sig: sig } } },
  SQZ:{ label:'스퀴즈 모멘텀', overlay:false, params:{period:20, mult:2, kmult:1.5}, colors:[U(1)], series:[{key:'h', type:'hist', name:'모멘텀'}], fill:SH(), title:p => `스퀴즈 ${p.period}`,
    calc:(c, p) => { const L = Math.max(2, Math.round(+p.period)), n = c.length, cl = c.map(b => b.close), m = sma(cl, L), tr = trueRange(c), rg = sma(tr, L), val = new Array(n).fill(null), on = new Array(n).fill(null), sig = zeros(n), d = new Array(n).fill(null);
      for(let i = L - 1; i < n; i++){ let s = 0; for(let j = i - L + 1; j <= i; j++) s += (cl[j] - m[i]) ** 2; const sd = Math.sqrt(s / L);
        on[i] = (m[i] - +p.mult * sd > m[i] - +p.kmult * rg[i]) && (m[i] + +p.mult * sd < m[i] + +p.kmult * rg[i]); d[i] = cl[i] - ((hiN(c, i, L) + loN(c, i, L)) / 2 + m[i]) / 2 }
      /* 선형회귀의 끝점 값 */
      for(let i = 2 * L - 2; i < n; i++){ let sx = 0, sy = 0, sxy = 0, sxx = 0; for(let k = 0; k < L; k++){ const y = d[i - L + 1 + k]; sx += k; sy += y; sxy += k * y; sxx += k * k } const b = (L * sxy - sx * sy) / (L * sxx - sx * sx), a = (sy - b * sx) / L; val[i] = a + b * (L - 1);
        if(on[i - 1] && on[i] === false && val[i] != null) sig[i] = val[i] > 0 ? 1 : -1 }
      return { h: line(c, val, i => { const up = val[i - 1] == null || val[i] > val[i - 1]; return val[i] >= 0 ? (up ? U(.95) : U(.4)) : (up ? D(.4) : D(.95)) }), _sh:{ dots: c.map((b, i) => on[i] == null ? null : { time:b.time, p:0, col: on[i] ? '#f0a33b' : 'rgba(141,149,165,.55)' }).filter(Boolean) }, _sig: sig } } },
  WT:{ label:'웨이브트렌드', overlay:false, params:{n1:10, n2:21}, colors:['#2ec4b6', '#f0616d'], series:[{key:'a', type:'line', name:'WT1'}, {key:'b', type:'line', name:'WT2'}], levels:[60, 53, 0, -53, -60], title:p => `WT ${p.n1} ${p.n2}`,
    calc:(c, p) => { const ap = c.map(b => (b.high + b.low + b.close) / 3), esa = ema(ap, +p.n1), dd = ema(ap.map((x, i) => esa[i] == null ? null : Math.abs(x - esa[i])), +p.n1), ci = ap.map((x, i) => dd[i] ? (x - esa[i]) / (0.015 * dd[i]) : null), w1 = ema(ci, +p.n2), n = c.length, w2 = new Array(n).fill(null), sig = zeros(n);
      for(let i = 3; i < n; i++){ if(w1[i - 3] == null) continue; w2[i] = (w1[i] + w1[i - 1] + w1[i - 2] + w1[i - 3]) / 4; if(w2[i - 1] == null) continue;
        if(w1[i - 1] <= w2[i - 1] && w1[i] > w2[i] && w1[i] < -53) sig[i] = 1; else if(w1[i - 1] >= w2[i - 1] && w1[i] < w2[i] && w1[i] > 53) sig[i] = -1 }
      return { a: line(c, w1), b: line(c, w2), _sig: sig } } },
};

const META2 = {
  SMC:['ICT·스마트머니', '스윙 고점·저점을 종가로 뚫은 자리를 BOS(추세 이어짐)와 CHoCH(추세 바뀜)로 표시'], FVG:['ICT·스마트머니', '세 봉 사이에 거래 없이 지나간 빈 구간. 메워지면 흐려져요'],
  OB:['ICT·스마트머니', '구조를 깬 움직임이 시작된 봉의 가격대. 되돌아올 때 반응하기 쉬운 자리'], LIQ:['ICT·스마트머니', '같은 고점·저점과 안 건드린 고저점(손절이 몰린 곳), 찍고 돌아온 스윕 표시'],
  KZ:['ICT·스마트머니', '아시아·런던·뉴욕 킬존 시간대와 그 구간의 고가·저가 (1시간봉 이하)'], PDHL:['ICT·스마트머니', '어제와 지난주의 고가·저가 선'],
  VWAPB:['단타', '하루 VWAP과 표준편차 띠. 띠 끝에서 되돌림, 가운데선에서 방향을 봐요'], ORB:['단타', '하루 첫 N분의 고가·저가 범위와 그 돌파 (30분봉 이하)'],
  RVOL:['단타', '지금 거래량 ÷ 평소 거래량. 2 이상이면 평소의 두 배'], SCALP:['단타', 'EMA 교차를 VWAP 위아래와 RSI 50으로 걸러 낸 매수·매도 화살표'], CPAT:['단타', '망치형·유성형·장악형·샛별형·저녁별형 캔들을 찾아 봉에 이름을 찍어요'],
  UT:['커뮤니티 인기', 'ATR만큼 떨어져 따라가는 손절선과 매수·매도 신호'], HALF:['커뮤니티 인기', '잔 흔들림을 걸러 낸 추세선과 전환 화살표'], SSL:['커뮤니티 인기', '고가 평균과 저가 평균 두 선이 자리를 바꾸면 추세 전환'],
  CE:['커뮤니티 인기', '최근 최고·최저에서 ATR 3배 떨어진 추적 손절선'], RF:['커뮤니티 인기', '작은 움직임을 걸러 내고 큰 방향만 따라가는 선'], HULL:['커뮤니티 인기', '반응이 빠른 헐 이동평균. 기울기에 따라 색이 바뀌어요'],
  ALPHA:['커뮤니티 인기', 'ATR 띠와 자금 흐름(MFI)을 합친 추세선'], SQZ:['커뮤니티 인기', '변동성이 눌렸다 풀리는 순간과 그 방향'], WT:['커뮤니티 인기', '과열·침체 구간에서 두 선이 엇갈리는 자리']
};
Object.assign(PARAM_LABEL, { tr:'앞 추세를 보는 이동평균 기간', ham:'망치형 · 유성형', eng:'장악형', star:'샛별형 · 저녁별형', len:'고점·저점 판단 봉 수', min:'최소 크기', tol:'같은 높이 허용 폭 (ATR 배)', days:'며칠 치', hour:'하루 시작 시각 (한국 시간)', amp:'민감도 (작을수록 빠름)', kmult:'켈트너 배수', n1:'채널 기간', n2:'평균 기간' });
Object.entries(NEW).forEach(([k, d]) => { DEFS[k] = d; d.cat = META2[k][0]; d.desc = META2[k][1]; LC.IND.META[k] = META2[k] });

/* ───────── 보는 법: 색 뜻 · 신호 · 맞는 분봉 ───────── */
const UP = 'u', DN = 'd';   /* 'u' = 내 차트의 오름 색, 'd' = 내림 색으로 보여 줘요 */
const GUIDE = {
  SMC:{ tf:'15분~4시간에서 가장 깔끔해요. 1~5분은 선이 너무 많이 생겨요. 큰 분봉에서 방향을 보고 작은 분봉에서 들어가는 식으로 써요.', col:[[UP, '실선 BOS: 오르는 추세가 고점을 또 넘었어요 (추세 이어짐)'], [DN, '실선 BOS: 내리는 추세가 저점을 또 깼어요'], ['#8d95a5', '점선 CHoCH: 추세가 반대로 바뀐 첫 신호 (색은 새 방향)'], ['#8d95a5', '회색 선: 최근 고점과 저점의 한가운데. 위는 비싼 쪽, 아래는 싼 쪽']], sig:'CHoCH가 나온 뒤 같은 방향 BOS가 이어지면 추세가 바뀐 것으로 봐요. CHoCH 하나만으로는 속임이 많아요.', by:'ICT(Inner Circle Trader)와 스마트머니 개념의 일반적인 정의' },
  FVG:{ tf:'5분~1시간. 큰 분봉의 갭일수록 잘 지켜져요. 1분봉은 갭이 너무 많아 최소 크기를 0.5 이상으로 올려 쓰세요.', col:[[UP, '상승 갭: 급하게 올라 비어 있는 구간. 되돌아오면 받쳐 주기 쉬워요'], [DN, '하락 갭: 급하게 내려 비어 있는 구간. 되돌아오면 눌리기 쉬워요'], ['#8d95a5', '흐린 상자: 이미 다 메워진 갭 (힘이 빠진 자리)']], sig:'추세 방향과 같은 색 갭으로 되돌아올 때가 진입 후보예요. 갭을 종가로 완전히 뚫으면 그 갭은 끝난 거예요.', by:'ICT의 Fair Value Gap' },
  OB:{ tf:'15분~4시간. 작은 분봉에서는 금방 깨져요.', col:[[UP, '매수 OB: 고점을 뚫는 상승이 시작된 봉. 다시 내려오면 지지 후보'], [DN, '매도 OB: 저점을 깨는 하락이 시작된 봉. 다시 올라오면 저항 후보'], ['#8d95a5', '흐린 상자: 종가로 뚫려서 무효가 된 블록']], sig:'상자에 처음 되돌아올 때가 가장 믿을 만하고, 여러 번 건드릴수록 약해져요. 손절은 상자 반대쪽 끝 바로 밖에 둬요.', by:'ICT의 Order Block' },
  LIQ:{ tf:'5분~1시간. 스윕은 런던·뉴욕 장 시작 무렵에 잘 나와요.', col:[[DN, '위 유동성 · 같은 고점: 그 위에 숏 손절과 돌파 매수가 몰려 있어요'], [UP, '아래 유동성 · 같은 저점: 그 아래에 롱 손절이 몰려 있어요'], ['#8d95a5', '"스윕" 화살표: 선을 찍고 종가는 다시 안쪽으로 돌아온 봉']], sig:'가격은 유동성 쪽으로 끌려가는 경향이 있어요. 위 유동성을 스윕한 뒤 내림 화살표가 나오면 숏, 아래를 스윕하면 롱 후보예요. 스윕 뒤 CHoCH까지 확인하면 더 안전해요.', by:'ICT의 Liquidity 개념' },
  KZ:{ tf:'1분~1시간에서만 보여요.', col:[['#b38cff', '아시아 (뉴욕 20~24시, 한국 오전 9시~오후 1시 무렵): 보통 좁게 움직여요'], ['#f0b90b', '런던 (뉴욕 02~05시, 한국 오후 3~7시 무렵): 아시아 고저를 자주 건드려요'], ['#2ec4b6', '뉴욕 (뉴욕 07~10시, 한국 밤 8시~새벽 0시 무렵): 하루 중 가장 크게 움직여요']], sig:'상자는 그 시간대의 고가와 저가예요. 런던이 아시아 상자의 한쪽을 스윕하고 반대로 가는 흐름이 흔해요. 서머타임에는 한국 시간이 1시간 당겨져요.', by:'ICT의 Kill Zone' },
  PDHL:{ tf:'일봉보다 작은 분봉이면 어디서나 보여요.', col:[[DN, '전일 · 전주 고가: 저항이자 위쪽 유동성'], [UP, '전일 · 전주 저가: 지지이자 아래쪽 유동성'], ['#8d95a5', '굵은 선이 전주, 가는 선이 전일이에요']], sig:'하루의 시작은 한국 시간 오전 9시예요. 이 선을 찍고 돌아오는지, 종가로 넘기는지를 봐요.', by:'널리 쓰는 기준선' },
  VWAPB:{ tf:'1분~15분 단타용. 하루마다 새로 시작해서 1시간봉 이상에서는 의미가 적어요.', col:[['#e05bd6', '진한 선: VWAP (오늘의 평균 매수 단가)'], ['rgba(224,91,214,.6)', '안쪽 띠 ±1σ: 보통의 움직임 범위'], ['rgba(224,91,214,.35)', '바깥 띠 ±2σ: 많이 벗어난 자리 (되돌림 후보)']], sig:'가격이 VWAP 위면 매수 쪽이 유리해요. 추세장에서는 ±1σ가 눌림 자리, 횡보장에서는 ±2σ가 되돌림 자리예요.', by:'VWAP 표준편차 밴드 (널리 쓰는 방식)' },
  ORB:{ tf:'1분~15분. 범위 시간은 기본 30분, 하루 시작은 한국 오전 9시예요 (설정에서 바꿔요).', col:[['#8d95a5', '회색 상자: 하루 첫 N분의 고가~저가 범위'], [UP, '범위 고가 선과 "돌파" 화살표'], [DN, '범위 저가 선과 "이탈" 화살표']], sig:'종가로 범위를 벗어난 첫 봉에 화살표가 찍혀요. 거래량이 같이 늘어야 믿을 만하고, 손절은 보통 범위 한가운데나 반대쪽 끝에 둬요.', by:'Opening Range Breakout (널리 쓰는 방식)' },
  RVOL:{ tf:'전 분봉. 단타에서는 1~5분봉으로 봐요.', col:[['#8b9bff', '진한 막대: 평소의 2배 이상 (큰 손이 들어온 봉)'], ['rgba(139,155,255,.5)', '연한 막대: 평소 이상'], ['rgba(141,149,165,.5)', '회색 막대: 평소보다 적음']], sig:'돌파가 진짜인지 볼 때 써요. 돌파 봉의 값이 2 이상이면 믿을 만하고, 1 아래면 속임일 때가 많아요.', by:'Relative Volume (널리 쓰는 방식)' },
  CPAT:{ tf:'15분 이상. 작은 분봉일수록 자주 뜨고 덜 믿을 만해요.', col:[[UP, '아래 화살표 "망치": 내리던 중 아래꼬리가 몸통의 2배 이상인 봉 (최근 5봉 저점)'], [DN, '위 화살표 "유성": 오르던 중 위꼬리가 몸통의 2배 이상인 봉 (최근 5봉 고점)'], [UP, '"장악": 앞 봉 몸통을 통째로 덮는 반대 색 봉'], [UP, '"샛별" · "저녁별": 큰 봉, 작은 봉, 반대 방향 큰 봉 세 개']], sig:'모양 하나만으로는 약해요. 지지·저항 자리나 큰 분봉 방향과 겹칠 때만 참고해요. 봉이 끝나기 전에는 표시가 생겼다 사라질 수 있어요.', by:'널리 알려진 캔들 패턴 정의 (우호 구현)' },
  SCALP:{ tf:'1분~5분. 횡보장에서는 신호가 잦고 잘 안 맞아요.', col:[['#f0b90b', '노란 선: 빠른 EMA'], ['#5b9cf6', '파란 선: 느린 EMA'], [UP, '"매수" 화살표: 빠른 선이 위로 교차 + 가격이 VWAP 위 + RSI 50 위'], [DN, '"매도" 화살표: 그 반대']], sig:'세 조건이 모두 맞을 때만 화살표가 떠요. 손절은 직전 저점(고점)이나 느린 EMA 밖에 둬요.', by:'우호 기본 조합 (일반적인 단타 필터)' },
  UT:{ tf:'15분~4시간. 작은 분봉에서는 배수를 2~3으로 올려 쓰는 사람이 많아요.', col:[[UP, '선이 가격 아래: 상승 중. 이 선이 추적 손절가'], [DN, '선이 가격 위: 하락 중'], ['#8d95a5', '화살표: 종가가 선을 넘어 방향이 바뀐 봉']], sig:'화살표 방향으로 들어가고 선을 손절로 써요. 횡보에서는 화살표가 연달아 나와 손실이 쌓여요.', by:'UT Bot Alerts (QuantNomad 공개 스크립트, 원안 HPotter)' },
  HALF:{ tf:'15분~4시간.', col:[[UP, '상승 추세 구간'], [DN, '하락 추세 구간'], ['#8d95a5', '화살표: 추세가 바뀐 봉']], sig:'색이 바뀌는 봉이 신호예요. 계단처럼 평평하게 가다가 바뀌어서 잔 흔들림에 덜 속아요.', by:'HalfTrend (everget 공개 스크립트)' },
  SSL:{ tf:'15분 이상.', col:[[UP, '위에 있는 선'], [DN, '아래에 있는 선'], ['#8d95a5', '화살표: 두 선이 자리를 바꾼 봉']], sig:'오름 색 선이 위로 올라오면 상승, 내림 색 선이 위로 올라오면 하락 전환이에요. 두 선 사이는 지지·저항 띠로 봐요.', by:'SSL Channel (ErwinBeckers 공개 스크립트)' },
  CE:{ tf:'1시간~일봉. 추세를 오래 들고 갈 때 써요.', col:[[UP, '롱 손절선 (가격 아래)'], [DN, '숏 손절선 (가격 위)'], ['#8d95a5', '화살표: 손절선이 반대로 넘어간 봉']], sig:'들고 있는 포지션을 언제 정리할지 정하는 선이에요. 종가가 선을 넘으면 정리하고 반대 방향을 봐요.', by:'Chandelier Exit (Chuck LeBeau 고안, everget 공개 스크립트)' },
  RF:{ tf:'5분~1시간. 원작 설정이 5분봉 기준이에요.', col:[[UP, '선이 오르는 중'], [DN, '선이 내리는 중'], ['#8d95a5', '회색: 방향 없음']], sig:'가격이 선 위에 있고 선이 오르면 매수, 반대면 매도 화살표가 떠요.', by:'Range Filter (guikroth 공개 스크립트, 원안 DonovanWall)' },
  HULL:{ tf:'15분 이상. 기간 55가 기본이고, 단타는 20 안팎으로 줄여 써요.', col:[[UP, '기울기 위쪽: 상승'], [DN, '기울기 아래쪽: 하락']], sig:'색이 바뀌는 자리가 전환 신호예요. 일반 이동평균보다 빨리 꺾이는 대신 속임도 조금 더 있어요.', by:'Hull Suite (InSilico 공개 스크립트, Alan Hull의 HMA)' },
  ALPHA:{ tf:'15분~4시간.', col:[[UP, '굵은 선이 오름 색: 상승'], [DN, '굵은 선이 내림 색: 하락'], ['#8d95a5', '가는 회색 선: 2봉 전 값 (교차 확인용)']], sig:'굵은 선이 회색 선을 위로 넘으면 매수, 아래로 넘으면 매도 화살표가 떠요. 횡보에서는 선이 평평해져서 신호가 줄어요.', by:'AlphaTrend (KivancOzbilgic 공개 스크립트)' },
  SQZ:{ tf:'15분~일봉. 스퀴즈가 길수록 풀릴 때 크게 움직여요.', col:[['#f0a33b', '가운데 주황 점: 스퀴즈 중 (변동성이 눌려 있음, 기다리는 구간)'], ['#8d95a5', '가운데 회색 점: 스퀴즈가 풀림'], [UP, '오름 색 막대: 위쪽 힘. 진하면 세지는 중, 연하면 약해지는 중'], [DN, '내림 색 막대: 아래쪽 힘. 진하면 세지는 중, 연하면 약해지는 중']], sig:'주황 점이 회색으로 바뀌는 첫 봉에서 막대 방향으로 들어가요. 막대 색이 연해지면 힘이 빠지는 것이라 정리를 생각해요.', by:'Squeeze Momentum (LazyBear 공개 스크립트, John Carter의 TTM Squeeze)' },
  WT:{ tf:'15분~4시간.', col:[['#2ec4b6', '청록 선 WT1: 빠른 선'], ['#f0616d', '빨간 선 WT2: 느린 선'], ['#8d95a5', '±53, ±60 선: 과열·침체 기준']], sig:'-53 아래에서 빠른 선이 느린 선을 위로 넘으면 매수, +53 위에서 아래로 넘으면 매도 후보예요. 가운데에서 엇갈리는 건 무시해요.', by:'WaveTrend Oscillator (LazyBear 공개 스크립트)' },
  /* 원래 있던 지표들 */
  VOL:{ tf:'전 분봉.', col:[[UP, '오른 봉의 거래량'], [DN, '내린 봉의 거래량']] }, VOLMA:{ tf:'전 분봉.' }, VWAP:{ tf:'1분~15분. 하루마다 새로 시작해요.' }, OBV:{ tf:'15분 이상.' }, CMF:{ tf:'15분 이상.' }, MFI:{ tf:'5분~4시간.' },
  MA:{ tf:'전 분봉. 기간이 길수록 큰 분봉에 맞아요.' }, MAS:{ tf:'전 분봉. 7·25·99가 기본이에요.' }, RIBBON:{ tf:'15분 이상.' },
  ST:{ tf:'15분~4시간. 1~5분은 자주 뒤집혀요.', col:[[UP, '선이 가격 아래: 상승 (선이 손절 기준)'], [DN, '선이 가격 위: 하락']] },
  VWT:{ tf:'5분~4시간.', col:[['#00ffbb', '초록: 상승 추세'], ['#ff1744', '빨강: 하락 추세'], ['#8d95a5', '띠: 평소 움직임 범위. 밖으로 나가면 과열']] },
  VPVR:{ tf:'전 분봉. 화면에 보이는 봉만 써서, 옮기거나 확대하면 바뀌어요.', col:[['#ffd400', '노란 줄 POC: 보이는 구간에서 가장 많이 거래된 가격'], ['#8d95a5', '진한 막대: 거래의 대부분이 일어난 가치 영역']] },
  VP:{ tf:'전 분봉. 보이는 범위가 아니라 최근 N개 봉 기준이에요. 보이는 범위로 보려면 "매물대 (보이는 구간)"을 켜세요.', col:[['#ffd400', '노란 줄 POC: 가장 많이 거래된 가격'], ['#8d95a5', '진한 막대: 거래의 대부분이 일어난 가치 영역']] },
  ICHI:{ tf:'1시간~일봉. 원래 일봉용이에요.' }, EW:{ tf:'1시간~일봉. 작은 분봉은 파동이 자주 다시 그려져요.', col:[[UP, '상승 5파 (1~5)와 이어지는 조정 a·b·c'], [DN, '하락 5파'], ['#8d95a5', '회색 점선: 마지막 파동의 되돌림 자리 (0.5, 0.618 등)']] },
  PSAR:{ tf:'15분 이상.', col:[['#f0b90b', '점이 가격 아래: 상승, 위: 하락']] }, ADX:{ tf:'15분 이상.', col:[['#f0b90b', 'ADX: 추세의 세기 (25 위면 추세장)'], [UP, '+DI: 오르는 힘'], [DN, '−DI: 내리는 힘']] }, AROON:{ tf:'15분 이상.' }, PIVOT:{ tf:'1분~1시간. 하루마다 새로 계산해요.' },
  RSI:{ tf:'전 분봉. 5분~4시간에서 가장 많이 써요.' }, STOCH:{ tf:'5분~4시간.' }, STOCHRSI:{ tf:'5분~4시간. 민감해서 큰 분봉과 같이 봐요.' }, MACD:{ tf:'15분~일봉.' }, CCI:{ tf:'15분 이상.' }, WR:{ tf:'5분~4시간.' }, ROC:{ tf:'15분 이상.' }, MOM:{ tf:'15분 이상.' }, AO:{ tf:'15분 이상.' }, TRIX:{ tf:'1시간 이상.' },
  BB:{ tf:'전 분봉.' }, KC:{ tf:'전 분봉.' }, DC:{ tf:'15분 이상.' }, ENV:{ tf:'15분 이상.' }, ATR:{ tf:'전 분봉. 손절 폭을 정할 때 써요.' }, BBW:{ tf:'15분 이상.' }, BBP:{ tf:'5분 이상.' }, HV:{ tf:'1시간~일봉.' }, CHOP:{ tf:'15분 이상.' },
  CVD:{ tf:'1분~15분. 이 탭을 연 뒤의 체결만 쌓여요.' }, DELTA:{ tf:'1분~15분.' },
  OI:{ tf:'5분~4시간. 거래소가 5분 단위로 줘요.' }, LSR:{ tf:'5분~4시간.' }, TOPLSR:{ tf:'5분~4시간.' }, TAKER:{ tf:'5분~4시간.' }, FUND:{ tf:'1시간~일봉. 8시간마다 한 번 정해져요.' }
};
LC.IND.GUIDE = GUIDE;

/* 신호가 있는 지표는 백테스트 전략으로도 올려요 (내 차트 봉으로 직접 시험) */
if(LC.bt) Object.entries(NEW).forEach(([k, d]) => { if(!GUIDE[k] || !GUIDE[k].sig || ['SMC','FVG','LIQ','ORB','SCALP','UT','HALF','SSL','CE','RF','HULL','ALPHA','SQZ','WT'].indexOf(k) < 0) return;
  LC.bt.STRATS['i_' + k] = { name:'지표: ' + d.label, ind:k, desc: d.desc + ' · 신호가 난 다음 봉 시가에 들어가요.', params: Object.entries(d.params).filter(([, x]) => typeof x === 'number').map(([p, x]) => [p, PARAM_LABEL[p] || p, x]),
    sig:(c, p) => { const r = d.calc(c, { ...d.params, ...p }, {}); return r._sig || zeros(c.length) } } });

/* 신호가 있는 지표는 알림도 걸 수 있어요 (마감된 봉 기준). 지표 이름 옆 ⋯ → 알림 켜기 */
const AMSG = { SMC:['구조가 상승으로 바뀌었어요 (CHoCH)', '구조가 하락으로 바뀌었어요 (CHoCH)'], FVG:['상승 갭(FVG)이 생겼어요', '하락 갭(FVG)이 생겼어요'], LIQ:['아래 유동성을 스윕하고 돌아왔어요', '위 유동성을 스윕하고 돌아왔어요'], ORB:['시가 범위를 위로 돌파했어요', '시가 범위를 아래로 이탈했어요'], SQZ:['스퀴즈가 풀렸어요 · 위쪽 힘', '스퀴즈가 풀렸어요 · 아래쪽 힘'], WT:['침체 구간에서 위로 교차했어요', '과열 구간에서 아래로 교차했어요'], HULL:['헐 이동평균이 위로 꺾였어요', '헐 이동평균이 아래로 꺾였어요'] };
Object.entries(NEW).forEach(([k, d]) => { if(d.alert) return; const probe = (() => { try{ return '_sig' in d.calc([], d.params, {}) }catch(e){ return ['SMC','FVG','LIQ','ORB','SCALP','UT','HALF','SSL','CE','RF','HULL','ALPHA','SQZ','WT'].includes(k) } })(); if(!probe) return;
  d.alert = (r, p, c) => { const s = r._sig, i = c.length - 2; if(!s || i < 0 || !s[i]) return null; const up = s[i] > 0, m = AMSG[k]; return { t: c[i].time, up, msg: m ? m[up ? 0 : 1] : d.label + (up ? ' 매수 신호가 떴어요' : ' 매도 신호가 떴어요') } } });

/* 묶음과 뜻 검색 */
if(LC.indPick){ const P = (name, desc, ks) => LC.indPick.PRESETS.push({ name, desc, builtin:true, inds: ks.map(key => ({ key })) });
  P('ICT 기본', '구조(BOS·CHoCH), 갭, 오더블록, 유동성을 한 번에 봐요. 15분~1시간봉에 맞아요.', ['VOL', 'SMC', 'FVG', 'OB', 'LIQ']);
  P('ICT 시간대', '킬존 시간대와 전일·전주 고저, 유동성 스윕. 5~15분봉에 맞아요.', ['KZ', 'PDHL', 'LIQ']);
  P('단타 신호', 'VWAP 밴드와 단타 화살표, 상대 거래량. 1~5분봉에 맞아요.', ['VWAPB', 'SCALP', 'RVOL']);
  P('추세 추종 (커뮤니티)', 'UT 봇으로 방향과 손절, 스퀴즈로 터지는 순간을 봐요. 15분~4시간봉에 맞아요.', ['VOL', 'UT', 'SQZ']);
  Object.assign(LC.indPick.TAGS, { ict:['SMC','FVG','OB','LIQ','KZ','PDHL'], smc:['SMC','FVG','OB','LIQ'], '스마트머니':['SMC','FVG','OB','LIQ','KZ','PDHL'], '구조':['SMC'], '갭':['FVG'], '유동성':['LIQ','PDHL'], '스윕':['LIQ'], '세션':['KZ'], '킬존':['KZ'],
    '단타':['VWAPB','ORB','RVOL','SCALP','VWAP'], '스캘핑':['VWAPB','ORB','RVOL','SCALP'], '돌파':['ORB','DC','SQZ','RVOL'], '손절':['UT','CE','ST','ATR'], '신호':['SCALP','UT','HALF','SSL','RF','ALPHA','SQZ','WT'], '매수':['SCALP','UT','HALF','SSL','RF','ALPHA'], '커뮤니티':['UT','HALF','SSL','CE','RF','HULL','ALPHA','SQZ','WT'], '트뷰':['UT','HALF','SSL','CE','RF','HULL','ALPHA','SQZ','WT'], lazybear:['SQZ','WT'], '엘리어트':['EW'], '파동':['EW','WT'] }) }

/* 보는 법 창: 지표 창과 차트의 지표 이름 옆 ? 에서 열어요 */
LC.indGuide = (k, ind) => { const d = DEFS[k], g = GUIDE[k] || {}, e = LC.esc; if(!d) return;
  const sw = c => `<i style="background:${c === 'u' ? U(1) : c === 'd' ? D(1) : c}"></i>`;
  const auto = () => d.series.filter(s => s.name !== '').map((s, i) => [ind ? ind.style.plots[i].color : (d.colors || [])[i] || '#8d95a5', s.name || d.label]);
  const cols = g.col || (d.series.length > 1 ? auto() : null), bt = LC.bt && LC.bt.STRATS['i_' + k];
  LC.modal('보는 법 · ' + d.label, `<div class="ig"><p class="ig-d">${e(d.desc || '')}</p>
    ${cols ? `<h5>색과 선의 뜻</h5><ul class="ig-c">${cols.map(([c, t]) => `<li>${sw(c)}<span>${e(t)}</span></li>`).join('')}</ul>` : ''}
    ${g.sig || (LC.indPick && LC.indPick.HELP && LC.indPick.HELP[k]) ? `<h5>신호 읽는 법</h5><p>${e(g.sig || LC.indPick.HELP[k])}</p>` : ''}
    ${g.tf ? `<h5>맞는 분봉</h5><p>${e(g.tf)}</p>` : ''}
    ${g.chk ? `<h5>실데이터 검증</h5><p>${e(g.chk)}</p>` : ''}
    ${g.pick ? `<h5>지금 켜 둘 지표</h5><p>${e(g.pick)}</p>` : ''}
    <h5>알아 둘 점</h5><p>지표는 지난 가격으로 계산한 참고 자료예요. 한 가지만 보고 들어가기보다 방향(큰 분봉), 자리(지지·저항), 신호 세 가지가 겹칠 때가 더 좋아요.${bt ? ' 이 지표의 신호는 백테스트로 내 차트에서 바로 시험해 볼 수 있어요.' : ''}</p>
    ${g.by ? `<p class="ig-by">바탕: ${e(g.by)}. 공개된 계산 방법을 보고 우호에서 새로 만든 것이라 원작과 값이 조금 다를 수 있어요.</p>` : ''}
    ${bt ? `<div class="row-end"><button class="btn pri" id="igBt">이 신호 백테스트 해 보기</button></div>` : ''}</div>`, (mb, close) => { const b = mb.querySelector('#igBt'); if(b) b.onclick = () => { close && close(); document.querySelectorAll('.modal-bg').forEach(x => x.remove()); LC.store.set('btCfg', { ...LC.bt.cfg(), s:'i_' + k, p:{} }); LC.bt.open() } }, 'mid') };
})();
