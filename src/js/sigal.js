/* 오른쪽 창: 새 내 지표마다 칸 하나씩 (ICT · 와이코프 · 과매도 · 파동 · 스윙). 페이드·타점 스캐너처럼
   그 지표를 여러 코인의 권장 시간봉(최근 1,000봉)에 한꺼번에 돌려 최근 타점을 보여 주고, "새 타점 알림"을 켜면
   그 시간봉의 봉이 마감될 때마다(마감 20초 뒤) 확인해서 방금 마감된 봉의 새 타점을 한 번씩 알려요.
   차트에 같은 지표를 켜 두었으면 그 설정을, 아니면 기본값을 써요. 사이트가 열려 있는 동안만 동작해요. */
(() => {
const { esc, store } = LC;
const COINS = ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'ADA', 'AVAX', 'LINK', 'BNB', 'LTC', 'SUI', 'NEAR', 'AAVE', 'UNI', 'TRX', 'BCH', 'ZEC', 'ENA', 'HYPE', 'INJ'].map(b => b + 'USDT');
const SEC = { '5m':300, '15m':900, '1h':3600, '4h':14400, '1d':86400 };
const TFN = { '5m':'5분봉', '15m':'15분봉', '1h':'1시간봉', '4h':'4시간봉', '1d':'일봉' };
const nm = s => s.replace(/^1000/, '').replace(/USDT$/, '');
/* 선물 24시간 거래대금 상위 100개 (10분 보관, 모든 칸이 같이 씀) */
let TOP = { at: 0, list: null, pr: null };
const top100 = async () => { if(TOP.list && Date.now() - TOP.at < 6e5) return TOP.list; if(TOP.pr) return TOP.pr;
  TOP.pr = LC.getJSON(`${LC.EP.futures.rest}/ticker/24hr`).then(r => { const L = r.filter(x => /USDT$/.test(x.symbol) && +x.quoteVolume > 0 && (!x.closeTime || Date.now() - x.closeTime < 36e5)).sort((a, b) => b.quoteVolume - a.quoteVolume).slice(0, 100).map(x => x.symbol);
    if(L.length){ TOP = { at: Date.now(), list: L, pr: null } } else TOP.pr = null; return L.length ? L : COINS }).catch(() => { TOP.pr = null; return TOP.list || COINS });
  return TOP.pr };
/* 봉 보관: 코인·시간봉마다 한 번 1,000봉을 받고, 다음부터는 그 뒤에 새로 생긴 봉만 받아 붙여요 (같은 시간봉 칸끼리 같이 써요) */
const KC = {};
const kl = async (s, tf) => { const k = s + '|' + tf, o = KC[k], sec = SEC[tf], now = Date.now() / 1000;
  const toC = r => r.map(x => ({ time: Math.floor(x[0] / 1000), open: +x[1], high: +x[2], low: +x[3], close: +x[4], volume: +x[5] }));
  if(o && o.c.length > 60){ const miss = Math.ceil((now - o.c[o.c.length - 1].time) / sec) + 2;
    if(miss < 400){ const n = await LC.getJSON(`${LC.EP.futures.rest}/klines?symbol=${s}&interval=${tf}&limit=${Math.max(3, miss)}`), add = toC(n);
      if(add.length && add[0].time <= o.c[o.c.length - 1].time){ const t0 = add[0].time, c = o.c.filter(x => x.time < t0).concat(add).slice(-1000); KC[k] = { c }; return c } } }
  const c = toC(await LC.getJSON(`${LC.EP.futures.rest}/klines?symbol=${s}&interval=${tf}&limit=1000`)); KC[k] = { c }; return c };
const tick = () => new Promise(r => setTimeout(r, 0));
const hm = t => new Date(t * 1000).toLocaleString('ko-KR', { timeZone:'Asia/Seoul', month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit', hour12:false });

const make = ({ id, key, rail, tf, recent, icon, note }) => {
  const SK = 'sc_' + id;
  const P = {
    id, icon, rail,
    cfg: Object.assign({ alert:false, src:'base', recent, sort:'new', only:false }, store.get(SK, {})), rows: null, at: 0, busy: false, prog: '', seen: store.get(SK + 'Seen', {}),
    save(){ store.set(SK, this.cfg) },
    def(){ return LC.IND.DEFS[key] },
    params(){ const v = this.app && this.app.v, i = v && v.inds.find(x => x.key === key); return { ...this.def().params, ...(i ? i.params : {}) } },
    async coins(){ if(this.cfg.src === 'top') return top100(); if(this.cfg.src !== 'my') return COINS; const L = LC.panels.find(x => x.id === 'list'), fav = (L && L.favs ? L.favs('futures') : store.get('favs_futures', [])).filter(s => s && /USDT$/.test(s) && !s.includes(':')); return fav.length ? [...new Set(fav)].slice(0, 30) : COINS },
    mount(el, app){
      this.el = el; this.app = app;
      el.innerHTML = `<div class="flow-ctl tb-ctl"><span class="seg"><button data-src="base">주요 20개</button><button data-src="top">거래량 100</button><button data-src="my">내 목록</button></span>
          <label class="chk" title="사이트가 열려 있는 동안 ${TFN[tf]}이 마감될 때마다 확인해서, 새로 나온 타점을 소리와 함께 알려요"><input type="checkbox" data-c="alert" ${this.cfg.alert ? 'checked' : ''}>새 타점 알림</label>
          <button class="hb" data-a="reload" title="지금 다시 받기">새로고침</button></div>
        <div class="flow-ctl tb-sort"><span class="dim">정렬</span><span class="seg"><button data-o="new" title="방금 나온 신호부터">최근</button><button data-o="long" title="롱 신호 먼저, 그 안에서 최근 순">롱</button><button data-o="short" title="숏 신호 먼저, 그 안에서 최근 순">숏</button><button data-o="vol" title="주요 20개·거래량 순위·내 목록 순서 그대로">목록순</button></span><label class="chk"><input type="checkbox" data-c="only" ${this.cfg.only ? 'checked' : ''}>신호만</label></div><div class="tb-head"></div><div class="feed tb-feed"></div>
        <details class="tb-foot muted"><summary>이 표 읽는 법</summary>"${esc(this.def().label)}"을 각 코인의 ${TFN[tf]}(최근 1,000봉)에 그대로 돌린 결과예요. "최근 타점"은 ${recent}봉 안에 나온 마지막 타점이고, 마지막 봉은 아직 진행 중이라 빼고 봐요. ${note} 차트에 이 지표를 켜 두었으면 그 설정으로 계산해요. 줄을 누르면 그 코인 ${TFN[tf]} 차트에 지표가 켜져요.</details>`;
      const seg = () => { el.querySelectorAll('[data-src]').forEach(b => b.classList.toggle('on', b.dataset.src === this.cfg.src)); el.querySelectorAll('[data-o]').forEach(b => b.classList.toggle('on', b.dataset.o === this.cfg.sort)) }; seg();
      el.querySelector('.tb-sort').onclick = e => { const b = e.target.closest('[data-o]'); if(!b) return; this.cfg.sort = b.dataset.o; this.save(); seg(); this.render() };
      el.querySelector('.tb-sort').onchange = e => { if(e.target.dataset.c === 'only'){ this.cfg.only = e.target.checked; this.save(); this.render() } };
      el.querySelector('.tb-ctl').onclick = e => { const b = e.target.closest('button'); if(!b) return; if(b.dataset.src && b.dataset.src !== this.cfg.src){ this.cfg.src = b.dataset.src; this.save(); seg(); this.rows = null; this.load(true) } else if(b.dataset.a === 'reload') this.load(true) };
      el.querySelector('.tb-ctl').onchange = e => { if(e.target.dataset.c !== 'alert') return; this.cfg.alert = e.target.checked; this.save();
        if(this.cfg.alert){ LC.toast && LC.toast(`${this.def().label} 타점 알림을 켰어요. 사이트가 열려 있는 동안 ${TFN[tf]}이 마감될 때마다 확인해요`, 'ok'); if(window.Notification && Notification.permission === 'default') try{ Notification.requestPermission() }catch(_){} this.load(false) } };
      el.querySelector('.tb-feed').onclick = e => { const r = e.target.closest('[data-s]'); if(r) this.open(r.dataset.s) };
      setInterval(() => { const open = !this.el.hidden && !this.app.asideHidden; if((open || this.cfg.alert) && this.due()) this.load(false); else if(open && !document.hidden && Date.now() - this.at > 6e5) this.load(false) }, 30000);
      if(this.cfg.alert) setTimeout(() => this.load(false), 40000 + Math.random() * 20000);
    },
    onShow(on){ if(on){ this.render(); if(!this.rows || Date.now() - this.at > 6e5) this.load(false) } },
    open(sym){ const v = this.app.active || this.app.v; if(!v) return; if(v.tf !== tf) v.tf = tf; this.app.openSymbol(sym, 'futures'); this.app.syncHeader && this.app.syncHeader();
      setTimeout(() => { const w = this.app.v; if(w && !w.inds.some(i => i.key === key)) w.addInd(key) }, 900) },
    /* 시간봉이 새로 마감됐으면(마감 20초 뒤) 확인할 차례 */
    due(){ const s = SEC[tf], now = Date.now() / 1000, last = this.at / 1000; return Math.floor((now - 20) / s) > Math.floor((last - 20) / s) },
    async load(force){
      if(this.busy){ if(force) this.again = true; return } if(!force && this.rows && Date.now() - this.at < 6e4) return; const D = this.def(); if(!D) return;
      this.busy = true; const src = this.cfg.src, p = this.params(), list = await this.coins(), out = [], q = list.slice(); let done = 0; this.prog = `0 / ${list.length}`; this.render();
      try{ const one = async () => { while(q.length){ const s = q.shift(); let row = { s, err: true };
            try{ const c = await kl(s, tf);
              if(c.length > 60){ const v = { market:'futures', sym: s, tf, prec: LC.autoPrec(c[c.length - 1].close), candles: c };
                let R = D.calc(c, p, {}, v); if(LC.IND.histBusy && LC.IND.histBusy()){ await LC.IND.histPending(); R = D.calc(c, p, {}, v) } await tick();
                const sg = R._sig || [], last = c.length - 1; let k = -1; for(let j = last - 1; j >= Math.max(0, last - 1 - this.cfg.recent); j--) if(sg[j]){ k = j; break }
                const a = D.alert ? D.alert(R, p, c) : null, ev = a && a.t === c[last - 1].time ? a : null;
                row = { s, close: c[last].close, sig: k >= 0 ? { d: sg[k] > 0 ? 1 : -1, age: last - k, t: c[k].time, px: c[k].close } : null, ev } } }catch(e){}
            out.push(row); done++; this.prog = `${done} / ${list.length}`; if(this.cfg.src === src && (!this.rows || this.part)){ this.part = true; this.rows = list.map(x => out.find(y => y.s === x)).filter(Boolean); if(done % 4 === 0 || done === list.length) this.render() } else if(done % 5 === 0) this.status() } };
        await Promise.all(Array.from({ length: list.length > 40 ? 8 : 5 }, one));
        if(this.cfg.src === src){ this.part = false; this.rows = list.map(s => out.find(x => x.s === s)).filter(Boolean); this.at = Date.now(); this.notify() }
      }catch(e){} finally{ this.busy = false; this.prog = ''; this.render(); if(this.again){ this.again = false; setTimeout(() => this.load(true), 50) } }
    },
    /* 방금 마감된 봉의 타점만 한 번씩 */
    notify(){ if(!this.cfg.alert || !this.rows) return; let ch = false;
      this.rows.forEach(r => { const x = r.sig; if(!x || x.age > 1) return; const id = r.s + ':' + x.t + ':' + x.d; if(this.seen[id]) return; this.seen[id] = 1; ch = true; const L = x.d > 0;
        LC.bigAlert && LC.bigAlert({ tag: rail + ' 타점 알림', title: `${nm(r.s)} ${L ? '롱' : '숏'} 타점`, sub: `${TFN[tf]} · ${r.ev ? r.ev.msg : '종가 ' + LC.fmtPx(x.px)}`, dir: L ? 'up' : 'down', dirText: L ? '▲ 롱' : '▼ 숏', tone: L ? 'up' : 'down', sym: r.s }) });
      if(ch){ const k = Object.keys(this.seen); if(k.length > 300) k.slice(0, k.length - 300).forEach(x => delete this.seen[x]); store.set(SK + 'Seen', this.seen) } },
    status(){ const h = this.el && this.el.querySelector('.tb-st'); if(h) h.textContent = this.busy ? `불러오는 중 ${this.prog || ''}` : this.at ? `${Math.max(0, Math.round((Date.now() - this.at) / 60000))}분 전 확인` : '' },
    render(){
      if(!this.el || this.el.hidden) return; const head = this.el.querySelector('.tb-head'), feed = this.el.querySelector('.tb-feed'), ttl = esc(this.def().label);
      if(!this.rows){ head.innerHTML = `<div class="tb-sum"><b>${ttl}</b> <span class="dim tb-st"></span></div>`; feed.innerHTML = `<div class="empty">${this.busy ? `코인들의 ${TFN[tf]}을 받는 중이에요…` : '아직 받지 않았어요. 새로고침을 눌러 주세요.'}</div>`; this.status(); return }
      const rows = this.rows, nS = rows.filter(r => r.sig).length;
      head.innerHTML = `<div class="tb-sum"><b>${rows.length}개 코인: 최근 타점 ${nS}</b> <span class="dim tb-st"></span></div>
        <div class="tb-mk"><span class="${this.cfg.alert ? 'up' : 'dim'}">${this.cfg.alert ? '🔔 새 타점 알림 켜짐' : '알림 꺼짐'}</span><span class="dim">${TFN[tf]} · ${this.cfg.recent}봉 안</span></div>`;
      const o = this.cfg.sort, ix = new Map(rows.map((r, i) => [r.s, i])), dd = r => !r.sig ? 2 : o === 'long' ? (r.sig.d > 0 ? 0 : 1) : o === 'short' ? (r.sig.d < 0 ? 0 : 1) : 0,
        sc = r => r.err ? 9 : r.sig ? 0 : 2, age = r => r.sig ? r.sig.age : 1e9;
      let list = rows.slice().sort(o === 'vol' ? (a, b) => sc(a) - sc(b) || ix.get(a.s) - ix.get(b.s) : (a, b) => sc(a) - sc(b) || dd(a) - dd(b) || age(a) - age(b) || ix.get(a.s) - ix.get(b.s));
      if(this.cfg.only) list = list.filter(r => r.sig);
      if(!list.length){ feed.innerHTML = `<div class="empty">${this.busy ? '받는 중이에요…' : `${this.cfg.recent}봉 안에 나온 타점이 없어요.`}</div>`; this.status(); return }
      feed.innerHTML = list.map(r => { let tag, val, sub;
        if(r.err){ tag = '<span class="dim">자료 없음</span>'; val = ''; sub = '이 코인의 봉을 받지 못했어요' }
        else if(r.sig){ const x = r.sig, L = x.d > 0; tag = `<b class="tb-t ${L ? 'sig' : 'rest'}">${L ? '▲ 롱' : '▼ 숏'}</b>`; val = `<span class="dim">${x.age}봉 전</span>`; sub = `${hm(x.t)} · 그 봉 종가 ${LC.fmtPx(x.px)} · 지금 ${LC.fmtPx(r.close)}${r.ev && x.age === 1 ? ' · ' + esc(r.ev.msg) : ''}` }
        else { tag = '<span class="tb-t wait">없음</span>'; val = ''; sub = `지금 ${LC.fmtPx(r.close)}` }
        return `<div class="frow tb" data-s="${esc(r.s)}"><span><b>${esc(nm(r.s))}</b></span><span>${tag}</span><span class="num">${val}</span><small class="dim tb-2">${sub}</small></div>` }).join('');
      this.status();
    }
  };
  Object.defineProperty(P, 'label', { enumerable: true, get(){ const D = LC.IND.DEFS[key]; return (D ? D.label.replace(/\s*v[\d.]+.*$/, '') : rail) + ' 스캐너' } });
  LC.panels.push(P); return P;
};
const I = d => `<path d="${d}"/>`;
LC.sigScan = {
  ict: make({ id:'sc_ict', key:'ICT3', rail:'ICT', tf:'5m', recent:24, icon: I('M3 12h4l3-7 4 14 3-7h4'), note:'타점 = FVG/OB 지정가 체결. 킬존·상위 방향 조건은 지표 설정 그대로예요.' }),
  wyk: make({ id:'sc_wyk', key:'WYK5', rail:'와이코프', tf:'15m', recent:24, icon: I('M3 7h18M3 17h18M7 17l3-12 3 8 2-4'), note:'타점 = Spring·UTAD 뒤 되돌림 지정가 체결. 기본으로 한국 20~02시에만 체결돼요.' }),
  osb: make({ id:'sc_osb', key:'OSB2', rail:'과매도', tf:'15m', recent:12, icon: I('M4 4v16h16M7 9l4 6 3-3 5 6'), note:'타점 = 이중 과매도 반등 · BB 회귀 · 스토퍼 · 다이버전스 중 하나. 원본 검증에서 효과가 보인 건 이중 과매도 반등뿐이에요.' }),
  bwj: make({ id:'sc_bwj', key:'BWJ', rail:'파동', tf:'1h', recent:12, icon: I('M3 16l4-8 4 5 4-9 6 10'), note:'타점 = 파동 후보 진입(E·A·B·C·D 셋업). 자동 매매 신호가 아니라 후보 자리예요.' }),
  bss: make({ id:'sc_bss', key:'BSFS', rail:'스윕숏', tf:'15m', recent:12, icon: I('M3 6h18M3 14h18M6 14l3 5 3-9 3 8 3-4'), note:'타점 = 박스 하단 스윕 뒤 복귀 실패 숏(봉 마감 진입). 하락장 데이터 위주로 검증된 설정이라 상승장에선 조심하세요.' }),
  bws: make({ id:'sc_bws', key:'BWS', rail:'스윙', tf:'4h', recent:6, icon: I('M3 18c4-10 8-10 12 0s5-8 6-8'), note:'타점 = 파동 스윙 진입. 넓은 손절과 추적 손절을 쓰는 4시간봉 스윙이에요.' })
};
})();
