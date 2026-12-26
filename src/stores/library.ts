import { create } from 'zustand';
import { db, kvGet, kvSet } from '../db';
import { dropCover, saveCover } from '../lib/covers';
import type { Artist, HistoryEntry, Playlist, Track } from '../types';

interface Library {
  ready: boolean;
  tracks: Record<string, Track>;
  playlists: Playlist[];
  favorites: Set<string>;
  history: HistoryEntry[];
  /** Сколько раз трек запускали. */
  plays: Record<string, number>;
  artists: Artist[];
  /** Сколько секунд музыки прослушано. */
  listened: number;
  boot: () => Promise<void>;
  put: (track: Track) => Promise<void>;
  patch: (id: string, patch: Partial<Track>) => Promise<void>;
  add: (track: Track) => Promise<void>;
  remove: (id: string) => Promise<void>;
  removeFile: (id: string) => Promise<void>;
  toggleFavorite: (track: Track) => Promise<boolean>;
  toggleArtist: (artist: Artist) => void;
  recordPlay: (track: Track) => Promise<void>;
  addListened: (sec: number) => void;
  clearHistory: () => void;
  createPlaylist: (name: string, tracks?: Track[]) => Promise<Playlist>;
  updatePlaylist: (id: string, patch: Partial<Playlist>) => Promise<void>;
  addToPlaylist: (id: string, tracks: Track[]) => Promise<number>;
  deletePlaylist: (id: string) => Promise<void>;
}

/** Данные каталога обновляем, а то, что сделал пользователь (файл, дата, обложка), сохраняем. */
const merge = (old: Track | undefined, next: Track): Track =>
  old?.inLibrary || old?.file ? { ...next, ...old } : next;

export const useLibrary = create<Library>((set, get) => ({
  ready: false,
  tracks: {},
  playlists: [],
  favorites: new Set(),
  history: [],
  plays: {},
  artists: [],
  listened: 0,

  async boot() {
    const d = await db;
    const [list, playlists, favorites, history, plays, artists, listened] = await Promise.all([
      d.getAll('tracks'), d.getAll('playlists'), kvGet<string[]>('favorites', []), kvGet<HistoryEntry[]>('history', []),
      kvGet<Record<string, number>>('plays', {}), kvGet<Artist[]>('artists', []), kvGet('listened', 0),
    ]);
    set({
      tracks: Object.fromEntries(list.map((t) => [t.id, t])), playlists: playlists.sort((a, b) => b.updatedAt - a.updatedAt),
      favorites: new Set(favorites), history, plays, artists, listened, ready: true,
    });
  },

  async put(track) {
    const next = merge(get().tracks[track.id], track);
    set({ tracks: { ...get().tracks, [track.id]: next } });
    await (await db).put('tracks', next);
  },
  async patch(id, patch) {
    const old = get().tracks[id];
    if (!old) return;
    const next = { ...old, ...patch };
    set({ tracks: { ...get().tracks, [id]: next } });
    await (await db).put('tracks', next);
  },
  async add(track) {
    await get().put(track);
    await get().patch(track.id, { inLibrary: true, addedAt: get().tracks[track.id].inLibrary ? get().tracks[track.id].addedAt : Date.now() });
  },

  async remove(id) {
    const { tracks, favorites, playlists, history } = get();
    const track = tracks[id];
    const { [id]: _, ...rest } = tracks;
    const fav = new Set(favorites);
    fav.delete(id);
    const hist = history.filter((h) => h.trackId !== id);
    set({ tracks: rest, favorites: fav, history: hist });
    for (const p of playlists) if (p.trackIds.includes(id)) await get().updatePlaylist(p.id, { trackIds: p.trackIds.filter((t) => t !== id) });
    const d = await db;
    await Promise.all([d.delete('tracks', id), d.delete('files', id), kvSet('favorites', [...fav]), kvSet('history', hist)]);
    // Обложка может быть общей для всего альбома — удаляем её вместе с последним треком.
    if (track?.coverId && !Object.values(rest).some((t) => t.coverId === track.coverId)) await dropCover(track.coverId);
  },

  async removeFile(id) {
    const { tracks, favorites, playlists } = get();
    if (tracks[id]?.origin === 'imported') return get().remove(id);
    await (await db).delete('files', id);
    const keep = favorites.has(id) || playlists.some((p) => p.trackIds.includes(id));
    await get().patch(id, { file: undefined, origin: undefined, inLibrary: keep });
  },

  async toggleFavorite(track) {
    const favorites = new Set(get().favorites);
    const on = !favorites.has(track.id);
    if (on) favorites.add(track.id);
    else favorites.delete(track.id);
    set({ favorites });
    if (on) await get().add(track);
    await kvSet('favorites', [...favorites]);
    return on;
  },

  toggleArtist(artist) {
    const has = get().artists.some((a) => a.id === artist.id);
    const artists = has ? get().artists.filter((a) => a.id !== artist.id) : [artist, ...get().artists];
    set({ artists });
    void kvSet('artists', artists);
  },

  async recordPlay(track) {
    await get().put(track);
    const history = [{ trackId: track.id, at: Date.now() }, ...get().history.filter((h) => h.trackId !== track.id)].slice(0, 300);
    const plays = { ...get().plays, [track.id]: (get().plays[track.id] ?? 0) + 1 };
    set({ history, plays });
    await Promise.all([kvSet('history', history), kvSet('plays', plays)]);
  },
  addListened(sec) {
    const listened = get().listened + sec;
    set({ listened });
    void kvSet('listened', listened);
  },
  clearHistory() {
    set({ history: [], plays: {}, listened: 0 });
    void kvSet('listened', 0);
    void kvSet('history', []);
    void kvSet('plays', {});
  },

  async createPlaylist(name, tracks = []) {
    const now = Date.now();
    const p: Playlist = { id: crypto.randomUUID?.() ?? `p${now}${Math.random()}`, name, trackIds: [], createdAt: now, updatedAt: now };
    set({ playlists: [p, ...get().playlists] });
    await (await db).put('playlists', p);
    if (tracks.length) await get().addToPlaylist(p.id, tracks);
    return p;
  },
  async updatePlaylist(id, patch) {
    const old = get().playlists.find((p) => p.id === id);
    if (!old) return;
    const next = { ...old, ...patch, updatedAt: Date.now() };
    set({ playlists: get().playlists.map((p) => (p.id === id ? next : p)) });
    await (await db).put('playlists', next);
  },
  async addToPlaylist(id, tracks) {
    const p = get().playlists.find((x) => x.id === id);
    if (!p) return 0;
    const fresh = tracks.filter((t) => !p.trackIds.includes(t.id));
    for (const t of fresh) await get().add(t);
    if (fresh.length) await get().updatePlaylist(id, { trackIds: [...(get().playlists.find((x) => x.id === id)?.trackIds ?? []), ...fresh.map((t) => t.id)] });
    return fresh.length;
  },
  async deletePlaylist(id) {
    const p = get().playlists.find((x) => x.id === id);
    set({ playlists: get().playlists.filter((x) => x.id !== id) });
    await (await db).delete('playlists', id);
    if (p?.coverId) await dropCover(p.coverId);
  },
}));

export async function setCover(owner: { track?: Track; playlist?: Playlist }, image: Blob) {
  const coverId = await saveCover(image);
  const { patch, updatePlaylist } = useLibrary.getState();
  if (owner.track) await patch(owner.track.id, { coverId });
  if (owner.playlist) await updatePlaylist(owner.playlist.id, { coverId });
}

export const libraryTracks = (tracks: Record<string, Track>) => Object.values(tracks).filter((t) => t.inLibrary);
