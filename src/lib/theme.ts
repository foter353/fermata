import type { Settings } from '../stores/settings';
import { lattice, rosette, star } from './ornament';

export type StyleId = 'cloth' | 'paper' | 'alley' | 'glass' | 'apple' | 'luxury' | 'black' | 'emerald' | 'light';
export type ShapeId = 'auto' | 'sharp' | 'soft' | 'round' | 'arch';
export type ArtId = 'plain' | 'shadow' | 'frame' | 'disc';
export type SizeId = 'small' | 'normal' | 'large';
export type FxId = 'auto' | 'full' | 'light';

export interface Style { id: StyleId; name: string; note: string; tone: 'dark' | 'light'; /** Для миниатюры в разделе «Оформление». */ bg: string; panel: string; ink: string; accent: string }

/** Сами цвета стилей описаны в styles.css, блоки [data-style]. Здесь — то, что нужно коду. */
export const STYLES: Style[] = [
  { id: 'cloth', name: 'Переплёт', note: 'Ткань в цвет обложки и книжный шрифт', tone: 'dark', bg: '#262c24', panel: '#3a4237', ink: '#f1ead9', accent: '#f1ead9' },
  { id: 'paper', name: 'Бумага', note: 'Светлая страница и чернила', tone: 'light', bg: '#ebe6da', panel: '#ddd6c6', ink: '#1d1b17', accent: '#1d1b17' },
  { id: 'alley', name: 'Зимняя аллея', note: 'Стекло над ночным парком', tone: 'dark', bg: '#1b1b1f', panel: '#3b3b41', ink: '#ffffff', accent: '#ffffff' },
  { id: 'glass', name: 'Dark Glass', note: 'Прозрачные панели и цвет обложки', tone: 'dark', bg: '#121626', panel: '#2d3350', ink: '#f3f5ff', accent: '#b9ccff' },
  { id: 'apple', name: 'Minimal Apple', note: 'Чистые плоскости, ничего лишнего', tone: 'dark', bg: '#000000', panel: '#1c1c1e', ink: '#ffffff', accent: '#ff375f' },
  { id: 'luxury', name: 'Islamic Luxury', note: 'Ночная синева и золото', tone: 'dark', bg: '#0a0e1c', panel: '#1a2138', ink: '#f8f0de', accent: '#dcb86e' },
  { id: 'black', name: 'Pure Black', note: 'Полностью чёрный', tone: 'dark', bg: '#000000', panel: '#111113', ink: '#ffffff', accent: '#ffffff' },
  { id: 'emerald', name: 'Emerald', note: 'Тёмно-зелёный с узором', tone: 'dark', bg: '#05251d', panel: '#0e3d31', ink: '#eef8f1', accent: '#66d6a5' },
  { id: 'light', name: 'Light Minimal', note: 'Светлый и спокойный', tone: 'light', bg: '#ffffff', panel: '#f1f1f3', ink: '#111113', accent: '#1d1d1f' },
];
export const styleOf = (id: StyleId) => STYLES.find((s) => s.id === id) ?? STYLES[0];

export const ACCENTS = ['#ffffff', '#dcb86e', '#66d6a5', '#3fb8af', '#6aa9ff', '#a78bfa', '#ff6f91', '#ff8a4c', '#c0392b', '#1f6f5c'];
export const BASES = ['#1d2b52', '#0c4a3a', '#4a1524', '#3b2a63', '#5a3d1c', '#17485c', '#3a3f49', '#6b1f4f'];

const uri = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
/** Плитка узора для фона. Рисуется один раз и повторяется, поэтому не нагружает устройство. */
const PATTERN: Partial<Record<StyleId, string>> = {
  luxury: uri(`<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240"><path d="${lattice(240, 2)}" fill="none" stroke="#dcb86e" stroke-width="1.1" stroke-linejoin="round"/></svg>`),
  emerald: uri(`<svg xmlns="http://www.w3.org/2000/svg" width="260" height="260"><path d="${rosette(130, 130, 92, 12) + star(130, 130, 128, 12, 4) + [[0, 0], [260, 0], [0, 260], [260, 260]].map(([x, y]) => rosette(x, y, 92, 12) + star(x, y, 128, 12, 4)).join('')}" fill="none" stroke="#7fe3b8" stroke-width="1.1" stroke-linejoin="round"/></svg>`),
};
export const patternOf = (id: StyleId) => PATTERN[id];

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.299 * r + 0.587 * g + 0.114 * b;
};
const SIZES: Record<SizeId, string> = { small: '93%', normal: '100%', large: '112.5%' };

/** Слабое устройство: мало памяти или ядер. Там отключаем размытие и длинные анимации. */
const weak = () => {
  const n = navigator as Navigator & { deviceMemory?: number };
  return (n.deviceMemory ?? 8) <= 2 || (n.hardwareConcurrency || 8) <= 2;
};
export const lightFx = (s: Pick<Settings, 'effects'>) => s.effects === 'light' || (s.effects === 'auto' && weak());

/** Переносит оформление на корень страницы. Всё остальное делает CSS, поэтому смена стиля мгновенна. */
export function applyTheme(s: Settings) {
  const root = document.documentElement;
  const style = styleOf(s.style);
  Object.assign(root.dataset, { style: style.id, tone: style.tone, shape: s.shape, art: s.art, fx: lightFx(s) ? 'light' : 'full', base: s.base ? 'on' : 'off', accent: s.accent === 'cover' ? 'cover' : 'fixed' });
  root.style.fontSize = SIZES[s.size];
  const put = (k: string, v: string) => (v ? root.style.setProperty(k, v) : root.style.removeProperty(k));
  put('--base', s.base);
  const own = s.accent && s.accent !== 'cover' ? s.accent : '';
  put('--accent', own);
  put('--on-accent', own ? (luminance(own) > 0.6 ? '#121214' : '#ffffff') : '');
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', style.bg);
}
