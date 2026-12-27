import '@fontsource-variable/alegreya';
import '@fontsource-variable/alegreya/wght-italic.css';
import '@fontsource-variable/commissioner';
import '@fontsource-variable/inter';
import '@fontsource-variable/playfair-display';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { Guard } from './components/Guard';
import { applyIcon } from './lib/icons';
import { applyTheme } from './lib/theme';
import { useLibrary } from './stores/library';
import { usePlayer } from './stores/player';
import { takeOldLook, useSettings } from './stores/settings';
import { toast } from './stores/ui';
import './styles.css';

const root = createRoot(document.getElementById('root')!);
const look = () => { applyTheme(useSettings.getState()); applyIcon(useSettings.getState().icon); };
look();
useSettings.subscribe((s, p) => { if (s.volume === p.volume && s.name === p.name) look(); }); // громкость меняется десятки раз в секунду

const note = (title: string, text: string) => root.render(<div className="fatal"><h1>{title}</h1><p>{text}</p></div>);
addEventListener('db-blocked', () => note('Закройте другие вкладки', 'Приложение обновилось, а его старая версия ещё открыта рядом. Закройте её, и всё продолжится само.'));

useLibrary.getState().boot().then(
  async () => {
    await usePlayer.getState().boot().catch(() => {}); // повреждённая очередь не повод не открыться
    root.render(<Guard><App /></Guard>);
    const old = takeOldLook();
    useSettings.getState().set({}); // запоминаем, что новое оформление уже показали
    if (old) toast('Новое оформление «Переплёт»', { action: { label: 'Вернуть прежнее', run: () => useSettings.getState().set(old) } });
  },
  () => note('Хранилище недоступно', 'Браузер запретил сохранять данные. Обычно так бывает в приватном режиме. Откройте приложение в обычном окне.'),
);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  /** Человек нажал «Обновить». Сами страницу не перезагружаем: это оборвало бы музыку. */
  let asked = false;
  void navigator.serviceWorker.register('./sw.js').then((reg) => {
    // Прежняя версия (1) не умела обновляться по кнопке: один раз переключаемся сами.
    const first = localStorage.getItem('fermata.version') !== '2';
    localStorage.setItem('fermata.version', '2');
    const offer = (sw: ServiceWorker | null) => {
      if (!sw) return;
      const ready = () => sw.state === 'installed' && navigator.serviceWorker.controller && (first ? sw.postMessage('skip') : toast('Доступна новая версия', { action: { label: 'Обновить', run: () => { asked = true; sw.postMessage('skip'); } } }));
      ready();
      sw.addEventListener('statechange', ready);
    };
    offer(reg.waiting);
    reg.addEventListener('updatefound', () => offer(reg.installing));
  }).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (asked) { asked = false; location.reload(); } });
}
// Часть кода осталась от прошлой версии и больше не существует — перезагружаемся один раз.
addEventListener('vite:preloadError', () => { if (!sessionStorage.getItem('reloaded')) { sessionStorage.setItem('reloaded', '1'); location.reload(); } });
