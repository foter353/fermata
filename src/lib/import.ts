import { db, isQuotaError } from '../db';
import { useLibrary } from '../stores/library';
import type { Track } from '../types';
import { saveCover } from './covers';
import { create } from 'zustand';

const AUDIO = /\.(mp3|m4a|m4b|aac|wav|wave|flac|ogg|oga|opus|aif|aiff|weba|webm|mp4|wma|alac|caf)$/i;
const MIME: Record<string, string> = {
  mp3: 'audio/mpeg', m4a: 'audio/mp4', m4b: 'audio/mp4', mp4: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', wave: 'audio/wav', flac: 'audio/flac',
  ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', aif: 'audio/aiff', aiff: 'audio/aiff', weba: 'audio/webm', webm: 'audio/webm', caf: 'audio/x-caf',
};
export const ACCEPT = 'audio/*,.mp3,.m4a,.aac,.wav,.flac,.ogg,.opus,.aif,.aiff';
export const isAudio = (f: File) => f.type.startsWith('audio/') || AUDIO.test(f.name);

export interface ImportReport { total: number; done: number; added: string[]; duplicates: number; failed: { name: string; reason: string }[]; current?: string; running: boolean }
export const useImport = create<{ report: ImportReport | null; close: () => void }>((set) => ({ report: null, close: () => set({ report: null }) }));

/**
 * Старые русские MP3 хранят теги в Windows-1251, но помечают их как Latin-1 — получается «Ãðóïïà».
 * Если строка почти целиком из таких символов, читаем её байты заново в правильной кодировке.
 */
export function fixEncoding(s: string): string {
  const letters = [...s].filter((c) => /\p{L}/u.test(c));
  const odd = letters.filter((c) => c >= '\u00c0' && c <= '\u00ff').length;
  if (odd < 2 || odd / letters.length < 0.6 || [...s].some((c) => c.charCodeAt(0) > 255)) return s;
  return new TextDecoder('windows-1251').decode(Uint8Array.from(s, (c) => c.charCodeAt(0)));
}
const text = (s?: string) => (s ? fixEncoding(s).replace(/\0/g, '').trim() || undefined : undefined);

function fromName(name: string) {
  const base = name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').replace(/^\d{1,3}(?:\s*[.\-–)]\s*|\s+)(?=\S)/, '').trim();
  const m = base.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  return m ? { artist: m[1].trim(), title: m[2].trim() } : { title: base || name };
}

/** Проверяет, что браузер действительно может открыть файл, и заодно узнаёт длительность. */
function probe(file: Blob): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    const end = (v: number | null) => {
      clearTimeout(timer);
      audio.removeAttribute('src');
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

const folderOf = (f: File) => ((f as File & { path?: string }).path ?? f.webkitRelativePath ?? '').split('/').slice(0, -1).join('/');

export async function importFiles(input: File[]) {
  const files = input.filter(isAudio);
  const images = input.filter((f) => /^(cover|folder|front|album.*|обложка)\.(jpe?g|png|webp)$/i.test(f.name));
  const report: ImportReport = { total: files.length, done: 0, added: [], duplicates: 0, failed: [], running: true };
  const emit = (patch: Partial<ImportReport>) => useImport.setState({ report: Object.assign(report, patch) && { ...report } });
  if (!files.length) {
    emit({ running: false, failed: input.length ? [{ name: input.length === 1 ? input[0].name : 'Выбранные файлы', reason: 'Это не аудио' }] : [] });
    return;
  }
  emit({});
  void navigator.storage?.persist?.();
  const { parseBlob, selectCover } = await import('music-metadata');
  const d = await db;

  for (const file of files) {
    emit({ current: file.name });
    const id = `local:${file.name}|${file.size}|${file.lastModified}`;
    try {
      if (useLibrary.getState().tracks[id]?.file) {
        emit({ duplicates: report.duplicates + 1 });
        continue;
      }
      const ext = file.name.split('.').pop()!.toLowerCase();
      const mime = MIME[ext] ?? (file.type || 'audio/mpeg');
      const [meta, length] = await Promise.all([
        parseBlob(file, { duration: false }).catch(() => null),
        probe(file.type === mime ? file : new Blob([file], { type: mime })),
      ]);
      if (length === null && !meta?.format.hasAudio) throw new Error('Файл повреждён или формат не поддерживается');
      const guess = fromName(file.name);
      const c = meta?.common;
      const picture = selectCover(c?.picture);
      const image = picture ? new Blob([picture.data as BlobPart], { type: picture.format }) : images.find((i) => folderOf(i) === folderOf(file));
      const coverId = image && (await saveCover(image).catch(() => undefined));
      const title = text(c?.title);
      const track: Track = {
        id, source: 'local', title: title ?? guess.title, artist: text(c?.artist) ?? text(c?.albumArtist) ?? (title ? undefined : guess.artist) ?? 'Неизвестный исполнитель',
        album: text(c?.album), coverId, duration: length || meta?.format.duration || 0, playback: 'full', downloadable: false,
        genre: text(c?.genres?.[0]), trackNo: c?.trackNumber, inLibrary: true, addedAt: Date.now() + report.done, origin: 'imported',
        file: { name: file.name, mime, size: file.size, savedAt: Date.now() }, unplayable: length === null || undefined,
      };
      // Копируем содержимое: ссылка на исходный File перестанет работать, если файл переместят.
      await d.put('files', new Blob([await file.arrayBuffer()], { type: mime }), id);
      await useLibrary.getState().put(track);
      emit({ added: [...report.added, id] });
    } catch (e) {
      const full = isQuotaError(e);
      emit({ failed: [...report.failed, { name: file.name, reason: full ? 'Не хватает места в хранилище' : e instanceof Error && !(e instanceof DOMException) ? e.message : 'Не удалось прочитать файл' }] });
      if (full) break;
    } finally {
      emit({ done: report.done + 1 });
    }
  }
  emit({ running: false, current: undefined });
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
