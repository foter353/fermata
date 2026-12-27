import { useEffect, useRef } from 'react';
import { lightFx } from '../lib/theme';
import { useSettings } from '../stores/settings';
import { useUi } from '../stores/ui';
import { askTilt, depthShift, setDepth, tiltNeedsAsk } from './depth';
import { FogLayer, LAYERS, type FogParams } from './fog';
import { useStill } from './motion';
import { Snow, type SnowParams } from './snow';

/** Цвета эффектов задаёт стиль: на белом фоне белый снег был бы не виден. */
const colorOf = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '255 255 255';
const useLook = () => useSettings((s) => `${s.style}|${s.base}`);

/** `active` — слой сейчас виден. Невидимый не рисуется вовсе. */
export function SnowLayer({ params, active, preview }: { params: SnowParams; active: boolean; preview?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const snow = useRef<Snow>(undefined);
  const still = useStill();
  const look = useLook();
  const light = useSettings(lightFx);
  const { amount, speed, size, density } = params;
  useEffect(() => {
    const canvas = ref.current!;
    const s = (snow.current = new Snow(canvas, { amount, speed, size, density }, { color: colorOf('--snow'), light, shift: preview ? undefined : depthShift }));
    const watch = new ResizeObserver(() => s.resize());
    watch.observe(canvas);
    return () => { watch.disconnect(); s.destroy(); snow.current = undefined; };
    // Холст создаётся один раз, дальше параметры меняются на ходу.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    snow.current?.set({ amount, speed, size, density }, { color: colorOf('--snow'), light, shift: preview ? undefined : depthShift });
  }, [amount, speed, size, density, light, look, preview]);
  useEffect(() => {
    if (active && !still) snow.current?.start();
    else snow.current?.stop(active);
  }, [active, still]);
  return <canvas ref={ref} className="fx-snow" />;
}

export function FogLayers({ params, active }: { params: FogParams; active: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const layers = useRef<FogLayer[]>([]);
  const still = useStill();
  const look = useLook();
  const { amount, speed, density, blur } = params;
  useEffect(() => {
    layers.current = [...root.current!.querySelectorAll('canvas')].map((c, i) => new FogLayer(c, LAYERS[i]));
    return () => { layers.current.forEach((l) => l.destroy()); layers.current = []; };
  }, []);
  useEffect(() => {
    // Ползунок двигается чаще, чем рисуется кадр: пересчитываем не больше одного раза за кадр.
    const id = requestAnimationFrame(() => { const color = colorOf('--fog'); layers.current.forEach((l) => l.draw({ amount, speed, density, blur }, color)); });
    return () => cancelAnimationFrame(id);
  }, [amount, speed, density, blur, look]);
  useEffect(() => { layers.current.forEach((l) => l.run(active && !still)); }, [active, still]);
  return <div className="fx-fog" ref={root}>{LAYERS.map((l) => <div key={l.seed} data-fog={l.seed}><canvas /></div>)}</div>;
}

/** Снег и туман за содержимым страницы или за плеером. Лежат под кнопками и текстом и не ловят нажатий. */
export function Weather({ place }: { place: 'page' | 'player' }) {
  const player = useUi((s) => s.playerOpen);
  const active = (place === 'player') === player;
  const snow = useSettings((s) => s.snow);
  const fog = useSettings((s) => s.fog);
  const sAmount = useSettings((s) => s.snowAmount), sSpeed = useSettings((s) => s.snowSpeed), sSize = useSettings((s) => s.snowSize), sDensity = useSettings((s) => s.snowDensity);
  const fAmount = useSettings((s) => s.fogAmount), fSpeed = useSettings((s) => s.fogSpeed), fDensity = useSettings((s) => s.fogDensity), fBlur = useSettings((s) => s.fogBlur);
  return (
    <>
      {fog && <FogLayers active={active} params={{ amount: fAmount, speed: fSpeed, density: fDensity, blur: fBlur }} />}
      {snow && <SnowLayer active={active} params={{ amount: sAmount, speed: sSpeed, size: sSize, density: sDensity }} />}
    </>
  );
}

/** Включает глубину. На iPhone, если наклон уже разрешали, просит его снова при первом касании: без касания система не даёт. */
export function useDepth() {
  const on = useSettings((s) => s.depth);
  const level = useSettings((s) => s.depthLevel);
  const tilt = useSettings((s) => s.tilt);
  const still = useStill();
  const player = useUi((s) => s.playerOpen);
  useEffect(() => {
    setDepth(on ? level : null);
    document.documentElement.dataset.depth = on ? level : 'off';
  }, [on, level, still]);
  useEffect(() => () => setDepth(null), []);
  useEffect(() => { const id = setTimeout(() => dispatchEvent(new Event('depth-refresh')), 60); return () => clearTimeout(id); }, [player]);
  useEffect(() => {
    if (!on || !tilt || !tiltNeedsAsk()) return;
    const ask = () => void askTilt().then((ok) => { if (!ok) useSettings.getState().set({ tilt: false }); });
    addEventListener('click', ask, { once: true });
    return () => removeEventListener('click', ask);
  }, [on, tilt]);
}
