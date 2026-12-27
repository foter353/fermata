import { useDeferredValue, useMemo } from 'react';
import { AlbumCard, Empty, Names, Shelf } from '../components/bits';
import { Word } from '../components/Drawing';
import { TrackList } from '../components/TrackRow';
import { useCatalog } from '../lib/catalog';
import { songs } from '../lib/text';
import { openDialog } from '../stores/ui';

/** Поиск только по своей библиотеке: мгновенный и без интернета. */
export function Search({ query }: { query: string }) {
  const catalog = useCatalog();
  const q = useDeferredValue(query.trim());
  const found = useMemo(() => catalog.search(q), [catalog, q]);
  if (!catalog.all.length) return <><h1 className="sr">Поиск</h1><Empty icon="search" title="Искать пока негде" text="Добавьте нашиды, и их можно будет находить по названию, исполнителю и альбому."><button className="btn primary" onClick={() => openDialog({ kind: 'import' })}>Добавить музыку</button></Empty></>;
  if (!q) return (
    <>
      <h1 className="sr">Поиск</h1>
      <section className="ask"><Word name="search" /><p>Можно искать по названию, исполнителю и альбому, по-русски и латиницей. Или выберите голос:</p><Names artists={catalog.artists.slice(0, 60)} /></section>
      {catalog.albumList.length > 0 && <Shelf title="Альбомы">{catalog.albumList.slice(0, 40).map((a) => <AlbumCard key={a.id} album={a} />)}</Shelf>}
    </>
  );
  const { tracks, albums, artists } = found;
  if (!tracks.length && !albums.length && !artists.length) return <Empty icon="search" title={`«${q}» не нашлось`} text="Поиск идёт только по вашей библиотеке. Можно писать и по-русски, и латиницей." />;
  return (
    <>
      {artists.length > 0 && <Names artists={artists.slice(0, 20)} />}
      {albums.length > 0 && <Shelf title="Альбомы">{albums.slice(0, 20).map((a) => <AlbumCard key={a.id} album={a} />)}</Shelf>}
      {tracks.length > 0 && <section><header><h2>Нашиды</h2><span className="muted">{songs(tracks.length)}</span></header><TrackList tracks={tracks} context={`Поиск: ${q}`} /></section>}
    </>
  );
}
