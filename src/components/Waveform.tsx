import { useEffect, useRef } from 'react';
import { audioTime, useScrub } from '../stores/player';
import type { Wave } from '../types';

interface Props { wave: Wave | null; position: number; duration: number; playing: boolean; /** Сила удара 0…1 на каждом кадре. */ onBeat: (v: number) => void }

/** Полоса воспроизведения как рисунок самого звука. Столбики у «иглы» подпрыгивают вместе с басом. */
export function Waveform({ wave, position, duration, playing, onBeat }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef({ position, onBeat });
  live.current = { position, onBeat };
  const scrub = useScrub((s) => s.at);
  const still = document.documentElement.dataset.fx === 'light' || matchMedia('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    const canvas = ref.current!;
    const g = canvas.getContext('2d')!;
    const css = getComputedStyle(canvas);
    const [done, rest] = [css.color, css.borderTopColor];
    let raf = 0;
    let level = 0;
    let shown = still ? (wave ? 1 : 0) : 0; // столбики вырастают, когда рисунок готов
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
      shown += ((wave ? 1 : 0) - shown) * 0.12;
      live.current.onBeat(level);
      const step = 5.5;
      const n = Math.floor(w / step);
      const head = duration ? (now / duration) * n : 0;
      for (let i = 0; i < n; i++) {
        const peak = wave ? wave.peaks[Math.floor((i / n) * wave.peaks.length)] / 255 : 0;
        const near = Math.max(0, 1 - Math.abs(i - head) / 7);
        const size = Math.min(h, 3 + shown * peak * (h - 12) * (0.86 + near * level * 0.5) + shown * near * level * 7 + (finger !== null ? near * 6 : 0));
        g.fillStyle = i <= head ? done : rest;
        g.beginPath();
        g.roundRect(i * step + 1, (h - size) / 2, 2.8, size, 1.4);
        g.fill();
      }
      if ((playing && !still) || (wave && shown < 0.98)) raf = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [wave, playing, duration, still || !playing ? position : 0, still || !playing ? scrub : 0]);

  return <canvas ref={ref} aria-hidden="true" />;
}
