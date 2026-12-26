import { openDB, type DBSchema } from 'idb';
import type { Playlist, Track } from './types';

interface Schema extends DBSchema {
  tracks: { key: string; value: Track };
  playlists: { key: string; value: Playlist };
  /** Аудиофайлы: ключ — id трека. */
  files: { key: string; value: Blob };
  /** Обложки и аватар. */
  covers: { key: string; value: Blob };
  /** Ответы API, которые можно показать без сети. */
  cache: { key: string; value: { at: number; data: unknown } };
  /** Очередь, история, подписки и прочие одиночные значения. */
  kv: { key: string; value: unknown };
}

export const db = openDB<Schema>('fermata', 1, {
  upgrade(d) {
    for (const name of ['tracks', 'playlists'] as const) d.createObjectStore(name, { keyPath: 'id' });
    for (const name of ['files', 'covers', 'cache', 'kv'] as const) d.createObjectStore(name);
  },
});

export const kvGet = async <T>(key: string, fallback: T): Promise<T> =>
  ((await (await db).get('kv', key)) as T | undefined) ?? fallback;

export const kvSet = async (key: string, value: unknown) => {
  await (await db).put('kv', value, key);
};

export const isQuotaError = (e: unknown) => e instanceof DOMException && e.name === 'QuotaExceededError';
