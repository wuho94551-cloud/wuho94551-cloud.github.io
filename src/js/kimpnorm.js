/* 김프 "평소 대비": 코인마다 최근 이레 김프의 가운데값(tools/kimp.js가 계산해 둔 파일)과 지금 김프의 차이, 그리고 업비트의 유의 · 주의 표시.
   업비트는 브라우저에 10초에 한 번쯤만 답해서, 코인마다 지난 봉을 여기서 받을 수는 없어요. 시장 창의 김치 프리미엄과 아비트라지 창이 같이 써요. */
(() => {
const { esc, getJSON } = LC;
const URL_ = 'https://raw.githubusercontent.com/wuho94551-cloud/wuho94551-cloud.github.io/kimp/kimp.json', OLD = 3 * 864e5;
const CAUT = { PRICE_FLUCTUATIONS: '가격 급등락', TRADING_VOLUME_SOARING: '거래량 급등', DEPOSIT_AMOUNT_SOARING: '입금량 급등', GLOBAL_PRICE_DIFFERENCES: '국내외 가격 차이', CONCENTRATION_OF_SMALL_ACCOUNTS: '소수 계정 집중' };
const sg = (v, d = 2) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(d);
LC.kimpNorm = { CAUT, D: null, at: 0,
  async load(){ if(Date.now() - this.at < 18e5 || this.busy) return; this.busy = true; try{ const d = await getJSON(URL_); if(d && d.c && +d.t){ this.D = d; this.at = Date.now() } }catch(e){ this.at = Date.now() - 17e5 } this.busy = false },   /* 못 받으면 100초쯤 뒤에 다시 */
  /* tp = 업비트 테더로 나눈 김프(%). 사흘 넘은 평소 값은 안 써요. hot = 이레 동안의 보통 범위를 벗어났고 1%p 넘게 튐 */
  of(c, tp){ const n = this.D && Date.now() - this.D.t < OLD && this.D.c[c]; if(!n || tp == null || !isFinite(tp) || Math.abs(tp) >= 15) return null; const d = tp - +n[0]; return { d, med: +n[0], lo: +n[1], hi: +n[2], hot: Math.abs(d) >= 1 && (tp < +n[1] || tp > +n[2]) } },
  cell(c, tp){ const x = this.of(c, tp); return x ? `<span class="${x.hot ? 'kn-hot' : ''}" title="평소 ${sg(x.med)}% · 이레 동안 대부분 ${sg(x.lo)}% ~ ${sg(x.hi)}%">${sg(x.d)}%p</span>` : '-' },
  flag(c){ const f = this.D && Date.now() - this.D.t < OLD && this.D.f && this.D.f[c]; if(!f) return ''; const L = (Array.isArray(f.c) ? f.c : []).map(k => CAUT[k]).filter(Boolean);
    return (f.w ? ' <span class="tag kn-w" title="업비트 유의 종목이에요. 거래 지원이 끝날 수도 있어요">유의</span>' : '') + (L.length ? ` <span class="tag kn-c" title="업비트 주의: ${esc(L.join(' · '))}">주의</span>` : '') },
  note(){ const d = this.D; return !d ? '평소 값을 아직 못 받았어요' : Date.now() - d.t >= OLD ? '평소 값이 사흘 넘게 안 바뀌어서 쉬고 있어요' : `평소 대비 = 테더 김프 − 그 코인의 최근 이레 가운데값. 평소 값과 유의 · 주의는 ${LC.fmtKst ? LC.fmtKst(d.t) : new Date(d.t).toLocaleString('ko-KR', { timeZone:'Asia/Seoul', month:'long', day:'numeric', hour:'2-digit', minute:'2-digit', hour12:false })} 기준이에요` } };
})();
