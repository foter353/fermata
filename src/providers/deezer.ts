import { getJson, getJsonp, SourceError } from '../lib/http';
import type { Album, Artist, Track } from '../types';
import { serverConfig } from './config';
import { rawId, type Provider } from './types';

interface DzArtist { id: number; name: string; picture_medium?: string; picture_xl?: string; link?: string; nb_fan?: number }
interface DzAlbum { id: number; title: string; cover_medium?: string; cover_big?: string; cover_xl?: string; artist?: DzArtist; nb_tracks?: number; release_date?: string; link?: string; record_type?: string }
interface DzTrack { id: number; title: string; duration: number; preview: string; link: string; artist: DzArtist; album?: DzAlbum; track_position?: number }
interface List<T> { data: T[] }

async function call<T>(path: string, params: Record<string, string | number> = {}, signal?: AbortSignal): Promise<T> {
  const useProxy = (await serverConfig())?.deezer;
  const url = new URL(useProxy ? 'api/deezer' : `https://api.deezer.com/${path}`, useProxy ? location.href : undefined);
  url.hash = '';
  if (useProxy) url.search = '';
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  if (useProxy) url.searchParams.set('path', path);
  const body = await (useProxy ? getJson<T>(url.href, signal) : getJsonp<T>(url, signal));
  const error = (body as { error?: { message?: string; code?: number } }).error;
  if (error) throw new SourceError(error.code === 4 ? 'Слишком много запросов, попробуйте чуть позже' : 'Deezer вернул ошибку');
  return body;
}

const toTrack = (t: DzTrack, album?: DzAlbum): Track => {
  const al = t.album ?? album;
  return {
    id: `deezer:${t.id}`, source: 'deezer', title: t.title, artist: t.artist.name, artistId: `deezer:${t.artist.id}`,
    album: al?.title, albumId: al && `deezer:${al.id}`, artwork: al?.cover_xl ?? al?.cover_big ?? al?.cover_medium,
    duration: t.duration, playback: 'preview', downloadable: false, externalUrl: t.link, trackNo: t.track_position,
  };
};
const toAlbum = (a: DzAlbum, artist?: DzArtist): Album => ({
  id: `deezer:${a.id}`, source: 'deezer', title: a.title, artist: (a.artist ?? artist)?.name ?? '', artistId: (a.artist ?? artist) && `deezer:${(a.artist ?? artist)!.id}`,
  artwork: a.cover_xl ?? a.cover_big ?? a.cover_medium, year: a.release_date?.slice(0, 4), trackCount: a.nb_tracks, externalUrl: a.link,
});
const toArtist = (a: DzArtist): Artist => ({
  id: `deezer:${a.id}`, source: 'deezer', name: a.name, artwork: a.picture_xl ?? a.picture_medium, externalUrl: a.link ?? `https://www.deezer.com/artist/${a.id}`,
});

const playable = (t: DzTrack) => Boolean(t.preview);
const tracks = (l: List<DzTrack>) => l.data.filter(playable).map((t) => toTrack(t));

export const deezer: Provider = {
  id: 'deezer',
  label: 'Deezer',
  async search(q, page, signal) {
    const [t, al, ar] = await Promise.all([
      call<List<DzTrack>>('search', { q, limit: 30, index: page * 30 }, signal),
      page ? { data: [] } : call<List<DzAlbum>>('search/album', { q, limit: 14 }, signal),
      page ? { data: [] } : call<List<DzArtist>>('search/artist', { q, limit: 10 }, signal),
    ]);
    return { tracks: tracks(t), albums: al.data.map((a) => toAlbum(a)), artists: ar.data.map(toArtist) };
  },
  async album(id) {
    const a = await call<DzAlbum & { tracks: List<DzTrack> }>(`album/${rawId(id)}`);
    return { album: toAlbum(a), tracks: a.tracks.data.map((t, i) => ({ ...toTrack(t, a), trackNo: i + 1 })) };
  },
  async artist(id) {
    const base = `artist/${rawId(id)}`;
    const [a, top, albums, related] = await Promise.all([
      call<DzArtist>(base),
      call<List<DzTrack>>(`${base}/top`, { limit: 20 }),
      call<List<DzAlbum>>(`${base}/albums`, { limit: 40 }),
      call<List<DzArtist>>(`${base}/related`, { limit: 12 }),
    ]);
    const sorted = albums.data.sort((x, y) => (y.release_date ?? '').localeCompare(x.release_date ?? ''));
    return { artist: toArtist(a), tracks: tracks(top), albums: sorted.map((x) => toAlbum(x, a)), related: related.data.map(toArtist) };
  },
  async stream(track) {
    const t = await call<DzTrack>(`track/${rawId(track.id)}`);
    if (!t.preview) throw new SourceError('Для этого трека нет фрагмента');
    return { url: t.preview, ext: 'mp3' };
  },
};

export const deezerExtra = {
  chartTracks: async (genre = 0, limit = 40) => tracks(await call<List<DzTrack>>(`chart/${genre}/tracks`, { limit })),
  chartAlbums: async (genre = 0, limit = 20) => (await call<List<DzAlbum>>(`chart/${genre}/albums`, { limit })).data.map((a) => toAlbum(a)),
  chartArtists: async (genre = 0, limit = 16) => (await call<List<DzArtist>>(`chart/${genre}/artists`, { limit })).data.map(toArtist),
  selection: async () => (await call<List<DzAlbum>>('editorial/0/selection')).data.map((a) => toAlbum(a)),
  radio: async (artistId: string, limit = 20) => tracks(await call<List<DzTrack>>(`artist/${rawId(artistId)}/radio`, { limit })),
  related: async (artistId: string, limit = 12) => (await call<List<DzArtist>>(`artist/${rawId(artistId)}/related`, { limit })).data.map(toArtist),
};
