import { useEffect, useState } from 'react';
import { db } from '../db';
import { digest, makeCover, type CoverBlobs } from './image';

export type CoverSize = 'thumb' | 'full';
const STORE = { thumb: 'thumbs', full: 'covers' } as const;
// Адреса blob: живут до закрытия приложения. Сами картинки остаются на диске, память занимают только видимые.
const urls = { thumb: new Map<string, string>(), full: new Map<string, string>() };
const loading = new Map<string, Promise<string | undefined>>();

export function coverUrl(id: string, size: CoverSize = 'full'): Promise<string | undefined> {
  const hit = urls[size].get(id);
  if (hit) return Promise.resolve(hit);
  const key = size + id;
  let job = loading.get(key);
  if (!job) {
    job = (async () => {
      const d = await db;
      let blob = await d.get(STORE[size], id);
      if (!blob && size === 'thumb') {
        // Обложка сохранена старой версией: делаем миниатюру при первом показе.
        const full = await d.get('covers', id);
        if (full) {
          blob = await makeCover(full).then((c) => c.thumb, () => full);
          await d.put('thumbs', blob, id);
        }
      }
      loading.delete(key);
      if (!blob) return undefined;
      const url = URL.createObjectURL(blob);
      urls[size].set(id, url);
      return url;
    })();
    loading.set(key, job);
  }
  return job;
}

/** Адрес обложки. undefined — ещё читается, null — такой обложки нет. */
export function useCover(id: string | undefined, size: CoverSize = 'full'): string | null | undefined {
  const [state, set] = useState<{ id?: string; url?: string | null }>({});
  const ready = id ? urls[size].get(id) : undefined;
  useEffect(() => {
    if (!id || ready) return;
    let live = true;
    void coverUrl(id, size).then((url) => live && set({ id, url: url ?? null }));
    return () => { live = false; };
  }, [id, size, ready]);
  return ready ?? (id && state.id === id ? state.url : undefined);
}

/** Обложки, записанные в этом сеансе: нашид, для которого они нужны, может ещё добавляться. Неиспользованные уберёт следующий запуск. */
export const freshCovers = new Set<string>();

export async function putCover(id: string, c: CoverBlobs) {
  freshCovers.add(id);
  const d = await db;
  await Promise.all([d.put('covers', c.full, id), d.put('thumbs', c.thumb, id)]);
}

/** Сохраняет картинку как обложку и возвращает её id. */
export async function saveCover(image: Blob): Promise<string> {
  const c = await makeCover(image);
  const id = digest(new Uint8Array(await c.full.arrayBuffer()));
  await putCover(id, c);
  return id;
}

export async function dropCover(id: string) {
  const d = await db;
  await Promise.all([d.delete('covers', id), d.delete('thumbs', id)]);
  for (const size of ['thumb', 'full'] as const) {
    const url = urls[size].get(id);
    if (url) URL.revokeObjectURL(url);
    urls[size].delete(id);
  }
}

/** Картинка под постоянным ключом: аватар или фон. Фон не обрезаем. */
export async function saveNamed(id: string, image: Blob, max: number, crop: boolean) {
  let blob: Blob;
  if (crop) blob = (await makeCover(image)).full;
  else {
    const bmp = await createImageBitmap(image).catch(() => { throw new Error('Не удалось прочитать изображение'); });
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = Object.assign(document.createElement('canvas'), { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    blob = await new Promise((ok) => c.toBlob((b) => ok(b ?? image), 'image/jpeg', 0.82));
  }
  await dropCover(id);
  await (await db).put('covers', blob, id);
}
