import { Empty, PlayButtons, goSearch } from '../components/bits';
import { Cover } from '../components/Cover';
import { Icon } from '../components/Icon';
import { TrackRow } from '../components/TrackRow';
import { bytes, date, plural } from '../lib/text';
import { go } from '../router';
import { saveToDevice, useDownloads } from '../stores/downloads';
import { useLibrary } from '../stores/library';
import { usePlayer } from '../stores/player';
import { useUi } from '../stores/ui';

export function Downloads() {
  const { jobs, cancel, start } = useDownloads();
  const { tracks, removeFile } = useLibrary();
  const active = Object.values(jobs).sort((a, b) => a.startedAt - b.startedAt);
  const files = Object.values(tracks).filter((t) => t.file).sort((a, b) => b.file!.savedAt - a.file!.savedAt);
  const downloaded = files.filter((t) => t.origin === 'downloaded');
  const imported = files.length - downloaded.length;
  const size = downloaded.reduce((s, t) => s + t.file!.size, 0);
  return (
    <>
      <h1>Загрузки</h1>
      {active.length > 0 && <section><h2>Сейчас скачивается</h2><div className="rows">
        {active.map(({ track: t, status, received, total, error }) => (
          <div className="row job" key={t.id}>
            <span className="thumb"><Cover src={t.artwork} seed={t.title} /></span>
            <span className="names"><b>{t.title}</b><span>{t.artist}</span>
              {status === 'error' ? <span className="err">{error}</span> : <><span className="progress" role="progressbar" aria-label={`Загрузка «${t.title}»`} aria-valuenow={total ? Math.round((received / total) * 100) : undefined}><i className={total ? '' : 'unknown'} style={{ width: total ? `${(received / total) * 100}%` : undefined }} /></span>
                <small>{status === 'queued' ? 'В очереди' : total ? `${bytes(received)} из ${bytes(total)}` : bytes(received)}</small></>}
            </span>
            {status === 'error' && <button className="icon-btn accent" aria-label={`Повторить загрузку «${t.title}»`} title="Повторить" onClick={() => start(t)}><Icon name="retry" size={22} /></button>}
            <button className="icon-btn dim" aria-label={`${status === 'error' ? 'Убрать из списка' : 'Отменить загрузку'} «${t.title}»`} title={status === 'error' ? 'Убрать' : 'Отменить'} onClick={() => cancel(t.id)}><Icon name="close" size={22} /></button>
          </div>
        ))}
      </div></section>}
      {downloaded.length > 0 ? <section>
        <p className="muted">{plural(downloaded.length, 'трек', 'трека', 'треков')}, {bytes(size)}. Всё это играет без интернета.</p>
        <PlayButtons tracks={downloaded} context="Загрузки" />
        <div className="rows">{downloaded.map((t, i) => (
          <TrackRow key={t.id} track={t} onPlay={() => usePlayer.getState().play(downloaded, i, 'Загрузки')}
            sub={<>{t.artist}<small className="file-info">{bytes(t.file!.size)} · {t.file!.name.split('.').pop()!.toUpperCase()} · {date(t.file!.savedAt)}</small></>}
            action={<><button className="icon-btn dim hide-s" aria-label={`Сохранить «${t.title}» на устройство`} title="Сохранить файл на устройство" onClick={() => void saveToDevice(t.id)}><Icon name="save" size={21} /></button>
              <button className="icon-btn dim" aria-label={`Удалить загрузку «${t.title}»`} title="Удалить файл" onClick={() => useUi.getState().open({ kind: 'confirm', title: `Удалить файл «${t.title}»?`, text: 'Скачать его снова можно в любой момент, пока источник это разрешает.', ok: 'Удалить', run: () => void removeFile(t.id) })}><Icon name="trash" size={21} /></button></>} />
        ))}</div></section>
        : !active.length && <Empty icon="download" title="Скачанных песен пока нет" text="Стрелка у трека означает, что автор или лицензия разрешают загрузку. Нажмите на неё, и песня сохранится здесь."><button className="btn primary" onClick={goSearch}>Найти музыку</button></Empty>}
      {imported > 0 && <p className="pad muted">Ещё {plural(imported, 'файл импортирован', 'файла импортировано', 'файлов импортировано')} с устройства. <button className="link" onClick={() => go('library', 'imported')}>Показать</button></p>}
    </>
  );
}
