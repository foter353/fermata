import { useState, type CSSProperties } from 'react';
import { useCover } from '../lib/covers';
import { hash } from '../lib/text';

const TONES = [['#7d2030', '#f0a08c'], ['#24406e', '#9db8e8'], ['#2d5a4b', '#a4d4b8'], ['#5b3a72', '#d0ade6'], ['#7a5222', '#f0cf94'], ['#3b3f4a', '#b9c0cf'], ['#7a2f56', '#f0a6c8'], ['#1f5566', '#97d3df']];

/** Обложка для треков без картинки: дуги и точка, как в знаке ферматы. Рисунок зависит от названия. */
function Generated({ seed, late }: { seed: string; late?: boolean }) {
  const h = hash(seed);
  const [bg, fg] = TONES[h % TONES.length];
  const turn = ((h >> 4) % 8) * 45;
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" className={late ? 'late' : undefined}>
      <rect width="100" height="100" fill={bg} />
      <g transform={`rotate(${turn} 50 50)`} fill="none" stroke={fg} strokeWidth="5">
        {[14, 26, 38, 50].slice(0, 2 + ((h >> 8) % 3)).map((r) => <path key={r} d={`M${50 - r} 58a${r} ${r} 0 0 1 ${2 * r} 0`} />)}
        <circle cx="50" cy="57" r="5" fill={fg} stroke="none" />
      </g>
    </svg>
  );
}

interface Props { src?: string; coverId?: string; seed: string; round?: boolean; className?: string; style?: CSSProperties; eager?: boolean }

export function Cover({ src, coverId, seed, round, className = '', style, eager }: Props) {
  const stored = useCover(coverId);
  const url = stored ?? src;
  // Помним адрес, а не просто «загружено»: картинка из кэша успевает загрузиться раньше любых эффектов.
  const [loaded, setLoaded] = useState('');
  const [failed, setFailed] = useState('');
  return (
    <span className={`cover ${round ? 'round' : ''} ${className}`} style={style}>
      {(!url || failed === url) && <Generated seed={seed} />}
      {url && failed !== url && loaded !== url && <Generated seed={seed} late />}
      {url && failed !== url && <img key={url} src={url} alt="" loading={eager ? 'eager' : 'lazy'} decoding="async" draggable={false} data-on={loaded === url} ref={(el) => { if (el?.complete && el.naturalWidth && loaded !== url) setLoaded(url); }} onLoad={() => setLoaded(url)} onError={() => setFailed(url)} />}
    </span>
  );
}
