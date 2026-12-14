/*
 * 우호 차트 도우미 서버 (Cloudflare Workers, 무료 요금제용)
 *
 * 하는 일
 *  1) 막힌 거래소 공지 대신 가져오기   GET  /notices?ex=upbit|okx|hl
 *  2) 영어 뉴스 제목 한국어 번역        POST /translate   {titles:[...]}
 *  3) 설정 동기화 (코드로)              POST /sync/new · GET|PUT /sync/:code
 *  4) 텔레그램 알림                  PUT  /alerts/:code (가격·변동률·펀딩비·거래대금) · PUT /opt/:code · 1분마다 확인(cron)
 *  6) 경제 일정                       GET /calendar (이번 주·다음 주 미국 지표, 1시간 보관) · 영향 큰 발표 30분 전 텔레그램
 *  5) 주간 복기                       매주 월요일 오전 9시(한국)에 지난 7일 매매 일지 요약을 텔레그램으로 · /week 로 바로 받기
 *  7) 추세 돌파 v5 신호            일봉 34코인의 매수 확정·1차 익절·손절·청산을 텔레그램으로 (기본 꺼짐, 사이트 서버 설정이나 /tb on 으로 켜요)
 *  8) 박스 스윕 실패 숏 v2             15분봉 주요 20코인, 봉이 마감될 때마다 확인해서 새 숏 신호를 텔레그램으로 (주말 신호는 건너뜀, 기본 꺼짐, /opt 의 bs)
 *  9) 사이트 스캐너 알림 전달          POST /push/:code (사이트가 열려 있을 때 지표 칸에서 난 타점 알림을 텔레그램으로)
 * 10) X 계정 글                      GET /x?u=WuBlockchain,whale_alert (RSS를 열어 둔 공개 니터 인스턴스에서 받아 JSON으로, 계정마다 5분 보관)
 * 11) 웹 푸시 (휴대폰·PC 알림)        GET /wp/key · PUT|DELETE /wp/:code · POST /wp/:code/test (텔레그램 없이도 위 알림이 모두 기기로 와요. 서버 키는 처음 쓸 때 저절로 만들어요)
 *     업비트 상장 공지와 ★★★ 뉴스도 텔레그램으로 보내고, 봇 명령어(/btc, /list, /help)에 답해요
 *
 * 필요한 설정 (대시보드 > Settings)
 *  - KV 바인딩 이름: WUHO
 *  - 비밀값(Secret): TG_TOKEN (텔레그램 봇 토큰, 웹 푸시만 쓰면 없어도 돼요), ANTHROPIC_API_KEY (번역용, 선택)
 *  - 웹 푸시는 따로 넣을 게 없어요. 서버 키는 처음 켤 때 KV에 저절로 만들어져요
 *  - 바인딩(선택): Workers AI 를 이름 AI 로 넣으면 키 없이도 무료 번역이 켜져요
 *  - 변수(Variable, 선택): ALLOW_ORIGIN·SITE_URL (기본 https://wuho94551-cloud.github.io), MODEL (기본 claude-opus-5-5)
 *  - 변수(Variable, 선택): NITTER (X 글을 받을 니터 주소들, 쉼표로. 비우면 아래 NITTER 목록)
 *  - Cron 트리거: * * * * *  (1분마다)
 */

const VERSION = '1.9';
const DEFAULT_ORIGIN = 'https://wuho94551-cloud.github.io';
const UA = { 'user-agent': 'Mozilla/5.0 (wuho-api)', accept: 'application/json,text/html' };

/* ---------- 공통 ---------- */
const cors = (env, req) => {
  const allow = (env.ALLOW_ORIGIN || DEFAULT_ORIGIN).split(',').map(s => s.trim());
  const o = req.headers.get('origin') || '';
  const ok = allow.includes('*') || allow.includes(o) || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);
  return { 'access-control-allow-origin': ok ? o || allow[0] : allow[0], 'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS',
    'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400', vary: 'origin' };
};
const json = (env, req, data, status = 200, extra = {}) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...cors(env, req), ...extra } });
const CODE_RE = /^[A-Z2-9]{10}$/;
const newCode = () => { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', b = crypto.getRandomValues(new Uint8Array(10)); return [...b].map(x => A[x % A.length]).join('') };
const getJ = async (url, opt = {}) => { const r = await fetch(url, { ...opt, headers: { ...UA, ...(opt.headers || {}) } }); if(!r.ok) throw new Error(url + ' ' + r.status); return r.json() };

/* 같은 서버 인스턴스 안에서만 쓰는 짧은 메모리 캐시 (KV 쓰기 한도를 아끼려고) */
const MEM = new Map();
const memo = async (key, ttl, fn) => { const h = MEM.get(key); if(h && Date.now() - h.at < ttl) return h.v; const v = await fn(); MEM.set(key, { at: Date.now(), v }); return v };

/* 아주 단순한 요청 횟수 제한 (IP별, 인스턴스 메모리) */
const HITS = new Map();
const limited = (req, bucket, max, winMs) => { const ip = req.headers.get('cf-connecting-ip') || '?', k = bucket + ip, now = Date.now();
  const a = (HITS.get(k) || []).filter(t => now - t < winMs); a.push(now); HITS.set(k, a); return a.length > max };

/* ---------- 1) 거래소 공지 ---------- */
const NOTICE = {
  async upbit(){
    const d = await getJ('https://api-manager.upbit.com/api/v1/announcements?os=web&page=1&per_page=30&category=all');
    const list = (d.data && (d.data.notices || d.data.list)) || [];
    return list.map(a => ({ ex: 'Upbit', id: +a.id, title: a.title, t: Date.parse(a.listed_at || a.first_listed_at || a.created_at), link: `https://upbit.com/service_center/notice?id=${a.id}` }));
  },
  async okx(){
    const d = await getJ('https://www.okx.com/api/v5/support/announcements?page=1');
    const list = (d.data && d.data[0] && d.data[0].details) || [];
    return list.map(a => ({ ex: 'OKX', title: a.title, t: +a.pTime, link: a.url }));
  }
};

/* ---------- 2) 번역 ---------- */
/* 키 없이도: Cloudflare Workers AI(무료 사용량)의 번역 모델로 옮겨요. 대시보드에서 Workers AI 바인딩을 이름 AI 로 넣어 주면 켜져요 */
async function translateCF(env, titles){
  const out = {}, need = [];
  titles.forEach(t => { const h = MEM.get('tr:' + t); if(h) out[t] = h.v; else need.push(t) });
  const one = async t => { for(const [a, b] of [['en', 'ko'], ['english', 'korean']]){ try{
      const r = await env.AI.run('@cf/meta/m2m100-1.2b', { text: t, source_lang: a, target_lang: b }), v = r && (r.translated_text || (r.result && r.result.translated_text));
      if(v && v.trim() && v.trim() !== t) return v.trim() }catch(e){} } return null };
  for(let i = 0; i < need.length; i += 8){ const part = need.slice(i, i + 8), res = await Promise.all(part.map(one));
    part.forEach((t, k) => { if(res[k]){ out[t] = res[k]; MEM.set('tr:' + t, { at: Date.now(), v: res[k] }) } }) }
  if(MEM.size > 3000) [...MEM.keys()].slice(0, 1000).forEach(k => MEM.delete(k));
  return out;
}
async function translate(env, titles){
  const key = env.ANTHROPIC_API_KEY; if(!key && env.AI) return translateCF(env, titles);
  if(!key) throw Object.assign(new Error('번역 키가 아직 없어요'), { code: 503 });
  const out = {}, need = [];
  titles.forEach(t => { const h = MEM.get('tr:' + t); if(h) out[t] = h.v; else need.push(t) });
  if(need.length){
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2026-10-21', 'anthropic-beta': 'server-side-fallback-2026-07-01' },
      body: JSON.stringify({
        model: env.MODEL || 'claude-opus-5-5', max_tokens: 4000, fallbacks: 'default',
        output_config: { effort: 'low' },
        system: '너는 암호화폐·주식 뉴스 제목 번역가야. 영어 제목을 한국 금융 기사 제목처럼 짧고 자연스러운 한국어로 옮겨. 종목 티커, 회사·거래소 이름, 숫자, $ 표기는 그대로 둬. 설명을 붙이지 말고 JSON 문자열 배열 하나만, 입력과 같은 순서·같은 개수로 답해.',
        messages: [{ role: 'user', content: JSON.stringify(need) }]
      })
    });
    if(!r.ok) throw Object.assign(new Error('번역 서버 응답 ' + r.status), { code: 502 });
    const m = await r.json();
    if(m.stop_reason === 'refusal') throw Object.assign(new Error('번역이 거절됐어요'), { code: 422 });
    const text = (m.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
    let arr = []; try{ arr = JSON.parse(text.slice(text.indexOf('['), text.lastIndexOf(']') + 1)) }catch(e){}
    need.forEach((t, i) => { const v = typeof arr[i] === 'string' && arr[i].trim(); if(v){ out[t] = v; MEM.set('tr:' + t, { at: Date.now(), v }) } });
    if(MEM.size > 3000) [...MEM.keys()].slice(0, 1000).forEach(k => MEM.delete(k));
  }
  return out;
}

/* ---------- 3) 동기화 ---------- */
const MAX_SYNC = 1024 * 1024;   /* 매매 일지가 길어져도 들어가게 1MB */

/* ---------- 4) 텔레그램 ---------- */
const SITE = env => (env.SITE_URL || DEFAULT_ORIGIN).replace(/\/+$/, '');
const tg = (env, method, body) => fetch(`https://api.telegram.org/bot${env.TG_TOKEN}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json());
const say = (env, chat, text, extra = {}) => tg(env, 'sendMessage', { chat_id: chat, text, disable_web_page_preview: true, ...extra }).catch(() => {});
const chartBtn = (env, a) => ({ reply_markup: { inline_keyboard: [[{ text: '📈 차트 열기', url: `${SITE(env)}/?s=${encodeURIComponent(a.sym)}&m=${a.m}` }]] } });
const fmt = v => { const a = Math.abs(v); return a >= 1000 ? v.toLocaleString('en-US', { maximumFractionDigits: 2 }) : a >= 1 ? v.toFixed(4).replace(/0+$/, '').replace(/\.$/, '') : v.toPrecision(5) };
const pct = v => (v >= 0 ? '+' : '') + v.toFixed(2) + '%';
const hash = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
const rec = async (env, code) => JSON.parse(await env.WUHO.get('al:' + code) || '{}');
const putRec = (env, code, r) => env.WUHO.put('al:' + code, JSON.stringify({ ...r, wp: undefined, _wpDirty: undefined }));   /* 웹 푸시 구독은 따로(wp:코드) 둬요 */
/* ---------- 11) 웹 푸시: 텔레그램 없이 휴대폰·PC로 알림 ----------
   서버 키(VAPID, P-256)는 사이트가 처음 /wp/key 를 물을 때 만들어 KV 'wp:vapid'에 넣어 둬요. 1분마다 도는 확인은 키를 만들지 않아요.
   보내는 글은 RFC 8291(aes128gcm)로 그 기기만 풀 수 있게 잠그고, RFC 8292(VAPID) 서명을 붙여 브라우저 회사의 푸시 서버로 보내요.
   구독은 코드마다 5개(기기 5대)까지 KV 'wp:코드'에 두고, 아래 푸시 서버 주소만 받아요. 404·410(구독 끝남)이 오면 그 구독을 지워요. */
const WP_HOST = /(^|\.)(googleapis\.com|mozilla\.com|mozaws\.net|push\.apple\.com|notify\.windows\.com)$/;
const b64u = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => { s = String(s || ''); return Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0)) };
const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for(const x of a){ o.set(x, i); i += x.length } return o };
const te = s => new TextEncoder().encode(s);
const hkdf = async (salt, ikm, info, n) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8));
const WPK = { v: null };
async function wpKeys(env, make){
  if(WPK.v) return WPK.v;
  const raw = await env.WUHO.get('wp:vapid'); if(raw) return (WPK.v = JSON.parse(raw));
  if(!make) return null;
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const v = { jwk: await crypto.subtle.exportKey('jwk', kp.privateKey), pub: b64u(await crypto.subtle.exportKey('raw', kp.publicKey)) };
  await env.WUHO.put('wp:vapid', JSON.stringify(v)); return (WPK.v = v);
}
/* RFC 8291: 기기 공개키(p256dh)와 auth 로 한 덩어리(rs 4096) aes128gcm 본문을 만들어요. t 는 시험용(고정 키·salt) */
async function wpEncrypt(sub, text, t = {}){
  const P = { name: 'ECDH', namedCurve: 'P-256' }, ua = unb64u(sub.keys.p256dh), auth = unb64u(sub.keys.auth);
  const as = t.as || await crypto.subtle.generateKey(P, true, ['deriveBits']), asPub = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey));
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', ua, P, false, []) }, as.privateKey, 256));
  const ikm = await hkdf(auth, ecdh, cat(te('WebPush: info\0'), ua, asPub), 32), salt = t.salt || crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, te('Content-Encoding: aes128gcm\0'), 16), nonce = await hkdf(salt, ikm, te('Content-Encoding: nonce\0'), 12);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']), cat(te(text), new Uint8Array([2]))));
  return cat(salt, new Uint8Array([0, 0, 16, 0, 65]), asPub, ct);
}
/* RFC 8292: 푸시 서버마다 12시간짜리 서명(sub = 사이트 주소). 한 시간 동안 다시 써요 */
const vapidAuth = (env, endpoint, v) => { const aud = new URL(endpoint).origin;
  return memo('vj:' + aud + v.pub, 36e5, async () => { const enc = o => b64u(te(JSON.stringify(o)));
    const head = enc({ typ: 'JWT', alg: 'ES256' }) + '.' + enc({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: SITE(env) });
    const key = await crypto.subtle.importKey('jwk', v.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    return `vapid t=${head}.${b64u(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, te(head)))}, k=${v.pub}` }) };
/* 한 기기에 보내기: 푸시 서버의 응답 코드 (0 = 닿지 않음) */
async function wpSend(env, v, s, msg){
  try{ const r = await fetch(s.endpoint, { method: 'POST', headers: { TTL: '43200', urgency: 'high', 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', authorization: await vapidAuth(env, s.endpoint, v) }, body: await wpEncrypt(s, JSON.stringify(msg)) });
    return r.status }catch(e){ return 0 }
}
const wpOf = async (env, code) => { try{ const L = JSON.parse(await env.WUHO.get('wp:' + code) || '[]'); return Array.isArray(L) ? L : [] }catch(e){ return [] } };
const wpSave = (env, code, r) => { delete r._wpDirty; return env.WUHO.put('wp:' + code, JSON.stringify(r.wp || [])) };
const reach = r => !!(r && (r.chat || (r.wp && r.wp.length)));
/* 받는 곳 모두에게: 텔레그램(연결했으면) + 웹 푸시(켠 기기). 글의 첫 줄이 알림 제목, 나머지가 본문, 텔레그램 첫 버튼 주소가 누르면 열 곳이에요 */
async function tell(env, cr, text, extra = {}){
  const [, r] = cr, jobs = [];
  if(r.chat && env.TG_TOKEN) jobs.push(say(env, r.chat, text, extra));
  if(r.wp && r.wp.length) jobs.push((async () => { const v = await wpKeys(env).catch(() => null); if(!v) return;
    const L = String(text).split('\n'), K = extra.reply_markup && extra.reply_markup.inline_keyboard, url = (K && K[0] && K[0][0] && K[0][0].url) || SITE(env) + '/';
    const msg = { title: L[0].slice(0, 120), body: L.slice(1).join('\n').slice(0, 600), url }, list = r.wp.filter(s => s.k === v.pub);
    const st = await Promise.all(list.map(s => wpSend(env, v, s, msg))), dead = list.filter((s, i) => st[i] === 404 || st[i] === 410).map(s => s.endpoint);
    if(dead.length){ r.wp = r.wp.filter(s => !dead.includes(s.endpoint)); r._wpDirty = true } })());
  await Promise.all(jobs);
}
async function addIndex(env, code){ const idx = JSON.parse(await env.WUHO.get('al:index') || '[]'); if(!idx.includes(code)){ idx.push(code); await env.WUHO.put('al:index', JSON.stringify(idx.slice(-500))) } }

/* 웹훅: 봇 메시지를 바로 받아요 (서버 주소로 첫 요청이 올 때 자동 등록) */
async function ensureWebhook(env, origin){
  if(!env.TG_TOKEN) return;
  return memo('wh:' + origin, 6 * 36e5, async () => { const sec = (await hash(env.TG_TOKEN)).slice(0, 32);
    const r = await tg(env, 'setWebhook', { url: origin + '/tg/hook', secret_token: sec, allowed_updates: ['message'] }); return r.ok });
}

/* ---------- 가격·캔들·펀딩 ---------- */
const BN_BLOCK = { at: 0 };
const okxId = sym => sym.replace(/USDT$/, '') + '-USDT-SWAP';
async function prices(need){
  const px = {};
  const wantF = need.some(a => a.m === 'futures'), wantS = need.some(a => a.m === 'spot');
  if(wantF){
    let ok = false;
    if(Date.now() - BN_BLOCK.at > 6e5){ try{ (await getJ('https://fapi.binance.com/fapi/v2/ticker/price')).forEach(x => px['f:' + x.symbol] = +x.price); ok = true }catch(e){ BN_BLOCK.at = Date.now() } }
    if(!ok){
      try{ (await getJ('https://www.okx.com/api/v5/market/tickers?instType=SWAP')).data.forEach(x => { const m = x.instId.match(/^(.+)-USDT-SWAP$/); if(m) px['f:' + m[1] + 'USDT'] = +x.last }) }catch(e2){}
      try{ (await getJ('https://api.bybit.com/v5/market/tickers?category=linear')).result.list.forEach(x => { if(px['f:' + x.symbol] == null) px['f:' + x.symbol] = +x.lastPrice }) }catch(e3){}
    }
  }
  if(wantS){ try{ (await getJ('https://data-api.binance.vision/api/v3/ticker/price')).forEach(x => px['s:' + x.symbol] = +x.price) }catch(e){} }
  /* 하이퍼리퀴드: HL 종목 + 바이낸스 주식·원자재처럼 다른 곳에 없는 종목의 대체 가격 */
  const hl = need.flatMap(a => [a.m === 'hl' ? a.sym : null, a.alt || null]).filter(Boolean);
  const dexes = [...new Set(hl.map(s => s.includes(':') ? s.split(':')[0] : ''))];
  await Promise.all(dexes.map(async dex => { try{
    const d = await getJ('https://api.hyperliquid.xyz/info', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(dex ? { type: 'allMids', dex } : { type: 'allMids' }) });
    Object.entries(d).forEach(([k, v]) => px['h:' + k] = +v) }catch(e){} }));
  return px;
}
const priceOf = (px, a) => { const p = px[(a.m === 'hl' ? 'h:' : a.m === 'spot' ? 's:' : 'f:') + a.sym]; return p != null ? p : a.alt ? px['h:' + a.alt] : undefined };

/* 1분봉 [{t,c,q}] 오래된 것부터 */
async function klines(a, n){
  const hlK = async sym => { const d = await getJ('https://api.hyperliquid.xyz/info', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'candleSnapshot', req: { coin: sym, interval: '1m', startTime: Date.now() - (n + 2) * 6e4, endTime: Date.now() } }) });
    return d.map(k => ({ t: k.t, c: +k.c, q: +k.v * +k.c })) };
  if(a.m === 'hl') return hlK(a.sym);
  if(a.m === 'spot'){ const d = await getJ(`https://data-api.binance.vision/api/v3/klines?symbol=${a.sym}&interval=1m&limit=${n}`); return d.map(k => ({ t: k[0], c: +k[4], q: +k[7] })) }
  if(Date.now() - BN_BLOCK.at > 6e5){ try{ const d = await getJ(`https://fapi.binance.com/fapi/v1/klines?symbol=${a.sym}&interval=1m&limit=${n}`); return d.map(k => ({ t: k[0], c: +k[4], q: +k[7] })) }catch(e){ BN_BLOCK.at = Date.now() } }
  try{ const d = await getJ(`https://www.okx.com/api/v5/market/candles?instId=${okxId(a.sym)}&bar=1m&limit=${Math.min(n, 300)}`); if(d.data && d.data.length) return d.data.map(k => ({ t: +k[0], c: +k[4], q: +k[7] })).reverse() }catch(e){}
  if(a.alt) return hlK(a.alt);
  throw new Error('캔들 없음');
}
/* 펀딩비 % (8시간 기준으로 맞춰요. 하이퍼리퀴드는 1시간 단위라 ×8) */
async function fundings(need){
  const out = {};
  if(need.some(a => a.m === 'futures')){
    try{ if(Date.now() - BN_BLOCK.at < 6e5) throw 0; (await getJ('https://fapi.binance.com/fapi/v1/premiumIndex')).forEach(x => out['f:' + x.symbol] = +x.lastFundingRate * 100) }
    catch(e){ await Promise.all(need.filter(a => a.m === 'futures').map(async a => { try{ const d = await getJ('https://www.okx.com/api/v5/public/funding-rate?instId=' + okxId(a.sym)); out['f:' + a.sym] = +d.data[0].fundingRate * 100 }catch(e2){} })) }
  }
  const hl = need.flatMap(a => [a.m === 'hl' ? a.sym : null, a.alt || null]).filter(Boolean), dexes = [...new Set(hl.map(s => s.includes(':') ? s.split(':')[0] : ''))];
  await Promise.all(dexes.map(async dex => { try{
    const [meta, ctx] = await getJ('https://api.hyperliquid.xyz/info', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(dex ? { type: 'metaAndAssetCtxs', dex } : { type: 'metaAndAssetCtxs' }) });
    meta.universe.forEach((u, i) => { if(ctx[i]) out['h:' + u.name] = +ctx[i].funding * 100 * 8 }) }catch(e){} }));
  return out;
}
const fundOf = (fd, a) => { const v = fd[(a.m === 'hl' ? 'h:' : 'f:') + a.sym]; return v != null ? v : a.alt ? fd['h:' + a.alt] : undefined };

/* ---------- 알림 확인 ---------- */
const COOL = { move: 30 * 6e4, vol: 30 * 6e4, fund: 4 * 36e5 };
const WIN = w => [5, 15, 60, 240].includes(+w) ? +w : 15;
function describe(a){
  if(a.kind === 'move') return `${WIN(a.win)}분 ${a.dir === 'up' ? '+' : a.dir === 'dn' ? '-' : '±'}${a.pct}% 변동`;
  if(a.kind === 'fund') return `펀딩비 ${a.dir === 'dn' ? '≤ -' : a.dir === 'up' ? '≥ ' : '절댓값 ≥ '}${a.lv}%`;
  if(a.kind === 'vol') return `5분 거래대금 ${a.x}배 급증`;
  return `${fmt(a.lv)} ${a.dir === 'up' ? '위로 돌파' : '아래로 이탈'}`;
}
async function checkAlerts(env, recs){
  const all = recs.flatMap(([, r]) => r.list), now = Date.now();
  const live = (r, a) => !(COOL[a.kind] && (r.cool || {})[a.id] && now - r.cool[a.id] < COOL[a.kind]);
  const need = recs.flatMap(([, r]) => r.list.filter(a => live(r, a)));
  if(!need.length) return;
  const px = need.some(a => a.kind === 'price') ? await prices(need.filter(a => a.kind === 'price')) : {};
  const fd = need.some(a => a.kind === 'fund') ? await fundings(need.filter(a => a.kind === 'fund')) : {};
  /* 변동률·거래대금은 종목마다 캔들을 한 번만 받아요 (최대 30종목) */
  const KS = {}, kneed = [...new Map(need.filter(a => a.kind === 'move' || a.kind === 'vol').map(a => [a.m + a.sym, a])).values()].slice(0, 30);
  await Promise.all(kneed.map(async a => { try{ KS[a.m + a.sym] = await klines(a, 245) }catch(e){} }));
  for(const [code, r] of recs){
    const fired = [];
    for(const a of r.list){ if(!live(r, a)) continue; let hit = false, info = '';
      if(a.kind === 'price'){ const p = priceOf(px, a); if(p == null) continue; hit = a.dir === 'up' ? p >= a.lv : p <= a.lv; info = `지금 ${fmt(p)}` }
      else if(a.kind === 'fund'){ const f = fundOf(fd, a); if(f == null) continue; hit = a.dir === 'up' ? f >= a.lv : a.dir === 'dn' ? f <= -a.lv : Math.abs(f) >= a.lv; info = `지금 펀딩비 ${f.toFixed(4)}%` }
      else { const k = KS[a.m + a.sym]; if(!k || k.length < 20) continue; const last = k[k.length - 1];
        if(a.kind === 'move'){ const w = WIN(a.win), base = k[Math.max(0, k.length - 1 - w)].c, ch = (last.c / base - 1) * 100;
          hit = a.dir === 'up' ? ch >= a.pct : a.dir === 'dn' ? ch <= -a.pct : Math.abs(ch) >= a.pct; info = `${w}분 ${pct(ch)} · 지금 ${fmt(last.c)}` }
        else { const sum = (i, j) => k.slice(i, j).reduce((s, x) => s + x.q, 0), n = k.length, cur = sum(n - 5, n), prev = sum(Math.max(0, n - 65), n - 5) / 12;
          hit = prev > 0 && cur >= prev * (+a.x || 3); info = `5분 거래대금 ${(cur / prev).toFixed(1)}배 · 지금 ${fmt(last.c)}` } }
      if(hit) fired.push([a, info]);
    }
    if(!fired.length) continue;
    r.cool = r.cool || {}; r.done = r.done || []; r.hist = r.hist || [];
    for(const [a, info] of fired){
      if(a.kind === 'price') r.done.push(a.id); else r.cool[a.id] = now;
      r.hist.unshift({ id: a.id, sym: a.sym, m: a.m, name: a.name || a.sym, text: describe(a), info, t: now });
      await tell(env, [code, r], `🔔 ${a.name || a.sym} ${describe(a)}\n${info}${a.note ? '\n' + a.note : ''}`, chartBtn(env, a));
    }
    r.list = r.list.filter(a => !(a.kind === 'price' && r.done.includes(a.id)));
    r.done = r.done.slice(-300); r.hist = r.hist.slice(0, 40);
    await putRec(env, code, r);
  }
}

/* ---------- 업비트 상장 공지·★★★ 뉴스 보내기 ---------- */
const UPBIT_HOT = /디지털 자산 추가|마켓 추가|신규 거래지원|거래지원 종료|유의 종목|투자유의|상장/;
const BIG = /SEC\b|FOMC|금리\s?(인상|인하|동결)|rate (cut|hike)|ETF\s?(승인|거부|approv|reject)|해킹|hack|exploit|폭락|폭등|급락|급등|crash|plunge|surge|사상\s?최고|역대\s?최고|all-time high|record high|파산|bankrupt|트럼프|Trump|CPI|비상|emergency|전쟁|war\b|속보|BREAKING|JUST IN/i;
const FEEDS = [['CoinDesk', 'https://www.coindesk.com/arc/outboundfeeds/rss/'], ['Cointelegraph', 'https://cointelegraph.com/rss'], ['토큰포스트', 'https://www.tokenpost.kr/rss'], ['블록미디어', 'https://www.blockmedia.co.kr/feed']];
const unx = s => String(s || '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
async function rssItems(){
  const out = [];
  await Promise.all(FEEDS.map(async ([src, u]) => { try{ const r = await fetch(u, { headers: UA }); if(!r.ok) return; const x = (await r.text()).slice(0, 200000);
    for(const m of x.matchAll(/<item[\s>][\s\S]*?<\/item>/g)){
      const it = m[0], g = t => (it.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`)) || [])[1];
      out.push({ src, title: unx(g('title')), link: unx(g('link')), t: Date.parse(unx(g('pubDate'))) || 0 }) } }catch(e){} }));
  return out;
}
async function pushFeeds(env, recs){
  const chats = recs.filter(([, r]) => reach(r)), minute = Math.floor(Date.now() / 6e4);
  if(!chats.length) return;
  const wantUp = chats.filter(([, r]) => (r.opt || {}).upbit !== false), wantNews = chats.filter(([, r]) => (r.opt || {}).news !== false);
  if(wantUp.length){ try{
    const L = await NOTICE.upbit(), lastRaw = await env.WUHO.get('nt:upbit'), last = +(lastRaw || 0), top = Math.max(0, ...L.map(x => x.id || 0));
    if(top > last){
      if(lastRaw) for(const x of L.filter(x => x.id > last && UPBIT_HOT.test(x.title)).reverse())
        for(const cr of wantUp) await tell(env, cr, `📢 업비트 공지\n${x.title}`, { reply_markup: { inline_keyboard: [[{ text: '공지 보기', url: x.link }]] } });
      await env.WUHO.put('nt:upbit', String(top));
    } }catch(e){} }
  if(wantNews.length && minute % 3 === 0){ try{
    const items = (await rssItems()).filter(x => x.title && BIG.test(x.title) && Date.now() - x.t < 40 * 6e4);
    const seenRaw = await env.WUHO.get('nw:seen'), seen = JSON.parse(seenRaw || '[]'), fresh = items.filter(x => !seen.includes(x.title.slice(0, 40)));
    if(fresh.length){
      if(seenRaw) for(const x of fresh.slice(0, 5)) for(const cr of wantNews) await tell(env, cr, `★★★ ${x.src}\n${x.title}`, x.link ? { reply_markup: { inline_keyboard: [[{ text: '기사 보기', url: x.link }]] } } : {});
      await env.WUHO.put('nw:seen', JSON.stringify([...fresh.map(x => x.title.slice(0, 40)), ...seen].slice(0, 300)));
    } }catch(e){} }
}

/* ---------- 주간 복기: 동기화로 올라온 매매 일지(lc_journal)로 지난 7일을 요약해요 ---------- */
async function journalOf(env, code){ try{ const s = JSON.parse(await env.WUHO.get('sy:' + code) || 'null'); return JSON.parse((s && s.data && s.data.lc_journal) || '[]') }catch(e){ return [] } }
function weekText(list, days = 7){
  const since = Date.now() - days * 864e5, C = list.filter(r => r.status === 'closed' && r.entry && r.exit && (r.closeAt || r.openAt || r.at || 0) >= since).map(r => {
    const d = r.side === 'short' ? -1 : 1, pct = (r.exit - r.entry) / r.entry * d * 100, R = r.stop && r.stop !== r.entry ? (r.exit - r.entry) * d / Math.abs(r.entry - r.stop) : null;
    return { r, pct, R, usd: r.size ? r.size * pct / 100 : null } });
  const open = list.filter(r => r.status === 'open').length;
  if(!C.length) return `📒 지난 ${days}일 매매 복기\n끝난 매매가 없어요.${open ? `\n진행 중인 기록 ${open}개` : ''}`;
  const avg = a => a.reduce((s, x) => s + x, 0) / a.length, f2 = v => (v > 0 ? '+' : '') + v.toFixed(2);
  const W = C.filter(x => x.pct > 0), Rs = C.filter(x => x.R != null), allR = Rs.length === C.length;
  const score = x => allR ? x.R : x.pct, unit = allR ? 'R' : '%';
  const usd = C.some(x => x.usd != null) ? C.reduce((s, x) => s + (x.usd || 0), 0) : null;
  const best = [...C].sort((a, b) => score(b) - score(a))[0], worst = [...C].sort((a, b) => score(a) - score(b))[0];
  const grp = key => { const m = {}; C.forEach(x => [].concat(key(x.r) || []).forEach(k => { (m[k] = m[k] || []).push(x) })); return Object.entries(m).map(([k, l]) => ({ k, n: l.length, v: avg(l.map(score)) })) };
  const rs = grp(r => r.reasons).filter(g => g.n >= 2).sort((a, b) => b.v - a.v), mk = grp(r => r.mistakes).sort((a, b) => b.n - a.n);
  const nm = x => (x.r.sym || '').replace(/USDT$/, '') + ' ' + (x.r.side === 'short' ? '숏' : '롱');
  const L = [`📒 지난 ${days}일 매매 복기`, `끝난 매매 ${C.length}개 · 승률 ${(W.length / C.length * 100).toFixed(0)}% (${W.length}승 ${C.length - W.length}패)`,
    `평균 ${f2(avg(C.map(score)))}${unit}${Rs.length ? ` · 합계 ${f2(Rs.reduce((s, x) => s + x.R, 0))}R` : ''}${usd != null ? ` · 손익 ${usd >= 0 ? '+' : '-'}$${Math.abs(usd).toFixed(1)}` : ''}`,
    `가장 좋았던 매매: ${nm(best)} ${f2(score(best))}${unit}`, `가장 아팠던 매매: ${nm(worst)} ${f2(score(worst))}${unit}`];
  if(rs.length && rs[0].v > 0) L.push(`👍 잘 된 근거: ${rs[0].k} (${rs[0].n}번, 평균 ${f2(rs[0].v)}${unit})`);
  if(rs.length > 1 && rs[rs.length - 1].v < 0) L.push(`👎 손해 본 근거: ${rs[rs.length - 1].k} (${rs[rs.length - 1].n}번, 평균 ${f2(rs[rs.length - 1].v)}${unit})`);
  if(mk.length) L.push(`⚠️ 반복된 실수: ${mk[0].k} ${mk[0].n}번 (그때 평균 ${f2(mk[0].v)}${unit})`);
  if(open) L.push(`진행 중인 기록 ${open}개`);
  return L.join('\n');
}
async function weekly(env, recs){
  const k = new Date(Date.now() + 9 * 36e5); if(k.getUTCDay() !== 1 || k.getUTCHours() < 9) return;   /* 한국 시간 월요일 9시 이후 한 번 */
  const wk = k.toISOString().slice(0, 10);
  for(const [code, r] of recs){ if((r.opt || {}).weekly === false) continue;
    const key = 'wk:' + code; if(await env.WUHO.get(key) === wk) continue; await env.WUHO.put(key, wk, { expirationTtl: 8 * 864e2 });
    const list = await journalOf(env, code); if(!list.length) continue;
    await tell(env, [code, r], weekText(list), { reply_markup: { inline_keyboard: [[{ text: '📒 일지 열기', url: SITE(env) + '/?panel=journal' }]] } }) }
}

/* ---------- 경제 일정 ---------- */
const CAL_SRC = ['https://nfs.faireconomy.media/ff_calendar_thisweek.json', 'https://nfs.faireconomy.media/ff_calendar_nextweek.json'];
async function calendar(env){
  const c = JSON.parse(await env.WUHO.get('cal') || 'null'); if(c && Date.now() - c.at < 36e5) return c;
  const rows = []; for(const u of CAL_SRC){ try{ rows.push(...await getJ(u)) }catch(e){} }
  if(!rows.length) return c || { at: 0, list: [] };
  const list = rows.filter(x => x.country === 'USD' && ['High', 'Medium', 'Holiday'].includes(x.impact)).map(x => ({ country: x.country, date: x.date, title: x.title, impact: x.impact, forecast: x.forecast || '', previous: x.previous || '', actual: x.actual || '' }));
  const d = { at: Date.now(), list }; await env.WUHO.put('cal', JSON.stringify(d)); return d;
}
async function calAlerts(env, recs){
  const want = recs.filter(([, r]) => (r.opt || {}).cal !== false); if(!want.length) return;
  const { list } = await calendar(env), now = Date.now();
  const soon = list.filter(x => x.impact === 'High' && Date.parse(x.date) - now <= 30 * 6e4 && Date.parse(x.date) - now > 20 * 6e4); if(!soon.length) return;
  const seen = JSON.parse(await env.WUHO.get('cl:seen') || '[]'), fresh = soon.filter(x => !seen.includes(x.date + x.title)); if(!fresh.length) return;
  await env.WUHO.put('cl:seen', JSON.stringify([...fresh.map(x => x.date + x.title), ...seen].slice(0, 100)));
  const kst = ms => new Date(ms + 9 * 36e5).toISOString().slice(11, 16);
  const txt = '⏰ 30분 뒤 미국 경제 발표\n' + fresh.map(x => `· ${kst(Date.parse(x.date))} ${x.title}${x.forecast ? ` (예상 ${x.forecast}, 이전 ${x.previous || '-'})` : ''}`).join('\n') + '\n변동성이 커질 수 있어요.';
  for(const cr of want) await tell(env, cr, txt);
}

/* ---------- 봇 메시지 ---------- */
const HELP = '쓸 수 있는 명령어\n/btc, /eth 처럼 종목 이름: 지금 가격\n/list: 걸어 둔 알림\n/upbit on|off: 업비트 상장 공지 받기\n/news on|off: ★★★ 뉴스 받기\n/week: 지난 7일 매매 일지 복기\n/weekly on|off: 월요일 아침 주간 복기 받기\n/cal on|off: 큰 경제 발표 30분 전 알림\n/tb on|off: 추세 돌파 v4 신호 (일봉 34코인의 매수·익절·손절·청산)\n/help: 이 안내';
async function onMessage(env, msg){
  if(!msg || !msg.text) return; const chat = msg.chat.id, t = msg.text.trim();
  let m = t.match(/^\/start\s+([A-Za-z2-9]{10})$/);
  if(m){ const code = m[1].toUpperCase(); if(!(await env.WUHO.get('sy:' + code))) return say(env, chat, '없는 코드예요. 사이트의 텔레그램 연결 버튼으로 다시 들어와 주세요.');
    const r = await rec(env, code); r.chat = chat; r.list = r.list || []; await putRec(env, code, r); await addIndex(env, code); await env.WUHO.put('ch:' + chat, code);
    return say(env, chat, `우호 차트와 연결됐어요 ✅\n차트에 그은 알림선과 알림 목록의 조건이 닿으면 여기로 알려드릴게요.\n\n${HELP}`) }
  if(/^\/start/.test(t)) return say(env, chat, '사이트의 "텔레그램 연결하기" 버튼으로 들어오면 자동으로 연결돼요.');
  const code = await env.WUHO.get('ch:' + chat);
  if(/^\/help/.test(t)) return say(env, chat, HELP);
  if(/^\/list/.test(t)){ if(!code) return say(env, chat, '아직 연결되지 않았어요.'); const r = await rec(env, code), L = r.list || [];
    return say(env, chat, L.length ? '🔔 걸어 둔 알림 ' + L.length + '개\n' + L.slice(0, 40).map(a => `· ${a.name || a.sym} ${describe(a)}`).join('\n') : '걸어 둔 알림이 없어요.') }
  if(/^\/week$/i.test(t)){ if(!code) return say(env, chat, '아직 연결되지 않았어요.'); const list = await journalOf(env, code);
    return say(env, chat, list.length ? weekText(list) : '서버에 올라온 매매 일지가 없어요. 사이트의 서버 설정에서 자동 동기화를 켜 주세요.') }
  m = t.match(/^\/(upbit|news|weekly|cal|tb)\s*(on|off)?$/i);
  if(m){ if(!code) return say(env, chat, '아직 연결되지 않았어요.'); const r = await rec(env, code); r.opt = r.opt || {}; const k = m[1].toLowerCase(), v = (m[2] || 'on').toLowerCase() === 'on';
    r.opt[k] = v; await putRec(env, code, r); return say(env, chat, `${k === 'upbit' ? '업비트 상장 공지' : k === 'news' ? '★★★ 뉴스' : k === 'cal' ? '경제 발표 30분 전' : k === 'tb' ? '추세 돌파 신호(일봉 34코인)' : '월요일 주간 복기'} 알림을 ${v ? '켰어요' : '껐어요'}`) }
  m = t.match(/^\/?([A-Za-z0-9]{2,12})$/);
  if(m){ const b = m[1].toUpperCase(), f = { sym: b + 'USDT', m: 'futures', alt: 'xyz:' + b }, h = { sym: b, m: 'hl' };
    const px = await prices([f, h]); const p = priceOf(px, f) ?? px['h:' + b];
    return say(env, chat, p != null ? `${b} ${fmt(p)}` : `${b} 가격을 못 찾았어요`, p != null ? chartBtn(env, px['f:' + f.sym] != null ? f : px['h:' + b] != null ? h : { sym: f.alt, m: 'hl' }) : {}) }
}
/* 웹훅을 아직 못 쓸 때를 위한 대체 경로 */
async function pollUpdates(env){
  const off = +(await env.WUHO.get('tg:off') || 0);
  const up = await tg(env, 'getUpdates', { offset: off + 1, timeout: 0, allowed_updates: ['message'] }).catch(() => null);
  if(!up || !up.ok || !up.result.length) return; let last = off;
  for(const u of up.result){ last = Math.max(last, u.update_id); await onMessage(env, u.message) }
  await env.WUHO.put('tg:off', String(last));
}

/* ---------- 7) 추세 돌파 v5 신호 (일봉 · 34코인) ----------
   사이트의 "① 매매 관리 · 추세 돌파 v5" 지표와 같은 규칙을 기본값으로 돌려요: 20봉 고점 돌파 → 다음 봉 시가 매수, 손절 2×ATR(20),
   BTC가 100일 평균 아래에서 나온 돌파는 건너뛰고 계속 기다림, 1차 익절 5R에 33% 뒤 손절을 본절로, 10봉 저점 아래 마감하면 청산.
   1분에 6코인씩 돌아가며 확인해요 (한 코인은 6분에 한 번). 같은 일은 한 번만 알려요. */
const TB_COINS = ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'BNB', '1000PEPE', 'NEAR', 'ENA', 'LINK', 'ADA', 'SUI', 'UNI', 'XMR', 'AVAX', 'AAVE', 'BCH', 'TAO', 'WLD', 'ZEC', 'LTC', 'TRX', 'XLM', 'ETC', 'DOT', 'FIL', 'HBAR', '1000SHIB', 'ICP', 'INJ', 'OP', 'APT', 'QNT', 'QTUM'];
const TBP = { n: 20, x: 10, k: 2, maN: 100, tp1r: 5, tp1p: 0.33, tp2r: 10, fee: 0.12, maxW: 12 };   /* maxW: 손절 폭(ATR 2배 ÷ 종가)이 12% 이상인 돌파는 건너뛰고 계속 기다려요 (사이트 지표와 같은 기본값) */
/* c: [{t(초), o, h, l, c}] 오래된 것부터, up: { 날짜 번호: BTC가 평균 위인지 } */
function tbCalc(c, up){
  const n = c.length, P = TBP, tr = c.map((b, i) => i === 0 ? b.h - b.l : Math.max(b.h - b.l, Math.abs(b.h - c[i - 1].c), Math.abs(b.l - c[i - 1].c))), a = new Array(n).fill(null);
  { let s = 0; for(let i = 0; i < n; i++){ s += tr[i]; if(i >= 20) s -= tr[i - 20]; if(i >= 19) a[i] = s / 20 } }
  const mOk = i => { const x = up ? up[Math.floor(c[i].t / 86400)] : null; return x == null ? true : x };
  let S = 0, e = null, sp = null, rk = null, rem = 1, real = 0, tk = 0, eBar = 0, tpBar = -1, last = null, w = null; const skip = false;
  for(let i = 0; i < n; i++){ const b = c[i]; let H = null, L = null;
    if(i >= P.n){ H = -Infinity; for(let k = i - P.n; k < i; k++) H = Math.max(H, c[k].h) } if(i >= P.x){ L = Infinity; for(let k = i - P.x; k < i; k++) L = Math.min(L, c[k].l) }
    if(S === 1){ e = b.o; sp = e - rk; S = 2; rem = 1; real = 0; tk = 0; eBar = i; tpBar = -1 }
    if(S === 2){ let ex = null, kind = 0;
      if(b.l <= sp){ ex = Math.min(sp, b.o); kind = 1 }
      else { if(tk === 0 && b.h >= e + P.tp1r * rk){ const p1 = Math.max(e + P.tp1r * rk, b.o), f = Math.min(P.tp1p, rem); real += f * (p1 - e) / rk; rem -= f; tk = 1; tpBar = i; sp = Math.max(sp, e) }
        if(tk === 1 && b.h >= e + P.tp2r * rk) tk = 2;
        if(rem <= 0.0001){ ex = b.c; kind = 3 } else if(L != null && b.c < L){ ex = b.c; kind = 2 } }
      if(kind){ real += rem * (ex - e) / rk; S = 0; if(!skip) last = { i0: eBar, i1: i, e, kind, real, net: real - P.fee / 100 * e / rk } } }
    else if(S === 0 && H != null && b.c > H && a[i] != null && mOk(i) && !(P.maxW > 0 && 2 * a[i] / b.c * 100 >= P.maxW)){ S = 1; rk = P.k * a[i]; w = 2 * a[i] / b.c * 100 } }
  return { S, skip, e, sp, rk, tk, eBar, tpBar, last, n, w };
}
/* 지금 알릴 일: 이번 봉 시가에 확정된 진입, 방금(이번 봉·직전 봉) 닿은 1차 익절과 손절, 직전 봉 마감으로 확정된 청산 */
function tbEvents(sym, c, st){
  const ev = [], n = st.n, nm = sym.replace(/USDT$/, '').replace(/^1000/, ''), R = x => (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(2) + 'R';
  if(st.S === 2 && !st.skip){
    if(st.eBar === n - 1) ev.push({ key: `${sym}:${c[st.eBar].t}:in`, sym, text: `🟢 ${nm} 추세 돌파 매수 신호 확정${st.w != null && st.w < 8 ? ' ★' : ''} (일봉)\n이번 봉 시가 ${fmt(st.e)} 진입 · 손절 ${fmt(st.sp)} · 1차 익절 ${fmt(st.e + TBP.tp1r * st.rk)}${st.w != null ? `\n손절 폭 ${st.w.toFixed(1)}% = ${st.w < 8 ? 'A급 ★' : st.w < 12 ? 'B급' : 'C급'}` : ''}` });
    if(st.tk >= 1 && st.tpBar >= n - 2) ev.push({ key: `${sym}:${c[st.eBar].t}:tp1`, sym, text: `🎯 ${nm} 1차 익절 자리 도달 (일봉)\n진입 ${fmt(st.e)} · 33% 익절 뒤 손절을 본절 ${fmt(st.sp)}로` }) }
  const t = st.last; if(t && ((t.kind === 1 && t.i1 >= n - 2) || (t.kind !== 1 && t.i1 === n - 2)))
    ev.push({ key: `${sym}:${c[t.i0].t}:out`, sym, text: `${t.kind === 1 ? (t.net >= 0 ? '⚪ ' + nm + ' 손절선에서 정리' : '🔴 ' + nm + ' 손절') : '🟠 ' + nm + ' 청산선 아래로 마감, 청산'} (일봉)\n규칙상 결과 ${R(t.net)} (수수료 ${TBP.fee}% 뺌)` });
  return ev;
}
const dayK = async (sym, n) => { let d = null;
  if(Date.now() - BN_BLOCK.at > 6e5){ try{ d = await getJ(`https://fapi.binance.com/fapi/v1/klines?symbol=${sym}&interval=1d&limit=${n}`) }catch(e){ BN_BLOCK.at = Date.now() } }
  if(!d && !/^1000/.test(sym)) d = await getJ(`https://data-api.binance.vision/api/v3/klines?symbol=${sym}&interval=1d&limit=${n}`);
  if(!d) throw new Error('no data'); return d.map(k => ({ t: Math.floor(k[0] / 1000), o: +k[1], h: +k[2], l: +k[3], c: +k[4] })) };
const btcUp = () => memo('tb:btc', 6e5, async () => { const r = await dayK('BTCUSDT', 520), up = {}; let s = 0;
  r.forEach((b, i) => { s += b.c; if(i >= TBP.maN) s -= r[i - TBP.maN].c; if(i >= TBP.maN - 1) up[Math.floor(b.t / 86400)] = b.c > s / TBP.maN }); return up });
async function tbAlerts(env, recs){
  const want = recs.filter(([, r]) => (r.opt || {}).tb === true); if(!want.length) return;
  const g = Math.floor(Date.now() / 6e4) % 6, coins = TB_COINS.filter((_, i) => i % 6 === g), up = await btcUp().catch(() => null), found = [];
  await Promise.all(coins.map(async b => { try{ const sym = b + 'USDT', c = await dayK(sym, 400); if(c.length > 25) found.push(...tbEvents(sym, c, tbCalc(c, up))) }catch(e){} }));
  if(!found.length) return;
  const seen = JSON.parse(await env.WUHO.get('tb:seen') || '[]'), fresh = found.filter(x => !seen.includes(x.key)); if(!fresh.length) return;
  await env.WUHO.put('tb:seen', JSON.stringify([...fresh.map(x => x.key), ...seen].slice(0, 400)));
  for(const x of fresh) await Promise.all(want.map(cr => tell(env, cr, x.text, chartBtn(env, { sym: x.sym, m: 'futures' }))));
}

/* ---------- 8) 박스 스윕 실패 숏 (15분봉) ----------
   사이트의 "박스 스윕 실패 숏" 지표 기본값과 같은 규칙: 48봉 박스 하단 스윕(깊이 박스 높이 0.5배 안) → 3봉 안 종가 복귀 →
   12봉 안 종가가 스윕 저점 아래 마감 = 숏. 손절 = 스윕 이후 최고가 + ATR(14)×0.25, 목표 3R, 144봉 시간 청산.
   v2: 주말(UTC 토·일)에 마감된 봉의 신호는 진입하지 않아요 (사이트 지표 v2 기본값과 같음, 한국 시간 토 09:00 ~ 월 09:00 전).
   15분봉이 마감된 직후 1분에 주요 20코인을 한 번에 확인해요. 같은 신호는 한 번만 알려요. */
const BS_COINS = ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'ADA', 'AVAX', 'LINK', 'BNB', 'LTC', 'SUI', 'NEAR', 'AAVE', 'UNI', 'TRX', 'BCH', 'ZEC', 'ENA', 'HYPE', 'INJ'];
const BSP = { bl: 48, minH: 1, maxH: 8, dev: 0.5, recl: 3, fail: 12, stopAtr: 0.25, rr: 3, hold: 3, wk: true };
const bsWk = t => { const d = new Date(t * 1000).getUTCDay(); return d === 0 || d === 6 };   /* 봉이 마감되는 시각의 UTC 요일이 토·일 */
function bsCalc(c){
  const n = c.length, P = BSP, end = n - 2, atr = new Array(n).fill(null); let r = null, s0 = 0;
  for(let i = 0; i < n; i++){ const b = c[i], tr = i === 0 ? b.h - b.l : Math.max(b.h - b.l, Math.abs(b.h - c[i - 1].c), Math.abs(b.l - c[i - 1].c)); if(r == null){ s0 += tr; if(i === 13){ r = s0 / 14; atr[i] = r } } else { r = (r * 13 + tr) / 14; atr[i] = r } }
  let ph = 0, aTop = 0, aBot = 0, ext = 0, hi = 0, aBar = 0, rBar = 0, pos = null, last = null;
  for(let i = P.bl; i <= end; i++){ const b = c[i];
    if(pos){ let x = null; if(i > pos.i){ if(b.h >= pos.stp) x = pos.stp; else if(b.l <= pos.tgt) x = pos.tgt } if(x == null && i - pos.i >= P.bl * P.hold) x = b.c; if(x != null) pos = null }
    let sig = false;
    if(ph === 1){ ext = Math.min(ext, b.l); hi = Math.max(hi, b.h); if(ext < aBot - P.dev * (aTop - aBot) || i - aBar >= P.recl) ph = 0; else if(b.c > aBot){ ph = 2; rBar = i } }
    else if(ph === 2){ hi = Math.max(hi, b.h); if(b.c < ext){ sig = true; ph = 0 } else if(i - rBar > P.fail || b.c > aTop) ph = 0 }
    if(ph === 0 && !sig && !pos){ let t = -Infinity, d = Infinity; for(let k = i - P.bl; k < i; k++){ t = Math.max(t, c[k].h); d = Math.min(d, c[k].l) } const bh = t - d, hp = bh / d * 100;
      if(hp >= P.minH && hp <= P.maxH && b.l < d && b.l >= d - P.dev * bh){ ph = 1; aTop = t; aBot = d; ext = b.l; hi = b.h; aBar = i; if(b.c > d){ ph = 2; rBar = i } } }
    if(sig && !pos && atr[i] != null && !(P.wk && bsWk(b.t + 900))){ const st = hi + P.stopAtr * atr[i], rk = st - b.c; if(rk > 0){ pos = { i, e: b.c, stp: st, tgt: b.c - P.rr * rk }; last = pos } } }
  return last && last.i === end ? last : null;
}
const k15 = async sym => { let d = null;
  if(Date.now() - BN_BLOCK.at > 6e5){ try{ d = await getJ(`https://fapi.binance.com/fapi/v1/klines?symbol=${sym}&interval=15m&limit=400`) }catch(e){ BN_BLOCK.at = Date.now() } }
  if(!d) d = await getJ(`https://data-api.binance.vision/api/v3/klines?symbol=${sym}&interval=15m&limit=400`);
  return d.map(k => ({ t: Math.floor(k[0] / 1000), o: +k[1], h: +k[2], l: +k[3], c: +k[4] })) };
async function bsAlerts(env, recs){
  const want = recs.filter(([, r]) => (r.opt || {}).bs === true); if(!want.length) return;
  if(new Date().getUTCMinutes() % 15 !== 1) return;
  const found = [];
  await Promise.all(BS_COINS.map(async b => { try{ const sym = b + 'USDT', c = await k15(sym); if(c.length < 120) return; const x = bsCalc(c); if(!x) return;
    found.push({ key: `bs:${sym}:${c[x.i].t}`, sym, text: `🔻 ${b} 박스 스윕 실패 숏 (15분봉)\n진입 ${fmt(x.e)} · 손절 ${fmt(x.stp)} · 목표 ${fmt(x.tgt)} (3R)` }) }catch(e){} }));
  if(!found.length) return;
  const seen = JSON.parse(await env.WUHO.get('bs:seen') || '[]'), fresh = found.filter(x => !seen.includes(x.key)); if(!fresh.length) return;
  await env.WUHO.put('bs:seen', JSON.stringify([...fresh.map(x => x.key), ...seen].slice(0, 400)));
  for(const x of fresh) await Promise.all(want.map(cr => tell(env, cr, x.text, chartBtn(env, { sym: x.sym, m: 'futures' }))));
}

async function cron(env){
  if(!env.WUHO) return;
  if(env.TG_TOKEN) await pollUpdates(env);
  const idx = JSON.parse(await env.WUHO.get('al:index') || '[]'); if(!idx.length) return;
  /* 텔레그램(chat)이나 웹 푸시 구독(wp:코드)이 있는 코드만 */
  const recs = (await Promise.all(idx.map(async c => { const [a, w] = await Promise.all([env.WUHO.get('al:' + c), env.WUHO.get('wp:' + c)]);
    const r = JSON.parse(a || 'null') || {}; try{ r.wp = JSON.parse(w || '[]') }catch(e){ r.wp = [] } return [c, r] }))).filter(([, r]) => reach(r));
  if(!recs.length) return;
  recs.forEach(([, r]) => r.list = r.list || []);
  await Promise.allSettled([checkAlerts(env, recs.filter(([, r]) => r.list.length)), pushFeeds(env, recs), weekly(env, recs), calAlerts(env, recs), tbAlerts(env, recs), bsAlerts(env, recs)]);
  for(const [code, r] of recs) if(r._wpDirty) await wpSave(env, code, r).catch(() => {});
}

/* ---------- 10) X 계정 글 ----------
   예전 공개 미러(nitter.net·xcancel)는 막혔고, RSS 변환 서비스는 X 주소면 오래된 사본만 돌려줘요.
   그래서 RSS를 열어 둔 공개 니터 인스턴스에서 서버가 직접 받아요 (브라우저는 CORS 때문에 직접 못 받아요).
   인스턴스는 자주 바뀌니 변수 NITTER로 바꿀 수 있고, 계정마다 시작 인스턴스를 나눠서 한 곳에 몰리지 않게, 막힌 곳은 10분 쉬어요.
   목록 출처: status.d420.de 에서 RSS가 켜져 있고 브라우저 확인(봇 검사) 없이 RSS를 주는 곳 (2026-12-09 확인). 봇 검사가 있는 곳은 서버가 못 받아요.
   공개 인스턴스라 계정마다 5분 보관해서 자주 묻지 않아요 */
const NITTER = ['nitter.mie.foundation', 'nitter.netbub.com'];
const X_BAD = new Map();
const xDec = s => String(s || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, '&');
const xTag = (b, t) => { const m = b.match(new RegExp(`<${t}(?:\\s[^>]*)?>([\\s\\S]*?)</${t}>`)); return m ? m[1].replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1').trim() : '' };
const xText = h => { if(!/<[a-z]/i.test(h) && /&lt;/.test(h)) h = xDec(h);
  return xDec(h.replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n').replace(/<[^>]+>/g, '')).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim() };
const xParse = (xml, a) => xml.split(/<item>/).slice(1).map(b => {
  const title = xDec(xTag(b, 'title')), who = xTag(b, 'dc:creator').replace(/^@/, ''), t = Date.parse(xTag(b, 'pubDate'));
  const rt = /^RT by /i.test(title) || (!!who && who.toLowerCase() !== a.toLowerCase());
  return { a, rt, by: rt && who ? who : '', text: (xText(xTag(b, 'description')) || title).slice(0, 1200), link: xTag(b, 'link').replace(/^https?:\/\/[^/]+/, 'https://x.com').replace(/#m$/, ''), t: isFinite(t) ? t : 0 } }).filter(x => x.t);
const xOne = async (env, a) => {
  const H = String(env.NITTER || NITTER.join(',')).split(',').map(h => h.trim().replace(/^https?:\/\//, '').replace(/\/+$/, '')).filter(Boolean), now = Date.now();
  const k = [...a.toLowerCase()].reduce((s, c) => s + c.charCodeAt(0), 0), order = H.map((_, i) => H[(i + k) % H.length]).sort((x, y) => (X_BAD.get(x) > now) - (X_BAD.get(y) > now));
  let why = '', nf = false;
  for(const h of order){ const c = new AbortController(), tm = setTimeout(() => c.abort(), 7000);
    try{ const r = await fetch(`https://${h}/${a}/rss`, { headers: { 'user-agent': 'Mozilla/5.0 (wuho-api; RSS reader)', accept: 'application/rss+xml, application/xml;q=0.9, */*;q=0.5' }, signal: c.signal, cf: { cacheTtl: 120, cacheEverything: true } });
      if(r.status === 404){ nf = true; continue }
      if(!r.ok) throw new Error(String(r.status));
      const xml = await r.text(); if(!/<rss[\s>]/.test(xml)) throw new Error('RSS가 아님');
      X_BAD.delete(h); return { items: xParse(xml, a), via: h };
    }catch(e){ why = h + ' ' + (e.name === 'AbortError' ? '응답 없음' : e.message); X_BAD.set(h, now + 6e5) }finally{ clearTimeout(tm) } }
  throw new Error(nf ? '없는 계정이거나 글이 안 보여요' : why || '받을 곳이 없어요') };

/* ---------- 라우터 ---------- */
const KINDS = ['price', 'move', 'fund', 'vol'];
const clean = a => ({ id: String(a.id || (a.sym + '|' + a.lv)).slice(0, 40), sym: String(a.sym).slice(0, 40), m: ['hl', 'spot'].includes(a.m) ? a.m : 'futures', alt: typeof a.alt === 'string' ? a.alt.slice(0, 40) : '',
  kind: KINDS.includes(a.kind) ? a.kind : 'price', lv: +a.lv || 0, dir: ['up', 'dn', 'both'].includes(a.dir) ? a.dir : 'up', pct: Math.max(0.1, +a.pct || 0), win: WIN(a.win), x: Math.max(1.5, +a.x || 3),
  name: String(a.name || '').slice(0, 40), note: String(a.note || '').slice(0, 80) });
export default {
  async fetch(req, env, ctx){
    if(req.method === 'OPTIONS') return new Response(null, { headers: cors(env, req) });
    const url = new URL(req.url), p = url.pathname.replace(/\/+$/, '') || '/', J = (d, s, x) => json(env, req, d, s, x);
    try{
      if(p === '/tg/hook' && req.method === 'POST'){
        if(!env.TG_TOKEN || req.headers.get('x-telegram-bot-api-secret-token') !== (await hash(env.TG_TOKEN)).slice(0, 32)) return new Response('no', { status: 403 });
        const u = await req.json().catch(() => ({})); ctx.waitUntil(onMessage(env, u.message).catch(() => {})); return new Response('ok');
      }
      if(env.TG_TOKEN && env.WUHO) ctx.waitUntil(ensureWebhook(env, url.origin).catch(() => {}));
      if(p === '/' || p === '/health') return J({ ok: true, v: VERSION, kv: !!env.WUHO, tg: !!env.TG_TOKEN, wp: !!env.WUHO, ai: !!(env.ANTHROPIC_API_KEY || env.AI), aiKind: env.ANTHROPIC_API_KEY ? 'claude' : env.AI ? 'workers-ai' : '', bot: env.TG_TOKEN ? await memo('bot', 36e5, async () => { const r = await tg(env, 'getMe', {}); return r.ok ? r.result.username : null }) : null });

      if(p === '/notices'){
        const ex = (url.searchParams.get('ex') || 'upbit,okx').split(',').filter(x => NOTICE[x]);
        const r = await Promise.allSettled(ex.map(x => memo('n:' + x, 6e4, () => NOTICE[x]())));
        const items = r.flatMap(x => x.status === 'fulfilled' ? x.value : []).filter(x => x.title).sort((a, b) => b.t - a.t);
        return J({ items, fail: ex.filter((x, i) => r[i].status !== 'fulfilled') }, 200, { 'cache-control': 'public, max-age=60' });
      }

      if(p === '/translate' && req.method === 'POST'){
        if(limited(req, 'tr', 20, 6e4)) return J({ error: '잠시 후 다시 해 주세요' }, 429);
        const b = await req.json().catch(() => ({}));
        const titles = [...new Set((b.titles || []).filter(t => typeof t === 'string').map(t => t.slice(0, 300)))].slice(0, 40);
        if(!titles.length) return J({ map: {} });
        return J({ map: await translate(env, titles) });
      }

      /* X 계정 글: ?u=계정1,계정2 (20개까지) */
      if(p === '/x'){
        if(limited(req, 'x', 30, 6e4)) return J({ error: '잠시 후 다시 해 주세요' }, 429);
        const U = [...new Set((url.searchParams.get('u') || '').split(',').map(s => s.trim().replace(/^@/, '')).filter(s => /^\w{1,15}$/.test(s)))].slice(0, 20);
        const r = await Promise.allSettled(U.map(a => memo('x:' + a.toLowerCase(), 3e5, () => xOne(env, a))));
        const items = r.flatMap(x => x.status === 'fulfilled' ? x.value.items : []).sort((a, b) => b.t - a.t).slice(0, 300);
        return J({ items, ok: U.filter((_, i) => r[i].status === 'fulfilled'), fail: U.map((a, i) => r[i].status === 'fulfilled' ? null : a + ': ' + String((r[i].reason && r[i].reason.message) || r[i].reason).slice(0, 80)).filter(Boolean),
          via: [...new Set(r.filter(x => x.status === 'fulfilled').map(x => x.value.via))], at: Date.now() }, 200, { 'cache-control': 'public, max-age=60' });
      }

      if(!env.WUHO) return J({ error: 'KV(WUHO) 연결이 아직 안 됐어요' }, 503);

      if(p === '/sync/new' && req.method === 'POST'){
        if(limited(req, 'new', 10, 36e5)) return J({ error: '잠시 후 다시 해 주세요' }, 429);
        const code = newCode(); await env.WUHO.put('sy:' + code, JSON.stringify({ at: Date.now(), data: {} })); return J({ code });
      }
      let m = p.match(/^\/sync\/([A-Z2-9]{10})$/);
      if(m){ const k = 'sy:' + m[1];
        if(req.method === 'GET'){ const v = await env.WUHO.get(k); return v ? new Response(v, { headers: { 'content-type': 'application/json', ...cors(env, req) } }) : J({ error: '없는 코드예요' }, 404) }
        if(req.method === 'PUT'){ if(!(await env.WUHO.get(k))) return J({ error: '없는 코드예요' }, 404);
          const raw = await req.text(); if(raw.length > MAX_SYNC) return J({ error: '설정이 너무 커요' }, 413);
          const b = JSON.parse(raw), at = Date.now(); await env.WUHO.put(k, JSON.stringify({ at, dev: String(b.dev || '').slice(0, 20), data: b.data || {} })); return J({ ok: true, at }) }
      }
      m = p.match(/^\/tg\/status\/([A-Z2-9]{10})$/);
      if(m){ let r = await rec(env, m[1]);
        if(!r.chat && env.TG_TOKEN){ await memo('lk', 1500, () => pollUpdates(env)); r = await rec(env, m[1]) }
        return J({ linked: !!r.chat, alerts: (r.list || []).length }) }
      m = p.match(/^\/alerts\/([A-Z2-9]{10})$/);
      if(m){ const code = m[1], r = await rec(env, code);
        if(req.method === 'GET') return J({ linked: !!r.chat, wp: (await wpOf(env, code)).length, list: r.list || [], done: r.done || [], hist: r.hist || [], opt: r.opt || {} });
        if(req.method === 'PUT'){ if(!(await env.WUHO.get('sy:' + code))) return J({ error: '없는 코드예요' }, 404);
          const b = await req.json(); const list = (b.list || []).filter(a => a && typeof a.sym === 'string').slice(0, 200).map(clean);
          /* 이미 울린 가격 알림은 다시 올라와도 무시해요. 사이트에서 선을 지우면 기록도 지워져요 */
          const ids = new Set(list.map(a => a.id)); r.done = (r.done || []).filter(x => ids.has(x));
          r.list = list.filter(a => !(a.kind === 'price' && r.done.includes(a.id)));
          r.cool = Object.fromEntries(Object.entries(r.cool || {}).filter(([k]) => ids.has(k)));
          await putRec(env, code, r); if(r.chat || (await wpOf(env, code)).length) await addIndex(env, code); return J({ ok: true, n: r.list.length, linked: !!r.chat, done: r.done }) }
        if(req.method === 'DELETE'){ await env.WUHO.delete('al:' + code); return J({ ok: true }) }
      }
      if(p === '/calendar' && req.method === 'GET'){ if(!env.WUHO) return J({ error: 'KV 없음' }, 500); return J(await calendar(env)) }
      m = p.match(/^\/opt\/([A-Z2-9]{10})$/);
      if(m && req.method === 'PUT'){ const r = await rec(env, m[1]), b = await req.json(); r.opt = { upbit: b.upbit !== false, news: b.news !== false, weekly: b.weekly !== false, cal: b.cal !== false, tb: b.tb === true, bs: b.bs === true }; await putRec(env, m[1], r); return J({ ok: true, opt: r.opt }) }
      /* 사이트 스캐너 알림 전달: 사이트가 열려 있을 때 지표 칸에서 난 새 타점을 텔레그램으로 */
      m = p.match(/^\/push\/([A-Z2-9]{10})$/);
      if(m && req.method === 'POST'){ if(limited(req, 'push', 60, 6e5)) return J({ error: '잠시 후 다시 해 주세요' }, 429);
        const r = await rec(env, m[1]); r.wp = await wpOf(env, m[1]); if(!reach(r)) return J({ error: '아직 텔레그램이나 웹 푸시가 연결되지 않았어요' }, 409);
        const b = await req.json().catch(() => ({})), items = (b.items || []).filter(x => x && typeof x.text === 'string').slice(0, 10);
        for(const x of items){ const sym = /^[A-Z0-9]{2,20}USDT$/.test(x.sym || '') ? x.sym : 'BTCUSDT';
          await tell(env, [m[1], r], '🔔 ' + x.text.slice(0, 400), chartBtn(env, { sym, m: 'futures' })) }
        if(r._wpDirty) await wpSave(env, m[1], r);
        return J({ ok: true, n: items.length }) }
      /* 웹 푸시: 서버 공개키 · 이 기기 구독 넣기/빼기 · 시험 알림 */
      if(p === '/wp/key'){ if(limited(req, 'wpk', 30, 6e5)) return J({ error: '잠시 후 다시 해 주세요' }, 429); return J({ key: (await wpKeys(env, true)).pub }) }
      m = p.match(/^\/wp\/([A-Z2-9]{10})(\/test)?$/);
      if(m){ const code = m[1]; if(!(await env.WUHO.get('sy:' + code))) return J({ error: '없는 코드예요' }, 404);
        if(!m[2] && req.method === 'PUT'){ if(limited(req, 'wp', 20, 6e5)) return J({ error: '잠시 후 다시 해 주세요' }, 429);
          const b = await req.json().catch(() => ({})), s = b.sub || {}, k = s.keys || {}; let u = null, ok = false;
          try{ u = new URL(s.endpoint) }catch(e){}
          if(!u || u.protocol !== 'https:' || !WP_HOST.test(u.hostname) || String(s.endpoint).length > 1000) return J({ error: '모르는 푸시 서버 주소예요' }, 400);
          try{ ok = unb64u(k.p256dh).length === 65 && unb64u(k.p256dh)[0] === 4 && unb64u(k.auth).length === 16 }catch(e){}
          if(!ok) return J({ error: '구독 키가 이상해요' }, 400);
          const v = await wpKeys(env, true); if(b.key && b.key !== v.pub) return J({ error: '서버 키가 바뀌었어요. 다시 켜 주세요', key: v.pub }, 409);
          const L = [{ endpoint: s.endpoint, keys: { p256dh: k.p256dh, auth: k.auth }, dev: String(b.dev || '').slice(0, 30), k: v.pub, at: Date.now() }, ...(await wpOf(env, code)).filter(x => x.endpoint !== s.endpoint)].slice(0, 5);
          await env.WUHO.put('wp:' + code, JSON.stringify(L)); await addIndex(env, code); return J({ ok: true, n: L.length, devs: L.map(x => x.dev) }) }
        if(!m[2] && req.method === 'DELETE'){ const b = await req.json().catch(() => ({})), L = await wpOf(env, code), keep = b.endpoint ? L.filter(x => x.endpoint !== b.endpoint) : [];
          if(keep.length !== L.length) await env.WUHO.put('wp:' + code, JSON.stringify(keep)); return J({ ok: true, n: keep.length }) }
        if(m[2] && req.method === 'POST'){ if(limited(req, 'wpt', 10, 6e5)) return J({ error: '잠시 후 다시 해 주세요' }, 429);
          const L = await wpOf(env, code), v = await wpKeys(env); if(!L.length || !v) return J({ error: '이 코드로 켠 웹 푸시가 없어요' }, 409);
          const msg = { title: '우호 차트 시험 알림이에요 🔔', body: '이렇게 와요. 누르면 BTC 차트가 열려요.', url: SITE(env) + '/?s=BTCUSDT&m=futures', tag: 'wuho-test' };
          const st = await Promise.all(L.map(s => s.k === v.pub ? wpSend(env, v, s, msg) : 403)), keep = L.filter((s, i) => st[i] !== 404 && st[i] !== 410);
          if(keep.length !== L.length) await env.WUHO.put('wp:' + code, JSON.stringify(keep));
          const sent = st.filter(x => x >= 200 && x < 300).length; return J({ ok: sent > 0, sent, n: L.length, st, devs: L.map(x => x.dev), ...(sent ? {} : { error: `보내지 못했어요 (푸시 서버 응답 ${st.join(', ')})` }) }, sent ? 200 : 502) }
      }
      if(p === '/tg/test' && req.method === 'POST'){
        const b = await req.json(); if(!CODE_RE.test(b.code || '')) return J({ error: '코드가 이상해요' }, 400);
        const r = await rec(env, b.code); if(!r.chat) return J({ error: '아직 텔레그램이 연결되지 않았어요' }, 409);
        await say(env, r.chat, '우호 차트 시험 알림이에요 🔔', chartBtn(env, { sym: 'BTCUSDT', m: 'futures' })); return J({ ok: true });
      }
      return J({ error: 'not found' }, 404);
    }catch(e){ return J({ error: String(e.message || e) }, e.code || 500) }
  },
  async scheduled(ev, env, ctx){ ctx.waitUntil(cron(env)) }
};
