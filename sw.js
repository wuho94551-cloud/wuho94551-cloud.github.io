/* 우호: 서비스 워커. 시세·뉴스 같은 데이터는 절대 저장하지 않고 늘 인터넷에서 받아요.
   저장하는 건 사이트 자체 파일(?v=해시가 붙은 js·css·lib)뿐이에요. 내용이 바뀌면 주소가 바뀌니 낡은 파일이 나올 일이 없어요. */
const CACHE = 'wuho-d07741f85a';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('wuho-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if(r.method === 'GET' && u.origin === location.origin && u.searchParams.has('v') && /\/(js|css|lib)\//.test(u.pathname)){
    e.respondWith(caches.open(CACHE).then(c => c.match(r).then(hit => hit || fetch(r).then(res => { if(res.ok) c.put(r, res.clone()); return res })))); return }
  if(r.mode !== 'navigate') return;
  e.respondWith(fetch(r).catch(() => new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="background:#0b0c0f;color:#e6e8ec;font-family:system-ui;display:grid;place-items:center;height:100vh;margin:0"><p>인터넷 연결이 없어요. 연결되면 다시 열어 주세요.</p>', { headers:{ 'Content-Type':'text/html; charset=utf-8' } })));
});
/* 웹 푸시: 내 서버(v1.8)가 보낸 알림을 띄워요. 글은 서버가 이 기기 키로 잠가 보내서 브라우저가 풀어 줘요 */
self.addEventListener('push', e => {
  let d = {}; try{ d = e.data ? e.data.json() : {} }catch(x){ d = { title: e.data ? e.data.text() : '' } }
  e.waitUntil(self.registration.showNotification(d.title || '우호 알림', { body: d.body || '', icon: 'icon-192.png', badge: 'icon-192.png', tag: d.tag || '', renotify: !!d.tag, data: { url: d.url || './' } }));
});
/* 알림을 누르면: 사이트 주소면 열려 있는 차트 창으로 보내 그 종목을 열고(없으면 새 창), 기사 같은 바깥 주소는 새 창으로 */
const noteOpen = raw => { const url = new URL(raw || './', self.registration.scope).href, mine = new URL(url).origin === location.origin;
  return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    const c = mine && cs.find(c => { const u = new URL(c.url); return u.origin === location.origin && !/(scalp|news)(\.html)?$/.test(u.pathname) });
    if(c){ c.postMessage({ type: 'open', url }); return c.focus ? c.focus() : c }
    return self.clients.openWindow(url);
  }) };
self.addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil(noteOpen(e.notification.data && e.notification.data.url)) });
