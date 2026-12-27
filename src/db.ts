import { openDB, type DBSchema, type IDBPDatabase, type IDBPTransaction, type StoreNames } from 'idb';
import type { Album, Playlist, StoredFile, Track, Wave } from './types';

interface Schema extends DBSchema {
  tracks: { key: string; value: Track };
  albums: { key: string; value: Album };
  playlists: { key: string; value: Playlist };
  /** Аудиофайлы: ключ — id трека. Браузер держит их на диске и читает по частям. */
  files: { key: string; value: Blob };
  /** Обложки 800px, аватар и свой фон. */
  covers: { key: string; value: Blob };
  /** Те же обложки 160px для списков. */
  thumbs: { key: string; value: Blob };
  waves: { key: string; value: Wave };
  /** Любимое, история, очередь и прочие одиночные значения. */
  kv: { key: string; value: unknown };
}
export type Db = IDBPDatabase<Schema>;

/** Запись трека в версии 1, когда часть музыки приходила из каталогов. */
interface OldTrack {
  id: string; source: string; title: string; artist: string; album?: string; coverId?: string; duration: number; genre?: string; trackNo?: number;
  addedAt?: number; file?: StoredFile; unplayable?: boolean; inLibrary?: boolean;
}

/** v1 → v2: остаётся только то, у чего есть собственный файл. Ссылки на треки в интернете звука не содержат. */
async function migrate(tx: IDBPTransaction<Schema, StoreNames<Schema>[], 'versionchange'>) {
  const albums = new Map<string, Album>();
  let cursor = await tx.objectStore('tracks').openCursor();
  while (cursor) {
    const old = cursor.value as unknown as OldTrack;
    if (!old.file) await cursor.delete();
    else {
      let album = old.album ? albums.get(old.album) : undefined;
      if (old.album && !album) {
        album = { id: `album:${old.album}`, title: old.album, artist: old.artist, createdAt: old.addedAt ?? Date.now() };
        albums.set(old.album, album);
        await tx.objectStore('albums').put(album);
      }
      const next: Track = {
        id: old.id, title: old.title, artist: old.artist, albumId: album?.id, trackNo: old.trackNo, genre: old.genre, coverId: old.coverId, ownCoverId: old.coverId,
        duration: old.duration, addedAt: old.addedAt ?? old.file.savedAt, file: old.file, print: `${old.file.name}|${old.file.size}`, unplayable: old.unplayable,
        web: old.source !== 'local' || undefined,
      };
      await cursor.update(next);
    }
    cursor = await cursor.continue();
  }
}

const connect = (): Promise<Db> => openDB<Schema>('fermata', 2, {
  async upgrade(d, from, _to, tx) {
    if (from < 1) {
      for (const name of ['tracks', 'playlists'] as const) d.createObjectStore(name, { keyPath: 'id' });
      for (const name of ['files', 'covers', 'kv'] as const) d.createObjectStore(name);
    }
    d.createObjectStore('albums', { keyPath: 'id' });
    d.createObjectStore('thumbs');
    d.createObjectStore('waves');
    if (from === 1) {
      (d as unknown as IDBDatabase).deleteObjectStore('cache');
      await migrate(tx as never);
    }
  },
  blocked: () => dispatchEvent(new Event('db-blocked')),
  // Другая вкладка открыла новую версию приложения: уступаем ей хранилище.
  blocking: (_c, _b, e) => {
    (e.target as IDBDatabase).close();
    location.reload();
  },
  // iPhone может закрыть базу, пока приложение в фоне. Следующее обращение откроет её заново.
  terminated: () => { current = undefined; },
});

let current: Promise<Db> | undefined;
/** Соединение с базой: `await db`. Открывается при первом обращении и само восстанавливается после обрыва. */
export const db: PromiseLike<Db> = {
  then: (ok, no) => (current ??= connect().catch((e) => { current = undefined; throw e; })).then(ok, no),
};

export const kvGet = async <T>(key: string, fallback: T): Promise<T> => ((await (await db).get('kv', key)) as T | undefined) ?? fallback;
export const kvSet = async (key: string, value: unknown) => {
  await (await db).put('kv', value, key);
};

export const isQuotaError = (e: unknown) => e instanceof DOMException && e.name === 'QuotaExceededError';

/** Просит браузер не удалять библиотеку при нехватке места. */
export const keepStorage = () => navigator.storage?.persist?.().catch(() => false) ?? Promise.resolve(false);
