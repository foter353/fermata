import { readFileSync, writeFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
// @ts-expect-error — серверный модуль без типов
import { handleApi } from './server/core.mjs';

/** Те же /api-маршруты, что и в продакшене, но внутри dev-сервера. */
const devApi: Plugin = {
  name: 'dev-api',
  configureServer(server) {
    server.middlewares.use(async (req, res, next) => {
      const out = await handleApi({ url: `http://local${req.url}`, method: req.method });
      if (!out) return next();
      res.writeHead(out.status, Object.fromEntries(out.headers));
      res.end(await out.text());
    });
  },
};

/** Вписывает список файлов сборки в service worker, чтобы приложение целиком открывалось без сети. */
const precache: Plugin = {
  name: 'precache',
  apply: 'build',
  writeBundle(options, bundle) {
    const files = Object.keys(bundle).filter((f) => !f.endsWith('.map') && f !== 'index.html');
    const sw = `${options.dir}/sw.js`;
    const list = ['./', './manifest.webmanifest', './icon.svg', './icon-192.png', ...files.map((f) => `./${f}`)];
    writeFileSync(
      sw,
      readFileSync(sw, 'utf8').replace('/*PRECACHE*/[]', JSON.stringify(list)).replace('__VERSION__', Date.now().toString(36)),
    );
  },
};

/** В однофайловой сборке нет иконок и манифеста рядом — убираем ссылки на них. */
const stripLinks: Plugin = {
  name: 'strip-links',
  transformIndexHtml: { order: 'pre', handler: (html) => html.replace(/<!--app-links-->[\s\S]*<!--\/app-links-->/, '') },
};

export default defineConfig(({ mode }) => {
  Object.assign(process.env, loadEnv(mode, process.cwd(), 'JAMENDO_'));
  const single = mode === 'single';
  return {
    base: './',
    plugins: [react(), devApi, ...(single ? [stripLinks, viteSingleFile()] : [precache])],
    define: { __SINGLE__: JSON.stringify(single) },
    publicDir: single ? false : 'public',
    build: { outDir: single ? 'dist-single' : 'dist', target: 'es2022', chunkSizeWarningLimit: 900 },
  };
});
