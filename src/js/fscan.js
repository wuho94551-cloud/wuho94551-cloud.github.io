/* 오른쪽 창 "페이드": 엘리어트 페이드 v2.2 규칙을 알트코인 여러 개에 1시간봉으로 한꺼번에 돌려,
   지금 지정가를 걸어야 하는 코인과 보유 중인 코인을 보여요. 창을 열었을 때(또는 알림을 켰을 때)만 봉을 받아요. */
(() => {
const { esc, store } = LC;
const nm = s => s.replace(/^1000/, '').replace(/USDT$/, '');
/* 주요 알트 33개. 돌파 탭과 따로 정해요 (그쪽 목록은 원본 추세 돌파가 고른 코인이라 해마다 바뀌어요). tools/rules.js도 이 줄을 읽어요 */
const COINS = 'ETH SOL XRP DOGE BNB 1000PEPE NEAR ENA LINK ADA SUI UNI XMR AVAX AAVE BCH TAO WLD ZEC LTC TRX XLM ETC DOT FIL HBAR 1000SHIB ICP INJ OP APT QNT QTUM'.split(' ');
const P = {
  id:'fs', label:'엘리어트 페이드 스캐너', icon:'<path d="M3 16l4-8 4 6 3-4 3 3 4-7"/><circle cx="14" cy="10" r="1.4"/>',
  cfg: Object.assign({ alert:false, src:'tb' }, store.get('fScan', {})), rows: null, at: 0, busy: false, seen: store.get('fSeen', {}),
  save(){ store.set('fScan', this.cfg) },
  /* 차트에 페이드 지표를 넣어 설정을 바꿨다면 그 설정으로 훑어요 */
  params(){ const v = this.app && this.app.v, i = v && v.inds.find(x => x.key === 'EFADE' && !x._tmp); return { ...LC.IND.DEFS.EFADE.params, ...(i ? i.params : {}) } },
  coins(){ const base = COINS.map(b => b + 'USDT'); if(this.cfg.src !== 'my') return base;
    const L = LC.panels.find(x => x.id === 'list'), fav = (L && L.favs ? L.favs('futures') : store.get('favs_futures', [])).filter(s => s && /USDT$/.test(s) && s !== 'BTCUSDT' && !s.includes(':')); return fav.length ? [...new Set(fav)].slice(0, 40) : base },
  mount(el, app){
    this.el = el; this.app = app;
    el.innerHTML = `<div class="flow-ctl tb-ctl"><span class="seg"><button data-src="tb">주요 알트 33개</button><button data-src="my">내 목록</button></span>
        <label class="chk" title="사이트가 열려 있는 동안 10분마다 확인해서, 새로 지정가를 걸어야 하는 코인을 알려요"><input type="checkbox" data-c="alert" ${this.cfg.alert ? 'checked' : ''}>새 신호 알림</label>
        <button class="hb" data-a="reload" title="지금 다시 받기">새로고침</button></div>
      <div class="tb-head"></div><div class="feed tb-feed"></div>
      <details class="tb-foot muted"><summary>이 표 읽는 법</summary>엘리어트 페이드 v2.2 규칙을 각 코인의 1시간봉(최근 1,000봉)에 그대로 돌린 결과예요. "지정가 대기"는 지금 주문을 걸어 둘 자리이고, 남은 시간이 지나거나 먼저 P0에 닿으면 취소예요. "보유 중"은 규칙대로 했다면의 상태라 실제 내 계좌와는 상관없어요. 차트에 넣은 페이드 지표의 설정을 그대로 써요 (B 스프링과 4H 스윙은 1시간봉을 묶어 만든 4시간봉으로 계산). 줄을 누르면 그 코인 1시간봉이 열려요.</details>`;
    const seg = () => el.querySelectorAll('[data-src]').forEach(b => b.classList.toggle('on', b.dataset.src === this.cfg.src)); seg();
    el.querySelector('.tb-ctl').onclick = e => { const b = e.target.closest('button'); if(!b) return; if(b.dataset.src && b.dataset.src !== this.cfg.src){ this.cfg.src = b.dataset.src; this.save(); seg(); this.rows = null; this.load(true) } else if(b.dataset.a === 'reload'){ if(this.busy && LC.scanUi) LC.scanUi.busyMsg(this); this.load(true) } };
    el.querySelector('.tb-ctl').onchange = e => { if(e.target.dataset.c === 'alert'){ this.cfg.alert = e.target.checked; this.save(); if(this.cfg.alert) this.load(false) } };
    el.querySelector('.tb-feed').onclick = e => { const a = e.target.closest('[data-a]'), r = e.target.closest('[data-s]'); if(!r) return; if(a){ e.stopPropagation(); return LC.scanUi.act(this.app, a.dataset.a, this.item((this.rows || []).find(x => x.s === r.dataset.s)), this.info()) } this.open(r.dataset.s) };
    /* 알림을 켰으면 다른 탭을 보고 있어도 확인해요 */
    setInterval(() => { const open = !document.hidden && !this.el.hidden && !this.app.asideHidden, age = Date.now() - this.at; if((open && age > 3e5) || (this.cfg.alert && age > 6e5)) this.load(false); else if((open || this.cfg.alert) && LC.scanUi.retry.due(this)) this.load('retry') }, 60000);
    if(this.cfg.alert) setTimeout(() => this.load(false), 30000);
  },
  onShow(on){ if(on){ this.render(); if(!this.rows || Date.now() - this.at > 3e5) this.load(false) } },
  info(){ return { name: '엘리어트 페이드', label: LC.IND.DEFS.EFADE.label, tf: '1h' } },
  /* 줄을 공통 신호 모양으로 (🔔 · 📒): 지정가 대기면 걸어 둘 가격과 손절가, 보유 중이면 손절가와 다음 익절가. at = 대기 주문이면 주문이 나온 때, 보유 중이면 체결된 때 */
  item(r){ const k = r ? this.kind(r) : ''; if(k !== 'pend' && k !== 'hold') return null; const a = r.st.act, side = a.dir > 0 ? '롱' : '숏', tp = a.stage === 0 ? a.t1 : a.stage === 1 ? a.t2 : NaN;
    return { by: 'fs', s: r.s, d: a.dir, k, t: a.id, at: k === 'hold' ? r.last - a.bars * 3600 : a.id + 3600, rk: a.risk, age: k === 'hold' ? a.bars : 0, px: a.eP, e: a.eP, sl: a.sP, tp, tpN: a.stage === 1 ? 'TP2' : 'TP1', close: r.st.close, f: a.kind === 'B' ? 'B' : '', ...(k === 'pend' ? { al: [[a.eP, '지정가'], [a.sP, '손절가']] } : {}), memo: `엘리어트 페이드 · 1시간봉 ${side} ${k === 'pend' ? '지정가 대기' : '보유'} (진입 ${LC.fmtPx(a.eP)})` } },
  open(sym){ this.app.openSig({ s: sym, src: 'fs', tf: '1h' }) },
  async load(force){
    if(this.busy){ if(force) this.again = true; return } if(!force && this.rows && Date.now() - this.at < 6e4) return; this.busy = true; const src = this.cfg.src, p = this.params(), D = LC.IND.DEFS.EFADE, list = this.coins(), out = [], old = force === 'retry' && this.rows ? new Map(this.rows.filter(r => !r.err).map(r => [r.s, r])) : new Map(); let done = 0; this.prog = `0 / ${list.length}`; this.render();
    try{ if(+p.filt !== 0) await LC.IND.btcReady('1h');
      const q = list.slice(), one = async () => { while(q.length){ const s = q.shift(); let row = old.get(s) || { s, err: true };
          if(row.err) try{ const c = await LC.scanKl(s, '1h', 1000);
            if(c.length > 100){ const o = D.calc(c, p, {}, null); LC.sigLog && LC.sigLog.feed('fs', s, '1h', c); LC.evid.put('fs', s, '1h', o); if(o._st) row = { s, st: o._st, n: c.length, last: c[c.length - 1].time } } }catch(e){}
          out.push(row); done++; this.prog = `${done} / ${list.length}`; if(done % 5 === 0) this.status() } };
      await Promise.all(Array.from({ length: 5 }, one));
      if(this.cfg.src === src){ this.rows = list.map(s => out.find(x => x.s === s)).filter(Boolean); this.at = Date.now(); this.p = p; LC.scanUi.retry.plan(this, this.rows.filter(r => r.err).length, Math.floor(Date.now() / 36e5)); this.notify(); }
    }catch(e){} finally{ this.busy = false; this.prog = ''; this.render(); if(this.again){ this.again = false; setTimeout(() => this.load(true), 50) } }
  },
  /* pend = 지정가 대기, hold = 보유 중, wait = 신호 기다림, quiet = 조용해서 진입 금지, short = 봉이 모자람 */
  kind(r){ if(!r.st) return 'err'; const s = r.st; return s.act ? (s.act.hold ? 'hold' : 'pend') : r.n < 760 ? 'short' : !s.volOk && +(this.p || this.params()).filt !== 0 ? 'quiet' : 'wait' },
  notify(){ if(!this.cfg.alert || !this.rows) return; let ch = false;
    this.rows.forEach(r => { if(this.kind(r) !== 'pend') return; const a = r.st.act; if(this.seen[r.s] === a.id) return; this.seen[r.s] = a.id; ch = true; const g = { src:'fs', tf:'1h', d: a.dir, t: a.id }, ev = LC.evid.line(r.s, g);
      LC.bigAlert({ tag:'페이드 알림', title:`${nm(r.s)} ${a.dir > 0 ? '롱' : '숏'} 지정가 ${LC.fmtPx(a.eP)}`, sub:`손절 ${LC.fmtPx(a.sP)} · TP1 ${LC.fmtPx(a.t1)} · ${a.left}시간 안에 체결 안 되면 취소`, dir: a.dir > 0 ? 'up' : 'down', dirText: a.dir > 0 ? '▲ 롱 대기' : '▼ 숏 대기', tone: a.dir > 0 ? 'up' : 'down', ...(ev ? { list: [ev] } : {}), sym:r.s, sig: g });
      LC.sigLog && LC.sigLog.add({ src:'fs', tf:'1h', s: r.s, d: a.dir, e: a.eP, sl: a.sP, tp: a.t1, t: a.id, at: a.id + 3600, lim: r.last + (a.left + 1) * 3600, cx: a.t1, f: a.kind === 'B' ? 'B' : '' }) });
    if(ch) store.set('fSeen', this.seen) },
  status(){ if(!LC.scanUi) return; LC.scanUi.busyBtn(this); const h = this.el && this.el.querySelector('.tb-st'); if(h) h.textContent = LC.scanUi.stTxt(this) },
  render(){
    if(!this.el || this.el.hidden) return; const head = this.el.querySelector('.tb-head'), feed = this.el.querySelector('.tb-feed'), rc = store.get('riskCfg', {}), R = rc.acct && rc.pct ? rc.acct * rc.pct / 100 : null;
    const money = x => R ? (x >= 0 ? '+' : '−') + '$' + Math.abs(x * R).toFixed(Math.abs(x * R) >= 100 ? 0 : 2) : (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(2) + 'R';
    if(!this.rows){ head.innerHTML = `<div class="tb-sum"><b>엘리어트 페이드 현황</b> <span class="dim tb-st"></span></div>`; feed.innerHTML = `<div class="empty">${this.busy ? '코인들의 1시간봉을 받는 중이에요…' : '아직 받지 않았어요. 새로고침을 눌러 주세요.'}</div>`; this.status(); return }
    const K = r => this.kind(r), rows = this.rows, cnt = k => rows.filter(r => K(r) === k).length, p = this.p || this.params(), any = rows.find(r => r.st), f = +p.filt !== 0;
    head.innerHTML = `<div class="tb-sum"><b>${rows.length}개 코인: 지정가 대기 ${cnt('pend')} · 보유 ${cnt('hold')}</b> <span class="dim tb-st"></span></div>
      <div class="tb-mk">${any && f ? `<span><span class="${any.st.bL ? 'up' : 'down'}">롱 ${any.st.bL ? '받음' : '안 받음'}</span> · <span class="${any.st.bS ? 'up' : 'down'}">숏 ${any.st.bS ? '받음' : '안 받음'}</span> <span class="dim">(BTC 30일 ${any.st.br >= 0 ? '+' : ''}${any.st.br.toFixed(1)}%)</span></span>` : '<span class="dim">상황 필터 꺼짐</span>'}<span class="dim">기준 ${p.th}% · 한 번 손절 ${R ? '$' + R.toFixed(2) : '1R'}${+p.useB ? ' · B 켜짐' : ''}</span></div>${LC.sigHist ? LC.sigHist.line('fs') : ''}`;
    const ord = { pend:0, hold:1, wait:2, quiet:3, short:4, err:5 }, list = rows.slice().sort((a, b) => ord[K(a)] - ord[K(b)] || (K(a) === 'pend' ? b.st.act.id - a.st.act.id : K(a) === 'hold' ? a.st.act.bars - b.st.act.bars : (b.st ? b.st.atrp || 0 : 0) - (a.st ? a.st.atrp || 0 : 0)));
    feed.innerHTML = list.map(r => { const k = K(r), s = r.st, a = s && s.act; let tag, val, sub;
      if(k === 'err'){ tag = '<span class="dim">자료 없음</span>'; val = ''; sub = '이 코인의 봉을 받지 못했어요' }
      else if(k === 'pend'){ tag = `<b class="tb-t sig">지정가 대기</b>`; val = `<b class="${a.dir > 0 ? 'up' : 'down'}">${a.kind === 'B' ? 'B ' : ''}${a.dir > 0 ? '롱' : '숏'} ${LC.fmtPx(a.eP)}</b>`;
        sub = `손절 ${LC.fmtPx(a.sP)} · TP1 ${LC.fmtPx(a.t1)} (${money((a.t1 - a.eP) * a.dir / a.risk * (+p.tp1 / 100))}) · ${a.left}시간 남음${R ? ` · 수량 ${(R / a.risk).toPrecision(4)}개` : ''}` }
      else if(k === 'hold'){ tag = `<b class="tb-t hold">보유 중</b>`; val = `<span class="${a.pnl >= 0 ? 'up' : 'down'}">${a.dir > 0 ? '롱' : '숏'} ${money(a.pnl)}</span>`;
        sub = `${a.bars}시간째 · 진입 ${LC.fmtPx(a.eP)} · 손절 ${LC.fmtPx(a.sP)}${a.stage === 0 ? ` · TP1 ${LC.fmtPx(a.t1)}` : a.stage === 1 ? ` · TP1 완료, TP2 ${LC.fmtPx(a.t2)}` : ' · TP2 완료'}` }
      else if(k === 'short'){ tag = `<span class="tb-t wait">봉 부족</span>`; val = ''; sub = '상장한 지 얼마 안 돼 30일 평균을 낼 수 없어요' }
      else if(k === 'quiet'){ tag = `<span class="tb-t rest">진입 금지</span>`; val = `<span class="dim">봉폭 ${s.atrp != null ? s.atrp.toFixed(2) : '-'}%</span>`; sub = `너무 조용해요 (기준 ${p.vol}% 넘어야 함)` }
      else { tag = `<span class="tb-t wait">신호 대기</span>`; val = `<span class="dim">봉폭 ${s.atrp != null ? s.atrp.toFixed(2) : '-'}%</span>`; sub = `지금 ${LC.fmtPx(s.close)}${s.watchB ? ' · B 스프링 감시 중' : ''}${s.done ? ` · 최근 ${s.done}거래 ${(s.sum >= 0 ? '+' : '−') + Math.abs(s.sum).toFixed(2)}R` : ''}` }
      sub += LC.scanUi.acts(this.item(r));
      return `<div class="frow tb" data-s="${esc(r.s)}"><span><b>${esc(nm(r.s))}</b></span><span>${tag}</span><span class="num">${val}</span><small class="dim tb-2">${sub}</small></div>` }).join('');
    this.status();
  }
};
LC.panels.push(P); LC.fScan = P;
})();
