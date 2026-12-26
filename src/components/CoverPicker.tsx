import { useEffect, useRef, useState } from 'react';
import collection from '../data/covers.json';
import { saveCover } from '../lib/covers';
import { findPictures, loadPicture, TOPICS, type Picture } from '../lib/commons';
import { ornamentUrl } from '../lib/ornament';
import { rasterize } from '../lib/paint';
import { catalogOf } from '../lib/catalog';
import { songs } from '../lib/text';
import { useLibrary } from '../stores/library';
import { toast, useUi, type CoverTarget } from '../stores/ui';
import type { Credit } from '../types';
import { Chips, Empty } from './bits';
import { CoverEditor } from './CoverEditor';
import { Icon } from './Icon';
import { Sheet } from './Sheet';

interface Item { id: string; cat: string; title: string; author?: string; license?: string; licenseUrl?: string; source?: string; page?: string }
const ITEMS = collection as Item[];
const CATS: [string, string][] = [['all', 'Все'], ['mosque', 'Мечети'], ['geometry', 'Геометрия'], ['arabesque', 'Арабески'], ['moon', 'Полумесяц'], ['nature', 'Природа'], ['calligraphy', 'Каллиграфия'], ['ornament', 'Узоры']];
/** Узоры приложение рисует само; берём по одному каждого цвета и рисунка. */
const ORNAMENTS = Array.from({ length: 48 }, (_, i) => `ornament-${i * 7}`);

interface Draft { image: Blob; credit?: Credit }

/** Ставит обложку и сообщает, что изменилось. id = undefined возвращает стандартную. */
async function apply(target: CoverTarget, coverId: string | undefined, whole: boolean) {
  const lib = useLibrary.getState();
  if (target.kind === 'tracks') await lib.patchMany(target.ids, (t) => ({ coverId: coverId ?? t.ownCoverId }));
  else if (target.kind === 'playlist') await lib.updatePlaylist(target.id, { coverId });
  else {
    await lib.updateAlbum(target.id, { coverId });
    if (whole) {
      const list = catalogOf(lib.tracks, lib.albums).inAlbum(target.id);
      // У альбома общая обложка: свои обложки нашидов убираем, чтобы показывалась она.
      await lib.patchMany(list.map((t) => t.id), (t) => ({ coverId: coverId ? undefined : t.ownCoverId }));
    }
  }
  await lib.sweepCovers();
}

export function CoverPicker({ target, onClose }: { target: CoverTarget; onClose: () => void }) {
  const [tab, setTab] = useState<'ready' | 'web'>('ready');
  const [cat, setCat] = useState('all');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState('');
  const [whole, setWhole] = useState(true);
  const file = useRef<HTMLInputElement>(null);

  const take = async (key: string, load: () => Promise<Draft>) => {
    if (busy) return;
    setBusy(key);
    try {
      setDraft(await load());
    } catch (e) {
      toast((e as Error).message || 'Не удалось открыть картинку', { kind: 'error' });
    } finally {
      setBusy('');
    }
  };
  const ready = (x: Item) => take(x.id, async () => {
    const res = await fetch(`./covers/${x.id}.webp`).catch(() => null);
    if (!res?.ok) throw new Error('Обложка ещё не загружена. Проверьте подключение к интернету');
    return { image: await res.blob(), credit: x.source ? { title: x.title, author: x.author, license: x.license, licenseUrl: x.licenseUrl, source: x.source, page: x.page } : undefined };
  });
  const save = async (image: Blob) => {
    try {
      const id = await saveCover(image);
      if (draft?.credit) useLibrary.getState().addCredit(id, draft.credit);
      await apply(target, id, whole);
      onClose();
      toast('Обложка обновлена');
    } catch (e) {
      toast((e as Error).message, { kind: 'error' });
    }
  };
  const reset = async () => {
    await apply(target, undefined, whole);
    onClose();
    toast('Вернули стандартную обложку');
  };

  if (draft) return <CoverEditor image={draft.image} credit={draft.credit} onCancel={() => setDraft(null)} onSave={save} />;
  return (
    <Sheet title="Обложка" onClose={onClose} tall>
      <div className="sheet-top"><h3>Обложка{target.kind === 'tracks' && target.ids.length > 1 ? `: ${songs(target.ids.length)}` : ''}</h3><button className="icon-btn dim" aria-label="Закрыть" onClick={onClose}><Icon name="close" /></button></div>
      <div className="btns fit">
        <button className="btn" onClick={() => file.current?.click()}><Icon name="image" size={18} />Моя картинка</button>
        <button className="btn" onClick={() => void reset()}><Icon name="retry" size={18} />Стандартная</button>
      </div>
      <input id="cover-file" ref={file} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void take('file', async () => { await createImageBitmap(f).then((b) => b.close(), () => { throw new Error('Не удалось прочитать изображение'); }); return { image: f }; }); }} />
      {target.kind === 'album' && <label className="check"><input type="checkbox" checked={whole} onChange={(e) => setWhole(e.target.checked)} />Для всех нашидов альбома</label>}
      <Chips label="Источник" value={tab} onChange={setTab} items={[['ready', 'Коллекция'], ['web', 'Найти в интернете']]} />
      {tab === 'ready' ? <>
        <Chips label="Раздел коллекции" value={cat} onChange={setCat} items={CATS} />
        <div className="gallery">
          {cat !== 'ornament' && ITEMS.filter((x) => cat === 'all' || x.cat === cat).map((x) => <button key={x.id} className={busy === x.id ? 'busy' : ''} aria-label={x.title} title={x.title} onClick={() => void ready(x)}><img src={`./covers/t/${x.id}.webp`} alt="" loading="lazy" decoding="async" /><span>{x.title}</span></button>)}
          {(cat === 'all' || cat === 'ornament') && ORNAMENTS.map((seed) => <button key={seed} aria-label="Узор" onClick={() => void take(seed, async () => ({ image: await rasterize(ornamentUrl(seed)) }))}><img src={ornamentUrl(seed)} alt="" loading="lazy" decoding="async" /></button>)}
        </div>
      </> : <Web busy={busy} onPick={(p) => void take(p.id, async () => ({ image: await loadPicture(p), credit: p.credit }))} />}
    </Sheet>
  );
}

/** Плитка найденной картинки. Если сервер занят, пробует ещё несколько раз с растущей паузой, а потом исчезает. */
function Found({ picture, busy, onPick }: { picture: Picture; busy: boolean; onPick: () => void }) {
  const [state, set] = useState<{ tries: number; on: boolean; wait: boolean }>({ tries: 0, on: false, wait: false });
  useEffect(() => {
    if (!state.wait) return;
    const id = setTimeout(() => set((s) => ({ ...s, wait: false })), 1500 * 2 ** state.tries + Math.random() * 1500);
    return () => clearTimeout(id);
  }, [state.wait, state.tries]);
  if (state.tries > 4) return null;
  return (
    <button className={busy ? 'busy' : ''} aria-label={picture.credit.title} title={picture.credit.title} onClick={onPick}>
      {!state.wait && <img key={state.tries} src={picture.thumb} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" style={{ opacity: state.on ? undefined : 0 }} onLoad={() => set((s) => ({ ...s, on: true }))} onError={() => set((s) => ({ tries: s.tries + 1, on: false, wait: true }))} />}
    </button>
  );
}

function Web({ busy, onPick }: { busy: string; onPick: (p: Picture) => void }) {
  const [text, setText] = useState('');
  const [query, setQuery] = useState(TOPICS[0][1]);
  const [state, set] = useState<{ list: Picture[]; next: number | null; loading: boolean; error?: string }>({ list: [], next: 0, loading: true });
  const ctrl = useRef<AbortController>(undefined);
  const load = async (q: string, offset: number) => {
    ctrl.current?.abort();
    const mine = (ctrl.current = new AbortController());
    set((s) => ({ list: offset ? s.list : [], next: s.next, loading: true }));
    try {
      const r = await findPictures(q, offset, mine.signal);
      if (!mine.signal.aborted) set((s) => ({ list: [...s.list, ...r.list.filter((x) => !s.list.some((y) => y.id === x.id))], next: r.next, loading: false }));
    } catch (e) {
      if (!mine.signal.aborted) set((s) => ({ ...s, loading: false, error: (e as Error).message }));
    }
  };
  useEffect(() => { void load(query, 0); return () => ctrl.current?.abort(); }, [query]);
  return (
    <>
      <form className="find" role="search" onSubmit={(e) => { e.preventDefault(); if (text.trim()) setQuery(text.trim()); }}>
        <input id="picture-query" className="field" type="search" enterKeyHint="search" placeholder="Например, мечеть в Стамбуле" aria-label="Поиск картинок" value={text} onChange={(e) => setText(e.target.value)} />
        <button className="btn" disabled={!text.trim()}>Найти</button>
      </form>
      <Chips label="Темы" value={query} onChange={(q) => { setText(''); setQuery(q); }} items={TOPICS.map(([a, b]) => [b, a])} />
      <p className="hint">Свободные изображения Wikimedia Commons. Автор и лицензия сохраняются вместе с обложкой.</p>
      {state.error ? <Empty icon="globe" title="Не загрузилось" text={state.error}><button className="btn" onClick={() => void load(query, state.list.length ? state.next ?? 0 : 0)}>Повторить</button></Empty>
        : !state.loading && !state.list.length ? <Empty icon="search" title="Ничего не нашлось" text="Попробуйте другое слово. По-английски находится больше." />
          : <div className="gallery">{state.list.map((p) => <Found key={p.id} picture={p} busy={busy === p.id} onPick={() => onPick(p)} />)}{state.loading && Array.from({ length: 9 }, (_, i) => <i key={i} className="ghost-tile" />)}</div>}
      {!state.loading && state.next !== null && state.list.length > 0 && <div className="btns center"><button className="btn" onClick={() => void load(query, state.next!)}>Показать ещё</button></div>}
    </>
  );
}

export const openCover = (target: CoverTarget) => useUi.getState().open({ kind: 'cover', target });
