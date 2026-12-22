/* 오른쪽 창 "타점": 엘리엇 타점 스캐너 v3.1. "엘리엇 타점 표시기"의 엄선 규칙 ①②③④⑦(⑤는 켰을 때)를 거래대금 상위 80개 코인 4시간봉에 한꺼번에 돌려
   지금 대기 중인 타점(장세에 맞는 것만)과 최근 신호(12봉 안)를 보여요. 롱(①②)에는 등급(A급/B급)이 붙어요. 원본 파인 "엘리엇 타점 스캐너"를 옮긴 것.
   창을 열었을 때(또는 알림을 켰을 때)만 봉을 받아요. */
(() => {
const { esc, store } = LC;
/* 바이낸스 선물 30일 거래대금 상위 80종목 (원본 스캐너의 네 묶음, 2026-12-20 기준, 금속 · 주식 연동 상품 제외) */
const COINS = 'BTC ETH ZEC SOL XRP HYPE EVAA NEAR BNB DOGE 1000PEPE BTW EDEN STRK ENA FIGHT RIVER SUI INIT ADA UNI TRUMP BLESS LINK POWER PIEVERSE MMT WLD TAO AAVE ZETA LTC AVAX BULLA WLFI XMR PUMP AKE AT FIL BCH INJ ALGO MEME LISTA VVV ARB IDOL PORTAL LIT BIGTIME XLM TRX FRAX CKB EUL ONDO IOTX DOT SKYAI ICNT FET ELSA ASTER QNT MANTRA XPL ZRO HBAR BARD ACE 1000SHIB APT ARIA OP MON SSV TIA PENGU VANA'.split(' ').map(b => b + 'USDT');
const nm = s => s.replace(/^1000/, '').replace(/USDT$/, ''), CODE = { 1:'① 돌파 롱', 2:'② 눌림 롱', 3:'③ 이탈 숏', 4:'④ 반등 숏', 5:'⑤ 5파 끝 숏', 7:'⑦ ABC 끝 숏' };
const REGN = ['', '회복장: 롱 ①②', '상승장: 롱 ②', '조정장: 숏 ④⑦', '하락장: BTC 신저가 다음 날만 숏 ③'];
const gT = g => g === 1 ? ' A급' : g === 2 ? ' B급' : '', fmtP = x => (x >= 0 ? '+' : '') + x.toFixed(1) + '%';
const P = {
  id:'ews', label:'엘리엇 타점 스캐너', icon:'<path d="M3 17l4-7 4 4 4-9 6 12"/><circle cx="15" cy="5" r="1.6"/>',
  cfg: Object.assign({ alert:false, src:'80', strict:true, aOnly:false, all:false, recent:12 }, store.get('ewScan', {})), rows: null, at: 0, busy: false, seen: store.get('ewSeen', {}),
  num(){ return +this.cfg.src || 80 },   /* 예전 설정(주요 20개)은 80개로 */
  save(){ store.set('ewScan', this.cfg) },
  params(){ const v = this.app && this.app.v, i = v && v.inds.find(x => x.key === 'EWS'); return { ...LC.IND.DEFS.EWS.params, ...(i ? i.params : {}), longGrade: this.cfg.aOnly ? 1 : 0 } },
  coins(){ const base = COINS.slice(0, this.num()); if(this.cfg.src !== 'my') return base; const L = LC.panels.find(x => x.id === 'list'), fav = (L && L.favs ? L.favs('futures') : store.get('favs_futures', [])).filter(s => s && /USDT$/.test(s) && !s.includes(':')); return fav.length ? [...new Set(fav)].slice(0, 30) : base },
  mount(el, app){
    this.el = el; this.app = app;
    el.innerHTML = `<div class="flow-ctl tb-ctl"><span class="seg"><button data-src="20" title="바이낸스 선물 거래대금 상위 20개">상위 20</button><button data-src="40" title="바이낸스 선물 거래대금 상위 40개">40</button><button data-src="80" title="바이낸스 선물 거래대금 상위 80개. 원본은 넓게 볼수록 결과가 나았어요 (80개 연 +73%, 20개 연 +22%)">80</button><button data-src="my">내 목록</button></span>
        <label class="chk" title="장세와 거래량 조건을 통과한 자리만 보여요 (원본 기본값)"><input type="checkbox" data-c="strict" ${this.cfg.strict ? 'checked' : ''}>엄선</label>
        <label class="chk" title="대기 주문이나 최근 신호가 없는 코인도 표에 보여요"><input type="checkbox" data-c="all" ${this.cfg.all ? 'checked' : ''}>전부 보기</label>
        <label class="chk" title="롱은 A급(알트가 BTC보다 뒤처진 구간)만 보여 주고 알려요. B급 롱은 2024년 이후 평균이 -0.1R이었어요"><input type="checkbox" data-c="aOnly" ${this.cfg.aOnly ? 'checked' : ''}>A급만</label>
        <label class="chk" title="사이트가 열려 있는 동안 20분마다 확인해서, 새로 확정된 타점을 알려요"><input type="checkbox" data-c="alert" ${this.cfg.alert ? 'checked' : ''}>새 타점 알림</label>
        <button class="hb" data-a="reload" title="지금 다시 받기">새로고침</button></div>
      <div class="tb-head"></div><div class="feed tb-feed"></div>
      <details class="tb-foot muted"><summary>이 표 읽는 법</summary>엘리엇 타점 표시기의 ①②③④⑦(⑤는 켰을 때) 규칙을 각 코인의 4시간봉(최근 1,000봉)에 그대로 돌린 결과예요. 장세는 BTC 현물 일봉이 50일·200일 평균 위인지(전일 확정)로 정해요. 회복장은 ① 돌파·② 눌림 롱, 상승장은 ② 눌림 롱, 조정장은 ④ 반등·⑦ ABC 끝 숏만 봐요. 하락장은 쉬다가 BTC가 전일 종가로 30일 신저가를 쓴 날만 ③ 이탈 숏(최근 7일 하락이 10% 안쪽인 코인)을 봐요. 롱은 메이저 알트 12종의 30일 수익률이 BTC보다 4% 넘게 뒤처진 구간이면 A급(거래량 조건 불문), 아니면 B급(거래량 조건 통과)이에요. 원본 검증(선물 674종목)은 A급 690건 평균 +2.5R(익절3까지 보유), B급 478건 +0.1R, ③ 940건 +0.9R이고, A급은 여러 종목에서 한꺼번에 나와서 스캐너로 넓게 보는 쪽이 유리했어요. 코인 목록은 2026년 12월 20일 기준이라 몇 달마다 바뀌어요. "대기 중"은 지금 장세에 맞는 지정가 자리이고, "최근 신호"는 12봉(이틀) 안에 체결된 타점이에요. 줄을 누르면 그 코인 4시간봉 차트에 표시기가 켜져요.</details>`;
    const seg = () => el.querySelectorAll('[data-src]').forEach(b => b.classList.toggle('on', b.dataset.src === (this.cfg.src === 'my' ? 'my' : String(this.num())))); seg();
    el.querySelector('.tb-ctl').onclick = e => { const b = e.target.closest('button'); if(!b) return; if(b.dataset.src && b.dataset.src !== this.cfg.src){ this.cfg.src = b.dataset.src; this.save(); seg(); this.rows = null; this.load(true) } else if(b.dataset.a === 'reload'){ if(this.busy && LC.scanUi) LC.scanUi.busyMsg(this); this.load(true) } };
    el.querySelector('.tb-ctl').onchange = e => { const k = e.target.dataset.c; if(k === 'alert' || k === 'strict' || k === 'aOnly' || k === 'all'){ this.cfg[k] = e.target.checked; this.save(); if(k === 'all') this.render(); else if(k !== 'alert') this.load(true); else if(this.cfg.alert) this.load(false) } };
    el.querySelector('.tb-feed').onclick = e => { const a = e.target.closest('[data-a]'), r = e.target.closest('[data-s]'); if(!r) return; if(a){ e.stopPropagation(); return LC.scanUi.act(this.app, a.dataset.a, this.item((this.rows || []).find(x => x.s === r.dataset.s)), this.info()) } this.open(r.dataset.s) };
    /* 알림을 켰으면 다른 탭을 보고 있어도 확인해요 */
    setInterval(() => { const open = !document.hidden && !this.el.hidden && !this.app.asideHidden, age = Date.now() - this.at; if((open && age > 6e5) || (this.cfg.alert && age > 12e5)) this.load(false); else if((open || this.cfg.alert) && LC.scanUi.retry.due(this)) this.load('retry') }, 60000);
    if(this.cfg.alert) setTimeout(() => this.load(false), 40000);
  },
  onShow(on){ if(on){ this.render(); if(!this.rows || Date.now() - this.at > 6e5) this.load(false) } },
  info(){ return { name: '엘리엇', label: LC.IND.DEFS.EWS.label, tf: '4h' } },
  /* 줄을 공통 신호 모양으로 (🔔 · 📒): 최근 신호면 손절 · 익절, 대기 중이면 걸어 둘 가격 */
  item(r){ if(!r || r.err) return null; const x = r.recent, q = r.pend && r.pend[0];
    if(x) return { s: r.s, d: x.code <= 2 ? 1 : -1, k: 'new', t: x.t, at: x.t + 14400, fin: x.fin || null, age: x.age, px: x.entry, e: x.entry, sl: x.stop, tp: x.keep ? x.t3 : x.t1, tpN: x.keep ? '익절3' : '익절1', close: r.close, f: CODE[x.code] + gT(x.g), memo: `엘리엇 ${CODE[x.code]}${gT(x.g)} · 4시간봉 신호 (진입 ${LC.fmtPx(x.entry)})` };
    return q ? { s: r.s, d: q.code <= 2 ? 1 : -1, k: 'pend', t: q.t, at: q.t + 14400, age: 0, e: q.entry, sl: q.stop, tp: q.t1, tpN: '익절1', close: r.close, f: CODE[q.code] + gT(q.g), al: r.pend.map(y => [y.entry, `${CODE[y.code]} 대기가`, `엘리엇 ${CODE[y.code]} 대기 가격`]), memo: `엘리엇 ${CODE[q.code]}${gT(q.g)} · 4시간봉 대기 주문 (${LC.fmtPx(q.entry)})` } : null },
  open(sym){ const v = this.app.active || this.app.v; if(!v) return; if(v.tf !== '4h') v.tf = '4h'; this.app.openSymbol(sym, 'futures'); this.app.syncHeader && this.app.syncHeader();
    setTimeout(() => { const w = this.app.v; if(w && !w.inds.some(i => i.key === 'EWS')) w.addInd('EWS') }, 900) },
  /* 장세: BTC 현물 일봉, 알트 상태: 알트 12종 현물 일봉 (받아 둔 것을 차트 지표와 같이 써요) */
  async regimeMaps(p){ const alt = +p.useAlt !== 0, get = () => [LC.IND.ewHist('spot', 'BTCUSDT', '1d', null), alt ? LC.IND.ewAlt.rows(null) : 1]; let [rows, A] = get();
    for(let k = 0; (!rows || !A) && k < 40; k++){ await new Promise(r => setTimeout(r, 200)); [rows, A] = get() }
    return { f: LC.IND.ewAbove(rows, Math.round(+p.fLen)), l: LC.IND.ewAbove(rows, Math.round(+p.fLong)), ok: !!(rows && rows.length), au: alt && rows && Array.isArray(A) ? LC.IND.ewAlt.fn(rows, A, Math.round(+p.altDays), +p.altLag) : null, bl: rows && rows.length ? LC.IND.EW.lowFn(rows, Math.round(+p.s3Low) || 30) : null } },
  async load(force){
    if(this.busy){ if(force) this.again = true; return } if(!force && this.rows && Date.now() - this.at < 6e4) return; this.busy = true; const src = this.cfg.src, strict = this.cfg.strict, p = { ...this.params(), strict: strict ? 1 : 0 }, list = this.coins(), out = [], old = force === 'retry' && this.rows ? new Map(this.rows.filter(r => !r.err).map(r => [r.s, r])) : new Map(); let done = 0; this.prog = `0 / ${list.length}`; this.render();
    try{ const M = await this.regimeMaps(p), fu = t => LC.IND.ewPrevDay(M.f, t), lu = t => LC.IND.ewPrevDay(M.l, t), now = Math.floor(Date.now() / 1000), rg = (fu(now) ? (lu(now) ? 2 : 1) : (lu(now) ? 3 : 4)); this.regime = M.ok ? rg : null; this.alt = M.au ? M.au(now) : null; this.gap = M.bl ? M.bl(now) : null; this.low = rg === 4 && +p.s3 !== 0 && this.gap != null && this.gap <= 0.0001; this.p = p;
      const q = list.slice(), one = async () => { while(q.length){ const s = q.shift(); let row = old.get(s) || { s, err: true };
          if(row.err) try{ const c = await LC.scanKl(s, '4h', 1000);
            if(c.length > 60){ LC.sigLog && LC.sigLog.feed('ews', s, '4h', c); const R = LC.IND.ewCore(c, p, fu, lu, Math.pow(10, -LC.autoPrec(c[c.length - 1].close)), M.au, M.bl), last = c.length - 1;
              const pend = [1, 2, 3, 4, 7].filter(k => R.O[k].on && (!strict || R.pass[k])).map(k => ({ code: k, entry: R.O[k].entry, stop: R.O[k].stop, t1: R.O[k].t1, t: c[R.O[k].bar].time, g: k <= 2 && R.pass[k] ? R.gr : 0 }));
              const ls = R.sigs[R.sigs.length - 1], recent = ls && last - ls.i <= this.cfg.recent ? { code: ls.code, age: last - ls.i, entry: ls.entry, stop: ls.stop, t1: ls.t1, t2: ls.t2, t3: ls.t3, keep: ls.keep, t: c[ls.i].time, aligned: ls.aligned, g: ls.grade, fin: LC.scanUi.finOf(c, ls.i, ls.code <= 2 ? 1 : -1, { s: ls.stop, t: ls.keep ? ls.t3 : ls.t1 }) } : null;
              row = { s, pend, recent, close: c[last].close, n: c.length } } }catch(e){}
          out.push(row); done++; this.prog = `${done} / ${list.length}`; if(done % 5 === 0) this.status() } };
      await Promise.all(Array.from({ length: 5 }, one));
      if(this.cfg.src === src){ this.rows = list.map(s => out.find(x => x.s === s)).filter(Boolean); this.at = Date.now(); LC.scanUi.retry.plan(this, this.rows.filter(r => r.err).length, Math.floor(Date.now() / 144e5)); this.notify() }
    }catch(e){} finally{ this.busy = false; this.prog = ''; this.render(); if(this.again){ this.again = false; setTimeout(() => this.load(true), 50) } }
  },
  /* 새로 확정된 타점: 직전 봉 마감으로 체결된 것만 한 번씩. 알트 상태가 바뀌면(뒤처짐 구간 시작·끝) 한 번 */
  notify(){ const A = this.alt;
    /* 하락장에서 BTC가 신저가를 쓴 날: ③ 구간이 시작됐다고 하루 한 번 */
    if(this.low){ const d = Math.floor(Date.now() / 864e5); if(store.get('ewLowDay', 0) !== d){ store.set('ewLowDay', d); if(this.cfg.alert) LC.bigAlert({ tag:'타점 알림', title:'하락장 이탈 숏(③) 구간', sub:'BTC가 전일 종가로 30일 신저가를 썼어요. 오늘은 1파 저점을 깨는 숏이 유효해요 (최근 7일 하락이 10% 안쪽인 코인만)', dir:'down', dirText:'▼ 숏 구간', tone:'down' }) } }
    if(A){ const k = A.lag ? 1 : 0, was = store.get('ewAltLag', null); if(this.cfg.alert && was != null && was !== k){ const rg = this.regime, zone = k && (rg === 1 || rg === 2);
        LC.bigAlert({ tag:'알트 상태', title: k ? '알트가 BTC보다 뒤처진 구간 시작' : '알트 뒤처짐 구간 끝', sub:`메이저 알트가 BTC보다 ${fmtP(A.rel * 100)} (30일) · ${k ? (zone ? '롱 A급 구간 시작: 지금부터 나오는 ①② 롱은 A급' : '회복장이나 상승장이 되면 롱은 A급') : '이제 롱은 B급'} · 걸어 둔 롱 대기 주문의 포지션 크기를 확인하세요`, dir: k ? 'up' : 'down', dirText: k ? 'A급 구간' : 'B급', tone: k ? 'up' : 'down' }) }
      store.set('ewAltLag', k) }
    if(!this.cfg.alert || !this.rows) return; let ch = false;
    this.rows.forEach(r => { const x = r.recent; if(!x || x.age > 1) return; const id = r.s + ':' + x.t + ':' + x.code; if(this.seen[id]) return; this.seen[id] = 1; ch = true; const L = x.code <= 2, q = this.p || {}, w = Math.abs(x.entry - x.stop) / x.entry * 100, m = L ? (x.g === 1 ? +q.multA : x.g === 2 ? +q.multB : 1) : +q.multS, rk = (+q.riskPct || .5) * (isFinite(m) ? m : 1);
      LC.bigAlert({ tag:'타점 알림', title:`${nm(r.s)} ${CODE[x.code]}${gT(x.g)}`, sub:`4시간봉 · 진입 ${LC.fmtPx(x.entry)} · 손절 ${LC.fmtPx(x.stop)} (${w.toFixed(1)}%) · 익절 ${LC.fmtPx(x.t1)} / ${LC.fmtPx(x.t2)} / ${LC.fmtPx(x.t3)}${x.keep ? ' (익절3까지 보유)' : ''} · 위험 ${+rk.toFixed(2)}%면 계좌의 ${(rk / w * 100).toFixed(1)}%`, dir: L ? 'up' : 'down', dirText: L ? '▲ 롱' : '▼ 숏', tone: L ? 'up' : 'down', sym:r.s });
      LC.sigLog && LC.sigLog.add({ src:'ews', tf:'4h', s: r.s, d: L ? 1 : -1, e: x.entry, sl: x.stop, tp: x.keep ? x.t3 : x.t1, t: x.t, at: x.t + 14400, f: CODE[x.code] + gT(x.g) }) });
    if(ch){ const k = Object.keys(this.seen); if(k.length > 300) k.slice(0, k.length - 300).forEach(x => delete this.seen[x]); store.set('ewSeen', this.seen) } },
  status(){ if(!LC.scanUi) return; LC.scanUi.busyBtn(this); const h = this.el && this.el.querySelector('.tb-st'); if(h) h.textContent = LC.scanUi.stTxt(this) },
  render(){
    if(!this.el || this.el.hidden) return; const head = this.el.querySelector('.tb-head'), feed = this.el.querySelector('.tb-feed');
    if(!this.rows){ head.innerHTML = `<div class="tb-sum"><b>엘리엇 타점 현황</b> <span class="dim tb-st"></span></div>`; feed.innerHTML = `<div class="empty">${this.busy ? '코인들의 4시간봉을 받는 중이에요…' : '아직 받지 않았어요. 새로고침을 눌러 주세요.'}</div>`; this.status(); return }
    const rows = this.rows, rg = this.regime, A = this.alt, nP = rows.filter(r => r.pend && r.pend.length).length, nR = rows.filter(r => r.recent).length;
    head.innerHTML = `<div class="tb-sum"><b>${rows.length}개 코인: 대기 ${nP} · 최근 신호 ${nR}</b> <span class="dim tb-st"></span></div>
      <div class="tb-mk"><span class="${rg === 1 || rg === 2 ? 'up' : rg === 3 || this.low ? 'down' : 'dim'}">${rg ? (rg === 4 && this.low ? '하락장: 숏 ③ (BTC 30일 신저가, 오늘 유효)' : REGN[rg] + (rg === 4 && this.gap != null ? ` · 최저 종가보다 ${fmtP(this.gap * 100)}` : '')) + (rg <= 2 && A ? gT(A.lag ? 1 : 2) : '') : '장세 자료를 못 받았어요'}</span><span class="dim">${A ? `알트 BTC 대비 ${fmtP(A.rel * 100)}${A.lag ? ' (뒤처짐)' : ''} · ` : ''}4시간봉 · ${this.cfg.strict ? '엄선' : '전부'}${this.cfg.aOnly ? ' · A급만' : ''}</span></div>`;
    const sc = r => r.err ? 9 : r.recent ? 0 : r.pend.length ? 1 : 2, list = rows.filter(r => this.cfg.all || r.recent || (r.pend && r.pend.length)).sort((a, b) => sc(a) - sc(b) || (a.recent && b.recent ? a.recent.age - b.recent.age : 0));
    if(!list.length){ feed.innerHTML = `<div class="empty">대기 주문이나 최근 신호가 있는 코인이 없어요. 모든 코인을 보려면 "전부 보기"를 켜세요.</div>`; this.status(); return }
    feed.innerHTML = list.map(r => { let tag, val, sub;
      if(r.err){ tag = '<span class="dim">자료 없음</span>'; val = ''; sub = '이 코인의 봉을 받지 못했어요' }
      else if(r.recent){ const x = r.recent, L = x.code <= 2; tag = `<b class="tb-t ${L ? 'sig' : 'rest'}">${CODE[x.code]}${gT(x.g)}</b>`; val = `<span class="dim">${x.age}봉 전${x.fin === 'sl' ? ' · <span class="down">손절됨</span>' : x.fin === 'tp' ? ` · <span class="up">익절${x.keep ? 3 : 1} 닿음</span>` : ''}</span>`; sub = `진입 ${LC.fmtPx(x.entry)} · 손절 ${LC.fmtPx(x.stop)} · 익절1 ${LC.fmtPx(x.t1)}${x.keep ? ` · 익절3 ${LC.fmtPx(x.t3)}까지 보유` : ''}${x.aligned ? '' : ' · 엄선 탈락'}` }
      else if(r.pend.length){ tag = `<b class="tb-t hold">대기 중</b>`; val = `<span class="num">${LC.fmtPx(r.pend[0].entry)}</span>`; sub = r.pend.map(x => `${CODE[x.code].replace(/ (롱|숏)$/, '')}${gT(x.g)} 대기 ${LC.fmtPx(x.entry)}`).join(' · ') + ` · 지금 ${LC.fmtPx(r.close)}` }
      else { tag = '<span class="tb-t wait">없음</span>'; val = ''; sub = `지금 ${LC.fmtPx(r.close)}` }
      sub += LC.scanUi.acts(this.item(r));
      return `<div class="frow tb" data-s="${esc(r.s)}"><span><b>${esc(nm(r.s))}</b></span><span>${tag}</span><span class="num">${val}</span><small class="dim tb-2">${sub}</small></div>` }).join('');
    this.status();
  }
};
LC.panels.push(P); LC.ewScan = P;
})();
