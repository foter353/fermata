import { create } from 'zustand';

export interface Toast { id: number; text: string; kind?: 'error'; action?: { label: string; run: () => void } }
export type CoverTarget = { kind: 'tracks'; ids: string[] } | { kind: 'album'; id: string } | { kind: 'playlist'; id: string };
export type Dialog =
  | { kind: 'menu'; id: string; at?: { x: number; y: number }; playlistId?: string }
  | { kind: 'addTo'; ids: string[] }
  | { kind: 'toAlbum'; ids: string[] }
  | { kind: 'edit'; id: string }
  | { kind: 'replace'; id: string }
  | { kind: 'cover'; target: CoverTarget }
  | { kind: 'album'; id?: string; ids?: string[] }
  | { kind: 'pick'; title: string; skip: string[]; run: (ids: string[]) => void }
  | { kind: 'prompt'; title: string; value: string; placeholder?: string; ok: string; run: (v: string) => void }
  | { kind: 'confirm'; title: string; text?: string; ok: string; run: () => void }
  | { kind: 'import'; albumId?: string; playlistId?: string }
  | { kind: 'backup' }
  | { kind: 'restore'; file: File }
  | { kind: 'credits' };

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
    setTimeout(() => get().dismiss(id), opts?.action || opts?.kind ? 6000 : 2600);
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
  open: (dialog) => set({ dialog }),
  setPlayer: (playerOpen) => set({ playerOpen }),
  setMenu: (menuOpen) => set({ menuOpen }),
}));

export const toast: Ui['toast'] = (text, opts) => useUi.getState().toast(text, opts);
export const openDialog = (d: Dialog) => useUi.getState().open(d);
