#!/usr/bin/env node
/* 우호 서버 코드(worker/wuho-api.js)를 내 Cloudflare Worker에 올려요. GitHub의 "서버 코드 올리기" 작업(.github/workflows/worker.yml)이 불러요.
   - 비밀 값 CLOUDFLARE_API_TOKEN이 없으면 아무것도 하지 않고 끝나요.
   - "우호 차트 도우미 서버"라고 적힌 Worker 하나만 바꿔요. 연결(저장소 · 텔레그램 토큰 · 번역)과 호환 날짜는 지금 것을 그대로 물려받고, 하나라도 못 물려받으면 올리지 않아요. 1분 타이머는 건드리지 않아요.
   - 저장소에 있던 코드가 아니면(직접 고친 코드) 덮어쓰지 않고 멈춰요. FORCE=1이면 덮어써요.
   - 올린 뒤 새 버전이 응답하는지, 연결이 그대로인지 보고, 이상하면 바로 전 배포로 되돌려요.
   이 저장소는 누구나 볼 수 있어서 기록에 계정 ID · 서버 주소 · 다른 Worker의 이름은 적지 않아요.
   환경 변수: CLOUDFLARE_ACCOUNT_ID(없으면 토큰으로 찾아요. 토큰에 Account Settings: Read가 있어야 해요), CF_WORKER_NAME(이름이 여럿일 때), WUHO_HEALTH_URL(내 도메인을 쓸 때 …/health 주소) */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { execFileSync } = require('child_process');
const E = process.env, env = k => (E[k] || '').trim(), API = (env('CF_API') || 'https://api.cloudflare.com/client/v4').replace(/\/+$/, ''), NAME = env('CF_WORKER_NAME'), WAIT = +env('WAIT_MS') || 5000;
const MARK = '우호 차트 도우미 서버', DEF = 'wuho-api', SRC = fs.readFileSync(path.join(__dirname, '..', 'worker', 'wuho-api.js'), 'utf8'), verOf = s => (/const VERSION = '([\d.]+)'/.exec(s) || [])[1] || '?', V = verOf(SRC);

const notes = [], say = s => { console.log(s); notes.push(s) }, sleep = ms => new Promise(r => setTimeout(r, ms));
class Stop extends Error {}
const mask = s => { if(s && E.GITHUB_ACTIONS) console.log('::add-mask::' + s) };

/* 비밀 값에서 토큰 고르기. 토큰이 든 글(시험용 curl 명령)을 통째로 넣었으면 토큰만 꺼내고, 토큰이 없으면 무엇이 들었는지만 알려요 (값은 기록에 안 적어요) */
let TOKEN = '';
const KEY = 'CLOUDFLARE_API_TOKEN', REDO = `Cloudflare에서 Create token까지 누른 다음 화면에 나오는, cfut_로 시작하는 한 줄을 복사해 다시 넣어 주세요: https://github.com/${env('GITHUB_REPOSITORY') || 'wuho94551-cloud/wuho94551-cloud.github.io'}/settings/secrets/actions/${KEY}`;
const HOWACC = '비밀 값 CLOUDFLARE_ACCOUNT_ID에 계정 ID를 넣어 주세요 (Cloudflare 화면에서 Ctrl+K를 누르고 Copy account ID).', NEWTOK = '사이트의 내 서버 창에 있는 링크로 토큰을 새로 만들거나, ';
const tokenOf = raw => { const hit = [...new Set(raw.match(/\bcf(?:ut|at)_[\w-]{40,}/g) || [])]; if(hit.length === 1) return hit[0];
  const s = raw.replace(/^(authorization:\s*)?bearer\s+/i, '').replace(/^(["'`])([\s\S]*)\1$/, '$2').trim(), no = t => { throw new Stop(`비밀 값 ${KEY}에 토큰이 아니라 ${t} ${REDO}`) };
  if(/^[0-9a-f]{32}$/i.test(s)) no('계정 ID가 들어 있어요.'); if(/^cfk_/.test(s)) no('계정 전체를 여는 열쇠(Global API Key)가 들어 있어요. 그 열쇠는 쓰지 않아요.');
  if(/[\s{}<>"'`:/]/.test(s)) no(`다른 글이 들어 있어요 (${raw.split('\n').length}줄). 토큰을 만들기 전 화면의 JSON을 복사했을 수 있어요.`); return s };

const call = (p, o = {}) => fetch(API + p, { ...o, headers: { authorization: 'Bearer ' + TOKEN, ...(o.headers || {}) }, signal: AbortSignal.timeout(30000) });
/* Cloudflare API: 결과만 돌려줘요. 실패하면 주소에서 계정과 Worker 이름을 빼고 알려요 */
const api = async (p, o) => { const r = await call(p, o), t = await r.text(); let j = null; try{ j = JSON.parse(t) }catch(e){}
  if(r.ok && j && j.success !== false) return j.result;
  const e = new Error(`Cloudflare가 거절했어요: ${(o && o.method) || 'GET'} ${p.replace(/\?.*/, '').replace(/^\/accounts\/[^/]+/, '').replace(/\/scripts\/[^/]+/, '/scripts/…') || '/accounts'} · ${r.status} · ${((j && j.errors) || []).map(x => `${x.code} ${x.message}`).join(' / ') || '까닭을 알려 주지 않았어요'}`); e.status = r.status; throw e };
/* 지금 올라가 있는 코드. 모듈이면 여러 조각(multipart)으로 와요 */
const codeOf = async W => { const r = await call(W + '/content/v2'); if(r.status === 404) return ''; if(!r.ok) return api(W + '/content/v2');
  if(!/multipart\/form-data/i.test(r.headers.get('content-type') || '')) return r.text(); let s = ''; for(const [, v] of await r.formData()) s += typeof v === 'string' ? v : await v.text(); return s };

/* 저장소에 한 번이라도 올라왔던 서버 코드인지 (띄어쓰기와 줄 바꿈은 안 봐요) */
const hash = s => crypto.createHash('sha256').update(s.replace(/\s+/g, '')).digest('hex');
const git = (...a) => execFileSync('git', ['-C', __dirname, ...a], { encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] });
const known = c => { const h = hash(c), P = ['src/worker/wuho-api.js', 'worker/wuho-api.js']; if(h === hash(SRC)) return true;
  return git('log', '--format=%H', '--', ...P.map(p => ':/' + p)).split('\n').filter(Boolean).some(x => P.some(p => { try{ return hash(git('show', `${x}:${p}`)) === h }catch(e){ return false } })) };

/* 올리기 전에 여기서 한 번 켜 봐요 */
const tryRun = async () => { const M = await import('data:text/javascript;base64,' + Buffer.from(SRC).toString('base64')), kv = { get: async () => null, put: async () => {}, delete: async () => {} };
  const j = await (await M.default.fetch(new Request('https://server.example/health'), { WUHO: kv }, { waitUntil(){} })).json(); if(j.v !== V) throw new Stop('새 코드를 켜 보니 버전이 달라요. 올리지 않았어요.') };

/* 계정이 하나도 안 보일 때: 토큰이 틀렸는지, 권한이 모자란지 */
const whyNo = async () => { if(/^cfat_/.test(TOKEN)) return `계정 토큰(cfat_…)이라 계정을 스스로 찾지 못했어요. ${NEWTOK}${HOWACC}`;
  const r = await call('/user/tokens/verify').catch(() => ({ status: 0 })), j = r.ok ? await r.json().catch(() => null) : null; if(j && j.result && j.result.status === 'active') return `토큰은 맞는데 계정을 볼 권한(Account Settings: Read)이 없어요. ${NEWTOK}${HOWACC}`;
  return !r.status || r.status === 429 || r.status >= 500 ? `Cloudflare가 지금 응답하지 않아요 (${r.status || '연결 실패'}). 잠시 뒤 이 작업을 다시 실행해 주세요.` : `Cloudflare가 이 토큰을 받아 주지 않았어요. 복사가 덜 됐거나, 지웠거나 기한이 지난 토큰일 수 있어요. ${REDO}` };

/* 우호 서버 찾기 */
const find = async () => { let acc = env('CLOUDFLARE_ACCOUNT_ID') ? [env('CLOUDFLARE_ACCOUNT_ID')] : null;
  if(!acc) acc = ((await api('/accounts?per_page=50').catch(() => [])) || []).map(a => a.id); acc.forEach(mask);
  if(!acc.length) throw new Stop(await whyNo());
  const hit = []; for(const a of acc){ let L = [NAME || DEF]; if(!NAME) try{ L = (await api(`/accounts/${a}/workers/scripts`)).map(x => x.id); L.sort((x, y) => (y === DEF) - (x === DEF)) }catch(e){ if(e.status !== 403) throw e }   /* 403: Worker 하나만 고칠 수 있게 만든 토큰이면 목록을 못 봐요 */
    for(const n of L){ const W = `/accounts/${a}/workers/scripts/${encodeURIComponent(n)}`, c = await codeOf(W); if(!c.includes(MARK)) continue; hit.push({ a, n, W, c }); if(n === (NAME || DEF)) break } }
  if(!hit.length) throw new Stop(`이 계정에서 우호 서버를 찾지 못했어요. Worker 이름이 ${DEF}가 아니면 저장소 변수 CF_WORKER_NAME에 이름을 적어 주세요.`);
  const best = hit.find(x => x.n === (NAME || DEF)) || hit[0]; if(hit.length > 1 && best.n !== (NAME || DEF)) throw new Stop(`우호 서버로 보이는 Worker가 ${hit.length}개라 고르지 못했어요. 저장소 변수 CF_WORKER_NAME에 이름을 적어 주세요.`); return best };

const healthUrl = async ({ a, n, W }) => { if(env('WUHO_HEALTH_URL')) return env('WUHO_HEALTH_URL');
  try{ const s = await api(W + '/subdomain'); if(s && s.enabled === false) return ''; const d = (await api(`/accounts/${a}/workers/subdomain`)).subdomain; mask(d); return d ? `https://${n}.${d}.workers.dev/health` : '' }catch(e){ return '' } };
const health = async u => { try{ const r = await fetch(u + '?t=' + Date.now(), { signal: AbortSignal.timeout(15000) }); return r.ok ? await r.json() : null }catch(e){ return null } };
const waitV = async (u, v, n) => { let h = null; for(let i = 0; i < n; i++){ h = await health(u); if(h && h.v === v) return h; await sleep(WAIT) } return h };
const LINK = { kv: '저장소', tg: '텔레그램', ai: '번역' }, bindKey = s => (s.bindings || []).map(b => b.type + ':' + b.name).sort().join();

async function main(){
  if(!env(KEY)){ say('비밀 값 CLOUDFLARE_API_TOKEN이 없어서 서버는 그대로 뒀어요. 자동 업데이트를 켜는 법은 사이트의 내 서버 창에 있어요. 켜지 않았다면 예전처럼 새 코드를 Cloudflare에 직접 붙여 넣으면 돼요.'); return }
  TOKEN = tokenOf(env(KEY)); mask(TOKEN); await tryRun(); const S = await find(), old = verOf(S.c);
  if(hash(S.c) === hash(SRC)){ say(`서버가 이미 새 코드(v${V})예요. 바꾼 것이 없어요.`); return }
  if(env('FORCE') !== '1' && !known(S.c)) throw new Stop(`지금 서버(v${old})의 코드가 이 저장소에 있던 것과 달라요. 직접 고친 코드일 수 있어서 덮어쓰지 않았어요. 덮어써도 되면 이 작업을 직접 실행하면서 "직접 고친 서버 코드도 새 코드로 덮어쓰기"를 켜 주세요.`);
  const set = await api(S.W + '/settings'), dep = ((await api(S.W + '/deployments').catch(() => null)) || {}).deployments || [], prev = dep.slice().sort((x, y) => String(y.created_on).localeCompare(String(x.created_on)))[0], url = await healthUrl(S), h0 = url ? await health(url) : null;
  /* 지금 설정을 그대로 물려주고 코드만 바꿔요 */
  const keep = {}; ['compatibility_date', 'compatibility_flags', 'observability', 'limits', 'tail_consumers', 'tags', 'logpush'].forEach(k => { const v = set[k]; if(v && !(Array.isArray(v) && !v.length)) keep[k] = v }); if(set.placement && set.placement.mode) keep.placement = { mode: set.placement.mode };
  const meta = { main_module: 'wuho-api.js', ...keep, bindings: (set.bindings || []).map(b => ({ type: 'inherit', name: b.name })), annotations: { 'workers/message': `우호 서버 v${V} (GitHub 자동 업데이트)`, 'workers/tag': 'v' + V } }, f = new FormData();
  f.set('metadata', new Blob([JSON.stringify(meta)], { type: 'application/json' }), 'metadata.json'); f.set('wuho-api.js', new Blob([SRC], { type: 'application/javascript+module' }), 'wuho-api.js');
  await api(S.W + '?bindings_inherit=strict', { method: 'PUT', body: f });
  const bad = []; if(bindKey(await api(S.W + '/settings')) !== bindKey(set)) bad.push('연결이 달라졌어요');
  if(!bad.length && url && h0){ const h = await waitV(url, V, 18); if(!h) bad.push('새 코드가 응답하지 않아요'); else if(h.v !== V) bad.push(`아직 전 버전(v${h.v})으로 응답해요`); else Object.keys(LINK).filter(k => h0[k] && !h[k]).forEach(k => bad.push(`${LINK[k]} 연결이 끊겼어요`)) }
  if(bad.length){ let back = '바로 전 배포를 알 수 없어서 되돌리지 못했어요. Cloudflare의 Deployments 화면에서 되돌려 주세요.';
    if(prev && prev.versions && prev.versions.length) try{ await api(S.W + '/deployments', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ strategy: 'percentage', versions: prev.versions.map(v => ({ version_id: v.version_id, percentage: v.percentage })), annotations: { 'workers/message': `새 코드(v${V})가 이상해서 전 코드(v${old})로 되돌림 (GitHub 자동 업데이트)` } }) }); back = `바로 전 코드(v${old})로 되돌렸어요.` }catch(e){ back = '되돌리지도 못했어요. Cloudflare의 Deployments 화면에서 되돌려 주세요. ' + e.message }
    throw new Stop(`새 코드(v${V})를 올렸는데 ${bad.join(', ')}. ${back}`) }
  say(`서버를 새 코드로 바꿨어요 (전 v${old}, 지금 v${V}). 연결 ${(set.bindings || []).length}개는 그대로예요.${url && h0 ? ' 새 코드가 응답하는 것까지 확인했어요.' : ' 서버 주소를 몰라서 응답은 확인하지 못했어요.'}`);
}
main().then(() => 0, e => { const t = e instanceof Stop ? e.message : `서버를 바꾸지 못했어요. ${e.message}`; console.log('::error::' + t); notes.push('⚠ ' + t); return 1 }).then(c => { if(E.GITHUB_STEP_SUMMARY) fs.appendFileSync(E.GITHUB_STEP_SUMMARY, `### 서버 코드 올리기\n\n${notes.join('\n\n')}\n`); process.exitCode = c });
