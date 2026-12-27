import { useEffect, useRef } from 'react';
import { iconUrl } from '../lib/icons';
import { useBack } from '../lib/useBack';
import { go, href, useRoute } from '../router';
import { useLibrary } from '../stores/library';
import { useSettings } from '../stores/settings';
import { openDialog, useUi } from '../stores/ui';
import { Avatar } from './Avatar';
import { Icon, type IconName } from './Icon';

type Item = [name: string, id: string, label: string, icon: IconName];
const MENU: Item[] = [
  ['home', '', 'Главная', 'home'], ['search', '', 'Поиск', 'search'], ['library', '', 'Моя музыка', 'library'], ['library', 'albums', 'Альбомы', 'album'], ['library', 'playlists', 'Плейлисты', 'playlist'],
  ['library', 'favorites', 'Любимое', 'heart'], ['design', '', 'Оформление', 'palette'], ['effects', '', 'Эффекты', 'snow'], ['settings', '', 'Настройки', 'settings'],
];
const TABS: Item[] = [MENU[0], ['library', '', 'Музыка', 'library'], ['library', 'playlists', 'Плейлисты', 'playlist'], MENU[8]];
const PARENT: Record<string, [string, string]> = { album: ['library', 'albums'], artist: ['library', ''], playlist: ['library', 'playlists'], profile: ['settings', ''] };

/** Индекс активного пункта: сначала точное совпадение раздела, затем раздел целиком. */
function useActive(items: Item[]) {
  const route = useRoute();
  const [name, id] = PARENT[route.name] ?? [route.name, route.id];
  const exact = items.findIndex((i) => i[0] === name && i[1] === id);
  return exact >= 0 ? exact : items.findIndex((i) => i[0] === name && !i[1]);
}
const nav = (name: string, id = '') => (e: React.MouseEvent) => { e.preventDefault(); useUi.getState().setMenu(false); go(name, id); };
const link = ([name, id, label, icon]: Item, on: boolean, size: number) => (
  <a key={label} href={href(name, id)} aria-current={on ? 'page' : undefined} onClick={nav(name, id)}><Icon name={icon} size={size} /><span>{label}</span></a>
);

/** Нижние вкладки: посередине — «Добавить», главное действие приложения. */
export function Tabs() {
  const active = useActive(TABS);
  const slot = active > 1 ? active + 1 : active;
  return (
    <nav className="tabs" aria-label="Разделы">
      <i className="glow" data-off={active < 0} style={{ '--i': Math.max(0, slot) } as React.CSSProperties} />
      {TABS.slice(0, 2).map((t, i) => link(t, i === active, 23))}
      <button className="add" aria-label="Добавить музыку" onClick={() => openDialog({ kind: 'import' })}><Icon name="plus" size={26} /></button>
      {TABS.slice(2).map((t, i) => link(t, i + 2 === active, 23))}
    </nav>
  );
}

function Body({ face }: { face: number }) {
  const route = useRoute();
  const active = useActive(MENU);
  const playlists = useLibrary((s) => s.playlists);
  const name = useSettings((s) => s.name);
  const icon = useSettings((s) => s.icon);
  return (
    <>
      <a className="brand" href={href('home')} onClick={nav('home')}><img src={iconUrl(icon)} alt="" /><b>Фермата</b></a>
      <nav className="side-nav" aria-label="Меню"><i className="glow" data-off={active < 0} style={{ '--i': Math.max(0, active) } as React.CSSProperties} />{MENU.map((m, i) => link(m, i === active, 22))}</nav>
      <div className="side-lists">{playlists.length > 0 && <span>Мои плейлисты</span>}{playlists.map((p) => <a key={p.id} href={href('playlist', p.id)} onClick={nav('playlist', p.id)} aria-current={route.name === 'playlist' && route.id === p.id ? 'page' : undefined}>{p.name}</a>)}</div>
      <a className="side-me" href={href('settings')} onClick={nav('settings')}><Avatar key={face} size={36} /><span>{name || 'Профиль'}</span></a>
    </>
  );
}

export const Sidebar = ({ face }: { face: number }) => <aside className="sidebar"><Body face={face} /></aside>;

/** Меню на телефоне: выезжает слева, интерфейс под ним размывается. */
export function Drawer({ face }: { face: number }) {
  const open = useUi((s) => s.menuOpen);
  const ref = useRef<HTMLElement>(null);
  const close = () => useUi.getState().setMenu(false);
  useBack(open, close);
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
    <div className={`drawer ${open ? 'open' : ''}`} inert={!open} onClick={(e) => e.target === e.currentTarget && close()} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); close(); } }}>
      <aside ref={ref} tabIndex={-1} aria-label="Меню" onPointerDown={swipe}><Body face={face} /></aside>
    </div>
  );
}
