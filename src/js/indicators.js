/* 지표 계산과 목록. calc(candles, params, ctx)는 {키: [{time,value,color?}]}를 돌려줘요 */
(() => {
const sma = (vals, p) => { const out = new Array(vals.length).fill(null); let s = 0;
  for(let i=0;i<vals.length;i++){ s += vals[i]; if(i>=p) s -= vals[i-p]; if(i>=p-1) out[i] = s/p } return out };
const ema = (vals, p) => { const out = new Array(vals.length).fill(null); const k = 2/(p+1); let e = null, sum = 0, n = 0;
  for(let i=0;i<vals.length;i++){ const v = vals[i]; if(v==null) continue;
    if(e==null){ sum += v; n++; if(n===p){ e = sum/p; out[i] = e } } else { e = v*k + e*(1-k); out[i] = e } } return out };
/* 앞쪽 빈 값(null)을 건너뛰는 단순 이동평균 */
const smaN = (vals, p) => { const out = new Array(vals.length).fill(null); const w = []; let sum = 0;
  for(let i=0;i<vals.length;i++){ const v = vals[i]; if(v==null) continue; w.push(v); sum += v; if(w.length>p) sum -= w.shift(); if(w.length===p) out[i] = sum/p } return out };
const rma = (vals, p) => { const out = new Array(vals.length).fill(null); let r = null, s = 0, n = 0;
  for(let i=0;i<vals.length;i++){ const v = vals[i]; if(v==null) continue;
    if(r==null){ s += v; n++; if(n===p){ r = s/p; out[i] = r } } else { r = (r*(p-1)+v)/p; out[i] = r } } return out };
const stdev = (vals, p, mean) => vals.map((_, i) => { if(mean[i]==null) return null; let s = 0;
  for(let j=i-p+1;j<=i;j++) s += (vals[j]-mean[i])**2; return Math.sqrt(s/p) });
const src = (c, key) => c.map(b => key==='hl2' ? (b.high+b.low)/2 : key==='hlc3' ? (b.high+b.low+b.close)/3 : b[key]);
const toSeries = (c, vals) => { const out = []; for(let i=0;i<c.length;i++) if(vals[i]!=null && isFinite(vals[i])) out.push({time:c[i].time, value:vals[i]}); return out };
const rsiCalc = (vals, p) => { const g = [null], l = [null];
  for(let i=1;i<vals.length;i++){ const d = vals[i]-vals[i-1]; g.push(Math.max(d,0)); l.push(Math.max(-d,0)) }
  const ag = rma(g.slice(1),p), al = rma(l.slice(1),p);
  return [null, ...ag.map((a,i) => a==null ? null : al[i]===0 ? 100 : 100 - 100/(1 + a/al[i]))] };
const trueRange = c => c.map((b,i) => i===0 ? b.high-b.low : Math.max(b.high-b.low, Math.abs(b.high-c[i-1].close), Math.abs(b.low-c[i-1].close)));

const wma = (vals, p) => vals.map((_, i) => { if(i < p-1) return null; let s = 0, w = 0; for(let j = 0; j < p; j++){ const v = vals[i-j]; if(v == null) return null; s += v*(p-j); w += p-j } return s/w });
const hma = (vals, p) => { const h = Math.max(1, Math.round(p/2)), q = Math.max(1, Math.round(Math.sqrt(p))); const a = wma(vals, h), b = wma(vals, p); return wma(a.map((x,i) => x == null || b[i] == null ? null : 2*x - b[i]), q) };
const maBy = (type, v, p) => type === 'EMA' ? ema(v,p) : type === 'WMA' ? wma(v,p) : type === 'HMA' ? hma(v,p) : type === 'RMA' ? rma(v,p) : sma(v,p);
const hiN = (c, i, n, k='high') => { let m = -Infinity; for(let j = Math.max(0, i-n+1); j <= i; j++) m = Math.max(m, c[j][k]); return m };
const loN = (c, i, n, k='low') => { let m = Infinity; for(let j = Math.max(0, i-n+1); j <= i; j++) m = Math.min(m, c[j][k]); return m };

const colorBars = (arr, upFn) => arr.map((d, i, a) => ({...d, color: upFn(d, i, a) ? U(.6) : D(.6)}));
/* 지표의 오름/내림 색은 차트 캔들 색(경계선)을 따라가요 */
const U = a => { const S = LC.chartStyle ? LC.chartStyle.get() : null; return S ? LC.color.mkColor(LC.color.parseColor(S.borderVisible ? S.borderUp : S.upColor).hex, a) : `rgba(91,156,246,${a})` };
const D = a => { const S = LC.chartStyle ? LC.chartStyle.get() : null; return S ? LC.color.mkColor(LC.color.parseColor(S.borderVisible ? S.borderDown : S.downColor).hex, a) : `rgba(209,212,220,${a})` };
/* VWT 설정 묶음 [기간, 배수]과 색 묶음 */
const VWT_PRE = { '빠르게':[50, 1.2], '기본':[100, 1.5], '느리게':[200, 2] };
const vwtCols = (p, st) => p.theme === '클래식' ? ['#26a69a', '#ef5350'] : p.theme === '차트색' ? [U(1), D(1)]
  : p.theme === '직접' ? [(st && st.opts && st.opts.bull) || '#00ffbb', (st && st.opts && st.opts.bear) || '#ff1744'] : ['#00ffbb', '#ff1744'];
/* 매물대 계산: 봉마다 거래량을 그 봉이 걸친 가격 줄에 폭만큼 나눠 담아요. 가장 많은 줄이 POC, POC에서 양옆으로 넓혀 거래량 va%를 담는 구간이 가치 영역 */
const vpCalc = (s, rows, va) => { const R = Math.max(5, Math.min(200, Math.round(+rows) || 28)); if(!s || !s.length) return null;
  let hi = -Infinity, lo = Infinity; s.forEach(b => { if(b.high > hi) hi = b.high; if(b.low < lo) lo = b.low }); if(!(hi > lo)) return null;
  const h = (hi - lo)/R, up = new Array(R).fill(0), dn = new Array(R).fill(0);
  s.forEach(b => { const A = b.close >= b.open ? up : dn, rg = b.high - b.low, vo = b.volume || 0;
    if(!(rg > 0)){ A[Math.max(0, Math.min(R-1, Math.floor((b.close - lo)/h)))] += vo; return }
    const r0 = Math.max(0, Math.floor((b.low - lo)/h)), r1 = Math.min(R-1, Math.floor((b.high - lo)/h));
    for(let r = r0; r <= r1; r++){ const ov = Math.min(b.high, lo + (r+1)*h) - Math.max(b.low, lo + r*h); if(ov > 0) A[r] += vo*ov/rg } });
  const tot = up.map((u, i) => u + dn[i]), all = tot.reduce((a, b) => a + b, 0); let poc = 0; tot.forEach((v, i) => { if(v > tot[poc]) poc = i });
  let a = poc, z = poc, sum = tot[poc]; const need = all*Math.min(100, Math.max(1, +va || 60))/100;
  while(sum < need && (a > 0 || z < R-1)){ const da = a > 0 ? tot[a-1] : -1, dz = z < R-1 ? tot[z+1] : -1; if(dz >= da){ z++; sum += tot[z] } else { a--; sum += tot[a] } }
  return { t0: s[0].time, t1: s[s.length-1].time, lo, hi, h, R, up, dn, tot, poc, pp: lo + (poc + .5)*h, a, z, vaLo: lo + a*h, vaHi: lo + (z+1)*h } };
LC.vpCalc = vpCalc;
const DEFS = {
  VOL:{ label:'거래량', overlay:true, params:{}, series:[{key:'v', type:'hist', scale:'vol'}],
    calc:c => ({ v: c.map(b => ({time:b.time, value:b.volume, color: b.close>=b.open ? U(.45) : D(.45)})) }) },
  MA:{ label:'이동평균선', overlay:true, params:{period:20, type:'SMA', source:'close'}, colors:['#f0b90b'], series:[{key:'m', type:'line'}],
    title:p => `${p.type} ${p.period}`,
    calc:(c,p) => { const v = src(c,p.source); return { m: toSeries(c, maBy(p.type, v, +p.period)) } } },
  MAS:{ label:'이동평균선 묶음', overlay:true, params:{source:'close', t1:'SMA', p1:7, t2:'SMA', p2:25, t3:'SMA', p3:99, t4:'EMA', p4:0, t5:'SMA', p5:0, t6:'SMA', p6:0, t7:'SMA', p7:0, t8:'SMA', p8:0}, colors:['#f0b90b', '#e05bd6', '#5b9cf6', '#ff9f43', '#2ec4b6', '#c38bff', '#f0616d', '#9aa4b2'], series:[{key:'m1',type:'line',name:'1번'},{key:'m2',type:'line',name:'2번'},{key:'m3',type:'line',name:'3번'},{key:'m4',type:'line',name:'4번'},{key:'m5',type:'line',name:'5번'},{key:'m6',type:'line',name:'6번'},{key:'m7',type:'line',name:'7번'},{key:'m8',type:'line',name:'8번'}],
    /* 기간을 0으로 두면 그 줄은 꺼져요. 한 지표에 최대 8줄 */
    title:p => 'MA ' + [1,2,3,4,5,6,7,8].filter(i => +p['p'+i] > 0).map(i => (p['t'+i] !== 'SMA' ? p['t'+i][0] : '') + p['p'+i]).join(' '),
    calc:(c,p) => { const v = src(c,p.source), o = {}; for(let i = 1; i <= 8; i++) o['m'+i] = +p['p'+i] > 0 ? toSeries(c, maBy(p['t'+i], v, +p['p'+i])) : []; return o } },
  RIBBON:{ label:'이동평균 리본 (EMA 20·50·100·200)', overlay:true, params:{}, colors:['#f0b90b','#ff9f43','#e05bd6','#5b9cf6'],
    series:[{key:'a',type:'line',name:'EMA 20'},{key:'b',type:'line',name:'EMA 50'},{key:'c',type:'line',name:'EMA 100'},{key:'d',type:'line',name:'EMA 200'}], title:()=>'EMA 20 50 100 200',
    calc:c => { const v = src(c,'close'); return { a:toSeries(c,ema(v,20)), b:toSeries(c,ema(v,50)), c:toSeries(c,ema(v,100)), d:toSeries(c,ema(v,200)) } } },
  KC:{ label:'켈트너 채널', overlay:true, params:{period:20, mult:2}, colors:['#2ec4b6','#8aa0b8','#2ec4b6'], series:[{key:'u',type:'line',name:'위'},{key:'m',type:'line',dash:true,name:'중심'},{key:'l',type:'line',name:'아래'}],
    fill:{kind:'between', a:'u', b:'l', color:'rgba(46,196,182,0.07)'}, title:p=>`KC ${p.period} ${p.mult}`,
    calc:(c,p) => { const m = ema(src(c,'close'), +p.period), a = rma(trueRange(c), +p.period);
      return { m:toSeries(c,m), u:toSeries(c,m.map((x,i)=>x==null||a[i]==null?null:x+p.mult*a[i])), l:toSeries(c,m.map((x,i)=>x==null||a[i]==null?null:x-p.mult*a[i])) } } },
  DC:{ label:'돈치안 채널', overlay:true, params:{period:20}, colors:['#5b9cf6','#8aa0b8','#5b9cf6'], series:[{key:'u',type:'line',name:'최고'},{key:'m',type:'line',dash:true,name:'중간'},{key:'l',type:'line',name:'최저'}],
    fill:{kind:'between', a:'u', b:'l', color:'rgba(91,156,246,0.06)'}, title:p=>`DC ${p.period}`,
    calc:(c,p) => { const n = +p.period, u = c.map((b,i) => i < n-1 ? null : hiN(c,i,n)), l = c.map((b,i) => i < n-1 ? null : loN(c,i,n));
      return { u:toSeries(c,u), l:toSeries(c,l), m:toSeries(c,u.map((x,i)=>x==null?null:(x+l[i])/2)) } } },
  ENV:{ label:'엔벨로프', overlay:true, params:{period:20, pct:2}, colors:['#ff9f43','#8aa0b8','#ff9f43'], series:[{key:'u',type:'line',name:'위'},{key:'m',type:'line',dash:true,name:'중심'},{key:'l',type:'line',name:'아래'}],
    title:p=>`ENV ${p.period} ${p.pct}%`, calc:(c,p) => { const m = sma(src(c,'close'), +p.period);
      return { m:toSeries(c,m), u:toSeries(c,m.map(x=>x==null?null:x*(1+p.pct/100))), l:toSeries(c,m.map(x=>x==null?null:x*(1-p.pct/100))) } } },
  ICHI:{ label:'일목균형표', overlay:true, params:{conv:9, base:26, span:52, disp:26}, colors:['#5b9cf6',D(1),U(1),'#f0a33b','#b38cff','#4caf50','#ef5350'],
    series:[{key:'t',type:'line',name:'전환선'},{key:'k',type:'line',name:'기준선'},{key:'a',type:'line',name:'선행 스팬 A'},{key:'b',type:'line',name:'선행 스팬 B'},{key:'g',type:'line',name:'래깅 스팬'},
            {key:'ku',type:'line',name:'구름 윗선',hide:1},{key:'kl',type:'line',name:'구름 아랫선',hide:1}],
    fill:{kind:'between', a:'a', b:'b', color:U(0.12), color2:D(0.12), name:'구름 채우기 (상승 / 하락)'}, title:p=>`일목 ${p.conv} ${p.base} ${p.span} ${p.disp}`,
    calc:(c,p) => { const mid = (i,n) => (hiN(c,i,n)+loN(c,i,n))/2, n = c.length, d = +p.disp, step = n > 1 ? c[n-1].time - c[n-2].time : 60;
      const T = i => i < n ? c[i].time : c[n-1].time + (i-n+1)*step;
      const t = [], k = [], a = [], b = [], g = [];
      for(let i = 0; i < n; i++){ const tv = i >= +p.conv-1 ? mid(i,+p.conv) : null, kv = i >= +p.base-1 ? mid(i,+p.base) : null;
        if(tv != null) t.push({time:c[i].time, value:tv}); if(kv != null) k.push({time:c[i].time, value:kv});
        if(tv != null && kv != null && i+d-1 >= 0){ a.push({time:T(i+d-1), value:(tv+kv)/2}) }
        if(i >= +p.span-1) b.push({time:T(i+d-1), value:mid(i,+p.span)});
        if(i-d+1 >= 0) g.push({time:c[i-d+1].time, value:c[i].close}) }
      const bt = new Set(b.map(x=>x.time)); const a2 = a.filter(x=>bt.has(x.time)), at = new Set(a2.map(x=>x.time));
      const b2 = b.filter(x=>at.has(x.time));
      return { t, k, a:a2, b:b2, g, ku:a2.map((x, i) => ({time:x.time, value:Math.max(x.value, b2[i].value)})), kl:a2.map((x, i) => ({time:x.time, value:Math.min(x.value, b2[i].value)})) } } },
  PSAR:{ label:'파라볼릭 SAR', overlay:true, params:{start:0.02, inc:0.02, max:0.2}, colors:['#f0b90b'], series:[{key:'s',type:'dots',name:'SAR'}], title:p=>`SAR ${p.start} ${p.inc} ${p.max}`,
    calc:(c,p) => { if(c.length < 3) return {s:[]}; let up = c[1].close >= c[0].close, af = +p.start, ep = up ? c[0].high : c[0].low, sar = up ? c[0].low : c[0].high; const out = [];
      for(let i = 1; i < c.length; i++){ const b = c[i]; sar = sar + af*(ep - sar);
        if(up){ sar = Math.min(sar, c[i-1].low, c[Math.max(0,i-2)].low); if(b.low < sar){ up = false; sar = ep; ep = b.low; af = +p.start } else if(b.high > ep){ ep = b.high; af = Math.min(af + +p.inc, +p.max) } }
        else { sar = Math.max(sar, c[i-1].high, c[Math.max(0,i-2)].high); if(b.high > sar){ up = true; sar = ep; ep = b.high; af = +p.start } else if(b.low < ep){ ep = b.low; af = Math.min(af + +p.inc, +p.max) } }
        out.push({time:b.time, value:sar, color: up ? U(1) : D(1)}) } return { s:out } } },
  PIVOT:{ label:'피벗 포인트 (일간)', overlay:true, params:{}, colors:['#f0b90b',D(1),D(1),U(1),U(1)],
    series:[{key:'p',type:'step',name:'P'},{key:'r1',type:'step',name:'R1'},{key:'r2',type:'step',name:'R2'},{key:'s1',type:'step',name:'S1'},{key:'s2',type:'step',name:'S2'}], title:()=>'Pivot (일간)',
    calc:c => { const o = {p:[],r1:[],r2:[],s1:[],s2:[]}; let day = -1, H = -Infinity, Lo = Infinity, C = null, cur = null;
      c.forEach(b => { const d = Math.floor((b.time+9*3600)/86400); if(d !== day){ if(C != null){ const P = (H+Lo+C)/3; cur = {p:P, r1:2*P-Lo, s1:2*P-H, r2:P+(H-Lo), s2:P-(H-Lo)} } day = d; H = -Infinity; Lo = Infinity }
        H = Math.max(H, b.high); Lo = Math.min(Lo, b.low); C = b.close; if(cur) Object.keys(o).forEach(k => o[k].push({time:b.time, value:cur[k]})) }); return o } },
  BB:{ label:'볼린저 밴드', overlay:true, params:{period:20, mult:2}, colors:['#5b9cf6','#8aa0b8','#5b9cf6'],
    series:[{key:'u',type:'line',name:'위 밴드'},{key:'m',type:'line',dash:true,name:'중심선'},{key:'l',type:'line',name:'아래 밴드'}], fill:{kind:'between', a:'u', b:'l', color:'rgba(91,156,246,0.08)'}, title:p=>`BB ${p.period} ${p.mult}`,
    calc:(c,p) => { const v = src(c,'close'), m = sma(v,+p.period), sd = stdev(v,+p.period,m);
      return { m:toSeries(c,m), u:toSeries(c,m.map((x,i)=>x==null?null:x+p.mult*sd[i])), l:toSeries(c,m.map((x,i)=>x==null?null:x-p.mult*sd[i])) } } },
  VWAP:{ label:'VWAP (일간)', overlay:true, params:{}, colors:['#e05bd6'], series:[{key:'v',type:'line'}], title:()=>'VWAP',
    calc:c => { let day = -1, pv = 0, vv = 0; return { v: c.map(b => { const d = Math.floor(b.time/86400);
      if(d!==day){ day = d; pv = 0; vv = 0 } const tp = (b.high+b.low+b.close)/3; pv += tp*b.volume; vv += b.volume;
      return {time:b.time, value: vv ? pv/vv : tp} }) } } },
  ST:{ label:'슈퍼트렌드', overlay:true, params:{period:10, mult:3}, colors:[U(1),D(1)], series:[{key:'s',type:'line'}], title:p=>`ST ${p.period} ${p.mult}`,
    calc:(c,p) => { const atr = rma(trueRange(c), +p.period); let up=null, dn=null, trend=1; const out = [];
      c.forEach((b,i) => { if(atr[i]==null) return; const hl = (b.high+b.low)/2;
        let nu = hl - p.mult*atr[i], nd = hl + p.mult*atr[i]; const pc = i ? c[i-1].close : b.close;
        if(up!=null && pc > up) nu = Math.max(nu, up); if(dn!=null && pc < dn) nd = Math.min(nd, dn);
        if(trend===1 && b.close < (up ?? nu)) trend = -1; else if(trend===-1 && b.close > (dn ?? nd)) trend = 1;
        up = nu; dn = nd; out.push({time:b.time, value: trend===1 ? up : dn, color: trend===1 ? U(1) : D(1)}) });
      return { s: out } },
    alert:(r, p, c) => { const s = r.s, n = s.length, m = c.length; if(n < 3 || m < 3) return null; const up = k => s[n-k].value < c[m-k].close;
      return up(2) !== up(3) ? { t: s[n-2].time, up: up(2), msg: up(2) ? '슈퍼트렌드가 상승으로 바뀌었어요' : '슈퍼트렌드가 하락으로 바뀌었어요' } : null } },
  RSI:{ label:'RSI', overlay:false, params:{period:14, ma:14}, colors:['#b38cff','#f0b90b'], series:[{key:'r',type:'line',name:'RSI'},{key:'m',type:'line',name:'RSI 이동평균'}], levels:[70,50,30],
    fill:{kind:'levels', a:0, b:2, color:'rgba(126,87,194,0.10)'}, title:p=>`RSI ${p.period}${+p.ma ? ' · MA ' + p.ma : ''}`,
    calc:(c,p) => { const r = rsiCalc(src(c,'close'), +p.period); return { r: toSeries(c, r), m: +p.ma > 0 ? toSeries(c, smaN(r, +p.ma)) : [] } },
    alert:(r) => { const s = r.r, n = s.length; if(n < 3) return null; const a = s[n-3].value, b = s[n-2].value, t = s[n-2].time;
      if(a < 70 && b >= 70) return { t, up:true, msg:`RSI ${b.toFixed(1)} · 과매수 구간(70) 진입` }; if(a > 30 && b <= 30) return { t, up:false, msg:`RSI ${b.toFixed(1)} · 과매도 구간(30) 진입` };
      if(a >= 70 && b < 70) return { t, up:false, msg:`RSI ${b.toFixed(1)} · 과매수 구간에서 내려왔어요` }; if(a <= 30 && b > 30) return { t, up:true, msg:`RSI ${b.toFixed(1)} · 과매도 구간에서 올라왔어요` }; return null } },
  VWT:{ label:'거래량 가중 추세 (VWT)', overlay:true, params:{period:100, mult:1.5, preset:'직접', theme:'네온'},
    selects:{ preset:['직접','빠르게','기본','느리게'], theme:['네온','클래식','차트색','직접'] },
    colors:['#00ffbb','#00ffbb','#00ffbb','#00ffbb','#00ffbb'],
    ver:2, migrate:st => { if(st.plots[1]) st.plots[1].visible = false; if(st.plots[2]) st.plots[2].visible = false; if(st.plots[0]) st.plots[0].width = 2.5 },   /* 예전 저장값: 바깥 띠 선을 숨겨 깔끔하게 */
    series:[{key:'m',type:'line',name:'VWMA 선',w:2.5,trend:1},{key:'u',type:'line',name:'위 띠',trend:1,hide:1},{key:'l',type:'line',name:'아래 띠',trend:1,hide:1},
            {key:'um',type:'line',name:'위 중간선',dash:1,trend:1,hide:1},{key:'lm',type:'line',name:'아래 중간선',dash:1,trend:1,hide:1}],
    opts:[{k:'bull',t:'color',label:'상승 색 (색 묶음이 직접일 때)',v:'#00ffbb'},{k:'bear',t:'color',label:'하락 색 (색 묶음이 직접일 때)',v:'#ff1744'},
          {k:'glow',t:'bool',label:'네온 빛',v:true},{k:'rib',t:'bool',label:'변동성 리본 (띠 채우기)',v:true},{k:'tr',t:'num',label:'띠 투명도 (0 진하게 ~ 100 안 보임)',v:90},{k:'bars',t:'bool',label:'캔들을 추세 색으로 칠하기',v:false}],
    fill:{kind:'vwt', key:'_vwt', hideUi:true}, title:p=>{ const r = VWT_PRE[p.preset]; return `VWT ${r ? r[0] : p.period} ${r ? r[1] : p.mult}` },
    /* 거래량 가중 이동평균(VWMA)에 ATR 폭의 띠를 둘러요. 종가가 위 띠를 넘으면 상승, 아래 띠를 깨면 하락으로 바뀌고 그 사이에선 앞 추세를 이어가요 */
    calc:(c,p,st) => { const r = VWT_PRE[p.preset], n = Math.max(2, Math.round(+(r ? r[0] : p.period) || 100)), k = +(r ? r[1] : p.mult) || 1.5;
      const [bu, be] = vwtCols(p, st), atr = rma(trueRange(c), n), fade = (x, a) => LC.color.mkColor(LC.color.parseColor(x).hex, a);
      const fu = [fade(bu, .8), fade(be, .8)], fm = [fade(bu, .5), fade(be, .5)];
      let pv = 0, vv = 0, tr = 0; const o = { m:[], u:[], l:[], um:[], lm:[], _vwt:[] };
      c.forEach((b, i) => { pv += b.close*b.volume; vv += b.volume; if(i >= n){ pv -= c[i-n].close*c[i-n].volume; vv -= c[i-n].volume }
        if(i < n-1 || atr[i] == null) return; const w = vv > 0 ? pv/vv : b.close, a = k*atr[i], hi = w + a, lo = w - a;
        if(b.close > hi) tr = 1; else if(b.close < lo) tr = -1; else if(!tr) tr = b.close >= w ? 1 : -1;
        const j = tr > 0 ? 0 : 1, t = b.time;
        o.m.push({time:t, value:w, color: j ? be : bu}); o.u.push({time:t, value:hi, color:fu[j]}); o.l.push({time:t, value:lo, color:fu[j]});
        o.um.push({time:t, value:w + a/2, color:fm[j]}); o.lm.push({time:t, value:w - a/2, color:fm[j]});
        o._vwt.push({time:t, m:w, u:hi, l:lo, um:w + a/2, lm:w - a/2, t:tr}) });
      o._vwt.cols = [bu, be]; return o },
    alert:(r) => { const V = r._vwt, n = V.length; if(n < 3 || V[n-2].t === V[n-3].t) return null; const up = V[n-2].t > 0;
      return { t: V[n-2].time, up, msg: up ? 'VWT 추세가 상승(위 띠 돌파)으로 바뀌었어요' : 'VWT 추세가 하락(아래 띠 이탈)으로 바뀌었어요' } } },
  VP:{ label:'매물대 (고정 범위)', overlay:true, params:{bars:180, rows:28, va:60}, colors:['#ffd400'], width:1,
    series:[{key:'poc',type:'line',name:'POC 선'}],
    opts:[{k:'vaUp',t:'color',label:'가치 영역 상승',v:'rgba(0,200,160,0.55)'},{k:'vaDn',t:'color',label:'가치 영역 하락',v:'rgba(255,82,82,0.55)'},
          {k:'up',t:'color',label:'상승 거래량 (가치 영역 밖)',v:'rgba(0,200,160,0.2)'},{k:'dn',t:'color',label:'하락 거래량 (가치 영역 밖)',v:'rgba(255,82,82,0.2)'},
          {k:'lbl',t:'bool',label:'POC 이름표',v:true},{k:'box',t:'bool',label:'범위 상자',v:true},{k:'vaL',t:'bool',label:'가치 영역 위·아래 선',v:true},{k:'right',t:'bool',label:'막대를 범위 오른쪽에 붙이기',v:false},{k:'wid',t:'num',label:'막대 최대 길이 (범위의 %)',v:40}],
    fill:{kind:'vp', key:'_vp', hideUi:true}, title:p=>`매물대 ${p.bars} ${p.rows} ${p.va}%`,
    /* 최근 N개 봉의 거래량을 가격 줄마다 나눠 쌓아요. 봉이 걸친 가격 폭만큼 나눠 담고, 가장 많은 줄이 POC, POC에서 양옆으로 넓혀 거래량 va%를 담는 구간이 가치 영역이에요 */
    calc:(c,p) => { const N = Math.min(c.length, Math.max(10, Math.round(+p.bars) || 180)), s = c.slice(-N), P = vpCalc(s, p.rows, p.va || 60); if(!P) return { poc:[], _vp:null };
      return { poc: P.t1 > P.t0 ? [{time:P.t0, value:P.pp}, {time:P.t1, value:P.pp}] : [{time:P.t1, value:P.pp}], _vp:P } } },
  /* 보이는 구간 매물대: 화면에 보이는 봉만으로 그때그때 다시 쌓아요 (차트를 옮기거나 확대하면 바뀌어요). 막대는 오른쪽 끝에 붙어요 */
  VPVR:{ label:'매물대 (보이는 구간)', overlay:true, params:{rows:32, va:70}, colors:['#ffd400'], width:1,
    series:[{key:'poc',type:'line',name:'POC 선'}],
    opts:[{k:'vaUp',t:'color',label:'가치 영역 상승',v:'rgba(0,200,160,0.45)'},{k:'vaDn',t:'color',label:'가치 영역 하락',v:'rgba(255,82,82,0.45)'},
          {k:'up',t:'color',label:'상승 거래량 (가치 영역 밖)',v:'rgba(0,200,160,0.18)'},{k:'dn',t:'color',label:'하락 거래량 (가치 영역 밖)',v:'rgba(255,82,82,0.18)'},
          {k:'lbl',t:'bool',label:'POC 이름표',v:true},{k:'pocL',t:'bool',label:'POC 가로선',v:true},{k:'vaL',t:'bool',label:'가치 영역 위·아래 선',v:false},{k:'wid',t:'num',label:'막대 최대 길이 (화면 폭의 %)',v:28}],
    fill:{kind:'vp', key:'_vp', vis:true, hideUi:true}, title:p=>`매물대 보이는 구간 ${p.rows} ${p.va}%`,
    calc:() => ({ poc:[], _vp:null }) },
  EW:{ label:'엘리어트 파동', overlay:true, params:{len:5, fib:1}, colors:['rgba(140,150,165,0.55)'], series:[{key:'zz',type:'line',name:'지그재그'}], width:1,
    fill:{kind:'ew', key:'_ew', color:U(1), color2:D(1)}, title:p=>`엘리어트 파동 ${p.len}`,
    /* 고점·저점(앞뒤 len봉 중 가장 높고 낮은 봉)을 이어 지그재그를 만들고, 그 안에서 규칙에 맞는 5파(1~5)와 뒤따르는 조정파(a·b·c)를 찾아요.
       규칙: 2파는 1파 시작점 아래로 안 내려가고, 3파가 1·3·5파 중 가장 짧지 않고, 4파는 1파 끝과 겹치지 않아요 (하락 파동은 반대로) */
    calc:(c,p) => { const n = Math.max(2, Math.round(+p.len)), P = [];
      for(let i = n; i < c.length - n; i++){ let hi = true, lo = true;
        for(let k = i - n; k <= i + n; k++){ if(k === i) continue; if(c[k].high > c[i].high) hi = false; if(c[k].low < c[i].low) lo = false }
        const add = (t, price) => { const L = P[P.length - 1]; if(L && L.t === t){ if(t > 0 ? price > L.p : price < L.p){ L.p = price; L.i = i } return } P.push({ t, p:price, i }) };
        if(hi) add(1, c[i].high); if(lo) add(-1, c[i].low) }
      const zz = P.map(x => ({ time:c[x.i].time, value:x.p })), waves = [];
      for(let k = 0; k + 5 < P.length; k++){ const q = P.slice(k, k + 6), s = q[0].t < 0 ? 1 : -1, v = q.map(x => x.p * s);
        if(q[1].t !== s) continue;
        const w1 = v[1] - v[0], w3 = v[3] - v[2], w5 = v[5] - v[4];
        if(!(w1 > 0 && w3 > 0 && w5 > 0 && v[2] > v[0] && v[3] > v[1] && v[4] > v[1] && v[5] > v[3] && w3 >= Math.min(w1, w5))) continue;
        const pts = q.map((x, j) => ({ time:c[x.i].time, price:x.p, label: j ? String(j) : '' }));
        const r = P.slice(k + 6, k + 9), abc = [];
        if(r.length && r[0].p * s < v[5]) r.forEach((x, j) => { if(j === 1 && x.p * s > v[5]) return; abc.push({ time:c[x.i].time, price:x.p, label:'abc'[j] }) });
        waves.push({ bull: s > 0, pts, abc }); k += 4 + abc.length }
      const last = waves[waves.length - 1], fibs = [];
      if(last && +p.fib){ const a = last.pts[0].price, b = last.pts[5].price; [0.5, 0.618, 0.764, 0.854].forEach(f => fibs.push({ f, p: b - (b - a) * f })) }
      return { zz, _ew:{ waves, fibs, from: last ? last.pts[5].time : null } } } },
  MACD:{ label:'MACD', overlay:false, params:{fast:12, slow:26, signal:9}, colors:['#5b9cf6','#f0a33b','#888'],
    series:[{key:'m',type:'line',name:'MACD'},{key:'s',type:'line',name:'시그널'},{key:'h',type:'hist',name:'히스토그램'}], levels:[0], title:p=>`MACD ${p.fast} ${p.slow} ${p.signal}`,
    calc:(c,p) => { const v = src(c,'close'), f = ema(v,+p.fast), s = ema(v,+p.slow);
      const m = f.map((x,i) => x==null || s[i]==null ? null : x - s[i]);
      const sig = ema(m, +p.signal);
      const h = m.map((x,i) => x==null || sig[i]==null ? null : x - sig[i]);
      return { m:toSeries(c,m), s:toSeries(c,sig), h: toSeries(c,h).map((d,i,a) => ({...d, color: d.value>=0 ? (i && a[i-1].value>d.value ? U(.45) : U(1)) : (i && a[i-1].value<d.value ? D(.45) : D(1))})) } } },
  STOCHRSI:{ label:'스토캐스틱 RSI', overlay:false, params:{rsi:14, stoch:14, k:3, d:3}, colors:['#5b9cf6','#f0a33b'],
    series:[{key:'k',type:'line',name:'%K'},{key:'d',type:'line',name:'%D'}], levels:[80,20], fill:{kind:'levels', a:0, b:1, color:'rgba(91,156,246,0.07)'}, title:p=>`StochRSI ${p.rsi} ${p.stoch}`,
    calc:(c,p) => { const r = rsiCalc(src(c,'close'), +p.rsi);
      const st = r.map((x,i) => { if(x==null || i < +p.stoch-1) return null; const w = r.slice(i-p.stoch+1, i+1); if(w.some(v=>v==null)) return null;
        const lo = Math.min(...w), hi = Math.max(...w); return hi===lo ? 0 : (x-lo)/(hi-lo)*100 });
      const k = smaN(st, +p.k), d = smaN(k, +p.d);
      return { k:toSeries(c,k), d:toSeries(c,d) } } },
  ADX:{ label:'ADX / DMI', overlay:false, params:{period:14}, colors:['#f0b90b',U(1),D(1)], series:[{key:'a',type:'line',name:'ADX'},{key:'p',type:'line',name:'+DI'},{key:'m',type:'line',name:'−DI'}], levels:[25], title:p=>`ADX ${p.period}`,
    calc:(c,p) => { const n = +p.period, pd = [0], md = [0];
      for(let i = 1; i < c.length; i++){ const u = c[i].high - c[i-1].high, d = c[i-1].low - c[i].low; pd.push(u > d && u > 0 ? u : 0); md.push(d > u && d > 0 ? d : 0) }
      const tr = rma(trueRange(c), n), P = rma(pd, n), M = rma(md, n);
      const pi = P.map((x,i) => x==null||!tr[i] ? null : 100*x/tr[i]), mi = M.map((x,i) => x==null||!tr[i] ? null : 100*x/tr[i]);
      const dx = pi.map((x,i) => x==null||mi[i]==null||x+mi[i]===0 ? null : 100*Math.abs(x-mi[i])/(x+mi[i]));
      return { a:toSeries(c, rma(dx, n)), p:toSeries(c, pi), m:toSeries(c, mi) } } },
  STOCH:{ label:'스토캐스틱', overlay:false, params:{k:14, smooth:3, d:3}, colors:['#5b9cf6','#f0a33b'], series:[{key:'k',type:'line',name:'%K'},{key:'d',type:'line',name:'%D'}], levels:[80,20],
    fill:{kind:'levels', a:0, b:1, color:'rgba(91,156,246,0.07)'}, title:p=>`Stoch ${p.k} ${p.smooth} ${p.d}`,
    calc:(c,p) => { const raw = c.map((b,i) => { if(i < +p.k-1) return null; const h = hiN(c,i,+p.k), l = loN(c,i,+p.k); return h===l ? 50 : (b.close-l)/(h-l)*100 });
      const k = smaN(raw, +p.smooth), d = smaN(k, +p.d); return { k:toSeries(c,k), d:toSeries(c,d) } } },
  CCI:{ label:'CCI', overlay:false, params:{period:20}, colors:['#2ec4b6'], series:[{key:'c',type:'line'}], levels:[100,0,-100], fill:{kind:'levels', a:0, b:2, color:'rgba(46,196,182,0.07)'}, title:p=>`CCI ${p.period}`,
    calc:(c,p) => { const n = +p.period, tp = src(c,'hlc3'), m = sma(tp, n);
      return { c: toSeries(c, tp.map((x,i) => { if(m[i]==null) return null; let md = 0; for(let j=i-n+1;j<=i;j++) md += Math.abs(tp[j]-m[i]); md /= n; return md ? (x-m[i])/(0.015*md) : 0 })) } } },
  WR:{ label:'윌리엄스 %R', overlay:false, params:{period:14}, colors:['#b38cff'], series:[{key:'w',type:'line'}], levels:[-20,-50,-80], fill:{kind:'levels', a:0, b:2, color:'rgba(126,87,194,0.08)'}, title:p=>`%R ${p.period}`,
    calc:(c,p) => ({ w: toSeries(c, c.map((b,i) => { if(i < +p.period-1) return null; const h = hiN(c,i,+p.period), l = loN(c,i,+p.period); return h===l ? -50 : (h-b.close)/(h-l)*-100 })) }) },
  MFI:{ label:'MFI (자금 흐름 지수)', overlay:false, params:{period:14}, colors:['#ff7aa8'], series:[{key:'m',type:'line'}], levels:[80,20], fill:{kind:'levels', a:0, b:1, color:'rgba(255,122,168,0.07)'}, title:p=>`MFI ${p.period}`,
    calc:(c,p) => { const n = +p.period, tp = src(c,'hlc3');
      return { m: toSeries(c, c.map((b,i) => { if(i < n) return null; let po = 0, ne = 0; for(let j=i-n+1;j<=i;j++){ const f = tp[j]*c[j].volume; if(tp[j] > tp[j-1]) po += f; else if(tp[j] < tp[j-1]) ne += f } return ne ? 100 - 100/(1+po/ne) : 100 })) } } },
  ROC:{ label:'ROC (변화율 %)', overlay:false, params:{period:9}, colors:['#5b9cf6'], series:[{key:'r',type:'line'}], levels:[0], title:p=>`ROC ${p.period}`,
    calc:(c,p) => ({ r: toSeries(c, c.map((b,i) => i < +p.period ? null : (b.close/c[i-p.period].close - 1)*100)) }) },
  MOM:{ label:'모멘텀', overlay:false, params:{period:10}, colors:['#f0a33b'], series:[{key:'m',type:'line'}], levels:[0], title:p=>`MOM ${p.period}`,
    calc:(c,p) => ({ m: toSeries(c, c.map((b,i) => i < +p.period ? null : b.close - c[i-p.period].close)) }) },
  AO:{ label:'오썸 오실레이터', overlay:false, params:{}, colors:[U(1)], series:[{key:'a',type:'hist'}], levels:[0], title:()=>'AO',
    calc:c => { const m = src(c,'hl2'), f = sma(m,5), s = sma(m,34); return { a: colorBars(toSeries(c, f.map((x,i)=>x==null||s[i]==null?null:x-s[i])), (d,i,a) => !i || d.value >= a[i-1].value) } } },
  TRIX:{ label:'TRIX', overlay:false, params:{period:18}, colors:['#e05bd6'], series:[{key:'t',type:'line'}], levels:[0], title:p=>`TRIX ${p.period}`,
    calc:(c,p) => { const e = ema(ema(ema(src(c,'close'),+p.period),+p.period),+p.period); return { t: toSeries(c, e.map((x,i)=>x==null||!e[i-1]?null:(x/e[i-1]-1)*10000)) } } },
  AROON:{ label:'아룬', overlay:false, params:{period:14}, colors:[U(1),D(1)], series:[{key:'u',type:'line',name:'아룬 업'},{key:'d',type:'line',name:'아룬 다운'}], title:p=>`Aroon ${p.period}`,
    calc:(c,p) => { const n = +p.period, u = [], d = []; c.forEach((b,i) => { if(i < n) return; let hi = i, lo = i; for(let j=i-n;j<=i;j++){ if(c[j].high >= c[hi].high) hi = j; if(c[j].low <= c[lo].low) lo = j }
      u.push({time:b.time, value:100*(n-(i-hi))/n}); d.push({time:b.time, value:100*(n-(i-lo))/n}) }); return { u, d } } },
  CHOP:{ label:'초피니스 (횡보 지수)', overlay:false, params:{period:14}, colors:['#8aa0b8'], series:[{key:'c',type:'line'}], levels:[61.8,38.2], fill:{kind:'levels', a:0, b:1, color:'rgba(138,160,184,0.08)'}, title:p=>`CHOP ${p.period}`,
    calc:(c,p) => { const n = +p.period, tr = trueRange(c); return { c: toSeries(c, c.map((b,i) => { if(i < n) return null; let s = 0; for(let j=i-n+1;j<=i;j++) s += tr[j]; const r = hiN(c,i,n)-loN(c,i,n); return r ? 100*Math.log10(s/r)/Math.log10(n) : null })) } } },
  BBW:{ label:'볼린저 밴드 폭', overlay:false, params:{period:20, mult:2}, colors:['#5b9cf6'], series:[{key:'w',type:'line'}], title:p=>`BBW ${p.period}`,
    calc:(c,p) => { const v = src(c,'close'), m = sma(v,+p.period), sd = stdev(v,+p.period,m); return { w: toSeries(c, m.map((x,i)=>x==null?null:2*p.mult*sd[i]/x*100)) } } },
  BBP:{ label:'볼린저 %B', overlay:false, params:{period:20, mult:2}, colors:['#5b9cf6'], series:[{key:'b',type:'line'}], levels:[1,0.5,0], fill:{kind:'levels', a:0, b:2, color:'rgba(91,156,246,0.07)'}, title:p=>`%B ${p.period}`,
    calc:(c,p) => { const v = src(c,'close'), m = sma(v,+p.period), sd = stdev(v,+p.period,m); return { b: toSeries(c, m.map((x,i)=>x==null||!sd[i]?null:(v[i]-(x-p.mult*sd[i]))/(2*p.mult*sd[i]))) } } },
  HV:{ label:'역사적 변동성 (연율 %)', overlay:false, params:{period:20}, colors:['#ff9f43'], series:[{key:'h',type:'line'}], title:p=>`HV ${p.period}`,
    calc:(c,p) => { const r = c.map((b,i) => i ? Math.log(b.close/c[i-1].close) : 0), n = +p.period, per = c.length > 1 ? (c[1].time-c[0].time) : 86400, ann = Math.sqrt(365*86400/per);
      return { h: toSeries(c, r.map((x,i) => { if(i < n) return null; let m = 0; for(let j=i-n+1;j<=i;j++) m += r[j]; m /= n; let s = 0; for(let j=i-n+1;j<=i;j++) s += (r[j]-m)**2; return Math.sqrt(s/(n-1))*ann*100 })) } } },
  CMF:{ label:'차이킨 자금 흐름', overlay:false, params:{period:20}, colors:[U(1)], series:[{key:'c',type:'line'}], levels:[0], title:p=>`CMF ${p.period}`,
    calc:(c,p) => { const n = +p.period, mf = c.map(b => b.high===b.low ? 0 : ((b.close-b.low)-(b.high-b.close))/(b.high-b.low)*b.volume);
      return { c: toSeries(c, c.map((b,i) => { if(i < n-1) return null; let a = 0, v = 0; for(let j=i-n+1;j<=i;j++){ a += mf[j]; v += c[j].volume } return v ? a/v : 0 })) } } },
  VOLMA:{ label:'거래량 + 이동평균', overlay:false, params:{period:20}, colors:['#8aa0b8','#f0b90b'], series:[{key:'v',type:'hist',name:'거래량'},{key:'m',type:'line',name:'이동평균'}], title:p=>`거래량 MA ${p.period}`,
    calc:(c,p) => ({ v: c.map(b => ({time:b.time, value:b.volume, color: b.close>=b.open ? U(.5) : D(.5)})), m: toSeries(c, sma(c.map(b=>b.volume), +p.period)) }) },
  DELTA:{ label:'봉별 체결 델타 (매수−매도)', overlay:false, params:{}, colors:[U(1)], series:[{key:'d',type:'hist'}], levels:[0], title:()=>'Delta',
    calc:c => ({ d: c.filter(b => b.tbv != null).map(b => { const d = 2*b.tbv - b.volume; return {time:b.time, value:d, color: d >= 0 ? U(.6) : D(.6)} }) }) },
  ATR:{ label:'ATR', overlay:false, params:{period:14}, colors:['#ff7aa8'], series:[{key:'a',type:'line'}], title:p=>`ATR ${p.period}`,
    calc:(c,p) => ({ a: toSeries(c, rma(trueRange(c), +p.period)) }) },
  OBV:{ label:'OBV', overlay:false, params:{}, colors:['#2ec4b6'], series:[{key:'o',type:'line'}], title:()=>'OBV',
    calc:c => { let o = 0; return { o: c.map((b,i) => { if(i){ if(b.close>c[i-1].close) o += b.volume; else if(b.close<c[i-1].close) o -= b.volume } return {time:b.time, value:o} }) } } },
  CVD:{ label:'CVD (체결 매수−매도 누적)', overlay:false, params:{reset:'없음'}, colors:['#2ec4b6'], series:[{key:'c',type:'line',name:'누적 CVD'},{key:'d',type:'hist',scale:'cvdd',name:'봉별 델타'}], levels:[0],
    title:p => `CVD${p.reset === '일간' ? ' (일간)' : ''}`,
    /* 봉마다 '시장가 매수 체결량 − 시장가 매도 체결량'(델타)을 막대로, 그 누적을 선으로 보여 줘요 */
    calc:(c,p) => { let cum = 0, day = -1; const cv = [], dv = [];
      c.forEach(b => { if(b.tbv == null) return; const d = 2*b.tbv - b.volume; const dd = Math.floor(b.time/86400);
        if(p.reset === '일간' && dd !== day){ day = dd; cum = 0 } cum += d;
        cv.push({time:b.time, value:cum}); dv.push({time:b.time, value:d, color: d >= 0 ? U(.5) : D(.5)}) });
      return { c:cv, d:dv } } },
  OI:{ label:'미결제약정 (선물)', overlay:false, async:true, futuresOnly:true, params:{}, colors:['#f0b90b'], series:[{key:'o',type:'area'}], title:()=>'Open Interest',
    fetch: async (ctx) => { const per = {'1m':'5m','3m':'5m'}[ctx.tf] || (['5m','15m','30m','1h','2h','4h','6h','12h','1d'].includes(ctx.tf) ? ctx.tf : '1d');
      const rows = await LC.getJSON(`${LC.EP.futures.data}/openInterestHist?symbol=${ctx.sym}&period=${per}&limit=500`);
      return { o: rows.map(r => ({time: Math.floor(r.timestamp/1000), value: +r.sumOpenInterestValue})) } } },
  FUND:{ label:'펀딩비 (%)', overlay:false, async:true, futuresOnly:true, params:{}, colors:['#f0b90b'], series:[{key:'f',type:'hist'}], levels:[0.01], title:()=>'Funding %',
    fetch: async (ctx) => { const rows = await LC.getJSON(`${LC.EP.futures.rest}/fundingRate?symbol=${ctx.sym}&limit=1000`);
      return { f: rows.map(r => { const v = +r.fundingRate*100; return {time: Math.floor(r.fundingTime/1000/60)*60, value:v, color: v >= 0 ? U(.7) : D(.7)} }) } } },
  TAKER:{ label:'테이커 매수/매도 비율 (선물)', overlay:false, async:true, futuresOnly:true, params:{}, colors:['#2ec4b6'], series:[{key:'r',type:'line'}], levels:[1], title:()=>'Taker Buy/Sell',
    fetch: async (ctx) => { const per = {'1m':'5m','3m':'5m'}[ctx.tf] || (['5m','15m','30m','1h','2h','4h','6h','12h','1d'].includes(ctx.tf) ? ctx.tf : '1d');
      const rows = await LC.getJSON(`${LC.EP.futures.data}/takerlongshortRatio?symbol=${ctx.sym}&period=${per}&limit=500`);
      return { r: rows.map(r => ({time: Math.floor(r.timestamp/1000), value: +r.buySellRatio})) } } },
  TOPLSR:{ label:'상위 트레이더 롱/숏 (포지션)', overlay:false, async:true, futuresOnly:true, params:{}, colors:['#b38cff'], series:[{key:'r',type:'line'}], levels:[1], title:()=>'Top Trader L/S',
    fetch: async (ctx) => { const per = {'1m':'5m','3m':'5m'}[ctx.tf] || (['5m','15m','30m','1h','2h','4h','6h','12h','1d'].includes(ctx.tf) ? ctx.tf : '1d');
      const rows = await LC.getJSON(`${LC.EP.futures.data}/topLongShortPositionRatio?symbol=${ctx.sym}&period=${per}&limit=500`);
      return { r: rows.map(r => ({time: Math.floor(r.timestamp/1000), value: +r.longShortRatio})) } } },
  LSR:{ label:'롱/숏 비율 (선물)', overlay:false, async:true, futuresOnly:true, params:{}, colors:[U(1)], series:[{key:'r',type:'line'}], levels:[1], title:()=>'Long/Short 계정 비율',
    fetch: async (ctx) => { const per = {'1m':'5m','3m':'5m'}[ctx.tf] || (['5m','15m','30m','1h','2h','4h','6h','12h','1d'].includes(ctx.tf) ? ctx.tf : '1d');
      const rows = await LC.getJSON(`${LC.EP.futures.data}/globalLongShortAccountRatio?symbol=${ctx.sym}&period=${per}&limit=500`);
      return { r: rows.map(r => ({time: Math.floor(r.timestamp/1000), value: +r.longShortRatio})) } } }
};
const PARAM_LABEL = {t1:'1번 종류',p1:'1번 기간 (0=끔)',t2:'2번 종류',p2:'2번 기간 (0=끔)',t3:'3번 종류',p3:'3번 기간 (0=끔)',t4:'4번 종류',p4:'4번 기간 (0=끔)',t5:'5번 종류',p5:'5번 기간 (0=끔)',t6:'6번 종류',p6:'6번 기간 (0=끔)',t7:'7번 종류',p7:'7번 기간 (0=끔)',t8:'8번 종류',p8:'8번 기간 (0=끔)',len:'고점·저점 판단 봉 수',fib:'피보나치 되돌림 (1=표시)',pct:'폭 %', conv:'전환선', base:'기준선', span:'선행스팬 2', disp:'후행 이동', start:'시작', inc:'증가', max:'최대', smooth:'%K 평활',ma:'이동평균 기간 (0이면 끔)', period:'기간', type:'종류', source:'기준값', mult:'배수', fast:'빠른선', slow:'느린선', signal:'시그널', rsi:'RSI 기간', stoch:'스토캐스틱 기간', k:'%K', d:'%D', reset:'누적 초기화'};
/* 분류와 한 줄 설명 (지표 찾기 창) */
const META = {
  VOL:['거래량','봉마다 거래량'], VOLMA:['거래량','거래량과 그 평균'], VWAP:['거래량','하루 동안의 거래량 가중 평균가'], OBV:['거래량','오르면 더하고 내리면 빼는 누적 거래량'], CMF:['거래량','매집·분산 강도'], MFI:['거래량','거래량을 넣은 RSI'],
  MAS:['추세','이동평균선 여러 개를 한 줄로 (최대 8개)'], MA:['추세','SMA·EMA·WMA·HMA·RMA'], RIBBON:['추세','EMA 20·50·100·200 한 번에'], ST:['추세','ATR 기반 추세 따라가기'], VWT:['추세','거래량 가중 이동평균 + ATR 띠, 네온 빛·리본·캔들 색칠'], VP:['거래량','최근 N개 봉의 가격대별 거래량, POC·가치 영역'], VPVR:['거래량','화면에 보이는 봉만으로 그때그때 쌓는 가격대별 거래량 (VPVR)'], ICHI:['추세','전환·기준선과 구름'], EW:['추세','고점·저점으로 1~5파와 a·b·c 조정파 자동 표시'], PSAR:['추세','추세 반전 점'], ADX:['추세','추세 세기와 방향'], AROON:['추세','최근 고점·저점이 얼마나 가까운지'], PIVOT:['추세','전날 고저종으로 만든 지지·저항'],
  RSI:['모멘텀','과매수·과매도 (이동평균 포함)'], STOCH:['모멘텀','기간 내 종가 위치'], STOCHRSI:['모멘텀','RSI의 스토캐스틱'], MACD:['모멘텀','두 EMA 차이와 시그널'], CCI:['모멘텀','평균에서 얼마나 벗어났는지'], WR:['모멘텀','기간 고가 대비 종가 위치'], ROC:['모멘텀','N봉 전 대비 변화율'], MOM:['모멘텀','N봉 전 대비 가격 차'], AO:['모멘텀','5·34 중간값 이동평균 차'], TRIX:['모멘텀','3중 EMA 변화율'],
  BB:['변동성','평균 ± 표준편차 띠'], KC:['변동성','EMA ± ATR 띠'], DC:['변동성','기간 최고·최저 띠'], ENV:['변동성','이동평균 ± 고정 %'], ATR:['변동성','평균 실제 변동폭'], BBW:['변동성','볼린저 밴드 폭 %'], BBP:['변동성','밴드 안 가격 위치'], HV:['변동성','연율로 본 변동성'], CHOP:['변동성','추세장인지 횡보장인지'],
  CVD:['우호 전용','체결 기반 누적 매수−매도'], DELTA:['우호 전용','봉별 체결 매수−매도'],
  OI:['선물 데이터','미결제약정 금액'], LSR:['선물 데이터','전체 계정 롱/숏 비율'], TOPLSR:['선물 데이터','상위 트레이더 포지션 롱/숏'], TAKER:['선물 데이터','시장가 매수/매도 비율'], FUND:['선물 데이터','8시간 펀딩비 기록']
};
Object.assign(PARAM_LABEL, { conv:'전환선', base:'기준선', span:'선행 스팬 B', disp:'래깅 스팬', mult:'ATR 배수', preset:'설정 묶음 (직접이면 위 값)', theme:'색 묶음', bars:'봉 개수', rows:'가격 줄 수', va:'가치 영역 거래량 %' });
Object.entries(META).forEach(([k, [cat, desc]]) => { if(DEFS[k]){ DEFS[k].cat = cat; DEFS[k].desc = desc } });
LC.IND = { DEFS, META, PARAM_LABEL, sma, ema, smaN, rsiCalc };
})();
