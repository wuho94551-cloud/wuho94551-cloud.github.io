/* 경제 일정: 이번 주·다음 주 미국 주요 지표 발표 (FOMC, CPI, 고용…)
   내 서버가 켜져 있으면 서버에서, 아니면 공개 일정 파일에서 바로 받아요. */
(() => {
const { esc, store } = LC;
const KO = [
  [/^Core CPI/i, '근원 소비자물가 (CPI)'], [/^CPI/i, '소비자물가 (CPI)'], [/^Core PPI/i, '근원 생산자물가 (PPI)'], [/^PPI/i, '생산자물가 (PPI)'],
  [/^Core PCE/i, '근원 PCE 물가'], [/^PCE Price/i, 'PCE 물가'], [/^Non-Farm Employment Change/i, '비농업 고용'], [/^ADP Non-Farm/i, 'ADP 민간 고용'],
  [/^ADP Weekly/i, 'ADP 주간 고용'], [/^Unemployment Rate/i, '실업률'], [/^Unemployment Claims/i, '신규 실업수당 청구'], [/^Average Hourly Earnings/i, '시간당 임금'],
  [/^Federal Funds Rate/i, '기준금리 발표 (FOMC)'], [/^FOMC Statement/i, 'FOMC 성명'], [/^FOMC Press Conference/i, 'FOMC 기자회견'], [/^FOMC Meeting Minutes/i, 'FOMC 의사록'],
  [/^FOMC Economic Projections/i, 'FOMC 경제 전망'], [/^Fed Chair .* Speaks/i, '연준 의장 연설'], [/^FOMC Member (.+) Speaks/i, (m) => `FOMC 위원 연설 (${m[1]})`],
  [/GDP q\/q/i, 'GDP 성장률'], [/^Retail Sales/i, '소매판매'], [/^Core Retail Sales/i, '근원 소매판매'], [/^ISM Manufacturing PMI/i, 'ISM 제조업 지수'],
  [/^ISM Services PMI/i, 'ISM 서비스업 지수'], [/^Flash Manufacturing PMI/i, '제조업 PMI 예비치'], [/^Flash Services PMI/i, '서비스업 PMI 예비치'],
  [/^JOLTS Job Openings/i, '구인 건수 (JOLTS)'], [/^CB Consumer Confidence/i, '소비자신뢰지수'], [/UoM Consumer Sentiment/i, '미시간대 소비자심리'],
  [/UoM Inflation Expectations/i, '미시간대 기대 인플레이션'], [/^Durable Goods Orders/i, '내구재 주문'], [/^Core Durable Goods/i, '근원 내구재 주문'],
  [/^Pending Home Sales/i, '미결 주택 판매'], [/^New Home Sales/i, '신규 주택 판매'], [/^Existing Home Sales/i, '기존 주택 판매'], [/^Building Permits/i, '건축 허가'],
  [/^Crude Oil Inventories/i, '원유 재고'], [/^Empire State Manufacturing/i, '뉴욕 제조업 지수'], [/^Philly Fed Manufacturing/i, '필라델피아 제조업 지수'],
  [/^Trade Balance/i, '무역수지'], [/^Prelim GDP/i, 'GDP 잠정치'], [/^Bank Holiday/i, '미국 휴장']];
const ko = t => { for(const [re, k] of KO){ const m = t.match(re); if(m) return typeof k === 'function' ? k(m) : k } return t };
const kst = (ms, o) => new Date(ms).toLocaleString('ko-KR', { timeZone:'Asia/Seoul', hour12:false, ...o });
const left = ms => { const d = ms - Date.now(), a = Math.abs(d), mins = Math.round(a / 6e4), h = Math.floor(mins / 60), m = mins % 60;
  if(d < 0) return a < 30 * 6e4 ? '방금 발표' : '발표됨'; if(a < 6e4) return '곧 발표'; return (h >= 24 ? Math.floor(h / 24) + '일 ' + (h % 24) + '시간' : h ? h + '시간 ' + m + '분' : m + '분') + ' 뒤' };

const CAL = {
  list: (store.get('calCache', null) || {}).list || [], at: (store.get('calCache', null) || {}).at || 0,
  async load(force){
    if(!force && this.list.length && Date.now() - this.at < 30 * 6e4) return this.list;
    let rows = null;
    if(LC.srv && LC.srv.on){ try{ const d = await LC.srv.api('/calendar'); if(d && Array.isArray(d.list)) rows = d.list }catch(e){} }
    this.need = !rows && !this.list.length;
    if(rows){ this.list = rows.filter(x => x.country === 'USD' && ['High','Medium','Holiday'].includes(x.impact))
        .map(x => ({ t: Date.parse(x.date), title: x.title, ko: ko(x.title), imp: x.impact === 'High' ? 3 : x.impact === 'Medium' ? 2 : 0, fc: x.forecast || '', pv: x.previous || '', act: x.actual || '' }))
        .filter(x => isFinite(x.t)).sort((a, b) => a.t - b.t);
      this.at = Date.now(); store.set('calCache', { at:this.at, list:this.list }) }
    LC.bus && LC.bus.emit('cal', this.list); return this.list;
  },
  next(minImp = 3){ const now = Date.now(); return this.list.find(x => x.imp >= minImp && x.t > now - 30 * 6e4) },
  left, kst,
  /* 날짜별 목록 */
  html(opt = {}){
    const now = Date.now(), L = this.list.filter(x => x.imp >= (opt.min || 2));
    if(!L.length) return `<div class="empty">${this.at ? '이번 주 큰 일정이 없어요' : this.need ? '경제 일정은 우호 서버(v1.3 이상)를 거쳐 받아와요. 서버 코드를 새 버전으로 바꾸면 보여요.' : '일정을 불러오는 중이에요'}</div>`;
    let day = '';
    return L.map(x => { const d = kst(x.t, { month:'numeric', day:'numeric', weekday:'short' }), past = x.t < now - 30 * 6e4, soon = !past && x.t - now < 3 * 36e5;
      const h = d !== day ? `<div class="cal-d">${esc(d)}</div>` : ''; day = d;
      return h + `<div class="cal-r ${past ? 'past' : ''} ${soon ? 'soon' : ''}"><span class="num cal-t">${kst(x.t, { hour:'2-digit', minute:'2-digit' })}</span>
        <span class="cal-i i${x.imp}" title="${x.imp === 3 ? '영향 큼' : x.imp === 2 ? '영향 중간' : '휴장'}">${x.imp === 3 ? '★★★' : x.imp === 2 ? '★★' : '휴장'}</span>
        <span class="cal-n"><b>${esc(x.ko)}</b>${x.ko !== x.title ? `<small class="dim">${esc(x.title)}</small>` : ''}</span>
        <span class="cal-v num">${x.act ? `<b>${esc(x.act)}</b>` : ''}${x.fc ? `<small>예상 ${esc(x.fc)}</small>` : ''}${x.pv ? `<small class="dim">이전 ${esc(x.pv)}</small>` : ''}${!past ? `<small class="cal-l">${left(x.t)}</small>` : ''}</span></div>` }).join('');
  },
  modal(){
    LC.modal('경제 일정 · 미국', `<div class="cal-top"><label class="chk"><input type="checkbox" id="calHi" ${store.get('calHi', false) ? 'checked' : ''}> 영향 큰 것만</label>
      ${LC.app ? `<label class="chk"><input type="checkbox" id="calLn" ${store.get('calLines', true) ? 'checked' : ''}> 차트에 세로선 표시</label>` : ''}<span class="dim" style="margin-left:auto;font-size:11.5px">한국 시간 · 이번 주</span></div><div class="cal-list" id="calL"></div>`, mb => {
      const draw = () => { mb.querySelector('#calL').innerHTML = this.html({ min: store.get('calHi', false) ? 3 : 2 }) };
      mb.querySelector('#calHi').onchange = e => { store.set('calHi', e.target.checked); draw() };
      const ln = mb.querySelector('#calLn'); if(ln) ln.onchange = e => store.set('calLines', e.target.checked);
      draw(); this.load().then(draw) }, 'mid');
  },
  /* 차트: 영향 큰 일정에 세로 점선 */
  drawOn(ctx, d, A){
    if(!store.get('calLines', true) || !d.v || d.v.replay || (LC.TFMS[d.v.tf] || 0) > 4 * 36e5) return;
    const c = d.bars(); if(!c.length) return; const t0 = c[0].time, t1 = c[c.length - 1].time + 50 * d.tfSec();
    ctx.save(); ctx.font = '10.5px ' + (LC.FONT || 'sans-serif');
    this.list.filter(x => x.imp === 3 && x.t / 1000 >= t0 && x.t / 1000 <= t1).forEach(x => { const X = d.tToX(x.t / 1000); if(X == null || X < 0 || X > A.w) return;
      ctx.strokeStyle = 'rgba(240,185,11,.55)'; ctx.setLineDash([3, 4]); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(X, 18); ctx.lineTo(X, A.h); ctx.stroke(); ctx.setLineDash([]);
      const txt = x.ko.replace(/ \(.*\)$/, ''), w = ctx.measureText(txt).width + 8; ctx.fillStyle = 'rgba(240,185,11,.9)'; ctx.fillRect(X - w / 2, A.h - 18, w, 15);
      ctx.fillStyle = '#111'; ctx.textBaseline = 'middle'; ctx.textAlign = 'center'; ctx.fillText(txt, X, A.h - 10.5); ctx.textAlign = 'left' });
    ctx.restore();
  },
  /* 차트 아래 막대: 다음 큰 일정까지 남은 시간 */
  chip(){
    const b = document.getElementById('calChip'); if(!b) return; const n = this.next();
    b.innerHTML = n ? `<span>📅</span><b>${esc(n.ko.replace(/ \(.*\)$/, ''))}</b><span class="num">${left(n.t)}</span>` : '<span>📅</span>경제 일정';
    b.title = n ? `${n.ko} · ${kst(n.t, { month:'numeric', day:'numeric', weekday:'short', hour:'2-digit', minute:'2-digit' })} (한국 시간)${n.fc ? ' · 예상 ' + n.fc : ''}` : '이번 주 미국 경제 일정';
    b.classList.toggle('soon', !!n && n.t - Date.now() < 36e5 && n.t > Date.now() - 30 * 6e4);
  },
  init(){
    LC.overlays = LC.overlays || []; LC.overlays.push({ draw:(ctx, d, A) => this.drawOn(ctx, d, A) });
    const b = document.getElementById('calChip'); if(b) b.onclick = () => this.modal();
    const box = document.getElementById('calBox'), draw = () => { if(box) box.innerHTML = this.html({ min:2 }) };
    this.load().then(() => { this.chip(); draw() }).catch(() => {});
    setInterval(() => { this.chip(); draw() }, 30000); setInterval(() => this.load(true).then(() => { this.chip(); draw() }), 30 * 6e4);
    this.chip(); draw();
  }
};
LC.cal = CAL;
if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(() => CAL.init(), 1200)); else setTimeout(() => CAL.init(), 1200);
})();
