'use client';

import { Eraser, Paintbrush, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import { toBlob } from '@/lib/cutout';
import { bounds, mainColour, removeSpecks } from '@/lib/mask';
import s from './Editor.module.css';

export interface Finished {
  cutout: Blob;
  colour: string;
}

interface Props {
  photo: HTMLCanvasElement;
  mask: ImageBitmap;
  onDone: (finished: Finished) => void;
  onBack: () => void;
}

interface Point {
  x: number;
  y: number;
}

const LONGEST_SIDE = 1200;
const MAX_UNDO = 8;

const radians = (degrees: number) => (degrees * Math.PI) / 180;

function rotated(source: HTMLCanvasElement, degrees: number) {
  const angle = radians(degrees);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(Math.abs(source.width * cos) + Math.abs(source.height * sin));
  canvas.height = Math.ceil(Math.abs(source.width * sin) + Math.abs(source.height * cos));
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(angle);
  ctx.drawImage(source, -source.width / 2, -source.height / 2);
  return canvas;
}

function clearSpecks({ data, width, height }: ImageData) {
  const alpha = new Uint8ClampedArray(width * height);
  for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3];
  removeSpecks(alpha, width, height);
  for (let i = 0; i < alpha.length; i++) data[i * 4 + 3] = alpha[i];
}

function cropped(source: HTMLCanvasElement, box: NonNullable<ReturnType<typeof bounds>>) {
  const scale = Math.min(1, LONGEST_SIDE / Math.max(box.width, box.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(box.width * scale));
  canvas.height = Math.max(1, Math.round(box.height * scale));
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, box.left, box.top, box.width, box.height, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export default function Editor({ photo, mask, onDone, onBack }: Props) {
  const view = useRef<HTMLCanvasElement>(null);
  const alpha = useRef<HTMLCanvasElement>(null);
  const layer = useRef<HTMLCanvasElement>(null);
  const history = useRef<ImageData[]>([]);
  const last = useRef<Point | null>(null);
  const restored = useRef(false);
  const [tool, setTool] = useState<'erase' | 'restore'>('erase');
  const [size, setSize] = useState(36);
  const [turn, setTurn] = useState(0);
  const [steps, setSteps] = useState(0);
  const [error, setError] = useState('');

  const cutLayer = useCallback(() => {
    const ctx = layer.current!.getContext('2d')!;
    ctx.globalCompositeOperation = 'copy';
    ctx.drawImage(photo, 0, 0);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(alpha.current!, 0, 0);
    return layer.current!;
  }, [photo]);

  const paint = useCallback(() => {
    const canvas = view.current;
    if (!canvas || !alpha.current || !layer.current) return;
    const cut = cutLayer();
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (tool === 'restore') {
      ctx.globalAlpha = 0.28;
      ctx.drawImage(photo, 0, 0);
    }
    ctx.globalAlpha = 1;
    ctx.drawImage(cut, 0, 0);
  }, [photo, tool, cutLayer]);

  useEffect(() => {
    const blank = () => Object.assign(document.createElement('canvas'), { width: photo.width, height: photo.height });
    if (!alpha.current) {
      alpha.current = blank();
      layer.current = blank();
      const ctx = alpha.current.getContext('2d', { willReadFrequently: true })!;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(mask, 0, 0, photo.width, photo.height);
    }
    paint();
  }, [photo, mask, paint]);

  /** Where the pointer is on the photo, undoing the canvas's rotation and scale. */
  const locate = (e: PointerEvent): Point => {
    const canvas = view.current!;
    const box = canvas.getBoundingClientRect();
    const x = e.clientX - (box.left + box.width / 2);
    const y = e.clientY - (box.top + box.height / 2);
    const angle = radians(-turn);
    const scale = photo.width / canvas.offsetWidth;
    return {
      x: (x * Math.cos(angle) - y * Math.sin(angle)) * scale + photo.width / 2,
      y: (x * Math.sin(angle) + y * Math.cos(angle)) * scale + photo.height / 2,
    };
  };

  const stroke = (from: Point, to: Point) => {
    if (tool === 'restore') restored.current = true;
    const ctx = alpha.current!.getContext('2d')!;
    ctx.globalCompositeOperation = tool === 'erase' ? 'destination-out' : 'source-over';
    ctx.lineCap = 'round';
    ctx.lineWidth = (size * photo.width) / view.current!.offsetWidth;
    ctx.strokeStyle = '#000';
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    // A line of no length draws nothing, so a tap needs this nudge to leave a dot.
    ctx.lineTo(to.x + 0.01, to.y);
    ctx.stroke();
    ctx.globalCompositeOperation = 'source-over';
    paint();
  };

  const startStroke = (e: PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    history.current.push(alpha.current!.getContext('2d')!.getImageData(0, 0, photo.width, photo.height));
    if (history.current.length > MAX_UNDO) history.current.shift();
    setSteps(history.current.length);
    setError('');
    last.current = locate(e);
    stroke(last.current, last.current);
  };

  const continueStroke = (e: PointerEvent) => {
    if (!last.current) return;
    const point = locate(e);
    stroke(last.current, point);
    last.current = point;
  };

  const endStroke = () => {
    last.current = null;
  };

  const undo = () => {
    const previous = history.current.pop();
    if (previous) alpha.current!.getContext('2d')!.putImageData(previous, 0, 0);
    setSteps(history.current.length);
    paint();
  };

  const finish = async () => {
    const canvas = rotated(cutLayer(), turn);
    const ctx = canvas.getContext('2d')!;
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    if (!restored.current) clearSpecks(image);
    ctx.putImageData(image, 0, 0);
    const box = bounds(image.data, canvas.width, canvas.height);
    if (!box) return setError('Nothing is left in the picture. Undo, or use Restore to paint the piece back.');
    try {
      onDone({ cutout: await toBlob(cropped(canvas, box)), colour: mainColour(image.data) });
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
          onPointerDown={startStroke}
          onPointerMove={continueStroke}
          onPointerUp={endStroke}
          onPointerCancel={endStroke}
        />
      </div>
      <div className={s.tools}>
        <h1>Tidy it up</h1>
        <p className="hint">
          Draw over anything that shouldn’t be there, like a hand or a hanger. Use Restore if part of the piece went
          missing.
        </p>
        <div className="chips">
          <button className="chip" aria-pressed={tool === 'erase'} onClick={() => setTool('erase')}>
            <Eraser size={17} aria-hidden /> Erase
          </button>
          <button className="chip" aria-pressed={tool === 'restore'} onClick={() => setTool('restore')}>
            <Paintbrush size={17} aria-hidden /> Restore
          </button>
          <button className="chip" disabled={!steps} onClick={undo}>
            <Undo2 size={17} aria-hidden /> Undo
          </button>
        </div>
        <label className={s.slider}>
          <span>Brush size</span>
          <input type="range" min={8} max={110} value={size} onChange={(e) => setSize(+e.target.value)} />
        </label>
        <label className={s.slider}>
          <span>Straighten</span>
          <input type="range" min={-20} max={20} step={0.5} value={turn} onChange={(e) => setTurn(+e.target.value)} />
          <output>{turn}°</output>
        </label>
        {error && (
          <p className={s.error} role="alert">
            {error}
          </p>
        )}
        <div className={s.end}>
          <button className="button" onClick={finish}>
            Looks good
          </button>
          <button className="button plain" onClick={onBack}>
            Use another photo
          </button>
        </div>
      </div>
    </div>
  );
}
