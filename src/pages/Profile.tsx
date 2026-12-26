import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Options } from '../components/bits';
import { BACKDROP } from '../components/Ambience';
import { Icon, type IconName } from '../components/Icon';
import { db } from '../db';
import { dropCover, saveBackdrop, saveCover, useCover } from '../lib/covers';
import { bytes, plural, songs } from '../lib/text';
import { serverConfig } from '../providers/config';
import { go } from '../router';
import { useLibrary } from '../stores/library';
import { canSetVolume } from '../stores/player';
import { useSettings } from '../stores/settings';
import { toast, useUi } from '../stores/ui';
import type { Quality, Track } from '../types';

export const AVATAR = 'avatar';
export function Avatar({ size, version = 0 }: { size: number; version?: number }) {
  const name = useSettings((s) => s.name);
  const url = useCover(version >= 0 ? AVATAR : undefined);
  return <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.42 }}>{url ? <img src={url} alt="" /> : name ? name[0].toUpperCase() : <Icon name="profile" size={size * 0.6} />}</span>;
}

const Row = ({ title, text, children }: { title: string; text?: ReactNode; children?: ReactNode }) => <div className="set"><div><b>{title}</b>{text && <p>{text}</p>}</div>{children}</div>;
const Toggle = ({ title, text, value, onChange, id }: { title: string; text?: string; value: boolean; onChange: (v: boolean) => void; id: string }) => (
  <label className="set" htmlFor={id}><div><b>{title}</b>{text && <p>{text}</p>}</div><input id={id} type="checkbox" role="switch" className="switch" checked={value} onChange={(e) => onChange(e.target.checked)} /></label>
);
const QUALITY: [Quality, string, IconName][] = [['low', 'Экономия', 'q1'], ['standard', 'Стандарт', 'q2'], ['max', 'Максимум', 'q3']];

export function Profile() {
  const s = useSettings();
  const lib = useLibrary();
  const [version, setVersion] = useState(0);
  const [usage, setUsage] = useState<{ cache: number; quota?: number }>({ cache: 0 });
  const [checking, setChecking] = useState(false);
  const [jamendo, setJamendo] = useState(false);
  const hasAvatar = Boolean(useCover(AVATAR));
  const all = Object.values(lib.tracks);
  const down = all.filter((t) => t.origin === 'downloaded' && t.file);
  const imp = all.filter((t) => t.origin === 'imported' && t.file);
  const sum = (l: typeof all) => l.reduce((n, t) => n + t.file!.size, 0);
  const confirm = (title: string, text: string, ok: string, run: () => void) => useUi.getState().open({ kind: 'confirm', title, text, ok, run });

  const measure = useCallback(async () => {
    const cache = (await (await db).getAll('cache')).reduce((n, e) => n + JSON.stringify(e.data).length * 2, 0);
    const est = await navigator.storage?.estimate?.().catch(() => undefined);
    setUsage({ cache, quota: est?.quota && est.quota - (est.usage ?? 0) });
  }, []);
  useEffect(() => { void measure(); }, [measure, lib.tracks]);
  useEffect(() => { void serverConfig().then((c) => setJamendo(Boolean(c?.jamendo))); }, []);

  const avatar = async (file?: File) => {
    if (!file) return;
    try { await saveCover(file, AVATAR); setVersion(-1); setTimeout(() => setVersion(version + 1)); dispatchEvent(new Event('avatar')); } catch (e) { toast((e as Error).message, { kind: 'error' }); }
  };
  const backdrop = async (el: HTMLInputElement) => {
    const file = el.files?.[0];
    el.value = '';
    if (!file) return;
    try {
      await saveBackdrop(file, BACKDROP);
      s.set({ background: 'cover' }); // смена значения заставляет фон перечитать картинку
      setTimeout(() => s.set({ background: 'own' }));
    } catch (e) { toast((e as Error).message, { kind: 'error' }); }
  };
  /** Сверяет записи библиотеки с реальными файлами. */
  const check = async () => {
    setChecking(true);
    const d = await db;
    const lost: Track[] = [];
    for (const t of all.filter((x) => x.file)) {
      const blob = await d.get('files', t.id);
      const ok = blob?.size === t.file!.size && (await blob.slice(0, 16).arrayBuffer().then((b) => b.byteLength > 0, () => false));
      if (!ok) lost.push(t);
    }
    setChecking(false);
    if (!lost.length) return toast('Все файлы на месте');
    confirm(`Недоступно: ${plural(lost.length, 'файл', 'файла', 'файлов')}`, `${lost.slice(0, 5).map((t) => t.title).join(', ')}. Убрать отметки об этих файлах? Импортированные треки нужно будет добавить заново.`, 'Убрать', () => lost.forEach((t) => void lib.removeFile(t.id)));
  };
  const used = sum(down) + sum(imp) + usage.cache || 1;

  return (
    <>
      <h1>Настройки</h1>
      <section className="me">
        <label className="avatar-pick" title="Сменить аватар"><Avatar size={88} version={version} /><input id="avatar" type="file" accept="image/*" className="sr" aria-label="Выбрать аватар" onChange={(e) => void avatar(e.target.files?.[0])} /><span><Icon name="edit" size={16} /></span></label>
        <div><label className="labelled" htmlFor="name">Как вас зовут<input id="name" className="field" value={s.name} maxLength={40} placeholder="Имя" autoComplete="given-name" onChange={(e) => s.set({ name: e.target.value })} /></label>
          {hasAvatar && <button className="link" onClick={async () => { await dropCover(AVATAR); setVersion(-1); setTimeout(() => setVersion(version + 1)); dispatchEvent(new Event('avatar')); }}>Убрать фото</button>}</div>
      </section>

      <div className="settings">
        <section><h2>Оформление</h2>
          <Row title="Фон" text="Поверх сцены всегда ложится цвет обложки, которая сейчас играет."><Options label="Фон" value={s.background} onChange={(b) => (b === 'own' ? document.getElementById('backdrop')?.click() : s.set({ background: b }))} items={[['alley', 'Аллея', 'tree'], ['cover', 'Обложка', 'album'], ['own', 'Своё фото', 'image']]} />
            <input id="backdrop" type="file" accept="image/*" hidden onChange={(e) => void backdrop(e.target)} /></Row>
          <Row title="Тема"><Options label="Тема" value={s.theme} onChange={(theme) => s.set({ theme })} items={[['dark', 'Тёмная', 'moon'], ['light', 'Светлая', 'sun'], ['system', 'Как в системе', 'device']]} /></Row>
        </section>
        <section><h2>Воспроизведение</h2>
          <Row title="Качество" text="Выбор есть у Internet Archive и Jamendo. Audius всегда отдаёт до 320 кбит/с, фрагменты Deezer — как есть."><Options label="Качество воспроизведения" value={s.quality} onChange={(quality) => s.set({ quality })} items={QUALITY} /></Row>
          <Row title="Скорость"><Options label="Скорость" value={String(s.rate)} onChange={(r) => s.set({ rate: Number(r) })} items={[['0.75', '0,75×', 'q1'], ['1', 'Обычная', 'play'], ['1.25', '1,25×', 'q2'], ['1.5', '1,5×', 'q3']]} /></Row>
          <Toggle id="autoplay" title="Автовоспроизведение похожей музыки" text="Когда очередь закончится, заиграют похожие полные треки." value={s.autoplay} onChange={(autoplay) => s.set({ autoplay })} />
          <Toggle id="skip-previews" title="Пропускать 30-секундные фрагменты" text="В очередь попадут только песни, которые можно слушать целиком." value={s.skipPreviews} onChange={(skipPreviews) => s.set({ skipPreviews })} />
          {!canSetVolume && <Row title="Громкость" text="На iPhone и iPad её меняют кнопками устройства: сайтам управлять громкостью запрещено." />}
        </section>
        <section><h2>Загрузки</h2>
          <Toggle id="auto-download" title="Автоматически скачивать точные совпадения" text="Если запрос точно совпал с названием песни и её разрешено скачивать, загрузка начнётся сама. Отменить можно сразу." value={s.autoDownload} onChange={(autoDownload) => s.set({ autoDownload })} />
          <Toggle id="save-device" title="Сохранять копию в файлы устройства" text="Помимо офлайн-копии в приложении файл попадёт в папку загрузок." value={s.saveToDevice} onChange={(saveToDevice) => s.set({ saveToDevice })} />
          <Row title="Качество загрузки" text="«Максимум» — исходный файл автора, часто WAV или FLAC на десятки мегабайт."><Options label="Качество загрузки" value={s.downloadQuality} onChange={(downloadQuality) => s.set({ downloadQuality })} items={QUALITY} /></Row>
        </section>
        <section><h2>Хранилище</h2>
          <div className="storage" role="img" aria-label="Занятое место"><i style={{ width: `${(sum(down) / used) * 100}%`, background: 'var(--tint)' }} /><i style={{ width: `${(sum(imp) / used) * 100}%`, background: 'var(--ink)' }} /><i style={{ width: `${(usage.cache / used) * 100}%`, background: 'var(--ink3)' }} /></div>
          <Row title={`Загрузки: ${bytes(sum(down))}`} text={songs(down.length)}><span className="btns"><button className="btn" onClick={() => go('downloads')}>Открыть</button><button className="btn" disabled={!down.length} onClick={() => confirm('Удалить все загрузки?', `Освободится ${bytes(sum(down))}. Любимое и плейлисты сохранятся.`, 'Удалить', () => void (async () => { for (const t of down) await lib.removeFile(t.id); toast('Загрузки удалены'); })())}>Удалить все</button></span></Row>
          <Row title={`Импортировано: ${bytes(sum(imp))}`} text={songs(imp.length)}><button className="btn" onClick={() => go('library', 'imported')}>Открыть</button></Row>
          <Row title={`Кэш каталогов: ${bytes(usage.cache)}`} text="Сохранённые подборки и страницы альбомов. Музыку очистка не затронет."><button className="btn" onClick={async () => { await (await db).clear('cache'); await measure(); toast('Кэш очищен'); }}>Очистить</button></Row>
          <Row title="Проверка файлов" text="Убедиться, что все сохранённые песни читаются."><button className="btn" disabled={checking || !(down.length + imp.length)} onClick={() => void check()}>{checking ? 'Проверяем…' : 'Проверить'}</button></Row>
          {usage.quota !== undefined && <p className="muted">Браузер разрешает занять ещё около {bytes(usage.quota)}.</p>}
        </section>
        <section><h2>История</h2>
          <Row title="Прослушивания" text="По ним строятся рекомендации. Хранятся только на этом устройстве."><button className="btn" disabled={!lib.history.length} onClick={() => confirm('Очистить историю?', 'Рекомендации начнут подбираться заново.', 'Очистить', lib.clearHistory)}>Очистить</button></Row>
        </section>
        <section><h2>Источники музыки</h2>
          <Row title="Deezer и Apple Music" text="Официальный каталог: фрагменты по 30 секунд и ссылка на полную версию. Apple включается, если Deezer недоступен." />
          <Row title="Audius" text="Независимые авторы: песни целиком, загрузка там, где её разрешил автор." />
          <Row title="Internet Archive" text="Релизы нет-лейблов под лицензиями Creative Commons: слушать и скачивать можно всё." />
          {jamendo && <Row title="Jamendo" text="Музыка под Creative Commons с загрузкой, если её разрешил автор." />}
        </section>
      </div>
    </>
  );
}
