/* 종목 아이콘·이름·시가총액. 코인은 코인게코 상위 500개(12시간 보관), 주식은 공개 로고 주소, 그 밖엔 글자 동그라미 */
(() => {
const BAD = new Set();   /* 못 불러온 아이콘 주소 */
const { esc, store } = LC;
const KR = { SAMSUNG:['삼성전자','005930.KS'], SKHYNIX:['SK하이닉스','000660.KS'], HYUNDAI:['현대차','005380.KS'], SAMSUNGEM:['삼성전기','009150.KS'], HANMI:['한미반도체','042700.KS'],
  LGELECTRONICS:['LG전자','066570.KS'], NAVER:['네이버','035420.KS'], KODEX200:['KODEX 200','069500.KS'] };
const HK = { HK0700:['텐센트','0700.HK'], TENCENT:['텐센트','0700.HK'], HK1810:['샤오미','1810.HK'], BYD:['BYD','1211.HK'], MEITUAN:['메이퇀','3690.HK'], KUAISHOU:['콰이쇼우','1024.HK'],
  POPMART:['팝마트','9992.HK'], HK0992:['레노버','0992.HK'], HK0625:['','0625.HK'], MINIMAX:['MiniMax',''], ZHIPU:['Zhipu AI',''], GIGADEV:['GigaDevice',''], ZHONGJI:['중지쉬촹',''],
  CSOPSKHYNIX2L:['SK하이닉스 2배',''], CSOPSAMSUNG2L:['삼성전자 2배',''], CXMT:['CXMT',''], UNITREE:['유니트리',''] };
const CMD = { XAU:['금','#d4a72c'], XAG:['은','#aeb6c2'], XPT:['백금','#9fb3c8'], XPD:['팔라듐','#c0a88a'], COPPER:['구리','#c46a3a'], CL:['WTI 원유','#5a6270'], BZ:['브렌트유','#4d5866'],
  NATGAS:['천연가스','#3f8fd6'], USDBRL:['달러/헤알','#2f9e6b'] };
const US = { KORU:'한국 3배 ETF', SMH:'반도체 ETF', SOXX:'반도체 ETF', XLE:'에너지 ETF', GDX:'금광 ETF', IBIT:'비트코인 ETF', TLT:'미 장기채 ETF', UVXY:'VIX 1.5배', NVDL:'엔비디아 2배', TSLL:'테슬라 2배', SPY:'S&P 500 ETF', QQQ:'나스닥 100 ETF', IWM:'러셀 2000 ETF', EWY:'한국 ETF', EWJ:'일본 ETF', EWT:'대만 ETF', EWZ:'브라질 ETF', SOXL:'반도체 3배', SOXS:'반도체 -3배', TQQQ:'나스닥 3배', SQQQ:'나스닥 -3배',
  TSLA:'Tesla', NVDA:'NVIDIA', AAPL:'Apple', MSFT:'Microsoft', AMZN:'Amazon', GOOGL:'Alphabet', META:'Meta', AMD:'AMD', INTC:'Intel', MSTR:'Strategy', COIN:'Coinbase', HOOD:'Robinhood', PLTR:'Palantir',
  TSM:'TSMC', MU:'Micron', AVGO:'Broadcom', NFLX:'Netflix', ORCL:'Oracle', CRCL:'Circle', BABA:'Alibaba', QCOM:'Qualcomm', ASML:'ASML', ARM:'Arm', UBER:'Uber', DIS:'Disney', JPM:'JPMorgan', WMT:'Walmart', LLY:'Eli Lilly' };
/* 하이퍼리퀴드 이름 → 바이낸스 쪽 이름 (같은 종목 묶기) */
const ALIAS = { GOLD:'XAU', SILVER:'XAG', PLATINUM:'XPT', PALLADIUM:'XPD', WTI:'CL', OIL:'CL', USOIL:'CL', BRENTOIL:'BZ', GAS:'NATGAS', SMSN:'SAMSUNG', SKHX:'SKHYNIX', XIAOMI:'HK1810',
  USA500:'SP500', US500:'SP500', USA100:'XYZ100', USTECH:'XYZ100', JPN225:'JP225' };
const HL_CMD = new Set(['XAU','XAG','XPT','XPD','COPPER','CL','BZ','NATGAS','URANIUM','ALUMINIUM','CORN','WHEAT','SOY','TTF','HO','GOLDJM','SILVERJM','USENERGY','GLDMINE']);
const HL_FX = new Set(['JPY','EUR','GBP','KRW','DXY','USDBRL']);
const HL_IDX = new Set(['XYZ100','SP500','SMALL2000','JP225','NIFTY','IBOV','VIX','VOL','MAG7','SEMIS','SEMI','TOTAL2','OTHERS','BTCD','USBOND','10Y','2Y','30Y','ROBOT','INFOTECH','NUCLEAR','DEFENSE','ENERGY','BIOTECH']);
const ETF = new Set(['SPY','QQQ','IWM','DIA','SOXL','SOXS','TQQQ','SQQQ','KORU','NVDL','TSLL','AMDL','MSTU','TZA','TMF','TBT','UVXY','SMH','SOXX','XLE','XBI','GDX','URNM','IGV','EWY','EWJ','EWT','EWZ','EWZS','KWEB','ARTY','BITO','IBIT','MAGS','SKUU','SKDD','MUU','TLT','STXX','SNXX','CSOPSKHYNIX2L','CSOPSAMSUNG2L']);
const HL_KR = new Set(['SAMSUNG','SKHYNIX','HYUNDAI','KR200']);
const HL_ASIA = new Set(['HK1810','TENCENT','CATL','CXMT','UNITREE','MINIMAX','ZHIPU','GIGADEV','CAMBRICON','INNOLIGHT','AMEC','YMTC','SOFTBANK','KIOXIA','IBIDEN','RELIANCE','JIO','SHEIN','UMC']);
CMD.GOLD = CMD.XAU; Object.assign(CMD, { URANIUM:['우라늄','#7bb661'], ALUMINIUM:['알루미늄','#9aa4b2'], CORN:['옥수수','#e3b23c'], WHEAT:['밀','#d9a85b'], SOY:['대두','#b59a5a'], TTF:['유럽 가스','#3f8fd6'], HO:['난방유','#6b7280'],
  JPY:['엔/달러','#f0616d'], EUR:['유로/달러','#5b9cf6'], GBP:['파운드/달러','#c38bff'], KRW:['원/달러','#5b9cf6'], DXY:['달러 인덱스','#2f9e6b'] });
Object.assign(US, { SP500:'S&P 500 지수', XYZ100:'나스닥 100 지수', SMALL2000:'러셀 2000', JP225:'닛케이 225', NIFTY:'인도 니프티 50', IBOV:'브라질 보베스파', VIX:'VIX 변동성', KR200:'코스피 200' });
KR.KR200 = ['코스피 200','']; HK.SOFTBANK = ['소프트뱅크','9984.T']; HK.KIOXIA = ['키옥시아','285A.T']; HK.CATL = ['CATL','300750.SZ']; HK.RELIANCE = ['릴라이언스','RELIANCE.NS'];
/* 코인 한글 이름: 종목 찾기 · 무엇이든 찾기에서 "이더리움", "솔라나", "도지"처럼 쳐도 찾게 (띄어 쓴 말은 다 같은 코인) */
const KO = { BTC:'비트코인 비트 비코', ETH:'이더리움 이더 이더리움', SOL:'솔라나 솔', XRP:'리플 엑스알피', DOGE:'도지코인 도지', ADA:'에이다 카르다노', BNB:'바이낸스코인 비앤비', TRX:'트론',
  AVAX:'아발란체 아발', LINK:'체인링크 링크', DOT:'폴카닷', TON:'톤코인 톤', SHIB:'시바이누 시바', LTC:'라이트코인', BCH:'비트코인캐시 비캐', SUI:'수이', NEAR:'니어', APT:'앱토스',
  UNI:'유니스왑', PEPE:'페페', ETC:'이더리움클래식 이클', XLM:'스텔라루멘 스텔라', HBAR:'헤데라', ICP:'인터넷컴퓨터', FIL:'파일코인', ARB:'아비트럼', OP:'옵티미즘', ATOM:'코스모스',
  AAVE:'에이브', INJ:'인젝티브', SEI:'세이', TIA:'셀레스티아', WLD:'월드코인', ONDO:'온도', ENA:'에테나', HYPE:'하이퍼리퀴드 하이프', TAO:'비텐서', RENDER:'렌더', FET:'페치',
  JUP:'주피터', WIF:'도그위프햇 위프', BONK:'봉크', FLOKI:'플로키', TRUMP:'트럼프', XMR:'모네로', ALGO:'알고랜드', VET:'비체인', SAND:'샌드박스', MANA:'디센트럴랜드',
  AXS:'엑시인피니티', CRV:'커브', MKR:'메이커', LDO:'리도', STX:'스택스', IMX:'이뮤터블', GRT:'더그래프', EOS:'이오스', XTZ:'테조스', KAIA:'카이아', KLAY:'클레이튼',
  EIGEN:'아이겐레이어', PENGU:'펏지펭귄 펭구', VIRTUAL:'버추얼' };
const COL = ['#f0b90b','#5b9cf6','#26c6a0','#e05bd6','#ff9f43','#2ec4b6','#c38bff','#f0616d'];
const hash = s => { let h = 0; for(const ch of s) h = (h*31 + ch.charCodeAt(0)) | 0; return Math.abs(h) };

const A = LC.assets = {
  cg: store.get('cgMeta', null),
  base(sym){ return sym.includes(':') ? sym.split(':')[1] : sym.replace(/USDT$|USDC$|USD1$/, '') },
  /* 같은 종목끼리 묶는 열쇠 */
  key(sym){ const b = this.base(sym); return ALIAS[b] || b },
  coinBase(sym){ return this.base(sym).replace(/^1000000|^1000|^1M/, '') },
  kind(sym, market){ const i = LC.app && LC.app.info[market || 'futures'] && LC.app.info[market || 'futures'][sym]; return i && i.ut ? i.ut : 'COIN' },
  group(sym, market){
    if(market === 'hl'){ const k = this.key(sym); return HL_CMD.has(k) ? 'cmd' : HL_FX.has(k) ? 'fx' : (HL_IDX.has(k) || ETF.has(k)) ? 'idx' : HL_KR.has(k) ? 'kr' : HL_ASIA.has(k) || HK[k] ? 'hk' : 'us' }
    const k = market === 'spot' ? 'COIN' : this.kind(sym, 'futures');
    if(/EQUITY$/.test(k) && ETF.has(this.base(sym))) return 'idx';
    return k === 'EQUITY' || k === 'PREMARKET' ? 'us' : k === 'KR_EQUITY' ? 'kr' : (k === 'HK_EQUITY' || k === 'CN_EQUITY') ? 'hk' : k === 'COMMODITY' ? 'cmd' : k === 'FX' ? 'fx' : 'coin' },
  async load(){
    if(this.cg && Date.now() - this.cg.at < 12*36e5) return;
    try{ const pages = await Promise.all([1, 2].map(p => LC.getJSON(`https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=${p}`)));
      const m = {}; pages.flat().forEach(c => { const k = c.symbol.toUpperCase(); if(!m[k]) m[k] = [c.name, (c.image || '').replace('/large/', '/small/'), c.market_cap || 0] });
      this.cg = { at:Date.now(), m }; store.set('cgMeta', this.cg); LC.bus && LC.bus.emit('assets') }catch(e){}
  },
  /* 검색에 쓸 한글 이름 (코인만, 없으면 '') */
  ko(sym){ return KO[this.coinBase(sym).replace(/^k(?=[A-Z])/, '')] || '' },
  /* [이름, 시총] */
  info(sym, market){ const g = this.group(sym, market), b = this.key(sym);
    if(g === 'kr') return [(KR[b] || [b])[0], null]; if(g === 'hk') return [(HK[b] || [b])[0] || b, null];
    if(g === 'cmd' || g === 'fx') return [(CMD[b] || [b])[0], null]; if(g === 'us' || g === 'idx') return [US[b] || b, null];
    const c = this.cg && this.cg.m[this.coinBase(sym)]; return c ? [c[0], c[2]] : [this.coinBase(sym), null] },
  icon(sym, market, size){ const g = this.group(sym, market), b = this.key(sym), cb = this.coinBase(sym), sz = size || 24;
    const letter = (t, col) => `<span class="aic" style="width:${sz}px;height:${sz}px;background:${col || COL[hash(b) % COL.length]};font-size:${Math.round(sz*.42)}px">${esc(t)}</span>`;
    let srcs = [];
    if(g === 'coin'){ const c = this.cg && this.cg.m[cb]; if(c && c[1]) srcs.push(c[1]); srcs.push(`https://static.okx.com/cdn/oksupport/asset/currency/icon/${cb.toLowerCase()}.png`) }
    else if(g === 'us' && !/^(XYZ100|SP500)$/.test(b)) srcs.push(`https://financialmodelingprep.com/image-stock/${b === 'BRKB' ? 'BRK-B' : b}.png`);
    else if(g === 'kr' && KR[b]) srcs.push(`https://financialmodelingprep.com/image-stock/${KR[b][1]}.png`);
    else if(g === 'hk' && HK[b] && HK[b][1]) srcs.push(`https://financialmodelingprep.com/image-stock/${HK[b][1]}.png`);
    const fb = g === 'cmd' || g === 'fx' ? letter((CMD[b] || [b])[0].slice(0, 1), (CMD[b] || [])[1]) : g === 'idx' ? letter('지', '#5b6b82') : letter((g === 'kr' ? (KR[b] || [b])[0] : b).slice(0, 1));
    srcs = srcs.filter(u => !BAD.has(u)); if(!srcs.length) return fb;
    return `<span class="aicw" style="width:${sz}px;height:${sz}px"><img class="aimg" src="${esc(srcs[0])}" data-alt="${esc(srcs.slice(1).join('|'))}" decoding="async" alt="" width="${sz}" height="${sz}">${fb.replace('class="aic"', 'class="aic bk"')}</span>` }
};
/* 그림이 안 열리면 다음 주소, 다 안 되면 뒤에 깔린 글자 동그라미가 보여요 */
document.addEventListener('error', e => { const i = e.target; if(!i.classList || !i.classList.contains('aimg')) return; BAD.add(i.getAttribute('src')); const alt = (i.dataset.alt || '').split('|').filter(u => u && !BAD.has(u));
  if(alt.length){ i.dataset.alt = alt.slice(1).join('|'); i.src = alt[0] } else i.remove() }, true);
A.load();
})();
