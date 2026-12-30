'use client';

import { X } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { db, today } from '@/lib/db';
import { useImages, useItems, useMedia } from '@/lib/hooks';
import { reviewYear, yearOf } from '@/lib/year';
import { EASE } from './ease';
import Ending from './Ending';
import { scenes, type Scene } from './scenes';
import s from './Year.module.css';

const NO_PICTURE = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

export default function YearStory() {
  const router = useRouter();
  const items = useItems();
  const loaded = useImages(items);
  const held = useLiveQuery(() => db.photos.toCollection().primaryKeys(), []);
  const calm = useMedia('(prefers-reduced-motion: reduce)');
  const [at, setAt] = useState(0);
  const from = useRef(0);
  const y = useMemo(() => items && yearOf(items, reviewYear(today())), [items]);
  const images = useMemo(() => new Map(items?.map((i) => [i.id, loaded.get(i.id) ?? NO_PICTURE])), [items, loaded]);
  const ready = !!held && !!items?.every((i) => loaded.has(i.id) || !held.includes(i.id));
  const list = useMemo<Scene[]>(
    () => (y ? [...scenes(y, images), { id: 'end', colour: '#e8a91c', body: <Ending y={y} images={images} /> }] : []),
    [y, images],
  );
  const last = list.length - 1;

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') setAt((n) => Math.min(last, n + 1));
      else if (e.key === 'ArrowLeft') setAt((n) => Math.max(0, n - 1));
      else if (e.key === 'Escape') router.push('/insights');
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [last, router]);

  if (!items || (y && !ready)) return <div className={s.story} />;
  if (!y)
    return (
      <div className="page">
        <header>
          <h1>Your year starts here</h1>
          <p>Mark what you wear, and this page will turn it into the story of your year.</p>
        </header>
        <Link className="button" href="/">
          Open the wardrobe
        </Link>
      </div>
    );

  const now = list[Math.min(at, last)];
  const go = (n: number) => setAt((a) => Math.max(0, Math.min(last, a + n)));
  return (
    <div
      className={s.story}
      data-dark={now.dark}
      style={{ '--c': now.colour } as React.CSSProperties}
      onPointerDown={(e) => {
        from.current = e.clientX;
      }}
      onPointerUp={(e) => {
        if ((e.target as HTMLElement).closest('a, button')) return;
        const moved = e.clientX - from.current;
        go(Math.abs(moved) > 40 ? -Math.sign(moved) : e.clientX < innerWidth * 0.3 ? -1 : 1);
      }}
    >
      <div className={s.bars} aria-hidden>
        {list.map((x, n) => (
          <i key={x.id} data-done={n <= at} />
        ))}
      </div>
      <Link className={s.close} href="/insights" aria-label="Close">
        <X size={22} />
      </Link>
      <AnimatePresence mode="wait" initial={false}>
        <motion.section
          key={now.id}
          className={s.scene}
          aria-live="polite"
          initial={calm ? false : { opacity: 0, x: 50 }}
          animate={{ opacity: 1, x: 0 }}
          exit={calm ? undefined : { opacity: 0, x: -50, transition: { duration: 0.18 } }}
          transition={{ duration: 0.45, ease: EASE }}
        >
          {now.body}
        </motion.section>
      </AnimatePresence>
      <nav className={s.nav} aria-label="Story">
        <button className="button plain" disabled={at === 0} onClick={() => go(-1)}>
          Back
        </button>
        <button className="button" disabled={at === last} onClick={() => go(1)}>
          Next
        </button>
      </nav>
    </div>
  );
}
