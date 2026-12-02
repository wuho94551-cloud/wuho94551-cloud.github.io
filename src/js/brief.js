/* 아침 브리핑: 밤사이 큰 움직임, 많이 오르고 내린 코인, 펀딩 쏠림, 지금 보는 코인의 호가 벽·고래, 오늘 경제 일정, 공포 탐욕을 한 화면에.
   하루 처음 열 때(오전 6시 이후) 한 번 저절로 떠요. 위젯 메뉴에서 언제든 다시 열 수 있어요 */
(() => {
const { esc, store, getJSON, fmtBig, fmtPct } = LC;
const kday = () => new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10);          /* 한국 날짜 */
const khour = () => new Date(Date.now() + 9 * 36e5).getUTCHours();
const pctCls = v => v >= 0 ? 'up' : 'down';
const B = LC.brief = {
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
    const close = LC.modal('아침 브리핑', '<div class="brf"><div class="dim">불러오는 중…</div></div>', null, true);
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
    let cal = []; try{ const L = LC.cal ? await LC.cal.load() : []; const s = Date.parse(kday() + 'T06:00:00+09:00'), e = s + 864e5; cal = L.filter(x => x.t >= s && x.t < e && x.imp >= 2) }catch(e){}
    const fg = d.fng && d.fng[0], fg1 = d.fng && d.fng[1];
    box.innerHTML = `
      <div class="brf-top">${coin(d.btc, 'BTC')}${coin(d.eth, 'ETH')}${fg ? `<div class="brf-c"><b>공포·탐욕</b><span class="num">${esc(fg.value)}</span><span class="dim">${fg1 ? (fg.value - fg1.value >= 0 ? '어제보다 +' : '어제보다 ') + (fg.value - fg1.value) : ''}</span></div>` : ''}</div>
      <section><h4>밤사이 (최근 12시간)</h4><ul>${night(d.nb, 'BTC')}${night(d.ne, 'ETH')}</ul></section>
      <div class="brf-2"><section><h4>많이 오른 코인 (24시간 · 거래대금 2천만$ 이상)</h4><ul class="brf-l">${list(d.up, mv)}</ul></section>
        <section><h4>많이 내린 코인</h4><ul class="brf-l">${list(d.dn, mv)}</ul></section></div>
      <div class="brf-2"><section><h4>펀딩비 높은 코인 (롱이 과열)</h4><ul class="brf-l">${list(d.fHi, fd) || '<li class="dim">기본(0.01%)보다 높은 코인이 없어요</li>'}</ul></section>
        <section><h4>펀딩비 낮은 코인 (숏이 과열)</h4><ul class="brf-l">${list(d.fLo, fd) || '<li class="dim">마이너스 펀딩 코인이 없어요</li>'}</ul></section></div>
      <section><h4>${esc(sym.replace(/USDT$/, ''))} 지금</h4><ul>${walls.length ? walls.map(w => `<li>${w.side === 'ask' ? '매도벽' : '매수벽'} $${fmtBig(w.usd)} · ${LC.fmtPx(w.p)} · ${Math.round((Date.now() - w.t0) / 6e4)}분째</li>`).join('') : '<li class="dim">지금 눈에 띄는 호가 벽은 없어요</li>'}${whale}</ul></section>
      <section><h4>오늘 경제 일정 (한국 시간)</h4><ul>${cal.length ? cal.map(x => `<li><span class="num">${LC.cal.kst(x.t, { hour:'2-digit', minute:'2-digit' })}</span> ${x.imp >= 3 ? '★★★' : '★★'} ${esc(x.ko)}${x.fc ? ` <small class="dim">예상 ${esc(x.fc)}</small>` : ''}</li>`).join('') : '<li class="dim">오늘은 큰 발표가 없어요 (또는 일정을 아직 못 받았어요)</li>'}</ul></section>
      <div class="row-end"><label class="dim" style="margin-right:auto"><input type="checkbox" id="brfAuto" ${store.get('briefAuto', true) ? 'checked' : ''}> 하루 처음 열 때 자동으로 보기</label></div>`;
    box.querySelector('#brfAuto').onchange = e => store.set('briefAuto', e.target.checked);
    box.onclick = e => { const li = e.target.closest('[data-s]'); if(li && LC.app){ LC.app.openSymbol(li.dataset.s, 'futures'); close && close() } };
  }
};
})();
