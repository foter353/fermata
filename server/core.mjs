// Общая логика API: её используют Node-сервер, dev-сервер Vite и функции Vercel (папка api/).
// Секреты живут только здесь, в process.env, и никогда не отправляются клиенту.

const DEEZER_PATHS =
  /^(search(\/(album|artist))?|track\/\d+|album\/\d+|artist\/\d+(\/(top|albums|related|radio))?|chart\/\d+\/(tracks|albums|artists)|editorial\/\d+\/selection)$/;
const DEEZER_PARAMS = new Set(['q', 'limit', 'index', 'order']);
const JAMENDO_PATHS = /^(tracks|albums|artists|albums\/tracks|artists\/tracks|artists\/albums)$/;
const JAMENDO_PARAMS = new Set([
  'id', 'search', 'namesearch', 'limit', 'offset', 'order', 'audioformat', 'audiodlformat', 'tags', 'include', 'artist_id', 'album_id', 'imagesize',
]);

const TTL = 10 * 60_000;
const cache = new Map();

const json = (body, status = 200, extra = {}) =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...extra },
  });

async function forward(url, cacheable = true) {
  const hit = cache.get(url);
  if (hit && hit.until > Date.now()) return json(hit.body, 200, { 'cache-control': 'public, max-age=300' });
  let res;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(12_000), headers: { accept: 'application/json' } });
  } catch {
    return json({ error: { message: 'Источник не отвечает' } }, 504);
  }
  if (!res.ok) return json({ error: { message: `Источник ответил ${res.status}` } }, 502);
  const body = await res.text();
  const failed = /^\s*\{"error"/.test(body);
  if (cacheable && !failed) {
    if (cache.size > 500) cache.delete(cache.keys().next().value);
    cache.set(url, { body, until: Date.now() + TTL });
  }
  return json(body, 200, { 'cache-control': cacheable && !failed ? 'public, max-age=300' : 'no-store' });
}

function build(base, path, params, allowed) {
  const url = new URL(base + path);
  for (const [k, v] of params) if (allowed.has(k)) url.searchParams.set(k, v.slice(0, 300));
  return url;
}

export function config() {
  return json({ deezer: true, jamendo: Boolean(process.env.JAMENDO_CLIENT_ID) }, 200, { 'cache-control': 'no-store' });
}

export function deezer(request) {
  const { searchParams } = new URL(request.url, 'http://local');
  const path = searchParams.get('path') ?? '';
  if (!DEEZER_PATHS.test(path)) return json({ error: { message: 'Недопустимый путь' } }, 400);
  // У ссылок на фрагменты ограничен срок действия, поэтому карточку трека не кэшируем.
  return forward(build('https://api.deezer.com/', path, searchParams, DEEZER_PARAMS).href, !path.startsWith('track/'));
}

export function jamendo(request) {
  const key = process.env.JAMENDO_CLIENT_ID;
  if (!key) return json({ error: { message: 'Jamendo не подключён' } }, 503);
  const { searchParams } = new URL(request.url, 'http://local');
  const path = searchParams.get('path') ?? '';
  if (!JAMENDO_PATHS.test(path)) return json({ error: { message: 'Недопустимый путь' } }, 400);
  const url = build('https://api.jamendo.com/v3.0/', path + '/', searchParams, JAMENDO_PARAMS);
  url.searchParams.set('client_id', key);
  url.searchParams.set('format', 'json');
  return forward(url.href);
}

const routes = { '/api/config': config, '/api/deezer': deezer, '/api/jamendo': jamendo };

/** Возвращает Response или null, если путь не относится к API. */
export async function handleApi(request) {
  const { pathname } = new URL(request.url, 'http://local');
  if (!pathname.startsWith('/api/')) return null;
  const route = routes[pathname];
  if (!route) return json({ error: { message: 'Не найдено' } }, 404);
  if (request.method !== 'GET') return json({ error: { message: 'Только GET' } }, 405);
  return route(request);
}
