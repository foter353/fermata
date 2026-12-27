import { useSyncExternalStore } from 'react';

/** Маршруты живут в hash: приложение одинаково работает на любом хостинге. */
export interface Route { name: string; id: string; key: string }

const parse = (): Route => {
  const [name = '', ...rest] = location.hash.replace(/^#\/?/, '').split('/');
  let id = rest.join('/');
  try { id = decodeURIComponent(id); } catch { /* оставляем как есть */ }
  return { name: name || 'home', id, key: `${name || 'home'}/${id}` };
};

/**
 * Номер записи в истории браузера. Хранится в самой записи, поэтому верен и для ссылок, и для кнопки «Назад» телефона,
 * и после перезагрузки. По нему же запоминается прокрутка: новая страница открывается сверху, а возврат — там, где были.
 */
let step: number = (history.state as { n?: number } | null)?.n ?? 0;
if (!history.state) history.replaceState({ n: step }, '');
let route = parse();
const scroll = new Map<number, number>();
const listeners = new Set<() => void>();

history.scrollRestoration = 'manual';
addEventListener('hashchange', () => {
  const known = (history.state as { n?: number } | null)?.n;
  if (known === undefined) {
    step++;
    scroll.delete(step);
    history.replaceState({ n: step }, '');
  } else step = known;
  route = parse();
  listeners.forEach((l) => l());
});
addEventListener('scroll', () => scroll.set(step, scrollY), { passive: true });

export const useRoute = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => route);
export const savedScroll = () => scroll.get(step) ?? 0;

export const href = (name: string, id = '') => `#/${name}${id ? `/${encodeURIComponent(id)}` : ''}`;
export const go = (name: string, id = '') => {
  if (href(name, id) === location.hash) return scrollTo({ top: 0, behavior: 'smooth' });
  location.hash = href(name, id);
};
/** Куда вести, если страницу открыли напрямую и возвращаться некуда. */
const PARENT: Record<string, [string, string?]> = { library: ['library'], album: ['library', 'albums'], artist: ['library', 'artists'], playlist: ['library', 'playlists'] };
export const back = () => {
  if (step > 0) history.back();
  else go(...(PARENT[route.name] ?? ['home']));
};
/** Страницы верхнего уровня: на них вместо «Назад» показывается меню. */
export const ROOTS = ['home', 'search', 'library', 'design', 'effects', 'settings', 'profile'];
