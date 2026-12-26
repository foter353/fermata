import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import alleyWide from '../assets/alley-wide.jpg';
import alley from '../assets/alley.jpg';
import { useCover } from '../lib/covers';
import { ornamentUrl } from '../lib/ornament';
import { patternOf } from '../lib/theme';
import { tintOf } from '../lib/tint';
import { useLibrary } from '../stores/library';
import { useCurrent } from '../stores/player';
import { useSettings } from '../stores/settings';

export const BACKDROP = 'backdrop';

/**
 * Размытая обложка во весь экран. Размываем картинку 120×120 и растягиваем её:
 * результат тот же, что у размытия на весь экран, а телефону почти ничего не стоит.
 */
export function BlurCover({ src }: { src?: string }) {
  const [layers, set] = useState<string[]>([]);
  const [size, setSize] = useState(() => Math.max(innerWidth, innerHeight));
  useEffect(() => {
    set((l) => (src ? [...l.filter((x) => x !== src), src].slice(-2) : []));
    const id = setTimeout(() => set((l) => l.slice(-1)), 1300); // старый слой нужен только на время перехода
    return () => clearTimeout(id);
  }, [src]);
  useEffect(() => {
    const f = () => setSize(Math.max(innerWidth, innerHeight));
    addEventListener('resize', f);
    return () => removeEventListener('resize', f);
  }, []);
  return <>{layers.map((s) => <div className="blur-cover" key={s}><img src={s} alt="" style={{ transform: `translate(-50%, -50%) scale(${size / 84})` }} /></div>)}</>;
}

/** Картинка текущего нашида: для размытого фона хватает миниатюры. */
export function useArt(size: 'thumb' | 'full' = 'thumb'): string | undefined {
  const track = useCurrent();
  const album = useLibrary((s) => (track?.albumId ? s.albums[track.albumId] : undefined));
  const id = track?.coverId ?? album?.coverId;
  const url = useCover(id, size);
  if (!track) return undefined;
  return id && url !== null ? url : ornamentUrl(album?.title ?? track.title);
}

/** Фон всего приложения: сцена стиля, поверх неё цвет текущей обложки, затемнение и зерно. */
export function Ambience() {
  const kind = useSettings((s) => s.background);
  const style = useSettings((s) => s.style);
  const own = useCover(kind === 'own' ? BACKDROP : undefined);
  const art = useArt();
  useEffect(() => {
    let live = true;
    const root = document.documentElement.style;
    if (!art) root.removeProperty('--tone');
    else void tintOf(art).then((c) => { if (live) c ? root.setProperty('--tone', c) : root.removeProperty('--tone'); });
    return () => { live = false; };
  }, [art]);
  const wide = useMemo(() => matchMedia('(min-aspect-ratio: 1/1)'), []);
  const landscape = useSyncExternalStore((f) => (wide.addEventListener('change', f), () => wide.removeEventListener('change', f)), () => wide.matches);
  const pattern = kind === 'style' ? patternOf(style) : undefined;
  const scene = kind === 'own' && own ? own : kind === 'style' && style === 'alley' ? (landscape ? alleyWide : alley) : undefined;
  return (
    <div className={`amb bg-${kind}`} aria-hidden="true">
      {scene && <div className="amb-scene" style={{ backgroundImage: `url("${scene}")` }} />}
      <BlurCover src={art} />
      {pattern && <div className="amb-pattern" style={{ backgroundImage: pattern }} />}
      <div className="amb-veil" />
      <div className="noise" />
    </div>
  );
}
