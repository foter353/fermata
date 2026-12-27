import { useMemo } from 'react';
import { AlbumCard, ArtistCard, PlaylistCard, Shelf, TrackShelf } from '../components/bits';
import { TrackCover } from '../components/Cover';
import { askRemove } from '../components/Dialogs';
import { Icon } from '../components/Icon';
import { useCatalog } from '../lib/catalog';
import { songs } from '../lib/text';
import { href } from '../router';
import { useLibrary } from '../stores/library';
import { usePlayer } from '../stores/player';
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

/** «Моя волна»: вся библиотека вперемешку, любимое и редкое чаще. */
function Wave({ tracks }: { tracks: Track[] }) {
  const on = usePlayer((s) => s.context === WAVE && s.index >= 0);
  const playing = usePlayer((s) => s.playing) && on;
  const pool = useMemo(() => mix(tracks), [tracks]);
  const start = () => (on ? usePlayer.getState().toggle() : usePlayer.getState().play(pool.map((t) => t.id), 0, WAVE));
  return (
    <button className={`wave-row ${playing ? 'on' : ''}`} onClick={start} disabled={!pool.length} aria-label={playing ? 'Моя волна: пауза' : 'Включить мою волну'}>
      <svg viewBox="0 0 800 60" preserveAspectRatio="none" aria-hidden="true"><path d="M0 30Q50 8 100 30T200 30T300 30T400 30T500 30T600 30T700 30T800 30" /></svg>
      <Icon name={playing ? 'pause' : 'play'} size={34} />
      <b>{WAVE}</b>
      <span className="wave-covers">{pool.slice(0, 4).map((t) => <TrackCover key={t.id} track={t} />)}</span>
    </button>
  );
}

function Stats() {
  const plays = useLibrary((s) => s.plays);
  const listened = useLibrary((s) => s.listened);
  const total = Object.values(plays).reduce((a, b) => a + b, 0);
  if (!total || listened < 60) return null;
  const h = Math.floor(listened / 3600);
  const m = Math.floor((listened % 3600) / 60);
  return <p className="stats" aria-label={`Прослушано ${total}, время ${h} ч ${m} мин`}><b>{total.toLocaleString('ru')}</b><Icon name="music" size={18} /><span>за</span>{h > 0 && <><b>{h}</b><span>ч</span></>}<b>{m}</b><span>м</span></p>;
}

function Banners({ recent }: { recent: Track[] }) {
  const favorites = useLibrary((s) => s.favorites);
  const tracks = useLibrary((s) => s.tracks);
  const loved = [...favorites].reverse().flatMap((id) => tracks[id] ?? [])[0];
  const few = recent.slice(0, 4);
  return (
    <div className="banners">
      <a href={href('library', 'history')}><span className={`collage n${few.length}`}>{few.map((t) => <TrackCover key={t.id} track={t} size="full" />)}</span><Icon name="clock" size={20} /><b>История</b><span>{few.length ? 'Что вы слушали' : 'Пока пусто'}</span></a>
      <a href={href('library', 'favorites')}><span className="collage one">{loved && <TrackCover track={loved} />}</span><Icon name="heartOn" size={20} /><b>Любимое</b><span>{favorites.size ? songs(favorites.size) : 'Пока пусто'}</span></a>
    </div>
  );
}

/** Песни, скачанные старой версией из каталогов: пусть владелец решит сам. */
function OldWeb({ tracks }: { tracks: Track[] }) {
  if (!tracks.length) return null;
  return (
    <div className="notice act"><p><b>{songs(tracks.length)} из интернет-каталогов.</b> Их скачала прошлая версия приложения. Теперь музыка добавляется только вами.</p>
      <div className="btns"><button className="btn" onClick={() => void useLibrary.getState().patchMany(tracks.map((t) => t.id), () => ({ web: undefined }))}>Оставить</button><button className="btn" onClick={() => askRemove(tracks)}>Удалить их</button></div></div>
  );
}

export function Home() {
  const name = useSettings((s) => s.name);
  const history = useLibrary((s) => s.history);
  const tracks = useLibrary((s) => s.tracks);
  const plays = useLibrary((s) => s.plays);
  const playlists = useLibrary((s) => s.playlists);
  const catalog = useCatalog();
  const recent = useMemo(() => history.slice(0, 20).flatMap((h) => tracks[h.trackId] ?? []), [history, tracks]);
  const often = useMemo(() => Object.entries(plays).filter(([id, n]) => n > 1 && tracks[id]).sort((a, b) => b[1] - a[1]).slice(0, 20).map(([id]) => tracks[id]), [plays, tracks]);
  const quiet = useMemo(() => (catalog.all.length < 12 ? [] : catalog.all.filter((t) => !plays[t.id]).sort((a, b) => a.addedAt - b.addedAt).slice(0, 20)), [catalog, plays]);
  const hello = <h1>Ас-саляму алейкум{name && `, ${name}`}</h1>;

  if (!catalog.all.length) return (
    <>
      {hello}
      <section className="welcome">
        <img src="./covers/desert-night.webp" alt="" />
        <div><h2>Соберите свою библиотеку нашидов</h2><p>Здесь будет только то, что вы добавите сами. Выберите файлы с телефона или компьютера, и они останутся на этом устройстве, даже без интернета.</p>
          <div className="btns"><button className="btn primary" onClick={() => openDialog({ kind: 'import' })}><Icon name="plus" size={18} />Добавить музыку</button><a className="btn" href={href('design')}><Icon name="palette" size={18} />Выбрать оформление</a></div></div>
      </section>
    </>
  );
  return (
    <>
      {hello}
      <OldWeb tracks={catalog.all.filter((t) => t.web)} />
      <Wave tracks={catalog.all} />
      <Banners recent={recent} />
      <Stats />
      {recent.length > 0 && <TrackShelf title="Недавно прослушанное" tracks={recent} more={href('library', 'history')} />}
      <TrackShelf title="Недавно добавленное" tracks={catalog.sorted('date').slice(0, 20)} more={href('library', 'recent')} />
      {playlists.length > 0 && <Shelf title="Плейлисты" more={href('library', 'playlists')}>{playlists.slice(0, 20).map((p) => <PlaylistCard key={p.id} playlist={p} />)}</Shelf>}
      {catalog.albumList.length > 0 && <Shelf title="Альбомы" more={href('library', 'albums')}>{catalog.albumList.slice(0, 20).map((a) => <AlbumCard key={a.id} album={a} />)}</Shelf>}
      {often.length > 2 && <TrackShelf title="Слушаете чаще всего" tracks={often} />}
      <Shelf title="Исполнители" more={href('library', 'artists')}>{[...catalog.artists].sort((a, b) => b.tracks.length - a.tracks.length).slice(0, 20).map((a) => <ArtistCard key={a.name} artist={a} />)}</Shelf>
      {quiet.length > 3 && <TrackShelf title="Ещё не слушали" tracks={quiet} />}
    </>
  );
}
