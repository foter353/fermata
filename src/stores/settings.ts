import { create } from 'zustand';
import type { Quality } from '../types';

export interface Settings {
  name: string;
  theme: 'dark' | 'light' | 'system';
  /** Сцена за интерфейсом: зимняя аллея, только обложка трека или своя картинка. */
  background: 'alley' | 'cover' | 'own';
  quality: Quality;
  downloadQuality: Quality;
  /** Скачивать точное совпадение сразу после поиска. По умолчанию выключено. */
  autoDownload: boolean;
  /** Кроме офлайн-копии в приложении сохранять файл в «Загрузки» устройства. */
  saveToDevice: boolean;
  autoplay: boolean;
  skipPreviews: boolean;
  rate: number;
  volume: number;
}

const KEY = 'fermata.settings';
const defaults: Settings = {
  name: '', theme: 'dark', background: 'alley', quality: 'standard', downloadQuality: 'standard', autoDownload: false, saveToDevice: false,
  autoplay: true, skipPreviews: false, rate: 1, volume: 1,
};

const read = (): Settings => {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return defaults;
  }
};

export const useSettings = create<Settings & { set: (patch: Partial<Settings>) => void }>((set) => ({ ...read(), set }));

const media = matchMedia('(prefers-color-scheme: light)');
export function applyTheme() {
  const { theme } = useSettings.getState();
  const light = theme === 'light' || (theme === 'system' && media.matches);
  document.documentElement.dataset.theme = light ? 'light' : 'dark';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', light ? '#e9e9ec' : '#0a0a0c');
}
media.addEventListener('change', applyTheme);
useSettings.subscribe(({ set: _, ...data }) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch { /* хранилище недоступно — настройки действуют до закрытия */ }
  applyTheme();
});
applyTheme();
