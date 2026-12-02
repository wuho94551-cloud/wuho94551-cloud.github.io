/* 뉴스 모으기·분류: 공개 RSS(rss2json 경유) + 거래소 공지 API. 섹션, 중요도(★), 상태(속보·전개중·확인·정정)를 제목으로 판단해요 */
(() => {
const { getJSON } = LC;
const RSS = u => `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(u)}`;
const strip = h => { const d = document.createElement('div'); d.innerHTML = String(h || ''); return (d.textContent || '').replace(/\s+/g, ' ').trim() };
/* 시간대 표시 없이 한국 시간으로 적힌 피드는 9시간 앞서 보이니 되돌려요 */
const pTime = s => { let t = Date.parse(String(s).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? '' : 'Z')); if(isNaN(t)) return Date.now(); if(t > Date.now() + 3e5) t -= 9*36e5; return Math.min(t, Date.now()) };
const CRYPTO = /비트코인|이더리움|코인|가상자산|암호화폐|가상화폐|블록체인|스테이블|BTC|ETH|XRP|ETF|거래소|업비트|빗썸|바이낸스|연준|FOMC|금리|나스닥|증시|CPI|관세|달러/i;
/* [이름, 언어, 주소, 일반 매체라 코인·매크로 관련만 거를지] */
const SOURCES = [
  ['토큰포스트','ko','https://www.tokenpost.kr/rss'], ['블록미디어','ko','https://www.blockmedia.co.kr/feed'],
  ['디지털투데이','ko','https://www.digitaltoday.co.kr/rss/allArticle.xml', true], ['파이낸셜뉴스','ko','https://www.fnnews.com/rss/r20/fn_realnews_all.xml', true],
  ['연합뉴스','ko','https://www.yna.co.kr/rss/economy.xml', true],
  ['구글 뉴스','ko','https://news.google.com/rss/search?q=%EB%B9%84%ED%8A%B8%EC%BD%94%EC%9D%B8%20OR%20%EC%95%94%ED%98%B8%ED%99%94%ED%8F%90%20OR%20%EA%B0%80%EC%83%81%EC%9E%90%EC%82%B0&hl=ko&gl=KR&ceid=KR:ko'],
  ['CoinDesk','en','https://www.coindesk.com/arc/outboundfeeds/rss/'], ['Cointelegraph','en','https://cointelegraph.com/rss'],
  ['The Block','en','https://www.theblock.co/rss.xml'], ['Decrypt','en','https://decrypt.co/feed'], ['Bitcoin Magazine','en','https://bitcoinmagazine.com/.rss/full/']
];
const SECTIONS = [
  ['flash','속보','FLASH', /속보|BREAKING|긴급|\[단독\]|JUST IN|^\s*\[?1보/i],
  ['etf','ETF','ETF', /ETF|상장지수|현물\s?펀드/i],
  ['exch','거래소','EXCH', /거래소|업비트|빗썸|코인원|코빗|바이낸스|코인베이스|바이비트|OKX|Binance|Coinbase|Bybit|Kraken|상장|상폐|listing|delist/i],
  ['chain','온체인','CHAIN', /온체인|고래|지갑|이체|스테이킹|해시레이트|채굴|on-?chain|whale|wallet|staking|hashrate|miner|transfer/i],
  ['deriv','파생','DERIV', /선물|옵션|청산|펀딩|미결제|레버리지|futures|options|liquidat|funding|open interest|leverage/i],
  ['macro','매크로','MACRO', /연준|Fed\b|FOMC|금리|CPI|PCE|물가|고용|실업|달러|증시|나스닥|S&P|다우|국채|관세|트럼프|유가|환율|파월|inflation|rates?\b|treasury|tariff|Trump|Powell|Nasdaq|stocks?\b|yields?\b|GDP/i],
  ['reg','규제','REG', /SEC\b|CFTC|규제|법안|금융위|금감원|당국|국회|소송|법원|세금|과세|regulat|lawsuit|court|bill\b|tax|Congress|Senate|ban\b/i],
  ['sec','보안','SEC', /해킹|해커|탈취|유출|사기|피싱|도난|exploit|hack|breach|scam|drain|stolen|phishing|attack/i]
];
const BIG = /SEC\b|FOMC|금리\s?(인상|인하|동결)|rate (cut|hike)|ETF\s?(승인|거부|approv|reject)|해킹|hack|exploit|폭락|폭등|급락|급등|crash|plunge|surge|사상\s?최고|역대\s?최고|all-time high|record high|파산|bankrupt|트럼프|Trump|CPI|비상|emergency|전쟁|war\b|폭발|explosion/i;
const MID = /비트코인|이더리움|Bitcoin|Ethereum|BTC|ETH|ETF|고래|whale|청산|liquidat|상장|listing|연준|Fed\b|관세|tariff|규제|regulat|SEC/i;
const STOP = new Set('the a an of to in on for and or with by is are at as from its it this that be was were will has have after over new says said than into up out more amid how why what 등 및 위해 대한 관련 통해 이후 지난 올해 오늘 기자 뉴스 대해 가장 위한 것으로 있는 없는 한다 했다 밝혀 전망 분석 기대 경신 가능성 예상 소식 오전 오후 하루 이번 지금 최근 사상 최대 역대 까지 just new daily week report price prices market markets crypto happened today here whats could would should about january february march april may june july august september october november december jan feb mar apr jun jul aug sep sept oct nov dec monday tuesday wednesday thursday friday saturday sunday group first second third year years month months million billion trillion record top big high low back still set plans plan now may deal update updates latest live users firm firms company companies inc ltd ceo amid against while before during despite since under within week weeks day days hours time times other another some many most much very also been being had does did get gets got make makes made take takes took see sees one two three four five next last early late major key global news analysis exclusive breaking 이날 지난해 내년 이달 다음 처음 당시 현재 이상 이하 가운데 따르면 따라 경우 정도 위원 관계자 업계'.split(' '));
const JOSA = /(으로|에서|에게|까지|부터|보다|이며|이고|에도|으로써|하고|했다|한다|하며|된|될|하는|했던|이다|에|의|은|는|이|가|을|를|로|와|과|도|만)$/;
const words = t => (t.match(/[A-Za-z][A-Za-z0-9.]{2,}|[가-힣]{2,}/g) || []).map(w => { w = w.toLowerCase(); if(/[가-힣]/.test(w) && w.length > 2) w = w.replace(JOSA, ''); return w }).filter(w => w.length >= 2 && !STOP.has(w));

const NC = LC.news = {
  SOURCES, SECTIONS, items: [], notices: [], seenAt: LC.store.get('newsSeen', {}), at: 0,
  classify(it){
    const t = it.title;
    it.secs = SECTIONS.filter(s => s[3].test(t)).map(s => s[0]);
    it.stars = BIG.test(t) ? 3 : MID.test(t) ? 2 : 1;
    it.words = words(t);
    return it;
  },
  /* 비슷한 제목끼리 묶어서 몇 곳이 같은 걸 다뤘는지 세고, 상태를 정해요 */
  cluster(){
    const L = this.items; L.forEach(x => { x.cl = null });
    for(let i = 0; i < L.length; i++){ const a = L[i]; if(a.cl) continue; a.cl = a; a.clN = 1; a.clSrc = new Set([a.src]); const A = new Set(a.words); if(A.size < 2) continue;
      for(let j = i + 1; j < L.length; j++){ const b = L[j]; if(b.cl || Math.abs(a.t - b.t) > 12*36e5) continue; const B = b.words; let hit = 0; B.forEach(w => A.has(w) && hit++);
        if(hit >= 3 && hit / Math.min(A.size, B.length) >= 0.5){ b.cl = a; a.clN++; a.clSrc.add(b.src) } } }
    const now = Date.now();
    L.forEach(x => { const head = x.cl || x, n = head.clSrc ? head.clSrc.size : 1; x.srcN = n;
      if(n >= 3 && x.stars < 3) x.stars = Math.min(3, x.stars + 1);
      x.status = /정정|correction|corrected|clarif/i.test(x.title) ? 'fix' : (x.secs.includes('flash') && now - x.t < 36e5) ? 'flash' : (n >= 3 || now - x.t > 6*36e5) ? 'ok' : 'dev' });
  },
  async load(){
    const r = await Promise.allSettled(SOURCES.map(async ([n, lang, u, filter]) => { const d = await getJSON(RSS(u)); if(d.status !== 'ok') throw 0;
      return d.items.map(i => { const g = n === '구글 뉴스', title = g ? strip(i.title).replace(/ - [^-]+$/, '') : strip(i.title);
        return { src: g ? ((strip(i.title).match(/ - ([^-]+)$/) || [, '구글 뉴스'])[1]).trim() : n, lang, title, link:i.link, t:pTime(i.pubDate) } }).filter(x => x.title && (!filter || CRYPTO.test(x.title))) }));
    const all = []; let ok = 0; r.forEach(x => { if(x.status === 'fulfilled'){ ok++; all.push(...x.value) } });
    const seen = new Set(), now = Date.now();
    this.items = all.filter(x => { const k = x.title.slice(0, 36); if(seen.has(k)) return false; seen.add(k); return now - x.t < 4*864e5 }).sort((a, b) => b.t - a.t).map(x => this.classify(x));
    this.items.forEach(x => { if(!this.seenAt[x.link]) this.seenAt[x.link] = now; x.first = this.seenAt[x.link] });
    const keep = {}; this.items.forEach(x => keep[x.link] = this.seenAt[x.link]); this.seenAt = keep; LC.store.set('newsSeen', keep);
    this.cluster(); this.ok = ok; this.at = Date.now();
    if(LC.srv && LC.srv.on) LC.srv.translate(this.items, () => LC.bus && LC.bus.emit('newsTr'));
    return this.items;
  },
  isNew(x){ return Date.now() - x.t < 15*6e4 },
  trending(){
    const now = Date.now(), cnt = {}, prev = {};
    /* 같은 이야기 묶음은 한 번만 세서, 여러 이야기에 걸쳐 나오는 낱말만 뜨게 해요 */
    const per = new Map(); this.items.forEach(x => { const age = now - x.t, k = age < 3*36e5 ? 'c' : age < 6*36e5 ? 'p' : null; if(!k) return; const h = x.cl || x; if(!per.has(h)) per.set(h, { k, w:new Set() }); x.words.forEach(w => per.get(h).w.add(w)) });
    per.forEach(({ k, w }) => w.forEach(x => { const tgt = k === 'c' ? cnt : prev; tgt[x] = (tgt[x] || 0) + 1 }));
    return Object.entries(cnt).filter(([w, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([w, n]) => ({ w, n, isNew: !prev[w], up: (prev[w] || 0) < n }));
  },
  /* 거래소 공지: 바이낸스·바이비트·비트겟 공개 API */
  async loadNotices(){
    const kind = t => /delist|removal|상장\s?폐지|폐지|cease|terminate/i.test(t) ? 'delist' : /new listing|will list|lists?\b|listing|상장|launchpool|launch/i.test(t) ? 'list' : /maintenance|점검|suspend|upgrade|일시\s?중지/i.test(t) ? 'maint'
      : /caution|monitoring|warning|유의|주의/i.test(t) ? 'warn' : /campaign|event|promo|tournament|airdrop|reward|bonanza|giveaway|arena|이벤트|competition/i.test(t) ? 'event' : 'notice';
    const jobs = [
      (async () => { const d = await getJSON('https://www.binance.com/bapi/composite/v1/public/cms/article/list/query?type=1&pageNo=1&pageSize=15');
        const out = []; d.data.catalogs.forEach(c => (c.articles || []).forEach(a => out.push({ ex:'Binance', title:a.title, t:a.releaseDate, link:`https://www.binance.com/en/support/announcement/detail/${a.code}` }))); return out })(),
      (async () => { const d = await getJSON('https://api.bybit.com/v5/announcements/index?locale=en-US&limit=30'); return d.result.list.map(a => ({ ex:'Bybit', title:a.title, t:+a.publishTime || +a.dateTimestamp, link:a.url })) })(),
      (async () => { const d = await getJSON('https://api.bitget.com/api/v2/public/annoucements?language=en_US'); return d.data.map(a => ({ ex:'Bitget', title:a.annTitle, t:+a.cTime, link:a.annUrl })) })(),
      /* 업비트·OKX는 브라우저에서 막혀 있어서 내 서버가 있을 때만 가져와요 */
      LC.srv && LC.srv.on ? LC.srv.notices() : Promise.resolve([])
    ];
    const r = await Promise.allSettled(jobs), all = []; r.forEach(x => x.status === 'fulfilled' && all.push(...x.value));
    this.notices = all.filter(x => x.title).map(x => ({ ...x, kind:kind(x.title) })).sort((a, b) => b.t - a.t).slice(0, 120); return this.notices;
  }
};
NC.STATUS = { flash:['속보','BREAKING','#f0616d'], dev:['전개중','DEVELOPING','#f0a33b'], ok:['확인','CONFIRMED','#5b9cf6'], fix:['정정','CORRECTION','#5b9cf6'] };
NC.NKIND = { list:'상장', warn:'유의', delist:'폐지', maint:'점검', notice:'공지', event:'이벤트' };
})();
