export interface StoredFile {
  name: string;
  mime: string;
  size: number;
  savedAt: number;
}

/** Нашид. Звук лежит отдельно, в хранилище `files` под тем же id. */
export interface Track {
  id: string;
  title: string;
  artist: string;
  albumId?: string;
  trackNo?: number;
  genre?: string;
  /** Обложка, выбранная сейчас. Нет — берётся обложка альбома, а затем узор по названию. */
  coverId?: string;
  /** Обложка из тегов файла: к ней возвращает «Стандартная обложка». */
  ownCoverId?: string;
  duration: number;
  addedAt: number;
  file: StoredFile;
  /** Имя и размер исходного файла — чтобы не добавить один и тот же дважды. */
  print: string;
  /** Браузер не смог открыть файл при импорте. */
  unplayable?: boolean;
  /** Скачан из интернет-каталога старой версией приложения. */
  web?: boolean;
}

export interface Album {
  id: string;
  title: string;
  artist: string;
  coverId?: string;
  createdAt: number;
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

/** Автор и лицензия картинки, если обложка взята из интернета. */
export interface Credit {
  title: string;
  author?: string;
  license?: string;
  licenseUrl?: string;
  source?: string;
  page?: string;
}

/** Рисунок звука: громкость по длине и сила баса 30 раз в секунду, по байту на значение. */
export interface Wave {
  peaks: Uint8Array;
  beat: Uint8Array;
}
