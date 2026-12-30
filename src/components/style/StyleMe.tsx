'use client';

import { Bookmark, Shuffle } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import AskAi from '@/components/ai/AskAi';
import LookBoard from '@/components/look/LookBoard';
import LookTabs from '@/components/look/LookTabs';
import { outfitPrompt, parseOutfits } from '@/lib/ai';
import { db, today, type StoredItem } from '@/lib/db';
import { markWorn, useImages, useItems } from '@/lib/hooks';
import { outfits, readBrief, seasonNow, swaps } from '@/lib/stylist';
import { OCCASIONS, SEASONS, type Occasion, type Season } from '@/lib/types';
import s from './StyleMe.module.css';

const PAGE = 3;

export default function StyleMe() {
  const items = useItems();
  const images = useImages(items);
  const [occasion, setOccasion] = useState<Occasion>('dinner');
  const [chosen, setSeason] = useState<Season>();
  const [said, setSaid] = useState('');
  const [round, setRound] = useState(0);
  const [changes, setChanges] = useState<Record<string, string[]>>({});
  const [picked, setPicked] = useState<{ look: number; id: string }>();
  const [worn, setWorn] = useState<string>();
  const [saved, setSaved] = useState<string[]>([]);
  const [ai, setAi] = useState<{ itemIds: string[]; why?: string }[]>();
  const season = chosen ?? seasonNow(new Date().getMonth());
  const brief = useMemo(() => ({ occasion, season }), [occasion, season]);

  const all = useMemo(() => (items ? outfits(items, brief, 60) : []), [items, brief]);
  const pages = Math.max(1, Math.ceil(all.length / PAGE));
  const looks: { itemIds: string[]; why?: string }[] = ai ?? all.slice((round % pages) * PAGE, (round % pages) * PAGE + PAGE);
  const byId = useMemo(() => new Map(items?.map((i) => [i.id, i])), [items]);

  const reset = () => { setRound(0); setChanges({}); setPicked(undefined); setWorn(undefined); setAi(undefined); };
  const describe = (t: string) => {
    setSaid(t);
    const b = readBrief(t);
    if (b.occasion && b.occasion !== occasion) { setOccasion(b.occasion); reset(); }
    if (b.season && b.season !== season) { setSeason(b.season); reset(); }
  };
  const wear = async (key: string, ids: string[]) => {
    await markWorn(ids, today());
    setWorn(key);
  };
  const keep = async (ids: string[]) => {
    await db.looks.add({ id: crypto.randomUUID(), name: `${occasion.charAt(0).toUpperCase()}${occasion.slice(1)} look`, itemIds: ids, createdAt: new Date().toISOString() });
    setSaved((l) => [...l, ids.join()]);
  };

  return (
    <div className="page">
      <LookTabs />
      <header>
        <h1>Where are you going?</h1>
        <p>Every look uses only what you own and what’s clean.</p>
      </header>

      <div className={s.brief}>
        <label className={s.say}>
          <span className="sr">Describe the occasion</span>
          <input value={said} onChange={(e) => describe(e.target.value)} placeholder="Rainy dinner with friends" />
        </label>
        <div className="chips" role="group" aria-label="Occasion">{OCCASIONS.map((o) => <button key={o} className={`chip ${s.word}`} aria-pressed={o === occasion} onClick={() => { setOccasion(o); reset(); }}>{o}</button>)}</div>
        <div className="chips" role="group" aria-label="Season">{SEASONS.map((o) => <button key={o} className={`chip ${s.word}`} aria-pressed={o === season} onClick={() => { setSeason(o); reset(); }}>{o}</button>)}</div>
        {items && (
          <AskAi label="Style me with AI" prompt={() => outfitPrompt(items, { ...brief, said })} onReply={(reply) => {
            const found = parseOutfits(reply, items);
            if (!found.length) return 'That reply has no complete look made from your pieces. Try again.';
            reset();
            setAi(found);
          }} />
        )}
        {ai && <p className={s.source}>These looks come from AI. <button onClick={reset}>Show Everworn’s own looks</button></p>}
      </div>

      {items && !looks.length && (
        <div className={s.none}>
          <h2>No full look for this yet</h2>
          <p>A look needs a top and bottoms, or a dress, tagged “{occasion}” and “{season}”, and out of the laundry.</p>
          <Link className="button" href="/add">Add a piece</Link>
        </div>
      )}

      <ol className={s.looks}>
        {looks.map((l, n) => {
          const key = l.itemIds.join();
          const ids = changes[key] ?? l.itemIds;
          const pieces = ids.map((id) => byId.get(id)).filter((i): i is StoredItem => !!i);
          const options = picked?.look === n && items ? (swaps(items, ids, picked.id, brief) as StoredItem[]).slice(0, 6) : [];
          const open = picked?.look === n ? byId.get(picked.id) : undefined;
          return (
            <li key={`${ai ? key : ''}${brief.occasion}${brief.season}${round}${n}`}>
              <LookBoard items={pieces} images={images} picked={open?.id} onPick={(i) => setPicked(open?.id === i.id ? undefined : { look: n, id: i.id })} />
              {open ? (
                <div className={s.swap}>
                  <p>{options.length ? `Swap the ${open.kind} for` : `Nothing else you own can replace the ${open.kind} here.`}</p>
                  <div>
                    {options.map((o) => (
                      <button key={o.id} aria-label={o.name} onClick={() => { setChanges({ ...changes, [key]: ids.map((id) => (id === open.id ? o.id : id)) }); setPicked({ look: n, id: o.id }); }}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={images.get(o.id)} alt="" />
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <p className={s.names}>{l.why ?? pieces.map((p) => p.name).join(', ')}</p>
              )}
              <div className={s.acts}>
              <button className="button plain" disabled={worn === key} onClick={() => wear(key, ids)}>{worn === key ? 'Marked as worn today' : 'Wear this today'}</button>
              <button className="button plain" disabled={saved.includes(ids.join())} onClick={() => keep(ids)}><Bookmark size={18} aria-hidden />{saved.includes(ids.join()) ? 'Saved' : 'Save look'}</button>
              </div>
            </li>
          );
        })}
      </ol>
      {!ai && pages > 1 && <div className={s.more}><button className="button" onClick={() => { setRound(round + 1); setPicked(undefined); }}><Shuffle size={18} aria-hidden /> Show me others</button></div>}
    </div>
  );
}
