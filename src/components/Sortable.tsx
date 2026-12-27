import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { Icon } from './Icon';

interface Props<T> { items: T[]; keyOf: (t: T) => string | number; nameOf: (t: T) => string; onMove: (from: number, to: number) => void; render: (t: T, i: number, handle: ReactNode) => ReactNode }

/** Список с перетаскиванием за ручку. Работает пальцем, мышью и стрелками клавиатуры. */
export function Sortable<T>({ items, keyOf, nameOf, onMove, render }: Props<T>) {
  const root = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ from: number; to: number; dy: number; h: number } | null>(null);
  const live = useRef(drag);
  useLayoutEffect(() => { live.current = drag; });

  const down = (e: PointerEvent<HTMLButtonElement>, from: number) => {
    if (e.button) return;
    e.preventDefault();
    const row = root.current!.children[from] as HTMLElement;
    const h = row.offsetHeight;
    let box: HTMLElement | null = root.current;
    while (box && !(box.scrollHeight > box.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
    const area = box ?? document.documentElement;
    const top0 = root.current!.getBoundingClientRect().top;
    const y0 = e.clientY;
    let y = y0;
    let raf = 0;
    const tick = () => {
      const edge = 90;
      const bounds = box ? box.getBoundingClientRect() : { top: 0, bottom: innerHeight };
      if (y < bounds.top + edge) area.scrollTop -= 8;
      else if (y > bounds.bottom - edge * 1.6) area.scrollTop += 8;
      const dy = y - y0 + (top0 - root.current!.getBoundingClientRect().top);
      const to = Math.max(0, Math.min(items.length - 1, from + Math.round(dy / h)));
      setDrag((d) => (d && d.dy === dy ? d : { from, to, dy, h }));
      raf = requestAnimationFrame(tick);
    };
    const move = (ev: globalThis.PointerEvent) => { y = ev.clientY; };
    const end = (ev: Event) => {
      cancelAnimationFrame(raf);
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', end);
      removeEventListener('pointercancel', end);
      const d = live.current;
      setDrag(null);
      if (ev.type === 'pointerup' && d && d.to !== d.from) onMove(d.from, d.to);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
    raf = requestAnimationFrame(tick);
  };
  const key = (e: KeyboardEvent, i: number) => {
    const to = e.key === 'ArrowUp' ? i - 1 : e.key === 'ArrowDown' ? i + 1 : -1;
    if (to < 0 || to >= items.length) return;
    e.preventDefault();
    onMove(i, to);
  };

  return (
    <div className={`rows ${drag ? 'sorting' : ''}`} ref={root}>
      {items.map((t, i) => {
        let shift = 0;
        if (drag) {
          if (i === drag.from) shift = drag.dy;
          else if (i > drag.from && i <= drag.to) shift = -drag.h;
          else if (i < drag.from && i >= drag.to) shift = drag.h;
        }
        const handle = <button className="icon-btn dim grip" aria-label={`Переместить «${nameOf(t)}»: стрелки вверх и вниз`} onPointerDown={(e) => down(e, i)} onKeyDown={(e) => key(e, i)} onClick={(e) => e.stopPropagation()}><Icon name="grip" size={20} /></button>;
        return <div key={keyOf(t)} className={`sort-item ${drag?.from === i ? 'held' : ''}`} style={shift ? { transform: `translateY(${shift}px)` } : undefined}>{render(t, i, handle)}</div>;
      })}
    </div>
  );
}
