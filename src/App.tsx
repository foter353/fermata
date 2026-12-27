import { useEffect, useLayoutEffect, useState } from 'react';
import { Ambience } from './components/Ambience';
import { Dialogs, Toasts } from './components/Dialogs';
import { Icon } from './components/Icon';
import { Drawer, Sidebar, Tabs } from './components/Menu';
import { FullPlayer, MiniPlayer } from './components/Player';
import { Empty } from './components/bits';
import { useDepth } from './effects/Effects';
import { filesFromDrop, importFiles, takeShared, useImport } from './lib/import';
import { AlbumPage, ArtistPage, PlaylistPage } from './pages/Collections';
import { Design } from './pages/Design';
import { Effects } from './pages/Effects';
import { Home } from './pages/Home';
import { Library } from './pages/Library';
import { Search } from './pages/Search';
import { Settings } from './pages/Settings';
import { back, go, savedScroll, ROOTS, useRoute, type Route } from './router';
import { usePlayer } from './stores/player';
import { openDialog, useUi } from './stores/ui';

function Page({ route, query }: { route: Route; query: string }) {
  switch (route.name) {
    case 'home': return <Home />;
    case 'search': return <Search query={query} />;
    case 'library': return <Library key={route.id} section={route.id} />;
    case 'album': return <AlbumPage id={route.id} />;
    case 'artist': return <ArtistPage name={route.id} />;
    case 'playlist': return <PlaylistPage id={route.id} />;
    case 'design': return <Design />;
    case 'effects': return <Effects />;
    case 'settings': case 'profile': return <Settings />;
    default: return <Empty icon="search" title="Страница не найдена"><button className="btn" onClick={() => go('home')}>На главную</button></Empty>;
  }
}

function TopBar({ route, query, setQuery }: { route: Route; query: string; setQuery: (q: string) => void }) {
  const deep = !ROOTS.includes(route.name) || Boolean(route.id);
  const asking = route.name === 'search';
  const onSearch = () => { if (route.name !== 'search') go('search'); };
  return (
    <div className={`topbar ${asking ? 'asking' : ''}`}>
      {deep ? <button className="icon-btn" aria-label="Назад" onClick={back}><Icon name="back" /></button>
        : <button className="icon-btn menu-btn" aria-label="Меню" onClick={() => useUi.getState().setMenu(true)}><Icon name="menu" /></button>}
      {!deep && !asking && <a className="wordmark" href="#/" aria-label="Фермата, на главную">Фермата</a>}
      <form className="searchbox" role="search" onSubmit={(e) => { e.preventDefault(); onSearch(); (document.activeElement as HTMLElement)?.blur(); }}>
        <Icon name="search" size={20} />
        <input id="search" type="search" enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false} placeholder={asking ? 'Что найти?' : 'Найти'} aria-label="Поиск в моей музыке" value={query} onFocus={onSearch} onChange={(e) => { onSearch(); setQuery(e.target.value); }} />
        {query && <button type="button" className="icon-btn dim" aria-label="Очистить поиск" onClick={() => { setQuery(''); document.getElementById('search')?.focus(); }}><Icon name="close" size={18} /></button>}
      </form>
      <button className="btn add-wide" onClick={() => openDialog({ kind: 'import' })}><Icon name="plus" size={18} />Добавить музыку</button>
    </div>
  );
}

/** Полоска над плеером, пока большая папка добавляется в фоне. */
function ImportBadge() {
  const report = useImport((s) => s.report);
  const open = useUi((s) => s.dialog?.kind === 'import');
  if (!report?.running || open) return null;
  return <button className="badge-line" onClick={() => openDialog({ kind: 'import' })}><i style={{ width: `${(report.done / report.total) * 100}%` }} /><span>Добавляем нашиды: {report.done} из {report.total}</span></button>;
}

export function App() {
  const route = useRoute();
  const hasTrack = usePlayer((s) => s.index >= 0);
  const [query, setQuery] = useState('');
  const [drop, setDrop] = useState(false);
  const [face, setFace] = useState(0);
  useDepth();

  useLayoutEffect(() => {
    scrollTo(0, savedScroll());
  }, [route]);

  useEffect(() => {
    const take = (files: File[]) => { if (files.length) { openDialog({ kind: 'import' }); void importFiles(files); } };
    // Файлы, открытые или отправленные в приложение из файлового менеджера.
    void takeShared().then(take);
    type Launch = { files?: { getFile(): Promise<File> }[] };
    (window as unknown as { launchQueue?: { setConsumer(f: (l: Launch) => void): void } }).launchQueue?.setConsumer((l) => { if (l.files?.length) void Promise.all(l.files.map((f) => f.getFile())).then(take); });

    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest('input,textarea,select,.sheet') || e.metaKey || e.ctrlKey || e.altKey) return;
      const p = usePlayer.getState();
      if (e.code === 'Space' && !el.closest('button,a,summary')) { e.preventDefault(); p.toggle(); }
      else if (e.key === '/') { e.preventDefault(); useUi.getState().setPlayer(false); requestAnimationFrame(() => document.getElementById('search')?.focus()); }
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
      void filesFromDrop(e.dataTransfer!).then(take);
    };
    const avatar = () => setFace((f) => f + 1);
    const list = [['keydown', key], ['dragenter', enter], ['dragleave', leave], ['dragover', over], ['drop', dropped], ['avatar', avatar]] as [string, EventListener][];
    for (const [n, f] of list) addEventListener(n, f);
    return () => { for (const [n, f] of list) removeEventListener(n, f); };
  }, []);

  return (
    <div className={`app ${hasTrack ? 'has-track' : ''}`}>
      <Ambience />
      <Sidebar face={face} />
      <main>
        <TopBar route={route} query={query} setQuery={setQuery} />
        <div className="page" key={route.key}><Page route={route} query={query} /></div>
      </main>
      <div className="dock"><ImportBadge /><MiniPlayer /><Tabs /></div>
      <Drawer face={face} />
      <FullPlayer />
      <Dialogs />
      <Toasts />
      {drop && <div className="dropzone"><Icon name="plus" size={56} /><b>Отпустите, чтобы добавить нашиды</b></div>}
    </div>
  );
}
