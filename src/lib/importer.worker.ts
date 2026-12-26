/** Читает теги и готовит обложки в отдельном потоке, чтобы интерфейс не замирал даже на тысячах файлов. */
import { parseBlob, selectCover } from 'music-metadata';
import { digest, makeCover, type CoverBlobs } from './image';

export interface Parsed {
  title?: string; artist?: string; album?: string; albumArtist?: string; genre?: string; trackNo?: number; duration?: number;
  /** Удалось ли разобрать файл как звук. */
  audio: boolean;
  coverId?: string;
  /** Есть, только если такая обложка встретилась впервые. */
  cover?: CoverBlobs;
  /** Обложка как есть — если в worker нельзя рисовать. */
  rawCover?: Blob;
}

/**
 * Старые русские MP3 хранят теги в Windows-1251, но помечают их как Latin-1 — получается «Ãðóïïà».
 * Если строка почти целиком из таких символов, читаем её байты заново в правильной кодировке.
 */
function fixEncoding(s: string): string {
  const letters = [...s].filter((c) => /\p{L}/u.test(c));
  const odd = letters.filter((c) => c >= '\u00c0' && c <= '\u00ff').length;
  if (odd < 2 || odd / letters.length < 0.6 || [...s].some((c) => c.charCodeAt(0) > 255)) return s;
  return new TextDecoder('windows-1251').decode(Uint8Array.from(s, (c) => c.charCodeAt(0)));
}
const text = (s?: string) => (s ? fixEncoding(s).replace(/\0/g, '').trim() || undefined : undefined);

const seen = new Set<string>();

async function parse(file: Blob, image?: Blob): Promise<Parsed> {
  const meta = await parseBlob(file, { duration: false }).catch(() => null);
  const c = meta?.common;
  const out: Parsed = {
    title: text(c?.title), artist: text(c?.artist) ?? text(c?.albumArtist), album: text(c?.album), albumArtist: text(c?.albumArtist),
    genre: text(c?.genres?.[0]), trackNo: c?.trackNumber || undefined, duration: meta?.format.duration, audio: Boolean(meta?.format.hasAudio),
  };
  const picture = selectCover(c?.picture);
  const data = picture ? picture.data : image && new Uint8Array(await image.arrayBuffer());
  if (data) {
    const id = digest(data);
    const raw = picture ? new Blob([picture.data as BlobPart], { type: picture.format }) : image!;
    if (seen.has(id)) out.coverId = id;
    else if (typeof OffscreenCanvas === 'undefined') Object.assign(out, { coverId: id, rawCover: raw });
    else {
      const cover = await makeCover(raw).catch(() => undefined);
      if (cover) Object.assign(out, { coverId: id, cover });
    }
    if (out.coverId) seen.add(id);
  }
  return out;
}

self.onmessage = async (e: MessageEvent<{ n: number; file: Blob; image?: Blob }>) => {
  const { n, file, image } = e.data;
  try {
    self.postMessage({ n, ok: await parse(file, image) });
  } catch (err) {
    self.postMessage({ n, error: String(err) });
  }
};
