import { useEffect, useRef } from 'react';

interface Watcher { onclose: (() => void) | null; destroy(): void }

/** Кнопка и жест «Назад» на Android закрывают окно, плеер или меню, а не уводят со страницы. Где это не поддерживается, ничего не меняется. */
export function useBack(open: boolean, close: () => void) {
  const live = useRef(close);
  useEffect(() => { live.current = close; });
  useEffect(() => {
    const Make = (window as unknown as { CloseWatcher?: new () => Watcher }).CloseWatcher;
    if (!open || !Make) return;
    let w: Watcher | undefined;
    try { w = new Make(); } catch { return; }
    w.onclose = () => live.current();
    return () => { w!.onclose = null; w!.destroy(); };
  }, [open]);
}
