/* 내 지표: 추세 바스켓 신호판 (TBSK). 업로드된 파인 스크립트를 규칙 그대로 옮긴 것.
   메이저 코인 8개(바이낸스 현물 일봉)의 추세 점수와 목표 비중을 표로 보여 줘요. 롱만 · 현물 · 레버리지 없음. 매일 09:00(KST) 일봉 마감 기준.
   추세 점수 = 다음 6개 중 '상승'인 개수 ÷ 6: 종가 > 20·50·100일 평균, 종가 > 14·30·60일 전 종가
   목표 비중 = (1/8) × 점수 × min(1, 목표 변동성 ÷ 최근 30일 변동성), 나머지는 현금(USDT).
   변동성 = 일간 수익률의 표준편차(모집단) × √365. 값은 모두 전일(마감된) 일봉 기준이라 다시 그려지지 않아요.
   차트에는 아무것도 그리지 않고 표만 띄워요. 참고용이며 매매 권유가 아니에요. */
(() => {
const { DEFS } = LC.IND;
const GY = '#787b86', WH = '#e9ecf2', TEAL = '#26a69a', AMB = '#f9a825';
const SH = { kind:'shapes', key:'_sh', color:'#00E676', color2:'#FF5252', name:'롱 색 / 숏 색' };
const SEC = { '1m':60, '3m':180, '5m':300, '15m':900, '30m':1800, '1h':3600, '2h':7200, '4h':14400, '6h':21600, '8h':28800, '12h':43200, '1d':86400, '3d':259200, '1w':604800 };
const COINS = ['BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'DOGE', 'ADA', 'LINK', 'TRX', 'AVAX', 'DOT', 'LTC', 'BCH', 'NEAR', 'SUI', 'TON', 'UNI', 'AAVE', 'XLM', 'HBAR', 'ATOM', 'ETC', 'FIL', 'APT', 'ARB', 'OP', 'INJ', 'TAO', 'ENA', 'PEPE', 'SHIB', 'ZEC', 'WLD', 'SEI', 'RENDER', 'ICP'];
const fin = x => x != null && isFinite(x);
const nf = (x, d) => { if(!fin(x)) return '-'; const s = String(+(+x).toFixed(d)); return s === '-0' ? '0' : s };

/* 일봉 보관: 코인마다 400일. 10분마다 새로 받고, 09:00(UTC 0시)이 지나면 마감된 봉을 받으려고 15초 뒤에 바로 다시 받아요 */
const BK = {};
const dayK = (sym, v) => { const d = BK[sym], now = Date.now(), d0 = Math.floor(now / 864e5) * 864e5;
  if(!d || (!d.busy && (now - d.t > 6e5 || (d.t < d0 + 15e3 && now >= d0 + 15e3)))){
    BK[sym] = { t: now, rows: d ? d.rows : null, at: d ? d.at : 0, busy: true };
    BK[sym].pr = LC.getJSON(`${LC.EP.spot.rest}/klines?symbol=${sym}&interval=1d&limit=400`)
      .then(r => { BK[sym] = { t: Date.now(), at: Date.now(), rows: r.map(x => ({ time: Math.floor(x[0] / 1000), close: +x[4] })) }; if(v && !v.dead && v.updateInds) v.updateInds(true) })
      .catch(() => { BK[sym] = { t: Date.now(), at: d ? d.at : 0, rows: d ? d.rows : [], err: true } }) }
  return BK[sym] };

/* 일봉 종가 배열 C의 i번째 날 기준 점수·비중·변동성 (원본 f_calc 그대로) */
const calcAt = (C, i, tvol, volLen) => {
  if(i < 0) return { ok: false, up: 0, sc: 0, w: 0, rv: null };
  const sma = n => { if(i < n - 1) return null; let s = 0; for(let k = i - n + 1; k <= i; k++) s += C[k]; return s / n };
  const s20 = sma(20), s50 = sma(50), s100 = sma(100), c = C[i];
  let rv = null; if(i >= volLen){ let s = 0, q = 0; for(let k = i - volLen + 1; k <= i; k++){ const r = C[k] / C[k - 1] - 1; s += r; q += r * r } const m = s / volLen; rv = Math.sqrt(Math.max(0, q / volLen - m * m)) * Math.sqrt(365) }
  const ok = s100 != null && i >= 60 && rv != null;
  const up = (s20 != null && c > s20 ? 1 : 0) + (s50 != null && c > s50 ? 1 : 0) + (s100 != null && c > s100 ? 1 : 0) + (i >= 14 && c > C[i - 14] ? 1 : 0) + (i >= 30 && c > C[i - 30] ? 1 : 0) + (i >= 60 && c > C[i - 60] ? 1 : 0);
  const sc = ok ? up / 6 : 0, w = ok && rv > 0 ? sc * Math.min(1, tvol / 100 / rv) : 0;
  return { ok, up: ok ? up : 0, sc, w, rv };
};

function basket(c, p, st, v){
  const n = c.length, sig = new Array(n).fill(0), now = Date.now() / 1000;
  const tvol = Math.max(1, +p.tvol || 50), volLen = Math.max(5, Math.round(+p.volLen || 30)), cap = Math.max(0, +p.cap || 0);
  const names = [1, 2, 3, 4, 5, 6, 7, 8].map(k => String(p['c' + k] || '').toUpperCase().replace(/USDT$/, '')).map((b, i) => b || ['BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'DOGE', 'ADA', 'LINK'][i]);
  const rows = names.map(b => { const d = dayK(b + 'USDT', v); if(!d || !d.rows) return { b, wait: true }; const R = d.rows; if(!R.length) return { b, none: true };
    /* 마감된 봉만: 그 날이 끝난 뒤에 받은 자료여야 해요 (끝나기 전에 받은 종가는 아직 확정이 아니라서) */
    let L = R.length - 1; while(L >= 0 && (R[L].time + 86400 > now || R[L].time + 86400 > d.at / 1000)) L--;
    if(L < 1) return { b, none: true };
    const C = R.map(x => x.close), a = calcAt(C, L, tvol, volLen), q = calcAt(C, L - 1, tvol, volLen);
    return { b, day: R[L].time, up: a.up, sc: a.sc, w: a.w, rv: a.rv, c: C[L], pw: q.w, pup: q.up } });
  const ready = rows.filter(r => r.day != null), wait = rows.some(r => r.wait), day = ready.length ? Math.max(...ready.map(r => r.day)) : null;
  const tot = ready.reduce((s, r) => s + r.w / 8 * 100, 0), cash = 100 - tot, money = x => cap > 0 ? ` (${Math.round(cap * x / 100).toLocaleString('en-US')})` : '';
  const dl = day != null ? new Date((day + 86400) * 1000).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric' }) : '';
  const panel = [[`추세 바스켓${dl ? ' · ' + dl + ' 09:00 마감' : ''}`, '추세 · 변동성 · 목표 비중 (전일 대비)', GY]];
  rows.forEach(r => { if(r.day == null){ panel.push([r.b, r.wait ? '받는 중…' : '자료 없음 (바이낸스 현물에 없는 코인일 수 있어요)', GY]); return }
    const wi = r.w / 8 * 100, dw = wi - r.pw / 8 * 100;
    panel.push([r.b, `${r.up}/6 · ${r.rv != null ? nf(r.rv * 100, 0) + '%' : '-'} · ${nf(wi, 1)}%${money(wi)}${Math.abs(dw) < 0.05 ? '' : ` (${dw > 0 ? '+' : ''}${nf(dw, 1)}%p)`}`, r.sc >= 0.67 ? TEAL : r.sc > 0 ? AMB : GY]) });
  panel.push(['현금 (USDT)', ready.length ? `${nf(cash, 1)}%${money(cash)}` : '-', WH]);
  panel.push(['기준', `09:00 KST 일봉 마감 · 목표 변동성 ${nf(tvol, 0)}% · 변동성 ${volLen}일`, GY]);
  panel.push(['참고', '백테스트 참고용 · 지금 살아남은 코인만 골라 계산한 결과(생존 편향)라 실제는 더 낮을 수 있어요', GY]);
  /* 알림: 추세 점수가 바뀐 날, 그 날 일봉이 마감되는 순간(차트에서 09:00에 끝나는 봉) 한 번 */
  let ev = null;
  if(+p.useAl && n > 2 && day != null && !wait && ready.length === rows.length && ready.every(r => r.day === day)){
    const sec = SEC[v && v.tf] || (c[n - 1].time - c[n - 2].time) || 60, end = day + 86400, j = n - 2;
    const crossed = c[j].time + sec >= end && c[j - 1].time + sec < end, changed = ready.some(r => r.up !== r.pup);
    if(crossed && changed){ const tw = ready.reduce((s, r) => s + r.w, 0), pw = ready.reduce((s, r) => s + r.pw, 0);
      ev = { t: c[j].time, up: tw >= pw, msg: '추세 바스켓 목표 비중 변경 (전일 마감 기준)\n' + ready.map(r => `${r.b} ${r.up}/6 → ${nf(r.w / 8 * 100, 1)}%`).join('\n') + `\n현금 ${nf(cash, 1)}%` } } }
  return { x: [], _sh:{ panel }, _sig: sig, _ev: ev, _st: { day, cash, wait, rows: rows.map(r => ({ b: r.b, up: r.up, w: r.w, rv: r.rv, pw: r.pw, day: r.day })) } };
}

LC.IND.TBSK_ = { calcAt, BK };   /* 시험용 */
const evAlert = r => r && r._ev ? { t: r._ev.t, up: r._ev.up, msg: r._ev.msg } : null;
const P = { c1:'BTC', c2:'ETH', c3:'SOL', c4:'BNB', c5:'XRP', c6:'DOGE', c7:'ADA', c8:'LINK', tvol:50, volLen:30, cap:0, useAl:1 };
const LB = { c1:'코인 1', c2:'코인 2', c3:'코인 3', c4:'코인 4', c5:'코인 5', c6:'코인 6', c7:'코인 7', c8:'코인 8',
  tvol:'목표 변동성 % (연)', volLen:'변동성 계산 일수', cap:'총 자금 (USDT, 0 = 금액 표시 안 함)', useAl:'추세 점수가 바뀌면 알림 (⋯ 메뉴에서 알림을 켜 두세요)' };
DEFS.TBSK = { label:'추세 바스켓 신호판', overlay:true, params: P, labels: LB, colors:['rgba(0,0,0,0)'], series:[{ key:'x', type:'line', name:'' }], fill: SH, title:() => '추세 바스켓', calc: basket, alert: evAlert, minAll: 0,
  selects: Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map(k => ['c' + k, COINS])),
  ui:{ bool:['useAl'], groups:[['코인 (바스켓, 바이낸스 현물)', ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8']],
    ['비중', ['tvol', 'volLen', 'cap'], '목표 변동성을 낮출수록 비중과 낙폭이 작아져요. 원본 메모: 백테스트 최대 낙폭 50% → 약 -28%, 30% → 약 -19%'],
    ['알림', ['useAl'], '하루에 한 번, 추세 점수가 바뀐 날 09:00(일봉 마감)에 바뀐 목표 비중을 알려요']] } };
DEFS.TBSK.cat = '내 지표'; DEFS.TBSK.desc = '메이저 코인 8개의 추세 점수(6개 조건)와 변동성으로 목표 비중을 정하는 추세 추종 바스켓 (롱만, 현물, 레버리지 없음). 매일 09:00 일봉 마감 기준 표와 비중 변경 알림';
LC.IND.META.TBSK = [DEFS.TBSK.cat, DEFS.TBSK.desc];
Object.assign(LC.IND.GUIDE, {
  TBSK:{ tf:'어느 차트·시간봉에 켜도 같아요 (8개 코인의 바이낸스 현물 일봉을 따로 받아 계산). 하루 한 번, 09:00(KST) 일봉 마감 뒤 표의 목표 비중에 맞춰 조정하는 방식이에요.',
    col:[[TEAL, '초록 = 추세 점수 5/6 이상'], [AMB, '노랑 = 1~4/6'], [GY, '회색 = 0/6 (비중 0%)']],
    sig:'코인별 추세 점수 = 종가 > 20·50·100일 평균, 종가 > 14·30·60일 전 종가 중 맞는 개수 ÷ 6. 목표 비중 = 1/8 × 점수 × min(1, 목표 변동성 ÷ 최근 30일 변동성), 나머지는 현금. 원본 백테스트(바이낸스 현물 일봉 2017-08 ~ 2026-12, 편도 비용 0.06%, 목표 변동성 50%): 2022~2026 연 +16%, 최대 낙폭 -28% (같은 기간 8개 코인 단순 보유는 연 -8%, 최대 낙폭 -74%). 연도별 2022 -21% · 2023 +56% · 2024 +67% · 2025 +2% · 2026 0%. 수익은 주로 상승장에서 나고, 하락장에서는 현금으로 빠져 손실을 줄이는 구조라고 적혀 있어요. 지금 살아남은 코인만 골라 계산해서(생존 편향) 실제 성적은 이보다 낮을 수 있고, 백테스트는 미래를 보장하지 않아요.',
    by:'업로드한 파인 스크립트 "추세 바스켓 신호판"을 옮긴 것. 표 위치 설정은 이 사이트의 지표 표 자리를 그대로 써서 뺐어요' } });
if(LC.indPick){ LC.indPick.PRESETS.push({ name:'내 지표 · 추세 바스켓', desc:'아무 차트에나 켜세요. 메이저 8코인 목표 비중 표.', builtin:true, inds:[{ key:'TBSK' }] });
  const TG = LC.indPick.TAGS; ['내 지표', '추세', '바스켓', '포트폴리오', '비중', '현물'].forEach(k => { TG[k] = [...(TG[k] || []), 'TBSK'] }) }
})();
