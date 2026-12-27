import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { clamp, cssFilter, PLAIN, render, type Look } from '../lib/paint';
import type { Credit } from '../types';
import { Icon } from './Icon';
import { Slider } from './Scrubber';
import { Sheet } from './Sheet';

/** Кадрирование пальцами: одним двигаем, двумя увеличиваем. На компьютере — мышь и колесо. */
export function CoverEditor({ image, credit, onCancel, onSave }: { image: Blob; credit?: Credit; onCancel: () => void; onSave: (b: Blob) => Promise<void> }) {
  const [url, setUrl] = useState('');
  const [size, setSize] = useState<[number, number] | null>(null);
  const [look, setLook] = useState<Look>(PLAIN);
  const [saving, setSaving] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  useEffect(() => {
    const u = URL.createObjectURL(image);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [image]);

  const [w, h] = size ? (look.turn % 2 ? [size[1], size[0]] : size) : [1, 1];
  const change = (patch: Partial<Look> | ((l: Look) => Partial<Look>)) => setLook((l) => {
    const next = { ...l, ...(typeof patch === 'function' ? patch(l) : patch) };
    const [a, b] = size ? (next.turn % 2 ? [size[1], size[0]] : size) : [1, 1];
    return clamp(next, a, b);
  });
  /** Сколько экранных точек занимает вся картинка по ширине и высоте. */
  const scale = () => (box.current!.clientWidth / Math.min(w, h)) * look.zoom;

  const down = (e: PointerEvent) => {
    e.preventDefault();
    box.current!.setPointerCapture(e.pointerId);
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const move = (e: PointerEvent) => {
    const old = fingers.current.get(e.pointerId);
    if (!old) return;
    const others = [...fingers.current].filter(([id]) => id !== e.pointerId).map(([, p]) => p);
    const k = scale();
    const [dx, dy] = [e.clientX - old.x, e.clientY - old.y];
    if (others.length) {
      const o = others[0];
      const was = Math.hypot(old.x - o.x, old.y - o.y) || 1;
      const now = Math.hypot(e.clientX - o.x, e.clientY - o.y);
      change((l) => ({ zoom: (l.zoom * now) / was, x: l.x - dx / 2 / k / w, y: l.y - dy / 2 / k / h }));
    } else change((l) => ({ x: l.x - dx / k / w, y: l.y - dy / k / h }));
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const up = (e: PointerEvent) => fingers.current.delete(e.pointerId);
  const zoomBy = useRef((_: number) => {});
  useEffect(() => { zoomBy.current = (d) => change((l) => ({ zoom: l.zoom * Math.exp(-d / 400) })); });
  useEffect(() => {
    // React вешает колесо как passive, и окно прокручивалось бы вместе с увеличением.
    const el = box.current!;
    const wheel = (e: globalThis.WheelEvent) => { e.preventDefault(); zoomBy.current(e.deltaY); };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);

  const unit = 100 * look.zoom; // проценты кадра на короткую сторону
  const short = Math.min(w, h);
  const save = async () => {
    setSaving(true);
    try { await onSave(await render(image, look)); } finally { setSaving(false); }
  };
  const line = (label: string, key: 'bright' | 'contrast' | 'color' | 'warm', min: number, max: number) => (
    <label className="tune"><span>{label}</span><Slider id={`tune-${key}`} label={label} min={min} max={max} value={look[key]} onChange={(v) => change({ [key]: v })} /></label>
  );
  return (
    <Sheet title="Настроить обложку" onClose={onCancel} tall>
      <div className="sheet-top"><h3>Настроить обложку</h3><button className="link" onClick={() => setLook(PLAIN)}>Сбросить</button></div>
      <div className="crop" ref={box} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} role="application" aria-label="Перемещайте картинку пальцем, двумя пальцами увеличивайте">
        <div className="crop-frame" style={{ width: `${(w / short) * unit}%`, height: `${(h / short) * unit}%`, left: `${50 - (look.x * w * unit) / short}%`, top: `${50 - (look.y * h * unit) / short}%` }}>
          <img src={url || undefined} alt="" draggable={false} onLoad={(e) => setSize([e.currentTarget.naturalWidth, e.currentTarget.naturalHeight])}
            style={{ width: look.turn % 2 ? `${(h / w) * 100}%` : '100%', height: look.turn % 2 ? `${(w / h) * 100}%` : '100%', transform: `translate(-50%, -50%) rotate(${look.turn * 90}deg) scaleX(${look.flip ? -1 : 1})`, filter: cssFilter(look), opacity: size ? 1 : 0 }} />
        </div>
      </div>
      <div className="btns center">
        <button className="btn" onClick={() => change((l) => ({ turn: ((l.turn + 1) % 4) as Look['turn'], x: 1 - l.y, y: l.x }))}><Icon name="rotate" size={18} />Повернуть</button>
        <button className="btn" onClick={() => change((l) => ({ flip: !l.flip }))}><Icon name="flip" size={18} />Отразить</button>
      </div>
      <label className="tune"><span>Масштаб</span><Slider id="tune-zoom" label="Масштаб" min={1} max={6} value={look.zoom} onChange={(zoom) => change({ zoom })} /></label>
      {line('Яркость', 'bright', 0.4, 1.6)}{line('Контраст', 'contrast', 0.5, 1.6)}{line('Насыщенность', 'color', 0, 2)}{line('Тёплый тон', 'warm', 0, 1)}
      {credit && <p className="hint">{[credit.title, credit.author, credit.license, credit.source].filter(Boolean).join(' · ')}{credit.page && <> · <a href={credit.page} target="_blank" rel="noreferrer">источник</a></>}</p>}
      <div className="sheet-foot"><button className="btn" onClick={onCancel}>Назад</button><button className="btn primary" disabled={!size || saving} onClick={() => void save()}>{saving ? 'Сохраняем…' : 'Установить'}</button></div>
    </Sheet>
  );
}
