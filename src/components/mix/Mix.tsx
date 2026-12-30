'use client';

import { Bookmark, Plus, Shuffle } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import LookTabs from '@/components/look/LookTabs';
import { db, today, type StoredItem } from '@/lib/db';
import { markWorn, useImages, useItems, useMedia } from '@/lib/hooks';
import { reason, shuffle, verdict, type Picks, type Verdict } from '@/lib/match';
import { CATEGORY_LABEL, OCCASIONS, type Category, type Occasion } from '@/lib/types';
import Strip from './Strip';
import s from './Mix.module.css';

const HEADLINE: Record<Verdict, string> = { great: 'Perfect pair', good: 'Nice duo', bold: 'Brave mix' };
const SIDE: Category[] = ['outerwear', 'bag', 'jewellery', 'accessory'];
const ONE: Record<string, string> = { outerwear: 'layer', bag: 'bag', jewellery: 'jewels', accessory: 'extra' };

export default function Mix() {
  const items = useItems();
  const images = useImages(items);
  const calm = useMedia('(prefers-reduced-motion: reduce)');
  const [occasion, setOccasion] = useState<Occasion>();
  const [wantsDress, setDress] = useState(false);
  const [chosen, setChosen] = useState<Picks>({});
  const [locked, setLocked] = useState<ReadonlySet<Category>>(new Set());
  const [note, setNote] = useState('');

  const pools = useMemo(() => {
    const clean = (items ?? []).filter(
      (i) => !i.inLaundry && !i.unsorted && (!occasion || i.occasions.includes(occasion)),
    );
    const of = (c: Category) => clean.filter((i) => i.category === c);
    return {
      top: of('top'),
      bottom: of('bottom'),
      dress: of('dress'),
      shoes: of('shoes'),
      outerwear: of('outerwear'),
      bag: of('bag'),
      jewellery: of('jewellery'),
      accessory: of('accessory'),
    } satisfies Record<Category, StoredItem[]>;
  }, [items, occasion]);

  const separates = pools.top.length > 0 && pools.bottom.length > 0;
  const dress = pools.dress.length > 0 && (wantsDress || !separates);
  const rows: Category[] = (dress ? (['dress', 'shoes'] as const) : (['top', 'bottom', 'shoes'] as const)).filter(
    (c) => pools[c].length,
  );
  const pick = (c: Category) =>
    pools[c].find((i) => i.id === chosen[c]) ?? (rows.includes(c) ? pools[c][0] : undefined);
  const worn = [...rows, ...SIDE].map(pick).filter((i): i is StoredItem => !!i);
  const ids = worn.map((i) => i.id);
  const mood = verdict(worn);
  const upper = pick(dress ? 'dress' : 'top');
  const lower = pick(dress ? 'shoes' : 'bottom') ?? upper;

  const change = (next: Picks) => {
    setChosen({ ...chosen, ...next });
    setNote('');
  };
  const mix = () => {
    const used = [...rows, ...SIDE.filter((c) => pick(c))];
    const now = Object.fromEntries(used.map((c) => [c, pick(c)?.id]));
    change(shuffle(Object.fromEntries(used.map((c) => [c, pools[c]])), now, locked));
  };
  const cycle = (c: Category) => {
    const next = pools[c][pools[c].findIndex((i) => i.id === chosen[c]) + 1];
    change({ [c]: next?.id });
  };
  const lock = (c: Category) =>
    setLocked((l) => {
      const next = new Set(l);
      if (!next.delete(c)) next.add(c);
      return next;
    });
  const save = async () => {
    await db.looks.add({
      id: crypto.randomUUID(),
      name: `${upper!.name} look`.slice(0, 60),
      itemIds: ids,
      createdAt: new Date().toISOString(),
    });
    setNote('Saved to your looks.');
  };

  const ready = separates || dress;
  return (
    <div
      className={s.mix}
      style={{ '--a': upper?.colour ?? '#8fa9c4', '--b': lower?.colour ?? '#8fa9c4' } as React.CSSProperties}
    >
      <div className={s.tabs}>
        <LookTabs />
      </div>
      <h1 className="sr">Mix and match</h1>

      {items && ready && (
        <>
          <p className={s.verdict} key={mood} aria-hidden>
            {HEADLINE[mood].split(' ').map((w) => (
              <span key={w}>{w}</span>
            ))}
          </p>

          <section className={s.body} data-dress={dress} aria-label="Fitting room">
            {rows.map((c) => (
              <Strip
                key={c}
                category={c}
                items={pools[c]}
                images={images}
                picked={pick(c)?.id}
                locked={locked.has(c)}
                calm={calm}
                onPick={(id) => change({ [c]: id })}
                onLock={() => lock(c)}
              />
            ))}
          </section>

          <section className={s.side} aria-label="Finishing touches">
            {SIDE.filter((c) => pools[c].length).map((c) => {
              const on = pick(c);
              return (
                <button
                  key={c}
                  className={s.slot}
                  data-on={!!on}
                  aria-label={on ? `${CATEGORY_LABEL[c]}: ${on.name}. Change` : `Add ${ONE[c]}`}
                  onClick={() => cycle(c)}
                >
                  <AnimatePresence mode="popLayout" initial={false}>
                    {on ? (
                      <motion.img
                        key={on.id}
                        src={images.get(on.id)}
                        alt=""
                        draggable={false}
                        initial={{ opacity: 0, y: -24 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 24 }}
                        transition={{ duration: 0.28, ease: [0.2, 0.85, 0.25, 1] }}
                      />
                    ) : (
                      <motion.span key="none" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                        <Plus size={18} aria-hidden />
                        {ONE[c]}
                      </motion.span>
                    )}
                  </AnimatePresence>
                </button>
              );
            })}
          </section>

          <section className={s.panel}>
            <div aria-live="polite">
              <h2>{HEADLINE[mood]}</h2>
              <p>{note || reason(worn)}</p>
            </div>
            <div className={s.acts}>
              <button className={`button ${s.go}`} onClick={mix}>
                <Shuffle size={19} aria-hidden />
                Shuffle
              </button>
              <button className="button plain" onClick={save}>
                <Bookmark size={18} aria-hidden />
                Save look
              </button>
              <button
                className="button plain"
                onClick={async () => {
                  await markWorn(ids, today());
                  setNote('Marked as worn today.');
                }}
              >
                Wear today
              </button>
            </div>
          </section>
        </>
      )}

      {items && !ready && (
        <div className={s.none}>
          <h2>{occasion ? `Nothing to mix for ${occasion}` : 'Not enough to mix yet'}</h2>
          <p>You need a clean top and bottoms, or a dress{occasion ? `, tagged “${occasion}”` : ''}.</p>
          {!occasion && (
            <Link className="button" href="/add">
              Add a piece
            </Link>
          )}
        </div>
      )}

      {items && (
        <div className={s.filters} role="group" aria-label="Occasion">
          {separates && pools.dress.length > 0 && (
            <button className="chip" aria-pressed={dress} onClick={() => setDress(!dress)}>
              Dresses
            </button>
          )}
          <button className="chip" aria-pressed={!occasion} onClick={() => setOccasion(undefined)}>
            Anything
          </button>
          {OCCASIONS.map((o) => (
            <button key={o} className={`chip ${s.word}`} aria-pressed={o === occasion} onClick={() => setOccasion(o)}>
              {o}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
