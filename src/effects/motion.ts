import { useSyncExternalStore } from 'react';

const query = matchMedia('(prefers-reduced-motion: reduce)');
/** В системе включено «Уменьшение движения»: снег и туман замирают, глубина выключается. */
export const stillWanted = () => query.matches;
export const onStillChange = (f: () => void) => {
  query.addEventListener('change', f);
  return () => query.removeEventListener('change', f);
};
export const useStill = () => useSyncExternalStore(onStillChange, stillWanted);

export const clamp = (v: number, min = 0, max = 1) => Math.max(min, Math.min(max, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
