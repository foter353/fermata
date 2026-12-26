import { useEffect, useRef } from 'react';
import { go, href, useRoute } from '../router';
import { useDownloads } from '../stores/downloads';
import { useLibrary } from '../stores/library';
import { useUi } from '../stores/ui';
import { Avatar } from '../pages/Profile';
import { useSettings } from '../stores/settings';
import { Icon, Logo, type IconName } from './Icon';

type Item = [name: string, id: string, label: string, icon: IconName];
const MENU: Item[] = [
  ['home', '', 'Главная', 'home'], ['search', '', 'Поиск', 'search'], ['library', '', 'Моя музыка', 'library'], ['library', 'playlists', 'Плейлисты', 'playlist'],
  ['library', 'favorites', 'Любимое', 'heart'], ['downloads', '', 'Загрузки', 'download'], ['profile', '', 'Настройки', 'settings'],
];
const TABS: Item[] = [MENU[0], MENU[1], ['library', '', 'Музыка', 'library'], MENU[5], MENU[6]];

const PARENT: Record<string, [string, string]> = { 'my-album': ['library', ''], 'my-artist': ['library', ''], playlist: ['library', 'playlists'], genre: ['search', ''] };

/** Индекс активного пункта: сначала точное совпадение раздела, затем раздел целиком. */
function useActive(items: Item[]) {
  const route = useRoute();
  const [name, id] = PARENT[route.name] ?? [route.name, route.id];
  const exact = items.findIndex((i) => i[0] === name && i[1] === id);
  return exact >= 0 ? exact : items.findIndex((i) => i[0] === name && !i[1]);
}

function Links({ items, size }: { items: Item[]; size: number }) {
  const active = useActive(items);
  const busy = useDownloads((s) => Object.values(s.jobs).filter((j) => j.status !== 'error').length);
  return (
    <>
      <i className="glow" data-off={active < 0} style={{ '--i': Math.max(0, active) } as React.CSSProperties} />
      {items.map(([name, id, label, icon], i) => (
        <a key={label} href={href(name, id)} aria-current={i === active ? 'page' : undefined} onClick={(e) => { e.preventDefault(); useUi.getState().setMenu(false); go(name, id); }}>
          <span className="nav-icon"><Icon name={icon} size={size} />{name === 'downloads' && busy > 0 && <em>{busy}</em>}</span><span>{label}</span>
        </a>
      ))}
    </>
  );
}

export const Tabs = () => <nav className="tabs" aria-label="Разделы"><Links items={TABS} size={23} /></nav>;

function Body({ face }: { face: number }) {
  const route = useRoute();
  const playlists = useLibrary((s) => s.playlists);
  const name = useSettings((s) => s.name);
  const nav = (n: string, id = '') => (e: React.MouseEvent) => { e.preventDefault(); useUi.getState().setMenu(false); go(n, id); };
  return (
    <>
      <a className="brand" href={href('home')} onClick={nav('home')}><Logo size={38} /><b>Фермата</b></a>
      <nav className="side-nav" aria-label="Меню"><Links items={MENU} size={22} /></nav>
      <div className="side-lists">{playlists.length > 0 && <span>Мои плейлисты</span>}{playlists.map((p) => <a key={p.id} href={href('playlist', p.id)} onClick={nav('playlist', p.id)} aria-current={route.name === 'playlist' && route.id === p.id ? 'page' : undefined}>{p.name}</a>)}</div>
      <a className="side-me" href={href('profile')} onClick={nav('profile')}><Avatar key={face} size={36} /><span>{name || 'Профиль'}</span></a>
    </>
  );
}

export const Sidebar = ({ face }: { face: number }) => <aside className="sidebar"><Body face={face} /></aside>;

/** Меню на телефоне: выезжает слева, интерфейс под ним размывается. */
export function Drawer({ face }: { face: number }) {
  const open = useUi((s) => s.menuOpen);
  const ref = useRef<HTMLElement>(null);
  const close = () => useUi.getState().setMenu(false);
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    return () => before?.focus?.();
  }, [open]);
  const swipe = (e: React.PointerEvent) => {
    const x = e.clientX;
    const el = ref.current!;
    const up = (ev: PointerEvent) => { if (ev.clientX - x < -50) close(); el.removeEventListener('pointerup', up); };
    el.addEventListener('pointerup', up);
  };
  return (
    <div className={`drawer ${open ? 'open' : ''}`} inert={!open} onClick={(e) => e.target === e.currentTarget && close()} onKeyDown={(e) => e.key === 'Escape' && close()}>
      <aside ref={ref} tabIndex={-1} aria-label="Меню" onPointerDown={swipe}><Body face={face} /></aside>
    </div>
  );
}
