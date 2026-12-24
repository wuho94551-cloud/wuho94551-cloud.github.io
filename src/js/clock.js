/* 마감 시계: 봉 마감(1분~한 달) · 펀딩 정산 · 미국장 장전/개장/마감 · 옵션 만기(일·주·월·분기) · 큰 경제 발표까지 남은 시간.
   줄마다 종을 켜 두면 그 시각 N초 전에 소리와 알림으로 알려 줘요 (이 창을 닫아도, 탭만 열려 있으면). */
(() => {
const { esc, store } = LC;
const H = 36e5, D = 864e5;
const BARS = [['1m', '1분', 6e4], ['3m', '3분', 18e4], ['5m', '5분', 3e5], ['15m', '15분', 9e5], ['30m', '30분', 18e5], ['1h', '1시간', H], ['2h', '2시간', 2 * H], ['4h', '4시간', 4 * H], ['6h', '6시간', 6 * H], ['8h', '8시간', 8 * H], ['12h', '12시간', 12 * H], ['1d', '하루', D]];
const LEADS = [0, 10, 30, 60, 300];   /* 종을 누를 때마다: 꺼짐 → 10초 → 30초 → 1분 → 5분 전 */
const leadTxt = s => s >= 60 ? (s / 60) + '분 전' : s + '초 전';

/* 미국 동부 시간 (서머타임 자동) */
const NYF = new Intl.DateTimeFormat('en-US', { timeZone:'America/New_York', hour12:false, year:'numeric', month:'numeric', day:'numeric', hour:'numeric', minute:'numeric', weekday:'short' });
const ny = ms => { const o = {}; NYF.formatToParts(new Date(ms)).forEach(p => o[p.type] = p.value); return { y:+o.year, mo:+o.month, d:+o.day, h:+o.hour % 24, mi:+o.minute, wd:['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(o.weekday) } };
const nyToUtc = (y, mo, d, h, mi) => { const g = Date.UTC(y, mo - 1, d, h, mi), p = ny(g), back = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi); return g + (g - back) };
/* 평일 그 시각(동부) 중 지금 다음 것. 미국 휴장일은 건너뛰고, 일찍 끝나는 날의 마감(end)은 13:00으로 봐요 (js/session.js의 표) */
const usDay = t => LC.session.usDay(`${t.y}-${String(t.mo).padStart(2, '0')}-${String(t.d).padStart(2, '0')}`);
const nyNext = (h, mi, now, end) => { const t = ny(now); for(let k = 0; k < 9; k++){ const base = new Date(Date.UTC(t.y, t.mo - 1, t.d + k)), wd = base.getUTCDay(); if(wd === 0 || wd === 6) continue;
  const D = { y: base.getUTCFullYear(), mo: base.getUTCMonth() + 1, d: base.getUTCDate() }, u = usDay(D); if(u && u.off) continue;
  const ms = nyToUtc(D.y, D.mo, D.d, end && u && u.half ? 13 : h, mi); if(ms > now) return ms } return null };
const usState = now => { const t = ny(now), m = t.h * 60 + t.mi, u = usDay(t), half = !!(u && u.half); if(t.wd === 0 || t.wd === 6) return ['주말 휴장', 'off']; if(u && u.off) return [`휴장 (${u.off})`, 'off'];
  return m < 240 ? ['닫힘', 'off'] : m < 570 ? ['장전 거래 중', 'pre'] : m < (half ? 780 : 960) ? ['정규장 중', 'on'] : m < (half ? 1020 : 1200) ? ['시간외 거래 중', 'pre'] : ['닫힘', 'off'] };

/* 옵션 만기: 데리비트 기준 매일 08:00 UTC. 주간은 금요일, 월간은 그달 마지막 금요일, 분기는 3·6·9·12월 마지막 금요일 */
const at8 = (y, m, d) => Date.UTC(y, m, d, 8);
const lastFri = (y, m) => { const e = new Date(Date.UTC(y, m + 1, 0)); return e.getUTCDate() - ((e.getUTCDay() + 2) % 7) };
const optNext = (kind, now) => { const n = new Date(now), y = n.getUTCFullYear(), m = n.getUTCMonth(), d = n.getUTCDate();
  if(kind === 'd'){ const t = at8(y, m, d); return t > now ? t : t + D }
  if(kind === 'w'){ for(let k = 0; k < 8; k++){ const t = at8(y, m, d + k); if(new Date(t).getUTCDay() === 5 && t > now) return t } }
  for(let k = 0; k < 15; k++){ const yy = y + Math.floor((m + k) / 12), mm = (m + k) % 12; if(kind === 'q' && mm % 3 !== 2) continue; const t = at8(yy, mm, lastFri(yy, mm)); if(t > now) return t }
  return null };

const barNext = (ms, now) => Math.ceil((now + 1) / ms) * ms;
const weekNext = now => { const n = new Date(now), d = (8 - n.getUTCDay()) % 7 || 7; const t = Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate() + d); return t - now > 7 * D ? t - 7 * D : t };
const monthNext = now => { const n = new Date(now); return Date.UTC(n.getUTCFullYear(), n.getUTCMonth() + 1, 1) };
const fundNext = now => { const f = LC.app && LC.app.fund; if(f && f.next > now) return f.next; return barNext(8 * H, now) };

const fmtLeft = ms => { ms = Math.max(0, ms); const s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), x = s % 60, P = n => String(n).padStart(2, '0');
  return d ? `${d}일 ${h}시간` : h ? `${h}:${P(m)}:${P(x)}` : `${P(m)}:${P(x)}` };
const kst = (ms, long) => new Date(ms).toLocaleString('ko-KR', { timeZone:'Asia/Seoul', hour12:false, ...(long ? { month:'numeric', day:'numeric', weekday:'short' } : {}), hour:'2-digit', minute:'2-digit' });

const CK = LC.clock = {
  al: store.get('ckAl', {}), fired: {},
  /* 지금 보여 줄 줄: [키, 묶음, 이름, 다음 시각, 덧말] */
  rows(now = Date.now()){
    const R = [], f = LC.app && LC.app.fund, cur = LC.app && LC.app.v ? LC.app.v.tf : '';
    BARS.forEach(([k, n, ms]) => R.push(['bar:' + k, 'bar', n + ' 봉', barNext(ms, now), k === cur ? '지금 차트' : '']));
    R.push(['bar:1w', 'bar', '주봉', weekNext(now), cur === '1w' ? '지금 차트' : '월요일 09:00']);
    R.push(['bar:1M', 'bar', '월봉', monthNext(now), cur === '1M' ? '지금 차트' : '1일 09:00']);
    R.push(['fund', 'mk', '펀딩 정산', fundNext(now), f && f.next > now ? `${esc(LC.app.fund.sym.replace(/USDT$/, ''))} ${(f.rate * 100).toFixed(4)}%` : '8시간마다']);
    const st = usState(now);
    R.push(['us:pre', 'mk', '미국장 장전 시작', nyNext(4, 0, now), '동부 04:00']);
    R.push(['us:open', 'mk', '미국장 개장', nyNext(9, 30, now), '동부 09:30']);
    const ce = nyNext(16, 0, now, true); R.push(['us:close', 'mk', '미국장 마감', ce, `${ce && ny(ce).h === 13 ? '동부 13:00, 일찍 끝나는 날' : '동부 16:00'} · 지금 ${st[0]}`]);
    R.push(['opt:d', 'opt', '옵션 일간 만기', optNext('d', now), '매일']);
    R.push(['opt:w', 'opt', '옵션 주간 만기', optNext('w', now), '금요일']);
    R.push(['opt:m', 'opt', '옵션 월간 만기', optNext('m', now), '마지막 금요일']);
    R.push(['opt:q', 'opt', '옵션 분기 만기', optNext('q', now), '3·6·9·12월']);
    const cal = (LC.cal && LC.cal.list || []).filter(x => x.imp >= 3 && x.t > now).slice(0, 4);
    cal.forEach(x => R.push(['cal:' + x.t + ':' + x.title, 'cal', esc(x.ko), x.t, x.fc ? '예상 ' + esc(x.fc) : '']));
    return R.filter(r => r[3]);
  },
  /* 종: 켜 둔 줄은 그 시각 N초 전에 한 번 알려요 */
  tick(){
    const keys = Object.keys(this.al); if(!keys.length) return; const now = Date.now(), R = this.rows(now);
    keys.forEach(k => { const lead = this.al[k] * 1000, r = R.find(x => x[0] === k); if(!r){ if(k.startsWith('cal:') && +k.split(':')[1] < now - H){ delete this.al[k]; store.set('ckAl', this.al) } return }
      const left = r[3] - now; if(left > lead || left < -1500 || this.fired[k] === r[3]) return; this.fired[k] = r[3];
      const msg = `${r[2].replace(/<[^>]+>/g, '')} ${left > 2000 ? leadTxt(this.al[k]) : '지금'}`;
      LC.toast('⏰ ' + msg + (r[1] === 'bar' ? ' 마감' : ''), 'alert', 6000); LC.beep && LC.beep(r[1] === 'bar' ? 880 : 660, 0.18);
      if(document.hidden && 'Notification' in window && Notification.permission === 'granted'){ try{ new Notification('우호 · 마감 시계', { body: msg, tag: 'ck-' + k }) }catch(e){} } });
  },
  html(){
    const now = Date.now(), R = this.rows(now), G = [['bar', '봉 마감 (한국 시간)'], ['mk', '펀딩 · 미국장'], ['opt', '옵션 만기 (08:00 UTC = 17:00 한국)'], ['cal', '큰 경제 발표']];
    const bell = k => { const s = this.al[k] || 0; return `<button class="mc-b ${s ? 'on' : ''}" data-k="${esc(k)}" title="누를 때마다: 꺼짐 → 10초 → 30초 → 1분 → 5분 전">${s ? '🔔 ' + leadTxt(s) : '🔕'}</button>` };
    return G.map(([g, t]) => { const L = R.filter(r => r[1] === g); if(!L.length && g !== 'cal') return '';
      return `<div class="mc-g"><h5>${t}</h5>${L.length ? L.map(r => `<div class="mc-r ${r[4] === '지금 차트' ? 'cur' : ''}"><span class="mc-n"><b>${r[2]}</b>${r[4] ? `<small>${r[4]}</small>` : ''}</span>
        <span class="num mc-t">${kst(r[3], r[3] - now > 20 * H)}</span><span class="num mc-l ${r[3] - now < 6e4 ? 'soon' : ''}">${fmtLeft(r[3] - now)}</span>${bell(r[0])}</div>`).join('')
        : `<div class="empty" style="padding:10px">${LC.cal && LC.cal.need ? '경제 일정은 우호 서버를 거쳐 받아와요' : '이번 주 남은 큰 발표가 없어요'}</div>`}</div>` }).join('');
  },
  open(){
    LC.modal('마감 시계', `<p class="muted mc-top">봉이 닫히는 시각과 시장 일정까지 남은 시간이에요. 🔕을 누르면 그 시각 전에 소리와 알림으로 알려 줘요 (탭이 열려 있어야 해요). 미국 휴장일과 일찍 끝나는 날도 맞춰서 보여 줘요.</p><div class="mc"></div>`, mb => {
      const box = mb.querySelector('.mc'), draw = () => { if(!document.body.contains(box)) return clearInterval(t); box.innerHTML = this.html() }, t = setInterval(draw, 1000);
      box.onclick = e => { const b = e.target.closest('.mc-b'); if(!b) return; const k = b.dataset.k, i = LEADS.indexOf(this.al[k] || 0), n = LEADS[(i + 1) % LEADS.length];
        if(n) this.al[k] = n; else delete this.al[k]; store.set('ckAl', this.al); delete this.fired[k];
        if(n && 'Notification' in window && Notification.permission === 'default'){ try{ Notification.requestPermission() }catch(_){} } draw() };
      draw(); LC.cal && LC.cal.load && LC.cal.load().then(draw).catch(() => {}) }, 'mid');
  },
  init(){ setInterval(() => this.tick(), 1000) }
};
document.addEventListener('DOMContentLoaded', () => CK.init());
})();
