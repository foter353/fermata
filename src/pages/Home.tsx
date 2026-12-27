import { useMemo } from 'react';
import { AlbumCard, Names, PlaylistStrip, Shelf, Star, TrackCard, TrackShelf } from '../components/bits';
import { TrackCover } from '../components/Cover';
import { askRemove } from '../components/Dialogs';
import { Band, Skyline, Word } from '../components/Drawing';
import { Icon } from '../components/Icon';
import { useActive, usePlayFrom, warm, Bars } from '../components/TrackRow';
import { useCatalog } from '../lib/catalog';
import { songs, span } from '../lib/text';
import { href } from '../router';
import { useLibrary } from '../stores/library';
import { useCurrent, usePlayer } from '../stores/player';
import { useSettings } from '../stores/settings';
import { openDialog } from '../stores/ui';
import type { Track } from '../types';

const WAVE = 'Моя волна';

/** Случайный порядок, в котором любимое и ещё не слышанное встречается раньше. */
function mix(tracks: Track[]) {
  const { favorites, plays } = useLibrary.getState();
  const weight = (t: Track) => Math.random() * (favorites.has(t.id) ? 1.6 : 1) * (plays[t.id] ? 1 : 1.25);
  return tracks.filter((t) => !t.unplayable).map((t) => ({ t, w: weight(t) })).sort((a, b) => b.w - a.w).map((x) => x.t);
}

/** Приветствие: каллиграфия и имя. */
function Salam() {
  const name = useSettings((s) => s.name);
  return <header className="salam"><Word name="salam" /><h1>Ас-саляму алейкум{name && `, ${name}`}</h1></header>;
}

/** Разворот: одна большая обложка во весь край и название крупным шрифтом. */
function Lead({ track, note, queue }: { track: Track; note: string; queue: Track[] }) {
  const [active, playing] = useActive(track.id);
  const start = usePlayFrom(queue, note);
  const act = () => (active ? usePlayer.getState().toggle() : start(track.id));
  const label = `${playing ? 'Пауза' : 'Слушать'}: ${track.title}, ${track.artist}`;
  return (
    <section className="lead">
      <button className="lead-art" onPointerDown={() => warm(track.id)} onClick={act} aria-label={label} tabIndex={-1}><TrackCover key={track.id} track={track} size="full" /></button>
      <div className="lead-text" key={track.id}>
        <p>{playing ? 'Сейчас звучит' : note}</p>
        <h2>{track.title}</h2>
        <a href={href('artist', track.artist)}>{track.artist}</a>
      </div>
      <button className="lead-play" onPointerDown={() => warm(track.id)} onClick={act} aria-label={label}><Star on={playing} size={30} /></button>
    </section>
  );
}

/** «Моя волна»: вся библиотека вперемешку, любимое и редкое чаще. */
function Wave({ tracks }: { tracks: Track[] }) {
  const on = usePlayer((s) => s.context === WAVE && s.index >= 0);
  const playing = usePlayer((s) => s.playing) && on;
  const pool = useMemo(() => mix(tracks), [tracks]);
  const start = () => (on ? usePlayer.getState().toggle() : usePlayer.getState().play(pool.map((t) => t.id), 0, WAVE));
  return (
    <button className={`wave-row ${playing ? 'on' : ''}`} onClick={start} disabled={!pool.length} aria-label={playing ? 'Моя волна: пауза' : 'Включить мою волну'}>
      <svg viewBox="0 0 800 60" preserveAspectRatio="none" aria-hidden="true"><path d="M0 30Q50 8 100 30T200 30T300 30T400 30T500 30T600 30T700 30T800 30" /></svg>
      <span><b>{WAVE}</b><small>{playing ? 'Играет вся библиотека' : 'Вся библиотека вперемешку'}</small></span>
      <span className="wave-covers">{pool.slice(0, 3).map((t) => <TrackCover key={t.id} track={t} />)}</span>
      <Icon name={playing ? 'pause' : 'play'} size={26} />
    </button>
  );
}

/** Две закладки: что слушали и что полюбили. */
function Pair({ recent }: { recent: Track[] }) {
  const favorites = useLibrary((s) => s.favorites);
  const tracks = useLibrary((s) => s.tracks);
  const loved = [...favorites].reverse().flatMap((id) => tracks[id] ?? [])[0];
  return (
    <nav className="pair" aria-label="История и любимое">
      <a href={href('library', 'history')}>{recent[0] && <TrackCover track={recent[0]} />}<span><b>История</b><small>{recent.length ? 'Что вы слушали' : 'Пока пусто'}</small></span></a>
      <a href={href('library', 'favorites')}>{loved && <TrackCover track={loved} className="starred" />}<span><b>Любимое</b><small>{favorites.size ? songs(favorites.size) : 'Пока пусто'}</small></span></a>
    </nav>
  );
}

/** Недавно добавленное — контактный лист: один кадр крупный, остальные мелкие. */
function Fresh({ tracks }: { tracks: Track[] }) {
  const title = 'Недавно добавленное';
  if (tracks.length < 6) return <TrackShelf title={title} tracks={tracks} more={href('library', 'recent')} />;
  const ids = tracks.map((t) => t.id);
  return (
    <section className="fresh">
      <header><h2>{title}</h2><a className="link" href={href('library', 'recent')}>Все</a></header>
      <div>{tracks.slice(0, 9).map((t, i) => <TrackCard key={t.id} track={t} onPlay={() => usePlayer.getState().play(ids, i, title)} />)}</div>
    </section>
  );
}

/** Чаще всего: нумерованный список с крупными цифрами. */
function Often({ tracks }: { tracks: Track[] }) {
  const title = 'Чаще всего';
  const play = usePlayFrom(tracks, title);
  return (
    <section className="often"><header><h2>{title}</h2></header>
      <ol>{tracks.slice(0, 5).map((t) => <OftenRow key={t.id} track={t} onPlay={play} />)}</ol>
    </section>
  );
}
function OftenRow({ track, onPlay }: { track: Track; onPlay: (id: string) => void }) {
  const [active, playing] = useActive(track.id);
  return <li className={active ? 'on' : ''}><button onPointerDown={() => warm(track.id)} onClick={() => (active ? usePlayer.getState().toggle() : onPlay(track.id))} aria-label={`${playing ? 'Пауза' : 'Слушать'}: ${track.title}, ${track.artist}`}><span><b>{track.title}</b><small>{track.artist}</small></span>{active ? <Bars paused={!playing} /> : <TrackCover track={track} />}</button></li>;
}

/** Песни, скачанные старой версией из каталогов: пусть владелец решит сам. */
function OldWeb({ tracks }: { tracks: Track[] }) {
  if (!tracks.length) return null;
  return (
    <div className="notice act"><p><b>{songs(tracks.length)} из интернет-каталогов.</b> Их скачала прошлая версия приложения. Теперь музыка добавляется только вами.</p>
      <div className="btns"><button className="btn" onClick={() => void useLibrary.getState().patchMany(tracks.map((t) => t.id), () => ({ web: undefined }))}>Оставить</button><button className="btn" onClick={() => askRemove(tracks)}>Удалить их</button></div></div>
  );
}

/** Выходные данные: сколько в библиотеке и сколько прослушано. */
function Colophon({ tracks }: { tracks: Track[] }) {
  const listened = useLibrary((s) => s.listened);
  const total = tracks.reduce((n, t) => n + t.duration, 0);
  return <footer className="colophon"><Skyline /><p>В вашей библиотеке {songs(tracks.length)}, {span(total)} звучания.{listened >= 60 && ` Вы слушали уже ${span(listened)}.`} Всё хранится только на этом устройстве.</p></footer>;
}

export function Home() {
  const history = useLibrary((s) => s.history);
  const tracks = useLibrary((s) => s.tracks);
  const plays = useLibrary((s) => s.plays);
  const playlists = useLibrary((s) => s.playlists);
  const current = useCurrent();
  const catalog = useCatalog();
  const recent = useMemo(() => history.slice(0, 20).flatMap((h) => tracks[h.trackId] ?? []), [history, tracks]);
  const often = useMemo(() => Object.entries(plays).filter(([id, n]) => n > 1 && tracks[id]).sort((a, b) => b[1] - a[1]).slice(0, 20).map(([id]) => tracks[id]), [plays, tracks]);
  const quiet = useMemo(() => (catalog.all.length < 12 ? [] : catalog.all.filter((t) => !plays[t.id]).sort((a, b) => a.addedAt - b.addedAt).slice(0, 20)), [catalog, plays]);

  if (!catalog.all.length) return (
    <>
      <Salam />
      <section className="welcome">
        <div className="welcome-window"><img src="./covers/desert-night.webp" alt="" /></div>
        <div className="welcome-text"><h2>Соберите свою библиотеку нашидов</h2><p>Здесь будет только то, что вы добавите сами. Файлы останутся на этом устройстве и будут играть без интернета.</p>
          <div className="btns"><button className="btn primary" onClick={() => openDialog({ kind: 'import' })}>Добавить музыку</button><a className="btn" href={href('design')}>Выбрать оформление</a></div></div>
      </section>
    </>
  );
  const fresh = catalog.sorted('date').slice(0, 20);
  const lead = current ?? recent[0] ?? fresh[0];
  const seen = recent.filter((t) => t.id !== lead.id);
  return (
    <>
      <Salam />
      <OldWeb tracks={catalog.all.filter((t) => t.web)} />
      <Lead track={lead} note={current || recent.length ? 'Вы остановились здесь' : 'Новое в библиотеке'} queue={current || recent.length ? catalog.sorted('date') : fresh} />
      <Wave tracks={catalog.all} />
      <Fresh tracks={fresh} />
      <Pair recent={recent} />
      {playlists.length > 0 && <section className="strips"><header><h2>Плейлисты</h2><a className="link" href={href('library', 'playlists')}>Все</a></header>{playlists.slice(0, 4).map((p) => <PlaylistStrip key={p.id} playlist={p} />)}</section>}
      <Band />
      <section><h2 className="sr">Исполнители</h2><Names artists={[...catalog.artists].sort((a, b) => b.tracks.length - a.tracks.length).slice(0, 24)} /></section>
      {catalog.albumList.length > 0 && <div className="uneven"><Shelf title="Альбомы" more={href('library', 'albums')}>{catalog.albumList.slice(0, 20).map((a) => <AlbumCard key={a.id} album={a} />)}</Shelf></div>}
      {often.length > 2 && <Often tracks={often} />}
      {seen.length > 2 && <div className="small-shelf"><TrackShelf title="Недавно прослушанное" tracks={seen} more={href('library', 'history')} /></div>}
      {quiet.length > 3 && <div className="small-shelf"><TrackShelf title="Ещё не слушали" tracks={quiet} /></div>}
      <Colophon tracks={catalog.all} />
    </>
  );
}
