import { useEffect, useState } from 'react';
import { db } from '../db';
import { useLibrary } from '../stores/library';
import type { Track, Wave } from '../types';

const RATE = 8000;
/** Разбор звука требует распаковать его целиком, поэтому длинные записи и слабые устройства пропускаем. */
const fits = (t: Track) => !t.unplayable && t.duration > 0 && t.duration < 720 && t.file.size < 60e6 && ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) > 2;

async function analyse(file: Blob): Promise<Wave> {
  const audio = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await file.arrayBuffer());
  const x = audio.getChannelData(0);
  const pack = (a: Float32Array, power: number) => {
    let max = 1e-6;
    for (const v of a) if (v > max) max = v;
    return Uint8Array.from(a, (v) => Math.round((v / max) ** power * 255));
  };
  const peaks = new Float32Array(200);
  const step = Math.max(1, Math.floor(x.length / peaks.length));
  for (let i = 0; i < peaks.length; i++) {
    let sum = 0;
    for (let j = i * step; j < (i + 1) * step; j += 2) sum += (x[j] ?? 0) ** 2;
    peaks[i] = Math.sqrt(sum / (step / 2));
  }
  const beat = new Float32Array(Math.ceil((x.length / RATE) * 30));
  const hop = RATE / 30;
  let low = 0;
  for (let i = 0; i < beat.length; i++) {
    let sum = 0;
    const from = Math.floor(i * hop);
    for (let j = from; j < from + hop && j < x.length; j++) {
      low += (x[j] - low) * 0.1; // простой фильтр, пропускает примерно до 130 Гц
      sum += low * low;
    }
    beat[i] = Math.sqrt(sum / hop);
  }
  return { peaks: pack(peaks, 1.1), beat: pack(beat, 1.6) };
}

/** Рисунок звука. Считается один раз и сохраняется: при следующем открытии он готов сразу. */
export function useWave(track: Track | undefined, enabled: boolean): Wave | null {
  const [state, set] = useState<{ key: string; wave: Wave | null }>({ key: '', wave: null });
  const key = track ? `${track.id}|${track.file.savedAt}` : '';
  useEffect(() => {
    if (!enabled || !track || state.key === key) return;
    let live = true;
    void (async () => {
      const d = await db;
      let wave = (await d.get('waves', track.id)) ?? null;
      if (!wave && fits(track)) {
        await new Promise((ok) => setTimeout(ok, 500)); // сначала плавно открываем плеер
        const file = live ? await d.get('files', track.id) : undefined;
        if (!file || !live) return;
        wave = await analyse(file).catch(() => null);
        const same = useLibrary.getState().tracks[track.id]?.file.savedAt === track.file.savedAt; // файл могли заменить, пока мы считали
        if (wave && same) await d.put('waves', wave, track.id).catch(() => {});
      }
      if (live) set({ key, wave });
    })();
    return () => { live = false; };
  }, [enabled, key, state.key, track]);
  return state.key === key ? state.wave : null;
}
