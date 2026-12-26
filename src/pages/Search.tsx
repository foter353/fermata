import { useMemo } from 'react';
import { AlbumCard, ArtistCard, Chips, Empty, Shelf, SkeletonRows } from '../components/bits';
import { Cover } from '../components/Cover';
import { Icon } from '../components/Icon';
import { DownloadButton, TrackList } from '../components/TrackRow';
import { useOnline } from '../lib/hooks';
import { matchScore, plural, time } from '../lib/text';
import { sourceLabel } from '../providers';
import { GENRES } from '../providers/genres';
import { go } from '../router';
import { libraryTracks, useLibrary } from '../stores/library';
import { usePlayer } from '../stores/player';
import { rank, useSearch, type Filter } from '../stores/search';
import { GenreTile } from './Home';

const FILTERS: [Filter, string][] = [['all', 'Все'], ['songs', 'Песни'], ['free', 'Можно скачать'], ['albums', 'Альбомы'], ['artists', 'Исполнители']];

export function Search() {
  const s = useSearch();
  const online = useOnline();
  const libTracks = useLibrary((l) => l.tracks);
  const q = s.query.trim();
  const own = useMemo(() => (q.length < 2 ? [] : libraryTracks(libTracks).map((t) => ({ t, n: matchScore(q, t.title, `${t.artist} ${t.album ?? ''}`) })).filter((x) => x.n >= 40).sort((a, b) => b.n - a.n).map((x) => x.t)), [q, libTracks]);
  const { tracks, albums, artists } = useMemo(() => rank(s.shown, s.found), [s.shown, s.found]);

  if (q.length < 2) {
    return (
      <>
        <h1>Поиск</h1>
        {s.recent.length > 0 && <section className="recent"><header><h2>Недавние запросы</h2><button className="link" onClick={() => s.forget()}>Очистить</button></header>
          <div className="chips wrap">{s.recent.map((r) => <button key={r} onClick={() => { s.setQuery(r); s.submit(); }}>{r}</button>)}</div></section>}
        <section><h2>Жанры</h2><div className="genres">{GENRES.map((g) => <GenreTile key={g.id} id={g.id} />)}</div></section>
      </>
    );
  }

  const free = tracks.filter((t) => t.downloadable);
  const errors = Object.values(s.found).filter((f) => f.error);
  const waiting = s.pending > 0 || s.shown !== q;
  const nothing = !waiting && !tracks.length && !albums.length && !artists.length;
  const more = Object.values(s.found).some((f) => f.more);
  const title = `Поиск: ${s.shown}`;
  const best = tracks[0] && matchScore(s.shown, tracks[0].title, tracks[0].artist) >= 60 ? tracks[0] : undefined;
  const list = s.filter === 'free' ? free : tracks;

  return (
    <div onClickCapture={s.remember}>
      <Chips items={FILTERS} value={s.filter} onChange={s.setFilter} label="Что показать" />
      {!online && <p className="notice">Нет подключения к интернету. Показываем только вашу музыку.</p>}
      {own.length > 0 && s.filter !== 'albums' && s.filter !== 'artists' && s.filter !== 'free' && <section><h2>В моей музыке</h2><TrackList tracks={own} context="Моя музыка" limit={s.filter === 'all' ? 4 : 50} /></section>}
      {errors.map((f) => <p className="notice" key={f.label}>{f.label}: {f.error!.toLowerCase()}. <button className="link" onClick={s.retry}>Повторить</button></p>)}

      {waiting && !tracks.length && <SkeletonRows />}
      {nothing && online && !errors.length && <Empty icon="search" title={`По запросу «${s.shown}» ничего нет`} text="Проверьте написание или введите только имя исполнителя." />}

      {s.filter === 'all' && tracks.length > 0 && <>
        <div className="top-grid">
          {best && <section className="best"><h2>Лучшее совпадение</h2>
            <div className="best-card">
              <button className="best-main" onClick={() => usePlayer.getState().play(tracks, 0, title)} aria-label={`Слушать: ${best.title}, ${best.artist}`}>
                <Cover src={best.artwork} seed={best.album ?? best.title} eager /><b>{best.title}</b><span>{best.artist}</span><small>{time(best.duration)} · {best.downloadable ? best.license : best.playback === 'preview' ? `фрагмент, ${sourceLabel(best.source)}` : `полностью, ${sourceLabel(best.source)}`}</small>
              </button>
              <div className="best-actions"><button className="round-play" aria-label="Слушать" onClick={() => usePlayer.getState().play(tracks, 0, title)}><Icon name="play" size={24} /></button><DownloadButton track={best} big /></div>
            </div></section>}
          <section><header><h2>Песни</h2><button className="link" onClick={() => s.setFilter('songs')}>Все</button></header><TrackList tracks={tracks} context={title} limit={best ? 5 : 8} /></section>
        </div>
        {free.length > 0 && <section><header><h2>Можно скачать</h2><button className="link" onClick={() => s.setFilter('free')}>{plural(free.length, 'трек', 'трека', 'треков')}</button></header><TrackList tracks={free} context={title} limit={5} /></section>}
      </>}
      {s.filter === 'all' && artists.length > 0 && <Shelf title="Исполнители">{artists.map((a) => <ArtistCard key={a.id} artist={a} />)}</Shelf>}
      {s.filter === 'all' && albums.length > 0 && <Shelf title="Альбомы">{albums.map((a) => <AlbumCard key={a.id} album={a} />)}</Shelf>}

      {(s.filter === 'songs' || s.filter === 'free') && <>
        <TrackList tracks={list} context={title} />
        {!waiting && s.filter === 'free' && !free.length && tracks.length > 0 && <Empty icon="download" title="Среди найденного нет треков для загрузки" text="Известные записи обычно защищены: их можно послушать фрагментом или открыть в официальном сервисе. Загрузку чаще разрешают независимые авторы. Попробуйте жанр или настроение: «lofi», «piano», «ambient»."><button className="btn" onClick={() => go('home')}>Что можно скачать</button></Empty>}
        {list.length > 0 && more && <div className="btns center"><button className="btn" disabled={waiting} onClick={s.more}>{waiting ? 'Загружаем…' : 'Показать ещё'}</button></div>}
      </>}
      {s.filter === 'albums' && (albums.length ? <div className="grid">{albums.map((a) => <AlbumCard key={a.id} album={a} />)}</div> : !waiting && !nothing && <Empty icon="album" title="Альбомов не нашлось" />)}
      {s.filter === 'artists' && (artists.length ? <div className="grid">{artists.map((a) => <ArtistCard key={a.id} artist={a} />)}</div> : !waiting && !nothing && <Empty icon="profile" title="Исполнителей не нашлось" />)}
      {waiting && tracks.length > 0 && <p className="muted pad" role="status">Ищем в остальных каталогах…</p>}
    </div>
  );
}
