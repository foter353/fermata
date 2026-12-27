import { create } from 'zustand';
import { db, kvGet } from '../db';
import { coverUrl } from '../lib/covers';
import { ornamentUrl } from '../lib/ornament';
import type { Track } from '../types';
import { useLibrary } from './library';
import { useSettings } from './settings';
import { toast } from './ui';

export interface QueueItem { uid: number; id: string }
export type Repeat = 'off' | 'all' | 'one';

interface Player {
  queue: QueueItem[];
  index: number;
  /** Порядок до перемешивания (uid). null — перемешивание выключено. */
  original: number[] | null;
  repeat: Repeat;
  playing: boolean;
  /** Откуда запущено: «Любимое», «Плейлист …». */
  context: string;
  sleepAt: number | 'track' | null;
  boot: () => Promise<void>;
  play: (ids: string[], start?: number, context?: string) => void;
  playShuffled: (ids: string[], context?: string) => void;
  toggle: () => void;
  next: () => void;
  prev: () => void;
  jump: (index: number) => void;
  seek: (sec: number) => void;
  playNext: (ids: string[]) => void;
  enqueue: (ids: string[]) => void;
  removeAt: (index: number) => void;
  move: (from: number, to: number) => void;
  clearUpcoming: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  setSleep: (v: number | 'track' | null) => void;
}

/** Время обновляется несколько раз в секунду, поэтому живёт отдельно и не перерисовывает весь интерфейс. */
export const useProgress = create<{ position: number; duration: number }>(() => ({ position: 0, duration: 0 }));
/** Положение пальца на полосе перемотки. null — никто не перематывает. */
export const useScrub = create<{ at: number | null }>(() => ({ at: null }));

const audio = new Audio();
/** Точное время для плавной анимации. */
export const audioTime = () => audio.currentTime;
audio.preload = 'auto';
const SILENCE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=';

/** На iPhone и iPad громкость меняется только кнопками устройства — там ползунок не показываем. */
export const canSetVolume = !/iP(hone|ad|od)/.test(navigator.userAgent) && !(navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

let uid = Date.now();
let token = 0;
let loadedUid = 0;
let failures = 0;
let unlocked = false;
/** С какого места продолжить ещё не загруженный нашид. Привязано к элементу очереди: другой нашид всегда начнётся с начала. */
let resume: { uid: number; at: number } | null = null;
/** Элемент очереди, который уже пробовали перечитать после сбоя. */
let retried = 0;

/**
 * Адреса файлов для текущего трека и соседей по очереди. Файл остаётся на диске, браузер читает его частями;
 * заранее готовый адрес позволяет запустить звук сразу по касанию, без обращения к базе.
 */
const ready = new Map<string, string>();
const preparing = new Map<string, Promise<string>>();
export function prepare(id: string): Promise<string> {
  const hit = ready.get(id);
  if (hit) return Promise.resolve(hit);
  let job = preparing.get(id);
  if (!job) {
    job = (async () => (await db).get('files', id))().then((blob) => {
      if (!blob?.size) throw new Error('файл не найден в хранилище. Замените аудиофайл через меню');
      const url = URL.createObjectURL(blob);
      ready.set(id, url);
      return url;
    }).finally(() => preparing.delete(id));
    job.catch(() => {});
    preparing.set(id, job);
  }
  return job;
}
const release = (keep: Set<string>) => {
  for (const [id, url] of ready) if (!keep.has(id)) { URL.revokeObjectURL(url); ready.delete(id); }
};

const items = (ids: string[]): QueueItem[] => ids.map((id) => ({ uid: ++uid, id }));
const shuffled = <T,>(list: T[]) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const trackOf = (id?: string): Track | undefined => (id ? useLibrary.getState().tracks[id] : undefined);

interface Saved { ids?: string[]; index: number; repeat: Repeat; context: string; position: number }
const QUEUE = 'fermata.queue';
/** До загрузки очереди писать нечего: пустая затёрла бы сохранённую. */
let booted = false;
const lastQueue = (): Saved | null => {
  try {
    const s = JSON.parse(localStorage.getItem(QUEUE) ?? 'null') as Saved | null;
    return Array.isArray(s?.ids) ? s : null;
  } catch {
    return null;
  }
};

export const usePlayer = create<Player>((set, get) => {
  const settle = (index: number) => {
    // Соседей готовим после запуска текущего, чтобы не мешать ему.
    const near = [index, index + 1, index - 1].map((i) => get().queue[i]?.id).filter((x): x is string => Boolean(x));
    release(new Set(near));
    for (const id of near) void prepare(id).catch(() => {});
  };

  function load(index: number, autoplay = true) {
    const item = get().queue[index];
    const track = trackOf(item?.id);
    if (!item || !track) return;
    const mine = ++token;
    const at = resume?.uid === item.uid ? resume.at : 0;
    resume = null;
    audio.pause();
    useScrub.setState({ at: null });
    document.documentElement.dataset.turn = index < get().index ? 'back' : 'on'; // куда перелистывать обложку
    set({ index, playing: autoplay });
    useProgress.setState({ position: at, duration: track.duration });
    updateMediaSession(track);
    const start = (url: string) => {
      if (mine !== token) return;
      audio.src = url;
      loadedUid = item.uid;
      audio.playbackRate = audio.defaultPlaybackRate = useSettings.getState().rate;
      if (at) audio.currentTime = at;
      if (!autoplay || !get().playing) return;
      audio.play().then(
        () => {
          if (mine !== token) return;
          failures = 0;
          useLibrary.getState().recordPlay(track.id);
        },
        (e: Error) => {
          if (mine !== token || e.name === 'AbortError') return;
          if (e.name === 'NotAllowedError') return set({ playing: false });
          fail('браузер не поддерживает этот формат', mine);
        },
      );
      setTimeout(() => mine === token && settle(index), 250);
    };
    const url = ready.get(item.id);
    if (url) {
      unlocked = true;
      return start(url);
    }
    // Адрес ещё не готов: разрешение на звук телефон даёт только внутри касания, поэтому берём его сейчас.
    if (autoplay && !unlocked) {
      unlocked = true;
      loadedUid = 0;
      audio.src = SILENCE;
      audio.play().catch((e: Error) => { if (e.name === 'NotAllowedError') unlocked = false; });
    }
    prepare(item.id).then(start, (e: Error) => fail(e.message, mine));
  }

  function fail(reason: string, mine: number) {
    if (mine !== token) return;
    const track = trackOf(get().queue[get().index]?.id);
    loadedUid = 0;
    set({ playing: false });
    if (!track) return;
    toast(`«${track.title}»: ${reason}`, { kind: 'error' });
    if (++failures < 4 && get().index < get().queue.length - 1) setTimeout(() => mine === token && load(get().index + 1), 900);
  }

  function advance(auto: boolean) {
    const { index, queue, repeat, sleepAt } = get();
    if (auto && sleepAt === 'track') return set({ sleepAt: null, playing: false });
    if (auto && repeat === 'one') {
      audio.currentTime = 0;
      void audio.play();
      return;
    }
    if (index < queue.length - 1) return load(index + 1);
    if (repeat === 'all' && queue.length) return load(0);
    if (useSettings.getState().autoplay && queue.length) {
      const known = new Set(queue.map((q) => q.id));
      const all = Object.values(useLibrary.getState().tracks).filter((t) => !t.unplayable).map((t) => t.id);
      const rest = all.filter((id) => !known.has(id));
      const more = shuffled(rest.length ? rest : all.length > 1 ? all.filter((id) => id !== queue[index]?.id) : []).slice(0, 50);
      if (more.length) {
        set({ queue: [...queue, ...items(more)], context: 'Продолжение из библиотеки' });
        return load(index + 1);
      }
    }
    set({ playing: false });
    audio.pause();
    audio.currentTime = 0;
    useProgress.setState({ position: 0 });
  }

  audio.addEventListener('playing', () => loadedUid && set({ playing: true }));
  audio.addEventListener('pause', () => { if (loadedUid && !audio.ended && audio.readyState > 2 && loadedUid === get().queue[get().index]?.uid) set({ playing: false }); });
  audio.addEventListener('timeupdate', () => loadedUid && useProgress.setState({ position: audio.currentTime }));
  audio.addEventListener('durationchange', () => {
    if (loadedUid && Number.isFinite(audio.duration)) useProgress.setState({ duration: audio.duration });
  });
  audio.addEventListener('ended', () => loadedUid && advance(true));
  audio.addEventListener('error', () => {
    if (!loadedUid || !audio.error) return;
    const { queue, index, playing } = get();
    const item = queue[index];
    // iPhone иногда отзывает адрес файла, пока приложение было в фоне. Один раз берём файл заново и продолжаем с того же места.
    if (item && item.uid === loadedUid && retried !== item.uid && audio.error.code !== MediaError.MEDIA_ERR_DECODE) {
      retried = item.uid;
      resume = { uid: item.uid, at: useProgress.getState().position };
      const url = ready.get(item.id);
      if (url) { URL.revokeObjectURL(url); ready.delete(item.id); }
      return load(index, playing);
    }
    fail('аудиофайл не читается', token);
  });

  const begin = (queue: QueueItem[], index: number, context: string, original: number[] | null) => {
    failures = 0;
    set({ queue, context, original });
    load(index);
  };

  return {
    queue: [], index: -1, original: null, repeat: 'off', playing: false, context: '', sleepAt: null,

    async boot() {
      const known = localStorage.getItem(QUEUE) !== null;
      const saved = known ? lastQueue() : await kvGet<Saved | null>('player', null); // в базе очередь хранили прежние версии
      booted = true;
      const current = saved?.ids?.[saved.index];
      if (!saved?.ids || !trackOf(current) || get().queue.length) return;
      const ids = saved.ids.filter((id) => trackOf(id));
      const index = ids.indexOf(current!);
      const queue = items(ids);
      const position = Number.isFinite(saved.position) ? saved.position : 0;
      resume = { uid: queue[index].uid, at: position };
      set({ queue, index, repeat: saved.repeat, context: saved.context });
      useProgress.setState({ position, duration: trackOf(current)!.duration });
      settle(index); // файл готов заранее: первое нажатие Play сработает мгновенно
    },

    play(ids, startAt = 0, context = '') {
      if (!ids[startAt]) return;
      const queue = items(ids);
      if (get().original) begin([queue[startAt], ...shuffled(queue.filter((_, i) => i !== startAt))], 0, context, queue.map((q) => q.uid));
      else begin(queue, startAt, context, null);
    },
    playShuffled(ids, context = '') {
      if (!ids.length) return;
      const queue = items(ids);
      begin(shuffled(queue), 0, context, queue.map((q) => q.uid));
    },
    toggle() {
      const { playing, index, queue } = get();
      if (index < 0) return;
      if (playing) {
        set({ playing: false });
        audio.pause();
      } else if (loadedUid === queue[index]?.uid) {
        set({ playing: true });
        audio.play().catch(() => set({ playing: false }));
      } else load(index);
    },
    next: () => advance(false),
    prev() {
      if (useProgress.getState().position > 3 || get().index <= 0) return get().seek(0);
      load(get().index - 1);
    },
    jump: (i) => load(i),
    seek(sec) {
      if (loadedUid && loadedUid === get().queue[get().index]?.uid) audio.currentTime = sec;
      else {
        const item = get().queue[get().index];
        if (item) resume = { uid: item.uid, at: sec };
      }
      useProgress.setState({ position: sec });
      setPosition();
    },
    playNext(ids) {
      if (get().index < 0) return get().play(ids);
      const { queue, index, original } = get();
      const add = items(ids);
      set({ queue: [...queue.slice(0, index + 1), ...add, ...queue.slice(index + 1)], original: original && [...original, ...add.map((a) => a.uid)] });
      settle(index);
    },
    enqueue(ids) {
      if (get().index < 0) return get().play(ids);
      const add = items(ids);
      set({ queue: [...get().queue, ...add], original: get().original && [...get().original!, ...add.map((a) => a.uid)] });
    },
    removeAt(i) {
      const { queue, index } = get();
      if (i === index) return;
      set({ queue: queue.filter((_, n) => n !== i), index: i < index ? index - 1 : index });
    },
    move(from, to) {
      const queue = [...get().queue];
      const current = queue[get().index]?.uid;
      queue.splice(to, 0, ...queue.splice(from, 1));
      set({ queue, index: queue.findIndex((q) => q.uid === current) });
      settle(get().index);
    },
    clearUpcoming: () => set({ queue: get().queue.slice(0, get().index + 1) }),
    toggleShuffle() {
      const { queue, index, original } = get();
      const current = queue[index];
      if (!current) return set({ original: original ? null : [] });
      if (original) {
        const order = new Map(original.map((u, i) => [u, i]));
        const back = [...queue].sort((a, b) => (order.get(a.uid) ?? 1e9) - (order.get(b.uid) ?? 1e9));
        set({ queue: back, index: back.indexOf(current), original: null });
      } else {
        set({ original: queue.map((q) => q.uid), queue: [current, ...shuffled(queue.filter((q) => q !== current))], index: 0 });
      }
      settle(get().index);
    },
    cycleRepeat: () => set({ repeat: ({ off: 'all', all: 'one', one: 'off' } as const)[get().repeat] }),
    setSleep: (sleepAt) => set({ sleepAt }),
  };
});

export const useCurrent = (): Track | undefined => {
  const id = usePlayer((s) => s.queue[s.index]?.id);
  return useLibrary((s) => (id ? s.tracks[id] : undefined));
};

// — Библиотека изменилась под плеером —
addEventListener('tracks-removed', (e) => {
  const gone = (e as CustomEvent<Set<string>>).detail;
  const s = usePlayer.getState();
  for (const id of gone) {
    const url = ready.get(id);
    if (url) { URL.revokeObjectURL(url); ready.delete(id); }
  }
  if (!s.queue.some((q) => gone.has(q.id))) return;
  const current = s.queue[s.index];
  const queue = s.queue.filter((q) => !gone.has(q.id));
  if (current && !gone.has(current.id)) return usePlayer.setState({ queue, index: queue.indexOf(current) });
  // Удалили то, что играет: останавливаемся на следующем.
  token++;
  loadedUid = 0;
  audio.pause();
  audio.removeAttribute('src');
  const next = s.queue.slice(s.index + 1).find((q) => !gone.has(q.id)) ?? queue[0];
  const index = next ? queue.indexOf(next) : -1;
  usePlayer.setState({ queue, index, playing: false });
  useProgress.setState({ position: 0, duration: trackOf(next?.id)?.duration ?? 0 });
});
addEventListener('audio-replaced', (e) => {
  const id = (e as CustomEvent<string>).detail;
  const url = ready.get(id);
  if (url) { URL.revokeObjectURL(url); ready.delete(id); }
  const { queue, index, playing, jump } = usePlayer.getState();
  if (queue[index]?.id !== id) return;
  loadedUid = 0;
  if (playing) jump(index);
  else useProgress.setState({ position: 0, duration: trackOf(id)?.duration ?? 0 });
});

// — Сохранение очереди и позиции —
const save = (data: Saved | null) => {
  try {
    localStorage.setItem(QUEUE, JSON.stringify(data));
  } catch { /* хранилище недоступно: очередь живёт до закрытия */ }
};
// Пишем в localStorage: запись мгновенная. База данных асинхронна, и при закрытии приложения браузер не всегда успевал её закончить.
const persist = () => {
  if (!booted) return;
  const { queue, index, repeat, context } = usePlayer.getState();
  if (index < 0) return save(null);
  // Большую очередь пишем окном вокруг текущего.
  const from = Math.max(0, index - 50);
  save({ ids: queue.slice(from, index + 400).map((q) => q.id), index: index - from, repeat, context, position: useProgress.getState().position });
};
let timer = 0;
usePlayer.subscribe((s, p) => {
  if (s.queue !== p.queue || s.index !== p.index || s.repeat !== p.repeat || s.playing !== p.playing) {
    clearTimeout(timer);
    timer = window.setTimeout(persist, 400);
  }
});
setInterval(() => {
  if (!usePlayer.getState().playing) return;
  persist();
  useLibrary.getState().addListened(5);
}, 5000);
addEventListener('pagehide', persist);
document.addEventListener('visibilitychange', () => { if (document.hidden) persist(); }); // на телефонах pagehide приходит не всегда

setInterval(() => {
  const { sleepAt, playing, toggle, setSleep } = usePlayer.getState();
  if (typeof sleepAt === 'number' && Date.now() >= sleepAt) {
    setSleep(null);
    if (playing) toggle();
  }
}, 1000);

// — Громкость и скорость —
const applySound = () => {
  const { volume, rate } = useSettings.getState();
  if (canSetVolume) audio.volume = volume;
  audio.playbackRate = audio.defaultPlaybackRate = rate;
};
useSettings.subscribe((s, p) => { if (s.volume !== p.volume || s.rate !== p.rate) applySound(); });
applySound();

// — Экран блокировки, клавиши наушников —
async function updateMediaSession(track: Track) {
  if (!('mediaSession' in navigator)) return;
  const album = track.albumId ? useLibrary.getState().albums[track.albumId] : undefined;
  const cover = track.coverId ?? album?.coverId;
  const src = (cover && (await coverUrl(cover))) || ornamentUrl(album?.title ?? track.title);
  if (usePlayer.getState().queue[usePlayer.getState().index]?.id !== track.id) return;
  navigator.mediaSession.metadata = new MediaMetadata({ title: track.title, artist: track.artist, album: album?.title ?? '', artwork: [{ src, sizes: '512x512' }] });
}
function setPosition() {
  if ('mediaSession' in navigator && loadedUid && Number.isFinite(audio.duration) && audio.duration > 0) {
    navigator.mediaSession.setPositionState?.({ duration: audio.duration, position: Math.min(audio.currentTime, audio.duration), playbackRate: audio.playbackRate });
  }
}
if ('mediaSession' in navigator) {
  const on = (a: MediaSessionAction, h: MediaSessionActionHandler) => {
    try { navigator.mediaSession.setActionHandler(a, h); } catch { /* действие не поддерживается */ }
  };
  const p = () => usePlayer.getState();
  on('play', () => !p().playing && p().toggle());
  on('pause', () => p().playing && p().toggle());
  on('nexttrack', () => p().next());
  on('previoustrack', () => p().prev());
  on('seekto', (d) => d.seekTime !== undefined && p().seek(d.seekTime));
  usePlayer.subscribe((s) => { navigator.mediaSession.playbackState = s.playing ? 'playing' : s.index < 0 ? 'none' : 'paused'; });
  for (const e of ['playing', 'durationchange', 'ratechange']) audio.addEventListener(e, setPosition);
}
