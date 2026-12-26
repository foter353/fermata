import '@fontsource-variable/inter';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';
import { useDownloads } from './stores/downloads';
import { useLibrary } from './stores/library';
import { usePlayer } from './stores/player';
import { useSearch } from './stores/search';

const root = createRoot(document.getElementById('root')!);

useLibrary.getState().boot().then(
  async () => {
    await Promise.all([usePlayer.getState().boot(), useSearch.getState().boot(), useDownloads.getState().boot()]);
    root.render(<App />);
  },
  () => root.render(<div className="fatal"><h1>Хранилище недоступно</h1><p>Браузер запретил сохранять данные. Обычно так бывает в приватном режиме. Откройте приложение в обычном окне.</p></div>),
);

if (!__SINGLE__ && import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
