import { create } from 'zustand';
import type { DepthLevel } from '../effects/depth';
import type { ArtId, FxId, ShapeId, SizeId, StyleId } from '../lib/theme';

export interface Settings {
  /** Номер визуального языка. Меньше двух — оформление выбрано до «Переплёта». */
  look: number;
  name: string;
  style: StyleId;
  /** Основной цвет поверхностей. Пусто — как задумано в стиле. */
  base: string;
  /** Цвет акцентов: пусто — по стилю, cover — из текущей обложки, иначе #rrggbb. */
  accent: string;
  shape: ShapeId;
  art: ArtId;
  size: SizeId;
  background: 'style' | 'cover' | 'own';
  effects: FxId;
  icon: string;
  /** После конца очереди продолжать случайными нашидами из библиотеки. */
  autoplay: boolean;
  rate: number;
  volume: number;
  // Визуальные эффекты: переключатели независимы, значения ползунков от 0 до 1.
  snow: boolean; snowAmount: number; snowSpeed: number; snowSize: number; snowDensity: number;
  fog: boolean; fogAmount: number; fogSpeed: number; fogDensity: number; fogBlur: number;
  depth: boolean; depthLevel: DepthLevel;
  /** На iPhone разрешили следить за наклоном. */
  tilt: boolean;
}

const KEY = 'fermata.settings';
export const defaults: Settings = {
  name: '', look: 2, style: 'cloth', base: '', accent: '', shape: 'auto', art: 'plain', size: 'normal', background: 'style', effects: 'auto', icon: 'gold',
  autoplay: true, rate: 1, volume: 1,
  snow: false, snowAmount: 0.6, snowSpeed: 0.4, snowSize: 0.4, snowDensity: 0.5,
  fog: false, fogAmount: 0.5, fogSpeed: 0.4, fogDensity: 0.5, fogBlur: 0.6,
  depth: true, depthLevel: 'mid', tilt: false,
};

const LEVELS = /^(snow|fog)(Amount|Speed|Size|Density|Blur)$/;
/** Берёт из сохранённого или из копии только то, что похоже на настройки: испорченное значение заменяет обычным. */
export const sane = (raw: Record<string, unknown>): Settings =>
  Object.fromEntries(Object.entries(defaults).map(([k, v]) => {
    let x = typeof raw[k] === typeof v ? raw[k] : v;
    if (LEVELS.test(k) || k === 'volume') x = Number.isFinite(x) ? Math.max(0, Math.min(1, x as number)) : v;
    if (k === 'rate' && !((x as number) >= 0.25 && (x as number) <= 4)) x = v;
    if (k === 'depthLevel' && !['low', 'mid', 'high'].includes(x as string)) x = v;
    return [k, x];
  })) as unknown as Settings;

let before: Pick<Settings, 'style' | 'base' | 'accent' | 'shape'> | null = null;
/** Оформление, которое было до обновления. Отдаётся один раз. */
export const takeOldLook = () => { const b = before; before = null; return b; };

const read = (): Settings => {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>;
    // Настройки прежней версии: светлая тема стала отдельным стилем, «аллея» — фоном текущего.
    if (!raw.style && raw.theme) raw.style = raw.theme === 'light' ? 'light' : 'alley';
    if (raw.background === 'alley') raw.background = 'style';
    // Новый визуальный язык показываем один раз; прежний стиль остаётся в «Оформлении» и возвращается одной кнопкой.
    if (raw.style && raw.look !== 2) {
      before = { style: raw.style as StyleId, base: String(raw.base ?? ''), accent: String(raw.accent ?? ''), shape: (raw.shape ?? 'auto') as ShapeId };
      Object.assign(raw, { look: 2, style: 'cloth', base: '', accent: '', shape: 'auto' });
    }
    return sane(raw);
  } catch {
    return defaults;
  }
};

export const useSettings = create<Settings & { set: (patch: Partial<Settings>) => void }>((set) => ({ ...read(), set }));

useSettings.subscribe(({ set: _, ...data }) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch { /* хранилище недоступно — настройки действуют до закрытия */ }
});
