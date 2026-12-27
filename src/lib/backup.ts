import { db, keepStorage } from '../db';
import { useLibrary } from '../stores/library';
import { sane, useSettings, type Settings } from '../stores/settings';
import type { Album, Credit, HistoryEntry, Playlist, Track } from '../types';
import { putCover } from './covers';
import { makeCover } from './image';
import { openZip, type ZipEntry } from './zip';

/** Описание библиотеки внутри архива. Рядом лежат обычные аудиофайлы, их можно открыть и без приложения. */
interface Manifest {
  app: 'fermata';
  version: 2;
  createdAt: string;
  tracks: (Track & { path: string })[];
  albums: Album[];
  playlists: Playlist[];
  favorites: string[];
  history: HistoryEntry[];
  plays: Record<string, number>;
  listened: number;
  credits: Record<string, Credit>;
  covers: string[];
  settings: Partial<Settings>;
}
type Progress = (part: number) => void;

const NAMED = ['avatar', 'backdrop'];
const clean = (s: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').slice(0, 90).trim() || 'Без названия';

export async function createBackup(progress: Progress): Promise<{ zip: Blob; missing: string[] }> {
  const d = await db;
  const s = useLibrary.getState();
  const { set: _, ...settings } = useSettings.getState();
  const entries: ZipEntry[] = [];
  const missing: string[] = [];
  const used = new Set<string>();
  const tracks: Manifest['tracks'] = [];
  for (const t of Object.values(s.tracks)) {
    const data = await d.get('files', t.id);
    if (!data?.size) { missing.push(t.title); continue; }
    const ext = t.file.name.split('.').pop()!.toLowerCase();
    let path = `music/${clean(`${t.artist} - ${t.title}`)}.${ext}`;
    for (let i = 2; used.has(path.toLowerCase()); i++) path = `music/${clean(`${t.artist} - ${t.title}`)} (${i}).${ext}`;
    used.add(path.toLowerCase());
    tracks.push({ ...t, path });
    entries.push({ name: path, data });
  }
  const refs = new Set([...s.coverRefs(), ...NAMED]);
  const covers: string[] = [];
  for (const id of refs) {
    const data = await d.get('covers', id);
    if (data) { covers.push(id); entries.push({ name: `covers/${id}.jpg`, data }); }
  }
  const manifest: Manifest = {
    app: 'fermata', version: 2, createdAt: new Date().toISOString(), tracks, albums: Object.values(s.albums), playlists: s.playlists, favorites: [...s.favorites],
    history: s.history, plays: s.plays, listened: s.listened, credits: s.credits, covers, settings,
  };
  entries.unshift({ name: 'library.json', data: new Blob([JSON.stringify(manifest, null, 1)], { type: 'application/json' }) });
  const total = entries.reduce((n, e) => n + e.data.size, 0) || 1;
  const worker = new Worker(new URL('./backup.worker.ts', import.meta.url), { type: 'module' });
  try {
    const zip = await new Promise<Blob>((ok, no) => {
      worker.onmessage = (e: MessageEvent<{ progress?: number; zip?: Blob; error?: string }>) => {
        if (e.data.zip) ok(e.data.zip);
        else if (e.data.error) no(new Error('Не удалось прочитать один из файлов'));
        else progress(e.data.progress! / total);
      };
      worker.onerror = () => no(new Error('Не удалось собрать копию'));
      worker.postMessage(entries);
    });
    return { zip, missing };
  } finally {
    worker.terminate();
  }
}

export interface Opened { manifest: Manifest; files: Map<string, () => Promise<Blob>> }

export async function openBackup(file: Blob): Promise<Opened> {
  const files = await openZip(file);
  const json = files.get('library.json');
  if (!json) throw new Error('В архиве нет библиотеки «Ферматы»');
  const manifest = JSON.parse(await (await json()).text()) as Manifest;
  if (manifest.app !== 'fermata' || !Array.isArray(manifest.tracks)) throw new Error('Этот архив создан другим приложением');
  return { manifest, files };
}

/**
 * Восстановление. Сначала записывается всё из копии и только в самом конце, в режиме замены, удаляется лишнее:
 * если что-то прервётся посередине, старая библиотека останется целой.
 */
export async function restoreBackup({ manifest: m, files }: Opened, replace: boolean, progress: Progress): Promise<{ added: number; failed: string[] }> {
  const d = await db;
  void keepStorage();
  const before = useLibrary.getState();
  const prints = new Set(Object.values(before.tracks).map((t) => t.print));
  const failed: string[] = [];
  /** Трек из копии → трек в библиотеке: при дополнении уже имеющиеся файлы не дублируем. */
  const map = new Map<string, string>();
  const tracks: Track[] = [];
  const total = m.tracks.length + m.covers.length || 1;
  let done = 0;
  const tick = () => progress(++done / total);

  for (const id of m.covers) {
    try {
      const blob = new Blob([await (await files.get(`covers/${id}.jpg`)!()).arrayBuffer()], { type: 'image/jpeg' });
      if (NAMED.includes(id)) { if (replace) await d.put('covers', blob, id); }
      else if (!(await d.getKey('covers', id))) await putCover(id, { full: blob, thumb: (await makeCover(blob)).thumb });
    } catch { /* без обложки нашид всё равно восстановится */ }
    tick();
  }
  for (const { path, ...t } of m.tracks) {
    try {
      if (!replace && !before.tracks[t.id] && prints.has(t.print)) {
        map.set(t.id, Object.values(before.tracks).find((x) => x.print === t.print)!.id);
        continue;
      }
      if (!replace && before.tracks[t.id]) { map.set(t.id, t.id); continue; }
      const open = files.get(path);
      if (!open) throw new Error('нет файла');
      const raw = await open();
      const blob = new Blob([raw], { type: t.file.mime });
      await d.put('files', blob, t.id);
      await d.delete('waves', t.id); // рисунок звука мог остаться от другого файла
      const saved = await d.get('files', t.id);
      if (saved?.size !== t.file.size) throw new Error('файл неполный');
      map.set(t.id, t.id);
      tracks.push(t);
    } catch {
      failed.push(t.title);
    } finally {
      tick();
    }
  }
  const ids = (list: string[]) => [...new Set(list.map((id) => map.get(id)).filter((x): x is string => Boolean(x)))];
  await useLibrary.getState().restore({
    tracks, albums: m.albums, playlists: m.playlists.map((p) => ({ ...p, trackIds: ids(p.trackIds) })), favorites: ids(m.favorites),
    history: m.history.filter((h) => map.has(h.trackId)).map((h) => ({ ...h, trackId: map.get(h.trackId)! })),
    plays: Object.fromEntries(Object.entries(m.plays).filter(([id]) => map.has(id)).map(([id, n]) => [map.get(id)!, n])), listened: m.listened ?? 0, credits: m.credits ?? {},
  }, replace && !failed.length);
  for (const t of tracks) if (before.tracks[t.id]) dispatchEvent(new CustomEvent('audio-replaced', { detail: t.id }));
  if (replace) useSettings.getState().set(sane({ ...useSettings.getState(), ...m.settings }));
  return { added: tracks.length, failed };
}

/** Сохраняет файл: сразу на диск, где браузер это умеет, через «Поделиться» в приложении на iPhone, иначе — в загрузки. */
export async function saveFile(blob: Blob, name: string): Promise<boolean> {
  type Picker = (o: object) => Promise<{ createWritable(): Promise<WritableStream> }>;
  const pick = (window as unknown as { showSaveFilePicker?: Picker }).showSaveFilePicker;
  if (pick && blob.size > 50e6) {
    try {
      const handle = await pick({ suggestedName: name });
      await blob.stream().pipeTo(await handle.createWritable());
      return true;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return false;
    }
  }
  const standalone = matchMedia('(display-mode: standalone)').matches && 'ontouchend' in document;
  const file = new File([blob], name, { type: blob.type });
  if (standalone && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return false;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 120_000);
  return true;
}
