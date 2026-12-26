// Офлайн-оболочка. Файлы приложения лежат в кэше, поэтому оно открывается мгновенно и без сети; музыка — в IndexedDB (src/db.ts).
const CACHE = 'fermata-__VERSION__';
const MEDIA = 'fermata-media'; // обложки коллекции и иконки, которые уже открывали
const INBOX = 'fermata-inbox'; // файлы, которыми поделились с приложением
const FILES = /*PRECACHE*/[];
const MAIN = '__MAIN__';

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const all = await Promise.all(FILES.map(async (f) => [f, await fetch(f, { cache: f.includes('assets/') ? 'default' : 'reload' })]));
    if (all.some(([, r]) => !r.ok)) throw new Error('Сборка загрузилась не полностью');
    // Страница должна ссылаться на код этой же сборки: иначе оставляем прежнюю рабочую версию.
    if (!(await all[0][1].clone().text()).includes(MAIN)) throw new Error('Страница от другой сборки');
    await Promise.all(all.map(([f, r]) => cache.put(f, r)));
  })());
});
self.addEventListener('message', (e) => { if (e.data === 'skip') self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('fermata-') && ![CACHE, MEDIA, INBOX].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/** «Поделиться» → «Фермата» на Android: складываем файлы и открываем приложение, оно их добавит. */
async function receive(request) {
  const box = await caches.open(INBOX);
  const files = (await request.formData()).getAll('audio');
  await Promise.all(files.map((f, i) => box.put(`./inbox/${Date.now()}-${i}`, new Response(f, { headers: { 'x-name': encodeURIComponent(f.name), 'content-type': f.type } }))));
  return Response.redirect('./', 303);
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  if (e.request.method === 'POST' && url.pathname.endsWith('/share')) return e.respondWith(receive(e.request));
  if (e.request.method !== 'GET') return;
  if (e.request.mode === 'navigate') return e.respondWith(caches.match('./', { cacheName: CACHE }).then((hit) => hit ?? fetch(e.request)));
  e.respondWith((async () => {
    const hit = await caches.match(e.request);
    if (hit) return hit;
    const res = await fetch(e.request);
    if (res.ok && /\/(covers|icons)\//.test(url.pathname)) (await caches.open(MEDIA)).put(e.request, res.clone());
    return res;
  })());
});
