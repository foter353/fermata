import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { time } from '../lib/text';
import { sourceLabel } from '../providers';
import { go } from '../router';
import { canSetVolume, useCurrent, usePlayer, useProgress } from '../stores/player';
import { useSettings } from '../stores/settings';
import { useUi } from '../stores/ui';
import { useWave } from '../lib/wave';
import type { Track } from '../types';
import { BlurCover, useArt } from './Ambience';
import { Cover } from './Cover';
import { Icon } from './Icon';
import { Sortable } from './Sortable';
import { Bars, DownloadButton, FavButton, openMenu } from './TrackRow';
import { Waveform } from './Waveform';

function Slider({ value, max, onInput, onCommit, label, text }: { value: number; max: number; onInput?: (v: number) => void; onCommit?: (v: number) => void; label: string; text?: string }) {
  const [held, setHeld] = useState<number | null>(null);
  const v = held ?? value;
  const commit = () => { if (held !== null) { onCommit?.(held); setHeld(null); } };
  return (
    <input type="range" className="slider" min={0} max={max || 1} step="any" value={Math.min(v, max || 1)} aria-label={label} aria-valuetext={text}
      style={{ '--p': `${(Math.min(v, max) / (max || 1)) * 100}%` } as CSSProperties}
      onChange={(e) => { const n = Number(e.target.value); if (onCommit) setHeld(n); onInput?.(n); }}
      onPointerUp={commit} onKeyUp={commit} onBlur={commit} />
  );
}

function Seek({ track, open, onBeat }: { track: Track; open: boolean; onBeat: (v: number) => void }) {
  const { position, duration } = useProgress();
  const playing = usePlayer((s) => s.playing && !s.loading);
  const src = usePlayer((s) => s.src);
  const wave = useWave(track, src, open);
  const [drag, setDrag] = useState<number | null>(null);
  const p = drag ?? position;
  return (
    <div className="seek">
      <span>{time(p)}</span>
      <div className="wave"><Waveform wave={wave} position={p} duration={duration} playing={open && playing && drag === null} onBeat={onBeat} />
        <Slider value={position} max={duration} label="Позиция" text={`${time(p)} из ${time(duration)}`} onInput={setDrag} onCommit={(v) => { usePlayer.getState().seek(v); setDrag(null); }} /></div>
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
      <Slider value={volume} max={1} label="Громкость" text={`${Math.round(volume * 100)}%`} onInput={(v) => set({ volume: v })} />
    </div>
  );
}

export function PlayPause({ size = 24, className = 'icon-btn' }: { size?: number; className?: string }) {
  const { playing, loading } = usePlayer();
  return (
    <button className={`${className} ${loading && playing ? 'busy' : ''}`} aria-label={playing ? 'Пауза' : 'Слушать'} onClick={(e) => { e.stopPropagation(); usePlayer.getState().toggle(); }}>
      <Icon name={playing ? 'pause' : 'play'} size={size} />
    </button>
  );
}

const ShuffleBtn = () => { const on = usePlayer((s) => Boolean(s.original)); return <button className={`icon-btn mode ${on ? 'on' : ''}`} aria-pressed={on} aria-label="Перемешивание" title="Перемешивание" onClick={() => usePlayer.getState().toggleShuffle()}><Icon name="shuffle" /></button>; };
const RepeatBtn = () => {
  const r = usePlayer((s) => s.repeat);
  const label = { off: 'Повтор выключен', all: 'Повтор всей очереди', one: 'Повтор одной песни' }[r];
  return <button className={`icon-btn mode ${r !== 'off' ? 'on' : ''}`} aria-label={label} title={label} onClick={() => usePlayer.getState().cycleRepeat()}><Icon name="repeat" />{r === 'one' && <em>1</em>}</button>;
};

export function MiniPlayer() {
  const track = useCurrent();
  const { position, duration } = useProgress();
  const open = () => useUi.getState().setPlayer(true);
  if (!track) return null;
  const { next, prev } = usePlayer.getState();
  return (
    <div className="mini" role="region" aria-label="Мини-плеер">
      <i className="mini-fill" style={{ transform: `translateX(${duration ? (position / duration) * 100 - 100 : -100}%)` }} />
      <button className="mini-main" onClick={open} aria-label={`Открыть плеер: ${track.title}, ${track.artist}`}>
        <Cover key={track.id} src={track.artwork} coverId={track.coverId} seed={track.album ?? track.title} round eager />
        <span className="names" key={`n${track.id}`}><b>{track.title}</b><span>{track.artist}</span></span>
      </button>
      <span className="wide"><FavButton track={track} size={21} /></span>
      <div className="mini-ctl">
        <span className="wide"><RepeatBtn /></span>
        <button className="icon-btn" aria-label="Предыдущий трек" onClick={prev}><Icon name="prev" size={24} /></button>
        <PlayPause size={30} />
        <button className="icon-btn" aria-label="Следующий трек" onClick={next}><Icon name="next" size={24} /></button>
        <span className="wide"><ShuffleBtn /></span>
      </div>
      <span className="wide end"><small>{time(position)} / {time(duration)}</small><Volume /></span>
    </div>
  );
}

function Queue() {
  const { queue, index, context } = usePlayer();
  const p = usePlayer.getState();
  const upcoming = queue.slice(index + 1);
  const played = queue.slice(Math.max(0, index - 20), index);
  const row = (track: Track, i: number, extra?: React.ReactNode) => (
    <div className={`row ${i < index ? 'past' : ''}`}>
      <button className="row-main" onClick={() => p.jump(i)} aria-label={`Слушать: ${track.title}`}>
        <span className="thumb"><Cover src={track.artwork} coverId={track.coverId} seed={track.album ?? track.title} /></span>
        <span className="names"><b>{track.title}</b><span>{track.artist}</span></span>
      </button>{extra}
    </div>
  );
  return (
    <div className="queue" id="queue">
      {played.length > 0 && <details><summary>Уже прослушано: {played.length}</summary>{played.map((q, i) => <div key={q.uid}>{row(q.track, index - played.length + i)}</div>)}</details>}
      <header><div><h3>Далее</h3>{context && <p>{context}</p>}</div>{upcoming.length > 0 && <button className="link" onClick={p.clearUpcoming}>Очистить</button>}</header>
      {upcoming.length ? (
        <Sortable items={upcoming} keyOf={(q) => q.uid} nameOf={(q) => q.track.title} onMove={(a, b) => p.move(index + 1 + a, index + 1 + b)}
          render={(q, i, handle) => row(q.track, index + 1 + i, <><button className="icon-btn dim" aria-label={`Убрать «${q.track.title}» из очереди`} onClick={() => p.removeAt(index + 1 + i)}><Icon name="close" size={18} /></button>{handle}</>)} />
      ) : <p className="muted pad">Очередь закончилась. {useSettings.getState().autoplay ? 'После этого трека включится похожая музыка.' : 'Добавьте треки через меню «⋯».'}</p>}
    </div>
  );
}

export function FullPlayer() {
  const open = useUi((s) => s.playerOpen);
  const track = useCurrent();
  const playing = usePlayer((s) => s.playing);
  const context = usePlayer((s) => s.context);
  const sleepAt = usePlayer((s) => s.sleepAt);
  const [queueOpen, setQueueOpen] = useState(false);
  const [dy, setDy] = useState(0);
  const art = useArt();
  const halo = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const close = () => useUi.getState().setPlayer(false);

  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    root.current?.focus();
    document.documentElement.classList.add('locked');
    return () => { document.documentElement.classList.remove('locked'); before?.focus?.(); };
  }, [open]);
  useEffect(() => { if (open && !track) close(); }, [open, track]);

  if (!track) return null;
  const { next, prev, setSleep } = usePlayer.getState();
  const jump = (name: string, id?: string) => { if (!id) return; close(); go(name, id); };

  // Смахивание вниз закрывает плеер
  const swipe = (e: PointerEvent) => {
    if ((e.target as Element).closest('button,input,a,.queue') || e.pointerType === 'mouse') return;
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
  const local = track.source === 'local';
  const sleepLabel = sleepAt === 'track' ? 'до конца трека' : sleepAt ? `до ${new Date(sleepAt).toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' })}` : '';
  const cycleSleep = () => {
    const m = 60_000;
    const left = typeof sleepAt === 'number' ? sleepAt - Date.now() : 0;
    setSleep(sleepAt === null ? Date.now() + 15 * m : sleepAt === 'track' ? null : left <= 15 * m ? Date.now() + 30 * m : left <= 30 * m ? Date.now() + 60 * m : 'track');
  };

  return (
    <div className={`full ${open ? 'open' : ''} ${queueOpen ? 'with-queue' : ''}`} ref={root} role="dialog" aria-modal="true" aria-label="Плеер" tabIndex={-1} inert={!open}
      style={dy ? { transform: `translateY(${dy}px)`, transition: 'none' } : undefined} onPointerDown={swipe} onKeyDown={(e) => e.key === 'Escape' && !useUi.getState().dialog && close()}>
      <div className="full-bg" aria-hidden="true"><BlurCover src={art} /><div className="noise" /></div>
      <header>
        <button className="icon-btn" aria-label="Свернуть плеер" onClick={close}><Icon name="down" /></button>
        <span>{context}</span>
        <button className="icon-btn" aria-label="Действия с треком" onClick={(e) => openMenu(e, track)}><Icon name="more" /></button>
      </header>
      <div className="stage">
        <div className="deck">
          <div className={`big-art ${playing ? 'playing' : ''}`}>
            <div className="art-box">
              <div className="halo" ref={halo}>{art && <img key={art} src={art} alt="" />}</div>
              <Cover key={track.id} src={track.artwork} coverId={track.coverId} seed={track.album ?? track.title} eager />
              <span className="corner left"><FavButton track={track} size={22} /></span>
              <span className="corner right"><DownloadButton track={track} /></span>
            </div>
          </div>
          <div className="title-line" key={`t${track.id}`}>
            <h2>{track.title}</h2>
            {local ? <button onClick={() => jump('my-artist', track.artist)}>{track.artist}</button> : <button disabled={!track.artistId} onClick={() => jump('artist', track.artistId)}>{track.artist}</button>}
            {track.playback === 'preview' && !track.file && <p className="preview-note">Фрагмент 30 секунд. {track.externalUrl && <a href={track.externalUrl} target="_blank" rel="noreferrer">Целиком в {sourceLabel(track.source)}</a>}</p>}
          </div>
          <Seek track={track} open={open} onBeat={(v) => { if (halo.current) halo.current.style.transform = `scale(${1 + v * 0.09})`; }} />
          <div className="transport">
            <RepeatBtn />
            <button className="icon-btn" aria-label="Предыдущий трек" onClick={prev}><Icon name="prev" size={34} /></button>
            <PlayPause size={48} className="icon-btn main" />
            <button className="icon-btn" aria-label="Следующий трек" onClick={next}><Icon name="next" size={34} /></button>
            <ShuffleBtn />
          </div>
          <Volume />
          <div className="tools">
            <button className={`tool ${sleepAt ? 'on' : ''}`} onClick={cycleSleep} aria-label={`Таймер сна ${sleepLabel || 'выключен'}`}><Icon name="moon" size={20} /><span>{sleepLabel || 'Таймер сна'}</span></button>
            <button className={`tool queue-btn ${queueOpen ? 'on' : ''}`} aria-expanded={queueOpen} onClick={() => setQueueOpen(!queueOpen)}><Icon name="queue" size={20} /><span>Очередь</span></button>
          </div>
        </div>
        <div className="side">
          <button className="now" onClick={() => setQueueOpen(false)} aria-label="Вернуться к обложке"><Cover src={track.artwork} coverId={track.coverId} seed={track.album ?? track.title} /><span className="names"><b>{track.title}</b><span>{track.artist}</span></span><Bars paused={!playing} /></button>
          <Queue />
        </div>
      </div>
    </div>
  );
}
