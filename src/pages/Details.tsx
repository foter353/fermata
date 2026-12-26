import { useState } from 'react';
import { AlbumCard, ArtistCard, Empty, Failed, PlayButtons, RowShelf, Shelf, SkeletonRows } from '../components/bits';
import { Cover } from '../components/Cover';
import { Icon } from '../components/Icon';
import { PlaylistCover } from '../components/PlaylistCover';
import { Sortable } from '../components/Sortable';
import { TrackList, TrackRow } from '../components/TrackRow';
import { useAsync } from '../lib/hooks';
import { cached } from '../lib/http';
import { plural, songs } from '../lib/text';
import { discover, providerFor, sourceLabel } from '../providers';
import { GENRES } from '../providers/genres';
import { go, href } from '../router';
import { useDownloads } from '../stores/downloads';
import { setCover, useLibrary } from '../stores/library';
import { usePlayer } from '../stores/player';
import { toast, useUi } from '../stores/ui';
import type { Track } from '../types';

const HOUR = 3_600_000;
const total = (list: Track[]) => {
  const m = Math.round(list.reduce((s, t) => s + t.duration, 0) / 60);
  if (m < 1) return 'меньше минуты';
  return m >= 60 ? `${Math.floor(m / 60)} ч ${m % 60} мин` : `${m} мин`;
};
const missing = (id: string) => { const p = providerFor(id); if (!p) throw new Error('Страница не найдена'); return p; };

export function AlbumPage({ id }: { id: string }) {
  const s = useAsync(`album:${id}`, async () => cached(`album:${id}`, 24 * HOUR, () => missing(id).album(id)));
  const saved = useLibrary((l) => l.tracks);
  if (s.error) return <Failed error={s.error} retry={s.retry} />;
  if (!s.data) return <><div className="hero ghost"><i /></div><SkeletonRows /></>;
  const { album, tracks } = s.data;
  const open = tracks.filter((t) => t.downloadable && !saved[t.id]?.file);
  const inLib = tracks.length > 0 && tracks.every((t) => saved[t.id]?.inLibrary);
  return (
    <>
      <div className="hero"><Cover src={album.artwork} seed={album.title} eager /><div>
        <h1>{album.title}</h1><p>{album.artistId ? <a href={href('artist', album.artistId)}>{album.artist}</a> : album.artist}</p>
        <p className="muted">{[album.year, songs(tracks.length), total(tracks), album.license].filter(Boolean).join(' · ')}</p>
        <PlayButtons tracks={tracks} context={album.title} />
        <div className="btns">
          {open.length > 0 && <button className="btn" onClick={() => open.forEach((t) => useDownloads.getState().start(t))}><Icon name="download" size={18} />Скачать {open.length === tracks.length ? (album.kind ? 'всё' : 'альбом') : plural(open.length, 'трек', 'трека', 'треков')}</button>}
          <button className="btn" disabled={inLib || !tracks.length} onClick={async () => { for (const t of tracks) await useLibrary.getState().add(t); toast('Добавлено в «Мою музыку»'); }}><Icon name={inLib ? 'check' : 'plus'} size={18} />{inLib ? 'Добавлено' : 'Добавить'}</button>
        </div>
      </div></div>
      {tracks.length ? <TrackList tracks={tracks} context={album.title} numbered /> : <Empty icon="album" title="Здесь нет доступных треков" />}
      {album.externalUrl && <p className="pad"><a className="link" href={album.externalUrl} target="_blank" rel="noreferrer">Открыть в {sourceLabel(album.source)}</a></p>}
    </>
  );
}

export function ArtistPage({ id }: { id: string }) {
  const s = useAsync(`artist:${id}`, async () => cached(`artist:${id}`, 12 * HOUR, () => missing(id).artist(id)));
  const { artists, toggleArtist } = useLibrary();
  const [all, setAll] = useState(false);
  if (s.error) return <Failed error={s.error} retry={s.retry} />;
  if (!s.data) return <><div className="hero ghost"><i className="round" /></div><SkeletonRows /></>;
  const { artist, tracks, albums, related } = s.data;
  const on = artists.some((a) => a.id === artist.id);
  return (
    <>
      <div className="hero"><Cover src={artist.artwork} seed={artist.name} round eager /><div>
        <h1>{artist.name}</h1><p className="muted">{sourceLabel(artist.source)}</p>
        <PlayButtons tracks={tracks} context={artist.name} />
        <div className="btns"><button className="btn" aria-pressed={on} onClick={() => toggleArtist(artist)}><Icon name={on ? 'heartOn' : 'heart'} size={18} />{on ? 'В любимых' : 'В любимые'}</button></div>
      </div></div>
      {tracks.length > 0 ? <section><header><h2>Популярное</h2>{tracks.length > 6 && <button className="link" onClick={() => setAll(!all)}>{all ? 'Свернуть' : 'Все'}</button>}</header><TrackList tracks={tracks} context={artist.name} limit={all ? undefined : 6} /></section> : <Empty icon="music" title="Нет доступных треков" />}
      {albums.length > 0 && <Shelf title="Альбомы и синглы">{albums.map((a) => <AlbumCard key={a.id} album={a} />)}</Shelf>}
      {related.length > 0 && <Shelf title="Похожие исполнители">{related.map((a) => <ArtistCard key={a.id} artist={a} />)}</Shelf>}
    </>
  );
}

export function GenrePage({ id }: { id: string }) {
  const g = GENRES.find((x) => x.id === id);
  const s = useAsync(g ? `genre:${id}` : null, () => discover.genre(g!));
  if (!g) return <Empty icon="music" title="Такого жанра нет"><button className="btn" onClick={() => go('search')}>Все жанры</button></Empty>;
  if (s.error) return <><h1>{g.name}</h1><Failed error={s.error} retry={s.retry} /></>;
  const d = s.data;
  return (
    <>
      <h1>{g.name}</h1>
      {!d && <SkeletonRows />}
      {d && <>
        {d.charts.length > 0 && <RowShelf title="Популярное" note="Чарт Deezer" tracks={d.charts} />}
        {d.free.length > 0 && <RowShelf title="Полные треки" note="Независимые авторы на Audius" tracks={d.free} />}
        {d.albums.length > 0 && <Shelf title="Альбомы">{d.albums.map((a) => <AlbumCard key={a.id} album={a} />)}</Shelf>}
        {d.artists.length > 0 && <Shelf title="Исполнители">{d.artists.map((a) => <ArtistCard key={a.id} artist={a} />)}</Shelf>}
        {!d.charts.length && !d.free.length && <Empty icon="music" title="Сейчас в этом жанре пусто" />}
      </>}
    </>
  );
}

export function PlaylistPage({ id }: { id: string }) {
  const { playlists, tracks, updatePlaylist, deletePlaylist } = useLibrary();
  const p = playlists.find((x) => x.id === id);
  if (!p) return <Empty icon="playlist" title="Плейлист удалён"><button className="btn" onClick={() => go('library', 'playlists')}>Все плейлисты</button></Empty>;
  const list = p.trackIds.map((t) => tracks[t]).filter(Boolean);
  const { open } = useUi.getState();
  const free = list.filter((t) => t.downloadable && !t.file);
  return (
    <>
      <div className="hero"><label className="hero-cover" title="Сменить обложку"><PlaylistCover playlist={p} /><span><Icon name="edit" size={22} /></span><input id="playlist-cover" type="file" accept="image/*" className="sr" aria-label="Сменить обложку плейлиста" onChange={(e) => { const f = e.target.files?.[0]; if (f) setCover({ playlist: p }, f).catch((x: Error) => toast(x.message, { kind: 'error' })); }} /></label><div>
        <h1>{p.name}</h1><p className="muted">{list.length ? `${songs(list.length)} · ${total(list)}` : 'Пока пусто'}</p>
        <PlayButtons tracks={list} context={p.name} />
        <div className="btns">
          <button className="btn" onClick={() => open({ kind: 'prompt', title: 'Переименовать плейлист', value: p.name, ok: 'Сохранить', run: (name) => void updatePlaylist(id, { name }) })}><Icon name="edit" size={18} />Переименовать</button>
          {free.length > 0 && <button className="btn" onClick={() => free.forEach((t) => useDownloads.getState().start(t))}><Icon name="download" size={18} />Скачать {plural(free.length, 'трек', 'трека', 'треков')}</button>}
          <button className="btn" onClick={() => open({ kind: 'confirm', title: `Удалить плейлист «${p.name}»?`, text: 'Сами песни останутся в «Моей музыке».', ok: 'Удалить', run: () => { void deletePlaylist(id); go('library', 'playlists'); } })}><Icon name="trash" size={18} />Удалить</button>
        </div>
      </div></div>
      {list.length ? (
        <Sortable items={list} keyOf={(t) => t.id} nameOf={(t) => t.title}
          onMove={(from, to) => { const ids = list.map((t) => t.id); ids.splice(to, 0, ...ids.splice(from, 1)); void updatePlaylist(id, { trackIds: ids }); }}
          render={(t, i, handle) => <TrackRow track={t} playlistId={id} handle={handle} onPlay={() => usePlayer.getState().play(list, i, p.name)} />} />
      ) : <Empty icon="playlist" title="Добавьте первую песню" text="Откройте меню «⋯» у любой песни и выберите «Добавить в плейлист»."><button className="btn primary" onClick={() => go('search')}>Найти музыку</button><button className="btn" onClick={() => go('library', 'songs')}>Выбрать из моей музыки</button></Empty>}
    </>
  );
}
