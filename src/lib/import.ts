import { create } from 'zustand';
import { db, isQuotaError, keepStorage } from '../db';
import { useLibrary } from '../stores/library';
import type { Album, StoredFile, Track } from '../types';
import { putCover } from './covers';
import { newId, printOf } from './id';
import { makeCover } from './image';
import type { Parsed } from './importer.worker';
import { norm } from './text';

const EXT = /\.(mp3|m4a|m4b|aac|wav|wave|flac|ogg|oga|opus|aif|aiff|weba|webm|mp4|wma|alac|caf)$/i;
const MIME: Record<string, string> = {
  mp3: 'audio/mpeg', m4a: 'audio/mp4', m4b: 'audio/mp4', mp4: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', wave: 'audio/wav', flac: 'audio/flac',
  ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', aif: 'audio/aiff', aiff: 'audio/aiff', weba: 'audio/webm', webm: 'audio/webm', caf: 'audio/x-caf',
};
export const ACCEPT = 'audio/*,.mp3,.m4a,.aac,.wav,.flac,.ogg,.opus,.aif,.aiff';
const isAudio = (f: File) => f.type.startsWith('audio/') || EXT.test(f.name);
const mimeOf = (f: File) => MIME[f.name.split('.').pop()!.toLowerCase()] ?? (f.type || 'audio/mpeg');

export interface ImportReport { total: number; done: number; added: string[]; duplicates: number; failed: { name: string; reason: string }[]; current?: string; running: boolean }
export const useImport = create<{ report: ImportReport | null; close: () => void }>((set) => ({ report: null, close: () => set({ report: null }) }));

// — Разбор тегов в worker —
let worker: Worker | undefined;
let seq = 0;
const waiting = new Map<number, { ok: (p: Parsed) => void; no: (e: Error) => void }>();
function readTags(file: Blob, image?: Blob): Promise<Parsed> {
  if (!worker) {
    worker = new Worker(new URL('./importer.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ n: number; ok?: Parsed; error?: string }>) => {
      const job = waiting.get(e.data.n);
      waiting.delete(e.data.n);
      if (e.data.ok) job?.ok(e.data.ok);
      else job?.no(new Error(e.data.error));
    };
    worker.onerror = () => {
      for (const j of waiting.values()) j.no(new Error('Не удалось прочитать теги'));
      waiting.clear();
      worker = undefined;
    };
  }
  const n = ++seq;
  return new Promise((ok, no) => {
    waiting.set(n, { ok, no });
    worker!.postMessage({ n, file, image });
  });
}

function fromName(name: string) {
  const base = name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').replace(/^\d{1,3}(?:\s*[.\-–)]\s*|\s+)(?=\S)/, '').trim();
  const m = base.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  return m ? { artist: m[1].trim(), title: m[2].trim() } : { title: base || name };
}

/** Проверяет, что браузер действительно может открыть файл, и узнаёт длительность. Читает только начало файла. */
function probe(file: Blob): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    const end = (v: number | null) => {
      clearTimeout(timer);
      audio.onerror = audio.onloadedmetadata = null;
      audio.removeAttribute('src');
      audio.load();
      URL.revokeObjectURL(url);
      resolve(v);
    };
    const timer = setTimeout(() => end(0), 8000); // не ответил — не считаем файл сломанным
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => end(Number.isFinite(audio.duration) ? audio.duration : 0);
    audio.onerror = () => end(null);
    audio.src = url;
  });
}

/**
 * Копирует звук в хранилище. Blob со ссылкой на файл браузер переписывает на диск сам, частями, не занимая память.
 * Если копия не читается (бывает в старых Safari), повторяем через память.
 */
async function store(file: Blob, id: string) {
  const d = await db;
  await d.put('files', file, id);
  const saved = await d.get('files', id);
  const ok = saved?.size === file.size && (await saved.slice(0, 16).arrayBuffer().then((b) => b.byteLength > 0, () => false));
  if (!ok) await d.put('files', new Blob([await file.arrayBuffer()], { type: file.type }), id);
}

interface Read { meta: Parsed; duration: number; unplayable: boolean; blob: Blob; file: StoredFile }

async function read(file: File, image?: File): Promise<Read> {
  const mime = mimeOf(file);
  const blob = file.type === mime ? file : new Blob([file], { type: mime });
  const [meta, length] = await Promise.all([readTags(file, image).catch((): Parsed => ({ audio: false })), probe(blob)]);
  if (length === null && !meta.audio) throw new Error('Файл повреждён или формат не поддерживается');
  if (meta.rawCover) meta.cover = await makeCover(meta.rawCover).catch(() => undefined);
  if (meta.cover) await putCover(meta.coverId!, meta.cover);
  else if (meta.rawCover) meta.coverId = undefined;
  return { meta, duration: length || meta.duration || 0, unplayable: length === null, blob, file: { name: file.name, mime, size: file.size, savedAt: Date.now() } };
}

const reasonOf = (e: unknown) => (isQuotaError(e) ? 'Не хватает места в хранилище' : e instanceof Error && !(e instanceof DOMException) ? e.message : 'Не удалось прочитать файл');
const folderOf = (f: File) => ((f as File & { path?: string }).path ?? f.webkitRelativePath ?? '').split('/').slice(0, -1).join('/');
export const UNKNOWN = 'Неизвестный исполнитель';

type Target = { albumId?: string; playlistId?: string };
const line: [File[], Target | undefined][] = [];
let busy = false;

/** Файлы, добавленные во время импорта, ждут своей очереди, а итоги складываются в один отчёт. */
export async function importFiles(input: File[], target?: Target) {
  line.push([input, target]);
  if (busy) return;
  busy = true;
  let sum: ImportReport | null = null;
  try {
    for (let job = line.shift(); job; job = line.shift()) {
      await importBatch(...job, sum);
      sum = useImport.getState().report;
    }
  } finally {
    busy = false;
  }
}

async function importBatch(input: File[], target: Target | undefined, before: ImportReport | null) {
  const files = input.filter(isAudio);
  const images = input.filter((f) => /^(cover|folder|front|album.*|обложка)\.(jpe?g|png|webp)$/i.test(f.name));
  const report: ImportReport = { total: (before?.total ?? 0) + files.length, done: before?.done ?? 0, added: [...(before?.added ?? [])], duplicates: before?.duplicates ?? 0, failed: [...(before?.failed ?? [])], running: files.length > 0 };
  const mine: string[] = [];
  let shown = 0;
  const emit = (force = false) => {
    if (!force && performance.now() - shown < 120) return;
    shown = performance.now();
    useImport.setState({ report: { ...report } });
  };
  if (!files.length) {
    if (input.length) report.failed.push({ name: input.length === 1 ? input[0].name : 'Выбранные файлы', reason: 'Это не аудио' });
    return emit(true);
  }
  emit(true);
  void keepStorage();

  const lib = useLibrary.getState();
  const prints = new Set(Object.values(lib.tracks).map((t) => t.print));
  const albums = new Map(Object.values(lib.albums).map((a) => [norm(a.title), a]));
  // Библиотеку обновляем пачками: перерисовка после каждого файла и тормозила бы при больших папках.
  let tracks: Track[] = [];
  let fresh: Album[] = [];
  let flushed = performance.now();
  const flush = async () => {
    const [t, a] = [tracks, fresh];
    [tracks, fresh] = [[], []];
    flushed = performance.now();
    if (t.length || a.length) await useLibrary.getState().addMany(t, a);
  };

  let next = 0;
  let full = false;
  const start = Date.now();
  const lane = async () => {
    while (next < files.length && !full) {
      const i = next++;
      const file = files[i];
      report.current = file.name;
      emit();
      try {
        const print = printOf(file);
        if (prints.has(print)) { report.duplicates++; continue; }
        prints.add(print);
        const r = await read(file, images.find((x) => folderOf(x) === folderOf(file)));
        const guess = fromName(file.name);
        const m = r.meta;
        const artist = m.artist ?? (m.title ? undefined : guess.artist) ?? UNKNOWN;
        let albumId = target?.albumId;
        if (!albumId && m.album) {
          let album = albums.get(norm(m.album));
          if (!album) {
            album = { id: newId('album'), title: m.album, artist: m.albumArtist ?? artist, coverId: m.coverId, createdAt: start };
            albums.set(norm(m.album), album);
            fresh.push(album);
          }
          albumId = album.id;
        }
        const id = newId('track');
        await store(r.blob, id);
        tracks.push({
          id, title: m.title ?? guess.title, artist, albumId, trackNo: m.trackNo, genre: m.genre, coverId: m.coverId, ownCoverId: m.coverId,
          duration: r.duration, addedAt: start + i, file: r.file, print, unplayable: r.unplayable || undefined,
        });
        report.added.push(id);
        mine.push(id);
        if (performance.now() - flushed > 500) await flush();
      } catch (e) {
        prints.delete(printOf(file));
        report.failed.push({ name: file.name, reason: reasonOf(e) });
        full ||= isQuotaError(e);
      } finally {
        report.done++;
        emit();
      }
    }
  };
  await Promise.all([lane(), lane(), lane()]);
  await flush();
  if (target?.playlistId) await useLibrary.getState().addToPlaylist(target.playlistId, mine);
  report.running = line.length > 0;
  report.current = undefined;
  emit(true);
}

/** Заменяет звук у трека. Название, обложка, плейлисты и остальное остаются, если не попросили взять их из файла. */
export async function replaceAudio(track: Track, file: File, takeTags: boolean) {
  if (!isAudio(file)) throw new Error('Это не аудиофайл');
  const r = await read(file).catch((e) => { throw new Error(reasonOf(e)); });
  await store(r.blob, track.id).catch((e) => { throw new Error(reasonOf(e)); });
  await (await db).delete('waves', track.id);
  const patch: Partial<Track> = { duration: r.duration, file: r.file, print: printOf(file), unplayable: r.unplayable || undefined, web: undefined };
  if (takeTags) {
    const guess = fromName(file.name);
    Object.assign(patch, { title: r.meta.title ?? guess.title, artist: r.meta.artist ?? guess.artist ?? track.artist, genre: r.meta.genre ?? track.genre });
    if (r.meta.coverId) Object.assign(patch, { coverId: r.meta.coverId, ownCoverId: r.meta.coverId });
  }
  await useLibrary.getState().patch(track.id, patch);
  dispatchEvent(new CustomEvent('audio-replaced', { detail: track.id }));
}

interface Entry { isFile: boolean; isDirectory: boolean; fullPath: string; file(ok: (f: File) => void, no: () => void): void; createReader(): { readEntries(ok: (e: Entry[]) => void, no: () => void): void } }

/** Собирает файлы из перетащенных папок любой вложенности. */
export async function filesFromDrop(data: DataTransfer): Promise<File[]> {
  const entries = [...data.items].map((i) => i.webkitGetAsEntry?.() as unknown as Entry | null).filter((e): e is Entry => Boolean(e));
  if (!entries.length) return [...data.files];
  const out: File[] = [];
  const walk = async (e: Entry): Promise<void> => {
    if (e.isFile) {
      const f = await new Promise<File | null>((ok) => e.file(ok, () => ok(null)));
      if (f) out.push(Object.assign(f, { path: e.fullPath }));
    } else if (e.isDirectory) {
      const reader = e.createReader();
      for (;;) {
        const part = await new Promise<Entry[]>((ok) => reader.readEntries(ok, () => ok([])));
        if (!part.length) break;
        for (const x of part) await walk(x);
      }
    }
  };
  for (const e of entries) await walk(e);
  return out;
}

/** Файлы, которыми поделились с приложением из другого места (см. обработчик ./share в sw.js). */
export async function takeShared(): Promise<File[]> {
  if (!('caches' in window)) return [];
  const box = await caches.open('fermata-inbox');
  const files: File[] = [];
  for (const req of await box.keys()) {
    const res = await box.match(req);
    if (res) files.push(new File([await res.blob()], decodeURIComponent(res.headers.get('x-name') ?? 'audio.mp3'), { type: res.headers.get('content-type') ?? '' }));
    await box.delete(req);
  }
  return files;
}
