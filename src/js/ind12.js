/* 내 지표: 추세 스탠스 보드 v1.2 (STB). 업로드된 파인 스크립트를 규칙 그대로 옮긴 것.
   스탠스: 어제 일봉 종가가 30일 전 종가보다 높으면 롱, 낮으면 숏. 매일 09:00(KST, UTC 0시)에 한 번만 바뀌어요. 마감된 일봉만 써서 지난 표시가 안 바뀌어요.
   단계: 스탠스가 바뀐 뒤 지난 날수. 초기 0~4일 · 주력 5~14일 · 성숙 15~44일 · 노화 45일 이후.
   크기: 목표 변동성(연 20%) ÷ 최근 30일 변동성(최대 3배) × 단계 배수 ÷ 코인 수 = 계좌 대비 명목 금액 %.
   내일: 오늘 일봉이 지금 가격으로 마감한다고 쳤을 때의 내일 스탠스 (기준가 = 30일 전 종가).
   확인 대기(v1.1): 스탠스가 바뀐 첫날은 새 방향으로 들어가지 않고 쉬어요(기본 1일, 크기 0). 반대 방향 포지션은 전환 즉시 정리.
   조정(v1.2): 크기는 들어가는 날과 단계가 바뀌는 날(전환 후 5·15·45일째)에만 새로 정하고, 그 사이에는 그대로 둬요. "오늘" 칸 = 정리 · 진입 · 조정.
   보드 코인은 바이낸스 무기한 일봉을 따로 받아요. 지금 차트에는 스탠스 배경색 · 기준선 · 전환/확인 표시를 그려요. 참고용이며 매매 권유가 아니에요. */
(() => {
const { DEFS } = LC.IND;
const GY = '#787b86', YL = '#f2c94c', OR = '#f9a825', LG = '#26a69a', SG = '#ef5350', BL = '#5b9cf6';
const SH = { kind:'shapes', key:'_sh', color:'#26a69a', color2:'#ef5350', name:'롱 색 / 숏 색' };
const DEF_COINS = ['BTC', 'ETH', 'SOL', 'XRP', 'BNB', 'DOGE', 'ADA', 'LINK', 'AVAX', 'SUI', 'LTC', 'DOT', 'TRX', 'BCH', 'NEAR', 'AAVE'];
const COINS = ['BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'DOGE', 'ADA', 'LINK', 'TRX', 'AVAX', 'DOT', 'LTC', 'BCH', 'NEAR', 'SUI', 'TON', 'UNI', 'AAVE', 'XLM', 'HBAR', 'ATOM', 'ETC', 'FIL', 'APT', 'ARB', 'OP', 'INJ', 'TAO', 'ENA', 'ZEC', 'WLD', 'SEI', 'RENDER', 'ICP', 'HYPE', 'ONDO'];
const SEC = { '1m':60, '3m':180, '5m':300, '15m':900, '30m':1800, '1h':3600, '2h':7200, '4h':14400, '6h':21600, '8h':28800, '12h':43200, '1d':86400 };
const fin = x => x != null && isFinite(x);
const nf = (x, d) => { if(!fin(x)) return '-'; const s = String(+(+x).toFixed(d)); return s === '-0' ? '0' : s };
const pct = x => fin(x) ? (x >= 0 ? '+' : '') + nf(x, 1) + '%' : '-';
const PH_NM = ['초기', '주력', '성숙', '노화'], PH_ST = ['A 타점 +0.17R · 기본 포지션 연 6%', 'A 타점 +0.56R · 기본 포지션 연 26%', 'A 타점 +0.16R · 기본 포지션 연 19%', 'A 타점 +0.06R · 기본 포지션 연 0%'];
const phOf = age => age < 5 ? 0 : age < 15 ? 1 : age < 45 ? 2 : 3;

/* 일봉 보관: 시장·종목마다 500일. 10분마다 새로 받고, 09:00(UTC 0시)이 지나면 마감된 봉을 받으려고 15초 뒤에 바로 다시 받아요 */
const BK = {};
const dayK = (mk, sym, v) => { const id = mk + ':' + sym, d = BK[id], now = Date.now(), d0 = Math.floor(now / 864e5) * 864e5;
  if(!d || (!d.busy && (now - d.t > 6e5 || (d.t < d0 + 15e3 && now >= d0 + 15e3)))){
    BK[id] = { t: now, rows: d ? d.rows : null, at: d ? d.at : 0, busy: true };
    LC.getJSON(`${(mk === 'spot' ? LC.EP.spot : LC.EP.futures).rest}/klines?symbol=${sym}&interval=1d&limit=500`)
      .then(r => { BK[id] = { t: Date.now(), at: Date.now(), rows: r.map(x => ({ time: Math.floor(x[0] / 1000), close: +x[4] })) }; if(v && !v.dead && v.updateInds) v.updateInds(true) })
      .catch(() => { BK[id] = { t: Date.now(), at: d ? d.at : 0, rows: d ? d.rows : [], err: true } }) }
  return BK[id] };

/* 일봉 종가 C(마감된 날 0..L)로 날마다 스탠스·나이를 셈해요. j번째 날(그날 09:00부터)의 스탠스 = C[j-1] ÷ C[j-1-n] - 1의 부호. j = L+1이 오늘 */
const series = (C, n) => { const N = C.length + 1, s = new Array(N).fill(0), age = new Array(N).fill(null);
  for(let j = n + 1; j < N; j++){ const m = C[j - 1] / C[j - 1 - n] - 1; s[j] = m > 0 ? 1 : m < 0 ? -1 : 0 }
  for(let j = 1; j < N; j++){ if(s[j] !== s[j - 1]) age[j] = 0; else if(age[j - 1] != null) age[j] = age[j - 1] + 1 }
  return { s, age } };
/* j번째 날에 쓰는 변동성: 전날까지 30일 일간 수익률 표준편차(모집단) × √365 */
const volAt = (C, j) => { const e = j - 1; if(e - 30 < 0) return null; let a = 0, q = 0; for(let k = e - 29; k <= e; k++){ const r = C[k] / C[k - 1] - 1; a += r; q += r * r } const m = a / 30; return Math.sqrt(Math.max(0, q / 30 - m * m)) * Math.sqrt(365) };
/* 크기를 새로 정하는 날(들어가는 날, 전환 후 5·15·45일째) 가운데 마지막 날의 변동성. 못 재면 오늘 변동성 */
const evAge = (ag, wait) => ag >= 45 ? 45 : ag >= 15 ? 15 : ag >= 5 ? 5 : wait;
const evVol = (C, j, ag, wait) => { const today = volAt(C, j); if(ag == null || ag >= 999 || ag < wait) return today; const x = volAt(C, j - (ag - evAge(ag, wait))); return x == null ? today : x };
/* 오늘 할 일: 정리(전환 날, 대기가 있을 때) · 대기 · 진입 · 조정 · 그대로 / 맞추기(매일 맞출 때) */
const actOf = (ag, wait, adj) => wait > 0 && ag === 0 ? '정리' : ag < wait ? '대기' : ag === wait ? '진입' : adj ? (ag === 5 || ag === 15 || ag === 45 ? '조정' : '그대로') : '맞추기';
const nextAdj = ag => ag < 5 ? 5 : ag < 15 ? 15 : ag < 45 ? 45 : 0;
/* 마감된 일봉만 (그날이 끝난 뒤에 받은 자료여야 확정) */
const closedOf = (d, now) => { const R = d.rows; let L = R.length - 1; while(L >= 0 && (R[L].time + 86400 > now || R[L].time + 86400 > d.at / 1000)) L--; return L };

function board(c, p, st, v){
  const n = c.length, now = Date.now() / 1000, out = { x: [], _sh: { panel: [], boxes: [], lines: [], texts: [] } }, S = out._sh;
  const mom = Math.max(5, Math.round(+p.mom || 30)), tvol = Math.max(1, +p.tvol || 20), wait = Math.max(0, Math.min(3, Math.round(+p.wait || 0))), phW = !!+p.phW, adj = +p.adjOnly !== 0, acct = Math.max(0, +p.acct || 0), nUse = Math.max(1, Math.min(16, Math.round(+p.nUse || 12)));
  const wOf = ph => phW ? [0.5, 1.5, 1, 0.5][ph] : 1, sizeOf = (s, ph, vol) => !s || !fin(vol) || vol <= 0 ? 0 : s * Math.min(tvol / 100 / vol, 3) * wOf(ph) / nUse * 100;
  const usd = x => nf(acct * Math.abs(x) / 100, acct * Math.abs(x) >= 10000 ? 0 : 1) + ' USDT', amt = x => acct > 0 ? usd(x) : nf(Math.abs(x), 1) + '%';
  const tick = LC.app && LC.app.tickers && LC.app.tickers.futures || {};
  /* ── 보드 ── */
  const names = Array.from({ length: nUse }, (_, i) => String(p['c' + (i + 1)] || '').toUpperCase().replace(/USDT$/, '') || DEF_COINS[i]);
  const rows = names.map(b => { const d = dayK('fut', b + 'USDT', v); if(!d || !d.rows) return { b, wait: true }; const R = d.rows; if(!R.length) return { b, none: true };
    const L = closedOf(d, now); if(L < mom + 2) return { b, none: true };
    const C = R.slice(0, L + 1).map(x => x.close), T = L + 1, { s, age } = series(C, mom), sT = s[T], ag = age[T] == null ? 999 : age[T], ph = phOf(ag);
    const vol0 = volAt(C, T), vol = adj ? evVol(C, T, ag, wait) : vol0, ref = C[T - mom], live = tick[b + 'USDT'] && tick[b + 'USDT'].c, px = fin(live) ? live : R[R.length - 1].close;
    const tm = !fin(ref) || !fin(px) ? 0 : px > ref ? 1 : px < ref ? -1 : 0, wt = sT !== 0 && wait > 0 && ag < wait, szF = sizeOf(sT, ph, vol), sz = wt ? 0 : szF;
    return { b, day: R[L].time, s: sT, ag, ph, vol, vol0, act: sT ? actOf(ag, wait, adj) : '-', ref, px, tm, chg: sT !== 0 && tm !== 0 && tm !== sT, gap: ref ? (px / ref - 1) * 100 : null, wt, sz, szF, mm: (C[L] / C[L - mom] - 1) * 100,
      flip: sT !== 0 && s[T - 1] !== 0 && sT !== s[T - 1], conf: sT !== 0 && ag === wait, adj: adj && sT !== 0 && ag !== wait && (ag === 5 || ag === 15 || ag === 45) } });
  const ready = rows.filter(r => r.day != null), day = ready.length ? Math.max(...ready.map(r => r.day)) : null;
  const dl = day != null ? new Date((day + 86400) * 1000).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric' }) : '';
  const P = S.panel; P.push([`스탠스 보드${dl ? ' · ' + dl + ' 09:00 기준' : ''}`, '오늘 할 일 · 방향 · 단계 · 크기 · 내일 (★ 주력 · ⚠ 내일 바뀜)', GY]);
  let net = 0, gross = 0, nL = 0, nS = 0, nMain = 0, nWarn = 0, nWait = 0, nAct = 0, x1 = 0, x2 = 0;
  rows.forEach(r => { if(r.day == null){ P.push([r.b, r.wait ? '받는 중…' : `자료 없음 (상장 ${mom + 1}일 미만이거나 바이낸스 무기한에 없는 코인)`, GY]); return }
    if(!r.s){ P.push([r.b, '-', GY]); return }
    net += r.sz; gross += Math.abs(r.sz); nL += r.s === 1; nS += r.s === -1; nMain += r.ph === 1; nWarn += r.chg; nWait += r.wt; const todo = r.act === '정리' || r.act === '진입' || r.act === '조정', q = r.sz / 100 * (r.vol0 || 0); nAct += todo; x1 += q; x2 += q * q;
    const dir = r.s === 1 ? '롱' : '숏', agT = r.ag >= 999 ? '?' : r.ag, stage = r.wt ? `${agT}일 대기` : `${agT}일 ${PH_NM[r.ph]}${r.ph === 1 ? '★' : ''}`;
    const tmT = r.tm ? `${r.chg ? '⚠ ' : ''}내일 ${r.tm === 1 ? '롱' : '숏'} ${pct(r.gap)}` : '내일 -', szT = r.act === '정리' ? `${r.s === 1 ? '숏' : '롱'} 들고 있으면 정리` : r.wt ? `${wait - r.ag}일 뒤 ${amt(r.szF)}` : amt(r.sz);
    P.push([r.b, `${todo ? '【' + r.act + '】' : r.act} · ${dir} · ${stage} · ${szT} · ${tmT}`, r.act === '정리' ? OR : r.act === '조정' ? BL : r.wt ? GY : r.chg ? OR : r.ph === 1 ? YL : r.s === 1 ? LG : SG]) });
  const dayV = Math.sqrt((0.6 * x1 * x1 + 0.4 * x2) / 365) * 100, nx = ready.filter(r => r.s && !r.wt && nextAdj(r.ag)).map(r => ({ b: r.b, d: nextAdj(r.ag) - r.ag })).sort((a, b) => a.d - b.d);
  if(ready.length) P.push(['오늘', nAct ? `할 일 ${nAct}개 (【 】로 표시한 코인만 손대고 나머지는 그대로)` : '할 일 없음', nAct ? YL : GY]);
  if(ready.length) P.push(['합계', `롱 ${nL} · 숏 ${nS} · 주력★ ${nMain}${nWait ? ' · 대기 ' + nWait : ''} · ⚠ ${nWarn} · 순 ${pct(net)} · 총 ${nf(gross, 0)}%`, net >= 0 ? LG : SG]);
  if(ready.length) P.push(['하루 흔들림', `보통 계좌의 ±${nf(dayV, 2)}%${acct > 0 ? ` (±${usd(dayV)})` : ''} 안쪽 (과거 10일 중 7일)`, GY]);
  if(adj && nx.length) P.push(['다음 조정', nx.filter(x => x.d === nx[0].d).map(x => x.b).join(' · ') + ` ${nx[0].d}일 뒤`, GY]);
  P.push(['크기', `계좌 대비 명목 % = 목표 변동성 ${nf(tvol, 0)}% ÷ 30일 변동성(최대 3배)${phW ? ' × 단계 배수' : ''} ÷ 코인 ${nUse}개${adj ? ', 들어가는 날과 5·15·45일째에만 새로 정해요' : ''}`, GY]);
  P.push(['참고', '과거 검증 수치 · 투자 조언 아님 (자세한 건 지표 설명)', GY]);
  if(v && SEC[v.tf] == null) P.push(['⚠', '일봉보다 큰 차트에서는 값이 맞지 않아요. 일봉 이하 차트에 켜세요.', OR]);
  /* ── 지금 차트: 배경 · 기준선 · 전환/확인 표시 (선물·현물 차트에서만) ── */
  if(v && n && SEC[v.tf] != null && (v.market === 'futures' || v.market === 'spot') && (+p.showBg || +p.showRef || +p.showFlip)){
    const d = dayK(v.market === 'spot' ? 'spot' : 'fut', v.sym, v);
    if(d && d.rows && d.rows.length){ const R = d.rows, L = closedOf(d, now);
      if(L >= mom + 2){ const C = R.slice(0, L + 1).map(x => x.close), { s, age } = series(C, mom), idx = new Map(R.map((x, i) => [x.time, i]));
        const first = Math.floor(c[0].time / 86400) * 86400, last = Math.floor(c[n - 1].time / 86400) * 86400, t2Of = t => t + 86400 > c[n - 1].time ? null : t + 86400;
        for(let t = first; t <= last; t += 86400){ const j = idx.get(t); if(j == null || j > L + 1) continue; const sj = s[j], ag = age[j] == null ? 999 : age[j];
          if(sj && +p.showBg){ const wt = wait > 0 && ag < wait, ph = phOf(ag); S.boxes.push({ t1: Math.max(t, c[0].time), t2: t2Of(t), full: true, col: sj === 1 ? 'u' : 'd', a: wt ? .03 : ph === 1 ? .15 : ph === 2 ? .10 : .06 }) }
          const ref = C[j - mom], cl = j <= L ? C[j] : c[n - 1].close;
          if(+p.showRef && fin(ref)) S.lines.push({ t1: Math.max(t, c[0].time), t2: t2Of(t), p: ref, col: fin(cl) && cl < ref ? 'd' : 'u', a: .65, w: 1 });
          if(+p.showFlip && sj){ const k = c.findIndex(x => x.time >= t); if(k < 0) continue; const b0 = c[k];
            if(s[j - 1] && sj !== s[j - 1]) S.texts.push({ time: b0.time, price: sj === 1 ? b0.low : b0.high, up: sj !== 1, tip: `스탠스 전환: 어제 일봉 종가가 ${mom}일 전보다 ${sj === 1 ? '높아' : '낮아'}졌어요.\n${sj === 1 ? '숏' : '롱'} 포지션은 지금 정리하고, ${wait ? wait + '일 뒤에도 그대로면 ' : ''}${sj === 1 ? '롱' : '숏'} ${amt(sizeOf(sj, 0, volAt(C, j)))} 안팎으로 들어가요 (코인 ${nUse}개 기준).`, text: sj === 1 ? '롱 스탠스' : '숏 스탠스', col: 'w', bgc: sj === 1 ? 'u' : 'd', bga: .75 });
            else if(wait > 0 && ag === wait) S.texts.push({ time: b0.time, price: sj === 1 ? b0.low : b0.high, up: sj !== 1, tip: `확인 대기 끝: 전환 후 ${wait}일이 지나도 ${sj === 1 ? '롱' : '숏'} 스탠스가 그대로예요.\n${sj === 1 ? '롱' : '숏'} ${amt(sizeOf(sj, phOf(ag), volAt(C, j)))}로 들어가요 (코인 ${nUse}개 기준).${adj ? '\n그 뒤에는 5·15·45일째에만 크기를 맞추고, 그 사이에는 그대로 둬요.' : ''}`, text: '확인', col: 'w', bgc: sj === 1 ? 'u' : 'd', bga: .45 }) } } } } }
  /* ── 알림: 보드 코인 중 오늘 할 일(정리 · 진입 · 조정)이 있으면, 일봉이 마감되는 순간(차트에서 09:00에 끝나는 봉) 한 번 ── */
  let ev = null;
  if(+p.useAl && n > 2 && day != null && ready.length === rows.length && ready.every(r => r.day === day)){
    const sec = SEC[v && v.tf] || (c[n - 1].time - c[n - 2].time) || 60, end = day + 86400, j = n - 2;
    const crossed = c[j].time + sec >= end && c[j - 1].time + sec < end, F = ready.filter(r => r.flip), K = ready.filter(r => r.conf), A = ready.filter(r => r.adj);
    if(crossed && (wait && F.length || K.length || A.length)){ const nm = L => L.map(r => `${r.b} ${r.s === 1 ? '롱' : '숏'} ${amt(r.szF)}`).join(', ');
      ev = { t: c[j].time, up: net >= 0, msg: '스탠스 보드 오늘 할 일\n' + [wait && F.length ? '정리: ' + F.map(r => r.b + (r.s === 1 ? ' 숏' : ' 롱')).join(', ') : '', K.length ? '진입: ' + nm(K) : '', A.length ? '조정: ' + nm(A) : ''].filter(Boolean).join('\n') + '\n09:00 일봉 마감 기준' } } }
  out._ev = ev; out._st = { day, rows: rows.map(r => ({ b: r.b, s: r.s, ag: r.ag, ph: r.ph, tm: r.tm, wt: r.wt, sz: r.sz, szF: r.szF, act: r.act, vol: r.vol, ref: r.ref })) };
  return out;
}

LC.IND.STB_ = { series, volAt, evVol, actOf, phOf, PH_NM, BK };   /* 파동 스윙의 기본 포지션도 같은 셈을 써요 */
const P = Object.assign({ mom:30, tvol:20, wait:1, phW:1, adjOnly:1, nUse:12, acct:0 }, Object.fromEntries(DEF_COINS.map((b, i) => ['c' + (i + 1), b])), { showBg:1, showRef:1, showFlip:1, useAl:1 });
const LB = Object.assign({ mom:'추세 기간 (일)', tvol:'코인당 목표 변동성 (연 %)', wait:'전환 후 확인 대기 (일, 0~3)', phW:'단계별 크기 조절 (초기 0.5 · 주력 1.5 · 성숙 1 · 노화 0.5배)', adjOnly:'크기는 바뀐 날에만 조정 (권장)', nUse:'쓸 코인 수 (위에서부터, 1~16)', acct:'계좌 금액 (USDT, 0이면 %로 표시)' },
  Object.fromEntries(DEF_COINS.map((_, i) => ['c' + (i + 1), '코인 ' + (i + 1)])),
  { showBg:'스탠스 배경색 (단계별 진하기)', showRef:'기준선 (30일 전 일봉 종가)', showFlip:'전환 · 확인 표시', useAl:'오늘 할 일 알림: 정리 · 진입 · 조정 (⋯ 메뉴에서 알림을 켜 두세요)' });
DEFS.STB = { label:'추세 스탠스 보드 v1.2', overlay:true, params: P, labels: LB, colors:['rgba(0,0,0,0)'], series:[{ key:'x', type:'line', name:'' }], fill: SH, title:() => '스탠스 보드', calc: board,
  alert: r => r && r._ev ? { t: r._ev.t, up: r._ev.up, msg: r._ev.msg } : null, minAll: 0,
  selects: Object.fromEntries(DEF_COINS.map((_, i) => ['c' + (i + 1), COINS])),
  ui:{ bool:['phW', 'adjOnly', 'showBg', 'showRef', 'showFlip', 'useAl'], groups:[
    ['① 스탠스 규칙', ['mom', 'tvol', 'wait', 'phW', 'adjOnly'], '추세 기간은 14~30일이 비슷하게 좋았고 45일 이상은 약했어요. 바꿔 가며 가장 좋은 값을 찾는 건 과최적화라 30일 그대로 두라고 적혀 있어요. 확인 대기 (12개 코인, 연 수익 · 샤프): 0일 20.4% · 1.28 / 1일 21.7% · 1.36 / 2일 22.1% · 1.39 / 3일 21.5% · 1.36. 크기를 매일 맞추면 연 16.8% · 샤프 1.18, 바뀐 날에만 맞추면 연 21.7% · 샤프 1.36이고 주문은 주 76번에서 13번으로 줄어요. 목표 변동성을 2배로 하면 수익과 낙폭도 대략 2배예요 (40% = 연 44%, 낙폭 29%).'],
    ['② 보드 (바이낸스 무기한)', ['nUse', 'acct', ...DEF_COINS.map((_, i) => 'c' + (i + 1))], '계좌 금액은 크기를 USDT로 보여 줄 때만 쓰고, 이 브라우저에만 저장돼요. 위에서부터 쓸 코인 수만큼 보드에 나오고, 코인당 크기도 이 수로 나눠요.'],
    ['③ 지금 차트', ['showBg', 'showRef', 'showFlip'], '초록 = 롱, 빨강 = 숏. 주력 단계가 가장 진해요. 기준선 위에서 오늘 일봉이 마감하면 내일 롱, 아래면 숏이에요. 파동 스윙과 같은 차트에 켜면 배경이 겹치니 한쪽만 켜세요.'],
    ['④ 알림', ['useAl'], '매일 09:00 직후, 정리할 코인 · 새로 들어갈 코인 · 크기를 맞출 코인을 방향과 크기까지 한 번에 알려요. 할 일이 없는 날은 울리지 않아요']] } };
DEFS.STB.cat = '내 지표'; DEFS.STB.desc = '30일 추세 방향(스탠스)을 코인 여러 개에 한 번에: 오늘 할 일(정리 · 진입 · 조정) · 방향 · 바뀐 뒤 날수(초기·주력·성숙·노화) · 변동성으로 맞춘 크기 · 내일 바뀔지. 전환 뒤 1일 확인 대기, 지금 차트엔 스탠스 배경과 기준선';
LC.IND.META.STB = [DEFS.STB.cat, DEFS.STB.desc];
Object.assign(LC.IND.GUIDE, {
  STB:{ tf:'일봉 이하 어느 차트에 켜도 보드 값은 같아요 (보드 코인의 바이낸스 무기한 일봉을 따로 받아 계산). 매일 09:00(KST) 일봉 마감으로 한 번 바뀌고, 그 사이엔 "내일" 칸만 움직여요.',
    col:[['#26a69a', '초록 = 롱 스탠스 (배경은 주력 단계가 가장 진함)'], ['#ef5350', '빨강 = 숏 스탠스'], [YL, '노랑 = 주력 단계(5~14일, ★)'], [OR, '주황 = ⚠ 지금 가격으로 마감하면 내일 바뀜'], [GY, '회색 = 전환 직후 확인 대기(크기 0)'], [OR, '【정리】 = 오늘 반대 포지션을 닫는 코인'], [BL, '파랑 【조정】 = 오늘 크기를 새로 맞추는 코인']],
    sig:'스탠스 = 어제 일봉 종가가 30일 전 종가보다 높으면 롱, 낮으면 숏. 크기 = 목표 변동성 20% ÷ 최근 30일 변동성(최대 3배) × 단계 배수 ÷ 코인 수 (계좌 대비 명목 금액 %). 쓰는 법: 처음 시작하는 날에는 크기대로 한 번 맞추고(대기인 코인은 빼고), 그 뒤로는 하루 한 번 【 】로 표시한 코인만 손대요. 크기는 들어가는 날과 전환 후 5·15·45일째에만 새로 정하고 그 사이에는 계약 수를 그대로 둬요. 4시간이나 12시간 늦게 맞춰도 과거 성적은 거의 같았대요. 원본 검증(기본값, 수수료 · 슬리피지 · 펀딩비 차감): 기본 12개 코인 2020-02 ~ 2026-12 연 21.7%, 최대 낙폭 14.9%, 샤프 1.36 (2022년은 -0.5%, 2025년은 +5.2%). 46개 코인 연 17.3%, 낙폭 11.2%, 샤프 1.37. 늦게 상장한 중소형 24개는 연 5.1%, 샤프 0.57로 약했어요. 2015 ~ 2019년 18개 코인 연 24.8%, 낙폭 11.0%, 샤프 1.93. 매일 맞추기보다 바뀐 날만 맞추는 쪽이 다섯 표본 모두에서 나았지만 2025~26년만 보면 차이가 작았어요. 가격 손절 · 익절 · 눌림 진입은 성적을 올리지 못했다고 적혀 있어요. 과거 수치이며 투자 조언이 아니에요.',
    by:'업로드한 파인 스크립트 "스탠스 보드 v1.2"를 옮긴 것. 표 위치 · 글자 크기 설정은 이 사이트의 지표 표 자리를 그대로 써서 뺐고, "전환 예고 알림"(가격이 기준가를 넘나들 때, 원본 기본 꺼짐)은 보드의 ⚠ 표시로 대신해요' } });
if(LC.indPick){ LC.indPick.PRESETS.push({ name:'내 지표 · 스탠스 보드', desc:'일봉 이하 아무 차트에나 켜세요. 12코인 30일 추세 방향 · 단계 · 크기 · 오늘 할 일 표.', builtin:true, inds:[{ key:'STB' }] });
  const TG = LC.indPick.TAGS; ['내 지표', '추세', '스탠스', '포트폴리오', '비중'].forEach(k => { TG[k] = [...(TG[k] || []), 'STB'] }) }
})();
