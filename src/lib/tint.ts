/** Приглушённый оттенок обложки. null — картинку нельзя прочитать (источник не разрешает) или она чёрно-белая. */
export function tintOf(url: string): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image();
    if (!url.startsWith('blob:')) img.crossOrigin = 'anonymous';
    img.onerror = () => resolve(null);
    img.onload = () => {
      try {
        const n = 24;
        const c = document.createElement('canvas');
        c.width = c.height = n;
        const g = c.getContext('2d', { willReadFrequently: true })!;
        g.drawImage(img, 0, 0, n, n);
        const d = g.getImageData(0, 0, n, n).data;
        // Насыщенные пиксели весят больше: иначе любой пёстрый рисунок усреднится в серый.
        let r = 0, gr = 0, b = 0, w = 0;
        for (let i = 0; i < d.length; i += 4) {
          const max = Math.max(d[i], d[i + 1], d[i + 2]);
          const k = ((max - Math.min(d[i], d[i + 1], d[i + 2])) / (max || 1)) ** 2 * (max / 255) + 0.004;
          r += d[i] * k; gr += d[i + 1] * k; b += d[i + 2] * k; w += k;
        }
        resolve(muted(r / w, gr / w, b / w));
      } catch {
        resolve(null);
      }
    };
    img.src = url;
  });
}

/** Оставляет тон, но держит насыщенность и светлоту в узких пределах, чтобы не было кислотных цветов. */
function muted(r: number, g: number, b: number): string {
  const [x, y, z] = [r / 255, g / 255, b / 255];
  const max = Math.max(x, y, z);
  const min = Math.min(x, y, z);
  const d = max - min;
  const l = (max + min) / 2;
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  const h = !d ? 0 : max === x ? ((y - z) / d + 6) % 6 : max === y ? (z - x) / d + 2 : (x - y) / d + 4;
  return `hsl(${Math.round(h * 60)} ${Math.round(Math.min(s, 0.42) * 100)}% 76%)`;
}
