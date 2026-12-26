import { create } from 'zustand';
import type { ArtId, FxId, ShapeId, SizeId, StyleId } from '../lib/theme';

export interface Settings {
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
}

const KEY = 'fermata.settings';
const defaults: Settings = {
  name: '', style: 'alley', base: '', accent: '', shape: 'auto', art: 'plain', size: 'normal', background: 'style', effects: 'auto', icon: 'gold',
  autoplay: true, rate: 1, volume: 1,
};

const read = (): Settings => {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>;
    // Настройки прежней версии: светлая тема стала отдельным стилем, «аллея» — фоном текущего.
    if (!raw.style && raw.theme) raw.style = raw.theme === 'light' ? 'light' : 'alley';
    if (raw.background === 'alley') raw.background = 'style';
    return Object.fromEntries(Object.entries(defaults).map(([k, v]) => [k, typeof raw[k] === typeof v ? raw[k] : v])) as unknown as Settings;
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
