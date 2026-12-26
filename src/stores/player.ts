import { create } from 'zustand';
import { db, kvGet, kvSet } from '../db';
import { coverUrl } from '../lib/covers';
import { discover, provider } from '../providers';
import type { Track } from '../types';
import { useLibrary } from './library';
import { useSettings } from './settings';
import { toast } from './ui';

export interface QueueItem { uid: number; track: Track }
export type Repeat = 'off' | 'all' | 'one';

interface Player {
  queue: QueueItem[];
  index: number;
  /** Порядок до перемешивания (uid). null — перемешивание выключено. */
  original: number[] | null;
  repeat: Repeat;
  playing: boolean;
  loading: boolean;
  /** Откуда запущено: «Чарт», «Плейлист …». */
  context: string;
  /** Адрес звука текущего трека — по нему строится визуализация. */
  src: string;
  sleepAt: number | 'track' | null;
  boot: () => Promise<void>;
  play: (tracks: Track[], start?: number, context?: string) => void;
  playShuffled: (tracks: Track[], context?: string) => void;
  toggle: () => void;
  next: () => void;
  prev: () => void;
  jump: (index: number) => void;
  seek: (sec: number) => void;
  playNext: (tracks: Track[]) => void;
  enqueue: (tracks: Track[]) => void;
  removeAt: (index: number) => void;
  move: (from: number, to: number) => void;
  clearUpcoming: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  setSleep: (v: number | 'track' | null) => void;
  stop: () => void;
}

/** Время обновляется несколько раз в секунду, поэтому живёт отдельно и не перерисовывает весь интерфейс. */
export const useProgress = create<{ position: number; duration: number }>(() => ({ position: 0, duration: 0 }));

const audio = new Audio();
/** Точное время для плавной анимации. */
export const audioTime = () => audio.currentTime;
audio.preload = 'auto';
const SILENCE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=';

/** На iPhone и iPad громкость меняется только кнопками устройства — там ползунок не показываем. */
export const canSetVolume = (() => {
  audio.volume = 0.5;
  const ok = audio.volume === 0.5;
  audio.volume = 1;
  return ok && !/iP(hone|ad|od)/.test(navigator.userAgent) && !(navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
})();

let uid = Date.now();
let token = 0;
let loadedUid = 0;
let objectUrl = '';
let failures = 0;
let unlocked = false;
let resumeAt = 0;

const items = (tracks: Track[]): QueueItem[] => tracks.map((track) => ({ uid: ++uid, track }));
const shuffled = <T,>(list: T[]) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
/** Самая свежая версия трека: в медиатеке у него может появиться файл или новое название. */
export const fresh = (t: Track): Track => useLibrary.getState().tracks[t.id] ?? t;

export const usePlayer = create<Player>((set, get) => {
  /** Мобильные браузеры разрешают звук только из обработчика касания, а ссылку на трек мы узнаём асинхронно. */
  const unlock = () => {
    if (unlocked) return;
    unlocked = true;
    audio.src = SILENCE;
    audio.play().catch((e: Error) => { if (e.name === 'NotAllowedError') unlocked = false; });
  };

  async function source(track: Track): Promise<string> {
    if (track.file) {
      const blob = await (await db).get('files', track.id);
      if (blob?.size) return (objectUrl = URL.createObjectURL(blob));
      if (track.source === 'local') throw new Error('Файл не найден в хранилище. Импортируйте его заново');
    }
    const p = provider(track.source);
    if (!p) throw new Error('Файл не найден в хранилище. Импортируйте его заново');
    if (!navigator.onLine) throw new Error('Нет сети. Этот трек не скачан');
    return (await p.stream(track, useSettings.getState().quality)).url;
  }

  async function load(index: number, autoplay = true) {
    const item = get().queue[index];
    if (!item) return;
    const mine = ++token;
    const at = resumeAt;
    resumeAt = 0;
    const track = fresh(item.track);
    audio.pause();
    if (autoplay) unlock();
    set({ index, loading: true, playing: autoplay, src: '' });
    useProgress.setState({ position: at, duration: track.playback === 'preview' && !track.file ? 30 : track.duration });
    updateMediaSession(track);
    try {
      const old = objectUrl;
      objectUrl = '';
      const url = await source(track);
      if (mine !== token) return;
      audio.src = url;
      set({ src: url });
      if (old) URL.revokeObjectURL(old);
      loadedUid = item.uid;
      audio.playbackRate = audio.defaultPlaybackRate = useSettings.getState().rate;
      if (at) audio.currentTime = at;
      if (autoplay && get().playing) await audio.play();
      else set({ loading: false });
      if (mine !== token) return;
      if (autoplay) {
        failures = 0;
        if (get().playing) void useLibrary.getState().recordPlay(track);
      }
    } catch (e) {
      if (mine !== token || (e as Error).name === 'AbortError') return;
      if ((e as Error).name === 'NotAllowedError') return set({ playing: false, loading: false });
      fail(e as Error, mine);
    }
  }

  function fail(e: Error, mine: number) {
    if (mine !== token) return;
    const track = get().queue[get().index]?.track;
    loadedUid = 0;
    set({ loading: false, playing: false });
    if (!track) return;
    const reason = e.name === 'NotSupportedError' || e.name === 'MediaError'
      ? (track.source === 'local' ? 'браузер не поддерживает этот формат' : 'аудиофайл недоступен')
      : e.message.charAt(0).toLowerCase() + e.message.slice(1);
    toast(`«${track.title}»: ${reason}`, { kind: 'error' });
    if (++failures < 4 && get().index < get().queue.length - 1 && navigator.onLine) setTimeout(() => mine === token && void load(get().index + 1), 900);
  }

  async function advance(auto: boolean) {
    const { index, queue, repeat, sleepAt } = get();
    if (auto && sleepAt === 'track') {
      set({ sleepAt: null, playing: false });
      return;
    }
    if (auto && repeat === 'one') {
      audio.currentTime = 0;
      void audio.play();
      return;
    }
    if (index < queue.length - 1) return void load(index + 1);
    if (repeat === 'all' && queue.length) return void load(0);
    const last = queue[index]?.track;
    if (useSettings.getState().autoplay && last && navigator.onLine) {
      const mine = token;
      set({ loading: true });
      const known = new Set(queue.map((q) => q.track.id));
      const more = (await discover.continuation(last).catch(() => [])).filter((t) => !known.has(t.id)).slice(0, 15);
      if (mine !== token) return;
      set({ loading: false });
      if (more.length) {
        set({ queue: [...queue, ...items(more)], context: 'Похожая музыка' });
        return void load(index + 1);
      }
    }
    set({ playing: false });
    audio.pause();
    audio.currentTime = 0;
  }

  audio.addEventListener('playing', () => loadedUid && set({ loading: false, playing: true }));
  audio.addEventListener('waiting', () => loadedUid && set({ loading: true }));
  audio.addEventListener('pause', () => { if (loadedUid && !audio.ended && !get().loading) set({ playing: false }); });
  audio.addEventListener('timeupdate', () => {
    if (!loadedUid || audio.src === SILENCE) return;
    useProgress.setState({ position: audio.currentTime });
  });
  audio.addEventListener('durationchange', () => {
    if (loadedUid && Number.isFinite(audio.duration)) useProgress.setState({ duration: audio.duration });
  });
  audio.addEventListener('ended', () => loadedUid && void advance(true));
  audio.addEventListener('error', () => {
    if (loadedUid && audio.error) fail(Object.assign(new Error('аудиофайл недоступен'), { name: 'MediaError' }), token);
  });

  const start = (queue: QueueItem[], index: number, context: string, original: number[] | null) => {
    failures = 0;
    set({ queue, context, original });
    void load(index);
  };

  return {
    queue: [], index: -1, original: null, repeat: 'off', playing: false, loading: false, context: '', src: '', sleepAt: null,

    async boot() {
      const saved = await kvGet<{ tracks: Track[]; index: number; repeat: Repeat; context: string; position: number } | null>('player', null);
      if (!saved?.tracks?.length || get().queue.length) return;
      resumeAt = saved.position;
      const track = saved.tracks[saved.index];
      set({ queue: items(saved.tracks), index: saved.index, repeat: saved.repeat, context: saved.context });
      useProgress.setState({ position: saved.position, duration: track?.playback === 'preview' ? 30 : (track?.duration ?? 0) });
    },

    play(tracks, startAt = 0, context = '') {
      const chosen = tracks[startAt];
      if (!chosen) return;
      const list = useSettings.getState().skipPreviews ? tracks.filter((t) => t === chosen || t.playback === 'full' || t.file) : tracks;
      const queue = items(list);
      const at = list.indexOf(chosen);
      if (get().original) {
        const rest = shuffled(queue.filter((_, i) => i !== at));
        start([queue[at], ...rest], 0, context, queue.map((q) => q.uid));
      } else start(queue, at, context, null);
    },
    playShuffled(tracks, context = '') {
      if (!tracks.length) return;
      const queue = items(tracks);
      start(shuffled(queue), 0, context, queue.map((q) => q.uid));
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
      } else void load(index);
    },
    next: () => void advance(false),
    prev() {
      if (audio.currentTime > 3 || get().index <= 0) return get().seek(0);
      void load(get().index - 1);
    },
    jump: (i) => void load(i),
    seek(sec) {
      if (loadedUid) audio.currentTime = sec;
      else resumeAt = sec;
      useProgress.setState({ position: sec });
    },
    playNext(tracks) {
      if (get().index < 0) return get().play(tracks);
      const { queue, index, original } = get();
      const add = items(tracks);
      set({ queue: [...queue.slice(0, index + 1), ...add, ...queue.slice(index + 1)], original: original && [...original, ...add.map((a) => a.uid)] });
    },
    enqueue(tracks) {
      if (get().index < 0) return get().play(tracks);
      const add = items(tracks);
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
    },
    cycleRepeat: () => set({ repeat: ({ off: 'all', all: 'one', one: 'off' } as const)[get().repeat] }),
    setSleep: (sleepAt) => set({ sleepAt }),
    stop() {
      token++;
      audio.pause();
      audio.removeAttribute('src');
      loadedUid = 0;
      set({ queue: [], index: -1, playing: false, loading: false, original: null });
      void kvSet('player', null);
    },
  };
});

export const useCurrent = (): Track | undefined => {
  const track = usePlayer((s) => s.queue[s.index]?.track);
  const saved = useLibrary((s) => (track ? s.tracks[track.id] : undefined));
  return saved ?? track;
};

// — Сохранение очереди и позиции —
const persist = () => {
  const { queue, index, repeat, context } = usePlayer.getState();
  if (index < 0) return;
  // Очередь в сотни треков пишем окном вокруг текущего.
  const from = Math.max(0, index - 50);
  void kvSet('player', { tracks: queue.slice(from, index + 250).map((q) => q.track), index: index - from, repeat, context, position: useProgress.getState().position });
};
let timer = 0;
usePlayer.subscribe((s, p) => {
  if (s.queue !== p.queue || s.index !== p.index || s.repeat !== p.repeat || s.playing !== p.playing) {
    clearTimeout(timer);
    timer = window.setTimeout(persist, 400);
  }
});
setInterval(() => {
  const { playing, loading } = usePlayer.getState();
  if (!playing) return;
  persist();
  if (!loading) useLibrary.getState().addListened(5);
}, 5000);
addEventListener('pagehide', persist);

setInterval(() => {
  const { sleepAt, playing, toggle, setSleep } = usePlayer.getState();
  if (typeof sleepAt === 'number' && Date.now() >= sleepAt) {
    setSleep(null);
    if (playing) toggle();
  }
}, 1000);

// — Громкость и скорость —
const applySettings = () => {
  const { volume, rate } = useSettings.getState();
  if (canSetVolume) audio.volume = volume;
  audio.playbackRate = audio.defaultPlaybackRate = rate;
};
useSettings.subscribe(applySettings);
applySettings();

// — Экран блокировки, клавиши наушников —
async function updateMediaSession(track: Track) {
  if (!('mediaSession' in navigator)) return;
  const src = track.coverId ? await coverUrl(track.coverId) : track.artwork;
  if (usePlayer.getState().queue[usePlayer.getState().index]?.track.id !== track.id) return;
  navigator.mediaSession.metadata = new MediaMetadata({ title: track.title, artist: track.artist, album: track.album ?? '', artwork: src ? [{ src, sizes: '512x512' }] : [] });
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
  audio.addEventListener('timeupdate', () => {
    if (loadedUid && Number.isFinite(audio.duration) && audio.duration > 0) {
      navigator.mediaSession.setPositionState?.({ duration: audio.duration, position: Math.min(audio.currentTime, audio.duration), playbackRate: audio.playbackRate });
    }
  });
}
