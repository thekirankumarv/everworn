'use client';

import { Heart } from 'lucide-react';
import Link from 'next/link';
import { ViewTransition } from 'react';
import type { StoredItem } from '@/lib/db';
import { toggleFavourite } from '@/lib/hooks';
import s from './PieceCard.module.css';

/** `morph` animates the picture into the product page. Use it only where a piece can appear once on the screen. */
export default function PieceCard({ item, src, morph = false }: { item: StoredItem; src?: string; morph?: boolean }) {
  const image = src && <img src={src} alt="" loading="lazy" draggable={false} />;
  return (
    <li className={s.card} style={{ '--c': item.colour } as React.CSSProperties}>
      <Link href={`/piece?id=${item.id}`} className={s.stage}>
        {morph && image ? (
          <ViewTransition name={`piece-${item.id}`} share="piece" default="none">
            {image}
          </ViewTransition>
        ) : (
          image
        )}
        <span className={s.name}>{item.name}</span>
        <span className={s.worn}>
          {item.unsorted
            ? 'Needs a name and tags'
            : item.inLaundry
              ? 'In the laundry'
              : item.worn.length
                ? `Worn ${item.worn.length} ${item.worn.length === 1 ? 'time' : 'times'}`
                : 'Not worn yet'}
        </span>
      </Link>
      <button
        className={s.heart}
        aria-pressed={item.favourite}
        aria-label={`Favourite ${item.name}`}
        onClick={() => toggleFavourite(item)}
      >
        <Heart size={20} strokeWidth={1.9} />
      </button>
    </li>
  );
}
