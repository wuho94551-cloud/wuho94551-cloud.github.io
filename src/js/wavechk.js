/* 파동 검산기: 직접 센 파동의 점(0번부터 5번까지)을 차트에 찍으면 규칙 · 시간 기한 · 확인 가격과 무효 가격 · 목표를 검산해요.
   파동을 대신 세어 주는 지표가 아니에요. 규칙과 숫자는 사용자의 Pine 지표 "파동 검산기 v2.0"(2026-12-24판) 그대로예요.
   · calc: 화면과 상관없는 계산. 자동 테스트가 원본 규칙을 따로 옮겨 적은 계산과 견줘요
   · mine: 지난 매매 기록에서 지금 확인 방향이 약했던 자리인지 (v2.0). 설정(store wcMy)은 모든 파동 검산기가 같이 써요
   · 점 찍기와 저장은 js/drawings.js의 ewchk 도구가 하고, 결과 카드는 지표 상태판(LC.bdData)에 같이 쌓여요
   그림 하나 = { type:'ewchk', pts: 누른 점들, o: 설정(OPT), as: 알림용으로 기억해 둔 상태, fd: 카드를 접었는지 } */
(() => {
const { store, esc } = LC, DAY = 86400, fin = Number.isFinite;
const KINDS = { auto:'자동', imp:'임펄스', end:'엔딩 다이애고널', lead:'리딩 다이애고널', tri:'삼각수렴', abc:'ABC 조정' };
/* 점 이름 모양: [고르는 이름, 1~5파, A~E파] */
const STYLES = { n:['1 2 3', '0 1 2 3 4 5', '0 A B C D E'], c:['① ② ③', '⓪ ① ② ③ ④ ⑤', '⓪ Ⓐ Ⓑ Ⓒ Ⓓ Ⓔ'], p:['(1) (2) (3)', '(0) (1) (2) (3) (4) (5)', '(0) (A) (B) (C) (D) (E)'], r:['i ii iii', '0 i ii iii iv v', '0 a b c d e'] };
/* kind 파동 종류 · log 길이를 퍼센트(로그) 기준으로 · snap 꼬리 끝에 맞출 앞뒤 봉 수 · sty 점 이름 · dl 기한 상자 · tg 목표 선 · al 알림 · tf · m 찍은 차트 */
const OPT = { kind:'auto', log:1, snap:3, sty:'n', dl:1, tg:1, al:0 };
const optOf = it => ({ ...OPT, ...(it.o || {}) });
/* 차트 공유 링크로 주고받을 설정: 아는 값만 (알림은 넘기지 않아요) */
const cleanOpt = o => { const q = o && typeof o === 'object' ? o : {}; return { kind: Object.prototype.hasOwnProperty.call(KINDS, q.kind) ? q.kind : 'auto', log: q.log === 0 ? 0 : 1, snap: Number.isInteger(q.snap) && q.snap >= 0 && q.snap <= 20 ? q.snap : 3, sty: Object.prototype.hasOwnProperty.call(STYLES, q.sty) ? q.sty : 'n', dl: q.dl === 0 ? 0 : 1, tg: q.tg === 0 ? 0 : 1 } };
const COL = { ok:'#26c6a0', no:'#f0616d', tm:'#f0a33b', dim:'#8d95a5' };

/* 숫자를 글로 */
const P2 = n => String(n).padStart(2, '0');
const hm = t => { const d = new Date(t * 1000 + 324e5), y = d.getUTCFullYear(); return `${y === new Date(Date.now() + 324e5).getUTCFullYear() ? '' : y + '/'}${d.getUTCMonth() + 1}/${d.getUTCDate()} ${P2(d.getUTCHours())}:${P2(d.getUTCMinutes())}` };
const pct = r => +(r * 100).toFixed(1) + '%', mul = r => +r.toFixed(2) + '배', chg = (a, b) => (b >= a ? '+' : '') + +((b / a - 1) * 100).toFixed(1) + '%';
const dur = s => { const m = Math.round(s / 60), h = Math.floor(m / 60); return h >= 48 ? `${Math.floor(h / 24)}일${h % 24 && h < 720 ? ` ${h % 24}시간` : ''}` : h >= 1 ? `${h}시간${h < 10 && m % 60 ? ` ${m % 60}분` : ''}` : `${m}분` };
/* RSI(14), 첫 값은 14번 변화의 평균 (Pine ta.rsi와 같음). 값이 없는 앞쪽은 50 */
const rsi14 = c => { const o = new Array(c.length).fill(50); let g = 0, l = 0; for(let i = 1; i < c.length; i++){ const q = c[i].close - c[i - 1].close, u = Math.max(q, 0), w = Math.max(-q, 0); if(i <= 14){ g += u / 14; l += w / 14; if(i < 14) continue } else { g = (g * 13 + u) / 14; l = (l * 13 + w) / 14 } o[i] = l === 0 ? 100 : g === 0 ? 0 : 100 - 100 / (1 + g / l) } return o };
/* ABC 조정 이름. ba = B ÷ A, cx = C가 A 끝을 넘은 길이 ÷ A */
const abcName = (ba, cx) => ba < .618 ? (cx > 0 ? '지그재그' : '짧은 지그재그') : ba >= .9 && ba <= 1.05 && Math.abs(cx) <= .1 ? '레귤러 플랫' : ba < 1 ? (cx > 0 ? 'B-페일 플랫' : 'C-페일 플랫') : ba <= 1.382 ? (cx > 0 ? '확장 플랫' : '러닝 플랫') : 'B가 긴 조정';

/* ── 계산 ──────────────────────────────────────────────
   c = 봉(마지막은 진행 중인 봉), raw = 누른 점 [{t(초), p}], o = 설정, env = { sec: 봉 길이(초), now: 지금(초), nf: 가격 글, day: 일봉 [{time, close}] (없으면 30일 방향은 빼요) } */
function calc(c, raw, o, env){
  const O = { ...OPT, ...o }, lg = !!O.log, sec = env.sec, nf = env.nf || String, N = c.length, cEnd = c[N - 1].time + sec, now = Math.min(env.now, cEnd), close = c[N - 1].close;
  const x = (p, l = lg) => l ? Math.log(p) : p, len = (a, b, l = lg) => Math.abs(x(a, l) - x(b, l)), proj = (base, a, b, r) => lg ? base * Math.pow(b / a, r) : base + r * (b - a);   /* base에서 a → b 움직임의 r배 간 가격 */
  const ix = t => { let lo = 0, hi = N - 1, r = -1; while(lo <= hi){ const m = (lo + hi) >> 1; if(c[m].time <= t){ r = m; lo = m + 1 } else hi = m - 1 } return r };

  /* 1) 쓸 수 있는 점: 앞 점보다 오른쪽이고 이미 지난 시간인 것까지. 마지막 점을 한 번 더 누른 것은 빼요 */
  const rt = raw.map(q => q.t), rp = raw.map(q => q.p), n0 = Math.min(raw.length, 6);
  let nP = n0 && rt[0] < cEnd ? 1 : 0, fut = n0 && rt[0] >= cEnd ? 0 : -1, skip = 0, left = 0;
  for(let k = 1; nP && k < n0; k++){ const dt = rt[k] - rt[nP - 1], pl = rp[nP - 1], again = nP >= 2 && dt <= Math.max(O.snap, 3) * sec && Math.abs(rp[k] - pl) < .15 * Math.abs(pl - rp[nP - 2]);
    if(rt[k] >= cEnd){ if(fut < 0) fut = k } else if(dt > 0 && !again){ if(nP === k) nP++; else if(!skip) skip = nP } else if(dt <= 0 && !left) left = k }
  if(!skip && left === nP) skip = left;
  if(O.kind === 'abc') nP = Math.min(nP, 4);

  /* 2) 점을 꼬리 끝에 맞추기: 앞뒤 봉 중 가장 높은(낮은) 꼬리. 옆 점과의 가운데는 넘지 않아요. 큰 봉에서 찍고 작은 봉으로 바꿔 보면 그 큰 봉 안의 고점 · 저점을 찾아요 */
  const far = (i0, lo, up, isH, t, tL, tR) => { let b = i0; for(let j = Math.max(lo, 0); j <= Math.min(up, N - 1); j++){ const q = c[j].time; if((tL && 2 * q <= tL + t) || (tR && 2 * q >= t + tR)) continue; if(isH ? c[j].high > c[b].high : c[j].low < c[b].low) b = j } return b };
  const snap = (i, t, p, isH, tL, tR) => { if(i < 0 || !(O.snap > 0)) return i; let b = far(i, i - O.snap, i + O.snap, isH, t, tL, tR);
    const big = (t - 345600) % 604800 === 0 ? 604800 : t % DAY === 0 ? DAY : t % 14400 === 0 ? 14400 : 0, n = Math.floor(big / sec) - 1;
    if(n > O.snap){ const b2 = far(i, i, i + n, isH, t, tL, tR), e = j => Math.abs((isH ? c[j].high : c[j].low) - p); if(e(b2) < e(b)) b = b2 } return b };
  const d = rp[1] > rp[0] ? 1 : -1, top = k => (k % 2 === 1) === (d === 1), X = [], T = [], P = []; let badK = 0, hist = false, oth = false;
  for(let k = 0; k < nP; k++){ const i0 = ix(rt[k]), i = snap(i0, rt[k], rp[k], top(k), k ? rt[k - 1] : 0, k < nP - 1 ? rt[k + 1] : 0), asIs = i < 0 || (k > 0 && i === X[k - 1]);   /* 앞 점과 같은 봉이면 꼬리를 가를 수 없어서 누른 가격을 써요 */
    X.push(i); T.push(i >= 0 && i !== i0 ? c[i].time : rt[k]); P.push(asIs ? rp[k] : top(k) ? c[i].high : c[i].low);
    if(i < 0) hist = true; else if(Math.abs(rp[k] / P[k] - 1) > .2) oth = true;
    if(k && !badK && ((P[k] - P[k - 1]) * (top(k) ? 1 : -1) <= 0 || T[k] <= T[k - 1])) badK = k }

  /* 3) 파동 길이(A: 고른 눈금, B: 다른 눈금) · 걸린 시간 D · 종류 */
  const nW = nP - 1, A = [0, 0, 0, 0, 0, 0], B = [0, 0, 0, 0, 0, 0], D = [0, 0, 0, 0, 0, 0];
  for(let k = 1; k <= nW; k++){ A[k] = len(P[k], P[k - 1]); B[k] = len(P[k], P[k - 1], !lg); D[k] = T[k] - T[k - 1] }
  const conv = A[3] < A[1]; let kd = '', gap = 1;
  if(nW >= 2 && !badK){ const tri = nW >= 4 && A[3] < A[2] && A[4] < A[3] && (nW === 4 || A[5] < A[4]);
    /* 1-3 선과 2-4 선 사이가 2번 점에서 4번 점까지 몇 배가 됐는지 (1보다 작으면 좁아짐) */
    if(nW >= 4){ const s = (x(P[3]) - x(P[1])) / (T[3] - T[1]), g = k => x(P[1]) + s * (T[k] - T[1]) - x(P[k]), g2 = g(2); gap = g2 === 0 ? 1 : g(4) / g2 }
    kd = nW === 2 ? 'run' : O.kind === 'abc' || (nW === 3 && O.kind === 'auto') ? 'abc' : O.kind !== 'auto' ? O.kind : tri ? 'tri' : nW >= 4 && d * (P[3] - P[1]) > 0 && d * (P[4] - P[1]) < 0 ? 'end' : 'imp' }
  const trnc = kd === 'imp' && nW === 5 && d * (P[5] - P[3]) <= 0;

  /* 4) 규칙: st 1 통과 · 0 위반 · 2 참고 */
  /* k1번과 k2번 점을 이은 선을 k2번에서 k3번까지의 종가가 넘었는지 (넘은 봉 수, 가장 깊이 넘은 정도) */
  const cross = (k1, k2, k3) => { const i1 = X[k1], i2 = X[k2]; if(!(i1 >= 0 && i2 > i1)) return null; const a = x(P[k1]), s = (x(P[k2]) - a) / (i2 - i1); let n = 0, dp = 0; for(let i = i2 + 1; i <= X[k3]; i++){ const g = (x(c[i].close) - a - s * (i - i1)) * d; if(g < 0){ n++; dp = Math.max(dp, -g) } } return { n, dp } };
  let RS = null; const rsiAt = i => { RS = RS || rsi14(c); let v = RS[i]; for(let j = Math.max(i - 1, 0); j <= Math.min(i + 1, N - 1); j++) v = d === 1 ? Math.max(v, RS[j]) : Math.min(v, RS[j]); return v };
  const check = kind => { const R = [], [, w1, w2, w3, w4, w5] = A, add = (id, st, nm, vl = '', tp = '') => R.push({ id, st: +st, nm, vl, tp });
    /* 비율 규칙: 잰 값(w의 a배)이 lo 이상 hi 이하면 통과, 아니면 bad. 다른 눈금으로 재면 결과가 달라질 때는 그 값도 적어요 */
    const rat = (id, w, a, b, lo, hi, bad, m, ok, ng, tp) => { const oa = a >= lo && a <= hi, ob = b >= lo && b <= hi, f = m ? mul : pct; add(id, oa ? 1 : bad, oa ? ok : ng, `${w}의 ${f(a)}` + (oa !== ob ? `, ${lg ? '가격 차이' : '퍼센트'}로 재면 ${f(b)}` : ''), tp) };
    const div = () => { if(!(X[3] >= 0 && X[5] >= 0)) return; const r3 = rsiAt(X[3]), r5 = rsiAt(X[5]), on = (r3 - r5) * d >= 2; add('div', on ? 1 : 2, `${d === 1 ? '하락' : '상승'} 다이버전스 ${on ? '있음' : '없음'}`, `RSI 3번 ${r3.toFixed(0)}, 5번 ${r5.toFixed(0)}`, '파동이 끝나는 자리에서는 3번과 5번 점 사이에 다이버전스가 나오는 게 보통이에요. 2보다 작은 차이는 없는 것으로 봐요. 지금 차트의 시간봉으로 계산해요.') };
    const k2 = d * (P[2] - P[0]) > 0, k3 = d * (P[3] - P[1]) > 0;
    if(kind === 'run') add('run2', k2 ? 1 : 2, k2 ? '2번 점이 시작점을 지킴' : '2번 점이 시작점을 넘음', `되돌림 ${pct(w2 / w1)}`, '시작점을 넘었으면 임펄스의 2파는 될 수 없고, 확장 · 러닝 플랫의 B파일 수는 있어요.');
    if(kind === 'abc'){ const ba = w2 / w1, ca = w3 / w1, nm = l => abcName(len(P[2], P[1], l) / len(P[1], P[0], l), d * (x(P[3], l) - x(P[1], l)) / len(P[1], P[0], l)), a = nm(lg), b = nm(!lg);
      add('abcB', ba > 1.382 ? 2 : 1, a, `B가 A의 ${pct(ba)}${a !== b ? `, ${lg ? '가격 차이' : '퍼센트'}로 재면 ${b}` : ''}`, ba > 1.382 ? 'B가 A의 138.2%를 넘으면 플랫으로 보기 어려워요. 점을 다시 확인하세요.' : 'B가 A의 61.8% 미만이면 지그재그, 이상이면 플랫이에요. B가 A의 시작점을 넘으면 확장 · 러닝 플랫이에요.');
      add('abcC', ca >= 1.618 ? 2 : 1, ca >= 1.618 ? 'C가 A의 1.618배 이상 (연장)' : 'C 길이', `A의 ${mul(ca)}`, ca >= 1.618 ? 'C가 이만큼 길면 다음 파동이 이 조정을 전부 되돌리지 못하고, 조정 뒤에 같은 방향이 이어지기 쉽다고 봐요.' : '');
      const s = (x(P[2]) - x(P[0])) / (T[2] - T[0]), dev = Math.abs(x(P[3]) - x(P[1]) - s * (T[3] - T[1])) / w1;
      if(dev < .05) add('abcP', 2, '0-B 선과 A-C 선이 평행함', `어긋남이 A의 ${pct(dev)}`, '네 점이 채널에 딱 맞으면 아직 안 끝난 신호일 수 있어요. C가 엔딩 다이애고널로 이어지거나 이중 지그재그가 될 수 있어요.') }
    if(kind === 'tri'){ const ok = [3, 4, 5].every(k => k > nW || A[k] < A[k - 1]), irr = d * (P[2] - P[0]) <= 0;
      add('triS', ok, ok ? 'b파부터 점점 짧아짐' : '앞 파동보다 긴 파동이 있음', 'a = 1일 때 ' + [2, 3, 4, 5].filter(k => k <= nW).map(k => `${'abcde'[k - 1]} ${+(A[k] / w1).toFixed(2)}`).join(', '), '삼각수렴은 b, c, d, e로 갈수록 짧아져야 해요.');
      add('triT', 1, irr ? '불규칙 삼각수렴' : '일반 삼각수렴', irr ? 'b가 시작점을 넘음' : 'b가 시작점 안쪽', '일반은 가장 긴 파동의 1배, 불규칙은 1.618배(최소 1.382배)만큼 분출한다고 봐요.') }
    if(kind === 'imp'){
      add('i2', k2, k2 ? '2파가 시작점을 지킴' : '2파가 시작점을 넘음', `되돌림 ${pct(w2 / w1)}`, k2 ? '' : '2파가 시작점을 넘으면 임펄스가 아니에요.');
      add('i3', k3, k3 ? '3파가 1파 끝을 넘음' : '3파가 1파 끝을 넘지 못함', `1파의 ${mul(w3 / w1)}`, k3 ? '' : '3파는 1파 끝을 넘어야 해요.');
      const q = cross(0, 2, 3); if(q) add('i02', q.n === 0 ? 1 : q.dp <= .05 * w1 ? 2 : 0, q.n ? '3파가 0-2 추세선을 넘음' : '3파가 0-2 추세선을 지킴', q.n ? `종가 ${q.n}봉, 가장 깊을 때 1파의 ${pct(q.dp / w1)}` : '', '차트에 점선으로 그은 선이에요. 3파가 0-2 추세선을 넘으면 3파가 아니라 조정의 일부로 다시 세요. 1파의 5% 안쪽으로 살짝 넘은 것은 참고로만 둬요.');
      if(nW >= 4){ const k4 = d * (P[4] - P[1]) > 0; add('i4', k4, k4 ? '4파가 1파와 겹치지 않음' : '4파가 1파와 겹침', `4파 끝 ${nf(P[4])}, 1파 끝 ${nf(P[1])}`, '겹치면 임펄스가 아니라 다이애고널이나 ABC로 다시 세요.') }
      if(nW === 4){
        if(w3 < w1) add('i3s', 2, '3파가 1파보다 짧음', `1파의 ${mul(w3 / w1)}`, '3파가 가장 짧을 수는 없어서 5파는 3파보다 짧게 끝나야 해요. "5파 한계" 선을 넘으면 카운트가 틀린 거예요.');
        if(w4 > w2 && w4 / w3 >= .5 && w4 / w3 <= .65 && gap > 1) add('i5x', 2, '5파가 길어질 조건이 모두 맞음', `4파가 3파의 ${pct(w4 / w3)} 되돌림`, '1-3 선과 2-4 선이 벌어지고, 4파가 2파보다 깊고, 4파가 3파의 50~62%쯤을 되돌렸을 때예요. 5파가 길어지면 0번부터 3번까지의 전체 길이보다 길게 나온다고 봐요.') }
      if(nW >= 5){ const sh = w3 < w1 && w3 < w5, tr = d * (P[5] - P[3]) <= 0, mx = Math.max(w1, w3, w5), mn = Math.min(w1, w3, w5), rt3 = `1파 : 3파 : 5파 = 1 : ${+(w3 / w1).toFixed(2)} : ${+(w5 / w1).toFixed(2)}`;
        add('iS', !sh, sh ? '3파가 가장 짧음' : '3파가 가장 짧지 않음', rt3, sh ? '3파는 1 · 3 · 5파 중에서 가장 짧을 수 없어요.' : '');
        if(tr){ add('iT', 2, '5파가 3파 끝을 넘지 못함 (절단)', `5파 끝 ${nf(P[5])}, 3파 끝 ${nf(P[3])}`, '절단이 맞으려면 아래 조건 세 가지가 필요해요.');
          rat('iT1', '1파', w3 / w1, B[3] / B[1], 1.618, 1e9, 0, true, '절단 조건 1: 3파가 1파의 1.618배 이상', '절단 조건 1 미달: 3파가 1파의 1.618배가 안 됨', '3파가 길게 뻗지 않았는데 5파가 짧으면 절단이 아니라 다른 카운트를 먼저 의심해요.');
          const bp = w4 > w2, bt = D[4] > D[2]; add('iT2', bp && bt ? 1 : bp || bt ? 2 : 0, bp && bt ? '절단 조건 2: 4파가 2파보다 깊고 오래 걸림' : bp ? '절단 조건 2 일부: 4파가 2파보다 깊지만 빨리 끝남' : bt ? '절단 조건 2 일부: 4파가 2파보다 오래 걸렸지만 얕음' : '절단 조건 2 미달: 4파가 2파보다 작음', `가격 ${mul(w4 / w2)}, 시간 ${mul(D[4] / D[2])}`, '4파가 가격과 시간 모두에서 2파보다 커야 해요.');
          rat('iT3', '3파', w4 / w3, B[4] / B[3], .5, 1e9, 0, false, '절단 조건 3: 4파가 3파의 50% 이상 되돌림', '절단 조건 3 미달: 4파 되돌림이 50%가 안 됨', '') }
        else add('i5', 1, '5파가 3파 끝을 넘음');
        const q2 = cross(2, 4, 5); if(q2) add('i24', q2.n === 0 ? 1 : 2, q2.n ? '5파가 2-4 추세선을 넘음' : '5파가 2-4 추세선을 지킴', q2.n ? `종가 ${q2.n}봉, 가장 깊을 때 3파의 ${pct(q2.dp / w3)}` : '', '차트에 점선으로 그은 선이에요. 5파가 엔딩 다이애고널이면 넘어도 돼요. 아니라면 4파가 아직 안 끝났거나 5파가 덜 나온 것으로 다시 세요. 과거에도 이 선을 넘은 5파 뒤에 반대로 들어간 거래가 더 나빴어요 (평균 −0.03R, 지킨 쪽 +0.06R).');
        if(!tr) div();
        if(mx < 1.5 * mn) add('iE', 2, '1 · 3 · 5파 크기가 비슷함', rt3, '세 파동의 크기가 너무 비슷하면 임펄스가 아니라 이중 지그재그(WXY)일 수 있어요. 가장 긴 파동이 가장 짧은 파동의 1.5배가 안 될 때 표시해요.');
        else if(w1 === mx) rat('iE', '1파', w2 / w1, B[2] / B[1], 0, .382, 0, false, '1파 연장: 2파 되돌림이 38.2% 이하', '1파가 가장 긴데 2파가 38.2% 넘게 되돌림', '1파가 길게 뻗은 임펄스에서는 2파가 1파의 38.2%를 넘게 되돌리지 못해요.');
        else add('iE', 1, `${w3 === mx ? '3파' : '5파'}가 연장됨`, `가장 짧은 파동의 ${mul(mx / mn)}`) } }
    if(kind === 'end' || kind === 'lead'){ const tm = mul(D[4] / (D[2] || 1));
      add('d2', k2, k2 ? '2파가 시작점을 지킴' : '2파가 시작점을 넘음'); add('d3', k3, k3 ? '3파가 1파 끝을 넘음' : '3파가 1파 끝을 넘지 못함');
      if(conv){ rat('d2a', '1파', w2 / w1, B[2] / B[1], .5, 1e9, 0, false, '2파가 1파의 50% 이상 되돌림', '2파 되돌림이 50%가 안 됨', '다이애고널은 2파(B)가 절반 이상 되돌려야 해요. 38.2%만 되돌리고 다이애고널이 되는 경우는 드물어요.');
        rat('d2b', '1파', w2 / w1, B[2] / B[1], 0, .618, 0, false, '2파 되돌림이 61.8% 이하', '2파가 61.8% 넘게 되돌림 (확산형 의심)', '수렴형에서 2파가 1파의 61.8%보다 깊으면 확산형으로 다시 봐요.');
        add('d3s', 1, '3파가 1파보다 짧음', `1파의 ${pct(w3 / w1)}`, '3파(C)가 1파(A)보다 길어지면 수렴형은 무효예요.') }
      else { rat('d2a', '1파', w2 / w1, B[2] / B[1], .618, 1e9, w2 / w1 < .5 ? 0 : 2, false, '2파가 1파의 61.8% 이상 되돌림', '2파 되돌림이 61.8%가 안 됨', '확산형은 2파(B)가 61.8% 넘게 되돌리는 게 보통이에요. 50%도 안 되면 다이애고널로 보기 어려워요.'); add('d3s', 1, '3파가 1파보다 김 (확산형)', `1파의 ${mul(w3 / w1)}`) }
      if(nW >= 4){ const ov = d * (P[4] - P[1]) < 0;
        if(conv){ rat('d4', '2파', w4 / w2, B[4] / B[2], 0, 1, 0, false, '4파가 2파보다 짧음', '4파가 2파보다 김', '수렴형에서 4파(D)는 가격으로 2파(B)보다 반드시 짧아야 해요. 시간은 예외가 있어요.');
          add('dG', gap < 1, gap < 1 ? '두 추세선이 좁아짐' : '두 추세선이 좁아지지 않음', `간격이 ${pct(gap)}로`, '1-3 선과 2-4 선이 쐐기처럼 좁아져야 해요. 평행하거나 넓어지면 엔딩 관점을 버려요.');
          add('dT', D[4] <= D[2] ? 1 : 2, D[4] <= D[2] ? '4파가 2파보다 오래 걸리지 않음' : '4파가 2파보다 오래 걸림', `시간 ${tm}`, '4파 시간은 2파 시간의 0.618배나 1배가 흔해요. 시간은 참고로만 봐요.') }
        else { rat('d4', '2파', w4 / w2, B[4] / B[2], 1, 1e9, 0, true, '4파가 2파보다 김', '4파가 2파보다 짧음', '확산형에서 4파(D)는 2파(B)보다 커야 해요.');
          rat('d4b', '3파', w4 / w3, B[4] / B[3], .5, 1e9, 0, false, '4파가 3파의 50% 이상 되돌림', '4파 되돌림이 50%가 안 됨', '확산형의 4파(D)는 절반 넘게 되돌려야 해요.');
          add('dG', gap > 1, gap > 1 ? '두 추세선이 벌어짐' : '두 추세선이 벌어지지 않음', `간격이 ${mul(gap)}로`, '확산형은 1-3 선과 2-4 선이 벌어져야 해요.');
          add('dT', D[4] >= D[2] ? 1 : 2, D[4] >= D[2] ? '4파가 2파보다 오래 걸림' : '4파가 2파보다 빨리 끝남', `시간 ${tm}`, '확산형은 4파가 시간도 더 걸려야 해요. 너무 빨리 끝나면 4파가 나뉜 것인지 의심해요.') }
        add('dO', ov ? 1 : 2, ov ? '4파가 1파와 겹침' : '4파 끝이 1파와 겹치지 않음', '', '다이애고널은 4파가 1파와 겹치는 게 보통이에요. 끝점끼리 안 겹쳐도 안쪽 파동 일부가 겹치면 인정해요. 전혀 안 겹치면 임펄스부터 확인하세요.') }
      if(nW >= 5){ const k5 = d * (P[5] - P[3]) > 0;
        if(conv){ rat('d5', '3파', w5 / w3, B[5] / B[3], 0, 1, 0, false, '5파가 3파보다 짧음', '5파가 3파보다 김', '수렴형은 1파, 3파, 5파 순서로 짧아져야 해요.'); rat('d5b', '3파', w5 / w3, B[5] / B[3], 0, .618, 2, false, '5파가 3파의 61.8% 이하', '5파가 3파의 61.8%를 넘음', '5파(E)는 3파(C)의 0.618배 안에서 끝나는 게 좋아요. 넘었다고 무효는 아니에요.') }
        else { rat('d5', '3파', w5 / w3, B[5] / B[3], 1, 1e9, 0, true, '5파가 가장 김', '5파가 3파보다 짧음', '확산형은 5파(E)가 가장 길어야 해요.'); rat('d5b', '0번부터 3번까지 길이', w5 / len(P[3], P[0]), B[5] / len(P[3], P[0], !lg), 1, 1e9, 2, true, '5파가 0번부터 3번까지의 길이 이상', '5파가 0번부터 3번까지의 길이보다 짧음', '확산형의 5파는 시작점에서 3번 점까지의 길이만큼은 가는 게 보통이에요.') }
        add('d5k', k5 ? 1 : 2, k5 ? '5파가 3파 끝을 넘음' : '5파가 3파 끝을 넘지 못함', '', '5파가 3파 끝에 못 미쳤다면 5파가 덜 끝났는지, 5번 점을 맞게 찍었는지 확인하세요.'); if(k5) div() } }
    return R };

  /* 두 점 사이에 그 점들보다 더 나간 꼬리가 있으면 점을 잘못 눌렀거나 안쪽 파동이 특별한 모양이어야 해요. 파동 길이의 1% 안쪽은 같은 높이로 봐요 */
  const R = [], marks = [], tl = [], mot = kd === 'imp' || kd === 'end' || kd === 'lead';
  if(kd) for(let k = nW; k >= 1; k--) for(const hi of [true, false]){ const i1 = X[k - 1], i2 = X[k], a = P[k - 1], z = P[k], m = .01 * Math.abs(z - a); let e = hi ? Math.max(a, z) + m : Math.min(a, z) - m, q = -1;
    if(i1 < 0) continue; for(let i = i1 + 1; i < i2; i++) if(hi ? c[i].high > e : c[i].low < e){ e = hi ? c[i].high : c[i].low; q = i } if(q < 0) continue;
    const at = (z > a) === hi ? k : k - 1, ng = mot && k % 2 === 1 && at === k - 1, nm = `${k - 1}번과 ${k}번 사이에 ${at}번보다 ${hi ? '높은 고점' : '낮은 저점'}이 있음`;
    R.push({ id:`in${k}${hi ? 'h' : 'l'}`, st: ng ? 0 : 2, nm, vl: `${nf(e)}, ${hm(c[q].time)}`, mv: { k: at, t: c[q].time, p: e },
      tp: '점을 잘못 눌렀다면 그 자리로 옮기세요. ' + (ng ? '임펄스와 다이애고널의 1 · 3 · 5번째 파동은 시작점을 다시 넘을 수 없어요.' : (at !== k ? '맞게 눌렀다면 이 파동이 확장 플랫처럼 시작점을 한 번 넘었다가 간 것이어야 해요.' : mot && k % 2 === 1 ? '맞게 눌렀다면 이 파동 안쪽의 5파가 절단된 것이어야 해요.' : '맞게 눌렀다면 이 파동이 삼각수렴이거나, 마지막 안쪽 파동이 짧게 끝난 플랫이어야 해요.') + ' 검산기를 하나 더 그려서 안쪽 점을 따로 찍어 확인하세요.') });
    marks.push({ t: c[q].time, p: e, hi, ng, k: at }) }

  /* 5) 확인 가격 cf · 무효 가격 iv · 확인되면 갈 방향 rd · 기한 비율 dlR · 5파가 넘으면 안 되는 가격 lim · 목표 G */
  let nm = '', stg = '', mea = '', cf = NaN, iv = NaN, rd = 0, dlR = 0, lim = NaN, cfW = '', ivW = ''; const G = [], tg = (n, base, a, b, r, tp) => G.push({ nm: n, px: proj(base, a, b, r), tp }), back = (k, w) => [.382, .5, .618].forEach(r => tg(pct(r), P[k], P[k], P[0], r, `${w} 전체의 ${pct(r)} 되돌림`));
  const up = d === 1 ? '상승 ' : '하락 ', irr = kd === 'tri' && d * (P[2] - P[0]) <= 0;
  if(kd) R.push(...check(kd));
  if(kd === 'run'){ nm = up + 'A · B파(1 · 2파) 끝'; stg = 'C파(3파) 진행 중'; cf = P[1]; iv = P[2]; rd = d; mea = '2번 점이 B파(2파)의 끝이라고 보고 다음 파동의 길이를 계산해요.';
    cfW = '1번 점을 넘으면 C파나 3파가 시작된 것으로 봐요.'; ivW = '2번 점을 깨면 B파(2파)가 아직 안 끝난 것이니 2번 점을 옮겨야 해요.';
    tg('A×0.618', P[2], P[0], P[1], .618, 'C파가 A파의 0.618배'); tg('A×1', P[2], P[0], P[1], 1, 'C파가 A파와 같은 길이'); tg('A×1.618', P[2], P[0], P[1], 1.618, 'C파(3파)가 A파(1파)의 1.618배') }
  else if(kd === 'abc'){ nm = `${up}ABC, ${R.find(r => r.id === 'abcB').nm}`; stg = 'C파 끝'; cf = P[2]; iv = P[3]; rd = -d; mea = '조정이 끝났다면 반대 방향으로 전체의 38.2%는 되돌리고, 보통 61.8%까지 봐요. C파는 임펄스나 다이애고널이어야 해요. 검산기를 하나 더 그려서 C파 안쪽의 점 여섯 개를 따로 찍어 보세요.';
    cfW = 'B 끝을 되돌리면 ABC가 끝난 것으로 봐요.'; ivW = 'C 끝을 깨면 C파가 아직 진행 중이에요. 3번 점을 옮겨 다시 검산하세요.'; back(3, 'ABC') }
  else if(kd === 'imp'){ nm = up + (trnc ? '임펄스 (5파 절단)' : '임펄스');
    const q = cross(0, 2, 3), q2 = nW === 5 && cross(2, 4, 5), ln = (k1, k2, k3, ng) => { const b = x(P[k2]), y = b + (b - x(P[k1])) / (X[k2] - X[k1]) * (X[k3] - X[k2]); tl.push({ ng, pts: [[T[k1], P[k1]], [T[k2], P[k2]], [T[k3], lg ? Math.exp(y) : y]] }) };
    if(q && q.n) ln(0, 2, 3, q.dp > .05 * A[1]); if(q2 && q2.n) ln(2, 4, 5, false);
    if(nW === 3){ stg = '4파 진행 중'; mea = '3파가 끝났다고 보고 4파가 쉬어 갈 자리를 계산해요.'; cf = P[3]; iv = P[1]; rd = d; cfW = '3번 점을 다시 넘으면 4파가 끝나고 5파가 시작된 것으로 봐요.'; ivW = `1번 점(1파 끝)까지 ${d === 1 ? '내려오면' : '올라오면'} 겹침이라 임펄스가 아니에요.`; [.236, .382, .5].forEach(r => tg(pct(r), P[3], P[3], P[2], r, `4파가 3파를 ${pct(r)} 되돌림`)) }
    else if(nW === 4){ stg = '5파 진행 중'; mea = '4파가 끝났다고 보고 5파의 길이를 계산해요.'; cf = P[3]; iv = P[4]; rd = d; cfW = '3번 점을 넘으면 5파가 절단 없이 나온 거예요.'; ivW = '4번 점을 깨면 4파가 아직 안 끝난 것이니 4번 점을 옮겨야 해요.'; tg('1파×1', P[4], P[0], P[1], 1, '5파가 1파와 같은 길이');
      if(conv){ lim = proj(P[4], P[2], P[3], 1); G.push({ nm:'5파 한계', px: lim, tp:'5파가 3파와 같은 길이가 되는 가격. 넘으면 카운트가 틀린 거예요' }) } else { tg('0-3×0.618', P[4], P[0], P[3], .618, '5파가 0번부터 3번까지 길이의 0.618배'); tg('5파 연장', P[4], P[0], P[3], 1, '5파가 길게 뻗을 때 (0번부터 3번까지와 같은 길이)') } }
    else { stg = '5파 끝'; rd = -d; iv = P[5]; if(trnc){ dlR = 1; cf = P[0]; mea = '5파 절단이 맞다면 반대 방향의 힘이 강해서, 임펄스 전체를 만들어진 시간보다 짧은 시간 안에 되돌려요.'; cfW = '시작점을 전부 되돌리면 5파 절단이 맞았던 것으로 봐요.'; ivW = '5번 점을 깨면 5파가 아직 진행 중이에요. 3번 점까지 넘으면 절단이 아니에요.' }
      else { cf = P[4]; mea = '5파까지 끝났다면 임펄스 전체를 38.2% 이상 되돌리는 조정이 나와요.'; cfW = '4번 점(4파 끝)을 되돌리면 5파가 끝난 것으로 봐요.'; ivW = '5번 점을 넘으면 5파가 아직 진행 중이에요.' } back(5, '임펄스') } }
  else if(kd === 'end' || kd === 'lead'){ nm = `${up}${kd === 'end' ? '엔딩' : '리딩'} 다이애고널 (${conv ? '수렴' : '확산'})`;
    if(nW === 3){ stg = '4파 진행 중'; mea = '3파가 끝났다고 보고 4파가 넘지 말아야 할 가격을 계산해요.'; cf = P[3]; iv = conv ? proj(P[3], P[1], P[2], 1) : P[2]; rd = d; cfW = '3번 점을 다시 넘으면 4파가 끝나고 5파가 시작된 것으로 봐요.'; ivW = conv ? '4파가 2파와 같은 길이가 되는 가격이에요. 여기를 넘으면 수렴형이 아니에요.' : '2번 점을 넘으면 다이애고널이 아니에요.' }
    else if(nW === 4){ stg = '5파 진행 중'; mea = '4파가 끝났다고 보고 5파의 길이를 계산해요.'; cf = P[3]; iv = P[4]; rd = d; cfW = '3번 점을 넘으면 5파가 제대로 나온 거예요.'; ivW = '4번 점을 깨면 4파가 아직 안 끝난 것이니 4번 점을 옮겨야 해요.';
      if(conv){ lim = proj(P[4], P[2], P[3], 1); tg('3파×0.618', P[4], P[2], P[3], .618, '5파가 3파의 0.618배'); G.push({ nm:'5파 한계', px: lim, tp:'5파가 3파와 같은 길이가 되는 가격. 넘으면 카운트가 틀린 거예요' }) } else { tg('3파×1', P[4], P[2], P[3], 1, '5파가 3파와 같은 길이 (확산형은 이보다 길어야 해요)'); tg('0-3×1', P[4], P[0], P[3], 1, '5파가 0번부터 3번까지와 같은 길이 (확산형에서 흔한 자리)') } }
    else if(kd === 'end'){ stg = '5파 끝'; dlR = .5; rd = -d; cf = P[0]; iv = P[5]; mea = '엔딩 다이애고널이 맞다면 다음 파동이 패턴 전체를 만들어진 시간의 50% 안에 되돌려요.'; cfW = '시작점을 전부 되돌리면 엔딩 다이애고널이 맞았던 것으로 봐요.'; ivW = '5번 점을 깨면 패턴이 아직 안 끝난 것이니 5번 점을 옮겨 다시 검산하세요. 1파나 A파 자리라면 설정에서 "리딩 다이애고널"로 바꿔 보세요.' }
    else { stg = '5파 끝'; rd = d; cf = P[5]; iv = P[0]; mea = '리딩 다이애고널은 1파나 A파 자리예요. 조정이 한 번 나온 뒤 같은 방향으로 이어진다고 봐요.'; cfW = '5번 점을 다시 넘으면 조정이 끝나고 같은 방향으로 이어지는 것으로 봐요.'; ivW = '시작점까지 전부 되돌리면 리딩이 아니라 엔딩 다이애고널이에요.'; back(5, '다이애고널') } }
  else if(kd === 'tri'){ nm = `${irr ? '불규칙 ' : ''}삼각수렴 (${d === 1 ? '아래로' : '위로'} 분출 예상)`;
    if(nW === 3){ stg = 'D파 진행 중'; mea = `D파는 B 끝(${nf(P[2])})을 넘지 않고 끝나야 해요. D파가 끝나면 4번 점을 찍으세요. 그때부터 확인 가격이 나와요.` }
    else if(nW === 4){ stg = 'E파 진행 중'; mea = 'D파가 끝났다고 보고 E파가 넘지 말아야 할 가격을 계산해요.'; cf = P[4]; iv = P[3]; rd = -d; cfW = 'D 끝을 깨면 E파가 끝나고 분출이 시작된 것으로 봐요.'; ivW = 'C 끝을 넘으면 삼각수렴이 아니에요.' }
    else { stg = 'E파 끝'; cf = P[4]; iv = P[5]; rd = -d; mea = '삼각수렴이 끝나면 들어온 방향 그대로 한 번에 분출한다고 봐요.'; cfW = 'D 끝을 깨면 삼각수렴이 끝난 것으로 봐요.'; ivW = `E 끝을 넘으면 E파가 아직 진행 중이에요. A 끝(${nf(P[1])})까지 가면 삼각수렴은 무효예요.`;
      let kl = 1; for(let k = 2; k <= 5; k++) if(A[k] > A[kl]) kl = k; const ga = kl % 2 ? P[kl] : P[kl - 1], gb = kl % 2 ? P[kl - 1] : P[kl];
      if(irr){ tg('분출×1.382', P[5], ga, gb, 1.382, '불규칙 삼각수렴 분출의 최소 (가장 긴 파동의 1.382배)'); tg('분출×1.618', P[5], ga, gb, 1.618, '불규칙 삼각수렴 분출 목표 (가장 긴 파동의 1.618배)') } else tg('분출×1', P[5], ga, gb, 1, '일반 삼각수렴 분출 목표 (가장 긴 파동의 1배)') } }

  /* 6) 마지막 점 뒤: 확인 가격과 무효 가격 중 어디에 먼저 닿았는지, 기한 안에 어디까지 갔는지, 확인 뒤 1배와 손절 중 무엇이 먼저였는지 */
  const iL = nP ? X[nP - 1] : -1, has = fin(cf) && fin(iv) && iL >= 0, tL = nP ? T[nP - 1] : 0, made = nP ? tL - T[0] : 0, hasD = has && dlR > 0, dlT = hasD ? tL + Math.round(dlR * made) : 0, L = cf > iv, bad = b => L ? b.low < iv : b.high > iv;
  let st = 0, stT = 0, iC = -1, best = 0, nxt = false, res = 0, resT = 0;
  const tp1 = has ? 2 * cf - iv : NaN, tp2 = has ? 3 * cf - 2 * iv : NaN;
  if(has){ for(let i = iL + 1; i < N && !st; i++){ const b = c[i]; if(!hasD || b.time <= dlT) best = Math.max(best, ((L ? b.high : b.low) - iv) / (cf - iv)); if(bad(b)) st = -1; else if(L ? b.high >= cf : b.low <= cf) st = 1; if(st){ stT = b.time; iC = i } }
    /* 진행 중이던 파동이 끝난 것으로 보이면 다음 점을 찍으라고 알려요 */
    if(st === 1 && nW < 5 && kd !== 'abc') nxt = nW === 3 || kd === 'tri' || c.slice(iC + 1).some(bad);
    if(st !== -1 && fin(lim)){ let e = P[4]; for(let i = iL + 1; i < N; i++) e = d === 1 ? Math.max(e, c[i].high) : Math.min(e, c[i].low); if((e - lim) * d > 0) R.push({ id:'lim', st: 0, nm:'5파가 3파보다 길어짐', vl:`${nf(e)}까지 가서 한계(${nf(lim)})를 넘음`, tp:'3파가 1파보다 짧을 때 5파가 3파보다 길어지면 3파가 가장 짧은 파동이 되어 카운트가 틀린 거예요.' }) }
    if(st === 1) for(let i = iC; i < N && !res; i++){ res = bad(c[i]) ? -1 : (L ? c[i].high >= tp1 : c[i].low <= tp1) ? 1 : 0; if(res) resT = c[i].time } }
  let hh = NaN, ll = NaN; if(iL >= 0) for(let i = iL + 1; i < N; i++){ hh = fin(hh) ? Math.max(hh, c[i].high) : c[i].high; ll = fin(ll) ? Math.min(ll, c[i].low) : c[i].low }
  /* 목표: 이미 닿았는지, 확인 가격보다 앞인지 뒤인지 (조정이 쉬어 갈 자리를 재는 모양이면 앞뒤를 나누지 않아요) */
  const cor = kd === 'lead' && nW === 5 || (kd === 'imp' && nW === 3), lp = P[nP - 1]; G.forEach(g => { g.hit = g.px >= lp ? (fin(hh) ? hh : lp) >= g.px : (fin(ll) ? ll : lp) <= g.px; g.when = cor || !has ? 'at' : (g.px - cf) * (cf - iv) > 0 ? 'post' : 'pre' });
  /* 7) 30일 방향: 어제 일봉 종가와 그보다 30일 앞 종가. 이미 확인됐으면 확인 가격에 닿은 때의 방향 */
  const DB = env.day, dirAt = t => { if(!DB || !DB.length || sec > DAY) return null; const t0 = Math.floor(t / DAY) * DAY; let j = DB.length - 1; while(j >= 0 && DB[j].time >= t0) j--; if(j < 30) return null; const a = DB[j].close, b = DB[j - 30].close; return { dir: a > b ? 1 : a < b ? -1 : 0, a, b } };
  const S0 = dirAt(c[N - 1].time), S = st === 1 ? dirAt(c[iC].time) : S0, cnt = q => R.filter(r => r.st === q).length, nNg = cnt(0);
  let day = null; if(has && S && S.dir && st !== -1){ const same = S.dir === rd, done = kd === 'imp' && nW === 5 && !trnc && nNg <= 1, known = (nW !== 3 || kd === 'abc') && kd !== 'lead'; day = { ...S, same, done, avg: !known ? null : same ? (done ? 0 : .07) : done ? -.07 : -.01 } }
  const ng = k => check(k).filter(r => r.st === 0).length;
  return { nP, nW, skip, fut, d, badK, hist, oth, noAfter: nP > 0 && iL < 0, X, T, P, A, B, D, kd, conv, trnc, gap, nm, stg, mea, cf, iv, rd, cfW, ivW, lim, R, G, marks, tl, nOk: cnt(1), nNg, nRf: cnt(2), can: mot || (kd === 'tri' && O.kind !== 'auto') || nNg > 0,
    has, st, stT, best, nxt, res, resT, tp1, tp2, hasD, dlT, dlR, tL, made, now, over: hasD && now > dlT, late: hasD && st === 1 && stT > dlT, odds: has && st === 0 ? Math.max(0, Math.min(1, (close - iv) / (cf - iv))) : NaN, close, cor, day, dir0: S0 ? S0.dir : 0, alt: nW >= 4 && !badK ? { imp: ng('imp'), dia: ng('end'), tri: ng('tri') } : null }
}

/* ── 차트와 잇기 ── */
/* 30일 방향에 쓰는 일봉: 한 번 받아 두고 날이 바뀌면 다시 받아요 */
const DB = new Map(); let ver = 0;
const redraw = () => { ver++; LC.drawPoke && LC.drawPoke(); ((LC.app && LC.app.views) || []).forEach(v => v.dockSync && v.dockSync()) };
const dayBars = (m, s) => { if(m !== 'futures' && m !== 'spot') return null; const k = m + '|' + s, d0 = Math.floor(Date.now() / 864e5) * DAY, o = DB.get(k); if(o && (o.d === d0 || o.busy || Date.now() - o.at < 6e4)) return o.c;
  const q = { c: o ? o.c : null, d: 0, at: Date.now(), busy: true }; DB.set(k, q); q.p = LC.bars(m, s, '1d', 1000).then(c => { q.c = c; if(c.length && c[c.length - 1].time >= d0) q.d = d0 }).catch(() => {}).finally(() => { q.busy = false; q.at = Date.now(); redraw() }); return q.c };
const dayReady = async (m, s) => { dayBars(m, s); const o = DB.get(m + '|' + s); if(o && o.busy) await o.p };

/* ── 내 매매 점검 ──────────────────────────────────────
   영상에서 말한 매매 115건(2023-04 ~ 2026-11-12)과 설정에 적은 새 기록을 네 칸(BTC 30일 방향 × 롱 · 숏)으로 나눠 익절 비율을 세고, 지금 확인 방향이 어느 칸인지 봐요.
   두 기록을 합쳐 20건 이상이면서 익절이 절반이 안 되는 칸이 "약한 자리"예요 */
const CELL = ['상승 중 롱', '상승 중 숏', '하락 중 롱', '하락 중 숏'], VN = [30, 47, 16, 22], VW = [22, 20, 12, 17], WK = [[1, '그대로'], [.5, '절반'], [0, '쉬기']];
let draft = null;   /* 설정 창을 열어 둔 동안의 값. 확인을 눌러야 저장돼요 */
const myOpt = () => { if(draft) return draft; const q = store.get('wcMy', null) || {}; return { on: q.on === 0 ? 0 : 1, wk: WK.some(w => w[0] === q.wk) ? q.wk : .5, log: typeof q.log === 'string' ? q.log : '' } };
/* 새 매매 기록 읽기: 한 줄 = 날짜, 방향, 결과. now = 지금(초). L = [{ dy: 날짜(1970년부터 센 날), d: 1 롱 · -1 숏, w: 1 익절 · -1 손절 · 0 본절, r: 손절폭의 몇 배(안 적었으면 null) }], bad = 못 읽은 줄 수, b1 = 그 첫 줄 */
const numOf = s => /^-?(\d+\.?\d*|\.\d+)$/.test(s) ? +s : null;
const dayOf = (s, now) => { const m = s.match(/\d+[-/.]\d+([-/.]\d+)?/); if(!m) return null; const a = m[0].split(/[-/.]/).map(Number), two = a.length === 2, [mo, dd] = a.slice(-2); let y = two ? new Date(now * 1000 + 324e5).getUTCFullYear() : a[0]; if(y < 100) y += 2000;
  if(y < 2017 || mo < 1 || mo > 12 || dd < 1 || dd > 31) return null; if(two && Date.UTC(y, mo - 1, dd) > now * 1000 + 864e5) y--; return Math.floor(Date.UTC(y, mo - 1, dd) / 864e5) };   /* 연도를 뺀 날짜가 앞날이면 작년으로 봐요 */
const readLog = (text, now) => { const o = { L: [], bad: 0, b1: '' };
  text.split('\n').forEach(q => { if(!q.trim()) return; const at = q.search(/[롱숏]/), dy = at < 0 ? null : dayOf(q.slice(0, at), now); let r = null, win = false, loss = false, even = false;
    if(at >= 0) q.slice(at + 1).split(/\s+/).forEach(w => { const sg = /^[+-]/.test(w); let t = w.replace(/[+R]/g, ''); if(sg) t = t.replace(/배/g, ''); if(r == null) r = numOf(t); win = win || w.includes('익'); loss = loss || w.includes('손'); even = even || w.includes('본') });   /* 혼자 떨어진 숫자만 결과로 봐요 (5배, x10, 3%는 건너뛰어요) */
    loss = loss && !win; even = even && !win && !loss; if(loss && r != null) r = -Math.abs(r);
    if(dy == null || (r == null && !win && !loss && !even)){ o.bad++; o.b1 = o.b1 || q.trim(); return }
    o.L.push({ dy, d: q[at] === '롱' ? 1 : -1, w: r == null ? (win ? 1 : loss ? -1 : 0) : Math.sign(r), r: r == null && even ? 0 : r }) }); return o };
/* 어떤 날의 BTC 30일 방향: 그 전날 종가와 거기서 30일 앞 종가 (1 상승 · -1 하락 · 0 모름) */
const btcDir = (B, dy) => { const n = B ? B.length : 0; if(!n) return 0; const i = Math.min(n - 1 - (Math.floor(B[n - 1].time / DAY) - dy), n - 1); return i < 31 ? 0 : Math.sign(B[i - 1].close - B[i - 31].close) };
/* 새 기록을 칸마다 세기: n 승패가 있는 건수 · w 익절 · r 배수 합 · k 배수를 아는 건수 (마지막 칸은 합계). even 본절 수 · unk BTC 방향을 모르는 건수 */
const tally = (J, B) => { const c = Array.from({ length: 5 }, () => ({ n: 0, w: 0, r: 0, k: 0 })); let even = 0, unk = 0;
  J.L.forEach(x => { const b = btcDir(B, x.dy); if(!x.w) even++; if(!b) unk++; (b ? [4, (b === 1 ? 0 : 2) + (x.d === 1 ? 0 : 1)] : [4]).forEach(k => { const e = c[k]; if(x.w) e.n++; if(x.w === 1) e.w++; if(x.r != null){ e.r += x.r; e.k++ } }) });
  return { c, even, unk, all: J.L.length, bad: J.bad, b1: J.b1 } };
const cellOf = (q, k) => { const n = VN[k] + q.c[k].n, w = VW[k] + q.c[k].w; return { k, n, w, wr: w / n, weak: n >= 20 && w / n < .5 } };
/* 계산 결과(r)에 붙일 점검: S = 설정, B = BTC 일봉, now = 지금(초), pc = 한 번에 잃을 계좌 %. 확인 가격이 없거나 무효가 됐으면 칸은 안 정해요 */
const mine = (r, S, B, now, pc) => { if(!S.on) return null; const q = tally(readLog(S.log, now), B), bd = btcDir(B, Math.floor((r.st === 1 ? r.stT : r.now) / DAY)), o = { ...q, bd, wk: S.wk, pc };
  if(bd && r.has && !r.badK && r.st !== -1){ Object.assign(o, cellOf(q, (bd === 1 ? 0 : 2) + (r.rd === 1 ? 0 : 1))); o.cut = o.weak ? S.wk : 1; if(!r.res) o.sz = pc / (Math.abs(r.cf - r.iv) / r.cf) } return o };
const riskPct = () => { const p = +(store.get('riskCfg', null) || {}).pct; return p > 0 ? p : 1 };
const run = (c, it, env) => { const r = calc(c, it.pts, it.o, env); if(r.nP > 2) r.my = mine(r, myOpt(), dayBars('futures', 'BTCUSDT'), env.now, riskPct()); return r };
const P0 = (w, n) => Math.round(100 * w / n) + '%', cellT = o => `BTC ${CELL[o.k]}, 익절 ${Math.round(100 * o.wr)}%`, sumT = v => (v > 0 ? '+' : '') + +v.toFixed(2) + '배';
/* 서버에 올리는 확인 가격 알림에는 그날의 BTC 방향을 미리 알 수 없어서 조건으로 적어요 */
const weakIf = up => { const S = myOpt(); if(!S.on) return ''; const q = tally(readLog(S.log, Date.now() / 1000), dayBars('futures', 'BTCUSDT')), [a, b] = [0, 2].map(k => cellOf(q, k + (up ? 0 : 1)).weak); return a && b ? ', 내 기록에서 약한 자리' : a || b ? `, BTC가 30일 전보다 ${a ? '높으면' : '낮으면'} 약한 자리` : '' };

/* 그림 하나의 계산 결과. 봉이나 점, 설정이 바뀔 때만 다시 계산해요 */
const CA = new WeakMap();
const of = (it, v) => { const c = v.shown; if(!c || c.length < 3 || it.pts.length < 3 || (!v.loadedSym && !v.replay)) return null; const b = c[c.length - 1], sec = LC.TFMS[v.tf] / 1000, now = v.replay ? b.time : Date.now() / 1000;
  const k = [c.length, c[0].time, b.time, b.high, b.low, b.close, sec, Math.floor(now / 60), v.prec, ver, JSON.stringify([it.pts, it.o])].join('|'), o = CA.get(it); if(o && o.k === k) return o.r;
  const r = run(c, it, { sec, now, nf: p => LC.fmtN(p, v.prec), day: dayBars(v.market, v.sym) }); CA.set(it, { k, r }); return r };
/* 화면에 놓을 점: 꼬리 끝에 맞춘 자리 (쓰지 않는 점은 누른 자리) */
const ptsOf = (it, v) => { const r = of(it, v); return r ? it.pts.map((q, k) => k < r.nP ? { t: r.T[k], p: r.P[k] } : q) : it.pts };
const names = (kd, sty) => (STYLES[sty] || STYLES.n)[kd === 'abc' || kd === 'run' || kd === 'tri' ? 2 : 1].split(' ');
const maxPts = it => optOf(it).kind === 'abc' ? 4 : 6;
/* 점을 찍는 동안 위에 뜨는 안내. n = 지금 찍을 점 번호 */
const NEXT = ['0번 점(시작)', '1번 점(1파 · A파 끝)', '2번 점(2파 · B파 끝)', '3번 점(3파 · C파 끝)', '4번 점(4파 · D파 끝)', '5번 점(5파 · E파 끝)'];
const hint = (n, phone) => `${NEXT[Math.min(n, 5)]}을 누르세요` + (n === 0 ? ' · 고점 · 저점 근처만 눌러도 꼬리 끝에 맞춰져요' : n < 3 ? '' : phone ? ' · 아직 안 나왔으면 "끝내기"' : ' · 아직 안 나왔으면 Enter');

/* 차트에 그리기: 파동 선과 점 이름, 어긋난 자리(△), 넘은 추세선, 확인 · 무효 · 1배 · 목표 가격, 기한 상자 */
function paint(ctx, D, it, A){
  const draft = D.draft === it, r = draft ? null : of(it, D.v), Q = (r ? ptsOf(it, D.v) : it.pts).map(q => ({ x: D.tToX(q.t), y: D.pToY(q.p) })); if(Q.some(q => q.x == null || q.y == null)) return;
  const lt = document.documentElement.dataset.theme === 'light', rd = c => LC.color && LC.color.readable ? LC.color.readable(c, lt) : c, col = it.color, o = optOf(it), nf = p => LC.fmtN(p, D.v.prec), halo = lt ? 'rgba(255,255,255,.9)' : 'rgba(11,12,15,.85)', F = '"Noto Sans KR", sans-serif';
  const line = (x1, y1, x2, y2) => { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke() }, txt = (t, x, y, c, al = 'left', f = '11px') => { ctx.font = `${f} ${F}`; ctx.textAlign = al; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; ctx.setLineDash([]); ctx.lineWidth = 3; ctx.strokeStyle = halo; ctx.strokeText(t, x, y); ctx.fillStyle = c; ctx.fillText(t, x, y) };
  ctx.save(); ctx.beginPath(); Q.forEach((q, i) => i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)); ctx.stroke();
  const up = it.pts.length > 1 && it.pts[1].p > it.pts[0].p, nms = names(r ? r.kd : '', o.sty); Q.forEach((q, k) => { const hi = (k % 2 === 1) === up; txt(nms[k] || String(k), q.x, q.y + (hi ? -13 : 13), rd(col), 'center', '600 13px') });
  if(r && r.kd){
    r.tl.forEach(l => { const Z = l.pts.map(q => [D.tToX(q[0]), D.pToY(q[1])]); if(Z.some(z => z[0] == null || z[1] == null)) return; ctx.strokeStyle = l.ng ? COL.no : COL.tm; ctx.lineWidth = 1; ctx.setLineDash([2, 3]); line(...Z[0], ...Z[1]); line(...Z[1], ...Z[2]) });
    r.marks.forEach(m => { const X = D.tToX(m.t), Y = D.pToY(m.p); if(X == null || Y == null) return; txt(`△ ${nf(m.p)}`, X, Y + (m.hi ? -11 : 11), rd(m.ng ? COL.no : COL.tm), 'center') }) }
  if(r && r.has){ const x0 = D.tToX(r.tL), bs = D.bars(), xr = Math.min(A.w - 4, D.tToX(bs[bs.length - 1].time) + 20 * D.spacing()), used = [];
    if(x0 != null && xr > x0 + 8){ const y = p => D.pToY(p), yc = y(r.cf), yi = y(r.iv);
      if(r.hasD && o.dl && r.st !== -1 && yc != null && yi != null){ const xd = D.tToX(r.dlT), x1 = Math.min(xd, A.w + 2); ctx.globalAlpha = r.over ? .06 : .11; ctx.fillStyle = COL.tm; ctx.fillRect(x0, Math.min(yc, yi), x1 - x0, Math.abs(yi - yc)); ctx.globalAlpha = r.over ? .35 : .7; ctx.strokeStyle = COL.tm; ctx.lineWidth = 1; ctx.setLineDash([2, 3]); ctx.strokeRect(x0, Math.min(yc, yi), x1 - x0, Math.abs(yi - yc)); ctx.globalAlpha = 1;
        txt(`기한 ${hm(r.dlT)}`, Math.min(xd, A.w - 6), yc + (r.rd === 1 ? -11 : 11), rd(COL.tm), xd > A.w - 90 ? 'right' : 'center') }
      const row = (p, c, name, dash, tag) => { const Y = y(p); if(Y == null || Y < -20 || Y > A.h + 20) return; ctx.strokeStyle = c; ctx.lineWidth = 1; ctx.setLineDash(dash); line(x0, Y, xr, Y); if(used.some(u => Math.abs(u - Y) < 15)) return; used.push(Y); const t = `${name} ${nf(p)}`; if(tag){ ctx.setLineDash([]); ctx.textAlign = 'left' } if(tag) D.label(ctx, t, xr, Y, c, '#0b0c0f', 'right'); else txt(t, xr - 2, Y - 8, rd(c), 'right', '10.5px') };
      row(r.cf, r.st === -1 ? COL.dim : COL.ok, r.st === 1 ? '확인됨' : '확인', [], true); row(r.iv, r.st === 1 ? COL.dim : COL.no, r.st === -1 ? '무효됨' : '무효', [], true);
      if(o.tg && r.st === 1 && r.tp1 > 0) row(r.tp1, COL.ok, `${r.res === 1 ? '✓ ' : ''}1배`, [2, 3]);
      if(o.tg && r.st !== -1) r.G.forEach(g => { if(g.px > 0) row(g.px, COL.dim, `${g.hit ? '✓ ' : ''}${g.nm}`, [2, 3]) }) } }
  ctx.restore() }

/* ── 결과 카드와 자세히 창 ── */
const warns = r => [r.fut >= 0 && `${r.fut}번 점이 아직 오지 않은 시간에 있어서 빼고 계산했어요. 지난 봉으로 옮겨 주세요.`, r.skip > 0 && `${r.skip}번 점이 앞 점과 같은 봉이거나 더 왼쪽이라 ${r.skip}번부터는 쓰지 않았어요. 점을 끌어서 옮기세요.`,
  r.hist && '불러온 봉보다 앞에 있는 점이 있어요. 그 점은 누른 가격을 그대로 쓰고 봉이 필요한 규칙은 건너뛰어요. 더 큰 시간봉에서 보면 정확해져요.', r.oth && '누른 가격이 그 시간의 봉과 20% 넘게 달라요. 다른 종목에서 옮겨 온 점이 아닌지 확인하세요.', r.noAfter && '마지막 점도 불러온 봉보다 앞이라 그 뒤에 어떻게 됐는지는 계산하지 못했어요.'].filter(Boolean);
/* 카드 줄: [이름, 값, 색]. 줄 이름은 자세히 창에서도 같이 써요 */
function rows(r, nf){ const W = warns(r).length ? ' ⚠' : '';
  if(r.nP < 3) return [['파동', `점이 ${r.nP}개예요. 3개부터 검산해요${W}`, COL.tm]];
  if(r.badK) return [['파동', `${r.badK}번 점을 확인하세요${W}`, COL.no], ['', `${r.badK}번 점은 ${r.badK - 1}번 점보다 ${(r.badK % 2 === 1) === (r.d === 1) ? '높아야' : '낮아야'} 해요`, '']];
  const L = [], f = r.R.find(q => q.st === 0) || r.R.find(q => q.st === 2), up = (a, b) => ` (${chg(a, b)})`;
  L.push(['파동', `${r.nm} · ${r.stg}${r.nxt ? `\n${r.nP}번 점을 찍을 때예요` : r.st === 1 && r.res === -1 && (r.nW === 5 || r.kd === 'abc') ? '\n확인된 뒤 다시 무효' : ''}${W}`, '']);
  L.push(['규칙', `${r.can ? `통과 ${r.nOk} · 위반 ${r.nNg}` : '어길 규칙 없음'}${r.nRf ? ` · 참고 ${r.nRf}` : ''}${f ? `\n${f.st ? '△' : '✗'} ${f.nm}` : ''}`, r.nNg ? COL.no : r.nRf ? COL.tm : '']);
  if(r.hasD) L.push(['시간 기한', r.st === 1 ? `${r.late ? '기한 뒤에' : '기한 안에'} 회복\n${hm(r.stT)}` : r.st === -1 ? `끝점을 먼저 깸\n${hm(r.stT)}` : r.over ? `${hm(r.dlT)} 지남\n그때까지 ${pct(r.best)}만 회복` : `${hm(r.dlT)}\n${dur(r.dlT - r.now)} 남음`, r.st === 1 ? (r.late ? COL.tm : COL.ok) : r.st === -1 ? COL.dim : r.over ? COL.tm : '']);
  if(r.has){ const rr = Math.abs(r.cf - r.close) / Math.max(Math.abs(r.close - r.iv), 1e-12);
    L.push(['확인 가격', nf(r.cf) + (r.st === 0 ? `${up(r.close, r.cf)}\n먼저 닿을 확률 ${(r.odds * 100).toFixed(0)}% · 손익비 ${rr < 1000 ? rr.toFixed(1) : '1000 넘음'}` : r.st === 1 ? `\n${hm(r.stT)} 닿음` : ''), r.st === -1 ? COL.dim : COL.ok]);
    L.push(['무효 가격', nf(r.iv) + (r.st === 0 ? up(r.close, r.iv) : r.st === -1 ? `\n${hm(r.stT)} 닿음` : ''), r.st === 1 ? COL.dim : COL.no]);
    if(r.st !== -1 && r.tp1 > 0) L.push(['확인 뒤 익절', `1배 ${nf(r.tp1)}${r.tp2 > 0 ? ` · 2배 ${nf(r.tp2)}` : ''}${r.st === 1 ? `\n${r.res === 1 ? `1배에 먼저 닿음 ${hm(r.resT)}` : r.res === -1 ? `손절이 먼저 ${hm(r.resT)}` : `진행 중, 지금 ${((r.close - r.cf) / (r.cf - r.iv)).toFixed(1)}배`}` : ''}`, r.res === 1 ? COL.ok : r.res === -1 ? COL.no : '']) }
  if(r.G.length && r.st !== -1){ const t = w => r.G.filter(g => g.when === w).map(g => nf(g.px) + (g.hit ? ' ✓' : '')).join(' · '), a = t('pre'), b = t('post'); L.push([r.cor ? '조정 자리' : '목표', t('at') || [a && `확인 전 ${a}`, b && `확인 뒤 ${b}`].filter(Boolean).join('\n'), '']) }
  if(r.day) L.push([r.st === 1 ? '30일 방향 (확인 때)' : '30일 방향', `${r.day.dir === 1 ? '롱' : '숏'} · 확인 방향과 ${r.day.same ? '같음' : '반대'}${r.day.avg == null ? '' : `\n과거 평균 ${r.day.avg > 0 ? '+' : r.day.avg < 0 ? '−' : ''}${Math.abs(r.day.avg).toFixed(2)}R`}`, r.day.same && !r.day.done ? COL.ok : COL.tm]);
  const M = r.my; if(!M) return L;
  /* 내 매매 점검 */
  const sz = M.sz == null ? '' : M.cut ? `크기 계좌의 ${+(M.sz * M.cut).toFixed(1)}%${M.cut < 1 ? ' (절반)' : ''}` : '쉬는 자리', q = M.k == null ? [] : [M.weak ? '⚠ 약한 자리' : M.n < 20 ? `${M.n}건뿐` : '', sz].filter(Boolean);
  L.push(['내 기록', !M.bd ? 'BTC 일봉을 아직 못 불러왔어요' : M.k == null ? `BTC ${M.bd === 1 ? '상승' : '하락'} 중\n롱 익절 ${P0(VW[M.bd === 1 ? 0 : 2], VN[M.bd === 1 ? 0 : 2])} · 숏 익절 ${P0(VW[M.bd === 1 ? 1 : 3], VN[M.bd === 1 ? 1 : 3])}` : cellT(M) + (q.length ? '\n' + q.join(' · ') : ''), M.weak ? COL.no : M.k == null ? COL.dim : '']);
  if(M.all + M.bad){ const T = M.c[4]; L.push(['새 기록', `${M.all}건${T.n ? ` · 익절 ${P0(T.w, T.n)}` : ''}${T.k ? `\n합계 ${sumT(T.r)}` : ''}${M.bad ? `\n⚠ 못 읽은 줄 ${M.bad}개` : ''}`, M.bad ? COL.tm : T.r > 0 ? COL.ok : T.r < 0 ? COL.no : '']) }
  return L }

/* 상태판에 쌓을 카드 (LC.bdData). act(k): 접기 'fold' 또는 단추 이름 */
const cards = v => { const Dw = v.drawings; if(!Dw || (LC.app && LC.app.drawHidden)) return []; const L = Dw.items.filter(i => i.type === 'ewchk' && !i.hidden), lt = document.documentElement.dataset.theme === 'light', rd = c => c && LC.color && LC.color.readable ? LC.color.readable(c, lt) : c, out = [];
  L.forEach((it, n) => { const r = of(it, v); if(!r) return; const o = optOf(it), more = it.pts.length < maxPts(it) && it.pts.length === r.nP;
    out.push({ id: 'w' + it.id, key: 'ewchk', title: `파동 검산${L.length > 1 ? ' ' + (n + 1) : ''}`, fold: !!it.fd, rows: rows(r, p => LC.fmtN(p, v.prec)).map(q => [q[0], q[1], rd(q[2])]),
      chips: [...(more ? [{ k:'next', label:`${it.pts.length}번 점 찍기`, hot: r.nxt }] : []), { k:'info', label:'자세히' }, { k:'al', label: o.al ? '알림 켜짐' : '알림 켜기', tip:'확인 · 무효 가격, 1배 자리, 시간 기한, 다음 점을 찍을 때를 한 번씩 알려요' }, { k:'set', label:'설정' }],
      act: k => { if(k === 'fold'){ if(it.fd) delete it.fd; else it.fd = 1; Dw.save() } else if(k === 'next') nextPt(it, v); else if(k === 'info') detail(it, v); else if(k === 'al') setAl(it, v, !o.al); else if(k === 'set') Dw.settings(it) } }) }); return out };
/* 다음 점 하나 이어 찍기 */
const nextPt = (it, v) => { v.drawings.extend(it); LC.toast(`차트에서 ${NEXT[it.pts.length]}을 누르세요`, 'ok') };

const NOTE = '통과는 틀리지 않았다는 뜻이지 맞다는 뜻이 아니에요. 과거에 규칙을 전부 통과한 카운트의 성적은 위반이 있는 카운트와 차이가 없었어요. BTC 4시간봉을 사흘마다 보면 규칙을 전부 통과하는 5파 카운트가 늘 있었고, 88%는 위로 가는 카운트와 아래로 가는 카운트가 같이 있었어요.';
const TEST = '바이낸스 USDT 무기한 391개 코인의 4시간봉, 2020년부터 2026년 12월까지예요. 점은 기계가 찍었고, 수수료와 미끄러짐을 넣고 펀딩비는 뺐어요. R은 확인 가격에서 무효 가격까지의 거리(손절폭)예요. 과거 숫자이고 투자 조언이 아니에요.';
/* 자세히 창의 "내 매매 점검": 네 칸의 익절 비율과 새 기록 */
const myHtml = (r, line) => { const M = r.my; if(!M) return ''; const T = M.c[4], p = t => `<p>${esc(t)}</p>`;
  const rows = CELL.map((t, k) => { const e = M.c[k]; return `<tr${k === M.k ? ' class="on"' : ''}><td>${t}</td><td>${P0(VW[k], VN[k])} (${VN[k]}건 중 ${VW[k]}건)</td><td>${e.n || e.k ? [e.n ? `${e.n}건 중 ${e.w}건` : '', e.k ? sumT(e.r) : ''].filter(Boolean).join(', ') : '없음'}</td></tr>` }).join('');
  return line('내 기록', M.k != null && M.c[M.k].n ? `새 기록까지 합치면 이 칸은 ${M.n}건 중 익절 ${M.w}건이에요.` : '', M.sz == null ? '' : `확인 가격에 들어가 무효 가격에 손절하면 계좌의 ${M.pc}%를 잃는 크기는 계좌의 ${+M.sz.toFixed(1)}%예요.${M.cut < 1 ? ` 약한 자리라 설정대로 ${M.cut ? '절반만' : '쉬는 자리로'} 적었어요.` : ''}`)
    + line('새 기록', `설정에 적은 기록이에요. 합계는 손절폭을 1로 본 배수이고, 숫자로 적은 ${T.k}건만 더했어요.${M.even ? ` 본절 ${M.even}건은 익절 비율에서 뺐어요.` : ''}${M.unk ? ` ${M.unk}건은 그날의 BTC 방향을 몰라 합계에만 넣었어요.` : ''}`, M.bad ? `읽지 못한 첫 줄: ${M.b1.slice(0, 60)} · "12-27 숏 -1"이나 "12-27 숏 손절"처럼 날짜, 방향, 결과 순서로 적어 주세요.` : '')
    + `<div class="wc-t wc-m"><table><tr><th>BTC와 방향</th><th>영상에서 말한 매매의 익절</th><th>새 기록</th></tr>${rows}</table></div>`
    + p('영상 매매는 115건(2023-04 ~ 2026-11)이에요. 상승과 하락은 어제 BTC 일봉 종가를 그 30일 전과 견준 것으로, 스탠스 보드와 같은 기준이에요. 약한 자리는 두 기록을 합쳐 20건 이상이면서 익절 비율이 절반이 안 되는 칸이에요.')
    + p('반익절도 익절로 셌고 금액은 알 수 없어요. 진입 방식과 보유 시간은 매매마다 달라요. "30일 방향" 줄은 기계가 찍은 파동으로 잰 값이고 이 줄은 사람이 한 매매라서 서로 다를 수 있어요. 건수는 기계 쪽이 훨씬 많아요. 과거 기록이고 투자 조언이 아니에요.')
    + `<button class="btn sm" data-wc="log">새 매매 기록 ${M.all + M.bad ? '고치기' : '적기'}</button>` };
function detail(it, v){ const r = of(it, v); if(!r) return; const nf = p => LC.fmtN(p, v.prec), o = optOf(it), lt = document.documentElement.dataset.theme === 'light', rd = c => c && LC.color && LC.color.readable ? LC.color.readable(c, lt) : c, by = Object.fromEntries(rows(r, nf).map(q => [q[0], q])), sec = (t, b, s = '') => b ? `<h6>${t}${s ? `<small>${s}</small>` : ''}</h6>${b}` : '', p = t => t ? `<p>${esc(t)}</p>` : '';
  const line = (k, ...t) => { const q = by[k]; return q ? `<div class="wc-l"><span>${esc(k)}</span><b${q[2] ? ` style="color:${rd(q[2])}"` : ''}>${esc(q[1])}</b>${t.filter(Boolean).map(p).join('')}</div>` : '' };
  const MK = ['✗', '✓', '△'], CL = ['no', 'ok', 'rf'], RL = [...r.R].sort((a, b) => [0, 2, 1][a.st] - [0, 2, 1][b.st]);   /* 위반, 참고, 통과 순서 */
  const rule = r.R.length ? `<ul class="wc-r">${RL.map(q => `<li class="${CL[q.st]}"><i>${MK[q.st]}</i><div><b>${esc(q.nm)}</b>${q.vl ? `<span>${esc(q.vl)}</span>` : ''}${q.st !== 1 ? p(q.tp) : ''}${q.mv ? `<button class="btn sm" data-mv="${q.mv.k}|${q.mv.t}|${q.mv.p}">${q.mv.k}번 점을 그 자리로 옮기기</button>` : ''}</div></li>`).join('')}</ul><p>${NOTE}${r.can ? '' : ' 점 3개, ABC, 자동으로 고른 삼각수렴은 모양 이름만 붙이는 단계라 위반이 나올 수 없어요.'}</p>` : '';
  const dlT = r.hasD ? [`마지막 점에서 ${dur(r.dlT - r.tL)} 뒤예요. 패턴이 만들어진 ${dur(r.made)}의 ${pct(r.dlR)}예요. ${r.over ? '기한까지' : '지금까지'} 가장 멀리 간 곳은 시작점까지 거리의 ${pct(r.best)}예요.`,
    (r.trnc ? '과거 5파 절단 3,962개에서 기한 안에 시작점을 회복한 경우는 12%, 끝점을 먼저 깬 경우는 56%였어요.' : r.conv ? '과거 수렴형 4,164개에서 기한 안에 시작점을 회복한 경우는 12%, 끝점을 먼저 깬 경우는 44%, 기한까지 둘 다 아닌 경우가 44%였어요.' : '과거 확산형 8,547개에서 기한 안에 시작점을 회복한 경우는 14%였어요.') + ' 기한을 넘긴 뒤에도 시작점에 먼저 닿는 비율은 남은 거리로 계산한 값과 같았어요. 기한은 이름을 맞게 붙였는지 확인하는 용도예요.'] : [];
  const rc = Object.assign({ acct: null, pct: 1 }, store.get('riskCfg', {})), size = e => { const w = Math.abs(e - r.iv) / e; return w > 0 ? `손절폭 ${pct(w)}, 포지션은 계좌의 ${+(rc.pct / w).toFixed(1)}%${rc.acct ? ` (약 $${LC.fmtN(rc.acct * rc.pct / 100 / w, 0)})` : ''}` : '' };
  const szT = r.has && r.st !== -1 ? `<div class="wc-l"><span>확인 가격에서</span><b>${size(r.cf)}</b></div>${r.st === 0 ? `<div class="wc-l"><span>지금 가격에서</span><b>${size(r.close)}</b></div>` : ''}<p>무효 가격을 손절로 쓰고 계좌의 ${rc.pct}%를 걸 때예요. 계좌와 %는 포지션 도구 설정에서 바꿔요.</p>` : '';
  const tgT = r.G.length && r.st !== -1 ? r.G.map(g => `<div class="wc-l"><span>${esc(g.nm)}</span><b>${nf(g.px)} (${chg(r.close, g.px)}${g.hit ? ', 닿음' : ''})</b>${p(g.tp + (g.when === 'pre' ? '. 확인 가격보다 앞이에요' : ''))}</div>`).join('') + `<p>${r.cor ? '' : '확인 가격보다 앞에 있는 목표는 확인 가격에 들어가면 이미 지난 자리예요. '}비율로 계산한 자리일 뿐이고, 이 자리에서 멈춘다는 검증은 되지 않았어요.</p>` : '';
  const ptT = !r.badK && r.nW >= 1 ? `<div class="wc-t"><table><tr><th>점</th><th>시각</th><th>가격</th><th>움직임</th><th>걸린 시간</th><th>앞 파동 대비</th></tr>${Array.from({ length: r.nW + 1 }, (_, k) => `<tr><td>${k}</td><td>${hm(r.T[k])}</td><td>${nf(r.P[k])}</td><td>${k ? chg(r.P[k - 1], r.P[k]) : ''}</td><td>${k ? dur(r.D[k]) : ''}</td><td>${k > 1 ? pct(r.A[k] / r.A[k - 1]) : ''}</td></tr>`).join('')}</table></div><p>길이는 ${o.log ? '퍼센트(로그 눈금)' : '가격 차이'} 기준으로 쟀어요.${o.kind === 'auto' ? ' 파동 종류는 자동으로 골랐어요. 다르게 본다면 설정에서 직접 고르세요. 리딩과 엔딩은 모양이 같아서 자동으로 나누지 못해요.' : ''}${r.alt ? ` 같은 점을 다른 이름으로 볼 때의 위반 수는 임펄스 ${r.alt.imp}, 다이애고널 ${r.alt.dia}, 삼각수렴 ${r.alt.tri}예요.` : ''}</p>` : '';
  const dyT = r.day ? [r.st === 1 ? '확인 가격에 닿은 때의 방향이에요. 스탠스 보드와 같은 규칙으로 계산해요.' : `스탠스 보드와 같은 규칙이에요. 어제 일봉 종가(${nf(r.day.a)})가 30일 전 종가(${nf(r.day.b)})보다 ${r.day.dir === 1 ? '높아서 롱' : '낮아서 숏'}이에요.`] : [];
  const pr = r.st === 0 ? '확률은 지금 가격에서 확인 가격과 무효 가격까지의 거리만으로 계산했고, 손익비는 지금 들어가서 무효 가격에 손절하고 확인 가격에 익절할 때예요. 확률이 높으면 손익비가 그만큼 낮아서, 지금 가격에 들어가는 것은 언제나 본전에서 수수료를 뺀 만큼이에요.' : '';
  const html = `<div class="wc"><div class="wc-top"><b>${esc(r.badK || r.nP < 3 ? '점을 확인하세요' : r.nm)}</b><span>${esc(r.badK ? by[''][1] : r.stg)}${r.nxt ? ` · ${r.nP}번 점을 찍을 때예요` : ''}</span></div>${p(r.mea)}${warns(r).map(t => `<p class="wc-w">⚠ ${esc(t)}</p>`).join('')}
    ${sec('규칙', rule, r.R.length ? by['규칙'][1].split('\n')[0] : '')}
    ${sec('가격과 시간', line('시간 기한', ...dlT) + line('확인 가격', r.cfW + ' 꼬리로 닿아도 닿은 것으로 봐요.', pr) + line('무효 가격', r.ivW) + line('확인 뒤 익절', '확인 가격에 들어가 무효 가격에 손절한다고 볼 때 손절폭의 1배와 2배를 간 자리예요. 한 봉에서 둘 다 닿았으면 손절로 쳐요.') + line('30일 방향', ...dyT) + line('30일 방향 (확인 때)', ...dyT))}
    ${sec('내 매매 점검', myHtml(r, line))}${sec('포지션 크기', szT)}${sec(r.cor ? '조정 자리' : '목표', tgT)}${sec('점과 파동', ptT)}
    ${r.has ? sec('과거 성적', '<p>확인 가격에 들어가 무효 가격에 손절하고 1배에서 익절한 거래의 평균이에요. 30일 방향과 같으면 <b>+0.07R</b> (77,761건, 일곱 해 모두 플러스), 반대면 <b>−0.01R</b> (64,028건)이었어요. 규칙대로 완성된 임펄스 5파 뒤에 반대로 들어간 거래만 보면 같을 때 0.00R, 반대일 때 −0.07R (7,360건)이었어요.</p><p>' + TEST + '</p>') : ''}
    <div class="row-end">${it.pts.length < maxPts(it) && it.pts.length === r.nP ? `<button class="btn${r.nxt ? ' pri' : ''}" data-wc="next">${it.pts.length}번 점 찍기</button>` : ''}<button class="btn" data-wc="set">설정</button><button class="btn" data-wc="close">닫기</button></div></div>`;
  LC.modal('파동 검산', html, (mb, close) => { mb.onclick = e => { const m = e.target.closest('[data-mv]'), b = e.target.closest('[data-wc]'), Dw = v.drawings;
    if(m){ const [k, t, q] = m.dataset.mv.split('|').map(Number); if(!Dw.items.includes(it) || !it.pts[k]) return close(); Dw.snapshot(); it.pts[k] = { t, p: q }; Dw.save(); close(); LC.toast(`${k}번 점을 옮겼어요 · Ctrl+Z로 되돌려요`, 'ok'); return detail(it, v) }
    if(!b) return; close(); if(b.dataset.wc === 'next') nextPt(it, v); else if(b.dataset.wc === 'set') Dw.settings(it); else if(b.dataset.wc === 'log'){ Dw.settings(it); const t = document.getElementById('wcLogT'); if(t){ t.scrollIntoView({ block: 'center' }); t.focus() } } } }, 'mid') }

/* 작도 설정 창에 붙는 검산 설정 (js/drawings.js settings) */
const logT = (text, now) => { const J = readLog(text, now); return J.L.length + J.bad ? `읽은 기록 ${J.L.length}건${J.bad ? ` · 못 읽은 줄 ${J.bad}개: ${J.b1.slice(0, 40)}` : ''}` : '적으면 여기에 몇 건을 읽었는지 나와요' };
const optHtml = it => { const o = optOf(it), M = myOpt(), sel = (id, L, c) => `<select id="${id}">${L.map(([k, t]) => `<option value="${k}" ${String(k) === String(c) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`, chk = (id, on, t) => `<div class="srow"><label><input type="checkbox" id="${id}" ${on ? 'checked' : ''}> ${t}</label></div>`;
  return `<h6>검산</h6><div class="srow"><label>파동 종류</label><span class="sctl">${sel('wcKind', Object.entries(KINDS), o.kind)}</span></div>
    <div class="srow"><label>길이 재는 법</label><span class="sctl">${sel('wcLog', [[1, '퍼센트 (로그 눈금)'], [0, '가격 차이']], +!!o.log)}</span></div>
    <div class="srow"><label>꼬리 끝에 맞출 범위 (앞뒤 봉)</label><span class="sctl"><input class="inp num" type="number" id="wcSnap" min="0" max="20" step="1" value="${o.snap}"></span></div>
    <div class="srow"><label>점 이름</label><span class="sctl">${sel('wcSty', Object.entries(STYLES).map(([k, s]) => [k, s[0]]), o.sty)}</span></div>
    ${chk('wcDl', o.dl, '시간 기한 상자')}${chk('wcTg', o.tg, '목표 가격 선')}
    <p class="muted" style="margin:6px 0 0">자동은 점 4개면 ABC, 5개나 6개면 모양을 보고 삼각수렴 · 엔딩 다이애고널 · 임펄스 중에서 골라요. 1파나 A파 자리의 다이애고널이면 "리딩"을 직접 고르세요.</p>
    <h6>내 매매 점검 (모든 파동 검산기가 같이 써요)</h6>${chk('wcMy', M.on, '지난 매매 기록에서 약했던 자리인지 보기')}
    <div class="srow"><label>약한 자리에서 크기</label><span class="sctl">${sel('wcWk', WK, M.wk)}</span></div>
    <div class="srow wc-lg"><label for="wcLogT">새 매매 기록 (한 줄에 하나)</label><textarea class="inp" id="wcLogT" rows="4" maxlength="8000" spellcheck="false" placeholder="2026-12-26 숏 -1&#10;12-27 롱 +2.3&#10;12-28 ETH 숏 익절">${esc(M.log)}</textarea><small class="dim" id="wcLogS">${esc(logT(M.log, Date.now() / 1000))}</small></div>
    <p class="muted" style="margin:6px 0 0">날짜, 방향, 결과 순서로 적어요. 결과는 손절폭의 몇 배를 벌거나 잃었는지 숫자로 적는 것이 가장 좋고, 익절 · 손절 · 본절이라고만 적어도 돼요. 레버리지(5배, x10)나 퍼센트(3%)는 결과로 보지 않아요. 연도를 빼면 가장 가까운 지난 날짜로 봐요. 영상 기록이 2026-11-12까지라 그 뒤 매매부터 적으세요.</p>` };
const optRead = (it, q) => { const k = q('#wcKind'); if(!k) return; it.o = { ...(it.o || {}), kind: k.value, log: +q('#wcLog').value, snap: Math.max(0, Math.min(20, Math.round(+q('#wcSnap').value || 0))), sty: q('#wcSty').value, dl: +q('#wcDl').checked, tg: +q('#wcTg').checked };
  const D = { on: +q('#wcMy').checked, wk: +q('#wcWk').value, log: q('#wcLogT').value }; if(JSON.stringify(D) !== JSON.stringify(myOpt())){ draft = D; ver++; q('#wcLogS').textContent = logT(D.log, Date.now() / 1000) } };
/* 설정 창이 닫힐 때: 확인이면 내 매매 점검 설정을 저장하고, 취소면 버려요 */
const optEnd = ok => { const D = draft; draft = null; if(!D) return; if(ok){ store.set('wcMy', D); LC.srv && LC.srv.pushAlerts && LC.srv.pushAlerts() } redraw() };

/* ── 알림 ──────────────────────────────────────────────
   켤 때와 점 · 설정을 바꾼 뒤에는 그때 상태만 기억하고, 그 뒤에 바뀐 것만 한 번씩 알려요. 상태는 늘 점을 찍은 시간봉(o.tf)으로 봐요.
   그 차트를 보고 있으면 차트의 봉으로, 다른 종목을 보고 있으면 1분마다 봉을 받아서 봐요. 서버 알림을 켜 뒀으면 확인 · 무효 가격은 사이트를 닫아도 와요 (srvAlerts) */
const sigOf = it => { const o = optOf(it); return JSON.stringify([it.pts.map(q => [q.t, +q.p.toPrecision(10)]), o.kind, +!!o.log, o.snap]) };
function judge(it, r, sym, m, prec){ if(!r || r.badK || !r.has) return null; const nf = p => LC.fmtN(p, prec), a = it.as, L = r.cf > r.iv;
  const z = { g: sigOf(it), st: r.st, res: r.res, soon: +(r.hasD && r.st === 0 && r.now >= r.dlT - Math.min(DAY, Math.round((r.dlT - r.tL) / 4))), over: +(r.hasD && r.st === 0 && r.over), nxt: +r.nxt, nm: r.nm, lv: [r.cf, r.iv, r.tp1].map(p => +p.toPrecision(10)) };
  if(!a || a.g !== z.g) return { as: z, say: [] }; ['soon', 'over', 'nxt'].forEach(k => { z[k] = z[k] || a[k] || 0 }); if(JSON.stringify(a) === JSON.stringify(z)) return null;
  const c = LC.assets ? LC.assets.base(sym) : sym, say = [], put = (t, sub, up) => say.push({ tag:'파동 검산', title: `${c} ${t}`, sub: `${r.nm} · ${sub}`, sym, m, ...(up == null ? {} : { dir: up ? 'up' : 'down', dirText: up ? '▲ 위로' : '▼ 아래로', tone: up ? 'up' : 'down' }) });
  if(z.st !== a.st && z.st === 1) put(`확인 가격 ${nf(r.cf)}에 닿았어요`, `${hm(r.stT)}${r.hasD ? (r.late ? ' (기한 뒤)' : ' (기한 안)') : ''}${r.dir0 ? ` · 30일 방향과 ${r.dir0 === r.rd ? '같음' : '반대'}` : ''}${r.my && r.my.weak ? ` · 내 기록에서 약한 자리 (${cellT(r.my)})` : ''} · 손절 자리 ${nf(r.iv)}`, L);
  if(z.st !== a.st && z.st === -1) put(`무효 가격 ${nf(r.iv)} ${L ? '아래로 내려갔어요' : '위로 올라갔어요'}`, `${hm(r.stT)} · 점을 다시 확인하세요`, !L);
  if(z.res !== a.res && z.res === 1) put(`확인 뒤 1배 자리 ${nf(r.tp1)}에 닿았어요`, hm(r.resT), L);
  if(z.res !== a.res && z.res === -1) put(`확인된 뒤 무효 가격 ${nf(r.iv)} ${L ? '아래로 내려갔어요' : '위로 올라갔어요'}`, `${hm(r.resT)} · 확인 가격에 들어갔다면 손절 자리예요`, !L);
  if(z.nxt && !a.nxt) put(`${r.nP}번 점을 찍을 때예요`, '진행 중이던 파동이 끝난 것으로 보여요. 다음 점을 찍고 다시 검산하세요');
  if(z.over && !a.over){ z.soon = 1; put('시간 기한이 지났어요', `${hm(r.dlT)}까지 시작점의 ${pct(r.best)}만 회복했어요`) } else if(z.soon && !a.soon && !z.over) put(`시간 기한이 ${dur(r.dlT - r.now)} 남았어요`, `${hm(r.dlT)}까지 · 확인 가격 ${nf(r.cf)}`);
  return { as: z, say } }
/* 저장된 모든 종목의 파동 검산기 가운데 알림을 켠 것: [종목, 그림들, 저장 열쇠] */
const saved = () => { const out = []; for(let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if(!k || !k.startsWith('lc_dr_')) continue; const s = localStorage.getItem(k); if(!s || !s.includes('"ewchk"')) continue; try{ const L = JSON.parse(s); if(L.some(it => it.type === 'ewchk' && it.o && it.o.al)) out.push([k.slice(6), L, k.slice(3)]) }catch(e){} } return out };
/* 새 상태를 적고 알려요. 다른 탭이 먼저 적었으면(저장된 상태가 이미 새것) 알리지 않아요 */
function commit(sym, id, j){ const k = 'dr_' + sym, L = store.get(k, []), it = Array.isArray(L) && L.find(x => x.id === id); if(!it) return; const old = JSON.stringify(it.as) !== JSON.stringify(j.as); it.as = j.as; if(old) store.set(k, L);
  ((LC.app && LC.app.views) || []).forEach(v => { if(v.sym !== sym || !v.drawings) return; const q = v.drawings.items.find(x => x.id === id); if(q) q.as = j.as }); if(old){ j.say.forEach(o => LC.bigAlert(o)); LC.srv && LC.srv.pushAlerts && LC.srv.pushAlerts() } }
const shownOn = (it, sym) => ((LC.app && LC.app.views) || []).find(v => v.sym === sym && v.market === it.o.m && v.tf === it.o.tf && !v.replay && v.loadedSym);
/* 보고 있는 차트: 1초마다 (chartview tick) */
const live = v => { if(v.replay || !v.loadedSym || !v.drawings || v.drawings.drag || v.drawings.draft) return; v.drawings.items.forEach(it => { if(it.type !== 'ewchk' || !it.o || !it.o.al || it.o.tf !== v.tf || it.o.m !== v.market) return; const j = judge(it, of(it, v), v.sym, v.market, v.prec); if(j) commit(v.sym, it.id, j) }) };
/* 다른 종목: 1분마다 점을 찍은 시간봉으로 */
let busy = false;
async function sweep(){ if(busy) return; busy = true; try{ for(const [sym, L] of saved()) for(const it of L){ if(it.type !== 'ewchk' || !it.o || !it.o.al || !it.pts || it.pts.length < 3 || shownOn(it, sym) || !/^(futures|spot)$/.test(it.o.m || '')) continue; const sec = LC.TFMS[it.o.tf] / 1000; if(!(sec >= 60)) continue;
  const want = Math.max(100, Math.min(1000, Math.ceil((Date.now() / 1000 - it.pts[0].t) / sec) + 20)), c = await LC.bars(it.o.m, sym, it.o.tf, want).catch(() => null); if(!c || c.length < 3) continue;
  await Promise.all([dayReady(it.o.m, sym), dayReady('futures', 'BTCUSDT')]);
  const prec = LC.autoPrec(c[c.length - 1].close), j = judge(it, run(c, it, { sec, now: Date.now() / 1000, day: dayBars(it.o.m, sym) }), sym, it.o.m, prec); if(j) commit(sym, it.id, j) } } finally { busy = false } }
/* 알림 켜고 끄기: 켜면 지금 상태를 기억해 두고, 서버 알림을 쓰면 확인 · 무효 가격을 서버에도 올려요 */
const setAl = (it, v, on) => { const D = v.drawings; it.o = { ...(it.o || {}), al: on ? 1 : 0, ...(on ? { tf: v.tf, m: v.market } : {}) }; delete it.as; if(on){ const j = judge(it, of(it, v), v.sym, v.market, v.prec); if(j) it.as = j.as } D.save(); const S = LC.srv; S && S.pushAlerts && S.pushAlerts();
  const srv = S && S.on && (store.get('srvTg', false) || store.get('srvWp', false)); LC.toast(on ? `알림을 켰어요. 확인 · 무효 가격, 1배 자리, 시간 기한을 한 번씩 알려요${srv ? ' (확인 · 무효 가격은 사이트를 닫아도 와요)' : ' (사이트를 열어 둔 동안)'}` : '알림을 껐어요', 'ok', 5000) };
/* 서버에 올릴 가격 알림: 확인 전에는 확인 · 무효 가격, 확인된 뒤에는 1배 자리와 손절 자리 */
const srvAlerts = () => saved().flatMap(([sym, L]) => L.filter(it => it.type === 'ewchk' && it.o && it.o.al && it.as && it.as.lv && it.o.m !== 'spot').flatMap(it => { const { st, res, lv: [cf, iv, tp1], nm } = it.as, up = cf > iv, m = it.o.m || 'futures', one = (k, lv, u, w) => ({ id: `w${it.id}${k}${lv}`, sym, m, kind:'price', lv, dir: u ? 'up' : 'dn', name: LC.assets ? LC.assets.base(sym) : sym, alt: LC.srv && LC.srv.altOf ? LC.srv.altOf(sym, m) : '', note: `파동 검산 · ${nm}: ${w}`.slice(0, 80) });
  return st === 0 ? [one('c', cf, up, '확인 가격' + weakIf(up)), one('i', iv, !up, '무효 가격, 점을 다시 확인')] : st === 1 && !res ? [...(tp1 > 0 ? [one('t', tp1, up, '확인 뒤 1배 자리')] : []), one('s', iv, !up, '확인된 뒤 무효, 손절 자리')] : [] }));

/* 지표 창에서도 찾을 수 있게 (js/indpick.js). 켜는 지표가 아니라 점을 찍는 도구라, 누르면 바로 찍기를 시작해요 */
const PICK = { k:'ewchk', label:'파동 검산기', cat:'내 지표', tags:'엘리엇 엘리어트 파동 임펄스 다이애고널 삼각수렴 abc 검산 확인 무효 카운트', desc:'직접 센 파동의 점을 차트에 차례로 찍으면 규칙을 하나씩 검사하고, 확인 가격과 무효 가격, 시간 기한, 목표를 계산해 줘요. 내 지난 매매에서 약했던 자리인지도 알려 줘요. 파동을 대신 세어 주는 지표는 아니에요.',
  how:'고점과 저점을 0번부터 차례로 누르세요. 근처만 눌러도 꼬리 끝에 맞춰져요. 점 3개부터 검산하고, 아직 안 나온 점은 나중에 이어서 찍을 수 있어요. 점은 끌어서 옮겨요. 큰 파동과 작은 파동을 따로 그려도 돼요.' };
LC.waveChk = { calc, of, ptsOf, rows, cards, detail, paint, hint, maxPts, optOf, cleanOpt, optHtml, optRead, optEnd, mine, readLog, tally, judge, live, sweep, srvAlerts, setAl, PICK, KINDS, OPT, _reset: () => DB.clear() };
if(document.addEventListener) document.addEventListener('DOMContentLoaded', () => setInterval(() => sweep().catch(() => {}), 6e4));
})();
