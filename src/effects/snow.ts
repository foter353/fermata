import { clamp, mix } from './motion';

/** Все значения от 0 до 1, середина — обычный снегопад. */
export interface SnowParams { amount: number; speed: number; size: number; density: number }

interface Flake { x: number; y: number; /** 0 — далеко, 1 — у самого стекла. */ z: number; fall: number; sway: number; rate: number; phase: number; spin: number; turn: number; kind: number }

const LIMIT = 360;
/** Сколько снежинок нужно экрану: плотность не зависит от его размера, но у числа есть потолок. */
export const flakeCount = (density: number, width: number, height: number, light = false) => {
  const area = Math.max(0.3, (width * height) / (390 * 844)); // в маленьком предпросмотре снег тоже должен быть виден
  return Math.round(Math.min(LIMIT, mix(24, 190, clamp(density)) * Math.min(area, 2.6)) * (light ? 0.5 : 1));
};

/** Рисунки снежинок готовим один раз; кадр — это только копирование маленьких картинок. */
function sprites(color: string): HTMLCanvasElement[] {
  const make = (draw: (g: CanvasRenderingContext2D) => void) => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    g.translate(32, 32);
    draw(g);
    return c;
  };
  const dot = (stops: [number, number][]) => make((g) => {
    const grad = g.createRadialGradient(0, 0, 0, 0, 0, 32);
    for (const [at, a] of stops) grad.addColorStop(at, `rgb(${color} / ${a})`);
    g.fillStyle = grad;
    g.fillRect(-32, -32, 64, 64);
  });
  // Настоящий снег падает хлопьями: несколько слипшихся мягких комочков неправильной формы.
  const clump = (parts: [x: number, y: number, r: number, a: number][]) => make((g) => {
    for (const [x, y, r, a] of parts) {
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, `rgb(${color} / ${a})`);
      grad.addColorStop(0.45, `rgb(${color} / ${a * 0.72})`);
      grad.addColorStop(1, `rgb(${color} / 0)`);
      g.fillStyle = grad;
      g.fillRect(-32, -32, 64, 64);
    }
  });
  return [
    dot([[0, 1], [0.35, 0.95], [0.6, 0.35], [1, 0]]), // обычная
    dot([[0, 0.55], [0.5, 0.42], [0.82, 0.16], [1, 0]]), // не в фокусе: у самого стекла
    clump([[-6, -4, 17, 0.9], [7, 3, 15, 0.8], [0, 10, 13, 0.7], [9, -9, 10, 0.55], [-12, 8, 9, 0.5]]),
    clump([[0, -7, 15, 0.85], [-8, 6, 16, 0.8], [9, 7, 12, 0.7], [-3, -17, 9, 0.45], [15, -4, 8, 0.45]]),
  ];
}

export interface SnowOptions { /** Цвет в виде «255 255 255». */ color: string; light?: boolean; /** Смещение от параллакса в точках. */ shift?: () => [number, number] }

/**
 * Снегопад на одном canvas. Глубина складывается из трёх вещей: дальние снежинки меньше, медленнее и бледнее, ближние — крупнее, быстрее и чуть размыты.
 * Если устройство не успевает рисовать, снежинок становится меньше, а не музыка тормозит.
 */
export class Snow {
  private g: CanvasRenderingContext2D;
  private flakes: Flake[] = [];
  private art: HTMLCanvasElement[] = [];
  private raf = 0;
  private last = 0;
  private wind = 0;
  private clock = 0;
  private w = 0;
  private h = 0;
  /** Доля снежинок, которую тянет устройство. */
  private budget = 1;
  private frames = 0;
  private spent = 0;
  /** Среднее время кадра до того, как мы убрали часть снежинок. */
  private tried = 0;
  private adapt = true;
  constructor(private canvas: HTMLCanvasElement, private params: SnowParams, private options: SnowOptions) {
    this.g = canvas.getContext('2d')!;
    this.art = sprites(options.color);
    this.resize();
  }

  get running() { return this.raf !== 0; }
  get count() { return this.flakes.length; }

  set(params: SnowParams, options: SnowOptions) {
    if (options.color !== this.options.color) this.art = sprites(options.color);
    this.params = params;
    this.options = options;
    this.fill();
    if (!this.running) this.paint(0);
  }

  resize() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (!w || !h) return;
    // На очень больших экранах рисуем чуть крупнее пикселя: снег мягкий, разницы не видно, а памяти нужно в разы меньше.
    const dpr = Math.min(devicePixelRatio || 1, this.options.light ? 1 : 2, Math.sqrt(3.2e6 / (w * h)));
    if (w === this.w && h === this.h && this.canvas.width === Math.round(w * dpr)) return;
    // Снежинки остаются на своих местах в долях экрана, поэтому поворот телефона не сбивает снегопад.
    for (const f of this.flakes) { f.x *= w / (this.w || w); f.y *= h / (this.h || h); }
    this.w = w;
    this.h = h;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.g.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.fill();
    if (!this.running) this.paint(0);
  }

  private fill() {
    const want = Math.max(6, Math.round(flakeCount(this.params.density, this.w, this.h, this.options.light) * this.budget));
    while (this.flakes.length < want) this.flakes.push(this.create(Math.random() * this.h));
    this.flakes.length = want;
  }
  private create(y: number): Flake {
    // Дальних больше, чем ближних, — как в настоящем снегопаде.
    const z = Math.random() ** 1.9;
    return {
      x: Math.random() * (this.w + 80) - 40, y, z, fall: 0.8 + Math.random() * 0.45, sway: 5 + Math.random() * 16, rate: 0.35 + Math.random() * 0.8, phase: Math.random() * 6.283,
      spin: (Math.random() - 0.5) * 0.9, turn: Math.random() * 6.283, kind: z > 0.86 ? 1 : z > 0.3 && Math.random() < 0.7 ? 2 + (Math.random() < 0.5 ? 1 : 0) : 0,
    };
  }

  start() {
    if (this.running) return;
    this.last = 0;
    this.frames = this.spent = 0;
    const loop = (t: number) => {
      this.raf = requestAnimationFrame(loop);
      const ms = this.last ? t - this.last : 16;
      this.last = t;
      if (ms < 250) this.watch(ms);
      this.paint(Math.min(ms, 60) / 1000);
    };
    this.raf = requestAnimationFrame(loop);
  }
  /** Останавливает анимацию. С `still` остаётся неподвижный кадр, без него холст очищается. */
  stop(still = false) {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    if (still) this.paint(0);
    else this.g.clearRect(0, 0, this.w, this.h);
  }
  destroy() {
    this.stop();
    this.flakes = [];
    this.art = [];
    this.canvas.width = this.canvas.height = 0;
  }

  /** Раз в 45 кадров смотрим на среднее время. Медленно — убираем часть снежинок и проверяем, помогло ли. */
  private watch(ms: number) {
    if (!this.adapt) return;
    this.spent += ms;
    if (++this.frames < 45) return;
    const mean = this.spent / this.frames;
    this.frames = this.spent = 0;
    if (mean < 24) { this.tried = 0; return; }
    if (this.tried && mean > this.tried * 0.92) {
      // Не помогло: частоту ограничивает система (например, энергосбережение на iPhone), а не снег. Возвращаем как было.
      this.budget = 1;
      this.adapt = false;
    } else {
      this.tried = mean;
      this.budget = Math.max(0.25, this.budget * 0.6);
    }
    this.fill();
  }

  private paint(dt: number) {
    const { g, w, h } = this;
    if (!w) return;
    const { amount, speed, size } = this.params;
    this.clock += dt;
    // Ветер — сумма медленных волн: порывы не повторяются заметно и не дёргаются.
    const gust = Math.sin(this.clock * 0.13) * 0.6 + Math.sin(this.clock * 0.31 + 1.7) * 0.3 + Math.sin(this.clock * 0.07 + 4) * 0.5;
    this.wind += (gust * mix(6, 34, amount) - this.wind) * Math.min(1, dt * 0.8);
    const pace = mix(14, 92, speed);
    const scale = mix(0.55, 1.9, size);
    const [px, py] = this.options.shift?.() ?? [0, 0];
    g.clearRect(0, 0, w, h);
    for (const f of this.flakes) {
      const near = 0.28 + f.z * 1.05;
      // Невидимые вихри: в разных местах экрана снег летит чуть по-разному, а не строем.
      const swirl = Math.sin(f.y * 0.011 + this.clock * 0.35) * Math.cos(f.x * 0.008 - this.clock * 0.21);
      f.y += pace * f.fall * near * (1 + swirl * 0.28) * dt;
      f.x += (this.wind + swirl * 15) * near * dt;
      f.turn += f.spin * dt;
      if (f.y > h + 24) { f.y = -24; f.x = Math.random() * (w + 80) - 40; }
      if (f.x > w + 44) f.x = -44;
      else if (f.x < -44) f.x = w + 44;
      const r = (1.3 + f.z * 4.6) * scale * (f.kind === 1 ? 1.75 : f.kind > 1 ? 1.2 : 1);
      const x = f.x + Math.sin(this.clock * f.rate + f.phase) * f.sway * near + px * (0.4 + f.z * 1.4);
      const y = f.y + py * (0.4 + f.z * 1.4);
      g.globalAlpha = clamp(mix(0.3, 1, amount) * (f.kind === 1 ? 0.5 : 0.36 + f.z * 0.8));
      const img = this.art[f.kind];
      if (f.kind > 1) {
        g.save();
        g.translate(x, y);
        g.rotate(f.turn);
        g.drawImage(img, -r, -r, r * 2, r * 2);
        g.restore();
      } else g.drawImage(img, x - r, y - r, r * 2, r * 2);
    }
    g.globalAlpha = 1;
  }
}
