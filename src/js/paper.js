/* 오른쪽 창: 가상 매매(모의 선물 거래)와 내 현물 포트폴리오 */
(() => {
const { esc, store } = LC;
const FEE = 0.0004, START = 10000;
const uid = () => Math.random().toString(36).slice(2, 9);
const prices = {};          // 종목별 최신가 (선물)
let pollT = 0;

function livePx(sym){
  const v = LC.app.views.find(x => x.sym === sym && x.market === 'futures' && x.last);
  if(v) return v.last.close;
  const t = LC.app.tickers.futures[sym]; if(t && t.c) return t.c;
  return prices[sym];
}

/* 장부는 창이 여럿이어도 하나예요: 다른 창에서 사고팔았으면 그 장부를 이어서 써요 (LC.live) */
const fresh = () => ({ bal:START, pos:[], orders:[], hist:[] }), BOOK = LC.live('paper', fresh);
const PAPER = {
  id:'paper', label:'가상 매매',
  get st(){ return BOOK.get() },
  side:'long', type:'market',
  save(){ BOOK.set(this.st) },
  mount(el, app){
    this.el = el; this.app = app;
    el.innerHTML = `<div class="pp-scroll">
      <div class="pp-acc"><div><small>잔고</small><b class="num pp-bal"></b></div><div><small>평가 자산</small><b class="num pp-eq"></b></div><div><small>미실현 손익</small><b class="num pp-upnl"></b></div></div>
      <div class="pp-form">
        <div class="seg pp-side"><button data-s="long" class="on">롱</button><button data-s="short">숏</button></div>
        <div class="seg pp-type"><button data-t="market" class="on">시장가</button><button data-t="limit">지정가</button></div>
        <label class="pp-limit" hidden>주문 가격<input class="inp num" id="ppPrice" type="number" step="any"></label>
        <label>증거금 (USDT)<input class="inp num" id="ppAmt" type="number" step="any" min="1" value="100"></label>
        <div class="pp-pcts">${[10,25,50,100].map(p => `<button data-p="${p}">${p}%</button>`).join('')}</div>
        <label>레버리지 <b class="num" id="ppLevT">10x</b><input id="ppLev" type="range" min="1" max="100" value="10"></label>
        <div class="pp-two"><label>익절 가격<input class="inp num" id="ppTp" type="number" step="any" placeholder="선택"></label><label>손절 가격<input class="inp num" id="ppSl" type="number" step="any" placeholder="선택"></label></div>
        <div class="pp-info muted"></div>
        <button class="btn pri pp-go" id="ppGo">롱 주문</button>
        <p class="muted small">실제 돈은 오가지 않아요. 바이낸스 선물 실시간 가격으로 계산하고, 수수료 0.04%를 양쪽에 매겨요. 청산가는 대략 값이에요.</p>
      </div>
      <h5>포지션 <span class="dim pp-pn"></span></h5><div class="pp-pos"></div>
      <h5>대기 주문</h5><div class="pp-ord"></div>
      <h5>최근 거래 <button class="lnk" id="ppReset">처음부터 (잔고 ${START.toLocaleString()} USDT)</button></h5><div class="pp-hist"></div></div>`;
    const q = s => el.querySelector(s);
    q('.pp-side').onclick = e => { const b = e.target.closest('button'); if(!b) return; this.side = b.dataset.s; q('.pp-side').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); this.form() };
    q('.pp-type').onclick = e => { const b = e.target.closest('button'); if(!b) return; this.type = b.dataset.t; q('.pp-type').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
      q('.pp-limit').hidden = this.type !== 'limit'; if(this.type === 'limit' && !q('#ppPrice').value){ const p = livePx(this.sym); if(p) q('#ppPrice').value = p } this.form() };
    q('.pp-pcts').onclick = e => { const b = e.target.closest('button'); if(b){ q('#ppAmt').value = Math.floor(this.st.bal * b.dataset.p / 100 * 100) / 100; this.form() } };
    q('#ppLev').oninput = () => { q('#ppLevT').textContent = q('#ppLev').value + 'x'; this.form() };
    ['#ppAmt','#ppPrice','#ppTp','#ppSl'].forEach(s => q(s).oninput = () => this.form());
    q('#ppGo').onclick = () => this.submit();
    q('#ppReset').onclick = () => { BOOK.set(fresh()); this.render(); this.lines(); LC.toast('가상 매매를 처음부터 시작해요') };
    el.addEventListener('click', e => { const b = e.target.closest('[data-close],[data-cancel],[data-go]'); if(!b) return;
      if(b.dataset.close){ const p = this.st.pos.find(x => x.id === b.dataset.close); if(p) this.close(p, livePx(p.sym), '직접 종료') }
      if(b.dataset.cancel){ const o = this.st.orders.find(x => x.id === b.dataset.cancel); if(o){ this.st.bal += o.margin; this.st.orders = this.st.orders.filter(x => x !== o); this.save(); this.render(); this.lines() } }
      if(b.dataset.go) app.openSymbol(b.dataset.go, 'futures') });
    setInterval(() => this.tick(), 1000); LC.onStore(/^paper$/, () => { this.render(); this.lines() });
    this.render();
  },
  onSymbol(v){ this.sym = v.sym; this.form(); this.lines() },
  onShow(on){ if(on){ this.form(); this.render() } },
  form(){
    if(!this.el) return; const q = s => this.el.querySelector(s);
    const lev = +q('#ppLev').value, amt = +q('#ppAmt').value || 0, px = this.type === 'limit' ? +q('#ppPrice').value : livePx(this.sym);
    const long = this.side === 'long';
    q('#ppGo').textContent = `${esc(this.sym || '')} ${long ? '롱' : '숏'} ${this.type === 'limit' ? '지정가' : '시장가'} 주문`;
    q('#ppGo').className = 'btn pp-go ' + (long ? 'buy' : 'sell');
    if(!px){ q('.pp-info').textContent = this.app && this.app.v && this.app.v.market !== 'futures' ? '가상 매매는 선물 가격으로 해요. 선물로 바꾸면 바로 쓸 수 있어요.' : '가격을 기다리는 중…'; return }
    const size = amt * lev, liq = long ? px * (1 - 1/lev + 0.004) : px * (1 + 1/lev - 0.004);
    q('.pp-info').innerHTML = `포지션 크기 <b class="num">${LC.fmtN(size, 2)} USDT</b> · 수량 <b class="num">${(size/px).toPrecision(5)}</b><br>예상 청산가 <b class="num down">${LC.fmtPx(liq)}</b> · 수수료 약 <b class="num">${LC.fmtN(size*FEE, 2)}</b>`;
  },
  submit(){
    const q = s => this.el.querySelector(s), sym = this.sym;
    if(!sym || !this.app.v || this.app.v.market !== 'futures') return LC.toast('가상 매매는 선물 차트에서 할 수 있어요');
    const margin = +q('#ppAmt').value, lev = +q('#ppLev').value, tp = +q('#ppTp').value || null, sl = +q('#ppSl').value || null;
    const px = this.type === 'limit' ? +q('#ppPrice').value : livePx(sym);
    if(!(margin > 0) || !px) return LC.toast('증거금과 가격을 확인해 주세요');
    const fee = margin * lev * FEE;
    if(margin + fee > this.st.bal) return LC.toast('잔고가 모자라요');
    const long = this.side === 'long';
    if(tp && (long ? tp <= px : tp >= px)) return LC.toast('익절 가격이 진입가 반대쪽에 있어요');
    if(sl && (long ? sl >= px : sl <= px)) return LC.toast('손절 가격이 진입가 반대쪽에 있어요');
    if(this.type === 'limit'){
      this.st.bal -= margin; this.st.orders.push({ id:uid(), sym, side:this.side, price:px, margin, lev, tp, sl, t:Date.now(), above: px > livePx(sym) });
      LC.toast(`${sym} ${long ? '롱' : '숏'} 지정가 ${LC.fmtPx(px)} 주문을 걸었어요`);
    } else this.open({ sym, side:this.side, entry:px, margin, lev, tp, sl });
    this.save(); this.render(); this.lines();
  },
  open(o){
    const fee = o.margin * o.lev * FEE; this.st.bal -= o.margin + fee;
    this.st.pos.push({ id:uid(), sym:o.sym, side:o.side, entry:o.entry, margin:o.margin, lev:o.lev, qty:o.margin*o.lev/o.entry, tp:o.tp, sl:o.sl, t:Date.now() });
    LC.toast(`${o.sym} ${o.side === 'long' ? '롱' : '숏'} ${LC.fmtPx(o.entry)} 체결 · ${o.lev}x`, o.side === 'long' ? 'up' : 'down');
  },
  pnl(p, px){ return (p.side === 'long' ? px - p.entry : p.entry - px) * p.qty },
  liq(p){ return p.side === 'long' ? p.entry * (1 - 1/p.lev + 0.004) : p.entry * (1 + 1/p.lev - 0.004) },
  close(p, px, reason){
    if(!px) return; const pnl = this.pnl(p, px), fee = p.qty * px * FEE;
    const back = reason === '강제 청산' ? 0 : Math.max(0, p.margin + pnl - fee);
    this.st.bal += back; this.st.pos = this.st.pos.filter(x => x !== p);
    const real = back - p.margin;
    this.st.hist.unshift({ sym:p.sym, side:p.side, entry:p.entry, exit:px, lev:p.lev, pnl:real, roe:real/p.margin*100, reason, t:Date.now() }); this.st.hist = this.st.hist.slice(0, 50);
    LC.toast(`${p.sym} ${reason} · ${real >= 0 ? '+' : ''}${LC.fmtN(real, 2)} USDT`, real >= 0 ? 'up' : 'down', 7000); if(reason !== '직접 종료') LC.beep(real >= 0 ? 880 : 300, 0.2);
    this.save(); this.render(); this.lines();
  },
  async tick(){
    const syms = [...new Set([...this.st.pos.map(p => p.sym), ...this.st.orders.map(o => o.sym)])];
    if(syms.some(s => !livePx(s) || !LC.app.views.some(v => v.sym === s)) && Date.now() - pollT > 2000){
      pollT = Date.now(); try{ (await LC.getJSON(`${LC.EP.futures.rest}/ticker/price`)).forEach(x => prices[x.symbol] = +x.price) }catch(e){} }
    let changed = false;
    for(const o of [...this.st.orders]){ const px = livePx(o.sym); if(!px) continue;
      if(o.above ? px >= o.price : px <= o.price){ this.st.orders = this.st.orders.filter(x => x !== o); this.st.bal += o.margin; this.open({...o, entry:o.price}); changed = true } }
    for(const p of [...this.st.pos]){ const px = livePx(p.sym); if(!px) continue; const long = p.side === 'long';
      if(long ? px <= this.liq(p) : px >= this.liq(p)) this.close(p, px, '강제 청산');
      else if(p.tp && (long ? px >= p.tp : px <= p.tp)) this.close(p, p.tp, '익절');
      else if(p.sl && (long ? px <= p.sl : px >= p.sl)) this.close(p, p.sl, '손절') }
    if(changed){ this.save(); this.lines() }
    if(!this.el.hidden || changed) this.render();
  },
  render(){
    if(!this.el) return; const q = s => this.el.querySelector(s);
    let upnl = 0, used = 0;
    const pos = this.st.pos.map(p => { const px = livePx(p.sym), pnl = px ? this.pnl(p, px) : 0; upnl += pnl; used += p.margin;
      return `<div class="pp-row"><div class="pp-r1"><button class="lnk" data-go="${esc(p.sym)}"><b>${esc(p.sym.replace(/USDT$/,''))}</b></button> <span class="tag ${p.side === 'long' ? 'up' : 'down'}">${p.side === 'long' ? '롱' : '숏'} ${+p.lev}x</span>
        <span class="num ${pnl >= 0 ? 'up' : 'down'}">${pnl >= 0 ? '+' : ''}${LC.fmtN(pnl, 2)} (${LC.fmtPct(pnl/p.margin*100)})</span><button class="btn sm" data-close="${esc(p.id)}">종료</button></div>
        <div class="pp-r2 num dim">진입 ${LC.fmtPx(p.entry)} · 지금 ${px ? LC.fmtPx(px) : '-'} · 청산 ${LC.fmtPx(this.liq(p))}${p.tp ? ' · 익절 ' + LC.fmtPx(p.tp) : ''}${p.sl ? ' · 손절 ' + LC.fmtPx(p.sl) : ''}</div></div>` }).join('');
    const ord = this.st.orders.map(o => `<div class="pp-row"><div class="pp-r1"><b>${esc(o.sym.replace(/USDT$/,''))}</b> <span class="tag ${o.side === 'long' ? 'up' : 'down'}">${o.side === 'long' ? '롱' : '숏'} ${+o.lev}x</span><span class="num">${LC.fmtPx(o.price)} · ${LC.fmtN(o.margin, 2)} USDT</span><button class="btn sm" data-cancel="${esc(o.id)}">취소</button></div></div>`).join('');
    const hist = this.st.hist.slice(0, 20).map(h => `<div class="pp-row"><div class="pp-r1"><b>${esc(h.sym.replace(/USDT$/,''))}</b> <span class="tag">${h.side === 'long' ? '롱' : '숏'} ${+h.lev}x · ${esc(h.reason)}</span><span class="num ${h.pnl >= 0 ? 'up' : 'down'}">${h.pnl >= 0 ? '+' : ''}${LC.fmtN(h.pnl, 2)} (${LC.fmtPct(h.roe)})</span></div>
      <div class="pp-r2 num dim">${LC.fmtPx(h.entry)} → ${LC.fmtPx(h.exit)} · ${new Date(h.t).toLocaleString('ko-KR', {month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit'})}</div></div>`).join('');
    q('.pp-bal').textContent = LC.fmtN(this.st.bal, 2);
    q('.pp-eq').textContent = LC.fmtN(this.st.bal + used + upnl + this.st.orders.reduce((s, o) => s + o.margin, 0), 2);
    q('.pp-upnl').innerHTML = `<span class="${upnl >= 0 ? 'up' : 'down'}">${upnl >= 0 ? '+' : ''}${LC.fmtN(upnl, 2)}</span>`;
    q('.pp-pn').textContent = this.st.pos.length ? this.st.pos.length + '개' : '';
    q('.pp-pos').innerHTML = pos || '<div class="empty sm">열린 포지션이 없어요</div>';
    q('.pp-ord').innerHTML = ord || '<div class="empty sm">대기 주문이 없어요</div>';
    q('.pp-hist').innerHTML = hist || '<div class="empty sm">아직 거래가 없어요</div>';
  },
  /* 차트에 진입·청산·익절·손절 가격선 */
  lines(){
    LC.app.views.forEach(v => {
      (v.paperLines || []).forEach(l => { try{ v.series.removePriceLine(l) }catch(e){} }); v.paperLines = [];
      if(v.market !== 'futures') return;
      this.st.pos.filter(p => p.sym === v.sym).forEach(p => {
        const add = (price, color, title, style = 0) => v.paperLines.push(v.series.createPriceLine({ price, color, title, lineWidth:1, lineStyle:style, axisLabelVisible:true }));
        add(p.entry, p.side === 'long' ? '#5b9cf6' : '#f0616d', `가상 ${p.side === 'long' ? '롱' : '숏'} ${p.lev}x`);
        add(this.liq(p), '#b38cff', '청산', 2); if(p.tp) add(p.tp, '#5b9cf6', '익절', 2); if(p.sl) add(p.sl, '#f0616d', '손절', 2) });
      this.st.orders.filter(o => o.sym === v.sym).forEach(o => v.paperLines.push(v.series.createPriceLine({ price:o.price, color:'#8a94a6', title:'가상 지정가', lineWidth:1, lineStyle:1, axisLabelVisible:true })));
    });
  }
};

/* 포트폴리오: 현물 보유 코인의 평단가·수량으로 손익 보기 */
const HAVE = LC.live('pf', () => []);
const PF = {
  id:'pf', label:'포트폴리오',
  get rows(){ return HAVE.get() }, set rows(v){ HAVE.set(v) }, px:{},
  mount(el, app){
    this.el = el; this.app = app;
    el.innerHTML = `<div class="pp-scroll"><div class="pp-acc"><div><small>평가 금액</small><b class="num pf-val">-</b></div><div><small>매수 금액</small><b class="num pf-cost">-</b></div><div><small>손익</small><b class="num pf-pnl">-</b></div></div>
      <form class="pf-form"><input class="inp" id="pfCoin" placeholder="코인 (예: BTC)" autocomplete="off" aria-label="코인"><input class="inp num" id="pfQty" type="number" step="any" placeholder="수량" aria-label="수량">
        <input class="inp num" id="pfAvg" type="number" step="any" placeholder="평단가 (USDT)" aria-label="평단가"><button class="btn pri">추가</button></form>
      <p class="muted small pad">바이낸스 현물 가격으로 5초마다 계산해요. 같은 코인을 다시 넣으면 평단가를 합쳐 줘요. 이 브라우저에 저장되고, 서버 동기화를 켜 두면 다른 기기에도 같이 올라가요.</p>
      <div class="pf-list"></div></div>`;
    el.querySelector('.pf-form').onsubmit = e => { e.preventDefault();
      const c = el.querySelector('#pfCoin').value.trim().toUpperCase().replace(/USDT$/, ''), qn = +el.querySelector('#pfQty').value, a = +el.querySelector('#pfAvg').value;
      if(!/^[A-Z0-9]{1,15}$/.test(c) || !(qn > 0) || !(a > 0)) return LC.toast('코인, 수량, 평단가를 확인해 주세요');
      const ex = this.rows.find(r => r.c === c);
      if(ex){ const tq = ex.q + qn; ex.a = (ex.a*ex.q + a*qn) / tq; ex.q = tq } else this.rows.push({ c, q:qn, a });
      HAVE.set(this.rows); e.target.reset(); this.refresh() };
    el.querySelector('.pf-list').onclick = e => { const b = e.target.closest('[data-del]'); if(b){ this.rows = this.rows.filter(r => r.c !== b.dataset.del); this.render() }
      const g = e.target.closest('[data-go]'); if(g) app.openSymbol(g.dataset.go + 'USDT', 'spot') };
    setInterval(() => { if(!this.el.hidden) this.refresh() }, 5000);
  },
  onShow(on){ if(on) this.refresh() },
  async refresh(){
    if(this.rows.length){ try{ const syms = JSON.stringify(this.rows.map(r => r.c + 'USDT'));
      (await LC.getJSON(`${LC.EP.spot.rest}/ticker/price?symbols=${encodeURIComponent(syms)}`)).forEach(x => this.px[x.symbol.replace(/USDT$/, '')] = +x.price) }catch(e){
      try{ (await LC.getJSON(`${LC.EP.spot.rest}/ticker/price`)).forEach(x => { if(x.symbol.endsWith('USDT')) this.px[x.symbol.slice(0, -4)] = +x.price }) }catch(e2){} } }
    this.render();
  },
  render(){
    let val = 0, cost = 0;
    const list = this.rows.map(r => { const p = this.px[r.c], v = p ? p*r.q : null, c = r.a*r.q; if(v != null){ val += v; cost += c }
      const pnl = v != null ? v - c : null;
      return `<div class="pp-row"><div class="pp-r1"><button class="lnk" data-go="${esc(r.c)}"><b>${esc(r.c)}</b></button><span class="num">${v != null ? LC.fmtN(v, 2) + ' USDT' : '가격 없음'}</span>
        <span class="num ${pnl >= 0 ? 'up' : 'down'}">${pnl != null ? (pnl >= 0 ? '+' : '') + LC.fmtN(pnl, 2) + ' (' + LC.fmtPct(pnl/c*100) + ')' : '-'}</span><button class="btn sm" data-del="${esc(r.c)}" aria-label="${esc(r.c)} 빼기">빼기</button></div>
        <div class="pp-r2 num dim">${r.q} 개 · 평단 ${LC.fmtPx(r.a)} · 지금 ${p ? LC.fmtPx(p) : '-'}</div></div>` }).join('');
    this.el.querySelector('.pf-list').innerHTML = list || '<div class="empty sm">위에서 보유 코인을 넣어 보세요</div>';
    const pnl = val - cost;
    this.el.querySelector('.pf-val').textContent = this.rows.length ? LC.fmtN(val, 2) : '-';
    this.el.querySelector('.pf-cost').textContent = this.rows.length ? LC.fmtN(cost, 2) : '-';
    this.el.querySelector('.pf-pnl').innerHTML = this.rows.length ? `<span class="${pnl >= 0 ? 'up' : 'down'}">${pnl >= 0 ? '+' : ''}${LC.fmtN(pnl, 2)} (${LC.fmtPct(cost ? pnl/cost*100 : 0)})</span>` : '-';
  }
};
LC.panels.push(PAPER, PF);
LC.paper = PAPER;
})();
