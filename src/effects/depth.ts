import { clamp, stillWanted } from './motion';

export type DepthLevel = 'low' | 'mid' | 'high';
/** Наибольший сдвиг дальнего фона в точках. */
export const REACH: Record<DepthLevel, number> = { low: 9, mid: 17, high: 28 };

/**
 * Слои двигаются вслед за мышью или наклоном телефона, каждый со своей силой: дальний фон — больше всех, обложки и передняя панель — чуть-чуть и в обратную сторону.
 * Содержание страницы неподвижно, поэтому читать и нажимать удобно.
 */
const FRONT = -0.12;
const PLANES: [selector: string, power: number][] = [
  ['.amb-scene, .amb-pattern, .amb .blur-cover, .full-bg .blur-cover', 1],
  ['.amb-light', -1.6],
  ['[data-fog]', 0.55],
  ['.lead-art .cover, .fresh .cover, .uneven .scroller, .small-shelf .scroller, .strip-art, .fan, .starred, .hero-cover, .welcome-window img', -0.24],
  ['.dock > .mini, .dock > .tabs', FRONT],
];

let level: DepthLevel | null = null;
let target = { x: 0, y: 0 };
let now = { x: 0, y: 0 };
let scrolled = 0;
let raf = 0;
let last = 0;
let planes: { el: HTMLElement; power: number }[] = [];
let looked = 0;
let base: { beta: number; gamma: number } | null = null;

/** Сдвиг для снега: ближние снежинки движутся сильнее дальних. */
export const depthShift = (): [number, number] => (level ? [-now.x * REACH[level] * 0.5, -now.y * REACH[level] * 0.5] : [0, 0]);

/** Берём только то, что сейчас на экране: движение сотни карточек за его пределами никто не увидит. */
function look() {
  looked = performance.now();
  const next: typeof planes = [];
  for (const [selector, power] of PLANES) {
    for (const el of document.querySelectorAll<HTMLElement>(selector)) {
      const r = el.getBoundingClientRect();
      if (r.bottom > -60 && r.top < innerHeight + 60 && r.width) next.push({ el, power });
    }
  }
  for (const { el } of planes) if (!next.some((n) => n.el === el)) clear(el);
  planes = next;
}
const clear = (el: HTMLElement) => {
  el.style.translate = '';
  el.style.willChange = '';
};

function frame(t: number) {
  raf = 0;
  if (!level) return;
  if (performance.now() - looked > 400) look();
  // Плавное приближение к цели: резкое движение руки не превращается в рывок.
  // Считаем по времени, а не по кадрам: на экране 120 Гц и на медленном телефоне скорость одинаковая.
  const ease = 1 - Math.exp(-Math.min(t - (last || t - 16), 100) / 230);
  last = t;
  now.x += (target.x - now.x) * ease;
  now.y += (target.y - now.y) * ease;
  const reach = REACH[level];
  const lift = clamp(scrolled / 1400, 0, 1) * reach * 0.8;
  for (const { el, power } of planes) {
    // Панель плеера ходит только по вертикали: полоса перемотки не должна убегать из-под пальца.
    const x = power === FRONT ? 0 : now.x * reach * power;
    const y = now.y * reach * power - (power > 0 ? lift * power : 0);
    el.style.willChange = 'translate';
    el.style.translate = `${x.toFixed(2)}px ${y.toFixed(2)}px`;
  }
  const art = document.querySelector<HTMLElement>('.full.open .art-tilt');
  if (art) {
    const turn = { low: 3, mid: 6, high: 10 }[level];
    art.style.transform = `perspective(900px) rotateX(${(-now.y * turn).toFixed(2)}deg) rotateY(${(now.x * turn).toFixed(2)}deg)`;
    art.style.setProperty('--shine', `${(50 + now.x * 45).toFixed(1)}% ${(35 + now.y * 45).toFixed(1)}%`);
  }
  // Всё встало на места — цикл останавливается и ничего не тратит.
  if (Math.abs(target.x - now.x) + Math.abs(target.y - now.y) > 0.004) raf = requestAnimationFrame(frame);
  else last = 0;
}
const wake = () => { if (level && !raf && !document.hidden) raf = requestAnimationFrame(frame); };

const pointer = (e: PointerEvent) => {
  if (e.pointerType !== 'mouse') return;
  target = { x: (e.clientX / innerWidth) * 2 - 1, y: (e.clientY / innerHeight) * 2 - 1 };
  wake();
};
const leave = () => { target = { x: 0, y: 0 }; wake(); };
const tilt = (e: DeviceOrientationEvent) => {
  if (e.beta === null || e.gamma === null) return;
  // Точка отсчёта — то, как телефон держат сейчас; она медленно подстраивается, если человек лёг или сел.
  base ??= { beta: e.beta, gamma: e.gamma };
  base.beta += (e.beta - base.beta) * 0.01;
  base.gamma += (e.gamma - base.gamma) * 0.01;
  const side = (screen.orientation?.angle ?? 0) % 180 !== 0;
  const [dx, dy] = side ? [e.beta - base.beta, base.gamma - e.gamma] : [e.gamma - base.gamma, e.beta - base.beta];
  const next = { x: clamp(dx / 22, -1, 1), y: clamp(dy / 22, -1, 1) };
  if (Math.abs(next.x - target.x) + Math.abs(next.y - target.y) < 0.012) return; // дрожание датчика
  target = next;
  wake();
};
const scroll = () => { scrolled = scrollY; wake(); };
const route = () => { looked = 0; wake(); };
const EVENTS: [string, EventListener][] = [
  ['pointermove', pointer as EventListener], ['blur', leave], ['deviceorientation', tilt as EventListener], ['scroll', scroll], ['hashchange', route], ['resize', route], ['depth-refresh', route],
];

type Ask = { requestPermission?: () => Promise<'granted' | 'denied'> };
/** На iPhone датчик наклона нужно разрешить, и спросить об этом можно только в ответ на нажатие. */
export const tiltNeedsAsk = () => matchMedia('(pointer: coarse)').matches && typeof DeviceOrientationEvent !== 'undefined' && typeof (DeviceOrientationEvent as unknown as Ask).requestPermission === 'function';
export const askTilt = async (): Promise<boolean> => {
  if (!tiltNeedsAsk()) return true;
  return (await (DeviceOrientationEvent as unknown as Ask).requestPermission!().catch(() => 'denied')) === 'granted';
};

export function setDepth(next: DepthLevel | null) {
  const on = next !== null && !stillWanted();
  if (on === (level !== null)) {
    if (on) { level = next; looked = 0; wake(); }
    return;
  }
  if (on) {
    level = next;
    base = null;
    scrolled = scrollY;
    for (const [n, f] of EVENTS) addEventListener(n, f, { passive: true });
    wake();
  } else {
    level = null;
    for (const [n, f] of EVENTS) removeEventListener(n, f);
    cancelAnimationFrame(raf);
    raf = 0;
    last = 0;
    now = { x: 0, y: 0 };
    target = { x: 0, y: 0 };
    planes.forEach((p) => clear(p.el));
    planes = [];
    const art = document.querySelector<HTMLElement>('.art-tilt');
    if (art) art.style.transform = '';
  }
}
