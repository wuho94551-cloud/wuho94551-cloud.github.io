/* 여러 분봉 요약: 5분·15분·1시간·4시간·1일의 추세(VWT 방향)와 RSI를 차트 오른쪽 위에 한 줄로. 누르면 그 분봉으로 바뀌어요 */
(() => {
const TFS = [['5m','5분'],['15m','15분'],['1h','1시간'],['4h','4시간'],['1d','1일']];
const keyOf = v => v ? v.sym + '|' + v.market : '';
const calc = c => {
  const D = LC.IND.DEFS, V = D.VWT.calc(c, { period:100, mult:1.5, preset:'직접', theme:'네온' }, null)._vwt || [];
  const r = LC.IND.rsiCalc(c.map(b => b.close), 14), rsi = r[r.length - 1];
  return { tr: V.length ? V[V.length - 1].t : 0, rsi: rsi == null ? null : rsi };
};
const M = LC.mtf = {
  on: LC.store.get('mtfOn', true), data:{}, key:'', busy:false, at:0, el:null,
  init(){
    this.el = document.createElement('div'); this.el.className = 'mtf';
    this.el.onclick = e => { const b = e.target.closest('[data-tf]'); const v = LC.app && LC.app.v; if(b && v && v.tf !== b.dataset.tf){ v.setTf(b.dataset.tf); LC.app.syncHeader && LC.app.syncHeader() } };
    setInterval(() => this.place(), 1000);
  },
  toggle(){ this.on = !this.on; LC.store.set('mtfOn', this.on); if(this.on){ this.key = ''; this.place() } else if(this.el){ this.el.remove(); (LC.app.views || []).forEach(o => { const x = o.box.querySelector('.lg1'); if(x){ x.style.maxWidth = ''; x.parentElement.style.top = '' } }) }
    LC.toast(this.on ? '여러 분봉 요약을 켰어요' : '여러 분봉 요약을 껐어요', 'ok') },
  /* 1초마다: 자리 맞추기, 종목이 바뀌었거나 1분이 지났으면 새로 받기 */
  place(){
    const v = LC.app && LC.app.v; if(!this.on || !v || !this.el){ if(this.el) this.el.remove(); return }
    if(v.market === 'hl' || v.replay){ this.el.remove(); const x = v.box.querySelector('.lg1'); if(x){ x.style.maxWidth = ''; x.parentElement.style.top = '' } return }
    if(this.el.parentNode !== v.box) v.box.appendChild(this.el);
    let w = 60; try{ w = v.chart.priceScale('right').width() }catch(e){} this.el.style.right = (w + 8) + 'px';
    /* 시·고·저·종 줄이 이 띠 밑으로 들어가지 않게, 자리가 모자라면 그 줄을 띠 앞에서 꺾어요 (휴대폰은 띠가 아래에 있어서 해당 없음) */
    { const l1 = v.box.querySelector('.lg1'); (LC.app.views || []).forEach(o => { const x = o.box.querySelector('.lg1'); if(x && x !== l1){ x.style.maxWidth = ''; x.parentElement.style.top = '' } });
      if(l1){ const top = innerWidth > 760 && this.el.offsetWidth, lg = l1.parentElement, avail = top ? this.el.getBoundingClientRect().left - l1.getBoundingClientRect().left - 10 : 0;
        /* 자리가 넉넉하면 줄 폭만 줄이고, 좁으면 범례 전체를 띠 아래로 내려요 */
        l1.style.maxWidth = top && avail >= 420 ? avail + 'px' : ''; lg.style.top = top && avail < 420 ? (this.el.offsetHeight + 10) + 'px' : '' } }
    const k = keyOf(v); if(k !== this.key){ this.key = k; this.data = {}; this.render(); this.refresh() }
    else if(Date.now() - this.at > 60000 && !document.hidden) this.refresh();
    this.el.querySelectorAll('[data-tf]').forEach(b => b.classList.toggle('cur', b.dataset.tf === v.tf));
  },
  async refresh(){
    const v = LC.app && LC.app.v; if(!v || this.busy) return; const k = keyOf(v); this.busy = true; this.at = Date.now();
    try{ const out = {};
      await Promise.all(TFS.map(async ([tf]) => { try{
        const rows = await LC.getJSON(`${LC.EP[v.market].rest}/klines?symbol=${v.sym}&interval=${tf}&limit=300`, 8000);
        out[tf] = calc(rows.map(r => ({ time:Math.floor(r[0]/1000), open:+r[1], high:+r[2], low:+r[3], close:+r[4], volume:+r[5] }))) }catch(e){} }));
      if(k === keyOf(LC.app.v)){ this.data = out; this.render() }
    } finally { this.busy = false }
  },
  render(){
    if(!this.el) return; const v = LC.app && LC.app.v;
    this.el.innerHTML = TFS.map(([tf, n]) => { const d = this.data[tf];
      const cls = !d ? '' : d.tr > 0 ? 'up' : d.tr < 0 ? 'dn' : '', arrow = !d ? '·' : d.tr > 0 ? '▲' : d.tr < 0 ? '▼' : '–';
      const rs = d && d.rsi != null ? Math.round(d.rsi) : null, rc = rs == null ? '' : rs >= 70 ? 'hot' : rs <= 30 ? 'cold' : '';
      return `<button data-tf="${tf}" class="${cls} ${v && v.tf === tf ? 'cur' : ''}" title="${n}: VWT 추세 ${d ? (d.tr > 0 ? '상승' : '하락') : '불러오는 중'}${rs != null ? ' · RSI ' + rs : ''} (누르면 이 분봉으로)"><b>${n}</b><i>${arrow}</i><small class="${rc}">${rs == null ? '' : rs}</small></button>` }).join('');
    LC.app && LC.app.mTfMarks && LC.app.mTfMarks();
  }
};
M.init();
})();
