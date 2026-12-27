import { useCallback, useEffect, useRef, useState } from 'react';
import { Avatar, AVATAR } from '../components/Avatar';
import { Options, Row, Toggle } from '../components/bits';
import { Icon } from '../components/Icon';
import { db, keepStorage } from '../db';
import { dropCover, saveNamed, useCover } from '../lib/covers';
import { iconUrl } from '../lib/icons';
import { bytes, plural, songs } from '../lib/text';
import { styleOf } from '../lib/theme';
import { href } from '../router';
import { useLibrary } from '../stores/library';
import { canSetVolume } from '../stores/player';
import { useSettings } from '../stores/settings';
import { openDialog, toast } from '../stores/ui';
import type { Track } from '../types';

export function Settings() {
  const s = useSettings();
  const tracks = useLibrary((l) => l.tracks);
  const history = useLibrary((l) => l.history);
  const [version, setVersion] = useState(0);
  const [info, setInfo] = useState<{ covers: number; free?: number; safe?: boolean }>({ covers: 0 });
  const [checking, setChecking] = useState(false);
  const restore = useRef<HTMLInputElement>(null);
  const hasAvatar = Boolean(useCover(AVATAR));
  const all = Object.values(tracks);
  const audio = all.reduce((n, t) => n + t.file.size, 0);
  const last = Number(localStorage.getItem('fermata.backup'));

  const measure = useCallback(async () => {
    const d = await db;
    let covers = 0;
    for (const name of ['covers', 'thumbs'] as const) for (const b of await d.getAll(name)) covers += b.size;
    const est = await navigator.storage?.estimate?.().catch(() => undefined);
    setInfo({ covers, free: est?.quota && est.quota - (est.usage ?? 0), safe: await navigator.storage?.persisted?.().catch(() => undefined) });
  }, []);
  useEffect(() => { void measure(); }, [measure, tracks]);

  const redraw = () => { setVersion((v) => v + 1); dispatchEvent(new Event('avatar')); };
  const avatar = async (file?: File) => {
    if (!file) return;
    try { await saveNamed(AVATAR, file, 800, true); redraw(); } catch (e) { toast((e as Error).message, { kind: 'error' }); }
  };
  /** Сверяет записи библиотеки с реальными файлами. */
  const check = async () => {
    setChecking(true);
    const d = await db;
    const lost: Track[] = [];
    for (const t of all) {
      const blob = await d.get('files', t.id);
      if (blob?.size !== t.file.size || !(await blob.slice(0, 16).arrayBuffer().then((b) => b.byteLength > 0, () => false))) lost.push(t);
    }
    setChecking(false);
    if (!lost.length) return toast('Все файлы на месте');
    openDialog({ kind: 'confirm', title: `Не читается: ${plural(lost.length, 'файл', 'файла', 'файлов')}`, text: `${lost.slice(0, 5).map((t) => t.title).join(', ')}. Можно заменить аудиофайл через меню нашида или восстановить копию. Убрать эти записи из библиотеки?`, ok: 'Убрать', run: () => void useLibrary.getState().remove(lost.map((t) => t.id)) });
  };

  return (
    <>
      <h1>Настройки</h1>
      <section className="me">
        <label className="avatar-pick" title="Сменить фото"><Avatar key={version} size={88} /><input id="avatar" type="file" accept="image/*" className="sr" aria-label="Выбрать фото профиля" onChange={(e) => void avatar(e.target.files?.[0])} /><span><Icon name="edit" size={16} /></span></label>
        <div><label className="labelled" htmlFor="name">Как вас зовут<input id="name" className="field" value={s.name} maxLength={40} placeholder="Имя" autoComplete="given-name" onChange={(e) => s.set({ name: e.target.value })} /></label>
          {hasAvatar && <button className="link" onClick={async () => { await dropCover(AVATAR); redraw(); }}>Убрать фото</button>}</div>
      </section>
      <a className="design-link" href={href('design')}><img src={iconUrl(s.icon)} alt="" /><span className="names"><b>Оформление</b><span>{styleOf(s.style).name}, цвета, формы, иконка</span></span><Icon name="right" size={20} /></a>
      <a className="design-link fx" href={href('effects')}><span className="fx-badge"><Icon name="snow" size={26} /></span><span className="names"><b>Визуальные эффекты</b><span>{[s.snow && 'снег', s.fog && 'туман', s.depth && 'глубина'].filter(Boolean).join(', ') || 'всё выключено'}</span></span><Icon name="right" size={20} /></a>
      <div className="settings">
        <section><h2>Резервная копия</h2>
          <Row title="Сохранить библиотеку" text={last ? `Последняя копия: ${new Date(last).toLocaleDateString('ru', { day: 'numeric', month: 'long', year: 'numeric' })}` : 'Музыка хранится только на этом устройстве. Копия спасёт её, если вы смените телефон или очистите браузер.'}><button className="btn" disabled={!all.length} onClick={() => openDialog({ kind: 'backup' })}><Icon name="archive" size={18} />Создать копию</button></Row>
          <Row title="Восстановить" text="Из архива, созданного здесь."><button className="btn" onClick={() => restore.current?.click()}>Выбрать архив</button><input id="restore-file" ref={restore} type="file" accept=".zip,application/zip" hidden onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) openDialog({ kind: 'restore', file }); }} /></Row>
        </section>
        <section><h2>Воспроизведение</h2>
          <Row title="Скорость"><Options label="Скорость" value={String(s.rate)} onChange={(r) => s.set({ rate: Number(r) })} items={[['0.75', '0,75×', 'q1'], ['1', 'Обычная', 'play'], ['1.25', '1,25×', 'q2'], ['1.5', '1,5×', 'q3']]} /></Row>
          <Toggle id="autoplay" title="Продолжать после конца очереди" text="Заиграют другие нашиды из вашей библиотеки." value={s.autoplay} onChange={(autoplay) => s.set({ autoplay })} />
          {!canSetVolume && <Row title="Громкость" text="На iPhone и iPad её меняют кнопками устройства: сайтам управлять громкостью запрещено." />}
        </section>
        <section><h2>Хранилище</h2>
          <Row title={`Музыка: ${bytes(audio)}`} text={songs(all.length)}><a className="btn" href={href('library', 'songs')}>Открыть</a></Row>
          <Row title={`Обложки: ${bytes(info.covers)}`} text={info.free !== undefined ? `Браузер разрешает занять ещё около ${bytes(info.free)}.` : undefined} />
          <Row title={info.safe ? 'Защита включена' : 'Защита от очистки'} text={info.safe ? 'Браузер не удалит библиотеку при нехватке места.' : 'Браузер может стереть данные, если на устройстве кончится место. Попросите его этого не делать.'}>{!info.safe && <button className="btn" onClick={async () => { toast((await keepStorage()) ? 'Библиотека защищена' : 'Браузер пока отказал. Установите приложение на экран «Домой» и попробуйте снова'); await measure(); }}><Icon name="shield" size={18} />Защитить</button>}</Row>
          <Row title="Проверка файлов" text="Убедиться, что все нашиды читаются."><button className="btn" disabled={checking || !all.length} onClick={() => void check()}>{checking ? 'Проверяем…' : 'Проверить'}</button></Row>
        </section>
        <section><h2>О приложении</h2>
          <Row title="Только ваша музыка" text="Приложение не ищет и не загружает музыку из интернета. В сеть оно выходит за картинками, когда вы сами открываете поиск обложек." />
          <Row title="История прослушиваний" text="Хранится только на этом устройстве."><button className="btn" disabled={!history.length} onClick={() => openDialog({ kind: 'confirm', title: 'Очистить историю?', text: 'Счётчик и список прослушанного обнулятся. Музыка останется.', ok: 'Очистить', run: useLibrary.getState().clearHistory })}>Очистить</button></Row>
          <Row title="Авторы изображений" text="Музеи и фотографы, чьи работы вошли в коллекцию обложек."><button className="btn" onClick={() => openDialog({ kind: 'credits' })}>Открыть</button></Row>
        </section>
      </div>
    </>
  );
}
