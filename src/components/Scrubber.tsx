import { useEffect, useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { time } from '../lib/text';
import { usePlayer, useProgress, useScrub } from '../stores/player';

let held: HTMLElement | null = null;
const release = () => { held = null; useScrub.setState({ at: null }); };

/**
 * Перемотка пальцем или мышью. Палец захватывается (pointer capture), поэтому полоса следует за ним, даже если он ушёл выше или ниже;
 * страница при этом не прокручивается. Пока палец на полосе, музыка играет дальше, а время показывает место под пальцем.
 * Отпустили — воспроизведение продолжается оттуда.
 */
export function Scrubber({ className = '', children }: { className?: string; children?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const { position, duration } = useProgress();
  const at = useScrub((s) => s.at);
  const now = at ?? position;
  const part = duration ? Math.min(1, now / duration) : 0;

  useEffect(() => {
    // Старые версии iOS не всегда учитывают touch-action, поэтому дополнительно запрещаем прокрутку сами.
    const el = ref.current!;
    const stop = (e: TouchEvent) => e.preventDefault();
    el.addEventListener('touchstart', stop, { passive: false });
    el.addEventListener('touchmove', stop, { passive: false });
    return () => {
      el.removeEventListener('touchstart', stop);
      el.removeEventListener('touchmove', stop);
      if (el === held) release(); // плеер закрыли с пальцем на полосе
    };
  }, []);

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button || !duration) return;
    e.stopPropagation();
    e.preventDefault();
    const el = ref.current!;
    const line = el.querySelector('.scrub-line')!.getBoundingClientRect();
    const place = (x: number) => Math.max(0, Math.min(1, (x - line.left) / line.width)) * useProgress.getState().duration; // длина могла смениться вместе с нашидом
    let raf = 0;
    let x = e.clientX;
    const paint = () => { raf = 0; useScrub.setState({ at: place(x) }); };
    el.setPointerCapture(e.pointerId);
    held = el;
    el.focus({ preventScroll: true });
    paint();
    const move = (ev: globalThis.PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      x = ev.clientX;
      raf ||= requestAnimationFrame(paint);
    };
    const end = (ev: globalThis.PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      cancelAnimationFrame(raf);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', end);
      el.removeEventListener('pointercancel', end);
      el.removeEventListener('lostpointercapture', end);
      if (ev.type === 'pointerup') usePlayer.getState().seek(place(ev.clientX));
      release();
    };
    el.addEventListener('lostpointercapture', end);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  };
  const key = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5, PageDown: -30, PageUp: 30, Home: -1e9, End: 1e9 }[e.key];
    if (!step || !duration) return;
    e.preventDefault();
    e.stopPropagation();
    usePlayer.getState().seek(Math.max(0, Math.min(duration - 0.5, position + step)));
  };

  return (
    <div ref={ref} className={`scrub ${className} ${at !== null ? 'held' : ''}`} role="slider" tabIndex={0} aria-label="Перемотка" aria-valuemin={0} aria-valuemax={Math.round(duration)} aria-valuenow={Math.round(now)} aria-valuetext={`${time(now)} из ${time(duration)}`}
      onPointerDown={down} onKeyDown={key} onClick={(e) => e.stopPropagation()}>
      <div className="scrub-line">
        {children ?? <i style={{ transform: `scaleX(${part})` }} />}
        <b style={{ transform: `translateX(${part * 100}%)` }}><em>{time(now)}</em></b>
      </div>
    </div>
  );
}

/** Ползунок для громкости и редактора обложек. */
export function Slider({ value, min = 0, max = 1, step = 0.01, onChange, label, id }: { value: number; min?: number; max?: number; step?: number; onChange: (v: number) => void; label: string; id?: string }) {
  return <input id={id} type="range" className="slider" min={min} max={max} step={step} value={value} aria-label={label} style={{ '--p': `${((value - min) / (max - min)) * 100}%` } as React.CSSProperties} onChange={(e) => onChange(Number(e.target.value))} />;
}
