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

/** Обложка набора: своя, коллаж из четырёх или первая попавшаяся. */
export function Mosaic({ coverId, tracks, seed, size }: { coverId?: string; tracks: Track[]; seed: string; size?: CoverSize }) {
  const albums = useLibrary((s) => s.albums);
  if (coverId) return <Cover coverId={coverId} seed={seed} size={size} />;
  const seen = new Set<string>();
  const list = tracks.filter((t) => {
    const key = t.coverId ?? (t.albumId ? albums[t.albumId]?.coverId ?? t.albumId : undefined);
    return key && !seen.has(key) && seen.add(key);
  });
  if (list.length >= 4) return <span className="cover mosaic">{list.slice(0, 4).map((t) => <TrackCover key={t.id} track={t} size={size} />)}</span>;
  return list[0] ? <TrackCover track={list[0]} size={size} /> : <Cover seed={seed} />;
}
