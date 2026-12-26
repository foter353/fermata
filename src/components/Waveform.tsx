import { useEffect, useRef } from 'react';
import type { Wave } from '../lib/wave';
import { audioTime } from '../stores/player';

interface Props { wave: Wave | null; position: number; duration: number; playing: boolean; /** Сила удара 0…1 на каждом кадре. */ onBeat: (v: number) => void }

/** Полоса воспроизведения как рисунок самого звука. Столбики у «иглы» подпрыгивают вместе с басом. */
export function Waveform({ wave, position, duration, playing, onBeat }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef({ position, onBeat });
  live.current = { position, onBeat };
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    const canvas = ref.current!;
    const g = canvas.getContext('2d')!;
    let raf = 0;
    let level = 0;
    let shown = 0; // столбики вырастают, когда рисунок готов
    const draw = () => {
      const dpr = Math.min(devicePixelRatio || 1, 3);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      const now = playing && !still ? audioTime() : live.current.position;
      const target = wave && playing ? wave.beat[Math.floor(now * 30)] ?? 0 : 0;
      level += (target - level) * (target > level ? 0.45 : 0.12);
      shown += ((wave ? 1 : 0) - shown) * 0.09;
      live.current.onBeat(level);
      const step = 5.5;
      const n = Math.floor(w / step);
      const head = duration ? (now / duration) * n : 0;
      for (let i = 0; i < n; i++) {
        const peak = wave ? wave.peaks[Math.floor((i / n) * wave.peaks.length)] : 0;
        const near = Math.max(0, 1 - Math.abs(i - head) / 7);
        const idle = playing && !still ? 3 * (0.5 + 0.5 * Math.sin(performance.now() / 420 + i * 0.5)) : 0;
        const size = Math.min(h, 3 + idle * (1 - shown) + shown * peak * (h - 12) * (0.86 + near * level * 0.5) + shown * near * level * 7);
        g.globalAlpha = i + 1 <= head ? 1 : i <= head ? 0.28 + 0.72 * (head - i) : 0.28;
        g.fillStyle = '#fff';
        g.beginPath();
        g.roundRect(i * step + 1, (h - size) / 2, 2.8, size, 1.4);
        g.fill();
      }
      if ((playing && !still) || (wave && shown < 0.98)) raf = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [wave, playing, duration, still || !playing ? position : 0]);

  return <canvas ref={ref} aria-hidden="true" />;
}
