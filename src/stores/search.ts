import { create } from 'zustand';
import { kvGet, kvSet } from '../db';
import { isExact, matchScore, norm } from '../lib/text';
import { searchProviders } from '../providers';
import type { Album, Artist, Track } from '../types';
import { useDownloads } from './downloads';
import { useLibrary } from './library';
import { useSettings } from './settings';
import { toast } from './ui';

interface Found { label: string; tracks: Track[]; albums: Album[]; artists: Artist[]; error?: string; more: boolean }
export type Filter = 'all' | 'songs' | 'free' | 'albums' | 'artists';

interface Search {
  query: string;
  /** Запрос, для которого показаны результаты. */
  shown: string;
  filter: Filter;
  /** Источники, которые ещё не ответили. */
  pending: number;
  page: number;
  found: Record<string, Found>;
  recent: string[];
  boot: () => Promise<void>;
  setQuery: (q: string) => void;
  submit: () => void;
  retry: () => void;
  more: () => void;
  setFilter: (f: Filter) => void;
  remember: () => void;
  forget: (q?: string) => void;
}

let ctrl: AbortController | undefined;
let debounce = 0;
let autoTimer = 0;
const autoDone = new Set<string>();

export const useSearch = create<Search>((set, get) => {
  async function run(page = 0) {
    const query = get().query.trim();
    clearTimeout(debounce);
    clearTimeout(autoTimer);
    if (query.length < 2) {
      ctrl?.abort();
      return set({ shown: '', found: {}, pending: 0, page: 0 });
    }
    ctrl?.abort();
    const mine = (ctrl = new AbortController());
    const list = await searchProviders();
    if (mine.signal.aborted) return;
    if (!page) set({ found: {}, shown: query });
    set({ pending: list.length, page });
    await Promise.all(list.map(async (p) => {
      const prev = page ? get().found[p.id] : undefined;
      let next: Found;
      try {
        const r = await p.search(query, page, mine.signal);
        const known = new Set(prev?.tracks.map((t) => t.id));
        const added = r.tracks.filter((t) => !known.has(t.id));
        next = { label: p.label, tracks: [...(prev?.tracks ?? []), ...added], albums: page && p.id !== 'archive' ? prev?.albums ?? [] : [...(prev?.albums ?? []), ...r.albums], artists: prev?.artists ?? r.artists, more: added.length > 0 };
      } catch (e) {
        next = { ...(prev ?? { label: p.label, tracks: [], albums: [], artists: [] }), more: false, error: (e as Error).message };
      }
      if (!mine.signal.aborted) set((s) => ({ found: { ...s.found, [p.id]: next }, pending: s.pending - 1 }));
    }));
    if (!mine.signal.aborted && !page) autoTimer = window.setTimeout(() => autoDownload(query), 1200);
  }

  /** Срабатывает, только если настройка включена, ввод закончен и совпадение однозначно. */
  function autoDownload(query: string) {
    if (!useSettings.getState().autoDownload || get().query.trim() !== query || autoDone.has(norm(query))) return;
    const hits = Object.values(get().found).flatMap((f) => f.tracks).filter((t) => t.downloadable)
      .map((track) => ({ track, exact: isExact(query, track.title, track.artist) })).filter((h) => h.exact);
    const full = hits.find((h) => h.exact === 'full')?.track;
    const pick = full ?? (new Set(hits.map((h) => norm(h.track.artist))).size === 1 ? hits[0].track : undefined);
    if (!pick) {
      if (hits.length) toast('Точных совпадений несколько — выберите нужный трек');
      return;
    }
    autoDone.add(norm(query));
    if (useLibrary.getState().tracks[pick.id]?.file) return;
    useDownloads.getState().start(pick);
    toast(`Скачиваем «${pick.title}» — ${pick.artist}`, { action: { label: 'Отменить', run: () => useDownloads.getState().cancel(pick.id) } });
  }

  return {
    query: '', shown: '', filter: 'all', pending: 0, page: 0, found: {}, recent: [],
    boot: async () => set({ recent: await kvGet<string[]>('recentSearches', []) }),
    setQuery(query) {
      set({ query });
      clearTimeout(debounce);
      clearTimeout(autoTimer);
      debounce = window.setTimeout(() => query.trim() !== get().shown && void run(), query.trim() ? 380 : 0);
    },
    submit() {
      if (get().query.trim() !== get().shown) void run();
      get().remember();
    },
    retry: () => void run(),
    more: () => { if (!get().pending) void run(get().page + 1); },
    setFilter: (filter) => set({ filter }),
    remember() {
      const q = get().query.trim();
      if (q.length < 2) return;
      const recent = [q, ...get().recent.filter((r) => norm(r) !== norm(q))].slice(0, 12);
      set({ recent });
      void kvSet('recentSearches', recent);
    },
    forget(q) {
      const recent = q ? get().recent.filter((r) => r !== q) : [];
      set({ recent });
      void kvSet('recentSearches', recent);
    },
  };
});

/** Объединяет ответы источников: точные совпадения выше, внутри равных — порядок самого источника. */
export function rank(query: string, found: Record<string, Found>) {
  const tracks = Object.entries(found).flatMap(([id, f]) => {
    const trusted = id === 'deezer' || id === 'jamendo';
    return f.tracks.map((t, i) => {
      const score = matchScore(query, t.title, t.artist);
      // Архив сам отбирает релизы по теме, поэтому его треки без совпадения в названии уходят вниз, а не пропадают.
      const base = trusted ? Math.max(score, 40) + 12 : Math.min(score, isExact(query, t.title, t.artist) === 'full' ? 100 : 85) || (id === 'archive' ? 20 : -100);
      return { t, order: base - Math.min(i, 60) * 0.7 };
    });
  }).filter((x) => x.order > -50).sort((a, b) => b.order - a.order).map((x) => x.t);

  const byName = <T,>(list: T[], name: (x: T) => string) => {
    const q = norm(query);
    const weight = (x: T) => (norm(name(x)) === q ? 2 : norm(name(x)).startsWith(q) ? 1 : 0);
    return [...list].sort((a, b) => weight(b) - weight(a));
  };
  const all = Object.values(found);
  let artists = byName(all.flatMap((f) => f.artists), (a) => a.name);
  if (!artists.length) {
    // На запрос «кино группа крови» каталоги не отдают исполнителей — берём авторов найденных песен.
    const seen = new Map<string, Artist>();
    for (const t of tracks.slice(0, 6)) if (t.artistId) seen.set(t.artistId, { id: t.artistId, source: t.source, name: t.artist, artwork: t.artwork });
    artists = [...seen.values()];
  }
  return { tracks, albums: byName(all.flatMap((f) => f.albums), (a) => a.title), artists };
}
