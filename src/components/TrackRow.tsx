import { memo, type MouseEvent, type ReactNode } from 'react';
import { time } from '../lib/text';
import { sourceLabel } from '../providers';
import { useDownloads } from '../stores/downloads';
import { useLibrary } from '../stores/library';
import { useCurrent, usePlayer } from '../stores/player';
import { useUi } from '../stores/ui';
import type { Track } from '../types';
import { Cover } from './Cover';
import { Icon } from './Icon';

export const Bars = ({ paused }: { paused?: boolean }) => <span className={`bars ${paused ? 'paused' : ''}`} aria-hidden="true"><i /><i /><i /></span>;

const ring = 2 * Math.PI * 9;

/** Одна кнопка на все состояния загрузки: скачать → прогресс и отмена → готово. */
export function DownloadButton({ track, big }: { track: Track; big?: boolean }) {
  const job = useDownloads((s) => s.jobs[track.id]);
  const saved = useLibrary((s) => s.tracks[track.id]?.file);
  const { start, cancel } = useDownloads.getState();
  const size = big ? 26 : 22;
  if (track.origin === 'imported') return null;
  if (saved) return <span className="icon-btn done" title="Доступен офлайн"><Icon name="check" size={size} /><span className="sr">Скачано</span></span>;
  if (job && job.status !== 'error') {
    const part = job.total ? job.received / job.total : 0;
    return (
      <button className="icon-btn accent" onClick={(e) => { e.stopPropagation(); cancel(track.id); }} aria-label={`Отменить загрузку «${track.title}»`} title="Отменить загрузку">
        <svg width={size + 2} height={size + 2} viewBox="0 0 24 24" className={part ? '' : 'spin'} aria-hidden="true">
          <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity=".25" strokeWidth="2.4" />
          <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeDasharray={ring} strokeDashoffset={ring * (1 - (part || 0.25))} transform="rotate(-90 12 12)" />
          <rect x="9.200" y="9.200" width="5.600" height="5.600" rx="1.200" fill="currentColor" />
        </svg>
      </button>
    );
  }
  if (!track.downloadable) {
    return track.externalUrl && !track.file ? (
      <a className="icon-btn dim" href={track.externalUrl} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} aria-label={`Открыть «${track.title}» в ${sourceLabel(track.source)}`} title={`Открыть в ${sourceLabel(track.source)}`}><Icon name="external" size={size - 2} /></a>
    ) : null;
  }
  return <button className="icon-btn accent" onClick={(e) => { e.stopPropagation(); start(track); }} aria-label={`Скачать «${track.title}»`} title="Скачать"><Icon name={job ? 'retry' : 'download'} size={size} /></button>;
}

export function FavButton({ track, size = 24 }: { track: Track; size?: number }) {
  const on = useLibrary((s) => s.favorites.has(track.id));
  return (
    <button className={`icon-btn fav ${on ? 'on' : ''}`} aria-pressed={on} aria-label={on ? 'Убрать из любимого' : 'В любимое'} title={on ? 'Убрать из любимого' : 'В любимое'}
      onClick={(e) => { e.stopPropagation(); void useLibrary.getState().toggleFavorite(track); }}>
      <Icon name={on ? 'heartOn' : 'heart'} size={size} />
    </button>
  );
}

export const openMenu = (e: MouseEvent, track: Track, extra?: { playlistId?: string; index?: number }) => {
  e.stopPropagation();
  e.preventDefault();
  useUi.getState().open({ kind: 'menu', track, at: { x: e.clientX, y: e.clientY }, ...extra });
};

interface Props {
  track: Track;
  onPlay: () => void;
  number?: number;
  /** Подпись вместо исполнителя. */
  sub?: ReactNode;
  /** Замена кнопки загрузки. */
  action?: ReactNode;
  playlistId?: string;
  handle?: ReactNode;
}

export const TrackRow = memo(function TrackRow({ track: given, onPlay, number, sub, action, playlistId, handle }: Props) {
  const saved = useLibrary((s) => s.tracks[given.id]);
  const track = saved ?? given;
  const active = useCurrent()?.id === track.id;
  const playing = usePlayer((s) => active && s.playing);
  return (
    <div className={`row ${active ? 'active' : ''}`} onContextMenu={(e) => openMenu(e, track, { playlistId })}>
      <button className="row-main" onClick={() => (active ? usePlayer.getState().toggle() : onPlay())} aria-label={`${playing ? 'Пауза' : 'Слушать'}: ${track.title}, ${track.artist}`}>
        {number !== undefined ? <span className="num">{active ? <Bars paused={!playing} /> : number}</span> : (
          <span className="thumb"><Cover src={track.artwork} coverId={track.coverId} seed={track.album ?? track.title} />{active && <span className="over"><Bars paused={!playing} /></span>}</span>
        )}
        <span className="names"><b>{track.title}</b><span>{sub ?? track.artist}</span></span>
      </button>
      <span className="meta">
        {track.origin === 'imported' && <span className="tag">Импортировано</span>}
        {track.unplayable && <span className="tag warn" title="Этот браузер не поддерживает формат файла">Не поддерживается</span>}
        {track.playback === 'preview' && !track.file ? <span className="tag" title={`Официальный фрагмент 30 секунд. Полная длительность ${time(track.duration)}`}>30 сек</span> : null}
        <span className="dur">{track.duration ? time(track.duration) : ''}</span>
      </span>
      {action ?? <DownloadButton track={track} />}
      {handle}
      <button className="icon-btn dim" aria-label={`Действия: ${track.title}`} onClick={(e) => openMenu(e, track, { playlistId })}><Icon name="more" size={22} /></button>
    </div>
  );
});

export function TrackList({ tracks, context, numbered, limit }: { tracks: Track[]; context: string; numbered?: boolean; limit?: number }) {
  return (
    <div className="rows">
      {tracks.slice(0, limit).map((t, i) => <TrackRow key={t.id} track={t} number={numbered ? i + 1 : undefined} onPlay={() => usePlayer.getState().play(tracks, i, context)} />)}
    </div>
  );
}
