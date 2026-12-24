/* 주식·원자재 장 상태: 실제 거래소 시간 기준 (미국 · 한국은 휴장일도, 미국은 일찍 끝나는 날도 봐요) */
(() => {
const ZONES = {
  us:{ tz:'America/New_York', name:'미국', open:[[570,960]], pre:[240,570], post:[960,1200] },
  kr:{ tz:'Asia/Seoul', name:'한국', open:[[540,930]] },
  hk:{ tz:'Asia/Hong_Kong', name:'홍콩', open:[[570,720],[780,960]] },
  cn:{ tz:'Asia/Shanghai', name:'중국', open:[[570,690],[780,900]] },
  jp:{ tz:'Asia/Tokyo', name:'일본', open:[[540,690],[750,930]] },
  in:{ tz:'Asia/Kolkata', name:'인도', open:[[555,930]] },
  br:{ tz:'America/Sao_Paulo', name:'브라질', open:[[600,1015]] }
};
/* 휴장일 (2026~2027년, 각 거래소 날짜) */
const HOL = { us:'2026-01-01 2026-01-19 2026-02-16 2026-04-03 2026-05-25 2026-06-19 2026-07-03 2026-09-07 2026-11-26 2026-12-25 2027-01-01 2027-01-18 2027-02-15 2027-03-26 2027-05-31 2027-06-18 2027-07-05 2027-09-06 2027-11-25 2027-12-24',
  kr:'2026-01-01 2026-02-16 2026-02-17 2026-02-18 2026-03-02 2026-05-01 2026-05-05 2026-05-25 2026-06-03 2026-08-17 2026-09-24 2026-09-25 2026-10-05 2026-10-09 2026-12-25 2026-12-31 2027-01-01 2027-02-08 2027-02-09 2027-03-01 2027-05-05 2027-05-13 2027-08-16 2027-09-14 2027-09-15 2027-09-16 2027-10-04 2027-10-11 2027-12-27 2027-12-31' };
/* 미국이 일찍 끝나는 날 (뉴욕증권거래소 발표: 정규장 13:00, 시간외 17:00까지) */
const HALF = '2026-11-27 2026-12-24 2027-11-26';
const USN = m => ({ 2:'대통령의 날', 3:'성금요일', 4:'성금요일', 5:'메모리얼 데이', 6:'준틴스', 7:'독립기념일', 9:'노동절', 11:'추수감사절', 12:'크리스마스' })[m];
const ymd = (tz, ms) => new Intl.DateTimeFormat('en-CA', { timeZone:tz, year:'numeric', month:'2-digit', day:'2-digit' }).format(new Date(ms));
const JP = new Set(['SOFTBANK','KIOXIA','IBIDEN','JP225','SONY']), CN = new Set(['CATL','CXMT','UNITREE','CAMBRICON','INNOLIGHT','AMEC','YMTC','ZHONGJI']), IN = new Set(['NIFTY','RELIANCE','JIO']);
const now = (tz, ms) => { const p = new Intl.DateTimeFormat('en-US', { timeZone:tz, weekday:'short', hour:'2-digit', minute:'2-digit', hour12:false }).formatToParts(new Date(ms));
  const g = t => (p.find(x => x.type === t) || {}).value; return { wd:g('weekday'), m:(+g('hour') % 24)*60 + +g('minute') } };
const zoneOf = (sym, market) => { const A = LC.assets, g = A.group(sym, market), k = A.key(sym);
  if(g === 'coin') return null; if(g === 'cmd' || g === 'fx') return g;
  if(JP.has(k)) return 'jp'; if(CN.has(k)) return 'cn'; if(IN.has(k)) return 'in'; if(k === 'IBOV') return 'br';
  if(g === 'kr') return 'kr'; if(g === 'hk') return 'hk'; return 'us' };
LC.session = {
  /* 뉴욕 날짜('2026-12-25')가 휴장이면 { off: 이름 }, 일찍 끝나는 날이면 { half: true }, 보통 날이면 null */
  usDay(d){ return HOL.us.includes(d) ? { off: d.endsWith('-01-01') ? '새해 첫날' : +d.slice(5, 7) === 1 ? '마틴 루서 킹의 날' : USN(+d.slice(5, 7)) } : HALF.includes(d) ? { half: true } : null },
  /* [글자, 종류(open/pre/closed), 설명] 또는 null(코인) */
  of(sym, market, ms = Date.now()){ const z = zoneOf(sym, market); return z ? this.at(z, ms) : null },
  at(z, ms = Date.now()){
    if(z === 'cmd' || z === 'fx'){ /* 선물·외환: 뉴욕 기준 일 18시 ~ 금 17시, 매일 17~18시 쉼 */
      const t = now('America/New_York', ms), wk = t.wd === 'Sat' || (t.wd === 'Sun' && t.m < 1080) || (t.wd === 'Fri' && t.m >= 1020);
      if(wk) return ['장 마감', 'closed', '주말 휴장 (뉴욕 일요일 18시 재개)']; if(t.m >= 1020 && t.m < 1080) return ['쉬는 시간', 'closed', '매일 뉴욕 17~18시는 쉬어요'];
      return ['장 중', 'open', z === 'fx' ? '외환 시장 거래 중' : '원자재 선물 거래 중'] }
    const Z = ZONES[z], t = now(Z.tz, ms), day = ymd(Z.tz, ms), U = z === 'us' ? this.usDay(day) : null, half = !!(U && U.half); if(t.wd === 'Sat' || t.wd === 'Sun') return ['장 마감', 'closed', `${Z.name} 주말 휴장`];
    if(HOL[z] && HOL[z].includes(day)) return ['휴장', 'closed', `${Z.name} 증시 휴일${U ? ` (${U.off})` : ''}`];
    if((half ? [[570, 780]] : Z.open).some(([a, b]) => t.m >= a && t.m < b)) return ['장 중', 'open', `${Z.name} 정규장 거래 중${half ? ' (오늘은 뉴욕 13:00에 일찍 끝나요)' : ''}`];
    if(Z.pre && t.m >= Z.pre[0] && t.m < Z.pre[1]) return ['프리마켓', 'pre', '미국 정규장 전 (뉴욕 4:00~9:30)'];
    const post = half ? [780, 1020] : Z.post; if(post && t.m >= post[0] && t.m < post[1]) return ['애프터마켓', 'pre', `미국 정규장 뒤 (뉴욕 ${half ? '13:00~17:00' : '16:00~20:00'})`];
    if(Z.open.length > 1 && t.m >= Z.open[0][1] && t.m < Z.open[1][0]) return ['점심 휴장', 'closed', `${Z.name} 점심 쉬는 시간`];
    return ['장 마감', 'closed', `${Z.name} 정규장 밖 · 선물은 계속 거래돼서 실제 주가와 다를 수 있어요`] },
  badge(sym, market){ const s = this.of(sym, market); return s ? `<span class="mk-b ${s[1]}" title="${LC.esc(s[2])}"><i></i>${s[0]}</span>` : '' }
};
})();
