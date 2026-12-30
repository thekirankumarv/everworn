'use client';

import { ChevronLeft, ChevronRight, Lock, LockOpen } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { StoredItem } from '@/lib/db';
import { CATEGORY_LABEL, type Category } from '@/lib/types';
import s from './Mix.module.css';

interface Props {
  category: Category;
  items: StoredItem[];
  images: Map<string, string>;
  picked?: string;
  locked: boolean;
  calm: boolean;
  onPick: (id: string) => void;
  onLock: () => void;
}

export default function Strip({ category, items, images, picked, locked, calm, onPick, onLock }: Props) {
  const track = useRef<HTMLUListElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const settled = useRef<string>(undefined);
  const at = Math.max(
    0,
    items.findIndex((i) => i.id === picked),
  );
  const label = CATEGORY_LABEL[category].toLowerCase();

  useEffect(() => {
    const el = track.current;
    const slide = el?.children[at] as HTMLElement | undefined;
    if (!el || !slide || settled.current === picked) return;
    el.scrollTo({
      left: slide.offsetLeft + slide.offsetWidth / 2 - el.clientWidth / 2,
      behavior: calm || settled.current === undefined ? 'instant' : 'smooth',
    });
    settled.current = picked;
  }, [at, picked, calm]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const settle = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const el = track.current;
      if (!el) return;
      const middle = el.scrollLeft + el.clientWidth / 2;
      const gap = (c: Element) => Math.abs((c as HTMLElement).offsetLeft + (c as HTMLElement).offsetWidth / 2 - middle);
      const near = [...el.children].reduce((a, b) => (gap(b) < gap(a) ? b : a));
      const id = (near as HTMLElement).dataset.id!;
      if (id === picked) return;
      settled.current = id;
      onPick(id);
    }, 110);
  };
  const step = (n: number) => items[at + n] && onPick(items[at + n].id);

  return (
    <div
      className={s.strip}
      data-kind={category}
      data-locked={locked}
      role="group"
      aria-label={CATEGORY_LABEL[category]}
    >
      <ul ref={track} className={s.track} onScroll={settle}>
        {items.map((i, n) => (
          <li key={i.id} data-id={i.id} data-on={n === at}>
            <button tabIndex={-1} aria-hidden={n !== at} aria-label={i.name} onClick={() => onPick(i.id)}>
              <img src={images.get(i.id)} alt="" draggable={false} loading={Math.abs(n - at) < 4 ? 'eager' : 'lazy'} />
            </button>
          </li>
        ))}
      </ul>
      <div className={s.steer}>
        <button aria-label={`Previous ${label}`} disabled={at === 0} onClick={() => step(-1)}>
          <ChevronLeft size={22} />
        </button>
        <button aria-label={`Keep these ${label}`} aria-pressed={locked} onClick={onLock}>
          {locked ? <Lock size={18} /> : <LockOpen size={18} />}
        </button>
        <button aria-label={`Next ${label}`} disabled={at === items.length - 1} onClick={() => step(1)}>
          <ChevronRight size={22} />
        </button>
      </div>
    </div>
  );
}
