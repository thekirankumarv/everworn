'use client';

import { Share2 } from 'lucide-react';
import { motion } from 'motion/react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { StoredItem } from '@/lib/db';
import type { Year } from '@/lib/year';
import { yearCard } from './card';
import { EASE } from './ease';
import s from './Year.module.css';

export default function Ending({ y, images }: { y: Year<StoredItem>; images: Map<string, string> }) {
  const [card, setCard] = useState<{ url: string; file: File }>();
  const [note, setNote] = useState('');
  useEffect(() => {
    let live = true;
    let url = '';
    yearCard(y, images).then(
      (blob) => {
        if (!live) return;
        url = URL.createObjectURL(blob);
        setCard({ url, file: new File([blob], `my-year-in-clothes-${y.year}.png`, { type: 'image/png' }) });
      },
      () => live && setNote('The picture couldn’t be made in this browser.'),
    );
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [y, images]);

  const share = async () => {
    if (!card) return;
    try {
      if (navigator.canShare?.({ files: [card.file] })) return await navigator.share({ files: [card.file] });
      Object.assign(document.createElement('a'), { href: card.url, download: card.file.name }).click();
      setNote('Saved to your downloads.');
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setNote('Sharing didn’t work. Press and hold the picture to save it.');
    }
  };
  return (
    <>
      {card ? (
        <motion.img
          className={s.card}
          src={card.url}
          alt={`Summary card for ${y.year}`}
          initial={{ opacity: 0, y: 60, rotate: -5 }}
          animate={{ opacity: 1, y: 0, rotate: -2 }}
          transition={{ duration: 0.8, ease: EASE }}
        />
      ) : (
        <div className={s.card} />
      )}
      <div className={s.end}>
        <button className="button" disabled={!card} onClick={share}>
          <Share2 size={18} aria-hidden />
          Share the picture
        </button>
        <Link className="button plain" href="/mix">
          Mix something new
        </Link>
      </div>
      <p role="status">{note || 'It’s made on your device. Nothing is uploaded.'}</p>
    </>
  );
}
