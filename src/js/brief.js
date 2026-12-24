/* 브리핑: 최근 12시간의 큰 움직임과 새로 나온 신호, 많이 오르고 내린 코인, 펀딩 쏠림, 지금 보는 코인의 호가 벽·고래, 오늘 경제 일정, 공포 탐욕을 한 화면에.
   하루 처음 열 때(오전 6시 이후) 한 번 저절로 떠요. 위젯 메뉴에서 언제든 다시 열 수 있고, 제목은 여는 시간에 맞춰 아침 · 낮 · 저녁 · 밤으로 바뀌어요 */
(() => {
const { esc, store, getJSON, fmtBig, fmtPct } = LC;
const kday = () => new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10);          /* 한국 날짜 */
const khour = () => new Date(Date.now() + 9 * 36e5).getUTCHours();
const pctCls = v => v >= 0 ? 'up' : 'down';
/* 여는 시간(한국)에 맞는 이름: [창 제목, 움직임 칸 제목] */
const partOf = h => h >= 5 && h < 11 ? ['아침 브리핑', '밤사이 (최근 12시간)'] : h >= 11 && h < 17 ? ['낮 브리핑', '최근 12시간'] : h >= 17 && h < 22 ? ['저녁 브리핑', '최근 12시간'] : ['밤 브리핑', '최근 12시간'];
/* 신호 칸에 넣을 것: "지금" 탭(js/nowsig.js)이 모은 것 가운데 "오늘 볼 신호"와 최근 12시간에 새로 확정된 신호. 코인마다 하나씩, 아직 진입가 근처인 것부터.
   { o 코인 묶음, x 신호, near 진입가 근처인지, top 오늘 볼 신호인지 } */
const SG_N = 6, sigList = () => { const N = LC.nowSig, now = Date.now() / 1000; return N.collect().L.map(o => { const top = o.g === 0 && !!o.top, x = top ? o.top.x || o.top.line : o.solo ? null : o.L.filter(y => (y.k === 'new' || y.k === 'hold') && !y.cand && now - y.at < 12 * 3600).sort((a, b) => b.at - a.at)[0]; if(!x) return null; const r = N.rNow(x, N.px(x.s, x)); return { o, x, r, top, near: r != null && Math.abs(r) <= N.NEAR } }).filter(Boolean).sort((a, b) => b.top - a.top || !a.o.d - !b.o.d || b.near - a.near || b.o.n - a.o.n || b.x.at - a.x.at) };
const B = LC.brief = {
  partOf, sigList,
  auto(){ /* 하루 한 번 자동으로 */
    if(!store.get('briefAuto', true) || !store.get('tourDone', false) || khour() < 6 || store.get('briefDay', '') === kday()) return;   /* 처음 온 사람은 안내가 먼저 */
    store.set('briefDay', kday()); setTimeout(() => this.open(), 2500);
  },
  async data(){
    const F = LC.EP.futures.rest, v = LC.app && LC.app.v;
    const [tk, pi, b12, e12, fng] = await Promise.all([
      getJSON(`${F}/ticker/24hr`).catch(() => []), getJSON(`${F}/premiumIndex`).catch(() => []),
      getJSON(`${F}/klines?symbol=BTCUSDT&interval=1h&limit=13`).catch(() => []), getJSON(`${F}/klines?symbol=ETHUSDT&interval=1h&limit=13`).catch(() => []),
      getJSON('https://api.alternative.me/fng/?limit=2').catch(() => null)]);
    const night = k => k.length > 1 ? { from:+k[0][1], to:+k[k.length-1][4], hi:Math.max(...k.map(x => +x[2])), lo:Math.min(...k.map(x => +x[3])) } : null;
    const T = tk.filter(x => x.symbol.endsWith('USDT') && +x.quoteVolume > 2e7).map(x => ({ s:x.symbol, p:+x.priceChangePercent, qv:+x.quoteVolume, last:+x.lastPrice }));
    const by = Object.fromEntries(T.map(x => [x.s, x]));
    const F2 = pi.filter(x => by[x.symbol]).map(x => ({ s:x.symbol, f:+x.lastFundingRate * 100 })).sort((a, b) => b.f - a.f);
    return { btc:by.BTCUSDT, eth:by.ETHUSDT, nb:night(b12), ne:night(e12),
      up:T.filter(x => x.p > 0).sort((a, b) => b.p - a.p).slice(0, 5), dn:T.filter(x => x.p < 0).sort((a, b) => a.p - b.p).slice(0, 5),
      fHi:F2.filter(x => x.f > 0.01).slice(0, 3), fLo:F2.filter(x => x.f < 0).slice(-3).reverse(), fng: fng && fng.data ? fng.data : null, v };
  },
  async open(){
    const part = partOf(khour()), close = LC.modal(part[0], '<div class="brf"><div class="dim">불러오는 중…</div></div>', null, true);
    let d; try{ d = await this.data() }catch(e){ d = null }
    const box = document.querySelector('.brf'); if(!box) return;
    if(!d || !d.btc){ box.innerHTML = '<div class="dim">거래소 자료를 못 받았어요. 잠시 뒤 다시 열어 주세요.</div>'; return }
    const coin = (x, n) => x ? `<div class="brf-c"><b>${n}</b><span class="num">${LC.fmtPx(x.last)}</span><span class="num ${pctCls(x.p)}">${fmtPct(x.p)}</span></div>` : '';
    const night = (x, n) => x ? `<li>${n}: 12시간 전 ${LC.fmtPx(x.from)} → 지금 ${LC.fmtPx(x.to)} <span class="num ${pctCls(x.to - x.from)}">(${fmtPct((x.to / x.from - 1) * 100)})</span> · 고 ${LC.fmtPx(x.hi)} / 저 ${LC.fmtPx(x.lo)}</li>` : '';
    const list = (a, f) => a.map(f).join('');
    const mv = x => `<li data-s="${esc(x.s)}"><b>${esc(x.s.replace(/USDT$/, ''))}</b><span class="num ${pctCls(x.p)}">${fmtPct(x.p)}</span><small class="dim">${fmtBig(x.qv)}</small></li>`;
    const fd = x => `<li data-s="${esc(x.s)}"><b>${esc(x.s.replace(/USDT$/, ''))}</b><span class="num ${x.f >= 0 ? 'down' : 'up'}">${x.f.toFixed(4)}%</span></li>`;
    /* 지금 보는 코인: 호가 벽, 고래 */
    const v = d.v, W = LC.walls, sym = v ? v.sym : 'BTCUSDT';
    const walls = W && W.active && W.key && W.key.startsWith(sym) ? W.active.filter(w => w.n >= 2).slice(0, 4) : [];
    let whale = ''; try{ if(LC.hl && LC.hl.ready){ const coin = sym.replace(/USDT$/, '').replace(/^1000/, 'k'), P = LC.hl.positions(coin);
      const L = P.filter(p => p.szi > 0).reduce((s, p) => s + p.val, 0), S = P.filter(p => p.szi < 0).reduce((s, p) => s + p.val, 0);
      if(L + S > 0) whale = `<li>하이퍼리퀴드 고래 ${P.length}건: 롱 $${fmtBig(L)} · 숏 $${fmtBig(S)} → <b class="${L >= S ? 'up' : 'down'}">${L >= S ? '롱' : '숏'} 쪽으로 ${Math.round(Math.max(L, S) / (L + S) * 100)}%</b></li>` } }catch(e){}
    /* 오늘 경제 일정 (한국 시간 오늘 6시 ~ 내일 6시) */
    let cal = [], calOk = false; try{ const L = LC.cal ? await LC.cal.load() : []; calOk = L.length > 0 && Date.now() - LC.cal.at < 864e5; const s = Date.parse(kday() + 'T06:00:00+09:00'), e = s + 864e5; cal = L.filter(x => x.t >= s && x.t < e && x.imp >= 2) }catch(e){}
    const fg = d.fng && d.fng[0], fg1 = d.fng && d.fng[1];
    /* 지금 장세에서 켜 둘 내 지표 (시장 상황판과 같은 판단). 자료를 받는 동안은 "받는 중"으로 먼저 그리고 받은 뒤 다시 채워요 */
    const I = LC.IND, pickOf = () => { try{ return I && I.regimePick ? I.regimePick(v, d.btc.p) : null }catch(e){ return null } };
    const rank = x => x.on === true ? 0 : x.on == null ? 1 : 2;   /* 켤 지표가 위로 */
    const pickLi = pk => !pk ? '<li class="dim">장세를 계산하지 못했어요</li>' : pk.list.slice().sort((a, b) => rank(a) - rank(b)).map(x => { const has = v && v.inds && v.inds.some(i => i.key === x.k);
      return `<li class="brf-pk-${x.on === true ? 'on' : x.on === false ? 'off' : 'wait'}"><b>${x.on === true ? '켜기' : x.on === false ? '쉬기' : '…'}</b><span><b class="brf-pk-n">${esc(x.nm)}</b> <small class="dim">${esc(x.tf)}</small> · ${esc(x.why)}</span>${x.on === true ? (has ? '<small class="dim brf-pk-in">차트에 있음</small>' : `<button type="button" class="btn sm brf-pk-add" data-k="${esc(x.k)}">차트에 넣기</button>`) : ''}</li>` }).join('');
    let pk = pickOf();
    /* 신호: 지난번에 찾아 둔 것부터 보여 주고 뒤에서 새로 확인해요. 휴대폰은 계산이 무거워서 단추를 눌렀을 때만 (신호 알림을 켰으면 어차피 뒤에서 확인하고 있어요) */
    const N = LC.nowSig, G = LC.night, nt = G && G.cfg().on ? G.last() : null, kept = nt && Date.now() - nt[1] < 6 * 36e5 ? G.held(...nt).length : 0; let SL = [];
    const sigHtml = () => { SL = sigList(); const st = N.busy ? `확인하는 중 ${N.n || 0}/${N.tot || 0}` : N.at ? `${N.ago(N.at / 1000)} 확인` : '아직 확인 전', more = SL.length - SG_N;
      return `<h4>최근 12시간의 신호 <small class="dim">${st}</small></h4><ul class="brf-l brf-sg">${SL.slice(0, SG_N).map(({ o, x, r, top, near }, i) => `<li data-sg="${i}" title="누르면 이 신호의 시간봉과 지표로 차트를 열어요"><b class="${x.d > 0 ? 'up' : 'down'}">${x.d > 0 ? '▲' : '▼'} ${esc(o.s.replace(/^1000/, '').replace(/USDT$/, ''))}</b><span>${top ? '⭐ 오늘 볼 신호 · ' : ''}${!o.d ? '반대 신호 있음 · ' : o.n > 1 ? `근거 ${o.n} · ` : ''}${esc(top ? N.nameOf(o.top) : x.src.n + N.fT(x))} ${N.ago(top ? o.top.at : x.at)}</span><small class="${near ? '' : 'dim'}">${r == null ? '' : near ? '아직 진입가 근처' : `지금 ${r > 0 ? '+' : '−'}${Math.abs(r).toFixed(1)}R`}</small></li>`).join('') || `<li class="dim brf-no">${N.busy || !N.at ? '스캐너가 찾은 신호를 여기에 보여 줘요' : '새로 나온 신호가 없어요'}</li>`}</ul>
        <div class="brf-sb"><button type="button" class="btn sm" data-b="now">"지금" 탭에서 모두 보기${more > 0 ? ` (외 ${more}개)` : ''}</button>${N.busy ? '' : '<button type="button" class="btn sm" data-b="scan">새로 확인</button>'}${kept ? `<button type="button" class="btn sm" data-b="log">🌙 밤에 모아 둔 알림 ${kept}개</button>` : ''}</div>` };
    if(nt && Date.now() - nt[1] < 6 * 36e5) G.done(nt[1]);   /* 여기서 보여 줬으니 "밤사이 새 신호" 알림은 따로 띄우지 않아요 */
    box.innerHTML = `
      <div class="brf-top">${coin(d.btc, 'BTC')}${coin(d.eth, 'ETH')}${fg ? `<div class="brf-c"><b>공포·탐욕</b><span class="num">${esc(fg.value)}</span><span class="dim">${fg1 ? (fg.value - fg1.value >= 0 ? '어제보다 +' : '어제보다 ') + (fg.value - fg1.value) : ''}</span></div>` : ''}</div>
      <section><h4>${part[1]}</h4><ul>${night(d.nb, 'BTC')}${night(d.ne, 'ETH')}</ul></section>
      <section id="brfSig">${sigHtml()}</section>
      <section><h4>지금 장세에서 켜 둘 내 지표${pk && pk.reg ? ` (BTC ${esc(pk.reg)})` : ''}</h4><ul class="brf-l brf-pk" id="brfPick">${pickLi(pk)}</ul></section>
      <div class="brf-2"><section><h4>많이 오른 코인 (24시간 · 거래대금 2천만$ 이상)</h4><ul class="brf-l">${list(d.up, mv)}</ul></section>
        <section><h4>많이 내린 코인</h4><ul class="brf-l">${list(d.dn, mv)}</ul></section></div>
      <div class="brf-2"><section><h4>펀딩비 높은 코인 (롱이 과열)</h4><ul class="brf-l">${list(d.fHi, fd) || '<li class="dim">기본(0.01%)보다 높은 코인이 없어요</li>'}</ul></section>
        <section><h4>펀딩비 낮은 코인 (숏이 과열)</h4><ul class="brf-l">${list(d.fLo, fd) || '<li class="dim">마이너스 펀딩 코인이 없어요</li>'}</ul></section></div>
      <section><h4>${esc(sym.replace(/USDT$/, ''))} 지금</h4><ul>${walls.length ? walls.map(w => `<li>${w.side === 'ask' ? '매도벽' : '매수벽'} $${fmtBig(w.usd)} · ${LC.fmtPx(w.p)} · ${Math.round((Date.now() - w.t0) / 6e4)}분째</li>`).join('') : '<li class="dim">지금 눈에 띄는 호가 벽은 없어요</li>'}${whale}</ul></section>
      <section><h4>오늘 경제 일정 (한국 시간)</h4><ul>${cal.length ? cal.map(x => `<li><span class="num">${LC.cal.kst(x.t, { hour:'2-digit', minute:'2-digit' })}</span> ${x.imp >= 3 ? '★★★' : '★★'} ${esc(x.ko)}${x.fc ? ` <small class="dim">예상 ${esc(x.fc)}</small>` : ''}</li>`).join('') : `<li class="dim">${calOk ? '오늘은 큰 발표가 없어요' : '경제 일정을 못 받았어요. 우호 서버에 연결되면 보여요'}</li>`}</ul></section>
      <div class="row-end"><label class="dim" style="margin-right:auto"><input type="checkbox" id="brfAuto" ${store.get('briefAuto', true) ? 'checked' : ''}> 하루 처음 열 때 자동으로 보기</label></div>`;
    box.querySelector('#brfAuto').onchange = e => store.set('briefAuto', e.target.checked);
    const refill = () => { const u = box.querySelector('#brfPick'); if(!u) return; u.innerHTML = pickLi(pk); const h = u.previousElementSibling; if(h) h.textContent = '지금 장세에서 켜 둘 내 지표' + (pk && pk.reg ? ` (BTC ${pk.reg})` : '') };
    if(pk && pk.list.some(x => x.on == null) && I.histPending) (async () => { for(let k = 0; k < 3 && pk && pk.list.some(x => x.on == null); k++){ await Promise.race([I.histPending(), new Promise(r => setTimeout(r, 6000))]); pk = pickOf(); if(!box.isConnected) return; refill() } })();
    const drawSig = () => { const s = box.querySelector('#brfSig'); if(s) s.innerHTML = sigHtml() }, scan = async () => { const run = N.run(false, true); drawSig(); const tm = setInterval(() => box.isConnected ? drawSig() : clearInterval(tm), 1000); await run; clearInterval(tm); if(box.isConnected) drawSig() };
    if(!LC.app.isPhone || N.busy) scan();
    box.onclick = e => { const go = e.target.closest('[data-b]'), sg = e.target.closest('[data-sg]'); if(go && go.dataset.b === 'scan') return scan(); if(go || sg){ close && close(); if(sg){ const x = SL[+sg.dataset.sg].x; LC.app.openSig({ s: x.s, src: x.src.id, tf: x.tf, d: x.d, t: x.t }) } else if(go.dataset.b === 'now') LC.app.openScan('sc_now'); else LC.srv.alerts(); return }
      const a = e.target.closest('[data-k]');
      if(a && v && v.addInd){ const k = a.dataset.k, D = I.DEFS[k]; if(D && !v.inds.some(i => i.key === k)){ v.addInd(k); LC.toast && LC.toast(`${D.label} 넣었어요`) } refill(); return }
      const li = e.target.closest('[data-s]'); if(li && LC.app){ LC.app.openSymbol(li.dataset.s, 'futures'); close && close() } };
  }
};
})();
