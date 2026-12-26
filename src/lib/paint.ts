/** Кадрирование и цвет обложки. Предпросмотр делает CSS, а здесь то же самое считается для сохранения: canvas.filter есть не во всех Safari. */
export interface Look {
  /** Центр кадра в долях картинки и увеличение (1 — картинка заполняет кадр по короткой стороне). */
  x: number; y: number; zoom: number;
  turn: 0 | 1 | 2 | 3; flip: boolean;
  bright: number; contrast: number; color: number; warm: number;
}
export const PLAIN: Look = { x: 0.5, y: 0.5, zoom: 1, turn: 0, flip: false, bright: 1, contrast: 1, color: 1, warm: 0 };
export const cssFilter = (l: Look) => `brightness(${l.bright}) contrast(${l.contrast}) saturate(${l.color}) sepia(${l.warm})`;

/** Не даёт показать пустоту за краем картинки. w и h — размеры уже повёрнутой картинки. */
export function clamp(l: Look, w: number, h: number): Look {
  const zoom = Math.max(1, Math.min(6, l.zoom));
  const side = Math.min(w, h) / zoom;
  const lim = (v: number, full: number) => { const half = side / 2 / full; return Math.max(half, Math.min(1 - half, v)); };
  return { ...l, zoom, x: lim(l.x, w), y: lim(l.y, h) };
}

export async function render(image: Blob, l: Look): Promise<Blob> {
  const bmp = await createImageBitmap(image);
  const odd = l.turn % 2 === 1;
  const [w, h] = odd ? [bmp.height, bmp.width] : [bmp.width, bmp.height];
  const side = Math.min(w, h) / l.zoom;
  const out = Math.round(Math.min(800, Math.max(side, 400)));
  const c = Object.assign(document.createElement('canvas'), { width: out, height: out });
  const g = c.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.translate(out / 2, out / 2);
  g.scale(out / side, out / side);
  g.translate(-(l.x - 0.5) * w, -(l.y - 0.5) * h);
  g.rotate((l.turn * Math.PI) / 2);
  g.scale(l.flip ? -1 : 1, 1);
  g.drawImage(bmp, -bmp.width / 2, -bmp.height / 2);
  bmp.close();
  if (l.bright !== 1 || l.contrast !== 1 || l.color !== 1 || l.warm) {
    const data = g.getImageData(0, 0, out, out);
    const d = data.data;
    // Яркость и контраст зависят только от самого значения, поэтому считаем их для 256 чисел, а не для каждой точки.
    const tone = Float32Array.from({ length: 256 }, (_, v) => Math.max(0, Math.min(255, (Math.min(255, v * l.bright) - 127.5) * l.contrast + 127.5)));
    const s = l.color;
    const k = 1 - l.warm;
    const cut = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);
    for (let i = 0; i < d.length; i += 4) {
      const r = tone[d[i]];
      const a = tone[d[i + 1]];
      const b = tone[d[i + 2]];
      const grey = 0.213 * r + 0.715 * a + 0.072 * b;
      const r2 = cut(grey + (r - grey) * s);
      const g2 = cut(grey + (a - grey) * s);
      const b2 = cut(grey + (b - grey) * s);
      // Массив сам обрезает значения до 0…255
      d[i] = (0.393 + 0.607 * k) * r2 + (0.769 - 0.769 * k) * g2 + (0.189 - 0.189 * k) * b2;
      d[i + 1] = (0.349 - 0.349 * k) * r2 + (0.686 + 0.314 * k) * g2 + (0.168 - 0.168 * k) * b2;
      d[i + 2] = (0.272 - 0.272 * k) * r2 + (0.534 - 0.534 * k) * g2 + (0.131 + 0.869 * k) * b2;
    }
    g.putImageData(data, 0, 0);
  }
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('Не удалось сохранить изображение'))), 'image/jpeg', 0.92));
}

/** Рисует узор (svg) в обычную картинку, чтобы его можно было кадрировать и хранить как любую обложку. */
export async function rasterize(url: string): Promise<Blob> {
  const img = new Image();
  img.src = url;
  await img.decode();
  const c = Object.assign(document.createElement('canvas'), { width: 800, height: 800 });
  c.getContext('2d')!.drawImage(img, 0, 0, 800, 800);
  return new Promise((ok) => c.toBlob((b) => ok(b!), 'image/png'));
}
