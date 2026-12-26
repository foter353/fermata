import { useEffect, useState } from 'react';
import { db } from '../db';

const urls = new Map<string, string>();
const loading = new Map<string, Promise<string | undefined>>();

export function coverUrl(id: string): Promise<string | undefined> {
  const hit = urls.get(id);
  if (hit) return Promise.resolve(hit);
  let p = loading.get(id);
  if (!p) {
    p = db.then((d) => d.get('covers', id)).then((blob) => {
      loading.delete(id);
      if (!blob) return undefined;
      const url = URL.createObjectURL(blob);
      urls.set(id, url);
      return url;
    });
    loading.set(id, p);
  }
  return p;
}

export function useCover(id?: string) {
  const [url, setUrl] = useState(id ? urls.get(id) : undefined);
  useEffect(() => {
    let live = true;
    setUrl(id ? urls.get(id) : undefined);
    if (id) void coverUrl(id).then((u) => live && setUrl(u));
    return () => { live = false; };
  }, [id]);
  return url;
}

/** Уменьшает картинку до 640px: обложки по 5–10 МБ в тегах — частая причина разбухшего хранилища. */
async function shrink(image: Blob, size: number): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(image);
    const side = Math.min(bmp.width, bmp.height);
    const out = Math.min(side, size);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = out;
    canvas.getContext('2d')!.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, out, out);
    bmp.close();
    return await new Promise((ok) => canvas.toBlob((b) => ok(b ?? image), 'image/jpeg', 0.88));
  } catch {
    throw new Error('Не удалось прочитать изображение');
  }
}

const digest = async (blob: Blob) => {
  const data = new Uint8Array(await blob.arrayBuffer());
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < data.length; i++) {
    h1 = Math.imul(h1 ^ data[i], 2654435761);
    h2 = Math.imul(h2 ^ data[i], 1597334677);
  }
  return `${(h1 >>> 0).toString(36)}${(h2 >>> 0).toString(36)}`;
};

/** Одинаковые обложки (весь альбом) хранятся один раз. */
export async function saveCover(image: Blob, id?: string): Promise<string> {
  const small = await shrink(image, 640);
  const key = id ?? `c${await digest(small)}`;
  await (await db).put('covers', small, key);
  const old = urls.get(key);
  if (old && id) {
    URL.revokeObjectURL(old);
    urls.delete(key);
  }
  return key;
}

/** Своя картинка для фона: без обрезки, до 1600px по длинной стороне. */
export async function saveBackdrop(image: Blob, id: string) {
  const bmp = await createImageBitmap(image).catch(() => { throw new Error('Не удалось прочитать изображение'); });
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * k);
  canvas.height = Math.round(bmp.height * k);
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const blob = await new Promise<Blob>((ok) => canvas.toBlob((b) => ok(b ?? image), 'image/jpeg', 0.82));
  await dropCover(id);
  await (await db).put('covers', blob, id);
}

export async function dropCover(id: string) {
  await (await db).delete('covers', id);
  const url = urls.get(id);
  if (url) URL.revokeObjectURL(url);
  urls.delete(id);
}
