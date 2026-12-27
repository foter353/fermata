import { lightFx } from './theme';
import { stillWanted } from '../effects/motion';
import { useSettings } from '../stores/settings';

let from: { box: DOMRect; at: number } | null = null;
// Запоминаем обложку, по которой нажали: на следующей странице она прилетит на своё новое место.
addEventListener('click', (e) => {
  const art = (e.target as Element).closest?.('.page a')?.querySelector('.cover, .strip-art');
  from = art ? { box: art.getBoundingClientRect(), at: performance.now() } : null;
}, true);

/** Крупная обложка вырастает из той, на которую нажали в списке. */
export function land(el: HTMLElement | null) {
  const start = from;
  from = null;
  if (!el || !start || performance.now() - start.at > 700 || stillWanted() || lightFx(useSettings.getState())) return;
  // Микрозадача: страница к этому моменту уже прокручена на своё место, но ещё не нарисована.
  queueMicrotask(() => {
    const to = el.getBoundingClientRect();
    if (!to.width) return;
    el.animate([
      { transformOrigin: '0 0', transform: `translate(${start.box.left - to.left}px, ${start.box.top - to.top}px) scale(${start.box.width / to.width})` },
      { transformOrigin: '0 0', transform: 'none' },
    ], { duration: 520, easing: 'cubic-bezier(.2, .75, .2, 1)' });
  });
}
