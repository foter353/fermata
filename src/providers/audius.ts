import { getJson, SourceError } from '../lib/http';
import type { Album, Artist, Track } from '../types';
import { rawId, type Provider } from './types';

const API = 'https://api.audius.co/v1';
const APP = 'Fermata';

interface Pics { '150x150'?: string; '480x480'?: string; '1000x1000'?: string }
interface AuUser { id: string; name: string; handle: string; profile_picture?: Pics; track_count?: number }
interface AuTrack {
  id: string; title: string; duration: number; genre?: string; artwork?: Pics; user: AuUser; permalink?: string; license?: string | null;
  is_downloadable?: boolean; is_download_gated?: boolean; is_stream_gated?: boolean; is_delete?: boolean; orig_filename?: string;
  access?: { stream: boolean; download: boolean };
}
interface AuPlaylist { id: string; playlist_name: string; is_album: boolean; artwork?: Pics; user: AuUser; track_count?: number; release_date?: string; permalink?: string }

const call = async <T>(path: string, params: Record<string, string | number> = {}, signal?: AbortSignal) =>
  (await getJson<{ data: T }>(`${API}/${path}?${new URLSearchParams({ ...params, app_name: APP } as Record<string, string>)}`, signal)).data;

const pic = (p?: Pics) => p?.['480x480'] ?? p?.['1000x1000'] ?? p?.['150x150'];
const web = (p?: string) => (p ? `https://audius.co${p.startsWith('/') ? '' : '/'}${p}` : undefined);

const open = (t: AuTrack) => !t.is_delete && !t.is_stream_gated && t.access?.stream !== false && t.duration > 0;
const toTrack = (t: AuTrack): Track => {
  const downloadable = Boolean(t.is_downloadable && !t.is_download_gated && t.access?.download);
  return {
    id: `audius:${t.id}`, source: 'audius', title: t.title, artist: t.user.name, artistId: `audius:${t.user.id}`, artwork: pic(t.artwork),
    duration: t.duration, playback: 'full', downloadable, license: downloadable ? 'Загрузка разрешена автором' : undefined,
    externalUrl: web(t.permalink), genre: t.genre,
  };
};
const toAlbum = (p: AuPlaylist): Album => ({
  id: `audius:${p.id}`, source: 'audius', title: p.playlist_name, artist: p.user.name, artistId: `audius:${p.user.id}`, artwork: pic(p.artwork),
  year: p.release_date?.slice(0, 4), trackCount: p.track_count, externalUrl: web(p.permalink), kind: p.is_album ? undefined : 'playlist',
});
const toArtist = (u: AuUser): Artist => ({
  id: `audius:${u.id}`, source: 'audius', name: u.name, artwork: pic(u.profile_picture), externalUrl: `https://audius.co/${u.handle}`,
});
const tracks = (l: AuTrack[] | null) => (l ?? []).filter(open).map(toTrack);

export const audius: Provider = {
  id: 'audius',
  label: 'Audius',
  async search(q, page, signal) {
    const [t, users, lists] = await Promise.all([
      call<AuTrack[]>('tracks/search', { query: q, limit: 30, offset: page * 30 }, signal),
      page ? [] : call<AuUser[]>('users/search', { query: q, limit: 6 }, signal),
      page ? [] : call<AuPlaylist[]>('playlists/search', { query: q, limit: 20 }, signal),
    ]);
    return {
      tracks: tracks(t),
      artists: (users ?? []).filter((u) => u.track_count).map(toArtist),
      albums: (lists ?? []).filter((p) => p.is_album && p.track_count).map(toAlbum),
    };
  },
  async album(id) {
    const [head, list] = await Promise.all([
      call<AuPlaylist[]>(`playlists/${rawId(id)}`),
      call<AuTrack[]>(`playlists/${rawId(id)}/tracks`),
    ]);
    if (!head?.[0]) throw new SourceError('Альбом не найден');
    const album = toAlbum(head[0]);
    return { album, tracks: tracks(list).map((t, i) => ({ ...t, ...(album.kind ? {} : { album: album.title, albumId: album.id }), artwork: t.artwork ?? album.artwork, trackNo: i + 1 })) };
  },
  async artist(id) {
    const [user, list, albums] = await Promise.all([
      call<AuUser>(`users/${rawId(id)}`),
      call<AuTrack[]>(`users/${rawId(id)}/tracks`, { limit: 50, sort: 'plays' }),
      call<AuPlaylist[]>(`users/${rawId(id)}/albums`, { limit: 20 }),
    ]);
    return { artist: toArtist(user), tracks: tracks(list), albums: (albums ?? []).map(toAlbum), related: [] };
  },
  async stream(track) {
    return { url: `${API}/tracks/${rawId(track.id)}/stream?app_name=${APP}`, ext: 'mp3' };
  },
  async download(track, quality) {
    // Разрешение проверяем заново: автор мог закрыть загрузку после того, как трек попал в список.
    const t = await call<AuTrack>(`tracks/${rawId(track.id)}`);
    if (!toTrack(t).downloadable) throw new SourceError('Автор закрыл загрузку этого трека');
    if (quality !== 'max') return this.stream(track, quality);
    return { url: `${API}/tracks/${rawId(track.id)}/download?app_name=${APP}`, ext: t.orig_filename?.match(/\.(\w{2,4})$/)?.[1].toLowerCase() ?? 'mp3' };
  },
};

export const audiusExtra = {
  playlists: async (limit = 20) =>
    ((await call<AuPlaylist[]>('playlists/trending', { limit, time: 'week' })) ?? []).filter((p) => !p.is_album && p.track_count && p.artwork).map(toAlbum),
  trending: async (genre?: string, time: 'week' | 'month' | 'allTime' = 'week', limit = 60) =>
    tracks(await call<AuTrack[]>('tracks/trending', { limit, time, ...(genre ? { genre } : {}) })),
};
