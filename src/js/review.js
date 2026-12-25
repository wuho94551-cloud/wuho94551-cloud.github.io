/* 지난 신호 복기: 끝난 신호를 누르면 차트를 그 신호가 난 때로 되돌려요. 신호 봉까지만 보이고, 한 봉씩 넘기거나 재생하면서 그 뒤에 어떻게 됐는지 따라가요.
   그때 봉만 따로 받아서 띄우고(js/chartview.js의 fetchWin), 지표는 그 봉까지만 가지고 계산해요. 지표가 쓰는 다른 시간봉과 비트코인 자료도 그때 것으로 받아요(js/ind4.js의 hist).
   복기하기 전의 차트(종목 · 시간봉)는 기억해 두었다가 끝내면 그대로 돌려놔요.
   신호 x = { src 스캐너, s 코인, tf 시간봉, d 방향, t0 신호 봉, t 끝난 봉(초), e 진입, rk 1R 폭, R 결과(수수료 뺌), nm 종류, tp 목표(있으면), my 내 설정으로 울린 알림 } */
(() => {
const { esc } = LC, SRC = LC.nowSig.SRC, WARM = 1400, TAIL = 100, MAXW = 6000;   /* 앞에 더 받는 봉(지표가 자리를 잡는 구간. 지난 거래 2,274개로 재 보니 1,400봉이면 모두 성적표와 같았어요) · 끝난 뒤 더 받는 봉 · 한 번에 받는 가장 많은 봉 */
const UPC = '#5b9cf6', DNC = '#f0616d', TFN = Object.fromEntries(LC.TF), sec = tf => LC.TFMS[tf] / 1000;
const nm = s => s.replace(/^1000/, '').replace(/USDT$/, ''), sR = (r, n = 1) => (r >= 0 ? '+' : '−') + Math.abs(r).toFixed(n) + 'R', cls = v => v >= 0 ? 'up' : 'down';
const hm = t => { const d = new Date(t * 1000 + 9 * 36e5), y = d.getUTCFullYear(), P = n => String(n).padStart(2, '0'); return `${y === new Date(Date.now() + 9 * 36e5).getUTCFullYear() ? '' : y % 100 + '년 '}${d.getUTCMonth() + 1}/${d.getUTCDate()} ${P(d.getUTCHours())}:${P(d.getUTCMinutes())}` };   /* 한국 시간 */
const durT = s => { const h = s / 3600; return h < 1 ? '1시간 안에' : h < 48 ? `${Math.round(h)}시간 만에` : `${Math.round(h / 24)}일 만에` };   /* 성적표의 지난 신호 줄과 같은 말 */
/* at(초)까지 보이는 차트를 만들 때 받을 구간. 끝난 봉까지 한 번에 못 담으면 담을 수 있는 데까지만 (다 보면 이어서 받아요) */
const win = (x, tf, at) => { const s = sec(tf), from = Math.floor(at / s) * s - WARM * s; return { from, to: Math.min(Math.max(x.t + sec(x.tf), at) + TAIL * s, from + MAXW * s), at } };
/* 신호가 확정된 때(초) = 신호 봉이 마감된 때. 돌파는 신호 다음 날 시가에 들어가서, t0(들어간 봉)이 열릴 때가 그때예요 */
const sure = x => x.src === 'tb' ? x.t0 : x.t0 + sec(x.tf);
/* 지금 보고 있는 봉 (마지막으로 마감된 봉) */
const cur = v => v.candles[v.replay.idx];
/* 스윕4H 숏이 지금 보고 있는 봉까지 한 번 더 얹었으면 그 가격 (js/ind10.js의 addAt). 4시간봉 마감으로 정해져서, 더 짧은 시간봉으로 봐도 그 마감 때의 종가로 찾아요 */
const addOn = (v, x) => { const s = sec(v.tf), S = sec(x.tf), c = v.candles; if(x.src !== 'sc_bs4' || x.nm !== '추가' || s > S) return null; for(let i = c.findIndex(b => b.time >= x.t0 + S); i >= 0 && i <= v.replay.idx; i++) if((c[i].time + s) % S === 0){ const q = LC.IND.BS4.addAt(x.e, x.rk, c[i].close); if(q) return q.ad } return null };
const R = LC.review = {
  /* L = 같이 넘겨 볼 신호 목록(새것부터), i = 그중 몇 번째, list = 끝내면 다시 열 화면(휴대폰) */
  open(x, L = [x], i = 0, list = null){ const app = LC.app, v = app && app.active; if(!v || !x || !(x.t0 > 0)) return; const old = v._rv; if(v.replay && !old) v.replayExit(true);
    const ts = v.chart.timeScale().options(), V = v._rv = { x, L, i, list: old ? old.list : list, back: old ? old.back : { sym: v.sym, market: v.market, tf: v.tf, bs: ts.barSpacing, ro: ts.rightOffset }, done: false };
    this.start(v, x, x.tf, sure(x)); if(app.isPhone && app.mPn) app.mPanel(false); return V },
  start(v, x, tf, at){ const V = v._rv, z = SRC.find(q => q.id === x.src), key = z && (Array.isArray(z.ind) ? z.ind[x.d < 0 ? 1 : 0] : z.ind);
    v.replayExit(true); v.sym = x.s; v.market = x.m || 'futures'; v.tf = tf; V.tf = tf;
    this.inds(v, x, key, tf);
    v.inds.forEach(i => v.applyIndStyle(i)); v.renderLegendInds(); this.bar(v); v._wp = win(x, tf, at); v.load(); LC.app.syncHeader() },
  /* 그 스캐너의 지표를 스캐너와 똑같은 설정으로 켜요 (성적표는 기본 설정, 울린 알림은 내 설정으로 나온 신호라서). 차트에 이미 같은 설정으로 켜 두었으면 그대로 쓰고, 설정이 다르면 복기하는 동안만 숨겨요 */
  inds(v, x, key, tf){ const D = key && LC.IND.DEFS[key], mine = v.inds.filter(i => i.key === key && !i._tmp), P = D && { ...D.params, ...(x.my && mine[0] ? mine[0].params : {}), ...(x.src === 'sc_u4' ? LC.sigScan.u4.fix : {}) }; this.back(v); let ok = !D;
    mine.forEach(i => { if(i.hidden || (i.style.tfs || []).includes(tf)) return; if(!ok && Object.keys(P).every(k => String(i.params[k]) === String(P[k]))) ok = true; else { i._rvHid = true; i.hidden = true } });
    [...v.inds].forEach(i => { if(i._tmp && (ok || i.key !== key)) this.rm(v, i) }); if(ok) return; const n = v.inds.find(i => i._tmp) || v.addInd(key, null, null, false, true); if(n){ n._tmp = true; n.params = P } },
  back(v){ v.inds.forEach(i => { if(i._rvHid){ i._rvHid = false; i.hidden = false } }) },
  rm(v, ind){ ind.series.forEach(s => v.chart.removeSeries(s)); v.inds = v.inds.filter(i => i !== ind); v.layoutPanes() },
  /* 다른 시간봉으로: 지금 보고 있던 시각 그대로 */
  tf(v, tf){ const V = v._rv, r = v.replay; if(!LC.tfOk(v.market, tf)) return; this.start(v, V.x, tf, r && v._win ? cur(v).time + sec(V.tf) : sure(V.x)) },
  go(v, k){ const V = v._rv, i = V.i + k, x = V.L[i]; if(x) this.open(x, V.L, i) },
  /* 신호 봉은 화면 왼쪽 60% 자리에. 거래가 길면 조금 더 넓게 봐요 */
  view(v){ const V = v._rv, x = V.x, s = sec(v.tf), n = v.replay.idx, ts = v.chart.timeScale(), w = Math.max(70, Math.min(v.box.clientWidth < 600 ? 110 : 200, Math.round((x.t - x.t0) / s * 1.7))); try{ v.chart.priceScale('right').applyOptions({ autoScale: true }) }catch(e){}
    ts.applyOptions({ rightOffset: Math.round(w * .38) }); ts.setVisibleLogicalRange({ from: n - w * .62, to: n + w * .38 }) },
  ready(v){ this.label(v) },
  /* 끝난 봉까지 한 번에. 진입부터 결과까지 한 화면에 보이게 맞춰요 */
  end(v){ const V = v._rv, x = V.x, s = sec(v.tf), over = this.over(v), t = over ? sure(x) : x.t + sec(x.tf), c = v.candles; if(!v.replay || !v._win) return; if(v.replay.timer) v.replayToggle();
    if(c[0].time + 30 * s > t || (c[c.length - 1].time + s < t && t + s < Date.now() / 1000)){ v._wp = win(x, v.tf, t); return v.load().then(() => over || this.fit(v)) }   /* 받아 둔 구간 밖이면 그 구간을 받아요 */
    let i = c.length - 1; while(i > 0 && c[i].time + s > t) i--; if(!over && c[i].time + s < t && i < c.length - 1) i++; v.replayTo(i); over ? this.view(v) : this.fit(v) },
  fit(v){ const V = v._rv, c = v.candles; if(!V || !v.replay) return; const t0 = V.x.t0, b = v.replay.idx; let a = b; while(a > 0 && c[a].time > t0) a--; const w = Math.max(40, b - a), ts = v.chart.timeScale(); ts.applyOptions({ rightOffset: Math.round(w * .3) }); ts.setVisibleLogicalRange({ from: a - w * .35, to: b + w * .3 }) },
  over(v){ const V = v._rv; return !!(v._win && v.replay && cur(v).time + sec(v.tf) >= V.x.t + sec(V.x.tf)) },
  /* 받아 둔 봉을 다 봤을 때: 아직 결과 전이면 이어서 받고, 지금 봉까지 왔으면 멈춰요 */
  more(v){ const V = v._rv, r = v.replay, at = cur(v).time + sec(v.tf); if(at + 2 * sec(v.tf) > Date.now() / 1000 || this.over(v)){ if(r.timer) v.replayToggle(); return LC.toast && LC.toast(this.over(v) ? '여기까지예요. 결과까지 다 봤어요' : '지금 봉까지 다 봤어요', '', 2500) } const play = !!r.timer; v._wp = win(V.x, v.tf, at); v.load().then(() => { if(play && v._rv === V && v.replay) v.replayToggle() }) },
  /* 조작 막대: 윗줄은 어떤 신호인지와 앞뒤 신호로 넘기기, 아랫줄은 재생 */
  /* 막대 높이만큼 차트를 위로 올려요. 휴대폰처럼 좁으면 단추를 키우고 세 줄로 */
  H(v){ const el = v.q('.cv-replay'); return el && !el.hidden && el.offsetHeight ? el.offsetHeight + 8 : 76 },
  fitBar(v){ v.q('.cv-replay').classList.toggle('nar', LC.app.isPhone || v.box.clientWidth < 480); v.box.style.setProperty('--rv', this.H(v) + 'px'); LC.chartx && LC.chartx.layout(v) },
  bar(v){ const V = v._rv, x = V.x, z = SRC.find(q => q.id === x.src), el = v.q('.cv-replay'), H = v.q('.rp-x'), L = x.d > 0, tag = /[롱숏]/.test(x.nm || '') ? esc(x.nm) : `${L ? '롱' : '숏'}${x.nm ? ' ' + esc(x.nm) : ''}`; v.box.classList.add('rv-on'); el.classList.add('rv'); el.hidden = false; H.hidden = false;
    H.innerHTML = `<button data-r="prev" ${V.i + 1 < V.L.length ? '' : 'disabled'} title="더 오래된 신호" aria-label="더 오래된 신호">‹</button><div><b>${esc(nm(x.s))}</b> <span class="${L ? 'up' : 'down'}">${L ? '▲' : '▼'} ${tag}</span> <span class="dim">${z ? esc(z.n) + ' ' : ''}${TFN[x.tf] || x.tf} · ${hm(x.t0)}${V.L.length > 1 ? ` · ${(V.i + 1).toLocaleString()}/${V.L.length.toLocaleString()}` : ''}</span></div><button data-r="next" ${V.i > 0 ? '' : 'disabled'} title="더 새로운 신호" aria-label="더 새로운 신호">›</button>`;
    v.q('.rp-t').hidden = true; v.q('[data-r=end]').hidden = false; v.q('[data-r=exit]').textContent = '끝내기'; this.label(v); this.fitBar(v) },
  /* 지금 보고 있는 봉과, 그 봉 종가로 몇 R인지. 끝난 봉에 닿으면 재생을 멈추고 결과를 보여 줘요 */
  label(v){ const V = v._rv; if(!V) return; const T = v.q('.rp-time'), B = v.q('[data-r=end]'), x = V.x, r = v.replay; v.q('.cv-replay').classList.toggle('wait', !r); if(!r || !v._win){ T.textContent = '그때 봉을 받는 중…'; B.textContent = '결과 보기'; return }
    const b = cur(v), over = this.over(v), s = sec(v.tf), k = Math.max(0, Math.round((b.time + s - Math.ceil(sure(x) / s) * s) / s)), A = addOn(v, x), g = x.rk > 0 ? (b.close - x.e + (A ? b.close - A : 0)) * x.d / x.rk : 0;
    if(over && !V.done){ V.done = true; if(r.timer) v.replayToggle() } if(!over) V.done = false; B.textContent = over ? '처음으로' : '결과 보기';
    T.title = ''; T.innerHTML = over ? `<b class="${cls(x.R)}">결과 ${sR(x.R)}</b> <span class="dim">${durT(x.t - x.t0)} · 수수료 뺌</span>` : `<b class="${cls(g)}">${k ? '' : '진입 '}${sR(g)}</b> <span class="dim">${hm(b.time + s)}${k ? ` · 신호 뒤 ${k}봉` : ' · 신호 봉 마감'}${A ? ' · 한 번 더 얹음' : ''}</span>`; T.title = T.textContent },
  /* 복기 정리. drop = 다른 차트로 가면서, exit = "끝내기"를 눌러 보던 차트로 */
  clean(v){ const V = v._rv; if(!V) return null; v._rv = null; this.back(v); [...v.inds].forEach(i => { if(i._tmp) this.rm(v, i) }); v.inds.forEach(i => v.applyIndStyle(i)); v.renderLegendInds(); v.box.classList.remove('rv-on'); const el = v.q('.cv-replay'); el.classList.remove('rv', 'wait', 'nar'); el.hidden = true; v.q('.rp-x').hidden = true; v.q('.rp-t').hidden = false; v.q('[data-r=end]').hidden = true; v.q('[data-r=exit]').textContent = '실시간으로'; v.chart.timeScale().applyOptions({ rightOffset: V.back.ro }); v._bs1 = V.back.bs; LC.chartx && LC.chartx.layout(v); return V },
  drop(v){ const V = this.clean(v); if(V && v.tf === V.tf){ v.tf = V.back.tf; v.inds.forEach(i => v.applyIndStyle(i)) } },
  exit(v){ const V = v._rv; if(!V) return; const b = V.back; v.replayExit(true); this.clean(v); v.sym = b.sym; v.market = b.market; v.tf = b.tf; v.inds.forEach(i => v.applyIndStyle(i)); v.renderLegendInds(); v.load(); LC.app.syncHeader(); LC.app.save(); if(V.list && LC.app.isPhone) V.list() },
  /* 차트 위에 진입 · 손절 · 목표 칸. 끝난 봉을 지나면 거기까지만 칠하고 결과를 적어요 */
  draw(ctx, d, A){ const v = d.v, V = v && v._rv; if(!V || !v._win || !v.replay) return; const x = V.x, over = this.over(v), s = sec(v.tf), h = d.spacing() / 2, x0 = d.tToX(Math.floor((sure(x) - 1) / s) * s), xe = over ? d.tToX(Math.floor(x.t / s) * s) : null, sl = x.e - x.d * x.rk, ye = d.pToY(x.e), ys = d.pToY(sl), yt = x.tp > 0 ? d.pToY(x.tp) : null; if(x0 == null || ye == null || ys == null) return;
    const l = x0 + h, r = over && xe != null ? Math.max(l + 2, xe + h) : A.w, box = (y, col) => { ctx.globalAlpha = .13; ctx.fillStyle = col; ctx.fillRect(l, Math.min(ye, y), r - l, Math.abs(y - ye)); ctx.globalAlpha = .9; ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(l, y); ctx.lineTo(r, y); ctx.stroke() }, pc = p => LC.fmtPct((p - x.e) / x.e * 100), P = p => LC.fmtN(p, v.prec);
    ctx.save(); ctx.setLineDash([]); box(ys, DNC); if(yt != null) box(yt, UPC); ctx.globalAlpha = 1; ctx.strokeStyle = '#9aa4b2'; ctx.setLineDash([5, 3]); ctx.beginPath(); ctx.moveTo(l, ye); ctx.lineTo(r, ye); ctx.stroke(); ctx.setLineDash([]);
    if(over){ ctx.strokeStyle = x.R >= 0 ? UPC : DNC; ctx.globalAlpha = .7; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(r - h, 0); ctx.lineTo(r - h, A.h); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1; d.label(ctx, `끝 ${sR(x.R)}`, r - h, A.h - 14, x.R >= 0 ? UPC : DNC, '#0b0c0f', r > A.w * .8 ? 'right' : 'left') }
    const tx = Math.min(r, A.w) - 4, up = ys > ye ? 11 : -11; d.label(ctx, `손절 ${P(sl)} (${pc(sl)})`, tx, ys + up, DNC, '#0b0c0f', 'right'); if(yt != null) d.label(ctx, `목표 ${P(x.tp)} (${pc(x.tp)})`, tx, yt - up, UPC, '#0b0c0f', 'right'); d.label(ctx, `진입 ${P(x.e)}`, tx, ye, '#9aa4b2', '#0b0c0f', 'right'); ctx.restore() }
};
LC.overlays = LC.overlays || []; LC.overlays.push({ draw: (ctx, d, A) => R.draw(ctx, d, A) });
})();
