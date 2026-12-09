/* 오른쪽 창 "타점": 엘리엇 타점 스캐너. "엘리엇 타점 표시기"의 엄선 규칙 ①②④⑦(⑤는 켰을 때)를 20개 코인 4시간봉에 한꺼번에 돌려
   지금 대기 중인 타점(장세에 맞는 것만)과 최근 신호(12봉 안)를 보여요. 원본 파인 "엘리엇 타점 스캐너"를 옮긴 것.
   창을 열었을 때(또는 알림을 켰을 때)만 봉을 받아요. */
(() => {
const { esc, store } = LC;
const COINS = ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'ADA', 'AVAX', 'LINK', 'BNB', 'LTC', 'SUI', 'NEAR', 'AAVE', 'UNI', 'TRX', 'BCH', 'ZEC', 'ENA', 'HYPE', 'INJ'].map(b => b + 'USDT');
const nm = s => s.replace(/^1000/, '').replace(/USDT$/, ''), CODE = { 1:'① 돌파 롱', 2:'② 눌림 롱', 4:'④ 반등 숏', 5:'⑤ 5파 끝 숏', 7:'⑦ ABC 끝 숏' };
const REGN = ['', '회복장: 롱 ①②', '상승장: 롱 ②', '조정장: 숏 ④⑦', '하락장: 쉰다'];
const P = {
  id:'ews', label:'엘리엇 타점 스캐너', icon:'<path d="M3 17l4-7 4 4 4-9 6 12"/><circle cx="15" cy="5" r="1.6"/>',
  cfg: Object.assign({ alert:false, src:'base', strict:true, recent:12 }, store.get('ewScan', {})), rows: null, at: 0, busy: false, seen: store.get('ewSeen', {}),
  save(){ store.set('ewScan', this.cfg) },
  params(){ const v = this.app && this.app.v, i = v && v.inds.find(x => x.key === 'EWS'); return { ...LC.IND.DEFS.EWS.params, ...(i ? i.params : {}), s3: 0 } },
  coins(){ if(this.cfg.src !== 'my') return COINS; const L = LC.panels.find(x => x.id === 'list'), fav = (L && L.favs ? L.favs('futures') : store.get('favs_futures', [])).filter(s => s && /USDT$/.test(s) && !s.includes(':')); return fav.length ? [...new Set(fav)].slice(0, 30) : COINS },
  mount(el, app){
    this.el = el; this.app = app;
    el.innerHTML = `<div class="flow-ctl tb-ctl"><span class="seg"><button data-src="base">주요 20개</button><button data-src="my">내 목록</button></span>
        <label class="chk" title="장세와 거래량 조건을 통과한 자리만 보여요 (원본 기본값)"><input type="checkbox" data-c="strict" ${this.cfg.strict ? 'checked' : ''}>엄선</label>
        <label class="chk" title="사이트가 열려 있는 동안 20분마다 확인해서, 새로 확정된 타점을 알려요"><input type="checkbox" data-c="alert" ${this.cfg.alert ? 'checked' : ''}>새 타점 알림</label>
        <button class="hb" data-a="reload" title="지금 다시 받기">새로고침</button></div>
      <div class="tb-head"></div><div class="feed tb-feed"></div>
      <details class="tb-foot muted"><summary>이 표 읽는 법</summary>엘리엇 타점 표시기의 ①②④⑦(⑤는 켰을 때) 규칙을 각 코인의 4시간봉(최근 1,000봉)에 그대로 돌린 결과예요. 장세는 BTC 현물 일봉이 50일·200일 평균 위인지(전일 확정)로 정해요. 회복장은 ① 돌파·② 눌림 롱, 상승장은 ② 눌림 롱, 조정장은 ④ 반등·⑤ 5파 끝 숏만 보고, 하락장은 쉬어요. "대기 중"은 지금 장세에 맞는 지정가 자리이고, "최근 신호"는 12봉(이틀) 안에 체결된 타점이에요. ③ 이탈 숏은 원본 스캐너처럼 뺐어요. 줄을 누르면 그 코인 4시간봉 차트에 표시기가 켜져요.</details>`;
    const seg = () => el.querySelectorAll('[data-src]').forEach(b => b.classList.toggle('on', b.dataset.src === this.cfg.src)); seg();
    el.querySelector('.tb-ctl').onclick = e => { const b = e.target.closest('button'); if(!b) return; if(b.dataset.src && b.dataset.src !== this.cfg.src){ this.cfg.src = b.dataset.src; this.save(); seg(); this.rows = null; this.load(true) } else if(b.dataset.a === 'reload'){ if(this.busy && LC.scanUi) LC.scanUi.busyMsg(this); this.load(true) } };
    el.querySelector('.tb-ctl').onchange = e => { const k = e.target.dataset.c; if(k === 'alert' || k === 'strict'){ this.cfg[k] = e.target.checked; this.save(); if(k === 'strict') this.load(true); else if(this.cfg.alert) this.load(false) } };
    el.querySelector('.tb-feed').onclick = e => { const r = e.target.closest('[data-s]'); if(r) this.open(r.dataset.s) };
    setInterval(() => { if(document.hidden) return; const open = !this.el.hidden && !this.app.asideHidden, age = Date.now() - this.at; if((open && age > 6e5) || (this.cfg.alert && age > 12e5)) this.load(false) }, 60000);
    if(this.cfg.alert) setTimeout(() => this.load(false), 40000);
  },
  onShow(on){ if(on){ this.render(); if(!this.rows || Date.now() - this.at > 6e5) this.load(false) } },
  open(sym){ const v = this.app.active || this.app.v; if(!v) return; if(v.tf !== '4h') v.tf = '4h'; this.app.openSymbol(sym, 'futures'); this.app.syncHeader && this.app.syncHeader();
    setTimeout(() => { const w = this.app.v; if(w && !w.inds.some(i => i.key === 'EWS')) w.addInd('EWS') }, 900) },
  /* 장세: BTC 현물 일봉 (받아 둔 것을 차트 지표와 같이 써요) */
  async regimeMaps(p){ let rows = LC.IND.ewHist('spot', 'BTCUSDT', '1d', null); for(let k = 0; !rows && k < 30; k++){ await new Promise(r => setTimeout(r, 200)); rows = LC.IND.ewHist('spot', 'BTCUSDT', '1d', null) }
    return { f: LC.IND.ewAbove(rows, Math.round(+p.fLen)), l: LC.IND.ewAbove(rows, Math.round(+p.fLong)), ok: !!(rows && rows.length) } },
  async load(force){
    if(this.busy){ if(force) this.again = true; return } if(!force && this.rows && Date.now() - this.at < 6e4) return; this.busy = true; const src = this.cfg.src, strict = this.cfg.strict, p = { ...this.params(), strict: strict ? 1 : 0 }, list = this.coins(), out = []; let done = 0; this.prog = `0 / ${list.length}`; this.render();
    try{ const M = await this.regimeMaps(p), fu = t => LC.IND.ewPrevDay(M.f, t), lu = t => LC.IND.ewPrevDay(M.l, t), now = Math.floor(Date.now() / 1000), rg = (fu(now) ? (lu(now) ? 2 : 1) : (lu(now) ? 3 : 4)); this.regime = M.ok ? rg : null;
      const q = list.slice(), one = async () => { while(q.length){ const s = q.shift(); let row = { s, err: true };
          try{ const r = await LC.getJSON(`${LC.EP.futures.rest}/klines?symbol=${s}&interval=4h&limit=1000`), c = r.map(k => ({ time: Math.floor(k[0] / 1000), open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] }));
            if(c.length > 60){ const R = LC.IND.ewCore(c, p, fu, lu, Math.pow(10, -LC.autoPrec(c[c.length - 1].close))), last = c.length - 1, reg = R.regime, ok = LC.IND.EW.regOkOf;
              const pend = [1, 2, 4, 7].filter(k => R.O[k].on && (!strict || R.pass[k])).map(k => ({ code: k, entry: R.O[k].entry }));
              const ls = R.sigs.filter(x => x.code !== 3).slice(-1)[0], recent = ls && last - ls.i <= this.cfg.recent ? { code: ls.code, age: last - ls.i, entry: ls.entry, stop: ls.stop, t1: ls.t1, t: c[ls.i].time, aligned: ls.aligned } : null;
              row = { s, pend, recent, close: c[last].close, n: c.length } } }catch(e){}
          out.push(row); done++; this.prog = `${done} / ${list.length}`; if(done % 5 === 0) this.status() } };
      await Promise.all(Array.from({ length: 5 }, one));
      if(this.cfg.src === src){ this.rows = list.map(s => out.find(x => x.s === s)).filter(Boolean); this.at = Date.now(); this.notify() }
    }catch(e){} finally{ this.busy = false; this.prog = ''; this.render(); if(this.again){ this.again = false; setTimeout(() => this.load(true), 50) } }
  },
  /* 새로 확정된 타점: 직전 봉 마감으로 체결된 것만 한 번씩 */
  notify(){ if(!this.cfg.alert || !this.rows) return; let ch = false;
    this.rows.forEach(r => { const x = r.recent; if(!x || x.age > 1) return; const id = r.s + ':' + x.t + ':' + x.code; if(this.seen[id]) return; this.seen[id] = 1; ch = true; const L = x.code <= 2;
      LC.bigAlert({ tag:'타점 알림', title:`${nm(r.s)} ${CODE[x.code]}`, sub:`4시간봉 · 진입 ${LC.fmtPx(x.entry)} · 손절 ${LC.fmtPx(x.stop)} · 익절1 ${LC.fmtPx(x.t1)}`, dir: L ? 'up' : 'down', dirText: L ? '▲ 롱' : '▼ 숏', tone: L ? 'up' : 'down', sym:r.s }) });
    if(ch){ const k = Object.keys(this.seen); if(k.length > 300) k.slice(0, k.length - 300).forEach(x => delete this.seen[x]); store.set('ewSeen', this.seen) } },
  status(){ LC.scanUi && LC.scanUi.busyBtn(this); const h = this.el && this.el.querySelector('.tb-st'); if(h) h.textContent = this.busy ? `불러오는 중 ${this.prog || ''}` : this.at ? `${Math.max(0, Math.round((Date.now() - this.at) / 60000))}분 전 확인` : '' },
  render(){
    if(!this.el || this.el.hidden) return; const head = this.el.querySelector('.tb-head'), feed = this.el.querySelector('.tb-feed');
    if(!this.rows){ head.innerHTML = `<div class="tb-sum"><b>엘리엇 타점 현황</b> <span class="dim tb-st"></span></div>`; feed.innerHTML = `<div class="empty">${this.busy ? '코인들의 4시간봉을 받는 중이에요…' : '아직 받지 않았어요. 새로고침을 눌러 주세요.'}</div>`; this.status(); return }
    const rows = this.rows, rg = this.regime, nP = rows.filter(r => r.pend && r.pend.length).length, nR = rows.filter(r => r.recent).length;
    head.innerHTML = `<div class="tb-sum"><b>${rows.length}개 코인: 대기 ${nP} · 최근 신호 ${nR}</b> <span class="dim tb-st"></span></div>
      <div class="tb-mk"><span class="${rg === 1 || rg === 2 ? 'up' : rg === 3 ? 'down' : 'dim'}">${rg ? REGN[rg] : '장세 자료를 못 받았어요'}</span><span class="dim">4시간봉 · ${this.cfg.strict ? '엄선' : '전부'}</span></div>`;
    const sc = r => r.err ? 9 : r.recent ? 0 : r.pend.length ? 1 : 2, list = rows.slice().sort((a, b) => sc(a) - sc(b) || (a.recent && b.recent ? a.recent.age - b.recent.age : 0));
    feed.innerHTML = list.map(r => { let tag, val, sub;
      if(r.err){ tag = '<span class="dim">자료 없음</span>'; val = ''; sub = '이 코인의 봉을 받지 못했어요' }
      else if(r.recent){ const x = r.recent, L = x.code <= 2; tag = `<b class="tb-t ${L ? 'sig' : 'rest'}">${CODE[x.code]}</b>`; val = `<span class="dim">${x.age}봉 전</span>`; sub = `진입 ${LC.fmtPx(x.entry)} · 손절 ${LC.fmtPx(x.stop)} · 익절1 ${LC.fmtPx(x.t1)}${x.aligned ? '' : ' · 엄선 탈락'}` }
      else if(r.pend.length){ tag = `<b class="tb-t hold">대기 중</b>`; val = `<span class="num">${LC.fmtPx(r.pend[0].entry)}</span>`; sub = r.pend.map(x => `${CODE[x.code].replace(/ (롱|숏)$/, '')} 대기 ${LC.fmtPx(x.entry)}`).join(' · ') + ` · 지금 ${LC.fmtPx(r.close)}` }
      else { tag = '<span class="tb-t wait">없음</span>'; val = ''; sub = `지금 ${LC.fmtPx(r.close)}` }
      return `<div class="frow tb" data-s="${esc(r.s)}"><span><b>${esc(nm(r.s))}</b></span><span>${tag}</span><span class="num">${val}</span><small class="dim tb-2">${sub}</small></div>` }).join('');
    this.status();
  }
};
LC.panels.push(P); LC.ewScan = P;
})();
