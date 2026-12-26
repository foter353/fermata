/** Обработка картинок. Работает и в окне, и в worker. */
export interface CoverBlobs { full: Blob; thumb: Blob }

const FULL = 800;
const THUMB = 160;

async function square(bmp: ImageBitmap, size: number, quality: number): Promise<Blob> {
  const side = Math.min(bmp.width, bmp.height);
  const out = Math.min(side, size);
  const args = [bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, out, out] as const;
  if (typeof OffscreenCanvas !== 'undefined') {
    const c = new OffscreenCanvas(out, out);
    c.getContext('2d')!.drawImage(...args);
    return c.convertToBlob({ type: 'image/jpeg', quality });
  }
  const c = Object.assign(document.createElement('canvas'), { width: out, height: out });
  c.getContext('2d')!.drawImage(...args);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('Не удалось сохранить изображение'))), 'image/jpeg', quality));
}

/** Квадратная обложка двух размеров: большая для плеера, маленькая для списков. */
export async function makeCover(image: Blob): Promise<CoverBlobs> {
  const bmp = await createImageBitmap(image).catch(() => { throw new Error('Не удалось прочитать изображение'); });
  try {
    const [full, thumb] = await Promise.all([square(bmp, FULL, 0.86), square(bmp, THUMB, 0.8)]);
    return { full, thumb };
  } finally {
    bmp.close();
  }
}

/** Отпечаток содержимого: одинаковые обложки целого альбома хранятся один раз. */
export function digest(data: Uint8Array): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < data.length; i++) {
    a = Math.imul(a ^ data[i], 2654435761);
    b = Math.imul(b ^ data[i], 1597334677);
  }
  return `c${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`;
}
