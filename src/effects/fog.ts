import { clamp, mix } from './motion';

/** Все значения от 0 до 1. */
export interface FogParams { amount: number; speed: number; density: number; blur: number }

const W = 320;
const H = 160;
const OCTAVES = 5;

/** Гладкий шум, который сходится по горизонтали: слой можно двигать бесконечно, и шва не видно. */
function octave(cells: number, seed: number): Float32Array {
  const rows = Math.max(2, Math.round(cells / 1.6)) + 2;
  let s = seed;
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  const grid = Float32Array.from({ length: cells * rows }, rnd);
  const out = new Float32Array(W * H);
  const ease = (t: number) => t * t * (3 - 2 * t);
  for (let y = 0; y < H; y++) {
    const fy = (y / H) * (rows - 1.001);
    const y0 = Math.floor(fy);
    const ty = ease(fy - y0);
    for (let x = 0; x < W; x++) {
      const fx = (x / W) * cells;
      const x0 = Math.floor(fx);
      const tx = ease(fx - x0);
      const a = grid[y0 * cells + x0];
      const b = grid[y0 * cells + ((x0 + 1) % cells)];
      const c = grid[(y0 + 1) * cells + x0];
      const d = grid[(y0 + 1) * cells + ((x0 + 1) % cells)];
      out[y * W + x] = (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
    }
  }
  return out;
}
const noise = new Map<number, Float32Array[]>();
const octaves = (seed: number) => {
  let list = noise.get(seed);
  if (!list) noise.set(seed, (list = Array.from({ length: OCTAVES }, (_, i) => octave(3 * 2 ** i, seed * 97 + i * 13 + 1))));
  return list;
};

export interface Layer { seed: number; /** Где туман гуще всего: 0 — верх, 1 — низ. */ level: number; spread: number; alpha: number; /** Секунд на полный проход при обычной скорости. */ time: number; back?: boolean }
/** Дальний слой держится у горизонта и почти стоит, ближний стелется внизу и плывёт быстрее. */
export const LAYERS: Layer[] = [
  { seed: 1, level: 0.42, spread: 0.42, alpha: 0.5, time: 210 },
  { seed: 2, level: 0.66, spread: 0.36, alpha: 0.72, time: 130, back: true },
  { seed: 3, level: 0.9, spread: 0.4, alpha: 0.9, time: 84 },
];

/** Прозрачность тумана в каждой точке слоя. Отдельно от рисования, чтобы проверять числами. */
export function fogField(layer: Layer, p: FogParams): Uint8ClampedArray {
  const list = octaves(layer.seed);
  // Чем сильнее размытие, тем меньше мелких деталей: туман становится мягче без дорогого filter: blur.
  const detail = list.map((_, i) => (i ? Math.pow(mix(0.62, 0.2, p.blur), i) : 1));
  const sum = detail.reduce((a, b) => a + b, 0);
  const edge = mix(0.54, 0.18, p.density); // порог: выше — отдельные клочья, ниже — сплошная пелена
  const soft = mix(0.2, 0.42, p.blur);
  const strength = layer.alpha * mix(0.16, 1, p.amount) * 255 * 0.8;
  const out = new Uint8ClampedArray(W * H);
  for (let y = 0; y < H; y++) {
    const away = (y / H - layer.level) / layer.spread;
    const band = Math.exp(-away * away);
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      let v = 0;
      for (let k = 0; k < list.length; k++) v += list[k][i] * detail[k];
      const t = clamp((v / sum - edge) / soft);
      out[i] = t * t * (3 - 2 * t) * band * strength;
    }
  }
  return out;
}

/** Один слой: маленькая картинка, растянутая на два экрана. Движение делает видеокарта, на JavaScript оно не влияет. */
export class FogLayer {
  private anim: Animation;
  /** Медленное «дыхание» слоя: туман плывёт неровно, приподнимается, редеет и снова сгущается. */
  private breath: Animation | null;
  constructor(private canvas: HTMLCanvasElement, private layer: Layer) {
    canvas.width = W * 2; // рисунок повторён дважды, сдвиг ровно на половину возвращает к началу
    canvas.height = H;
    const path = [{ transform: 'translate3d(0, 0, 0)' }, { transform: 'translate3d(-50%, 0, 0)' }];
    this.anim = canvas.animate(layer.back ? path.reverse() : path, { duration: layer.time * 1000, iterations: Infinity });
    this.anim.currentTime = layer.seed * 9000;
    this.anim.pause();
    const s = layer.seed;
    this.breath = canvas.parentElement?.animate([
      { transform: 'translate3d(0, 0, 0) scale(1)', opacity: 1, easing: 'cubic-bezier(.45, 0, .4, 1)' },
      { transform: `translate3d(${s % 2 ? -5 : 6}%, ${-2 - s}%, 0) scale(1.09)`, opacity: 0.62, offset: 0.3 + s * 0.05, easing: 'cubic-bezier(.3, 0, .6, 1)' },
      { transform: `translate3d(${s % 2 ? 4 : -3}%, ${1.5 + s * 0.6}%, 0) scale(1.03)`, opacity: 0.94, offset: 0.68 + s * 0.04, easing: 'cubic-bezier(.5, 0, .5, 1)' },
      { transform: 'translate3d(0, 0, 0) scale(1)', opacity: 1 },
    ], { duration: (37 + s * 11) * 1000, iterations: Infinity }) ?? null;
    this.breath?.pause();
  }
  draw(p: FogParams, color: string) {
    const [r, g, b] = color.split(' ').map(Number);
    const field = fogField(this.layer, p);
    const img = new ImageData(W, H);
    for (let i = 0; i < field.length; i++) {
      img.data[i * 4] = r;
      img.data[i * 4 + 1] = g;
      img.data[i * 4 + 2] = b;
      img.data[i * 4 + 3] = field[i];
    }
    const c = this.canvas.getContext('2d')!;
    c.putImageData(img, 0, 0);
    c.putImageData(img, W, 0);
    // Скорость меняем на ходу: слой не перескакивает.
    const rate = mix(0.25, 3.4, p.speed ** 1.5);
    this.anim.updatePlaybackRate(rate);
    this.breath?.updatePlaybackRate(Math.sqrt(rate));
  }
  run(on: boolean) {
    for (const a of [this.anim, this.breath]) if (on) a?.play(); else a?.pause();
  }
  get playing() { return this.anim.playState === 'running'; }
  destroy() {
    this.anim.cancel();
    this.breath?.cancel();
    this.canvas.width = this.canvas.height = 0;
  }
}
