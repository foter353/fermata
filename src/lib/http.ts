import { db } from '../db';

export class SourceError extends Error {}

const TIMEOUT = 15_000;

export async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const timeout = AbortSignal.timeout(TIMEOUT);
  let res: Response;
  try {
    res = await fetch(url, { signal: signal && AbortSignal.any ? AbortSignal.any([signal, timeout]) : (signal ?? timeout) });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new SourceError(navigator.onLine ? 'Источник не отвечает' : 'Нет подключения к интернету');
  }
  if (!res.ok) throw new SourceError(res.status === 429 ? 'Слишком много запросов, попробуйте чуть позже' : `Источник ответил ошибкой ${res.status}`);
  return res.json() as Promise<T>;
}

/** JSONP — запасной путь к Deezer, когда рядом с приложением нет сервера (его API не отдаёт CORS-заголовки). */
export function getJsonp<T>(url: URL, signal?: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const name = `__jsonp_${Math.random().toString(36).slice(2)}`;
    const script = document.createElement('script');
    const scope = window as unknown as Record<string, unknown>;
    const finish = (run: () => void) => {
      clearTimeout(timer);
      script.remove();
      scope[name] = () => delete scope[name];
      run();
    };
    const timer = setTimeout(() => finish(() => reject(new SourceError('Источник не отвечает'))), TIMEOUT);
    scope[name] = (data: T) => finish(() => { delete scope[name]; resolve(data); });
    signal?.addEventListener('abort', () => finish(() => reject(signal.reason)), { once: true });
    script.onerror = () => finish(() => reject(new SourceError(navigator.onLine ? 'Источник не отвечает' : 'Нет подключения к интернету')));
    url.searchParams.set('output', 'jsonp');
    url.searchParams.set('callback', name);
    script.src = url.href;
    document.head.append(script);
  });
}

/** Кэш в IndexedDB: свежий ответ отдаётся сразу, устаревший — только если сеть не ответила. */
export async function cached<T>(key: string, ttl: number, load: () => Promise<T>): Promise<T> {
  const d = await db;
  const hit = await d.get('cache', key);
  if (hit && Date.now() - hit.at < ttl) return hit.data as T;
  try {
    const data = await load();
    d.put('cache', { at: Date.now(), data }, key).catch(() => {});
    return data;
  } catch (e) {
    if (hit) return hit.data as T;
    throw e;
  }
}
