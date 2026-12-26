import { useMemo, useState } from 'react';
import { ArtistCard, Chips, Empty, PlayButtons, goSearch } from '../components/bits';
import { Cover } from '../components/Cover';
import { Icon, type IconName } from '../components/Icon';
import { PlaylistCover } from '../components/PlaylistCover';
import { TrackList } from '../components/TrackRow';
import { songs } from '../lib/text';
import { go, href } from '../router';
import { libraryTracks, useLibrary } from '../stores/library';
import { useUi } from '../stores/ui';
import type { Track } from '../types';

type Sort = 'date' | 'title' | 'artist';
const cmp = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' }).compare;
const SORT: Record<Sort, (a: Track, b: Track) => number> = {
  date: (a, b) => (b.addedAt ?? 0) - (a.addedAt ?? 0),
  title: (a, b) => cmp(a.title, b.title),
  artist: (a, b) => cmp(a.artist, b.artist) || cmp(a.album ?? '', b.album ?? '') || (a.trackNo ?? 0) - (b.trackNo ?? 0),
};
const SECTIONS: [string, string, IconName][] = [
  ['songs', 'Песни', 'music'], ['albums', 'Альбомы', 'album'], ['artists', 'Исполнители', 'profile'], ['playlists', 'Плейлисты', 'playlist'],
  ['favorites', 'Любимое', 'heart'], ['recent', 'Недавно добавленные', 'plus'], ['history', 'История', 'clock'], ['downloaded', 'Загруженная музыка', 'download'], ['imported', 'Импортированные файлы', 'folder'],
];

export const openImport = () => useUi.getState().open({ kind: 'import' });
export const newPlaylist = () => useUi.getState().open({ kind: 'prompt', title: 'Новый плейлист', value: '', placeholder: 'Название', ok: 'Создать', run: (name) => void useLibrary.getState().createPlaylist(name).then((p) => go('playlist', p.id)) });

const groupBy = (list: Track[], key: (t: Track) => string | undefined) => {
  const map = new Map<string, Track[]>();
  for (const t of list) {
    const k = key(t);
    if (k) map.set(k, [...(map.get(k) ?? []), t]);
  }
  return [...map];
};
export const groupAlbums = (list: Track[]) => {
  return groupBy(list, (t) => t.album).map(([title, tracks]) => ({ title, tracks, artist: new Set(tracks.map((t) => t.artist)).size > 1 ? 'Разные исполнители' : tracks[0].artist, cover: tracks.find((t) => t.coverId || t.artwork) }));
};

const LocalAlbum = ({ a }: { a: ReturnType<typeof groupAlbums>[number] }) => (
  <a className="card" href={href('my-album', a.title)}><Cover src={a.cover?.artwork} coverId={a.cover?.coverId} seed={a.title} /><b>{a.title}</b><span>{a.artist}</span></a>
);

export function Library({ section }: { section: string }) {
  const { tracks, favorites, playlists, history } = useLibrary();
  const [sort, setSort] = useState<Sort>('date');
  const [filter, setFilter] = useState('');
  const all = useMemo(() => libraryTracks(tracks), [tracks]);
  const current = SECTIONS.find((s) => s[0] === section);
  const shown = useMemo(() => {
    const f = filter.trim().toLowerCase();
    if (section === 'history') return history.map((h) => tracks[h.trackId]).filter((t) => t && (!f || `${t.title} ${t.artist}`.toLowerCase().includes(f)));
    const base = section === 'favorites' ? all.filter((t) => favorites.has(t.id)) : section === 'downloaded' ? all.filter((t) => t.origin === 'downloaded') : section === 'imported' ? all.filter((t) => t.origin === 'imported') : all;
    const list = base.filter((t) => !f || `${t.title} ${t.artist} ${t.album ?? ''}`.toLowerCase().includes(f)).sort(SORT[section === 'recent' ? 'date' : sort]);
    return section === 'recent' ? list.slice(0, 100) : list;
  }, [all, favorites, section, sort, filter, history, tracks]);

  const importBtn = <button className="btn" onClick={openImport}><Icon name="plus" size={18} />Добавить музыку</button>;

  if (!current) {
    const latest = [...all].sort(SORT.date).slice(0, 6);
    return (
      <>
        <div className="page-head"><h1>Моя музыка</h1>{importBtn}</div>
        <nav className="lib-nav" aria-label="Разделы моей музыки">
          {SECTIONS.map(([id, name, icon]) => {
            const n = { songs: all.length, albums: new Set(all.map((t) => t.album).filter(Boolean)).size, artists: new Set(all.map((t) => t.artist)).size, playlists: playlists.length, favorites: favorites.size, recent: undefined, history: undefined, downloaded: all.filter((t) => t.origin === 'downloaded').length, imported: all.filter((t) => t.origin === 'imported').length }[id];
            return <a key={id} href={href('library', id)}><Icon name={icon} size={24} /><b>{name}</b>{n !== undefined && <span>{n}</span>}<Icon name="right" size={16} /></a>;
          })}
        </nav>
        {all.length ? <section><header><h2>Недавно добавленные</h2><a className="link" href={href('library', 'recent')}>Все</a></header><TrackList tracks={latest} context="Недавно добавленные" /></section>
          : <Empty icon="music" title="Здесь будет ваша музыка" text="Добавьте файлы с устройства или найдите песни в поиске и сохраните их сердечком."><button className="btn primary" onClick={openImport}>Добавить музыку</button><button className="btn" onClick={goSearch}>Открыть поиск</button></Empty>}
      </>
    );
  }

  if (section === 'playlists') {
    return (
      <>
        <div className="page-head"><h1>Плейлисты</h1><button className="btn" onClick={newPlaylist}><Icon name="plus" size={18} />Новый</button></div>
        {playlists.length ? <div className="grid">{playlists.map((p) => <a className="card" key={p.id} href={href('playlist', p.id)}><PlaylistCover playlist={p} /><b>{p.name}</b><span>{songs(p.trackIds.length)}</span></a>)}</div>
          : <Empty icon="playlist" title="Плейлистов пока нет" text="Соберите первый: добавляйте в него и найденные песни, и свои файлы."><button className="btn primary" onClick={newPlaylist}>Создать плейлист</button></Empty>}
      </>
    );
  }

  const empties: Record<string, [string, string]> = {
    favorites: ['Любимых песен пока нет', 'Нажмите на сердечко у любой песни, и она появится здесь.'],
    history: ['История пуста', 'Здесь появятся песни, которые вы слушали.'],
    downloaded: ['Загрузок пока нет', 'Нажмите на стрелку у трека, который разрешено скачивать.'],
    imported: ['Своих файлов пока нет', 'Добавьте MP3, FLAC, WAV или M4A с этого устройства.'],
  };
  const [emptyTitle, emptyText] = empties[section] ?? ['Здесь пока пусто', 'Добавьте файлы с устройства или найдите музыку в поиске.'];
  const cards = section === 'albums' || section === 'artists';
  const artists = section === 'artists' ? groupBy(shown, (t) => t.artist).sort((a, b) => cmp(a[0], b[0])) : [];

  return (
    <>
      <div className="page-head"><h1>{current[1]}</h1>{section === 'imported' && importBtn}</div>
      {(shown.length > 0 || filter) && <div className="toolbar">
        <input id="lib-filter" type="search" className="field" placeholder="Найти в этом разделе" aria-label="Найти в этом разделе" value={filter} onChange={(e) => setFilter(e.target.value)} />
        {!cards && section !== 'recent' && section !== 'history' && <Chips<Sort> label="Сортировка" value={sort} onChange={setSort} items={[['date', 'По дате'], ['title', 'По названию'], ['artist', 'По исполнителю']]} />}
      </div>}
      {!shown.length ? (filter ? <Empty icon="search" title="Ничего не нашлось" /> : <Empty icon={current[2]} title={emptyTitle} text={emptyText}>{section === 'imported' ? <button className="btn primary" onClick={openImport}>Добавить музыку</button> : <button className="btn primary" onClick={goSearch}>Открыть поиск</button>}</Empty>)
        : section === 'albums' ? <div className="grid">{groupAlbums(shown).sort((a, b) => cmp(a.title, b.title)).map((a) => <LocalAlbum key={a.title} a={a} />)}</div>
        : section === 'artists' ? <div className="grid">{artists.map(([name, list]) => <a className="card artist" key={name} href={href('my-artist', name)}><Cover round seed={name} src={list.find((t) => t.artwork)?.artwork} coverId={list.find((t) => t.coverId)?.coverId} /><b>{name}</b><span>{songs(list.length)}</span></a>)}</div>
        : <><PlayButtons tracks={shown} context={current[1]} /><TrackList tracks={shown} context={current[1]} /><p className="muted pad">{songs(shown.length)}</p></>}
    </>
  );
}

/** Альбом или исполнитель, собранный из песен медиатеки. */
export function LocalCollection({ kind, name }: { kind: 'my-album' | 'my-artist'; name: string }) {
  const tracks = useLibrary((s) => s.tracks);
  const isAlbum = kind === 'my-album';
  const list = libraryTracks(tracks).filter((t) => (isAlbum ? t.album : t.artist) === name).sort(isAlbum ? (a, b) => (a.trackNo ?? 999) - (b.trackNo ?? 999) || cmp(a.title, b.title) : SORT.artist);
  if (!list.length) return <Empty icon="music" title="Здесь больше ничего нет" text="Песни удалены или переименованы."><button className="btn" onClick={() => go('library')}>В мою музыку</button></Empty>;
  const art = list.find((t) => t.coverId || t.artwork);
  const albums = isAlbum ? [] : groupAlbums(list);
  const remote = list.find((t) => t.artistId);
  return (
    <>
      <div className="hero"><Cover src={art?.artwork} coverId={art?.coverId} seed={name} round={!isAlbum} eager /><div><h1>{name}</h1>{isAlbum && <p><a href={href('my-artist', list[0].artist)}>{groupAlbums(list)[0].artist}</a></p>}<p className="muted">{songs(list.length)} в моей музыке</p><PlayButtons tracks={list} context={name} /></div></div>
      {albums.length > 0 && <section><h2>Альбомы</h2><div className="grid">{albums.map((a) => <LocalAlbum key={a.title} a={a} />)}</div></section>}
      <TrackList tracks={list} context={name} numbered={isAlbum} />
      {!isAlbum && remote && <section><h2>В каталоге</h2><div className="grid"><ArtistCard artist={{ id: remote.artistId!, source: remote.source, name, artwork: remote.artwork }} /></div></section>}
    </>
  );
}
