'use client';

import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import LookBoard from '@/components/look/LookBoard';
import LookTabs from '@/components/look/LookTabs';
import { addMonths, monthGrid } from '@/lib/calendar';
import { db, removeForGood, today, type StoredItem } from '@/lib/db';
import { markWorn, unmarkWorn, useImages, useItems } from '@/lib/hooks';
import s from './Calendar.module.css';

const show = (d: string, o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-IN', { ...o, timeZone: 'UTC' }).format(new Date(`${d}T00:00Z`));
const ORDER = ['dress', 'top', 'bottom', 'outerwear', 'shoes', 'bag', 'jewellery', 'accessory'];
const arrange = (list: StoredItem[]) => [...list].sort((a, b) => ORDER.indexOf(a.category) - ORDER.indexOf(b.category));

export default function Calendar() {
  const items = useItems();
  const images = useImages(items);
  const looks = useLiveQuery(() => db.looks.orderBy('createdAt').reverse().toArray(), []);
  const plans = useLiveQuery(() => db.plans.toArray(), []);
  const [now] = useState(today);
  const [month, setMonth] = useState(now.slice(0, 7));
  const [day, setDay] = useState(now);

  const byId = useMemo(() => new Map(items?.map((i) => [i.id, i])), [items]);
  const worn = useMemo(() => {
    const m = new Map<string, StoredItem[]>();
    items?.forEach((i) => i.worn.forEach((d) => m.set(d, [...(m.get(d) ?? []), i])));
    return m;
  }, [items]);
  const planned = useMemo(
    () =>
      new Map(
        plans?.map((p) => [p.id, arrange(p.itemIds.map((id) => byId.get(id)).filter((i): i is StoredItem => !!i))]),
      ),
    [plans, byId],
  );

  if (!items || !plans || !looks)
    return (
      <div className="page">
        <LookTabs />
      </div>
    );
  const did = arrange(worn.get(day) ?? []);
  const plan = planned.get(day) ?? [];
  const future = day > now;
  const move = (n: number) => {
    const next = addMonths(month, n);
    setMonth(next);
    setDay(next === now.slice(0, 7) ? now : `${next}-01`);
  };
  // The board has one place for each kind of piece; anything beyond that is listed by name.
  const board = did.filter((i, n) => did.findIndex((x) => x.category === i.category) === n);

  return (
    <div className="page">
      <LookTabs />
      <div className={s.layout}>
        <section>
          <div className={s.head}>
            <h1>
              {show(`${month}-01`, { month: 'long' })} <small>{month.slice(0, 4)}</small>
            </h1>
            <div>
              <button aria-label="Previous month" onClick={() => move(-1)}>
                <ChevronLeft size={24} />
              </button>
              <button aria-label="Next month" onClick={() => move(1)}>
                <ChevronRight size={24} />
              </button>
            </div>
          </div>
          <div className={s.week} aria-hidden>
            {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, n) => (
              <span key={n}>{d}</span>
            ))}
          </div>
          <div className={s.grid}>
            {monthGrid(month).map((d, n) => {
              if (!d) return <span key={n} />;
              const pieces = arrange(worn.get(d) ?? []);
              const shown = pieces.length ? pieces : (planned.get(d) ?? []);
              const state = pieces.length ? `, wore ${pieces.length}` : shown.length ? ', look planned' : '';
              return (
                <button
                  key={d}
                  className={s.day}
                  data-today={d === now}
                  data-planned={!pieces.length && shown.length > 0}
                  aria-pressed={d === day}
                  aria-label={`${show(d, { day: 'numeric', month: 'long' })}${state}`}
                  onClick={() => setDay(d)}
                  style={shown.length ? ({ '--c': shown[0].colour } as React.CSSProperties) : undefined}
                >
                  <b>{Number(d.slice(8))}</b>
                  {shown.slice(0, 2).map((i) => (
                    <img key={i.id} src={images.get(i.id)} alt="" loading="lazy" />
                  ))}
                </button>
              );
            })}
          </div>
        </section>

        <section className={s.detail} aria-live="polite">
          <h2>{day === now ? 'Today' : show(day, { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
          {did.length > 0 ? (
            <>
              <LookBoard key={day} items={board} images={images} />
              <p>You wore {did.map((i) => i.name).join(', ')}.</p>
              <button
                className="button plain"
                onClick={() =>
                  unmarkWorn(
                    did.map((i) => i.id),
                    day,
                  )
                }
              >
                Clear this day
              </button>
            </>
          ) : plan.length > 0 ? (
            <>
              <LookBoard key={day} items={plan} images={images} />
              <p>
                {day >= now ? 'Planned' : 'You planned'}: {plan.map((i) => i.name).join(', ')}.
              </p>
              <div className={s.acts}>
                {!future && (
                  <button
                    className="button"
                    onClick={() =>
                      markWorn(
                        plan.map((i) => i.id),
                        day,
                      )
                    }
                  >
                    I wore this
                  </button>
                )}
                <button className="button plain" onClick={() => removeForGood('plans', [day])}>
                  Remove the plan
                </button>
              </div>
            </>
          ) : looks.length > 0 ? (
            <>
              <p>{future || day === now ? 'Pick a saved look to plan this day.' : 'Pick the look you wore.'}</p>
              <ul className={s.pick}>
                {looks.map((l) => {
                  const pieces = l.itemIds.map((id) => byId.get(id)).filter((i): i is StoredItem => !!i);
                  return (
                    pieces.length > 0 && (
                      <li key={l.id}>
                        <button
                          aria-label={l.name}
                          onClick={() =>
                            day < now
                              ? markWorn(
                                  pieces.map((p) => p.id),
                                  day,
                                )
                              : db.plans.put({ id: day, itemIds: pieces.map((p) => p.id), note: l.name })
                          }
                        >
                          <span>
                            {arrange(pieces)
                              .slice(0, 3)
                              .map((p) => (
                                <img key={p.id} src={images.get(p.id)} alt="" />
                              ))}
                          </span>
                          {l.name}
                        </button>
                      </li>
                    )
                  );
                })}
              </ul>
            </>
          ) : (
            <>
              <p>Nothing here yet. Save a look first, then come back and give it a day.</p>
              <Link className="button" href="/style">
                Find a look
              </Link>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
