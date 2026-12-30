'use client';

import { useLiveQuery } from 'dexie-react-hooks';
import { Check, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import AskAi from '@/components/ai/AskAi';
import LookBoard from '@/components/look/LookBoard';
import { parseTrip, tripPrompt } from '@/lib/ai';
import { seasonNow } from '@/lib/brief';
import { db, removeForGood, today, type SavedTrip, type StoredItem } from '@/lib/db';
import { useImages, useItems } from '@/lib/hooks';
import { planTrip } from '@/lib/stylist';
import { OCCASIONS, SEASONS, type Occasion, type Season } from '@/lib/types';
import s from './Trips.module.css';

const dayName = (start: string, n: number) =>
  new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'short' }).format(
    new Date(Date.parse(`${start}T12:00`) + (n - 1) * 86_400_000),
  );

function Planner({ items, onDone }: { items: StoredItem[]; onDone: (id: string) => void }) {
  const [destination, setDestination] = useState('');
  const [start, setStart] = useState(today);
  const [days, setDays] = useState(4);
  const [chosen, setSeason] = useState<Season>();
  const [occasions, setOccasions] = useState<Occasion[]>(['travel', 'casual', 'dinner']);
  const [error, setError] = useState('');
  const season = chosen ?? seasonNow(new Date(`${start || today()}T12:00`).getMonth());

  const save = async (plan: SavedTrip['plan'], extras?: string[]) => {
    const id = crypto.randomUUID();
    await db.trips.add({
      id,
      destination: destination.trim() || 'My trip',
      start: start || today(),
      days,
      season,
      occasions,
      plan,
      packed: [],
      ...(extras?.length && { extras }),
    });
    onDone(id);
  };
  const plan = async () => {
    const p = planTrip(items, { days, season, occasions });
    if (!p.days.length)
      return setError('You don’t have a full look for any of these plans yet. Add pieces, or pick other occasions.');
    await save(p.days);
  };

  return (
    <form
      className={s.form}
      onSubmit={(e) => {
        e.preventDefault();
        void plan();
      }}
    >
      <label className={s.where}>
        <span className="sr">Destination</span>
        <input
          value={destination}
          maxLength={60}
          onChange={(e) => setDestination(e.target.value)}
          placeholder="Where to?"
        />
      </label>
      <div className={s.when}>
        <label className="field">
          <span>Leaving on</span>
          <input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
        </label>
        <div className="field">
          <span id="days">Days</span>
          <div className={s.count} role="group" aria-labelledby="days">
            <button type="button" aria-label="One day less" disabled={days <= 1} onClick={() => setDays(days - 1)}>
              −
            </button>
            <output>{days}</output>
            <button type="button" aria-label="One day more" disabled={days >= 21} onClick={() => setDays(days + 1)}>
              +
            </button>
          </div>
        </div>
      </div>
      <fieldset>
        <legend>What will the weather be like?</legend>
        <div className="chips">
          {SEASONS.map((o) => (
            <button
              key={o}
              type="button"
              className={`chip ${s.word}`}
              aria-pressed={season === o}
              onClick={() => setSeason(o)}
            >
              {o}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>What are you planning?</legend>
        <div className="chips">
          {OCCASIONS.map((o) => (
            <button
              key={o}
              type="button"
              className={`chip ${s.word}`}
              aria-pressed={occasions.includes(o)}
              onClick={() => setOccasions(occasions.includes(o) ? occasions.filter((x) => x !== o) : [...occasions, o])}
            >
              {o}
            </button>
          ))}
        </div>
      </fieldset>
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
      <div className={s.go}>
        <button className="button" disabled={!occasions.length}>
          Plan my packing
        </button>
        {occasions.length > 0 && (
          <AskAi
            label="Plan it with AI"
            prompt={() => tripPrompt(items, { destination, start: start || today(), days, season, occasions })}
            onReply={async (reply) => {
              const p = parseTrip(reply, items, days);
              if (!p) return 'That reply has no complete look made from your pieces. Try again.';
              await save(p.plan, p.extras);
            }}
          />
        )}
      </div>
    </form>
  );
}

function TripView({ trip, items, images }: { trip: SavedTrip; items: StoredItem[]; images: Map<string, string> }) {
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const packing = [...new Set(trip.plan.flatMap((d) => d.itemIds))]
    .map((id) => byId.get(id))
    .filter((i): i is StoredItem => !!i);
  const extras = trip.extras ?? [];
  const total = packing.length + extras.length;
  const packed = [...packing.map((i) => i.id), ...extras].filter((id) => trip.packed.includes(id)).length;
  const missing = trip.occasions.filter((o) => !trip.plan.some((d) => d.occasion === o)).slice(0, trip.days);
  const toggle = (id: string) =>
    db.trips.update(trip.id, {
      packed: trip.packed.includes(id) ? trip.packed.filter((p) => p !== id) : [...trip.packed, id],
    });

  return (
    <article className={s.trip}>
      <div className={s.head}>
        <h2>{trip.destination}</h2>
        <p>
          {trip.days} {trip.days === 1 ? 'day' : 'days'} with {packing.length} pieces
        </p>
      </div>
      <section aria-label="Packing list">
        <div className={s.meter}>
          <i style={{ scale: `${total ? packed / total : 0} 1` }} />
          <span>{packed === total && packed ? 'All packed' : `${packed} of ${total} packed`}</span>
        </div>
        <ul className={s.pack}>
          {packing.map((i) => (
            <li key={i.id}>
              <button
                aria-pressed={trip.packed.includes(i.id)}
                onClick={() => toggle(i.id)}
                style={{ '--c': i.colour } as React.CSSProperties}
              >
                <img src={images.get(i.id)} alt="" />
                <span>{i.name}</span>
                <i>
                  <Check size={18} strokeWidth={3} aria-hidden />
                </i>
              </button>
            </li>
          ))}
        </ul>
        {extras.length > 0 && (
          <div className={`chips ${s.extras}`} role="group" aria-label="Also bring">
            {extras.map((e) => (
              <button key={e} className="chip" aria-pressed={trip.packed.includes(e)} onClick={() => toggle(e)}>
                {e}
              </button>
            ))}
          </div>
        )}
      </section>
      {missing.length > 0 && (
        <p className={s.missing}>
          There’s no full look for {missing.join(' or ')} in your wardrobe yet, so those days are left open.
        </p>
      )}
      <ol className={s.days}>
        {trip.plan.map((d) => (
          <li key={d.day}>
            <LookBoard
              items={d.itemIds.map((id) => byId.get(id)).filter((i): i is StoredItem => !!i)}
              images={images}
            />
            <h3>{dayName(trip.start, d.day)}</h3>
            <p className={s.word}>{d.occasion}</p>
          </li>
        ))}
      </ol>
      <button className="button danger" onClick={() => removeForGood('trips', [trip.id])}>
        <Trash2 size={18} aria-hidden /> Delete this trip
      </button>
    </article>
  );
}

export default function Trips() {
  const items = useItems();
  const images = useImages(items);
  const trips = useLiveQuery(() => db.trips.orderBy('start').reverse().toArray(), []);
  const [open, setOpen] = useState<string>();
  const [adding, setAdding] = useState(false);
  if (!items || !trips) return <div className="page" />;
  const current = adding ? undefined : (trips.find((t) => t.id === open) ?? trips[0]);

  return (
    <div className="page">
      <header>
        <h1>Pack once, pack right</h1>
        <p>Say where and how long. You get a look for each day and one short list that reuses your pieces.</p>
      </header>
      {trips.length > 0 && (
        <div className={`chips ${s.tabs}`}>
          {trips.map((t) => (
            <button
              key={t.id}
              className="chip"
              aria-pressed={current?.id === t.id}
              onClick={() => {
                setOpen(t.id);
                setAdding(false);
              }}
            >
              {t.destination}
            </button>
          ))}
          <button className="chip" aria-pressed={!current} onClick={() => setAdding(true)}>
            New trip
          </button>
        </div>
      )}
      {current ? (
        <TripView key={current.id} trip={current} items={items} images={images} />
      ) : (
        <Planner
          items={items}
          onDone={(id) => {
            setOpen(id);
            setAdding(false);
            scrollTo({ top: 0 });
          }}
        />
      )}
    </div>
  );
}
