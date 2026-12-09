/* 우호: 서비스 워커. 시세·뉴스 같은 데이터는 절대 저장하지 않고 늘 인터넷에서 받아요.
   저장하는 건 사이트 자체 파일(?v=해시가 붙은 js·css·lib)뿐이에요. 내용이 바뀌면 주소가 바뀌니 낡은 파일이 나올 일이 없어요. */
const CACHE = 'wuho-37b758f2d8';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('wuho-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if(r.method === 'GET' && u.origin === location.origin && u.searchParams.has('v') && /\/(js|css|lib)\//.test(u.pathname)){
    e.respondWith(caches.open(CACHE).then(c => c.match(r).then(hit => hit || fetch(r).then(res => { if(res.ok) c.put(r, res.clone()); return res })))); return }
  if(r.mode !== 'navigate') return;
  e.respondWith(fetch(r).catch(() => new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="background:#0b0c0f;color:#e6e8ec;font-family:system-ui;display:grid;place-items:center;height:100vh;margin:0"><p>인터넷 연결이 없어요. 연결되면 다시 열어 주세요.</p>', { headers:{ 'Content-Type':'text/html; charset=utf-8' } })));
});
