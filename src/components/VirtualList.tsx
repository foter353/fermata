import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

interface Props<T> { items: T[]; /** Высота строки в rem. */ row: number; keyOf: (t: T) => string; render: (t: T, i: number) => ReactNode; /** Свой прокручиваемый блок: ближайший предок с классом scroll-y. */ inner?: boolean }

/** Рисует только видимые строки, поэтому список из тысяч нашидов открывается так же быстро, как из десяти. */
export function VirtualList<T>({ items, row, keyOf, render, inner }: Props<T>) {
  const root = useRef<HTMLDivElement>(null);
  const [range, setRange] = useState<[number, number]>([0, 16]);
  const count = items.length;

  useLayoutEffect(() => {
    const el = root.current!;
    const box = inner ? el.closest<HTMLElement>('.scroll-y') : null;
    let raf = 0;
    const measure = () => {
      raf = 0;
      const h = row * parseFloat(getComputedStyle(document.documentElement).fontSize);
      const top = el.getBoundingClientRect().top - (box ? box.getBoundingClientRect().top : 0);
      const view = box ? box.clientHeight : innerHeight;
      const from = Math.max(0, Math.floor(-top / h) - 6);
      const to = Math.min(count, Math.ceil((view - top) / h) + 6);
      setRange((r) => (r[0] === from && r[1] === to ? r : [from, Math.max(from, to)]));
    };
    const on = () => { raf ||= requestAnimationFrame(measure); };
    const target: HTMLElement | Window = box ?? window;
    measure();
    target.addEventListener('scroll', on, { passive: true });
    addEventListener('resize', on);
    return () => { cancelAnimationFrame(raf); target.removeEventListener('scroll', on); removeEventListener('resize', on); };
  }, [count, row, inner]);

  return (
    <div className="virtual" ref={root} style={{ height: `${count * row}rem` }} role="list">
      {items.slice(range[0], range[1]).map((t, i) => <div role="listitem" key={keyOf(t)} style={{ transform: `translateY(${(range[0] + i) * row}rem)`, height: `${row}rem` }}>{render(t, range[0] + i)}</div>)}
    </div>
  );
}
