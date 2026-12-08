/* 오른쪽 창 "타점 알림": 내 지표들의 타점을 여러 코인에 한꺼번에 돌려, 봉이 마감될 때 새 타점이 나오면 알려요.
   지표마다 권장 시간봉이 있고, 그 시간봉의 봉이 새로 마감됐을 때만 다시 받아요 (5분봉 지표는 5분마다, 4시간봉 지표는 4시간마다).
   차트에 같은 지표를 켜 두었으면 그 설정을, 아니면 기본값을 써요. 사이트(탭)가 열려 있는 동안만 동작해요. */
(() => {
const { esc, store } = LC;
const COINS = ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'ADA', 'AVAX', 'LINK', 'BNB', 'LTC', 'SUI', 'NEAR', 'AAVE', 'UNI', 'TRX', 'BCH', 'ZEC', 'ENA', 'HYPE', 'INJ'].map(b => b + 'USDT');
const SEC = { '5m':300, '15m':900, '1h':3600, '4h':14400, '12h':43200, '1d':86400 };
const TFN = { '5m':'5분봉', '15m':'15분봉', '1h':'1시간봉', '4h':'4시간봉', '12h':'12시간봉', '1d':'일봉' };
/* 지표 · 권장 시간봉 · 기본 켬 */
const IND = [['ICT3', '5m', 1], ['WYK5', '15m', 1], ['OSB2', '15m', 1], ['BWJ', '1h', 1], ['BWS', '4h', 1], ['EWS', '4h', 1], ['EFADE', '1h', 1], ['TBREAK', '1d', 1], ['MKTB', '1h', 0]];
const nm = s => s.replace(/^1000/, '').replace(/USDT$/, '');
const short = k => { const D = LC.IND.DEFS[k]; return D ? D.label.replace(/\s*\(.*?\)\s*/g, ' ').replace(/\s+v[\d.]+.*$/, '').trim() : k };
const P = {
  id:'sigal', label:'타점 알림', icon:'<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  cfg: Object.assign({ alert:false, src:'base', on: Object.fromEntries(IND.map(x => [x[0], x[2]])), tf: Object.fromEntries(IND.map(x => [x[0], x[1]])) }, store.get('sigAl', {})),
  log: store.get('sigLog', []), seen: store.get('sigSeen', {}), at: {}, busy: false, prog: '',
  save(){ store.set('sigAl', this.cfg) },
  params(k){ const v = this.app && this.app.v, i = v && v.inds.find(x => x.key === k); return { ...LC.IND.DEFS[k].params, ...(i ? i.params : {}) } },
  coins(){ if(this.cfg.src !== 'my') return COINS; const L = LC.panels.find(x => x.id === 'list'), fav = (L && L.favs ? L.favs('futures') : store.get('favs_futures', [])).filter(s => s && /USDT$/.test(s) && !s.includes(':')); return fav.length ? [...new Set(fav)].slice(0, 30) : COINS },
  inds(){ return IND.map(x => x[0]).filter(k => LC.IND.DEFS[k] && this.cfg.on[k]) },
  mount(el, app){
    this.el = el; this.app = app;
    const chk = IND.filter(x => LC.IND.DEFS[x[0]]).map(([k]) => `<label class="chk" title="${esc(LC.IND.DEFS[k].label)}"><input type="checkbox" data-k="${k}" ${this.cfg.on[k] ? 'checked' : ''}>${esc(short(k))} <span class="dim">${TFN[this.cfg.tf[k]] || ''}</span></label>`).join('');
    el.innerHTML = `<div class="flow-ctl tb-ctl"><span class="seg"><button data-src="base">주요 20개</button><button data-src="my">내 목록</button></span>
        <label class="chk" title="사이트가 열려 있는 동안, 지표마다 권장 시간봉이 마감될 때 확인해서 새 타점을 소리와 함께 알려요"><input type="checkbox" data-c="alert" ${this.cfg.alert ? 'checked' : ''}>알림 켜기</label>
        <button class="hb" data-a="reload" title="켜 둔 지표를 지금 전부 다시 확인">지금 확인</button></div>
      <div class="flow-ctl sa-inds" style="flex-wrap:wrap;gap:4px 10px">${chk}</div>
      <div class="tb-head"></div><div class="feed tb-feed"></div>
      <details class="tb-foot muted"><summary>이 알림 읽는 법</summary>체크한 지표를 고른 코인들에 각 지표의 권장 시간봉(최근 1,000봉)으로 돌려요. 그 시간봉의 봉이 새로 마감되면(마감 20초 뒤) 다시 확인하고, 방금 마감된 봉에서 새 타점·체결·청산 같은 신호가 나오면 한 번씩 알려요. 차트에 같은 지표를 켜 두었으면 그 설정을 쓰고, 아니면 기본값을 써요. 사이트가 열려 있어야 하고, 탭이 백그라운드여도 동작하지만 브라우저가 탭을 재우면 늦을 수 있어요. 줄을 누르면 그 코인 차트에 지표가 켜져요.</details>`;
    const seg = () => el.querySelectorAll('[data-src]').forEach(b => b.classList.toggle('on', b.dataset.src === this.cfg.src)); seg();
    el.querySelector('.tb-ctl').onclick = e => { const b = e.target.closest('button'); if(!b) return; if(b.dataset.src && b.dataset.src !== this.cfg.src){ this.cfg.src = b.dataset.src; this.save(); seg(); this.at = {}; this.run(true) } else if(b.dataset.a === 'reload') this.run(true) };
    el.querySelector('.tb-ctl').onchange = e => { if(e.target.dataset.c === 'alert'){ this.cfg.alert = e.target.checked; this.save(); if(this.cfg.alert){ LC.toast && LC.toast('타점 알림을 켰어요. 사이트가 열려 있는 동안 봉이 마감될 때마다 확인해요', 'ok'); if(window.Notification && Notification.permission === 'default') try{ Notification.requestPermission() }catch(_){} this.run(false) } } };
    el.querySelector('.sa-inds').onchange = e => { const k = e.target.dataset.k; if(!k) return; this.cfg.on[k] = e.target.checked; this.save(); if(e.target.checked){ delete this.at[k]; this.run(false) } else this.render() };
    el.querySelector('.tb-feed').onclick = e => { const r = e.target.closest('[data-s]'); if(r) this.open(r.dataset.s, r.dataset.k) };
    setInterval(() => { if(this.cfg.alert || (!this.el.hidden && !this.app.asideHidden)) this.run(false) }, 30000);
    if(this.cfg.alert) setTimeout(() => this.run(false), 45000);
  },
  onShow(on){ if(on) this.render() },
  open(sym, k){ const v = this.app.active || this.app.v; if(!v) return; const tf = this.cfg.tf[k]; if(tf && v.tf !== tf) v.tf = tf; this.app.openSymbol(sym, 'futures'); this.app.syncHeader && this.app.syncHeader();
    setTimeout(() => { const w = this.app.v; if(w && k && !w.inds.some(i => i.key === k)) w.addInd(k) }, 900) },
  /* 지표 k의 시간봉이 새로 마감됐으면(마감 20초 뒤) 확인할 차례 */
  due(k, force){ if(force) return true; const s = SEC[this.cfg.tf[k]] || 3600, now = Date.now() / 1000, last = this.at[k] || 0; return Math.floor((now - 20) / s) > Math.floor((last - 20) / s) },
  async run(force){
    if(this.busy) return; const ks = this.inds().filter(k => this.due(k, force)); if(!ks.length) return; this.busy = true; const list = this.coins(); let done = 0, tot = ks.length * list.length; this.prog = `0 / ${tot}`; this.render();
    try{ for(const k of ks){ const D = LC.IND.DEFS[k], tf = this.cfg.tf[k], p = this.params(k), q = list.slice();
        const one = async () => { while(q.length){ const s = q.shift();
            try{ const r = await LC.getJSON(`${LC.EP.futures.rest}/klines?symbol=${s}&interval=${tf}&limit=1000`), c = r.map(x => ({ time: Math.floor(x[0] / 1000), open: +x[1], high: +x[2], low: +x[3], close: +x[4], volume: +x[5] }));
              if(c.length > 60){ const v = { market:'futures', sym: s, tf, prec: LC.autoPrec(c[c.length - 1].close), candles: c };
                let R = D.calc(c, p, {}, v); if(LC.IND.histPending){ await LC.IND.histPending(); R = D.calc(c, p, {}, v) }
                const a = D.alert ? D.alert(R, p, c) : null, lt = c[c.length - 2].time;
                if(a && a.t === lt) this.hit(k, s, tf, a) } }catch(e){}
            done++; this.prog = `${done} / ${tot}`; if(done % 5 === 0) this.status() } };
        await Promise.all(Array.from({ length: 4 }, one)); this.at[k] = Date.now() / 1000 }
    }catch(e){} finally{ this.busy = false; this.prog = ''; this.render() }
  },
  hit(k, s, tf, a){ const id = `${k}:${s}:${a.t}:${a.msg}`; if(this.seen[id]) return; this.seen[id] = 1;
    const row = { k, s, tf, t: a.t, up: !!a.up, msg: a.msg, at: Date.now() }; this.log.unshift(row); this.log = this.log.slice(0, 80); store.set('sigLog', this.log);
    const ks = Object.keys(this.seen); if(ks.length > 600) ks.slice(0, ks.length - 600).forEach(x => delete this.seen[x]); store.set('sigSeen', this.seen);
    if(this.cfg.alert && LC.bigAlert) LC.bigAlert({ tag:'타점 알림 · ' + short(k), title:`${nm(s)} ${a.up ? '롱 쪽' : '숏 쪽'} 신호`, sub:`${TFN[tf]} · ${a.msg}`, dir: a.up ? 'up' : 'down', dirText: a.up ? '▲ 롱' : '▼ 숏', tone: a.up ? 'up' : 'down', sym: s }) },
  status(){ const h = this.el && this.el.querySelector('.tb-st'); if(h) h.textContent = this.busy ? `확인 중 ${this.prog || ''}` : '' },
  render(){
    if(!this.el || this.el.hidden) return; const head = this.el.querySelector('.tb-head'), feed = this.el.querySelector('.tb-feed'), ks = this.inds();
    const nx = ks.map(k => { const s = SEC[this.cfg.tf[k]] || 3600, t = (Math.floor(Date.now() / 1000 / s) + 1) * s + 20; return t }), next = nx.length ? Math.min(...nx) : null;
    const hm = t => new Date(t * 1000).toLocaleTimeString('ko-KR', { timeZone:'Asia/Seoul', hour:'2-digit', minute:'2-digit', hour12:false });
    head.innerHTML = `<div class="tb-sum"><b>${this.cfg.alert ? '🔔 알림 켜짐' : '알림 꺼짐'} · 지표 ${ks.length}개 · 코인 ${this.coins().length}개</b> <span class="dim tb-st"></span></div>
      <div class="tb-mk"><span class="dim">${next ? `다음 확인 ${hm(next)}` : '체크한 지표가 없어요'}</span><span class="dim">최근 알림 ${this.log.length}개</span></div>`;
    feed.innerHTML = this.log.length ? this.log.map(r => `<div class="frow tb" data-s="${esc(r.s)}" data-k="${esc(r.k)}"><span><b>${esc(nm(r.s))}</b></span><span><b class="tb-t ${r.up ? 'sig' : 'rest'}">${r.up ? '▲' : '▼'} ${esc(short(r.k))}</b></span><span class="num dim">${hm(r.t)}</span><small class="dim tb-2">${esc(TFN[r.tf] || r.tf)} · ${esc(r.msg)}</small></div>`).join('')
      : `<div class="empty">${this.busy ? '코인들의 봉을 받아 확인하는 중이에요…' : '아직 나온 타점이 없어요. "알림 켜기"를 켜 두면 봉이 마감될 때마다 확인해요.'}</div>`;
    this.status();
  }
};
LC.panels.push(P); LC.sigAl = P;
})();
