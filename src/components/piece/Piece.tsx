'use client';

import { ArrowLeft, Heart, Pencil, Sparkles, Trash2, WashingMachine } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useMemo, useState, ViewTransition } from 'react';
import { colourName, harmony } from '@/lib/colour';
import { db, today } from '@/lib/db';
import { toggleFavourite, toggleLaundry, useImages, useItems, useMedia, wornToday } from '@/lib/hooks';
import { costPerWear, duplicates } from '@/lib/wardrobe';
import PieceCard from '@/components/wardrobe/PieceCard';
import Details from './Details';
import s from './Piece.module.css';

// Shown when the 3D view can't be downloaded, for example on a dropped connection.
const Plain = ({ url, name }: { url: string; name: string; fabric: string; calm: boolean }) => (
  <img className={s.plain} src={url} alt={name} />
);
const FabricView = dynamic(
  () =>
    import('@/components/scene/FabricView').then(
      (m) => m.default,
      () => Plain,
    ),
  { ssr: false },
);
const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const PARTNERS: Record<string, string[]> = {
  top: ['bottom', 'outerwear', 'shoes'],
  bottom: ['top', 'outerwear', 'shoes'],
  dress: ['shoes', 'bag', 'jewellery', 'outerwear'],
  outerwear: ['top', 'bottom', 'shoes'],
  shoes: ['bottom', 'dress', 'bag'],
  bag: ['shoes', 'dress', 'outerwear'],
  jewellery: ['dress', 'top', 'bag'],
  accessory: ['top', 'outerwear', 'shoes'],
};

function PieceView() {
  const id = useSearchParams().get('id');
  const router = useRouter();
  const items = useItems();
  const images = useImages(items);
  const calm = useMedia('(prefers-reduced-motion: reduce)');
  const [editing, setEditing] = useState(false);
  const item = items?.find((i) => i.id === id);

  const pairs = useMemo(() => {
    if (!item || !items) return [];
    return items
      .filter(
        (i) => PARTNERS[item.category].includes(i.category) && i.occasions.some((o) => item.occasions.includes(o)),
      )
      .sort((a, b) => harmony(b.colour, item.colour) - harmony(a.colour, item.colour))
      .slice(0, 5);
  }, [item, items]);
  const twins = useMemo(
    () =>
      item && items
        ? duplicates(items)
            .filter((p) => p.some((i) => i.id === item.id))
            .map((p) => p.find((i) => i.id !== item.id)!)
        : [],
    [item, items],
  );

  if (items && !item)
    return (
      <div className="page">
        <header>
          <h1>This piece isn’t here</h1>
          <p>It may have been removed from your wardrobe.</p>
        </header>
        <Link className="button" href="/">
          Back to the wardrobe
        </Link>
      </div>
    );
  if (!item) return <div className={s.wait} />;

  const src = images.get(item.id);
  const cost = costPerWear(item);
  const wornNow = item.worn.includes(today());
  const facts: [string, string][] = [
    ['Colour', colourName(item.colour)],
    ['Pattern', cap(item.pattern)],
    ['Fabric', cap(item.fabric)],
    ['Good for', cap(item.occasions.join(', '))],
    ['Season', item.seasons.length === 3 ? 'All year' : cap(item.seasons.join(', '))],
  ];

  return (
    <div className={s.piece} style={{ '--c': item.colour } as React.CSSProperties}>
      <section className={s.stage}>
        {src && (
          <>
            <ViewTransition name={`piece-${item.id}`} share="piece" default="none">
              {/* React holds the page back for unloaded pictures unless they have onLoad, which would break the morph. */}
              <img className={s.ghost} src={src} alt="" onLoad={() => {}} />
            </ViewTransition>
            <FabricView url={src} fabric={item.fabric} name={item.name} calm={calm} />
          </>
        )}
        <Link href="/" className={s.back} aria-label="Back to the wardrobe">
          <ArrowLeft size={22} />
        </Link>
      </section>

      <section className={s.info}>
        <div className={s.title}>
          <h1>{item.name}</h1>
          <button
            className={s.heart}
            aria-pressed={item.favourite}
            aria-label="Favourite"
            onClick={() => toggleFavourite(item)}
          >
            <Heart size={26} strokeWidth={1.8} />
          </button>
        </div>

        <p className={s.wear}>
          <strong key={item.worn.length}>{item.worn.length}</strong>
          <span>
            {item.worn.length === 1 ? 'wear' : 'wears'} so far
            {cost !== undefined && <>, which makes it {rupees.format(cost)} each time</>}
          </span>
        </p>

        <div className={s.actions}>
          <button className="button" onClick={() => wornToday(item)}>
            {wornNow ? 'Undo today’s wear' : 'I’m wearing it today'}
          </button>
          {!item.unsorted && (
            <Link className="button plain" href={`/style?with=${item.id}`}>
              <Sparkles size={19} aria-hidden />
              Style it
            </Link>
          )}
          <button className="button plain" aria-pressed={item.inLaundry} onClick={() => toggleLaundry(item)}>
            <WashingMachine size={19} aria-hidden />
            {item.inLaundry ? 'It’s clean again' : 'Send to laundry'}
          </button>
        </div>

        {editing ? (
          <Details
            value={
              item.unsorted
                ? {
                    ...item,
                    name: '',
                    category: undefined,
                    seasons: ['summer', 'monsoon', 'winter'],
                    occasions: ['casual'],
                  }
                : item
            }
            save="Save changes"
            onCancel={() => setEditing(false)}
            onSave={async (v) => {
              await db.items.update(item.id, { ...v, unsorted: undefined });
              setEditing(false);
            }}
          />
        ) : (
          <>
            <dl className={s.facts}>
              {facts
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>
                      {k === 'Colour' && <i />}
                      {v}
                    </dd>
                  </div>
                ))}
            </dl>
            <div className={s.manage}>
              <button className="chip" onClick={() => setEditing(true)}>
                <Pencil size={16} aria-hidden /> {item.unsorted ? 'Name it and tag it' : 'Edit details'}
              </button>
              <button
                className="chip"
                onClick={async () => {
                  await db.items.update(item.id, { deletedAt: new Date().toISOString() });
                  router.push('/');
                }}
              >
                <Trash2 size={16} aria-hidden /> Move to bin
              </button>
            </div>
          </>
        )}
        {twins.length > 0 && (
          <p className={s.twin}>You also own {twins.map((t) => t.name).join(' and ')}, which is nearly the same.</p>
        )}
      </section>

      {pairs.length > 0 && (
        <section className={s.pairs}>
          <h2>Goes well with</h2>
          <ul>
            {pairs.map((i) => (
              <PieceCard key={i.id} item={i} src={images.get(i.id)} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** The boundary sits inside this module so navigation waits for its code, letting the picture morph from the grid. */
export default function Piece() {
  return (
    <Suspense>
      <PieceView />
    </Suspense>
  );
}
