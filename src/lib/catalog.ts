import { useMemo } from 'react';
import { useLibrary } from '../stores/library';
import type { Album, Track } from '../types';
import { searchKey } from './text';

export const compare = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' }).compare;
export type Sort = 'date' | 'title' | 'artist';
export interface Artist { name: string; tracks: Track[] }

/**
 * Списки, отсортированные и сгруппированные один раз на каждое изменение библиотеки.
 * Разделы берут готовое, поэтому открываются сразу и ничего не читают заново.
 */
export class Catalog {
  readonly all: Track[];
  private sorts: Partial<Record<Sort, Track[]>> = {};
  private memo = new Map<string, unknown>();
  constructor(tracks: Record<string, Track>, private albums: Record<string, Album>) {
    this.all = Object.values(tracks);
  }
  private once<T>(key: string, make: () => T): T {
    if (!this.memo.has(key)) this.memo.set(key, make());
    return this.memo.get(key) as T;
  }
  sorted(by: Sort): Track[] {
    return (this.sorts[by] ??= [...this.all].sort(
      by === 'date' ? (a, b) => b.addedAt - a.addedAt
        : by === 'title' ? (a, b) => compare(a.title, b.title)
          : (a, b) => compare(a.artist, b.artist) || compare(this.albumTitle(a), this.albumTitle(b)) || (a.trackNo ?? 0) - (b.trackNo ?? 0) || compare(a.title, b.title),
    ));
  }
  albumTitle = (t: Track) => (t.albumId && this.albums[t.albumId]?.title) || '';
  get artists(): Artist[] {
    return this.once('artists', () => {
      const map = new Map<string, Track[]>();
      for (const t of this.sorted('artist')) (map.get(t.artist) ?? map.set(t.artist, []).get(t.artist)!).push(t);
      return [...map].map(([name, tracks]) => ({ name, tracks }));
    });
  }
  private get byAlbum() {
    return this.once('byAlbum', () => {
      const map = new Map<string, Track[]>();
      for (const t of this.all) if (t.albumId) (map.get(t.albumId) ?? map.set(t.albumId, []).get(t.albumId)!).push(t);
      for (const list of map.values()) list.sort((a, b) => (a.trackNo ?? 9999) - (b.trackNo ?? 9999) || compare(a.title, b.title));
      return map;
    });
  }
  inAlbum = (id: string): Track[] => this.byAlbum.get(id) ?? [];
  get albumList(): Album[] {
    return this.once('albumList', () => Object.values(this.albums).sort((a, b) => compare(a.title, b.title)));
  }
  get size() {
    return this.once('size', () => this.all.reduce((n, t) => n + t.file.size, 0));
  }
  search(query: string): { tracks: Track[]; albums: Album[]; artists: Artist[] } {
    const words = searchKey(query).split(' ').filter(Boolean);
    if (!words.length) return { tracks: [], albums: [], artists: [] };
    const keys = this.once('keys', () => this.all.map((t) => ({ t, title: searchKey(t.title), rest: searchKey(`${t.artist} ${this.albumTitle(t)} ${t.genre ?? ''}`) })));
    const whole = words.join(' ');
    const rank = (title: string, rest: string) => {
      const text = `${title} ${rest}`;
      if (!words.every((w) => text.includes(w))) return 0;
      return title === whole ? 5 : title.startsWith(whole) ? 4 : ` ${title}`.includes(` ${whole}`) ? 3 : title.includes(whole) ? 2 : 1;
    };
    const top = <T,>(list: T[], score: (x: T) => number) => list.map((x) => ({ x, n: score(x) })).filter((r) => r.n).sort((a, b) => b.n - a.n).map((r) => r.x);
    return {
      tracks: top(keys, (k) => rank(k.title, k.rest)).map((k) => k.t),
      albums: top(this.albumList, (a) => rank(searchKey(a.title), searchKey(a.artist))),
      artists: top(this.artists, (a) => rank(searchKey(a.name), '')),
    };
  }
}

let last: { tracks: unknown; albums: unknown; catalog: Catalog } | undefined;
export const catalogOf = (tracks: Record<string, Track>, albums: Record<string, Album>): Catalog => {
  if (last?.tracks !== tracks || last.albums !== albums) last = { tracks, albums, catalog: new Catalog(tracks, albums) };
  return last.catalog;
};
export function useCatalog(): Catalog {
  const tracks = useLibrary((s) => s.tracks);
  const albums = useLibrary((s) => s.albums);
  return useMemo(() => catalogOf(tracks, albums), [tracks, albums]);
}
