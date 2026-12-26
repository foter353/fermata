import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import collection from '../data/covers.json';
import { db } from '../db';
import { createBackup, openBackup, restoreBackup, saveFile, type Opened } from '../lib/backup';
import { useCatalog } from '../lib/catalog';
import { ACCEPT, importFiles, replaceAudio, useImport } from '../lib/import';
import { bytes, plural, songs } from '../lib/text';
import { go } from '../router';
import { useLibrary } from '../stores/library';
import { usePlayer } from '../stores/player';
import { openDialog, toast, useUi, type Dialog } from '../stores/ui';
import type { Credit, Track } from '../types';
import { Mosaic, TrackCover } from './Cover';
import { CoverPicker } from './CoverPicker';
import { Icon, type IconName } from './Icon';
import { Sheet } from './Sheet';
import { VirtualList } from './VirtualList';
import { TrackRow } from './TrackRow';

const close = () => useUi.getState().open(null);
type Of<K extends Dialog['kind']> = Extract<Dialog, { kind: K }>;

const Item = ({ icon, children, run, danger }: { icon: IconName; children: ReactNode; run: () => void; danger?: boolean }) => (
  <button className={`item ${danger ? 'danger' : ''}`} onClick={() => { close(); run(); }}><Icon name={icon} size={21} />{children}</button>
);

/** Удаление всегда с подтверждением: файл исчезнет из приложения. */
export function askRemove(list: Track[], after?: () => void) {
  if (!list.length) return;
  openDialog({
    kind: 'confirm', ok: 'Удалить', title: list.length === 1 ? `Удалить «${list[0].title}»?` : `Удалить ${songs(list.length)}?`,
    text: 'Аудиофайл будет удалён из приложения и из плейлистов. Оригинал на устройстве останется на месте.',
    run: () => { void useLibrary.getState().remove(list.map((t) => t.id)); toast(list.length === 1 ? 'Нашид удалён' : `Удалено: ${songs(list.length)}`); after?.(); },
  });
}

async function exportTrack(track: Track) {
  const blob = await (await db).get('files', track.id);
  if (!blob) return toast('Файл не найден в хранилище', { kind: 'error' });
  const ext = track.file.name.split('.').pop();
  await saveFile(blob, `${track.artist} - ${track.title}`.replace(/[\\/:*?"<>|]+/g, '_').slice(0, 120) + `.${ext}`);
}

function TrackMenu({ id, at, playlistId }: Of<'menu'>) {
  const lib = useLibrary();
  const track = lib.tracks[id];
  useEffect(() => { if (!track) close(); }, [track]);
  if (!track) return null;
  const fav = lib.favorites.has(id);
  const p = usePlayer.getState();
  const nav = (name: string, x: string) => { useUi.getState().setPlayer(false); go(name, x); };
  return (
    <Sheet title={track.title} at={at} onClose={close}>
      <div className="sheet-head"><TrackCover track={track} /><span className="names"><b>{track.title}</b><span>{track.artist}</span><small>{track.file.name.split('.').pop()!.toUpperCase()}, {bytes(track.file.size)}</small></span></div>
      <Item icon="next2" run={() => { p.playNext([id]); toast('Прозвучит следующим'); }}>Слушать следующим</Item>
      <Item icon="queue" run={() => { p.enqueue([id]); toast('Добавлено в очередь'); }}>Добавить в очередь</Item>
      <Item icon="playlist" run={() => openDialog({ kind: 'addTo', ids: [id] })}>Добавить в плейлист…</Item>
      <Item icon={fav ? 'heartOn' : 'heart'} run={() => lib.toggleFavorite(id)}>{fav ? 'Убрать из любимого' : 'В любимое'}</Item>
      <hr />
      <Item icon="image" run={() => openDialog({ kind: 'cover', target: { kind: 'tracks', ids: [id] } })}>Сменить обложку</Item>
      <Item icon="edit" run={() => openDialog({ kind: 'edit', id })}>Изменить название и исполнителя</Item>
      <Item icon="swap" run={() => openDialog({ kind: 'replace', id })}>Заменить аудиофайл</Item>
      <Item icon="save" run={() => void exportTrack(track)}>Сохранить файл на устройство</Item>
      <hr />
      {track.albumId ? <Item icon="album" run={() => nav('album', track.albumId!)}>К альбому</Item> : <Item icon="album" run={() => openDialog({ kind: 'toAlbum', ids: [id] })}>Добавить в альбом…</Item>}
      <Item icon="profile" run={() => nav('artist', track.artist)}>К исполнителю</Item>
      {playlistId && <Item icon="close" run={() => { const pl = lib.playlists.find((x) => x.id === playlistId); if (pl) void lib.updatePlaylist(playlistId, { trackIds: pl.trackIds.filter((t) => t !== id) }); }}>Убрать из плейлиста</Item>}
      <Item icon="trash" danger run={() => askRemove([track])}>Удалить</Item>
    </Sheet>
  );
}

function AddTo({ ids }: Of<'addTo'>) {
  const { playlists, tracks, addToPlaylist, createPlaylist } = useLibrary();
  const add = async (id: string, name: string) => {
    close();
    const n = await addToPlaylist(id, ids);
    toast(n ? `Добавлено в «${name}»` : `Уже есть в «${name}»`);
  };
  return (
    <Sheet title="Добавить в плейлист" onClose={close}>
      <h3>Добавить в плейлист</h3>
      <Item icon="plus" run={() => openDialog({ kind: 'prompt', title: 'Новый плейлист', value: '', placeholder: 'Название', ok: 'Создать', run: (name) => { void createPlaylist(name, ids); toast(`Добавлено в «${name}»`); } })}>Новый плейлист…</Item>
      {playlists.map((p) => <button className="item tall" key={p.id} onClick={() => void add(p.id, p.name)}><Mosaic coverId={p.coverId} tracks={p.trackIds.slice(0, 40).flatMap((t) => tracks[t] ?? [])} seed={p.name} /><span className="names"><b>{p.name}</b><span>{songs(p.trackIds.length)}</span></span></button>)}
    </Sheet>
  );
}

function ToAlbum({ ids }: Of<'toAlbum'>) {
  const catalog = useCatalog();
  const add = (id: string, title: string) => { close(); void useLibrary.getState().addToAlbum(id, ids); toast(`Добавлено в альбом «${title}»`); };
  return (
    <Sheet title="Добавить в альбом" onClose={close}>
      <h3>Добавить в альбом</h3>
      <Item icon="plus" run={() => openDialog({ kind: 'album', ids })}>Новый альбом…</Item>
      {catalog.albumList.map((a) => <button className="item tall" key={a.id} onClick={() => add(a.id, a.title)}><Mosaic coverId={a.coverId} tracks={catalog.inAlbum(a.id)} seed={a.title} /><span className="names"><b>{a.title}</b><span>{a.artist}</span></span></button>)}
    </Sheet>
  );
}

function Prompt({ title, value, placeholder, ok, run }: Of<'prompt'>) {
  const [v, set] = useState(value);
  return (
    <Sheet title={title} onClose={close}>
      <form onSubmit={(e) => { e.preventDefault(); if (!v.trim()) return; close(); run(v.trim()); }}>
        <h3>{title}</h3>
        <input id="prompt" className="field" data-focus value={v} maxLength={80} placeholder={placeholder} aria-label={placeholder ?? title} onChange={(e) => set(e.target.value)} />
        <div className="btns end"><button type="button" className="btn" onClick={close}>Отмена</button><button className="btn primary" disabled={!v.trim()}>{ok}</button></div>
      </form>
    </Sheet>
  );
}

const Confirm = ({ title, text, ok, run }: Of<'confirm'>) => (
  <Sheet title={title} onClose={close}><h3>{title}</h3>{text && <p className="muted">{text}</p>}<div className="btns end"><button className="btn" data-focus onClick={close}>Отмена</button><button className="btn primary" onClick={() => { close(); run(); }}>{ok}</button></div></Sheet>
);

const Field = ({ id, label, value, onChange, list }: { id: string; label: string; value: string; onChange: (v: string) => void; list?: string[] }) => (
  <label className="labelled">{label}<input id={id} className="field" value={value} list={list && `${id}-list`} onChange={(e) => onChange(e.target.value)} />{list && <datalist id={`${id}-list`}>{list.map((x) => <option key={x} value={x} />)}</datalist>}</label>
);

function Edit({ id }: Of<'edit'>) {
  const track = useLibrary.getState().tracks[id];
  const catalog = useCatalog();
  const { albums } = useLibrary.getState();
  const [form, set] = useState({ title: track?.title ?? '', artist: track?.artist ?? '', album: (track?.albumId && albums[track.albumId]?.title) || '' });
  if (!track) return null;
  const save = async () => {
    const lib = useLibrary.getState();
    const title = form.album.trim();
    const old = track.albumId ? albums[track.albumId]?.title : '';
    const artist = form.artist.trim() || track.artist;
    let patch: Partial<Track> = { title: form.title.trim() || track.title, artist };
    if (title !== (old ?? '')) {
      const album = title ? catalog.albumList.find((a) => a.title.toLowerCase() === title.toLowerCase()) ?? (await lib.createAlbum(title, artist)) : undefined;
      patch = { ...patch, albumId: album?.id, trackNo: album ? catalog.inAlbum(album.id).length + 1 : undefined };
    }
    await lib.patch(id, patch);
    close();
    toast('Изменения сохранены');
  };
  return (
    <Sheet title="Изменить данные" onClose={close}>
      <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <h3>Данные нашида</h3>
        <button type="button" className="item tall" onClick={() => openDialog({ kind: 'cover', target: { kind: 'tracks', ids: [id] } })}><TrackCover track={track} /><span className="names"><b>Обложка</b><span>Выбрать другую</span></span></button>
        <Field id="edit-title" label="Название" value={form.title} onChange={(title) => set({ ...form, title })} />
        <Field id="edit-artist" label="Исполнитель" value={form.artist} onChange={(artist) => set({ ...form, artist })} list={catalog.artists.slice(0, 200).map((a) => a.name)} />
        <Field id="edit-album" label="Альбом" value={form.album} onChange={(album) => set({ ...form, album })} list={catalog.albumList.map((a) => a.title)} />
        <div className="btns end"><button type="button" className="btn" onClick={close}>Отмена</button><button className="btn primary">Сохранить</button></div>
      </form>
    </Sheet>
  );
}

function Replace({ id }: Of<'replace'>) {
  const track = useLibrary((s) => s.tracks[id]);
  const [tags, setTags] = useState(false);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  if (!track) return null;
  const run = async (file: File) => {
    setBusy(true);
    try {
      await replaceAudio(track, file, tags);
      close();
      toast(`Аудиофайл «${track.title}» заменён`);
    } catch (e) {
      toast((e as Error).message, { kind: 'error' });
      setBusy(false);
    }
  };
  return (
    <Sheet title="Заменить аудиофайл" onClose={() => !busy && close()}>
      <h3>Заменить аудиофайл</h3>
      <div className="sheet-head"><TrackCover track={track} /><span className="names"><b>{track.title}</b><span>{track.artist}</span><small>{track.file.name}, {bytes(track.file.size)}</small></span></div>
      <p className="muted">Название, исполнитель, обложка, альбом и плейлисты останутся прежними. Старый файл удалится из приложения.</p>
      <label className="check"><input id="replace-tags" type="checkbox" checked={tags} onChange={(e) => setTags(e.target.checked)} />Взять название, исполнителя и обложку из нового файла</label>
      <input id="replace-file" ref={input} type="file" accept={ACCEPT} hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void run(f); }} />
      <div className="btns end"><button className="btn" disabled={busy} onClick={close}>Отмена</button><button className="btn primary" data-focus disabled={busy} onClick={() => input.current?.click()}>{busy ? 'Заменяем…' : 'Выбрать файл'}</button></div>
    </Sheet>
  );
}

/** Новый альбом или правка существующего. */
function AlbumForm({ id, ids = [] }: Of<'album'>) {
  const lib = useLibrary.getState();
  const old = id ? lib.albums[id] : undefined;
  const [form, set] = useState({ title: old?.title ?? '', artist: old?.artist ?? lib.tracks[ids[0]]?.artist ?? '' });
  const save = async () => {
    const title = form.title.trim();
    if (!title) return;
    close();
    if (old) { await lib.updateAlbum(old.id, { title, artist: form.artist.trim() }); return toast('Альбом изменён'); }
    const a = await lib.createAlbum(title, form.artist.trim(), ids);
    go('album', a.id);
  };
  return (
    <Sheet title={old ? 'Изменить альбом' : 'Новый альбом'} onClose={close}>
      <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <h3>{old ? 'Изменить альбом' : 'Новый альбом'}</h3>
        <label className="labelled">Название<input id="album-title" className="field" data-focus value={form.title} maxLength={120} onChange={(e) => set({ ...form, title: e.target.value })} /></label>
        <Field id="album-artist" label="Исполнитель" value={form.artist} onChange={(artist) => set({ ...form, artist })} />
        <div className="btns end"><button type="button" className="btn" onClick={close}>Отмена</button><button className="btn primary" disabled={!form.title.trim()}>{old ? 'Сохранить' : 'Создать'}</button></div>
      </form>
    </Sheet>
  );
}

/** Выбор нашидов из библиотеки: для плейлиста и альбома. */
function Pick({ title, skip, run }: Of<'pick'>) {
  const catalog = useCatalog();
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const q = useDeferredValue(query);
  const list = useMemo(() => {
    const no = new Set(skip);
    return (q.trim() ? catalog.search(q).tracks : catalog.sorted('date')).filter((t) => !no.has(t.id));
  }, [catalog, q, skip]);
  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });
  return (
    <Sheet title={title} onClose={close} tall>
      <div className="sheet-top"><h3>{title}</h3><button className="link" disabled={!list.length} onClick={() => setPicked(new Set(list.length === picked.size ? [] : list.map((t) => t.id)))}>{list.length && list.length === picked.size ? 'Снять' : 'Все'}</button></div>
      <input id="pick-query" className="field" type="search" placeholder="Найти нашид" aria-label="Найти нашид" value={query} onChange={(e) => setQuery(e.target.value)} />
      {list.length ? <VirtualList inner items={list} row={4} keyOf={(t) => t.id} render={(t) => <TrackRow track={t} picked={picked.has(t.id)} onPick={toggle} onPlay={toggle} />} /> : <p className="muted pad">{query ? 'Ничего не нашлось.' : 'Все нашиды уже здесь.'}</p>}
      <div className="sheet-foot"><button className="btn" onClick={close}>Отмена</button><button className="btn primary" disabled={!picked.size} onClick={() => { close(); run([...picked]); }}>Добавить{picked.size ? `: ${picked.size}` : ''}</button></div>
    </Sheet>
  );
}

const folderSupported = 'webkitdirectory' in document.createElement('input') && !/iPhone|iPod/.test(navigator.userAgent);

function Import({ albumId, playlistId }: Of<'import'>) {
  const { report, close: reset } = useImport();
  const files = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  const take = (el: HTMLInputElement) => { const list = [...(el.files ?? [])]; el.value = ''; if (list.length) void importFiles(list, { albumId, playlistId }); };
  const done = () => { close(); if (!report?.running) reset(); };
  return (
    <Sheet title="Добавить музыку" onClose={done}>
      <h3>{report ? (report.running ? 'Добавляем нашиды' : report.added.length ? 'Готово' : 'Ничего не добавлено') : 'Добавить музыку'}</h3>
      {!report && <>
        <p className="muted">MP3, M4A, AAC, WAV, FLAC, OGG, Opus и другие форматы, которые умеет ваш браузер. Файлы остаются только на этом устройстве.</p>
        <button className="item tall" data-focus onClick={() => files.current?.click()}><Icon name="file" size={26} /><span className="names"><b>Выбрать файлы</b><span>Можно сразу несколько</span></span></button>
        {folderSupported && <button className="item tall" onClick={() => folder.current?.click()}><Icon name="folder" size={26} /><span className="names"><b>Выбрать папку</b><span>Со всеми вложенными папками</span></span></button>}
        <p className="muted only-wide">Файлы и папки можно просто перетащить в окно приложения.</p>
      </>}
      {report && <>
        <div className="progress" role="progressbar" aria-valuenow={report.done} aria-valuemax={report.total}><i style={{ width: `${report.total ? (report.done / report.total) * 100 : 100}%` }} /></div>
        <p className="muted clip" role="status">{report.running ? `${report.done} из ${report.total}${report.current ? `: ${report.current}` : ''}` : [report.added.length && `Добавлено: ${songs(report.added.length)}`, report.duplicates && `уже были: ${report.duplicates}`].filter(Boolean).join(', ')}</p>
        {report.running && <p className="hint">Окно можно закрыть, добавление продолжится.</p>}
        {report.failed.length > 0 && <div className="fails"><b>Не удалось добавить: {plural(report.failed.length, 'файл', 'файла', 'файлов')}</b>{report.failed.slice(0, 50).map((f, i) => <p key={i}>{f.name} <span>{f.reason}</span></p>)}</div>}
        {!report.running && <div className="btns end"><button className="btn" onClick={reset}>Добавить ещё</button><button className="btn primary" onClick={() => { done(); if (report.added.length && !albumId && !playlistId) go('library', 'recent'); }}>{report.added.length ? 'Открыть' : 'Закрыть'}</button></div>}
      </>}
      <input id="import-files" ref={files} type="file" multiple accept={ACCEPT} hidden onChange={(e) => take(e.target)} />
      <input id="import-folder" ref={(el) => { folder.current = el; el?.setAttribute('webkitdirectory', ''); }} type="file" multiple hidden onChange={(e) => take(e.target)} />
    </Sheet>
  );
}

function Backup() {
  const [part, setPart] = useState<number | null>(null);
  const [zip, setZip] = useState<{ zip: Blob; missing: string[] } | null>(null);
  const [error, setError] = useState('');
  const count = Object.keys(useLibrary.getState().tracks).length;
  const name = `Фермата ${new Date().toLocaleDateString('ru')}.zip`;
  const make = async () => {
    setError('');
    setPart(0);
    try { setZip(await createBackup(setPart)); } catch (e) { setError((e as Error).message); } finally { setPart(null); }
  };
  const save = async () => {
    if (await saveFile(zip!.zip, name)) {
      localStorage.setItem('fermata.backup', String(Date.now()));
      close();
      toast('Резервная копия сохранена');
    }
  };
  return (
    <Sheet title="Резервная копия" onClose={() => part === null && close()}>
      <h3>Резервная копия</h3>
      {zip ? <>
        <p className="muted">Копия готова: {bytes(zip.zip.size)}. Сохраните её там, где она не потеряется: в «Файлах», облаке или на компьютере.</p>
        {zip.missing.length > 0 && <p className="muted">Не вошли, потому что файл не читается: {zip.missing.slice(0, 5).join(', ')}</p>}
        <div className="btns end"><button className="btn" onClick={close}>Закрыть</button><button className="btn primary" data-focus onClick={() => void save()}><Icon name="save" size={18} />Сохранить файл</button></div>
      </> : part !== null ? <><div className="progress"><i style={{ width: `${part * 100}%` }} /></div><p className="muted" role="status">Собираем копию: {Math.round(part * 100)}%</p></> : <>
        <p className="muted">В один ZIP-архив войдут {songs(count)}, обложки, альбомы, плейлисты, любимое, история и оформление. Аудиофайлы лежат внутри как есть, их можно открыть и без приложения.</p>
        {error && <p className="err">{error}</p>}
        <div className="btns end"><button className="btn" onClick={close}>Отмена</button><button className="btn primary" data-focus onClick={() => void make()}>Создать копию</button></div>
      </>}
    </Sheet>
  );
}

function Restore({ file }: Of<'restore'>) {
  const [open, setOpen] = useState<Opened | null>(null);
  const [error, setError] = useState('');
  const [part, setPart] = useState<number | null>(null);
  const have = Object.keys(useLibrary((s) => s.tracks)).length;
  useEffect(() => { openBackup(file).then(setOpen, (e: Error) => setError(e.message)); }, [file]);
  const run = async (replace: boolean) => {
    setPart(0);
    try {
      const r = await restoreBackup(open!, replace, setPart);
      close();
      toast(r.failed.length ? `Восстановлено: ${songs(r.added)}. Не удалось: ${r.failed.length}` : r.added ? `Восстановлено: ${songs(r.added)}` : 'Всё из копии уже есть в библиотеке', r.failed.length ? { kind: 'error' } : undefined);
    } catch (e) {
      setPart(null);
      setError(`Не удалось восстановить: ${(e as Error).message}. Текущая библиотека не изменилась`);
    }
  };
  const m = open?.manifest;
  return (
    <Sheet title="Восстановление" onClose={() => part === null && close()}>
      <h3>Восстановить из копии</h3>
      {error ? <><p className="err">{error}</p><div className="btns end"><button className="btn" onClick={close}>Закрыть</button></div></>
        : part !== null ? <><div className="progress"><i style={{ width: `${part * 100}%` }} /></div><p className="muted" role="status">Восстанавливаем: {Math.round(part * 100)}%. Не закрывайте приложение.</p></>
          : !m ? <p className="muted" role="status">Читаем архив…</p> : <>
            <p className="muted">Копия от {new Date(m.createdAt).toLocaleDateString('ru', { day: 'numeric', month: 'long', year: 'numeric' })}: {songs(m.tracks.length)}, {plural(m.albums.length, 'альбом', 'альбома', 'альбомов')}, {plural(m.playlists.length, 'плейлист', 'плейлиста', 'плейлистов')}.</p>
            <button className="item tall" data-focus onClick={() => void run(!have)}><Icon name="plus" size={26} /><span className="names"><b>{have ? 'Добавить к моей библиотеке' : 'Восстановить'}</b><span>{have ? 'Ничего не удалится, повторы не появятся' : 'Музыка, плейлисты и оформление'}</span></span></button>
            {have > 0 && <button className="item tall" onClick={() => openDialog({ kind: 'confirm', title: 'Заменить всю библиотеку?', text: `Нашиды, которых нет в копии, будут удалены из приложения. Сейчас здесь ${songs(have)}.`, ok: 'Заменить', run: () => void replaceAll(open!) })}><Icon name="swap" size={26} /><span className="names"><b>Заменить всё</b><span>Библиотека станет точно как в копии</span></span></button>}
          </>}
    </Sheet>
  );
}
/** Полная замена идёт уже после подтверждения, прогресс показываем уведомлением. */
async function replaceAll(open: Opened) {
  toast('Восстанавливаем библиотеку. Не закрывайте приложение');
  try {
    const r = await restoreBackup(open, true, () => {});
    toast(r.failed.length ? `Часть файлов не прочиталась (${r.failed.length}), поэтому старые нашиды сохранены` : `Библиотека восстановлена: ${songs(r.added)}`, r.failed.length ? { kind: 'error' } : undefined);
  } catch (e) {
    toast(`Не удалось восстановить: ${(e as Error).message}`, { kind: 'error' });
  }
}

function Credits() {
  const mine = useLibrary((s) => s.credits);
  const refs = useLibrary.getState().coverRefs();
  const list: Credit[] = [...Object.entries(mine).filter(([id, c]) => refs.has(id) && c.source === 'Wikimedia Commons').map(([, c]) => c), ...(collection as Credit[]).filter((c) => c.source)];
  const seen = new Set<string>();
  return (
    <Sheet title="Авторы изображений" onClose={close} tall>
      <div className="sheet-top"><h3>Авторы изображений</h3><button className="icon-btn dim" aria-label="Закрыть" onClick={close}><Icon name="close" /></button></div>
      <p className="muted">Узоры, пейзажи и иконки без подписи нарисованы для этого приложения.</p>
      {list.filter((c) => c.page && !seen.has(c.page) && seen.add(c.page)).map((c) => <a className="credit" key={c.page} href={c.page} target="_blank" rel="noreferrer"><b>{c.title}</b><span>{[c.author, c.license, c.source].filter(Boolean).join(' · ')}</span></a>)}
    </Sheet>
  );
}

export function Dialogs() {
  const d = useUi((s) => s.dialog);
  if (!d) return null;
  switch (d.kind) {
    case 'menu': return <TrackMenu key={d.id} {...d} />;
    case 'addTo': return <AddTo {...d} />;
    case 'toAlbum': return <ToAlbum {...d} />;
    case 'edit': return <Edit {...d} />;
    case 'replace': return <Replace {...d} />;
    case 'cover': return <CoverPicker target={d.target} onClose={close} />;
    case 'album': return <AlbumForm {...d} />;
    case 'pick': return <Pick {...d} />;
    case 'prompt': return <Prompt key={d.title} {...d} />;
    case 'confirm': return <Confirm key={d.title} {...d} />;
    case 'import': return <Import {...d} />;
    case 'backup': return <Backup />;
    case 'restore': return <Restore {...d} />;
    case 'credits': return <Credits />;
  }
}

export function Toasts() {
  const { toasts, dismiss } = useUi();
  return <div className="toasts" role="status" aria-live="polite">{toasts.map((t) => <div className={`toast ${t.kind ?? ''}`} key={t.id}><span>{t.text}</span>{t.action && <button onClick={() => { dismiss(t.id); t.action!.run(); }}>{t.action.label}</button>}</div>)}</div>;
}
