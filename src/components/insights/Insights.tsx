'use client';

import Link from 'next/link';
import { useMemo, useRef, useState } from 'react';
import PieceCard from '@/components/wardrobe/PieceCard';
import { colourName, isNeutral, toLch } from '@/lib/colour';
import { findMask, readPhoto } from '@/lib/cutout';
import { today, type StoredItem } from '@/lib/db';
import { useImages, useItems } from '@/lib/hooks';
import { mainColour } from '@/lib/mask';
import { CATEGORIES, CATEGORY_LABEL, type Category } from '@/lib/types';
import { costPerWear, duplicates, gaps, lookalikes, unworn } from '@/lib/wardrobe';
import { reviewYear, yearOf } from '@/lib/year';
import s from './Insights.module.css';

const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });

function BuyCheck({ items, images }: { items: StoredItem[]; images: Map<string, string> }) {
  const [category, setCategory] = useState<Category>('top');
  const [colour, setColour] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const same = colour ? (lookalikes(items, category, colour) as { item: StoredItem }[]).slice(0, 4) : [];
  const total = items.filter((i) => i.category === category).length;

  const check = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const photo = await readPhoto(file);
      const mask = await findMask(photo);
      const c = photo.getContext('2d')!;
      c.globalCompositeOperation = 'destination-in';
      c.drawImage(mask, 0, 0, photo.width, photo.height);
      setColour(mainColour(c.getImageData(0, 0, photo.width, photo.height).data));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={s.buy}>
      <div>
        <h2>Should I buy this?</h2>
        <p>
          Pick what it is, then add a photo or screenshot from the shop. Everworn checks if you already own something
          close.
        </p>
        <div className="chips">
          {CATEGORIES.map((c) => (
            <button key={c} className="chip" aria-pressed={c === category} onClick={() => setCategory(c)}>
              {CATEGORY_LABEL[c]}
            </button>
          ))}
        </div>
        <div className={s.ask}>
          <button className={`button ${s.light}`} disabled={busy} onClick={() => input.current?.click()}>
            {busy ? 'Looking at it' : 'Add the shop photo'}
          </button>
          <label className={s.swatch}>
            <input type="color" value={colour ?? '#c62031'} onChange={(e) => setColour(e.target.value)} /> or pick its
            colour
          </label>
        </div>
        <input
          ref={input}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            void check(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        {error && <p role="alert">{error}</p>}
      </div>
      {colour && (
        <div className={s.answer} aria-live="polite" key={colour + category}>
          <i style={{ background: colour }} />
          <h3>
            {same.length ? 'You may not need it' : `Nothing like it in your ${CATEGORY_LABEL[category].toLowerCase()}`}
          </h3>
          <p>
            {same.length
              ? `You own ${same.length} close ${same.length === 1 ? 'match' : 'matches'} in ${colourName(colour).toLowerCase()}.`
              : `${colourName(colour)} would be new among the ${total} you have.`}
          </p>
          <ul>
            {same.map(({ item }) => (
              <PieceCard key={item.id} item={item} src={images.get(item.id)} />
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

export default function Insights() {
  const items = useItems();
  const images = useImages(items);
  const view = useMemo(() => {
    if (!items) return null;
    const hue = (i: StoredItem) => {
      const c = toLch(i.colour);
      return isNeutral(c) ? 400 + c.l : c.h;
    };
    return {
      palette: [...items].sort((a, b) => hue(a) - hue(b)),
      most: [...items]
        .sort((a, b) => b.worn.length - a.worn.length)
        .slice(0, 5)
        .filter((i) => i.worn.length),
      twins: duplicates(items) as [StoredItem, StoredItem][],
      idle: unworn(items, today()) as StoredItem[],
      gaps: gaps(items),
      value: items.filter((i) => i.price && i.worn.length).sort((a, b) => costPerWear(a)! - costPerWear(b)!)[0],
    };
  }, [items]);

  if (!items || !view) return <div className="page" />;
  if (!items.length)
    return (
      <div className="page">
        <header>
          <h1>Nothing to show yet</h1>
          <p>Add a few pieces and this page will tell you what you wear, what you don’t and what’s missing.</p>
        </header>
        <Link className="button" href="/add">
          Add a piece
        </Link>
      </div>
    );
  const year = yearOf(items, reviewYear(today()));
  const top = view.most[0]?.worn.length ?? 1;

  return (
    <div className="page">
      <header>
        <h1>What you really wear</h1>
      </header>

      {year && (
        <Link className={s.year} href="/year">
          <span>
            <b>{year.year}</b> Your year in clothes
          </span>
          <i>
            {year.top.slice(0, 4).map(({ item }) => (
              <img key={item.id} src={images.get(item.id)} alt="" />
            ))}
          </i>
        </Link>
      )}

      <section className={s.palette} aria-label="Your wardrobe by colour">
        {view.palette.map((i, n) => (
          <Link
            key={i.id}
            href={`/piece?id=${i.id}`}
            style={{ background: i.colour, animationDelay: `${n * 35}ms` }}
            aria-label={`${i.name}, ${colourName(i.colour)}`}
            title={i.name}
          />
        ))}
      </section>

      {view.most.length > 0 && (
        <section className={s.block}>
          <h2>Your most worn</h2>
          <ol className={s.bars}>
            {view.most.map((i) => (
              <li key={i.id} style={{ '--c': i.colour, '--w': i.worn.length / top } as React.CSSProperties}>
                <Link href={`/piece?id=${i.id}`}>
                  <img src={images.get(i.id)} alt="" />
                  <i />
                  <span>{i.name}</span>
                  <strong>{i.worn.length}</strong>
                </Link>
              </li>
            ))}
          </ol>
          {view.value && (
            <p className={s.line}>
              Best value: {view.value.name} now costs {rupees.format(costPerWear(view.value)!)} per wear.
            </p>
          )}
        </section>
      )}

      <BuyCheck items={items} images={images} />

      {view.gaps.length > 0 && (
        <section className={s.block}>
          <h2>Worth buying next</h2>
          <ul className={s.gaps}>
            {view.gaps.map((g) => (
              <li key={g.occasion + g.need}>
                To dress for <strong>{g.occasion}</strong>, you still need <strong>{g.need}</strong>.
              </li>
            ))}
          </ul>
        </section>
      )}

      {view.twins.length > 0 && (
        <section className={s.block}>
          <h2>Nearly the same</h2>
          <ul className={s.twins}>
            {view.twins.map(([a, b]) => (
              <li key={a.id + b.id}>
                <ul>
                  <PieceCard item={a} src={images.get(a.id)} />
                  <PieceCard item={b} src={images.get(b.id)} />
                </ul>
              </li>
            ))}
          </ul>
        </section>
      )}

      {view.idle.length > 0 && (
        <section className={s.block}>
          <h2>Not worn in three months</h2>
          <p className={s.line}>Wear these soon, or pass them on.</p>
          <ul className={s.idle}>
            {view.idle.map((i) => (
              <PieceCard key={i.id} item={i} src={images.get(i.id)} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
