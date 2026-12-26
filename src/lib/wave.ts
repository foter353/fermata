import { useEffect, useState } from 'react';
import type { Track } from '../types';

export interface Wave {
  /** Громкость по всей длине трека, 0…1. */
  peaks: Float32Array;
  /** Сила баса, 30 значений в секунду. */
  beat: Float32Array;
}

const RATE = 16_000;
const cache = new Map<string, Promise<Wave | null>>();

async function analyse(src: string): Promise<Wave | null> {
  const res = await fetch(src);
  if (!res.ok) return null;
  const audio = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await res.arrayBuffer());
  const x = audio.getChannelData(0);
  const normal = (a: Float32Array, power: number) => {
    const max = a.reduce((m, v) => Math.max(m, v), 1e-6);
    return a.map((v) => (v / max) ** power);
  };

  const peaks = new Float32Array(200);
  const step = Math.max(1, Math.floor(x.length / peaks.length));
  for (let i = 0; i < peaks.length; i++) {
    let sum = 0;
    for (let j = i * step; j < (i + 1) * step; j += 4) sum += (x[j] ?? 0) ** 2;
    peaks[i] = Math.sqrt(sum / (step / 4));
  }

  const beat = new Float32Array(Math.ceil((x.length / RATE) * 30));
  const hop = RATE / 30;
  let low = 0;
  for (let i = 0; i < beat.length; i++) {
    let sum = 0;
    const from = Math.floor(i * hop);
    for (let j = from; j < from + hop && j < x.length; j++) {
      low += (x[j] - low) * 0.05; // простой фильтр, пропускает примерно до 130 Гц
      sum += low * low;
    }
    beat[i] = Math.sqrt(sum / hop);
  }
  return { peaks: normal(peaks, 1.1), beat: normal(beat, 1.6) };
}

/**
 * Рисунок звука строим для файлов на устройстве и коротких фрагментов.
 * Для потокового трека целиком пришлось бы скачать его второй раз, поэтому там его нет.
 */
export function useWave(track: Track | undefined, src: string, enabled: boolean): Wave | null {
  const [state, set] = useState<{ src: string; wave: Wave | null }>({ src: '', wave: null });
  const possible = Boolean(track && src && (track.file || track.playback === 'preview') && track.duration < 1200);
  useEffect(() => {
    if (!possible || !enabled || !track) return;
    let live = true;
    let job = cache.get(track.id);
    if (!job) {
      job = analyse(src).catch(() => null);
      cache.set(track.id, job);
      if (cache.size > 12) cache.delete(cache.keys().next().value!);
    }
    void job.then((wave) => live && set({ src, wave }));
    return () => { live = false; };
  }, [possible, enabled, src, track?.id]);
  return state.src === src ? state.wave : null;
}
