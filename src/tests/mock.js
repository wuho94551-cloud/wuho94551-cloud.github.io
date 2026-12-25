/* 테스트용 가짜 거래소: 바깥 요청을 모두 가로채 정해진 값을 돌려줘요 (실제 인터넷 없이 돌아요) */
module.exports = async (p) => {
  const now = Math.floor(Date.now()/60000)*60000;
  /* WALK=1 이면 사인 곡선 대신 (늘 같은) 무작위 걸음 봉을 줘요. 지표 모양을 눈으로 볼 때 써요 */
  const walk = (n, step) => { let sd = 7, r = () => (sd = (sd * 16807) % 2147483647) / 2147483647, p = 58000, tr = 0; const out = [];
    for(let i = 0; i < n; i++){ const t = now - (n - 1 - i) * step; if(i % 40 === 0) tr = (r() - .5) * 30; const o = p, big = r() < .06 ? 4 : 1, c = o + tr + (r() - .5) * 90 * big, h = Math.max(o, c) + r() * 35, l = Math.min(o, c) - r() * 35; p = c;
      out.push([t, o.toFixed(1), h.toFixed(1), l.toFixed(1), c.toFixed(1), (8 + r() * 20 * big).toFixed(2), t + step - 1, '1000', 300, '5', '100', '0']) } return JSON.stringify(out) };
  const kl0 = (n, step=60000) => JSON.stringify(Array.from({length:n},(_,i)=>{const t=now-(n-1-i)*step;const o=58000+Math.sin(i/9)*300;return [t,o+'',o+80+'',o-80+'',o+20+'','12.5',t+step-1,'1000',300,'5','100','0']}));
  await p.route('**/*', async r => {
    const u = r.request().url();
    if(u.startsWith('file:')) return r.continue();
    const j = b => r.fulfill({body:typeof b==='string'?b:JSON.stringify(b),contentType:'application/json',headers:{'access-control-allow-origin':'*'}});
    if(u.includes('rss2json')){ const src=decodeURIComponent(u.split('rss_url=')[1]); const T=['비트코인 ETF 승인 기대에 급등, 사상 최고가 경신','[속보] SEC, 현물 이더리움 ETF 승인','Bitcoin ETF inflows surge as BTC hits record high','바이낸스 해킹 의혹 정정 보도','연준 FOMC 금리 동결… 비트코인 반응','Whale moves 5,000 BTC to Coinbase','솔라나 선물 미결제약정 사상 최대','Trump tariff news sends stocks lower'];
      const h=src.length%5; return j({status:'ok',items:T.map((t,i)=>({title:t+(i%3?'':' - 한국경제'),link:src+'#'+i,pubDate:new Date(Date.now()-(i*40+h*7)*60000).toISOString().replace('T',' ').slice(0,19),description:'본문 '+t,author:''}))}) }
    if(u.includes('cms/article/list')) return j({data:{catalogs:[{catalogId:48,articles:[{title:'Binance Will List FOO (FOO)',releaseDate:Date.now()-3e5,code:'abc'}]},{catalogId:161,articles:[{title:'Binance Will Delist BAR on 2026-12-01',releaseDate:Date.now()-9e5,code:'d1'}]},{catalogId:157,articles:[{title:'Scheduled System Maintenance',releaseDate:Date.now()-2e6,code:'m1'}]}]}});
    if(u.includes('bybit.com/v5/announcements')) return j({result:{list:[{title:'New listing: BAZ perpetual',publishTime:Date.now()-6e5,url:'https://announcements.bybit.com/x'},{title:'Trading Tournament Event',publishTime:Date.now()-8e6,url:'https://announcements.bybit.com/y'}]}});
    if(u.includes('annoucements')) return j({data:[{annTitle:'Bitget monitoring tag caution for QUX',cTime:String(Date.now()-4e6),annUrl:'https://bitget.com/a'}]});
    if(u.includes('bybit.com/v5/market/tickers')) return j({result:{list:[{symbol:'BTCUSDT',lastPrice:'58050',fundingRate:'0.0002'},{symbol:'ETHUSDT',lastPrice:'3002',fundingRate:'-0.0001'}]}});
    if(u.includes('okx.com')) return j({data:[{instId:'BTC-USDT-SWAP',last:'57990'},{instId:'ETH-USDT-SWAP',last:'2999'}]});
    if(u.includes('bitget.com/api/v2/mix')) return j({data:[{symbol:'BTCUSDT',lastPr:'58010',fundingRate:'0.00005'},{symbol:'ETHUSDT',lastPr:'3001',fundingRate:'0.0001'}]});
    if(u.includes('gateio')) return j([{contract:'BTC_USDT',last:'58020',funding_rate:'0.0001'},{contract:'ETH_USDT',last:'3003',funding_rate:'0.0003'}]);
    if(/binance\.com\/(fapi\/v1|api\/v3)\/time/.test(u)) return j({serverTime:Date.now()});
    if(u.includes('bybit.com/v5/market/time')) return j({retCode:0,result:{timeSecond:String(Math.floor(Date.now()/1000))},time:Date.now()});
    if(u.includes('ticker/price')) return j([{symbol:'BTCUSDT',price:'58000'},{symbol:'ETHUSDT',price:'3000'},{symbol:'USDCUSDT',price:'1'}]);
    if(u.includes('premiumIndex')&&!u.includes('symbol=')) return j([{symbol:'BTCUSDT',lastFundingRate:'0.0001'},{symbol:'ETHUSDT',lastFundingRate:'0.0002'}]);
    if(u.includes('upbit.com')) return j([{market:'KRW-BTC',trade_price:85000000,acc_trade_price_24h:1e11},{market:'KRW-USDT',trade_price:1450,acc_trade_price_24h:1e10}]);
    /* 봉: 요청한 분봉의 실제 간격으로 줘요 (1시간봉이면 3600초 간격, 봉 시작 시각도 경계에 맞춤). 긴 분봉에서만 나는 문제를 잡으려고요.
       기본은 사인 곡선, WALK=1 이거나 스캐너 요청(limit=400)이면 (늘 같은) 무작위 걸음 */
    if(u.includes('/klines')){ const iv = (u.match(/interval=(\w+)/) || [])[1], st = ({ '1m':6e4, '3m':18e4, '5m':3e5, '15m':9e5, '30m':18e5, '1h':36e5, '2h':72e5, '4h':144e5, '6h':216e5, '8h':288e5, '12h':432e5, '1d':864e5, '3d':2592e5, '1w':6048e5, '1M':2592e6 })[iv] || 6e4, n0 = u.includes('limit=64') ? 64 : u.includes('limit=1500') ? 1500 : 1000;
      const et = +(u.match(/endTime=(\d+)/) || [])[1] || 0, now0 = Math.floor(Date.now() / st) * st; if(et && et < now0 - 3500 * st) return j([]); const base = et ? Math.floor(et / st) * st : now0, rows = JSON.parse(process.env.WALK || u.includes('limit=400') ? walk(n0, st) : kl0(n0, st)); return j(rows.map((k, i) => { k[0] = base - (n0 - 1 - i) * st; k[6] = k[0] + st - 1; return k })) }
    if(u.includes('exchangeInfo')) return j({symbols:['BTCUSDT','ETHUSDT','SOLUSDT'].map(s=>({symbol:s,baseAsset:s.slice(0,-4),contractType:'PERPETUAL',status:'TRADING',filters:[{filterType:'PRICE_FILTER',tickSize:'0.10'}]}))});
    if(u.includes('ticker/24hr')) return j(['BTCUSDT','ETHUSDT','SOLUSDT'].map(s=>({symbol:s,lastPrice:'58000',priceChangePercent:'-2.1',quoteVolume:'1000000000',highPrice:'59000',lowPrice:'57000'})));
    if(u.includes('premiumIndex')&&u.includes('symbol=')) return j({symbol:'BTCUSDT',lastFundingRate:'0.0001',nextFundingTime:now+3600000,markPrice:'58000'});
    if(/fundingRate\?.*startTime=/.test(u)){ const q = new URL(u).searchParams, H8 = 288e5, a = Math.ceil(+q.get('startTime') / H8), b = Math.floor(Math.min(+q.get('endTime') || Infinity, Date.now()) / H8); return j(Array.from({length:Math.max(0, Math.min(+q.get('limit') || 100, b - a + 1))}, (_, i) => ({symbol:q.get('symbol'),fundingTime:(a + i) * H8 + 3,fundingRate:'0.00010000'}))) }
    if(u.includes('openInterestHist')||u.includes('LongShort')) return j([]);
    if(u.includes('alternative.me')) return j({data:[{value:'13',value_classification:'Extreme Fear'}]});
    if(u.includes('stats-data.hyperliquid')) return j({leaderboardRows:Array.from({length:8},(_,i)=>({ethAddress:'0x'+String(i).repeat(40),accountValue:String(5e6*(i+1)),displayName:null,windowPerformances:[['month',{pnl:'1000',vlm:'5000000'}]]}))});
    if(u.includes('api.hyperliquid')){ const q=JSON.parse(r.request().postData()||'{}');
      if(q.type==='metaAndAssetCtxs') return j([{universe:[{name:'BTC'},{name:'ETH'}]},[{markPx:'58000'},{markPx:'3000'}]]);
      if(q.type==='clearinghouseState'){ const k=parseInt(q.user[2]); return j({marginSummary:{accountValue:'5000000'},assetPositions:[{position:{coin:'BTC',szi:String(k%2?-(k+1):(k+1)),entryPx:String(57000+k*300),positionValue:String((k+1)*58000),unrealizedPnl:String(k%2?-5000:8000),liquidationPx:String(k%2?60000+k*400:52000+k*500),leverage:{value:10}}}]}) }
      return j([]); }
    return r.abort();
  });
};
