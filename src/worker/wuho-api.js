/*
 * 우호 차트 도우미 서버 (Cloudflare Workers, 무료 요금제용)
 *
 * 하는 일
 *  1) 막힌 거래소 공지 대신 가져오기   GET  /notices?ex=upbit|okx|hl
 *  2) 영어 뉴스 제목 한국어 번역        POST /translate   {titles:[...], code} (연결 코드가 있어야 해요. 주소만 아는 사람이 번역 한도를 쓰지 못하게)
 *  3) 설정 동기화 (코드로)              POST /sync/new · GET|PUT|DELETE /sync/:code · POST /sync/:code/move (코드 바꾸기) · GET /sync/:code/days[/:id] (지난 사본)
 *  4) 텔레그램 알림                  PUT  /alerts/:code (가격·변동률·펀딩비·거래대금) · PUT /opt/:code · 1분마다 확인(cron)
 *  6) 경제 일정                       GET /calendar (이번 주·다음 주 미국 지표, 1시간 보관) · 영향 큰 발표 30분 전 텔레그램
 *  5) 주간 복기                       매주 월요일 오전 9시(한국)에 지난 7일 매매 일지 요약을 텔레그램으로 · /week 로 바로 받기
 *  7) 추세 돌파 v5 신호            일봉 34코인의 롱 · 큰 하락장 숏 확정, 1차 익절·손절·청산, 시장 바뀜을 텔레그램으로. 먼저 들어간 코인이 자리를 차지해요 (기본 꺼짐, 사이트 서버 설정이나 /tb on 으로 켜요)
 *  8) 박스 스윕 실패 숏 v2             15분봉 주요 20코인, 봉이 마감될 때마다 확인해서 새 숏 신호를 텔레그램으로 (주말 신호는 건너뜀, 기본 꺼짐, /opt 의 bs)
 * 12) 박스 스윕 실패 롱 v2 (4시간봉 20코인) · 숏 (4시간봉 12코인, 스캐너 v6) · 시장 투매와 투매 반등 A (15분봉 상위 120코인) · 엘리엇 타점 A급 롱과 숏, 오전 9시 정리 (4시간봉 상위 30코인)
 *     사이트 지표 기본값과 같은 규칙, 기본 꺼짐 (/opt 의 bl · b4 · fl · ew). 무료 요금제 한도 안에서 1분에 조금씩 나눠 봐요
 * 14) 통합의 파동 (4시간봉 25코인)       4시간봉이 마감되면 새 파동 진입을, 그 뒤에는 손절 이동과 끝을 알려요 (사이트 "통합" 탭의 파동과 같은 규칙, 기본 꺼짐, /opt 의 u4)
 * 17) 상대강도 14종목 (주간)          월요일 오전 9시에 주요 40종목으로 새 롱 7 · 숏 7 목록과 손절가, 정리할 종목을 한 통으로 (사이트 "상대강도" 탭과 같은 규칙, 기본 꺼짐, /opt 의 rs)
 * 18) 자기 전 예약할 숏 (밤 9시)      한국 시간 밤 9시에 4시간봉이 마감되면, 자는 동안 걸어 둘 수 있는 박스 스윕 숏의 스톱 가격 · 손절 · 목표를 한 통으로 (사이트 스윕4H 탭의 "자기 전 예약"과 같은 규칙, 기본 꺼짐, /opt 의 bo)
 * 13) 보낸 신호 기록                GET /signals/:code (사이트의 "성적" 탭이 받아서 채점해요)
 * 15) 신호의 근거                   새 신호 끝에 같은 코인에서 같은 방향인 다른 규칙과 반대 신호를 한 줄 적어요 (사이트 js/evid.js와 같은 규칙)
 * 16) 밤 신호 모아 두기              정한 시간(/opt 의 qh, 봇 명령 /qh)의 신호 알림을 모아 두었다가 아침에 한 통으로. 지금도 들어갈 수 있는지까지 적어요 (기본 꺼짐)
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

const VERSION = '3.1';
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
const memo = async (key, ttl, fn) => { const h = MEM.get(key); if(h && Date.now() - h.at < ttl) return h.v; const v = await fn(); if(MEM.size > 3000) MEM.clear(); MEM.set(key, { at: Date.now(), v }); return v };

/* 아주 단순한 요청 횟수 제한 (IP별, 인스턴스 메모리) */
const HITS = new Map(), ipOf = req => req.headers.get('cf-connecting-ip') || '?';
const limited = (req, bucket, max, winMs) => { const k = bucket + ipOf(req), now = Date.now(); if(HITS.size > 5000) HITS.clear();
  const a = (HITS.get(k) || []).filter(t => now - t < winMs); a.push(now); HITS.set(k, a); return a.length > max };
/* 받은 내용 읽기: 정한 글자 수보다 길면 다 읽지 않고 413, 읽을 수 없으면 400 */
const jsonOf = async (req, max) => { const no = (m, code) => Object.assign(new Error(m), { code }), big = '보낸 내용이 너무 커요'; if(+(req.headers.get('content-length') || 0) > max * 3) throw no(big, 413);
  const t = await req.text(); if(t.length > max) throw no(big, 413); let v = null; try{ v = JSON.parse(t) }catch(e){} if(!v || typeof v !== 'object' || Array.isArray(v)) throw no('보낸 내용을 읽지 못했어요', 400); return v };

/* ---------- 연결 코드 ----------
   코드 하나에 딸린 것: sy 설정(동기화) · al 알림과 텔레그램 연결 · wp 웹 푸시 구독 · nq 모아 둔 밤 신호 · wk · ew9 · ew7 이미 보냈다는 표시 · so:코드:칸 지난 사본.
   그 밖에 al:index(1분마다 볼 코드들) · ch:채팅(그 채팅의 코드) · sg:log와 rs:w의 to(받은 코드)에도 코드가 적혀요 */
const hasCode = async (env, code) => !!(await env.WUHO.get('sy:' + code));
/* 여러 번 물어도 되는 곳(번역)에서는 있는 코드를 10분 동안 기억해요 */
const knownCode = async (env, code) => { if(!CODE_RE.test(code || '')) return false; const k = 'has:' + code, h = MEM.get(k); if(h && Date.now() - h.at < 6e5) return true; const ok = await hasCode(env, code); if(ok) MEM.set(k, { at: Date.now(), v: true }); return ok };
/* 없는 코드를 자꾸 넣어 보는 곳은 10분 동안 막아요 */
const noCode = (req, J) => { limited(req, 'bad', 0, 6e5); return J({ error: '없는 코드예요', gone: true }, 404) };
const guessing = req => (HITS.get('bad' + ipOf(req)) || []).filter(t => Date.now() - t < 6e5).length >= 60;
/* 저장된 설정은 {"at":…,"dev":…,"nm":…,"sum":…,"data":{…}} 모양의 글이에요. 본문(data)이 커서 머리만 풀어 봐요 */
const headOf = v => { const i = v.indexOf(',"data":'); try{ return JSON.parse(v.slice(0, i) + '}') }catch(e){ return {} } };
const kstDay = t => Math.floor((t + 9 * 36e5) / 864e5);
/* 지난 사본: 하루가 바뀌고 처음 올릴 때 전날의 마지막 것을 요일 칸(0~6)에, 설정을 통째로 바꿀 때는 그 직전 것을 b 칸에 남겨요. 35일 뒤에 저절로 지워져요 */
const SLOTS = ['0', '1', '2', '3', '4', '5', '6', 'b'];
const putOld = (env, code, slot, v) => { const h = headOf(v); return env.WUHO.put(`so:${code}:${slot}`, v, { expirationTtl: 35 * 864e2, metadata: { at: h.at || 0, nm: h.nm || '', sum: h.sum || '' } }) };
async function keepOld(env, code, old, at, mark){ const h = headOf(old), d = kstDay(h.at || 0), slot = d !== kstDay(at) ? String(d % 7) : mark ? 'b' : ''; if(slot && h.at > 0 && !old.endsWith(',"data":{}}')) await putOld(env, code, slot, old) }
/* 코드에 딸린 것 모두 지우기. 1분마다 도는 확인이 그때 마침 이 코드를 보고 있었으면 끝나면서 기록을 다시 적을 수 있어서, 조금 뒤에 한 번 더 지워요 (저장소가 잠깐 못 지운 것도 그때) */
const AGAIN = { ms: 20000 };
async function dropCode(env, ctx, code){ const all = ['sy', 'al', 'wp', 'nq', 'wk', 'ew9', 'ew7'].map(k => k + ':' + code).concat(SLOTS.map(s => `so:${code}:${s}`)), del = () => Promise.allSettled(all.map(k => env.WUHO.delete(k)));
  MEM.delete('has:' + code); const r = await del(); ctx.waitUntil(new Promise(ok => setTimeout(ok, AGAIN.ms)).then(del)); if(r[0].status === 'rejected') throw r[0].reason }   /* sy를 못 지웠으면 옛 코드가 아직 통해요 */
/* 코드가 적혀 있는 곳에서 a를 b로 (b가 없으면 빼기) */
async function swapCode(env, a, b){ const KV = env.WUHO, sw = L => L.flatMap(c => c !== a ? [c] : b ? [b] : []), one = async (key, fn) => { const v = JSON.parse(await KV.get(key) || 'null'); if(v && fn(v)) await KV.put(key, JSON.stringify(v)) };
  await one('al:index', L => { const i = L.indexOf(a); if(i < 0) return false; L.splice(i, 1, ...(b ? [b] : [])); return true });
  await one('sg:log', L => { let ch = false; L.forEach(x => { if(x.to && x.to.includes(a)){ x.to = sw(x.to); ch = true } }); return ch });
  await one('rs:w', D => { if(!D.to || !D.to.includes(a)) return false; D.to = sw(D.to); return true }) }
/* 연결 코드 바꾸기: 새 코드로 모두 옮긴 뒤에 옛 코드를 지워요. 웹 푸시는 바꾼 기기(ep)의 것만 옮겨요 (다른 기기는 새 코드로 다시 이으면 켜져요) */
async function moveCode(env, ctx, a, ep){ const KV = env.WUHO, sy = await KV.get('sy:' + a), b = newCode(), r = await rec(env, a), wp = (await wpOf(env, a)).filter(x => ep && x.endpoint === ep);
  try{ await KV.put('sy:' + b, sy); if(Object.keys(r).length) await putRec(env, b, r); if(wp.length) await KV.put('wp:' + b, JSON.stringify(wp));
    await Promise.all(['nq', 'wk', 'ew9', 'ew7'].map(async k => { const v = await KV.get(k + ':' + a); if(v) await KV.put(k + ':' + b, v, k === 'wk' ? { expirationTtl: 8 * 864e2 } : undefined) }));
    await Promise.all(SLOTS.map(async s => { const v = await KV.get(`so:${a}:${s}`); if(v) await putOld(env, b, s, v) }));
    if(r.chat) await KV.put('ch:' + r.chat, b); await swapCode(env, a, b) }
  catch(e){ await dropCode(env, ctx, b).catch(() => {}); throw e }
  await dropCode(env, ctx, a).catch(() => {}); return { code: b, chat: r.chat || null } }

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
/* 누르면 열릴 주소. g = { src 스캐너, tf 시간봉, d 방향, t 신호 봉 }이 있으면 사이트가 그 시간봉과 지표까지 켜고 그 봉으로 가요 (t가 없으면 지금 봉). 사이트 js/app.js의 sigOf와 짝이에요 */
const linkOf = (env, sym, m, g) => `${SITE(env)}/?s=${encodeURIComponent(sym)}&m=${m}${g ? `&sig=${g.src}&t=${g.tf}&d=${g.d}${g.t > 0 ? '&at=' + g.t : ''}` : ''}`;
const chartBtn = (env, a) => ({ reply_markup: { inline_keyboard: [[{ text: '📈 차트 열기', url: linkOf(env, a.sym, a.m, a.g) }]] } });
/* 코인이 여럿이면 단추도 코인마다 하나씩 (8개까지). L = [{ sym, g }] */
const chartBtns = (env, L) => { const S = L.filter((x, i) => L.findIndex(y => y.sym === x.sym) === i).slice(0, 8); if(S.length < 2) return chartBtn(env, { ...S[0], m: 'futures' });
  const B = S.map(x => ({ text: '📈 ' + coinNm(x.sym), url: linkOf(env, x.sym, 'futures', x.g) })), K = []; for(let i = 0; i < B.length; i += 4) K.push(B.slice(i, i + 4)); return { reply_markup: { inline_keyboard: K } } };
/* 사이트의 한 칸(스캐너 탭 등)을 여는 단추 */
const panelBtn = (env, id) => ({ reply_markup: { inline_keyboard: [[{ text: '📋 목록 보기', url: `${SITE(env)}/?panel=${id}` }]] } });
const sgOf = sg => sg ? { src: sg[0], tf: sg[1], d: sg[2].d, t: sg[2].t } : null;   /* sigLog에 넘기는 모양에서 주소에 쓸 것만 */
const fmt = v => { const a = Math.abs(v); return a >= 1000 ? v.toLocaleString('en-US', { maximumFractionDigits: 2 }) : a >= 1 ? v.toFixed(4).replace(/0+$/, '').replace(/\.$/, '') : v.toPrecision(5) };
const pct = v => (v >= 0 ? '+' : '') + v.toFixed(2) + '%';
const hash = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
const rec = async (env, code) => JSON.parse(await env.WUHO.get('al:' + code) || '{}');
const recText = r => JSON.stringify({ ...r, wp: undefined, _wpDirty: undefined });   /* 웹 푸시 구독은 따로(wp:코드) 둬요 */
const putRec = (env, code, r) => env.WUHO.put('al:' + code, recText(r));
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
/* 글을 바이트 수에 맞춰 잘라요 (웹 푸시는 한 통이 4KB까지, 한글은 한 글자가 3바이트) */
const cutB = (s, n) => { if(s.length * 3 <= n) return s; let b = 0, i = 0; for(const ch of s){ const k = ch.codePointAt(0); b += k < 128 ? 1 : k < 2048 ? 2 : k < 65536 ? 3 : 4; if(b > n - 3) return s.slice(0, i) + '…'; i += ch.length } return s };
/* 받는 곳 모두에게: 텔레그램(연결했으면) + 웹 푸시(켠 기기). 글의 첫 줄이 알림 제목, 나머지가 본문, 텔레그램 첫 버튼 주소가 누르면 열 곳이에요 */
async function tell(env, cr, text, extra = {}){
  const [, r] = cr, jobs = [];
  if(r.chat && env.TG_TOKEN) jobs.push(say(env, r.chat, text, extra));
  if(r.wp && r.wp.length) jobs.push((async () => { const v = await wpKeys(env).catch(() => null); if(!v) return;
    const L = String(text).split('\n'), K = extra.reply_markup && extra.reply_markup.inline_keyboard, url = (K && K[0] && K[0][0] && K[0][0].url) || SITE(env) + '/';
    const msg = { title: L[0].slice(0, 120), body: cutB(L.slice(1).join('\n'), 2800), url }, list = r.wp.filter(s => s.k === v.pub);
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
/* 선물 요청이 실패했을 때. 400은 선물에 없는 종목이라는 뜻이라, 그것 하나 때문에 다른 종목까지 쉬지 않아요 */
const bnFail = e => { if(!/ 400$/.test(e.message)) BN_BLOCK.at = Date.now() };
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
  if(Date.now() - BN_BLOCK.at > 6e5){ try{ const d = await getJ(`https://fapi.binance.com/fapi/v1/klines?symbol=${a.sym}&interval=1m&limit=${n}`); return d.map(k => ({ t: k[0], c: +k[4], q: +k[7] })) }catch(e){ bnFail(e) } }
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
const OPT_NM = { upbit: '업비트 상장 공지', news: '★★★ 뉴스', weekly: '월요일 주간 복기', cal: '경제 발표 30분 전', tb: '추세 돌파 신호(일봉 34코인)', bs: '박스 스윕 실패 숏(15분봉 20코인)', bl: '박스 스윕 실패 롱(4시간봉 20코인)', b4: '박스 스윕 실패 숏(4시간봉 12코인)', bo: '밤 9시 예약할 숏(박스 스윕 실패, 4시간봉 12코인)', fl: '시장 투매 · 투매 반등 A(15분봉 상위 120코인)', ew: '엘리엇 타점 A급 롱 · 숏, 오전 9시 정리와 월요일 주간 상태(4시간봉 상위 30코인)', u4: '통합 파동(4시간봉 25코인)', rs: '상대강도 14종목(월요일 오전 9시 목록)' };
const HELP = '쓸 수 있는 명령어\n/btc, /eth 처럼 종목 이름: 지금 가격\n/list: 걸어 둔 알림\n/upbit on|off: 업비트 상장 공지 받기\n/news on|off: ★★★ 뉴스 받기\n/week: 지난 7일 매매 일지 복기\n/weekly on|off: 월요일 아침 주간 복기 받기\n/cal on|off: 큰 경제 발표 30분 전 알림\n/tb on|off: 추세 돌파 v5 신호 (일봉 34코인의 롱·숏·익절·손절·청산, 시장 바뀜)\n/bs on|off: 박스 스윕 실패 숏 (15분봉 20코인)\n/bl on|off: 박스 스윕 실패 롱 (4시간봉 20코인)\n/b4 on|off: 박스 스윕 실패 숏 (4시간봉 12코인의 진입 · 한 번 더 얹기 · 손절 옮기기)\n/bo on|off: 밤 9시에 자기 전 예약할 숏 받기 (박스 스윕 실패 4시간봉의 스톱 가격 · 손절 · 목표)\n/fl on|off: 시장 투매 · 투매 반등 A (15분봉 상위 120코인)\n/ew on|off: 엘리엇 타점 A급 롱 · 숏, 오전 9시 정리와 월요일 주간 상태 (4시간봉 상위 30코인)\n/u4 on|off: 통합의 파동 (4시간봉 25코인의 진입 · 손절 이동 · 끝)\n/rs on|off: 상대강도 14종목 (월요일 오전 9시에 새 목록 · 손절가 · 정리할 종목, 상승장에만)\n/qh 23 8: 밤 23시부터 8시까지 난 신호를 모아 두었다가 아침에 한 번에 받기 (/qh off 로 꺼요)\n/help: 이 안내';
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
  m = t.match(/^\/qh(?:\s+(off|\d{1,2})(?:\D+(\d{1,2}))?\D*)?$/i);
  if(m){ if(!code) return say(env, chat, '아직 연결되지 않았어요.'); const r = await rec(env, code); r.opt = r.opt || {}; if(m[1]){ r.opt.qh = /off/i.test(m[1]) ? 0 : qhOf([m[1], m[2] == null ? 8 : m[2]]); await putRec(env, code, r) } const q = r.opt.qh;
    return say(env, chat, q ? `${q[0]}시부터 ${q[1]}시까지 난 신호는 모아 두었다가 ${q[1]}시에 한 번에 보낼게요. 가격 알림과 내가 든 것, 공지와 뉴스는 그대로 와요` : '밤 신호 모아 두기가 꺼져 있어요. 신호가 나면 바로 보내요. 켜려면 /qh 23 8 처럼 시작 시각과 끝 시각을 적어 주세요') }
  m = t.match(/^\/(upbit|news|weekly|cal|tb|bs|bl|b4|bo|fl|ew|u4|rs)\s*(on|off)?$/i);
  if(m){ if(!code) return say(env, chat, '아직 연결되지 않았어요.'); const r = await rec(env, code); r.opt = r.opt || {}; const k = m[1].toLowerCase(), v = (m[2] || 'on').toLowerCase() === 'on';
    r.opt[k] = v; await putRec(env, code, r); return say(env, chat, `${OPT_NM[k]} 알림을 ${v ? '켰어요' : '껐어요'}`) }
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
   사이트의 "① 매매 관리 · 추세 돌파 v5" 지표(2026-12-26판)와 같은 규칙을 기본값으로 돌려요. 손절은 모두 2×ATR(20), 롱과 숏은 서로 따로 세요.
   - 롱: A급 ★(손절 폭 8% 미만)은 비트코인이 20봉 고점 위로 마감한 날, B급(8~12%)은 그 코인이 자기 20봉 고점 위로 마감한 날 → 다음 봉 시가 매수. BTC가 100일 평균 아래면 쉬고, 손절 폭 12% 이상은 건너뛰어요. 1차 익절 5R에 33% 뒤 손절을 본절로, 10봉(A급은 15봉) 저점 아래 마감하면 청산.
   - 숏(시험 단계): 큰 하락장(BTC가 100일 평균 아래이고 365일 전보다도 낮음)에서만 20봉 저점 아래 마감 → 다음 봉 시가 숏. 손절 폭 20% 이상은 건너뛰어요. 1차 익절 3R에 33% 뒤 손절을 본절로, 10봉 고점 위 마감이나 큰 하락장이 끝나면 정리.
   매매 시작일부터 먼저 들어간 순서로 자리(사이트 돌파 탭의 설정, 기본 5개 · 그중 B급 2개)를 채우고, 자리가 없어 못 담은 신호는 잊어요. 다음에 신호가 다시 나면 그때 빈자리에 담아요.
   어느 신호부터 드는지가 사람마다 달라서, 신호가 난 날마다 다음 날 들어갔다면의 거래를 모두 적어 두고 자리 장부(tbSeats)가 골라요.
   1분에 6코인씩 돌아가며 확인해요 (한 코인은 6분에 한 번). 하루가 바뀌면 여섯 묶음이 저마다 그 거래들을 KV(tb:bk:0~5)에 적고, 다 모이면(보통 6분) 자리를 얻은 신호만 하나씩 알려요. 장중에는 자리에 든 거래(tb:mine)의 1차 익절과 손절만 봐요.
   자리가 없는 신호는 담거나 정리할 것이 있는 날에만 한 줄로 적어요. 같은 일은 한 번만 알려요.
   v2.6: 담는 크기는 사이트 돌파 탭의 위험 단계대로 (계좌의 %로만 말해요. 계좌 금액은 서버에 오지 않아요). 단계가 바뀌거나 계좌가 많이 줄어 새 진입을 멈춘 날에는 아침에 따로 알려요.
   v3.0: A급을 비트코인 돌파일에, 넓은 숏 건너뛰기, 못 담은 신호는 잊기
   v3.1: 코인 34개를 2026-12-31 기준으로 다시 뽑기 (TIA 대신 ZRO) */
const TB_COINS = ['BTC', 'ETH', 'SOL', 'ZEC', 'XRP', 'DOGE', 'NEAR', 'BNB', '1000PEPE', 'ENA', 'ADA', 'SUI', 'WLD', 'UNI', 'LINK', 'AAVE', 'TAO', 'AVAX', 'BCH', 'FIL', 'ONDO', 'LTC', 'ARB', 'INJ', 'XLM', 'XMR', 'DOT', 'TRX', 'PENGU', 'FET', '1000SHIB', 'APT', 'HBAR', 'ZRO'];
/* maxW · maxWs: 롱 · 숏의 손절 폭(ATR 2배 ÷ 종가 %) 상한, wA: 이보다 좁으면 A급, xA: A급 롱의 청산 기준 봉 수, mulA · mulS: A급 · 숏의 위험 배수, max · maxB: 자리 수 · 그중 B급 롱, start: 매매 시작일, risk: 첫 단계 위험(B급, 계좌의 %), tol: 버틸 낙폭 %, stepN: 한 단계에서 끝나야 하는 거래 수 (모두 사이트의 기본값) */
const TBP = { n: 20, x: 10, xA: 15, k: 2, maN: 100, momN: 365, tp1r: 5, tp1Rs: 3, tp1p: 0.33, fee: 0.12, maxW: 12, maxWs: 20, wA: 8, mulA: 2, mulS: 0.5, max: 5, maxB: 2, start: '2026-12-25', risk: 0.25, tol: 50, stepN: 30 };
/* 사용자마다 다른 자리 규칙 (사이트 돌파 탭에서 보내요): tbn 자리 수 · tbb 그중 B급 · tbs 매매 시작일 · tbx 뺄 코인 · tbk 첫 단계 위험 % · tbu 위험 단계 자동 · tbt 버틸 낙폭 % */
const tbOpt = b => { const n = (v, d, lo) => v == null || v === '' || !isFinite(+v) ? d : Math.max(lo, Math.min(34, Math.round(+v))), r = (v, d, lo, hi) => +v >= lo && +v <= hi ? +v : d;
  return { tbn: n(b.tbn, TBP.max, 1), tbb: n(b.tbb, TBP.maxB, 0), tbs: /^\d{4}-\d\d-\d\d$/.test(b.tbs || '') ? b.tbs : TBP.start, tbx: String(b.tbx || '').split(',').filter(x => TB_COINS.includes(x)).join(','), tbk: r(b.tbk, TBP.risk, 0.01, 10), tbu: b.tbu !== false, tbt: r(b.tbt, TBP.tol, 10, 60) } };
const dayN = t => Math.floor(t / 86400);
/* c: [{t(초), o, h, l, c}] 오래된 것부터. MK: { 날짜 번호: [BTC가 평균 위면 1, 365일 전보다 낮으면 1 (자료가 모자라면 null), 20봉 고점 위로 마감했으면 1] }
   신호가 난 봉마다 다음 봉 시가에 들어간 거래 { d 방향, i0 진입 봉, i1 끝난 봉(보유 중이면 null), e 진입, sp 지금 손절선, rk 1R, w 손절 폭 %, tk 1차 익절, tb 익절 봉, kind 끝난 이유, net 끝난 손익 R, N 들어간 봉부터 날마다의 손익 R (수수료 뺌), all 모든 신호를 따라갈 때도 하는 거래 }.
   손익에서 빼는 수수료는 산 금액과 판 금액마다 절반씩 (사이트 js/ind3.js의 netR과 같은 셈). from(날짜 번호)보다 먼저 들어간 것은 모든 신호를 따라가는 거래만 계산해요 */
function tbCalc(c, MK, from = 0){
  const n = c.length, P = TBP, a = new Array(n).fill(null); { let s = 0; const tr = c.map((b, i) => i === 0 ? b.h - b.l : Math.max(b.h - b.l, Math.abs(b.h - c[i - 1].c), Math.abs(b.l - c[i - 1].c))); for(let i = 0; i < n; i++){ s += tr[i]; if(i >= 20) s -= tr[i - 20]; if(i >= 19) a[i] = s / 20 } }
  const edge = (p, f, up) => c.map((_, i) => { if(i < p) return null; let m = c[i - p][f]; for(let k = i - p + 1; k < i; k++) m = up ? Math.max(m, c[k][f]) : Math.min(m, c[k][f]); return m });
  const H = edge(P.n, 'h', true), L = edge(P.n, 'l'), XL = edge(P.x, 'l'), XA = edge(P.xA, 'l'), XH = edge(P.x, 'h', true), wd = i => 2 * a[i] / c[i].c * 100;
  const mk = i => MK[dayN(c[i].t)] || (i === n - 1 && MK[dayN(c[i].t) - 1]) || null, brk = i => (MK[dayN(c[i].t)] || [])[2] === 1;   /* 새 날이 막 시작돼 비트코인의 오늘 봉이 아직 없으면 장세는 어제 것으로. 돌파했는지는 그날 봉이 있어야 알아요 */
  const bear = i => { const m = mk(i); return !m ? null : m[0] ? false : m[1] == null ? null : m[1] === 1 };
  const sig = (d, i) => { if(a[i] == null) return false; const w = wd(i), x = c[i].c, m = mk(i); return d < 0 ? bear(i) === true && L[i] != null && x < L[i] && w < P.maxWs : (!m || m[0] === 1) && w < P.maxW && (w < P.wA ? brk(i) : H[i] != null && x > H[i]) };
  const ride = (d, i0) => { const up = d > 0, e = c[i0].o, rk = P.k * a[i0 - 1], w = wd(i0 - 1), t1 = e + d * (up ? P.tp1r : P.tp1Rs) * rk, X = !up ? XH : w < P.wA ? XA : XL, q = { d, i0, i1: null, e, sp: e - d * rk, rk, w, tk: 0, tb: -1, kind: 0, net: null, N: [] }; let rem = 1, real = 0;
    const net = (left, now) => real + left * d * (now - e) / rk - P.fee / 200 * ((2 - left) * e + d * real * rk) / rk;
    for(let i = i0; i < n && q.i1 == null; i++){ const b = c[i]; let ex = b.c;   /* kind 1 손절선 · 2 청산선 · 3 다 익절 · 4 큰 하락장 끝(숏) */
      if(up ? b.l <= q.sp : b.h >= q.sp){ ex = up ? Math.min(q.sp, b.o) : Math.max(q.sp, b.o); q.kind = 1 }
      else { if(!q.tk && (up ? b.h >= t1 : b.l <= t1)){ const g = up ? Math.max(t1, b.o) : Math.min(t1, b.o), f = Math.min(P.tp1p, rem); real += f * (g - e) * d / rk; rem -= f; q.tk = 1; q.tb = i; q.sp = up ? Math.max(q.sp, e) : Math.min(q.sp, e) }
        q.kind = rem <= 0.0001 ? 3 : X[i] != null && (up ? b.c < X[i] : b.c > X[i]) ? 2 : !up && bear(i) === false ? 4 : 0 }
      if(q.kind){ real += rem * (ex - e) * d / rk; q.i1 = i; q.net = net(0, ex); q.N.push(q.net) } else q.N.push(net(rem, b.c)) }
    return q };
  const T = []; for(const d of [1, -1]){ let end = -1; for(let i = 0; i < n - 1; i++){ if(!sig(d, i)) continue; const all = i > end; if(!all && dayN(c[i + 1].t) < from) continue; const q = ride(d, i + 1); T.push({ ...q, all }); if(all) end = q.i1 == null ? n : q.i1 } }
  return T;
}
/* 알릴 일: 이번 봉 시가에 확정된 진입(in), 방금(이번 봉 · 직전 봉) 닿은 1차 익절(tp1)과 손절, 직전 봉 마감으로 확정된 청산(out). k = 한 번만 보내려는 표시, p = 자리 장부의 이름 */
const tbEvents = (sym, c, T) => T.flatMap(q => { const n = c.length, t = c[q.i0].t, k = ty => `${sym}:${t}:${ty}${q.d > 0 ? '' : ':s'}`, x = { s: sym, d: q.d, t, p: `${sym}|${q.d}|${dayN(t)}` }, o = { ...x, e: q.e, sl: q.e - q.d * q.rk, w: q.w };
  if(q.i1 != null) return (q.kind === 1 ? q.i1 >= n - 2 : q.i1 === n - 2) ? [{ ...x, ty: 'out', k: k('out'), kind: q.kind, net: q.net }] : [];
  return [...(q.i0 === n - 1 ? [{ ...o, ty: 'in', k: k('in'), tp: q.e + q.d * (q.d > 0 ? TBP.tp1r : TBP.tp1Rs) * q.rk }] : []), ...(q.tk && q.tb >= n - 2 ? [{ ...o, ty: 'tp1', k: k('tp1') }] : [])] });
/* 자리 장부에 넣을 거래: [코인, 방향, 들어간 날, 나온 날(보유 중이면 0), 손절 폭, 날마다의 손익 R]. from(누군가의 매매 시작일)부터 들어간 것만 (장부가 커지지 않게) */
const tbRows = (sym, c, T, from = 0) => T.map(q => [sym, q.d, dayN(c[q.i0].t), q.i1 == null ? 0 : dayN(c[q.i1].t), +q.w.toFixed(6), q.N.map(v => +v.toFixed(5))]).filter(x => x[2] >= from);
/* 모든 신호를 따라갈 때 지금 들고 있는 거래: [코인, 방향, 들어간 날, 지금 손절선] (다른 신호의 근거를 셀 때 써요. 사이트 js/evid.js와 같게) */
const tbOpen = (sym, c, T) => T.filter(q => q.all && q.i1 == null).map(q => [sym, q.d, dayN(c[q.i0].t), +q.sp.toPrecision(8)]);
/* 계좌(시작일 = 1)와 위험 단계. 사이트 js/tbscan.js의 record와 같은 셈이에요 (시험이 두 곳이 같은지 봐요). L 자리를 얻은 거래 (들어간 순서), O 사용자의 설정, end 오늘 (진행 중인 날이라 단계를 정하지 않아요).
   risk 지금 B급 하나에 거는 위험 (계좌의 %), was 바뀌기 전, moved 단계가 바뀌었거나 멈춘 날, cut 그날의 낙폭 %, halt 새 진입을 멈춘 날 */
function tbStep(L, O, end){
  const R = k => O.tbu ? Math.max(O.tbk, Math.min(O.tbk * 2 ** k, O.tbt / 50)) : O.tbk, mul = x => x[1] < 0 ? TBP.mulS : x[4] < TBP.wA ? TBP.mulA : 1;
  let on = [], i = 0, eqv = 1, now = 1, peak = 1, lvl = 0, cnt = 0, base = 1, top = 0, moved = null, was = 0, cut = 0, halt = null;
  if(O.tbu && L.length) for(let t = L[0][2]; t < end && halt == null; t++){
    for(; i < L.length && L[i][2] <= t; i++) on.push([L[i], eqv * R(lvl) / 100 * mul(L[i])]);
    let un = 0; on = on.filter(([x, v]) => { const g = v * x[5][Math.min(t - x[2], x[5].length - 1)]; if(x[3] !== t){ un += g; return true } eqv += g; cnt++; return false });
    now = eqv + un; peak = Math.max(peak, now); top = now >= peak ? lvl : Math.max(top, lvl);
    const dn = (now / peak - 1) * 100, used = -dn / O.tbt, cap = used >= 0.8 ? 0 : used >= 0.6 ? Math.max(top - 1, 0) : 2; let nx = Math.min(lvl, cap);
    if(nx === lvl && lvl < cap && R(lvl + 1) > R(lvl) && cnt >= TBP.stepN && now >= base * (1 + 5 * R(lvl) / 0.25 / 100)) nx = lvl + 1;
    if(used >= 0.9) halt = t; if(nx !== lvl || halt != null){ moved = t; was = lvl; cut = dn }
    if(nx !== lvl){ lvl = nx; cnt = 0; base = now } }
  return { risk: R(lvl), was: R(was), moved, cut, halt };
}
/* 자리 장부 (사이트 돌파 탭과 같은 규칙): 매매 시작일부터 먼저 들어간 순서로, 같은 날이면 손절 폭이 좁은 것부터 tbn개까지, 그중 B급 롱은 tbb개까지. 정리한 날의 자리는 다음 날부터 비어요.
   자리에 든 코인은 끝날 때까지(끝난 날 포함) 새 신호를 보지 않고, 자리가 없어 못 담은 신호는 잊어요. 새 진입을 멈춘 뒤에 나온 거래는 자리를 얻지 못해요. end 오늘.
   took 자리를 얻은 거래, open 지금 보유 수, live 아직 들고 있거나 어제 · 오늘 끝난 것, busy(x) 그 신호가 날 때 이미 들고 있던 코인인지 */
function tbSeats(rows, o = {}, end = Math.floor(Date.now() / 864e5)){
  const O = tbOpt(o), { tbn, tbb, tbs, tbx } = O, from = Math.floor(Date.parse(tbs + 'T00:00:00Z') / 864e5), no = new Set(tbx.split(',')), nm = x => x[0].slice(0, -4), isB = x => x[1] > 0 && x[4] >= TBP.wA, id = x => `${x[0]}|${x[1]}|${x[2]}`, L = [], till = new Map(); let on = [];
  rows.filter(x => x[2] >= from && !no.has(nm(x))).sort((a, b) => a[2] - b[2] || a[4] - b[4] || TB_COINS.indexOf(nm(a)) - TB_COINS.indexOf(nm(b))).forEach(x => { const k = x[0] + x[1]; if(till.get(k) >= x[2] - 1) return; on = on.filter(q => !q[3] || q[3] >= x[2]); if(on.length >= tbn || (isB(x) && on.filter(isB).length >= tbb)) return; on.push(x); L.push(x); till.set(k, x[3] || Infinity) });
  const Q = tbStep(L, O, end), got = Q.halt == null ? L : L.filter(x => x[2] <= Q.halt), had = (x, t) => x[2] <= t && (!x[3] || x[3] >= t);
  return { ...Q, took: new Set(got.map(id)), open: got.filter(x => !x[3]).length, live: got.filter(x => !x[3] || x[3] >= end - 1).map(id), busy: x => got.some(q => q[0] === x.s && q[1] === x.d && had(q, dayN(x.t) - 1)) };
}
const tbPct = v => +v.toFixed(3) + '%';
/* 위험 단계가 어제 종가로 바뀌었거나 새 진입을 멈췄을 때 (사이트 돌파 탭의 알림과 같은 말) */
const tbStepText = Q => Q.halt != null ? `⛔ 추세 돌파 새로 담지 않기: 계좌가 고점보다 ${Math.abs(Q.cut).toFixed(1)}% 줄었어요\n들고 있는 것만 규칙대로 정리하세요. 원인을 확인한 뒤 돌파 탭에서 매매 시작일과 계좌를 새로 적으면 다시 시작해요`
  : `📐 추세 돌파 위험 단계가 ${tbPct(Q.was)}에서 ${tbPct(Q.risk)}로 ${Q.risk > Q.was ? '올랐어요' : '내렸어요'}\n오늘부터 새로 담는 수량에 반영돼요 (B급 기준. A급은 ${TBP.mulA}배, 숏은 ${TBP.mulS}배)`;
function tbText(x, seat, risk){
  const nm = coinNm(x.s), S = x.d < 0, sd = S ? '숏 ' : '', A = !S && x.w < TBP.wA, R = v => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(2) + 'R';
  if(x.ty === 'in') return `${S ? '🔻' : '🟢'} ${nm} 추세 돌파 ${S ? '숏' : '매수'} 신호 확정${A ? ' ★' : ''} (일봉${S ? ', 시험 단계' : ''})\n이번 봉 시가 ${fmt(x.e)} ${S ? '숏' : '진입'} · 손절 ${fmt(x.sl)} · 1차 익절 ${fmt(x.tp)}\n손절 폭 ${x.w.toFixed(1)}%${S ? '' : A ? ' = A급 ★ (비트코인이 고점을 넘은 날)' : ' = B급'} · 위험은 계좌의 ${tbPct(risk * (S ? TBP.mulS : A ? TBP.mulA : 1))} · 자리 ${seat}`;
  if(x.ty === 'tp1') return `🎯 ${nm} ${sd}1차 익절 자리 도달 (일봉)\n진입 ${fmt(x.e)} · 33% 익절 뒤 손절을 본절 ${fmt(x.e)}로`;
  return `${x.kind === 1 ? (x.net >= 0 ? `⚪ ${nm} ${sd}손절선에서 정리` : `🔴 ${nm} ${sd}손절`) : x.kind === 4 ? `🟠 ${nm} 숏 정리 (큰 하락장 끝)` : `🟠 ${nm} ${sd}청산선 ${S ? '위' : '아래'}로 마감, 청산`} (일봉)\n규칙상 결과 ${R(x.net)} (수수료 ${TBP.fee}% 뺌)`;
}
const dayK = async (sym, n) => { let d = null;
  if(Date.now() - BN_BLOCK.at > 6e5){ try{ d = await getJ(`https://fapi.binance.com/fapi/v1/klines?symbol=${sym}&interval=1d&limit=${n}`) }catch(e){ bnFail(e) } }
  if(!d && !/^1000/.test(sym)) d = await getJ(`https://data-api.binance.vision/api/v3/klines?symbol=${sym}&interval=1d&limit=${n}`);
  if(!d) throw new Error('no data'); return d.map(k => ({ t: Math.floor(k[0] / 1000), o: +k[1], h: +k[2], l: +k[3], c: +k[4] })) };
/* 비트코인 장세 (10분 보관, 하루가 바뀌면 새로: 어제 종가가 확정된 값이어야 해요) */
const btcMk = () => memo('tb:btc:' + Math.floor(Date.now() / 864e5), 6e5, async () => { const P = TBP, r = await dayK('BTCUSDT', 900), MK = {}; let s = 0;
  r.forEach((b, i) => { s += b.c; if(i >= P.maN) s -= r[i - P.maN].c; if(i >= P.maN - 1) MK[dayN(b.t)] = [b.c > s / P.maN ? 1 : 0, i >= P.momN ? (b.c < r[i - P.momN].c ? 1 : 0) : null, i >= P.n && b.c > Math.max(...r.slice(i - P.n, i).map(x => x.h)) ? 1 : 0] });
  if(!MK[Math.floor(Date.now() / 864e5) - 1]) throw new Error('no btc'); return MK });
/* 그날 일봉이 마감된 장세: 상승장 1 · 큰 하락장 -1 · 약한 하락장 0 (사이트 돌파 탭과 같은 말) */
const tbMode = m => !m ? null : m[0] ? 1 : m[1] ? -1 : 0;
const TB_MODE = { '1': `상승장\nBTC 일봉이 ${TBP.maN}일 평균 위에서 마감했어요. 숏은 정리하고 이제 롱 신호를 봐요`, '-1': `큰 하락장\nBTC 일봉이 ${TBP.maN}일 평균과 ${TBP.momN}일 전 가격보다 낮게 마감했어요. 롱은 쉬고 숏만 봐요 (시험 단계)`, '0': '약한 하락장\n방향이 애매한 구간이에요. 숏은 정리하고 새 진입은 쉬어요' };
const TB_BK = 4;   /* 장부의 판: 코인 목록이나 규칙이 바뀌면 올려요. 그날 아침에 예전 규칙으로 적어 둔 장부를 쓰지 않게 */
async function tbAlerts(env, recs){
  const want = recs.filter(([, r]) => (r.opt || {}).tb === true); if(!want.length) return;
  const mi = Math.floor(Date.now() / 6e4), d0 = Math.floor(mi / 1440), g = mi % 6, first = (MEM.get('tb:day') || {}).v !== d0 && +(await env.WUHO.get('tb:day') || 0) !== d0;   /* first: 오늘 장부를 아직 정산하지 않았어요 */
  if(!first) MEM.set('tb:day', { at: Date.now(), v: d0 });
  const MK = await btcMk().catch(() => null); if(!MK) return;   /* 장세를 모르면 신호로 치지 않아요 */
  const U = want.map(cr => ({ cr, O: tbOpt(cr[1].opt || {}) })), from = Math.min(...U.map(u => Math.floor(Date.parse(u.O.tbs + 'T00:00:00Z') / 864e5))), sig = U.map(u => u.cr[0] + Object.values(u.O).join()).join('|');   /* sig: 누가 어떤 자리 규칙으로 켜 두었는지 */
  const good = q => !!q && q.d === d0 && q.v === TB_BK && q.from <= from, book = { d: d0, v: TB_BK, from, miss: 0, tr: [], op: [], ev: [] };
  await Promise.all(TB_COINS.filter((_, i) => i % 6 === g).map(async b => { const s = b + 'USDT'; try{ const c = await dayK(s, 499); if(c.length <= 25) return; if(dayN(c[c.length - 1].t) !== d0) throw 0;   /* 새 일봉이 아직이면 다음 차례에 */
    const T = tbCalc(c, MK, from); book.tr.push(...tbRows(s, c, T, from)); book.op.push(...tbOpen(s, c, T)); book.ev.push(...tbEvents(s, c, T)) }catch(e){ book.miss++ } }));
  /* 이 묶음의 오늘 장부: 하루에 한 번만 써요 (못 받은 코인이 줄었거나, 누가 매매 시작일을 더 앞으로 옮겼으면 다시) */
  const bk = 'tb:bk:' + g; let had = (MEM.get(bk) || {}).v; if(!good(had)) had = JSON.parse(await env.WUHO.get(bk) || 'null');
  const fresh = !good(had) || book.miss < had.miss; if(fresh) await env.WUHO.put(bk, JSON.stringify(book)); { const q = fresh ? book : had; had = { d: q.d, v: q.v, from: q.from, miss: q.miss } } MEM.set(bk, { at: Date.now(), v: had });
  if(first && mi % 1440 < 5) return;
  /* 지금 누군가의 자리에 든 거래 (아침에 정산하면서 적어 둬요). 장중에는 그 거래가 1차 익절이나 손절에 닿았을 때만 여섯 묶음을 다시 읽어요. 켜 둔 사람이나 자리 규칙, 장부가 바뀌었으면 다시 골라요 */
  const mine = q => !!q && q.d === d0 && q.sig === sig; let M = null; if(!first && !fresh){ M = (MEM.get('tb:mine') || {}).v; if(!mine(M)) M = JSON.parse(await env.WUHO.get('tb:mine') || 'null'); if(mine(M)) MEM.set('tb:mine', { at: Date.now(), v: M }); else M = null }
  const hit = M && book.ev.filter(x => M.p.includes(x.p)); if(M && !hit.length) return;
  const seen = JSON.parse(await env.WUHO.get('tb:seen') || '[]'), isNew = x => !seen.includes(x.k); if(M && !hit.some(isNew)) return;
  const B = (await Promise.all([0, 1, 2, 3, 4, 5].map(i => env.WUHO.get('tb:bk:' + i)))).map((x, i) => i === g && book.miss <= had.miss ? book : JSON.parse(x || 'null')).filter(good);
  if(B.length < 6 || (first && mi % 1440 < 12 && B.some(q => q.miss))) return;   /* 여섯 묶음이 다 모이면. 못 받은 코인은 한 번 더 기다렸다가 빼고 정산해요 */
  const rows = B.flatMap(q => q.tr); let mode = null; U.forEach(u => u.Q = tbSeats(rows, u.O, d0)); const live = new Set(U.flatMap(u => u.Q.live));
  if(!M){ const q = { d: d0, sig, p: [...live] }; await env.WUHO.put('tb:mine', JSON.stringify(q)); MEM.set('tb:mine', { at: Date.now(), v: q }) }
  const E = (first ? B.flatMap(q => q.ev) : book.ev).filter(x => (x.ty === 'in' || live.has(x.p)) && isNew(x));
  if(first){ const m = tbMode(MK[d0 - 1]), was = await env.WUHO.get('tb:mode'); if(m != null && String(m) !== was){ await env.WUHO.put('tb:mode', String(m)); if(was != null) mode = m }
    await env.WUHO.put('tb:day', String(d0)); MEM.set('tb:day', { at: Date.now(), v: d0 }) }
  if(E.length) await env.WUHO.put('tb:seen', JSON.stringify([...E.map(x => x.k), ...seen].slice(0, 400)));
  /* 자리는 사람마다 달라요 (자리 수 · 시작일 · 뺄 코인). on 자리를 얻은 새 신호, off 자리가 없어 건너뛰는 신호 (이미 들고 있는 코인은 빼고). 보낸 신호 기록에는 누구에게 보냈는지도 적어요 */
  const IN = E.filter(x => x.ty === 'in').sort((a, b) => a.w - b.w); U.forEach(u => { const no = u.O.tbx.split(','); u.on = IN.filter(x => u.Q.took.has(x.p)); u.off = IN.filter(x => !u.Q.took.has(x.p) && !u.Q.busy(x) && !no.includes(x.s.slice(0, -4)) && x.t >= Date.parse(u.O.tbs + 'T00:00:00Z') / 1000) });
  IN.forEach(x => { const to = U.filter(u => u.on.includes(x)).map(u => u.cr[0]); if(to.length) sigLog('tb', '1d', { ...x, to }, x.t) });
  for(const { cr, O, Q, on, off } of U){ const step = first && Q.moved === d0 - 1, out = [], G = (x, t) => ({ src: 'tb', tf: '1d', d: x.d, t });
    for(const x of on.slice(0, 8)) if(x.ev === undefined) x.ev = await evOf(env, { src: 'tb', s: x.s, d: x.d, t: x.t, at: x.t, e: x.e });
    if(mode != null) out.push({ s: 'BTCUSDT', text: '🧭 시장 바뀜: ' + TB_MODE[mode] });
    if(step) out.push({ text: tbStepText(Q) });
    E.filter(x => x.ty !== 'in' && Q.took.has(x.p)).forEach(x => out.push({ s: x.s, text: tbText(x), g: G(x) }));
    on.forEach((x, i) => { out.push({ s: x.s, text: evAdd(tbText(x, `${Q.open - on.length + i + 1}/${O.tbn}`, Q.risk), x.ev), g: G(x, x.t), sg: nqOf(['tb', '1d', { ...x, tp: 0 }, x.t], x.ev) }) });
    if(off.length && (step || on.length || E.some(x => x.ty === 'out' && x.kind !== 1 && Q.took.has(x.p)))) out.push({ s: off[0].s, g: G(off[0], off[0].t), text: `⏭ ${Q.halt != null ? '새 진입을 멈춰서' : '자리가 없어'} 건너뛰는 신호 ${off.length}개 (일봉)\n${off.map(x => coinNm(x.s) + (x.d < 0 ? ' 숏' : ' 롱')).join(', ')}` });
    await sayAll(env, cr, out, '추세 돌파 (일봉)') }
}
/* 한 번에 셋이 넘으면 한 통으로 묶어요 (1분에 보낼 수 있는 요청 수가 정해져 있어서). 단추는 코인마다 하나씩 (8개까지). 코인이 없는 소식(s 없음)은 돌파 탭을 여는 단추 */
async function sayAll(env, cr, L, nm){
  if(!L.length) return; if(L.length <= 3 || quietNow(cr[1].opt)){ for(const x of L) await tellSig(env, cr, x.text, x.s ? chartBtn(env, { sym: x.s, m: 'futures', g: x.g }) : panelBtn(env, 'tb'), [x.sg]); return }
  await tell(env, cr, `📋 ${nm} 새 소식 ${L.length}개\n\n${L.map(x => x.text).join('\n\n')}`.slice(0, 4000), chartBtns(env, L.filter(x => x.s).map(x => ({ sym: x.s, g: x.g }))));
}
/* ---------- 13) 보낸 신호 기록 ---------- 사이트의 "성적" 탭이 받아 가서, 사이트가 닫혀 있을 때 온 알림도 채점해요 (GET /signals/:code). 1분 실행이 끝날 때 한 번만 써요 */
const SG = [];
const sigLog = (src, tf, x, at) => SG.push({ src, tf, s: x.s, d: x.d, e: x.e, sl: x.sl, ...(x.tp > 0 && src !== 'tb' ? { tp: x.tp } : {}), t: x.t, at, ...(x.f ? { f: x.f } : {}), ...(x.x ? { x: x.x } : {}), ...(x.to ? { to: x.to } : {}) });   /* to = 받은 사람의 코드 (사람마다 다른 신호만. 밖으로는 내보내지 않아요), x = 엘리엇의 [익절1, 익절2, 익절3, 익절3까지 보유하면 1] (근거를 셀 때 써요) */
async function sigSave(env){ if(!SG.length) return; const id = x => [x.src, x.tf, x.s, x.d, x.t].join('|'), old = JSON.parse(await env.WUHO.get('sg:log') || '[]'), has = new Set(old.map(id)), n = Math.floor(Date.now() / 1000), add = SG.splice(0).filter(x => !has.has(id(x)) && has.add(id(x))).map(x => ({ ...x, n }));
  if(add.length) await env.WUHO.put('sg:log', JSON.stringify([...add, ...old].slice(0, 300))) }

/* ---------- 15) 신호의 근거 ----------
   새 신호를 보낼 때, 같은 코인에서 다른 규칙이 14일 안에 낸 신호 가운데 아직 끝나지 않은 것을 찾아 "근거 3: 돌파(2일 전) · 스윕롱(5시간 전)도 같은 방향"이나 "반대 신호: …"를 한 줄 덧붙여요.
   세는 규칙은 사이트 js/evid.js의 count와 같아요 (시험이 두 곳이 같은지 봐요). 서버는 켜 둔 스캐너의 신호만 알아서, 찾은 게 없으면 "없다"고 하지 않고 아무것도 적지 않아요.
   찾는 곳: 추세 돌파는 일봉 장부(tb:bk의 op. 자리와 상관없이 모든 신호를 따라간 거래), 통합의 파동은 u4:st, 나머지는 보낸 신호 기록(sg:log)을 봉으로 다시 따라가서 손절 · 목표 · 기한에 닿지 않은 것.
   신호가 난 때만 돌고(하루 몇 번), 그 코인에 살펴볼 기록이 있을 때만 봉을 받고, KV에 새로 쓰는 것은 없어요 */
const EV = { win: 14 * 86400, need: 2, gone: { sc_bss: 144 * 900, sc_osb: 96 * 900 },   /* gone = 15분봉 규칙의 보유 기한(초) */
  src: { tb: ['trend', '돌파'], ews: ['ew', '엘리엇'], sc_u4: ['wave', '통합 파동'], sc_bs4: ['sweep', '스윕4H'], sc_bsl: ['sweep', '스윕롱'], sc_bss: ['sweep', '스윕숏'], sc_osb: ['flush', '투매 반등'] } };
const EV_ON = new Set();   /* 지금 누군가 켜 둔 스캐너 (/opt 이름). 끈 스캐너의 장부는 옛것이라 보지 않아요 */
const evCount = (x, L) => { const same = new Map(), opp = new Map(), by = (a, b) => b.at - a.at;
  L.forEach(y => { if((y.fam === x.fam && y.d === x.d) || !(y.at <= x.at) || x.at - y.at >= EV.win) return; const M = y.d === x.d ? same : opp, o = M.get(y.fam); if(!o || y.at > o.at) M.set(y.fam, y) });
  return { same: [...same.values()].sort(by), opp: [...opp.values()].sort(by), pick: same.size >= EV.need && !opp.size } };
/* 보낸 신호 x가 아직 살아 있는지. B = 신호 봉부터 지금까지의 봉. 엘리엇은 봉 안에서 체결되니 체결된 봉에서는 손절만 보고, 나눠 익절하는 숏은 익절1 뒤 손절을 진입가로, 익절2 뒤 익절1로 옮기고, 스윕4H 숏은 1.5R을 벌고 마감한 봉 뒤로 손절을 옮겨요 */
const b4Move = (x, c) => { const q = x.src === 'sc_bs4' && x.d < 0 && x.at >= B4.since ? B4.addAt(x.e, Math.abs(x.e - x.sl), c) : null; return q ? q.sl : null };   /* 신호 x가 4시간봉 종가 c에서 옮길 손절 (아니면 null) */
const evLive = (x, B) => { const { d, x: T } = x, ew = x.src === 'ews'; let s = x.sl;
  for(const b of B){ if(b.t < (ew ? x.t : x.at)) continue; const bad = d > 0 ? b.l : b.h, good = d > 0 ? b.h : b.l, hit = p => p > 0 && (good - p) * d >= 0; if((bad - s) * d <= 0) return false; if(ew && b.t === x.t) continue;
    if(hit(T ? T[2] : x.tp)) return false; if(T && !T[3]){ if(hit(T[1])) s = T[0]; else if(hit(T[0]) && s === x.sl) s = x.e } if(s === x.sl){ const m = b4Move(x, b.c); if(m) s = m } } return true };
/* 신호 하나의 근거. g = { src, s, d, at 확정된 때, e 진입가 }, have = 이미 받은 이 코인의 봉 { c4, c15 }, B = 이번 1분의 요청 예산. 봉을 못 받으면 null (줄을 안 적어요) */
async function evOf(env, g, have = {}, B){ try{
  const now = Date.now() / 1000, L = [], put = (src, y) => L.push({ ...y, src, fam: EV.src[src][0] }), on = (sl, d) => !(sl > 0 && (g.e - sl) * d <= 0);
  const A = [...SG, ...JSON.parse(await env.WUHO.get('sg:log') || '[]')].filter(y => y.s === g.s && /^(ews|sc_bs[s4l]|sc_osb)$/.test(y.src) && g.at - y.at < EV.win && !(EV.gone[y.src] && now >= y.at + EV.gone[y.src])), H = A.filter(y => y.tf === '4h'), Q = A.filter(y => y.tf === '15m');
  if(H.length){ const c = have.c4 || await kOf(g.s, '4h', 90, B); H.filter(y => evLive(y, c)).forEach(y => put(y.src, y)) }
  if(Q.length){ const c = have.c15 || await kOf(g.s, '15m', 150, B); Q.filter(y => evLive(y, c)).forEach(y => put(y.src, y)) }
  const i = TB_COINS.indexOf(g.s.slice(0, -4)), bk = i >= 0 && EV_ON.has('tb') ? JSON.parse(await env.WUHO.get('tb:bk:' + i % 6) || 'null') : null;
  if(bk && bk.d >= Math.floor(now / 86400) - 1) (bk.op || []).forEach(r => { if(r[0] === g.s && on(r[3], r[1])) put('tb', { d: r[1], at: r[2] * 86400 }) });
  const u = EV_ON.has('u4') ? (await u4Load(env)).pos[g.s] : null; if(u && on(u.al, u.d)) put('sc_u4', { d: u.d, at: u.t + 14400 });
  return evCount({ fam: EV.src[g.src][0], d: g.d, at: g.at }, L) }catch(e){ return null } }
const evAgo = t => { const h = (Date.now() / 1000 - t) / 3600; return h < 1 ? '방금' : h < 48 ? `${Math.round(h)}시간 전` : `${Math.round(h / 24)}일 전` };
const evNm = y => EV.src[y.src][1] + (y.src === 'ews' && y.f ? ' ' + y.f[0] + (/A급/.test(y.f) ? ' A급' : '') : '');
/* 알림에 붙일 한 줄 (사이트 알림과 같은 말), 여러 신호를 한 통에 묶을 때 줄 끝에 붙일 짧은 표시 */
const evLine = r => { if(!r) return ''; const l = L => L.map(y => `${evNm(y)}(${evAgo(y.at)})`).join(' · '); return [r.same.length ? `${r.pick ? '⭐ ' : ''}근거 ${r.same.length + 1}: ${l(r.same)}도 같은 방향` : '', r.opp.length ? `⚠ 반대 신호: ${l(r.opp)}` : ''].filter(Boolean).join(' / ') };
const evTag = r => !r ? '' : r.opp.length ? ' · 반대 신호 있음' : r.same.length ? ` · ${r.pick ? '⭐' : ''}근거 ${r.same.length + 1}` : '';
const evAdd = (text, r) => { const t = evLine(r); return t ? `${text}\n${t}` : text };

/* ---------- 16) 밤 신호 모아 두기 ----------
   opt.qh = [시작 시각, 끝 시각] (한국 시간, 예: [23, 8]). 그동안 새로 난 신호는 보내지 않고 KV(nq:코드)에 모아 두었다가, 끝나는 시각에 한 통으로 보내요. 그때 가격으로 아직 들어갈 수 있는지까지 적어요.
   가격 알림 · "내가 든 것" · 공지와 뉴스 · 경제 일정은 밤에도 그대로 와요. 1분 실행 한 번에 난 것은 모아서 한 번만 써요 */
const quietNow = o => { const q = o && o.qh; if(!Array.isArray(q) || q[0] === q[1]) return false; const h = new Date(Date.now() + 9 * 36e5).getUTCHours(); return q[0] < q[1] ? h >= q[0] && h < q[1] : h >= q[0] || h < q[1] };
const qhOf = v => { const h = x => Math.max(0, Math.min(23, Math.round(+x) || 0)); return Array.isArray(v) && v.length === 2 && h(v[0]) !== h(v[1]) ? [h(v[0]), h(v[1])] : 0 };
const NQ = [];   /* [코드, 모아 둘 것 { at, x 글, g 신호들 }] */
/* 모아 둘 신호 하나: sg = sigLog에 넘기는 모양, r = 근거 */
const nqOf = (sg, r) => { if(!sg) return null; const [src, tf, x, at] = sg; return { src, tf, s: x.s, d: x.d, e: x.e, sl: x.sl, ...(x.tp > 0 ? { tp: x.tp } : {}), t: x.t, at, nm: EV.src[src][1] + (src === 'ews' && x.f ? ' ' + x.f[0] : ''), n: r ? r.same.length + 1 : 0, ...(r && r.pick ? { p: 1 } : {}), ...(r && r.opp.length ? { o: 1 } : {}) } };
/* 사이트가 보낸 신호(POST /push의 q, js/night.js가 만들어요)를 같은 모양으로. 모양과 숫자, 길이를 다시 봐요. lim = 지정가가 이때까지만 유효, cx = 체결 전에 닿으면 취소되는 가격 */
const SRC_RE = /^[a-z0-9_]{2,8}$/, TF_RE = /^\d{1,2}[mhdwM]$/, SYM_RE = /^[A-Z0-9]{2,20}USDT$/;
const nqIn = q => q && SRC_RE.test(q.src) && TF_RE.test(q.tf) && SYM_RE.test(q.s) && +q.e > 0 && +q.sl > 0 && +q.at > 0 ? { src: q.src, tf: q.tf, s: q.s, d: q.d < 0 ? -1 : 1, e: +q.e, sl: +q.sl, ...(+q.tp > 0 ? { tp: +q.tp } : {}), ...(+q.lim > 0 ? { lim: +q.lim, ...(+q.cx > 0 ? { cx: +q.cx } : {}) } : {}), t: Math.floor(+q.t) || 0, at: Math.floor(+q.at), nm: String(q.nm || '').slice(0, 20), n: Math.max(0, Math.min(9, Math.floor(+q.n) || 0)), ...(q.p ? { p: 1 } : {}), ...(q.o ? { o: 1 } : {}) } : null;
/* 신호 알림 보내기. 모아 두는 시간이면 적어만 둬요. L = 글에 담긴 새 신호들, whole = 아침에 줄이지 않고 따로 보낼 글 (엘리엇 오전 9시 정리) */
const tellSig = async (env, cr, text, extra, L, whole) => { if(!quietNow(cr[1].opt)) return tell(env, cr, text, extra); NQ.push([cr[0], { at: Math.floor(Date.now() / 1000), x: String(text).slice(0, whole ? 3900 : 1500), g: (L || []).filter(Boolean), ...(whole ? { w: 1 } : {}) }]) };
async function nqSave(env){ if(!NQ.length) return; const M = new Map(); NQ.splice(0).forEach(([c, x]) => M.has(c) ? M.get(c).push(x) : M.set(c, [x]));
  for(const [c, L] of M){ const old = JSON.parse(await env.WUHO.get('nq:' + c) || '[]'); await env.WUHO.put('nq:' + c, JSON.stringify([...old, ...L].slice(-80))) } }
/* 지금 어떤지: sl 손절 · tp 목표에 닿음, rule 옮긴 손절에 닿음 (스윕4H 숏), none 지정가가 체결되지 않고 끝남, wait 지정가가 아직 대기 중. 아니면 진입가에서 손절 폭의 몇 배(r)만큼 왔는지로 near(0.3배 안: 아직 들어갈 수 있다고 봐요) · far.
   사이트의 채점(js/siglog.js의 grade)과 "지금" 탭의 기준과 같아요. 체결된 봉에서는 목표를 세지 않아요 (봉 안의 순서를 몰라서) */
const NEAR = .3, nqNow = (x, c) => { if(!c || !c.length) return { k: '' }; let on = !x.lim, sl = x.sl; const bs = c.length > 1 ? c[1].t - c[0].t : 900, hit = (v, p) => (v - p) * x.d;
  for(const b of c){ if(b.t < x.at) continue; const fill = !on, up = x.d > 0 ? b.h : b.l, dn = x.d > 0 ? b.l : b.h;
    if(!on){ if(b.t >= x.lim) return { k: 'none' }; on = hit(dn, x.e) <= 0; if(!on){ if(x.cx > 0 && hit(up, x.cx) >= 0) return { k: 'none' }; continue } }
    if(hit(dn, sl) <= 0) return { k: sl === x.sl ? 'sl' : 'rule' }; if(x.tp > 0 && !fill && hit(up, x.tp) >= 0) return { k: 'tp' };
    if(sl === x.sl && b !== c[c.length - 1] && (b.t + bs) % 14400 === 0) sl = b4Move(x, b.c) || sl }
  const px = c[c.length - 1].c, r = hit(px, x.e) / Math.abs(x.e - x.sl); return { k: !on ? 'wait' : Math.abs(r) <= NEAR ? 'near' : 'far', px, r } };
async function nqText(env, A, qh){
  /* 같은 신호가 두 번 모였으면(스캐너 알림과 "오늘 볼 신호") 하나만. 근거를 더 많이 센 쪽을 남겨요 */
  const M = new Map(), rank = x => (x.p ? 10 : 0) + x.n; A.flatMap(x => x.g || []).forEach(x => { const k = [x.src, x.tf, x.s, x.d, x.t].join('|'), o = M.get(k); if(!o || rank(x) > rank(o)) M.set(k, x) });
  const G = [...M.values()], S = [...new Set(G.map(x => x.s))].slice(0, 15), K = {}, B = { n: 18 }, now = Date.now() / 1000;
  for(let i = 0; i < S.length; i += 5) await Promise.all(S.slice(i, i + 5).map(async s => { try{ K[s] = await kOf(s, '15m', Math.max(2, Math.min(200, Math.ceil((now - Math.min(...G.filter(x => x.s === s).map(x => x.at))) / 900) + 2)), B) }catch(e){} }));
  const R = v => Math.abs(v) < .05 ? '0R' : `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}R`, T = G.map(x => ({ ...x, z: nqNow(x, K[x.s]) })).sort((a, b) => (b.p || 0) - (a.p || 0) || b.n - a.n || b.at - a.at), of = (...k) => T.filter(x => k.includes(x.z.k)), hd = x => `${x.p ? '⭐ ' : ''}${coinNm(x.s)} ${x.d > 0 ? '롱' : '숏'} ${x.nm}${x.o ? ' (반대 신호 있음)' : x.n > 1 ? ` (근거 ${x.n})` : ''}`;
  const near = of('near'), far = of('far'), wait = of('wait'), fin = of('sl', 'tp', 'none', 'rule'), un = of(''), pr = x => `· ${hd(x)} · ${x.lim ? '지정가' : '진입'} ${fmt(x.e)} · 손절 ${fmt(x.sl)}${x.tp > 0 ? ` · 목표 ${fmt(x.tp)}` : ''}${x.z.px ? ` · 지금 ${fmt(x.z.px)}${x.z.k === 'wait' ? '' : ` (${R(x.z.r)})`}` : ''}`;
  /* 신호로 풀어 적지 못한 글(손절 이동 · 종료 · 사이트가 모아 보낸 글)은 앞의 몇 줄만 */
  const etc = A.filter(x => !(x.g || []).length).flatMap(x => { const L = x.x.split('\n').filter(Boolean); return ['· ' + L.slice(0, 2).join(' · ').slice(0, 160), ...L.slice(2, 5).map(y => '  ' + y.slice(0, 120))] });
  const n = T.length || A.length, W = [`☀️ 밤사이 ${T.length ? '새 신호' : '소식'} ${n}개${near.length ? ` · 아직 들어갈 수 있는 것 ${near.length}개` : ''}`, `${qh ? `${qh[0]}시부터 ${qh[1]}시까지 ` : ''}모아 둔 것이에요`];
  if(near.length) W.push('■ 아직 진입가 근처', ...near.map(pr)); if(far.length) W.push('■ 진입가에서 멀어짐 (따라 들어가면 손익비가 달라져요)', ...far.map(pr)); if(wait.length) W.push('■ 지정가 대기 중 (아직 체결 안 됨)', ...wait.map(pr)); if(un.length) W.push('■ 지금 가격을 못 받음', ...un.map(pr));
  if(fin.length) W.push('■ 이미 끝남', '· ' + fin.map(x => `${coinNm(x.s)} ${x.d > 0 ? '롱' : '숏'} ${x.nm} ${{ sl: '손절', tp: '목표', none: '체결 안 됨', rule: '정리' }[x.z.k]}`).join(', ')); if(etc.length) W.push('■ 그 밖의 소식', ...etc);
  const P = [...near, ...wait, ...far, ...un]; return { text: W.join('\n').slice(0, 3900), btn: chartBtns(env, (P.length ? P : [{ s: 'BTCUSDT' }]).map(x => ({ sym: x.s, g: x.src ? { src: x.src, tf: x.tf, d: x.d, t: x.t } : undefined }))) };
}
/* 조용한 시간이 끝났으면(또는 껐으면) 모아 둔 것을 보내요. 5분에 한 번 봐요 (끝나는 시각은 늘 5로 나눠떨어져서 바로 가요). 보냈으면 true */
async function nqSend(env, recs){ if(Math.floor(Date.now() / 6e4) % 5) return false; let sent = false;
  for(const cr of recs){ if(quietNow(cr[1].opt)) continue; const k = 'nq:' + cr[0], A = JSON.parse(await env.WUHO.get(k) || '[]'); if(!A.length) continue; sent = true; await env.WUHO.delete(k); const L = A.filter(x => !x.w), q = L.length && await nqText(env, L, (cr[1].opt || {}).qh); if(q) await tell(env, cr, q.text, q.btn);
    for(const x of A) if(x.w) await tell(env, cr, x.x, chartBtn(env, { sym: 'BTCUSDT', m: 'futures' })) }
  return sent }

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
  if(Date.now() - BN_BLOCK.at > 6e5){ try{ d = await getJ(`https://fapi.binance.com/fapi/v1/klines?symbol=${sym}&interval=15m&limit=400`) }catch(e){ bnFail(e) } }
  if(!d) d = await getJ(`https://data-api.binance.vision/api/v3/klines?symbol=${sym}&interval=15m&limit=400`);
  return d.map(k => ({ t: Math.floor(k[0] / 1000), o: +k[1], h: +k[2], l: +k[3], c: +k[4] })) };
async function bsAlerts(env, recs){
  const want = recs.filter(([, r]) => (r.opt || {}).bs === true); if(!want.length) return;
  if(Math.floor(Date.now() / 6e4) % 15 !== 1) return;   /* scanAlerts의 bsNow와 같은 1분 */
  const found = [];
  await Promise.all(BS_COINS.map(async b => { try{ const sym = b + 'USDT', c = await k15(sym); if(c.length < 120) return; const x = bsCalc(c); if(!x) return;
    found.push({ key: `bs:${sym}:${c[x.i].t}`, sym, c15: c, sg: ['sc_bss', '15m', { s: sym, d: -1, e: x.e, sl: x.stp, tp: x.tgt, t: c[x.i].t }, c[x.i].t + 900], text: `🔻 ${b} 박스 스윕 실패 숏 (15분봉)\n진입 ${fmt(x.e)} · 손절 ${fmt(x.stp)} · 목표 ${fmt(x.tgt)} (3R)` }) }catch(e){} }));
  if(!found.length) return;
  const seen = JSON.parse(await env.WUHO.get('bs:seen') || '[]'), fresh = found.filter(x => !seen.includes(x.key)); if(!fresh.length) return;
  await env.WUHO.put('bs:seen', JSON.stringify([...fresh.map(x => x.key), ...seen].slice(0, 400))); fresh.forEach(x => sigLog(...x.sg));
  for(const x of fresh){ const r = await evOf(env, { src: x.sg[0], s: x.sym, d: -1, at: x.sg[3], e: x.sg[2].e }, { c15: x.c15 }); await Promise.all(want.map(cr => tellSig(env, cr, evAdd(x.text, r), chartBtn(env, { sym: x.sym, m: 'futures', g: sgOf(x.sg) }), [nqOf(x.sg, r)]))) }
}

/* ---------- 9) 시장 투매 · 투매 반등 A (15분봉), 박스 스윕 실패 롱 v2 · 숏 스캐너 v6 (4시간봉), 엘리엇 타점 A급 롱 · 숏 (4시간봉) ----------
   사이트 지표 기본값과 같은 규칙이에요. 모두 기본 꺼짐 (/opt 의 fl · bl · b4 · bo · ew, 봇 명령 /fl · /bl · /b4 · /bo · /ew).
   무료 요금제 한도(1분 실행에 CPU 10ms 남짓 · 바깥 요청 50개 · KV 쓰기 하루 1,000번) 안에서 돌도록, 1분에 조금씩 시각으로 나눠 보고 KV에는 알릴 때만 써요.
   - 시장 투매: 15분봉이 마감되고 2분 뒤, 비트코인 선물 15분봉·4시간봉으로 판단해요 (24시간 -7% 이하 또는 4시간 RSI 25 이하). 켜지면 한 번 알려요.
   - 투매 반등 A: 시장 투매가 2시간 넘게 이어지는 동안만, 선물 거래대금 상위 120코인을 15분봉마다 1분에 10개씩 훑어요 (4시간 RSI 30 이하 · 7일 -30% 이하 코인의 강한 반등 캔들).
   - 박스 스윕 실패 롱 · 숏: 4시간봉이 마감되고 2분 뒤부터 1분에 4코인씩, 새 봉을 못 받은 코인이 있으면 한 번 더 봐요 (통합의 파동도 같은 봉으로 같이 봐요, 아래 14번). 롱은 주요 20코인에서 4시간 EMA200 위일 때만, 숏은 12코인에서 EMA200 + 3% 아래이고 시장 펀딩비가 0보다 클 때만. 든 숏에 한 번 더 얹거나 손절을 옮길 때도 알려요.
     밤 9시(한국)에 마감된 봉에서는 자는 동안 걸어 둘 수 있는 숏도 모아서 한 통으로 보내요 (/opt 의 bo, 18번).
   - 엘리엇: 장세(비트코인 현물 일봉 50·200일 평균)에 맞는 타점이 나올 수 있는 날에만, 거래대금 상위 30코인을 1분에 1개씩 돌아가며 봐요 (한 코인은 31분에 한 번).
     하루가 바뀐 뒤 첫 바퀴에서는 걸어 둘 주문 · 지금 들어가도 되는 자리 · 빼야 할 주문도 모아서 오전 9시 정리를 한 통 보내요.
     A급 롱 ①② = 회복장·상승장이고 알트가 비트코인보다 뒤처진 날, 숏 ⑥ = 상승장인데 알트가 뒤처지지 않은 날, 숏 ④⑦ = 조정장, 숏 ③ = 하락장에서 비트코인이 전일 종가로 30일 신저가를 쓴 다음 날. */
const coinNm = s => s.replace(/USDT$/, '').replace(/^1000/, '');
/* 바이낸스 선물 봉 (막혔으면 현물). B.n = 이번 1분에 더 보낼 수 있는 요청 수, end = 이 시각(ms)까지의 옛날 봉 */
const kOf = async (sym, tf, lim, B, spot, end) => { let d = null; const E = end ? '&endTime=' + end : '';
  const take = () => { if(B){ if(B.n <= 0) throw new Error('budget'); B.n-- } };
  if(!spot && Date.now() - BN_BLOCK.at > 6e5){ take(); try{ d = await getJ(`https://fapi.binance.com/fapi/v1/klines?symbol=${sym}&interval=${tf}&limit=${lim}${E}`) }catch(e){ bnFail(e) } }
  if(!d && !/^1000/.test(sym)){ take(); d = await getJ(`https://data-api.binance.vision/api/v3/klines?symbol=${sym}&interval=${tf}&limit=${Math.min(lim, 1000)}${E}`) }
  if(!d) throw new Error('no data'); return d.map(k => ({ t: Math.floor(k[0] / 1000), o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5] })) };
/* 사이트와 같은 계산: ATR·RSI = RMA(첫 값은 단순 평균), EMA(첫 값은 단순 평균) */
const atrW = (c, p) => { const o = new Array(c.length).fill(null); let r = null, s = 0;
  for(let i = 0; i < c.length; i++){ const b = c[i], tr = i === 0 ? b.h - b.l : Math.max(b.h - b.l, Math.abs(b.h - c[i - 1].c), Math.abs(b.l - c[i - 1].c));
    if(r == null){ s += tr; if(i === p - 1){ r = s / p; o[i] = r } } else { r = (r * (p - 1) + tr) / p; o[i] = r } } return o };
const emaW = (c, p) => { const o = new Array(c.length).fill(null), k = 2 / (p + 1); let e = null, s = 0;
  for(let i = 0; i < c.length; i++){ const x = c[i].c; if(e == null){ s += x; if(i === p - 1){ e = s / p; o[i] = e } } else { e = x * k + e * (1 - k); o[i] = e } } return o };
const rsiW = (v, p) => { const o = new Array(v.length).fill(null); let g = null, l = null, sg = 0, sl = 0; const f = () => l === 0 ? 100 : 100 - 100 / (1 + g / l);
  for(let i = 1; i < v.length; i++){ const d = v[i] - v[i - 1], up = Math.max(d, 0), dn = Math.max(-d, 0);
    if(g == null){ sg += up; sl += dn; if(i === p){ g = sg / p; l = sl / p; o[i] = f() } } else { g = (g * (p - 1) + up) / p; l = (l * (p - 1) + dn) / p; o[i] = f() } } return o };
/* 선물 USDT 무기한 24시간 거래대금 순 (6시간 보관). 못 받으면 주요 코인 */
const topSyms = async (env, B) => { const m = MEM.get('uni:top'); if(m && Date.now() - m.at < 36e5) return m.v;
  const k = JSON.parse(await env.WUHO.get('uni:top') || 'null'); if(k && Date.now() - k.at < 216e5 && k.list && k.list.length){ MEM.set('uni:top', { at: Date.now(), v: k.list }); return k.list }
  let L = null;
  if(Date.now() - BN_BLOCK.at > 6e5 && B && B.n > 0){ B.n--; try{ const r = await getJ('https://fapi.binance.com/fapi/v1/ticker/24hr');
      L = r.filter(x => /USDT$/.test(x.symbol) && +x.quoteVolume > 0 && (!x.closeTime || Date.now() - x.closeTime < 36e5)).sort((a, b) => b.quoteVolume - a.quoteVolume).map(x => x.symbol).slice(0, 150) }catch(e){ bnFail(e) } }
  if(!L || !L.length) return (k && k.list) || [...new Set([...BS_COINS, ...TB_COINS])].map(b => b + 'USDT');
  await env.WUHO.put('uni:top', JSON.stringify({ at: Date.now(), list: L })); MEM.set('uni:top', { at: Date.now(), v: L }); return L };
/* 같은 알림은 한 번만. 여러 코인은 한 통으로 묶어요 (1분에 보내는 요청 수를 줄이려고). items = [{ key, sym, sg, line, have 근거를 셀 때 쓸 이미 받은 봉, g 새 신호가 아닌 소식이면 sg 대신 차트에서 열 신호 }], tail = 글 끝에 한 번 적을 말 (사람마다 다르면 함수) */
async function alertOnce(env, want, seenKey, items, head, tf, B, tail){
  const seen = JSON.parse(await env.WUHO.get(seenKey) || '[]'), fresh = items.filter(x => !seen.includes(x.key)); if(!fresh.length) return 0;
  await env.WUHO.put(seenKey, JSON.stringify([...fresh.map(x => x.key), ...seen].slice(0, 400))); fresh.forEach(x => x.sg && sigLog(...x.sg));
  for(const x of fresh.slice(0, 8)) if(x.sg) x.ev = await evOf(env, { src: x.sg[0], s: x.sym, d: x.sg[2].d, at: x.sg[3], e: x.sg[2].e }, x.have, B);
  const one = fresh.length === 1, [ic, nm] = head, text = one ? evAdd(`${ic} ${coinNm(fresh[0].sym)} ${nm} (${tf})\n${fresh[0].line}`, fresh[0].ev) : `${ic} ${nm} ${fresh.length}개 (${tf})\n${fresh.map(x => coinNm(x.sym) + ': ' + (/\n/.test(x.line) ? evAdd(x.line, x.ev) : x.line + evTag(x.ev))).join('\n')}`, msg = cr => { const t = typeof tail === 'function' ? tail(cr) : tail; return t ? `${text}\n${t}` : text };
  const btn = chartBtns(env, fresh.map(x => ({ sym: x.sym, g: x.g || sgOf(x.sg) }))); await Promise.all(want.map(cr => tellSig(env, cr, msg(cr), btn, fresh.map(x => nqOf(x.sg, x.ev))))); return fresh.length;
}

/* 시장 투매 · 투매 반등 A (사이트 "과매도 반등 올인원 v3" 기본값) */
const FLP = { ret: -7, rsi: 25, minH: 2, cRsi: 30, c7: -30, body: 1, stop: 2, tgt: 4, maxH: 24, top: 120, per: 10 };
/* 마지막 마감 15분봉의 시장 투매 상태. b15 · b4 = 비트코인 선물 15분봉 · 4시간봉 (마지막 봉은 진행 중). 24시간 넘게 꺼져 있다 다시 켜지면 새로 시작 */
function flGate(b15, b4){
  const r4 = rsiW(b4.map(b => b.c), 14); let j = -1, lastOn = null, start = null, g = null;
  for(let i = 0; i < b15.length - 1; i++){ const T = b15[i].t;
    while(j + 1 < b4.length && b4[j + 1].t + 14400 <= T + 900) j++;
    const ret = i >= 96 && b15[i - 96].c > 0 ? (b15[i].c / b15[i - 96].c - 1) * 100 : null, r = j >= 0 ? r4[j] : null, on = (ret != null && ret <= FLP.ret) || (r != null && r <= FLP.rsi);
    if(on){ if(lastOn == null || T - lastOn > 86400) start = T; lastOn = T }
    g = { t: T, on, ret, r4: r, start: on ? start : null, ageH: on ? (T - start) / 3600 : 0 } }
  if(g) g.old = g.on && g.ageH >= FLP.minH; return g;
}
/* 코인 4시간봉: end(15분봉이 마감된 시각)까지 마감된 마지막 봉의 RSI와 7일 전(4시간봉 42개 전) 종가 */
const fl4 = (c4, end) => { let j = c4.length - 1; while(j >= 0 && c4[j].t + 14400 > end) j--; if(j < 56) return null; return { r: rsiW(c4.map(b => b.c), 14)[j], ref: c4[j - 42].c } };
/* 투매 반등 캔들 (마지막 마감 15분봉): 양봉 · 직전 고가 위 마감 · 직전 봉 RSI 30 이하 + 코인 조건. A = 몸통이 ATR 1배 이상 + 시장 투매 2시간 이상 */
function flCoin(c15, k4, g){
  const i = c15.length - 2; if(i < 30 || !k4 || c15[i].t !== g.t) return null;
  const b = c15[i], p = c15[i - 1], r7 = k4.ref > 0 ? (b.c / k4.ref - 1) * 100 : null;
  if(!(k4.r != null && k4.r <= FLP.cRsi && r7 != null && r7 <= FLP.c7)) return null;
  const rs = rsiW(c15.map(x => x.c), 14), a = atrW(c15, 14)[i];
  if(!(b.c > b.o && b.c > p.h && rs[i - 1] != null && rs[i - 1] <= 30) || a == null) return null;
  return { A: b.c - b.o >= a * FLP.body && g.old, e: b.c, stp: b.c - a * FLP.stop, tgt: b.c + a * FLP.tgt, r4: k4.r, r7 };
}
async function flAlerts(env, want, B){
  const now = Date.now() / 1000, bar = Math.floor(now / 900) * 900 - 900, mi = Math.floor(now / 60) % 15; if(mi < 2 || mi > 13) return;
  /* 시장 투매: 이 봉에서 처음이면 계산 (2·3분), 켜져 있으면 KV에 적어 다음 1분들이 같이 써요 */
  let G = MEM.get('fl:g'); G = G && G.v.bar === bar ? G.v : null;
  if(!G){ const k = JSON.parse(await env.WUHO.get('fl:g') || 'null'); if(k && k.bar === bar) G = k }
  if(!G && mi <= 3){ if(B.n < 3) return;
    const [b15, b4] = await Promise.all([kOf('BTCUSDT', '15m', 1500, B), kOf('BTCUSDT', '4h', 500, B)]), g = flGate(b15, b4); B.busy = true;
    if(!g || g.t !== bar) return;   /* 거래소 봉이 아직 안 바뀌었으면 다음 1분에 */
    G = { bar, g }; MEM.set('fl:g', { at: Date.now(), v: G });
    if(g.on){ await env.WUHO.put('fl:g', JSON.stringify(G));
      if(+(await env.WUHO.get('fl:said') || 0) !== g.start){ await env.WUHO.put('fl:said', String(g.start));
        const txt = `⚠️ 시장 투매 켜짐 (비트코인)\n24시간 ${g.ret == null ? '-' : pct(g.ret)} · 4시간 RSI ${g.r4 == null ? '-' : g.r4.toFixed(1)}\n2시간 넘게 이어지면 거래대금 상위 ${FLP.top}코인에서 투매 반등 A(롱, 15분봉)를 찾아 알려요`;
        await Promise.all(want.map(cr => tellSig(env, cr, txt, chartBtn(env, { sym: 'BTCUSDT', m: 'futures' })))) } } }
  if(!G || !G.g.on || !G.g.old) return;   /* A는 시장 투매 2시간 뒤부터 */
  const L = (await topSyms(env, B)).slice(0, FLP.top), part = L.slice((mi - 2) * FLP.per, (mi - 1) * FLP.per); if(!part.length) return; B.busy = true;
  const found = [], C4 = MEM.get('fl:c4') && MEM.get('fl:c4').v.end === Math.floor((bar + 900) / 14400) ? MEM.get('fl:c4').v : { end: Math.floor((bar + 900) / 14400), m: {} };
  for(let k = 0; k < part.length; k += 5) await Promise.all(part.slice(k, k + 5).map(async s => { try{
    let q = C4.m[s]; if(q === undefined){ if(B.n < 2) return; q = C4.m[s] = fl4(await kOf(s, '4h', 200, B), bar + 900) }
    if(!q || !(q.r <= FLP.cRsi) || B.n < 1) return;
    const x = flCoin(await kOf(s, '15m', 200, B), q, G.g); if(x && x.A) found.push({ key: `fl:${s}:${bar}`, sym: s, sg: ['sc_osb', '15m', { s, d: 1, e: x.e, sl: x.stp, tp: x.tgt, t: bar, f: 'A' }, bar + 900], line: `진입 ${fmt(x.e)} · 손절 ${fmt(x.stp)} (ATR 2배) · 익절 ${fmt(x.tgt)} (ATR 4배) · 최대 ${FLP.maxH}시간\n시장 투매 ${G.g.ageH.toFixed(1)}시간째 · 이 코인 4H RSI ${x.r4.toFixed(0)} · 7일 ${x.r7.toFixed(0)}%` }) }catch(e){} }));
  MEM.set('fl:c4', { at: Date.now(), v: C4 });
  if(found.length) await alertOnce(env, want, 'fl:seen', found, ['🟠', '투매 반등 A 롱'], '15분봉', B);
}

/* 박스 스윕 실패 롱 v2 (사이트 지표 기본값): 48봉 박스(높이 1~15%) 상단 스윕(깊이 박스 높이 0.5배 안) → 3봉 안 종가 박스 안 복귀 →
   12봉 안 종가가 스윕 고점 위 마감 = 롱 (복귀 중 박스 하단 아래 마감이면 취소). 4시간 EMA200(직전 봉 값) 위에서만.
   손절 = 스윕 이후 최저가 − ATR(14)×0.25, 목표 2R, 144봉 시간 청산. 포지션 중에는 새 셋업을 보지 않아요 */
const BLP = { bl: 48, minH: 1, maxH: 15, dev: 0.5, recl: 3, fail: 12, ma: 200, rr: 2, stopAtr: 0.25, hold: 3, per: 4 };
function blCalc(c){
  const n = c.length, P = BLP, end = n - 2, atr = atrW(c, 14), em = emaW(c, P.ma);
  let ph = 0, aTop = 0, aBot = 0, ext = 0, opp = 0, aBar = 0, rBar = 0, pos = null, last = null;
  for(let i = 0; i <= end; i++){ const b = c[i];
    if(pos){ let x = null, why = ''; if(i > pos.i){ if(b.l <= pos.stp){ x = pos.stp; why = 's' } else if(b.h >= pos.tgt){ x = pos.tgt; why = 't' } else if(i - pos.i >= P.bl * P.hold){ x = b.c; why = 'h' } }
      if(x == null) continue; pos = null; if(why === 'h') continue }
    let sig = false, t = null, d = null; if(i >= P.bl){ t = -Infinity; d = Infinity; for(let k = i - P.bl; k < i; k++){ if(c[k].h > t) t = c[k].h; if(c[k].l < d) d = c[k].l } }
    if(ph === 1){ ext = Math.max(ext, b.h); opp = Math.min(opp, b.l); if(ext > aTop + P.dev * (aTop - aBot) || i - aBar >= P.recl) ph = 0; else if(b.c < aTop){ ph = 2; rBar = i } }
    else if(ph === 2){ opp = Math.min(opp, b.l); if(b.c > ext){ sig = true; ph = 0 } else if(i - rBar > P.fail || b.c < aBot) ph = 0 }
    if(ph === 0 && !sig && t != null){ const bh = t - d, hp = bh / d * 100;
      if(hp >= P.minH && hp <= P.maxH && b.h > t && b.h <= t + P.dev * bh){ ph = 1; aTop = t; aBot = d; ext = b.h; opp = b.l; aBar = i; if(b.c < t){ ph = 2; rBar = i } } }
    if(!sig || atr[i] == null) continue;
    const ma = i > 0 ? em[i - 1] : null; if(!(ma != null && b.c > ma)) continue;
    const s = opp - P.stopAtr * atr[i], rk = b.c - s; if(rk > 0){ pos = { i, e: b.c, stp: s, tgt: b.c + P.rr * rk }; last = pos } }
  return last && last.i === end ? last : null;
}
/* 박스 스윕 실패 숏 (4시간봉, 스캐너 v6. 사고파는 규칙은 v5와 같아요): 사이트 js/ind10.js의 sim4 · addAt · fundMed를 글자 그대로 옮겨 왔어요 (시험이 두 곳이 같은지 봐요). 박스 1~12% · 4R · 종가가 EMA200(직전 봉) + 3% 아래 · 주말(UTC 토·일)에 마감된 봉의 신호는 건너뜀 ·
   시장 펀딩비가 0 이하면 새 숏을 쉬고, 4시간봉이 1.5R 넘게 벌고 마감하면 한 번만 손절을 +0.5R 자리로 옮기고 같은 수량을 더 얹어요 (2R을 넘겼으면 손절만) */
const B4_COINS = ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'BNB', 'ADA', 'LINK', 'AVAX', 'ZEC', '1000PEPE', 'SUI'], B4_LATE = { h: 12, r: .3 };   /* 늦게 들어가도(얹어도) 되는 시간과 가격 폭 (손절 폭의 배수). 사이트 LATE4와 같아요 */
const B4 = (() => {
const fin = x => x != null && isFinite(x);
const wkAt = t => { const d = new Date(t * 1000).getUTCDay(); return d === 0 || d === 6 };
const boxOf = (c, bl) => { const n = c.length, top = new Array(n).fill(null), bot = new Array(n).fill(null), qh = [], ql = [];
  for(let i = 0; i < n; i++){ if(i >= bl){ top[i] = c[qh[0]].high; bot[i] = c[ql[0]].low }
    while(qh.length && c[qh[qh.length - 1]].high <= c[i].high) qh.pop(); qh.push(i); while(qh[0] <= i - bl) qh.shift();
    while(ql.length && c[ql[ql.length - 1]].low >= c[i].low) ql.pop(); ql.push(i); while(ql[0] <= i - bl) ql.shift() } return { top, bot } };
const F4 = { bl: 48, dev: .5, recl: 3, fail: 12, stopAtr: .25, hold: 144, minH: 1, ema: 200, add: { at: 1.5, max: 2, sl: .5 }, S: { maxH: 12, rr: 4, buf: 3, wk: 1, add: 1 }, L: { maxH: 15, rr: 2, buf: 0, wk: 0, add: 0 } };
const addAt = (e, rk, p) => { const A = F4.add; return e - p < A.at * rk ? null : { sl: e - A.sl * rk, ad: e - p <= A.max * rk ? p : null } };
function sim4(c, end, d, o, atr, ema){
  const R4 = d < 0 ? F4.S : F4.L, wk = o.wk == null ? R4.wk : o.wk, add = R4.add && o.add !== 0, mf = (d < 0 && o.mf) || [], cost = o.cost || 0, { top, bot } = boxOf(c, F4.bl), g = d < 0 ? 1 : -1, trades = [], skips = [];
  let phase = 0, aTop = 0, aBot = 0, ext = 0, opp = 0, aBar = 0, rBar = 0, pos = null, state = 0;
  for(let i = 0; i <= end; i++){ const b = c[i], O = g * b.open, H = d < 0 ? b.high : -b.low, L = d < 0 ? b.low : -b.high, C = g * b.close; let flat = !pos, sig = false, held = 3; state = 0;
    if(pos){ const { E, S, T, rk, A } = pos, sl = pos.mv ? '옮긴 손절' : '손절'; let x = null, why = '';
      if(O >= S || O <= T){ x = O; why = O >= S ? sl + ' (시가 갭)' : '목표 (시가 갭)' }
      else if(H >= S && L <= T){ if(H - O < O - L){ x = S; why = sl } else { x = T; why = '목표' } }
      else if(H >= S){ x = S; why = sl } else if(L <= T){ x = T; why = '목표' }
      if(x != null) flat = true; else if(i - pos.i >= F4.hold){ x = C; why = '시간 청산' }
      if(x != null){ trades.push({ ...pos, j: i, x: g * x, r: (E - x) / rk + (A == null ? 0 : (A - x) / rk) - (pos.ent + (pos.ad || 0)) * cost / 100 / rk, why }); pos = null }
      else { const q = add && !pos.mv ? addAt(E, rk, C) : null; if(q){ pos = { ...pos, S: q.sl, stp: g * q.sl, mv: i }; if(q.ad != null){ pos.A = q.ad; pos.ad = b.close; held = 6 } } } }
    if(flat){
      if(phase === 1){ ext = Math.min(ext, L); opp = Math.max(opp, H);
        if(ext < aBot - F4.dev * (aTop - aBot) || i - aBar >= F4.recl) phase = 0; else if(C > aBot){ phase = 2; rBar = i } }
      else if(phase === 2){ opp = Math.max(opp, H); if(C < ext){ sig = true; phase = 0 } else if(i - rBar > F4.fail || C > aTop) phase = 0 }
      if(phase === 0 && !sig && top[i] != null){ const t = d < 0 ? top[i] : -bot[i], m = d < 0 ? bot[i] : -top[i], bh = t - m, hp = bh / bot[i] * 100;
        if(hp >= F4.minH && hp <= R4.maxH && L < m && L >= m - F4.dev * bh){ phase = 1; aTop = t; aBot = m; ext = L; opp = H; aBar = i; if(C > m){ phase = 2; rBar = i } } } }
    if(sig && atr[i] != null){ const S = opp + F4.stopAtr * atr[i], rk = S - C, e = i > 0 ? ema[i - 1] : null, ok = fin(e) && (d < 0 ? b.close < e * (1 + R4.buf / 100) : b.close > e);
      if(rk > 0 && ok){
        if(wk && wkAt(b.time + o.sec)){ state = 5; skips.push({ i, hi: g * opp, lo: g * opp }) }
        else if(fin(mf[i]) && mf[i] <= 0){ state = 7; skips.push({ i, hi: g * opp, lo: g * opp, f: mf[i] }) }
        else { const T = C - R4.rr * rk; pos = { i, E: C, S, T, rk, ent: b.close, stp: g * S, s0: g * S, tgt: g * T, aTop: d < 0 ? aTop : -aBot, aBot: d < 0 ? aBot : -aTop, aBar, ext: g * ext, hi: g * opp, lo: g * opp }; state = 4 } } }
    if(state === 0) state = pos ? held : phase }
  const live = !pos && phase ? { phase, aTop: d < 0 ? aTop : -aBot, aBot: d < 0 ? aBot : -aTop, ext: g * ext, hi: g * opp, lo: g * opp, aBar, rBar } : null;
  return { trades, pos, live, skips, state, below: 0 } }
/* 시장 펀딩비: 12개 코인의 최근 3일(4시간봉 18개) 평균 펀딩비 가운데 값(%). R = 코인마다 [[정산 시각(1970년부터 센 시간), 펀딩비 × 1억]], t0 = 첫 봉이 열린 때(초), n = 봉 수 */
const FN = 18, H4 = 14400;
const fundMed = (R, t0, n) => { const S = R.map(r => { const o = [], q = []; let j = 0, v = null, s = 0;
    for(let k = 1 - FN; k < n; k++){ const e = (t0 + (k + 1) * H4) / 3600; while(j < r.length && r[j][0] < e) v = r[j++][1]; if(v != null){ q.push(v); s += v; if(q.length > FN) s -= q.shift() } if(k >= 0) o.push(q.length === FN ? s : null) } return o });
  return Array.from({ length: n }, (_, k) => { const u = S.map(o => o[k]).filter(x => x != null).sort((a, b) => a - b), m = u.length; return m ? (u[(m - 1) >> 1] + u[m >> 1]) / 2 / FN / 1e6 : null }) };
return { sim4, F4, addAt, fundMed, since: Date.UTC(2026, 11, 24, 20) / 1000 };   /* since = 옮긴 손절과 추가를 세기 시작한 때 (그 전에 난 신호는 옛 규칙 그대로) */
})();
/* 마지막 마감 봉까지 숏 규칙을 돌린 결과 (아래 둘이 같이 써요) */
const b4Run = (c, mf = []) => { const end = c.length - 2, atr = atrW(c, 14), ema = emaW(c, B4.F4.ema); return { end, atr, ema, X: B4.sim4(c.map(b => ({ time: b.t, open: b.o, high: b.h, low: b.l, close: b.c })), end, -1, { sec: 14400, mf }, atr, ema) } };
/* 마지막 마감 봉에서 할 일이 생긴 숏. mv가 없으면 새 숏, 있으면 들고 있던 숏의 손절을 옮길 때 (ad = 한 번 더 얹는 가격, 없으면 손절만). t 신호 봉 · rk 처음 손절 폭 · mf = 봉마다의 시장 펀딩비, f = 이 봉의 값 (모르면 null) */
function b4Calc(c, mf = [], R = b4Run(c, mf)){
  const end = R.end, q = R.X.pos;
  return q && (q.i === end || q.mv === end) ? { i: q.i, t: c[q.i].t, e: q.ent, rk: q.rk, stp: q.stp, tgt: q.tgt, f: mf[end] == null ? null : mf[end], ...(q.mv ? { mv: q.mv, ad: q.ad == null ? null : q.ad } : {}) } : null;
}
/* ---------- 18) 자기 전 예약할 숏 ----------
   사이트 스윕4H 탭의 "자기 전 예약"(js/ind10.js row4의 ord)과 같은 규칙이에요: 박스 아래를 찍고 돌아와서 다시 무너지기를 기다리는 숏 가운데, 신호가가 EMA200 + 3% 아래이고 시장 펀딩비가 0보다 크고 지금 가격이 아직 신호가 위인 것.
   새벽 1시 · 5시 마감을 못 보는 사람이 밤 9시에 신호가에 걸어 두는 스톱 주문이라, 밤 9시 마감 봉에서만 보고 주말(UTC)에는 쉬어요. 답은 { e 스톱 가격, s 손절, t 목표, n 이 코인의 가격 자릿수, f 시장 펀딩비 (모르면 null) } */
function b4Ord(c, mf = [], R = b4Run(c, mf)){
  const { end, X, atr, ema } = R, v = X.live, f = mf[end] == null ? null : mf[end], F = B4.F4; if(X.state !== 2 || (f != null && f <= 0) || ema[end] == null || !(v.ext < ema[end] * (1 + F.S.buf / 100)) || c[end + 1].c < v.ext) return null;
  const e = v.ext, s = v.hi + F.stopAtr * atr[end]; return { e, s, t: e - F.S.rr * (s - e), n: Math.max(...c.slice(-60).flatMap(b => [b.o, b.h, b.l, b.c]).map(x => (String(x).split('.')[1] || '').length)), f };
}
const BO = { h: 21, key: 'bo:w', half: B4_COINS.length / 2 }, boAt = at => (at + 32400) % 86400 === BO.h * 3600 && ![0, 6].includes(new Date(at * 1000).getUTCDay());   /* at = 봉이 마감된 때(초) */
/* 코인을 나눠 보는 몇 분 동안 본 것을 KV에 모아요: { bar 봉, c 코인마다 [e, s, t, n, f] 또는 0(예약할 것 없음), done 보냈음 }. 1분마다 다른 서버 인스턴스가 볼 수 있어서 KV와 이 인스턴스의 것을 합쳐요 */
const boGet = async (env, bar) => { const h = MEM.get(BO.key), a = h && h.v.bar === bar ? h.v : null; if(a && a.done) return a; const b = JSON.parse(await env.WUHO.get(BO.key) || 'null'), k = b && b.bar === bar ? b : null, D = { bar, c: { ...(k && k.c), ...(a && a.c) }, done: k && k.done ? 1 : 0 }; MEM.set(BO.key, { at: Date.now(), v: D }); return D };
const boPut = (env, D) => { MEM.set(BO.key, { at: Date.now(), v: D }); return env.WUHO.put(BO.key, JSON.stringify(D)) };
const boPx = (v, n) => Math.abs(v) >= 1000 ? v.toLocaleString('en-US', { minimumFractionDigits: n, maximumFractionDigits: n }) : v.toFixed(n);
/* 모아 둔 것 D로 만든 글. 예약할 것이 없으면 null (시세를 절반 넘게 못 받아서 모르는 날은 그렇게 알려요) */
const boText = D => { const L = B4_COINS.filter(b => D.c[b]), miss = B4_COINS.filter(b => D.c[b] === undefined).map(coinNm), no = '시장 펀딩비가 0 이하면 새 숏을 쉬는 규칙인데 거래소에서 값을 못 받았어요. 걸기 전에 사이트의 스윕4H 탭에서 확인해 주세요';
  if(!L.length) return miss.length >= BO.half ? `🌙 자기 전 예약할 숏을 확인하지 못했어요\n바이낸스 시세를 ${miss.length}개 코인에서 받지 못했어요. 예약하려면 사이트의 스윕4H 탭에서 확인해 주세요` : null;
  return [`🌙 자기 전 예약할 숏 ${L.length}개 (박스 스윕 실패 · 4시간봉)`, ...L.map(b => { const [e, s, t, n] = D.c[b]; return `${coinNm(b)} ${boPx(e, n)}에 스톱 숏 · 손절 ${boPx(s, n)} · 목표 ${boPx(t, n)}` }), `새벽 1시 · 5시 마감을 못 볼 때, 손절과 목표까지 같이 걸어 두세요. ${B4_LATE.h}시간 안에 체결 안 되면 취소하고, 체결됐으면 그 코인의 새 숏 알림은 건너뛰세요`, '수량은 사이트의 스윕4H 탭에 나와요',
    ...(L.some(b => D.c[b][4] == null) ? [no] : []), ...(miss.length ? [`시세를 못 받아 확인하지 못한 코인: ${miss.join(', ')}`] : [])].join('\n') };
/* 하루에 한 번만. 자기 전에 봐야 하는 글이라 밤 신호 모아 두기를 켰어도 바로 보내요 */
async function boSend(env, want, D){ D.done = 1; await boPut(env, D); const t = boText(D); if(t) await Promise.all(want.map(cr => tell(env, cr, t, panelBtn(env, 'sc_bs4')))) }
/* 밤 9시에 예약하라고 알린 코인이 그 뒤 12시간 안에 새 숏으로 나오면, 이미 체결된 사람이 또 들어가지 않게 한 줄 적어요 */
const boTail = async (env, bar, syms) => { const D = JSON.parse(await env.WUHO.get(BO.key) || 'null'), L = D && bar > D.bar && bar - D.bar <= B4_LATE.h * 3600 ? syms.map(s => s.replace(/USDT$/, '')).filter(b => D.c[b]).map(coinNm) : []; return !L.length ? '' : syms.length < 2 ? '밤 9시에 예약해 둔 주문이 체결됐으면 이 신호는 건너뛰세요' : `밤 9시에 예약해 둔 주문이 체결된 코인은 건너뛰세요 (${L.join(', ')})` };
/* 시장 펀딩비의 봉마다 값. KV의 mf:4h = { a 첫 봉이 열린 때(초), v [가운데 값 × 3,600만 (정수)] }.
   처음 한 번은 다섯 달 반치를 1분에 4코인씩 받아 모으고(mf:p), 그 뒤로는 봉마다 한 번, 마지막 정산까지 나온 3시간 5분 뒤에 12코인을 조금씩만 받아요 (KV에는 봉마다 한 번 써요).
   거래소가 막혀 못 받으면 그 봉은 모르는 채로 두고(null), 숏을 쉬지 않고 알리되 확인하지 못했다고 적어요 */
const MF = { keep: 1010, k: 36e6, per: 4, lead: 20, bad: 0 };
const mfEnd = M => M ? M.a + (M.v.length - 1) * 14400 : -Infinity;
const mfGet = async (env, to) => { const h = MEM.get('mf:4h'); if(h && mfEnd(h.v) >= to) return h.v; const v = JSON.parse(await env.WUHO.get('mf:4h') || 'null'); MEM.set('mf:4h', { at: Date.now(), v }); return v };
const mfOff = () => Date.now() - BN_BLOCK.at < 6e5 || Date.now() - MF.bad < 9e4;   /* 거래소가 막혔거나 방금 실패했음 */
const mfRow = (M, c) => c.map(b => { const x = M ? M.v[(b.t - M.a) / 14400] : null; return x == null ? null : x / MF.k });
/* 한 코인의 정산 기록 (a초부터 지금까지). 거래소에 없는 코인(400)은 빈 기록 */
const mfRows = async (sym, a, B) => { const o = []; for(let st = a * 1000, k = 0; k < 6; k++){ if(B.n <= 0) throw new Error('budget'); B.n--; let r; try{ r = await getJ(`https://fapi.binance.com/fapi/v1/fundingRate?symbol=${sym}&startTime=${st}&limit=1000`) }catch(e){ if(/ 400$/.test(e.message)) return []; throw e }
    r.forEach(x => o.push([Math.round(+x.fundingTime / 36e5), Math.round(+x.fundingRate * 1e8)])); if(r.length < 1000) break; st = +r[r.length - 1].fundingTime + 1 } return o };
/* to에 열린 봉까지 채워요. 이번 1분을 여기에 썼으면 true (다 채웠는지는 mfEnd로), 이미 알거나 지금은 못 하면 false */
async function mfFill(env, to, B){
  const M = await mfGet(env, to), end = mfEnd(M), S = B4_COINS.map(b => b + 'USDT'), now = Date.now(); if(end >= to || B.busy || B.n < 16 || mfOff()) return false; B.busy = true;
  try{
    let a = end + 14400, R, T = to; const far = !M || to - end > 60 * 14400;
    if(!far) R = await Promise.all(S.map(s => mfRows(s, a - MF.lead * 14400, B)));
    else { const p = JSON.parse(await env.WUHO.get('mf:p') || 'null'), P = p && to - p.to < 6 * 14400 && p.to <= to ? p : { to, R: [] }; T = P.to; a = T - (MF.keep - 1) * 14400;
      P.R.push(...await Promise.all(S.slice(P.R.length, P.R.length + MF.per).map(s => mfRows(s, a - MF.lead * 14400, B)))); R = P.R;
      if(R.length < S.length){ await env.WUHO.put('mf:p', JSON.stringify(P)); return true } }
    const v = [...(far ? [] : M.v), ...B4.fundMed(R, a, (T - a) / 14400 + 1).map(x => x == null ? null : Math.round(x * MF.k))].slice(-MF.keep), N = { a: T - (v.length - 1) * 14400, v };
    await env.WUHO.put('mf:4h', JSON.stringify(N)); MEM.set('mf:4h', { at: now, v: N }); if(far) await env.WUHO.delete('mf:p');
  }catch(e){ MF.bad = now; if(/ (403|418|429|451)$/.test(e.message)) BN_BLOCK.at = now }
  return true;
}
const fP = x => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x).toFixed(4)}%`;
async function blAlerts(env, bl, b4, u4, B, bo = []){
  /* nt = 밤 9시에 마감된 봉이라 예약할 숏도 봐요 (12코인을 맨 앞에 둬서 빨리 보내요) */
  const now = Date.now() / 1000, bar = Math.floor(now / 14400) * 14400 - 14400, nt = bo.length > 0 && boAt(bar + 14400), sh = b4.length > 0 || bo.length > 0, k = Math.floor((now - bar - 14400) / 60) - 2, L = [...new Set([...(nt ? B4_COINS : []), ...(bl.length ? BS_COINS : []), ...(b4.length ? B4_COINS : []), ...(u4.length ? U4_COINS : [])])], G = Math.ceil(L.length / BLP.per); if(k < 0) return;
  /* 파동: 자세히 볼 것이 있으면 그것부터. 그만큼 묶음이 밀려서 파동을 켜면 세 바퀴까지 봐요. 다 본 뒤 한가할 때 오늘 쓸 장세를 미리 구해 둬요 */
  const U = u4.length && k < 60 ? await u4Load(env) : null; if(U && U.q.length && await u4Step(env, u4, U, B, bar)) return;
  /* 이번 봉에서 다 본 묶음(9)은 건너뛰고 덜 본 묶음부터. 이 서버 인스턴스가 처음부터 이어졌으면 앞에서부터, 중간에 새로 떴으면 앞의 묶음은 이미 봤을 테니 제 차례(k % G)부터 봐요 */
  const id = [bar, bl.length > 0, b4.length > 0, u4.length > 0, nt].join(), D = MEM.get('bl:did'), did = D && D.v.id === id ? D.v : { id, k0: k, n: {} }; MEM.set('bl:did', { at: Date.now(), v: did });
  /* 숏은 이번 봉의 시장 펀딩비를 알아야 판단해요. 보통은 봉이 끝나기 전에 받아 둬요. 없으면 그것부터 (거래소가 막혔거나 3분 안에 못 받으면 모르는 채로 봐요) */
  const F = b4.length || nt ? await mfGet(env, bar) : null; if((b4.length || nt) && mfEnd(F) < bar && k < 3 && (await mfFill(env, bar, B) || Date.now() - BN_BLOCK.at >= 6e5)) return;
  const g = Array.from({ length: G }, (_, i) => (i + (did.k0 ? k : 0)) % G).filter(i => did.n[i] !== 9).sort((a, b) => (did.n[a] || 0) - (did.n[b] || 0))[0];
  if(k >= G * (U ? 3 : 2) + (b4.length || nt ? 3 : 0) || g == null){ if(nt && k < 90){ const D = await boGet(env, bar); if(!D.done && Object.keys(D.c).length) await boSend(env, bo, D) } if(sh && await mfFill(env, now >= bar + 14400 + 11100 ? bar + 14400 : bar, B)) return; if(u4.length && !B.busy) await u4Ctx(env, B); return }
  const part = L.slice(g * BLP.per, (g + 1) * BLP.per), up = [], dn = [], ad = [], mv = [], wv = [], od = {}; if(B.n < part.length || (k >= G * 2 && B.busy)) return; B.busy = true; let ok = 0;
  await Promise.all(part.map(async b => { try{ const sym = b + 'USDT', c = await kOf(sym, '4h', 1000, B); if(c.length < 300 || c[c.length - 2].t !== bar) return;
    if(U && U4_COINS.includes(b)) u4Coin(U, sym, c, wv);
    const M = (b4.length || nt) && B4_COINS.includes(b) ? mfRow(F, c) : null, R = M && b4Run(c, M); if(M && nt){ const z = b4Ord(c, M, R); od[b] = z ? [z.e, z.s, z.t, z.n, z.f] : 0 }
    const x = bl.length && BS_COINS.includes(b) ? blCalc(c) : null, y = b4.length && M ? b4Calc(c, M, R) : null, sg = (id, d, q) => [id, '4h', { s: sym, d, e: q.e, sl: q.stp, tp: q.tgt, t: bar }, bar + 14400], lv = q => `진입 ${fmt(q.e)} · 손절 ${fmt(q.stp)} · 목표 ${fmt(q.tgt)}`;
    if(x) up.push({ key: `bl:${sym}:${bar}`, sym, have: { c4: c }, sg: sg('sc_bsl', 1, x), line: `${lv(x)} (2R) · 4시간 EMA200 위` });
    if(y && !y.mv) dn.push({ key: `b4:${sym}:${bar}`, sym, have: { c4: c }, sg: sg('sc_bs4', -1, y), line: `${lv(y)} (4R) · 4시간 EMA200 + 3% 아래 · 시장 펀딩비 ${y.f == null ? '확인 못 함' : fP(y.f)}` });
    if(y && y.mv){ const w = B4_LATE.r * y.rk; (y.ad == null ? mv : ad).push({ key: `b4:${sym}:${bar}:mv`, sym, g: { src: 'sc_bs4', tf: '4h', d: -1, t: y.t }, line: `${y.ad == null ? '' : `추가 ${fmt(y.ad)} (${fmt(y.ad - w)} ~ ${fmt(y.ad + w)}) · `}손절 ${fmt(y.stp)} (+${B4.F4.add.sl}R 자리) · 목표 ${fmt(y.tgt)}` }) } ok++ }catch(e){} }));
  did.n[g] = ok === part.length ? 9 : (did.n[g] || 0) + 1;
  /* 예약할 숏: 12코인을 다 봤거나, 못 받은 묶음도 두 번씩은 해 봤으면 보내요 (서버 인스턴스가 바뀌어 몇 번 해 봤는지 모르면 볼 차례가 끝난 뒤, 위에서) */
  if(nt && part.some(b => B4_COINS.includes(b))){ const D = await boGet(env, bar); if(!D.done){ Object.assign(D.c, od); if(B4_COINS.every(b => D.c[b] !== undefined) || Array.from({ length: Math.ceil(B4_COINS.length / BLP.per) }, (_, i) => did.n[i] || 0).every(n => n > 1)) await boSend(env, bo, D); else if(Object.keys(od).length) await boPut(env, D) } }
  if(U){ await u4Save(env, U); if(wv.length) await u4Say(env, u4, wv) }
  if(up.length) await alertOnce(env, bl, 'bl:seen', up, ['🟢', '박스 스윕 실패 롱'], '4시간봉', B);
  if(dn.length){ const no = dn.some(x => /확인 못 함$/.test(x.line)) ? '시장 펀딩비가 0 이하면 새 숏을 쉬는 규칙인데 거래소에서 값을 못 받았어요. 들어가기 전에 사이트의 스윕4H 탭에서 확인해 주세요' : '', q = bo.length ? await boTail(env, bar, dn.map(x => x.sym)) : '';
    await alertOnce(env, b4, 'b4:seen', dn, ['🔻', '박스 스윕 실패 숏'], '4시간봉', B, cr => [no, (cr[1].opt || {}).bo === true ? q : ''].filter(Boolean).join('\n')) }
  if(ad.length) await alertOnce(env, b4, 'b4:seen', ad, ['➕', '박스 스윕 실패 숏 한 번 더 얹기'], '4시간봉', B, `들고 있는 숏에 처음과 같은 수량을 한 번 더 얹고, 두 물량 모두 손절을 옮기세요. ${B4_LATE.h}시간 안에 괄호 안 가격이면 늦게 얹어도 돼요. 얹지 않아도 손절은 옮기세요`);
  if(mv.length) await alertOnce(env, b4, 'b4:seen', mv, ['↘️', '박스 스윕 실패 숏 손절 옮기기'], '4시간봉', B, `들고 있는 숏이 ${B4.F4.add.max}R을 넘겨 마감해서, 더 얹지 않고 손절만 옮겨요`);
}

/* ---------- 14) 통합의 파동 (4시간봉 25코인) ----------
   사이트 "통합" 탭의 파동(통합 타점 v5.2, 기본값. 파동의 규칙은 v5.1과 같아요)과 같은 규칙이에요. 기본 꺼짐 (/opt 의 u4, 봇 명령 /u4).
   4시간봉이 마감되면 위 blAlerts가 코인을 4개씩 보면서 u4Coin에 넘겨요: 알려 둔 파동이면 손절이 옮겨졌는지 · 끝났는지 따라가고(follow), 아니면 방금 마감된 봉이 ABC 조정이 끝난 모양이고 30일 등락과 방향이 같은지만 봐요(shape, 4시간봉만으로 가볍게).
   맞으면 다음 1분에 그 코인만 자세히 봐요(u4Step → enter): 비트코인 장세, 이미 열려 있는 파동, 반대 방향의 추세돌파 · 엘리엇. 그 셋은 지난 봉부터 돌려 봐야 알아서, 사이트의 스캐너와 똑같이 4시간봉 2,000개로 계산해요 (25코인을 합쳐 사흘에 한 번쯤이에요).
   KV: u4:st = { pos 알려 둔 파동, q 자세히 볼 것, seen 한 번만 하려는 표시 } (바뀔 때만 써요) · u4:ctx 전일까지의 장세 (하루 한 번, 두 번에 나눠서) · u4:try 지금 자세히 보는 것을 몇 번 해 봤는지 */
/* 사이트 js/ind13.js에서 파동에 필요한 계산만 옮겨 왔어요 (시험이 두 곳이 같은지 봐요). 반대 방향의 추세돌파 · 엘리엇이 열려 있으면 파동은 쉬어서, 그 둘이 언제 어느 쪽으로 열려 있었는지(opens)도 같이 돌려요 */
const U4_COINS = ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'ADA', 'AVAX', 'LINK', 'BNB', 'LTC', 'SUI', 'NEAR', 'AAVE', 'UNI', 'TRX', 'BCH', 'ZEC', 'ENA', 'HYPE', 'INJ', '1000PEPE', 'WLD', 'TAO', 'XMR', 'FIL'];
const U4 = (() => {
const DAY = 86400, H4 = 14400, FEE = .11, HOLD = 30, dn = t => Math.floor(t / DAY), fin = x => x != null && isFinite(x);
const trR = B => B.map((b, i) => i === 0 ? b.h - b.l : Math.max(b.h - b.l, Math.abs(b.h - B[i - 1].c), Math.abs(b.l - B[i - 1].c)));
const smaR = (a, p) => { const o = new Array(a.length).fill(null); let s = 0; for(let i = 0; i < a.length; i++){ s += a[i]; if(i >= p) s -= a[i - p]; if(i >= p - 1) o[i] = s / p } return o };
const ends = (B, k, i, n, f) => { if(i < n - 1) return null; let x = B[i][k]; for(let j = i - n + 1; j < i; j++) x = f(x, B[j][k]); return x };
const pivH = (B, i, L) => { const m = i - L; if(m - L < 0) return null; const x = B[m].h; for(let k = m - L; k <= i; k++){ if(k === m) continue; if(k < m ? B[k].h > x : B[k].h >= x) return null } return x };
const pivL = (B, i, L) => { const m = i - L; if(m - L < 0) return null; const x = B[m].l; for(let k = m - L; k <= i; k++){ if(k === m) continue; if(k < m ? B[k].l < x : B[k].l <= x) return null } return x };
const wkEnd = t => { const d = new Date((t + H4) * 1000).getUTCDay(); return d === 6 || d === 0 };   /* 봉이 마감되는 때가 주말(UTC)이면 새 파동은 쉬어요 */

/* 4시간봉에서 모은 일봉 재료. 봉마다 { cl 어제 종가, hi 그제까지 20일 고가, lo 그제까지 10일 저가, atr 20일 평균 변동폭, r 30일 등락 } (모자라면 NaN) */
function daily(c){ const H = [], L = [], C = [], T = []; let h = 0, l = 0, D = {};
  return c.map((b, i) => { if(i && dn(b.t) === dn(c[i - 1].t)){ h = Math.max(h, b.h); l = Math.min(l, b.l); return D }
    if(i){ const p = C[C.length - 1], cl = c[i - 1].c, n = H.push(h); L.push(l); C.push(cl); T.push(n > 1 ? Math.max(h, p) - Math.min(l, p) : h - l);
      D = { cl, hi: n > 20 ? Math.max(...H.slice(-21, -1)) : NaN, lo: n > 10 ? Math.min(...L.slice(-11, -1)) : NaN, atr: n >= 20 ? T.slice(-20).reduce((a, x) => a + x, 0) / 20 : NaN, r: n > 30 ? cl / C[n - 31] - 1 : NaN } }
    h = b.h; l = b.l; return D }) }

/* 꼭짓점 목록에 하나 더하기 (사이트의 wAdd): 2 새 꼭짓점 · 1 고침 · 0 그대로 */
const add = (p, t, x, pr, md) => { const m = p.length; let e = 0; if(m === 0){ p.push(pr); t.push(x); e = 2 } else if(t[m - 1] === x){ if((x === 1 && pr > p[m - 1]) || (x === -1 && pr < p[m - 1])){ p[m - 1] = pr; e = 1 } } else if(fin(md) && Math.abs(pr - p[m - 1]) >= md){ p.push(pr); t.push(x); e = 2 } if(p.length > 10){ p.shift(); t.shift() } return e };
/* 꼭짓점 네 개가 ABC 조정 모양이고 손익비가 맞으면 그 타점 */
const abc = (p, t, b, a) => { const m = p.length; if(m < 4) return null; const C = p[m - 1], Bb = p[m - 2], A = p[m - 3], S = p[m - 4], lt = t[m - 1], la = Math.abs(S - A), lc = Math.abs(Bb - C);
  if(!(la > 0 && (lt === -1 ? (Bb < S && C < A) : (Bb > S && C > A)) && lc / la >= 0.618 && lc / la <= 2.618 && Math.abs(Bb - A) / la >= 0.236 && Math.abs(Bb - A) / la <= 0.886)) return null;
  const d = -lt, rg = Math.abs(S - C), sl = C - d * 0.2 * a, rk = Math.abs(b.c - sl); return (b.c - sl) * d > 0 && (C + d * 0.382 * rg - b.c) * d > 0 && rk > 0 && (C + d * 0.5 * rg - b.c) * d / rk >= 1 ? { d, e: b.c, s: b.c - d * 1.5 * rk, rk: 1.5 * rk } : null };
/* 봉마다 파동 모양이 새로 나왔는지: 앞에서부터 한 봉씩 부르면 그 타점이나 null */
const scan = (c, atr) => { const p = [], t = []; return i => { const h = pivH(c, i, 4), l = pivL(c, i, 4); let ev = 0; if(h != null) ev = add(p, t, 1, h, atr[i]); if(l != null) ev = Math.max(ev, add(p, t, -1, l, atr[i])); return ev ? abc(p, t, c[i], atr[i]) : null } };
const trail = (q, b, a) => { q.tr = q.d > 0 ? Math.max(q.tr, b.c) : Math.min(q.tr, b.c); if((q.tr - q.e) * q.d >= q.rk){ let ns = q.tr - q.d * 3 * a; if((q.e - ns) * q.d > 0) ns = q.e; if((ns - q.s) * q.d > 0) q.s = ns } };
const hitS = (q, b) => (q.s - (q.d > 0 ? b.l : b.h)) * q.d >= 0;   /* 이 봉에서 손절에 닿았는지 */

/* 방금 마감된 봉이 파동 타점의 모양이고 30일 등락과 방향이 같은지만 (장세 · 이미 열린 것은 아직 안 봐요). 4시간봉만으로 봐서 가벼워요 */
function shape(c){ const i1 = c.length - 2, b = c[i1]; if(i1 < 58 || wkEnd(b.t) || (pivH(c, i1, 4) == null && pivL(c, i1, 4) == null)) return null;
  const f = scan(c, atrW(c, 14)); let x = null; for(let i = 0; i <= i1; i++) x = f(i); return x && Math.sign(daily(c)[i1].r || 0) === x.d ? x : null }

/* 전일까지의 일봉으로 정해지는 값 (날짜 번호 = 그 일봉이 열린 날): 비트코인 장세 rg 1~4 · 100일 평균 위 up · 30일 등락 r · 종가가 30일 중 가장 낮은지 low, 알트가 뒤처졌는지 lag.
   base로 비트코인 몫을, alt로 알트 하나씩 30일 등락을 날마다 더해 두고(s = { 날짜: [합, 개수] }), lag로 마무리해요. 나눠 받아도 되게 셋으로 갈라 뒀어요 */
function base(btc){ const C = btc.map(b => b.c), a50 = smaR(C, 50), a100 = smaR(C, 100), a200 = smaR(C, 200), X = { rg: {}, up: {}, r: {}, lag: {}, low: {} };
  btc.forEach((b, i) => { const d = dn(b.t), x = C[i]; if(a200[i] != null) X.rg[d] = x > a50[i] ? (x > a200[i] ? 2 : 1) : (x > a200[i] ? 3 : 4); if(a100[i] != null) X.up[d] = x > a100[i] ? 1 : 0; if(i >= 29) X.low[d] = x <= Math.min(...C.slice(i - 29, i + 1)) * 1.0001 ? 1 : 0; if(i >= 30) X.r[d] = +(x / C[i - 30] - 1).toFixed(9) }); return X }
const alt = (s, A) => { for(let i = 30; i < A.length; i++){ const d = dn(A[i].t), q = s[d] || (s[d] = [0, 0]); q[0] = +(q[0] + A[i].c / A[i - 30].c).toFixed(9); q[1]++ } return s };
const lag = (X, s) => { for(const d in s) if(s[d][1] >= 3 && X.r[d] != null) X.lag[d] = s[d][0] / s[d][1] / (1 + X.r[d]) - 1 < -0.04 ? 1 : 0; return X };
/* 위 값을 KV에 넣기 좋게: 날마다 한 글자씩(없으면 -) */
const FLAGS = ['rg', 'up', 'lag', 'low'];
function pack(X){ const K = Object.keys(X.r).map(Number), a = Math.min(...K), n = Math.max(...K) - a + 1, x = { a, r: Array.from({ length: n }, (_, i) => X.r[a + i] == null ? null : X.r[a + i]) }; FLAGS.forEach(k => { x[k] = Array.from({ length: n }, (_, i) => X[k][a + i] == null ? '-' : X[k][a + i]).join('') }); return x }
function unpack(x){ const X = { rg: {}, up: {}, r: {}, lag: {}, low: {} }; x.r.forEach((v, i) => { if(v != null) X.r[x.a + i] = v; FLAGS.forEach(k => { if(x[k][i] !== '-') X[k][x.a + i] = +x[k][i] }) }); return X }

/* 봉마다 추세돌파 롱 · 엘리엇 ①② 롱 · ③ 숏이 열려 있는 방향 (1 롱, 2 숏, 둘 다면 3). c 4시간봉, D = daily(c), X = 위의 장세 */
function opens(c, D, X){ const n = c.length, OPN = new Uint8Array(n), ats = smaR(trR(c), 14), KS = [1, 2, 3], LIFE = { 1: 150, 2: 100, 3: 150 };
  /* 추세돌파: 전일 종가가 20일 고점을 넘고 비트코인이 100일 평균 위면 새 날 시가에. 5R을 벌면 손절을 진입가로, 전일 종가가 10일 저점 아래면 새 날 시가에 정리 */
  let T = null, had = false, had1 = false;   /* had · had1 = 오늘 · 어제 들고 있던 적이 있는지. 어제 들고 있었으면 하루 쉬어요 */
  const trend = (b, nd, x, y) => { if(nd){ had1 = had; had = !!T; if(T && x.cl < x.lo){ T = null; had = false; return } if(!T && x.cl > x.hi && !had1 && x.atr === x.atr && X.up[y] === 1 && 2 * x.atr / x.cl * 100 < 8 && !((x.r - X.r[y]) * 100 >= 10)){ T = { e: b.o, s: b.o - 2 * x.atr, t: b.o + 10 * x.atr }; had = true } }
    if(T && b.l <= T.s) T = null; else if(T && b.h >= T.t) T.s = Math.max(T.s, T.e) };
  /* 엘리엇: ATR 3배 지그재그의 꼭짓점 셋(A · B · C)으로 대기 주문을 걸어요. 체결되면 ①② 롱(알트가 뒤처진 때만)은 손절을 그대로 둔 채 익절3까지, ③ 숏은 1/3씩 익절하며, 모두 최대 200봉.
     ③은 하락장에서 비트코인이 30일 신저가로 마감한 다음 날만, 최근 7일에 10% 넘게 떨어진 코인은 빼요 */
  let z = 0, ep = null, eb = null, pA = null, pB = null, pC = null, low = false; const O = {}, Q = {};
  const move = (q, i) => { const b = c[i], adv = q.d > 0 ? b.l : b.h, fav = q.d > 0 ? b.h : b.l; if((adv - q.s) * q.d <= 0) return true; if(q.st === 0 && (fav - q.t1) * q.d >= 0){ q.st = 1; q.s = q.e } if(q.st === 1 && (fav - q.t2) * q.d >= 0){ q.st = 2; q.s = q.t1 } return (q.st === 2 && (fav - q.t3) * q.d >= 0) || i - q.i >= 200 };
  const pass = (k, o, i, y) => { const g = X.rg[y] || 0; return (k === 1 ? g === 1 && X.lag[y] === 1 : k === 2 ? (g === 1 || g === 2) && X.lag[y] === 1 : g === 4 && X.low[y] === 1 && i >= 42 && c[i].o / c[i - 42].o - 1 > -0.10) && Math.abs(o.t1 - o.e) / Math.max(Math.abs(o.e - o.s), 1e-9) >= 0.9 };
  for(let i = 0; i < n - 1; i++){ const b = c[i], y = dn(b.t) - 1, a = ats[i]; trend(b, i > 0 && y + 1 !== dn(c[i - 1].t), D[i], y);
    let nw = false, pp = null, hi = false; const th = fin(a) ? a * 3 : null;
    if(ep == null){ ep = b.h; eb = i } else if(z >= 0){ if(b.h >= ep){ ep = b.h; eb = i } else if(th != null && ep - b.l > th){ nw = true; pp = [ep, eb]; hi = true; z = -1; ep = b.l; eb = i } } else if(b.l <= ep){ ep = b.l; eb = i } else if(th != null && b.h - ep > th){ nw = true; pp = [ep, eb]; z = 1; ep = b.h; eb = i }
    for(const k of KS) if(Q[k] && move(Q[k], i)) Q[k] = null;
    for(const k of KS){ const o = O[k]; if(!o) continue; if((k === 1 ? b.l <= o.x : k === 2 ? b.h > o.x : b.h >= o.x) || i - o.i > LIFE[k]){ O[k] = null; continue } if(!(k === 1 ? b.h > o.e : k === 2 ? b.l <= o.e : b.l < o.e)) continue; O[k] = null; if(Q[k] || !pass(k, o, i, y) || (k === 2 && b.l <= o.s)) continue;
      Q[k] = { ...o, i, d: k === 3 ? -1 : 1, e: k === 1 ? Math.max(o.e, b.o) : Math.min(o.e, b.o), st: k === 3 ? 0 : 2 } }
    if(nw){ pA = pB; pB = pC; pC = pp[0]; const iC = pp[1];
      if(!hi){ const lo = ends(c, 'l', iC, 301, Math.min); low = lo != null && pC <= lo && 1 - pC / ends(c, 'h', iC, 301, Math.max) >= 0.30;
        if(pA != null && pC > pA && pB > pA){ const g = pB - pA; if((pB - pC) / g < 0.5 && b.c < pB) O[1] = { e: pB, x: pC, s: pC - 0.1 * a, t1: pC + 1.618 * g, t2: pC + 2 * g, t3: pC + 2.618 * g, i } } }
      else { if(low && pB != null && pC > pB){ const g = pC - pB, e = pC - 0.382 * g; O[2] = b.c > e ? { e, x: pC, s: Math.max(e - 1.5 * a, pB - 0.1 * a), t1: pC + 0.618 * g, t2: pC + g, t3: pC + 1.618 * g, i } : null }
        if(pA != null && pC < pA && pB < pA && b.c > pB){ const g = pA - pB, tg = m => Math.max(pC - m * g, pC * 0.02); O[3] = { e: pB, x: pC, s: pC + 0.1 * a, t1: tg(1.618), t2: tg(2), t3: tg(2.618), i } } } }
    OPN[i] = (T || Q[1] || Q[2] ? 1 : 0) | (Q[3] ? 2 : 0) }
  return OPN }

/* 방금 마감된 봉에서 파동에 들어가는지: { d, e, s, rk } 아니면 null. 비트코인 회복장(1)에는 쉬고, 하루의 마지막 봉이면 오늘 마감까지 넣은 장세로 봐요 */
function enter(c, X){ const i1 = c.length - 2, atr = atrW(c, 14), D = daily(c), opn = opens(c, D, X), f = scan(c, atr); let q = null, x = null;
  for(let i = 0; i <= i1; i++){ const b = c[i], v = f(i); if(q){ if(!hitS(q, b)) trail(q, b, atr[i]); else q = null; if(q && i - q.i >= HOLD) q = null }
    x = !v || q || wkEnd(b.t) || X.rg[dn(b.t + H4) - 1] === 1 || Math.sign(D[i].r || 0) !== v.d || opn[i] & (v.d > 0 ? 2 : 1) ? null : v; if(x) q = { i, ...x, tr: x.e } }
  return x }

/* 들고 있는 파동을 진입 봉부터 다시 따라가요. q0 = { t 신호 봉, d, e, s, rk }.
   돌려주는 값: al 지금 손절 (사이트처럼 0.25R 넘게 옮겨질 때만 바뀌어요), end 끝났으면 { t 끝난 봉, xp 정리한 값, tmo 기한이 지나 끝났으면 봉 수, R 수수료 뺀 결과 }, 아니면 null. 신호 봉이 c에 없으면 null */
function follow(c, q0){ const i0 = c.findIndex(b => b.t === q0.t); if(i0 < 0) return null; const atr = atrW(c, 14), q = { d: q0.d, e: q0.e, s: q0.s, rk: q0.rk, tr: q0.e, al: q0.s };
  for(let i = i0 + 1; i < c.length - 1; i++){ const b = c[i]; let xp = null, tmo = 0;
    if(hitS(q, b)) xp = q.d > 0 ? Math.min(q.s, b.o) : Math.max(q.s, b.o);
    else { trail(q, b, atr[i]); if((q.s - q.al) * q.d >= 0.25 * q.rk) q.al = q.s; if(i - i0 >= HOLD){ xp = b.c; tmo = HOLD } }
    if(xp != null) return { al: q.al, end: { t: b.t, xp, tmo, R: (xp - q.e) * q.d / q.rk - FEE / 100 * q.e / q.rk } } }
  return { al: q.al, end: null } }
return { shape, base, alt, lag, pack, unpack, daily, opens, enter, follow };
})();
/* U4 끝 */
const u4Load = async env => { let v = null; try{ v = JSON.parse(await env.WUHO.get('u4:st') || 'null') }catch(e){} v = v || {}; return { pos: v.pos || {}, q: v.q || [], seen: v.seen || [], ch: false } };
const u4Save = async (env, U) => { if(!U.ch) return; U.ch = false; await env.WUHO.put('u4:st', JSON.stringify({ pos: U.pos, q: U.q, seen: U.seen.slice(0, 150) })) };
/* 4시간봉이 새로 마감된 코인 하나. out에 알릴 일을 넣어요 */
function u4Coin(U, sym, c, out){
  const n = c.length, bar = c[n - 2].t, q = U.pos[sym], now = c[n - 1].c, once = k => { if(U.seen.includes(k)) return false; U.seen.unshift(k); return U.ch = true };
  if(q){ if(q.t >= bar) return; const r = U4.follow(c, q);
    if(r && !r.end){ if(Math.abs(r.al - q.al) > q.rk * 0.01){ out.push({ sym, a: 'mv', q, from: q.al, to: r.al, now }); q.al = r.al; U.ch = true } return }
    delete U.pos[sym]; U.ch = true; if(r) out.push({ sym, a: 'end', q, end: r.end, late: Math.round((bar - r.end.t) / 3600) }) }
  if(U4.shape(c) && once(`${sym}:${bar}`)) U.q.push({ s: sym, t: bar, at: Math.floor(Date.now() / 1000) });
}
/* 장세 (하루 한 번): 비트코인의 선물 일봉과 알트 12종의 현물 일봉 (사이트와 같게). 1분에 쓸 수 있는 계산 시간이 짧아서 알트를 6종씩 두 번에 나눠 받아요. 아직이면 null.
   o = { d 날짜, k 모양 번호(값이 늘면 올려요. 옛 서버가 적어 둔 것은 다시 받아요), f 해 본 횟수, a 더한 알트, s 날마다 [합, 개수], x 비트코인 몫 }, 다 되면 { d, k, ok, x } */
const U4K = 3;
async function u4Ctx(env, B){
  const d0 = Math.floor(Date.now() / 864e5), m = MEM.get('u4:ctx'); if(m && m.v.d === d0) return m.v.X;
  const save = () => env.WUHO.put('u4:ctx', JSON.stringify(o)), done = () => { const X = U4.unpack(o.x); MEM.set('u4:ctx', { at: Date.now(), v: { d: d0, X } }); return X };
  let o = JSON.parse(await env.WUHO.get('u4:ctx') || 'null'); if(!o || o.d !== d0 || o.k !== U4K) o = { d: d0, k: U4K, f: 0, a: [], s: {} }; if(o.ok) return done();
  if(B.n < 7 || (o.f > 11 && Math.floor(Date.now() / 6e4) % 10)) return null; B.busy = true; o.f++; await save();   /* 계산하다 멈춰도 횟수는 남게 먼저 적어요 */
  const part = EW_ALTS.filter(b => !o.a.includes(b)).slice(0, o.f > 4 ? 2 : 6), fresh = r => r.length > 40 && r[r.length - 1].t >= (d0 - 1) * 86400, get = (b, n, spot) => kOf(b + 'USDT', '1d', n, B, spot).catch(() => []);
  const [btc, ...R] = await Promise.all([o.x ? [] : get('BTC', 1000), ...part.map(b => get(b, 499, true))]); if(btc.length >= 250 && fresh(btc)) o.x = U4.pack(U4.base(btc)); R.forEach((r, i) => { if(fresh(r)){ U4.alt(o.s, r); o.a.push(part[i]) } });
  /* 여섯 번을 해도 못 받는 알트(상장이 끝난 코인)는 빼고 마무리해요 */
  if(o.x && (o.a.length === EW_ALTS.length || (o.f > 5 && o.a.length > 2))) o = { d: d0, k: U4K, ok: 1, x: U4.pack(U4.lag(U4.unpack(o.x), o.s)) };
  await save(); return o.ok ? done() : null;
}
const u4Bars = async (sym, n, B) => { let c = await kOf(sym, '4h', 1000, B); while(c.length && c.length < n){ const t0 = c[0].t, o = (await kOf(sym, '4h', Math.min(1500, n - c.length), B, false, t0 * 1000 - 1)).filter(b => b.t < t0); if(!o.length) break; c = o.concat(c) } return c };
/* 자세히 볼 것 하나. 이번 1분을 썼으면 true (그러면 묶음은 다음 바퀴에) */
async function u4Step(env, want, U, B, bar){
  const old = U.q.length; U.q = U.q.filter(x => x.t === bar); if(U.q.length < old) U.ch = true;   /* 그 사이 다음 봉이 마감된 것은 늦었어요 */
  const it = U.q[0], now = Math.floor(Date.now() / 1000), drop = async () => { U.q.shift(); U.ch = true; await u4Save(env, U) }; if(!it) return false;
  if(B.n < 5 || (B.busy && now - it.at < 240)) return false;   /* 다른 무거운 일이 있는 1분은 피하되, 4분을 기다렸으면 같이 해요 */
  const n0 = B.n, X = await u4Ctx(env, B); if(!X || B.n < n0) return B.n < n0;   /* 장세를 받는 데 이번 1분을 썼으면 코인은 다음 1분에 (1분에 쓸 수 있는 계산 시간이 짧아요) */
  /* 다섯 번을 해도 안 되면 접어요. 두 번 실패하면(계산 시간을 넘기는 등) 봉을 절반만 봐요 */
  const id = it.s + ':' + it.t, T = JSON.parse(await env.WUHO.get('u4:try') || 'null'), f = T && T.id === id ? T.f : 0; if(f >= 5){ await drop(); return false }
  await env.WUHO.put('u4:try', JSON.stringify({ id, f: f + 1 }));
  B.busy = true; const c = await u4Bars(it.s, f >= 2 ? 1000 : 2000, B); if(c.length < 300 || c[c.length - 2].t !== it.t) return true;
  const x = U4.enter(c, X); if(!x){ await drop(); return true }
  const q = U.pos[it.s] = { t: it.t, d: x.d, e: x.e, s: x.s, rk: x.rk, al: x.s }; await drop();
  const sg = ['sc_u4', '4h', { s: it.s, d: x.d, e: x.e, sl: x.s, t: it.t, f: '파동' }, it.t + 14400]; sigLog(...sg);
  await u4Say(env, want, [{ sym: it.s, a: 'in', q, sg, now: c[c.length - 1].c, ev: await evOf(env, { src: 'sc_u4', s: it.s, d: x.d, at: sg[3], e: x.e }, { c4: c }, B) }]); return true;
}
/* 알림 글. 하나면 첫 줄이 제목, 여럿이면 한 통으로 */
function u4Text(x, many){
  const { q } = x, L = q.d > 0, nm = `${coinNm(x.sym)} ${many ? '' : '통합 '}파동 ${L ? '롱' : '숏'}`, R = v => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}R`, w = [], say = (ic, t) => `${ic} ${nm}${t}${many ? ': ' : ' (4시간봉)\n'}${w.join(many ? ' · ' : '\n')}`;
  if(x.a === 'in'){ const ev = many ? evTag(x.ev).slice(3) : evLine(x.ev); w.push(`지금 시장가로 진입 (신호 봉 종가 ${fmt(q.e)} · 지금 ${fmt(x.now)}) · 손절 ${fmt(q.s)} (${pct((q.s / q.e - 1) * 100)})`, `종가가 ${fmt(q.e + q.d * q.rk)} ${L ? '위로' : '아래로'} 가면 손절이 따라가요 · 최대 30봉 (5일)`, ...(ev ? [ev] : [])); return say(L ? '🟢' : '🔻', '') }
  if(x.a === 'mv'){ w.push(`새 손절 ${fmt(x.to)} (전에는 ${fmt(x.from)})`, `진입 ${fmt(q.e)} · 지금 ${fmt(x.now)} (${R((x.now - q.e) * q.d / q.rk)})`); return say('🔁', ' 손절 이동') }
  /* 손절은 0.25R 넘게 옮겨질 때만 알려서, 규칙의 손절선이 알려 드린 것보다 가까울 수 있어요. 그러면 아직 들고 있을 수 있으니 같이 적어요 */
  const z = x.end; w.push(z.tmo ? `${z.tmo}봉이 지났어요. 지금 시장가로 정리하세요 (봉 종가 ${fmt(z.xp)})` : `손절선 ${fmt(z.xp)}에 닿았어요${x.late ? ` (${x.late}시간 전 봉)` : ''}${(z.xp - q.al) * q.d > q.rk * 0.01 ? `. 손절을 ${fmt(q.al)}에 두었다면 아직 들고 있을 수 있어요. 지금 시장가로 정리하세요` : ''}`, `규칙상 결과 ${R(z.R)} (수수료 0.11% 뺌)`); return say(z.R > -0.2 ? '⚪' : '🔴', ' 끝');
}
async function u4Say(env, want, L){
  const text = L.length < 2 ? u4Text(L[0]) : `📋 통합 파동 소식 ${L.length}개 (4시간봉)\n${L.map(x => u4Text(x, true)).join('\n')}`, btn = chartBtns(env, L.map(x => ({ sym: x.sym, g: { src: 'sc_u4', tf: '4h', d: x.q.d, t: x.a === 'in' ? x.q.t : 0 } })));
  await Promise.all(want.map(cr => tellSig(env, cr, text, btn, L.map(x => nqOf(x.sg, x.ev)))));
}

/* 엘리엇 타점 v3.4: 사이트 js/ind4.js의 ewCore · ewLate · ewPlan을 글자 그대로 옮겨 왔어요 (시험이 두 곳이 같은지 봐요). 기본값도 사이트 지표와 같아요 (롱은 A급만) */
const EWP = { mult:3, w3:1, shallow:0.5, w3exp:150, pb:1, pbR:0.382, pbStop:0, lbk:300, drop:30, pbexp:100, s3:1, s3Low:30, s3Drop:10, s4:1, s4atr:8, s4R:0.618, s4Stop:0, s5:2, s6:1, s6RR:2, s7:1, fLen:50, fLong:200, strict:1, minRR:0.9,
  useAlt:1, altLag:4, altDays:30, longGrade:1, exitA:0, maxHold:200, riskPct:0.5, multA:2, multB:0.5, multU:1, multS:1, lateMax:0.5, lateBars:18 };
const EW = (() => {
const sma = (vals, p) => { const out = new Array(vals.length).fill(null); let s = 0;
  for(let i=0;i<vals.length;i++){ s += vals[i]; if(i>=p) s -= vals[i-p]; if(i>=p-1) out[i] = s/p } return out };
const trueRange = c => c.map((b, i) => i === 0 ? b.high - b.low : Math.max(b.high - b.low, Math.abs(b.high - c[i - 1].close), Math.abs(b.low - c[i - 1].close)));
const CL = '#089981', CS = '#f23645', GY = '#8d95a5';
const regOkOf = (code, rg, lag) => code === 1 ? rg === 1 || (rg === 2 && !!lag) : code === 2 ? rg === 1 || rg === 2 : code === 3 ? rg === 4 : code === 6 ? rg === 2 : rg === 3;
const bullOf = (code, rg, gr) => code === 1 && rg === 2 && gr === 1;
const lateReg = (code, rg) => code <= 2 ? rg <= 2 : code === 3 ? rg === 4 : code === 6 ? rg === 2 : rg === 3;
const ORD = [1, 2, 3, 4, 7], atEnd = s => s.code === 5 || s.code === 6;
function ewCore(c, p, fu, lu, tick, au, bl, self){
  const n = c.length, mult = +p.mult, useW3 = +p.w3 !== 0, shallowMax = +p.shallow, w3Expire = Math.round(+p.w3exp), usePB = +p.pb !== 0, pbRatio = +p.pbR, pbStopMode = +p.pbStop | 0, lbk = Math.round(+p.lbk), dropMin = +p.drop / 100, pbExpire = Math.round(+p.pbexp),
    useS3 = +p.s3 !== 0, s3Drop = +p.s3Drop || 10, holdA = +p.exitA === 0, maxHold = Math.max(20, Math.round(+p.maxHold) || 200), useS4 = +p.s4 !== 0, s4MinAtr = +p.s4atr, s4Ratio = +p.s4R, s4StopMode = +p.s4Stop | 0, useS5 = +p.s5 === 1, useS6 = +p.s6 !== 0, useS7 = +p.s7 !== 0, strict = +p.strict !== 0, minRR = +p.minRR, aOnlyP = +p.longGrade === 1, num = (x, d) => x == null || x === '' || !isFinite(+x) ? d : +x, mA = num(p.multA, 2), mB = num(p.multB, .5), mU = num(p.multU, 1), needOf = k => k === 6 ? Math.max(minRR, num(p.s6RR, 2)) : minRR;
  const w3F = [1.618, 2.0, 2.618], pbF = [0.618, 1.0, 1.618], s6F = [1.0, 1.618, 2.0], EQ = 1 + 1e-9, intv = n > 1 ? c[1].time - c[0].time : 14400, bars7 = Math.min(2000, Math.max(1, Math.round(604800 / intv)));
  const atrA = sma(trueRange(c), 14), cum = new Array(n); { let s = 0; for(let i = 0; i < n; i++){ s += c[i].volume || 0; cum[i] = s } }
  /* 봉 a+1 ~ b 의 평균 거래량 (원본 volMean) */
  const volMean = (a, b) => (cum[b] - (a >= 0 ? cum[a] : 0)) / Math.max(1, b - a);
  /* 최근 lbk+1봉 최저·최고 (피벗 봉 기준으로 꺼내 씀) */
  const LO = new Array(n).fill(null), HI = new Array(n).fill(null); for(let i = lbk; i < n; i++){ let lo = Infinity, hi = -Infinity; for(let k = i - lbk; k <= i; k++){ if(c[k].low < lo) lo = c[k].low; if(c[k].high > hi) hi = c[k].high } LO[i] = lo; HI[i] = hi }
  let zdir = 0, ep = null, ei = 0, pA = null, pB = null, pC = null, iA = null, iB = null, iC = null, cIsHigh = false, lowCtx = false; const pv = [], pvI = [];
  const O = { 1:{ on:false }, 2:{ on:false }, 3:{ on:false }, 4:{ on:false }, 7:{ on:false } };   /* 대기 주문 ①②③④⑦ */
  const LV = [];                                                                                  /* 아직 살아 있는 타점들. 한 종목에서 겹쳐도 하나씩 따로 따라가요 */
  const sigs = [], track = [], regAt = new Array(n), PS = [], evs = [], FL = {}, zoneAt = new Array(n).fill(false), canAt = new Array(n).fill(false), dayAt = new Array(n).fill(0), grAt = new Array(n).fill(0);
  const rrOf = o => Math.abs(o.t1 - o.entry) / Math.max(Math.abs(o.entry - o.stop), tick);
  /* 그 봉의 알트 상태 · 알트 뒤처짐(A급 구간) · A급만 · 롱 등급(1 A급, 2 B급, 0 없음) */
  let AS = null, lag = false, aOnly = false, gr = 0;
  /* ③ 하락장 이탈 숏: BTC가 전일 종가로 신저가를 쓴 날 + 이 종목의 최근 7일 하락이 한도 안 (체결되는 봉에서 확인).
     ⑥ 상승장 낮은 고점 숏: 상승장이고 알트가 뒤처지지 않은 날 + 7일 하락이 한도 안 + BTC가 아님 */
  let gap = null, s3Z = false, chg7 = null, s3c = false, s6c = false;
  /* 걸어 둔 롱(①②)의 위험 배수. 상승장의 ①은 따로 (날이 바뀌며 달라지면 포지션 크기를 다시 알려요) */
  let wt = [0, 1, 1];
  /* 타점이 끝났을 때: y 끝난 가격. net = 원본의 과거 통계와 같은 비용을 뺀 R (왕복 수수료 0.15%, 펀딩비 하루 0.03%, 손절 미끄러짐 0.1%, 본절 부근에서는 0.05%) */
  const finish = (T, i, y, res, text) => { const s = T.sig, sp = s.risk / s.entry, g = T.got + (T.keep ? 1 : 1 - T.stage / 3) * (y - s.entry) * T.dir / s.risk, a = g - .0015 / sp;
    Object.assign(s, { res, endI: i, endPx: y, stage: T.stage, live: false, net: a - .0003 * (i - T.i0) * intv / 86400 / sp - (a < -.5 ? .001 : a <= .05 ? .0005 : 0) / sp }); track.push({ i, y, up: (T.dir > 0) === ((y - s.entry) * T.dir > 0), text, end: true, sig: s }) };
  /* 익절1(k = 1)이나 익절2(k = 2)를 지났을 때: 1/3씩 익절하는 자리는 1/3을 확정하고 손절을 ns로 옮겨요 */
  const step = (T, i, k, y, ns) => { const s = T.sig; T.stage = k; if(!T.keep){ T.got += (y - s.entry) * T.dir / s.risk / 3; T.stop = ns } track.push({ i, y, up: T.dir > 0, text: `익절${k} ${T.keep ? '지점 통과 · 계속 보유' : k === 1 ? '도달 · 손절을 진입가로' : '도달 · 손절을 익절1로'}`, sig: s }) };
  /* 롱(①②): 알트가 뒤처진 구간(A급)에서는 거래량 조건을 보지 않고, "A급만"이면 B급은 통과시키지 않아요. 숏은 그대로 */
  const passV = (k, o, rg) => regOkOf(k, rg, lag) && (k <= 2 ? (o.volOK || lag) && (!aOnly || lag) : o.volOK) && (k !== 3 || s3c) && rrOf(o) >= minRR, passOf = (k, o, rg) => o.on && passV(k, o, rg);
  let prevPass = {};
  for(let i = 0; i < n; i++){ const b = c[i], atrv = atrA[i], f = fu(b.time), l = lu(b.time), regime = f ? (l ? 2 : 1) : (l ? 3 : 4); regAt[i] = regime;
    { const z0 = s3Z; gap = bl ? bl(b.time) : null; s3Z = regime === 4 && gap != null && gap <= 0.0001; chg7 = i >= bars7 ? b.open / c[i - bars7].open - 1 : null; s3c = s3Z && chg7 != null && chg7 > -s3Drop / 100; if(useS3 && s3Z && !z0 && i) evs.push({ i, kind: 's3' }) }
    /* 알트 상태 (전일 확정). 바뀌면 알림: 알트 상태 변경, 롱 A급 구간(장세 일치 + 알트 뒤처짐) 시작·끝 */
    const pAS = AS, pZone = i > 0 && zoneAt[i - 1]; AS = au ? au(b.time) : null; lag = !!AS && AS.lag; aOnly = !!AS && aOnlyP; gr = !AS ? 0 : lag ? 1 : 2; grAt[i] = gr;
    const s6Z = regime === 2 && !!AS && !lag && !self; s6c = s6Z && chg7 != null && chg7 > -s3Drop / 100;
    /* 신호가 나올 수 있는 날인지: 숏 −1, 롱 1, 쉬는 날 0 (B급 롱 ②와 숏 ⑥이 모두 되는 날은 원본처럼 숏으로) */
    dayAt[i] = (regime === 2 ? useS6 && s6Z : regime === 3 ? useS4 || useS7 : regime === 4 && useS3 && s3Z) ? -1 : regime <= 2 && (!aOnly || lag) ? 1 : 0; canAt[i] = dayAt[i] !== 0;
    const wt0 = wt, wg = gr === 1 ? mA : gr === 2 ? mB : 1; wt = [0, bullOf(1, regime, gr) ? mU : wg, wg];
    const zone = zoneAt[i] = lag && (regime === 1 || regime === 2), altChg = !!AS && !!pAS && lag !== pAS.lag;
    if(altChg) evs.push({ i, kind: 'alt', lag, rel: AS.rel }); if(i > 0 && zone !== pZone) evs.push({ i, kind: 'zone', on: zone });
    const O0 = {}; for(const k of ORD) O0[k] = O[k].on ? O[k] : null;   /* 이 봉이 열릴 때 걸려 있던 주문 */
    /* ATR 지그재그. 피벗은 봉이 끝났을 때만 확정해요 (맨 끝 봉은 아직 진행 중이라, 봉 중간의 작은 ATR 때문에 확정된 것처럼 보였다가 사라질 수 있어요) */
    let newPivot = false;
    if(ep == null){ ep = b.high; ei = i }
    else { const th = atrv == null ? NaN : atrv * mult * EQ;   /* EQ = 문턱과 딱 같은 값이 더하기 오차 때문에 넘은 것처럼 보이지 않게 (차트 · 스캐너 · 서버는 앞에 받은 봉 수가 달라서 오차도 조금씩 달라요) */
      if(zdir >= 0){ if(b.high >= ep){ ep = b.high; ei = i } else if(ep - b.low > th && i < n - 1){ pA = pB; pB = pC; pC = ep; iA = iB; iB = iC; iC = ei; cIsHigh = true; newPivot = true; zdir = -1; ep = b.low; ei = i } }
      else { if(b.low <= ep){ ep = b.low; ei = i } else if(b.high - ep > th && i < n - 1){ pA = pB; pB = pC; pC = ep; iA = iB; iB = iC; iC = ei; cIsHigh = false; newPivot = true; zdir = 1; ep = b.high; ei = i } } }
    /* 대기 주문 체결·취소 (새 피벗 처리보다 먼저). ②④⑦ 지정가는 한 봉에서 취소와 체결이 겹치면 취소 */
    const fired = [], isNew = {};
    { const o = O[1]; if(o.on){ if(b.low <= o.cancel || i - o.bar > w3Expire) o.on = false; else if(b.high > o.entry){ fired.push(1); o.on = false } } }
    { const o = O[2]; if(o.on){ if(b.high > o.cancel || i - o.bar > pbExpire) o.on = false; else if(b.low <= o.entry){ fired.push(2); o.on = false } } }
    { const o = O[3]; if(o.on){ if(b.high >= o.cancel || i - o.bar > w3Expire) o.on = false; else if(b.low < o.entry){ fired.push(3); o.on = false } } }
    { const o = O[4]; if(o.on){ if(b.low < o.cancel || i - o.bar > pbExpire) o.on = false; else if(b.high >= o.entry){ fired.push(4); o.on = false } } }
    { const o = O[7]; if(o.on){ if(b.low < o.cancel || i - o.bar > pbExpire) o.on = false; else if(b.high >= o.entry){ fired.push(7); o.on = false } } }
    let s5 = null, s6 = null;
    if(newPivot){ pv.push(pC); pvI.push(iC); if(pv.length > 6){ pv.shift(); pvI.shift() }
      const vBase = iB == null ? null : volMean(Math.max(0, iB - 101), iB - 1), vLegBC = iB == null || !(vBase > 0) ? null : volMean(iB, iC) / vBase,
        vBaseA = iA == null ? null : volMean(Math.max(0, iA - 101), iA - 1), vLegAB = iA == null || !(vBaseA > 0) ? null : volMean(iA, iB) / vBaseA,
        vAB = iA == null ? null : volMean(iA, iB), v21 = vAB == null || !(vAB > 0) ? null : volMean(iB, iC) / vAB, fx = x => x == null ? '자료 없음' : x.toFixed(2) + '배';
      if(cIsHigh && useS5 && pv.length === 6){ const [q0, q1, q2, q3, q4, q5] = pv, v1 = q1 - q0, v3 = q3 - q2, v5 = q5 - q4;
        if(q2 > q0 && q4 > q2 && q3 > q1 && q5 > q3 && !(v3 < v1 && v3 < v5) && b.close > q4 * 1.003)
          s5 = { entry: b.close, stop: q5 + 0.1 * atrv, t1: q4, t2: q2, t3: q0, leg: v5, volOK: true, pts: pv.map((y, m) => ({ i: pvI[m], y })), nm: ['0', '1', '2', '3', '4', '5'], info: `5파 거래량: 평소의 ${fx(vLegBC)}\n5파/1파 길이 ${(v5 / v1).toFixed(2)}, 3파/1파 ${(v3 / v1).toFixed(2)}\n참고: 5파 거래량 크기는 과거 성과와 뚜렷한 관계가 없었음` } }
      if(!cIsHigh){
        /* 저점 피벗 봉 기준으로 직전 lbk봉 안의 최저가인지, 그 구간 고점 대비 충분히 내렸는지 */
        lowCtx = LO[iC] != null && pC <= LO[iC] && (1 - pC / HI[iC]) >= dropMin;
        if(useW3 && pA != null && pC > pA && pB > pA){ const leg = pB - pA, r2 = (pB - pC) / leg;
          if(r2 < shallowMax && b.close < pB){ const c1 = v21 == null ? '' : v21 >= 1.0 ? '\n→ 눌림 거래량이 1파 이상: 과거 성과 좋음(+0.2R 이상)' : v21 < 0.5 ? '\n→ 눌림 거래량이 1파의 절반 미만: 과거 성과 나쁨(-0.07R)' : '', c2 = vLegAB == null ? '' : vLegAB >= 2.5 ? '\n→ 1파 거래량 과열(2.5배 이상): 재돌파 확률 38%로 낮음' : vLegAB < 0.7 ? '\n→ 1파 거래량 약함: 과거 성과 0 근처' : '';
            O[1] = { on:true, entry: pB, cancel: pC, stop: pC - 0.1 * atrv, t1: pC + w3F[0] * leg, t2: pC + w3F[1] * leg, t3: pC + w3F[2] * leg, bar: i, leg, volOK: v21 == null || v21 >= 0.75, pts: [{ i: iA, y: pA }, { i: iB, y: pB }, { i: iC, y: pC }], nm: ['0', '1', '2'],
              info: `2파 되돌림 ${(r2 * 100).toFixed(0)}%\n1파 거래량: 평소의 ${fx(vLegAB)}\n2파 거래량: 1파의 ${fx(v21)}${c1}${c2}` }; isNew[1] = 1 } }
        if(useS4 && pB != null && pB > pC && (pB - pC) * EQ >= s4MinAtr * atrv){ const legS = pB - pC, eS = pC + s4Ratio * legS;
          /* 숏 목표는 비율(로그) 기준: 레그 저점 × (저점/고점)^배수. 산술 확장은 큰 하락 뒤 0 아래로 내려감 */
          if(b.close < eS){ O[4] = { on:true, entry: eS, cancel: pC, stop: (s4StopMode === 0 && s4Ratio < 0.75 ? pC + 0.786 * legS : pB) + 0.1 * atrv, t1: pC * Math.pow(pC / pB, pbF[0]), t2: pC * Math.pow(pC / pB, pbF[1]), t3: pC * Math.pow(pC / pB, pbF[2]), bar: i, leg: legS, volOK: true, pts: [{ i: iB, y: pB }, { i: iC, y: pC }], nm: ['고점', '하락'],
            info: `하락 레그 크기: ATR의 ${(legS / atrv).toFixed(1)}배, ${(legS / pB * 100).toFixed(1)}%\n하락 레그 거래량: 평소의 ${fx(vLegBC)}\n참고: 거래량 크기에 따른 성과 차이는 작았음` }; isNew[4] = 1 }
          else O[4].on = false }
        /* ⑦ 피벗 O(고점) → X(저점) → A(고점) → B(저점, 방금 확정): 하락 임펄스 뒤 상승 ABC 조정의 C = A 지점에 숏 */
        if(useS7 && pv.length >= 4){ const o7 = pv[pv.length - 4], x7 = pA, a7 = pB, b7 = pC, imp7 = o7 - x7, ca7 = a7 - x7;
          if(imp7 > 0 && ca7 > 0 && b7 > x7 && b7 < a7){ const rB7 = (a7 - b7) / ca7;
            if(rB7 >= 0.382 && rB7 <= 0.886 && ca7 / imp7 <= 0.618){ const e7 = b7 + ca7;
              if(e7 < o7 && e7 > a7 && b.close < e7){ O[7] = { on:true, entry: e7, cancel: b7, stop: e7 + 1.5 * atrv, t1: b7, t2: x7, t3: Math.max(x7 - 0.618 * ca7, tick), bar: i, leg: ca7, volOK: true,
                pts: [{ i: iA, y: x7 }, { i: iB, y: a7 }, { i: iC, y: b7 }], nm: ['X', 'A', 'B'], info: `A파: 하락 임펄스의 ${(ca7 / imp7 * 100).toFixed(0)}%\nB 되돌림: A파의 ${(rB7 * 100).toFixed(0)}%\nA파 거래량: 평소의 ${fx(vLegAB)}\nB파 거래량: A파의 ${fx(v21)}\n참고: 거래량에 따른 성과 차이는 따로 검증하지 않았음` }; isNew[7] = 1 } } } } }
      else {
        /* ⑥ 하락 1파(P0 고점 → P1 저점) 뒤 반등이 1파의 절반을 못 가고 꺾여 낮은 고점 P2가 확정된 이 봉의 종가에 숏. 장세 조건(s6c)은 아래에서 봐요 */
        if(useS6 && pA != null && pC < pA && pB < pA){ const leg6 = pA - pB, r6 = (pC - pB) / leg6, fl6 = x => Math.max(x, pC * 0.02);
          if(r6 < 0.5 && b.close > pB) s6 = { entry: b.close, stop: pC + 0.1 * atrv, t1: fl6(pC - s6F[0] * leg6), t2: fl6(pC - s6F[1] * leg6), t3: fl6(pC - s6F[2] * leg6), leg: leg6, volOK: true, pts: [{ i: iA, y: pA }, { i: iB, y: pB }, { i: iC, y: pC }], nm: ['0', '1', '2'],
            info: `반등 되돌림 ${(r6 * 100).toFixed(0)}%\n하락 1파 거래량: 평소의 ${fx(vLegAB)}\n반등 거래량: 1파의 ${fx(v21)}\n참고: 익절1 손익비가 클수록 나았음(2~3 +0.6R, 3 이상 +1.0R, 상위 80종목)` } }
        if(useS3 && pA != null && pC < pA && pB < pA){ const legD = pA - pB, rD = (pC - pB) / legD;
          if(b.close > pB){ const fl3 = x => Math.max(x, pC * 0.02);   /* 목표가 0 아래로 내려가지 않게 반등 고점의 2%가 바닥 */
            O[3] = { on:true, entry: pB, cancel: pC, stop: pC + 0.1 * atrv, t1: fl3(pC - w3F[0] * legD), t2: fl3(pC - w3F[1] * legD), t3: fl3(pC - w3F[2] * legD), bar: i, leg: legD, volOK: true, pts: [{ i: iA, y: pA }, { i: iB, y: pB }, { i: iC, y: pC }], nm: ['0', '1', '2'],
              info: `반등 되돌림 ${(rD * 100).toFixed(0)}%\n하락 1파 거래량: 평소의 ${fx(vLegAB)}\n반등 거래량: 1파의 ${fx(v21)}\n참고: 되돌림 깊이나 거래량에 따른 성과 차이는 작았음` }; isNew[3] = 1 } }
        if(usePB && lowCtx && pB != null && pC > pB){ const legU = pC - pB, eU = pC - pbRatio * legU;
          if(b.close > eU){ const e1 = vLegBC == null ? '' : vLegBC >= 1.0 && vLegBC < 2.5 ? '\n→ 임펄스 거래량 1~2.5배: 과거 성과 좋음(+0.25R)' : vLegBC >= 2.5 ? '\n→ 임펄스 거래량 과열: 과거 성과 낮음(+0.09R)' : '';
            O[2] = { on:true, entry: eU, cancel: pC, stop: pbStopMode === 0 ? Math.max(eU - 1.5 * atrv, pB - 0.1 * atrv) : pbStopMode === 1 && pbRatio < 0.75 ? pC - 0.786 * legU - 0.1 * atrv : pB - 0.1 * atrv, t1: pC + pbF[0] * legU, t2: pC + pbF[1] * legU, t3: pC + pbF[2] * legU, bar: i, leg: legU,
              volOK: vLegBC == null || vLegBC >= 1.0, pts: [{ i: iB, y: pB }, { i: iC, y: pC }], nm: ['저점', '임펄스'], info: `임펄스 크기: ATR의 ${(legU / atrv).toFixed(1)}배, +${(legU / pB * 100).toFixed(1)}%\n임펄스 거래량: 평소의 ${fx(vLegBC)}${e1}` }; isNew[2] = 1 }
          else O[2].on = false } } }
    /* 대기 주문 알림 (엄선 통과 기준). 봉이 열릴 때 정해지는 일: 날이 바뀌며 조건에 들어온 주문(in)과 벗어난 주문(out), 조건은 그대로인데 위험 배수가 달라진 롱(size).
       봉이 끝날 때 정해지는 일: 걸어 둔 주문이 체결 없이 취소되거나 새 주문으로 바뀜(gone), 새 주문이 생김(arm) */
    const pass = {}; ORD.forEach(k => { pass[k] = passOf(k, O[k], regime); const o0 = O0[k], p0 = !!o0 && passV(k, o0, regime), fd = fired.includes(k), g = k <= 2 ? gr : 0;
      if(p0 && !prevPass[k]) evs.push({ i, k, kind: 'in', o: { ...o0 }, gr: g, hit: fd, stay: pass[k] && !isNew[k] });
      if(prevPass[k] && !p0) evs.push({ i, k, kind: 'out' });
      if(prevPass[k] && p0 && k <= 2 && wt[k] !== wt0[k]) evs.push({ i, k, kind: 'size', o: { ...o0 }, gr: g, hit: fd, stay: pass[k] && !isNew[k] });
      if(p0 && !fd && (!O[k].on || isNew[k])) evs.push({ i, k, kind: 'gone', why: isNew[k] ? '새 파동이 확정돼 주문이 바뀜' : '취소 가격 도달 또는 대기 기간 만료' });
      if(pass[k] && isNew[k]) evs.push({ i, k, kind: 'arm', o: { ...O[k] }, gr: g }) });
    PS[i] = pass; prevPass = pass;
    /* 살아 있는 타점의 진행 (1/3씩 익절, 익절1 뒤 본절, 익절2 뒤 익절1로 손절 이동. 롱 A급은 손절을 그대로 두고 익절3까지 보유. maxHold봉이 지나면 정리). 같은 봉에서 손절과 익절에 모두 닿으면 손절로 봐요 */
    for(let m = LV.length - 1; m >= 0; m--){ const T = LV[m], s = T.sig, hit = y => ((T.dir > 0 ? b.high : b.low) - y) * T.dir >= 0; let E = null;
      if(((T.dir > 0 ? b.low : b.high) - T.stop) * T.dir <= 0) E = [T.stop, ...(T.stage === 0 || T.keep ? ['stop', '손절'] : T.stage === 1 ? ['be', '본절 종료'] : ['tp1', '익절1 가격에서 종료'])];
      else { if(T.stage === 0 && hit(s.t1)) step(T, i, 1, s.t1, s.entry); if(T.stage === 1 && hit(s.t2)) step(T, i, 2, s.t2, s.t1);
        if(T.stage === 2 && hit(s.t3)) E = [s.t3, 'tp3', '익절3 도달']; else if(i - T.i0 >= maxHold) E = [b.close, 'time', `${Math.round(maxHold * intv / 86400)}일 지나 정리`] }
      s.stage = T.stage; s.cur = T.stop; if(E){ finish(T, i, ...E); LV.splice(m, 1) } }
    /* 새 타점 (원본 순서: ① ② ③ ④ ⑦ ⑥ ⑤) */
    const emit = (code, o) => { const isLong = code <= 2, fl = x => isLong ? x : Math.max(x, tick), t1 = code === 5 ? o.t1 : fl(o.t1), t2 = code === 5 ? o.t2 : fl(o.t2), t3 = code === 5 ? o.t3 : fl(o.t3);
      /* 롱은 알트 뒤처짐이면 거래량 조건을 보지 않고, "A급만"이면 B급은 엄선에서 빠져요. 등급은 엄선 통과한 롱에만 */
      const risk = Math.max(Math.abs(o.entry - o.stop), tick), rr1 = Math.abs(t1 - o.entry) / risk, regOK = regOkOf(code, regime, lag) && (code !== 3 || s3c) && (code !== 6 || s6c), volOK = isLong ? o.volOK || lag : o.volOK, gradeOK = !(isLong && aOnly && gr === 2),
        aligned = regOK && volOK && rr1 >= needOf(code) && gradeOK, g = aligned && isLong ? gr : 0, six = code === 6;
      if(prevPassAt(i - 1, code) && !aligned) evs.push({ i, k: code, kind: 'miss' });
      if(!(aligned || !strict)) return;
      const s = { i, code, isLong, entry: o.entry, stop: o.stop, t1, t2, t3, risk, rr1, rr2: Math.abs(t2 - o.entry) / risk, rr3: Math.abs(t3 - o.entry) / risk, aligned, regOK, volOK, vol0: o.volOK, gradeOK, need: needOf(code), grade: g, gr: isLong ? gr : 0, bull: bullOf(code, regime, gr), btc: six && !!self, alt: (isLong || six) && AS ? AS.rel : null, lag: (isLong || six) && lag, regime, keep: g === 1 && holdA, gap: code === 3 ? gap : null, chg7: code === 3 || six ? chg7 : null, leg: o.leg, pts: o.pts, nm: o.nm, info: o.info, stage: 0, cur: o.stop, live: true, res: null }, T = { sig: s, dir: isLong ? 1 : -1, stop: o.stop, stage: 0, keep: s.keep, got: 0, i0: i };
      sigs.push(s); if(((isLong ? b.low : b.high) - o.stop) * T.dir <= 0) finish(T, i, o.stop, 'stop0', '진입 봉에서 손절'); else LV.push(T) };
    const prevPassAt = (j, k) => j >= 0 && PS[j] && PS[j][k];
    for(const code of ORD) if(fired.includes(code)){ FL[code] = i; emit(code, O[code]) }   /* FL = 타점마다 마지막으로 체결된 봉 (조건에 안 맞은 체결도) */
    /* 손익비가 모자란 ⑥은 앞서 나온 좋은 ⑥을 밀어내지 않아요 (늦은 진입은 마지막으로 나온 자리만 봐요) */
    if(s6){ if(!strict || rrOf(s6) >= needOf(6)) FL[6] = i; emit(6, s6) }
    if(s5){ FL[5] = i; emit(5, s5) }
  }
  const lastPass = n ? PS[n - 1] : {};
  return { sigs, track, O, pv, pvI, cIsHigh, ep, regime: n ? regAt[n - 1] : 4, regAt, atr: n ? atrA[n - 1] : null, pass: lastPass, evs, fl: FL, gap, s3Z, s3c, s6c, need6: needOf(6), chg7, zoneAt, canAt, dayAt, grAt, alt: AS, gr, lag, aOnly, self: !!self };
}
/* 늦은 진입 · 스캐너가 볼 것: 이것도 사이트 js/ind4.js의 글 그대로 */
function ewLate(c, s, rg, max, bars, any){
  const n = c.length, d = s.isLong ? 1 : -1, x = c[n - 1].close, ago = n - 1 - s.i, lim = s.entry + d * max * Math.abs(s.entry - s.stop), gap = Math.abs(x - s.stop) / x * 100, gap0 = Math.max(Math.abs(s.entry - s.stop) / s.entry * 100, 0.01);
  let alive = d > 0 ? c[s.i].low > s.stop : c[s.i].high < s.stop;
  for(let i = s.i + 1; alive && i < n; i++) if(d > 0 ? c[i].low <= s.stop || c[i].high >= s.t1 : c[i].high >= s.stop || c[i].low <= s.t1) alive = false;
  const why = !s.aligned && any !== 2 ? 'weak' : !alive ? 'hit' : !(any || lateReg(s.code, rg)) ? 'reg' : ago > bars ? 'old' : (x - lim) * d > 0 ? 'far' : !((x - s.stop) * d > 0 && gap >= 0.3) ? 'near' : '';
  return { ok: !why, why, alive, ago, lim, gap, gap0, x, size: Math.min(1 / Math.max(gap, 0.01), 1.5 / gap0) };
}
function ewPlan(c, R, p){
  const last = c.length - 1, T0 = c[last].time, strict = +p.strict !== 0, num = (x, d) => x == null || x === '' || !isFinite(+x) ? d : +x, max = Math.max(0, num(p.lateMax, .5)), bars = Math.max(1, Math.round(num(p.lateBars, 18))), at = e => c[e.i].time;
  /* gNo = 롱의 위험 배수를 정하는 등급 (상승장의 ①은 A급이어도 배수가 따로라 3) */
  const gNo = (k, i) => bullOf(k, R.regAt[i], R.grAt[i]) ? 3 : R.grAt[i];
  const plan = (k, o, g, keep, bull) => { const w = Math.max(Math.abs(o.entry - o.stop) / o.entry * 100, .01), rk = num(p.riskPct, .5) * (k > 2 ? num(p.multS, 1) : g === 1 ? (bull ? num(p.multU, 1) : num(p.multA, 2)) : g === 2 ? num(p.multB, .5) : 1); return { code: k, g, bull: !!bull, entry: o.entry, stop: o.stop, t1: o.t1, t3: o.t3, w, rk, size: rk / w * 100, keep } };
  const pend = ORD.filter(k => R.O[k].on && (!strict || R.pass[k])).map(k => { const o = R.O[k], g = k <= 2 && R.pass[k] ? R.gr : 0, E = R.evs.filter(e => e.k === k && e.kind === 'in' && e.stay && e.i >= o.bar), i1 = E.length ? E[E.length - 1].i : -1, t = c[o.bar].time;
    return { ...plan(k, o, g, g === 1 && +p.exitA === 0, bullOf(k, R.regime, g)), t, into: i1 === last, nw: i1 === last || t >= T0 - 86400 || (i1 >= 0 && c[i1].time > T0 - 86400), gc: k <= 2 && last > 0 && gNo(k, last) !== gNo(k, last - 1) } });
  const late = [...ORD, 5, 6].map(k => { const s = R.sigs.filter(q => q.code === k).pop(); if(!s || s.btc) return null; const z = ewLate(c, s, R.regime, max, bars, strict ? 0 : 2), why = R.fl[k] !== s.i ? 'hit' : z.why, q = plan(k, s, s.isLong ? s.gr : 0, s.keep, s.bull);
    return { ...q, i: s.i, t: c[s.i].time, age: z.ago, lim: z.lim, x: z.x, gap: z.gap, now: q.rk * 100 * z.size, ok: !why, why, aligned: s.aligned } }).filter(Boolean);
  /* 어제 오전 9시에 봉이 열리며 벗어난 것은 어제 정리에 이미 나왔으니 빼요 */
  const out = ORD.filter(k => !pend.some(q => q.code === k) && R.fl[k] !== last).map(k => { const E = R.evs.filter(e => e.k === k && (e.kind === 'gone' ? at(e) >= T0 - 86400 : (e.kind === 'out' || e.kind === 'miss') && at(e) > T0 - 86400)); return E.length ? { code: k, now: E.some(e => e.kind === 'out' && e.i === last) } : null }).filter(Boolean);
  return { pend, late, out, plan };
}
/* 바뀌는 가격 · 오늘 할 일 · 월요일 주간 상태 글 (이것도 사이트 js/ind4.js와 글자 그대로 같아요) */
const dayOf = t => Math.floor(t / 86400);
const fmtP = x => x == null ? '자료 없음' : (x >= 0 ? '+' : '') + x.toFixed(1) + '%';
const sideOf = (r, o) => { const lag = !!o.A && o.A.lag, only = !!o.A && !!o.aOnly, want = '쉼, 알트가 뒤처져야 롱';
  return `${['', '회복장', '상승장', '조정장', '하락장'][r]}(${r === 1 ? (lag || !only ? '롱 ①②' : want) : r === 2 ? (lag ? '롱 ①②' : o.A && o.s6 ? `${o.self ? '알트 숏 ⑥' : '숏 ⑥'}${only ? '' : ', 롱 ②'}` : only ? want : '롱 ②') : r === 3 ? '숏 ④⑦' : '쉼'})` };
const flipOf = (rows, t, rg, o) => { const d = dayOf(t), C = (rows || []).filter(b => dayOf(b.time) < d).map(b => b.close), n = C.length; if(n < o.fLong) return null;
  const avg = k => { let s = 0; for(let i = n - k; i < n; i++) s += C[i]; return s / k }, s = avg(o.fLen - 1), l = avg(o.fLong - 1), hi = Math.max(s, l), lo = Math.min(s, l), mid = sideOf(s < l ? 1 : 3, o);
  return { px: rows[rows.length - 1].close, up: rg === 2 ? null : rg === 4 ? [lo, mid] : [hi, sideOf(2, o)], dn: rg === 2 ? [hi, mid] : rg !== 4 ? [lo, sideOf(4, o)] : o.s3 ? [Math.min(lo, ...C.slice(n - (o.s3Low - 1))), '다음 날 숏 ③'] : null } };
const flipTxt = f => { if(!f) return ''; const p = x => x >= 1000 ? Math.round(x).toLocaleString('en-US') : String(+x.toFixed(2)), one = (q, w) => `${p(q[0])}${f.px > 0 ? ` (${q[0] >= f.px ? '+' : '−'}${Math.abs((q[0] / f.px - 1) * 100).toFixed(1)}%)` : ''} ${w}로 마감하면 ${q[1]}`; return 'BTC 일봉이 ' + [f.up && one(f.up, '위'), f.dn && one(f.dn, '아래')].filter(Boolean).join('\n') };
const ewToday = (rg, A, low, aOnly, s6) => rg === 4 ? `하락장: ${low ? 'BTC 신저가, 오늘 숏 ③ 유효' : '쉬는 날'}` : rg === 3 ? '조정장: 숏 ④⑦' : rg === 2 && s6 && A && !A.lag ? `상승장: 숏 ⑥${aOnly ? '' : ', 롱 ② B급'}` :
  `${rg === 1 ? '회복장' : '상승장'}: ${A && !A.lag && aOnly ? '쉬는 날 (알트가 뒤처지지 않아 롱 A급이 아님)' : `롱 ${rg === 1 || (A && A.lag) ? '①②' : '②'}${A ? (A.lag ? ' A급' : ' B급') : ''}`}`;
const ewWeek = (today, f, A, days, lag) => [`주간 상태 · ${today}`, f ? flipTxt(f) : '바뀌는 가격: 자료 부족', ...(A ? [`메이저 알트가 BTC보다 ${fmtP(A.rel * 100)} (${days}일)${A.lag ? ' · 뒤처짐' : `. -${lag}%보다 더 뒤처져야 롱 A급`}`] : []), '신호가 없는 주도 정상이에요. 2019년 11월부터 2026년 12월까지 상위 80종목 전체에서 신호가 나온 날은 나흘에 하루꼴이었어요'].join('\n');
return { ewCore, ewLate, ewPlan, flipOf, flipTxt, ewToday, ewWeek };
})();
/* 장세 · 알트 상태 (하루 한 번, 일봉 마감 뒤): 비트코인 현물 일봉이 50·200일 평균 위인지(f · l), 알트 12종 30일 수익률 평균 ÷ 비트코인 − 1(a), 비트코인 종가가 최근 30일 최저 종가보다 얼마나 위인지(b, 0이면 신저가), 바뀌는 가격(fp: 오늘 일봉이 얼마 위 · 아래로 마감하면 내일 무엇이 켜지는지). 사이트와 같은 전일 확정 값 */
const EW_CV = 2;   /* 저장해 둔 값의 모양이나 글이 바뀌면 올려요 (옛것을 쓰지 않고 새로 받아요) */
const EW_ALTS = ['ETH', 'BNB', 'XRP', 'ADA', 'DOGE', 'SOL', 'LTC', 'LINK', 'TRX', 'BCH', 'AVAX', 'DOT'];
async function ewCtx(env, B){
  const d0 = Math.floor(Date.now() / 864e5), m = MEM.get('ew:ctx'); if(m && m.v.d === d0) return m.v;
  const k = JSON.parse(await env.WUHO.get('ew:ctx') || 'null'); if(k && k.d === d0 && k.v === EW_CV){ MEM.set('ew:ctx', { at: Date.now(), v: k }); return k }
  if(B.busy || B.n < 13) return null;
  const day = t => Math.floor(t / 86400), rows = await Promise.all(['BTC', ...EW_ALTS].map(b => kOf(b + 'USDT', '1d', 400, B, true).catch(() => []))), btc = rows[0]; B.busy = true;
  if(btc.length < 250 || btc[btc.length - 1].t < (d0 - 1) * 86400) return null;
  const P = EWP, f = {}, l = {}, a = {}, low = {}, ma = (n, o) => { let s = 0; btc.forEach((r, i) => { s += r.c; if(i >= n) s -= btc[i - n].c; if(i >= n - 1) o[day(r.t)] = r.c > s / n ? 1 : 0 }) };
  ma(P.fLen, f); ma(P.fLong, l); btc.forEach((r, i) => { if(i < P.s3Low - 1) return; let q = Infinity; for(let j = i - P.s3Low + 1; j <= i; j++) q = Math.min(q, btc[j].c); low[day(r.t)] = +(r.c / q - 1).toFixed(8) });
  const ret = R => { const o = {}; for(let i = P.altDays; i < R.length; i++){ const x = R[i - P.altDays].c; if(x > 0) o[day(R[i].t)] = R[i].c / x } return o }, rb = ret(btc), ra = rows.slice(1).map(ret);
  Object.keys(rb).forEach(d => { let s = 0, n = 0; ra.forEach(q => { const x = q[d]; if(x != null){ s += x; n++ } }); if(n >= 3 && rb[d] > 0) a[d] = +(s / n / rb[d] - 1).toFixed(6) });
  const keep = o => Object.fromEntries(Object.entries(o).filter(([x]) => +x >= d0 - 220)), x = { v: EW_CV, d: d0, f: keep(f), l: keep(l), a: keep(a), b: keep(low) };
  { const y = d0 - 1, rg = f[y] ? (l[y] ? 2 : 1) : (l[y] ? 3 : 4); x.fp = EW.flipOf(btc.map(b => ({ time: b.t, close: b.c })), d0 * 86400, rg, { fLen: P.fLen, fLong: P.fLong, s3Low: P.s3Low, s3: true, aOnly: true, A: a[y] == null ? null : { lag: a[y] < -P.altLag / 100 }, s6: true }) }
  await env.WUHO.put('ew:ctx', JSON.stringify(x)); MEM.set('ew:ctx', { at: Date.now(), v: x }); return x;
}
const ewFns = x => { const D = t => Math.floor(t / 86400) - 1;
  return { fu: t => x.f[D(t)] === 1, lu: t => x.l[D(t)] === 1, au: t => { const r = x.a[D(t)]; return r == null ? null : { rel: r, lag: r < -EWP.altLag / 100 } }, bl: t => { const r = x.b[D(t)]; return r == null ? null : r } } };
const EW_NM = { 1: ['① 얕은 2파 뒤 1파 고점 돌파', '① 돌파 롱'], 2: ['② 큰 하락 뒤 첫 임펄스 눌림', '② 눌림 롱'], 3: ['③ 하락 1파 저점 이탈', '③ 이탈 숏'], 4: ['④ 큰 하락 뒤 61.8% 반등', '④ 반등 숏'], 6: ['⑥ 상승장 낮은 고점', '⑥ 낮은 고점 숏'], 7: ['⑦ 하락 뒤 ABC 반등 끝', '⑦ ABC 끝 숏'] };
/* 주문과 자리 한 줄 (사이트 엘리엇 스캐너의 정리 알림과 같은 말). 포지션 크기는 지표 기본값(기본 위험 0.5%, 롱 A급 2배, 상승장의 ①은 1배)으로. ⑥은 걸어 두는 주문이 아니라 봉이 끝날 때 나오는 신호예요 */
const EW_NO = { 1: '① 돌파 롱', 2: '② 눌림 롱', 3: '③ 이탈 숏', 4: '④ 반등 숏', 6: '⑥ 낮은 고점 숏', 7: '⑦ ABC 끝 숏' }, EW_HOW = { 1: '넘으면 진입', 2: '지정가', 3: '깨면 진입', 4: '지정가', 7: '지정가' };
const ewNm = (s, q) => `${coinNm(s)} ${EW_NO[q.code]}${q.g === 1 ? ' A급' : ''}`, ewLim = (d, lim) => `${fmt(lim)} ${d > 0 ? '이하면' : '이상이면'}`, f2 = x => String(+x.toFixed(2));
const ewLegs = (q, w = q.w, size = q.size) => `손절 ${fmt(q.stop)} (${w.toFixed(1)}%) · 익절1 ${fmt(q.t1)} · 익절3 ${fmt(q.t3)}${q.keep ? '까지 보유' : ''} · 위험 ${f2(size * w / 100)}%면 포지션은 계좌의 ${size.toFixed(1)}%${q.code === 3 && w > 25 ? ' ※ 손절폭이 넓은 자리(과거 평균 +0.4R)' : ''}`;
/* 오전 9시 정리: 하루가 바뀌면 코인 30개를 1분에 하나씩 보며 걸어 둘 주문 · 지금 들어가도 되는 자리 · 빼야 할 주문을 KV(ew:day)에 모으고, 다 모이면 한 통으로 보내요 (보통 오전 9시 반).
   c[코인] = 모은 줄 { o: [[0 새로 · 1 크기 변경 · 2 유지, 글, 위험 %, 포지션 %]], l: [글], x: ['SOL ④'] } 또는 못 받은 횟수(세 번이면 빼고 보내요). 사이트가 먼저 보냈으면(ew9:코드) 그 코드에는 안 보내요.
   월요일 오전 9시에는 신호가 없어도 주간 상태(지금 장세와 바뀌는 가격)를 한 통 더 보내요 (ew:wk = 보낸 날, ew7:코드 = 그 코드에 보낸 날) */
const EW9 = { late: 5400, max: 14400 };
const ewRow = (s, c, R) => { const Z = EW.ewPlan(c, R, EWP); return { x: Z.out.map(q => `${coinNm(s)} ${EW_NO[q.code][0]}`),
  o: Z.pend.map(q => { const k = q.nw ? 0 : q.gc ? 1 : 2; return [k, `${['[새로]', '[크기 변경]', '[유지]'][k]} ${ewNm(s, q)} · ${fmt(q.entry)} ${EW_HOW[q.code]} · ${ewLegs(q)}`, q.rk, q.size] }),
  l: Z.late.filter(q => q.ok && EW_NO[q.code]).map(q => `${ewNm(s, q)} · ${q.age ? q.age + '봉 전' : '이번 봉'} ${fmt(q.entry)} ${q.code === 6 ? '신호' : '체결'} · ${ewLim(q.code <= 2 ? 1 : -1, q.lim)} 지금 들어가도 됨 · 지금 가격 ${fmt(q.x)} 기준 ${ewLegs(q, q.gap, q.now)}`) } };
const ewText = (head, L, D) => { const rows = L.map(s => D.c[s]).filter(q => q && q.o), O = rows.flatMap(q => q.o).sort((a, b) => a[0] - b[0]), l = rows.flatMap(q => q.l), X = rows.flatMap(q => q.x), bad = L.length - rows.length, sum = k => O.reduce((a, q) => a + q[k], 0);
  if(!(O.length + l.length + X.length)) return null;
  const T = [head, O.length ? `■ 걸어 둘 주문 ${O.length}개. 모두 체결되면 위험 합계 ${f2(sum(2))}%, 포지션 합계는 계좌의 ${sum(3).toFixed(0)}%` : '■ 걸어 둘 주문 없음', ...O.map(q => q[1]), ...(l.length ? ['■ 지금 들어가도 되는 자리 (이미 체결됨. 잡지 못했을 때만)', ...l] : []), ...(X.length ? ['■ 빼야 할 주문: ' + X.join(', ')] : []),
    `거래대금 상위 ${L.length}코인을 봤어요${bad ? ` (${bad}개는 못 받음)` : ''}. 이 코인들에 걸어 둔 다른 대기 주문은 빼세요`], end = T.pop();
  let n = 0, cut = 0; const out = T.filter(x => { if(n + x.length > 3600){ cut++; return false } n += x.length + 1; return true }); return [...out, ...(cut ? [`외 ${cut}줄은 길어서 뺐어요. 사이트의 엘리엇 스캐너에서 볼 수 있어요`] : []), end].join('\n') };
const ewOnce = async (env, want, d0, text, id = 'ew9') => { await Promise.all(want.map(async cr => { const k = `${id}:${cr[0]}`; if(+(await env.WUHO.get(k) || 0) === d0) return; await env.WUHO.put(k, String(d0)); await tellSig(env, cr, text, chartBtn(env, { sym: 'BTCUSDT', m: 'futures' }), [], true) })) };
async function ewAlerts(env, want, B){
  const x = await ewCtx(env, B); if(!x || B.busy) return; const F = ewFns(x), now = Date.now() / 1000, d0 = Math.floor(now / 86400), rgAt = t => F.fu(t) ? (F.lu(t) ? 2 : 1) : (F.lu(t) ? 3 : 4), rg = rgAt(now), A = F.au(now);
  /* 그날 나올 수 있는 타점이 없으면 코인 봉을 받지 않아요 */
  const lowAt = t => { const g = F.bl(t); return g != null && g <= 0.0001 }, can = t => { const r = rgAt(t), a = F.au(t); return r === 3 || (r === 4 ? lowAt(t) : !!a && (a.lag || r === 2)) }, on = can(now);   /* 상승장은 알트가 뒤처지면 롱, 아니면 ⑥ 숏. 회복장은 뒤처진 날만 */
  const today = EW.ewToday(rg, A, lowAt(now), true, true), head = `📋 엘리엇 오전 9시 정리 · ${today}`;
  if((d0 + 3) % 7 === 0 && now % 86400 < EW9.max && +(await env.WUHO.get('ew:wk') || 0) !== d0){ await env.WUHO.put('ew:wk', String(d0)); await ewOnce(env, want, d0, '📋 엘리엇 ' + EW.ewWeek(today, x.fp, A, EWP.altDays, EWP.altLag), 'ew7') }
  let D = null; if(now % 86400 < EW9.max && (on || can(now - 86400))){ D = JSON.parse(await env.WUHO.get('ew:day') || 'null'); if(!D || D.d !== d0) D = { d: d0, c: {} }; if(D.done) D = null }
  const fin = () => env.WUHO.put('ew:day', JSON.stringify({ d: d0, done: 1 }));
  if(!on){ if(D){ await fin(); await ewOnce(env, want, d0, `${head}\n■ 걸어 둘 주문 없음 (걸어 둔 엘리엇 대기 주문은 모두 빼세요)`) } return }   /* 어제까지 나오던 타점이 오늘부터 안 나오는 날 */
  if(B.n < 2) return;
  /* 한 코인은 31분에 한 번. 30이 아니라 31로 나눠야, 다른 알림이 먼저 쓰는 1분(15분마다 1 · 2분)에 늘 같은 코인이 빠지지 않아요 */
  const L = (await topSyms(env, B)).slice(0, 30); if(!L.length || B.n < 2) return; const tries = s => { const q = D.c[s]; return q === undefined ? 0 : typeof q === 'number' ? q : 9 }, todo = D ? L.filter(s => tries(s) < 3).sort((a, b) => tries(a) - tries(b)) : [], sym = todo[0] || L[Math.floor(now / 60) % 31]; if(!sym) return; B.busy = true;
  let c = null, R = null; try{ c = (await kOf(sym, '4h', 1000, B)).map(b => ({ time: b.t, open: b.o, high: b.h, low: b.l, close: b.c, volume: b.v })) }catch(e){} const n = c ? c.length : 0;
  if(n >= 400){ const v = Math.abs(c[n - 1].close), pr = v >= 1000 ? 1 : v >= 100 ? 2 : v >= 1 ? 3 : v >= 0.01 ? 5 : 7; R = EW.ewCore(c, EWP, F.fu, F.lu, Math.pow(10, -pr), F.au, F.bl, sym === 'BTCUSDT') }
  if(D){ if(todo.length) D.c[sym] = n && n < 400 ? { o: [], l: [], x: [] } : R && c[n - 1].time === Math.floor(now / 14400) * 14400 ? ewRow(sym, c, R) : tries(sym) + 1;   /* 새 봉이 아직이면 다음에 다시 */
    if(now % 86400 > EW9.late || !L.some(s => tries(s) < 3)){ await fin(); const t = ewText(head, L, D); if(t) await ewOnce(env, want, d0, t) } else await env.WUHO.put('ew:day', JSON.stringify(D)) }
  if(!R) return;
  const hit = R.sigs.filter(s => s.i >= n - 2 && s.aligned && EW_NM[s.code] && (!s.isLong || s.grade === 1)), item = s => { const t = c[s.i].time, d = s.isLong ? 1 : -1, six = s.code === 6, lim = ewLim(d, s.entry + d * EWP.lateMax * Math.abs(s.entry - s.stop)), rel = s.alt == null ? '' : `${s.alt < 0 ? '' : '+'}${(s.alt * 100).toFixed(1)}%`; return { key: `ew:${sym}:${t}:${s.code}`, sym, have: { c4: c.slice(-90).map(b => ({ t: b.time, h: b.high, l: b.low, c: b.close })) },
    sg: ['ews', '4h', { s: sym, d, e: s.entry, sl: s.stop, tp: s.keep ? s.t3 : s.t1, t, f: EW_NM[s.code][1] + (s.isLong ? ' A급' : ''), x: [s.t1, s.t2, s.t3, s.keep ? 1 : 0] }, t + 14400],
    line: `${EW_NM[s.code][0]} ${s.isLong ? '롱' : '숏'}${s.i === n - 1 ? ' (진행 중인 봉에서 체결)' : ''}\n${six ? '신호 봉 마감가' : '진입'} ${fmt(s.entry)} · 손절 ${fmt(s.stop)} · 익절1 ${fmt(s.t1)} · 익절2 ${fmt(s.t2)} · 익절3 ${fmt(s.t3)}\n`
      + (six ? `${EWP.lateBars / 6}일 안에 ${lim} 시장가로 들어가도 돼요\n` : (s.isLong ? c[s.i].low <= s.stop : c[s.i].high >= s.stop) ? '체결된 봉에서 손절가까지 닿았어요\n' : `주문을 못 걸었으면 ${lim} 지금 들어가도 돼요\n`) + (s.isLong
      ? `기준: 손절을 옮기지 않고 익절3까지 보유, 최대 33일\nA급 구간: 알트가 BTC보다 ${rel} · ${s.regime === 1 ? '회복장' : '상승장'}${s.bull ? `\n상승장의 ①은 회복장보다 작은 자리라 위험은 계좌의 ${f2(EWP.riskPct * EWP.multU)}%가 기준이에요 (다른 A급 롱은 ${f2(EWP.riskPct * EWP.multA)}%)` : ''}`
      : `기준: 1/3씩 익절하고 익절1 뒤에는 손절을 진입가로, 최대 33일\n${six ? `상승장: 알트가 BTC보다 뒤처지지 않은 날(${rel}), 힘이 없는 알트를 파는 자리` : s.regime === 3 ? '조정장: BTC가 50일 평균 아래 · 200일 평균 위' : '하락장: BTC가 어제 30일 신저가로 마감'}`) } };
  const lg = hit.filter(s => s.isLong), sh = hit.filter(s => !s.isLong);
  if(lg.length) await alertOnce(env, want, 'ew:seen', lg.map(item), ['🟢', '엘리엇 타점 A급 롱'], '4시간봉', B);
  if(sh.length) await alertOnce(env, want, 'ew:seen', sh.map(item), ['🔻', '엘리엇 타점 숏'], '4시간봉', B);
}

/* ---------- 17) 상대강도 14종목 (월요일 오전 9시) ----------
   아래 RS는 사이트 js/ind14.js에서 글자 그대로 옮겨 왔어요 (시험이 두 곳이 같은지 봐요). 한 주에 한 번, 월요일 오전 9시(UTC 0시)부터 1분에 20코인씩 일봉을 받아 이번 주와 지난주에 쓸 값만 KV(rs:w)에 적고,
   다 모이면(보통 2분) 사람마다 자기 설정(rsn 한쪽 종목 수 · rsp 한쪽 합계 % · rsk 손절 ATR 배수 · rsc 직접 적은 종목)으로 목록을 만들어 한 통 보내요. 두 주 이어서 쉬면 코인은 받지 않고 조용히 넘어가요.
   순위라서 코인이 빠지거나 현물 값이 섞이면 목록이 달라져요. 그래서 선물 일봉만 쓰고, 못 받은 코인은 45분까지 기다렸다가 이름을 적고 빼요 */
const RS = (() => {
const DAY = 86400, WK = 7 * DAY, MON = 4 * DAY;   /* MON: 1970년 1월 5일이 월요일 */
/* 원본의 종목 40개: 바이낸스 선물 30일 거래대금 순서 (2026년 12월 23일 기준, 금과 주식 연동 상품 제외). 원본은 석 달에 한 번 새 순위로 바꾸라고 해요 */
const COINS = ['BTC', 'ETH', 'ZEC', 'SOL', 'HYPE', 'XRP', 'EVAA', 'NEAR', 'BNB', 'DOGE', 'BTW', '1000PEPE', 'EDEN', 'STRK', 'INIT', 'ENA', 'FIGHT', 'RIVER', 'SUI', 'ADA', 'POWER', 'TRUMP', 'LINK', 'UNI', 'WLD', 'MMT', 'BLESS', 'SKYAI', 'ZETA', 'TAO', 'AAVE', 'LTC', 'PIEVERSE', 'AVAX', 'WLFI', 'BULLA', 'AT', 'XMR', 'FIL', 'PUMP'];
/* 바꿀 수 있는 값: n 한쪽 종목 수, side 한쪽 합계(계좌의 %), atr 손절(ATR 배수), coins 직접 적은 종목(비우면 위의 40개) */
const DEF = { coins: '', n: 7, side: 25, atr: 3 };
/* 고정 값: 90일 최고 종가를 보고, 60일은 있어야 순위를 매겨요. 거래가 일주일 넘게 끊겼거나 밤사이 가격이 3배 넘게 달라진 곳(코인 교환 · 재상장)이 있으면 그 뒤만 세요. ATR이 시가의 0.3%도 안 되면 거래가 멈춘 코인으로 보고 빼요 */
const LIM = { max: 40, look: 90, min: 60, gap: 7 * DAY, jump: 3, atr: 14, dead: .003 };
const weekT = t => Math.floor((t - MON) / WK) * WK + MON;   /* 그 시각이 든 주의 월요일 0시(UTC, 초) */
/* 적어 둔 종목 읽기: 쉼표 · 띄어쓰기 · 줄바꿈으로 나누고 USDT는 떼요. 비트코인은 장세를 보는 데 꼭 필요해서 빠져 있으면 맨 앞에 넣어요. 40개까지 */
const parse = s => { const L = [...new Set(String(s || '').toUpperCase().split(/[\s,]+/).map(x => x.replace(/(USDT)?(\.P)?$/, '')).filter(x => /^[A-Z0-9]{1,15}$/.test(x)))]; return (L.length && !L.includes('BTC') ? ['BTC', ...L] : L).slice(0, LIM.max) };

/* 한 코인의 그 주 값. c = 일봉(오래된 것부터, 마지막은 진행 중), T = 월요일 0시. 그날 일봉이 없으면(거래 멈춤, 아직 안 옴) null
   s 강도(셀 날이 모자라면 null), a 일요일까지의 ATR, o 월요일 시가 = 진입가, h · l 월요일부터의 고가와 저가, c 지금 가격 (지난주를 볼 때는 그 주의 마지막 종가) */
const weekOf = (c, T) => { let m = c.length - 1; while(m > 0 && c[m].time > T) m--; if(m < 1 || c[m].time !== T) return null;
  let top = 0, n = 0; for(let i = m; i > 0 && n < LIM.look; i--){ const b = c[i - 1], x = c[i]; if(x.time - b.time > LIM.gap || x.open > b.close * LIM.jump || x.open < b.close / LIM.jump) break; top = Math.max(top, b.close); n++ }
  let a = null; if(m >= LIM.atr){ a = 0; for(let i = m - LIM.atr; i < m; i++){ const b = c[i], p = i ? c[i - 1].close : b.low; a += i ? Math.max(b.high - b.low, Math.abs(b.high - p), Math.abs(b.low - p)) : b.high - b.low } a /= LIM.atr }
  let h = -Infinity, l = Infinity, e = m; for(let i = m; i < c.length && c[i].time < T + WK; i++){ h = Math.max(h, c[i].high); l = Math.min(l, c[i].low); e = i }
  return { s: n >= LIM.min ? c[m - 1].close / top : null, a, o: c[m].open, h, l, c: c[e].close } };
/* 비트코인: up = 일요일 종가가 50일선과 200일선 위였는지, need = 오늘 일봉이 이 가격 위로 끝나면 두 선 위 (자료가 모자라면 null) */
const btcOf = (c, T) => { const avg = (k, end) => { if(end + 1 < k) return null; let s = 0; for(let i = end - k + 1; i <= end; i++) s += c[i].close; return s / k }, m = c.findIndex(b => b.time === T) - 1, y = c.length - 2, over = k => { const v = m < 0 ? null : avg(k, m); return v != null && c[m].close > v };
  const a = avg(49, y), b = avg(199, y); return { up: over(50) && over(200), need: a == null || b == null ? null : Math.max(a, b) } };
/* 그 주의 목록. names = 종목(거래대금 큰 순서), W = 이름 → weekOf 값. 강도가 같으면(함께 90일 신고가) 앞에 적힌 코인을 더 강한 것으로 봐요. rank = 강한 순서, on = 거래하는 주인지 (순위를 매긴 코인이 한쪽 종목 수의 세 배는 있어야 해요) */
const listOf = (names, W, up, n) => { const v = (b, i) => W.get(b).s - i * 1e-9, rank = names.map((b, i) => [b, i]).filter(([b]) => { const w = W.get(b); return w && w.s != null && w.a > w.o * LIM.dead }).sort((x, y) => v(...y) - v(...x)).map(x => x[0]), on = !!up && rank.length >= 3 * n;
  return { up: !!up, on, rank, L: on ? rank.slice(0, n) : [], S: on ? rank.slice(-n).reverse() : [] } };
/* 자리 하나 (d 1 롱 · -1 숏, k = ATR 배수): sl 손절가(0 이하면 no = 손절 없이 들고 감), hit 손절에 닿았는지, r 월요일 시가에 들어갔다고 볼 때의 손익 % (닿았으면 손절가 기준) */
const posOf = (w, d, k) => { const sl = w.o - d * k * w.a, hit = d > 0 ? w.l <= sl : w.h >= sl; return { d, e: w.o, sl, no: !(sl > 0), hit, px: w.c, r: d * ((hit ? sl : w.c) / w.o - 1) * 100 } };

/* 목록에서 꺼내기. V = { T 그 주 월요일, C { names, n, side, atr }, now 이번 주 · old 지난주 { W, need, listOf 값 }, miss 못 받은 코인 } */
const nm = b => b.replace(/^1000/, ''), sd = d => d > 0 ? '롱' : '숏', md = t => { const d = new Date((t + 32400) * 1000); return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일` };
const pos = (V, b) => { const d = V.now.L.includes(b) ? 1 : V.now.S.includes(b) ? -1 : 0; return d ? { b, nw: !(d > 0 ? V.old.L : V.old.S).includes(b), ...posOf(V.now.W.get(b), d, V.C.atr) } : null };
const all = V => [...V.now.L, ...V.now.S].map(b => pos(V, b));
/* 지난주에는 있었는데 이번 주 같은 방향 목록에는 없는 코인 [이름, 방향] */
const gone = V => [...V.old.L.filter(b => !V.now.L.includes(b)).map(b => [b, 1]), ...V.old.S.filter(b => !V.now.S.includes(b)).map(b => [b, -1])], goneT = V => gone(V).map(([b, d]) => `${nm(b)} ${sd(d)}`).join(', ');
const each = V => `${+(V.C.side / V.C.n).toFixed(1)}%`;
/* 쉬는 까닭 */
const restT = V => V.now.up ? `순위를 매길 종목이 모자라요 (${V.now.rank.length}개)` : V.now.need == null ? '비트코인 일봉이 모자라서 시작 조건을 볼 수 없어요' : `비트코인 일봉이 ${Math.round(V.now.need).toLocaleString('en-US')} 위로 끝나야 시작해요 (50일선과 200일선 위)`;
/* 월요일 알림 글을 줄마다 (px = 가격을 쓰는 법). 쉬는 주인데 지난주에도 쉬었으면 null */
const textOf = (V, px) => { if(!V.now.on) return V.old.on ? ['상대강도 · 이번 주는 쉬어요', '지난주 목록은 모두 정리하세요', restT(V)] : null;
  const P = all(V), g = goneT(V), line = p => `${p.nw ? '[새로]' : '[유지]'} ${nm(p.b)} ${px(p.e)} · 손절 ${p.no ? '없음' : px(p.sl)}`;
  return [`상대강도 목록 · ${md(V.T)}(월) 오전 9시`, `코인마다 계좌의 ${each(V)}, 다음 월요일 오전 9시에 교체`, '■ 롱 (강한 코인)', ...P.filter(p => p.d > 0).map(line), '■ 숏 (약한 코인)', ...P.filter(p => p.d < 0).map(line), ...(g ? [`■ 정리할 지난주 종목: ${g}`] : []), '[유지]는 들고 가되 손절만 새 가격으로 옮기세요. 지난주에 손절된 코인이면 다시 들어가요',
    ...(V.miss.length ? [`못 받아서 빼고 줄 세운 코인: ${V.miss.map(nm).join(', ')}`] : [])] };
return { DEF, LIM, COINS, WK, weekT, parse, weekOf, btcOf, listOf, textOf } })();
const RSW = { late: 12 * 3600, wait: 45 * 60, bar: 900, per: 20, max: 80 };   /* 초 · 1분에 볼 코인 수 · 여러 사람의 종목을 합친 수 */
const rsOpt = b => { const n = (v, d, lo, hi) => v == null || v === '' || !isFinite(+v) ? d : Math.max(lo, Math.min(hi, +v));
  return { rsn: Math.round(n(b.rsn, RS.DEF.n, 3, 10)), rsp: n(b.rsp, RS.DEF.side, 1, 1000), rsk: n(b.rsk, RS.DEF.atr, 1, 20), rsc: RS.parse(String(b.rsc || '').slice(0, 800)).join(',') } };
const rsC = o => { const q = rsOpt(o || {}); return { names: q.rsc ? q.rsc.split(',') : RS.COINS, n: q.rsn, side: q.rsp, atr: q.rsk } };
/* 선물 일봉 (선물에 없는 이름이면 0) */
const rsBars = async (b, B) => { if(B.n <= 0 || Date.now() - BN_BLOCK.at < 6e5) throw new Error('budget'); B.n--;
  try{ return (await getJ(`https://fapi.binance.com/fapi/v1/klines?symbol=${b}USDT&interval=1d&limit=110`)).map(k => ({ time: Math.floor(k[0] / 1000), open: +k[1], high: +k[2], low: +k[3], close: +k[4] })) }catch(e){ if(/ 400$/.test(e.message)) return 0; BN_BLOCK.at = Date.now(); throw e } };
/* 모아 둔 값 D로 이 사람의 글을 만들어요. 보낼 것이 없으면 null */
const rsText = (D, C) => { const at = (i, need) => { const W = new Map(C.names.map(b => { const q = D.c[b] && D.c[b][i]; return [b, q ? { s: q[0], a: q[1], o: q[2] } : null] })); return { W, need, ...RS.listOf(C.names, W, D.b[i] === 1, C.n) } },
    V = { T: D.t, C, now: at(0, D.b[2]), old: at(1), miss: C.names.filter(b => (D.c[b] ?? -1) === -1) };
  if(V.miss.length && V.now.up && !V.now.on) return `상대강도 · 이번 주 목록을 만들지 못했어요\n바이낸스 선물 시세를 ${V.miss.length}개 코인에서 받지 못했어요. 사이트의 상대강도 탭에서 확인해 주세요`;
  if(V.miss.length && !V.now.up && D.b[1] === 1) V.old.on = true;   /* 지난주 목록을 다 알 수 없어도, 쉬는 주가 시작된 것은 알려야 해요 */
  const L = RS.textOf(V, fmt); return L && L.join('\n') };
/* 코인을 여럿 받았으면 true (그 1분에는 다른 스캐너가 쉬어요) */
async function rsAlerts(env, want, B){
  const now = Date.now() / 1000, T = RS.weekT(now), ago = now - T; if(ago > RSW.late || B.busy) return false;
  let D = JSON.parse(await env.WUHO.get('rs:w') || 'null'); if(!D || D.t !== T) D = { t: T, b: null, c: {}, to: [] };   /* b [이번 주 상승장, 지난주 상승장, 시작 가격], c 코인마다 [이번 주, 지난주]의 [강도, ATR, 월요일 시가] · 0 선물에 없음 · -1 못 받음, to 이미 보낸 사람 */
  const U = want.filter(([code]) => !D.to.includes(code)), save = () => env.WUHO.put('rs:w', JSON.stringify(D)); if(!U.length) return false;
  if(!D.b){ let c = []; try{ c = (await kOf('BTCUSDT', '1d', 230, B)).map(b => ({ time: b.t, open: b.o, high: b.h, low: b.l, close: b.c })) }catch(e){} if(!c.length || c[c.length - 1].time < T) return false;   /* 새 일봉이 아직이면 다음 1분에 */
    const x = RS.btcOf(c, T); D.b = [x.up ? 1 : 0, RS.btcOf(c, T - RS.WK).up ? 1 : 0, x.need] }
  const names = D.b[0] || D.b[1] ? [...new Set(U.flatMap(([, r]) => rsC(r.opt).names))].slice(0, RSW.max) : [], todo = names.filter(b => D.c[b] === undefined), k = todo.length ? Math.floor(ago / 60) * RSW.per % todo.length : 0, part = [...todo.slice(k), ...todo.slice(0, k)].slice(0, Math.min(RSW.per, B.n));
  if(todo.length){ const had = Object.keys(D.c).length; await Promise.all(part.map(async b => { let c; try{ c = await rsBars(b, B) }catch(e){ if(ago >= RSW.wait) D.c[b] = -1; return }
      if(!c || !c.length){ D.c[b] = 0; return } if(c[c.length - 1].time === T - 86400 && ago < RSW.bar) return;   /* 이 코인의 새 일봉이 아직 */
      const at = t => { const w = RS.weekOf(c, t); return w && [w.s, w.a, w.o] }; D.c[b] = [at(T), at(T - RS.WK)] }));
    if(names.some(b => D.c[b] === undefined)){ if(Object.keys(D.c).length > had) await save(); return part.length > 4 } }
  D.to.push(...U.map(cr => cr[0])); await save();
  await Promise.all(U.map(cr => { const t = rsText(D, rsC(cr[1].opt)); return t && tellSig(env, cr, '📋 ' + t, panelBtn(env, 'sc_rs'), [], true) })); return part.length > 4;
}
/* 차례로(급한 것부터): 1분에 요청 24개 안, 15분봉 스윕 숏을 보는 1분과 아침 글을 보낸 1분(rest)에는 거의 쉬어요 */
async function scanAlerts(env, recs, rest){
  const W = k => recs.filter(([, r]) => (r.opt || {})[k] === true), fl = W('fl'), bl = W('bl'), b4 = W('b4'), bo = W('bo'), ew = W('ew'), u4 = W('u4'), rs = W('rs'); if(![fl, bl, b4, bo, ew, u4, rs].some(x => x.length)) return;
  const bsNow = rest || (Math.floor(Date.now() / 6e4) % 15 === 1 && recs.some(([, r]) => (r.opt || {}).bs === true)), B = { n: bsNow ? 4 : 24, busy: bsNow };
  if(rs.length && await rsAlerts(env, rs, B).catch(() => false)) return;   /* 월요일 오전 9시 직후의 두 번쯤 */
  if(fl.length) await flAlerts(env, fl, B).catch(() => {});
  if(bl.length || b4.length || bo.length || u4.length) await blAlerts(env, bl, b4, u4, B, bo).catch(() => {});
  if(ew.length) await ewAlerts(env, ew, B).catch(() => {});
}

async function cron(env){
  if(!env.WUHO) return;
  if(env.TG_TOKEN) await pollUpdates(env);
  const idx = JSON.parse(await env.WUHO.get('al:index') || '[]'); if(!idx.length) return;
  /* 텔레그램(chat)이나 웹 푸시 구독(wp:코드)이 있는 코드만 */
  const recs = (await Promise.all(idx.map(async c => { const [a, w] = await Promise.all([env.WUHO.get('al:' + c), env.WUHO.get('wp:' + c)]);
    const r = JSON.parse(a || 'null') || {}; try{ r.wp = JSON.parse(w || '[]') }catch(e){ r.wp = [] } return [c, r] }))).filter(([, r]) => reach(r));
  if(!recs.length) return;
  recs.forEach(([, r]) => r.list = r.list || []); EV_ON.clear(); ['tb', 'u4'].forEach(k => { if(recs.some(([, r]) => (r.opt || {})[k] === true)) EV_ON.add(k) });
  const am = await nqSend(env, recs).catch(() => false);   /* 아침 글을 먼저. 한 번 실행에 요청이 50개까지라, 보낸 1분에는 스캐너가 다음 1분으로 미뤄요 */
  await Promise.allSettled([checkAlerts(env, recs.filter(([, r]) => r.list.length)), pushFeeds(env, recs), weekly(env, recs), calAlerts(env, recs), tbAlerts(env, recs), bsAlerts(env, recs), scanAlerts(env, recs, am)]);
  await sigSave(env).catch(() => {}); await nqSave(env).catch(() => {});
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
      if(p === '/' || p === '/health') return J({ ok: true, v: VERSION, kv: !!env.WUHO, tg: !!env.TG_TOKEN, wp: !!env.WUHO, now: Date.now(), ai: !!(env.ANTHROPIC_API_KEY || env.AI), aiKind: env.ANTHROPIC_API_KEY ? 'claude' : env.AI ? 'workers-ai' : '', bot: env.TG_TOKEN ? await memo('bot', 36e5, async () => { const r = await tg(env, 'getMe', {}); return r.ok ? r.result.username : null }) : null });

      if(p === '/notices'){
        const ex = (url.searchParams.get('ex') || 'upbit,okx').split(',').filter(x => NOTICE[x]);
        const r = await Promise.allSettled(ex.map(x => memo('n:' + x, 6e4, () => NOTICE[x]())));
        const items = r.flatMap(x => x.status === 'fulfilled' ? x.value : []).filter(x => x.title).sort((a, b) => b.t - a.t);
        return J({ items, fail: ex.filter((x, i) => r[i].status !== 'fulfilled') }, 200, { 'cache-control': 'public, max-age=60' });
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
      if(/\/[A-Z2-9]{10}(\/|$)/.test(p) && guessing(req)) return J({ error: '없는 코드를 여러 번 넣어서 잠시 막았어요. 10분 뒤에 다시 해 주세요' }, 429);

      if(p === '/translate' && req.method === 'POST'){
        if(limited(req, 'tr', 20, 6e4)) return J({ error: '잠시 후 다시 해 주세요' }, 429);
        const b = await jsonOf(req, 4e4); if(!(await knownCode(env, b.code))) return J({ error: '연결 코드가 있어야 번역할 수 있어요. 사이트를 새로 고쳐 주세요' }, 403);
        const titles = [...new Set((Array.isArray(b.titles) ? b.titles : []).filter(t => typeof t === 'string').map(t => t.slice(0, 300)))].slice(0, 40);
        if(!titles.length) return J({ map: {} });
        return J({ map: await translate(env, titles) });
      }

      /* 새 코드: 주소만 아는 사람이 저장소 쓰기 한도(하루 1,000번)를 다 쓰지 못하게 하루 20개까지 */
      if(p === '/sync/new' && req.method === 'POST'){
        if(limited(req, 'new', 10, 36e5)) return J({ error: '잠시 후 다시 해 주세요' }, 429);
        const day = Math.floor(Date.now() / 864e5), [d, c] = JSON.parse(await env.WUHO.get('new:n') || '[0,0]'), n = d === day ? c : 0; if(n >= 20) return J({ error: '오늘은 새 코드를 더 만들 수 없어요. 내일 오전 9시가 지나면 다시 돼요' }, 429);
        const code = newCode(); await env.WUHO.put('new:n', JSON.stringify([day, n + 1])); await env.WUHO.put('sy:' + code, `{"at":${Date.now()},"data":{}}`); return J({ code });
      }
      let m = p.match(/^\/sync\/([A-Z2-9]{10})$/);
      if(m){ const code = m[1], k = 'sy:' + code, old = await env.WUHO.get(k); if(!old) return noCode(req, J); const at0 = headOf(old).at || 0;
        /* since: 지난번에 받은 것의 시각. 그대로면 내용 없이 짧게 답해요 */
        if(req.method === 'GET') return at0 && +url.searchParams.get('since') === at0 ? J({ at: at0, same: true }) : new Response(old, { headers: { 'content-type': 'application/json', ...cors(env, req) } });
        if(req.method === 'PUT'){ const b = await jsonOf(req, MAX_SYNC).catch(e => { throw e.code === 413 ? Object.assign(new Error('설정이 너무 커서 서버에 넣지 못해요. 안 쓰는 그림이나 오래된 일지를 지워 주세요'), { code: 413 }) : e }), D = b.data;
          if(!D || typeof D !== 'object' || Array.isArray(D)) return J({ error: '보낸 내용을 읽지 못했어요' }, 400);
          /* base: 합칠 때 받았던 것의 시각. 그 사이 다른 기기가 올렸으면 다시 받아서 합치게 해요 */
          if(b.base != null && +b.base !== at0) return J({ error: '그 사이 다른 기기가 먼저 올렸어요', at: at0 }, 409);
          /* 항목마다 바꾼 시각(lc_srvT)을 모르는 옛 화면이 새 설정을 통째로 덮어쓰지 못하게 */
          if(!D.lc_srvT && old.includes('"lc_srvT":')) return J({ error: '옛 화면이라 올리지 않았어요. 사이트를 새로 고친 뒤에 다시 해 주세요' }, 409);
          const body = JSON.stringify(D); if(old.endsWith(',"data":' + body + '}')) return J({ ok: true, at: at0, same: true });   /* 그대로면 적지 않아요 */
          const at = Math.max(Date.now(), at0 + 1), s = (v, n) => JSON.stringify(String(v || '').slice(0, n)); await keepOld(env, code, old, at, b.mark);
          await env.WUHO.put(k, `{"at":${at},"dev":${s(b.dev, 20)},"nm":${s(b.nm, 30)},"sum":${s(b.sum, 60)},"data":${body}}`); return J({ ok: true, at }) }
        if(req.method === 'DELETE'){ const r = await rec(env, code); await dropCode(env, ctx, code); await swapCode(env, code, null); if(r.chat){ await env.WUHO.delete('ch:' + r.chat); ctx.waitUntil(say(env, r.chat, '🗑️ 사이트에서 서버 자료를 모두 지웠어요. 이 채팅으로는 더 알림이 오지 않아요. 다시 받으려면 사이트의 내 서버 창에서 “텔레그램 연결하기”를 눌러 주세요.')) } return J({ ok: true }) }
      }
      m = p.match(/^\/sync\/([A-Z2-9]{10})\/move$/);
      if(m && req.method === 'POST'){ if(limited(req, 'new', 10, 36e5)) return J({ error: '잠시 후 다시 해 주세요' }, 429); if(!(await hasCode(env, m[1]))) return noCode(req, J);
        const b = await jsonOf(req, 5e3), r = await moveCode(env, ctx, m[1], typeof b.ep === 'string' ? b.ep : ''); if(r.chat) ctx.waitUntil(say(env, r.chat, '🔑 사이트에서 연결 코드를 바꿨어요. 알림은 이 채팅으로 그대로 와요. 직접 바꾼 것이 아니면 사이트의 내 서버 창에서 코드를 한 번 더 바꿔 주세요.'));
        return J({ code: r.code, tg: !!r.chat }) }
      m = p.match(/^\/sync\/([A-Z2-9]{10})\/days(?:\/([0-6b]))?$/);
      if(m && req.method === 'GET'){ if(limited(req, 'days', 60, 6e5)) return J({ error: '잠시 후 다시 해 주세요' }, 429); if(!(await hasCode(env, m[1]))) return noCode(req, J); const pre = `so:${m[1]}:`;
        if(m[2]){ const v = await env.WUHO.get(pre + m[2]); return v ? new Response(v, { headers: { 'content-type': 'application/json', ...cors(env, req) } }) : J({ error: '그 사본이 더 없어요' }, 404) }
        return J({ list: (await env.WUHO.list({ prefix: pre })).keys.map(x => ({ id: x.name.slice(pre.length), ...x.metadata })) }) }
      m = p.match(/^\/tg\/status\/([A-Z2-9]{10})$/);
      if(m){ if(!(await hasCode(env, m[1]))) return noCode(req, J); let r = await rec(env, m[1]);
        if(!r.chat && env.TG_TOKEN){ await memo('lk', 1500, () => pollUpdates(env)); r = await rec(env, m[1]) }
        return J({ linked: !!r.chat, alerts: (r.list || []).length }) }
      m = p.match(/^\/alerts\/([A-Z2-9]{10})$/);
      if(m){ const code = m[1], was = await env.WUHO.get('al:' + code), r = JSON.parse(was || '{}'); if((!was || req.method !== 'GET') && !(await hasCode(env, code))) return noCode(req, J);
        if(req.method === 'GET') return J({ linked: !!r.chat, wp: (await wpOf(env, code)).length, list: r.list || [], done: r.done || [], hist: r.hist || [], opt: r.opt || {} });
        if(req.method === 'PUT'){ const b = await jsonOf(req, 3e5); if(!Array.isArray(b.list)) return J({ error: '보낸 내용을 읽지 못했어요' }, 400); const list = b.list.filter(a => a && typeof a.sym === 'string').slice(0, 200).map(clean);
          /* 이미 울린 가격 알림은 다시 올라와도 무시해요. 사이트에서 선을 지우면 기록도 지워져요 */
          const ids = new Set(list.map(a => a.id)); r.done = (r.done || []).filter(x => ids.has(x));
          r.list = list.filter(a => !(a.kind === 'price' && r.done.includes(a.id)));
          r.cool = Object.fromEntries(Object.entries(r.cool || {}).filter(([k]) => ids.has(k)));
          if(recText(r) !== was) await putRec(env, code, r); if(r.chat || (await wpOf(env, code)).length) await addIndex(env, code); return J({ ok: true, n: r.list.length, linked: !!r.chat, done: r.done }) }
      }
      if(p === '/calendar' && req.method === 'GET'){ if(!env.WUHO) return J({ error: 'KV 없음' }, 500); return J(await calendar(env)) }
      m = p.match(/^\/opt\/([A-Z2-9]{10})$/);
      if(m && req.method === 'PUT'){ if(!(await hasCode(env, m[1]))) return noCode(req, J); const was = await env.WUHO.get('al:' + m[1]), r = JSON.parse(was || '{}'), b = await jsonOf(req, 2e4); r.opt = { upbit: b.upbit !== false, news: b.news !== false, weekly: b.weekly !== false, cal: b.cal !== false, tb: b.tb === true, bs: b.bs === true, bl: b.bl === true, b4: b.b4 === true, bo: 'bo' in b ? b.bo === true : (r.opt || {}).bo === true, fl: b.fl === true, ew: b.ew === true, u4: b.u4 === true, rs: b.rs === true, ...tbOpt(b), ...rsOpt(b), qh: 'qh' in b ? qhOf(b.qh) : (r.opt || {}).qh || 0 }; if(recText(r) !== was) await putRec(env, m[1], r); return J({ ok: true, opt: r.opt }) }
      /* 서버가 보낸 신호 가운데 이 코드가 켜 둔 것만. ?since=초 뒤에 보낸 것 */
      m = p.match(/^\/signals\/([A-Z2-9]{10})$/);
      if(m && req.method === 'GET'){ if(limited(req, 'sig', 60, 6e5)) return J({ error: '잠시 후 다시 해 주세요' }, 429);
        const a = await env.WUHO.get('al:' + m[1]); if(!a && !(await hasCode(env, m[1]))) return noCode(req, J); const o = JSON.parse(a || '{}').opt || {}, on = { tb: o.tb, sc_bss: o.bs, sc_bsl: o.bl, sc_bs4: o.b4, sc_osb: o.fl, ews: o.ew, sc_u4: o.u4 }, since = +url.searchParams.get('since') || 0;
        return J({ list: JSON.parse(await env.WUHO.get('sg:log') || '[]').filter(x => on[x.src] === true && x.n > since && (!x.to || x.to.includes(m[1]))).map(({ to, ...x }) => x) }) }
      /* 사이트 스캐너 알림 전달: 사이트가 열려 있을 때 지표 칸에서 난 새 타점을 텔레그램으로 */
      m = p.match(/^\/push\/([A-Z2-9]{10})$/);
      if(m && req.method === 'POST'){ if(limited(req, 'push', 60, 6e5)) return J({ error: '잠시 후 다시 해 주세요' }, 429);
        if(!(await hasCode(env, m[1]))) return noCode(req, J); const r = await rec(env, m[1]); r.wp = await wpOf(env, m[1]); if(!reach(r)) return J({ error: '아직 텔레그램이나 웹 푸시가 연결되지 않았어요' }, 409);
        const b = await jsonOf(req, 2e5), d9 = Math.floor(Date.now() / 864e5), one = x => x.k === 'ew9' || x.k === 'ew7'; let items = (b.items || []).filter(x => x && typeof x.text === 'string').slice(0, 10);
        /* 엘리엇 오전 9시 정리(ew9)와 월요일 주간 상태(ew7)는 한 번만: 서버가 이미 보냈으면 빼고, 아니면 사이트 것을 보낸 뒤 서버는 쉬어요 */
        for(const k of ['ew9', 'ew7']) if(items.some(x => x.k === k)){ const key = `${k}:${m[1]}`; if(+(await env.WUHO.get(key) || 0) === d9) items = items.filter(x => x.k !== k); else await env.WUHO.put(key, String(d9)) }
        for(const x of items){ const sym = SYM_RE.test(x.sym || '') ? x.sym : 'BTCUSDT', g = x.sig, ok = g && SRC_RE.test(g.src) && TF_RE.test(g.tf);   /* 어느 스캐너의 어느 신호인지 알려 주면 그 신호의 차트로 */
          const btn = !g && /^[a-z0-9_]{2,12}$/.test(x.pn || '') ? panelBtn(env, x.pn) : chartBtn(env, { sym, m: 'futures', g: ok ? { src: g.src, tf: g.tf, d: g.d < 0 ? -1 : 1, t: Math.floor(+g.t) || 0 } : null });
          /* "내가 든 것"은 밤에도 바로, 신호는 모아 두기를 켰으면 아침에 */
          if(x.k === 'held' || /^📌/.test(x.text)) await tell(env, [m[1], r], '🔔 ' + x.text.slice(0, 1500), btn); else if(quietNow(r.opt)) await tellSig(env, [m[1], r], x.text, btn, (Array.isArray(x.q) ? x.q.slice(0, 20) : []).map(nqIn), one(x)); else await tell(env, [m[1], r], '🔔 ' + x.text.slice(0, 1500), btn) }
        await nqSave(env); if(r._wpDirty) await wpSave(env, m[1], r);
        return J({ ok: true, n: items.length }) }
      /* 웹 푸시: 서버 공개키 · 이 기기 구독 넣기/빼기 · 시험 알림 */
      if(p === '/wp/key'){ if(limited(req, 'wpk', 30, 6e5)) return J({ error: '잠시 후 다시 해 주세요' }, 429); return J({ key: (await wpKeys(env, true)).pub }) }
      m = p.match(/^\/wp\/([A-Z2-9]{10})(\/test)?$/);
      if(m){ const code = m[1]; if(!(await hasCode(env, code))) return noCode(req, J);
        if(!m[2] && req.method === 'PUT'){ if(limited(req, 'wp', 20, 6e5)) return J({ error: '잠시 후 다시 해 주세요' }, 429);
          const b = await jsonOf(req, 1e4), s = b.sub || {}, k = s.keys || {}; let u = null, ok = false;
          try{ u = new URL(s.endpoint) }catch(e){}
          if(!u || u.protocol !== 'https:' || !WP_HOST.test(u.hostname) || String(s.endpoint).length > 1000) return J({ error: '모르는 푸시 서버 주소예요' }, 400);
          try{ ok = unb64u(k.p256dh).length === 65 && unb64u(k.p256dh)[0] === 4 && unb64u(k.auth).length === 16 }catch(e){}
          if(!ok) return J({ error: '구독 키가 이상해요' }, 400);
          const v = await wpKeys(env, true); if(b.key && b.key !== v.pub) return J({ error: '서버 키가 바뀌었어요. 다시 켜 주세요', key: v.pub }, 409);
          const L = [{ endpoint: s.endpoint, keys: { p256dh: k.p256dh, auth: k.auth }, dev: String(b.dev || '').slice(0, 30), k: v.pub, at: Date.now() }, ...(await wpOf(env, code)).filter(x => x.endpoint !== s.endpoint)].slice(0, 5);
          await env.WUHO.put('wp:' + code, JSON.stringify(L)); await addIndex(env, code); return J({ ok: true, n: L.length, devs: L.map(x => x.dev) }) }
        if(!m[2] && req.method === 'DELETE'){ const b = await jsonOf(req, 1e4).catch(() => ({})), L = await wpOf(env, code), keep = b.endpoint ? L.filter(x => x.endpoint !== b.endpoint) : [];
          if(keep.length !== L.length) await env.WUHO.put('wp:' + code, JSON.stringify(keep)); return J({ ok: true, n: keep.length }) }
        if(m[2] && req.method === 'POST'){ if(limited(req, 'wpt', 10, 6e5)) return J({ error: '잠시 후 다시 해 주세요' }, 429);
          const L = await wpOf(env, code), v = await wpKeys(env); if(!L.length || !v) return J({ error: '이 코드로 켠 웹 푸시가 없어요' }, 409);
          const msg = { title: '우호 차트 시험 알림이에요 🔔', body: '이렇게 와요. 누르면 BTC 차트가 열려요.', url: SITE(env) + '/?s=BTCUSDT&m=futures', tag: 'wuho-test' };
          const st = await Promise.all(L.map(s => s.k === v.pub ? wpSend(env, v, s, msg) : 403)), keep = L.filter((s, i) => st[i] !== 404 && st[i] !== 410);
          if(keep.length !== L.length) await env.WUHO.put('wp:' + code, JSON.stringify(keep));
          const sent = st.filter(x => x >= 200 && x < 300).length; return J({ ok: sent > 0, sent, n: L.length, st, devs: L.map(x => x.dev), ...(sent ? {} : { error: `보내지 못했어요 (푸시 서버 응답 ${st.join(', ')})` }) }, sent ? 200 : 502) }
      }
      if(p === '/tg/test' && req.method === 'POST'){ if(limited(req, 'tgt', 10, 6e5)) return J({ error: '잠시 후 다시 해 주세요' }, 429);
        const b = await jsonOf(req, 2e3); if(!CODE_RE.test(b.code || '')) return J({ error: '코드가 이상해요' }, 400);
        const r = await rec(env, b.code); if(!r.chat) return J({ error: '아직 텔레그램이 연결되지 않았어요' }, 409);
        await say(env, r.chat, '우호 차트 시험 알림이에요 🔔', chartBtn(env, { sym: 'BTCUSDT', m: 'futures' })); return J({ ok: true });
      }
      return J({ error: 'not found' }, 404);
    }catch(e){ return J({ error: String(e.message || e) }, e.code >= 400 && e.code < 600 ? e.code : 500) }
  },
  async scheduled(ev, env, ctx){ ctx.waitUntil(cron(env)) }
};
