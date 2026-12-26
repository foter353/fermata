import { getJson, SourceError } from '../lib/http';
import type { Album, Artist, Track } from '../types';
import { rawId, type Provider } from './types';

interface ItItem {
  wrapperType: string; collectionType?: string; trackId: number; trackName: string; artistName: string; artistId: number;
  collectionId?: number; collectionName?: string; artworkUrl100?: string; trackTimeMillis?: number; previewUrl?: string;
  trackViewUrl?: string; collectionViewUrl?: string; artistLinkUrl?: string; releaseDate?: string; trackCount?: number; trackNumber?: number;
  primaryGenreName?: string;
}

const call = async (path: string, params: Record<string, string>, signal?: AbortSignal) =>
  (await getJson<{ results: ItItem[] }>(`https://itunes.apple.com/${path}?${new URLSearchParams(params)}`, signal)).results;

const art = (u?: string) => u?.replace(/\/\d+x\d+bb/, '/600x600bb');
const toTrack = (t: ItItem): Track => ({
  id: `itunes:${t.trackId}`, source: 'itunes', title: t.trackName, artist: t.artistName, artistId: `itunes:${t.artistId}`,
  album: t.collectionName, albumId: t.collectionId ? `itunes:${t.collectionId}` : undefined, artwork: art(t.artworkUrl100),
  duration: (t.trackTimeMillis ?? 0) / 1000, playback: 'preview', downloadable: false, externalUrl: t.trackViewUrl, trackNo: t.trackNumber,
  genre: t.primaryGenreName,
});
const toAlbum = (a: ItItem): Album => ({
  id: `itunes:${a.collectionId}`, source: 'itunes', title: a.collectionName ?? '', artist: a.artistName, artistId: `itunes:${a.artistId}`,
  artwork: art(a.artworkUrl100), year: a.releaseDate?.slice(0, 4), trackCount: a.trackCount, externalUrl: a.collectionViewUrl,
});
const toArtist = (a: ItItem): Artist => ({ id: `itunes:${a.artistId}`, source: 'itunes', name: a.artistName, externalUrl: a.artistLinkUrl, note: a.primaryGenreName });
const isTrack = (r: ItItem) => r.wrapperType === 'track' && Boolean(r.previewUrl);

/** Резервный официальный каталог: включается, если Deezer недоступен в стране пользователя. */
export const itunes: Provider = {
  id: 'itunes',
  label: 'Apple Music',
  async search(q, page, signal) {
    const media = { term: q, media: 'music' };
    const [t, al, ar] = await Promise.all([
      call('search', { ...media, entity: 'song', limit: '30', offset: String(page * 30) }, signal),
      page ? [] : call('search', { ...media, entity: 'album', limit: '14' }, signal),
      page ? [] : call('search', { ...media, entity: 'musicArtist', limit: '8' }, signal),
    ]);
    return { tracks: t.filter(isTrack).map(toTrack), albums: al.map(toAlbum), artists: ar.map(toArtist) };
  },
  async album(id) {
    const [head, ...rest] = await call('lookup', { id: rawId(id), entity: 'song' });
    if (!head) throw new SourceError('Альбом не найден');
    return { album: toAlbum(head), tracks: rest.filter(isTrack).map(toTrack) };
  },
  async artist(id) {
    const [t, al] = await Promise.all([
      call('lookup', { id: rawId(id), entity: 'song', limit: '20' }),
      call('lookup', { id: rawId(id), entity: 'album', limit: '40' }),
    ]);
    if (!t[0]) throw new SourceError('Исполнитель не найден');
    const albums = al.slice(1).map(toAlbum).sort((a, b) => (b.year ?? '').localeCompare(a.year ?? ''));
    return { artist: { ...toArtist(t[0]), artwork: albums[0]?.artwork }, tracks: t.filter(isTrack).map(toTrack), albums, related: [] };
  },
  async stream(track) {
    const t = (await call('lookup', { id: rawId(track.id) }))[0];
    if (!t?.previewUrl) throw new SourceError('Для этого трека нет фрагмента');
    return { url: t.previewUrl, ext: 'm4a' };
  },
};
