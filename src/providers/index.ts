import { cached } from '../lib/http';
import type { Album, Artist, SourceId, Track } from '../types';
import { archive, archiveExtra } from './archive';
import { audius, audiusExtra } from './audius';
import { serverConfig } from './config';
import { deezer, deezerExtra } from './deezer';
import type { Genre } from './genres';
import { itunes } from './itunes';
import { jamendo } from './jamendo';
import type { Provider } from './types';

const all: Record<Exclude<SourceId, 'local'>, Provider> = { deezer, itunes, audius, archive, jamendo };

export const provider = (id: SourceId): Provider | undefined => (id === 'local' ? undefined : all[id]);
export const providerFor = (entityId: string) => provider(entityId.slice(0, entityId.indexOf(':')) as SourceId);
export const sourceLabel = (id: SourceId) => provider(id)?.label ?? 'Ваш файл';

/** Официальный каталог: Deezer, а если он пуст или недоступен (например, в вашей стране) — Apple. */
const official: Provider = {
  ...deezer,
  async search(q, page, signal) {
    let failure: unknown;
    try {
      const r = await deezer.search(q, page, signal);
      if (page || r.tracks.length || r.artists.length || r.albums.length) return r;
    } catch (e) {
      if (signal?.aborted) throw e;
      failure = e;
    }
    try {
      return await itunes.search(q, page, signal);
    } catch (e) {
      throw failure ?? e;
    }
  },
};

export const searchProviders = async (): Promise<Provider[]> => [
  official, audius, archive, ...((await serverConfig())?.jamendo ? [jamendo] : []),
];

const HOUR = 3_600_000;

/** Источник данных для витрины. Всё кэшируется, поэтому главная открывается и без сети. */
export const discover = {
  popular: () =>
    cached('popular', HOUR, async (): Promise<{ label: string; tracks: Track[] }> => {
      const official = await deezerExtra.chartTracks().catch(() => []);
      if (official.length) return { label: 'Чарт Deezer', tracks: official };
      return { label: 'В тренде на Audius', tracks: (await audiusExtra.trending()).slice(0, 40) };
    }),
  newAlbums: () =>
    cached('newAlbums', 3 * HOUR, async (): Promise<{ label: string; albums: Album[] }> => {
      const albums = await deezerExtra.selection().catch(() => []);
      if (albums.length) return { label: 'Свежий выбор редакции Deezer', albums };
      return { label: 'Новые релизы в Internet Archive', albums: await archiveExtra.newest() };
    }),
  playlists: () => cached('playlists', 3 * HOUR, () => audiusExtra.playlists()),
  /** «Моя волна»: полные треки в жанре, который слушают чаще всего. */
  wave: (genre?: string) =>
    cached(`wave:${genre ?? ''}`, HOUR, async () => {
      const list = await audiusExtra.trending(genre, 'week', 60);
      return list.length > 5 ? list : audiusExtra.trending(undefined, 'week', 60);
    }),
  freeAlbums: () => cached('freeAlbums', 3 * HOUR, archiveExtra.popular),
  downloadable: () =>
    cached('downloadable', HOUR, async () => {
      const lists = await Promise.allSettled([audiusExtra.trending(undefined, 'month', 100), audiusExtra.trending(undefined, 'allTime', 100), audiusExtra.trending('Electronic', 'month', 100)]);
      if (lists.every((l) => l.status === 'rejected')) throw (lists[0] as PromiseRejectedResult).reason;
      const seen = new Map(lists.flatMap((l) => (l.status === 'fulfilled' ? l.value : [])).filter((t) => t.downloadable).map((t) => [t.id, t]));
      const perArtist = new Map<string, number>();
      return [...seen.values()].filter((t) => {
        const n = (perArtist.get(t.artist) ?? 0) + 1;
        perArtist.set(t.artist, n);
        return n <= 2; // чтобы полку не занял один автор
      }).slice(0, 24);
    }),
  popularArtists: () => cached('popularArtists', 3 * HOUR, () => deezerExtra.chartArtists()),
  genre: (g: Genre) =>
    cached(`genre:${g.id}`, HOUR, async () => {
      const none = Promise.resolve([]);
      const [charts, albums, artists, free] = await Promise.allSettled([
        g.deezer ? deezerExtra.chartTracks(g.deezer, 30) : none,
        g.deezer ? deezerExtra.chartAlbums(g.deezer) : none,
        g.deezer ? deezerExtra.chartArtists(g.deezer) : none,
        audiusExtra.trending(g.audius, 'month', 50),
      ]);
      if (charts.status === 'rejected' && free.status === 'rejected') throw charts.reason;
      const ok = <T,>(r: PromiseSettledResult<T[]>) => (r.status === 'fulfilled' ? r.value : []);
      return { charts: ok<Track>(charts), albums: ok<Album>(albums), artists: ok<Artist>(artists), free: ok<Track>(free) };
    }),
  /** Подбор по вкусу: по нескольким исполнителям, которых слушают чаще всего. */
  forArtists: (ids: string[]) =>
    cached(`for:${ids.join()}`, 6 * HOUR, async () => {
      const lists = await Promise.all(ids.map((id) => discover.like(id).catch(() => [] as Track[])));
      const out: Track[] = [];
      for (let i = 0; i < 20; i++) for (const l of lists) if (l[i] && !out.some((t) => t.id === l[i].id)) out.push(l[i]);
      return out.slice(0, 24);
    }),
  like: async (artistId: string, genre?: string): Promise<Track[]> => {
    if (artistId.startsWith('deezer:')) return deezerExtra.radio(artistId, 25);
    if (artistId.startsWith('audius:')) return audiusExtra.trending(genre, 'month', 40);
    const p = providerFor(artistId);
    return p ? (await p.artist(artistId)).tracks : [];
  },
  /** Продолжение, когда очередь закончилась: только полные треки, а не 30-секундные фрагменты. */
  continuation: async (track: Track): Promise<Track[]> => {
    if (track.source === 'archive' || track.source === 'jamendo') {
      const own = track.artistId ? await discover.like(track.artistId).catch(() => []) : [];
      if (own.length > 1) return own;
    }
    const genre = track.source === 'audius' ? track.genre : undefined;
    return audiusExtra.trending(genre, 'month', 40);
  },
};
