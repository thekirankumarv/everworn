import { ImagePlus } from 'lucide-react';
import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import s from './Add.module.css';

export default function Picker({ onChoose }: { onChoose: (files: FileList | null) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  const dragOver = (e: DragEvent) => {
    e.preventDefault();
    setOver(true);
  };
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    onChoose(e.dataTransfer.files);
  };
  const change = (e: ChangeEvent<HTMLInputElement>) => {
    onChoose(e.target.files);
    // Cleared so that picking the same photo again still counts as a change.
    e.target.value = '';
  };

  return (
    <>
      <button
        className={s.drop}
        data-over={over}
        onClick={() => input.current?.click()}
        onDragOver={dragOver}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
      >
        <ImagePlus size={40} strokeWidth={1.4} aria-hidden />
        <strong>Take or choose photos</strong>
        <span>You can pick several at once</span>
      </button>
      <input ref={input} type="file" accept="image/*,.heic,.heif" multiple hidden onChange={change} />
    </>
  );
}
