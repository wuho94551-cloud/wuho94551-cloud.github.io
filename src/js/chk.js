/* 단타 체크리스트 (검증 결과 기반) 숫자: 진입 계획 카드와 매매 일지가 같이 써요.
   필요 승률 = (손절 폭 + 왕복 수수료) ÷ (익절 폭 + 손절 폭). 표의 값(0.3/0.3 → 67%, 1/0.5 → 40%, 2/1 → 37% …)과 같은 식이에요.
   흔들림 확률 = 아무 때나 들어갔을 때 가격이 손절 폭만큼 불리하게 움직인 비율 (무작위 70종목, 손절 폭을 최근 1시간 5분봉 평균 폭의 배수로 본 값).
   급등 = 24시간 +5% 이상이면서 24시간 거래대금이 지난 7일 하루 평균의 3배 이상. */
(() => {
const { EP, getJSON } = LC;
const FEE = 0.10;   /* 체크리스트의 기준 수수료: 시장가 왕복 0.10% */
/* 표: [배수, 15분 안에 걸릴 확률 (낮음, 높음), 1시간 안에 걸릴 확률 (낮음, 높음)] */
const SHAKE = [[1, 32, 35, 61, 65], [2, 9, 10, 33, 38], [3, 3, 4, 17, 21], [4, 1, 2, 9, 12], [6, 0, 0, 3, 4]];
const need = (tp, sl, fee = FEE) => tp > 0 && sl > 0 ? (sl + fee) / (tp + sl) * 100 : null;
/* 배수 m의 흔들림 확률 (표 사이는 곧게 이어서): { p15, p60 } (가운데 값), 표 밖이면 가장자리 값 + 넘는지 표시 */
const shake = m => { if(!(m > 0)) return null; const mid = r => [(r[1] + r[2]) / 2, (r[3] + r[4]) / 2];
  if(m <= 1){ const [a, b] = mid(SHAKE[0]); return { p15: a, p60: b, lo: m < 1 } }
  if(m >= 6){ const [a, b] = mid(SHAKE[4]); return { p15: a, p60: b, hi: m > 6 } }
  for(let k = 1; k < SHAKE.length; k++){ const A = SHAKE[k - 1], B = SHAKE[k]; if(m <= B[0]){ const f = (m - A[0]) / (B[0] - A[0]), [a1, b1] = mid(A), [a2, b2] = mid(B); return { p15: a1 + (a2 - a1) * f, p60: b1 + (b2 - b1) * f } } } };
const shakeTxt = s => !s ? '' : s.lo ? '1시간 안에 65% 넘게 · 15분 35% 넘게' : s.hi ? '1시간 안에 3% 아래' : `1시간 안에 약 ${Math.round(s.p60)}% · 15분 약 ${Math.round(s.p15)}%`;
/* 거래소 봉: 시세 화면이 쓰는 주소 그대로 (하이퍼리퀴드는 없음) */
const rest = m => (EP[m] || EP.futures).rest;
const MEMO = new Map(), memo = (k, ms, fn) => { const h = MEMO.get(k); if(h && Date.now() - h.at < ms) return h.pr; const pr = fn().catch(e => { MEMO.delete(k); throw e }); MEMO.set(k, { at: Date.now(), pr }); return pr };
/* at(ms) 직전 1시간(마감된 5분봉 12개)의 (고가 − 저가) ÷ 종가 평균 % */
const range5 = (sym, m, at) => { if(!sym || m === 'hl') return Promise.resolve(null); const end = Math.floor((at || Date.now()) / 3e5) * 3e5 - 1;
  return memo(`r5|${m}|${sym}|${end}`, 6e4, async () => { const r = await getJSON(`${rest(m)}/klines?symbol=${sym}&interval=5m&endTime=${end}&limit=12`);
    const L = (r || []).slice(-12).map(k => (+k[2] - +k[3]) / +k[4] * 100).filter(x => isFinite(x) && x >= 0); return L.length >= 6 ? L.reduce((s, x) => s + x, 0) / L.length : null }) };
/* at(ms)의 급등 상태: 24시간 변동률 · 24시간 거래대금 ÷ 지난 7일 하루 평균 (1시간봉 192개) */
const surge = (sym, m, at) => { if(!sym || m === 'hl') return Promise.resolve(null); const end = Math.floor((at || Date.now()) / 36e5) * 36e5 + 36e5 - 1;
  return memo(`sg|${m}|${sym}|${end}`, 12e4, async () => { const r = ((await getJSON(`${rest(m)}/klines?symbol=${sym}&interval=1h&endTime=${end}&limit=192`)) || []).slice(-192);
    if(r.length < 48) return null; const n = r.length, cl = +r[n - 1][4], ref = r[n - 25] ? +r[n - 25][4] : null, q = k => +k[7] || +k[5] * +k[4];
    const v24 = r.slice(-24).reduce((s, k) => s + q(k), 0), prev = r.slice(0, -24), avg = prev.length ? prev.reduce((s, k) => s + q(k), 0) / (prev.length / 24) : null;
    const chg = ref > 0 ? (cl / ref - 1) * 100 : null, volX = avg > 0 ? v24 / avg : null; return { chg, volX, on: chg != null && volX != null && chg >= 5 && volX >= 3 } }) };
const SURGE_LONG = '급등 상태예요: 새로 따라 사는 자리가 아니에요 (검증: 24시간 뒤 65%가 하락, 중앙값 -2.7%). 변동폭이 평소의 약 3배라 손절 폭과 물량을 평소대로 잡지 마세요.';
const SURGE_SHORT = '급등 상태예요: 좁은 손절 숏은 잘 걸려요 (검증: 손절 5%면 59%가 손절, 평균 -0.36%). 변동폭이 평소의 약 3배라 물량을 줄이세요. 손절 없는 숏은 한 건에 -186%까지 갔어요.';
LC.chk = { FEE, SHAKE, need, shake, shakeTxt, range5, surge, SURGE_LONG, SURGE_SHORT,
  SETUPS: ['매도벽 돌파', '돌파 실패', '거래량 급증 눌림', '투매 반등'] };
})();
