import { memo, useCallback, useLayoutEffect, useRef, type MouseEvent, type ReactNode } from 'react';
import { time } from '../lib/text';
import { useLibrary } from '../stores/library';
import { prepare, usePlayer } from '../stores/player';
import { openDialog } from '../stores/ui';
import type { Track } from '../types';
import { TrackCover } from './Cover';
import { Icon } from './Icon';
import { VirtualList } from './VirtualList';

/** Знак «звучит сейчас»: фермата, нотный знак «задержись». Пока играет музыка, она дышит. */
export const Bars = ({ paused }: { paused?: boolean }) => <svg className={`bars ${paused ? 'paused' : ''}`} viewBox="0 0 24 15" aria-hidden="true"><path d="M2.500 13.500a9.500 9.500 0 0 1 19 0" pathLength={1} /><path className="dot" d="M12 8.600l2.700 2.700-2.700 2.700-2.700-2.700z" /></svg>;

/** Палец только коснулся строки — файл уже готовится, и к моменту отпускания звук стартует без паузы. */
export const warm = (id: string) => void prepare(id).catch(() => {});

export const useActive = (id: string): [boolean, boolean] => {
  const active = usePlayer((s) => s.queue[s.index]?.id === id);
  return [active, usePlayer((s) => active && s.playing)];
};

export function FavButton({ id, size = 24 }: { id: string; size?: number }) {
  const on = useLibrary((s) => s.favorites.has(id));
  return (
    <button className={`icon-btn fav ${on ? 'on' : ''}`} aria-pressed={on} aria-label={on ? 'Убрать из любимого' : 'В любимое'} title={on ? 'Убрать из любимого' : 'В любимое'} onClick={(e) => { e.stopPropagation(); useLibrary.getState().toggleFavorite(id); }}>
      <Icon name={on ? 'heartOn' : 'heart'} size={size} />
    </button>
  );
}

export const openMenu = (e: MouseEvent, id: string, playlistId?: string) => {
  e.stopPropagation();
  e.preventDefault();
  openDialog({ kind: 'menu', id, at: { x: e.clientX, y: e.clientY }, playlistId });
};

interface Props {
  track: Track;
  onPlay: (id: string) => void;
  number?: number;
  playlistId?: string;
  handle?: ReactNode;
  /** Режим выбора: нажатие отмечает строку. */
  picked?: boolean;
  onPick?: (id: string) => void;
}

export const TrackRow = memo(function TrackRow({ track, onPlay, number, playlistId, handle, picked, onPick }: Props) {
  const [active, playing] = useActive(track.id);
  const act = () => (onPick ? onPick(track.id) : active ? usePlayer.getState().toggle() : onPlay(track.id));
  return (
    <div className={`row ${active ? 'active' : ''} ${picked ? 'picked' : ''}`} onContextMenu={(e) => !onPick && openMenu(e, track.id, playlistId)}>
      <button className="row-main" onPointerDown={() => !onPick && warm(track.id)} onClick={act} aria-pressed={onPick ? Boolean(picked) : undefined} aria-label={onPick ? track.title : `${playing ? 'Пауза' : 'Слушать'}: ${track.title}, ${track.artist}`}>
        {onPick && <span className="tick" aria-hidden="true">{picked && <Icon name="check" size={16} />}</span>}
        {number !== undefined ? <span className="num">{active ? <Bars paused={!playing} /> : number}</span> : <span className="thumb"><TrackCover track={track} />{active && <span className="over"><Bars paused={!playing} /></span>}</span>}
        <span className="names"><b>{track.title}</b><span>{track.artist}</span></span>
      </button>
      <span className="meta">{track.unplayable && <span className="tag warn" title="Этот браузер не поддерживает формат файла">Не играет</span>}<span className="dur">{track.duration ? time(track.duration) : ''}</span></span>
      {handle}
      {!onPick && <button className="icon-btn dim" aria-label={`Действия: ${track.title}`} onClick={(e) => openMenu(e, track.id, playlistId)}><Icon name="more" size={22} /></button>}
    </div>
  );
});

/** Запуск с места по id: сам список берётся в момент нажатия, поэтому строки не перерисовываются зря. */
export function usePlayFrom(tracks: Track[], context: string) {
  const live = useRef({ tracks, context });
  useLayoutEffect(() => { live.current = { tracks, context }; });
  return useCallback((id: string) => {
    const ids = live.current.tracks.map((t) => t.id);
    usePlayer.getState().play(ids, ids.indexOf(id), live.current.context);
  }, []);
}

export function TrackList({ tracks, all, context, numbered, picked, onPick, limit }: { tracks: Track[]; /** Что поставить в очередь, если показана только часть списка. */ all?: Track[]; context: string; numbered?: boolean; picked?: Set<string>; onPick?: (id: string) => void; limit?: number }) {
  const play = usePlayFrom(all ?? tracks, context);
  const row = (t: Track, i: number) => <TrackRow track={t} number={numbered ? i + 1 : undefined} picked={picked?.has(t.id)} onPick={onPick} onPlay={play} />;
  const list = limit ? tracks.slice(0, limit) : tracks;
  if (list.length < 60) return <div className="rows" role="list">{list.map((t, i) => <div role="listitem" key={t.id}>{row(t, i)}</div>)}</div>;
  return <VirtualList items={list} row={4} keyOf={(t) => t.id} render={row} />;
}
