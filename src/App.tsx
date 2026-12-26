import { useEffect, useLayoutEffect, useState } from 'react';
import { Ambience } from './components/Ambience';
import { Icon } from './components/Icon';
import { Drawer, Sidebar, Tabs } from './components/Menu';
import { Dialogs, Toasts } from './components/Dialogs';
import { FullPlayer, MiniPlayer } from './components/Player';
import { Empty } from './components/bits';
import { filesFromDrop, importFiles } from './lib/import';
import { useOnline } from './lib/hooks';
import { AlbumPage, ArtistPage, GenrePage, PlaylistPage } from './pages/Details';
import { Downloads } from './pages/Downloads';
import { Home } from './pages/Home';
import { Library, LocalCollection, openImport } from './pages/Library';
import { Profile } from './pages/Profile';
import { Search } from './pages/Search';
import { back, go, savedScroll, TABS, useRoute, type Route } from './router';
import { useLibrary } from './stores/library';
import { usePlayer } from './stores/player';
import { useSearch } from './stores/search';
import { useUi } from './stores/ui';


function Page({ route }: { route: Route }) {
  switch (route.name) {
    case 'home': return <Home />;
    case 'search': return <Search />;
    case 'library': return <Library key={route.id} section={route.id} />;
    case 'downloads': return <Downloads />;
    case 'profile': return <Profile />;
    case 'album': return <AlbumPage id={route.id} />;
    case 'artist': return <ArtistPage id={route.id} />;
    case 'genre': return <GenrePage id={route.id} />;
    case 'playlist': return <PlaylistPage id={route.id} />;
    case 'my-album': case 'my-artist': return <LocalCollection kind={route.name} name={route.id} />;
    default: return <Empty icon="search" title="Страница не найдена"><button className="btn" onClick={() => go('home')}>На главную</button></Empty>;
  }
}

function SearchBar({ route }: { route: Route }) {
  const { query, setQuery, submit } = useSearch();
  const deep = !TABS.includes(route.name as never) || Boolean(route.id);
  const onSearch = () => { if (route.name !== 'search') go('search'); };
  return (
    <div className="topbar">
      {deep ? <button className="icon-btn glass" aria-label="Назад" onClick={back}><Icon name="back" /></button>
        : <button className="icon-btn glass menu-btn" aria-label="Меню" onClick={() => useUi.getState().setMenu(true)}><Icon name="menu" /></button>}
      <form className="searchbox glass" role="search" onSubmit={(e) => { e.preventDefault(); onSearch(); submit(); (document.activeElement as HTMLElement)?.blur(); }}>
        <Icon name="search" size={20} />
        <input id="search" type="search" enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false} placeholder="Песня, исполнитель или альбом" aria-label="Поиск музыки" value={query} onFocus={onSearch} onChange={(e) => { onSearch(); setQuery(e.target.value); }} />
        {query && <button type="button" className="icon-btn dim" aria-label="Очистить поиск" onClick={() => { setQuery(''); document.getElementById('search')?.focus(); }}><Icon name="close" size={18} /></button>}
      </form>
      <button className="icon-btn glass" aria-label="Добавить музыку" title="Добавить музыку" onClick={openImport}><Icon name="plus" /></button>
    </div>
  );
}

export function App() {
  const route = useRoute();
  const ready = useLibrary((s) => s.ready);
  const hasTrack = usePlayer((s) => s.index >= 0);
  const online = useOnline();
  const [drop, setDrop] = useState(false);
  const [face, setFace] = useState(0);

  useLayoutEffect(() => {
    const y = savedScroll(route.key);
    scrollTo(0, y);
    // Содержимое могло ещё не отрисоваться — пробуем ещё раз, пока высоты не хватает.
    if (!y) return;
    const id = setTimeout(() => scrollTo(0, y), 120);
    return () => clearTimeout(id);
  }, [route.key, ready]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest('input,textarea,select,[role=dialog].sheet') || e.metaKey || e.ctrlKey || e.altKey) return;
      const p = usePlayer.getState();
      if (e.code === 'Space' && !el.closest('button,a,summary')) { e.preventDefault(); p.toggle(); }
      else if (e.key === '/') { e.preventDefault(); useUi.getState().setPlayer(false); document.getElementById('search')?.focus(); }
      else if (e.shiftKey && e.key === 'ArrowRight') p.next();
      else if (e.shiftKey && e.key === 'ArrowLeft') p.prev();
    };
    let depth = 0;
    const files = (e: DragEvent) => e.dataTransfer?.types.includes('Files');
    const enter = (e: DragEvent) => { if (files(e)) { depth++; setDrop(true); } };
    const leave = (e: DragEvent) => { if (files(e) && --depth <= 0) { depth = 0; setDrop(false); } };
    const over = (e: DragEvent) => { if (files(e)) e.preventDefault(); };
    const dropped = (e: DragEvent) => {
      if (!files(e)) return;
      e.preventDefault();
      depth = 0;
      setDrop(false);
      openImport();
      void filesFromDrop(e.dataTransfer!).then(importFiles);
    };
    const avatar = () => setFace((f) => f + 1);
    addEventListener('keydown', key); addEventListener('dragenter', enter); addEventListener('dragleave', leave); addEventListener('dragover', over); addEventListener('drop', dropped); addEventListener('avatar', avatar);
    return () => { removeEventListener('keydown', key); removeEventListener('dragenter', enter); removeEventListener('dragleave', leave); removeEventListener('dragover', over); removeEventListener('drop', dropped); removeEventListener('avatar', avatar); };
  }, []);

  if (!ready) return null;
  return (
    <div className={`app ${hasTrack ? 'has-track' : ''}`}>
      <Ambience />
      <Sidebar face={face} />
      <main>
        <SearchBar route={route} />
        {!online && route.name !== 'search' && <p className="notice">Вы офлайн. Скачанная и импортированная музыка играет как обычно.</p>}
        <div className="page" key={route.key}><Page route={route} /></div>
      </main>
      <div className="dock"><MiniPlayer /><Tabs /></div>
      <Drawer face={face} />
      <FullPlayer />
      <Dialogs />
      <Toasts />
      {drop && <div className="dropzone"><Icon name="plus" size={56} /><b>Отпустите, чтобы добавить музыку</b></div>}
    </div>
  );
}
