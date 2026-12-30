'use client';

import { useLiveQuery } from 'dexie-react-hooks';
import { CalendarPlus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import LookBoard from '@/components/look/LookBoard';
import LookTabs from '@/components/look/LookTabs';
import { db, removeForGood, today, type Look, type StoredItem } from '@/lib/db';
import { markWorn, useImages, useItems } from '@/lib/hooks';
import s from './Looks.module.css';

function SavedLook({ look, pieces, images }: { look: Look; pieces: StoredItem[]; images: Map<string, string> }) {
  const [name, setName] = useState(look.name);
  const [planning, setPlanning] = useState(false);
  const [note, setNote] = useState('');
  const [date, setDate] = useState(today);
  const washing = pieces.filter((p) => p.inLaundry);
  const missing = look.itemIds.length - pieces.length;

  return (
    <li>
      <LookBoard items={pieces} images={images} />
      <div className={s.title}>
        <input
          className={s.name}
          aria-label="Look name"
          value={name}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
          onBlur={() =>
            name.trim()
              ? name.trim() !== look.name && db.looks.update(look.id, { name: name.trim() })
              : setName(look.name)
          }
        />
        <button className={s.bin} aria-label={`Delete ${look.name}`} onClick={() => removeForGood('looks', [look.id])}>
          <Trash2 size={19} />
        </button>
      </div>
      {washing.length > 0 && <p className={s.warn}>In the laundry: {washing.map((p) => p.name).join(', ')}</p>}
      {missing > 0 && (
        <p className={s.warn}>
          {missing} {missing === 1 ? 'piece is' : 'pieces are'} no longer in your wardrobe.
        </p>
      )}
      {planning ? (
        <form
          className={s.plan}
          onSubmit={async (e) => {
            e.preventDefault();
            if (!date) return;
            await db.plans.put({ id: date, itemIds: pieces.map((p) => p.id), note: look.name });
            setPlanning(false);
            setNote('Added to your calendar.');
          }}
        >
          <label className="field">
            <span>Wear it on</span>
            <input type="date" required min={today()} value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <button className="button">Add to calendar</button>
        </form>
      ) : (
        <div className={s.acts}>
          <button
            className="button plain"
            disabled={!pieces.length}
            onClick={async () => {
              await markWorn(
                pieces.map((p) => p.id),
                today(),
              );
              setNote('Marked as worn today.');
            }}
          >
            Wear today
          </button>
          <button
            className="button plain"
            disabled={!pieces.length}
            onClick={() => {
              setPlanning(true);
              setNote('');
            }}
          >
            <CalendarPlus size={18} aria-hidden />
            Plan a day
          </button>
        </div>
      )}
      {note && (
        <p role="status" className={s.note}>
          {note}
        </p>
      )}
    </li>
  );
}

export default function Looks() {
  const items = useItems();
  const images = useImages(items);
  const looks = useLiveQuery(() => db.looks.orderBy('createdAt').reverse().toArray(), []);
  const byId = useMemo(() => new Map(items?.map((i) => [i.id, i])), [items]);

  return (
    <div className="page">
      <LookTabs />
      <header>
        <h1>Looks you love</h1>
      </header>
      {items &&
        looks &&
        (looks.length ? (
          <ul className={s.looks}>
            {looks.map((l) => (
              <SavedLook
                key={l.id}
                look={l}
                images={images}
                pieces={l.itemIds.map((id) => byId.get(id)).filter((i): i is StoredItem => !!i)}
              />
            ))}
          </ul>
        ) : (
          <div className={s.none}>
            <p>Nothing saved yet. When a look feels right, press “Save look” and it will wait for you here.</p>
            <Link className="button" href="/style">
              Find a look
            </Link>
          </div>
        ))}
    </div>
  );
}
