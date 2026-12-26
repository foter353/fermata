import { useSyncExternalStore } from 'react';

/** Маршруты живут в hash: приложение одинаково работает на любом хостинге и как отдельный файл. */
export interface Route { name: string; id: string; key: string }

const parse = (): Route => {
  const [name = '', ...rest] = location.hash.replace(/^#\/?/, '').split('/');
  let id = rest.join('/');
  try { id = decodeURIComponent(id); } catch { /* оставляем как есть */ }
  return { name: name || 'home', id, key: `${name || 'home'}/${id}` };
};

let route = parse();
const scroll = new Map<string, number>();
const listeners = new Set<() => void>();
let depth = 0;

history.scrollRestoration = 'manual';
addEventListener('hashchange', () => {
  route = parse();
  listeners.forEach((l) => l());
});
addEventListener('scroll', () => scroll.set(route.key, scrollY), { passive: true });

export const useRoute = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => route);
export const savedScroll = (key: string) => scroll.get(key) ?? 0;

export const href = (name: string, id = '') => `#/${name}${id ? `/${encodeURIComponent(id)}` : ''}`;
export const go = (name: string, id = '') => {
  if (href(name, id) === location.hash) return scrollTo({ top: 0, behavior: 'smooth' });
  if (id) scroll.delete(`${name}/${id}`);
  depth++;
  location.hash = href(name, id);
};
export const back = () => {
  if (depth > 0) {
    depth--;
    history.back();
  } else go('home');
};
/** Страницы верхнего уровня: на них вместо «Назад» показывается меню. */
export const ROOTS = ['home', 'search', 'library', 'design', 'settings', 'profile'];
