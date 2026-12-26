export type SourceId = 'deezer' | 'itunes' | 'audius' | 'archive' | 'jamendo' | 'local';
export type Quality = 'low' | 'standard' | 'max';

/** Доступный файл трека, если источник отдаёт несколько вариантов. */
export interface Variant {
  quality: Quality;
  url: string;
  ext: string;
  size?: number;
}

export interface StoredFile {
  name: string;
  mime: string;
  size: number;
  savedAt: number;
}

export interface Track {
  /** `<источник>:<id в источнике>` — уникален во всём приложении. */
  id: string;
  source: SourceId;
  title: string;
  artist: string;
  artistId?: string;
  album?: string;
  albumId?: string;
  artwork?: string;
  /** Обложка, сохранённая в IndexedDB. Важнее, чем `artwork`. */
  coverId?: string;
  duration: number;
  /** full — трек целиком, preview — официальный фрагмент на 30 секунд. */
  playback: 'full' | 'preview';
  /** true, только если автор или лицензия прямо разрешают загрузку. */
  downloadable: boolean;
  license?: string;
  licenseUrl?: string;
  externalUrl?: string;
  genre?: string;
  variants?: Variant[];

  // Поля медиатеки
  inLibrary?: boolean;
  addedAt?: number;
  origin?: 'imported' | 'downloaded';
  file?: StoredFile;
  trackNo?: number;
  /** Браузер не смог открыть файл при импорте. */
  unplayable?: boolean;
}

export interface Album {
  id: string;
  source: SourceId;
  title: string;
  artist: string;
  artistId?: string;
  artwork?: string;
  year?: string;
  trackCount?: number;
  license?: string;
  externalUrl?: string;
  kind?: 'playlist';
}

export interface Artist {
  id: string;
  source: SourceId;
  name: string;
  artwork?: string;
  note?: string;
  externalUrl?: string;
}

export interface Playlist {
  id: string;
  name: string;
  trackIds: string[];
  coverId?: string;
  createdAt: number;
  updatedAt: number;
}

export interface HistoryEntry {
  trackId: string;
  at: number;
}

export interface SearchResult {
  tracks: Track[];
  albums: Album[];
  artists: Artist[];
}

export interface AlbumPage {
  album: Album;
  tracks: Track[];
}

export interface ArtistPage {
  artist: Artist;
  tracks: Track[];
  albums: Album[];
  related: Artist[];
}
