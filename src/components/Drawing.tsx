import words from '../data/calligraphy.json';
import { arch, crescent, lattice, mosque, rosette, star } from '../lib/ornament';
import type { IconName } from './Icon';

/** Арабское слово как рисунок: каллиграфия в контурах, шрифт загружать не нужно. */
export function Word({ name, className = '' }: { name: keyof typeof words; className?: string }) {
  const [box, d] = words[name];
  return <svg className={`word-art ${className}`} viewBox={box} aria-hidden="true"><path d={d} /></svg>;
}

const window3 = [0, 1, 2].map((i) => arch(12 + i * 62, 18, 52, 142) + arch(18 + i * 62, 29, 40, 142)).join('');
/** Рисунки пустых разделов: тонкая линия, построение циркулем и линейкой. */
const SCENES: Partial<Record<IconName, string>> = {
  music: `${arch(52, 6, 96, 142)}${arch(60, 20, 80, 142)}${crescent(100, 78, 17)}${star(122, 66, 3.6, 8, 3)}M66 124Q88 108 108 120T134 118`,
  playlist: `${rosette(100, 76, 60, 12)}${star(100, 76, 66, 12, 4)}`,
  album: `${star(100, 76, 66, 8, 2, 0)}${star(100, 76, 58, 8, 2, 0)}${rosette(100, 76, 42, 8)}`,
  profile: window3,
  heart: `${star(100, 76, 66, 8, 3)}${rosette(100, 76, 46, 8)}`,
  clock: `${crescent(104, 58, 30)}${star(136, 34, 4, 8, 3)}${star(62, 40, 2.6, 8, 3)}M10 128Q56 98 104 118T190 112M10 142Q70 122 120 134T190 130`,
  search: `${mosque(100, 132, 150)}M4 132H196`,
};
export function Drawing({ icon }: { icon: IconName }) {
  return <svg className="drawing" viewBox="0 0 200 150" aria-hidden="true"><path pathLength={1} d={SCENES[icon] ?? SCENES.music} /></svg>;
}

/** Полоса решётки: тонкий орнамент между частями страницы. */
const TILE = lattice(48, 2);
export const Band = () => <svg className="band" aria-hidden="true"><defs><pattern id="band" width="48" height="24" patternUnits="userSpaceOnUse"><path d={TILE} /></pattern></defs><rect width="100%" height="24" fill="url(#band)" /></svg>;

/** Город на горизонте — им заканчивается главная, как книга выходными данными. */
const SKYLINE = `M0 100H400${mosque(118, 100, 108)}${mosque(262, 100, 66)}M322 100V74Q330 62 338 74V100M344 100V82H372V100M20 100V84H48V100M176 100V78Q190 60 204 78V100`;
export const Skyline = () => <svg className="skyline" viewBox="0 0 400 104" aria-hidden="true"><path d={SKYLINE} /></svg>;
