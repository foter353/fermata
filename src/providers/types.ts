import type { AlbumPage, ArtistPage, Quality, SearchResult, SourceId, Track } from '../types';

export interface AudioRef {
  url: string;
  ext: string;
}

/**
 * Контракт источника музыки. Чтобы добавить новый каталог, достаточно реализовать этот
 * интерфейс и включить объект в список в providers/index.ts — интерфейс приложения менять не нужно.
 */
export interface Provider {
  id: SourceId;
  label: string;
  search(query: string, page: number, signal?: AbortSignal): Promise<SearchResult>;
  album(id: string): Promise<AlbumPage>;
  artist(id: string): Promise<ArtistPage>;
  /** Ссылка для воспроизведения. Вызывается непосредственно перед запуском: ссылки могут устаревать. */
  stream(track: Track, quality: Quality): Promise<AudioRef>;
  /** Ссылка на файл. Есть только у источников, которые разрешают загрузку. */
  download?(track: Track, quality: Quality): Promise<AudioRef>;
}

export const EMPTY: SearchResult = { tracks: [], albums: [], artists: [] };
/** Id без префикса источника. */
export const rawId = (id: string) => id.slice(id.indexOf(':') + 1);
