import { useMemo } from 'react';
import { AlbumCard, ArtistCard, AsyncShelf, Shelf, TrackShelf } from '../components/bits';
import { Cover } from '../components/Cover';
import { Icon } from '../components/Icon';
import { useAsync } from '../lib/hooks';
import { songs } from '../lib/text';
import { discover } from '../providers';
import { GENRES } from '../providers/genres';
import { href } from '../router';
import { useLibrary } from '../stores/library';
import { usePlayer } from '../stores/player';
import { useSettings } from '../stores/settings';
import { useUi } from '../stores/ui';
import type { Artist, Track } from '../types';

const greeting = () => {
  const h = new Date().getHours();
  return h < 5 ? 'Доброй ночи' : h < 12 ? 'Доброе утро' : h < 18 ? 'Добрый день' : 'Добрый вечер';
};

/** «Моя волна»: свои файлы вперемежку с полными треками в любимом жанре. Музыка не кончается. */
function Wave({ genre }: { genre?: string }) {
  const online = useAsync(`wave:${genre ?? ''}`, () => discover.wave(genre));
  const tracks = useLibrary((s) => s.tracks);
  const on = usePlayer((s) => s.context === WAVE && s.index >= 0);
  const playing = usePlayer((s) => s.playing) && on;
  const own = useMemo(() => Object.values(tracks).filter((t) => t.file && !t.unplayable), [tracks]);
  const pool = useMemo(() => {
    const mine = [...own].sort(() => Math.random() - 0.5);
    const net = [...(online.data ?? [])].sort(() => Math.random() - 0.5);
    return net.length ? net.flatMap((t, i) => (i % 3 === 2 && mine.length ? [t, mine.shift()!] : [t])) : mine;
  }, [online.data, own]);
  const start = () => (on ? usePlayer.getState().toggle() : usePlayer.getState().play(pool, 0, WAVE));
  return (
    <button className={`wave-row ${playing ? 'on' : ''}`} onClick={start} disabled={!pool.length && !on} aria-label={playing ? 'Моя волна: пауза' : 'Включить мою волну'}>
      <svg viewBox="0 0 800 60" preserveAspectRatio="none" aria-hidden="true"><path d="M0 30Q50 8 100 30T200 30T300 30T400 30T500 30T600 30T700 30T800 30" /></svg>
      <Icon name={playing ? 'pause' : 'play'} size={34} />
      <b>{WAVE}</b>
      <span className="wave-covers">{pool.slice(0, 4).map((t) => <Cover key={t.id} src={t.artwork} coverId={t.coverId} seed={t.album ?? t.title} />)}</span>
    </button>
  );
}
const WAVE = 'Моя волна';

function Stats() {
  const { plays, listened } = useLibrary();
  const total = Object.values(plays).reduce((a, b) => a + b, 0);
  const h = Math.floor(listened / 3600);
  const m = Math.floor((listened % 3600) / 60);
  if (!total || listened < 60) return (
    <button className="invite" onClick={() => useUi.getState().open({ kind: 'import' })}><Icon name="plus" size={22} /><span className="names"><b>Добавить свою музыку</b><span>MP3, FLAC, M4A и WAV с этого устройства</span></span></button>
  );
  return (
    <p className="stats" aria-label={`Прослушано ${total}, время ${h} ч ${m} мин`}><b>{total.toLocaleString('ru')}</b><Icon name="music" size={18} /><span>за</span>{h > 0 && <><b>{h}</b><span>ч</span></>}<b>{m}</b><span>м</span></p>
  );
}

function Banners({ recent }: { recent: Track[] }) {
  const { favorites, tracks } = useLibrary();
  const loved = [...favorites].reverse().map((id) => tracks[id]).find((t) => t && (t.coverId || t.artwork));
  return (
    <div className="banners">
      <a href={href('library', 'history')}><span className={`collage n${Math.min(recent.length, 4)}`}>{recent.slice(0, 4).map((t) => <Cover key={t.id} src={t.artwork} coverId={t.coverId} seed={t.album ?? t.title} />)}</span><Icon name="clock" size={20} /><b>История</b><span>{recent.length ? 'Что вы слушали' : 'Пока пусто'}</span></a>
      <a href={href('library', 'favorites')}><span className="collage one">{loved && <Cover src={loved.artwork} coverId={loved.coverId} seed={loved.title} />}</span><Icon name="heartOn" size={20} /><b>Любимое</b><span>{favorites.size ? songs(favorites.size) : 'Пока пусто'}</span></a>
    </div>
  );
}

/** Любимые исполнители: сначала подписки, затем те, кого слушают чаще всего. */
function useTaste() {
  const { tracks, plays, favorites, artists } = useLibrary();
  return useMemo(() => {
    const score = new Map<string, { artist: Artist; n: number }>();
    for (const t of Object.values(tracks)) {
      const n = (plays[t.id] ?? 0) + (favorites.has(t.id) ? 3 : 0);
      if (!n || !t.artistId || t.source === 'local') continue;
      const s = score.get(t.artistId) ?? { artist: { id: t.artistId, source: t.source, name: t.artist, artwork: t.artwork }, n: 0 };
      s.n += n;
      score.set(t.artistId, s);
    }
    const top = [...score.values()].sort((a, b) => b.n - a.n).map((s) => s.artist);
    return { loved: [...artists, ...top.filter((a) => !artists.some((f) => f.id === a.id))].slice(0, 16) };
  }, [tracks, plays, favorites, artists]);
}

export function Home() {
  const name = useSettings((s) => s.name);
  const { history, tracks } = useLibrary();
  const { loved } = useTaste();
  const recent = history.map((h) => tracks[h.trackId]).filter(Boolean).slice(0, 20);
  // Подбор закрепляем за набором исполнителей, чтобы полка не прыгала после каждого трека.
  const seeds = loved.filter((a) => a.source !== 'itunes').slice(0, 4).map((a) => a.id);
  const lead = loved[0];

  const popular = useAsync('popular', discover.popular);
  const albums = useAsync('albums', discover.newAlbums);
  const playlists = useAsync('playlists', discover.playlists);
  const free = useAsync('free', discover.downloadable);
  const freeAlbums = useAsync('freeAlbums', discover.freeAlbums);
  const artists = useAsync('artists', discover.popularArtists);
  const genre = useMemo(() => {
    const n: Record<string, number> = {};
    for (const h of history.slice(0, 60)) { const g = tracks[h.trackId]?.source === 'audius' ? tracks[h.trackId].genre : undefined; if (g) n[g] = (n[g] ?? 0) + 1; }
    return Object.entries(n).sort((a, b) => b[1] - a[1])[0]?.[0];
  }, [history.length]);
  const mix = useAsync(seeds.length ? `mix:${seeds.join()}` : null, () => discover.forArtists(seeds));
  const because = useAsync(lead && lead.source !== 'itunes' ? `because:${lead.id}` : null, () => discover.like(lead.id, tracks[history[0]?.trackId]?.genre));

  return (
    <>
      <h1>{greeting()}{name && `, ${name}`}</h1>
      <Wave genre={genre} />
      <Banners recent={recent} />
      <Stats />

      <div className="group"><h2>Популярное</h2>
        <AsyncShelf sub title="Треки" state={popular}>{(d) => <TrackShelf sub title="Треки" note={d.label} tracks={d.tracks} context="Популярное" />}</AsyncShelf>
        <AsyncShelf sub title="Плейлисты" state={playlists}>{(d) => d.length > 0 && <Shelf sub title="Плейлисты">{d.map((a) => <AlbumCard key={a.id} album={a} />)}</Shelf>}</AsyncShelf>
        <AsyncShelf sub title="Исполнители" state={artists}>{(d) => d.length > 0 && <Shelf sub title="Исполнители">{d.map((a) => <ArtistCard key={a.id} artist={a} />)}</Shelf>}</AsyncShelf>
      </div>

      <div className="group"><h2>Для вас</h2>
        {recent.length > 0 && <TrackShelf sub title="Недавно прослушанное" tracks={recent} />}
        {seeds.length > 0 ? (
          <AsyncShelf sub title="Рекомендуем" state={mix}>{(t) => t.length > 0 && <TrackShelf sub title="Рекомендуем" note={`По мотивам: ${loved.slice(0, 3).map((a) => a.name).join(', ')}`} tracks={t} />}</AsyncShelf>
        ) : (
          <AsyncShelf sub title="Рекомендуем" state={free}>{(t) => t.length > 0 && <TrackShelf sub title="Рекомендуем" note="Станет личным, когда вы что-нибудь послушаете" tracks={t} />}</AsyncShelf>
        )}
        {loved.length > 0 && <Shelf sub title="Любимые исполнители">{loved.map((a) => <ArtistCard key={a.id} artist={a} />)}</Shelf>}
        {lead && because.data && because.data.length > 0 && <TrackShelf sub title={`Потому что вы слушаете ${lead.name}`} tracks={because.data} />}
      </div>

      <div className="group"><h2>Релизы</h2>
        <AsyncShelf sub title="Новые альбомы" state={albums}>{(d) => <Shelf sub title="Новые альбомы" note={d.label}>{d.albums.map((a) => <AlbumCard key={a.id} album={a} />)}</Shelf>}</AsyncShelf>
        <AsyncShelf sub title="Можно скачать целиком" state={freeAlbums}>{(d) => <Shelf sub title="Можно скачать целиком" note="Свободная лицензия, Internet Archive">{d.map((a) => <AlbumCard key={a.id} album={a} />)}</Shelf>}</AsyncShelf>
        {seeds.length > 0 && <AsyncShelf sub title="Треки для загрузки" state={free}>{(t) => t.length > 0 && <TrackShelf sub title="Треки для загрузки" tracks={t} />}</AsyncShelf>}
      </div>

      <Shelf title="Жанры">{GENRES.map((g) => <GenreTile key={g.id} id={g.id} />)}</Shelf>
    </>
  );
}

export function GenreTile({ id }: { id: string }) {
  const i = GENRES.findIndex((g) => g.id === id);
  const g = GENRES[i];
  return (
    <a className="genre" href={href('genre', g.id)} style={{ '--tone': g.tone } as React.CSSProperties}>
      <svg viewBox="0 0 100 100" aria-hidden="true"><g transform={`rotate(${i * 45 - 30} 50 50)`} fill="none" stroke="#fff" strokeOpacity=".28" strokeWidth="7">{[10, 19, 28, 37, 46].map((r) => <path key={r} d={`M${50 - r} 50a${r} ${r} 0 0 1 ${2 * r} 0`} />)}</g></svg>
      <b>{g.name}</b>
    </a>
  );
}
