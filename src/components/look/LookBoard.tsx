'use client';

import { AnimatePresence, motion } from 'motion/react';
import type { StoredItem } from '@/lib/db';
import type { Category } from '@/lib/types';
import s from './LookBoard.module.css';

type Spot = [left: number, top: number, width: number, height: number, tilt: number, z: number];

function spots(cats: Set<Category>): Record<Category, Spot> {
  const layered = cats.has('outerwear');
  return {
    outerwear: [1, 2, 49, 50, -3, 2],
    top: layered ? [45, 2, 47, 38, 3, 1] : [8, 3, 52, 44, -3, 3],
    dress: layered ? [38, 6, 46, 76, 2, 1] : [18, 3, 50, 80, -2, 1],
    bottom: layered ? [36, 37, 40, 60, 2, 3] : [42, 30, 44, 66, 2, 2],
    shoes: [2, 75, 36, 22, -3, 4],
    bag: layered ? [70, 70, 28, 26, 4, 4] : [68, 4, 29, 27, 5, 4],
    jewellery: [81, 47, 16, 15, 8, 4],
    accessory: [7, 55, 23, 15, -8, 5],
  };
}

export default function LookBoard({
  items,
  images,
  onPick,
  picked,
}: {
  items: StoredItem[];
  images: Map<string, string>;
  onPick?: (i: StoredItem) => void;
  picked?: string;
}) {
  const at = spots(new Set(items.map((i) => i.category)));
  return (
    <div className={s.board} style={{ '--c': items[0]?.colour ?? '#8fa9c4' } as React.CSSProperties}>
      <AnimatePresence mode="popLayout">
        {items.map((i, n) => {
          const [left, top, width, height, tilt, z] = at[i.category];
          return (
            <motion.button
              key={i.id}
              type="button"
              className={s.item}
              data-picked={picked === i.id}
              disabled={!onPick}
              aria-label={onPick ? `Swap ${i.name}` : i.name}
              style={{ left: `${left}%`, top: `${top}%`, width: `${width}%`, height: `${height}%`, zIndex: z }}
              initial={{ opacity: 0, y: -70, rotate: tilt * 5, scale: 1.12 }}
              animate={{ opacity: 1, y: 0, rotate: tilt, scale: 1 }}
              exit={{ opacity: 0, y: 60, rotate: tilt * -5, scale: 0.9, transition: { duration: 0.22 } }}
              transition={{ type: 'spring', stiffness: 190, damping: 19, delay: n * 0.055 }}
              onClick={() => onPick?.(i)}
            >
              <img src={images.get(i.id)} alt="" draggable={false} />
            </motion.button>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
