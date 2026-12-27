import { useEffect, useRef, useState, type ReactNode } from 'react';
import { songs } from '../lib/text';
import { useCatalog, type Artist } from '../lib/catalog';
import { href } from '../router';
import { usePlayer } from '../stores/player';
import type { Album, Playlist, Track } from '../types';
import { useLibrary } from '../stores/library';
import { Mosaic, Strip, TrackCover } from './Cover';
import { Drawing } from './Drawing';
import { Icon, type IconName } from './Icon';
import { Bars, openMenu, useActive, warm } from './TrackRow';

const ids = (l: Track[]) => l.map((t) => t.id);

export function Shelf({ title, note, more, children }: { title: string; note?: string; more?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  // Стрелки нужны, только когда есть что листать, и гаснут у края.
  const [can, setCan] = useState({ back: false, next: false });
  useEffect(() => {
    const el = ref.current!;
    const look = () => {
      const back = el.scrollLeft > 4;
      const next = el.scrollLeft < el.scrollWidth - el.clientWidth - 4;
      setCan((c) => (c.back === back && c.next === next ? c : { back, next }));
    };
    look();
    el.addEventListener('scroll', look, { passive: true });
    const watch = new ResizeObserver(look);
    watch.observe(el);
    return () => { el.removeEventListener('scroll', look); watch.disconnect(); };
  }, [children]);
  const move = (d: number) => ref.current?.scrollBy({ left: d * ref.current.clientWidth * 0.8, behavior: 'smooth' });
  return (
    <section className="shelf">
      <header>
        <div>{more ? <a href={more}><h2>{title}<Icon name="right" size={18} /></h2></a> : <h2>{title}</h2>}{note && <p>{note}</p>}</div>
        {(can.back || can.next) && <span className="arrows"><button className="icon-btn" disabled={!can.back} aria-label={`${title}: назад`} onClick={() => move(-1)}><Icon name="back" size={20} /></button><button className="icon-btn" disabled={!can.next} aria-label={`${title}: вперёд`} onClick={() => move(1)}><Icon name="right" size={20} /></button></span>}
      </header>
      <div className="scroller" ref={ref}>{children}</div>
    </section>
  );
}

/** Альбом — конверт с пластинкой. Когда он звучит, пластинка выезжает. */
export function AlbumCard({ album }: { album: Album }) {
  const list = useCatalog().inAlbum(album.id);
  const on = usePlayer((s) => s.playing && list.some((t) => t.id === s.queue[s.index]?.id));
  return <a className={`card sleeve ${on ? 'on' : ''}`} href={href('album', album.id)}><span className="art"><i className="disc" /><Mosaic coverId={album.coverId} tracks={list} seed={album.title} size="full" /></span><b>{album.title}</b><span>{album.artist || songs(list.length)}</span></a>;
}
/** Имена исполнителей одним абзацем, как посвящение на развороте. */
export const Names = ({ artists }: { artists: Artist[] }) => <p className="names-run">{artists.map((a, i) => <span key={a.name}><a href={href('artist', a.name)}>{a.name}</a><span className="tail"><sup>{a.tracks.length}</sup>{i < artists.length - 1 && <i aria-hidden="true" />}</span>{' '}</span>)}</p>;
export function PlaylistStrip({ playlist }: { playlist: Playlist }) {
  const tracks = useLibrary((s) => s.tracks);
  return <a className="strip" href={href('playlist', playlist.id)}><Strip coverId={playlist.coverId} tracks={playlist.trackIds.slice(0, 40).flatMap((id) => tracks[id] ?? [])} seed={playlist.name} /><b>{playlist.name}</b><span>{songs(playlist.trackIds.length)}</span></a>;
}
export function TrackCard({ track, onPlay }: { track: Track; onPlay: () => void }) {
  const [active, playing] = useActive(track.id);
  return (
    <button className={`card ${active ? 'on' : ''}`} onPointerDown={() => warm(track.id)} onContextMenu={(e) => openMenu(e, track.id)} onClick={() => (active ? usePlayer.getState().toggle() : onPlay())} aria-label={`${playing ? 'Пауза' : 'Слушать'}: ${track.title}, ${track.artist}`}>
      <span className="art"><TrackCover track={track} size="full" />{active && <span className="over"><Bars paused={!playing} /></span>}</span>
      <b>{track.title}</b><span>{track.artist}</span>
    </button>
  );
}
export const TrackShelf = ({ title, note, tracks, more }: { title: string; note?: string; tracks: Track[]; more?: string }) => (
  <Shelf title={title} note={note} more={more}>{tracks.map((t, i) => <TrackCard key={t.id} track={t} onPlay={() => usePlayer.getState().play(ids(tracks), i, title)} />)}</Shelf>
);

export const Empty = ({ icon, title, text, children }: { icon: IconName; title: string; text?: ReactNode; children?: ReactNode }) => (
  <div className="empty"><Drawing icon={icon} /><h3>{title}</h3>{text && <p>{text}</p>}{children && <div className="btns">{children}</div>}</div>
);
/** Главная кнопка приложения: восьмиконечная звезда. При запуске она поворачивается на полшага. */
export const Star = ({ on, size = 26 }: { on: boolean; size?: number }) => <span className={`star ${on ? 'on' : ''}`}><Icon name={on ? 'pause' : 'play'} size={size} /></span>;

export function PlayButtons({ tracks, context }: { tracks: Track[]; context: string }) {
  const mine = usePlayer((s) => s.context === context && tracks.some((t) => t.id === s.queue[s.index]?.id));
  const on = usePlayer((s) => s.playing) && mine;
  return (
    <div className="btns play-btns">
      <button className="play-all" disabled={!tracks.length} onPointerDown={() => tracks[0] && warm(tracks[0].id)} onClick={() => (mine ? usePlayer.getState().toggle() : usePlayer.getState().play(ids(tracks), 0, context))}><Star on={on} />{on ? 'Пауза' : 'Слушать'}</button>
      <button className="btn" disabled={!tracks.length} onClick={() => usePlayer.getState().playShuffled(ids(tracks), context)}><Icon name="shuffle" size={18} />Вперемешку</button>
    </div>
  );
}
export const Chips = <T extends string>({ items, value, onChange, label }: { items: [T, string][]; value: T; onChange: (v: T) => void; label: string }) => (
  <div className="chips" role="group" aria-label={label}>{items.map(([v, name]) => <button key={v} aria-pressed={v === value} onClick={() => onChange(v)}>{name}</button>)}</div>
);
/** Выбор одного варианта: плитки со значком, выбранная подсвечена. */
export const Options = <T extends string>({ items, value, onChange, label }: { items: [T, string, IconName][]; value: T; onChange: (v: T) => void; label: string }) => (
  <div className="options" role="group" aria-label={label}>{items.map(([v, name, icon]) => <button key={v} aria-pressed={v === value} onClick={() => onChange(v)}><Icon name={icon} size={21} />{name}</button>)}</div>
);
export const Row = ({ title, text, children }: { title: string; text?: ReactNode; children?: ReactNode }) => <div className="set"><div><b>{title}</b>{text && <p>{text}</p>}</div>{children}</div>;
export const Toggle = ({ title, text, value, onChange, id }: { title: string; text?: string; value: boolean; onChange: (v: boolean) => void; id: string }) => (
  <label className="set" htmlFor={id}><div><b>{title}</b>{text && <p>{text}</p>}</div><input id={id} type="checkbox" role="switch" className="switch" checked={value} onChange={(e) => onChange(e.target.checked)} /></label>
);
