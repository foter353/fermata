import { useRef } from 'react';
import { BACKDROP } from '../components/Ambience';
import { Options, Row } from '../components/bits';
import { Icon } from '../components/Icon';
import { saveNamed } from '../lib/covers';
import { ICONS, iconUrl } from '../lib/icons';
import { ornamentUrl } from '../lib/ornament';
import { ACCENTS, BASES, patternOf, STYLES, type StyleId } from '../lib/theme';
import { openDialog, toast } from '../stores/ui';
import { useSettings, type Settings } from '../stores/settings';

function Swatches({ label, value, list, onChange, extra }: { label: string; value: string; list: string[]; onChange: (v: string) => void; extra?: [string, string][] }) {
  const custom = value.startsWith('#') && !list.includes(value);
  return (
    <div className="swatches" role="group" aria-label={label}>
      {[['', 'По стилю'], ...(extra ?? [])].map(([v, name]) => <button key={name} className="word" aria-pressed={value === v} onClick={() => onChange(v)}>{name}</button>)}
      {list.map((c) => <button key={c} style={{ background: c }} aria-label={`Цвет ${c}`} aria-pressed={value === c} onClick={() => onChange(c)} />)}
      <label className="own" title="Свой цвет" data-on={custom} style={custom ? { background: value } : undefined}><Icon name="palette" size={19} /><input id={`color-${label}`} type="color" aria-label={`${label}: свой цвет`} value={value.startsWith('#') ? value : '#d9b56c'} onChange={(e) => onChange(e.target.value)} /></label>
    </div>
  );
}

/** Шрифт названий, если он свой. */
const FACE: Partial<Record<StyleId, string>> = { cloth: 'Alegreya Variable', paper: 'Alegreya Variable', luxury: 'Playfair Display Variable' };
const PLAIN: Partial<Settings> = { base: '', accent: '', shape: 'auto', art: 'plain', size: 'normal', background: 'style' };

export function Design() {
  const s = useSettings();
  const file = useRef<HTMLInputElement>(null);
  const backdrop = async (f?: File) => {
    if (!f) return;
    try {
      await saveNamed(BACKDROP, f, 1600, false);
      s.set({ background: 'cover' }); // смена значения заставляет фон перечитать картинку
      setTimeout(() => s.set({ background: 'own' }));
    } catch (e) { toast((e as Error).message, { kind: 'error' }); }
  };
  return (
    <>
      <h1>Оформление</h1>
      <section><h2>Стиль</h2>
        <div className="styles">{STYLES.map((x, i) => (
          <button key={x.id} aria-pressed={s.style === x.id} onClick={() => s.set({ style: x.id, base: '', accent: '' })}>
            <span className="mock" style={{ background: x.bg, color: x.ink }} aria-hidden="true">
              {patternOf(x.id) && <i className="mock-pattern" style={{ backgroundImage: patternOf(x.id) }} />}
              <img src={ornamentUrl(`ornament-${i * 7 + 3}`)} alt="" /><em style={{ fontFamily: FACE[x.id] ?? 'inherit', fontWeight: FACE[x.id] ? 500 : 700 }}>Нашид</em><u style={{ background: x.accent }} /><s style={{ background: x.accent }} />
            </span>
            <b>{x.name}</b><span>{x.note}</span>
          </button>
        ))}</div>
      </section>
      <div className="settings">
        <section><h2>Цвета</h2>
          <Row title="Основной цвет" text="Оттенок фона и панелей."><Swatches label="Основной цвет" value={s.base} list={BASES} onChange={(base) => s.set({ base })} /></Row>
          <Row title="Акцент" text="Кнопки, полоса воспроизведения, выбранные пункты."><Swatches label="Акцент" value={s.accent} list={ACCENTS} onChange={(accent) => s.set({ accent })} extra={[['cover', 'Из обложки']]} /></Row>
        </section>
        <section><h2>Форма и размер</h2>
          <Row title="Форма карточек"><Options label="Форма карточек" value={s.shape} onChange={(shape) => s.set({ shape })} items={[['auto', 'По стилю', 'auto'], ['sharp', 'Прямые', 'square'], ['soft', 'Мягкие', 'rounded'], ['round', 'Круглее', 'circle'], ['arch', 'Арка', 'arch']]} /></Row>
          <Row title="Стиль обложек"><Options label="Стиль обложек" value={s.art} onChange={(art) => s.set({ art })} items={[['plain', 'Обычные', 'rounded'], ['shadow', 'С тенью', 'shadow'], ['frame', 'В рамке', 'frame'], ['disc', 'Пластинка', 'album']]} /></Row>
          <Row title="Размер элементов"><Options label="Размер элементов" value={s.size} onChange={(size) => s.set({ size })} items={[['small', 'Компактный', 'q1'], ['normal', 'Обычный', 'q2'], ['large', 'Крупный', 'q3']]} /></Row>
        </section>
        <section><h2>Фон и эффекты</h2>
          <Row title="Снег, туман и глубина" text="Каждый эффект включается и настраивается отдельно."><a className="btn" href="#/effects"><Icon name="snow" size={18} />Настроить</a></Row>
          <Row title="Фон" text="Поверх всегда ложится мягкий цвет текущей обложки."><Options label="Фон" value={s.background} onChange={(b) => (b === 'own' ? file.current?.click() : s.set({ background: b }))} items={[['style', 'По стилю', 'star'], ['cover', 'Обложка', 'album'], ['own', 'Своё фото', 'image']]} />
            <input id="backdrop" ref={file} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; void backdrop(f); }} /></Row>
          <Row title="Нагрузка" text="«Лёгкая» отключает размытие и длинные анимации: так быстрее на слабых телефонах."><Options label="Нагрузка" value={s.effects} onChange={(effects) => s.set({ effects })} items={[['auto', 'Сама', 'device'], ['full', 'Полная', 'star'], ['light', 'Лёгкая', 'bolt']]} /></Row>
          <button className="link" onClick={() => { s.set(PLAIN); toast('Настройки стиля сброшены'); }}>Вернуть всё как задумано в стиле</button>
        </section>
        <section id="icons"><h2>Иконка приложения</h2>
          <div className="icons" role="group" aria-label="Иконка приложения">{ICONS.map((i) => <button key={i.id} aria-pressed={s.icon === i.id} onClick={() => s.set({ icon: i.id })}><img src={iconUrl(i.id)} alt="" /><span>{i.name}</span></button>)}</div>
          <IconHelp />
        </section>
      </div>
    </>
  );
}

/** Сайт не может сам перерисовать значок на экране телефона, поэтому честно говорим, что сделать. */
function IconHelp() {
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const installed = matchMedia('(display-mode: standalone)').matches || Boolean((navigator as { standalone?: boolean }).standalone);
  return (
    <div className="notice">
      {ios ? (installed
        ? <><p><b>Внутри приложения иконка уже новая.</b> Значок на экране «Домой» iPhone запоминает при установке и менять его программам не разрешает. Чтобы обновить:</p>
          <ol><li><button className="link" onClick={() => openDialog({ kind: 'backup' })}>Сделайте резервную копию</button>. Это важно: вместе со значком iPhone удалит и музыку.</li><li>Удалите значок и откройте сайт в Safari.</li><li>Выберите иконку здесь, затем «Поделиться» → «На экран „Домой“».</li><li>Откройте приложение и восстановите копию в настройках.</li></ol></>
        : <p><b>Выберите иконку до установки.</b> Затем «Поделиться» → «На экран „Домой“»: на экране появится именно она.</p>)
        : installed ? <p><b>Внутри приложения иконка уже новая.</b> Значок на экране Chrome обновит сам, обычно в течение суток после следующего запуска, и может спросить разрешение. Удалять приложение не нужно.</p>
          : <p><b>Выберите иконку до установки.</b> Затем меню браузера → «Установить приложение» или «Добавить на главный экран».</p>}
    </div>
  );
}
