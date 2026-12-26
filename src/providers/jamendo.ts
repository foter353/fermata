import { getJson, SourceError } from '../lib/http';
import type { Album, Artist, Quality, Track } from '../types';
import { rawId, type Provider } from './types';

interface JTrack {
  id: string; name: string; duration: number; artist_id: string; artist_name: string; album_id?: string; album_name?: string; image?: string; album_image?: string;
  audio: string; audiodownload: string; audiodownload_allowed: boolean; license_ccurl?: string; shareurl?: string; position?: number;
}
interface JAlbum { id: string; name: string; artist_id: string; artist_name: string; image?: string; releasedate?: string; shareurl?: string; tracks?: JTrack[] }
interface JArtist { id: string; name: string; image?: string; shareurl?: string }

const FORMAT: Record<Quality, string> = { low: 'mp31', standard: 'mp32', max: 'flac' };

/** Ключ Jamendo хранится на сервере, клиент обращается только к своему /api/jamendo. */
async function call<T>(path: string, params: Record<string, string | number>, signal?: AbortSignal): Promise<T[]> {
  const q = new URLSearchParams({ path, ...params } as Record<string, string>);
  const body = await getJson<{ headers: { status: string }; results: T[] }>(`api/jamendo?${q}`, signal);
  if (body.headers?.status !== 'success') throw new SourceError('Jamendo вернул ошибку');
  return body.results;
}

const toTrack = (t: JTrack, album?: JAlbum): Track => ({
  id: `jamendo:${t.id}`, source: 'jamendo', title: t.name, artist: t.artist_name ?? album?.artist_name, artistId: `jamendo:${t.artist_id ?? album?.artist_id}`,
  album: t.album_name ?? album?.name, albumId: (t.album_id ?? album?.id) && `jamendo:${t.album_id ?? album?.id}`, artwork: t.image || t.album_image || album?.image,
  duration: Number(t.duration), playback: 'full', downloadable: Boolean(t.audiodownload_allowed && t.audiodownload), license: 'Creative Commons',
  licenseUrl: t.license_ccurl, externalUrl: t.shareurl, trackNo: t.position,
});
const toAlbum = (a: JAlbum): Album => ({
  id: `jamendo:${a.id}`, source: 'jamendo', title: a.name, artist: a.artist_name, artistId: `jamendo:${a.artist_id}`, artwork: a.image,
  year: a.releasedate?.slice(0, 4), externalUrl: a.shareurl, license: 'Creative Commons',
});
const toArtist = (a: JArtist): Artist => ({ id: `jamendo:${a.id}`, source: 'jamendo', name: a.name, artwork: a.image || undefined, externalUrl: a.shareurl });

const one = async (track: Track, quality: Quality) => {
  const [t] = await call<JTrack>('tracks', { id: rawId(track.id), audioformat: FORMAT[quality], audiodlformat: FORMAT[quality] });
  if (!t) throw new SourceError('Трек удалён из Jamendo');
  return t;
};
const ext = (q: Quality) => (q === 'max' ? 'flac' : 'mp3');

export const jamendo: Provider = {
  id: 'jamendo',
  label: 'Jamendo',
  async search(q, page, signal) {
    const [t, al, ar] = await Promise.all([
      call<JTrack>('tracks', { search: q, limit: 30, offset: page * 30, imagesize: 500 }, signal),
      page ? [] : call<JAlbum>('albums', { namesearch: q, limit: 10, imagesize: 500 }, signal),
      page ? [] : call<JArtist>('artists', { namesearch: q, limit: 5 }, signal),
    ]);
    return { tracks: t.map((x) => toTrack(x)), albums: al.map(toAlbum), artists: ar.map(toArtist) };
  },
  async album(id) {
    const list = await call<JTrack>('tracks', { album_id: rawId(id), limit: 100, order: 'id', imagesize: 500 });
    const [head] = await call<JAlbum>('albums', { id: rawId(id), imagesize: 500 });
    if (!head) throw new SourceError('Альбом не найден');
    return { album: toAlbum(head), tracks: list.map((t) => toTrack(t, head)).sort((a, b) => (a.trackNo ?? 0) - (b.trackNo ?? 0)) };
  },
  async artist(id) {
    const artist_id = rawId(id);
    const [[head], t, al] = await Promise.all([
      call<JArtist>('artists', { id: artist_id }),
      call<JTrack>('tracks', { artist_id, limit: 30, order: 'popularity_total', imagesize: 500 }),
      call<JAlbum>('albums', { artist_id, limit: 40, order: 'releasedate_desc', imagesize: 500 }),
    ]);
    if (!head) throw new SourceError('Исполнитель не найден');
    return { artist: toArtist(head), tracks: t.map((x) => toTrack(x)), albums: al.map(toAlbum), related: [] };
  },
  stream: async (track, q) => ({ url: (await one(track, q)).audio, ext: ext(q) }),
  async download(track, q) {
    const t = await one(track, q);
    if (!t.audiodownload_allowed) throw new SourceError('Автор закрыл загрузку этого трека');
    return { url: t.audiodownload, ext: ext(q) };
  },
};
