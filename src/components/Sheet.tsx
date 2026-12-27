import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { useBack } from '../lib/useBack';

interface Props { title: string; at?: { x: number; y: number }; tall?: boolean; children: ReactNode; onClose: () => void }

/** Окно: на телефоне выезжает снизу, на большом экране появляется по центру или у места нажатия. */
export function Sheet({ title, at, tall, children, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useBack(true, onClose);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const el = ref.current!;
    if (at && innerWidth >= 760) {
      const r = el.getBoundingClientRect();
      el.style.left = `${Math.max(12, Math.min(at.x - r.width, innerWidth - r.width - 12))}px`;
      el.style.top = `${Math.max(12, Math.min(at.y + 6, innerHeight - r.height - 12))}px`;
    }
    (el.querySelector<HTMLElement>('[data-focus]') ?? el).focus({ preventScroll: true });
    document.documentElement.classList.add('locked');
    return () => {
      if (!document.querySelector('.full.open')) document.documentElement.classList.remove('locked');
      before?.focus?.({ preventScroll: true });
    };
  }, []);
  const trap = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); return onClose(); }
    if (e.key !== 'Tab') return;
    const list = [...ref.current!.querySelectorAll<HTMLElement>('button:not(:disabled),input:not([hidden]),a[href],select')].filter((x) => x.offsetParent);
    const edge = e.shiftKey ? list[0] : list.at(-1);
    if (document.activeElement === edge || (document.activeElement === ref.current && e.shiftKey)) { e.preventDefault(); (e.shiftKey ? list.at(-1) : list[0])?.focus(); }
  };
  return (
    <div className={`scrim ${at ? 'pop' : ''}`} onClick={(e) => e.target === e.currentTarget && onClose()} onContextMenu={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); onClose(); } }}>
      <div className={`sheet scroll-y ${tall ? 'tall' : ''}`} ref={ref} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} onKeyDown={trap}>{children}</div>
    </div>
  );
}
