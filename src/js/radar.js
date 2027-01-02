/* 레이더: 거래대금 큰 선물 종목을 한 표로 견주고(레이더), 여러 가지가 한꺼번에 튄 종목을 카드로 묶고(이상 징후),
   지금 보는 종목의 방향을 0~10으로 요약해요(방향 점수). 창을 열 때만 자료를 받고 10분 동안 다시 받지 않아요.
   모두 지금 상태를 요약한 참고 자료예요. 매매 신호가 아니고, 검증된 승률도 없어요. */
(() => {
const { esc, store, getJSON } = LC;
const TOPN = 40, clip = (v, a = -1, b = 1) => Math.max(a, Math.min(b, v)), fp = (v, d = 1) => v == null || !isFinite(v) ? '-' : (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(d) + '%';
const cls = v => v > 0 ? 'up' : v < 0 ? 'down' : '', base = s => s.replace(/USDT$/, '');
const TABS = [['radar', '레이더'], ['odd', '이상 징후'], ['dir', '방향 점수'], ['log', '몰림 · 벌어짐']];
/* 이상 징후 기준. 한 종목에 1가지면 참고, 2가지면 주의, 3가지 이상이면 강함 */
const TH = { fund: 0.1, gap: 0.5, basis: 0.5, spot: 1, day: 25, oi1: 8, volX: 3, minVol: 5e6 };

const Rd = LC.radar = {
  cache: null, sort: ['vol', -1], TH,
  /* 가격과 미결제약정이 같이 움직인 방향으로 붙이는 꼬리표 */
  tag(p24, o24){ if(p24 == null || o24 == null || Math.abs(p24) < 1 || Math.abs(o24) < 3) return ''; return p24 > 0 ? (o24 > 0 ? '신규 롱' : '숏 정리') : (o24 > 0 ? '신규 숏' : '롱 정리') },
  detail(k, oi){
    const d = {}; if(Array.isArray(k) && k.length > 30){ const last = +k[k.length - 1][4], vol = k.map(x => +x[7]), n = k.length;
      d.c7 = (last / +k[0][1] - 1) * 100; const hi = Math.max(...k.map(x => +x[2])); d.dist = (last / hi - 1) * 100;
      if(n > 25) d.p24 = (last / +k[n - 25][4] - 1) * 100;
      if(n >= 96){ const v24 = vol.slice(-24).reduce((s, v) => s + v, 0), prev = vol.slice(0, -24), avg = prev.reduce((s, v) => s + v, 0) / prev.length * 24; d.volX = avg ? v24 / avg : null } }
    if(Array.isArray(oi) && oi.length > 2){ const o = oi.map(x => +x.sumOpenInterest), n = o.length; d.o1 = (o[n - 1] / o[n - 2] - 1) * 100; d.o24 = (o[n - 1] / o[0] - 1) * 100 }
    return d;
  },
  /* 한 종목에서 튄 것들 */
  odd(r){
    const s = [];
    if(r.f != null && Math.abs(r.f) >= TH.fund) s.push(`펀딩 ${fp(r.f, 2)}`);
    if(r.gap != null && Math.abs(r.gap) >= TH.gap) s.push(`시세·평가가 차이 ${fp(r.gap, 2)}`);
    if(r.basis != null && Math.abs(r.basis) >= TH.basis) s.push(`선물·지수 차이 ${fp(r.basis, 2)}`);
    if(r.sgap != null && Math.abs(r.sgap) >= TH.spot) s.push(`선물·현물 차이 ${fp(r.sgap, 2)}`);
    if(Math.abs(r.pc) >= TH.day) s.push(`24시간 ${fp(r.pc, 0)}`);
    if(r.o1 != null && Math.abs(r.o1) >= TH.oi1) s.push(`미결제약정 1시간 ${fp(r.o1, 0)}`);
    if(r.volX != null && r.volX >= TH.volX) s.push(`거래대금 평소의 ${r.volX.toFixed(1)}배`);
    return s;
  },
  async data(say, force){
    if(!force && this.cache && Date.now() - this.cache.t < 6e5) return this.cache;
    const F = LC.EP.futures, [tk, pi, sp] = await Promise.all([getJSON(`${F.rest}/ticker/24hr`), getJSON(`${F.rest}/premiumIndex`).catch(() => []), getJSON(`${LC.EP.spot.rest}/ticker/price`).catch(() => [])]);
    const P = {}, SP = {}; (Array.isArray(pi) ? pi : []).forEach(x => P[x.symbol] = x); (Array.isArray(sp) ? sp : []).forEach(x => SP[x.symbol] = +x.price);
    const rows = tk.filter(x => /USDT$/.test(x.symbol) && +x.quoteVolume > 0).map(x => { const m = P[x.symbol] || {}, last = +x.lastPrice, mark = +m.markPrice, idx = +m.indexPrice, s = SP[x.symbol];
      return { s: x.symbol, p: last, pc: +x.priceChangePercent, vol: +x.quoteVolume, f: m.lastFundingRate != null ? +m.lastFundingRate * 100 : null,
        gap: mark > 0 ? (last / mark - 1) * 100 : null, basis: mark > 0 && idx > 0 ? (mark / idx - 1) * 100 : null, sgap: s > 0 && Math.abs(last / s - 1) < 0.2 ? (last / s - 1) * 100 : null }   /* 20% 넘게 벌어진 건 현물이 거래 정지됐거나 다른 자산이라 빼요 */ }).sort((a, b) => b.vol - a.vol);
    const top = rows.slice(0, TOPN);
    for(let i = 0; i < top.length; i += 8){ say && say(`거래대금 큰 ${top.length}개를 자세히 보는 중이에요… ${Math.round(i / top.length * 100)}%`);
      await Promise.all(top.slice(i, i + 8).map(async r => { const [k, oi] = await Promise.all([getJSON(`${F.rest}/klines?symbol=${r.s}&interval=1h&limit=169`).catch(() => null), getJSON(`${F.data}/openInterestHist?symbol=${r.s}&period=1h&limit=25`).catch(() => null)]);
        Object.assign(r, this.detail(k, oi)); r.full = true })) }
    const btc = top.find(r => r.s === 'BTCUSDT'); top.forEach(r => { r.rel = r.c7 != null && btc && btc.c7 != null ? r.c7 - btc.c7 : null; r.tag = this.tag(r.p24, r.o24) });
    const odd = rows.filter(r => r.vol >= TH.minVol).map(r => ({ r, s: this.odd(r) })).filter(x => x.s.length).sort((a, b) => b.s.length - a.s.length || b.r.vol - a.r.vol);
    return this.cache = { t: Date.now(), top, odd, all: rows.length };
  },
  /* ── 방향 점수: 네 가지를 각각 −1 ~ +1로 재서 0 ~ 10으로 합쳐요 ── */
  trendOf(k){ if(!Array.isArray(k) || k.length < 60) return null; const c = k.map(x => +x[4]), e20 = LC.IND.ema(c, 20), e50 = LC.IND.ema(c, 50), n = c.length - 1; if(e50[n] == null) return null;
    return (c[n] > e50[n] ? .5 : -.5) + (e20[n] > e50[n] ? .5 : -.5) },
  score(parts){ let w = 0, s = 0, have = 0; parts.forEach(p => { if(p.v == null) return; w += p.w; s += p.w * p.v; have++ }); const sc = w ? 5 + 5 * s / w : null;
    return { sc, have, n: parts.length, label: sc == null ? '자료 없음' : sc >= 6.5 ? '오르는 쪽' : sc <= 3.5 ? '내리는 쪽' : '뚜렷하지 않음' } },
  async dir(sym, market){
    const E = LC.EP[market], F = LC.EP.futures, TF = [['15m', '15분'], ['1h', '1시간'], ['4h', '4시간'], ['1d', '1일']], isBtc = sym === 'BTCUSDT';
    const [ks, oi, b4, b1] = await Promise.all([Promise.all(TF.map(([tf]) => getJSON(`${E.rest}/klines?symbol=${sym}&interval=${tf}&limit=120`).catch(() => null))),
      getJSON(`${F.data}/openInterestHist?symbol=${sym}&period=1h&limit=25`).catch(() => null),
      isBtc ? null : getJSON(`${F.rest}/klines?symbol=BTCUSDT&interval=4h&limit=120`).catch(() => null), isBtc ? null : getJSON(`${F.rest}/klines?symbol=BTCUSDT&interval=1d&limit=120`).catch(() => null)]);
    const tr = ks.map(k => this.trendOf(k)), okT = tr.filter(v => v != null), h = ks[1], parts = [];
    parts.push({ name: '여러 분봉 추세', w: 4, v: okT.length ? okT.reduce((s, v) => s + v, 0) / okT.length : null,
      why: TF.map(([, n], i) => `${n} ${tr[i] == null ? '-' : tr[i] > 0 ? '위' : tr[i] < 0 ? '아래' : '섞임'}`).join(' · '), how: '분봉마다 종가가 EMA 50 위인지, EMA 20이 EMA 50 위인지 봐요' });
    let p24 = null, o24 = null, tk = null;
    if(Array.isArray(h) && h.length > 25){ const n = h.length; p24 = (+h[n - 1][4] / +h[n - 25][4] - 1) * 100; let q = 0, b = 0; for(let i = n - 24; i < n; i++){ q += +h[i][7]; b += +h[i][10] } tk = q ? b / q : null }
    if(Array.isArray(oi) && oi.length > 2){ const o = oi.map(x => +x.sumOpenInterest); o24 = (o[o.length - 1] / o[0] - 1) * 100 }
    const flow = p24 == null || o24 == null ? null : Math.abs(p24) < 0.5 || Math.abs(o24) < 1 ? 0 : p24 > 0 ? (o24 > 0 ? 1 : 0.3) : (o24 > 0 ? -1 : -0.3);
    parts.push({ name: '미결제약정 흐름', w: 2, v: flow, why: flow == null ? '선물 자료가 없어요' : `24시간 가격 ${fp(p24)} · 미결제약정 ${fp(o24)}${this.tag(p24, o24) ? ' · ' + this.tag(p24, o24) : ''}`, how: '가격이 움직이는 동안 걸린 계약이 늘면 새로 들어온 쪽이 그 방향이에요. 계약이 줄면서 움직이면 약하게 쳐요 (달러가 아니라 계약 수로 세요)' });
    parts.push({ name: '체결 쏠림', w: 2, v: tk == null ? null : clip((tk - 0.5) * 20), why: tk == null ? '자료가 없어요' : `24시간 시장가 매수 비중 ${(tk * 100).toFixed(1)}%`, how: '시장가로 산 금액이 절반을 넘으면 사는 쪽이 급했어요. 55% 이상이면 +1, 45% 이하면 −1' });
    const bt = isBtc ? null : [this.trendOf(b4), this.trendOf(b1)].filter(v => v != null);
    parts.push({ name: '시장 분위기 (BTC)', w: 2, v: bt && bt.length ? bt.reduce((s, v) => s + v, 0) / bt.length : null, why: isBtc ? 'BTC 자신이라 빼요' : bt && bt.length ? `BTC 4시간 · 1일 추세` : '자료가 없어요', how: 'BTC의 4시간봉과 1일봉 추세예요. 알트는 BTC 방향을 많이 따라가요' });
    return Object.assign(this.score(parts), { parts, sym });
  },

  open(tab){
    LC.modal('레이더', `<div class="sub-tabs rd-tabs">${TABS.map(([k, n]) => `<button data-t="${k}">${n}</button>`).join('')}</div><div class="rd" id="rdB"></div>`, mb => {
      this.B = mb.querySelector('#rdB'); this.mb = mb;
      mb.querySelector('.rd-tabs').onclick = e => { const b = e.target.closest('button'); if(b) this.show(b.dataset.t) };
      this.B.onclick = e => { const t = e.target.closest('[data-s],[data-k],#rdRe'); if(!t) return;
        if(t.id === 'rdRe') return this.show(this.tab, true);
        if(t.dataset.k){ const k = t.dataset.k; this.sort = [k, this.sort[0] === k ? -this.sort[1] : -1]; return this.show('radar') }
        mb.closest('.modal-bg').remove(); LC.app.openSymbol(t.dataset.s, 'futures') };
      this.show(tab || store.get('rdTab', 'radar'));
    }, true);
    if(!this.onLog){ this.onLog = true; LC.bus.on('watchLog', () => { if(this.tab === 'log' && document.body.contains(this.B)) this.logView() }) }
  },
  /* 시장 알림이 적어 둔 거래 몰림 · 가격 벌어짐. 사이트가 열려 있던 동안 것만 있어요 */
  logView(){ const W = LC.watch, c = W.cfg(), L = W.log(), hm = t => new Date(t).toLocaleTimeString('ko-KR', { timeZone:'Asia/Seoul', hour:'2-digit', minute:'2-digit', hour12:false });
    this.B.innerHTML = `${L.length ? `<div class="rd-tb"><table><thead><tr><th>종목</th><th>시각</th><th>무엇</th><th>크기</th><th>그때 가격</th><th>자세히</th></tr></thead><tbody>${L.map(x => `<tr data-s="${esc(x.s)}"><td>${LC.fav.name(x.s, base(x.s))}</td><td class="num">${hm(x.t)}</td><td>${x.k === 'vol' ? '거래 몰림' : '가격 벌어짐'}</td>
        <td class="num ${x.k === 'gap' ? cls(x.v) : ''}">${x.k === 'vol' ? `하루치의 ${(+x.v).toFixed(0)}%` : fp(+x.v)}</td><td class="num">${LC.fmtPx(+x.p)}</td><td class="num">${x.k === 'vol' ? `${+x.mins}분에 ${W.usd(+x.usd)} · 가격 ${fp(+x.d)}` : `청산 기준 ${LC.fmtPx(+x.m)}`}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty" style="border:0;justify-content:center">지난 24시간 기록이 아직 없어요</div>'}
      <p class="rd-note">사이트가 열려 있는 동안 본 것만 하루치 적어요. 24시간 거래대금 $5M 이상인 선물에서 <b>거래 몰림</b>은 5분 안에 하루치 거래의 ${c.volPct}% 이상, <b>가격 벌어짐</b>은 체결가가 청산 기준 가격(마크 가격)과 ${c.gapPct}% 이상 벌어진 것이에요${c.gap ? '' : ' (지금은 꺼져 있어요)'}.</p>
      <p class="rd-note">무슨 일이 생겼다는 표시일 뿐 어느 쪽으로 갈지는 알려 주지 않아요. 기준과 켜고 끄기는 알림 설정의 "시장 알림"에서 바꿔요.</p>` },
  wait(t){ this.B.innerHTML = `<div class="empty" style="border:0;justify-content:center" id="rdS">${t}</div>` },
  async show(tab, force){
    this.tab = tab; store.set('rdTab', tab); this.mb.querySelectorAll('.rd-tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === tab));
    const B = this.B, say = x => { const s = B.querySelector('#rdS'); if(s) s.textContent = x }, alive = () => document.body.contains(B) && this.tab === tab;
    try{
      if(tab === 'log') return this.logView();
      if(tab === 'dir'){ const v = LC.app.v; if(!v || v.market === 'hl') return this.wait('바이낸스 종목에서만 볼 수 있어요'); this.wait('여러 분봉과 선물 자료를 모으는 중이에요…');
        const d = await this.dir(v.sym, v.market); if(!alive()) return;
        const bar = x => x == null ? '<div class="rd-bar na"></div>' : `<div class="rd-bar"><i class="${cls(x)}" style="${x >= 0 ? 'left:50%' : 'right:50%'};width:${Math.abs(x) * 50}%"></i></div>`;
        B.innerHTML = `<div class="rd-dir"><div class="rd-sc"><b class="num ${d.sc >= 6.5 ? 'up' : d.sc <= 3.5 ? 'down' : ''}">${d.sc == null ? '-' : d.sc.toFixed(1)}</b><span>/ 10</span><em>${esc(base(d.sym))} · ${d.label}</em><small>자료 ${d.have}/${d.n}</small></div>
          <div class="rd-scale"><i style="left:${d.sc == null ? 50 : d.sc * 10}%"></i><span>0 내리는 쪽</span><span>5</span><span>오르는 쪽 10</span></div></div>
          ${d.parts.map(p => `<div class="rd-p" title="${esc(p.how)}"><b>${p.name}</b><span class="rd-w">비중 ${p.w * 10}%</span>${bar(p.v)}<span class="num rd-v ${cls(p.v)}">${p.v == null ? '빠짐' : (p.v >= 0 ? '+' : '−') + Math.abs(p.v).toFixed(2)}</span><small>${esc(p.why)}</small></div>`).join('')}
          <p class="rd-note">네 가지를 각각 −1 ~ +1로 재서 비중대로 합친 뒤 0 ~ 10으로 옮긴 값이에요. 3.5 이하면 내리는 쪽, 6.5 이상이면 오르는 쪽, 그 사이는 뚜렷하지 않다고 봐요. 빠진 항목은 빼고 계산해요.</p>
          <p class="rd-note">지금 상태를 한 줄로 요약한 것이지 매매 신호가 아니에요. 이 점수로 매매했을 때의 성적은 검증한 적이 없어요.</p>`;
        return }
      if(!this.cache || force || Date.now() - this.cache.t >= 6e5) this.wait('모든 선물 종목 시세를 받는 중이에요…');
      const d = await this.data(say, force); if(!alive()) return;
      const foot = `<div class="rd-foot"><span>${new Date(d.t).toLocaleTimeString('ko-KR', { timeZone:'Asia/Seoul', hour:'2-digit', minute:'2-digit', hour12:false })} 기준 · 10분 동안은 다시 받지 않아요</span><button class="btn" id="rdRe">지금 새로 받기</button></div>`;
      if(tab === 'radar'){ const [k, dir] = this.sort, rows = [...d.top].sort((a, b) => ((a[k] ?? -Infinity) - (b[k] ?? -Infinity)) * dir || b.vol - a.vol);
        const COLS = [['pc', '24시간'], ['c7', '7일'], ['rel', 'BTC 대비 (7일)'], ['volX', '거래대금 배수'], ['dist', '7일 고점 대비'], ['o24', '미결제약정 24시간'], ['f', '펀딩'], ['vol', '거래대금']];
        B.innerHTML = `<div class="rd-tb"><table><thead><tr><th>종목</th><th>가격</th>${COLS.map(([c, n]) => `<th data-k="${c}" class="${k === c ? 'on' : ''}" title="누르면 이 값으로 줄 세워요">${n}${k === c ? (dir < 0 ? ' ▾' : ' ▴') : ''}</th>`).join('')}<th>흐름</th></tr></thead><tbody>
          ${rows.map(r => `<tr data-s="${esc(r.s)}"><td>${LC.fav.name(r.s, base(r.s))}</td><td class="num">${LC.fmtPx(r.p)}</td><td class="num ${cls(r.pc)}">${fp(r.pc)}</td><td class="num ${cls(r.c7)}">${fp(r.c7)}</td><td class="num ${cls(r.rel)}">${r.s === 'BTCUSDT' ? '-' : fp(r.rel)}</td>
            <td class="num ${r.volX >= 2 ? 'hot' : ''}">${r.volX != null ? r.volX.toFixed(2) + '배' : '-'}</td><td class="num">${fp(r.dist)}</td><td class="num ${cls(r.o24)}">${fp(r.o24)}</td><td class="num ${cls(r.f)}">${r.f != null ? r.f.toFixed(4) + '%' : '-'}</td><td class="num">$${LC.fmtBig(r.vol)}</td>
            <td>${r.tag ? `<i class="rd-tag ${r.tag === '신규 롱' || r.tag === '숏 정리' ? 'up' : 'down'}">${r.tag}</i>` : ''}</td></tr>`).join('')}</tbody></table></div>
          <p class="rd-note">거래대금 큰 선물 ${d.top.length}개예요. 거래대금 배수는 최근 24시간을 그 앞 6일 평균과 견준 값이에요. 흐름은 24시간 가격이 1% 넘게, 미결제약정이 3% 넘게 움직였을 때만 붙여요 (가격↑ 약정↑ 신규 롱, 가격↑ 약정↓ 숏 정리, 가격↓ 약정↑ 신규 숏, 가격↓ 약정↓ 롱 정리). 줄을 누르면 그 종목 차트로 가요.</p>${foot}`;
        return }
      const G = n => n >= 3 ? ['강함', 'g3'] : n === 2 ? ['주의', 'g2'] : ['참고', 'g1'];
      B.innerHTML = `${d.odd.length ? `<div class="rd-cards">${d.odd.slice(0, 60).map(({ r, s }) => { const [g, c] = G(s.length); return `<button class="rd-card ${c}" data-s="${esc(r.s)}"><span><b>${esc(base(r.s))}</b><em>${g}</em><i class="num ${cls(r.pc)}">${fp(r.pc)}</i></span><small>${s.map(esc).join(' · ')}</small></button>` }).join('')}</div>` : '<div class="empty" style="border:0;justify-content:center">지금은 기준을 넘은 종목이 없어요</div>'}
        <p class="rd-note">선물 ${d.all}개 가운데 24시간 거래대금 $${LC.fmtBig(TH.minVol)} 이상만 봐요. 기준: 펀딩 ±${TH.fund}% 이상, 시세와 평가가 차이 ±${TH.gap}% 이상, 선물과 지수 차이 ±${TH.basis}% 이상, 선물과 현물 차이 ±${TH.spot}% 이상 (20% 넘게 벌어진 건 현물 거래가 멈춘 것으로 보고 빼요), 24시간 ±${TH.day}% 이상, 미결제약정 1시간 ±${TH.oi1}% 이상, 거래대금 평소의 ${TH.volX}배 이상. 뒤의 두 가지는 거래대금 큰 ${TOPN}개만 재요.</p>
        <p class="rd-note">한 종목에 1가지면 참고, 2가지면 주의, 3가지 이상이면 강함이에요. 거래소 입출금 중단 여부는 여기서 알 수 없어요. 튄다는 건 위험하다는 뜻에 더 가까워요.</p>${foot}`;
    }catch(e){ console.error(e); if(alive()) B.innerHTML = '<div class="empty" style="border:0;justify-content:center">자료를 못 불러왔어요. 잠시 뒤 다시 열어 주세요.</div>' }
  }
};
})();
