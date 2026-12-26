import { useRef, type ReactNode } from 'react';
import type { Async } from '../lib/hooks';
import { sourceLabel } from '../providers';
import { go, href } from '../router';
import { useCurrent, usePlayer } from '../stores/player';
import type { Album, Artist, Track } from '../types';
import { Cover } from './Cover';
import { Icon, type IconName } from './Icon';
import { Bars, DownloadButton, openMenu, TrackRow } from './TrackRow';

/** `sub` — полка внутри большого раздела: заголовок мелкий и серый. */
export function Shelf({ title, note, more, sub, children }: { title: string; note?: string; more?: string; sub?: boolean; children: ReactNode }) {
  const H = sub ? 'h3' : 'h2';
  const ref = useRef<HTMLDivElement>(null);
  const move = (d: number) => ref.current?.scrollBy({ left: d * ref.current.clientWidth * 0.8, behavior: 'smooth' });
  return (
    <section className={`shelf ${sub ? 'sub' : ''}`}>
      <header>
        <div>{more ? <a href={more}><H>{title}<Icon name="right" size={16} /></H></a> : <H>{title}</H>}{note && <p>{note}</p>}</div>
        <span className="arrows"><button className="icon-btn" aria-label={`${title}: назад`} onClick={() => move(-1)}><Icon name="back" size={20} /></button><button className="icon-btn" aria-label={`${title}: вперёд`} onClick={() => move(1)}><Icon name="right" size={20} /></button></span>
      </header>
      <div className="scroller" ref={ref}>{children}</div>
    </section>
  );
}

export const AlbumCard = ({ album }: { album: Album }) => (
  <a className="card" href={href('album', album.id)}>
    <Cover src={album.artwork} seed={album.title} />
    <b>{album.title}</b><span>{album.artist}{album.year && !album.kind ? `, ${album.year}` : ''}</span>
  </a>
);
export const ArtistCard = ({ artist }: { artist: Artist }) => (
  <a className="card artist" href={href('artist', artist.id)}>
    <Cover src={artist.artwork} seed={artist.name} round />
    <b>{artist.name}</b><span>{artist.note ?? sourceLabel(artist.source)}</span>
  </a>
);
/** Обложка запускает трек, круглая кнопка в углу скачивает его, если это разрешено. */
export function TrackCard({ track, onPlay }: { track: Track; onPlay: () => void }) {
  const active = useCurrent()?.id === track.id;
  const playing = usePlayer((s) => active && s.playing);
  return (
    <div className={`card track ${active ? 'on' : ''}`} onContextMenu={(e) => openMenu(e, track)}>
      <button className="card-main" onClick={() => (active ? usePlayer.getState().toggle() : onPlay())} aria-label={`${playing ? 'Пауза' : 'Слушать'}: ${track.title}, ${track.artist}`}>
        <span className="art"><Cover src={track.artwork} coverId={track.coverId} seed={track.album ?? track.title} />{active && <span className="over"><Bars paused={!playing} /></span>}</span>
        <b>{track.title}</b><span>{track.artist}</span>
      </button>
      {(track.downloadable || track.file) && <span className="badge"><DownloadButton track={track} /></span>}
    </div>
  );
}
export const TrackShelf = ({ title, note, tracks, sub, context }: { title: string; note?: string; tracks: Track[]; sub?: boolean; context?: string }) => (
  <Shelf title={title} note={note} sub={sub}>{tracks.map((t, i) => <TrackCard key={t.id} track={t} onPlay={() => usePlayer.getState().play(tracks, i, context ?? title)} />)}</Shelf>
);
/** Столбцы по четыре трека, как в чартах. */
export const RowShelf = ({ title, note, tracks }: { title: string; note?: string; tracks: Track[] }) => (
  <Shelf title={title} note={note}>
    {Array.from({ length: Math.ceil(tracks.length / 4) }, (_, c) => (
      <div className="column" key={c}>{tracks.slice(c * 4, c * 4 + 4).map((t, i) => <TrackRow key={t.id} track={t} onPlay={() => usePlayer.getState().play(tracks, c * 4 + i, title)} />)}</div>
    ))}
  </Shelf>
);

export const Empty = ({ icon, title, text, children }: { icon: IconName; title: string; text?: ReactNode; children?: ReactNode }) => (
  <div className="empty"><Icon name={icon} size={44} /><h3>{title}</h3>{text && <p>{text}</p>}{children && <div className="btns">{children}</div>}</div>
);
export const Failed = ({ error, retry }: { error: string; retry: () => void }) => (
  <Empty icon="retry" title="Не загрузилось" text={error}><button className="btn" onClick={retry}>Повторить</button></Empty>
);
export const SkeletonRows = ({ n = 8 }: { n?: number }) => <div className="rows" role="status" aria-label="Загрузка">{Array.from({ length: n }, (_, i) => <div className="row ghost" key={i}><i /><span><i /><i /></span></div>)}</div>;
export const SkeletonShelf = ({ title, sub }: { title: string; sub?: boolean }) => (
  <section className={`shelf ${sub ? 'sub' : ''}`} role="status"><header>{sub ? <h3>{title}</h3> : <h2>{title}</h2>}</header><div className="scroller">{Array.from({ length: 7 }, (_, i) => <div className="card ghost" key={i}><i /><i /><i /></div>)}</div></section>
);
/** Полка с данными из сети: скелет, ошибка с повтором или содержимое. */
export function AsyncShelf<T>({ title, state, sub, children }: { title: string; state: Async<T>; sub?: boolean; children: (data: T) => ReactNode }) {
  if (state.loading) return <SkeletonShelf title={title} sub={sub} />;
  if (state.error) return <section className={`shelf ${sub ? 'sub' : ''}`}><header>{sub ? <h3>{title}</h3> : <h2>{title}</h2>}</header><p className="inline-error">{state.error}. <button className="link" onClick={state.retry}>Повторить</button></p></section>;
  return <>{state.data !== undefined && children(state.data)}</>;
}

export const PlayButtons = ({ tracks, context }: { tracks: Track[]; context: string }) => (
  <div className="btns">
    <button className="btn primary" disabled={!tracks.length} onClick={() => usePlayer.getState().play(tracks, 0, context)}><Icon name="play" size={18} />Слушать</button>
    <button className="btn" disabled={!tracks.length} onClick={() => usePlayer.getState().playShuffled(tracks, context)}><Icon name="shuffle" size={18} />Вперемешку</button>
  </div>
);
export const Chips = <T extends string>({ items, value, onChange, label }: { items: [T, string][]; value: T; onChange: (v: T) => void; label: string }) => (
  <div className="chips" role="group" aria-label={label}>{items.map(([v, name]) => <button key={v} aria-pressed={v === value} onClick={() => onChange(v)}>{name}</button>)}</div>
);
export const goSearch = () => { go('search'); document.getElementById('search')?.focus(); };

/** Выбор одного варианта: плитки со значком, выбранная подсвечена стеклом. */
export const Options = <T extends string>({ items, value, onChange, label }: { items: [T, string, IconName][]; value: T; onChange: (v: T) => void; label: string }) => (
  <div className="options" role="group" aria-label={label}>{items.map(([v, name, icon]) => <button key={v} aria-pressed={v === value} onClick={() => onChange(v)}><Icon name={icon} size={21} />{name}</button>)}</div>
);
