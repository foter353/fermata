import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useCover } from '../lib/covers';
import { ACCEPT, importFiles, useImport } from '../lib/import';
import { plural, songs } from '../lib/text';
import { sourceLabel } from '../providers';
import { go } from '../router';
import { saveToDevice, useDownloads } from '../stores/downloads';
import { setCover, useLibrary } from '../stores/library';
import { usePlayer } from '../stores/player';
import { toast, useUi, type Dialog } from '../stores/ui';
import type { Track } from '../types';
import { Cover } from './Cover';
import { Icon, type IconName } from './Icon';
import { PlaylistCover } from './PlaylistCover';

const close = () => useUi.getState().open(null);

function Sheet({ title, at, children, onClose = close }: { title: string; at?: { x: number; y: number }; children: ReactNode; onClose?: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const el = ref.current!;
    if (at && innerWidth >= 760) {
      const r = el.getBoundingClientRect();
      el.style.left = `${Math.max(12, Math.min(at.x - r.width, innerWidth - r.width - 12))}px`;
      el.style.top = `${Math.max(12, Math.min(at.y + 6, innerHeight - r.height - 12))}px`;
    }
    (el.querySelector<HTMLElement>('[data-focus]') ?? el).focus();
    return () => before?.focus?.();
  }, []);
  const trap = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); return onClose(); }
    if (e.key !== 'Tab') return;
    const list = [...ref.current!.querySelectorAll<HTMLElement>('button:not(:disabled),input,a[href],select')].filter((x) => x.offsetParent);
    const edge = e.shiftKey ? list[0] : list.at(-1);
    if (document.activeElement === edge || document.activeElement === ref.current && e.shiftKey) { e.preventDefault(); (e.shiftKey ? list.at(-1) : list[0])?.focus(); }
  };
  return (
    <div className={`scrim ${at ? 'pop' : ''}`} onClick={(e) => e.target === e.currentTarget && onClose()} onContextMenu={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); onClose(); } }}>
      <div className="sheet" ref={ref} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} onKeyDown={trap}>{children}</div>
    </div>
  );
}

const Item = ({ icon, children, run, danger }: { icon: IconName; children: ReactNode; run: () => void; danger?: boolean }) => (
  <button className={`item ${danger ? 'danger' : ''}`} onClick={() => { close(); run(); }}><Icon name={icon} size={21} />{children}</button>
);

function TrackMenu({ track: given, at, playlistId }: Extract<Dialog, { kind: 'menu' }>) {
  const lib = useLibrary();
  const jobs = useDownloads();
  const track = lib.tracks[given.id] ?? given;
  const fav = lib.favorites.has(track.id);
  const p = usePlayer.getState();
  const job = jobs.jobs[track.id];
  const nav = (name: string, id: string) => { useUi.getState().setPlayer(false); go(name, id); };
  const confirmRemove = () => useUi.getState().open({
    kind: 'confirm', title: `Удалить «${track.title}» из моей музыки?`, ok: 'Удалить', run: () => void lib.remove(track.id),
    text: track.file ? 'Файл будет удалён из приложения, а трек исчезнет из плейлистов. Оригинал на устройстве останется.' : 'Трек исчезнет также из любимого и плейлистов.',
  });
  return (
    <Sheet title={track.title} at={at}>
      <div className="sheet-head"><Cover src={track.artwork} coverId={track.coverId} seed={track.album ?? track.title} /><span className="names"><b>{track.title}</b><span>{track.artist}</span><small>{track.source === 'local' ? track.file?.name : [sourceLabel(track.source), track.license].filter(Boolean).join(' · ')}</small></span></div>
      <Item icon="next2" run={() => { p.playNext([track]); toast('Прозвучит следующим'); }}>Слушать следующим</Item>
      <Item icon="queue" run={() => { p.enqueue([track]); toast('Добавлено в очередь'); }}>Добавить в очередь</Item>
      <Item icon="playlist" run={() => useUi.getState().open({ kind: 'addTo', tracks: [track] })}>Добавить в плейлист…</Item>
      <Item icon={fav ? 'heartOn' : 'heart'} run={() => void lib.toggleFavorite(track)}>{fav ? 'Убрать из любимого' : 'В любимое'}</Item>
      {!track.inLibrary && <Item icon="plus" run={() => { void lib.add(track); toast('Добавлено в «Мою музыку»'); }}>Добавить в мою музыку</Item>}
      <hr />
      {track.downloadable && !track.file && !job && <Item icon="download" run={() => jobs.start(track)}>Скачать</Item>}
      {job && <Item icon="close" run={() => jobs.cancel(track.id)}>Отменить загрузку</Item>}
      {track.file && <Item icon="save" run={() => void saveToDevice(track.id)}>Сохранить файл на устройство</Item>}
      {track.inLibrary && <Item icon="edit" run={() => useUi.getState().open({ kind: 'edit', track })}>Изменить данные</Item>}
      {track.albumId ? <Item icon="album" run={() => nav('album', track.albumId!)}>К альбому</Item> : track.source === 'local' && track.album && <Item icon="album" run={() => nav('my-album', track.album!)}>К альбому</Item>}
      {track.source === 'local' ? <Item icon="profile" run={() => nav('my-artist', track.artist)}>К исполнителю</Item> : track.artistId && <Item icon="profile" run={() => nav('artist', track.artistId!)}>К исполнителю</Item>}
      {track.externalUrl && <a className="item" href={track.externalUrl} target="_blank" rel="noreferrer" onClick={close}><Icon name="external" size={21} />Открыть в {sourceLabel(track.source)}</a>}
      {(playlistId || track.origin === 'downloaded' || track.inLibrary) && <hr />}
      {playlistId && <Item icon="close" danger run={() => { const pl = lib.playlists.find((x) => x.id === playlistId); if (pl) void lib.updatePlaylist(playlistId, { trackIds: pl.trackIds.filter((t) => t !== track.id) }); }}>Убрать из плейлиста</Item>}
      {track.origin === 'downloaded' && <Item icon="trash" danger run={() => void lib.removeFile(track.id)}>Удалить загрузку</Item>}
      {track.inLibrary && <Item icon="trash" danger run={confirmRemove}>Удалить из моей музыки</Item>}
    </Sheet>
  );
}

function AddTo({ tracks }: { tracks: Track[] }) {
  const { playlists, addToPlaylist, createPlaylist } = useLibrary();
  const add = async (id: string, name: string) => {
    close();
    const n = await addToPlaylist(id, tracks);
    toast(n ? `Добавлено в «${name}»` : `Уже есть в «${name}»`);
  };
  return (
    <Sheet title="Добавить в плейлист">
      <h3>Добавить в плейлист</h3>
      <Item icon="plus" run={() => useUi.getState().open({ kind: 'prompt', title: 'Новый плейлист', value: '', placeholder: 'Название', ok: 'Создать', run: (name) => { void createPlaylist(name, tracks); toast(`Добавлено в «${name}»`); } })}>Новый плейлист…</Item>
      {playlists.map((p) => <button className="item tall" key={p.id} onClick={() => void add(p.id, p.name)}><PlaylistCover playlist={p} /><span className="names"><b>{p.name}</b><span>{songs(p.trackIds.length)}</span></span></button>)}
    </Sheet>
  );
}

function Prompt({ title, value, placeholder, ok, run }: Extract<Dialog, { kind: 'prompt' }>) {
  const [v, set] = useState(value);
  return (
    <Sheet title={title}>
      <form onSubmit={(e) => { e.preventDefault(); if (!v.trim()) return; close(); run(v.trim()); }}>
        <h3>{title}</h3>
        <input id="prompt" className="field" data-focus value={v} maxLength={80} placeholder={placeholder} aria-label={placeholder ?? title} onChange={(e) => set(e.target.value)} />
        <div className="btns end"><button type="button" className="btn" onClick={close}>Отмена</button><button className="btn primary" disabled={!v.trim()}>{ok}</button></div>
      </form>
    </Sheet>
  );
}

const Confirm = ({ title, text, ok, run }: Extract<Dialog, { kind: 'confirm' }>) => (
  <Sheet title={title}><h3>{title}</h3>{text && <p className="muted">{text}</p>}<div className="btns end"><button className="btn" data-focus onClick={close}>Отмена</button><button className="btn primary" onClick={() => { close(); run(); }}>{ok}</button></div></Sheet>
);

function Edit({ track }: { track: Track }) {
  const [form, set] = useState({ title: track.title, artist: track.artist, album: track.album ?? '' });
  const [image, setImage] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  useEffect(() => { if (!image) return; const u = URL.createObjectURL(image); setPreview(u); return () => URL.revokeObjectURL(u); }, [image]);
  const stored = useCover(track.coverId);
  const save = async () => {
    await useLibrary.getState().patch(track.id, { title: form.title.trim() || track.title, artist: form.artist.trim() || track.artist, album: form.album.trim() || undefined });
    try {
      if (image) await setCover({ track }, image);
      close();
      toast('Изменения сохранены');
    } catch (e) { toast((e as Error).message, { kind: 'error' }); }
  };
  const field = (k: keyof typeof form, label: string) => <label className="labelled">{label}<input id={`edit-${k}`} className="field" value={form[k]} onChange={(e) => set({ ...form, [k]: e.target.value })} /></label>;
  return (
    <Sheet title="Изменить данные">
      <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <h3>Данные трека</h3>
        <label className="pick-cover"><Cover src={preview || stored || track.artwork} seed={form.album || form.title} /><span className="btn">Выбрать обложку</span><input id="edit-cover" type="file" accept="image/*" className="sr" onChange={(e) => setImage(e.target.files?.[0] ?? null)} /></label>
        {field('title', 'Название')}{field('artist', 'Исполнитель')}{field('album', 'Альбом')}
        <div className="btns end"><button type="button" className="btn" onClick={close}>Отмена</button><button className="btn primary">Сохранить</button></div>
      </form>
    </Sheet>
  );
}

const folderSupported = 'webkitdirectory' in document.createElement('input') && !/iPhone|iPod/.test(navigator.userAgent);

function Import() {
  const { report, close: reset } = useImport();
  const files = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  const take = (el: HTMLInputElement) => { const list = [...(el.files ?? [])]; el.value = ''; if (list.length) void importFiles(list); };
  const done = () => { close(); if (!report?.running) reset(); };
  return (
    <Sheet title="Добавить музыку" onClose={done}>
      <h3>{report ? (report.running ? 'Добавляем музыку' : report.added.length ? 'Готово' : 'Ничего не добавлено') : 'Добавить музыку'}</h3>
      {!report && <>
        <p className="muted">MP3, M4A, AAC, WAV, FLAC, OGG, Opus и другие форматы, которые умеет ваш браузер. Файлы остаются только на этом устройстве.</p>
        <button className="item tall" data-focus onClick={() => files.current?.click()}><Icon name="file" size={26} /><span className="names"><b>Выбрать файлы</b><span>Можно сразу несколько</span></span></button>
        {folderSupported && <button className="item tall" onClick={() => folder.current?.click()}><Icon name="folder" size={26} /><span className="names"><b>Выбрать папку</b><span>Со всеми вложенными папками</span></span></button>}
        <p className="muted only-wide">Файлы и папки можно просто перетащить в окно приложения.</p>
      </>}
      {report && <>
        <div className="progress" role="progressbar" aria-valuenow={report.done} aria-valuemax={report.total}><i style={{ width: `${report.total ? (report.done / report.total) * 100 : 100}%` }} /></div>
        <p className="muted" role="status">{report.running ? `${report.done} из ${report.total}${report.current ? `: ${report.current}` : ''}` : [report.added.length && `Добавлено: ${songs(report.added.length)}`, report.duplicates && `уже были: ${report.duplicates}`].filter(Boolean).join(', ')}</p>
        {report.failed.length > 0 && <div className="fails"><b>Не удалось добавить: {plural(report.failed.length, 'файл', 'файла', 'файлов')}</b>{report.failed.slice(0, 50).map((f, i) => <p key={i}>{f.name} <span>{f.reason}</span></p>)}</div>}
        {!report.running && <div className="btns end"><button className="btn" onClick={reset}>Добавить ещё</button><button className="btn primary" onClick={() => { done(); if (report.added.length) go('library', 'imported'); }}>{report.added.length ? 'Открыть мою музыку' : 'Закрыть'}</button></div>}
      </>}
      <input id="import-files" ref={files} type="file" multiple accept={ACCEPT} hidden onChange={(e) => take(e.target)} />
      <input id="import-folder" ref={(el) => { folder.current = el; el?.setAttribute('webkitdirectory', ''); }} type="file" multiple hidden onChange={(e) => take(e.target)} />
    </Sheet>
  );
}

export function Dialogs() {
  const d = useUi((s) => s.dialog);
  if (!d) return null;
  switch (d.kind) {
    case 'menu': return <TrackMenu key={d.track.id} {...d} />;
    case 'addTo': return <AddTo {...d} />;
    case 'edit': return <Edit {...d} />;
    case 'prompt': return <Prompt key={d.title} {...d} />;
    case 'confirm': return <Confirm key={d.title} {...d} />;
    case 'import': return <Import />;
  }
}

export function Toasts() {
  const { toasts, dismiss } = useUi();
  return <div className="toasts" role="status" aria-live="polite">{toasts.map((t) => <div className={`toast ${t.kind ?? ''}`} key={t.id}><span>{t.text}</span>{t.action && <button onClick={() => { dismiss(t.id); t.action!.run(); }}>{t.action.label}</button>}</div>)}</div>;
}
