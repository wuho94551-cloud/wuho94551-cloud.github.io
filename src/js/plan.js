/* 진입 계획 카드: 포지션 도구(롱/숏)를 고르고 "계획"을 누르면 차트 위에 떠요.
   계좌 크기 × 위험 % 로 수량·규모·증거금을 정하고, 수수료를 뺀 손익비, 본전 가격, 격리 청산가(대략)를 보여 줘요.
   손잡이를 끌어 가격을 바꾸면 카드도 바로 따라 바뀌어요. "알림 3개 걸기"로 진입·손절·익절 가격에 알림선을 한 번에 걸어요. */
(() => {
const { esc, store } = LC;
const DEF = { acct:null, pct:1, lev:10, inOrd:'limit', tpOrd:'limit', fM:0.02, fT:0.05, mmr:0.5 };
const cfg = () => Object.assign({}, DEF, store.get('riskCfg', {}));
const usd = x => x == null || !isFinite(x) ? '-' : '$' + (Math.abs(x) >= 1e5 ? LC.fmtBig(x) : Math.abs(x) >= 100 ? x.toLocaleString('en-US', { maximumFractionDigits:0 }) : x.toFixed(2));
const pc = x => (x >= 0 ? '+' : '') + x.toFixed(2) + '%';
const qtyFmt = q => !isFinite(q) ? '-' : q >= 1000 ? q.toLocaleString('en-US', { maximumFractionDigits:0 }) : q >= 1 ? q.toFixed(3).replace(/\.?0+$/, '') : q.toPrecision(3);

/* 계산만 따로 (시험하기 쉽게) */
function calc(e, s, t, c){
  const long = t > e, risk1 = Math.abs(e - s), fIn = (c.inOrd === 'market' ? c.fT : c.fM) / 100, fTp = (c.tpOrd === 'market' ? c.fT : c.fM) / 100, fSl = c.fT / 100, mmr = c.mmr / 100;
  const R = { long, e, s, t, rrGross: risk1 ? Math.abs(t - e) / risk1 : 0 };
  const lossU = risk1 + e * fIn + s * fSl, gainU = Math.abs(t - e) - e * fIn - t * fTp;   /* 1개당 (수수료 포함) */
  R.rrNet = lossU > 0 ? gainU / lossU : 0;
  R.be = long ? e * (1 + fIn) / (1 - fSl) : e * (1 - fIn) / (1 + fSl);   /* 시장가로 나올 때 본전 */
  R.liq = long ? e * (1 - 1 / c.lev + mmr) : e * (1 + 1 / c.lev - mmr);
  R.levMax = Math.max(1, Math.floor(1 / (risk1 / e + mmr) * 10) / 10);
  R.liqFirst = long ? R.liq >= s : R.liq <= s;
  if(c.acct > 0 && c.pct > 0 && lossU > 0){ R.riskUsd = c.acct * c.pct / 100; R.qty = R.riskUsd / lossU; R.notional = R.qty * e; R.margin = R.notional / c.lev;
    R.gainUsd = R.qty * gainU; R.fees = R.qty * (e * fIn + t * fTp); R.levNeed = R.notional / c.acct }
  return R;
}

const PL = LC.plan = {
  calc, cfg,
  open(it, D){
    this.close(); if(!it || it.type !== 'pos' || !D) return;
    const box = D.v.box, el = document.createElement('div'); el.className = 'pl-card'; box.appendChild(el); this.cur = { it, D, el };
    el.addEventListener('pointerdown', e => { e.stopPropagation();
      /* 제목 줄을 잡고 끌면 카드를 옮겨요 (자리는 기억해요) */
      if(!e.target.closest('.pl-h') || e.target.closest('button') || LC.app.isPhone) return; e.preventDefault(); const br = box.getBoundingClientRect(), r0 = el.getBoundingClientRect(), dx = e.clientX - r0.left, dy = e.clientY - r0.top;
      const mv = ev => { const x = Math.max(0, Math.min(br.width - 60, ev.clientX - br.left - dx)), y = Math.max(0, Math.min(br.height - 40, ev.clientY - br.top - dy)); Object.assign(el.style, { left: x + 'px', top: y + 'px', right: 'auto' }); store.set('plPos', { x, y }) };
      const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up) }; addEventListener('pointermove', mv); addEventListener('pointerup', up) });
    { const P = store.get('plPos', null); if(P && !LC.app.isPhone){ const br = box.getBoundingClientRect(); Object.assign(el.style, { left: Math.min(P.x, Math.max(0, br.width - 340)) + 'px', top: Math.min(P.y, Math.max(0, br.height - 120)) + 'px', right: 'auto' }) } } el.addEventListener('mousedown', e => e.stopPropagation()); el.addEventListener('wheel', e => e.stopPropagation(), { passive:true });
    el.addEventListener('input', e => { const k = e.target.dataset.k; if(!k) return; const c = cfg(); const v = e.target.value; c[k] = ['inOrd', 'tpOrd'].includes(k) ? v : v === '' ? null : Math.max(0, +v); store.set('riskCfg', c); this.draw(true); D.render && D.render() });
    el.addEventListener('click', e => { const b = e.target.closest('button'); if(!b) return; const a = b.dataset.a;
      if(a === 'x') return this.close();
      if(a === 'al') return this.alerts();
      if(a === 'jr') return LC.journal && LC.journal.fromPos(it, D.v);
      if(a === 'cp'){ const q = el.dataset.qty; if(q && navigator.clipboard) navigator.clipboard.writeText(q).then(() => LC.toast('수량 ' + q + '을 복사했어요', 'ok', 1800)).catch(() => {}); return }
      if(b.dataset.o){ const c = cfg(); c[b.dataset.o] = b.dataset.v; store.set('riskCfg', c); this.draw(true) } });
    this.sig = ''; this.draw(true); this.timer = setInterval(() => this.draw(), 300) },
  close(){ if(this.cur){ this.cur.el.remove(); this.cur = null } clearInterval(this.timer) },
  draw(force){
    const C = this.cur; if(!C) return; const { it, D, el } = C;
    if(!D.items.includes(it) || !document.body.contains(D.v.box)) return this.close();
    const p = it.pts, e = p[0].p, s = p[1].p, t = p[2] ? p[2].p : e + 2 * (e - s), c = cfg(), sig = [e, s, t, JSON.stringify(c), D.v.sym].join('|');
    if(!force && sig === this.sig) return; this.sig = sig;
    const R = calc(e, s, t, c), prec = D.v.prec, px = v => LC.fmtN(v, prec), base = LC.assets ? LC.assets.coinBase(D.v.sym) : D.v.sym, typing = el.contains(document.activeElement) && document.activeElement.tagName === 'INPUT';
    const warn = [];
    if(R.liqFirst) warn.push(['bad', `레버리지 ${c.lev}배면 손절(${px(s)})보다 청산(${px(R.liq)})이 먼저예요. ${R.levMax}배 아래로 낮추세요.`]);
    if(R.levNeed && R.levNeed > c.lev) warn.push(['bad', `이 규모는 레버리지 ${c.lev}배로 계좌가 모자라요 (적어도 ${Math.ceil(R.levNeed * 10) / 10}배 필요).`]);
    if(R.rrNet < 1) warn.push(['warn', `수수료를 빼면 손익비가 ${R.rrNet.toFixed(2)}예요. 목표를 넓히거나 손절을 좁혀 보세요.`]);
    const K = (k, v, sub, cls) => `<div class="pl-k"><span>${k}</span><b class="num ${cls || ''}">${v}</b>${sub ? `<small class="dim">${sub}</small>` : ''}</div>`;
    const seg = (k, v, n) => `<button data-o="${k}" data-v="${v}" class="${c[k] === v ? 'on' : ''}">${n}</button>`;
    const inp = (k, w, step, ph) => `<input class="inp num" data-k="${k}" type="number" step="${step}" min="0" value="${c[k] == null ? '' : c[k]}" placeholder="${ph || ''}" style="width:${w}px">`;
    const head = `<div class="pl-h"><b class="${R.long ? 'up' : 'down'}">${R.long ? '롱' : '숏'} 진입 계획</b><span class="dim">${esc(base)}</span><button data-a="x" class="pl-x" aria-label="닫기">✕</button></div>`;
    const form = `<div class="pl-f"><label>계좌 ${inp('acct', 86, 'any', 'USDT')}</label><label>위험 ${inp('pct', 46, '0.1')}%</label><label>레버리지 ${inp('lev', 46, '1')}배</label>
      <div class="pl-seg"><span>진입</span>${seg('inOrd', 'limit', '지정가')}${seg('inOrd', 'market', '시장가')}</div><div class="pl-seg"><span>익절</span>${seg('tpOrd', 'limit', '지정가')}${seg('tpOrd', 'market', '시장가')}</div>
      <details class="pl-more"><summary>수수료 · 유지 증거금</summary><label>지정가 ${inp('fM', 54, '0.005')}%</label><label>시장가 ${inp('fT', 54, '0.005')}%</label><label>유지 증거금률 ${inp('mmr', 50, '0.1')}%</label><small class="dim">손절은 시장가로 나간다고 봐요. 청산가는 격리 기준 대략이에요.</small></details></div>`;
    const body = `<div class="pl-g">${K('진입', px(e))}${K('손절', px(s), pc((s - e) / e * 100), 'down')}${K('익절', px(t), pc((t - e) / e * 100), 'up')}
      ${K('수량', R.qty ? qtyFmt(R.qty) + ' ' + esc(base) : '-', R.notional ? '규모 ' + usd(R.notional) : '계좌를 넣으면 나와요')}${K('증거금', R.margin ? usd(R.margin) : '-', R.margin && c.acct ? '계좌의 ' + (R.margin / c.acct * 100).toFixed(1) + '%' : '')}
      ${K('잃는 돈 (손절)', R.riskUsd ? '−' + usd(R.riskUsd) : '-', '수수료 포함', 'down')}${K('버는 돈 (익절)', R.gainUsd ? '+' + usd(R.gainUsd) : '-', R.fees ? '수수료 ' + usd(R.fees) + ' 뺀 값' : '', 'up')}
      ${K('손익비', R.rrNet.toFixed(2), '수수료 전 ' + R.rrGross.toFixed(2))}${K('본전 가격', px(R.be), '수수료까지')}${K('청산가 (격리)', px(R.liq), `${c.lev}배 · 최대 ${R.levMax}배`, R.liqFirst ? 'down' : '')}</div>
      ${warn.map(([k, w]) => `<div class="pl-w ${k}">${w}</div>`).join('')}
      <div class="pl-b"><button data-a="al" class="btn pri">알림 3개 걸기</button><button data-a="jr" class="btn">일지에 기록</button>${R.qty ? '<button data-a="cp" class="btn">수량 복사</button>' : ''}</div>`;
    el.dataset.qty = R.qty ? qtyFmt(R.qty) : '';
    if(typing){ const g = el.querySelector('.pl-body'); if(g){ g.innerHTML = body; el.querySelector('.pl-h').outerHTML = head; return } }
    const open = el.querySelector('.pl-more') && el.querySelector('.pl-more').open;
    el.innerHTML = head + form + `<div class="pl-body">${body}</div>`; if(open) el.querySelector('.pl-more').open = true },
  /* 진입·손절·익절 가격에 알림선 (이미 같은 가격에 있으면 건너뛰어요) */
  alerts(){ const C = this.cur; if(!C) return; const { it, D } = C, p = it.pts, e = p[0].p, s = p[1].p, t = p[2] ? p[2].p : e + 2 * (e - s), now = D.v.last ? D.v.last.time : Math.floor(Date.now() / 1000);
    const have = D.items.filter(x => x.type === 'alert').map(x => x.pts[0].p); let n = 0;
    [[e, '진입'], [s, '손절'], [t, '익절']].forEach(([pr, nm]) => { if(have.some(h => Math.abs(h - pr) <= Math.abs(pr) * 1e-6)) return; D.add({ type:'alert', pts:[{ t: now, p: pr }], note: nm }); n++ });
    D.sel = it; D.msel = null; D.updateBar && D.updateBar(); D.render && D.render(); LC.srv && LC.srv.pushAlerts && LC.srv.pushAlerts();
    LC.toast(n ? `알림 ${n}개를 걸었어요 (진입·손절·익절)` : '세 가격 모두 이미 알림이 있어요', 'ok', 2500) }
};
})();
