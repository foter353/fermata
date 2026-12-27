import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import alleyWide from '../assets/alley-wide.jpg';
import alley from '../assets/alley.jpg';
import { Weather } from '../effects/Effects';
import { useCover } from '../lib/covers';
import { ornamentUrl } from '../lib/ornament';
import { useSoft } from '../lib/soft';
import { patternOf, styleOf } from '../lib/theme';
import { tintOf } from '../lib/tint';
import { useLibrary } from '../stores/library';
import { useCurrent } from '../stores/player';
import { useSettings } from '../stores/settings';

export const BACKDROP = 'backdrop';

function Blur({ src }: { src: string }) {
  const light = useSettings((s) => styleOf(s.style).tone === 'light');
  const ref = useSoft(src, light ? { blur: 0.075, bright: 1.25, saturate: 0.8 } : { blur: 0.075, bright: 0.56, saturate: 1.05 });
  return <div className="blur-cover"><canvas ref={ref} /></div>;
}

/** Размытая обложка во весь экран. При смене нашида новая проявляется поверх старой. */
export function BlurCover({ src }: { src?: string }) {
  const [layers, set] = useState<string[]>([]);
  useEffect(() => {
    set((l) => (src ? [...l.filter((x) => x !== src), src].slice(-2) : []));
    const id = setTimeout(() => set((l) => l.slice(-1)), 1300); // старый слой нужен только на время перехода
    return () => clearTimeout(id);
  }, [src]);
  return <>{layers.map((s) => <Blur key={s} src={s} />)}</>;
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
  // Полоса состояния телефона — того же цвета, что ткань.
  useEffect(() => {
    if (style !== 'cloth') return;
    const id = setTimeout(() => document.querySelector('meta[name=theme-color]')?.setAttribute('content', getComputedStyle(document.documentElement).backgroundColor), 1800);
    return () => clearTimeout(id);
  }, [art, style]);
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
      <div className="amb-light" />
      <Weather place="page" />
      <div className="noise" />
    </div>
  );
}
