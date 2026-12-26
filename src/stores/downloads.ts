import { create } from 'zustand';
import { db, isQuotaError, kvGet, kvSet } from '../db';
import { saveCover } from '../lib/covers';
import { bytes } from '../lib/text';
import { provider } from '../providers';
import type { Track } from '../types';
import { useLibrary } from './library';
import { useSettings } from './settings';
import { toast } from './ui';

export interface Job { track: Track; status: 'queued' | 'active' | 'error'; received: number; total: number; error?: string; startedAt: number }

interface Downloads {
  jobs: Record<string, Job>;
  boot: () => Promise<void>;
  start: (track: Track) => void;
  cancel: (id: string) => void;
}

const PARALLEL = 2;
const controllers = new Map<string, AbortController>();
const MIME: Record<string, string> = { mp3: 'audio/mpeg', flac: 'audio/flac', wav: 'audio/wav', m4a: 'audio/mp4', ogg: 'audio/ogg' };

export const useDownloads = create<Downloads>((set, get) => {
  const update = (id: string, patch: Partial<Job> | null) => {
    const { [id]: job, ...rest } = get().jobs;
    if (patch && !job) return;
    set({ jobs: patch ? { ...get().jobs, [id]: { ...job, ...patch } } : rest });
    if (!patch || patch.status) void kvSet('pendingDownloads', Object.values(get().jobs).map((j) => j.track));
  };

  const pump = () => {
    const jobs = Object.values(get().jobs);
    const free = PARALLEL - jobs.filter((j) => j.status === 'active').length;
    jobs.filter((j) => j.status === 'queued').sort((a, b) => a.startedAt - b.startedAt).slice(0, Math.max(0, free)).forEach((j) => void run(j.track));
  };

  async function run(track: Track) {
    const ctrl = new AbortController();
    controllers.set(track.id, ctrl);
    update(track.id, { status: 'active', received: 0, total: 0, error: undefined });
    try {
      const p = provider(track.source);
      if (!p?.download) throw new Error('Источник не разрешает загрузку');
      const ref = await p.download(track, useSettings.getState().downloadQuality);
      if (ctrl.signal.aborted) return;
      const res = await fetch(ref.url, { signal: ctrl.signal });
      const type = res.headers.get('content-type') ?? '';
      if (!res.ok || !res.body || /text\/|json/.test(type)) throw new Error(res.status === 404 ? 'Файл больше не доступен в источнике' : 'Источник не отдал файл');
      const total = Number(res.headers.get('content-length')) || 0;
      const quota = await navigator.storage?.estimate?.().catch(() => undefined);
      if (total && quota?.quota && quota.quota - (quota.usage ?? 0) < total * 1.05) throw new Error(`Не хватает места: нужно ${bytes(total)}`);
      update(track.id, { total });

      const reader = res.body.getReader();
      const parts: BlobPart[] = [];
      let received = 0;
      let shown = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value as BlobPart);
        received += value.length;
        if (performance.now() - shown > 120) {
          shown = performance.now();
          update(track.id, { received });
        }
      }
      if (!received || (total && !res.headers.get('content-encoding') && received < total)) throw new Error('Загрузка оборвалась');

      const blob = new Blob(parts, { type: MIME[ref.ext] ?? (type || 'audio/mpeg') });
      await (await db).put('files', blob, track.id);
      if (ctrl.signal.aborted) {
        await (await db).delete('files', track.id);
        return;
      }
      const cover = track.coverId || !track.artwork ? undefined : await fetch(track.artwork).then((r) => (r.ok ? r.blob() : undefined)).then((b) => b && saveCover(b)).catch(() => undefined);
      const lib = useLibrary.getState();
      await lib.add(track);
      const name = `${track.artist} - ${track.title}`.replace(/[\\/:*?"<>|]+/g, '_').slice(0, 140);
      await lib.patch(track.id, {
        origin: 'downloaded', coverId: track.coverId ?? cover,
        file: { name: `${name}.${ref.ext}`, mime: blob.type, size: blob.size, savedAt: Date.now() },
      });
      void navigator.storage?.persist?.();
      update(track.id, null);
      toast(`«${track.title}» доступен офлайн`);
      if (useSettings.getState().saveToDevice) await saveToDevice(track.id);
    } catch (e) {
      if (ctrl.signal.aborted) return;
      const error = isQuotaError(e) ? 'Не хватает места в хранилище' : e instanceof TypeError ? (navigator.onLine ? 'Источник не отвечает' : 'Нет подключения к интернету') : (e as Error).message;
      update(track.id, { status: 'error', error });
      toast(`Не удалось скачать «${track.title}»: ${error.toLowerCase()}`, { kind: 'error', action: { label: 'Повторить', run: () => get().start(track) } });
    } finally {
      if (controllers.get(track.id) === ctrl) controllers.delete(track.id);
      pump();
    }
  }

  return {
    jobs: {},
    async boot() {
      // Незавершённые загрузки не теряются после перезапуска: их можно продолжить одной кнопкой.
      const pending = await kvGet<Track[]>('pendingDownloads', []);
      const { tracks } = useLibrary.getState();
      const lost = pending.filter((t) => !tracks[t.id]?.file);
      set({ jobs: Object.fromEntries(lost.map((track) => [track.id, { track, status: 'error', received: 0, total: 0, error: 'Прервано при закрытии приложения', startedAt: Date.now() }])) });
    },
    start(track) {
      if (!track.downloadable || useLibrary.getState().tracks[track.id]?.file) return;
      const job = get().jobs[track.id];
      if (job && job.status !== 'error') return;
      set({ jobs: { ...get().jobs, [track.id]: { track, status: 'queued', received: 0, total: 0, startedAt: Date.now() } } });
      void kvSet('pendingDownloads', Object.values(get().jobs).map((j) => j.track));
      pump();
    },
    cancel(id) {
      controllers.get(id)?.abort();
      controllers.delete(id);
      update(id, null);
      pump();
    },
  };
});

/** Отдаёт сохранённый файл в «Загрузки» или меню «Поделиться» устройства. */
export async function saveToDevice(id: string) {
  const track = useLibrary.getState().tracks[id];
  const blob = await (await db).get('files', id);
  if (!track?.file || !blob) return toast('Файл не найден в хранилище', { kind: 'error' });
  const standalone = matchMedia('(display-mode: standalone)').matches && 'ontouchend' in document;
  const file = new File([blob], track.file.name, { type: track.file.mime });
  if (standalone && navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file] }).catch(() => {});
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: track.file.name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
