/* 스캐너 규칙 성적: 스캐너 14개를 모두 같은 기간(최근 30일 · 90일 · 1년)에, 신호마다 똑같이 1R씩 걸고 규칙대로 거래했다고 친 결과.
   계산은 미리 해 둬요 (tools/rules.js가 이 사이트의 지표 파일을 그대로 돌려서 파일 두 개로 올려요). 여기서는 받아서 보여 주기만 해서 휴대폰에서도 바로 떠요.
   요약(rules.json)은 "지금" 탭과 스캐너마다의 한 줄에도 쓰고, 지난 거래 목록(rules-trades.json)은 스캐너 하나를 자세히 볼 때만 받아요. 화면은 "성적" 탭(js/siglog.js) 안에 그려요. */
(() => {
const { esc, store } = LC, N = LC.nowSig, SRC = N.SRC, DAY = 86400;
const FROM = ['https://raw.githubusercontent.com/wuho94551-cloud/wuho94551-cloud.github.io/data/', ...(/^http/.test(location.protocol) ? ['data/'] : [])];   /* 새로 계산해 올린 것, 사이트에 같이 들어 있는 것 (더 새것을 써요) */
/* 이 사이트의 판 (스크립트 주소에 붙은 ?v=). 판이 바뀌면 규칙도 바뀌었을 수 있어서, 받아 둔 성적이 새것이어도 다시 받아요 */
const VER = ((document.querySelector('script[src*="bundle.js?v="]') || {}).src || '').split('?v=')[1] || '';
const PD = { 30:'30일', 90:'90일', 365:'1년' }, TFN = { '5m':'5분봉', '15m':'15분봉', '1h':'1시간봉', '4h':'4시간봉', '1d':'일봉' }, FEW = 20;   /* FEW = 이보다 적으면 우연일 수 있다고 흐리게 */
const nm = s => s.replace(/^1000/, '').replace(/USDT$/, ''), PICK = { id:'pick', n:'오늘 볼 신호' }, srcOf = id => id === 'pick' ? PICK : N.srcOf(id), cnt = n => n.toLocaleString('en-US');
const sR = (r, n = Math.abs(r) >= 99.95 ? 0 : 1) => (r >= 0 ? '+' : '−') + Math.abs(r).toLocaleString('en-US', { minimumFractionDigits: n, maximumFractionDigits: n }) + 'R', col = v => v >= 0 ? 'up' : 'down', pc = o => o.n ? Math.round(o.w / o.n * 100) + '%' : '-';
/* 날짜(한국 시간). 올해가 아니면 앞에 몇 년인지 붙여요 */
const kst = (t, o) => new Date(t * 1000).toLocaleString('ko-KR', { timeZone:'Asia/Seoul', hour12:false, ...o }), yr = t => kst(t, { year:'2-digit' }), yT = t => yr(t) === yr(Date.now() / 1000) ? '' : yr(t) + ' ', dT = t => yT(t) + kst(t, { month:'long', day:'numeric' }), hm = t => yT(t) + kst(t, { month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit' });
const sideT = x => `${x.d > 0 ? '▲' : '▼'} ${/[롱숏]/.test(x.nm) ? '' : x.d > 0 ? '롱 ' : '숏 '}<i>${esc(x.nm)}</i>`;   /* "▼ 숏 파동", "▼ 스윕 숏" */
const durT = s => { const h = s / 3600; return h < 1 ? '1시간 안에' : h < 48 ? `${Math.round(h)}시간 만에` : `${Math.round(h / 24)}일 만에` };
const good = j => j && j.v === 1 && j.to > 0 && j.src ? j : null;
const getJ = async u => { const c = new AbortController(), k = setTimeout(() => c.abort(), 15000); try{ const r = await fetch(u, { signal: c.signal, cache: 'no-cache' }); if(!r.ok) throw new Error(r.status); return good(await r.json()) } finally{ clearTimeout(k) } };
/* 묶어 세기: n 횟수, w 이긴 횟수, r 합, dd 가장 깊은 낙폭 (거래가 끝난 순서대로) */
const stat = L => { const o = { n: L.length, w: 0, r: 0, dd: 0 }; let pk = 0; L.forEach(x => { o.r += x.R; if(x.R > 0) o.w++; pk = Math.max(pk, o.r); o.dd = Math.max(o.dd, pk - o.r) }); return o };
const H = {
  PD, FEW, FROM, stat, S: good(store.get('sigLogSum', null)), T: null, D: {}, sel: '', n: 60, f: '', c: '', busy: false, tried: 0,
  cfg: Object.assign({ d: 365, sort: 'avg' }, store.get('sigLogView', {})),
  save(){ store.set('sigLogView', this.cfg) },
  /* ── 자료 ── 화면이 물어볼 때 받아요. 받은 지 6시간이 지났거나 사이트가 새 판이면 뒤에서 새로 확인해요 (바뀐 게 없으면 거의 안 받아요) */
  need(){ if(this.busy || (this.S && this.S.ver === VER && Date.now() - this.S.got < 6 * 36e5) || Date.now() - this.tried < 6e4) return; this.load() },
  async load(){ if(this.busy) return; this.busy = true; this.tried = Date.now(); const A = await Promise.all(FROM.map(b => getJ(b + 'rules.json').then(j => j && { ...j, from: b }, () => null))), best = A.filter(Boolean).sort((a, b) => b.to - a.to || b.at - a.at)[0]; this.busy = false;
    if(best){ const o = this.S, ch = !o || o.to !== best.to || o.at !== best.at; this.S = { ...best, got: Date.now(), ver: VER }; store.set('sigLogSum', this.S); if(!ch) return this.draw(); this.T = null; this.D = {} } this.redraw() },
  async trades(){ const S = this.S; if(!S) return null; if(this.T) return this.T; if(!this.tp) this.tp = (async () => { try{ const c = await LC.idb.get('sigLogT'); if(good(c) && c.to === S.to && c.at === S.at) return c }catch(e){}
      for(const b of [S.from, ...FROM.filter(x => x !== S.from)]) try{ const j = await getJ(b + 'rules-trades.json'); if(j){ LC.idb.set('sigLogT', j).catch(() => {}); return j } }catch(e){} return null })();
    const j = await this.tp; this.tp = null; if(j){ this.T = j; this.D = {} } return j },
  get(id, d = 365){ const s = this.S && this.S.src[id]; return (s && s.p[d]) || null },
  /* 스캐너 하나의 지난 거래 (끝난 순서) */
  list(id){ if(this.D[id]) return this.D[id]; const X = this.T && this.T.src[id]; if(!X) return []; return this.D[id] = X.T.map(a => ({ src: a[9] || id, tf: LC.evid.tfOf(a[9] || id, a[7], a[9] ? this.T.src[a[9]].tf : X.tf), s: this.T.coins[a[0]], t0: a[1] * 60, t: (a[1] + a[2]) * 60, d: a[3], e: a[4], rk: a[5], R: a[6], nm: a[7], tp: a[8] || NaN })).sort((a, b) => a.t - b.t || a.t0 - b.t0) },
  /* 그날이 상승장이었는지 (전날 비트코인 종가가 100일 평균 위). 모르면 null */
  isUp(t){ const S = this.S, c = S && S.reg ? S.reg[Math.floor(t / DAY) - S.r0] : ''; return c === '1' ? true : c === '0' ? false : null },
  /* ── 다른 화면에 쓰는 한 줄 ── */
  short(id){ this.need(); const p = this.get(id); return p && p.n ? `1년 회당 ${sR(p.r / p.n, 2)}` : '' },
  long(id, d = 365){ this.need(); const p = this.get(id, d); return p && p.n ? `${cnt(p.n)}회 · 승률 ${pc(p)} · 회당 ${sR(p.r / p.n, 2)} · 합 ${sR(p.r)}` : '' },
  line(id){ const t = this.long(id), p = this.get(id); return t ? `<button class="tb-mk rl-l" data-rule="${id}" title="규칙대로 거래했다고 친 최근 1년 성적이에요. 누르면 모든 스캐너를 같은 기간으로 견줘 볼 수 있어요. 왕복 수수료 ${this.S.fee}%를 뺐고, 지표 기본 설정으로 계산했어요 (${dT(this.S.to - 1)}까지)"><span class="dim">1년 성적</span><span class="${p.n < FEW ? 'dim' : col(p.r)}">${t} ›</span></button>` : '' },
  /* 타점이 여러 종류인 스캐너는 종류마다 따로 한 줄 더 (알짜의 ★ · ◆. 요약의 k = 종류 → 기간 → [횟수, 이긴 횟수, 합]) */
  kinds(id, d = 365){ const s = this.S && this.S.src[id]; return s && s.k ? `<div class="tb-mk" title="종류마다 따로 센 최근 ${PD[d]} 성적 (${dT(this.S.to - 1)}까지, 왕복 수수료 ${this.S.fee}% 뺌)"><span class="dim">종류별</span><span>${Object.entries(s.k).map(([t, p]) => { const [n, w, r] = p[d] || [0, 0, 0]; return `${t} ${cnt(n)}회 ${n ? `${Math.round(w / n * 100)}% <b class="${col(r)}">${sR(r)}</b>` : ''}` }).join(' · ')}</span></div>` : '' },
  /* 최근 n봉이 며칠쯤인지 */
  span(tf, n){ const d = n * ({ '5m':300, '15m':900, '1h':3600, '4h':14400, '1d':DAY }[tf] || 0) / DAY; return d < 21 ? `${Math.round(d)}일` : d < 75 ? `${Math.round(d / 7)}주` : d < 540 ? `${Math.round(d / 30.4)}개월` : `${+(d / 365).toFixed(1)}년` },
  show(id = ''){ this.sel = id; this.n = 60; this.f = this.c = ''; LC.sigLog.view('rule'); LC.panels.find(x => x.id === 'mysc').open('sc_log') },
  redraw(){ SRC.forEach(s => { const P = s.P; try{ if(P.el && !P.el.hidden && P.rows) P.render() }catch(e){} }); LC.nowSig.render(); this.draw() },
  draw(){ if(LC.sigLog) LC.sigLog.render() },
  /* ── 화면 ── el = 성적 탭 안의 칸 { head, feed } */
  mount(el){ this.el = el; const feed = el.querySelector('.rl-feed');
    feed.onclick = e => { const q = s => e.target.closest(s), so = q('[data-so]'); if(so){ this.cfg.sort = so.dataset.so; this.save(); return this.draw() }
      const r = q('[data-r]'); if(r){ this.sel = r.dataset.r; this.n = 60; this.f = this.c = ''; feed.scrollTop = 0; return this.draw() }
      if(q('[data-a=back]')){ this.sel = ''; feed.scrollTop = 0; return this.draw() } if(q('[data-a=scan]')) return LC.app.openScan(this.sel === 'pick' ? 'sc_now' : this.sel); if(q('[data-a=more]')){ this.n += 100; return this.draw() } if(q('[data-a=retry]')){ this.tried = 0; this.load(); return this.draw() }
      const f = q('[data-f]'); if(f){ this.f = f.dataset.f; this.n = 60; return this.draw() } const c = q('[data-c]'); if(c && c.tagName !== 'SELECT'){ this.c = this.c === c.dataset.c ? '' : c.dataset.c; this.n = 60; this.draw(); const h = feed.querySelector('.rl-ph'); h && h.scrollIntoView({ block:'nearest' }); return }
      const h = q('[data-h]'); if(h){ const x = this.V[+h.dataset.h]; if(x) this.go(x) } };
    feed.onchange = e => { if(e.target.dataset.c === '*'){ this.c = e.target.value; this.n = 60; this.draw() } };
    /* 누적 그림 위에서 움직이면 그날까지의 합 */
    const tip = e => { const g = e.target.closest && e.target.closest('.rl-g'), G = this.G; feed.querySelectorAll('.rl-x,.rl-tip').forEach(x => { x.hidden = !g }); if(!g || !G) return; const b = g.getBoundingClientRect(), k = Math.max(0, Math.min(G.c.length - 1, Math.floor((e.clientX - b.left) / b.width * G.c.length))), x = (k + .5) / G.c.length * 100, T = g.querySelector('.rl-tip');
      g.querySelector('.rl-x').style.left = x + '%'; T.textContent = `${dT(G.lo + (k + 1) * G.w - 1)}까지 ${sR(G.c[k], 1)}`; T.style.left = x + '%'; T.style.transform = `translateX(${x < 25 ? 0 : x > 75 ? -100 : -50}%)` };
    feed.addEventListener('pointermove', tip); feed.addEventListener('pointerdown', tip); feed.addEventListener('pointerleave', () => feed.querySelectorAll('.rl-x,.rl-tip').forEach(x => { x.hidden = true })) },
  /* 지난 신호를 누르면 그때로 돌아가 복기해요 (js/review.js). 화면의 목록을 같이 넘겨서 앞뒤 신호로 넘겨 볼 수 있어요. 휴대폰은 끝내면 이 목록으로 돌아와요 */
  go(x){ const L = this.V || [x]; LC.review.open(x, L, Math.max(0, L.indexOf(x)), () => LC.panels.find(p => p.id === 'mysc').open('sc_log')) },
  render(){ if(!this.el) return; this.need(); const S = this.S, head = this.el.querySelector('.rl-head'), feed = this.el.querySelector('.rl-feed'), d = this.cfg.d;
    if(!S){ head.innerHTML = '<div class="tb-sum"><b>스캐너 규칙 성적</b></div>'; feed.innerHTML = `<div class="empty">${this.busy ? '성적을 받는 중이에요…' : '성적 파일을 받지 못했어요. <button class="tb-a" data-a="retry">다시 받기</button>'}</div>`; return }
    const now = this.isUp(S.to); head.innerHTML = `<div class="tb-sum"><b>최근 ${PD[d]}, 규칙대로 거래했다면</b><span class="dim tb-st">${dT(S.to - 1)}까지</span></div><div class="tb-mk"><span class="dim">신호마다 똑같이 1R · 왕복 수수료 ${S.fee}% 뺌</span>${now == null ? '' : `<span class="${now ? 'up' : 'down'}" title="전날 비트코인 종가가 100일 평균보다 ${now ? '위' : '아래'}예요">지금은 ${now ? '상승장' : '하락장'}</span>`}</div>`;
    if(this.sel && this.S.src[this.sel]) this.detail(feed); else this.table(feed) },
  /* 스캐너 전체를 한 표로. 횟수가 적은 스캐너는 우연일 수 있어서 늘 아래에 둬요 */
  table(feed){ const S = this.S, d = this.cfg.d, k = this.cfg.sort, R = SRC.map(s => ({ s, o: S.src[s.id], p: this.get(s.id, d) })).filter(x => x.p), v = x => !x.p.n ? -1e9 : k === 'n' ? x.p.n : k === 'w' ? x.p.w / x.p.n : k === 'r' ? x.p.r : x.p.r / x.p.n;
    R.sort((a, b) => (a.p.n < FEW) - (b.p.n < FEW) || v(b) - v(a)); { const p = this.get('pick', d); if(p) R.unshift({ s: PICK, o: S.src.pick, p }) }   /* 오늘 볼 신호는 늘 맨 위 */
    const hd = (id, t, tip) => `<button data-so="${id}" class="${k === id ? 'on' : ''}" aria-pressed="${k === id}" title="${tip}. 누르면 큰 것부터">${t}${k === id ? ' ▾' : ''}</button>`;
    feed.innerHTML = `<div class="sl-t rl-t" role="group" aria-label="스캐너별 규칙 성적"><div class="sl-h"><span>스캐너</span>${hd('n', '횟수', '끝난 거래 수')}${hd('w', '승률', '수수료를 빼고도 이익인 거래의 비율')}${hd('avg', '회당', '거래 한 번에 평균 몇 R')}${hd('r', '합', '모두 더한 R')}</div>${R.map(({ s, o, p }) => { const a = p.n ? p.r / p.n : 0, m = (t, z) => z[0] ? `${t} <span class="${col(z[1])}">${sR(z[1], 0)}</span>` : '';
        return `<button class="sl-r rl-r${s === PICK ? ' rl-pick' : ''}${p.n < FEW ? ' few' : ''}" data-r="${s.id}" title="${s === PICK ? '서로 다른 규칙 셋 이상이 같은 방향이고 반대 신호가 없을 때만 들어갔다면' : `${esc(s.P.info().name)} · ${TFN[o.tf]} · 코인 ${o.c}개`}. 누르면 자세히 보여요"><b>${esc(s.n)}${s === PICK ? '' : ` <i>${TFN[o.tf].replace(/(분|시간)봉/, '$1')}</i>`}</b><span>${cnt(p.n)}</span><span>${pc(p)}</span><span class="${p.n ? col(a) : 'dim'}">${p.n ? sR(a, 2) : '-'}</span><span class="${p.n ? col(p.r) : 'dim'}">${p.n ? sR(p.r) : '-'}</span><span class="rl-2"><small>${p.n ? [m('상승장', p.up), m('하락장', p.dn), `낙폭 ${p.dd.toFixed(0)}R`].filter(Boolean).join(' · ') : '이 기간에 끝난 거래가 없어요'}</small>${p.n ? this.spark(p.c) : ''}</span></button>` }).join('')}</div>` },
  spark(c){ const lo = Math.min(0, ...c), hi = Math.max(0, ...c), h = hi - lo || 1, y = v => (17 - (v - lo) / h * 16).toFixed(1), n = c.length; return `<svg class="rl-s" viewBox="0 0 64 18" preserveAspectRatio="none" aria-hidden="true"><path class="z" d="M0 ${y(0)}H64"/><path d="M0 ${y(0)}${c.map((v, i) => `L${((i + 1) / n * 64).toFixed(1)} ${y(v)}`).join('')}"/></svg>` },
  /* 스캐너 하나: 숫자, 누적 그림, 언제 잘 맞았는지, 코인별, 지난 신호 */
  detail(feed){ const id = this.sel, s = srcOf(id), d = this.cfg.d, o = this.S.src[id], bar = `<div class="rl-bar"><button class="hb" data-a="back" aria-label="스캐너 표로 돌아가기">‹ 전체</button><b>${esc(s.n)}</b><span class="dim">${o ? `${id === 'pick' ? '' : TFN[o.tf] + ' · '}코인 ${o.c}개` : ''}</span><button class="tb-a" data-a="scan" title="지금 신호를 보는 창으로">${id === 'pick' ? '지금 신호' : '스캐너'} 열기</button></div>${id === 'pick' ? '<div class="tb-note">새로 나온 신호에 다른 규칙 두 가지 이상이 14일 안에 같은 방향으로 나와 있고, 반대 방향 신호가 없을 때만 들어갔다고 친 결과예요. 같은 코인 · 같은 방향은 사흘에 한 번만 세요. 이 조건은 2026년 12월까지의 1년 자료를 보고 정한 것이라, 앞으로의 성적은 이보다 낮을 수 있어요.</div>' : ''}`;
    if(!this.T){ feed.innerHTML = bar + `<div class="empty">${this.miss ? '지난 거래 목록을 받지 못했어요. <button class="tb-a" data-r="' + id + '">다시 받기</button>' : '지난 거래를 받는 중이에요…'}</div>`; const k = this.miss; this.miss = false; if(!k) this.trades().then(j => { this.miss = !j; this.draw() }); return }
    const to = this.T.to, lo = to - d * DAY, A = this.list(id).filter(x => x.t >= lo), p = stat(A), avg = z => z.n ? z.r / z.n : 0; if(!A.length){ feed.innerHTML = bar + '<div class="empty">이 기간에 끝난 거래가 없어요. 위에서 기간을 늘려 보세요.</div>'; return }
    const tile = (t, v, c = '') => `<div><span>${t}</span><b class="${c}">${v}</b></div>`, now = this.isUp(to), row = (t, L, tag) => { const z = stat(L); return z.n ? `<div class="sl-r"><b>${t}${tag ? ' <i>지금</i>' : ''}</b><span>${cnt(z.n)}</span><span>${pc(z)}</span><span class="${col(z.r)}">${sR(avg(z), 2)}</span><span class="${col(z.r)}">${sR(z.r)}</span></div>` : '' };
    const M = new Map(); A.forEach(x => M.has(x.s) ? M.get(x.s).push(x) : M.set(x.s, [x])); const C = [...M].map(([c, L]) => ({ c, ...stat(L) })).sort((a, b) => b.r - a.r), top = C[0], bot = C[C.length - 1];
    if(this.c && !M.has(this.c)) this.c = ''; const V = this.V = A.filter(x => (!this.c || x.s === this.c) && (this.f === 'w' ? x.R > 0 : this.f === 'l' ? x.R <= 0 : true)).sort((a, b) => b.t0 - a.t0 || b.t - a.t), few = V.length > this.n, fb = (k, t) => `<button data-f="${k}" class="${this.f === k ? 'on' : ''}">${t}</button>`;
    const open = feed.querySelector('.rl-cs'), was = !!(open && open.open);
    feed.innerHTML = bar + `<div class="rl-k">${tile('횟수', cnt(p.n))}${tile('승률', pc(p))}${tile('회당', sR(avg(p), 2), col(p.r))}${tile('합', sR(p.r), col(p.r))}${tile('낙폭', p.dd.toFixed(p.dd >= 100 ? 0 : 1) + 'R')}</div>${p.n < FEW ? `<div class="tb-note">끝난 거래가 ${p.n}번뿐이라 우연일 수 있어요.</div>` : ''}${this.curve(A, lo, to)}
      <div class="sl-t"><div class="sl-h"><span>나눠 보면</span><span>횟수</span><span>승률</span><span>회당</span><span>합</span></div>${row('상승장', A.filter(x => this.isUp(x.t0) === true), now === true)}${row('하락장', A.filter(x => this.isUp(x.t0) === false), now === false)}${row('롱', A.filter(x => x.d > 0))}${row('숏', A.filter(x => x.d < 0))}${id === 'sc_alz' ? row('★ 급락 반등', A.filter(x => LC.evid.famOf(id, '', x.nm) === 'flush')) + row('◆ 따라 사기', A.filter(x => LC.evid.famOf(id, '', x.nm) === 'lag')) : ''}</div>
      <details class="rl-cs"${was ? ' open' : ''}><summary>코인별 <span class="dim">가장 좋은 ${esc(nm(top.c))} ${sR(top.r)}${C.length > 1 ? ` · 가장 나쁜 ${esc(nm(bot.c))} ${sR(bot.r)}` : ''}</span></summary><div class="sl-t">${C.map(z => `<button class="sl-r${this.c === z.c ? ' on' : ''}" data-c="${esc(z.c)}" aria-pressed="${this.c === z.c}" title="아래 지난 신호를 이 코인만 보기"><b>${esc(nm(z.c))}</b><span>${cnt(z.n)}</span><span>${pc(z)}</span><span class="${col(z.r)}">${sR(avg(z), 2)}</span><span class="${col(z.r)}">${sR(z.r)}</span></button>`).join('')}</div></details>
      <div class="rl-ph"><b>지난 신호 <span class="dim">${cnt(V.length)}</span></b><span class="seg">${fb('', '전체')}${fb('w', '이긴 것')}${fb('l', '진 것')}</span><select data-c="*" aria-label="코인 고르기"><option value="">코인 전체</option>${C.map(z => z.c).sort().map(c => `<option value="${esc(c)}"${this.c === c ? ' selected' : ''}>${esc(nm(c))}</option>`).join('')}</select></div>`
      + V.slice(0, this.n).map((x, i) => `<div class="frow tb sl-i rl-i" data-h="${i}" title="누르면 이 신호가 난 때로 돌아가 한 봉씩 따라가 볼 수 있어요"><span><b>${esc(nm(x.s))}</b></span><span class="${x.d > 0 ? 'up' : 'down'}">${sideT(x)}</span><span class="num"><b class="${x.R > 0 ? 'up' : 'down'}">${sR(x.R)}</b></span><small class="dim tb-2">${id === 'pick' ? `${esc(srcOf(x.src).n)} · ` : ''}${hm(x.t0)} · 진입 ${LC.fmtPx(x.e)} · 손절 ${LC.fmtPx(x.e - x.d * x.rk)} · ${durT(x.t - x.t0)}</small></div>`).join('') + (few ? `<button class="tb-fold rl-more" data-a="more">더 보기 <span class="dim">${cnt(V.length - this.n)}개 남음</span></button>` : '') },
  /* 누적 R 그림: 기간을 120칸으로 나눠 칸마다 그때까지의 합 */
  curve(A, lo, to){ const N = 120, w = (to - lo) / N, c = new Array(N).fill(null); let s = 0; A.forEach(x => { s += x.R; c[Math.min(N - 1, Math.floor((x.t - lo) / w))] = s }); for(let i = 0, v = 0; i < N; i++) c[i] = v = c[i] == null ? v : c[i]; this.G = { c, lo, w };
    const mn = Math.min(0, ...c), mx = Math.max(0, ...c), h = mx - mn || 1, y = v => 6 + (mx - v) / h * 84, lab = v => `<span class="rl-y" style="top:${(y(v) / 96 * 100).toFixed(1)}%">${v ? sR(v, 0) : '0'}</span>`, L = [mx, mn].filter(v => Math.abs(y(v) - y(0)) > 14);
    return `<div class="rl-g" role="img" aria-label="누적 성적: ${dT(lo)}부터 ${dT(to - 1)}까지 ${sR(s)}, 가장 높을 때 ${sR(mx)}, 가장 낮을 때 ${sR(mn)}"><svg viewBox="0 0 320 96" preserveAspectRatio="none"><path class="z" d="M0 ${y(0).toFixed(1)}H320"/><path d="M0 ${y(0).toFixed(1)}${c.map((v, i) => `L${((i + 1) / N * 320).toFixed(1)} ${y(v).toFixed(1)}`).join('')}"/></svg>${lab(0)}${L.map(lab).join('')}<i class="rl-x" hidden></i><span class="rl-tip" hidden></span></div><div class="rl-ax dim"><span>${dT(lo)}</span><span>${dT(lo + (to - lo) / 2)}</span><span>${dT(to - 1)}</span></div>` }
};
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-rule]'); if(b){ e.stopPropagation(); H.show(b.dataset.rule) } });
LC.sigHist = H;
})();
