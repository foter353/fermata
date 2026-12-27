import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { AlbumCard, Empty, PlayButtons } from '../components/bits';
import { Cover, Mosaic, Strip } from '../components/Cover';
import { openCover } from '../components/CoverPicker';
import { askRemove } from '../components/Dialogs';
import { Icon } from '../components/Icon';
import { Sortable } from '../components/Sortable';
import { TrackList, TrackRow, usePlayFrom } from '../components/TrackRow';
import { useCatalog } from '../lib/catalog';
import { land } from '../lib/fly';
import { songs, span } from '../lib/text';
import { go } from '../router';
import { useLibrary } from '../stores/library';
import { openDialog, type CoverTarget } from '../stores/ui';
import type { Track } from '../types';

const length = (l: Track[]) => span(l.reduce((n, t) => n + t.duration, 0));

/** Шапка набора. У альбома, плейлиста и исполнителя она разная: конверт, лента обложек и портрет в арке. */
function Hero({ kind, art, target, title, sub, tracks, children }: { kind: 'album' | 'list' | 'voice'; art: ReactNode; target?: CoverTarget; title: string; sub?: ReactNode; tracks: Track[]; children?: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => land(root.current!.firstElementChild as HTMLElement), []);
  return (
    <div className={`hero ${kind}`} ref={root}>
      {target ? <button className="hero-cover" aria-label="Сменить обложку" title="Сменить обложку" onClick={() => openCover(target)}>{art}<span><Icon name="image" size={21} /></span></button> : art}
      <div><h1>{title}</h1>{sub && <p>{sub}</p>}<p className="facts">{tracks.length ? <><span>{songs(tracks.length)}</span><span>{length(tracks)}</span></> : 'Пока пусто'}</p><PlayButtons tracks={tracks} context={title} />{children && <div className="btns quiet">{children}</div>}</div>
    </div>
  );
}

function Ordered({ tracks, context, playlistId, numbered, onMove }: { tracks: Track[]; context: string; playlistId?: string; numbered?: boolean; onMove: (ids: string[]) => void }) {
  const play = usePlayFrom(tracks, context);
  // Очень длинные списки переставлять пальцем неудобно, зато важно, чтобы они не тормозили.
  if (tracks.length > 400) return <TrackList tracks={tracks} context={context} numbered={numbered} />;
  return <Sortable items={tracks} keyOf={(t) => t.id} nameOf={(t) => t.title} onMove={(from, to) => { const ids = tracks.map((t) => t.id); ids.splice(to, 0, ...ids.splice(from, 1)); onMove(ids); }}
    render={(t, i, handle) => <TrackRow track={t} number={numbered ? i + 1 : undefined} playlistId={playlistId} handle={handle} onPlay={play} />} />;
}

export function AlbumPage({ id }: { id: string }) {
  const album = useLibrary((s) => s.albums[id]);
  const tracks = useCatalog().inAlbum(id);
  const lib = useLibrary.getState();
  if (!album) return <Empty icon="album" title="Альбома больше нет"><button className="btn" onClick={() => go('library', 'albums')}>Все альбомы</button></Empty>;
  const add = () => openDialog({ kind: 'pick', title: 'Добавить в альбом', skip: tracks.map((t) => t.id), run: (ids) => void lib.addToAlbum(id, ids) });
  return (
    <>
      <Hero kind="album" art={<Mosaic coverId={album.coverId} tracks={tracks} seed={album.title} size="full" />} target={{ kind: 'album', id }} title={album.title} sub={album.artist && <a href={`#/artist/${encodeURIComponent(album.artist)}`}>{album.artist}</a>} tracks={tracks}>
        <button className="btn" onClick={add}>Нашиды</button>
        <button className="btn" onClick={() => openDialog({ kind: 'album', id })}>Изменить</button>
        <button className="btn" onClick={() => openDialog({ kind: 'confirm', title: `Удалить альбом «${album.title}»?`, text: 'Сами нашиды останутся в библиотеке.', ok: 'Удалить', run: () => { go('library', 'albums'); void lib.deleteAlbum(id); } })}>Удалить</button>
      </Hero>
      {tracks.length ? <Ordered numbered tracks={tracks} context={album.title} onMove={(ids) => void lib.patchMany(ids, (_, i) => ({ trackNo: i + 1 }))} />
        : <Empty icon="album" title="Добавьте первый нашид"><button className="btn primary" onClick={add}>Выбрать из библиотеки</button><button className="btn" onClick={() => openDialog({ kind: 'import', albumId: id })}>Загрузить файлы</button></Empty>}
    </>
  );
}

export function PlaylistPage({ id }: { id: string }) {
  const p = useLibrary((s) => s.playlists.find((x) => x.id === id));
  const all = useLibrary((s) => s.tracks);
  const lib = useLibrary.getState();
  if (!p) return <Empty icon="playlist" title="Плейлиста больше нет"><button className="btn" onClick={() => go('library', 'playlists')}>Все плейлисты</button></Empty>;
  const tracks = p.trackIds.flatMap((t) => all[t] ?? []);
  const add = () => openDialog({ kind: 'pick', title: 'Добавить в плейлист', skip: p.trackIds, run: (ids) => void lib.addToPlaylist(id, ids) });
  return (
    <>
      <Hero kind="list" art={<Strip coverId={p.coverId} tracks={tracks} seed={p.name} />} target={{ kind: 'playlist', id }} title={p.name} tracks={tracks}>
        <button className="btn" onClick={add}>Нашиды</button>
        <button className="btn" onClick={() => openDialog({ kind: 'prompt', title: 'Переименовать плейлист', value: p.name, ok: 'Сохранить', run: (name) => void lib.updatePlaylist(id, { name }) })}>Переименовать</button>
        <button className="btn" onClick={() => openDialog({ kind: 'confirm', title: `Удалить плейлист «${p.name}»?`, text: 'Сами нашиды останутся в библиотеке.', ok: 'Удалить', run: () => { go('library', 'playlists'); void lib.deletePlaylist(id); } })}>Удалить</button>
      </Hero>
      {tracks.length ? <Ordered tracks={tracks} context={p.name} playlistId={id} onMove={(trackIds) => void lib.updatePlaylist(id, { trackIds })} />
        : <Empty icon="playlist" title="Добавьте первый нашид"><button className="btn primary" onClick={add}>Выбрать из библиотеки</button><button className="btn" onClick={() => openDialog({ kind: 'import', playlistId: id })}>Загрузить файлы</button></Empty>}
    </>
  );
}

export function ArtistPage({ name }: { name: string }) {
  const catalog = useCatalog();
  const artist = catalog.artists.find((a) => a.name === name);
  if (!artist) return <Empty icon="profile" title="Здесь больше ничего нет" text="Нашиды удалены или исполнителя переименовали."><button className="btn" onClick={() => go('library', 'artists')}>Все исполнители</button></Empty>;
  const albums = catalog.albumList.filter((a) => a.artist === name || catalog.inAlbum(a.id).some((t) => t.artist === name));
  const face = artist.tracks.find((t) => t.coverId);
  const rename = () => openDialog({ kind: 'prompt', title: 'Переименовать исполнителя', value: name, ok: 'Сохранить', run: (next) => {
    const lib = useLibrary.getState();
    void lib.patchMany(artist.tracks.map((t) => t.id), () => ({ artist: next })).then(() => go('artist', next));
    for (const a of albums) if (a.artist === name) void lib.updateAlbum(a.id, { artist: next });
  } });
  return (
    <>
      <Hero kind="voice" art={<Cover coverId={face?.coverId} seed={name} size="full" />} title={name} tracks={artist.tracks}>
        <button className="btn" onClick={rename}>Переименовать</button>
        <button className="btn" onClick={() => askRemove(artist.tracks, () => go('library', 'artists'))}>Удалить всё</button>
      </Hero>
      {albums.length > 0 && <section><h2>Альбомы</h2><div className="grid sleeves">{albums.map((a) => <AlbumCard key={a.id} album={a} />)}</div></section>}
      <TrackList tracks={artist.tracks} context={name} />
    </>
  );
}
