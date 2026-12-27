import { useState, type CSSProperties } from 'react';
import { useCover, type CoverSize } from '../lib/covers';
import { ornamentUrl } from '../lib/ornament';
import { useLibrary } from '../stores/library';
import type { Track } from '../types';

interface Props { coverId?: string; /** Название: по нему рисуется узор, если обложки нет. */ seed: string; size?: CoverSize; round?: boolean; className?: string; style?: CSSProperties }

export function Cover({ coverId, seed, size = 'thumb', round, className = '', style }: Props) {
  const own = useCover(coverId, size);
  const [broken, setBroken] = useState('');
  const url = coverId && own !== null && own !== broken ? own : ornamentUrl(seed);
  // Помним адрес, а не просто «загружено»: картинка из кэша успевает загрузиться раньше любых эффектов.
  const [loaded, setLoaded] = useState('');
  return (
    <span className={`cover ${round ? 'round' : ''} ${className}`} style={style}>
      {url && <img key={url} src={url} alt="" decoding="async" draggable={false} data-on={loaded === url} ref={(el) => { if (el?.complete && el.naturalWidth && loaded !== url) setLoaded(url); }} onLoad={() => setLoaded(url)} onError={() => setBroken(url)} />}
    </span>
  );
}

/** Обложка нашида: своя, иначе обложка альбома, иначе узор. */
export function TrackCover({ track, ...rest }: { track: Track } & Omit<Props, 'coverId' | 'seed'>) {
  const album = useLibrary((s) => (track.albumId ? s.albums[track.albumId] : undefined));
  return <Cover coverId={track.coverId ?? album?.coverId} seed={album?.title ?? track.title} {...rest} />;
}

/** Нашиды набора с разными обложками. */
function useDistinct(tracks: Track[], max: number): Track[] {
  const albums = useLibrary((s) => s.albums);
  const seen = new Set<string>();
  const out: Track[] = [];
  for (const t of tracks) {
    const key = t.coverId ?? (t.albumId ? albums[t.albumId]?.coverId ?? t.albumId : undefined);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    if (out.push(t) === max) break;
  }
  return out;
}

/** Обложка альбома: своя, коллаж из четырёх или первая попавшаяся. */
export function Mosaic({ coverId, tracks, seed, size }: { coverId?: string; tracks: Track[]; seed: string; size?: CoverSize }) {
  const list = useDistinct(tracks, 4);
  if (coverId) return <Cover coverId={coverId} seed={seed} size={size} />;
  if (list.length >= 4) return <span className="cover mosaic">{list.map((t) => <TrackCover key={t.id} track={t} size={size} />)}</span>;
  return list[0] ? <TrackCover track={list[0]} size={size} /> : <Cover seed={seed} />;
}

/** Обложка плейлиста: лента из обрезанных обложек разной ширины, как корешки на полке. */
export function Strip({ coverId, tracks, seed, size }: { coverId?: string; tracks: Track[]; seed: string; size?: CoverSize }) {
  const list = useDistinct(tracks, 5);
  const more = list.length < 3 ? tracks.filter((t) => !list.includes(t)).slice(0, 4 - list.length) : [];
  const show = [...list, ...more];
  return <span className="strip-art">{coverId ? <Cover coverId={coverId} seed={seed} size="full" /> : show.length ? show.map((t) => <TrackCover key={t.id} track={t} size={size ?? 'full'} />) : <Cover seed={seed} />}</span>;
}
