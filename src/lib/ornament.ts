/**
 * Исламские орнаменты, построенные циркулем и линейкой: звёзды, розетки, арки.
 * Один модуль рисует стандартные обложки, фоны тем и иконки приложения.
 */
const f = (n: number) => +n.toFixed(2);
const pt = (cx: number, cy: number, r: number, a: number) => `${f(cx + r * Math.cos(a))} ${f(cy + r * Math.sin(a))}`;

/** Контур звезды {n/k}: k чем больше, тем острее лучи. */
export function star(cx: number, cy: number, r: number, n: number, k: number, rot = -Math.PI / 2) {
  const inner = (r * Math.cos((Math.PI * k) / n)) / Math.cos((Math.PI * (k - 1)) / n);
  let d = '';
  for (let i = 0; i < n * 2; i++) d += `${i ? 'L' : 'M'}${pt(cx, cy, i % 2 ? inner : r, rot + (i * Math.PI) / n)}`;
  return `${d}Z`;
}

/** Розетка: звезда в центре, лепестки-«миндалины» вокруг и внешняя звезда. */
export function rosette(cx: number, cy: number, r: number, n: number, rot = -Math.PI / 2) {
  let d = star(cx, cy, r * 0.36, n, Math.max(2, Math.floor(n / 2) - 2), rot);
  const step = (2 * Math.PI) / n;
  for (let i = 0; i < n; i++) {
    const a = rot + i * step;
    d += `M${pt(cx, cy, r * 0.36, a)}L${pt(cx, cy, r * 0.62, a - step * 0.36)}L${pt(cx, cy, r * 0.84, a - step * 0.27)}L${pt(cx, cy, r, a)}L${pt(cx, cy, r * 0.84, a + step * 0.27)}L${pt(cx, cy, r * 0.62, a + step * 0.36)}Z`;
  }
  return d;
}

/** Решётка «звезда и крест»: восьмиконечные звёзды касаются лучами, между ними получаются кресты. */
export function lattice(size: number, cells: number) {
  const c = size / cells;
  let d = '';
  for (let y = 0; y <= cells; y++) for (let x = 0; x <= cells; x++) {
    d += star(x * c, y * c, c / 2, 8, 2, 0) + star(x * c, y * c, c * 0.24, 8, 3, 0);
    if (x < cells && y < cells) d += star((x + 0.5) * c, (y + 0.5) * c, c * 0.13, 4, 1.5, 0);
  }
  return d;
}

/** Килевидная арка — силуэт михраба. */
export const arch = (x: number, top: number, w: number, bottom: number) => {
  const h = w * 0.62;
  return `M${f(x)} ${f(bottom)}V${f(top + h)}C${f(x)} ${f(top + h * 0.42)} ${f(x + w * 0.36)} ${f(top + h * 0.34)} ${f(x + w / 2)} ${f(top)}C${f(x + w * 0.64)} ${f(top + h * 0.34)} ${f(x + w)} ${f(top + h * 0.42)} ${f(x + w)} ${f(top + h)}V${f(bottom)}`;
};

/** Полумесяц рогами вправо-вверх. */
export function crescent(cx: number, cy: number, r: number, rot = -0.5, thin = 0.8) {
  const a = 0.62;
  const p1 = pt(cx, cy, r, rot - a);
  const p2 = pt(cx, cy, r, rot + a);
  return `M${p1}A${f(r)} ${f(r)} 0 1 0 ${p2}A${f(r * thin)} ${f(r * thin)} 0 1 1 ${p1}Z`;
}

/** Мечеть: купол, малые купола и два минарета. Стоит на линии `base`. */
export function mosque(cx: number, base: number, w: number) {
  const u = w / 100;
  const p = (x: number, y: number) => `${f(cx + x * u)} ${f(base - y * u)}`;
  const dome = (x: number, y: number, r: number) =>
    `M${p(x - r, y)}C${p(x - r * 1.28, y + r * 0.8)} ${p(x - r * 0.42, y + r * 1.24)} ${p(x, y + r * 1.86)}C${p(x + r * 0.42, y + r * 1.24)} ${p(x + r * 1.28, y + r * 0.8)} ${p(x + r, y)}Z`;
  const minaret = (x: number) =>
    `M${p(x - 2.4, 0)}V${f(base - 48 * u)}H${f(cx + (x - 3.4) * u)}V${f(base - 51 * u)}H${f(cx + (x - 1.8) * u)}V${f(base - 62 * u)}L${p(x, 72)}L${p(x + 1.8, 62)}V${f(base - 51 * u)}H${f(cx + (x + 3.4) * u)}V${f(base - 48 * u)}H${f(cx + (x + 2.4) * u)}V${f(base)}Z`;
  return `M${p(-36, 0)}V${f(base - 17 * u)}H${f(cx - 17 * u)}V${f(base - 25 * u)}H${f(cx + 17 * u)}V${f(base - 17 * u)}H${f(cx + 36 * u)}V${f(base)}Z${dome(0, 25, 15)}${dome(-26, 17, 7)}${dome(26, 17, 7)}${minaret(-43)}${minaret(43)}`;
}

export const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

/** Пары «фон — рисунок — второй тон»: ночь, изумруд, песок, гранат, лазурь, шафран, графит. */
const PAIRS = [
  ['#111b36', '#d9b877', '#1d2b52'], ['#0c3b31', '#e3d3a4', '#14564a'], ['#d9c29a', '#6b4a26', '#e7d6b5'], ['#4a1524', '#e6bd86', '#682236'],
  ['#0f4a5c', '#bfe3dc', '#17657a'], ['#8a5a1c', '#fbe6b8', '#a87127'], ['#22252c', '#c9ced8', '#31353f'], ['#e9e3d5', '#1f5a4c', '#f5f1e7'],
];

/** Стандартная обложка: рисунок и цвет зависят только от названия, поэтому у трека они всегда одни и те же. */
export function ornamentSvg(seed: string): string {
  const h = hash(seed);
  const [bg, ink, soft] = PAIRS[h % PAIRS.length];
  const line = (d: string, w: number, o = 1) => `<path d="${d}" fill="none" stroke="${ink}" stroke-width="${w}" stroke-linejoin="round" opacity="${o}"/>`;
  const fill = (d: string, c: string, o = 1) => `<path d="${d}" fill="${c}" opacity="${o}"/>`;
  let body = '';
  switch ((h >>> 5) % 6) {
    case 0:
      body = fill(lattice(100, 4), soft) + line(lattice(100, 4), 0.55);
      break;
    case 1:
      body = fill(star(50, 50, 44, 12, 4), soft) + line(rosette(50, 50, 40, 12), 0.8) + line(star(50, 50, 44, 12, 4), 0.8) + line(rosette(0, 0, 28, 12) + rosette(100, 0, 28, 12) + rosette(0, 100, 28, 12) + rosette(100, 100, 28, 12), 0.5, 0.6);
      break;
    case 2:
      body = `${fill(`M0 74Q26 62 50 71T100 66V100H0Z`, soft)}${fill('M0 86Q34 72 62 84T100 82V100H0Z', ink, 0.16)}${fill(crescent(52, 38, 17), ink)}${fill(star(74, 27, 3.4, 8, 3), ink)}${fill(star(24, 22, 1.8, 8, 3), ink, 0.7)}${fill(star(84, 52, 1.5, 8, 3), ink, 0.6)}`;
      break;
    case 3:
      body = `${line(lattice(100, 5), 0.4, 0.35)}${fill(arch(22, 14, 56, 101), soft)}${line(arch(22, 14, 56, 101) + arch(27, 22, 46, 101), 0.9)}${line(rosette(50, 60, 17, 8), 0.8)}`;
      break;
    case 4:
      body = fill(star(50, 50, 41, 8, 2, 0), soft) + line(star(50, 50, 41, 8, 2, 0) + star(50, 50, 36, 8, 2, 0) + rosette(50, 50, 28, 8), 0.8) + line(star(50, 50, 60, 8, 2, 0) + star(50, 50, 64, 8, 2, 0), 0.5, 0.6);
      break;
    default:
      body = `${fill('M50 36m-22 0a22 22 0 1 0 44 0a22 22 0 1 0-44 0', soft)}${fill(mosque(50, 84, 82), ink)}${fill('M0 84H100V100H0Z', ink, 0.9)}`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="${bg}"/>${body}</svg>`;
}

const cache = new Map<string, string>();
/** Стандартная обложка как data-URI. Кэшируется: у больших альбомов она одна на всех. */
export function ornamentUrl(seed: string): string {
  let url = cache.get(seed);
  if (!url) {
    url = `data:image/svg+xml,${encodeURIComponent(ornamentSvg(seed))}`;
    if (cache.size > 400) cache.delete(cache.keys().next().value!);
    cache.set(seed, url);
  }
  return url;
}
