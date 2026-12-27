import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useStill } from '../effects/motion';
import { lightFx } from '../lib/theme';
import { useSettings } from '../stores/settings';
import { audioTime, useScrub } from '../stores/player';
import type { Wave } from '../types';

interface Props { /** Плеер открыт. В закрытом ничего не рисуем. */ open: boolean; wave: Wave | null; position: number; duration: number; playing: boolean; /** Сила удара 0…1 на каждом кадре. */ onBeat: (v: number) => void }

/** Полоса воспроизведения как рисунок самого звука. Столбики у «иглы» подпрыгивают вместе с басом. */
export function Waveform({ open, wave, position, duration, playing, onBeat }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef({ position, onBeat });
  useLayoutEffect(() => { live.current = { position, onBeat }; });
  const scrub = useScrub((s) => s.at);
  const reduced = useStill();
  const still = useSettings(lightFx) || reduced;
  // Цвета берутся из стиля, поэтому при его смене рисунок нужно обновить, даже если звук на паузе.
  const look = useSettings((s) => `${s.style}|${s.accent}|${s.base}|${s.size}`);
  /** Насколько выросли столбики. Живёт между обновлениями времени, иначе рисунок вырастал бы заново при каждой перемотке. */
  const grown = useRef<{ wave: Wave | null; size: number }>({ wave: null, size: 0 });
  const [width, setWidth] = useState(0);
  const quiet = still || !playing;
  const at = quiet && open ? position : 0;
  const finger = quiet ? scrub : 0;
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    watch.observe(ref.current!);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    if (!open) return;
    const canvas = ref.current!;
    const g = canvas.getContext('2d')!;
    const css = getComputedStyle(canvas);
    const [done, rest] = [css.color, css.borderTopColor];
    let raf = 0;
    let level = 0;
    if (grown.current.wave !== wave) grown.current = { wave, size: 0 }; // столбики вырастают, когда рисунок готов
    const bars = grown.current;
    if (still) bars.size = wave ? 1 : 0;
    const draw = () => {
      const dpr = Math.min(devicePixelRatio || 1, 3);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      const finger = useScrub.getState().at;
      const now = finger ?? (playing && !still ? audioTime() : live.current.position);
      const target = wave && playing ? (wave.beat[Math.floor(audioTime() * 30)] ?? 0) / 255 : 0;
      level += (target - level) * (target > level ? 0.45 : 0.12);
      bars.size += ((wave ? 1 : 0) - bars.size) * 0.12;
      live.current.onBeat(level);
      const step = 5.5;
      const n = Math.floor(w / step);
      const head = duration ? (now / duration) * n : 0;
      for (let i = 0; i < n; i++) {
        const peak = wave ? wave.peaks[Math.floor((i / n) * wave.peaks.length)] / 255 : 0;
        const near = Math.max(0, 1 - Math.abs(i - head) / 7);
        const size = Math.min(h, 3 + bars.size * peak * (h - 12) * (0.86 + near * level * 0.5) + bars.size * near * level * 7 + (finger !== null ? near * 6 : 0));
        g.fillStyle = i <= head ? done : rest;
        g.beginPath();
        g.roundRect(i * step + 1, (h - size) / 2, 2.8, size, 1.4);
        g.fill();
      }
      if ((playing && !still) || (wave && bars.size < 0.98)) raf = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [open, wave, playing, duration, still, at, finger, look, width]);

  return <canvas ref={ref} aria-hidden="true" />;
}
