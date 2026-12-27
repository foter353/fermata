import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Options } from '../components/bits';
import { TrackCover } from '../components/Cover';
import { Icon, type IconName } from '../components/Icon';
import { Slider } from '../components/Scrubber';
import { askTilt, REACH, tiltNeedsAsk, type DepthLevel } from '../effects/depth';
import { FogLayers, SnowLayer } from '../effects/Effects';
import { useStill } from '../effects/motion';
import { useCatalog } from '../lib/catalog';
import { defaults, useSettings, type Settings } from '../stores/settings';
import { toast } from '../stores/ui';

type Num = { [K in keyof Settings]: Settings[K] extends number ? K : never }[keyof Settings];

/** Рисует предпросмотр, только пока карточка на экране. */
function useVisible() {
  const ref = useRef<HTMLDivElement>(null);
  const [on, set] = useState(false);
  useEffect(() => {
    const watch = new IntersectionObserver(([e]) => set(e.isIntersecting));
    watch.observe(ref.current!);
    return () => watch.disconnect();
  }, []);
  return [ref, on] as const;
}

function Card({ id, icon, title, text, on, onToggle, preview, children }: { id: string; icon: IconName; title: string; text: string; on: boolean; onToggle: (v: boolean) => void; preview: (visible: boolean) => ReactNode; children: ReactNode }) {
  const [ref, visible] = useVisible();
  return (
    <section className={`fx-card ${on ? 'on' : ''}`} aria-labelledby={`${id}-title`}>
      <div className="fx-preview" ref={ref} aria-hidden="true">{preview(visible)}{!on && <span className="fx-off">Выключено</span>}</div>
      <label className="fx-head" htmlFor={id}><Icon name={icon} size={24} /><span><h2 id={`${id}-title`}>{title}</h2><p>{text}</p></span><input id={id} type="checkbox" role="switch" className="switch" checked={on} onChange={(e) => onToggle(e.target.checked)} /></label>
      <div className="fx-body">{children}</div>
    </section>
  );
}

function Tune({ name, label, hint }: { name: Num; label: string; hint?: string }) {
  const value = useSettings((s) => s[name]);
  return <label className="fx-tune" htmlFor={`fx-${name}`}><span>{label}{hint && <small>{hint}</small>}</span><output>{Math.round(value * 100)}%</output><Slider id={`fx-${name}`} label={label} value={value} onChange={(v) => useSettings.getState().set({ [name]: v })} /></label>;
}
const reset = (names: (keyof Settings)[]) => {
  useSettings.getState().set(Object.fromEntries(names.map((n) => [n, defaults[n]])) as Partial<Settings>);
  toast('Вернули обычные значения');
};

/** Маленькая сцена из слоёв: сама покачивается, чтобы разницу между уровнями было видно сразу. */
function DepthPreview({ level, on, visible }: { level: DepthLevel; on: boolean; visible: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const still = useStill();
  const track = useCatalog().all[0];
  useEffect(() => {
    const parts = [...root.current!.querySelectorAll<HTMLElement>('[data-k]')];
    const put = (x: number, y: number) => parts.forEach((p) => { p.style.translate = `${(x * Number(p.dataset.k)).toFixed(2)}px ${(y * Number(p.dataset.k)).toFixed(2)}px`; });
    if (!visible || !on || still) return put(0, 0);
    let raf = 0;
    const loop = (t: number) => { put(Math.sin(t / 1300) * REACH[level], Math.cos(t / 1900) * REACH[level] * 0.4); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [level, on, visible, still]);
  return (
    <div className="fx-depth" ref={root}>
      <i data-k=".9" /><i data-k=".45" />
      <span data-k="-.35">{track ? <TrackCover track={track} /> : <img src="./covers/t/mosque-emerald.webp" alt="" />}</span>
      <span data-k="-.35"><img src="./covers/t/desert-night.webp" alt="" /></span>
      <b data-k="-.75"><u /></b>
    </div>
  );
}

export function Effects() {
  const s = useSettings();
  const still = useStill();
  const touch = matchMedia('(pointer: coarse)').matches;
  const depth = async (on: boolean) => {
    s.set({ depth: on });
    // Спрашиваем прямо в обработчике нажатия: иначе iPhone откажет.
    if (on && tiltNeedsAsk()) s.set({ tilt: await askTilt() });
  };
  return (
    <>
      <div className="page-head"><h1>Визуальные эффекты</h1></div>
      {still && <p className="notice"><b>В системе включено «Уменьшение движения».</b> Поэтому снег и туман стоят на месте, а глубина выключена. Настройки сохранятся и заработают, когда вы его отключите.</p>}
      <div className="fx-cards">
        <Card id="fx-snow" icon="snow" title="Снег" text="Падает за страницами и плеером" on={s.snow} onToggle={(snow) => s.set({ snow })} preview={(v) => <SnowLayer preview active={v} params={{ amount: s.snowAmount, speed: s.snowSpeed, size: s.snowSize, density: s.snowDensity }} />}>
          <Tune name="snowAmount" label="Интенсивность" hint="Яркость и порывы ветра" />
          <Tune name="snowSpeed" label="Скорость падения" />
          <Tune name="snowSize" label="Размер снежинок" />
          <Tune name="snowDensity" label="Плотность" hint="Сколько снежинок в воздухе" />
          <button className="link" onClick={() => reset(['snowAmount', 'snowSpeed', 'snowSize', 'snowDensity'])}>Обычные значения</button>
        </Card>
        <Card id="fx-fog" icon="fog" title="Туман" text="Три слоя плывут с разной скоростью" on={s.fog} onToggle={(fog) => s.set({ fog })} preview={(v) => <FogLayers active={v} params={{ amount: s.fogAmount, speed: s.fogSpeed, density: s.fogDensity, blur: s.fogBlur }} />}>
          <Tune name="fogAmount" label="Интенсивность" hint="Насколько он заметен" />
          <Tune name="fogSpeed" label="Скорость движения" />
          <Tune name="fogDensity" label="Плотность" hint="От клочьев до пелены" />
          <Tune name="fogBlur" label="Размытие" />
          <button className="link" onClick={() => reset(['fogAmount', 'fogSpeed', 'fogDensity', 'fogBlur'])}>Обычные значения</button>
        </Card>
        <Card id="fx-depth" icon="layers" title="Глубина" text={touch ? 'Слои смещаются при наклоне и прокрутке' : 'Слои смещаются вслед за мышью'} on={s.depth} onToggle={(v) => void depth(v)} preview={(v) => <DepthPreview level={s.depthLevel} on={s.depth} visible={v} />}>
          <Options label="Сила глубины" value={s.depth ? s.depthLevel : 'off'} onChange={(v) => { if (v === 'off') void depth(false); else { s.set({ depthLevel: v }); if (!s.depth) void depth(true); } }}
            items={[['off', 'Выключено', 'close'], ['low', 'Слабая', 'q1'], ['mid', 'Средняя', 'q2'], ['high', 'Высокая', 'q3']]} />
          {s.depth && tiltNeedsAsk() && !s.tilt && <p className="hint">Наклон телефона не разрешён, поэтому глубина работает от прокрутки. <button className="link" onClick={() => void depth(true)}>Разрешить наклон</button></p>}
        </Card>
      </div>
      <p className="muted">Эффекты рисуются под кнопками и текстом и останавливаются, когда приложение свёрнуто. Если устройство не успевает, снежинок становится меньше, а музыка идёт как обычно.</p>
    </>
  );
}
