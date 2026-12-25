/* 밤 신호 모아 두기: 정한 시간(한국 시간, 처음 값은 23시부터 8시까지)에 난 신호 알림은 소리와 팝업 없이 기록에만 남기고(js/util.js의 bigAlert), 끝나는 시각에 "밤사이 새 신호 N개"로 한 번만 알려요.
   그때 가격으로 아직 들어갈 수 있는지, 이미 끝났는지도 같이 적어요. 가격 알림 · "내가 든 것" · 급등락 같은 시장 알림은 밤에도 그대로 울려요.
   서버(v2.4부터)에도 같은 시간을 적어 둬서 휴대폰 알림과 텔레그램도 아침에 한 통으로 와요 (worker/wuho-api.js 16번. 지금 어떤지 보는 규칙이 같은지는 시험이 봐요) */
(() => {
const { store } = LC, HR = 36e5, K9 = 9 * HR, DAY = 24 * HR, NEAR = .3, LATE = 6 * HR;   /* NEAR = 진입가에서 손절 폭의 몇 배 안이면 아직 들어갈 만한지 ("지금" 탭과 같아요). LATE = 끝나고 이만큼 지난 뒤에 사이트를 열었으면 알리지 않아요 */
const nm = s => s.replace(/^1000/, '').replace(/USDT$/, ''), sR = v => Math.abs(v) < .05 ? '0R' : `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}R`, J = JSON.stringify;
const FIN = { tp:'목표', sl:'손절', none:'체결 안 됨', time:'기한 끝', rule:'정리' };
const N = LC.night = {
  cfg(){ const c = store.get('alertNight', null) || {}, h = (v, d) => Number.isInteger(v) && v >= 0 && v < 24 ? v : d; return { on: !!c.on, a: h(c.a, 23), b: h(c.b, 8) } },
  /* 지금이 모아 두는 시간인지 */
  is(t = Date.now()){ const { on, a, b } = this.cfg(), h = new Date(t + K9).getUTCHours(); return on && (a < b ? h >= a && h < b : a > b && (h >= a || h < b)) },
  /* 가장 최근에 끝난 밤의 [시작, 끝] */
  last(t = Date.now()){ const { a, b } = this.cfg(); let e = Math.floor((t + K9) / DAY) * DAY - K9 + b * HR; if(e > t) e -= DAY; return [e - ((b - a + 24) % 24) * HR, e] },
  /* nightAt = 여기까지는 이미 알렸어요 (끝난 밤을 알린 때, 또는 이 기능을 켠 때) */
  put(o){ const c = this.cfg(); if(o.on && !c.on) store.set('nightAt', Date.now()); store.set('alertNight', { ...c, ...o }) },
  set(o){ this.put(o); const R = LC.srv && LC.srv.remote; if(R && R.opt) store.set('srvQh', R.opt.qh || 0); this.sync() },
  /* ── 서버와 맞추기 ── 여기서 바꾼 것은 서버에 적고, 봇 명령(/qh)이나 다른 기기가 서버 쪽을 바꿨으면 그것을 따라요. srvQh = 마지막으로 본 서버 값 */
  async sync(){ const S = LC.srv, O = S && S.remote && S.remote.opt; if(!O || this.busy || !S.code || !S.atLeast(2.4)) return; const c = this.cfg(), me = c.on && c.a !== c.b ? [c.a, c.b] : 0, sv = O.qh || 0;
    if(J(sv) !== J(store.get('srvQh', 0))){ store.set('srvQh', sv); if(J(sv) !== J(me)) this.put(sv ? { on: true, a: sv[0], b: sv[1] } : { on: false }); return } if(J(me) === J(sv)) return;
    this.busy = true; try{ const d = await S.api('/opt/' + S.code, { method: 'PUT', body: { ...O, qh: me } }); if(d && d.opt){ S.remote.opt = d.opt; store.set('srvQh', d.opt.qh || 0) } }catch(e){} finally{ this.busy = false } },
  /* ── 신호 하나를 아침 글에 쓸 모양으로 ── x = 울린 신호 기록(js/siglog.js), nm 스캐너와 규칙 이름, tp 처음 닿을 목표(나눠 익절하면 절반을 정리하는 가격), n 근거 수, p 오늘 볼 신호, o 반대 신호 있음 */
  one(x){ const s = LC.nowSig.SRC.find(y => y.id === x.src), r = LC.evid.OUT.has(x.src) ? null : LC.evid.of(x.s, { src: x.src, tf: x.tf, d: x.d, t: x.t, nm: x.f }), f = x.f ? x.src === 'ews' ? ' ' + x.f[0] : /^sc_(u|alz)/.test(x.src) ? ' ' + x.f : '' : '';
    return { src: x.src, tf: x.tf, s: x.s, d: x.d, e: x.e, sl: x.sl, tp: x.h1 || x.tp, lim: x.lim, cx: x.cx, t: x.t, at: x.at, z: x.z, nm: (s ? s.n : x.src) + f, n: r ? r.same.length + 1 : 0, ...(r && r.pick ? { p: 1 } : {}), ...(r && r.opp.length ? { o: 1 } : {}) } },
  /* 휴대폰으로 보내는 글에 담긴 새 신호들 (서버가 모아 두었다가 아침 글을 만들 때 써요). L = [{ s, src, tf, d, t }] */
  forSrv(L){ const A = LC.sigLog ? LC.sigLog.all() : []; return L.map(g => A.find(x => x.src === g.src && x.s === g.s && x.d === (g.d > 0 ? 1 : -1) && x.t === g.t && !x.ref)).filter(Boolean).map(x => { const { z, ...o } = this.one(x); return o }) },
  /* 지금 어떤지. c = 신호가 확정된 때부터의 15분봉. 끝났으면 채점 결과 그대로(절반 익절에 닿은 것도 새로 들어가기엔 늦어서 끝난 것으로 쳐요), 지정가가 아직이면 wait, 살아 있으면 진입가 근처(near)인지 멀어졌는지(far), 봉을 못 받았으면 '' */
  state(x, c){ if(x.z) return { k: x.z.k }; const z = c && c.length ? LC.sigLog.grade(x.h1 ? { ...x, h1: undefined, tp: x.h1 } : x, c) : undefined; if(z) return { k: z.k }; if(z === undefined) return { k:'' };
    const px = c[c.length - 1].close, r = (px - x.e) * x.d / Math.abs(x.e - x.sl); return { k: x.lim && !c.some(b => b.time >= x.at && (x.d > 0 ? b.low <= x.e : b.high >= x.e)) ? 'wait' : Math.abs(r) <= NEAR ? 'near' : 'far', px, r } },
  /* a ~ b(ms)에 확정돼 울린 신호 모두와 지금 상태. 오늘 볼 신호, 근거가 많은 것, 새것 순서 */
  async list(a, b){ const L = LC.sigLog.all().filter(x => !x.ref && x.at * 1000 >= a && x.at * 1000 < b), S = [...new Set(L.filter(x => !x.z).map(x => x.s))], K = {}, now = Date.now() / 1000;
    for(let i = 0; i < S.length; i += 5) await Promise.all(S.slice(i, i + 5).map(async s => { const at = Math.min(...L.filter(x => x.s === s).map(x => x.at)); try{ K[s] = await LC.bars('futures', s, '15m', Math.max(3, Math.min(500, Math.ceil((now - at) / 900) + 2))) }catch(e){} }));
    return L.map(x => ({ ...this.one(x), now: this.state(x, K[x.s]) })).sort((x, y) => (y.p || 0) - (x.p || 0) || y.n - x.n || y.at - x.at) },
  /* 밤에 소리 없이 적어 둔 알림 */
  held(a, b){ return store.get('alertLog', []).filter(l => l.q && l.t >= a && l.t < b) },
  line(x){ const p = LC.fmtPx, w = x.now, h = `${x.p ? '⭐ ' : ''}${nm(x.s)} ${x.d > 0 ? '롱' : '숏'} ${x.nm}${x.o ? ' (반대 신호 있음)' : x.n > 1 ? ` (근거 ${x.n})` : ''}`; return `${h} · ${x.lim ? '지정가' : '진입'} ${p(x.e)} · 손절 ${p(x.sl)}${w.k === 'wait' ? ' · 아직 체결 안 됨' : w.k ? ` · 지금 ${sR(w.r)}` : ''}` },
  /* ── 아침 ── 밤이 끝났고 아직 알리지 않았으면 한 번. 다른 창이 떠 있으면 닫힌 뒤에 */
  async morning(){ const t = Date.now(); if(this.run || !this.cfg().on || this.is(t)) return; const [a0, b] = this.last(t), was = store.get('nightAt', 0), a = Math.max(a0, was); if(was >= b) return; if(t - b > LATE) return store.set('nightAt', b); if(document.querySelector('.modal-bg')) return;
    this.run = true; try{ await LC.sigLog.fromSrv(true); const L = await this.list(a, b), H = this.held(a, b); if(store.get('nightAt', 0) >= b) return; store.set('nightAt', b); if(!L.length && !H.length) return;
      const of = k => L.filter(x => x.now.k === k), near = of('near'), wait = of('wait'), far = of('far'), un = of(''), fin = L.filter(x => FIN[x.now.k]), sub = [[near, '아직 진입가 근처'], [wait, '지정가 대기'], [far, '진입가에서 멀어짐'], [fin, '이미 끝남'], [un, '가격을 못 받음']].filter(x => x[0].length).map(x => `${x[1]} ${x[0].length}개`).join(' · ');
      const rows = [...near, ...wait, ...far, ...un].map(x => this.line(x)), full = [...rows, ...(fin.length ? ['끝난 것: ' + fin.map(x => `${nm(x.s)} ${x.d > 0 ? '롱' : '숏'} ${x.nm} ${FIN[x.now.k]}`).join(', ')] : []), ...(L.length ? [] : H.map(l => `${l.title}${l.sub ? ' · ' + l.sub : ''}`))], n = H.length;
      LC.bigAlert({ tag:'밤사이 신호 알림', title: L.length ? `밤사이 새 신호 ${L.length}개` : `밤사이 신호 소식 ${n}개`, sub: sub || '새로 들어갈 신호는 없었어요', list: full.length > 8 ? [...full.slice(0, 7), `외 ${full.length - 7}줄은 알림 기록에 있어요`] : full, full, tone:'alert', ms: LC.app.isPhone ? 2e4 : 6e4, go: () => LC.app.openScan('sc_now') }) }catch(e){} finally{ this.run = false } },
  /* 다른 곳(브리핑)에서 이미 보여 줬을 때 */
  done(b){ if(store.get('nightAt', 0) < b) store.set('nightAt', b) },
  start(){ setTimeout(() => this.morning(), 2e4); setInterval(() => this.morning(), 3e4) }
};
N.start();
})();
