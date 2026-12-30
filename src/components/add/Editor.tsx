'use client';

import { Eraser, Paintbrush, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { bounds, mainColour, removeSpecks } from '@/lib/mask';
import { toBlob } from '@/lib/cutout';
import s from './Editor.module.css';

export interface Finished {
  cutout: Blob;
  colour: string;
}

const EDGE = 1200;

export default function Editor({ photo, mask, onDone, onBack }: { photo: HTMLCanvasElement; mask: ImageBitmap; onDone: (f: Finished) => void; onBack: () => void }) {
  const view = useRef<HTMLCanvasElement>(null);
  const alpha = useRef<HTMLCanvasElement>(null);
  const layer = useRef<HTMLCanvasElement>(null);
  const history = useRef<ImageData[]>([]);
  const last = useRef<{ x: number; y: number } | null>(null);
  const restored = useRef(false);
  const [tool, setTool] = useState<'erase' | 'restore'>('erase');
  const [size, setSize] = useState(36);
  const [turn, setTurn] = useState(0);
  const [steps, setSteps] = useState(0);
  const [error, setError] = useState('');

  const paint = useCallback(() => {
    const v = view.current, a = alpha.current, l = layer.current;
    if (!v || !a || !l) return;
    const lc = l.getContext('2d')!;
    lc.globalCompositeOperation = 'copy';
    lc.drawImage(photo, 0, 0);
    lc.globalCompositeOperation = 'destination-in';
    lc.drawImage(a, 0, 0);
    const c = v.getContext('2d')!;
    c.clearRect(0, 0, v.width, v.height);
    c.globalAlpha = tool === 'restore' ? 0.28 : 0;
    if (tool === 'restore') c.drawImage(photo, 0, 0);
    c.globalAlpha = 1;
    c.drawImage(l, 0, 0);
  }, [photo, tool]);

  useEffect(() => {
    const make = () => Object.assign(document.createElement('canvas'), { width: photo.width, height: photo.height });
    if (!alpha.current) {
      alpha.current = make();
      layer.current = make();
      const c = alpha.current.getContext('2d', { willReadFrequently: true })!;
      c.imageSmoothingQuality = 'high';
      c.drawImage(mask, 0, 0, photo.width, photo.height);
    }
    paint();
  }, [photo, mask, paint]);

  const point = (e: React.PointerEvent) => {
    const el = view.current!;
    const r = el.getBoundingClientRect();
    const cx = e.clientX - (r.left + r.width / 2);
    const cy = e.clientY - (r.top + r.height / 2);
    const t = (-turn * Math.PI) / 180;
    const k = photo.width / el.offsetWidth;
    return { x: (cx * Math.cos(t) - cy * Math.sin(t)) * k + photo.width / 2, y: (cx * Math.sin(t) + cy * Math.cos(t)) * k + photo.height / 2 };
  };

  const stroke = (from: { x: number; y: number }, to: { x: number; y: number }) => {
    if (tool === 'restore') restored.current = true;
    const c = alpha.current!.getContext('2d')!;
    c.globalCompositeOperation = tool === 'erase' ? 'destination-out' : 'source-over';
    c.lineCap = 'round';
    c.lineWidth = (size * photo.width) / view.current!.offsetWidth;
    c.strokeStyle = '#000';
    c.beginPath();
    c.moveTo(from.x, from.y);
    c.lineTo(to.x + 0.01, to.y);
    c.stroke();
    c.globalCompositeOperation = 'source-over';
    paint();
  };

  const undo = () => {
    const prev = history.current.pop();
    if (prev) alpha.current!.getContext('2d')!.putImageData(prev, 0, 0);
    setSteps(history.current.length);
    paint();
  };

  const finish = async () => {
    const src = layer.current!;
    const lc = src.getContext('2d')!;
    lc.globalCompositeOperation = 'copy';
    lc.drawImage(photo, 0, 0);
    lc.globalCompositeOperation = 'destination-in';
    lc.drawImage(alpha.current!, 0, 0);
    const t = (turn * Math.PI) / 180;
    const big = document.createElement('canvas');
    big.width = Math.ceil(Math.abs(src.width * Math.cos(t)) + Math.abs(src.height * Math.sin(t)));
    big.height = Math.ceil(Math.abs(src.width * Math.sin(t)) + Math.abs(src.height * Math.cos(t)));
    const b = big.getContext('2d', { willReadFrequently: true })!;
    b.imageSmoothingQuality = 'high';
    b.translate(big.width / 2, big.height / 2);
    b.rotate(t);
    b.drawImage(src, -src.width / 2, -src.height / 2);
    const image = b.getImageData(0, 0, big.width, big.height);
    const px = image.data;
    const seen = new Uint8ClampedArray(px.length / 4);
    for (let i = 0; i < seen.length; i++) seen[i] = px[i * 4 + 3];
    if (!restored.current) removeSpecks(seen, big.width, big.height);
    for (let i = 0; i < seen.length; i++) px[i * 4 + 3] = seen[i];
    b.putImageData(image, 0, 0);
    const box = bounds(px, big.width, big.height);
    if (!box) return setError('Nothing is left in the picture. Undo, or use Restore to paint the piece back.');
    const k = Math.min(1, EDGE / Math.max(box.width, box.height));
    const out = document.createElement('canvas');
    out.width = Math.max(1, Math.round(box.width * k));
    out.height = Math.max(1, Math.round(box.height * k));
    const o = out.getContext('2d')!;
    o.imageSmoothingQuality = 'high';
    o.drawImage(big, box.left, box.top, box.width, box.height, 0, 0, out.width, out.height);
    try {
      onDone({ cutout: await toBlob(out), colour: mainColour(px) });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className={s.editor}>
      <div className={s.board}>
        <canvas
          ref={view}
          width={photo.width}
          height={photo.height}
          style={{ rotate: `${turn}deg`, aspectRatio: `${photo.width} / ${photo.height}` }}
          aria-label="Your cut-out. Draw on it to erase or restore."
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            history.current.push(alpha.current!.getContext('2d')!.getImageData(0, 0, photo.width, photo.height));
            if (history.current.length > 8) history.current.shift();
            setSteps(history.current.length);
            setError('');
            last.current = point(e);
            stroke(last.current, last.current);
          }}
          onPointerMove={(e) => {
            if (!last.current) return;
            const p = point(e);
            stroke(last.current, p);
            last.current = p;
          }}
          onPointerUp={() => (last.current = null)}
          onPointerCancel={() => (last.current = null)}
        />
      </div>
      <div className={s.tools}>
        <h1>Tidy it up</h1>
        <p className="hint">Draw over anything that shouldn’t be there, like a hand or a hanger. Use Restore if part of the piece went missing.</p>
        <div className="chips">
          <button className="chip" aria-pressed={tool === 'erase'} onClick={() => setTool('erase')}><Eraser size={17} aria-hidden /> Erase</button>
          <button className="chip" aria-pressed={tool === 'restore'} onClick={() => setTool('restore')}><Paintbrush size={17} aria-hidden /> Restore</button>
          <button className="chip" disabled={!steps} onClick={undo}><Undo2 size={17} aria-hidden /> Undo</button>
        </div>
        <label className={s.slider}><span>Brush size</span><input type="range" min={8} max={110} value={size} onChange={(e) => setSize(+e.target.value)} /></label>
        <label className={s.slider}><span>Straighten</span><input type="range" min={-20} max={20} step={0.5} value={turn} onChange={(e) => setTurn(+e.target.value)} /><output>{turn}°</output></label>
        {error && <p className={s.error} role="alert">{error}</p>}
        <div className={s.end}>
          <button className="button" onClick={finish}>Looks good</button>
          <button className="button plain" onClick={onBack}>Use another photo</button>
        </div>
      </div>
    </div>
  );
}
