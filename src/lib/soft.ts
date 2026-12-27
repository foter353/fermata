import { useEffect, useRef } from 'react';

export interface SoftOptions { /** Радиус размытия в долях стороны картинки. */ blur: number; /** Прозрачные поля вокруг, чтобы края растворялись. */ pad?: number; bright?: number; saturate?: number }

const SIDE = 96;
const cache = new Map<string, Promise<ImageData | null>>();

/** Три прохода скользящего среднего дают почти настоящее гауссово размытие и стоят одинаково при любом радиусе. */
function box(src: Float32Array, size: number, r: number) {
  const out = new Float32Array(src.length);
  const n = r * 2 + 1;
  const at = (i: number) => Math.max(0, Math.min(size - 1, i));
  // Пишем результат повёрнутым на 90°: второй такой же проход размоет вторую ось и вернёт поворот.
  for (let y = 0; y < size; y++) for (let c = 0; c < 4; c++) {
    let sum = 0;
    for (let i = -r; i <= r; i++) sum += src[(y * size + at(i)) * 4 + c];
    for (let x = 0; x < size; x++) {
      out[(x * size + y) * 4 + c] = sum / n;
      sum += src[(y * size + at(x + r + 1)) * 4 + c] - src[(y * size + at(x - r)) * 4 + c];
    }
  }
  return out;
}

async function soften(src: string, o: SoftOptions): Promise<ImageData | null> {
  const img = new Image();
  img.src = src;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = c.height = SIDE;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingQuality = 'high';
  const pad = Math.round(SIDE * (o.pad ?? 0));
  const side = SIDE - pad * 2;
  const k = side / Math.min(img.naturalWidth || 1, img.naturalHeight || 1);
  const [w, h] = [(img.naturalWidth || 1) * k, (img.naturalHeight || 1) * k];
  g.save();
  g.beginPath();
  g.rect(pad, pad, side, side);
  g.clip();
  g.drawImage(img, (SIDE - w) / 2, (SIDE - h) / 2, w, h);
  g.restore();
  const data = g.getImageData(0, 0, SIDE, SIDE);
  let px = new Float32Array(data.data.length);
  // Цвет умножаем на прозрачность, иначе по краям появилась бы тёмная кайма.
  for (let i = 0; i < px.length; i += 4) {
    const a = data.data[i + 3] / 255;
    for (let j = 0; j < 3; j++) px[i + j] = data.data[i + j] * a;
    px[i + 3] = data.data[i + 3];
  }
  const r = Math.max(1, Math.round(o.blur * side));
  for (let i = 0; i < 6; i++) px = box(px, SIDE, r);
  const [b, s] = [o.bright ?? 1, o.saturate ?? 1];
  for (let i = 0; i < px.length; i += 4) {
    const a = px[i + 3] / 255 || 1;
    const [x, y, z] = [px[i] / a, px[i + 1] / a, px[i + 2] / a];
    const grey = 0.213 * x + 0.715 * y + 0.072 * z;
    data.data[i] = (grey + (x - grey) * s) * b;
    data.data[i + 1] = (grey + (y - grey) * s) * b;
    data.data[i + 2] = (grey + (z - grey) * s) * b;
    data.data[i + 3] = px[i + 3];
  }
  return data;
}

/**
 * Холст с размытой картинкой. Размывается один раз, дальше это обычная маленькая картинка, растянутая видеокартой.
 * CSS-фильтр делал бы ту же работу заново в каждом кадре, пока на экране что-то движется.
 */
export function useSoft(src: string, o: SoftOptions) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { blur, pad, bright, saturate } = o;
  useEffect(() => {
    let live = true;
    const key = [blur, pad, bright, saturate, src].join('|');
    let job = cache.get(key);
    if (!job) {
      cache.set(key, (job = soften(src, { blur, pad, bright, saturate }).catch(() => null)));
      if (cache.size > 12) cache.delete(cache.keys().next().value!);
    }
    void job.then((d) => {
      const c = ref.current;
      if (!live || !c || !d) return;
      c.width = c.height = SIDE;
      c.getContext('2d')!.putImageData(d, 0, 0);
      c.dataset.ready = '';
    });
    return () => { live = false; };
  }, [src, blur, pad, bright, saturate]);
  return ref;
}
