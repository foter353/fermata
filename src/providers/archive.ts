import { getJson, SourceError } from '../lib/http';
import { matchScore, norm } from '../lib/text';
import type { Album, Artist, Quality, Track, Variant } from '../types';
import { EMPTY, rawId, type Provider } from './types';

/**
 * Internet Archive, коллекция netlabels: релизы, которые лейблы сами выложили под Creative Commons.
 * Общую коллекцию пользовательских загрузок намеренно не используем — лицензиям в ней нельзя доверять.
 */
const BASE = 'collection:netlabels AND mediatype:audio AND licenseurl:*creativecommons*';

interface Doc { identifier: string; title?: string | string[]; creator?: string | string[]; licenseurl?: string; year?: number; publicdate?: string }
interface IaFile { name: string; format: string; length?: string; title?: string; artist?: string; creator?: string; track?: string; size?: string; private?: string }
interface Item { metadata?: Doc & { date?: string }; files?: IaFile[] }

const first = (v?: string | string[]) => (Array.isArray(v) ? v[0] : v) ?? '';
/** «[MIXG031] Piano - Vice Versa» → «Piano - Vice Versa» */
const clean = (t: string) => t.replace(/^\s*[[(][^\])]{2,16}[\])]\s*/, '').replace(/\s*[[(][a-z]+[-_ ]?\d+[\])]\s*$/i, '').trim() || t;
const licenseName = (url?: string) => {
  if (!url) return undefined;
  if (/publicdomain|zero/.test(url)) return 'CC0 / общественное достояние';
  const kind = url.match(/licenses\/([a-z-]+)/)?.[1];
  return kind ? `CC ${kind.toUpperCase()}` : 'Creative Commons';
};
const fileUrl = (id: string, name: string) => `https://archive.org/download/${encodeURIComponent(id)}/${name.split('/').map(encodeURIComponent).join('/')}`;
const artistId = (name: string) => `archive:${name}`;

const query = async (q: string, rows: number, sort: string, page = 1, signal?: AbortSignal) => {
  const p = new URLSearchParams({ q, rows: String(rows), page: String(page), output: 'json', 'sort[]': sort });
  for (const f of ['identifier', 'title', 'creator', 'licenseurl', 'year', 'publicdate']) p.append('fl[]', f);
  return (await getJson<{ response?: { docs: Doc[] } }>(`https://archive.org/advancedsearch.php?${p}`, signal)).response?.docs ?? [];
};

const toAlbum = (d: Doc, artwork?: string): Album => {
  const artist = first(d.creator);
  let title = clean(first(d.title) || d.identifier);
  if (artist && norm(title).startsWith(`${norm(artist)} `)) title = title.replace(/^.*?\s[-–—:]\s/, '') || title;
  return {
    id: `archive:${d.identifier}`, source: 'archive', title, artist: artist || 'Разные исполнители', artistId: artist ? artistId(artist) : undefined,
    artwork: artwork ?? `https://archive.org/services/img/${encodeURIComponent(d.identifier)}`,
    year: d.year ? String(d.year) : undefined, license: licenseName(d.licenseurl), externalUrl: `https://archive.org/details/${d.identifier}`,
  };
};

const seconds = (l?: string) => (l?.includes(':') ? l.split(':').reduce((s, p) => s * 60 + Number(p), 0) : Number(l)) || 0;
const EXT: Record<string, Quality> = { mp3: 'standard', flac: 'max', wav: 'max' };

function parseItem(item: Item): { album: Album; tracks: Track[] } {
  const meta = item.metadata;
  if (!meta) throw new SourceError('Релиз удалён из архива');
  const files = (item.files ?? []).filter((f) => f.private !== 'true');
  const image = files
    .filter((f) => /^(jpeg|png|jpg)$/i.test(f.format) && Number(f.size) < 3e6 && !/spectrogram|_thumb|__ia/i.test(f.name) && !files.some((a) => /\.mp3$/i.test(a.name) && a.name.slice(0, -4) === f.name.replace(/\.\w+$/, '')))
    .sort((a, b) => Number(/cover|front|folder/i.test(b.name)) - Number(/cover|front|folder/i.test(a.name)) || Number(b.size) - Number(a.size))[0];
  const album = toAlbum(meta, image && fileUrl(meta.identifier, image.name));

  const groups = new Map<string, { info: IaFile; variants: Variant[] }>();
  for (const f of files) {
    const m = f.name.match(/^(.*?)(_64kb|_vbr|_128kb)?\.(mp3|flac|wav)$/i);
    if (!m) continue;
    const g = groups.get(m[1]) ?? { info: f, variants: [] };
    g.info = { ...f, ...Object.fromEntries(Object.entries(g.info).filter(([, v]) => v)) };
    const ext = m[3].toLowerCase();
    g.variants.push({ quality: m[2]?.toLowerCase() === '_64kb' ? 'low' : EXT[ext], url: fileUrl(meta.identifier, f.name), ext, size: Number(f.size) || undefined });
    groups.set(m[1], g);
  }
  const tracks = [...groups].map(([base, { info, variants }], i): Track => ({
    id: `archive:${meta.identifier}/${base}`, source: 'archive',
    title: info.title || base.split('/').pop()!.replace(/^\d+[\s._-]*/, '').replace(/_/g, ' '),
    artist: info.artist || info.creator || first(meta.creator) || album.artist, artistId: album.artistId,
    album: album.title, albumId: album.id, artwork: album.artwork, duration: seconds(info.length), playback: 'full', downloadable: true,
    license: album.license, licenseUrl: meta.licenseurl, externalUrl: album.externalUrl, variants, trackNo: parseInt(info.track ?? '', 10) || i + 1,
  }));
  return { album: { ...album, trackCount: tracks.length }, tracks: tracks.sort((a, b) => a.trackNo! - b.trackNo!) };
}

const load = async (identifier: string, signal?: AbortSignal) =>
  parseItem(await getJson<Item>(`https://archive.org/metadata/${encodeURIComponent(identifier)}`, signal));

const pick = (track: Track, quality: Quality) => {
  const v = track.variants ?? [];
  const order: Quality[] = quality === 'low' ? ['low', 'standard', 'max'] : quality === 'max' ? ['max', 'standard', 'low'] : ['standard', 'low', 'max'];
  const found = order.map((q) => v.find((x) => x.quality === q)).find(Boolean);
  if (!found) throw new SourceError('Файл не найден в архиве');
  return { url: found.url, ext: found.ext };
};

export const archive: Provider = {
  id: 'archive',
  label: 'Internet Archive',
  async search(q, page, signal) {
    const words = norm(q);
    if (!words) return EMPTY;
    const and = words.split(' ').join(' AND ');
    // Кроме названия и автора ищем по темам: так «ambient piano» или «jazz» находят свободную музыку.
    const [named, tagged] = await Promise.all([
      query(`${BASE} AND (title:(${and}) OR creator:(${and}))`, 12, 'downloads desc', page + 1, signal),
      query(`${BASE} AND subject:(${and})`, 6, 'downloads desc', page + 1, signal),
    ]);
    const docs = [...named, ...tagged.filter((t) => !named.some((n) => n.identifier === t.identifier))];
    const picks = [...named.slice(0, 5), ...docs.slice(named.length, named.length + 3)];
    const items = await Promise.allSettled(picks.map((d) => load(d.identifier, signal)));
    const tracks = items
      .flatMap((r, i) => (r.status === 'fulfilled' ? r.value.tracks : []).map((t, n) => ({ t, n, tagged: i >= Math.min(named.length, 5) })))
      .map((x) => ({ ...x, s: matchScore(q, x.t.title, `${x.t.artist} ${x.t.album}`) }))
      .filter((x) => x.s >= 60 || (x.tagged && x.n < 4))
      .sort((a, b) => b.s - a.s)
      .slice(0, 24)
      .map((x) => x.t);
    const names = [...new Set(docs.map((d) => first(d.creator)).filter((n) => n && norm(n).includes(words)))].slice(0, 3);
    return { tracks, albums: docs.map((d) => toAlbum(d)), artists: page ? [] : names.map((name): Artist => ({ id: artistId(name), source: 'archive', name })) };
  },
  album: (id) => load(rawId(id)),
  async artist(id) {
    const name = rawId(id);
    const docs = await query(`${BASE} AND creator:"${name.replace(/["\\]/g, ' ')}"`, 30, 'date desc');
    const items = await Promise.allSettled(docs.slice(0, 4).map((d) => load(d.identifier)));
    const tracks = items.flatMap((r) => (r.status === 'fulfilled' ? r.value.tracks : [])).slice(0, 30);
    return { artist: { id, source: 'archive', name, artwork: tracks[0]?.artwork }, tracks, albums: docs.map((d) => toAlbum(d)), related: [] };
  },
  stream: async (track, quality) => pick(track, quality),
  download: async (track, quality) => pick(track, quality),
};

export const archiveExtra = {
  newest: async () => (await query(`${BASE} AND creator:*`, 24, 'publicdate desc')).map((d) => toAlbum(d)),
  popular: async () => (await query(`${BASE} AND creator:*`, 24, 'week desc')).map((d) => toAlbum(d)),
};
