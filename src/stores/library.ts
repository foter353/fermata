import { create } from 'zustand';
import { db, kvGet, kvSet } from '../db';
import { dropCover, freshCovers } from '../lib/covers';
import { newId } from '../lib/id';
import type { Album, Credit, HistoryEntry, Playlist, Track } from '../types';

interface Data {
  tracks: Record<string, Track>;
  albums: Record<string, Album>;
  playlists: Playlist[];
  favorites: Set<string>;
  history: HistoryEntry[];
  /** Сколько раз нашид запускали. */
  plays: Record<string, number>;
  /** Сколько секунд прослушано. */
  listened: number;
  credits: Record<string, Credit>;
}
type Restored = Omit<Data, 'tracks' | 'albums' | 'favorites'> & { tracks: Track[]; albums: Album[]; favorites: string[] };

interface Library extends Data {
  ready: boolean;
  boot: () => Promise<void>;
  addMany: (tracks: Track[], albums?: Album[]) => Promise<void>;
  patch: (id: string, patch: Partial<Track>) => Promise<void>;
  patchMany: (ids: string[], patch: (t: Track, i: number) => Partial<Track>) => Promise<void>;
  remove: (ids: string[]) => Promise<void>;
  toggleFavorite: (id: string) => boolean;
  recordPlay: (id: string) => void;
  addListened: (sec: number) => void;
  clearHistory: () => void;
  createPlaylist: (name: string, ids?: string[]) => Promise<Playlist>;
  updatePlaylist: (id: string, patch: Partial<Playlist>) => Promise<void>;
  addToPlaylist: (id: string, ids: string[]) => Promise<number>;
  deletePlaylist: (id: string) => Promise<void>;
  createAlbum: (title: string, artist: string, ids?: string[]) => Promise<Album>;
  updateAlbum: (id: string, patch: Partial<Album>) => Promise<void>;
  addToAlbum: (id: string, ids: string[]) => Promise<void>;
  deleteAlbum: (id: string) => Promise<void>;
  addCredit: (coverId: string, credit: Credit) => void;
  /** Все обложки, на которые кто-то ссылается. */
  coverRefs: () => Set<string>;
  sweepCovers: () => Promise<void>;
  restore: (data: Restored, replace: boolean) => Promise<void>;
}

export const useLibrary = create<Library>((set, get) => ({
  ready: false,
  tracks: {}, albums: {}, playlists: [], favorites: new Set(), history: [], plays: {}, listened: 0, credits: {},

  async boot() {
    const d = await db;
    const [list, albums, playlists, favorites, history, plays, listened, credits] = await Promise.all([
      d.getAll('tracks'), d.getAll('albums'), d.getAll('playlists'), kvGet<string[]>('favorites', []), kvGet<HistoryEntry[]>('history', []),
      kvGet<Record<string, number>>('plays', {}), kvGet('listened', 0), kvGet<Record<string, Credit>>('credits', {}),
    ]);
    const tracks = Object.fromEntries(list.map((t) => [t.id, t]));
    const has = (id: string) => id in tracks;
    set({
      tracks, albums: Object.fromEntries(albums.map((a) => [a.id, a])), playlists: playlists.map((p) => ({ ...p, trackIds: p.trackIds.filter(has) })).sort((a, b) => b.updatedAt - a.updatedAt),
      favorites: new Set(favorites.filter(has)), history: history.filter((h) => has(h.trackId)), plays, listened, credits, ready: true,
    });
    setTimeout(() => void get().sweepCovers().catch(() => {}), 4000);
  },

  async addMany(list, albums = []) {
    set((s) => ({ tracks: { ...s.tracks, ...Object.fromEntries(list.map((t) => [t.id, t])) }, albums: albums.length ? { ...s.albums, ...Object.fromEntries(albums.map((a) => [a.id, a])) } : s.albums }));
    const tx = (await db).transaction(['tracks', 'albums'], 'readwrite');
    for (const t of list) void tx.objectStore('tracks').put(t);
    for (const a of albums) void tx.objectStore('albums').put(a);
    await tx.done;
  },
  patch: (id, patch) => get().patchMany([id], () => patch),
  async patchMany(ids, patch) {
    const { tracks } = get();
    const next = ids.flatMap((id, i) => (tracks[id] ? [{ ...tracks[id], ...patch(tracks[id], i) }] : []));
    if (next.length) await get().addMany(next);
  },

  async remove(ids) {
    const gone = new Set(ids);
    const s = get();
    const tracks = Object.fromEntries(Object.entries(s.tracks).filter(([id]) => !gone.has(id)));
    const favorites = new Set([...s.favorites].filter((id) => !gone.has(id)));
    const history = s.history.filter((h) => !gone.has(h.trackId));
    const touched = s.playlists.filter((p) => p.trackIds.some((id) => gone.has(id))).map((p) => ({ ...p, trackIds: p.trackIds.filter((id) => !gone.has(id)) }));
    // Альбом, из которого удалили последний нашид, тоже больше не нужен.
    const left = new Set(Object.values(tracks).map((t) => t.albumId));
    // Кроме альбома со своей обложкой: его собирали вручную, без спроса не удаляем.
    const own = (id: string) => { const c = s.albums[id]?.coverId; return Boolean(c) && !ids.some((t) => s.tracks[t]?.ownCoverId === c); };
    const empty = [...new Set(ids.map((id) => s.tracks[id]?.albumId))].filter((a): a is string => Boolean(a) && !left.has(a) && !own(a!));
    const albums = Object.fromEntries(Object.entries(s.albums).filter(([id]) => !empty.includes(id)));
    set({ tracks, favorites, history, albums, playlists: s.playlists.map((p) => touched.find((t) => t.id === p.id) ?? p) });
    dispatchEvent(new CustomEvent('tracks-removed', { detail: gone }));
    const tx = (await db).transaction(['tracks', 'files', 'waves', 'albums', 'playlists', 'kv'], 'readwrite');
    for (const id of ids) for (const name of ['tracks', 'files', 'waves'] as const) void tx.objectStore(name).delete(id);
    for (const id of empty) void tx.objectStore('albums').delete(id);
    for (const p of touched) void tx.objectStore('playlists').put(p);
    void tx.objectStore('kv').put([...favorites], 'favorites');
    void tx.objectStore('kv').put(history, 'history');
    await tx.done;
    await get().sweepCovers();
  },

  toggleFavorite(id) {
    const favorites = new Set(get().favorites);
    const on = !favorites.delete(id);
    if (on) favorites.add(id);
    set({ favorites });
    void kvSet('favorites', [...favorites]);
    return on;
  },
  recordPlay(id) {
    const history = [{ trackId: id, at: Date.now() }, ...get().history.filter((h) => h.trackId !== id)].slice(0, 300);
    const plays = { ...get().plays, [id]: (get().plays[id] ?? 0) + 1 };
    set({ history, plays });
    void kvSet('history', history);
    void kvSet('plays', plays);
  },
  addListened(sec) {
    const listened = get().listened + sec;
    set({ listened });
    void kvSet('listened', listened);
  },
  clearHistory() {
    set({ history: [], plays: {}, listened: 0 });
    for (const [k, v] of [['history', []], ['plays', {}], ['listened', 0]] as const) void kvSet(k, v);
  },

  async createPlaylist(name, ids = []) {
    const now = Date.now();
    const p: Playlist = { id: newId('list'), name, trackIds: [...new Set(ids)], createdAt: now, updatedAt: now };
    set({ playlists: [p, ...get().playlists] });
    await (await db).put('playlists', p);
    return p;
  },
  async updatePlaylist(id, patch) {
    const old = get().playlists.find((p) => p.id === id);
    if (!old) return;
    const next = { ...old, ...patch, updatedAt: Date.now() };
    set({ playlists: get().playlists.map((p) => (p.id === id ? next : p)) });
    await (await db).put('playlists', next);
    if ('coverId' in patch) await get().sweepCovers();
  },
  async addToPlaylist(id, ids) {
    const p = get().playlists.find((x) => x.id === id);
    if (!p) return 0;
    const fresh = [...new Set(ids)].filter((t) => !p.trackIds.includes(t));
    if (fresh.length) await get().updatePlaylist(id, { trackIds: [...p.trackIds, ...fresh] });
    return fresh.length;
  },
  async deletePlaylist(id) {
    set({ playlists: get().playlists.filter((x) => x.id !== id) });
    await (await db).delete('playlists', id);
    await get().sweepCovers();
  },

  async createAlbum(title, artist, ids = []) {
    const a: Album = { id: newId('album'), title, artist, createdAt: Date.now() };
    await get().addMany([], [a]);
    if (ids.length) await get().addToAlbum(a.id, ids);
    return a;
  },
  async updateAlbum(id, patch) {
    const old = get().albums[id];
    if (!old) return;
    await get().addMany([], [{ ...old, ...patch }]);
    if ('coverId' in patch) await get().sweepCovers();
  },
  async addToAlbum(id, ids) {
    const last = Object.values(get().tracks).reduce((n, t) => (t.albumId === id ? Math.max(n, t.trackNo ?? 0) : n), 0);
    await get().patchMany(ids.filter((t) => get().tracks[t]?.albumId !== id), (_, i) => ({ albumId: id, trackNo: last + i + 1 }));
  },
  async deleteAlbum(id) {
    await get().patchMany(Object.values(get().tracks).filter((t) => t.albumId === id).map((t) => t.id), () => ({ albumId: undefined, trackNo: undefined }));
    const { [id]: _, ...albums } = get().albums;
    set({ albums });
    await (await db).delete('albums', id);
    await get().sweepCovers();
  },

  addCredit(coverId, credit) {
    const credits = { ...get().credits, [coverId]: credit };
    set({ credits });
    void kvSet('credits', credits);
  },
  coverRefs() {
    const s = get();
    const refs = new Set<string>();
    for (const t of Object.values(s.tracks)) for (const id of [t.coverId, t.ownCoverId]) if (id) refs.add(id);
    for (const x of [...Object.values(s.albums), ...s.playlists]) if (x.coverId) refs.add(x.coverId);
    return refs;
  },
  async sweepCovers() {
    const d = await db;
    const refs = get().coverRefs();
    const extra = (await d.getAllKeys('covers')).filter((id) => /^c[0-9a-z]+$/.test(id) && !refs.has(id) && !freshCovers.has(id));
    await Promise.all(extra.map(dropCover));
  },

  async restore(data, replace) {
    const s = get();
    const byId = <T extends { id: string }>(l: T[]) => Object.fromEntries(l.map((x) => [x.id, x]));
    const tracks = replace ? byId(data.tracks) : { ...s.tracks, ...byId(data.tracks) };
    const used = new Set(Object.values(tracks).map((t) => t.albumId));
    const albums = { ...(replace ? {} : byId(data.albums.filter((a) => used.has(a.id)))), ...(replace ? byId(data.albums) : s.albums) };
    const lists = replace ? data.playlists : [...s.playlists.map((p) => {
      const twin = data.playlists.find((x) => x.id === p.id);
      return twin ? { ...p, trackIds: [...new Set([...p.trackIds, ...twin.trackIds])] } : p;
    }), ...data.playlists.filter((x) => !s.playlists.some((p) => p.id === x.id))];
    const favorites = new Set(replace ? data.favorites : [...s.favorites, ...data.favorites]);
    const seen = new Set<string>();
    const history = [...(replace ? [] : s.history), ...data.history].sort((a, b) => b.at - a.at).filter((h) => !seen.has(h.trackId) && seen.add(h.trackId)).slice(0, 300);
    const plays = replace ? data.plays : { ...data.plays, ...s.plays };
    const listened = replace ? data.listened : Math.max(s.listened, data.listened);
    const credits = { ...data.credits, ...s.credits };
    const gone = Object.keys(s.tracks).filter((id) => !tracks[id]);

    const tx = (await db).transaction(['tracks', 'files', 'waves', 'albums', 'playlists', 'kv'], 'readwrite');
    if (replace) for (const name of ['tracks', 'albums', 'playlists'] as const) void tx.objectStore(name).clear();
    for (const t of Object.values(tracks)) void tx.objectStore('tracks').put(t);
    for (const a of Object.values(albums)) void tx.objectStore('albums').put(a);
    for (const p of lists) void tx.objectStore('playlists').put(p);
    for (const id of gone) { void tx.objectStore('files').delete(id); void tx.objectStore('waves').delete(id); }
    for (const [k, v] of Object.entries({ favorites: [...favorites], history, plays, listened, credits })) void tx.objectStore('kv').put(v, k);
    await tx.done;
    set({ tracks, albums, playlists: lists, favorites, history, plays, listened, credits });
    if (gone.length) dispatchEvent(new CustomEvent('tracks-removed', { detail: new Set(gone) }));
    await get().sweepCovers();
  },
}));
