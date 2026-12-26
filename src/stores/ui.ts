import { create } from 'zustand';
import type { Track } from '../types';

export interface Toast { id: number; text: string; kind?: 'error'; action?: { label: string; run: () => void } }
export type Dialog =
  | { kind: 'menu'; track: Track; at?: { x: number; y: number }; playlistId?: string; index?: number }
  | { kind: 'addTo'; tracks: Track[] }
  | { kind: 'edit'; track: Track }
  | { kind: 'prompt'; title: string; value: string; placeholder?: string; ok: string; run: (v: string) => void }
  | { kind: 'confirm'; title: string; text?: string; ok: string; run: () => void }
  | { kind: 'import' };

interface Ui {
  toasts: Toast[];
  dialog: Dialog | null;
  playerOpen: boolean;
  menuOpen: boolean;
  toast: (text: string, opts?: Partial<Toast>) => void;
  dismiss: (id: number) => void;
  open: (d: Dialog | null) => void;
  setPlayer: (open: boolean) => void;
  setMenu: (open: boolean) => void;
}

let seq = 0;
export const useUi = create<Ui>((set, get) => ({
  toasts: [],
  dialog: null,
  playerOpen: false,
  menuOpen: false,
  toast(text, opts) {
    const id = ++seq;
    set({ toasts: [...get().toasts.filter((t) => t.text !== text).slice(-2), { id, text, ...opts }] });
    setTimeout(() => get().dismiss(id), opts?.action || opts?.kind ? 6000 : 3000);
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
  open: (dialog) => set({ dialog }),
  setPlayer: (playerOpen) => set({ playerOpen }),
  setMenu: (menuOpen) => set({ menuOpen }),
}));

export const toast: Ui['toast'] = (text, opts) => useUi.getState().toast(text, opts);
