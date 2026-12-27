import { useDeferredValue, useMemo, useState } from 'react';
import { AlbumCard, ArtistCard, Chips, Empty, PlayButtons, PlaylistCard } from '../components/bits';
import { askRemove } from '../components/Dialogs';
import { Icon, type IconName } from '../components/Icon';
import { TrackList } from '../components/TrackRow';
import { useCatalog, type Sort } from '../lib/catalog';
import { bytes, songs } from '../lib/text';
import { go, href } from '../router';
import { useLibrary } from '../stores/library';
import { openDialog } from '../stores/ui';
import type { HistoryEntry } from '../types';

const SECTIONS: [string, string, IconName][] = [
  ['songs', 'Все нашиды', 'music'], ['albums', 'Альбомы', 'album'], ['artists', 'Исполнители', 'profile'], ['playlists', 'Плейлисты', 'playlist'],
  ['favorites', 'Любимое', 'heart'], ['recent', 'Недавно добавленное', 'plus'], ['history', 'История', 'clock'],
];
const addMusic = () => openDialog({ kind: 'import' });
export const newPlaylist = () => openDialog({ kind: 'prompt', title: 'Новый плейлист', value: '', placeholder: 'Название', ok: 'Создать', run: (name) => void useLibrary.getState().createPlaylist(name).then((p) => go('playlist', p.id)) });
const newAlbum = () => openDialog({ kind: 'album' });
let lastSort: Sort = 'date';
const NONE: HistoryEntry[] = [];

export function Library({ section }: { section: string }) {
  const tracks = useLibrary((s) => s.tracks);
  const favorites = useLibrary((s) => s.favorites);
  const playlists = useLibrary((s) => s.playlists);
  const history = useLibrary((s) => (section === 'history' ? s.history : NONE));
  const catalog = useCatalog();
  const [sort, setSort] = useState<Sort>(lastSort);
  const [text, setText] = useState('');
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const filter = useDeferredValue(text.trim());
  const current = SECTIONS.find((s) => s[0] === section);

  const shown = useMemo(() => {
    const hit = filter ? new Set(catalog.search(filter).tracks) : null;
    const base = section === 'history' ? history.flatMap((h) => tracks[h.trackId] ?? [])
      : section === 'recent' ? catalog.sorted('date').slice(0, 200)
        : section === 'favorites' ? catalog.sorted(sort).filter((t) => favorites.has(t.id)) : catalog.sorted(sort);
    return hit ? base.filter((t) => hit.has(t)) : base;
  }, [catalog, section, sort, filter, favorites, history, tracks]);

  const importBtn = <button className="btn" onClick={addMusic}><Icon name="plus" size={18} />Добавить</button>;
  if (!current) {
    const count: Record<string, number | undefined> = { songs: catalog.all.length, albums: catalog.albumList.length, artists: catalog.artists.length, playlists: playlists.length, favorites: favorites.size };
    return (
      <>
        <div className="page-head"><h1>Моя музыка</h1>{importBtn}</div>
        <nav className="lib-nav" aria-label="Разделы моей музыки">{SECTIONS.map(([id, name, icon]) => <a key={id} href={href('library', id)}><Icon name={icon} size={24} /><b>{name}</b>{count[id] !== undefined && <span>{count[id]}</span>}</a>)}</nav>
        {catalog.all.length ? <section><header><h2>Недавно добавленное</h2><a className="link" href={href('library', 'recent')}>Все</a></header><TrackList tracks={catalog.sorted('date')} context="Недавно добавленное" limit={8} /></section>
          : <Empty icon="music" title="Здесь будет ваша музыка" text="Добавьте файлы с устройства: MP3, M4A, FLAC, WAV и другие."><button className="btn primary" onClick={addMusic}>Добавить музыку</button></Empty>}
      </>
    );
  }
  if (section === 'playlists') return (
    <>
      <div className="page-head"><h1>Плейлисты</h1><button className="btn" onClick={newPlaylist}><Icon name="plus" size={18} />Новый</button></div>
      {playlists.length ? <div className="grid">{playlists.map((p) => <PlaylistCard key={p.id} playlist={p} />)}</div> : <Empty icon="playlist" title="Плейлистов пока нет" text="Соберите нашиды под настроение: для утра, дороги или Рамадана."><button className="btn primary" onClick={newPlaylist}>Создать плейлист</button></Empty>}
    </>
  );
  if (section === 'albums') return (
    <>
      <div className="page-head"><h1>Альбомы</h1><button className="btn" onClick={newAlbum}><Icon name="plus" size={18} />Новый</button></div>
      {catalog.albumList.length ? <div className="grid">{catalog.albumList.map((a) => <AlbumCard key={a.id} album={a} />)}</div> : <Empty icon="album" title="Альбомов пока нет" text="Они появятся сами, если альбом указан в файле. Или создайте свой."><button className="btn primary" onClick={newAlbum}>Создать альбом</button></Empty>}
    </>
  );
  if (section === 'artists') return <><h1>Исполнители</h1>{catalog.artists.length ? <div className="grid">{catalog.artists.map((a) => <ArtistCard key={a.name} artist={a} />)}</div> : <Empty icon="profile" title="Исполнителей пока нет"><button className="btn primary" onClick={addMusic}>Добавить музыку</button></Empty>}</>;

  const empty: Record<string, [string, string]> = { favorites: ['Любимых нашидов пока нет', 'Нажмите на сердечко в плеере или в меню нашида.'], history: ['История пуста', 'Здесь появится то, что вы слушали.'] };
  const [emptyTitle, emptyText] = empty[section] ?? ['Здесь пока пусто', 'Добавьте файлы с этого устройства.'];
  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });
  const chosen = picked ? shown.filter((t) => picked.has(t.id)) : [];
  const ids = chosen.map((t) => t.id);
  const sortable = section === 'songs' || section === 'favorites';
  return (
    <>
      <div className="page-head"><h1>{current[1]}</h1>{shown.length > 0 && <button className="btn" onClick={() => setPicked(picked ? null : new Set())}>{picked ? 'Готово' : 'Выбрать'}</button>}</div>
      {(shown.length > 0 || filter) && <div className="toolbar">
        <input id="lib-filter" type="search" className="field" placeholder="Найти в этом разделе" aria-label="Найти в этом разделе" value={text} onChange={(e) => setText(e.target.value)} />
        {sortable && <Chips<Sort> label="Сортировка" value={sort} onChange={(s) => { lastSort = s; setSort(s); }} items={[['date', 'По дате'], ['title', 'По названию'], ['artist', 'По исполнителю']]} />}
      </div>}
      {!shown.length ? (filter ? <Empty icon="search" title="Ничего не нашлось" /> : <Empty icon={current[2]} title={emptyTitle} text={emptyText}>{section === 'songs' || section === 'recent' ? <button className="btn primary" onClick={addMusic}>Добавить музыку</button> : <button className="btn" onClick={() => go('library', 'songs')}>Все нашиды</button>}</Empty>) : <>
        {!picked && <PlayButtons tracks={shown} context={current[1]} />}
        <TrackList tracks={shown} context={current[1]} picked={picked ?? undefined} onPick={picked ? toggle : undefined} />
        <p className="muted pad">{songs(shown.length)}{section === 'songs' && !filter && `, ${bytes(catalog.size)}`}</p>
      </>}
      {picked && <div className="pickbar" role="toolbar" aria-label="Действия с выбранным">
        <button onClick={() => setPicked(new Set(ids.length === shown.length ? [] : shown.map((t) => t.id)))}><b>{ids.length}</b><span>{ids.length === shown.length ? 'Снять' : 'Все'}</span></button>
        <button disabled={!ids.length} onClick={() => openDialog({ kind: 'addTo', ids })}><Icon name="playlist" size={22} /><span>Плейлист</span></button>
        <button disabled={!ids.length} onClick={() => openDialog({ kind: 'toAlbum', ids })}><Icon name="album" size={22} /><span>Альбом</span></button>
        <button disabled={!ids.length} onClick={() => openDialog({ kind: 'cover', target: { kind: 'tracks', ids } })}><Icon name="image" size={22} /><span>Обложка</span></button>
        <button disabled={!ids.length} onClick={() => askRemove(chosen, () => setPicked(null))}><Icon name="trash" size={22} /><span>Удалить</span></button>
      </div>}
    </>
  );
}
