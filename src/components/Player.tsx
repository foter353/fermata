import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { Weather } from '../effects/Effects';
import { time } from '../lib/text';
import { useBack } from '../lib/useBack';
import { useWave } from '../lib/wave';
import { go } from '../router';
import { useLibrary } from '../stores/library';
import { canSetVolume, useCurrent, usePlayer, useProgress, useScrub } from '../stores/player';
import { useSettings } from '../stores/settings';
import { openDialog, useUi } from '../stores/ui';
import type { Track } from '../types';
import { BlurCover, useArt } from './Ambience';
import { Star } from './bits';
import { TrackCover } from './Cover';
import { Icon } from './Icon';
import { Scrubber, Slider } from './Scrubber';
import { Sortable } from './Sortable';
import { Bars, FavButton, openMenu } from './TrackRow';
import { Waveform } from './Waveform';

/** Пока палец на полосе, показываем время под ним. */
const useClock = () => {
  const { position, duration } = useProgress();
  const at = useScrub((s) => s.at);
  return { now: at ?? position, duration };
};

function Seek({ track, open }: { track: Track; open: boolean }) {
  const { now, duration } = useClock();
  const playing = usePlayer((s) => s.playing);
  const wave = useWave(track, open);
  return (
    <div className="seek">
      <span>{time(now)}</span>
      <Scrubber className="big"><Waveform open={open} wave={wave} position={now} duration={duration} playing={open && playing} /></Scrubber>
      <span>{time(duration)}</span>
    </div>
  );
}

export function Volume() {
  const volume = useSettings((s) => s.volume);
  const last = useRef(volume || 1);
  if (!canSetVolume) return null;
  const set = useSettings.getState().set;
  return (
    <div className="volume">
      <button className="icon-btn dim" aria-label={volume ? 'Выключить звук' : 'Включить звук'} onClick={() => { if (volume) last.current = volume; set({ volume: volume ? 0 : last.current }); }}><Icon name={volume ? 'volume' : 'mute'} size={22} /></button>
      <Slider value={volume} label="Громкость" onChange={(v) => set({ volume: v })} />
    </div>
  );
}

export function PlayPause({ size = 24, className = 'icon-btn', star }: { size?: number; className?: string; star?: boolean }) {
  const playing = usePlayer((s) => s.playing);
  return <button className={className} aria-label={playing ? 'Пауза' : 'Слушать'} onClick={(e) => { e.stopPropagation(); usePlayer.getState().toggle(); }}>{star ? <Star on={playing} size={size} /> : <Icon name={playing ? 'pause' : 'play'} size={size} />}</button>;
}

const ShuffleBtn = () => { const on = usePlayer((s) => Boolean(s.original)); return <button className={`icon-btn mode ${on ? 'on' : ''}`} aria-pressed={on} aria-label="Перемешивание" title="Перемешивание" onClick={() => usePlayer.getState().toggleShuffle()}><Icon name="shuffle" /></button>; };
const RepeatBtn = () => {
  const r = usePlayer((s) => s.repeat);
  const label = { off: 'Повтор выключен', all: 'Повтор всей очереди', one: 'Повтор одного нашида' }[r];
  return <button className={`icon-btn mode ${r !== 'off' ? 'on' : ''}`} aria-label={label} title={label} onClick={() => usePlayer.getState().cycleRepeat()}><Icon name="repeat" />{r === 'one' && <em>1</em>}</button>;
};

function MiniTime() {
  const { now, duration } = useClock();
  return <><small>{time(now)}</small><Scrubber /><small>{time(duration)}</small></>;
}

/** Нижняя панель: нажатие открывает плеер, полоса внизу перематывает. */
export function MiniPlayer() {
  const track = useCurrent();
  if (!track) return null;
  const { next, prev } = usePlayer.getState();
  const open = () => useUi.getState().setPlayer(true);
  return (
    <div className="mini" role="region" aria-label="Мини-плеер" onClick={(e) => { if (!(e.target as Element).closest('button, input, .scrub')) open(); }}>
      <button className="mini-main" onClick={open} aria-label={`Открыть плеер: ${track.title}, ${track.artist}`}>
        <TrackCover key={track.id} track={track} />
        <span className="names" key={`n${track.id}`}><b>{track.title}</b><span>{track.artist}</span></span>
      </button>
      <div className="mini-ctl">
        <span className="wide"><RepeatBtn /></span>
        <button className="icon-btn" aria-label="Предыдущий нашид" onClick={prev}><Icon name="prev" size={24} /></button>
        <PlayPause size={30} />
        <button className="icon-btn" aria-label="Следующий нашид" onClick={next}><Icon name="next" size={24} /></button>
        <span className="wide"><ShuffleBtn /></span>
      </div>
      <div className="mini-time"><MiniTime /></div>
      <span className="wide end"><FavButton id={track.id} size={21} /><Volume /></span>
    </div>
  );
}

function Queue() {
  const { queue, index, context } = usePlayer();
  const tracks = useLibrary((s) => s.tracks);
  const p = usePlayer.getState();
  const upcoming = queue.slice(index + 1, index + 101);
  const more = queue.length - index - 1 - upcoming.length;
  const played = queue.slice(Math.max(0, index - 20), index);
  const row = (id: string, i: number, extra?: ReactNode) => {
    const track = tracks[id];
    return track && (
      <div className={`row ${i < index ? 'past' : ''}`}>
        <button className="row-main" onClick={() => p.jump(i)} aria-label={`Слушать: ${track.title}`}><span className="thumb"><TrackCover track={track} /></span><span className="names"><b>{track.title}</b><span>{track.artist}</span></span></button>{extra}
      </div>
    );
  };
  return (
    <div className="queue" id="queue">
      {played.length > 0 && <details><summary>Уже прозвучало: {played.length}</summary>{played.map((q, i) => <div key={q.uid}>{row(q.id, index - played.length + i)}</div>)}</details>}
      <header><div><h3>Далее</h3>{context && <p>{context}</p>}</div>{upcoming.length > 0 && <button className="link" onClick={p.clearUpcoming}>Очистить</button>}</header>
      {upcoming.length ? (
        <Sortable items={upcoming} keyOf={(q) => q.uid} nameOf={(q) => tracks[q.id]?.title ?? ''} onMove={(a, b) => p.move(index + 1 + a, index + 1 + b)}
          render={(q, i, handle) => row(q.id, index + 1 + i, <><button className="icon-btn dim" aria-label={`Убрать «${tracks[q.id]?.title}» из очереди`} onClick={() => p.removeAt(index + 1 + i)}><Icon name="close" size={18} /></button>{handle}</>)} />
      ) : <p className="muted pad">Очередь закончилась. {useSettings.getState().autoplay ? 'Дальше заиграют другие нашиды из вашей библиотеки.' : 'Добавьте нашиды через меню «⋯».'}</p>}
      {more > 0 && <p className="muted pad">И ещё {more}</p>}
    </div>
  );
}

/** Обложка перелистывается: новая открывается поверх прежней с той стороны, куда идёт очередь. */
function Turning({ track }: { track: Track }) {
  const [pages, set] = useState([track]);
  if (pages.at(-1)!.id !== track.id) set([pages.at(-1)!, track]);
  else if (pages.at(-1) !== track) set([...pages.slice(0, -1), track]);
  const count = pages.length;
  useEffect(() => {
    if (count < 2) return;
    const id = setTimeout(() => set((p) => p.slice(-1)), 700);
    return () => clearTimeout(id);
  }, [count, track.id]);
  return <>{pages.map((t, i) => <TrackCover key={t.id} track={t} size="full" className={count > 1 ? (i ? 'page-in' : 'page-out') : ''} />)}</>;
}

/** Кнопка очереди заодно подсказывает, что прозвучит дальше. */
function NextUp() {
  const id = usePlayer((s) => s.queue[s.index + 1]?.id);
  const title = useLibrary((s) => (id ? s.tracks[id]?.title : undefined));
  return title ? <span className="clip">Далее <b>{title}</b></span> : <span>Очередь</span>;
}

export function FullPlayer() {
  const open = useUi((s) => s.playerOpen);
  const track = useCurrent();
  const playing = usePlayer((s) => s.playing);
  const context = usePlayer((s) => s.context);
  const sleepAt = usePlayer((s) => s.sleepAt);
  const [queueOpen, setQueueOpen] = useState(false);
  const [dy, setDy] = useState(0);
  const [mounted, setMounted] = useState(false);
  const art = useArt();
  const root = useRef<HTMLDivElement>(null);
  const close = () => useUi.getState().setPlayer(false);
  useBack(open, close);

  useEffect(() => {
    if (!open) return;
    setMounted(true);
    const before = document.activeElement as HTMLElement | null;
    requestAnimationFrame(() => root.current?.focus({ preventScroll: true }));
    document.documentElement.classList.add('locked');
    // Пока плеер открыт, клавиатура и экранный диктор не должны уходить на страницу под ним.
    const under = document.querySelectorAll('main, .sidebar, .dock');
    under.forEach((x) => x.toggleAttribute('inert', true));
    return () => { under.forEach((x) => x.removeAttribute('inert')); document.documentElement.classList.remove('locked'); before?.focus?.({ preventScroll: true }); };
  }, [open]);
  useEffect(() => { if (open && !track) close(); }, [open, track]);

  // До первого открытия плеер не создаём: экономит память и ускоряет запуск.
  if (!track || !(mounted || open)) return null;
  const { next, prev, setSleep } = usePlayer.getState();
  const jump = (name: string, id: string) => { close(); go(name, id); };

  // Смахивание вниз закрывает плеер
  const swipe = (e: PointerEvent) => {
    if ((e.target as Element).closest('button,input,a,.queue,.scrub') || e.pointerType === 'mouse') return;
    const y0 = e.clientY;
    let d = 0;
    const move = (ev: globalThis.PointerEvent) => setDy((d = Math.max(0, ev.clientY - y0)));
    const end = () => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
      setDy(0);
      if (d > 110) close();
    };
    addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  };
  const sleepLabel = sleepAt === 'track' ? 'до конца нашида' : sleepAt ? `до ${new Date(sleepAt).toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' })}` : '';
  const cycleSleep = () => {
    const m = 60_000;
    const left = typeof sleepAt === 'number' ? sleepAt - Date.now() : 0;
    setSleep(sleepAt === null ? Date.now() + 15 * m : sleepAt === 'track' ? null : left <= 15 * m ? Date.now() + 30 * m : left <= 30 * m ? Date.now() + 60 * m : 'track');
  };

  return (
    <div className={`full ${open ? 'open' : ''} ${queueOpen ? 'with-queue' : ''}`} ref={root} role="dialog" aria-modal="true" aria-label="Плеер" tabIndex={-1} inert={!open}
      style={dy ? { transform: `translateY(${dy}px)`, transition: 'none' } : undefined} onPointerDown={swipe} onKeyDown={(e) => { if (e.key === 'Escape' && !useUi.getState().dialog) { e.preventDefault(); close(); } }}>
      <div className="full-bg" aria-hidden="true"><BlurCover src={art} /><div className="noise" /><Weather place="player" /></div>
      <header>
        <button className="icon-btn" aria-label="Свернуть плеер" onClick={close}><Icon name="down" /></button>
        <span>{context}</span>
        <button className="icon-btn" aria-label="Действия с нашидом" onClick={(e) => openMenu(e, track.id)}><Icon name="more" /></button>
      </header>
      <div className="stage">
        <div className="deck">
          <div className={`big-art ${playing ? 'playing' : ''}`}>
            <div className="art-box">
              <div className="art-tilt"><Turning track={track} /></div>
              <span className="corner right"><button className="icon-btn" aria-label="Сменить обложку" title="Сменить обложку" onClick={() => openDialog({ kind: 'cover', target: { kind: 'tracks', ids: [track.id] } })}><Icon name="image" size={21} /></button></span>
            </div>
          </div>
          <div className="title-line"><div key={track.id}><h2>{track.title}</h2><button onClick={() => jump('artist', track.artist)}>{track.artist}</button></div><FavButton id={track.id} size={26} /></div>
          <Seek track={track} open={open} />
          <div className="transport">
            <RepeatBtn />
            <button className="icon-btn" aria-label="Предыдущий нашид" onClick={prev}><Icon name="prev" size={30} /></button>
            <PlayPause size={34} className="icon-btn main" star />
            <button className="icon-btn" aria-label="Следующий нашид" onClick={next}><Icon name="next" size={30} /></button>
            <ShuffleBtn />
          </div>
          <Volume />
          <div className="tools">
            <button className={`tool ${sleepAt ? 'on' : ''}`} onClick={cycleSleep} aria-label={`Таймер сна ${sleepLabel || 'выключен'}`}><Icon name="moon" size={20} /><span>{sleepLabel || 'Таймер сна'}</span></button>
            <button className={`tool queue-btn ${queueOpen ? 'on' : ''}`} aria-label="Очередь" aria-expanded={queueOpen} onClick={() => setQueueOpen(!queueOpen)}><Icon name="queue" size={20} /><NextUp /></button>
          </div>
        </div>
        <div className="side">
          <button className="now" onClick={() => setQueueOpen(false)} aria-label="Вернуться к обложке"><TrackCover track={track} /><span className="names"><b>{track.title}</b><span>{track.artist}</span></span><Bars paused={!playing} /></button>
          <Queue />
        </div>
      </div>
    </div>
  );
}
