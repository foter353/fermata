import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/**
 * Правила безопасности для готовой сборки. Звук разрешён только с этого устройства (blob:), внешние адреса — только картинки Wikimedia Commons.
 * Поэтому приложение не может загрузить музыку из интернета, даже если бы кто-то попытался это добавить.
 */
const WIKI = 'https://upload.wikimedia.org https://thumb.wikimedia.org';
const CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", `img-src 'self' blob: data: ${WIKI}`, 'media-src blob: data:',
  `connect-src 'self' blob: https://commons.wikimedia.org ${WIKI}`, "worker-src 'self' blob:", "font-src 'self' data:", "object-src 'none'", "base-uri 'none'", "form-action 'self'",
].join('; ');
const csp: Plugin = {
  name: 'csp',
  apply: 'build',
  transformIndexHtml: (html) => html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
};

/** Вписывает список файлов сборки в service worker, чтобы приложение целиком открывалось без сети. */
const precache: Plugin = {
  name: 'precache',
  apply: 'build',
  writeBundle(options, bundle) {
    // Шрифты других письменностей браузер попросит сам, если они понадобятся.
    const files = Object.keys(bundle).filter((f) => !f.endsWith('.map') && f !== 'index.html' && !/-(greek|vietnamese|latin-ext|cyrillic-ext|greek-ext)-|(playfair|commissioner|inter).*italic/.test(f));
    const main = files.find((f) => /^assets\/index-.*\.js$/.test(f));
    const sw = `${options.dir}/sw.js`;
    // Значки и миниатюры коллекции (около 0,6 МБ) нужны, чтобы оформление и обложки выбирались и без сети.
    const icons = readdirSync('public/icons').filter((f) => f.endsWith('.svg')).map((f) => `./icons/${f}`);
    const thumbs = readdirSync('public/covers/t').map((f) => `./covers/t/${f}`);
    const list = ['./', './boot.js', './covers/desert-night.webp', ...icons, ...thumbs, ...files.map((f) => `./${f}`)];
    writeFileSync(sw, readFileSync(sw, 'utf8').replace('/*PRECACHE*/[]', JSON.stringify(list)).replace('__MAIN__', main ?? '').replace('__VERSION__', Date.now().toString(36)));
  },
};

/** px → rem для всего, что крупнее волосяных линий. Так весь интерфейс масштабируется размером шрифта на <html>. PX заглавными не трогаем. */
const rem = {
  postcssPlugin: 'px-to-rem',
  Declaration(d: { value: string }) {
    if (/\dpx/.test(d.value) && !d.value.includes('url(')) d.value = d.value.replace(/(\d*\.?\d+)px/g, (all, n: string) => (Number(n) < 3 ? all : `${+(Number(n) / 16).toFixed(4)}rem`));
  },
};

export default defineConfig({
  base: './',
  plugins: [react(), csp, precache],
  css: { postcss: { plugins: [rem as never] } },
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
});
